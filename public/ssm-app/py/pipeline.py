"""One shared processing pipeline, used by main.py and the web UI.

Order: denoise -> segment -> deblur -> apply mask.
Segmenting before deblurring keeps sharpening ripples out of the silhouette.
"""
from background import (apply_background, apply_masks, remove_background,
                        remove_colors, apply_keep, to_hex, parse_color)
from restore import restore_frames


def run_pipeline(frames, denoise="none", deblur="none", blur_sigma=1.5,
                 bg="none", smooth=False, defringe=True, pockets=True,
                 colors=None, color_tol=30, color_mode="everywhere",
                 keep_colors=None, keep_tol=30, edge_smooth=1.0, base_out=None,
                 bg_ref=None, soft_edges=False, ai_model="auto", keep="one", progress=None):
    """Return (rgba_frames, info). info records what was actually applied.

    progress(fraction, stage): optional callback for the page's progress bar.  When every
    frame can be handled on its own (no temporal step), the frames are processed in
    small groups so the bar moves; the result is the same as in one go.

    base_out: pass an empty list to receive the frames after denoise and deblur but
    before any cut-out.  The frame editor uses them as the "restore" layer.
    bg_ref: the whole clip when `frames` is only part of it (one-frame previews); the
    automatic choice and the motion method look at all of it."""
    if progress is not None and len(frames) > 1:
        return _run_in_parts(frames, progress, dict(
            denoise=denoise, deblur=deblur, blur_sigma=blur_sigma, bg=bg, smooth=smooth,
            defringe=defringe, pockets=pockets, colors=colors, color_tol=color_tol,
            color_mode=color_mode, keep_colors=keep_colors, keep_tol=keep_tol,
            edge_smooth=edge_smooth, base_out=base_out, bg_ref=bg_ref,
            soft_edges=soft_edges, ai_model=ai_model, keep=keep))
    info = {}
    if denoise != "none":
        frames = restore_frames(frames, denoise, "none")
        info["denoise"] = denoise

    seg_frames = frames
    if deblur != "none":
        kw = {"sigma": blur_sigma} if deblur in ("unsharp", "wiener", "rl") else {}
        frames = restore_frames(frames, "none", deblur, deblur_kw=kw)
        info["deblur"] = deblur

    if base_out is not None:
        base_out[:] = frames
    if bg != "none":
        extra = dict(ai_model=ai_model) if bg == "ai" else {}
        _, masks, used = remove_background(seg_frames, bg, smooth=smooth, fringe=False,
                                         pockets=pockets, edge_smooth=edge_smooth,
                                         ref_frames=bg_ref, keep=keep, **extra)
        frames, masks = apply_background(frames, masks, ref_frames=seg_frames,
                                         fringe=defringe and used != "existing",
                                         edge_smooth=0.0 if used == "existing" else edge_smooth,
                                         soft=soft_edges)
        frames = apply_masks(frames, masks)
        info["bg_method"] = used
        info["characters"] = keep
        if used == "ai":
            from ai_cutout import masks_ai
            info["ai_model"] = masks_ai.last_model
        if soft_edges:
            info["soft_edges"] = True
    if colors:
        frames = remove_colors(frames, colors, ref_frames=seg_frames,
                               tol=color_tol, mode=color_mode,
                               keep_colors=keep_colors, keep_tol=keep_tol)
        info["removed_colors"] = [to_hex(parse_color(c)) if isinstance(c, str) else to_hex(c)
                                  for c in colors]
    if keep_colors:
        frames = apply_keep(frames, keep_colors, ref_frames=seg_frames, keep_tol=keep_tol)
        info["kept_colors"] = [to_hex(parse_color(c)) if isinstance(c, str) else to_hex(c)
                               for c in keep_colors]
    return frames, info


# ---------------------------------------------------------------------------
# Sprite sheet flow
# ---------------------------------------------------------------------------
DEFAULT_SHEET_FRAMES = 8
AUTO_MERGE_SHARE = 0.10      # auto-merge held poses when at least this share of frames repeat


