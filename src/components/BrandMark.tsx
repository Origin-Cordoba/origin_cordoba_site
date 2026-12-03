/* The Origin Córdoba mark: a "C" cut out of the same soft cookie shape the sister site
   uses, in plain black and white. Follows the theme (black in light mode, white in dark). */
import { COOKIE } from './Shape'

export default function BrandMark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" className={className}>
      <path d={COOKIE} fill="var(--color-bone)" />
      <path d="M64.1 35.9A20 20 0 1 0 64.1 64.1" fill="none" stroke="var(--color-ink)" strokeWidth="11" strokeLinecap="round" />
    </svg>
  )
}
