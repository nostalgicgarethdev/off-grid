/** The tiny order grammar the morse key speaks. */
import type { Side } from './frame.ts'

/** Most lots one order may carry. */
export const MAX_LOTS = 25

/**
 * Parse keyed text into an order. Accepts "L 4", "LONG 4", "B 4", "S 2", "SHORT 12", "SELL 3".
 * Returns null when it does not read as a side plus 1 to 25 lots.
 */
export function parseOrder(text: string): { side: Side; lots: number } | null {
  const t = text.toUpperCase().replace(/\s+/g, ' ').trim()
  const m = t.match(/^(LONG|BUY|L|B|SHORT|SELL|S) ?(\d{1,2})$/)
  if (!m) return null
  const lots = parseInt(m[2], 10)
  if (lots < 1 || lots > MAX_LOTS) return null
  return { side: /^(L|B)/.test(m[1]) ? 'long' : 'short', lots }
}
