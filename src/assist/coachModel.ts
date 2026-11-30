import { inDelivery, inTray } from '../game/layout'
import { PIECES, type PieceId, type PieceState } from '../geometry/pieces'
import { bbox, vertexCentroid } from '../geometry/polygon'
import type { Puzzle, Slot } from '../puzzles/puzzles'
import { HINT_LIBRARY, SHARED_HINTS } from './hintLibrary'
import { analyseBoard, colourRoles, deliveryNote, describePiece, planIntervention, recolour, type CoachContext, type Intervention } from './hints'

/**
 * The AI coach: instead of the fixed rules choosing the next help, a Claude
 * model reads a written description of the board and picks one option from a
 * closed list (the robot bringing a tray piece, one of the operator's hints, a
 * shared hint, or what the rules would do). It never writes its own hint text,
 * so every hint is still one the lab operator could have given. The browser
 * builds the description; the local dev server makes the API call (see
 * server/coachPlugin.ts), so the API key never reaches the page.
 */

export type CoachMode = 'rules' | 'model'


/** One thing the coach may do. */
export interface CoachOption {
  id: string
  /** What the participant would see or what would happen, for the model to read. */
  description: string
  intervention: Intervention
}

export interface CoachRequest {
  /** The board, the target and the help so far, in words. */
  situation: string
  options: CoachOption[]
  /** What the rules would do, so it is always one of the options and the fallback. */
  rules: Intervention | null
}

/** What the server sends back. */
export interface CoachDecision {
  choice: string
  reason: string
  model?: string
  latencyMs?: number
}

const SIGNIFICANT = new Set(['large', 'medium', 'parallelogram'])

function region(puzzle: Puzzle, slot: Slot): string {
  const b = bbox(puzzle.slots.map((s) => s.vertices))
  const c = vertexCentroid(slot.vertices)
  const third = (v: number, lo: number, hi: number) => (hi - lo < 1e-6 ? 1 : Math.min(2, Math.floor(((v - lo) / (hi - lo)) * 3)))
  return `${['upper', 'middle', 'lower'][third(c.y, b.minY, b.maxY)]} ${['left', 'centre', 'right'][third(c.x, b.minX, b.maxX)]}`
}

const sharesCorner = (a: Slot, b: Slot) => a.vertices.some((v) => b.vertices.some((w) => Math.hypot(v.x - w.x, v.y - w.y) < 1e-3))

