"""Does the camera move?  The cut-out and the loop finder both assume a still camera, so a
clip that pans, zooms or shakes gives a messy sheet.  This spots it early so the page can
say so before the person builds anything.

The scenery is tracked, not the character: corners are found only in a ring around the
edge of the frame (where the background is) and followed with optical flow.  With a still
camera most of them stay put, and only the ones the character covers move; when the
camera pans, zooms or shakes, nearly all of them move together.  A plain background has nothing to track, and needs nothing:
its colour is the same wherever the camera points, so it is reported as still.
"""
import cv2
import numpy as np

WORK = 320            # frames are measured at this width
MAX_PAIRS = 90        # at most this many frame pairs are compared
MIN_POINTS = 12       # fewer scenery corners than this: nothing reliable to track
MIN_TEXTURE = 0.12    # share of the ring that must be textured scenery to judge a pair
STILL_PX = 0.5        # a corner that moved less than this (at WORK width) stayed put
MOVING_SHARE = 0.35   # the camera moves in at least this share of the frame pairs


def _grey(frame, scale):
    g = cv2.cvtColor(frame[..., :3], cv2.COLOR_RGB2GRAY)
    if scale != 1:
        g = cv2.resize(g, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    return g


def _ring(h, w):
    m = np.zeros((h, w), np.uint8)
    bh, bw = max(4, int(h * 0.2)), max(4, int(w * 0.2))
    m[:bh] = m[-bh:] = 255
    m[:, :bw] = m[:, -bw:] = 255
    return m


def camera_motion(frames):
    """{'kind': 'still'} or {'kind': 'moving', 'share': share of the compared frame pairs
    in which the scenery moved}.  Pans, zooms and shaking all count."""
    still = dict(kind="still")
    n = len(frames)
    if n < 3:
        return still
    # a transparent background has no scenery to move
    if any(f[..., 3].min() < 250 for f in frames[:: max(1, n // 8)]):
        return still
    h0, w0 = frames[0].shape[:2]
    scale = min(1.0, WORK / max(w0, 1))
    step = max(1, (n - 1) // MAX_PAIRS)
    idx = list(range(0, n, step))
    grey = [_grey(frames[i], scale) for i in idx]
    h, w = grey[0].shape
    ring = _ring(h, w)
    ring_px = ring > 0

    # Frames are compared a few steps apart, so a slow pan or zoom (well under a pixel
    # from one frame to the next) still adds up to a clear move.  For each pair: did the
    # textured scenery stay put?  With a still camera most of it does (only what the
    # character covers changes); when the camera moves, nearly all of it moves together.
    gap = max(1, round((len(grey) - 1) / 12))
    moving = judged = 0
    for a, b in zip(grey, grey[gap:]):
        # textured scenery in the ring.  Too little of it (a plain or gradient backdrop,
        # where only the character has detail) and the pair cannot be judged, and a
        # camera move would not matter there anyway
        ga, gb = cv2.GaussianBlur(a, (3, 3), 0), cv2.GaussianBlur(b, (3, 3), 0)
        grad = cv2.magnitude(cv2.Sobel(ga, cv2.CV_32F, 1, 0), cv2.Sobel(ga, cv2.CV_32F, 0, 1))
        tex = (grad > 40) & ring_px
        if tex.sum() < MIN_TEXTURE * ring_px.sum():
            continue
        # a half-pixel move changes a pixel by about a sixteenth of its Sobel gradient
        changed = float((cv2.absdiff(ga, gb)[tex].astype(np.float32)
                         > np.maximum(5.0, grad[tex] / 16)).mean())
        pts = cv2.goodFeaturesToTrack(a, 200, 0.01, 6, mask=tex.astype(np.uint8) * 255)
        if pts is None or len(pts) < MIN_POINTS:
            continue
        nxt, ok, _ = cv2.calcOpticalFlowPyrLK(a, b, pts, None, winSize=(21, 21), maxLevel=4)
        ok = ok.ravel() == 1
        if ok.sum() < MIN_POINTS:
            continue
        judged += 1
        flow = np.linalg.norm((nxt[ok] - pts[ok]).reshape(-1, 2), axis=1)
        if (flow < STILL_PX).mean() >= 0.3 or changed < 0.5:
            continue                      # most of the scenery stayed put
        moving += 1
    if judged < 2 or moving < MOVING_SHARE * judged:
        return still

    return dict(kind="moving", share=round(moving / judged, 2))
