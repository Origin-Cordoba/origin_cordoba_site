import { StrictMode } from 'react'
import { renderToString } from 'react-dom/server'
import { StaticRouter } from 'react-router'
import App from './App'
import { allPaths, embedPaths, headTags, lastModified, metaFor } from './seo'
import { llmsTxt } from './llms'

/** Render one address to HTML, for the build-time prerender (scripts/prerender.mjs). */
export function render(url: string) {
  return renderToString(
    <StrictMode>
      <StaticRouter location={url}>
        <App />
      </StaticRouter>
    </StrictMode>,
  )
}

export { allPaths, embedPaths, headTags, metaFor, lastModified, llmsTxt }
