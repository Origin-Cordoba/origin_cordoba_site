import { useSyncExternalStore } from 'react'

/* Favourite and recently used tools, kept in this browser only (localStorage).
   Works without storage too (private windows): the lists then last for the visit. */

const FAV_KEY = 'ot-favourites'
const RECENT_KEY = 'ot-recent'
const MAX_RECENT = 8
const EVENT = 'ot-prefs'

type State = { favourites: string[]; recent: string[] }
const EMPTY: State = { favourites: [], recent: [] }

let memory: State = { favourites: [], recent: [] }
let cache: State | null = null

function read(key: string): string[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(key) || '[]')
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []
  } catch {
    return key === FAV_KEY ? memory.favourites : memory.recent
  }
}

function write(key: string, list: string[]) {
  if (key === FAV_KEY) memory = { ...memory, favourites: list }
  else memory = { ...memory, recent: list }
  try {
    window.localStorage.setItem(key, JSON.stringify(list))
  } catch {
    /* storage blocked: keep in memory */
  }
  cache = null
  window.dispatchEvent(new Event(EVENT))
}

function snapshot(): State {
  if (!cache) cache = { favourites: read(FAV_KEY), recent: read(RECENT_KEY) }
  return cache
}

function subscribe(cb: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === FAV_KEY || e.key === RECENT_KEY) {
      cache = null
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

/** Favourites and recents. Empty on the server and during hydration, so pages match. */
export function usePrefs() {
  return useSyncExternalStore(subscribe, snapshot, () => EMPTY)
}

export function toggleFavourite(slug: string) {
  const list = snapshot().favourites
  const on = !list.includes(slug)
  write(FAV_KEY, on ? [slug, ...list] : list.filter((s) => s !== slug))
  return on
}

export function markUsed(slug: string) {
  const list = snapshot().recent.filter((s) => s !== slug)
  write(RECENT_KEY, [slug, ...list].slice(0, MAX_RECENT))
}

export function clearRecent() {
  write(RECENT_KEY, [])
}
