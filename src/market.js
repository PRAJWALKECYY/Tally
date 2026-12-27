/* The Market tab's signals and its search. What counts as a signal is decided in signals.js. */
(function (root) {
  'use strict';
  const U = root.TallyUI, G = root.TallySignals, H = root.TallyHover, { h, S, L, icon } = U, store = chrome.storage.local;
  const M = { k: 'all', q: '', mine: false, sort: 'best', more: 40, live: null, liveAt: 0, facts: new Map(), past: null, old: null, own: new Set(), scan: null, sig: '', run: null, goal: 0, wait: 0, box: null }, BATCH = 20;
  let C = null;
  const put = (n, ...k) => n.replaceChildren(...k.flat().filter(Boolean)), num = (v, c = '') => h(`span.tly-num${c}`, {}, v);

  async function gather() {
    const d = await store.get(['catalog', 'past', 'owned', 'snaps']); if (!S.db) return;
    M.live = (d.catalog && d.catalog.live) || null; M.liveAt = d.catalog ? d.catalog.at : 0; M.past = d.past; M.own = new Set([...(d.owned || []).map(String), ...S.want]);
    const keys = (d.snaps || []).map((t) => `snap:${t}`), got = keys.length ? await store.get(keys) : {}; M.days = (d.snaps || []).map((t) => ({ at: t, rap: got[`snap:${t}`] || {} }));
    M.old = M.days.find((x) => Date.now() - x.at < 31 * 864e5 && Date.now() - x.at > 5 * 864e5) || null; // the oldest prices up to 30 days back
    for (const [id, f] of Object.entries((await U.ask('sigs')) || {})) M.facts.set(id, f);
    M.scan = null; if (!M.ahead) { M.ahead = true; store.set({ sigAhead: { at: Date.now(), ids: look().todo } }); }
  }
  function look() { if (!M.scan || M.scanDb !== S.dbAt) { M.scanDb = S.dbAt; M.scan = G.scan({ db: S.db, live: M.live || {}, facts: M.facts, past: M.past, old: M.old, days: M.days || [], first: M.own }); } return M.scan; }

  /* Looks closer at possible risers when Market opens, and at 20 more when you press the button. Everything else comes from saved prices. */
  async function read(more) {
    if (M.run) return; const run = M.run = { n: 0, of: 0 }, on = () => M.run === run && C.isOpen(), tried = M.tried ??= new Set();
    try {
      await gather(); if (!on()) return; paint();
      const up = new Set(look().items.filter((x) => x.list.some((s) => s.tag.endsWith('not checked'))).map((x) => x.id)), todo = look().todo.filter((i) => !tried.has(i) && (more || up.has(i))).slice(0, BATCH); run.of = todo.length;
      for (const id of todo) {
        let r = null;
        for (let i = 0; i < 3; i++) { r = await U.ask('facts', { id, jump: true }); if (!on()) return; if (!r || !r.busy) break; run.wait = Date.now() + r.busy; status(); if (r.busy > 9e4) { M.pause = Date.now() + r.busy; clearTimeout(M.again); M.again = setTimeout(() => { if (C.isOpen() && M.box && M.box.isConnected) read(); }, r.busy + 1e3); return; } await new Promise((q) => setTimeout(q, r.busy)); if (!on()) return; run.wait = 0; }
        tried.add(id); run.n++; M.done = (M.done || 0) + 1; if (r && r.f) { const old = look().items.find((x) => x.id === id); M.facts.set(id, r.f); M.scan = null; const now = look().items.find((x) => x.id === id); if (JSON.stringify(old && old.list) !== JSON.stringify(now && now.list)) soon(); } status(); // the list only moves when something was found
      }
    } finally { if (M.run === run) { M.run = null; paint(); } }
  }
  const soon = () => { soon.t ??= setTimeout(() => { soon.t = null; paint(); }, 350); };

  function row(x) {
    const e = U.resolve({ id: x.id }), n = h('a.sg', { href: U.roli({ rid: x.id }), target: '_blank', rel: 'noopener', data: { id: x.id } }, U.img(e.type, e.id),
      h('span.sgm', {}, h('b', {}, e.name), h('span.sgt', {}, x.list.length ? x.list.map((s) => h('i', { data: s.tag.endsWith('not checked') ? { k: s.k, wait: '1' } : { k: s.k } }, s.tag)) : h('i', {}, look().todo.includes(x.id) ? 'Nothing so far, not fully checked' : 'No signals')), x.list.map((s) => h('span.tly-dim', {}, s.text))),
      h('span.sgv', {}, h('span', {}, h('em', {}, 'Value'), num(e.value ? L.full(e.value) : 'None')), h('span', {}, h('em', {}, 'RAP'), num(L.full(e.rap))), h('span', {}, h('em', {}, 'Cheapest'), num(x.live ? L.full(x.live[0]) : '–'))));
    H.attach(n, () => e); if (e.type === 'Bundle' || !/^\d+$/.test(e.id)) return n;
    return h('div.sgr', {}, n, h('button.tly-btn', { type: 'button', onclick: () => root.TallyDesk.history({ item: e.id, name: e.name }) }, icon('past', 18), 'Past trades and owners'));
  }
  function list() {
    const q = L.norm(M.q), s = look(); let l = s.items;
    if (q) { // a search looks through every limited, whether anything stands out or not
      const by = new Map(l.map((x) => [x.id, x])), hit = (i) => L.norm(i.name).includes(q) || L.norm(i.acr) === q || i.id === M.q.trim();
      l = Object.values(S.db.items).filter(hit).map((i) => by.get(i.id) || { id: i.id, e: i, live: (M.live || {})[i.id] || null, list: [] });
    }
    if (M.k !== 'all') l = l.filter((x) => x.list.some((y) => y.k === M.k));
    if (M.mine) l = l.filter((x) => M.own.has(x.id));
    const worth = (x) => x.e.value || x.e.rap || 0, exact = (x) => (q && (L.norm(x.e.acr) === q || x.id === M.q.trim()) ? 1 : 0), cuts = { worth, low: (x) => -worth(x), n: (x) => x.list.length * 1e10 + worth(x), best: (x) => (M.own.has(x.id) ? 1e6 : 0) + G.strength(x.e, M.k === 'all' ? x.list : x.list.filter((y) => y.k === M.k)) }[M.sort];
    return [...l].sort((a, b) => exact(b) - exact(a) || cuts(b) - cuts(a) || worth(b) - worth(a));
  }
  /* With the usual order, your own and wanted items get their own heading above everyone else's. */
  function groups(l) {
    const some = l.slice(0, M.more), mine = M.sort === 'best' && !L.norm(M.q) && !M.mine ? some.filter((x) => M.own.has(x.id)) : []; if (!mine.length) return h('div.sgl', {}, some.map(row));
    const rest = some.filter((x) => !M.own.has(x.id)), head = (t, n) => h('h3.sgh', {}, t, h('span.tly-num.tly-dim', {}, L.full(n))), all = l.filter((x) => M.own.has(x.id)).length;
    return [head('Yours and wanted', all), h('div.sgl', {}, mine.map(row)), rest.length ? head('Strongest signals', l.length - all) : null, rest.length ? h('div.sgl', {}, rest.map(row)) : null].filter(Boolean);
  }
  function status() {
    const n = M.box && M.box.querySelector('.sgs'); if (!n) return; const r = M.run, left = look().todo.filter((i) => !(M.tried && M.tried.has(i))).length, secs = r && r.wait ? Math.ceil((r.wait - Date.now()) / 1000) : 0;
    put(n, h('span', { role: 'status' }, secs > 0 ? `Going easy on Rolimons. More in ${L.span(secs * 1000)}.` : r ? (r.of ? `Taking a closer look at ${r.n} of ${r.of} items` : 'Reading prices') : left && M.pause > Date.now() ? `Rolimons reads are paused to stay under its limit. Tally carries on by itself in about ${L.span(M.pause - Date.now())}.` : left ? (M.days || []).some((x) => Date.now() - x.at > 6 * 864e5) ? `Prices from ${L.ago(M.liveAt)}, compared with ${M.days.length} saved days.` : 'Silent proj and Nuked compare prices Tally saves once a day, so they fill in over the first week.' : M.liveAt ? `Prices from ${L.ago(M.liveAt)}` : 'Cheapest prices haven’t loaded yet.'), !r && left && !(M.pause > Date.now()) ? h('button.tlink', { type: 'button', onclick: () => read(true) }, `Check ${Math.min(BATCH, left)} now`) : null);
  }
  function paint() {
    if (!M.box || !M.box.isConnected || !S.db) return;
    const s = look(), l = list(), page = M.box.closest('.page'), y = page.scrollTop, f = M.box.getRootNode().activeElement, held = f && f.closest && f.closest('.sgk') ? f.dataset.k : null;
    const about = G.KINDS.find(([k]) => k === M.k);
    put(M.box, h('div.sgk', { role: 'group', 'aria-label': 'Signal' }, [['all', 'All signals'], ...G.KINDS].map(([k, t]) => h('button', { type: 'button', data: { k }, 'aria-pressed': String(M.k === k), onclick: () => { M.k = k; M.more = 40; paint(); } }, t, h('span.tly-num', {}, L.full(k === 'all' ? s.items.length : s.n[k]))))),
      h('p.sgd', {}, about ? about[2] : 'Everything that stands out right now. These are signs, not promises, so check an item before you trade for it.'), h('div.sgs.tly-dim'),
      l.length ? groups(l) : C.empty(M.q ? 'No item matches that' : M.mine ? 'Nothing you own or want stands out here' : 'Nothing here right now', M.q ? 'Try part of the name, or its acronym.' : look().todo.length > 50 && ['silent', 'nuked', 'warn', 'up'].includes(M.k) ? 'Tally saves every price once a day and compares them, so this fills in over the first week.' : ''),
      l.length > M.more ? C.btn(`Show more (${L.full(l.length - M.more)} left)`, () => { M.more += 60; paint(); }, '.wide') : null);
    status(); page.scrollTop = y; if (held) M.box.querySelector(`.sgk [data-k="${held}"]`)?.focus({ preventScroll: true });
  }
  function view(c) {
    C = c; M.q = c.q; M.box = h('div.sgbox'); queueMicrotask(() => { paint(); read(); }); return M.box;
  }
  const tools = () => [C_seg(), C_sort()];
  let segment = null; const C_seg = () => segment.seg([[false, 'All items'], [true, 'Mine and wanted']], M.mine, (v) => { M.mine = v; segment.redraw(); paint(); }, 'Items'), C_sort = () => segment.select([['best', 'Yours, then strongest'], ['worth', 'Highest value'], ['low', 'Lowest value'], ['n', 'Most signals']], M.sort, (v) => { M.sort = v; paint(); }, 'Sort');
  root.TallyMarket = { view, paint, tools: (x) => { segment = x; return tools(); }, find: (q) => { M.q = q; M.more = 40; paint(); }, stop: () => { M.run = null; }, state: M };
})(globalThis);
