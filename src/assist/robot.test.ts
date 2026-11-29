import { describe, expect, it } from 'vitest'
import { DELIVERY_SPOTS, initialPieces } from '../game/layout'
import { dist } from '../geometry/vec'
import { ARM, armPose, fetchFrame, reachable } from './robot'
import { scheduledTimes } from './schedule'

describe('scheduled assistance', () => {
  it('offers help every 30 s, nine times in a five-minute round', () => {
    expect(scheduledTimes(300_000)).toEqual([30, 60, 90, 120, 150, 180, 210, 240, 270].map((s) => s * 1000))
  })
})

describe('robot arm', () => {
  const targets = [...initialPieces().map((p) => p.pos), ...DELIVERY_SPOTS, ARM.rest]

  it.each(targets.map((p) => [p.x, p.y, p]))('reaches (%s, %s) exactly with fixed link lengths', (_x, _y, p) => {
    expect(reachable(p)).toBe(true)
    const { elbow, hand } = armPose(p)
    expect(dist(hand, p)).toBeLessThan(1e-6)
    expect(dist(ARM.base, elbow)).toBeCloseTo(ARM.upper)
    expect(dist(elbow, hand)).toBeCloseTo(ARM.fore)
  })

  it('reaches, carries, releases and returns to rest', () => {
    const from = initialPieces()[0].pos
    const to = DELIVERY_SPOTS[0]
    expect(fetchFrame(0, from, to)).toMatchObject({ hand: ARM.rest, carried: null })
    expect(fetchFrame(0.4, from, to)).toMatchObject({ hand: from, closed: true, carried: from })
    expect(fetchFrame(0.83, from, to)).toMatchObject({ hand: to, closed: true })
    expect(fetchFrame(0.9, from, to).carried).toBeNull()
    expect(dist(fetchFrame(0.9999, from, to).hand, ARM.rest)).toBeLessThan(1e-3)
  })
})
