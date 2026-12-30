// Runs the models. Lives in a Web Worker so the page stays responsive.
let ort, ortGpu, DICT = '';
const S = {};               // loaded models
let bank = null;            // what the surface check has learned: Float32Array [384, n]
const sigmoid = x => 1 / (1 + Math.exp(-x));

const area = b => b[2] * b[3];
function iou(a, b) {
  const x = Math.max(0, Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]));
  const y = Math.max(0, Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]));
  return x * y / (area(a) + area(b) - x * y || 1);
}
function nms(items, limit = 0.5, most = 200) {
  const keep = [];
  for (const a of items.sort((p, q) => q.score - p.score))
    if (!keep.some(b => b.cls === a.cls && iou(a.box, b.box) > limit)) keep.push(a);
  return keep.slice(0, most);
}

// Image -> tensor, as the model description asks for it.
function prepare(im, o, src) {
  const { w, h } = o, c = new OffscreenCanvas(w, h), x = c.getContext('2d', { willReadFrequently: true });
  const pad = o.pad || 0; x.fillStyle = `rgb(${pad},${pad},${pad})`; x.fillRect(0, 0, w, h);
  const [sx, sy, sw, sh] = src || [0, 0, im.width, im.height];
  let kx = w / sw, ky = h / sh;
  if (o.fit === 'corner') kx = ky = Math.min(kx, ky);
  x.drawImage(im, sx, sy, sw, sh, 0, 0, sw * kx, sh * ky);
  const d = x.getImageData(0, 0, w, h).data, n = w * h, scale = o.scale || 255;
  const m = o.mean || [0, 0, 0], s = o.std || [1, 1, 1], nhwc = o.layout === 'nhwc';
  const out = o.type === 'int32' ? new Int32Array(3 * n) : new Float32Array(3 * n);
  for (let i = 0; i < n; i++) for (let ch = 0; ch < 3; ch++)
    out[nhwc ? i * 3 + ch : ch * n + i] = (d[i * 4 + (o.bgr ? 2 - ch : ch)] / scale - m[ch]) / s[ch];
  return { t: new ort.Tensor(o.type || 'float32', out, nhwc ? [1, h, w, 3] : [1, 3, h, w]), kx, ky };
}
const feed = (id, t) => S[id].run({ [S[id].inputNames[0]]: t });

