import { COACH_MODEL, decide, makeClient } from './anthropicCoach.js'
import { decideOpenAI, OPENAI_DEFAULT_MODEL } from './openaiCoach.js'
import type { CoachBody, Decision } from './prompt.js'

/**
 * The AI coach's server side, shared by the local dev server (coachPlugin.ts)
 * and the Vercel function (api/coach.ts): `GET` says whether a model can be
 * reached, `POST` asks it to pick one option for the situation the browser
 * describes. API keys are read on the server only and never sent to the page.
 */

export interface CoachKeys {
  anthropicKey?: string
  openaiKey?: string
  openaiModel?: string
}

export interface Decider {
  provider: string
  model: string
  decide: (body: CoachBody) => Promise<Decision>
}

/** Pick the provider from the keys present: Anthropic if its key is set, else OpenAI. */
export function makeDecider(keys: CoachKeys): Decider | null {
  const anthropic = makeClient(keys.anthropicKey?.trim() || undefined)
  if (anthropic) return { provider: 'anthropic', model: COACH_MODEL, decide: (body) => decide(anthropic, body) }
  const openaiKey = keys.openaiKey?.trim()
  if (openaiKey) {
    const model = keys.openaiModel?.trim() || OPENAI_DEFAULT_MODEL
    return { provider: 'openai', model, decide: (body) => decideOpenAI(openaiKey, model, body) }
  }
  return null
}

/**
 * Check a request is the kind the site sends, so the endpoint can't be used as a
 * general-purpose model: a board description and a list of the coach's options.
 */
export function parseCoachBody(text: string): CoachBody {
  if (text.length > 60_000) throw new Error('request too large')
  const body = JSON.parse(text) as Partial<CoachBody>
  const idOk = (id: unknown) => typeof id === 'string' && /^(rules|robot:[A-Z0-9]{1,2}|preset:\d{1,3}|shared:[a-zA-Z]+(:[A-Z0-9]{1,2})?)$/.test(id)
  if (
    typeof body.situation !== 'string' ||
    body.situation.length > 20_000 ||
    !Array.isArray(body.options) ||
    body.options.length === 0 ||
    body.options.length > 200 ||
    !body.options.every((o) => idOk(o?.id) && typeof o.description === 'string' && o.description.length <= 600)
  ) {
    throw new Error('bad request')
  }
  return body as CoachBody
}

/** Handle one request; returns the HTTP status and JSON body. */
export async function handleCoach(decider: Decider | null, method: string, readBody: () => Promise<string>, missingKeyHint: string) {
  if (method === 'GET') {
    return decider
      ? { status: 200, body: { available: true, provider: decider.provider, model: decider.model } }
      : { status: 200, body: { available: false, reason: missingKeyHint } }
  }
  if (method !== 'POST') return { status: 405, body: { error: 'method not allowed' } }
  if (!decider) return { status: 503, body: { error: 'no API key configured' } }
  try {
    const body = parseCoachBody(await readBody())
    return { status: 200, body: await decider.decide(body) }
  } catch (e) {
    // Never echo anything that could contain a key.
    const message = (e instanceof Error ? e.message : String(e)).replace(/sk-[A-Za-z0-9_-]+/g, '[key]')
    return { status: message === 'bad request' || message === 'request too large' ? 400 : 502, body: { error: message } }
  }
}
