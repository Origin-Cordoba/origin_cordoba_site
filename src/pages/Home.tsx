import { Link } from 'react-router-dom'
import { ArrowRight, ArrowUpRight, ChevronRight, Clock, Star, X } from 'lucide-react'
import { categories } from '../data/categories'
import { games } from '../data/games'
import { packs } from '../data/packs'
import PackCard from '../components/PackCard'
import { toolBySlug, toolsIn, tools, type Tool } from '../data/tools'
import { searchTools } from '../lib/search'
import { clearRecent, usePrefs } from '../lib/prefs'
import ToolList from '../components/ToolRow'
import ToolSearch from '../components/ToolSearch'
import ToolPebbles, { PebbleRow } from '../components/home/ToolPebbles'
import TypedTitle from '../components/home/TypedTitle'
import ToolSlider from '../components/home/ToolSlider'
import WordReveal from '../components/home/WordReveal'
import { SISTER, SITE_NAME } from '../site'

/** Favourites and recently used tools. Only this browser knows them, so this appears
    after the page loads and only when there is something to show. */
function YourTools() {
  const { favourites, recent } = usePrefs()
  const fav = favourites.map(toolBySlug).filter(Boolean) as Tool[]
  const rec = recent.filter((s) => !favourites.includes(s)).map(toolBySlug).filter(Boolean).slice(0, 4) as Tool[]
  if (!fav.length && !rec.length) return null
  return (
    <section className="page pb-16 fade-in" aria-labelledby="your-tools">
      <div className="flex items-center justify-between gap-4">
        <h2 id="your-tools" className="label-lg">Your tools</h2>
        {rec.length > 0 && (
          <button type="button" onClick={clearRecent} className="btn btn-ghost btn-sm">
            <X className="h-4 w-4" aria-hidden="true" />
            Clear recent
          </button>
        )}
      </div>
      <ul className="mt-4 flex gap-2.5 overflow-x-auto pb-2">
        {[...fav.map((t) => [t, 'fav'] as const), ...rec.map((t) => [t, 'recent'] as const)].map(([t, kind]) => {
          const Icon = t.icon
          return (
            <li key={t.slug} className="flex-none">
              <Link to={`/tools/${t.slug}`} className="seg hover-card flex items-center gap-3 rounded-full py-2 pl-2 pr-5">
                <span className="row-icon h-10 w-10"><Icon className="h-[18px] w-[18px]" aria-hidden="true" /></span>
                <span className="font-medium text-bone">{t.name}</span>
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

/** Quick links under the search box, like suggestion chips. */
const POPULAR: [string, string][] = [
  ['sprite-sheet-maker', 'Sprite sheets'],
  ['model-to-sprite-sheet', '3D to sprites'],
  ['image-compressor', 'Compress images'],
  ['png-to-jpg', 'PNG to JPG'],
  ['app-icon-generator', 'App icons'],
]

export default function Home() {
  const fish = games[0]
  return (
    <>
      {/* hero: soft shapes holding tools float around the title */}
      <section className="hero relative -mt-[calc(var(--nav-h)+1rem)] flex items-center pb-10 pt-[calc(var(--nav-h)+1.5rem)] sm:min-h-[min(100svh,58rem)] sm:pb-16 sm:pt-[calc(var(--nav-h)+3rem)]">
        <div className="hero-glow pointer-events-none absolute inset-0" aria-hidden="true" />
        <ToolPebbles />
        {/* clicks pass through the empty sides of this block to the shapes behind it */}
        <div className="page pointer-events-none relative text-center [&>*]:pointer-events-auto">
          <PebbleRow />
          <div className="mx-auto w-max max-w-full">
            <TypedTitle lines={['Free tools for', 'game makers.']} className="display" />
          </div>
          <p className="lead mx-auto mt-7 max-w-[34rem]">
            Sprite sheets, 3D to sprites, image conversion, app icons and colour. Everything runs in your browser, and
            nothing is uploaded.
          </p>
          <div className="mx-auto mt-10 max-w-[40rem] text-left">
            <ToolSearch glass />
          </div>
          <ul className="mx-auto mt-5 flex max-w-[44rem] flex-wrap justify-center gap-2" aria-label="Popular tools">
            {POPULAR.map(([slug, label]) => (
              <li key={slug}>
                <Link to={`/tools/${slug}`} className="chip-link">{label}</Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <YourTools />

      {/* the slideshow: real output from the tools */}
      <section className="page" aria-labelledby="slides-heading">
        <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-3 pb-8">
          <h2 id="slides-heading" className="heading max-w-[16ch]">See them at work</h2>
          <p className="body max-w-[24rem]">Every picture here was made with the tools themselves. Drag to look through them.</p>
        </div>
        <ToolSlider />
      </section>

      <section className="page section" aria-label="How the tools work">
        <WordReveal
          className="statement mx-auto max-w-[24ch] text-center"
          text="Every tool runs on your own device. Your files never leave it, so there is nothing to upload, nothing to wait for and nothing to sign up for."
        />
      </section>

      {/* every category, Android settings style */}
      <section className="page" aria-labelledby="tools-heading">
        <div className="flex flex-wrap items-end justify-between gap-4 pb-6">
          <h2 id="tools-heading" className="heading">All {tools.length} tools</h2>
          <Link to="/tools" className="btn btn-outline btn-sm">
            Open the library
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
        <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Categories">
          {categories.map((c) => {
            const Icon = c.icon
            return (
              <li key={c.slug}>
                <Link to={`/tools/category/${c.slug}`} className="cat-tile hover-card">
                  <Icon className="h-6 w-6" aria-hidden="true" />
                  <span className="mt-auto block pt-6 text-[1.1rem] font-medium leading-tight">{c.name}</span>
                  <span className="mt-0.5 block text-sm text-bone-dim">{toolsIn(c.slug).length} tools</span>
                </Link>
              </li>
            )
          })}
        </ul>

        <div className="mt-14 grid gap-x-8 gap-y-12 lg:grid-cols-2">
          {categories.map((c) => {
            const list = searchTools('', toolsIn(c.slug))
            return (
              <div key={c.slug}>
                <h3 className="label-lg px-2 pb-3">{c.name}</h3>
                <ToolList
                  tools={list.slice(0, 4)}
                  accent={c.accent}
                  as="h4"
                  more={list.length > 4 ? { to: `/tools/category/${c.slug}`, label: `See all ${list.length} ${c.name.toLowerCase()}` } : undefined}
                />
              </div>
            )
          })}
        </div>
      </section>

      {/* asset packs: paid packs on the Unity Asset Store, shown off here */}
      <section className="page pt-16 sm:pt-24" aria-labelledby="packs-heading">
        <div className="flex flex-wrap items-end justify-between gap-4 pb-6">
          <h2 id="packs-heading" className="heading max-w-[18ch]">Asset packs, ready to drop in</h2>
          <Link to="/packs" className="btn btn-outline btn-sm">
            All asset packs
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
        <ul className="grid gap-6">
          {packs.map((p) => (
            <li key={p.slug}><PackCard pack={p} /></li>
          ))}
        </ul>
      </section>

      {/* the sister site, as a featured card */}
      <section className="page section" aria-labelledby="sister-heading">
        <h2 id="sister-heading" className="label-lg px-2 pb-3">From our sister site</h2>
        <a href={SISTER.url} target="_blank" rel="noopener" className="feature-card hover-card group block">
          <span className="relative block overflow-hidden">
            <img
              src={fish.cardImage}
              alt="High on Fish, a fishing game by Origin Thulium"
              loading="lazy"
              className="aspect-[2/1] w-full object-cover transition-transform duration-700 ease-[var(--ease-out)] group-hover:scale-[1.03] sm:aspect-[21/8]"
            />
            <span className="glass glass-strong absolute bottom-4 left-4 flex h-12 w-12 items-center justify-center rounded-full" aria-hidden="true">
              <ArrowUpRight className="h-5 w-5" />
            </span>
          </span>
          <span className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2 px-6 pb-6 pt-5 sm:px-7">
            <span className="min-w-0">
              <span className="block text-[1.4rem] font-medium leading-tight tracking-tight">Games by {SISTER.name}</span>
              <span className="body mt-1 block max-w-[40rem]">
                The people behind {SITE_NAME} also make small mobile games, like {fish.title}. Have a look at what they
                have made so far.
              </span>
            </span>
            <span className="inline-flex items-center gap-1 font-medium">
              Visit {SISTER.name}
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </span>
          </span>
        </a>
      </section>
    </>
  )
}
