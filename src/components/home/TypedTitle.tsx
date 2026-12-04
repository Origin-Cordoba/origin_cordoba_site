/* The home page title, typed out once when the page opens, with a blinking caret.
   The full title is always in the page for search engines and screen readers, and an
   invisible copy holds its space so nothing moves while it types. `lines` are typed
   one after the other, left aligned in a centred block. */
import { useEffect, useState } from 'react'

export default function TypedTitle({ lines, className = '' }: { lines: string[]; className?: string }) {
  const text = lines.join('\n')
  const [shown, setShown] = useState(text.length)
  const [started, setStarted] = useState(false)
  const [done, setDone] = useState(false)

  useEffect(() => {
    setStarted(true)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setDone(true)
      return
    }
    setShown(0)
    let i = 0
    let timer = 0
    const tick = () => {
      i += 1
      setShown(i)
      if (i < text.length) timer = window.setTimeout(tick, /\s/.test(text[i - 1]) ? 110 : 45 + Math.random() * 45)
      else timer = window.setTimeout(() => setDone(true), 2400)
    }
    timer = window.setTimeout(tick, 350)
    return () => window.clearTimeout(timer)
  }, [text])

  const typed = text.slice(0, shown).split('\n')
  return (
    <h1 className={className}>
      <span className="sr-only">{lines.join(' ')}</span>
      <span aria-hidden="true" className={`relative mx-auto block w-max max-w-full text-left ${started ? '' : 'type-pending'}`}>
        <span className="invisible block">
          {lines.map((l, k) => (
            <span key={k} className="block whitespace-nowrap">{l}</span>
          ))}
        </span>
        <span className="absolute inset-0">
          {typed.map((l, k) => (
            <span key={k} className="block whitespace-nowrap">
              {l}
              {!done && k === typed.length - 1 && <span className="type-caret" />}
            </span>
          ))}
        </span>
      </span>
    </h1>
  )
}
