"""Sprite sheet maker: web app.

Run:  python app.py            (opens http://127.0.0.1:5000 in your browser)
      python app.py --port 5050 --no-browser
Settings come from environment variables (config.py, .env.example); DEPLOY.md shows how
to put it online.  The app is served by waitress, a production web server, when it is
installed, otherwise by Flask's own server.

Flow used by the page:
  POST /upload            store a clip once, analyse its loop and camera -> clip id
  POST /analyze           the loop again with the page's loop settings
  GET  /clip/<id>/frame/N original frame N as PNG (for the preview and eyedropper)
  POST /preview           cut-out of one frame with the current settings
  POST /sheet             build the sprite sheet (+ restore layer for the editor)
  GET  /job/<id>/cells.raw?layer=auto|source   exact RGBA bytes of every cell
  POST /edit/<id>         replace hand-edited cells, rewrite PNG + JSON
  GET  /job/<id>/frames.zip                    current cells as separate PNGs
  GET  /job/<id>/export/<format>               godot | atlas | gif | all (ZIP of everything)
  POST /tasks/sheet, /tasks/preview-all         same as /sheet and /preview/all, in the
                                                background: returns a task id
  GET  /tasks/<id>, POST /tasks/<id>/cancel     progress and result, cancel
  GET  /health, GET /config                     for monitoring, and the page's feature list
Older endpoints kept for scripts and tests: POST /process, POST /tests.
"""
import argparse
import io
import json
import logging
import os
import re
import shutil
import socket
import subprocess
import sys
import threading
import time
import uuid
import webbrowser
import zipfile
from pathlib import Path

import numpy as np
from flask import Flask, Response, jsonify, request, send_file, send_from_directory
from PIL import Image
from werkzeug.exceptions import RequestEntityTooLarge

import ai_cutout
import config
import exports
import tasks
from app_errors import UserError, public_message
from align import ALIGN_MODES
from background import parse_color
from loader import load_animation, probe_clip, resample_uniform, save_frames
from pixelart import DITHERS, PRESETS, preview_frames
from pipeline import analyze_clip, run_pipeline, run_sheet_pipeline
from resample import METHODS as RESIZE_METHODS
from restore import DEBLURRERS, DENOISERS
from sheet import compose_edited, cut_cells, export_sheet

ROOT = Path(__file__).resolve().parent
WEB = ROOT / "web"
app = Flask(__name__, static_folder=str(WEB), static_url_path="/static")
MAX_UPLOAD_MB = config.MAX_UPLOAD_MB
app.config["MAX_CONTENT_LENGTH"] = MAX_UPLOAD_MB * 1024 * 1024
app.config["JOBS_DIR"] = config.DATA_DIR
log = logging.getLogger("spritegen")
VERSION = "11.0"

WEB_MAX_SIDE = config.WEB_MAX_SIDE  # big videos are shrunk to this for the web flow
MAX_SHEET_SOURCE_FRAMES = config.MAX_SOURCE_FRAMES
MAX_DECODED_BYTES = config.MAX_DECODED_MB * 1_000_000   # refuse clips needing more RAM
KEEP_JOBS = config.MAX_JOBS         # never more job folders than this
JOB_TTL = config.JOB_TTL_MINUTES * 60

BG_CHOICES = ("auto", "flood", "lineart", "motion", "grabcut", "median", "none") + \
    (("ai",) if config.ENABLE_AI else ())
COMPARE_VARIANTS = [("flood", "flood", True), ("flood, no defringe", "flood", False),
                    ("motion", "motion", True), ("grabcut", "grabcut", True),
                    ("median (expected to fail)", "median", True)]
# the page's comparison leaves out the moving-camera test: it is there to show a method
# failing, and the page cannot switch to it
PAGE_COMPARE = [v for v in COMPARE_VARIANTS if v[1] != "median"]
COMPARE_LABELS = {"flood": "Plain background", "flood, no defringe": "Plain, halo kept",
                  "motion": "Still scene", "grabcut": "Busy background", "ai": "AI",
                  "median (expected to fail)": "Moving-camera test"}

_cache_lock = threading.Lock()
_clip_cache = {}                    # clip id -> (frames, durations, meta), most recent last
_runner = None


def runner():
    """The background task runner (created on first use, so tests can point the data
    folder elsewhere first)."""
    global _runner
    if _runner is None or _runner.root != _jobs():
        _runner = tasks.Runner(_jobs(), workers=config.WORKERS, max_queue=config.MAX_QUEUE,
                               inline=config.INLINE_TASKS)
    return _runner


# ----------------------------------------------------------------- helpers

def _slug(s):
    return re.sub(r"[^a-z0-9]+", "_", s.lower()).strip("_") or "clip"


def _jobs():
    d = app.config["JOBS_DIR"]
    d.mkdir(parents=True, exist_ok=True)
    return d


def _new_dir():
    job = uuid.uuid4().hex
    (_jobs() / job).mkdir(parents=True)
    _prune()
    return job, _jobs() / job