/** Describe the situation and list the allowed options. */
export function buildCoachRequest(
  puzzle: Puzzle,
  pieces: PieceState[],
  context: CoachContext & { history?: string[] } = {},
): CoachRequest {
  const { lastTouched = null, offered = new Map<string, number>(), history = [] } = context
  const sheet = puzzle
  const analysis = analyseBoard(sheet, pieces)
  const rules = planIntervention(sheet, pieces, context)
  // Describe the arrangement the player is following (the reference, or a turned/mirrored one).
  puzzle = { ...sheet, slots: analysis.slots }
  const roles = colourRoles(analysis.slots, analysis.slotOf)
  const seen = (key: string) => (offered.get(key) ?? 0) > 0
  const slotName = (i: number) => {
    const s = puzzle.slots[i]
    return `slot ${i + 1} (${s.piece ? describePiece(s.piece) : s.type}, ${region(puzzle, s)})`
  }

  const lines: string[] = []
  lines.push(`Puzzle: ${puzzle.name}. ${analysis.placed.size} of ${puzzle.slots.length} pieces are correctly in place.`)
  if (analysis.variant !== 0) {
    lines.push(
      'The participant is building a correct arrangement turned or mirrored from the reference sheet. That is fine; the slots below are for their arrangement. The operator hints describe the reference arrangement, so they are not offered.',
    )
  }
  if (roles.size) {
    const swaps = [...roles].filter(([a, b]) => a < b).map(([a, b]) => `${describePiece(a)} ↔ ${describePiece(b)}`)
    lines.push(`Same-shape pieces swapped compared with the sheet (fine): ${swaps.join('; ')}. Operator hints below are already recoloured to match.`)
  }
  lines.push('', 'Target (the solution sheet; colours are the sheet’s):')
  puzzle.slots.forEach((s, i) => {
    const touching = puzzle.slots.map((t, j) => (j !== i && sharesCorner(s, t) ? j + 1 : 0)).filter(Boolean)
    lines.push(`- ${slotName(i)}; touches slots ${touching.join(', ') || 'none'}${analysis.filled.has(i) ? '; FILLED' : ''}`)
  })
  lines.push('', 'Pieces now:')
  for (const p of PIECES) {
    const state = pieces.find((q) => q.id === p.id)!
    let where: string
    if (analysis.placed.has(p.id)) where = `correctly in ${slotName(analysis.slotOf.get(p.id)!)}`
    else if (inTray(state)) where = 'in the tray (not used yet)'
    else if (inDelivery(state)) where = 'where the robot left it, not picked up yet'
    else if (analysis.misplaced.some((m) => m.id === p.id)) {
      const spot = analysis.spotUnder(state)
      where = spot ? `in the right spot (${slotName(spot.index)}) but turned the wrong way` : 'against the build but in the WRONG place'
    } else where = 'on the board, away from the build'
    lines.push(`- ${describePiece(p.id)}: ${where}${p.id === lastTouched ? ' (the player moved this last)' : ''}`)
  }
  lines.push('', 'Help already given this round (oldest first):')
  lines.push(...(history.length ? history.map((h, i) => `${i + 1}. ${h}`) : ['none yet']))

  // The options: what the rules would do, the robot, the operator's hints, the shared hints.
  const options: CoachOption[] = []
  const add = (id: string, description: string, intervention: Intervention) => {
    if (!options.some((o) => o.id === id)) options.push({ id, description, intervention })
  }
  if (rules) {
    add('rules', `What the fixed rules would do: ${rules.kind === 'robot' ? `the robot brings the ${describePiece(rules.piece)}` : `hint “${rules.hint.text}”`}`, rules)
  }
  for (const p of PIECES) {
    const state = pieces.find((q) => q.id === p.id)!
    if (!inTray(state) || analysis.placed.has(p.id)) continue
    const significant = SIGNIFICANT.has(p.type)
    add(
      `robot:${p.id}`,
      `Robot brings the ${describePiece(p.id)} from the tray${significant ? '' : ' (a small piece; usually a hint is better)'}; then shows “${deliveryNote(p.id)}”`,
      { kind: 'robot', piece: p.id, step: `robot:${p.id}` },
    )
  }
  ;(analysis.variant === 0 ? (HINT_LIBRARY[puzzle.id] ?? []) : []).forEach((sheetText, i) => {
    const key = `preset:${i + 1}`
    if (seen(key)) return
    const text = recolour(sheetText, roles)
    add(key, `Operator hint ${i + 1}: “${text}”`, {
      kind: 'hint',
      hint: { text, source: 'preset', key, level: 0 },
      piece: null,
      step: key,
    })
  })
  const shared = (name: keyof typeof SHARED_HINTS, id: PieceId | null, why: string) => {
    const key = `shared:${name}${id ? `:${id}` : ''}`
    if (seen(key)) return
    add(key, `Shared hint “${SHARED_HINTS[name]}” (${why})`, {
      kind: 'hint',
      hint: { text: SHARED_HINTS[name], source: 'shared', key, level: 0 },
      piece: id,
      step: key,
    })
  }
  for (const m of analysis.misplaced) {
    if (analysis.spotUnder(m)) shared('rotate', m.id, `the ${describePiece(m.id)} is in its spot but turned wrong`)
    else if (analysis.misplaced.length === 1) shared('wrongSpot', m.id, `the ${describePiece(m.id)} is in the wrong place`)
  }
  if (analysis.placed.size === puzzle.slots.length - 1) shared('close', null, 'one piece left')

  return { situation: lines.join('\n'), options, rules }
}

/** Turn the model's choice into an intervention, or null if it isn't one of the options. */
export function resolveChoice(request: CoachRequest, choice: string): Intervention | null {
  return request.options.find((o) => o.id === choice)?.intervention ?? null
}

/** Ask the local server's model for a decision. Rejects on timeout or any error. */
export async function askModel(request: CoachRequest, timeoutMs: number): Promise<CoachDecision> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch('/api/coach', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        situation: request.situation,
        options: request.options.map((o) => ({ id: o.id, description: o.description })),
      }),
      signal: controller.signal,
    })
    const body = (await res.json()) as Partial<CoachDecision> & { error?: string }
    if (!res.ok || body.error || typeof body.choice !== 'string') throw new Error(body.error ?? `HTTP ${res.status}`)
    return body as CoachDecision
  } finally {
    clearTimeout(timer)
  }
}

/** Whether the local server can reach a model (an API key or login is set up). */
export async function coachAvailable(): Promise<{ available: boolean; model?: string; reason?: string }> {
  try {
    const res = await fetch('/api/coach')
    if (!res.ok) return { available: false, reason: 'Run the site with npm run dev to use the AI model.' }
    return (await res.json()) as { available: boolean; model?: string; reason?: string }
  } catch {
    return { available: false, reason: 'Run the site with npm run dev to use the AI model.' }
  }
}
