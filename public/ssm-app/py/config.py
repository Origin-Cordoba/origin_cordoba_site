"""Settings for the web app, read from environment variables.

Every setting has a default that suits running on your own computer, so nothing has to be
set for local use.  On a server, set them in the environment (or in a .env file next to
this one; see .env.example).  DEPLOY.md explains the ones that matter online.
"""
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def _load_dotenv(path=ROOT / ".env"):
    """Read KEY=value lines from .env without overriding real environment variables."""
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


_load_dotenv()


def _env(name, default, cast=str):
    raw = os.environ.get("SPRITEGEN_" + name)
    if raw is None or raw == "":
        return default
    if cast is bool:
        return raw.strip().lower() in ("1", "true", "yes", "on")
    return cast(raw)


# where the app listens.  127.0.0.1 = only this computer; 0.0.0.0 = reachable from outside
HOST = _env("HOST", "127.0.0.1")
PORT = _env("PORT", int(os.environ.get("PORT", 5000)), int)   # many hosts set PORT
OPEN_BROWSER = _env("OPEN_BROWSER", True, bool)              # local use: open a tab

def _path(p):
    """Relative paths in settings are relative to the app folder, not the shell's."""
    p = Path(p).expanduser()
    return p if p.is_absolute() else (ROOT / p).resolve()


# storage
DATA_DIR = _path(_env("DATA_DIR", "web_jobs"))
MODELS_DIR = _path(_env("MODELS", "models"))                # AI models (downloaded once)
CLEAN_ON_START = _env("CLEAN_ON_START", True, bool)         # wipe old jobs at start-up
JOB_TTL_MINUTES = _env("JOB_TTL_MINUTES", 180, int)         # jobs older than this are deleted
MAX_JOBS = _env("MAX_JOBS", 200, int)                       # and never more than this many
MAX_CLIPS = _env("MAX_CLIPS", 0, int)                       # uploaded clips kept (0: no own limit)

# limits (protect the server from huge files)
MAX_UPLOAD_MB = _env("MAX_UPLOAD_MB", 100, int)
WEB_MAX_SIDE = _env("MAX_SIDE", 1280, int)                  # bigger frames are shrunk to this
MAX_SOURCE_FRAMES = _env("MAX_FRAMES", 400, int)            # frames in one clip
MAX_DECODED_MB = _env("MAX_DECODED_MB", 1500, int)          # decoded clip size in memory
CLIP_CACHE_MB = _env("CLIP_CACHE_MB", 600, int)             # decoded clips kept in memory

# background work: how many sheets are built at the same time, and how many may wait
WORKERS = _env("WORKERS", 2, int)
MAX_QUEUE = _env("MAX_QUEUE", 8, int)
SERVER_THREADS = _env("THREADS", 8, int)                     # threads answering requests

INLINE_TASKS = _env("INLINE_TASKS", False, bool)             # no threads (browser version)

# features
ENABLE_AI = _env("ENABLE_AI", True, bool)                    # AI cut-out option
ENABLE_SELF_TEST = _env("ENABLE_SELF_TEST", True, bool)      # the "Run self-test" button
ALLOW_AI_INSTALL = _env("ALLOW_AI_INSTALL", True, bool)      # page may pip-install onnxruntime

LOG_LEVEL = _env("LOG_LEVEL", "INFO")


def summary():
    """Settings worth printing at start-up."""
    return (f"data in {DATA_DIR}, uploads up to {MAX_UPLOAD_MB} MB, {WORKERS} worker(s), "
            f"AI {'on' if ENABLE_AI else 'off'}")
