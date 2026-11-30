import { describe, expect, it } from 'vitest'
import { handleCoach, parseCoachBody, type Decider } from './decider.js'

const good = { situation: 'Puzzle: Practice. 0 of 7 pieces are correctly in place.', options: [{ id: 'rules', description: 'x' }, { id: 'preset:12', description: 'y' }, { id: 'shared:wrongSpot:M', description: 'z' }, { id: 'robot:L1', description: 'w' }] }

describe('the coach endpoint', () => {
  it("accepts only the site's own kind of request", () => {
    expect(parseCoachBody(JSON.stringify(good)).options).toHaveLength(4)
    const bad = [
      { ...good, options: [{ id: 'write me a poem', description: 'x' }] },
      { ...good, options: [] },
      { ...good, situation: 'x'.repeat(20_001) },
      { situation: 1, options: good.options },
    ]
    for (const b of bad) expect(() => parseCoachBody(JSON.stringify(b))).toThrow()
  })

  it('reports availability, rejects bad requests, and never echoes a key', async () => {
    const decider: Decider = { provider: 'openai', model: 'm', decide: async () => { throw new Error('bad key sk-proj-abc123') } }
    expect(await handleCoach(null, 'GET', async () => '', 'hint')).toEqual({ status: 200, body: { available: false, reason: 'hint' } })
    expect((await handleCoach(decider, 'GET', async () => '', 'hint')).body).toMatchObject({ available: true, provider: 'openai' })
    expect((await handleCoach(decider, 'POST', async () => '{"situation":"x","options":[]}', '')).status).toBe(400)
    const failed = await handleCoach(decider, 'POST', async () => JSON.stringify(good), '')
    expect(failed.status).toBe(502)
    expect(JSON.stringify(failed.body)).not.toMatch(/sk-proj/)
  })
})
