import { useEffect, useRef, useState } from 'react'
import { draw, makeDots } from './DotField'
import type { Fill } from '../core/slab.ts'

export type QslData = Fill & { crc: string; morse: string; heard: number }

/** Draws a QSL card, the postcard radio operators trade to confirm a contact. */
export async function renderQsl(cv: HTMLCanvasElement, q: QslData) {
  const W = 1200, H = 750
  cv.width = W
  cv.height = H
  const ctx = cv.getContext('2d')!
  await Promise.all([
    document.fonts.load('64px "Instrument Serif"'),
    document.fonts.load('16px "Instrument Sans"'),
    document.fonts.load('14px "Plex Mono"'),
  ]).catch(() => {})
  const g = ctx.createRadialGradient(860, 300, 40, 860, 300, 700)
  g.addColorStop(0, '#111a2a')
  g.addColorStop(1, '#06080d')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
  // faint dot paper
  ctx.fillStyle = 'rgba(205,222,255,0.05)'
  for (let y = 10; y < H; y += 14) for (let x = 10; x < W; x += 14) ctx.fillRect(x, y, 1.2, 1.2)
  ctx.save()
  ctx.translate(690, 110)
  ctx.scale(0.95, 0.95)
  draw(ctx, 0, makeDots(), { still: true, noClear: true })
  ctx.restore()
  ctx.strokeStyle = 'rgba(205,222,255,0.14)'
  ctx.lineWidth = 1
  ctx.strokeRect(28.5, 28.5, W - 57, H - 57)

  const mono = (s: string, x: number, y: number, c = 'rgba(222,232,248,0.6)') => {
    ctx.font = '15px "Plex Mono", ui-monospace, monospace'
    ctx.fillStyle = c
    ctx.fillText(s.toUpperCase().split('').join(String.fromCharCode(8202)), x, y)
  }
  mono('QSL · Off-grid net · 7.040 MHz CW', 72, 96, '#9cc9ff')
  ctx.fillStyle = '#edf2fa'
  ctx.font = '132px "Instrument Serif", Georgia, serif'
  ctx.fillText(q.callsign, 66, 236)
  ctx.font = 'italic 46px "Instrument Serif", Georgia, serif'
  ctx.fillStyle = '#d4e8ff'
  ctx.fillText(`${q.side === 'long' ? 'Long' : 'Short'} ${q.lots}, filled at ${q.entry}.`, 70, 304)

  const rows: [string, string][] = [
    ['Slab', '88, paper'],
    ['Sequence', String(q.seq)],
    ['Keyed', q.morse],
    ['Shards heard', `${q.heard} of 12`],
    ['Frame CRC-32', q.crc],
    ['Time UTC', new Date(q.at).toISOString().replace('T', ' ').slice(0, 19)],
  ]
  let y = 392
  for (const [k, v] of rows) {
    ctx.fillStyle = 'rgba(205,222,255,0.1)'
    ctx.fillRect(72, y - 30, 520, 1)
    ctx.font = '19px "Instrument Sans", system-ui, sans-serif'
    ctx.fillStyle = 'rgba(222,232,248,0.58)'
    ctx.fillText(k, 72, y)
    ctx.font = '16px "Plex Mono", ui-monospace, monospace'
    ctx.fillStyle = '#edf2fa'
    const tw = ctx.measureText(v).width
    ctx.fillText(v, 592 - tw, y)
    y += 46
  }
  mono('Paper market. Simulated radio. Real frame.', 72, H - 66)
  ctx.font = '26px "Instrument Serif", Georgia, serif'
  ctx.fillStyle = '#edf2fa'
  ctx.fillText('Off-grid', W - 72 - ctx.measureText('Off-grid').width, H - 64)
}

export function QslModal({ q, onClose }: { q: QslData; onClose: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [url, setUrl] = useState('')
  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    void renderQsl(cv, q).then(() => setUrl(cv.toDataURL('image/png')))
  }, [q])
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="QSL card" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <canvas ref={ref} className="qsl" data-testid="qsl" />
        <div className="row between">
          <span className="small mute">A QSL card confirms a contact. This one confirms your order crossed the band.</span>
          <div className="row gap">
            <a className={`pill solid ${url ? '' : 'off'}`} href={url || undefined} download={`qsl-${q.callsign}-${q.seq}.png`} data-testid="qsl-download">
              Save PNG
            </a>
            <button className="pill" onClick={onClose}>Close</button>
          </div>
        </div>
      </div>
    </div>
  )
}
