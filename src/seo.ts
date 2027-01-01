import { categories, categoryBySlug } from './data/categories'
import { tools, toolBySlug, toolsIn, type Tool } from './data/tools'
import { packs, packBySlug } from './data/packs'
import { EMAIL, SISTER, SITE_NAME } from './site'

export { EMAIL, SITE_NAME }
export const DEFAULT_IMAGE = '/og-image.jpg'
// spellings people type, so search engines read them as the same brand
const ALT_NAMES = ['OriginCordoba', 'Origin Cordoba']

export type Meta = {
  title: string
  description: string
  path: string
  image?: string
  type?: 'website' | 'article'
  jsonLd?: Record<string, unknown>[]
  noindex?: boolean
  /** The main image of the page, fetched first so it shows sooner. */
  preload?: { href: string; srcset?: string; sizes?: string }
}

const full = (t: string) => `${t} | ${SITE_NAME}`

export const toolTitle = (t: Tool) =>
  t.category === 'image-converters' && t.slug !== 'image-converter' ? `${t.name} Converter` : t.name

/** Every address the site has, for prerendering and the sitemap. */
/** Tools shown on their own for other sites (see EmbedPage); kept out of the sitemap. */
export const embedPaths = () => tools.map((t) => `/embed/${t.slug}`)

export function allPaths() {
  const paths = ['/', '/tools', '/packs', '/about', '/privacy']
  for (const c of categories) paths.push(`/tools/category/${c.slug}`)
  for (const t of tools) paths.push(`/tools/${t.slug}`)
  for (const pk of packs) paths.push(`/packs/${pk.slug}`)
  return paths
}

/** Title, description and structured data for one address. `origin` is the site's
    address (https://example.com) so links in structured data are absolute. */
