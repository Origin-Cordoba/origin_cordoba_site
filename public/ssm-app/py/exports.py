"""Extra download formats, all built from the finished sheet (PNG + its JSON).

  godot_tres(meta, image)    Godot 4 SpriteFrames resource (.tres) for AnimatedSprite2D
  atlas_json(meta, image)    TexturePacker "JSON Hash" atlas, read by Phaser, PixiJS and
                             most engines that accept Aseprite / TexturePacker exports
  animated_gif(cells, fps)   the loop as an animated GIF with a see-through background
  everything_zip(...)        all of the above plus the separate frames and a short guide

Every format is written from the same frame rectangles as the Unity JSON, so they can
never disagree with the PNG.
"""
import io
import json
import zipfile

import numpy as np
from PIL import Image

from pixelart import ALPHA_CUT, build_palette, nearest

GIF_MAX_COLOURS = 255          # one palette entry is kept for "see-through"


def _anim_name(name):
    base = name[:-6] if name.endswith("_sheet") else name
    return base or "default"


def _frame_ms(meta):
    return 1000.0 / float(meta.get("fps") or 10)


def _looping(meta):
    loop = meta.get("loop")
    return True if not isinstance(loop, dict) else bool(loop.get("loops", True))


# ----------------------------------------------------------------- Godot 4
def godot_tres(meta, image, name):
    """SpriteFrames resource.  The texture path is relative, so the .tres works from any
    folder as long as the PNG sits next to it."""
    frames = meta["frames"]
    out = [f'[gd_resource type="SpriteFrames" load_steps={len(frames) + 2} format=3]', "",
           f'[ext_resource type="Texture2D" path="{image}" id="1_sheet"]', ""]
    for k, r in enumerate(frames):
        out += [f'[sub_resource type="AtlasTexture" id="AtlasTexture_{k}"]',
                'atlas = ExtResource("1_sheet")',
                f'region = Rect2({r["x"]}, {r["y"]}, {r["w"]}, {r["h"]})', ""]
    items = ",\n".join('{\n"duration": 1.0,\n"texture": SubResource("AtlasTexture_%d")\n}' % k
                       for k in range(len(frames)))
    fps = round(float(meta.get("fps") or 10), 4)
    out += ["[resource]", "animations = [{", f'"frames": [{items}],',
            f'"loop": {"true" if _looping(meta) else "false"},',
            f'"name": &"{_anim_name(name)}",', f'"speed": {fps}', "}]", ""]
    return "\n".join(out)


# ----------------------------------------------------------------- atlas JSON
def atlas_json(meta, image, name):
    """TexturePacker JSON Hash.  Phaser: this.load.atlas(key, png, json).
    PixiJS: Assets.load(json) then sheet.animations[name]."""
    ms = int(round(_frame_ms(meta)))
    keys, frames = [], {}
    px, py = (meta.get("pivot") or [0.5, 0.0])[:2]
    for k, r in enumerate(meta["frames"]):
        key = f"{name}_{k:02d}.png"
        keys.append(key)
        frames[key] = dict(frame=dict(x=r["x"], y=r["y"], w=r["w"], h=r["h"]),
                           rotated=False, trimmed=False,
                           spriteSourceSize=dict(x=0, y=0, w=r["w"], h=r["h"]),
                           sourceSize=dict(w=r["w"], h=r["h"]),
                           pivot=dict(x=px, y=1.0 - py),        # y measured from the top
                           anchor=dict(x=px, y=1.0 - py),       # PixiJS reads this one
                           duration=ms)
    anim = _anim_name(name)
    data = dict(frames=frames, animations={anim: keys},
                meta=dict(app="Sprite Sheet Maker", version="1.0", image=image,
                          format="RGBA8888", size=dict(w=meta["sheet_w"], h=meta["sheet_h"]),
                          scale="1",
                          frameTags=[dict(name=anim, **{"from": 0}, to=len(keys) - 1,
                                          direction="forward")]))
    return json.dumps(data, indent=2)


