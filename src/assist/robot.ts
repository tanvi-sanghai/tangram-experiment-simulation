import { add, dist, pt, sub, type Point } from '../geometry/vec'

/**
 * A two-link arm mounted above the middle of the board, standing in for the
 * Orangewood arm. It picks a piece up from the tray and puts it down in the
 * delivery area without turning it, as the physical arm did; the participant
 * still has to place it.
 */
export const ARM = {
  base: pt(10.8, -0.3),
  upper: 6.8,
  fore: 6.8,
  rest: pt(12.8, 2.4),
}

/** How long one fetch takes. The round clock is paused meanwhile. */
export const FETCH_MS = 3000

export interface ArmPose {
  elbow: Point
  hand: Point
}

/** Two-link inverse kinematics; targets out of reach are approached as far as possible. */
export function armPose(target: Point): ArmPose {
  const { base, upper, fore } = ARM
  const v = sub(target, base)
  const d = Math.min(Math.max(Math.hypot(v.x, v.y), 0.1), upper + fore - 1e-6)
  const a = Math.atan2(v.y, v.x)
  const phi = Math.acos(Math.min(1, Math.max(-1, (upper ** 2 + d ** 2 - fore ** 2) / (2 * upper * d))))
  return {
    elbow: add(base, pt(upper * Math.cos(a + phi), upper * Math.sin(a + phi))),
    hand: add(base, pt(d * Math.cos(a), d * Math.sin(a))),
  }
}

const ease = (u: number) => (u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2)
const lerp = (a: Point, b: Point, u: number) => pt(a.x + (b.x - a.x) * ease(u), a.y + (b.y - a.y) * ease(u))
const span = (t: number, start: number, end: number) => Math.min(1, Math.max(0, (t - start) / (end - start)))

/** Phases of a fetch, as fractions of FETCH_MS. */
const REACH_END = 0.33
const GRIP_END = 0.43
const CARRY_END = 0.8
const RELEASE_END = 0.86

export interface FetchFrame {
  hand: Point
  /** Gripper fingers closed. */
  closed: boolean
  /** Where the carried piece is drawn, while the arm holds it. */
  carried: Point | null
}

/** Where everything is at fraction t (0–1) of a fetch from `from` to `to`. */
export function fetchFrame(t: number, from: Point, to: Point): FetchFrame {
  let hand: Point
  if (t < REACH_END) hand = lerp(ARM.rest, from, span(t, 0, REACH_END))
  else if (t < GRIP_END) hand = from
  else if (t < CARRY_END) hand = lerp(from, to, span(t, GRIP_END, CARRY_END))
  else if (t < RELEASE_END) hand = to
  else hand = lerp(to, ARM.rest, span(t, RELEASE_END, 1))
  const holding = t >= (REACH_END + GRIP_END) / 2 && t < (CARRY_END + RELEASE_END) / 2
  return { hand, closed: holding, carried: holding ? hand : null }
}

/** Whether the arm can reach every point it needs to. */
export const reachable = (p: Point) => dist(p, ARM.base) <= ARM.upper + ARM.fore
