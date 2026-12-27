import { Link } from 'react-router-dom'
import { ArrowRight, ArrowUpRight, Gamepad2, Lock, MessageSquare, Wrench } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import EmailButton from '../components/EmailButton'
import { tools } from '../data/tools'
import { EMAIL, SISTER, SITE_NAME } from '../site'

const points = [
  {
    icon: Lock,
    title: 'Your files stay with you',
    text: 'Every tool runs inside your browser. Images, models and colours are processed on your own device and never uploaded to us.',
  },
  {
    icon: Wrench,
    title: 'Free, with no sign-up',
    text: `All ${tools.length} tools are free to use, with no account, no watermark and no limit on how many files you put through them.`,
  },
  {
    icon: MessageSquare,
    title: 'Made to be asked for',
    text: 'New tools come from what people need. If a tool is missing, or one does not work the way you expect, tell us.',
  },
]

export default function About() {
  return (
    <>
      <PageHeader
        crumbs={[['Home', '/'], ['About', '/about']]}
        title="Small tools that do one job well."
        lead={`${SITE_NAME} is a growing library of free tools for game makers and artists: sprite sheets, image conversion, app icons, colour and 3D. Each one runs in your browser and is built to get you from a file you have to the file you need in as few steps as possible.`}
      />

      <section className="page pt-10 sm:pt-16" aria-label="How the tools work">
        <ul className="grid gap-4 md:grid-cols-3">
          {points.map((p) => {
            const Icon = p.icon
            return (
              <li key={p.title} className="card rounded-[32px] p-7 sm:p-8">
                <span className="icon-tile h-12 w-12 rounded-[16px] accent-rust"><Icon className="h-5 w-5" aria-hidden="true" /></span>
                <h2 className="mt-5 text-xl font-semibold">{p.title}</h2>
                <p className="body mt-2">{p.text}</p>
              </li>
            )
          })}
        </ul>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link to="/tools" className="btn btn-primary">
            Open the tools library
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <EmailButton subject="Tool idea" className="btn btn-outline">Suggest a tool</EmailButton>
        </div>
      </section>

      <section className="page pt-16 sm:pt-24" aria-labelledby="sister-heading">
        <a href={SISTER.url} target="_blank" rel="noopener" className="tone hover-card group flex flex-col gap-8 rounded-[40px] p-8 sm:flex-row sm:items-center sm:p-12 accent-teal">
          <span className="flex h-16 w-16 flex-none items-center justify-center rounded-[50%] bg-ink text-bone transition-[border-radius,transform] duration-500 ease-[var(--ease-shape)] group-hover:rotate-[-10deg] group-hover:rounded-[20px]">
            <Gamepad2 className="h-7 w-7" aria-hidden="true" />
          </span>
          <span className="flex-1">
            <span id="sister-heading" className="block text-[1.75rem] font-semibold leading-tight tracking-tight">Our sister site, {SISTER.name}</span>
            <span className="mt-2 block max-w-xl text-[1.05rem] leading-relaxed opacity-90">
              The same people also make small mobile games. {SISTER.name} has the games, how each one was made, and the studio behind them.
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold">
            Visit {SISTER.name}
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </span>
        </a>
        <p className="body mt-8">
          Questions or problems with a tool? Write to <EmailButton className="link">{EMAIL}</EmailButton>.
        </p>
      </section>
    </>
  )
}
