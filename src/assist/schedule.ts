/**
 * The three study conditions. 'scheduled' is the paper's "constant" condition
 * (help every 30 s); the label follows the final paper.
 */
export type Condition = 'none' | 'scheduled' | 'adaptive'

export const CONDITION_LABEL: Record<Condition, string> = {
  none: 'No assistance',
  scheduled: 'Constant (every 30 s)',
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
