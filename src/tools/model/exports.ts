/* Files the Model to Sprite Sheet tool can save. Big recordings are split over several
   sheet pages; every format here knows which page each frame is on. */
import { GIFEncoder, applyPalette, quantize } from 'gifenc'
import { makeZip, type ZipEntry } from '../../lib/zip'
import type { Recording } from './stage'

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

/** File names of the sheet pages: name.png, or name_1.png, name_2.png ... */
export const pageNames = (rec: Recording, base: string, suffix = '') =>
  rec.pages.map((_, p) => (rec.pages.length === 1 ? `${base}${suffix}.png` : `${base}${suffix}_${p + 1}.png`))

/** The sheet: one PNG, or a .zip of pages. */
export async function sheets(rec: Recording, base: string, normal = false): Promise<{ blob: Blob; name: string }> {
  const list = normal ? rec.normalPages! : rec.pages
  const names = pageNames(rec, base, normal ? '_normal' : '')
  if (list.length === 1) return { blob: list[0], name: names[0] }
  return { blob: await makeZip(list.map((b, i) => ({ name: names[i], data: b }))), name: `${base}${normal ? '_normal' : ''}_sheets.zip` }
}

/** An animated GIF of one direction, made from the preview copy (up to 256 px). */
export function gif(rec: Recording, row: number) {
  const enc = GIFEncoder()
  const p = rec.previewSize
  const scale = p <= 64 ? 4 : p <= 128 ? 2 : 1
  const s = p * scale
  const delay = Math.max(20, Math.round(1000 / rec.fps))
  const c = document.createElement('canvas')
  c.width = c.height = s
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  for (let i = 0; i < rec.frames; i++) {
    ctx.clearRect(0, 0, s, s)
    ctx.imageSmoothingEnabled = scale === 1
    ctx.drawImage(rec.preview, i * p, row * p, p, p, 0, 0, s, s)
    const { data } = ctx.getImageData(0, 0, s, s)
    const palette = quantize(data, 256, { format: 'rgba4444', oneBitAlpha: true })
    const index = applyPalette(data, palette, 'rgba4444')
    const transparentIndex = palette.findIndex((q) => q[3] === 0)
    enc.writeFrame(index, s, s, { palette, delay, transparent: transparentIndex >= 0, transparentIndex: Math.max(0, transparentIndex), dispose: 2 })
  }
  enc.finish()
  return new Blob([enc.bytes() as BlobPart], { type: 'image/gif' })
}

/** A Godot 4 SpriteFrames resource, one animation per direction. */
export function godot(rec: Recording, base: string) {
  const names = pageNames(rec, base)
  const exts = names.map((n, p) => `[ext_resource type="Texture2D" path="res://${n}" id="${p + 1}_sheet"]`)
  const subs: string[] = []
  const anims: string[] = []
  rec.directions.forEach((dir, row) => {
    const frames: string[] = []
    for (const sl of rec.slots.filter((x) => x.dir === row)) {
      const sid = `AtlasTexture_${subs.length}`
      subs.push(`[sub_resource type="AtlasTexture" id="${sid}"]\natlas = ExtResource("${sl.page + 1}_sheet")\nregion = Rect2(${sl.x}, ${sl.y}, ${rec.size}, ${rec.size})\n`)
      frames.push(`{\n"duration": 1.0,\n"texture": SubResource("${sid}")\n}`)
    }
    anims.push(`{\n"frames": [${frames.join(', ')}],\n"loop": true,\n"name": &"${animName(base, dir)}",\n"speed": ${rec.fps.toFixed(2)}\n}`)
  })
  return (
    `[gd_resource type="SpriteFrames" load_steps=${subs.length + exts.length + 1} format=3]\n\n` +
    exts.join('\n') +
    '\n\n' +
    subs.join('\n') +
    `\n[resource]\nanimations = [${anims.join(', ')}]\n`
  )
}

const frameKey = (base: string, dir: string, i: number) => `${animName(base, dir)}_${String(i).padStart(3, '0')}`

/** A texture atlas for Phaser and PixiJS. One page: the usual JSON hash. Several pages:
    Phaser's multi-atlas format (load it with this.load.multiatlas). */
