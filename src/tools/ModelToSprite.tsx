import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import type { AnimationClip } from 'three'
import { Box, Download, Maximize, Pause, Play, RotateCw, Upload, Video } from 'lucide-react'
import { download } from '../lib/files'
import { useUi } from '../components/ui-context'
import { ErrorNote, Segmented, Spinner } from './shared'
import { NO_GRADE } from './model/lines'
import { DIR_NAMES, Stage, type Grade, type Lighting, type LoadedModel, type Outline, type Projection, type Recording, type Shading } from './model/stage'
import * as ex from './model/exports'
import { DEFAULT_STYLE, PALETTES, type PixelStyle } from './pixelart/engine'

const VIEWS: { label: string; e: number; a: number }[] = [
  { label: 'Front', e: 0, a: 0 },
  { label: 'Back', e: 0, a: 180 },
  { label: 'Left side', e: 0, a: 90 },
  { label: 'Right side', e: 0, a: -90 },
  { label: 'Top (looking down)', e: 90, a: 0 },
  { label: 'Bottom (looking up)', e: -90, a: 0 },
  { label: 'Front three-quarter, left', e: 15, a: 40 },
  { label: 'Front three-quarter, right', e: 15, a: -40 },
  { label: 'Back three-quarter, left', e: 15, a: 140 },
  { label: 'Back three-quarter, right', e: 15, a: -140 },
  { label: 'Top-down (RPG)', e: 40, a: 0 },
  { label: 'Isometric, left', e: 30, a: 45 },
  { label: 'Isometric, right', e: 30, a: -45 },
  { label: 'Low angle (heroic)', e: -15, a: 20 },
]
/** Colours a light preset starts from; presets only list what they change. */
const LIGHT_BASE = { color: '#ffffff', fillColor: '#ffffff', rim: 0, rimColor: '#ffffff' }
const LIGHTS: { label: string; turn: number; height: number; extra?: Partial<Lighting> }[] = [
  { label: 'Three-quarter (soft)', turn: 35, height: 40 },
  { label: 'Three-quarter with rim', turn: 35, height: 40, extra: { rim: 2.5 } },
  { label: 'Front', turn: 0, height: 10 },
  { label: 'Left', turn: 90, height: 15 },
  { label: 'Right', turn: -90, height: 15 },
  { label: 'Top', turn: 0, height: 85 },
  { label: 'Bottom (spooky)', turn: 0, height: -60 },
  { label: 'Back (silhouette)', turn: 165, height: 30, extra: { rim: 3 } },
  { label: 'Sunset (warm)', turn: 70, height: 8, extra: { color: '#ffb36b', fillColor: '#8c90c8', rim: 1.5, rimColor: '#ff8a4c' } },
  { label: 'Moonlight (cool)', turn: 40, height: 55, extra: { color: '#b4c8ff', fillColor: '#4a5a8c', rim: 1.5, rimColor: '#9fd0ff' } },
  { label: 'Fire (warm, from below)', turn: 20, height: -25, extra: { color: '#ff9a3c', fillColor: '#5a3a3a' } },
]
const SIZES = [32, 48, 64, 96, 128, 192, 256, 384, 512, 768, 1024, 1536, 2048, 3072, 4096]
const FRAMES = [4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128]
/** About as many pixels as a browser can record in one go (64 frames at 4K). */
const BUDGET = 1_100_000_000
const GROUNDS = [
  { key: 'checker', label: 'Clear' },
  { key: 'grass', label: 'Grass' },
  { key: 'stone', label: 'Stone' },
  { key: 'night', label: 'Night' },
] as const
type Ground = (typeof GROUNDS)[number]['key']
const groundStyle: Record<Ground, React.CSSProperties> = {
  checker: {},
  grass: { background: 'repeating-linear-gradient(45deg,#6aa84f 0 6px,#5e9a45 6px 12px)' },
  stone: { background: 'repeating-conic-gradient(#8d8a84 0 25%,#7d7a74 0 50%) 0 0/24px 24px' },
  night: { background: '#1b2133' },
}
/** The direction buttons, laid out like a compass, north at the top. */
const COMPASS = ['nw', 'n', 'ne', 'w', '', 'e', 'sw', 's', 'se']
const DIR_LABEL: Record<string, string> = { '': 'Front', s: 'South', se: 'South-east', e: 'East', ne: 'North-east', n: 'North', nw: 'North-west', w: 'West', sw: 'South-west' }

