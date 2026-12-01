import type { CoachMode } from '../assist/coachModel'
import type { SavedReading } from '../sensing/useSensor'
import type { Condition } from '../assist/schedule'
import type { GameEvent } from '../game/events'
import type { RoundOutcome } from '../game/useTangram'
import type { SignalKind } from '../sensing/sources'
import { buildSchedule, ROUNDS_PER_SESSION, TOTAL_ROUNDS, type StudySchedule } from './design'
import type { Profile, Scale } from './surveys'

/**
 * The study as a sequence of steps, mirroring the lab procedure: consent,
 * background, instructions, sensor setup, a practice puzzle, then three
 * sessions of three puzzles (one condition each) with a questionnaire after
 * every puzzle and a break between sessions, then the final questionnaire.
 */
export type Step =
  | { kind: 'consent' }
  | { kind: 'profile' }
  | { kind: 'instructions' }
  | { kind: 'sensor' }
  | { kind: 'practice' }
  /** Start of a session; for sessions 2 and 3 this is also the break. */
  | { kind: 'session-intro'; session: number }
  | { kind: 'round'; roundIndex: number }
  | { kind: 'round-survey'; roundIndex: number }
  | { kind: 'final-survey' }
  | { kind: 'done' }

export interface RoundRecord {
  roundIndex: number
  session: number
  condition: Condition
  puzzleId: string
  outcome: RoundOutcome
  events: GameEvent[]
  /** How many times the round was started (more than 1 if the page was reloaded mid-round). */
  attempts: number
  survey?: Scale
  /** Heart-rate readings during the round (none without a sensor). */
  heartRate?: SavedReading[]
}

export interface StudyState {
  version: 1
  participantId: string
  schedule: StudySchedule
  step: Step
  profile?: Profile
  signal?: SignalKind
  practice?: RoundOutcome
  /** The participant skipped the practice puzzle. */
  practiceSkipped?: boolean
  rounds: RoundRecord[]
  /** Attempts per round index, counting restarts after a reload. */
  attempts: Record<number, number>
  finalSurvey?: { answers: Scale; comment: string }
  startedAt: string
  finishedAt?: string
  /** Round length and debug mode in force when the study started (non-standard values mark test runs). */
  /** coach: who picked the help (absent in older files means the rules). */
  settings?: { roundMs: number; debug: boolean; coach?: CoachMode }
}

export type StudyAction =
  | { type: 'consent' }
  | { type: 'profile'; profile: Profile }
  | { type: 'instructions' }
  | { type: 'sensor'; signal: SignalKind }
  | { type: 'practice-done'; outcome: RoundOutcome }
  | { type: 'practice-skipped' }
  | { type: 'session-start' }
  | { type: 'round-start' }
  | { type: 'round-done'; outcome: RoundOutcome; events: GameEvent[]; heartRate?: SavedReading[] }
  | { type: 'round-survey'; answers: Scale }
  | { type: 'final-survey'; answers: Scale; comment: string }

export function initialStudy(
  participantId: string,
  puzzleIds: string[],
  now = new Date(),
  settings?: StudyState['settings'],
): StudyState {
  return {
    settings,
    version: 1,
    participantId,
    schedule: buildSchedule(puzzleIds, participantId),
    step: { kind: 'consent' },
    rounds: [],
    attempts: {},
    startedAt: now.toISOString(),
  }
}

export const scheduledRound = (s: StudyState, roundIndex: number) => s.schedule.rounds[roundIndex - 1]

