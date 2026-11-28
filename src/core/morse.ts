/**
 * Morse: text <-> dits and dahs, plus the keying timings the site uses.
 *
 * Notation: "." is a dit, "-" a dah, a space separates letters and " / " separates words.
 * The straight key sends a 680 Hz sidetone (see SIDETONE_HZ); the audio itself lives in the UI layer.
 */

/** ITU morse for letters, digits and common punctuation. */
export const MORSE_MAP: Record<string, string> = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.',
  G: '--.', H: '....', I: '..', J: '.---', K: '-.-', L: '.-..',
  M: '--', N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.',
  S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-',
  Y: '-.--', Z: '--..',
  '0': '-----', '1': '.----', '2': '..---', '3': '...--', '4': '....-',
  '5': '.....', '6': '-....', '7': '--...', '8': '---..', '9': '----.',
  '.': '.-.-.-', ',': '--..--', '?': '..--..', "'": '.----.',
  '!': '-.-.--', '/': '-..-.', '(': '-.--.', ')': '-.--.-',
  '&': '.-...', ':': '---...', ';': '-.-.-.', '=': '-...-',
  '+': '.-.-.', '-': '-....-', _: '..--.-', '"': '.-..-.',
  $: '...-..-', '@': '.--.-.',
}

/** Reverse lookup: ".-.." -> "L". */
export const MORSE_REV: Record<string, string> = Object.fromEntries(
  Object.entries(MORSE_MAP).map(([k, v]) => [v, k]),
)

/** The tone the key plays, in Hz. */
export const SIDETONE_HZ = 680

/** One dit, in milliseconds. A dah is three units, a letter gap three, a word gap seven. */
export const UNIT_MS = 85

/** A key press shorter than this many units is a dit, anything longer is a dah. */
export const DAH_THRESHOLD_UNITS = 2.2

/** Longest text we will encode, matching the frame's morse field budget. */
export const MAX_TEXT = 60

/** Classify a straight-key press by how long it was held. */
export function classifyPress(heldMs: number, unitMs = UNIT_MS): '.' | '-' {
  return heldMs < unitMs * DAH_THRESHOLD_UNITS ? '.' : '-'
}

/** Text to morse. Unknown characters are dropped. "L 4" -> ".-.. / ....-". */
export function textToMorse(raw: string): string {
  const words = raw.toUpperCase().slice(0, MAX_TEXT).split(/\s+/).filter(Boolean)
  return words
    .map((w) =>
      [...w]
        .map((ch) => MORSE_MAP[ch] || '')
        .filter(Boolean)
        .join(' '),
    )
    .filter(Boolean)
    .join(' / ')
}

/** Morse to text. Unknown symbols decode as "?". ".-.. / ....-" -> "L 4". */
export function morseToText(morse: string): string {
  return morse
    .trim()
    .split(/\s*\/\s*/)
    .map((word) =>
      word
        .trim()
        .split(/\s+/)
        .map((sym) => MORSE_REV[sym] || '?')
        .join(''),
    )
    .join(' ')
}

/**
 * The on/off schedule for a morse string, in milliseconds. `on` is a tone, `off` is silence.
 * Handy for playing a message back or drawing a waterfall trace.
 */
export function morseSchedule(code: string, unitMs = UNIT_MS): { on: boolean; ms: number }[] {
  const out: { on: boolean; ms: number }[] = []
  const words = code.trim().split(/\s+\/\s+/)
  words.forEach((word, w) => {
    const letters = word.split(/\s+/).filter(Boolean)
    letters.forEach((letter, l) => {
      ;[...letter].forEach((sym, i) => {
        out.push({ on: true, ms: sym === '.' ? unitMs : unitMs * 3 })
        if (i < letter.length - 1) out.push({ on: false, ms: unitMs })
      })
      if (l < letters.length - 1) out.push({ on: false, ms: unitMs * 3 })
    })
    if (w < words.length - 1) out.push({ on: false, ms: unitMs * 7 })
  })
  return out
}
