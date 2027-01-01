import PageHeader from '../components/PageHeader'
import PackCard from '../components/PackCard'
import { packs } from '../data/packs'
import { SITE_NAME } from '../site'

/** Every asset pack. Each card opens the pack's own page. */
export default function Packs() {
  return (
    <>
      <PageHeader
        crumbs={[['Home', '/'], ['Asset packs', '/packs']]}
        title="Asset packs for your game."
        lead={`Ready-made game assets from the people behind ${SITE_NAME}: models, effects, sound and scripts that work the moment you drop them in. Packs are sold on the Unity Asset Store.`}
      />
      <section className="page pt-6" aria-label="Asset packs">
        <ul className="grid gap-6">
          {packs.map((p) => (
            <li key={p.slug}>
              <PackCard pack={p} as="h2" />
            </li>
          ))}
        </ul>
        <p className="body mt-8 text-center">More packs are on the way.</p>
        <section aria-labelledby="packs-every" className="mt-16 grid gap-6 lg:grid-cols-[5fr_7fr] lg:gap-14">
          <h2 id="packs-every" className="heading">In every pack</h2>
          <ol className="steps">
            <li><span><strong>Ready to play.</strong> Prefabs are set up with their scripts, effects and sound, so they work the moment you drop them into a scene and press Play.</span></li>
            <li><span><strong>Full source.</strong> Every C# script is included, so you can change how things move, shoot or sound.</span></li>
            <li><span><strong>Made for current Unity.</strong> Built for Unity 6 and the Universal Render Pipeline, with the render pipeline listed on each pack.</span></li>
          </ol>
        </section>
      </section>
    </>
  )
}
