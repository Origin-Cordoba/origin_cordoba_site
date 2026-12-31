/* Makes the share image for every tool (public/og/<slug>.jpg, 1200 x 630): the picture
   Discord, Reddit, X and chat apps show when someone posts a link to that tool.
   Each one uses real output from the tools where there is some, in the same black look
   as the site's main share image (public/og-image.jpg).

   Run it again after adding a tool or renaming one:  node scripts/og.mjs
   (or only for some tools:  node scripts/og.mjs <slug> <slug>)
   It needs Playwright and its Chromium:  npm i -D playwright && npx playwright install chromium */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import * as icons from 'lucide-react'
import { createRequire } from 'node:module'

const { chromium } = createRequire(import.meta.url)('playwright')

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const out = path.join(root, 'public/og')
fs.mkdirSync(out, { recursive: true })

// load the tool list (TypeScript) and React through Vite
const vite = await createServer({ root, logLevel: 'error', server: { middlewareMode: true }, appType: 'custom' })
const { tools } = await vite.ssrLoadModule('/src/data/tools.ts')
const { COOKIE } = await vite.ssrLoadModule('/src/components/Shape.tsx')

const data = (file, type) => `data:${type};base64,${fs.readFileSync(path.join(root, file)).toString('base64')}`
const font = data('public/fonts/google-sans-flex.woff2', 'font/woff2')
const img = {
  oldman: data('src/assets/demo/oldman-sheet.webp', 'image/webp'),
  run: data('src/assets/demo/runner-run.webp', 'image/webp'),
  run8: data('src/assets/demo/runner-8dir.webp', 'image/webp'),
  logo: data('src/assets/demo/logo-icon.webp', 'image/webp'),
  tank: data('src/assets/demo/tank.webp', 'image/webp'),
  fish: data('src/assets/demo/fish-card.webp', 'image/webp'),
}
const oldman = JSON.parse(fs.readFileSync(path.join(root, 'src/assets/demo/oldman.json'), 'utf8'))
// the tool's icon, drawn with this script's own copy of lucide-react (matched by name)
const icon = (t, size) => renderToStaticMarkup(createElement(icons[t.icon.displayName] ?? icons.Box, { size, strokeWidth: 1.6, color: '#f2f2f0' }))

/** One cell of a grid sprite sheet as a box. */
const cell = (src, cols, rows, i, w, h) =>
  `<div style="width:${w}px;height:${h}px;background:url(${src}) ${cols > 1 ? ((i % cols) / (cols - 1)) * 100 : 0}% ${rows > 1 ? (Math.floor(i / cols) / (rows - 1)) * 100 : 0}% / ${cols * 100}% ${rows * 100}% no-repeat"></div>`

const pill = (s) => `<span class="fmt">${s}</span>`
const arrow = '<svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#a3a3a0" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>'

