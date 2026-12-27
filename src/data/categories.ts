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
}

/** Order here is the order shown everywhere. Add a category by adding an entry. */
export const categories: Category[] = [
  {
    slug: 'game-assets',
    seoTitle: 'Game Asset Tools: Sprite Sheets, Pixel Art and App Icons',
    name: 'Game assets',
    short: 'Sprite sheets, pixel art and app icons for your game.',
    description:
      'Free browser tools for game developers: turn animations into sprite sheets, cut sheets into frames, scale pixel art and make app icons for Android and iOS.',
    icon: Gamepad2,
    accent: 'rust',
  },
  {
    slug: 'image-converters',
    seoTitle: 'Free Image Converters for PNG, JPG and WebP',
    name: 'Image converters',
    short: 'Convert between PNG, JPG and WebP.',
    description:
      'Free image converters for PNG, JPG and WebP. Convert many images at once with a quality slider, right in your browser, with no uploads or sign-up.',
    icon: ArrowRightLeft,
    accent: 'teal',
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
  },
  {
    slug: 'colour',
    seoTitle: 'Color Tools: Palette Extractor and Code Converter',
    name: 'Colour',
    short: 'Palettes and colour codes for art and code.',
    description:
      'Colour tools for artists and developers: pull a palette out of any image and convert colour codes between HEX, RGB, HSL, Unity and Godot.',
    icon: Palette,
    accent: 'plum',
  },
]

export const categoryBySlug = (slug: string | undefined) => categories.find((c) => c.slug === slug)