# ----------------------------------------------------------------- GIF
def gif_palette(cells):
    """Shared palette for the GIF.  Pixel-art sheets already have few colours and keep
    them exactly; others get the best 255 colours for the whole loop."""
    px = np.concatenate([c[..., :3][c[..., 3] >= ALPHA_CUT] for c in cells]) \
        if cells else np.zeros((0, 3), np.uint8)
    if len(px) == 0:
        return np.zeros((1, 3), np.uint8)
    uniq = np.unique(px, axis=0)
    if len(uniq) <= GIF_MAX_COLOURS:
        return uniq
    return build_palette(cells, GIF_MAX_COLOURS)


def animated_gif(cells, fps, loop=True, scale=1):
    """GIF bytes.  GIF has only on/off transparency, so half see-through edge pixels
    become solid when alpha >= 128 and vanish otherwise.  Each frame clears the last
    (disposal 2) so nothing smears behind the character."""
    if not cells:
        raise ValueError("no frames to write")
    scale = max(1, int(scale))
    pal = gif_palette(cells)
    clear = len(pal)                                   # palette index for see-through
    flat = np.zeros((256, 3), np.uint8)
    flat[:len(pal)] = pal
    flat[clear] = (255, 0, 255) if clear < 256 else flat[clear]
    images = []
    for c in cells:
        solid = c[..., 3] >= ALPHA_CUT
        idx = np.full(c.shape[:2], clear, np.uint8)
        if solid.any():
            idx[solid] = nearest(c[..., :3][solid], pal)
        if scale > 1:
            idx = np.repeat(np.repeat(idx, scale, axis=0), scale, axis=1)
        im = Image.fromarray(idx, "P")
        im.putpalette(flat.reshape(-1).tolist())
        im.info["transparency"] = clear
        images.append(im)
    buf = io.BytesIO()
    ms = int(round(1000.0 / float(fps or 10)))
    images[0].save(buf, "GIF", save_all=True, append_images=images[1:], duration=ms,
                   loop=0 if loop else None, disposal=2, transparency=clear, optimize=False)
    return buf.getvalue()


# ----------------------------------------------------------------- everything
GUIDE = """Sprite Sheet Maker export: {name}
{n} frames, {cw} x {ch} pixels each, {fps} frames per second.

{png}
    The sprite sheet.

{json}
    Unity: set Sprite Mode to Multiple, then Slice > Grid By Cell Size {cw} x {ch}{pad}.

{tres}
    Godot 4: keep it next to the PNG and drag it onto an AnimatedSprite2D's Sprite Frames.

{atlas}
    Phaser: this.load.atlas("{anim}", "{png}", "{atlas}")
    PixiJS: Assets.load("{atlas}"), then use the animation "{anim}".

{gif}
    The loop as an animated GIF (GIF edges are either solid or see-through).

frames/
    Every frame as its own PNG.
{pixel}"""


def everything_zip(sheet_png, meta, name, cells):
    """One ZIP with every format.  sheet_png: bytes of the current PNG."""
    image = f"{name}.png"
    files = {
        image: sheet_png,
        f"{name}.json": json.dumps(meta, indent=2).encode(),
        f"{name}.tres": godot_tres(meta, image, name).encode(),
        f"{name}_atlas.json": atlas_json(meta, image, name).encode(),
        f"{name}.gif": animated_gif(cells, meta.get("fps"), _looping(meta)),
    }
    p = meta.get("padding", 0)
    pixel = meta.get("settings", {}).get("style") == "pixel"
    files["READ ME.txt"] = GUIDE.format(
        name=name, png=image, json=f"{name}.json", tres=f"{name}.tres",
        atlas=f"{name}_atlas.json", gif=f"{name}.gif", anim=_anim_name(name),
        n=meta["frame_count"], cw=meta["cell_w"], ch=meta["cell_h"],
        fps=round(float(meta.get("fps") or 10), 2),
        pad=f", offset {p}, padding {2 * p}" if p else "",
        pixel=("\nPixel art: turn off smoothing so the pixels stay crisp (Unity Filter Mode "
               "Point, Godot texture filter Nearest, Phaser pixelArt: true).\n" if pixel else "")
    ).encode()
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for fn, data in files.items():
            z.writestr(fn, data)
        for k, c in enumerate(cells):
            b = io.BytesIO()
            Image.fromarray(c, "RGBA").save(b, "PNG")
            z.writestr(f"frames/{name}_{k:02d}.png", b.getvalue())
    return buf.getvalue()
