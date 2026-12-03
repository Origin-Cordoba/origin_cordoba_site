"""AI cut-out: an optional background method for scenes the classic methods cannot read.

The classic methods find the background from colour (one flat colour), from motion (what
moves is the character) or from a colour model (GrabCut).  A cartoon or film scene breaks
all three: the background is painted, and parts of the character stand still.  Here a
neural network that was trained to find the main subject of a picture gives, for every
pixel, how likely it belongs to the character.

Two ready-made, open models from the rembg project (MIT licence), both IS-Net networks
(Qin et al., "Highly Accurate Dichotomous Image Segmentation", 2022):
    cartoon   isnet-anime         trained on anime and cartoon drawings
    general   isnet-general-use   trained on photos and everyday images
Neither one is best everywhere (on the test clips the cartoon model misses a Stitch scene
that the general model gets right, and the reverse for Patrick), so "auto" tries both on
one frame of the clip and keeps the one whose answer is clearer.

The models (about 170 MB each) are downloaded once into the models/ folder.  They run on
the CPU with onnxruntime; nothing is sent anywhere.  Results are cached per frame, so
moving the preview slider back and forth or building the sheet after the preview does
not run the network twice.
"""
import hashlib
import os
import threading
import urllib.request
from collections import OrderedDict
from pathlib import Path

import numpy as np

import config                    # noqa: E402  (reads .env and the models folder setting)

ROOT = Path(__file__).resolve().parent
MODEL_DIR = config.MODELS_DIR
URL = "https://github.com/danielgatis/rembg/releases/download/v0.0.0/{}.onnx"
MODELS = {"cartoon": ("isnet-anime", 176069933), "general": ("isnet-general-use", 178648008)}
MODEL_LABELS = {"cartoon": "cartoon", "general": "general"}
SIZE = 1024                       # the networks take a fixed 1024 x 1024 input
THRESHOLD = 0.5
CACHE_ITEMS = 400

_sessions = {}
_cache = OrderedDict()            # (model, frame hash) -> uint8 probability map
_choice = {}                      # clip hash -> chosen model

# In-browser version: the network runs in JavaScript (onnxruntime-web), which Python cannot
# wait for in the middle of the pipeline.  So a missing prediction is noted in `pending`
# and a blank map is used for now; the page then runs the network on every pending frame,
# hands the results back with store(), and repeats the request, which now finds them all.
EXTERNAL = None                   # dict(ready=bool) when predictions come from JavaScript
pending = OrderedDict()           # (model, frame hash) -> (1024 x 1024 x 3 uint8 input, h, w)
_lock = threading.Lock()


class NotReady(RuntimeError):
    """AI cut-out cannot run yet (runtime missing or models not downloaded)."""


_runtime = dict(error=None)
VC_REDIST = "https://aka.ms/vs/17/release/vc_redist.x64.exe"


def runtime_ok():
    """Can onnxruntime be imported?  The reason it cannot is kept for the page."""
    if EXTERNAL is not None:
        return True
    try:
        import onnxruntime  # noqa: F401
        _runtime["error"] = None
        return True
    except ImportError as e:
        msg = str(e)
        if "DLL load failed" in msg:
            _runtime["error"] = ("onnxruntime is installed but Windows could not load it. Install "
                                 f"the Microsoft Visual C++ Redistributable ({VC_REDIST}), then "
                                 "close and restart the app.")
        else:
            _runtime["error"] = None          # simply not installed: the page offers to install
        return False
    except Exception as e:
        _runtime["error"] = f"onnxruntime could not be loaded: {e}"
        return False


def model_path(name):
    return MODEL_DIR / f"{MODELS[name][0]}.onnx"


def installed(name):
    if EXTERNAL is not None:
        return bool(EXTERNAL.get("ready"))
    p = model_path(name)
    return p.exists() and p.stat().st_size == MODELS[name][1]


def ready():
    return runtime_ok() and all(installed(n) for n in MODELS)


