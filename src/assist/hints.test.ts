import { describe, expect, it } from 'vitest'
import { DELIVERY_SPOTS, initialPieces, targetPlacement } from '../game/layout'
import { isSolved } from '../geometry/completion'
import { PIECE_BY_ID, worldVertices, type PieceId, type PieceState } from '../geometry/pieces'
import { bbox } from '../geometry/polygon'
import { dist, pt, type Point } from '../geometry/vec'
import { PRACTICE_PUZZLE, type Puzzle } from '../puzzles/puzzles'
import { fitPiece, solutionStates } from '../puzzles/solution'
import { STUDY_PUZZLES } from '../puzzles/study'
import { HINT_LIBRARY, SHARED_HINTS } from './hintLibrary'
import { analyseBoard, deliveryNote, mentionedPieces, planIntervention, recolour, type Intervention } from './hints'
import { solutionVariants } from '../puzzles/variants'

const study = (n: number) => STUDY_PUZZLES[n - 1]
/** Where each puzzle's target is drawn on the board. */
const at = (p: Puzzle) => targetPlacement(p).offset

/** All pieces in their solution places except the listed ones, which stay in the tray. */
function solvedExcept(puzzle: Puzzle, ...left: PieceId[]): PieceState[] {
  const solved = solutionStates(puzzle, at(puzzle))
  const tray = initialPieces()
  return solved.map((p) => (left.includes(p.id) ? tray.find((t) => t.id === p.id)! : p))
}
const solutionOf = (puzzle: Puzzle, id: PieceId) => solutionStates(puzzle, at(puzzle)).find((p) => p.id === id)!

const moveTo = (pieces: PieceState[], id: PieceId, change: Partial<PieceState>) =>
  pieces.map((p) => (p.id === id ? { ...p, ...change } : p))

function hintOf(iv: Intervention | null) {
  if (iv?.kind !== 'hint') throw new Error(`expected a hint, got ${JSON.stringify(iv)}`)
  return iv.hint
}

/** Offer help repeatedly on the same board, as the assistance does, recording what was offered. */
function offerTimes(puzzle: Puzzle, pieces: PieceState[], n: number, lastTouched: PieceId | null = null) {
  const offered = new Map<string, number>()
  const out: Intervention[] = []
  for (let i = 0; i < n; i++) {
    const iv = planIntervention(puzzle, pieces, { offered, lastTouched })!
    out.push(iv)
    offered.set(iv.step, (offered.get(iv.step) ?? 0) + 1)
    if (iv.kind === 'hint' && iv.hint.key !== iv.step) offered.set(iv.hint.key, (offered.get(iv.hint.key) ?? 0) + 1)
  }
  return out
}

describe('the operator hint reference', () => {
  it('has every puzzle and the three shared hints', () => {
    expect(Object.keys(HINT_LIBRARY)).toEqual(STUDY_PUZZLES.map((p) => p.id))
    expect(Object.values(HINT_LIBRARY).flat()).toHaveLength(146)
    expect(Object.values(SHARED_HINTS)).toEqual([
      'Try rotating that piece.',
      'One piece is in the wrong spot.',
      'You are very close - keep going.',
    ])
  })

  it('reads which pieces a hint is about', () => {
    expect(mentionedPieces('The orange and purple triangles form the flat top edge.').sort()).toEqual(['L2', 'S2'])
    expect(mentionedPieces('Both large triangles belong on the left half of the shape.')).toEqual(['L1', 'L2'])
    expect(mentionedPieces('Build this shape in two levels: a short top section and a larger lower section.')).toEqual([])
  })
})

