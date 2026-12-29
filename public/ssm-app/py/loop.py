"""Loop detection, trimming to one cycle, and even frame sampling."""
import warnings
import weakref

import cv2
import numpy as np


def _features(frame, size):
    """Premultiplied RGBA, area-downscaled so the longest side is `size`, flattened."""
    h, w = frame.shape[:2]
    s = size / max(h, w)
    nw, nh = max(1, round(w * s)), max(1, round(h * s))
    if int(frame[..., 3].min()) == 255:
        # opaque: premultiplying changes nothing, so shrink the 8-bit picture first (fast)
        small = cv2.resize(frame, (nw, nh), interpolation=cv2.INTER_AREA)
        return (small.astype(np.float64) / 255.0).ravel()
    f = frame.astype(np.float32) / 255.0
    f[..., :3] *= f[..., 3:4]
    return cv2.resize(f, (nw, nh), interpolation=cv2.INTER_AREA).astype(np.float64).ravel()


_last_matrix = None       # (weak refs to the frames, size, D): count_repeats and the loop
                          # search share it; weak, so an old clip's frames can be freed


def frame_distance_matrix(frames, size=64):
    """Pairwise mean squared error between frames (0..1 scale, symmetric, zero diagonal)."""
    global _last_matrix
    if _last_matrix is not None and _last_matrix[1] == size:
        refs = _last_matrix[0]
        known = {id(r()): k for k, r in enumerate(refs) if r() is not None}
        idx = [known.get(id(f)) for f in frames]
        if None not in idx and all(refs[k]() is f for k, f in zip(idx, frames)):
            return _last_matrix[2][np.ix_(idx, idx)]       # the same frames again, or some of them
    X = np.stack([_features(f, size) for f in frames])
    sq = (X * X).sum(axis=1)
    D = (sq[:, None] + sq[None, :] - 2.0 * X @ X.T) / X.shape[1]
    D = np.clip(D, 0.0, None)
    np.fill_diagonal(D, 0.0)
    D = (D + D.T) / 2
    _last_matrix = ([weakref.ref(f) for f in frames], size, D)
    return D


def _whole_clip(D, n):
    """The clip is used as one cycle.  Confidence compares the wrap step (last -> first)
    with the typical step between neighbours: a clean loop has a wrap step that looks
    like any other step; a non-looping clip has a big jump."""
    eps = 1e-4
    if n < 2:
        return dict(start=0, period=n, seam_error=0.0, confidence=0.0, step_error=0.0,
                    kind="whole_clip", n_frames=n, n_cycles=1, dropped_tail=0)
    seam = float(D[n - 1, 0])
    step = float(np.median(np.diagonal(D, 1)))
    q = seam / max(step, eps) if seam > eps else 1.0
    conf = 1.0 / (1.0 + max(0.0, q - 1.0))
    return dict(start=0, period=n, seam_error=seam, confidence=float(conf),
                step_error=step, kind="whole_clip", n_frames=n, n_cycles=1, dropped_tail=0)


REPEAT_RATIO = 0.15   # a shorter loop must repeat almost exactly, relative to normal motion


def detect_loop(frames, size=64, min_confidence=0.6, repeat_ratio=REPEAT_RATIO):
    """Find one animation cycle.

    Score each period p by s(p) = mean of D[i][i+p].  The smallest p where s has a local
    minimum that dips well below the hill before it is the period.  This copes with
      * clips with several cycles (s dips at p, 2p, 3p, the smallest wins),
      * a last frame that duplicates the first (s dips at p = n - 1, one pair only),
      * no clear period (whole clip, low confidence).

    A period is only accepted when frames really repeat: s(p) must be below repeat_ratio
    times a typical step between neighbouring frames (holds ignored).  The two halves of
    a walk or run cycle look alike from the side (the legs swap) but are not repeats;
    they score 0.35 or more against a typical step, true repeats score close to 0.

    Returns dict(start, period, seam_error, confidence, ...).  The cycle is
    frames[start : start + period].
    """
    n = len(frames)
    if n == 0:
        raise ValueError("no frames")
    return _detect(frame_distance_matrix(frames, size), n, min_confidence, repeat_ratio)


