import { useMemo, useState } from 'react'
import { CAP, CAPITAL, ENTRY, INSURANCE, MARK_MAX, MARK_MIN, clamp, fmt, pnl, settle, type Fill } from '../core/slab.ts'

export function SlabDesk({ fills: all, mark, setMark, attempt, setAttempt, onReset, onQsl }: {
  fills: Fill[]
  onQsl: (f: Fill) => void
  mark: number
  setMark: (n: number) => void
  attempt: number
  setAttempt: (n: number) => void
  onReset: () => void
}) {
  const [cranks, setCranks] = useState(0)
  const fills = useMemo(() => all.filter((f) => f.mine), [all])
  const oi = all.reduce((s, f) => s + f.lots, 0)
  const applied = clamp(attempt, mark - CAP, mark + CAP)
  const blocked = attempt !== applied
  const book = useMemo(() => settle(pnl(fills, applied)), [fills, applied])
  const net = fills.reduce((s, f) => s + (f.side === 'long' ? f.lots : -f.lots), 0)
  const loser = book.youWin ? 'The other side' : 'You'
  const winner = book.youWin ? 'You' : 'The other side'
  const pct = (n: number, d: number) => `${d ? Math.min(100, (n / d) * 100) : 0}%`

  const status = !fills.length
    ? 'No orders on the slab yet. Key one in.'
    : blocked
      ? `Held at ${applied}. One crank moves the mark six points.`
      : book.win === 0
        ? 'Flat. Drag the mark.'
        : book.cut === 0
          ? `${winner === 'You' ? 'You are' : 'The other side is'} paid in full.`
          : `${fmt(book.cut)} cut from the winner. The well ran dry.`

  return (
    <div className="slabgrid">
      <div className="card">
        <div className="card-head">
          <span className="label">Slab 88 · paper</span>
          <span className="label mute">crank {cranks}</span>
        </div>
        <div className="markread">
          <span className="big" data-testid="mark">{applied}</span>
          <span className="label mute">mark{blocked ? ` · asked ${attempt}` : ''}</span>
        </div>
        <MarkRail attempt={attempt} anchor={mark} applied={applied} />
        <label className="sr-only" htmlFor="mark">Drag the mark</label>
        <input
          id="mark"
          className="rail"
          type="range"
          min={MARK_MIN}
          max={MARK_MAX}
          step={1}
          value={attempt}
          onChange={(e) => setAttempt(Number(e.target.value))}
        />
        <div className="row gap">
          <button
            className="pill solid"
            onClick={() => {
              setMark(applied)
              setAttempt(applied)
              setCranks((c) => c + 1)
            }}
          >
            Crank
          </button>
          <button
            className="link"
            onClick={() => {
              setCranks(0)
              onReset()
            }}
          >
            Reset slab
          </button>
        </div>
        <p className="small mute">{status}</p>
      </div>

      <div className="card">
        <div className="card-head">
          <span className="label">Who pays</span>
          <span className="label mute">net {net > 0 ? `long ${net}` : net < 0 ? `short ${-net}` : 'flat'}</span>
        </div>
        <div className="pays">
          <div className="pay-row">
            <span>Your P&amp;L at {applied}</span>
            <strong className={book.raw > 0 ? 'pos' : book.raw < 0 ? 'neg' : ''} data-testid="pnl">
              {book.raw > 0 ? '+' : ''}
              {fmt(book.raw)}
            </strong>
          </div>
          <Bar label={`${loser}, capital`} value={book.fromLoser} max={CAPITAL} width={pct(book.fromLoser, CAPITAL)} />
          <Bar label="Insurance well" value={book.fromInsurance} max={INSURANCE} width={pct(book.fromInsurance, INSURANCE)} />
          <Bar label={`Cut from ${winner.toLowerCase()}`} value={book.cut} max={Math.max(book.cut, 1)} width={book.cut ? '100%' : '0%'} warn />
        </div>
        <p className="small mute">
          Loser&apos;s capital pays first, then the well. Whatever is left is cut from the winner, never borrowed. Same rule as the percolator.beer desk.
        </p>
      </div>

      <div className="card fills">
        <div className="card-head">
          <span className="label">Fills from the air</span>
          <span className="label mute">{oi} lots open</span>
        </div>
        {all.length ? (
          <table data-testid="fills">
            <thead>
              <tr><th>Call</th><th>Side</th><th>Lots</th><th>Entry</th><th /></tr>
            </thead>
            <tbody>
              {all.slice(-9).reverse().map((f) => (
                <tr key={`${f.callsign}-${f.seq}`} className={f.mine ? 'mine' : ''}>
                  <td>{f.callsign}</td>
                  <td className={f.side === 'long' ? 'pos' : 'neg'}>{f.side === 'long' ? 'Long' : 'Short'}</td>
                  <td>{f.lots}</td>
                  <td>{f.entry}</td>
                  <td className="qcell">{f.mine && <button className="link" onClick={() => onQsl(f)} data-testid="qsl-open">QSL</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="small mute">Nothing filled yet. Entry starts at {ENTRY}.</p>
        )}
        {all.length > 0 && (
          <p className="small mute">Your P&amp;L counts only your callsign. The band&apos;s fills are other simulated stations.</p>
        )}
      </div>
    </div>
  )
}

function Bar({ label, value, width, warn }: { label: string; value: number; max: number; width: string; warn?: boolean }) {
  return (
    <div className="bar">
      <div className="row between small">
        <span className="mute">{label}</span>
        <span className="mono">{fmt(value)}</span>
      </div>
      <div className="track">
        <div className={`fill ${warn ? 'warn' : ''}`} style={{ width }} />
      </div>
    </div>
  )
}

function MarkRail({ attempt, anchor, applied }: { attempt: number; anchor: number; applied: number }) {
  const lo = Math.min(Math.max(MARK_MIN, anchor - 14), MARK_MAX - 28)
  return (
    <div className="markrail" aria-hidden="true">
      {Array.from({ length: 29 }, (_, i) => {
        const v = lo + i
        const inWin = Math.abs(v - anchor) <= CAP
        const cls = v === applied ? 'now' : v === attempt ? 'ask' : v === anchor ? 'anchor' : inWin ? 'win' : ''
        return <i key={v} className={cls} />
      })}
    </div>
  )
}
