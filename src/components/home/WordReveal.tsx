/* A statement whose words fill in as it scrolls up the screen: unread words are drawn as
   outlines and fill solid one by one. Black and white only, no grey in between. */
import { useEffect, useRef } from 'react'

export default function WordReveal({ text, className = '' }: { text: string; className?: string }) {
  const box = useRef<HTMLParagraphElement>(null)
  const words = text.split(' ')

  useEffect(() => {
    const el = box.current
    if (!el) return
    const spans = Array.from(el.querySelectorAll<HTMLSpanElement>('[data-w]'))
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      spans.forEach((s) => s.classList.add('word-on'))
      return
    }
    let raf = 0
    const update = () => {
      raf = 0
      const r = el.getBoundingClientRect()
      const vh = window.innerHeight
      // starts filling when the top is 80% down the screen, done at 30%
      const p = Math.min(1, Math.max(0, (vh * 0.8 - r.top) / (vh * 0.5 + r.height * 0.3)))
      const n = Math.round(p * spans.length)
      spans.forEach((s, i) => s.classList.toggle('word-on', i < n))
    }
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [])

  return (
    <p ref={box} className={className}>
      {words.map((w, i) => (
        <span key={i} data-w className="word">
          {w}
          {i < words.length - 1 ? ' ' : ''}
        </span>
      ))}
    </p>
  )
}
