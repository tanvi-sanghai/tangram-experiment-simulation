import { coverage, matchAtOffset } from '../geometry/completion'
import type { PieceId, PieceState } from '../geometry/pieces'
import { bbox } from '../geometry/polygon'
import { pt, type Point } from '../geometry/vec'
import type { Puzzle, Slot } from './puzzles'

/**
 * Other correct ways to fill a target: the reference solution turned or
 * mirrored, whenever that maps the target's outline onto itself (the practice
 * square, for example, can be built in any of 8 orientations). The first
 * variant is always the reference solution itself, as on the operator's sheet.
 */

const cache = new WeakMap<Puzzle, Slot[][]>()

/** The 8 turns and mirrors of the square grid, as functions on vectors. */
const TRANSFORMS: ((v: Point) => Point)[] = [
  (v) => v,
  (v) => pt(-v.y, v.x),
  (v) => pt(-v.x, -v.y),
  (v) => pt(v.y, -v.x),
  (v) => pt(-v.x, v.y),
  (v) => pt(v.x, -v.y),
  (v) => pt(v.y, v.x),
  (v) => pt(-v.y, -v.x),
]

const round = (v: number) => Math.round(v * 1e4) / 1e4

export function solutionVariants(puzzle: Puzzle): Slot[][] {
  const known = cache.get(puzzle)
  if (known) return known
  const polys = puzzle.slots.map((s) => s.vertices)
  const b = bbox(polys)
  const c = pt((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2)
  const variants: Slot[][] = []
  for (const f of TRANSFORMS) {
    const slots = puzzle.slots.map((s) => ({
      ...s,
      vertices: s.vertices.map((v) => {
        const r = f(pt(v.x - c.x, v.y - c.y))
        return pt(round(r.x + c.x), round(r.y + c.y))
      }),
    }))
    // Keep it if it covers the same outline (and isn't one we already have).
    const same = coverage(polys, slots.map((s) => s.vertices)) > 0.999 && coverage(slots.map((s) => s.vertices), polys) > 0.999
    const key = (ss: Slot[]) => ss.map((s) => s.vertices.map((v) => `${v.x},${v.y}`).sort().join(';')).sort().join('|')
    if (same && !variants.some((v) => key(v) === key(slots))) variants.push(slots)
  }
  cache.set(puzzle, variants)
  return variants
}

export interface VariantMatch {
  /** The arrangement the player is following: the reference (0) or a turned/mirrored one. */
  variant: number
  slots: Slot[]
  /** Pieces in their places in that arrangement, and the slot each fills. */
  slotOf: Map<PieceId, number>
}

/** The arrangement that the most pieces on the target already agree with (the reference on a tie). */
export function bestVariant(puzzle: Puzzle, pieces: PieceState[], offset: Point): VariantMatch {
  let best: VariantMatch | null = null
  solutionVariants(puzzle).forEach((slots, variant) => {
    const slotOf = matchAtOffset(slots, pieces, offset)
    if (!best || slotOf.size > best.slotOf.size) best = { variant, slots, slotOf }
  })
  return best!
}
