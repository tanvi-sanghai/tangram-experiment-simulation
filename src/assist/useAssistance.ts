import { bestVariant } from '../puzzles/variants'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { PieceId } from '../geometry/pieces'
import { dist, type Point } from '../geometry/vec'
import { DELIVERY_SPOTS, inTray } from '../game/layout'
import type { Game } from '../game/useTangram'
import type { Puzzle } from '../puzzles/puzzles'
import { askModel, buildCoachRequest, resolveChoice, type CoachDecision, type CoachMode, type CoachRequest } from './coachModel'
import { analyseBoard, deliveryNote, describePiece, planIntervention, type Hint, type Intervention } from './hints'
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
  /** For scheduled help: which mark (ms of active time) this is. */
  mark?: number
}

/** An AI coach question sent ahead of a scheduled mark, so the answer is ready on time. */
interface Ahead {
  mark: number
  request: CoachRequest
  askedAt: number
  decision?: CoachDecision
  error?: string
}

interface Fetch {
  piece: PieceId
  from: Point
  to: Point
  startedAt: number
}

/** How long to wait for the AI coach before the rules decide instead. */
export const MODEL_TIMEOUT_MS = 25000
/** With the AI coach, scheduled help is asked for this long before each mark. */
export const MODEL_LEAD_MS = 5000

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

/** The first free delivery spot (at the robot's feet first), or the least crowded one. */
function freeSpot(game: Game): Point {
  const clearance = (s: Point) => Math.min(...game.pieces.map((p) => dist(p.pos, s)))
  return DELIVERY_SPOTS.find((s) => clearance(s) >= 1.2) ?? DELIVERY_SPOTS.reduce((best, s) => (clearance(s) > clearance(best) ? s : best))
}

/**
 * Runs the assistance for one round: decides when help is due (by condition),
 * waits until the player has finished what they are doing, then either shows a
 * hint with a chime or has the robot bring a piece, whichever the board calls
 * for (see planIntervention). The round clock is paused while the robot moves.
 */
