/* Copy the games list (and its screenshots) from the sister site, Origin Thulium, so the
   games shown here stay up to date. Run "npm run sync-games" after adding a game there.

   Expects both projects side by side, e.g. Desktop/origin-cordoba and Desktop/origin-thulium.
   Pass another folder if yours is elsewhere: npm run sync-games -- ../path/to/origin-thulium */
import fs from 'node:fs'
import path from 'node:path'

const from = path.resolve(process.argv[2] ?? '../origin-thulium')
if (!fs.existsSync(path.join(from, 'src/data/games.ts'))) {
  console.error(`Could not find Origin Thulium at ${from}. Pass its folder: npm run sync-games -- <folder>`)
  process.exit(1)
}
fs.copyFileSync(path.join(from, 'src/data/games.ts'), 'src/data/games.ts')
console.log('Copied src/data/games.ts')
fs.cpSync(path.join(from, 'src/assets/screenshots'), 'src/assets/screenshots', { recursive: true })
console.log('Copied src/assets/screenshots')
console.log('Done. Commit the changes so the tools site shows the new games.')
