/* On phones, the main places sit in a glass bar at the bottom, in thumb reach, like an
   Android app: the current place gets a pill behind its icon. */
import { NavLink } from 'react-router-dom'
import { Gamepad2, Home, LayoutGrid, Package, Search } from 'lucide-react'
import { SISTER } from '../site'
import { useUi } from './ui-context'

export default function BottomNav() {
  const { openPalette } = useUi()
  const item = 'bottom-item'
  return (
    <nav aria-label="Main" className="bottom-nav glass glass-strong md:hidden">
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
