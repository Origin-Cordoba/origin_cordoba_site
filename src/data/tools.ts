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
  Grid2x2,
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
  | { kind: 'pixel-art' }

export type Faq = { q: string; a: string }

/** A longer written guide under a tool: what people search for when they want to learn the job, not just do it. */
export type Guide = {
  title: string
  intro: string
  sections: { h: string; p: string[]; list?: string[] }[]
}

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
  /** Page title for search results, used as written (no site name added while the brand is new).
      Keep it under about 60 characters. */
  seoTitle?: string
  category: string
  icon: LucideIcon
  /** Extra words people might search for. */
  keywords: string[]
  /** Date added, for "Newest" sorting. */
  added: string
  /** Date the page text last changed in a real way; used for the sitemap. */
  updated?: string
  /** Lower comes first in "Featured". Leave out for the rest. */
  featured?: number
  badge?: 'New' | 'AI'
  widget: ToolWidget
  /** "How to use" steps on the tool page. */
  steps: string[]
  faqs: Faq[]
  /** Optional "What you get" list: [title, text]. */
  features?: [string, string][]
  /** Optional longer guide, shown between "What you get" and the questions. */
  guide?: Guide
}

const NAMES: Record<ImageFormat, string> = { png: 'PNG', jpeg: 'JPG', webp: 'WebP' }
const SLUG: Record<ImageFormat, string> = { png: 'png', jpeg: 'jpg', webp: 'webp' }

const privacyFaq: Faq = {
  q: 'Are my files uploaded?',
  a: 'No. Everything happens in your browser, on your own device. Your files never reach our server, and nothing is kept after you close the page.',
}

