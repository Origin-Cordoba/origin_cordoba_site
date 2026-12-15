/* A small GIF reader: every frame of an animated GIF as full RGBA pictures, with each frame
   drawn over the last the way browsers do (offsets, transparency and the disposal methods).
   About 150 lines instead of a library; nothing here touches the page. */

export type GifFrame = {
  x: number; y: number; w: number; h: number
  /** Milliseconds this frame stays on screen. */
  delay: number
  disposal: number
  transparent: number
  palette: Uint8Array
  interlaced: boolean
  minCode: number
  /** The image data's sub-blocks, joined. */
  data: Uint8Array
}

export type Gif = { width: number; height: number; frames: GifFrame[] }

export const isGif = (b: Uint8Array) => b.length > 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46

/** Read the file's structure. The pictures themselves are decoded by `frames`. */
export function parseGif(b: Uint8Array): Gif {
  let p = 6
  const u16 = () => { const v = b[p] | (b[p + 1] << 8); p += 2; return v }
  const width = u16(), height = u16()
  const flags = b[p++]
  p += 2 // background colour, aspect ratio
  let global: Uint8Array | null = null
  if (flags & 0x80) {
    const n = 3 * (1 << ((flags & 7) + 1))
    global = b.subarray(p, p + n)
    p += n
  }
  const subBlocks = () => {
    const parts: Uint8Array[] = []
    let len = 0
    while (p < b.length) {
      const n = b[p++]
      if (!n) break
      parts.push(b.subarray(p, p + n))
      len += n
      p += n
    }
    const out = new Uint8Array(len)
    let o = 0
    for (const part of parts) { out.set(part, o); o += part.length }
    return out
  }
  const frames: GifFrame[] = []
  let delay = 100, disposal = 0, transparent = -1
  while (p < b.length) {
    const kind = b[p++]
    if (kind === 0x3b) break // end of file
    if (kind === 0x21) {
      const label = b[p++]
      if (label === 0xf9) {
        const block = subBlocks()
        disposal = (block[0] >> 2) & 7
        // browsers show very short delays (0 or 1 hundredths) at 100 ms
        const d = (block[1] | (block[2] << 8)) * 10
        delay = d < 20 ? 100 : d
        transparent = block[0] & 1 ? block[3] : -1
      } else {
        subBlocks()
      }
      continue
    }
    if (kind !== 0x2c) break // not a picture: the file is damaged, keep what was read
    const x = u16(), y = u16(), w = u16(), h = u16()
    const f = b[p++]
    let palette = global
    if (f & 0x80) {
      const n = 3 * (1 << ((f & 7) + 1))
      palette = b.subarray(p, p + n)
      p += n
    }
    const minCode = b[p++]
    const data = subBlocks()
    if (palette) frames.push({ x, y, w, h, delay, disposal, transparent, palette, interlaced: !!(f & 0x40), minCode, data })
    delay = 100; disposal = 0; transparent = -1
  }
  return { width, height, frames }
}

/** LZW: the colour index of each pixel of one frame. */
function lzw(minCode: number, data: Uint8Array, count: number) {
  const out = new Uint8Array(count)
  const clear = 1 << minCode, eoi = clear + 1
  const prefix = new Int16Array(4096), suffix = new Uint8Array(4096), first = new Uint8Array(4096)
  const stack = new Uint8Array(4097)
  for (let i = 0; i < clear; i++) { prefix[i] = -1; suffix[i] = i; first[i] = i }
  let size = minCode + 1, mask = (1 << size) - 1, next = eoi + 1, old = -1
  let bits = 0, acc = 0, o = 0
  for (let i = 0; i < data.length && o < count; ) {
    while (bits < size && i < data.length) { acc |= data[i++] << bits; bits += 8 }
    if (bits < size) break
    const code = acc & mask
    acc >>>= size; bits -= size
    if (code === clear) { size = minCode + 1; mask = (1 << size) - 1; next = eoi + 1; old = -1; continue }
    if (code === eoi) break
    let c = code, sp = 0
    if (old < 0) {
      out[o++] = suffix[code]; old = code; continue
    }
    if (code >= next) { stack[sp++] = first[old]; c = old }
    while (c >= 0 && sp < 4096) { stack[sp++] = suffix[c]; c = prefix[c] }
    while (sp && o < count) out[o++] = stack[--sp]
    if (next < 4096) {
      prefix[next] = old
      suffix[next] = first[code < next ? code : old]
      first[next] = first[old]
      next++
      if (next > mask && size < 12) { size++; mask = (1 << size) - 1 }
    }
    old = code
  }
  return out
}

/** Every frame as a full picture, in order. Each call of the iterator gives a new array. */
export function* frames(gif: Gif): Generator<Uint8ClampedArray> {
  const { width: W, height: H } = gif
  const canvas = new Uint8ClampedArray(W * H * 4)
  let saved: Uint8ClampedArray | null = null
  for (const f of gif.frames) {
    if (f.disposal === 3) saved = canvas.slice()
    const idx = lzw(f.minCode, f.data, f.w * f.h)
    // interlaced frames store rows in four passes
    const rows: number[] = []
    if (f.interlaced) {
      for (const [start, step] of [[0, 8], [4, 8], [2, 4], [1, 2]]) for (let r = start; r < f.h; r += step) rows.push(r)
    }
    for (let k = 0; k < f.h; k++) {
      const row = f.interlaced ? rows[k] : k
      const y = f.y + row
      if (y >= H) continue
      for (let x = 0; x < f.w; x++) {
        const X = f.x + x
        if (X >= W) continue
        const c = idx[k * f.w + x]
        if (c === f.transparent) continue
        const o = (y * W + X) * 4
        canvas[o] = f.palette[c * 3]; canvas[o + 1] = f.palette[c * 3 + 1]; canvas[o + 2] = f.palette[c * 3 + 2]; canvas[o + 3] = 255
      }
    }
    yield canvas.slice()
    if (f.disposal === 2) {
      for (let y = f.y; y < Math.min(H, f.y + f.h); y++) canvas.fill(0, (y * W + f.x) * 4, (y * W + Math.min(W, f.x + f.w)) * 4)
    } else if (f.disposal === 3 && saved) {
      canvas.set(saved)
    }
  }
}
