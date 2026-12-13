/* Files the Model to Sprite Sheet tool can save.

   A recording keeps every frame at full size, one row per direction, split over sheet pages
   when it is big. What gets saved is worked out afterwards, by a plan: which directions, one
   sheet or a sheet per direction, how many frames per row, and whether empty space around the
   character is cut away. Every format below (the sheets, Godot, Unity, Phaser, the frames)
   follows the same plan, so they always match each other. */
import { GIFEncoder, applyPalette, quantize } from 'gifenc'
import { makeZip, type ZipEntry } from '../../lib/zip'
import { PAGE, type Recording } from './stage'

export const animName = (base: string, dir: string) => (dir ? `${base}_${dir}` : base)

export function safeName(s: string) {
  return (
    s
      .split('|')
      .pop()!
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '') || 'sprite'
  )
}

/* ---------------------------------------------------------------- the plan */

/** How to lay out what gets saved. */
export type Arrange = {
  /** Every recorded direction, or just one (its index). */
  dirs: 'all' | number
  /** With several directions: one sheet for all of them, or a sheet each. */
  split: boolean
  /** Frames per row: auto (a square grid for one animation, a row per direction otherwise),
      one row, or a set number of columns. */
  grid: 'auto' | 'row' | number
  /** Keep the full square frame, cut the empty space under the feet, or cut empty space on
      every side. Cuts are the same for every frame, so the animation stays lined up. */
  crop: 'none' | 'feet' | 'tight'
}

export const DEFAULT_ARRANGE: Arrange = { dirs: 'all', split: false, grid: 'auto', crop: 'none' }

export type Sheet = { name: string; w: number; h: number; dirs: number[] }
export type Cell = { dir: number; i: number; sheet: number; x: number; y: number }
export type Plan = {
  rec: Recording
  base: string
  dirs: number[]
  /** The part of each recorded frame that is kept, in recorded pixels. */
  crop: { x: number; y: number; w: number; h: number }
  cols: number
  sheets: Sheet[]
  cells: Cell[]
}

/** Where the character is in the recorded frames of these directions: the smallest box
    holding every frame. Measured on the small preview copy, then scaled up with a pixel or
    two to spare, so it is quick even for 4K frames. With solid set, see-through pixels (a soft
    ground shadow, glow) do not count, so the box ends at the feet rather than under the shadow. */
const boundsCache = new WeakMap<Recording, Map<string, Plan['crop'] | null>>()
export function bounds(rec: Recording, dirs: number[], solid = false): Plan['crop'] | null {
  const key = dirs.join(',') + (solid ? 's' : '')
  const min = solid ? 128 : 8
  let cache = boundsCache.get(rec)
  if (!cache) boundsCache.set(rec, (cache = new Map()))
  if (cache.has(key)) return cache.get(key)!
  const p = rec.previewSize
  const ctx = rec.preview.getContext('2d', { willReadFrequently: true })!
  let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1
  for (const d of dirs) {
    const { data } = ctx.getImageData(0, d * p, rec.frames * p, p)
    const w = rec.frames * p
    for (let y = 0; y < p; y++)
      for (let x = 0; x < w; x++) {
        if (data[(y * w + x) * 4 + 3] < min) continue
        const fx = x % p
        if (fx < x0) x0 = fx
        if (fx > x1) x1 = fx
        if (y < y0) y0 = y
        if (y > y1) y1 = y
      }
  }
  let out: Plan['crop'] | null = null
  if (x1 >= 0) {
    const s = rec.size / p
    const pad = s > 1 ? Math.ceil(s) : 0
    const X0 = Math.max(0, Math.floor(x0 * s) - pad)
    const Y0 = Math.max(0, Math.floor(y0 * s) - pad)
    const X1 = Math.min(rec.size, Math.ceil((x1 + 1) * s) + pad)
    const Y1 = Math.min(rec.size, Math.ceil((y1 + 1) * s) + pad)
    out = { x: X0, y: Y0, w: X1 - X0, h: Y1 - Y0 }
  }
  cache.set(key, out)
  return out
}

