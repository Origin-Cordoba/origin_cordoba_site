/* Plays frames out of a grid sprite sheet with CSS background positions. Used by the
   slideshow, so every preview is real output from the tools. */
import { useEffect, useState } from 'react'

export type Sheet = { src: string; cols: number; rows: number; fw: number; fh: number }

export const framePos = (sheet: Sheet, i: number) => {
  const c = i % sheet.cols
  const r = Math.floor(i / sheet.cols)
  return `${sheet.cols > 1 ? (c / (sheet.cols - 1)) * 100 : 0}% ${sheet.rows > 1 ? (r / (sheet.rows - 1)) * 100 : 0}%`
}

/** The frame number to show, advancing while `playing`. */
export function useFrame(count: number, playing: boolean, ms: number | number[] = 100) {
  const [i, setI] = useState(0)
  useEffect(() => {
    if (!playing) return
    const d = Array.isArray(ms) ? ms[i % ms.length] : ms
    const t = window.setTimeout(() => setI((n) => (n + 1) % count), d)
    return () => window.clearTimeout(t)
  }, [i, playing, count, ms])
  return i
}

/** One cell of a sheet, sized by its parent. `frames` are sheet indices to play in order. */
export default function SheetPlayer({
  sheet,
  frames,
  playing,
  ms = 100,
  label,
  className = '',
}: {
  sheet: Sheet
  frames: number[]
  playing: boolean
  ms?: number | number[]
  label?: string
  className?: string
}) {
  const i = useFrame(frames.length, playing, ms)
  return (
    <div
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={className}
      style={{
        aspectRatio: `${sheet.fw} / ${sheet.fh}`,
        backgroundImage: `url(${sheet.src})`,
        backgroundSize: `${sheet.cols * 100}% ${sheet.rows * 100}%`,
        backgroundPosition: framePos(sheet, frames[i]),
        backgroundRepeat: 'no-repeat',
      }}
    />
  )
}
