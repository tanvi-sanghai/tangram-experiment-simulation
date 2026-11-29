/**
 * When the adaptive condition offers help, given the arousal flag over time:
 * as soon as the flag goes up, then again if it is still up 15 s after the last
 * delivery (DIGITAL_APP_PLAN.md, "Timing policies"). Times are round time in ms.
 */
export const ADAPTIVE_RECUR_MS = 15_000

export interface TriggerState {
  flagged: boolean
  lastFiredAt: number | null
}

export const INITIAL_TRIGGER: TriggerState = { flagged: false, lastFiredAt: null }

export function adaptiveStep(
  state: TriggerState,
  flagged: boolean,
  t: number,
  recurMs = ADAPTIVE_RECUR_MS,
): { state: TriggerState; fire: boolean } {
  const rising = flagged && !state.flagged
  const recurring = flagged && state.lastFiredAt !== null && t - state.lastFiredAt >= recurMs
  const fire = rising || recurring
  return { state: { flagged, lastFiredAt: fire ? t : state.lastFiredAt }, fire }
}
