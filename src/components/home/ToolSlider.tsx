/* The tools slideshow on the home page. Drag or swipe it, use the arrows or the keyboard,
   or let it move on by itself every few seconds (it waits while you hover, drag or tab
   into it, and stays still with reduced motion). With a mouse, a glass bubble follows
   the pointer over it and says what a click or drag will do. */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react'
import { toolBySlug, type Tool } from '../../data/tools'
import { useVisible } from '../../lib/motion'
import { SLIDES } from './slides'

const AUTO_MS = 6000
const GAP = 20

export default function ToolSlider() {
  const items = SLIDES.map((s) => ({ ...s, tool: toolBySlug(s.slug) as Tool })).filter((s) => s.tool)
  const n = items.length
  const [index, setIndex] = useState(0)
  const [slideW, setSlideW] = useState(0)
  const [drag, setDrag] = useState<number | null>(null)
  const [hold, setHold] = useState(false)
  const [reduced, setReduced] = useState(true)
  const view = useRef<HTMLDivElement>(null)
  const bubble = useRef<HTMLDivElement>(null)
  const visible = useVisible(view)
  const start = useRef({ x: 0, y: 0, t: 0, moved: false, axis: '' as '' | 'x' | 'y' })

  const go = useCallback((i: number) => setIndex(((i % n) + n) % n), [n])

  useEffect(() => setReduced(window.matchMedia('(prefers-reduced-motion: reduce)').matches), [])

  // slide width: most of the row, so the next slide peeks in
  useEffect(() => {
    const el = view.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      const w = el.getBoundingClientRect().width
      setSlideW(Math.round(w * (w > 900 ? 0.78 : w > 560 ? 0.86 : 0.9)))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // move on by itself
  const paused = hold || drag !== null || !visible || reduced
  useEffect(() => {
    if (paused) return
    const t = window.setTimeout(() => go(index + 1), AUTO_MS)
    return () => window.clearTimeout(t)
  }, [index, paused, go])

  // the cursor bubble eases after the pointer
  useEffect(() => {
    const el = view.current
    const b = bubble.current
    if (!el || !b || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return
    let raf = 0
    let on = false
    const pos = { x: 0, y: 0 }
    const want = { x: 0, y: 0 }
    const tick = () => {
      pos.x += (want.x - pos.x) * 0.22
      pos.y += (want.y - pos.y) * 0.22
      b.style.transform = `translate(${pos.x}px, ${pos.y}px) translate(-50%, -50%) scale(${on ? 1 : 0})`
      raf = requestAnimationFrame(tick)
    }
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect()
      want.x = e.clientX - r.left
      want.y = e.clientY - r.top
      if (!on) {
        pos.x = want.x
        pos.y = want.y
      }
      on = true
      const overLink = (e.target as Element).closest('a, button')
      b.dataset.mode = overLink ? 'link' : 'drag'
      b.textContent = overLink ? (overLink.tagName === 'A' ? 'Open' : '') : 'Drag'
      b.hidden = !!overLink && overLink.tagName === 'BUTTON'
    }
    const leave = () => (on = false)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerleave', leave)
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerleave', leave)
    }
  }, [])

  const onDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    start.current = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false, axis: '' }
    setDrag(0)
  }
  const onMove = (e: React.PointerEvent) => {
    if (drag === null) return
    const dx = e.clientX - start.current.x
    const dy = e.clientY - start.current.y
    if (!start.current.axis && Math.hypot(dx, dy) > 6) {
      start.current.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
      if (start.current.axis === 'x') (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    }
    if (start.current.axis === 'y') return setDrag(null)
    if (start.current.axis === 'x') {
      start.current.moved = true
      // resist past the ends
      const edge = (index === 0 && dx > 0) || (index === n - 1 && dx < 0)
      setDrag(edge ? dx * 0.35 : dx)
    }
  }
  const onUp = () => {
    if (drag === null) return
    const dt = Math.max(1, performance.now() - start.current.t)
    const v = drag / dt // px per ms
    let next = index
    if (drag < -slideW * 0.2 || v < -0.45) next = index + 1
    else if (drag > slideW * 0.2 || v > 0.45) next = index - 1
    setIndex(Math.max(0, Math.min(n - 1, next)))
    setDrag(null)
  }

  const x = -(index * (slideW + GAP)) + (drag ?? 0)

  return (
    <div
      className="slider"
      onMouseEnter={() => setHold(true)}
      onMouseLeave={() => setHold(false)}
      onFocus={() => setHold(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setHold(false)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') go(index + 1)
        if (e.key === 'ArrowLeft') go(index - 1)
      }}
      role="region"
      aria-roledescription="carousel"
      aria-label="Tools in action"
    >
      <div
        ref={view}
        className="slider-view relative touch-pan-y select-none"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onClickCapture={(e) => {
          if (start.current.moved) {
            e.preventDefault()
            e.stopPropagation()
            start.current.moved = false
          }
        }}
      >
        <div
          className="slider-track flex"
          style={{ gap: GAP, transform: `translate3d(${x}px,0,0)`, transition: drag === null ? 'transform 0.75s var(--ease-out)' : 'none' }}
        >
          {items.map(({ tool, Visual, checker }, i) => {
            const Icon = tool.icon
            const active = i === index
            return (
              <article
                key={tool.slug}
                className="slide flex-none"
                data-active={active}
                style={{ width: slideW || '86%' }}
                aria-roledescription="slide"
                aria-label={`${i + 1} of ${n}: ${tool.name}`}
                aria-hidden={!active}
                onClick={() => !active && go(i)}
              >
                <div className={`slide-media relative ${checker ? 'checker' : ''}`}>
                  <Visual playing={active && visible} />
                  <span className="glass glass-strong absolute bottom-4 left-4 flex h-12 w-12 items-center justify-center rounded-full" aria-hidden="true">
                    <Icon className="h-5 w-5" />
                  </span>
                </div>
                <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 px-6 pb-6 pt-5 sm:px-7">
                  <div className="min-w-0">
                    <h3 className="text-[1.4rem] font-medium leading-tight tracking-tight">{tool.name}</h3>
                    <p className="body mt-1">{tool.short}</p>
                  </div>
                  <Link to={`/tools/${tool.slug}`} tabIndex={active ? 0 : -1} className="btn btn-primary btn-sm" draggable={false}>
                    Open tool
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>
              </article>
            )
          })}
        </div>
        <div ref={bubble} className="cursor-bubble glass glass-strong" aria-hidden="true" />
      </div>

      <div className="mt-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-1.5" role="group" aria-label="Choose a slide">
          {items.map(({ tool }, i) => (
            <button
              key={tool.slug}
              type="button"
              onClick={() => go(i)}
              aria-label={`Show ${tool.name}`}
              aria-current={i === index}
              className="slider-dot"
            >
              {i === index && <span key={`${index}-${paused}`} className="slider-dot-fill" data-paused={paused} style={{ animationDuration: `${AUTO_MS}ms` }} />}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <button type="button" className="icon-btn h-12 w-12" onClick={() => go(index - 1)} aria-label="Previous tool">
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <button type="button" className="icon-btn h-12 w-12" onClick={() => go(index + 1)} aria-label="Next tool">
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  )
}
