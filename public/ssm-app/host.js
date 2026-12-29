/* Sprite Sheet Maker, in-browser host.

   The tool's page (app.js) talks to "a server".  On a website there is no Python server,
   so this file answers those requests instead, by passing them to worker.js, where the
   tool's Python code runs in the browser.  Nothing is uploaded anywhere.

   It also: decodes MP4 videos with the browser's own video player (the browser build of
   OpenCV cannot read video), turns results into files the browser can show and download,
   restarts Python when the person cancels a long build, downloads and caches the AI
   models, and follows the website's light or dark theme.
*/
(function () {
  'use strict';
  const BASE = new URL('.', document.currentScript.src).href;
  let cfg = null;
  let worker = null, booting = null;
  let seq = 0;
  const waiting = new Map();          // request id -> {resolve, reject, url}
  const queue = [];                   // requests not yet sent; one runs at a time
  let current = null;
  let lastClip = null;                // {id, file} of the last upload, replayed after a restart
  let pendingClip = null;             // the upload being sent
  const alias = new Map();            // old clip id -> clip id in the restarted worker
  const blobUrls = new Map();

  const HOST = {
    progress: null,                   // set by app.js while a task runs
    onreset: null,
    sampleUrl: BASE + 'sample.gif',
    fetch: request,
    img,
    download,
  };
  window.SSM_HOST = HOST;

  // ---------------------------------------------------------------- start-up
  function start() {
    if (booting) return booting;
    booting = (async () => {
      if (!cfg) cfg = await (await fetch(BASE + 'config.json')).json();
      cfg.base = BASE;
      worker = new Worker(BASE + 'worker.js', { type: 'module' });
      worker.onmessage = onMessage;
      await new Promise((ok, no) => {
        HOST._boot = { ok, no };
        worker.postMessage({ type: 'init', config: cfg });
      });
      const ai = await aiStatus();
      worker.postMessage({ type: 'ai-ready', ready: ai.ready });
      if (lastClip) await replayClip();
    })();
    booting.catch(() => { booting = null; });
    return booting;
  }

  function onMessage(e) {
    const m = e.data;
    if (m.type === 'boot') { showBoot(m.stage); return; }
    if (m.type === 'ready') { showBoot(null); HOST._boot.ok(); return; }
    if (m.type === 'init-error') {
      showBoot(null);
      HOST._boot.no(new Error('The tool could not start its engine. Check your internet connection and reload the page.'));
      return;
    }
    if (m.type === 'progress') { if (HOST.progress) HOST.progress(m.fraction, m.stage); return; }
    const w = waiting.get(m.id);
    waiting.delete(m.id);
    if (current && current.id === m.id) { current = null; setTimeout(pump, 0); }
    if (m.type === 'error' && m.fatal) {
      // Python ran out of memory or broke: answer with a plain message and start a new one
      if (w && !w.aborted) w.reject(new Error(CRASHED));
      restart('crash');
      return;
    }
    if (!w || w.aborted) return;
    if (m.type === 'error') w.reject(new Error(m.error));
    else w.resolve(new Response(m.body, { status: m.status, headers: m.headers }));
  }

  // first visit: a short note while Python loads (about 40 MB, cached by the browser)
  function showBoot(stage) {
    let el = document.getElementById('bootNote');
    if (!stage) { if (el) el.hidden = true; return; }
    if (!el) {
      el = document.createElement('div');
      el.id = 'bootNote';
      el.className = 'boot-note';
      el.setAttribute('role', 'status');
      document.body.appendChild(el);
    }
    el.hidden = false;
    el.textContent = `${stage}... The first visit downloads the tool (about 40 MB); after that it opens quickly.`;
  }

  // ---------------------------------------------------------------- requests
  function request(url, opts = {}) {
    url = String(url);
    const path = url.replace(/^https?:\/\/[^/]+/, '');
    if (path.startsWith('/ai/')) return aiRequest(path, opts);
    return new Promise((resolve, reject) => {
      const signal = opts.signal;
      if (signal && signal.aborted) { reject(abortError()); return; }
      const job = { id: ++seq, path, opts, resolve, reject, sent: false };
      // a newer preview makes an older, not yet started one pointless
      if (path === '/preview') {
        for (let i = queue.length - 1; i >= 0; i--) {
          if (queue[i].path === '/preview') { queue[i].reject(abortError()); queue.splice(i, 1); }
        }
      }
      if (signal) signal.addEventListener('abort', () => abortJob(job), { once: true });
      queue.push(job);
      pump();
    });
  }

  function abortError() { return new DOMException('Cancelled', 'AbortError'); }

  function abortJob(job) {
    const i = queue.indexOf(job);
    if (i >= 0) { queue.splice(i, 1); job.reject(abortError()); return; }
    if (current === job && /^\/tasks\/(sheet|preview-all)/.test(job.path)) {
      restart();                      // the only way to stop Python mid-way
      return;
    }
    job.aborted = true;               // a quick request: let it finish, ignore the answer
    job.reject(abortError());
  }

  async function pump() {
    if (current || !queue.length) return;
    const job = queue.shift();
    current = job;
    try {
      await start();
      const msg = await toMessage(job);
      if (current !== job) return;
      waiting.set(job.id, job);
      worker.postMessage(msg, (msg.files || []).map((f) => f[2]));
    } catch (err) {
      if (current === job) current = null;
      job.reject(err.name === 'AbortError' ? err : new Error(err.message || String(err)));
      pump();
    }
  }

  const CRASHED = 'The tool ran out of memory on this clip and has restarted. Try a shorter clip, fewer frames or a smaller frame height.';
  function restart(reason) {
    if (worker) worker.terminate();
    worker = null;
    booting = null;
    const all = [current, ...queue].filter(Boolean);
    current = null;
    queue.length = 0;
    for (const j of all) { waiting.delete(j.id); j.reject(abortError()); }
    for (const u of blobUrls.values()) URL.revokeObjectURL(u);
    blobUrls.clear();
    if (HOST.onreset) HOST.onreset(reason || 'cancel');
    start().catch(() => {});          // get ready again in the background
  }

  // rewrite clip ids from before a restart, and turn FormData into plain parts
  function fixIds(s) {
    for (const [a, b] of alias) s = s.split(a).join(b);
    return s;
  }

  async function toMessage(job) {
    const method = (job.opts.method || 'GET').toUpperCase();
    const msg = { type: 'request', id: job.id, method, url: fixIds(job.path), fields: [], files: [] };
    const body = job.opts.body;
    if (body instanceof FormData) {
      for (const [k, v] of body.entries()) {
        if (typeof v === 'string') msg.fields.push([k, fixIds(v)]);
        else {
          let file = v;
          if (job.path === '/upload') file = await prepareUpload(v, () => job.aborted);
          msg.files.push([k, file.name || k, await file.arrayBuffer()]);
        }
      }
    }
    if (job.path === '/upload') job.uploadFile = msg.files[0];
    return msg;
  }

  async function prepareUpload(file, stopped) {
    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const out = ['mp4', 'webm', 'mov', 'm4v'].includes(ext) ? await decodeVideo(file, stopped) : file;
    pendingClip = { file: out, id: null };          // becomes lastClip once the upload worked
    return out;
  }

  // after a restart, upload the last clip again and map its old id to the new one
  async function replayClip() {
    const fd = new FormData();
    fd.append('file', lastClip.file, lastClip.file.name);
    const msg = { type: 'request', id: ++seq, method: 'POST', url: '/upload', fields: [],
      files: [['file', lastClip.file.name, await lastClip.file.arrayBuffer()]] };
    const r = await new Promise((resolve, reject) => {
      waiting.set(msg.id, { resolve, reject });       // not "current": it runs during start-up
      worker.postMessage(msg, [msg.files[0][2]]);
    });
    const j = await r.json();
    if (j.clip && lastClip.id) alias.set(lastClip.id, j.clip);
  }

  // remember the id the worker gave the last upload
  const origRequest = request;
  HOST.fetch = async (url, opts) => {
    const r = await origRequest(url, opts);
    if (String(url).endsWith('/upload') && r.ok) {
      const j = await r.clone().json();
      if (pendingClip && j.clip) { lastClip = pendingClip; lastClip.id = j.clip; alias.delete(j.clip); }
      pendingClip = null;
    }
    return r;
  };

  // ---------------------------------------------------------------- MP4 in the browser
  // The browser's video player decodes the clip; frames are taken every 1/30 s and sent
  // to Python as raw pixels (the ".frames" format in loader.py).
  const UNREADABLE = 'Your browser could not play this video. Try an MP4 with H.264 video, or a GIF.';
  function once(el, ev, ms, msg) {          // wait for one event, with a time limit
    return new Promise((ok, no) => {
      const done = () => { stop(); ok(); };
      const fail = () => { stop(); no(new Error(msg || UNREADABLE)); };
      const t = setTimeout(fail, ms);
      const stop = () => { clearTimeout(t); el.removeEventListener(ev, done); el.removeEventListener('error', fail); };
      el.addEventListener(ev, done);
      el.addEventListener('error', fail);
    });
  }
  async function seek(v, t) {
    const p = once(v, 'seeked', 20000, 'The video stopped loading. Try again, or use a shorter clip.');
    v.currentTime = t;
    await p;
  }
  async function decodeVideo(file, stopped = () => false, fps = 30, maxFrames = 400, maxSide = 1280) {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto';
    try {
      const meta = once(v, 'loadedmetadata', 30000);
      v.src = url;
      await meta;
      if (!v.videoWidth || !v.videoHeight) throw new Error('This file has no picture, only sound. Choose a video or a GIF.');
      let dur = v.duration;
      if (!isFinite(dur)) {
        // videos recorded in a browser often have no length in the file: seeking far past
        // the end makes the player find it
        await seek(v, 1e101);
        dur = isFinite(v.duration) ? v.duration : v.currentTime;
      }
      if (!isFinite(dur) || dur <= 0) throw new Error('This video has no length information. Try another MP4 or a GIF.');
      // The raw frames are uploaded to the app, so together they must stay under its
      // upload limit: shrink them to fit, and halve the rate if they would get too small.
      if (!cfg) cfg = await (await fetch(BASE + 'config.json')).json();
      const budget = (cfg.maxUploadMb || 100) * 1024 * 1024 * 0.95;
      const long = Math.max(v.videoWidth, v.videoHeight);
      const count = (rate) => Math.max(1, Math.min(maxFrames, Math.round(dur * rate)));
      const fit = (frames) => Math.min(1, maxSide / long,
        Math.sqrt(budget / (frames * 4 * v.videoWidth * v.videoHeight)));
      let n = count(fps);
      if (long * fit(n) < Math.min(long, 400)) n = count(fps / 2);
      const step = dur / n;
      const s = fit(n);
      const w = Math.max(1, Math.floor(v.videoWidth * s)), h = Math.max(1, Math.floor(v.videoHeight * s));
      const c = new OffscreenCanvas(w, h);
      const x = c.getContext('2d', { willReadFrequently: true });
      const head = new TextEncoder().encode('SSMF1\n' + JSON.stringify({
        width: w, height: h, count: n, durations: Array(n).fill(step * 1000),
        video: { width: v.videoWidth, height: v.videoHeight, seconds: dur, sample_fps: n / dur,
          ext: (file.name.split('.').pop() || 'mp4').toLowerCase() } }) + '\n');
      const parts = [head];
      for (let k = 0; k < n; k++) {
        if (stopped()) throw abortError();
        if (HOST.progress) HOST.progress(k / n, `Reading the video: frame ${k + 1} of ${n}`);
        await seek(v, Math.min(dur - 1e-3, (k + 0.5) * step));
        x.drawImage(v, 0, 0, w, h);
        parts.push(new Uint8Array(x.getImageData(0, 0, w, h).data.buffer));
      }
      const base = file.name.replace(/\.[^.]+$/, '');
      return new File(parts, base + '.frames', { type: 'application/octet-stream' });
    } finally {
      v.removeAttribute('src');
      v.load();
      URL.revokeObjectURL(url);
    }
  }

  // ---------------------------------------------------------------- pictures and files
  async function img(el, url) {
    const key = url;
    try {
      let u = blobUrls.get(key);
      if (!u) {
        const r = await HOST.fetch(url);
        if (!r.ok) return;
        u = URL.createObjectURL(await r.blob());
        blobUrls.set(key, u);
        if (blobUrls.size > 300) {                  // keep memory in check
          const [k0, u0] = blobUrls.entries().next().value;
          URL.revokeObjectURL(u0);
          blobUrls.delete(k0);
        }
      }
      el.src = u;
    } catch (e) { /* the next preview will try again */ }
  }

  async function download(href, name) {
    const r = await HOST.fetch(href.replace(/[?&]download=1/, ''));
    if (!r.ok) throw new Error('the file is not available, create the sheet again');
    const u = URL.createObjectURL(await r.blob());
    const a = document.createElement('a');
    a.href = u; a.download = name || 'download';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 30000);
  }

  // ---------------------------------------------------------------- AI models
  const dl = { running: false, done: 0, total: 0, error: null, stage: 'downloading' };

  async function aiStatus() {
    if (!cfg) cfg = await (await fetch(BASE + 'config.json')).json();
    const models = {};
    let ready = 'caches' in window && !!cfg.models;
    if (ready) {
      const cache = await caches.open('ssm-ai-models');
      for (const [name, m] of Object.entries(cfg.models)) {
        models[name] = !!(await cache.match(new URL(m.url, BASE).href));
        ready = ready && models[name];
      }
    }
    const size = cfg.models ? Object.values(cfg.models).reduce((a, m) => a + (m.size || 0), 0) : 0;
    return { where: 'browser', runtime: true, runtime_error: null, install_allowed: true, models, ready,
      download: { ...dl }, size_mb: Math.round(size / 1e6) };
  }

  async function aiDownload() {
    if (dl.running) return;
    Object.assign(dl, { running: true, done: 0, total: 0, error: null });
    try {
      const cache = await caches.open('ssm-ai-models');
      const todo = [];
      for (const m of Object.values(cfg.models)) if (!(await cache.match(new URL(m.url, BASE).href))) todo.push(m);
      dl.total = todo.reduce((a, m) => a + (m.size || 0), 0);
      for (const m of todo) {
        const url = new URL(m.url, BASE).href;
        const r = await fetch(url);
        if (!r.ok || !r.body) throw new Error(`the model server answered ${r.status}`);
        const reader = r.body.getReader();
        const chunks = [];
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value);
          dl.done += value.length;
        }
        await cache.put(url, new Response(new Blob(chunks), { headers: { 'content-type': 'application/octet-stream' } }));
      }
      if (worker) worker.postMessage({ type: 'ai-ready', ready: true });
    } catch (e) {
      dl.error = `The download stopped: ${e.message}. Check the connection and try again.`;
    } finally {
      dl.running = false;
    }
  }

  async function aiRequest(path, opts) {
    const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
    if (!cfg) cfg = await (await fetch(BASE + 'config.json')).json();
    if (!cfg.models) return json({ error: 'AI cut-out is not set up on this website' }, 404);
    if (path === '/ai/download' && (opts.method || 'GET').toUpperCase() === 'POST') aiDownload();
    return json(await aiStatus());
  }

  // ---------------------------------------------------------------- the website around it
  // theme: follow the website's light or dark setting
  function applyTheme() {
    let t = null;
    try { t = localStorage.getItem('theme'); } catch (e) { /* private mode */ }
    if (t !== 'light' && t !== 'dark') t = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    document.documentElement.dataset.theme = t;
  }
  applyTheme();
  window.addEventListener('storage', (e) => { if (e.key === 'theme') applyTheme(); });
  window.addEventListener('message', (e) => {
    if (e.origin === location.origin && e.data && e.data.type === 'ssm-theme') applyTheme();
  });

  // inside the website's frame, bringing a section into view should scroll the tool
  // only, not the website page around it
  if (window.parent !== window) {
    const scrollerOf = (el) => {
      for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
        const o = getComputedStyle(n).overflowY;
        if ((o === 'auto' || o === 'scroll') && n.scrollHeight > n.clientHeight) return n;
      }
      return document.scrollingElement || document.documentElement;
    };
    Element.prototype.scrollIntoView = function (opts) {
      const sc = scrollerOf(this);
      const page = sc === document.scrollingElement || sc === document.documentElement;
      const top = this.getBoundingClientRect().top - (page ? 0 : sc.getBoundingClientRect().top) + sc.scrollTop;
      sc.scrollTo({ top: Math.max(0, top), behavior: (opts && opts.behavior) || 'auto' });
    };
  }

  // warm up in the background so the first preview is quick
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => start().catch(() => {}));
  else start().catch(() => {});
})();
