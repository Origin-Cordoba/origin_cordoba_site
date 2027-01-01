import { useEffect, useRef } from 'react'
import { Routes, Route, useLocation } from 'react-router-dom'
import { Analytics } from '@vercel/analytics/react'
import Nav from './components/Nav'
import BottomNav from './components/BottomNav'
import Footer from './components/Footer'
import CommandPalette from './components/CommandPalette'
import RouteEffects from './components/RouteEffects'
import { UiProvider } from './components/ui'
import Home from './pages/Home'
import About from './pages/About'
import Privacy from './pages/Privacy'
import ToolLibrary from './pages/ToolLibrary'
import ToolPage from './pages/ToolPage'
import Packs from './pages/Packs'
import PackPage from './pages/PackPage'
import NotFound from './pages/NotFound'
import EmbedPage from './pages/EmbedPage'

export default function App() {
  const { pathname } = useLocation()
  // fade new pages in after a click, but never on the first load (content shows at once)
  const navigated = useRef(false)
  const firstPath = useRef(pathname)
  useEffect(() => {
    if (pathname !== firstPath.current) navigated.current = true
  }, [pathname])

  // a tool shown inside another site: the tool alone, no menus
  if (pathname.startsWith('/embed/')) {
    return (
      <UiProvider>
        <main id="main" className="min-h-screen bg-ink font-body">
          <Routes>
            <Route path="/embed/:slug" element={<EmbedPage />} />
          </Routes>
        </main>
        <Analytics />
      </UiProvider>
    )
  }

  return (
    <UiProvider>
      <div className="relative isolate flex min-h-screen flex-col overflow-x-clip bg-ink pb-24 font-body md:pb-0">
        <a
          href="#main"
          className="sr-only z-[60] rounded-full bg-rust px-5 py-2.5 text-bone-fixed focus:not-sr-only focus:fixed focus:left-4 focus:top-3"
        >
          Skip to content
        </a>
        <RouteEffects />
        <Nav />
        <main id="main" key={pathname} className={`flex-1 ${navigated.current || pathname !== firstPath.current ? 'page-enter' : ''}`}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/tools" element={<ToolLibrary />} />
            <Route path="/tools/category/:slug" element={<ToolLibrary />} />
            <Route path="/tools/:slug" element={<ToolPage />} />
            <Route path="/packs" element={<Packs />} />
            <Route path="/packs/:slug" element={<PackPage />} />
            <Route path="/about" element={<About />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </main>
        <Footer />
        <BottomNav />
        <CommandPalette />
        {/* visit counts (no cookies, see the Privacy page); only sends from the live site */}
        <Analytics />
      </div>
    </UiProvider>
  )
}