export function studyReducer(s: StudyState, a: StudyAction, now = new Date()): StudyState {
  const step = s.step
  switch (a.type) {
    case 'consent':
      return step.kind === 'consent' ? { ...s, step: { kind: 'profile' } } : s
    case 'profile':
      return step.kind === 'profile' ? { ...s, profile: a.profile, step: { kind: 'instructions' } } : s
    case 'instructions':
      return step.kind === 'instructions'
        ? { ...s, profile: s.profile && { ...s.profile, instructionsAcknowledged: true }, step: { kind: 'sensor' } }
        : s
    case 'sensor':
      return step.kind === 'sensor' ? { ...s, signal: a.signal, step: { kind: 'practice' } } : s
    case 'practice-done':
      return step.kind === 'practice' ? { ...s, practice: a.outcome, step: { kind: 'session-intro', session: 1 } } : s
    case 'practice-skipped':
      return step.kind === 'practice' ? { ...s, practiceSkipped: true, step: { kind: 'session-intro', session: 1 } } : s
    case 'session-start': {
      if (step.kind !== 'session-intro') return s
      const roundIndex = (step.session - 1) * ROUNDS_PER_SESSION + 1
      return { ...s, step: { kind: 'round', roundIndex } }
    }
    case 'round-start': {
      // Counts every start of the round, including restarts after a reload.
      if (step.kind !== 'round') return s
      return { ...s, attempts: { ...s.attempts, [step.roundIndex]: (s.attempts[step.roundIndex] ?? 0) + 1 } }
    }
    case 'round-done': {
      if (step.kind !== 'round') return s
      const r = scheduledRound(s, step.roundIndex)
      const record: RoundRecord = {
        ...r,
        outcome: a.outcome,
        events: a.events,
        attempts: s.attempts[step.roundIndex] ?? 1,
        ...(a.heartRate?.length ? { heartRate: a.heartRate } : {}),
      }
      return { ...s, rounds: [...s.rounds, record], step: { kind: 'round-survey', roundIndex: step.roundIndex } }
    }
    case 'round-survey': {
      if (step.kind !== 'round-survey') return s
      const rounds = s.rounds.map((r) => (r.roundIndex === step.roundIndex ? { ...r, survey: a.answers } : r))
      const next = step.roundIndex + 1
      let nextStep: Step
      if (step.roundIndex === TOTAL_ROUNDS) nextStep = { kind: 'final-survey' }
      else if (step.roundIndex % ROUNDS_PER_SESSION === 0)
        nextStep = { kind: 'session-intro', session: step.roundIndex / ROUNDS_PER_SESSION + 1 }
      else nextStep = { kind: 'round', roundIndex: next }
      return { ...s, rounds, step: nextStep }
    }
    case 'final-survey':
      return step.kind === 'final-survey'
        ? { ...s, finalSurvey: { answers: a.answers, comment: a.comment.trim().slice(0, 4000) }, step: { kind: 'done' }, finishedAt: now.toISOString() }
        : s
  }
}

/** Progress through the whole study, 0–1, for a progress bar. */
export function studyProgress(s: StudyState): number {
  const order: Step['kind'][] = ['consent', 'profile', 'instructions', 'sensor', 'practice']
  const pre = order.indexOf(s.step.kind)
  if (pre >= 0) return pre / (order.length + TOTAL_ROUNDS * 2 + 1)
  const done = s.rounds.length * 2 - (s.step.kind === 'round-survey' ? 1 : 0)
  if (s.step.kind === 'done') return 1
  return (order.length + done) / (order.length + TOTAL_ROUNDS * 2 + 1)
}

// --- Saving progress in this browser ---------------------------------------

const STORAGE_KEY = 'tangram-study-v1'

export function loadStudy(storage: Pick<Storage, 'getItem'> = localStorage): StudyState | null {
  try {
    const raw = storage.getItem(STORAGE_KEY)
    if (!raw) return null
    const s = JSON.parse(raw) as StudyState
    return s.version === 1 ? s : null
  } catch {
    return null
  }
}

export function saveStudy(s: StudyState, storage: Pick<Storage, 'setItem'> = localStorage) {
  storage.setItem(STORAGE_KEY, JSON.stringify(s))
}

export function clearStudy(storage: Pick<Storage, 'removeItem'> = localStorage) {
  storage.removeItem(STORAGE_KEY)
}
