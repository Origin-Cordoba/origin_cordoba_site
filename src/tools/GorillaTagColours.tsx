import { useMemo, useState } from 'react'
import { Check, Copy, Shuffle } from 'lucide-react'

/* Gorilla Tag colours are three numbers from 0 to 9: red, green and blue.  This treats
   each step as a ninth of full brightness (0 = none, 9 = full), so a code maps to
   rgb(v / 9 * 255) per channel, and any colour maps to the nearest step per channel. */

type Rgb = [number, number, number]
type Code = [number, number, number]

const toCode = (c: Rgb): Code => c.map((v) => Math.round((v / 255) * 9)) as Code
const fromCode = (c: Code): Rgb => c.map((v) => Math.round((v / 9) * 255)) as Rgb
const hex = (c: Rgb) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('')

/** Hex (with or without #, 3 or 6 digits), "r, g, b", or any colour name the browser knows. */
function parse(text: string): Rgb | null {
  const t = text.trim()
  if (!t) return null
  const nums = t.match(/^(?:rgb\s*\()?\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*\)?$/i)
  if (nums) {
    const c = nums.slice(1, 4).map(Number)
    return c.every((v) => v <= 255) ? (c as Rgb) : null
  }
  const css = /^[0-9a-f]{3}$|^[0-9a-f]{6}$/i.test(t) ? `#${t}` : t
  const ctx = document.createElement('canvas').getContext('2d')!
  for (const probe of ['#010203', '#040506']) {
    ctx.fillStyle = probe
    ctx.fillStyle = css
    if (ctx.fillStyle === probe) continue
    const v = String(ctx.fillStyle)
    if (v.startsWith('#')) return [parseInt(v.slice(1, 3), 16), parseInt(v.slice(3, 5), 16), parseInt(v.slice(5, 7), 16)]
    const m = v.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/)
    return m ? [+m[1], +m[2], +m[3]] : null
  }
  return null
}

/** A few codes people ask for, as starting points. Names describe the colour the code makes. */
const PRESETS: [string, Code][] = [
  ['Black', [0, 0, 0]],
  ['White', [9, 9, 9]],
  ['Red', [9, 0, 0]],
  ['Orange', [9, 5, 0]],
  ['Yellow', [9, 9, 0]],
  ['Green', [0, 9, 0]],
  ['Dark green', [0, 2, 0]],
  ['Teal', [1, 9, 9]],
  ['Blue', [0, 0, 9]],
  ['Purple', [4, 0, 9]],
  ['Pink', [9, 1, 9]],
  ['Salmon', [7, 4, 3]],
  ['Brown', [4, 2, 1]],
  ['Grey', [5, 5, 5]],
]

const CHANNELS = ['Red', 'Green', 'Blue'] as const

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false)
  return (
    <button
      type="button"
      className="icon-btn h-9 w-9"
      aria-label={`Copy ${label}`}
      onClick={() => {
        navigator.clipboard?.writeText(text).then(() => {
          setDone(true)
          setTimeout(() => setDone(false), 1200)
        })
      }}
    >
      {done ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
    </button>
  )
}

