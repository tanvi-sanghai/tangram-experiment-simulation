import { PIECES, type PieceId, type PieceState } from '../geometry/pieces'
import { pt, type Point } from '../geometry/vec'

/** Board size in world units (1 unit = side of the square piece). */
export const BOARD = { width: 20, height: 11 }

/** Pickup tray along the bottom, where unused pieces wait. */
export const TRAY = { x: 0.2, y: 7.6, width: BOARD.width - 0.4, height: 3.2 }

/** Where the robot puts the pieces it brings (like the delivery spot beside the physical workspace). */
export const DELIVERY = { x: 15.6, y: 1.6, width: 4, height: 4.6 }
export const DELIVERY_SPOTS: Point[] = [pt(17.6, 3.1), pt(17.6, 5.1), pt(16.6, 4.1)]

/** Where the tray holds each piece at the start (centroid positions). */
const TRAY_Y = 9.2
const TRAY_X: Record<PieceId, number> = {
  L1: 1.9, L2: 4.9, M: 7.6, S1: 9.8, S2: 11.6, SQ: 13.6, P: 16,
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
