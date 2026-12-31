import { lazy, Suspense, useEffect, useState } from 'react'
import type { Tool } from '../data/tools'

/* Each tool's interactive part is loaded only when its page is opened, so the rest of
   the site stays light. Add a new kind of tool here and in ToolWidget (data/tools.ts). */
const SpriteSheetMaker = lazy(() => import('./SpriteSheetMaker'))
const ImageBatch = lazy(() => import('./ImageBatch'))
const SpriteCutter = lazy(() => import('./SpriteCutter'))
const PixelScaler = lazy(() => import('./PixelScaler'))
const AppIcons = lazy(() => import('./AppIcons'))
const PaletteExtractor = lazy(() => import('./PaletteExtractor'))
const ColourConverter = lazy(() => import('./ColourConverter'))
const ModelToSprite = lazy(() => import('./ModelToSprite'))
const PixelArt = lazy(() => import('./PixelArt'))
const GorillaTagColours = lazy(() => import('./GorillaTagColours'))

export function WidgetLoading({ tall = false }: { tall?: boolean }) {
  return (
    <div className={`card flex flex-col gap-4 p-5 ${tall ? 'min-h-[560px]' : 'min-h-[320px]'}`} role="status" aria-label="Loading the tool">
      <div className="skeleton h-40 w-full" />
      <div className="flex gap-3">
        <div className="skeleton h-10 w-32" />
        <div className="skeleton h-10 w-24" />
      </div>
      <span className="sr-only">Loading the tool</span>
    </div>
  )
}

export default function ToolWidget({ tool }: { tool: Tool }) {
  // the prerendered page shows the placeholder; the tool itself loads in the browser
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const w = tool.widget
  if (!mounted) return <WidgetLoading tall={w.kind === 'sprite-sheet-maker' || w.kind === 'model-to-sprite'} />
  let el: React.ReactNode = null
  switch (w.kind) {
    case 'sprite-sheet-maker':
      el = <SpriteSheetMaker />
      break
    case 'image-batch':
      el = <ImageBatch mode={w.mode} to={w.to} from={w.from} toolName={tool.name} />
      break
    case 'sprite-cutter':
      el = <SpriteCutter gif={w.gif} />
      break
    case 'pixel-scaler':
      el = <PixelScaler />
      break
    case 'app-icons':
      el = <AppIcons />
      break
    case 'palette':
      el = <PaletteExtractor />
      break
    case 'colour-converter':
      el = <ColourConverter />
      break
    case 'model-to-sprite':
      el = <ModelToSprite />
      break
    case 'pixel-art':
      el = <PixelArt />
      break
    case 'gorilla-tag':
      el = <GorillaTagColours />
      break
  }
  return <Suspense fallback={<WidgetLoading tall={w.kind === 'sprite-sheet-maker' || w.kind === 'model-to-sprite'} />}>{el}</Suspense>
}
