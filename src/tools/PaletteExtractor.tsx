import { useEffect, useMemo, useState } from 'react'
import { Check, Copy, Download } from 'lucide-react'
import { baseName, canvas, download, loadImage } from '../lib/files'
import { DropZone, ErrorNote, OpenAnother } from './shared'

type Swatch = { r: number; g: number; b: number; share: number }

const hex = ({ r, g, b }: { r: number; g: number; b: number }) =>
  '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')

/** Opaque pixels of the image, from a small copy (enough to find the main colours). */
function samplePixels(img: ImageBitmap) {
  const s = Math.min(1, 160 / Math.max(img.width, img.height))
  const c = canvas(img.width * s, img.height * s)
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingEnabled = s < 1
  ctx.drawImage(img, 0, 0, c.width, c.height)
  const d = ctx.getImageData(0, 0, c.width, c.height).data
  const px: number[] = []
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] >= 128) px.push(d[i], d[i + 1], d[i + 2])
  return px
}

/** k-means clustering with k-means++ starts and a fixed seed, so the same image always
    gives the same palette. Returns colours sorted by how much of the image they cover. */
function kmeans(px: number[], k: number): Swatch[] {
  const n = px.length / 3
  if (!n) return []
  let seed = 7
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
  const d2 = (i: number, c: number[]) => {
    const a = px[i * 3] - c[0], b = px[i * 3 + 1] - c[1], e = px[i * 3 + 2] - c[2]
    return a * a + b * b + e * e
  }
  const centres: number[][] = []
  const first = Math.floor(rand() * n)
  centres.push([px[first * 3], px[first * 3 + 1], px[first * 3 + 2]])
  const dist = new Float64Array(n).fill(Infinity)
  while (centres.length < k) {
    let total = 0
    const last = centres[centres.length - 1]
    for (let i = 0; i < n; i++) {
      dist[i] = Math.min(dist[i], d2(i, last))
      total += dist[i]
    }
    if (total === 0) break // fewer distinct colours than k
    let r = rand() * total
    let pick = 0
    for (; pick < n - 1; pick++) {
      r -= dist[pick]
      if (r <= 0) break
    }
    centres.push([px[pick * 3], px[pick * 3 + 1], px[pick * 3 + 2]])
  }
  const label = new Int32Array(n)
  for (let iter = 0; iter < 16; iter++) {
    const sum = centres.map(() => [0, 0, 0, 0])
    let moved = 0
    for (let i = 0; i < n; i++) {
      let best = 0
      let bd = Infinity
      for (let c = 0; c < centres.length; c++) {
        const d = d2(i, centres[c])
        if (d < bd) {
          bd = d
          best = c
        }
      }
      if (label[i] !== best) moved++
      label[i] = best
      const s = sum[best]
      s[0] += px[i * 3]
      s[1] += px[i * 3 + 1]
      s[2] += px[i * 3 + 2]
      s[3]++
    }
    sum.forEach((s, c) => {
      if (s[3]) centres[c] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]
    })
    if (iter > 0 && moved === 0) break
  }
  const counts = new Array(centres.length).fill(0)
  for (let i = 0; i < n; i++) counts[label[i]]++
  return centres
    .map((c, i) => ({ r: Math.round(c[0]), g: Math.round(c[1]), b: Math.round(c[2]), share: counts[i] / n }))
    .filter((s) => s.share > 0)
    .sort((a, b) => b.share - a.share)
}

