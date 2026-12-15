/* The 3D side of the Model to Sprite Sheet tool: loading a model, the live preview,
   and recording frames. Everything runs in the browser with three.js. */
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'
import { MTLLoader } from 'three/examples/jsm/loaders/MTLLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { LinePass, NO_GRADE, type Grade } from './lines'
import { kmeans, paletteFor, prepare, stylize, type PixelStyle, type Rgb } from '../pixelart/engine'
export type { Grade } from './lines'

export type Shading = 'original' | 'toon' | 'unlit'
export type Projection = 'flat' | 'perspective'

export type LoadedModel = {
  name: string
  clips: THREE.AnimationClip[]
  triangles: number
}

export type Outline = {
  on: boolean
  width: number
  color: string
  /** Also draw lines inside the shape: overlapping parts and where parts meet. */
  inner: boolean
  /** Also draw lines on sharp folds. */
  creases: boolean
}
export type Lighting = {
  turn: number
  height: number
  strength: number
  ambient: number
  color: string
  fillColor: string
  /** A second light from behind that outlines the shape in light. 0 = off. */
  rim: number
  rimColor: string
}

export type RecordOptions = {
  frames: number
  size: number
  directions: 1 | 4 | 8
  pixel: boolean
  /** The pixel-art look (palette, dithering, clean-up, shaded edges), when pixel is on. */
  style: PixelStyle | null
  outline: Outline
  normals: boolean
}

/** Where one frame sits: which direction row, which frame, which sheet page and where. */
export type Slot = { dir: number; i: number; page: number; x: number; y: number }

export type Recording = {
  size: number
  frames: number
  directions: string[]
  fps: number
  /** Sheets are split into pages no bigger than PAGE pixels a side. */
  pages: Blob[]
  normalPages: Blob[] | null
  pageSizes: { w: number; h: number }[]
  slots: Slot[]
  /** A small copy of every frame (preview x preview px), one row per direction. */
  preview: HTMLCanvasElement
  previewNormal: HTMLCanvasElement | null
  previewSize: number
  /** The pixel-art palette every frame shares, for the palette download. */
  palette: Rgb[] | null
}

/** The biggest sheet page we draw, in pixels a side. Browsers allow 16384, but a page
    this size already takes about 256 MB of memory. */
export const PAGE = 8192

/** Draw `src` with an outline around it into `ctx` (which must be clear).
    Crisp mode uses whole-pixel steps, for pixel art. */
const scratch = { sil: null as HTMLCanvasElement | null }
export function drawOutlined(ctx: CanvasRenderingContext2D, src: CanvasImageSource, w: number, h: number, width: number, color: string, crisp: boolean) {
  if (!scratch.sil) scratch.sil = document.createElement('canvas')
  const sil = scratch.sil
  if (sil.width !== w || sil.height !== h) {
    sil.width = w
    sil.height = h
  }
  const s = sil.getContext('2d')!
  s.globalCompositeOperation = 'source-over'
  s.clearRect(0, 0, w, h)
  s.drawImage(src, 0, 0, w, h)
  s.globalCompositeOperation = 'source-in'
  s.fillStyle = color
  s.fillRect(0, 0, w, h)
  const offsets: [number, number][] = []
  if (crisp) {
    const r = Math.max(1, Math.round(width))
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if ((dx || dy) && dx * dx + dy * dy <= r * r + (r === 1 ? 0 : r)) offsets.push([dx, dy])
  } else {
    const n = Math.max(12, Math.ceil(width * 6))
    for (let k = 0; k < n; k++) offsets.push([Math.cos((k / n) * Math.PI * 2) * width, Math.sin((k / n) * Math.PI * 2) * width])
  }
  ctx.save()
  ctx.imageSmoothingEnabled = !crisp
  for (const [dx, dy] of offsets) ctx.drawImage(sil, dx, dy)
  ctx.drawImage(src, 0, 0, w, h)
  ctx.restore()
}

export const DIR_NAMES: Record<number, string[]> = {
  1: [''],
  4: ['s', 'e', 'n', 'w'],
  8: ['s', 'se', 'e', 'ne', 'n', 'nw', 'w', 'sw'],
}

const MODEL_EXT = ['glb', 'gltf', 'fbx', 'obj']
const ext = (name: string) => name.split('.').pop()?.toLowerCase() ?? ''

export function pickModelFile(files: File[]) {
  return files.find((f) => MODEL_EXT.includes(ext(f.name)))
}

