import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { CheckCircle2 } from 'lucide-react'

/* Site-wide UI state: the command palette and short confirmation messages (toasts). */

import { UiContext } from './ui-context'

export function UiProvider({ children }: { children: ReactNode }) {
  const [paletteOpen, setOpen] = useState(false)
  const [paletteQuery, setQuery] = useState('')
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null)
  const timer = useRef<number | undefined>(undefined)

  const openPalette = useCallback((q = '') => {
    setQuery(q)
    setOpen(true)
  }, [])
  const closePalette = useCallback(() => setOpen(false), [])
  const notify = useCallback((text: string) => {
    window.clearTimeout(timer.current)
    setToast({ id: Date.now(), text })
    timer.current = window.setTimeout(() => setToast(null), 3200)
  }, [])

  // Ctrl+K / Cmd+K anywhere, and "/" when not typing
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen((o) => !o)
        setQuery('')
      } else if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault()
        openPalette()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [openPalette])

  return (
    <UiContext.Provider value={{ paletteOpen, openPalette, closePalette, paletteQuery, notify }}>
      {children}
      <div aria-live="polite" className="sr-only">{toast?.text}</div>
      {toast && (
        <div key={toast.id} className="toast" aria-hidden="true">
          <CheckCircle2 className="h-[18px] w-[18px] flex-none" />
          {toast.text}
        </div>
      )}
    </UiContext.Provider>
  )
}
