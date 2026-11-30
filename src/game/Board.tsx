import { useLayoutEffect, useRef } from 'react'
import { PIECE_BY_ID, worldVertices, type PieceId, type PieceState } from '../geometry/pieces'
import type { Polygon } from '../geometry/polygon'
import { sub, type Point } from '../geometry/vec'
import type { Puzzle } from '../puzzles/puzzles'
import { ARM } from '../assist/robot'
import { RobotArm } from '../assist/RobotArm'
import type { Assistance } from '../assist/useAssistance'
import type { Game } from './useTangram'
import { BOARD, DELIVERY, TRAY } from './layout'

const points = (poly: Polygon) => poly.map((p) => `${p.x},${p.y}`).join(' ')

/**
 * The target shape, in the middle of the board at the same scale as the pieces.
 * The player builds on top of it; uncovered parts stay dark, like a tangram book.
 */
function Target({ polygons }: { polygons: Polygon[] }) {
  return (
    <g className="target" aria-label="Target shape">
      {polygons.map((p, i) => (
        // A stroke in the fill colour hides the seams between slots.
        <polygon key={i} className="silhouette" points={points(p)} strokeWidth={0.05} />
      ))}
    </g>
  )
}

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** One piece. Turns and flips animate from the previous orientation, so the change is easy to follow. */
function Piece({ piece, className, onPointerDown }: { piece: PieceState; className: string; onPointerDown: (e: React.PointerEvent) => void }) {
  const def = PIECE_BY_ID[piece.id]
  const ref = useRef<SVGPolygonElement>(null)
  const prev = useRef({ rot: piece.rot, flipped: piece.flipped })
  useLayoutEffect(() => {
    const before = prev.current
    prev.current = { rot: piece.rot, flipped: piece.flipped }
    const el = ref.current
    if (!el || reducedMotion()) return
    const timing = { duration: 220, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }
    if (before.flipped !== piece.flipped) {
      el.animate([{ transform: 'scaleX(-1)' }, { transform: 'none' }], timing)
    } else if (before.rot !== piece.rot) {
      const steps = (piece.rot - before.rot + 8) % 8
      const deg = (steps <= 4 ? steps : steps - 8) * 45
      el.animate([{ transform: `rotate(${-deg}deg)` }, { transform: 'none' }], timing)
    }
  }, [piece.rot, piece.flipped])
  return (
    <polygon
      ref={ref}
      className={className}
      points={points(worldVertices(piece))}
      fill={def.color}
      style={{ transformBox: 'view-box', transformOrigin: `${piece.pos.x}px ${piece.pos.y}px` }}
      onPointerDown={onPointerDown}
      aria-label={`${def.colorName} ${def.type}`}
    />
  )
}

/** Two quick taps or clicks on the same piece rotate it. */
const DOUBLE_TAP_MS = 400
const TAP_MAX_PX = 8

interface BoardProps {
  puzzle: Puzzle
  game: Game
  assistance?: Assistance
}

export function Board({ game, assistance }: BoardProps) {
  const svgRef = useRef<SVGSVGElement>(null)
  const grab = useRef<Point>({ x: 0, y: 0 })
  const press = useRef<{ id: PieceId; t: number; x: number; y: number } | null>(null)
  const lastTap = useRef<{ id: PieceId; t: number } | null>(null)

  const toBoard = (e: React.PointerEvent): Point => {
    const svg = svgRef.current!
    const m = svg.getScreenCTM()!.inverse()
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m)
    return { x: p.x, y: p.y }
  }

  const onPiecePointerDown = (e: React.PointerEvent, id: PieceId) => {
    if (game.locked || e.button !== 0) return
    e.stopPropagation()
    const piece = game.pieces.find((p) => p.id === id)!
    grab.current = sub(piece.pos, toBoard(e))
    press.current = { id, t: e.timeStamp, x: e.clientX, y: e.clientY }
    svgRef.current!.setPointerCapture(e.pointerId)
    game.startDrag(id)
  }

  // Pointer capture sends the second click to the board, not the piece, so double-clicks are detected here.
  const onPointerUp = (e: React.PointerEvent) => {
    const p = press.current
    press.current = null
    game.endDrag()
    if (!p) return
    const tap = e.timeStamp - p.t < 300 && Math.hypot(e.clientX - p.x, e.clientY - p.y) < TAP_MAX_PX
    if (!tap) {
      lastTap.current = null
    } else if (lastTap.current?.id === p.id && e.timeStamp - lastTap.current.t < DOUBLE_TAP_MS) {
      lastTap.current = null
      game.rotate(1, p.id)
    } else {
      lastTap.current = { id: p.id, t: e.timeStamp }
    }
  }

  const onPointerMove = (e: React.PointerEvent) => {
    if (!game.dragging) return
    const p = toBoard(e)
    game.moveTo(game.dragging, { x: p.x + grab.current.x, y: p.y + grab.current.y })
  }

  return (
    <svg
      ref={svgRef}
      className={`board${game.locked ? ' locked' : ''}`}
      viewBox={`0 0 ${BOARD.width} ${BOARD.height}`}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        press.current = null
        game.endDrag()
      }}
      onPointerDown={() => game.select(null)}
      role="application"
      aria-label="Tangram board"
    >
      <rect className="board-bg" width={BOARD.width} height={BOARD.height} />
      <rect className="tray" x={TRAY.x} y={TRAY.y} width={TRAY.width} height={TRAY.height} rx={0.2} />
      {assistance?.enabled && (
        <>
          {/* The robot's station: the arm stands folded in it and leaves pieces at its feet. */}
          <g className="delivery">
            <rect x={DELIVERY.x} y={DELIVERY.y} width={DELIVERY.width} height={DELIVERY.height} rx={0.2} />
            <text x={DELIVERY.x + 0.25} y={DELIVERY.y + 0.5}>Robot</text>
          </g>
          {/* Drawn behind the target and the pieces, so it never covers the puzzle while it reaches. */}
          <RobotArm hand={assistance.robot?.hand ?? ARM.rest} closed={assistance.robot?.closed ?? false} active={!!assistance.robot} fold={assistance.robot?.fold ?? 0} />
        </>
      )}
      <Target polygons={game.target.polygons} />
      {game.pieces.map((p) => {
        const isSelected = game.selected === p.id
        // While the robot holds a piece it is drawn at the gripper.
        const carried = assistance?.carrying?.id === p.id
        const piece = carried ? { ...p, pos: assistance!.carrying!.pos } : p
        return (
          <Piece
            key={piece.id}
            piece={piece}
            className={`piece${isSelected ? ' selected' : ''}${game.dragging === piece.id ? ' dragging' : ''}${carried ? ' carried' : ''}${assistance?.delivered === piece.id ? ' delivered' : ''}`}
            onPointerDown={(e) => onPiecePointerDown(e, piece.id)}
          />
        )
      })}
    </svg>
  )
}
