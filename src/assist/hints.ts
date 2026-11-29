import { matchSolution } from '../geometry/completion'
import { PIECE_BY_ID, PIECES, type PieceId, type PieceState, type PieceType } from '../geometry/pieces'
import { bbox, vertexCentroid } from '../geometry/polygon'
import { dist } from '../geometry/vec'
import { inTray } from '../game/layout'
import type { Puzzle, Slot } from '../puzzles/puzzles'
import { HINT_LIBRARY } from './hintLibrary'

const COLOUR_TO_PIECE = Object.fromEntries(PIECES.map((p) => [p.colorName, p.id])) as Record<string, PieceId>

// Matches the study's wording: colours identify pieces, "large" tells the two big triangles apart.
const TYPE_LABEL: Record<PieceType, string> = {
  large: 'large triangle',
  medium: 'triangle',
  small: 'triangle',
  square: 'square',
  parallelogram: 'parallelogram',
}

/** Pieces a hint talks about, from colour words ("the orange triangle") or "large triangles". */
export function mentionedPieces(text: string): PieceId[] {
  const lower = text.toLowerCase()
  const found = Object.entries(COLOUR_TO_PIECE)
    .filter(([colour]) => new RegExp(`\\b${colour}\\b`).test(lower))
    .map(([, id]) => id)
  if (found.length === 0 && /\blarge triangles\b/.test(lower)) return ['L1', 'L2']
  return found
}

export interface Hint {
  text: string
  source: 'library' | 'generated'
  /** Stable id: library hints are never repeated within a round. */
  key: string
}

export interface Intervention {
  hint: Hint | null
  /** Piece for the robot to bring from the tray, if any. */
  fetch: PieceId | null
}

/** Order the generated hints work through: big structural pieces first. */
const TYPE_PRIORITY: PieceType[] = ['large', 'medium', 'parallelogram', 'square', 'small']

const sharedCorners = (a: Slot, b: Slot) =>
  a.vertices.filter((v) => b.vertices.some((w) => dist(v, w) < 1e-3)).length

function regionName(puzzle: Puzzle, slot: Slot): string {
  const b = bbox(puzzle.slots.map((s) => s.vertices))
  const c = vertexCentroid(slot.vertices)
  const third = (v: number, lo: number, hi: number) => Math.min(2, Math.floor(((v - lo) / (hi - lo)) * 3))
  const row = ['upper', 'middle', 'lower'][third(c.y, b.minY, b.maxY)]
  const col = ['left', 'center', 'right'][third(c.x, b.minX, b.maxX)]
  if (row === 'middle' && col === 'center') return 'center'
  if (col === 'center') return row === 'upper' ? 'top middle' : 'bottom middle'
  if (row === 'middle') return `middle-${col}`
  return `${row}-${col}`
}

function longestEdgeDirection(slot: Slot): string {
  const v = slot.vertices
  let best = { len: 0, dx: 0, dy: 0 }
  v.forEach((p, i) => {
    const q = v[(i + 1) % v.length]
    const len = dist(p, q)
    if (len > best.len + 1e-6) best = { len, dx: q.x - p.x, dy: q.y - p.y }
  })
  if (Math.abs(best.dy) < 1e-3) return 'horizontal'
  if (Math.abs(best.dx) < 1e-3) return 'vertical'
  return 'sloping'
}

const describe = (id: PieceId) => `${PIECE_BY_ID[id].colorName} ${TYPE_LABEL[PIECE_BY_ID[id].type]}`

/**
 * Decide what to offer at an intervention, from the board as it is now.
 *
 * Hint: the first unused library hint that is still useful, meaning a piece it
 * names is not in its place yet (hints naming no piece only help early on).
 * When the library runs out, or the puzzle has none, a hint is generated for an
 * empty slot next to the pieces already placed. Fetch: a piece the hint is
 * about, if it is still waiting in the tray.
 */
export function planIntervention(puzzle: Puzzle, pieces: PieceState[], usedHints: ReadonlySet<string>): Intervention {
  const match = matchSolution(puzzle.slots, pieces)
  const filled = new Set(match.slotOf.values())
  const placed = new Set(match.slotOf.keys())
  const byId = new Map(pieces.map((p) => [p.id, p]))

  // A coloured piece is still needed while the slot the sheet gives it is empty.
  const pending = (id: PieceId) =>
    puzzle.slots.some((s, i) => s.piece === id && !filled.has(i)) ||
    (!puzzle.slots.some((s) => s.piece) && !placed.has(id))

  /** The tray piece to bring for a piece the hint names: that piece, or a twin of the same type. */
  const trayPieceFor = (id: PieceId): PieceId | null => {
    const twins = PIECES.filter((p) => p.type === PIECE_BY_ID[id].type).map((p) => p.id)
    const candidates = [id, ...twins.filter((t) => t !== id)]
    return candidates.find((c) => !placed.has(c) && inTray(byId.get(c)!)) ?? null
  }

  const library = HINT_LIBRARY[puzzle.id] ?? []
  for (const [i, text] of library.entries()) {
    const key = `lib:${i}`
    if (usedHints.has(key)) continue
    const names = mentionedPieces(text)
    const useful = names.length ? names.some(pending) : placed.size < 3
    if (!useful) continue
    const fetch = names.filter(pending).map(trayPieceFor).find((p) => p) ?? null
    return { hint: { text, source: 'library', key }, fetch }
  }

  // Generated hint: an empty slot, preferring ones that touch pieces already placed.
  const empty = puzzle.slots.map((s, i) => ({ s, i })).filter(({ i }) => !filled.has(i))
  if (empty.length === 0) return { hint: null, fetch: null }
  const touching = empty.filter(({ s }) => [...filled].some((f) => sharedCorners(s, puzzle.slots[f]) >= 1))
  const pool = touching.length ? touching : empty
  pool.sort((a, b) => TYPE_PRIORITY.indexOf(a.s.type) - TYPE_PRIORITY.indexOf(b.s.type))
  const { s: slot, i: slotIndex } = pool[0]

  // Name a piece of this type that isn't placed yet, preferring the sheet's colour.
  const ofType = PIECES.filter((p) => p.type === slot.type && !placed.has(p.id)).map((p) => p.id)
  const id = ofType.find((p) => p === slot.piece) ?? ofType[0]

  let text = `Place the ${describe(id)} in the ${regionName(puzzle, slot)} of the shape`
  const neighbour = [...match.slotOf.entries()].find(([, f]) => sharedCorners(slot, puzzle.slots[f]) >= 2)
  text += neighbour ? `, against the ${describe(neighbour[0])}.` : '.'
  if (slot.type !== 'square' && slot.type !== 'parallelogram') {
    text += ` Its longest edge is ${longestEdgeDirection(slot)}.`
  }
  return {
    hint: { text, source: 'generated', key: `gen:${slotIndex}` },
    fetch: trayPieceFor(id),
  }
}
