import { useEffect, useRef } from 'react'
import { MAP } from '../lib/worldmap'
import { STATIONS, onBand } from '../lib/band'

type Fx = { from: string; at: number; mine: boolean }

export function BandMap({ call, home }: { call: string; home: { lat: number; lon: number } }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const ctx = cv.getContext('2d')
    if (!ctx) return
    const cols = MAP.rows[0].length
    const rowsN = MAP.rows.length
    let w = 0, h = 0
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
    const P = (lat: number, lon: number) => [((lon + 180) / 360) * w, ((MAP.lat0 - lat) / (rowsN * MAP.step)) * h] as const
    const fx: Fx[] = []
    const off = onBand((e) => fx.push({ from: e.from, at: performance.now(), mine: e.mine }))
    const pts = new Map<string, readonly [number, number]>()
    let raf = 0
    let visible = true
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting))
    io.observe(cv)
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const arc = (a: readonly [number, number], b: readonly [number, number], prog: number, color: string, fade: number) => {
      const mx = (a[0] + b[0]) / 2
      const my = (a[1] + b[1]) / 2 - Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.28
      const n = Math.max(10, Math.floor(Math.hypot(b[0] - a[0], b[1] - a[1]) / 7))
      ctx.fillStyle = color
      for (let i = 0; i <= n; i++) {
        const t = i / n
        if (t > prog) break
        const x = (1 - t) ** 2 * a[0] + 2 * (1 - t) * t * mx + t * t * b[0]
        const y = (1 - t) ** 2 * a[1] + 2 * (1 - t) * t * my + t * t * b[1]
        const head = Math.max(0, 1 - (prog - t) * 6)
        ctx.globalAlpha = fade * (0.25 + head * 0.75)
        ctx.beginPath()
        ctx.arc(x, y, 1.3 + head * 1.4, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    const paint = (now: number) => {
      ctx.clearRect(0, 0, w, h)
      const gx = w / cols
      const gy = h / rowsN
      const rad = Math.min(gx, gy) * 0.32
      ctx.fillStyle = '#2a3b56'
      for (let y = 0; y < rowsN; y++) {
        const r = MAP.rows[y]
        for (let x = 0; x < cols; x++) {
          if (r[x] !== '1') continue
          const tw = 0.55 + 0.25 * Math.sin(now * 0.0008 + x * 0.7 + y * 1.3)
          ctx.globalAlpha = reduce ? 0.7 : tw
          ctx.beginPath()
          ctx.arc(x * gx + gx / 2, y * gy + gy / 2, rad, 0, Math.PI * 2)
          ctx.fill()
        }
      }
      pts.clear()
      for (const s of STATIONS) pts.set(s.call, P(s.lat, s.lon))
      const me = P(home.lat, home.lon)
      pts.set(call, me)
      for (let i = fx.length - 1; i >= 0; i--) {
        const e = fx[i]
        const age = (now - e.at) / 1000
        if (age > 3.2) {
          fx.splice(i, 1)
          continue
        }
        const src = pts.get(e.from)
        if (!src) continue
        // rings
        for (let k = 0; k < 3; k++) {
          const t = age - k * 0.35
          if (t < 0 || t > 1.8) continue
          ctx.globalAlpha = (1 - t / 1.8) * 0.8
          ctx.strokeStyle = e.mine ? '#ff6a3d' : '#9cc9ff'
          ctx.lineWidth = 1
          ctx.beginPath()
          ctx.arc(src[0], src[1], 4 + t * 46, 0, Math.PI * 2)
          ctx.stroke()
        }
        const prog = Math.min(1, age / 1.4)
        const fade = age < 2.2 ? 1 : Math.max(0, 1 - (age - 2.2))
        if (e.mine) for (const s of STATIONS) arc(src, pts.get(s.call)!, prog, '#ff8a66', fade * 0.8)
        else arc(src, me, prog, '#d4e8ff', fade)
      }
      ctx.globalAlpha = 1
      for (const s of STATIONS) {
        const [x, y] = pts.get(s.call)!
        ctx.fillStyle = '#9cc9ff'
        ctx.beginPath()
        ctx.arc(x, y, 3.2, 0, Math.PI * 2)
        ctx.fill()
      }
      const pulse = reduce ? 0 : (Math.sin(now * 0.004) + 1) / 2
      ctx.fillStyle = '#ff6a3d'
      ctx.globalAlpha = 0.25 * pulse
      ctx.beginPath()
      ctx.arc(me[0], me[1], 9 + pulse * 4, 0, Math.PI * 2)
      ctx.fill()
      ctx.globalAlpha = 1
      ctx.beginPath()
      ctx.arc(me[0], me[1], 4, 0, Math.PI * 2)
      ctx.fill()
      ctx.font = '10.5px "Plex Mono", ui-monospace, monospace'
      ctx.fillStyle = 'rgba(237,242,250,0.85)'
      ctx.fillText(`${call} · you`, me[0] + 9, me[1] + 4)
    }
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      if (visible) paint(now)
    }
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      io.disconnect()
      off()
    }
  }, [call, home.lat, home.lon])
  return <canvas ref={ref} className="bandmap" aria-label="Simulated propagation map of stations on the net" />
}
