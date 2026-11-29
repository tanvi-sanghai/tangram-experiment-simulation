import { ROUND_MS } from './game/useTangram'

const params = new URLSearchParams(location.search)

/** ?debug shows hidden scores, the event log and detector controls. */
export const DEBUG = params.has('debug')

/** Debug only: ?debug&round=20 shortens rounds to 20 seconds for testing. */
export const ROUND_LENGTH_MS = DEBUG && params.get('round') ? Number(params.get('round')) * 1000 : ROUND_MS

export function formatTime(ms: number) {
  const s = Math.ceil(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
