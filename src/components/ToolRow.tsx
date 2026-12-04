import { Link } from 'react-router-dom'
import { ChevronRight, Lock } from 'lucide-react'
import type { Tool } from '../data/tools'

/** One tool in a grouped list (Android settings style): icon, name and one line.
    Hovering or focusing it opens a glass card with what the tool takes and gives. */
export function ToolRow({ tool, as: H = 'h3' }: { tool: Tool; as?: 'h2' | 'h3' | 'h4' }) {
  const Icon = tool.icon
  return (
    <li className="tool-row">
      <span className="row-icon">
        <Icon className="h-[22px] w-[22px]" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <H className="flex flex-wrap items-center gap-x-2 text-[1.05rem] font-medium leading-snug text-current">
          <Link to={`/tools/${tool.slug}`} className="stretched-link">{tool.name}</Link>
          {tool.badge && <span className="row-badge">{tool.badge}</span>}
        </H>
        <p className="mt-0.5 text-sm leading-snug text-bone-dim">{tool.short}</p>
      </div>
      <ChevronRight className="row-arrow h-5 w-5" aria-hidden="true" />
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

/** A grouped list of tools: rounded at the top and bottom, small corners between.
    `more` adds a last row linking to the rest. `accent` is kept for older callers. */
export default function ToolList({
  tools,
  as,
  more,
  className = '',
}: {
  tools: Tool[]
  accent?: string
  as?: 'h2' | 'h3' | 'h4'
  more?: { to: string; label: string }
  className?: string
}) {
  return (
    <ul className={`tool-list ${className}`}>
      {tools.map((t) => (
        <ToolRow key={t.slug} tool={t} as={as} />
      ))}
      {more && (
        <li className="tool-row tool-row-more">
          <Link to={more.to} className="stretched-link flex-1 text-[0.95rem] font-medium">{more.label}</Link>
          <ChevronRight className="row-arrow h-5 w-5" aria-hidden="true" />
        </li>
      )}
    </ul>
  )
}