def _prune():
    """Delete job folders older than the time limit, and the oldest beyond the count."""
    now = time.time()
    dirs = sorted((p for p in _jobs().iterdir() if p.is_dir() and _valid_id(p.name)),
                  key=lambda p: p.stat().st_mtime, reverse=True)
    clips = 0
    for k, old in enumerate(dirs):
        # uploaded clips are the big folders (the whole input file); the browser version
        # keeps only the newest few, as it holds everything in memory
        is_clip = config.MAX_CLIPS and any(old.glob("input.*"))
        clips += 1 if is_clip else 0
        if k >= KEEP_JOBS or now - old.stat().st_mtime > JOB_TTL or \
                (is_clip and clips > config.MAX_CLIPS):
            shutil.rmtree(old, ignore_errors=True)
            with _cache_lock:
                _clip_cache.pop(old.name, None)


def _touch(d):
    """Mark a folder as in use.  Clean-up removes the folders used longest ago, so the clip
    being worked on must look recent every time it is used, or building many sheets from
    it would delete it."""
    try:
        os.utime(d)
    except OSError:
        pass


def _valid_id(x):
    return bool(x) and re.fullmatch(r"[0-9a-f]{32}", x) is not None


def _colors(raw):
    """Parse the JSON list of '#rrggbb' strings sent by the page (max 8)."""
    if not raw:
        return []
    try:
        cols = json.loads(raw)
    except json.JSONDecodeError as e:
        raise UserError("Colour list is not valid JSON") from e
    if not isinstance(cols, list) or len(cols) > 8:
        raise UserError("Pick at most 8 colours")
    try:
        return [parse_color(c) for c in cols]
    except ValueError as e:
        raise UserError(str(e)) from e


def _num(form, key, default, cast=float):
    raw = form.get(key)
    if raw in (None, ""):
        return default
    try:
        return cast(raw)
    except ValueError as e:
        raise UserError(f"'{raw}' is not a valid number for {key}") from e


def _common(form):
    """Clean-up options shared by /process, /preview and /sheet."""
    denoise, deblur = form.get("denoise", "none"), form.get("deblur", "none")
    if denoise not in ("none", "temporal", *DENOISERS):
        raise UserError(f"Unknown denoise option '{denoise}'")
    if deblur not in ("none", *DEBLURRERS):
        raise UserError(f"Unknown deblur option '{deblur}'")
    mode = form.get("color_mode", "everywhere")
    if mode not in ("everywhere", "touching"):
        raise UserError(f"Unknown colour mode '{mode}'")
    ai_model = form.get("ai_model", "auto")
    if ai_model not in ("auto", "cartoon", "general"):
        raise UserError(f"Unknown AI model '{ai_model}'")
    return dict(denoise=denoise, deblur=deblur, ai_model=ai_model,
                blur_sigma=_num(form, "blur_sigma", 1.5),
                smooth=form.get("smooth") == "1",
                pockets=form.get("pockets", "1") == "1",
                colors=_colors(form.get("remove_colors")),
                color_tol=_num(form, "color_tol", 30),
                color_mode=mode,
                keep_colors=_colors(form.get("keep_colors")),
                keep_tol=_num(form, "keep_tol", 30),
                edge_smooth=_num(form, "edge_smooth", 1.0),
                soft_edges=form.get("soft_edges") == "1",
                keep="all" if form.get("characters") == "all" else "one")


def _style(form):
    """Look of the sheet: original colours, or pixel art with a shared palette."""
    style = form.get("style", "original")
    if style not in ("original", "pixel"):
        raise UserError(f"Unknown style '{style}'")
    if style == "original":
        return dict(style="original")
    n = _num(form, "palette_size", 16, int)
    if not 2 <= n <= 256:
        raise UserError("Pick between 2 and 256 colours")
    dither = form.get("dither", "ordered")
    if dither not in DITHERS:
        raise UserError(f"Unknown dithering option '{dither}'")
    preset = form.get("pixel_palette", "auto")
    if preset not in ("auto", "source") and preset not in PRESETS:
        raise UserError(f"Unknown palette '{preset}'")
    return dict(style="pixel", palette_size=n, dither=dither, preset=preset,
                boost=form.get("pixel_boost", "1") == "1",
                cleanup=form.get("pixel_cleanup", "1") == "1",
                edges=form.get("pixel_edges", "1") == "1")


def _pixelate(frames, form, max_side):
    """Pixel-art look for the preview, at the frame height chosen for the sheet."""
    st = _style(form)
    if st["style"] != "pixel":
        return frames, None
    out, pal = preview_frames(frames, target_h=_num(form, "cell_h", 0, int) or None,
                              n=st["palette_size"], dither=st["dither"], max_side=max_side,
                              preset=st["preset"], boost=st["boost"], cleanup=st["cleanup"],
                              edges=st["edges"])
    return out, pal


def _range(form, n):
    """The frames the person chose to use (1-based, inclusive), or None for all of them.
    One end alone means from that frame on, or up to it."""
    a, b = _num(form, "range_first", 0, int), _num(form, "range_last", 0, int)
    if not a and not b:
        return None
    a, b = a or 1, b or n
    if not (1 <= a <= n and 1 <= b <= n):
        raise UserError(f"The first and last frame must be between 1 and {n}")
    if b < a:
        raise UserError("The last frame must come after the first frame")
    return (a, b)


def _bg(form):
    bg = form.get("bg", "none")
    if bg not in BG_CHOICES:
        raise UserError(f"Unknown background option '{bg}'")
    return bg