def _detect(D, n, min_confidence=0.6, repeat_ratio=REPEAT_RATIO):
    """detect_loop on a ready distance matrix."""
    if n < 4:
        return _whole_clip(D, n)
    s = _period_scores(D, n)
    typical = _typical_step(D)
    for p in range(2, n):
        if not (s[p] <= s[p - 1] and s[p] <= s[p + 1]):
            continue
        if s[p] > repeat_ratio * typical:
            continue
        hill = s[1:p].max()
        if hill <= 1e-9:
            continue
        conf = 1.0 - s[p] / hill
        if conf < min_confidence:
            continue
        seams = np.diagonal(D, p)
        start = int(np.argmax(seams <= seams.min() * 1.1 + 1e-9))   # earliest good start
        return dict(start=start, period=p, seam_error=float(seams[start]),
                    confidence=float(conf), step_error=float(np.median(np.diagonal(D, 1))),
                    kind="period", n_frames=n, n_cycles=n // p,
                    dropped_tail=n - (start + p))
    return _whole_clip(D, n)


def _period_scores(D, n):
    s = np.full(n + 1, np.inf)
    for p in range(1, n):
        s[p] = np.diagonal(D, p).mean()
    return s


def _typical_step(D):
    steps = np.diagonal(D, 1)
    moving = steps[steps > hold_tolerance(D)]
    return float(np.median(moving if moving.size else steps)) if steps.size else 0.0


# ------------------------------------------------------------------ harder clips
# Two kinds of clip defeat detect_loop although they do loop:
#   * a character that walks across the picture: the poses repeat, but never in the same
#     place, so whole frames never match.  The frames are compared again with the
#     character cut out roughly and lined up (plain backgrounds only).
#   * a cycle that is not a whole number of frames long, which is normal for video: a
#     0.96 s walk read at 15 frames per second lasts 14.4 frames, so frames only repeat
#     exactly after 5 cycles (72 frames), or never.  Every frame then sits at its own point
#     ("phase") of the cycle, and putting all frames in phase order builds one smooth
#     cycle from all of them ("folding").  The cycle length is the one whose folded order
#     is smoothest: a wrong length mixes frames from different parts of the motion.

FOLD_MIN_CYCLES = 1.8      # folding needs the motion to repeat at least about twice
FOLD_MAX_STEP = 0.5        # folded neighbours must be this close (share of a normal step)


