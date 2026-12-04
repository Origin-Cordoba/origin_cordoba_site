/* What each slide of the home page slideshow shows. Every picture is real output: the
   old man is a GIF run through the Sprite Sheet Maker, the runner was recorded with the
   3D Model to Sprite Sheet tool (from the sample model, public/samples/runner.fbx), and
   the palette was measured from the old man's first frame and the file sizes from the High on
   Fish store banner (1280 × 720) saved as PNG and as WebP at quality 80. */
import oldmanSrc from '../../assets/demo/oldman-sheet.webp'
import oldmanInfo from '../../assets/demo/oldman.json'
import runSrc from '../../assets/demo/runner-run.webp'
import run8Src from '../../assets/demo/runner-8dir.webp'
import fighterSrc from '../../assets/demo/fighter-sheet.webp'
import fishSrc from '../../assets/demo/fish-card.webp'
import logoSrc from '../../assets/demo/logo-icon.webp'
import tankSrc from '../../assets/demo/tank.webp'
import SheetPlayer, { framePos, useFrame, type Sheet } from './SheetPlayer'

const oldman: Sheet = { src: oldmanSrc, cols: oldmanInfo.cols, rows: oldmanInfo.rows, fw: oldmanInfo.frameWidth, fh: oldmanInfo.frameHeight }
/** 12 frames of the runner seen from her right side, so she runs to the right */
const run: Sheet = { src: runSrc, cols: 12, rows: 1, fw: 288, fh: 288 }
/** the same run from 8 directions, one row each */
const run8: Sheet = { src: run8Src, cols: 12, rows: 8, fw: 112, fh: 112 }
/** a 3 by 3 sheet with 8 frames, the last cell empty */
const fighter: Sheet = { src: fighterSrc, cols: 3, rows: 3, fw: 222, fh: 236 }
const OLDMAN_FRAMES = Array.from({ length: oldmanInfo.frames }, (_, i) => i)
const count = (n: number, from = 0) => Array.from({ length: n }, (_, i) => from + i)
const DIRS = ['S', 'SE', 'E', 'NE', 'N', 'NW', 'W', 'SW']

type V = { playing: boolean }

/** Frame 0 of the old man, cropped to fill a box. */
function OldmanStill({ className = '' }: { className?: string }) {
  return (
    <div className={`relative overflow-hidden ${className}`}>
      <div
        className="absolute left-1/2 top-0 h-full -translate-x-1/2"
        style={{
          aspectRatio: `${oldman.fw} / ${oldman.fh}`,
          backgroundImage: `url(${oldman.src})`,
          backgroundSize: `${oldman.cols * 100}% ${oldman.rows * 100}%`,
          backgroundPosition: framePos(oldman, 0),
        }}
      />
    </div>
  )
}

function SpriteMakerVisual({ playing }: V) {
  const i = useFrame(OLDMAN_FRAMES.length, playing, oldmanInfo.durations)
  return (
    <div className="flex h-full flex-col justify-center gap-4 p-5 sm:p-8">
      <div
        role="img"
        aria-label="An old man walking, played from a sprite sheet"
        className="mx-auto w-full max-w-[30rem]"
        style={{
          aspectRatio: `${oldman.fw} / ${oldman.fh}`,
          backgroundImage: `url(${oldman.src})`,
          backgroundSize: `${oldman.cols * 100}% ${oldman.rows * 100}%`,
          backgroundPosition: framePos(oldman, i),
        }}
      />
      <div className="slide-strip mx-auto grid w-full max-w-[40rem] gap-1" style={{ gridTemplateColumns: `repeat(8, minmax(0, 1fr))` }} aria-hidden="true">
        {OLDMAN_FRAMES.filter((f) => f % 2 === 0).map((f) => (
          <span
            key={f}
            data-on={f === i - (i % 2)}
            className="rounded-[5px]"
            style={{ aspectRatio: `${oldman.fw} / ${oldman.fh}`, backgroundImage: `url(${oldman.src})`, backgroundSize: `${oldman.cols * 100}% ${oldman.rows * 100}%`, backgroundPosition: framePos(oldman, f) }}
          />
        ))}
      </div>
    </div>
  )
}

function ModelVisual({ playing }: V) {
  return (
    <div className="grid h-full grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] items-center gap-3 p-4 sm:gap-6 sm:p-7">
      <div className="slide-cell flex h-full items-center justify-center rounded-[22px]">
        <SheetPlayer sheet={run} frames={count(12)} playing={playing} ms={42} className="h-[92%] w-auto" label="A 3D character running to the right, recorded as a sprite sheet" />
      </div>
      <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
        {DIRS.map((d, r) => (
          <div key={d} className="slide-cell relative flex aspect-square items-center justify-center rounded-[12px]">
            <SheetPlayer sheet={run8} frames={count(12, r * 12)} playing={playing} ms={42} className="h-full w-full" />
            <span className="absolute left-1.5 top-1 text-[0.62rem] font-semibold">{d}</span>
          </div>
        ))}
        <p className="col-span-4 mt-1 text-center text-xs font-medium text-bone-dim">Recorded from 8 directions</p>
      </div>
    </div>
  )
}

