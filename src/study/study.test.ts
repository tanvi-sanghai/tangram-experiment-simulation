import { describe, expect, it } from 'vitest'
import type { RoundOutcome } from '../game/useTangram'
import { STUDY_PUZZLES } from '../puzzles/study'
import { buildSchedule, CONDITION_ORDERS, conditionOrderFor, participantNumber, shuffled } from './design'
import { participantsCsv } from './export'
import { initialStudy, loadStudy, saveStudy, studyProgress, studyReducer, type StudyAction, type StudyState } from './flow'
import { missingAnswers, overallWorkload, profileProblems, roundSurveyItems, WORKLOAD_ITEMS, type Profile } from './surveys'

const IDS = STUDY_PUZZLES.map((p) => p.id)

describe('study design', () => {
  it('reads the participant number from the ID', () => {
    expect(participantNumber('P07')).toBe(7)
    expect(participantNumber('W4821')).toBe(4821)
    expect(participantNumber('anonymous')).toBe(1)
  })

  it('gives each participant a random condition order, all six about equally often', () => {
    const counts = new Map<string, number>()
    for (let i = 1000; i < 10000; i++) {
      const order = buildSchedule(IDS, `W${i}`).conditionOrder
      expect(new Set(order)).toEqual(new Set(['none', 'scheduled', 'adaptive']))
      counts.set(order.join('>'), (counts.get(order.join('>')) ?? 0) + 1)
    }
    expect(counts.size).toBe(CONDITION_ORDERS.length)
    // 9000 participants: 1500 per order expected.
    for (const n of counts.values()) expect(n).toBeGreaterThan(1300)
    for (const n of counts.values()) expect(n).toBeLessThan(1700)
    // No assistance comes first only about a third of the time.
    const noneFirst = [...counts].filter(([k]) => k.startsWith('none')).reduce((a, [, n]) => a + n, 0)
    expect(noneFirst / 9000).toBeCloseTo(1 / 3, 1)
  })

  it('keeps the same order for the same participant', () => {
    expect(buildSchedule(IDS, 'W4821').conditionOrder).toEqual(buildSchedule(IDS, 'W4821').conditionOrder)
    expect(conditionOrderFor('seed-a')).toEqual(conditionOrderFor('seed-a'))
  })

  it('assigns all nine puzzles once, three per session, one condition per session', () => {
    const s = buildSchedule(IDS, 'P04')
    expect(s.rounds).toHaveLength(9)
    expect(new Set(s.rounds.map((r) => r.puzzleId)).size).toBe(9)
    for (const session of [1, 2, 3]) {
      const inSession = s.rounds.filter((r) => r.session === session)
      expect(inSession).toHaveLength(3)
      expect(new Set(inSession.map((r) => r.condition))).toEqual(new Set([s.conditionOrder[session - 1]]))
    }
  })

  it('shuffles reproducibly per seed and differently across seeds', () => {
    expect(shuffled(IDS, 'a')).toEqual(shuffled(IDS, 'a'))
    expect(shuffled(IDS, 'a')).not.toEqual(shuffled(IDS, 'b'))
  })
})

describe('surveys', () => {
  it('asks intervention questions only after assisted puzzles', () => {
    expect(roundSurveyItems('none')).toHaveLength(6)
    expect(roundSurveyItems('scheduled')).toHaveLength(10)
    expect(roundSurveyItems('adaptive')).toHaveLength(10)
  })

  it('reports unanswered and out-of-range items', () => {
    expect(missingAnswers(WORKLOAD_ITEMS, { mentalDemand: 3, physicalDemand: 9 })).toEqual([
      'Physical Demand', 'Temporal Demand', 'Performance', 'Effort', 'Frustration',
    ])
  })

  it('validates the background questions', () => {
    expect(profileProblems({ age: 17, gender: 'woman', expectedEfficacy: 4 })).toEqual(['Age must be a whole number from 18 to 120.'])
    expect(profileProblems({ age: 30, gender: 'self-describe', genderSelfDescribe: ' ', expectedEfficacy: 4 })).toEqual([
      'Enter the self-described gender.',
    ])
    expect(profileProblems({ age: 30, gender: 'man', expectedEfficacy: 5 })).toEqual([])
  })

  it('computes overall workload with performance reversed', () => {
    // Paper: higher performance ratings mean greater success, so 7 counts as 1.
    const s = { mentalDemand: 6, physicalDemand: 4, temporalDemand: 4, performance: 7, effort: 5, frustration: 4 }
    expect(overallWorkload(s)).toBeCloseTo((6 + 4 + 4 + 1 + 5 + 4) / 6)
  })
})

