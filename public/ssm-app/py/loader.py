"""Load GIF / MP4 animations into uniform RGBA frames plus timing data."""
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageSequence

SUPPORTED = {".gif", ".mp4", ".webp", ".png", ".apng", ".frames"}
FRAMES_MAGIC = b"SSMF1\n"     # raw frames decoded elsewhere (the browser decodes MP4 itself)
IMAGE_ANIMS = {".gif", ".webp", ".png", ".apng"}   # decoded frame by frame with Pillow
DEFAULT_GIF_DELAY_MS = 100  # browsers treat 0 / tiny delays as 100 ms


def probe_clip(path):
    """Cheap look at a clip without decoding it: (width, height, frame_count).

    Used to refuse clips that would not fit in memory before loading them."""
    path = Path(path)
    ext = path.suffix.lower()
    if ext not in SUPPORTED:
        raise ValueError(f"Unsupported format '{ext}'. Use .gif, .webp, .png (APNG) or .mp4")
    if ext in IMAGE_ANIMS:
        with Image.open(path) as im:
            return im.size[0], im.size[1], int(getattr(im, "n_frames", 1))
    if ext == ".frames":
        head = _frames_header(path)
        return head["width"], head["height"], head["count"]
    cap = cv2.VideoCapture(str(path))
    if not cap.isOpened():
        raise ValueError(f"Could not open video: {path}")
    w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    n = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
    cap.release()
    return w, h, n


def _shrink(frames, max_side):
    """Area-downscale every frame so its longest side is at most max_side."""
    h, w = frames[0].shape[:2]
    if not max_side or max(h, w) <= max_side:
        return frames, 1.0
    s = max_side / max(h, w)
    size = (max(1, round(w * s)), max(1, round(h * s)))
    return [cv2.resize(f, size, interpolation=cv2.INTER_AREA) for f in frames], s


def load_animation(path, max_side=None):
    """Return (frames, durations_ms, meta).

    max_side: shrink frames so the longest side is at most this many pixels (saves
    memory and time on big videos).  meta["scaled"] holds the factor when it applied.

    frames: list of H x W x 4 uint8 RGBA arrays
    durations_ms: how long each frame is shown
    meta: dict with width, height, frame_count, total_ms, source, has_alpha
    """
    path = Path(path)
    if not path.exists():
        raise FileNotFoundError(f"File not found: {path}")
    ext = path.suffix.lower()
    if ext not in SUPPORTED:
        raise ValueError(f"Unsupported format '{ext}'. Use .gif, .webp, .png (APNG) or .mp4")

    video = None
    if ext in IMAGE_ANIMS:
        frames, durations = _load_gif(path)
    elif ext == ".frames":
        frames, durations = _load_frames(path)
        video = _frames_header(path).get("video")     # what the browser read from the video
    else:
        frames, durations = _load_mp4(path)
    if not frames:
        raise ValueError(f"No frames could be read from {path}")

    frames, scale = _shrink(frames, max_side)
    h, w = frames[0].shape[:2]
    meta = {
        "width": w,
        "height": h,
        "frame_count": len(frames),
        "total_ms": float(sum(durations)),
        "source": ext.lstrip("."),
        "has_alpha": any(f[..., 3].min() < 255 for f in frames),
    }
    if scale != 1.0:
        meta["scaled"] = round(scale, 4)
    if isinstance(video, dict):
        meta["video"] = {k: video[k] for k in ("width", "height", "seconds", "sample_fps", "ext")
                         if k in video}
    return frames, durations, meta


def _frames_header(path):
    """A .frames file: the magic line, a JSON header line, then raw RGBA bytes.
    Header: {"width", "height", "count", "durations": [ms, ...]}."""
    import json
    with open(path, "rb") as f:
        if f.read(len(FRAMES_MAGIC)) != FRAMES_MAGIC:
            raise ValueError("Not a frames file")
        head = json.loads(f.readline())
        head["offset"] = f.tell()
    w, h, n = int(head["width"]), int(head["height"]), int(head["count"])
    if not (0 < w <= 8192 and 0 < h <= 8192 and 0 < n <= 5000):
        raise ValueError("Bad frames file header")
    if len(head.get("durations", [])) != n:
        raise ValueError("Bad frames file timing")
    return head


def write_frames(path, frames, durations):
    """Write frames in the .frames format (used by tests; the browser writes its own)."""
    import json
    h, w = frames[0].shape[:2]
    with open(path, "wb") as f:
        f.write(FRAMES_MAGIC)
        f.write(json.dumps(dict(width=w, height=h, count=len(frames),
                                durations=[float(d) for d in durations])).encode() + b"\n")
        for fr in frames:
            f.write(np.ascontiguousarray(fr, np.uint8).tobytes())


def _load_frames(path):
    head = _frames_header(path)
    w, h, n = head["width"], head["height"], head["count"]
    data = np.fromfile(path, np.uint8, offset=head["offset"])
    if data.size != w * h * 4 * n:
        raise ValueError("The frames file is incomplete")
    stack = data.reshape(n, h, w, 4)
    return [stack[k].copy() for k in range(n)], [float(d) for d in head["durations"]]


def _load_gif(path):
    frames, durations = [], []
    with Image.open(path) as im:
        canvas = im.size
        for frame in ImageSequence.Iterator(im):
            # Pillow applies disposal methods, so convert() gives the full composite
            durations.append(_gif_delay(frame.info.get("duration")))
            rgba = frame.convert("RGBA")
            if rgba.size != canvas:           # odd GIFs: a frame smaller than the canvas
                full = Image.new("RGBA", canvas, (0, 0, 0, 0))
                full.paste(rgba, (0, 0))
                rgba = full
            frames.append(np.array(rgba, dtype=np.uint8))
    return frames, durations


def _gif_delay(raw):
    if raw is None or raw < 20:
        return DEFAULT_GIF_DELAY_MS
    return int(raw)


def _load_mp4(path):
    cap = cv2.VideoCapture(str(path))
    if not cap.isOpened():
        raise ValueError(f"Could not open video: {path}")
    fps = cap.get(cv2.CAP_PROP_FPS)
    if not fps or fps <= 0:
        fps = 30.0
    frames = []
    while True:
        ok, bgr = cap.read()
        if not ok:
            break
        frames.append(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGBA))  # opaque alpha added
    cap.release()
    return frames, [1000.0 / fps] * len(frames)


def resample_uniform(frames, durations, target_fps):
    """Pick the frame that is on screen at each tick of a fixed frame rate.

    Preserves total duration, so variable-delay GIFs become constant-rate.
    """
    if target_fps <= 0:
        raise ValueError("target_fps must be positive")
    ends = np.cumsum(durations)
    total = float(ends[-1])
    n_out = max(1, round(total / 1000.0 * target_fps))
    out = []
    for i in range(n_out):
        t = i * 1000.0 / target_fps
        idx = int(np.searchsorted(ends, t, side="right"))
        out.append(frames[min(idx, len(frames) - 1)])
    return out


def save_frames(frames, out_dir):
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    for old in out_dir.glob("frame_*.png"):   # avoid stale frames from earlier runs
        old.unlink()
    for i, f in enumerate(frames):
        Image.fromarray(f, "RGBA").save(out_dir / f"frame_{i:04d}.png")


def load_frames_from_dir(folder):
    paths = sorted(Path(folder).glob("frame_*.png"))
    return [np.array(Image.open(p).convert("RGBA")) for p in paths]
