/**
 * Paper slab: the settlement rule behind the desk, with no wallet and no chain.
 *
 * It follows the percolator payout order. When the mark moves, a winner is paid
 *   1. from the loser's capital first,
 *   2. then from the insurance well,
 *   3. and whatever is still owed is cut from the winner. It is never borrowed or minted.
 * Numbers here are paper atoms for the demo.
 */

/** Entry price a fresh slab starts at. */
export const ENTRY = 100
/** One crank may move the mark at most this many points. */
export const CAP = 6
/** Paper atoms of PnL per lot per point. */
export const UNIT = 1_000
/** The loser's capital on the paper slab. */
export const CAPITAL = 40_000
/** The insurance well. */
export const INSURANCE = 15_000
export const MARK_MIN = 64
export const MARK_MAX = 136

export type Fill = {
  seq: number
  callsign: string
  side: 'long' | 'short'
  lots: number
  entry: number
  /** Unix milliseconds when the fill landed. */
  at: number
  /** True for fills from your own callsign, which is what the PnL panel counts. */
  mine?: boolean
}

/** Net PnL of a set of fills at a given mark. Longs gain when the mark rises, shorts when it falls. */
export function pnl(fills: Fill[], mark: number): number {
  return fills.reduce((s, f) => s + (f.side === 'long' ? 1 : -1) * f.lots * (mark - f.entry) * UNIT, 0)
}

export type Settlement = {
  raw: number
  /** What the winner is owed. */
  win: number
  /** Paid out of the loser's capital. */
  fromLoser: number
  /** Paid out of the insurance well. */
  fromInsurance: number
  /** fromLoser + fromInsurance. */
  paid: number
  /** The shortfall cut from the winner. */
  cut: number
  youWin: boolean
  youLose: boolean
}

/** Settle a PnL number through the payout order: loser's capital, then insurance, then cut the winner. */
export function settle(raw: number): Settlement {
  const win = Math.abs(raw)
  const fromLoser = Math.min(win, CAPITAL)
  const fromInsurance = Math.min(Math.max(0, win - fromLoser), INSURANCE)
  const paid = fromLoser + fromInsurance
  return { raw, win, fromLoser, fromInsurance, paid, cut: win - paid, youWin: raw > 0, youLose: raw < 0 }
}

/** Clamp n into [lo, hi]. The desk uses it to hold a requested mark within CAP points of the anchor. */
export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
/** Format a paper amount with thousands separators. */
export const fmt = (n: number) => new Intl.NumberFormat('en-US').format(Math.round(n))
