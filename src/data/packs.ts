/* Asset packs made by the same people, sold on asset stores. The pages here show them off;
   "Get the pack" always sends people to the store, where they buy and download it.
   To add a pack: add an entry below and its pictures in src/assets/packs/<slug>/. */
import lineup from '../assets/packs/fantasy-tanks/lineup.webp'
import lineupSmall from '../assets/packs/fantasy-tanks/lineup-768.webp'
import lineupAngle from '../assets/packs/fantasy-tanks/lineup-angle.webp'
import arena from '../assets/packs/fantasy-tanks/arena.webp'
import gameplay from '../assets/packs/fantasy-tanks/gameplay.webp'
import knightMg from '../assets/packs/fantasy-tanks/knight-machinegun.webp'
import knightHero from '../assets/packs/fantasy-tanks/knight-hero.webp'
import knightSpecial from '../assets/packs/fantasy-tanks/knight-special.webp'
import infernoHero from '../assets/packs/fantasy-tanks/inferno-hero.webp'
import infernoSpecial from '../assets/packs/fantasy-tanks/inferno-special.webp'
import frostHero from '../assets/packs/fantasy-tanks/frost-hero.webp'
import frostSpecial from '../assets/packs/fantasy-tanks/frost-special.webp'
import arcaneHero from '../assets/packs/fantasy-tanks/arcane-hero.webp'
import arcaneSpecial from '../assets/packs/fantasy-tanks/arcane-special.webp'
import cursedHero from '../assets/packs/fantasy-tanks/cursed-hero.webp'
import cursedSpecial from '../assets/packs/fantasy-tanks/cursed-special.webp'

export type PackVariant = {
  name: string
  /** The variant's colour, used for its little dot and the glow behind its picture. */
  colour: string
  special: string
  blurb: string
  still: string
  firing: string
}

export type Pack = {
  slug: string
  name: string
  tagline: string
  /** One or two sentences, for cards and the page's meta description. */
  description: string
  /** Where "Get the pack" goes. */
  store: { name: string; url: string }
  /** The store price in US dollars, once the pack is on sale (0 if free). Until it is set,
      search engines are not told this is a product for sale. */
  price?: number
  engine: string
  cover: string
  coverSmall: string
  /** Short facts shown as chips under the title. */
  facts: string[]
  /** Numbers shown big, like "5 tanks". */
  stats: [string, string][]
  variants: PackVariant[]
  features: [string, string][]
  gallery: { src: string; alt: string }[]
  specs: [string, string][]
  steps: string[]
  faqs: { q: string; a: string }[]
}

/** The Unity Asset Store page for Fantasy Tanks. Paste the real listing link here once it is live. */
const FANTASY_TANKS_STORE = 'https://assetstore.unity.com/?q=Fantasy%20Tanks'