export function atlas(rec: Recording, base: string) {
  const names = pageNames(rec, base)
  const animations: Record<string, string[]> = {}
  const pageFrames: Record<string, unknown>[] = rec.pages.map(() => ({}))
  for (const sl of rec.slots) {
    const dir = rec.directions[sl.dir]
    const key = frameKey(base, dir, sl.i)
    ;(animations[animName(base, dir)] ??= []).push(key)
    pageFrames[sl.page][key] = {
      frame: { x: sl.x, y: sl.y, w: rec.size, h: rec.size },
      rotated: false,
      trimmed: false,
      spriteSourceSize: { x: 0, y: 0, w: rec.size, h: rec.size },
      sourceSize: { w: rec.size, h: rec.size },
      duration: Math.round(1000 / rec.fps),
    }
  }
  if (rec.pages.length === 1) {
    return JSON.stringify(
      { frames: pageFrames[0], animations, meta: { app: 'Origin Córdoba 3D Model to Sprite Sheet', image: names[0], format: 'RGBA8888', size: rec.pageSizes[0], scale: '1' } },
      null,
      2,
    )
  }
  return JSON.stringify(
    {
      textures: names.map((image, p) => ({
        image,
        format: 'RGBA8888',
        size: rec.pageSizes[p],
        scale: 1,
        frames: Object.entries(pageFrames[p]).map(([filename, f]) => ({ filename, ...(f as object) })),
      })),
      animations,
      meta: { app: 'Origin Córdoba 3D Model to Sprite Sheet' },
    },
    null,
    2,
  )
}

/** Grid data for Unity's Sprite Editor ("Grid By Cell Size"). */
export function unity(rec: Recording, base: string) {
  const names = pageNames(rec, base)
  return JSON.stringify(
    {
      pages: names,
      cellWidth: rec.size,
      cellHeight: rec.size,
      framesPerSecond: rec.fps,
      animations: rec.directions.map((dir, row) => ({
        name: animName(base, dir),
        frames: rec.slots.filter((s) => s.dir === row).map((s) => ({ page: names[s.page], x: s.x, y: s.y })),
      })),
      howTo: 'In Unity, set Sprite Mode to Multiple, open the Sprite Editor, choose Slice > Grid By Cell Size and enter the cell size above. Frames run left to right, top to bottom; each direction starts a new row.',
    },
    null,
    2,
  )
}

/** Every frame as its own full-size PNG, one folder per direction. Pages are opened one
    at a time, so even 4K frames fit in memory. */
export async function framesZip(rec: Recording, base: string, onProgress?: (done: number, total: number) => void) {
  const entries: ZipEntry[] = []
  const c = document.createElement('canvas')
  c.width = c.height = rec.size
  const ctx = c.getContext('2d')!
  let done = 0
  for (let p = 0; p < rec.pages.length; p++) {
    const bmp = await createImageBitmap(rec.pages[p])
    for (const sl of rec.slots.filter((s) => s.page === p)) {
      const dir = rec.directions[sl.dir]
      ctx.clearRect(0, 0, rec.size, rec.size)
      ctx.drawImage(bmp, sl.x, sl.y, rec.size, rec.size, 0, 0, rec.size, rec.size)
      const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('A frame could not be saved.'))), 'image/png'))
      entries.push({ name: `${dir ? `${animName(base, dir)}/` : ''}${frameKey(base, dir, sl.i)}.png`, data: blob })
      onProgress?.(++done, rec.slots.length)
    }
    bmp.close()
  }
  return makeZip(entries)
}

/** Everything in one .zip. */
export async function everything(rec: Recording, base: string) {
  const names = pageNames(rec, base)
  const entries: ZipEntry[] = rec.pages.map((b, i) => ({ name: names[i], data: b }))
  if (rec.normalPages) {
    const nn = pageNames(rec, base, '_normal')
    rec.normalPages.forEach((b, i) => entries.push({ name: nn[i], data: b }))
  }
  entries.push(
    { name: `${base}.tres`, data: godot(rec, base) },
    { name: `${base}.json`, data: atlas(rec, base) },
    { name: `${base}.unity.json`, data: unity(rec, base) },
    { name: `${base}.gif`, data: gif(rec, 0) },
  )
  return makeZip(entries)
}
