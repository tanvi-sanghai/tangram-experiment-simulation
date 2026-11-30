import { PIECES, type PieceId, type PieceState } from '../geometry/pieces'
import { bbox, type Polygon } from '../geometry/polygon'
import { add, pt, type Point } from '../geometry/vec'
import type { Puzzle } from '../puzzles/puzzles'

/** Board size in world units (1 unit = side of the square piece); kept tight so pieces and target are large on screen. */
export const BOARD = { width: 16, height: 10 }

/** Pickup tray along the bottom, where unused pieces wait. */
export const TRAY = { x: 0.2, y: 6.8, width: BOARD.width - 0.4, height: 3 }

/**
 * The robot's station on the right, like the robot beside the physical workspace: the arm
 * stands folded inside it and puts the pieces it brings down at its feet.
 */
export const DELIVERY = { x: 12.6, y: 0.3, width: 3.2, height: 6.2 }
export const DELIVERY_SPOTS: Point[] = [pt(14.2, 4.7), pt(14.2, 2.5), pt(14.2, 3.6)]

/** Where the target shape is drawn and built: the open area above the tray, left of the delivery spot. */
export const BUILD_AREA = { x: 0.4, y: 0.3, width: DELIVERY.x - 0.8, height: TRAY.y - 0.6 }

/**
 * Where a puzzle's target sits on the board, at the same scale as the pieces:
 * centred in the build area. The player builds on top of it.
 * `offset` maps solution coordinates to the board (board = solution + offset).
 */
export function targetPlacement(puzzle: Puzzle): { offset: Point; polygons: Polygon[] } {
  const b = bbox(puzzle.slots.map((s) => s.vertices))
  const centre = pt(BUILD_AREA.x + BUILD_AREA.width / 2, BUILD_AREA.y + BUILD_AREA.height / 2)
  // Rounded to the half-unit grid, so the outline lines up with the snapping lattice.
  const round = (v: number) => Math.round(v * 2) / 2
  const offset = pt(round(centre.x - (b.minX + b.maxX) / 2), round(centre.y - (b.minY + b.maxY) / 2))
  return { offset, polygons: puzzle.slots.map((s) => s.vertices.map((v) => add(v, offset))) }
}

/** Where the tray holds each piece at the start (centroid positions). */
const TRAY_Y = 8.3
const TRAY_X: Record<PieceId, number> = {
  L1: 1.5, L2: 4, M: 6.4, S1: 8.3, S2: 9.9, SQ: 11.5, P: 13.8,
}

export function initialPieces(): PieceState[] {
  return PIECES.map((p) => ({ id: p.id, pos: pt(TRAY_X[p.id], TRAY_Y), rot: 0, flipped: false }))
}

export function inTray(piece: PieceState): boolean {
  return piece.pos.y > TRAY.y && piece.pos.y < TRAY.y + TRAY.height
}

/** Still where the robot left it (not yet picked up by the player). */
export function inDelivery(piece: PieceState): boolean {
  const { x, y } = piece.pos
  return x > DELIVERY.x && x < DELIVERY.x + DELIVERY.width && y > DELIVERY.y && y < DELIVERY.y + DELIVERY.height
}
