import { tools, type Tool } from '../data/tools'
import { categoryBySlug } from '../data/categories'

export type SortKey = 'featured' | 'name' | 'newest'

export const SORTS: { key: SortKey; label: string }[] = [
  { key: 'featured', label: 'Featured' },
  { key: 'name', label: 'A to Z' },
  { key: 'newest', label: 'Newest' },
]

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/colour/g, 'color')
    .replace(/jpeg/g, 'jpg')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/** How well a tool matches every word of the query (0 = no match). */
function score(tool: Tool, words: string[]) {
  const name = norm(tool.name)
  const nameWords = name.split(' ')
  const cat = norm(categoryBySlug(tool.category)?.name ?? '')
  const keys = norm(tool.keywords.join(' '))
  const text = norm(`${tool.short} ${tool.description}`)
  let total = 0
  for (const w of words) {
    let s = 0
    if (name === w) s = 100
    else if (name.startsWith(w)) s = 60
    else if (nameWords.some((n) => n.startsWith(w))) s = 45
    else if (name.includes(w)) s = 30
    else if (keys.split(' ').some((k) => k.startsWith(w))) s = 22
    else if (cat.includes(w)) s = 15
    else if (text.includes(w)) s = 8
    if (!s) return 0
    total += s
  }
  // the whole phrase in the name or keywords is a strong signal ("png to jpg")
  const phrase = words.join(' ')
  if (words.length > 1 && (name.includes(phrase) || keys.includes(phrase))) total += 50
  return total
}

export function sortTools(list: Tool[], sort: SortKey) {
  const copy = [...list]
  if (sort === 'name') copy.sort((a, b) => a.name.localeCompare(b.name))
  else if (sort === 'newest') copy.sort((a, b) => b.added.localeCompare(a.added) || a.name.localeCompare(b.name))
  else copy.sort((a, b) => (a.featured ?? 999) - (b.featured ?? 999) || a.name.localeCompare(b.name))
  return copy
}

/** Tools matching the query, best first. An empty query returns the list sorted. */
export function searchTools(query: string, list: Tool[] = tools, sort: SortKey = 'featured') {
  const words = norm(query).split(' ').filter(Boolean)
  if (!words.length) return sortTools(list, sort)
  const ranked = list
    .map((t) => ({ t, s: score(t, words) }))
    .filter((x) => x.s > 0)
  if (sort === 'featured') {
    ranked.sort((a, b) => b.s - a.s || (a.t.featured ?? 999) - (b.t.featured ?? 999))
    return ranked.map((x) => x.t)
  }
  return sortTools(ranked.map((x) => x.t), sort)
}

/** Simple match test for other kinds of items (pages, games) in the command palette. */
export function matchesText(query: string, ...fields: string[]) {
  const words = norm(query).split(' ').filter(Boolean)
  const hay = norm(fields.join(' '))
  return words.every((w) => hay.includes(w))
}
