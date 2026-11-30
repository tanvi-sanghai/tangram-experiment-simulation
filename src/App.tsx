import { useEffect, useState } from 'react'
import { FreePlay } from './FreePlay'
import { PIECES, worldVertices } from './geometry/pieces'
import { SmallScreenNotice } from './SmallScreenNotice'
import { useSensor } from './sensing/useSensor'
import { ResearchView } from './study/ResearchView'
import { StudyApp } from './study/StudyApp'

type Route = 'home' | 'play' | 'study' | 'results'

function routeFromHash(): Route {
  if (location.hash.startsWith('#/play')) return 'play'
  if (location.hash.startsWith('#/study')) return 'study'
  if (location.hash.startsWith('#/results')) return 'results'
  return 'home'
}

/** The seven pieces in a row, as a small header picture. */
function PieceRow() {
  const rots = [1, 5, 3, 2, 6, 1, 0]
  const xs = [1.3, 4, 6.4, 8.2, 9.8, 11.4, 13.4]
  return (
    <svg className="home-pieces" viewBox="0 -0.6 15 3" aria-hidden="true">
      {PIECES.map((p, i) => (
        <polygon
          key={p.id}
          fill={p.color}
          style={{ animationDelay: `${-i * 0.45}s` }}
          points={worldVertices({ id: p.id, pos: { x: xs[i], y: 0.9 }, rot: rots[i], flipped: false })
            .map((v) => `${v.x},${v.y}`)
            .join(' ')}
        />
      ))}
    </svg>
  )
}

function Home() {
  return (
    <main className="home">
      <PieceRow />
      <h1>Tangram assistance study</h1>
      <p className="lead">
        A browser version of an experiment on <em>when</em> a robot should offer help. You solve tangram
        puzzles while an on-screen assistant gives hints and a robot arm brings pieces, either on a fixed
        schedule, when your heart rate (or your play) suggests you are stuck, or not at all.
      </p>
      <div className="home-choices">
        <a className="choice" href="#/study">
          <strong>Take part in the study</strong>
          <span>Up to about an hour: consent, a practice puzzle, nine puzzles in three sessions, and short questionnaires.</span>
        </a>
        <a className="choice" href="#/play">
          <strong>Free play</strong>
          <span>Try the practice square with any assistance mode. Nothing is recorded beyond this page.</span>
        </a>
      </div>
      <p className="note home-foot">
        Researchers: <a href="#/results">combine participants' data files</a> into the paper's tables.
      </p>
    </main>
  )
}

export default function App() {
  const [route, setRoute] = useState<Route>(routeFromHash)
  // One sensor for the whole visit, so its heart-rate reference survives between rounds.
  const sensor = useSensor()

  useEffect(() => {
    const onHash = () => setRoute(routeFromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  return (
    <>
      {route !== 'results' && <SmallScreenNotice />}
      {route === 'play' ? (
        <FreePlay sensor={sensor} />
      ) : route === 'study' ? (
        <StudyApp sensor={sensor} />
      ) : route === 'results' ? (
        <ResearchView />
      ) : (
        <Home />
      )}
    </>
  )
}
