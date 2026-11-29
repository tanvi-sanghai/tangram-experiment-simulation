import { describe, expect, it } from 'vitest'
import { PIECE_BY_ID, PIECES, worldVertices, type PieceDef, type PieceState } from './pieces'
import { area, bbox, containsPoint, vertexCentroid } from './polygon'
import { correctlyPlaced, isSolved } from './completion'
import { snapPiece } from './snapping'
import { add, dist, pt, type Point } from './vec'
import { PUZZLES, type Slot } from '../puzzles/puzzles'
import { STUDY_PUZZLES } from '../puzzles/study'

/** Find the rotation/flip that puts this piece exactly into the slot, if any. */
function fitPiece(def: PieceDef, slot: Slot, offset: Point = pt(0, 0)): PieceState | null {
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

/** Area of uncovered regions fully enclosed by the silhouette, found by flood-filling from outside. */
function enclosedHoleArea(slots: Slot[]): number {
  const step = 0.04
  const b = bbox(slots.map((s) => s.vertices))
  const nx = Math.ceil((b.maxX - b.minX) / step) + 4
  const ny = Math.ceil((b.maxY - b.minY) / step) + 4
  const covered = (i: number, j: number) => {
    const p = { x: b.minX + (i - 2 + 0.5) * step, y: b.minY + (j - 2 + 0.5) * step }
    return slots.some((s) => containsPoint(s.vertices, p, 1e-6))
  }
  const grid = Array.from({ length: nx }, (_, i) => Array.from({ length: ny }, (_, j) => covered(i, j)))
  const outside = Array.from({ length: nx }, () => new Array<boolean>(ny).fill(false))
  const stack: [number, number][] = [[0, 0]]
  while (stack.length) {
    const [i, j] = stack.pop()!
    if (i < 0 || j < 0 || i >= nx || j >= ny || outside[i][j] || grid[i][j]) continue
    outside[i][j] = true
    stack.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1])
  }
  let holes = 0
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) if (!grid[i][j] && !outside[i][j]) holes++
  return holes * step * step
}

describe('study puzzles', () => {
  it('has the nine puzzles from the study', () => {
    expect(STUDY_PUZZLES.map((p) => p.id)).toEqual(
      Array.from({ length: 9 }, (_, i) => `study-${i + 1}`),
    )
  })

  it.each(STUDY_PUZZLES)('$id uses each coloured piece once, in a slot of its type', (puzzle) => {
    expect(puzzle.slots.map((s) => s.piece).sort()).toEqual(PIECES.map((p) => p.id).sort())
    for (const s of puzzle.slots) expect(PIECE_BY_ID[s.piece!].type).toBe(s.type)
  })

  // Threshold 0.15: puzzle 5 really has two tips 3 − 2√2 ≈ 0.17 apart across its hole.
  it.each(PUZZLES)('$id has no near-miss contacts (a piece slid slightly along an edge)', (puzzle) => {
    const segDist = (p: Point, a: Point, b: Point) => {
      const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l2))
      return dist(p, { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) })
    }
    const misses: string[] = []
    puzzle.slots.forEach((s, i) => {
      for (const v of s.vertices) {
        puzzle.slots.forEach((o, j) => {
          if (i === j) return
          const d = Math.min(
            ...o.vertices.map((w) => dist(v, w)),
            ...o.vertices.map((w, k) => segDist(v, w, o.vertices[(k + 1) % o.vertices.length])),
          )
          if (d > 1e-3 && d < 0.15) misses.push(`${s.piece ?? s.type} corner (${v.x}, ${v.y}) is ${d.toFixed(3)} from ${o.piece ?? o.type}`)
        })
      }
    })
    expect(misses).toEqual([])
  })

  it.each(STUDY_PUZZLES)('$id has holes only where the sheet does (puzzles 5 and 9)', (puzzle) => {
    const hole = enclosedHoleArea(puzzle.slots)
    if (puzzle.id === 'study-5' || puzzle.id === 'study-9') expect(hole).toBeGreaterThan(0.4)
    else expect(hole).toBe(0)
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
