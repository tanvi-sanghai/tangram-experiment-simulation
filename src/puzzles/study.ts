// Generated from the solution sheets (tangram puzzles/1s.pdf … 9s.pdf in the control app)
// by fitting each coloured piece and snapping the pieces together. 1 unit = side of the square.
// Coordinates with √2 in them are rounded to 4 decimals; shared corners round identically.
import { pt } from '../geometry/vec'
import type { Puzzle } from './puzzles'

export const STUDY_PUZZLES: Puzzle[] = [
  {
    id: 'study-1',
    name: 'Puzzle 1',
    slots: [
      { piece: 'L1', type: 'large', vertices: [pt(1.4142, 1.4142), pt(2.8284, 2.8284), pt(0, 2.8284)] },
      { piece: 'L2', type: 'large', vertices: [pt(1.4142, 1.4142), pt(0, 0), pt(2.8284, 0)] },
      { piece: 'M', type: 'medium', vertices: [pt(2.1213, 2.1213), pt(2.1213, 0.7071), pt(3.5355, 2.1213)] },
      { piece: 'S1', type: 'small', vertices: [pt(1.4142, 1.4142), pt(2.1213, 0.7071), pt(2.1213, 2.1213)] },
      { piece: 'S2', type: 'small', vertices: [pt(3.5355, 0.7071), pt(2.8284, 0), pt(4.2426, 0)] },
      { piece: 'SQ', type: 'square', vertices: [pt(2.8284, 0), pt(3.5355, 0.7071), pt(2.8284, 1.4142), pt(2.1213, 0.7071)] },
      { piece: 'P', type: 'parallelogram', vertices: [pt(4.2426, 2.8284), pt(3.5355, 2.1213), pt(2.1213, 2.1213), pt(2.8284, 2.8284)] },
    ],
  },
  {
    id: 'study-2',
    name: 'Puzzle 2',
    slots: [
      { piece: 'L1', type: 'large', vertices: [pt(2, 1), pt(2, 3), pt(0, 1)] },
      { piece: 'L2', type: 'large', vertices: [pt(2, 3), pt(2, 1), pt(4, 3)] },
      { piece: 'M', type: 'medium', vertices: [pt(2, 0), pt(3, 1), pt(1, 1)] },
      { piece: 'S1', type: 'small', vertices: [pt(3, 1), pt(3, 2), pt(2, 1)] },
      { piece: 'S2', type: 'small', vertices: [pt(1, 0), pt(2, 0), pt(1, 1)] },
      { piece: 'SQ', type: 'square', vertices: [pt(0, 0), pt(1, 0), pt(1, 1), pt(0, 1)] },
      { piece: 'P', type: 'parallelogram', vertices: [pt(4, 3), pt(4, 2), pt(3, 1), pt(3, 2)] },
    ],
  },
  {
    id: 'study-3',
    name: 'Puzzle 3',
    slots: [
      { piece: 'L1', type: 'large', vertices: [pt(2, 1), pt(2, 3), pt(0, 1)] },
      { piece: 'L2', type: 'large', vertices: [pt(0, 3), pt(0, 1), pt(2, 3)] },
      { piece: 'M', type: 'medium', vertices: [pt(3, 2), pt(2, 3), pt(2, 1)] },
      { piece: 'S1', type: 'small', vertices: [pt(3, 0), pt(3, 1), pt(2, 0)] },
      { piece: 'S2', type: 'small', vertices: [pt(1, 1), pt(0, 1), pt(1, 0)] },
      { piece: 'SQ', type: 'square', vertices: [pt(1, 0), pt(2, 0), pt(2, 1), pt(1, 1)] },
      { piece: 'P', type: 'parallelogram', vertices: [pt(3, 2), pt(3, 1), pt(2, 0), pt(2, 1)] },
    ],
  },
  {
    id: 'study-4',
    name: 'Puzzle 4',
    slots: [
      { piece: 'L1', type: 'large', vertices: [pt(2.8284, 1.4142), pt(1.4142, 2.8284), pt(1.4142, 0)] },
      { piece: 'L2', type: 'large', vertices: [pt(0, 1.4142), pt(1.4142, 0), pt(1.4142, 2.8284)] },
      { piece: 'M', type: 'medium', vertices: [pt(0, 2.8284), pt(0, 1.4142), pt(1.4142, 2.8284)] },
      { piece: 'S1', type: 'small', vertices: [pt(2.1213, 2.1213), pt(2.8284, 1.4142), pt(2.8284, 2.8284)] },
      { piece: 'S2', type: 'small', vertices: [pt(1.4142, 4.2426), pt(0.7071, 3.5355), pt(2.1213, 3.5355)] },
      { piece: 'SQ', type: 'square', vertices: [pt(2.1213, 2.1213), pt(2.8284, 2.8284), pt(2.1213, 3.5355), pt(1.4142, 2.8284)] },
      { piece: 'P', type: 'parallelogram', vertices: [pt(2.1213, 3.5355), pt(1.4142, 2.8284), pt(0, 2.8284), pt(0.7071, 3.5355)] },
    ],
  },
  {
    id: 'study-5',
    name: 'Puzzle 5',
    slots: [
      { piece: 'L1', type: 'large', vertices: [pt(1.4142, 1.5858), pt(2.8284, 3), pt(0, 3)] },
      { piece: 'L2', type: 'large', vertices: [pt(1.4142, 1.4142), pt(0, 0), pt(2.8284, 0)] },
      { piece: 'M', type: 'medium', vertices: [pt(1.8284, 1), pt(2.8284, 0), pt(2.8284, 2)] },
      { piece: 'S1', type: 'small', vertices: [pt(0, 2), pt(1, 2), pt(0, 3)] },
      { piece: 'S2', type: 'small', vertices: [pt(0, 1), pt(0, 0), pt(1, 1)] },
      { piece: 'SQ', type: 'square', vertices: [pt(0, 1), pt(1, 1), pt(1, 2), pt(0, 2)] },
      { piece: 'P', type: 'parallelogram', vertices: [pt(2.8284, 3), pt(2.8284, 2), pt(1.8284, 1), pt(1.8284, 2)] },
    ],
  },
  {
    id: 'study-6',
    name: 'Puzzle 6',
    slots: [
      { piece: 'L1', type: 'large', vertices: [pt(2, 0), pt(2, 2), pt(0, 0)] },
      { piece: 'L2', type: 'large', vertices: [pt(4, 2), pt(4, 0), pt(6, 2)] },
      { piece: 'M', type: 'medium', vertices: [pt(3, 1), pt(4, 0), pt(4, 2)] },
      { piece: 'S1', type: 'small', vertices: [pt(2, 0), pt(3, 0), pt(2, 1)] },
      { piece: 'S2', type: 'small', vertices: [pt(3, 2), pt(3, 1), pt(4, 2)] },
      { piece: 'SQ', type: 'square', vertices: [pt(2, 1), pt(3, 1), pt(3, 2), pt(2, 2)] },
      { piece: 'P', type: 'parallelogram', vertices: [pt(4, 0), pt(3, 0), pt(2, 1), pt(3, 1)] },
    ],
  },
  {
    id: 'study-7',
    name: 'Puzzle 7',
    slots: [
      { piece: 'L1', type: 'large', vertices: [pt(4.2426, 1.4142), pt(5.6569, 2.8284), pt(2.8284, 2.8284)] },
      { piece: 'L2', type: 'large', vertices: [pt(1.4142, 1.4142), pt(2.8284, 2.8284), pt(0, 2.8284)] },
      { piece: 'M', type: 'medium', vertices: [pt(2.8284, 1.4142), pt(2.8284, 2.8284), pt(1.4142, 1.4142)] },
      { piece: 'S1', type: 'small', vertices: [pt(4.2426, 1.4142), pt(3.5355, 2.1213), pt(3.5355, 0.7071)] },
      { piece: 'S2', type: 'small', vertices: [pt(2.1213, 0.7071), pt(2.8284, 1.4142), pt(1.4142, 1.4142)] },
      { piece: 'SQ', type: 'square', vertices: [pt(2.8284, 0), pt(3.5355, 0.7071), pt(2.8284, 1.4142), pt(2.1213, 0.7071)] },
      { piece: 'P', type: 'parallelogram', vertices: [pt(2.8284, 2.8284), pt(3.5355, 2.1213), pt(3.5355, 0.7071), pt(2.8284, 1.4142)] },
    ],
  },
  {
    id: 'study-8',
    name: 'Puzzle 8',
    slots: [
      { piece: 'L1', type: 'large', vertices: [pt(3, 3), pt(3, 5), pt(1, 3)] },
      { piece: 'L2', type: 'large', vertices: [pt(0, 4), pt(0, 2), pt(2, 4)] },
      { piece: 'M', type: 'medium', vertices: [pt(0, 1), pt(1, 0), pt(1, 2)] },
      { piece: 'S1', type: 'small', vertices: [pt(0, 0), pt(1, 0), pt(0, 1)] },
      { piece: 'S2', type: 'small', vertices: [pt(2, 5), pt(2, 4), pt(3, 5)] },
      { piece: 'SQ', type: 'square', vertices: [pt(0, 4), pt(1, 4), pt(1, 5), pt(0, 5)] },
      { piece: 'P', type: 'parallelogram', vertices: [pt(1, 3), pt(1, 2), pt(0, 1), pt(0, 2)] },
    ],
  },
  {
    id: 'study-9',
    name: 'Puzzle 9',
    slots: [
      { piece: 'L1', type: 'large', vertices: [pt(3.5355, 1.4142), pt(4.9497, 2.8284), pt(2.1213, 2.8284)] },
      { piece: 'L2', type: 'large', vertices: [pt(2.1213, 2.8284), pt(0.7071, 1.4142), pt(3.5355, 1.4142)] },
      { piece: 'M', type: 'medium', vertices: [pt(0.7071, 2.8284), pt(0.7071, 1.4142), pt(2.1213, 2.8284)] },
      { piece: 'S1', type: 'small', vertices: [pt(3.1213, 0), pt(3.1213, 1), pt(2.1213, 0)] },
      { piece: 'S2', type: 'small', vertices: [pt(2.8284, 0.7071), pt(3.5355, 1.4142), pt(2.1213, 1.4142)] },
      { piece: 'SQ', type: 'square', vertices: [pt(0.7071, 0), pt(1.4142, 0.7071), pt(0.7071, 1.4142), pt(0, 0.7071)] },
      { piece: 'P', type: 'parallelogram', vertices: [pt(2.8284, 0.7071), pt(2.1213, 0), pt(0.7071, 0), pt(1.4142, 0.7071)] },
    ],
  },
]
