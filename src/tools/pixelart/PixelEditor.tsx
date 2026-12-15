import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { Eraser, FlipHorizontal2, Grid3x3, PaintBucket, Pencil, Pipette, Redo2, Replace, RotateCcw, Undo2, ZoomIn, ZoomOut, History } from 'lucide-react'
import type { Result } from './engine'
import { CLEAR, pack, type EditLayer } from './edits'

type Tool = 'pencil' | 'eraser' | 'fill' | 'swap' | 'picker' | 'restore'

const TOOLS: { id: Tool; label: string; key: string; tip: string; Icon: typeof Pencil }[] = [
  { id: 'pencil', label: 'Pencil', key: 'B', tip: 'Draw pixels in the chosen colour', Icon: Pencil },
  { id: 'eraser', label: 'Eraser', key: 'E', tip: 'Make pixels see-through', Icon: Eraser },
  { id: 'fill', label: 'Fill', key: 'G', tip: 'Fill a patch of one colour', Icon: PaintBucket },
  { id: 'swap', label: 'Swap colour', key: 'S', tip: 'Change one colour everywhere in the picture', Icon: Replace },
  { id: 'picker', label: 'Pick', key: 'I', tip: 'Take a colour from the picture (or hold Alt and click)', Icon: Pipette },
  { id: 'restore', label: 'Restore', key: 'R', tip: 'Paint back the automatic result', Icon: History },
]

const MAX_ZOOM = 48
const hex = (r: number, g: number, b: number) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')
const rgbOf = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]

/** Pixels on the straight line between two points, so fast strokes have no gaps. */
function line(x0: number, y0: number, x1: number, y1: number) {
  const pts: [number, number][] = []
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0)
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1
  let err = dx + dy
  for (;;) {
    pts.push([x0, y0])
    if (x0 === x1 && y0 === y1) break
    const e2 = 2 * err
    if (e2 >= dy) { err += dy; x0 += sx }
    if (e2 <= dx) { err += dx; y0 += sy }
  }
  return pts
}

/**
 * A small pixel editor over the finished art. Edits go into `layer`; the parent recomposes
 * the art (onChange) and passes it back in as `art`.
 */
