import { PIECE_BY_ID, worldVertices, type PieceId, type PieceState } from './pieces'
import { bbox, containsPoint, type Polygon } from './polygon'
import { add, dist, sub, type Point } from './vec'
import type { Slot } from '../puzzles/puzzles'

const SAMPLE_STEP = 0.05
export const SOLVED_COVERAGE = 0.975

const shift = (poly: Polygon, d: Point): Polygon => poly.map((p) => add(p, d))

/**
 * Fraction of the silhouette covered by pieces (0–1), with the silhouette
 * already placed where it is being compared.
 *
 * The pieces have the same total area as the silhouette, so near-full coverage
 * also rules out pieces sticking out or overlapping, and any valid alternative
 * solution is accepted, not only the stored one.
 */
export function coverage(silhouette: Polygon[], pieces: Polygon[]): number {
  const b = bbox(silhouette)
  let inside = 0
  let covered = 0
  for (let x = b.minX + SAMPLE_STEP / 2; x < b.maxX; x += SAMPLE_STEP) {
    for (let y = b.minY + SAMPLE_STEP / 2; y < b.maxY; y += SAMPLE_STEP) {
      const p = { x, y }
      if (!silhouette.some((s) => containsPoint(s, p))) continue
      inside++
      if (pieces.some((q) => containsPoint(q, p))) covered++
    }
  }
  return inside === 0 ? 0 : covered / inside
}

/**
 * Solved when the pieces reproduce the silhouette: filling it where it is drawn
 * (`at`, the target's offset on the board), or anywhere when no position is given. A finished shape has exactly the silhouette's bounding box, which
 * gives the one offset worth testing.
 */
export function isSolved(slots: Slot[], pieces: PieceState[], at?: Point): boolean {
  const target = slots.map((s) => s.vertices)
  const placed = pieces.map(worldVertices)
  // On a fixed target, the shape must be filled where it is drawn.
  if (at) return coverage(target.map((t) => shift(t, at)), placed) >= SOLVED_COVERAGE
  const tb = bbox(target)
  const pb = bbox(placed)
  const tol = 0.1
  if (
    Math.abs(pb.maxX - pb.minX - (tb.maxX - tb.minX)) > tol ||
    Math.abs(pb.maxY - pb.minY - (tb.maxY - tb.minY)) > tol
  ) {
    return false
  }
  const offset = { x: pb.minX - tb.minX, y: pb.minY - tb.minY }
  return coverage(target.map((t) => shift(t, offset)), placed) >= SOLVED_COVERAGE
}

function sameVertices(a: Polygon, b: Polygon, tol: number): boolean {
  return a.length === b.length && a.every((p) => b.some((q) => dist(p, q) < tol))
}

/** Which stored-solution slot each correctly placed piece fills. */
export interface SolutionMatch {
  slotOf: Map<PieceId, number>
  /** Where the stored solution sits on the board for this match (null when nothing matches). */
  offset: Point | null
}

export function matchAtOffset(slots: Slot[], pieces: PieceState[], offset: Point, tol = 0.08): Map<PieceId, number> {
  const used = new Set<number>()
  const result = new Map<PieceId, number>()
  for (const piece of pieces) {
    const verts = worldVertices(piece)
    const type = PIECE_BY_ID[piece.id].type
    const idx = slots.findIndex(
      (s, i) => !used.has(i) && s.type === type && sameVertices(verts, shift(s.vertices, offset), tol),
    )
    if (idx >= 0) {
      used.add(idx)
      result.set(piece.id, idx)
    }
  }
  return result
}

/**
 * The largest set of pieces that sit in the stored solution's slots for some
 * placement of that solution on the board. Same-type pieces are interchangeable.
 * Used for partial-progress scoring and hint selection. Never shown to the
 * participant.
 *
 * Position on the board is free, so correctness is about pieces relative to
 * each other: a lone piece always "fits" somewhere and scores nothing.
 */
export function matchSolution(slots: Slot[], pieces: PieceState[], tol = 0.08): SolutionMatch {
  let best: SolutionMatch = { slotOf: new Map(), offset: null }
  const tried: Point[] = []
  for (const piece of pieces) {
    const type = PIECE_BY_ID[piece.id].type
    for (const slot of slots) {
      if (slot.type !== type) continue
      for (const v of worldVertices(piece)) {
        for (const s of slot.vertices) {
          const offset = sub(v, s)
          if (tried.some((t) => dist(t, offset) < 1e-3)) continue
          tried.push(offset)
          const match = matchAtOffset(slots, pieces, offset, tol)
          if (match.size > best.slotOf.size) best = { slotOf: match, offset }
        }
      }
    }
  }
  return best.slotOf.size >= 2 ? best : { slotOf: new Map(), offset: null }
}

/** Pieces in their solution places: on the target at `at` when given, else anywhere relative to each other. */
export function correctlyPlaced(slots: Slot[], pieces: PieceState[], at?: Point, tol = 0.08): Set<PieceId> {
  return new Set(at ? matchAtOffset(slots, pieces, at, tol).keys() : matchSolution(slots, pieces, tol).slotOf.keys())
}
