/* Soft shapes around the home page title, each holding a tool. They float gently, turn
   very slowly, and drift a little with the mouse (nearer ones more, like layers), and a
   hover lifts one and names it. A cosy way in to the tools; the same tools are also in
   the links under the search box, so these are skipped by keyboards and screen readers.
   With reduced motion they stay still. */
import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { toolBySlug } from '../../data/tools'
import Shape, { type ShapeKind } from '../Shape'

type Pebble = { slug: string; kind: ShapeKind; x: number; y: number; size: number; depth: number; dur: number }

const PEBBLES: Pebble[] = [
  { slug: 'sprite-sheet-maker', kind: 'cookie', x: 10, y: 26, size: 124, depth: 1, dur: 7 },
  { slug: 'colour-palette-extractor', kind: 'flower', x: 20, y: 58, size: 88, depth: 0.55, dur: 8.5 },
  { slug: 'image-compressor', kind: 'clover', x: 8, y: 80, size: 104, depth: 0.8, dur: 6.5 },
  { slug: 'pixel-art-scaler', kind: 'soft', x: 22, y: 19, size: 70, depth: 0.35, dur: 9 },
  { slug: 'model-to-sprite-sheet', kind: 'burst', x: 89, y: 24, size: 118, depth: 0.9, dur: 7.5 },
  { slug: 'app-icon-generator', kind: 'soft', x: 79, y: 54, size: 92, depth: 0.6, dur: 9.5 },
  { slug: 'png-to-jpg', kind: 'cookie', x: 92, y: 78, size: 96, depth: 0.75, dur: 6 },
  { slug: 'sprite-sheet-cutter', kind: 'clover', x: 77, y: 20, size: 68, depth: 0.3, dur: 8 },
]

export default function ToolPebbles() {
  const box = useRef<HTMLDivElement>(null)

  // ease the mouse position into two CSS variables (-1..1 across the hero)
  useEffect(() => {
    const el = box.current
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return
    const want = { x: 0, y: 0 }
    const now = { x: 0, y: 0 }
    let raf = 0
    const tick = () => {
      now.x += (want.x - now.x) * 0.06
      now.y += (want.y - now.y) * 0.06
      el.style.setProperty('--mx', now.x.toFixed(4))
      el.style.setProperty('--my', now.y.toFixed(4))
      raf = Math.abs(want.x - now.x) + Math.abs(want.y - now.y) > 0.001 ? requestAnimationFrame(tick) : 0
    }
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect()
      if (e.clientY > r.bottom + 100) return
      want.x = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1))
      want.y = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1))
      if (!raf) raf = requestAnimationFrame(tick)
    }
    window.addEventListener('pointermove', move, { passive: true })
    return () => {
      window.removeEventListener('pointermove', move)
      cancelAnimationFrame(raf)
    }
  }, [])

  return (
    <div ref={box} className="pebbles pointer-events-none absolute inset-0 hidden lg:block" aria-hidden="true">
      {PEBBLES.map((p, i) => {
        const tool = toolBySlug(p.slug)
        if (!tool) return null
        const Icon = tool.icon
        return (
          <div
            key={p.slug}
            className="pebble-pos absolute"
            style={{ left: `${p.x}%`, top: `${p.y}%`, ['--d' as string]: p.depth, ['--s' as string]: `${p.size}px` }}
          >
            <div className="pebble-float" style={{ animationDuration: `${p.dur}s`, animationDelay: `${-i * 1.3}s` }}>
              <Link to={`/tools/${p.slug}`} tabIndex={-1} className="pebble group pointer-events-auto">
                <span className="pebble-shape absolute inset-0">
                  <Shape kind={p.kind} fill="var(--seg)" spin reverse={i % 2 === 1} className="h-full w-full" />
                </span>
                <Icon className="relative h-[34%] w-[34%]" strokeWidth={1.7} />
                <span className="pebble-label glass glass-strong">{tool.name}</span>
              </Link>
            </div>
          </div>
        )
      })}
    </div>
  )
}

/** On phones and small windows: a short row of the same shapes above the title. */
export function PebbleRow() {
  const row = [PEBBLES[0], PEBBLES[4], PEBBLES[1], PEBBLES[5], PEBBLES[2]]
  return (
    <div className="mb-8 flex justify-center gap-3 lg:hidden" aria-hidden="true">
      {row.map((p, i) => {
        const tool = toolBySlug(p.slug)
        if (!tool) return null
        const Icon = tool.icon
        return (
          <div key={p.slug} className="h-14 w-14 sm:h-16 sm:w-16">
            <div className="pebble-float" style={{ animationDuration: `${p.dur}s`, animationDelay: `${-i * 1.1}s` }}>
              <Link to={`/tools/${p.slug}`} tabIndex={-1} className="pebble">
                <span className="pebble-shape absolute inset-0">
                  <Shape kind={p.kind} fill="var(--seg)" spin reverse={i % 2 === 1} className="h-full w-full" />
                </span>
                <Icon className="relative h-[36%] w-[36%]" strokeWidth={1.8} />
              </Link>
            </div>
          </div>
        )
      })}
    </div>
  )
}
