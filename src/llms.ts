/* The site's llms.txt (https://llmstxt.org): a plain summary of the site and a link to every
   page, for AI assistants and coding agents that look for it. Written at build time by
   scripts/prerender.mjs from the same tool list as the pages, so it never goes out of date. */
import { categories } from './data/categories'
import { packs } from './data/packs'
import { tools } from './data/tools'
import { SISTER, SITE_NAME } from './site'

export function llmsTxt(origin: string) {
  const url = (p: string) => origin + p
  const lines = [
    `# ${SITE_NAME}`,
    '',
    `> ${tools.length} free tools for game makers that run in the browser: turn a GIF, video or 3D model into a sprite sheet, cut sprite sheets into frames, scale pixel art without blur, make app icons for Android and iOS, and convert, compress and resize images. Files are processed on the visitor's own device and never uploaded. No sign-up, no watermark.`,
    '',
    `Every tool page has the tool itself, step-by-step instructions and answers to common questions. They also have a written guide; the sprite sheet guides include how to use the results in Godot, Unity, GameMaker and Phaser. ${SITE_NAME} is made by ${SISTER.name}, an indie game studio (${SISTER.url}).`,
  ]
  for (const c of categories) {
    const list = tools.filter((t) => t.category === c.slug)
    if (!list.length) continue
    lines.push('', `## ${c.name}`, '', `${c.description} All of them: ${url(`/tools/category/${c.slug}`)}`, '')
    for (const t of list) {
      const guide = t.guide ? ` Guide on the page: "${t.guide.title}".` : ''
      lines.push(`- [${t.name}](${url(`/tools/${t.slug}`)}): ${t.description}${guide}`)
    }
  }
  if (packs.length) {
    lines.push('', '## Asset packs', '', `Game asset packs by the same team, sold on asset stores: ${url('/packs')}`, '')
    for (const pk of packs) lines.push(`- [${pk.name}](${url(`/packs/${pk.slug}`)}): ${pk.description} For ${pk.engine}.`)
  }
  lines.push(
    '',
    '## Optional',
    '',
    `- [All tools](${url('/tools')}): the full list, searchable.`,
    `- [About](${url('/about')}): who makes the site and why.`,
    `- [Privacy](${url('/privacy')}): files stay on the visitor's device; visits are counted without cookies.`,
    `- [${SISTER.name}](${SISTER.url}): the games studio behind the site.`,
    '',
  )
  return lines.join('\n')
}
