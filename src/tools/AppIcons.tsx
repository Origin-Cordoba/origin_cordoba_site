import { useEffect, useMemo, useState } from 'react'
import { FileArchive } from 'lucide-react'
import { baseName, canvas, download, drawScaled, encode, loadImage } from '../lib/files'
import { makeZip, type ZipEntry } from '../lib/zip'
import { DropZone, ErrorNote, OpenAnother, Segmented, Spinner } from './shared'

type Fit = 'contain' | 'cover'

const ANDROID: [string, number][] = [
  ['mipmap-mdpi', 48],
  ['mipmap-hdpi', 72],
  ['mipmap-xhdpi', 96],
  ['mipmap-xxhdpi', 144],
  ['mipmap-xxxhdpi', 192],
]
const WEB: [string, number, boolean][] = [
  ['favicon-16.png', 16, false],
  ['favicon-32.png', 32, false],
  ['apple-touch-icon.png', 180, true],
  ['icon-192.png', 192, false],
  ['icon-512.png', 512, false],
]

const IOS_CONTENTS = JSON.stringify(
  {
    images: [{ filename: 'AppIcon-1024.png', idiom: 'universal', platform: 'ios', size: '1024x1024' }],
    info: { author: 'xcode', version: 1 },
  },
  null,
  2,
)

const README = `App icons made with the App Icon Generator (Origin Córdoba).

android/  Copy the mipmap-* folders into app/src/main/res/ (they replace ic_launcher.png).
          playstore-icon.png is the 512 x 512 icon for the Google Play listing.
          In Unity: Player Settings > Android > Icon, or use the 192 px icon.
ios/      Drag AppIcon.appiconset into Assets.xcassets in Xcode (Xcode 14 or later
          makes the smaller sizes from the 1024 px icon). It has no transparency, as
          the App Store requires.
web/      Favicons and app icons for a website or web app manifest. Put favicon.ico
          in the top folder of the site; browsers look for it there.
`

