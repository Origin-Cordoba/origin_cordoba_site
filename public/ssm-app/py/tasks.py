"""Background tasks: long work (building a sheet, preparing playback) runs here so the
page can show real progress and offer Cancel, and a server never holds a request open
for a minute.

Each task's state lives in a small JSON file (<data>/tasks/<id>.json), not only in
memory.  So the page may ask any server process about it, and a restart does not leave
the page waiting forever.  The work itself runs in a thread pool in the process that
accepted it.

A task function receives a `progress(fraction, stage)` callback.  Calling it records how
far the work is, and raises Cancelled when the person pressed Cancel, which stops the
work at the next step.
"""
import json
import logging
import os
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

log = logging.getLogger("spritegen.tasks")


progress_hook = None     # optional callable(task_id, fraction, stage): the browser version
                         # forwards progress to the page as it happens


INLINE_KEEP = 6          # tasks remembered by the in-browser version (see _keep_latest)


class Cancelled(Exception):
    """The person cancelled the task."""


class Busy(Exception):
    """Too many tasks are waiting; try again shortly."""


class Runner:
    def __init__(self, root, workers=2, max_queue=8, keep_seconds=3600, inline=False):
        self.root = Path(root)
        self.inline = inline
        self.pool = None if inline else ThreadPoolExecutor(max_workers=max(1, workers),
                                                           thread_name_prefix="task")
        self.max_queue = max_queue
        self.keep_seconds = keep_seconds
        self._lock = threading.Lock()
        self._active = 0

    # ------------------------------------------------------------ files
    def _dir(self):
        d = self.root / "tasks"
        d.mkdir(parents=True, exist_ok=True)
        return d

    def _path(self, tid):
        return self._dir() / f"{tid}.json"

    def _write(self, tid, **state):
        p = self._path(tid)
        tmp = p.with_suffix(f".{threading.get_ident()}.tmp")
        tmp.write_text(json.dumps(state))
        os.replace(tmp, p)                        # readers never see half a file

    # ------------------------------------------------------------ API
    def submit(self, kind, fn, *args, **kwargs):
        """Start fn(progress, *args, **kwargs) in the background.  Returns the task id.

        With inline=True on the runner (the in-browser version, where Python has no
        threads) the work runs right here and is finished when submit returns."""
        if self.inline:
            tid = uuid.uuid4().hex
            self._write(tid, id=tid, kind=kind, status="queued", progress=0.0,
                        stage="Starting", created=time.time())
            with self._lock:
                self._active += 1
            self._run(tid, kind, fn, args, kwargs)
            self._keep_latest(INLINE_KEEP)
            return tid
        with self._lock:
            if self._active >= self.max_queue:
                raise Busy("The server is busy right now. Try again in a minute.")
            self._active += 1
        tid = uuid.uuid4().hex
        self._write(tid, id=tid, kind=kind, status="queued", progress=0.0,
                    stage="Waiting for a free worker", created=time.time())
        self._prune()
        self.pool.submit(self._run, tid, kind, fn, args, kwargs)
        return tid

    def get(self, tid):
        try:
            return json.loads(self._path(tid).read_text())
        except (FileNotFoundError, json.JSONDecodeError):
            return None

    def cancel(self, tid):
        st = self.get(tid)
        if st is None:
            return False
        (self._dir() / f"{tid}.cancel").touch()
        return True

    # ------------------------------------------------------------ work
    def _cancelled(self, tid):
        return (self._dir() / f"{tid}.cancel").exists()

    def _run(self, tid, kind, fn, args, kwargs):
        t0 = time.time()
        last = [0.0]

        def progress(frac, stage=None):
            if self._cancelled(tid):
                raise Cancelled()
            now = time.time()
            if progress_hook is not None:
                progress_hook(tid, float(frac), stage or "")
            if now - last[0] >= 0.15 or frac >= 1.0:        # a few updates a second is plenty
                last[0] = now
                cur = self.get(tid) or {}
                self._write(tid, id=tid, kind=kind, status="running",
                            progress=round(max(0.0, min(1.0, float(frac))), 3),
                            stage=stage or cur.get("stage", "Working"),
                            created=cur.get("created", t0))

        try:
            if self._cancelled(tid):
                raise Cancelled()
            progress(0.0, "Starting")
            result = fn(progress, *args, **kwargs)
            self._write(tid, id=tid, kind=kind, status="done", progress=1.0, stage="Done",
                        result=result, seconds=round(time.time() - t0, 1), created=t0)
        except Cancelled:
            self._write(tid, id=tid, kind=kind, status="cancelled", progress=0.0,
                        stage="Cancelled", created=t0)
        except Exception as e:                     # shown to the person
            from app_errors import public_message
            msg, extra = public_message(e)
            if not extra.get("expected"):
                log.exception("task %s (%s) failed", tid, kind)
            self._write(tid, id=tid, kind=kind, status="error", progress=0.0, stage="Failed",
                        error=msg, created=t0, **{k: v for k, v in extra.items() if k != "expected"})
        finally:
            with self._lock:
                self._active -= 1
            try:
                (self._dir() / f"{tid}.cancel").unlink()
            except FileNotFoundError:
                pass

    def _keep_latest(self, keep):
        """Forget all but the newest `keep` tasks.  In the browser the files live in memory
        and a playback result holds every frame as a picture, so they must not pile up; the
        page reads a result right after the task, so older ones are never asked for."""
        files = sorted(self._dir().glob("*.json"), key=lambda p: p.stat().st_mtime, reverse=True)
        for p in files[keep:]:
            try:
                p.unlink()
            except OSError:
                pass

    def _prune(self):
        """Forget finished tasks after keep_seconds."""
        cutoff = time.time() - self.keep_seconds
        for p in self._dir().glob("*.json"):
            try:
                if p.stat().st_mtime < cutoff:
                    p.unlink()
            except OSError:
                pass
