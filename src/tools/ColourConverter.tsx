import { useMemo, useRef, useState } from 'react'
import { Check, Copy } from 'lucide-react'

type RGBA = { r: number; g: number; b: number; a: number }

/** Read any CSS colour (hex, rgb, hsl, names...) by letting the browser parse it. */
function parse(input: string): RGBA | null {
  const text = input.trim()
  if (!text) return null
  // bare hex without "#"
  const css = /^[0-9a-f]{3,8}$/i.test(text) && [3, 4, 6, 8].includes(text.length) ? `#${text}` : text
  const ctx = document.createElement('canvas').getContext('2d')!
  for (const probe of ['#010203', '#040506']) {
    ctx.fillStyle = probe
    ctx.fillStyle = css
    if (ctx.fillStyle === probe) continue // the browser rejected it
    const v = String(ctx.fillStyle)
    if (v.startsWith('#')) {
      return { r: parseInt(v.slice(1, 3), 16), g: parseInt(v.slice(3, 5), 16), b: parseInt(v.slice(5, 7), 16), a: 1 }
    }
    const m = v.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/)
    if (m) return { r: +m[1], g: +m[2], b: +m[3], a: m[4] !== undefined ? +m[4] : 1 }
    return null
  }
  return null
}

const round = (n: number, d = 0) => Number(n.toFixed(d))
const f3 = (n: number) => (Math.round(n * 1000) / 1000).toString()

function toHsl({ r, g, b }: RGBA) {
  const R = r / 255, G = g / 255, B = b / 255
  const max = Math.max(R, G, B), min = Math.min(R, G, B)
  const l = (max + min) / 2
  let h = 0, s = 0
  if (max !== min) {
    const d = max - min
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    h = max === R ? (G - B) / d + (G < B ? 6 : 0) : max === G ? (B - R) / d + 2 : (R - G) / d + 4
    h *= 60
  }
  return [round(h), round(s * 100), round(l * 100)]
}

function toHsv({ r, g, b }: RGBA) {
  const R = r / 255, G = g / 255, B = b / 255
  const max = Math.max(R, G, B), min = Math.min(R, G, B)
  const d = max - min
  let h = 0
  if (d) h = (max === R ? (G - B) / d + (G < B ? 6 : 0) : max === G ? (B - R) / d + 2 : (R - G) / d + 4) * 60
  return [round(h), round(max ? (d / max) * 100 : 0), round(max * 100)]
}

/** WCAG relative luminance and contrast ratio. */
const lum = ({ r, g, b }: RGBA) => {
  const ch = (v: number) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b)
}
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)

function Row({ label, value }: { label: string; value: string }) {
  const [done, setDone] = useState(false)
  return (
    <div className="flex items-center gap-3 border-b border-ink-line py-3 last:border-0">
      <span className="w-28 flex-none text-sm text-bone-dim">{label}</span>
      <code className="min-w-0 flex-1 truncate font-mono text-[0.95rem] text-bone" title={value}>{value}</code>
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        aria-label={`Copy ${label}`}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value)
            setDone(true)
            window.setTimeout(() => setDone(false), 1300)
          } catch {
            /* clipboard blocked; the value can still be selected */
          }
        }}
      >
        {done ? <Check className="h-4 w-4 text-teal-bright" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
        {done ? 'Copied' : 'Copy'}
      </button>
    </div>
  )
}

export default function ColourConverter() {
  const [text, setText] = useState('#c2622d')
  // while the text is not a valid colour, keep showing the last one that was
  const last = useRef<RGBA>({ r: 194, g: 98, b: 45, a: 1 })
  const parsed = useMemo(() => parse(text), [text])
  if (parsed) last.current = parsed
  const c = parsed ?? last.current

  const hex6 = '#' + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')
  const alpha = c.a < 1
  const hexA = alpha ? hex6 + Math.round(c.a * 255).toString(16).padStart(2, '0') : hex6
  const [h, s, l] = toHsl(c)
  const [hv, sv, vv] = toHsv(c)
  const a = round(c.a, 3)
  const u = [c.r / 255, c.g / 255, c.b / 255].map(f3)
  const L = lum(c)
  const onWhite = contrast(L, 1)
  const onBlack = contrast(L, 0)

  const rows: [string, string][] = [
    ['HEX', hexA],
    ['RGB', alpha ? `rgb(${c.r} ${c.g} ${c.b} / ${a})` : `rgb(${c.r} ${c.g} ${c.b})`],
    ['RGB (older CSS)', alpha ? `rgba(${c.r}, ${c.g}, ${c.b}, ${a})` : `rgb(${c.r}, ${c.g}, ${c.b})`],
    ['HSL', alpha ? `hsl(${h} ${s}% ${l}% / ${a})` : `hsl(${h} ${s}% ${l}%)`],
    ['HSV / HSB', `${hv}°, ${sv}%, ${vv}%`],
    ['Unity (C#)', alpha ? `new Color(${u[0]}f, ${u[1]}f, ${u[2]}f, ${f3(c.a)}f)` : `new Color(${u[0]}f, ${u[1]}f, ${u[2]}f)`],
    ['Godot (GDScript)', alpha ? `Color(${u[0]}, ${u[1]}, ${u[2]}, ${f3(c.a)})` : `Color(${u[0]}, ${u[1]}, ${u[2]})`],
    ['Godot (hex)', `Color("${hexA}")`],
  ]

  return (
    <div className="grid gap-4 lg:grid-cols-[20rem_1fr]">
      <div className="card flex min-w-0 flex-col gap-4 p-5">
        <div className="checker overflow-hidden rounded-[24px]">
          <div className="h-40 transition-colors duration-200" style={{ background: `rgba(${c.r}, ${c.g}, ${c.b}, ${c.a})` }} />
        </div>
        <div>
          <label className="label" htmlFor="colour-in">Colour</label>
          <div className="flex gap-2">
            <input
              id="colour-in"
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="field font-mono"
              spellCheck={false}
              autoComplete="off"
              aria-invalid={!parsed && text.trim() !== ''}
              aria-describedby="colour-help"
            />
            <input
              type="color"
              value={hex6}
              onChange={(e) => setText(e.target.value)}
              aria-label="Pick a colour"
              className="h-11 w-14 flex-none cursor-pointer rounded-[20px] border border-ink-line bg-ink-raised p-1"
            />
          </div>
          <p id="colour-help" className={`mt-2 text-sm ${!parsed && text.trim() ? 'text-rust-glow' : 'text-bone-dim'}`}>
            {!parsed && text.trim() ? 'Not a colour yet. Try #ff8800, rgb(255 136 0) or hsl(32 100% 50%).' : 'HEX, RGB, HSL or a colour name.'}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 text-sm">
          {[
            ['On white', onWhite, '#ffffff'],
            ['On black', onBlack, '#000000'],
          ].map(([label, ratio, bg]) => (
            <div key={label as string} className="rounded-[20px] border border-ink-line p-3" style={{ background: bg as string }}>
              <p className="font-semibold" style={{ color: hex6 }}>Aa text</p>
              <p className="mt-1 text-xs" style={{ color: bg === '#ffffff' ? '#1f1b16' : '#ece6da' }}>
                {label}: {(ratio as number).toFixed(2)}:1{' '}
                {(ratio as number) >= 4.5 ? 'passes AA' : (ratio as number) >= 3 ? 'AA large only' : 'too low'}
              </p>
            </div>
          ))}
        </div>
      </div>
      <div className="card min-w-0 px-5 py-2">
        {rows.map(([label, value]) => (
          <Row key={label} label={label} value={value} />
        ))}
      </div>
    </div>
  )
}
