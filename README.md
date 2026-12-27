# Origin Córdoba

**Use the tools: [origincordoba.com](https://www.origincordoba.com)**

- [3D Model to Sprite Sheet](https://www.origincordoba.com/tools/model-to-sprite-sheet): render FBX or GLB animations as 2D sprites
- [Sprite Sheet Maker](https://www.origincordoba.com/tools/sprite-sheet-maker): turn a GIF or video into a sprite sheet
- [Sprite Sheet Cutter](https://www.origincordoba.com/tools/sprite-sheet-cutter): split a sheet into frames
- [Pixel Art Scaler](https://www.origincordoba.com/tools/pixel-art-scaler): upscale pixel art without blur
- [Fantasy Tanks](https://www.origincordoba.com/packs/fantasy-tanks): our low-poly asset pack for Unity

A growing library of free browser tools for game makers and artists. Its sister site,
Origin Thulium (the games), lives in its own repo; the two link to each other.
Vite, React 19, TypeScript, Tailwind CSS 4 and React Router, hosted on Vercel.

The site's name, contact email and the sister site's address are in `src/site.ts`.

## Working on it

```bash
npm install
npm run dev       # local site at http://localhost:5173
npm run lint
npm run build     # type-check, build, then prerender every page into dist/
npm run preview   # serve dist/ the way Vercel will
```

## How the site is put together

| Path | What it holds |
| --- | --- |
| `src/data/tools.ts` | Every tool: name, text, category, keywords, FAQ, and which widget it shows. |
| `src/data/categories.ts` | Tool categories, their order, icons and accent colours. |
| `src/data/packs.ts` | Asset packs (Fantasy Tanks): text, pictures and the store link "Get the pack" opens. Pictures are in `src/assets/packs/<slug>/`. |
| `src/data/games.ts` | The sister site's games, shown on the home page. A copy: refresh it with `npm run sync-games`. |
| `src/site.ts` | Site name, email, and the sister site's name and address. |
| `src/tools/` | The working part of each tool (loaded only on that tool's page). |
| `src/pages/` | Home, tools library and category pages, tool page, about, privacy, 404. |
| `src/components/` | Shared pieces: tool card, category card, game showcase, command palette, nav, footer. |
| `src/seo.ts` | Title, description, canonical and structured data for every address, and the list of all addresses. |
| `src/index.css` | Design tokens and shared styles. Black and white only: dark mode overrides the same tokens. |
| `scripts/prerender.mjs` | Turns every page into real HTML at build time, and writes `sitemap.xml`, `robots.txt` and `404.html`. |
| `public/ssm-app/` | The Sprite Sheet Maker (generated from the spritegen project, see below). |

### Adding a tool

1. Add an entry to `tools` in `src/data/tools.ts`. The `slug` becomes the address
   (`/tools/<slug>`), so pick it once and keep it.
2. If it can reuse an existing widget (for example another `image-batch` converter), you
   are done. Otherwise add a component in `src/tools/` and a case for it in
   `src/tools/index.tsx`.

The library, search, command palette, category pages, related tools, footer, sitemap
and structured data all pick the new tool up by themselves. Set `featured` to place it
in "Popular tools" on the home page (lower numbers come first).

### Asset packs

Packs are sold on the Unity Asset Store; the pages at `/packs` show them off and every
"Get the pack" button opens the store. To add a pack, add an entry to `src/data/packs.ts`,
put its pictures in `src/assets/packs/<slug>/` and a 1200 × 630 share image at
`public/og/<slug>.jpg`. When a pack goes live, paste its store link into its `store.url`.

### Keeping the sister sites in step

Each site keeps a copy of the other's list so it can show it: this site copies the games,
Origin Thulium copies the tools. With both folders side by side on your computer:

```bash
npm run sync-games                 # here, after a game is added on Origin Thulium
cd ../origin-thulium && npm run sync-tools   # there, after a tool is added here
```

## Search engines

Every page is prerendered, so search engines and link previews get the full content,
title, description and structured data (schema.org) without running scripts. The
browser then picks up from that HTML.

Canonical links and the sitemap need the site's public address. On Vercel it is taken
from the production domain automatically (`VERCEL_PROJECT_PRODUCTION_URL`). To set it
yourself, add an environment variable `SITE_URL`, for example `https://origincordoba.com`.

After the first deploy, submit `https://<your-domain>/sitemap.xml` in Google Search Console.

## Favourites, recent tools and theme

Stored in the visitor's browser only (`localStorage` keys `ot-favourites`, `ot-recent`
and `theme`). There are no accounts and nothing is sent anywhere.

## The Sprite Sheet Maker

The tool runs entirely in the visitor's browser: its Python code runs on
[Pyodide](https://pyodide.org) in a web worker, and the optional AI cut-out runs on
[onnxruntime-web](https://onnxruntime.ai). The page at `/tools/sprite-sheet-maker` shows
`public/ssm-app/app.html` in a frame. After changing the tool, refresh that folder:

```bash
cd ../spritegen
python tools/export_web_host.py ../origin-cordoba/public/ssm-app
```

An existing `config.json` is kept; add `--reset-config` to restore the defaults.

### config.json

| Key | Meaning |
| --- | --- |
| `pyodide` | Where Pyodide is loaded from (jsDelivr by default). |
| `ort` | Where onnxruntime-web is loaded from (jsDelivr by default). |
| `maxUploadMb` | Largest file the tool accepts. |
| `models` | The two AI cut-out models: `url` and `size` in bytes. Remove the key to hide the AI option. |
| `wheels` | Written by the export script. Leave as is. |

### Host the AI models yourself (recommended)

The models are about 176 MB each, too big for this repo or for Vercel. By default they
come from a public Hugging Face mirror we don't control. To keep them available:

1. Create a free account at huggingface.co and a new **model** repository.
2. Upload `isnet-anime.onnx` and `isnet-general-use.onnx` (the files the desktop app
   downloads into its `models` folder).
3. In `public/ssm-app/config.json`, point the URLs at your copies:
   `https://huggingface.co/<you>/<repo>/resolve/main/isnet-anime.onnx`

Hugging Face sends the CORS headers browsers need; GitHub release downloads do not.

## Deploying

Push to `main`. Vercel runs `npm run build` and serves `dist/`. `vercel.json` turns on
clean addresses (`/tools` serves `tools.html`), removes trailing slashes, caches the
hashed files in `/assets/` for a year and sets a few security headers. Unknown addresses
get `404.html` with a real 404 status.
