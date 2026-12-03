import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Copy, ExternalLink, Mail } from 'lucide-react'
import { EMAIL } from '../site'
import { useUi } from './ui-context'

/** An email link that works for everyone. A plain "mailto:" link only works when the
    computer has a mail app set up, so this opens a small menu instead: copy the address,
    write in Gmail, or use the mail app. */
export default function EmailButton({
  children,
  className = '',
  subject,
  email = EMAIL,
  align = 'left',
  up = false,
}: {
  children: ReactNode
  className?: string
  subject?: string
  email?: string
  align?: 'left' | 'right'
  /** Open above the button (inside cards that clip their content). */
  up?: boolean
}) {
  const [open, setOpen] = useState(false)
  const { notify } = useUi()
  const wrap = useRef<HTMLSpanElement>(null)
  const id = useId()

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  const q = subject ? `?subject=${encodeURIComponent(subject)}` : ''
  const gmail = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(email)}${subject ? `&su=${encodeURIComponent(subject)}` : ''}`

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(email)
      notify('Email address copied')
    } catch {
      notify(email)
    }
    setOpen(false)
  }

  const item = 'flex w-full items-center gap-3 whitespace-nowrap rounded-full px-4 py-2.5 text-left text-[0.95rem] font-medium text-bone hover:bg-ink-raised'

  return (
    <span ref={wrap} className="relative inline-flex">
      <button type="button" className={className} aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
        {children}
      </button>
      {open && (
        <span
          id={id}
          role="menu"
          className={`glass glass-strong fade-in absolute z-40 flex w-[19rem] flex-col rounded-[24px] p-1.5 ${up ? 'bottom-full mb-2' : 'top-full mt-2'} ${align === 'right' ? 'right-0' : 'left-0'}`}
        >
          <button type="button" role="menuitem" className={item} onClick={copy}>
            <Copy className="h-[18px] w-[18px] flex-none text-bone-dim" aria-hidden="true" />
            Copy {email}
          </button>
          <a role="menuitem" className={item} href={gmail} target="_blank" rel="noreferrer" onClick={() => setOpen(false)}>
            <ExternalLink className="h-[18px] w-[18px] flex-none text-bone-dim" aria-hidden="true" />
            Write in Gmail
          </a>
          <a role="menuitem" className={item} href={`mailto:${email}${q}`} onClick={() => setOpen(false)}>
            <Mail className="h-[18px] w-[18px] flex-none text-bone-dim" aria-hidden="true" />
            Open my mail app
          </a>
        </span>
      )}
    </span>
  )
}
