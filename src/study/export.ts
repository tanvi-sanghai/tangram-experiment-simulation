import type { StudyState } from './flow'
import { FINAL_ITEMS, INTERVENTION_ITEMS, overallWorkload, WORKLOAD_ITEMS, workload100 } from './surveys'

/** Wrapper for an exported participant file, so imports can recognise it. */
export interface StudyExport {
  format: 'tangram-study-export'
  version: 1
  exportedAt: string
  study: StudyState
}

export function exportStudy(study: StudyState, now = new Date()): StudyExport {
  return { format: 'tangram-study-export', version: 1, exportedAt: now.toISOString(), study }
}

/** Read an exported file (or a bare saved study). Throws with a readable message when it isn't one. */
export function parseStudyFile(text: string): StudyState {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('Not a JSON file.')
  }
  const d = data as Partial<StudyExport> & Partial<StudyState>
  const study = d.format === 'tangram-study-export' ? d.study : (d as StudyState)
  if (!study || study.version !== 1 || !study.participantId || !Array.isArray(study.rounds) || !study.schedule) {
    throw new Error('Not a tangram study export.')
  }
  return study
}

// --- CSV --------------------------------------------------------------------

function cell(v: unknown): string {
  if (v === null || v === undefined) return ''
  const s = typeof v === 'number' ? String(Math.round(v * 1000) / 1000) : typeof v === 'string' ? v : JSON.stringify(v)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCsv(header: string[], rows: unknown[][]): string {
  return [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n'
}

const count = (events: { kind: string }[], kind: string) => events.filter((e) => e.kind === kind).length

/** One row per completed puzzle, with outcome, help received and questionnaire answers. */
export function roundsCsv(studies: StudyState[]): string {
  const workloadKeys = WORKLOAD_ITEMS.map((i) => i.key)
  const assistKeys = INTERVENTION_ITEMS.map((i) => i.key)
  const header = [
    'participant', 'round', 'session', 'condition', 'puzzle', 'result', 'solved', 'duration_s', 'correct_pieces',
    'attempts', 'interventions_due', 'hints', 'robot_fetches', 'arousal_flags', 'signal_losses', 'moves',
    ...workloadKeys, 'workload_mean_1_7', 'workload_0_100', ...assistKeys, 'model_decisions', 'model_fallbacks',
  ]
  const rows = studies.flatMap((s) =>
    s.rounds.map((r) => [
      s.participantId, r.roundIndex, r.session, r.condition, r.puzzleId, r.outcome.result,
      r.outcome.result === 'solved' ? 1 : 0, r.outcome.activeMs / 1000, r.outcome.correctPieces, r.attempts,
      count(r.events, 'intervention_due'), count(r.events, 'hint'), count(r.events, 'robot_start'),
      count(r.events, 'arousal_flag'), count(r.events, 'signal_lost'),
      count(r.events, 'move') + count(r.events, 'rotate') + count(r.events, 'flip'),
      ...workloadKeys.map((k) => r.survey?.[k]),
      r.survey ? overallWorkload(r.survey) : null,
      r.survey ? workload100(r.survey) : null,
      ...assistKeys.map((k) => r.survey?.[k]),
      count(r.events, 'coach_decision'), count(r.events, 'coach_fallback'),
    ]),
  )
  return toCsv(header, rows)
}

/** Every logged event; fields beyond the common ones go in a JSON column. */
export function eventsCsv(studies: StudyState[]): string {
  const header = ['participant', 'round', 'condition', 'puzzle', 't_ms', 'wall_ms', 'kind', 'data']
  const rows = studies.flatMap((s) =>
    s.rounds.flatMap((r) =>
      r.events.map(({ t, wall, kind, ...data }) => [
        s.participantId, r.roundIndex, r.condition, r.puzzleId, t, wall, kind,
        Object.keys(data).length ? data : '',
      ]),
    ),
  )
  return toCsv(header, rows)
}

/** One row per participant: background, setup and the final questionnaire. */
export function participantsCsv(studies: StudyState[]): string {
  const finalKeys = FINAL_ITEMS.map((i) => i.key)
  const header = [
    'participant', 'started_at', 'finished_at', 'round_ms', 'debug', 'coach', 'condition_order', 'seed', 'signal', 'age', 'gender',
    'gender_self_describe', 'expected_efficacy', 'practice_result', 'rounds_completed', ...finalKeys, 'comment',
  ]
  const rows = studies.map((s) => [
    s.participantId, s.startedAt, s.finishedAt, s.settings?.roundMs, s.settings?.debug, s.settings ? (s.settings.coach ?? 'rules') : null, s.schedule.conditionOrder.join('>'), s.schedule.seed, s.signal,
    s.profile?.age, s.profile?.gender, s.profile?.genderSelfDescribe, s.profile?.expectedEfficacy,
    s.practiceSkipped ? 'skipped' : s.practice?.result, s.rounds.length, ...finalKeys.map((k) => s.finalSurvey?.answers[k]), s.finalSurvey?.comment,
  ])
  return toCsv(header, rows)
}

/** Save text as a file in the browser. */
export function download(filename: string, content: string | Uint8Array<ArrayBuffer>, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
