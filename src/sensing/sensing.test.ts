import { describe, expect, it } from 'vitest'
import { assessArousal } from './arousal'
import { parseHeartRateMeasurement, type HeartRateSample } from './heartRate'
import { adaptiveStep, INITIAL_TRIGGER, type TriggerState } from './trigger'

const sample = (t: number, bpm: number, extra: Partial<HeartRateSample> = {}): HeartRateSample => ({
  t,
  bpm,
  contactSupported: false,
  contactDetected: null,
  rrMs: [],
  ...extra,
})

// Cases ported from the control app's integrations/watch/test_watch_core.py.
describe('parseHeartRateMeasurement', () => {
  it('decodes energy before RR and converts 1/1024 s units', () => {
    const m = parseHeartRateMeasurement(new Uint8Array([0x1e, 75, 0xd2, 0x04, 0x00, 0x04, 0x00, 0x02]))
    expect(m.bpm).toBe(75)
    expect(m.contactSupported).toBe(true)
    expect(m.contactDetected).toBe(true)
    expect(m.energyExpendedKj).toBe(1234)
    expect(m.rrRaw1024).toEqual([1024, 512])
    expect(m.rrMs).toEqual([1000, 500])
  })

  it('decodes a uint16 heart rate', () => {
    const m = parseHeartRateMeasurement(new Uint8Array([0x11, 0x2c, 0x01, 0x00, 0x04]))
    expect(m.bpm).toBe(300)
    expect(m.format).toBe('uint16')
    expect(m.rrMs).toEqual([1000])
  })

  it('rejects a partial RR field', () => {
    expect(() => parseHeartRateMeasurement(new Uint8Array([0x10, 70, 0x01]))).toThrow(/partial RR/)
  })

  it('reads a value inside a larger buffer (as Web Bluetooth DataViews are)', () => {
    const backing = new Uint8Array([0xff, 0x00, 72, 0xff])
    expect(parseHeartRateMeasurement(backing.subarray(1, 3)).bpm).toBe(72)
  })
})

describe('assessArousal', () => {
  it('flags a short heart-rate rise without calling it stress', () => {
    const samples = [
      ...Array.from({ length: 61 }, (_, s) => sample(s, 70)),
      ...Array.from({ length: 15 }, (_, i) => sample(61 + i, 78)),
    ]
    const a = assessArousal(samples, 75, { thresholdBpm: 5 })
    expect(a.status).toBe('possible_arousal')
    expect(a.possible).toBe(true)
    expect(a.deltaBpm).toBe(8)
    expect(a.referenceSource).toBe('rolling')
  })

  it('refuses to interpret bad contact', () => {
    const samples = Array.from({ length: 20 }, (_, s) =>
      sample(s, 90, { contactSupported: true, contactDetected: false }),
    )
    const a = assessArousal(samples, 19, { baselineBpm: 70 })
    expect(a.status).toBe('signal_unreliable')
    expect(a.possible).toBe(false)
  })

  it('calls a missing signal unreliable', () => {
    expect(assessArousal([], 100).status).toBe('signal_unreliable')
  })

  it('uses the calibrated baseline while the rolling reference builds', () => {
    const samples = Array.from({ length: 8 }, (_, s) => sample(s, 80))
    expect(assessArousal(samples, 7).status).toBe('establishing_reference')
    const a = assessArousal(samples, 7, { baselineBpm: 72 })
    expect(a).toMatchObject({ status: 'possible_arousal', referenceSource: 'calibrated_baseline', deltaBpm: 8 })
  })

  it('stays normal for a steady heart rate', () => {
    const samples = Array.from({ length: 90 }, (_, s) => sample(s, 72 + (s % 3)))
    expect(assessArousal(samples, 89).status).toBe('normal')
  })
})

describe('adaptiveStep', () => {
  const run = (flags: [number, boolean][]) => {
    let state: TriggerState = INITIAL_TRIGGER
    const fired: number[] = []
    for (const [t, flagged] of flags) {
      const r = adaptiveStep(state, flagged, t)
      state = r.state
      if (r.fire) fired.push(t)
    }
    return fired
  }

  it('fires when the flag goes up, not while it stays up', () => {
    expect(run([[0, false], [1000, true], [2000, true], [10_000, true]])).toEqual([1000])
  })

  it('fires again if the flag is still up 15 s after the last delivery', () => {
    expect(run([[1000, true], [15_999, true], [16_000, true], [31_000, true]])).toEqual([1000, 16_000, 31_000])
  })

  it('fires on each new rise', () => {
    expect(run([[1000, true], [2000, false], [3000, true]])).toEqual([1000, 3000])
  })
})
