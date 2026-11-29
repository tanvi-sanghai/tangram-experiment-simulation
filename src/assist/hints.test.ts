import { describe, expect, it } from 'vitest'
import { initialPieces } from '../game/layout'
import { pt } from '../geometry/vec'
import { PRACTICE_PUZZLE } from '../puzzles/puzzles'
import { solutionStates } from '../puzzles/solution'
import { STUDY_PUZZLES } from '../puzzles/study'
import { HINT_LIBRARY } from './hintLibrary'
import { mentionedPieces, planIntervention } from './hints'

const study = (n: number) => STUDY_PUZZLES[n - 1]

/** All pieces in their solution places except the listed ones, which stay in the tray. */
function solvedExcept(n: number, ...left: string[]) {
  const solved = solutionStates(study(n), pt(8, 1))
  const tray = initialPieces()
  return solved.map((p) => (left.includes(p.id) ? tray.find((t) => t.id === p.id)! : p))
}

describe('mentionedPieces', () => {
  it('reads colour words', () => {
    expect(mentionedPieces('The orange and purple triangles form the flat top edge.').sort()).toEqual(['L2', 'S2'])
    expect(mentionedPieces('Turn the green square so it sits like a diamond.')).toEqual(['SQ'])
  })
  it('reads "large triangles" when no colour is named', () => {
    expect(mentionedPieces('Both large triangles belong on the left half of the shape.')).toEqual(['L1', 'L2'])
  })
  it('finds nothing in a structural hint', () => {
    expect(mentionedPieces('Build this shape in two levels: a short top section and a larger lower section.')).toEqual([])
  })
  it('names at least one piece in most library hints', () => {
    const all = Object.values(HINT_LIBRARY).flat()
    const named = all.filter((h) => mentionedPieces(h).length > 0)
    expect(named.length / all.length).toBeGreaterThan(0.85)
  })
})

describe('planIntervention', () => {
  it('starts with the first library hint and brings a piece it names', () => {
    const iv = planIntervention(study(1), initialPieces(), new Set())
    expect(iv.hint).toMatchObject({ source: 'library', key: 'lib:0' })
    expect(['L1', 'L2']).toContain(iv.fetch)
  })

  it('never repeats a library hint', () => {
    const iv = planIntervention(study(1), initialPieces(), new Set(['lib:0']))
    expect(iv.hint?.key).toBe('lib:1')
    expect(iv.hint?.text).toMatch(/orange/)
    expect(iv.fetch).toBe('L2')
  })

  it('skips hints about pieces already in place', () => {
    const iv = planIntervention(study(1), solvedExcept(1, 'P'), new Set())
    expect(iv.hint?.text).toMatch(/yellow parallelogram/)
    expect(iv.fetch).toBe('P')
  })

  it('treats same-type pieces as interchangeable when fetching', () => {
    // Sheet puts orange top-left; the player used blue there and orange is still in the tray.
    const pieces = solvedExcept(2, 'L2', 'S1')
    const iv = planIntervention(study(2), pieces, new Set())
    expect(iv.fetch === null || ['L2', 'S1'].includes(iv.fetch)).toBe(true)
  })

  it('falls back to a generated hint when the library is used up', () => {
    const used = new Set(HINT_LIBRARY['study-2'].map((_, i) => `lib:${i}`))
    const iv = planIntervention(study(2), solvedExcept(2, 'SQ'), used)
    expect(iv.hint?.source).toBe('generated')
    expect(iv.hint?.text).toMatch(/^Place the green square in the upper-left of the shape, against the /)
    expect(iv.fetch).toBe('SQ')
  })

  it('generates hints for the practice puzzle, big pieces first', () => {
    const iv = planIntervention(PRACTICE_PUZZLE, initialPieces(), new Set())
    expect(iv.hint?.source).toBe('generated')
    expect(iv.hint?.text).toMatch(/large triangle/)
    expect(iv.hint?.text).toMatch(/Its longest edge is (horizontal|vertical|sloping)\./)
    expect(['L1', 'L2']).toContain(iv.fetch)
  })

  it('has nothing to offer once the puzzle is solved', () => {
    expect(planIntervention(study(3), solvedExcept(3), new Set())).toEqual({ hint: null, fetch: null })
  })

  it.each(STUDY_PUZZLES)('always has something to offer before $id is solved', (puzzle) => {
    const used = new Set<string>()
    let pieces = initialPieces()
    const solution = solutionStates(puzzle, pt(8, 1))
    // Place pieces one at a time; at each step the engine must offer a hint.
    for (const target of solution) {
      const iv = planIntervention(puzzle, pieces, used)
      expect(iv.hint).not.toBeNull()
      if (iv.hint?.source === 'library') used.add(iv.hint.key)
      pieces = pieces.map((p) => (p.id === target.id ? target : p))
    }
  })
})
