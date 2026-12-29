/* Sprite Sheet Maker, in-browser engine.

   Runs the tool's own Python code (the same files as the desktop app) with Pyodide,
   Python compiled to WebAssembly.  The page sends it the same requests it would send to
   the Python server; here they are answered by the Flask app running inside this worker.

   The AI cut-out runs with onnxruntime-web (WebGPU when the browser has it, otherwise
   WebAssembly).  Python cannot wait for JavaScript in the middle of the pipeline, so it
   notes the frames it needs, the worker runs the network on them, and the request is
   repeated (see ai_cutout.py, "In-browser version").

   Messages in:  {type: 'init', config}
                 {type: 'request', id, method, url, fields: [[k, v]...], files: [[k, name, ArrayBuffer]...]}
                 {type: 'ai-ready', ready}
   Messages out: {type: 'ready'} | {type: 'init-error', error} | {type: 'boot', stage}
                 {type: 'response', id, status, headers, body}
                 {type: 'progress', fraction, stage}
                 {type: 'error', id, error}
*/
'use strict';

let py = null;
let cfg = null;
let ort = null;
const sessions = {};

const post = (m, transfer) => self.postMessage(m, transfer || []);

const abs = (u) => new URL(u, cfg.base).href;

async function boot(config) {
  cfg = config;
  post({ type: 'boot', stage: 'Loading Python' });
  const { loadPyodide } = await import(abs(cfg.pyodide) + 'pyodide.mjs');
  py = await loadPyodide({ indexURL: abs(cfg.pyodide) });
  post({ type: 'boot', stage: 'Loading the image libraries' });
  await py.loadPackage(['numpy', 'opencv-python', 'pillow', 'jinja2', 'markupsafe', 'click', 'micropip']);
  const micropip = py.pyimport('micropip');
  await micropip.install(cfg.wheels.map(abs));
  post({ type: 'boot', stage: 'Starting the tool' });
  const files = await (await fetch(abs('py/manifest.json'))).json();
  py.FS.mkdirTree('/app');
  await Promise.all(files.map(async (f) => {
    const text = await (await fetch(abs('py/' + f))).text();
    py.FS.writeFile('/app/' + f, text);
  }));
  self.ssmProgress = (fraction, stage, collecting) => progress(fraction, stage, collecting);
  py.runPython(`
import os, sys
sys.path.insert(0, '/app')
os.environ.update(SPRITEGEN_DATA_DIR='/tmp/ssm', SPRITEGEN_INLINE_TASKS='1',
                  SPRITEGEN_ENABLE_SELF_TEST='0', SPRITEGEN_ALLOW_AI_INSTALL='0',
                  SPRITEGEN_CLEAN_ON_START='1', SPRITEGEN_MAX_UPLOAD_MB='${cfg.maxUploadMb || 100}',
                  SPRITEGEN_JOB_TTL_MINUTES='600', SPRITEGEN_MAX_JOBS='20', SPRITEGEN_MAX_CLIPS='1',
                  SPRITEGEN_MAX_DECODED_MB='600', SPRITEGEN_CLIP_CACHE_MB='400',
                  SPRITEGEN_LOG_LEVEL='WARNING')
import webbridge
`);
  post({ type: 'ready' });
}

// Progress for one request.  With the AI cut-out a request runs in passes: the first
// collects the frames the AI must look at, the AI runs, then the request runs again with
// its answers.  The bar maps those passes onto one forward-moving scale.
let prog = null;
function progress(fraction, stage, collecting) {
  if (prog) {
    if (prog.round === 0 && collecting) { fraction *= 0.1; stage = 'Getting the frames ready for the AI'; }
    else if (prog.round > 0) fraction = 0.85 + 0.15 * fraction;
    fraction = Math.max(prog.floor, fraction);
    prog.floor = fraction;
  }
  post({ type: 'progress', fraction, stage });
}

async function handle(m) {
  const bridge = py.pyimport('webbridge');
  prog = { round: 0, floor: 0 };
  try { await answer(m, bridge); } finally { prog = null; }
}

async function answer(m, bridge) {
  let rounds = 0;
  for (;;) {
    const res = bridge.handle(m.method, m.url, JSON.stringify(m.fields || []),
      (m.files || []).map(([k, name, buf]) => [k, name, new Uint8Array(buf)]));
    const [status, headers, body] = res.toJs({ dict_converter: Object.fromEntries });
    res.destroy();
    const pending = bridge.pending_ai();
    const todo = pending.toJs();
    pending.destroy();
    if (!todo.length || ++rounds > 4) {
      const out = body.slice().buffer;
      post({ type: 'response', id: m.id, status, headers, body: out }, [out]);
      return;
    }
    await runAi(todo, bridge);              // then answer the same request again
    prog.round = rounds;
  }
}

// ------------------------------------------------------------------ AI cut-out
async function loadOrt() {
  if (ort) return ort;
  ort = await import(abs(cfg.ort) + 'ort.webgpu.min.mjs');
  ort.env.wasm.wasmPaths = abs(cfg.ort);
  ort.env.wasm.numThreads = 1;              // threads would need special site headers
  return ort;
}

async function session(name) {
  if (sessions[name]) return sessions[name];
  await loadOrt();
  const m = cfg.models[name];
  const cache = await caches.open('ssm-ai-models');
  const hit = await cache.match(abs(m.url));
  if (!hit) throw new Error('The AI models are not downloaded. Press Set up AI first.');
  const bytes = new Uint8Array(await hit.arrayBuffer());
  const providers = self.navigator.gpu ? ['webgpu', 'wasm'] : ['wasm'];
  try {
    sessions[name] = await ort.InferenceSession.create(bytes, { executionProviders: providers });
  } catch (e) {
    sessions[name] = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] });
  }
  return sessions[name];
}

async function runAi(todo, bridge) {
  const size = 1024, plane = size * size;
  for (let k = 0; k < todo.length; k++) {
    const [model, key, input] = todo[k];
    progress(0.1 + 0.75 * k / todo.length, `AI: looking at frame ${k + 1} of ${todo.length}`);
    const s = await session(model);
    const x = new Float32Array(3 * plane);
    for (let i = 0; i < plane; i++) {        // HWC uint8 -> CHW float, minus 0.5 as in training
      x[i] = input[3 * i] / 255 - 0.5;
      x[plane + i] = input[3 * i + 1] / 255 - 0.5;
      x[2 * plane + i] = input[3 * i + 2] / 255 - 0.5;
    }
    const feeds = { [s.inputNames[0]]: new ort.Tensor('float32', x, [1, 3, size, size]) };
    const out = await s.run(feeds);
    const y = out[s.outputNames[0]];
    const data = y.data instanceof Float32Array ? y.data : Float32Array.from(y.data);
    bridge.store_ai(model, key, new Uint8Array(data.buffer, data.byteOffset, plane * 4));
    Object.values(out).forEach((t) => t.dispose && t.dispose());
  }
}

self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === 'init') await boot(m.config);
    else if (m.type === 'ai-ready') py.pyimport('webbridge').set_ai_ready(!!m.ready);
    else if (m.type === 'request') await handle(m);
  } catch (err) {
    const msg = String((err && err.message) || err);
    // Python itself stopped working (usually out of memory): the page starts a new engine
    const fatal = (py && py._api && py._api.fatal_error_occurred) ||
      /fatally failed|fatal error|out of memory|memory access out of bounds|allocation failed|Aborted\(/i.test(msg);
    if (m.type === 'init') post({ type: 'init-error', error: msg });
    else post({ type: 'error', id: m.id, error: msg, fatal: !!fatal });
  }
};
