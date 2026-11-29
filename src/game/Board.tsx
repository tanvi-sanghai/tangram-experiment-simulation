import { useRef } from 'react'
import { PIECE_BY_ID, worldVertices, type PieceId } from '../geometry/pieces'
import { bbox, type Polygon } from '../geometry/polygon'
import { sub, type Point } from '../geometry/vec'
import type { Puzzle } from '../puzzles/puzzles'
import { ARM } from '../assist/robot'
import { RobotArm } from '../assist/RobotArm'
import type { Assistance } from '../assist/useAssistance'
import type { Game } from './useTangram'
import { BOARD, DELIVERY, TRAY } from './layout'

const points = (poly: Polygon) => poly.map((p) => `${p.x},${p.y}`).join(' ')

/** Reference picture of the target, shown in a card at the top-left like the printed sheet. */
function TargetCard({ puzzle }: { puzzle: Puzzle }) {
  const card = { x: 0.4, y: 0.4, w: 5.4, h: 5.4 }
  const polys = puzzle.slots.map((s) => s.vertices)
  const b = bbox(polys)
  const w = b.maxX - b.minX
  const h = b.maxY - b.minY
  const scale = Math.min(1, (card.w - 1) / w, (card.h - 1.2) / h)
  const tx = card.x + (card.w - w * scale) / 2 - b.minX * scale
  const ty = card.y + 0.8 + (card.h - 0.8 - h * scale) / 2 - b.minY * scale
  return (
    <g>
      <rect className="target-card" x={card.x} y={card.y} width={card.w} height={card.h} rx={0.2} />
      <text className="target-label" x={card.x + 0.3} y={card.y + 0.55}>
        Target
      </text>
      <g transform={`translate(${tx} ${ty}) scale(${scale})`}>
        {polys.map((p, i) => (
          // A stroke in the fill colour hides the seams between slots.
          <polygon key={i} className="silhouette" points={points(p)} strokeWidth={0.06 / scale} />
        ))}
      </g>
    </g>
  )
}

interface BoardProps {
  puzzle: Puzzle
  game: Game
  assistance?: Assistance
}

export function Board({ puzzle, game, assistance }: BoardProps) {
  const svgRef = useRef<SVGSVGElement>(null)
  const grab = useRef<Point>({ x: 0, y: 0 })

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
    svgRef.current!.setPointerCapture(e.pointerId)
    game.startDrag(id)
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
      onPointerUp={game.endDrag}
      onPointerCancel={game.endDrag}
      onPointerDown={() => game.select(null)}
      role="application"
      aria-label="Tangram board"
    >
      <rect className="board-bg" width={BOARD.width} height={BOARD.height} />
      <rect className="tray" x={TRAY.x} y={TRAY.y} width={TRAY.width} height={TRAY.height} rx={0.2} />
      <TargetCard puzzle={puzzle} />
      {assistance?.enabled && (
        <g className="delivery">
          <rect x={DELIVERY.x} y={DELIVERY.y} width={DELIVERY.width} height={DELIVERY.height} rx={0.2} />
          <text x={DELIVERY.x + 0.25} y={DELIVERY.y + 0.5}>Robot delivery</text>
        </g>
      )}
      {game.pieces.map((p) => {
        const def = PIECE_BY_ID[p.id]
        const isSelected = game.selected === p.id
        // While the robot holds a piece it is drawn at the gripper.
        const carried = assistance?.carrying?.id === p.id
        const piece = carried ? { ...p, pos: assistance!.carrying!.pos } : p
        return (
          <polygon
            key={piece.id}
            className={`piece${isSelected ? ' selected' : ''}${game.dragging === piece.id ? ' dragging' : ''}${carried ? ' carried' : ''}`}
            points={points(worldVertices(piece))}
            fill={def.color}
            onPointerDown={(e) => onPiecePointerDown(e, piece.id)}
            onDoubleClick={() => game.rotate(1)}
            aria-label={`${def.colorName} ${def.type}`}
          />
        )
      })}
      {assistance?.enabled && (
        <RobotArm hand={assistance.robot?.hand ?? ARM.rest} closed={assistance.robot?.closed ?? false} />
      )}
    </svg>
  )
}
