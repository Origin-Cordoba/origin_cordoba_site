import { Link } from 'react-router-dom'
import { ArrowRight, ArrowUpRight, Clock, Star, X } from 'lucide-react'
import { categories } from '../data/categories'
import { games } from '../data/games'
import { categoryOf, toolBySlug, toolsIn, tools, type Tool } from '../data/tools'
import { searchTools } from '../lib/search'
import { clearRecent, usePrefs } from '../lib/prefs'
import GameShowcase from '../components/GameShowcase'
import SpriteDemo from '../components/SpriteDemo'
import ToolList from '../components/ToolRow'
import ToolSearch from '../components/ToolSearch'
import { SISTER, SITE_NAME } from '../site'

/** Favourites and recently used tools. Only this browser knows them, so this appears
    after the page loads and only when there is something to show. */
function YourTools() {
  const { favourites, recent } = usePrefs()
  const fav = favourites.map(toolBySlug).filter(Boolean) as Tool[]
  const rec = recent.filter((s) => !favourites.includes(s)).map(toolBySlug).filter(Boolean).slice(0, 4) as Tool[]
  if (!fav.length && !rec.length) return null
  return (
    <section className="page pb-14 fade-in" aria-labelledby="your-tools">
      <div className="flex items-center justify-between gap-4">
        <h2 id="your-tools" className="text-lg font-semibold">Your tools</h2>
        {rec.length > 0 && (
          <button type="button" onClick={clearRecent} className="btn btn-ghost btn-sm">
            <X className="h-4 w-4" aria-hidden="true" />
            Clear recent
          </button>
        )}
      </div>
      <ul className="mt-4 flex gap-2.5 overflow-x-auto pb-2">
        {[...fav.map((t) => [t, 'fav'] as const), ...rec.map((t) => [t, 'recent'] as const)].map(([t, kind]) => {
          const c = categoryOf(t)
          const Icon = t.icon
          return (
            <li key={t.slug} className="flex-none">
              <Link to={`/tools/${t.slug}`} className={`card hover-card flex items-center gap-3 rounded-full py-2 pl-2 pr-5 accent-${c.accent}`}>
                <span className="icon-tile h-10 w-10"><Icon className="h-[18px] w-[18px]" aria-hidden="true" /></span>
                <span className="font-semibold text-bone">{t.name}</span>
                {kind === 'fav' ? (
                  <Star className="h-4 w-4 text-bone-dim" fill="currentColor" aria-label="Favourite" />
                ) : (
                  <Clock className="h-4 w-4 text-bone-dim" aria-label="Recently used" />
                )}
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** The four categories, as an index beside the title. */
function CategoryIndex() {
  return (
    <nav aria-label="Tool categories" className="card rounded-[36px] p-3 sm:p-4">
      <ul className="space-y-1.5">
        {categories.map((c) => {
          const Icon = c.icon
          const n = toolsIn(c.slug).length
          return (
            <li key={c.slug}>
              <Link to={`/tools/category/${c.slug}`} className={`hover-card group flex items-center gap-4 rounded-[26px] p-3 pr-5 hover:bg-[var(--hover)] accent-${c.accent}`}>
                <span className="icon-tile h-12 w-12 rounded-[16px]"><Icon className="h-5 w-5" aria-hidden="true" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-bone">{c.name}</span>
                  <span className="block truncate text-sm text-bone-dim">{c.short}</span>
                </span>
                <span className="text-sm tabular-nums text-bone-dim">{n}</span>
                <ArrowRight className="h-4 w-4 text-bone-dim transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

export default function Home() {
  return (
    <>
      <section className="page grid grid-cols-[minmax(0,1fr)] items-center gap-10 pb-16 pt-10 sm:pt-16 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:pb-24">
        <div>
          <h1 className="display max-w-[12ch]">Free tools for game makers.</h1>
          <p className="lead mt-6 max-w-[32rem]">
            Sprite sheets, image conversion, app icons and colour, all running in your browser. Nothing is uploaded and
            there is nothing to sign up for.
          </p>
          <div className="mt-9 max-w-[36rem]">
            <ToolSearch />
          </div>
        </div>
        <CategoryIndex />
      </section>

      <YourTools />

      {/* the tools, one row per category */}
      <section className="page" aria-labelledby="tools-heading">
        <div className="flex flex-wrap items-end justify-between gap-x-16 gap-y-6 pb-12" data-reveal>
          <h2 id="tools-heading" className="heading max-w-[13ch]">Everything runs on your device</h2>
          <p className="body max-w-[25rem] text-[1.05rem]">
            Your files never leave your computer, so the tools are fast and private. Hover over a tool for a quick
            look at what it does, or press Ctrl K anywhere to find one.
          </p>
        </div>
        <div className="pb-12" data-reveal>
          <SpriteDemo wide />
        </div>
        {categories.map((c, i) => {
          const list = searchTools('', toolsIn(c.slug))
          const Icon = c.icon
          return (
            <div
              key={c.slug}
              className={`grid gap-8 border-t border-ink-line py-12 lg:grid-cols-[5fr_7fr] lg:items-start lg:gap-14 ${i === categories.length - 1 ? 'border-b' : ''}`}
              data-reveal
            >
              <div className={`accent-${c.accent}`}>
                <span className="icon-tile h-14 w-14 rounded-[18px]"><Icon className="h-6 w-6" aria-hidden="true" /></span>
                <h3 className="subheading mt-5">{c.name}</h3>
                <p className="body mt-2.5 max-w-[24rem] text-[1.05rem]">{c.short}</p>
                <Link to={`/tools/category/${c.slug}`} className="btn btn-secondary btn-sm mt-6">
                  {list.length > 4 ? `Browse all ${list.length} tools` : `Browse ${list.length} tools`}
                </Link>
              </div>
              <ToolList tools={list.slice(0, 4)} accent={c.accent} />
            </div>
          )
        })}
        <p className="mt-8 text-center">
          <Link to="/tools" className="btn btn-primary">
            See all {tools.length} tools
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </p>
      </section>

      {/* the sister site */}
      <section className="page section" aria-labelledby="sister-heading">
        <div className="flex flex-wrap items-end justify-between gap-x-16 gap-y-6 pb-8" data-reveal>
          <div>
            <p className="text-sm font-semibold text-bone-dim">Our sister site</p>
            <h2 id="sister-heading" className="heading mt-2 max-w-[14ch]">Games by {SISTER.name}</h2>
          </div>
          <div className="max-w-[25rem]">
            <p className="body text-[1.05rem]">
              The people behind {SITE_NAME} also make small mobile games. Have a look at what we have made so far.
            </p>
            <a href={SISTER.url} className="btn btn-outline btn-sm mt-5">
              Visit {SISTER.name}
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        </div>
        <div className="grid gap-6" data-reveal>
          {games.map((g) => (
            <GameShowcase key={g.slug} game={g} />
          ))}
        </div>
      </section>
    </>
  )
}