/** Work out the sheets and where every frame goes. */
export function plan(rec: Recording, base: string, a: Arrange): Plan {
  const all = rec.directions.map((_, i) => i)
  const dirs = a.dirs === 'all' ? all : [Math.min(a.dirs, all.length - 1)]
  const full = { x: 0, y: 0, w: rec.size, h: rec.size }
  const box = a.crop === 'none' ? null : bounds(rec, dirs, a.crop === 'feet')
  const crop = !box ? full : a.crop === 'feet' ? { x: 0, y: 0, w: rec.size, h: box.y + box.h } : box
  const groups = a.split && dirs.length > 1 ? dirs.map((d) => [d]) : [dirs]
  const single = groups[0].length === 1
  let cols = a.grid === 'row' ? rec.frames : a.grid === 'auto' ? (single ? Math.ceil(Math.sqrt(rec.frames)) : rec.frames) : a.grid
  cols = Math.max(1, Math.min(cols, rec.frames, Math.floor(PAGE / crop.w)))
  const rowsPerDir = Math.ceil(rec.frames / cols)
  const pageRows = Math.max(1, Math.floor(PAGE / crop.h))

  const sheets: Sheet[] = []
  const cells: Cell[] = []
  for (const g of groups) {
    const name = g.length === 1 ? animName(base, rec.directions[g[0]]) : base
    const totalRows = rowsPerDir * g.length
    const pages = Math.ceil(totalRows / pageRows)
    const first = sheets.length
    for (let pg = 0; pg < pages; pg++) {
      const rows = Math.min(pageRows, totalRows - pg * pageRows)
      sheets.push({ name: pages === 1 ? name : `${name}_${pg + 1}`, w: cols * crop.w, h: rows * crop.h, dirs: g })
    }
    g.forEach((d, k) =>
      Array.from({ length: rec.frames }, (_, i) => {
        const row = k * rowsPerDir + Math.floor(i / cols)
        cells.push({ dir: d, i, sheet: first + Math.floor(row / pageRows), x: (i % cols) * crop.w, y: (row % pageRows) * crop.h })
      }),
    )
  }
  return { rec, base, dirs, crop, cols, sheets, cells }
}

/** A one-line description of what a plan saves. */
export function describe(pl: Plan) {
  const { w, h } = pl.crop
  const s = pl.sheets
  const size = s.length === 1 ? `${s[0].w} × ${s[0].h} px` : `${s.length} sheets, up to ${Math.max(...s.map((x) => x.w))} × ${Math.max(...s.map((x) => x.h))} px`
  return `${size}, frames of ${w} × ${h} px, ${pl.cols} per row`
}

/* ---------------------------------------------------------------- drawing the sheets */

/** Draw the planned sheets from the recording. Pages are opened one at a time. */
export async function render(pl: Plan, normal = false): Promise<Blob[]> {
  const { rec, crop } = pl
  const src = normal ? rec.normalPages : rec.pages
  if (!src) return []
  const slotOf = new Map(rec.slots.map((s) => [`${s.dir},${s.i}`, s]))
  const out: Blob[] = []
  for (let si = 0; si < pl.sheets.length; si++) {
    const sh = pl.sheets[si]
    const c = document.createElement('canvas')
    c.width = sh.w
    c.height = sh.h
    const ctx = c.getContext('2d')!
    const mine = pl.cells.filter((x) => x.sheet === si)
    const byPage = new Map<number, Cell[]>()
    for (const cell of mine) {
      const sl = slotOf.get(`${cell.dir},${cell.i}`)!
      ;(byPage.get(sl.page) ?? byPage.set(sl.page, []).get(sl.page)!).push(cell)
    }
    for (const [pg, list] of byPage) {
      const bmp = await createImageBitmap(src[pg])
      for (const cell of list) {
        const sl = slotOf.get(`${cell.dir},${cell.i}`)!
        ctx.drawImage(bmp, sl.x + crop.x, sl.y + crop.y, crop.w, crop.h, cell.x, cell.y, crop.w, crop.h)
      }
      bmp.close()
    }
    out.push(await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('A sheet could not be saved.'))), 'image/png')))
    c.width = c.height = 0
  }
  return out
}

/** A small picture of the planned sheet (the first one), from the preview copy. */
export function thumb(pl: Plan, maxW: number, normal = false) {
  const { rec, crop } = pl
  const strip = normal && rec.previewNormal ? rec.previewNormal : rec.preview
  const k = rec.previewSize / rec.size
  const sh = pl.sheets[0]
  const scale = Math.min(1, maxW / (sh.w * k)) * k
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(sh.w * scale))
  c.height = Math.max(1, Math.round(sh.h * scale))
  const ctx = c.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  for (const cell of pl.cells.filter((x) => x.sheet === 0))
    ctx.drawImage(
      strip,
      cell.i * rec.previewSize + crop.x * k,
      cell.dir * rec.previewSize + crop.y * k,
      crop.w * k,
      crop.h * k,
      cell.x * scale,
      cell.y * scale,
      crop.w * scale,
      crop.h * scale,
    )
  return c
}

