import type React from 'react'
import { useParams } from 'react-router-dom'
import { ExternalLink } from 'lucide-react'
import { toolBySlug } from '../data/tools'
import ToolWidget from '../tools'
import { SITE_NAME } from '../site'

/** A tool on its own, for showing inside another site (the itch.io pages, or anyone who
    wants to embed one): no site menus, just the tool and a link back. */
export default function EmbedPage() {
  const { slug = '' } = useParams()
  const tool = toolBySlug(slug)
  if (!tool) return <p className="p-6 text-bone-dim">That tool does not exist.</p>
  const wide = tool.widget.kind === 'sprite-sheet-maker' || tool.widget.kind === 'model-to-sprite'
  return (
    // no site header or phone bar here, so tools sized to fit under them get that room back
    <div className="flex min-h-screen flex-col gap-2 p-2 sm:p-3" style={{ '--nav-h': '2.75rem', '--bottom-h': '0px' } as React.CSSProperties}>
      <header className="flex items-center justify-between gap-3 px-1">
        <h1 className="truncate text-base font-semibold text-bone">{tool.name}</h1>
        <a
          href={`https://www.origincordoba.com/tools/${tool.slug}`}
          target="_blank"
          rel="noopener"
          className="flex flex-none items-center gap-1.5 text-sm text-bone-dim hover:text-bone"
        >
          Free on {SITE_NAME}
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </header>
      <div className={wide ? 'flex-1' : 'mx-auto w-full max-w-5xl flex-1'}>
        <ToolWidget tool={tool} />
      </div>
    </div>
  )
}
