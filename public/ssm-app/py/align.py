"""Alignment, cropping and cell fitting for RGBA frames.

Rules that keep a sprite sheet free of jitter:
  * every frame gets the same crop box (never a per-frame bounding box),
  * shifts are whole pixels (no sub-pixel blur, nothing to shimmer),
  * one scale factor for the whole clip.
"""
import numpy as np

from resample import METHODS, resize_rgba

ALIGN_MODES = ("static", "feet", "centroid")
ALPHA_THR = 8          # alpha at or below this counts as empty (ignores faint noise)


# ---------------------------------------------------------------- measurements
def alpha_bbox(frame, thr=ALPHA_THR):
    """(x0, y0, x1, y1) with x1, y1 exclusive, or None if nothing is opaque."""
    mask = frame[..., 3] > thr
    rows = np.flatnonzero(mask.any(axis=1))
    if rows.size == 0:
        return None
    cols = np.flatnonzero(mask.any(axis=0))
    return int(cols[0]), int(rows[0]), int(cols[-1]) + 1, int(rows[-1]) + 1


def lowest_row(frame, thr=ALPHA_THR):
    """Index of the lowest row that has an opaque pixel (the feet), or None."""
    rows = np.flatnonzero((frame[..., 3] > thr).any(axis=1))
    return int(rows[-1]) if rows.size else None


def alpha_centroid(frame):
    """Centre of mass (cx, cy) of the alpha channel, or None if empty."""
    a = frame[..., 3].astype(np.float64)
    total = a.sum()
    if total <= 0:
        return None
    ys, xs = np.indices(a.shape)
    return float((a * xs).sum() / total), float((a * ys).sum() / total)


def frame_anchors(frames):
    """Per-frame anchors: feet row and alpha centroid.  Used by the stability metrics."""
    feet = [lowest_row(f) for f in frames]
    cen = [alpha_centroid(f) for f in frames]
    return dict(feet=[np.nan if v is None else v for v in feet],
                cx=[np.nan if c is None else c[0] for c in cen],
                cy=[np.nan if c is None else c[1] for c in cen])


def union_bbox(frames, margin=2, thr=ALPHA_THR):
    """One box (x0, y0, x1, y1) covering the alpha of every frame plus a margin,
    clipped to the image.  Falls back to the full image if everything is transparent."""
    h, w = frames[0].shape[:2]
    boxes = [b for b in (alpha_bbox(f, thr) for f in frames) if b]
    if not boxes:
        return 0, 0, w, h
    x0 = max(0, min(b[0] for b in boxes) - margin)
    y0 = max(0, min(b[1] for b in boxes) - margin)
    x1 = min(w, max(b[2] for b in boxes) + margin)
    y1 = min(h, max(b[3] for b in boxes) + margin)
    return x0, y0, x1, y1


# ---------------------------------------------------------------- alignment
def _drift_slope(cx):
    """Horizontal drift in pixels per frame, or None if it cannot be told from sway.

    The frames are one loop, so natural sway is periodic with period n.  A plain straight
    line fitted over one period would also eat part of the sway (a sine sampled over one
    period has a non-zero linear component).  So the line is fitted together with the first
    one or two harmonics of the loop, and only the line is called drift.  With fewer than 6
    frames sway and drift cannot be separated, and a plain line is used.
    """
    n = len(cx)
    ok = ~np.isnan(cx)
    m = int(ok.sum())
    if m < 3:
        return None
    t = np.arange(n, dtype=np.float64)
    harmonics = 0 if m < 6 else (1 if m < 9 else 2)
    cols = [np.ones(n), t]
    for k in range(1, harmonics + 1):
        cols += [np.cos(2 * np.pi * k * t / n), np.sin(2 * np.pi * k * t / n)]
    A = np.stack(cols, axis=1)
    coef, *_ = np.linalg.lstsq(A[ok], cx[ok], rcond=None)
    return float(coef[1])


def _offsets(frames, mode):
    n = len(frames)
    if mode == "static":
        return [(0, 0)] * n
    low = np.array([np.nan if (v := lowest_row(f)) is None else v for f in frames])
    if np.isnan(low).all():
        return [(0, 0)] * n
    ref = int(round(float(np.nanmedian(low))))
    dy = [0 if np.isnan(v) else ref - int(v) for v in low]
    dx = [0] * n
    if mode == "centroid":
        cx = np.array([np.nan if (c := alpha_centroid(f)) is None else c[0] for f in frames])
        slope = _drift_slope(cx)
        if slope is not None:
            t = np.arange(n, dtype=np.float64)
            ok = ~np.isnan(cx)
            # remove only the drift (the straight-line part, relative to its own mean)
            dx = [int(round(-slope * (ti - t[ok].mean()))) if o else 0 for ti, o in zip(t, ok)]
    return list(zip(dx, dy))


