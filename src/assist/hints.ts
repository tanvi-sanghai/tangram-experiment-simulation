import { matchSolution } from '../geometry/completion'
import { PIECE_BY_ID, PIECES, worldVertices, type PieceId, type PieceState, type PieceType } from '../geometry/pieces'
import { bbox, containsPoint, vertexCentroid } from '../geometry/polygon'
import { add, dist, pt, sub, type Point } from '../geometry/vec'
import { inDelivery, inTray } from '../game/layout'
import { fitPiece } from '../puzzles/solution'
import type { Puzzle, Slot } from '../puzzles/puzzles'
import { HINT_LIBRARY, SHARED_HINTS } from './hintLibrary'

/**
 * The assistant's "coach": looks at the board as it is now and works out the
 * most useful next step, then offers it either as a text hint or by having the
 * robot hand over the piece. No model is involved: it compares the pieces with
 * the stored solution and applies the rules below.
 *
 * As in the lab study, each intervention is one or the other:
 *  - robot: the next step needs a significant piece (a large or medium
 *    triangle, or the parallelogram) that is still in the tray, so the robot
 *    brings it to the player;
 *  - hint: otherwise. Hints come from the operator's reference (hintLibrary.ts),
 *    chosen the way the operator was told to: the shared hints when they fit
 *    what the player is doing, broad hints first, more specific ones when a step
 *    comes up again, and only hints about pieces already in place (plus the one
 *    to place next). When no preset hint fits, one is generated from the geometry.
 */

/** Pieces worth having the robot bring. */
const SIGNIFICANT: ReadonlySet<PieceType> = new Set(['large', 'medium', 'parallelogram'])

/** Which empty slot to suggest first, other things equal: big structural pieces first. */
const TYPE_PRIORITY: PieceType[] = ['large', 'medium', 'parallelogram', 'square', 'small']

const TYPE_LABEL: Record<PieceType, string> = {
  large: 'large triangle',
  medium: 'medium triangle',
  small: 'small triangle',
  square: 'square',
  parallelogram: 'parallelogram',
}

/** The note shown when the robot has brought a piece. */
export const deliveryNote = (id: PieceId) => `The robot brought you the ${describePiece(id)}. Use this piece next.`

export const describePiece = (id: PieceId) => `${PIECE_BY_ID[id].colorName} ${TYPE_LABEL[PIECE_BY_ID[id].type]}`

export interface Hint {
  text: string
  /**
   * preset: the operator's list for this puzzle; shared: the reference's general hints;
   * generated: from the geometry; robot: the note shown with a robot delivery.
   */
  source: 'preset' | 'shared' | 'generated' | 'robot'
  /** Identifies the hint, e.g. "preset:7" (its number in the reference) or "shared:rotate:SQ". */
  key: string
  /** 0 for the first hint about this step, 1 for the next, … */
  level: number
}

/** What the assistant knows about the player's recent activity. */
export interface CoachContext {
  /** The piece the player last moved, turned or flipped. */
  lastTouched?: PieceId | null
  /** How many times each step and hint has already been offered this round. */
  offered?: ReadonlyMap<string, number>
}

export type Intervention =
  | { kind: 'hint'; hint: Hint; piece: PieceId | null; step: string }
  | { kind: 'robot'; piece: PieceId; step: string }

const COLOUR_TO_PIECE = Object.fromEntries(PIECES.map((p) => [p.colorName, p.id])) as Record<string, PieceId>

/** Pieces a hint talks about, from colour words ("the orange triangle") or "large triangles". */
export function mentionedPieces(text: string): PieceId[] {
  const lower = text.toLowerCase()
  const found = Object.entries(COLOUR_TO_PIECE)
    .filter(([colour]) => new RegExp(`\\b${colour}\\b`).test(lower))
    .map(([, id]) => id)
  if (found.length === 0 && /\blarge triangles\b/.test(lower)) return ['L1', 'L2']
  return found
}

// --- Geometry helpers --------------------------------------------------------

const sharedCorners = (a: Slot, b: Slot) =>
  a.vertices.filter((v) => b.vertices.some((w) => dist(v, w) < 1e-3)).length

/** One of eight directions on screen (y grows downwards). */
type Compass = 'right' | 'bottom-right' | 'bottom' | 'bottom-left' | 'left' | 'top-left' | 'top' | 'top-right'
const COMPASS: Compass[] = ['right', 'bottom-right', 'bottom', 'bottom-left', 'left', 'top-left', 'top', 'top-right']

function compass(v: Point): Compass {
  const sector = Math.round(Math.atan2(v.y, v.x) / (Math.PI / 4))
  return COMPASS[(sector + 8) % 8]
}