export default function GorillaTagColours() {
  const [code, setCode] = useState<Code>([4, 0, 9])
  const [wanted, setWanted] = useState<Rgb>(fromCode([4, 0, 9]))
  const [text, setText] = useState('#7100ff')
  const [error, setError] = useState('')

  const shown = fromCode(code)
  const exact = hex(shown) === hex(wanted)
  const off = useMemo(() => Math.round(Math.max(...wanted.map((v, i) => Math.abs(v - shown[i])))), [wanted, shown])

  // a colour typed or picked: find the nearest code
  const fromColour = (c: Rgb, typed?: string) => {
    setWanted(c)
    setCode(toCode(c))
    setText(typed ?? hex(c))
    setError('')
  }
  // a code set directly: the wanted colour is what the code makes
  const fromDigits = (c: Code) => {
    setCode(c)
    setWanted(fromCode(c))
    setText(hex(fromCode(c)))
    setError('')
  }

  const codeText = code.join('')

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="card space-y-5 p-4 sm:p-5">
        <div>
          <label className="label" htmlFor="gt-colour">Colour you want</label>
          <div className="flex items-center gap-2">
            <input
              type="color"
              aria-label="Pick a colour"
              value={hex(wanted)}
              onChange={(e) => fromColour(parse(e.target.value)!, e.target.value)}
              className="h-11 w-14 flex-none cursor-pointer rounded-[20px] border border-ink-line bg-ink-raised p-1"
            />
            <input
              id="gt-colour"
              className="field min-w-0 flex-1 font-mono"
              value={text}
              spellCheck={false}
              placeholder="#7100ff, 113 0 255 or purple"
              onChange={(e) => {
                setText(e.target.value)
                const c = parse(e.target.value)
                if (c) {
                  setWanted(c)
                  setCode(toCode(c))
                  setError('')
                } else setError(e.target.value.trim() ? 'Type a hex code like #7100ff, three numbers like 113 0 255, or a colour name.' : '')
              }}
            />
          </div>
          {error && <p className="hint mt-1.5 text-rust-glow" role="alert">{error}</p>}
        </div>

        <div>
          <span className="label">Gorilla Tag code</span>
          <div className="grid gap-3 sm:grid-cols-3">
            {CHANNELS.map((name, i) => (
              <div key={name}>
                <label className="hint flex justify-between" htmlFor={`gt-${name}`}>
                  <span>{name}</span>
                  <strong className="text-bone">{code[i]}</strong>
                </label>
                <input
                  id={`gt-${name}`}
                  type="range"
                  min={0}
                  max={9}
                  step={1}
                  value={code[i]}
                  onChange={(e) => {
                    const next = [...code] as Code
                    next[i] = Number(e.target.value)
                    fromDigits(next)
                  }}
                  className="range"
                />
              </div>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <label className="hint" htmlFor="gt-digits">Or type a code</label>
            <input
              id="gt-digits"
              inputMode="numeric"
              maxLength={3}
              className="field w-24 text-center font-mono text-lg"
              value={codeText}
              onChange={(e) => {
                const d = e.target.value.replace(/\D/g, '').slice(0, 3)
                if (d.length === 3) fromDigits(d.split('').map(Number) as Code)
              }}
            />
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => fromDigits([0, 0, 0].map(() => Math.floor(Math.random() * 10)) as Code)}
            >
              <Shuffle className="h-4 w-4" aria-hidden="true" />
              Random code
            </button>
          </div>
        </div>

        <div>
          <span className="label">Popular codes</span>
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map(([name, c]) => (
              <button key={name} type="button" aria-pressed={codeText === c.join('')} className="pill gap-2 px-3 py-1.5 text-[0.8rem]" onClick={() => fromDigits(c)}>
                <span className="h-3.5 w-3.5 rounded-full border border-ink-line" style={{ background: hex(fromCode(c)) }} aria-hidden="true" />
                {name} <span className="font-mono text-bone-dim">{c.join('')}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="card stick-preview flex flex-col gap-3 p-4 sm:p-5" aria-live="polite">
        <div className="grid grid-cols-2 overflow-hidden rounded-[20px] border border-ink-line">
          <div className="flex aspect-square flex-col justify-end p-2" style={{ background: hex(wanted) }}>
            <span className="w-fit rounded-full bg-ink/80 px-2 py-0.5 text-[0.7rem] font-semibold text-bone">You want</span>
          </div>
          <div className="flex aspect-square flex-col justify-end p-2" style={{ background: hex(shown) }}>
            <span className="w-fit rounded-full bg-ink/80 px-2 py-0.5 text-[0.7rem] font-semibold text-bone">In game</span>
          </div>
        </div>
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="hint">Code to enter</p>
            <p className="font-mono text-4xl font-semibold tracking-[0.2em] text-bone">{codeText}</p>
            <p className="hint">Red {code[0]}, Green {code[1]}, Blue {code[2]}</p>
          </div>
          <CopyButton text={codeText} label="the code" />
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-ink-line pt-3">
          <div>
            <p className="hint">That code's colour</p>
            <p className="font-mono text-bone">{hex(shown)} · rgb({shown.join(', ')})</p>
          </div>
          <CopyButton text={hex(shown)} label="the hex colour" />
        </div>
        <p className="hint">
          {exact
            ? 'This colour can be made exactly.'
            : `Closest match. Gorilla Tag has 10 steps per channel, so this is ${off} out of 255 off on its furthest channel.`}
        </p>
      </div>
    </div>
  )
}
