/* Soft Material 3 Expressive shapes (cookie, clover, burst), drawn as SVG paths. */

function shape(lobes: number, depth: number, sharp = 1, points = 180) {
  let d = ''
  for (let i = 0; i < points; i++) {
    const t = (2 * Math.PI * i) / points
    let c = Math.cos(lobes * t)
    c = Math.sign(c) * Math.abs(c) ** sharp
    const r = 50 * (1 - depth) + 50 * depth * (0.5 + 0.5 * c)
    d += `${i ? 'L' : 'M'}${(50 + r * Math.sin(t)).toFixed(1)} ${(50 - r * Math.cos(t)).toFixed(1)}`
  }
  return d + 'Z'
}

/** The cookie outline on its own, for the logo mark. */
export const COOKIE = shape(9, 0.12)

const PATHS = {
  cookie: shape(9, 0.12),
  clover: shape(4, 0.34, 0.7),
  burst: shape(12, 0.14, 1.4),
  flower: shape(6, 0.22, 0.8),
  soft: shape(5, 0.1),
}

export type ShapeKind = keyof typeof PATHS

/** A decorative shape filled with `fill` (any CSS colour or variable). */
export default function Shape({ kind, fill, className = '', spin = false, reverse = false }: {
  kind: ShapeKind
  fill: string
  className?: string
  spin?: boolean
  reverse?: boolean
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 100 100"
      className={`${spin ? 'spin-slow' : ''} ${className}`}
      style={reverse ? { animationDirection: 'reverse' } : undefined}
    >
      <path d={PATHS[kind]} fill={fill} />
    </svg>
  )
}

/** The two slow shapes behind the top of every page. */
export function BackdropShapes() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[900px] overflow-hidden">
      <Shape kind="cookie" fill="var(--shape-1)" spin className="absolute -left-44 -top-56 h-[560px] w-[560px] opacity-90" />
      <Shape kind="clover" fill="var(--shape-2)" spin reverse className="absolute -right-48 top-[360px] h-[460px] w-[460px] opacity-90" />
    </div>
  )
}
