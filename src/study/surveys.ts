import type { Condition } from '../assist/schedule'

/**
 * Questionnaires, ported from the control app (src/surveys.js for keys and
 * validation, public/subject.js and subject.html for the wording). Wording is
 * kept, with the robot described as on-screen.
 */

export interface ScaleItem {
  key: string
  prompt: string
  low: string
  high: string
}

/** NASA-TLX, seven-point, after every puzzle. */
export const WORKLOAD_ITEMS: ScaleItem[] = [
  { key: 'mentalDemand', prompt: 'Mental Demand: How much mental and perceptual activity was required to solve the tangram puzzle?', low: 'Very low', high: 'Very high' },
  { key: 'physicalDemand', prompt: 'Physical Demand: How much physical activity was required to complete the puzzle?', low: 'Very low', high: 'Very high' },
  { key: 'temporalDemand', prompt: 'Temporal Demand: How hurried or rushed was the pace of the task?', low: 'Very low', high: 'Very high' },
  { key: 'performance', prompt: 'Performance: How successful were you in accomplishing the task?', low: 'Failure', high: 'Perfect' },
  { key: 'effort', prompt: 'Effort: How much effort did you have to put in to achieve your level of performance?', low: 'Very low', high: 'Very high' },
  { key: 'frustration', prompt: 'Frustration: How insecure, discouraged, irritated, stressed, and annoyed were you?', low: 'Very low', high: 'Very high' },
]

/** After puzzles with assistance. */
export const INTERVENTION_ITEMS: ScaleItem[] = [
  { key: 'helpfulness', prompt: "Helpfulness: How helpful did you find the text hints and the robot arm's movements in solving the tangram puzzle?", low: 'Not helpful at all (I completely ignored or did not need the assistance)', high: 'Extremely helpful (I could not have progressed without the assistance)' },
  { key: 'timingEffectiveness', prompt: 'Timing Effectiveness: How appropriately timed were the interventions while you were working on the puzzle?', low: "Poorly timed (they interrupted my flow or arrived when I didn't need them)", high: 'Perfectly timed (they arrived exactly when I was stuck and needed them)' },
  { key: 'clarityAndDistraction', prompt: 'Clarity and Distraction: To what extent did the incoming hint indicators (the sounds and on-screen text) disrupt your focus?', low: 'Highly disruptive (they broke my concentration entirely)', high: 'Completely seamless (they felt natural and did not distract me at all)' },
  { key: 'stressReduction', prompt: 'Stress Reduction: When you found yourself stuck, how effective were the interventions at reducing your frustration?', low: 'Not effective at all (my frustration remained the same or increased)', high: 'Highly effective (they completely relieved my frustration)' },
]

/** After the ninth puzzle. */
export const FINAL_ITEMS: ScaleItem[] = [
  { key: 'overallHelpfulness', prompt: 'Overall, how helpful was the robot and its accompanying hints across the study?', low: 'Not helpful at all', high: 'Extremely helpful' },
  { key: 'overallEfficacy', prompt: 'Overall, how effective was the robot assistance at helping you make progress?', low: 'Not effective at all', high: 'Extremely effective' },
  { key: 'trust', prompt: 'How much did you trust the robot to provide useful and appropriate assistance?', low: 'Not at all', high: 'Completely' },
  { key: 'automationBias', prompt: "I tended to follow the robot's guidance even when I was uncertain it was correct.", low: 'Strongly disagree', high: 'Strongly agree' },
]

/** Before starting. */
export const EXPECTED_EFFICACY_ITEM: ScaleItem = {
  key: 'expectedEfficacy',
  prompt: 'Before starting, how effective do you expect the robot assistance to be?',
  low: 'Not effective at all',
  high: 'Extremely effective',
}

export const GENDERS = ['woman', 'man', 'non-binary', 'self-describe', 'prefer-not-to-say'] as const
export type Gender = (typeof GENDERS)[number]
export const GENDER_LABEL: Record<Gender, string> = {
  woman: 'Woman',
  man: 'Man',
  'non-binary': 'Non-binary',
  'self-describe': 'Prefer to self-describe',
  'prefer-not-to-say': 'Prefer not to say',
}

export const CONSENT_STATEMENT = 'I consent to participate in this study.'

export const INSTRUCTIONS = [
  'You will solve nine tangram puzzles in three short sessions of three puzzles each, after one practice puzzle.',
  'Each puzzle uses all seven tangram pieces. Build the target shape on top of the dark outline in the middle of the board; pieces drop into place when they are turned right and close. Drag pieces to move them; rotate with Q / E or a double-click, and flip with F.',
  'You have five minutes per puzzle. The round ends as soon as the shape is complete.',
  'The amount and timing of assistance will vary between sessions. You may see a written hint with a sound, and an on-screen robot arm may bring a piece to its delivery area. The robot only picks up pieces from the tray, so put pieces you are not using back in the tray.',
  'After every puzzle, answer a short questionnaire. There is a break after puzzles three and six.',
  'Work naturally. You can pause a puzzle, and you can stop the study at any time without penalty.',
]

export type Scale = Record<string, number>

export interface Profile {
  age: number
  gender: Gender
  genderSelfDescribe: string
  consented: true
  instructionsAcknowledged: boolean
  expectedEfficacy: number
}

export function isScaleValue(v: unknown): v is number {
  return Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 7
}

/** Problems with a set of scale answers, as messages (empty when complete). */
export function missingAnswers(items: ScaleItem[], answers: Partial<Scale>): string[] {
  return items.filter((i) => !isScaleValue(answers[i.key])).map((i) => i.prompt.split(':')[0])
}

export function profileProblems(p: Partial<Profile>): string[] {
  const problems: string[] = []
  if (!Number.isInteger(p.age) || p.age! < 18 || p.age! > 120) problems.push('Age must be a whole number from 18 to 120.')
  if (!p.gender || !GENDERS.includes(p.gender)) problems.push('Select a gender option.')
  if (p.gender === 'self-describe' && !p.genderSelfDescribe?.trim()) problems.push('Enter the self-described gender.')
  if (!isScaleValue(p.expectedEfficacy)) problems.push('Rate how effective you expect the robot assistance to be.')
  return problems
}

/** Which items follow a puzzle in this condition. */
export const roundSurveyItems = (condition: Condition): ScaleItem[] =>
  condition === 'none' ? WORKLOAD_ITEMS : [...WORKLOAD_ITEMS, ...INTERVENTION_ITEMS]

/**
 * Mean burden B of the six NASA-TLX items after aligning their direction, so
 * performance counts reversed (8 − rating). On the 1–7 scale.
 */
export function overallWorkload(s: Scale): number {
  const aligned = WORKLOAD_ITEMS.map(({ key }) => (key === 'performance' ? 8 - s[key] : s[key]))
  return aligned.reduce((a, b) => a + b, 0) / aligned.length
}

/**
 * The final paper's adapted, unweighted 0–100 workload score: (B − 1) × 100 / 6.
 * Not the original weighted NASA-TLX.
 */
export const workload100 = (s: Scale) => ((overallWorkload(s) - 1) * 100) / 6
