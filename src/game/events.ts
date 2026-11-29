/**
 * One entry in a round's append-only event log. `t` is pause-adjusted round time
 * in ms (the paper's round-duration clock); `wall` is Date.now().
 *
 * Kinds so far: round_start, move, rotate, flip, pause, resume, round_end,
 * intervention_due, hint, robot_start, robot_done.
 */
export interface GameEvent {
  t: number
  wall: number
  kind: string
  [field: string]: unknown
}