def status():
    rt = runtime_ok()
    return dict(runtime=rt, runtime_error=_runtime["error"], models={n: installed(n) for n in MODELS},
                ready=ready(), download=dict(_download),
                size_mb=round(sum(s for _, s in MODELS.values()) / 1e6))


# ----------------------------------------------------------------- download
_download = dict(running=False, stage="", done=0, total=0, error=None)


def install_runtime():
    """pip install onnxruntime into the Python that runs this app (not whichever "python"
    is first on the PATH, which is the usual reason a separate install does not help)."""
    import importlib
    import subprocess
    import sys
    r = subprocess.run([sys.executable, "-m", "pip", "install", "--disable-pip-version-check",
                        "onnxruntime"], capture_output=True, text=True, timeout=900)
    importlib.invalidate_caches()
    if r.returncode != 0:
        lines = [l for l in (r.stderr or r.stdout).strip().splitlines() if l.strip()]
        detail = lines[-1] if lines else "pip failed"
        hint = ""
        if "No matching distribution" in detail or "from versions: none" in detail:
            hint = (" onnxruntime needs 64-bit Python 3.10 or newer; this app runs on Python "
                    f"{sys.version.split()[0]} ({'64' if sys.maxsize > 2 ** 32 else '32'}-bit).")
        raise RuntimeError(f"Installing onnxruntime failed: {detail}.{hint}")
    if not runtime_ok():
        raise RuntimeError(_runtime["error"] or "onnxruntime was installed but cannot be loaded "
                           "yet. Close and restart the app, then try again.")


def download(progress=None):
    """Fetch the missing models into MODEL_DIR (resumes from scratch on failure)."""
    MODEL_DIR.mkdir(parents=True, exist_ok=True)
    todo = [n for n in MODELS if not installed(n)]
    total = sum(MODELS[n][1] for n in todo)
    done = 0
    for n in todo:
        file, size = MODELS[n]
        part = model_path(n).with_suffix(".part")
        with urllib.request.urlopen(URL.format(file), timeout=60) as r, open(part, "wb") as out:
            while True:
                chunk = r.read(1 << 20)
                if not chunk:
                    break
                out.write(chunk)
                done += len(chunk)
                if progress:
                    progress(done, total)
        if part.stat().st_size != size:
            part.unlink()
            raise IOError(f"The {n} model download was incomplete. Try again.")
        part.replace(model_path(n))


def start_download(allow_install=True):
    """Set up AI in a background thread (install onnxruntime if needed, then download the
    models); the page polls status().  allow_install=False never runs pip (servers whose
    image should not change while running): a missing runtime is reported instead."""
    with _lock:
        if _download["running"] or ready():
            return
        _download.update(running=True, stage="", done=0, total=0, error=None)

    def work():
        try:
            if not runtime_ok():
                if _runtime["error"]:                 # installed but broken: pip will not help
                    raise RuntimeError(_runtime["error"])
                if not allow_install:
                    raise RuntimeError("onnxruntime is not installed on this server. Add it to "
                                       "the server (pip install onnxruntime) and restart.")
                _download["stage"] = "installing"
                install_runtime()
            _download["stage"] = "downloading"
            download(lambda d, t: _download.update(done=d, total=t))
        except RuntimeError as e:                    # shown on the page as it is
            _download["error"] = str(e)
        except Exception as e:
            _download["error"] = f"The download stopped: {e}. Check the internet connection and try again."
        finally:
            _download["running"] = False

    threading.Thread(target=work, daemon=True).start()


# ----------------------------------------------------------------- inference
def _session(name):
    if not runtime_ok():
        raise NotReady(_runtime["error"] or "AI cut-out is not set up yet. Choose AI under "
                       "Background and press Set up AI.")
    if not installed(name):
        raise NotReady("The AI models are not downloaded yet. Choose AI under Background and "
                       "press Set up AI, or run: python ai_cutout.py --download")
    if name not in _sessions:
        import onnxruntime as ort
        _sessions[name] = ort.InferenceSession(str(model_path(name)),
                                               providers=["CPUExecutionProvider"])
    return _sessions[name]


