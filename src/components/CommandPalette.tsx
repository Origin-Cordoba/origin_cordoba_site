import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType } from 'react'
import { useNavigate } from 'react-router-dom'
import { Clock, CornerDownLeft, FileText, Gamepad2, LayoutGrid, Moon, Package, Search, Star, Sun } from 'lucide-react'
import { tools, toolBySlug } from '../data/tools'
import { categories, categoryBySlug } from '../data/categories'
import { games } from '../data/games'
import { packs } from '../data/packs'
import { searchTools, matchesText } from '../lib/search'
import { usePrefs } from '../lib/prefs'
import { toggleTheme, useTheme } from '../lib/theme'
import { useUi } from './ui-context'
import { SISTER, sister } from '../site'

type Item = {
  id: string
  group: string
  label: string
  hint?: string
  icon: ComponentType<{ className?: string }>
  accent?: string
  run: () => void
}

const PAGES: [string, string, string][] = [
  ['Home', '/', 'Start page'],
  ['Tools library', '/tools', `All ${tools.length} tools`],
  ['Asset packs', '/packs', 'Ready-made assets for Unity'],
  ['About', '/about', 'About the tools and contact'],
  ['Privacy', '/privacy', 'How your files and data are handled'],
]

/** Search everything (Ctrl+K): tools, categories, games, pages and a theme switch. */
export default function CommandPalette() {
  const { paletteOpen, closePalette, paletteQuery } = useUi()
  const navigate = useNavigate()
  const prefs = usePrefs()
  const theme = useTheme()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const lastFocus = useRef<HTMLElement | null>(null)

  // runs before the browser paints, so the box is empty before any key reaches it
  useLayoutEffect(() => {
    if (paletteOpen) {
      lastFocus.current = document.activeElement as HTMLElement | null
      setQuery(paletteQuery)
      setActive(0)
      document.body.style.overflow = 'hidden'
      requestAnimationFrame(() => inputRef.current?.focus())
    } else {
      setQuery('')
      document.body.style.overflow = ''
      lastFocus.current?.focus?.()
    }
    return () => {
      document.body.style.overflow = ''
    }
  }, [paletteOpen, paletteQuery])

  const items = useMemo<Item[]>(() => {
    const go = (to: string) => () => {
      closePalette()
      navigate(to)
    }
    const toolItem = (slug: string, group: string): Item | null => {
      const t = toolBySlug(slug)
      if (!t) return null
      const c = categoryBySlug(t.category)!
      return { id: `${group}-${t.slug}`, group, label: t.name, hint: c.name, icon: t.icon, accent: c.accent, run: go(`/tools/${t.slug}`) }
    }
    const themeItem: Item = {
      id: 'theme',
      group: 'Actions',
      label: theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode',
      icon: theme === 'dark' ? Sun : Moon,
      run: () => {
        toggleTheme()
        closePalette()
      },
    }
    const q = query.trim()
    if (!q) {
      const fav = prefs.favourites.map((s) => toolItem(s, 'Favourites')).filter(Boolean) as Item[]
      const recent = prefs.recent
        .filter((s) => !prefs.favourites.includes(s))
        .slice(0, 5)
        .map((s) => toolItem(s, 'Recently used'))
        .filter(Boolean) as Item[]
      const popular = searchTools('')
        .filter((t) => !prefs.favourites.includes(t.slug) && !prefs.recent.includes(t.slug))
        .slice(0, 5)
        .map((t) => toolItem(t.slug, 'Popular tools')!)
      const pages = PAGES.map(([label, to, hint]) => ({ id: `page-${to}`, group: 'Pages', label, hint, icon: FileText, run: go(to) }))
      return [...fav, ...recent, ...popular, ...pages, themeItem]
    }
    const found = searchTools(q).slice(0, 8).map((t) => toolItem(t.slug, 'Tools')!)
    const cats = categories
      .filter((c) => matchesText(q, c.name, c.short))
      .map((c) => ({ id: `cat-${c.slug}`, group: 'Categories', label: c.name, hint: `${tools.filter((t) => t.category === c.slug).length} tools`, icon: LayoutGrid, accent: c.accent, run: go(`/tools/category/${c.slug}`) }))
    const gs = games
      .filter((g) => matchesText(q, g.title, g.tagline, g.tags.join(' '), 'game games'))
      .map((g) => ({
        id: `game-${g.slug}`,
        group: `Games on ${SISTER.name}`,
        label: g.title,
        hint: g.tagline,
        icon: Gamepad2,
        run: () => {
          closePalette()
          window.location.href = sister(`/games/${g.slug}`)
        },
      }))
    const ps = packs
      .filter((p) => matchesText(q, p.name, p.tagline, p.description, p.variants.map((v) => v.name).join(' '), 'asset pack unity tank'))
      .map((p) => ({ id: `pack-${p.slug}`, group: 'Asset packs', label: p.name, hint: p.tagline, icon: Package, run: go(`/packs/${p.slug}`) }))
    const pages = PAGES.filter(([label, , hint]) => matchesText(q, label, hint)).map(([label, to, hint]) => ({ id: `page-${to}`, group: 'Pages', label, hint, icon: FileText, run: go(to) }))
    const actions = matchesText(q, 'theme dark light mode switch') ? [themeItem] : []
    const all = [...found, ...cats, ...ps, ...gs, ...pages, ...actions]
    if (!all.length) {
      return [{ id: 'all', group: 'No matches', label: `Search the tools library for "${q}"`, icon: Search, run: go(`/tools?q=${encodeURIComponent(q)}`) }]
    }
    return all
  }, [query, prefs, theme, navigate, closePalette])

  useEffect(() => setActive(0), [query])
  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  if (!paletteOpen) return null

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((a) => (a + 1) % items.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => (a - 1 + items.length) % items.length)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      items[active]?.run()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      closePalette()
    } else if (e.key === 'Tab') {
      e.preventDefault() // focus stays in the palette
    }
  }

  let lastGroup = ''
  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center bg-black/40 px-3 pt-[10vh] backdrop-blur-[3px] fade-in" onMouseDown={closePalette}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search"
        className="glass glass-strong flex max-h-[min(34rem,80vh)] w-full max-w-xl flex-col overflow-hidden rounded-[32px]"
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={onKeyDown}
      >
        <div className="flex items-center gap-3 border-b border-ink-line px-5">
          <Search className="h-5 w-5 flex-none text-bone-dim" aria-hidden="true" />
          <input
            ref={inputRef}
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tools, games and pages"
            className="h-14 flex-1 bg-transparent text-base text-bone outline-none placeholder:text-bone-dim"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={items[active] ? `pi-${items[active].id}` : undefined}
            aria-autocomplete="list"
            autoComplete="off"
            spellCheck={false}
          />
          <kbd className="hidden sm:inline">Esc</kbd>
        </div>
        <div ref={listRef} id="palette-list" role="listbox" aria-label="Results" className="overflow-y-auto p-2">
          {items.map((it, i) => {
            const head = it.group !== lastGroup ? it.group : null
            lastGroup = it.group
            const Icon = it.icon
            const GroupIcon = it.group === 'Favourites' ? Star : it.group === 'Recently used' ? Clock : null
            return (
              <div key={it.id}>
                {head && (
                  <div className="flex items-center gap-1.5 px-3 pb-1.5 pt-3 text-xs font-semibold text-bone-dim" role="presentation">
                    {GroupIcon && <GroupIcon className="h-3.5 w-3.5" aria-hidden="true" />}
                    {head}
                  </div>
                )}
                <div
                  id={`pi-${it.id}`}
                  role="option"
                  aria-selected={i === active}
                  data-index={i}
                  onMouseMove={() => setActive(i)}
                  onClick={() => it.run()}
                  className={`flex cursor-pointer items-center gap-3 rounded-full px-2.5 py-2 ${i === active ? 'bg-ink-raised' : ''} ${it.accent ? `accent-${it.accent}` : ''}`}
                >
                  <span className={`flex h-10 w-10 flex-none items-center justify-center rounded-full ${it.accent ? 'bg-[var(--accent-dim)] text-[var(--accent-on)]' : 'bg-ink-raised text-bone-dim'}`}>
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-bone">{it.label}</span>
                    {it.hint && <span className="block truncate text-xs text-bone-dim">{it.hint}</span>}
                  </span>
                  {i === active && <CornerDownLeft className="h-4 w-4 flex-none text-bone-dim" aria-hidden="true" />}
                </div>
              </div>
            )
          })}
        </div>
        <div className="flex items-center gap-4 border-t border-ink-line px-5 py-3 text-xs text-bone-dim">
          <span><kbd>↑</kbd> <kbd>↓</kbd> to move</span>
          <span><kbd>Enter</kbd> to open</span>
          <span className="ml-auto">{tools.length} tools</span>
        </div>
      </div>
    </div>
  )
}
