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

# Colours are compared with each channel weighted the way eyes weigh them (green counts most,
# then blue, then red), which picks palettes and matches that look right, not just add up.
WEIGHTS = np.array([1.41, 2.0, 1.73], np.float32)

# Classic palettes (colour lists are facts, free to use; names credit where they come from).
def _pal(s):
    return np.array([[int(h[i:i + 2], 16) for i in (0, 2, 4)] for h in s.split()], np.uint8)

PRESETS = {
    "pico-8": _pal("000000 1d2b53 7e2553 008751 ab5236 5f574f c2c3c7 fff1e8 ff004d ffa300 ffec27 00e436 29adff 83769c ff77a8 ffccaa"),
    "game-boy": _pal("0f380f 306230 8bac0f 9bbc0f"),
    "sweetie-16": _pal("1a1c2c 5d275d b13e53 ef7d57 ffcd75 a7f070 38b764 257179 29366f 3b5dc9 41a6f6 73eff7 f4f4f4 94b0c2 566c86 333c57"),
    "endesga-32": _pal("be4a2f d77643 ead4aa e4a672 b86f50 733e39 3e2731 a22633 e43b44 f77622 feae34 fee761 63c74d 3e8948 265c42 193c3e 124e89 0099db 2ce8f5 ffffff c0cbdc 8b9bb4 5a6988 3a4466 262b44 181425 ff0044 68386c b55088 f6757a e8b796 c28569"),
    "1-bit": _pal("000000 ffffff"),
}


def match(px, palette):
    """Index of the closest palette colour for every pixel, compared the way eyes see."""
    return nearest(np.asarray(px, np.float32) * WEIGHTS, np.asarray(palette, np.float32) * WEIGHTS)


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
    pw = px.astype(np.float32) * WEIGHTS          # pick the palette in the weighted space
    pal = kmeans(pw, median_cut(pw, n)) / WEIGHTS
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
                dd = 2 * (r - pr) ** 2 + 4 * (g - pg) ** 2 + 3 * (b - pb) ** 2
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
        idx[solid] = match(rgb[solid], pal)
    out = np.zeros_like(cell)
    out[..., :3] = pal[idx]
    out[..., 3] = np.where(solid, 255, 0)
    out[~solid] = 0
    return out


def quantize_cells(cells, n=16, dither="ordered", palette=None, preset="auto",
                   boost=True, cleanup=True, edges=True):
    """Pixel-art style for a whole animation.  Returns (cells, palette).

    preset: "auto" picks n colours from the frames, or a name from PRESETS.
    boost: a little more contrast and colour first, so small sprites do not look washed out.
    cleanup: remove lone pixels, so the art looks placed by hand rather than noisy.
    edges: shade the outermost pixels with darker and lighter shades of their own colour,
    lit from the top left (pixel artists call it sel-out)."""
    cells = [boost_cell(c) for c in cells] if boost else cells
    if palette is not None:
        pal = np.asarray(palette, np.uint8)
    elif preset == "source":
        pal = source_palette(cells)
        if pal is None:                     # too many colours to be pixel art: pick 64
            pal = build_palette(cells, 64)
    elif preset and preset != "auto":
        if preset not in PRESETS:
            raise ValueError(f"Unknown palette '{preset}'. Use auto or one of {sorted(PRESETS)}")
        pal = PRESETS[preset]
    else:
        pal = build_palette(cells, n)
    out = []
    for c in cells:
        q = apply_palette(c, pal, dither)
        if cleanup:
            q = cleanup_cell(q)
        if edges:
            q = shade_edges(q, pal)
        out.append(q)
    return out, pal


# ---------------------------------------------------------------- the pixel-art look
def boost_cell(cell, contrast=12, saturation=22):
    """More contrast and colour (each in percent) on the opaque pixels."""
    out = cell.copy()
    rgb = out[..., :3].astype(np.float32)
    lum = (rgb * np.array([0.299, 0.587, 0.114], np.float32)).sum(axis=2, keepdims=True)
    rgb = lum + (rgb - lum) * (1 + saturation / 100)
    rgb = (rgb - 128) * (1 + contrast / 100) + 128
    out[..., :3] = np.clip(rgb, 0, 255).astype(np.uint8)
    return out