// Output of each known model family -> boxes in image pixels.
const DECODE = {
  detr(r, o, p, im, th) {
    const all = Object.values(r), box = all.find(t => t.dims.at(-1) === 4), log = all.find(t => t !== box);
    const [, q, nc] = log.dims, L = log.data, B = box.data, out = [];
    for (let i = 0; i < q; i++) {
      let c = 0; for (let j = 1; j < nc; j++) if (L[i * nc + j] > L[i * nc + c]) c = j;
      const score = sigmoid(L[i * nc + c]); if (score < th) continue;
      const [cx, cy, w, h] = B.subarray(i * 4, i * 4 + 4);
      out.push({ cls: c, score, box: [(cx - w / 2) * im.width, (cy - h / 2) * im.height, w * im.width, h * im.height] });
    }
    return nms(out);
  },
  yolox(r, o, p, im, th) {
    const t = Object.values(r)[0], n = t.dims[2], d = t.data, out = []; let i = 0;
    for (const s of [8, 16, 32]) for (let gy = 0; gy < o.h / s; gy++) for (let gx = 0; gx < o.w / s; gx++, i++) {
      const k = i * n; if (d[k + 4] < th) continue;
      let c = 0; for (let j = 1; j < n - 5; j++) if (d[k + 5 + j] > d[k + 5 + c]) c = j;
      const score = d[k + 4] * d[k + 5 + c]; if (score < th) continue;
      const w = Math.exp(d[k + 2]) * s, h = Math.exp(d[k + 3]) * s;
      out.push({ cls: c, score, box: [((d[k] + gx) * s - w / 2) / p.kx, ((d[k + 1] + gy) * s - h / 2) / p.ky, w / p.kx, h / p.ky] });
    }
    return nms(out);
  },
  // [1, 4 + classes, n]: YOLOv8, v9, v11 exports
  yolo8(r, o, p, im, th) {
    const t = Object.values(r)[0], [, a, n] = t.dims, d = t.data, out = [];
    for (let i = 0; i < n; i++) {
      let c = 0; for (let j = 1; j < a - 4; j++) if (d[(4 + j) * n + i] > d[(4 + c) * n + i]) c = j;
      const score = d[(4 + c) * n + i]; if (score < th) continue;
      const w = d[2 * n + i], h = d[3 * n + i];
      out.push({ cls: c, score, box: [(d[i] - w / 2) / p.kx, (d[n + i] - h / 2) / p.ky, w / p.kx, h / p.ky] });
    }
    return nms(out);
  },
  // [1, n, 5 + classes]: YOLOv5, v7 exports
  yolo5(r, o, p, im, th) {
    const t = Object.values(r)[0], [, n, a] = t.dims, d = t.data, out = [];
    for (let i = 0; i < n; i++) {
      const k = i * a; if (d[k + 4] < th) continue;
      let c = 0; for (let j = 1; j < a - 5; j++) if (d[k + 5 + j] > d[k + 5 + c]) c = j;
      const score = d[k + 4] * d[k + 5 + c]; if (score < th) continue;
      out.push({ cls: c, score, box: [(d[k] - d[k + 2] / 2) / p.kx, (d[k + 1] - d[k + 3] / 2) / p.ky, d[k + 2] / p.kx, d[k + 3] / p.ky] });
    }
    return nms(out);
  },
  // [1, n, 6]: x1, y1, x2, y2, score, class
  boxes6(r, o, p, im, th) {
    const t = Object.values(r)[0], d = t.data, out = [];
    for (let k = 0; k + 5 < d.length; k += 6) if (d[k + 4] >= th)
      out.push({ cls: Math.round(d[k + 5]), score: d[k + 4], box: [d[k] / p.kx, d[k + 1] / p.ky, (d[k + 2] - d[k]) / p.kx, (d[k + 3] - d[k + 1]) / p.ky] });
    return nms(out);
  },
  classes(r) {
    let v = [...Object.values(r)[0].data];
    const sum = v.reduce((a, b) => a + b, 0);
    if (v.some(x => x < 0) || Math.abs(sum - 1) > 0.02) { const m = Math.max(...v); v = v.map(x => Math.exp(x - m)); const s = v.reduce((a, b) => a + b, 0); v = v.map(x => x / s); }
    return v.map((score, cls) => ({ cls, score })).sort((a, b) => b.score - a.score).slice(0, 5);
  },
  yunet(r, o, p, im, th) {
    const out = [];
    for (const s of [8, 16, 32]) {
      const n = o.w / s, c = r['cls_' + s].data, ob = r['obj_' + s].data, b = r['bbox_' + s].data;
      for (let i = 0; i < c.length; i++) {
        const score = Math.sqrt(c[i] * ob[i]); if (score < th) continue;
        const w = Math.exp(b[i * 4 + 2]) * s, h = Math.exp(b[i * 4 + 3]) * s;
        out.push({ cls: 0, score, box: [((i % n + b[i * 4]) * s - w / 2) / p.kx, ((Math.floor(i / n) + b[i * 4 + 1]) * s - h / 2) / p.ky, w / p.kx, h / p.ky] });
      }
    }
    return nms(out, 0.3);
  },
  movenet(r, o, p, im, th) {
    const v = Object.values(r)[0].data, out = [];
    for (let i = 0; i < 6; i++) {
      const a = v.subarray(i * 56, i * 56 + 56); if (a[55] < th) continue;
      const kp = []; for (let j = 0; j < 17; j++) kp.push([a[j * 3 + 1] * o.w / p.kx, a[j * 3] * o.h / p.ky, a[j * 3 + 2]]);
      const seen = kp.filter(q => q[2] > 0.2); if (seen.length < 5) continue;
      const xs = seen.map(q => q[0]), ys = seen.map(q => q[1]);
      const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
      const mid = (a, b, k) => (kp[a][k] + kp[b][k]) / 2;
      const tilt = Math.atan2(Math.abs(mid(5, 6, 1) - mid(11, 12, 1)), Math.abs(mid(5, 6, 0) - mid(11, 12, 0)) + 1e-6) * 180 / Math.PI;
      out.push({ cls: 0, score: a[55], box, kp, lying: tilt < 35 && box[2] > box[3] });
    }
    return nms(out, 0.6);
  },
};

