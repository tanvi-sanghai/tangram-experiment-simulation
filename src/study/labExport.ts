import type { GameEvent } from '../game/events'
import { PIECE_BY_ID, type PieceId } from '../geometry/pieces'
import { exportStudy, toCsv } from './export'
import type { RoundRecord, StudyState } from './flow'
import { makeZip, type ZipEntry } from './zip'

/**
 * The participant's data in the same shape as the lab control app's exports
 * (`data/export/<session>…`), so analysis scripts written for the lab study can
 * read it:
 *  - `<session>.json`: the session: profile, condition order, seed, schedule,
 *    every round (duration, help given, outcome, questionnaire), final survey;
 *  - `<session>-forms.json`: the questionnaires only;
 *  - `<session>.csv`: the timeline of every event;
 *  - `<session>.watch.jsonl`: every heart-rate reading, one per line.
 * Plus `<session>.study.json`, the complete record this site keeps, which the
 * results page (#/results) can read back.
 */

const sec = (ms: number) => Math.round(ms) / 1000
const describe = (id: unknown) => {
  const p = PIECE_BY_ID[id as PieceId]
  return p ? `${p.colorName} ${p.type}` : String(id ?? '')
}

export function sessionId(s: StudyState): string {
  return `tangram-${s.participantId}`
}

/** What the assistant did in a round, as the lab export lists interventions. */
function interventions(r: RoundRecord) {
  return r.events
    .filter((e) => e.kind === 'hint' || e.kind === 'robot_start')
    .map((e) => ({
      type: e.kind === 'hint' ? 'hint' : 'robot',
      at: new Date(e.wall).toISOString(),
      offsetSeconds: sec(e.t),
      text: e.kind === 'hint' ? (e.text as string) : `Robot brings the ${describe(e.piece)}`,
      piece: e.piece ?? null,
      trigger: e.trigger ?? null,
      decidedBy: e.decidedBy ?? null,
      source: e.source ?? null,
      hintKey: e.key ?? null,
    }))
}

function pausedSeconds(events: GameEvent[]): number {
  let total = 0
  let since: number | null = null
  for (const e of events) {
    if (e.kind === 'pause' && since === null) since = e.wall
    if (e.kind === 'resume' && since !== null) {
      total += e.wall - since
      since = null
    }
  }
  return sec(total)
}

export function sessionExport(s: StudyState, now = new Date()) {
  const rounds = s.rounds.map((r) => ({
    index: r.roundIndex,
    sittingNumber: r.session,
    condition: r.condition,
    puzzleSetId: r.puzzleId,
    startedAt: r.events[0] ? new Date(r.events[0].wall).toISOString() : null,
    durationSeconds: sec(r.outcome.activeMs),
    pausedDurationSeconds: pausedSeconds(r.events),
    solved: r.outcome.result === 'solved',
    outcome: r.outcome.result === 'solved' ? 'solved' : 'not_solved',
    correctPieces: r.outcome.correctPieces,
    attempts: r.attempts,
    interventions: interventions(r),
    survey: r.survey ?? null,
    heartRateReadings: r.heartRate?.length ?? 0,
  }))
  const readings = s.rounds.reduce((n, r) => n + (r.heartRate?.length ?? 0), 0)
  return {
    sessionId: sessionId(s),
    participantId: s.participantId,
    status: s.finishedAt ? 'completed' : 'in_progress',
    startedAt: s.startedAt,
    completedAt: s.finishedAt ?? null,
    exportedAt: now.toISOString(),
    settings: s.settings ?? null,
    signal: s.signal ?? null,
    participantProfile: s.profile ?? null,
    conditionOrder: s.schedule.conditionOrder,
    randomizationSeed: s.schedule.seed,
    schedule: s.schedule.rounds.map((r) => ({
      roundIndex: r.roundIndex,
      sittingNumber: r.session,
      condition: r.condition,
      puzzleSetId: r.puzzleId,
    })),
    practice: s.practiceSkipped ? { skipped: true } : (s.practice ?? null),
    plannedRounds: s.schedule.rounds.length,
    roundsCompleted: rounds.length,
    totalDurationSeconds: Math.round(rounds.reduce((t, r) => t + r.durationSeconds, 0) * 1000) / 1000,
    rounds,
    finalSurvey: s.finalSurvey ?? null,
    heartRate: { signal: s.signal ?? null, readingsSaved: readings, rawFile: `${sessionId(s)}.watch.jsonl` },
  }
}

export function formsExport(s: StudyState, now = new Date()) {
  return {
    sessionId: sessionId(s),
    participantId: s.participantId,
    status: s.finishedAt ? 'completed' : 'in_progress',
    exportedAt: now.toISOString(),
    preStudyForms: s.profile ?? null,
    roundForms: s.schedule.rounds.map((sched) => {
      const r = s.rounds.find((x) => x.roundIndex === sched.roundIndex)
      return {
        roundIndex: sched.roundIndex,
        sittingNumber: sched.session,
        condition: sched.condition,
        puzzleSetId: sched.puzzleId,
        formStatus: r?.survey ? 'submitted' : 'missing',
        solved: r ? r.outcome.result === 'solved' : null,
        outcome: r ? (r.outcome.result === 'solved' ? 'solved' : 'not_solved') : 'not_recorded',
        responses: r?.survey ?? null,
      }
    }),
    finalStudyForm: { formStatus: s.finalSurvey ? 'submitted' : 'missing', responses: s.finalSurvey ?? null },
  }
}

