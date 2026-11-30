import { SYSTEM, type CoachBody, type Decision } from './prompt.js'

/**
 * The AI coach on OpenAI: the same question as the Claude version, sent to the
 * Responses API (some models, such as gpt-5.3-codex, only take that endpoint),
 * with a JSON schema that only allows the ids of the options on offer.
 */

export const OPENAI_DEFAULT_MODEL = 'gpt-5.3-codex'

interface ResponsesOutput {
  type: string
  content?: { type: string; text?: string; refusal?: string }[]
}

export async function decideOpenAI(apiKey: string, model: string, body: CoachBody, fetchImpl: typeof fetch = fetch): Promise<Decision> {
  const ids = body.options.map((o) => o.id)
  if (ids.length === 0) throw new Error('no options')
  const optionList = body.options.map((o) => `- ${o.id}: ${o.description}`).join('\n')
  const started = Date.now()
  const res = await fetchImpl('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model,
      instructions: SYSTEM,
      input: `${body.situation}\n\nOptions (choose one id):\n${optionList}`,
      // A quick, simple choice: little reasoning keeps the wait short.
      reasoning: { effort: 'low' },
      text: {
        format: {
          type: 'json_schema',
          name: 'coach_decision',
          strict: true,
          schema: {
            type: 'object',
            properties: { choice: { type: 'string', enum: ids }, reason: { type: 'string' } },
            required: ['choice', 'reason'],
            additionalProperties: false,
          },
        },
      },
    }),
  })
  const data = (await res.json()) as { error?: { message?: string }; output?: ResponsesOutput[]; model?: string }
  if (!res.ok || data.error) throw new Error(`OpenAI: ${data.error?.message ?? `HTTP ${res.status}`}`)
  const parts = (data.output ?? []).filter((o) => o.type === 'message').flatMap((o) => o.content ?? [])
  if (parts.some((c) => c.type === 'refusal')) throw new Error('the model declined')
  const text = parts.find((c) => c.type === 'output_text')?.text
  if (!text) throw new Error('no decision in the reply')
  const parsed = JSON.parse(text) as { choice?: unknown; reason?: unknown }
  if (typeof parsed.choice !== 'string' || !ids.includes(parsed.choice)) throw new Error(`invalid choice ${String(parsed.choice)}`)
  return { choice: parsed.choice, reason: String(parsed.reason ?? ''), model: data.model ?? model, latencyMs: Date.now() - started }
}
