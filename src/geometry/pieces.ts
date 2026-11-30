import { vertexCentroid, type Polygon } from './polygon'
import { add, pt, rotate, sub, tidy, type Point } from './vec'

/**
 * Unit: the leg of a small triangle = 1. The full set has area 8.
 *   large triangle: legs 2      (area 2, x2)
 *   medium triangle: legs √2    (area 1)
 *   small triangle: legs 1      (area 0.5, x2)
 *   square: side 1              (area 1)
 *   parallelogram: sides 1, √2  (area 1)
 */
export type PieceType = 'large' | 'medium' | 'small' | 'square' | 'parallelogram'
export type PieceId = 'L1' | 'L2' | 'M' | 'S1' | 'S2' | 'SQ' | 'P'

export interface PieceDef {
  id: PieceId
  type: PieceType
  /** Colour name used in hints ("the red large triangle"). */
  colorName: string
  color: string
  /** Outline in local coordinates, centred on the centroid. */
  shape: Polygon
}

const R2 = Math.SQRT2

const RAW: Record<PieceType, Polygon> = {
  large: [pt(0, 0), pt(2, 0), pt(0, 2)],
  medium: [pt(0, 0), pt(R2, 0), pt(0, R2)],
  small: [pt(0, 0), pt(1, 0), pt(0, 1)],
  square: [pt(0, 0), pt(1, 0), pt(1, 1), pt(0, 1)],
  parallelogram: [pt(0, 0), pt(1, 0), pt(2, 1), pt(1, 1)],
}

function centred(poly: Polygon): Polygon {
  const c = vertexCentroid(poly)
  return poly.map((p) => tidy(sub(p, c)))
}

// Colour names follow the physical set used in the study (config/study.json of the control app);
// the hints refer to pieces by these names.
export const PIECES: PieceDef[] = [
  { id: 'L1', type: 'large', colorName: 'blue', color: '#3f7fd0', shape: centred(RAW.large) },
  { id: 'L2', type: 'large', colorName: 'orange', color: '#f08a48', shape: centred(RAW.large) },
  { id: 'M', type: 'medium', colorName: 'pink', color: '#e77fb0', shape: centred(RAW.medium) },
  { id: 'S1', type: 'small', colorName: 'red', color: '#e2554a', shape: centred(RAW.small) },
  { id: 'S2', type: 'small', colorName: 'purple', color: '#8f66d0', shape: centred(RAW.small) },
  { id: 'SQ', type: 'square', colorName: 'green', color: '#46b07a', shape: centred(RAW.square) },
  { id: 'P', type: 'parallelogram', colorName: 'yellow', color: '#f3c24f', shape: centred(RAW.parallelogram) },
]

export const PIECE_BY_ID: Record<PieceId, PieceDef> = Object.fromEntries(
  PIECES.map((p) => [p.id, p]),
) as Record<PieceId, PieceDef>

/** Where a piece is on the board. */
export interface PieceState {
  id: PieceId
  /** Centroid position in board coordinates. */
  pos: Point
  /** Rotation in 45° steps, 0–7, clockwise on screen. */
  rot: number
  /** Mirrored left–right before rotating. Only changes the parallelogram's shape. */
  flipped: boolean
}

export const ROT_STEP = Math.PI / 4

export function worldVertices(state: PieceState): Polygon {
  const def = PIECE_BY_ID[state.id]
  return def.shape.map((p) => {
    const f = state.flipped ? pt(-p.x, p.y) : p
    return tidy(add(rotate(f, state.rot * ROT_STEP), state.pos))
  })
}
