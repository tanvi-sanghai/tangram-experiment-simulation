import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import { DEBUG, formatTime, ROUND_LENGTH_MS } from '../config'
import { GameView } from '../game/GameView'
import type { GameEvent } from '../game/events'
import type { RoundOutcome } from '../game/useTangram'
import { PRACTICE_PUZZLE, PUZZLES } from '../puzzles/puzzles'
import { STUDY_PUZZLES } from '../puzzles/study'
import { bluetoothAvailable, type SignalKind } from '../sensing/sources'
import type { Sensor } from '../sensing/useSensor'
import { newParticipantId, SESSIONS, TOTAL_ROUNDS } from './design'
import {
  clearStudy,
  initialStudy,
  loadStudy,
  saveStudy,
  scheduledRound,
  studyProgress,
  studyReducer,
  type StudyAction,
  type StudyState,
} from './flow'
import { download, exportStudy } from './export'
import { Likert, ScaleGroup } from './Likert'
import { CsvDownloads } from './ResearchView'
import { aggregate } from './results'
import { ResultsTables } from './ResultsTables'
import {
  CONSENT_STATEMENT,
  EXPECTED_EFFICACY_ITEM,
  FINAL_ITEMS,
  GENDER_LABEL,
  GENDERS,
  INSTRUCTIONS,
  missingAnswers,
  profileProblems,
  roundSurveyItems,
  type Gender,
  type Profile,
} from './surveys'

/** Pause after a round ends so the player sees the result before the questionnaire. */
const RESULT_PAUSE_MS = 1500

/** A researcher can set the participant code with ?participant=P07. */
function startingParticipantId(): string {
  const fromUrl = new URLSearchParams(location.search).get('participant')
  return fromUrl?.trim() || newParticipantId()
}

const newStudy = () =>
  initialStudy(startingParticipantId(), STUDY_PUZZLES.map((p) => p.id), new Date(), {
    roundMs: ROUND_LENGTH_MS,
    debug: DEBUG,
    // The AI coach picks the help throughout the study. If it can't be reached, each help
    // falls back to the rules and is logged as such (coach_fallback).
    coach: 'model',
  })

function useStudy() {
  const [state, dispatch] = useReducer(
    (s: StudyState | null, a: StudyAction | { type: 'reset' }) =>
      a.type === 'reset' ? newStudy() : s && studyReducer(s, a),
    null,
    () => loadStudy() ?? newStudy(),
  )
  useEffect(() => {
    if (state) saveStudy(state)
  }, [state])
  return [state!, dispatch] as const
}

export function StudyApp({ sensor }: { sensor: Sensor }) {
  const [s, dispatch] = useStudy()

  // After a reload, bring the chosen signal back (Bluetooth needs a click, offered in the round).
  useEffect(() => {
    if (s.signal && s.signal !== sensor.kind && s.signal !== 'bluetooth') sensor.choose(s.signal)
  }, [s.signal, sensor])

  const withdraw = () => {
    if (!confirm('Stop the study and delete your answers from this browser?')) return
    clearStudy()
    dispatch({ type: 'reset' })
    location.hash = '#/'
  }

  return (
    <main className="study">
      <header>
        <h1>
          <a href="#/">Tangram</a> <span className="mode">study</span>
        </h1>
        <div className="progress" aria-label="Study progress">
          <div style={{ width: `${Math.round(studyProgress(s) * 100)}%` }} />
        </div>
        <span className="participant">Participant {s.participantId}</span>
        {s.step.kind !== 'done' && (
          <button className="quiet" onClick={withdraw}>
            Stop the study
          </button>
        )}
      </header>
      <Step s={s} dispatch={dispatch} sensor={sensor} />
    </main>
  )
}

type Dispatch = (a: StudyAction | { type: 'reset' }) => void

