import { useState } from 'react'
import { Check, Code2, Copy } from 'lucide-react'
import type { Tool } from '../data/tools'
import { SITE_NAME } from '../site'

/** "Embed this tool": code a blog, course page or wiki can paste to show the tool, with a
    credit link back to the tool's page. */
export default function EmbedCode({ tool }: { tool: Tool }) {
  const [copied, setCopied] = useState(false)
  const wide = tool.widget.kind === 'sprite-sheet-maker' || tool.widget.kind === 'model-to-sprite'
  const page = `https://www.origincordoba.com/tools/${tool.slug}`
  const code =
    `<iframe src="https://www.origincordoba.com/embed/${tool.slug}" title="${tool.name}" width="100%" height="${wide ? 820 : 720}" style="border:0;border-radius:16px" loading="lazy" allow="clipboard-write; fullscreen"></iframe>\n` +
    `<p><a href="${page}">${tool.name}</a>, free from ${SITE_NAME}</p>`
  return (
    <details className="faq mt-3">
      <summary>
        <span className="flex items-center gap-2"><Code2 className="h-[18px] w-[18px]" aria-hidden="true" />Embed this tool on your site</span>
      </summary>
      <div className="mx-5 mb-5 space-y-3">
        <p className="text-bone-dim">Paste this into a blog post, course page or wiki. The tool runs in your readers' browsers, free, with nothing uploaded.</p>
        <textarea readOnly value={code} rows={4} className="field w-full resize-none font-mono text-xs" onFocus={(e) => e.currentTarget.select()} aria-label="Embed code" />
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => navigator.clipboard?.writeText(code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500) })}
        >
          {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
          {copied ? 'Copied' : 'Copy embed code'}
        </button>
      </div>
    </details>
  )
}