export default function PixelEditor({ art, layer, onChange }: { art: Result; layer: EditLayer; onChange: () => void }) {
  const { width: w, height: h } = art
  const [tool, setTool] = useState<Tool>('pencil')
  const [colour, setColour] = useState(() => {
    const c = art.palette[0]
    return c ? hex(c[0], c[1], c[2]) : '#000000'
  })
  const [size, setSize] = useState(1)
  const [mirror, setMirror] = useState(false)
  const [grid, setGrid] = useState(true)
  const [zoom, setZoom] = useState(8)
  const [hover, setHover] = useState<[number, number] | null>(null)
  const [panning, setPanning] = useState(false)

  const view = useRef<HTMLCanvasElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const drawing = useRef<{ last: [number, number] } | null>(null)
  const pan = useRef<{ x: number; y: number; sl: number; st: number } | null>(null)
  const space = useRef(false)
  const anchor = useRef<{ fx: number; fy: number; px: number; py: number } | null>(null)

  // draw the art
  useEffect(() => {
    const c = view.current
    if (!c) return
    c.width = w
    c.height = h
    c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(art.data), w, h), 0, 0)
  }, [art, w, h])

  const fit = useCallback(() => {
    const b = box.current
    if (!b) return
    const z = Math.floor(Math.min((b.clientWidth - 48) / w, (b.clientHeight - 48) / h))
    setZoom(Math.max(1, Math.min(MAX_ZOOM, z)))
  }, [w, h])
  useEffect(fit, [fit])

  // zoom keeping one point still (the pointer, or the middle of the view)
  const zoomTo = useCallback((z: number, clientX?: number, clientY?: number) => {
    const b = box.current
    const nz = Math.max(1, Math.min(MAX_ZOOM, Math.round(z)))
    if (!b || nz === zoom) return
    const r = b.getBoundingClientRect()
    const px = (clientX ?? r.left + r.width / 2) - r.left
    const py = (clientY ?? r.top + r.height / 2) - r.top
    anchor.current = { fx: (b.scrollLeft + px) / b.scrollWidth, fy: (b.scrollTop + py) / b.scrollHeight, px, py }
    setZoom(nz)
  }, [zoom])
  useLayoutEffect(() => {
    const b = box.current, a = anchor.current
    if (!b || !a) return
    b.scrollLeft = a.fx * b.scrollWidth - a.px
    b.scrollTop = a.fy * b.scrollHeight - a.py
    anchor.current = null
  }, [zoom])

  useEffect(() => {
    const b = box.current
    if (!b) return
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      zoomTo(zoom * (e.deltaY < 0 ? 1.25 : 0.8) + (e.deltaY < 0 ? 1 : -1) * (zoom < 4 ? 1 : 0), e.clientX, e.clientY)
    }
    b.addEventListener('wheel', wheel, { passive: false })
    return () => b.removeEventListener('wheel', wheel)
  }, [zoom, zoomTo])

  const at = (e: { clientX: number; clientY: number }): [number, number] | null => {
    const c = view.current
    if (!c) return null
    const r = c.getBoundingClientRect()
    const x = Math.floor(((e.clientX - r.left) / r.width) * w)
    const y = Math.floor(((e.clientY - r.top) / r.height) * h)
    return x >= 0 && y >= 0 && x < w && y < h ? [x, y] : null
  }

  const pixel = (i: number) => {
    const o = i * 4
    const d = art.data
    return d[o + 3] < 128 ? CLEAR : pack(d[o], d[o + 1], d[o + 2], 255)
  }

  const value = (t: Tool) => (t === 'eraser' ? CLEAR : t === 'restore' ? undefined : pack(...rgbOf(colour), 255))

  /** Paint a square of `size` pixels at (x, y), and its mirror image when mirroring. */
  const dab = (x: number, y: number, v: number | undefined) => {
    const o = Math.floor((size - 1) / 2)
    for (let yy = y - o; yy < y - o + size; yy++) {
      for (let xx = x - o; xx < x - o + size; xx++) {
        if (yy < 0 || yy >= h) continue
        if (xx >= 0 && xx < w) layer.set(yy * w + xx, v)
        const mx = w - 1 - xx
        if (mirror && mx >= 0 && mx < w) layer.set(yy * w + mx, v)
      }
    }
  }

  const fill = (x: number, y: number, v: number) => {
    const start = y * w + x
    const target = pixel(start)
    if (target === v) return
    const seen = new Uint8Array(w * h)
    const stack = [start]
    seen[start] = 1
    while (stack.length) {
      const i = stack.pop()!
      layer.set(i, v)
      const px = i % w, py = (i - px) / w
      const next = [px > 0 ? i - 1 : -1, px < w - 1 ? i + 1 : -1, py > 0 ? i - w : -1, py < h - 1 ? i + w : -1]
      for (const n of next) if (n >= 0 && !seen[n] && pixel(n) === target) { seen[n] = 1; stack.push(n) }
    }
  }

  const swap = (x: number, y: number, v: number) => {
    const target = pixel(y * w + x)
    if (target === v) return
    for (let i = 0; i < w * h; i++) if (pixel(i) === target) layer.set(i, v)
  }

  const pick = (x: number, y: number) => {
    const o = (y * w + x) * 4
    if (art.data[o + 3] < 128) return
    setColour(hex(art.data[o], art.data[o + 1], art.data[o + 2]))
  }

  const down = (e: RPointerEvent<HTMLDivElement>) => {
    const b = box.current
    if (e.button === 1 || space.current) {
      if (!b) return
      e.preventDefault()
      pan.current = { x: e.clientX, y: e.clientY, sl: b.scrollLeft, st: b.scrollTop }
      setPanning(true)
      e.currentTarget.setPointerCapture(e.pointerId)
      return
    }
    if (e.button !== 0) return
    const p = at(e)
    if (!p) return
    e.preventDefault()
    if (tool === 'picker' || e.altKey) return pick(...p)
    const v = value(tool)
    if (tool === 'fill' || tool === 'swap') {
      layer.begin()
      if (tool === 'fill') fill(p[0], p[1], v!)
      else swap(p[0], p[1], v!)
      layer.end()
      onChange()
      return
    }
    e.currentTarget.setPointerCapture(e.pointerId)
    layer.begin()
    dab(p[0], p[1], v)
    drawing.current = { last: p }
    onChange()
  }

  const move = (e: RPointerEvent<HTMLDivElement>) => {
    const b = box.current
    if (pan.current && b) {
      b.scrollLeft = pan.current.sl - (e.clientX - pan.current.x)
      b.scrollTop = pan.current.st - (e.clientY - pan.current.y)
      return
    }
    const p = at(e)
    setHover(p)
    if (!drawing.current || !p) return
    const [lx, ly] = drawing.current.last
    if (lx === p[0] && ly === p[1]) return
    const v = value(tool)
    for (const [x, y] of line(lx, ly, p[0], p[1])) dab(x, y, v)
    drawing.current.last = p
    onChange()
  }

  const up = () => {
    if (pan.current) { pan.current = null; setPanning(false) }
    if (drawing.current) { drawing.current = null; layer.end(); onChange() }
  }

  const undo = () => { if (layer.undo()) onChange() }
  const redo = () => { if (layer.redo()) onChange() }

  // keyboard: tool letters, undo/redo, zoom, space to move around
  useEffect(() => {
    const keys: Record<string, Tool> = { b: 'pencil', p: 'pencil', e: 'eraser', g: 'fill', s: 'swap', i: 'picker', r: 'restore' }
    const kd = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      const k = e.key.toLowerCase()
      if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return }
      if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); redo(); return }
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (k === ' ') { if (!space.current) { space.current = true; setPanning(true) } e.preventDefault(); return }
      if (keys[k]) { setTool(keys[k]); return }
      if (k === 'm') setMirror((m) => !m)
      else if (k === '#' || k === 'h') setGrid((g) => !g)
      else if (k === '+' || k === '=') zoomTo(zoom + Math.max(1, Math.round(zoom * 0.25)))
      else if (k === '-') zoomTo(zoom - Math.max(1, Math.round(zoom * 0.2)))
      else if (k === '0') fit()
      else if (k === '[') setSize((s) => Math.max(1, s - 1))
      else if (k === ']') setSize((s) => Math.min(4, s + 1))
    }
    const ku = (e: KeyboardEvent) => { if (e.key === ' ') { space.current = false; if (!pan.current) setPanning(false) } }
    window.addEventListener('keydown', kd)
    window.addEventListener('keyup', ku)
    return () => { window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku) }
  })

  const swatches = art.palette.length <= 64 ? art.palette : art.palette.slice(0, 64)
  const brushy = tool === 'pencil' || tool === 'eraser' || tool === 'restore'
  const cursor = panning ? 'grab' : tool === 'picker' ? 'copy' : 'crosshair'
  const hoverCells: [number, number][] = []
  if (hover && brushy) {
    const o = Math.floor((size - 1) / 2)
    hoverCells.push([hover[0] - o, hover[1] - o])
    if (mirror) hoverCells.push([w - 1 - (hover[0] - o) - (size - 1), hover[1] - o])
  } else if (hover) hoverCells.push(hover)
  const cell = brushy ? size : 1

  const iconBtn = (on: boolean) =>
    `flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-semibold transition-colors ${on ? 'bg-teal-dim text-teal-on' : 'text-bone hover:bg-[var(--hover)]'}`

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {/* tools */}
      <div className="flex flex-wrap items-center gap-1" role="toolbar" aria-label="Editing tools">
        <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Tool">
          {TOOLS.map(({ id, label, key, tip, Icon }) => (
            <button key={id} type="button" role="radio" aria-checked={tool === id} title={`${tip} (${key})`} className={iconBtn(tool === id)} onClick={() => setTool(id)}>
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span className={tool === id ? '' : 'sr-only xl:not-sr-only'}>{label}</span>
            </button>
          ))}
        </div>
        <span className="mx-1 hidden h-6 w-px bg-outline sm:block" aria-hidden="true" />
        <button type="button" className={iconBtn(false)} onClick={undo} disabled={!layer.canUndo} style={{ opacity: layer.canUndo ? 1 : .4 }} title="Undo (Ctrl+Z)" aria-label="Undo">
          <Undo2 className="h-4 w-4" aria-hidden="true" />
        </button>
        <button type="button" className={iconBtn(false)} onClick={redo} disabled={!layer.canRedo} style={{ opacity: layer.canRedo ? 1 : .4 }} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">
          <Redo2 className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* tool options */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <label className="flex items-center gap-2 font-semibold" title="Your colour">
          <input type="color" value={colour} onChange={(e) => setColour(e.target.value)} className="h-8 w-10 cursor-pointer rounded-[8px] border border-outline bg-transparent p-0.5" aria-label="Drawing colour" />
          <span className="font-mono text-xs font-normal text-bone-dim">{colour}</span>
        </label>
        {brushy && (
          <div className="flex items-center gap-2" role="radiogroup" aria-label="Brush size">
            <span className="font-semibold">Size</span>
            {[1, 2, 3, 4].map((s) => (
              <button key={s} type="button" role="radio" aria-checked={size === s} className={`h-8 w-8 rounded-full text-sm font-semibold ${size === s ? 'bg-teal-dim text-teal-on' : 'hover:bg-[var(--hover)]'}`} onClick={() => setSize(s)} title={`${s} × ${s} pixels ([ and ])`}>
                {s}
              </button>
            ))}
          </div>
        )}
        <button type="button" className={iconBtn(mirror)} aria-pressed={mirror} onClick={() => setMirror((m) => !m)} title="Draw both halves at once, mirrored left to right (M)">
          <FlipHorizontal2 className="h-4 w-4" aria-hidden="true" /> Mirror
        </button>
        <button type="button" className={iconBtn(grid)} aria-pressed={grid} onClick={() => setGrid((g) => !g)} title="Show the pixel grid when zoomed in (H)">
          <Grid3x3 className="h-4 w-4" aria-hidden="true" /> Grid
        </button>
      </div>

      {/* colours in the picture */}
      <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Colours in the picture">
        {swatches.map((c) => {
          const hx = hex(c[0], c[1], c[2])
          const on = hx === colour
          return (
            <button
              key={hx}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={hx}
              title={hx}
              onClick={() => { setColour(hx); if (tool === 'eraser' || tool === 'restore' || tool === 'picker') setTool('pencil') }}
              className={`h-6 w-6 rounded-[7px] border ${on ? 'border-bone ring-2 ring-bone ring-offset-1 ring-offset-[var(--color-ink)]' : 'border-outline'}`}
              style={{ background: hx }}
            />
          )
        })}
      </div>

      {/* canvas */}
      <div className="relative min-w-0">
        <div
          ref={box}
          className="checker h-[30rem] max-h-[70vh] touch-none overflow-auto rounded-[20px]"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onPointerLeave={() => setHover(null)}
          onContextMenu={(e) => e.preventDefault()}
          style={{ cursor }}
        >
          <div className="flex min-h-full w-max min-w-full items-center justify-center p-6">
            <div className="relative shrink-0" style={{ width: w * zoom, height: h * zoom }}>
              <canvas ref={view} aria-label="Pixel art being edited" className="block h-full w-full [image-rendering:pixelated]" />
              {grid && zoom >= 6 && (
                <div
                  className="pointer-events-none absolute inset-0"
                  aria-hidden="true"
                  style={{
                    backgroundImage: 'linear-gradient(to right, rgb(128 128 128 / .28) 1px, transparent 1px), linear-gradient(to bottom, rgb(128 128 128 / .28) 1px, transparent 1px)',
                    backgroundSize: `${zoom}px ${zoom}px`,
                  }}
                />
              )}
              {mirror && (
                <div className="pointer-events-none absolute inset-y-0 w-px bg-[#3b82f6]/70" style={{ left: (w * zoom) / 2 }} aria-hidden="true" />
              )}
              {!panning && hoverCells.map(([x, y], k) => (
                <div
                  key={k}
                  className="pointer-events-none absolute outline outline-1 outline-white mix-blend-difference"
                  style={{ left: x * zoom, top: y * zoom, width: cell * zoom, height: cell * zoom }}
                  aria-hidden="true"
                />
              ))}
            </div>
          </div>
        </div>
        <div className="pointer-events-none absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2">
          <div className="pointer-events-auto flex items-center rounded-full border border-outline bg-[var(--color-ink)] text-sm font-semibold shadow-sm">
            <button type="button" className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-[var(--hover)]" onClick={() => zoomTo(zoom - Math.max(1, Math.round(zoom * 0.2)))} aria-label="Zoom out" title="Zoom out (-)">
              <ZoomOut className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="min-w-12 text-center tabular-nums">{zoom}×</span>
            <button type="button" className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-[var(--hover)]" onClick={() => zoomTo(zoom + Math.max(1, Math.round(zoom * 0.25)))} aria-label="Zoom in" title="Zoom in (+)">
              <ZoomIn className="h-4 w-4" aria-hidden="true" />
            </button>
            <button type="button" className="h-8 rounded-full px-3 hover:bg-[var(--hover)]" onClick={fit} title="Fit the picture in view (0)">Fit</button>
          </div>
          {hover && (
            <span className="rounded-full border border-outline bg-[var(--color-ink)] px-3 py-1 text-xs tabular-nums text-bone-dim">
              {hover[0]}, {hover[1]}
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p className="hint m-0">
          Scroll to zoom, hold Space and drag to move around. Alt-click picks a colour. Your edits stay when you change the settings on the right, unless you change the size.
        </p>
        <button
          type="button"
          className="flex items-center gap-1.5 rounded-full px-3 py-1.5 font-semibold hover:bg-[var(--hover)] disabled:opacity-40"
          disabled={!layer.size}
          onClick={() => { layer.clear(); onChange() }}
          title="Go back to the automatic result (can be undone)"
        >
          <RotateCcw className="h-4 w-4" aria-hidden="true" /> Clear edits{layer.size ? ` (${layer.size} px)` : ''}
        </button>
      </div>
    </div>
  )
}
