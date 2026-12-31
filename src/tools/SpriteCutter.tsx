import { useEffect, useMemo, useRef, useState } from 'react'
import { FileArchive, Film, Minus, Pause, Play, Plus } from 'lucide-react'
import { baseName, canvas, download, encode, loadImage } from '../lib/files'
import { makeZip } from '../lib/zip'
import { DropZone, ErrorNote, OpenAnother, Segmented, Spinner } from './shared'

/** Runs of non-empty columns (or rows) separated by fully transparent ones. */
function segments(occupied: boolean[]) {
  let n = 0
  for (let i = 0; i < occupied.length; i++) if (occupied[i] && (i === 0 || !occupied[i - 1])) n++
  return n
}

/** A first guess at the grid. Frames separated by transparent gaps are counted
    directly; otherwise square cells in one row or column, common cell sizes, or 4 by 4. */
function guessGrid(bmp: ImageBitmap): [number, number] {
  const w = bmp.width
  const h = bmp.height
  if (w * h <= 16_000_000) {
    const c = canvas(w, h)
    const ctx = c.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(bmp, 0, 0)
    const d = ctx.getImageData(0, 0, w, h).data
    const cols = new Array<boolean>(w).fill(false)
    const rows = new Array<boolean>(h).fill(false)
    let transparent = false
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (d[(y * w + x) * 4 + 3] > 8) {
          cols[x] = true
          rows[y] = true
        } else transparent = true
      }
    }
    if (transparent) {
      const nc = segments(cols)
      const nr = segments(rows)
      const okC = nc >= 1 && w % nc === 0
      const okR = nr >= 1 && h % nr === 0
      if (okC && okR && nc * nr > 1) return [nc, nr]
    }
  }
  if (w > h && w % h === 0) return [w / h, 1]
  if (h > w && h % w === 0) return [1, h / w]
  for (const cell of [256, 128, 96, 64, 48, 32, 16]) {
    if (w % cell === 0 && h % cell === 0 && w / cell <= 32 && h / cell <= 32 && (w > cell || h > cell)) return [w / cell, h / cell]
  }
  return [4, 4]
}

function Stepper({ label, value, onChange, min = 1, max = 64 }: { label: string; value: number; onChange: (n: number) => void; min?: number; max?: number }) {
  const id = label.toLowerCase().replace(/\s+/g, '-')
  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      <div className="flex items-center gap-1">
        <button type="button" className="icon-btn" onClick={() => onChange(Math.max(min, value - 1))} aria-label={`Fewer ${label.toLowerCase()}`}>
          <Minus className="h-4 w-4" aria-hidden="true" />
        </button>
        <input
          id={id}
          inputMode="numeric"
          className="field w-16 text-center"
          value={value}
          onChange={(e) => {
            const n = parseInt(e.target.value.replace(/\D/g, ''), 10)
            if (n >= min && n <= max) onChange(n)
          }}
        />
        <button type="button" className="icon-btn" onClick={() => onChange(Math.min(max, value + 1))} aria-label={`More ${label.toLowerCase()}`}>
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}

/** GIF enlargement: small pixel art is hard to see at true size, so it starts bigger. */
const autoScale = (w: number, h: number) => (Math.max(w, h) <= 48 ? 4 : Math.max(w, h) <= 128 ? 2 : 1)

