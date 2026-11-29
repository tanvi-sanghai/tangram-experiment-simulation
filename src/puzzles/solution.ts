import { PIECES, worldVertices, type PieceDef, type PieceState } from '../geometry/pieces'
import { vertexCentroid } from '../geometry/polygon'
import { add, dist, pt, type Point } from '../geometry/vec'
import type { Puzzle, Slot } from './puzzles'

/** The rotation/flip/position that puts this piece exactly into the slot, if any. */
export function fitPiece(def: PieceDef, slot: Slot, offset: Point = pt(0, 0)): PieceState | null {
  const target = slot.vertices.map((v) => add(v, offset))
  const pos = vertexCentroid(target)
  for (const flipped of [false, true]) {
    for (let rot = 0; rot < 8; rot++) {
      const s: PieceState = { id: def.id, pos, rot, flipped }
      const verts = worldVertices(s)
      if (verts.length === target.length && verts.every((v) => target.some((t) => dist(v, t) < 1e-3))) {
        return s
      }
    }
  }
  return null
}

/**
 * Every piece placed into the stored solution, shifted by offset. Each slot gets
 * the coloured piece the sheet uses there when known, else any piece of its type.
 */
export function solutionStates(puzzle: Puzzle, offset: Point = pt(0, 0)): PieceState[] {
  const free = [...puzzle.slots]
  const take = (def: PieceDef) => {
    const own = free.findIndex((s) => s.piece === def.id)
    const i = own >= 0 ? own : free.findIndex((s) => s.type === def.type && !s.piece)
    return free.splice(i >= 0 ? i : free.findIndex((s) => s.type === def.type), 1)[0]
  }
  return PIECES.map((def) => {
    const s = fitPiece(def, take(def), offset)
    if (!s) throw new Error(`no fit for ${def.id} in ${puzzle.id}`)
    return s
  })
}
