import type Anthropic from '@anthropic-ai/sdk'
import { describe, expect, it, vi } from 'vitest'
import { COACH_MODEL, decide } from './coachPlugin.js'

/** A stand-in for the SDK client that returns a canned response and records the request. */
function fakeClient(response: object) {
  const parse = vi.fn(async () => response)
  return { client: { beta: { messages: { parse } } } as unknown as Anthropic, parse }
}

const body = {
  situation: 'Puzzle: Puzzle 1. 0 of 7 pieces are correctly in place.',
  options: [
    { id: 'rules', description: 'What the fixed rules would do' },
    { id: 'robot:L1', description: 'Robot brings the blue large triangle' },
  ],
}

describe('the coach server', () => {
  it('asks the model to choose among the given ids and returns its decision', async () => {
    const { client, parse } = fakeClient({
      stop_reason: 'end_turn',
      model: COACH_MODEL,
      parsed_output: { choice: 'robot:L1', reason: 'Nothing is built yet; start with a large triangle.' },
    })
    const decision = await decide(client, body)
    expect(decision).toMatchObject({ choice: 'robot:L1', model: COACH_MODEL })
    const request = (parse.mock.calls[0] as unknown[])[0] as Record<string, unknown>
    expect(request.model).toBe('claude-opus-5-5')
    expect(request.fallbacks).toBe('default')
    expect(JSON.stringify(request.messages)).toMatch(/- robot:L1: Robot brings the blue large triangle/)
  })

  it('fails (so the rules decide) when the model declines or gives no decision', async () => {
    await expect(decide(fakeClient({ stop_reason: 'refusal', parsed_output: null }).client, body)).rejects.toThrow(/declined/)
    await expect(decide(fakeClient({ stop_reason: 'max_tokens', parsed_output: null }).client, body)).rejects.toThrow(/no decision/)
  })
})
