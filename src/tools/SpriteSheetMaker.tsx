const APP_URL = '/ssm-app/app.html'

/** The Sprite Sheet Maker runs as its own page (public/ssm-app), shown here in a frame.
    It follows the site's theme and loads its Python engine on first use. */
export default function SpriteSheetMaker() {
  return (
    <div>
      <div className="card overflow-hidden">
        <iframe
          src={APP_URL}
          title="Sprite Sheet Maker"
          data-follow-theme
          allow="clipboard-write"
          className="block h-[calc(100dvh-var(--nav-h)-2rem)] min-h-[560px] w-full border-0 bg-ink"
        />
      </div>
      <p className="mt-2 px-1 text-right text-sm">
        <a href={APP_URL} target="_blank" rel="noreferrer" className="link">Open in a new tab</a>
      </p>
    </div>
  )
}
