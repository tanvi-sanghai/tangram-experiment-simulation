import type { Condition } from '../assist/schedule'

/**
 * Condition order and puzzle assignment, based on the control app's
 * src/study-design.js. Its condition names map to ours: control → none,
 * constant → scheduled, adaptive → adaptive. The lab cycled participants
 * through the six orders by number; here each participant gets one at random.
 */

export const CONDITION_ORDERS: Condition[][] = [
  ['none', 'scheduled', 'adaptive'],
  ['none', 'adaptive', 'scheduled'],
  ['scheduled', 'none', 'adaptive'],
  ['scheduled', 'adaptive', 'none'],
  ['adaptive', 'none', 'scheduled'],
  ['adaptive', 'scheduled', 'none'],
]

export const SESSIONS = 3
export const ROUNDS_PER_SESSION = 3
export const TOTAL_ROUNDS = SESSIONS * ROUNDS_PER_SESSION

/** The trailing number of a participant ID ("P07" → 7); 1 when there is none. */
export function participantNumber(participantId: string): number {
  const m = participantId.trim().match(/(\d+)$/)
  return m ? Math.max(1, Number(m[1])) : 1
}

/**
 * Deterministic random numbers from a string seed. The lab app hashed the seed
 * with SHA-256; this uses FNV-1a (synchronous in the browser) feeding the same
 * generator, so schedules are reproducible here but differ from the lab's.
 */
export function seededRandom(seed: string): () => number {
  let h = 0x811c9dc5
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  let state = h
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let v = state
    v = Math.imul(v ^ (v >>> 15), v | 1)
    v ^= v + Math.imul(v ^ (v >>> 7), v | 61)
    return ((v ^ (v >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * A random order of the three conditions for one participant, each of the six
 * orders equally likely. Seeded, so the same participant always gets the same order.
 */
export function conditionOrderFor(seed: string): Condition[] {
  const random = seededRandom(`${seed}:condition-order`)
  return [...CONDITION_ORDERS[Math.floor(random() * CONDITION_ORDERS.length)]]
}

export function shuffled<T>(values: T[], seed: string): T[] {
  const result = [...values]
  const random = seededRandom(seed)
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

export interface ScheduledRound {
  /** 1–9. */
  roundIndex: number
  /** 1–3. */
  session: number
  condition: Condition
  puzzleId: string
}

export interface StudySchedule {
  seed: string
  conditionOrder: Condition[]
  rounds: ScheduledRound[]
}

/** Nine puzzles in random order, three per session; one condition per session, in a random order. */
export function buildSchedule(puzzleIds: string[], participantId: string, seed = `tangram-web:${participantId}`): StudySchedule {
  if (puzzleIds.length < TOTAL_ROUNDS) throw new Error(`Need ${TOTAL_ROUNDS} puzzles, got ${puzzleIds.length}`)
  const conditionOrder = conditionOrderFor(seed)
  const rounds = shuffled(puzzleIds, seed)
    .slice(0, TOTAL_ROUNDS)
    .map((puzzleId, i) => {
      const session = Math.floor(i / ROUNDS_PER_SESSION) + 1
      return { roundIndex: i + 1, session, condition: conditionOrder[session - 1], puzzleId }
    })
  return { seed, conditionOrder, rounds }
}

/** A new participant code for a web participant, e.g. "W4821". */
export function newParticipantId(random = Math.random): string {
  return `W${1000 + Math.floor(random() * 9000)}`
}