/** Where a slot sits within the whole shape, e.g. "upper-left" or "center". */
function regionName(puzzle: Puzzle, slot: Slot): string {
  const b = bbox(puzzle.slots.map((s) => s.vertices))
  const c = vertexCentroid(slot.vertices)
  const third = (v: number, lo: number, hi: number) => (hi - lo < 1e-6 ? 1 : Math.min(2, Math.floor(((v - lo) / (hi - lo)) * 3)))
  const row = ['upper', 'middle', 'lower'][third(c.y, b.minY, b.maxY)]
  const col = ['left', 'center', 'right'][third(c.x, b.minX, b.maxX)]
  if (row === 'middle' && col === 'center') return 'center'
  if (col === 'center') return row === 'upper' ? 'top middle' : 'bottom middle'
  if (row === 'middle') return `middle-${col}`
  return `${row}-${col}`
}

const RELATION: Record<Compass, string> = {
  right: 'to the right of',
  'bottom-right': 'below and to the right of',
  bottom: 'below',
  'bottom-left': 'below and to the left of',
  left: 'to the left of',
  'top-left': 'above and to the left of',
  top: 'above',
  'top-right': 'above and to the right of',
}

/** How a slot's piece should be turned, in words. */
function orientationText(slot: Slot): string {
  const v = slot.vertices
  if (slot.type === 'square') {
    const e = sub(v[1], v[0])
    const upright = Math.abs(e.x) < 1e-3 || Math.abs(e.y) < 1e-3
    return upright ? 'Set it upright, with flat sides top and bottom.' : 'Turn it into a diamond, with a corner pointing up.'
  }
  if (slot.type === 'parallelogram') {
    let longest = sub(v[1], v[0])
    v.forEach((p, i) => {
      const e = sub(v[(i + 1) % v.length], p)
      if (Math.hypot(e.x, e.y) > Math.hypot(longest.x, longest.y) + 1e-6) longest = e
    })
    const dir = compass(longest.x < 0 ? pt(-longest.x, -longest.y) : longest)
    const run =
      dir === 'right' ? 'flat (horizontal)'
      : dir === 'bottom' || dir === 'top' ? 'straight up and down'
      : dir === 'top-right' ? 'on a slant, rising to the right'
      : 'on a slant, falling to the right'
    return `Its long sides run ${run}.`
  }
  // Triangles: describe where the square corner points.
  const corner = v.find((p, i) => {
    const a = sub(v[(i + v.length - 1) % v.length], p)
    const b = sub(v[(i + 1) % v.length], p)
    return Math.abs(a.x * b.x + a.y * b.y) < 1e-3
  })!
  const others = v.filter((p) => p !== corner)
  const mid = pt((others[0].x + others[1].x) / 2, (others[0].y + others[1].y) / 2)
  const dir = compass(sub(corner, mid))
  const where = dir.includes('-') ? `at the ${dir}` : `pointing ${dir === 'top' ? 'up' : dir === 'bottom' ? 'down' : dir}`
  return `Turn it so its square corner is ${where}.`
}

/** Is the piece already turned (and flipped) the way the slot needs, wherever it is? */
function orientedFor(piece: PieceState, slot: Slot): boolean {
  const target = slot.vertices
  const moved = { ...piece, pos: vertexCentroid(target) }
  return worldVertices(moved).every((w) => target.some((t) => dist(w, t) < 1e-3))
}

/** Whether the parallelogram on the board needs flipping to fit the slot. */
function needsFlip(piece: PieceState, slot: Slot): boolean {
  if (PIECE_BY_ID[piece.id].type !== 'parallelogram') return false
  const fit = fitPiece(PIECE_BY_ID[piece.id], slot)
  return !!fit && fit.flipped !== piece.flipped
}

function segmentDistance(p: Point, a: Point, b: Point): number {
  const ab = sub(b, a)
  const len2 = ab.x * ab.x + ab.y * ab.y
  const t = len2 ? Math.max(0, Math.min(1, ((p.x - a.x) * ab.x + (p.y - a.y) * ab.y) / len2)) : 0
  return dist(p, pt(a.x + ab.x * t, a.y + ab.y * t))
}

/** Do two pieces touch or overlap on the board? */
function touching(a: PieceState, b: PieceState): boolean {
  const va = worldVertices(a)
  const vb = worldVertices(b)
  const edgeNear = (vs: Point[], poly: Point[]) =>
    vs.some((v) => poly.some((w, i) => segmentDistance(v, w, poly[(i + 1) % poly.length]) < 0.15))
  return (
    edgeNear(va, vb) ||
    edgeNear(vb, va) ||
    va.some((v) => containsPoint(vb, v)) ||
    vb.some((v) => containsPoint(va, v)) ||
    containsPoint(vb, a.pos) ||
    containsPoint(va, b.pos)
  )
}

