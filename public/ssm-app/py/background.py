"""Background removal for animation frames.

Three methods share one interface (frames in, boolean foreground masks out):
  flood    - border-connected colour region, for flat backgrounds
  median   - temporal median background model, for static cameras
  grabcut  - colour-seeded GrabCut, fallback for gradients / noisy backgrounds
"""
import cv2
import numpy as np


def _kernel(k):
    return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))


def _border(a):
    return np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]])


def _border_colour(rgb):
    return np.median(_border(rgb), axis=0)


# ---------------------------------------------------------------- methods

def masks_flood(frames, tol=40):
    """Background = pixels close to the border colour AND connected to the border."""
    masks = []
    for f in frames:
        rgb = f[..., :3].astype(np.float32)
        dist = np.linalg.norm(rgb - _border_colour(rgb), axis=2)
        cand = (dist <= tol).astype(np.uint8)
        _, labels = cv2.connectedComponents(cand, connectivity=4)
        edge = np.unique(_border(labels))
        edge = edge[edge != 0]
        masks.append(~np.isin(labels, edge))
    return masks


def masks_median(frames, thresh=35, blur=5):
    """Background = per-pixel temporal median. Foreground = far from it.

    Needs a static camera and a character that moves enough that no pixel is
    covered by it for more than half of the cycle.
    """
    rgb = np.stack([f[..., :3] for f in frames]).astype(np.float32)
    bg = np.median(rgb, axis=0)
    k = (blur | 1, blur | 1)  # force odd kernel; blur also tames GIF dither noise
    bg_s = cv2.GaussianBlur(bg, k, 0)
    return [np.linalg.norm(cv2.GaussianBlur(r, k, 0) - bg_s, axis=2) > thresh
            for r in rgb]


def masks_grabcut(frames, iters=5, margin=0.03, seed_tol=40):
    """GrabCut seeded from border colour: close-to-border = probable background."""
    masks = []
    for f in frames:
        rgb = f[..., :3]
        h, w = rgb.shape[:2]
        dist = np.linalg.norm(rgb.astype(np.float32) - _border_colour(rgb.astype(np.float32)), axis=2)
        m = np.where(dist <= seed_tol, cv2.GC_PR_BGD, cv2.GC_PR_FGD).astype(np.uint8)
        my, mx = max(1, int(h * margin)), max(1, int(w * margin))
        m[:my] = m[-my:] = cv2.GC_BGD
        m[:, :mx] = m[:, -mx:] = cv2.GC_BGD
        if not (m == cv2.GC_PR_FGD).any():          # nothing to cut out
            masks.append(np.zeros((h, w), bool))
            continue
        bgd, fgd = np.zeros((1, 65)), np.zeros((1, 65))
        cv2.setRNGSeed(0)                         # GrabCut starts from random clusters
        cv2.grabCut(cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR), m, None, bgd, fgd,
                    iters, cv2.GC_INIT_WITH_MASK)
        masks.append((m == cv2.GC_FGD) | (m == cv2.GC_PR_FGD))
    return masks


def line_art_mask(frame, bg, ink_tol=60.0, k=None):
    """Silhouette of a line drawing whose fill is the same colour as the paper.

    Ink = pixels clearly different from the paper.  Sketchy lines leave small gaps, so a
    morphological closing (k px, about 0.6 percent of the frame) seals them first; then
    everything the outside paper cannot reach is the character, fill included."""
    rgb = frame[..., :3].astype(np.float32)
    d = np.linalg.norm(rgb - np.asarray(bg, np.float32), axis=2)
    h, w = d.shape
    k = k or (max(3, int(round(0.006 * max(h, w)))) | 1)
    closed = cv2.morphologyEx((d > ink_tol).astype(np.uint8), cv2.MORPH_CLOSE, _kernel(k))
    free = (closed == 0).astype(np.uint8)
    _, lab = cv2.connectedComponents(free, connectivity=4)
    edge = np.unique(_border(lab))
    outside = np.isin(lab, edge[edge != 0]) & free.astype(bool)
    return ~outside


def looks_like_line_art(frame, bg, share=0.4):
    """True when most of the character is paper-coloured: a line drawing on its paper."""
    sil = line_art_mask(frame, bg)
    if sil.sum() < 0.002 * sil.size or sil.mean() > 0.9:
        return False
    d = np.linalg.norm(frame[..., :3].astype(np.float32) - np.asarray(bg, np.float32), axis=2)
    return float((d[sil] <= 22).mean()) > share


def masks_lineart(frames):
    return [line_art_mask(f, _border_colour(f[..., :3].astype(np.float32))) for f in frames]


_clip_cache = {}          # results computed from the whole clip, kept for the clip in use