def prepare_cycle(frames, durations, loop_detect=True, collapse_holds=None, frame_range=None):
    """Held poses -> loop detection -> one cycle.  Shared by the sheet builder and the
    page's clip analysis, so both always report the same numbers.

    collapse_holds: True merges repeated frames, False keeps them, None (auto) merges
    them when at least 10 percent of the frames are repeats.
    frame_range: (first, last), 1-based and inclusive: only these frames of the clip are
    used (the person picked the loop by hand, or cut away a start and end).
    Returns (cycle, cycle_ms, loop, notes, merged, phases).  phases is None, or for a
    folded cycle (see loop.find_loop) where each frame sits in the cycle (0..1).
    """
    from loop import (collapse_holds as _collapse, count_repeats, find_loop,
                      trim_to_cycle)

    notes = []
    if frame_range:
        a, b = _clip_range(frame_range, len(frames))
        frames, durations = list(frames[a:b]), list(durations[a:b])
    n_src = len(frames)
    repeats = count_repeats(frames)
    merge = collapse_holds if collapse_holds is not None else (
        repeats >= max(1, AUTO_MERGE_SHARE * n_src))
    merged = 0
    if merge and repeats:
        frames, durations = _collapse(frames, durations)
        merged = n_src - len(frames)
        notes.append(f"Merged {merged} repeated frames (the clip holds each pose for "
                     "several frames)")
    if loop_detect and len(frames) > 1:
        loop = find_loop(frames)
    else:
        loop = dict(start=0, period=len(frames), seam_error=None, confidence=None,
                    kind="disabled" if len(frames) > 1 else "single", n_frames=len(frames),
                    n_cycles=1, dropped_tail=0)
    cycle, cycle_ms = trim_to_cycle(frames, durations, loop)
    phases = loop.pop("_phases", None)
    loop.pop("_order", None)
    if loop["kind"] == "folded":
        notes.append(f"The cycle is {loop['cycle_frames']:.1f} frames long, not a whole number, "
                     f"so frames from all {loop['cycles']:.1f} repeats were put in order to "
                     "build one smooth cycle")
    elif loop["kind"] == "whole_clip" and loop["confidence"] is not None and loop["confidence"] < 0.5:
        notes.append("No clear loop found, so the whole clip is used as one cycle. If the "
                     "animation repeats in the clip, set the first and last frame of one loop "
                     "under Advanced settings, Loop and timing")
    return cycle, cycle_ms, loop, notes, merged, phases


def _clip_range(frame_range, n):
    """(first, last) 1-based inclusive -> slice bounds, checked."""
    try:
        a, b = (int(v) for v in frame_range)
    except (TypeError, ValueError) as e:
        raise ValueError("The first and last frame must be whole numbers") from e
    if not (1 <= a <= n and 1 <= b <= n):
        raise ValueError(f"The first and last frame must be between 1 and {n}")
    if b < a:
        raise ValueError("The last frame must come after the first frame")
    return a - 1, b


def analyze_clip(frames, durations, loop_detect=True, collapse_holds=None, frame_range=None,
                 camera=False):
    """What the page shows after an upload: loop, merged holds, how many frames a sheet
    can hold, and (with camera=True) whether the camera moves."""
    cycle, cycle_ms, loop, notes, merged, _ = prepare_cycle(frames, durations, loop_detect,
                                                            collapse_holds, frame_range)
    info = dict(loop=loop, merged=merged, notes=notes, cycle_length=len(cycle),
                cycle_ms=float(sum(cycle_ms)), source_frames=len(frames))
    if camera:
        info["camera"] = _camera(frames, frame_range)
    return info


def _camera(frames, frame_range):
    """Camera movement in the part of the clip in use (see camera.py)."""
    from camera import camera_motion
    if frame_range:
        a, b = _clip_range(frame_range, len(frames))
        frames = frames[a:b]
    try:
        return camera_motion(frames)
    except Exception:          # a check that fails must never block the clip
        return dict(kind="still")


PER_FRAME_METHODS = ("flood", "lineart", "grabcut", "ai", "existing", "none")


