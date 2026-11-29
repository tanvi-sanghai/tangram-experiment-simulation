import { useEffect, useState } from 'react'
import { correctlyPlaced } from './geometry/completion'
import { PIECE_BY_ID } from './geometry/pieces'
import { Board } from './game/Board'
import { useTangram } from './game/useTangram'
import { PUZZLES, type Puzzle } from './puzzles/puzzles'

const DEBUG = new URLSearchParams(location.search).has('debug')

function formatTime(ms: number) {
  const s = Math.floor(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function useNow(running: boolean) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!running) return
    const t = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(t)
  }, [running])
  return now
}

function Game({ puzzle }: { puzzle: Puzzle }) {
  const game = useTangram(puzzle)
  const now = useNow(!game.locked)
  const elapsed = (game.solvedAt ?? now) - game.startedAt
  const { rotate, flip, select } = game

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest('select, input, textarea')) return
      const k = e.key.toLowerCase()
      if (k === 'e' || k === 'r') rotate(1)
      else if (k === 'q') rotate(-1)
      else if (k === 'f') flip()
      else if (k === 'escape') select(null)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [rotate, flip, select])

  const selectedDef = game.selected ? PIECE_BY_ID[game.selected] : null

  return (
    <>
      <div className="status">
        <span className="timer" aria-label="Time">{formatTime(elapsed)}</span>
        {game.locked && <span className="solved">Solved in {formatTime(elapsed)}</span>}
        {DEBUG && (
          <span className="debug">
            correct pieces: {correctlyPlaced(puzzle.slots, game.pieces).size}/7
          </span>
        )}
      </div>
      <Board puzzle={puzzle} game={game} />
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
        Drag pieces to build the target shape anywhere on the board. Double-click a piece to rotate it.
        Pieces snap together when their corners are close.
      </p>
    </>
  )
}

export default function App() {
  const [puzzleId, setPuzzleId] = useState(PUZZLES[0].id)
  const [round, setRound] = useState(0)
  const puzzle = PUZZLES.find((p) => p.id === puzzleId)!

  return (
    <main>
      <header>
        <h1>Tangram</h1>
        <label>
          Puzzle{' '}
          <select value={puzzleId} onChange={(e) => setPuzzleId(e.target.value)}>
            {PUZZLES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <button onClick={() => setRound((r) => r + 1)}>Reset</button>
      </header>
      {/* A new key remounts the game, which resets pieces and timer. */}
      <Game key={`${puzzleId}-${round}`} puzzle={puzzle} />
    </main>
  )
}