def _per_clip(name, frames, make):
    """make() once per clip: previews of one frame read the whole clip every time.  The
    entry is only reused for the very same frame list (same first frame object)."""
    key = (name, id(frames[0]), len(frames), frames[0].shape)
    hit = _clip_cache.get(key)
    if hit is not None and hit[0] is frames[0]:
        return hit[1]
    value = make()
    if len(_clip_cache) > 6:
        _clip_cache.clear()
    _clip_cache[key] = (frames[0], value)
    return value


def motion_seeds(frames, change_tol=12, far=None):
    """Where the clip moves.  With a still camera the scenery is identical in every
    frame and only the character changes.  Returns (moving, near): pixels that change
    across the loop, and that area grown by `far` px (about 3 percent of the frame).
    Pixels outside `near` never change and are away from the motion: background."""
    return _per_clip(("seeds", change_tol, far), frames,
                     lambda: _motion_seeds(frames, change_tol, far))


def _motion_seeds(frames, change_tol, far):
    h, w = frames[0].shape[:2]
    far = far or max(8, int(0.03 * max(h, w)))
    lo = frames[0][..., :3].copy()           # running min and max: no stack of the clip
    hi = lo.copy()
    for f in frames[1:]:
        np.minimum(lo, f[..., :3], out=lo)
        np.maximum(hi, f[..., :3], out=hi)
    changes = (hi.astype(np.int16) - lo).max(axis=2) > change_tol
    moving = cv2.morphologyEx(changes.astype(np.uint8), cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))
    near = cv2.dilate(moving, _kernel(2 * far + 1))
    return moving.astype(bool), near.astype(bool)


def static_share(frames, size=256, change_tol=12):
    """Share of the picture that never changes across the frames (fast, downscaled)."""
    if len(frames) < 3:
        return 0.0
    h, w = frames[0].shape[:2]
    s = min(1.0, size / max(h, w))
    small = [cv2.resize(f[..., :3], (max(1, int(w * s)), max(1, int(h * s))),
                        interpolation=cv2.INTER_NEAREST).astype(np.int16) for f in frames]
    st = np.stack(small)
    return float(((st.max(axis=0) - st.min(axis=0)).max(axis=2) <= change_tol).mean())


def modal_plate(frames, bits=5, max_frames=16):
    """Background plate of a still scene: each pixel's most common colour across the
    frames (colours rounded to `bits` per channel so video noise does not split them).
    Returns (plate, support): support is the share of frames showing that colour.
    A long clip is read at up to max_frames evenly spaced frames (the work grows with the
    square of the count)."""
    return _per_clip(("plate", bits, max_frames), frames,
                     lambda: _modal_plate(frames, bits, max_frames))


def _modal_plate(frames, bits, max_frames):
    if len(frames) > max_frames:
        frames = [frames[int(i)] for i in np.linspace(0, len(frames) - 1, max_frames)]
    stack = np.stack([f[..., :3] for f in frames])
    q = (stack >> (8 - bits)).astype(np.int32)
    key = (q[..., 0] << (2 * bits)) | (q[..., 1] << bits) | q[..., 2]
    counts = np.zeros(key.shape, np.int16)
    for j in range(len(frames)):
        counts += key == key[j]
    best = counts.argmax(axis=0)
    plate = np.take_along_axis(stack, best[None, ..., None], axis=0)[0]
    return plate, counts.max(axis=0) / len(frames)


def _grabcut_seeded(f, seeds, iters):
    if not (seeds == cv2.GC_BGD).any() or not np.isin(seeds, (cv2.GC_FGD, cv2.GC_PR_FGD)).any():
        return np.zeros(seeds.shape, bool)
    m = seeds.copy()
    bgd, fgd = np.zeros((1, 65)), np.zeros((1, 65))
    cv2.setRNGSeed(0)
    cv2.grabCut(cv2.cvtColor(np.ascontiguousarray(f[..., :3]), cv2.COLOR_RGB2BGR), m, None,
                bgd, fgd, iters, cv2.GC_INIT_WITH_MASK)
    return (m == cv2.GC_FGD) | (m == cv2.GC_PR_FGD)


