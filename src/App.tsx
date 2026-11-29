import { useEffect, useState } from 'react'
import { correctlyPlaced } from './geometry/completion'
import { PIECE_BY_ID } from './geometry/pieces'
import { Board } from './game/Board'
import { useTangram } from './game/useTangram'
import { PUZZLES, type Puzzle } from './puzzles/puzzles'

const params = new URLSearchParams(location.search)
const DEBUG = params.has('debug')
/** Debug only: ?debug&round=20 shortens rounds to 20 seconds for testing. */
const ROUND_OVERRIDE_MS = DEBUG && params.get('round') ? Number(params.get('round')) * 1000 : undefined

function formatTime(ms: number) {
  const s = Math.ceil(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function Game({ puzzle, onNext }: { puzzle: Puzzle; onNext?: () => void }) {
  const game = useTangram(puzzle, ROUND_OVERRIDE_MS)
  const { rotate, flip, select, pause, resume, paused, outcome } = game

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest('select, input, textarea')) return
      const k = e.key.toLowerCase()
      if (k === 'e' || k === 'r') rotate(1)
      else if (k === 'q') rotate(-1)
      else if (k === 'f') flip()
      else if (k === 'escape') select(null)
      else if (k === 'p') (paused ? resume : pause)()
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
          <button onClick={paused ? resume : pause}>
            {paused ? '▶ Resume' : '❚❚ Pause'} <kbd>P</kbd>
          </button>
        )}
        {outcome?.result === 'solved' && (
          <span className="result solved">Solved in {formatTime(outcome.activeMs)}</span>
        )}
        {outcome?.result === 'timeout' && <span className="result timeout">Time's up</span>}
        {outcome && onNext && <button onClick={onNext}>Next puzzle →</button>}
        {DEBUG && (
          <span className="debug">
            correct pieces: {outcome?.correctPieces ?? correctlyPlaced(puzzle.slots, game.pieces).size}/7
            {' · '}active {(game.activeMs / 1000).toFixed(1)} s
          </span>
        )}
      </div>
      <div className="board-wrap">
        <Board puzzle={puzzle} game={game} />
        {paused && (
          <button className="paused-overlay" onClick={resume}>
            Paused. Click to resume.
          </button>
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
    </>
  )
}

export default function App() {
  const [index, setIndex] = useState(0)
  const [round, setRound] = useState(0)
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
        <button onClick={() => setRound((r) => r + 1)}>Restart</button>
      </header>
      {/* A new key remounts the game, which resets pieces and timer. */}
      <Game key={`${puzzle.id}-${round}`} puzzle={puzzle} onNext={next} />
    </main>
  )
}
