import { useEffect, useState } from 'react'
import { ArrowUpRight, ChevronDown, ExternalLink } from 'lucide-react'
import type { Game } from '../data/games'
import { useReducedMotion } from '../lib/motion'
import { sister, SISTER } from '../site'

/** A game from the sister site, shown big with its art and a glass panel. Hovering the art cycles through the
    screenshots; the dots pick one; "How it plays" opens the game loop. */
export default function GameShowcase({ game, as: H = 'h3' }: { game: Game; as?: 'h2' | 'h3' }) {
  const shots = [game.cardImage, ...(game.screenshots ?? [])].filter(Boolean) as string[]
  const [index, setIndex] = useState(0)
  const [hover, setHover] = useState(false)
  const [open, setOpen] = useState(false)
  const reduced = useReducedMotion()

  // cycle screenshots while the pointer is over the art (or focus is inside)
  useEffect(() => {
    if (!hover || reduced || shots.length < 2) return
    const t = window.setInterval(() => setIndex((i) => (i + 1) % shots.length), 1600)
    return () => window.clearInterval(t)
  }, [hover, reduced, shots.length])

  const released = game.status === 'released'
  return (
    <article
      className="group relative flex min-h-[34rem] flex-col justify-end overflow-hidden rounded-[44px] bg-ink-raised p-3 sm:min-h-[38rem] sm:p-6"
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => {
        setHover(false)
        setIndex(0)
      }}
    >
      {shots.map((src, i) => {
        const portrait = i > 0
        return (
          <div key={src} className={`absolute inset-0 transition-opacity duration-700 ${i === index ? 'opacity-100' : 'opacity-0'}`} aria-hidden={i !== index}>
            {portrait && <img src={src} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full scale-110 object-cover opacity-60 blur-2xl" />}
            <img
              src={src}
              srcSet={i === 0 && game.cardImageSmall ? `${game.cardImageSmall} 768w, ${src} 1280w` : undefined}
              sizes={i === 0 ? '(min-width: 1216px) 1168px, 100vw' : undefined}
              alt={i === 0 ? `${game.title} cover art` : `${game.title} screenshot ${i}`}
              loading={i === 0 ? 'eager' : 'lazy'}
              fetchPriority={i === 0 ? 'high' : undefined}
              decoding="async"
              width={portrait ? 540 : 1280}
              height={portrait ? 1190 : 720}
              className={`relative h-full w-full transition-transform duration-[1.2s] ease-out group-hover:scale-[1.03] ${portrait ? 'object-contain py-6' : 'object-cover'}`}
            />
          </div>
        )
      })}

      {shots.length > 1 && (
        <div className="glass absolute right-4 top-4 flex rounded-full px-1.5 py-1 sm:right-6 sm:top-6">
          {shots.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setIndex(i)}
              onFocus={() => setHover(true)}
              aria-label={i === 0 ? 'Show cover art' : `Show screenshot ${i}`}
              aria-pressed={i === index}
              className="group/dot flex h-7 min-w-7 items-center justify-center px-1"
            >
              <span className={`block h-2.5 rounded-full transition-all duration-300 ${i === index ? 'w-6 bg-bone' : 'w-2.5 bg-bone/35 group-hover/dot:bg-bone/70'}`} />
            </button>
          ))}
        </div>
      )}

      <div className="glass relative w-full max-w-[34rem] rounded-[32px] p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`chip ${released ? 'bg-teal-dim text-teal-on' : 'bg-gold-dim text-gold-on'}`}>{released ? `Out now on ${game.platforms.join(', ')}` : 'In development'}</span>
          <span className="text-xs font-medium text-bone">{[game.genre, game.engine].filter(Boolean).join(', ')}</span>
        </div>
        <H className="mt-4 text-[2.5rem] font-semibold leading-none tracking-tight">
          <a href={sister(`/games/${game.slug}`)} target="_blank" rel="noopener" className="hover:underline">{game.title}</a>
        </H>
        <p className="mt-3 text-[1.05rem] leading-relaxed text-bone">{game.blurb}</p>

        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-bone hover:underline"
        >
          How it plays
          <ChevronDown className={`h-4 w-4 transition-transform duration-300 ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
        <div className={`grid transition-[grid-template-rows] duration-300 ease-out ${open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
          <ol className="min-h-0 overflow-hidden" aria-hidden={!open}>
            {game.gameLoop.slice(0, 4).map((step, i) => (
              <li key={i} className="mt-3 flex gap-3 text-sm text-bone first:mt-4">
                <span className="flex h-6 w-6 flex-none items-center justify-center rounded-full bg-rust-dim text-xs font-semibold text-rust-on">{i + 1}</span>
                <span className="pt-0.5">{step}</span>
              </li>
            ))}
          </ol>
        </div>

        <div className="mt-6 flex flex-wrap gap-3">
          {released && (
            <a href={game.playLink} target="_blank" rel="noreferrer" className="btn btn-primary">
              Get it on Google Play
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          )}
          <a href={sister(`/games/${game.slug}`)} target="_blank" rel="noopener" className="btn tone accent-rust">
            About the game on {SISTER.name}
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </a>
        </div>
      </div>
    </article>
  )
}
