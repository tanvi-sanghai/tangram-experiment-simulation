import { describe, expect, it } from 'vitest'
import { bbox } from '../geometry/polygon'
import { PUZZLES } from '../puzzles/puzzles'
import { targetCardLayout } from './Board'
import { DELIVERY, TRAY } from './layout'

describe('target card', () => {
  it.each(PUZZLES)('shows $id at the same scale as the pieces, clear of the tray and the delivery spot', (puzzle) => {
    const { card, scale, tx, ty, polys } = targetCardLayout(puzzle)
    expect(scale).toBe(1)
    // The picture fits inside the card, below the label.
    const b = bbox(polys)
    expect(b.minX * scale + tx).toBeGreaterThanOrEqual(card.x)
    expect(b.maxX * scale + tx).toBeLessThanOrEqual(card.x + card.w)
    expect(b.minY * scale + ty).toBeGreaterThanOrEqual(card.y + 0.8)
    expect(b.maxY * scale + ty).toBeLessThanOrEqual(card.y + card.h)
    expect(card.y + card.h).toBeLessThan(TRAY.y)
    // Room to build the widest puzzle between the card and the delivery spot.
    const widest = Math.max(...PUZZLES.map((p) => { const q = bbox(p.slots.map((s) => s.vertices)); return q.maxX - q.minX }))
    expect(DELIVERY.x - (card.x + card.w)).toBeGreaterThan(widest)
  })
})