/* ---------------------------------------------------------------- engine files */

const frameKey = (base: string, dir: string, i: number) => `${animName(base, dir)}_${String(i).padStart(3, '0')}`
const png = (s: Sheet, normal = false) => `${s.name}${normal ? '_normal' : ''}.png`

/** A Godot 4 SpriteFrames resource, one animation per direction. */
export function godot(pl: Plan) {
  const { rec, base, crop } = pl
  const exts = pl.sheets.map((s, p) => `[ext_resource type="Texture2D" path="res://${png(s)}" id="${p + 1}_sheet"]`)
  const subs: string[] = []
  const anims: string[] = []
  for (const d of pl.dirs) {
    const frames: string[] = []
    for (const c of pl.cells.filter((x) => x.dir === d)) {
      const sid = `AtlasTexture_${subs.length}`
      subs.push(`[sub_resource type="AtlasTexture" id="${sid}"]\natlas = ExtResource("${c.sheet + 1}_sheet")\nregion = Rect2(${c.x}, ${c.y}, ${crop.w}, ${crop.h})\n`)
      frames.push(`{\n"duration": 1.0,\n"texture": SubResource("${sid}")\n}`)
    }
    anims.push(`{\n"frames": [${frames.join(', ')}],\n"loop": true,\n"name": &"${animName(base, rec.directions[d])}",\n"speed": ${rec.fps.toFixed(2)}\n}`)
  }
  return `[gd_resource type="SpriteFrames" load_steps=${subs.length + exts.length + 1} format=3]\n\n${exts.join('\n')}\n\n${subs.join('\n')}\n[resource]\nanimations = [${anims.join(', ')}]\n`
}

/** A texture atlas for Phaser and PixiJS: the usual JSON hash for one sheet, Phaser's
    multi-atlas format (this.load.multiatlas) for several. */
export function atlas(pl: Plan) {
  const { rec, base, crop } = pl
  const animations: Record<string, string[]> = {}
  const per: Record<string, unknown>[] = pl.sheets.map(() => ({}))
  for (const c of pl.cells) {
    const dir = rec.directions[c.dir]
    const key = frameKey(base, dir, c.i)
    ;(animations[animName(base, dir)] ??= []).push(key)
    per[c.sheet][key] = {
      frame: { x: c.x, y: c.y, w: crop.w, h: crop.h },
      rotated: false,
      trimmed: false,
      spriteSourceSize: { x: 0, y: 0, w: crop.w, h: crop.h },
      sourceSize: { w: crop.w, h: crop.h },
      duration: Math.round(1000 / rec.fps),
    }
  }
  const app = 'Origin Córdoba 3D Model to Sprite Sheet'
  if (pl.sheets.length === 1)
    return JSON.stringify({ frames: per[0], animations, meta: { app, image: png(pl.sheets[0]), format: 'RGBA8888', size: { w: pl.sheets[0].w, h: pl.sheets[0].h }, scale: '1' } }, null, 2)
  return JSON.stringify(
    {
      textures: pl.sheets.map((s, p) => ({ image: png(s), format: 'RGBA8888', size: { w: s.w, h: s.h }, scale: 1, frames: Object.entries(per[p]).map(([filename, f]) => ({ filename, ...(f as object) })) })),
      animations,
      meta: { app },
    },
    null,
    2,
  )
}

/** Grid data for Unity's Sprite Editor ("Grid By Cell Size"). */
export function unity(pl: Plan) {
  const { rec, base, crop } = pl
  return JSON.stringify(
    {
      sheets: pl.sheets.map((s) => png(s)),
      cellWidth: crop.w,
      cellHeight: crop.h,
      columns: pl.cols,
      framesPerSecond: rec.fps,
      animations: pl.dirs.map((d) => ({
        name: animName(base, rec.directions[d]),
        frames: pl.cells.filter((c) => c.dir === d).map((c) => ({ sheet: png(pl.sheets[c.sheet]), x: c.x, y: c.y })),
      })),
      howTo: 'In Unity, set Sprite Mode to Multiple, open the Sprite Editor, choose Slice > Grid By Cell Size and enter the cell size above. Frames run left to right, top to bottom; each direction starts a new row.',
    },
    null,
    2,
  )
}

