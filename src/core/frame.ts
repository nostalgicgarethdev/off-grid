/**
 * The order frame: one perps order packed into exactly 300 bytes.
 *
 * The 300-byte size matches the radio frame in the Bunkercoin walkthrough. The field layout
 * below is this project's own. Integers are big-endian. The last four bytes are a CRC-32 of
 * everything before them, so a single flipped bit is caught on the far side.
 */
import { crc32 } from './crc32.ts'

export const FRAME_BYTES = 300
export const MAGIC = 'OGP1'
/** Room for the morse the operator keyed, kept inside the frame as the audit trail. */
export const MORSE_MAX = 200

export type Side = 'long' | 'short'

export type Order = {
  /** Per-station sequence number, 16 bits. */
  seq: number
  /** Unix seconds when the order was packed. */
  time: number
  /** Station callsign, up to 8 ASCII characters. */
  callsign: string
  /** Market (slab) id, 0 to 255. */
  market: number
  side: Side
  /** Size in lots, 16 bits. */
  lots: number
  /** Random 32-bit value so identical orders never share a frame. */
  nonce: number
  /** The morse as keyed, for example ".-.. / ....-". */
  morse: string
}

export type Field = { key: string; label: string; start: number; end: number }

/** Byte layout, in order. `end` is exclusive. */
export const FIELDS: Field[] = [
  { key: 'magic', label: 'Magic', start: 0, end: 4 },
  { key: 'ver', label: 'Version', start: 4, end: 5 },
  { key: 'type', label: 'Type', start: 5, end: 6 },
  { key: 'seq', label: 'Sequence', start: 6, end: 8 },
  { key: 'time', label: 'Time', start: 8, end: 12 },
  { key: 'call', label: 'Callsign', start: 12, end: 20 },
  { key: 'market', label: 'Market', start: 20, end: 21 },
  { key: 'side', label: 'Side', start: 21, end: 22 },
  { key: 'lots', label: 'Lots', start: 22, end: 24 },
  { key: 'mlen', label: 'Morse length', start: 24, end: 26 },
  { key: 'morse', label: 'Morse, as keyed', start: 26, end: 226 },
  { key: 'nonce', label: 'Nonce', start: 226, end: 230 },
  { key: 'pad', label: 'Padding', start: 230, end: 296 },
  { key: 'crc', label: 'CRC-32', start: 296, end: 300 },
]

/** Which field a byte offset belongs to. */
export function fieldAt(i: number): Field {
  return FIELDS.find((f) => i >= f.start && i < f.end) ?? FIELDS[FIELDS.length - 1]
}

const ascii = (s: string) => Uint8Array.from([...s].map((c) => c.charCodeAt(0) & 0x7f))

/** Pack an order into a 300-byte frame and seal it with a CRC-32. */
export function encodeFrame(o: Order): Uint8Array {
  const b = new Uint8Array(FRAME_BYTES)
  const v = new DataView(b.buffer)
  b.set(ascii(MAGIC), 0)
  b[4] = 1 // version
  b[5] = 0x02 // type: order
  v.setUint16(6, o.seq & 0xffff)
  v.setUint32(8, o.time >>> 0)
  b.set(ascii(o.callsign.toUpperCase().padEnd(8, ' ').slice(0, 8)), 12)
  b[20] = o.market & 0xff
  b[21] = o.side === 'long' ? 0x4c : 0x53 // 'L' or 'S'
  v.setUint16(22, o.lots)
  const m = ascii(o.morse.slice(0, MORSE_MAX))
  v.setUint16(24, m.length)
  b.set(m, 26)
  v.setUint32(226, o.nonce >>> 0)
  v.setUint32(296, crc32(b.subarray(0, 296)))
  return b
}

export type DecodeResult = { ok: true; order: Order; crc: number } | { ok: false; error: string }

/** Read a frame back. Checks length, magic, CRC and the side byte; never throws on bad input. */
export function decodeFrame(b: Uint8Array): DecodeResult {
  if (b.length !== FRAME_BYTES) return { ok: false, error: `Expected 300 bytes, got ${b.length}.` }
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const magic = String.fromCharCode(...b.subarray(0, 4))
  if (magic !== MAGIC) return { ok: false, error: 'Magic bytes do not read OGP1.' }
  const crc = v.getUint32(296)
  if (crc !== crc32(b.subarray(0, 296))) return { ok: false, error: 'CRC-32 does not match. The frame was damaged.' }
  const side = b[21] === 0x4c ? 'long' : b[21] === 0x53 ? 'short' : null
  if (!side) return { ok: false, error: 'Side byte is not L or S.' }
  const mlen = Math.min(MORSE_MAX, v.getUint16(24))
  return {
    ok: true,
    crc,
    order: {
      seq: v.getUint16(6),
      time: v.getUint32(8),
      callsign: String.fromCharCode(...b.subarray(12, 20)).trim(),
      market: b[20],
      side,
      lots: v.getUint16(22),
      morse: String.fromCharCode(...b.subarray(26, 26 + mlen)),
      nonce: v.getUint32(226),
    },
  }
}

/** Bytes to lowercase hex. */
export const toHex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('')

/** Hex to bytes. Ignores whitespace and separators; returns null on an odd number of digits. */
export function fromHex(s: string): Uint8Array | null {
  const clean = s.replace(/[^0-9a-f]/gi, '')
  if (clean.length % 2) return null
  const out = new Uint8Array(clean.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16)
  return out
}
