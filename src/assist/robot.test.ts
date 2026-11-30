import { describe, expect, it } from 'vitest'
import { BUILD_AREA, DELIVERY, DELIVERY_SPOTS, initialPieces } from '../game/layout'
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
    const { joints, hand } = armPose(p)
    expect(dist(hand, p)).toBeLessThan(1e-4)
    expect(joints[0]).toEqual(ARM.base)
    joints.slice(1).forEach((j, i) => expect(dist(joints[i], j)).toBeCloseTo(ARM.links[i], 6))
  })

  it('rests folded inside its station, clear of the build area', () => {
    const { joints } = armPose(ARM.rest)
    const inside = (p: { x: number; y: number }, r: { x: number; y: number; width: number; height: number }) =>
      p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height
    // Every point along every link: inside the station, never over the target's area.
    for (let i = 0; i < 3; i++) {
      const [a, b] = [joints[i], joints[i + 1]]
      for (let t = 0; t <= 1; t += 0.02) {
        const p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
        expect(inside(p, DELIVERY)).toBe(true)
        expect(inside(p, BUILD_AREA)).toBe(false)
      }
    }
  })

  it('moves smoothly: nearby targets give nearby poses', () => {
    // A fetch animated at 100 frames, each pose starting from the one before, as on screen.
    for (const from of initialPieces().map((p) => p.pos)) {
      let prev = armPose(ARM.rest).joints
      for (let t = 0.01; t < 1; t += 0.01) {
        const f = fetchFrame(t, from, DELIVERY_SPOTS[0])
        const next = armPose(f.hand, prev, f.fold).joints
        next.forEach((j, i) => expect(dist(j, prev[i])).toBeLessThan(2)) // fast at mid-reach, but no flips (those jump 5+)
        prev = next
      }
      // And it ends folded up again: the last step into the resting shape is tiny (no visible snap).
      const fold = armPose(ARM.rest).joints
      prev.forEach((j, i) => expect(dist(j, fold[i])).toBeLessThan(0.25))
    }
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