// ---- number plate text ----
async function readLine(c, plain) {
  const w = Math.max(48, Math.min(plain ? 2000 : 640, Math.round(48 * c.width / c.height)));
  const { t } = prepare(c, { w, h: 48, mean: [0.5, 0.5, 0.5], std: [0.5, 0.5, 0.5], bgr: true });
  const o = Object.values(await feed('ocr', t))[0], [, T, C] = o.dims;
  let text = '', last = 0, sum = 0, n = 0;
  for (let i = 0; i < T; i++) {
    let k = 0; for (let j = 1; j < C; j++) if (o.data[i * C + j] > o.data[i * C + k]) k = j;
    if (k && k !== last) { text += DICT[k - 1] ?? ' '; sum += o.data[i * C + k]; n++; }
    last = k;
  }
  if (plain) return { text: text.trim(), conf: n ? sum / n : 0 };
  return { text: text.toUpperCase().replace(/[^A-Z0-9ÄÖÜ.\- ]/g, '').trim(), conf: n ? sum / n : 0 };
}
function cropPlate(im, b, deg) {
  const a = Math.abs(deg) * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a), c2 = cos * cos - sin * sin;
  let w = (b[2] * cos - b[3] * sin) / c2, h = (b[3] * cos - b[2] * sin) / c2;
  if (!deg) { w = b[2]; h = b[3]; }
  if (h < w * 0.12 || w < 8) return null;
  w *= 1.06; h *= deg ? 1.15 : 1.06;
  const k = Math.max(1, 96 / h), c = new OffscreenCanvas(Math.ceil(w * k), Math.ceil(h * k)), x = c.getContext('2d');
  x.translate(c.width / 2, c.height / 2); x.rotate(-deg * Math.PI / 180); x.scale(k, k);
  x.drawImage(im, -(b[0] + b[2] / 2), -(b[1] + b[3] / 2));
  return c;
}
function part(c, y0, y1) {
  const o = new OffscreenCanvas(c.width, Math.round(c.height * (y1 - y0)));
  o.getContext('2d').drawImage(c, 0, -c.height * y0); return o;
}
async function readPlate(im, box, quick) {
  let best = { text: '', conf: 0 };
  const consider = r => { const len = r.text.replace(/[^A-Z0-9ÄÖÜ]/g, '').length, v = r.conf * Math.min(1, len / 5); if (v > best.conf) best = { text: r.text, conf: v }; };
  for (const deg of quick ? [0] : [0, -8, 8, -16, 16, -24, 24]) {
    const c = cropPlate(im, box, deg); if (!c) continue;
    if (c.width / c.height > 1.9) consider(await readLine(c));
    if (c.width / c.height < 2.3) {
      const a = await readLine(part(c, 0, 0.52)), b = await readLine(part(c, 0.44, 1));
      if (a.text && b.text) consider({ text: a.text + ' ' + b.text, conf: Math.min(a.conf, b.conf) });
    }
    if (best.conf > 0.93) break;
  }
  return best;
}

