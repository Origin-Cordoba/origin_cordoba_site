/* Turns any image into pixel art, all in the browser.

   1. Shrink: every output pixel is the average of the block of source pixels it covers, so
      detail turns into clean colour instead of the noise plain resizing gives.
   2. Adjust: optional contrast and saturation, which helps photos read at tiny sizes.
   3. Background: optionally clear the colour that surrounds the subject, starting from the
      edges, so the result can be used as a sprite.
   4. Colours: reduce to a palette, either picked from the image (k-means) or a classic one,
      with optional ordered dithering.
   5. Outline: optionally draw a one-pixel line around the subject.

   Nothing here touches the page, so it is easy to test on its own. */

export type Rgb = [number, number, number]

export type Options = {
  /** Width of the result in pixels. The height follows the image's shape. */
  width: number
  /** 'auto' picks `colours` colours from the image; a name uses that palette; 'none' keeps every colour. */
  palette: 'auto' | 'none' | keyof typeof PALETTES
  colours: number
  /** 0 = none, 1 = light, 2 = strong ordered dithering. */
  dither: 0 | 1 | 2
  /** -100 to 100. */
  contrast: number
  saturation: number
  /** See-through mask from the background remover, one byte per source pixel (255 = keep).
      Leave out to keep the whole image. */
  mask?: Uint8Array | null
  /** Shrink keeping hard edges (most common colour per area) instead of averaging. */
  sharp?: boolean
  /** With palette 'auto': use these colours instead of picking new ones (all frames of an
      animation share one palette, so colours do not flicker). */
  fixedPalette?: Rgb[] | null
  outline: boolean
}

export type Result = { width: number; height: number; data: Uint8ClampedArray; palette: Rgb[] }

const hex = (h: string): Rgb => [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
const pal = (s: string) => s.split(' ').map(hex)

/** Classic palettes. Colour lists are facts, free to use; names credit where they come from. */
export const PALETTES = {
  'pico-8': { name: 'PICO-8', colours: pal('000000 1d2b53 7e2553 008751 ab5236 5f574f c2c3c7 fff1e8 ff004d ffa300 ffec27 00e436 29adff 83769c ff77a8 ffccaa') },
  'game-boy': { name: 'Game Boy', colours: pal('0f380f 306230 8bac0f 9bbc0f') },
  'sweetie-16': { name: 'Sweetie 16', colours: pal('1a1c2c 5d275d b13e53 ef7d57 ffcd75 a7f070 38b764 257179 29366f 3b5dc9 41a6f6 73eff7 f4f4f4 94b0c2 566c86 333c57') },
  'endesga-32': { name: 'Endesga 32', colours: pal('be4a2f d77643 ead4aa e4a672 b86f50 733e39 3e2731 a22633 e43b44 f77622 feae34 fee761 63c74d 3e8948 265c42 193c3e 124e89 0099db 2ce8f5 ffffff c0cbdc 8b9bb4 5a6988 3a4466 262b44 181425 ff0044 68386c b55088 f6757a e8b796 c28569') },
  '1-bit': { name: '1-bit', colours: pal('000000 ffffff') },
} as const

/** How different two colours look. The "redmean" formula: cheap, and much closer to what
    people see than plain RGB distance. */
function dist(r1: number, g1: number, b1: number, r2: number, g2: number, b2: number) {
  const rm = (r1 + r2) / 2
  const dr = r1 - r2, dg = g1 - g2, db = b1 - b2
  return (2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db
}

/** Shrink an image to `w` by `h`, each output pixel the average of the source block it covers.
    Transparent source pixels do not darken the average. */
export function shrink(src: ImageData, w: number, h: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h * 4)
  const sx = src.width / w, sy = src.height / h
  const s = src.data
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * sy), y1 = Math.max(y0 + 1, Math.floor((y + 1) * sy))
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * sx), x1 = Math.max(x0 + 1, Math.floor((x + 1) * sx))
      let r = 0, g = 0, b = 0, a = 0, n = 0
      for (let yy = y0; yy < y1; yy++) {
        let i = (yy * src.width + x0) * 4
        for (let xx = x0; xx < x1; xx++, i += 4) {
          const al = s[i + 3]
          r += s[i] * al; g += s[i + 1] * al; b += s[i + 2] * al; a += al; n++
        }
      }
      const o = (y * w + x) * 4
      if (a > 0) { out[o] = r / a; out[o + 1] = g / a; out[o + 2] = b / a }
      out[o + 3] = n ? a / n : 0
    }
  }
  return out
}

/** Contrast and saturation, each from -100 to 100. */
export function adjust(d: Uint8ClampedArray, contrast: number, saturation: number) {
  if (!contrast && !saturation) return
  const c = (100 + contrast) / 100
  const s = (100 + saturation) / 100
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i], g = d[i + 1], b = d[i + 2]
    const l = 0.299 * r + 0.587 * g + 0.114 * b
    r = l + (r - l) * s; g = l + (g - l) * s; b = l + (b - l) * s
    d[i] = (r - 128) * c + 128; d[i + 1] = (g - 128) * c + 128; d[i + 2] = (b - 128) * c + 128
  }
}

/** A copy of the image with the mask applied to its alpha. */
export function masked(src: ImageData, mask: Uint8Array): ImageData {
  const d = new Uint8ClampedArray(src.data)
  for (let p = 0, i = 3; p < mask.length; p++, i += 4) d[i] = Math.min(d[i], mask[p])
  return { width: src.width, height: src.height, data: d, colorSpace: 'srgb' } as ImageData
}

