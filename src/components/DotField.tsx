import { useEffect, useRef, useState } from 'react'
import { live } from '../lib/air'

const S = 560
const C = S / 2
const R = 262
const GAP = 12.5
const RING = R - 30
const TAU = Math.PI * 2
const AX = C
const AY = C - 34 // antenna tip

export const PAL = {
  grid: '#1a2536',
  ice: '#9cc9ff',
  frost: '#d4e8ff',
  white: '#f3f8ff',
  deep: '#5d8fd6',
  beacon: '#ff6a3d',
}

function smooth(e0: number, e1: number, x: number) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0 || 1)))
  return t * t * (3 - 2 * t)
}

function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const vx = bx - ax, vy = by - ay
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy)))
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy))
}

// "CQ" in morse, walked around the outer ring: -.-. --.-
const CQ = '-.-. --.-'
const RING_PATTERN: number[] = []
for (const ch of CQ) {
  if (ch === '.') RING_PATTERN.push(1, 0)
  else if (ch === '-') RING_PATTERN.push(1, 1, 1, 0)
  else RING_PATTERN.push(0, 0)
}
RING_PATTERN.push(0, 0, 0, 0)

/** Halftone transmitter: a mast, waves leaving it, and the ring keying CQ. */
export function draw(ctx: CanvasRenderingContext2D, t: number, dots: { x: number; y: number; r: number; a: number; ph: number }[], opts: { still?: boolean; dim?: number; phase?: number; energy?: number; pointer?: { x: number; y: number } | null; noClear?: boolean } = {}) {
  const dim = opts.dim ?? 1
  if (!opts.noClear) ctx.clearRect(0, 0, S, S)
  const wavePhase = opts.still ? 0.42 : opts.phase ?? (t * 0.00005) % 1
  const en = opts.energy ?? 0
  const pt = opts.pointer
  const ringStep = Math.floor(t / 140)
  for (const d of dots) {
    const shim = opts.still ? 1 : 1 + 0.12 * Math.sin(t * 0.0024 + d.ph + d.r * 0.03)
    let col = PAL.grid
    let rad = 2.15
    let op = smooth(R + 2, R - 14, d.r)

    if (Math.abs(d.r - RING) < 7.5) {
      // ring keys CQ: lit cells travel around the ring
      const cell = Math.floor(((d.a + Math.PI) / TAU) * 64)
      const on = RING_PATTERN[(cell + (opts.still ? 0 : ringStep)) % RING_PATTERN.length]
      col = on ? PAL.frost : PAL.deep
      rad = on ? 4.1 : 3.1
      op = 1
    } else if (d.r < RING - 8) {
      const dx = d.x - AX
      const dy = d.y - AY
      const rr = Math.hypot(dx, dy)
      // tip
      const tip = smooth(19, 10, rr)
      // mast: two legs + cross braces
      const legs = Math.min(
        segDist(d.x, d.y, AX, AY + 8, AX - 62, C + 168),
        segDist(d.x, d.y, AX, AY + 8, AX + 62, C + 168),
      )
      const braces = Math.min(
        segDist(d.x, d.y, AX - 24, C + 34, AX + 24, C + 34),
        segDist(d.x, d.y, AX - 44, C + 112, AX + 44, C + 112),
      )
      const mast = Math.max(smooth(8.5, 4, legs), 0.8 * smooth(6.5, 3, braces)) * smooth(AY - 4, AY + 14, d.y)
      // waves: arcs to both sides of the tip, moving outward
      const ang = Math.atan2(dy, dx)
      const side = Math.max(Math.cos(ang) ** 2, 0)
      const sector = smooth(0.18, 0.62, side)
      let wave = 0
      let waveN = 0
      for (let i = 0; i < 4; i++) {
        const radius = 46 + ((i + wavePhase) % 4) * 46
        const w = Math.exp(-((rr - radius) ** 2) / 52)
        const fade = 1 - smooth(70, 230, radius) * 0.85
        const v = w * fade
        if (v > wave) {
          wave = v
          waveN = radius
        }
      }
      wave *= sector * smooth(AY + 150, AY + 40, d.y)
      const m = Math.max(tip, mast, wave)
      if (m > 0.06) {
        if (tip >= mast && tip >= wave) col = PAL.beacon
        else if (mast >= wave) col = PAL.white
        else col = waveN < 110 ? PAL.frost : waveN < 170 ? PAL.ice : PAL.deep
        rad = 2.2 + m * 3.5 * (1 + en * 0.35)
        if (tip > 0.06) rad += en * 1.8
        op = 1
      }
    }
    if (pt) {
      const k = smooth(86, 0, Math.hypot(d.x - pt.x, d.y - pt.y))
      if (k > 0) {
        rad += k * 1.5
        if (col === PAL.grid) {
          col = PAL.deep
          op = Math.max(op, k * 0.9)
        }
      }
    }
    ctx.globalAlpha = op * dim
    ctx.fillStyle = col
    ctx.beginPath()
    ctx.arc(d.x, d.y, rad * shim, 0, TAU)
    ctx.fill()
  }
  ctx.globalAlpha = 1
}