def _save_file(f, dest_dir):
    if not f or not f.filename:
        raise UserError("Choose an animation file first (GIF, MP4, WebP or animated PNG)")
    ext = Path(f.filename).suffix.lower()
    if ext not in (".gif", ".mp4", ".webp", ".png", ".apng", ".frames"):
        raise UserError("That file type is not supported. Use a GIF, MP4, WebP or animated PNG")
    src = dest_dir / f"input{ext}"
    f.save(src)
    (dest_dir / "name.txt").write_text(Path(f.filename).stem[:80])
    return src


def _check_size(src):
    try:
        w, h, n = probe_clip(src)
    except Exception as e:
        raise UserError("The file could not be read. It may be damaged, or not really a GIF, "
                        "video, WebP or animated PNG") from e
    s = min(1.0, WEB_MAX_SIDE / max(w, h, 1))
    need = int(w * s) * int(h * s) * 4 * max(n, 1)
    if n > 3000 or need > MAX_DECODED_BYTES:
        raise UserError(f"This clip is too long for the web app ({n} frames at {w}x{h}). "
                        "Trim it to one or two loops first")


def _characters(frames, meta, samples=12):
    """How many characters the clip shows, from a quick cut-out of a few frames.  The page
    keeps all of them when there are two or more."""
    from background import count_subjects, remove_background
    if not frames:
        return meta
    picks = [frames[int(i)] for i in np.linspace(0, len(frames) - 1, min(samples, len(frames)))]
    try:
        _, masks, _ = remove_background(picks, "auto", fringe=False, keep="all", edge_smooth=0,
                                        ref_frames=frames)
        n = count_subjects(masks)
    except Exception:                      # counting is a hint; never block loading a clip
        return meta
    return dict(meta, characters=n)


def _native_pixels(frames, meta):
    """A clip that is already pixel art, shown enlarged, is rebuilt at its own size: one pixel
    per art pixel, in its exact colours.  Every later step then works on the true pixels, and
    the pixel-art look can keep the art exactly as drawn."""
    from pixelart import detect_clip_grid, unscale_frames
    if not frames:
        return frames, meta
    # most of a few frames have to show the same grid, so a lucky pattern is not mistaken
    grid = detect_clip_grid(frames)
    if not grid:
        # pixel art at its true size: small, with few colours
        f = frames[0]
        if max(f.shape[:2]) <= 320:
            px = f[..., :3][f[..., 3] >= 128].reshape(-1, 3)
            if len(px) and len(np.unique(px, axis=0)) <= 64:
                meta = dict(meta, pixel_grid=dict(scale=1, width=f.shape[1], height=f.shape[0],
                                                  from_width=f.shape[1], from_height=f.shape[0]))
        return frames, meta
    small = unscale_frames(frames, grid)
    meta = dict(meta, pixel_grid=dict(scale=round(grid[0], 2), width=grid[4], height=grid[5],
                                      from_width=meta.get("width"), from_height=meta.get("height")),
                width=grid[4], height=grid[5])
    return small, meta


def _load_clip(clip):
    """Decoded frames of a stored clip, cached for the clip in use."""
    d = _jobs() / clip
    with _cache_lock:
        if clip in _clip_cache:
            _clip_cache[clip] = _clip_cache.pop(clip)      # most recently used goes last
            _touch(d)
            return _clip_cache[clip]
    srcs = list(d.glob("input.*")) if d.is_dir() else []
    if not srcs:
        raise UserError("That clip is no longer on the server. Upload it again")
    try:
        frames, durations, meta = load_animation(srcs[0], max_side=WEB_MAX_SIDE)
    except (OSError, EOFError, SyntaxError) as e:          # a damaged or cut-off file
        raise UserError("The file could not be read. It may be damaged, or not really a GIF, "
                        "video, WebP or animated PNG") from e
    meta["name"] = (d / "name.txt").read_text() if (d / "name.txt").exists() else "clip"
    frames, meta = _native_pixels(frames, meta)
    meta = _characters(frames, meta)
    _touch(d)
    with _cache_lock:
        _clip_cache[clip] = (frames, durations, meta)
        # keep the most recently used clips, within the memory budget
        size = lambda v: sum(f.nbytes for f in v[0])
        while len(_clip_cache) > 1 and sum(size(v) for v in _clip_cache.values()) > \
                config.CLIP_CACHE_MB * 1_000_000:
            _clip_cache.pop(next(iter(_clip_cache)))
    return frames, durations, meta


def _clip_from_request():
    """Frames for /preview and /sheet: an uploaded clip id, or a file in the request."""
    clip = request.form.get("clip")
    if clip:
        if not _valid_id(clip):
            raise UserError("Unknown clip")
        return _load_clip(clip)
    _, d = _new_dir()
    src = _save_file(request.files.get("file"), d)
    _check_size(src)
    frames, durations, meta = load_animation(src, max_side=WEB_MAX_SIDE)
    meta["name"] = (d / "name.txt").read_text()
    frames, meta = _native_pixels(frames, meta)
    meta = _characters(frames, meta)
    return frames, durations, meta


def _png_response(arr):
    buf = io.BytesIO()
    Image.fromarray(arr, "RGBA").save(buf, "PNG")
    return Response(buf.getvalue(), mimetype="image/png",
                    headers={"Cache-Control": "no-store"})