/** The picture on the right of each card. */
function visual(t) {
  switch (t.slug) {
    case 'sprite-sheet-maker':
      return `<div class="col">${cell(img.oldman, oldman.cols, oldman.rows, 0, 340, 340 * oldman.frameHeight / oldman.frameWidth)}
        <div class="row gap8">${[2, 6, 10, 14].map((f) => `<div class="tile">${cell(img.oldman, oldman.cols, oldman.rows, f, 74, 74 * oldman.frameHeight / oldman.frameWidth)}</div>`).join('')}</div></div>`
    case 'model-to-sprite-sheet':
      return `<div class="col"><div class="light" style="padding:10px">${cell(img.run, 12, 1, 4, 260, 260)}</div>
        <div class="row gap8">${[0, 2, 4, 6].map((r) => `<div class="tile light">${cell(img.run8, 12, 8, r * 12 + 3, 70, 70)}</div>`).join('')}</div></div>`
    case 'sprite-sheet-cutter':
      // the runner's 8-direction sheet: the first frame of each direction, on its grid
      return `<div class="light" style="padding:14px"><div style="position:relative;display:grid;grid-template-columns:repeat(4,90px)">
        ${[0, 1, 2, 3, 4, 5, 6, 7].map((r) => `<div style="border:1px solid rgba(0,0,0,.14)">${cell(img.run8, 12, 8, r * 12 + 3, 88, 88)}</div>`).join('')}
        <div style="position:absolute;left:180px;top:0;width:90px;height:90px;box-shadow:inset 0 0 0 3px #1c1b19;border-radius:8px"></div></div></div>`
    case 'pixel-art-scaler':
      return `<div class="row gap24" style="align-items:flex-end"><div class="col gap8"><div class="light" style="padding:12px;border-radius:16px"><canvas id="px1" class="crisp"></canvas></div><span class="cap">2x</span></div>
        <div class="col gap8"><div class="light" style="padding:16px"><canvas id="px6" class="crisp"></canvas></div><span class="cap">9x</span></div></div>
        <script>
          const src = new Image(); src.src = '${img.run}';
          window.ready = new Promise((ok) => src.onload = () => {
            const w = 30, h = 30, small = Object.assign(document.createElement('canvas'), { width: w, height: h });
            const c = small.getContext('2d'); c.imageSmoothingQuality = 'high';
            c.drawImage(src, 4 * 288, 0, 288, 288, 0, 0, w, h);
            const d = c.getImageData(0, 0, w, h); for (let i = 3; i < d.data.length; i += 4) d.data[i] = d.data[i] > 100 ? 255 : 0; c.putImageData(d, 0, 0);
            for (const [id, k] of [['px1', 2], ['px6', 9]]) { const el = document.getElementById(id); el.width = w * k; el.height = h * k; const x = el.getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(small, 0, 0, w * k, h * k); }
            ok();
          });
        </script>`
    case 'image-to-pixel-art':
      // the tank render beside a pixel version made on the spot (48 px wide, colours snapped to a few levels)
      return `<div class="row gap24" style="align-items:center"><img src="${img.tank}" style="width:120px">${arrow}
        <div class="light" style="padding:14px"><canvas id="pxa" class="crisp"></canvas></div></div>
        <script>
          const src = new Image(); src.src = '${img.tank}';
          window.ready = new Promise((ok) => src.onload = () => {
            const w = 40, h = Math.round(src.height / src.width * w), small = Object.assign(document.createElement('canvas'), { width: w, height: h });
            const c = small.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(src, 0, 0, w, h);
            const d = c.getImageData(0, 0, w, h), a = d.data, q = (v) => Math.round(v / 51) * 51;
            for (let i = 0; i < a.length; i += 4) { if (a[i + 3] < 128) { a[i + 3] = 0; continue } a[i] = q(a[i]); a[i + 1] = q(a[i + 1]); a[i + 2] = q(a[i + 2]); a[i + 3] = 255 }
            c.putImageData(d, 0, 0);
            const el = document.getElementById('pxa'), k = Math.floor(240 / w); el.width = w * k; el.height = h * k;
            const x = el.getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(small, 0, 0, w * k, h * k); ok();
          });
        </script>`
    case 'app-icon-generator':
      return `<div class="row gap24" style="align-items:center">${[[150, '30%'], [104, '50%'], [72, '22%']].map(([s, r]) => `<img src="${img.logo}" style="width:${s}px;height:${s}px;border-radius:${r};object-fit:cover">`).join('')}</div>`
    case 'image-resizer':
      return `<div class="row gap24" style="align-items:flex-end">${[190, 110, 62].map((w) => `<img src="${img.tank}" style="width:${w}px">`).join('')}</div>`
    case 'image-compressor':
      return `<div class="col gap24" style="width:340px"><img src="${img.fish}" style="width:340px;border-radius:22px">
        <div class="col gap8" style="width:100%"><div class="bar"><span>PNG</span><span>823 KB</span></div><div class="track"><i style="width:100%"></i></div>
        <div class="bar"><span>WebP</span><span>87 KB</span></div><div class="track"><i style="width:11%"></i></div></div></div>`
    case 'colour-palette-extractor':
      return `<div class="col gap8" style="width:300px">${['#807476', '#efccaa', '#fdd762', '#a55e5f', '#5e5f5a', '#81633d'].map((c) => `<div class="swatch"><i style="background:${c}"></i>${c.toUpperCase()}</div>`).join('')}</div>`
    case 'colour-code-converter':
      return `<div class="col gap16" style="width:320px;align-items:stretch"><div style="height:120px;border-radius:24px;background:#c2622d"></div>
        ${['#C2622D', 'rgb(194 98 45)', 'hsl(21 62% 47%)', 'Color(0.76, 0.38, 0.18)'].map((s) => `<div class="code">${s}</div>`).join('')}</div>`
    case 'image-converter':
      return `<div class="col gap16">${pill('PNG')}${pill('JPG')}${pill('WebP')}</div>`
    case 'gif-to-sprite-sheet':
    case 'video-to-sprite-sheet':
      // the source format, then the finished sheet
      return `<div class="col gap16">${pill(t.slug.startsWith('gif') ? 'GIF' : 'MP4')}<div style="transform:rotate(90deg)">${arrow}</div>
        <div class="row gap8" style="margin-top:0">${[0, 4, 8, 12].map((f) => `<div class="tile">${cell(img.oldman, oldman.cols, oldman.rows, f, 74, 74 * oldman.frameHeight / oldman.frameWidth)}</div>`).join('')}</div></div>`
    case 'sprite-sheet-to-gif':
      return `<div class="col gap16"><div class="row gap8" style="margin-top:0">${[0, 4, 8, 12].map((f) => `<div class="tile">${cell(img.oldman, oldman.cols, oldman.rows, f, 74, 74 * oldman.frameHeight / oldman.frameWidth)}</div>`).join('')}</div>
        <div style="transform:rotate(90deg)">${arrow}</div>${pill('GIF')}</div>`
    case 'png-to-ico':
      return `<div class="col gap24"><div class="row gap24" style="align-items:flex-end;margin-top:0">${[128, 64, 32, 16].map((s) => `<img src="${img.logo}" style="width:${s}px;height:${s}px;border-radius:22%;object-fit:cover">`).join('')}</div>${pill('.ico')}</div>`
    case 'gorilla-tag-color-code-converter':
      return `<div class="col gap16" style="width:320px;align-items:stretch"><div style="height:150px;border-radius:24px;background:#c67155"></div>
        <div class="row gap8" style="margin-top:0;justify-content:center">${['7', '4', '3'].map((d) => `<span class="fmt" style="min-width:0;padding:16px 30px;font-size:56px">${d}</span>`).join('')}</div>
        <div class="code" style="text-align:center">#C67155</div></div>`
  }
  if (t.category === 'image-converters') {
    const [a, b] = t.name.split(' to ')
    return `<div class="col gap16" style="align-items:center">${pill(a)}<div style="transform:rotate(90deg)">${arrow}</div>${pill(b)}</div>`
  }
  return `<div style="position:relative;width:300px;height:300px;display:flex;align-items:center;justify-content:center">
    <svg viewBox="0 0 100 100" style="position:absolute;inset:0"><path d="${COOKIE}" fill="#2a2a2a"/></svg><div style="position:relative">${icon(t, 120)}</div></div>`
}

