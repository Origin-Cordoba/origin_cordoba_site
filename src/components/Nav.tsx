import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { ArrowUpRight, Menu, Search, X } from 'lucide-react'
import BrandMark from './BrandMark'
import { SISTER, SITE_NAME } from '../site'
import ThemeToggle from './ThemeToggle'
import { useModKey, useUi } from './ui-context'

const links = [
  { to: '/tools', label: 'All tools' },
  { to: '/about', label: 'About' },
]

/** The sister site's games, as a link that leaves this site. */
function GamesLink({ className }: { className: string }) {
  return (
    <a href={SISTER.url} className={className} title={`Games by ${SISTER.name}, our sister site`}>
      Games
      <ArrowUpRight className="h-4 w-4 opacity-70" aria-hidden="true" />
    </a>
  )
}

/** The floating glass bar at the top of every page. */
export default function Nav() {
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  const { openPalette } = useUi()
  const mod = useModKey()

  useEffect(() => setOpen(false), [pathname])
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <header className="sticky top-0 z-50 px-3 pt-4 sm:px-6">
      <div className="nav-bar glass mx-auto flex max-w-[70rem] items-center gap-2 pl-4 pr-2.5 sm:gap-3 sm:pl-5">
        <Link to="/" className="mr-1 flex min-w-0 items-center gap-2.5 rounded-full" aria-label={`${SITE_NAME}, home`}>
          <BrandMark className="h-[30px] w-[30px] flex-none" />
          <span className="truncate text-[1.1rem] font-semibold tracking-tight text-bone">{SITE_NAME}</span>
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
            className="hidden h-11 w-56 items-center gap-2.5 rounded-full bg-ink-raised pl-4 pr-2 text-left text-sm text-bone-dim transition-colors hover:text-bone lg:flex"
            aria-label="Search tools and pages"
          >
            <Search className="h-4 w-4 flex-none" aria-hidden="true" />
            <span className="flex-1 truncate">Search</span>
            <kbd>{mod} K</kbd>
          </button>
          <button type="button" onClick={() => openPalette()} className="icon-btn lg:hidden" aria-label="Search tools and pages">
            <Search className="h-5 w-5" aria-hidden="true" />
          </button>
          <ThemeToggle />
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            aria-controls="phone-menu"
            aria-label={open ? 'Close menu' : 'Open menu'}
            className="icon-btn md:hidden"
          >
            {open ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {open && (
        <nav id="phone-menu" aria-label="Menu" className="glass glass-strong fade-in mx-auto mt-2 max-w-[70rem] rounded-[28px] p-2 md:hidden">
          {links.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              onClick={() => setOpen(false)}
              className="block rounded-full px-5 py-3.5 text-lg font-medium aria-[current=page]:bg-ink-raised"
            >
              {l.label}
            </NavLink>
          ))}
          <GamesLink className="flex items-center gap-1.5 rounded-full px-5 py-3.5 text-lg font-medium" />
        </nav>
      )}
    </header>
  )
}
