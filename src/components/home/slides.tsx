/* What each slide of the home page slideshow shows. Every picture is real output: the
   old man is a GIF run through the Sprite Sheet Maker, the robot was recorded with the
   3D Model to Sprite Sheet tool, and the palette and file sizes were measured from the
   same frame. */
import oldmanSrc from '../../assets/demo/oldman-sheet.webp'
import oldmanInfo from '../../assets/demo/oldman.json'
import robotSrc from '../../assets/demo/robot-8dir.webp'
import SheetPlayer, { framePos, useFrame, type Sheet } from './SheetPlayer'

const oldman: Sheet = { src: oldmanSrc, cols: oldmanInfo.cols, rows: oldmanInfo.rows, fw: oldmanInfo.frameWidth, fh: oldmanInfo.frameHeight }
const robot: Sheet = { src: robotSrc, cols: 8, rows: 8, fw: 128, fh: 128 }
const OLDMAN_FRAMES = Array.from({ length: oldmanInfo.frames }, (_, i) => i)
const ORIGINAL_BG = oldmanInfo.background
const row = (r: number) => Array.from({ length: 8 }, (_, i) => r * 8 + i)
const DIRS = ['S', 'SE', 'E', 'NE', 'N', 'NW', 'W', 'SW']

type V = { playing: boolean }

/** Frame 0 of the old man, cropped to fill a box. */
function OldmanStill({ className = '', bg }: { className?: string; bg?: string }) {
  return (
    <div className={`relative overflow-hidden ${className}`} style={bg ? { backgroundColor: bg } : undefined}>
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
    <div className="grid h-full grid-cols-4 grid-rows-2 gap-1.5 p-4 sm:gap-2 sm:p-6">
      {DIRS.map((d, r) => (
        <div key={d} className="slide-cell relative flex items-center justify-center rounded-[14px]">
          <SheetPlayer sheet={robot} frames={row(r)} playing={playing} ms={110} className="h-full max-h-full w-auto" label={r === 0 ? 'A robot walking, recorded from eight directions' : undefined} />
          <span className="absolute left-2 top-1.5 text-[0.7rem] font-semibold">{d}</span>
        </div>
      ))}
    </div>
  )
}

function CutterVisual({ playing }: V) {
  const i = useFrame(8, playing, 110)
  return (
    <div className="grid h-full grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] items-center gap-4 p-5 sm:gap-8 sm:p-8">
      <div className="relative mx-auto aspect-square w-full max-w-[19rem]">
        <img src={robot.src} alt="A sprite sheet of 64 frames" className="absolute inset-0 h-full w-full" loading="lazy" />
        <div className="slide-grid absolute inset-0" aria-hidden="true" />
        <div className="slide-pick absolute left-0 top-0 h-[12.5%]" style={{ width: `${12.5}%`, transform: `translateX(${i * 100}%)` }} aria-hidden="true" />
      </div>
      <div className="flex flex-col items-center gap-3">
        <div className="slide-cell w-full max-w-[11rem] rounded-[20px] p-2">
          <SheetPlayer sheet={robot} frames={row(0)} playing={playing} ms={110} className="w-full" label="The first row played as an animation" />
        </div>
        <span className="text-sm font-semibold tabular-nums">Frame {i + 1} of 8</span>
      </div>
    </div>
  )
}

function IconsVisual(_: V) {
  const icons: [string, number, string][] = [
    ['512', 132, 'rounded-[30%]'],
    ['192', 100, 'rounded-full'],
    ['180', 84, 'rounded-[22%]'],
    ['96', 64, 'rounded-[30%]'],
    ['48', 44, 'rounded-full'],
  ]
  return (
    <div className="flex h-full flex-wrap items-end justify-center gap-4 p-6 sm:gap-6 sm:p-8" role="img" aria-label="One picture turned into app icons of several sizes and shapes">
      {icons.map(([label, size, shape]) => (
        <div key={label} className="flex flex-col items-center gap-2" style={{ ['--icon' as string]: `${size}px` }}>
          <OldmanStill className={`slide-icon ${shape}`} bg={ORIGINAL_BG} />
          <span className="text-xs font-semibold tabular-nums">{label} px</span>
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
    <div className="grid h-full grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-5 p-5 sm:gap-8 sm:p-8">
      <OldmanStill className="aspect-[395/260] w-full rounded-[18px]" bg={ORIGINAL_BG} />
      <div className="grid gap-4">
        {[
          ['PNG', '193 KB', 100],
          ['WebP', '17 KB', 9],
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
        <p className="text-[2.5rem] font-medium leading-none tracking-tight sm:text-[3.25rem]">91% smaller</p>
      </div>
    </div>
  )
}

export const SLIDES: { slug: string; Visual: (p: V) => React.ReactNode; checker?: boolean }[] = [
  { slug: 'sprite-sheet-maker', Visual: SpriteMakerVisual, checker: true },
  { slug: 'model-to-sprite-sheet', Visual: ModelVisual },
  { slug: 'sprite-sheet-cutter', Visual: CutterVisual },
  { slug: 'app-icon-generator', Visual: IconsVisual },
  { slug: 'colour-palette-extractor', Visual: PaletteVisual, checker: true },
  { slug: 'image-compressor', Visual: CompressVisual },
]
