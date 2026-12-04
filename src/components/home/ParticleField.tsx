/* A quiet field of short strokes behind the hero. A ring follows the pointer (with a little
   lag): strokes near the ring grow, turn along it and are pushed outward, so the page
   answers the mouse without getting in the way. Drawn in the text colour only (black on
   white, white on black). With no pointer the ring drifts on its own; with reduced motion
   a single still frame is drawn. Pauses when off screen or in a background tab. */
import { useEffect, useRef } from 'react'

type P = { x: number; y: number; seed: number; s: number; ox: number; oy: number; quiet: boolean }

export default function ParticleField({ className = '' }: { className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const cv = canvas.current
    const host = cv?.parentElement
    if (!cv || !host) return
    const ctx = cv.getContext('2d')
    if (!ctx) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches

    let w = 0
    let h = 0
    let dpr = 1
    let pts: P[] = []
    // areas to keep quiet (the title, text and search box): no idle dots there
    let clear: { l: number; t: number; r: number; b: number }[] = []
    const measureClear = () => {
      const hr = host.getBoundingClientRect()
      clear = Array.from(host.querySelectorAll('[data-particle-clear]')).map((el) => {
        const e = el.getBoundingClientRect()
        return { l: e.left - hr.left - 28, t: e.top - hr.top - 20, r: e.right - hr.left + 28, b: e.bottom - hr.top + 20 }
      })
    }
    let color = '#000'
    const readColor = () => {
      color = getComputedStyle(document.documentElement).getPropertyValue('--color-bone').trim() || '#000'
    }
    readColor()

    // jittered grid: even coverage without a visible grid
    const build = () => {
      const r = host.getBoundingClientRect()
      w = Math.max(1, Math.round(r.width))
      h = Math.max(1, Math.round(r.height))
      dpr = Math.min(2, window.devicePixelRatio || 1)
      cv.width = Math.round(w * dpr)
      cv.height = Math.round(h * dpr)
      cv.style.width = `${w}px`
      cv.style.height = `${h}px`
      const gap = w < 640 ? 34 : 32
      pts = []
      for (let y = gap / 2; y < h; y += gap) {
        for (let x = gap / 2; x < w; x += gap) {
          const seed = Math.random()
          pts.push({ x: x + (Math.random() - 0.5) * gap * 0.9, y: y + (Math.random() - 0.5) * gap * 0.9, seed, s: 0, ox: 0, oy: 0, quiet: false })
        }
      }
      measureClear()
      for (const p of pts) p.quiet = clear.some((c) => p.x > c.l && p.x < c.r && p.y > c.t && p.y < c.b)
    }
    build()

    // the ring: eases toward the pointer, or wanders when there is none
    const ring = { x: w * 0.5, y: h * 0.45 }
    const target = { x: ring.x, y: ring.y }
    let pointer = false
    let lastMove = 0
    const onMove = (e: PointerEvent) => {
      const r = cv.getBoundingClientRect()
      target.x = e.clientX - r.left
      target.y = e.clientY - r.top
      pointer = e.clientY >= r.top - 80 && e.clientY <= r.bottom + 80
      lastMove = performance.now()
    }
    if (fine) window.addEventListener('pointermove', onMove, { passive: true })

    let raf = 0
    let running = false
    let t0 = performance.now()

    const frame = (now: number) => {
      const t = (now - t0) / 1000
      // drift on a slow figure of eight when the pointer is away or still for a while
      if (!pointer || now - lastMove > 6000) {
        target.x = w * (0.5 + 0.28 * Math.sin(t * 0.21))
        target.y = h * (0.48 + 0.2 * Math.sin(t * 0.34 + 1.2))
      }
      ring.x += (target.x - ring.x) * 0.075
      ring.y += (target.y - ring.y) * 0.075

      const R = Math.min(170, Math.max(110, w * 0.11))
      const W = R * 0.22
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      ctx.strokeStyle = color
      ctx.lineCap = 'round'

      // three stroke widths, each drawn as one path
      const paths = [new Path2D(), new Path2D(), new Path2D()]
      for (const p of pts) {
        const dx = p.x - ring.x
        const dy = p.y - ring.y
        const d = Math.hypot(dx, dy) || 1
        const band = Math.exp(-((d - R) * (d - R)) / (2 * W * W)) // 1 on the ring
        const inside = d < R ? 0.25 * (1 - d / R) : 0
        const idle = 0.05 + 0.06 * Math.sin(t * 0.9 + p.seed * 12 + p.x * 0.012 + p.y * 0.017)
        const want = p.quiet ? (reduced ? 0 : band * 0.45) : reduced ? idle : idle + band * 0.9 + inside
        p.s += (want - p.s) * 0.14
        // pushed out along the ring, settling back when it passes
        const push = band * 9
        p.ox += ((dx / d) * push - p.ox) * 0.12
        p.oy += ((dy / d) * push - p.oy) * 0.12
        const wob = reduced ? 0 : 1.6
        const x = p.x + p.ox + Math.sin(t * 0.6 + p.seed * 40) * wob
        const y = p.y + p.oy + Math.cos(t * 0.5 + p.seed * 30) * wob
        // strokes lie along a slow flow, and along the ring where it passes
        const flow = p.seed * 6.283 + Math.sin(t * 0.25 + p.y * 0.008) * 0.6
        const along = Math.atan2(dy, dx) + Math.PI / 2
        const a = flow * (1 - band) + along * band
        if (p.s < 0.015) continue
        const len = 0.4 + p.s * 8
        const hx = (Math.cos(a) * len) / 2
        const hy = (Math.sin(a) * len) / 2
        const bucket = p.s > 0.55 ? 2 : p.s > 0.25 ? 1 : 0
        paths[bucket].moveTo(x - hx, y - hy)
        paths[bucket].lineTo(x + hx, y + hy)
      }
      ;[1.3, 1.8, 2.4].forEach((lw, i) => {
        ctx.lineWidth = lw
        ctx.stroke(paths[i])
      })
    }

    const loop = (now: number) => {
      frame(now)
      raf = requestAnimationFrame(loop)
    }
    const start = () => {
      if (running || reduced) return
      running = true
      raf = requestAnimationFrame(loop)
    }
    const stop = () => {
      running = false
      cancelAnimationFrame(raf)
    }

    if (reduced) frame(performance.now())

    let onScreen = true
    const io = new IntersectionObserver(([e]) => {
      onScreen = e.isIntersecting
      if (onScreen && !document.hidden) start()
      else stop()
    })
    io.observe(cv)
    const onVis = () => (document.hidden || !onScreen ? stop() : start())
    document.addEventListener('visibilitychange', onVis)

    // the clear areas move once the font has loaded
    document.fonts?.ready.then(() => {
      measureClear()
      for (const p of pts) p.quiet = clear.some((c) => p.x > c.l && p.x < c.r && p.y > c.t && p.y < c.b)
    })
    const ro = new ResizeObserver(() => {
      build()
      if (!running) frame(performance.now())
    })
    ro.observe(host)

    // follow the theme
    const mo = new MutationObserver(() => {
      readColor()
      if (!running) frame(performance.now())
    })
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })

    return () => {
      stop()
      io.disconnect()
      ro.disconnect()
      mo.disconnect()
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('pointermove', onMove)
      t0 = 0
    }
  }, [])

  return <canvas ref={canvas} aria-hidden="true" className={`pointer-events-none absolute inset-0 ${className}`} />
}
