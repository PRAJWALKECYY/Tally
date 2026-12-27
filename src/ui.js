/* Shared state and small building blocks for the page, the desk and the popup. */
(function (root) {
  'use strict';
  const L = root.TallyLogic;
  const SVG = 'http://www.w3.org/2000/svg';
  const S = { settings: { ...L.DEFAULTS }, db: null, dbAt: 0, dbError: null, keep: [], want: [], notes: {}, changes: [], outlook: {}, itemAlerts: [], holds: {}, ready: null };
  const subs = new Set();
  const emit = (k) => subs.forEach((f) => { try { f(k); } catch (e) { console.warn('[Tally]', e); } });
  const KEYS = ['settings', 'db', 'dbError', 'keep', 'want', 'notes', 'changes', 'outlook', 'itemAlerts', 'holds'];

  function take(d) {
    if ('settings' in d) S.settings = { ...L.DEFAULTS, ...(d.settings || {}) };
    if ('db' in d && d.db) { S.db = L.parseDb(d.db.raw); S.dbAt = d.db.at; }
    if ('dbError' in d) S.dbError = d.dbError || null;
    for (const k of ['keep', 'want', 'changes', 'itemAlerts']) if (k in d) S[k] = d[k] || [];
    if ('outlook' in d) S.outlook = d.outlook || {};
    if ('holds' in d) S.holds = (d.holds && d.holds.m) || {};
    if ('notes' in d) S.notes = d.notes || {};
  }
  const alive = () => { try { return !!chrome.runtime.id; } catch { return false; } };
  S.ready = chrome.storage.local.get(KEYS).then((d) => { take(d); emit('all'); ask('refresh'); });
  chrome.storage.onChanged.addListener((c, area) => {
    if (area !== 'local') return;
    const hit = KEYS.filter((k) => k in c);
    if (!hit.length) return;
    take(Object.fromEntries(hit.map((k) => [k, c[k].newValue])));
    hit.forEach(emit);
  });
  const set = (k, v) => chrome.storage.local.set({ [k]: v });
  const setting = (k, v) => { S.settings = { ...S.settings, [k]: v }; return set('settings', S.settings); };
  const toggleIn = (k, id) => set(k, S[k].includes(String(id)) ? S[k].filter((x) => x !== String(id)) : [...S[k], String(id)]);

  function ask(type, extra = {}) {
    if (!alive()) return Promise.resolve(null);
    return new Promise((r) => { try { chrome.runtime.sendMessage({ type, ...extra }, (v) => { void chrome.runtime.lastError; r(v ?? null); }); } catch { r(null); } });
  }

  /* ---------- DOM ---------- */
  function h(tag, props, ...kids) {
    const [name, ...cls] = tag.split('.');
    const n = document.createElement(name || 'div');
    if (cls.length) n.className = cls.join(' ');
    for (const [k, v] of Object.entries(props || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (k === 'class') n.className += ` ${v}`;
      else if (k === 'style') for (const [p, x] of Object.entries(v)) n.style.setProperty(p, x);
      else if (k === 'data') Object.assign(n.dataset, v);
      else if (k in n && typeof v !== 'string') n[k] = v;
      else n.setAttribute(k, v === true ? '' : v);
    }
    n.append(...kids.flat(9).filter((x) => x !== null && x !== undefined && x !== false));
    return n;
  }
  function svg(tag, props, ...kids) {
    const n = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(props || {})) n.setAttribute(k, v);
    n.append(...kids.flat().filter(Boolean));
    return n;
  }
  const PATHS = {
    bulb: 'M9 18h6M10 21.3h4M12 3a6 6 0 0 0-3.8 10.6c.6.6.8 1.2.8 2h6c0-.8.2-1.4.8-2A6 6 0 0 0 12 3z', ban: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM6.5 6.5l11 11',
    gem: 'M7 4h10l4 5.5L12 20 3 9.5zM3 9.5h18M9.5 9.5 12 20l2.5-10.5',
    warn: 'M12 4 2.8 19.5h18.4zM12 10v4.2M12 17v.1', lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
    heart: 'M12 20S4 15 4 9.3A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 8 2.3C20 15 12 20 12 20z',
    up: 'M4 16l6-6 4 4 6-7M15 7h5v5', down: 'M4 8l6 6 4-4 6 7M15 17h5v-5', flat: 'M4 12h16', wave: 'M3 14c3-8 5-8 7.5-2S16 20 21 9',
    eye: 'M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', eyeoff: 'M4 4l16 16M9.5 5.8A10 10 0 0 1 12 5.5c6.4 0 10 6.5 10 6.5a18 18 0 0 1-3.2 3.9M6.2 7.6A17 17 0 0 0 2 12s3.6 6.5 10 6.5a10 10 0 0 0 4.4-1M10 10a3 3 0 0 0 4.1 4.1',
    past: 'M4 12a8 8 0 1 0 2.6-5.9L4 8.5M4 4v4.5h4.5M12 8v4.5l3 2',
    back: 'M20 12H5M11 6l-6 6 6 6', to: 'M4 12h15M13 6l6 6-6 6', x: 'M6 6l12 12M18 6 6 18', camera: 'M3 8h4l2-3h6l2 3h4v11H3zM15.5 13a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0z', copy: 'M8 8h12v12H8zM4 16V4h12', out: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6', cog: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.8v4.4M9 14.8v4.4',
    swap: 'M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4', list: 'M4 6h16M4 12h16M4 18h10', build: 'M12 5v14M5 12h14', box: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8', pulse: 'M3 12h4l3-7 4 14 3-7h4', refresh: 'M20 11a8 8 0 1 0-2 6M20 5v6h-6', search: 'M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM15.5 15.5 20 20', check: 'M5 12.5l4.5 4.5L19 7', trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13',
  };
  const icon = (name, size = 16) => svg('svg', { viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', class: 'tly-ic', 'aria-hidden': 'true' }, svg('path', { d: PATHS[name] }));

  /* Demand as signal strength: five steps, readable at a glance and without relying on colour. */
  function demand(d, label) {
    if (d === null || d === undefined) return label ? h('span.tly-dim', {}, 'Not rated') : null;
    return h('span.tly-dem', { title: `Demand: ${L.DEMAND[d]}`, role: 'img', 'aria-label': `Demand: ${L.DEMAND[d]}`, data: { d } },
      h('span.tly-pips', {}, [0, 1, 2, 3, 4].map((i) => h(`i${i <= d ? '.on' : ''}`))), label ? L.DEMAND[d] : null);
  }
  const TREND_ICON = ['down', 'wave', 'flat', 'up', 'wave'];
  const trend = (t, label) => (t === null || t === undefined ? null : h('span.tly-trend', { title: `Trend: ${L.TREND[t]}`, data: { t } }, icon(TREND_ICON[t], 18), label ? L.TREND[t] : null));

  /* Rising and lowering are Rolimons' labels. "May" ones are Tally's own reading of recent prices. */
  const WAY = { up: ['Rising', 'Rolimons lists it as rising'], mayup: ['May rise', 'RAP is above value and climbing, and copies usually sell for more than value. Not a promise.'], maydown: ['May drop', 'RAP is below value and falling, and copies usually sell for less than value. Not a promise.'], down: ['Lowering', 'Rolimons lists it as lowering'] };
  const way = (it) => (it.trend === 3 ? 'up' : it.trend === 0 ? 'down' : it.projected ? null : (S.outlook[it.rid] && Date.now() - S.outlook[it.rid].at < 2 * 864e5 && S.outlook[it.rid].k) || null);
  function flags(it) {
    const f = [], w = way(it);
    if (w) f.push(h('span.tly-way', { data: { w }, title: WAY[w][1] }, icon(w === 'up' || w === 'mayup' ? 'up' : 'down', 15), WAY[w][0]));
    if (it.projected) f.push(h('span.tly-proj', { title: 'Projected: RAP has been pushed up by odd sales' }, 'Projected'));
    if (it.rare) f.push(h('span.tly-flag.rare', { title: 'Rare' }, icon('gem', 20)));
    if (it.hold) { const o = S.holds[it.inst], t = o && root.TallyWatch.left(o); f.push(o ? h('span.tly-hold', { title: `On hold. Roblox keeps an item for up to ${o.t ? '2 days after a trade' : '7 days after you buy it'}, so this is the longest it should take.` }, icon('lock', 14), t) : h('span.tly-flag', { title: 'On hold: can’t be traded yet' }, icon('lock', 18))); }
    if (S.want.includes(it.rid || it.id)) f.push(h('span.tly-flag.want', { title: 'On your want list' }, icon('heart', 18)));
    return f;
  }
  const badge = (d) => (d === null || d === undefined ? null : h('span.tly-badge.tly-num', { title: `Demand: ${L.DEMAND[d]}` }, L.rating(d)));

  /* Tally's own mark, used wherever a number is a value rather than RAP. */
  // Tally's mark: a solid T block in the theme's colour, lit on top and shaded on the side. The toolbar icon is the same shape.
  const mark = (size = 18) => { const face = (d, fill, o = 1) => svg('path', { d, fill, 'fill-opacity': o }), top = 'M0 4l3-3h13l-3 3z', side = 'M13 4l3-3v4l-3 3zM9 8h3v4l-3 3z'; return h('span.tly-mark', { 'aria-hidden': 'true' }, svg('svg', { viewBox: '0 0 16 16', width: size, height: size }, face(`M0 4h13v4H9v7H4V8H0z${top}${side}`, 'currentColor'), face(top, '#fff', 0.5), face(side, '#000', 0.42))); };
  const arrow = (up) => svg('svg', { viewBox: '0 0 24 24', width: 24, height: 24, class: `tly-arrow ${up ? 'up' : 'dn'}`, 'aria-hidden': 'true' }, svg('path', { d: up ? 'M12 4 20 12h-5v8H9v-8H4z' : 'M12 20 4 12h5V4h6v8h5z', fill: 'currentColor' }));

  /* Give over get, tinted green or red: sits on each trade in a list. */
  const rowBox = (r) => h('span.tly-box', { data: { v: r.verdict }, title: `Value ${L.signed(r.diff, L.full)} (${L.pctText(r.pct)}), RAP ${L.signed(r.rapDiff, L.full)} (${L.pctText(r.rapPct)})` },
    h('span.tly-num', {}, L.full(r.give.value)), h('span.tly-num', {}, L.full(r.get.value)));

  /* The slim win/loss pair between the two sides. */
  const pill = (d, p, name) => h('span.tly-pill', { data: { v: d > 0 ? 'win' : d < 0 ? 'loss' : 'even' } }, d ? arrow(d > 0) : null, h('span.tly-num', {}, `${d ? L.signed(d, L.full) : '='} ${name}${d ? ` (${L.pctText(p)})` : ''}`));
  /* A copy's serial number. Blurred ones hold made-up digits, so a screenshot can't be sharpened back into the real number. */
  const serial = (e, cls = '') => (!e.serial || S.settings.streamer ? null : S.settings.blurSerials ? h(`span${cls}.tly-num`, { title: 'Serial hidden', 'aria-label': 'Serial hidden' }, h('span.tly-blur', { 'aria-hidden': 'true' }, '#8888')) : h(`span${cls}.tly-num`, {}, `#${L.full(e.serial)}`));
  const pills = (r) => h('div.tly-pills', {}, pill(r.rapDiff, r.rapPct, 'RAP'), pill(r.diff, r.pct, 'Value'));

  /* Sales over 90 days, with RAP drawn across so an inflated RAP is obvious. */
  function chart(points, rap, { w = 288, height = 84 } = {}) {
    if (points.length < 2) return h('div.tly-dim.tly-nochart', {}, 'Not enough recent sales to draw a chart.');
    const vals = points.map((p) => p.v), pad = 6;
    const lo = Math.min(...vals, rap || Infinity) * 0.97, hi = Math.max(...vals, rap || 0) * 1.03;
    const t0 = points[0].t, t1 = points[points.length - 1].t || t0 + 1;
    const x = (t) => pad + ((t - t0) / Math.max(1, t1 - t0)) * (w - pad * 2), y = (v) => height - pad - ((v - lo) / Math.max(1, hi - lo)) * (height - pad * 2);
    const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)} ${y(p.v).toFixed(1)}`).join('');
    const dot = svg('circle', { r: 3.5, class: 'tly-cdot', cx: x(t1), cy: y(vals[vals.length - 1]) });
    const cap = h('div.tly-ccap', {});
    const say = (p) => cap.replaceChildren(h('span', {}, new Date(p.t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })), h('span.tly-num', {}, L.full(p.v)));
    say(points[points.length - 1]);
    const s = svg('svg', { viewBox: `0 0 ${w} ${height}`, class: 'tly-chart', role: 'img', 'aria-label': `Sales from ${L.full(Math.min(...vals))} to ${L.full(Math.max(...vals))}` },
      svg('path', { d: `${line}L${x(t1).toFixed(1)} ${height}L${x(t0).toFixed(1)} ${height}Z`, class: 'tly-carea' }), svg('path', { d: line, class: 'tly-cline' }),
      rap ? svg('path', { d: `M${pad} ${y(rap)}H${w - pad}`, class: 'tly-crap' }) : null, dot);
    s.addEventListener('pointermove', (e) => {
      const b = s.getBoundingClientRect(), at = t0 + (((e.clientX - b.left) / b.width) * w - pad) / (w - pad * 2) * (t1 - t0);
      const p = points.reduce((m, q) => (Math.abs(q.t - at) < Math.abs(m.t - at) ? q : m));
      dot.setAttribute('cx', x(p.t)); dot.setAttribute('cy', y(p.v)); say(p);
    });
    return h('div.tly-chartbox', {}, s, h('div.tly-cfoot', {}, cap, rap ? h('span.tly-dim', {}, 'Dashed line is RAP') : null));
  }

  /* Thumbnails, asked for in batches. */
  let want = new Map(), t = 0;
  const known = new Map();
  function img(kind, id, alt = '') {
    const n = h('img.tly-img', { alt, loading: 'lazy', draggable: 'false' });
    const key = `${kind}:${id}`;
    const put = (u) => { if (u) { n.src = u; n.classList.add('ok'); } };
    if (!id || !/^\d+$/.test(String(id))) return n;
    if (known.has(key)) put(known.get(key));
    else {
      if (!want.has(key)) want.set(key, { kind, id, nodes: [] });
      want.get(key).nodes.push(put);
      clearTimeout(t); t = setTimeout(async () => {
        const jobs = want; want = new Map();
        const all = [...jobs.values()];
        for (let i = 0; i < all.length; i += 200) {
          const part = all.slice(i, i + 200);
          const r = (await ask('thumbs', { list: part.map((j) => [j.kind, j.id]) })) || {};
          for (const j of part) { const u = r[`${j.kind}:${j.id}`]; if (u) known.set(`${j.kind}:${j.id}`, u); j.nodes.forEach((f) => f(u)); }
        }
      }, 10);
    }
    return n;
  }
  const url = (kind, id) => known.get(`${kind}:${id}`);

  const evalSides = (give, get) => L.evaluate(give, get);
  const resolve = (i) => L.resolve(S.db, i);
  const evalTrade = (t) => evalSides({ items: t.give.items.map(resolve), robux: t.give.robux }, { items: t.get.items.map(resolve), robux: t.get.robux });
  const roli = (it) => (it.rid ? `https://www.rolimons.com/${/^b/.test(it.rid) ? `bundle/${it.rid.slice(1)}` : `item/${it.rid}`}` : null);
  /* Who has owned this exact copy. Roblox gives each copy an ID; older ones are plain numbers. Rolimons keeps no such page for bundles. */
  const owners = (it) => { const x = String(it.inst || ''); return !S.settings.moreLinks || it.type === 'Bundle' ? null : /^\d+$/.test(x) ? `https://www.rolimons.com/uaid/${x}` : /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(x) ? `https://www.rolimons.com/ciiid/${x}` : null; };
  const trader = (id, name) => (/^\d+$/.test(String(id || '')) && S.settings.moreLinks && !S.settings.streamer ? h('a.tly-link.tly-trader', { href: `https://www.rolimons.com/player/${id}`, target: '_blank', rel: 'noopener', title: 'Trader on Rolimons', 'aria-label': `${name || 'Trader'} on Rolimons`, onclick: (e) => e.stopPropagation() }, icon('out', 20)) : null);
  const shop = (it) => `https://www.roblox.com/${it.type === 'Bundle' ? 'bundles' : 'catalog'}/${it.id}/item`;
  const who = (u) => (S.settings.streamer ? 'Hidden trader' : (u && (u.displayName || u.name)) || 'Unknown');

  function theme(node) {
    const c = getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g) || [0, 0, 0];
    const light = (c.length < 4 || Number(c[3]) > 0) && 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2] > 140;
    const s = S.settings;
    Object.assign(node.dataset, { tlyTheme: light ? 'light' : 'dark', tlyPalette: s.palette });
  }
  /* Themes dress Tally's own windows only, never Roblox's page. 'roblox' is the normal look. */
  const THEMES = [['roblox', 'Normal', 'Follows Roblox’s light or dark mode'], ['classic', 'Old school', 'The old trade list and Trade Request window'], ['christmas', 'Christmas', 'Pine green, lights and snow'], ['halloween', 'Halloween', 'Pumpkin orange and bats'], ['midnight', 'Midnight', 'Deep blue with stars'], ['sakura', 'Sakura', 'Soft pink with petals'], ['gold', 'Gold', 'Black and gold']];
  function skin(node) { const t = S.settings.theme; if (t !== 'roblox' && THEMES.some(([k]) => k === t)) node.dataset.skin = t; else delete node.dataset.skin; }

  root.TallyUI = { S, L, h, svg, icon, demand, trend, way, WAY, flags, badge, mark, rowBox, pills, serial, chart, img, url, owners, trader, ask, set, setting, toggleIn, on: (f) => { subs.add(f); return () => subs.delete(f); }, evalSides, evalTrade, resolve, roli, shop, who, theme, skin, THEMES, alive };
})(globalThis);
