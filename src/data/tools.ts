import type { LucideIcon } from 'lucide-react'
import {
  Film,
  Grid3x3,
  Pipette,
  Scaling,
  Shrink,
  Smartphone,
  ArrowRightLeft,
  SwatchBook,
  Maximize2,
  Box,
} from 'lucide-react'
import { categoryBySlug } from './categories'

export type ImageFormat = 'png' | 'jpeg' | 'webp'

/** Which interactive widget a tool page shows. Widgets live in src/tools/. */
export type ToolWidget =
  | { kind: 'sprite-sheet-maker' }
  | { kind: 'image-batch'; mode: 'convert' | 'compress' | 'resize'; to?: ImageFormat; from?: ImageFormat }
  | { kind: 'sprite-cutter' }
  | { kind: 'pixel-scaler' }
  | { kind: 'app-icons' }
  | { kind: 'palette' }
  | { kind: 'colour-converter' }
  | { kind: 'model-to-sprite' }

export type Faq = { q: string; a: string }

export type Tool = {
  /** URL: /tools/<slug>. Never change it once published. */
  slug: string
  name: string
  /** One line for cards and search results (keep it under about 90 characters). */
  short: string
  /** One or two sentences for the quick look card that opens on hover. */
  peek: string
  /** What goes in and what comes out, for the quick look card. */
  takes: string
  gives: string
  /** Meta description and page intro (about 150 characters). */
  description: string
  category: string
  icon: LucideIcon
  /** Extra words people might search for. */
  keywords: string[]
  /** Date added, for "Newest" sorting. */
  added: string
  /** Lower comes first in "Featured". Leave out for the rest. */
  featured?: number
  badge?: 'New' | 'AI'
  widget: ToolWidget
  /** "How to use" steps on the tool page. */
  steps: string[]
  faqs: Faq[]
  /** Optional "What you get" list: [title, text]. */
  features?: [string, string][]
}

const NAMES: Record<ImageFormat, string> = { png: 'PNG', jpeg: 'JPG', webp: 'WebP' }
const SLUG: Record<ImageFormat, string> = { png: 'png', jpeg: 'jpg', webp: 'webp' }

const privacyFaq: Faq = {
  q: 'Are my files uploaded?',
  a: 'No. Everything happens in your browser, on your own device. Your files never reach our server, and nothing is kept after you close the page.',
}

/** A converter page for one format pair, like "PNG to JPG". */
function pair(from: ImageFormat, to: ImageFormat, added: string, featured?: number): Tool {
  const a = NAMES[from]
  const b = NAMES[to]
  const notes: Record<string, string> = {
    'png-jpeg': 'JPG has no transparency, so transparent areas are filled with the background colour you pick (white by default).',
    'jpeg-png': 'PNG is lossless, so the result keeps every pixel of the JPG exactly. The file is usually larger.',
    'png-webp': 'WebP keeps transparency and is usually much smaller than PNG at the same visual quality.',
    'webp-png': 'Handy when a program or engine does not open WebP. The PNG keeps transparency.',
    'jpeg-webp': 'WebP files are often 25 to 35 percent smaller than JPG at similar quality.',
    'webp-jpeg': 'JPG opens everywhere. Transparent areas are filled with the background colour you pick.',
  }
  return {
    slug: `${SLUG[from]}-to-${SLUG[to]}`,
    name: `${a} to ${b}`,
    short: `Convert ${a} images to ${b}, many at once.`,
    peek: notes[`${from}-${to}`],
    takes: a,
    gives: to === 'png' ? b : `${b}, with a quality slider`,
    description: `Convert ${a} to ${b} online for free. Batch convert in your browser with quality control. No uploads, no sign-up, no watermark.`,
    category: 'image-converters',
    icon: ArrowRightLeft,
    keywords: [a, b, `${a.toLowerCase()} to ${b.toLowerCase()}`, 'convert', 'converter', from === 'jpeg' || to === 'jpeg' ? 'jpeg' : ''].filter(Boolean),
    added,
    featured,
    widget: { kind: 'image-batch', mode: 'convert', from, to },
    steps: [
      `Drop your ${a} files on the box, or press "Choose images".`,
      to === 'png' ? `Each file is converted to ${b} straight away.` : `Set the quality if you want smaller files, then the files are converted.`,
      'Download each file, or all of them in one .zip.',
    ],
    faqs: [
      { q: `Will converting ${a} to ${b} change how my image looks?`, a: notes[`${from}-${to}`] },
      privacyFaq,
      { q: 'How many files can I convert?', a: 'As many as your device can handle. Each file is converted one after the other, so large batches just take a little longer.' },
    ],
  }
}

