import { describe, expect, it } from 'vitest'
import { PIECES, worldVertices, type PieceDef, type PieceState } from './pieces'
import { area, bbox, containsPoint, vertexCentroid } from './polygon'
import { correctlyPlaced, isSolved } from './completion'
import { snapPiece } from './snapping'
import { add, dist, pt, type Point } from './vec'
import { PUZZLES, type Slot } from '../puzzles/puzzles'

/** Find the rotation/flip that puts this piece exactly into the slot, if any. */
function fitPiece(def: PieceDef, slot: Slot, offset: Point = pt(0, 0)): PieceState | null {
  const target = slot.vertices.map((v) => add(v, offset))
  const pos = vertexCentroid(target)
  for (const flipped of [false, true]) {
    for (let rot = 0; rot < 8; rot++) {
      const s: PieceState = { id: def.id, pos, rot, flipped }
      const verts = worldVertices(s)
      if (verts.length === target.length && verts.every((v) => target.some((t) => dist(v, t) < 1e-6))) {
        return s
      }
    }
  }
  return null
}

/** Place every piece into the stored solution, shifted by offset. */
function solve(slots: Slot[], offset: Point): PieceState[] {
  const free = [...slots]
  return PIECES.map((def) => {
    const i = free.findIndex((s) => s.type === def.type)
    const [slot] = free.splice(i, 1)
    const s = fitPiece(def, slot, offset)
    if (!s) throw new Error(`no fit for ${def.id}`)
    return s
  })
}

describe.each(PUZZLES)('puzzle $id', (puzzle) => {
  it('uses each piece type the right number of times', () => {
    const count = (xs: { type: string }[]) =>
      xs.reduce<Record<string, number>>((m, x) => ({ ...m, [x.type]: (m[x.type] ?? 0) + 1 }), {})
    expect(count(puzzle.slots)).toEqual(count(PIECES))
  })

  it('has slots that are real tangram pieces', () => {
    for (const slot of puzzle.slots) {
      const def = PIECES.find((p) => p.type === slot.type)!
      expect(fitPiece(def, slot), JSON.stringify(slot)).not.toBeNull()
    }
  })

  it('has total area 8 and no overlapping slots', () => {
    const polys = puzzle.slots.map((s) => s.vertices)
    expect(polys.reduce((a, p) => a + area(p), 0)).toBeCloseTo(8)
    const b = bbox(polys)
    let overlaps = 0
    for (let x = b.minX + 0.013; x < b.maxX; x += 0.05) {
      for (let y = b.minY + 0.017; y < b.maxY; y += 0.05) {
        if (polys.filter((p) => containsPoint(p, { x, y })).length > 1) overlaps++
      }
    }
    expect(overlaps).toBe(0)
  })

  it('counts as solved anywhere on the board', () => {
    expect(isSolved(puzzle.slots, solve(puzzle.slots, pt(0, 0)))).toBe(true)
    expect(isSolved(puzzle.slots, solve(puzzle.slots, pt(7.5, 3.25)))).toBe(true)
  })

  it('is not solved with one piece out of place', () => {
    const pieces = solve(puzzle.slots, pt(5, 5))
    pieces[3] = { ...pieces[3], pos: add(pieces[3].pos, pt(0.5, 0)) }
    expect(isSolved(puzzle.slots, pieces)).toBe(false)
    expect(correctlyPlaced(puzzle.slots, pieces).size).toBe(6)
  })

  it('scores nothing for pieces still in the starting tray', () => {
    const tray = PIECES.map((p, i) => ({ id: p.id, pos: pt(2 + i * 3, 20), rot: 0, flipped: false }))
    expect(correctlyPlaced(puzzle.slots, tray).size).toBe(0)
  })

  it('scores all seven pieces correct when solved, with identical triangles swapped', () => {
    const pieces = solve(puzzle.slots, pt(2, 1))
    const l1 = pieces.find((p) => p.id === 'L1')!
    const l2 = pieces.find((p) => p.id === 'L2')!
    const swapped = pieces.map((p) =>
      p.id === 'L1' ? { ...l2, id: 'L1' as const } : p.id === 'L2' ? { ...l1, id: 'L2' as const } : p,
    )
    expect(correctlyPlaced(puzzle.slots, swapped).size).toBe(7)
  })
})

describe('snapping', () => {
  it('moves a piece so a corner lands on a nearby corner of another piece', () => {
    const moving: PieceState = { id: 'SQ', pos: pt(3.12, 2.9), rot: 0, flipped: false }
    const anchors = [pt(2.5, 2.5)]
    const snapped = snapPiece(moving, { anchors })
    expect(worldVertices(snapped).some((v) => dist(v, pt(2.5, 2.5)) < 1e-9)).toBe(true)
  })

  it('leaves a piece alone when nothing is close', () => {
    const moving: PieceState = { id: 'SQ', pos: pt(3.25, 2.75), rot: 0, flipped: false }
    expect(snapPiece(moving, { anchors: [pt(9, 9)] })).toEqual(moving)
  })
})