def _error(e):
    msg, extra = public_message(e)
    if not extra.pop("expected", False):
        log.exception("request %s failed", request.path)
    return jsonify(error=msg, **extra), (503 if extra.get("busy") else 400)


@app.errorhandler(RequestEntityTooLarge)
def too_large(_):
    return jsonify(error=f"That file is larger than {MAX_UPLOAD_MB} MB. Use a shorter or "
                         "smaller clip"), 413


# ----------------------------------------------------------------- page
@app.get("/")
def index():
    html = (WEB / "index.html").read_text(encoding="utf-8")
    opt = lambda vals, sel=None: "".join(
        f'<option value="{v}"{" selected" if v == sel else ""}>{lbl}</option>' for v, lbl in vals)
    denoise = [("none", "Off")] + [(k, k.capitalize()) for k in ["temporal", *DENOISERS]]
    deblur = [("none", "Off")] + [(k, k.capitalize()) for k in DEBLURRERS]
    resize = [(k, k.capitalize()) for k in RESIZE_METHODS]
    return (html.replace("__DENOISE__", opt(denoise, "none"))
                .replace("__DEBLUR__", opt(deblur, "none"))
                .replace("__RESIZE__", opt(resize, "lanczos")))


@app.get("/sample.gif")
def sample():
    """The bundled example clip, so the page can offer 'Try the sample'."""
    p = ROOT / "sample.gif"
    if not p.exists():
        return "no sample", 404
    return send_file(p, mimetype="image/gif", download_name="critter.gif")


# ----------------------------------------------------------------- clip flow
@app.post("/upload")
def upload():
    try:
        clip, d = _new_dir()
        src = _save_file(request.files.get("file"), d)
        _check_size(src)
        frames, durations, meta = _load_clip(clip)
        if len(frames) > MAX_SHEET_SOURCE_FRAMES:
            raise UserError(f"This clip has {len(frames)} frames. The limit is "
                            f"{MAX_SHEET_SOURCE_FRAMES}; trim it to one or two loops")
        info = analyze_clip(frames, durations, camera=True)
        return jsonify(clip=clip, name=meta["name"], meta=meta, analysis=info,
                       frame_url=f"/clip/{clip}/frame/")
    except Exception as e:
        return _error(e)


@app.post("/analyze")
def analyze():
    """The loop again, with the page's loop settings (automatic or not, repeated frames,
    a chosen range), so the page can say what the sheet will use before it is built."""
    try:
        frames, durations, _ = _clip_from_request()
        form = request.form
        holds = form.get("collapse_holds", "auto")
        if holds not in ("auto", "1", "0"):
            raise UserError(f"Unknown repeated-frames option '{holds}'")
        frame_range = _range(form, len(frames))
        # the camera check is redone only for a chosen part of the clip (the whole clip's
        # answer came with the upload)
        return jsonify(analysis=analyze_clip(frames, durations,
                                             loop_detect=form.get("loop_detect", "1") == "1",
                                             collapse_holds={"1": True, "0": False}.get(holds),
                                             frame_range=frame_range,
                                             camera=bool(frame_range)))
    except Exception as e:
        return _error(e)


@app.get("/clip/<clip>/frame/<int:i>")
def clip_frame(clip, i):
    if not _valid_id(clip):
        return "not found", 404
    try:
        frames, _, _ = _load_clip(clip)
    except UserError:
        return "not found", 404
    return _png_response(frames[max(0, min(i, len(frames) - 1))])


@app.post("/preview")
def preview():
    """Cut-out of one frame with the current settings (several for compare=1)."""
    try:
        frames, durations, meta = _clip_from_request()
        form = request.form
        i = max(0, min(_num(form, "frame", 0, int), len(frames) - 1))
        common, bg = _common(form), _bg(form)
        temporal = bg == "median" or common["smooth"] or common["denoise"] == "temporal"
        compare = form.get("compare") == "1"
        variants = PAGE_COMPARE + ([("ai", "ai", True)]
                                   if config.ENABLE_AI and ai_cutout.ready() else [])
        plan = (variants if compare else [(bg, bg, form.get("defringe", "1") == "1")])
        t0 = time.time()
        out = []
        for label, b, fringe in plan:
            needs_all = temporal or b == "median"
            work = frames if needs_all else [frames[i]]
            res, info = run_pipeline(work, bg=b, defringe=fringe, bg_ref=frames, **common)
            img = res[i] if needs_all else res[0]
            rows = np.flatnonzero((img[..., 3] >= 128).any(axis=1))
            char_h = int(rows[-1] - rows[0] + 1) if rows.size else 0    # for the page's tips
            if not compare:
                img = _pixelate([img], form, WEB_MAX_SIDE)[0][0]
            buf = io.BytesIO()
            Image.fromarray(img, "RGBA").save(buf, "PNG")
            out.append(dict(label=COMPARE_LABELS.get(label, label), method=b, info=info,
                            char_h=char_h, png="data:image/png;base64," + _b64(buf.getvalue())))
        extra = {}
        if compare:
            # what Auto picks for this clip: the page offers "Use this" for the still-scene
            # method through Auto, which has no button of its own
            from background import choose_method
            extra["auto"] = choose_method(frames)
        return jsonify(frame=i, variants=out, seconds=round(time.time() - t0, 2), **extra)
    except Exception as e:
        return _error(e)


