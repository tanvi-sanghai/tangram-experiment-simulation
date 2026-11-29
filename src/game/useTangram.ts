import { useCallback, useEffect, useState } from 'react'
import { isSolved } from '../geometry/completion'
import { PIECES, worldVertices, type PieceId, type PieceState } from '../geometry/pieces'
import { snapPiece } from '../geometry/snapping'
import { add, pt, type Point } from '../geometry/vec'
import type { Puzzle } from '../puzzles/puzzles'

/** Board size in world units (1 unit = side of the square piece). */
export const BOARD = { width: 20, height: 11 }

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
function settle(pieces: PieceState[], id: PieceId): PieceState[] {
  const anchors = pieces.filter((p) => p.id !== id).flatMap(worldVertices)
  return pieces.map((p) =>
    p.id === id ? clampToBoard(snapPiece(clampToBoard(p), { anchors, lattice: LATTICE })) : p,
  )
}

export function useTangram(puzzle: Puzzle) {
  // Array order is drawing order: the last piece is on top.
  const [pieces, setPieces] = useState<PieceState[]>(initialPieces)
  const [selected, setSelected] = useState<PieceId | null>(null)
  const [dragging, setDragging] = useState<PieceId | null>(null)
  const [startedAt] = useState(() => Date.now())
  const [solvedAt, setSolvedAt] = useState<number | null>(null)

  useEffect(() => {
    if (!dragging && solvedAt === null && isSolved(puzzle.slots, pieces)) {
      setSolvedAt(Date.now())
      setSelected(null)
    }
  }, [pieces, dragging, solvedAt, puzzle])

  const locked = solvedAt !== null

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
    startedAt,
    solvedAt,
    locked,
  }
}
