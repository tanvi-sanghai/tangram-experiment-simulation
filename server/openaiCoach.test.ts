import { describe, expect, it, vi } from 'vitest'
import { decideOpenAI } from './openaiCoach.js'

const body = {
  situation: 'Puzzle: Puzzle 1. 0 of 7 pieces are correctly in place.',
  options: [
    { id: 'rules', description: 'What the fixed rules would do' },
    { id: 'robot:L1', description: 'Robot brings the blue large triangle' },
  ],
}

/** A stand-in for fetch that returns a canned Responses API reply and records the request. */
function fakeFetch(reply: object, status = 200) {
  return vi.fn(async () => new Response(JSON.stringify(reply), { status })) as unknown as typeof fetch & { mock: { calls: unknown[][] } }
}

describe('the coach on OpenAI', () => {
  it('asks the Responses API to choose among the given ids and reads the decision', async () => {
    const f = fakeFetch({
      model: 'gpt-5.3-codex',
      output: [{ type: 'message', content: [{ type: 'output_text', text: '{"choice":"robot:L1","reason":"Start with a large triangle."}' }] }],
    })
    const decision = await decideOpenAI('test-key', 'gpt-5.3-codex', body, f)
    expect(decision).toMatchObject({ choice: 'robot:L1', reason: 'Start with a large triangle.', model: 'gpt-5.3-codex' })
    const [url, init] = f.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://api.openai.com/v1/responses')
    const sent = JSON.parse(String(init.body))
    expect(sent.text.format.schema.properties.choice.enum).toEqual(['rules', 'robot:L1'])
    expect(sent.input).toMatch(/- robot:L1: Robot brings the blue large triangle/)
  })

  it('fails (so the rules decide) on an error, a refusal or a choice not offered', async () => {
    await expect(decideOpenAI('k', 'm', body, fakeFetch({ error: { message: 'bad key' } }, 401))).rejects.toThrow(/bad key/)
    await expect(
      decideOpenAI('k', 'm', body, fakeFetch({ output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'no' }] }] })),
    ).rejects.toThrow(/declined/)
    await expect(
      decideOpenAI('k', 'm', body, fakeFetch({ output: [{ type: 'message', content: [{ type: 'output_text', text: '{"choice":"write my own","reason":""}' }] }] })),
    ).rejects.toThrow(/invalid choice/)
  })
})
