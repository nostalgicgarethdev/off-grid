let ctx: AudioContext | null = null
export async function audio() {
  if (!ctx) ctx = new AudioContext()
  if (ctx.state === 'suspended') await ctx.resume()
  return ctx
}
export const SIDETONE = 680

/** Held tone for a straight key. Returns a stop function. */
export async function hold(freq = SIDETONE, vol = 0.16) {
  const a = await audio()
  const o = a.createOscillator()
  const g = a.createGain()
  o.type = 'sine'
  o.frequency.value = freq
  g.gain.value = 0.0001
  o.connect(g).connect(a.destination)
  const t = a.currentTime
  g.gain.exponentialRampToValueAtTime(vol, t + 0.006)
  o.start(t)
  return () => {
    const e = a.currentTime
    g.gain.cancelScheduledValues(e)
    g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), e)
    g.gain.exponentialRampToValueAtTime(0.0001, e + 0.012)
    o.stop(e + 0.03)
  }
}

export async function beep(ms: number, freq = SIDETONE, vol = 0.16) {
  const a = await audio()
  const o = a.createOscillator()
  const g = a.createGain()
  o.type = 'sine'
  o.frequency.value = freq
  g.gain.value = 0.0001
  o.connect(g).connect(a.destination)
  const t = a.currentTime
  g.gain.exponentialRampToValueAtTime(vol, t + 0.006)
  g.gain.setValueAtTime(vol, t + ms / 1000 - 0.008)
  g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000)
  o.start(t)
  o.stop(t + ms / 1000 + 0.02)
}

/** Short band-passed hiss, for shards that come in under the noise. */
export async function hiss(ms: number, vol = 0.05) {
  const a = await audio()
  const len = Math.floor((a.sampleRate * ms) / 1000)
  const buf = a.createBuffer(1, len, a.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len)
  const s = a.createBufferSource()
  s.buffer = buf
  const f = a.createBiquadFilter()
  f.type = 'bandpass'
  f.frequency.value = 1400
  f.Q.value = 0.8
  const g = a.createGain()
  g.gain.value = vol
  s.connect(f).connect(g).connect(a.destination)
  s.start()
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

let staticNodes: { src: AudioBufferSourceNode; g: GainNode } | null = null
export let listening = false
/** Ambient band noise: brown-ish hiss with a slow swell, very quiet. */
export async function setListening(on: boolean) {
  listening = on
  const a = await audio()
  if (!on) {
    if (staticNodes) {
      const { src, g } = staticNodes
      g.gain.setTargetAtTime(0, a.currentTime, 0.15)
      src.stop(a.currentTime + 0.8)
      staticNodes = null
    }
    return
  }
  if (staticNodes) return
  const len = a.sampleRate * 4
  const buf = a.createBuffer(1, len, a.sampleRate)
  const d = buf.getChannelData(0)
  let last = 0
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1
    last = (last + 0.04 * white) / 1.04
    const swell = 0.7 + 0.3 * Math.sin((i / len) * Math.PI * 2)
    d[i] = (last * 3.2 + white * 0.05) * swell
  }
  const src = a.createBufferSource()
  src.buffer = buf
  src.loop = true
  const f = a.createBiquadFilter()
  f.type = 'bandpass'
  f.frequency.value = 900
  f.Q.value = 0.5
  const g = a.createGain()
  g.gain.value = 0
  src.connect(f).connect(g).connect(a.destination)
  src.start()
  g.gain.setTargetAtTime(0.09, a.currentTime, 0.4)
  staticNodes = { src, g }
}
