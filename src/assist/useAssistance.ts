import { useCallback, useEffect, useRef, useState } from 'react'
import { correctlyPlaced } from '../geometry/completion'
import type { PieceId } from '../geometry/pieces'
import { dist, type Point } from '../geometry/vec'
import { DELIVERY_SPOTS } from '../game/layout'
import type { Game } from '../game/useTangram'
import type { Puzzle } from '../puzzles/puzzles'
import { deliveryNote, planIntervention, type Hint } from './hints'
import { FETCH_MS, fetchFrame, type FetchFrame } from './robot'
import { scheduledTimes, type Condition } from './schedule'
import { playHintChime } from './sound'
import { assessArousal, type ArousalAssessment } from '../sensing/arousal'
import { assessBehaviour, type BehaviourAssessment } from '../sensing/behaviour'
import { nowSeconds } from '../sensing/sources'
import { adaptiveStep, INITIAL_TRIGGER } from '../sensing/trigger'
import type { Sensor } from '../sensing/useSensor'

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

/** Help waits until the player has paused for this long after their last move… */
export const SETTLE_MS = 1500
/** …but no longer than this after it became due. */
export const MAX_WAIT_MS = 8000

const ACTIONS = new Set(['move', 'rotate', 'flip'])

/** The piece the player last moved, turned or flipped, and when. */
function lastAction(game: Game): { piece: PieceId | null; t: number } {
  for (let i = game.events.length - 1; i >= 0; i--) {
    const e = game.events[i]
    if (ACTIONS.has(e.kind)) return { piece: (e.piece as PieceId) ?? null, t: e.t }
  }
  return { piece: null, t: -Infinity }
}

/** The delivery spot furthest from every piece already on the board. */
function freeSpot(game: Game): Point {
  const clearance = (s: Point) => Math.min(...game.pieces.map((p) => dist(p.pos, s)))
  return DELIVERY_SPOTS.reduce((best, s) => (clearance(s) > clearance(best) + 0.2 ? s : best))
}

/**
 * Runs the assistance for one round: decides when help is due (by condition),
 * waits until the player has finished what they are doing, then either shows a
 * hint with a chime or has the robot bring a piece, whichever the board calls
 * for (see planIntervention). The round clock is paused while the robot moves.
 */
