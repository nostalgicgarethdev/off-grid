import { useCallback, useEffect, useRef, useState } from 'react'
import { DotField, Mark } from './components/DotField'
import { MorseKey } from './components/MorseKey'
import { Radio } from './components/Radio'
import { FrameView, type ShardState } from './components/FrameView'
import { SlabDesk } from './components/SlabDesk'
import { morseToText, textToMorse } from './core/morse.ts'
import { BandMap } from './components/BandMap'
import { StationLog } from './components/StationLog'
import { QslModal, type QslData } from './components/Qsl'
import { TokenCa } from './components/TokenCa'
import { STATIONS, emitBand, homeFor, type LogLine, type LogKind } from './lib/band'
import { NET_MHZ } from './lib/air'
import { decodeFrame, encodeFrame, type DecodeResult } from './core/frame.ts'
import { parseOrder } from './core/order.ts'
import { N, decode, encode } from './core/reedSolomon.ts'
import { heardPitch, lossChance, pulse } from './lib/air'
import { beep, hiss, sleep, setListening, listening } from './lib/audio'
import { CAP, ENTRY, clamp, type Fill } from './core/slab.ts'

const STEPS = ['Keyed', 'Framed', 'On the air', 'Rebuilt', 'Filled'] as const

function callsign() {
  try {
    const saved = localStorage.getItem('og-call')
    if (saved) return saved
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
    const c = `OG-${Array.from({ length: 3 }, () => abc[Math.floor(Math.random() * abc.length)]).join('')}`
    localStorage.setItem('og-call', c)
    return c
  } catch {
    return 'OG-7K2'
  }
}

export default function App() {
  if (typeof location !== 'undefined' && location.hash === '#logo') return <LogoOnly />
  return <Site />
}

function LogoOnly() {
  const transparent = new URLSearchParams(location.search).has('clear')
  if (transparent) document.documentElement.classList.add('clear-page')
  return (
    <div className={`logo-only ${transparent ? 'clear' : ''}`}>
      <div id="logo" className="logo-tile">
        <DotField still px={transparent ? 1024 : 860} />
      </div>
    </div>
  )
}