function CutterVisual({ playing }: V) {
  const i = useFrame(8, playing, 140)
  return (
    <div className="grid h-full grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-4 p-5 sm:gap-8 sm:p-8">
      <div className="relative mx-auto w-full max-w-[22rem]" style={{ aspectRatio: `${fighter.cols * fighter.fw} / ${fighter.rows * fighter.fh}` }}>
        <img src={fighter.src} alt="A sprite sheet with eight frames of a pixel art fighter" className="absolute inset-0 h-full w-full" loading="lazy" />
        <div className="slide-grid slide-grid-3 absolute inset-0" aria-hidden="true" />
        <div
          className="slide-pick absolute left-0 top-0"
          style={{ width: `${100 / 3}%`, height: `${100 / 3}%`, transform: `translate(${(i % 3) * 100}%, ${Math.floor(i / 3) * 100}%)` }}
          aria-hidden="true"
        />
      </div>
      <div className="flex flex-col items-center gap-3">
        <div className="slide-cell w-full max-w-[12rem] rounded-[20px] p-3">
          <SheetPlayer sheet={fighter} frames={count(8)} playing={playing} ms={140} className="w-full" label="The frames played as an animation" />
        </div>
        <span className="text-sm font-semibold tabular-nums">Frame {i + 1} of 8</span>
      </div>
    </div>
  )
}

function IconsVisual(_: V) {
  const icons: [string, number, string][] = [
    ['512', 156, 'rounded-[30%]'],
    ['192', 120, 'rounded-full'],
    ['180', 98, 'rounded-[22%]'],
    ['96', 74, 'rounded-[30%]'],
    ['48', 50, 'rounded-full'],
  ]
  return (
    <div className="flex h-full flex-wrap items-center justify-center gap-4 p-6 sm:gap-7 sm:p-8" role="img" aria-label="One logo turned into app icons of several sizes and shapes">
      {icons.map(([label, size, shape]) => (
        <div key={label} className="flex flex-col items-center gap-2" style={{ ['--icon' as string]: `${size}px` }}>
          <img src={logoSrc} alt="" loading="lazy" className={`slide-icon object-cover ${shape}`} />
          <span className="text-xs font-semibold tabular-nums">{label} px</span>
        </div>
      ))}
    </div>
  )
}

function ResizerVisual(_: V) {
  const sizes: [number, string][] = [
    [100, '1080 × 1080'],
    [62, '512 × 512'],
    [40, '256 × 256'],
    [26, '128 × 128'],
  ]
  return (
    <div className="flex h-full items-end justify-center gap-3 px-5 pb-8 pt-6 sm:gap-6 sm:px-8" role="img" aria-label="A tank picture resized to four sizes">
      {sizes.map(([pct, label]) => (
        <div key={label} className="flex min-w-0 flex-col items-center gap-2" style={{ width: `${pct * 0.36}%` }}>
          <img src={tankSrc} alt="" loading="lazy" className="w-full" />
          <span className="whitespace-nowrap text-[0.7rem] font-semibold tabular-nums sm:text-xs">{label}</span>
        </div>
      ))}
    </div>
  )
}

const PALETTE = ['#807476', '#efccaa', '#fdd762', '#a55e5f', '#5e5f5a', '#81633d']

function PaletteVisual(_: V) {
  return (
    <div className="grid h-full grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] items-center gap-4 p-5 sm:gap-8 sm:p-8">
      <OldmanStill className="aspect-[395/260] w-full rounded-[18px]" />
      <ul className="grid gap-1.5" aria-label="The six main colours">
        {PALETTE.map((c) => (
          <li key={c} className="slide-swatch flex items-center gap-3 rounded-full p-1.5 pr-4">
            <span className="h-8 w-8 flex-none rounded-full sm:h-9 sm:w-9" style={{ backgroundColor: c }} />
            <span className="text-sm font-semibold uppercase tabular-nums">{c}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function CompressVisual(_: V) {
  return (
    <div className="grid h-full grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] items-center gap-4 p-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:gap-8 sm:p-8">
      <img src={fishSrc} alt="The High on Fish store banner" loading="lazy" className="aspect-video w-full rounded-[18px] object-cover" />
      <div className="grid gap-4">
        {[
          ['PNG', '823 KB', 100],
          ['WebP', '87 KB', 11],
        ].map(([fmt, size, pct]) => (
          <div key={fmt as string}>
            <div className="flex items-baseline justify-between text-sm font-semibold">
              <span>{fmt}</span>
              <span className="tabular-nums">{size}</span>
            </div>
            <div className="slide-bar mt-1.5 h-3 rounded-full">
              <div className="h-full rounded-full bg-bone" style={{ width: `${pct}%` }} />
            </div>
          </div>
        ))}
        <p className="text-[1.6rem] font-medium leading-none tracking-tight sm:text-[3.25rem]">89% smaller</p>
      </div>
    </div>
  )
}

export const SLIDES: { slug: string; Visual: (p: V) => React.ReactNode; checker?: boolean }[] = [
  { slug: 'sprite-sheet-maker', Visual: SpriteMakerVisual, checker: true },
  { slug: 'model-to-sprite-sheet', Visual: ModelVisual },
  { slug: 'sprite-sheet-cutter', Visual: CutterVisual, checker: true },
  { slug: 'app-icon-generator', Visual: IconsVisual },
  { slug: 'image-resizer', Visual: ResizerVisual, checker: true },
  { slug: 'colour-palette-extractor', Visual: PaletteVisual, checker: true },
  { slug: 'image-compressor', Visual: CompressVisual },
]