def masks_motion(frames, ref=None, iters=4, change_tol=12, plate_tol=40, outlier=0.25):
    """GrabCut seeded by motion instead of colour, for busy but still backgrounds
    (painted scenes, pixel-art levels) where the border colour says nothing.

    Seeds: pixels that move across the loop are probably the character; pixels that
    never change and sit away from the motion are surely background.
    Consistency check: a character keeps roughly the same size through a loop.  A frame
    whose cut-out is more than `outlier` away from the median size is cut again with an
    extra seed: pixels that clearly differ from the background plate (where the plate
    is reliable) are surely the character.  The redo is kept only if it brings the frame
    closer to the others.
    ref holds all frames of the clip when only some are cut out (one-frame previews);
    the check needs the whole clip, so it runs only when all frames are cut out."""
    ref = ref if ref is not None else frames
    moving, near = motion_seeds(ref, change_tol)
    base = np.full(near.shape, cv2.GC_PR_BGD, np.uint8)
    base[~near] = cv2.GC_BGD
    base[moving] = cv2.GC_PR_FGD
    out = [_grabcut_seeded(f, base, iters) for f in frames]
    if len(frames) < 4 or len(frames) != len(ref):
        return out
    area = np.array([m.sum() for m in out], np.float64)
    med = float(np.median(area))
    bad = [k for k, a in enumerate(area) if med > 0 and abs(a - med) > outlier * med]
    if not bad:
        return out
    plate, support = modal_plate(ref)
    reliable = support >= 0.5
    for k in bad:
        f = frames[k]
        diff = np.abs(f[..., :3].astype(np.int16) - plate.astype(np.int16)).max(axis=2) > plate_tol
        diff = cv2.morphologyEx(diff.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8)).astype(bool)
        seeds = base.copy()
        seeds[diff & reliable & near] = cv2.GC_FGD
        redo = _grabcut_seeded(f, seeds, iters)
        if abs(redo.sum() - med) < abs(area[k] - med):
            out[k] = redo
    return out


def _removed_colour(frame, mask):
    """Typical colour of what was removed around the character.  Better than the image
    border for spotting trapped background: borders often hold other scenery."""
    out = ~mask
    if out.sum() < 100:
        return _border_colour(frame[..., :3].astype(np.float32))
    return np.median(frame[..., :3][out].astype(np.float32), axis=0)


METHODS = {"flood": masks_flood, "median": masks_median, "grabcut": masks_grabcut,
           "lineart": masks_lineart, "motion": masks_motion}
MOTION_STATIC_SHARE = 0.5      # auto uses motion when at least half the picture never changes


# ------------------------------------------------------------ refinement

def refine_mask(mask, open_k=3, close_k=5, keep_largest=True, fill_holes=True):
    """Clean one mask: remove specks, close gaps, keep the character, fill holes."""
    m = mask.astype(np.uint8)
    if open_k > 1:
        m = cv2.morphologyEx(m, cv2.MORPH_OPEN, _kernel(open_k))
    if close_k > 1:
        m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, _kernel(close_k))
    if keep_largest:
        n, lab, stats, _ = cv2.connectedComponentsWithStats(m, connectivity=8)
        if n > 1:
            m = (lab == 1 + np.argmax(stats[1:, cv2.CC_STAT_AREA])).astype(np.uint8)
    if fill_holes:
        inv = 1 - m
        _, lab = cv2.connectedComponents(inv, connectivity=4)
        edge = np.unique(_border(lab))
        m = m | (inv & ~np.isin(lab, edge)).astype(np.uint8)
    return m.astype(bool)


SUBJECT_SHARE = 0.25     # a piece at least this share of the biggest one counts as a character
SUBJECT_MIN = 0.001      # ... and at least this share of the picture


def subjects(mask):
    """Boxes (x, y, w, h) of the separate figures in one mask, biggest first.  Small gaps are
    bridged first, so a hand or a sword that is drawn apart still belongs to its body."""
    m = mask.astype(np.uint8)
    if not m.any():
        return []
    r = max(1, int(round(min(m.shape) * 0.01)))
    m = cv2.dilate(m, _kernel(2 * r + 1))
    n, lab, stats, _ = cv2.connectedComponentsWithStats(m, connectivity=8)
    if n <= 1:
        return []
    area = stats[1:, cv2.CC_STAT_AREA]
    big = np.flatnonzero(area >= max(SUBJECT_SHARE * area.max(), SUBJECT_MIN * m.size))
    big = big[np.argsort(-area[big])]
    return [tuple(int(v) for v in stats[1 + k, :4]) for k in big]


def count_subjects(masks):
    """How many characters a clip shows: the most that appear together in at least two of the
    frames looked at (or 15% of them).  Characters overlap and leave the picture in fights, so
    a single frame, or the most common count, says too little."""
    counts = sorted((len(subjects(m)) for m in masks), reverse=True)
    need = max(2, int(np.ceil(len(counts) * 0.15))) if len(counts) > 1 else 1
    return counts[need - 1] if len(counts) >= need else (counts[0] if counts else 0)


def drop_specks(mask, share=0.02):
    """Remove pieces smaller than `share` of the biggest piece."""
    m = mask.astype(np.uint8)
    n, lab, stats, _ = cv2.connectedComponentsWithStats(m, connectivity=8)
    if n <= 2:
        return mask.astype(bool)
    area = stats[1:, cv2.CC_STAT_AREA]
    keep = 1 + np.flatnonzero(area >= share * area.max())
    return np.isin(lab, keep)


