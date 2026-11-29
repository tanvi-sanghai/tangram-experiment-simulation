import { afterEach, describe, expect, it, vi } from 'vitest'
import { assessArousal } from './arousal'
import { assessBehaviour } from './behaviour'
import type { HeartRateSample } from './heartRate'
import { nowSeconds, startSimulated } from './sources'
import { adaptiveStep, INITIAL_TRIGGER } from './trigger'

describe('assessBehaviour', () => {
  it('does not flag while progress is recent', () => {
    expect(assessBehaviour(20_000, 0, []).stuck).toBe(false)
  })
  it('flags rapid trial and error without progress', () => {
    const actions = [16, 18, 20, 22, 24, 26, 28].map((s) => s * 1000)
    expect(assessBehaviour(30_000, 0, actions)).toMatchObject({ stuck: true, reason: 'trial_and_error' })
  })
  it('flags sitting idle without progress', () => {
    expect(assessBehaviour(30_000, 0, [5000])).toMatchObject({ stuck: true, reason: 'idle' })
  })
  it('does not flag steady, slow work', () => {
    expect(assessBehaviour(30_000, 0, [20_000, 25_000, 29_000]).stuck).toBe(false)
  })
})

function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 2 ** 32
    return seed / 2 ** 32
  }
}

describe('simulated heart rate through the detector', () => {
  afterEach(() => vi.useRealTimers())

  /** Run the simulator for `seconds`, evaluating detector and trigger once a second like the app. */
  function simulate(seconds: number, seed: number, setup?: (h: ReturnType<typeof startSimulated>) => void) {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] })
    const samples: HeartRateSample[] = []
    const h = startSimulated((s) => samples.push(s), seeded(seed))
    setup?.(h)
    let state = INITIAL_TRIGGER
    const fired: number[] = []
    const statuses = new Set<string>()
    for (let s = 1; s <= seconds; s++) {
      vi.advanceTimersByTime(1000)
      const a = assessArousal(samples, nowSeconds())
      statuses.add(a.status)
      const r = adaptiveStep(state, a.possible, s * 1000)
      state = r.state
      if (r.fire) fired.push(s)
    }
    h.stop()
    return { fired, statuses, samples }
  }

  it('produces plausible heart rates', () => {
    const { samples } = simulate(120, 1)
    expect(samples.length).toBe(120)
    for (const s of samples) expect(s.bpm).toBeGreaterThan(55)
    for (const s of samples) expect(s.bpm).toBeLessThan(100)
  })

  it('flags a forced rise', () => {
    // Let the rolling reference build for 80 s, then force a rise.
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] })
    const samples: HeartRateSample[] = []
    const h = startSimulated((s) => samples.push(s), () => 0.5)
    vi.advanceTimersByTime(80_000)
    expect(assessArousal(samples, nowSeconds()).status).toBe('normal')
    h.spike()
    vi.advanceTimersByTime(12_000)
    expect(assessArousal(samples, nowSeconds()).status).toBe('possible_arousal')
    h.stop()
  })

  it('reports dropout as an unreliable signal', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] })
    const samples: HeartRateSample[] = []
    const h = startSimulated((s) => samples.push(s), () => 0.5)
    vi.advanceTimersByTime(80_000)
    h.setDropout(true)
    vi.advanceTimersByTime(15_000)
    expect(assessArousal(samples, nowSeconds()).status).toBe('signal_unreliable')
    h.stop()
  })

  it('fires adaptive help a handful of times per five-minute round (scheduled gives 9)', () => {
    // 60 s of pre-round signal so the rolling reference exists, then a 300 s round.
    const counts = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => simulate(360, seed).fired.filter((s) => s > 60).length)
    const mean = counts.reduce((a, b) => a + b, 0) / counts.length
    expect(mean).toBeGreaterThan(1)
    expect(mean).toBeLessThan(9)
  })
})