/** The 3D Model to Sprite Sheet tool: load a model, frame it, record a loop. */
export default function ModelToSprite() {
  const host = useRef<HTMLDivElement>(null)
  const stage = useRef<Stage | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const inputId = useId()
  const { notify } = useUi()

  const [model, setModel] = useState<LoadedModel | null>(null)
  const [clipIndex, setClipIndex] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [over, setOver] = useState(false)
  const [webgl, setWebgl] = useState(true)

  const [playing, setPlaying] = useState(true)
  const [speed, setSpeed] = useState(1)
  const [inPlace, setInPlace] = useState(true)
  const [directions, setDirections] = useState<1 | 4 | 8>(1)
  const [projection, setProjection] = useState<Projection>('flat')
  const [shading, setShading] = useState<Shading>('original')
  const [lighting, setLighting] = useState<Lighting>({ turn: 35, height: 40, strength: 2.2, ambient: 1.4, ...LIGHT_BASE })
  const [grade, setGrade] = useState<Grade>({ ...NO_GRADE })
  const [lightPreset, setLightPreset] = useState(0)
  const [view, setView] = useState('')
  const [previewDir, setPreviewDir] = useState(0)
  const [frames, setFrames] = useState(12)
  const [size, setSize] = useState(128)
  const [pixel, setPixel] = useState(false)
  const [look, setLook] = useState<PixelStyle>(DEFAULT_STYLE)
  const [outline, setOutline] = useState<Outline>({ on: false, width: 2, color: '#1a1410', inner: true, creases: false })
  const [normals, setNormals] = useState(false)
  const [walksAway, setWalksAway] = useState(false)

  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null)
  const [rec, setRec] = useState<Recording | null>(null)

  // the 3D view lives as long as the tool is on screen
  useEffect(() => {
    const el = host.current
    if (!el) return
    try {
      const s = new Stage(el)
      stage.current = s
      s.onTurned = () => setView('')
      const ro = new ResizeObserver(() => s.resize())
      ro.observe(el)
      return () => {
        ro.disconnect()
        s.dispose()
        stage.current = null
      }
    } catch {
      setWebgl(false)
    }
  }, [])

  const clips = model?.clips ?? []
  const clip: AnimationClip | null = clips[clipIndex] ?? null

  const open = useCallback(
    async (files: File[]) => {
      const s = stage.current
      if (!s || !files.length) return
      setError('')
      setLoading(true)
      setRec(null)
      try {
        const m = await s.load(files)
        // prefer a walk, then an idle, then the first animation
        const walk = m.clips.findIndex((c) => /walk/i.test(c.name))
        const idle = m.clips.findIndex((c) => /idle/i.test(c.name))
        const first = walk >= 0 ? walk : Math.max(0, idle)
        setModel(m)
        setClipIndex(first)
        s.setClip(m.clips[first] ?? null)
        s.setShading(shading)
        s.fit()
        setWalksAway(s.walksAway)
      } catch (e) {
        setError(e instanceof Error && e.message ? `That model could not be opened. ${e.message}` : 'That model could not be opened.')
      } finally {
        setLoading(false)
      }
    },
    [shading],
  )

  const trySample = async () => {
    setLoading(true)
    try {
      const res = await fetch('/samples/runner.fbx')
      const blob = await res.blob()
      await open([new File([blob], 'runner.fbx', { type: 'application/octet-stream' })])
    } catch {
      setError('The sample could not be loaded. Check your connection and try again.')
      setLoading(false)
    }
  }

  // keep the 3D view in step with the settings
  useEffect(() => {
    const s = stage.current
    if (!s || !model) return
    s.setClip(clip)
    s.fit()
    setWalksAway(s.walksAway)
    setRec(null)
  }, [clip, model])
  useEffect(() => {
    if (stage.current) stage.current.playing = playing
  }, [playing])
  useEffect(() => {
    if (stage.current) stage.current.speed = speed
  }, [speed])
  useEffect(() => {
    const s = stage.current
    if (!s) return
    s.inPlace = inPlace
    if (model) s.fit()
  }, [inPlace, model])
  useEffect(() => {
    const s = stage.current
    if (!s) return
    s.directions = directions
    s.previewDir = previewDir < directions ? previewDir : 0
    if (model) s.fit()
  }, [directions, previewDir, model])
  useEffect(() => {
    stage.current?.setProjection(projection)
  }, [projection])
  useEffect(() => {
    stage.current?.setShading(shading)
  }, [shading])
  useEffect(() => {
    stage.current?.setLighting(lighting)
  }, [lighting])
  useEffect(() => {
    if (stage.current) stage.current.grade = grade
  }, [grade])
  useEffect(() => {
    const s = stage.current
    if (!s) return
    s.outline = outline
    s.outlineScale = (host.current?.clientWidth || size) * Math.min(2, window.devicePixelRatio || 1) / size
    if (model) s.fit()
  }, [outline, size, model])
  useEffect(() => {
    const s = stage.current
    if (!s) return
    s.pixelSize = pixel ? size : 0
    s.resize()
  }, [pixel, size])
  useEffect(() => {
    const s = stage.current
    if (!s) return
    s.pixelStyle = pixel ? look : null
    s.refreshLook()
  }, [pixel, look])

  const total = frames * directions * size * size
  const tooBig = total > BUDGET
  const record = async () => {
    const s = stage.current
    if (!s || !model) return
    setBusy({ done: 0, total: frames * directions })
    setError('')
    try {
      const r = await s.record({ frames, size, directions, pixel, style: pixel ? look : null, outline, normals }, (done, total) => setBusy({ done, total }))
      setRec(r)
    } catch (e) {
      setError(e instanceof Error && e.message.startsWith('This device') ? e.message : 'Recording failed, most likely out of memory. Try a smaller frame size or fewer frames.')
    } finally {
      setBusy(null)
    }
  }

  const base = useMemo(() => `${ex.safeName(model?.name.replace(/\.[^.]+$/, '') ?? 'model')}_${ex.safeName(clip?.name ?? 'pose')}`, [model, clip])

  if (!webgl) {
    return <ErrorNote>This browser could not start 3D graphics (WebGL). Try a recent Chrome, Edge, Firefox or Safari, or turn on hardware acceleration.</ErrorNote>
  }

  const toggle = (on: boolean, set: (v: boolean) => void, label: string, hint?: string) => (
    <div className="flex items-center gap-4">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{label}</p>
        {hint && <p className="hint mt-0.5">{hint}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={label}
        onClick={() => set(!on)}
        className={`relative h-8 w-[3.25rem] flex-none rounded-full border-2 transition-colors ${on ? 'border-rust bg-rust' : 'border-outline bg-ink-sunk'}`}
      >
        <span
          className={`absolute top-1/2 -translate-y-1/2 rounded-full transition-all duration-300 ease-[var(--ease-spring)] ${on ? 'left-[1.4rem] h-6 w-6 bg-bone-fixed' : 'left-1.5 h-4 w-4 bg-outline'}`}
        />
      </button>
    </div>
  )

  const swatch = (id: string, label: string, value: string, set: (v: string) => void) => (
    <>
      <label htmlFor={id} className="sr-only">{label}</label>
      <input id={id} type="color" value={value} onChange={(e) => set(e.target.value)} title={label} className="h-9 w-9 flex-none cursor-pointer rounded-full border border-outline bg-transparent p-0.5" />
    </>
  )

  /** One labelled slider row inside a `sliders` grid. */
  const slider = (id: string, label: string, value: number, min: number, max: number, step: number, set: (v: number) => void, shown: string, extra?: React.ReactNode) => (
    <div key={id} className="contents">
      <label htmlFor={id} className="font-semibold">{label}</label>
      <input id={id} type="range" className="range" min={min} max={max} step={step} value={value} onChange={(e) => set(Number(e.target.value))} />
      <span className="text-xs tabular-nums text-bone-dim">{shown}</span>
      <span className="flex justify-end">{extra}</span>
    </div>
  )
  const sliders = 'grid grid-cols-[4.6rem_minmax(0,1fr)_2.4rem_2.25rem] items-center gap-x-2 gap-y-2 text-sm'
  const graded = grade.saturation !== 1 || grade.contrast !== 1 || grade.brightness !== 1 || grade.hue !== 0
  const panel = 'card relative min-h-0'
  const panelInner = 'flex flex-col gap-5 p-4 sm:p-5 lg:absolute lg:inset-0 lg:overflow-y-auto'

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-[16rem_minmax(0,1fr)_21rem]">
        {/* the 3D view */}
        <div
          className={`card relative p-2 md:col-span-2 lg:order-2 lg:col-span-1 ${model ? 'stick-preview' : ''}`}
          onDragOver={(e) => {
            e.preventDefault()
            setOver(true)
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault()
            setOver(false)
            open(Array.from(e.dataTransfer.files))
          }}
        >
          <div className={`checker relative aspect-square w-full overflow-hidden rounded-[22px] ${model ? 'stick-square' : ''} ${over ? 'ring-4 ring-rust' : ''}`}>
            <div ref={host} className="absolute inset-0" aria-label="3D preview. Drag to turn the camera, scroll to zoom." role="img" />

            {!model && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[color-mix(in_srgb,var(--color-ink-raised)_88%,transparent)] p-6 text-center">
                <span className="flex h-16 w-16 items-center justify-center rounded-full bg-rust-dim text-rust-on">
                  {loading ? <Spinner className="h-6 w-6" /> : <Box className="h-7 w-7" aria-hidden="true" />}
                </span>
                <p className="text-xl font-semibold">Drop a 3D model here</p>
                <p className="hint max-w-sm">GLB, glTF, FBX or OBJ. Drop its textures (and .bin or .mtl files) at the same time. Nothing is uploaded.</p>
                <div className="mt-1 flex flex-wrap justify-center gap-2">
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => fileInput.current?.click()} disabled={loading}>
                    <Upload className="h-4 w-4" aria-hidden="true" />
                    Choose a model
                  </button>
                  <button type="button" className="btn btn-outline btn-sm" onClick={trySample} disabled={loading}>
                    Try the sample runner
                  </button>
                </div>
              </div>
            )}

            {model && (
              <>
                <div className="glass glass-strong absolute left-3 top-3 max-w-[70%] truncate rounded-full px-3 py-1 text-xs font-semibold">
                  {model.name}
                  {pixel && <span className="font-normal text-bone-dim">, pixel preview at {size} px</span>}
                </div>
                <div className="absolute right-3 top-3 flex gap-1.5">
                  <button type="button" className="icon-btn glass glass-strong h-10 w-10" onClick={() => stage.current?.fit()} aria-label="Fit the model in the frame" title="Fit">
                    <Maximize className="h-[18px] w-[18px]" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="icon-btn glass glass-strong h-10 w-10"
                    onClick={() => {
                      const s = stage.current
                      if (!s) return
                      s.turn = (s.turn + 1) % 4
                      s.fit()
                    }}
                    aria-label="Turn the model a quarter turn, if it does not face the front"
                    title="Model facing the wrong way? Turn it a quarter turn"
                  >
                    <RotateCw className="h-[18px] w-[18px]" aria-hidden="true" />
                  </button>
                </div>
                {clip && (
                  <div className="glass glass-strong absolute inset-x-3 bottom-3 flex items-center gap-2 rounded-full p-1.5 pr-4">
                    <button type="button" className="icon-btn h-10 w-10 bg-rust text-bone-fixed hover:bg-rust-hover" onClick={() => setPlaying((p) => !p)} aria-label={playing ? 'Pause' : 'Play'}>
                      {playing ? <Pause className="h-[18px] w-[18px]" aria-hidden="true" /> : <Play className="h-[18px] w-[18px]" aria-hidden="true" />}
                    </button>
                    <label htmlFor="m2s-speed" className="ml-1 text-xs font-semibold">Speed</label>
                    <input id="m2s-speed" type="range" className="range max-w-[9rem]" min={0.25} max={2} step={0.05} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} />
                    <span className="w-10 text-xs tabular-nums">{speed.toFixed(2)}×</span>
                    <span className="ml-auto hidden text-xs text-bone-dim sm:inline">Drag to turn, scroll to zoom</span>
                  </div>
                )}
              </>
            )}
          </div>
          <input
            id={inputId}
            ref={fileInput}
            type="file"
            multiple
            accept=".glb,.gltf,.fbx,.obj,.mtl,.bin,.png,.jpg,.jpeg,.webp,.tga,.ktx2"
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              open(Array.from(e.target.files ?? []))
              e.target.value = ''
            }}
          />
          <label htmlFor={inputId} className="sr-only">Choose a 3D model</label>
        </div>

        {/* left: what to record */}
        <div className={`${panel} lg:order-1`}>
          <div className={panelInner}>
            {!model ? (
              <div className="space-y-3 text-[0.95rem] leading-relaxed text-bone-dim">
                <h2 className="text-lg font-semibold text-bone">How it works</h2>
                <p>Open a model with an animation, pick the animation and set up the camera. Then record one loop into a sprite sheet, from 1, 4 or 8 directions.</p>
                <p>Free models: Quaternius, Kenney and Poly Pizza have thousands of animated characters under CC0.</p>
              </div>
            ) : (
              <>
                <div>
                  <label htmlFor="m2s-clip" className="label">Animation</label>
                  {clips.length ? (
                    <select id="m2s-clip" className="field" value={clipIndex} onChange={(e) => setClipIndex(Number(e.target.value))}>
                      {clips.map((c, i) => (
                        <option key={i} value={i}>
                          {c.name.split('|').pop()} ({c.duration.toFixed(2)} s)
                        </option>
                      ))}
                    </select>
                  ) : (
                    <p className="hint">This model has no animations, so you will get one still pose per direction.</p>
                  )}
                </div>

                {clip && toggle(inPlace, setInPlace, 'Walk on the spot', walksAway ? 'This animation moves forward. Keep it centred in every frame.' : 'Keeps the character centred if the animation moves it.')}

                <div>
                  <span className="label">Directions</span>
                  <Segmented
                    label="Directions"
                    value={directions}
                    onChange={(d) => {
                      setDirections(d)
                      setPreviewDir(0)
                    }}
                    options={[{ value: 1, label: '1' }, { value: 4, label: '4' }, { value: 8, label: '8' }]}
                  />
                  {directions === 1 ? (
                    <p className="hint mt-1.5">Records exactly what you see.</p>
                  ) : (
                    <>
                      <p className="hint mt-1.5">One row per direction. S is the view you set up; the others turn the character round. Click one to preview it.</p>
                      <div className="mt-2.5 grid w-fit grid-cols-3 gap-1" role="group" aria-label="Preview direction">
                        {COMPASS.map((d, n) => {
                          const i = DIR_NAMES[directions].indexOf(d)
                          if (!d || i < 0) return <span key={n} aria-hidden="true" />
                          return (
                            <button key={d} type="button" aria-pressed={previewDir === i} aria-label={`Preview ${DIR_LABEL[d]}`} className="pill h-9 w-12 justify-center px-0 py-0 text-[0.75rem] uppercase" onClick={() => setPreviewDir(i)}>
                              {d}
                            </button>
                          )
                        })}
                      </div>
                    </>
                  )}
                </div>

                <div>
                  <label htmlFor="m2s-view" className="label">Camera</label>
                  <select
                    id="m2s-view"
                    className="field"
                    value={view}
                    onChange={(e) => {
                      setView(e.target.value)
                      const v = VIEWS.find((x) => x.label === e.target.value)
                      if (v) stage.current?.view(v.e, v.a)
                    }}
                  >
                    <option value="">Choose a view, or drag the preview</option>
                    {VIEWS.map((v) => (
                      <option key={v.label} value={v.label}>{v.label}</option>
                    ))}
                  </select>
                  <div className="mt-2.5">
                    <Segmented label="Projection" value={projection} onChange={setProjection} options={[{ value: 'flat', label: 'Flat' }, { value: 'perspective', label: 'Perspective' }]} />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="m2s-frames" className="label">Frames</label>
                    <select id="m2s-frames" className="field" value={frames} onChange={(e) => setFrames(Number(e.target.value))}>
                      {FRAMES.map((f) => (
                        <option key={f} value={f}>{f}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="m2s-size" className="label">Frame size</label>
                    <select id="m2s-size" className="field" value={size} onChange={(e) => setSize(Number(e.target.value))}>
                      {SIZES.map((s) => (
                        <option key={s} value={s}>{s} px</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="mt-auto space-y-2 pt-1">
                  {tooBig && <p className="hint text-rust-glow">That is {Math.round(total / 1e6).toLocaleString()} million pixels, more than a browser can record in one go. Use fewer frames, fewer directions or a smaller size.</p>}
                  {!tooBig && size >= 1024 && <p className="hint">Big frames are saved as several sheet pages. Recording can take a minute.</p>}
                  <button type="button" className="btn btn-primary w-full" onClick={record} disabled={!!busy || tooBig}>
                    {busy ? <Spinner /> : <Video className="h-4 w-4" aria-hidden="true" />}
                    {busy ? `Recording ${busy.done} of ${busy.total}` : `Record ${frames * directions} frames`}
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm w-full" onClick={() => fileInput.current?.click()}>
                    Open another model
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        {/* right: how it looks */}
        <div className={`${panel} lg:order-3`}>
          <div className={panelInner}>
            {!model ? (
              <div className="space-y-3 text-[0.95rem] leading-relaxed text-bone-dim">
                <h2 className="text-lg font-semibold text-bone">Make it your own</h2>
                <p>Once a model is open, this side sets the look: toon shading, outlines, colour, the light and pixel art. Every change shows in the preview straight away.</p>
              </div>
            ) : (
              <>
                <div>
                  <span className="label">Shading</span>
                  <Segmented label="Shading" value={shading} onChange={setShading} options={[{ value: 'original', label: 'Original' }, { value: 'toon', label: 'Toon' }, { value: 'unlit', label: 'Unlit' }]} />
                  <div className="mt-4">{toggle(outline.on, (on) => setOutline({ ...outline, on }), 'Outline', 'A line around the character, in any style.')}</div>
                  {outline.on && (
                    <div className="mt-3 space-y-3 rounded-[20px] bg-ink-sunk p-4">
                      <div className={sliders}>
                        {slider('m2s-ow', 'Width', outline.width, 1, 16, 1, (width) => setOutline({ ...outline, width }), `${outline.width} px`, swatch('m2s-oc', 'Outline colour', outline.color, (color) => setOutline({ ...outline, color })))}
                      </div>
                      {toggle(outline.inner, (inner) => setOutline({ ...outline, inner }), 'Inside lines', 'Where parts overlap, like an arm across the body.')}
                      {toggle(outline.creases, (creases) => setOutline({ ...outline, creases }), 'Sharp folds', 'Lines on hard corners too. Busy on low-poly models.')}
                    </div>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <span className="label">Colour</span>
                    {graded && (
                      <button type="button" className="-mt-1.5 text-xs font-semibold text-rust hover:underline" onClick={() => setGrade({ ...NO_GRADE })}>
                        Reset
                      </button>
                    )}
                  </div>
                  <div className={sliders}>
                    {slider('m2s-g-b', 'Brightness', grade.brightness, 0.2, 2, 0.05, (brightness) => setGrade({ ...grade, brightness }), `${Math.round(grade.brightness * 100)}%`)}
                    {slider('m2s-g-c', 'Contrast', grade.contrast, 0.2, 2, 0.05, (contrast) => setGrade({ ...grade, contrast }), `${Math.round(grade.contrast * 100)}%`)}
                    {slider('m2s-g-s', 'Saturation', grade.saturation, 0, 2, 0.05, (saturation) => setGrade({ ...grade, saturation }), `${Math.round(grade.saturation * 100)}%`)}
                    {slider('m2s-g-h', 'Hue', grade.hue, -180, 180, 5, (hue) => setGrade({ ...grade, hue }), `${grade.hue}°`)}
                  </div>
                </div>

                <div>
                  <label htmlFor="m2s-lightp" className="label">Light</label>
                  <select
                    id="m2s-lightp"
                    className="field"
                    value={lightPreset}
                    onChange={(e) => {
                      const i = Number(e.target.value)
                      setLightPreset(i)
                      if (i >= 0) setLighting({ ...lighting, turn: LIGHTS[i].turn, height: LIGHTS[i].height, ...LIGHT_BASE, ...LIGHTS[i].extra })
                    }}
                  >
                    {LIGHTS.map((l, i) => (
                      <option key={l.label} value={i}>{l.label}</option>
                    ))}
                    <option value={-1}>Custom</option>
                  </select>
                  <div className={`mt-3 ${sliders}`}>
                    {slider('m2s-l-turn', 'Turn', lighting.turn, -180, 180, 5, (turn) => { setLighting({ ...lighting, turn }); setLightPreset(-1) }, `${lighting.turn}°`)}
                    {slider('m2s-l-height', 'Height', lighting.height, -89, 89, 1, (height) => { setLighting({ ...lighting, height }); setLightPreset(-1) }, `${lighting.height}°`)}
                    {slider('m2s-l-str', 'Strength', lighting.strength, 0, 5, 0.1, (strength) => setLighting({ ...lighting, strength }), lighting.strength.toFixed(1), swatch('m2s-l-col', 'Light colour', lighting.color, (color) => setLighting({ ...lighting, color })))}
                    {slider('m2s-l-fill', 'Fill', lighting.ambient, 0, 4, 0.1, (ambient) => setLighting({ ...lighting, ambient }), lighting.ambient.toFixed(1), swatch('m2s-l-fcol', 'Fill light colour', lighting.fillColor, (fillColor) => setLighting({ ...lighting, fillColor })))}
                    {slider('m2s-l-rim', 'Rim', lighting.rim, 0, 5, 0.1, (rim) => setLighting({ ...lighting, rim }), lighting.rim ? lighting.rim.toFixed(1) : 'Off', swatch('m2s-l-rcol', 'Rim light colour', lighting.rimColor, (rimColor) => setLighting({ ...lighting, rimColor })))}
                  </div>
                  <p className="hint mt-2">Fill lights the shadows. Rim is a light from behind that picks out the edges.</p>
                </div>

                {toggle(pixel, setPixel, 'Pixel art', size > 512 ? 'Crisp pixels at the frame size. Best at 512 px or smaller.' : 'Crisp pixels at the frame size, with no soft edges.')}
                {pixel && (
                  <div className="-mt-2 space-y-4 rounded-[20px] bg-ink-sunk p-4">
                    <div>
                      <label htmlFor="m2s-palette" className="label">Colours</label>
                      <select id="m2s-palette" className="field" value={look.palette} onChange={(e) => setLook({ ...look, palette: e.target.value as PixelStyle['palette'] })}>
                        <option value="auto">From the model</option>
                        {(Object.keys(PALETTES) as (keyof typeof PALETTES)[]).map((k) => (
                          <option key={k} value={k}>{PALETTES[k].name}</option>
                        ))}
                        <option value="none">Every colour</option>
                      </select>
                      {look.palette === 'auto' && (
                        <div className="mt-2">
                          <Segmented label="How many colours" value={look.colours} onChange={(colours) => setLook({ ...look, colours })} options={[4, 8, 16, 32, 64].map((n) => ({ value: n, label: String(n) }))} />
                        </div>
                      )}
                      <p className="hint mt-1.5">One palette for every frame, so colours never flicker.</p>
                    </div>
                    {look.palette !== 'none' && (
                      <div>
                        <span className="label">Dithering</span>
                        <Segmented label="Dithering" value={look.dither} onChange={(dither) => setLook({ ...look, dither })} options={[{ value: 0, label: 'None' }, { value: 1, label: 'Light' }, { value: 2, label: 'Strong' }]} />
                      </div>
                    )}
                    {toggle(look.shadeEdges, (shadeEdges) => setLook({ ...look, shadeEdges }), 'Shaded edges', 'Reshades the outermost pixels with darker and lighter shades of their own colour, lit from the top left, the way pixel artists outline.')}
                    {toggle(look.cleanup, (cleanup) => setLook({ ...look, cleanup }), 'Clean up stray pixels', 'Removes lone pixels so the art looks hand-placed, not noisy.')}
                    {toggle(look.boost, (boost) => setLook({ ...look, boost }), 'Colour boost', 'A little more contrast and colour, so small sprites do not look washed out.')}
                  </div>
                )}
                {toggle(normals, setNormals, 'Lighting map', 'Also export a normal map, for 2D lights in Godot and Unity.')}
              </>
            )}
          </div>
        </div>
      </div>
      <ErrorNote>{error}</ErrorNote>

      {rec && <Result rec={rec} base={base} onSaved={(what) => notify(`${what} saved`)} />}
    </div>
  )
}

/** The recorded loop: a game-size check, then what to save and how. */
function Result({ rec, base, onSaved }: { rec: Recording; base: string; onSaved: (what: string) => void }) {
  const p = rec.previewSize
  const [row, setRow] = useState(0)
  const [zoom, setZoom] = useState(p <= 64 ? 4 : p <= 128 ? 2 : 1)
  const [ground, setGround] = useState<Ground>('checker')
  const [frame, setFrame] = useState(0)
  const [working, setWorking] = useState('')
  const view = useRef<HTMLCanvasElement>(null)
  const scaled = p < rec.size
  const many = rec.directions.length > 1

  // what to save
  const [only, setOnly] = useState(false)
  const [split, setSplit] = useState(false)
  const [gridMode, setGridMode] = useState<'auto' | 'row' | 'custom'>('auto')
  const [cols, setCols] = useState(Math.ceil(Math.sqrt(rec.frames)))
  const [crop, setCrop] = useState<ex.Arrange['crop']>('none')
  const [target, setTarget] = useState<ex.Target>('images')
  const [withNormals, setWithNormals] = useState(true)
  const [showNormal, setShowNormal] = useState(false)

  useEffect(() => {
    setRow(0)
    setOnly(false)
    setSplit(false)
  }, [rec])

  const arrange: ex.Arrange = { dirs: only ? row : 'all', split, grid: gridMode === 'custom' ? cols : gridMode, crop }
  const pl = useMemo(() => ex.plan(rec, base, arrange), [rec, base, arrange.dirs, arrange.split, arrange.grid, arrange.crop]) // eslint-disable-line react-hooks/exhaustive-deps
  const thumb = useMemo(() => ex.thumb(pl, 900, showNormal).toDataURL('image/png'), [pl, showNormal])
  const oneFile = target === 'images' && pl.sheets.length === 1 && !(withNormals && rec.normalPages)

  // play the loop at its real speed
  useEffect(() => {
    let i = 0
    const t = window.setInterval(() => {
      i = (i + 1) % rec.frames
      setFrame(i)
    }, 1000 / Math.max(1, rec.fps))
    return () => window.clearInterval(t)
  }, [rec])

  useEffect(() => {
    const c = view.current
    if (!c) return
    const ctx = c.getContext('2d')!
    ctx.imageSmoothingEnabled = false
    ctx.clearRect(0, 0, c.width, c.height)
    ctx.drawImage(rec.preview, frame * p, row * p, p, p, 0, 0, p * zoom, p * zoom)
  }, [frame, row, zoom, rec, p])

  const save = async (what: string, make: () => Promise<Blob | { blob: Blob; name: string }> | Blob, name = '') => {
    setWorking(what)
    try {
      const out = await make()
      if (out instanceof Blob) download(out, name)
      else download(out.blob, out.name)
      onSaved(what)
    } finally {
      setWorking('')
    }
  }
  const dirName = DIR_LABEL[rec.directions[row]] ?? rec.directions[row]
  const targets: { value: ex.Target; label: string; hint: string }[] = [
    { value: 'images', label: 'Just the images', hint: pl.sheets.length > 1 ? 'The sheets as PNGs, in a .zip.' : 'The sprite sheet as a PNG.' },
    { value: 'godot', label: 'Godot 4', hint: 'The sheets and a SpriteFrames .tres. Put them together in the root of your project, then load the .tres into an AnimatedSprite2D.' },
    { value: 'unity', label: 'Unity', hint: 'The sheets and a .json with the cell size. In the Sprite Editor choose Slice, Grid By Cell Size, and enter it.' },
    { value: 'phaser', label: 'Phaser, PixiJS', hint: pl.sheets.length > 1 ? 'The sheets and a multi-atlas .json (this.load.multiatlas).' : 'The sheet and a texture atlas .json (this.load.atlas).' },
  ]
  const row2 = 'grid justify-items-start gap-2 sm:grid-cols-[9rem_minmax(0,1fr)] sm:items-center'
  const small = 'btn btn-secondary btn-sm'

  return (
    <section aria-label="Your sprite sheet" className="card space-y-5 p-5 sm:p-6">
      <div>
        <h2 className="text-xl font-semibold">Your sprite sheet</h2>
        <p className="hint mt-1">
          {rec.frames} frames × {rec.directions.length} {many ? 'directions' : 'direction'}, {rec.size} px each, {rec.fps} frames per second.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-[auto_minmax(0,1fr)]">
        {/* game size check */}
        <div className="space-y-3">
          <div className="flex items-center justify-center overflow-auto rounded-[22px] p-4" style={{ minWidth: 220, minHeight: 220, maxWidth: 560, ...groundStyle[ground] }}>
            <div className={ground === 'checker' ? 'checker rounded-[8px]' : ''}>
              <canvas ref={view} width={p * zoom} height={p * zoom} className="block max-w-full [image-rendering:pixelated]" aria-label={`The loop at ${zoom} times ${scaled ? 'the preview size' : 'its real size'}`} role="img" />
            </div>
          </div>
          <Segmented label="Zoom" value={zoom} onChange={setZoom} options={[1, 2, 4].map((z) => ({ value: z, label: z === 1 ? (scaled ? `${p} px` : 'Real size') : `${z}×` }))} />
          {scaled && <p className="hint">Shown at {p} px; the sheet has the full {rec.size} px.</p>}
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Background">
            {GROUNDS.map((g) => (
              <button key={g.key} type="button" aria-pressed={ground === g.key} className="pill py-1.5 text-[0.8rem]" onClick={() => setGround(g.key)}>
                {g.label}
              </button>
            ))}
          </div>
          {many && (
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Direction">
              {rec.directions.map((d, i) => (
                <button key={d} type="button" aria-pressed={row === i} className="pill py-1.5 text-[0.8rem] uppercase" onClick={() => setRow(i)} title={DIR_LABEL[d]}>
                  {d}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* what gets saved */}
        <div className="min-w-0 space-y-4">
          <div className="space-y-2">
            {rec.normalPages && (
              <Segmented label="Show" value={showNormal ? 'normal' : 'color'} onChange={(v) => setShowNormal(v === 'normal')} options={[{ value: 'color', label: 'Sprite sheet' }, { value: 'normal', label: 'Lighting map' }]} />
            )}
            <div className="checker max-h-[24rem] overflow-auto rounded-[22px] p-3">
              <img src={thumb} alt="The sprite sheet you will download" className={`mx-auto max-w-full ${rec.size <= 64 ? '[image-rendering:pixelated]' : ''}`} />
            </div>
            <p className="hint">
              {pl.sheets.length > 1 ? 'First sheet shown. ' : ''}
              {ex.describe(pl)}.
            </p>
          </div>

          <div className="space-y-3 rounded-[22px] bg-ink-sunk p-4">
            {many && (
              <div className={row2}>
                <span className="label m-0">Directions</span>
                <Segmented label="Directions to save" value={only ? 'one' : 'all'} onChange={(v) => setOnly(v === 'one')} options={[{ value: 'all', label: `All ${rec.directions.length}` }, { value: 'one', label: `Only ${dirName}` }]} />
              </div>
            )}
            {many && !only && (
              <div className={row2}>
                <span className="label m-0">Sheets</span>
                <Segmented label="Sheets" value={split ? 'each' : 'one'} onChange={(v) => setSplit(v === 'each')} options={[{ value: 'one', label: 'All in one sheet' }, { value: 'each', label: 'A sheet per direction' }]} />
              </div>
            )}
            <div className={row2}>
              <span className="label m-0">Frames per row</span>
              <div className="flex flex-wrap items-center gap-2">
                <Segmented
                  label="Frames per row"
                  value={gridMode}
                  onChange={setGridMode}
                  options={[
                    { value: 'auto', label: (only || split || !many) ? 'Square grid' : 'Row per direction' },
                    { value: 'row', label: 'One row' },
                    { value: 'custom', label: 'Custom' },
                  ]}
                />
                {gridMode === 'custom' && (
                  <input
                    type="number"
                    className="field h-10 min-h-0 w-20 py-0"
                    min={1}
                    max={rec.frames}
                    value={cols}
                    onChange={(e) => setCols(Math.max(1, Math.min(rec.frames, Number(e.target.value) || 1)))}
                    aria-label="Frames per row"
                  />
                )}
              </div>
            </div>
            <div className={row2}>
              <span className="label m-0">Empty space</span>
              <Segmented
                label="Empty space"
                value={crop}
                onChange={setCrop}
                options={[
                  { value: 'none', label: 'Keep' },
                  { value: 'feet', label: 'Feet on the bottom edge' },
                  { value: 'tight', label: 'Trim all sides' },
                ]}
              />
            </div>
            {crop !== 'none' && <p className="hint sm:pl-[9.5rem]">Measured over every frame, so the animation stays lined up. {crop === 'feet' ? 'The lowest point of the character in any frame becomes the bottom edge.' : ''}</p>}
            {rec.normalPages && (
              <label className="flex items-center gap-2 text-sm font-semibold sm:pl-[9.5rem]">
                <input type="checkbox" checked={withNormals} onChange={(e) => setWithNormals(e.target.checked)} className="h-4 w-4 accent-[var(--color-rust-glow)]" />
                Include the lighting map
              </label>
            )}
          </div>

          <div className="space-y-3">
            <div className={row2}>
              <span className="label m-0">Download for</span>
              <Segmented label="Download for" value={target} onChange={setTarget} options={targets.map(({ value, label }) => ({ value, label }))} />
            </div>
            <p className="hint sm:pl-[9.5rem]">{targets.find((t) => t.value === target)!.hint}</p>
            <div className="flex flex-wrap items-center gap-2 sm:pl-[9.5rem]">
              <button type="button" className="btn btn-primary" disabled={!!working} onClick={() => save('Sprite sheet', () => ex.bundle(pl, target, withNormals))}>
                {working === 'Sprite sheet' ? <Spinner /> : <Download className="h-4 w-4" aria-hidden="true" />}
                {oneFile ? 'Download sheet (.png)' : 'Download (.zip)'}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:pl-[9.5rem]">
              <span className="text-sm text-bone-dim">Also:</span>
              <button type="button" className={small} disabled={!!working} onClick={() => save('GIF', () => ex.gif(pl, row), `${ex.animName(base, rec.directions[row])}.gif`)}>
                GIF{many ? ` (${dirName})` : ''}
              </button>
              <button type="button" className={small} disabled={!!working} onClick={() => save('Frames', () => ex.framesZip(pl), `${base}_frames.zip`)}>
                {working === 'Frames' && <Spinner />}
                Every frame as a PNG (.zip)
              </button>
              {rec.palette && (
                <button type="button" className={small} onClick={() => save('Palette', () => new Blob([rec.palette!.map((c) => c.map((v) => v.toString(16).padStart(2, '0')).join('')).join('\n') + '\n'], { type: 'text/plain' }), `${base}_palette.hex`)}>
                  Palette (.hex)
                </button>
              )}
              <button type="button" className={small} disabled={!!working} onClick={() => save('Everything', () => ex.everything(pl))}>
                {working === 'Everything' && <Spinner />}
                Everything (.zip)
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
