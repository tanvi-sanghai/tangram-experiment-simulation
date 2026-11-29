import type { Condition } from '../assist/schedule'
import type { StudyState } from './flow'
import type { MeanSd } from './paperResults'
import { FINAL_ITEMS, INTERVENTION_ITEMS, WORKLOAD_ITEMS, workload100 } from './surveys'

export const CONDITIONS: Condition[] = ['none', 'scheduled', 'adaptive']

/** Mean and sample SD (null with fewer than two values). */
export function meanSd(values: number[]): MeanSd | null {
  if (values.length === 0) return null
  const mean = values.reduce((a, b) => a + b, 0) / values.length
  if (values.length < 2) return { mean, sd: null }
  const variance = values.reduce((a, v) => a + (v - mean) ** 2, 0) / (values.length - 1)
  return { mean, sd: Math.sqrt(variance) }
}

const average = (values: number[]) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : null)

/** One participant's averages for one condition (their three puzzles). */
export interface ParticipantCondition {
  attempts: number
  completed: number
  pieces: number | null
  durationS: number | null
  /** Workload item means, plus 'workload100'. */
  workload: Record<string, number>
  /** Assistance item means (assisted conditions only). */
  assistance: Record<string, number>
}

export function participantByCondition(s: StudyState): Record<Condition, ParticipantCondition> {
  const out = {} as Record<Condition, ParticipantCondition>
  for (const c of CONDITIONS) {
    const rounds = s.rounds.filter((r) => r.condition === c)
    const surveyed = rounds.filter((r) => r.survey)
    const itemMean = (key: string, from = surveyed) => average(from.map((r) => r.survey![key]).filter((v) => v !== undefined))
    const workload: Record<string, number> = {}
    for (const { key } of WORKLOAD_ITEMS) {
      const v = itemMean(key)
      if (v !== null) workload[key] = v
    }
    const w = average(surveyed.map((r) => workload100(r.survey!)))
    if (w !== null) workload.workload100 = w
    const assistance: Record<string, number> = {}
    if (c !== 'none') {
      for (const { key } of INTERVENTION_ITEMS) {
        const v = itemMean(key)
        if (v !== null) assistance[key] = v
      }
    }
    out[c] = {
      attempts: rounds.length,
      completed: rounds.filter((r) => r.outcome.result === 'solved').length,
      pieces: average(rounds.map((r) => r.outcome.correctPieces)),
      durationS: average(rounds.map((r) => r.outcome.activeMs / 1000)),
      workload,
      assistance,
    }
  }
  return out
}

export interface ConditionAggregate {
  participants: number
  attempts: number
  completed: number
  pieces: MeanSd | null
  durationS: MeanSd | null
  workload: Record<string, MeanSd>
  assistance: Record<string, MeanSd>
}

export interface Aggregate {
  participants: number
  byCondition: Record<Condition, ConditionAggregate>
  final: Record<string, MeanSd>
  finalRespondents: number
}

/**
 * Summarise one or more participants the way the paper does: average each
 * participant's three puzzles per condition, then take the mean and SD of those
 * averages across participants. Completion is a count over all attempts.
 */
export function aggregate(studies: StudyState[]): Aggregate {
  const per = studies.map(participantByCondition)
  const byCondition = {} as Record<Condition, ConditionAggregate>
  for (const c of CONDITIONS) {
    const rows = per.map((p) => p[c]).filter((p) => p.attempts > 0)
    const collect = (pick: (p: ParticipantCondition) => number | null | undefined) =>
      rows.map(pick).filter((v): v is number => typeof v === 'number')
    const workload: Record<string, MeanSd> = {}
    for (const key of [...WORKLOAD_ITEMS.map((i) => i.key), 'workload100']) {
      const ms = meanSd(collect((p) => p.workload[key]))
      if (ms) workload[key] = ms
    }
    const assistance: Record<string, MeanSd> = {}
    for (const { key } of INTERVENTION_ITEMS) {
      const ms = meanSd(collect((p) => p.assistance[key]))
      if (ms) assistance[key] = ms
    }
    byCondition[c] = {
      participants: rows.length,
      attempts: rows.reduce((a, p) => a + p.attempts, 0),
      completed: rows.reduce((a, p) => a + p.completed, 0),
      pieces: meanSd(collect((p) => p.pieces)),
      durationS: meanSd(collect((p) => p.durationS)),
      workload,
      assistance,
    }
  }
  const finals = studies.map((s) => s.finalSurvey?.answers).filter((a): a is Record<string, number> => !!a)
  const final: Record<string, MeanSd> = {}
  for (const { key } of FINAL_ITEMS) {
    const ms = meanSd(finals.map((a) => a[key]).filter((v) => v !== undefined))
    if (ms) final[key] = ms
  }
  return { participants: studies.length, byCondition, final, finalRespondents: finals.length }
}