/** Find the background without AI, on the full-size image.

    1. Picture the background: read the colours along all four edges (smoothed, so a subject
       touching the edge does not throw it off) and blend them inwards. Every pixel gets the
       background colour it would have if the subject were not there, so gradients, a wall
       above a floor and uneven lighting all work.
    2. Grow inwards from the edge: a pixel is background if it is close to its expected
       background colour, or (if asked) is a darker shade of it, a soft shadow. Each pixel is compared
       with its own expected colour, never with its neighbour, so the growth cannot creep
       across the subject's soft edges.
    3. Anything the growth could not reach stays, so holes inside the subject never open up.
    4. Small specks left floating in the background are cleared too.

    `strength` (10 to 90) is how far a colour may be from the background and still go.
    `shadows` also clears darker shades of the background: turn it on for soft drop shadows,
    leave it off when the subject has pale greys or shades of the background colour. */
export function autoMask(src: ImageData, strength = 42, shadows = false): Uint8Array {
  // a thin frame drawn around the picture (a border line) is not the background: work inside it
  const [t, r, b, l] = frameInsets(src)
  if (t + r + b + l === 0) return maskInside(src, strength, shadows)
  const W = src.width, iw = W - l - r, ih = src.height - t - b
  const inner = new Uint8ClampedArray(iw * ih * 4)
  for (let y = 0; y < ih; y++) inner.set(src.data.subarray(((y + t) * W + l) * 4, ((y + t) * W + l + iw) * 4), y * iw * 4)
  const m = maskInside({ width: iw, height: ih, data: inner, colorSpace: 'srgb' } as ImageData, strength, shadows)
  const out = new Uint8Array(W * src.height)
  for (let y = 0; y < ih; y++) out.set(m.subarray(y * iw, (y + 1) * iw), (y + t) * W + l)
  return out
}

/** How thick a plain border around the picture is on each side (top, right, bottom, left), or
    zeros when there is none: a few lines of one colour, then clearly another colour inside. */
export function frameInsets(src: ImageData): [number, number, number, number] {
  const { width: w, height: h, data: d } = src
  const most = Math.max(1, Math.min(16, Math.floor(Math.min(w, h) * 0.06)))
  // the typical colour of one line, and how much of the line is that colour
  const lineInfo = (side: number, k: number) => {
    const len = side % 2 ? h : w
    const at = (j: number) => (side === 0 ? k * w + j : side === 1 ? j * w + (w - 1 - k) : side === 2 ? (h - 1 - k) * w + j : j * w + k) * 4
    const step = Math.max(1, Math.floor(len / 200))
    const rs: number[] = [], gs: number[] = [], bs: number[] = []
    for (let j = 0; j < len; j += step) { const i = at(j); rs.push(d[i]); gs.push(d[i + 1]); bs.push(d[i + 2]) }
    const med = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1]
    const c: Rgb = [med([...rs]), med([...gs]), med([...bs])]
    let same = 0
    for (let q = 0; q < rs.length; q++) if (dist(rs[q], gs[q], bs[q], c[0], c[1], c[2]) < 900) same++
    return { c, share: same / rs.length }
  }
  const insets = [0, 1, 2, 3].map((side) => {
    const outer = lineInfo(side, 0)
    if (outer.share < 0.9) return 0
    for (let k = 1; k <= most; k++) {
      const li = lineInfo(side, k)
      if (dist(li.c[0], li.c[1], li.c[2], outer.c[0], outer.c[1], outer.c[2]) < 900) {
        if (li.share < 0.9) return 0
        continue
      }
      // a different colour inside: a frame, if the inside is also plain where it starts
      return li.share >= 0.6 ? k : 0
    }
    return 0
  })
  // a frame goes all the way round; a picture with one plain edge is not framed
  return insets.filter((v) => v > 0).length >= 3 ? (insets as [number, number, number, number]) : [0, 0, 0, 0]
}

