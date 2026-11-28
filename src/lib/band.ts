/** Simulated stations on the net. Fictional callsigns. Their frames are real bytes; the air they travel is not. */
import { MAP } from './worldmap'

export type Station = { call: string; city: string; lat: number; lon: number; mhz: number }
export const STATIONS: Station[] = [
  { call: 'OG-K7M', city: 'Reykjavik', lat: 64.1, lon: -21.9, mhz: 7.0398 },
  { call: 'OG-R2V', city: 'Lisbon', lat: 38.7, lon: -9.1, mhz: 7.0403 },
  { call: 'OG-T4N', city: 'Nairobi', lat: -1.3, lon: 36.8, mhz: 7.0401 },
  { call: 'OG-Z6A', city: 'Cape Town', lat: -33.9, lon: 18.4, mhz: 7.0397 },
  { call: 'OG-M3Q', city: 'Mumbai', lat: 19.1, lon: 72.9, mhz: 7.0404 },
  { call: 'OG-J8E', city: 'Sapporo', lat: 43.1, lon: 141.4, mhz: 7.0399 },
  { call: 'OG-V5L', city: 'Hobart', lat: -42.9, lon: 147.3, mhz: 7.0402 },
  { call: 'OG-B9C', city: 'Valparaiso', lat: -33.0, lon: -71.6, mhz: 7.0396 },
  { call: 'OG-W2H', city: 'Anchorage', lat: 61.2, lon: -149.9, mhz: 7.0405 },
  { call: 'OG-N6P', city: 'Halifax', lat: 44.6, lon: -63.6, mhz: 7.0401 },
]

/** Your station sits on a land dot picked from your callsign, so it stays put between visits. */
export function homeFor(call: string): { lat: number; lon: number } {
  let h = 2166136261
  for (const c of call) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  const land: [number, number][] = []
  MAP.rows.forEach((r, y) => {
    const lat = MAP.lat0 - y * MAP.step
    if (lat > 60 || lat < -45) return
    for (let x = 0; x < r.length; x++) if (r[x] === '1') land.push([lat, MAP.lon0 + MAP.step / 2 + x * MAP.step])
  })
  const [lat, lon] = land[Math.abs(h) % land.length]
  return { lat, lon }
}

export type LogKind = 'tx' | 'rx' | 'fill' | 'lost' | 'note'
export type LogLine = { id: number; at: number; call: string; kind: LogKind; text: string; mine?: boolean }

type Listener = (e: { kind: 'tx'; from: string; mine: boolean }) => void
const listeners = new Set<Listener>()
export function onBand(l: Listener) {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}
export function emitBand(e: { kind: 'tx'; from: string; mine: boolean }) {
  listeners.forEach((l) => l(e))
}
