/* Lines inside the character: wherever one part is in front of another (an arm across
   the body, one leg in front of the other) or two separate parts meet, a line is drawn
   along the edge. Works on the graphics card, from the depth of each pixel and an id for
   each part, so it is fast enough for the live preview and for 4K frames. */
import * as THREE from 'three'

const vertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`

const fragment = /* glsl */ `
#include <packing>
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform sampler2D tId;
uniform sampler2D tNormal;
uniform vec2 texel;
uniform float width;
uniform vec3 lineColor;
uniform float depthGap;
uniform float creaseCos;
uniform bool creases;
uniform bool lines;
uniform bool inner;
uniform float near;
uniform float far;
uniform bool ortho;
uniform float saturation;
uniform float contrast;
uniform float brightness;
uniform float hue;
varying vec2 vUv;

// colour grading, in roughly the gamma space people judge colours in
vec3 grade(vec3 lin) {
  vec3 g = pow(max(lin, 0.0), vec3(1.0 / 2.2));
  g *= brightness;
  g = (g - 0.5) * contrast + 0.5;
  if (hue != 0.0) {
    const vec3 k = vec3(0.57735);
    float ca = cos(hue);
    g = g * ca + cross(k, g) * sin(hue) + k * dot(k, g) * (1.0 - ca);
  }
  float l = dot(g, vec3(0.2126, 0.7152, 0.0722));
  g = mix(vec3(l), g, saturation);
  return pow(clamp(g, 0.0, 1.0), vec3(2.2));
}

float viewZ(vec2 uv) {
  float d = texture2D(tDepth, uv).x;
  return ortho ? orthographicDepthToViewZ(d, near, far) : perspectiveDepthToViewZ(d, near, far);
}