describe('planIntervention', () => {
  it('opens by having the robot bring a large triangle', () => {
    const iv = planIntervention(study(1), initialPieces())
    if (iv?.kind !== 'robot') throw new Error('expected the robot')
    expect(PIECE_BY_ID[iv.piece].type).toBe('large')
  })

  it('says which piece the robot brought and that it is next', () => {
    expect(deliveryNote('L1')).toBe('The robot brought you the blue large triangle. Use this piece next.')
  })

  it('has the robot bring a significant piece that is still in the tray', () => {
    expect(planIntervention(study(1), solvedExcept(study(1), 'P', 'S1'))).toEqual({ kind: 'robot', piece: 'P', step: expect.any(String) })
    expect(planIntervention(study(2), solvedExcept(study(2), 'M', 'S1'))).toMatchObject({ kind: 'robot', piece: 'M' })
  })

  it("uses the operator's hints for the next piece, broad first, then more specific", () => {
    const offers = offerTimes(study(1), solvedExcept(study(1), 'SQ', 'S1'), 3)
    const hints = offers.map(hintOf)
    expect(hints.every((h) => h.source === 'preset' && /green square/.test(h.text))).toBe(true)
    const numbers = hints.map((h) => Number(h.key.split(':')[1]))
    expect(numbers).toEqual([...numbers].sort((a, b) => a - b))
    expect(new Set(numbers).size).toBe(3)
    expect(hints[0].text).toBe(HINT_LIBRARY['study-1'][numbers[0] - 1])
  })

  it('only uses hints that mention pieces already in place', () => {
    // Only the two large triangles are placed: "The green square touches the orange, purple, and pink pieces"
    // must not be used, since purple and pink are not on the board yet.
    const pieces = solvedExcept(study(1), 'M', 'S1', 'S2', 'SQ', 'P')
    for (const iv of offerTimes(study(1), pieces, 8)) {
      if (iv.kind !== 'hint' || iv.hint.source !== 'preset') continue
      const others = mentionedPieces(iv.hint.text).filter((id) => id !== iv.piece)
      expect(others.every((id) => id === 'L1' || id === 'L2')).toBe(true)
    }
  })

  it('follows the piece the player is working with', () => {
    const pieces = moveTo(solvedExcept(study(1), 'M', 'S1'), 'M', { pos: pt(1.2, 1.2) })
    const iv = planIntervention(study(1), pieces, { lastTouched: 'M' })
    expect(iv).toMatchObject({ kind: 'hint', piece: 'M' })
    expect(hintOf(iv).text).toMatch(/pink/)
  })

  it('says "Try rotating that piece." when the piece just moved is in its spot but turned wrong', () => {
    const right = solutionOf(study(1), 'SQ')
    const pieces = moveTo(solvedExcept(study(1), 'SQ', 'S1'), 'SQ', { pos: right.pos, rot: (right.rot + 1) % 8 })
    const [first, second] = offerTimes(study(1), pieces, 2, 'SQ')
    expect(hintOf(first)).toMatchObject({ source: 'shared', text: 'Try rotating that piece.' })
    // Not repeated: next time the hint says more.
    expect(hintOf(second).source).not.toBe('shared')
  })

  it('says "One piece is in the wrong spot." when a piece sits inside the shape where it does not belong', () => {
    // The pink triangle has been put where the green square goes.
    const pieces = moveTo(solvedExcept(study(1), 'SQ', 'M'), 'M', { pos: solutionOf(study(1), 'SQ').pos })
    expect(hintOf(planIntervention(study(1), pieces))).toMatchObject({ source: 'shared', text: 'One piece is in the wrong spot.' })
  })

  describe('pieces that do not fit', () => {
    /** A piece whose corners are exactly these points. */
    function pose(id: PieceId, verts: Point[]): PieceState {
      const pos = pt(verts.reduce((a, v) => a + v.x, 0) / verts.length, verts.reduce((a, v) => a + v.y, 0) / verts.length)
      for (const flipped of [false, true])
        for (let rot = 0; rot < 8; rot++) {
          const s = { id, pos, rot, flipped }
          if (worldVertices(s).every((v) => verts.some((w) => dist(v, w) < 1e-6))) return s
        }
      throw new Error(`no pose for ${id}`)
    }
    // The reported case: blue and orange large triangles with the pink one between them, a shape
    // that is not part of the practice square. The coach used to say "Next, the yellow parallelogram…".
    // Laid over the middle of the target.
    const drawn = bbox(targetPlacement(PRACTICE_PUZZLE).polygons)
    const x = drawn.minX
    const y = drawn.minY + 1
    const reported = initialPieces().map(
      (p) =>
        ({
          L1: pose('L1', [pt(x, y), pt(x + 2, y), pt(x, y + 2)]),
          L2: pose('L2', [pt(x + 2, y), pt(x + 4, y), pt(x + 4, y + 2)]),
          M: pose('M', [pt(x + 2, y), pt(x + 3, y + 1), pt(x + 1, y + 1)]),
        })[p.id as 'L1' | 'L2' | 'M'] ?? p,
    )

    it('points out the mistake instead of moving on', () => {
      const offers = offerTimes(PRACTICE_PUZZLE, reported, 5, 'M')
      expect(offers.every((iv) => iv.kind === 'hint')).toBe(true)
      const texts = offers.map((iv) => hintOf(iv).text)
      // None of the three is in its place on the target, so not "One piece is in the wrong spot.".
      // Names the wrong pieces and says straight away how to fix the first one.
      expect(texts[0]).toMatch(
        /^The blue large triangle, the orange large triangle and the pink medium triangle aren't in the right place yet\. Start with the \w+ \w+ triangle\. It belongs .+\. (Turn it so|It's turned the right way)/,
      )
      expect(texts).not.toContain('One piece is in the wrong spot.')
      expect(texts.some((t) => /^Next\b|^Start with/.test(t))).toBe(false)
      // Then says which pieces, and where they belong, taking turns between them.
      expect(texts[1]).toMatch(/^The (blue large|orange large|pink medium) triangle isn't in the right place yet\. It belongs /)
      expect(new Set(texts.slice(1).map((t) => t.split(' isn')[0])).size).toBeGreaterThanOrEqual(2)
    })

    it('says how many pieces are wrong when several are, and sends each to its own spot', () => {
      // Puzzle 3 with the square and parallelogram right and four pieces piled on the build, wrong.
      const p3 = study(3)
      const solution = solutionStates(p3, at(p3))
      const pieces = initialPieces().map((t) => {
        const s = solution.find((q) => q.id === t.id)!
        if (t.id === 'P' || t.id === 'SQ') return s
        if (t.id === 'S2') return t
        return { ...s, pos: pt(s.pos.x + 0.6, s.pos.y + 0.35), rot: (s.rot + 1) % 8 }
      })
      const texts = offerTimes(p3, pieces, 5).map((iv) => hintOf(iv).text)
      expect(texts[0]).toMatch(
        /^Keep the green square and the yellow parallelogram where they are\. The blue large triangle, the orange large triangle, the pink medium triangle and the red small triangle aren't in the right place yet\. Start with the blue large triangle\. It belongs .+ Turn it so its square corner is /,
      )
      // Every later mistake hint says how to turn the piece too, not only where it goes.
      for (const t of texts.slice(1)) expect(t).toMatch(/Turn it so|It's turned the right way|Flip it over/)
      expect(texts).not.toContain('One piece is in the wrong spot.')
      const where = (colour: string) => texts.find((t) => t.startsWith(`The ${colour} large triangle`))!.split('It belongs ')[1]
      expect(where('blue')).not.toBe(where('orange'))
    })

    it('still says "One piece is in the wrong spot." when exactly one piece is wrong', () => {
      const pieces = moveTo(solvedExcept(study(1), 'SQ', 'M'), 'M', { pos: solutionOf(study(1), 'SQ').pos })
      expect(hintOf(planIntervention(study(1), pieces)).text).toBe('One piece is in the wrong spot.')
    })

    it('notices a wrong piece placed against a correct build, even outside the shape', () => {
      // Puzzle 1 built except the square; the pink triangle is stuck to the outside of the build.
      const solved = solvedExcept(study(1), 'SQ', 'M')
      const corner = worldVertices(solutionOf(study(1), 'L2'))[0]
      const pieces = moveTo(solved, 'M', { pos: pt(corner.x - 0.5, corner.y - 0.45), rot: 0 })
      const iv = planIntervention(study(1), pieces, { lastTouched: 'M' })
      expect(iv?.step).toBe('fix:M')
    })
  })

  it('says "You are very close - keep going." with one piece left, then helps with it', () => {
    const [first, second] = offerTimes(study(1), solvedExcept(study(1), 'S1'), 2)
    expect(hintOf(first)).toMatchObject({ source: 'shared', text: 'You are very close - keep going.' })
    expect(hintOf(second).text).toMatch(/red triangle/)
  })

  it("recolours the operator's hints when the player has swapped same-shape pieces", () => {
    // Blue large triangle in the orange one's place (upper-left), orange still to go. Orange now plays
    // blue's part, so the reference's "The blue triangle belongs in the lower-left." is about orange.
    const pieces = moveTo(solvedExcept(study(1), 'L1', 'L2', 'S1'), 'L1', { ...solutionOf(study(1), 'L2'), id: 'L1' })
    const withOrange = moveTo(pieces, 'L2', { pos: pt(1.2, 1.2) })
    const offered = new Map([['preset:1', 1], ['preset:2', 1]])
    const iv = planIntervention(study(1), withOrange, { lastTouched: 'L2', offered })
    expect(iv?.piece).toBe('L2')
    expect(hintOf(iv)).toMatchObject({ source: 'preset', key: 'preset:3', text: 'The orange triangle belongs in the lower-left.' })
    expect(HINT_LIBRARY['study-1'][2]).toBe('The blue triangle belongs in the lower-left.')
  })

  it('recolours both ways and keeps capitals', () => {
    const roles = new Map<PieceId, PieceId>([['L1', 'L2'], ['L2', 'L1']])
    expect(recolour('Orange goes left of blue; the blue one is larger.', roles)).toBe('Blue goes left of orange; the orange one is larger.')
    expect(recolour('The red triangle', roles)).toBe('The red triangle')
  })

  it('accepts the reference solution turned round on a symmetric target', () => {
    // The practice square can be built in 8 orientations; a correct but rotated build is not a mistake.
    const variants = solutionVariants(PRACTICE_PUZZLE)
    expect(variants.length).toBe(8)
    const turned = variants[1]
    const at = targetPlacement(PRACTICE_PUZZLE).offset
    // Put the two large triangles and the medium one into their places in the turned arrangement.
    const used = new Set<number>()
    const pieces = initialPieces().map((t) => {
      if (!['L1', 'L2', 'M'].includes(t.id)) return t
      const i = turned.findIndex((sl, j) => !used.has(j) && sl.type === PIECE_BY_ID[t.id].type)
      used.add(i)
      return fitPiece(PIECE_BY_ID[t.id], turned[i], at)!
    })
    const analysis = analyseBoard(PRACTICE_PUZZLE, pieces)
    expect(analysis.variant).toBe(1)
    expect([...analysis.placed].sort()).toEqual(['L1', 'L2', 'M'])
    expect(analysis.misplaced).toEqual([])
    const iv = planIntervention(PRACTICE_PUZZLE, pieces)
    expect(iv?.step).not.toMatch(/^fix:/)
    if (iv?.kind === 'hint') expect(iv.hint.text).not.toMatch(/wrong|isn't in the right place/)
  })

  describe('generated hints (puzzles without a reference, like the practice square)', () => {
    it('get more specific when the same step comes up again', () => {
      const [first, again] = offerTimes(PRACTICE_PUZZLE, solvedExcept(PRACTICE_PUZZLE, 'S1'), 3).filter(
        (iv) => iv.kind === 'hint' && iv.hint.source === 'generated',
      )
      expect(hintOf(again).text.startsWith(hintOf(first).text)).toBe(true)
      expect(hintOf(again).text).toMatch(/Turn it so its square corner is (at the|pointing) /)
    })

    it('notice a piece that is already turned the right way', () => {
      const right = solutionOf(PRACTICE_PUZZLE, 'SQ')
      const pieces = moveTo(solvedExcept(PRACTICE_PUZZLE, 'SQ', 'S1'), 'SQ', { pos: pt(1.2, 1.2), rot: right.rot, flipped: right.flipped })
      expect(hintOf(planIntervention(PRACTICE_PUZZLE, pieces, { lastTouched: 'SQ' })).text).toMatch(
        /already turned the right way; slide it into place\.$/,
      )
    })

    it('say when the parallelogram needs flipping', () => {
      const right = solutionOf(PRACTICE_PUZZLE, 'P')
      const pieces = moveTo(solvedExcept(PRACTICE_PUZZLE, 'P', 'S1'), 'P', { pos: pt(1.2, 1.2), rot: right.rot, flipped: !right.flipped })
      expect(hintOf(planIntervention(PRACTICE_PUZZLE, pieces, { lastTouched: 'P' })).text).toMatch(/Flip it over first\. Its long sides run /)
    })
  })

  it('suggests a step next to what the player has built, not a fixed order', () => {
    const solution = solutionStates(study(3), at(study(3)))
    const only = (...ids: PieceId[]) => initialPieces().map((t) => solution.find((s) => s.id === t.id && ids.includes(s.id)) ?? t)
    const steps = new Set([['L1', 'L2'], ['S1', 'SQ'], ['M', 'P']].map((pair) => planIntervention(study(3), only(...(pair as PieceId[])))!.step))
    expect(steps.size).toBeGreaterThan(1)
  })

  it('has nothing to offer once the puzzle is solved', () => {
    expect(planIntervention(study(3), solvedExcept(study(3)))).toBeNull()
  })

  it.each([PRACTICE_PUZZLE, ...STUDY_PUZZLES])('leads to a solution of $id when followed', (puzzle: Puzzle) => {
    let pieces = initialPieces()
    const offered = new Map<string, number>()
    const bump = (key: string) => offered.set(key, (offered.get(key) ?? 0) + 1)
    for (let i = 0; i < 30 && !isSolved(puzzle.slots, pieces); i++) {
      const iv = planIntervention(puzzle, pieces, { offered })
      expect(iv).not.toBeNull()
      bump(iv!.step)
      if (iv!.kind === 'robot') {
        pieces = moveTo(pieces, iv!.piece, { pos: DELIVERY_SPOTS[0] })
        continue
      }
      if (iv!.hint.key !== iv!.step) bump(iv!.hint.key)
      if (!iv!.piece || iv!.hint.source === 'shared') continue
      // Put the piece where the hint means: the step's slot, in the same build as the rest.
      const slot = puzzle.slots[Number(iv!.step.split(':')[1])]
      pieces = moveTo(pieces, iv!.piece, fitPiece(PIECE_BY_ID[iv!.piece], slot, at(puzzle))!)
    }
    expect(isSolved(puzzle.slots, pieces)).toBe(true)
  })
})
