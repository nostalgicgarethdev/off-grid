import type { LogLine } from '../lib/band'

const t = (ms: number) => new Date(ms).toISOString().slice(11, 19)

export function StationLog({ lines }: { lines: LogLine[] }) {
  return (
    <div className="card log">
      <div className="card-head">
        <span className="label">Station log</span>
        <span className="label mute">UTC</span>
      </div>
      <ol className="loglines" data-testid="log" aria-live="off">
        {lines.length === 0 && <li className="mute">Listening. The first station usually checks in within a few seconds.</li>}
        {lines.map((l) => (
          <li key={l.id} className={`k-${l.kind} ${l.mine ? 'mine' : ''}`}>
            <span className="lt">{t(l.at)}</span>
            <span className="lc">{l.call}</span>
            <span className="lx">{l.text}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}
