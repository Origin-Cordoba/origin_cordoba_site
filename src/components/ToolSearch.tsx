import { useId, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, Search } from 'lucide-react'
import { searchTools } from '../lib/search'
import { categoryOf, tools } from '../data/tools'

/** Search box with instant results under it. Enter opens the highlighted tool, or the
    library filtered by the words typed when nothing is highlighted. */
export default function ToolSearch({ autoFocus = false, glass = false }: { autoFocus?: boolean; glass?: boolean }) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const navigate = useNavigate()
  const id = useId()
  const wrap = useRef<HTMLDivElement>(null)
  const results = useMemo(() => (q.trim() ? searchTools(q).slice(0, 6) : []), [q])
  const show = open && q.trim().length > 0

  const go = (to: string) => {
    setOpen(false)
    navigate(to)
  }

  return (
    <div
      ref={wrap}
      className="relative"
      onBlur={(e) => {
        if (!wrap.current?.contains(e.relatedTarget as Node)) setOpen(false)
      }}
    >
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault()
          if (active >= 0 && results[active]) go(`/tools/${results[active].slug}`)
          else go(q.trim() ? `/tools?q=${encodeURIComponent(q.trim())}` : '/tools')
        }}
      >
        <label htmlFor={`${id}-q`} className="sr-only">Search the tools</label>
        <div className={`search-pill flex h-[4.25rem] items-center gap-3 rounded-full py-2 pl-6 pr-2 ${glass ? 'glass glass-strong' : 'bg-ink-raised'}`}>
          <Search className="h-[22px] w-[22px] flex-none text-bone-dim" aria-hidden="true" />
          <input
            id={`${id}-q`}
            value={q}
            autoFocus={autoFocus}
            onChange={(e) => {
              setQ(e.target.value)
              setOpen(true)
              setActive(-1)
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={(e) => {
              if (!results.length) return
              if (e.key === 'ArrowDown') {
                e.preventDefault()
                setActive((a) => (a + 1) % results.length)
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setActive((a) => (a <= 0 ? results.length - 1 : a - 1))
              } else if (e.key === 'Escape') {
                setOpen(false)
              }
            }}
            placeholder={`Search ${tools.length} free tools`}
            className="h-12 min-w-0 flex-1 bg-transparent text-lg text-bone outline-none placeholder:text-bone-dim"
            role="combobox"
            aria-expanded={show}
            aria-controls={`${id}-list`}
            aria-activedescendant={active >= 0 && results[active] ? `${id}-${results[active].slug}` : undefined}
            aria-autocomplete="list"
            autoComplete="off"
            spellCheck={false}
          />
          <button type="submit" className="icon-btn h-[3.25rem] w-[3.25rem] bg-rust text-bone-fixed hover:bg-rust-hover" aria-label="Search">
            <ArrowRight className="h-[22px] w-[22px]" aria-hidden="true" />
          </button>
        </div>
      </form>

      {show && (
        <div className="fade-in glass glass-strong absolute inset-x-0 top-full z-30 mt-2 overflow-hidden rounded-[28px] p-2">
          {results.length ? (
            <ul id={`${id}-list`} role="listbox" aria-label="Matching tools">
              {results.map((t, i) => {
                const c = categoryOf(t)
                const Icon = t.icon
                return (
                  <li key={t.slug} id={`${id}-${t.slug}`} role="option" aria-selected={i === active}>
                    <Link
                      to={`/tools/${t.slug}`}
                      onMouseEnter={() => setActive(i)}
                      onClick={() => setOpen(false)}
                      className={`flex items-center gap-3 rounded-full px-2.5 py-2 accent-${c.accent} ${i === active ? 'bg-ink-raised' : ''}`}
                    >
                      <span className="icon-tile h-10 w-10"><Icon className="h-[18px] w-[18px]" aria-hidden="true" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-bone">{t.name}</span>
                        <span className="block truncate text-xs text-bone-dim">{t.short}</span>
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p id={`${id}-list`} className="px-3 py-3 text-sm text-bone-dim">
              No tool matches yet. Press Enter to search the whole library.
            </p>
          )}
          <Link
            to={`/tools?q=${encodeURIComponent(q.trim())}`}
            onClick={() => setOpen(false)}
            className="mt-1 flex items-center justify-between rounded-full px-4 py-3 text-sm font-medium text-bone-dim hover:bg-ink-raised hover:text-bone"
          >
            See all results in the library
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      )}
    </div>
  )
}
