import { useCallback, useEffect, useRef, useState } from 'react'
import type { HeartRateSample } from './heartRate'
import {
  connectBluetooth,
  startSimulated,
  type SignalKind,
  type SimulatedHandle,
  type SourceHandle,
} from './sources'

/** Samples older than this are dropped; the detector needs the last 75 s. */
const KEEP_SECONDS = 180

export type SensorStatus = 'off' | 'connecting' | 'streaming' | 'error'

/** A heart-rate reading as saved with the data (like the lab's watch.jsonl). */
export interface SavedReading {
  /** Wall-clock time the reading arrived (ISO). */
  receivedAt: string
  bpm: number | null
  rrMs: number[]
  contactDetected: boolean | null
}

/**
 * The heart-rate source, kept for the whole session (not per round), so the
 * detector's rolling reference is already built when a round starts.
 */
export function useSensor() {
  const [kind, setKind] = useState<SignalKind>('simulated')
  const [status, setStatus] = useState<SensorStatus>('off')
  const [deviceName, setDeviceName] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [latest, setLatest] = useState<HeartRateSample | null>(null)
  const samples = useRef<HeartRateSample[]>([])
  const handle = useRef<SourceHandle | null>(null)
  /** Every reading since startRecording(), kept in full for the data file. */
  const recording = useRef<SavedReading[] | null>(null)

  const onSample = useCallback((s: HeartRateSample) => {
    recording.current?.push({ receivedAt: new Date().toISOString(), bpm: s.bpm, rrMs: s.rrMs, contactDetected: s.contactDetected })
    samples.current.push(s)
    const cutoff = s.t - KEEP_SECONDS
    while (samples.current.length && samples.current[0].t < cutoff) samples.current.shift()
    setLatest(s)
  }, [])

  const stop = useCallback(() => {
    handle.current?.stop()
    handle.current = null
    samples.current = []
    setLatest(null)
    setDeviceName(null)
    setStatus('off')
  }, [])

  const start = useCallback(
    async (k: SignalKind) => {
      stop()
      setError(null)
      if (k === 'behaviour') return
      setStatus('connecting')
      try {
        handle.current =
          k === 'simulated'
            ? startSimulated(onSample)
            : await connectBluetooth(onSample, (reason) => {
                // Keep the reason visible; the detector sees the samples stop.
                setError(reason)
                setStatus('error')
              })
        setDeviceName(handle.current.name)
        setStatus('streaming')
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e))
        setStatus('error')
      }
    },
    [onSample, stop],
  )

  const choose = useCallback(
    (k: SignalKind) => {
      setKind(k)
      // The simulator needs no permission, so it starts straight away. Bluetooth waits for a click.
      if (k === 'bluetooth') stop()
      else void start(k)
    },
    [start, stop],
  )

  // Start the default simulated source once, and clean up on unmount.
  useEffect(() => {
    void start('simulated')
    return () => handle.current?.stop()
  }, [start])

  const simulated = kind === 'simulated' ? (handle.current as SimulatedHandle | null) : null

  /** Start keeping every reading (for one study round). */
  const startRecording = useCallback(() => {
    recording.current = []
  }, [])
  /** Stop keeping readings and return them. */
  const stopRecording = useCallback((): SavedReading[] => {
    const out = recording.current ?? []
    recording.current = null
    return out
  }, [])

  return {
    kind,
    choose,
    connect: () => start(kind),
    status,
    deviceName,
    error,
    latest,
    samples,
    simulated,
    startRecording,
    stopRecording,
  }
}

export type Sensor = ReturnType<typeof useSensor>
