import { useState } from 'react'
import { CA, PUMP_URL, SOLSCAN_URL, TICKER } from '../lib/token'

async function copyText(value: string) {
  try {
    await navigator.clipboard.writeText(value)
    return true
  } catch {
    const el = document.createElement('textarea')
    el.value = value
    el.setAttribute('readonly', '')
    el.style.position = 'fixed'
    el.style.left = '-9999px'
    document.body.appendChild(el)
    el.select()
    const ok = document.execCommand('copy')
    el.remove()
    return ok
  }
}

export function TokenCa({ variant }: { variant: 'strip' | 'hero' | 'panel' | 'footer' }) {
  const [copied, setCopied] = useState(false)
  if (!CA) return null
  const copy = async () => {
    if (await copyText(CA)) {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    }
  }
  return (
    <div className={`ca ca-${variant}`} data-testid={variant === 'hero' || variant === 'panel' ? `ca-${variant}` : undefined}>
      <div className="ca-row">
        <span className="label ca-tick">{TICKER}</span>
        <code className="ca-addr" data-testid={`ca-address-${variant}`}>
          {CA}
        </code>
        <button className="pill ca-copy" type="button" onClick={copy} data-testid={`ca-copy-${variant}`}>
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <div className="ca-links">
        <a href={PUMP_URL} target="_blank" rel="noreferrer">
          pump.fun
        </a>
        <span aria-hidden="true">·</span>
        <a href={SOLSCAN_URL} target="_blank" rel="noreferrer">
          Solscan
        </a>
        <span className="ca-note">Not affiliated with pump.fun</span>
      </div>
    </div>
  )
}
