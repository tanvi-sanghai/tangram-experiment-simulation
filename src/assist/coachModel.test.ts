import { describe, expect, it } from 'vitest'
import { DELIVERY_SPOTS, initialPieces, targetPlacement } from '../game/layout'
import { type PieceId, type PieceState } from '../geometry/pieces'
import type { Puzzle } from '../puzzles/puzzles'
import { solutionStates } from '../puzzles/solution'
import { STUDY_PUZZLES } from '../puzzles/study'
import { HINT_LIBRARY } from './hintLibrary'
import { buildCoachRequest, resolveChoice } from './coachModel'

const puzzle = STUDY_PUZZLES[0]
/** Where each puzzle's target is drawn on the board. */
const at = (p: Puzzle) => targetPlacement(p).offset
function solvedExcept(...left: PieceId[]): PieceState[] {
  const tray = initialPieces()
  return solutionStates(puzzle, at(puzzle)).map((p) => (left.includes(p.id) ? tray.find((t) => t.id === p.id)! : p))
}

describe('the AI coach request', () => {
  it("always offers what the rules would do, the robot for tray pieces, and the operator's unused hints", () => {
    const req = buildCoachRequest(puzzle, solvedExcept('P', 'S1', 'SQ'), { offered: new Map([['preset:1', 1]]) })
    const ids = req.options.map((o) => o.id)
    expect(ids[0]).toBe('rules')
    expect(ids.filter((id) => id.startsWith('robot:')).sort()).toEqual(['robot:P', 'robot:S1', 'robot:SQ'])
    expect(ids).not.toContain('preset:1')
    expect(ids.filter((id) => id.startsWith('preset:'))).toHaveLength(HINT_LIBRARY[puzzle.id].length - 1)
  })

  it('does not offer the robot for a piece that is not in the tray', () => {
    const pieces = solvedExcept('P').map((p) => (p.id === 'P' ? { ...p, pos: DELIVERY_SPOTS[0] } : p))
    const req = buildCoachRequest(puzzle, pieces)
    expect(req.options.some((o) => o.id === 'robot:P')).toBe(false)
    expect(req.situation).toMatch(/yellow parallelogram: where the robot left it/)
  })

  it('describes mistakes and offers the shared hints for them', () => {
    const square = solutionStates(puzzle, at(puzzle)).find((p) => p.id === 'SQ')!
    const pieces = solvedExcept('SQ', 'M').map((p) => (p.id === 'M' ? { ...p, pos: square.pos } : p))
    const req = buildCoachRequest(puzzle, pieces, { lastTouched: 'M' })
    expect(req.situation).toMatch(/pink medium triangle: against the build but in the WRONG place \(the player moved this last\)/)
    expect(req.options.map((o) => o.id)).toContain('shared:wrongSpot:M')
  })

  it('recolours the operator hints it offers when same-shape pieces are swapped', () => {
    // Blue large triangle in the orange one's place.
    const orange = solutionStates(puzzle, at(puzzle)).find((p) => p.id === 'L2')!
    const pieces = solvedExcept('L1', 'L2', 'S1').map((p) => (p.id === 'L1' ? { ...orange, id: 'L1' as const } : p))
    const req = buildCoachRequest(puzzle, pieces)
    expect(req.situation).toMatch(/swapped compared with the sheet \(fine\): blue large triangle ↔ orange large triangle/)
    expect(req.options.find((o) => o.id === 'preset:3')?.description).toMatch(/“The orange triangle belongs in the lower-left\.”/)
  })

  it('lists the help given so far', () => {
    const req = buildCoachRequest(puzzle, initialPieces(), { history: ['The robot brought the blue large triangle.'] })
    expect(req.situation).toMatch(/1\. The robot brought the blue large triangle\./)
  })

  it('turns a choice into an intervention, and rejects anything not offered', () => {
    const req = buildCoachRequest(puzzle, solvedExcept('S1', 'S2'))
    const preset = req.options.find((o) => o.id.startsWith('preset:'))!
    expect(resolveChoice(req, preset.id)).toMatchObject({ kind: 'hint', hint: { source: 'preset', key: preset.id } })
    expect(resolveChoice(req, 'rules')).toBe(req.rules)
    expect(resolveChoice(req, 'robot:L1')).toBeNull()
    expect(resolveChoice(req, 'write your own hint')).toBeNull()
  })
})
