/**
 * Systematic Reed-Solomon erasure code over GF(2^8), Cauchy construction.
 *
 * A frame is cut into K data shards and M parity shards. Any K of the N = K + M shards
 * rebuild the original bytes, whichever K they are. Here K = 4 and M = 8, so a frame goes
 * out as 12 shards and survives losing 8 of them. That is the same one-in-three ratio as
 * Bunkercoin's 32:96 frame coding, scaled down so one frame fits a handful of radio bursts.
 *
 * "Systematic" means the first K shards are the data itself, so with no loss there is nothing
 * to compute on the receiving side.
 */

// GF(256) log/exp tables, primitive polynomial 0x11d.
const EXP = new Uint8Array(512)
const LOG = new Uint8Array(256)
{
  let x = 1
  for (let i = 0; i < 255; i++) {
    EXP[i] = x
    LOG[x] = i
    x <<= 1
    if (x & 0x100) x ^= 0x11d
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]
}
const mul = (a: number, b: number) => (a && b ? EXP[LOG[a] + LOG[b]] : 0)
const inv = (a: number) => {
  if (!a) throw new Error('GF inverse of 0')
  return EXP[255 - LOG[a]]
}

/** Data shards. */
export const K = 4
/** Parity shards. */
export const M = 8
/** Total shards sent per frame. */
export const N = K + M

/** Row i of the (N x K) encoding matrix: identity for data shards, Cauchy rows for parity. */
function row(i: number): number[] {
  if (i < K) return Array.from({ length: K }, (_, j) => (i === j ? 1 : 0))
  const x = K + (i - K)
  return Array.from({ length: K }, (_, j) => inv(x ^ j))
}

/** Cut `data` into K equal data shards (zero-padded) and add M parity shards. Returns N shards. */
export function encode(data: Uint8Array): Uint8Array[] {
  const size = Math.ceil(data.length / K)
  const shards: Uint8Array[] = []
  for (let i = 0; i < K; i++) {
    const s = new Uint8Array(size)
    s.set(data.subarray(i * size, Math.min(data.length, (i + 1) * size)))
    shards.push(s)
  }
  for (let p = K; p < N; p++) {
    const r = row(p)
    const out = new Uint8Array(size)
    for (let b = 0; b < size; b++) {
      let acc = 0
      for (let j = 0; j < K; j++) acc ^= mul(r[j], shards[j][b])
      out[b] = acc
    }
    shards.push(out)
  }
  return shards
}

/** Gauss-Jordan inverse over GF(256). Throws if the matrix is singular. */
function invert(mat: number[][]): number[][] {
  const n = mat.length
  const a = mat.map((r, i) => [...r, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))])
  for (let c = 0; c < n; c++) {
    let p = c
    while (p < n && a[p][c] === 0) p++
    if (p === n) throw new Error('singular')
    ;[a[c], a[p]] = [a[p], a[c]]
    const iv = inv(a[c][c])
    for (let j = 0; j < 2 * n; j++) a[c][j] = mul(a[c][j], iv)
    for (let r = 0; r < n; r++) {
      if (r === c || a[r][c] === 0) continue
      const f = a[r][c]
      for (let j = 0; j < 2 * n; j++) a[r][j] ^= mul(f, a[c][j])
    }
  }
  return a.map((r) => r.slice(n))
}

/**
 * Rebuild the original bytes from whichever shards arrived.
 *
 * @param shards array of length N, with `null` where a shard was lost
 * @param length original byte length, to trim the zero padding
 * @returns the data and the indices of the K shards used, or null if fewer than K arrived
 */
export function decode(shards: (Uint8Array | null)[], length: number): { data: Uint8Array; used: number[] } | null {
  const used: number[] = []
  for (let i = 0; i < N && used.length < K; i++) if (shards[i]) used.push(i)
  if (used.length < K) return null
  const size = shards[used[0]]!.length
  const minv = invert(used.map(row))
  const out = new Uint8Array(K * size)
  for (let j = 0; j < K; j++) {
    for (let b = 0; b < size; b++) {
      let acc = 0
      for (let i = 0; i < K; i++) acc ^= mul(minv[j][i], shards[used[i]]![b])
      out[j * size + b] = acc
    }
  }
  return { data: out.slice(0, length), used }
}