function maskInside(src: ImageData, strength: number, shadows: boolean): Uint8Array {
  const { width: w, height: h, data: d } = src
  const n = w * h
  const mask = new Uint8Array(n).fill(255)
  for (let p = 0; p < n; p++) if (d[p * 4 + 3] < 128) mask[p] = 0

  // 1. edge colours, each a median over a short stretch so a subject touching the edge is outvoted
  const line = (len: number, at: (k: number) => number) => {
    const out = new Float32Array(len * 3)
    const r = Math.max(2, Math.round(len * 0.04))
    const buf: number[][] = [[], [], []]
    for (let k = 0; k < len; k++) {
      buf[0].length = buf[1].length = buf[2].length = 0
      for (let j = Math.max(0, k - r); j <= Math.min(len - 1, k + r); j++) {
        const i = at(j) * 4
        buf[0].push(d[i]); buf[1].push(d[i + 1]); buf[2].push(d[i + 2])
      }
      for (let c = 0; c < 3; c++) { buf[c].sort((x, y) => x - y); out[k * 3 + c] = buf[c][buf[c].length >> 1] }
    }
    return out
  }
  const top = line(w, (x) => x), bottom = line(w, (x) => (h - 1) * w + x)
  const left = line(h, (y) => y * w), right = line(h, (y) => y * w + w - 1)
  const c00 = [0, 1, 2].map((c) => (top[c] + left[c]) / 2), c10 = [0, 1, 2].map((c) => (top[(w - 1) * 3 + c] + right[c]) / 2)
  const c01 = [0, 1, 2].map((c) => (bottom[c] + left[(h - 1) * 3 + c]) / 2), c11 = [0, 1, 2].map((c) => (bottom[(w - 1) * 3 + c] + right[(h - 1) * 3 + c]) / 2)
  // the expected background at (x, y): a Coons patch blended in from the four edges
  const expected = (x: number, y: number, c: number) => {
    const u = w > 1 ? x / (w - 1) : 0, v = h > 1 ? y / (h - 1) : 0
    return (1 - v) * top[x * 3 + c] + v * bottom[x * 3 + c] + (1 - u) * left[y * 3 + c] + u * right[y * 3 + c]
      - ((1 - u) * (1 - v) * c00[c] + u * (1 - v) * c10[c] + (1 - u) * v * c01[c] + u * v * c11[c])
  }

  // strength 42 (the default) lets through about the noise of a JPG backdrop, not a pale subject
  const near = (strength * 0.45) ** 2 * 9
  const isBackground = (p: number) => {
    const i = p * 4
    if (d[i + 3] < 128) return true
    const x = p % w, y = (p - x) / w
    const er = expected(x, y, 0), eg = expected(x, y, 1), eb = expected(x, y, 2)
    if (dist(d[i], d[i + 1], d[i + 2], er, eg, eb) < near) return true
    if (!shadows) return false
    // a soft shadow: the same colour, only darker (every channel shrunk by about the same amount)
    const kr = d[i] / Math.max(8, er), kg = d[i + 1] / Math.max(8, eg), kb = d[i + 2] / Math.max(8, eb)
    const k = (kr + kg + kb) / 3
    const spread = Math.max(Math.abs(kr - k), Math.abs(kg - k), Math.abs(kb - k))
    return k > 0.35 && k < 1 && spread < 0.05 + strength / 900
  }

  // 2. grow from the edge
  const seen = new Uint8Array(n)
  const stack: number[] = []
  const seed = (p: number) => { if (!seen[p] && isBackground(p)) { seen[p] = 1; mask[p] = 0; stack.push(p) } }
  for (let x = 0; x < w; x++) { seed(x); seed((h - 1) * w + x) }
  for (let y = 0; y < h; y++) { seed(y * w); seed(y * w + w - 1) }
  while (stack.length) {
    const p = stack.pop()!
    const x = p % w, y = (p - x) / w
    if (x > 0) seed(p - 1)
    if (x < w - 1) seed(p + 1)
    if (y > 0) seed(p - w)
    if (y < h - 1) seed(p + w)
  }

  // 3b. pockets: background enclosed by the subject (between legs, inside a loop of smoke) is
  // cleared when it is a sizeable patch of almost exactly the background colour. Small spots
  // of that colour (the white of an eye, a highlight) are part of the subject and stay.
  const exact = near / 9
  const minPocket = Math.max(16, n * 0.0015)
  // the main background colour, when one colour makes up most of what was cleared (pixel art and
  // flat backdrops): pockets of exactly that colour count too, wherever they are
  const tally = new Map<number, number>()
  let cleared = 0
  for (let p = 0; p < n; p++) {
    if (mask[p] || d[p * 4 + 3] < 128) continue
    const k = ((d[p * 4] >> 2) << 12) | ((d[p * 4 + 1] >> 2) << 6) | (d[p * 4 + 2] >> 2)
    tally.set(k, (tally.get(k) ?? 0) + 1)
    cleared++
  }
  let main: Rgb | null = null
  if (cleared) {
    const [k, c] = [...tally].reduce((a, b) => (b[1] > a[1] ? b : a))
    if (c > cleared * 0.5) main = [((k >> 12) << 2) + 2, (((k >> 6) & 63) << 2) + 2, ((k & 63) << 2) + 2]
  }
  const likeBackground = (q: number) => {
    const i = q * 4, x = q % w, y = (q - x) / w
    if (main && dist(d[i], d[i + 1], d[i + 2], main[0], main[1], main[2]) < exact) return true
    return dist(d[i], d[i + 1], d[i + 2], expected(x, y, 0), expected(x, y, 1), expected(x, y, 2)) < exact
  }
  const pocketSeen = new Uint8Array(n)
  const pocket: number[] = []
  for (let p0 = 0; p0 < n; p0++) {
    if (!mask[p0] || pocketSeen[p0]) continue
    pocketSeen[p0] = 1
    if (!likeBackground(p0)) continue
    pocket.length = 0
    pocket.push(p0)
    for (let k = 0; k < pocket.length; k++) {
      const p = pocket[k], x = p % w, y = (p - x) / w
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) {
        if (q < 0 || pocketSeen[q] || !mask[q] || !likeBackground(q)) continue
        pocketSeen[q] = 1
        pocket.push(q)
      }
    }
    if (pocket.length >= minPocket) for (const p of pocket) mask[p] = 0
  }

  // 4. clear specks: kept areas smaller than 0.2% of the image
  const label = new Uint8Array(n)
  const minSize = Math.max(4, n * 0.002)
  const comp: number[] = []
  for (let p0 = 0; p0 < n; p0++) {
    if (!mask[p0] || label[p0]) continue
    comp.length = 0
    comp.push(p0)
    label[p0] = 1
    for (let k = 0; k < comp.length; k++) {
      const p = comp[k], x = p % w, y = (p - x) / w
      if (x > 0 && mask[p - 1] && !label[p - 1]) { label[p - 1] = 1; comp.push(p - 1) }
      if (x < w - 1 && mask[p + 1] && !label[p + 1]) { label[p + 1] = 1; comp.push(p + 1) }
      if (y > 0 && mask[p - w] && !label[p - w]) { label[p - w] = 1; comp.push(p - w) }
      if (y < h - 1 && mask[p + w] && !label[p + w]) { label[p + w] = 1; comp.push(p + w) }
    }
    if (comp.length < minSize) for (const p of comp) mask[p] = 0
  }

  // soften the edge by one pixel, so shrinking gives clean outlines instead of jaggies
  const soft = new Uint8Array(mask)
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x
      if (!mask[p]) continue
      const k = (mask[p - 1] ? 1 : 0) + (mask[p + 1] ? 1 : 0) + (mask[p - w] ? 1 : 0) + (mask[p + w] ? 1 : 0)
      if (k < 4) soft[p] = 160 + k * 24
    }
  return soft
}

/** Turn the AI model's answer (a square map of how likely each pixel is the subject) into a
    mask the size of the image. */