export const packs: Pack[] = [
  {
    slug: 'fantasy-tanks',
    name: 'Fantasy Tanks',
    tagline: 'Five low-poly tanks, each with its own magic.',
    description:
      'A low-poly fantasy tank pack for Unity: five tanks with a machine gun and a special weapon each, effects, sound and drop-in prefabs that drive and shoot the moment you press Play.',
    store: { name: 'Unity Asset Store', url: FANTASY_TANKS_STORE },
    engine: 'Unity 6, URP',
    cover: lineup,
    coverSmall: lineupSmall,
    facts: ['Unity 6', 'Universal Render Pipeline', 'Drop-in prefabs', 'Full C# source'],
    stats: [
      ['5', 'tanks'],
      ['10', 'weapons'],
      ['20', 'sounds'],
      ['1', 'test arena'],
    ],
    variants: [
      {
        name: 'Knight',
        colour: '#e9c46a',
        special: 'Heavy cannon',
        blurb: 'The original. Fires a heavy iron cannon ball that trails smoke and knocks out everything around where it lands.',
        still: knightHero,
        firing: knightSpecial,
      },
      {
        name: 'Inferno',
        colour: '#f07a2b',
        special: 'Flamethrower',
        blurb: 'A long jet of fire that keeps its shape while the tank drives and turns, and burns whatever is in front of it.',
        still: infernoHero,
        firing: infernoSpecial,
      },
      {
        name: 'Frost',
        colour: '#6cc7f0',
        special: 'Ice ball',
        blurb: 'Lobs a spinning ball of ice that shatters on impact and slows down everything it hits.',
        still: frostHero,
        firing: frostSpecial,
      },
      {
        name: 'Arcane',
        colour: '#a46cf0',
        special: 'Arcane laser',
        blurb: 'A humming beam that charges up, then runs right across the screen and damages the first thing in its way.',
        still: arcaneHero,
        firing: arcaneSpecial,
      },
      {
        name: 'Cursed',
        colour: '#6fd34a',
        special: 'Soul skull',
        blurb: 'Fires a ghostly skull that hunts down the nearest target and leaves a curse that keeps hurting it.',
        still: cursedHero,
        firing: cursedSpecial,
      },
    ],
    features: [
      ['Five tank models', 'Knight, Inferno, Frost, Arcane and Cursed, each its own FBX in a Models folder, plus the ice ball and soul skull projectiles.'],
      ['Ready-to-drop prefabs', 'Drag a tank into any scene and press Play. It drives with W A S D, aims at the mouse and fires with the mouse buttons.'],
      ['Two weapons each', 'A machine gun on every tank, and a special: cannon, flamethrower, ice ball, laser or homing soul skull.'],
      ['Effects built in', 'Muzzle flashes, impacts, smoke trails, frost slow, curse, track dust and a teleport effect. No setup needed.'],
      ['Sound for everything', 'Twenty sounds: every weapon, every impact, and an engine that starts up, idles and revs as the tank speeds up.'],
      ['A test arena', 'A walled arena with moving barrel targets and a tank picker, so you can try all five before you build anything.'],
    ],
    gallery: [
      { src: lineupAngle, alt: 'The five tanks side by side in the grass' },
      { src: gameplay, alt: 'The test arena with the tank picker and controls on screen' },
      { src: knightMg, alt: 'The Knight tank firing its machine gun at barrels' },
      { src: arena, alt: 'The walled test arena seen from above, with barrel targets and the tanks' },
    ],
    specs: [
      ['Unity version', 'Unity 6 (6000.3 or newer)'],
      ['Render pipeline', 'Universal Render Pipeline (URP)'],
      ['Input', 'Input System package (mouse and keyboard set up)'],
      ['Models', '7 FBX files: 5 tanks and 2 projectiles'],
      ['Prefabs', '5 tanks, every script and sound already attached'],
      ['Sound', '20 OGG files'],
      ['Scripts', 'C#, full source included'],
      ['Demo', 'Test arena scene with targets and a tank picker'],
    ],
    steps: [
      'Get the pack from the Unity Asset Store and import it into a Unity 6 project that uses URP.',
      'Open the FT_TestArena scene and press Play. Pick a tank with 1 to 5 and try its weapons.',
      'Drag any tank from the Prefabs folder into your own scene. It drives and shoots on its own, or hook its weapons up to your own controls.',
    ],
    faqs: [
      {
        q: 'Is the pack free?',
        a: 'No. Fantasy Tanks is sold on the Unity Asset Store, where you buy and download it. The tools on this site stay free.',
      },
      {
        q: 'Does it work with the Built-in Render Pipeline or HDRP?',
        a: 'It is made for the Universal Render Pipeline. The models import anywhere, but the effects and materials are set up for URP.',
      },
      {
        q: 'Can I use the tanks in a game I sell?',
        a: 'Yes. Assets bought on the Unity Asset Store can be used in your own games, free or paid, under the store\'s standard licence.',
      },
      {
        q: 'Will it run on phones?',
        a: 'The tanks are low-poly and the effects are light, so they suit mobile games as well as PC.',
      },
      {
        q: 'Can I change how the tanks drive or shoot?',
        a: 'Yes. Speed, turning, damage, fire rate, range and sound are all settings on the prefab, and the full C# source is included.',
      },
    ],
  },
]

export const packBySlug = (slug: string | undefined) => packs.find((p) => p.slug === slug)
