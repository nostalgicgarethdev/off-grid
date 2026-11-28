import { useCallback, useEffect, useRef, useState } from 'react'
import { UNIT_MS as UNIT, classifyPress, morseToText, textToMorse } from '../core/morse.ts'
import { beep, hold, sleep } from '../lib/audio'
import { setKey } from '../lib/air'
import { parseOrder } from '../core/order.ts'

const PRESETS = ['L 4', 'S 2', 'L 9', 'S 6']

export function MorseKey({ morse, setMorse, busy }: { morse: string; setMorse: (m: string) => void; busy: boolean }) {
  const [cur, setCur] = useState('')
  const [lamp, setLamp] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [typed, setTyped] = useState('')
  const stopTone = useRef<null | (() => void)>(null)
  const downAt = useRef(0)
  const timers = useRef<number[]>([])
  const curRef = useRef('')
  const morseRef = useRef(morse)
  morseRef.current = morse
  const abort = useRef(false)

  const clearTimers = () => {
    timers.current.forEach((t) => clearTimeout(t))
    timers.current = []
  }

  const commitLetter = useCallback(() => {
    if (!curRef.current) return
    const m = morseRef.current
    const next = m && !m.endsWith(' / ') ? `${m} ${curRef.current}` : `${m}${curRef.current}`
    curRef.current = ''
    setCur('')
    setMorse(next)
  }, [setMorse])

  const commitWord = useCallback(() => {
    const m = morseRef.current
    if (m && !m.endsWith(' / ')) setMorse(`${m} / `)
  }, [setMorse])

  const down = useCallback(async () => {
    if (busy || playing || downAt.current) return
    clearTimers()
    downAt.current = performance.now()
    setLamp(true)
    setKey(true)
    stopTone.current = await hold()
    if (!downAt.current) {
      stopTone.current?.()
      stopTone.current = null
    }
  }, [busy, playing])

  const up = useCallback(() => {
    if (!downAt.current) return
    const held = performance.now() - downAt.current
    downAt.current = 0
    setLamp(false)
    setKey(false)
    stopTone.current?.()
    stopTone.current = null
    const sym = classifyPress(held)
    curRef.current += sym
    setCur(curRef.current)
    timers.current.push(window.setTimeout(commitLetter, UNIT * 4))
    timers.current.push(window.setTimeout(commitWord, UNIT * 10))
  }, [commitLetter, commitWord])

  useEffect(() => () => clearTimers(), [])

  const play = useCallback(
    async (code: string, fresh = true) => {
      abort.current = false
      setPlaying(true)
      clearTimers()
      curRef.current = ''
      setCur('')
      let built = fresh ? '' : morseRef.current
      setMorse(built)
      const words = code.split(' / ')
      for (let w = 0; w < words.length; w++) {
        const letters = words[w].split(' ').filter(Boolean)
        for (let l = 0; l < letters.length; l++) {
          let letter = ''
          for (const s of letters[l]) {
            if (abort.current) break
            const ms = s === '.' ? UNIT : UNIT * 3
            setLamp(true)
            setKey(true)
            void beep(ms)
            await sleep(ms)
            setLamp(false)
            setKey(false)
            letter += s
            curRef.current = letter
            setCur(letter)
            await sleep(UNIT)
          }
          built = built && !built.endsWith(' / ') ? `${built} ${letter}` : `${built}${letter}`
          curRef.current = ''
          setCur('')
          setMorse(built)
          await sleep(UNIT * 2)
        }
        if (w < words.length - 1) {
          built += ' / '
          setMorse(built)
          await sleep(UNIT * 4)
        }
      }
      setPlaying(false)
    },
    [setMorse],
  )

  const [kbd, setKbd] = useState(false)
  const queue = useRef<string[]>([])
  const running = useRef(false)
  const pump = useCallback(async () => {
    if (running.current) return
    running.current = true
    while (queue.current.length) {
      const ch = queue.current.shift()!
      if (ch === ' ') {
        const m = morseRef.current
        if (m && !m.endsWith(' / ')) {
          morseRef.current = `${m} / `
          setMorse(morseRef.current)
        }
        continue
      }
      const code = textToMorse(ch)
      if (!code) continue
      const before = morseRef.current
      await play(code, false)
      morseRef.current = before && !before.endsWith(' / ') ? `${before} ${code}` : `${before}${code}`
    }
    running.current = false
  }, [play, setMorse])
  useEffect(() => {
    if (!kbd) return
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (el && /INPUT|TEXTAREA|SELECT/.test(el.tagName)) return
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return
      if (e.key === 'Escape') return setKbd(false)
      if (e.key === 'Backspace') {
        e.preventDefault()
        queue.current = []
        const m = morseRef.current.replace(/\s*\/\s*$/, '')
        const cut = m.lastIndexOf(' ')
        morseRef.current = cut > 0 ? m.slice(0, cut).replace(/\s*\/$/, '').trimEnd() : ''
        setMorse(morseRef.current)
        return
      }
      const ch = e.key.length === 1 ? e.key.toUpperCase() : ''
      if (!/^[A-Z0-9 ]$/.test(ch)) return
      e.preventDefault()
      if (queue.current.length < 12) queue.current.push(ch)
      void pump()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [kbd, pump, setMorse])

  const clear = () => {
    queue.current = []
    abort.current = true
    clearTimers()
    curRef.current = ''
    setCur('')
    setMorse('')
  }

  const shown = `${morse}${cur ? (morse && !morse.endsWith(' / ') ? ' ' : '') + cur : ''}`
  const text = morseToText(morse.replace(/\s*\/\s*$/, ''))
  const order = parseOrder(text)

  return (
    <div className="card keycard">
      <div className="card-head">
        <span className="label">Morse key</span>
        <button className={`toggle ${kbd ? 'on' : ''}`} onClick={() => setKbd((k) => !k)} aria-pressed={kbd} data-testid="kbd">
          <i />
          Keyboard keyer
        </button>
      </div>

      <div className="keywrap">
        <button
          className={`key ${lamp ? 'down' : ''}`}
          aria-label="Straight key. Press and hold for a dah, tap for a dit. Space bar works when focused."
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            void down()
          }}
          onPointerUp={up}
          onPointerCancel={up}
          onKeyDown={(e) => {
            if (e.code === 'Space' && !e.repeat) {
              e.preventDefault()
              void down()
            }
          }}
          onKeyUp={(e) => {
            if (e.code === 'Space') {
              e.preventDefault()
              up()
            }
          }}
          disabled={busy || playing}
        >
          <span className="key-dots" aria-hidden="true" />
          <span className="key-cap">{lamp ? 'Keying' : 'Hold to key'}</span>
        </button>
        <div className="tape" aria-live="polite">
          <div className="label mute">On the tape</div>
          <div className="symbols" data-testid="morse">{shown || <span className="mute hint">Waiting for a dit</span>}</div>
          <div className="decoded">
            <span className="label mute">Reads</span>
            <span className="read" data-testid="reads">{text || ' '}</span>
          </div>
          <div className={`grammar small ${order ? 'ok' : ''}`}>
            {order
              ? `${order.side === 'long' ? 'Long' : 'Short'} ${order.lots} lot${order.lots > 1 ? 's' : ''} on slab 88.`
              : kbd
                ? 'Keyboard keyer on. Type L, space, 4. Backspace removes a letter, Esc turns it off.'
                : 'Key L or S, a word gap, then lots. L 4 is long four.'}
          </div>
        </div>
      </div>

      <div className="presets">
        {PRESETS.map((p) => (
          <button key={p} className="pill" disabled={busy || playing} onClick={() => play(textToMorse(p))}>
            {p}
          </button>
        ))}
        <form
          className="typed"
          onSubmit={(e) => {
            e.preventDefault()
            if (typed.trim()) void play(textToMorse(typed))
          }}
        >
          <input
            value={typed}
            onChange={(e) => setTyped(e.target.value.toUpperCase().slice(0, 12))}
            placeholder="Or type it"
            aria-label="Type an order and the site keys it in morse"
          />
          <button className="pill" disabled={busy || playing || !typed.trim()}>Key</button>
        </form>
        <button className="link" onClick={clear} disabled={busy}>Clear</button>
      </div>
    </div>
  )
}
