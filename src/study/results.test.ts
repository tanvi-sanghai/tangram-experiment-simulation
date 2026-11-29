import { describe, expect, it } from 'vitest'
import type { RoundOutcome } from '../game/useTangram'
import { STUDY_PUZZLES } from '../puzzles/study'
import { eventsCsv, exportStudy, parseStudyFile, participantsCsv, roundsCsv, toCsv } from './export'
import { initialStudy, studyReducer, type StudyState } from './flow'
import { PAPER } from './paperResults'
import { aggregate, meanSd, participantByCondition } from './results'
import { roundSurveyItems, workload100 } from './surveys'

/** A finished participant: solved puzzles in assisted sessions, timed out without help. */
function finishedStudy(participantId: string, rating: number): StudyState {
  let s = initialStudy(participantId, STUDY_PUZZLES.map((p) => p.id), new Date('2026-12-01T10:00:00Z'))
  const go = (a: Parameters<typeof studyReducer>[1]) => (s = studyReducer(s, a, new Date('2026-12-01T11:00:00Z')))
  go({ type: 'consent' })
  go({ type: 'profile', profile: { age: 22, gender: 'woman', genderSelfDescribe: '', consented: true, instructionsAcknowledged: false, expectedEfficacy: 4 } })
  go({ type: 'instructions' })
  go({ type: 'sensor', signal: 'behaviour' })
  go({ type: 'practice-done', outcome: { result: 'timeout', activeMs: 300_000, correctPieces: 2 } })
  for (let session = 0; session < 3; session++) {
    go({ type: 'session-start' })
    for (let k = 0; k < 3; k++) {
      go({ type: 'round-start' })
      const step = s.step as { roundIndex: number }
      const condition = s.schedule.rounds[step.roundIndex - 1].condition
      const outcome: RoundOutcome =
        condition === 'none'
          ? { result: 'timeout', activeMs: 300_000, correctPieces: 3 }
          : { result: 'solved', activeMs: 200_000, correctPieces: 7 }
      go({
        type: 'round-done',
        outcome,
        events: [
          { t: 0, wall: 1, kind: 'round_start' },
          { t: 30_000, wall: 2, kind: 'hint', text: 'Place the "red", triangle' },
        ],
      })
      go({ type: 'round-survey', answers: Object.fromEntries(roundSurveyItems(condition).map((i) => [i.key, rating])) })
    }
  }
  go({ type: 'final-survey', answers: { overallHelpfulness: rating, overallEfficacy: rating, trust: rating, automationBias: rating }, comment: 'ok' })
  return s
}

describe('meanSd', () => {
  it('uses the sample SD and needs two values for it', () => {
    expect(meanSd([2, 4, 4, 4, 5, 5, 7, 9])!.sd).toBeCloseTo(2.138, 3)
    expect(meanSd([3])).toEqual({ mean: 3, sd: null })
    expect(meanSd([])).toBeNull()
  })
})

describe('aggregate', () => {
  it('summarises one participant per condition', () => {
    const a = aggregate([finishedStudy('P01', 4)])
    expect(a.byCondition.none).toMatchObject({ participants: 1, attempts: 3, completed: 0 })
    expect(a.byCondition.scheduled).toMatchObject({ attempts: 3, completed: 3 })
    expect(a.byCondition.none.durationS).toEqual({ mean: 300, sd: null })
    expect(a.byCondition.adaptive.pieces).toEqual({ mean: 7, sd: null })
    // All items 4 → burden B = (4+4+4+(8−4)+4+4)/6 = 4 → (4−1)·100/6 = 50.
    expect(a.byCondition.none.workload.workload100.mean).toBeCloseTo(50)
    expect(a.byCondition.none.assistance).toEqual({})
    expect(a.byCondition.adaptive.assistance.helpfulness.mean).toBe(4)
    expect(a.final.trust).toEqual({ mean: 4, sd: null })
    expect(a.finalRespondents).toBe(1)
  })

  it('takes the SD across participant means, as the paper does', () => {
    const a = aggregate([finishedStudy('P01', 3), finishedStudy('P02', 5)])
    expect(a.byCondition.scheduled.workload.mentalDemand.mean).toBe(4)
    expect(a.byCondition.scheduled.workload.mentalDemand.sd).toBeCloseTo(Math.SQRT2)
    expect(a.byCondition.none).toMatchObject({ participants: 2, attempts: 6, completed: 0 })
  })

  it('computes the 0–100 workload like the paper', () => {
    expect(workload100({ mentalDemand: 7, physicalDemand: 7, temporalDemand: 7, performance: 1, effort: 7, frustration: 7 })).toBe(100)
    expect(workload100({ mentalDemand: 1, physicalDemand: 1, temporalDemand: 1, performance: 7, effort: 1, frustration: 1 })).toBe(0)
  })

  it('splits a participant by condition', () => {
    const p = participantByCondition(finishedStudy('P03', 6))
    expect(p.none.completed).toBe(0)
    expect(p.adaptive.completed).toBe(3)
  })

  it('has the paper reference for every condition', () => {
    expect(PAPER.performance.scheduled.completed / PAPER.performance.scheduled.attempts).toBeCloseTo(0.597, 3)
  })
})

describe('export', () => {
  const study = finishedStudy('P04', 5)

  it('escapes CSV cells', () => {
    expect(toCsv(['a', 'b'], [['x,y', 'say "hi"'], [1.23456, null]])).toBe('a,b\r\n"x,y","say ""hi"""\r\n1.235,\r\n')
  })

  it('writes one row per puzzle with consistent columns', () => {
    const lines = roundsCsv([study]).trim().split('\r\n')
    expect(lines).toHaveLength(10)
    const header = lines[0].split(',')
    expect(header).toContain('workload_0_100')
    expect(lines[1].split(',')).toHaveLength(header.length)
  })

  it('writes every event, with extra fields as JSON', () => {
    const csv = eventsCsv([study])
    expect(csv.trim().split('\r\n')).toHaveLength(1 + 9 * 2)
    expect(csv).toContain('"{""text"":""Place the \\""red\\"", triangle""}"')
  })

  it('writes one row per participant', () => {
    const lines = participantsCsv([study, finishedStudy('P05', 2)]).trim().split('\r\n')
    expect(lines).toHaveLength(3)
    expect(lines[1]).toMatch(/^P04,/)
  })

  it('round-trips through an export file and rejects other files', () => {
    expect(parseStudyFile(JSON.stringify(exportStudy(study)))).toEqual(study)
    expect(parseStudyFile(JSON.stringify(study))).toEqual(study)
    expect(() => parseStudyFile('{"hello":1}')).toThrow(/Not a tangram study export/)
    expect(() => parseStudyFile('nope')).toThrow(/Not a JSON file/)
  })
})
