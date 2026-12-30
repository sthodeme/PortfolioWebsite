// The tools with a screen of their own: reading text, and cutting out and measuring. app.js provides the frame around them.
window.EXTRA = {
  // ---------- read text ----------
  text({ st, el, btn, say, toast, send, draw, render, rows, canvas, load, save }) {
    let lines = [], kind = '', find = '', current = 0, photos = 0;
    const MONTH = 'jan|feb|mar|mär|mrz|apr|may|mai|jun|jul|aug|sep|oct|okt|nov|dec|dez';
    const inRange = (d, m) => d >= 1 && d <= 31 && m >= 1 && m <= 12;
    function isDate(s) {
      for (const m of s.matchAll(/(?<![\d./-])(\d{1,4})([./-])(\d{1,2})(?:\2(\d{2,4}))?(?![\d./-])/g)) {
        const [, a, , b, c] = m; if (a.length === 4 && +a > 1950 && +a < 2100 && +b >= 1 && +b <= 12 && (!c || +c <= 31)) return true;
        if (c && a.length < 3 && c.length !== 3 && (inRange(+a, +b) || inRange(+b, +a))) return true;
      }
      return /(?<!\d)(0?[1-9]|1[0-2])[./-]20\d\d(?!\d)/.test(s) || new RegExp(`(?<![a-zäöü])(${MONTH})[a-zäöü]{0,6}[ .,-]{0,2}(\\d{1,2}[ .,-]{1,2})?(20)?\\d\\d(?!\\d)`, 'i').test(s);
    }
    const UNIT = /\d\s*(v|hz|k?w|k?va|m?a|rpm|kg|g|mm|cm|m|bar|°c|min|l|ml)(?![a-z\d])/i;
    const kindOf = s => isDate(s) ? 'date' : (s.match(/\d/g) || []).length >= 6 && !UNIT.test(s) || /[A-Z0-9][A-Z0-9./-]{4,}/i.test(s) && s.split(/\s+/).some(w => (w.match(/\d/g) || []).length >= 3 && w.length >= 5 && !/^\d+[.,]\d+$/.test(w)) ? 'number' : 'text';
    const LABEL = { date: 'Date', number: 'Number', text: 'Text' };
    const wanted = l => (!kind || l.kind === kind) && (!find || l.text.toLowerCase().includes(find));
    const here = () => lines.filter(l => l.photo === current && wanted(l));
    // Reading order: rows from top to bottom, each from left to right, along the slant of the label.
    function order(items) {
      const turns = items.map(i => i.turn.a).sort((a, b) => a - b), a = turns[turns.length >> 1] || 0, c = Math.cos(a), s = Math.sin(a), out = [];
      const left = items.map(i => ({ ...i, u: i.turn.cx * c + i.turn.cy * s, v: i.turn.cy * c - i.turn.cx * s })).sort((p, q) => p.v - q.v);
      for (let row = 0; left.length; row++) { const f = left[0], same = left.filter(i => Math.abs(i.v - f.v) < Math.min(i.turn.h, f.turn.h) * 0.6).sort((p, q) => p.u - q.u); for (const i of same) { out.push({ ...i, row }); left.splice(left.indexOf(i), 1); } }
      return out;
    }
    const plain = list => { const r = []; let last = null; for (const l of list) { const key = l.photo + '|' + l.row; if (key === last) r[r.length - 1] += '\t' + l.text; else r.push(l.text); last = key; } return r.join('\n'); };
    const choose = el('select', { ariaLabel: 'Show' }, el('option', { value: '', textContent: 'All text' }), ...Object.entries({ date: 'Only dates', number: 'Only numbers and codes' }).map(([value, textContent]) => el('option', { value, textContent })));
    choose.onchange = () => { kind = choose.value; draw(); render(); };
    const search = el('input', { type: 'text', placeholder: 'For example: serial, EXP, 2026' }); search.oninput = () => { find = search.value.trim().toLowerCase(); draw(); render(); };
    return {
      multiple: true, size: 2400,
      buttons: [btn('Clear the list', () => { lines = []; draw(); render(); })],
      async photo(frame, run) {
        await load(); if (run !== st.run) return; say('Reading…'); const image = await createImageBitmap(frame), name = st.name;
        const r = await send('run', { task: 'text', threshold: 0.5, image }, [image]); if (run !== st.run) return;
        current = ++photos; lines.push(...order(r.items).map(i => ({ ...i, photo: current, name, kind: kindOf(i.text) })));
        draw(); render(); const n = lines.filter(l => l.photo === current).length;
        say(n ? `Read ${n} ${n === 1 ? 'piece' : 'pieces'} of text in ${(r.ms / 1000).toFixed(1)} s. Tap one in the picture to find it in the list.` : 'No text found. Go closer, or take the photo with more light.');
      },
      start() { current = 0; },
      draw(ctx, f, u) {
        for (const l of here()) { const r = l.turn; ctx.save(); ctx.translate(r.cx, r.cy); ctx.rotate(r.a); ctx.lineWidth = 1.8 * u; ctx.strokeStyle = l.kind === 'date' ? '#E07B24' : l.kind === 'number' ? '#3E7BD6' : '#2F9E62'; ctx.strokeRect(-r.w / 2, -r.h / 2, r.w, r.h); ctx.restore(); }
      },
      tap(x, y) {
        const hit = here().find(l => { const dx = x - l.turn.cx, dy = y - l.turn.cy, c = Math.cos(l.turn.a), s = Math.sin(l.turn.a); return Math.abs(dx * c + dy * s) < l.turn.w / 2 + 4 && Math.abs(dy * c - dx * s) < l.turn.h / 2 + 4; });
        if (hit?.field?.isConnected) { hit.field.scrollIntoView({ block: 'center', behavior: 'smooth' }); hit.field.focus({ preventScroll: true }); hit.field.select(); }
      },
      render() {
        const list = lines.filter(wanted); if (!lines.length) return [];
        const several = new Set(lines.map(l => l.photo)).size > 1, count = k => lines.filter(l => l.kind === k).length;
        return [el('p', { className: 'total' }, el('strong', { textContent: `Total: ${lines.length} ${lines.length === 1 ? 'piece' : 'pieces'} of text` }), ` ${count('date')} dates, ${count('number')} numbers and codes`),
          list.length ? rows(['Text', 'Kind', ...(several ? ['Photo'] : []), ''], list.map(l => {
            const i = l.field = el('input', { type: 'text', value: l.text, ariaLabel: 'Text', className: 'line' }); i.oninput = () => { l.text = i.value; l.edited = true; };
            i.onchange = () => { l.kind = kindOf(l.text); draw(); setTimeout(render); };
            return [i, `${LABEL[l.kind]}, ${l.edited ? 'corrected' : Math.round(l.conf * 100) + ' % sure'}`, ...(several ? [l.name] : []), el('button', { type: 'button', className: 'link', textContent: '✕', ariaLabel: 'Remove ' + l.text, onclick: () => { lines.splice(lines.indexOf(l), 1); draw(); render(); } })];
          })) : el('p', { textContent: 'Nothing in the list fits this choice.' })];
      },
      csv: () => lines.length ? { head: ['photo', 'text', 'kind', 'confidence', 'corrected_by_hand'], body: lines.filter(wanted).map(l => [l.name, l.text, LABEL[l.kind].toLowerCase(), l.conf.toFixed(2), l.edited ? 'yes' : 'no']) } : null,
      controls: [el('div', {}, el('label', {}, 'Show', choose)), el('div', {}, el('label', {}, 'Find in the text', search))],
      downloads: [btn('Copy the text', async () => { const t = plain(lines.filter(wanted)); if (!t) return toast('There is no text yet.'); try { await navigator.clipboard.writeText(t); toast('Copied.'); } catch { save(new Blob([t], { type: 'text/plain' }), st.name + '-text.txt'); } })],
    };
  },

  // ---------- cut out and measure ----------
  measure({ st, el, btn, say, toast, send, draw, render, rows, load, save, busy }) {
    // Sizes of the euro coins: diameter in mm. The bank card is ISO/IEC 7810 ID-1, the paper ISO 216.
    const REF = { c1: ['1 cent coin', 16.25], c2: ['2 cent coin', 18.75], c5: ['5 cent coin', 21.25], c10: ['10 cent coin', 19.75], c20: ['20 cent coin', 22.25], c50: ['50 cent coin', 24.25], e1: ['1 euro coin', 23.25], e2: ['2 euro coin', 25.75], card: ['Bank card', 85.6, 53.98], a4: ['A4 paper', 297, 210] };
    const INK = ['#2F9E62', '#3E7BD6', '#C23B74', '#8A5BD1', '#B59410', '#1E9AA0', '#D1483A'];
    let items = [], lines = [], scale = 0, scaleFrom = '', tilt = 0, seen = null, rubber = null, waiting = false, made = 0;
    const kind = el('select', { ariaLabel: 'Known size in the photo' }, ...Object.entries(REF).map(([value, [t, a, b]]) => el('option', { value, textContent: `${t} (${b ? a + ' × ' + b : a} mm)` })), el('option', { value: 'line', textContent: 'A length I draw, for example on a ruler' }), el('option', { value: 'none', textContent: 'Nothing, only cut out' })); kind.value = 'e1';
    const length = el('input', { type: 'number', min: 0.1, step: 'any', value: 100, ariaLabel: 'Length in mm' }), lengthBox = el('label', { hidden: true }, 'Length in mm', length);
    const isRef = () => kind.value in REF, mm = v => v >= 100 ? v.toFixed(0) : v.toFixed(1), show = v => scale ? mm(v * scale) + ' mm' : Math.round(v) + ' px';
    const ask = () => !items.length && !lines.length ? (isRef() ? `First tap the ${REF[kind.value][0]} in the photo. Then tap the parts you want to measure.` : kind.value === 'line' ? 'Draw a line along the known length, for example from 0 to 100 on a ruler. Then tap the parts.' : 'Tap an object to cut it out.') : '';
    function setScale() {   // from the reference object, or from the drawn length
      const r = items.find(i => i.ref), l = lines.find(i => i.ref); scale = tilt = 0; scaleFrom = '';
      if (r && isRef()) {
        const [name, a, b] = REF[kind.value]; scaleFrom = name;
        if (b) { scale = Math.sqrt(a * b / (r.rect.w * r.rect.h)); tilt = Math.abs((r.rect.w / r.rect.h) / (a / b) - 1); } else { scale = a / Math.sqrt(r.area * 4 / Math.PI); tilt = 1 - r.rect.h / r.rect.w; }
      } else if (l && kind.value === 'line' && +length.value > 0) { scale = +length.value / Math.hypot(l.x2 - l.x1, l.y2 - l.y1); scaleFrom = 'the length you drew'; }
    }
    const update = () => { setScale(); draw(); render(); };
    kind.onchange = () => { lengthBox.hidden = kind.value !== 'line'; items.forEach((i, n) => { i.ref = isRef() && (items.some(q => q.ref) ? i.ref : n === 0); }); lines.forEach((l, n) => { l.ref = kind.value === 'line' && n === 0; }); update(); if (st.src) say(ask()); };
    length.oninput = update;
    function tint(i) {   // the outline as a small picture: a see-through fill with a solid edge
      const { w, h, map } = i.mask, c = new OffscreenCanvas(w, h), x = c.getContext('2d'), d = x.createImageData(w, h), v = parseInt((i.ref ? '#E07B24' : i.ink).slice(1), 16), t = Math.max(1, Math.round(Math.max(w, h) / 180));
      for (let y = 0; y < h; y++) for (let q = 0; q < w; q++) { const k = y * w + q; if (!map[k]) continue; const rim = q < t || y < t || q >= w - t || y >= h - t || !map[k - t] || !map[k + t] || !map[k - t * w] || !map[k + t * w]; d.data.set([v >> 16, v >> 8 & 255, v & 255, rim ? 255 : 70], k * 4); }
      x.putImageData(d, 0, 0); return c;
    }
    async function cut(x, y, old) {
      if (waiting) return toast('One moment, the last outline is still being made.'); const run = st.run; waiting = true; busy(true); say('Finding the outline…');
      try {
        await seen; if (run !== st.run) return; const ref = old ? old.ref : isRef() && !items.some(i => i.ref), other = old ? old.other + 1 : 0;
        const { item } = await send('cut', { x, y, other, round: ref && !REF[kind.value][2] }); if (run !== st.run) return;
        if (!item) return say('No object found there. Tap its middle.');
        if (!old) { const same = items.find(i => { const m = i.mask, q = Math.floor((x - m.x) / m.s), r = Math.floor((y - m.y) / m.s); return q >= 0 && r >= 0 && q < m.w && r < m.h && m.map[r * m.w + q]; }); if (same) return say('This object is already in the list. Use "Other outline" there if it is not right.'); }
        const n = { ...item, x, y, other, ref, ink: old?.ink || INK[made++ % INK.length] }; if (old) items[items.indexOf(old)] = n; else items.push(n); update();
        say(ref ? (tilt > 0.05 ? 'The camera was tilted, so the sizes will be off. Take the photo straight from above.' : 'Size is set. Now tap the parts you want to measure.') : 'Tap more objects, or draw a line to measure a distance.');
      } catch (e) { if (run === st.run) say(e.message); } finally { waiting = false; if (run === st.run) busy(false); }
    }
    const size = i => i.round ? `⌀ ${show(Math.sqrt(i.area * 4 / Math.PI))}` : scale ? `${mm(i.rect.w * scale)} × ${mm(i.rect.h * scale)} mm` : `${Math.round(i.rect.w)} × ${Math.round(i.rect.h)} px`;
    const areaOf = i => scale ? Math.round(i.area * scale * scale) + ' mm²' : Math.round(i.area) + ' px²';
    const parts = () => items.filter(i => !i.ref);
    return {
      size: 1600, touch: true,
      buttons: [btn('Clear', () => { if (!st.src) return; items = []; lines = []; update(); say(ask()); })],
      start() { items = []; lines = []; rubber = null; setScale(); },
      async photo(frame, run) {
        await load(); if (run !== st.run) return; say('Looking at the photo…'); busy(true);
        const image = await createImageBitmap(frame); seen = send('see', { image }, [image]); await seen; if (run !== st.run) return; busy(false); if (!waiting) say(ask());
      },
      draw(ctx, f, u) {
        const tag = (t, x, y, c) => { ctx.font = `600 ${13 * u}px system-ui, sans-serif`; ctx.textBaseline = 'top'; const w = ctx.measureText(t).width + 10 * u; x = Math.max(0, Math.min(f.width - w, x - w / 2)); y = Math.max(0, Math.min(f.height - 20 * u, y)); ctx.fillStyle = c; ctx.fillRect(x, y, w, 20 * u); ctx.fillStyle = '#fff'; ctx.fillText(t, x + 5 * u, y + 3 * u); };
        for (const i of items) { const m = i.mask; ctx.drawImage(tint(i), m.x, m.y, m.w * m.s, m.h * m.s); if (scale && !i.round && !i.ref) { ctx.save(); ctx.translate(i.rect.cx, i.rect.cy); ctx.rotate(i.rect.a); ctx.setLineDash([5 * u, 4 * u]); ctx.lineWidth = 1.2 * u; ctx.strokeStyle = i.ink; ctx.strokeRect(-i.rect.w / 2, -i.rect.h / 2, i.rect.w, i.rect.h); ctx.restore(); } }
        for (const l of [...lines, rubber]) if (l) { ctx.lineWidth = 2.5 * u; ctx.strokeStyle = ctx.fillStyle = l.ref ? '#E07B24' : '#1A1612'; ctx.beginPath(); ctx.moveTo(l.x1, l.y1); ctx.lineTo(l.x2, l.y2); ctx.stroke(); for (const [x, y] of [[l.x1, l.y1], [l.x2, l.y2]]) { ctx.beginPath(); ctx.arc(x, y, 4 * u, 0, 7); ctx.fill(); } }
        parts().forEach((i, n) => tag(`${n + 1}: ${scale ? size(i) : 'cut out'}`, i.box[0] + i.box[2] / 2, i.box[1] + i.box[3] + 4 * u, i.ink));
        for (const i of items) if (i.ref) tag(REF[kind.value]?.[0] || '', i.box[0] + i.box[2] / 2, i.box[1] + i.box[3] + 4 * u, '#B85F12');
        for (const l of lines) tag(l.ref ? `${length.value} mm` : show(Math.hypot(l.x2 - l.x1, l.y2 - l.y1)), (l.x1 + l.x2) / 2, (l.y1 + l.y2) / 2 + 8 * u, l.ref ? '#B85F12' : '#1A1612');
      },
      tap: (x, y) => cut(x, y),
      drag(x1, y1, x2, y2, done) {
        rubber = { x1, y1, x2, y2 }; if (done) { rubber = null; lines.push({ x1, y1, x2, y2, ref: kind.value === 'line' && !lines.some(l => l.ref) }); update(); if (lines.at(-1).ref) say('Size is set. Now tap the parts, or draw more lines.'); else if (!scale) say('This distance is in picture points. Set a known size first to get mm.'); } else draw();
      },
      cancel() { rubber = null; draw(); },
      render() {
        if (!items.length && !lines.length) return []; const link = (t, f) => el('button', { type: 'button', className: 'link', textContent: t, onclick: f }), gone = (list, i) => link('Remove', () => { list.splice(list.indexOf(i), 1); update(); });
        const out = [], n = parts().length; out.push(el('p', { className: 'total' }, el('strong', { textContent: `Total: ${n} ${n === 1 ? 'object' : 'objects'}` }), scale ? ` Size from: ${scaleFrom}` : kind.value === 'none' ? '' : ' No known size yet, so there are no mm'));
        if (tilt > 0.05) out.push(el('p', { className: 'note', textContent: `The ${scaleFrom} looks squeezed by ${Math.round(tilt * 100)} %. The camera was tilted, or the outline is wrong. Take the photo straight from above.` }));
        const table = [...items.map(i => [i.ref ? 'Known size' : String(parts().indexOf(i) + 1), i.ref ? REF[kind.value]?.[0] || '' : size(i), areaOf(i), el('span', { className: 'acts' }, i.kinds > 1 || i.other ? link('Other outline', () => cut(i.x, i.y, i)) : null, gone(items, i))]), ...lines.map(l => ['Line', l.ref ? `${length.value} mm (known)` : show(Math.hypot(l.x2 - l.x1, l.y2 - l.y1)), '', gone(lines, l)])];
        out.push(rows(['Object', 'Size', 'Area', ''], table)); return out;
      },
      csv: () => items.length || lines.length ? { head: ['object', 'shape', scale ? 'length_mm' : 'length_px', scale ? 'width_mm' : 'width_px', scale ? 'area_mm2' : 'area_px2', 'size_from'], body: [...parts().map((i, n) => { const s = scale || 1, d = Math.sqrt(i.area * 4 / Math.PI) * s; return [n + 1, i.round ? 'round' : 'other', (i.round ? d : i.rect.w * s).toFixed(2), (i.round ? d : i.rect.h * s).toFixed(2), (i.area * s * s).toFixed(1), scaleFrom]; }), ...lines.filter(l => !l.ref).map(l => ['line', 'line', (Math.hypot(l.x2 - l.x1, l.y2 - l.y1) * (scale || 1)).toFixed(2), '', '', scaleFrom])] } : null,
      above: el('div', { className: 'known' }, el('label', {}, 'Known size in the photo', kind), lengthBox), controls: [],
      downloads: [btn('Cut-outs (PNG)', async () => {
        const list = parts().length ? parts() : items; if (!list.length) return toast('Tap an object first.');
        const x0 = Math.max(0, Math.floor(Math.min(...list.map(i => i.box[0])))), y0 = Math.max(0, Math.floor(Math.min(...list.map(i => i.box[1])))), x1 = Math.min(st.src.width, Math.ceil(Math.max(...list.map(i => i.box[0] + i.box[2])))), y1 = Math.min(st.src.height, Math.ceil(Math.max(...list.map(i => i.box[1] + i.box[3]))));
        const c = new OffscreenCanvas(x1 - x0, y1 - y0), x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
        for (const i of list) { const m = i.mask, a = new OffscreenCanvas(m.w, m.h), q = a.getContext('2d'), d = q.createImageData(m.w, m.h); m.map.forEach((v, k) => { d.data[k * 4 + 3] = v * 255; }); q.putImageData(d, 0, 0); x.drawImage(a, m.x - x0, m.y - y0, m.w * m.s, m.h * m.s); }
        x.globalCompositeOperation = 'source-in'; x.drawImage(st.src, -x0, -y0); save(await c.convertToBlob({ type: 'image/png' }), st.name + '-cut-out.png');
      })],
    };
  },
};
