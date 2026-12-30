// Splits counted objects into color groups. The groups come from the picture itself, not from a fixed list; only their names do.
window.colorGroups = (() => {
  const lin = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  const cube = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
  const lab = (r, g, b) => {
    r = lin[r]; g = lin[g]; b = lin[b];
    const x = cube((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505), y = cube(0.2126 * r + 0.7152 * g + 0.0722 * b), z = cube((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  };
  const mid = v => { v.sort((a, b) => a - b); return v[v.length >> 1]; }, median = p => [0, 1, 2].map(k => mid(p.map(q => q[k])));
  const plain = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  // Hue counts most: light and shine change brightness and strength of a color, but hardly its hue.
  const apart = (p, q) => {
    const c = Math.hypot(p[1], p[2]), d = Math.hypot(q[1], q[2]), hue = Math.sqrt(Math.max(0, 2 * (c * d - p[1] * q[1] - p[2] * q[2])));
    return Math.hypot(hue, 0.45 * (c - d), 0.4 * (p[0] - q[0]));
  };
  function look(px, W, H, boxes) {   // the color of each object, without the background around it
    const taken = new Uint8Array(W * H), at = i => lab(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]);
    for (const [x, y, w, h] of boxes) for (let b = Math.max(0, y | 0); b < Math.min(H, y + h); b++) taken.fill(1, b * W + Math.max(0, x | 0), b * W + Math.max(0, Math.min(W, Math.ceil(x + w))));
    const free = (x0, y0, x1, y1) => { const out = [], s = Math.max(1, Math.round(Math.sqrt((x1 - x0) * (y1 - y0) / 900))); for (let y = Math.max(0, y0 | 0); y < Math.min(H, y1); y += s) for (let x = Math.max(0, x0 | 0); x < Math.min(W, x1); x += s) if (!taken[y * W + x]) out.push(at(y * W + x)); return out; };
    const all = free(0, 0, W, H), general = all.length > 20 ? median(all) : null;
    return boxes.map(([x, y, w, h]) => {
      const near = free(x - w * 0.6, y - h * 0.6, x + w * 1.6, y + h * 1.6), back = near.length > 20 ? median(near) : general, inside = [], n = 26;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / n - 0.5, v = (j + 0.5) / n - 0.5; if (u * u + v * v > 0.2) continue;
        const a = Math.floor(x + w * (u + 0.5)), b = Math.floor(y + h * (v + 0.5)); if (a >= 0 && b >= 0 && a < W && b < H) inside.push(at(b * W + a));
      }
      if (!inside.length) return general || [50, 0, 0];
      const own = back ? inside.filter(p => plain(p, back) > 15) : inside; return median(own.length > inside.length * 0.15 ? own : inside);
    });
  }
  const NAMES = [['red', 28], ['orange', 62], ['yellow', 88], ['green', 155], ['turquoise', 200], ['blue', 285], ['purple', 318], ['pink', 352]];
  function name([L, a, b]) {
    const c = Math.hypot(a, b), h = (Math.atan2(b, a) * 180 / Math.PI + 360) % 360;
    if (c < 9 || (c < 14 && L > 80)) return L > 82 ? 'white' : L < 25 ? 'black' : 'grey';
    if (h > 35 && h < 95 && c < 45) return L > 68 ? 'beige' : 'brown';
    const gap = q => Math.min(Math.abs(h - q), 360 - Math.abs(h - q)); return NAMES.reduce((p, q) => gap(q[1]) < gap(p[1]) ? q : p)[0];
  }
  // Returns { of: group number of each box, groups: [{ name, css, n }] }, largest group first.
  return (px, W, H, boxes, limit = 17) => {
    const looks = look(px, W, H, boxes); let g = [];
    looks.forEach((p, i) => { const q = g.find(q => apart(q.c, p) < 5); if (q) { q.m.push(i); q.c = q.c.map((v, k) => v + (p[k] - v) / q.m.length); } else g.push({ c: p, m: [i] }); });
    for (;;) {
      let best = limit, a = -1, b = -1;
      for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) { const d = apart(g[i].c, g[j].c); if (d < best) { best = d; a = i; b = j; } }
      if (a < 0) break;
      const p = g[a], q = g[b], n = p.m.length + q.m.length; g[a] = { c: p.c.map((v, k) => (v * p.m.length + q.c[k] * q.m.length) / n), m: [...p.m, ...q.m] }; g.splice(b, 1);
    }
    g.sort((p, q) => q.m.length - p.m.length);
    const of = [], used = {}, twice = {}; g.forEach((q, k) => q.m.forEach(i => { of[i] = k; }));
    const mids = g.map(q => median(q.m.map(i => looks[i]))), names = mids.map(name); for (const t of names) twice[t] = (twice[t] || 0) + 1;
    const groups = g.map((q, n) => { const c = mids[n], t = names[n], k = used[t] = (used[t] || 0) + 1; return { name: twice[t] > 1 ? `${t} ${String.fromCharCode(64 + Math.min(26, k))}` : t, css: `lab(${c[0].toFixed(1)}% ${c[1].toFixed(1)} ${c[2].toFixed(1)})`, light: c[0] > 62, n: q.m.length }; });
    return { of, groups };
  };
})();