export class Stage {
  readonly renderer: THREE.WebGLRenderer
  readonly scene = new THREE.Scene()
  private ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 1000)
  private persp = new THREE.PerspectiveCamera(30, 1, 0.01, 1000)
  camera: THREE.OrthographicCamera | THREE.PerspectiveCamera = this.ortho
  private controls: OrbitControls
  private light = new THREE.DirectionalLight(0xffffff, 2.2)
  private fill = new THREE.HemisphereLight(0xffffff, 0x8a7a70, 1.4)
  private rim = new THREE.DirectionalLight(0xffffff, 0)
  private floor: THREE.Mesh
  /** True while a loop is being recorded: the floor shadow stays hidden, so it never lands on the sheet. */
  private recording = false
  private pivot = new THREE.Group() // turns the model for each direction
  private holder = new THREE.Group() // moves the model to undo root motion
  private model: THREE.Object3D | null = null
  private mixer: THREE.AnimationMixer | null = null
  private action: THREE.AnimationAction | null = null
  private clip: THREE.AnimationClip | null = null
  private originals = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>()
  private mover: THREE.Object3D | null = null
  private drift = new THREE.Vector3()
  private centre = new THREE.Vector3()
  private moverStart = new THREE.Vector3()
  private clock = new THREE.Clock()
  private raf = 0
  private urls: string[] = []
  private disposed = false

  playing = true
  speed = 1
  inPlace = true
  directions: 1 | 4 | 8 = 1
  previewDir = 0
  /** Called when the person turns the camera by dragging. */
  onTurned?: () => void
  /** Quarter turns that fix a model whose front is not +Z. */
  turn = 0
  lighting: Lighting = { turn: 35, height: 40, strength: 2.2, ambient: 1.4, color: '#ffffff', fillColor: '#ffffff', rim: 0, rimColor: '#ffffff' }
  grade: Grade = { ...NO_GRADE }
  pixelSize = 0 // when set, the preview draws at this many pixels, crisp
  pixelStyle: PixelStyle | null = null // the pixel-art look, shown live in a crisp preview
  private livePalette: Rgb[] | null = null
  private liveTick = 0
  /** The outline is drawn on the finished frames; the preview shows it live. */
  outline: Outline = { on: false, width: 2, color: '#1a1410', inner: true, creases: false }
  private lines = new LinePass()
  outlineScale = 1 // preview pixels per recorded pixel
  private overlay: HTMLCanvasElement
  onFrame?: () => void

  private host: HTMLElement

  constructor(host: HTMLElement) {
    this.host = host
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
    this.renderer.setClearColor(0x000000, 0)
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
    this.renderer.domElement.style.width = '100%'
    this.renderer.domElement.style.height = '100%'
    this.renderer.domElement.style.display = 'block'
    this.renderer.domElement.style.touchAction = 'none'
    host.appendChild(this.renderer.domElement)
    // a 2D copy of the view, drawn over the 3D one when the outline is on
    this.overlay = document.createElement('canvas')
    Object.assign(this.overlay.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', display: 'none' })
    host.appendChild(this.overlay)

    this.scene.add(this.fill)
    this.scene.add(this.ortho, this.persp)
    this.ortho.add(this.light, this.light.target, this.rim, this.rim.target)
    this.rim.position.set(0, 2.5, -6)
    this.rim.target.position.set(0, 0, -8)

    this.floor = new THREE.Mesh(
      new THREE.CircleGeometry(1, 64),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.08, depthWrite: false }),
    )
    this.floor.rotation.x = -Math.PI / 2
    this.floor.renderOrder = -1
    this.scene.add(this.floor)
    this.pivot.add(this.holder)
    this.scene.add(this.pivot)

    this.ortho.position.set(0, 1.4, 8)
    this.persp.position.set(0, 1.4, 8)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.target.set(0, 1, 0)
    this.controls.enableDamping = true
    this.controls.enablePan = true
    // tell the page when the camera was turned by hand, so it can stop showing a named view
    const before = new THREE.Vector3()
    const dir = () => this.camera.position.clone().sub(this.controls.target).normalize()
    this.controls.addEventListener('start', () => before.copy(dir()))
    this.controls.addEventListener('end', () => {
      if (dir().angleTo(before) > 0.01) this.onTurned?.()
    })
    this.setLighting(this.lighting)
    this.resize()
    this.loop()
  }

  /* ---------------------------------------------------------------- loading */

  async load(files: File[]): Promise<LoadedModel> {
    const main = pickModelFile(files)
    if (!main) throw new Error('Choose a GLB, glTF, FBX or OBJ file.')
    // every dropped file gets a local address, so a model can find its textures
    this.urls.forEach(URL.revokeObjectURL)
    this.urls = []
    const byName = new Map<string, string>()
    for (const f of files) {
      const u = URL.createObjectURL(f)
      this.urls.push(u)
      byName.set(f.name.toLowerCase(), u)
    }
    const manager = new THREE.LoadingManager()
    manager.setURLModifier((url) => {
      if (url.startsWith('blob:') || url.startsWith('data:')) return url
      const name = decodeURIComponent(url.split(/[\\/]/).pop() ?? '').toLowerCase()
      return byName.get(name) ?? url
    })
    const mainUrl = byName.get(main.name.toLowerCase())!
    const kind = ext(main.name)
    let root: THREE.Object3D
    let clips: THREE.AnimationClip[] = []

    if (kind === 'glb' || kind === 'gltf') {
      const loader = new GLTFLoader(manager)
      loader.setMeshoptDecoder(MeshoptDecoder)
      const draco = new DRACOLoader(manager)
      draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/')
      loader.setDRACOLoader(draco)
      const gltf = await loader.loadAsync(mainUrl)
      root = gltf.scene
      clips = gltf.animations
      draco.dispose()
    } else if (kind === 'fbx') {
      root = await new FBXLoader(manager).loadAsync(mainUrl)
      clips = root.animations
    } else {
      const loader = new OBJLoader(manager)
      const mtl = files.find((f) => ext(f.name) === 'mtl')
      if (mtl) {
        const materials = await new MTLLoader(manager).loadAsync(byName.get(mtl.name.toLowerCase())!)
        materials.preload()
        loader.setMaterials(materials)
      }
      root = await loader.loadAsync(mainUrl)
    }

    let triangles = 0
    let meshes = 0
    root.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh) {
        meshes++
        const g = m.geometry
        triangles += g.index ? g.index.count / 3 : (g.attributes.position?.count ?? 0) / 3
        m.frustumCulled = false
      }
    })
    if (!meshes) throw new Error('That file has no 3D meshes in it.')

    this.clear()
    this.model = root
    this.holder.add(root)
    this.originals.clear()
    root.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.isMesh) this.originals.set(m, m.material)
    })

    // stand the model on the floor, centred, about two units tall
    root.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(root)
    const size = box.getSize(new THREE.Vector3())
    const scale = 2 / Math.max(size.y, size.x, size.z, 1e-6)
    root.scale.multiplyScalar(scale)
    root.updateMatrixWorld(true)
    box.setFromObject(root)
    const c = box.getCenter(new THREE.Vector3())
    root.position.x -= c.x
    root.position.z -= c.z
    root.position.y -= box.min.y

    this.mixer = new THREE.AnimationMixer(root)
    // some exporters write each clip twice ("Walk" and "Armature|Walk"); keep one
    const seen = new Set<string>()
    const unique = clips.filter((cl) => {
      const key = `${cl.name.split('|').pop()}:${cl.duration.toFixed(3)}:${cl.tracks.length}`
      if (seen.has(key)) return false
      seen.add(key)
      return cl.duration > 0
    })
    return { name: main.name, clips: unique, triangles: Math.round(triangles) }
  }

  private clear() {
    this.mixer?.stopAllAction()
    this.mixer = null
    this.action = null
    this.clip = null
    if (this.model) {
      this.holder.remove(this.model)
      this.model.traverse((o) => {
        const m = o as THREE.Mesh
        if (m.isMesh) m.geometry.dispose()
      })
    }
    this.model = null
    this.holder.position.set(0, 0, 0)
    this.centre.set(0, 0, 0)
  }

  /* ---------------------------------------------------------------- animation */

  setClip(clip: THREE.AnimationClip | null) {
    if (!this.mixer) return
    this.mixer.stopAllAction()
    this.clip = clip
    this.action = clip ? this.mixer.clipAction(clip) : null
    this.action?.play()
    this.mixer.setTime(0)
    this.measureDrift()
  }

  get duration() {
    return this.clip ? this.clip.duration / this.speed : 1
  }

  /** Root motion: how far the character walks over one loop, so it can be undone. */
  private measureDrift() {
    this.mover = null
    this.drift.set(0, 0, 0)
    if (!this.mixer || !this.clip || !this.model) return
    const keepYaw = this.pivot.rotation.y
    this.pivot.rotation.y = 0
    this.holder.position.set(0, 0, 0)
    const at = (t: number, o: THREE.Object3D) => {
      this.mixer!.setTime(t)
      this.model!.updateMatrixWorld(true)
      return o.getWorldPosition(new THREE.Vector3())
    }
    const candidates: THREE.Object3D[] = []
    const walk = (o: THREE.Object3D, depth: number) => {
      candidates.push(o)
      if (depth < 5) o.children.forEach((c) => walk(c, depth + 1))
    }
    walk(this.model, 0)
    let best = 0
    const end = this.clip.duration - 1e-4
    for (const o of candidates) {
      const a = at(0, o)
      const b = at(end, o)
      const d = Math.hypot(b.x - a.x, b.z - a.z)
      if (d > best) {
        best = d
        this.mover = o
        this.moverStart.copy(a)
        this.drift.set(b.x - a.x, 0, b.z - a.z)
      }
    }
    if (best < 0.05) {
      this.mover = null
      this.drift.set(0, 0, 0)
    }
    this.pivot.rotation.y = keepYaw
    this.mixer.setTime(0)
  }

  /** Put the animation at time t (in clip seconds) and undo root motion if asked. */
  private pose(t: number) {
    if (!this.mixer || !this.model) return
    this.mixer.setTime(t)
    this.holder.position.set(-this.centre.x, 0, -this.centre.z)
    if (this.inPlace && this.mover && this.clip) {
      const k = t / this.clip.duration
      this.holder.position.x -= this.drift.x * k
      this.holder.position.z -= this.drift.z * k
    }
    this.pivot.updateMatrixWorld(true)
  }

  /** Many animations (jumps, attacks, Mixamo clips) sit to one side of the model's own
      centre. Find the middle of the whole loop, seen from above, and turn the model around
      that, so it stays centred in every direction. */
  private measureCentre() {
    this.centre.set(0, 0, 0)
    if (!this.model) return
    const keepYaw = this.pivot.rotation.y
    this.pivot.rotation.y = 0
    const all = new THREE.Box3()
    const box = new THREE.Box3()
    const times = this.clip ? Array.from({ length: 12 }, (_, i) => (this.clip!.duration * i) / 12) : [0]
    for (const t of times) {
      this.pose(t)
      box.setFromObject(this.holder, true)
      all.union(box)
    }
    const c = all.getCenter(new THREE.Vector3())
    this.centre.set(c.x, 0, c.z)
    this.pivot.rotation.y = keepYaw
  }

  get walksAway() {
    return this.drift.lengthSq() > 0
  }

  /* ---------------------------------------------------------------- look */

  setShading(s: Shading) {
    const ramp = new THREE.DataTexture(new Uint8Array([90, 90, 90, 255, 175, 175, 175, 255, 255, 255, 255, 255]), 3, 1)
    ramp.minFilter = ramp.magFilter = THREE.NearestFilter
    ramp.needsUpdate = true
    for (const [mesh, orig] of this.originals) {
      if (s === 'original') {
        mesh.material = orig
        continue
      }
      const list = Array.isArray(orig) ? orig : [orig]
      const made = list.map((m) => {
        const src = m as THREE.MeshStandardMaterial
        const opts = { color: src.color?.clone() ?? new THREE.Color(0xffffff), map: src.map ?? null, transparent: src.transparent, alphaTest: src.alphaTest, side: src.side }
        return s === 'toon' ? new THREE.MeshToonMaterial({ ...opts, gradientMap: ramp }) : new THREE.MeshBasicMaterial(opts)
      })
      mesh.material = Array.isArray(orig) ? made : made[0]
    }
  }

  /** The key light is fixed to the camera, so every direction is lit the same way.
      Turn: degrees around the model (0 = from the camera). Height: degrees up or down. */
  setLighting(l: Lighting) {
    this.lighting = l
    const t = THREE.MathUtils.degToRad(l.turn)
    const h = THREE.MathUtils.degToRad(l.height)
    // in camera space: +z points from the model back towards the camera
    this.light.position.set(Math.sin(t) * Math.cos(h) * 4, Math.sin(h) * 4, Math.cos(t) * Math.cos(h) * 4)
    this.light.target.position.set(0, 0, -8)
    this.light.intensity = l.strength
    this.light.color.set(l.color)
    this.fill.intensity = l.ambient
    this.fill.color.set(l.fillColor)
    this.rim.intensity = l.rim
    this.rim.color.set(l.rimColor)
  }

  setProjection(p: Projection) {
    const next = p === 'flat' ? this.ortho : this.persp
    if (next === this.camera) return
    next.position.copy(this.camera.position)
    next.quaternion.copy(this.camera.quaternion)
    next.add(this.light, this.light.target, this.rim, this.rim.target)
    this.light.target.position.set(0, 0, -8)
    this.camera = next
    this.controls.object = next
    this.fit()
  }

  /** Standard views, in degrees, measured from the model's own front. Leave out the
      azimuth to keep the camera's current side (used when the model turns itself). */
  view(elevation: number, azimuth?: number) {
    // first use up any spin left over from a drag, or it would turn the camera off the view
    const damping = this.controls.enableDamping
    this.controls.enableDamping = false
    this.controls.update()
    this.controls.enableDamping = damping
    const target = this.controls.target
    const dist = this.camera.position.distanceTo(target) || 8
    const e = THREE.MathUtils.degToRad(Math.max(-89.5, Math.min(89.5, elevation)))
    // the turn button fixes which way the model faces, so the front stays where it is
    const a = azimuth === undefined ? this.azimuth() : THREE.MathUtils.degToRad(azimuth)
    this.camera.position.set(target.x + dist * Math.cos(e) * Math.sin(a), target.y + dist * Math.sin(e), target.z + dist * Math.cos(e) * Math.cos(a))
    this.camera.lookAt(target)
    this.fit()
  }

  private azimuth() {
    const d = this.camera.position.clone().sub(this.controls.target)
    return Math.atan2(d.x, d.z)
  }

  /** How the model is turned for direction k (0 = facing the camera). */
  private yawFor(k: number) {
    // the camera stays where it is put; each direction turns the character a step further
    return (this.turn * Math.PI) / 2 + (k * 2 * Math.PI) / this.directions
  }

  /** Frame the whole animation, in every direction, inside the square view. */
  fit() {
    if (!this.model) return
    this.measureCentre()
    const pts: THREE.Vector3[] = []
    const dirs = this.directions === 1 ? [0] : Array.from({ length: this.directions }, (_, k) => k)
    const times = this.clip ? Array.from({ length: 12 }, (_, i) => (this.clip!.duration * i) / 12) : [0]
    const box = new THREE.Box3()
    for (const k of dirs) {
      this.pivot.rotation.y = this.yawFor(k)
      for (const t of times) {
        this.pose(t)
        box.setFromObject(this.holder, true)
        const { min, max } = box
        for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) pts.push(new THREE.Vector3(x, y, z))
      }
    }
    const all = new THREE.Box3().setFromPoints(pts)
    const centre = all.getCenter(new THREE.Vector3())
    const offset = this.camera.position.clone().sub(this.controls.target)
    if (offset.lengthSq() < 1e-6) offset.set(0, 0.2, 1)
    this.controls.target.copy(centre)
    this.camera.position.copy(centre).add(offset.setLength(Math.max(offset.length(), 6)))
    this.camera.lookAt(centre)
    this.camera.updateMatrixWorld(true)
    const inv = this.camera.matrixWorldInverse
    let half = 0.1
    let far = 0
    for (const p of pts) {
      const v = p.clone().applyMatrix4(inv)
      half = Math.max(half, Math.abs(v.x - 0), Math.abs(v.y - 0))
      far = Math.max(far, -v.z)
    }
    half *= 1.08 + (this.outline.on ? 0.04 : 0)
    if (this.camera === this.ortho) {
      this.ortho.left = -half
      this.ortho.right = half
      this.ortho.top = half
      this.ortho.bottom = -half
      this.ortho.zoom = 1
      this.ortho.near = 0.01
      this.ortho.far = far + 50
      this.ortho.updateProjectionMatrix()
    } else {
      const radius = all.getBoundingSphere(new THREE.Sphere()).radius
      const dist = (radius * 1.08) / Math.sin(THREE.MathUtils.degToRad(this.persp.fov / 2))
      this.camera.position.copy(centre).add(offset.setLength(dist))
      this.persp.near = 0.01
      this.persp.far = dist * 4
      this.persp.updateProjectionMatrix()
    }
    const r = Math.max(all.max.x - all.min.x, all.max.z - all.min.z) * 0.45
    this.floor.scale.setScalar(Math.max(r, 0.3))
    this.floor.position.set(centre.x, all.min.y + 0.001, centre.z)
    this.controls.update()
  }

  /* ---------------------------------------------------------------- live view */

  resize() {
    const w = this.host.clientWidth || 1
    if (this.pixelSize && this.pixelSize <= 512) {
      this.renderer.setPixelRatio(1)
      this.renderer.setSize(this.pixelSize, this.pixelSize, false)
      this.renderer.domElement.style.imageRendering = 'pixelated'
    } else {
      this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
      this.renderer.setSize(w, w, false)
      this.renderer.domElement.style.imageRendering = 'auto'
    }
    this.persp.aspect = 1
    this.persp.updateProjectionMatrix()
    const buf = this.renderer.domElement
    this.overlay.width = buf.width
    this.overlay.height = buf.height
    this.overlay.style.imageRendering = buf.style.imageRendering
  }

  private loop = () => {
    if (this.disposed) return
    this.raf = requestAnimationFrame(this.loop)
    const dt = this.clock.getDelta()
    if (this.mixer && this.clip) {
      const t = this.playing ? (this.mixer.time + dt * this.speed) % this.clip.duration : this.mixer.time % this.clip.duration
      this.pose(t)
    }
    this.pivot.rotation.y = this.yawFor(this.previewDir)
    this.controls.update()
    this.floor.visible = !this.outline.on && !this.recording // the floor shadow would get an outline too
    const crispView = !!this.pixelSize && this.pixelSize <= 512
    const ol = this.outline
    this.lines.render(this.renderer, this.scene, this.camera, { on: ol.on && ol.inner, width: ol.width, color: ol.color, creases: ol.on && ol.creases }, ol.width * (crispView ? 1 : this.outlineScale), this.grade)
    const gl = this.renderer.domElement
    if (this.outline.on) {
      const o = this.overlay.getContext('2d')!
      o.clearRect(0, 0, this.overlay.width, this.overlay.height)
      const crisp = !!this.pixelSize && this.pixelSize <= 512
      drawOutlined(o, gl, gl.width, gl.height, this.outline.width * (crisp ? 1 : this.outlineScale), this.outline.color, crisp)
      this.overlay.style.display = 'block'
      gl.style.opacity = '0'
    } else if (this.overlay.style.display !== 'none') {
      this.overlay.style.display = 'none'
      gl.style.opacity = '1'
    }
    if (crispView && this.pixelStyle) this.liveLook(gl)
    else this.livePalette = null
    this.onFrame?.()
  }

  /** The pixel-art look on the live preview: the same steps as a recording, with the palette
      picked again every so often from what is on screen (a recording picks one for all frames). */
  private liveLook(gl: HTMLCanvasElement) {
    const style = this.pixelStyle!
    const w = this.overlay.width, h = this.overlay.height
    const o = this.overlay.getContext('2d', { willReadFrequently: true })!
    if (!this.outline.on) {
      o.clearRect(0, 0, w, h)
      o.drawImage(gl, 0, 0)
    }
    const img = o.getImageData(0, 0, w, h)
    prepare(img.data, style.boost)
    if (style.palette === 'auto') {
      if (!this.livePalette || this.livePalette.length > style.colours || this.liveTick++ % 45 === 0) this.livePalette = kmeans(img.data, style.colours)
    } else this.livePalette = paletteFor(style, img.data)
    stylize(img.data, w, h, style, this.livePalette)
    o.putImageData(img, 0, 0)
    this.overlay.style.display = 'block'
    gl.style.opacity = '0'
  }

  /** Forget the live palette, so the next frame picks a fresh one (after a setting changes). */
  refreshLook() {
    this.livePalette = null
  }

  get time() {
    return this.mixer && this.clip ? this.mixer.time % this.clip.duration : 0
  }

  /* ---------------------------------------------------------------- recording */

  async record(o: RecordOptions, progress: (done: number, total: number) => void): Promise<Recording> {
    if (!this.model) throw new Error('Open a model first.')
    const names = DIR_NAMES[o.directions]
    const probe = this.renderer.capabilities.maxTextureSize || 4096
    if (o.size > probe) throw new Error(`This device can draw frames up to ${probe} px.`)
    // smooth mode draws at twice the size and shrinks, for clean edges, while that fits
    const step = o.pixel || o.size * 2 > Math.min(probe, 4096) ? 1 : 2
    const px = o.size * step
    const r = new THREE.WebGLRenderer({ antialias: !o.pixel, alpha: true, preserveDrawingBuffer: true })
    r.setPixelRatio(1)
    r.setSize(px, px, false)
    r.setClearColor(0x000000, 0)
    r.outputColorSpace = THREE.SRGBColorSpace

    // sheet layout: each direction starts a new row; pages hold whole rows
    const cols = Math.max(1, Math.min(o.frames, Math.floor(PAGE / o.size)))
    const rowsPerDir = Math.ceil(o.frames / cols)
    const pageRows = Math.max(1, Math.floor(PAGE / o.size))
    const totalRows = rowsPerDir * names.length
    const pageCount = Math.ceil(totalRows / pageRows)
    const slots: Slot[] = []
    for (let k = 0; k < names.length; k++)
      for (let i = 0; i < o.frames; i++) {
        const row = k * rowsPerDir + Math.floor(i / cols)
        slots.push({ dir: k, i, page: Math.floor(row / pageRows), x: (i % cols) * o.size, y: (row % pageRows) * o.size })
      }
    const pageSizes = Array.from({ length: pageCount }, (_, p) => ({ w: cols * o.size, h: Math.min(pageRows, totalRows - p * pageRows) * o.size }))

    const previewSize = Math.max(16, Math.min(o.size, 256, Math.floor(16384 / o.frames)))
    const preview = document.createElement('canvas')
    preview.width = o.frames * previewSize
    preview.height = names.length * previewSize
    const pctx = preview.getContext('2d')!
    pctx.imageSmoothingEnabled = !o.pixel
    pctx.imageSmoothingQuality = 'high'
    let previewNormal: HTMLCanvasElement | null = null
    let pnctx: CanvasRenderingContext2D | null = null
    if (o.normals) {
      previewNormal = document.createElement('canvas')
      previewNormal.width = preview.width
      previewNormal.height = preview.height
      pnctx = previewNormal.getContext('2d')!
      pnctx.imageSmoothingEnabled = !o.pixel
    }

    const cell = document.createElement('canvas')
    cell.width = cell.height = o.size
    const cellCtx = cell.getContext('2d', { willReadFrequently: o.pixel })!
    const raw = document.createElement('canvas')
    raw.width = raw.height = o.size
    const rawCtx = raw.getContext('2d', { willReadFrequently: o.pixel })!
    const ncell = document.createElement('canvas')
    ncell.width = ncell.height = o.size
    const nctx = ncell.getContext('2d')!
    const normalMat = new THREE.MeshNormalMaterial()
    const linesRec = new LinePass()

    const pages: Blob[] = []
    const normalPages: Blob[] = []
    let page: HTMLCanvasElement | null = null
    let npage: HTMLCanvasElement | null = null
    let pageNo = -1
    const toBlob = (c: HTMLCanvasElement) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('A sheet page could not be saved.'))), 'image/png'))
    const flush = async () => {
      if (page) {
        pages.push(await toBlob(page))
        page.width = page.height = 0
      }
      if (npage) {
        normalPages.push(await toBlob(npage))
        npage.width = npage.height = 0
      }
    }

    const wasPlaying = this.playing
    const keepTime = this.time
    this.playing = false
    this.recording = true
    this.floor.visible = false
    const total = slots.length
    const clipLen = this.clip?.duration ?? 1
    const style = o.pixel ? o.style : null
    let palette: Rgb[] | null = null
    try {
      // one palette for every frame, so colours never flicker: picked from a spread of frames
      if (style && style.palette !== 'none') {
        const picks = Array.from({ length: Math.min(slots.length, 12) }, (_, k) => slots[Math.floor((k * slots.length) / Math.min(slots.length, 12))])
        const parts: Uint8ClampedArray[] = []
        for (const sl of picks) {
          this.pivot.rotation.y = this.yawFor(sl.dir)
          this.pose(this.clip ? (clipLen * sl.i) / o.frames : 0)
          this.scene.overrideMaterial = null
          linesRec.render(r, this.scene, this.camera, { on: o.outline.on && o.outline.inner, width: o.outline.width, color: o.outline.color, creases: o.outline.on && o.outline.creases }, o.outline.width * step, this.grade)
          this.toCell(rawCtx, r.domElement, o)
          parts.push(rawCtx.getImageData(0, 0, o.size, o.size).data)
        }
        const all = new Uint8ClampedArray(parts.reduce((a, b) => a + b.length, 0))
        let at = 0
        for (const p of parts) { all.set(p, at); at += p.length }
        palette = paletteFor(style, all)
      }
      for (let n = 0; n < slots.length; n++) {
        const sl = slots[n]
        if (sl.page !== pageNo) {
          await flush()
          pageNo = sl.page
          page = document.createElement('canvas')
          page.width = pageSizes[pageNo].w
          page.height = pageSizes[pageNo].h
          if (o.normals) {
            npage = document.createElement('canvas')
            npage.width = page.width
            npage.height = page.height
          }
        }
        this.pivot.rotation.y = this.yawFor(sl.dir)
        this.pose(this.clip ? (clipLen * sl.i) / o.frames : 0)

        // colour, with the lines inside the shape if asked
        this.scene.overrideMaterial = null
        linesRec.render(r, this.scene, this.camera, { on: o.outline.on && o.outline.inner, width: o.outline.width, color: o.outline.color, creases: o.outline.on && o.outline.creases }, o.outline.width * step, this.grade)
        this.toCell(rawCtx, r.domElement, o)
        cellCtx.clearRect(0, 0, o.size, o.size)
        if (o.outline.on) drawOutlined(cellCtx, raw, o.size, o.size, o.outline.width, o.outline.color, o.pixel)
        else cellCtx.drawImage(raw, 0, 0)
        if (style) {
          const img = cellCtx.getImageData(0, 0, o.size, o.size)
          stylize(img.data, o.size, o.size, style, palette)
          cellCtx.putImageData(img, 0, 0)
        }
        page!.getContext('2d')!.drawImage(cell, sl.x, sl.y)
        pctx.drawImage(cell, sl.i * previewSize, sl.dir * previewSize, previewSize, previewSize)

        // lighting map: the same silhouette (outline included) with flat normals, then the shape's normals
        if (o.normals && npage && pnctx) {
          this.scene.overrideMaterial = normalMat
          r.render(this.scene, this.camera)
          nctx.globalCompositeOperation = 'source-over'
          nctx.clearRect(0, 0, o.size, o.size)
          nctx.drawImage(cell, 0, 0)
          nctx.globalCompositeOperation = 'source-in'
          nctx.fillStyle = 'rgb(128,128,255)'
          nctx.fillRect(0, 0, o.size, o.size)
          nctx.globalCompositeOperation = 'source-atop'
          nctx.imageSmoothingEnabled = !o.pixel
          nctx.drawImage(r.domElement, 0, 0, o.size, o.size)
          nctx.globalCompositeOperation = 'source-over'
          npage.getContext('2d')!.drawImage(ncell, sl.x, sl.y)
          pnctx.drawImage(ncell, sl.i * previewSize, sl.dir * previewSize, previewSize, previewSize)
        }
        if (n % 2 === 1 || o.size >= 1024) {
          progress(n + 1, total)
          await new Promise((res) => setTimeout(res, 0))
        }
      }
      await flush()
    } finally {
      this.scene.overrideMaterial = null
      normalMat.dispose()
      linesRec.dispose()
      r.dispose()
      r.forceContextLoss()
      this.recording = false
      this.floor.visible = !this.outline.on
      this.playing = wasPlaying
      this.pose(keepTime)
    }
    progress(total, total)
    return {
      size: o.size,
      frames: o.frames,
      directions: names,
      fps: Math.round((o.frames / this.duration) * 100) / 100,
      pages,
      normalPages: o.normals ? normalPages : null,
      pageSizes,
      slots,
      preview,
      previewNormal,
      previewSize,
      palette,
    }
  }

  /** Copy one rendered frame to the frame size; for pixel art, with hard edges. */
  private toCell(ctx: CanvasRenderingContext2D, src: HTMLCanvasElement, o: RecordOptions) {
    const s = o.size
    ctx.clearRect(0, 0, s, s)
    ctx.imageSmoothingEnabled = !o.pixel
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(src, 0, 0, s, s)
    if (!o.pixel) return
    // hard edges and the colour boost here; the palette is applied after the outline
    const img = ctx.getImageData(0, 0, s, s)
    prepare(img.data, !!o.style?.boost)
    ctx.putImageData(img, 0, 0)
  }

  dispose() {
    this.disposed = true
    cancelAnimationFrame(this.raf)
    this.clear()
    this.controls.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.renderer.domElement.remove()
    this.overlay.remove()
    this.lines.dispose()
    this.urls.forEach(URL.revokeObjectURL)
  }
}
