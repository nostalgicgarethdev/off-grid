import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  CAPITAL, FRAME_BYTES, INSURANCE, K, N, classifyPress, crc32, decode, decodeFrame, encode, encodeFrame,
  fieldAt, fromHex, morseSchedule, morseToText, parseOrder, pnl, settle, textToMorse, toHex,
  type Fill, type Order,
} from '../src/core/index.ts'

const order = (over: Partial<Order> = {}): Order => ({
  seq: 7, time: 1_795_000_000, callsign: 'OG-K7M', market: 88, side: 'long', lots: 4,
  nonce: 0x5eed0f1d, morse: textToMorse('L 4'), ...over,
})

test('morse round-trips and matches the ITU table', () => {
  assert.equal(textToMorse('L 4'), '.-.. / ....-')
  assert.equal(morseToText('.-.. / ....-'), 'L 4')
  assert.equal(morseToText(textToMorse('SHORT 12')), 'SHORT 12')
  assert.equal(morseToText('.-.. / ......-'), 'L ?')
})

test('key timing: short press is a dit, long press is a dah', () => {
  assert.equal(classifyPress(60), '.')
  assert.equal(classifyPress(300), '-')
  const total = morseSchedule('.-').reduce((s, x) => s + x.ms, 0)
  assert.equal(total, 85 + 85 + 255) // dit, gap, dah
})

test('order grammar', () => {
  assert.deepEqual(parseOrder('L 4'), { side: 'long', lots: 4 })
  assert.deepEqual(parseOrder('short12'), { side: 'short', lots: 12 })
  assert.equal(parseOrder('L 0'), null)
  assert.equal(parseOrder('L 26'), null)
  assert.equal(parseOrder('hello'), null)
})

test('crc32 matches the standard check value', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926)
})

test('frame is exactly 300 bytes and decodes back to the same order', () => {
  const o = order()
  const f = encodeFrame(o)
  assert.equal(f.length, FRAME_BYTES)
  assert.equal(String.fromCharCode(...f.subarray(0, 4)), 'OGP1')
  const r = decodeFrame(f)
  assert.ok(r.ok)
  if (r.ok) assert.deepEqual(r.order, o)
})

test('frame layout: field offsets line up with the bytes', () => {
  const f = encodeFrame(order())
  assert.equal(fieldAt(21).key, 'side')
  assert.equal(f[21], 'L'.charCodeAt(0))
  assert.equal(fieldAt(299).key, 'crc')
  assert.equal(fromHex(toHex(f))!.length, 300)
})

test('a single flipped bit is rejected by the CRC', () => {
  const f = encodeFrame(order())
  for (const i of [0, 21, 30, 150, 250, 299]) {
    const bad = f.slice()
    bad[i] ^= 0x01
    assert.equal(decodeFrame(bad).ok, false, `byte ${i}`)
  }
  assert.equal(decodeFrame(f.subarray(0, 299)).ok, false)
})

test('Reed-Solomon: any 4 of 12 shards rebuild the frame', () => {
  const f = encodeFrame(order())
  const shards = encode(f)
  assert.equal(shards.length, N)
  assert.equal(K, 4)
  // Every one of the C(12,4) = 495 ways to keep four shards must rebuild the frame.
  let combos = 0
  for (let a = 0; a < N; a++) for (let b = a + 1; b < N; b++) for (let c = b + 1; c < N; c++) for (let d = c + 1; d < N; d++) {
    const heard: (Uint8Array | null)[] = Array(N).fill(null)
    for (const i of [a, b, c, d]) heard[i] = shards[i]
    const r = decode(heard, f.length)
    assert.ok(r, `shards ${a},${b},${c},${d}`)
    assert.deepEqual(r!.data, f)
    combos++
  }
  assert.equal(combos, 495)
})

test('Reed-Solomon: three shards are not enough', () => {
  const shards = encode(encodeFrame(order()))
  const heard: (Uint8Array | null)[] = Array(N).fill(null)
  heard[1] = shards[1]; heard[5] = shards[5]; heard[11] = shards[11]
  assert.equal(decode(heard, FRAME_BYTES), null)
})

test('the first four shards are the data itself (systematic code)', () => {
  const f = encodeFrame(order())
  const joined = new Uint8Array(300)
  encode(f).slice(0, K).forEach((s, i) => joined.set(s, i * 75))
  assert.deepEqual(joined, f)
})

test('slab settlement follows the percolator payout order', () => {
  // Small win: the loser's capital covers it, nothing from insurance, nothing cut.
  let s = settle(10_000)
  assert.deepEqual([s.fromLoser, s.fromInsurance, s.cut], [10_000, 0, 0])
  // Past the loser's capital: insurance pays next.
  s = settle(CAPITAL + 5_000)
  assert.deepEqual([s.fromLoser, s.fromInsurance, s.cut], [CAPITAL, 5_000, 0])
  // Past capital plus insurance: the rest is cut from the winner, never borrowed.
  s = settle(CAPITAL + INSURANCE + 9_000)
  assert.deepEqual([s.fromLoser, s.fromInsurance, s.cut], [CAPITAL, INSURANCE, 9_000])
  assert.equal(s.paid, CAPITAL + INSURANCE)
  // Losses are symmetric in size.
  assert.equal(settle(-10_000).win, 10_000)
  assert.equal(settle(-10_000).youLose, true)
})

test('pnl: longs gain when the mark rises, shorts when it falls', () => {
  const fills: Fill[] = [
    { seq: 1, callsign: 'A', side: 'long', lots: 4, entry: 100, at: 0 },
    { seq: 2, callsign: 'A', side: 'short', lots: 2, entry: 100, at: 0 },
  ]
  assert.equal(pnl(fills, 112), (4 - 2) * 12 * 1000)
  assert.equal(pnl(fills, 90), (4 - 2) * -10 * 1000)
})