def _run_in_parts(frames, progress, kw):
    """run_pipeline with progress: frame by frame (in small groups) when nothing needs
    the whole clip at once, else in one go with a progress mark before and after."""
    from background import choose_method
    ref = kw["bg_ref"] if kw["bg_ref"] is not None else frames
    method = choose_method(ref) if kw["bg"] == "auto" else kw["bg"]
    stage = "Removing the background" if method != "none" else "Cleaning up the frames"
    independent = (method in PER_FRAME_METHODS and not kw["smooth"]
                   and kw["denoise"] != "temporal")
    kw = dict(kw, bg=method, bg_ref=ref)
    if not independent:
        progress(0.0, stage + " (whole clip at once)")
        out, info = run_pipeline(frames, **kw)
        progress(1.0, stage)
        return out, info
    base_out = kw.pop("base_out")
    n = len(frames)
    step = max(1, min(8, n // 12))
    out, base, info = [], [], {}
    for s in range(0, n, step):
        progress(s / n, f"{stage}: frame {s + 1} of {n}")
        part_base = [] if base_out is not None else None
        part, info = run_pipeline(frames[s:s + step], base_out=part_base, **kw)
        out += part
        if part_base is not None:
            base += part_base
    if base_out is not None:
        base_out[:] = base
    progress(1.0, stage)
    return out, info


def _span(progress, a, b):
    """A progress callback for the part of the work between a and b."""
    if progress is None:
        return None
    return lambda f, stage=None: progress(a + (b - a) * f, stage)


def run_sheet_pipeline(frames, durations, n_frames=None, cell=None, cell_height=None,
                       align="static", columns=None, padding=0, extrude=False,
                       resize="lanczos", alpha_threshold=None, loop_detect=True,
                       playback_fps=None, collapse_holds=None, want_source=False,
                       style="original", palette_size=16, dither="ordered", progress=None,
                       all_frames=False, preset="auto", boost=True, cleanup=True, edges=True,
                       frame_range=None, **pipeline_kw):
    """load -> merge held poses -> loop detect and trim -> run_pipeline on the whole
    cycle -> sample N -> align and crop -> fit to cell -> pack.

    cell is (w, h); cell_height gives a height and derives the width from the aspect
    ratio.  With neither, cells keep the native size of the aligned crop (no resizing).
    pipeline_kw goes to run_pipeline (bg, denoise, deblur, ...).
    want_source: also build the "restore layer": the same frames, aligned and scaled in
    exactly the same way, but without the cut-out.  The editor paints from it.
    style="pixel": pixel-art look.  One palette of palette_size colours is built from all
    frames, then each frame is mapped to it with dither "none", "ordered" or "diffusion".
    Edges become hard (alpha 0 or 255).  The restore layer gets the same palette, so
    pixels painted back in the editor stay on it.

    progress(fraction, stage): optional callback for a progress bar (see run_pipeline).
    all_frames: cut out every frame of the cycle even when only some go into the sheet
    (the command line saves them all with --out).

    Returns dict(sheet, meta, cells, cycle_frames, indices, source_cells, source_sheet).
    meta is what export_sheet writes to JSON.
    """
    import warnings

    from align import align_frames, apply_alignment, cell_from_height, fit_frames
    from loop import count_repeats, playback_fps as _fps, sample_frames
    from sheet import build_sheet

    from pixelart import DITHERS, apply_palette, quantize_cells, to_hex as pal_hex

    if cell and cell_height:
        raise ValueError("give either cell or cell_height, not both")
    if style not in ("original", "pixel"):
        raise ValueError(f"Unknown style '{style}'. Use original or pixel")
    if style == "pixel":
        if dither not in DITHERS:
            raise ValueError(f"Unknown dithering '{dither}'. Use one of {DITHERS}")
        if not 2 <= int(palette_size) <= 256:
            raise ValueError("Palette size must be between 2 and 256 colours")
        if alpha_threshold is None:
            alpha_threshold = 128
    n_src = len(frames)
    if progress:
        progress(0.0, "Finding the loop")
    cycle, cycle_ms, loop, notes, merged, phases = prepare_cycle(
        frames, durations, loop_detect, collapse_holds, frame_range)
    repeats = 0 if merged else count_repeats(cycle)

    # temporal methods (denoise=temporal, median, smooth) need every frame of the cycle
    base = [] if want_source else None
    n = int(n_frames) if n_frames else min(DEFAULT_SHEET_FRAMES, len(cycle))
    temporal = (pipeline_kw.get("smooth") or pipeline_kw.get("denoise") == "temporal")
    bg = pipeline_kw.get("bg", "none")
    if bg == "auto":
        from background import choose_method
        bg = choose_method(cycle)
        pipeline_kw = dict(pipeline_kw, bg=bg)
    if bg in PER_FRAME_METHODS and not temporal and not all_frames:
        # every frame is cut out on its own here, so only the frames that go into the
        # sheet are processed (much faster for long clips, the same result); the whole
        # clip still decides the method and, for AI, the model
        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always")
            _, idx = sample_frames(cycle, n, phases)
        kw = dict(pipeline_kw)
        kw.setdefault("bg_ref", cycle)
        part, info = run_pipeline([cycle[i] for i in idx], base_out=base,
                                  progress=_span(progress, 0.08, 0.85), **kw)
        cycle_out = [None] * len(cycle)
        full_base = [None] * len(cycle) if base is not None else None
        for k, i in enumerate(idx):
            cycle_out[i] = part[k]
            if full_base is not None:
                full_base[i] = base[k]
        base = full_base
        picked = list(part)
    else:
        cycle_out, info = run_pipeline(cycle, base_out=base,
                                       progress=_span(progress, 0.08, 0.85), **pipeline_kw)
        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always")
            picked, idx = sample_frames(cycle_out, n, phases)
    notes += [str(w.message) for w in caught]

    if repeats and count_repeats(picked) > 0:
        notes.append(f"{count_repeats(picked)} of the {len(picked)} sampled frames repeat the one "
                     "before (the clip holds poses for several frames). To leave them out, set "
                     "Repeated frames to Always merge under Advanced settings, Loop and timing")
    if all(int(f[..., 3].min()) == 255 for f in picked):
        notes.append("The frames have no transparent areas, so cropping and alignment use the "
                     "whole picture. Pick a background option to cut the character out")

    if progress:
        progress(0.86, "Lining up the frames")
    aligned, ainfo = align_frames(picked, align)
    aw, ah = ainfo["size"]
    if cell:
        cw, ch = int(cell[0]), int(cell[1])
    elif cell_height:
        cw, ch = cell_from_height(aw, ah, int(cell_height))
    else:
        cw, ch = aw, ah
    if cw < 1 or ch < 1:
        raise ValueError("cell size must be at least 1x1")
    cells, finfo = fit_frames(aligned, cw, ch, resize, True, alpha_threshold)
    if min(cw, ch) < 8 or finfo["scale"] < 0.02:
        notes.append(f"Cells are tiny ({cw}x{ch}, scale {finfo['scale']:.3f}); the sprites will "
                     "be unreadable. Did you mean a larger cell size?")

    palette = None
    if style == "pixel":
        if progress:
            progress(0.9, "Making the pixel-art palette")
        cells, palette = quantize_cells(cells, int(palette_size), dither, preset=preset,
                                        boost=boost, cleanup=cleanup, edges=edges)
    if progress:
        progress(0.95, "Packing the sheet")

    sheet, layout = build_sheet(cells, columns, padding, extrude)
    source_cells = source_sheet = None
    if want_source:
        src_aligned = apply_alignment([base[i] for i in idx], ainfo)
        source_cells, _ = fit_frames(src_aligned, cw, ch, resize, True, None)
        if palette is not None:
            source_cells = [apply_palette(c, palette, dither) for c in source_cells]
        source_sheet, _ = build_sheet(source_cells, columns, padding, False)

    cycle_s = sum(cycle_ms) / 1000.0
    fps = float(playback_fps) if playback_fps else _fps(len(cells), cycle_ms)
    meta = dict(layout)
    meta.update(
        fps=fps, pivot=[0.5, 0.0],
        loop=dict(loop, cycle_ms=float(sum(cycle_ms)), source_frames=n_src,
                  sampled_indices=idx, fps_overridden=bool(playback_fps)),
        settings=dict(frames=len(cells), align=ainfo["mode"], align_offsets=ainfo["offsets"],
                      crop_box=ainfo["box"], resize=finfo["method"], scale=finfo["scale"],
                      premultiplied_alpha=True, alpha_threshold=alpha_threshold,
                      extrude=bool(extrude), loop_detect=bool(loop_detect),
                      collapse_holds=bool(merged), merged_frames=int(merged),
                      cycle_seconds=cycle_s, pipeline=info, style=style,
                      **(dict(palette_size=int(palette_size), dither=dither, preset=preset,
                              boost=bool(boost), cleanup=bool(cleanup), shaded_edges=bool(edges),
                              palette=pal_hex(palette)) if palette is not None else {})),
        edited_frames=[],
        warnings=notes)
    return dict(sheet=sheet, meta=meta, cells=cells, cycle_frames=cycle_out, indices=idx,
                source_cells=source_cells, source_sheet=source_sheet)