PLAY_MAX_SIDE = 480        # playback frames are small: quick to send and to swap
PLAY_MAX_FRAMES = 120
PLAY_MAX_FRAMES_AI = 24    # the AI cut-out takes about a second per frame


def _small(img, max_side=None):
    """Shrink an RGBA frame for playback.  Premultiplied, so see-through pixels cannot
    bleed their hidden colour into the edge."""
    max_side = max_side or PLAY_MAX_SIDE
    h, w = img.shape[:2]
    s = min(1.0, max_side / max(h, w))
    if s == 1.0:
        return img
    import cv2
    size = (max(1, round(w * s)), max(1, round(h * s)))
    f = img.astype(np.float32)
    a = f[..., 3:4] / 255.0
    f[..., :3] *= a
    r = cv2.resize(f, size, interpolation=cv2.INTER_AREA)
    ra = r[..., 3:4] / 255.0
    r[..., :3] = np.where(ra > 1e-4, r[..., :3] / np.maximum(ra, 1e-4), 0)
    return np.clip(np.rint(r), 0, 255).astype(np.uint8)


def _png_b64(img):
    buf = io.BytesIO()
    Image.fromarray(img, "RGBA").save(buf, "PNG")
    return "data:image/png;base64," + _b64(buf.getvalue())


def _play_job(form, frames, durations, progress=None):
    """Every frame (thinned for long clips), original and cut out, small, for Play."""
    t0 = time.time()
    bg = _bg(form)
    limit = PLAY_MAX_FRAMES_AI if bg == "ai" else PLAY_MAX_FRAMES
    idx = list(range(len(frames)))
    if len(idx) > limit:
        idx = sorted(set(np.linspace(0, len(frames) - 1, limit).astype(int).tolist()))
    sub = progress and (lambda f, s=None: progress(0.9 * f, s))
    common = _common(form)
    temporal = common["smooth"] or common["denoise"] == "temporal" or bg == "median"
    if bg == "ai" or (len(idx) < len(frames) and not temporal):
        # only the frames that are shown (the AI is slow, and a long clip is thinned);
        # the whole clip still decides the method
        part, info = run_pipeline([frames[k] for k in idx], bg=bg, bg_ref=frames, progress=sub,
                                  defringe=form.get("defringe", "1") == "1", **common)
        res = dict(zip(idx, part))
    else:
        res, info = run_pipeline(frames, bg=bg, defringe=form.get("defringe", "1") == "1",
                                 progress=sub, **_common(form))
    if progress:
        progress(0.92, "Preparing playback")
    ends = np.cumsum(durations)
    pix, _ = _pixelate([res[k] for k in idx], form, PLAY_MAX_SIDE)
    cuts = pix if _style(form)["style"] == "pixel" else [_small(res[k]) for k in idx]
    shown = []
    for n, k in enumerate(idx):            # each kept frame lasts until the next kept one
        start = ends[k] - durations[k]
        stop = ends[idx[n + 1]] - durations[idx[n + 1]] if n + 1 < len(idx) else ends[-1]
        shown.append(dict(index=k, ms=float(stop - start),
                          orig=_png_b64(_small(frames[k])), cut=_png_b64(cuts[n])))
    return dict(frames=shown, info=info, seconds=round(time.time() - t0, 2))


@app.post("/preview/all")
def preview_all():
    """Every frame, original and cut out with the current settings, small, for the
    preview's Play button.  Long clips are thinned to PLAY_MAX_FRAMES, keeping timing."""
    try:
        frames, durations, meta = _clip_from_request()
        return jsonify(_play_job(request.form, frames, durations))
    except Exception as e:
        return _error(e)


def _b64(b):
    import base64
    return base64.b64encode(b).decode("ascii")


@app.get("/ai/status")
def ai_status():
    """Whether the AI cut-out can run, and how a model download is going."""
    if not config.ENABLE_AI:
        return jsonify(error="AI cut-out is switched off on this server"), 404
    return jsonify(dict(ai_cutout.status(), install_allowed=config.ALLOW_AI_INSTALL))


@app.post("/ai/download")
def ai_download():
    """Start the one-time AI setup in the background (installs onnxruntime into this
    Python if it is missing, then downloads the models); poll /ai/status."""
    if not config.ENABLE_AI:
        return jsonify(error="AI cut-out is switched off on this server"), 404
    ai_cutout.start_download(allow_install=config.ALLOW_AI_INSTALL)
    return jsonify(dict(ai_cutout.status(), install_allowed=config.ALLOW_AI_INSTALL))