def _render(frame, dx, dy, box):
    """Draw frame shifted by (dx, dy) into a transparent canvas covering `box`."""
    X0, Y0, X1, Y1 = box
    out = np.zeros((Y1 - Y0, X1 - X0, 4), np.uint8)
    h, w = frame.shape[:2]
    sx0, sx1 = max(0, X0 - dx), min(w, X1 - dx)
    sy0, sy1 = max(0, Y0 - dy), min(h, Y1 - dy)
    if sx1 > sx0 and sy1 > sy0:
        out[sy0 + dy - Y0:sy1 + dy - Y0, sx0 + dx - X0:sx1 + dx - X0] = frame[sy0:sy1, sx0:sx1]
    return out


def align_frames(frames, mode="static", margin=2, thr=ALPHA_THR):
    """Align and crop frames to one common size.  Returns (frames, info).

    static   : same union box for all frames.  Right for a fixed camera and in-place
               cycles, and it keeps the natural motion.
    feet     : each frame is shifted vertically so its lowest opaque row sits on a common
               baseline.  The bottom margin is zero so the feet touch the bottom edge of
               the crop, which makes "pivot at bottom centre" the feet.
    centroid : feet, plus a horizontal shift that removes the drift of the alpha centre
               of mass.  The drift is the straight-line part of the centroid track (detrended),
               so natural sway around it is kept (see _drift_slope).
    """
    if mode not in ALIGN_MODES:
        raise ValueError(f"Unknown align mode '{mode}'. Use one of {ALIGN_MODES}")
    if not frames:
        raise ValueError("no frames")
    h, w = frames[0].shape[:2]
    if any(f.shape[:2] != (h, w) for f in frames):
        raise ValueError("all frames must have the same size")
    offsets = _offsets(frames, mode)

    if mode == "static":
        box = union_bbox(frames, margin, thr)
    else:
        shifted = []
        for f, (dx, dy) in zip(frames, offsets):
            b = alpha_bbox(f, thr)
            if b:
                shifted.append((b[0] + dx, b[1] + dy, b[2] + dx, b[3] + dy))
        if shifted:
            box = (min(b[0] for b in shifted) - margin, min(b[1] for b in shifted) - margin,
                   max(b[2] for b in shifted) + margin, max(b[3] for b in shifted))
        else:
            box = (0, 0, w, h)
    out = [_render(f, dx, dy, box) for f, (dx, dy) in zip(frames, offsets)]
    info = dict(mode=mode, offsets=[list(o) for o in offsets], box=[int(v) for v in box],
                size=[box[2] - box[0], box[3] - box[1]], margin=margin)
    return out, info


def apply_alignment(frames, info):
    """Re-apply an alignment (same shifts, same crop) to other images, e.g. a mask."""
    box = tuple(info["box"])
    return [_render(f, dx, dy, box) for f, (dx, dy) in zip(frames, info["offsets"])]


# ---------------------------------------------------------------- cell fitting
def clip_scale(width, height, cell_w, cell_h):
    """The single scale factor for a clip: largest that fits the cell."""
    return min(cell_w / width, cell_h / height)


def cell_from_height(width, height, cell_height):
    """Cell size for --cell-height: exact scale cell_height / height, width rounded up."""
    return int(np.ceil(width * cell_height / height)), int(cell_height)


def fit_to_cell(frame, cell_w, cell_h, method="lanczos", scale=None,
                premultiplied=True, alpha_threshold=None):
    """Scale a frame and pad it to exactly cell_w x cell_h, pivot at bottom centre.

    Pass the clip's scale (from clip_scale) so every frame uses the same factor.  If scale
    is None it is computed from this frame alone, which is only right for single images.
    """
    if method not in METHODS:
        raise ValueError(f"Unknown resize method '{method}'. Use one of {METHODS}")
    h, w = frame.shape[:2]
    if scale is None:
        scale = clip_scale(w, h, cell_w, cell_h)
    nw = min(cell_w, max(1, int(round(w * scale))))
    nh = min(cell_h, max(1, int(round(h * scale))))
    small = resize_rgba(frame, nw, nh, method, premultiplied=premultiplied,
                        alpha_threshold=alpha_threshold)
    cell = np.zeros((cell_h, cell_w, 4), np.uint8)
    x, y = (cell_w - nw) // 2, cell_h - nh
    cell[y:y + nh, x:x + nw] = small
    return cell


def fit_frames(frames, cell_w, cell_h, method="lanczos", premultiplied=True,
               alpha_threshold=None):
    """Fit a whole clip with ONE scale factor.  Returns (cells, info)."""
    h, w = frames[0].shape[:2]
    if any(f.shape[:2] != (h, w) for f in frames):
        raise ValueError("all frames must have the same size before fitting")
    scale = clip_scale(w, h, cell_w, cell_h)
    cells = [fit_to_cell(f, cell_w, cell_h, method, scale, premultiplied, alpha_threshold)
             for f in frames]
    info = dict(scale=float(scale), method=method, premultiplied=premultiplied,
                alpha_threshold=alpha_threshold, source_size=[w, h],
                scaled_size=[min(cell_w, max(1, int(round(w * scale)))),
                             min(cell_h, max(1, int(round(h * scale))))])
    return cells, info