/** Who caused an event, as the lab timeline's "source" column. */
function sourceOf(kind: string, e: GameEvent): string {
  if (['move', 'rotate', 'flip'].includes(kind)) return 'participant'
  if ((kind === 'pause' || kind === 'resume') && e.reason === 'user') return 'participant'
  if (['hint', 'robot_start', 'robot_done', 'coach_request', 'coach_decision', 'coach_fallback', 'intervention_skipped'].includes(kind)) {
    return 'assistant'
  }
  return 'system'
}

function summaryOf(r: RoundRecord, e: GameEvent): string {
  switch (e.kind) {
    case 'round_start':
      return `Round ${r.roundIndex} started (${r.condition}, puzzle ${r.puzzleId}).`
    case 'round_end':
      return `Round ${r.roundIndex} ended: ${e.result}.`
    case 'move':
      return `Moved the ${describe(e.piece)}.`
    case 'rotate':
      return `Rotated the ${describe(e.piece)}.`
    case 'flip':
      return `Flipped the ${describe(e.piece)}.`
    case 'hint':
      return `Hint: ${e.text}`
    case 'robot_start':
      return `Robot fetching the ${describe(e.piece)}.`
    case 'robot_done':
      return `Robot delivered the ${describe(e.piece)}.`
    case 'intervention_due':
      return `Help due (${e.trigger}).`
    case 'coach_request':
      return 'Asked the AI coach.'
    case 'coach_decision':
      return `AI coach chose ${e.choice}: ${e.reason}`
    case 'coach_fallback':
      return `Rules decided instead of the AI coach: ${e.reason}`
    case 'arousal_flag':
      return 'Adaptive trigger: arousal flag raised.'
    case 'signal_lost':
      return 'Heart-rate signal lost; round paused.'
    case 'signal_restored':
      return 'Heart-rate signal restored.'
    case 'pause':
      return `Paused (${e.reason}).`
    case 'resume':
      return `Resumed (${e.reason}).`
    default:
      return e.kind
  }
}

export function timelineCsv(s: StudyState): string {
  const id = sessionId(s)
  const rows: unknown[][] = [[s.startedAt, id, 'study.started', 'system', `Study started for ${s.participantId}.`, { conditionOrder: s.schedule.conditionOrder, seed: s.schedule.seed }]]
  for (const r of s.rounds) {
    for (const e of r.events) {
      const { t, wall, kind, ...rest } = e
      rows.push([new Date(wall).toISOString(), id, kind, sourceOf(kind, e), summaryOf(r, e), { roundIndex: r.roundIndex, condition: r.condition, puzzle: r.puzzleId, roundTimeSeconds: sec(t), ...rest }])
    }
    if (r.survey) rows.push(['', id, 'round.survey', 'participant', `Questionnaire after round ${r.roundIndex}.`, { roundIndex: r.roundIndex, responses: r.survey }])
  }
  if (s.finalSurvey) rows.push([s.finishedAt ?? '', id, 'study.final_survey', 'participant', 'End-of-study questionnaire.', s.finalSurvey])
  if (s.finishedAt) rows.push([s.finishedAt, id, 'study.completed', 'system', 'Study completed.', {}])
  return toCsv(['timestamp', 'sessionId', 'type', 'source', 'summary', 'payload'], rows)
}

export function watchJsonl(s: StudyState): string {
  return s.rounds
    .flatMap((r) => (r.heartRate ?? []).map((h) => JSON.stringify({ ...h, sessionId: sessionId(s), roundIndex: r.roundIndex, condition: r.condition })))
    .join('\n')
}

/** All the files, as the lab app exported them, plus this site's complete record. */
export function labExportFiles(s: StudyState, now = new Date()): ZipEntry[] {
  const id = sessionId(s)
  return [
    { name: `${id}.json`, text: JSON.stringify(sessionExport(s, now), null, 2) },
    { name: `${id}-forms.json`, text: JSON.stringify(formsExport(s, now), null, 2) },
    { name: `${id}.csv`, text: timelineCsv(s) },
    { name: `${id}.watch.jsonl`, text: watchJsonl(s) },
    { name: `${id}.study.json`, text: JSON.stringify(exportStudy(s, now), null, 2) },
  ]
}

/** One zip with everything, for the download button at the end of the study. */
export function labExportZip(s: StudyState, now = new Date()): Uint8Array {
  return makeZip(
    labExportFiles(s, now).map((f) => ({ ...f, name: `${sessionId(s)}/${f.name}` })),
    now,
  )
}
