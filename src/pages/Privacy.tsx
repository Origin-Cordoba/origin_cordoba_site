import { Link } from 'react-router-dom'
import PageHeader from '../components/PageHeader'
import EmailButton from '../components/EmailButton'
import { EMAIL, SITE_NAME } from '../site'

/** Kept short and plain on purpose. Update the date below whenever this changes. */
const UPDATED = '4 December 2026'

const sections: { title: string; body: string[] }[] = [
  {
    title: 'Your files',
    body: [
      `The tools on ${SITE_NAME} run inside your web browser. Images, 3D models, colours and any other files you open in a tool are processed on your own device. They are not uploaded to us or to anyone else, and we never see them.`,
    ],
  },
  {
    title: 'What your browser remembers',
    body: [
      'To make the site easier to use, your browser stores a few small settings on your device: light or dark mode, the tools you mark as favourites and the tools you used recently. They stay in your browser, are not sent to us, and you can clear them at any time by clearing this site\'s data in your browser.',
    ],
  },
  {
    title: 'Hosting',
    body: [
      'The site is hosted by Vercel. Like any web host, Vercel receives the technical information every browser sends when it loads a page, such as your IP address and browser type, to deliver the site and keep it secure. We do not use this information to identify you.',
      'Some tools download the code or models they need from public libraries the first time you use them: Google Fonts, jsDelivr (Python and AI runtimes for the Sprite Sheet Maker), Hugging Face (its background removal models) and Google (a decoder for compressed 3D models). Those services receive the same basic browser information when your browser downloads from them. Your own files are never sent.',
    ],
  },
  {
    title: 'Visitor counts',
    body: [
      'To see which tools people use, the site counts visits with Vercel Web Analytics. For each page view it records the page address, the site you came from, your country and region, and your browser, operating system and type of device. It uses no cookies. Visits are told apart by a code made from your request that is thrown away after 24 hours, so the counts cannot be tied to you or followed across other websites.',
    ],
  },
  {
    title: 'Advertising',
    body: [
      'The site does not show ads or use tracking cookies at the moment. If that changes, this page will be updated first, and you will be asked for consent where the law requires it.',
    ],
  },
  {
    title: 'Children',
    body: ['The site does not knowingly collect personal information from anyone, including children under 13.'],
  },
]

export default function Privacy() {
  return (
    <>
      <PageHeader crumbs={[['Home', '/'], ['Privacy', '/privacy']]} title="Privacy" lead={`How ${SITE_NAME} handles your files and data. Last updated ${UPDATED}.`} />
      <section className="page pt-6">
        <div className="measure space-y-10">
          {sections.map((s) => (
            <div key={s.title}>
              <h2 className="text-xl font-semibold">{s.title}</h2>
              {s.body.map((b, i) => (
                <p key={i} className="body mt-3">{b}</p>
              ))}
            </div>
          ))}
          <div>
            <h2 className="text-xl font-semibold">Contact</h2>
            <p className="body mt-3">
              Questions about this page? Write to <EmailButton className="link">{EMAIL}</EmailButton>. You can also read{' '}
              <Link to="/about" className="link">about {SITE_NAME}</Link>.
            </p>
          </div>
        </div>
      </section>
    </>
  )
}
