/* Runs the AI cut-out model off the main thread, so the page stays responsive.
   The same model files and browser cache as the Sprite Sheet Maker, so a model downloaded
   in either tool is ready in both. Uses WebGPU when the browser has it, otherwise WebAssembly. */
/// <reference lib="webworker" />

type OrtModule = {
  env: { wasm: { wasmPaths: string; numThreads: number } }
  InferenceSession: { create(bytes: Uint8Array, o: { executionProviders: string[] }): Promise<Session> }
  Tensor: new (type: string, data: Float32Array, dims: number[]) => unknown
}
type Session = { inputNames: string[]; outputNames: string[]; run(feeds: Record<string, unknown>): Promise<Record<string, { data: Float32Array; dispose?: () => void }>> }

export const CACHE = 'ssm-ai-models'
export const SIZE = 1024

let ort: OrtModule | null = null
const sessions: Record<string, Session> = {}

async function session(ortUrl: string, modelUrl: string) {
  if (!ort) {
    ort = (await import(/* @vite-ignore */ ortUrl + 'ort.webgpu.min.mjs')) as OrtModule
    ort.env.wasm.wasmPaths = ortUrl
    ort.env.wasm.numThreads = 1
  }
  if (sessions[modelUrl]) return sessions[modelUrl]
  const hit = await (await caches.open(CACHE)).match(modelUrl)
  if (!hit) throw new Error('The AI model is not downloaded yet.')
  const bytes = new Uint8Array(await hit.arrayBuffer())
  const gpu = 'gpu' in self.navigator
  try {
    sessions[modelUrl] = await ort.InferenceSession.create(bytes, { executionProviders: gpu ? ['webgpu', 'wasm'] : ['wasm'] })
  } catch {
    sessions[modelUrl] = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] })
  }
  return sessions[modelUrl]
}

self.onmessage = async (e: MessageEvent<{ id: number; ortUrl: string; modelUrl: string; rgb: Uint8Array }>) => {
  const { id, ortUrl, modelUrl, rgb } = e.data
  try {
    const s = await session(ortUrl, modelUrl)
    const plane = SIZE * SIZE
    const x = new Float32Array(3 * plane)
    for (let i = 0; i < plane; i++) {
      // the model was trained on colours scaled to 0..1 minus 0.5
      x[i] = rgb[3 * i] / 255 - 0.5
      x[plane + i] = rgb[3 * i + 1] / 255 - 0.5
      x[2 * plane + i] = rgb[3 * i + 2] / 255 - 0.5
    }
    const out = await s.run({ [s.inputNames[0]]: new ort!.Tensor('float32', x, [1, 3, SIZE, SIZE]) })
    const y = out[s.outputNames[0]]
    const raw = Float32Array.from(y.data.subarray(0, plane))
    Object.values(out).forEach((t) => t.dispose?.())
    ;(self as unknown as Worker).postMessage({ id, raw }, [raw.buffer])
  } catch (err) {
    ;(self as unknown as Worker).postMessage({ id, error: String((err as Error)?.message ?? err) })
  }
}
