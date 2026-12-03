import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Pause, Play } from 'lucide-react'
import sheet from '../assets/demo/oldman-sheet.webp'
import info from '../assets/demo/oldman.json'
import { useReducedMotion, useVisible } from '../lib/motion'

const { frames, cols, rows, frameWidth, frameHeight, durations, background, sourceFrames, merged } = info

/** Where frame i sits in the sheet, as CSS background position. */
const pos = (i: number) =>
  `${cols > 1 ? ((i % cols) / (cols - 1)) * 100 : 0}% ${rows > 1 ? (Math.floor(i / cols) / (rows - 1)) * 100 : 0}%`
const bgSize = `${cols * 100}% ${rows * 100}%`

/** A walk cycle made with the Sprite Sheet Maker, played from its sprite sheet.
    Scrub the frames, pause, and switch the original background back on. */
export default function SpriteDemo({ wide = false }: { wide?: boolean }) {
  const [frame, setFrame] = useState(0)
  const [playing, setPlaying] = useState(true)
  const [cutout, setCutout] = useState(true)
  const [loaded, setLoaded] = useState(false)
  const reduced = useReducedMotion()
  const box = useRef<HTMLDivElement>(null)
  const visible = useVisible(box)
  const scrubbing = useRef(false)

  useEffect(() => {
    const img = new Image()
    img.src = sheet
    img.decode().then(() => setLoaded(true), () => setLoaded(true))
  }, [])

  useEffect(() => {
    if (reduced) setPlaying(false)
  }, [reduced])

  // play with each frame's own timing; stop when off screen
  useEffect(() => {
    if (!playing || !visible || !loaded) return
    const t = window.setTimeout(() => setFrame((f) => (f + 1) % frames), durations[frame])
    return () => window.clearTimeout(t)
  }, [playing, visible, loaded, frame])

  const pick = (i: number) => {
    setPlaying(false)
    setFrame(i)
  }
  const fromPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const i = Math.min(frames - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * frames)))
    pick(i)
  }

  return (
    <figure className={`card p-3 ${wide ? 'grid gap-x-8 rounded-[40px] sm:p-5 lg:grid-cols-[1.6fr_1fr] lg:items-center lg:p-6' : ''}`} aria-label="Sprite sheet demo">
      <div
        ref={box}
        className={`relative overflow-hidden rounded-[22px] transition-colors duration-500 ${cutout ? 'checker' : ''} ${wide ? 'lg:row-span-2' : ''}`}
        style={cutout ? undefined : { backgroundColor: background }}
      >
        <div style={{ aspectRatio: `${frameWidth} / ${frameHeight}` }} className="relative">
          {loaded ? (
            <div
              role="img"
              aria-label={`An old man walking, frame ${frame + 1} of ${frames}${cutout ? ', background removed' : ', with the original background'}`}
              className="absolute inset-0"
              style={{ backgroundImage: `url(${sheet})`, backgroundSize: bgSize, backgroundPosition: pos(frame), backgroundRepeat: 'no-repeat' }}
            />
          ) : (
            <div className="skeleton absolute inset-4" />
          )}
        </div>
        <span className="glass glass-strong absolute left-3 top-3 rounded-full px-3 py-1 text-xs font-semibold text-bone">
          Frame {frame + 1} of {frames}
        </span>
      </div>

      <div className={wide ? 'min-w-0 lg:self-end lg:pr-2' : ''}>
        {wide && <h3 className="mt-5 px-1 text-[1.6rem] font-semibold leading-tight lg:mt-0">From a GIF to a sprite sheet</h3>}
      {/* frame strip: click, or drag across it to scrub */}
      <div
        className="mt-3 grid touch-none select-none gap-1"
        style={{ gridTemplateColumns: `repeat(${frames}, minmax(0, 1fr))` }}
        onPointerDown={(e) => {
          scrubbing.current = true
          e.currentTarget.setPointerCapture(e.pointerId)
          fromPointer(e)
        }}
        onPointerMove={(e) => scrubbing.current && fromPointer(e)}
        onPointerUp={() => (scrubbing.current = false)}
        onPointerCancel={() => (scrubbing.current = false)}
      >
        {Array.from({ length: frames }, (_, i) => (
          <button
            key={i}
            type="button"
            tabIndex={i === frame ? 0 : -1}
            aria-label={`Show frame ${i + 1}`}
            aria-pressed={i === frame}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                e.preventDefault()
                const n = (frame + (e.key === 'ArrowRight' ? 1 : frames - 1)) % frames
                pick(n)
                ;(e.currentTarget.parentElement?.children[n] as HTMLElement | undefined)?.focus()
              }
            }}
            className={`rounded-[6px] border-2 transition-colors ${i === frame ? 'border-rust bg-rust-dim' : 'border-transparent bg-ink-sunk hover:border-ink-line-strong'}`}
            style={{ aspectRatio: `${frameWidth} / ${frameHeight}`, ...(loaded ? { backgroundImage: `url(${sheet})`, backgroundSize: bgSize, backgroundPosition: pos(i), backgroundRepeat: 'no-repeat' } : {}) }}
          />
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPlaying((p) => !p)} aria-label={playing ? 'Pause' : 'Play'}>
          {playing ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
          {playing ? 'Pause' : 'Play'}
        </button>
        <button
          type="button"
          role="switch"
          aria-checked={cutout}
          onClick={() => setCutout((c) => !c)}
          className="btn btn-ghost btn-sm"
        >
          <span className={`relative h-5 w-9 flex-none rounded-full transition-colors ${cutout ? 'bg-teal' : 'bg-ink-line-strong'}`} aria-hidden="true">
            <span className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-bone-fixed shadow transition-transform duration-200 ${cutout ? 'translate-x-4' : 'translate-x-0'}`} />
          </span>
          Remove background
        </button>
        <Link to="/tools/sprite-sheet-maker" className="ml-auto inline-flex items-center gap-1.5 px-1 text-sm font-semibold text-rust-glow hover:underline">
          Make your own
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
      </div>
      <figcaption className={`mt-3 px-1 pb-1 text-xs leading-relaxed text-bone-dim ${wide ? 'lg:col-start-2 lg:self-start lg:pr-2 lg:text-sm' : ''}`}>
        A {sourceFrames}-frame GIF through our Sprite Sheet Maker: the loop was found, {merged} repeated frames were merged
        and the background removed, leaving a {frames}-frame sheet.
      </figcaption>
    </figure>
  )
}
