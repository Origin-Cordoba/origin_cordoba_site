import { createContext, useContext, useEffect, useState } from 'react'

export type Ui = {
  paletteOpen: boolean
  openPalette: (query?: string) => void
  closePalette: () => void
  paletteQuery: string
  notify: (message: string) => void
}

export const UiContext = createContext<Ui | null>(null)

export function useUi() {
  const ui = useContext(UiContext)
  if (!ui) throw new Error('useUi needs UiProvider')
  return ui
}

/** "⌘" on Apple devices, "Ctrl" elsewhere. Shows "Ctrl" until the page has loaded. */
export function useModKey() {
  const [mod, setMod] = useState('Ctrl')
  useEffect(() => {
    if (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) setMod('⌘')
  }, [])
  return mod
}
