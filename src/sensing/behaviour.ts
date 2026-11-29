/**
 * Stand-in for the arousal flag when no heart-rate sensor is available.
 *
 * It flags moments that look like getting stuck, from play alone: no progress
 * (correct pieces) for a while, combined with either rapid trial and error or
 * sitting idle. This is not physiology and should not be reported as such; it
 * lets the adaptive timing policy run without hardware.
 */

export const BEHAVIOUR_DEFAULTS = {
  /** No new correct piece for this long. */
  stallMs: 25_000,
  /** Window for counting recent actions. */
  windowMs: 15_000,
  /** Moves, rotations and flips in the window that count as trial and error. */
  churnActions: 6,
  /** No action at all for this long counts as idle. */
  idleMs: 15_000,
}

export interface BehaviourAssessment {
  stuck: boolean
  reason: 'trial_and_error' | 'idle' | null
  sinceProgressMs: number
  recentActions: number
  idleMs: number
}

/** All times are round time in ms. */
export function assessBehaviour(
  now: number,
  lastProgressAt: number,
  actionTimes: number[],
  options: Partial<typeof BEHAVIOUR_DEFAULTS> = {},
): BehaviourAssessment {
  const o = { ...BEHAVIOUR_DEFAULTS, ...options }
  const sinceProgressMs = now - lastProgressAt
  const recentActions = actionTimes.filter((t) => t > now - o.windowMs && t <= now).length
  const lastAction = actionTimes.filter((t) => t <= now).reduce((a, b) => Math.max(a, b), 0)
  const idleMs = now - lastAction
  const stalled = sinceProgressMs >= o.stallMs
  const reason = !stalled ? null : recentActions >= o.churnActions ? 'trial_and_error' : idleMs >= o.idleMs ? 'idle' : null
  return { stuck: reason !== null, reason, sinceProgressMs, recentActions, idleMs }
}
