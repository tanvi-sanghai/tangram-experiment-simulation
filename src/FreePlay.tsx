import { useState } from 'react'
import { CONDITION_LABEL, type Condition } from './assist/schedule'
import { GameView } from './game/GameView'
import { PUZZLES } from './puzzles/puzzles'
import { SignalControls } from './sensing/SignalControls'
import type { Sensor } from './sensing/useSensor'

export function FreePlay({ sensor }: { sensor: Sensor }) {
  const [index, setIndex] = useState(0)
  const [condition, setCondition] = useState<Condition>('scheduled')
  const [round, setRound] = useState(0)
  const puzzle = PUZZLES[index]
  const next = index + 1 < PUZZLES.length ? () => setIndex(index + 1) : undefined

  return (
    <main>
      <header>
        <h1>
          <a href="#/">Tangram</a> <span className="mode">free play</span>
        </h1>
        <label>
          Puzzle{' '}
          <select value={index} onChange={(e) => setIndex(Number(e.target.value))}>
            {PUZZLES.map((p, i) => (
              <option key={p.id} value={i}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Assistance{' '}
          <select value={condition} onChange={(e) => setCondition(e.target.value as Condition)}>
            {(Object.keys(CONDITION_LABEL) as Condition[]).map((c) => (
              <option key={c} value={c}>
                {CONDITION_LABEL[c]}
              </option>
            ))}
          </select>
        </label>
        <button onClick={() => setRound((r) => r + 1)}>Restart</button>
      </header>
      {condition === 'adaptive' && <SignalControls sensor={sensor} />}
      {/* A new key remounts the game, which resets pieces, timer and assistance. */}
      <GameView
        key={`${puzzle.id}-${condition}-${round}`}
        puzzle={puzzle}
        condition={condition}
        sensor={sensor}
        onNext={next}
      />
    </main>
  )
}
