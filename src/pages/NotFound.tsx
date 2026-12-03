import { Link } from 'react-router-dom'
import fisher from '../assets/demo/fisher-strip.webp'
import Shape from '../components/Shape'
import ToolSearch from '../components/ToolSearch'

/** Shown for any address the site doesn't have, and for unknown games and tools. */
export default function NotFound({
  title = 'This page wandered off',
  message = 'The link may be old, or the page may have a new name. Search for what you need, or head back.',
  back = { to: '/', label: 'Go to the home page' },
}: {
  title?: string
  message?: string
  back?: { to: string; label: string }
}) {
  return (
    <section className="page flex min-h-[60vh] flex-col items-center py-12 text-center sm:py-16">
      <div className="relative flex h-64 w-64 flex-col items-center justify-center sm:h-72 sm:w-72">
        <Shape kind="clover" fill="var(--color-teal-dim)" spin className="absolute inset-0 h-full w-full" />
        <div
          aria-hidden="true"
          className="sprite-loop relative -ml-[16%] w-1/2"
          style={{ backgroundImage: `url(${fisher})`, backgroundSize: '1600% 100%', aspectRatio: '330 / 462', ['--loop-time' as string]: '1.12s' }}
        />
        <span aria-hidden="true" className="relative -ml-[8%] -mt-2.5 h-3 w-[34%] rounded-[50%] bg-[var(--shadow)]" />
      </div>
      <p className="chip mt-8">Error 404</p>
      <h1 className="title mt-4 max-w-[14ch]">{title}</h1>
      <p className="lead mt-4 max-w-[30rem]">{message}</p>
      <div className="mt-8 w-full max-w-[34rem] text-left">
        <ToolSearch />
      </div>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link to={back.to} className="btn btn-primary">{back.label}</Link>
        {back.to !== '/tools' && <Link to="/tools" className="btn btn-outline">Open the tools library</Link>}
      </div>
    </section>
  )
}
