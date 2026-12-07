import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowDown, ArrowRight, Check, ChevronLeft, ChevronRight, ExternalLink, Plus } from 'lucide-react'
import Breadcrumbs from '../components/Breadcrumbs'
import Shape from '../components/Shape'
import { packBySlug, type Pack } from '../data/packs'
import NotFound from './NotFound'

/** The button that leaves the site for the store, where the pack is bought and downloaded. */
function GetPack({ pack, className = 'btn btn-primary' }: { pack: Pack; className?: string }) {
  return (
    <a href={pack.store.url} target="_blank" rel="noopener" className={className}>
      Get the pack
      <ExternalLink className="h-4 w-4" aria-hidden="true" />
    </a>
  )
}

/** Pick a tank, see it standing still or firing its special. */
function TankPicker({ pack }: { pack: Pack }) {
  const [index, setIndex] = useState(0)
  const [firing, setFiring] = useState(false)
  const v = pack.variants[index]
  const n = pack.variants.length
  const step = (d: number) => setIndex((i) => (i + d + n) % n)

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Choose a tank">
          {pack.variants.map((t, i) => (
            <button key={t.name} type="button" className="pill" aria-pressed={i === index} onClick={() => setIndex(i)}>
              <span className="h-3 w-3 rounded-full" style={{ background: t.colour }} aria-hidden="true" />
              {t.name}
            </button>
          ))}
        </div>
        <div className="seg flex rounded-full p-1" role="group" aria-label="Show the tank">
          {[false, true].map((f) => (
            <button
              key={String(f)}
              type="button"
              aria-pressed={firing === f}
              onClick={() => setFiring(f)}
              className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${firing === f ? 'bg-bone text-ink' : 'text-bone-dim hover:text-bone'}`}
            >
              {f ? 'Firing' : 'Standing'}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5 grid gap-3 lg:grid-cols-[8fr_4fr]">
        <div className="relative overflow-hidden rounded-[36px] bg-ink-raised">
          {/* both pictures of the tank stay loaded, so switching is a quick cross-fade */}
          <div key={v.name} className="fade-in relative aspect-video">
            {[v.still, v.firing].map((src, i) => (
              <img
                key={src}
                src={src}
                alt={i === 0 ? `The ${v.name} tank` : `The ${v.name} tank firing its ${v.special.toLowerCase()}`}
                loading="lazy"
                decoding="async"
                width={1600}
                height={900}
                className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${(i === 1) === firing ? 'opacity-100' : 'opacity-0'}`}
              />
            ))}
          </div>
          <div className="absolute bottom-4 right-4 flex gap-2">
            <button type="button" onClick={() => step(-1)} className="icon-btn glass glass-strong" aria-label="Previous tank">
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <button type="button" onClick={() => step(1)} className="icon-btn glass glass-strong" aria-label="Next tank">
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="card flex flex-col p-7 sm:p-8" aria-live="polite">
          <span className="relative flex h-16 w-16 items-center justify-center">
            <Shape kind="cookie" fill={v.colour} spin className="absolute inset-0 h-full w-full opacity-90" />
            <span className="relative text-lg font-semibold text-[#1c1b19]">{index + 1}</span>
          </span>
          <h3 className="mt-5 text-[2rem] font-semibold leading-none tracking-tight">{v.name}</h3>
          <p className="mt-3 flex flex-wrap gap-2">
            <span className="chip bg-ink">Machine gun</span>
            <span className="chip bg-ink">Special: {v.special}</span>
          </p>
          <p className="body mt-4 text-[1.05rem]">{v.blurb}</p>
          <button type="button" onClick={() => setFiring((f) => !f)} className="btn btn-outline btn-sm mt-auto self-start bg-ink">
            {firing ? 'Show it standing' : `See the ${v.special.toLowerCase()}`}
          </button>
        </div>
      </div>
    </div>
  )
}

