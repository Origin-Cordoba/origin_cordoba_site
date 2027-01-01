/* Build step 3 of 3: turn every address into a real HTML file, so search engines and
   link previews see the full page, titles and structured data without running scripts.

   Uses the server build (dist-ssr/entry-server.js) to render each page, puts the result
   into dist/index.html's shell, and writes:
     dist/<path>/index.html and dist/<path>.html   every page (served as /<path>)
     dist/404.html                                 the "not found" page
     dist/sitemap.xml, dist/robots.txt, dist/llms.txt (a summary for AI assistants)

   The site's public address comes from SITE_URL, or on Vercel from the production
   domain Vercel provides (VERCEL_PROJECT_PRODUCTION_URL). */
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const root = process.cwd()
const dist = path.join(root, 'dist')
const ssrDir = path.join(root, 'dist-ssr')
const { render, allPaths, embedPaths, metaFor, headTags, llmsTxt, lastModified } = await import(pathToFileURL(path.join(ssrDir, 'entry-server.js')).href)

const origin = (
  process.env.SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:4173')
).replace(/\/+$/, '')

const template = fs.readFileSync(path.join(dist, 'index.html'), 'utf8')
if (!template.includes('<!--head-->') || !template.includes('<div id="root"></div>')) {
  throw new Error('index.html needs <!--head--> and <div id="root"></div>')
}

function page(url) {
  const html = render(url)
  const meta = metaFor(url, origin)
  return template
    .replace('<!--head-->', headTags(meta, origin))
    .replace('<div id="root"></div>', `<div id="root">${html}</div>`)
}

const paths = allPaths()
for (const url of paths) {
  const html = page(url)
  if (url === '/') {
    fs.writeFileSync(path.join(dist, 'index.html'), html)
    continue
  }
  const rel = url.replace(/^\//, '')
  fs.mkdirSync(path.join(dist, rel), { recursive: true })
  fs.writeFileSync(path.join(dist, rel, 'index.html'), html)
  fs.writeFileSync(path.join(dist, `${rel}.html`), html)
}
// tools on their own, for other sites to show (not in the sitemap, marked noindex)
for (const url of embedPaths()) {
  const rel = url.replace(/^\//, '')
  fs.mkdirSync(path.join(dist, rel), { recursive: true })
  const html = page(url)
  fs.writeFileSync(path.join(dist, rel, 'index.html'), html)
  fs.writeFileSync(path.join(dist, `${rel}.html`), html)
}
fs.writeFileSync(path.join(dist, '404.html'), page('/404'))

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${paths
  .map((p) => {
    const date = lastModified(p)
    return `  <url><loc>${origin}${p}</loc>${date ? `<lastmod>${date}</lastmod>` : ''}</url>`
  })
  .join('\n')}
</urlset>
`
fs.writeFileSync(path.join(dist, 'sitemap.xml'), sitemap)
fs.writeFileSync(path.join(dist, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`)
fs.writeFileSync(path.join(dist, 'llms.txt'), llmsTxt(origin))
fs.rmSync(ssrDir, { recursive: true, force: true })

console.log(`Prerendered ${paths.length} pages and 404.html for ${origin}`)
