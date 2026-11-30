import { add, dist, pt, sub, type Point } from '../geometry/vec'

/**
 * A three-link arm standing in for the Orangewood arm. It stands in its own
 * station at the right of the board, folded into a zig-zag while idle, with the
 * delivery spot at its feet. To help, it unfolds across the board, picks a piece
 * up from the tray and puts it down at the delivery spot without turning it, as
 * the physical arm did; the participant still has to place it.
 */
const LINK = 4.6
const BASE = pt(14.2, 6.35)

/** The folded resting pose: up, back down, up again, all inside the station. */
function folded(): Point[] {
  const deg = Math.PI / 180
  const step = (p: Point, angle: number) => add(p, pt(LINK * Math.cos(angle * deg), LINK * Math.sin(angle * deg)))
  const j1 = step(BASE, -100)
  const j2 = step(j1, 75)
  const hand = step(j2, -95)
  return [BASE, j1, j2, hand]
}

const REST_POSE = folded()

export const ARM = {
  base: BASE,
  links: [LINK, LINK, LINK],
  /** Where the gripper waits while the arm is folded. */
  rest: REST_POSE[3],
}

/** How long one fetch takes. The round clock is paused meanwhile. */
export const FETCH_MS = 3000

export interface ArmPose {
  /** Base, two joints, and the hand. */
  joints: Point[]
  hand: Point
}

const toward = (from: Point, to: Point, length: number) => {
  const d = sub(to, from)
  const n = Math.hypot(d.x, d.y) || 1
  return add(from, pt((d.x / n) * length, (d.y / n) * length))
}

/** Link directions of a pose. */
const angles = (pose: Point[]) => pose.slice(1).map((p, i) => Math.atan2(p.y - pose[i].y, p.x - pose[i].x))

/** A pose part-way (0–1) from `pose` to the folded one, turning each link the short way round. */
function towardFold(pose: Point[], w: number): Point[] {
  const from = angles(pose)
  const to = angles(REST_POSE)
  const out = [BASE]
  from.forEach((a, i) => {
    let d = to[i] - a
    d = Math.atan2(Math.sin(d), Math.cos(d))
    const ang = a + d * w
    out.push(add(out[i], pt(LINK * Math.cos(ang), LINK * Math.sin(ang))))
  })
  return out
}

/**
 * Inverse kinematics (FABRIK). Starting from the previous frame's pose keeps the
 * motion continuous; without one it starts from the folded pose. Targets out of
 * reach are approached as far as possible, with the arm straight. `fold` (0–1)
 * first bends the starting pose toward the folded one, so on the way back the arm
 * arrives folded instead of snapping into the fold at the end.
 */
export function armPose(target: Point, start: Point[] = REST_POSE, fold = 0): ArmPose {
  const joints = (fold > 0 ? towardFold(start, fold) : start).map((p) => ({ ...p }))
  const total = LINK * 3
  if (dist(BASE, target) >= total) {
    for (let i = 1; i < joints.length; i++) joints[i] = toward(joints[i - 1], target, LINK)
    return { joints, hand: joints[3] }
  }
  for (let iter = 0; iter < 40; iter++) {
    joints[3] = { ...target }
    for (let i = 2; i >= 0; i--) joints[i] = toward(joints[i + 1], joints[i], LINK)
    joints[0] = { ...BASE }
    for (let i = 1; i < joints.length; i++) joints[i] = toward(joints[i - 1], joints[i], LINK)
    if (dist(joints[3], target) < 1e-6) break
  }
  return { joints, hand: joints[3] }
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
  /** How far the arm's shape should have returned to its fold (0–1), on the way back. */
  fold: number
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
  const fold = ease(span(t, RELEASE_END, 1))
  return { hand, fold, closed: holding, carried: holding ? hand : null }
}

/** Whether the arm can reach every point it needs to. */
export const reachable = (p: Point) => dist(p, ARM.base) <= ARM.links.reduce((a, b) => a + b, 0)
