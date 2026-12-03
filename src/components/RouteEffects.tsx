import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { metaFor, DEFAULT_IMAGE } from '../seo'

function setMeta(selector: string, attr: 'content' | 'href', value: string, create: () => HTMLElement) {
  let el = document.head.querySelector(selector)
  if (!el) {
    el = create()
    document.head.appendChild(el)
  }
  el.setAttribute(attr, value)
}

/** After each client-side navigation: update <head> (title, description, canonical,
    structured data), scroll to the top or to #section, and arm scroll reveals.
    The first page view already has all of this from the prerendered HTML. */
export default function RouteEffects() {
  const { pathname, hash } = useLocation()
  const first = useRef(true)

  // head tags
  useEffect(() => {
    const origin = window.location.origin
    const m = metaFor(pathname, origin)
    document.title = m.title
    const meta = (name: string, value: string, prop = false) =>
      setMeta(`meta[${prop ? 'property' : 'name'}="${name}"]`, 'content', value, () => {
        const e = document.createElement('meta')
        e.setAttribute(prop ? 'property' : 'name', name)
        return e
      })
    meta('description', m.description)
    meta('og:title', m.title, true)
    meta('og:description', m.description, true)
    meta('og:url', origin + m.path, true)
    meta('og:image', origin + (m.image ?? DEFAULT_IMAGE), true)
    const canon = document.head.querySelector('link[rel="canonical"]')
    if (m.noindex) canon?.remove()
    else setMeta('link[rel="canonical"]', 'href', origin + m.path, () => Object.assign(document.createElement('link'), { rel: 'canonical' }))
    const robots = document.head.querySelector('meta[name="robots"]')
    if (m.noindex) meta('robots', 'noindex')
    else robots?.remove()
    if (!first.current) {
      document.head.querySelectorAll('script[type="application/ld+json"]').forEach((s) => s.remove())
      for (const ld of m.jsonLd ?? []) {
        const s = document.createElement('script')
        s.type = 'application/ld+json'
        s.textContent = JSON.stringify(ld)
        document.head.appendChild(s)
      }
    }
  }, [pathname])

  // scroll position
  useEffect(() => {
    if (first.current) return
    if (hash) {
      const el = document.getElementById(decodeURIComponent(hash.slice(1)))
      if (el) {
        el.scrollIntoView({ behavior: 'instant' })
        return
      }
    }
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
  }, [pathname, hash])

  // scroll reveals: hide only what starts below the screen, show it when it arrives
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return
    const els = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]:not([data-reveal="shown"])'))
    const below = els.filter((el) => el.getBoundingClientRect().top > window.innerHeight * 0.92)
    below.forEach((el) => el.setAttribute('data-reveal', 'pending'))
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            e.target.setAttribute('data-reveal', 'shown')
            io.unobserve(e.target)
          }
        }
      },
      { rootMargin: '0px 0px -8% 0px' },
    )
    below.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [pathname])

  useEffect(() => {
    first.current = false
  }, [])

  return null
}