// ---- read text: find lines (DBNet from PP-OCRv5), then read each one ----
// Smallest rectangle around points, at any angle: { cx, cy, w, h, a } with w along the direction a.
function tightBox(pts) {
  pts = pts.slice().sort((p, q) => p[0] - q[0] || p[1] - q[1]); const turn = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  const half = list => { const h = []; for (const p of list) { while (h.length > 1 && turn(h.at(-2), h.at(-1), p) <= 0) h.pop(); h.push(p); } h.pop(); return h; };
  const hull = pts.length > 2 ? [...half(pts), ...half(pts.reverse())] : pts; let best = null;
  for (let i = 0; i < hull.length; i++) {
    const p = hull[i], q = hull[(i + 1) % hull.length], a = Math.atan2(q[1] - p[1], q[0] - p[0]), c = Math.cos(a), s = Math.sin(a); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const [x, y] of hull) { const u = x * c + y * s, v = y * c - x * s; x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); }
    const w = x1 - x0, h = y1 - y0; if (!best || w * h < best.w * best.h) { const u = (x0 + x1) / 2, v = (y0 + y1) / 2; best = { cx: u * c - v * s, cy: u * s + v * c, w, h, a }; }
  }
  return best;
}
// Connected areas of a W x H map where on(i) is true: lists of pixel numbers.
function areas(W, H, on) {
  const seen = new Uint8Array(W * H), out = [];
  for (let i = 0; i < W * H; i++) if (!seen[i] && on(i)) {
    const a = [i]; seen[i] = 1;
    for (let k = 0; k < a.length; k++) { const p = a[k], x = p % W; for (const [q, ok] of [[p - 1, x > 0], [p + 1, x < W - 1], [p - W, p >= W], [p + W, p < W * (H - 1)]]) if (ok && !seen[q] && on(q)) { seen[q] = 1; a.push(q); } }
    out.push(a);
  }
  return out;
}
const edge = (a, W) => { const lo = new Map(), hi = new Map(); for (const p of a) { const y = Math.floor(p / W), x = p % W; if (!(lo.get(y) <= x)) lo.set(y, x); if (!(hi.get(y) >= x)) hi.set(y, x); } return [...lo].flatMap(([y, x]) => [[x, y], [x, y + 1], [hi.get(y) + 1, y], [hi.get(y) + 1, y + 1]]); };
function cutLine(im, r) {
  const k = Math.max(1, 48 / r.h), c = new OffscreenCanvas(Math.max(1, Math.round(r.w * k)), Math.max(1, Math.round(r.h * k))), x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
  x.translate(c.width / 2, c.height / 2); x.scale(k, k); x.rotate(-r.a); x.drawImage(im, -r.cx, -r.cy); return c;
}
async function readText(im, side, floor) {
  const k = Math.min(side / Math.max(im.width, im.height), 3), w = Math.max(32, Math.round(im.width * k / 32) * 32), h = Math.max(32, Math.round(im.height * k / 32) * 32);
  const p = prepare(im, { w, h, bgr: true, mean: IN.mean, std: IN.std }), d = Object.values(await feed('textdet', p.t))[0].data, out = [];
  for (const a of areas(w, h, i => d[i] > 0.3)) {
    if (a.length < 12) continue; let s = 0; for (const i of a) s += d[i]; if (s / a.length < 0.55) continue;
    const r = tightBox(edge(a, w).map(([x, y]) => [x / p.kx, y / p.ky])), grow = r.w * r.h * 1.6 / (2 * (r.w + r.h)); r.w += 2 * grow; r.h += 2 * grow;
    if (r.h > r.w * 1.4) { [r.w, r.h] = [r.h, r.w]; r.a += Math.PI / 2; }        // the long side is the reading direction
    while (r.a > Math.PI / 2 + 0.01) r.a -= Math.PI; while (r.a < -Math.PI / 2 - 0.01) r.a += Math.PI;
    if (r.w < r.h * 1.4) { while (r.a > Math.PI / 4) { r.a -= Math.PI / 2; [r.w, r.h] = [r.h, r.w]; } while (r.a < -Math.PI / 4) { r.a += Math.PI / 2; [r.w, r.h] = [r.h, r.w]; } }
    if (r.h < 5) continue;
    let t = await readLine(cutLine(im, r), true);
    if (t.conf < 0.8) { const turned = await readLine(cutLine(im, { ...r, a: r.a + Math.PI }), true); if (turned.conf > t.conf + 0.1) { t = turned; r.a += Math.PI; } }   // upside down
    if (!t.text || t.conf < floor) continue;
    const c = Math.abs(Math.cos(r.a)), q = Math.abs(Math.sin(r.a)), bw = r.w * c + r.h * q, bh = r.w * q + r.h * c;
    out.push({ cls: 0, score: t.conf, text: t.text, conf: t.conf, turn: r, box: [r.cx - bw / 2, r.cy - bh / 2, bw, bh] });
  }
  return out;
}

