import { Link } from 'react-router-dom'
import { ArrowRight, Lock } from 'lucide-react'
import type { Tool } from '../data/tools'
import FavouriteButton from './FavouriteButton'

/** One tool in a tonal list: icon, name, one line and a favourite star. Hovering or
    focusing it opens a glass card with what the tool takes and gives. */
export function ToolRow({ tool, as: H = 'h3', showFavourite = true }: { tool: Tool; as?: 'h2' | 'h3' | 'h4'; showFavourite?: boolean }) {
  const Icon = tool.icon
  return (
    <li className="tool-row">
      <span className="row-icon">
        <Icon className="h-[22px] w-[22px]" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <H className="flex flex-wrap items-center gap-x-2 text-[1.05rem] font-semibold leading-snug text-current">
          <Link to={`/tools/${tool.slug}`} className="stretched-link">{tool.name}</Link>
          {tool.badge && <span className="rounded-full bg-[var(--color-ink)] px-2 py-0.5 text-[0.7rem] font-semibold text-[var(--color-bone)]">{tool.badge}</span>}
        </H>
        <p className="mt-0.5 text-sm leading-snug opacity-80">{tool.short}</p>
      </div>
      {showFavourite && <FavouriteButton slug={tool.slug} name={tool.name} className="above-link -my-1 hidden sm:inline-flex" />}
      <ArrowRight className="row-arrow h-5 w-5" aria-hidden="true" />
      <div className="tool-tip glass glass-strong" aria-hidden="true">
        <p className="text-[0.95rem]">{tool.peek}</p>
        <dl className="mt-3 grid grid-cols-[2.25rem_1fr] gap-x-2 gap-y-1.5 text-[0.82rem]">
          <dt className="font-semibold text-bone-dim">In</dt>
          <dd>{tool.takes}</dd>
          <dt className="font-semibold text-bone-dim">Out</dt>
          <dd>{tool.gives}</dd>
        </dl>
        <p className="mt-3 flex items-center gap-1.5 border-t border-ink-line pt-2.5 text-xs text-bone-dim">
          <Lock className="h-3.5 w-3.5" aria-hidden="true" />
          Runs in your browser, nothing is uploaded
        </p>
      </div>
    </li>
  )
}

/** A tonal list of tools. `accent` picks the category colour. */
export default function ToolList({ tools, accent, as, className = '' }: { tools: Tool[]; accent: string; as?: 'h2' | 'h3' | 'h4'; className?: string }) {
  return (
    <ul className={`tool-list accent-${accent} ${className}`}>
      {tools.map((t) => (
        <ToolRow key={t.slug} tool={t} as={as} />
      ))}
    </ul>
  )
}