export function aiMask(raw: Float32Array, size: number, w: number, h: number): Uint8Array {
  let lo = Infinity, hi = -Infinity
  for (let i = 0; i < raw.length; i++) { const v = raw[i]; if (v < lo) lo = v; if (v > hi) hi = v }
  const span = hi - lo || 1
  const out = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    const fy = ((y + 0.5) / h) * size - 0.5
    const y0 = Math.max(0, Math.floor(fy)), y1 = Math.min(size - 1, y0 + 1), ty = Math.max(0, fy - y0)
    for (let x = 0; x < w; x++) {
      const fx = ((x + 0.5) / w) * size - 0.5
      const x0 = Math.max(0, Math.floor(fx)), x1 = Math.min(size - 1, x0 + 1), tx = Math.max(0, fx - x0)
      const v =
        (raw[y0 * size + x0] * (1 - tx) + raw[y0 * size + x1] * tx) * (1 - ty) +
        (raw[y1 * size + x0] * (1 - tx) + raw[y1 * size + x1] * tx) * ty
      const p = (v - lo) / span
      // a firm edge: below 0.3 goes, above 0.7 stays, a soft blend in between
      out[y * w + x] = Math.max(0, Math.min(255, Math.round(((p - 0.3) / 0.4) * 255)))
    }
  }
  return out
}

/** Pick `k` colours that represent the image well: k-means, seeded the k-means++ way with a
    fixed random sequence, so the same image always gives the same palette. */
export function kmeans(d: Uint8ClampedArray, k: number): Rgb[] {
  const px: number[] = []
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] >= 128) px.push(d[i], d[i + 1], d[i + 2])
  const n = px.length / 3
  if (!n) return [[0, 0, 0]]
  // at most about 20 000 samples, spread evenly over the image
  const step = Math.max(1, Math.floor(n / 20000))
  const s: number[] = []
  for (let i = 0; i < n; i += step) s.push(px[i * 3], px[i * 3 + 1], px[i * 3 + 2])
  const m = s.length / 3
  let seed = 1234567
  const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
  const cent: number[][] = []
  const first = Math.floor(rand() * m)
  cent.push([s[first * 3], s[first * 3 + 1], s[first * 3 + 2]])
  const dmin = new Float64Array(m).fill(Infinity)
  while (cent.length < Math.min(k, m)) {
    const c = cent[cent.length - 1]
    let total = 0
    for (let i = 0; i < m; i++) {
      const v = dist(s[i * 3], s[i * 3 + 1], s[i * 3 + 2], c[0], c[1], c[2])
      if (v < dmin[i]) dmin[i] = v
      total += dmin[i]
    }
    if (total === 0) break
    let t = rand() * total, pick = 0
    for (let i = 0; i < m; i++) { t -= dmin[i]; if (t <= 0) { pick = i; break } }
    cent.push([s[pick * 3], s[pick * 3 + 1], s[pick * 3 + 2]])
  }
  const kk = cent.length
  const assign = new Int32Array(m)
  for (let iter = 0; iter < 12; iter++) {
    let moved = 0
    for (let i = 0; i < m; i++) {
      let bi = 0, bd = Infinity
      for (let j = 0; j < kk; j++) {
        const v = dist(s[i * 3], s[i * 3 + 1], s[i * 3 + 2], cent[j][0], cent[j][1], cent[j][2])
        if (v < bd) { bd = v; bi = j }
      }
      if (assign[i] !== bi) { assign[i] = bi; moved++ }
    }
    const sum = Array.from({ length: kk }, () => [0, 0, 0, 0])
    for (let i = 0; i < m; i++) { const a = sum[assign[i]]; a[0] += s[i * 3]; a[1] += s[i * 3 + 1]; a[2] += s[i * 3 + 2]; a[3]++ }
    for (let j = 0; j < kk; j++) if (sum[j][3]) cent[j] = [sum[j][0] / sum[j][3], sum[j][1] / sum[j][3], sum[j][2] / sum[j][3]]
    if (iter > 0 && moved < m * 0.002) break
  }
  // dark to light, which reads better as a swatch row
  return cent
    .map((c) => c.map((v) => Math.round(v)) as Rgb)
    .sort((a, b) => 0.299 * a[0] + 0.587 * a[1] + 0.114 * a[2] - (0.299 * b[0] + 0.587 * b[1] + 0.114 * b[2]))
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => v / 16 - 0.5)

/** Map every pixel to its closest palette colour, with optional ordered dithering. */
export function quantise(d: Uint8ClampedArray, w: number, palette: Rgb[], dither: 0 | 1 | 2) {
  const spread = dither === 0 ? 0 : dither === 1 ? 24 : 48
  const cache = new Map<number, number>()
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    if (d[i + 3] < 128) { d[i + 3] = 0; continue }
    const x = p % w, y = (p - x) / w
    const t = spread ? BAYER[(y & 3) * 4 + (x & 3)] * spread : 0
    const r = d[i] + t, g = d[i + 1] + t, b = d[i + 2] + t
    const key = ((Math.max(0, Math.min(255, r)) >> 2) << 12) | ((Math.max(0, Math.min(255, g)) >> 2) << 6) | (Math.max(0, Math.min(255, b)) >> 2)
    let bi = cache.get(key)
    if (bi === undefined) {
      let bd = Infinity
      bi = 0
      for (let j = 0; j < palette.length; j++) {
        const c = palette[j]
        const v = dist(r, g, b, c[0], c[1], c[2])
        if (v < bd) { bd = v; bi = j }
      }
      cache.set(key, bi)
    }
    const c = palette[bi]
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255
  }
}

/** Every distinct opaque colour, for the "keep every colour" setting. */
function coloursIn(d: Uint8ClampedArray): Rgb[] {
  const seen = new Set<number>()
  for (let i = 0; i < d.length; i += 4) if (d[i + 3]) seen.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2])
  return [...seen].slice(0, 256).map((v) => [v >> 16, (v >> 8) & 255, v & 255] as Rgb)
}

