import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, RefreshCw, Upload } from 'lucide-react'
import { imagesFrom } from '../lib/files'

/** Where people drop, pick or paste their images. */
export function DropZone({
  onFiles,
  multiple = true,
  accept = 'image/*',
  title,
  note,
  compact = false,
}: {
  onFiles: (files: File[]) => void
  multiple?: boolean
  accept?: string
  title?: string
  note?: ReactNode
  compact?: boolean
}) {
  const [over, setOver] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const id = useId()

  // paste an image from the clipboard anywhere on the page
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && /^(INPUT|TEXTAREA)$/.test(t.tagName)) return
      const files = imagesFrom(Array.from(e.clipboardData?.files ?? []))
      if (files.length) onFiles(multiple ? files : files.slice(0, 1))
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [onFiles, multiple])

  return (
    <div
      className={`dropzone flex flex-col items-center justify-center text-center ${compact ? 'gap-2 px-4 py-6' : 'gap-3 px-5 py-8 sm:px-6 sm:py-16'}`}
      data-over={over}
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        const files = imagesFrom(e.dataTransfer.files)
        if (files.length) onFiles(multiple ? files : files.slice(0, 1))
      }}
    >
      <span className={`flex items-center justify-center rounded-[50%] bg-rust-dim text-rust-on transition-[transform,border-radius] duration-500 ease-[var(--ease-shape)] ${over ? 'scale-110 rounded-[18px]' : ''} ${compact ? 'h-11 w-11' : 'h-12 w-12 sm:h-16 sm:w-16'}`}>
        <Upload className={compact ? 'h-5 w-5' : 'h-6 w-6'} aria-hidden="true" />
      </span>
      {!compact && <p className="text-lg font-semibold text-bone sm:text-xl">{title ?? (multiple ? 'Drop images here' : 'Drop an image here')}</p>}
      <div className="flex flex-wrap items-center justify-center gap-2 text-sm text-bone-dim">
        <button type="button" className="btn btn-primary btn-sm" onClick={() => input.current?.click()}>
          {multiple ? 'Choose images' : 'Choose an image'}
        </button>
        <span>or drag them here, or paste</span>
      </div>
      {note && <p className="hint max-w-md">{note}</p>}
      <label htmlFor={id} className="sr-only">{multiple ? 'Choose images' : 'Choose an image'}</label>
      <input
        id={id}
        ref={input}
        type="file"
        accept={accept}
        multiple={multiple}
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          const files = imagesFrom(e.target.files)
          if (files.length) onFiles(files)
          e.target.value = ''
        }}
      />
    </div>
  )
}

/** Labelled option group of buttons, like a segmented control. */
export function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: { value: T; label: string; disabled?: boolean }[]
  onChange: (v: T) => void
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex flex-wrap overflow-hidden rounded-full border border-outline">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
          className={`flex items-center gap-1.5 border-outline px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-40 [&:not(:first-child)]:border-l ${
            value === o.value ? 'bg-teal-dim text-teal-on' : 'text-bone hover:bg-[var(--hover)]'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Error message area that screen readers announce.  It is red with an icon, and it
    scrolls itself into view when it appears, so a problem is never missed below the fold. */
export function ErrorNote({ children }: { children: ReactNode }) {
  const box = useRef<HTMLParagraphElement>(null)
  const shown = !!children
  useEffect(() => {
    if (shown) box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [shown, children])
  if (!children) return null
  return (
    <p ref={box} role="alert" className="error-note">
      <AlertTriangle className="h-[18px] w-[18px]" aria-hidden="true" />
      <span>{children}</span>
    </p>
  )
}

/** A spinner for work in progress. */
export function Spinner({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg className={`animate-spin ${className}`} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  )
}

/** "Open another" button that reuses the file picker. */
export function OpenAnother({ onFiles, label }: { onFiles: (f: File[]) => void; label: string }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <button type="button" className="btn btn-secondary" onClick={() => input.current?.click()}>
        <RefreshCw className="h-4 w-4" aria-hidden="true" />
        Open another
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="sr-only"
        tabIndex={-1}
        aria-label={label}
        onChange={(e) => {
          const files = imagesFrom(e.target.files)
          if (files.length) onFiles(files)
          e.target.value = ''
        }}
      />
    </>
  )
}
