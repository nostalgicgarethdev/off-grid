/** In-browser stand-in for the air. Nothing here leaves the page. */
export const NET_MHZ = 7.04
export const BAND_LO = 7.03
export const BAND_HI = 7.05

type Emitter = { mhz: number; amp: number; until: number }
const emitters: Emitter[] = []
let keyDown = false

export function setKey(on: boolean) {
  keyDown = on
}
export function pulse(ms: number, amp = 1, mhz = NET_MHZ) {
  emitters.push({ mhz, amp, until: performance.now() + ms })
}
export function live(now: number) {
  for (let i = emitters.length - 1; i >= 0; i--) if (emitters[i].until < now) emitters.splice(i, 1)
  const out = emitters.map((e) => ({ mhz: e.mhz, amp: e.amp }))
  if (keyDown) out.push({ mhz: NET_MHZ, amp: 1 })
  return out
}

/** Receiver offset from the net frequency, in Hz. */
export const offsetHz = (tuned: number) => Math.round((tuned - NET_MHZ) * 1e6)

/** Chance a shard is lost at a given offset. Close to the net is clean, far off is noise. */
export function lossChance(tuned: number) {
  const off = Math.abs(offsetHz(tuned))
  if (off <= 300) return 0.04
  if (off <= 900) return 0.3
  if (off <= 1800) return 0.62
  return 0.93
}

/** Heard pitch: the sidetone shifted by the tuning offset, like a real BFO. */
export const heardPitch = (tuned: number) => 680 - offsetHz(tuned) * 0.6

/** Rough S-meter from offset. */
export function sUnits(tuned: number) {
  const off = Math.abs(offsetHz(tuned))
  return Math.max(1, Math.round(9 - off / 300))
}
