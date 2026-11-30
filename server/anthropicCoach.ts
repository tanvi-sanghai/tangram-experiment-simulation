import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { z } from 'zod'
import { SYSTEM, type CoachBody, type Decision } from './prompt.js'

/** The AI coach on Anthropic's Claude (used when ANTHROPIC_API_KEY is set). */
export const COACH_MODEL = 'claude-opus-5-5'

/**
 * A client if credentials are set up: ANTHROPIC_API_KEY (e.g. from .env.local), ANTHROPIC_AUTH_TOKEN,
 * or an `ant auth login` profile. The SDK only notices missing credentials on the first request,
 * so check for them here to report honestly whether the coach can work.
 */
export function makeClient(apiKey: string | undefined): Anthropic | null {
  const hasCredentials =
    !!apiKey ||
    !!process.env.ANTHROPIC_API_KEY ||
    !!process.env.ANTHROPIC_AUTH_TOKEN ||
    existsSync(join(homedir(), '.config', 'anthropic'))
  if (!hasCredentials) return null
  try {
    return apiKey ? new Anthropic({ apiKey }) : new Anthropic()
  } catch {
    return null
  }
}


export async function decide(client: Anthropic, body: CoachBody): Promise<Decision> {
  const ids = body.options.map((o) => o.id)
  if (ids.length === 0) throw new Error('no options')
  const Decision = z.object({
    choice: z.enum(ids as [string, ...string[]]),
    reason: z.string(),
  })
  const optionList = body.options.map((o) => `- ${o.id}: ${o.description}`).join('\n')
  const started = Date.now()
  const response = await client.beta.messages.parse({
    model: COACH_MODEL,
    max_tokens: 4000,
    // If the model declines, Anthropic's recommended fallback model answers instead.
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    // A quick, simple choice: low effort keeps the wait short.
    output_config: { effort: 'low', format: betaZodOutputFormat(Decision) },
    system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
    messages: [
      {
        role: 'user',
        content: `${body.situation}\n\nOptions (choose one id):\n${optionList}`,
      },
    ],
  })
  if (response.stop_reason === 'refusal') throw new Error('the model declined')
  if (!response.parsed_output) throw new Error(`no decision (stop reason: ${response.stop_reason})`)
  return { ...response.parsed_output, model: response.model, latencyMs: Date.now() - started }
}

