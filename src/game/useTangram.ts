import { useCallback, useEffect, useState } from 'react'
import { correctlyPlaced, isSolved } from '../geometry/completion'
import { PIECES, worldVertices, type PieceId, type PieceState } from '../geometry/pieces'
import { snapPiece } from '../geometry/snapping'
import { add, pt, type Point } from '../geometry/vec'
import type { Puzzle } from '../puzzles/puzzles'

/** Board size in world units (1 unit = side of the square piece). */
export const BOARD = { width: 20, height: 11 }

/** Each puzzle is allotted five minutes, as in the study. */
export const ROUND_MS = 5 * 60 * 1000

/** Where the tray holds each piece at the start (centroid positions). */
const TRAY_Y = 9.2
const TRAY_X: Record<PieceId, number> = {
  L1: 1.9, L2: 4.9, M: 7.6, S1: 9.8, S2: 11.6, SQ: 13.6, P: 16,
}

export function initialPieces(): PieceState[] {
  return PIECES.map((p) => ({ id: p.id, pos: pt(TRAY_X[p.id], TRAY_Y), rot: 0, flipped: false }))
}

const LATTICE = { step: 0.5, origin: pt(0, 0) }

/** Keep the whole piece on the board. */
function clampToBoard(piece: PieceState): PieceState {
  const v = worldVertices(piece)
  const dx = Math.max(0, -Math.min(...v.map((p) => p.x))) - Math.max(0, Math.max(...v.map((p) => p.x)) - BOARD.width)
  const dy = Math.max(0, -Math.min(...v.map((p) => p.y))) - Math.max(0, Math.max(...v.map((p) => p.y)) - BOARD.height)
  return dx || dy ? { ...piece, pos: add(piece.pos, pt(dx, dy)) } : piece
}

/** Snap a piece to the corners of other pieces (or the neutral grid) and keep it on the board. */
export function settle(pieces: PieceState[], id: PieceId): PieceState[] {
  const anchors = pieces.filter((p) => p.id !== id).flatMap(worldVertices)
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

export function useTangram(puzzle: Puzzle, roundMs = ROUND_MS) {
  // Array order is drawing order: the last piece is on top.
  const [pieces, setPieces] = useState<PieceState[]>(initialPieces)
  const [selected, setSelected] = useState<PieceId | null>(null)
  const [dragging, setDragging] = useState<PieceId | null>(null)
  const [clock, setClock] = useState<Clock>(() => ({ banked: 0, runningSince: Date.now() }))
  const [outcome, setOutcome] = useState<RoundOutcome | null>(null)
  const [now, setNow] = useState(() => Date.now())

  const paused = clock.runningSince === null && outcome === null
  const activeMs = Math.min(roundMs, clockMs(clock, now))

  const finish = useCallback(
    (result: RoundOutcome['result'], ps: PieceState[]) => {
      const t = Date.now()
      setClock((c) => ({ banked: clockMs(c, t), runningSince: null }))
      setOutcome({
        result,
        activeMs: Math.min(roundMs, clockMs(clock, t)),
        correctPieces: correctlyPlaced(puzzle.slots, ps).size,
      })
      setSelected(null)
      setDragging(null)
    },
    [clock, puzzle, roundMs],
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
    if (!dragging && outcome === null && isSolved(puzzle.slots, pieces)) finish('solved', pieces)
  }, [pieces, dragging, outcome, puzzle, finish])

  const locked = outcome !== null || paused

  const pause = useCallback(() => {
    if (outcome) return
    const t = Date.now()
    setClock((c) => (c.runningSince === null ? c : { banked: clockMs(c, t), runningSince: null }))
    setDragging(null)
  }, [outcome])

  const resume = useCallback(() => {
    if (outcome) return
    setClock((c) => (c.runningSince === null ? { ...c, runningSince: Date.now() } : c))
  }, [outcome])

  const startDrag = useCallback(
    (id: PieceId) => {
      if (locked) return
      setSelected(id)
      setDragging(id)
      // Bring to front.
      setPieces((ps) => [...ps.filter((p) => p.id !== id), ps.find((p) => p.id === id)!])
    },
    [locked],
  )

  const moveTo = useCallback((id: PieceId, pos: Point) => {
    setPieces((ps) => ps.map((p) => (p.id === id ? { ...p, pos } : p)))
  }, [])

  const endDrag = useCallback(() => {
    if (!dragging) return
    setPieces((ps) => settle(ps, dragging))
    setDragging(null)
  }, [dragging])

  const transformSelected = useCallback(
    (change: (p: PieceState) => PieceState) => {
      if (!selected || locked) return
      setPieces((ps) => settle(ps.map((p) => (p.id === selected ? change(p) : p)), selected))
    },
    [selected, locked],
  )

  const rotate = useCallback(
    (dir: 1 | -1) => transformSelected((p) => ({ ...p, rot: (p.rot + dir + 8) % 8 })),
    [transformSelected],
  )
  const flip = useCallback(
    () => transformSelected((p) => ({ ...p, flipped: !p.flipped })),
    [transformSelected],
  )

  return {
    pieces,
    selected,
    select: setSelected,
    dragging,
    startDrag,
    moveTo,
    endDrag,
    rotate,
    flip,
    activeMs,
    remainingMs: roundMs - activeMs,
    paused,
    pause,
    resume,
    outcome,
    locked,
  }
}
