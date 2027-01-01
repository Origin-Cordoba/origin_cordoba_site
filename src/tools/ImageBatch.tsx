import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Download, FileArchive, Trash, X } from 'lucide-react'
import type { ImageFormat, OutFormat, SourceFormat } from '../data/tools'
import { baseName, bytes, canvas, download, drawScaled, encode, EXT, formatOf, isPsd, isSvg, LABEL, loadImage, loadPsd, loadSvg, sourceLabel, typeLabel } from '../lib/files'
import { makeIco } from '../lib/ico'
import { makeZip } from '../lib/zip'
import { DropZone, ErrorNote, Segmented, Spinner } from './shared'

type Mode = 'convert' | 'compress' | 'resize'
type Status = 'waiting' | 'working' | 'done' | 'kept' | 'error'

type Item = {
  id: number
  file: File
  thumb: string
  status: Status
  w?: number
  h?: number
  out?: Blob
  outName?: string
  outW?: number
  outH?: number
  error?: string
  /** The settings this file was last made with. */
  key?: string
}

type CompressTo = 'auto' | 'keep' | 'jpeg' | 'webp'

/** Sizes a .ico can hold, and the ones picked at the start (what browsers and Windows use most). */
const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256]
const ICO_DEFAULT = [16, 32, 48, 256]

type Options = {
  format: OutFormat
  quality: number
  background: string
  compressTo: CompressTo
  resizeBy: 'size' | 'percent'
  width: string
  height: string
  keepRatio: boolean
  percent: number
  /** SVG files are drawn at their own size times this. */
  svgScale: number
  icoSizes: number[]
}

let nextId = 1

/** One square picture per size (a wide or tall image is centred, with see-through edges),
    packed into a .ico. */
async function makeIcon(bmp: ImageBitmap, sizes: number[]) {
  const side = Math.max(bmp.width, bmp.height)
  const square = canvas(side, side)
  square.getContext('2d')!.drawImage(bmp, (side - bmp.width) / 2, (side - bmp.height) / 2)
  const images = await Promise.all(
    sizes.map(async (size) => ({ size, png: await encode(drawScaled(square, size, size, size >= 32 || side <= size), 'png') })),
  )
  return makeIco(images)
}

/** Output format for one file under the current options. */
function targetFormat(mode: Mode, o: Options, src: ImageFormat | null): OutFormat {
  if (mode === 'convert') return o.format
  if (mode === 'resize') return src ?? 'png'
  if (o.compressTo === 'jpeg' || o.compressTo === 'webp') return o.compressTo
  if (o.compressTo === 'keep') return src ?? 'png'
  return src === 'jpeg' ? 'jpeg' : 'webp' // auto: PNG and others become WebP
}

/** Output size for one image under the resize options. */
function targetSize(o: Options, w: number, h: number): [number, number] | string {
  if (o.resizeBy === 'percent') {
    const p = o.percent / 100
    if (!(p > 0) || p > 10) return 'Enter a percentage between 1 and 1000.'
    return [Math.max(1, Math.round(w * p)), Math.max(1, Math.round(h * p))]
  }
  const W = parseInt(o.width, 10)
  const H = parseInt(o.height, 10)
  const okW = W > 0
  const okH = H > 0
  if (!okW && !okH) return 'Enter a width, a height, or both.'
  if (!o.keepRatio) return [okW ? W : w, okH ? H : h]
  if (okW && okH) {
    const s = Math.min(W / w, H / h) // fit inside the box
    return [Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s))]
  }
  return okW ? [W, Math.max(1, Math.round((h * W) / w))] : [Math.max(1, Math.round((w * H) / h)), H]
}

