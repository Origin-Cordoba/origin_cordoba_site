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
      </section>
    </>
  )
}
