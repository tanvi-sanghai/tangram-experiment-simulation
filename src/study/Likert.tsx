import type { ScaleItem } from './surveys'

/** One seven-point item: a row of radio buttons with the two anchors underneath. */
export function Likert({
  item,
  value,
  onChange,
  invalid,
}: {
  item: ScaleItem
  value: number | undefined
  onChange: (v: number) => void
  invalid?: boolean
}) {
  return (
    <fieldset className={`likert${invalid ? ' invalid' : ''}`}>
      <legend>{item.prompt}</legend>
      <div className="likert-options" role="radiogroup">
        {[1, 2, 3, 4, 5, 6, 7].map((n) => (
          <label key={n} className={value === n ? 'chosen' : ''}>
            <input type="radio" name={item.key} value={n} checked={value === n} onChange={() => onChange(n)} />
            <span>{n}</span>
          </label>
        ))}
      </div>
      <div className="likert-anchors">
        <span>1 = {item.low}</span>
        <span>7 = {item.high}</span>
      </div>
    </fieldset>
  )
}

/** A group of items with validation on submit. */
export function ScaleGroup({
  items,
  answers,
  setAnswers,
  showErrors,
}: {
  items: ScaleItem[]
  answers: Record<string, number>
  setAnswers: (a: Record<string, number>) => void
  showErrors: boolean
}) {
  return (
    <>
      {items.map((item) => (
        <Likert
          key={item.key}
          item={item}
          value={answers[item.key]}
          onChange={(v) => setAnswers({ ...answers, [item.key]: v })}
          invalid={showErrors && answers[item.key] === undefined}
        />
      ))}
    </>
  )
}