export function useAssistance(game: Game, puzzle: Puzzle, condition: Condition, roundMs: number, sensor?: Sensor) {
  const [hint, setHint] = useState<Hint | null>(null)
  const [hintCount, setHintCount] = useState(0)
  const [fetch, setFetch] = useState<Fetch | null>(null)
  const [frame, setFrame] = useState<FetchFrame | null>(null)
  const [due, setDue] = useState<Due | null>(null)
  /** The piece the robot last brought, until the player picks it up. */
  const [delivered, setDelivered] = useState<PieceId | null>(null)
  /** How often each step has been offered this round, so repeats get more specific. */
  const offered = useRef(new Map<string, number>())
  const nextScheduled = useRef(0)
  const schedule = useRef(scheduledTimes(roundMs))

  const gameRef = useRef(game)
  gameRef.current = game

  /** Ask for help now (scheduled tick, or later an arousal flag). */
  const trigger = useCallback(
    (reason: string) => {
      const g = gameRef.current
      if (g.outcome) return
      const t = g.log('intervention_due', { trigger: reason })
      setDue((d) => d ?? { trigger: reason, detectedAt: t })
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

  // Adaptive condition: check the signal once a second and fire on the flag.
  const [detector, setDetector] = useState<ArousalAssessment | BehaviourAssessment | null>(null)
  const triggerState = useRef(INITIAL_TRIGGER)
  const progress = useRef({ best: 0, at: 0 })

  // Behaviour signal: remember when the player last made progress.
  useEffect(() => {
    if (game.dragging || game.outcome) return
    const n = correctlyPlaced(puzzle.slots, game.pieces).size
    if (n > progress.current.best) progress.current = { best: n, at: gameRef.current.activeMs }
  }, [game.pieces, game.dragging, game.outcome, puzzle])

  // Read the sensor through a ref: it is a new object every render, and the
  // 1 s loop must not restart with each 250 ms clock tick.
  const sensorRef = useRef(sensor)
  sensorRef.current = sensor
  const hasSensor = sensor !== undefined

  useEffect(() => {
    if (condition !== 'adaptive' || !hasSensor) return
    const timer = setInterval(() => {
      const g = gameRef.current
      const sensor = sensorRef.current!
      if (g.outcome || g.pauseReason === 'user' || g.pauseReason === 'assist') return
      let flagged: boolean
      let details: Record<string, unknown>
      if (sensor.kind === 'behaviour') {
        const actions = g.events.filter((e) => ['move', 'rotate', 'flip'].includes(e.kind)).map((e) => e.t)
        const b = assessBehaviour(g.activeMs, progress.current.at, actions)
        setDetector(b)
        flagged = b.stuck
        details = { signal: 'behaviour', reason: b.reason, sinceProgressMs: b.sinceProgressMs }
      } else {
        const a = assessArousal(sensor.samples.current, nowSeconds())
        setDetector(a)
        // Signal loss: stop the round rather than fall back to another policy.
        if (a.status === 'signal_unreliable') {
          if (!g.pauseReason) {
            g.pause('signal')
            g.log('signal_lost', { samples: a.currentSamples, poorContactPct: a.poorContactPct })
          }
          return
        }
        if (g.pauseReason === 'signal') {
          g.resume('signal')
          g.log('signal_restored')
        }
        flagged = a.possible
        details = { signal: sensor.kind, deltaBpm: a.deltaBpm, currentBpm: a.currentMedianBpm, referenceBpm: a.referenceMedianBpm }
      }
      const wasFlagged = triggerState.current.flagged
      const step = adaptiveStep(triggerState.current, flagged, g.activeMs)
      triggerState.current = step.state
      if (flagged && !wasFlagged) g.log('arousal_flag', details)
      if (step.fire) trigger('adaptive')
    }, 1000)
    return () => clearInterval(timer)
  }, [condition, hasSensor, trigger])

  // Deliver once nothing is in the way (no drag, not paused, robot idle) and the
  // player has finished their current action, or has kept going for MAX_WAIT_MS.
  useEffect(() => {
    if (!due || game.outcome || game.dragging || game.pauseReason || fetch) return
    const last = lastAction(game)
    const settled = game.activeMs - last.t >= SETTLE_MS
    if (!settled && game.activeMs - due.detectedAt < MAX_WAIT_MS) return
    setDue(null)
    const plan = planIntervention(puzzle, game.pieces, { lastTouched: last.piece, offered: offered.current })
    const timing = { trigger: due.trigger, detectedAt: due.detectedAt }
    if (!plan) {
      game.log('intervention_skipped', { ...timing, reason: 'nothing to offer' })
      return
    }
    const bump = (key: string) => offered.current.set(key, (offered.current.get(key) ?? 0) + 1)
    bump(plan.step)
    if (plan.kind === 'hint') {
      if (plan.hint.key !== plan.step) bump(plan.hint.key)
      setHint(plan.hint)
      setHintCount((n) => n + 1)
      playHintChime()
      game.log('hint', {
        ...timing,
        step: plan.step,
        source: plan.hint.source,
        key: plan.hint.key,
        level: plan.hint.level,
        piece: plan.piece,
        text: plan.hint.text,
      })
    } else {
      const piece = game.pieces.find((p) => p.id === plan.piece)!
      const to = freeSpot(game)
      game.pause('assist')
      game.log('robot_start', { ...timing, step: plan.step, piece: plan.piece })
      setFetch({ piece: plan.piece, from: piece.pos, to, startedAt: performance.now() })
    }
  }, [due, game, puzzle, fetch])

  // The delivered piece stops glowing once the player picks it up.
  useEffect(() => {
    if (delivered && game.dragging === delivered) setDelivered(null)
  }, [delivered, game.dragging])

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
        // Say what the delivery is for, so the piece doesn't just appear.
        const note = deliveryNote(fetch.piece)
        g.log('robot_done', { piece: fetch.piece, text: note })
        setHint({ text: note, source: 'robot', key: `robot:${fetch.piece}`, level: 0 })
        setHintCount((n) => n + 1)
        playHintChime()
        setDelivered(fetch.piece)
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
    /** The piece the robot brought, until the player picks it up. */
    delivered,
    /** The piece the robot is bringing, if any. */
    fetching: fetch?.piece ?? null,
    trigger,
    /** Latest adaptive-detector reading (adaptive condition only). */
    detector,
  }
}

export type Assistance = ReturnType<typeof useAssistance>
