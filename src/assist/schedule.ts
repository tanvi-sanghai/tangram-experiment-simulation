/** The three study conditions. Adaptive (physiology-triggered) arrives in Phase 4. */
export type Condition = 'none' | 'scheduled' | 'adaptive'

export const CONDITION_LABEL: Record<Condition, string> = {
  none: 'No assistance',
  scheduled: 'Scheduled (every 30 s)',
  adaptive: 'Adaptive (arousal-triggered)',
}

export const SCHEDULE_INTERVAL_MS = 30_000

/**
 * When scheduled assistance is offered, in pause-adjusted round time: every
 * 30 s, so nine offers in a five-minute round. None at the very end, when the
 * round is over.
 */
export function scheduledTimes(roundMs: number, interval = SCHEDULE_INTERVAL_MS): number[] {
  const times: number[] = []
  for (let t = interval; t < roundMs; t += interval) times.push(t)
  return times
}
