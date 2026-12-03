"""Pack equal-size cells into a sprite sheet and export PNG + JSON for Unity."""
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image


def sheet_layout(n, cell_w, cell_h, columns=None, padding=0):
    """Grid geometry.  `padding` is a border around every cell, so each cell sits in a
    slot of (cell_w + 2p) x (cell_h + 2p) and the sheet is columns * slot_w by
    rows * slot_h.  With padding 0 that is exactly columns * cell_w by rows * cell_h."""
    if n < 1:
        raise ValueError("need at least one frame")
    if padding < 0:
        raise ValueError("padding must be >= 0")
    columns = int(columns) if columns else math.ceil(math.sqrt(n))
    if columns < 1:
        raise ValueError("columns must be >= 1")
    columns = min(columns, n)
    rows = math.ceil(n / columns)
    slot_w, slot_h = cell_w + 2 * padding, cell_h + 2 * padding
    return dict(cell_w=int(cell_w), cell_h=int(cell_h), columns=columns, rows=rows,
                frame_count=int(n), padding=int(padding), slot_w=slot_w, slot_h=slot_h,
                sheet_w=columns * slot_w, sheet_h=rows * slot_h)


def frame_rects(layout):
    """Pixel rectangle (x, y, w, h) of each frame, row-major, y measured from the top."""
    p, c = layout["padding"], layout["columns"]
    return [dict(index=k, x=(k % c) * layout["slot_w"] + p, y=(k // c) * layout["slot_h"] + p,
                 w=layout["cell_w"], h=layout["cell_h"]) for k in range(layout["frame_count"])]


def build_sheet(frames, columns=None, padding=0, extrude=False):
    """Row-major grid on a transparent background.  Returns (sheet, layout).

    extrude=True copies each cell's outer pixels into its padding border, which stops
    colour bleeding when the texture is filtered or mip-mapped.
    """
    h, w = frames[0].shape[:2]
    if any(f.shape != (h, w, 4) for f in frames):
        raise ValueError("all cells must have the same size")
    lay = sheet_layout(len(frames), w, h, columns, padding)
    sheet = np.zeros((lay["sheet_h"], lay["sheet_w"], 4), np.uint8)
    for k, f in enumerate(frames):
        r, c = divmod(k, lay["columns"])
        y0, x0 = r * lay["slot_h"], c * lay["slot_w"]
        cell = np.pad(f, ((padding, padding), (padding, padding), (0, 0)), mode="edge") \
            if (extrude and padding) else None
        if cell is not None:
            sheet[y0:y0 + lay["slot_h"], x0:x0 + lay["slot_w"]] = cell
        else:
            sheet[y0 + padding:y0 + padding + h, x0 + padding:x0 + padding + w] = f
    return sheet, lay


def _jsonable(o):
    if isinstance(o, dict):
        return {str(k): _jsonable(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)):
        return [_jsonable(v) for v in o]
    if isinstance(o, np.generic):
        return o.item()
    if isinstance(o, np.ndarray):
        return _jsonable(o.tolist())
    return o


def export_sheet(path, sheet, meta):
    """Write the PNG and a JSON file next to it (same name, .json).  Returns both paths.

    meta must hold the layout (cell_w, cell_h, columns, rows, frame_count, padding) plus
    fps, loop and settings.  The layout is checked against the image so the JSON can
    never disagree with the PNG.
    """
    path = Path(path)
    if path.suffix.lower() != ".png":
        path = path.with_suffix(".png")
    lay = sheet_layout(meta["frame_count"], meta["cell_w"], meta["cell_h"],
                       meta["columns"], meta.get("padding", 0))
    if lay["rows"] != meta["rows"] or sheet.shape != (lay["sheet_h"], lay["sheet_w"], 4):
        raise ValueError(f"sheet is {sheet.shape[1]}x{sheet.shape[0]} but the layout says "
                         f"{lay['sheet_w']}x{lay['sheet_h']}")
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(sheet, "RGBA").save(path)          # PNG is lossless: exact round trip
    p = lay["padding"]
    data = dict(meta)
    data.update(lay)
    data.setdefault("pivot", [0.5, 0.0])
    data["image"] = path.name
    data["frames"] = frame_rects(lay)
    data["unity"] = dict(slice="Grid By Cell Size", pixel_size=[lay["cell_w"], lay["cell_h"]],
                         offset=[p, p], padding=[2 * p, 2 * p], pivot="Bottom",
                         sprite_mode="Multiple", filter_mode="Point", compression="None")
    json_path = path.with_suffix(".json")
    json_path.write_text(json.dumps(_jsonable(data), indent=2))
    return path, json_path


def compose_edited(sheet, meta, edits):
    """Return a copy of `sheet` with some cells replaced by hand-edited versions.

    edits: {frame_index: cell_h x cell_w x 4 uint8}.  Untouched cells stay bit-exact.
    If the sheet was built with extrusion, the padding border of an edited cell is
    rebuilt from its new edge pixels, so filtering in the game cannot bleed old pixels.
    """
    lay = sheet_layout(meta["frame_count"], meta["cell_w"], meta["cell_h"],
                       meta["columns"], meta.get("padding", 0))
    if sheet.shape != (lay["sheet_h"], lay["sheet_w"], 4):
        raise ValueError("sheet size does not match its layout")
    extrude = bool(meta.get("settings", {}).get("extrude")) and lay["padding"] > 0
    p, cw, ch = lay["padding"], lay["cell_w"], lay["cell_h"]
    out = sheet.copy()
    for k, cell in edits.items():
        k = int(k)
        if not 0 <= k < lay["frame_count"]:
            raise ValueError(f"frame {k} does not exist (the sheet has {lay['frame_count']})")
        cell = np.asarray(cell, np.uint8)
        if cell.shape != (ch, cw, 4):
            raise ValueError(f"frame {k} must be {cw}x{ch} RGBA, got {cell.shape}")
        r, c = divmod(k, lay["columns"])
        y0, x0 = r * lay["slot_h"], c * lay["slot_w"]
        if extrude:
            out[y0:y0 + lay["slot_h"], x0:x0 + lay["slot_w"]] = \
                np.pad(cell, ((p, p), (p, p), (0, 0)), mode="edge")
        else:
            out[y0 + p:y0 + p + ch, x0 + p:x0 + p + cw] = cell
    return out


def cut_cells(sheet, meta):
    """The frames of a sheet as separate arrays, in order (uses the JSON layout)."""
    lay = sheet_layout(meta["frame_count"], meta["cell_w"], meta["cell_h"],
                       meta["columns"], meta.get("padding", 0))
    return [sheet[r["y"]:r["y"] + r["h"], r["x"]:r["x"] + r["w"]].copy()
            for r in frame_rects(lay)]
