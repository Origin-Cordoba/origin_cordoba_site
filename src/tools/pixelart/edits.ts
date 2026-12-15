import type { Result, Rgb } from './engine'

/** A pixel colour packed into one number: r, g, b, a (0 means see-through). */
export const pack = (r: number, g: number, b: number, a = 255) => ((r << 24) | (g << 16) | (b << 8) | a) >>> 0
export const unpack = (v: number): [number, number, number, number] => [v >>> 24, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]
export const CLEAR = 0

/** One change: the pixel, its override before and after (undefined = the automatic result). */
type Change = [number, number | undefined, number | undefined]

/**
 * Hand edits on top of the generated pixel art. Each pixel can be overridden with a colour
 * or cleared; pixels without an override follow the settings, so changing the colours or
 * contrast later keeps the edits. Strokes are grouped so one undo takes back one stroke.
 */
export class EditLayer {
  map = new Map<number, number>()
  private undoStack: Change[][] = []
  private redoStack: Change[][] = []
  private stroke: Change[] | null = null
  private touched = new Set<number>()

  get size() { return this.map.size }
  get canUndo() { return this.undoStack.length > 0 }
  get canRedo() { return this.redoStack.length > 0 }

  begin() {
    this.stroke = []
    this.touched.clear()
  }

  /** Set (or with undefined, remove) the override for one pixel. */
  set(i: number, v: number | undefined) {
    const before = this.map.get(i)
    if (before === v) return
    if (v === undefined) this.map.delete(i)
    else this.map.set(i, v)
    if (this.stroke) {
      // within a stroke only the first "before" matters
      if (!this.touched.has(i)) { this.touched.add(i); this.stroke.push([i, before, v]) }
      else { const c = this.stroke.find((s) => s[0] === i)!; c[2] = v }
    } else {
      this.push([[i, before, v]])
    }
  }

  end() {
    if (this.stroke) {
      const real = this.stroke.filter((c) => c[1] !== c[2])
      if (real.length) this.push(real)
    }
    this.stroke = null
    this.touched.clear()
  }

  private push(c: Change[]) {
    this.undoStack.push(c)
    if (this.undoStack.length > 200) this.undoStack.shift()
    this.redoStack = []
  }

  private put(i: number, v: number | undefined) {
    if (v === undefined) this.map.delete(i)
    else this.map.set(i, v)
  }

  undo() {
    const c = this.undoStack.pop()
    if (!c) return false
    for (let k = c.length - 1; k >= 0; k--) this.put(c[k][0], c[k][1])
    this.redoStack.push(c)
    return true
  }

  redo() {
    const c = this.redoStack.pop()
    if (!c) return false
    for (const [i, , v] of c) this.put(i, v)
    this.undoStack.push(c)
    return true
  }

  /** Remove every edit, as one step that can be undone. */
  clear() {
    if (!this.map.size) return
    this.push([...this.map].map(([i, v]) => [i, v, undefined] as Change))
    this.map.clear()
  }
}

/** The generated art with the edits laid on top; the palette lists the colours now in use. */
export function compose(base: Result, layer: EditLayer | null): Result {
  if (!layer || !layer.size) return base
  const data = new Uint8ClampedArray(base.data)
  for (const [i, v] of layer.map) {
    const o = i * 4
    if (o >= data.length) continue
    const [r, g, b, a] = unpack(v)
    data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = a
  }
  const seen = new Map<number, Rgb>()
  for (let o = 0; o < data.length; o += 4) {
    if (data[o + 3] < 128) continue
    const k = (data[o] << 16) | (data[o + 1] << 8) | data[o + 2]
    if (!seen.has(k)) {
      seen.set(k, [data[o], data[o + 1], data[o + 2]])
      if (seen.size > 512) break
    }
  }
  return { width: base.width, height: base.height, data, palette: [...seen.values()] }
}
