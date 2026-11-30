import { bestVariant } from '../puzzles/variants'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { isSolved } from '../geometry/completion'
import { worldVertices, type PieceId, type PieceState } from '../geometry/pieces'
import { snapPiece } from '../geometry/snapping'
import { vertexCentroid, type Polygon } from '../geometry/polygon'
import { add, dist, pt, sub, type Point } from '../geometry/vec'
import type { Puzzle } from '../puzzles/puzzles'
import type { GameEvent } from './events'
import { BOARD, initialPieces, targetPlacement } from './layout'

/** Each puzzle is allotted five minutes, as in the study. */
export const ROUND_MS = 5 * 60 * 1000

const LATTICE = { step: 0.5, origin: pt(0, 0) }

/** Keep the whole piece on the board. */
function clampToBoard(piece: PieceState): PieceState {
  const v = worldVertices(piece)
  const dx = Math.max(0, -Math.min(...v.map((p) => p.x))) - Math.max(0, Math.max(...v.map((p) => p.x)) - BOARD.width)
  const dy = Math.max(0, -Math.min(...v.map((p) => p.y))) - Math.max(0, Math.max(...v.map((p) => p.y)) - BOARD.height)
  return dx || dy ? { ...piece, pos: add(piece.pos, pt(dx, dy)) } : piece
}

/** How far from its place on the target a correctly turned piece may be dropped and still drop in. */
const SLOT_SNAP = 0.4

/**
 * Settle a dropped piece. If it is turned to fit a free place on the target and
 * dropped near it, it drops exactly into that place. Otherwise it snaps to the
 * corners of the target outline and of other pieces (or the neutral grid). It
 * always stays on the board.
 */
export function settle(pieces: PieceState[], id: PieceId, target: Polygon[] = []): PieceState[] {
  const piece = pieces.find((p) => p.id === id)!
  const verts = worldVertices(piece)
  const others = pieces.filter((p) => p.id !== id).map(worldVertices)
  const occupied = (slot: Polygon) => others.some((o) => o.length === slot.length && o.every((v) => slot.some((w) => dist(v, w) < 1e-3)))
  let best: { delta: Point; d: number } | null = null
  for (const slot of target) {
    if (slot.length !== verts.length || occupied(slot)) continue
    const delta = sub(vertexCentroid(slot), vertexCentroid(verts))
    const d = Math.hypot(delta.x, delta.y)
    if (d >= SLOT_SNAP || (best && d >= best.d)) continue
    if (verts.every((v) => slot.some((w) => dist(add(v, delta), w) < 1e-3))) best = { delta, d }
  }
  if (best) return pieces.map((p) => (p.id === id ? { ...p, pos: add(p.pos, best.delta) } : p))
  const anchors = [...target.flat(), ...others.flat()]
  return pieces.map((p) =>
    p.id === id ? clampToBoard(snapPiece(clampToBoard(p), { anchors, lattice: LATTICE })) : p,
  )
}

/** Round time that only runs while the round is active, so pauses don't count. */
interface Clock {
  banked: number
  runningSince: number | null
}
const clockMs = (c: Clock, now: number) => c.banked + (c.runningSince === null ? 0 : now - c.runningSince)

export interface RoundOutcome {
  result: 'solved' | 'timeout'
  /** Pause-adjusted time spent on the round. */
  activeMs: number
  /** Pieces matching the reference solution at the end (never shown to participants). */
  correctPieces: number
}

/**
 * Why the clock is stopped: the player paused, an intervention (robot moving) is
 * running, or the adaptive condition lost its heart-rate signal.
 */
export type PauseReason = 'user' | 'assist' | 'signal'

const round3 = (v: number) => Math.round(v * 1000) / 1000

