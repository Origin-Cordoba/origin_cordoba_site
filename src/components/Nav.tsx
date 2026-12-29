import { Link, NavLink } from 'react-router-dom'
import { ArrowUpRight, Search } from 'lucide-react'
import BrandMark from './BrandMark'
import { SISTER, SITE_NAME } from '../site'
import ThemeToggle from './ThemeToggle'
import { useModKey, useUi } from './ui-context'

const links = [
  { to: '/tools', label: 'All tools' },
  { to: '/packs', label: 'Asset packs' },
  { to: '/about', label: 'About' },
]

/** The sister site's games, as a link that leaves this site. */
function GamesLink({ className }: { className: string }) {
  return (
    <a href={SISTER.url} target="_blank" rel="noopener" className={className} title={`Games by ${SISTER.name}, our sister site`}>
      Games
      <ArrowUpRight className="h-4 w-4 opacity-70" aria-hidden="true" />
    </a>
  )
}

/** The floating glass bar at the top of every page. On phones the links move to the
    bottom bar (BottomNav). */
export default function Nav() {
  const { openPalette } = useUi()
  const mod = useModKey()

  return (
    <header className="nav-shell sticky top-0 z-50 px-2.5 pt-2 sm:px-6 sm:pt-4">
      <div className="nav-bar glass mx-auto flex max-w-[70rem] items-center gap-2 pl-4 pr-2.5 sm:gap-3 sm:pl-5">
        <Link to="/" className="mr-1 flex min-w-0 items-center gap-2.5 rounded-full" aria-label={`${SITE_NAME}, home`}>
          <BrandMark className="h-[26px] w-[26px] flex-none sm:h-[30px] sm:w-[30px]" />
          <span className="truncate text-[1.02rem] font-semibold tracking-tight text-bone sm:text-[1.1rem]">{SITE_NAME}</span>
        </Link>

        <nav aria-label="Main" className="ml-2 hidden items-center gap-1 md:flex">
          {links.map((l) => (
            <NavLink key={l.to} to={l.to} className="nav-link">
              {l.label}
            </NavLink>
          ))}
          <GamesLink className="nav-link inline-flex items-center gap-1" />
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => openPalette()}
            className="nav-search hidden h-11 w-56 items-center gap-2.5 rounded-full pl-4 pr-2 text-left text-sm text-bone-dim transition-colors hover:text-bone lg:flex"
            aria-label="Search tools and pages"
          >
            <Search className="h-4 w-4 flex-none" aria-hidden="true" />
            <span className="flex-1 truncate">Search</span>
            <kbd>{mod} K</kbd>
          </button>
          <button type="button" onClick={() => openPalette()} className="icon-btn hidden md:inline-flex lg:hidden" aria-label="Search tools and pages">
            <Search className="h-5 w-5" aria-hidden="true" />
          </button>
          <ThemeToggle />
        </div>
      </div>

    </header>
  )
}
