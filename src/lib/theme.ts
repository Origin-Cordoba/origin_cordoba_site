import { useSyncExternalStore } from 'react'

export type Theme = 'light' | 'dark'

const EVENT = 'ot-theme'

function current(): Theme {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'
}

function subscribe(cb: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === 'theme' && (e.newValue === 'light' || e.newValue === 'dark')) {
      document.documentElement.setAttribute('data-theme', e.newValue)
      cb()
    }
  }
  window.addEventListener(EVENT, cb)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(EVENT, cb)
    window.removeEventListener('storage', onStorage)
  }
}

/** The theme in use. The page sets it before drawing (index.html); this follows it. */
export function useTheme() {
  return useSyncExternalStore(subscribe, current, () => 'light' as Theme)
}

export function setTheme(t: Theme) {
  const root = document.documentElement
  const motion = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const apply = () => {
    root.setAttribute('data-theme', t)
    try {
      window.localStorage.setItem('theme', t)
    } catch {
      /* storage blocked: the choice lasts for this visit */
    }
    window.dispatchEvent(new Event(EVENT))
    // embedded tools follow the site's theme
    document.querySelectorAll<HTMLIFrameElement>('iframe[data-follow-theme]').forEach((f) =>
      f.contentWindow?.postMessage({ type: 'ssm-theme' }, window.location.origin),
    )
  }
  // a short cross-fade where the browser supports it
  const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown }
  if (motion && doc.startViewTransition) doc.startViewTransition(apply)
  else apply()
}

export const toggleTheme = () => setTheme(current() === 'dark' ? 'light' : 'dark')
