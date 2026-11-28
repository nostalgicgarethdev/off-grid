import { useMemo, useState } from 'react'
import { FIELDS, FRAME_BYTES, decodeFrame, fieldAt, fromHex, toHex, type DecodeResult } from '../core/frame.ts'
import { K, N } from '../core/reedSolomon.ts'

export type ShardState = 'idle' | 'sending' | 'heard' | 'lost'

const TINT: Record<string, string> = {
  magic: 'f-a', ver: 'f-a', type: 'f-a', seq: 'f-b', time: 'f-b', call: 'f-c', market: 'f-d', side: 'f-d', lots: 'f-d',
  mlen: 'f-e', morse: 'f-e', nonce: 'f-b', pad: 'f-z', crc: 'f-x',
}

export function FrameView({ frame, shards, used, result }: { frame: Uint8Array | null; shards: ShardState[]; used: number[]; result: DecodeResult | null }) {
  const [hover, setHover] = useState<number | null>(null)
  const [paste, setPaste] = useState('')
  const [copied, setCopied] = useState(false)
  const bytes = frame ?? new Uint8Array(FRAME_BYTES)
  const hf = hover != null ? fieldAt(hover) : null
  const pasted = useMemo(() => {
    if (!paste.trim()) return null
    const b = fromHex(paste)
    if (!b) return { ok: false, error: 'That is not clean hex.' } as DecodeResult
    return decodeFrame(b)
  }, [paste])

  const download = () => {
    if (!frame) return
    const url = URL.createObjectURL(new Blob([frame.slice()], { type: 'application/octet-stream' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'offgrid-order.bin'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="framegrid">
      <div className="card">
        <div className="card-head">
          <span className="label">Frame, 300 bytes</span>
          <span className="label mute">{hf ? `${hf.label} · bytes ${hf.start} to ${hf.end - 1}` : frame ? 'Hover a byte' : 'Waiting for an order'}</span>
        </div>
        <div className={`hex ${frame ? '' : 'empty'}`} data-testid="hex" onMouseLeave={() => setHover(null)}>
          {[...bytes].map((b, i) => {
            const f = fieldAt(i)
            return (
              <span
                key={i}
                className={`${TINT[f.key]} ${hf && i >= hf.start && i < hf.end ? 'hi' : ''}`}
                onMouseEnter={() => setHover(i)}
                onClick={() => setHover(i)}
              >
                {b.toString(16).padStart(2, '0')}
              </span>
            )
          })}
        </div>
        <div className="inspector" data-testid="inspector">
          {hover != null && frame ? (
            <>
              <span><b>Byte</b> {hover}</span>
              <span><b>Hex</b> 0x{bytes[hover].toString(16).padStart(2, '0')}</span>
              <span><b>Dec</b> {bytes[hover]}</span>
              <span><b>ASCII</b> {bytes[hover] >= 32 && bytes[hover] < 127 ? String.fromCharCode(bytes[hover]) : '·'}</span>
              <span><b>Field</b> {hf?.label}</span>
            </>
          ) : (
            <span className="mute">{frame ? 'Hover or tap any byte to inspect it.' : 'Send an order to fill the frame.'}</span>
          )}
        </div>
        <div className="legend">
          {FIELDS.filter((f) => f.key !== 'ver' && f.key !== 'type' && f.key !== 'mlen').map((f) => (
            <span key={f.key} className="small">
              <i className={TINT[f.key]} />
              {f.label}
            </span>
          ))}
        </div>
        <div className="row gap">
          <button
            className="pill"
            disabled={!frame}
            onClick={async () => {
              if (!frame) return
              await navigator.clipboard.writeText(toHex(frame))
              setCopied(true)
              setTimeout(() => setCopied(false), 1400)
            }}
          >
            {copied ? 'Copied' : 'Copy hex'}
          </button>
          <button className="pill" disabled={!frame} onClick={download}>Download .bin</button>
        </div>
      </div>

      <div className="stack">
        <div className="card">
          <div className="card-head">
            <span className="label">Erasure code</span>
            <span className="label mute">{K} data + {N - K} parity</span>
          </div>
          <p className="small mute">
            The frame is cut into four 75-byte shards, then eight parity shards are added with Reed-Solomon over GF(256).
            Any four of the twelve rebuild it, the same one-in-three idea as Bunkercoin&apos;s 32:96.
          </p>
          <div className="shards" data-testid="shards">
            {shards.map((s, i) => (
              <div key={i} className={`shard ${s} ${i < K ? 'data' : 'parity'} ${used.includes(i) ? 'used' : ''}`}>
                <span>{i < K ? `D${i}` : `P${i - K}`}</span>
              </div>
            ))}
          </div>
          <p className="small mute" data-testid="shard-note">
            {shards.every((s) => s === 'idle')
              ? 'Nothing on the air yet.'
              : `${shards.filter((s) => s === 'heard').length} of ${N} heard.${used.length ? ` Rebuilt from ${used.map((i) => (i < K ? `D${i}` : `P${i - K}`)).join(', ')}.` : ''}`}
          </p>
        </div>

        <div className="card">
          <div className="card-head">
            <span className="label">Decoded on the far side</span>
            <span className={`chip ${result?.ok ? 'on' : ''}`}>{result ? (result.ok ? 'CRC good' : 'Rejected') : 'Idle'}</span>
          </div>
          <Decoded result={result} />
        </div>

        <div className="card">
          <div className="card-head">
            <span className="label">Decode any frame</span>
          </div>
          <textarea
            value={paste}
            onChange={(e) => setPaste(e.target.value)}
            placeholder="Paste 600 hex characters"
            spellCheck={false}
            aria-label="Paste frame hex to decode"
          />
          {pasted && <Decoded result={pasted} />}
        </div>
      </div>
    </div>
  )
}

function Decoded({ result }: { result: DecodeResult | null }) {
  if (!result) return <p className="small mute">Send an order and the receiver&apos;s copy shows here.</p>
  if (!result.ok) return <p className="small warn">{result.error}</p>
  const o = result.order
  const rows: [string, string][] = [
    ['Side', o.side === 'long' ? 'Long' : 'Short'],
    ['Lots', String(o.lots)],
    ['Slab', String(o.market)],
    ['Callsign', o.callsign],
    ['Sequence', String(o.seq)],
    ['Keyed', o.morse],
    ['Sent', new Date(o.time * 1000).toLocaleTimeString()],
    ['CRC-32', result.crc.toString(16).padStart(8, '0')],
  ]
  return (
    <dl className="kv" data-testid="decoded">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  )
}
