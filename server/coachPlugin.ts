import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'
import { handleCoach, makeDecider, type CoachKeys } from './decider.js'

export { COACH_MODEL, decide } from './anthropicCoach.js'
export type { CoachBody, Decision } from './prompt.js'

/**
 * The AI coach inside `npm run dev` (and `npm run preview`): serves /api/coach
 * from this computer, with the key from `.env.local`.
 */

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = ''
    req.on('data', (chunk) => {
      data += chunk
      if (data.length > 200_000) reject(new Error('request too large'))
    })
    req.on('end', () => resolve(data))
    req.on('error', reject)
  })
}

export function coachPlugin(keys: CoachKeys): Plugin {
  const decider = makeDecider(keys)
  const handler = async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    if (!req.url?.startsWith('/api/coach')) return next()
    const { status, body } = await handleCoach(
      decider,
      req.method ?? 'GET',
      () => readBody(req),
      'No API key: add OPENAI_API_KEY or ANTHROPIC_API_KEY to .env.local and restart npm run dev.',
    )
    res.statusCode = status
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify(body))
  }
  return {
    name: 'tangram-coach',
    configureServer(server) {
      server.middlewares.use((req, res, next) => void handler(req, res, next))
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => void handler(req, res, next))
    },
  }
}