/** Every planned frame as its own PNG, one folder per direction when there are several. */
export async function framesZip(pl: Plan) {
  const { rec, base, crop } = pl
  const entries: ZipEntry[] = []
  const c = document.createElement('canvas')
  c.width = crop.w
  c.height = crop.h
  const ctx = c.getContext('2d')!
  const wanted = new Set(pl.dirs)
  for (let p = 0; p < rec.pages.length; p++) {
    const list = rec.slots.filter((s) => s.page === p && wanted.has(s.dir))
    if (!list.length) continue
    const bmp = await createImageBitmap(rec.pages[p])
    for (const sl of list) {
      const dir = rec.directions[sl.dir]
      ctx.clearRect(0, 0, crop.w, crop.h)
      ctx.drawImage(bmp, sl.x + crop.x, sl.y + crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h)
      const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('A frame could not be saved.'))), 'image/png'))
      entries.push({ name: `${pl.dirs.length > 1 ? `${animName(base, dir)}/` : ''}${frameKey(base, dir, sl.i)}.png`, data: blob })
    }
    bmp.close()
  }
  return makeZip(entries)
}

/** An animated GIF of one direction, from the preview copy (up to 256 px), with the plan's crop. */
export function gif(pl: Plan, dir: number) {
  const { rec, crop } = pl
  const enc = GIFEncoder()
  const p = rec.previewSize
  const k = p / rec.size
  const scale = p <= 64 ? 4 : p <= 128 ? 2 : 1
  const w = Math.max(1, Math.round(crop.w * k * scale))
  const h = Math.max(1, Math.round(crop.h * k * scale))
  const delay = Math.max(20, Math.round(1000 / rec.fps))
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  for (let i = 0; i < rec.frames; i++) {
    ctx.clearRect(0, 0, w, h)
    ctx.imageSmoothingEnabled = scale === 1
    ctx.drawImage(rec.preview, i * p + crop.x * k, dir * p + crop.y * k, crop.w * k, crop.h * k, 0, 0, w, h)
    const { data } = ctx.getImageData(0, 0, w, h)
    const palette = quantize(data, 256, { format: 'rgba4444', oneBitAlpha: true })
    const index = applyPalette(data, palette, 'rgba4444')
    const transparentIndex = palette.findIndex((q) => q[3] === 0)
    enc.writeFrame(index, w, h, { palette, delay, transparent: transparentIndex >= 0, transparentIndex: Math.max(0, transparentIndex), dispose: 2 })
  }
  enc.finish()
  return new Blob([enc.bytes() as BlobPart], { type: 'image/gif' })
}

/* ---------------------------------------------------------------- what the buttons save */

export type Target = 'images' | 'godot' | 'unity' | 'phaser'

/** The sheets for one engine: a single PNG when that is all it needs, otherwise a .zip with
    the sheets (and lighting maps, if asked) next to the engine's file. */
export async function bundle(pl: Plan, target: Target, withNormals: boolean): Promise<{ blob: Blob; name: string }> {
  const sheets = await render(pl)
  const normals = withNormals && pl.rec.normalPages ? await render(pl, true) : []
  if (target === 'images' && sheets.length === 1 && !normals.length) return { blob: sheets[0], name: png(pl.sheets[0]) }
  const entries: ZipEntry[] = sheets.map((b, i) => ({ name: png(pl.sheets[i]), data: b }))
  normals.forEach((b, i) => entries.push({ name: png(pl.sheets[i], true), data: b }))
  if (target === 'godot') entries.push({ name: `${pl.base}.tres`, data: godot(pl) })
  if (target === 'unity') entries.push({ name: `${pl.base}.unity.json`, data: unity(pl) })
  if (target === 'phaser') entries.push({ name: `${pl.base}.json`, data: atlas(pl) })
  const tag = target === 'images' ? 'sheets' : target
  return { blob: await makeZip(entries), name: `${pl.base}_${tag}.zip` }
}

/** Everything in one .zip: sheets, lighting maps, every engine file and a GIF per direction. */
export async function everything(pl: Plan) {
  const sheets = await render(pl)
  const entries: ZipEntry[] = sheets.map((b, i) => ({ name: png(pl.sheets[i]), data: b }))
  if (pl.rec.normalPages) (await render(pl, true)).forEach((b, i) => entries.push({ name: png(pl.sheets[i], true), data: b }))
  entries.push({ name: `${pl.base}.tres`, data: godot(pl) }, { name: `${pl.base}.json`, data: atlas(pl) }, { name: `${pl.base}.unity.json`, data: unity(pl) })
  for (const d of pl.dirs) entries.push({ name: `${animName(pl.base, pl.rec.directions[d])}.gif`, data: gif(pl, d) })
  return { blob: await makeZip(entries), name: `${pl.base}.zip` }
}
