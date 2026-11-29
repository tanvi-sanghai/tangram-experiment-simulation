import { describe, expect, it } from 'vitest'
import { isSolved } from '../geometry/completion'
import { PIECES, worldVertices, type PieceState } from '../geometry/pieces'
import { vertexCentroid } from '../geometry/polygon'
import { add, dist, pt } from '../geometry/vec'
import { PUZZLES } from '../puzzles/puzzles'
import { initialPieces } from './layout'
import { settle } from './useTangram'

/** Small deterministic random generator so failures reproduce. */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 2 ** 32
    return seed / 2 ** 32
  }
}

describe.each(PUZZLES)('playing $id', (puzzle) => {
  it.each([1, 2, 3, 4, 5])('solves when pieces are dropped up to 0.2 off and snapped (seed %i)', (seed) => {
    const rand = rng(seed)
    const offset = pt(9 + Math.round(rand() * 4) / 2, 0.5 + Math.round(rand() * 2) / 2)
    // The target for each piece: rotation/flip and centroid matching a slot of its type.
    const free = [...puzzle.slots]
    const targets = PIECES.map((def) => {
      const i = free.findIndex((s) => s.type === def.type)
      const [slot] = free.splice(i, 1)
      const verts = slot.vertices.map((v) => add(v, offset))
      const pos = vertexCentroid(verts)
      for (const flipped of [false, true])
        for (let rot = 0; rot < 8; rot++) {
          const s: PieceState = { id: def.id, pos, rot, flipped }
          if (worldVertices(s).every((v) => verts.some((t) => dist(v, t) < 1e-3))) return s
        }
      throw new Error('no fit')
    })
    // Place pieces in a random order, each dropped a little off, then snapped like a real drop.
    // A player aims relative to the pieces already down, so once the first piece has snapped
    // (possibly shifting onto the grid) later pieces are aimed with that same shift.
    let pieces = initialPieces()
    let drift = pt(0, 0)
    // People build outwards: each next piece touches one already placed.
    const touches = (a: PieceState, b: PieceState) =>
      worldVertices(a).some((v) => worldVertices(b).some((w) => dist(v, w) < 1e-3))
    const order: PieceState[] = []
    const rest = [...targets]
    while (rest.length) {
      const options = order.length ? rest.filter((r) => order.some((o) => touches(r, o))) : rest
      const pick = (options.length ? options : rest)[Math.floor(rand() * (options.length || rest.length))]
      order.push(pick)
      rest.splice(rest.indexOf(pick), 1)
    }
    order.forEach((t, i) => {
      const err = 0.2 * rand()
      const a = rand() * 2 * Math.PI
      const aim = add(t.pos, drift)
      const dropped = { ...t, pos: add(aim, pt(err * Math.cos(a), err * Math.sin(a))) }
      pieces = settle([...pieces.filter((p) => p.id !== t.id), dropped], t.id)
      const placed = pieces.find((p) => p.id === t.id)!
      if (i === 0) drift = pt(placed.pos.x - t.pos.x, placed.pos.y - t.pos.y)
      else expect(dist(placed.pos, aim), `${t.id} snapped to the wrong spot`).toBeLessThan(1e-3)
    })
    expect(isSolved(puzzle.slots, pieces)).toBe(true)
  })
})
