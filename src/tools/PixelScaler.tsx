import { useEffect, useMemo, useState } from 'react'
import { Download } from 'lucide-react'
import { baseName, bytes, canvas, download, encode, loadImage } from '../lib/files'
import { DropZone, ErrorNote, OpenAnother, Segmented, Spinner } from './shared'

const SCALES = [2, 3, 4, 5, 6, 8, 10]
const MAX_PIXELS = 100_000_000 // keep within what browsers can draw

export default function PixelScaler() {
  const [file, setFile] = useState<File | null>(null)
  const [img, setImg] = useState<ImageBitmap | null>(null)
  const [scale, setScale] = useState(4)
  const [out, setOut] = useState<{ blob: Blob; url: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const open = async (files: File[]) => {
    setError('')
    try {
      const bmp = await loadImage(files[0])
      img?.close()
      setFile(files[0])
      setImg(bmp)
      // pick the biggest scale that keeps the result at a sensible size
      const fit = [...SCALES].reverse().find((s) => bmp.width * s <= 2048 && bmp.height * s <= 2048) ?? 2
      setScale(fit)
    } catch {
      setError('That file could not be opened as an image.')
    }
  }

  const original = useMemo(() => (file ? URL.createObjectURL(file) : ''), [file])
  useEffect(() => () => { if (original) URL.revokeObjectURL(original) }, [original])
  useEffect(() => () => { if (out) URL.revokeObjectURL(out.url) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const tooBig = useMemo(() => (img ? img.width * scale * img.height * scale > MAX_PIXELS : false), [img, scale])

  useEffect(() => {
    if (!img || tooBig) return
    let cancelled = false
    setBusy(true)
    const c = canvas(img.width * scale, img.height * scale)
    const ctx = c.getContext('2d')!
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(img, 0, 0, c.width, c.height)
    encode(c, 'png')
      .then((blob) => {
        if (cancelled) return
        setOut((old) => {
          if (old) URL.revokeObjectURL(old.url)
          return { blob, url: URL.createObjectURL(blob) }
        })
      })
      .catch(() => !cancelled && setError('The scaled image could not be made. Try a smaller scale.'))
      .finally(() => !cancelled && setBusy(false))
    return () => {
      cancelled = true
    }
  }, [img, scale, tooBig])

  if (!img || !file) {
    return (
      <div className="space-y-4">
        <DropZone onFiles={open} multiple={false} title="Drop pixel art here" note="PNG, GIF (first frame) or WebP. Small sprites work best." />
        <ErrorNote>{error}</ErrorNote>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-end gap-x-6 gap-y-4 p-5">
        <div>
          <span className="label">Scale</span>
          <Segmented label="Scale" value={scale} onChange={setScale} options={SCALES.map((s) => ({ value: s, label: `${s}×` }))} />
        </div>
        <p className="text-sm text-bone-dim">
          {img.width} × {img.height} px becomes <strong className="text-bone">{img.width * scale} × {img.height * scale} px</strong>
          {out && !busy && <> ({bytes(out.blob.size)})</>}
        </p>
        <div className="ml-auto flex flex-wrap gap-2">
          <OpenAnother onFiles={open} label="Open another image" />
          <button
            type="button"
            className="btn btn-primary"
            disabled={!out || busy || tooBig}
            onClick={() => out && download(out.blob, `${baseName(file.name)}@${scale}x.png`)}
          >
            {busy ? <Spinner /> : <Download className="h-4 w-4" aria-hidden="true" />}
            Download PNG
          </button>
        </div>
      </div>
      {tooBig && <ErrorNote>That is too large for a browser to make. Choose a smaller scale.</ErrorNote>}
      <ErrorNote>{error}</ErrorNote>

      <div className="grid gap-4 md:grid-cols-[auto_1fr]">
        <figure className="card p-4">
          <figcaption className="label">Original</figcaption>
          <div className="checker flex min-h-32 items-center justify-center rounded-[20px] p-3">
            <img src={original} alt="Original" className="max-w-[12rem] [image-rendering:pixelated]" />
          </div>
        </figure>
        <figure className="card p-4">
          <figcaption className="label">Scaled {scale}×</figcaption>
          <div className="checker flex min-h-64 items-center justify-center overflow-auto rounded-[20px] p-3">
            {out ? (
              <img src={out.url} alt={`Scaled ${scale} times`} className="max-h-[32rem] max-w-full [image-rendering:pixelated]" />
            ) : (
              <Spinner className="h-6 w-6 text-bone-dim" />
            )}
          </div>
        </figure>
      </div>
    </div>
  )
}
