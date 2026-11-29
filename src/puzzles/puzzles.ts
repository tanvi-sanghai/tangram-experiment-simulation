import type { Polygon } from '../geometry/polygon'
import type { PieceId, PieceType } from '../geometry/pieces'
import { pt } from '../geometry/vec'
import { STUDY_PUZZLES } from './study'

/** One piece's place in the solution. Same-type pieces are interchangeable. */
export interface Slot {
  type: PieceType
  vertices: Polygon
  /** The coloured piece the reference solution sheet puts here (hints name pieces by colour). */
  piece?: PieceId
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

export const PRACTICE_PUZZLE: Puzzle = {
  id: 'practice',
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
}

export const PUZZLES: Puzzle[] = [PRACTICE_PUZZLE, ...STUDY_PUZZLES]
