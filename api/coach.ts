import { handleCoach, makeDecider } from '../server/decider.js'

/**
 * The AI coach on Vercel: the same /api/coach as the local dev server, as a
 * serverless function. The key comes from the project's environment variables
 * (OPENAI_API_KEY, optionally OPENAI_MODEL, or ANTHROPIC_API_KEY), set in the
 * Vercel dashboard; it never reaches the page.
 */

const decider = makeDecider({
  anthropicKey: process.env.ANTHROPIC_API_KEY,
  openaiKey: process.env.OPENAI_API_KEY,
  openaiModel: process.env.OPENAI_MODEL,
})

const MISSING = 'No API key: set OPENAI_API_KEY in the Vercel project settings and redeploy.'

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

export async function GET() {
  const { status, body } = await handleCoach(decider, 'GET', async () => '', MISSING)
  return json(status, body)
}

export async function POST(request: Request) {
  // Only the site itself may ask: browsers send their page's origin with every POST.
  const origin = request.headers.get('origin')
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host')
  if (!origin || !host || new URL(origin).host !== host) return json(403, { error: 'forbidden' })
  const { status, body } = await handleCoach(decider, 'POST', () => request.text(), MISSING)
  return json(status, body)
}
