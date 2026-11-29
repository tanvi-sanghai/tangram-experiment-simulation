import { worldVertices, type PieceState } from './pieces'
import { add, dist, sub, type Point } from './vec'

export interface SnapOptions {
  /** Specific points to snap to: silhouette corners and the corners of other pieces. */
  anchors: Point[]
  /** Distance within which a piece corner jumps onto an anchor. */
  anchorRadius?: number
  /** Fallback lattice (step and origin), used when no anchor is close. */
  lattice?: { step: number; origin: Point }
  latticeRadius?: number
}

/**
 * Move the piece so its corner closest to an anchor sits exactly on it.
 * Returns the piece unchanged when nothing is close enough.
 */
export function snapPiece(piece: PieceState, opts: SnapOptions): PieceState {
  const verts = worldVertices(piece)
  const anchorRadius = opts.anchorRadius ?? 0.3

  let best: { delta: Point; d: number } | null = null
  for (const v of verts) {
    for (const a of opts.anchors) {
      const d = dist(v, a)
      if (d < anchorRadius && (!best || d < best.d)) best = { delta: sub(a, v), d }
    }
  }

  if (!best && opts.lattice) {
    const { step, origin } = opts.lattice
    const radius = opts.latticeRadius ?? 0.15
    for (const v of verts) {
      const g = {
        x: origin.x + Math.round((v.x - origin.x) / step) * step,
        y: origin.y + Math.round((v.y - origin.y) / step) * step,
      }
      const d = dist(v, g)
      if (d < radius && (!best || d < best.d)) best = { delta: sub(g, v), d }
    }
  }

  if (!best || best.d === 0) return piece
  return { ...piece, pos: add(piece.pos, best.delta) }
}