function Step({ s, dispatch, sensor }: { s: StudyState; dispatch: Dispatch; sensor: Sensor }) {
  const step = s.step
  switch (step.kind) {
    case 'consent':
      return <Consent onAgree={() => dispatch({ type: 'consent' })} />
    case 'profile':
      return <ProfileForm onDone={(profile) => dispatch({ type: 'profile', profile })} />
    case 'instructions':
      return <Instructions onDone={() => dispatch({ type: 'instructions' })} />
    case 'sensor':
      return <SensorSetup sensor={sensor} onDone={(signal) => dispatch({ type: 'sensor', signal })} />
    case 'practice':
      return (
        <Practice
          sensor={sensor}
          onDone={(outcome) => dispatch({ type: 'practice-done', outcome })}
          onSkip={() => dispatch({ type: 'practice-skipped' })}
        />
      )
    case 'session-intro':
      return <SessionIntro session={step.session} onStart={() => dispatch({ type: 'session-start' })} />
    case 'round':
      return <Round key={step.roundIndex} s={s} roundIndex={step.roundIndex} dispatch={dispatch} sensor={sensor} />
    case 'round-survey':
      return <RoundSurvey key={step.roundIndex} s={s} roundIndex={step.roundIndex} dispatch={dispatch} />
    case 'final-survey':
      return <FinalSurvey onDone={(answers, comment) => dispatch({ type: 'final-survey', answers, comment })} />
    case 'done':
      return <Done s={s} onRestart={() => (clearStudy(), dispatch({ type: 'reset' }))} />
  }
}

function Screen({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="screen">
      <h2>{title}</h2>
      {children}
    </section>
  )
}

function Consent({ onAgree }: { onAgree: () => void }) {
  const [agreed, setAgreed] = useState(false)
  return (
    <Screen title="About this study">
      <p>
        This study looks at how the timing of help affects puzzle solving. You will solve tangram puzzles on
        screen while an assistant sometimes offers hints and an on-screen robot arm sometimes brings you a piece.
      </p>
      <ul>
        <li>It takes up to about an hour: a practice puzzle, nine puzzles of up to five minutes, and short questionnaires.</li>
        <li>
          We record your moves and their timing, the help you received, your questionnaire answers, your age and
          gender, and (only if you connect one) readings from a heart-rate sensor.
        </li>
        <li>Your answers are stored in this browser only, under a random participant code, not your name.</li>
        <li>Taking part is voluntary. You can stop at any time with “Stop the study”, which deletes your answers.</li>
      </ul>
      <label className="check">
        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        {CONSENT_STATEMENT}
      </label>
      <div className="actions">
        <button className="primary" disabled={!agreed} onClick={onAgree}>
          Continue
        </button>
      </div>
    </Screen>
  )
}

