import type { HeartRateSample } from './heartRate'

/**
 * Heart-rate-rise detector, ported from live_arousal_assessment in the control
 * app's integrations/watch/watch_core.py (the heart-rate part; the HRV quality
 * report there never affected the flag).
 *
 * It does not classify stress. It flags a rise of the median heart rate over the
 * last 15 s against the median of the 60 s before that (or a calibrated
 * baseline while that reference builds), and refuses to interpret a weak or
 * poorly-attached signal.
 */

export type ArousalStatus = 'signal_unreliable' | 'establishing_reference' | 'possible_arousal' | 'normal'

export interface ArousalAssessment {
  status: ArousalStatus
  possible: boolean
  deltaBpm: number | null
  currentMedianBpm: number | null
  referenceMedianBpm: number | null
  referenceSource: 'rolling' | 'calibrated_baseline' | null
  currentSamples: number
  poorContactPct: number | null
}

export interface ArousalOptions {
  baselineBpm?: number | null
  currentSeconds?: number
  referenceSeconds?: number
  thresholdBpm?: number
  minimumCurrentSamples?: number
  minimumReferenceSamples?: number
}

export const AROUSAL_DEFAULTS = {
  currentSeconds: 15,
  referenceSeconds: 60,
  thresholdBpm: 5,
  minimumCurrentSamples: 5,
  minimumReferenceSamples: 10,
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

const plausible = (s: HeartRateSample) =>
  s.bpm !== null && s.bpm >= 30 && s.bpm <= 240 && s.contactDetected !== false

const round1 = (v: number) => Math.round(v * 10) / 10

export function assessArousal(samples: HeartRateSample[], now: number, options: ArousalOptions = {}): ArousalAssessment {
  const o = { ...AROUSAL_DEFAULTS, ...options }
  const currentStart = now - o.currentSeconds
  const referenceStart = currentStart - o.referenceSeconds
  const current = samples.filter((s) => s.t >= currentStart)
  const reference = samples.filter((s) => s.t >= referenceStart && s.t < currentStart)

  const currentHr = current.filter(plausible).map((s) => s.bpm!)
  const referenceHr = reference.filter(plausible).map((s) => s.bpm!)

  const withContact = current.filter((s) => s.contactSupported)
  const poorContactPct = withContact.length
    ? (100 * withContact.filter((s) => s.contactDetected === false).length) / withContact.length
    : null
  const reliable = currentHr.length >= o.minimumCurrentSamples && (poorContactPct === null || poorContactPct <= 20)

  const currentMedian = currentHr.length ? median(currentHr) : null
  let referenceMedian: number | null = null
  let referenceSource: ArousalAssessment['referenceSource'] = null
  if (referenceHr.length >= o.minimumReferenceSamples) {
    referenceMedian = median(referenceHr)
    referenceSource = 'rolling'
  } else if (o.baselineBpm != null && Number.isFinite(o.baselineBpm) && o.baselineBpm >= 30 && o.baselineBpm <= 240) {
    referenceMedian = o.baselineBpm
    referenceSource = 'calibrated_baseline'
  }

  const delta = currentMedian !== null && referenceMedian !== null ? currentMedian - referenceMedian : null

  let status: ArousalStatus
  if (!reliable) status = 'signal_unreliable'
  else if (referenceMedian === null) status = 'establishing_reference'
  else if (delta! >= o.thresholdBpm) status = 'possible_arousal'
  else status = 'normal'

  return {
    status,
    possible: status === 'possible_arousal',
    deltaBpm: delta === null ? null : round1(delta),
    currentMedianBpm: currentMedian === null ? null : round1(currentMedian),
    referenceMedianBpm: referenceMedian === null ? null : round1(referenceMedian),
    referenceSource,
    currentSamples: currentHr.length,
    poorContactPct,
  }
}
