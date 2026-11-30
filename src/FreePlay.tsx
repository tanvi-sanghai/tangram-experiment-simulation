import { useEffect, useState } from 'react'
import { coachAvailable } from './assist/coachModel'
import { CONDITION_LABEL, type Condition } from './assist/schedule'
import { GameView } from './game/GameView'
import { PRACTICE_PUZZLE } from './puzzles/puzzles'
import { SignalControls } from './sensing/SignalControls'
import type { Sensor } from './sensing/useSensor'

/**
 * Try-out mode: only the practice square, so the study's nine puzzles stay new
 * for participants. As in the study, the AI coach picks the help (with the
 * rules as its backup if it can't be reached).
 */
export function FreePlay({ sensor }: { sensor: Sensor }) {
  const [condition, setCondition] = useState<Condition>('scheduled')
  const [round, setRound] = useState(0)
  const [model, setModel] = useState<{ available: boolean; reason?: string } | null>(null)
  useEffect(() => {
    void coachAvailable().then(setModel)
  }, [])

  return (
    <main>
      <header>
        <h1>
          <a href="#/">Tangram</a> <span className="mode">free play · practice square</span>
        </h1>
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
      {condition !== 'none' && model && !model.available && (
        <p className="note coach-note">The AI coach isn't reachable ({model.reason}), so the backup rules pick the help.</p>
      )}
      {/* A new key remounts the game, which resets pieces, timer and assistance. */}
      <GameView
        key={`${condition}-${round}`}
        puzzle={PRACTICE_PUZZLE}
        condition={condition}
        sensor={sensor}
        onNext={() => setRound((r) => r + 1)}
        nextLabel="Play again"
        coach="model"
      />
    </main>
  )
}
