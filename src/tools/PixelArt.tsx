import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, Pencil, Check, Play, Pause } from 'lucide-react'
import { Link } from 'react-router-dom'
import { baseName, canvas, download, encode, loadImage } from '../lib/files'
import { DropZone, ErrorNote, OpenAnother, Segmented, Spinner } from './shared'
import { PALETTES, autoMask, countFigures, detectGrid, figures, keepMain, kmeans, looksFlat, pixelate, unscale, type Grid, type Options, type Result, type Rgb } from './pixelart/engine'
import { MAX_FRAMES, encodeGif, readAnimation, sheetCanvas, type Animation } from './pixelart/anim'
import { EditLayer, compose } from './pixelart/edits'
import PixelEditor from './pixelart/PixelEditor'
import { aiCutout, download as downloadModel, isDownloaded, modelSize, type Model } from './pixelart/ai'
import sceneUrl from '../assets/packs/fantasy-tanks/arcane-hero.webp'
import spriteUrl from '../assets/demo/tank.webp'

const MIN_W = 16
const MAX_W = 320
const COUNTS = [4, 8, 16, 32, 64]
/** Source images are shrunk to this first, which keeps every setting change quick. */
const WORK = 1600
/** Animation frames are kept at most this size (the result is never wider than MAX_W). */
const ANIM_WORK = 800
const SAMPLE_GIF = '/ssm-app/sample.gif'

type PaletteChoice = Options['palette']
const PALETTE_OPTIONS: { value: PaletteChoice; label: string }[] = [
  { value: 'auto', label: 'From the image' },
  ...(Object.keys(PALETTES) as (keyof typeof PALETTES)[]).map((k) => ({ value: k, label: PALETTES[k].name })),
  { value: 'none', label: 'Every colour' },
]

const hexOf = (c: number[]) => c.map((v) => v.toString(16).padStart(2, '0')).join('')

/** Every colour used across the frames. */
function allColours(frames: Result[]): Rgb[] {
  const seen = new Map<number, Rgb>()
  for (const f of frames)
    for (let i = 0; i < f.data.length && seen.size < 512; i += 4)
      if (f.data[i + 3] >= 128) {
        const k = (f.data[i] << 16) | (f.data[i + 1] << 8) | f.data[i + 2]
        if (!seen.has(k)) seen.set(k, [f.data[i], f.data[i + 1], f.data[i + 2]])
      }
  return [...seen.values()]
}

/** Decode a file into pixels, shrunk to at most WORK px on the long side. */
async function readPixels(file: Blob) {
  const bmp = await loadImage(file)
  const k = Math.min(1, WORK / Math.max(bmp.width, bmp.height))
  const c = canvas(Math.max(1, Math.round(bmp.width * k)), Math.max(1, Math.round(bmp.height * k)))
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close()
  return ctx.getImageData(0, 0, c.width, c.height)
}

/** The automatic background mask, worked out on a copy no bigger than 800 px for speed and
    stretched back to the image's size. */
function maskAuto(src: ImageData, strength: number, shadows: boolean) {
  const k = Math.min(1, 800 / Math.max(src.width, src.height))
  if (k === 1) return autoMask(src, strength, shadows)
  const w = Math.max(1, Math.round(src.width * k)), h = Math.max(1, Math.round(src.height * k))
  const full = canvas(src.width, src.height)
  full.getContext('2d')!.putImageData(src, 0, 0)
  const c = canvas(w, h)
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(full, 0, 0, w, h)
  const small = autoMask(ctx.getImageData(0, 0, w, h), strength, shadows)
  const out = new Uint8Array(src.width * src.height)
  for (let y = 0; y < src.height; y++) {
    const sy = Math.min(h - 1, Math.floor(y * k)) * w
    for (let x = 0; x < src.width; x++) out[y * src.width + x] = small[sy + Math.min(w - 1, Math.floor(x * k))]
  }
  return out
}