def temporal_smooth(masks):
    """Majority vote over previous / current / next mask (cyclic) to cut edge flicker."""
    n = len(masks)
    if n < 3:
        return masks
    return [(masks[i - 1].astype(np.uint8) + masks[i] + masks[(i + 1) % n]) >= 2
            for i in range(n)]


# ------------------------------------------------------------ pocket removal

def _fill_holes(mask):
    inv = (~mask).astype(np.uint8)
    _, lab = cv2.connectedComponents(inv, connectivity=4)
    edge = np.unique(_border(lab))
    return mask | (inv.astype(bool) & ~np.isin(lab, edge))


def remove_pockets(mask, rgb, bg, tol=22, seal=None, big_area=None, local=False):
    """Make enclosed background-coloured pockets transparent again.

    Pockets are bits of background trapped inside the silhouette, such as gaps
    between hair strands or the space between an arm and the body. A pocket is
    removed when its colour matches the background AND either
      - it is big (area >= big_area), so it cannot be a small interior feature, or
      - it lies close to the outer background (<= seal px): it is a thin gap
        that was sealed off, not a deep feature like an eye.
    Other enclosed holes are filled, as before. Returns the new mask.
    local=True also compares each pixel with the background next to the character near
    it (the mean of the removed pixels around it), not only with one colour for the whole
    frame, so pockets on a gradient are found too.
    """
    h, w = mask.shape
    seal = seal if seal is not None else max(4, int(0.015 * min(h, w)))
    big_area = big_area if big_area is not None else max(60, int(0.0004 * h * w))
    sil = _fill_holes(mask)
    depth = cv2.distanceTransform(sil.astype(np.uint8), cv2.DIST_L2, 3)
    rgb_f = rgb[..., :3].astype(np.float32)
    dist = np.linalg.norm(rgb_f - bg, axis=2)
    if local:
        # read close by where enough background is near, further out deep inside the shape
        for r in (max(8, int(0.06 * max(h, w))), max(24, int(0.18 * max(h, w)))):
            near_bg, cnt = _local_background(rgb_f, sil, r)
            d2 = np.linalg.norm(rgb_f - near_bg, axis=2)
            dist = np.minimum(dist, np.where(cnt >= max(12, 0.02 * (2 * r + 1) ** 2), d2, np.inf))
    cand = sil & (dist <= tol)
    n, lab, stats, _ = cv2.connectedComponentsWithStats(cand.astype(np.uint8), connectivity=4)
    out = sil.copy()
    for k in range(1, n):
        x, y, bw, bh, area = stats[k]
        reg = lab[y:y + bh, x:x + bw] == k
        if area >= big_area or depth[y:y + bh, x:x + bw][reg].min() <= seal:
            out[y:y + bh, x:x + bw][reg] = False
    return out


# ------------------------------------------------------------- defringing

def _local_background(rgb_f, keep, r=2):
    """Mean colour of the background pixels (outside the mask) in a (2r+1) square
    around every pixel, and how many there were.  On a flat background this is the
    background colour; on a busy one it is the colour actually next to the edge."""
    out = (~keep).astype(np.float32)
    k = (2 * r + 1, 2 * r + 1)
    cnt = cv2.boxFilter(out, -1, k, normalize=False, borderType=cv2.BORDER_REPLICATE)
    s = cv2.boxFilter(rgb_f * out[..., None], -1, k, normalize=False,
                      borderType=cv2.BORDER_REPLICATE)
    return s / np.maximum(cnt, 1e-6)[..., None], cnt


def _ink_colour(rgb_f, mask, max_luma=90.0):
    """The drawing's outline colour: the median of the darkest 1 percent of the
    character's pixels, or None when the character has no dark outline."""
    px = rgb_f[mask]
    if len(px) < 50:
        return None
    luma = px @ np.array([0.299, 0.587, 0.114], np.float32)
    cut = np.percentile(luma, 1)
    if cut > max_luma:
        return None
    return np.median(px[luma <= cut], axis=0)