def _sheet_job(form, frames, durations, meta, progress=None):
    """Build the sprite sheet and its editor layers; returns the page's payload."""
    t0 = time.time()
    if len(frames) > MAX_SHEET_SOURCE_FRAMES:
        raise UserError(f"This clip has {len(frames)} frames. The limit is "
                        f"{MAX_SHEET_SOURCE_FRAMES}; trim it to one or two loops")
    fps = _num(form, "fps", 0)
    if fps:
        frames = resample_uniform(frames, durations, fps)
        durations = [1000.0 / fps] * len(frames)
    cw, ch = _num(form, "cell_w", 0, int), _num(form, "cell_h", 0, int)
    if cw and not ch:
        raise UserError("Give a frame height as well, or leave both sizes empty")
    if cw < 0 or ch < 0 or cw > 4096 or ch > 4096:
        raise UserError("Frame size must be between 1 and 4096 pixels")
    look = _style(form)
    align = form.get("align", "static")
    resize = form.get("resize") or ("area" if look["style"] == "pixel" else "lanczos")
    if align not in ALIGN_MODES:
        raise UserError(f"Unknown alignment '{align}'")
    if resize not in RESIZE_METHODS:
        raise UserError(f"Unknown resize method '{resize}'")
    thr = _num(form, "alpha_threshold", 0, int)
    if not 0 <= thr <= 255:
        raise UserError("Alpha threshold must be between 0 and 255")
    n = _num(form, "sheet_frames", 0, int)
    if n < 0 or n > 256:
        raise UserError("Number of frames must be between 1 and 256")
    holds = form.get("collapse_holds", "auto")
    if holds not in ("auto", "1", "0"):
        raise UserError(f"Unknown repeated-frames option '{holds}'")
    res = run_sheet_pipeline(
        frames, durations, n_frames=n or None,
        cell=(cw, ch) if cw and ch else None,
        cell_height=ch if ch and not cw else None,
        align=align, columns=_num(form, "columns", 0, int) or None,
        padding=max(0, _num(form, "padding", 0, int)), extrude=form.get("extrude") == "1",
        resize=resize, alpha_threshold=thr or None,
        loop_detect=form.get("loop_detect", "1") == "1",
        playback_fps=_num(form, "playback_fps", 0) or None,
        collapse_holds={"1": True, "0": False}.get(holds), frame_range=_range(form, len(frames)),
        want_source=True, bg=_bg(form), defringe=form.get("defringe", "1") == "1",
        progress=progress, **look, **_common(form))
    if progress:
        progress(0.98, "Saving the files")
    job, d = _new_dir()
    name = _slug(meta.get("name", "clip")) + "_sheet"
    m = res["meta"]
    m["source"] = dict(meta, source_frames=len(frames))
    export_sheet(d / "auto.png", res["sheet"], m)               # untouched result
    export_sheet(d / f"{name}.png", res["sheet"], m)            # the download
    Image.fromarray(res["source_sheet"], "RGBA").save(d / "source.png")
    (d / "name.txt").write_text(name)
    return dict(_job_payload(job, d, name), seconds=round(time.time() - t0, 1))


@app.post("/sheet")
def sheet():
    """Full sprite sheet flow, answered when done.  Accepts clip=<id> or a file upload.
    The page uses /tasks/sheet instead, which reports progress."""
    try:
        frames, durations, meta = _clip_from_request()
        return jsonify(_sheet_job(request.form, frames, durations, meta))
    except Exception as e:
        return _error(e)


# ----------------------------------------------------------------- background tasks
def _task_clip(form):
    clip = form.get("clip")
    if not _valid_id(clip) or not (_jobs() / clip).is_dir():
        raise UserError("That clip is no longer on the server. Upload it again")
    _touch(_jobs() / clip)                 # before the task makes a new folder and prunes
    return clip


@app.post("/tasks/sheet")
def task_sheet():
    try:
        form = request.form.to_dict()
        clip = _task_clip(form)

        def work(progress):
            progress(0.0, "Loading the clip")
            frames, durations, meta = _load_clip(clip)
            return _sheet_job(form, frames, durations, meta, progress)

        return jsonify(task=runner().submit("sheet", work))
    except Exception as e:
        return _error(e)


@app.post("/tasks/preview-all")
def task_preview_all():
    try:
        form = request.form.to_dict()
        clip = _task_clip(form)

        def work(progress):
            frames, durations, _ = _load_clip(clip)
            return _play_job(form, frames, durations, progress)

        return jsonify(task=runner().submit("preview-all", work))
    except Exception as e:
        return _error(e)


@app.get("/tasks/<tid>")
def task_status(tid):
    if not _valid_id(tid):
        return jsonify(error="Unknown task"), 404
    st = runner().get(tid)
    if st is None:
        return jsonify(error="This task is no longer on the server. Try again."), 404
    return jsonify(st)


@app.post("/tasks/<tid>/cancel")
def task_cancel(tid):
    if not _valid_id(tid) or not runner().cancel(tid):
        return jsonify(error="Unknown task"), 404
    return jsonify(ok=True)


@app.get("/health")
def health():
    """For a host's health check: the app answers and can write its data folder."""
    try:
        probe = _jobs() / ".health"
        probe.write_text("ok")
        probe.unlink()
        return jsonify(ok=True, version=VERSION)
    except OSError as e:
        return jsonify(ok=False, error=str(e)), 503


@app.get("/config")
def page_config():
    """What this server offers, so the page can hide what is switched off."""
    return jsonify(ai=config.ENABLE_AI, ai_install=config.ALLOW_AI_INSTALL,
                   self_test=config.ENABLE_SELF_TEST, max_upload_mb=MAX_UPLOAD_MB,
                   max_frames=MAX_SHEET_SOURCE_FRAMES, version=VERSION)


@app.after_request
def _headers(resp):
    """Safe defaults for a public server; harmless locally."""
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    resp.headers.setdefault("Referrer-Policy", "same-origin")
    resp.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
    return resp