/** `gif`: the page is about making a GIF, so that download comes first. */
export default function SpriteCutter({ gif = false }: { gif?: boolean }) {
  const [file, setFile] = useState<File | null>(null)
  const [img, setImg] = useState<ImageBitmap | null>(null)
  const [url, setUrl] = useState('')
  const [cols, setCols] = useState(4)
  const [rows, setRows] = useState(4)
  const [skipEmpty, setSkipEmpty] = useState(true)
  const [fps, setFps] = useState(10)
  const [playing, setPlaying] = useState(true)
  const [frame, setFrame] = useState(0)
  const [error, setError] = useState('')
  const [zipping, setZipping] = useState(false)
  const [gifScale, setGifScale] = useState(0) // 0: chosen from the frame size
  const [gifMaking, setGifMaking] = useState(false)
  const player = useRef<HTMLCanvasElement>(null)

  const open = async (files: File[]) => {
    const f = files[0]
    setError('')
    try {
      const bmp = await loadImage(f)
      img?.close()
      if (url) URL.revokeObjectURL(url)
      const [c, r] = guessGrid(bmp)
      setFile(f)
      setImg(bmp)
      setUrl(URL.createObjectURL(f))
      setCols(c)
      setRows(r)
      setFrame(0)
      setPlaying(true)
    } catch {
      setError('That file could not be opened as an image.')
    }
  }
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])

  const cellW = img ? img.width / cols : 0
  const cellH = img ? img.height / rows : 0
  const even = img ? Number.isInteger(cellW) && Number.isInteger(cellH) : true

  // cut the cells; note which ones are completely transparent
  const frames = useMemo(() => {
    if (!img) return []
    const w = Math.floor(cellW)
    const h = Math.floor(cellH)
    if (w < 1 || h < 1) return []
    const out: { c: HTMLCanvasElement; empty: boolean; index: number }[] = []
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        const c = canvas(w, h)
        const ctx = c.getContext('2d', { willReadFrequently: true })!
        ctx.drawImage(img, Math.round(col * cellW), Math.round(r * cellH), w, h, 0, 0, w, h)
        const data = ctx.getImageData(0, 0, w, h).data
        let empty = true
        for (let i = 3; i < data.length; i += 4) {
          if (data[i] > 0) {
            empty = false
            break
          }
        }
        out.push({ c, empty, index: r * cols + col })
      }
    }
    return out
  }, [img, cols, rows, cellW, cellH])

  const kept = skipEmpty ? frames.filter((f) => !f.empty) : frames
  const current = kept.length ? kept[frame % kept.length] : null

  useEffect(() => {
    if (!playing || kept.length < 2) return
    const t = window.setInterval(() => setFrame((f) => (f + 1) % kept.length), 1000 / fps)
    return () => window.clearInterval(t)
  }, [playing, fps, kept.length])

  // draw the current frame, scaled up with crisp pixels
  useEffect(() => {
    const p = player.current
    if (!p || !current) return
    const scale = Math.max(1, Math.floor(Math.min(256 / current.c.width, 256 / current.c.height)))
    p.width = current.c.width * scale
    p.height = current.c.height * scale
    const ctx = p.getContext('2d')!
    ctx.imageSmoothingEnabled = scale === 1
    ctx.clearRect(0, 0, p.width, p.height)
    ctx.drawImage(current.c, 0, 0, p.width, p.height)
  }, [current])

  const zipAll = async () => {
    if (!file) return
    setZipping(true)
    try {
      const pad = String(kept.length).length < 2 ? 2 : String(kept.length).length
      const name = baseName(file.name)
      const entries = await Promise.all(
        kept.map(async (f, i) => ({ name: `${name}_${String(i + 1).padStart(pad, '0')}.png`, data: await encode(f.c, 'png') })),
      )
      download(await makeZip(entries), `${name}_frames.zip`)
    } catch {
      setError('The frames could not be saved. Try a smaller grid.')
    } finally {
      setZipping(false)
    }
  }

  const scaleNow = gifScale || (kept[0] ? autoScale(kept[0].c.width, kept[0].c.height) : 1)
  const makeGif = async () => {
    if (!file || !kept.length) return
    setGifMaking(true)
    setError('')
    try {
      if (kept[0].c.width * scaleNow * kept[0].c.height * scaleNow * kept.length > 400_000_000) throw new Error('big')
      const { encodeGif } = await import('./pixelart/anim')
      const frames = kept.map((f) => {
        const d = f.c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, f.c.width, f.c.height)
        return { width: d.width, height: d.height, data: d.data, palette: [] }
      })
      await new Promise((r) => setTimeout(r))
      const blob = encodeGif(frames, frames.map(() => Math.round(1000 / fps)), scaleNow)
      download(blob, `${baseName(file.name)}.gif`)
    } catch {
      setError('The GIF could not be made. Try fewer frames or a smaller size.')
    } finally {
      setGifMaking(false)
    }
  }

  if (!img) {
    return (
      <div className="space-y-4">
        <DropZone onFiles={open} multiple={false} title="Drop a sprite sheet here" note="PNG works best. Transparent backgrounds are kept." />
        <ErrorNote>{error}</ErrorNote>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-end gap-x-6 gap-y-4 p-5">
        <Stepper label="Columns" value={cols} onChange={(n) => { setCols(n); setFrame(0) }} />
        <Stepper label="Rows" value={rows} onChange={(n) => { setRows(n); setFrame(0) }} />
        <label className="flex min-h-[2.75rem] items-center gap-2 text-sm text-bone">
          <input type="checkbox" checked={skipEmpty} onChange={(e) => { setSkipEmpty(e.target.checked); setFrame(0) }} className="h-4 w-4 accent-[var(--color-rust-glow)]" />
          Skip empty frames
        </label>
        <div className="ml-auto flex flex-wrap gap-2">
          <OpenAnother onFiles={open} label="Open another sprite sheet" />
          <button type="button" className={`btn ${gif ? 'btn-ghost' : 'btn-primary'}`} onClick={zipAll} disabled={!kept.length || zipping}>
            {zipping ? <Spinner /> : <FileArchive className="h-4 w-4" aria-hidden="true" />}
            Download {kept.length} frames (.zip)
          </button>
          <button type="button" className={`btn ${gif ? 'btn-primary' : 'btn-ghost'}`} onClick={makeGif} disabled={kept.length < 1 || gifMaking}>
            {gifMaking ? <Spinner /> : <Film className="h-4 w-4" aria-hidden="true" />}
            Download GIF
          </button>
        </div>
      </div>
      <p className="hint px-1" aria-live="polite">
        {img.width} × {img.height} px sheet, cells of {Number.isInteger(cellW) ? cellW : cellW.toFixed(1)} × {Number.isInteger(cellH) ? cellH : cellH.toFixed(1)} px.{' '}
        {!even && <span className="text-rust-glow">The sheet does not divide evenly by this grid; check the columns and rows.</span>}
        {skipEmpty && frames.length !== kept.length && ` ${frames.length - kept.length} empty ${frames.length - kept.length === 1 ? 'cell is' : 'cells are'} left out.`}
      </p>

      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        {/* the sheet with the cutting grid drawn over it */}
        <div className="card checker overflow-auto p-3">
          <div className="relative mx-auto w-fit">
            <img src={url} alt="Your sprite sheet" className="block max-h-[28rem] max-w-full [image-rendering:pixelated]" style={{ width: img.width < 300 ? img.width * 2 : undefined }} />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                backgroundImage: 'linear-gradient(to right, rgb(208 116 63 / 0.9) 1px, transparent 1px), linear-gradient(to bottom, rgb(208 116 63 / 0.9) 1px, transparent 1px)',
                backgroundSize: `${100 / cols}% ${100 / rows}%`,
                boxShadow: 'inset -1px -1px 0 rgb(208 116 63 / 0.9)',
              }}
            />
            {current && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute border-2 border-teal-bright bg-teal-bright/15"
                style={{
                  left: `${((current.index % cols) / cols) * 100}%`,
                  top: `${(Math.floor(current.index / cols) / rows) * 100}%`,
                  width: `${100 / cols}%`,
                  height: `${100 / rows}%`,
                }}
              />
            )}
          </div>
        </div>

        {/* animation preview */}
        <div className="card flex flex-col p-4">
          <p className="label">Preview</p>
          <div className="checker flex aspect-square items-center justify-center overflow-hidden rounded-[20px]">
            {current ? <canvas ref={player} className="max-h-full max-w-full" aria-label={`Frame ${(frame % kept.length) + 1} of ${kept.length}`} role="img" /> : <p className="hint p-4 text-center">Every cell is empty with this grid.</p>}
          </div>
          <div className="mt-3 flex items-center gap-3">
            <button type="button" className="icon-btn" onClick={() => setPlaying((p) => !p)} aria-label={playing ? 'Pause' : 'Play'}>
              {playing ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
            </button>
            <div className="flex-1">
              <label className="hint" htmlFor="fps">{fps} frames per second</label>
              <input id="fps" type="range" min={1} max={30} value={fps} onChange={(e) => setFps(Number(e.target.value))} className="range" />
            </div>
          </div>
          <p className="hint mt-2">Frame {kept.length ? (frame % kept.length) + 1 : 0} of {kept.length}</p>
          <div className="mt-3">
            <span className="label">GIF size</span>
            <Segmented
              label="GIF size"
              value={scaleNow}
              onChange={(v) => setGifScale(v)}
              options={[1, 2, 4, 8].map((n) => ({ value: n, label: `${n}×` }))}
            />
            {kept[0] && <p className="hint mt-1.5">{kept[0].c.width * scaleNow} × {kept[0].c.height * scaleNow} px, plays at the speed above. Pixels stay sharp.</p>}
          </div>
        </div>
      </div>
      <ErrorNote>{error}</ErrorNote>
    </div>
  )
}