const PAIR_PAGES: Record<string, { seoTitle: string; guide: Guide; faqs: Faq[] }> = {
  'png-jpeg': {
    seoTitle: "PNG to JPG Converter: Free Batch Conversion, No Upload",
    guide: {
      title: "When to turn a PNG into a JPG",
      intro: "JPG is the safe choice for photos that have to open anywhere or fit under an upload limit. It is a poor choice for logos, text and pixel art, because it softens hard edges.",
      sections: [
        { h: "What it saved in our test", p: ["In Chrome at the default 90 percent quality, three photo PNGs of 221 to 451 KB became JPGs of 34 to 70 KB, roughly 85 percent smaller. A flat-colour app screenshot went from 136 KB to 84 KB, a much smaller saving. Your numbers depend on the picture and the browser."] },
        { h: "Transparency", p: ["JPG cannot store transparent pixels. Before converting a logo or sprite, set the Background colour to match the page or slide it will sit on. It starts as white."] },
      ],
    },
    faqs: [
      { q: "Why does my logo have a white box around it?", a: "The PNG had a transparent background and JPG cannot keep it. Pick a matching background colour, or keep the file as PNG or WebP." },
    ],
  },
  'jpeg-png': {
    seoTitle: "JPG to PNG Converter: Free Batch Conversion Online",
    guide: {
      title: "What converting JPG to PNG does and does not do",
      intro: "Converting to PNG stops further quality loss when you edit and save again. It does not bring back detail the JPG already lost, and it does not remove the background.",
      sections: [
        { h: "Expect a bigger file", p: ["In Chrome, three JPG photos of 38 to 78 KB became PNGs of 256 to 525 KB, about six to seven times larger. PNG records every pixel exactly, including the JPG artefacts."] },
        { h: "Good reasons to do it", p: ["A program or print service that only accepts PNG, or a picture you will edit and re-save several times. If you only want to share a photo, leave it as JPG."] },
      ],
    },
    faqs: [
      { q: "Will the background become transparent?", a: "No. The picture looks the same as before. Removing a background is a separate editing step." },
    ],
  },
  'png-webp': {
    seoTitle: "PNG to WebP Converter: Smaller Files With Transparency",
    guide: {
      title: "Shrinking PNGs with WebP",
      intro: "WebP is usually the biggest saving you can get on a website without resizing anything, and it keeps transparency.",
      sections: [
        { h: "What it saved in our test", p: ["In Chrome at 90 percent quality, photo PNGs of 221 to 451 KB became 29 to 62 KB, about 86 to 88 percent smaller. A screenshot went from 136 KB to 43 KB and a sprite sheet from 203 KB to 58 KB."] },
        { h: "Pixel art and sharp edges", p: ["Below 100 percent, WebP changes some pixels. In Chrome, 100 percent saves a lossless WebP with identical pixels on our opaque test images, but the saving is small: photos shrank 14 to 24 percent, while the screenshot and sprite sheet came out slightly larger than the PNG."] },
      ],
    },
    faqs: [
      { q: "Which quality should I use?", a: "Start at 90 for photos and screenshots and look closely at text and edges. Use 100, or keep PNG, when every pixel matters." },
      { q: "Why does it say my browser cannot save WebP?", a: "Some browsers, Safari among them, may not be able to write WebP files. Try Chrome, Edge or Firefox." },
    ],
  },
  'webp-png': {
    seoTitle: "WebP to PNG Converter: Keep Transparency, No Upload",
    guide: {
      title: "Making a WebP open everywhere",
      intro: "Many images saved from websites are WebP, and some editors, game engines and upload forms still refuse them. PNG is accepted almost everywhere and keeps transparency.",
      sections: [
        { h: "Expect a bigger file", p: ["In Chrome, WebP files of 29 to 62 KB became PNGs of 244 to 500 KB. That is normal: PNG stores the pixels without further loss, but it cannot restore detail the WebP had already thrown away."] },
        { h: "Animated WebP", p: ["Only the first frame is converted. To work with all the frames of an animation, export it as a GIF or video and use the Sprite Sheet Maker."] },
      ],
    },
    faqs: [
      { q: "Does the PNG keep a transparent background?", a: "Yes. Transparent areas in the WebP stay transparent in the PNG." },
    ],
  },
  'jpeg-webp': {
    seoTitle: "JPG to WebP Converter: Smaller Images for Your Website",
    guide: {
      title: "Choosing a quality for JPG to WebP",
      intro: "Both formats throw away some detail, so convert from the best JPG you have, not one that has already been compressed several times.",
      sections: [
        { h: "What it saved in our test", p: ["In Chrome, photos of 38 to 78 KB shrank by 22 to 30 percent at 90 percent quality, and by about 60 to 65 percent at 75 percent. Compare faces, text and smooth skies before you replace the originals."] },
        { h: "Location data", p: ["A converted file is written fresh, so camera details and GPS location stored in the JPG are not copied into the WebP."] },
      ],
    },
    faqs: [
      { q: "Should I delete the JPG afterwards?", a: "Keep it. It is your better source if you need another size or format later." },
    ],
  },
  'webp-jpeg': {
    seoTitle: "WebP to JPG Converter: Open WebP Images Anywhere",
    guide: {
      title: "When you need a JPG instead",
      intro: "Use this when a form, printer or older program rejects a WebP photo. The goal is compatibility, not a smaller file.",
      sections: [
        { h: "The JPG may be larger", p: ["In Chrome at 90 percent quality, WebP files of 29 to 62 KB became JPGs of 34 to 90 KB. Flat graphics grew the most: a screenshot nearly doubled, from 43 KB to 83 KB."] },
        { h: "Transparency and animation", p: ["Transparent areas are filled with the Background colour you choose. An animated WebP gives only its first frame."] },
      ],
    },
    faqs: [
      { q: "How do I keep the transparent background?", a: "Use WebP to PNG instead. JPG has no transparency." },
    ],
  },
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
  const why: Record<string, string> = {
    'png-jpeg': 'Transparent areas get a background colour you pick.',
    'jpeg-png': 'You get lossless PNGs that keep every pixel.',
    'png-webp': 'You get much smaller files that keep transparency.',
    'webp-png': 'For programs and engines that do not open WebP.',
    'jpeg-webp': 'WebP files are often a third smaller.',
    'webp-jpeg': 'You get JPGs that open everywhere.',
  }
  return {
    slug: `${SLUG[from]}-to-${SLUG[to]}`,
    seoTitle: PAIR_PAGES[`${from}-${to}`].seoTitle,
    guide: PAIR_PAGES[`${from}-${to}`].guide,
    updated: '2026-12-27',
    name: `${a} to ${b}`,
    short: `Convert ${a} images to ${b}, many at once.`,
    peek: notes[`${from}-${to}`],
    takes: a,
    gives: to === 'png' ? b : `${b}, with a quality slider`,
    description: `Convert ${a} to ${b} online for free, many files at once. ${why[`${from}-${to}`]} Runs in your browser: no uploads, no sign-up.`,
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
      ...PAIR_PAGES[`${from}-${to}`].faqs,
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
    seoTitle: "Sprite Sheet Maker: GIF and Video to Sprite Sheet Online",
    updated: '2026-12-27',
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
      { q: "How many frames should the sheet have?", a: "As many as one loop needs and no more. Most walks and runs look smooth with 8 to 12 frames. A long clip at a high frame rate makes a big sheet that costs memory in your game, so a short, clean clip of one cycle usually gives the best sheet." },
      { q: "Can I use a GIF I found online?", a: "Only if you are allowed to use it in your game. The tool changes the format, not who owns the art. Animations you made yourself, ones you paid for with a game licence and CC0 assets are all safe." },
    ],
    guide: {
      "title": "From a GIF or video to a game-ready sprite sheet",
      "intro": "A sprite sheet puts every frame of an animation on one image, so a game engine can load it once and play it fast. Doing it by hand means exporting frames, cleaning each one and lining them up on a grid. This tool does those steps for you; this guide shows how to get the cleanest result.",
      "sections": [
        {
          "h": "Start with a good clip",
          "p": [
            "The cleaner the clip, the cleaner the sheet. The best source shows one character on a plain or steady background, with the camera still and the whole character in view."
          ],
          "list": [
            "Length: one or two full loops of the motion is enough. A few seconds of a walk or a run usually covers it.",
            "Background: a flat colour or a green screen is easiest. A busy background works with the AI cut-out, but takes longer.",
            "Size: use the largest version you have. Sharp edges in the clip give sharp edges in the sheet.",
            "Rights: only use animations you made or are allowed to use in your game."
          ]
        },
        {
          "h": "Where clips come from",
          "p": [
            "Most clips come from an animation program: export the animation from Aseprite, Krita, Spine, Blender or After Effects as a GIF or MP4. You can also screen record an animation playing on a plain background. If you have a 3D model instead, the 3D Model to Sprite Sheet tool records it from up to 8 directions with no clip at all."
          ]
        },
        {
          "h": "Remove the background",
          "p": [
            "On a plain background, the tool removes the colour around the character by itself. If some of it is left, open Advanced settings and use \"Pick colour to remove\" on what should go, or \"Pick colour to keep\" on parts of the character that vanish.",
            "For busy or textured backgrounds, turn on the AI cut-out, which finds the character instead of a colour. It needs a one-time download of about 355 MB that your browser keeps, and runs fastest in browsers with WebGPU, such as recent Chrome or Edge.",
            "Once the sheet is made, the editor lets you erase leftover specks or paint back lost detail, frame by frame."
          ]
        },
        {
          "h": "Get a loop that does not jump",
          "p": [
            "A game plays the frames over and over, so the last frame has to lead smoothly into the first. The tool looks for the point where the motion repeats and keeps one full cycle. Watch the preview at real speed before you create the sheet: if the character hitches once per loop, the clip probably holds less than a full cycle, so try a longer one."
          ]
        },
        {
          "h": "Use the sheet in your engine",
          "p": [
            "Every download is made from the same frames, so pick whichever your engine reads."
          ],
          "list": [
            "Godot 4: put the sheet (.png) and the .tres file in the same folder of your project. Add an AnimatedSprite2D, load the .tres into its Sprite Frames and press play.",
            "Unity: import the sheet, set Sprite Mode to Multiple, then slice it in the Sprite Editor with the frame size from the .json file. For pixel art, set Filter Mode to Point and Compression to None.",
            "Phaser and PixiJS: load the sheet with its .json atlas, which lists every frame and the animation.",
            "Anything else: download the separate frames as PNG files in a .zip, or the animated GIF."
          ]
        }
      ]
    },
  },
  {
    slug: 'model-to-sprite-sheet',
    updated: '2026-12-27',
    name: '3D Model to Sprite Sheet',
    short: 'Record a 3D model’s animation as a sprite sheet, from up to 8 directions.',
    peek: 'Frame the model in a live 3D view, pick an animation and record one clean loop, with an optional lighting map.',
    takes: 'GLB, glTF, FBX or OBJ, with textures',
    gives: 'A PNG sheet, normal map, GIF, and Godot, Unity and Phaser files',
    seoTitle: '3D Model to Sprite Sheet: FBX, GLB and Mixamo to sprites',
    description:
      'Free 3D model to sprite sheet tool: open a GLB, FBX or OBJ, including Mixamo, and record it from 1, 4 or 8 directions. Outlines, pixel art and normal maps.',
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
      { q: 'Can I use Mixamo characters and animations in a game I sell?', a: 'Adobe’s Mixamo FAQ says its characters and animations are royalty free for personal, commercial and non-profit projects, and lists making video games as one of those uses. Sprites you record from them can go in your game like any other art.' },
      { q: 'Does it work with models from Blender?', a: 'Yes. In Blender, choose File, Export, glTF 2.0 and save a .glb with Animation ticked. GLB keeps the textures and every action in one file, so it is the most reliable format to bring in.' },
      { q: 'What frame size should I pick?', a: 'Pick the size the character will be on screen, or double it for sharp high resolution displays. 64 to 128 px suits pixel art and small top-down characters; 256 to 512 px suits HD 2D games. You can always record again at another size.' },
    ],
    guide: {
      title: 'From a 3D model to a game-ready sprite sheet',
      intro:
        'Drawing a character by hand from 8 directions, with a dozen frames for every move, takes weeks. Recording a 3D model gives you every angle in minutes, and every frame matches the last. It is the trick behind pre-rendered classics like Donkey Kong Country and Diablo II, and it works just as well for a small indie game today.',
      sections: [
        {
          h: 'Get a model and an animation',
          p: [
            'Any rigged model with an animation works. If you have none, Quaternius, Kenney and Poly Pizza share free animated models under CC0. For human characters, Mixamo is the quickest route: pick a character (or upload your own), choose an animation, and download it as FBX.',
            'Two Mixamo settings save time. Tick "In Place" on walks and runs, so the character does not travel forward. If you forget, turn on "Walk on the spot" here and the tool cancels the movement for you. Download "With Skin", so the character comes with its mesh and textures.',
            'From Blender, export a GLB (File, Export, glTF 2.0) with Animation ticked. GLB keeps textures and every action in one file.',
          ],
        },
        {
          h: 'Choose the view and the directions',
          p: ['Match the camera to how your game is seen. The model turns in 45 degree steps while the camera stays put, so the angle you set applies to every direction.'],
          list: [
            'Side-scrollers and platformers: 1 direction, with the "Right side" view. Flip the sprite in your engine when the character walks left.',
            'Top-down games: 4 or 8 directions, with the camera raised so it looks down on the character.',
            'Isometric games: 8 directions, with the camera raised further and the light coming from one side, so the shape reads clearly at every angle.',
          ],
        },
        {
          h: 'Pick the size and the number of frames',
          p: [
            'Record at the size the character will be on screen, or twice that for sharp high resolution displays. Small sprites, from 32 to 128 px, look best with the pixel art option, which uses fewer colours and crisp edges, and with a 1 or 2 px outline so the character stands out from the background.',
            'Most walks and runs loop well with 8 to 12 frames. Idle animations can use fewer, attacks and spells often need more. Every extra frame makes the sheet bigger, so start small and add frames only where the motion looks choppy. Before you download, check the loop at its real size on a game-like background.',
          ],
        },
        {
          h: 'Use the sheet in Godot, Unity, GameMaker or Phaser',
          p: [
            'Each direction is one row of the sheet, from left to right. The tool also writes a file for your engine, so you do not have to slice anything by hand.',
          ],
          list: [
            'Godot 4: put the sheet (.png) and the .tres file in the root of your project. Add an AnimatedSprite2D, load the .tres into its Sprite Frames, and pick an animation. There is one per direction, named after the model, the clip and the direction, such as runner_run_e.',
            'Unity: import the sheet, set Sprite Mode to Multiple, open the Sprite Editor and choose Slice, Grid By Cell Size, using the frame size from the .json file. Select one row of frames and drag it into the scene to make an animation. For pixel art, set Filter Mode to Point.',
            'GameMaker: create a sprite, open Image, Import Strip Image, and enter the frame width and height and the number of frames in a row. Do this once per direction.',
            'Phaser and PixiJS: load the sheet with its .json atlas. The atlas lists the frames for every direction under "animations", ready to turn into animations in code.',
          ],
        },
        {
          h: 'Light it in 2D with the lighting map',
          p: [
            'Turn on the lighting map and you also get a normal map: a second sheet where each pixel stores which way the surface faces. Godot (with a CanvasTexture) and Unity (with 2D lights and a secondary texture called _NormalMap) use it to light flat sprites as if they were 3D, so a torch or a passing car lights your character from the right side.',
          ],
        },
      ],
    },
  },
  {
    slug: 'sprite-sheet-cutter',
    name: 'Sprite Sheet Cutter',
    short: 'Split a sprite sheet into separate frames and preview the animation.',
    peek: 'Set the columns and rows, check the order in a live preview, then save every frame.',
    takes: 'A sprite sheet image',
    gives: 'Numbered PNG frames in a .zip',
    seoTitle: "Sprite Sheet Cutter: Split a Sprite Sheet Into Frames",
    updated: '2026-12-27',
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
      { q: "My sheet has gaps between the frames. Will it still work?", a: "If the gaps are transparent and the same size everywhere, yes: each frame just gets a little empty border, which engines ignore. If the sheet only has a margin around the outside, the grid will not divide evenly, so crop the margin off first." },
    ],
    guide: {
      "title": "How to split a sprite sheet into frames",
      "intro": "Sprite sheets are everywhere: asset packs, old projects, game jams. Sometimes you need the frames one by one, to fix a single pose, rebuild the sheet at another size or use the animation in a program that wants separate images. This guide covers reading a sheet’s grid and getting clean frames out of it.",
      "sections": [
        {
          "h": "Find the grid",
          "p": [
            "Most sheets are a grid of cells that are all the same size. The tool makes a first guess from the transparent gaps between frames; check it against the grid lines drawn over your sheet.",
            "If the guess is off, count the frames in one row for the columns, and the rows down the side. Asset packs often give the frame size instead, such as 32 by 32 px: divide the sheet’s width by the frame width to get the columns, and its height by the frame height to get the rows. If the numbers do not divide evenly, the tool warns you, which usually means a miscount or a margin around the edge."
          ]
        },
        {
          "h": "Check the order",
          "p": [
            "Frames are read left to right, then top to bottom, the way most engines read them. Play the preview: if the animation looks scrambled, the columns and rows are probably swapped. Set the speed your game will use; most pixel art animations run at 8 to 12 frames per second."
          ]
        },
        {
          "h": "Leave out empty cells",
          "p": [
            "A sheet with 8 frames on a 3 by 3 grid has one empty cell at the end. \"Skip empty frames\" leaves out every fully transparent cell, so the preview and the download hold only real frames. The files are numbered frame_01, frame_02 and so on, so they stay in order in any folder."
          ]
        },
        {
          "h": "What to do with the frames",
          "p": [
            "Once the frames are separate files, they fit almost any workflow."
          ],
          "list": [
            "Fix one pose: open the frame in Aseprite, Krita or Photoshop, change it, and put the sheet back together.",
            "Build an animation from files: Godot’s SpriteFrames editor and GameMaker’s sprite editor can both add frames from a list of images.",
            "Make pixel art bigger: run the frames, or the whole sheet, through the Pixel Art Scaler, which keeps every pixel sharp."
          ]
        }
      ]
    },
  },
  {
    slug: 'image-to-pixel-art',
    name: 'Image to Pixel Art',
    short: 'Turn any photo, render or drawing into pixel art, with a real colour palette.',
    peek: 'Shrinks your image to a pixel grid, picks a palette and can cut out the background, ready for a game.',
    takes: 'PNG, JPG, WebP or GIF',
    gives: 'Pixel art PNG at true size and enlarged, plus the palette',
    seoTitle: "Image to Pixel Art Converter: Turn Photos Into Pixel Art",
    updated: '2026-12-27',
    description:
      'Free image to pixel art converter. Turn a photo, render or drawing into pixel art with a real palette, dithering, background removal and an outline. In your browser.',
    category: 'game-assets',
    icon: Grid2x2,
    keywords: ['pixel art converter', 'photo to pixel art', 'pixelate image', 'pixelator', 'pixel art maker', 'pixel art generator', '8-bit', '16-bit', 'retro', 'palette', 'pico-8', 'game boy', 'dithering', 'sprite'],
    added: '2026-12-15',
    featured: 2.5,
    badge: 'New',
    widget: { kind: 'pixel-art' },
    steps: [
      'Open an image or an animated GIF, or try one of the samples.',
      'Pick the size in pixels and the colours: from the image, or a classic palette like PICO-8 or Game Boy.',
      'Add dithering, an outline or a see-through background if you want a game sprite.',
      'Touch up any pixel by hand with Edit pixels: pencil, eraser, fill, swap a colour, mirror.',
      'Download the PNG enlarged for sharing, at true size for your game, and the palette.',
    ],
    features: [
      ['Real pixel art, not a blur', 'Each pixel is the average of the area it covers, then snapped to a palette, so you get clean blocks of colour.'],
      ['Palettes that look the part', 'Let it pick 4 to 64 colours from your image, or use PICO-8, Game Boy, Sweetie 16, Endesga 32 or 1-bit.'],
      ['Ready for your game', 'Cut out the background, add a one-pixel outline and download at true size, so it drops straight into Godot, Unity or Phaser.'],
      ['The palette as a file', 'Save the colours as a .hex file that Aseprite, Lospec and most pixel editors can load.'],
    ],
    faqs: [
      { q: 'What size should my pixel art be?', a: 'For a character or object in a game, 32 to 64 pixels wide is typical. For a scene or a portrait, 96 to 192 keeps more detail. Smaller sizes look chunkier and more retro.' },
      { q: 'Why does my result look noisy?', a: 'Busy photos have more detail than a tiny grid can hold. Try fewer colours, a smaller size, a little more contrast, or turn dithering off.' },
      { q: 'Can I use it for game sprites?', a: 'Yes. Set Background to Remove for a subject on a plain backdrop, or Remove with AI for photos and busy scenes, add an outline, and download at true size. Then make a sprite sheet from it with the Sprite Sheet Maker or the 3D Model to Sprite Sheet tool.' },
      { q: 'How does the AI background remover work?', a: 'It runs a cut-out model on your own device, in the browser. The model is a one-time download of about 170 MB that your browser keeps, and the Sprite Sheet Maker uses the same one. Your image is never uploaded.' },
      privacyFaq,
      { q: 'Does it work with animated GIFs?', a: 'Yes. Drop in an animated GIF and every frame becomes pixel art with one shared palette, so the colours do not flicker. It plays in the page, and you can download an animated GIF, a sprite sheet or a single frame. GIFs that are already pixel art are rebuilt on their own pixel grid, so they stay crisp. For videos, use the Sprite Sheet Maker.' },
      { q: 'Can I fix pixels by hand?', a: 'Yes. Press Edit pixels above the result to draw with a pencil, erase, fill, swap one colour everywhere or pick colours, with mirror drawing for symmetrical sprites and undo. Your edits stay when you change the colours, contrast or background, and every download includes them.' },
      { q: 'Can I use a classic console palette?', a: 'Yes: PICO-8, Game Boy, Sweetie 16, Endesga 32 and 1-bit black and white are built in. Pick one under Colours and every pixel is matched to it.' },
    ],
    guide: {
      title: 'How to turn an image into pixel art',
      intro: 'Pixel art is a small grid of pixels in a few chosen colours. Turning an image into pixel art means two things: shrinking it to that grid without losing what matters, and limiting the colours to a palette. Both are easy to get wrong with a normal image editor, which blurs as it shrinks and keeps thousands of colours.',
      sections: [
        {
          h: 'Choose the size first',
          p: [
            'The width you pick is the whole design. At 32 pixels a face is a few dots; at 128 you can see the eyes. Start small, look, and go up only when something important disappears. Game characters are usually 16 to 64 pixels tall.',
            'Simple shapes with strong outlines survive best. A busy background does not, so cut it out or crop close before you convert.',
          ],
        },
        {
          h: 'Limit the colours',
          p: [
            'Real pixel art uses a palette: 4 colours for a Game Boy look, 16 for PICO-8, 32 for most modern pixel games. Fewer colours look bolder and more retro. Picking colours from the image keeps the mood of the original, while a classic palette gives you an instant console style.',
          ],
          list: [
            'Game Boy: 4 greens, for a handheld look.',
            'PICO-8 and Sweetie 16: 16 bright colours, great for small games.',
            'Endesga 32: a popular all-round palette for larger scenes.',
            '1-bit: black and white only, best with dithering on.',
          ],
        },
        {
          h: 'Dithering, contrast and outlines',
          p: [
            'Dithering mixes two colours in a checker pattern so the eye sees a third, which smooths gradients like skies when you have few colours. Leave it off for flat, clean sprites.',
            'Raise contrast and saturation a little for photos: small images look washed out otherwise. For game sprites, a dark one-pixel outline helps the character stand out from any background.',
          ],
        },
        {
          h: 'Use it in your game',
          p: [
            'Download the true-size PNG for your engine and let the engine enlarge it with nearest-neighbour filtering, so it stays crisp. In Godot 4 set the default texture filter to Nearest; in Unity set Filter Mode to Point. Use the enlarged PNG for itch.io pages and social posts, where you cannot control the scaling.',
          ],
        },
      ],
    },
  },
  {
    slug: 'pixel-art-scaler',
    name: 'Pixel Art Scaler',
    short: 'Upscale pixel art 2x to 10x and keep every pixel sharp.',
    peek: 'Copies each pixel into a solid block, so edges stay crisp at any size.',
    takes: 'PNG, GIF or any image',
    gives: 'A PNG at 2x to 10x',
    seoTitle: "Pixel Art Scaler: Upscale Pixel Art Without Blur",
    updated: '2026-12-27',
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
      { q: "Can I scale an animated GIF?", a: "Only the first frame of a GIF is used. For an animation, scale its sprite sheet instead: every frame on the sheet is enlarged the same way, and the result stays a working sheet." },
    ],
    guide: {
      "title": "How to scale pixel art without blur",
      "intro": "Pixel art is drawn small on purpose, then shown big. Enlarge it the usual way and the program blends neighbouring pixels to smooth the result, which turns crisp edges into blur. The fix is nearest-neighbour scaling: every pixel becomes a solid square block, so the art keeps its look at any size.",
      "sections": [
        {
          "h": "Why whole numbers matter",
          "p": [
            "Scale by whole numbers: 2x, 3x, 4x and so on. At 4x, every pixel becomes a 4 by 4 block and every block is the same size. At an in-between size such as 2.5x, some pixels become 2 blocks wide and others 3, so lines wobble and curves look lumpy. That is why the tool only offers whole-number scales, from 2x to 10x."
          ]
        },
        {
          "h": "Pick the right scale",
          "p": [
            "Work out the size you need, divide it by the size of the art and round down. A 32 px character that should show at about 128 px needs 4x. For store pages, trailers and social posts, go bigger: many sites shrink images again, and a larger source stays sharper.",
            "Inside your game you often do not need scaled files at all. Keep the art small and let the engine enlarge it with nearest-neighbour filtering. Scaled files are for places you do not control, such as an itch.io page, a Steam capsule or a post."
          ]
        },
        {
          "h": "Keep it crisp in your engine",
          "p": [
            "Each engine has one setting that stops it from smoothing your sprites."
          ],
          "list": [
            "Godot 4: in Project Settings, set Rendering, Textures, Canvas Textures, Default Texture Filter to Nearest.",
            "Unity: on each texture, set Filter Mode to Point (no filter) and Compression to None.",
            "GameMaker: in Game Options for each platform, turn off \"Interpolate colours between pixels\".",
            "Phaser and the web: set pixelArt: true in the Phaser game config, or image-rendering: pixelated in CSS."
          ]
        },
        {
          "h": "Share it without smudges",
          "p": [
            "Save scaled art as PNG, never JPG: JPG blurs hard edges and leaves smudges around them. If a site turns your PNG into a JPG anyway, upload a larger scale, so the damage is small compared to each pixel."
          ]
        }
      ]
    },
  },
  {
    slug: 'app-icon-generator',
    name: 'App Icon Generator',
    short: 'Make every Android, iOS and web icon size from one image.',
    peek: 'Mipmap folders, an Xcode AppIcon set and favicons, all from one square image.',
    takes: 'A square image, 1024 px or more',
    gives: 'Every icon size in a .zip',
    seoTitle: "App Icon Generator: Every Android, iOS and Web Size",
    updated: '2026-12-27',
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
      { q: "Does it make Android adaptive icons?", a: "Not yet. It makes the standard launcher icons (ic_launcher.png in every mipmap size), which every Android version can show. Adaptive icons use separate foreground and background layers; Android Studio’s Image Asset tool can make those from the same 1024 px image." },
    ],
    guide: {
      "title": "Making app icons for a mobile game",
      "intro": "Every store and device wants its own icon size: five for Android launchers, one for Google Play, one for the App Store and a handful for the web. Making them by hand is easy to get slightly wrong. Start from one large image and let the tool make the rest.",
      "sections": [
        {
          "h": "Start with the right image",
          "p": [
            "The icon is the first thing people see on a store page, and they see it small."
          ],
          "list": [
            "Size: square, 1024 by 1024 px or larger. Every icon is made by shrinking it, so nothing is ever enlarged.",
            "One subject: your character’s face or a key item reads better at 48 px than a whole scene.",
            "Little or no text: small words turn into noise at phone sizes.",
            "Room at the edges: phones round off or mask the corners, so keep the important parts away from them, or add padding in the tool."
          ]
        },
        {
          "h": "Fit, fill and background",
          "p": [
            "If your image is not square, \"Fit\" shows all of it with a background around it, and \"Fill\" crops it to a square. A transparent background suits Android launchers and the web. The App Store icon and the Apple touch icon cannot be transparent, so the tool fills those with your background colour."
          ]
        },
        {
          "h": "Where each file goes",
          "p": [
            "The .zip has one folder for Android, one for iOS and one for the web, plus a short readme."
          ],
          "list": [
            "Android Studio: copy the mipmap folders into app/src/main/res/, replacing the ic_launcher.png files there.",
            "Unity: open Player Settings, Android, Icon and assign the icons, or use the 192 px icon for every slot.",
            "Google Play: upload playstore-icon.png (512 by 512 px) on your store listing.",
            "Xcode: drag AppIcon.appiconset into Assets.xcassets. Since Xcode 14, the one 1024 px icon is enough and Xcode makes the smaller sizes.",
            "Websites and itch.io pages: use the favicons, the Apple touch icon and the 192 and 512 px icons from the web folder."
          ]
        },
        {
          "h": "Check it small",
          "p": [
            "Before you publish, look at the 48 px icon next to other apps on a real phone. If you cannot tell what it is at a glance, zoom in on the subject, raise the contrast or simplify, then make the set again."
          ]
        }
      ]
    },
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
    seoTitle: "Image Converter: PNG, JPG and WebP, Free With No Upload",
    updated: '2026-12-27',
    guide: {
      title: "Which format to convert to",
      intro: "Pick by what the picture is and where it is going, not by which format sounds newest.",
      sections: [
        { h: "A quick rule", p: ["Photos that must open anywhere: JPG. Images for your own website: WebP. Logos, screenshots with small text, and pixel art you will keep editing: PNG."] },
        { h: "What happens to your file", p: ["Each image is redrawn and saved as a new file in your browser. Camera details and GPS location are not carried over, and a GIF or animation gives only its first frame."] },
        { h: "Lossless WebP", p: ["In Chrome, setting WebP quality to 100 keeps the pixels of an opaque image exactly. Lower settings give much smaller files but change some pixels."] },
      ],
    },
    steps: [
      'Drop your images on the box, or press "Choose images".',
      'Pick the format you want: PNG, JPG or WebP.',
      'Download each file, or all of them in one .zip.',
    ],
    faqs: [
      { q: "Why is my converted file bigger?", a: "PNG is usually larger than JPG or WebP for photos, because it does not discard detail. Choose WebP or JPG if size matters." },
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
    seoTitle: "Image Compressor: Reduce Image File Size Online Free",
    updated: '2026-12-27',
    guide: {
      title: "Getting a smaller file without it looking worse",
      intro: "Leave Save as on Best, start at 75 percent, and check the parts people look at: faces, text and edges.",
      sections: [
        { h: "What it saved in our test", p: ["In Chrome at 75 percent: JPG photos of 38 to 78 KB came out 45 to 47 percent smaller. PNG screenshots and sprite sheets, saved as WebP, came out 78 to 82 percent smaller, and PNG photos more than 90 percent smaller."] },
        { h: "Why Keep format does little for PNG", p: ["A browser cannot optimise a PNG much. All five of our test PNGs came out larger when saved as PNG again, so the tool kept the originals. Use WebP, or resize the image, when you need a smaller file."] },
        { h: "Still too big?", p: ["Resize first. A picture shown 800 pixels wide does not need to be 4000 pixels wide."] },
      ],
    },
    steps: [
      'Drop your images on the box, or press "Choose images".',
      'Move the quality slider. Lower quality means smaller files; around 75 percent is usually hard to tell apart.',
      'Check the size saved for each file, then download them one by one or in a .zip.',
    ],
    faqs: [
      { q: "How do I get an image under an upload limit such as 100 KB?", a: "Lower the quality until the size shown is under the limit. If it starts to look poor, make the picture smaller with the Image Resizer and compress it again." },
      { q: "Does compressing remove location data?", a: "Files that are re-saved lose their camera and GPS details. A file marked kept original is unchanged and still has them." },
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
    seoTitle: "Image Resizer: Resize Images by Pixels or Percent Online",
    updated: '2026-12-27',
    guide: {
      title: "Choosing the right size",
      intro: "Resize to the largest size the picture will really be shown at. Extra pixels only make the file heavier.",
      sections: [
        { h: "Width, height or both", p: ["Enter one side and the other follows. Enter both with Keep the shape ticked and the picture fits inside that box without stretching or cropping. Untick it to force the exact size."] },
        { h: "What it saved in our test", p: ["Halving the width and height of three JPG photos cut their files by about 70 percent in Chrome, from 38 to 78 KB down to 11 to 22 KB. JPG and WebP files are saved at 90 percent quality."] },
        { h: "Batches", p: ["One setting applies to every file. For a set of mixed portrait and landscape pictures, enter the same number for width and height to limit the longest side."] },
      ],
    },
    steps: [
      'Drop your images on the box, or press "Choose images".',
      'Set the new width or height in pixels, or a percentage. The other side follows to keep the shape.',
      'Download each file, or all of them in one .zip.',
    ],
    faqs: [
      { q: "How do I resize without cropping?", a: "Keep the shape ticked. The tool never cuts off part of the picture." },
      { q: "Can I make a small image bigger?", a: "Yes, but it will look softer because no new detail is added." },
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
    seoTitle: "Color Palette Extractor: Get HEX Codes From an Image",
    updated: '2026-12-27',
    guide: {
      title: "Getting a useful palette",
      intro: "The number of colours changes the result a lot. Start with 8, then lower it for a simple theme or raise it to catch small accents.",
      sections: [
        { h: "Small accents", p: ["Colours are ranked by how much of the picture they cover, so a tiny bright detail can be merged into a larger group. Crop to that area, or raise the count."] },
        { h: "Photos and pixel art", p: ["Each swatch is an average of similar pixels, so it may not match any single pixel. Large pictures are analysed from a copy up to 160 pixels across. Pixel art no bigger than that is not resized, so with enough swatches you get its exact colours."] },
        { h: "The same every time", p: ["The same image with the same count gives the same palette, so you can come back and export it again."] },
      ],
    },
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
      { q: "How do I use the palette in Aseprite?", a: "Download the .gpl file, then load it from the palette menu in Aseprite." },
      { q: "Can I get the colour of one exact pixel?", a: "This tool finds the main colours. For a single pixel, use the eyedropper in your image editor." },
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
      'Convert HEX to RGB, HSL and HSV and copy ready-to-paste Unity and Godot colour values. Free online colour code converter.',
    category: 'colour',
    icon: SwatchBook,
    keywords: ['color converter', 'hex to rgb', 'rgb to hex', 'hsl', 'hsv', 'unity color', 'godot color', 'color picker'],
    added: '2026-11-21',
    featured: 9.5,
    widget: { kind: 'colour-converter' },
    seoTitle: "HEX to RGB Converter: HSL, Unity and Godot Color Codes",
    updated: '2026-12-27',
    guide: {
      title: "Moving a colour between tools",
      intro: "Design tools usually give HEX, CSS often uses RGB or HSL, and game engines use numbers from 0 to 1. Type the value you have and copy the one you need.",
      sections: [
        { h: "Unity", p: ["new Color takes values from 0 to 1, so #c2622d becomes new Color(0.761f, 0.384f, 0.176f). Passing 194 straight into new Color is a common mistake. Use new Color32(194, 98, 45, 255) if you prefer 0 to 255."] },
        { h: "Rounding", p: ["HSL and HSV are shown as whole numbers. Converting them back can shift a channel slightly, so keep the HEX value as your master copy."] },
        { h: "Readable text", p: ["The contrast boxes test your colour as text on white and on black. 4.5 to 1 passes the WCAG AA level for normal text, and 3 to 1 is enough only for large text."] },
      ],
    },
    steps: [
      'Type a colour in any format (#c2622d, rgb(194 98 45), hsl(21 62% 47%)), or use the picker.',
      'Every other format updates as you type.',
      'Press Copy next to the one you need.',
    ],
    faqs: [
      { q: "How do I write a half-transparent colour?", a: "Add two digits to the HEX code, such as #c2622d80, or write rgb(194 98 45 / 50%)." },
      { q: "Can I paste HEX without the #?", a: "Yes. Three, four, six or eight hex digits are accepted on their own." },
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