def _job_payload(job, d, name):
    meta = json.loads((d / f"{name}.json").read_text())
    v = int(time.time() * 1000)
    return dict(job=job, name=name, meta=meta,
                sheet=f"/job/{job}/{name}.png?v={v}", json=f"/job/{job}/{name}.json?v={v}",
                zip=f"/job/{job}/frames.zip?v={v}",
                exports={k: f"/job/{job}/export/{k}?v={v}" for k in EXPORTS},
                # kept for older callers
                png=f"/job/{job}/{name}.png")


@app.get("/job/<job>/cells.raw")
def cells_raw(job):
    """Every cell as raw RGBA bytes, frame after frame (exact, no browser colour
    rounding).  layer=auto is the result before hand edits, layer=source the restore
    layer, layer=current the latest saved version."""
    if not _valid_id(job) or not (_jobs() / job).is_dir():
        return "not found", 404
    d = _jobs() / job
    name = (d / "name.txt").read_text()
    meta = json.loads((d / "auto.json").read_text())
    layer = request.args.get("layer", "auto")
    file = {"auto": "auto.png", "source": "source.png", "current": f"{name}.png"}.get(layer)
    if not file:
        return "bad layer", 400
    sheet = np.array(Image.open(d / file).convert("RGBA"))
    if layer == "source":       # the restore layer has no padding border to cut around
        meta = dict(meta, settings=dict(meta.get("settings", {}), extrude=False))
    data = b"".join(c.tobytes() for c in cut_cells(sheet, meta))
    return Response(data, mimetype="application/octet-stream",
                    headers={"Cache-Control": "no-store"})


@app.post("/edit/<job>")
def edit(job):
    """Replace hand-edited cells.  Fields f<k> hold raw RGBA bytes of frame k.
    Always rebuilds from the untouched result, so saving twice is safe."""
    try:
        if not _valid_id(job) or not (_jobs() / job).is_dir():
            raise UserError("That sprite sheet is no longer on the server. Build it again")
        d = _jobs() / job
        name = (d / "name.txt").read_text()
        meta = json.loads((d / "auto.json").read_text())
        cw, ch = meta["cell_w"], meta["cell_h"]
        edits = {}
        for key, f in request.files.items():
            m = re.fullmatch(r"f(\d+)", key)
            if not m:
                continue
            raw = f.read()
            if len(raw) != cw * ch * 4:
                raise UserError(f"Frame {m.group(1)} has the wrong size")
            edits[int(m.group(1))] = np.frombuffer(raw, np.uint8).reshape(ch, cw, 4)
        base = np.array(Image.open(d / "auto.png").convert("RGBA"))
        out = compose_edited(base, meta, edits)
        meta = dict(meta, edited_frames=sorted(edits))
        for k in ("image", "frames", "unity", "slot_w", "slot_h", "sheet_w", "sheet_h"):
            meta.pop(k, None)
        export_sheet(d / f"{name}.png", out, meta)
        (d / "frames.zip").unlink(missing_ok=True)
        return jsonify(dict(_job_payload(job, d, name), saved=sorted(edits)))
    except ValueError as e:
        return _error(UserError(str(e)))
    except Exception as e:
        return _error(e)


@app.get("/job/<job>/frames.zip")
def frames_zip(job):
    if not _valid_id(job) or not (_jobs() / job).is_dir():
        return "not found", 404
    d = _jobs() / job
    name = (d / "name.txt").read_text() if (d / "name.txt").exists() else None
    if name is None or not (d / f"{name}.json").exists():   # /process jobs keep their zip
        return send_from_directory(d, "frames.zip") if (d / "frames.zip").exists() \
            else ("not found", 404)
    meta = json.loads((d / f"{name}.json").read_text())
    cells = cut_cells(np.array(Image.open(d / f"{name}.png").convert("RGBA")), meta)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for k, c in enumerate(cells):
            b = io.BytesIO()
            Image.fromarray(c, "RGBA").save(b, "PNG")
            z.writestr(f"{name}_{k:02d}.png", b.getvalue())
    buf.seek(0)
    return send_file(buf, mimetype="application/zip", as_attachment=True,
                     download_name=f"{name}_frames.zip")


EXPORTS = ("godot", "atlas", "gif", "all")


@app.get("/job/<job>/export/<fmt>")
def export(job, fmt):
    """Other engine formats, always built from the latest saved sheet (hand edits
    included)."""
    if fmt not in EXPORTS:
        return "unknown format", 404
    if not _valid_id(job) or not (_jobs() / job).is_dir():
        return "not found", 404
    d = _jobs() / job
    name = (d / "name.txt").read_text() if (d / "name.txt").exists() else None
    if name is None or not (d / f"{name}.json").exists():
        return "not found", 404
    meta = json.loads((d / f"{name}.json").read_text())
    image = f"{name}.png"
    if fmt == "godot":
        data, mime, fn = exports.godot_tres(meta, image, name), "text/plain", f"{name}.tres"
    elif fmt == "atlas":
        data, mime, fn = exports.atlas_json(meta, image, name), "application/json", \
            f"{name}_atlas.json"
    else:
        png = (d / image).read_bytes()
        cells = cut_cells(np.array(Image.open(io.BytesIO(png)).convert("RGBA")), meta)
        if fmt == "gif":
            data, mime, fn = exports.animated_gif(cells, meta.get("fps")), "image/gif", \
                f"{name}.gif"
        else:
            data, mime, fn = exports.everything_zip(png, meta, name, cells), \
                "application/zip", f"{name}_all.zip"
    body = data.encode() if isinstance(data, str) else data
    inline = fmt == "gif" and request.args.get("download") != "1"
    return Response(body, mimetype=mime, headers={
        "Cache-Control": "no-store",
        "Content-Disposition": f'{"inline" if inline else "attachment"}; filename="{fn}"'})


