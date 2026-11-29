/**
 * Heart-rate samples and the standard Bluetooth Heart Rate Measurement packet.
 * Ported from parse_heart_rate_measurement in the control app's
 * integrations/watch/watch_core.py.
 */

export interface HeartRateSample {
  /** Seconds, on a monotonic clock (performance.now() / 1000). */
  t: number
  bpm: number | null
  /** Whether the sensor can report skin contact at all. */
  contactSupported: boolean
  /** Skin contact, when supported; null when the sensor can't tell. */
  contactDetected: boolean | null
  rrMs: number[]
}

export interface HeartRateMeasurement {
  bpm: number
  format: 'uint8' | 'uint16'
  contactSupported: boolean
  contactDetected: boolean | null
  energyExpendedKj: number | null
  rrRaw1024: number[]
  rrMs: number[]
}

const RR_UNIT_SECONDS = 1 / 1024

/**
 * Decode a Heart Rate Measurement (0x2A37) notification. RR intervals are in
 * 1/1024 s units; Energy Expended, when flagged, sits before them and is skipped.
 */
export function parseHeartRateMeasurement(bytes: Uint8Array): HeartRateMeasurement {
  if (bytes.length < 2) throw new Error('Heart Rate Measurement must contain flags and a heart-rate value')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const flags = bytes[0]
  const uint16 = Boolean(flags & 0x01)
  const contactSupported = Boolean(flags & 0x04)
  const contactDetected = contactSupported ? Boolean(flags & 0x02) : null
  const energyPresent = Boolean(flags & 0x08)
  const rrPresent = Boolean(flags & 0x10)

  let i = 1
  const size = uint16 ? 2 : 1
  if (bytes.length < i + size) throw new Error('Heart Rate Measurement ends inside the heart-rate field')
  const bpm = uint16 ? view.getUint16(i, true) : bytes[i]
  i += size

  let energyExpendedKj: number | null = null
  if (energyPresent) {
    if (bytes.length < i + 2) throw new Error('Heart Rate Measurement ends inside Energy Expended')
    energyExpendedKj = view.getUint16(i, true)
    i += 2
  }

  if (rrPresent && (bytes.length - i) % 2) throw new Error('Heart Rate Measurement contains a partial RR-Interval')
  const rrRaw1024: number[] = []
  if (rrPresent) {
    for (; i < bytes.length; i += 2) rrRaw1024.push(view.getUint16(i, true))
  }

  return {
    bpm,
    format: uint16 ? 'uint16' : 'uint8',
    contactSupported,
    contactDetected,
    energyExpendedKj,
    rrRaw1024,
    rrMs: rrRaw1024.map((v) => v * 1000 * RR_UNIT_SECONDS),
  }
}
