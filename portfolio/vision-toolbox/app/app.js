// The page: gallery, tool screen, sources (photo, video, camera), results and downloads.
(() => {
'use strict';
const $ = (s, r = document) => r.querySelector(s), main = $('#main');
const LOCAL = window.EMBED || null;                 // set in the double-click version
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null)); return e; };
let toastTimer; const toast = t => { const b = $('#toast'); b.textContent = t; b.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => b.classList.remove('on'), 5000); };
const pct = v => Math.round(v * 100) + ' %';
const clock = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${(s % 60).toFixed(1).padStart(4, '0')}`;
const COLORS = ['#2F9E62', '#E07B24', '#3E7BD6', '#C23B74', '#8A5BD1', '#B59410', '#1E9AA0', '#D1483A'];

// ---------- small store in the browser (own models, taught parts) ----------
const db = new Promise((ok, no) => { const r = indexedDB.open('vision-toolbox', 1); r.onupgradeneeded = () => { r.result.createObjectStore('models', { keyPath: 'id' }); r.result.createObjectStore('parts', { keyPath: 'name' }); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
db.catch(() => {});
const store = async (name, mode, f) => { const d = await db; return new Promise((ok, no) => { const t = d.transaction(name, mode), q = f(t.objectStore(name)); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); }); };
const all = name => store(name, 'readonly', s => s.getAll()).catch(() => []);

// ---------- worker ----------
let worker, calls = 0, onStep = null; const waiting = new Map();
const send = (cmd, data = {}, move = []) => new Promise((ok, no) => { const call = ++calls; waiting.set(call, { ok, no }); worker.postMessage({ cmd, call, ...data }, move); });
const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const script = src => new Promise((ok, no) => document.head.append(el('script', { src, onload: ok, onerror: () => no(new Error('Could not open ' + src)) })));
let ready;
function engine() {
  return ready ||= (async () => {
    let url = 'engine.js', init;
    if (LOCAL) {
      await script('data/runtime.js');
      const js = b => URL.createObjectURL(new Blob([b], { type: 'text/javascript' }));
      url = js(b64(EMBED.engine)); init = { ortSource: b64(EMBED.ort), wasm: b64(EMBED.wasm), threads: 1, dict: new TextDecoder().decode(b64(EMBED.dict)) };
    } else {
      const u = p => new URL(p, location.href).href;
      init = { ortUrl: u('ort/ort.wasm.bundle.min.mjs'), wasmUrl: u('ort/ort-wasm-simd-threaded.wasm'), threads: self.crossOriginIsolated ? Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)) : 1, dict: await (await fetch('models/ocr_dict.txt')).text() };
    }
    worker = new Worker(url);
    worker.onmessage = ({ data }) => { if (data.progress) return onStep?.(data.progress); const w = waiting.get(data.id); waiting.delete(data.id); data.error ? w.no(new Error(data.error)) : w.ok(data.ok); };
    worker.onerror = e => { for (const w of waiting.values()) w.no(new Error(e.message || 'The model engine stopped.')); waiting.clear(); };
    await send('init', init);
  })().catch(e => { ready = null; throw e; });
}
async function modelBytes(id, note) {
  if (id.startsWith('own-')) return (await store('models', 'readonly', s => s.get(id))).bytes;
  if (LOCAL) { await script(`data/${id}.js`); const b = b64(EMBED[id]).buffer; delete EMBED[id]; return b; }
  const r = await fetch(`models/${id}.onnx`); if (!r.ok) throw new Error(`The model could not be loaded (${r.status}).`);
  const total = +r.headers.get('content-length') || 0, rd = r.body.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; note(total ? Math.min(1, n / total) : null); }
  return new Blob(parts).arrayBuffer();
}
async function loadModel(m, note = () => {}, gpu = '') {
  await engine();
  for (const id of [gpu ? m.gpu : m.id, ...(m.extra || [])]) if (!await send('has', { id })) { const bytes = await modelBytes(id, note); note(null); await send('load', { id, bytes, gpu: id === m.gpu && gpu }, [bytes]); }
}

// ---------- gallery ----------
let leave = () => {};
async function gallery() {
  leave(); leave = () => {}; $('#back').hidden = true; document.title = 'Vision Toolbox';
  const own = await all('models');
  const card = (t, sub) => { const c = el('button', { className: 'card', type: 'button', onclick: () => open(t) }, el('span', { className: 'ic', textContent: t.icon }), el('b', { textContent: t.title }), el('p', { textContent: t.tagline }), el('small', { textContent: sub })); c.dataset.tool = t.id; return c; };
  const g = el('div', { className: 'grid' },
    ...CATALOG.map(t => card(t, `${t.models.map(m => m.full).join(', ')} · ${[...new Set(t.models.map(m => m.licence))].join(', ')} · ${t.models.map(m => m.mb < 1 ? 'under 1' : Math.round(m.mb)).join(', ')} MB`)),
    ...own.map(o => card(o.tool, `Your own model · ${(o.bytes.byteLength / 1e6).toFixed(1)} MB`)),
    el('button', { className: 'card add', type: 'button', onclick: addModel, id: 'add' }, el('span', { className: 'ic', textContent: '+' }), el('b', { textContent: 'Add your own model' }), el('p', { textContent: 'Upload an ONNX detection or classification model. The app looks at it and suggests the settings.' })));
  main.replaceChildren(el('h1', { textContent: 'What should the camera look for?' }), el('p', { className: 'lead', textContent: 'Pick a tool, then give it a photo, a video or the live camera. The model runs on your own phone or laptop, so your pictures never leave it.' }), g);
}

// ---------- tool screen ----------
function open(tool) {
  leave(); $('#back').hidden = false; document.title = tool.title + ' – Vision Toolbox'; scrollTo(0, 0);
  const st = { model: tool.models.find(m => m.photo) || tool.models[0], chosen: false, live: null, most: 0, multi: false, checked: [], ex: [], rubber: null, alike: true, gpu: '', split: false, fine: 17, threshold: tool.threshold ?? 0.5, off: new Set(), blur: true, wait: 5, sens: 1, src: null, res: null, log: [], plates: [], part: null, run: 0, facing: 'environment', name: 'result' };
  const counting = tool.task === 'count', canvas = el('canvas', { hidden: true, className: counting || tool.task === 'measure' ? 'touch' : '' }), ctx = canvas.getContext('2d');
  const empty = el('p', { className: 'empty', textContent: tool.task === 'surface' ? 'First teach the app with photos of good parts, then check a photo.' : tool.ask ? tool.ask : 'Choose a photo, a video or the camera to start. You can also drop a file here.' });
  const stage = el('div', { className: 'stage' }, empty, canvas), status = el('p', { className: 'status', role: 'status' }), bar = el('progress', { hidden: true, max: 1 });
  const results = el('div', { className: 'results' }), panel = el('div', { className: 'panel' });
  const say = t => { status.textContent = t; };
  const btn = (t, f, c = '') => el('button', { type: 'button', className: 'btn ' + c, textContent: t, onclick: f });
  const pick = (accept, f, multiple) => { const i = el('input', { type: 'file', accept, multiple }); i.onchange = () => i.files.length && f([...i.files]); i.click(); };
  const stopBtn = btn('Stop', () => stop('Stopped.')), flipBtn = btn('Switch camera', () => { st.facing = st.facing === 'environment' ? 'user' : 'environment'; camera(); });
  stopBtn.hidden = flipBtn.hidden = true;
  const camBtn = btn('Camera', () => camera());
  const snap = () => { const i = el('input', { type: 'file', accept: 'image/*' }); i.setAttribute('capture', 'environment'); i.onchange = () => i.files.length && photo(i.files[0]); i.click(); };
  const ext = window.EXTRA?.[tool.task]?.({ st, el, btn, say, toast, send, canvas, draw: () => draw(), render: () => renderTable(), rows: (...a) => rows(...a), save: (...a) => save(...a), load: () => (st.loading ||= load().catch(e => { st.loading = null; throw e; })), busy: on => { bar.hidden = !on; bar.removeAttribute('value'); } });
  const several = async list => { for (const f of list) { const p = photo(f), run = st.run; await p; if (st.run !== run) return; } };
  const sources = ext ? el('div', { className: 'row bar' }, btn(ext.multiple ? 'Photos' : 'Photo', () => pick('image/*', several, !!ext.multiple), 'main'), matchMedia('(pointer: coarse)').matches ? btn('Take a photo', snap) : null, ...ext.buttons) : counting ? el('div', { className: 'row bar' }, btn('Photo', () => pick('image/*', f => photo(f[0])), 'main'), matchMedia('(pointer: coarse)').matches ? btn('Take a photo', snap) : null, btn('Clear the marks', () => { if (!st.src) return; st.run++; bar.hidden = true; st.ex = []; st.res = null; results.replaceChildren(); draw(); say(ASK); }))
    : el('div', { className: 'row bar' }, btn('Photo', () => pick('image/*', f => photo(f[0])), 'main'), btn('Video', () => pick('video/*', f => video(f[0]))), camBtn, flipBtn, stopBtn);
  let stream = null;

  function stop(text) { st.run++; if (st.live) { cancelAnimationFrame(st.live.raf); st.live = null; draw(); } stream?.getTracks().forEach(t => t.stop()); stream = null; stopBtn.hidden = flipBtn.hidden = true; bar.hidden = true; if (text) say(text); }
  leave = () => stop();
  const load = async () => {
    say('Loading the model…'); bar.hidden = false; bar.removeAttribute('value');
    try { await loadModel(st.model, v => v == null ? bar.removeAttribute('value') : (bar.value = v), st.gpu); } finally { bar.hidden = true; }
  };
  // Until the user picks a model: the fastest one for the camera, a better one for photos and videos.
  let picker = null;
  const setModel = m => {
    st.model = m; if (picker) picker.value = m.id;
    if (!st.touched && tool.threshold != null) { st.threshold = m.threshold ?? tool.threshold; const i = panel.querySelector('.sure input'); if (i) { i.value = st.threshold; panel.querySelector('.sure output').textContent = pct(st.threshold); } }
  };
  const auto = live => { if (!st.chosen && tool.models.length > 1) setModel(tool.models.find(m => live ? m.live : m.photo) || tool.models[0]); };
  const canRun = () => { if (tool.task === 'surface' && !st.part) { toast('Teach the good parts first, or use the example.'); return false; } return true; };

  async function analyse(source, w, h, quick, max = 1600) {
    const k = Math.min(1, max / Math.max(w, h)), W = Math.round(w * k), H = Math.round(h * k);
    const frame = new OffscreenCanvas(W, H); frame.getContext('2d').drawImage(source, 0, 0, W, H);
    const image = await createImageBitmap(frame), m = st.model;
    const res = await send('run', { task: tool.task, id: m.id, input: m.input, output: m.output, threshold: st.threshold, image, quick }, [image]);
    return { res, frame };
  }
  function show(frame, res) { st.src = frame; st.res = res; draw(); }
  const visible = i => i.score >= st.threshold && !st.off.has(i.cls) && !i.gone && !(st.alike && i.other), shown = () => (st.res?.items || []).filter(visible);
  const label = i => st.model.labels?.[i.cls] ?? 'class ' + i.cls;

  // Live view: the camera picture runs at full speed, and the boxes glide to the latest result.
  function follow(res, frame) {
    const L = st.live, old = L.items, fresh = [];
    for (const n of res.items || []) {
      let best = null, bo = 0.15; for (const o of old) if (!o.used && o.to.cls === n.cls) { const v = overlap(o.to.box, n.box); if (v > bo) { bo = v; best = o; } }
      if (best) { best.used = true; fresh.push({ to: n, box: best.box, kp: best.kp, missed: 0 }); } else fresh.push({ to: n, box: [...n.box], kp: n.kp?.map(p => [...p]), missed: 0 });
    }
    for (const o of old) if (!o.used && o.missed < 1) fresh.push({ ...o, missed: o.missed + 1 });   // one missed picture does not make a box flicker
    L.items = fresh; L.res = res; L.w = frame.width; L.h = frame.height;
  }
  const overlap = (a, b) => { const x = Math.max(0, Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0])), y = Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1])); return x * y / (a[2] * a[3] + b[2] * b[3] - x * y || 1); };
  function paint(now) {
    const L = st.live; if (!L) return; L.raf = requestAnimationFrame(paint);
    const v = L.video; if (!v.videoWidth || synced()) return;
    const k = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight)), w = Math.round(v.videoWidth * k), h = Math.round(v.videoHeight * k), pull = 1 - Math.exp(-(now - (L.at || now)) / 70); L.at = now;
    if (L.frame?.width !== w || L.frame?.height !== h) L.frame = new OffscreenCanvas(w, h);
    L.frame.getContext('2d').drawImage(v, 0, 0, w, h);
    const s = L.w ? w / L.w : 1, scale = b => b.map(x => x * s);
    for (const o of L.items) { o.box = o.box.map((x, i) => x + (o.to.box[i] - x) * pull); if (o.kp) o.kp = o.kp.map((p, i) => [p[0] + (o.to.kp[i][0] - p[0]) * pull, p[1] + (o.to.kp[i][1] - p[1]) * pull, o.to.kp[i][2]]); }
    draw(L.frame, L.res && { ...L.res, items: L.items.map(o => ({ ...o.to, box: scale(o.box), kp: o.kp?.map(p => [p[0] * s, p[1] * s, p[2]]) })) });
  }
  // Blurred faces are only shown together with the picture they were found in, so a moving face never slips out of the blur.
  const synced = () => tool.task === 'faces' && st.blur;

  function draw(f = st.src, r = st.res) {
    if (!f) return;
    empty.hidden = true; canvas.hidden = false; if (canvas.width !== f.width || canvas.height !== f.height) { canvas.width = f.width; canvas.height = f.height; } ctx.drawImage(f, 0, 0);
    const u = Math.max(f.width, f.height) / 640; ctx.lineWidth = 2.5 * u; ctx.font = `600 ${14 * u}px system-ui, sans-serif`; ctx.textBaseline = 'top';
    if (ext) return ext.draw(ctx, f, u);
    if (counting) return drawCount(r, f, u);
    if (!r) return;
    if (r.map) {
      const lim = limit(), m = new OffscreenCanvas(32, 32), x = m.getContext('2d'), d = x.createImageData(32, 32);
      r.map.forEach((v, i) => { d.data[i * 4] = 230; d.data[i * 4 + 1] = 30; d.data[i * 4 + 2] = 20; d.data[i * 4 + 3] = Math.max(0, Math.min(190, (v - lim * 0.85) / (lim * 0.6) * 190)); });
      x.putImageData(d, 0, 0); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(m, 0, 0, f.width, f.height); return;
    }
    if (tool.task === 'classify') return;
    const list = r.items.filter(visible);
    for (const i of list) {
      const [x, y, w, h] = i.box;
      if (tool.task === 'faces' && st.blur) { blurBox(f, x, y, w, h); continue; }
      const c = tool.task === 'fall' ? (i.lying ? '#D1483A' : '#2F9E62') : COLORS[i.cls % COLORS.length]; ctx.strokeStyle = ctx.fillStyle = c;
      if (i.kp) { for (const [a, b] of BONES) if (i.kp[a][2] > 0.2 && i.kp[b][2] > 0.2) { ctx.beginPath(); ctx.moveTo(i.kp[a][0], i.kp[a][1]); ctx.lineTo(i.kp[b][0], i.kp[b][1]); ctx.stroke(); } }
      ctx.strokeRect(x, y, w, h);
      const t = tool.task === 'plates' ? (i.text || 'not readable') : tool.task === 'fall' ? (i.lying ? 'lying down' : 'upright or sitting') : `${label(i)} ${pct(i.score)}`;
      const tw = ctx.measureText(t).width + 8 * u, ty = y > 20 * u ? y - 20 * u : y; ctx.fillRect(Math.min(x, f.width - tw), ty, tw, 20 * u); ctx.fillStyle = '#fff'; ctx.fillText(t, Math.min(x, f.width - tw) + 4 * u, ty + 2.5 * u);
    }
    if (list.length) badge(list.length, f, u);
  }
  function badge(n, f, u) { const t = `Total: ${n}`; ctx.font = `600 ${18 * u}px system-ui, sans-serif`; const tw = ctx.measureText(t).width + 16 * u; ctx.fillStyle = 'rgba(26,22,18,.85)'; ctx.fillRect(8 * u, f.height - 36 * u, tw, 28 * u); ctx.fillStyle = '#fff'; ctx.fillText(t, 16 * u, f.height - 31 * u); }

  // The picture to download: the color groups go in a strip below, so they hide nothing.
  function finished() {
    const split = counting && st.res && colors(byRow(shown())); if (!split) return canvas;
    const W = canvas.width, u = Math.max(W, canvas.height) / 640, out = document.createElement('canvas'), x = out.getContext('2d'), font = `600 ${15 * u}px system-ui, sans-serif`; x.font = font;
    let cx = 14 * u, line = 0; const put = split.groups.map(q => { const t = `${q.name}: ${q.n}`, w = x.measureText(t).width + 40 * u; if (cx + w > W && cx > 14 * u) { cx = 14 * u; line++; } const at = { t, q, cx, line }; cx += w; return at; });
    out.width = W; out.height = canvas.height + (line * 26 + 40) * u; x.fillStyle = '#1A1612'; x.fillRect(0, 0, W, out.height); x.drawImage(canvas, 0, 0); x.font = font; x.textBaseline = 'middle';
    for (const { t, q, cx, line } of put) { const y = canvas.height + (line * 26 + 20) * u; x.beginPath(); x.arc(cx + 7 * u, y, 7 * u, 0, 7); x.fillStyle = q.css; x.fill(); x.strokeStyle = '#fff'; x.lineWidth = u; x.stroke(); x.fillStyle = '#fff'; x.fillText(t, cx + 20 * u, y); }
    return out;
  }

  // ----- counting: a dragged box is an example, a tap adds or removes a mark -----
  const ASK = 'Draw a box around one of the objects you want to count.';
  const byRow = items => { const h = items.map(i => i.box[3]).sort((a, b) => a - b)[items.length >> 1] || 1, row = i => Math.round((i.box[1] + i.box[3] / 2) / h); return items.sort((a, b) => row(a) - row(b) || a.box[0] - b.box[0]); };
  // The color groups of the marked objects, kept until a mark or a setting changes.
  let colorKey = '', colorNow = null, pixels = null;
  function colors(list) {
    if (!st.split || !list.length) return null;
    const key = st.fine + '|' + list.map(i => i.box.map(Math.round).join()).join('|'); if (pixels?.src === st.src && key === colorKey) return colorNow;
    if (pixels?.src !== st.src) pixels = { src: st.src, d: st.src.getContext('2d').getImageData(0, 0, st.src.width, st.src.height).data };
    colorKey = key; return colorNow = colorGroups(pixels.d, st.src.width, st.src.height, list.map(i => i.box), st.fine);
  }
  function drawCount(r, f, u) {
    const list = byRow((r?.items || []).filter(visible)), split = colors(list);
    const sides = list.map(i => Math.min(i.box[2], i.box[3])).sort((a, b) => a - b), num = sides[sides.length >> 1] > 22 * u;
    list.forEach((i, n) => {
      const [x, y, w, h] = i.box, cx = x + w / 2, cy = y + h / 2, side = Math.min(w, h), q = num ? 9 * u : Math.max(2.5 * u, Math.min(5 * u, side * 0.28));
      const own = split?.groups[split.of[n]], ink = own?.light ? '#1A1612' : '#fff';
      ctx.lineWidth = 1.5 * u; ctx.strokeStyle = ctx.fillStyle = own ? own.css : i.hand ? '#3E7BD6' : '#1F8A4E'; if (!i.hand) ctx.strokeRect(x, y, w, h);
      ctx.beginPath(); ctx.arc(cx, cy, q, 0, 7); ctx.fill(); ctx.strokeStyle = ink; ctx.stroke();
      if (num) { ctx.fillStyle = ink; ctx.font = `600 ${(n > 98 ? 8 : 10) * u}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(n + 1, cx, cy + 0.5 * u); ctx.textAlign = 'start'; ctx.textBaseline = 'top'; }
    });
    ctx.strokeStyle = '#F08A24'; ctx.lineWidth = 3 * u; for (const b of [...st.ex, st.rubber]) if (b) ctx.strokeRect(...b);
    if (list.length) badge(list.length, f, u);
  }
  async function count() {
    const run = ++st.run;
    try {
      await (st.loading ||= load().catch(e => { st.loading = null; throw e; })); if (run !== st.run) return;
      say(st.gpu ? 'Counting on the graphics chip… the first time takes longer.' : 'Counting… this can take some seconds.'); bar.hidden = false; bar.removeAttribute('value');
      const image = await createImageBitmap(st.src), res = await send('run', { task: 'count', id: st.model.id, threshold: 0.05, image, examples: st.ex, gpu: st.gpu }, [image]);
      if (run !== st.run) return; bar.hidden = true; st.res = res; draw(); renderTable();
      say(`Done in ${(res.ms / 1000).toFixed(1)} s${st.gpu ? ' on the graphics chip' : ''}. Tap a mark to remove it, or tap a missed object to add it.${st.ex.length < 3 ? ' If many are missed, draw a box around one more example.' : ''}`);
    } catch (e) {
      if (run !== st.run) return; bar.hidden = true;
      if (st.gpu) { console.warn(e); st.gpu = ''; st.loading = null; if (chip) chip.value = ''; toast('The graphics chip of this device cannot run this model. Using the processor.'); return count(); }
      say(e.message);
    }
  }
  let chip = null, splitBox = null;
  if (ext) {   // a tap picks something, a drag draws a line
    let from = null; const at = e => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) * canvas.width / r.width, (e.clientY - r.top) * canvas.height / r.height, canvas.width / r.width]; };
    canvas.onpointerdown = e => { if (st.src && e.isPrimary && !e.button) { from = at(e); if (ext.drag) canvas.setPointerCapture(e.pointerId); } };
    canvas.onpointermove = e => { if (from && ext.drag && e.isPrimary) { const [x, y, k] = at(e); if (Math.hypot(x - from[0], y - from[1]) > 8 * k) ext.drag(from[0], from[1], x, y, false); } };
    canvas.onpointercancel = () => { from = null; ext.cancel?.(); };
    canvas.onpointerup = e => { if (!from || !e.isPrimary) return; const [x, y, k] = at(e), [a, b] = from; from = null; if (Math.hypot(x - a, y - b) <= 8 * k) { ext.cancel?.(); ext.tap(x, y); } else ext.drag?.(a, b, x, y, true); };
  }
  if (counting) {
    let from = null;
    const at = e => { const r = canvas.getBoundingClientRect(); return [Math.max(0, Math.min(canvas.width, (e.clientX - r.left) * canvas.width / r.width)), Math.max(0, Math.min(canvas.height, (e.clientY - r.top) * canvas.height / r.height)), canvas.width / r.width]; };
    canvas.onpointerdown = e => { if (!st.src || !e.isPrimary || e.button) return; from = at(e); canvas.setPointerCapture(e.pointerId); };
    canvas.onpointermove = e => { if (!from || !e.isPrimary) return; const [x, y] = at(e); st.rubber = [Math.min(x, from[0]), Math.min(y, from[1]), Math.abs(x - from[0]), Math.abs(y - from[1])]; draw(); };
    canvas.onpointercancel = () => { from = st.rubber = null; draw(); };
    canvas.onpointerup = e => {
      if (!from || !e.isPrimary) return; const [x, y, k] = at(e), b = st.rubber || [x, y, 0, 0]; from = st.rubber = null;
      if (Math.max(b[2], b[3]) < 8 * k) tap(x, y);
      else if (Math.min(b[2], b[3]) < 4 * k) toast('This box is too thin. Draw it around one whole object.');
      else if (st.ex.length >= 3) toast('Three examples are enough. Press "Clear the marks" to choose others.');
      else { st.ex.push(b); draw(); count(); return; }
      draw();
    };
    const tap = (x, y) => {
      if (!st.res) return st.ex.length ? null : toast(ASK);
      const list = shown(), far = i => Math.hypot(i.box[0] + i.box[2] / 2 - x, i.box[1] + i.box[3] / 2 - y);
      const hit = list.filter(i => x >= i.box[0] && x <= i.box[0] + i.box[2] && y >= i.box[1] && y <= i.box[1] + i.box[3]).sort((a, b) => far(a) - far(b))[0];
      if (hit?.hand) st.res.items.splice(st.res.items.indexOf(hit), 1); else if (hit) hit.gone = true;
      else { const mid = j => { const v = [...list, ...st.ex.map(box => ({ box }))].map(i => i.box[j]).sort((a, b) => a - b); return v[v.length >> 1]; }, w = mid(2), h = mid(3); st.res.items.push({ cls: 0, score: 1, hand: true, box: [x - w / 2, y - h / 2, w, h] }); }
      renderTable();
    };
  }
  const BONES = [[5, 6], [5, 7], [7, 9], [6, 8], [8, 10], [5, 11], [6, 12], [11, 12], [11, 13], [13, 15], [12, 14], [14, 16]];
  function blurBox(f, x, y, w, h) {   // coarse blocks: cannot be turned back like a light blur
    x = Math.max(0, x - w * 0.15); y = Math.max(0, y - h * 0.15); w = Math.min(f.width - x, w * 1.3); h = Math.min(f.height - y, h * 1.3); if (w < 1 || h < 1) return;
    const n = 6, s = new OffscreenCanvas(n, n), sx = s.getContext('2d'); sx.imageSmoothingQuality = 'high'; sx.drawImage(f, x, y, w, h, 0, 0, n, n);
    ctx.save(); ctx.beginPath(); ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, 7); ctx.clip(); ctx.drawImage(s, 0, 0, n, n, x, y, w, h); ctx.restore();
  }
  const limit = () => (st.part?.limit || 0.3) * 1.1 * (2 - st.sens)   // 1.1: found by trying 55 circuit board photos;

  // ----- what a result adds to the lists -----
  let floorSince = null, floorLast = 0, event = null;
  function record(t, live) {
    const items = shown(); st.most = Math.max(st.most, items.length); st.multi = live;
    if (tool.task === 'surface') st.checked.push(st.res.score);
    if (tool.task === 'plates') {
      for (const i of items) {
        const key = (i.text || '').replace(/[^A-Z0-9ÄÖÜ]/g, ''); if (key.length < 3) continue;
        const same = st.plates.find(p => near(p.key, key));
        if (same) { same.seen++; same.last = t; if (i.conf > same.conf && !same.edited) Object.assign(same, { key, text: i.text, conf: i.conf }); }
        else st.plates.push({ key, text: i.text, conf: i.conf, seen: 1, first: t, last: t, live, at: new Date() });
      }
    } else if (tool.task === 'fall' && live) {
      if (items.some(i => i.lying)) {
        floorSince ??= t; floorLast = t;
        if (!event && t - floorSince >= st.wait) { event = { from: floorSince, to: t, at: new Date() }; st.log.push(event); toast('Someone has been lying down for ' + st.wait + ' seconds.'); }
        if (event) event.to = t;
      } else if (floorSince != null && t - floorLast > 1.5) { floorSince = null; event = null; }
    } else if (live) {
      if (tool.task === 'surface') st.log.push({ t, score: st.res.score, bad: st.res.score > limit() });
      else for (const i of tool.task === 'classify' ? st.res.items.slice(0, 1) : items) st.log.push({ t, cls: i.cls, score: i.score, box: i.box });
      if (st.log.length > 20000) st.log.splice(0, st.log.length - 20000);
    }
  }
  const near = (a, b) => { if (a === b) return true; if (a.length !== b.length || a.length < 5) return false; let d = 0; for (let i = 0; i < a.length; i++) d += a[i] !== b[i]; return d <= 1; };
  const reset = () => { st.most = 0; st.log = []; floorSince = null; event = null; };

  // ----- sources -----
  async function photo(file, name, examples = []) {
    if (!canRun()) return; if ((counting || ext) && !file.type.startsWith('image/')) return toast('This tool works on photos.'); stop(); auto(false); st.ex = examples.map(b => [...b]); st.rubber = null; reset(); const run = st.run; st.name = (name || file.name || 'photo').replace(/\.\w+$/, '');
    try {
      const im = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => { throw new Error('This picture could not be opened. Try a JPG or PNG.'); });
      const k = Math.min(1, (ext?.size || 1600) / Math.max(im.width, im.height)), f = new OffscreenCanvas(im.width * k, im.height * k); f.getContext('2d').drawImage(im, 0, 0, f.width, f.height); ext?.start(); show(f, null); if (ext) { renderTable(); return await ext.photo(f, run); } results.replaceChildren();
      if (counting) { if (st.ex.length) return count(); await (st.loading ||= load().catch(e => { st.loading = null; throw e; })); if (run === st.run) say(ASK); return; }
      await load(); if (run !== st.run) return; say('Looking…');
      const a = await analyse(im, im.width, im.height); if (run !== st.run) return;
      show(a.frame, a.res); record(0, false); table(); say(`Done in ${(a.res.ms / 1000).toFixed(2)} s.`);
    } catch (e) { say(e.message); }
  }
  async function video(file) {
    if (!canRun()) return; stop(); auto(false); reset(); const run = st.run; st.name = file.name.replace(/\.\w+$/, ''); st.mode = 'video';
    const v = el('video', { muted: true, playsInline: true, preload: 'auto', src: URL.createObjectURL(file) });
    const until = (ev, act) => new Promise((ok, no) => { const t = setTimeout(() => no(new Error('This video could not be read. Try an MP4 file.')), 15000); v.addEventListener(ev, () => { clearTimeout(t); ok(); }, { once: true }); v.addEventListener('error', () => { clearTimeout(t); no(new Error('This video could not be opened. Try an MP4 file.')); }, { once: true }); act?.(); });
    try {
      await until('loadeddata', () => v.load()); await load(); if (run !== st.run) return; stopBtn.hidden = false;
      const dur = v.duration, step = Math.max(0.2, Math.min(1, dur / 300)); bar.hidden = false;
      for (let t = 0; t < dur; t += step) {
        await until('seeked', () => { v.currentTime = Math.min(t + 0.001, dur); });
        const a = await analyse(v, v.videoWidth, v.videoHeight); if (run !== st.run) return;
        show(a.frame, a.res); record(t, true); table(); bar.value = t / dur; say(`${clock(t)} of ${clock(dur)}, one picture every ${step.toFixed(1)} s`);
      }
      stop('The whole video has been checked.'); table();
    } catch (e) { if (run === st.run) stop(e.message); } finally { URL.revokeObjectURL(v.src); }
  }
  async function camera() {
    if (!canRun()) return; stop(); const run = st.run; st.name = 'camera'; st.mode = 'camera';
    if (!navigator.mediaDevices) return say('The camera only works on a secure (https) page or in the double-click version on a laptop. Photos and videos work here.');
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: st.facing, width: { ideal: 1280 } }, audio: false });
      if (run !== st.run) return s.getTracks().forEach(t => t.stop()); stream = s;
      const v = el('video', { muted: true, playsInline: true, srcObject: s }); await v.play(); auto(true); st.src = st.res = null; st.most = 0; st.live = { video: v, items: [] }; st.live.raf = requestAnimationFrame(paint);
      flipBtn.hidden = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput').length < 2;
      stopBtn.hidden = false; await load(); reset(); const t0 = performance.now(); let avg = 0;
      while (run === st.run) {
        if (!v.videoWidth) { await new Promise(r => setTimeout(r, 50)); continue; }
        const b = performance.now(), a = await analyse(v, v.videoWidth, v.videoHeight, true, tool.task === 'plates' ? 1280 : 640); if (run !== st.run) return;
        st.src = a.frame; st.res = a.res; if (synced()) draw(); else follow(a.res, a.frame); record((performance.now() - t0) / 1000, true); table();
        const ms = performance.now() - b; avg = avg ? avg * 0.8 + ms * 0.2 : ms; say(`Live, checking ${(1000 / avg).toFixed(1)} pictures per second`);
        await new Promise(r => setTimeout(r, 0));
      }
    } catch (e) { if (run === st.run) stop(e.name === 'NotAllowedError' ? 'The camera was not allowed. Allow it in the browser settings and try again.' : e.name === 'NotFoundError' ? 'No camera was found.' : e.message); }
  }

  // ----- results -----
  const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
  function totals(items) {
    const line = (big, small) => el('p', { className: 'total' }, el('strong', { textContent: big }), small ? ' ' + small : null), most = st.multi && st.most > 0 ? `Most in one picture: ${st.most}` : '';
    if (tool.task === 'surface') { const bad = st.checked.filter(s => s > limit()).length, n = st.checked.length; return line(`Total: ${many(n, 'picture', 'pictures')} checked`, `${n - bad} good, ${bad} different`); }
    if (tool.task === 'plates') return line(`Total: ${many(st.plates.length, 'number plate', 'number plates')} in the list`);
    if (counting) return line(`Total: ${many(items.length, 'object', 'objects')}`);
    if (tool.task === 'faces') return line(`Total: ${many(items.length, 'face', 'faces')}`, most);
    if (tool.task === 'fall') { const n = items.filter(i => i.lying).length; return line(`Total: ${many(items.length, 'person', 'people')}, ${n} lying down`, st.multi ? many(st.log.length, 'event', 'events') + ' logged' : ''); }
    if (tool.task === 'detect') return line(`Total: ${many(items.length, 'object', 'objects')}`, most);
    return null;
  }
  let tableAt = 0, tableTimer;
  function table() { clearTimeout(tableTimer); const wait = 400 - (performance.now() - tableAt); if (wait > 0 && !stopBtn.hidden) tableTimer = setTimeout(renderTable, wait); else renderTable(); }
  const rows = (head, body) => el('table', {}, el('thead', {}, el('tr', {}, ...head.map(h => el('th', { textContent: h })))), el('tbody', {}, ...body.map(r => el('tr', {}, ...r.map(c => { const d = el('td'); d.append(c); return d; })))));
  function renderTable() {
    tableAt = performance.now(); if (results.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
    if (ext) return results.replaceChildren(...ext.render());
    if (!st.res) return; const items = shown(), out = [totals(items)].filter(Boolean);
    if (tool.task === 'surface') { const bad = st.res.score > limit(); out.push(el('span', { className: 'verdict ' + (bad ? 'bad' : 'ok'), textContent: bad ? 'Looks different' : 'Looks good' }), rows(['Difference', 'Limit'], [[st.res.score.toFixed(3), limit().toFixed(3)]])); }
    else if (tool.task === 'plates') {
      out.push(st.plates.length ? rows(['Number plate', 'Sure', 'Seen', ''], st.plates.map(p => { const i = el('input', { type: 'text', value: p.text, ariaLabel: 'Number plate text' }); i.oninput = () => { p.text = i.value; p.key = i.value.toUpperCase().replace(/[^A-Z0-9ÄÖÜ]/g, ''); p.edited = true; }; return [i, p.edited ? 'corrected' : pct(p.conf), String(p.seen), el('button', { type: 'button', className: 'link', textContent: 'Remove', onclick: () => { st.plates.splice(st.plates.indexOf(p), 1); renderTable(); } })]; })) : el('p', { textContent: items.length ? 'A plate was found, but the text could not be read.' : 'No number plate found.' }));
    } else if (counting) {
      const split = colors(byRow([...items])); if (split) { const t = rows(['Color', 'Count'], split.groups.map(q => { const s = el('span', { className: 'dot' }); s.style.background = q.css; return [el('span', {}, s, q.name[0].toUpperCase() + q.name.slice(1)), String(q.n)]; })); t.className = 'colors'; out.push(t); }
      const hand = items.filter(i => i.hand).length, gone = st.res.items.filter(i => i.gone && i.score >= st.threshold && !(st.alike && i.other)).length;
      out.push(rows(['Marks', 'Count'], [['Found by the app', String(items.length - hand + gone)], ['Added by you', String(hand)], ['Removed by you', String(gone)]]));
    } else if (tool.task === 'classify') out.push(rows(['Class', 'Sure'], st.res.items.map(i => [label(i), pct(i.score)])));
    else if (tool.task === 'fall') {
      out.push(items.length ? rows(['Person', 'Posture'], items.map((i, n) => [String(n + 1), i.lying ? 'Lying down' : 'Upright or sitting'])) : el('p', { textContent: 'No person found.' }));
      if (st.log.length) out.push(el('h3', { textContent: 'Events', style: 'margin:16px 0 8px' }), rows(['From', 'To'], st.log.map(e => [clock(e.from), clock(e.to)])));
    } else {
      const count = {}; for (const i of items) (count[label(i)] ||= []).push(i.score);
      out.push(items.length ? rows([tool.task === 'faces' ? 'Found' : 'Object', 'Count', 'Most sure'], Object.entries(count).sort((a, b) => b[1].length - a[1].length).map(([k, v]) => [k, String(v.length), pct(Math.max(...v))])) : el('p', { textContent: 'Nothing found at this setting.' }));
    }
    results.replaceChildren(...out);
  }
  const save = (blob, name) => { const a = el('a', { href: URL.createObjectURL(blob), download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  const quote = v => { let s = String(v ?? ''); if (/^[=+\-@\t]/.test(s) && isNaN(s)) s = "'" + s; return /[";\n,]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  function csv() {
    const own = ext?.csv(); if (ext && !own) return toast('There is no result yet.');
    let head, body; const live = st.log.length && tool.task !== 'plates', box = b => b.map(v => Math.round(v));
    if (own) ({ head, body } = own); else if (!st.res && !st.plates.length) return toast('There is no result yet.');
    else if (tool.task === 'plates') { head = ['number_plate', 'confidence', 'corrected_by_hand', 'times_seen', 'seconds_from_start', 'date_time']; body = st.plates.map(p => [p.text, p.conf.toFixed(2), p.edited ? 'yes' : 'no', p.seen, p.first.toFixed(1), p.at.toISOString()]); }
    else if (tool.task === 'surface') { head = ['seconds', 'difference', 'limit', 'result']; body = (live ? st.log : [{ t: 0, score: st.res.score, bad: st.res.score > limit() }]).map(r => [r.t.toFixed(1), r.score.toFixed(4), limit().toFixed(4), r.bad ? 'different' : 'good']); }
    else if (tool.task === 'fall') { if (live) { head = ['event', 'from_seconds', 'to_seconds', 'date_time']; body = st.log.map(e => ['lying down', e.from.toFixed(1), e.to.toFixed(1), e.at.toISOString()]); } else { head = ['person', 'posture', 'x', 'y', 'width', 'height']; body = shown().map((i, n) => [n + 1, i.lying ? 'lying' : 'upright or sitting', ...box(i.box)]); } }
    else if (counting) { const list = byRow(shown()), split = colors(list); head = ['number', 'x', 'y', 'width', 'height', 'marked_by', ...(split ? ['color'] : [])]; body = list.map((i, n) => [n + 1, ...box(i.box), i.hand ? 'hand' : 'app', ...(split ? [split.groups[split.of[n]].name] : [])]); }
    else if (tool.task === 'classify') { head = ['seconds', 'class', 'confidence']; body = (live ? st.log : st.res.items.map(i => ({ ...i, t: 0 }))).map(r => [r.t.toFixed(1), label(r), r.score.toFixed(3)]); }
    else { head = ['seconds', 'object', 'confidence', 'x', 'y', 'width', 'height']; body = (live ? st.log : shown().map(i => ({ ...i, t: 0 }))).map(r => [r.t.toFixed(1), label(r), r.score.toFixed(3), ...box(r.box)]); }
    save(new Blob(['\ufeff' + [head, ...body].map(r => r.map(quote).join(',')).join('\n')], { type: 'text/csv' }), `${st.name}-${tool.id}.csv`);
  }

  // ----- controls, built from the tool description -----
  const slider = (text, min, max, step, value, fmt, f) => { const o = el('output', { textContent: fmt(value) }), i = el('input', { type: 'range', min, max, step, value }); i.oninput = () => { o.textContent = fmt(+i.value); f(+i.value); draw(); if (st.res) renderTable(); }; return el('div', {}, el('label', {}, text, o, i)); };
  const again = () => { if (st.src && st.res && stopBtn.hidden && st.last) photo(st.last, st.name); };
  const controls = ext ? [...ext.controls] : [];
  if (tool.models.length > 1) { const s = picker = el('select', { ariaLabel: 'Model' }, ...tool.models.map(m => el('option', { value: m.id, textContent: `${m.name}: ${m.full}, ${Math.round(m.mb)} MB` }))); s.value = st.model.id; s.onchange = () => { const live = !!stream; st.chosen = true; setModel(tool.models.find(m => m.id === s.value)); st.off.clear(); live ? camera() : again(); }; controls.push(el('div', {}, el('label', {}, 'Model', s))); }
  if (tool.threshold != null) { const lo = tool.thresholdMax ? 0.05 : Math.min(0.2, tool.threshold); const sure = slider(counting ? 'How similar must it be?' : 'How sure must it be?', lo, tool.thresholdMax || 0.95, 0.01, st.threshold, v => counting ? (v < 0.1 ? 'counts more' : v > 0.2 ? 'only very similar' : 'balanced') : tool.thresholdMax ? (v < 0.08 ? 'finds more' : v > 0.12 ? 'fewer mistakes' : 'balanced') : pct(v), v => { st.touched = true; const lower = !counting && v < st.asked; st.threshold = v; if (lower) { clearTimeout(st.t); st.t = setTimeout(again, 500); } }); sure.className = 'sure'; controls.push(sure); }
  if (tool.task === 'detect') { const i = el('input', { type: 'text', placeholder: 'All, or for example: person, car' }); i.oninput = () => { const want = i.value.toLowerCase().split(',').map(s => s.trim()).filter(Boolean); st.off = new Set(); if (want.length) (st.model.labels || []).forEach((l, k) => { if (l && !want.some(w => l.toLowerCase().includes(w))) st.off.add(k); }); draw(); renderTable(); }; controls.push(el('div', {}, el('label', {}, 'Show only', i))); }
  if (tool.task === 'faces') { const c = el('input', { type: 'checkbox', checked: true }); c.onchange = () => { st.blur = c.checked; draw(); }; controls.push(el('label', { className: 'check' }, c, 'Blur the faces')); }
  if (counting && tool.models[0].gpu && !LOCAL && navigator.gpu) {   // offered only where the browser can use the graphics chip
    chip = el('select', { ariaLabel: 'Runs on' }, el('option', { value: '', textContent: 'Processor' }), el('option', { value: new URL('ort/', location.href).href, textContent: 'Graphics chip (trial, 106 MB)' }));
    chip.onchange = () => { st.gpu = chip.value; st.loading = null; if (st.ex.length) count(); };
    const box = el('div', { hidden: true }, el('label', {}, 'Runs on', chip)); controls.push(box); navigator.gpu.requestAdapter().then(a => { box.hidden = !a; }).catch(() => {});
  }
  if (counting) { const c = el('input', { type: 'checkbox', checked: true }); c.onchange = () => { st.alike = c.checked; draw(); if (st.res) renderTable(); }; controls.push(el('label', { className: 'check' }, c, 'Leave out things that look different'));
    const s = splitBox = el('input', { type: 'checkbox' }), fine = slider('Color groups', 10, 36, 1, 46 - st.fine, v => v < 22 ? 'fewer' : v > 30 ? 'more' : 'balanced', v => { st.fine = 46 - v; }); fine.hidden = true; fine.className = 'fine';
    s.onchange = () => { st.split = s.checked; fine.hidden = !s.checked; draw(); if (st.res) renderTable(); }; controls.push(el('label', { className: 'check' }, s, 'Split the count by color'), fine);
  }
  if (tool.task === 'fall') controls.push(slider('Log after lying down for', 1, 30, 1, st.wait, v => v + ' s', v => { st.wait = v; }));
  if (tool.task === 'surface') {
    const list = el('select', { ariaLabel: 'Learned part' }), del = btn('Forget this part', async () => { if (!st.part) return; await store('parts', 'readwrite', s => s.delete(st.part.name)); st.part = null; fill(); });
    const use = async p => { st.part = p; st.checked = []; if (p) { await engine(); const data = p.bank.slice(); await send('setBank', { data }, [data.buffer]); } };
    const fill = async name => { const ps = await all('parts'); list.replaceChildren(el('option', { value: '', textContent: ps.length ? 'Choose a part' : 'Nothing learned yet' }), ...ps.map(p => el('option', { value: p.name, textContent: `${p.name} (${p.count} photos)` }))); if (name) list.value = name; del.hidden = !list.value; list.onchange = async () => { await use(ps.find(p => p.name === list.value)); del.hidden = !list.value; }; };
    const teach = async (files, name) => {
      if (files.length < 5) return toast('Choose at least 5 photos of good parts. 20 is better.'); if (files.length > 40) { files = files.slice(0, 40); toast('Using the first 40 photos.'); }
      stop(); const run = st.run;
      try {
        await load(); const images = []; for (const f of files) images.push(await createImageBitmap(f, { resizeWidth: 448, resizeHeight: 448, resizeQuality: 'high', imageOrientation: 'from-image' }));
        bar.hidden = false; onStep = n => { bar.value = n / files.length; say(`Learning from good photo ${n} of ${files.length}…`); };
        const r = await send('teach', { images }, images); onStep = null; bar.hidden = true;
        const p = { name, count: files.length, bank: r.bank, limit: r.limit }; st.part = p; st.checked = [];
        await store('parts', 'readwrite', s => s.put(p)).catch(() => toast('Learned, but it could not be saved for next time.')); await fill(name); if (run === st.run) say(`Learned "${name}" from ${files.length} photos. Now check a photo.`);
      } catch (e) { bar.hidden = true; say(e.message); }
    };
    const nameBox = el('input', { type: 'text', placeholder: 'Name of the part', ariaLabel: 'Name of the part', maxLength: 60 });
    controls.push(el('div', {}, el('h3', { textContent: '1. Teach good parts' }), nameBox, btn('Choose photos of good parts', () => pick('image/*', f => teach(f, nameBox.value.trim() || 'Part ' + new Date().toLocaleString()), true), 'main'), btn('Teach with the example', async () => teach(await Promise.all(Array.from({ length: 12 }, (_, i) => sample(`teach-${i + 1}.jpg`))), 'Example circuit board')), list, del),
      el('div', {}, el('h3', { textContent: '2. Check photos, video or camera' })), slider('Sensitivity', 0.7, 1.2, 0.02, st.sens, v => v < 0.9 ? 'low' : v > 1.06 ? 'high' : 'normal', v => { st.sens = v; }));
    fill();
  }
  if (tool.samples?.length) controls.push(el('div', {}, el('h3', { textContent: 'Try an example' }), el('div', { className: 'thumbs' }, ...tool.samples.map(n => { const i = el('img', { alt: '' }); sampleUrl(n).then(u => { i.src = u; }); return el('button', { type: 'button', title: n, ariaLabel: 'Example ' + n.replace(/\.\w+$/, '').replace(/-/g, ' '), onclick: async () => { if (splitBox && tool.splitDemo?.includes(n) !== splitBox.checked) splitBox.click(); photo(await sample(n), n, tool.examples?.[n]); } }, i); }))));
  controls.push(el('div', {}, el('h3', { textContent: 'Download' }), el('div', { className: 'row' }, btn('Picture', () => st.src ? finished().toBlob(b => save(b, `${st.name}-${tool.id}.jpg`), 'image/jpeg', 0.92) : toast('There is no result yet.')), btn('List (CSV)', csv), ...(ext?.downloads || []))));
  if (tool.note) controls.push(el('p', { className: 'note', textContent: tool.note }));
  if (tool.own) controls.push(btn('Delete this model', async () => { if (delBtnArmed) { await store('models', 'readwrite', s => s.delete(tool.id)); gallery(); } else { delBtnArmed = true; toast('Press again to delete this model from this browser.'); setTimeout(() => { delBtnArmed = false; }, 5000); } }));
  let delBtnArmed = false;
  panel.append(...controls);

  // remember the last photo and the setting it was checked with, so a lower setting checks it again
  const photo0 = photo; photo = async (f, n, ex) => { st.last = f; st.asked = st.threshold; return photo0(f, n, ex); };
  stage.ondragover = e => { e.preventDefault(); stage.classList.add('drop'); }; stage.ondragleave = () => stage.classList.remove('drop');
  stage.ondrop = e => { e.preventDefault(); stage.classList.remove('drop'); const f = e.dataTransfer.files[0]; if (!f) return; f.type.startsWith('video/') && !counting && !ext ? video(f) : photo(f); };
  main.replaceChildren(el('div', { className: 'head' }, el('h2', { textContent: tool.title }), el('p', { textContent: tool.tagline })), el('div', { className: 'tool' }, el('div', {}, sources, ext?.above || '', stage, bar, status, results), panel));
}
const sampleUrl = async n => { if (!LOCAL) return 'samples/' + n; if (!EMBED.samples) await (EMBED.loading ||= script('data/samples.js')); return 'data:image/jpeg;base64,' + EMBED.samples[n]; };
const sample = async n => { const u = await sampleUrl(n); return LOCAL ? new Blob([b64(u.split(',')[1])], { type: 'image/jpeg' }) : (await fetch(u)).blob(); };

// ---------- add your own model ----------
const KINDS = { detr: 'Detection, DETR family (RT-DETR, RF-DETR, D-FINE)', yolo8: 'Detection, YOLO v8 to v11', yolo5: 'Detection, YOLO v5 or v7', boxes6: 'Detection, ready boxes (6 values per box)', yolox: 'Detection, YOLOX', classes: 'Classification of the whole picture' };
function namesInside(bytes) {   // many YOLO exports carry the class names inside the file
  const u = new Uint8Array(bytes), t = new TextDecoder('utf-8').decode(u.subarray(Math.max(0, u.length - 400000)));
  const m = t.match(/\{0: ['"][^{}]+\}/); if (!m) return null;
  const out = []; for (const x of m[0].matchAll(/(\d+): (?:'([^']*)'|"([^"]*)")/g)) out[+x[1]] = x[2] ?? x[3]; return out.length ? out : null;
}
function addModel() {
  leave(); leave = () => {}; $('#back').hidden = false; scrollTo(0, 0);
  const status = el('p', { className: 'status', role: 'status' }), body = el('div', { className: 'form' });
  const file = el('input', { type: 'file', accept: '.onnx', id: 'model-file' });
  file.onchange = async () => {
    const f = file.files[0]; if (!f) return; body.replaceChildren();
    if (!/\.onnx$/i.test(f.name)) { status.textContent = /\.(pt|pth)$/i.test(f.name) ? 'This is a PyTorch file. Export it to ONNX first, for example with "yolo export format=onnx".' : 'Please choose a file that ends in .onnx.'; return; }
    try {
      status.textContent = 'Opening the model…'; await engine(); const bytes = await f.arrayBuffer(), id = 'own-' + Date.now(), copy = bytes.slice(0);
      await send('load', { id, bytes: copy }, [copy]); status.textContent = 'Looking at what it expects…';
      const r = await send('inspect', { id }); if (r.problem) { status.textContent = r.problem; return; }
      status.textContent = 'The app understands this model. Check the settings below.'; form(f, id, bytes, r, namesInside(bytes));
    } catch (e) { status.textContent = 'This model cannot be used here. It may not be a detection or classification model, or it may need a different picture size.'; console.warn(e); }
  };
  function form(f, id, bytes, r, names) {
    const name = el('input', { type: 'text', value: f.name.replace(/\.onnx$/i, ''), maxLength: 60 }), kind = el('select', {}, ...Object.entries(KINDS).map(([k, v]) => el('option', { value: k, textContent: v, selected: k === r.output })));
    const guess = r.output === 'detr' || r.output === 'classes' ? 'imagenet' : r.input.scale === 1 ? 'raw' : 'unit';
    const norm = el('select', {}, ...[['unit', '0 to 1 (most YOLO models)'], ['imagenet', 'ImageNet mean and deviation (most classifiers, some DETR)'], ['raw', '0 to 255']].map(([k, v]) => el('option', { value: k, textContent: v, selected: k === guess })));
    const size = el('input', { type: 'number', value: r.input.w, min: 32, max: 1280, step: 32, disabled: !r.freeSize }), labels = el('textarea', { rows: 6, value: (names || []).join('\n') });
    const go = el('button', { type: 'button', className: 'btn main', textContent: 'Save and try it', onclick: async () => {
      const input = { ...r.input }; delete input.scale; input.bgr = kind.value === 'yolox'; if (r.freeSize) input.w = input.h = Math.max(32, Math.round(+size.value / 32) * 32 || 640);
      if (norm.value === 'imagenet') Object.assign(input, { mean: [0.485, 0.456, 0.406], std: [0.229, 0.224, 0.225] }); if (norm.value === 'raw') input.scale = 1;
      const task = kind.value === 'classes' ? 'classify' : 'detect', title = name.value.trim() || 'My model';
      const tool = { id, own: true, task, icon: '★', title, tagline: task === 'classify' ? 'Your own classification model.' : 'Your own detection model.', note: 'If the boxes look wrong, add the model again with a different type or colour range.', threshold: task === 'detect' ? 0.4 : undefined,
        models: [{ id, name: title, full: title, mb: bytes.byteLength / 1e6, licence: 'yours', labels: labels.value.split('\n').map(s => s.trim()), input, output: kind.value }] };
      if (!tool.models[0].labels.some(Boolean)) tool.models[0].labels = null;
      try { await store('models', 'readwrite', s => s.put({ id, tool, bytes })); } catch { toast('The browser has no room to keep this model. It works until you close the page.'); }
      open(tool);
    } });
    body.replaceChildren(el('p', { className: 'lead', style: 'margin:0', textContent: `Picture size ${r.input.w} × ${r.input.h}. Output: ${r.seen}.${r.classes ? ` ${r.classes} classes.` : ''}` }), el('label', {}, 'Name', name), el('label', {}, 'Type of model', kind), el('label', {}, 'Colour range', norm), el('label', {}, 'Picture size', size), el('label', {}, `Class names, one per line${names ? ' (found inside the model)' : ''}`, labels), el('div', {}, go));
  }
  main.replaceChildren(el('h2', { textContent: 'Add your own model' }), el('p', { className: 'lead', textContent: 'The model must be an ONNX file. It stays in this browser and is not uploaded anywhere.' }), el('div', { className: 'form' }, el('label', {}, 'Model file', file)), status, body);
}

$('#back').onclick = gallery;
if (LOCAL) $('#site').hidden = true;
addEventListener('pagehide', () => leave());
// The helper in sw.js keeps the app usable offline and lets the browser use several processor cores.
if (!LOCAL && 'serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => {
    if (!crossOriginIsolated && !sessionStorage.getItem('reloaded')) { sessionStorage.setItem('reloaded', '1'); if (!ready) location.reload(); }
  }).catch(() => {});
}
gallery();
})();
