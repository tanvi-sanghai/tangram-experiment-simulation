import { bestVariant } from '../puzzles/variants'
import { useEffect, useRef } from 'react'
import type { Condition } from '../assist/schedule'
import type { CoachMode } from '../assist/coachModel'
import { describePiece } from '../assist/hints'
import { useAssistance } from '../assist/useAssistance'
import { DEBUG, formatTime, ROUND_LENGTH_MS } from '../config'
import { PIECE_BY_ID } from '../geometry/pieces'
import type { Puzzle } from '../puzzles/puzzles'
import type { Sensor } from '../sensing/useSensor'
import { Board } from './Board'
import type { GameEvent } from './events'
import { useTangram, type RoundOutcome } from './useTangram'

interface GameProps {
  puzzle: Puzzle
  condition: Condition
  sensor: Sensor
  /** Shown as a button once the round is over. */
  onNext?: () => void
  nextLabel?: string
  /** Called once when the round ends, with its outcome and event log. */
  onFinish?: (outcome: RoundOutcome, events: GameEvent[]) => void
  /** Who picks the help: the fixed rules, or the AI model (rules as backup). */
  coach?: CoachMode
}

export function GameView({ puzzle, condition, sensor, onNext, nextLabel = 'Next puzzle →', onFinish, coach = 'rules' }: GameProps) {
  const game = useTangram(puzzle, ROUND_LENGTH_MS)
  const assistance = useAssistance(
    game,
    puzzle,
    condition,
    ROUND_LENGTH_MS,
    condition === 'adaptive' ? sensor : undefined,
    coach,
  )
  const { rotate, flip, select, pause, resume, paused, outcome } = game

  // Report the result once.
  const reported = useRef(false)
  useEffect(() => {
    if (!outcome || reported.current) return
    reported.current = true
    onFinish?.(outcome, [...game.events])
  }, [outcome, onFinish, game.events])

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
        {assistance.fetching && (
          <span className="robot-status">
            Robot is bringing you the{' '}
            <span className="swatch" style={{ background: PIECE_BY_ID[assistance.fetching].color }} />{' '}
            {describePiece(assistance.fetching)}
          </span>
        )}
        {outcome?.result === 'solved' && (
          <span className="result solved">Solved in {formatTime(outcome.activeMs)}</span>
        )}
        {outcome?.result === 'timeout' && <span className="result timeout">Time's up</span>}
        {outcome && onNext && <button onClick={onNext}>{nextLabel}</button>}
        {DEBUG && (
          <span className="debug">
            correct pieces: {outcome?.correctPieces ?? bestVariant(puzzle, game.pieces, game.target.offset).slotOf.size}/7
            {' · '}active {(game.activeMs / 1000).toFixed(1)} s{' · '}events {game.events.length}
          </span>
        )}
      </div>
      {assistance.enabled && (
        <div className="hint-bar" role="status" aria-live="polite">
          {assistance.hint ? (
            <p key={assistance.hintCount} className="hint">
              <span className={`hint-label${assistance.hint.source === 'robot' ? ' from-robot' : ''}`}>
                {assistance.hint.source === 'robot' ? 'Robot' : 'Hint'}
              </span>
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
                : 'Connect the sensor. The round continues once it reads reliably.'}
            </p>
            {sensor.kind === 'bluetooth' && sensor.status !== 'streaming' && (
              <button className="overlay-action" onClick={() => void sensor.connect()} disabled={sensor.status === 'connecting'}>
                {sensor.status === 'connecting' ? 'Connecting…' : 'Connect sensor'}
              </button>
            )}
          </div>
        )}
      </div>
      <div className="toolbar">
        <span className="selection">
          {selectedDef ? (
            <>
              <span className="swatch" style={{ background: selectedDef.color }} />
              {selectedDef.colorName} {selectedDef.type}
            </>
          ) : (
            'Click a piece to select it'
          )}
        </span>
        <button onClick={() => rotate(-1)} disabled={!selectedDef} aria-label="Rotate left">
          ⟲ Rotate <kbd>Q</kbd>
        </button>
        <button onClick={() => rotate(1)} disabled={!selectedDef} aria-label="Rotate right">
          ⟳ Rotate <kbd>E</kbd>
        </button>
        <button onClick={() => flip()} disabled={!selectedDef}>
          ⇋ Flip <kbd>F</kbd>
        </button>
      </div>
      <p className="help">
        <b>Drag</b> to move · <b>double-click</b> or double-tap to rotate · build on the dark shape; pieces drop into place when turned right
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