function ProfileForm({ onDone }: { onDone: (p: Profile) => void }) {
  const [age, setAge] = useState('')
  const [gender, setGender] = useState<Gender | ''>('')
  const [selfDescribe, setSelfDescribe] = useState('')
  const [expected, setExpected] = useState<number | undefined>()
  const [tried, setTried] = useState(false)
  const profile: Partial<Profile> = {
    age: age === '' ? undefined : Number(age),
    gender: gender || undefined,
    genderSelfDescribe: gender === 'self-describe' ? selfDescribe.trim() : '',
    expectedEfficacy: expected,
  }
  const problems = profileProblems(profile)
  const submit = () => {
    setTried(true)
    if (problems.length === 0) onDone({ ...(profile as Profile), consented: true, instructionsAcknowledged: false })
  }
  return (
    <Screen title="About you">
      <label className="field">
        Age
        <input type="number" min={18} max={120} inputMode="numeric" value={age} onChange={(e) => setAge(e.target.value)} />
      </label>
      <fieldset className="field">
        <legend>Gender</legend>
        {GENDERS.map((g) => (
          <label key={g} className="check">
            <input type="radio" name="gender" checked={gender === g} onChange={() => setGender(g)} />
            {GENDER_LABEL[g]}
          </label>
        ))}
        {gender === 'self-describe' && (
          <input aria-label="Self-described gender" value={selfDescribe} onChange={(e) => setSelfDescribe(e.target.value)} />
        )}
      </fieldset>
      <Likert item={EXPECTED_EFFICACY_ITEM} value={expected} onChange={setExpected} invalid={tried && expected === undefined} />
      {tried && problems.length > 0 && (
        <ul className="errors">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      <div className="actions">
        <button className="primary" onClick={submit}>
          Continue
        </button>
      </div>
    </Screen>
  )
}

function Instructions({ onDone }: { onDone: () => void }) {
  return (
    <Screen title="Instructions">
      <ol className="instructions">
        {INSTRUCTIONS.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ol>
      <div className="actions">
        <button className="primary" onClick={onDone}>
          I have read the instructions
        </button>
      </div>
    </Screen>
  )
}

function SensorSetup({ sensor, onDone }: { sensor: Sensor; onDone: (signal: SignalKind) => void }) {
  const canBluetooth = bluetoothAvailable()
  const streaming = sensor.kind === 'bluetooth' && sensor.status === 'streaming'
  return (
    <Screen title="Heart-rate sensor (optional)">
      <p>
        In one session, help is offered when your heart rate suddenly rises. If you have a Bluetooth heart-rate
        strap or watch that broadcasts heart rate, you can connect it. Without one, that session judges from your
        moves when you seem stuck instead.
      </p>
      {canBluetooth ? (
        <div className="sensor-choice">
          {streaming ? (
            <p className="ok">
              Connected to {sensor.deviceName}. Reading {sensor.latest?.bpm ?? '…'} bpm.
            </p>
          ) : (
            <button
              onClick={() => {
                sensor.choose('bluetooth')
                void sensor.connect()
              }}
              disabled={sensor.status === 'connecting'}
            >
              {sensor.status === 'connecting' ? 'Connecting…' : 'Connect a heart-rate sensor'}
            </button>
          )}
          {sensor.error && <p className="signal-error">{sensor.error}</p>}
        </div>
      ) : (
        <p className="note">This browser cannot connect to Bluetooth sensors (Chrome or Edge can).</p>
      )}
      <div className="actions">
        {streaming && (
          <button className="primary" onClick={() => onDone('bluetooth')}>
            Continue with the sensor
          </button>
        )}
        <button
          className={streaming ? '' : 'primary'}
          onClick={() => {
            sensor.choose('behaviour')
            onDone('behaviour')
          }}
        >
          Continue without a sensor
        </button>
        {DEBUG && (
          <button
            onClick={() => {
              sensor.choose('simulated')
              onDone('simulated')
            }}
          >
            Use simulated heart rate (debug)
          </button>
        )}
      </div>
    </Screen>
  )
}

function Practice({ sensor, onDone, onSkip }: { sensor: Sensor; onDone: (o: RoundOutcome) => void; onSkip: () => void }) {
  const [outcome, setOutcome] = useState<RoundOutcome | null>(null)
  return (
    <>
      <div className="round-heading">
        <h2>Practice puzzle</h2>
        <span>No assistance. This one is not scored; try the controls.</span>
        {!outcome && (
          <button className="skip" onClick={onSkip}>
            Skip practice →
          </button>
        )}
      </div>
      <GameView
        puzzle={PRACTICE_PUZZLE}
        condition="none"
        sensor={sensor}
        onFinish={(o) => setOutcome(o)}
        onNext={outcome ? () => onDone(outcome) : undefined}
        nextLabel="Start the study →"
      />
    </>
  )
}

function SessionIntro({ session, onStart }: { session: number; onStart: () => void }) {
  return (
    <Screen title={session === 1 ? 'Session 1 of 3' : `Break, then session ${session} of ${SESSIONS}`}>
      {session === 1 ? (
        <p>The study begins now. Each session has three puzzles. The assistance may differ between sessions.</p>
      ) : (
        <p>
          Session {session - 1} is complete. Take a short break; stand up, stretch, look away from the screen.
          When you are ready, start session {session}. Assistance in this session may differ from the last.
        </p>
      )}
      <div className="actions">
        <button className="primary" onClick={onStart}>
          Start session {session}
        </button>
      </div>
    </Screen>
  )
}

function Round({ s, roundIndex, dispatch, sensor }: { s: StudyState; roundIndex: number; dispatch: Dispatch; sensor: Sensor }) {
  const r = scheduledRound(s, roundIndex)
  const puzzle = PUZZLES.find((p) => p.id === r.puzzleId)!

  // Count this start (once, even under React's development double-mount).
  const counted = useRef(false)
  useEffect(() => {
    if (counted.current) return
    counted.current = true
    dispatch({ type: 'round-start' })
  }, [dispatch])

  const finish = useCallback(
    (outcome: RoundOutcome, events: GameEvent[]) => {
      setTimeout(() => dispatch({ type: 'round-done', outcome, events }), RESULT_PAUSE_MS)
    },
    [dispatch],
  )

  return (
    <>
      <div className="round-heading">
        <h2>
          Puzzle {roundIndex} of {TOTAL_ROUNDS}
        </h2>
        <span>
          Session {r.session} of {SESSIONS}
        </span>
      </div>
      <GameView puzzle={puzzle} condition={r.condition} sensor={sensor} onFinish={finish} coach={s.settings?.coach ?? 'rules'} />
    </>
  )
}

function RoundSurvey({ s, roundIndex, dispatch }: { s: StudyState; roundIndex: number; dispatch: Dispatch }) {
  const record = s.rounds.find((r) => r.roundIndex === roundIndex)!
  const items = roundSurveyItems(record.condition)
  const [answers, setAnswers] = useState<Record<string, number>>({})
  const [tried, setTried] = useState(false)
  const missing = missingAnswers(items, answers)
  const submit = () => {
    setTried(true)
    if (missing.length === 0) dispatch({ type: 'round-survey', answers })
    else window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  return (
    <Screen title={`Questionnaire: puzzle ${roundIndex} of ${TOTAL_ROUNDS}`}>
      <p className={`round-result ${record.outcome.result}`}>
        {record.outcome.result === 'solved'
          ? `You solved the puzzle in ${formatTime(record.outcome.activeMs)}.`
          : 'Time ran out on this puzzle.'}
      </p>
      <p>Please rate the puzzle you just did.</p>
      <ScaleGroup items={items} answers={answers} setAnswers={setAnswers} showErrors={tried} />
      {tried && missing.length > 0 && <p className="errors">Please answer: {missing.join(', ')}.</p>}
      <div className="actions">
        <button className="primary" onClick={submit}>
          Continue
        </button>
      </div>
    </Screen>
  )
}

function FinalSurvey({ onDone }: { onDone: (answers: Record<string, number>, comment: string) => void }) {
  const [answers, setAnswers] = useState<Record<string, number>>({})
  const [comment, setComment] = useState('')
  const [tried, setTried] = useState(false)
  const missing = missingAnswers(FINAL_ITEMS, answers)
  return (
    <Screen title="Final questionnaire">
      <p>Thinking about the whole study:</p>
      <ScaleGroup items={FINAL_ITEMS} answers={answers} setAnswers={setAnswers} showErrors={tried} />
      <label className="field">
        Anything else you would like to tell us? (optional)
        <textarea rows={4} maxLength={4000} value={comment} onChange={(e) => setComment(e.target.value)} />
      </label>
      {tried && missing.length > 0 && <p className="errors">Please answer all four questions.</p>}
      <div className="actions">
        <button
          className="primary"
          onClick={() => {
            setTried(true)
            if (missing.length === 0) onDone(answers, comment)
          }}
        >
          Finish
        </button>
      </div>
    </Screen>
  )
}

function Done({ s, onRestart }: { s: StudyState; onRestart: () => void }) {
  const solved = s.rounds.filter((r) => r.outcome.result === 'solved').length
  const saveJson = () =>
    download(`tangram-${s.participantId}.json`, JSON.stringify(exportStudy(s), null, 2), 'application/json')
  return (
    <>
      <Screen title="Thank you">
        <p>
          You have finished the study. You solved {solved} of {TOTAL_ROUNDS} puzzles. Your participant code is{' '}
          <strong>{s.participantId}</strong>.
        </p>
        <p>
          Your answers are saved in this browser only. If a researcher asked you to take part, download your data
          file and send it to them.
        </p>
        <div className="actions left">
          <button className="primary" onClick={saveJson}>
            Download my data (JSON)
          </button>
          <CsvDownloads studies={[s]} prefix={`tangram-${s.participantId}`} />
        </div>
        <div className="actions">
          <a className="button" href="#/play">
            Free play
          </a>
          <button
            onClick={() => {
              if (confirm('Start a new participant? This deletes the saved answers from this browser.')) onRestart()
            }}
          >
            New participant
          </button>
        </div>
      </Screen>
      <section className="screen wide">
        <h2>Your results next to the paper's</h2>
        <ResultsTables agg={aggregate([s])} label="You" />
      </section>
    </>
  )
}
