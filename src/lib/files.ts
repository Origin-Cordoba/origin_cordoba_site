import type { ImageFormat } from '../data/tools'

export const MIME: Record<ImageFormat, string> = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' }
export const EXT: Record<ImageFormat, string> = { png: 'png', jpeg: 'jpg', webp: 'webp' }
export const LABEL: Record<ImageFormat, string> = { png: 'PNG', jpeg: 'JPG', webp: 'WebP' }

/** Names for formats a browser can open but not save, for labels only. */
const SOURCE_LABEL: Record<string, string> = { svg: 'SVG', avif: 'AVIF', gif: 'GIF', bmp: 'BMP', ico: 'ICO', psd: 'PSD' }
export const sourceLabel = (f: string) => LABEL[f as ImageFormat] ?? SOURCE_LABEL[f] ?? f.toUpperCase()

export const isSvg = (file: { type: string; name: string }) => file.type === 'image/svg+xml' || /\.svgz?$/i.test(file.name)
export const isPsd = (file: { type: string; name: string }) => /photoshop|psd/i.test(file.type) || /\.psd$/i.test(file.name)

/** Open a Photoshop file as the flattened picture Photoshop saved inside it (what you see with
    every visible layer merged). The reader is loaded only when a PSD is opened. */
export async function loadPsd(file: Blob): Promise<ImageBitmap> {
  const { readPsd } = await import('ag-psd')
  const psd = readPsd(await file.arrayBuffer(), { skipLayerImageData: true, skipThumbnail: true, useImageData: false })
  if (!psd.canvas) throw new Error('This PSD has no merged picture saved in it. In Photoshop, turn on "Maximize compatibility" when saving.')
  return createImageBitmap(psd.canvas as HTMLCanvasElement)
}

/** Short name of any image file's format (PNG, SVG, AVIF ...), or null. */
export function typeLabel(file: { type: string; name: string }): string | null {
  const f = formatOf(file)
  if (f) return LABEL[f]
  if (isSvg(file)) return 'SVG'
  const t = file.type.toLowerCase().replace('image/', '').replace('x-ms-bmp', 'bmp').replace('vnd.microsoft.icon', 'ico').replace('x-icon', 'ico')
  const ext = file.name.split('.').pop()?.toLowerCase() ?? ''
  return SOURCE_LABEL[t] ?? SOURCE_LABEL[ext] ?? null
}

/** The size an SVG asks to be drawn at: its width and height, else its viewBox, else 512. */
export function svgSize(text: string): [number, number] {
  const tag = text.match(/<svg\b[^>]*>/i)?.[0] ?? ''
  const attr = (n: string) => tag.match(new RegExp(`\\s${n}\\s*=\\s*["']([^"']+)["']`, 'i'))?.[1]
  const px = (v?: string) => {
    if (!v || /%/.test(v)) return 0
    const m = v.match(/^\s*([\d.]+)\s*(px|pt|in|cm|mm|em)?\s*$/i)
    if (!m) return 0
    const k = { pt: 4 / 3, in: 96, cm: 96 / 2.54, mm: 96 / 25.4, em: 16 }[m[2]?.toLowerCase() as 'pt'] ?? 1
    return parseFloat(m[1]) * k
  }
  const vb = attr('viewBox')?.trim().split(/[\s,]+/).map(Number)
  let w = px(attr('width'))
  let h = px(attr('height'))
  const vw = vb && vb.length === 4 && vb[2] > 0 ? vb[2] : 0
  const vh = vb && vb.length === 4 && vb[3] > 0 ? vb[3] : 0
  if (!w && !h && vw && vh) [w, h] = [vw, vh]
  else if (w && !h) h = vw && vh ? (w * vh) / vw : w
  else if (h && !w) w = vw && vh ? (h * vw) / vh : h
  if (!w || !h) [w, h] = [512, 512]
  return [w, h]
}

/** Draw an SVG at a chosen size.  The drawing is rescaled as vector art, so it stays sharp
    at any size, unlike enlarging a picture. */
export async function loadSvg(file: Blob, scale: number): Promise<ImageBitmap> {
  const text = await file.text()
  const [w0, h0] = svgSize(text)
  const W = Math.max(1, Math.round(w0 * scale))
  const H = Math.max(1, Math.round(h0 * scale))
  if (W * H > 100_000_000) throw new Error('That size is too large for the browser to handle.')
  // give the drawing an exact size (and a viewBox, so its contents scale with it)
  const fixed = text.replace(/<svg\b[^>]*>/i, (tag) => {
    let t = tag.replace(/\s(width|height)\s*=\s*("[^"]*"|'[^']*')/gi, '')
    if (!/\sviewBox\s*=/i.test(t)) t = t.replace(/<svg/i, `<svg viewBox="0 0 ${w0} ${h0}"`)
    return t.replace(/<svg/i, `<svg width="${W}" height="${H}"`)
  })
  const url = URL.createObjectURL(new Blob([fixed], { type: 'image/svg+xml' }))
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const c = canvas(W, H)
    c.getContext('2d')!.drawImage(img, 0, 0, W, H)
    return await createImageBitmap(c)
  } finally {
    URL.revokeObjectURL(url)
  }
}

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
  return Array.from(list ?? []).filter((f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|avif|svgz?|ico|psd)$/i.test(f.name))
}
