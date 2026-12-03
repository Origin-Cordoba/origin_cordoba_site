"""Loop detection, trimming to one cycle, and even frame sampling."""
import warnings

import cv2
import numpy as np


def _features(frame, size):
    """Premultiplied RGBA, area-downscaled so the longest side is `size`, flattened."""
    h, w = frame.shape[:2]
    s = size / max(h, w)
    nw, nh = max(1, round(w * s)), max(1, round(h * s))
    f = frame.astype(np.float32) / 255.0
    f[..., :3] *= f[..., 3:4]
    return cv2.resize(f, (nw, nh), interpolation=cv2.INTER_AREA).astype(np.float64).ravel()


def frame_distance_matrix(frames, size=64):
    """Pairwise mean squared error between frames (0..1 scale, symmetric, zero diagonal)."""
    X = np.stack([_features(f, size) for f in frames])
    sq = (X * X).sum(axis=1)
    D = (sq[:, None] + sq[None, :] - 2.0 * X @ X.T) / X.shape[1]
    D = np.clip(D, 0.0, None)
    np.fill_diagonal(D, 0.0)
    return (D + D.T) / 2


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
    if n < 4:
        return _whole_clip(frame_distance_matrix(frames, size), n)
    D = frame_distance_matrix(frames, size)
    s = np.full(n + 1, np.inf)
    for p in range(1, n):
        s[p] = np.diagonal(D, p).mean()

    steps = np.diagonal(D, 1)
    moving = steps[steps > hold_tolerance(D)]
    typical = float(np.median(moving if moving.size else steps))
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


def trim_to_cycle(frames, durations, loop):
    """Return (frames, durations_ms) for exactly one cycle.  A duplicated end frame is
    outside [start, start + period) so it is dropped."""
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


def sample_frames(frames, n):
    """Return (selected_frames, indices)."""
    idx = sample_indices(len(frames), n)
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
