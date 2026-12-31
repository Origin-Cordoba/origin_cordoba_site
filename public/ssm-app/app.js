/* Sprite Sheet Maker: page logic.
   Upload -> live cut-out preview -> build the sheet -> edit frames by hand -> download. */
'use strict';
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  const S = {
    clip: null,          // upload reply: {clip, name, meta, analysis}
    frame: 0,            // frame shown in the preview
    picking: null,       // 'remove' | 'keep' while the eyedropper is active
    remove: [], keep: [],
    prevCtl: null, prevTimer: null,
    ed: null,            // frame editor state, see openEditor()
    confirmRebuild: false,
  };

  // ------------------------------------------------------------------ small helpers
  // The same page runs in two places: served by the Python app (requests go to the
  // server), or inside a website where Python runs in the browser (window.SSM_HOST
  // answers the same requests, see host.js).
  const HOST = window.SSM_HOST || null;
  const NOT_RESPONDING = HOST ? 'The tool stopped responding. Reload the page and try again.'
    : 'The app is not responding. Check that the window running it is still open.';
  const api = HOST ? (url, opts) => HOST.fetch(url, opts) : (url, opts) => fetch(url, opts);
  const setImg = (el, url) => (HOST ? HOST.img(el, url) : (el.src = url));
  if (HOST) {
    // Cancel restarts Python in the browser, which forgets finished sheets
    HOST.onreset = (reason) => {
      S.play = null;
      if (S.ed) {
        closeEditor();
        $('#toEditBtn').hidden = true;
        if (reason === 'cancel') toast('The last sprite sheet was cleared when the build was cancelled. Create it again when you are ready.');
      }
    };
  }
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } },
  };
  // ---- tips for first-time users: each can be hidden, and stays hidden in this browser
  function initTips() {
    $$('.tipcard').forEach((t) => {
      t.hidden = store.get('ssm-tip-' + t.dataset.tip) === 'hidden';
      t.querySelector('.tip-x').addEventListener('click', () => {
        t.hidden = true;
        store.set('ssm-tip-' + t.dataset.tip, 'hidden');
      });
    });
  }
  function toast(msg, kind) {
    const t = $('#toast');
    t.textContent = msg;
    t.className = 'toast' + (kind === 'err' ? ' err' : '');
    t.hidden = false;
    t.onclick = () => { t.hidden = true; };
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { t.hidden = true; }, kind === 'err' ? 8000 : 3200);
  }
  function note(msg, kind) {
    const n = $('#createNote');
    n.textContent = msg;
    n.className = 'create-note' + (kind ? ' ' + kind : '');
  }
  async function postForm(url, fd, signal) {
    let r;
    try { r = await api(url, { method: 'POST', body: fd, signal }); }
    catch (e) {
      if (e.name === 'AbortError') throw e;
      // in the browser version the error comes from the page itself and says what went
      // wrong (a video it cannot play, the engine failing to load); keep it
      throw new Error(HOST ? (e.message || NOT_RESPONDING) : NOT_RESPONDING);
    }
    let j = null;
    try { j = await r.json(); } catch (e) { /* not JSON */ }
    if (!r.ok || !j || j.error) throw new Error((j && j.error) || `The request failed (status ${r.status}).`);
    return j;
  }
  // Long work runs as a server task: start it, then ask how it is going until it is done.
  // Aborting the signal cancels the task on the server too.
  const sleep = (ms, signal) => new Promise((ok, no) => {
    const t = setTimeout(ok, ms);
    if (signal) signal.addEventListener('abort', () => { clearTimeout(t); no(new DOMException('Cancelled', 'AbortError')); }, { once: true });
  });
  async function runTask(url, fd, { signal, onProgress } = {}) {
    if (HOST) HOST.progress = onProgress || null;    // the browser version reports as it goes
    let task;
    try { ({ task } = await postForm(url, fd, signal)); }
    finally { if (HOST) HOST.progress = null; }
    if (signal) signal.addEventListener('abort', () => { api(`/tasks/${task}/cancel`, { method: 'POST' }).catch(() => {}); }, { once: true });
    let wait = 200, misses = 0;
    for (;;) {
      await sleep(wait, signal);
      wait = Math.min(700, wait + 60);
      let st;
      try {
        const r = await api(`/tasks/${task}`, { signal });
        st = await r.json();
        if (!r.ok) throw new Error(st.error || 'The task was lost. Try again.');
        misses = 0;
      } catch (e) {
        if (e.name === 'AbortError') throw e;
        if (++misses < 5) continue;                 // a short network hiccup is not a failure
        throw new Error(e.message && !/fetch|network/i.test(e.message) ? e.message
          : NOT_RESPONDING);
      }
      if (onProgress) onProgress(st.progress || 0, st.stage || '');
      if (st.status === 'done') return st.result;
      if (st.status === 'cancelled') throw new DOMException('Cancelled', 'AbortError');
      if (st.status === 'error') throw new Error(st.error || 'Something went wrong. Try again.');
    }
  }
  const radio = (name) => ($(`input[name="${name}"]:checked`) || {}).value;
  const pick = (name, value) => { const r = $(`input[name="${name}"][value="${value}"]`); if (r) r.checked = true; };
  const fmtS = (ms) => (ms / 1000).toFixed(2).replace(/\.?0+$/, '') + '\u00a0s';
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const hexOf = (r, g, b) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('');
  const frameUrl = (i) => `/clip/${S.clip.clip}/frame/${i}`;

  function busy(on, title, sub, withProgress = true) {
    $('#overlay').hidden = !on;
    if (title) $('#overlayText').textContent = title;
    if (sub !== undefined) $('#overlaySub').textContent = sub;
    $('#overlay').classList.toggle('no-progress', !withProgress);
    if (on) busyProgress(0, '');
  }
  function busyProgress(frac, stage) {
    $('#overlayBar').style.width = `${Math.round(frac * 100)}%`;
    $('#overlayStage').textContent = stage ? `${stage} (${Math.round(frac * 100)}%)` : '';
  }

  // ------------------------------------------------------------------ header
  if ($('#themeBtn')) $('#themeBtn').addEventListener('click', () => {
    const root = document.documentElement;
    const cur = root.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    const next = cur === 'dark' ? 'light' : 'dark';
    root.dataset.theme = next;
    store.set('ssm-theme', next);
  });
  $('#helpBtn').addEventListener('click', () => $('#help').showModal());

  // ------------------------------------------------------------------ step 1: upload
  const fileIn = $('#file');
  const drop = $('#drop');
  fileIn.addEventListener('change', () => { if (fileIn.files[0]) uploadFile(fileIn.files[0]); });
  drop.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileIn.click(); }
  });
  ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, () => drop.classList.remove('over')));
  document.addEventListener('dragover', (e) => e.preventDefault());
  document.addEventListener('drop', (e) => {
    e.preventDefault();
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) uploadFile(f);
  });
  $('#changeBtn').addEventListener('click', () => fileIn.click());
  $('#sampleBtn').addEventListener('click', async () => {
    try {
      const r = await fetch(HOST ? HOST.sampleUrl : '/sample.gif');
      if (!r.ok) throw new Error();
      uploadFile(new File([await r.blob()], 'critter.gif', { type: 'image/gif' }));
    } catch (e) { toast('The sample clip is missing from the app folder.', 'err'); }
  });

  function hasHandEdits() { return !!(S.ed && S.ed.frames.some((f) => f.edited)); }

  async function uploadFile(f) {
    const ext = (f.name.split('.').pop() || '').toLowerCase();
    fileIn.value = '';
    const videoExt = HOST ? ['mp4', 'webm', 'mov', 'm4v'] : ['mp4'];
    if (!['gif', 'webp', 'png', 'apng', ...videoExt].includes(ext)) { toast(HOST ? 'That file type is not supported. Use a GIF, MP4, WebM, MOV, WebP or animated PNG.' : 'That file type is not supported. Use a GIF, MP4, WebP or animated PNG.', 'err'); return; }
    const maxMb = (S.server && S.server.max_upload_mb) || 100;
    if (f.size > maxMb * 1024 * 1024) { toast(`That file is larger than ${maxMb} MB. Use a shorter or smaller clip.`, 'err'); return; }
    if (hasHandEdits() && !window.confirm('Opening a new clip discards the frames you edited by hand. Continue?')) return;
    const video = !!HOST && videoExt.includes(ext);       // the browser reads videos frame by frame first
    busy(true, video ? 'Reading your video' : 'Reading your animation', 'Finding the loop and checking the frames.', video);
    if (video) HOST.progress = busyProgress;
    const fd = new FormData();
    fd.append('file', f);
    const ctl = new AbortController();
    S.buildCtl = ctl;                                       // the overlay's Cancel stops reading
    try { setClip(await postForm('/upload', fd, ctl.signal)); }
    catch (e) { if (e.name !== 'AbortError') toast(e.message, 'err'); }
    finally {
      if (video) HOST.progress = null;
      if (S.buildCtl === ctl) S.buildCtl = null;
      busy(false);
    }
  }

  // the Look settings that a pixel-art clip chooses by itself, read and set as one
  function lookNow() {
    return { style: radio('style'), size: radio('size'), dither: radio('dither'), palette: $('#pixelPalette').value,
      edges: $('#pixelEdges').checked, cleanup: $('#pixelCleanup').checked, boost: $('#pixelBoost').checked,
      resize: $('#resize').value };
  }
  function setLook(l) {
    pick('style', l.style); pick('size', l.size); pick('dither', l.dither);
    $('#pixelPalette').value = l.palette;
    $('#pixelEdges').checked = l.edges; $('#pixelCleanup').checked = l.cleanup; $('#pixelBoost').checked = l.boost;
    $('#resize').value = l.resize;
    updateSizeHint();
  }

  // The cut-out and the loop finder expect a still camera: say so when the scenery moves
  // (a pan, a zoom or a shaky hand), before anything is built.
  function cameraTip(cam) {
    const box = $('#cameraTip');
    const moving = !!cam && cam.kind === 'moving';
    box.hidden = !moving;
    if (moving) {
      box.textContent = 'The camera seems to move in this clip (it pans, zooms or shakes). ' +
        'This tool works best with a still camera, so the sheet may come out messy. ' +
        'Choose AI under Background, which copes best with moving scenery, and check the preview before you download. ' +
        'If part of the clip is steady, use just that part: set its first and last frame under Advanced settings, Loop and timing.';
    }
  }
  function loopText(a) {
    const L = a.loop, n = a.cycle_length;
    const first = +$('#rangeFirst').value, last = +$('#rangeLast').value;
    let t = first || last ? `Using frames ${first || 1} to ${last || a.source_frames}. ` : '';
    if (L.kind === 'single') t += 'A single picture, so the sheet holds one frame.';
    else if (L.kind === 'period') t += `Loop found: ${plural(n, 'different frame')}, ${fmtS(a.cycle_ms)} long.`;
    else if (L.kind === 'folded') {
      t += `Loop found: one cycle is ${fmtS(a.cycle_ms)} long and repeats about ${Math.round(L.cycles)} times. ` +
        `Frames from every repeat are put in order, so the sheet can use up to ${n}.`;
    } else if (L.kind === 'disabled') t += `Loop finding is off, so all ${plural(n, 'frame')} are used as one loop.`;
    else if (L.confidence !== null && L.confidence < 0.5) {
      t += `No clear loop found, so all ${plural(n, 'frame')} are used. If the animation repeats, pick one loop under Advanced settings, Loop and timing.`;
    } else t += `${first || last ? 'They make' : 'The whole clip is'} one loop of ${plural(n, 'frame')}, ${fmtS(a.cycle_ms)} long.`;
    if (L.compared === 'subject' && L.kind !== 'whole_clip') t += ' The character moves across the picture, so it was lined up first to find the loop.';
    if (a.merged) t += ` ${plural(a.merged, 'repeated frame')} ${a.merged === 1 ? 'was' : 'were'} merged.`;
    return t;
  }

  // the loop settings changed: ask what the sheet will use now
  let analyzeTimer = null, analyzeCtl = null;
  function reanalyze() {
    clearTimeout(analyzeTimer);
    analyzeTimer = setTimeout(async () => {
      if (!S.clip) return;
      if (analyzeCtl) analyzeCtl.abort();
      const ctl = new AbortController();
      analyzeCtl = ctl;
      const fd = new FormData();
      fd.append('clip', S.clip.clip);
      fd.append('loop_detect', $('#loopDetect').checked ? '1' : '0');
      fd.append('collapse_holds', $('#holds').value);
      fd.append('range_first', $('#rangeFirst').value);
      fd.append('range_last', $('#rangeLast').value);
      try {
        const j = await postForm('/analyze', fd, ctl.signal);
        if (ctl !== analyzeCtl || !S.clip) return;
        S.clip.analysis = j.analysis;
        $('#clipLoop').textContent = loopText(j.analysis);
        cameraTip(j.analysis.camera || S.clip.cameraFull);
        updateFramesLimit(false);
      } catch (e) {
        if (e.name !== 'AbortError') toast(e.message, 'err');
      }
    }, 250);
  }

  function setClip(j) {
    closeEditor();
    stopPreviewPlay();
    S.play = null;
    S.clip = j; S.frame = 0; S.charH = 0;
    const m = j.meta, a = j.analysis;
    $('#clipName').textContent = `${m.name}.${(m.video && m.video.ext) || m.source}`;
    const facts = [`${m.width} × ${m.height} px`, plural(m.frame_count, 'frame'), fmtS(m.total_ms)];
    if (m.video) facts.push(`read from a ${m.video.width} × ${m.video.height} video at ${Math.round(m.video.sample_fps)} frames per second`);
    if (m.has_alpha) facts.push('transparent background');
    if (m.scaled) facts.push('shrunk to fit');
    if (m.pixel_grid) facts.push('pixel art');
    if (m.characters > 1) facts.push(`${m.characters} characters`);
    // two or more characters (or a character and a big effect): keep every one of them
    const many = m.characters > 1;
    $('#charsBox').hidden = !many;
    pick('characters', many ? 'all' : 'one');
    if (many) {
      $('#charsHint').textContent = `Found ${m.characters} separate figures (characters or effects such as a blast). The cut-out keeps all of them; choose Main one only to keep just the biggest.`;
    }
    $('#clipFacts').textContent = facts.join(', ');
    // a clip that is already pixel art: keep it exactly as drawn, unless the person changes it
    const pg = m.pixel_grid;
    S.pixelArt = !!pg;
    $('#pixelNote').hidden = !pg;
    $('#origImg').classList.toggle('pix', !!pg);
    fitPix($('#origImg'));
    $('#clipThumb').style.imageRendering = pg ? 'pixelated' : '';
    if (pg) {
      $('#pixelNote').textContent = pg.scale > 1
        ? `This clip is already pixel art: ${pg.width} × ${pg.height} pixels, shown about ${pg.scale} times bigger. It has been rebuilt on its own pixel grid, and the Pixel art look keeps it exactly as drawn.`
        : `This clip is already pixel art (${pg.width} × ${pg.height} pixels). The Pixel art look keeps it exactly as drawn.`;
      if (!S.autoPixel) S.autoPixel = { before: lookNow() };     // the person's own choices
      setLook({ style: 'pixel', size: 'orig', dither: 'none', palette: 'source', edges: false,
        cleanup: false, boost: false, resize: 'nearest' });
      S.autoPixel.applied = lookNow();
      applyLook();
    } else if (S.autoPixel) {
      // the last clip was pixel art and chose these settings: put the person's own choices
      // back for this clip, unless they changed the settings since
      const changed = JSON.stringify(lookNow()) !== JSON.stringify(S.autoPixel.applied);
      if (!changed) setLook(S.autoPixel.before);
      else if ($('#pixelPalette').value === 'source') {
        $('#pixelPalette').value = 'auto';
        ['#pixelEdges', '#pixelCleanup', '#pixelBoost'].forEach((id) => { $(id).checked = true; });
      }
      S.autoPixel = null;
      applyLook();
    } else if ($('#pixelPalette').value === 'source') {
      $('#pixelPalette').value = 'auto';
      ['#pixelEdges', '#pixelCleanup', '#pixelBoost'].forEach((id) => { $(id).checked = true; });
      applyLook();
    }
    setImg($('#clipThumb'), frameUrl(0));
    ['#rangeFirst', '#rangeLast'].forEach((id) => { $(id).value = ''; $(id).max = String(m.frame_count); });
    $('#clipLoop').textContent = loopText(a);
    S.clip.cameraFull = a.camera;
    cameraTip(a.camera);
    $('#clipCard').hidden = false;
    drop.hidden = true;
    $('#sampleBtn').hidden = true;
    $('#step2').dataset.locked = 'false';
    $('#createBtn').disabled = false;
    if (m.has_alpha && radio('bg') === 'auto') { /* auto keeps existing transparency */ }
    updateFramesLimit(true);
    note('Check the preview, then create the sheet.');
    const sc = $('#scrub');
    sc.max = String(m.frame_count - 1);
    sc.value = '0';
    updateScrubLabel();
    showPreview();
    setImg($('#origImg'), frameUrl(0));
    $('#cutImg').removeAttribute('src');
    schedulePreview(0);
    // the upload was read with the default loop settings: say what the person's own do
    if (!$('#loopDetect').checked || $('#holds').value !== 'auto') reanalyze();
  }

  // ------------------------------------------------------------------ step 2: settings
  // ---- AI cut-out: one-time model download
  function aiBlocked() { return radio('bg') === 'ai' && !(S.ai && S.ai.ready); }
  async function refreshAi() {
    try { S.ai = await (await api('/ai/status')).json(); } catch (e) { S.ai = null; }
  }
  function showAiSetup() {
    const on = radio('bg') === 'ai' && S.ai && !S.ai.ready;
    $('#aiSetup').hidden = !on;
    if (!on) return;
    const d = S.ai.download || {};
    const cannotInstall = !S.ai.runtime && S.ai.install_allowed === false;
    if (cannotInstall) {
      $('#aiSetupText').textContent = 'AI cut-out is not installed on this server, so it cannot be used here. Pick another background option.';
      $('#aiDownload').hidden = true; $('#aiMeter').hidden = true; $('#aiProgress').textContent = '';
      return;
    }
    $('#aiSetupText').textContent = S.ai.where === 'browser'
      ? `The AI cut-out runs in your browser with two free models. They need a one-time download of about ${S.ai.size_mb} MB, which your browser keeps for next time. It works fastest in browsers with WebGPU, such as recent Chrome or Edge.`
      : S.ai.runtime
      ? `The AI cut-out runs on your computer with two free models. They need a one-time download of about ${S.ai.size_mb} MB.`
      : `The AI cut-out runs on your computer. Setting it up adds a small Python package and downloads two free models (about ${S.ai.size_mb + 15} MB in all), once.`;
    $('#aiDownload').hidden = !!d.running;
    $('#aiDownload').lastChild.textContent = d.error || S.ai.runtime_error ? 'Try again' : 'Set up AI';
    const installing = d.running && d.stage !== 'downloading';
    $('#aiMeter').hidden = !d.running;
    $('#aiMeter').classList.toggle('busy', installing);
    const pct = d.total ? Math.round(100 * d.done / d.total) : 0;
    $('#aiMeterBar').style.width = installing ? '' : pct + '%';
    $('#aiProgress').textContent = d.error || S.ai.runtime_error || (installing
      ? 'Installing the AI package. This takes a minute or two.'
      : d.running ? `Downloading the models: ${Math.round(d.done / 1e6)} of ${Math.round((d.total || S.ai.size_mb * 1e6) / 1e6)} MB. You can keep using the page.`
      : '');
    $('#aiProgress').classList.toggle('err', !!(d.error || S.ai.runtime_error));
  }
  $('#aiDownload').addEventListener('click', async () => {
    try {
      const r = await api('/ai/download', { method: 'POST' });
      S.ai = await r.json();
    } catch (e) { toast(HOST ? e.message : NOT_RESPONDING, 'err'); return; }
    showAiSetup();
    const poll = async () => {
      await refreshAi();
      showAiSetup();
      if (S.ai && S.ai.download && S.ai.download.running) { setTimeout(poll, 700); return; }
      if (S.ai && S.ai.ready) {
        toast('AI is set up and ready.');
        schedulePreview(0);
      }
    };
    poll();
  });
  $('#aiModel').addEventListener('change', () => { if (radio('bg') === 'ai') schedulePreview(); });

  // what this server offers (a public server may switch the AI option or the self-test off)
  api('/config').then((r) => r.json()).then((c) => {
    S.server = c;
    if (!c.ai) {
      const ai = $('input[name="bg"][value="ai"]');
      if (ai) {
        if (ai.checked) $('input[name="bg"][value="auto"]').click();
        ai.closest('label').remove();
        ai.remove();
      }
      $('#bgSeg').classList.replace('seg5', 'seg4');
      const m = $('#aiModel');
      if (m) { m.previousElementSibling.remove(); m.remove(); }
    }
    if (!c.self_test) $('#testBtn').remove();
    if (c.max_upload_mb) $('#dropLimit').textContent = `Up to ${c.max_upload_mb} MB.`;
  }).catch(() => { /* older server: keep everything */ });

  initTips();
  $('#showTips').addEventListener('click', () => {
    $$('.tipcard').forEach((t) => { t.hidden = false; store.set('ssm-tip-' + t.dataset.tip, ''); });
    $('#help').close();
    toast('Tips are back on.');
  });
  // the preview tip's colour links start the same eyedroppers as Advanced settings
  [['#tipPickRemove', '#pickRemove'], ['#tipPickKeep', '#pickKeep']].forEach(([a, b]) =>
    $(a).addEventListener('click', () => { $('#adv').open = true; $(b).click(); }));
  if (radio('bg') === 'ai') refreshAi().then(showAiSetup);

  const BG_HINTS = {
    auto: 'Picks the right method for your clip, including still scenes and line drawings. Recommended.',
    flood: 'For one flat colour behind the character, like white or green.',
    grabcut: 'For gradients, textures or noisy video backgrounds. Slower.',
    ai: 'An AI model finds the character, even in cartoon and film scenes. Takes a second or two per frame.',
    none: 'Leaves the picture as it is. Use this if your clip is already transparent.',
  };
  $$('input[name="characters"]').forEach((r) => r.addEventListener('change', () => schedulePreview()));
  $$('input[name="bg"]').forEach((r) => r.addEventListener('change', async () => {
    $('#bgHint').textContent = BG_HINTS[radio('bg')];
    if (radio('bg') === 'ai') await refreshAi();
    showAiSetup();
    schedulePreview();
  }));

  function maxFrames() {
    if (!S.clip) return 256;
    return Math.max(1, S.clip.analysis.cycle_length);     // follows the loop settings (reanalyze)
  }
  function updateFramesLimit(resetValue) {
    const max = maxFrames(), inp = $('#frames');
    inp.max = String(max);
    if (resetValue) inp.value = String(Math.min(8, max));
    if (+inp.value > max) inp.value = String(max);
    $('#framesHint').textContent = max > 1
      ? `Evenly spaced through the loop. This clip has up to ${max}.`
      : 'This clip has only one frame.';
  }
  $$('.stepper button').forEach((b) => b.addEventListener('click', () => {
    const inp = $('#frames');
    inp.value = String(Math.max(1, Math.min(+inp.max || 256, (+inp.value || 1) + (+b.dataset.step))));
  }));
  $('#frames').addEventListener('change', () => {
    const inp = $('#frames');
    inp.value = String(Math.max(1, Math.min(+inp.max || 256, Math.round(+inp.value) || 1)));
  });
  ['#loopDetect', '#holds', '#rangeFirst', '#rangeLast'].forEach((id) => $(id).addEventListener('change', reanalyze));

  function updateSizeHint() {
    const w = +$('#cellW').value, h = +$('#cellH').value;
    const exact = w > 0 && h > 0;
    $('#sizeSeg').classList.toggle('off', exact);
    const big = radio('style') === 'pixel' && !exact && ['512', 'orig'].includes(radio('size'));
    $('#sizeHint').textContent = exact ? `Using the exact size from Advanced settings: ${w} × ${h} px.`
      : big ? 'Pixel art looks best small: try 64 or 128.'
      : (radio('size') === 'orig' ? 'Frames keep their size after cropping.' : "The width follows your character's shape.");
  }
  ['#cellW', '#cellH'].forEach((id) => $(id).addEventListener('input', updateSizeHint));
  $$('input[name="size"]').forEach((r) => r.addEventListener('change', () => {
    updateSizeHint();
    qualityTip();
    if (radio('style') === 'pixel') schedulePreview();      // the pixel preview uses this height
  }));

  // ---- look: original colours (crisp or soft edges) or pixel art
  const EDGE_HINTS = {
    crisp: 'A clean cut around the character. Right for most sprites.',
    soft: 'Edge pixels stay partly see-through, so hair and fur blend into any background. Best for large, detailed sprites.',
  };
  const DITHER_HINTS = {
    none: 'Flat areas of colour, the classic pixel-art look.',
    ordered: 'A fine checker pattern blends neighbouring colours. It stays still while the animation plays.',
    diffusion: 'The smoothest blends, but the pattern can shimmer from frame to frame.',
  };
  let resizeByLook = false;          // true while Look picked the resize method, not the person
  function applyLook() {
    const pixel = radio('style') === 'pixel';
    $('#origOpts').hidden = pixel;
    $('#pixelOpts').hidden = !pixel;
    $('#edgesHint').textContent = EDGE_HINTS[radio('edges')];
    $('#ditherHint').textContent = DITHER_HINTS[radio('dither')];
    const preset = $('#pixelPalette').value !== 'auto';     // a classic palette sets its own colours
    $('#coloursSeg').hidden = preset;
    $('#coloursLabel').hidden = preset;
    const ha = $('#hardAlpha');
    if (pixel) {
      if (!ha.disabled) ha.dataset.before = ha.checked ? '1' : '0';
      ha.checked = true; ha.disabled = true;
      if ($('#resize').value === 'lanczos') { $('#resize').value = 'area'; resizeByLook = true; }
    } else {
      if (ha.disabled) { ha.checked = ha.dataset.before === '1'; ha.disabled = false; }
      if (resizeByLook && $('#resize').value === 'area') $('#resize').value = 'lanczos';
      resizeByLook = false;
    }
    $('#hardAlphaHint').hidden = !pixel;
    $('#cutImg').classList.toggle('pix', pixel);
    fitPix($('#cutImg'));
    updateSizeHint();
  }
  $('#resize').addEventListener('change', () => { resizeByLook = false; });
  ['style', 'edges', 'colours', 'dither'].forEach((n) => $$(`input[name="${n}"]`).forEach((r) =>
    r.addEventListener('change', () => { applyLook(); schedulePreview(); })));
  ['#pixelPalette', '#pixelEdges', '#pixelCleanup', '#pixelBoost'].forEach((id) =>
    $(id).addEventListener('change', () => { applyLook(); schedulePreview(); }));
  applyLook();                       // the browser may have kept choices from the last visit
  const ALIGN_HINTS = {
    static: 'Keeps the original framing. Best for clips that walk on the spot.',
    feet: 'Lines up the lowest point of every frame, so the sprite does not bob.',
    centroid: 'Also removes sideways drift when the character crosses the screen.',
  };
  $$('input[name="align"]').forEach((r) => r.addEventListener('change', () => {
    $('#alignHint').textContent = ALIGN_HINTS[radio('align')];
  }));

  const outputs = [['#edgeSmooth', '#edgeSmoothOut'], ['#colorTol', '#colorTolOut'], ['#keepTol', '#keepTolOut']];
  outputs.forEach(([i, o]) => $(i).addEventListener('input', () => { $(o).textContent = $(i).value; }));

  // changing a setting while a sheet is open: say that it needs building again
  $('.panel').addEventListener('change', (ev) => {
    if (!S.ed || ev.target.id === 'file' || !ev.target.closest('#step2')) return;
    note('Settings changed. Press Create sprite sheet to apply them.', 'confirm');
  });

  // settings that change the cut-out refresh the preview
  ['#defringe', '#pockets', '#smooth', '#edgeSmooth', '#denoise', '#deblur', '#blurSigma',
    '#colorTol', '#keepTol', '#colorMode'].forEach((id) => $(id).addEventListener('change', () => schedulePreview()));

  function settingsForm(kind) {
    const fd = new FormData();
    const val = (id) => $(id).value;
    const chk = (id) => ($(id).checked ? '1' : '0');
    fd.append('clip', S.clip.clip);
    fd.append('bg', radio('bg'));
    fd.append('defringe', chk('#defringe'));
    fd.append('pockets', chk('#pockets'));
    fd.append('characters', radio('characters') || 'one');
    fd.append('smooth', chk('#smooth'));
    fd.append('edge_smooth', val('#edgeSmooth'));
    fd.append('denoise', val('#denoise'));
    fd.append('deblur', val('#deblur'));
    fd.append('blur_sigma', val('#blurSigma') || '1.5');
    fd.append('remove_colors', JSON.stringify(S.remove));
    fd.append('keep_colors', JSON.stringify(S.keep));
    fd.append('color_tol', val('#colorTol'));
    fd.append('keep_tol', val('#keepTol'));
    fd.append('color_mode', val('#colorMode'));
    fd.append('ai_model', val('#aiModel'));
    const pixel = radio('style') === 'pixel';
    fd.append('style', pixel ? 'pixel' : 'original');
    if (pixel) {
      fd.append('palette_size', radio('colours'));
      fd.append('dither', radio('dither'));
      fd.append('pixel_palette', val('#pixelPalette'));
      fd.append('pixel_edges', chk('#pixelEdges'));
      fd.append('pixel_cleanup', chk('#pixelCleanup'));
      fd.append('pixel_boost', chk('#pixelBoost'));
    } else {
      fd.append('soft_edges', radio('edges') === 'soft' ? '1' : '0');
    }
    if (kind !== 'sheet' && pixel) {          // the pixel preview is shown at the sheet's height
      const w = +val('#cellW'), h = +val('#cellH');
      if (w > 0 && h > 0) fd.append('cell_h', String(h));
      else if (radio('size') !== 'orig') fd.append('cell_h', radio('size'));
    }
    if (kind === 'sheet') {
      fd.append('sheet_frames', val('#frames'));
      const w = +val('#cellW'), h = +val('#cellH');
      if (w > 0 && h > 0) { fd.append('cell_w', String(w)); fd.append('cell_h', String(h)); }
      else if (radio('size') !== 'orig') fd.append('cell_h', radio('size'));
      fd.append('align', radio('align'));
      fd.append('columns', val('#columns'));
      fd.append('padding', val('#padding') || '0');
      fd.append('extrude', chk('#extrude'));
      fd.append('resize', val('#resize'));
      if ($('#hardAlpha').checked && !pixel) fd.append('alpha_threshold', '128');
      fd.append('loop_detect', chk('#loopDetect'));
      fd.append('collapse_holds', val('#holds'));
      fd.append('range_first', val('#rangeFirst'));
      fd.append('range_last', val('#rangeLast'));
      fd.append('playback_fps', val('#playFps'));
    }
    return fd;
  }

  // ------------------------------------------------------------------ preview
  function showPreview() {
    $('#welcome').hidden = true;
    $('#editView').hidden = true;
    $('#previewView').hidden = false;
    $('#toEditBtn').hidden = !S.ed;
    stopAnim();
  }
  function updateScrubLabel() {
    $('#scrubOut').textContent = `${S.frame + 1} of ${(+$('#scrub').max) + 1}`;
  }
  $('#scrub').addEventListener('input', () => {
    S.frame = +$('#scrub').value;
    updateScrubLabel();
    setImg($('#origImg'), frameUrl(S.frame));
    schedulePreview(180);
  });

  function schedulePreview(delay = 320) {
    if (!S.clip) return;
    if (aiBlocked()) {
      stopPreviewPlay();
      $('#cutBusy').hidden = true;
      $('#previewInfo').textContent = 'Press Set up AI (left) to see the AI cut-out.';
      qualityTip();
      return;
    }
    stopPreviewPlay();
    $('#cutBusy').hidden = false;
    clearTimeout(S.prevTimer);
    S.prevTimer = setTimeout(runPreview, delay);
  }
  const METHOD_NAMES = { ai: 'AI', lineart: 'line art (fill kept)', motion: 'still scene (motion)', flood: 'plain colour', grabcut: 'busy background', existing: 'existing transparency', median: 'moving camera test' };
  function describe(info) {
    const used = info.bg_method;
    S.lastMethod = used;
    let t = used === 'ai' ? `Background removed by AI (${info.ai_model === 'cartoon' ? 'cartoon' : 'photo and film'} model).`
      : used ? `Background removed using the ${METHOD_NAMES[used] || used} method.`
      : 'Background kept. Choose a background option to cut the character out.';
    if (radio('style') === 'pixel') {
      const h = radio('size') === 'orig' ? 'full size' : `${radio('size')} px tall`;
      const pal = $('#pixelPalette').value;
      const cols = pal === 'source' ? "the clip's own colours"
        : pal === 'auto' ? `${radio('colours')} colours` : `the ${$('#pixelPalette').selectedOptions[0].textContent} palette`;
      t += ` Shown as pixel art with ${cols} at ${h}, enlarged so you can see it.`;
    }
    $('#previewInfo').textContent = t;
    qualityTip();
  }

  // Advice about the clip, only when it applies.  S.charH is the character's height in
  // the clip, measured on the previewed frame.
  const SMALL_CLIP = 160;
  function qualityTip() {
    const busyScene = ['motion', 'grabcut'].includes(S.lastMethod) && ['auto', 'grabcut'].includes(radio('bg'));
    // on a busy scene the measured height may be a fragment, so only the scene tip is given
    const h = busyScene ? 0 : (S.charH || 0), tips = [];
    const cw = +$('#cellW').value, ch = +$('#cellH').value;
    const target = cw > 0 && ch > 0 ? ch : (radio('size') === 'orig' ? 0 : +radio('size'));
    // pixel art rebuilt on its own grid is small on purpose and has exact edges
    if (h && h < SMALL_CLIP && !S.pixelArt) {
      tips.push(`This character is only about ${h} px tall in the clip, so a few edge pixels may keep a little background colour. ` +
        'The eraser and Magic erase in the editor clean them up quickly. A larger, sharper copy of the clip gives cleaner edges.');
    }
    if (h && target && radio('style') === 'original' && target > h * 1.3) {
      tips.push(`A frame height of ${target} px enlarges the character about ${(target / h).toFixed(1)} times, which blurs it. ` +
        'Choose Full to keep it sharp.');
    }
    if (busyScene) {
      tips.push('This is a busy scene. If parts of the character are missing or bits of scenery stay, try AI under Background.');
    }
    $('#qualityTip').textContent = tips.join(' ');
    $('#qualityTip').hidden = !tips.length;
  }
  async function runPreview() {
    if (S.prevCtl) S.prevCtl.abort();
    const ctl = new AbortController();
    S.prevCtl = ctl;
    $('#cutBusy').hidden = false;
    const fd = settingsForm('preview');
    fd.append('frame', String(S.frame));
    try {
      const j = await postForm('/preview', fd, ctl.signal);
      if (ctl !== S.prevCtl) return;
      const v = j.variants[0];
      $('#cutImg').src = v.png;
      S.charH = v.char_h;
      describe(v.info);
    } catch (e) {
      if (e.name !== 'AbortError') toast(e.message, 'err');
    } finally {
      if (ctl === S.prevCtl) $('#cutBusy').hidden = true;
    }
  }
  // ---- preview playback: every frame is cut out once with the current settings, then the
  // original and the result play side by side at the clip's own timing.  The prepared
  // frames are kept until a setting changes.
  let playCtl = null;
  function previewSig() {
    const parts = [];
    for (const [k, v] of settingsForm('preview').entries()) parts.push(`${k}=${v}`);
    return parts.join('&');
  }
  function setPlayIcon(state) {
    const b = $('#prevPlay');
    b.innerHTML = state === 'pause' ? '<svg class="ico"><use href="#i-pause"/></svg>'
      : state === 'busy' ? '<span class="mini-spin"></span>' : '<svg class="ico"><use href="#i-play"/></svg>';
    b.setAttribute('aria-label', state === 'pause' ? 'Pause the preview'
      : state === 'busy' ? 'Preparing every frame. Click to cancel' : 'Play the preview');
  }
  function stopPreviewPlay() {
    if (playCtl) { playCtl.abort(); playCtl = null; $('#cutBusy').hidden = true; }
    if (S.play) { clearTimeout(S.play.timer); S.play.timer = null; S.play.playing = false; }
    setPlayIcon('play');
  }
  async function togglePreviewPlay() {
    if (!S.clip) return;
    if (aiBlocked()) { toast('Set up AI first (under Background), or pick another background option.', 'err'); return; }
    if (playCtl || (S.play && S.play.playing)) { stopPreviewPlay(); return; }
    clearTimeout(S.prevTimer);
    if (S.prevCtl) S.prevCtl.abort();
    const sig = previewSig();
    if (!S.play || S.play.sig !== sig || S.play.clip !== S.clip.clip) {
      setPlayIcon('busy');
      $('#cutBusy').hidden = false;
      $('#previewInfo').textContent = 'Preparing every frame for playback...';
      const ctl = new AbortController();
      playCtl = ctl;
      try {
        const j = await runTask('/tasks/preview-all', settingsForm('preview'), {
          signal: ctl.signal,
          onProgress: (f, s) => { if (playCtl === ctl) $('#previewInfo').textContent = `${s || 'Preparing playback'} (${Math.round(f * 100)}%). Press Play again to stop.`; },
        });
        await Promise.all(j.frames.flatMap((f) => [f.orig, f.cut]).map((src) => new Promise((ok) => {
          const im = new Image(); im.onload = im.onerror = ok; im.src = src;
        })));
        S.play = { sig, clip: S.clip.clip, frames: j.frames, info: j.info, idx: 0, timer: null, playing: false };
      } catch (e) {
        if (e.name !== 'AbortError') toast(e.message, 'err');
        if (playCtl === ctl) setPlayIcon('play');
        return;
      } finally {
        if (playCtl === ctl) { playCtl = null; $('#cutBusy').hidden = true; }
      }
      describe(S.play.info);
    }
    const p = S.play;
    p.idx = Math.max(0, p.frames.findIndex((f) => f.index >= S.frame));
    p.playing = true;
    setPlayIcon('pause');
    const show = () => {
      const f = p.frames[p.idx];
      $('#origImg').src = f.orig;
      $('#cutImg').src = f.cut;
      S.frame = f.index;
      $('#scrub').value = String(f.index);
      updateScrubLabel();
      p.timer = setTimeout(() => { if (!p.playing) return; p.idx = (p.idx + 1) % p.frames.length; show(); },
        Math.max(20, f.ms));
    };
    show();
  }
  $('#prevPlay').addEventListener('click', togglePreviewPlay);

  $('#backBtn').addEventListener('click', showPreview);
  $('#toEditBtn').addEventListener('click', showEditor);

  // ------------------------------------------------------------------ eyedropper and colour lists
  function startPick(kind) {
    if (!S.clip) return;
    if ($('#previewView').hidden) showPreview();
    S.picking = kind;
    document.body.classList.add('picking');
    $('#pickBar').hidden = false;
    $('#pickText').textContent = kind === 'remove'
      ? 'Click the colour you want removed, on either picture. Press Esc to cancel.'
      : 'Click the colour you want to protect, on either picture. Press Esc to cancel.';
    $('#previewView').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function stopPick() {
    S.picking = null;
    document.body.classList.remove('picking');
    $('#pickBar').hidden = true;
  }
  $('#pickRemove').addEventListener('click', () => startPick('remove'));
  $('#pickKeep').addEventListener('click', () => startPick('keep'));
  $('#pickCancel').addEventListener('click', stopPick);

  // Pixel art is enlarged to fill its box.  From 4 times up it uses a whole number, so every
  // pixel is the same size; below that it fills the box exactly.  The image keeps its own
  // box, so clicks still map to pixels.
  function fitPix(img) {
    const f = img.parentElement, w = img.naturalWidth, h = img.naturalHeight;
    let k = img.classList.contains('pix') && w && h && f
      ? Math.min((f.clientWidth - 24) / w, (f.clientHeight - 24) / h) : 0;
    if (k >= 4) k = Math.floor(k);
    img.style.width = k > 1 ? `${Math.round(w * k)}px` : '';
    img.style.height = k > 1 ? `${Math.round(h * k)}px` : '';
  }
  $$('.frame img').forEach((img) => img.addEventListener('load', () => fitPix(img)));
  if ('ResizeObserver' in window) {
    const ro = new ResizeObserver((es) => es.forEach((e) => { const img = e.target.querySelector('img'); if (img) fitPix(img); }));
    $$('.frame').forEach((f) => ro.observe(f));
  }

  function samplePixel(img, ev) {
    const r = img.getBoundingClientRect();
    const w = img.naturalWidth, h = img.naturalHeight;
    if (!w || !h) return null;
    const x = Math.min(w - 1, Math.max(0, Math.floor((ev.clientX - r.left) * w / r.width)));
    const y = Math.min(h - 1, Math.max(0, Math.floor((ev.clientY - r.top) * h / r.height)));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    return ctx.getImageData(x, y, 1, 1).data;
  }
  ['#origImg', '#cutImg'].forEach((id) => $(id).addEventListener('click', (ev) => {
    if (!S.picking) return;
    const px = samplePixel(ev.currentTarget, ev);
    if (!px) return;
    if (px[3] < 10) { toast('That spot is see-through. Click a visible colour.'); return; }
    const kind = S.picking;
    addColor(kind, hexOf(px[0], px[1], px[2]));
    stopPick();
  }));

  function addColor(kind, hex) {
    const list = S[kind];
    hex = hex.toLowerCase();
    if (list.includes(hex)) { toast(`${hex} is already in the list.`); return; }
    if (list.length >= 8) { toast('You can pick up to 8 colours per list.', 'err'); return; }
    list.push(hex);
    renderSwatches();
    $('#adv').open = true;
    toast(kind === 'remove' ? `${hex} will be removed.` : `${hex} will be kept.`);
    schedulePreview(0);
  }
  function renderSwatches() {
    [['remove', '#removeList', '#removeLabel'], ['keep', '#keepList', '#keepLabel']].forEach(([kind, box, lbl]) => {
      const el = $(box);
      el.innerHTML = '';
      $(lbl).hidden = !S[kind].length;
      S[kind].forEach((hex, i) => {
        const s = document.createElement('span');
        s.className = 'swatch';
        s.innerHTML = `<i style="background:${hex}"></i>${hex}<button type="button" aria-label="Stop ${kind === 'remove' ? 'removing' : 'keeping'} ${hex}">×</button>`;
        s.querySelector('button').addEventListener('click', () => {
          S[kind].splice(i, 1);
          renderSwatches();
          schedulePreview(0);
        });
        el.appendChild(s);
      });
    });
  }
  function readHex() {
    let v = $('#hex').value.trim();
    if (!/^#?[0-9a-fA-F]{6}$/.test(v)) { toast('Type a colour like #ffffff.', 'err'); return null; }
    $('#hex').value = '';
    return v.startsWith('#') ? v : '#' + v;
  }
  $('#addRemove').addEventListener('click', () => { const h = readHex(); if (h) addColor('remove', h); });
  $('#addKeep').addEventListener('click', () => { const h = readHex(); if (h) addColor('keep', h); });

  // ------------------------------------------------------------------ advanced tools
  // "Use this" sets the Background choice.  The still-scene method has no button of its own:
  // Auto uses it for still scenes, so it is offered through Auto when Auto picks it here.
  const USE_SETTINGS = {
    'Plain background': { bg: 'flood', defringe: true },
    'Plain, halo kept': { bg: 'flood', defringe: false },
    'Busy background': { bg: 'grabcut', defringe: true },
    'Still scene': { bg: 'auto', defringe: true, onlyIfAuto: 'motion' },
    AI: { bg: 'ai', defringe: true },
  };
  $('#compareBtn').addEventListener('click', async () => {
    if (!S.clip) { toast('Upload an animation first.'); return; }
    showPreview();
    const grid = $('#compareGrid');
    $('#compareView').hidden = false;
    grid.innerHTML = '<p class="muted">Comparing the methods on this frame...</p>';
    $('#compareView').scrollIntoView({ behavior: 'smooth', block: 'start' });
    const fd = settingsForm('preview');
    fd.append('frame', String(S.frame));
    fd.append('compare', '1');
    try {
      const j = await postForm('/preview', fd);
      grid.innerHTML = '';
      j.variants.forEach((v) => {
        const fig = document.createElement('figure');
        fig.innerHTML = `<div class="frame checker"><img alt=""></div><figcaption><span></span></figcaption>`;
        fig.querySelector('img').src = v.png;
        fig.querySelector('img').alt = v.label;
        fig.querySelector('span').textContent = v.label;
        const use = USE_SETTINGS[v.label];
        const radioEl = use && $(`input[name="bg"][value="${use.bg}"]`);
        if (use && radioEl && (!use.onlyIfAuto || j.auto === use.onlyIfAuto)) {
          const b = document.createElement('button');
          b.type = 'button'; b.className = 'ghost small'; b.textContent = 'Use this';
          b.addEventListener('click', () => {
            radioEl.checked = true;
            $('#defringe').checked = use.defringe;
            $('#bgHint').textContent = BG_HINTS[use.bg];
            $('#compareView').hidden = true;
            showAiSetup();
            schedulePreview(0);
            toast(use.bg === 'auto' ? 'Switched to Auto, which uses the still scene method for this clip.'
              : `Switched to ${v.label === 'AI' ? 'the AI cut-out' : v.label.toLowerCase()}.`);
          });
          fig.querySelector('figcaption').appendChild(b);
        }
        grid.appendChild(fig);
      });
    } catch (e) { grid.innerHTML = ''; toast(e.message, 'err'); }
  });
  $('#compareClose').addEventListener('click', () => { $('#compareView').hidden = true; });

  $('#testBtn').addEventListener('click', async () => {
    const out = $('#testOut');
    out.hidden = false;
    out.textContent = 'Running the self-test. This takes about half a minute...';
    try {
      const r = await api('/tests', { method: 'POST' });
      const j = await r.json();
      out.textContent = (j.ok ? 'Everything passed.\n\n' : 'Some checks failed.\n\n') + j.output;
    } catch (e) { out.textContent = 'The self-test could not run: ' + e.message; }
  });

  // ------------------------------------------------------------------ create the sheet
  $('#createBtn').addEventListener('click', createSheet);
  $('#overlayCancel').addEventListener('click', () => { if (S.buildCtl) S.buildCtl.abort(); });
  async function createSheet() {
    if (!S.clip) return;
    if (hasHandEdits() && !S.confirmRebuild) {
      S.confirmRebuild = true;
      note('This replaces the frames you edited by hand. Press Create sprite sheet again to continue.', 'confirm');
      clearTimeout(createSheet.timer);
      createSheet.timer = setTimeout(() => { S.confirmRebuild = false; note('Edit any frame, then download.'); }, 8000);
      return;
    }
    S.confirmRebuild = false;
    const w = $('#cellW').value, h = $('#cellH').value;
    if ((w && !h) || (!w && h)) {
      $('#adv').open = true;
      note('Fill in both the exact width and height, or leave both empty.', 'err');
      return;
    }
    stopPick();
    if (aiBlocked()) {
      note('Set up AI first (under Background), or pick another background option.', 'err');
      $('#aiDownload').focus();
      return;
    }
    const slow = radio('bg') === 'grabcut' || $('#denoise').value === 'nlm';
    busy(true, 'Building your sprite sheet',
      radio('bg') === 'ai' ? 'The AI looks at every frame in the sheet, a second or two each.'
        : slow ? 'Busy backgrounds and noise reduction take longer, up to a minute for long clips.'
        : 'This usually takes a few seconds.');
    $('#createBtn').disabled = true;
    const ctl = new AbortController();
    S.buildCtl = ctl;
    try {
      const j = await runTask('/tasks/sheet', settingsForm('sheet'), { signal: ctl.signal, onProgress: busyProgress });
      busyProgress(1, 'Opening the editor');
      await openEditor(j);
      note('Done. Touch up any frame, then download.');
      if (matchMedia('(max-width: 900px)').matches) $('#editView').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) {
      if (e.name === 'AbortError') { note('Cancelled. Change the settings and create the sheet again.'); }
      else { note(e.message, 'err'); toast(e.message, 'err'); }
    } finally {
      if (S.buildCtl === ctl) S.buildCtl = null;
      busy(false);
      $('#createBtn').disabled = false;
    }
  }

  // ------------------------------------------------------------------ frame editor
  const edC = $('#ed'), onC = $('#onion'), animC = $('#anim');
  const edX = edC.getContext('2d'), onX = onC.getContext('2d'), animX = animC.getContext('2d');
  const HISTORY = 40;

  async function fetchRaw(job, layer) {
    const r = await api(`/job/${job}/cells.raw?layer=${layer}`);
    if (!r.ok) throw new Error('The frames could not be loaded. Create the sheet again.');
    return r.arrayBuffer();
  }

  async function openEditor(j) {
    const m = j.meta, w = m.cell_w, h = m.cell_h, n = m.frame_count, size = w * h * 4;
    const [auto, src] = await Promise.all([fetchRaw(j.job, 'auto'), fetchRaw(j.job, 'source')]);
    if (auto.byteLength !== size * n || src.byteLength !== size * n) {
      throw new Error('The frames could not be loaded. Create the sheet again.');
    }
    closeEditor();
    const frames = [];
    for (let k = 0; k < n; k++) {
      const base = new Uint8ClampedArray(auto.slice(k * size, (k + 1) * size));
      frames.push({ base, data: base.slice(), src: new Uint8ClampedArray(src.slice(k * size, (k + 1) * size)),
        undo: [], redo: [], edited: false });
    }
    S.ed = { job: j.job, name: j.name, meta: m, w, h, n, frames, cur: 0, tool: 'erase',
      zoom: 1, ox: 0, oy: 0, autoFit: true, onion: false, dirty: false, saving: null, saveTimer: null,
      playing: true, pidx: 0, timer: null, thumbs: [], links: j, sel: null };
    [edC, onC, animC].forEach((c) => { c.width = w; c.height = h; });
    $('#selOverlay').setAttribute('viewBox', `0 0 ${w} ${h}`);
    $('#fpsOut').textContent = `${m.fps.toFixed(1).replace(/\.0$/, '')} fps`;
    buildStrip();
    renderSummary(j);
    updateLinks(j);
    updateSaveState();
    showEditor();
    sizeAnim();
    $('#onionBtn').setAttribute('aria-pressed', 'false');
    setTool('erase');
    select(0);
    requestAnimationFrame(() => fitZoom());
    play();
  }

  // the animation preview fills its box (which is smaller on narrow screens), keeping
  // the frame's shape
  function sizeAnim() {
    const e = S.ed;
    if (!e) return;
    const box = animC.parentElement;
    const bw = Math.max(40, box.clientWidth - 16), bh = Math.max(40, box.clientHeight - 16);
    const k = Math.min(bw / e.w, bh / e.h);
    animC.style.width = Math.max(1, Math.round(e.w * k)) + 'px';
    animC.style.height = Math.max(1, Math.round(e.h * k)) + 'px';
    animC.style.imageRendering = k >= 1 ? 'pixelated' : 'auto';   // smooth when shrunk
  }

  function closeEditor() {
    if (!S.ed) return;
    stopAnim();
    clearTimeout(S.ed.saveTimer);
    S.ed = null;
    $('#editView').hidden = true;
    $('#strip').innerHTML = '';
  }

  function showEditor() {
    if (!S.ed) return;
    stopPreviewPlay();
    $('#welcome').hidden = true;
    $('#previewView').hidden = true;
    $('#editView').hidden = false;
    sizeAnim();
    if (!S.ed.timer && S.ed.playing) play();
  }

  function renderSummary(j) {
    const m = j.meta;
    const p = m.padding;
    $('#summary').textContent =
      `${plural(m.frame_count, 'frame')} of ${m.cell_w} × ${m.cell_h} px in a ${m.columns} by ${m.rows} grid. ` +
      `The sheet is ${m.sheet_w} × ${m.sheet_h} px and plays at ${m.fps.toFixed(1).replace(/\.0$/, '')} frames per second.`;
    const st = m.settings || {};
    const pal = st.style === 'pixel' ? (st.palette || []) : [];
    $('#palette').hidden = !pal.length;
    $('#paletteChips').innerHTML = '';
    pal.forEach((hex) => {
      const i = document.createElement('i');
      i.style.background = hex;
      i.title = hex;
      $('#paletteChips').appendChild(i);
    });
    if (pal.length) $('#palette').querySelector('.palette-label').textContent = `Pixel art palette, ${pal.length} colours`;
    const ul = $('#notices');
    ul.innerHTML = '';
    (m.warnings || []).forEach((w) => {
      const li = document.createElement('li');
      li.textContent = w.endsWith('.') ? w : w + '.';
      ul.appendChild(li);
    });
    $('#uCell').textContent = `${m.cell_w} × ${m.cell_h}`;
    $('#uOff').textContent = `${p}, ${p}`;
    $('#uPad').textContent = `${2 * p}, ${2 * p}`;
    $('#uFps').textContent = `${Math.round(m.fps)}`;
  }

  function buildStrip() {
    const e = S.ed, strip = $('#strip');
    strip.innerHTML = '';
    e.thumbs = [];
    const sc = Math.min(70 / e.w, 80 / e.h);
    e.frames.forEach((f, k) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'thumb';
      b.setAttribute('role', 'option');
      b.setAttribute('aria-selected', 'false');
      b.setAttribute('aria-label', `Frame ${k + 1}`);
      b.innerHTML = '<span class="cell"><canvas></canvas></span><span class="lbl"><span class="dot"></span><span></span></span>';
      b.querySelector('.lbl span:last-child').textContent = String(k + 1);
      const c = b.querySelector('canvas');
      c.width = e.w; c.height = e.h;
      c.style.width = Math.max(1, Math.round(e.w * sc)) + 'px';
      c.style.height = Math.max(1, Math.round(e.h * sc)) + 'px';
      c.style.imageRendering = sc >= 1 ? 'pixelated' : 'auto';
      b.addEventListener('click', () => select(k));
      strip.appendChild(b);
      e.thumbs.push({ btn: b, ctx: c.getContext('2d') });
      drawThumb(k);
    });
  }

  const imgData = (f) => new ImageData(f.data, S.ed.w, S.ed.h);
  function drawThumb(k) {
    const e = S.ed, t = e.thumbs[k];
    t.ctx.putImageData(imgData(e.frames[k]), 0, 0);
    t.btn.classList.toggle('edited', e.frames[k].edited);
    t.btn.title = e.frames[k].edited ? `Frame ${k + 1}, edited by hand` : `Frame ${k + 1}`;
  }
  function draw() {
    const e = S.ed;
    edX.putImageData(imgData(e.frames[e.cur]), 0, 0);
    if (e.onion && e.n > 1) onX.putImageData(imgData(e.frames[(e.cur - 1 + e.n) % e.n]), 0, 0);
    else onX.clearRect(0, 0, e.w, e.h);
  }
  function select(k) {
    const e = S.ed;
    e.cur = (k + e.n) % e.n;
    e.thumbs.forEach((t, i) => t.btn.setAttribute('aria-selected', i === e.cur ? 'true' : 'false'));
    const t = e.thumbs[e.cur].btn, strip = $('#strip');      // scroll the strip only, not the page
    if (t.offsetLeft < strip.scrollLeft) strip.scrollLeft = t.offsetLeft - 12;
    else if (t.offsetLeft + t.offsetWidth > strip.scrollLeft + strip.clientWidth) {
      strip.scrollLeft = t.offsetLeft + t.offsetWidth - strip.clientWidth + 12;
    }
    draw();
    updateHistory();
  }

  // tools
  function setTool(t) {
    const e = S.ed;
    if (!e) return;
    e.tool = t;
    $$('.tool').forEach((b) => b.setAttribute('aria-pressed', b.dataset.tool === t ? 'true' : 'false'));
    const wand = t === 'magic' || t === 'keep', sel = t === 'select';
    $('#sizeOpt').hidden = wand || sel;
    $('#tolOpt').hidden = !wand;
    $('#selOpt').hidden = !sel;
    edC.classList.toggle('magic', wand);
    edC.classList.toggle('select', sel);
    $('#ring').hidden = true;
    renderSel();
    if (sel && !S.selToldOnce) {
      S.selToldOnce = true;
      toast('Drag over the frame to select a part of it, then keep, erase or bring it back.');
    }
  }
  $$('.tool').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));
  const brush = $('#brush');
  const setBrush = (v) => {
    brush.value = String(Math.max(1, Math.min(64, v)));
    $('#brushOut').textContent = `${brush.value} px`;
  };
  brush.addEventListener('input', () => setBrush(+brush.value));
  $('#magicTol').addEventListener('input', () => { $('#magicTolOut').textContent = $('#magicTol').value; });

  // zoom and pan.  The frame is placed with a transform: e.ox, e.oy is the frame's top-left
  // inside the view, e.zoom its scale.  The wheel zooms smoothly around the pointer;
  // Space+drag or a middle-button drag moves the frame.
  const wrapEl = $('#canvasWrap'), stackEl = $('#canvasStack');
  const HUD_SPACE = 52;                       // keep the fitted frame clear of the zoom bar
  function place() {
    const e = S.ed;
    const W = wrapEl.clientWidth, H = wrapEl.clientHeight, fw = e.w * e.zoom, fh = e.h * e.zoom;
    const keep = Math.min(48, fw / 2, fh / 2);          // never lose the frame off screen
    e.ox = Math.min(W - keep, Math.max(keep - fw, e.ox));
    e.oy = Math.min(H - keep, Math.max(keep - fh, e.oy));
    stackEl.style.transform = `translate(${Math.round(e.ox)}px, ${Math.round(e.oy)}px)`;
  }
  function setZoom(z, fit) {
    const e = S.ed;
    e.zoom = Math.max(0.1, Math.min(32, z));
    e.autoFit = !!fit;
    const W = Math.max(1, Math.round(e.w * e.zoom)) + 'px', H = Math.max(1, Math.round(e.h * e.zoom)) + 'px';
    [edC, onC].forEach((c) => { c.style.width = W; c.style.height = H; c.classList.toggle('pixelated', e.zoom >= 2); });
    $('#zoomOutTxt').textContent = `${Math.round(e.zoom * 100)}%`;
  }
  function zoomAt(z, clientX, clientY) {
    const e = S.ed;
    if (!e) return;
    const r = wrapEl.getBoundingClientRect();
    const px = clientX - r.left, py = clientY - r.top;
    const fx = (px - e.ox) / e.zoom, fy = (py - e.oy) / e.zoom;   // frame pixel under the pointer
    setZoom(z, false);
    e.ox = px - fx * e.zoom;
    e.oy = py - fy * e.zoom;
    place();
  }
  function zoomCentre(z) {
    const r = wrapEl.getBoundingClientRect();
    zoomAt(z, r.left + r.width / 2, r.top + (r.height - HUD_SPACE) / 2);
  }
  function fitZoom() {
    const e = S.ed;
    if (!e) return;
    const W = wrapEl.clientWidth, H = wrapEl.clientHeight - HUD_SPACE;
    const z = Math.min((W - 48) / e.w, (H - 32) / e.h);
    setZoom(z >= 1 ? Math.max(1, Math.floor(z * 4) / 4) : z, true);
    e.ox = (W - e.w * e.zoom) / 2;
    e.oy = Math.max(16, (H - e.h * e.zoom) / 2);
    place();
  }
  $('#zoomIn').addEventListener('click', () => zoomCentre(S.ed.zoom * 1.25));
  $('#zoomOut').addEventListener('click', () => zoomCentre(S.ed.zoom / 1.25));
  $('#zoomOutTxt').addEventListener('click', () => zoomCentre(1));
  $('#zoomFit').addEventListener('click', fitZoom);
  wrapEl.addEventListener('wheel', (ev) => {
    if (!S.ed) return;
    ev.preventDefault();
    const dy = ev.deltaY * (ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? 400 : 1);
    const k = ev.ctrlKey ? 0.01 : 0.0012;           // trackpad pinch sends small deltas with Ctrl
    const f = Math.min(1.25, Math.max(0.8, Math.exp(-dy * k)));
    zoomAt(S.ed.zoom * f, ev.clientX, ev.clientY);
  }, { passive: false });
  let resizeT;
  window.addEventListener('resize', () => {
    clearTimeout(resizeT);
    resizeT = setTimeout(() => {
      if (!S.ed || $('#editView').hidden) return;
      sizeAnim();
      if (S.ed.autoFit) fitZoom(); else place();
    }, 150);
  });

  let panKey = false, pan = null;
  function setPanKey(on) {
    panKey = on;
    wrapEl.classList.toggle('panning', on);
    if (on) $('#ring').hidden = true;
  }
  wrapEl.addEventListener('pointerdown', (ev) => {        // capture: runs before painting
    if (!S.ed || !(ev.button === 1 || (ev.button === 0 && panKey))) return;
    ev.preventDefault();
    ev.stopPropagation();
    pan = { x: ev.clientX, y: ev.clientY, ox: S.ed.ox, oy: S.ed.oy };
    wrapEl.setPointerCapture(ev.pointerId);
    wrapEl.classList.add('dragging');
  }, true);
  wrapEl.addEventListener('pointermove', (ev) => {
    if (!pan) return;
    S.ed.ox = pan.ox + (ev.clientX - pan.x);
    S.ed.oy = pan.oy + (ev.clientY - pan.y);
    S.ed.autoFit = false;
    place();
  });
  const endPan = () => { if (pan) { pan = null; wrapEl.classList.remove('dragging'); } };
  wrapEl.addEventListener('pointerup', endPan);
  wrapEl.addEventListener('pointercancel', endPan);
  wrapEl.addEventListener('mousedown', (ev) => { if (ev.button === 1) ev.preventDefault(); });   // no autoscroll

  function setOnion(on) {
    S.ed.onion = on;
    $('#onionBtn').setAttribute('aria-pressed', on ? 'true' : 'false');
    draw();
  }
  $('#onionBtn').addEventListener('click', () => setOnion(!S.ed.onion));
  $$('.bd').forEach((b) => b.addEventListener('click', () => {
    $$('.bd').forEach((x) => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
    ['checker', 'dark', 'light', 'green'].forEach((c) => wrapEl.classList.toggle(c, c === b.dataset.bd));
  }));

  // painting
  let drawing = false, last = null, changed = false;
  function toCell(ev) {
    const r = edC.getBoundingClientRect();
    return { x: (ev.clientX - r.left) * S.ed.w / r.width, y: (ev.clientY - r.top) * S.ed.h / r.height };
  }
  function stamp(x, y) {
    const e = S.ed, f = e.frames[e.cur], d = f.data, w = e.w, h = e.h;
    const size = +brush.value, r = size / 2, restore = e.tool === 'restore';
    const x0 = Math.max(0, Math.floor(x - r)), x1 = Math.min(w - 1, Math.ceil(x + r));
    const y0 = Math.max(0, Math.floor(y - r)), y1 = Math.min(h - 1, Math.ceil(y + r));
    const single = size <= 1;
    for (let yy = y0; yy <= y1; yy++) {
      for (let xx = x0; xx <= x1; xx++) {
        if (single) { if (xx !== Math.floor(x) || yy !== Math.floor(y)) continue; }
        else {
          const dx = xx + 0.5 - x, dy = yy + 0.5 - y;
          if (dx * dx + dy * dy > r * r) continue;
        }
        const i = (yy * w + xx) * 4;
        if (restore) {
          if (d[i] !== f.src[i] || d[i + 1] !== f.src[i + 1] || d[i + 2] !== f.src[i + 2] || d[i + 3] !== f.src[i + 3]) {
            d[i] = f.src[i]; d[i + 1] = f.src[i + 1]; d[i + 2] = f.src[i + 2]; d[i + 3] = f.src[i + 3];
            changed = true;
          }
        } else if (d[i + 3] !== 0 || d[i] || d[i + 1] || d[i + 2]) {
          d[i] = d[i + 1] = d[i + 2] = d[i + 3] = 0;
          changed = true;
        }
      }
    }
  }
  function strokeTo(a, b) {
    const r = Math.max(0.5, +brush.value / 4);
    const dist = Math.hypot(b.x - a.x, b.y - a.y);
    const steps = Math.max(1, Math.ceil(dist / r));
    for (let s = 1; s <= steps; s++) stamp(a.x + (b.x - a.x) * s / steps, a.y + (b.y - a.y) * s / steps);
  }
  function snapshot() {
    const f = S.ed.frames[S.ed.cur];
    f.undo.push(f.data.slice());
    if (f.undo.length > HISTORY) f.undo.shift();
    f.redo = [];
  }
  edC.addEventListener('pointerdown', (ev) => {
    if (!S.ed || ev.button !== 0) return;
    ev.preventDefault();
    const p = toCell(ev);
    if (S.ed.tool === 'magic') { magicErase(p); return; }
    if (S.ed.tool === 'keep') { magicKeep(p); return; }
    if (S.ed.tool === 'select') { startSel(p); edC.setPointerCapture(ev.pointerId); return; }
    edC.setPointerCapture(ev.pointerId);
    snapshot();
    drawing = true; changed = false; last = p;
    stamp(p.x, p.y);
    draw();
  });
  edC.addEventListener('pointermove', (ev) => {
    moveRing(ev);
    if (selecting) { moveSel(toCell(ev)); return; }
    if (!drawing) return;
    const p = toCell(ev);
    strokeTo(last, p);
    last = p;
    draw();
  });
  function endStroke() {
    if (!drawing) return;
    drawing = false;
    const f = S.ed.frames[S.ed.cur];
    if (!changed) { f.undo.pop(); updateHistory(); return; }
    afterEdit(S.ed.cur);
  }
  edC.addEventListener('pointerup', () => { endSel(); endStroke(); });
  edC.addEventListener('pointercancel', () => { endSel(); endStroke(); });
  edC.addEventListener('lostpointercapture', () => { endSel(); endStroke(); });
  edC.addEventListener('pointerleave', () => { if (!drawing) $('#ring').hidden = true; });

  function moveRing(ev) {
    const ring = $('#ring');
    if (!S.ed || ['magic', 'keep', 'select'].includes(S.ed.tool) || panKey || pan) { ring.hidden = true; return; }
    const st = $('#canvasStack').getBoundingClientRect();
    const d = Math.max(4, +brush.value * S.ed.zoom);
    ring.style.width = d + 'px';
    ring.style.height = d + 'px';
    ring.style.left = (ev.clientX - st.left) + 'px';
    ring.style.top = (ev.clientY - st.top) + 'px';
    ring.hidden = false;
  }

  function magicErase(p) {
    const e = S.ed, f = e.frames[e.cur], d = f.data, w = e.w, h = e.h;
    const x = Math.floor(p.x), y = Math.floor(p.y);
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i0 = (y * w + x) * 4;
    if (d[i0 + 3] === 0) { toast('That spot is already see-through.'); return; }
    const r0 = d[i0], g0 = d[i0 + 1], b0 = d[i0 + 2], tol = +$('#magicTol').value, t2 = tol * tol;
    const match = (i) => d[i + 3] > 0 &&
      (d[i] - r0) * (d[i] - r0) + (d[i + 1] - g0) * (d[i + 1] - g0) + (d[i + 2] - b0) * (d[i + 2] - b0) <= t2;
    snapshot();
    let count = 0;
    if ($('#magicAll').checked) {
      for (let i = 0; i < d.length; i += 4) if (match(i)) { d[i] = d[i + 1] = d[i + 2] = d[i + 3] = 0; count++; }
    } else {
      const seen = new Uint8Array(w * h), stack = new Int32Array(w * h);
      let sp = 0;
      stack[sp++] = y * w + x; seen[y * w + x] = 1;
      while (sp) {
        const q = stack[--sp], i = q * 4;
        if (!match(i)) continue;
        d[i] = d[i + 1] = d[i + 2] = d[i + 3] = 0;
        count++;
        const qx = q % w, qy = (q - qx) / w;
        if (qx > 0 && !seen[q - 1]) { seen[q - 1] = 1; stack[sp++] = q - 1; }
        if (qx < w - 1 && !seen[q + 1]) { seen[q + 1] = 1; stack[sp++] = q + 1; }
        if (qy > 0 && !seen[q - w]) { seen[q - w] = 1; stack[sp++] = q - w; }
        if (qy < h - 1 && !seen[q + w]) { seen[q + w] = 1; stack[sp++] = q + w; }
      }
    }
    if (!count) { f.undo.pop(); toast('Nothing matched there. Try a higher similarity.'); return; }
    draw();
    afterEdit(e.cur);
    toast(`Erased ${count} pixel${count === 1 ? '' : 's'}.`);
  }

  function magicKeep(p) {
    // The opposite of magic erase: the region is found in the ORIGINAL picture (the restore
    // layer), starting at the clicked point, and copied back into the frame.
    const e = S.ed, f = e.frames[e.cur], d = f.data, s = f.src, w = e.w, h = e.h;
    const x = Math.floor(p.x), y = Math.floor(p.y);
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i0 = (y * w + x) * 4;
    if (s[i0 + 3] === 0) { toast('There is nothing in the original picture at that spot.'); return; }
    const r0 = s[i0], g0 = s[i0 + 1], b0 = s[i0 + 2], tol = +$('#magicTol').value, t2 = tol * tol;
    const match = (i) => s[i + 3] > 0 &&
      (s[i] - r0) * (s[i] - r0) + (s[i + 1] - g0) * (s[i + 1] - g0) + (s[i + 2] - b0) * (s[i + 2] - b0) <= t2;
    snapshot();
    let count = 0;
    const bring = (i) => {
      if (d[i] !== s[i] || d[i + 1] !== s[i + 1] || d[i + 2] !== s[i + 2] || d[i + 3] !== s[i + 3]) {
        d[i] = s[i]; d[i + 1] = s[i + 1]; d[i + 2] = s[i + 2]; d[i + 3] = s[i + 3];
        count++;
      }
    };
    if ($('#magicAll').checked) {
      for (let i = 0; i < d.length; i += 4) if (match(i)) bring(i);
    } else {
      const seen = new Uint8Array(w * h), stack = new Int32Array(w * h);
      let sp = 0;
      stack[sp++] = y * w + x; seen[y * w + x] = 1;
      while (sp) {
        const q = stack[--sp], i = q * 4;
        if (!match(i)) continue;
        bring(i);
        const qx = q % w, qy = (q - qx) / w;
        if (qx > 0 && !seen[q - 1]) { seen[q - 1] = 1; stack[sp++] = q - 1; }
        if (qx < w - 1 && !seen[q + 1]) { seen[q + 1] = 1; stack[sp++] = q + 1; }
        if (qy > 0 && !seen[q - w]) { seen[q - w] = 1; stack[sp++] = q - w; }
        if (qy < h - 1 && !seen[q + w]) { seen[q + w] = 1; stack[sp++] = q + w; }
      }
    }
    if (!count) { f.undo.pop(); toast('That area is already there.'); return; }
    draw();
    afterEdit(e.cur);
    toast(`Brought back ${count} pixel${count === 1 ? '' : 's'}.`);
  }

  // selection: drag a box or draw a lasso, then keep only it, erase it or bring the
  // original back inside it, on this frame or on every frame
  let selShape = 'rect', selecting = null;
  const clampP = (p) => ({ x: Math.max(0, Math.min(S.ed.w, p.x)), y: Math.max(0, Math.min(S.ed.h, p.y)) });
  function rectPts(a, b) {               // boxes snap to whole pixels, so they are exact
    const x0 = Math.floor(Math.min(a.x, b.x)), x1 = Math.ceil(Math.max(a.x, b.x));
    const y0 = Math.floor(Math.min(a.y, b.y)), y1 = Math.ceil(Math.max(a.y, b.y));
    return [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  }
  function selD(pts, closed) {
    if (!pts || pts.length < 2) return '';
    return 'M' + pts.map((q) => `${q.x.toFixed(2)} ${q.y.toFixed(2)}`).join('L') + (closed ? 'Z' : '');
  }
  function renderSel() {
    const e = S.ed;
    const show = e && e.tool === 'select';
    let pts = null, closed = true;
    if (show && selecting) {
      pts = selShape === 'rect' ? rectPts(selecting.start, selecting.last) : selecting.pts;
      closed = selShape === 'rect';
    } else if (show && e.sel) pts = e.sel;
    const d = selD(pts, closed);
    ['#selA', '#selB'].forEach((id) => $(id).setAttribute('d', d));
    $('#selFill').setAttribute('d', closed ? d : '');
    if (e) {
      ['#selKeep', '#selErase', '#selRestore'].forEach((id) => { $(id).disabled = !e.sel; });
    }
  }
  function setSel(pts) { S.ed.sel = pts; renderSel(); }
  function startSel(p) {
    p = clampP(p);
    selecting = { start: p, last: p, pts: [p] };
    renderSel();
  }
  function moveSel(p) {
    p = clampP(p);
    const l = selecting.pts[selecting.pts.length - 1];
    selecting.last = p;
    if (selShape === 'lasso' && Math.hypot(p.x - l.x, p.y - l.y) >= 0.5) selecting.pts.push(p);
    renderSel();
  }
  function endSel() {
    if (!selecting) return;
    const s = selecting;
    selecting = null;
    if (selShape === 'rect') {
      const r = rectPts(s.start, s.last);
      const empty = r[1].x - r[0].x < 1 || r[2].y - r[1].y < 1 ||
        Math.hypot(s.last.x - s.start.x, s.last.y - s.start.y) < 1;
      setSel(empty ? null : r);                 // a plain click clears the selection
    } else {
      setSel(s.pts.length >= 3 ? s.pts : null);
    }
  }
  function selMask() {
    // which pixels the selection covers: the shape is filled on a hidden canvas and a
    // pixel counts when at least half of it is inside
    const e = S.ed, c = document.createElement('canvas');
    c.width = e.w; c.height = e.h;
    const x = c.getContext('2d');
    x.beginPath();
    e.sel.forEach((q, i) => (i ? x.lineTo(q.x, q.y) : x.moveTo(q.x, q.y)));
    x.closePath();
    x.fill();
    const a = x.getImageData(0, 0, e.w, e.h).data, m = new Uint8Array(e.w * e.h);
    for (let q = 0; q < m.length; q++) m[q] = a[q * 4 + 3] >= 128 ? 1 : 0;
    return m;
  }
  function applySel(action) {
    const e = S.ed;
    if (!e || !e.sel) return;
    const m = selMask(), all = $('#selAll').checked;
    const targets = all ? [...Array(e.n).keys()] : [e.cur];
    let total = 0, touched = 0;
    targets.forEach((k) => {
      const f = e.frames[k], d = f.data, s = f.src, before = d.slice();
      let count = 0;
      for (let q = 0; q < m.length; q++) {
        if (action === 'keep' ? m[q] : !m[q]) continue;
        const i = q * 4;
        if (action === 'restore') {
          if (d[i] !== s[i] || d[i + 1] !== s[i + 1] || d[i + 2] !== s[i + 2] || d[i + 3] !== s[i + 3]) {
            d[i] = s[i]; d[i + 1] = s[i + 1]; d[i + 2] = s[i + 2]; d[i + 3] = s[i + 3];
            count++;
          }
        } else if (d[i + 3] || d[i] || d[i + 1] || d[i + 2]) {
          d[i] = d[i + 1] = d[i + 2] = d[i + 3] = 0;
          count++;
        }
      }
      if (!count) return;
      f.undo.push(before);
      if (f.undo.length > HISTORY) f.undo.shift();
      f.redo = [];
      total += count;
      touched++;
      afterEdit(k);
    });
    draw();
    if (!total) { toast('Nothing changed there.'); return; }
    const verb = { keep: 'Cleared', erase: 'Erased', restore: 'Brought back' }[action];
    const what = action === 'keep' ? 'outside the selection' : 'inside the selection';
    toast(`${verb} ${total} pixel${total === 1 ? '' : 's'} ${what}` +
      (all ? ` on ${touched} frame${touched === 1 ? '' : 's'}. Undo works frame by frame.` : '.'));
  }
  $$('.mini-seg button').forEach((b) => b.addEventListener('click', () => {
    selShape = b.dataset.shape;
    $$('.mini-seg button').forEach((x) => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
    toast(selShape === 'rect' ? 'Drag over the frame to select a box.'
      : 'Draw around the part you want. The ends join up by themselves.');
  }));
  $('#selKeep').addEventListener('click', () => applySel('keep'));
  $('#selErase').addEventListener('click', () => applySel('erase'));
  $('#selRestore').addEventListener('click', () => applySel('restore'));

  // editing tips behind the bulb button
  function setTips(open) {
    const p = $('#tipsPanel');
    p.hidden = !open;
    $('#tipsBtn').setAttribute('aria-expanded', open ? 'true' : 'false');
    if (!open) return;
    p.style.left = ''; p.style.right = '';
    const r = p.getBoundingClientRect();                 // keep it on screen on small widths
    if (r.left < 8) { p.style.left = '0'; p.style.right = 'auto'; }
  }
  $('#tipsBtn').addEventListener('click', (ev) => { ev.stopPropagation(); setTips($('#tipsPanel').hidden); });
  document.addEventListener('pointerdown', (ev) => {      // any press outside closes it
    if (!$('#tipsPanel').hidden && !ev.target.closest('.tips-pop')) setTips(false);
  }, true);

  // history
  function sameAs(a, b) {
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }
  function afterEdit(k) {
    const e = S.ed, f = e.frames[k];
    f.edited = !sameAs(f.data, f.base);
    drawThumb(k);
    updateHistory();
    e.dirty = true;
    updateSaveState();
    clearTimeout(e.saveTimer);
    e.saveTimer = setTimeout(() => saveEdits().catch((err) => toast(err.message, 'err')), 1200);
  }
  function updateHistory() {
    const e = S.ed;
    if (!e) return;
    const f = e.frames[e.cur];
    $('#undoBtn').disabled = !f.undo.length;
    $('#redoBtn').disabled = !f.redo.length;
    $('#resetBtn').disabled = !f.edited;
  }
  function undo() {
    const e = S.ed, f = e.frames[e.cur];
    if (!f.undo.length) return;
    f.redo.push(f.data.slice());
    f.data.set(f.undo.pop());
    draw();
    afterEdit(e.cur);
  }
  function redo() {
    const e = S.ed, f = e.frames[e.cur];
    if (!f.redo.length) return;
    f.undo.push(f.data.slice());
    f.data.set(f.redo.pop());
    draw();
    afterEdit(e.cur);
  }
  function resetFrame() {
    const e = S.ed, f = e.frames[e.cur];
    if (!f.edited) return;
    snapshot();
    f.data.set(f.base);
    draw();
    afterEdit(e.cur);
    toast(`Frame ${e.cur + 1} is back to the automatic result. Undo brings your edits back.`);
  }
  $('#undoBtn').addEventListener('click', undo);
  $('#redoBtn').addEventListener('click', redo);
  $('#resetBtn').addEventListener('click', resetFrame);

  // animation preview (uses the edited frames, so changes show at once)
  function drawAnim() {
    const e = S.ed;
    animX.putImageData(imgData(e.frames[e.pidx]), 0, 0);
    e.thumbs.forEach((t, i) => t.btn.classList.toggle('playing', i === e.pidx && e.playing));
  }
  function play() {
    const e = S.ed;
    if (!e) return;
    stopAnim();
    e.playing = true;
    $('#playBtn').innerHTML = '<svg class="ico"><use href="#i-pause"/></svg>';
    $('#playBtn').setAttribute('aria-label', 'Pause the animation');
    drawAnim();
    e.timer = setInterval(() => { e.pidx = (e.pidx + 1) % e.n; drawAnim(); }, 1000 / Math.max(0.5, e.meta.fps));
  }
  function stopAnim() {
    const e = S.ed;
    if (!e || !e.timer) return;
    clearInterval(e.timer);
    e.timer = null;
  }
  function pause() {
    const e = S.ed;
    stopAnim();
    e.playing = false;
    $('#playBtn').innerHTML = '<svg class="ico"><use href="#i-play"/></svg>';
    $('#playBtn').setAttribute('aria-label', 'Play the animation');
    drawAnim();
  }
  $('#playBtn').addEventListener('click', () => (S.ed.playing ? pause() : play()));

  // saving and downloads
  function updateSaveState() {
    const e = S.ed, el = $('#saveState');
    const edited = e.frames.filter((f) => f.edited).length;
    el.classList.toggle('dirty', e.dirty);
    if (e.saving) el.textContent = 'Saving your edits...';
    else if (e.dirty) el.textContent = 'Edits not saved yet. They are saved automatically.';
    else if (edited) el.textContent = `All changes saved. ${edited} frame${edited === 1 ? '' : 's'} edited by hand.`;
    else el.textContent = 'No hand edits. The downloads hold the automatic result.';
  }
  async function saveEdits() {
    const e = S.ed;
    if (!e) return;
    clearTimeout(e.saveTimer);
    if (e.saving) await e.saving;
    if (!e.dirty) return;
    const fd = new FormData();
    e.frames.forEach((f, k) => { if (f.edited) fd.append('f' + k, new Blob([f.data]), 'f' + k); });
    e.dirty = false;
    const job = (async () => {
      try {
        const j = await postForm(`/edit/${e.job}`, fd);
        if (S.ed === e) updateLinks(j);
      } catch (err) {
        e.dirty = true;
        throw err;
      } finally {
        e.saving = null;
        if (S.ed === e) updateSaveState();
      }
    })();
    e.saving = job;
    updateSaveState();
    return job;
  }
  function updateLinks(j) {
    const set = (id, href, name) => { const a = $(id); a.href = href + '&download=1'; a.download = name; };
    set('#dlPng', j.sheet, `${j.name}.png`);
    set('#dlJson', j.json, `${j.name}.json`);
    set('#dlZip', j.zip, `${j.name}_frames.zip`);
    const x = j.exports || {};
    set('#dlGodot', x.godot, `${j.name}.tres`);
    set('#dlAtlas', x.atlas, `${j.name}_atlas.json`);
    set('#dlGif', x.gif, `${j.name}.gif`);
    set('#dlAll', x.all, `${j.name}_all.zip`);
  }
  // every download first saves unsaved edits, so the file always matches the editor
  ['#dlPng', '#dlJson', '#dlZip', '#dlGodot', '#dlAtlas', '#dlGif', '#dlAll'].forEach((id) => $(id).addEventListener('click', async (ev) => {
    const e = S.ed;
    if (HOST) {                       // files come from Python in the page, not a server
      ev.preventDefault();
      try {
        if (e && (e.dirty || e.saving)) await saveEdits();
        await HOST.download($(id).getAttribute('href'), $(id).download);
      } catch (err) { toast('The file could not be prepared: ' + err.message, 'err'); }
      return;
    }
    if (!e || (!e.dirty && !e.saving)) return;
    ev.preventDefault();
    try {
      await saveEdits();
      const a = document.createElement('a');
      a.href = $(id).href;
      a.download = $(id).download;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err) { toast('Your edits could not be saved: ' + err.message, 'err'); }
  }));
  document.addEventListener('keyup', (ev) => { if (ev.key === ' ' && panKey) setPanKey(false); });
  window.addEventListener('blur', () => { if (panKey) setPanKey(false); });
  window.addEventListener('beforeunload', (ev) => {
    if (S.ed && (S.ed.dirty || S.ed.saving)) { ev.preventDefault(); ev.returnValue = ''; }
  });

  // ------------------------------------------------------------------ keyboard
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && S.picking) { stopPick(); return; }
    if (ev.key === 'Escape' && !$('#tipsPanel').hidden) { setTips(false); $('#tipsBtn').focus(); return; }
    const tag = (ev.target.tagName || '').toLowerCase();
    const typing = tag === 'textarea' || tag === 'select' || (tag === 'input' && !['checkbox', 'radio', 'range'].includes(ev.target.type));
    const mod = ev.ctrlKey || ev.metaKey;
    if (!$('#previewView').hidden && !typing && !mod && !$('#help').open && (ev.key === 'p' || ev.key === 'P')) {
      togglePreviewPlay();
      return;
    }
    if (!S.ed || $('#editView').hidden || $('#help').open) return;
    if (mod && ev.key.toLowerCase() === 'z' && !typing) { ev.preventDefault(); if (ev.shiftKey) redo(); else undo(); return; }
    if (mod && ev.key.toLowerCase() === 'y' && !typing) { ev.preventDefault(); redo(); return; }
    if (mod || ev.altKey || typing) return;
    if (ev.key === ' ') {                       // hold Space to pan, like most image editors
      if (tag === 'button' || tag === 'input') return;
      ev.preventDefault();
      if (!ev.repeat) setPanKey(true);
      return;
    }
    switch (ev.key) {
      case 'e': case 'E': setTool('erase'); break;
      case 'r': case 'R': setTool('restore'); break;
      case 'w': case 'W': setTool('magic'); break;
      case 'k': case 'K': setTool('keep'); break;
      case 's': case 'S': setTool('select'); break;
      case 'Delete': case 'Backspace': if (S.ed.tool === 'select' && S.ed.sel) applySel('erase'); else return; break;
      case 'Escape': if (S.ed.sel) setSel(null); else return; break;
      case '[': setBrush(+brush.value - (+brush.value > 10 ? 2 : 1)); break;
      case ']': setBrush(+brush.value + (+brush.value >= 10 ? 2 : 1)); break;
      case 'ArrowLeft': if (tag === 'input') return; ev.preventDefault(); select(S.ed.cur - 1); break;
      case 'ArrowRight': if (tag === 'input') return; ev.preventDefault(); select(S.ed.cur + 1); break;
      case 'p': case 'P': if (S.ed.playing) pause(); else play(); break;
      case 'o': case 'O': setOnion(!S.ed.onion); break;
      case '+': case '=': zoomCentre(S.ed.zoom * 1.25); break;
      case '-': case '_': zoomCentre(S.ed.zoom / 1.25); break;
      case '0': fitZoom(); break;
      case '1': zoomCentre(1); break;
      default: return;
    }
  });
})();
