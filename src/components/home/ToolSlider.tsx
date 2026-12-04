/* The tools slideshow on the home page: an endless loop, the current tool in the middle
   with its neighbours peeking in on both sides (so the last one sits before the first).
   Drag or swipe it, scroll it sideways with two fingers on a trackpad (or Shift and the
   mouse wheel), use the arrows or the keyboard, or let it move on by itself every few
   seconds; it waits while you hover, drag or tab into it, and stays still with reduced
   motion. The loop is three copies of the slides: after moving into the first or last
   copy, it jumps back to the same slide in the middle copy without animating. */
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
  const loop = [...items, ...items, ...items]
  const [pos, setPos] = useState(n) // position in the three copies; the middle copy is n..2n-1
  const [jump, setJump] = useState(false) // true for the silent jump back to the middle copy
  const [viewW, setViewW] = useState(0)
  const [drag, setDrag] = useState<number | null>(null)
  const [hold, setHold] = useState(false)
  const [reduced, setReduced] = useState(true)
  const view = useRef<HTMLDivElement>(null)
  const visible = useVisible(view)
  const start = useRef({ x: 0, y: 0, t: 0, moved: false, axis: '' as '' | 'x' | 'y', down: false })
  const index = ((pos % n) + n) % n

  useEffect(() => setReduced(window.matchMedia('(prefers-reduced-motion: reduce)').matches), [])

  useEffect(() => {
    const el = view.current
    if (!el) return
    const ro = new ResizeObserver(() => setViewW(el.getBoundingClientRect().width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const slideW = Math.round(viewW * (viewW > 900 ? 0.72 : viewW > 560 ? 0.82 : 0.88))

  const step = useCallback(
    (d: number) => {
      setJump(false)
      setPos((p) => {
        const q = p + d
        // many quick clicks could run past the copies: wrap into the middle copy
        return q < 0 || q > 3 * n - 1 ? n + (((q % n) + n) % n) : q
      })
    },
    [n],
  )

  // after the move ends in an outer copy, hop back to the middle copy without animating
  const settle = () => {
    if (pos < n || pos >= 2 * n) {
      setJump(true)
      setPos(n + index)
    }
  }
  useEffect(() => {
    if (!jump) return
    const r = requestAnimationFrame(() => requestAnimationFrame(() => setJump(false)))
    return () => cancelAnimationFrame(r)
  }, [jump])
  // with reduced motion there is no transition to end, so settle straight away
  useEffect(() => {
    if (reduced) settle()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos, reduced])

  // move on by itself
  const paused = hold || drag !== null || !visible || reduced
  useEffect(() => {
    if (paused) return
    const t = window.setTimeout(() => step(1), AUTO_MS)
    return () => window.clearTimeout(t)
  }, [pos, paused, step])

  const onDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return
    start.current = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false, axis: '', down: true }
    setDrag(0)
  }
  const onMove = (e: React.PointerEvent) => {
    if (drag === null || !start.current.down) return
    const dx = e.clientX - start.current.x
    const dy = e.clientY - start.current.y
    if (!start.current.axis && Math.hypot(dx, dy) > 6) {
      start.current.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
      if (start.current.axis === 'x') (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    }
    if (start.current.axis === 'y') {
      start.current.down = false
      return setDrag(null)
    }
    if (start.current.axis === 'x') {
      start.current.moved = true
      setDrag(dx)
    }
  }
  const onUp = () => {
    if (drag === null || !start.current.down) return
    start.current.down = false
    const v = drag / Math.max(1, performance.now() - start.current.t) // px per ms
    if (drag < -slideW * 0.2 || v < -0.45) step(1)
    else if (drag > slideW * 0.2 || v > 0.45) step(-1)
    setDrag(null)
  }

  // sideways scrolling: the slides follow the fingers, then settle on the nearest slide
  // once the scroll stops; a long scroll moves one slide and ignores the rest of its glide
  const wheel = useRef({ off: 0, lock: false, timer: 0 })
  const wheelArgs = useRef({ slideW, step })
  wheelArgs.current = { slideW, step }
  useEffect(() => {
    const el = view.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX
      if (Math.abs(dx) <= Math.abs(e.shiftKey ? 0 : e.deltaY)) return // up and down scrolls the page
      e.preventDefault()
      const w = wheel.current
      const { slideW: sw, step: go } = wheelArgs.current
      const end = () => {
        if (!w.lock && w.off < -sw * 0.2) go(1)
        else if (!w.lock && w.off > sw * 0.2) go(-1)
        w.off = 0
        w.lock = false
        setDrag(null)
      }
      window.clearTimeout(w.timer)
      w.timer = window.setTimeout(end, 160)
      if (w.lock) return
      w.off -= dx * (e.deltaMode === 1 ? 32 : 1)
      if (Math.abs(w.off) > sw * 0.5) {
        go(w.off < 0 ? 1 : -1)
        w.off = 0
        w.lock = true
        setDrag(null)
      } else setDrag(w.off)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      el.removeEventListener('wheel', onWheel)
      window.clearTimeout(wheel.current.timer)
    }
  }, [])

  const x = (viewW - slideW) / 2 - pos * (slideW + GAP) + (drag ?? 0)

  return (
    <div
      className="slider"
      onMouseEnter={() => setHold(true)}
      onMouseLeave={() => setHold(false)}
      onFocus={() => setHold(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setHold(false)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') step(1)
        if (e.key === 'ArrowLeft') step(-1)
      }}
      role="region"
      aria-roledescription="carousel"
      aria-label="Tools in action"
    >
      <div
        ref={view}
        className="relative touch-pan-y select-none"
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
          className="flex"
          onTransitionEnd={(e) => e.target === e.currentTarget && settle()}
          style={{
            gap: GAP,
            transform: `translate3d(${x}px,0,0)`,
            transition: drag !== null || jump || reduced ? 'none' : 'transform 0.8s var(--ease-out)',
            visibility: viewW ? 'visible' : 'hidden',
          }}
        >
          {loop.map(({ tool, Visual, checker }, k) => {
            const Icon = tool.icon
            const active = k === pos
            const near = Math.abs(k - pos) <= 1
            return (
              <article
                key={k}
                className="slide flex-none"
                data-active={active}
                style={{ width: slideW || '72%', ...(jump ? { transition: 'none' } : null) }}
                aria-roledescription="slide"
                aria-label={`${(k % n) + 1} of ${n}: ${tool.name}`}
                aria-hidden={!active}
                onClick={() => !active && step(k - pos)}
              >
                <div className={`slide-media relative ${checker ? 'checker' : ''}`}>
                  {near && <Visual playing={active && visible} />}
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
      </div>

      <div className="mt-6 flex items-center justify-center gap-4">
        <button type="button" className="icon-btn h-11 w-11" onClick={() => step(-1)} aria-label="Previous tool">
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        <div className="flex items-center gap-1.5" role="group" aria-label="Choose a slide">
          {items.map(({ tool }, i) => (
            <button
              key={tool.slug}
              type="button"
              onClick={() => step(i - index)}
              aria-label={`Show ${tool.name}`}
              aria-current={i === index}
              className="slider-dot"
            >
              {i === index && <span key={`${pos}-${paused}`} className="slider-dot-fill" data-paused={paused} style={{ animationDuration: `${AUTO_MS}ms` }} />}
            </button>
          ))}
        </div>
        <button type="button" className="icon-btn h-11 w-11" onClick={() => step(1)} aria-label="Next tool">
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}
