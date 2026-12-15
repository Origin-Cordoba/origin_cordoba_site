import { GIFEncoder, applyPalette, quantize } from 'gifenc'
import { canvas } from '../../lib/files'
import { detectClipGrid, unscale, type Grid, type Result } from './engine'
import { frames as gifFrames, isGif, parseGif } from './gif'

/** Longest animation read, in frames. */
export const MAX_FRAMES = 150
/** All frames together are kept under about this many pixels, so memory stays reasonable. */
const BUDGET = 16_000_000

export type Animation = {
  /** Frames at a working size (at most `work` px on the long side, and within the budget). */
  frames: ImageData[]
  /** The frames at the art's own size, when the animation is already pixel art. */
  native: ImageData[] | null
  grid: Grid | null
  /** Milliseconds per frame. */
  delays: number[]
  /** Frames in the file, when more than MAX_FRAMES were left out. */
  total: number
}

const img = (d: Uint8ClampedArray, w: number, h: number) => new ImageData(d as Uint8ClampedArray<ArrayBuffer>, w, h)

function resize(src: ImageData, w: number, h: number) {
  if (w === src.width && h === src.height) return src
  const a = canvas(src.width, src.height)
  a.getContext('2d')!.putImageData(src, 0, 0)
  const b = canvas(w, h)
  const ctx = b.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(a, 0, 0, w, h)
  return ctx.getImageData(0, 0, w, h)
}

/** Every frame of an animated GIF, or null for a still picture (or a GIF with one frame). */
export async function readAnimation(file: Blob, work: number): Promise<Animation | null> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (!isGif(bytes)) return null
  const gif = parseGif(bytes)
  if (gif.frames.length < 2) return null
  const total = gif.frames.length
  const n = Math.min(total, MAX_FRAMES)
  const { width: W, height: H } = gif
  // first pass: a few frames at full size, to find a pixel grid
  const pickAt = new Set(Array.from({ length: Math.min(5, n) }, (_, i) => Math.round((i * (n - 1)) / Math.max(1, Math.min(5, n) - 1))))
  const picks: ImageData[] = []
  let i = 0
  for (const f of gifFrames(gif)) {
    if (i >= n) break
    if (pickAt.has(i)) picks.push(img(f, W, H))
    i++
  }
  const grid = detectClipGrid(picks)
  // second pass: every frame, at the working size (and at the art's own size)
  const k = Math.min(1, work / Math.max(W, H), Math.sqrt(BUDGET / (n * W * H)))
  const w = Math.max(1, Math.round(W * k)), h = Math.max(1, Math.round(H * k))
  const frames: ImageData[] = [], native: ImageData[] = []
  i = 0
  for (const f of gifFrames(gif)) {
    if (i >= n) break
    const full = img(f, W, H)
    if (grid) native.push(unscale(full, grid))
    frames.push(resize(full, w, h))
    i++
    if (i % 10 === 0) await new Promise((r) => setTimeout(r))
  }
  return { frames, native: grid ? native : null, grid, delays: gif.frames.slice(0, n).map((f) => f.delay), total }
}

/** Enlarge colour indexes by a whole number, nearest neighbour. */
function upIndex(index: Uint8Array, w: number, h: number, s: number) {
  if (s === 1) return index
  const out = new Uint8Array(w * s * h * s)
  for (let y = 0; y < h * s; y++) {
    const row = Math.floor(y / s) * w
    for (let x = 0; x < w * s; x++) out[y * w * s + x] = index[row + Math.floor(x / s)]
  }
  return out
}

/** An animated GIF of the frames, enlarged by `scale`. Pixel art keeps its exact colours (one
    palette for the whole animation); more than 255 colours are reduced to the best 255. */
export function encodeGif(frames: Result[], delays: number[], scale: number): Blob {
  const { width: w, height: h } = frames[0]
  const colours = new Map<number, number>()
  for (const f of frames) {
    const d = f.data
    for (let i = 0; i < d.length && colours.size <= 255; i += 4) {
      if (d[i + 3] < 128) continue
      const k = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2]
      if (!colours.has(k)) colours.set(k, colours.size + 1)
    }
  }
  const enc = GIFEncoder()
  if (colours.size <= 255) {
    // exact: index 0 is see-through, then every colour used
    const palette = [[0, 0, 0], ...[...colours.keys()].map((k) => [k >> 16, (k >> 8) & 255, k & 255])]
    frames.forEach((f, n) => {
      const d = f.data
      const index = new Uint8Array(w * h)
      for (let p = 0; p < w * h; p++) index[p] = d[p * 4 + 3] < 128 ? 0 : colours.get((d[p * 4] << 16) | (d[p * 4 + 1] << 8) | d[p * 4 + 2])!
      enc.writeFrame(upIndex(index, w, h, scale), w * scale, h * scale, { palette: n === 0 ? palette : undefined, delay: delays[n] ?? 100, transparent: true, transparentIndex: 0, dispose: 2 })
    })
  } else {
    // too many colours for one GIF palette: pick 256 from a sample of every frame
    const sample = new Uint8ClampedArray(frames.length * Math.min(w * h, 20000) * 4)
    let o = 0
    for (const f of frames) {
      const step = Math.max(1, Math.floor((w * h) / 20000))
      for (let p = 0; p < w * h && o < sample.length; p += step, o += 4) sample.set(f.data.subarray(p * 4, p * 4 + 4), o)
    }
    const palette = quantize(sample.subarray(0, o), 256, { format: 'rgba4444', oneBitAlpha: true })
    const clear = palette.findIndex((c) => c[3] === 0)
    frames.forEach((f, n) => {
      const index = applyPalette(f.data, palette, 'rgba4444')
      enc.writeFrame(upIndex(index, w, h, scale), w * scale, h * scale, { palette: n === 0 ? palette : undefined, delay: delays[n] ?? 100, transparent: clear >= 0, transparentIndex: Math.max(0, clear), dispose: 2 })
    })
  }
  enc.finish()
  return new Blob([enc.bytes() as BlobPart], { type: 'image/gif' })
}

/** All frames in one picture, in rows, at true size: a sprite sheet. */
export function sheetCanvas(frames: Result[]) {
  const { width: w, height: h } = frames[0]
  const cols = Math.ceil(Math.sqrt(frames.length))
  const rows = Math.ceil(frames.length / cols)
  const c = canvas(cols * w, rows * h)
  const ctx = c.getContext('2d')!
  frames.forEach((f, i) => ctx.putImageData(new ImageData(new Uint8ClampedArray(f.data), w, h), (i % cols) * w, Math.floor(i / cols) * h))
  return { canvas: c, cols, rows }
}