function Site() {
  const [call] = useState(callsign)
  const [morse, setMorse] = useState('')
  const [tuned, setTuned] = useState(7.0402)
  const [frame, setFrame] = useState<Uint8Array | null>(null)
  const [shards, setShards] = useState<ShardState[]>(Array(N).fill('idle'))
  const [used, setUsed] = useState<number[]>([])
  const [result, setResult] = useState<DecodeResult | null>(null)
  const [stage, setStage] = useState(-1)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [fills, setFills] = useState<Fill[]>([])
  const [mark, setMark] = useState(ENTRY)
  const [attempt, setAttempt] = useState(ENTRY)
  const seq = useRef(0)
  const lastFill = useRef<Fill | null>(null)
  const [home] = useState(() => homeFor(call))
  const [log, setLog] = useState<LogLine[]>([])
  const [qsl, setQsl] = useState<QslData | null>(null)
  const [listen, setListen] = useState(false)
  const meta = useRef(new Map<number, { crc: string; morse: string; heard: number }>())
  const logId = useRef(0)
  const live = useRef({ mark: ENTRY, attempt: ENTRY, tuned: 7.0402 })
  live.current = { mark, attempt, tuned }
  const addLog = useCallback((call: string, kind: LogKind, text: string, mine = false) => {
    setLog((prev) => [{ id: ++logId.current, at: Date.now(), call, kind, text, mine }, ...prev].slice(0, 40))
  }, [])

  // simulated band: other stations key orders every few seconds
  useEffect(() => {
    let timer = 0
    let bandSeq = 0
    const tick = () => {
      timer = window.setTimeout(tick, 5200 + Math.random() * 5600)
      if (document.hidden) return
      const st = STATIONS[Math.floor(Math.random() * STATIONS.length)]
      const side = Math.random() < 0.5 ? 'long' : 'short'
      const lots = 1 + Math.floor(Math.random() * 5)
      const morse = textToMorse(`${side === 'long' ? 'L' : 'S'} ${lots}`)
      const frame = encodeFrame({ seq: ++bandSeq, time: Math.floor(Date.now() / 1000), callsign: st.call, market: 88, side, lots, nonce: crypto.getRandomValues(new Uint32Array(1))[0], morse })
      emitBand({ kind: 'tx', from: st.call, mine: false })
      addLog(st.call, 'tx', `${st.city} · ${side === 'long' ? 'L' : 'S'} ${lots} · 12 shards out`)
      const { tuned: tn } = live.current
      const loss = lossChance(NET_MHZ + (tn - st.mhz))
      const pitch = 680 - (st.mhz - tn) * 1e6 * 0.6
      const pieces = encode(frame).map((x) => (Math.random() >= loss ? x : null))
      for (let i = 0; i < N; i++) {
        window.setTimeout(() => {
          pulse(110, 0.75, st.mhz)
          if (listening && pieces[i] && pitch > 150 && pitch < 2400) void beep(80, pitch, 0.035)
        }, i * 150)
      }
      window.setTimeout(() => {
        const heardN = pieces.filter(Boolean).length
        const back = decode(pieces, frame.length)
        const r = back ? decodeFrame(back.data) : null
        if (!r || !r.ok) {
          addLog(st.call, 'lost', `heard ${heardN} of 12 · not enough to rebuild`)
          return
        }
        const { mark: mk, attempt: at } = live.current
        const entry = clamp(at, mk - CAP, mk + CAP)
        setFills((prev) => [...prev, { seq: r.order.seq, callsign: st.call, side: r.order.side, lots: r.order.lots, entry, at: Date.now() }].slice(-60))
        addLog(st.call, 'fill', `heard ${heardN}/12 · crc ${r.crc.toString(16).padStart(8, '0')} · filled ${r.order.side} ${r.order.lots} at ${entry}`)
      }, N * 150 + 400)
    }
    timer = window.setTimeout(tick, 2400)
    return () => clearTimeout(timer)
  }, [addLog])

  // scroll-linked reveals
  useEffect(() => {
    const els = document.querySelectorAll('.reveal')
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      els.forEach((el) => el.classList.add('in'))
      return
    }
    const io = new IntersectionObserver(
      (es) => es.forEach((e) => e.isIntersecting && (e.target.classList.add('in'), io.unobserve(e.target))),
      { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
    )
    els.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [])

  const text = morseToText(morse.replace(/\s*\/\s*$/, ''))
  const order = parseOrder(text)

  useEffect(() => {
    if (!busy) setStage(order ? 0 : -1)
  }, [order?.side, order?.lots, busy]) // eslint-disable-line react-hooks/exhaustive-deps

  const transmit = useCallback(async () => {
    if (!order || busy) return
    setBusy(true)
    setNote('')
    setUsed([])
    setResult(null)
    const o = {
      seq: ++seq.current,
      time: Math.floor(Date.now() / 1000),
      callsign: call,
      market: 88,
      side: order.side,
      lots: order.lots,
      nonce: crypto.getRandomValues(new Uint32Array(1))[0],
      morse: morse.replace(/\s*\/\s*$/, ''),
    }
    const f = encodeFrame(o)
    setFrame(f)
    setStage(1)
    setShards(Array(N).fill('idle'))
    document.getElementById('frame')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    await sleep(700)
    setStage(2)
    emitBand({ kind: 'tx', from: call, mine: true })
    addLog(call, 'tx', `${order.side === 'long' ? 'L' : 'S'} ${order.lots} · 12 shards out`, true)
    const pieces = encode(f)
    const loss = lossChance(tuned)
    const pitch = heardPitch(tuned)
    const heard: (Uint8Array | null)[] = []
    const states: ShardState[] = Array(N).fill('idle')
    for (let i = 0; i < N; i++) {
      states[i] = 'sending'
      setShards([...states])
      pulse(120)
      const ok = Math.random() >= loss
      if (ok && pitch > 150 && pitch < 2400) void beep(95, pitch, 0.1)
      else void hiss(110)
      await sleep(170)
      states[i] = ok ? 'heard' : 'lost'
      heard.push(ok ? pieces[i] : null)
      setShards([...states])
    }
    const rebuilt = decode(heard, f.length)
    if (!rebuilt) {
      setResult({ ok: false, error: `Only ${heard.filter(Boolean).length} of ${N} shards heard. Four are needed.` })
      setNote('Lost in the noise. Tune closer to 7.040 and send again.')
      addLog(call, 'lost', `heard ${heard.filter(Boolean).length} of 12 · not enough to rebuild`, true)
      setBusy(false)
      return
    }
    setUsed(rebuilt.used)
    setStage(3)
    const r = decodeFrame(rebuilt.data)
    setResult(r)
    await sleep(600)
    if (r.ok) {
      const entry = clamp(attempt, mark - CAP, mark + CAP)
      const fill: Fill = { seq: r.order.seq, callsign: r.order.callsign, side: r.order.side, lots: r.order.lots, entry, at: Date.now(), mine: true }
      const heardN = heard.filter(Boolean).length
      meta.current.set(fill.seq, { crc: r.crc.toString(16).padStart(8, '0'), morse: r.order.morse, heard: heardN })
      setFills((prev) => [...prev, fill].slice(-60))
      addLog(call, 'fill', `heard ${heardN}/12 · crc ${r.crc.toString(16).padStart(8, '0')} · filled ${r.order.side} ${r.order.lots} at ${entry}`, true)
      lastFill.current = fill
      setStage(4)
      setNote(`Filled ${r.order.side} ${r.order.lots} at ${entry}. Drag the mark below.`)
    }
    setBusy(false)
  }, [order, busy, call, morse, tuned, attempt, mark, addLog])
  const openQsl = useCallback((f: Fill) => {
    const m = meta.current.get(f.seq)
    if (m) setQsl({ ...f, ...m })
  }, [])

  return (
    <>
      <nav className="nav">
        <a href="#top" className="brand">
          <Mark live />
          <span>Off-grid</span>
        </a>
        <div className="navlinks">
          <a href="#key">Key</a>
          <a href="#band">Band</a>
          <a href="#frame">Frame</a>
          <a href="#slab">Slab</a>
          <a href="#real">What&apos;s real</a>
        </div>
        <div className="row gap navright">
          <button
            className={`toggle ${listen ? 'on' : ''}`}
            aria-pressed={listen}
            data-testid="listen"
            onClick={() => {
              const next = !listen
              setListen(next)
              void setListening(next)
            }}
          >
            <i />
            {listen ? 'Listening' : 'Listen'}
          </button>
          <span className="label mute callsign">{call}</span>
        </div>
      </nav>
      <TokenCa variant="strip" />

      <header id="top" className="hero">
        <div className="hero-copy">
          <p className="label eyebrow">7.040 MHz · 300-byte frames · paper slab</p>
          <h1>
            Perps for when
            <br />
            the internet <em>goes quiet.</em>
          </h1>
          <p className="lede">
            Key an order in morse. Watch it become a real 300-byte frame, cut into shards, carried across a simulated band,
            rebuilt on the far side and filled on a paper slab. Every byte is real. The air is not, yet.
          </p>
          <div className="row gap">
            <a className="pill solid" href="#key">Key an order</a>
            <a className="pill" href="#real">What&apos;s real</a>
          </div>
          <TokenCa variant="hero" />
        </div>
        <div className="hero-art">
          <DotField className="field" />
        </div>
      </header>

      <section id="key" className="section">
        <SectionHead n="01" title="Key it." body="Tap for a dit, hold for a dah. Or press a preset and listen to it go out. The receiver hears it at 7.040 MHz, so stay on the net." />
        <div className="keygrid reveal">
          <MorseKey morse={morse} setMorse={setMorse} busy={busy} />
          <Radio tuned={tuned} setTuned={setTuned} />
        </div>
        <div className="txbar card">
          <ol className="steps" aria-label="Order progress">
            {STEPS.map((s, i) => (
              <li key={s} className={i <= stage ? 'done' : ''}>
                <i />
                <span>{s}</span>
              </li>
            ))}
          </ol>
          <div className="txright">
            <span className="small mute" data-testid="note">{note || (order ? `Ready: ${order.side} ${order.lots}.` : 'Key an order first.')}</span>
            {stage === 4 && lastFill.current && !busy && (
              <button className="pill" onClick={() => lastFill.current && openQsl(lastFill.current)} data-testid="qsl-latest">QSL card</button>
            )}
            <button className="pill solid beacon" disabled={!order || busy} onClick={transmit} data-testid="send">
              {busy ? 'On the air' : 'Send over the air'}
            </button>
          </div>
        </div>
      </section>

      <section id="band" className="section">
        <SectionHead n="02" title="The band." body="Ten simulated stations share the net, keying their own paper orders. Each one is a real frame, rebuilt from whatever shards your tuning lets through. Their trades land on the same slab." />
        <div className="bandgrid reveal">
          <div className="card mapcard">
            <div className="card-head">
              <span className="label">Propagation, simulated</span>
              <span className="label mute">{STATIONS.length + 1} stations</span>
            </div>
            <BandMap call={call} home={home} />
          </div>
          <StationLog lines={log} />
        </div>
      </section>

      <section id="frame" className="section">
        <SectionHead n="03" title="See the frame." body="This is the actual binary the order becomes. Hover any byte. Copy the hex, paste it into the decoder, and it reads back. Break one character and the CRC refuses it." />
        <div className="reveal">
        <FrameView frame={frame} shards={shards} used={used} result={result} />
        </div>
      </section>

      <section id="slab" className="section">
        <SectionHead n="04" title="Settle on the slab." body="Decoded orders land on a paper slab. Drag the mark, crank it in, and watch who pays. No wallet, no deposit, no chain." />
        <div className="reveal">
        <SlabDesk
          fills={fills}
          mark={mark}
          setMark={setMark}
          attempt={attempt}
          setAttempt={setAttempt}
          onQsl={openQsl}
          onReset={() => {
            setFills([])
            setMark(ENTRY)
            setAttempt(ENTRY)
          }}
        />
        </div>
      </section>

      <section id="real" className="section">
        <SectionHead n="05" title="What's real." body="Straight answers, so nobody has to guess." />
        <div className="realgrid reveal">
          <div className="card">
            <span className="label">Real, running in your browser</span>
            <ul className="list">
              <li>The morse. Your key timing is decoded into letters, and presets are keyed with a 680 Hz Web Audio tone.</li>
              <li>The frame. 300 actual bytes with a magic, your callsign, side, lots, the morse you keyed, a nonce and a CRC-32. Copy it, decode it, break it.</li>
              <li>The erasure code. Real Reed-Solomon over GF(256). Four data shards, eight parity, any four rebuild the frame.</li>
              <li>The slab math. Loser pays, then the insurance well, then the winner is cut. The same rule as the percolator.beer desk.</li>
            </ul>
          </div>
          <div className="card">
            <span className="label">Simulated</span>
            <ul className="list">
              <li>The other stations. Ten fictional callsigns run by this page. Their frames are real bytes, their trades are paper.</li>
              <li>The map. Positions are drawn for show; nothing propagates anywhere.</li>
              <li>The air. Nothing is transmitted. The band, the waterfall, the other stations and the lost shards are all drawn in this page.</li>
              <li>The Bunkercoin network. It is an idea from a paper, not a live chain. The 300-byte size and the 1:3 coding ratio are borrowed from it.</li>
              <li>The market on this page is paper. Slab 88 takes no wallet, no deposit and no mainnet order. The official token lives on Solana; nobody can lose money on this desk.</li>
            </ul>
          </div>
        </div>
        <div className="ca-panel reveal" id="ca">
          <TokenCa variant="panel" />
        </div>
      </section>

      {qsl && <QslModal q={qsl} onClose={() => setQsl(null)} />}

      <footer className="foot">
        <div className="foot-brand">
          <span className="brand small">
            <Mark size={20} />
            Off-grid
          </span>
          <span className="small mute">A paper demo. Not a live market, not financial advice. Built on ideas from percolator, Crema and Bunkercoin.</span>
        </div>
        <TokenCa variant="footer" />
      </footer>
    </>
  )
}

function SectionHead({ n, title, body }: { n: string; title: string; body: string }) {
  return (
    <div className="shead">
      <span className="label mute">{n}</span>
      <h2>{title}</h2>
      <p>{body}</p>
    </div>
  )
}
