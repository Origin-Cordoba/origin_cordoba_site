import type { ReactNode } from 'react'
import Breadcrumbs from './Breadcrumbs'

type Props = {
  title: ReactNode
  lead?: ReactNode
  crumbs?: [string, string][]
  /** Shown to the right of the title on wide screens (actions, counts). */
  aside?: ReactNode
  children?: ReactNode
}

/** The top of an inner page: breadcrumbs, a big title, a short lead and actions. */
export default function PageHeader({ title, lead, crumbs, aside, children }: Props) {
  return (
    <section>
      <div className="page pb-6 pt-10 sm:pt-16">
        {crumbs && <Breadcrumbs items={crumbs} />}
        <div className={`flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between ${crumbs ? 'mt-6' : ''}`}>
          <div className="min-w-0">
            <h1 className="title max-w-[16ch]">{title}</h1>
            {lead && <div className="lead measure mt-5">{lead}</div>}
          </div>
          {aside && <div className="flex-none">{aside}</div>}
        </div>
        {children}
      </div>
    </section>
  )
}