export default function AppIcons() {
  const [file, setFile] = useState<File | null>(null)
  const [img, setImg] = useState<ImageBitmap | null>(null)
  const [fit, setFit] = useState<Fit>('contain')
  const [padding, setPadding] = useState(0)
  const [transparent, setTransparent] = useState(true)
  const [bg, setBg] = useState('#ffffff')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const open = async (files: File[]) => {
    setError('')
    try {
      const bmp = await loadImage(files[0])
      setFile(files[0])
      setImg(bmp)
      setFit(bmp.width === bmp.height ? 'cover' : 'contain')
    } catch {
      setError('That file could not be opened as an image.')
    }
  }

  /** The 1024 px master icon. `opaque` forces a background (iOS, Apple touch icon). */
  const master = (opaque: boolean) => {
    const S = 1024
    const c = canvas(S, S)
    const ctx = c.getContext('2d')!
    if (!transparent || opaque) {
      ctx.fillStyle = transparent ? '#ffffff' : bg
      ctx.fillRect(0, 0, S, S)
    }
    if (!img) return c
    const inner = S * (1 - (2 * padding) / 100)
    const s = fit === 'contain' ? Math.min(inner / img.width, inner / img.height) : Math.max(inner / img.width, inner / img.height)
    const w = img.width * s
    const h = img.height * s
    const off = (S - inner) / 2
    ctx.save()
    ctx.beginPath()
    ctx.rect(off, off, inner, inner)
    ctx.clip()
    // scale in steps for big sources, so edges stay clean
    const scaled = drawScaled(img, Math.max(1, Math.round(w)), Math.max(1, Math.round(h)))
    ctx.drawImage(scaled, (S - w) / 2, (S - h) / 2, w, h)
    ctx.restore()
    return c
  }

  // live preview (small, so it stays quick while dragging sliders)
  const preview = useMemo(() => {
    if (!img) return ''
    return drawScaled(master(false), 256, 256).toDataURL('image/png')
  }, [img, fit, padding, transparent, bg]) // eslint-disable-line react-hooks/exhaustive-deps
  const previewOpaque = useMemo(() => {
    if (!img) return ''
    return drawScaled(master(true), 256, 256).toDataURL('image/png')
  }, [img, fit, padding, transparent, bg]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => img?.close(), [img])

  const build = async () => {
    if (!img || !file) return
    setBusy(true)
    setError('')
    try {
      const base = master(false)
      const opaque = master(true)
      const size = (src: HTMLCanvasElement, n: number) => encode(n === 1024 ? src : drawScaled(src, n, n), 'png')
      const entries: ZipEntry[] = []
      for (const [folder, n] of ANDROID) entries.push({ name: `android/${folder}/ic_launcher.png`, data: await size(base, n) })
      entries.push({ name: 'android/playstore-icon.png', data: await size(base, 512) })
      entries.push({ name: 'ios/AppIcon.appiconset/AppIcon-1024.png', data: await size(opaque, 1024) })
      entries.push({ name: 'ios/AppIcon.appiconset/Contents.json', data: IOS_CONTENTS })
      for (const [name, n, solid] of WEB) entries.push({ name: `web/${name}`, data: await size(solid ? opaque : base, n) })
      // favicon.ico for the top folder of a site (16, 32 and 48 px inside one file)
      const { makeIco } = await import('../lib/ico')
      entries.push({ name: 'web/favicon.ico', data: await makeIco(await Promise.all([16, 32, 48].map(async (n) => ({ size: n, png: await size(base, n) })))) })
      entries.push({ name: 'README.txt', data: README })
      download(await makeZip(entries), `${baseName(file.name)}-app-icons.zip`)
    } catch {
      setError('The icons could not be made. Try a smaller image.')
    } finally {
      setBusy(false)
    }
  }

  if (!img || !file) {
    return (
      <div className="space-y-4">
        <DropZone onFiles={open} multiple={false} title="Drop your icon image here" note="A square PNG of 1024 × 1024 px or larger gives the sharpest icons." />
        <ErrorNote>{error}</ErrorNote>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-end gap-x-8 gap-y-5 p-5">
        <div>
          <span className="label">Fit</span>
          <Segmented label="Fit" value={fit} onChange={setFit} options={[{ value: 'contain', label: 'Fit (show all)' }, { value: 'cover', label: 'Fill (crop)' }]} />
        </div>
        <div className="min-w-[12rem]">
          <label className="label" htmlFor="pad">Padding <span className="font-normal text-bone-dim">{padding}%</span></label>
          <input id="pad" type="range" min={0} max={30} value={padding} onChange={(e) => setPadding(Number(e.target.value))} className="range" />
        </div>
        <div>
          <span className="label">Background</span>
          <div className="flex items-center gap-2">
            <Segmented label="Background" value={transparent ? 't' : 'c'} onChange={(v) => setTransparent(v === 't')} options={[{ value: 't', label: 'Transparent' }, { value: 'c', label: 'Colour' }]} />
            {!transparent && (
              <input type="color" value={bg} onChange={(e) => setBg(e.target.value)} aria-label="Background colour" className="h-11 w-14 cursor-pointer rounded-[20px] border border-ink-line bg-ink-raised p-1" />
            )}
          </div>
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          <OpenAnother onFiles={open} label="Open another image" />
          <button type="button" className="btn btn-primary" onClick={build} disabled={busy}>
            {busy ? <Spinner /> : <FileArchive className="h-4 w-4" aria-hidden="true" />}
            Download icons (.zip)
          </button>
        </div>
      </div>
      {img.width !== img.height && <p className="hint px-1">Your image is {img.width} × {img.height} px, not square. "Fit" shows all of it; "Fill" crops it.</p>}
      {Math.min(img.width, img.height) < 1024 && <p className="hint px-1">Your image is smaller than 1024 px, so the largest icons will be a little soft.</p>}
      <ErrorNote>{error}</ErrorNote>

      {/* how the icon will look on each platform */}
      <div className="grid gap-4 sm:grid-cols-3">
        <figure className="card flex flex-col items-center p-5">
          <div className="flex h-36 w-full items-center justify-center rounded-[20px] bg-[#1b1d20]">
            <img src={preview} alt="Android icon preview" className="h-24 w-24 rounded-full" />
          </div>
          <figcaption className="mt-3 text-sm text-bone-dim">Android (round mask)</figcaption>
        </figure>
        <figure className="card flex flex-col items-center p-5">
          <div className="flex h-36 w-full items-center justify-center rounded-[20px] bg-[linear-gradient(135deg,#5b7cfa,#c86dd7)]">
            <img src={previewOpaque} alt="iOS icon preview" className="h-24 w-24 rounded-[22%]" />
          </div>
          <figcaption className="mt-3 text-sm text-bone-dim">iOS (no transparency)</figcaption>
        </figure>
        <figure className="card flex flex-col items-center p-5">
          <div className="flex h-36 w-full flex-col items-center justify-center gap-3 rounded-[20px] bg-ink-sunk">
            <div className="flex items-center gap-2 rounded-[14px] bg-ink-raised px-3 py-2 text-xs text-bone">
              <img src={preview} alt="" className="h-4 w-4" />
              Your game
            </div>
            <img src={preview} alt="Web app icon preview" className="h-16 w-16 rounded-[24px]" />
          </div>
          <figcaption className="mt-3 text-sm text-bone-dim">Browser tab and web app</figcaption>
        </figure>
      </div>
    </div>
  )
}