/** A one-pixel line in `colour` around every opaque area, drawn on the transparent pixels
    that touch it (side by side, not corners: the usual pixel-art outline). */
export function outline(d: Uint8ClampedArray, w: number, h: number, colour: Rgb) {
  const solid = new Uint8Array(w * h)
  for (let p = 0; p < w * h; p++) solid[p] = d[p * 4 + 3] ? 1 : 0
  for (let p = 0; p < w * h; p++) {
    if (solid[p]) continue
    const x = p % w, y = (p - x) / w
    if ((x > 0 && solid[p - 1]) || (x < w - 1 && solid[p + 1]) || (y > 0 && solid[p - w]) || (y < h - 1 && solid[p + w])) {
      const i = p * 4
      d[i] = colour[0]; d[i + 1] = colour[1]; d[i + 2] = colour[2]; d[i + 3] = 255
    }
  }
}

/** The whole job, from decoded source pixels to the finished pixel art. */
export function pixelate(src: ImageData, o: Options): Result {
  const w = Math.max(1, Math.min(o.width, src.width))
  const h = Math.max(1, Math.round((src.height / src.width) * w))
  const m = o.mask ? masked(src, o.mask) : src
  const d = o.sharp ? shrinkSharp(m, w, h) : shrink(m, w, h)
  adjust(d, o.contrast, o.saturation)
  let palette: Rgb[]
  if (o.palette === 'none') {
    for (let i = 3; i < d.length; i += 4) d[i] = d[i] < 128 ? 0 : 255
    palette = coloursIn(d)
  } else {
    palette = o.palette === 'auto'
      ? (o.fixedPalette?.length ? o.fixedPalette.map((c) => [...c] as Rgb) : kmeans(d, o.colours))
      : PALETTES[o.palette].colours.map((c) => [...c] as Rgb)
    quantise(d, w, palette, o.dither)
  }
  if (o.outline) {
    const darkest = [...palette].sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]))[0] ?? [0, 0, 0]
    // a very dark palette colour reads as a line; otherwise use near-black
    outline(d, w, h, darkest[0] + darkest[1] + darkest[2] < 180 ? darkest : [20, 16, 24])
  }
  // only the colours actually used, for the swatches and the palette file
  if (o.palette !== 'none') {
    const used = new Set<number>()
    for (let i = 0; i < d.length; i += 4) if (d[i + 3]) used.add((d[i] << 16) | (d[i + 1] << 8) | d[i + 2])
    palette = palette.filter((c) => used.has((c[0] << 16) | (c[1] << 8) | c[2]))
    if (o.outline) {
      const known = new Set(palette.map((c) => (c[0] << 16) | (c[1] << 8) | c[2]))
      for (const v of used) if (!known.has(v)) palette.unshift([v >> 16, (v >> 8) & 255, v & 255])
    }
  }
  return { width: w, height: h, data: d, palette }
}

/* ---------------------------------------------------------------- the pixel-art look
   Shared by the tools that make sprites (the 3D tool here, the same recipe in the Sprite
   Sheet Maker): what turns "a small picture" into something that reads as pixel art. */

export type PixelStyle = {
  /** 'auto' picks `colours` colours from the art; a name uses that palette; 'none' keeps every colour. */
  palette: Options['palette']
  colours: number
  dither: 0 | 1 | 2
  /** A little more contrast and colour first, so the palette is not muddy. */
  boost: boolean
  /** Remove lone pixels that make the art look noisy rather than hand-placed. */
  cleanup: boolean
  /** Darken the outermost pixels with a shade of their own colour ("sel-out"), instead of a flat black line. */
  shadeEdges: boolean
}

export const DEFAULT_STYLE: PixelStyle = { palette: 'auto', colours: 16, dither: 0, boost: true, cleanup: true, shadeEdges: true }

/** Hard edges: alpha becomes 0 or 255, and half-transparent edge colours are brightened back
    to what they were before they were blended with nothing. Then the optional boost. */
export function prepare(d: Uint8ClampedArray, boost: boolean) {
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3]
    if (a < 128) { d[i] = d[i + 1] = d[i + 2] = d[i + 3] = 0; continue }
    if (a < 255) { d[i] = Math.min(255, (d[i] * 255) / a); d[i + 1] = Math.min(255, (d[i + 1] * 255) / a); d[i + 2] = Math.min(255, (d[i + 2] * 255) / a) }
    d[i + 3] = 255
  }
  if (boost) adjust(d, 12, 22)
}

/** The palette a style asks for, picked from `sample` (prepared pixels) when it is 'auto'. */
export function paletteFor(style: PixelStyle, sample: Uint8ClampedArray): Rgb[] | null {
  if (style.palette === 'none') return null
  if (style.palette === 'auto') return kmeans(sample, style.colours)
  return PALETTES[style.palette].colours.map((c) => [...c] as Rgb)
}

/** Remove lone pixels: an opaque pixel that matches none of its four neighbours takes the
    colour most of them share (3 or more), and a single pixel with nothing around it goes. */
export function cleanup(d: Uint8ClampedArray, w: number, h: number) {
  const src = new Uint8ClampedArray(d)
  const key = (p: number) => (src[p * 4 + 3] ? ((src[p * 4] << 16) | (src[p * 4 + 1] << 8) | src[p * 4 + 2]) : -1)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = y * w + x
      const me = key(p)
      if (me < 0) continue
      const nb = [x > 0 ? key(p - 1) : -1, x < w - 1 ? key(p + 1) : -1, y > 0 ? key(p - w) : -1, y < h - 1 ? key(p + w) : -1]
      if (nb.includes(me)) continue
      if (nb.every((k) => k < 0)) { d[p * 4 + 3] = 0; continue }
      for (const k of nb) {
        if (k < 0) continue
        if (nb.filter((j) => j === k).length >= 3) {
          d[p * 4] = k >> 16; d[p * 4 + 1] = (k >> 8) & 255; d[p * 4 + 2] = k & 255
          break
        }
      }
    }
}

