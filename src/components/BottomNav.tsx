/* On phones, the main places sit in a glass bar at the bottom, in thumb reach, like an
   Android app: the current place gets a pill behind its icon. */
import { useEffect, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { Gamepad2, Home, LayoutGrid, Package, Search } from 'lucide-react'
import { SISTER } from '../site'
import { useUi } from './ui-context'

export default function BottomNav() {
  const { openPalette } = useUi()
  const item = 'bottom-item'
  // slides away while scrolling down, so it does not cover the tool being used, and comes
  // back on any scroll up, at the top and at the bottom of the page
  const [hidden, setHidden] = useState(false)
  const { pathname } = useLocation()
  useEffect(() => {
    setHidden(false)
    let last = window.scrollY
    const onScroll = () => {
      const y = window.scrollY
      const end = y + window.innerHeight >= document.documentElement.scrollHeight - 24
      if (y < 80 || end || y < last - 6) setHidden(false)
      else if (y > last + 6) setHidden(true)
      if (Math.abs(y - last) > 6) last = y
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [pathname])
  return (
    <nav aria-label="Main" className="bottom-nav glass glass-strong md:hidden" data-hidden={hidden}>
      <NavLink to="/" end className={item}>
        <span className="bottom-pill"><Home className="h-5 w-5" aria-hidden="true" /></span>
        Home
      </NavLink>
      <NavLink to="/tools" className={item}>
        <span className="bottom-pill"><LayoutGrid className="h-5 w-5" aria-hidden="true" /></span>
        Tools
      </NavLink>
      <button type="button" onClick={() => openPalette()} className={item}>
        <span className="bottom-pill"><Search className="h-5 w-5" aria-hidden="true" /></span>
        Search
      </button>
      <NavLink to="/packs" className={item}>
        <span className="bottom-pill"><Package className="h-5 w-5" aria-hidden="true" /></span>
        Packs
      </NavLink>
      <a href={SISTER.url} target="_blank" rel="noopener" className={item} aria-label={`Games on ${SISTER.name}, our sister site`}>
        <span className="bottom-pill"><Gamepad2 className="h-5 w-5" aria-hidden="true" /></span>
        Games
      </a>
    </nav>
  )
}
