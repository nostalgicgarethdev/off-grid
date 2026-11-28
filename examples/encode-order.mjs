#!/usr/bin/env node
// Key an order in morse, pack it into a 300-byte frame, cut it into 12 Reed-Solomon shards,
// drop 8 at random and rebuild it. No browser, no network.
//
//   node examples/encode-order.mjs            # keys "L 4"
//   node examples/encode-order.mjs "S 12"     # any order: L/S plus 1 to 25 lots
//   node examples/encode-order.mjs "L 4" 8    # drop a different number of shards (0 to 12)
import { randomBytes, randomInt } from 'node:crypto'
import {
  N, K, decode, decodeFrame, encode, encodeFrame, fieldAt, morseToText, parseOrder, textToMorse, toHex,
} from '../src/core/index.ts'

const text = process.argv[2] ?? 'L 4'
const drop = Math.min(N, Math.max(0, Number(process.argv[3] ?? 8)))

const parsed = parseOrder(text)
if (!parsed) {
  console.error(`"${text}" is not an order. Try "L 4" (long four) or "S 2" (short two).`)
  process.exit(1)
}

// 1. key it
const morse = textToMorse(text)
console.log(`1. morse      ${morse}   (reads back as "${morseToText(morse)}", sidetone 680 Hz)`)

// 2. frame it
const frame = encodeFrame({
  seq: 1,
  time: Math.floor(Date.now() / 1000),
  callsign: 'OG-DEMO',
  market: 88,
  side: parsed.side,
  lots: parsed.lots,
  nonce: randomBytes(4).readUInt32BE(),
  morse,
})
console.log(`2. frame      ${frame.length} bytes`)
const hex = toHex(frame)
for (let i = 0; i < hex.length; i += 60) console.log(`              ${hex.slice(i, i + 60)}`)
console.log(`              side byte 21 = 0x${frame[21].toString(16)} (${fieldAt(21).label}), CRC-32 = ${hex.slice(-8)}`)

// 3. cut it into shards
const shards = encode(frame)
console.log(`3. shards     ${N} total: D0..D${K - 1} carry the frame, P0..P${N - K - 1} are parity`)

// 4. lose some on the way through
const lost = new Set()
while (lost.size < drop) lost.add(randomInt(N))
const heard = shards.map((s, i) => (lost.has(i) ? null : s))
const name = (i) => (i < K ? `D${i}` : `P${i - K}`)
console.log(`4. the air    dropped ${drop}: ${[...lost].sort((a, b) => a - b).map(name).join(' ') || 'none'}`)
console.log(`              heard ${N - drop}: ${heard.map((s, i) => (s ? name(i) : null)).filter(Boolean).join(' ')}`)

// 5. rebuild
const rebuilt = decode(heard, frame.length)
if (!rebuilt) {
  console.log(`5. rebuild    failed. Only ${N - drop} shards arrived and ${K} are needed.`)
  process.exit(2)
}
const result = decodeFrame(rebuilt.data)
console.log(`5. rebuild    from ${rebuilt.used.map(name).join(', ')}`)
if (!result.ok) {
  console.log(`              ${result.error}`)
  process.exit(3)
}
const o = result.order
console.log(`              CRC good. ${o.side} ${o.lots} lot(s) on slab ${o.market}, from ${o.callsign}, keyed ${o.morse}`)
console.log(`              identical to the original frame: ${toHex(rebuilt.data) === hex}`)
