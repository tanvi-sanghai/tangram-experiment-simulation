import { describe, expect, it } from 'vitest'
import type { RoundOutcome } from '../game/useTangram'
import { STUDY_PUZZLES } from '../puzzles/study'
import { initialStudy, studyReducer, type StudyState } from './flow'
import { parseStudyFile } from './export'
import { formsExport, labExportFiles, labExportZip, sessionExport, timelineCsv, watchJsonl } from './labExport'
import { roundSurveyItems } from './surveys'
import { crc32 } from './zip'

const T0 = Date.parse('2026-12-01T10:00:00Z')

/** A finished study with help, moves and heart-rate readings in every round. */
function finishedStudy(): StudyState {
  let s = initialStudy('W1234', STUDY_PUZZLES.map((p) => p.id), new Date(T0), { roundMs: 300_000, debug: false, coach: 'model' })
  const go = (a: Parameters<typeof studyReducer>[1]) => (s = studyReducer(s, a, new Date(T0 + 3_600_000)))
  go({ type: 'consent' })
  go({ type: 'profile', profile: { age: 22, gender: 'woman', genderSelfDescribe: '', consented: true, instructionsAcknowledged: true, expectedEfficacy: 4 } })
  go({ type: 'instructions' })
  go({ type: 'sensor', signal: 'bluetooth' })
  go({ type: 'practice-skipped' })
  for (let session = 0; session < 3; session++) {
    go({ type: 'session-start' })
    for (let k = 0; k < 3; k++) {
      go({ type: 'round-start' })
      const i = (s.step as { roundIndex: number }).roundIndex
      const outcome: RoundOutcome = { result: i % 2 ? 'solved' : 'timeout', activeMs: 120_000 + i, correctPieces: 7 }
      const at = T0 + i * 400_000
      go({
        type: 'round-done',
        outcome,
        events: [
          { t: 0, wall: at, kind: 'round_start' },
          { t: 5_000, wall: at + 5_000, kind: 'move', piece: 'L1', x: 1, y: 2 },
          { t: 30_000, wall: at + 30_000, kind: 'hint', text: 'The orange triangle belongs in the upper-left.', source: 'preset', key: 'preset:2', decidedBy: 'model', trigger: 'scheduled', piece: 'L2' },
          { t: 60_000, wall: at + 60_000, kind: 'robot_start', piece: 'M', decidedBy: 'model', trigger: 'scheduled' },
          { t: 61_000, wall: at + 61_000, kind: 'pause', reason: 'assist' },
          { t: 61_000, wall: at + 64_000, kind: 'resume', reason: 'assist' },
          { t: 120_000, wall: at + 123_000, kind: 'round_end', result: outcome.result },
        ],
        heartRate: [
          { receivedAt: new Date(at + 1000).toISOString(), bpm: 72, rrMs: [833], contactDetected: true },
          { receivedAt: new Date(at + 2000).toISOString(), bpm: 74, rrMs: [811], contactDetected: true },
        ],
      })
      go({ type: 'round-survey', answers: Object.fromEntries(roundSurveyItems(s.rounds[s.rounds.length - 1].condition).map((it) => [it.key, 5])) })
    }
  }
  go({ type: 'final-survey', answers: { overallHelpfulness: 6, overallEfficacy: 6, trust: 5, automationBias: 4 }, comment: 'fun' })
  return s
}

describe('data download (the lab app’s export files)', () => {
  const s = finishedStudy()

  it('has the lab’s session export: schedule, rounds with help given, surveys, heart-rate summary', () => {
    const e = sessionExport(s)
    expect(e).toMatchObject({ sessionId: 'tangram-W1234', status: 'completed', roundsCompleted: 9, plannedRounds: 9, practice: { skipped: true } })
    expect(e.conditionOrder).toHaveLength(3)
    expect(e.schedule[0]).toMatchObject({ roundIndex: 1, sittingNumber: 1 })
    expect(e.rounds[0].interventions).toEqual([
      expect.objectContaining({ type: 'hint', offsetSeconds: 30, text: 'The orange triangle belongs in the upper-left.', decidedBy: 'model', hintKey: 'preset:2' }),
      expect.objectContaining({ type: 'robot', offsetSeconds: 60, text: 'Robot brings the pink medium', decidedBy: 'model' }),
    ])
    expect(e.rounds[0].pausedDurationSeconds).toBe(3)
    expect(e.rounds[0].survey).not.toBeNull()
    expect(e.finalSurvey?.comment).toBe('fun')
    expect(e.heartRate).toEqual({ signal: 'bluetooth', readingsSaved: 18, rawFile: 'tangram-W1234.watch.jsonl' })
  })

  it('has the questionnaires on their own, as the lab’s forms export', () => {
    const f = formsExport(s)
    expect(f.preStudyForms?.age).toBe(22)
    expect(f.roundForms).toHaveLength(9)
    expect(f.roundForms.every((r) => r.formStatus === 'submitted')).toBe(true)
    expect(f.finalStudyForm.formStatus).toBe('submitted')
  })

  it('has the timeline CSV with the lab’s columns, and every heart-rate reading', () => {
    const lines = timelineCsv(s).trim().split('\r\n')
    expect(lines[0]).toBe('timestamp,sessionId,type,source,summary,payload')
    expect(lines.some((l) => l.includes(',hint,assistant,Hint: The orange triangle'))).toBe(true)
    expect(lines.some((l) => l.includes(',move,participant,Moved the blue large.'))).toBe(true)
    const watch = watchJsonl(s).split('\n').map((l) => JSON.parse(l))
    expect(watch).toHaveLength(18)
    expect(watch[0]).toMatchObject({ bpm: 72, rrMs: [833], sessionId: 'tangram-W1234', roundIndex: 1 })
  })

  it('zips all five files into one valid download', () => {
    const names = labExportFiles(s).map((f) => f.name)
    expect(names).toEqual(['tangram-W1234.json', 'tangram-W1234-forms.json', 'tangram-W1234.csv', 'tangram-W1234.watch.jsonl', 'tangram-W1234.study.json'])
    // Read the archive back the way unzip does: end record → central directory → local files.
    const zip = labExportZip(s)
    const v = new DataView(zip.buffer)
    const end = zip.length - 22
    expect(v.getUint32(end, true)).toBe(0x06054b50)
    const count = v.getUint16(end + 10, true)
    let at = v.getUint32(end + 16, true)
    const files = new Map<string, string>()
    for (let i = 0; i < count; i++) {
      expect(v.getUint32(at, true)).toBe(0x02014b50)
      const crc = v.getUint32(at + 16, true)
      const size = v.getUint32(at + 20, true)
      const nameLen = v.getUint16(at + 28, true)
      const local = v.getUint32(at + 42, true)
      const name = new TextDecoder().decode(zip.subarray(at + 46, at + 46 + nameLen))
      expect(v.getUint32(local, true)).toBe(0x04034b50)
      const dataAt = local + 30 + v.getUint16(local + 26, true)
      const data = zip.subarray(dataAt, dataAt + size)
      expect(crc32(data)).toBe(crc)
      files.set(name, new TextDecoder().decode(data))
      at += 46 + nameLen
    }
    expect([...files.keys()]).toEqual(names.map((n) => `tangram-W1234/${n}`))
    // The complete record inside can be read back by the results page.
    expect(parseStudyFile(files.get('tangram-W1234/tangram-W1234.study.json')!).participantId).toBe('W1234')
  })

  it('computes CRC-32 like the standard', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926)
  })
})