// --- Planning ----------------------------------------------------------------

/**
 * Decide what to offer now. Returns null when there is nothing left to help with.
 *
 * 1. Find which pieces already sit correctly relative to each other (or, with
 *    nothing fitting yet, whether a big piece on the board is turned to fit).
 *    Pieces touching that build (or inside the shape) that don't fit it come
 *    first: "One piece is in the wrong spot." / "Try rotating that piece.", then
 *    where that piece belongs. A hint never moves on while the build has a mistake.
 * 2. Pick the next slot to fill: one touching the correct pieces, preferring the
 *    slot for the piece the player is handling right now, then big pieces.
 *    With nothing correct yet, start from a large triangle (the anchor).
 *    Among equally good spots, prefer one the operator's hints (or the robot) cover.
 * 3. Pick the piece for it: the one the player is handling, one already out on
 *    the board, the colour the reference sheet uses, or any of that shape.
 * 4. Robot if that piece is significant and still in the tray; otherwise a hint.
 */
export function planIntervention(puzzle: Puzzle, pieces: PieceState[], context: CoachContext = {}): Intervention | null {
  const { lastTouched = null, offered = new Map<string, number>() } = context
  const byId = new Map(pieces.map((p) => [p.id, p]))
  const typeRank = (t: PieceType) => TYPE_PRIORITY.indexOf(t)
  const match = matchSolution(puzzle.slots, pieces)
  const slotOf = new Map(match.slotOf)
  /** Where the solution sits on the board for the player's build (world = puzzle + offset). */
  let offset = match.offset
  if (slotOf.size === 0) {
    // A lone piece can't be checked against others, so if one on the board is turned to
    // fit a slot, take it as where the player is building (big pieces first). Any other
    // pieces against it that don't fit are then dealt with as misplaced, below.
    const out = pieces
      .filter((p) => !inTray(p) && !inDelivery(p))
      .sort((a, b) => typeRank(PIECE_BY_ID[a.id].type) - typeRank(PIECE_BY_ID[b.id].type) || Number(b.id === lastTouched) - Number(a.id === lastTouched))
    for (const p of out) {
      const fits = puzzle.slots
        .map((slot, index) => ({ slot, index }))
        .filter(({ slot }) => slot.type === PIECE_BY_ID[p.id].type && orientedFor(p, slot))
        .sort((a, b) => Number(b.slot.piece === p.id) - Number(a.slot.piece === p.id))
      if (fits.length) {
        slotOf.set(p.id, fits[0].index)
        offset = sub(p.pos, vertexCentroid(fits[0].slot.vertices))
        break
      }
    }
  }
  const filled = new Set(slotOf.values())
  const placed = new Set(slotOf.keys())
  const empty = puzzle.slots.map((slot, index) => ({ slot, index })).filter(({ index }) => !filled.has(index))
  if (empty.length === 0) return null

  const touched = lastTouched && !placed.has(lastTouched) ? lastTouched : null
  const touchedType = touched ? PIECE_BY_ID[touched].type : null

  const seen = (key: string) => (offered.get(key) ?? 0) > 0
  const shared = (name: keyof typeof SHARED_HINTS, id: PieceId | null): Intervention => {
    const key = `shared:${name}${id ? `:${id}` : ''}`
    return { kind: 'hint', hint: { text: SHARED_HINTS[name], source: 'shared', key, level: 0 }, piece: id, step: key }
  }
  const onBoard = (p: PieceState) => !inTray(p) && !inDelivery(p)
  const at = (slot: Slot) => add(vertexCentroid(slot.vertices), offset!)

  /** How many corners a slot shares with the slots already filled. */
  const contactWith = (sl: Slot) => Math.max(0, ...[...filled].map((f) => sharedCorners(sl, puzzle.slots[f])))
  /** The placed piece a slot sits against, and which side of it the slot is on. */
  const neighbourOf = (sl: Slot) => {
    const best = [...slotOf.entries()]
      .map(([id, f]) => ({ id, f, shared: sharedCorners(sl, puzzle.slots[f]) }))
      .sort((a, b) => b.shared - a.shared)[0]
    if (!best || best.shared < 1) return null
    const relation = RELATION[compass(sub(vertexCentroid(sl.vertices), vertexCentroid(puzzle.slots[best.f].vertices)))]
    return { id: best.id, relation }
  }

  if (offset) {
    // The piece the player just moved is in the right spot but turned wrong.
    /** An empty slot for this piece's shape right where it is (it may just need turning). */
    const spotUnder = (p: PieceState) =>
      empty.find(({ slot }) => slot.type === PIECE_BY_ID[p.id].type && dist(p.pos, at(slot)) < 0.35)
    const t = touched ? byId.get(touched)! : null
    if (t && onBoard(t) && !seen(`shared:rotate:${t.id}`)) {
      const spot = spotUnder(t)
      if (spot && !orientedFor(t, spot.slot)) return shared('rotate', t.id)
    }
    // Pieces that are part of the player's build but don't fit it: deal with those before
    // suggesting anything new, so a hint never implies a wrong build is right.
    const build = pieces.filter((p) => placed.has(p.id))
    const silhouette = puzzle.slots.map((sl) => sl.vertices.map((v) => add(v, offset!)))
    const misplaced = pieces.filter(
      (p) =>
        onBoard(p) &&
        !placed.has(p.id) &&
        (build.some((b) => touching(p, b)) || silhouette.some((poly) => containsPoint(poly, p.pos))),
    )
    // The piece talked about least so far, the one in hand first, so repeats move on to the next mistake.
    const talkedAbout = (p: PieceState) => offered.get(`fix:${p.id}`) ?? 0
    const fix = [...misplaced].sort((a, b) => talkedAbout(a) - talkedAbout(b) || Number(b.id === touched) - Number(a.id === touched))[0]
    if (fix) {
      const step = `fix:${fix.id}`
      const level = offered.get(step) ?? 0
      const spot = spotUnder(fix)
      if (spot) {
        // Right spot, wrong way round.
        if (!seen(`shared:rotate:${fix.id}`)) return { ...shared('rotate', fix.id), step }
        const turn = needsFlip(fix, spot.slot) ? 'Flip it over. ' : ''
        return generatedFix(`The ${describePiece(fix.id)} is in the right spot but needs turning. ${turn}${orientationText(spot.slot)}`)
      }
      // Said once per mistake, and not again while an earlier flagged mistake is still there.
      const flagged = misplaced.some((p) => seen(`shared:wrongSpot:${p.id}`))
      if (!flagged && !seen(`shared:wrongSpot:${fix.id}`)) return { ...shared('wrongSpot', fix.id), step }
      // Where it should go instead: the free spot for its shape nearest the build.
      const type = PIECE_BY_ID[fix.id].type
      const home = empty
        .filter(({ slot }) => slot.type === type)
        .sort((a, b) => contactWith(b.slot) - contactWith(a.slot))[0]
      let text = `The ${describePiece(fix.id)} isn't in the right place yet.`
      if (home) {
        const nb = neighbourOf(home.slot)
        text += nb
          ? ` It belongs ${nb.relation} the ${describePiece(nb.id)}, in the ${regionName(puzzle, home.slot)} of the shape.`
          : ` It belongs in the ${regionName(puzzle, home.slot)} of the shape.`
        if (orientedFor(fix, home.slot)) text += " It's turned the right way; it just needs moving."
        else if (level >= 2) text += ` ${needsFlip(fix, home.slot) ? 'Flip it over first. ' : ''}${orientationText(home.slot)}`
      }
      return generatedFix(text)

      function generatedFix(t: string): Intervention {
        return { kind: 'hint', hint: { text: t, source: 'generated', key: step, level }, piece: fix!.id, step }
      }
    }
  }

  /** The piece to use for a slot: the one in hand, one already out, the sheet's colour, or any of that shape. */
  const pieceFor = (slot: Slot): PieceId => {
    const candidates = PIECES.filter((p) => p.type === slot.type && !placed.has(p.id)).map((p) => p.id)
    return (
      candidates.find((id) => id === touched) ??
      candidates.find((id) => !inTray(byId.get(id)!)) ??
      candidates.find((id) => id === slot.piece) ??
      candidates[0]
    )
  }
  /** Can this step be offered as the robot or as one of the operator's hints? */
  const hasLibrary = (HINT_LIBRARY[puzzle.id] ?? []).length > 0
  const servable = (slot: Slot) => {
    const id = pieceFor(slot)
    return (
      !hasLibrary ||
      (SIGNIFICANT.has(slot.type) && inTray(byId.get(id)!)) ||
      presetHint(puzzle, slot, id, slotOf, filled.size, seen) !== null
    )
  }

  let target: { slot: Slot; index: number }
  let anchor = false
  if (filled.size === 0) {
    // Nothing correct yet: begin with a large triangle, ideally the one the player has out.
    anchor = true
    const larges = empty.filter(({ slot }) => slot.type === 'large')
    const pool = larges.length ? larges : [...empty].sort((a, b) => typeRank(a.slot.type) - typeRank(b.slot.type))
    const outLarge = PIECES.find((p) => p.type === pool[0].slot.type && (p.id === touched || !inTray(byId.get(p.id)!)))
    target = pool.find(({ slot }) => slot.piece === outLarge?.id) ?? pool[0]
  } else {
    const contact = (s: Slot) => Math.max(...[...filled].map((f) => sharedCorners(s, puzzle.slots[f])))
    const tier = (s: Slot) => (contact(s) >= 1 ? 0 : 1)
    const ranked = [...empty].sort(
      (a, b) =>
        tier(a.slot) - tier(b.slot) ||
        // Among equally good spots, prefer one the operator's hints (or the robot) can cover.
        Number(servable(b.slot)) - Number(servable(a.slot)) ||
        typeRank(a.slot.type) - typeRank(b.slot.type) ||
        contact(b.slot) - contact(a.slot),
    )
    // Follow what the player is doing: if their piece fits a slot next to the build, talk about that.
    target = ranked.find(({ slot }) => slot.type === touchedType && tier(slot) === 0) ?? ranked[0]
  }

  const { slot, index } = target
  const piece = pieceFor(slot)
  const step = `${anchor ? 'anchor' : 'slot'}:${index}`
  const state = byId.get(piece)!

  if (SIGNIFICANT.has(slot.type) && inTray(state)) {
    return { kind: 'robot', piece, step }
  }

  if (filled.size === puzzle.slots.length - 1 && !seen('shared:close')) return shared('close', null)

  const level = offered.get(step) ?? 0
  const preset = presetHint(puzzle, slot, piece, slotOf, filled.size, seen)
  if (preset) return { kind: 'hint', hint: { ...preset, level }, piece, step }

  const name = `the ${describePiece(piece)}${piece === touched ? ' you just moved' : ''}`
  const region = regionName(puzzle, slot)
  const sentences: string[] = []
  if (anchor) {
    sentences.push(`Start with ${name}: it makes up the ${region} of the shape.`)
  } else {
    // Describe the spot by its neighbour in the build, when it has one.
    const nb = neighbourOf(slot)
    sentences.push(
      nb
        ? `Next, ${name} goes ${nb.relation} the ${describePiece(nb.id)}, in the ${region} of the shape.`
        : `Next, ${name} goes in the ${region} of the shape.`,
    )
  }
  const out = !inTray(state)
  if (out && orientedFor(state, slot)) {
    sentences.push("It's already turned the right way; slide it into place.")
  } else if (level >= 1 || (out && (piece === touched || anchor))) {
    // More detail when the step was already suggested, or the player is busy with this piece.
    if (out && needsFlip(state, slot)) sentences.push('Flip it over first.')
    sentences.push(orientationText(slot))
  }
  return { kind: 'hint', hint: { text: sentences.join(' '), source: 'generated', key: step, level }, piece, step }
}