export function makeDots() {
  const dots: { x: number; y: number; r: number; a: number; ph: number }[] = []
  let i = 0
  for (let y = C - R; y <= C + R; y += GAP)
    for (let x = C - R; x <= C + R; x += GAP) {
      const r = Math.hypot(x - C, y - C)
      const h = Math.sin(i++ * 127.1 + 311.7) * 43758.5453
      if (r <= R) dots.push({ x, y, r, a: Math.atan2(y - C, x - C), ph: (h - Math.floor(h)) * TAU })
    }
  return dots
}

export function DotField({ className = '', still = false, px = S }: { className?: string; still?: boolean; px?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const ctx = cv.getContext('2d')
    if (!ctx) return
    const dpr = still ? px / S : Math.min(2, window.devicePixelRatio || 1)
    cv.width = S * dpr
    cv.height = S * dpr
    ctx.scale(dpr, dpr)
    const dots = makeDots()
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (still || reduce) {
      draw(ctx, 0, dots, { still: true })
      return
    }
    let raf = 0
    let visible = true
    let energy = 0
    let phase = 0
    let prev = performance.now()
    let pointer: { x: number; y: number } | null = null
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting))
    io.observe(cv)
    const move = (e: PointerEvent) => {
      const r = cv.getBoundingClientRect()
      pointer = { x: ((e.clientX - r.left) / r.width) * S, y: ((e.clientY - r.top) / r.height) * S }
    }
    const leave = () => (pointer = null)
    cv.addEventListener('pointermove', move)
    cv.addEventListener('pointerleave', leave)
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(50, now - prev)
      prev = now
      if (!visible) return
      const target = live(now).length ? 1 : 0
      energy += (target - energy) * (target > energy ? 0.35 : 0.06)
      phase = (phase + dt * 0.00005 * (1 + energy * 3)) % 1
      draw(ctx, now, dots, { phase, energy, pointer })
    }
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf)
      io.disconnect()
      cv.removeEventListener('pointermove', move)
      cv.removeEventListener('pointerleave', leave)
    }
  }, [still, px])
  return <canvas ref={ref} className={className} aria-hidden="true" style={still ? { width: px, height: px } : undefined} />
}

/** Small static mark for the nav. */
export function Mark({ size = 28, live: reactive = false }: { size?: number; live?: boolean }) {
  const [on, setOn] = useState(false)
  useEffect(() => {
    if (!reactive) return
    const id = window.setInterval(() => setOn(live(performance.now()).length > 0), 90)
    return () => clearInterval(id)
  }, [reactive])
  return (
    <span className={`markwrap ${on ? 'on' : ''}`}>
      <img src="/brand/offgrid-mark-128.png" width={size} height={size} alt="" aria-hidden="true" className="mark" />
    </span>
  )
}
