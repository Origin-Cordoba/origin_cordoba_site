/* Tells Bing (and the other IndexNow search engines) about every page on the live site, so
   new and changed pages are crawled within hours instead of days. Run it after a deploy
   that adds or changes pages:  npm run indexnow

   The key below must match the file public/9b1ee9ab4e9fb8522906b9dcdae4ccfb.txt, which proves the site is ours.
   Never rename or delete that file. */
const KEY = '9b1ee9ab4e9fb8522906b9dcdae4ccfb'
const HOST = 'www.origincordoba.com'

const sitemap = await (await fetch(`https://${HOST}/sitemap.xml`)).text()
const urlList = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
if (!urlList.length) throw new Error('No pages found in the live sitemap.')

const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: HOST, key: KEY, keyLocation: `https://${HOST}/${KEY}.txt`, urlList }),
})
// 200 and 202 both mean the list was accepted
console.log(res.ok ? `Sent ${urlList.length} pages to IndexNow (${res.status}).` : `IndexNow said ${res.status}: ${await res.text()}`)