export function metaFor(path: string, origin: string): Meta {
  const url = (p: string) => origin + p
  const org = {
    '@type': 'Organization',
    '@id': url('/#organization'),
    name: SITE_NAME,
    alternateName: ALT_NAMES,
    url: url('/'),
    logo: url('/apple-touch-icon.png'),
    email: EMAIL,
    // the sister site, so search engines know both belong to the same people
    // other places the same brand lives, so search engines and AI tools treat them as one
    sameAs: [SISTER.url, 'https://github.com/Origin-Cordoba'],
  }
  const crumbs = (items: [string, string][]) => ({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map(([name, p], i) => ({ '@type': 'ListItem', position: i + 1, name, item: url(p) })),
  })
  const itemList = (list: Tool[]) => ({
    '@type': 'ItemList',
    numberOfItems: list.length,
    itemListElement: list.map((t, i) => ({ '@type': 'ListItem', position: i + 1, name: t.name, url: url(`/tools/${t.slug}`) })),
  })

  const p = path.replace(/\/+$/, '') || '/'
  const parts = p.split('/').filter(Boolean)

  if (p === '/') {
    return {
      title: full('Free Sprite Sheet and Game Dev Tools'),
      description: `${tools.length} free tools for game makers that run in your browser: sprite sheets, 3D model to sprites, app icons, image conversion and colour palettes. No uploads.`,
      path: p,
      jsonLd: [
        { '@context': 'https://schema.org', ...org },
        {
          '@context': 'https://schema.org',
          '@type': 'WebSite',
          name: SITE_NAME,
          alternateName: ALT_NAMES,
          url: url('/'),
          publisher: { '@id': url('/#organization') },
          potentialAction: {
            '@type': 'SearchAction',
            target: { '@type': 'EntryPoint', urlTemplate: url('/tools?q={search_term_string}') },
            'query-input': 'required name=search_term_string',
          },
        },
      ],
    }
  }

  if (p === '/tools') {
    return {
      title: 'Free Online Image and Game Asset Tools',
      description: `${tools.length} free tools that run in your browser: sprite sheets, image conversion and compression, app icons and colour palettes. No uploads, no sign-up.`,
      path: p,
      jsonLd: [
        { '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'Tools library', url: url(p), mainEntity: itemList(tools) },
        crumbs([['Home', '/'], ['Tools', '/tools']]),
      ],
    }
  }

  if (parts[0] === 'tools' && parts[1] === 'category') {
    const c = categoryBySlug(parts[2])
    if (c) {
      const list = toolsIn(c.slug)
      return {
        title: c.seoTitle,
        description: c.description,
        path: p,
        jsonLd: [
          { '@context': 'https://schema.org', '@type': 'CollectionPage', name: c.name, description: c.description, url: url(p), mainEntity: itemList(list) },
          crumbs([['Home', '/'], ['Tools', '/tools'], [c.name, p]]),
        ],
      }
    }
  }

  if (parts[0] === 'tools' && parts.length === 2) {
    const t = toolBySlug(parts[1])
    if (t) {
      const c = categoryBySlug(t.category)!
      const ld: Record<string, unknown>[] = [
        {
          '@context': 'https://schema.org',
          '@type': 'WebApplication',
          name: toolTitle(t),
          url: url(p),
          description: t.description,
          // values Google recognises: game asset tools are developer tools, colour tools design tools
          applicationCategory: t.category === 'game-assets' ? 'DeveloperApplication' : t.category === 'colour' ? 'DesignApplication' : 'MultimediaApplication',
          operatingSystem: 'Any (runs in a web browser)',
          browserRequirements: 'Requires JavaScript',
          isAccessibleForFree: true,
          offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
          provider: { '@id': url('/#organization'), '@type': 'Organization', name: SITE_NAME },
          datePublished: t.added,
          dateModified: t.updated ?? t.added,
        },
        crumbs([['Home', '/'], ['Tools', '/tools'], [c.name, `/tools/category/${c.slug}`], [t.name, p]]),
      ]
      if (t.faqs.length) {
        ld.push({
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: t.faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
        })
      }
      // share image made by scripts/og.mjs
      return { title: t.seoTitle ?? `${toolTitle(t)}, Free Online Tool`, description: t.description, path: p, image: `/og/${t.slug}.jpg`, jsonLd: ld }
    }
  }

  if (p === '/packs') {
    return {
      title: 'Unity Asset Packs: Models, Effects and Scripts',
      description: `Ready-made game assets for Unity from the people behind ${SITE_NAME}: models, effects, sound and scripts that work the moment you drop them in.`,
      path: p,
      jsonLd: [
        {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: 'Asset packs',
          url: url(p),
          mainEntity: {
            '@type': 'ItemList',
            numberOfItems: packs.length,
            itemListElement: packs.map((pk, i) => ({ '@type': 'ListItem', position: i + 1, name: pk.name, url: url(`/packs/${pk.slug}`) })),
          },
        },
        crumbs([['Home', '/'], ['Asset packs', '/packs']]),
      ],
    }
  }

  if (parts[0] === 'packs' && parts.length === 2) {
    const pk = packBySlug(parts[1])
    if (pk) {
      return {
        title: `${pk.name}: Low-Poly Tank Asset Pack for Unity`,
        description: pk.description,
        path: p,
        image: `/og/${pk.slug}.jpg`,
        preload: { href: pk.cover, srcset: `${pk.coverSmall} 768w, ${pk.cover} 2400w`, sizes: '(min-width: 1216px) 1168px, 100vw' },
        jsonLd: [
          // Google treats a Product without a price as an error, so the pack is described as a
          // product only once it has a store price; until then it is a plain creative work.
          pk.price === undefined
            ? {
                '@context': 'https://schema.org',
                '@type': 'CreativeWork',
                name: pk.name,
                description: pk.description,
                url: url(p),
                image: url(`/og/${pk.slug}.jpg`),
                creator: { '@id': url('/#organization'), '@type': 'Organization', name: SITE_NAME },
                genre: 'Game assets',
              }
            : {
                '@context': 'https://schema.org',
                '@type': 'Product',
                name: pk.name,
                description: pk.description,
                url: url(p),
                image: url(`/og/${pk.slug}.jpg`),
                brand: { '@id': url('/#organization'), '@type': 'Organization', name: SITE_NAME },
                category: 'Game assets',
                offers: {
                  '@type': 'Offer',
                  price: pk.price.toFixed(2),
                  priceCurrency: 'USD',
                  availability: 'https://schema.org/InStock',
                  url: pk.store.url,
                },
              },
          {
            '@context': 'https://schema.org',
            '@type': 'FAQPage',
            mainEntity: pk.faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
          },
          crumbs([['Home', '/'], ['Asset packs', '/packs'], [pk.name, p]]),
        ],
      }
    }
  }

  if (p === '/about') {
    return {
      title: full('About'),
      description: `${SITE_NAME} is a library of free tools for game makers and artists that run in your browser. Your files stay on your device.`,
      path: p,
      jsonLd: [{ '@context': 'https://schema.org', '@type': 'AboutPage', url: url(p), mainEntity: { ...org } }, crumbs([['Home', '/'], ['About', p]])],
    }
  }

  if (p === '/privacy') {
    return {
      title: full('Privacy'),
      description: `How ${SITE_NAME} handles your files and data: the tools run in your browser, nothing you open is uploaded, and visits are counted without cookies.`,
      path: p,
      jsonLd: [crumbs([['Home', '/'], ['Privacy', p]])],
    }
  }

  if (parts[0] === 'embed' && parts.length === 2) {
    const t = toolBySlug(parts[1])
    // the same tool as its real page, so only that page should be found in search
    if (t) return { title: full(t.name), description: t.description, path: p, noindex: true }
  }

  return {
    title: full('Page not found'),
    description: 'That page does not exist, or it has moved.',
    path: p,
    noindex: true,
  }
}

/** When a page's text last changed, if known. A wrong date is worse than none. */
export function lastModified(path: string) {
  const [section, slug, extra] = path.split('/').filter(Boolean)
  if (section !== 'tools' || !slug || extra) return undefined
  const t = toolBySlug(slug)
  return t ? (t.updated ?? t.added) : undefined
}

/** The tags that go in <head> for a page. Used by the prerender step. */
export function headTags(m: Meta, origin: string) {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
  const image = origin + (m.image ?? DEFAULT_IMAGE)
  const canonical = origin + (m.path === '/' ? '/' : m.path)
  const tags = [
    `<title>${esc(m.title)}</title>`,
    `<meta name="description" content="${esc(m.description)}" />`,
    m.noindex ? '<meta name="robots" content="noindex" />' : `<link rel="canonical" href="${esc(canonical)}" />`,
    `<meta property="og:type" content="${m.type ?? 'website'}" />`,
    `<meta property="og:site_name" content="${SITE_NAME}" />`,
    `<meta property="og:title" content="${esc(m.title)}" />`,
    `<meta property="og:description" content="${esc(m.description)}" />`,
    `<meta property="og:url" content="${esc(canonical)}" />`,
    `<meta property="og:image" content="${esc(image)}" />`,
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    '<meta name="twitter:card" content="summary_large_image" />',
  ]
  if (m.preload) {
    const pl = m.preload
    tags.push(
      `<link rel="preload" as="image" href="${esc(pl.href)}"${pl.srcset ? ` imagesrcset="${esc(pl.srcset)}" imagesizes="${esc(pl.sizes ?? '100vw')}"` : ''} fetchpriority="high" />`,
    )
  }
  for (const ld of m.jsonLd ?? []) {
    tags.push(`<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`)
  }
  return tags.join('\n    ')
}