// ---- cut out one object at a tapped point (SlimSAM) ----
let whole = null;          // the photo and what the model saw in it
async function see(im, src) {
  const p = prepare(im, { w: 1024, h: 1024, fit: 'corner', mean: IN.mean, std: IN.std }, src), r = await S.cutenc.run({ pixel_values: p.t });
  return { im, k: p.kx, x: src ? src[0] : 0, y: src ? src[1] : 0, w: src ? src[2] : im.width, h: src ? src[3] : im.height, r };
}
async function masksAt(v, x, y) {
  const r = await S.cutdec.run({ input_points: new ort.Tensor('float32', Float32Array.of((x - v.x) * v.k, (y - v.y) * v.k), [1, 1, 1, 2]), input_labels: new ort.Tensor('int64', BigInt64Array.of(1n), [1, 1, 1]), image_embeddings: v.r.image_embeddings, image_positional_embeddings: v.r.image_positional_embeddings });
  return [0, 1, 2].map(i => ({ score: r.iou_scores.data[i], d: r.pred_masks.data.subarray(i * 65536, (i + 1) * 65536), v })).map(m => shape(m, x, y)).filter(Boolean);
}
// Mask values (256 x 256) -> one connected area on a finer grid, with its place and size in photo pixels.
function shape({ score, d, v }, tx, ty) {
  const c = 4 / v.k, W = Math.min(256, Math.ceil(v.w / c)), H = Math.min(256, Math.ceil(v.h / c)); let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[y * 256 + x] > 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null; x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1); x1 = Math.min(W - 1, x1 + 1); y1 = Math.min(H - 1, y1 + 1);
  const n = Math.max(1, Math.min(8, Math.floor(900 / Math.max(x1 - x0, y1 - y0)))), w = (x1 - x0 + 1) * n, h = (y1 - y0 + 1) * n, on = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const u = Math.max(0, Math.min(W - 1, x0 + (i + 0.5) / n - 0.5)), q = Math.max(0, Math.min(H - 1, y0 + (j + 0.5) / n - 0.5)), a = Math.floor(u), b = Math.floor(q), a1 = Math.min(W - 1, a + 1), b1 = Math.min(H - 1, b + 1), f = u - a, g = q - b;
    on[j * w + i] = (d[b * 256 + a] * (1 - f) + d[b * 256 + a1] * f) * (1 - g) + (d[b1 * 256 + a] * (1 - f) + d[b1 * 256 + a1] * f) * g > 0;
  }
  const s = c / n, ox = v.x + x0 * c, oy = v.y + y0 * c, at = Math.floor((ty - oy) / s) * w + Math.floor((tx - ox) / s), parts = areas(w, h, i => on[i]); if (!parts.length) return null;
  const a = (on[at] && parts.find(p => p.includes(at))) || parts.reduce((p, q) => q.length > p.length ? q : p), map = new Uint8Array(w * h); for (const i of a) map[i] = 1;
  const rect = tightBox(edge(a, w).map(([x, y]) => [ox + x * s, oy + y * s])); if (rect.h > rect.w) { [rect.w, rect.h] = [rect.h, rect.w]; rect.a += Math.PI / 2; }
  let bx = w, by = h, bx1 = 0, by1 = 0; for (const i of a) { const x = i % w, y = Math.floor(i / w); bx = Math.min(bx, x); bx1 = Math.max(bx1, x + 1); by = Math.min(by, y); by1 = Math.max(by1, y + 1); }
  return { score, area: a.length * s * s, rect, box: [ox + bx * s, oy + by * s, (bx1 - bx) * s, (by1 - by) * s], mask: { x: ox, y: oy, s, w, h, map } };
}
const overlapBox = (a, b) => iou(a.box, b.box) * Math.min(a.area, b.area) / Math.max(a.area, b.area);
const isRound = m => m.rect.h / m.rect.w > 0.8 && Math.abs(m.area / (m.rect.w * m.rect.h) - Math.PI / 4) < 0.04 ? 1 : 0;
// `other` steps through the outlines the model offers: the part, the whole object, a detail.
// `round`: a coin is expected, so take the largest round outline and not the ring inside it.
async function cutOut(x, y, other = 0, round = false) {
  const all = (await masksAt(whole, x, y)).filter(m => m.area < whole.w * whole.h * 0.9).sort((a, b) => b.score - a.score), kinds = [];
  for (const m of all) if (!kinds.some(q => overlapBox(m, q) > 0.8)) kinds.push(m);
  if (round) kinds.sort((a, b) => isRound(b) * b.area - isRound(a) * a.area);
  if (!kinds.length) return null; let m = kinds[other % kinds.length]; const side = Math.max(m.box[2], m.box[3]);
  if (side < Math.max(whole.w, whole.h) * 0.1) {        // small object: look again, closer, for an exact edge
    const z = Math.max(side * 1.6, 96), sx = Math.max(0, Math.min(whole.w - z, m.box[0] + m.box[2] / 2 - z / 2)), sy = Math.max(0, Math.min(whole.h - z, m.box[1] + m.box[3] / 2 - z / 2));
    const near = await see(whole.im, [sx, sy, Math.min(z, whole.w), Math.min(z, whole.h)]), best = (await masksAt(near, x, y)).sort((a, b) => overlapBox(b, m) - overlapBox(a, m))[0];
    if (best && overlapBox(best, m) > 0.7) m = best;
  }
  return { ...m, kinds: kinds.length, round: !!isRound(m) && m.rect.h / m.rect.w > 0.9 };
}

