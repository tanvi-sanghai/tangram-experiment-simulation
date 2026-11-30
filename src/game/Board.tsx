import { useLayoutEffect, useRef } from 'react'
import { PIECE_BY_ID, worldVertices, type PieceId, type PieceState } from '../geometry/pieces'
import { bbox, type Polygon } from '../geometry/polygon'
import { sub, type Point } from '../geometry/vec'
import type { Puzzle } from '../puzzles/puzzles'
import { ARM } from '../assist/robot'
import { RobotArm } from '../assist/RobotArm'
import type { Assistance } from '../assist/useAssistance'
import type { Game } from './useTangram'
import { BOARD, DELIVERY, TRAY } from './layout'

const points = (poly: Polygon) => poly.map((p) => `${p.x},${p.y}`).join(' ')

/** The largest the target card may grow: it must leave room to build and stay clear of the tray. */
const CARD_MAX = { w: 7.4, h: 7 }

/**
 * Where the target card sits and how its picture is drawn. The silhouette is drawn at the
 * same scale as the pieces (scale 1), with the card sized to fit it, as on the printed sheet.
 */
export function targetCardLayout(puzzle: Puzzle) {
  const polys = puzzle.slots.map((s) => s.vertices)
  const b = bbox(polys)
  const w = b.maxX - b.minX
  const h = b.maxY - b.minY
  const card = { x: 0.4, y: 0.4, w: Math.min(CARD_MAX.w, Math.max(5.4, w + 1)), h: Math.min(CARD_MAX.h, Math.max(5.4, h + 1.4)) }
  // Only a puzzle bigger than any in the study would need shrinking to fit.
  const fit = Math.min((card.w - 1) / w, (card.h - 1.4) / h)
  const scale = fit >= 1 - 1e-9 ? 1 : fit
  const tx = card.x + (card.w - w * scale) / 2 - b.minX * scale
  const ty = card.y + 0.9 + (card.h - 0.9 - h * scale) / 2 - b.minY * scale
  return { card, scale, tx, ty, polys }
}

/** Reference picture of the target, shown in a card at the top-left like the printed sheet. */
function TargetCard({ puzzle }: { puzzle: Puzzle }) {
  const { card, scale, tx, ty, polys } = targetCardLayout(puzzle)
  return (
    <g>
      <rect className="target-card" x={card.x} y={card.y} width={card.w} height={card.h} rx={0.2} />
      <text className="target-label" x={card.x + 0.3} y={card.y + 0.55}>
        Target
      </text>
      <g transform={`translate(${tx} ${ty}) scale(${scale})`}>
        {polys.map((p, i) => (
          // A stroke in the fill colour hides the seams between slots.
          <polygon key={i} className="silhouette" points={points(p)} strokeWidth={0.05 / scale} />
        ))}
      </g>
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

export function Board({ puzzle, game, assistance }: BoardProps) {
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
      {/* The arm is drawn behind the target card and the pieces, so it never covers the puzzle. */}
      {assistance?.enabled && (
        <RobotArm hand={assistance.robot?.hand ?? ARM.rest} closed={assistance.robot?.closed ?? false} active={!!assistance.robot} />
      )}
      <TargetCard puzzle={puzzle} />
      {assistance?.enabled && (
        <g className="delivery">
          <rect x={DELIVERY.x} y={DELIVERY.y} width={DELIVERY.width} height={DELIVERY.height} rx={0.2} />
          <text x={DELIVERY.x + 0.25} y={DELIVERY.y + 0.5}>Robot delivery</text>
        </g>
      )}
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
