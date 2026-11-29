import { parseHeartRateMeasurement, type HeartRateSample } from './heartRate'

/** Where the adaptive condition's signal comes from. */
export type SignalKind = 'bluetooth' | 'simulated' | 'behaviour'

export const SIGNAL_LABEL: Record<SignalKind, string> = {
  bluetooth: 'Heart-rate strap (Bluetooth)',
  simulated: 'Simulated heart rate',
  behaviour: 'Play behaviour (no sensor)',
}

export const nowSeconds = () => performance.now() / 1000

// Minimal Web Bluetooth typings (not yet in TypeScript's DOM library).
interface BluetoothCharacteristic extends EventTarget {
  value?: DataView
  startNotifications(): Promise<BluetoothCharacteristic>
  stopNotifications(): Promise<BluetoothCharacteristic>
}
interface BluetoothDevice extends EventTarget {
  name?: string
  gatt?: {
    connected: boolean
    connect(): Promise<{
      getPrimaryService(s: string): Promise<{ getCharacteristic(c: string): Promise<BluetoothCharacteristic> }>
    }>
    disconnect(): void
  }
}
interface BluetoothApi {
  requestDevice(o: { filters: { services: string[] }[] }): Promise<BluetoothDevice>
}

export const bluetoothAvailable = () => 'bluetooth' in navigator

export interface SourceHandle {
  name: string
  stop(): void
}

/**
 * Connect to any standard Bluetooth heart-rate monitor (chest strap or watch
 * broadcasting the Heart Rate service). Needs Chrome or Edge, and must be
 * called from a click. `onEnd` runs if the device disconnects.
 */
export async function connectBluetooth(
  onSample: (s: HeartRateSample) => void,
  onEnd: (reason: string) => void,
): Promise<SourceHandle> {
  const bt = (navigator as Navigator & { bluetooth?: BluetoothApi }).bluetooth
  if (!bt) throw new Error('This browser has no Web Bluetooth. Use Chrome or Edge on desktop or Android.')
  const device = await bt.requestDevice({ filters: [{ services: ['heart_rate'] }] })
  const server = await device.gatt!.connect()
  const service = await server.getPrimaryService('heart_rate')
  const characteristic = await service.getCharacteristic('heart_rate_measurement')
  const onValue = () => {
    const v = characteristic.value
    if (!v) return
    try {
      const m = parseHeartRateMeasurement(new Uint8Array(v.buffer, v.byteOffset, v.byteLength))
      onSample({ t: nowSeconds(), bpm: m.bpm, contactSupported: m.contactSupported, contactDetected: m.contactDetected, rrMs: m.rrMs })
    } catch {
      // A malformed packet is dropped; the detector sees it as a missing sample.
    }
  }
  const onDisconnect = () => onEnd('Sensor disconnected')
  characteristic.addEventListener('characteristicvaluechanged', onValue)
  device.addEventListener('gattserverdisconnected', onDisconnect)
  await characteristic.startNotifications()
  return {
    name: device.name ?? 'Heart-rate monitor',
    stop() {
      characteristic.removeEventListener('characteristicvaluechanged', onValue)
      device.removeEventListener('gattserverdisconnected', onDisconnect)
      if (device.gatt?.connected) device.gatt.disconnect()
    },
  }
}

export interface SimulatedHandle extends SourceHandle {
  /** Start a heart-rate rise now (as if the player became aroused). */
  spike(): void
  /** Simulate the strap losing skin contact. */
  setDropout(on: boolean): void
}

/**
 * A plausible 1 Hz heart rate for demos and testing: a resting level with
 * slow drift and noise, and occasional rises of about 10 bpm lasting ~20 s.
 */
export function startSimulated(onSample: (s: HeartRateSample) => void, random = Math.random): SimulatedHandle {
  const start = nowSeconds()
  const resting = 70 + random() * 6
  let riseUntil = -Infinity
  let lastRiseEnd = start
  let dropout = false
  const tick = () => {
    const t = nowSeconds()
    // A new spontaneous rise roughly once a minute, at least 30 s after the last.
    if (t > riseUntil && t - lastRiseEnd > 30 && random() < 1 / 60) {
      riseUntil = t + 18 + random() * 8
      lastRiseEnd = riseUntil
    }
    const rising = t < riseUntil ? 11 : 0
    const noise = (random() + random() + random() - 1.5) * 1.6
    const bpm = Math.round(resting + 2 * Math.sin((t - start) / 40) + rising + noise)
    onSample({ t, bpm, contactSupported: true, contactDetected: !dropout, rrMs: [] })
  }
  const timer = setInterval(tick, 1000)
  return {
    name: 'Simulated heart rate',
    stop: () => clearInterval(timer),
    spike() {
      const t = nowSeconds()
      riseUntil = t + 22
      lastRiseEnd = riseUntil
    },
    setDropout(on: boolean) {
      dropout = on
    },
  }
}