// ---- surface check ----
const Z = 448, G = 32, F = 384, IN = { w: Z, h: Z, mean: [0.485, 0.456, 0.406], std: [0.229, 0.224, 0.225] };
async function features(im, fit) {
  const r = await feed('dino', prepare(im, { ...IN, fit }).t), f = Object.values(r)[0].data.slice(F);
  for (let i = 0; i < G * G; i++) {
    let n = 0; for (let j = 0; j < F; j++) n += f[i * F + j] ** 2;
    n = Math.sqrt(n) || 1; for (let j = 0; j < F; j++) f[i * F + j] /= n;
  }
  return f;
}
function makeBank(fs, size) {
  let seed = 7; const rnd = n => { seed = seed * 16807 % 2147483647; return seed % n; };
  const n = Math.min(size, fs.length * G * G), b = new Float32Array(F * n);
  for (let i = 0; i < n; i++) { const f = fs[rnd(fs.length)], p = rnd(G * G); for (let j = 0; j < F; j++) b[j * n + i] = f[p * F + j]; }
  return b;
}
async function compare(f, b) {
  const r = await S.match.run({ a: new ort.Tensor('float32', f, [G * G, F]), b: new ort.Tensor('float32', b, [F, b.length / F]) });
  const map = Float32Array.from(r.y.data, v => 1 - v), top = [...map].sort((a, b) => b - a).slice(0, 10);
  return { map, score: top.reduce((a, b) => a + b, 0) / 10 };
}

