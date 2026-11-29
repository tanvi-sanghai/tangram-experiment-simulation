import type { Polygon } from '../geometry/polygon'
import type { PieceType } from '../geometry/pieces'
import { pt } from '../geometry/vec'

/** One piece's place in the solution. Same-type pieces are interchangeable. */
export interface Slot {
  type: PieceType
  vertices: Polygon
}

export interface Puzzle {
  id: string
  name: string
  /** One known solution, in puzzle coordinates. The silhouette is the union of these slots. */
  slots: Slot[]
}

const tri = (type: PieceType, ...c: number[]): Slot => ({
  type,
  vertices: [pt(c[0], c[1]), pt(c[2], c[3]), pt(c[4], c[5])],
})
const quad = (type: PieceType, ...c: number[]): Slot => ({
  type,
  vertices: [pt(c[0], c[1]), pt(c[2], c[3]), pt(c[4], c[5]), pt(c[6], c[7])],
})

export const PUZZLES: Puzzle[] = [
  {
    id: 'study-2',
    name: 'Study puzzle 2',
    // Traced from tangram puzzles/2s.pdf in the control app (1 unit = side of the square).
    slots: [
      quad('square', 0, 0, 1, 0, 1, 1, 0, 1),
      tri('small', 1, 0, 2, 0, 1, 1),
      tri('medium', 1, 1, 3, 1, 2, 0),
      tri('large', 0, 1, 2, 1, 2, 3),
      tri('small', 2, 1, 3, 1, 3, 2),
      tri('large', 2, 1, 2, 3, 4, 3),
      quad('parallelogram', 3, 1, 4, 2, 4, 3, 3, 2),
    ],
  },
  {
    id: 'square',
    name: 'Practice: square',
    // The classic square, standing on a corner.
    slots: [
      tri('large', 0, 2, 2, 2, 2, 4),
      tri('large', 2, 2, 4, 2, 2, 4),
      tri('medium', 2, 0, 1, 1, 3, 1),
      tri('small', 3, 2, 4, 2, 3, 1),
      tri('small', 1, 2, 2, 1, 2, 2),
      quad('square', 2, 1, 3, 1, 3, 2, 2, 2),
      quad('parallelogram', 0, 2, 1, 1, 2, 1, 1, 2),
    ],
  },
  {
    id: 'rectangle',
    name: 'Rectangle',
    slots: [
      tri('large', 0, 0, 2, 0, 0, 2),
      tri('large', 2, 0, 2, 2, 0, 2),
      tri('medium', 2, 0, 4, 0, 3, 1),
      tri('small', 2, 0, 3, 1, 2, 1),
      tri('small', 3, 2, 4, 1, 4, 2),
      quad('square', 2, 1, 3, 1, 3, 2, 2, 2),
      quad('parallelogram', 3, 1, 4, 0, 4, 1, 3, 2),
    ],
  },
]