def _key(rgb):
    return hashlib.blake2b(np.ascontiguousarray(rgb).tobytes(), digest_size=16).hexdigest()


def probability(rgb, model):
    """Per-pixel chance (0..1, float32) that the pixel belongs to the subject."""
    import cv2
    k = (model, _key(rgb))
    with _lock:
        if k in _cache:
            _cache.move_to_end(k)
            return _cache[k].astype(np.float32) / 255.0
    h, w = rgb.shape[:2]
    x = cv2.resize(np.ascontiguousarray(rgb), (SIZE, SIZE), interpolation=cv2.INTER_LINEAR)
    if EXTERNAL is not None:
        if not EXTERNAL.get("ready"):
            raise NotReady("The AI models are not loaded yet. Press Set up AI first.")
        pending[k] = (x, h, w)
        return np.zeros((h, w), np.float32)
    s = _session(model)
    x = (x.astype(np.float32) / 255.0 - 0.5).transpose(2, 0, 1)[None]
    y = s.run(None, {s.get_inputs()[0].name: x})[0][0, 0]
    return _finish(k, y, h, w)


def _finish(k, y, h, w):
    """Network output (SIZE x SIZE) -> cached probability map at the frame's size."""
    import cv2
    y = np.asarray(y, np.float32)
    lo, hi = float(y.min()), float(y.max())
    y = (y - lo) / (hi - lo) if hi - lo > 1e-6 else np.zeros_like(y)
    p = cv2.resize(y, (w, h), interpolation=cv2.INTER_LINEAR).clip(0, 1)
    with _lock:
        _cache[k] = np.rint(p * 255).astype(np.uint8)
        while len(_cache) > CACHE_ITEMS:
            _cache.popitem(last=False)
    return p.astype(np.float32)


def take_pending():
    """In-browser version: the frames waiting for the network, as a list of
    (model, key, input bytes).  The input is 1024 x 1024 RGB uint8."""
    out = [(k[0], k[1], v[0].tobytes()) for k, v in pending.items()]
    return out


def store(model, key, output):
    """In-browser version: the network's 1024 x 1024 float output for a pending frame."""
    k = (model, key)
    if k not in pending:
        return
    _, h, w = pending.pop(k)
    _finish(k, np.frombuffer(output, np.float32).reshape(SIZE, SIZE), h, w)


def clarity(p):
    """How sure a probability map is: 1 when every pixel is clearly in or out.  An answer
    that keeps almost nothing or almost everything scores 0 (the model saw no subject)."""
    area = float((p >= THRESHOLD).mean())
    if not 0.01 <= area <= 0.92:
        return 0.0
    return float(np.abs(2 * p - 1).mean())


def choose_model(ref):
    """Pick the model for a clip by trying both on its middle frame (cached per clip)."""
    mid = ref[len(ref) // 2][..., :3]
    k = _key(mid)
    if k in _choice:
        return _choice[k]
    waiting = len(pending)
    scores = {n: clarity(probability(mid, n)) for n in MODELS}
    best = max(scores, key=scores.get)
    if len(pending) == waiting:              # real answers, not placeholders: remember
        _choice[k] = best
    return best


def masks_ai(frames, ref=None, model="auto"):
    """Character masks from the network, one per frame."""
    if model not in ("auto", *MODELS):
        raise ValueError(f"Unknown AI model '{model}'. Use auto, cartoon or general")
    ref = ref if ref is not None else frames
    name = choose_model(ref) if model == "auto" else model
    masks_ai.last_model = name
    return [probability(f[..., :3], name) >= THRESHOLD for f in frames]


masks_ai.last_model = None


if __name__ == "__main__":
    import sys
    if "--download" in sys.argv:
        def show(d, t):
            print(f"\r{d / 1e6:6.0f} of {t / 1e6:.0f} MB", end="", flush=True)
        download(show)
        print("\nAI models ready in", MODEL_DIR)
    else:
        print(status())