// ---- count similar objects (GeCo2) ----
// `examples` are boxes around one to three of the objects. The picture is scaled so that they are at most 56 pixels wide.
// In training it was 80, but on 100 test photos 56 counted about as well with 40 % less work.
async function countLike(im, examples, floor, most, gpu) {
  const side = v => Math.max(384, Math.ceil(v / 32) * 32), big = most / Math.max(im.width, im.height);
  const size = examples.reduce((n, b) => n + (b[2] + b[3]) / 2, 0) / examples.length, k = big * Math.min(1, 56 / (size * big));
  const sw = Math.max(1, Math.floor(im.width * k)), sh = Math.max(1, Math.floor(im.height * k)), W = side(sw), H = side(sh);
  const small = new OffscreenCanvas(sw, sh), x = small.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, sw, sh);
  const { t } = prepare(small, { w: W, h: H, fit: 'none', mean: IN.mean, std: IN.std }, [0, 0, W, H]);
  const T = gpu ? ortGpu.Tensor : ort.Tensor, ex = new T('float32', Float32Array.from(examples.flatMap(b => [b[0] * k, b[1] * k, (b[0] + b[2]) * k, (b[1] + b[3]) * k])), [1, examples.length, 4]);
  const r = await S[gpu ? 'count_gpu' : 'count'].run({ image: gpu ? new T('float32', t.data, t.dims) : t, exemplars: ex }), [, R, C] = r.objectness.dims, o = r.objectness.data, d = r.offsets.data;
  let top = 0; for (const v of o) if (v > top) top = v;
  if (gpu && !(top > 0.05)) throw new Error('The graphics chip gave no usable result.');
  const out = [];
  for (let y = 0; y < R && top > 0; y++) next: for (let c = 0; c < C; c++) {
    const i = y * C + c, v = o[i]; if (v <= top * floor) continue;
    for (let a = Math.max(0, y - 1); a <= Math.min(R - 1, y + 1); a++) for (let b = Math.max(0, c - 1); b <= Math.min(C - 1, c + 1); b++) if (o[a * C + b] > v) continue next;
    const cx = c * W / C, cy = y * H / R, x0 = Math.max(0, cx - d[i * 4]), y0 = Math.max(0, cy - d[i * 4 + 1]), x1 = Math.min(W, cx + d[i * 4 + 2]), y1 = Math.min(H, cy + d[i * 4 + 3]);
    out.push({ cls: 0, score: v / top, box: [x0 / k, y0 / k, (x1 - x0) / k, (y1 - y0) / k] });
  }
  const found = nms(out, 0.5, 5000).filter(i => i.box[0] + i.box[2] / 2 < im.width && i.box[1] + i.box[3] / 2 < im.height);
  // An example is one of the objects, so it counts even when the model did not mark it.
  const inside = (i, b) => { const x = i.box[0] + i.box[2] / 2, y = i.box[1] + i.box[3] / 2; return x > b[0] && x < b[0] + b[2] && y > b[1] && y < b[1] + b[3]; };
  for (const b of examples) { const hit = found.filter(i => inside(i, b) || iou(i.box, b) > 0.3).sort((p, q) => iou(q.box, b) - iou(p.box, b))[0]; if (hit) hit.score = 1; else found.push({ cls: 0, score: 1, box: [...b] }); }
  if (S.dino) await kinds(im, examples, found);
  return found;
}
// GeCo2 also finds things that only resemble the example. DINOv2 compares the look inside the boxes (`same`, up to 1),
// and where the likeness drops by a clear step, everything below it is marked as something else (`other`).
async function kinds(im, examples, found) {
  const k = Z / Math.max(im.width, im.height), f = await features(im, 'corner');
  const look = b => {
    const v = new Float32Array(F), cell = Z / G, x0 = (b[0] + b[2] * 0.1) * k / cell, x1 = (b[0] + b[2] * 0.9) * k / cell, y0 = (b[1] + b[3] * 0.1) * k / cell, y1 = (b[1] + b[3] * 0.9) * k / cell;
    for (let y = Math.max(0, Math.floor(y0)); y < Math.min(G, y1); y++) for (let x = Math.max(0, Math.floor(x0)); x < Math.min(G, x1); x++) {
      const w = (Math.min(x + 1, x1) - Math.max(x, x0)) * (Math.min(y + 1, y1) - Math.max(y, y0)), i = (y * G + x) * F; for (let j = 0; j < F; j++) v[j] += w * f[i + j];
    }
    const n = Math.hypot(...v) || 1; return v.map(a => a / n);
  };
  const ex = examples.map(look);
  for (const i of found) { const v = look(i.box); i.same = Math.max(...ex.map(e => e.reduce((a, q, j) => a + q * v[j], 0))); }
  const s = found.filter(i => i.score > 0.125).map(i => i.same).sort((a, b) => b - a), step = s.findIndex((v, n) => n && v < 0.7 && s[n - 1] - v >= 0.15);
  if (step > 0) for (const i of found) i.other = i.same < (s[step - 1] + s[step]) / 2;
}

