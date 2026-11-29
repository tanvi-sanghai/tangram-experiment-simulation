import type { Condition } from '../assist/schedule'

/**
 * Results reported in the final paper ("When to Intervene: Comparing Constant
 * and Physiology-Triggered Robotic Assistance", AAMAS 2027), from
 * paper/aamas2027/main.tex in the control app: n = 24, 72 attempts per
 * condition. Values are mean (SD) of participant-condition means.
 */

export interface MeanSd {
  mean: number
  sd: number | null
}

const m = (mean: number, sd: number): MeanSd => ({ mean, sd })

export const PAPER = {
  source: 'Final paper (AAMAS 2027 submission), n = 24',
  participants: 24,
  performance: {
    none: { completed: 11, attempts: 72, pieces: m(3.43, 1.4), durationS: m(292.4, 22.5) },
    scheduled: { completed: 43, attempts: 72, pieces: m(5.68, 1.05), durationS: m(248.2, 53.3) },
    adaptive: { completed: 36, attempts: 72, pieces: m(5.43, 1.13), durationS: m(265.4, 29.1) },
  } satisfies Record<Condition, unknown>,
  workload: {
    none: {
      mentalDemand: m(5.71, 0.94), physicalDemand: m(3.65, 1.68), temporalDemand: m(3.92, 1.38),
      performance: m(2.93, 1.39), effort: m(5.44, 0.69), frustration: m(4.69, 1.32), workload100: m(62.46, 11.26),
    },
    scheduled: {
      mentalDemand: m(4.82, 0.98), physicalDemand: m(3.28, 1.37), temporalDemand: m(3.63, 1.25),
      performance: m(4.54, 1.47), effort: m(4.71, 0.95), frustration: m(3.93, 1.23), workload100: m(49.5, 12.93),
    },
    adaptive: {
      mentalDemand: m(4.63, 1.46), physicalDemand: m(3.06, 1.6), temporalDemand: m(3.56, 1.45),
      performance: m(4.94, 1.23), effort: m(4.78, 1.19), frustration: m(3.51, 1.06), workload100: m(46.06, 15.28),
    },
  } satisfies Record<Condition, Record<string, MeanSd>>,
  assistance: {
    scheduled: { helpfulness: m(4.58, 1.26), timingEffectiveness: m(4.68, 1.48), clarityAndDistraction: m(4.01, 1.39), stressReduction: m(4.42, 1.35) },
    adaptive: { helpfulness: m(4.83, 1.35), timingEffectiveness: m(5.24, 1.4), clarityAndDistraction: m(4.1, 1.39), stressReduction: m(4.82, 1.46) },
  },
  /** End-of-study ratings came from 15 final surveys. */
  final: {
    respondents: 15,
    overallHelpfulness: m(4.93, 1.62),
    overallEfficacy: m(4.87, 1.81),
    trust: m(4.6, 1.76),
    automationBias: m(4.93, 1.67),
  },
}
