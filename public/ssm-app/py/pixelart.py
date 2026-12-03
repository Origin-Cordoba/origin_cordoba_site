"""Pixel-art style: one colour palette for the whole animation, then optional dithering.

Written by hand for the course:
  * median cut       split the colour box with the most spread at its median, n times
  * k-means          refine the palette (a few Lloyd iterations)
  * nearest colour   map every pixel to its closest palette colour
  * ordered dither   add a Bayer threshold pattern before mapping (fixed to the pixel grid,
                     so still parts of the character look the same in every frame)
  * error diffusion  Floyd-Steinberg: push each pixel's rounding error to its neighbours
                     (smoother gradients, but the pattern can shimmer between frames)

The palette is built from ALL frames together.  Building one per frame would let the same
shirt change colour from frame to frame, which flickers when the animation plays.
See-through pixels are never counted, recoloured or given dithering error.
"""
import numpy as np

DITHERS = ("none", "ordered", "diffusion")
PALETTE_SIZES = (4, 8, 16, 32, 64)
ALPHA_CUT = 128


# ---------------------------------------------------------------- palette
def nearest(px, palette, chunk=None):
    """Index of the closest palette colour for every pixel (N x 3)."""
    px = np.asarray(px, np.float32)
    pal = np.asarray(palette, np.float32)
    chunk = chunk or max(1024, 4_000_000 // max(1, len(pal)))     # about 48 MB at a time
    out = np.empty(len(px), np.int32)
    for s in range(0, len(px), chunk):
        d = ((px[s:s + chunk, None, :] - pal[None, :, :]) ** 2).sum(axis=2)
        out[s:s + chunk] = d.argmin(axis=1)
    return out


def median_cut(px, n):
    """Palette of at most n colours by median cut.  Each step splits the box whose widest
    channel holds the most variance (spread times pixel count) at the median."""
    px = np.asarray(px, np.float32)
    if len(px) == 0:
        return np.zeros((1, 3), np.float32)
    uniq = np.unique(px.astype(np.uint8), axis=0)
    if len(uniq) <= n:
        return uniq.astype(np.float32)
    boxes = [px]
    while len(boxes) < n:
        scores = []
        for b in boxes:
            if len(b) < 2:
                scores.append(-1.0)
                continue
            ch = int(np.argmax(b.max(axis=0) - b.min(axis=0)))
            scores.append(float(b[:, ch].var() * len(b)))
        k = int(np.argmax(scores))
        if scores[k] <= 0:
            break
        b = boxes.pop(k)
        ch = int(np.argmax(b.max(axis=0) - b.min(axis=0)))
        b = b[np.argsort(b[:, ch], kind="stable")]
        mid = len(b) // 2
        boxes += [b[:mid], b[mid:]]
    return np.array([b.mean(axis=0) for b in boxes], np.float32)


def kmeans(px, palette, iters=8):
    """Lloyd iterations: move every palette colour to the mean of the pixels it wins."""
    pal = np.asarray(palette, np.float32).copy()
    px = np.asarray(px, np.float32)
    for _ in range(iters):
        idx = nearest(px, pal)
        moved = False
        for j in range(len(pal)):
            sel = px[idx == j]
            if len(sel):
                m = sel.mean(axis=0)
                moved |= bool(np.abs(m - pal[j]).max() > 0.25)
                pal[j] = m
        if not moved:
            break
    return pal


def opaque_pixels(cells, cut=ALPHA_CUT):
    parts = [c[..., :3][c[..., 3] >= cut] for c in cells]
    return np.concatenate(parts) if parts else np.zeros((0, 3), np.uint8)


def build_palette(cells, n=16, sample=60000, seed=0):
    """One palette (k x 3 uint8, k <= n) from the opaque pixels of all frames."""
    if n < 2:
        raise ValueError("the palette needs at least 2 colours")
    px = opaque_pixels(cells)
    if len(px) == 0:
        return np.zeros((1, 3), np.uint8)
    if len(px) > sample:                    # a fixed random sample: fast and repeatable
        px = px[np.random.default_rng(seed).choice(len(px), sample, replace=False)]
    pal = kmeans(px, median_cut(px, n))
    pal = np.unique(np.clip(np.rint(pal), 0, 255).astype(np.uint8), axis=0)
    return pal


# ---------------------------------------------------------------- dithering
def bayer(size=8):
    """Bayer threshold matrix scaled to -0.5 .. 0.5."""
    m = np.array([[0, 2], [3, 1]])
    while m.shape[0] < size:
        m = np.block([[4 * m, 4 * m + 2], [4 * m + 3, 4 * m + 1]])
    return (m + 0.5) / m.size - 0.5


def _spread(palette):
    """Typical distance between neighbouring palette colours: how strong the pattern is."""
    pal = palette.astype(np.float32)
    if len(pal) < 2:
        return 0.0
    d = np.sqrt(((pal[:, None] - pal[None]) ** 2).sum(axis=2))
    np.fill_diagonal(d, np.inf)
    return float(np.median(d.min(axis=1)))


def _diffuse(rgb, solid, pal):
    """Floyd-Steinberg error diffusion over the opaque pixels only (left to right, top to
    bottom).  Error never flows into see-through pixels."""
    h, w = solid.shape
    img = rgb.astype(np.float32).copy()
    idx = np.zeros((h, w), np.int32)
    pal_l = [tuple(map(float, c)) for c in pal]
    for y in range(h):
        row, nxt = img[y], img[y + 1] if y + 1 < h else None
        srow, snxt = solid[y], solid[y + 1] if y + 1 < h else None
        for x in range(w):
            if not srow[x]:
                continue
            r, g, b = (min(255.0, max(0.0, v)) for v in row[x])
            best, bd = 0, 1e18
            for j, (pr, pg, pb) in enumerate(pal_l):
                dd = (r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2
                if dd < bd:
                    best, bd = j, dd
            idx[y, x] = best
            er, eg, eb = r - pal_l[best][0], g - pal_l[best][1], b - pal_l[best][2]
            if x + 1 < w and srow[x + 1]:
                row[x + 1] += (er * 7 / 16, eg * 7 / 16, eb * 7 / 16)
            if nxt is not None:
                if x > 0 and snxt[x - 1]:
                    nxt[x - 1] += (er * 3 / 16, eg * 3 / 16, eb * 3 / 16)
                if snxt[x]:
                    nxt[x] += (er * 5 / 16, eg * 5 / 16, eb * 5 / 16)
                if x + 1 < w and snxt[x + 1]:
                    nxt[x + 1] += (er / 16, eg / 16, eb / 16)
    return idx


def apply_palette(cell, palette, dither="none", strength=1.0):
    """Map one RGBA cell to the palette.  Alpha becomes 0 or 255 (pixel art has no
    half-transparent pixels); see-through pixels end up fully transparent black."""
    if dither not in DITHERS:
        raise ValueError(f"Unknown dither '{dither}'. Use one of {DITHERS}")
    pal = np.asarray(palette, np.uint8)
    h, w = cell.shape[:2]
    solid = cell[..., 3] >= ALPHA_CUT
    rgb = cell[..., :3].astype(np.float32)
    if dither == "diffusion":
        idx = _diffuse(rgb, solid, pal)
    else:
        if dither == "ordered":
            t = bayer(8)
            ys, xs = np.mgrid[0:h, 0:w]
            rgb = rgb + (t[ys % 8, xs % 8] * _spread(pal) * strength)[..., None]
        idx = np.zeros((h, w), np.int32)
        idx[solid] = nearest(rgb[solid], pal)
    out = np.zeros_like(cell)
    out[..., :3] = pal[idx]
    out[..., 3] = np.where(solid, 255, 0)
    out[~solid] = 0
    return out


def quantize_cells(cells, n=16, dither="ordered", palette=None):
    """Pixel-art style for a whole animation.  Returns (cells, palette)."""
    pal = build_palette(cells, n) if palette is None else np.asarray(palette, np.uint8)
    return [apply_palette(c, pal, dither) for c in cells], pal


def to_hex(palette):
    return ["#%02x%02x%02x" % tuple(int(v) for v in c) for c in palette]


def _char_height(rgba):
    rows = np.flatnonzero((rgba[..., 3] >= ALPHA_CUT).any(axis=1))
    return (rows[-1] - rows[0] + 1) if rows.size else rgba.shape[0]


def preview_frames(frames, target_h=None, n=16, dither="ordered", max_side=1280):
    """How cut-out frames will look in pixel-art style, for the page's preview.

    All frames are shrunk by the same amount, so the tallest pose is about target_h
    pixels tall (the sheet's frame height), mapped to one shared palette, then enlarged
    again with whole-pixel blocks (never smoothed) to show crisp pixels at about the
    original size.  Returns (frames, palette)."""
    from resample import resize_rgba
    tallest = max(_char_height(f) for f in frames)
    s = min(1.0, target_h / tallest) if target_h else 1.0
    small = []
    for f in frames:
        h, w = f.shape[:2]
        small.append(f if s >= 1.0 else resize_rgba(f, max(1, round(w * s)), max(1, round(h * s)),
                                                    "area", alpha_threshold=ALPHA_CUT))
    pal = build_palette(small, n)
    side = max(max(q.shape[:2]) for q in small)
    k = max(1, min(int(round(1 / s)), max_side // side))
    out = [np.repeat(np.repeat(apply_palette(q, pal, dither), k, axis=0), k, axis=1) for q in small]
    return out, pal