const COMMANDS = {
  async init({ ortUrl, ortSource, wasm, wasmUrl, threads, dict }) {
    ort = await import(ortUrl || URL.createObjectURL(new Blob([ortSource], { type: 'text/javascript' }))); DICT = dict.replace(/\n$/, '').split('\n');
    ort.env.wasm.numThreads = threads;
    if (wasm) ort.env.wasm.wasmBinary = wasm; else ort.env.wasm.wasmPaths = { wasm: wasmUrl };
    return true;
  },
  has: ({ id }) => !!S[id],
  async load({ id, bytes, gpu }) {
    if (gpu) {
      if (!ortGpu) { ortGpu = await import(gpu + 'ort.webgpu.bundle.min.mjs'); ortGpu.env.wasm.wasmPaths = { wasm: gpu + 'ort-wasm-simd-threaded.asyncify.wasm' }; ortGpu.env.wasm.numThreads = 1; }
      S[id] = await ortGpu.InferenceSession.create(new Uint8Array(bytes), { executionProviders: ['webgpu'] }); return true;
    }
    S[id] = await ort.InferenceSession.create(new Uint8Array(bytes)); return true;
  },
  // Looks at an uploaded model and suggests how to read it.
  async inspect({ id, size }) {
    const s = S[id], inp = s.inputMetadata[0], sh = inp.shape || [];
    if (s.inputNames.length !== 1 || sh.length !== 4) return { problem: `This model expects ${s.inputNames.length} input(s) with ${sh.length} dimensions. Only models that take one picture can be used here.` };
    if (!['float32', 'int32'].includes(inp.type)) return { problem: `This model takes ${inp.type} input. Export it with normal (float32) input.` };
    const nhwc = sh[3] === 3 && sh[1] !== 3, d = v => typeof v === 'number' && v > 0 ? v : null;
    const h = d(sh[nhwc ? 1 : 2]) || size || 640, w = d(sh[nhwc ? 2 : 3]) || size || 640;
    const input = { w, h, type: inp.type, layout: nhwc ? 'nhwc' : 'nchw' };
    if (d(sh[nhwc ? 3 : 1]) && sh[nhwc ? 3 : 1] !== 3) return { problem: 'This model does not take a colour picture.' };
    const T = inp.type === 'int32' ? Int32Array : Float32Array;
    const r = await feed(id, new ort.Tensor(inp.type, new T(3 * w * h), nhwc ? [1, h, w, 3] : [1, 3, h, w]));
    const outs = Object.entries(r).map(([name, t]) => ({ name, dims: [...t.dims] })), dims = outs.map(o => o.dims);
    let output = null, classes = 0;
    if (outs.length === 2 && dims.every(a => a.length === 3) && dims.filter(a => a[2] === 4).length === 1) { output = 'detr'; classes = dims.find(a => a[2] !== 4)[2]; }
    else if (outs.length === 1 && dims[0].length === 3) {
      const [, a, b] = dims[0];
      if (b === 6) { output = 'boxes6'; }
      else if (a < b && a > 4) { output = 'yolo8'; classes = a - 4; input.fit = 'corner'; input.pad = 114; }
      else if (a > b && b > 5 && a === [8, 16, 32].reduce((n, q) => n + (w / q) * (h / q), 0)) { output = 'yolox'; classes = b - 5; Object.assign(input, { fit: 'corner', pad: 114, bgr: true, scale: 1 }); }
      else if (a > b && b > 5) { output = 'yolo5'; classes = b - 5; input.fit = 'corner'; input.pad = 114; }
      if (output === 'boxes6') { input.fit = 'corner'; input.pad = 114; }
    } else if (outs.length === 1 && dims[0].length === 2) { output = 'classes'; classes = dims[0][1]; }
    const seen = outs.map(o => `${o.name} [${o.dims.join(' × ')}]`).join(', ');
    return output ? { input, output, classes, seen, freeSize: !d(sh[nhwc ? 1 : 2]) } : { problem: `The output of this model is not one I know (${seen}). Known are DETR, YOLO (v5 to v11), ready boxes with 6 values, and classification.` };
  },
  async run({ task, id, input, output, threshold, image, quick, examples, gpu }) {
    const t0 = performance.now(); let res;
    if (task === 'surface') { if (!bank) throw new Error('Teach the good parts first.'); res = await compare(await features(image), bank); }
    else if (task === 'text') res = { items: await readText(image, 1280, threshold) };
    else if (task === 'count') res = { items: await countLike(image, examples, threshold, 640, gpu) };
    else {
      const p = prepare(image, input), items = DECODE[output](await feed(id, p.t), input, p, image, threshold);
      if (task === 'plates') for (const it of items.slice(0, 8)) Object.assign(it, await readPlate(image, it.box, quick));
      res = { items };
    }
    const ms = performance.now() - t0; image.close(); return { ...res, ms };
  },
  async see({ image }) { const t0 = performance.now(); whole?.im.close(); whole = await see(image); return performance.now() - t0; },
  async cut({ x, y, other, round }) { const t0 = performance.now(), item = await cutOut(x, y, other, round); return { item, ms: performance.now() - t0 }; },
  async teach({ images }) {
    const fs = []; for (const im of images) { fs.push(await features(im)); im.close(); postMessage({ progress: fs.length }); }
    // Each good photo is judged by the others: the worst of them sets the limit.
    let limit = 0; for (let i = 0; i < fs.length; i++) limit = Math.max(limit, (await compare(fs[i], makeBank(fs.filter((_, k) => k !== i), 3000))).score);
    bank = makeBank(fs, 3000); return { bank, limit };
  },
  setBank({ data }) { bank = data; return true; },
};
let chain = Promise.resolve();
onmessage = ({ data: m }) => { chain = chain.then(async () => {
  try { postMessage({ id: m.call, ok: await COMMANDS[m.cmd](m) }); } catch (e) { postMessage({ id: m.call, error: String(e?.message || e) }); }
}); };