/** Sel-out, lit from the top left: every opaque pixel on the edge of the shape (touching
    see-through, side by side) is reshaded with its own colour. Edges facing away from the
    light (right and bottom) get a darker shade, edges facing it (top and left) a lighter one,
    which is how pixel artists outline. With a palette, the shades come from the palette;
    a colour with no darker (or lighter) palette neighbour is left alone. */
/** Hue (0 to 360) and saturation (0 to 1) of a colour. */
function hueSat(r: number, g: number, b: number): [number, number] {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), c = mx - mn
  if (!mx || c < 1) return [0, 0]
  let hue = mx === r ? ((g - b) / c) % 6 : mx === g ? (b - r) / c + 2 : (r - g) / c + 4
  hue *= 60
  if (hue < 0) hue += 360
  // dark colours count as grey: their saturation is not visible
  return [hue, (c / mx) * Math.min(1, mx / 60)]
}

export function shadeEdges(d: Uint8ClampedArray, w: number, h: number, palette: Rgb[] | null) {
  const solid = new Uint8Array(w * h)
  for (let p = 0; p < w * h; p++) solid[p] = d[p * 4 + 3] ? 1 : 0
  const lumOf = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b
  const cache = new Map<number, Rgb | null>()
  const shade = (r: number, g: number, b: number, dark: boolean): Rgb | null => {
    const key = ((r << 16) | (g << 8) | b) * 2 + (dark ? 1 : 0)
    if (cache.has(key)) return cache.get(key)!
    const lum = lumOf(r, g, b)
    // the wanted shade: darker and a touch cooler, or lighter and a touch warmer
    const t: Rgb = dark ? [r * 0.55, g * 0.55, b * 0.6 + 10] : [r + (255 - r) * 0.3 + 6, g + (255 - g) * 0.3, b + (255 - b) * 0.25]
    let out: Rgb | null = null
    if (palette && palette.length > 1) {
      let bd = Infinity
      const [sh, ss] = hueSat(r, g, b)
      for (const q of palette) {
        const ql = lumOf(q[0], q[1], q[2])
        if (dark ? ql > lum - 8 : ql < lum + 8) continue
        // stay in the colour's family: greys take greys, colours take a similar hue
        const [qh, qs] = hueSat(q[0], q[1], q[2])
        if (Math.abs(qs - ss) > 0.3) continue
        if (ss > 0.2 && qs > 0.2 && Math.min(Math.abs(qh - sh), 360 - Math.abs(qh - sh)) > 45) continue
        const v = dist(t[0], t[1], t[2], q[0], q[1], q[2])
        if (v < bd) { bd = v; out = q }
      }
      // too far from the colour's own family: better leave the pixel as it is
      if (out && bd > 9 * 48 * 48) out = null
    } else if (dark ? lum > 24 : lum < 235) out = t.map((v) => Math.max(0, Math.min(255, Math.round(v)))) as Rgb
    cache.set(key, out)
    return out
  }
  const src = new Uint8ClampedArray(d)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = y * w + x
      if (!solid[p]) continue
      const open = (q: number, ok: boolean) => !ok || !solid[q]
      const up = open(p - w, y > 0), left = open(p - 1, x > 0), down = open(p + w, y < h - 1), right = open(p + 1, x < w - 1)
      if (!(up || left || down || right)) continue
      // facing away from the light wins: thin parts touching both sides get the dark shade
      const i = p * 4
      const c = shade(src[i], src[i + 1], src[i + 2], down || right)
      if (c) { d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2] }
    }
}

/** The whole look on prepared pixels: palette (with dithering), clean-up, shaded edges. */
export function stylize(d: Uint8ClampedArray, w: number, h: number, style: PixelStyle, palette: Rgb[] | null) {
  if (palette) quantise(d, w, palette, style.dither)
  if (style.cleanup) cleanup(d, w, h)
  if (style.shadeEdges) shadeEdges(d, w, h, palette)
}

/* ---------------------------------------------------------------- art that is already pixel art
   An enlarged sprite or a screenshot of a pixel game is a grid of solid blocks, often at an
   odd scale (14.5 screen pixels per art pixel) with slightly soft borders. Shrinking that by
   averaging blends neighbouring blocks into muddy in-between colours. Instead: find the grid,
   then read each block's colour from its middle. */

export type Grid = { sx: number; sy: number; ox: number; oy: number; w: number; h: number }

/** Where colours change along one axis, as positions. A soft (blurred) border counts once,
    at its middle, so enlarged art that was smoothed still lines up with its grid. */
function changes(d: Uint8ClampedArray, w: number, h: number, alongX: boolean) {
  const pos: number[] = []
  const lines = alongX ? h : w, len = alongX ? w : h
  const stepLine = Math.max(1, Math.floor(lines / 160))
  for (let l = 0; l < lines; l += stepLine) {
    let last = -9, start = -9
    for (let k = 1; k < len; k++) {
      const a = (alongX ? l * w + k - 1 : (k - 1) * w + l) * 4
      const b = (alongX ? l * w + k : k * w + l) * 4
      const v = Math.abs(d[a] - d[b]) + Math.abs(d[a + 1] - d[b + 1]) + Math.abs(d[a + 2] - d[b + 2]) + Math.abs(d[a + 3] - d[b + 3])
      if (v > 60) {
        if (k - last > 1) {
          if (start > 0) pos.push((start + last) / 2)
          start = k
        }
        last = k
      }
    }
    if (start > 0) pos.push((start + last) / 2)
  }
  return pos
}

/** The block size and offset that line up best with where colours change: a comb that is
    tried at every size from 2 to 48 in small steps. Returns null for ordinary images. */