@app.get("/job/<job>/<path:name>")
def job_file(job, name):
    if not _valid_id(job):
        return "bad job", 404
    as_download = request.args.get("download") == "1"
    return send_from_directory(_jobs() / job, name, as_attachment=as_download,
                               max_age=0)


# ----------------------------------------------------------------- older endpoints
def _subsample(frames, max_frames):
    if max_frames and len(frames) > max_frames:
        idx = np.unique(np.linspace(0, len(frames) - 1, max_frames).astype(int))
        return [frames[i] for i in idx]
    return frames


@app.post("/process")
def process():
    """Cut out every frame (or compare methods).  Used by scripts and tests."""
    try:
        job, d = _new_dir()
        src = _save_file(request.files.get("file"), d)
        form = request.form
        t0 = time.time()
        frames, durations, meta = load_animation(src)
        n_src = len(frames)
        if _num(form, "fps", 0):
            frames = resample_uniform(frames, durations, _num(form, "fps", 0))
        frames = _subsample(frames, _num(form, "max_frames", 40, int))
        frame_ms = meta["total_ms"] / max(1, len(frames))
        common = _common(form)
        plan = (list(COMPARE_VARIANTS) if form.get("compare") == "1"
                else [(_bg(form), _bg(form), form.get("defringe", "1") == "1")])
        variants = []
        for label, bg, fringe in plan:
            out, info = run_pipeline(frames, bg=bg, defringe=fringe, **common)
            save_frames(out, d / _slug(label))
            variants.append(dict(label=label, info=info, frames=[
                f"/job/{job}/{_slug(label)}/frame_{i:04d}.png" for i in range(len(out))]))
        with zipfile.ZipFile(d / "frames.zip", "w", zipfile.ZIP_STORED) as z:
            for v in plan:
                for p in sorted((d / _slug(v[0])).glob("frame_*.png")):
                    z.write(p, f"{_slug(v[0])}/{p.name}")
        return jsonify(job=job, variants=variants, frame_ms=frame_ms,
                       seconds=round(time.time() - t0, 1),
                       meta=dict(meta, source_frames=n_src, shown_frames=len(frames)))
    except Exception as e:
        return _error(e)


@app.post("/tests")
def run_tests():
    if not config.ENABLE_SELF_TEST:
        return jsonify(error="The self-test is switched off on this server"), 404
    r = subprocess.run([sys.executable, "-m", "pytest", "-q", "--no-header"], cwd=ROOT,
                       capture_output=True, text=True, timeout=600)
    return jsonify(ok=r.returncode == 0, output=(r.stdout + r.stderr)[-4000:])


# ----------------------------------------------------------------- start
def _free_port(start):
    for port in range(start, start + 20):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            if s.connect_ex(("127.0.0.1", port)) != 0:
                return port
    raise SystemExit("No free port found between %d and %d" % (start, start + 19))


def setup_logging():
    logging.basicConfig(level=getattr(logging, str(config.LOG_LEVEL).upper(), logging.INFO),
                        format="%(asctime)s %(levelname)s %(name)s: %(message)s")


def create_app():
    """For production servers that import the app (waitress-serve, gunicorn):
    `waitress-serve --call app:create_app`.  Prepares the data folder and logging."""
    setup_logging()
    _jobs()
    _prune()
    return app


def serve(host, port, threads):
    """waitress when available (a real, multi-threaded web server that also runs on
    Windows), Flask's development server otherwise."""
    try:
        from waitress import serve as waitress_serve
    except ImportError:
        log.warning("waitress is not installed; using Flask's development server")
        app.run(host=host, port=port, debug=False, threaded=True)
        return
    waitress_serve(app, host=host, port=port, threads=threads,
                   # roomier than the app's own limit, so an oversized upload gets the
                   # app's friendly "too large" message instead of a dropped connection
                   max_request_body_size=2 * app.config["MAX_CONTENT_LENGTH"] + 10_000_000,
                   ident="spritegen")


def main():
    ap = argparse.ArgumentParser(description="Sprite sheet maker (web app)")
    ap.add_argument("--host", default=config.HOST,
                    help="address to listen on (0.0.0.0 makes it reachable from other machines)")
    ap.add_argument("--port", type=int, default=config.PORT)
    ap.add_argument("--no-browser", action="store_true", help="do not open a browser tab")
    a = ap.parse_args()
    setup_logging()
    if config.CLEAN_ON_START:
        shutil.rmtree(app.config["JOBS_DIR"], ignore_errors=True)
    _jobs()
    local = a.host in ("127.0.0.1", "localhost")
    port = _free_port(a.port) if local else a.port
    url = f"http://127.0.0.1:{port}" if local else f"http://{a.host}:{port}"
    print(f"Sprite sheet maker running at {url}   (press Ctrl+C to stop)")
    print("  " + config.summary())
    if local and config.OPEN_BROWSER and not a.no_browser:
        threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    serve(a.host, port, config.SERVER_THREADS)


if __name__ == "__main__":
    main()