const outcome: RoundOutcome = { result: 'solved', activeMs: 120_000, correctPieces: 7 }
const profile: Profile = {
  age: 25, gender: 'prefer-not-to-say', genderSelfDescribe: '', consented: true, instructionsAcknowledged: false, expectedEfficacy: 4,
}
const answers = (n: number) => Object.fromEntries(roundSurveyItems('scheduled').map((i) => [i.key, n]))

describe('study flow', () => {
  it('lets the participant skip the practice puzzle, and records it', () => {
    let s: StudyState = initialStudy('P03', IDS)
    for (const a of [
      { type: 'consent' },
      { type: 'profile', profile },
      { type: 'instructions' },
      { type: 'sensor', signal: 'behaviour' },
    ] as StudyAction[]) s = studyReducer(s, a)
    expect(s.step.kind).toBe('practice')
    s = studyReducer(s, { type: 'practice-skipped' })
    expect(s.step).toEqual({ kind: 'session-intro', session: 1 })
    expect(s.practiceSkipped).toBe(true)
    expect(s.practice).toBeUndefined()
    const [header, row] = participantsCsv([s]).trim().split('\r\n').map((l) => l.split(','))
    expect(row[header.indexOf('practice_result')]).toBe('skipped')
    // Only from the practice step.
    expect(studyReducer(s, { type: 'practice-skipped' })).toBe(s)
  })

  it('walks consent → practice → 3 sessions × 3 puzzles with surveys and breaks → final', () => {
    let s: StudyState = initialStudy('P02', IDS, new Date('2026-12-01T10:00:00Z'))
    const kinds: string[] = []
    const go = (a: StudyAction) => {
      s = studyReducer(s, a, new Date('2026-12-01T11:00:00Z'))
      kinds.push(s.step.kind + ('roundIndex' in s.step ? s.step.roundIndex : 'session' in s.step ? s.step.session : ''))
    }
    go({ type: 'consent' })
    go({ type: 'profile', profile })
    go({ type: 'instructions' })
    go({ type: 'sensor', signal: 'behaviour' })
    go({ type: 'practice-done', outcome })
    for (let session = 1; session <= 3; session++) {
      go({ type: 'session-start' })
      for (let k = 0; k < 3; k++) {
        go({ type: 'round-start' })
        go({ type: 'round-done', outcome, events: [] })
        go({ type: 'round-survey', answers: answers(4) })
      }
    }
    go({ type: 'final-survey', answers: { trust: 5 }, comment: '  thanks  ' })

    expect(kinds).toEqual([
      'profile', 'instructions', 'sensor', 'practice', 'session-intro1',
      'round1', 'round1', 'round-survey1', 'round2', 'round2', 'round-survey2', 'round3', 'round3', 'round-survey3', 'session-intro2',
      'round4', 'round4', 'round-survey4', 'round5', 'round5', 'round-survey5', 'round6', 'round6', 'round-survey6', 'session-intro3',
      'round7', 'round7', 'round-survey7', 'round8', 'round8', 'round-survey8', 'round9', 'round9', 'round-survey9', 'final-survey',
      'done',
    ])
    expect(s.rounds).toHaveLength(9)
    expect(s.rounds.every((r) => r.survey && r.attempts === 1)).toBe(true)
    expect(s.rounds.map((r) => r.condition)).toEqual(
      [0, 1, 2].flatMap((i) => Array(3).fill(s.schedule.conditionOrder[i])),
    )
    expect(s.profile?.instructionsAcknowledged).toBe(true)
    expect(s.finalSurvey?.comment).toBe('thanks')
    expect(s.finishedAt).toBe('2026-12-01T11:00:00.000Z')
    expect(studyProgress(s)).toBe(1)
  })

  it('counts a restarted round', () => {
    let s = initialStudy('P01', IDS)
    s = { ...s, step: { kind: 'round', roundIndex: 4 } }
    s = studyReducer(s, { type: 'round-start' })
    s = studyReducer(s, { type: 'round-start' }) // page reloaded mid-round
    s = studyReducer(s, { type: 'round-done', outcome, events: [] })
    expect(s.rounds[0]).toMatchObject({ roundIndex: 4, attempts: 2 })
  })

  it('ignores actions that do not fit the current step', () => {
    const s = initialStudy('P01', IDS)
    expect(studyReducer(s, { type: 'round-done', outcome, events: [] })).toBe(s)
  })

  it('saves and restores progress', () => {
    const store = new Map<string, string>()
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    }
    const s = studyReducer(initialStudy('P03', IDS), { type: 'consent' })
    saveStudy(s, storage)
    expect(loadStudy(storage)).toEqual(s)
  })
})
