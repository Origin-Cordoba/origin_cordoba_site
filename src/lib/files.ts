import type { ImageFormat } from '../data/tools'

export const MIME: Record<ImageFormat, string> = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' }
export const EXT: Record<ImageFormat, string> = { png: 'png', jpeg: 'jpg', webp: 'webp' }
export const LABEL: Record<ImageFormat, string> = { png: 'PNG', jpeg: 'JPG', webp: 'WebP' }

export function formatOf(file: { type: string; name: string }): ImageFormat | null {
  const t = file.type.toLowerCase()
  if (t === 'image/png') return 'png'
  if (t === 'image/jpeg' || t === 'image/jpg') return 'jpeg'
  if (t === 'image/webp') return 'webp'
  const ext = file.name.split('.').pop()?.toLowerCase()
  if (ext === 'png') return 'png'
  if (ext === 'jpg' || ext === 'jpeg') return 'jpeg'
  if (ext === 'webp') return 'webp'
  return null
}

export function bytes(n: number) {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

export const baseName = (name: string) => name.replace(/\.[^.]+$/, '') || 'image'

/** Save a blob as a file. */
export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

/** Decode an image file, honouring photo orientation. */
export async function loadImage(file: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    // older Safari: decode through an <img>
    const url = URL.createObjectURL(file)
    try {
      const img = new Image()
      img.src = url
      await img.decode()
      return await createImageBitmap(img)
    } finally {
      URL.revokeObjectURL(url)
    }
  }
}

export function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w))
  c.height = Math.max(1, Math.round(h))
  return c
}

/** Encode a canvas. Throws if the browser cannot write that format. */
export function encode(c: HTMLCanvasElement, fmt: ImageFormat, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    c.toBlob(
      (b) => {
        if (!b) reject(new Error('The image could not be saved.'))
        else if (b.type !== MIME[fmt]) reject(new Error(`This browser cannot save ${LABEL[fmt]} files. Try another format or browser.`))
        else resolve(b)
      },
      MIME[fmt],
      quality,
    ),
  )
}

/** Draw an image scaled with good quality. Large reductions go in halving steps,
    which keeps fine detail cleaner than one big step. */
export function drawScaled(src: CanvasImageSource & { width: number; height: number }, w: number, h: number, smooth = true) {
  let cur: CanvasImageSource = src
  let cw = src.width
  let ch = src.height
  if (smooth) {
    while (cw / 2 >= w && ch / 2 >= h) {
      const step = canvas(cw / 2, ch / 2)
      const sctx = step.getContext('2d')!
      sctx.imageSmoothingQuality = 'high'
      sctx.drawImage(cur, 0, 0, step.width, step.height)
      cur = step
      cw = step.width
      ch = step.height
    }
  }
  const out = canvas(w, h)
  const ctx = out.getContext('2d')!
  ctx.imageSmoothingEnabled = smooth
  if (smooth) ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(cur, 0, 0, out.width, out.height)
  return out
}

/** Accept files from an input, a drop or a paste, keeping only images. */
export function imagesFrom(list: FileList | File[] | null | undefined) {
  return Array.from(list ?? []).filter((f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(f.name))
}
