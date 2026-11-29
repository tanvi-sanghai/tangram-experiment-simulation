import { useCallback, useEffect, useRef, useState } from 'react'
import type { PieceId } from '../geometry/pieces'
import { dist, type Point } from '../geometry/vec'
import { DELIVERY_SPOTS } from '../game/layout'
import type { Game } from '../game/useTangram'
import type { Puzzle } from '../puzzles/puzzles'
import { planIntervention, type Hint } from './hints'
import { FETCH_MS, fetchFrame, type FetchFrame } from './robot'
import { scheduledTimes, type Condition } from './schedule'
import { playHintChime } from './sound'

interface Due {
  /** Why help is being offered now, e.g. "scheduled". */
  trigger: string
  /** Round time when the trigger fired; delivery may wait for a drag to finish. */
  detectedAt: number
}

interface Fetch {
  piece: PieceId
  from: Point
  to: Point
  startedAt: number
}

/** The delivery spot furthest from every piece already on the board. */
function freeSpot(game: Game): Point {
  const clearance = (s: Point) => Math.min(...game.pieces.map((p) => dist(p.pos, s)))
  return DELIVERY_SPOTS.reduce((best, s) => (clearance(s) > clearance(best) + 0.2 ? s : best))
}

/**
 * Runs the assistance for one round: decides when help is due (by condition),
 * waits for any drag in progress to end, then shows a hint with a chime and/or
 * has the robot bring a piece. The round clock is paused while the robot moves.
 */
export function useAssistance(game: Game, puzzle: Puzzle, condition: Condition, roundMs: number) {
  const [hint, setHint] = useState<Hint | null>(null)
  const [hintCount, setHintCount] = useState(0)
  const [fetch, setFetch] = useState<Fetch | null>(null)
  const [frame, setFrame] = useState<FetchFrame | null>(null)
  const [due, setDue] = useState<Due | null>(null)
  const usedHints = useRef(new Set<string>())
  const nextScheduled = useRef(0)
  const schedule = useRef(scheduledTimes(roundMs))

  const gameRef = useRef(game)
  gameRef.current = game

  /** Ask for help now (scheduled tick, or later an arousal flag). */
  const trigger = useCallback(
    (reason: string) => {
      const g = gameRef.current
      if (g.outcome) return
      setDue((d) => d ?? { trigger: reason, detectedAt: g.activeMs })
      g.log('intervention_due', { trigger: reason })
    },
    [],
  )

  // Scheduled condition: fire at each 30 s mark of active time.
  useEffect(() => {
    if (condition !== 'scheduled' || game.outcome) return
    const times = schedule.current
    if (nextScheduled.current < times.length && game.activeMs >= times[nextScheduled.current]) {
      nextScheduled.current++
      trigger('scheduled')
    }
  }, [condition, game.activeMs, game.outcome, trigger])

  // Deliver once nothing is in the way: no drag in progress, not paused, robot idle.
  useEffect(() => {
    if (!due || game.outcome || game.dragging || game.pauseReason || fetch) return
    setDue(null)
    const plan = planIntervention(puzzle, game.pieces, usedHints.current)
    const timing = { trigger: due.trigger, detectedAt: due.detectedAt }
    if (plan.hint) {
      if (plan.hint.source === 'library') usedHints.current.add(plan.hint.key)
      setHint(plan.hint)
      setHintCount((n) => n + 1)
      playHintChime()
      game.log('hint', { ...timing, key: plan.hint.key, source: plan.hint.source, text: plan.hint.text })
    }
    if (plan.fetch) {
      const piece = game.pieces.find((p) => p.id === plan.fetch)!
      const to = freeSpot(game)
      game.pause('assist')
      game.log('robot_start', { ...timing, piece: plan.fetch })
      setFetch({ piece: plan.fetch, from: piece.pos, to, startedAt: performance.now() })
    }
    if (!plan.hint && !plan.fetch) game.log('intervention_skipped', { ...timing, reason: 'nothing to offer' })
  }, [due, game, puzzle, fetch])

  // Animate a fetch, then put the piece down and restart the clock.
  useEffect(() => {
    if (!fetch) return
    let raf = 0
    const step = () => {
      const t = (performance.now() - fetch.startedAt) / FETCH_MS
      if (t >= 1) {
        const g = gameRef.current
        g.placePiece(fetch.piece, fetch.to)
        g.resume('assist')
        g.log('robot_done', { piece: fetch.piece })
        setFrame(null)
        setFetch(null)
        return
      }
      setFrame(fetchFrame(t, fetch.from, fetch.to))
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [fetch])

  return {
    enabled: condition !== 'none',
    hint,
    /** Increments with every hint, so the banner can replay its arrival animation. */
    hintCount,
    robot: frame,
    carrying: frame?.carried && fetch ? { id: fetch.piece, pos: frame.carried } : null,
    busy: fetch !== null,
    trigger,
  }
}

export type Assistance = ReturnType<typeof useAssistance>
