import type { LucideIcon } from 'lucide-react'
import { ArrowRightLeft, Gamepad2, Images, Palette } from 'lucide-react'

/** Accent colours available to categories. Each maps to tokens in index.css. */
export type Accent = 'rust' | 'teal' | 'gold' | 'plum'

export type Category = {
  slug: string
  name: string
  /** Page title for search results. */
  seoTitle: string
  /** One line for cards and the catalog. */
  short: string
  /** Longer text for the category page and its meta description. */
  description: string
  icon: LucideIcon
  accent: Accent
  /** Help for choosing between the category's tools, shown under the list. */
  guide?: { h: string; p: string }[]
}

/** Order here is the order shown everywhere. Add a category by adding an entry. */
export const categories: Category[] = [
  {
    slug: 'game-assets',
    seoTitle: 'Game Asset Tools: Sprite Sheets, Pixel Art and App Icons',
    name: 'Game assets',
    short: 'Sprite sheets, pixel art and app icons for your game.',
    description:
      'Free browser tools for game developers: turn GIFs, videos and 3D models into sprite sheets, cut sheets into frames or GIFs, make pixel art and build app icons.',
    icon: Gamepad2,
    accent: 'rust',
    guide: [
      { h: 'Which sprite sheet tool do I need?', p: 'Start from what you have. An animated GIF or a video clip goes into the Sprite Sheet Maker, which finds the loop and removes the background. A 3D model (FBX, GLB or OBJ, Mixamo included) goes into 3D Model to Sprite Sheet, which records it from up to 8 directions. A finished sheet that you want to split into frames, or preview as a GIF, goes into the Sprite Sheet Cutter or Sprite Sheet to GIF.' },
      { h: 'Pixel art: convert or scale?', p: 'Image to Pixel Art turns an ordinary picture or render into pixel art with a limited palette. The Pixel Art Scaler does something different: it enlarges art that is already pixel art, keeping every pixel a sharp square instead of blurring it.' },
      { h: 'Files your engine can read', p: 'The sprite sheet tools export a PNG plus the data each engine needs: a SpriteFrames file for Godot 4, grid numbers for the Unity Sprite Editor, and a texture atlas for Phaser and PixiJS. The Godot, Phaser and PixiJS files are tested by loading them in those engines.' },
    ],
  },
  {
    slug: 'image-converters',
    seoTitle: 'Free Image Converters: PNG, JPG, WebP, SVG, AVIF and ICO',
    name: 'Image converters',
    short: 'Convert PNG, JPG, WebP, SVG, AVIF, BMP and ICO.',
    description:
      'Free image converters for PNG, JPG and WebP, plus SVG, AVIF, GIF and BMP to PNG or JPG, and PNG to ICO. Convert many images at once, in your browser, with no uploads.',
    icon: ArrowRightLeft,
    accent: 'teal',
    guide: [
      { h: 'PNG, JPG or WebP?', p: 'PNG keeps every pixel and transparency, so use it for screenshots, sprites, logos and anything with text. JPG makes photos small but blurs hard edges and has no transparency. WebP does both jobs and is usually the smallest, but some older programs and upload forms still refuse it.' },
      { h: 'Formats you can open but not save', p: 'Browsers can show SVG, AVIF, GIF and BMP but many editors, engines and forms cannot take them. Those converters turn them into PNG or JPG. An SVG is redrawn at the size you choose, so it stays sharp.' },
      { h: 'Nothing is uploaded', p: 'Every converter here runs in your browser tab. Your images never leave your device, which is why there is no file size limit beyond what your computer can handle, and why you can convert dozens of files at once.' },
    ],
  },
  {
    slug: 'image-tools',
    seoTitle: 'Free Image Compressor and Resizer Tools Online',
    name: 'Image tools',
    short: 'Compress and resize images in batches.',
    description:
      'A free image compressor and resizer that run in your browser. Shrink or resize many JPG, PNG and WebP files at once and download them together.',
    icon: Images,
    accent: 'gold',
    guide: [
      { h: 'Compress or resize first?', p: 'Resize first if the image is bigger than it will ever be shown. A 4000 pixel photo shown at 1200 pixels wastes most of its file size, and no compression setting fixes that. Then compress to squeeze out what is left.' },
      { h: 'How small can an image get?', p: 'Photos usually drop to a fraction of their size as WebP or JPG at quality 75 to 85 with no change you can see. Screenshots and flat art compress better as PNG or WebP, because JPG adds fuzz around sharp edges.' },
    ],
  },
  {
    slug: 'colour',
    seoTitle: 'Color Tools: Palette Extractor and Code Converter',
    name: 'Colour',
    short: 'Palettes and colour codes for art and code.',
    description:
      'Colour tools for artists and developers: pull a palette out of any image, convert colour codes between HEX, RGB, HSL, Unity and Godot, and find Gorilla Tag colour codes.',
    icon: Palette,
    accent: 'plum',
    guide: [
      { h: 'Colour codes in game engines', p: 'Unity and Godot write colours as numbers from 0 to 1 instead of 0 to 255, so #FF8000 becomes Color(1, 0.5, 0). The colour code converter writes every format at once, ready to paste into a script.' },
      { h: 'Getting a palette from art you like', p: 'The palette extractor finds the main colours of any picture. It is a quick way to build a colour scheme from concept art, a screenshot or a photo, and you can copy the result as HEX codes or download it.' },
    ],
  },
]

export const categoryBySlug = (slug: string | undefined) => categories.find((c) => c.slug === slug)