export default function ImageBatch({ mode, to, from, toolName }: { mode: Mode; to?: OutFormat; from?: SourceFormat; toolName: string }) {
  const [items, setItems] = useState<Item[]>([])
  const [opts, setOpts] = useState<Options>({
    format: to ?? (from === 'webp' ? 'png' : 'webp'),
    svgScale: 2,
    icoSizes: ICO_DEFAULT,
    quality: mode === 'compress' ? 75 : 90,
    background: '#ffffff',
    compressTo: 'auto',
    resizeBy: 'size',
    width: '1280',
    height: '',
    keepRatio: true,
    percent: 50,
  })
  const [added, setAdded] = useState(0)
  const [zipping, setZipping] = useState(false)
  const [error, setError] = useState('')
  const bitmaps = useRef(new Map<string, ImageBitmap>())
  const run = useRef(0)
  const set = <K extends keyof Options>(k: K, v: Options[K]) => setOpts((o) => ({ ...o, [k]: v }))

  const add = useCallback((files: File[]) => {
    setError('')
    setItems((list) => [
      ...list,
      ...files.map((file) => ({ id: nextId++, file, thumb: URL.createObjectURL(file), status: 'waiting' as Status })),
    ])
    setAdded((n) => n + 1)
  }, [])

  const remove = (id: number) => {
    setItems((list) => {
      const it = list.find((x) => x.id === id)
      if (it) URL.revokeObjectURL(it.thumb)
      return list.filter((x) => x.id !== id)
    })
    for (const [k, b] of bitmaps.current) {
      if (k === String(id) || k.startsWith(`${id}@`)) {
        b.close()
        bitmaps.current.delete(k)
      }
    }
  }
  const clear = () => {
    items.forEach((it) => URL.revokeObjectURL(it.thumb))
    bitmaps.current.forEach((b) => b.close())
    bitmaps.current.clear()
    setItems([])
  }
  const itemsRef = useRef(items)
  itemsRef.current = items
  useEffect(
    () => () => {
      itemsRef.current.forEach((it) => URL.revokeObjectURL(it.thumb))
      bitmaps.current.forEach((b) => b.close())
    },
    [],
  )

  // make each file that is new or was made with other settings; a newer run (after a
  // settings change) stops an older one
  const settingsKey = `${mode}|${JSON.stringify(opts)}`
  useEffect(() => {
    if (!itemsRef.current.length) return
    const token = ++run.current
    const key = settingsKey
    const timer = window.setTimeout(async () => {
      const todo = itemsRef.current.filter((i) => i.key !== key)
      for (const it of todo) {
        if (run.current !== token) return
        setItems((l) => l.map((x) => (x.id === it.id ? { ...x, status: 'working' } : x)))
        try {
          // an SVG is drawn afresh at the chosen size, so it stays sharp
          const svg = isSvg(it.file)
          const bkey = svg ? `${it.id}@${opts.svgScale}` : String(it.id)
          let bmp = bitmaps.current.get(bkey)
          if (!bmp) {
            bmp = svg ? await loadSvg(it.file, opts.svgScale) : isPsd(it.file) ? await loadPsd(it.file) : await loadImage(it.file)
            bitmaps.current.set(bkey, bmp)
          }
          const src = formatOf(it.file)
          const fmt = targetFormat(mode, opts, src)
          let w = bmp.width
          let h = bmp.height
          if (mode === 'resize') {
            const size = targetSize(opts, w, h)
            if (typeof size === 'string') throw new Error(size)
            ;[w, h] = size
            if (w * h > 120_000_000) throw new Error('That size is too large for the browser to handle.')
          }
          if (fmt === 'ico') {
            const ico = await makeIcon(bmp, opts.icoSizes)
            if (run.current !== token) return
            const big = Math.max(...opts.icoSizes)
            setItems((l) =>
              l.map((x) =>
                x.id === it.id
                  ? { ...x, status: 'done', w: bmp!.width, h: bmp!.height, out: ico, outName: `${baseName(it.file.name)}.ico`, outW: big, outH: big, error: undefined, key }
                  : x,
              ),
            )
            continue
          }
          const c = mode === 'resize' ? drawScaled(bmp, w, h) : canvas(w, h)
          if (mode !== 'resize') c.getContext('2d')!.drawImage(bmp, 0, 0)
          let outCanvas = c
          if (fmt === 'jpeg') {
            // JPG has no transparency: put the image on the background colour
            outCanvas = canvas(w, h)
            const ctx = outCanvas.getContext('2d')!
            ctx.fillStyle = opts.background
            ctx.fillRect(0, 0, w, h)
            ctx.drawImage(c, 0, 0)
          }
          const blob = await encode(outCanvas, fmt, fmt === 'png' ? undefined : opts.quality / 100)
          if (run.current !== token) return
          const keepOriginal = mode === 'compress' && blob.size >= it.file.size && fmt === src
          setItems((l) =>
            l.map((x) =>
              x.id === it.id
                ? {
                    ...x,
                    status: keepOriginal ? 'kept' : 'done',
                    w: bmp!.width,
                    h: bmp!.height,
                    out: keepOriginal ? it.file : blob,
                    outName: keepOriginal ? it.file.name : `${baseName(it.file.name)}.${EXT[fmt]}`,
                    outW: w,
                    outH: h,
                    error: undefined,
                    key,
                  }
                : x,
            ),
          )
        } catch (e) {
          if (run.current !== token) return
          const msg = e instanceof Error ? e.message : 'This file could not be read.'
          setItems((l) =>
            l.map((x) =>
              x.id === it.id
                ? { ...x, status: 'error', key, out: undefined, error: /decode|source|state|InvalidState/i.test(msg) ? 'This file could not be opened as an image.' : msg }
                : x,
            ),
          )
        }
      }
    }, 220)
    return () => window.clearTimeout(timer)
  }, [added, settingsKey]) // eslint-disable-line react-hooks/exhaustive-deps

  const done = items.filter((i) => i.out)
  const busy = items.some((i) => i.status === 'working' || i.status === 'waiting')
  const totalIn = done.reduce((a, i) => a + i.file.size, 0)
  const totalOut = done.reduce((a, i) => a + (i.out?.size ?? 0), 0)

  const zipAll = async () => {
    setZipping(true)
    try {
      const used = new Map<string, number>()
      const entries = done.map((i) => {
        let name = i.outName!
        const n = used.get(name) ?? 0
        used.set(name, n + 1)
        if (n) name = name.replace(/(\.[^.]+)$/, `-${n + 1}$1`)
        return { name, data: i.out! }
      })
      download(await makeZip(entries), `${toolName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.zip`)
    } catch {
      setError('The .zip could not be made. Try downloading the files one by one.')
    } finally {
      setZipping(false)
    }
  }

  const showQuality = mode === 'compress' || (mode === 'convert' && opts.format !== 'png' && opts.format !== 'ico')
  // an icon page saves icons only; the others offer the three picture formats
  const formats: OutFormat[] = to === 'ico' ? ['ico'] : ['png', 'jpeg', 'webp']
  const anySvg = items.some((i) => isSvg(i.file)) || from === 'svg'
  const anyJpeg = useMemo(() => items.some((i) => targetFormat(mode, opts, formatOf(i.file)) === 'jpeg'), [items, mode, opts])

  return (
    <div className="space-y-4">
      {/* options */}
      <div className="card flex flex-wrap items-end gap-x-8 gap-y-5 p-5">
        {mode === 'convert' && formats.length > 1 && (
          <div>
            <span className="label" id="fmt-label">Convert to</span>
            <Segmented label="Convert to" value={opts.format} onChange={(v) => set('format', v)} options={formats.map((f) => ({ value: f, label: f === 'ico' ? 'ICO' : LABEL[f] }))} />
          </div>
        )}
        {opts.format === 'ico' && (
          <fieldset>
            <legend className="label">Sizes inside the icon</legend>
            <div className="flex flex-wrap gap-1.5">
              {ICO_SIZES.map((s) => {
                const on = opts.icoSizes.includes(s)
                return (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={on}
                    className="pill px-3.5 py-1.5"
                    onClick={() => {
                      const next = on ? opts.icoSizes.filter((x) => x !== s) : [...opts.icoSizes, s].sort((a, b) => a - b)
                      if (next.length) set('icoSizes', next)
                    }}
                  >
                    {s}
                  </button>
                )
              })}
            </div>
          </fieldset>
        )}
        {anySvg && (
          <div>
            <span className="label">SVG size</span>
            <Segmented
              label="SVG size"
              value={String(opts.svgScale)}
              onChange={(v) => set('svgScale', Number(v))}
              options={[1, 2, 4, 8].map((n) => ({ value: String(n), label: `${n}×` }))}
            />
          </div>
        )}
        {mode === 'compress' && (
          <div>
            <span className="label">Save as</span>
            <Segmented
              label="Save as"
              value={opts.compressTo}
              onChange={(v) => set('compressTo', v)}
              options={[
                { value: 'auto', label: 'Best' },
                { value: 'keep', label: 'Keep format' },
                { value: 'jpeg', label: 'JPG' },
                { value: 'webp', label: 'WebP' },
              ]}
            />
          </div>
        )}
        {mode === 'resize' && (
          <>
            <div>
              <span className="label">Resize by</span>
              <Segmented label="Resize by" value={opts.resizeBy} onChange={(v) => set('resizeBy', v)} options={[{ value: 'size', label: 'Pixels' }, { value: 'percent', label: 'Percent' }]} />
            </div>
            {opts.resizeBy === 'size' ? (
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <label className="label" htmlFor="rw">Width</label>
                  <input id="rw" inputMode="numeric" className="field w-28" value={opts.width} onChange={(e) => set('width', e.target.value.replace(/\D/g, ''))} placeholder="auto" />
                </div>
                <div>
                  <label className="label" htmlFor="rh">Height</label>
                  <input id="rh" inputMode="numeric" className="field w-28" value={opts.height} onChange={(e) => set('height', e.target.value.replace(/\D/g, ''))} placeholder="auto" />
                </div>
                <label className="flex min-h-[2.75rem] items-center gap-2 text-sm text-bone">
                  <input type="checkbox" checked={opts.keepRatio} onChange={(e) => set('keepRatio', e.target.checked)} className="h-4 w-4 accent-[var(--color-rust-glow)]" />
                  Keep the shape
                </label>
              </div>
            ) : (
              <div>
                <label className="label" htmlFor="rp">Scale ({opts.percent}%)</label>
                <input id="rp" type="range" min={5} max={200} step={5} value={opts.percent} onChange={(e) => set('percent', Number(e.target.value))} className="range w-56" />
              </div>
            )}
          </>
        )}
        {showQuality && (
          <div className="min-w-[12rem] flex-1 sm:max-w-xs">
            <label className="label" htmlFor="q">
              Quality <span className="font-normal text-bone-dim">{opts.quality}%</span>
            </label>
            <input id="q" type="range" min={10} max={100} value={opts.quality} onChange={(e) => set('quality', Number(e.target.value))} className="range" />
          </div>
        )}
        {anyJpeg && (
          <div>
            <label className="label" htmlFor="bg">Background</label>
            <div className="flex items-center gap-2">
              <input id="bg" type="color" value={opts.background} onChange={(e) => set('background', e.target.value)} className="h-11 w-14 cursor-pointer rounded-[20px] border border-ink-line bg-ink-raised p-1" />
              <span className="hint">fills transparent areas</span>
            </div>
          </div>
        )}
      </div>

      <DropZone
        onFiles={add}
        compact={items.length > 0}
        title={from ? `Drop ${sourceLabel(from)} ${from === 'svg' ? 'files' : 'images'} here` : undefined}
        note={from ? 'Other image types work too.' : 'PNG, JPG, WebP, SVG, GIF (first frame), BMP and AVIF.'}
        accept={from === 'svg' ? 'image/svg+xml,.svg,image/*' : from === 'psd' ? '.psd,image/vnd.adobe.photoshop,image/*' : 'image/*,.psd'}
      />

      <ErrorNote>{error}</ErrorNote>

      {items.length > 0 && (
        <div className="card overflow-hidden">
          <ul className="divide-y divide-ink-line" aria-label="Files">
            {items.map((it) => {
              const saved = it.out ? 1 - it.out.size / it.file.size : 0
              return (
                <li key={it.id} className="flex flex-wrap items-center gap-3 p-3 sm:flex-nowrap sm:gap-4 sm:px-4">
                  <img src={it.thumb} alt="" className="checker h-12 w-12 flex-none rounded-[14px] object-cover" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-bone" title={it.file.name}>{it.file.name}</p>
                    <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-bone-dim">
                      {typeLabel(it.file) && <span className="font-medium">{typeLabel(it.file)}</span>}
                      {it.w ? `${it.w} × ${it.h}` : ''}
                      {it.outW && (it.outW !== it.w || it.outH !== it.h) && (
                        <>
                          <ArrowRight className="h-3 w-3" aria-label="to" />
                          {it.outW} × {it.outH}
                        </>
                      )}
                    </p>
                  </div>
                  <div className="text-right text-sm" aria-live="polite">
                    {it.status === 'error' ? (
                      <span className="text-rust-glow">{it.error}</span>
                    ) : it.out ? (
                      <>
                        <span className="text-bone-dim">{bytes(it.file.size)}</span>
                        <ArrowRight className="mx-1 inline h-3.5 w-3.5 text-bone-dim" aria-label="to" />
                        <span className="font-semibold text-bone">{bytes(it.out.size)}</span>
                        {/* a drawing turned into pixels, or a picture into an icon, is not a size saving to compare */}
                        {!isSvg(it.file) && !it.outName?.endsWith('.ico') && (
                          <span className={`ml-2 text-xs font-semibold ${it.status === 'kept' ? 'text-bone-dim' : saved >= 0 ? 'text-teal-bright' : 'text-rust-glow'}`}>
                            {it.status === 'kept' ? 'kept original' : saved >= 0 ? `${Math.round(saved * 100)}% smaller` : `${Math.round(-saved * 100)}% larger`}
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="inline-flex items-center gap-2 text-bone-dim"><Spinner /> Working</span>
                    )}
                  </div>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      className="icon-btn h-9 w-9"
                      disabled={!it.out}
                      onClick={() => it.out && download(it.out, it.outName!)}
                      aria-label={`Download ${it.outName ?? it.file.name}`}
                    >
                      <Download className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <button type="button" className="icon-btn h-9 w-9 border-transparent" onClick={() => remove(it.id)} aria-label={`Remove ${it.file.name}`}>
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
          <div className="flex flex-wrap items-center gap-3 border-t border-ink-line bg-ink-sunk p-4">
            <p className="mr-auto text-sm text-bone-dim" aria-live="polite">
              {busy ? (
                <span className="inline-flex items-center gap-2"><Spinner /> Working on {items.filter((i) => i.status === 'working' || i.status === 'waiting').length} of {items.length}</span>
              ) : (
                <>
                  {done.length} {done.length === 1 ? 'file' : 'files'}: {bytes(totalIn)} <ArrowRight className="inline h-3.5 w-3.5" aria-label="to" /> {bytes(totalOut)}
                  {totalIn > 0 && totalOut < totalIn && <strong className="ml-1.5 text-teal-bright">{Math.round((1 - totalOut / totalIn) * 100)}% smaller</strong>}
                </>
              )}
            </p>
            <button type="button" className="btn btn-ghost btn-sm" onClick={clear}>
              <Trash className="h-4 w-4" aria-hidden="true" />
              Clear
            </button>
            <button type="button" className="btn btn-primary btn-sm" disabled={busy || !done.length || zipping} onClick={zipAll}>
              {zipping ? <Spinner /> : <FileArchive className="h-4 w-4" aria-hidden="true" />}
              Download all (.zip)
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