/**
 * The operator's next hint for this step, if one fits: the first unused hint in
 * the reference's order (broad to specific) that is about the piece to place
 * and mentions no other piece unless it is already in place (or is that piece's
 * twin, as in "the two large triangles"). Early on, a broad hint that names no
 * piece may come first. Colours in the reference follow the solution sheet, so
 * presets are only used when the player is using the sheet's colours.
 */
function presetHint(
  puzzle: Puzzle,
  slot: Slot,
  piece: PieceId,
  slotOf: ReadonlyMap<PieceId, number>,
  filledCount: number,
  seen: (key: string) => boolean,
): Omit<Hint, 'level'> | null {
  if (slot.piece !== piece) return null
  const library = HINT_LIBRARY[puzzle.id] ?? []
  const sheetSlot = (id: PieceId) => puzzle.slots.findIndex((s) => s.piece === id)
  const inPlace = (id: PieceId) => slotOf.get(id) === sheetSlot(id)
  const type = PIECE_BY_ID[piece].type
  for (const [i, text] of library.entries()) {
    const key = `preset:${i + 1}`
    if (seen(key)) continue
    const names = mentionedPieces(text)
    const fits = names.length
      ? names.includes(piece) && names.every((id) => id === piece || inPlace(id) || (PIECE_BY_ID[id].type === type && !slotOf.has(id)))
      : filledCount <= 1
    if (fits) return { text, source: 'preset', key }
  }
  return null
}
