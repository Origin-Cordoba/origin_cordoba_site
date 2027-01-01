import { useEffect } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowRight, Lock, Plus } from 'lucide-react'
import { categoryOf, relatedTools, toolBySlug } from '../data/tools'
import { markUsed } from '../lib/prefs'
import { toolTitle } from '../seo'
import Breadcrumbs from '../components/Breadcrumbs'
import FavouriteButton from '../components/FavouriteButton'
import Shape from '../components/Shape'
import ToolList from '../components/ToolRow'
import ToolWidget from '../tools'
import EmbedCode from '../components/EmbedCode'
import NotFound from './NotFound'

/** One page per tool: the tool itself first, then how to use it, questions and related tools. */
export default function ToolPage() {
  const { slug } = useParams()
  const tool = toolBySlug(slug)

  useEffect(() => {
    if (tool) markUsed(tool.slug)
  }, [tool])

  if (!tool) {
    return <NotFound title="Tool not found" message="There is no tool at that address. It may have a new name." back={{ to: '/tools', label: 'Open the tools library' }} />
  }

  const cat = categoryOf(tool)
  const Icon = tool.icon
  const wide = tool.widget.kind === 'sprite-sheet-maker' || tool.widget.kind === 'model-to-sprite'

  const chips = (
    <>
      {tool.badge && <span className={`chip tone accent-${cat.accent}`}>{tool.badge === 'AI' ? 'AI cut-out' : tool.badge}</span>}
      <span className="chip">Free, no sign-up</span>
      <span className="chip">
        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
        Nothing you add is uploaded
      </span>
      <FavouriteButton slug={tool.slug} name={tool.name} withLabel className="ml-1" />
      {wide && <a href="#how-to" className="btn btn-ghost btn-sm">How it works</a>}
      <span className="hint ml-1">
        Updated <time dateTime={tool.updated ?? tool.added}>{new Date((tool.updated ?? tool.added) + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}</time>
      </span>
    </>
  )

  return (
    <>
      <section className="page pb-3 pt-3 sm:pb-8 sm:pt-14">
        <Breadcrumbs items={[['Home', '/'], ['Tools', '/tools'], [cat.name, `/tools/category/${cat.slug}`], [tool.name, `/tools/${tool.slug}`]]} />
        <div className={`mt-3 flex flex-col gap-6 sm:mt-6 sm:flex-row sm:items-center sm:gap-8 accent-${cat.accent}`}>
          <span className="relative hidden h-28 w-28 flex-none items-center justify-center text-[var(--accent-on)] sm:flex">
            <Shape kind="burst" fill="var(--accent-dim)" spin className="absolute inset-0 h-full w-full" />
            <Icon className="relative h-11 w-11" strokeWidth={1.8} aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="title">{toolTitle(tool)}</h1>
            {/* on phones the intro is cut to two lines, so the tool starts on the first screen */}
            <p className="lead measure mt-2 line-clamp-2 sm:mt-4 sm:line-clamp-none">{tool.description}</p>
          </div>
        </div>
        <div className="mt-6 hidden flex-wrap items-center gap-2 sm:flex">{chips}</div>
      </section>

      <section aria-label={tool.name} className={wide ? `mx-auto w-full ${tool.widget.kind === 'model-to-sprite' ? 'max-w-[92rem]' : 'max-w-[100rem]'} px-2 pb-3 sm:px-4 sm:pb-4` : 'page pb-6 sm:pb-8'}>
        <ToolWidget tool={tool} />
      </section>

      <div className="page flex flex-wrap items-center gap-2 pb-4 sm:hidden">{chips}</div>

      <div className="page">
        <section id="how-to" aria-labelledby="how-heading" className="grid gap-6 pt-10 sm:gap-8 sm:pt-24 lg:grid-cols-[5fr_7fr] lg:gap-14">
          <div>
            <h2 id="how-heading" className="heading">How to use the {toolTitle(tool)}</h2>
          </div>
          <ol className="steps">
            {tool.steps.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
        </section>

        {tool.features && (
          <section aria-labelledby="features-heading" className="pt-12 sm:pt-24">
            <h2 id="features-heading" className="heading">What you get</h2>
            <dl className="mt-6 grid gap-3 sm:mt-8 sm:grid-cols-2 lg:grid-cols-3">
              {tool.features.map(([name, text]) => (
                <div key={name} className="cat-tile min-h-0">
                  <dt className="text-lg font-medium tracking-tight sm:text-xl">{name}</dt>
                  <dd className="body mt-2">{text}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        {tool.guide && (
          <section aria-labelledby="guide-heading" className="grid gap-6 pt-12 sm:gap-8 sm:pt-24 lg:grid-cols-[5fr_7fr] lg:gap-14">
            <div>
              <h2 id="guide-heading" className="heading">{tool.guide.title}</h2>
            </div>
            <div className="guide measure">
              <p className="lead">{tool.guide.intro}</p>
              {tool.guide.sections.map((g) => (
                <div key={g.h}>
                  <h3>{g.h}</h3>
                  {g.p.map((t, i) => (
                    <p key={i}>{t}</p>
                  ))}
                  {g.list && (
                    <ul>
                      {g.list.map((t, i) => {
                        // "Godot 4: put the sheet..." shows its label in bold
                        const cut = t.indexOf(': ')
                        return (
                          <li key={i}>
                            {cut > 0 && cut < 40 ? <><strong className="font-semibold text-bone">{t.slice(0, cut)}</strong>{t.slice(cut)}</> : t}
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        <section aria-labelledby="faq-heading" className="grid gap-6 pt-12 sm:gap-8 sm:pt-24 lg:grid-cols-[5fr_7fr] lg:gap-14">
          <h2 id="faq-heading" className="heading">Questions</h2>
          <div>
            {tool.faqs.map((f, i) => (
              <details key={f.q} className="faq" open={i === 0}>
                <summary>
                  {f.q}
                  <span className="faq-icon" aria-hidden="true"><Plus className="h-[18px] w-[18px]" /></span>
                </summary>
                <p>{f.a}</p>
              </details>
            ))}
            <EmbedCode tool={tool} />
          </div>
        </section>

        <section aria-labelledby="related-heading" className="grid gap-6 pt-12 sm:gap-8 sm:pt-24 lg:grid-cols-[5fr_7fr] lg:items-start lg:gap-14">
          <div>
            <h2 id="related-heading" className="heading">Related tools</h2>
            <p className="body mt-4 text-[1.05rem]">On a computer, hover over one for a quick look.</p>
            <Link to={`/tools/category/${cat.slug}`} className="btn btn-outline btn-sm mt-6">
              More in {cat.name}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
          <ToolList tools={relatedTools(tool)} accent={cat.accent} />
        </section>
      </div>
    </>
  )
}
