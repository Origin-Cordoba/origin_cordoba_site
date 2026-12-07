import { Link } from 'react-router-dom'
import { ArrowUpRight, ChevronRight } from 'lucide-react'
import type { Pack } from '../data/packs'

/** An asset pack as a big featured card: its cover picture, then its name and a line about it. */
export default function PackCard({ pack, as: H = 'h3' }: { pack: Pack; as?: 'h2' | 'h3' }) {
  return (
    <Link to={`/packs/${pack.slug}`} className="feature-card hover-card group block">
      <span className="relative block overflow-hidden">
        <img
          src={pack.cover}
          srcSet={`${pack.coverSmall} 768w, ${pack.cover} 2400w`}
          sizes="(min-width: 1216px) 1168px, 100vw"
          alt={`The ${pack.variants.length} tanks of the ${pack.name} asset pack`}
          loading="lazy"
          decoding="async"
          width={2400}
          height={1350}
          className="aspect-[2/1] w-full object-cover transition-transform duration-700 ease-[var(--ease-out)] group-hover:scale-[1.03] sm:aspect-[21/8]"
        />
        <span className="glass glass-strong absolute bottom-4 left-4 flex h-12 w-12 items-center justify-center rounded-full" aria-hidden="true">
          <ArrowUpRight className="h-5 w-5" />
        </span>
        <span className="glass glass-strong absolute right-4 top-4 flex items-center gap-1.5 rounded-full py-1.5 pl-2 pr-3.5 text-xs font-semibold" aria-hidden="true">
          <span className="flex -space-x-1">
            {pack.variants.map((v) => (
              <span key={v.name} className="h-3.5 w-3.5 rounded-full ring-2 ring-[var(--glass-strong)]" style={{ background: v.colour }} />
            ))}
          </span>
          {pack.variants.length} tanks
        </span>
      </span>
      <span className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2 px-6 pb-6 pt-5 sm:px-7">
        <span className="min-w-0">
          <span className="flex flex-wrap items-center gap-2">
            <H className="text-[1.4rem] font-medium leading-tight tracking-tight">{pack.name}</H>
            <span className="chip bg-ink">{pack.engine}</span>
          </span>
          <span className="body mt-1 block max-w-[40rem]">{pack.description}</span>
        </span>
        <span className="inline-flex items-center gap-1 font-medium">
          See the pack
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </span>
      </span>
    </Link>
  )
}
