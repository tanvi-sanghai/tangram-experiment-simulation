import { useState } from 'react'
import { ROUND_MS } from '../game/useTangram'
import { download, eventsCsv, participantsCsv, parseStudyFile, roundsCsv } from './export'
import { loadStudy, type StudyState } from './flow'
import { aggregate } from './results'
import { ResultsTables } from './ResultsTables'

/** CSV downloads for one or more participants. */
export function CsvDownloads({ studies, prefix }: { studies: StudyState[]; prefix: string }) {
  return (
    <>
      <button onClick={() => download(`${prefix}-rounds.csv`, roundsCsv(studies), 'text/csv')}>Rounds (CSV)</button>
      <button onClick={() => download(`${prefix}-events.csv`, eventsCsv(studies), 'text/csv')}>Events (CSV)</button>
      <button onClick={() => download(`${prefix}-participants.csv`, participantsCsv(studies), 'text/csv')}>
        Participants (CSV)
      </button>
    </>
  )
}

interface Loaded {
  name: string
  study?: StudyState
  error?: string
}

/**
 * For researchers: combine participants' exported files into the paper's
 * tables and pooled CSVs. Files are read in this browser; nothing is uploaded.
 */
export function ResearchView() {
  const [files, setFiles] = useState<Loaded[]>([])
  const saved = loadStudy()
  const [includeSaved, setIncludeSaved] = useState(false)

  const onFiles = async (list: FileList | null) => {
    if (!list) return
    const read = await Promise.all(
      [...list].map(async (f): Promise<Loaded> => {
        try {
          return { name: f.name, study: parseStudyFile(await f.text()) }
        } catch (e) {
          return { name: f.name, error: e instanceof Error ? e.message : String(e) }
        }
      }),
    )
    setFiles((prev) => [...prev, ...read])
  }

  // One entry per participant code; a later file replaces an earlier one.
  const byId = new Map<string, StudyState>()
  if (includeSaved && saved) byId.set(saved.participantId, saved)
  for (const f of files) if (f.study) byId.set(f.study.participantId, f.study)
  const studies = [...byId.values()]
  const duplicates = files.filter((f) => f.study).length + (includeSaved && saved ? 1 : 0) - studies.length
  const testRuns = studies.filter((s) => s.settings && (s.settings.debug || s.settings.roundMs !== ROUND_MS))

  return (
    <main className="study">
      <header>
        <h1>
          <a href="#/">Tangram</a> <span className="mode">results</span>
        </h1>
      </header>
      <section className="screen wide">
        <h2>Combine participants</h2>
        <p>
          Load the files participants downloaded at the end of the study (<code>tangram-….json</code>). They are read
          in this browser only; nothing is uploaded.
        </p>
        <div className="actions left">
          <label className="button file">
            Add participant files
            <input type="file" accept=".json,application/json" multiple onChange={(e) => void onFiles(e.target.files)} />
          </label>
          {saved && (
            <label className="check">
              <input type="checkbox" checked={includeSaved} onChange={(e) => setIncludeSaved(e.target.checked)} />
              Include the study saved in this browser ({saved.participantId})
            </label>
          )}
          {files.length > 0 && <button onClick={() => setFiles([])}>Clear</button>}
        </div>
        {files.length > 0 && (
          <ul className="file-list">
            {files.map((f, i) => (
              <li key={i} className={f.error ? 'bad' : ''}>
                {f.name}:{' '}
                {f.error ??
                  `${f.study!.participantId}, ${f.study!.rounds.length}/9 puzzles${f.study!.finishedAt ? ', finished' : ', unfinished'}`}
              </li>
            ))}
          </ul>
        )}
        {duplicates > 0 && <p className="note">{duplicates} file(s) repeated a participant code; the last one loaded is used.</p>}
        {testRuns.length > 0 && (
          <p className="errors">
            Test runs included (debug mode or non-standard round length): {testRuns.map((s) => s.participantId).join(', ')}.
          </p>
        )}
        {studies.length > 0 && (
          <>
            <h2>
              {studies.length} participant{studies.length === 1 ? '' : 's'}
            </h2>
            <ResultsTables agg={aggregate(studies)} label={studies.length === 1 ? studies[0].participantId : `n = ${studies.length}`} />
            <div className="actions left">
              <CsvDownloads studies={studies} prefix={`tangram-${studies.length}-participants`} />
            </div>
          </>
        )}
      </section>
    </main>
  )
}
