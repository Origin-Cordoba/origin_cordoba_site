import { useState } from 'react'
import { Star } from 'lucide-react'
import { toggleFavourite, usePrefs } from '../lib/prefs'
import { useUi } from './ui-context'

/** Star button that saves a tool to this browser's favourites. */
export default function FavouriteButton({ slug, name, className = '', withLabel = false }: { slug: string; name: string; className?: string; withLabel?: boolean }) {
  const { favourites } = usePrefs()
  const { notify } = useUi()
  const on = favourites.includes(slug)
  const [bump, setBump] = useState(0)
  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
        const now = toggleFavourite(slug)
        setBump((b) => b + 1)
        notify(now ? `${name} added to favourites` : `${name} removed from favourites`)
      }}
      aria-pressed={on}
      aria-label={withLabel ? undefined : on ? `Remove ${name} from favourites` : `Add ${name} to favourites`}
      title={on ? 'Remove from favourites' : 'Add to favourites'}
      className={`${withLabel ? `btn btn-sm ${on ? 'btn-secondary' : 'btn-outline'}` : 'icon-btn h-10 w-10 bg-transparent text-current hover:bg-[var(--hover)]'} ${className}`}
    >
      <Star key={bump} className={`h-[18px] w-[18px] ${bump ? 'pop' : ''}`} fill={on ? 'currentColor' : 'none'} aria-hidden="true" />
      {withLabel && (on ? 'Saved to favourites' : 'Add to favourites')}
    </button>
  )
}