const page = (t) => `<!doctype html><html><head><meta charset="utf-8"><style>
  @font-face { font-family: 'GSF'; src: url(${font}) format('woff2'); font-weight: 1 1000; }
  * { box-sizing: border-box; margin: 0 }
  body { width: 1200px; height: 630px; background: #0f0f0f; color: #f2f2f0; font-family: 'GSF', sans-serif; font-variation-settings: 'ROND' 100; display: flex; overflow: hidden }
  .left { width: 640px; padding: 84px 0 84px 96px; display: flex; flex-direction: column; justify-content: space-between }
  .brand { display: flex; align-items: center; gap: 18px; font-size: 36px; font-weight: 500; letter-spacing: -.01em }
  h1 { max-width: 520px; font-size: 74px; font-weight: 500; line-height: 1.02; letter-spacing: -.035em }
  p { margin-top: 22px; font-size: 27px; line-height: 1.3; color: #a3a3a0; max-width: 520px }
  .panel { margin: 56px 56px 56px 0; flex: 1; border-radius: 44px; background: #1b1b1b; display: flex; align-items: center; justify-content: center; overflow: hidden }
  .row { display: flex } .col { display: flex; flex-direction: column; align-items: center } .gap8 { gap: 8px } .gap16 { gap: 16px } .gap24 { gap: 24px }
  .col > .row { margin-top: 18px }
  .tile { background: #262626; border-radius: 14px; padding: 4px }
  .light { background: #efede8; border-radius: 28px } .light .tile, .tile.light { background: #efede8 }
  .crisp { image-rendering: pixelated } .cap { font-size: 20px; font-weight: 600; color: #a3a3a0 }
  .fmt { display: inline-block; min-width: 200px; text-align: center; padding: 18px 34px; border-radius: 999px; background: #2a2a2a; font-size: 48px; font-weight: 600 }
  .bar { display: flex; justify-content: space-between; width: 100%; font-size: 22px; font-weight: 600 }
  .track { width: 100%; height: 12px; border-radius: 99px; background: #2a2a2a; margin-bottom: 8px } .track i { display: block; height: 100%; border-radius: 99px; background: #f2f2f0 }
  .swatch { display: flex; align-items: center; gap: 16px; width: 100%; padding: 6px 18px 6px 6px; border-radius: 99px; background: #262626; font-size: 24px; font-weight: 600 }
  .swatch i { width: 44px; height: 44px; border-radius: 50% }
  .code { padding: 12px 20px; border-radius: 16px; background: #262626; font-size: 24px; font-weight: 600 }
</style></head><body>
  <div class="left">
    <div class="brand"><svg width="56" height="56" viewBox="0 0 100 100"><path d="${COOKIE}" fill="#f2f2f0"/><path d="M64.1 35.9A20 20 0 1 0 64.1 64.1" fill="none" stroke="#0f0f0f" stroke-width="11" stroke-linecap="round"/></svg>Origin Córdoba</div>
    <div><h1>${t.name}</h1><p>${t.short}</p></div>
  </div>
  <div class="panel">${visual(t)}</div>
</body></html>`

const browser = await chromium.launch()
const tab = await browser.newPage({ viewport: { width: 1200, height: 630 } })
// only some tools:  node scripts/og.mjs png-to-ico svg-to-png
const only = process.argv.slice(2)
for (const t of tools.filter((x) => !only.length || only.includes(x.slug))) {
  await tab.setContent(page(t), { waitUntil: 'load' })
  await tab.evaluate(() => Promise.all([document.fonts.ready, window.ready]))
  await tab.screenshot({ path: path.join(out, `${t.slug}.jpg`), type: 'jpeg', quality: 86 })
  console.log('og/' + t.slug + '.jpg')
}
await browser.close()
await vite.close()
