import { Link } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'
import { categories } from '../data/categories'
import { featuredTools } from '../data/tools'
import { games } from '../data/games'
import { packs } from '../data/packs'
import { EMAIL, SISTER, SITE_NAME, sister } from '../site'
import BrandMark from './BrandMark'
import EmailButton from './EmailButton'

/** Links to every part of the site, so each page is a few clicks from any other, plus
    the sister site. */
export default function Footer() {
  const popular = featuredTools().slice(0, 5)
  const col = 'mt-4 space-y-2.5 text-[0.95rem] text-bone-dim'
  const a = 'rounded hover:text-bone hover:underline'
  return (
    <footer className="mt-24">
      <div className="page">
        <div className="grid gap-10 border-t border-ink-line py-14 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr_1fr]">
          <div>
            <Link to="/" className="inline-flex items-center gap-2.5 rounded-full">
              <BrandMark className="h-7 w-7" />
              <span className="text-[1.05rem] font-semibold text-bone">{SITE_NAME}</span>
            </Link>
            <p className="mt-4 max-w-xs text-[0.95rem] leading-relaxed text-bone-dim">
              Free tools for game makers and artists, running entirely in your browser.
            </p>
            <span className="mt-4 block"><EmailButton className="link text-[0.95rem]">{EMAIL}</EmailButton></span>
          </div>

          <nav aria-labelledby="f-tools">
            <h2 id="f-tools" className="text-sm font-semibold">Tool categories</h2>
            <ul className={col}>
              {categories.map((c) => (
                <li key={c.slug}><Link to={`/tools/category/${c.slug}`} className={a}>{c.name}</Link></li>
              ))}
              <li><Link to="/tools" className={a}>All tools</Link></li>
            </ul>
          </nav>

          <nav aria-labelledby="f-popular">
            <h2 id="f-popular" className="text-sm font-semibold">Popular tools</h2>
            <ul className={col}>
              {popular.map((t) => (
                <li key={t.slug}><Link to={`/tools/${t.slug}`} className={a}>{t.name}</Link></li>
              ))}
            </ul>
          </nav>

          <nav aria-labelledby="f-packs">
            <h2 id="f-packs" className="text-sm font-semibold">Asset packs</h2>
            <ul className={col}>
              {packs.map((p) => (
                <li key={p.slug}><Link to={`/packs/${p.slug}`} className={a}>{p.name}</Link></li>
              ))}
              <li><Link to="/packs" className={a}>All asset packs</Link></li>
            </ul>
          </nav>

          <nav aria-labelledby="f-sister">
            <h2 id="f-sister" className="text-sm font-semibold">Sister site: {SISTER.name}</h2>
            <ul className={col}>
              {games.map((g) => (
                <li key={g.slug}><a href={sister(`/games/${g.slug}`)} target="_blank" rel="noopener" className={a}>{g.title}</a></li>
              ))}
              <li>
                <a href={SISTER.url} target="_blank" rel="noopener" className={`${a} inline-flex items-center gap-1`}>
                  All games
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              </li>
              <li><Link to="/about" className={a}>About {SITE_NAME}</Link></li>
              <li><Link to="/privacy" className={a}>Privacy</Link></li>
            </ul>
          </nav>
        </div>
        <p className="border-t border-ink-line py-6 text-sm text-bone-dim" suppressHydrationWarning>
          &copy; {new Date().getFullYear()} {SITE_NAME}. Tools run in your browser; your files stay on your device.
        </p>
      </div>
    </footer>
  )
}