def _keys(cell):
    """One number per pixel for its colour, -1 for see-through."""
    k = (cell[..., 0].astype(np.int64) << 16) | (cell[..., 1].astype(np.int64) << 8) | cell[..., 2]
    return np.where(cell[..., 3] >= ALPHA_CUT, k, -1)


def cleanup_cell(cell):
    """Remove lone pixels: an opaque pixel matching none of its four neighbours takes the
    colour 3 or more of them share; a pixel with nothing around it goes."""
    k = _keys(cell)
    pad = np.pad(k, 1, constant_values=-1)
    nb = np.stack([pad[1:-1, :-2], pad[1:-1, 2:], pad[:-2, 1:-1], pad[2:, 1:-1]])   # left right up down
    solid = k >= 0
    lonely = solid & ~(nb == k[None]).any(axis=0)
    out = cell.copy()
    # nothing around it: drop
    alone = lonely & (nb < 0).all(axis=0)
    out[alone] = 0
    # a colour 3 or more neighbours share: take it
    for j in range(4):
        cand = nb[j]
        votes = (nb == cand[None]).sum(axis=0)
        take = lonely & ~alone & (cand >= 0) & (votes >= 3)
        if take.any():
            out[take, 0] = (cand[take] >> 16) & 255
            out[take, 1] = (cand[take] >> 8) & 255
            out[take, 2] = cand[take] & 255
            lonely &= ~take
    return out


def _hue_sat(rgb):
    r, g, b = (float(v) for v in rgb)
    mx, mn = max(r, g, b), min(r, g, b)
    c = mx - mn
    if mx <= 0 or c < 1:
        return 0.0, 0.0
    if mx == r:
        h = ((g - b) / c) % 6
    elif mx == g:
        h = (b - r) / c + 2
    else:
        h = (r - g) / c + 4
    return h * 60 % 360, (c / mx) * min(1.0, mx / 60)   # dark colours count as grey


def _shade(rgb, dark, pal):
    """A darker (cooler) or lighter (warmer) shade of rgb from the palette, in the same colour
    family; None when the palette has no such shade."""
    r, g, b = (float(v) for v in rgb)
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    t = np.array([r * 0.55, g * 0.55, b * 0.6 + 10] if dark else
                 [r + (255 - r) * 0.3 + 6, g + (255 - g) * 0.3, b + (255 - b) * 0.25], np.float32)
    sh, ss = _hue_sat(rgb)
    best, bd = None, 9 * 48 * 48
    for q in pal:
        ql = 0.299 * q[0] + 0.587 * q[1] + 0.114 * q[2]
        if (ql > lum - 8) if dark else (ql < lum + 8):
            continue
        qh, qs = _hue_sat(q)
        if abs(qs - ss) > 0.3:
            continue
        if ss > 0.2 and qs > 0.2 and min(abs(qh - sh), 360 - abs(qh - sh)) > 45:
            continue
        d = float((((t - q.astype(np.float32)) * WEIGHTS) ** 2).sum())
        if d < bd:
            best, bd = q, d
    return best


def shade_edges(cell, pal):
    """Sel-out, lit from the top left: opaque pixels touching see-through on the right or
    below get a darker shade of their own colour, those touching it only on the left or above
    a lighter one."""
    solid = cell[..., 3] >= ALPHA_CUT
    pad = np.pad(solid, 1, constant_values=False)
    left, right, up, down = ~pad[1:-1, :-2], ~pad[1:-1, 2:], ~pad[:-2, 1:-1], ~pad[2:, 1:-1]
    dark = solid & (right | down)
    light = solid & (left | up) & ~dark
    out = cell.copy()
    pal = np.asarray(pal, np.uint8)
    for mask, is_dark in ((dark, True), (light, False)):
        if not mask.any():
            continue
        cols, inv = np.unique(cell[mask][:, :3], axis=0, return_inverse=True)
        repl = cols.copy()
        for j, c in enumerate(cols):
            s = _shade(c, is_dark, pal)
            if s is not None:
                repl[j] = s
        out[mask, :3] = repl[inv.reshape(-1)]
    return out


def to_hex(palette):
    return ["#%02x%02x%02x" % tuple(int(v) for v in c) for c in palette]