export function useTangram(puzzle: Puzzle, roundMs = ROUND_MS) {
  // Array order is drawing order: the last piece is on top.
  const [pieces, setPieces] = useState<PieceState[]>(initialPieces)
  /** The target drawn in the middle of the board, which the player builds on. */
  const target = useMemo(() => targetPlacement(puzzle), [puzzle])
  const [selected, setSelected] = useState<PieceId | null>(null)
  const [dragging, setDragging] = useState<PieceId | null>(null)
  const [clock, setClock] = useState<Clock>(() => ({ banked: 0, runningSince: Date.now() }))
  const [pauseReason, setPauseReason] = useState<PauseReason | null>(null)
  const [outcome, setOutcome] = useState<RoundOutcome | null>(null)
  const [now, setNow] = useState(() => Date.now())

  // Append-only record of the round. Kept in a ref: logging never triggers a render.
  const events = useRef<GameEvent[]>([])
  const clockRef = useRef(clock)
  clockRef.current = clock
  /** Record an event; returns its round time. */
  const log = useCallback(
    (kind: string, data: Record<string, unknown> = {}): number => {
      const wall = Date.now()
      const t = Math.min(roundMs, clockMs(clockRef.current, wall))
      events.current.push({ t, wall, kind, ...data })
      return t
    },
    [roundMs],
  )
  useEffect(() => {
    if (events.current.length === 0) log('round_start', { puzzle: puzzle.id, roundMs })
  }, [log, puzzle, roundMs])

  const paused = pauseReason === 'user' && outcome === null
  const activeMs = Math.min(roundMs, clockMs(clock, now))

  const finish = useCallback(
    (result: RoundOutcome['result'], ps: PieceState[]) => {
      const t = Date.now()
      const o = {
        result,
        activeMs: Math.min(roundMs, clockMs(clock, t)),
        correctPieces: bestVariant(puzzle, ps, target.offset).slotOf.size,
      }
      setClock((c) => ({ banked: clockMs(c, t), runningSince: null }))
      setOutcome(o)
      setSelected(null)
      setDragging(null)
      log('round_end', { ...o })
    },
    [clock, puzzle, roundMs, log, target],
  )

  // Tick the display and end the round when time runs out.
  useEffect(() => {
    if (clock.runningSince === null) return
    const t = setInterval(() => {
      const n = Date.now()
      setNow(n)
      if (clockMs(clock, n) >= roundMs) finish('timeout', pieces)
    }, 250)
    return () => clearInterval(t)
  }, [clock, roundMs, finish, pieces])

  useEffect(() => {
    if (!dragging && outcome === null && isSolved(puzzle.slots, pieces, target.offset)) finish('solved', pieces)
  }, [pieces, dragging, outcome, puzzle, finish, target])

  const locked = outcome !== null || pauseReason !== null

  const pause = useCallback(
    (reason: PauseReason = 'user') => {
      if (outcome || pauseReason) return
      const t = Date.now()
      setClock((c) => (c.runningSince === null ? c : { banked: clockMs(c, t), runningSince: null }))
      setPauseReason(reason)
      setDragging(null)
      log('pause', { reason })
    },
    [outcome, pauseReason, log],
  )

  const resume = useCallback(
    (reason: PauseReason = 'user') => {
      if (outcome || pauseReason !== reason) return
      log('resume', { reason })
      setClock((c) => (c.runningSince === null ? { ...c, runningSince: Date.now() } : c))
      setPauseReason(null)
    },
    [outcome, pauseReason, log],
  )

  // Where the dragged piece started, so a click without movement isn't logged as a move.
  const dragFrom = useRef<Point | null>(null)

  const startDrag = useCallback(
    (id: PieceId) => {
      if (locked) return
      dragFrom.current = pieces.find((p) => p.id === id)?.pos ?? null
      setSelected(id)
      setDragging(id)
      // Bring to front.
      setPieces((ps) => [...ps.filter((p) => p.id !== id), ps.find((p) => p.id === id)!])
    },
    [locked, pieces],
  )

  const moveTo = useCallback((id: PieceId, pos: Point) => {
    setPieces((ps) => ps.map((p) => (p.id === id ? { ...p, pos } : p)))
  }, [])

  const endDrag = useCallback(() => {
    if (!dragging) return
    const from = dragFrom.current
    const now = pieces.find((p) => p.id === dragging)!.pos
    if (from && Math.abs(now.x - from.x) < 1e-3 && Math.abs(now.y - from.y) < 1e-3) {
      // A click or tap: the piece is selected but hasn't moved.
      setDragging(null)
      return
    }
    const next = settle(pieces, dragging, target.polygons)
    const p = next.find((q) => q.id === dragging)!
    setPieces(next)
    setDragging(null)
    log('move', { piece: dragging, x: round3(p.pos.x), y: round3(p.pos.y) })
  }, [dragging, pieces, log, target])

  const transformSelected = useCallback(
    (kind: string, change: (p: PieceState) => PieceState, id: PieceId | null = selected) => {
      if (!id || locked) return
      const next = settle(pieces.map((p) => (p.id === id ? change(p) : p)), id, target.polygons)
      const p = next.find((q) => q.id === id)!
      setPieces(next)
      log(kind, { piece: id, rot: p.rot, flipped: p.flipped, x: round3(p.pos.x), y: round3(p.pos.y) })
    },
    [selected, locked, pieces, log, target],
  )

  const rotate = useCallback(
    /** Rotate 45° (the selected piece, or the one given). */
    (dir: 1 | -1, id?: PieceId) => transformSelected('rotate', (p) => ({ ...p, rot: (p.rot + dir + 8) % 8 }), id),
    [transformSelected],
  )
  const flip = useCallback(
    (id?: PieceId) => transformSelected('flip', (p) => ({ ...p, flipped: !p.flipped }), id),
    [transformSelected],
  )

  /** Put a piece somewhere without the player (the robot delivering it). */
  const placePiece = useCallback((id: PieceId, pos: Point) => {
    setPieces((ps) => [...ps.filter((p) => p.id !== id), { ...ps.find((p) => p.id === id)!, pos }])
  }, [])

  return {
    target,
    pieces,
    selected,
    select: setSelected,
    dragging,
    startDrag,
    moveTo,
    endDrag,
    rotate,
    flip,
    placePiece,
    activeMs,
    remainingMs: roundMs - activeMs,
    paused,
    pauseReason,
    pause,
    resume,
    outcome,
    locked,
    events: events.current,
    log,
  }
}

export type Game = ReturnType<typeof useTangram>
