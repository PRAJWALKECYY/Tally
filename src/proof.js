/* Trade proofs: a picture of a trade and matching text, made on this computer. */
(function (root) {
  'use strict';
  const U = root.TallyUI, H = root.TallyHover, { h, S, L } = U;
  const opt = { rap: true, value: true, name: true, serial: true, then: true, note: '' };
  let win = null, blurred = false;
  const nameOf = (u) => (S.settings.streamer || !opt.name ? '' : (u && (u.displayName || u.name)) || '');
  const titled = (s) => (s.title && (S.settings.streamer || !opt.name) ? 'One side gave' : s.title);
  const DONE = (t) => /complet/i.test(t.status || '');

  /* Values on the day of the trade when they are known, today's otherwise. */
  async function price(t) {
    if (t.then) return { can: true, sides: (then) => ['give', 'get'].map((k) => ({ ...t[k], items: then ? t[k].items : t[k].items.map((i) => U.resolve(i)) })) }; // someone else's trade, already priced
    const all = [...t.give.items, ...t.get.items], hist = t.at && DONE(t) ? await root.TallyBook.history(all) : {}, past = all.map((i) => L.resolveAt(S.db, i, hist, t.at || Date.now()));
    return { can: DONE(t) && !!t.at && past.length > 0 && past.every((e) => e.exact && e.exactRap), sides: (then) => ['give', 'get'].map((k) => ({ user: t[k].user, robux: t[k].robux, items: t[k].items.map((i) => (then ? L.resolveAt(S.db, i, hist, t.at) : U.resolve(i))) })) };
  }
  async function pictures(items) {
    const got = (await U.ask('thumbs', { list: items.map((i) => [i.type, i.id]) })) || {}, key = (i) => got[`${i.type}:${i.id}`], urls = [...new Set(items.map(key).filter(Boolean))], data = [];
    for (let i = 0; i < urls.length; i += 12) { const d = await U.ask('dataUrls', { urls: urls.slice(i, i + 12) }); data.push(...(Array.isArray(d) ? d : [])); }
    const pics = new Map(await Promise.all(urls.map(async (u, i) => { const m = new Image(); m.src = data[i] || ''; try { await m.decode(); return [u, m]; } catch { return [u, null]; } })));
    return (i) => pics.get(key(i));
  }

  function draw(t, [give, get], pic, then, node) {
    const css = getComputedStyle(node), C = (k) => css.getPropertyValue(`--tly-${k}`).trim(), F = css.fontFamily, r = L.evaluate(give, get), done = DONE(t);
    const P = 32, T = 132, G = 16, n = (s) => s.items.length + (s.robux ? 1 : 0), cols = Math.max(4, Math.min(5, Math.max(n(give), n(get)))), W = P * 2 + cols * T + (cols - 1) * G;
    const lines = (opt.rap ? 1 : 0) + (opt.value ? 1 : 0), rows = (s) => Math.max(1, Math.ceil(n(s) / cols)), part = (s) => 34 + rows(s) * (cell(s) + 10) + lines * 26 + 6;
    const c = document.createElement('canvas'), k = 2, x = c.getContext('2d');
    const font = (w, s) => { x.font = `${w} ${s}px ${F}`; };
    const text = (s, px, py, w, size, col, al = 'left') => { font(w, size); x.fillStyle = C(col); x.textAlign = al; x.fillText(s, px, py); return x.measureText(s).width; };
    const cut = (s, max) => { if (x.measureText(s).width <= max) return s; while (s.length > 1 && x.measureText(`${s}…`).width > max) s = s.slice(0, -1); return `${s.trim()}…`; };
    const two = (s) => { font(600, 14); const o = ['']; for (const w of s.split(/\s+/)) { const j = o.length - 1, q = o[j] ? `${o[j]} ${w}` : w; if (!o[j] || x.measureText(q).width <= T) o[j] = q; else o.push(w); } return (o.length > 2 ? [o[0], o.slice(1).join(' ')] : o).map((l) => cut(l, T)); };
    const tall = (s) => Math.max(1, ...s.items.map((e) => two(e.name).length)), cell = (s) => T + 16 + tall(s) * 17 + lines * 20;
    const Hh = 84 + part(give) + (lines ? 66 : 20) + part(get) + 48;
    c.width = W * k; c.height = Hh * k; x.scale(k, k); x.fillStyle = C('bg'); x.fillRect(0, 0, W, Hh);
    const mark = (px, py, s) => { x.fillStyle = C('mark'); x.beginPath(); x.arc(px + s / 2, py - s * 0.36, s / 2, 0, 7); x.fill(); x.strokeStyle = '#fff'; x.lineWidth = s * 0.14; x.lineCap = 'round'; x.beginPath(); x.moveTo(px + s * 0.29, py - s * 0.53); x.lineTo(px + s * 0.71, py - s * 0.53); x.moveTo(px + s / 2, py - s * 0.53); x.lineTo(px + s / 2, py - s * 0.1); x.stroke(); };
    const who = t.then ? '' : nameOf(t.get.user);
    font(700, 26); x.fillStyle = C('text'); x.textAlign = 'left'; x.fillText(cut(who ? `Trade with ${who}` : t.then ? 'Trade proof' : 'Trade', W - P * 2), P, 54);
    let y = 84;
    const side = (title, s, tot) => {
      text(title, P, y + 16, 700, 18, 'text'); y += 34;
      const cells = [...s.items, ...(s.robux ? [null] : [])];
      if (!cells.length) text('Nothing on this side', P, y + 28, 400, 15, 'dim');
      cells.forEach((e, i) => {
        const px = P + (i % cols) * (T + G), py = y + Math.floor(i / cols) * (cell(s) + 10);
        x.fillStyle = C('raised'); x.beginPath(); x.roundRect(px, py, T, T, 8); x.fill();
        if (!e) { text(L.full(s.robux), px + T / 2, py + T / 2 + 8, 700, 22, 'text', 'center'); text(s === get ? 'Robux before fee' : 'Robux', px, py + T + 20, 600, 14, 'text'); return; }
        const m = pic(e); if (m) x.drawImage(m, px + 5, py + 5, T - 10, T - 10);
        if (e.projected) { font(700, 12); const w = x.measureText('Projected').width + 14; x.fillStyle = C('warn'); x.beginPath(); x.roundRect(px + 6, py + 6, w, 20, 4); x.fill(); x.fillStyle = '#1b1400'; x.fillText('Projected', px + 13, py + 20); }
        if (opt.serial && e.serial) { font(700, 12); const q = `#${L.full(e.serial)}`, w = x.measureText(q).width + 12; x.fillStyle = '#000b'; x.beginPath(); x.roundRect(px + 6, py + T - 26, w, 20, 4); x.fill(); x.fillStyle = '#fff'; x.fillText(q, px + 12, py + T - 12); }
        two(e.name).forEach((l, j) => text(l, px, py + T + 20 + j * 17, 600, 14, 'text'));
        let ly = py + T + 24 + tall(s) * 17;
        if (opt.rap) { text(`RAP ${L.full(e.rap)}`, px, ly, 400, 14, 'dim'); ly += 20; }
        if (opt.value) { mark(px, ly, 14); text(L.full(e.worth), px + 20, ly, 700, 14, 'text'); }
      });
      y += rows(s) * (cell(s) + 10);
      const total = (label, v, m) => { y += 22; text(label, P, y, 600, 15, 'dim'); font(700, 17); const s2 = L.full(v), w = x.measureText(s2).width; text(s2, W - P, y, 700, 17, 'text', 'right'); if (m) mark(W - P - w - 22, y, 16); y += 4; };
      if (opt.rap) total('Total RAP', tot.rap); if (opt.value) total('Value', tot.value, true);
      y += 6;
    };
    side(titled(t.give) || (done ? 'Items you gave' : 'Items you will give'), give, r.give);
    if (lines) {
      y += 14; const list = [opt.rap && [r.rapDiff, r.rapPct, 'RAP'], opt.value && [r.diff, r.pct, 'Value']].filter(Boolean), w = (W - P * 2 - (list.length - 1) * 15) / list.length;
      list.forEach(([d, p, name], i) => {
        const px = P + i * (w + 15), s = d ? `${L.signed(d, L.full)} ${name} (${L.pctText(p)})` : `= ${name}`;
        x.fillStyle = C('box'); x.fillRect(px, y, w, 34); font(400, 20); const tw = x.measureText(s).width, a = d ? 28 : 0, sx = px + (w - tw - a) / 2;
        if (d) { x.save(); x.translate(sx - 2, y + 5); x.fillStyle = C(d > 0 ? 'winbar' : 'lossbar'); x.fill(new Path2D(d > 0 ? 'M12 4 20 12h-5v8H9v-8H4z' : 'M12 20 4 12h5V4h6v8h5z')); x.restore(); }
        text(s, sx + a, y + 24, 400, 20, 'text');
      });
      y += 52;
    } else y += 20;
    side(titled(t.get) || (done ? 'Items you received' : 'Items you will receive'), get, r.get);
    const when = t.at ? new Date(t.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
    text([done ? 'Completed' : t.status || '', when].filter(Boolean).join(' '), P, Hh - 20, 600, 14, 'dim');
    text(then ? t.then || 'Rolimons values on that day' : `Rolimons values, ${new Date(S.dbAt || Date.now()).toLocaleDateString()}`, W - P, Hh - 20, 400, 14, 'dim', 'right');
    return c;
  }
  function words(t, [give, get]) {
    if (t.text) return [t.text, opt.note.trim() ? `Note: ${opt.note.trim()}` : ''].filter(Boolean).join('\n').replace(opt.name ? /$^/ : /^[SR]: .*\n/gm, '');
    const r = L.evaluate(give, get), s = (x) => [...x.items.map((i) => (i.acr && L.norm(i.acr) !== L.norm(i.name) ? `${i.name} (${i.acr})` : i.name)), ...(x.robux ? [`${L.full(x.robux)} Robux`] : [])].join(' + ') || 'Nothing', k = (n) => (n >= 1e6 ? `${+(n / 1e6).toFixed(2)}m` : n >= 1e3 ? `${+(n / 1e3).toFixed(1)}k` : L.full(n)), who = nameOf(t.get.user);
    return [`${s(give)} / ${s(get)}`, `${k(r.give.value)} v ${k(r.get.value)} (${r.diff ? `${k(Math.abs(r.diff))} op ${r.diff > 0 ? 'to me' : 'from me'}` : 'even'})`, who ? `With: ${who}` : '', t.at ? `Date: ${new Date(t.at).toLocaleDateString()}` : '', opt.note.trim() ? `Note: ${opt.note.trim()}` : ''].filter(Boolean).join('\n');
  }

  function close() { if (!win) return false; const w = win; win = null; w.el.remove(); if (w.back && w.back.isConnected) w.back.focus(); return true; }
  /* host: where to open. t: { id, at, status, give, get }. */
  async function open(host, t) {
    close(); H.hide();
    const back = host.getRootNode().activeElement, shot = h('div.pshot', {}, h('span.spin')), area = h('textarea', { rows: 5, readOnly: true, spellcheck: 'false', 'aria-label': 'Proof text' }), checks = h('div.pchecks');
    const flash = (b, s) => { b.dataset.label ??= b.textContent; b.textContent = s; clearTimeout(b.t); b.t = setTimeout(() => { b.textContent = b.dataset.label; }, 1600); };
    const btn = (s, go, c = '') => h(`button.tly-btn${c}`, { type: 'button', onclick: (e) => go(e.currentTarget) }, s);
    const blob = () => new Promise((ok) => me.canvas.toBlob(ok, 'image/png'));
    const save = async () => { const a = h('a', { href: URL.createObjectURL(await blob()), download: `trade-${t.id || 'proof'}.png` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
    const acts = h('div.tly-acts', {}, btn('Copy picture', async (b) => { if (!me.canvas) return; try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob() })]); flash(b, 'Copied'); } catch { await save(); flash(b, 'Saved instead'); } }, '.main'), btn('Copy text', async (b) => { try { await navigator.clipboard.writeText(area.value); flash(b, 'Copied'); } catch { area.select(); flash(b, 'Press Ctrl+C'); } }), btn('Save picture', async (b) => { if (me.canvas) { await save(); flash(b, 'Saved'); } }));
    const box = h('div.pwin', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Trade proof', tabindex: -1 }, h('header', {}, h('h2', {}, 'Trade proof'), t.then ? null : h('button.tly-btn', { type: 'button', onclick: () => { close(); root.TallyDesk.proofs('mine'); } }, 'All your proofs'), h('button.tly-btn.sq.ghost', { type: 'button', 'aria-label': 'Close', onclick: close }, U.icon('x', 20))),
      h('div.pbody', {}, shot, h('div.pside', {}, h('h4', {}, 'Show in the picture'), checks, h('h4', {}, 'Text to paste'), h('input', { type: 'text', maxlength: 160, placeholder: 'Add a note (optional)', 'aria-label': 'Note', value: opt.note, oninput: (e) => { opt.note = e.target.value; retext(); } }), area, acts)));
    const me = win = { el: h('div.pback', { onmousedown: (e) => { if (e.target === e.currentTarget) close(); } }, box), back, canvas: null };
    host.append(me.el); box.focus();
    const all = [...t.give.items, ...t.get.items], [cost, pic] = await Promise.all([price(t), pictures(all)]);
    if (win !== me) return;
    if (blurred !== !!S.settings.blurSerials) { blurred = !blurred; opt.serial = !blurred; } // Blur serials starts proofs without them
    const sides = () => cost.sides(cost.can && opt.then), retext = () => { area.value = words(t, sides()); };
    const paint = () => { me.canvas = draw(t, sides(), pic, cost.can && opt.then, box); const i = h('img', { alt: 'Preview of the proof picture', src: me.canvas.toDataURL('image/png') }); shot.replaceChildren(i); retext(); };
    checks.append(...[['value', 'Value'], ['rap', 'RAP'], ['name', 'Trader’s name'], ['serial', 'Serials'], cost.can ? ['then', 'Values from that day'] : null].filter(Boolean).map(([k, s]) => h('label', {}, h('input', { type: 'checkbox', checked: opt[k], onchange: (e) => { opt[k] = e.target.checked; paint(); } }), s)));
    paint();
  }
  root.TallyProof = { open, close };
})(globalThis);