/** One page per asset pack: a big cover, the tanks to flick through, what is inside, and the store link. */
export default function PackPage() {
  const { slug } = useParams()
  const pack = packBySlug(slug)

  if (!pack) {
    return <NotFound title="Pack not found" message="There is no asset pack at that address." back={{ to: '/packs', label: 'See all asset packs' }} />
  }

  return (
    <>
      <section className="page pb-6 pt-10 sm:pt-14">
        <Breadcrumbs items={[['Home', '/'], ['Asset packs', '/packs'], [pack.name, `/packs/${pack.slug}`]]} />

        {/* the cover, with the title on a glass panel that overlaps its bottom edge and the numbers beside it */}
        <article className="mt-6 overflow-hidden rounded-[44px] bg-ink-raised">
          <img
            src={pack.cover}
            srcSet={`${pack.coverSmall} 768w, ${pack.cover} 2400w`}
            sizes="(min-width: 1216px) 1168px, 100vw"
            alt={`The ${pack.variants.length} tanks of ${pack.name} lined up in the grass`}
            fetchPriority="high"
            decoding="async"
            width={2400}
            height={1350}
            className="aspect-[4/3] w-full object-cover sm:aspect-[2/1]"
          />
          <div className="relative -mt-14 flex flex-col gap-3 p-3 sm:-mt-28 sm:p-6 lg:flex-row lg:items-end">
            <div className="glass glass-strong w-full rounded-[32px] p-6 sm:p-8 lg:max-w-[38rem]">
              <span className="chip bg-ink">Asset pack for {pack.engine}</span>
              <h1 className="mt-4 text-[clamp(2.75rem,2rem+3vw,4rem)] font-semibold leading-[0.95] tracking-tight">{pack.name}</h1>
              <p className="mt-3 text-[1.15rem] leading-relaxed text-bone">{pack.tagline}</p>
              <p className="body mt-2 text-[0.98rem]">{pack.description}</p>
              <div className="mt-6 flex flex-wrap gap-3">
                <GetPack pack={pack} />
                <a href="#tanks" className="btn btn-outline bg-ink">
                  Meet the tanks
                  <ArrowDown className="h-4 w-4" aria-hidden="true" />
                </a>
              </div>
              <p className="mt-4 text-xs text-bone-dim">Sold and downloaded on the {pack.store.name}.</p>
            </div>
            <ul className="grid flex-1 grid-cols-2 gap-3" aria-label="In numbers">
              {pack.stats.map(([num, label]) => (
                <li key={label} className="flex flex-col rounded-[28px] bg-ink px-6 py-5">
                  <span className="text-[2.75rem] font-semibold leading-none tracking-tight">{num}</span>
                  <span className="mt-2 text-bone-dim">{label}</span>
                </li>
              ))}
            </ul>
          </div>
        </article>

        <ul className="mt-5 flex flex-wrap gap-2" aria-label="At a glance">
          {pack.facts.map((f) => (
            <li key={f} className="chip">
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              {f}
            </li>
          ))}
        </ul>
      </section>

      <div className="page">
        <section id="tanks" aria-labelledby="tanks-heading" className="pt-16 sm:pt-24">
          <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-3 pb-8">
            <h2 id="tanks-heading" className="heading max-w-[16ch]">Meet the tanks</h2>
            <p className="body max-w-[26rem]">Every tank has a machine gun and its own special weapon. Pick one, then see it fire. Every picture is from Unity.</p>
          </div>
          <TankPicker pack={pack} />
        </section>

        <section aria-labelledby="inside-heading" className="pt-16 sm:pt-24">
          <h2 id="inside-heading" className="heading">What you get</h2>
          <dl className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {pack.features.map(([name, text]) => (
              <div key={name} className="cat-tile min-h-0">
                <dt className="text-xl font-medium tracking-tight">{name}</dt>
                <dd className="body mt-2">{text}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="gallery-heading" className="pt-16 sm:pt-24">
          <h2 id="gallery-heading" className="heading">More from the arena</h2>
          <ul className="mt-8 grid gap-3 sm:grid-cols-2">
            {pack.gallery.map((g) => (
              <li key={g.src}>
                <a href={g.src} target="_blank" rel="noopener" className="group block overflow-hidden rounded-[32px] bg-ink-raised" aria-label={`${g.alt} (opens the full picture)`}>
                  <img
                    src={g.src}
                    alt={g.alt}
                    loading="lazy"
                    decoding="async"
                    width={1600}
                    height={900}
                    className="aspect-video w-full object-cover transition-transform duration-700 ease-[var(--ease-out)] group-hover:scale-[1.03]"
                  />
                </a>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="specs-heading" className="grid gap-8 pt-16 sm:pt-24 lg:grid-cols-[5fr_7fr] lg:gap-14">
          <div>
            <h2 id="specs-heading" className="heading">Inside the pack</h2>
            <p className="body mt-4 text-[1.05rem]">Everything sits in one FantasyTanks folder, with the models, prefabs, scripts and sounds each in their own place.</p>
          </div>
          <dl className="seg-group">
            {pack.specs.map(([k, val]) => (
              <div key={k} className="seg-row flex-wrap justify-between gap-x-6 gap-y-1 px-6 py-4">
                <dt className="font-medium">{k}</dt>
                <dd className="text-bone-dim sm:text-right">{val}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section aria-labelledby="how-heading" className="grid gap-8 pt-16 sm:pt-24 lg:grid-cols-[5fr_7fr] lg:gap-14">
          <h2 id="how-heading" className="heading">Up and running in a minute</h2>
          <ol className="steps">
            {pack.steps.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="faq-heading" className="grid gap-8 pt-16 sm:pt-24 lg:grid-cols-[5fr_7fr] lg:gap-14">
          <h2 id="faq-heading" className="heading">Questions</h2>
          <div>
            {pack.faqs.map((f, i) => (
              <details key={f.q} className="faq" open={i === 0}>
                <summary>
                  {f.q}
                  <span className="faq-icon" aria-hidden="true"><Plus className="h-[18px] w-[18px]" /></span>
                </summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* closing call to action */}
        <section aria-labelledby="get-heading" className="pt-16 sm:pt-24">
          <div className="tone accent-teal relative flex flex-col items-start gap-6 overflow-hidden rounded-[40px] p-8 sm:flex-row sm:items-center sm:p-12">
            <span className="relative flex flex-none -space-x-3" aria-hidden="true">
              {pack.variants.map((v) => (
                <span key={v.name} className="h-12 w-12 rounded-full ring-4 ring-[var(--accent-dim)]" style={{ background: v.colour }} />
              ))}
            </span>
            <span className="flex-1">
              <span id="get-heading" className="block text-[1.75rem] font-semibold leading-tight tracking-tight">Get {pack.name}</span>
              <span className="mt-2 block max-w-xl text-[1.05rem] leading-relaxed opacity-90">
                Five tanks, ten weapons, effects and sound, ready to drop into your game. Buy and download it on the {pack.store.name}.
              </span>
            </span>
            <GetPack pack={pack} />
          </div>
          <p className="body mt-8">
            Looking for free tools instead?{' '}
            <Link to="/tools" className="link inline-flex items-center gap-1">
              Open the tools library
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </p>
        </section>
      </div>
    </>
  )
}
