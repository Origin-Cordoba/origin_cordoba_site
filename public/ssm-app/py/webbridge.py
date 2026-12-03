"""Bridge between the in-browser worker (worker.js) and the Flask app.

The worker hands over each request the page makes; the Flask test client answers it
exactly as the real server would.  Background tasks run inline (Python has no threads
here), and their progress goes straight to the page through the worker.
"""
import io
import json

import ai_cutout
import app as webapp
import tasks

try:                                   # inside Pyodide: forward progress to the page
    import js

    def _progress(_task, fraction, stage):
        # while frames wait for the AI this pass is only collecting them (see worker.js)
        js.ssmProgress(fraction, stage, bool(ai_cutout.pending))

    tasks.progress_hook = _progress
except ImportError:                    # plain Python (tests)
    pass

ai_cutout.EXTERNAL = {"ready": False}
client = webapp.create_app().test_client()


def handle(method, url, fields_json, files):
    """(status, headers, body bytes) for one request from the page."""
    data = dict(json.loads(fields_json))
    for key, name, buf in files:
        data[key] = (io.BytesIO(bytes(buf)), name)
    if method == "POST":
        r = client.post(url, data=data, content_type="multipart/form-data")
    else:
        r = client.get(url)
    headers = {k.lower(): v for k, v in r.headers.items()}
    return r.status_code, headers, r.get_data()


def pending_ai():
    """Frames waiting for the AI network: [(model, key, input bytes)]."""
    return ai_cutout.take_pending()


def store_ai(model, key, output):
    ai_cutout.store(model, key, bytes(output))


def set_ai_ready(ready):
    ai_cutout.EXTERNAL["ready"] = bool(ready)