void main() {
  vec4 c = texture2D(tColor, vUv);
  if (c.a > 0.0) c.rgb = grade(c.rgb / c.a) * c.a;
  bool edge = false;
  if (lines && c.a > 0.5) {
    float z = viewZ(vUv);
    vec3 id = texture2D(tId, vUv).rgb;
    vec3 n = texture2D(tNormal, vUv).xyz * 2.0 - 1.0;
    for (int i = 1; i <= 16; i++) {
      if (float(i) > width + 0.01) break;
      for (int k = 0; k < 8; k++) {
        vec2 d = k == 0 ? vec2(1.0, 0.0) : k == 1 ? vec2(-1.0, 0.0) : k == 2 ? vec2(0.0, 1.0) : k == 3 ? vec2(0.0, -1.0)
               : k == 4 ? vec2(0.7071, 0.7071) : k == 5 ? vec2(-0.7071, 0.7071) : k == 6 ? vec2(0.7071, -0.7071) : vec2(-0.7071, -0.7071);
        vec2 uv = vUv + d * float(i) * texel;
        if (texture2D(tColor, uv).a < 0.5) continue; // the outside edge is the outline's job
        float zn = viewZ(uv);
        // a nearer part next to this pixel: draw the line on the far side of its edge
        if (inner && zn - z > depthGap) { edge = true; break; }
        // two separate parts meeting at about the same depth
        if (inner && zn >= z && distance(texture2D(tId, uv).rgb, id) > 0.02) { edge = true; break; }
        if (creases && zn >= z) {
          vec3 nn = texture2D(tNormal, uv).xyz * 2.0 - 1.0;
          if (dot(normalize(n), normalize(nn)) < creaseCos) { edge = true; break; }
        }
      }
      if (edge) break;
    }
  }
  gl_FragColor = edge ? vec4(lineColor, 1.0) : c;
  #include <colorspace_fragment>
}`

export type LineOptions = { on: boolean; width: number; color: string; creases: boolean }
export type Grade = { saturation: number; contrast: number; brightness: number; hue: number }
export const NO_GRADE: Grade = { saturation: 1, contrast: 1, brightness: 1, hue: 0 }

/** One per renderer: renders the scene with lines and draws the result to the canvas. */
export class LinePass {
  private colorRT: THREE.WebGLRenderTarget
  private idRT: THREE.WebGLRenderTarget
  private normalRT: THREE.WebGLRenderTarget
  private quad: THREE.Mesh
  private post = new THREE.Scene()
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private mat: THREE.ShaderMaterial
  private normalMat = new THREE.MeshNormalMaterial()
  private ids = new Map<THREE.Mesh, THREE.MeshBasicMaterial>()

  constructor() {
    const opts = { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }
    this.colorRT = new THREE.WebGLRenderTarget(1, 1, opts)
    this.colorRT.depthTexture = new THREE.DepthTexture(1, 1, THREE.FloatType)
    this.idRT = new THREE.WebGLRenderTarget(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })
    this.normalRT = new THREE.WebGLRenderTarget(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })
    this.mat = new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tColor: { value: this.colorRT.texture },
        tDepth: { value: this.colorRT.depthTexture },
        tId: { value: this.idRT.texture },
        tNormal: { value: this.normalRT.texture },
        texel: { value: new THREE.Vector2(1, 1) },
        width: { value: 2 },
        lineColor: { value: new THREE.Color() },
        depthGap: { value: 0.06 },
        creaseCos: { value: 0.35 },
        creases: { value: false },
        lines: { value: true },
        inner: { value: true },
        near: { value: 0.01 },
        far: { value: 100 },
        ortho: { value: true },
        saturation: { value: 1 },
        contrast: { value: 1 },
        brightness: { value: 1 },
        hue: { value: 0 },
      },
    })
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat)
    this.quad.frustumCulled = false
    this.post.add(this.quad)
  }

  private size(w: number, h: number) {
    if (this.colorRT.width === w && this.colorRT.height === h) return
    this.colorRT.setSize(w, h)
    this.idRT.setSize(w, h)
    this.normalRT.setSize(w, h)
    ;(this.mat.uniforms.texel.value as THREE.Vector2).set(1 / w, 1 / h)
  }

  /** A flat colour per mesh, so the edges between separate parts can be found. */
  private idMaterial(mesh: THREE.Mesh) {
    let m = this.ids.get(mesh)
    if (!m) {
      const n = this.ids.size + 1
      m = new THREE.MeshBasicMaterial({ color: new THREE.Color(((n * 97) % 255) / 255, ((n * 57) % 255) / 255, ((n * 31) % 255) / 255) })
      this.ids.set(mesh, m)
    }
    return m
  }

  /** Render the scene, colour graded and with inner lines if asked, into the renderer's
      own canvas. `width` is in pixels of that canvas; `scale` is the model's size in world units. */
  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, o: LineOptions, width: number, grade: Grade = NO_GRADE, scale = 2) {
    const buf = renderer.getDrawingBufferSize(new THREE.Vector2())
    this.size(buf.x, buf.y)
    const keepTarget = renderer.getRenderTarget()
    const keepOverride = scene.overrideMaterial

    renderer.setRenderTarget(this.colorRT)
    renderer.clear()
    renderer.render(scene, camera)

    // part ids (only needed for the lines)
    if (o.on) {
      const swapped: [THREE.Mesh, THREE.Material | THREE.Material[]][] = []
      scene.traverse((obj) => {
        const m = obj as THREE.Mesh
        if (m.isMesh && m.visible) {
          swapped.push([m, m.material])
          m.material = this.idMaterial(m)
        }
      })
      renderer.setRenderTarget(this.idRT)
      renderer.clear()
      renderer.render(scene, camera)
      for (const [m, mat] of swapped) m.material = mat
    }

    if (o.creases) {
      scene.overrideMaterial = this.normalMat
      renderer.setRenderTarget(this.normalRT)
      renderer.clear()
      renderer.render(scene, camera)
      scene.overrideMaterial = keepOverride
    }

    const u = this.mat.uniforms
    const cam = camera as THREE.OrthographicCamera & THREE.PerspectiveCamera
    u.width.value = Math.max(1, Math.min(16, width))
    ;(u.lineColor.value as THREE.Color).set(o.color)
    u.depthGap.value = 0.04 * scale
    u.creases.value = o.creases
    u.lines.value = o.on || o.creases
    u.inner.value = o.on
    u.saturation.value = grade.saturation
    u.contrast.value = grade.contrast
    u.brightness.value = grade.brightness
    u.hue.value = (grade.hue * Math.PI) / 180
    u.near.value = cam.near
    u.far.value = cam.far
    u.ortho.value = !!cam.isOrthographicCamera
    renderer.setRenderTarget(keepTarget)
    renderer.clear()
    renderer.render(this.post, this.cam)
  }

  dispose() {
    this.colorRT.depthTexture?.dispose()
    this.colorRT.dispose()
    this.idRT.dispose()
    this.normalRT.dispose()
    this.mat.dispose()
    this.normalMat.dispose()
    this.ids.forEach((m) => m.dispose())
  }
}