def _unmix_edge(rgb_f, B, ys, xs, inner, r=2, min_contrast=30.0, resid_tol=28.0, ink=None):
    """Explain each edge pixel C as a blend  C = a*F + (1-a)*B  of a character colour F
    (one of the solid pixels nearby) and its local background B.

    For every candidate F the blend amount a is the projection of C-B onto F-B, and the
    residual is how far C is from that blend line.  Among the candidates that explain C
    well (residual <= resid_tol) the purest one wins, the one most different from the
    background.  So a plain trouser pixel next to a black outline is explained by the
    trouser colour (a = 1, the outline does not fit it), while a dark-teal pixel next to
    an outline that is itself partly blended is explained by the outline (a = 0.2).
    If nothing fits, the smallest residual is reported and the pixel is left alone.
    ink: the drawing's outline colour, tried as one more candidate everywhere.  Sketchy
    pencil strokes are often semi-transparent all the way through, so no solid outline
    pixel sits next to them.
    Returns (a, residual, F) per edge pixel; residual is inf when there is no candidate."""
    h, w = inner.shape
    C = rgb_f[ys, xs]
    CB = C - B
    best_res = np.full(len(ys), np.inf, np.float32)
    best_a = np.ones(len(ys), np.float32)
    best_F = C.copy()
    best_purity = np.full(len(ys), -1.0, np.float32)     # |F - B| of the winning fit
    offsets = [(dy, dx) for dy in range(-r, r + 1) for dx in range(-r, r + 1) if dy or dx]
    if ink is not None:
        offsets.append(None)
    for off in offsets:
        if off is None:
            F = np.broadcast_to(np.asarray(ink, np.float32), C.shape)
            ok = np.ones(len(ys), bool)
        else:
            dy, dx = off
            yy, xx = ys + dy, xs + dx
            ok = (yy >= 0) & (yy < h) & (xx >= 0) & (xx < w)
            yy, xx = np.clip(yy, 0, h - 1), np.clip(xx, 0, w - 1)
            ok &= inner[yy, xx]
            F = rgb_f[yy, xx]
        FB = F - B
        n2 = (FB * FB).sum(axis=1)
        ok &= n2 > min_contrast ** 2
        a = np.clip((CB * FB).sum(axis=1) / np.maximum(n2, 1e-6), 0.0, 1.0)
        res = np.linalg.norm(CB - a[:, None] * FB, axis=1)
        fit = ok & (res <= resid_tol)
        better = (fit & (n2 > best_purity)) | (ok & (best_purity < 0) & ~fit & (res < best_res))
        best_res[better], best_a[better], best_F[better] = res[better], a[better], F[better]
        best_purity[fit & (n2 > best_purity)] = n2[fit & (n2 > best_purity)]
    return best_a, best_res, best_F


def defringe(frame, mask, bg, band=2, erode=0, fringe_tol=30, margin=60, mode="unmix",
             alpha_cut=0.5, resid_tol=28.0, soft=False, soft_min=0.06):
    """Clean the rim where the character was blended with the background.

    mode="unmix" (default): every edge pixel is treated as a blend of a character colour
      behind it and the background colour next to it (see _unmix_edge).  Pixels that are
      mostly background (blend amount below alpha_cut) are removed; the rest have the
      background tint taken out of their colour (colour decontamination).  Solid outline
      pixels are almost 100 percent character, so they are kept and left unchanged.
      Works when the character and background have similar brightness, where a fixed
      margin cannot tell a blend from a real colour.
    mode="margin": the earlier rule, kept for comparison: peel an edge pixel when it is
      more than `margin` closer to the background colour than its inner neighbours.
    Both also peel edge pixels within fringe_tol of the background colour.
    soft=True (unmix only): instead of keeping or dropping a blended edge pixel, keep it
      partly see-through: its alpha is the blend amount and its colour has the background
      tint removed, so the edge stays smooth on any new background without a halo.
      Pixels below soft_min are dropped.
    Up to `band` passes.  Returns (rgb, mask), or (rgb, mask, alpha 0..1) when soft.
    """
    rgb = frame[..., :3]
    rgb_f = rgb.astype(np.float32)
    bg = np.asarray(bg, np.float32)
    d = np.linalg.norm(rgb_f - bg, axis=2)
    keep = mask.copy()
    k3 = np.ones((3, 3), np.uint8)
    out = rgb_f.copy() if mode == "unmix" else None
    ink = _ink_colour(rgb_f, mask) if mode == "unmix" else None
    alpha = np.ones(mask.shape, np.float32)
    soft = soft and mode == "unmix"
    for _ in range(band):
        inner = cv2.erode(keep.astype(np.uint8), k3).astype(bool)
        edge = keep & ~inner
        if not edge.any():
            break
        if mode == "margin":
            d_in = cv2.dilate(np.where(inner, d, 0).astype(np.float32), k3)
            has_in = cv2.dilate(inner.astype(np.uint8), k3).astype(bool)
            peel = edge & ((d <= fringe_tol) | (has_in & (d < d_in - margin)))
        else:
            Bmap, cnt = _local_background(rgb_f, keep)
            ys, xs = np.nonzero(edge)
            B = np.where((cnt[ys, xs] > 0)[:, None], Bmap[ys, xs], bg)
            a, res, F = _unmix_edge(rgb_f, B, ys, xs, inner, resid_tol=resid_tol, ink=ink)
            near_bg = np.linalg.norm(rgb_f[ys, xs] - B, axis=1) <= fringe_tol
            fits = res <= resid_tol
            drop = near_bg | (fits & (a < (soft_min if soft else alpha_cut)))
            peel = np.zeros_like(edge)
            peel[ys[drop], xs[drop]] = True
            fix = fits & ~drop & (a < 0.98)          # mostly character: remove the tint
            if fix.any():
                cy, cx = ys[fix], xs[fix]
                out[cy, cx] = np.clip(B[fix] + (rgb_f[cy, cx] - B[fix]) / a[fix, None], 0, 255)
                if soft:
                    alpha[cy, cx] = a[fix]
        if not peel.any():
            break
        keep &= ~peel
    if erode > 0:
        keep = cv2.erode(keep.astype(np.uint8), _kernel(2 * erode + 1)).astype(bool)
    if mode == "unmix":
        rgb = np.where(keep[..., None], np.rint(out), rgb_f).astype(np.uint8)
    if soft:
        return rgb, keep, np.where(keep, alpha, 0.0)
    return rgb, keep


