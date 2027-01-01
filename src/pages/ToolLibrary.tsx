import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Check, LayoutGrid, Lock, Search, Star, X } from 'lucide-react'
import { categories, categoryBySlug } from '../data/categories'
import { tools, toolsIn } from '../data/tools'
import { SORTS, searchTools, type SortKey } from '../lib/search'
import { usePrefs } from '../lib/prefs'
import PageHeader from '../components/PageHeader'
import Shape from '../components/Shape'
import ToolList from '../components/ToolRow'
import NotFound from './NotFound'
import EmailButton from '../components/EmailButton'

/** The tools library (/tools) and its category pages (/tools/category/<slug>).
    Search and sort live in the address (?q=&sort=) so results can be shared. */
export default function ToolLibrary() {
  const { slug } = useParams()
  const category = slug ? categoryBySlug(slug) : undefined
  const [params, setParams] = useSearchParams()
  const { favourites } = usePrefs()
  // the prerendered page has no query; read the address only after loading so the
  // first render matches it
  const [ready, setReady] = useState(false)
  useEffect(() => setReady(true), [])
  const q = ready ? params.get('q') ?? '' : ''
  const sort = ((ready && params.get('sort')) || 'featured') as SortKey
  const onlyFav = ready && params.get('show') === 'favourites'
  const input = useRef<HTMLInputElement>(null)

  const update = (key: string, value: string | null) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true, preventScrollReset: true })
  }

  const pool = useMemo(() => {
    let list = category ? toolsIn(category.slug) : tools
    if (onlyFav) list = list.filter((t) => favourites.includes(t.slug))
    return list
  }, [category, onlyFav, favourites])
  const results = useMemo(() => searchTools(q, pool, sort), [q, pool, sort])
  const grouped = !category && !q && !onlyFav && sort === 'featured'

  if (slug && !category) {
    return <NotFound title="Category not found" message="There is no tool category at that address." back={{ to: '/tools', label: 'Open the tools library' }} />
  }

  const keep = () => {
    const p = new URLSearchParams()
    if (q) p.set('q', q)
    if (sort !== 'featured') p.set('sort', sort)
    const s = p.toString()
    return s ? `?${s}` : ''
  }

  const countText = q
    ? `${results.length} ${results.length === 1 ? 'tool matches' : 'tools match'} “${q}”`
    : `${results.length} ${results.length === 1 ? 'tool' : 'tools'}`

  const catLink = (to: string, current: boolean, label: string, count: number, Icon: typeof LayoutGrid) => (
    <li key={to} className="flex-none">
      <Link to={`${to}${keep()}`} aria-current={current ? 'page' : undefined} className="pill">
        {current ? <Check className="h-4 w-4" aria-hidden="true" /> : <Icon className="h-4 w-4" aria-hidden="true" />}
        {label}
        <span className="text-xs opacity-70">{count}</span>
      </Link>
    </li>
  )

  return (
    <>
      <PageHeader
        crumbs={category ? [['Home', '/'], ['Tools', '/tools'], [category.name, `/tools/category/${category.slug}`]] : [['Home', '/'], ['Tools', '/tools']]}
        title={category ? category.name : 'Tools library'}
        lead={
          category
            ? category.description
            : `${tools.length} free tools for game makers and anyone working with images. On a computer, hover over a tool to see what goes in and what comes out.`
        }
        aside={
          <div className="card flex max-w-sm items-center gap-4 rounded-[28px] p-5">
            <span className="flex h-12 w-12 flex-none items-center justify-center rounded-full bg-teal-dim text-teal-on">
              <Lock className="h-5 w-5" aria-hidden="true" />
            </span>
            <p className="text-[0.95rem] leading-snug text-bone-dim">
              Every tool runs on your device. No uploads, no sign-up, no watermarks.
            </p>
          </div>
        }
      />

      <div className="page pb-6">
        {/* search, favourites filter and sort */}
        <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative lg:w-[24rem]">
            <label htmlFor="lib-q" className="sr-only">Search {category ? category.name.toLowerCase() : 'tools'}</label>
            <Search className="pointer-events-none absolute left-5 top-1/2 h-5 w-5 -translate-y-1/2 text-bone-dim" aria-hidden="true" />
            <input
              id="lib-q"
              ref={input}
              type="search"
              value={q}
              onChange={(e) => update('q', e.target.value || null)}
              placeholder={category ? `Search ${category.name.toLowerCase()}` : 'Search by name or format'}
              className="field h-14 rounded-full border-transparent bg-ink-raised pl-14 pr-12 text-[1.05rem]"
              autoComplete="off"
            />
            {q && (
              <button
                type="button"
                onClick={() => {
                  update('q', null)
                  input.current?.focus()
                }}
                className="absolute right-2.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-bone-dim hover:bg-ink-sunk hover:text-bone"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
            <button
              type="button"
              aria-pressed={onlyFav}
              onClick={() => update('show', onlyFav ? null : 'favourites')}
              className="pill"
            >
              <Star className="h-4 w-4" fill={onlyFav ? 'currentColor' : 'none'} aria-hidden="true" />
              Favourites
            </button>
            <label className="sr-only" htmlFor="lib-sort">Sort by</label>
            <select
              id="lib-sort"
              value={sort}
              onChange={(e) => update('sort', e.target.value === 'featured' ? null : e.target.value)}
              className="field h-[2.65rem] min-h-0 w-auto cursor-pointer py-0 pl-4 text-sm font-medium"
            >
              {SORTS.map((s) => (
                <option key={s.key} value={s.key}>{s.label}</option>
              ))}
            </select>
          </div>
        </div>

        {/* categories */}
        <nav aria-label="Categories" className="mt-4">
          <ul className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
            {catLink('/tools', !category, 'All tools', tools.length, LayoutGrid)}
            {categories.map((c) => catLink(`/tools/category/${c.slug}`, category?.slug === c.slug, c.name, toolsIn(c.slug).length, c.icon))}
          </ul>
        </nav>

        <p className="mt-5 text-sm text-bone-dim" aria-live="polite">{countText}</p>

        {results.length === 0 ? (
          <div className="card mt-6 flex flex-col gap-6 rounded-[40px] p-8 sm:flex-row sm:items-center sm:p-10">
            <Shape kind="clover" fill="var(--color-rust-dim)" className="h-24 w-24 flex-none" />
            <div className="flex-1">
              <h2 className="subheading">{onlyFav && !favourites.length ? 'No favourites yet' : 'No tools match that yet'}</h2>
              <p className="body mt-2">
                {onlyFav && !favourites.length
                  ? 'Press the star on any tool to keep it here. Favourites are saved in this browser only.'
                  : 'Try a shorter word or a format like PNG or GIF, or tell us what you were looking for.'}
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              {(q || onlyFav) && (
                <button type="button" className="btn btn-outline" onClick={() => setParams(new URLSearchParams(), { replace: true })}>
                  Show all tools
                </button>
              )}
              <EmailButton subject="Tool idea" className="btn btn-primary" align="right">Suggest a tool</EmailButton>
            </div>
          </div>
        ) : grouped ? (
          <div className="mt-6">
            {categories.map((c, i) => {
              const list = results.filter((t) => t.category === c.slug)
              if (!list.length) return null
              const Icon = c.icon
              return (
                <section
                  key={c.slug}
                  aria-labelledby={`g-${c.slug}`}
                  className={`grid gap-8 border-t border-ink-line py-12 lg:grid-cols-[5fr_7fr] lg:items-start lg:gap-14 ${i === categories.length - 1 ? 'border-b' : ''}`}
                >
                  <div className={`accent-${c.accent}`}>
                    <span className="icon-tile h-14 w-14 rounded-[18px]"><Icon className="h-6 w-6" aria-hidden="true" /></span>
                    <h2 id={`g-${c.slug}`} className="subheading mt-5">{c.name}</h2>
                    <p className="body mt-2.5 max-w-[24rem] text-[1.05rem]">{c.short}</p>
                    <p className="mt-4 text-sm font-semibold text-bone-dim">{list.length} {list.length === 1 ? 'tool' : 'tools'}</p>
                    <Link to={`/tools/category/${c.slug}`} className="btn btn-secondary btn-sm mt-5">View category</Link>
                  </div>
                  <ToolList tools={list} accent={c.accent} />
                </section>
              )
            })}
          </div>
        ) : (
          <section aria-label="Results" className="mt-4">
            <ToolList tools={results} accent={category ? category.accent : 'neutral'} as="h2" className="lg:grid lg:grid-cols-2" />
          </section>
        )}

        {category?.guide && (
          <section aria-labelledby="cat-guide" className="mt-14 grid gap-6 lg:grid-cols-[5fr_7fr] lg:gap-14">
            <h2 id="cat-guide" className="heading">Choosing the right tool</h2>
            <div className="space-y-6">
              {category.guide.map((g) => (
                <div key={g.h}>
                  <h3 className="text-lg font-semibold text-bone">{g.h}</h3>
                  <p className="mt-2 leading-relaxed text-bone-dim">{g.p}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {category ? (
          <nav aria-labelledby="other-cats" className="mt-16">
            <h2 id="other-cats" className="text-lg font-semibold">Other categories</h2>
            <ul className="mt-4 flex flex-wrap gap-2">
              {categories.filter((c) => c.slug !== category.slug).map((c) => (
                <li key={c.slug}>
                  <Link to={`/tools/category/${c.slug}`} className="pill">{c.name}</Link>
                </li>
              ))}
              <li><Link to="/tools" className="pill">All tools</Link></li>
            </ul>
          </nav>
        ) : (
          <div className="tone accent-gold mt-20 flex flex-col gap-6 rounded-[40px] p-8 sm:p-12 md:flex-row md:items-center md:justify-between">
            <div className="max-w-xl">
              <h2 className="heading text-[clamp(1.9rem,1.4rem+1.6vw,2.75rem)]">Missing a tool you need?</h2>
              <p className="mt-3 text-[1.05rem] leading-relaxed">
                Tell us what slows you down. If it helps game makers or anyone working with images, we will build it and
                add it here for free.
              </p>
            </div>
            <EmailButton subject="Tool idea" className="btn btn-inverse" align="right">Suggest a tool</EmailButton>
          </div>
        )}
      </div>
    </>
  )
}
