import { useEffect, useState } from 'react'
import { CONDITION_LABEL, type Condition } from './assist/schedule'
import { useAssistance } from './assist/useAssistance'
import { bluetoothAvailable, SIGNAL_LABEL, type SignalKind } from './sensing/sources'
import { useSensor, type Sensor } from './sensing/useSensor'
import { correctlyPlaced } from './geometry/completion'
import { PIECE_BY_ID } from './geometry/pieces'
import { Board } from './game/Board'
import { ROUND_MS, useTangram } from './game/useTangram'
import { PUZZLES, type Puzzle } from './puzzles/puzzles'

const params = new URLSearchParams(location.search)
const DEBUG = params.has('debug')
/** Debug only: ?debug&round=20 shortens rounds to 20 seconds for testing. */
const ROUND_LENGTH_MS = DEBUG && params.get('round') ? Number(params.get('round')) * 1000 : ROUND_MS

function formatTime(ms: number) {
  const s = Math.ceil(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

interface GameProps {
  puzzle: Puzzle
  condition: Condition
  sensor: Sensor
  onNext?: () => void
}

function Game({ puzzle, condition, sensor, onNext }: GameProps) {
  const game = useTangram(puzzle, ROUND_LENGTH_MS)
  const assistance = useAssistance(
    game,
    puzzle,
    condition,
    ROUND_LENGTH_MS,
    condition === 'adaptive' ? sensor : undefined,
  )
  const { rotate, flip, select, pause, resume, paused, outcome } = game

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest('select, input, textarea')) return
      const k = e.key.toLowerCase()
      if (k === 'e' || k === 'r') rotate(1)
      else if (k === 'q') rotate(-1)
      else if (k === 'f') flip()
      else if (k === 'escape') select(null)
      else if (k === 'p') (paused ? resume : pause)('user')
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [rotate, flip, select, pause, resume, paused])

  const selectedDef = game.selected ? PIECE_BY_ID[game.selected] : null
  const lowTime = !outcome && game.remainingMs <= 30_000

  return (
    <>
      <div className="status">
        <span className={`timer${lowTime ? ' low' : ''}`} aria-label="Time left">
          {formatTime(game.remainingMs)}
        </span>
        {!outcome && (
          <button onClick={() => (paused ? resume('user') : pause('user'))} disabled={assistance.busy || game.pauseReason === 'signal'}>
            {paused ? '▶ Resume' : '❚❚ Pause'} <kbd>P</kbd>
          </button>
        )}
        {assistance.busy && <span className="robot-status">Robot is bringing a piece…</span>}
        {outcome?.result === 'solved' && (
          <span className="result solved">Solved in {formatTime(outcome.activeMs)}</span>
        )}
        {outcome?.result === 'timeout' && <span className="result timeout">Time's up</span>}
        {outcome && onNext && <button onClick={onNext}>Next puzzle →</button>}
        {DEBUG && (
          <span className="debug">
            correct pieces: {outcome?.correctPieces ?? correctlyPlaced(puzzle.slots, game.pieces).size}/7
            {' · '}active {(game.activeMs / 1000).toFixed(1)} s{' · '}events {game.events.length}
          </span>
        )}
      </div>
      {assistance.enabled && (
        <div className="hint-bar" role="status" aria-live="polite">
          {assistance.hint ? (
            <p key={assistance.hintCount} className="hint">
              <span className="hint-label">Hint</span>
              {assistance.hint.text}
            </p>
          ) : (
            <p className="hint empty">Hints from the assistant will appear here.</p>
          )}
        </div>
      )}
      <div className="board-wrap">
        <Board puzzle={puzzle} game={game} assistance={assistance} />
        {paused && (
          <button className="paused-overlay" onClick={() => resume('user')}>
            Paused. Click to resume.
          </button>
        )}
        {game.pauseReason === 'signal' && !outcome && (
          <div className="paused-overlay signal" role="alert">
            <p>Waiting for a reliable heart-rate signal.</p>
            <p className="sub">
              {sensor.status === 'streaming'
                ? 'Check the strap is snug against the skin. The round continues on its own.'
                : 'Connect the sensor above. The round continues once it reads reliably.'}
            </p>
          </div>
        )}
      </div>
      <div className="toolbar">
        <span className="selection">
          {selectedDef ? `Selected: ${selectedDef.colorName} ${selectedDef.type}` : 'Click a piece to select it'}
        </span>
        <button onClick={() => rotate(-1)} disabled={!selectedDef}>
          ⟲ Rotate left <kbd>Q</kbd>
        </button>
        <button onClick={() => rotate(1)} disabled={!selectedDef}>
          ⟳ Rotate right <kbd>E</kbd>
        </button>
        <button onClick={flip} disabled={!selectedDef}>
          ⇋ Flip <kbd>F</kbd>
        </button>
      </div>
      <p className="help">
        Build the target shape anywhere on the board within five minutes. Double-click a piece to rotate it.
        Pieces snap together when their corners are close.
      </p>
      {DEBUG && condition === 'adaptive' && <DetectorPanel sensor={sensor} detector={assistance.detector} />}
      {DEBUG && (
        <details className="event-log">
          <summary>Event log ({game.events.length})</summary>
          <pre>{game.events.map((e) => JSON.stringify(e)).join('\n')}</pre>
        </details>
      )}
    </>
  )
}

function DetectorPanel({ sensor, detector }: { sensor: Sensor; detector: unknown }) {
  return (
    <div className="debug-panel">
      <strong>Adaptive detector</strong> <code>{JSON.stringify(detector)}</code>
      {sensor.simulated && (
        <span className="debug-actions">
          <button onClick={() => sensor.simulated!.spike()}>Simulate heart-rate rise</button>
          <button onClick={() => sensor.simulated!.setDropout(true)}>Drop signal</button>
          <button onClick={() => sensor.simulated!.setDropout(false)}>Restore signal</button>
        </span>
      )}
    </div>
  )
}

/** Choose and connect the adaptive condition's signal. */
function SignalControls({ sensor }: { sensor: Sensor }) {
  return (
    <div className="signal-controls">
      <label>
        Signal{' '}
        <select value={sensor.kind} onChange={(e) => sensor.choose(e.target.value as SignalKind)}>
          {(Object.keys(SIGNAL_LABEL) as SignalKind[]).map((k) => (
            <option key={k} value={k} disabled={k === 'bluetooth' && !bluetoothAvailable()}>
              {SIGNAL_LABEL[k]}
              {k === 'bluetooth' && !bluetoothAvailable() ? ' (needs Chrome or Edge)' : ''}
            </option>
          ))}
        </select>
      </label>
      {sensor.kind === 'bluetooth' && sensor.status !== 'streaming' && (
        <button onClick={() => void sensor.connect()} disabled={sensor.status === 'connecting'}>
          {sensor.status === 'connecting' ? 'Connecting…' : 'Connect sensor'}
        </button>
      )}
      {sensor.kind !== 'behaviour' && sensor.status === 'streaming' && (
        <span className="hr-chip" title={sensor.deviceName ?? undefined}>
          ♥ {sensor.latest?.contactDetected === false ? '—' : (sensor.latest?.bpm ?? '…')} bpm
        </span>
      )}
      {sensor.kind === 'behaviour' && (
        <span className="signal-note">Help comes when you seem stuck, judged from your moves.</span>
      )}
      {sensor.error && <span className="signal-error">{sensor.error}</span>}
    </div>
  )
}

export default function App() {
  const [index, setIndex] = useState(0)
  const [condition, setCondition] = useState<Condition>('scheduled')
  const [round, setRound] = useState(0)
  const sensor = useSensor()
  const puzzle = PUZZLES[index]
  const next = index + 1 < PUZZLES.length ? () => setIndex(index + 1) : undefined

  return (
    <main>
      <header>
        <h1>Tangram</h1>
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
      <Game
        key={`${puzzle.id}-${condition}-${round}`}
        puzzle={puzzle}
        condition={condition}
        sensor={sensor}
        onNext={next}
      />
    </main>
  )
}