/** Every tool in the library. Add a tool by adding an entry here and, if it needs a new kind of widget, a component in src/tools/. */
export const tools: Tool[] = [
  {
    slug: 'sprite-sheet-maker',
    name: 'Sprite Sheet Maker',
    short: 'Turn a GIF or video into a game-ready sprite sheet.',
    peek: 'Finds the loop, removes the background and lays every frame out on one grid.',
    takes: 'GIF, MP4, WebM, MOV, animated WebP or PNG',
    gives: 'A PNG sheet, plus files for Godot, Unity and Phaser',
    description:
      'Free sprite sheet maker: turn a GIF or video into a sprite sheet for Godot, Unity, Phaser and more. Finds the loop and removes the background, in your browser.',
    category: 'game-assets',
    icon: Film,
    keywords: ['gif to sprite sheet', 'video to sprite sheet', 'mp4', 'animation', 'background remover', 'godot', 'unity', 'phaser', 'spritesheet', 'ai'],
    added: '2026-11-20',
    featured: 1,
    badge: 'AI',
    widget: { kind: 'sprite-sheet-maker' },
    steps: [
      'Drop in a GIF or a short video of one character, or try the sample.',
      'Check the preview. The tool finds the loop and removes the background; change the settings until it looks right.',
      'Create the sheet. Erase leftover specks or bring back lost detail in the editor, frame by frame.',
      'Download the sheet as a PNG, or ready-made files for your engine.',
    ],
    features: [
      ['Sprite sheet', 'One PNG with every frame on a grid.'],
      ['Godot 4', 'A SpriteFrames resource (.tres) for AnimatedSprite2D.'],
      ['Unity', 'Frame data (.json) for slicing the sheet.'],
      ['Phaser and PixiJS', 'A texture atlas (.json).'],
      ['Animated GIF', 'The finished loop, to share or check.'],
      ['Separate frames', 'Every frame as its own PNG, in a .zip.'],
    ],
    faqs: [
      { q: 'Which files can I use?', a: 'GIF, MP4, WebM, MOV, animated WebP and animated PNG, up to 100 MB. A clip of one character on a plain or steady background works best.' },
      privacyFaq,
      { q: 'Why is the first visit slower?', a: 'The first visit downloads the tool’s engine, about 30 MB. Your browser keeps it, so later visits start much faster.' },
      { q: 'What does the AI cut-out do?', a: 'For busy or textured backgrounds, an AI model finds the character instead of the colour rules. It needs a one-time download of about 355 MB of models, which your browser keeps. It is fastest in browsers with WebGPU, such as recent Chrome or Edge.' },
      { q: 'Some edges still show bits of the old background. What can I do?', a: 'Open Advanced settings and use "Pick colour to remove" or "Pick colour to keep", or clean the frames up in the editor after creating the sheet. Higher quality source clips give the cleanest results.' },
    ],
  },
  {
    slug: 'model-to-sprite-sheet',
    name: '3D Model to Sprite Sheet',
    short: 'Record a 3D model’s animation as a sprite sheet, from up to 8 directions.',
    peek: 'Frame the model in a live 3D view, pick an animation and record one clean loop, with an optional lighting map.',
    takes: 'GLB, glTF, FBX or OBJ, with textures',
    gives: 'A PNG sheet, normal map, GIF, and Godot, Unity and Phaser files',
    description:
      'Free 3D model to sprite sheet tool: open a GLB, FBX or OBJ, set the camera and lights, and record its animation from 1, 4 or 8 directions, up to 4K. Outlines, pixel art and normal maps.',
    category: 'game-assets',
    icon: Box,
    keywords: ['3d to 2d', '3d to sprite', 'glb', 'gltf', 'fbx', 'obj', 'blender', 'mixamo', '8 directions', 'isometric', 'normal map', 'pixel art', 'render', 'spritesheet', 'godot', 'unity'],
    added: '2026-11-24',
    featured: 1.5,
    badge: 'New',
    widget: { kind: 'model-to-sprite' },
    steps: [
      'Drop in a 3D model (GLB, glTF, FBX or OBJ) with its textures, or try the sample runner.',
      'Pick an animation. Turn on "Walk on the spot" if the character moves forward, so it stays in the frame.',
      'Set up the camera and the light: pick a view and a light from the lists, or drag the preview and use the sliders. Add an outline or toon shading if you like, then choose 1, 4 or 8 directions, the frame size and frames per loop.',
      'Press Record. Check the loop at its real size on a game-like background, then download the sheet and the files for your engine.',
    ],
    features: [
      ['Sprite sheet', 'One PNG: each row is a direction, each column a frame.'],
      ['Lighting map', 'A matching normal map, so 2D lights in Godot and Unity can shade your sprites.'],
      ['8 directions', 'South, south-east, east and round to south-west, named and in order, for top-down and isometric games.'],
      ['Pixel art and outlines', 'Crisp pixels with fewer colours, and an outline of any width and colour, inside the shape too: where an arm crosses the body or one leg passes the other.'],
      ['Colour and light', 'Brightness, contrast, saturation and hue, a coloured key light, fill and rim light, and presets like sunset, moonlight and fire.'],
      ['Engine files', 'A Godot 4 SpriteFrames (.tres), a Phaser and PixiJS atlas (.json) and Unity slicing data.'],
      ['Up to 4K', 'Frames from 32 to 4096 px and up to 128 per loop. Big recordings are split into sheet pages your engine files already know about.'],
    ],
    faqs: [
      { q: 'Which 3D files can I use?', a: 'GLB and glTF work best, including Draco and Meshopt compressed files. FBX (for example from Mixamo) and OBJ also work. If the model uses separate textures, .bin or .mtl files, drop them in at the same time as the model.' },
      privacyFaq,
      { q: 'My character walks out of the frame. What do I do?', a: 'Turn on "Walk on the spot". It finds how far the animation moves the character over one loop and cancels it, so every frame stays centred and the loop joins up smoothly.' },
      { q: 'How do the 8 directions work?', a: 'The model is turned in 45 degree steps while the camera stays put, so the height and zoom you chose apply to every direction. The first row faces the camera (south), then south-east, east and on round. If the model faces the wrong way, use the turn button on the preview.' },
      { q: 'What is the lighting map for?', a: 'It is a normal map: each pixel stores which way the surface faces. Godot (CanvasTexture) and Unity (2D lights, secondary texture "_NormalMap") use it to light 2D sprites as if they were 3D.' },
      { q: 'How big can the frames be?', a: 'Up to 4096 px, with up to 128 frames per loop. Sheets bigger than 8192 px a side are split into pages (name_1.png, name_2.png ...), and the Godot, Phaser and Unity files point at the right page for every frame. Very large recordings can be too much for a browser, so the tool tells you when to use fewer frames or a smaller size.' },
      { q: 'Where can I find free 3D models with animations?', a: 'Quaternius, Kenney and Poly Pizza share thousands of animated models under CC0, which you can use in any game. Mixamo has free animations for humanoid characters.' },
    ],
  },
  {
    slug: 'sprite-sheet-cutter',
    name: 'Sprite Sheet Cutter',
    short: 'Split a sprite sheet into separate frames and preview the animation.',
    peek: 'Set the columns and rows, check the order in a live preview, then save every frame.',
    takes: 'A sprite sheet image',
    gives: 'Numbered PNG frames in a .zip',
    description:
      'Cut a sprite sheet into individual PNG frames online. Set the grid, preview the animation and download every frame in a .zip. Free, in your browser.',
    category: 'game-assets',
    icon: Grid3x3,
    keywords: ['sprite sheet splitter', 'slice', 'split', 'frames', 'unpack', 'animation preview', 'spritesheet'],
    added: '2026-11-21',
    featured: 6,
    badge: 'New',
    widget: { kind: 'sprite-cutter' },
    steps: [
      'Open your sprite sheet image.',
      'Set how many columns and rows it has. The grid lines show where it will cut.',
      'Play the preview to check the frames are in the right order.',
      'Download all frames as PNG files in one .zip.',
    ],
    faqs: [
      { q: 'What if my sheet has empty cells at the end?', a: 'Turn on "Skip empty frames" and fully transparent cells are left out of the download and the preview.' },
      { q: 'In what order are frames numbered?', a: 'Left to right, then top to bottom, starting at 1. File names are padded (frame_01, frame_02 ...) so they sort correctly.' },
      privacyFaq,
    ],
  },
  {
    slug: 'pixel-art-scaler',
    name: 'Pixel Art Scaler',
    short: 'Upscale pixel art 2x to 10x and keep every pixel sharp.',
    peek: 'Copies each pixel into a solid block, so edges stay crisp at any size.',
    takes: 'PNG, GIF or any image',
    gives: 'A PNG at 2x to 10x',
    description:
      'Upscale pixel art without blur. Scale sprites 2x to 10x with nearest-neighbour resizing and download a crisp PNG. Free, in your browser.',
    category: 'game-assets',
    icon: Scaling,
    keywords: ['upscale', 'nearest neighbor', 'nearest neighbour', 'sprite', 'enlarge', 'resize pixel art', 'crisp'],
    added: '2026-11-21',
    featured: 8,
    widget: { kind: 'pixel-scaler' },
    steps: [
      'Open a pixel art image or sprite sheet.',
      'Pick the scale. Each pixel becomes a clean square block.',
      'Download the scaled PNG.',
    ],
    faqs: [
      { q: 'Why not resize pixel art in a normal image editor?', a: 'Most editors smooth the pixels when they enlarge an image, which makes pixel art blurry. This tool copies each pixel into a solid block, so edges stay sharp.' },
      { q: 'Does it keep transparency?', a: 'Yes. Transparent pixels stay transparent and the result is saved as PNG.' },
      privacyFaq,
    ],
  },
  {
    slug: 'app-icon-generator',
    name: 'App Icon Generator',
    short: 'Make every Android, iOS and web icon size from one image.',
    peek: 'Mipmap folders, an Xcode AppIcon set and favicons, all from one square image.',
    takes: 'A square image, 1024 px or more',
    gives: 'Every icon size in a .zip',
    description:
      'Generate app icons for Android, iOS and the web from one image. Get mipmap folders, an Xcode AppIcon set and favicons in a .zip. Free, in your browser.',
    category: 'game-assets',
    icon: Smartphone,
    keywords: ['android icon', 'ios icon', 'mipmap', 'xcode', 'appiconset', 'favicon', 'play store icon', 'launcher icon', 'unity icon'],
    added: '2026-11-21',
    featured: 4,
    badge: 'New',
    widget: { kind: 'app-icons' },
    steps: [
      'Open a square image, at least 1024 by 1024 pixels for the sharpest results.',
      'Choose how it fills the square and add padding or a background colour if you need them.',
      'Download the .zip with the Android, iOS and web icons in their usual folders.',
    ],
    features: [
      ['Android', 'mipmap-mdpi to mipmap-xxxhdpi launcher icons and the 512 px Play Store icon.'],
      ['iOS', 'An AppIcon.appiconset folder with the 1024 px icon and Contents.json, ready for Xcode.'],
      ['Web', 'Favicons at 16 and 32 px, the 180 px Apple touch icon and 192 and 512 px app icons.'],
    ],
    faqs: [
      { q: 'Why is there only one iOS size?', a: 'Since Xcode 14, an app icon set needs just the 1024 px image and Xcode makes the smaller sizes itself. The Contents.json in the .zip is set up that way.' },
      { q: 'My image is not square. Will it work?', a: 'Yes. Choose "Fit" to show the whole image with a background around it, or "Fill" to crop it to a square.' },
      privacyFaq,
    ],
  },
  ...[
    pair('png', 'jpeg', '2026-11-21', 3),
    pair('jpeg', 'png', '2026-11-21', 10),
    pair('png', 'webp', '2026-11-21', 11),
    pair('webp', 'png', '2026-11-21', 9),
    pair('jpeg', 'webp', '2026-11-21', 12),
    pair('webp', 'jpeg', '2026-11-21', 13),
  ],
  {
    slug: 'image-converter',
    name: 'Image Converter',
    short: 'Convert images between PNG, JPG and WebP in one go.',
    peek: 'Drop in a mixed batch and pick one format for all of them.',
    takes: 'PNG, JPG and WebP',
    gives: 'PNG, JPG or WebP',
    description:
      'Free online image converter. Convert PNG, JPG and WebP images in batches, with quality control. Runs in your browser, so nothing is uploaded.',
    category: 'image-converters',
    icon: ArrowRightLeft,
    keywords: ['png', 'jpg', 'jpeg', 'webp', 'format', 'convert image', 'batch'],
    added: '2026-11-21',
    featured: 7,
    widget: { kind: 'image-batch', mode: 'convert' },
    steps: [
      'Drop your images on the box, or press "Choose images".',
      'Pick the format you want: PNG, JPG or WebP.',
      'Download each file, or all of them in one .zip.',
    ],
    faqs: [
      { q: 'Which format should I pick?', a: 'PNG for graphics, sprites and anything with transparency. JPG for photos that need to open everywhere. WebP for the web: smaller files, with transparency.' },
      { q: 'Can I convert GIFs?', a: 'You can open a GIF, but only its first frame is converted. To turn an animated GIF into frames, use the Sprite Sheet Maker.' },
      privacyFaq,
    ],
  },
  {
    slug: 'image-compressor',
    name: 'Image Compressor',
    short: 'Make JPG, PNG and WebP files smaller and see how much you save.',
    peek: 'A quality slider for the whole batch, with the before and after size of every file.',
    takes: 'PNG, JPG and WebP',
    gives: 'Smaller files, one by one or in a .zip',
    description:
      'Compress images online for free. Shrink JPG, PNG and WebP files in batches with a quality slider, and see the savings before you download.',
    category: 'image-tools',
    icon: Shrink,
    keywords: ['reduce file size', 'optimize', 'optimise', 'smaller', 'jpg', 'png', 'webp', 'compress jpeg', 'tinypng'],
    added: '2026-11-21',
    featured: 2,
    widget: { kind: 'image-batch', mode: 'compress' },
    steps: [
      'Drop your images on the box, or press "Choose images".',
      'Move the quality slider. Lower quality means smaller files; around 75 percent is usually hard to tell apart.',
      'Check the size saved for each file, then download them one by one or in a .zip.',
    ],
    faqs: [
      { q: 'How is a PNG compressed?', a: 'PNG has no quality setting, so PNG files are saved as WebP, which keeps transparency and is usually far smaller. Choose "Keep format" if you need PNG files back.' },
      { q: 'What if a file gets bigger?', a: 'Sometimes an image is already well compressed. When the result would be larger, the tool keeps your original file and says so.' },
      privacyFaq,
    ],
  },
  {
    slug: 'image-resizer',
    name: 'Image Resizer',
    short: 'Resize images by pixels or percent, keeping the shape.',
    peek: 'Set a width, a height or a percent for a whole batch. The shape is kept.',
    takes: 'PNG, JPG and WebP',
    gives: 'Resized images, one by one or in a .zip',
    description:
      'Resize images online for free. Set a width, height or percentage, keep the aspect ratio and resize many images at once. In your browser, no uploads.',
    category: 'image-tools',
    icon: Maximize2,
    keywords: ['scale', 'dimensions', 'width', 'height', 'shrink image', 'enlarge', 'batch resize', 'thumbnail'],
    added: '2026-11-21',
    featured: 5,
    widget: { kind: 'image-batch', mode: 'resize' },
    steps: [
      'Drop your images on the box, or press "Choose images".',
      'Set the new width or height in pixels, or a percentage. The other side follows to keep the shape.',
      'Download each file, or all of them in one .zip.',
    ],
    faqs: [
      { q: 'Will my image lose quality?', a: 'Making an image smaller keeps it sharp. Making it larger cannot add detail, so it looks softer. For pixel art, use the Pixel Art Scaler instead.' },
      { q: 'Which format do I get back?', a: 'The same as you put in: PNG stays PNG, JPG stays JPG, WebP stays WebP.' },
      privacyFaq,
    ],
  },
  {
    slug: 'colour-palette-extractor',
    name: 'Colour Palette Extractor',
    short: 'Pull the main colours out of any image and export the palette.',
    peek: 'Finds the main colours in an image, ready to copy or export.',
    takes: 'PNG, JPG or WebP',
    gives: 'Swatches as PNG, .gpl for GIMP and Aseprite, .hex and CSS',
    description:
      'Extract a colour palette from an image. Get the main colours as HEX codes and export them for Aseprite, GIMP, Lospec or CSS. Free, in your browser.',
    category: 'colour',
    icon: Pipette,
    keywords: ['color palette', 'palette generator', 'dominant colors', 'colours from image', 'hex', 'aseprite', 'gpl', 'lospec'],
    added: '2026-11-21',
    featured: 5.5,
    badge: 'New',
    widget: { kind: 'palette' },
    steps: [
      'Open an image: concept art, a screenshot, a photo.',
      'Choose how many colours you want. The palette updates straight away.',
      'Click a colour to copy its HEX code, or export the whole palette.',
    ],
    features: [
      ['GIMP and Aseprite', 'A .gpl palette file.'],
      ['Lospec', 'A .hex file, one colour per line.'],
      ['CSS', 'Custom properties ready to paste.'],
      ['PNG', 'A strip of swatches.'],
    ],
    faqs: [
      { q: 'How are the colours chosen?', a: 'The tool groups similar pixels together (k-means clustering) and shows the average colour of each group, ordered by how much of the image it covers.' },
      { q: 'Are transparent pixels counted?', a: 'No. Transparent and nearly transparent pixels are ignored, so sprites on a transparent background work well.' },
      privacyFaq,
    ],
  },
  {
    slug: 'colour-code-converter',
    name: 'Colour Code Converter',
    short: 'Convert HEX, RGB and HSL, with Unity and Godot colour values.',
    peek: 'Type a colour once and copy it in every format you need.',
    takes: 'HEX, RGB or HSL',
    gives: 'CSS, Unity and Godot values',
    description:
      'Convert colour codes between HEX, RGB, HSL and HSV, and get ready-to-paste Unity and Godot colour values. Free online colour converter.',
    category: 'colour',
    icon: SwatchBook,
    keywords: ['color converter', 'hex to rgb', 'rgb to hex', 'hsl', 'hsv', 'unity color', 'godot color', 'color picker'],
    added: '2026-11-21',
    featured: 9.5,
    widget: { kind: 'colour-converter' },
    steps: [
      'Type a colour in any format (#c2622d, rgb(194 98 45), hsl(21 62% 47%)), or use the picker.',
      'Every other format updates as you type.',
      'Press Copy next to the one you need.',
    ],
    faqs: [
      { q: 'What do the Unity and Godot values mean?', a: 'Both engines store colours as numbers from 0 to 1. The tool writes them as code you can paste: new Color(r, g, b) for Unity and Color(r, g, b) for Godot.' },
      { q: 'Does it support transparency?', a: 'Yes. Add an alpha value, for example #c2622d80 or rgb(194 98 45 / 50%), and every format includes it.' },
    ],
  },
]

export const toolBySlug = (slug: string | undefined) => tools.find((t) => t.slug === slug)

export const toolsIn = (category: string) => tools.filter((t) => t.category === category)

export const featuredTools = () =>
  tools.filter((t) => t.featured !== undefined).sort((a, b) => a.featured! - b.featured!)

/** Tools to suggest on a tool page: same category first, then featured ones. */
export function relatedTools(tool: Tool, n = 4) {
  const same = toolsIn(tool.category).filter((t) => t.slug !== tool.slug)
  const others = featuredTools().filter((t) => t.category !== tool.category && t.slug !== tool.slug)
  return [...same, ...others].slice(0, n)
}

export const categoryOf = (tool: Tool) => categoryBySlug(tool.category)!

