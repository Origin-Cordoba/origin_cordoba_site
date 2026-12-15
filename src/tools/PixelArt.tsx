import { useEffect, useMemo, useRef, useState } from 'react'
import { Download } from 'lucide-react'
import { baseName, canvas, download, encode, loadImage } from '../lib/files'
import { DropZone, ErrorNote, OpenAnother, Segmented, Spinner } from './shared'
import { PALETTES, pixelate, type Options, type Result } from './pixelart/engine'
import sceneUrl from '../assets/packs/fantasy-tanks/arcane-hero.webp'
import spriteUrl from '../assets/demo/tank.webp'

const MIN_W = 16
const MAX_W = 320
const COUNTS = [4, 8, 16, 32, 64]
/** Source images are shrunk to this first, which keeps every setting change quick. */
const WORK = 1600

type PaletteChoice = Options['palette']
const PALETTE_OPTIONS: { value: PaletteChoice; label: string }[] = [
  { value: 'auto', label: 'From the image' },
  ...(Object.keys(PALETTES) as (keyof typeof PALETTES)[]).map((k) => ({ value: k, label: PALETTES[k].name })),
  { value: 'none', label: 'Every colour' },
]

const hexOf = (c: number[]) => c.map((v) => v.toString(16).padStart(2, '0')).join('')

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
  const [src, setSrc] = useState<ImageData | null>(null)
  const [original, setOriginal] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const [width, setWidth] = useState(96)
  const [palette, setPalette] = useState<PaletteChoice>('auto')
  const [colours, setColours] = useState(16)
  const [dither, setDither] = useState<0 | 1 | 2>(0)
  const [contrast, setContrast] = useState(10)
  const [saturation, setSaturation] = useState(15)
  const [removeBackground, setRemoveBackground] = useState(false)
  const [outline, setOutline] = useState(false)
  const [strength, setStrength] = useState(42)

  const [result, setResult] = useState<Result | null>(null)
  const [busy, setBusy] = useState('')
  const view = useRef<HTMLCanvasElement>(null)

  const open = async (file: Blob, fileName: string) => {
    setError('')
    setLoading(true)
    try {
      const data = await readPixels(file)
      setSrc(data)
      setName(fileName)
      setOriginal((old) => {
        if (old) URL.revokeObjectURL(old)
        return URL.createObjectURL(file)
      })
      // a sensible starting width: 96 px, or the image's own width if it is smaller
      setWidth(Math.max(MIN_W, Math.min(96, data.width)))
      setRemoveBackground(false)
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

  // redo the pixel art shortly after any setting changes
  useEffect(() => {
    if (!src) return
    const t = window.setTimeout(() => {
      setResult(pixelate(src, { width, palette, colours, dither, contrast, saturation, removeBackground, outline, strength }))
    }, 40)
    return () => window.clearTimeout(t)
  }, [src, width, palette, colours, dither, contrast, saturation, removeBackground, outline, strength])

  useEffect(() => {
    const c = view.current
    if (!c || !result) return
    c.width = result.width
    c.height = result.height
    c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(result.data), result.width, result.height), 0, 0)
  }, [result])

  // enlarged download: the smallest whole number that reaches about 1024 px on the long side
  const bigScale = result ? Math.max(2, Math.ceil(1024 / Math.max(result.width, result.height))) : 8
  const save = async (what: string, scale: number) => {
    if (!result) return
    setBusy(what)
    try {
      download(await png(result, scale), `${baseName(name)}_pixel${scale > 1 ? `@${scale}x` : ''}.png`)
    } finally {
      setBusy('')
    }
  }
  const savePalette = () => {
    if (!result) return
    download(new Blob([result.palette.map(hexOf).join('\n') + '\n'], { type: 'text/plain' }), `${baseName(name)}_palette.hex`)
  }

  const height = useMemo(() => (src ? Math.max(1, Math.round((src.height / src.width) * Math.min(width, src.width))) : 0), [src, width])

  if (!src) {
    return (
      <div className="space-y-4">
        <DropZone
          onFiles={(f) => open(f[0], f[0].name)}
          multiple={false}
          title="Drop an image here"
          note="A photo, a render, a drawing or a screenshot. PNG, JPG, WebP or the first frame of a GIF."
        />
        <p className="text-center text-sm text-bone-dim">
          No image handy? Try{' '}
          <button type="button" className="font-semibold text-bone underline underline-offset-4" onClick={() => trySample(sceneUrl, 'tank-scene.webp')} disabled={loading}>
            a scene
          </button>{' '}
          or{' '}
          <button type="button" className="font-semibold text-bone underline underline-offset-4" onClick={() => trySample(spriteUrl, 'tank-sprite.webp')} disabled={loading}>
            a sprite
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
        <figure className="card flex flex-col gap-3 p-4">
          <figcaption className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="label m-0">Pixel art</span>
            <span className="hint">
              {result ? `${result.width} × ${result.height} px, ${result.palette.length} colours` : `${Math.min(width, src.width)} × ${height} px`}
            </span>
          </figcaption>
          <div className="checker flex min-h-72 flex-1 items-center justify-center overflow-hidden rounded-[20px] p-4">
            <canvas
              ref={view}
              role="img"
              aria-label="The pixel art result"
              className="h-auto max-h-[34rem] w-full max-w-full object-contain [image-rendering:pixelated]"
              style={{ aspectRatio: `${Math.min(width, src.width)} / ${height}` }}
            />
          </div>
          {result && result.palette.length <= 64 && (
            <div className="flex flex-wrap gap-1" aria-label="Colours used">
              {result.palette.map((c) => (
                <span key={hexOf(c)} title={`#${hexOf(c)}`} className="h-5 w-5 rounded-[6px] border border-outline" style={{ background: `#${hexOf(c)}` }} />
              ))}
            </div>
          )}
        </figure>

        {/* settings */}
        <div className="card space-y-5 p-5">
          <div>
            <label htmlFor="pa-width" className="label">Size</label>
            <div className="grid grid-cols-[minmax(0,1fr)_4.5rem] items-center gap-3">
              <input id="pa-width" type="range" className="range" min={MIN_W} max={Math.min(MAX_W, src.width)} step={4} value={width} onChange={(e) => setWidth(Number(e.target.value))} />
              <span className="text-right text-sm font-semibold">{Math.min(width, src.width)} px</span>
            </div>
            <p className="hint mt-1.5">Pixels wide. Sprites are usually 32 to 64; scenes 96 to 192.</p>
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
            <label className="flex items-start gap-2.5 text-sm">
              <input type="checkbox" className="mt-0.5 h-4 w-4" checked={removeBackground} onChange={(e) => setRemoveBackground(e.target.checked)} />
              <span><span className="font-semibold">Remove the background</span><span className="hint block">For a subject on a plain background: clears the colour around it, for a sprite.</span></span>
            </label>
            {removeBackground && (
              <label className="grid grid-cols-[6rem_minmax(0,1fr)_2.5rem] items-center gap-3 pl-6 text-sm font-semibold">
                Strength
                <input type="range" className="range" min={10} max={90} value={strength} onChange={(e) => setStrength(Number(e.target.value))} aria-label="Background removal strength" />
                <span className="text-right font-normal text-bone-dim">{strength}</span>
              </label>
            )}
            <label className="flex items-start gap-2.5 text-sm">
              <input type="checkbox" className="mt-0.5 h-4 w-4" checked={outline} onChange={(e) => setOutline(e.target.checked)} />
              <span><span className="font-semibold">Outline</span><span className="hint block">A one-pixel line around anything see-through.</span></span>
            </label>
          </div>
        </div>
      </div>

      <div className="card flex flex-wrap items-center gap-2 p-4">
        <button type="button" className="btn btn-primary" disabled={!result || !!busy} onClick={() => save('big', bigScale)}>
          {busy === 'big' ? <Spinner /> : <Download className="h-4 w-4" aria-hidden="true" />}
          Download PNG ({bigScale}×, for sharing)
        </button>
        <button type="button" className="btn btn-secondary" disabled={!result || !!busy} onClick={() => save('one', 1)}>
          {busy === 'one' && <Spinner />}
          PNG at true size (for games)
        </button>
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
