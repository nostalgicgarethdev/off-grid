import { useEffect, useRef } from 'react'
import { BAND_HI, BAND_LO, NET_MHZ, live, offsetHz, sUnits } from '../lib/air'

const COLS = 72
const ROWS = 30
// ambient stations elsewhere on the band, keying their own traffic
const AMBIENT = [
  { mhz: 7.0335, rate: 0.9, seed: 3 },
  { mhz: 7.0462, rate: 0.6, seed: 11 },
  { mhz: 7.0488, rate: 0.3, seed: 19 },
]

export function Radio({ tuned, setTuned }: { tuned: number; setTuned: (n: number) => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const tunedRef = useRef(tuned)
  tunedRef.current = tuned

  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const ctx = cv.getContext('2d')
    if (!ctx) return
    const rows: Float32Array[] = Array.from({ length: ROWS }, () => new Float32Array(COLS))
    let raf = 0
    let last = 0
    let w = 0
    let h = 0
    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      w = cv.clientWidth
      h = cv.clientHeight
      cv.width = w * dpr
      cv.height = h * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(cv)
    const colOf = (mhz: number) => ((mhz - BAND_LO) / (BAND_HI - BAND_LO)) * (COLS - 1)

    const step = (now: number) => {
      const row = new Float32Array(COLS)
      for (let c = 0; c < COLS; c++) row[c] = Math.random() * 0.16 * Math.random()
      const sig = [...live(now)]
      for (const a of AMBIENT) {
        const k = Math.sin(now * 0.0021 * a.rate + a.seed) + Math.sin(now * 0.0057 * a.rate + a.seed * 2)
        if (k > 0.6) sig.push({ mhz: a.mhz + Math.sin(now * 0.0001 + a.seed) * 0.0002, amp: 0.55 })
      }
      for (const s of sig) {
        const cc = colOf(s.mhz)
        for (let c = Math.max(0, Math.floor(cc - 3)); c <= Math.min(COLS - 1, Math.ceil(cc + 3)); c++) {
          row[c] = Math.max(row[c], s.amp * Math.exp(-((c - cc) ** 2) / 1.1))
        }
      }
      rows.pop()
      rows.unshift(row)
    }

    const paint = () => {
      ctx.clearRect(0, 0, w, h)
      const gx = w / COLS
      const gy = h / ROWS
      const tc = colOf(tunedRef.current)
      // passband
      const pb = (0.0024 / (BAND_HI - BAND_LO)) * COLS
      ctx.fillStyle = 'rgba(156,201,255,0.06)'
      ctx.fillRect((tc - pb / 2) * gx + gx / 2, 0, pb * gx, h)
      for (let r = 0; r < ROWS; r++) {
        const age = 1 - r / ROWS
        for (let c = 0; c < COLS; c++) {
          const v = rows[r][c]
          const x = c * gx + gx / 2
          const y = r * gy + gy / 2
          const rad = Math.min(gx, gy) * (0.13 + Math.min(1, v) * 0.36)
          ctx.globalAlpha = (0.22 + Math.min(1, v) * 0.78) * (0.35 + age * 0.65)
          ctx.fillStyle = v > 0.75 ? '#f3f8ff' : v > 0.4 ? '#9cc9ff' : v > 0.2 ? '#4f7bb8' : '#2a3d5e'
          ctx.beginPath()
          ctx.arc(x, y, rad, 0, Math.PI * 2)
          ctx.fill()
        }
      }
      ctx.globalAlpha = 1
      ctx.fillStyle = '#ff6a3d'
      ctx.fillRect(tc * gx + gx / 2 - 0.5, 0, 1, h)
    }

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      if (now - last > 70) {
        last = now
        step(now)
      }
      paint()
    }
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [])

  const off = offsetHz(tuned)
  const s = sUnits(tuned)
  const locked = Math.abs(off) <= 300

  return (
    <div className="card radio">
      <div className="card-head">
        <span className="label">Shortwave desk</span>
        <span className={`chip ${locked ? 'on' : ''}`}>{locked ? 'On the net' : 'Off the net'}</span>
      </div>
      <div className="dial">
        <div className="dial-read">
          <span className="freq">{tuned.toFixed(4)}</span>
          <span className="unit">MHz</span>
        </div>
        <div className="smeter" aria-label={`Signal S${s}`}>
          {Array.from({ length: 9 }, (_, i) => (
            <i key={i} className={i < s ? 'lit' : ''} />
          ))}
          <span className="label">S{s}</span>
        </div>
      </div>
      <div className="wf"><canvas ref={ref} className="waterfall" aria-label="Waterfall of the 40 metre band, simulated" /></div>
      <div className="axis label">
        <span>7.030</span>
        <span>7.040 net</span>
        <span>7.050</span>
      </div>
      <label className="sr-only" htmlFor="tune">Tune</label>
      <input
        id="tune"
        className="rail"
        type="range"
        min={BAND_LO}
        max={BAND_HI}
        step={0.0001}
        value={tuned}
        onChange={(e) => setTuned(Number(e.target.value))}
      />
      <div className="row between small">
        <span className="mute">
          {locked ? 'Clean copy. Almost every shard gets through.' : `${off > 0 ? '+' : ''}${off} Hz off. Expect lost shards.`}
        </span>
        <button className="link" onClick={() => setTuned(NET_MHZ)}>Snap to 7.040</button>
      </div>
    </div>
  )
}
