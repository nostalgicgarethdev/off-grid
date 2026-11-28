#!/usr/bin/env node
// Walk the paper slab payout order for a few marks: loser's capital, then insurance, then the winner is cut.
//   node examples/settle.mjs
import { CAPITAL, ENTRY, INSURANCE, pnl, settle } from '../src/core/index.ts'

const fills = [{ seq: 1, callsign: 'OG-DEMO', side: 'long', lots: 4, entry: ENTRY, at: 0 }]
console.log(`long 4 lots from ${ENTRY}. loser capital ${CAPITAL}, insurance ${INSURANCE}\n`)
console.log('mark   pnl      from loser   from insurance   cut from winner')
for (const mark of [104, 112, 118, 136]) {
  const s = settle(pnl(fills, mark))
  console.log(`${String(mark).padEnd(6)} ${String(s.raw).padEnd(8)} ${String(s.fromLoser).padEnd(12)} ${String(s.fromInsurance).padEnd(16)} ${s.cut}`)
}
