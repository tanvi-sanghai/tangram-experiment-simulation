import { CONDITION_LABEL, type Condition } from '../assist/schedule'
import { PAPER, type MeanSd } from './paperResults'
import { CONDITIONS, type Aggregate } from './results'
import { WORKLOAD_ITEMS } from './surveys'

const fmt = (v: MeanSd | null | undefined, digits = 2) =>
  !v ? '—' : v.sd === null ? v.mean.toFixed(digits) : `${v.mean.toFixed(digits)} (${v.sd.toFixed(digits)})`

const pct = (completed: number, attempts: number) =>
  attempts ? `${completed}/${attempts} (${((100 * completed) / attempts).toFixed(1)}%)` : '—'

const SHORT_CONDITION: Record<Condition, string> = { none: 'No assistance', scheduled: 'Constant', adaptive: 'Adaptive' }

const ASSIST_LABEL: Record<string, string> = {
  helpfulness: 'Helpfulness',
  timingEffectiveness: 'Timing',
  clarityAndDistraction: 'Seamlessness',
  stressReduction: 'Frustration relief',
}

const FINAL_LABEL: Record<string, string> = {
  overallHelpfulness: 'Helpfulness',
  overallEfficacy: 'Efficacy',
  trust: 'Trust',
  automationBias: 'Followed guidance when unsure',
}

const { respondents: _n, ...finalRatings } = PAPER.final
const PAPER_FINAL: Record<string, MeanSd> = finalRatings

function ConditionHeader({ conditions, label }: { conditions: Condition[]; label: string }) {
  return (
    <thead>
      <tr>
        <th rowSpan={2}>Measure</th>
        {conditions.map((c) => (
          <th key={c} colSpan={2} className="group" title={CONDITION_LABEL[c]}>
            {SHORT_CONDITION[c]}
          </th>
        ))}
      </tr>
      <tr>
        {conditions.flatMap((c) => [
          <th key={`${c}-you`} className="num">{label}</th>,
          <th key={`${c}-paper`} className="num paper">Paper</th>,
        ])}
      </tr>
    </thead>
  )
}

/** The paper's Tables 1–3 and final ratings, side by side with these data. */
export function ResultsTables({ agg, label }: { agg: Aggregate; label: string }) {
  const by = agg.byCondition
  return (
    <div className="results">
      <h3>Performance</h3>
      <table>
        <ConditionHeader conditions={CONDITIONS} label={label} />
        <tbody>
          <tr>
            <td>Completed</td>
            {CONDITIONS.flatMap((c) => [
              <td key={`${c}-y`} className="num">{pct(by[c].completed, by[c].attempts)}</td>,
              <td key={`${c}-p`} className="num paper">{pct(PAPER.performance[c].completed, PAPER.performance[c].attempts)}</td>,
            ])}
          </tr>
          <tr>
            <td>Correct pieces / 7</td>
            {CONDITIONS.flatMap((c) => [
              <td key={`${c}-y`} className="num">{fmt(by[c].pieces)}</td>,
              <td key={`${c}-p`} className="num paper">{fmt(PAPER.performance[c].pieces)}</td>,
            ])}
          </tr>
          <tr>
            <td>Duration (s)</td>
            {CONDITIONS.flatMap((c) => [
              <td key={`${c}-y`} className="num">{fmt(by[c].durationS, 1)}</td>,
              <td key={`${c}-p`} className="num paper">{fmt(PAPER.performance[c].durationS, 1)}</td>,
            ])}
          </tr>
        </tbody>
      </table>

      <h3>Workload (1–7; overall 0–100)</h3>
      <table>
        <ConditionHeader conditions={CONDITIONS} label={label} />
        <tbody>
          {[...WORKLOAD_ITEMS.map((i) => [i.key, i.prompt.split(':')[0]]), ['workload100', 'Workload / 100']].map(([key, name]) => (
            <tr key={key} className={key === 'workload100' ? 'total' : ''}>
              <td>{name}</td>
              {CONDITIONS.flatMap((c) => [
                <td key={`${c}-y`} className="num">{fmt(by[c].workload[key])}</td>,
                <td key={`${c}-p`} className="num paper">{fmt(PAPER.workload[c][key as keyof (typeof PAPER.workload)['none']])}</td>,
              ])}
            </tr>
          ))}
        </tbody>
      </table>

      <h3>Assistance ratings (1–7, higher is better)</h3>
      <table>
        <ConditionHeader conditions={['scheduled', 'adaptive']} label={label} />
        <tbody>
          {Object.entries(ASSIST_LABEL).map(([key, name]) => (
            <tr key={key}>
              <td>{name}</td>
              {(['scheduled', 'adaptive'] as const).flatMap((c) => [
                <td key={`${c}-y`} className="num">{fmt(by[c].assistance[key])}</td>,
                <td key={`${c}-p`} className="num paper">{fmt(PAPER.assistance[c][key as keyof (typeof PAPER.assistance)['adaptive']])}</td>,
              ])}
            </tr>
          ))}
        </tbody>
      </table>

      <h3>End of study (1–7)</h3>
      <table className="narrow">
        <thead>
          <tr>
            <th>Measure</th>
            <th className="num">{label}{agg.finalRespondents > 1 ? ` (n = ${agg.finalRespondents})` : ''}</th>
            <th className="num paper">Paper (n = {PAPER.final.respondents})</th>
          </tr>
        </thead>
        <tbody>
          {Object.entries(FINAL_LABEL).map(([key, name]) => (
            <tr key={key}>
              <td>{name}</td>
              <td className="num">{fmt(agg.final[key])}</td>
              <td className="num paper">{fmt(PAPER_FINAL[key])}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="note">
        Values are mean (SD) of each participant's three puzzles per condition; completion counts all attempts.
        Paper: {PAPER.source}. Differences are expected: this version runs on screen, with automated help instead
        of a researcher and a physical arm{agg.participants === 1 ? ', and one person is not a sample' : ''}.
      </p>
    </div>
  )
}
