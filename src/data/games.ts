import highOnFishCard from '../assets/screenshots/high-on-fish/card.webp'
import highOnFishCardSmall from '../assets/screenshots/high-on-fish/card-768.webp'
import highOnFishShot1 from '../assets/screenshots/high-on-fish/1.webp'
import highOnFishShot2 from '../assets/screenshots/high-on-fish/2.webp'
import highOnFishShot3 from '../assets/screenshots/high-on-fish/3.webp'

export type Game = {
  slug: string
  title: string
  tagline: string
  blurb: string
  overview: string
  gameLoop: string[]
  challenges: { title: string; body: string }[]
  learnings: string[]
  audience: string
  playLink: string
  assetsLink?: string
  assetsUsed?: { category: string; items: { name: string; source: string; license?: string }[] }[]
  tags: string[]
  /** "released" games link to a store; "in-development" ones show as coming soon. */
  status: 'released' | 'in-development'
  platforms: string[]
  genre: string
  engine?: string
  /** Year of release, for listings. */
  year?: number
  cardImage?: string
  /** A 768 px wide copy of the card image, for small screens. */
  cardImageSmall?: string
  screenshots?: string[]
}

export const games: Game[] = [
  {
    slug: 'high-on-fish',
    title: 'High on Fish',
    tagline: 'Cast, reel, and race the chaos meter.',
    blurb:
      'A fast-paced mobile fishing game where you cast into a sky full of fish and reel them in before the chaos meter runs out.',
    overview:
      'High on Fish is a fast-paced mobile fishing game where skill meets chaos. Players cast their line into a vibrant sky filled with colourful fish, reel them in before the world unravels around them, and chase the legendary Golden Fish to complete each level.',
    gameLoop: [
      'Cast your hook into a lively scene and wait for a fish to bite.',
      'When a fish bites, win a tension based reel minigame that tests timing and precision.',
      'Race against a chaos meter that constantly threatens to end the run. Catching fish buys more time, missing deducts it.',
      'Chase down the legendary Golden Fish to complete the level.',
      'Progress through chapter-based levels, earning stars and unlocking new levels along the way.',
    ],
    challenges: [
      {
        title: 'Making the reel feel right on a touchscreen',
        body: 'A reel minigame built around tension and timing is easy to prototype with a keyboard and hard to get right with a thumb. We spent most of our tuning time on how forgiving the hold and release windows should feel before it stopped feeling either too easy or too fiddly.',
      },
      {
        title: 'A pause bug that only showed up on Android',
        body: 'Watching a rewarded ad would sometimes leave the game stuck paused, because our ad manager was overriding pauses set by other panels. We fixed it by checking pause state live instead of trying to track who "owned" the pause, which turned out to be the simpler and more reliable approach.',
      },
    ],
    learnings: [
      'Designing for mobile means designing for interruption. Almost nobody plays a level start to finish without leaving the app at least once, so state has to survive that gracefully.',
      'A chaos-driven game loop stays compelling when the moment to moment feedback, the tug on the line, the star animation, the floating indicators, is clear and satisfying on its own.',
    ],
    audience:
      'People who want a short, replayable session with a clear pace to beat rather than a long story. If you like chasing a high score or a star rating more than following a plot, this is built for you.',
    playLink:
      'https://play.google.com/store/apps/details?id=com.originthulium.highonfish&pcampaignid=web_share',
    tags: ['Mobile', 'Arcade', 'Unity', 'Casual'],
    status: 'released',
    platforms: ['Android'],
    genre: 'Arcade fishing',
    engine: 'Unity',
    cardImage: highOnFishCard,
    cardImageSmall: highOnFishCardSmall,
    screenshots: [highOnFishShot1, highOnFishShot2, highOnFishShot3],
  },
]
export const gameBySlug = (slug: string | undefined) => games.find((g) => g.slug === slug)