def colour_guard(raw, shaped, rgb, tol=30.0, far=70.0, r=3, restore=True, max_steps=40):
    """Check the mask clean-up against the picture.

    Closing gaps and rounding the silhouette work on the shape alone, so they can
    (1) fill a notch of the outline with background pixels, which then show as light
        specks around pixel art and hard-edged drawings, and
    (2) shave off real thin details, such as hair strands or a sword tip.
    This puts the colours back in charge: a pixel the clean-up added is dropped again
    when its colour matches the background next to it (within tol), and a pixel it
    removed comes back when its colour is clearly not background (more than far away)
    and it is joined to the character.  The background colour is read locally, from the
    pixels the method itself removed in a (2r+1) square, so it also works for gradients.
    A pixel only comes back when it is far from that local colour AND from the typical
    removed colour, so the rim of a trapped pocket (which the method could not reach, and
    so has no local reading) stays removed."""
    raw = raw.astype(bool)
    shaped = shaped.astype(bool)
    rgb_f = rgb.astype(np.float32)
    B, cnt = _local_background(rgb_f, raw, r)
    d = np.sqrt(((rgb_f - B) ** 2).sum(axis=2))
    d[cnt < 1] = np.inf                       # no background nearby: cannot judge
    # peel added background-coloured pixels from the outside in, a few layers deep: holes
    # that the clean-up filled on purpose (an eye white the pocket check kept) are inside
    # the character, never touch the see-through area and are left alone
    cand = shaped & ~raw & (d < tol)
    out = shaped.copy()
    for _ in range(4):
        touch = cand & out & (cv2.dilate((~out).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0)
        if not touch.any():
            break
        out &= ~touch
    if restore:
        typical = _removed_colour(rgb, raw)
        d2 = np.sqrt(((rgb_f - typical) ** 2).sum(axis=2))
        d1 = np.where(cnt < 1, np.inf, d)
        back = raw & ~out & (np.minimum(d1, d2) > far)
        if back.any():
            k = _kernel(3)
            grow = out.astype(np.uint8)
            for _ in range(max_steps):        # only pieces joined to the character
                nxt = (cv2.dilate(grow, k) > 0) & (back | out)
                if (nxt == grow.astype(bool)).all():
                    break
                grow = nxt.astype(np.uint8)
            out = grow.astype(bool)
    return out


def smooth_mask(mask, sigma=1.0):
    """Round off stair-steps and notches on the silhouette (0 turns it off)."""
    if sigma <= 0:
        return mask
    return cv2.GaussianBlur(mask.astype(np.float32), (0, 0), sigma) > 0.5


# ------------------------------------------------------------ colour removal

def parse_color(s):
    """'#rrggbb' or 'rrggbb' -> (r, g, b). Raises ValueError otherwise."""
    t = str(s).strip().lstrip("#")
    if len(t) != 6 or any(c not in "0123456789abcdefABCDEF" for c in t):
        raise ValueError(f"Not a valid colour: {s!r} (use #rrggbb)")
    return tuple(int(t[i:i + 2], 16) for i in (0, 2, 4))


def to_hex(rgb):
    return "#%02x%02x%02x" % tuple(int(v) for v in rgb)


def remove_colors(frames, colors, ref_frames=None, tol=30, mode="everywhere",
                  clean_edges=True, keep_colors=None, keep_tol=20):
    """Make every pixel close to a picked colour transparent (eyedropper tool).

    colors:  list of colours ('#rrggbb' strings or (r, g, b) tuples)
    tol:     max RGB distance (0 to 441) counted as "the same colour"
    mode:    'everywhere'  - every matching pixel
             'touching'    - only matching regions that touch the image edge or
                             an already transparent area (leaves same-coloured
                             parts deep inside the character alone)
    clean_edges: also drop and recolour the blended edge pixels left next to the
                 removed colour, so no light fringe remains.
    ref_frames: frames to read colours from (e.g. before deblurring).
    keep_colors / keep_tol: pixels within keep_tol of a keep colour are never
                 removed, even if they also match a removed colour.
    """
    if mode not in ("everywhere", "touching"):
        raise ValueError(f"Unknown colour mode '{mode}'")
    as_rgb = lambda c: parse_color(c) if isinstance(c, str) else tuple(c)
    cols = [as_rgb(c) for c in colors]
    keeps = [as_rgb(c) for c in (keep_colors or [])]
    if not cols:
        return frames
    k3 = np.ones((3, 3), np.uint8)
    out = []
    for i, f in enumerate(frames):
        ref = (ref_frames[i] if ref_frames is not None else f)[..., :3].astype(np.float32)
        alpha = f[..., 3]
        hit = np.zeros(alpha.shape, bool)
        for c in cols:
            hit |= np.linalg.norm(ref - np.array(c, np.float32), axis=2) <= tol
        hit &= alpha > 0
        protect = np.zeros(alpha.shape, bool)
        for c in keeps:
            protect |= np.linalg.norm(ref - np.array(c, np.float32), axis=2) <= keep_tol
        hit &= ~protect
        if mode == "touching":
            seed = cv2.dilate((alpha == 0).astype(np.uint8), k3).astype(bool)
            seed[0, :] = seed[-1, :] = seed[:, 0] = seed[:, -1] = True
            _, lab = cv2.connectedComponents(hit.astype(np.uint8), connectivity=4)
            keep = np.unique(lab[hit & seed])
            hit = np.isin(lab, keep[keep != 0])
        g = f.copy()
        g[hit, 3] = 0
        if clean_edges and hit.any():
            mask = g[..., 3] > 0
            rgb = g[..., :3]
            for c in cols:
                rgb, mask = defringe(np.dstack([rgb, g[..., 3]]), mask,
                                     np.array(c, np.float32))
            mask |= protect & (alpha > 0)          # kept colours always survive
            g = np.dstack([rgb, mask.astype(np.uint8) * 255])
        out.append(g)
    return out


def apply_keep(frames, keep_colors, ref_frames=None, keep_tol=30, reach=2):
    """Final rule: pixels of a kept colour stay opaque, whatever removed them.

    Brings back pixels near a kept colour that background removal, hole filling,
    halo peeling or colour removal made transparent, as long as they connect to
    the character (within `reach` px of an opaque pixel). If the kept colour
    looks like the background, regions touching the image border are skipped so
    the whole background does not come back.
    """
    keeps = [parse_color(c) if isinstance(c, str) else tuple(c) for c in (keep_colors or [])]
    if not keeps:
        return frames
    k = np.ones((2 * reach + 1, 2 * reach + 1), np.uint8)
    out = []
    for i, f in enumerate(frames):
        ref = (ref_frames[i] if ref_frames is not None else f)[..., :3].astype(np.float32)
        bg = _border_colour(ref)
        near = cv2.dilate((f[..., 3] > 0).astype(np.uint8), k).astype(bool)
        restore = np.zeros(f.shape[:2], bool)
        for c in keeps:
            cand = np.linalg.norm(ref - np.array(c, np.float32), axis=2) <= keep_tol
            _, lab = cv2.connectedComponents(cand.astype(np.uint8), connectivity=8)
            hit = np.unique(lab[cand & near])
            hit = hit[hit != 0]
            if np.linalg.norm(np.array(c, np.float32) - bg) <= keep_tol + 40:
                hit = np.setdiff1d(hit, np.unique(_border(lab)))   # looks like the background
            restore |= np.isin(lab, hit)
        g = f.copy()
        g[restore, 3] = 255
        out.append(g)
    return out


# ------------------------------------------------------------ entry points

def apply_masks(frames, masks, feather=0):
    """Write masks into the alpha channel: outside the mask 0, inside the frame's own alpha
    (255 for opaque clips, the soft value for soft edges).  feather > 0 blurs the edge."""
    out = []
    for f, m in zip(frames, masks):
        a = np.where(m, f[..., 3], 0).astype(np.uint8)       # keeps soft edges and source alpha
        if feather > 0:
            a = cv2.GaussianBlur(a, (feather | 1, feather | 1), 0)
        g = f.copy()
        g[..., 3] = a
        out.append(g)
    return out


def _plain_border(rgb, share=0.6):
    """True when most of the border is one colour, even if the character touches the edge
    (feet on the bottom, hair at the top): then the background is plain."""
    q = (_border(rgb).astype(np.int32) >> 4)
    keys = (q[:, 0] << 8) | (q[:, 1] << 4) | q[:, 2]
    _, counts = np.unique(keys, return_counts=True)
    return counts.max() / len(keys) >= share


def choose_method(frames):
    if any(f[..., 3].min() < 255 for f in frames):
        return "existing"
    rgb = frames[0][..., :3].astype(np.float32)
    if _border(rgb).std(axis=0).mean() >= 12 and not _plain_border(rgb):
        return "motion" if static_share(frames) >= MOTION_STATIC_SHARE else "grabcut"
    return "lineart" if looks_like_line_art(frames[0], _border_colour(rgb)) else "flood"


def remove_background(frames, method="auto", refine=True, smooth=False,
                      feather=0, fringe=True, pockets=True, edge_smooth=1.0, ref_frames=None,
                      soft=False, keep="one", **kw):
    """Return (rgba_frames, masks, method_used).

    keep: "one" keeps the main character (stray leftovers go); "all" keeps every character
    (two fighters, a crowd), dropping only specks.

    ref_frames: the whole clip, when `frames` is only part of it (the page's preview
    cuts out one frame).  Auto decides from it and the motion method reads it."""
    ref = ref_frames if ref_frames is not None else frames
    if method == "auto":
        method = choose_method(ref)
    ai_model = kw.pop("ai_model", "auto")
    if method == "existing":
        masks = [f[..., 3] > 127 for f in frames]
    elif method == "motion":
        masks = masks_motion(frames, ref=ref, **kw)
    elif method == "ai":
        from ai_cutout import masks_ai
        masks = masks_ai(frames, ref=ref, model=ai_model)
    elif method in METHODS:
        masks = METHODS[method](frames, **kw)
    else:
        raise ValueError(f"Unknown method '{method}'")
    # line art: enclosed paper is fill.  AI: the network already decided about holes,
    # and the typical removed colour of a painted scene says nothing about a pocket
    trapped = pockets and method not in ("existing", "lineart", "ai")
    raw = [m.copy() for m in masks]
    if refine and method == "ai":
        # several pieces may be the character (an ear, a raised hand), so only specks go
        masks = [drop_specks(refine_mask(m, keep_largest=False, fill_holes=False)) for m in masks]
    elif refine and keep == "all":
        masks = [drop_specks(refine_mask(m, keep_largest=False, fill_holes=not trapped)) for m in masks]
    elif refine:
        masks = [refine_mask(m, fill_holes=not trapped) for m in masks]
    if trapped:
        masks = [remove_pockets(m, f[..., :3], _removed_colour(f, m), local=True)
                 for m, f in zip(masks, frames)]
    if edge_smooth > 0 and method != "existing":
        masks = [smooth_mask(m, edge_smooth) for m in masks]
    if smooth:
        masks = temporal_smooth(masks)
    if method in ("flood", "lineart", "median"):
        # only where the background is one flat colour: there "looks like the background"
        # is reliable.  On a busy scene the colours next to the edge are too mixed to judge
        masks = [colour_guard(r, m, f[..., :3]) for r, m, f in zip(raw, masks, frames)]
    frames, masks = apply_background(frames, masks,
                                     fringe=fringe and method != "existing",
                                     edge_smooth=0.0 if method == "existing" else edge_smooth,
                                     soft=soft, keep_detail=method in ("flood", "lineart", "median"))
    return apply_masks(frames, masks, feather), masks, method


def apply_background(frames, masks, ref_frames=None, fringe=True, edge_smooth=0.0, soft=False,
                     keep_detail=False):
    """Remove the halo under the given masks. Returns (frames, masks).

    The masks come back slightly eroded when fringe is on.
    ref_frames: frames used to read the background colour (e.g. before
    deblurring). Lets segmentation and restoration be done in separate steps.
    """
    if not fringe:
        return frames, masks
    ref_frames = ref_frames if ref_frames is not None else frames
    out, new_masks = [], []
    for f, m, r in zip(frames, masks, ref_frames):
        bg = _border_colour(r[..., :3].astype(np.float32))
        res = defringe(f, m, bg, soft=soft)
        rgb, m2 = res[0], res[1]
        # peeling is pixel-wise, so smooth again, but only by removing pixels: filling a
        # notch here would bring back an original pixel that still has the background tint
        sm = smooth_mask(m2, edge_smooth) & m2
        if keep_detail:                       # corners of pixel blocks, strand tips
            sm = colour_guard(m2, sm, f[..., :3])
        m2 = sm
        a = f[..., 3]
        if soft:
            a = np.minimum(a, np.rint(res[2] * 255)).astype(np.uint8)
        out.append(np.dstack([rgb, a]))
        new_masks.append(m2)
    return out, new_masks