/** The result as a PNG, at its true size or enlarged by a whole number. */
async function png(r: Result, scale: number) {
  const one = canvas(r.width, r.height)
  one.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(r.data), r.width, r.height), 0, 0)
  if (scale === 1) return encode(one, 'png')
  const big = canvas(r.width * scale, r.height * scale)
  const ctx = big.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(one, 0, 0, big.width, big.height)
  return encode(big, 'png')
}

export default function PixelArt() {
  const [name, setName] = useState('')
  const [raw, setRaw] = useState<ImageData | null>(null)
  // an animated GIF: every frame, its timing, which frame is shown and whether it plays
  const [anim, setAnim] = useState<Animation | null>(null)
  const [frame, setFrame] = useState(0)
  const [playing, setPlaying] = useState(true)
  const [progress, setProgress] = useState<number | null>(null)
  // art that is already pixel art: its grid, the art at its own size, and whether to use it
  const [grid, setGrid] = useState<Grid | null>(null)
  const [native, setNative] = useState<ImageData | null>(null)
  const [useGrid, setUseGrid] = useState(true)
  const [sharp, setSharp] = useState(false)
  const src = useGrid && native ? native : raw
  // the pictures that become pixel art: one for a still image, every frame for an animation
  const srcFrames = useMemo(
    () => (anim ? (useGrid && anim.native ? anim.native : anim.frames) : src ? [src] : []),
    [anim, useGrid, src],
  )
  const [original, setOriginal] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const [width, setWidth] = useState(96)
  const [palette, setPalette] = useState<PaletteChoice>('auto')
  const [colours, setColours] = useState(16)
  const [dither, setDither] = useState<0 | 1 | 2>(0)
  const [contrast, setContrast] = useState(10)
  const [saturation, setSaturation] = useState(15)
  const [bgMode, setBgMode] = useState<'keep' | 'auto' | 'ai'>('keep')
  const [strength, setStrength] = useState(42)
  const [shadows, setShadows] = useState(false)
  const [model, setModel] = useState<Model>('general')
  const [outline, setOutline] = useState(false)
  // the AI model: is it in the browser yet, its size, a download in progress, a cut-out running
  const [ready, setReady] = useState<Record<Model, boolean>>({ general: false, cartoon: false })
  const [sizeMb, setSizeMb] = useState(0)
  const [fetching, setFetching] = useState<number | null>(null)
  const [thinking, setThinking] = useState(false)
  const abort = useRef<AbortController | null>(null)
  const [mask, setMask] = useState<Uint8Array | null>(null)
  // several characters: how many were found, and whether to keep them all or the main one
  const [who, setWho] = useState<'all' | 'one'>('all')
  const [animFigures, setAnimFigures] = useState(0)
  const aiCache = useRef(new Map<string, Uint8Array>())

  const [results, setResults] = useState<Result[]>([])
  const shown = results.length ? Math.min(frame, results.length - 1) : 0
  const result = results[shown] ?? null
  const maskCache = useRef<{ key: string; frames: ImageData[]; masks: Map<number, Uint8Array> }>({ key: '', frames: [], masks: new Map() })
  const [busy, setBusy] = useState('')
  // hand edits, kept per size so going back to a size brings its edits back
  const [editing, setEditing] = useState(false)
  const layers = useRef(new Map<string, EditLayer>())
  const [rev, setRev] = useState(0)
  const layerKey = result ? `${result.width}x${result.height}#${shown}` : ''
  const layer = useMemo(() => {
    if (!layerKey) return null
    let l = layers.current.get(layerKey)
    if (!l) { l = new EditLayer(); layers.current.set(layerKey, l) }
    return l
  }, [layerKey])
  const art = useMemo(() => (result ? compose(result, layer) : null), [result, layer, rev]) // eslint-disable-line react-hooks/exhaustive-deps
  const edited = !!layer && layer.size > 0
  /** Every frame with its hand edits. */
  const finalFrames = () => results.map((r, i) => compose(r, layers.current.get(`${r.width}x${r.height}#${i}`) ?? null))
  const view = useRef<HTMLCanvasElement>(null)

  const open = async (file: Blob, fileName: string) => {
    setError('')
    setLoading(true)
    try {
      const a = await readAnimation(file, ANIM_WORK).catch(() => null)
      let data: ImageData, g: Grid | null, n: ImageData | null
      if (a) {
        data = a.frames[0]
        g = a.grid
        n = a.native?.[0] ?? null
      } else {
        data = await readPixels(file)
        g = detectGrid(data)
        n = g && g.w >= 8 && g.h >= 8 ? unscale(data, g) : null
      }
      setAnim(a)
      setWho('all')
      setFrame(0)
      setPlaying(true)
      setResults([])
      setRaw(data)
      setGrid(n ? g : null)
      setNative(n)
      setUseGrid(true)
      setSharp(looksFlat(data))
      setName(fileName)
      setOriginal((old) => {
        if (old) URL.revokeObjectURL(old)
        return URL.createObjectURL(file)
      })
      // a sensible starting width: pixel art keeps its own size; others start at 96 px
      setWidth(n ? n.width : Math.max(MIN_W, Math.min(96, data.width)))
      setPalette(n ? 'none' : 'auto')
      // pixel art's colours are already final; other images get a small boost
      setContrast(n ? 0 : 10)
      setSaturation(n ? 0 : 15)
      aiCache.current.clear()
      layers.current.clear()
      setRev((r) => r + 1)
      setEditing(false)
      setBgMode('keep')
      setOutline(false)
    } catch {
      setError('That file could not be opened as an image.')
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => () => { if (original) URL.revokeObjectURL(original) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const trySample = async (url: string, fileName: string) => {
    setLoading(true)
    try {
      const blob = await fetch(url).then((r) => r.blob())
      await open(blob, fileName)
    } catch {
      setError('The sample could not be loaded. Try your own image.')
      setLoading(false)
    }
  }

  // is the chosen AI model already in the browser, and how big is it?
  useEffect(() => {
    if (bgMode !== 'ai') return
    isDownloaded(model).then((ok) => setReady((r) => ({ ...r, [model]: ok }))).catch(() => {})
    modelSize(model).then((b) => setSizeMb(Math.round(b / 1e6))).catch(() => {})
  }, [bgMode, model])

  useEffect(() => aiCache.current.clear(), [src])

  // the see-through mask for the chosen background setting (stills; animations do it per frame)
  useEffect(() => {
    if (!src || bgMode === 'keep' || anim) return setMask(null)
    let cancelled = false
    if (bgMode === 'auto') {
      const t = window.setTimeout(() => !cancelled && setMask(maskAuto(src, strength, shadows)), 60)
      return () => { cancelled = true; window.clearTimeout(t) }
    }
    if (!ready[model]) return setMask(null)
    const hit = aiCache.current.get(model)
    if (hit) return setMask(hit)
    setThinking(true)
    aiCutout(src, model)
      .then((m) => { aiCache.current.set(model, m); if (!cancelled) setMask(m) })
      .catch((e) => !cancelled && setError(`The AI cut-out did not work here: ${(e as Error).message} Try Auto instead.`))
      .finally(() => !cancelled && setThinking(false))
    return () => { cancelled = true }
  }, [src, bgMode, strength, shadows, model, ready, anim])

  const getModel = async () => {
    setError('')
    abort.current = new AbortController()
    setFetching(0)
    try {
      await downloadModel(model, setFetching, abort.current.signal)
      setReady((r) => ({ ...r, [model]: true }))
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError((e as Error).message)
    } finally {
      setFetching(null)
    }
  }

  // redo the pixel art shortly after any setting changes
  useEffect(() => {
    if (!src || !srcFrames.length) return
    const opts = { width, palette, colours, dither, contrast, saturation, outline, sharp }
    if (!anim) {
      const m = bgMode === 'keep' ? null : mask && who === 'one' ? keepMain(mask, src.width, src.height) : mask
      const t = window.setTimeout(() => setResults([pixelate(src, { ...opts, mask: m })]), 40)
      return () => window.clearTimeout(t)
    }
    // an animation: every frame, with one palette for all of them, a few frames at a time
    let cancelled = false
    const t = window.setTimeout(async () => {
      const cache = maskCache.current
      const key = `${strength}/${shadows}`
      if (cache.key !== key || cache.frames !== srcFrames) maskCache.current = { key, frames: srcFrames, masks: new Map() }
      const rawMask = (i: number) => {
        const m = maskCache.current.masks
        if (!m.has(i)) m.set(i, maskAuto(srcFrames[i], strength, shadows))
        return m.get(i)!
      }
      const maskOf = (i: number) => {
        if (bgMode !== 'auto') return null
        const m = rawMask(i)
        return who === 'one' ? keepMain(m, srcFrames[i].width, srcFrames[i].height) : m
      }
      // how many characters: counted on up to 12 frames spread over the clip
      if (bgMode === 'auto') {
        const n = srcFrames.length, k = Math.min(12, n)
        const at = Array.from(new Set(Array.from({ length: k }, (_, j) => Math.round((j * (n - 1)) / Math.max(1, k - 1)))))
        setAnimFigures(countFigures(at.map((i) => figures(rawMask(i), srcFrames[i].width, srcFrames[i].height).figures.length)))
      } else {
        setAnimFigures(0)
      }
      let fixed: Rgb[] | null = null
      if (palette === 'auto') {
        const picks = Array.from(new Set(Array.from({ length: Math.min(8, srcFrames.length) }, (_, k) => Math.round((k * (srcFrames.length - 1)) / Math.max(1, Math.min(8, srcFrames.length) - 1)))))
        const parts = picks.map((i) => pixelate(srcFrames[i], { ...opts, palette: 'none', outline: false, mask: maskOf(i) }).data)
        const all = new Uint8ClampedArray(parts.reduce((a, p) => a + p.length, 0))
        let o = 0
        for (const p of parts) { all.set(p, o); o += p.length }
        fixed = kmeans(all, colours)
      }
      const out: Result[] = []
      for (let i = 0; i < srcFrames.length; i++) {
        out.push(pixelate(srcFrames[i], { ...opts, mask: maskOf(i), fixedPalette: fixed }))
        if (i % 4 === 3) {
          setProgress((i + 1) / srcFrames.length)
          await new Promise((r) => window.setTimeout(r))
          if (cancelled) return
        }
      }
      setProgress(null)
      setResults(out)
    }, 60)
    return () => { cancelled = true; window.clearTimeout(t); setProgress(null) }
  }, [src, srcFrames, anim, width, palette, colours, dither, contrast, saturation, bgMode, mask, strength, shadows, outline, sharp, who])

  // play the animation, each frame for its own time
  useEffect(() => {
    if (!anim || !playing || editing || results.length < 2) return
    const t = window.setTimeout(() => setFrame((f) => (f + 1) % results.length), anim.delays[shown] ?? 100)
    return () => window.clearTimeout(t)
  }, [anim, playing, editing, results.length, shown])

  // , and . step through the frames
  useEffect(() => {
    if (!anim) return
    const kd = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return
      if (e.key !== ',' && e.key !== '.') return
      setPlaying(false)
      setFrame((f) => (f + (e.key === '.' ? 1 : -1) + results.length) % Math.max(1, results.length))
    }
    window.addEventListener('keydown', kd)
    return () => window.removeEventListener('keydown', kd)
  }, [anim, results.length])

  useEffect(() => {
    const c = view.current
    if (!c || !art) return
    c.width = art.width
    c.height = art.height
    c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(art.data), art.width, art.height), 0, 0)
  }, [art, editing])

  // enlarged download: the smallest whole number that reaches about 1024 px on the long side
  const bigScale = result ? Math.max(2, Math.ceil(1024 / Math.max(result.width, result.height))) : 8
  const save = async (what: string, scale: number) => {
    if (!art) return
    setBusy(what)
    try {
      download(await png(art, scale), `${baseName(name)}_pixel${scale > 1 ? `@${scale}x` : ''}.png`)
    } finally {
      setBusy('')
    }
  }
  const savePalette = () => {
    if (!art) return
    const all = anim ? allColours(finalFrames()) : art.palette
    download(new Blob([all.map(hexOf).join('\n') + '\n'], { type: 'text/plain' }), `${baseName(name)}_palette.hex`)
  }
  // animations: an animated GIF (enlarged or true size) and a sprite sheet
  const gifScale = result ? Math.max(1, Math.min(8, Math.round(640 / Math.max(result.width, result.height)))) : 1
  const saveGif = async (what: string, scale: number) => {
    if (!anim || !results.length) return
    setBusy(what)
    await new Promise((r) => window.setTimeout(r, 30))
    try {
      download(encodeGif(finalFrames(), anim.delays, scale), `${baseName(name)}_pixel${scale > 1 ? `@${scale}x` : ''}.gif`)
    } finally {
      setBusy('')
    }
  }
  const saveSheet = async () => {
    if (!results.length) return
    setBusy('sheet')
    try {
      const { canvas: c, cols, rows } = sheetCanvas(finalFrames())
      download(await encode(c, 'png'), `${baseName(name)}_sheet_${cols}x${rows}.png`)
    } finally {
      setBusy('')
    }
  }

  const stillFigures = useMemo(
    () => (!anim && src && mask && bgMode !== 'keep' && mask.length === src.width * src.height ? figures(mask, src.width, src.height).figures.length : 0),
    [anim, src, mask, bgMode],
  )
  const figureCount = bgMode === 'keep' ? 0 : anim ? animFigures : stillFigures
  const swatches = useMemo(() => (anim ? allColours(results) : art?.palette ?? []), [anim, results, art])

  const height = useMemo(() => (src ? Math.max(1, Math.round((src.height / src.width) * Math.min(width, src.width))) : 0), [src, width])

  if (!src) {
    return (
      <div className="space-y-4">
        <DropZone
          onFiles={(f) => open(f[0], f[0].name)}
          multiple={false}
          title="Drop an image here"
          note="A photo, a render, a drawing or a screenshot, or an animated GIF. PNG, JPG, WebP or GIF."
        />
        <p className="text-center text-sm text-bone-dim">
          No image handy? Try{' '}
          <button type="button" className="font-semibold text-bone underline underline-offset-4" onClick={() => trySample(sceneUrl, 'tank-scene.webp')} disabled={loading}>
            a scene
          </button>,{' '}
          <button type="button" className="font-semibold text-bone underline underline-offset-4" onClick={() => trySample(spriteUrl, 'tank-sprite.webp')} disabled={loading}>
            a sprite
          </button>{' '}
          or{' '}
          <button type="button" className="font-semibold text-bone underline underline-offset-4" onClick={() => trySample(SAMPLE_GIF, 'walk-cycle.gif')} disabled={loading}>
            an animation
          </button>
          {loading && <Spinner className="ml-2 inline h-4 w-4" />}
        </p>
        <ErrorNote>{error}</ErrorNote>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        {/* result */}
        <figure className="card stick-preview flex min-w-0 flex-col gap-3 p-3 sm:p-4">
          <figcaption className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-baseline gap-3">
              <span className="label m-0">{editing ? 'Edit pixels' : 'Pixel art'}</span>
              <span className="hint">
                {art ? `${art.width} × ${art.height} px, ${anim ? `${results.length} frames, ${swatches.length}` : art.palette.length} colours` : `${Math.min(width, src.width)} × ${height} px`}
                {edited && !editing ? `, ${layer!.size} px edited by hand` : ''}
                {progress !== null && <span className="ml-2 inline-flex items-center gap-1.5"><Spinner className="h-3.5 w-3.5" /> {Math.round(progress * 100)}%</span>}
              </span>
            </span>
            <button type="button" className={`btn btn-sm ${editing ? 'btn-primary' : 'btn-secondary'}`} disabled={!art} onClick={() => setEditing((e) => !e)}>
              {editing ? <Check className="h-4 w-4" aria-hidden="true" /> : <Pencil className="h-4 w-4" aria-hidden="true" />}
              {editing ? 'Done editing' : 'Edit pixels'}
            </button>
          </figcaption>
          {editing && art && layer ? (
            <PixelEditor art={art} layer={layer} onChange={() => setRev((r) => r + 1)} />
          ) : (
            <>
              <div className="checker stick-media flex min-h-72 flex-1 items-center justify-center overflow-hidden rounded-[20px] p-3 sm:p-4">
                <canvas
                  ref={view}
                  role="img"
                  aria-label="The pixel art result"
                  className="h-auto max-h-[34rem] w-full max-w-full object-contain [image-rendering:pixelated]"
                  style={{ aspectRatio: `${Math.min(width, src.width)} / ${height}` }}
                />
              </div>
              {art && swatches.length <= 64 && (
                <div className="flex flex-wrap gap-1" aria-label="Colours used">
                  {swatches.map((c) => (
                    <span key={hexOf(c)} title={`#${hexOf(c)}`} className="h-5 w-5 rounded-[6px] border border-outline" style={{ background: `#${hexOf(c)}` }} />
                  ))}
                </div>
              )}
            </>
          )}
          {anim && results.length > 1 && (
            <div className="flex items-center gap-3">
              <button
                type="button"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--hover)] disabled:opacity-40"
                onClick={() => setPlaying((p) => !p)}
                disabled={editing}
                aria-label={playing && !editing ? 'Pause' : 'Play'}
                title={editing ? 'Paused while editing' : playing ? 'Pause' : 'Play'}
              >
                {playing && !editing ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
              </button>
              <input
                type="range"
                className="range flex-1"
                min={0}
                max={results.length - 1}
                value={shown}
                onChange={(e) => { setPlaying(false); setFrame(Number(e.target.value)) }}
                aria-label="Frame"
              />
              <span className="w-28 text-right text-sm tabular-nums text-bone-dim">Frame {shown + 1} of {results.length}</span>
            </div>
          )}
          {anim && editing && <p className="hint m-0">Each frame is edited on its own. Pick a frame with the slider, or press , and . to step.</p>}
          {anim && anim.total > MAX_FRAMES && <p className="hint m-0">This GIF has {anim.total} frames; the first {MAX_FRAMES} are used.</p>}
        </figure>

        {/* settings */}
        <div className="card space-y-5 p-4 sm:p-5">
          {grid && native && raw && (
            <div className="space-y-2 rounded-[16px] bg-ink-sunk p-3.5 text-sm">
              <p><strong>This is already pixel art.</strong> It is {native.width} × {native.height} pixels, each shown about {grid.sx.toFixed(1)} times bigger. Using its own pixel grid keeps every pixel crisp.</p>
              <label className="flex items-center gap-2.5 font-semibold">
                <input type="checkbox" className="h-4 w-4" checked={useGrid} onChange={(e) => { setUseGrid(e.target.checked); setWidth(e.target.checked ? native.width : Math.min(96, raw.width)) }} />
                Use its own pixel grid
              </label>
            </div>
          )}
          <div>
            <label htmlFor="pa-width" className="label">Size</label>
            <div className="grid grid-cols-[minmax(0,1fr)_4.5rem] items-center gap-3">
              <input id="pa-width" type="range" className="range" min={MIN_W} max={Math.min(MAX_W, src.width)} step={4} value={width} onChange={(e) => setWidth(Number(e.target.value))} />
              <span className="text-right text-sm font-semibold">{Math.min(width, src.width)} px</span>
            </div>
            <p className="hint mt-1.5">Pixels wide. Sprites are usually 32 to 64; scenes 96 to 192.</p>
            {[...layers.current].some(([, l]) => l.size > 0) && (
              <p className="hint mt-1.5">Hand edits belong to the size they were made at. Change the size and they are set aside; they come back when you return to that size.</p>
            )}
            <div className="mt-2">
              <Segmented label="How to shrink" value={sharp ? 'sharp' : 'smooth'} onChange={(v) => setSharp(v === 'sharp')} options={[{ value: 'sharp', label: 'Sharp' }, { value: 'smooth', label: 'Smooth' }]} />
              <p className="hint mt-1.5">{sharp ? 'Keeps the most common colour in each spot: hard edges, best for drawings, cartoons and pixel art.' : 'Blends each spot into one colour: best for photos and renders.'}</p>
            </div>
          </div>

          <div>
            <label htmlFor="pa-palette" className="label">Colours</label>
            <select id="pa-palette" className="field" value={palette} onChange={(e) => setPalette(e.target.value as PaletteChoice)}>
              {PALETTE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
            {palette === 'auto' && (
              <div className="mt-2">
                <Segmented label="How many colours" value={colours} onChange={setColours} options={COUNTS.map((n) => ({ value: n, label: String(n) }))} />
              </div>
            )}
          </div>

          {palette !== 'none' && (
            <div>
              <span className="label">Dithering</span>
              <Segmented label="Dithering" value={dither} onChange={setDither} options={[{ value: 0, label: 'None' }, { value: 1, label: 'Light' }, { value: 2, label: 'Strong' }]} />
              <p className="hint mt-1.5">A checker pattern that fakes in-between colours.</p>
            </div>
          )}

          <div className="space-y-2">
            {([['Contrast', contrast, setContrast], ['Saturation', saturation, setSaturation]] as const).map(([label, v, set]) => (
              <label key={label} className="grid grid-cols-[6rem_minmax(0,1fr)_2.5rem] items-center gap-3 text-sm font-semibold">
                {label}
                <input type="range" className="range" min={-50} max={60} value={v} onChange={(e) => set(Number(e.target.value))} aria-label={label} />
                <span className="text-right font-normal text-bone-dim">{v > 0 ? `+${v}` : v}</span>
              </label>
            ))}
          </div>

          <div className="space-y-2">
            <div>
              <span className="label">Background</span>
              <Segmented
                label="Background"
                value={bgMode}
                onChange={setBgMode}
                options={[{ value: 'keep', label: 'Keep' }, { value: 'auto', label: 'Remove' }, { value: 'ai', label: 'Remove with AI', disabled: !!anim }]}
              />
              {anim && (
                <p className="hint mt-1.5">
                  Remove works on every frame. For an AI cut-out of an animation, use the{' '}
                  <Link to="/tools/sprite-sheet-maker" className="font-semibold text-bone underline underline-offset-4">Sprite Sheet Maker</Link>.
                </p>
              )}
              {bgMode === 'auto' && (
                <div className="mt-2 space-y-1.5">
                  <label className="grid grid-cols-[6rem_minmax(0,1fr)_2.5rem] items-center gap-3 text-sm font-semibold">
                    Strength
                    <input type="range" className="range" min={10} max={90} value={strength} onChange={(e) => setStrength(Number(e.target.value))} aria-label="Background removal strength" />
                    <span className="text-right font-normal text-bone-dim">{strength}</span>
                  </label>
                  <label className="flex items-center gap-2.5 text-sm font-semibold">
                    <input type="checkbox" className="h-4 w-4" checked={shadows} onChange={(e) => setShadows(e.target.checked)} />
                    Also remove soft shadows
                  </label>
                  <p className="hint">Best for a subject on a plain or gradient background. Raise the strength if bits of background stay; lower it if the subject loses parts. For busy photos, use AI.</p>
                </div>
              )}
              {figureCount > 1 && (
                <div className="mt-3 space-y-1.5">
                  <Segmented
                    label="Characters"
                    value={who}
                    onChange={setWho}
                    options={[{ value: 'all', label: `Keep all ${figureCount}` }, { value: 'one', label: 'Main one only' }]}
                  />
                  <p className="hint">
                    Found {figureCount} separate figures (characters, or effects such as a blast). {who === 'all' ? 'All of them are kept.' : 'Only the biggest is kept in each frame.'}
                  </p>
                </div>
              )}
              {bgMode === 'ai' && (
                <div className="mt-2 space-y-2">
                  <select className="field" value={model} onChange={(e) => setModel(e.target.value as Model)} aria-label="AI model">
                    <option value="general">For photos and renders</option>
                    <option value="cartoon">For drawings and cartoons</option>
                  </select>
                  {!ready[model] && fetching === null && (
                    <div className="space-y-2">
                      <p className="hint">Finds the subject in busy photos and scenes. The model is a one-time {sizeMb ? `${sizeMb} MB ` : ''}download, kept in your browser and shared with the Sprite Sheet Maker.</p>
                      <button type="button" className="btn btn-primary btn-sm" onClick={getModel}>Download the AI model</button>
                    </div>
                  )}
                  {fetching !== null && (
                    <div className="space-y-1.5">
                      <div className="h-2 overflow-hidden rounded-full bg-[var(--hover)]" role="progressbar" aria-label="Downloading the AI model" aria-valuenow={Math.round(fetching * 100)} aria-valuemin={0} aria-valuemax={100}>
                        <div className="h-full rounded-full bg-[var(--color-bone)] transition-[width]" style={{ width: `${fetching * 100}%` }} />
                      </div>
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-bone-dim">Downloading, {Math.round(fetching * 100)}%</span>
                        <button type="button" className="font-semibold underline underline-offset-4" onClick={() => abort.current?.abort()}>Cancel</button>
                      </div>
                    </div>
                  )}
                  {ready[model] && thinking && (
                    <p className="flex items-center gap-2 text-sm text-bone-dim"><Spinner /> Finding the subject…</p>
                  )}
                  {ready[model] && !thinking && <p className="hint">Runs on your device. Nothing is uploaded.</p>}
                </div>
              )}
            </div>
            <label className="flex items-start gap-2.5 text-sm">
              <input type="checkbox" className="mt-0.5 h-4 w-4" checked={outline} onChange={(e) => setOutline(e.target.checked)} />
              <span><span className="font-semibold">Outline</span><span className="hint block">A one-pixel line around the subject, once the background is gone.</span></span>
            </label>
          </div>
        </div>
      </div>

      <div className="card flex flex-wrap items-center gap-2 p-4">
        {anim ? (
          <>
            <button type="button" className="btn btn-primary" disabled={!results.length || !!busy || progress !== null} onClick={() => saveGif('gif', gifScale)}>
              {busy === 'gif' ? <Spinner /> : <Download className="h-4 w-4" aria-hidden="true" />}
              Animated GIF ({gifScale}×, for sharing)
            </button>
            <button type="button" className="btn btn-secondary" disabled={!results.length || !!busy || progress !== null} onClick={() => saveGif('gif1', 1)}>
              {busy === 'gif1' && <Spinner />}
              GIF at true size
            </button>
            <button type="button" className="btn btn-secondary" disabled={!results.length || !!busy || progress !== null} onClick={saveSheet}>
              {busy === 'sheet' && <Spinner />}
              Sprite sheet (PNG)
            </button>
            <button type="button" className="btn btn-secondary" disabled={!result || !!busy} onClick={() => save('one', 1)}>
              {busy === 'one' && <Spinner />}
              This frame (PNG)
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn btn-primary" disabled={!result || !!busy} onClick={() => save('big', bigScale)}>
              {busy === 'big' ? <Spinner /> : <Download className="h-4 w-4" aria-hidden="true" />}
              Download PNG ({bigScale}×, for sharing)
            </button>
            <button type="button" className="btn btn-secondary" disabled={!result || !!busy} onClick={() => save('one', 1)}>
              {busy === 'one' && <Spinner />}
              PNG at true size (for games)
            </button>
          </>
        )}
        {palette !== 'none' && (
          <button type="button" className="btn btn-secondary" disabled={!result} onClick={savePalette}>
            Palette (.hex)
          </button>
        )}
        <div className="ml-auto">
          <OpenAnother onFiles={(f) => open(f[0], f[0].name)} label="Open another image" />
        </div>
      </div>
      <ErrorNote>{error}</ErrorNote>

      <details className="card p-4">
        <summary className="cursor-pointer text-sm font-semibold">Compare with the original</summary>
        <img src={original} alt="The original image" className="mt-3 max-h-80 rounded-[14px]" />
      </details>
    </div>
  )
}