function period(pos: number[], floor = 0.42): { size: number; offset: number; score: number } | null {
  if (pos.length < 40) return null
  if (pos.length > 4000) { const k = Math.floor(pos.length / 4000); pos = pos.filter((_, i) => i % k === 0) }
  let best = { size: 0, offset: 0, score: 0 }
  for (let p = 2; p <= 48; p += p < 8 ? 0.02 : 0.05) {
    let c = 0, s = 0
    for (const x of pos) { const a = (2 * Math.PI * x) / p; c += Math.cos(a); s += Math.sin(a) }
    // how tightly the changes sit on the comb's teeth, 0 to 1; larger sizes are slightly
    // preferred so that a size and its half do not tie
    const score = (Math.hypot(c, s) / pos.length) * (1 + p / 400)
    if (score > best.score) best = { size: p, offset: ((Math.atan2(s, c) / (2 * Math.PI)) * p + p) % p, score }
  }
  // a whole multiple of a smaller size that scores almost as well is really the smaller one
  return best.score > floor ? best : null
}

/** Find the pixel grid of art that is already pixel art, or null when the image is not. */
export function detectGrid(src: ImageData, floor = 0.42): Grid | null {
  const { width: w, height: h, data: d } = src
  const px = period(changes(d, w, h, true), floor)
  const py = period(changes(d, w, h, false), floor)
  if (!px || !py) return null
  // blocks are square in nearly all pixel art: if the two sizes differ a lot, trust neither
  if (Math.abs(px.size - py.size) / Math.min(px.size, py.size) > 0.12) return null
  if (px.size < 2.5) return null // 1 or 2 px blocks: not worth treating specially
  const sx = px.size, sy = py.size
  // the comb's offset is where block edges fall, which is where the first block starts
  const ox = px.offset, oy = py.offset
  const gx = ((ox % sx) + sx) % sx, gy = ((oy % sy) + sy) % sy
  return { sx, sy, ox: gx, oy: gy, w: Math.max(1, Math.floor((w - gx) / sx)), h: Math.max(1, Math.floor((h - gy) / sy)) }
}

/** The pixel grid of an animation that is already pixel art. A few frames are looked at; when
    most of them show the same grid a weaker match is enough, which catches GIFs that were
    smoothed or recompressed when they were enlarged. */
export function detectClipGrid(frames: ImageData[]): Grid | null {
  if (frames.length < 3) return frames[0] ? detectGrid(frames[0]) : null
  const picks = Array.from({ length: Math.min(5, frames.length) }, (_, i) => frames[Math.round((i * (frames.length - 1)) / Math.max(1, Math.min(5, frames.length) - 1))])
  const need = Math.max(2, Math.ceil(picks.length * 0.6))
  const found = picks.map((f) => detectGrid(f, 0.35)).filter((g): g is Grid => !!g)
  if (found.length < need) return null
  const size = [...found].sort((a, b) => a.sx - b.sx)[found.length >> 1].sx
  const agree = found.filter((g) => Math.abs(g.sx - size) / size <= 0.03)
  return agree.length >= need ? agree[0] : null
}

/** The art at its own size: each block's colour is the most common one in its middle half,
    so soft borders and compression noise never leak in. Blocks of the same colour then share
    one exact value (the average over all of them), so the art keeps its real, small palette. */
export function unscale(src: ImageData, g: Grid): ImageData {
  const { width: W, data: d } = src
  const keyOf = (i: number) => (d[i + 3] < 128 ? -1 : ((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3))
  const win = new Int32Array(g.w * g.h).fill(-1)
  const sums = new Map<number, [number, number, number, number]>()
  const counts = new Map<number, number>()
  for (let by = 0; by < g.h; by++)
    for (let bx = 0; bx < g.w; bx++) {
      counts.clear()
      const x0 = Math.floor(g.ox + bx * g.sx + g.sx * 0.25), x1 = Math.max(x0 + 1, Math.floor(g.ox + bx * g.sx + g.sx * 0.75))
      const y0 = Math.floor(g.oy + by * g.sy + g.sy * 0.25), y1 = Math.max(y0 + 1, Math.floor(g.oy + by * g.sy + g.sy * 0.75))
      let bestKey = -1, bestN = 0
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) {
          const k = keyOf((y * W + x) * 4)
          const n = (counts.get(k) ?? 0) + 1
          counts.set(k, n)
          if (n > bestN) { bestN = n; bestKey = k }
        }
      win[by * g.w + bx] = bestKey
      if (bestKey < 0) continue
      const acc = sums.get(bestKey) ?? [0, 0, 0, 0]
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) {
          const i = (y * W + x) * 4
          if (keyOf(i) === bestKey) { acc[0] += d[i]; acc[1] += d[i + 1]; acc[2] += d[i + 2]; acc[3]++ }
        }
      sums.set(bestKey, acc)
    }
  // near-identical colours (one step apart, from noise) become one
  const keys = [...sums.keys()].sort((a, b) => sums.get(b)![3] - sums.get(a)![3])
  const merged = new Map<number, number>()
  const kept: { k: number; r: number; g: number; b: number }[] = []
  for (const k of keys) {
    const a = sums.get(k)!
    const r = a[0] / a[3], gg = a[1] / a[3], b = a[2] / a[3]
    const twin = kept.find((q) => dist(q.r, q.g, q.b, r, gg, b) < 9 * 14 * 14)
    if (twin) merged.set(k, twin.k)
    else { kept.push({ k, r, g: gg, b }); merged.set(k, k) }
  }
  const colour = new Map(kept.map((q) => [q.k, [Math.round(q.r), Math.round(q.g), Math.round(q.b)]]))
  const out = new Uint8ClampedArray(g.w * g.h * 4)
  for (let p = 0; p < win.length; p++) {
    if (win[p] < 0) continue
    const c = colour.get(merged.get(win[p])!)!
    out[p * 4] = c[0]; out[p * 4 + 1] = c[1]; out[p * 4 + 2] = c[2]; out[p * 4 + 3] = 255
  }
  return { width: g.w, height: g.h, data: out, colorSpace: 'srgb' } as ImageData
}

