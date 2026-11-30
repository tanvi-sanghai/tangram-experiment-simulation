import { PIECE_BY_ID, PIECES, worldVertices, type PieceId, type PieceState, type PieceType } from '../geometry/pieces'
import { bbox, containsPoint, vertexCentroid } from '../geometry/polygon'
import { add, dist, pt, sub, type Point } from '../geometry/vec'
import { inDelivery, inTray, targetPlacement } from '../game/layout'
import { bestVariant } from '../puzzles/variants'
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

const capitalise = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

/** "a", "a and b", "a, b and c". */
function listWords(items: string[]): string {
  return items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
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
/** What the board shows, as both the rules and the AI coach see it. */
export interface BoardAnalysis {
  /** 0 when the player follows the reference solution; otherwise a turned or mirrored arrangement of it. */
  variant: number
  /** The solution slots of that arrangement (colours as on the sheet). */
  slots: Slot[]
  /** Pieces in the player's build, and the solution slot each fills. */
  slotOf: Map<PieceId, number>
  /** Where the target is drawn on the board (board = solution + offset). */
  offset: Point
  filled: Set<number>
  placed: Set<PieceId>
  empty: { slot: Slot; index: number }[]
  /** Pieces against the build (or inside the shape) that don't fit it. */
  misplaced: PieceState[]
  /** An empty slot for this piece's shape right where it is (it may just need turning). */
  spotUnder: (p: PieceState) => { slot: Slot; index: number } | undefined
}

const typeRank = (t: PieceType) => TYPE_PRIORITY.indexOf(t)
const onBoard = (p: PieceState) => !inTray(p) && !inDelivery(p)

/**
 * Compare the board with the target drawn on it: which pieces sit exactly in
 * their places on the target (same-shape pieces are interchangeable), and which
 * pieces are on the target or against the build without fitting it.
 */
export function analyseBoard(puzzle: Puzzle, pieces: PieceState[]): BoardAnalysis {
  const { offset, polygons } = targetPlacement(puzzle)
  // The player may be following the reference or a turned/mirrored arrangement of it.
  const { variant, slots, slotOf } = bestVariant(puzzle, pieces, offset)
  puzzle = { ...puzzle, slots }
  const filled = new Set(slotOf.values())
  const placed = new Set(slotOf.keys())
  const empty = puzzle.slots.map((slot, index) => ({ slot, index })).filter(({ index }) => !filled.has(index))
  const spotUnder = (p: PieceState) =>
    empty.find(({ slot }) => slot.type === PIECE_BY_ID[p.id].type && dist(p.pos, add(vertexCentroid(slot.vertices), offset)) < 0.35)
  const build = pieces.filter((p) => placed.has(p.id))
  const onTarget = (p: PieceState) =>
    polygons.some((poly) => containsPoint(poly, p.pos) || worldVertices(p).some((v) => containsPoint(poly, v)))
  const misplaced = pieces.filter((p) => onBoard(p) && !placed.has(p.id) && (onTarget(p) || build.some((b) => touching(p, b))))
  return { variant, slots, slotOf, offset, filled, placed, empty, misplaced, spotUnder }
}

export function planIntervention(sheet: Puzzle, pieces: PieceState[], context: CoachContext = {}): Intervention | null {
  const { lastTouched = null, offered = new Map<string, number>() } = context
  const byId = new Map(pieces.map((p) => [p.id, p]))
  const { variant, slots, slotOf, offset, filled, placed, empty, misplaced, spotUnder } = analyseBoard(sheet, pieces)
  // From here on, slots are those of the arrangement the player is following.
  const puzzle: Puzzle = { ...sheet, slots }
  // The operator's hints describe the reference arrangement, so they only fit when that is the one being built.
  const presetsApply = variant === 0
  if (empty.length === 0) return null

  const touched = lastTouched && !placed.has(lastTouched) ? lastTouched : null
  const touchedType = touched ? PIECE_BY_ID[touched].type : null

  const seen = (key: string) => (offered.get(key) ?? 0) > 0
  const shared = (name: keyof typeof SHARED_HINTS, id: PieceId | null): Intervention => {
    const key = `shared:${name}${id ? `:${id}` : ''}`
    return { kind: 'hint', hint: { text: SHARED_HINTS[name], source: 'shared', key, level: 0 }, piece: id, step: key }
  }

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
    const t = touched ? byId.get(touched)! : null
    if (t && onBoard(t) && !seen(`shared:rotate:${t.id}`)) {
      const spot = spotUnder(t)
      if (spot && !orientedFor(t, spot.slot)) return shared('rotate', t.id)
    }
    // Pieces that are part of the player's build but don't fit it: deal with those before
    // suggesting anything new, so a hint never implies a wrong build is right.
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
      // Where each wrong piece should go instead: the free spot for its shape nearest to where it
      // is now (so two wrong pieces of the same shape are sent to different spots).
      const away = (p: PieceState, sl: Slot) => dist(p.pos, add(vertexCentroid(sl.vertices), offset!))
      const pairs = misplaced
        .flatMap((p) => empty.filter(({ slot }) => slot.type === PIECE_BY_ID[p.id].type).map((spot) => ({ p, spot, d: away(p, spot.slot) })))
        .sort((a, b) => a.d - b.d)
      const taken = new Set<number>()
      const assigned = new Map<PieceId, { slot: Slot; index: number }>()
      for (const { p, spot } of pairs) {
        if (assigned.has(p.id) || taken.has(spot.index)) continue
        assigned.set(p.id, spot)
        taken.add(spot.index)
      }
      /** Where the piece belongs and how to turn it: specific from the first mention, since the player already tried. */
      const howToFix = (p: PieceState): string => {
        const home = assigned.get(p.id)
        if (!home) return ''
        const nb = neighbourOf(home.slot)
        const where = nb
          ? `It belongs ${nb.relation} the ${describePiece(nb.id)}, in the ${regionName(puzzle, home.slot)} of the shape.`
          : `It belongs in the ${regionName(puzzle, home.slot)} of the shape.`
        const turn = orientedFor(p, home.slot)
          ? "It's turned the right way; it just needs moving."
          : `${needsFlip(p, home.slot) ? 'Flip it over first. ' : ''}${orientationText(home.slot)}`
        return `${where} ${turn}`
      }

      if (misplaced.length === 1) {
        // The operator's "One piece is in the wrong spot." first (once), when that is true.
        if (!seen(`shared:wrongSpot:${fix.id}`)) return { ...shared('wrongSpot', fix.id), step }
      } else {
        // Several pieces are wrong: name them (and what to keep), then start on the first one, all in one hint.
        const key = `fix:summary:${misplaced.map((p) => p.id).sort().join(',')}`
        if (!seen(key)) {
          const keep = [...placed].map((id) => `the ${describePiece(id)}`)
          const wrong = misplaced.map((p) => `the ${describePiece(p.id)}`)
          const lead = keep.length ? `Keep ${listWords(keep)} where ${keep.length === 1 ? 'it is' : 'they are'}. ` : ''
          const text = `${lead}${capitalise(listWords(wrong))} aren't in the right place yet. Start with the ${describePiece(fix.id)}. ${howToFix(fix)}`.trim()
          return { kind: 'hint', hint: { text, source: 'generated', key, level }, piece: fix.id, step }
        }
      }
      return generatedFix(`The ${describePiece(fix.id)} isn't in the right place yet. ${howToFix(fix)}`.trim())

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
  const hasLibrary = presetsApply && (HINT_LIBRARY[puzzle.id] ?? []).length > 0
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
  const preset = presetsApply ? presetHint(puzzle, slot, piece, slotOf, filled.size, seen) : null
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
 * Which sheet colour each piece is standing in for. Same-shape pieces are
 * interchangeable, so if the player put the blue large triangle where the sheet
 * has the orange one, blue plays orange's part and orange plays blue's (and the
 * same for the red and purple small triangles). Also counts the piece about to
 * be placed in `next`. Returns actual id → sheet id, only for swapped pieces.
 */
export function colourRoles(
  slots: Slot[],
  slotOf: ReadonlyMap<PieceId, number>,
  next?: { piece: PieceId; slot: Slot },
): Map<PieceId, PieceId> {
  const roles = new Map<PieceId, PieceId>()
  const swap = (actual: PieceId, sheet: PieceId | undefined) => {
    if (!sheet || sheet === actual || PIECE_BY_ID[sheet].type !== PIECE_BY_ID[actual].type) return
    roles.set(actual, sheet)
    roles.set(sheet, actual)
  }
  for (const [actual, i] of slotOf) swap(actual, slots[i].piece)
  if (next && !roles.has(next.piece)) swap(next.piece, next.slot.piece)
  return roles
}

/** Rewrite a hint's colour words for the pieces' roles ("orange" ↔ "blue" when they are swapped). */
export function recolour(text: string, roles: ReadonlyMap<PieceId, PieceId>): string {
  if (roles.size === 0) return text
  // sheet colour word → the colour of the piece playing that part
  const words = new Map<string, string>()
  for (const [actual, sheet] of roles) words.set(PIECE_BY_ID[sheet].colorName, PIECE_BY_ID[actual].colorName)
  return text.replace(new RegExp(`\\b(${[...words.keys()].join('|')})\\b`, 'gi'), (w) => {
    const r = words.get(w.toLowerCase())!
    return w[0] === w[0].toUpperCase() ? r[0].toUpperCase() + r.slice(1) : r
  })
}

/**
 * The operator's next hint for this step, if one fits: the first unused hint in
 * the reference's order (broad to specific) that is about the piece to place
 * and mentions no other piece unless it is already in place (or is that piece's
 * twin, as in "the two large triangles"). Early on, a broad hint that names no
 * piece may come first. The reference names pieces by the sheet's colours; when
 * the player has swapped same-shape pieces, the hint is recoloured to match.
 */
function presetHint(
  puzzle: Puzzle,
  slot: Slot,
  piece: PieceId,
  slotOf: ReadonlyMap<PieceId, number>,
  filledCount: number,
  seen: (key: string) => boolean,
): Omit<Hint, 'level'> | null {
  const library = HINT_LIBRARY[puzzle.id] ?? []
  const roles = colourRoles(puzzle.slots, slotOf, { piece, slot })
  // The part (sheet colour) the piece to place is playing.
  const part = roles.get(piece) ?? piece
  if (slot.piece && slot.piece !== part) return null
  const sheetSlot = (id: PieceId) => puzzle.slots.findIndex((s) => s.piece === id)
  const filled = new Set(slotOf.values())
  const done = (id: PieceId) => filled.has(sheetSlot(id))
  const type = PIECE_BY_ID[piece].type
  for (const [i, text] of library.entries()) {
    const key = `preset:${i + 1}`
    if (seen(key)) continue
    const names = mentionedPieces(text)
    const fits = names.length
      ? names.includes(part) && names.every((id) => id === part || done(id) || (PIECE_BY_ID[id].type === type && !done(id)))
      : filledCount <= 1
    if (fits) return { text: recolour(text, roles), source: 'preset', key }
  }
  return null
}
