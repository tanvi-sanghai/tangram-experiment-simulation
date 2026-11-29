import { bluetoothAvailable, SIGNAL_LABEL, type SignalKind } from './sources'
import type { Sensor } from './useSensor'

/** Choose and connect the adaptive condition's signal. */
export function SignalControls({ sensor }: { sensor: Sensor }) {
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