/** Shrink keeping hard edges: each output pixel takes the most common colour of the area it
    covers (colours within a small step count as one), instead of the average. Right for
    flat art, cartoons and pixel art; photos look better averaged. */
export function shrinkSharp(src: ImageData, w: number, h: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h * 4)
  const sx = src.width / w, sy = src.height / h
  const s = src.data
  const counts = new Map<number, number>()
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * sy), y1 = Math.max(y0 + 1, Math.floor((y + 1) * sy))
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * sx), x1 = Math.max(x0 + 1, Math.floor((x + 1) * sx))
      counts.clear()
      let bestKey = -1, bestN = 0
      for (let yy = y0; yy < y1; yy++)
        for (let xx = x0; xx < x1; xx++) {
          const i = (yy * src.width + xx) * 4
          const k = s[i + 3] < 128 ? -1 : ((s[i] >> 4) << 8) | ((s[i + 1] >> 4) << 4) | (s[i + 2] >> 4)
          const n = (counts.get(k) ?? 0) + 1
          counts.set(k, n)
          if (n > bestN) { bestN = n; bestKey = k }
        }
      const o = (y * w + x) * 4
      if (bestKey < 0) continue
      let r = 0, g = 0, b = 0, n = 0
      for (let yy = y0; yy < y1; yy++)
        for (let xx = x0; xx < x1; xx++) {
          const i = (yy * src.width + xx) * 4
          if (s[i + 3] >= 128 && (((s[i] >> 4) << 8) | ((s[i + 1] >> 4) << 4) | (s[i + 2] >> 4)) === bestKey) { r += s[i]; g += s[i + 1]; b += s[i + 2]; n++ }
        }
      out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255
    }
  }
  return out
}

/** Flat art (cartoons, pixel art, logos) has few distinct colours; photos have thousands. */
export function looksFlat(src: ImageData) {
  const seen = new Set<number>()
  const d = src.data
  const step = Math.max(1, Math.floor(d.length / 4 / 60000)) * 4
  for (let i = 0; i < d.length; i += step) if (d[i + 3] >= 128) seen.add(((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3))
  return seen.size < 1500
}

/* ------------------------------------------------------------------ several characters */

/** Grow a mask by r pixels in every direction (a square), in two quick passes. */
function grow(m: Uint8Array, w: number, h: number, r: number) {
  const a = new Uint8Array(w * h), b = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    let run = 0
    // count of set pixels in the window [x - r, x + r]
    for (let x = 0; x < Math.min(w, r); x++) run += m[y * w + x] >= 128 ? 1 : 0
    for (let x = 0; x < w; x++) {
      if (x + r < w) run += m[y * w + x + r] >= 128 ? 1 : 0
      if (x - r - 1 >= 0) run -= m[y * w + x - r - 1] >= 128 ? 1 : 0
      a[y * w + x] = run > 0 ? 1 : 0
    }
  }
  for (let x = 0; x < w; x++) {
    let run = 0
    for (let y = 0; y < Math.min(h, r); y++) run += a[y * w + x]
    for (let y = 0; y < h; y++) {
      if (y + r < h) run += a[(y + r) * w + x]
      if (y - r - 1 >= 0) run -= a[(y - r - 1) * w + x]
      b[y * w + x] = run > 0 ? 1 : 0
    }
  }
  return b
}

/** The separate figures in a mask: each one's label in `labels` (1, 2, ...), biggest first, and
    its area. Small gaps are bridged first, so a hand or a sword drawn apart stays with its body.
    Only figures at least a quarter the size of the biggest (and 0.1% of the picture) count. */
export function figures(mask: Uint8Array, w: number, h: number) {
  const r = Math.max(1, Math.round(Math.min(w, h) * 0.01))
  const g = grow(mask, w, h, r)
  const lab = new Int32Array(w * h)
  const areas: number[] = [0]
  const stack = new Int32Array(w * h)
  for (let p = 0; p < w * h; p++) {
    if (!g[p] || lab[p]) continue
    const id = areas.length
    let n = 0, sp = 0, area = 0
    stack[sp++] = p
    lab[p] = id
    while (sp) {
      const q = stack[--sp]
      if (mask[q] >= 128) area++
      n++
      const x = q % w, y = (q - x) / w
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy
        if (X < 0 || Y < 0 || X >= w || Y >= h) continue
        const t = Y * w + X
        if (g[t] && !lab[t]) { lab[t] = id; stack[sp++] = t }
      }
    }
    areas.push(area)
  }
  const most = areas.reduce((m, a) => (a > m ? a : m), 0)
  const big = areas.map((a, id) => ({ id, a })).filter((f) => f.id > 0 && f.a >= Math.max(most * 0.25, w * h * 0.001)).sort((x, y) => y.a - x.a)
  return { labels: lab, figures: big }
}

/** How many characters (or big effects) an animation shows: the most that appear together in
    at least two of the frames looked at (or 15% of them). In fights they overlap and leave the
    picture, so one frame, or the most common count, says too little. */
export function countFigures(counts: number[]) {
  const c = [...counts].sort((a, b) => b - a)
  if (c.length <= 1) return c[0] ?? 0
  const need = Math.max(2, Math.ceil(c.length * 0.15))
  return c.length >= need ? c[need - 1] : c[0]
}

/** The mask with only the biggest figure kept. */
export function keepMain(mask: Uint8Array, w: number, h: number) {
  const { labels, figures: f } = figures(mask, w, h)
  if (f.length < 2) return mask
  const id = f[0].id
  const out = new Uint8Array(mask.length)
  for (let p = 0; p < mask.length; p++) if (labels[p] === id) out[p] = mask[p]
  return out
}
