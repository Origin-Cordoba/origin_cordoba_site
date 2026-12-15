/* The AI background remover, from the page's side: downloading the model once (with
   progress), checking whether it is already there, and asking the worker for a mask. */
import { aiMask } from './engine'

export type Model = 'general' | 'cartoon'
type Config = { ort: string; models: Record<Model, { url: string; size: number }> }

const CACHE = 'ssm-ai-models'
const SIZE = 1024

let config: Promise<Config> | null = null
/** The model addresses live in the Sprite Sheet Maker's settings, so both tools stay in step. */
export function getConfig() {
  config ??= fetch('/ssm-app/config.json').then((r) => {
    if (!r.ok) throw new Error('The AI settings could not be loaded.')
    return r.json() as Promise<Config>
  })
  return config
}

export async function modelSize(model: Model) {
  return (await getConfig()).models[model].size
}

export async function isDownloaded(model: Model) {
  if (!('caches' in window)) return false
  const { models } = await getConfig()
  return !!(await (await caches.open(CACHE)).match(models[model].url))
}

/** Download a model into the browser's cache, reporting progress from 0 to 1. */
export async function download(model: Model, onProgress: (p: number) => void, signal?: AbortSignal) {
  const { models } = await getConfig()
  const m = models[model]
  const res = await fetch(m.url, { signal })
  if (!res.ok || !res.body) throw new Error('The AI model could not be downloaded. Check your connection and try again.')
  const total = Number(res.headers.get('content-length')) || m.size
  const reader = res.body.getReader()
  const parts: Uint8Array[] = []
  let got = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    parts.push(value)
    got += value.length
    onProgress(Math.min(1, got / total))
  }
  const blob = new Blob(parts as BlobPart[], { type: 'application/octet-stream' })
  await (await caches.open(CACHE)).put(m.url, new Response(blob, { headers: { 'Content-Length': String(blob.size) } }))
}

let worker: Worker | null = null
let next = 0
const waiting = new Map<number, { ok: (raw: Float32Array) => void; fail: (e: Error) => void }>()

function getWorker() {
  if (worker) return worker
  worker = new Worker(new URL('./ai.worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = (e: MessageEvent<{ id: number; raw?: Float32Array; error?: string }>) => {
    const w = waiting.get(e.data.id)
    if (!w) return
    waiting.delete(e.data.id)
    if (e.data.raw) w.ok(e.data.raw)
    else w.fail(new Error(e.data.error || 'The AI cut-out failed.'))
  }
  return worker
}

/** A see-through mask for the image (one byte per pixel, 255 = keep) from the AI model. */
export async function aiCutout(src: ImageData, model: Model): Promise<Uint8Array> {
  const { ort, models } = await getConfig()
  // the model looks at a 1024 px square: stretch the image to fit, as it was trained
  const c = document.createElement('canvas')
  c.width = SIZE
  c.height = SIZE
  const tmp = document.createElement('canvas')
  tmp.width = src.width
  tmp.height = src.height
  tmp.getContext('2d')!.putImageData(src, 0, 0)
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, SIZE, SIZE)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(tmp, 0, 0, SIZE, SIZE)
  const px = ctx.getImageData(0, 0, SIZE, SIZE).data
  const rgb = new Uint8Array(SIZE * SIZE * 3)
  for (let i = 0, j = 0; i < px.length; i += 4, j += 3) { rgb[j] = px[i]; rgb[j + 1] = px[i + 1]; rgb[j + 2] = px[i + 2] }
  const id = ++next
  const raw = await new Promise<Float32Array>((ok, fail) => {
    waiting.set(id, { ok, fail })
    getWorker().postMessage({ id, ortUrl: new URL(ort, location.href).href, modelUrl: new URL(models[model].url, location.href).href, rgb }, [rgb.buffer])
  })
  const mask = aiMask(raw, SIZE, src.width, src.height)
  // keep anything the image itself had already made see-through
  for (let p = 0; p < mask.length; p++) if (src.data[p * 4 + 3] < 128) mask[p] = 0
  return mask
}