def _char_height(rgba):
    rows = np.flatnonzero((rgba[..., 3] >= ALPHA_CUT).any(axis=1))
    return (rows[-1] - rows[0] + 1) if rows.size else rgba.shape[0]


def preview_frames(frames, target_h=None, n=16, dither="ordered", max_side=1280,
                   preset="auto", boost=True, cleanup=True, edges=True):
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
    styled, pal = quantize_cells(small, n, dither, preset=preset, boost=boost, cleanup=cleanup, edges=edges)
    side = max(max(q.shape[:2]) for q in small)
    k = max(1, min(int(round(1 / s)), max_side // side))
    out = [np.repeat(np.repeat(q, k, axis=0), k, axis=1) for q in styled]
    return out, pal


# ---------------------------------------------------------------- clips that are already pixel art
# An enlarged sprite or a recording of a pixel game is a grid of solid blocks, often at an odd
# scale (15.9 screen pixels per art pixel) with soft borders.  Shrinking it by averaging blends
# neighbouring blocks into muddy in-between colours.  Instead: find the grid and read each
# block's colour from its middle, so the art comes back exactly as drawn.

def _changes(rgba, along_x):
    """Positions where the colour changes along one axis.  A soft (blurred) border counts
    once, at its middle, so enlarged art that was smoothed still lines up with its grid."""
    a = rgba.astype(np.int16)
    if not along_x:
        a = a.transpose(1, 0, 2)
    lines = a[:: max(1, a.shape[0] // 160)]
    d = np.abs(np.diff(lines, axis=1)).sum(axis=2) > 60
    pos = []
    for row in d:
        idx = np.flatnonzero(row)
        if idx.size:
            br = np.flatnonzero(np.diff(idx) > 1)
            start = np.concatenate([[0], br + 1])
            end = np.concatenate([br, [idx.size - 1]])
            pos.append((idx[start] + idx[end]) / 2 + 1)
    return np.concatenate(pos) if pos else np.zeros(0)


_SIZES = np.concatenate([np.arange(2, 8, 0.02), np.arange(8, 48, 0.05)])


def _comb(pos):
    """(block size, offset, score): the size whose grid lines up best with the colour changes
    (a comb tried at every size from 2 to 48).  Ordinary pictures score about 0.2 or less."""
    if pos.size < 40:
        return None
    pos = pos[:: max(1, pos.size // 4000)]                 # plenty for a clear answer, and quick
    ang = 2 * np.pi * pos[None, :] / _SIZES[:, None]
    c, s = np.cos(ang).sum(axis=1), np.sin(ang).sum(axis=1)
    score = np.hypot(c, s) / pos.size * (1 + _SIZES / 400)
    k = int(score.argmax())
    p = float(_SIZES[k])
    return p, (np.arctan2(s[k], c[k]) / (2 * np.pi) * p + p) % p, float(score[k])


def _period(pos, floor=0.55):
    r = _comb(pos)
    return (r[0], r[1]) if r and r[2] > floor else None


def _frame_grid(rgba, floor):
    """(sx, sy, ox, oy, w, h, score) for one frame, or None."""
    h, w = rgba.shape[:2]
    px, py = _comb(_changes(rgba, True)), _comb(_changes(rgba, False))
    if not px or not py or min(px[2], py[2]) <= floor:
        return None
    sx, sy = px[0], py[0]
    if abs(sx - sy) / min(sx, sy) > 0.12 or sx < 2.5:
        return None
    # the comb's offset is where block edges fall, which is where the first block starts
    ox = px[1] % sx
    oy = py[1] % sy
    gw, gh = int((w - ox) // sx), int((h - oy) // sy)
    if gw < 8 or gh < 8:
        return None
    return sx, sy, ox, oy, gw, gh, min(px[2], py[2])


def detect_grid(rgba):
    """(sx, sy, ox, oy, w, h) for a frame that is already pixel art, else None."""
    g = _frame_grid(rgba, 0.42)
    return g[:6] if g else None


def detect_clip_grid(frames, samples=5):
    """The pixel grid of a clip that is already pixel art, else None.  A few frames are looked
    at; when most of them show the same grid, a weaker match is enough, which catches GIFs that
    were smoothed or recompressed when they were enlarged."""
    if not frames:
        return None
    if len(frames) < 3:
        return detect_grid(frames[0])
    picks = [frames[int(i)] for i in np.linspace(0, len(frames) - 1, min(samples, len(frames)))]
    found = [g for g in (_frame_grid(f, 0.35) for f in picks) if g]
    if len(found) < max(2, int(np.ceil(len(picks) * 0.6))):
        return None
    size = float(np.median([g[0] for g in found]))
    agree = [g for g in found if abs(g[0] - size) / size <= 0.03]
    if len(agree) < max(2, int(np.ceil(len(picks) * 0.6))):
        return None
    best = max(agree, key=lambda g: g[6])
    return best[:6]


def _key(rgba):
    k = ((rgba[..., 0].astype(np.int32) >> 3) << 10) | ((rgba[..., 1].astype(np.int32) >> 3) << 5) | (rgba[..., 2] >> 3)
    return np.where(rgba[..., 3] >= ALPHA_CUT, k, -1)


def unscale_frames(frames, grid):
    """Every frame at the art's own size.  Each block takes the most common colour among up to
    4 x 4 samples from its middle half; blocks of the same colour (across all frames) then share
    one exact value, and colours one noise step apart become one, so the art keeps its real,
    small palette."""
    sx, sy, ox, oy, gw, gh = grid

    def samples(o, s, n, limit):
        # up to 4 sample positions per block, spread over its middle half
        k = max(1, min(4, int(s * .5)))
        t = (np.arange(k) + .5) / k * .5 + .25
        idx = np.floor(o + np.arange(n)[:, None] * s + t[None, :] * s).astype(np.int64)
        return np.clip(idx, 0, limit - 1)

    h, w = frames[0].shape[:2]
    X, Y = samples(ox, sx, gw, w), samples(oy, sy, gh, h)
    kx, ky = X.shape[1], Y.shape[1]
    wins, keys_all, rgb_all = [], [], []
    for f in frames:
        blk = f[Y[:, None, :, None], X[None, :, None, :]]          # gh, gw, ky, kx, 4
        blk = blk.reshape(gh, gw, ky * kx, 4)
        keys = _key(blk)                                            # gh, gw, n
        same = (keys[..., :, None] == keys[..., None, :]).sum(-1)   # votes for each sample
        pick = same.argmax(-1)
        win = np.take_along_axis(keys, pick[..., None], -1)[..., 0]
        wins.append(win)
        hit = keys == win[..., None]
        keys_all.append(keys[hit])
        rgb_all.append(blk[..., :3][hit].astype(np.float64))
    keys_all = np.concatenate(keys_all)
    rgb_all = np.concatenate(rgb_all)
    ok = keys_all >= 0
    uk, inv, counts = np.unique(keys_all[ok], return_inverse=True, return_counts=True)
    mean = np.stack([np.bincount(inv, rgb_all[ok][:, c], len(uk)) for c in range(3)], 1) / counts[:, None]
    # near-identical colours merge into the more common one
    kept, merged = [], {}
    for i in np.argsort(-counts):
        c = mean[i]
        twin = next((q for q in kept if (((q[1] - c) * WEIGHTS) ** 2).sum() < (14 * 2) ** 2 * 3), None)
        merged[int(uk[i])] = twin[0] if twin else int(uk[i])
        if not twin:
            kept.append((int(uk[i]), c))
    colour = {k: np.clip(np.rint(c), 0, 255).astype(np.uint8) for k, c in kept}
    lut_keys = np.array(list(merged), np.int64)
    lut_rgb = np.array([colour[merged[k]] for k in lut_keys], np.uint8).reshape(-1, 3)
    order = np.argsort(lut_keys)
    lut_keys, lut_rgb = lut_keys[order], lut_rgb[order]
    out = []
    for win in wins:
        o = np.zeros((gh, gw, 4), np.uint8)
        m = win >= 0
        if m.any():
            o[m, :3] = lut_rgb[np.searchsorted(lut_keys, win[m])]
            o[m, 3] = 255
        out.append(o)
    return out


def source_palette(cells, limit=256):
    """The colours the art already uses (all frames), or None if there are too many."""
    px = opaque_pixels(cells)
    if len(px) == 0:
        return None
    pal = np.unique(px.reshape(-1, 3), axis=0)
    return pal if len(pal) <= limit else None