export function useAssistance(
  game: Game,
  puzzle: Puzzle,
  condition: Condition,
  roundMs: number,
  sensor?: Sensor,
  coach: CoachMode = 'rules',
) {
  const [hint, setHint] = useState<Hint | null>(null)
  const [hintCount, setHintCount] = useState(0)
  const [fetch, setFetch] = useState<Fetch | null>(null)
  const [frame, setFrame] = useState<FetchFrame | null>(null)
  const [due, setDue] = useState<Due | null>(null)
  /** The piece the robot last brought, until the player picks it up. */
  const [delivered, setDelivered] = useState<PieceId | null>(null)
  /** Waiting for the AI coach's answer. */
  const [asking, setAsking] = useState(false)
  /** What help was given this round, in words, for the AI coach. */
  const history = useRef<string[]>([])
  /** False once this round's assistance is gone, so a late model answer is ignored. */
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  /** How often each step has been offered this round, so repeats get more specific. */
  const offered = useRef(new Map<string, number>())
  const nextScheduled = useRef(0)
  const schedule = useRef(scheduledTimes(roundMs))

  const gameRef = useRef(game)
  gameRef.current = game

  /** Ask for help now (scheduled tick, or later an arousal flag). */
  const trigger = useCallback(
    (reason: string, mark?: number) => {
      const g = gameRef.current
      if (g.outcome) return
      const t = g.log('intervention_due', { trigger: reason })
      setDue((d) => d ?? { trigger: reason, detectedAt: t, mark })
    },
    [],
  )

  /** The AI coach's answer for the next scheduled mark, asked for early. */
  const ahead = useRef<Ahead | null>(null)
  /** Bumped when an early answer arrives, so delivery re-checks. */
  const [aheadVersion, setAheadVersion] = useState(0)

  // Scheduled condition: fire at each 30 s mark of active time. With the AI coach,
  // ask the model MODEL_LEAD_MS before the mark, so its answer is ready at the mark.
  useEffect(() => {
    if (condition !== 'scheduled' || game.outcome) return
    const times = schedule.current
    const mark = times[nextScheduled.current]
    if (mark === undefined) return
    if (coach === 'model' && game.activeMs >= mark - MODEL_LEAD_MS && ahead.current?.mark !== mark) {
      const request = buildCoachRequest(puzzle, game.pieces, {
        lastTouched: lastAction(game).piece,
        offered: offered.current,
        history: history.current,
      })
      if (request.rules) {
        const entry: Ahead = { mark, request, askedAt: game.log('coach_request', { trigger: 'scheduled', mark, options: request.options.length }) }
        ahead.current = entry
        askModel(request, MODEL_TIMEOUT_MS)
          .then((decision) => {
            entry.decision = decision
          })
          .catch((e: unknown) => {
            entry.error = e instanceof Error ? (e.name === 'AbortError' ? 'model timed out' : e.message) : String(e)
          })
          .finally(() => {
            if (alive.current) setAheadVersion((v) => v + 1)
          })
      }
    }
    if (game.activeMs >= mark) {
      nextScheduled.current++
      trigger('scheduled', mark)
    }
  }, [condition, game, game.activeMs, game.outcome, trigger, coach, puzzle])

  // Adaptive condition: check the signal once a second and fire on the flag.
  const [detector, setDetector] = useState<ArousalAssessment | BehaviourAssessment | null>(null)
  const triggerState = useRef(INITIAL_TRIGGER)
  const progress = useRef({ best: 0, at: 0 })

  // Behaviour signal: remember when the player last made progress.
  useEffect(() => {
    if (game.dragging || game.outcome) return
    const n = bestVariant(puzzle, game.pieces, game.target.offset).slotOf.size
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

  /** Carry out one intervention: show the hint, or start the robot. */
  const apply = useCallback((plan: Intervention, timing: { trigger: string; detectedAt: number; decidedBy: CoachMode }) => {
    const g = gameRef.current
    const bump = (key: string) => offered.current.set(key, (offered.current.get(key) ?? 0) + 1)
    bump(plan.step)
    if (plan.kind === 'hint') {
      if (plan.hint.key !== plan.step) bump(plan.hint.key)
      history.current.push(`Hint: “${plan.hint.text}”`)
      setHint(plan.hint)
      setHintCount((n) => n + 1)
      playHintChime()
      g.log('hint', {
        ...timing,
        step: plan.step,
        source: plan.hint.source,
        key: plan.hint.key,
        level: plan.hint.level,
        piece: plan.piece,
        text: plan.hint.text,
      })
    } else {
      const piece = g.pieces.find((p) => p.id === plan.piece)!
      const to = freeSpot(g)
      history.current.push(`The robot brought the ${describePiece(plan.piece)}.`)
      g.pause('assist')
      g.log('robot_start', { ...timing, step: plan.step, piece: plan.piece })
      setFetch({ piece: plan.piece, from: piece.pos, to, startedAt: performance.now() })
    }
  }, [])

  // Deliver once nothing is in the way (no drag, not paused, robot idle, no model
  // answer pending) and the player has finished their current action, or has kept
  // going for MAX_WAIT_MS.
  useEffect(() => {
    if (!due || game.outcome || game.dragging || game.pauseReason || fetch || asking) return
    const last = lastAction(game)
    const settled = game.activeMs - last.t >= SETTLE_MS
    if (!settled && game.activeMs - due.detectedAt < MAX_WAIT_MS) return
    // The AI coach was asked early for this mark and hasn't answered yet: wait for it.
    const early = coach === 'model' && due.mark !== undefined && ahead.current?.mark === due.mark ? ahead.current : null
    if (early && !early.decision && !early.error) return
    setDue(null)
    const timing = { trigger: due.trigger, detectedAt: due.detectedAt }

    /** The rules' choice on the board as it is now (also the fallback for the model). */
    const byRules = (why?: string) => {
      const g = gameRef.current
      const plan = planIntervention(puzzle, g.pieces, { lastTouched: lastAction(g).piece, offered: offered.current })
      if (why) g.log('coach_fallback', { ...timing, reason: why })
      if (!plan) g.log('intervention_skipped', { ...timing, reason: 'nothing to offer' })
      else apply(plan, { ...timing, decidedBy: 'rules' })
    }

    if (coach !== 'model') return byRules()

    /** Use the model's answer, unless the board has moved on since it was asked. */
    const applyDecision = (request: CoachRequest, decision: CoachDecision, askedAt: number) => {
      const g = gameRef.current
      if (g.outcome) return
      const plan = resolveChoice(request, decision.choice)
      if (!plan) return byRules(`unknown choice ${decision.choice}`)
      // The robot can only bring a piece still in the tray, and help about a piece that is
      // now in place would be out of date.
      const now = analyseBoard(puzzle, g.pieces)
      const piece = plan.piece ? g.pieces.find((p) => p.id === plan.piece) : undefined
      if (plan.kind === 'robot' && !inTray(piece!)) return byRules('board changed while waiting')
      if (plan.kind === 'hint' && plan.piece && now.placed.has(plan.piece)) return byRules('board changed while waiting')
      g.log('coach_decision', {
        ...timing,
        askedAt,
        choice: decision.choice,
        reason: decision.reason,
        model: decision.model,
        latencyMs: decision.latencyMs,
        sameAsRules: decision.choice === 'rules',
      })
      apply(plan, { ...timing, decidedBy: 'model' })
    }

    // Asked early for this mark: use that answer.
    if (early) {
      ahead.current = null
      if (early.error) return byRules(early.error)
      return applyDecision(early.request, early.decision!, early.askedAt)
    }

    const request = buildCoachRequest(puzzle, game.pieces, {
      lastTouched: last.piece,
      offered: offered.current,
      history: history.current,
    })
    if (!request.rules) return byRules()
    setAsking(true)
    const askedAt = game.log('coach_request', { ...timing, options: request.options.length })
    askModel(request, MODEL_TIMEOUT_MS)
      .then((decision) => {
        if (alive.current) applyDecision(request, decision, askedAt)
      })
      .catch((e: unknown) => {
        if (!alive.current || gameRef.current.outcome) return
        byRules(e instanceof Error ? (e.name === 'AbortError' ? 'model timed out' : e.message) : String(e))
      })
      .finally(() => {
        if (alive.current) setAsking(false)
      })
  }, [due, game, puzzle, fetch, asking, coach, apply, aheadVersion])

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
        history.current.push(`Shown: “${note}”`)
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
    /** Waiting for the AI coach to decide. */
    asking,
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
