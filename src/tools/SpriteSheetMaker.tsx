const APP_URL = '/ssm-app/app.html'

/** The Sprite Sheet Maker runs as its own page (public/ssm-app), shown here in a frame.
    It follows the site's theme and loads its Python engine on first use. */
export default function SpriteSheetMaker() {
  return (
    <div>
      {/* the tool draws its own panels, so the frame itself is invisible */}
      <iframe
        src={APP_URL}
        title="Sprite Sheet Maker"
        data-follow-theme
        allow="clipboard-write"
        className="block h-[calc(100dvh-var(--nav-h)-var(--bottom-h)-1rem)] min-h-[500px] w-full border-0 bg-transparent md:h-[calc(100dvh-var(--nav-h)-2rem)] md:min-h-[560px]"
      />
      <p className="mt-2 px-1 text-right text-sm">
        <a href={APP_URL} target="_blank" rel="noreferrer" className="link">Open in a new tab</a>
      </p>
    </div>
  )
}