export default function PaletteExtractor() {
  const [file, setFile] = useState<File | null>(null)
  const [pixels, setPixels] = useState<number[] | null>(null)
  const [url, setUrl] = useState('')
  const [k, setK] = useState(8)
  const [copied, setCopied] = useState('')
  const [error, setError] = useState('')

  const open = async (files: File[]) => {
    setError('')
    try {
      const bmp = await loadImage(files[0])
      const px = samplePixels(bmp)
      bmp.close()
      if (!px.length) {
        setError('That image is fully transparent, so there are no colours to find.')
        return
      }
      setFile(files[0])
      setPixels(px)
      setUrl((old) => {
        if (old) URL.revokeObjectURL(old)
        return URL.createObjectURL(files[0])
      })
    } catch {
      setError('That file could not be opened as an image.')
    }
  }
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])

  const palette = useMemo(() => (pixels ? kmeans(pixels, k) : []), [pixels, k])
  const name = file ? baseName(file.name) : 'palette'

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(what)
      window.setTimeout(() => setCopied((c) => (c === what ? '' : c)), 1400)
    } catch {
      setError('Copying is blocked in this browser. Select the text and copy it instead.')
    }
  }

  const exports = {
    gpl: () => `GIMP Palette\nName: ${name}\nColumns: ${palette.length}\n#\n` + palette.map((s) => `${String(s.r).padStart(3)} ${String(s.g).padStart(3)} ${String(s.b).padStart(3)}\t${hex(s)}`).join('\n') + '\n',
    hex: () => palette.map((s) => hex(s).slice(1)).join('\n') + '\n',
    css: () => `:root {\n${palette.map((s, i) => `  --color-${i + 1}: ${hex(s)};`).join('\n')}\n}\n`,
  }
  const png = () => {
    const c = canvas(palette.length * 64, 64)
    const ctx = c.getContext('2d')!
    palette.forEach((s, i) => {
      ctx.fillStyle = hex(s)
      ctx.fillRect(i * 64, 0, 64, 64)
    })
    c.toBlob((b) => b && download(b, `${name}-palette.png`), 'image/png')
  }

  if (!pixels) {
    return (
      <div className="space-y-4">
        <DropZone onFiles={open} multiple={false} title="Drop an image here" note="Concept art, a screenshot or a photo. Transparent pixels are ignored." />
        <ErrorNote>{error}</ErrorNote>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-end gap-x-8 gap-y-4 p-5">
        <div className="min-w-[14rem]">
          <label className="label" htmlFor="k">Colours <span className="font-normal text-bone-dim">{k}</span></label>
          <input id="k" type="range" min={2} max={16} value={k} onChange={(e) => setK(Number(e.target.value))} className="range" />
        </div>
        <div className="ml-auto flex flex-wrap gap-2">
          <OpenAnother onFiles={open} label="Open another image" />
        </div>
      </div>
      <ErrorNote>{error}</ErrorNote>

      <div className="grid gap-4 lg:grid-cols-[18rem_1fr]">
        <figure className="card p-4">
          <img src={url} alt="Your image" className="checker max-h-72 w-full rounded-[20px] object-contain" />
        </figure>
        <div className="card p-4">
          {/* proportional strip */}
          <div className="flex h-12 overflow-hidden rounded-[20px]" aria-hidden="true">
            {palette.map((s, i) => (
              <div key={i} style={{ background: hex(s), flexGrow: s.share }} className="transition-[flex-grow] duration-300" />
            ))}
          </div>
          <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Palette">
            {palette.map((s, i) => {
              const h = hex(s)
              const light = 0.2126 * s.r + 0.7152 * s.g + 0.0722 * s.b > 150
              return (
                <li key={i}>
                  <button
                    type="button"
                    onClick={() => copy(h, h)}
                    className="group w-full overflow-hidden rounded-[20px] border border-ink-line text-left transition-transform active:scale-[0.97]"
                    aria-label={`Copy ${h}`}
                  >
                    <span className="flex h-16 items-start justify-end p-2" style={{ background: h, color: light ? '#1f1b16' : '#fffaf3' }}>
                      {copied === h ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4 opacity-0 transition-opacity group-hover:opacity-80" aria-hidden="true" />}
                    </span>
                    <span className="flex items-baseline justify-between gap-2 bg-ink-raised px-3 py-2">
                      <span className="font-mono text-sm font-semibold text-bone">{copied === h ? 'Copied' : h}</span>
                      <span className="text-xs text-bone-dim">{Math.round(s.share * 100)}%</span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
          <div className="mt-5 flex flex-wrap gap-2 border-t border-ink-line pt-4">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => download(new Blob([exports.gpl()], { type: 'text/plain' }), `${name}.gpl`)}>
              <Download className="h-4 w-4" aria-hidden="true" /> GIMP / Aseprite (.gpl)
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => download(new Blob([exports.hex()], { type: 'text/plain' }), `${name}.hex`)}>
              <Download className="h-4 w-4" aria-hidden="true" /> Lospec (.hex)
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={png}>
              <Download className="h-4 w-4" aria-hidden="true" /> Swatches (.png)
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => copy(exports.css(), 'css')}>
              {copied === 'css' ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
              {copied === 'css' ? 'CSS copied' : 'Copy as CSS'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
