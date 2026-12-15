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
  const d = shrink(o.mask ? masked(src, o.mask) : src, w, h)
  adjust(d, o.contrast, o.saturation)
  let palette: Rgb[]
  if (o.palette === 'none') {
    for (let i = 3; i < d.length; i += 4) d[i] = d[i] < 128 ? 0 : 255
    palette = coloursIn(d)
  } else {
    palette = o.palette === 'auto' ? kmeans(d, o.colours) : PALETTES[o.palette].colours.map((c) => [...c] as Rgb)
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