def find_loop(frames, size=64):
    """detect_loop, then the two fallbacks above when it finds no clean cycle, or when its
    cycle holds several shorter ones.

    Returns the loop dict.  A folded loop has kind="folded", start=0, period=n (every frame
    is used), cycle_frames=P (the true cycle length in frames, not a whole number),
    and "_order" / "_phases": the frames in phase order and their phase (0..1)."""
    n = len(frames)
    if n == 0:
        raise ValueError("no frames")
    D = frame_distance_matrix(frames, size)
    loop = _detect(D, n)
    loop["compared"] = "frames"
    if loop["kind"] == "period" and loop["period"] < 6:
        return loop                         # short exact loop: nothing shorter inside it
    compared = "frames"
    if loop["kind"] != "period":
        Dc = _subject_distances(frames, size)
        if Dc is not None:
            alt = _detect(Dc, n)
            if alt["kind"] == "period":
                alt["compared"] = "subject"
                return alt
            D, compared = Dc, "subject"     # fold the lined-up character, if at all
    if loop["kind"] == "period":
        # an exact cycle may hold a whole number of shorter cycles that are not a whole
        # number of frames long (video): fold the frames of that one exact cycle, which
        # holds no copies of a pose that could make a wrong length look smooth
        a, p = loop["start"], loop["period"]
        fold = _find_fold(D[a:a + p, a:a + p], p, parts=range(2, p // 3 + 1))
        if fold is None:
            return loop
        fold.update(start=a, n_frames=n, dropped_tail=n - (a + p), compared=compared,
                    _order=[a + i for i in fold["_order"]])
        return fold
    fold = _find_fold(D, n)
    if fold is None:
        return loop
    P = fold["cycle_frames"]
    if abs(P - round(P)) <= 0.05:
        # a whole number of frames after all (frames repeat, but not exactly, e.g. a
        # shaky or noisy background): one plain cycle is simpler than the folded frames
        p = int(round(P))
        return dict(start=0, period=p, seam_error=float(D[p - 1, 0]),
                    confidence=fold["confidence"], step_error=fold["step_error"],
                    kind="period", n_frames=n, n_cycles=n // p, dropped_tail=n - p,
                    compared=compared)
    fold["compared"] = compared
    return fold


def _fold(n, P):
    phase = (np.arange(n, dtype=np.float64) / P) % 1.0
    order = np.argsort(phase, kind="stable")
    return order, phase[order]


def _fold_step(D, order):
    """Mean distance between neighbours in folded order (the last one wraps to the first)."""
    return float(D[order, np.roll(order, -1)].mean())


def _find_fold(D, n, parts=None):
    """The folded loop, or None.  parts: try only cycle lengths of n / k for these k (the
    frames are one exact cycle, so a shorter cycle fits it a whole number of times)."""
    if n < 8:
        return None
    typical = _typical_step(D)
    if typical <= 1e-9:
        return None
    s = _period_scores(D, n)
    top = int(n / FOLD_MIN_CYCLES)
    cand = set()
    if parts is not None:
        for k in parts:
            c = n / k
            cand.update(np.round(np.arange(c - 0.3, c + 0.3001, 0.02), 3).tolist())
    else:
        # around the first clear dips of s, and whole fractions of them
        dips = [p for p in range(3, min(n - 1, top * 3) + 1)
                if s[p] <= s[p - 1] and s[p] <= s[p + 1] and s[p] < 0.7 * typical][:6]
        for p in dips:
            for j in range(1, 7):
                c = p / j
                cand.update(np.round(np.arange(c - 1.0, c + 1.0001, 0.02), 3).tolist())
    cand = sorted(c for c in cand if 3.0 <= c <= top)
    if not cand:
        return None
    score = {c: _fold_step(D, _fold(n, c)[0]) for c in cand}
    best = min(score, key=score.get)
    # a sub-multiple that folds almost as smoothly is the real cycle (the best one may hold
    # two cycles when the clip is noisy)
    step = score[best]
    for m in (3, 2):
        c = best / m
        if c < 3.0:
            continue
        sub_step, sub = min((_fold_step(D, _fold(n, x)[0]), x)
                            for x in np.round(np.arange(c - 0.3, c + 0.3001, 0.02), 3) if x >= 3.0)
        if sub_step <= 1.2 * step:
            best, step = float(sub), sub_step
            break
    if step > FOLD_MAX_STEP * typical:
        return None
    order, phases = _fold(n, best)
    return dict(start=0, period=n, cycle_frames=float(best), cycles=float(n / best),
                confidence=float(1.0 - step / typical), seam_error=None,
                step_error=float(step), kind="folded", n_frames=n,
                n_cycles=int(n // best), dropped_tail=0,
                _order=order.tolist(), _phases=phases.tolist())


def _subject_distances(frames, size, scan=160, drift=0.1):
    """Distances between frames with the character roughly cut out and lined up (its box
    bottom-centre), for a character crossing a plain background.  None when the background
    is not plain, or the character does not travel (then lining up adds nothing)."""
    n = len(frames)
    if n < 4:
        return None
    h, w = frames[0].shape[:2]
    k = min(1.0, scan / max(h, w))
    sw, sh = max(1, round(w * k)), max(1, round(h * k))
    small = [cv2.resize(f, (sw, sh), interpolation=cv2.INTER_AREA) for f in frames]
    masks = []
    for f in small:
        if int(f[..., 3].min()) < 255:
            m = f[..., 3] > 127
        else:
            rgb = f[..., :3].astype(np.float32)
            edge = np.concatenate([rgb[0], rgb[-1], rgb[:, 0], rgb[:, -1]])
            bg = np.median(edge, axis=0)
            if (np.linalg.norm(edge - bg, axis=1) <= 30).mean() < 0.6:
                return None                     # busy background: cannot cut out this way
            m = np.linalg.norm(rgb - bg, axis=2) > 40
        m = cv2.morphologyEx(m.astype(np.uint8), cv2.MORPH_OPEN, np.ones((2, 2), np.uint8)) > 0
        masks.append(m)
    boxes = []
    for m in masks:
        ys, xs = np.nonzero(m)
        if not len(xs):
            return None
        boxes.append((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
    cx = np.array([(b[0] + b[2]) / 2 for b in boxes])
    if cx.max() - cx.min() < drift * sw:
        return None
    bw = max(b[2] - b[0] for b in boxes) + 2
    bh = max(b[3] - b[1] for b in boxes) + 2
    crops = []
    for f, m, b in zip(small, masks, boxes):
        c = np.zeros((bh, bw, 4), np.uint8)
        x0 = int(round((b[0] + b[2]) / 2 - bw / 2))
        y0 = b[3] - bh
        sx0, sy0 = max(0, x0), max(0, y0)
        sx1, sy1 = min(sw, x0 + bw), min(sh, y0 + bh)
        if sx1 > sx0 and sy1 > sy0:
            part = f[sy0:sy1, sx0:sx1].copy()
            part[..., 3] = np.where(m[sy0:sy1, sx0:sx1], 255, 0)
            c[sy0 - y0:sy1 - y0, sx0 - x0:sx1 - x0] = part
        crops.append(c)
    return frame_distance_matrix(crops, size)


def trim_to_cycle(frames, durations, loop):
    """Return (frames, durations_ms) for exactly one cycle.  A duplicated end frame is
    outside [start, start + period) so it is dropped.  A folded loop returns every frame
    in phase order; together they last one cycle."""
    if loop.get("_order"):
        order = loop["_order"]
        cycle_ms = loop["cycle_frames"] * float(sum(durations)) / max(1, len(durations))
        return [frames[i] for i in order], [cycle_ms / len(order)] * len(order)
    a, b = loop["start"], loop["start"] + loop["period"]
    return list(frames[a:b]), list(durations[a:b])


def sample_indices(length, n):
    """round(k * L / n) for k = 0..n-1 (halves round up).  Frame 0 is in, the end is out."""
    if n < 1:
        raise ValueError("need at least 1 frame")
    if n > length:
        warnings.warn(f"asked for {n} frames but the cycle only has {length}; using {length}",
                      UserWarning, stacklevel=2)
        n = length
    return [int(np.floor(k * length / n + 0.5)) for k in range(n)]


def sample_frames(frames, n, phases=None):
    """Return (selected_frames, indices).  With phases (a folded cycle, sorted, 0..1) the
    frames closest to evenly spaced points of the cycle are taken, so the steps between
    them stay even even where the folded frames are not."""
    idx = sample_indices(len(frames), n)
    if phases is not None and len(phases) == len(frames) and len(idx) > 1:
        ph = np.asarray(phases, np.float64)
        targets = (ph[0] + np.arange(len(idx)) / len(idx)) % 1.0
        dist = np.abs(ph[None, :] - targets[:, None])
        dist = np.minimum(dist, 1.0 - dist)               # around the cycle
        near = [int(v) for v in dist.argmin(axis=1)]
        if len(set(near)) == len(near):                   # no frame twice
            idx = near
    return [frames[i] for i in idx], idx


def playback_fps(n_frames, durations_ms):
    """n / cycle duration in seconds."""
    total = float(sum(durations_ms))
    if total <= 0:
        raise ValueError("cycle duration must be positive")
    return n_frames / (total / 1000.0)


def hold_tolerance(D):
    """Largest frame distance still counted as 'the same picture'.

    A fixed 1e-5 only matches bit-identical frames.  Videos re-encoded from a low-fps
    source keep a little noise on every repeat, so the limit is relative: 1 percent of
    a typical real step (the 90th percentile of the neighbour distances), never below
    1e-5.  Held poses sit far below that and real motion far above it."""
    steps = np.diagonal(D, 1)
    return max(1e-5, 0.01 * float(np.percentile(steps, 90))) if steps.size else 1e-5


def collapse_holds(frames, durations, tol=None, size=64):
    """Merge runs of identical consecutive frames into one frame whose duration is the
    sum.  Videos made from a low-fps animation often show each pose several times.
    tol=None picks the limit from the clip (see hold_tolerance).
    Returns (frames, durations_ms)."""
    if len(frames) < 2:
        return list(frames), list(durations)
    D = frame_distance_matrix(frames, size)
    tol = hold_tolerance(D) if tol is None else tol
    out_f, out_d = [frames[0]], [float(durations[0])]
    for i in range(1, len(frames)):
        if D[i - 1, i] <= tol:
            out_d[-1] += float(durations[i])
        else:
            out_f.append(frames[i])
            out_d.append(float(durations[i]))
    return out_f, out_d


def count_repeats(frames, tol=None, size=64):
    """How many frames are a repeat of the frame before them (see hold_tolerance)."""
    if len(frames) < 2:
        return 0
    D = frame_distance_matrix(frames, size)
    tol = hold_tolerance(D) if tol is None else tol
    return int((np.diagonal(D, 1) <= tol).sum())
