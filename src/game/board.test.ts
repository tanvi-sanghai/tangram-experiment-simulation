import { describe, expect, it } from 'vitest'
import { bbox } from '../geometry/polygon'
import { PUZZLES } from '../puzzles/puzzles'
import { BUILD_AREA, DELIVERY, TRAY, targetPlacement } from './layout'

describe('target on the board', () => {
  it.each(PUZZLES)('draws $id in the middle at piece scale, clear of the tray and the delivery spot', (puzzle) => {
    const { polygons, offset } = targetPlacement(puzzle)
    const solution = bbox(puzzle.slots.map((s) => s.vertices))
    const drawn = bbox(polygons)
    // Same size as the solution (scale 1), only moved.
    expect(drawn.maxX - drawn.minX).toBeCloseTo(solution.maxX - solution.minX, 9)
    expect(drawn.maxY - drawn.minY).toBeCloseTo(solution.maxY - solution.minY, 9)
    expect(drawn.minX - solution.minX).toBeCloseTo(offset.x, 9)
    // Inside the build area, so it never overlaps the tray or the robot's delivery spot.
    expect(drawn.minX).toBeGreaterThanOrEqual(BUILD_AREA.x)
    expect(drawn.maxX).toBeLessThanOrEqual(DELIVERY.x)
    expect(drawn.minY).toBeGreaterThanOrEqual(BUILD_AREA.y)
    expect(drawn.maxY).toBeLessThanOrEqual(TRAY.y)
    // Roughly centred.
    const cx = (drawn.minX + drawn.maxX) / 2
    expect(Math.abs(cx - (BUILD_AREA.x + BUILD_AREA.width / 2))).toBeLessThanOrEqual(0.25)
  })
})
