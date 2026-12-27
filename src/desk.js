/* The desk: a full trading workspace over Roblox, driven by the trade API instead of page markup.
   It only shows things. Sending, accepting and declining happen on Roblox's own pages. */
(function (root) {
  'use strict';
  const U = root.TallyUI, N = root.TallyNet, H = root.TallyHover, FX = root.TallyFx, { h, S, L, icon } = U;
  const me = () => root.TallyPage.meId();
  let host, shadow, body, opened = false, tab = 'trades', back = null;

  const TABS = [['trades', 'Trades', 'swap'], ['suggest', 'Suggest', 'bulb'], ['profit', 'Profit', 'up'], ['build', 'Builder', 'build'], ['inventory', 'Inventory', 'box'], ['market', 'Market', 'pulse'], ['settings', 'Settings', 'cog']];
  /* A short move, skipped when effects are off or the system asks for less motion. */
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const move = (n, from, ms) => { if (n && S.settings.fx !== 'off' && !calm.matches) n.animate([from, { opacity: 1, transform: 'none' }], { duration: ms, easing: 'cubic-bezier(.2,.8,.3,1)' }); };
  const num = (v, cls = '') => h(`span.tly-num${cls}`, {}, v);
  const put = (node, ...kids) => node.replaceChildren(...kids.filter((k) => k !== null && k !== undefined && k !== false && k !== ''));
  const btn = (label, onclick, cls = '', props = {}) => h(`button.tly-btn${cls}`, { type: 'button', onclick, ...props }, label);
  const empty = (title, text, ...acts) => h('div.empty', {}, h('strong', {}, title), text ? h('p', {}, text) : null, acts.length ? h('div.tly-acts', {}, acts) : null);
  const loading = (text) => h('div.empty', { role: 'status' }, h('span.spin'), h('p', {}, text));
  const problem = (e) => (e && e.status === 401 ? 'Sign in to Roblox first, then open the trade panel again.' : e && e.status === 429 ? 'Roblox is limiting requests. Wait a minute and try again.' : e && e.status === 403 ? 'Roblox refused that. The inventory or account may be private.' : 'Roblox didn’t answer. Check your connection and try again.');
  const seg = (items, value, pick, label) => h('div.seg', { role: 'group', 'aria-label': label }, items.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(v === value), onclick: () => pick(v) }, t)));
  const select = (items, value, pick, label) => h('select', { 'aria-label': label, onchange: (e) => pick(e.target.value) }, items.map(([v, t]) => h('option', { value: v, selected: v === value }, t)));
  const search = (ph, value, input) => h('label.search', {}, icon('search', 20), h('input', { type: 'search', placeholder: ph, 'aria-label': ph, value, autocomplete: 'off', oninput: (e) => { clearTimeout(search.t); const v = e.target.value; search.t = setTimeout(() => input(v), 70); } }));

  function tile(e, { onclick, count, on, extra } = {}) {
    const n = h(`${onclick ? 'button' : 'div'}.tly-tile`, { type: onclick ? 'button' : null, onclick, 'aria-pressed': onclick && on !== undefined ? String(!!on) : null },
      h('span.nm', { title: e.name }, e.name), h('span.tly-thumb', {}, U.img(e.type, e.id), h('span.tly-corner', {}, U.flags(e)), U.badge(e.demand), count > 1 ? h('span.x', {}, `×${count}`) : U.serial(e, '.x')),
      h(e.worth >= 1e7 ? 'span.vl.long' : 'span.vl', {}, U.mark(), num(L.full(e.worth))), h('span.rp', {}, h('span', {}, 'RAP'), num(L.full(e.rap))), extra);
    n.tlyItem = e;
    H.attach(n, () => e);
    return n;
  }
  const total = (r) => h('span.tot', { title: 'Total value' }, U.mark(22), num(L.full(r.value)));
  const lines = (r) => h('div.lines', {}, h('span', {}, 'RAP ', num(L.full(r.rap))), r.demand === null ? null : h('span', {}, 'Demand ', num(`${(r.demand + 1).toFixed(1)}/5.0`)));

  /* ================= Trades ================= */
  const T = { type: 'inbound', rows: [], cursor: '', busy: false, error: null, data: new Map(), bad: new Set(), sel: null, sort: 'new', only: 'all', q: '', gen: 0, mem: {}, at: 0 };
  const classic = () => S.settings.theme === 'classic';
  let listEl, detailEl, headEl;

  /* ---------- What needs a look ----------
     Values and repeats are compared for every open trade. Who still has what is asked once per player: straight away for the trade you open, and one at a time for the rest of Outbound. */
  const TO = root.TallyOffers, K = { hist: {}, at: 0, done: new Map(), run: null, twins: new Set(), sig: '', note: null, mine: null, mineAt: 0 }, FRESH = 18e5;
  const live = () => T.type === 'inbound' || T.type === 'outbound';
  const freshCheck = (id) => { const c = K.done.get(id); return c && Date.now() - c.at < FRESH ? c : null; };
  function look(x) {
    if (!live()) return [];
    const sig = `${T.gen}|${T.rows.length}|${T.data.size}`;
    if (K.sig !== sig) { K.sig = sig; K.twins = T.type === 'outbound' ? TO.twins(T.rows, T.data, S.db) : new Set(); }
    return TO.flags({ x, t: T.data.get(x.id), type: T.type, db: S.db, hist: K.hist, check: freshCheck(x.id), twin: K.twins.has(x.id), who: S.settings.streamer ? 'They' : U.who(x.user) });
  }
  async function ready() {
    if (Date.now() - K.at < 6e5) return; K.at = Date.now();
    const d = await chrome.storage.local.get(['past', 'checks']); K.hist = TO.histOf(d.past);
    if (d.checks && d.checks.me === String(me())) for (const [id, c] of d.checks.l) if (!K.done.has(id)) K.done.set(id, c);
    soon();
  }
  const saveChecks = () => { clearTimeout(saveChecks.t); saveChecks.t = setTimeout(() => chrome.storage.local.set({ checks: { me: String(me()), l: [...K.done].filter(([, c]) => Date.now() - c.at < FRESH).slice(-400) } }), 1200); };
  /* Your own side: one read of your inventory answers it for every trade. */
  async function gaveAway(items, level) {
    if (!K.mine || Date.now() - K.mineAt > 3e5) { K.mineAt = Date.now(); K.mine = N.inventory(me(), { level }).then((d) => new Set(d.items.map((i) => i.inst)), () => null); }
    const have = await K.mine; if (!have) { K.mineAt = 0; return { k: 'unknown' }; }
    const off = items.filter((i) => i.inst && !have.has(i.inst));
    return off.length ? N.owns(me(), off, { level }) : { k: 'ok' };
  }
  async function checkUser(rows, level) {
    const l = rows.map((x) => [x, T.data.get(x.id)]).filter(([x, t]) => t && x.user); if (!l.length) return true;
    const at = Date.now(), [theirs, mine] = await Promise.all([N.owns(l[0][0].user.id, l.flatMap(([, t]) => t.get.items), { level, pages: level === N.NOW ? 20 : 6 }), gaveAway(l.flatMap(([, t]) => t.give.items), level)]);
    const only = (r, items) => { if (r.k !== 'gone') return r; const m = r.missing.filter((y) => items.some((i) => i.id === y.id)); return m.length ? { ...r, missing: m.filter((y, n) => m.findIndex((z) => z.id === y.id) === n) } : { k: 'ok' }; };
    if (theirs.status === 429 || mine.status === 429) return false;
    for (const [x, t] of l) K.done.set(x.id, { at, theirs: only(theirs, t.get.items), mine: only(mine, t.give.items) });
    saveChecks(); return true;
  }
  const checking = new Set();
  async function checkOne(id) {
    const x = T.rows.find((r) => r.id === id); if (!x || !live() || freshCheck(id) || checking.has(id) || !T.data.has(id)) return;
    checking.add(id); if (T.sel === id) paintNote();
    try { await checkUser([x], N.NOW); } finally { checking.delete(id); }
    soon(); if (T.sel === id) paintNote(); if (classic() && TallyClassic.id === id) showOld(id);
  }
  /* The rest of Outbound, quietly. Stops when you leave the list, and when Roblox asks for a break. */
  async function checkAll() {
    if (K.run || T.type !== 'outbound') return;
    const run = K.run = { n: 0, of: 0 }, on = () => opened && tab === 'trades' && T.type === 'outbound' && K.run === run;
    try {
      for (const x of T.rows) { if (!on()) return; if (!T.data.has(x.id)) await read(x.id, N.BULK); }
      const by = new Map(); for (const x of T.rows) if (x.user && T.data.has(x.id) && !freshCheck(x.id)) by.set(x.user.id, [...(by.get(x.user.id) || []), x]);
      run.of = by.size; soon();
      for (const l of by.values()) { if (!on()) return; if (!(await checkUser(l, N.BULK))) { run.stopped = true; break; } run.n++; soon(); if (l.some((x) => x.id === T.sel)) paintNote(); }
      run.done = true;
    } finally { if (K.run === run) { K.run = null; K.last = run; } soon(); }
  }
  /* Kept apart from the rest of the details, so a finished check never disturbs a note you are typing. */
  function paintNote() {
    if (!K.note || !K.note.isConnected) return;
    const x = T.rows.find((r) => r.id === T.sel), c = x && freshCheck(x.id); if (!x || !live()) return put(K.note);
    const ok = c && c.theirs.k === 'ok' && c.mine.k === 'ok', off = c && (c.theirs.k === 'private' ? 'Their inventory is private, so Tally can’t check they still have these items.' : c.theirs.k === 'unknown' || c.mine.k === 'unknown' ? 'Couldn’t confirm who still has these items. Check on Roblox.' : '');
    put(K.note, ...look(x).map((f) => h('p.snote', { data: f.bad ? { bad: '1' } : {} }, icon('warn', 20), f.text)), checking.has(x.id) ? h('p.okline', { role: 'status' }, h('span.spin'), 'Checking the items are still there') : ok ? h('p.okline', { data: { k: 'ok' } }, icon('check', 18), `Both sides still had these items ${L.ago(c.at)}`) : off ? h('p.okline', {}, off) : null);
  }

  /* What to check before answering: your own rules, projecteds, and how fast the items you'd get sell. */
  const Q = { sales: new Map(), facts: new Map(), asked: new Set(), node: null, t: 0 };
  chrome.storage.local.get('rules').then((d) => { Q.R = TallyIdeas.readRules(d.rules) || TallyIdeas.RULES; });
  chrome.storage.onChanged.addListener((c) => { if (c.rules) { Q.R = TallyIdeas.readRules(c.rules.newValue) || TallyIdeas.RULES; paintChecks(); } });
  function checksFor(id) {
    const t = T.data.get(id); if (!t || !S.db || !Q.R || !live()) return [];
    const give = t.give.items.map(U.resolve), get = t.get.items.map(U.resolve), r = ev(id);
    return TallyWatch.checks({ R: Q.R, give, get, robux: [r.give.value - L.sum(give, (e) => e.worth), r.get.value - L.sum(get, (e) => e.worth)], facts: Q.facts, sales: Q.sales, keep: S.keep, want: S.want, way: U.way });
  }
  function paintChecks() {
    if (!Q.node || !Q.node.isConnected) return;
    const l = checksFor(T.sel), sig = JSON.stringify(l); if (Q.node.sig === sig) return; Q.node.sig = sig;
    put(Q.node, ...l.map((c) => h('p', { data: { k: c.k } }, icon(c.k === 'ok' ? 'check' : 'warn', 18), h('span', {}, c.text), c.sub ? h('span.tly-dim', {}, c.sub) : null)));
  }
  /* Sales come from what Tally already saved, then from Roblox once you've stopped on a trade. */
  function learn(id, then) {
    clearTimeout(Q.t); const t = T.data.get(id); if (!t || !live()) return;
    const ids = [...new Set(t.get.items.map((i) => U.resolve(i).rid).filter((r) => r && !Q.asked.has(r)))]; if (!ids.length) return;
    Q.t = setTimeout(async () => {
      ids.forEach((r) => Q.asked.add(r));
      for (const [k, f] of Object.entries((await U.ask('factsSaved', { ids })) || {})) Q.facts.set(k, f);
      then(); const more = ids.filter((r) => !Q.facts.has(r)); if (!more.length) return;
      for (const [k, n] of Object.entries((await U.ask('pace', { ids: more })) || {})) Q.sales.set(k, n);
      then();
    }, 260);
  }

  /* The last known list shows at once, then Roblox's answer replaces it without a flash. */
  function remember() {
    T.mem[T.type] = T.rows.slice(0, 60);
    clearTimeout(remember.t); remember.t = setTimeout(() => U.set('lists', { me: String(me()), ...T.mem }), 800);
  }
  async function loadTrades({ more, quiet } = {}) {
    const gen = more || quiet ? T.gen : ++T.gen;
    if (quiet && T.busy) return;
    if (!more && !quiet) {
      Object.assign(T, { rows: [...(T.mem[T.type] || [])], cursor: '', sel: null, error: null });
      fill(T.rows).then(() => { if (gen === T.gen) { choose(); paintList(); paintDetail(); } });
    }
    ready(); T.busy = true; paintList(); if (!more && !quiet) paintDetail();
    try {
      const d = await N.list(T.type, more ? T.cursor : '');
      if (gen !== T.gen) return;
      const got = d.data || [];
      await fill(got); // saved offers show together with the list
      if (gen !== T.gen) return;
      const known = new Set((more ? T.rows : got).map((r) => r.id));
      if (more) T.rows.push(...got.filter((r) => !known.has(r.id)));
      else {
        const end = got.length ? Date.parse(got[got.length - 1].created) : Infinity;
        T.rows = [...got, ...(quiet && d.nextPageCursor ? T.rows.filter((r) => !known.has(r.id) && Date.parse(r.created) < end) : [])];
        T.at = Date.now(); remember();
      }
      if (!quiet || !T.cursor) T.cursor = d.nextPageCursor || '';
      T.error = null;
    } catch (e) { if (gen !== T.gen) return; T.error = e; if (T.rows.length && !quiet) say(problem(e)); }
    T.busy = false;
    const had = T.sel; if (had && !T.rows.some((r) => r.id === had)) T.sel = null;
    choose(); T.goal = null;
    paintList(); if (!quiet || T.sel !== had) paintDetail();
    if (needAll()) readAll();
    if (T.type === 'outbound' && !T.error) { TO.mark(me(), T.rows, true); checkAll(); }
  }
  const fill = async (rows) => { for (const [id, t] of await N.saved(rows.map((r) => r.id), me())) T.data.set(id, t); };
  function choose() {
    const goal = T.goal && T.rows.find((r) => String(r.id) === String(T.goal));
    if (goal) { T.goal = null; if (classic()) return showOld(goal.id); T.sel = goal.id; }
    if (classic()) return;
    if (!T.sel && !T.goal && innerWidth > 760) { const f = view()[0]; if (f) T.sel = f.id; }
    if (T.sel && !T.data.has(T.sel)) pick(T.sel); else if (T.sel) checkOne(T.sel);
  }
  const soon = () => { soon.t ??= setTimeout(() => { soon.t = null; paintList(); }, 40); };
  /* Pages back through finished trades until the search finds something. */
  async function deep() {
    const type = T.type, q = T.q;
    T.digging = true; paintList();
    for (let i = 0; i < 20 && T.cursor && T.type === type && T.q === q && opened; i++) {
      await loadTrades({ more: true });
      if (T.error) break;
      await readAll();
      if (view().length) break;
    }
    T.digging = false; paintList();
  }
  const needAll = () => T.sort !== 'new' || T.only !== 'all' || !!T.q;
  async function read(id, level) {
    if (T.data.has(id)) return T.data.get(id);
    try { const t = await N.trade(id, me(), level); T.data.set(id, t); T.bad.delete(id); return t; } catch (e) { T.bad.add(id); return null; }
  }
  async function readAll() {
    const gen = T.gen, todo = T.rows.filter((r) => !T.data.has(r.id) && !T.bad.has(r.id));
    await Promise.all(todo.map((r) => read(r.id).then(() => { if (gen === T.gen) soon(); })));
  }
  const ev = (id) => { const t = T.data.get(id); return t && S.db ? U.evalTrade(t) : null; };
  function view() {
    const q = L.norm(T.q);
    let l = T.rows.map((r) => ({ ...r, r: ev(r.id), t: T.data.get(r.id) }));
    if (T.only === 'look') l = l.filter((x) => look(x).length);
    else if (T.only !== 'all') l = l.filter((x) => x.r && (T.only === 'clean' ? !x.t.get.items.some((i) => U.resolve(i).projected) : T.only === 'proj' ? x.t.get.items.some((i) => U.resolve(i).projected) : T.only === 'want' ? x.t.get.items.map(U.resolve).some((e) => S.want.includes(e.rid)) : T.only === x.r.verdict || T.only === x.r.kind));
    if (q) l = l.filter((x) => L.norm(`${x.user && x.user.name} ${x.user && x.user.displayName}`).includes(q) || (x.t && [...x.t.give.items, ...x.t.get.items].some((i) => L.norm(i.name).includes(q) || L.norm(U.resolve(i).acr) === q)));
    const by = { pct: (x) => x.r.pct, gain: (x) => x.r.diff, big: (x) => x.r.get.value }[T.sort];
    if (by) l.sort((a, b) => (b.r ? by(b) : -Infinity) - (a.r ? by(a) : -Infinity) || 0);
    return l;
  }

  /* Old school theme: the classic list, with each trade in its own window. */
  function oldTrades() {
    headEl = detailEl = null; listEl = h('div.old'); watch(listEl);
    paintList(); if (!T.rows.length && !T.busy || Date.now() - T.at > 15e3) loadTrades({ quiet: !!T.rows.length });
    return listEl;
  }
  async function showOld(id) {
    const show = (retry) => { const x = T.rows.find((r) => r.id === id); if (!x || !opened) return; const uid = x.user && x.user.id, fresh = uid && !(TallyClassic.id === id && P.old && P.old.id === id); if (fresh) { P.ideas = h('section.ideas', { hidden: true }); P.old = { id, l: [T.type === 'inbound' ? P.ideas : null, person(uid)].filter(Boolean) }; } TallyClassic.open(shadow.querySelector('.desk'), { x, extra: uid ? P.old.l : [], notes: [...look(x), ...checksFor(id).filter((c) => c.k !== 'ok')], t: T.data.get(id), r: ev(id), type: T.type, retry, answer: (word) => toRoblox(id, word), counter: () => { const t = T.data.get(id); TallyClassic.close(); if (t) loadBuild({ user: x.user.id, name: x.user.name, give: t.give.items, get: t.get.items }); } }); if (T.data.has(id)) readTrader(x); };
    show();
    const study = () => learn(id, () => { if (TallyClassic.id === id) show(); }); if (T.data.has(id)) { study(); return checkOne(id); }
    const t = await read(id, N.NOW); checkOne(id);
    if (TallyClassic.id === id) { show(t ? null : () => { T.bad.delete(id); showOld(id); }); study(); }
  }
  function trades() {
    if (T.results) { listEl = headEl = detailEl = null; return TallyResults.view({ me, seg, btn, empty, loading, back: () => { T.results = false; render(); }, isOpen: () => opened && tab === 'trades' && T.results }); }
    if (classic()) return oldTrades();
    headEl = h('div.lhead'); listEl = h('div.list', { role: 'listbox', 'aria-label': 'Trades', tabindex: 0 }); watch(listEl); detailEl = h('div.detail');
    paintHead(); if (!T.rows.length && !T.busy) loadTrades(); else { paintList(); paintDetail(); if (Date.now() - T.at > 15e3) loadTrades({ quiet: true }); }
    return h('div.split', {}, h('div.left', {}, headEl, listEl), detailEl);
  }
  function paintHead() {
    if (!headEl) return;
    const re = () => { paintHead(); paintList(); if (needAll()) readAll(); };
    put(headEl, 
      seg([['inbound', 'Inbound'], ['outbound', 'Outbound'], ['completed', 'Completed'], ['inactive', 'Inactive']], T.type, (v) => { T.type = v; if (T.only === 'look' && !live()) T.only = 'all'; paintHead(); loadTrades(); }, 'Trade list'),
      search('Search player or item', T.q, (v) => { T.q = v; paintList(); if (v) readAll(); }),
      h('div.row', {}, select([['new', 'Newest first'], ['pct', 'Best % for me'], ['gain', 'Biggest gain'], ['big', 'Largest trades']], T.sort, (v) => { T.sort = v; re(); }, 'Sort'),
        select([['all', 'All trades'], ['win', 'Wins'], ['loss', 'Losses'], ['upgrade', 'Upgrades'], ['downgrade', 'Downgrades'], ['proj', 'Gives me a projected'], ['clean', 'No projecteds'], ['want', 'Has a want'], ...(live() ? [['look', 'Needs a look']] : [])], T.only, (v) => { T.only = v; re(); }, 'Filter'),
        h('button.tly-btn.sq', { type: 'button', title: 'Reload', 'aria-label': 'Reload trades', onclick: () => loadTrades() }, icon('refresh', 20))));
  }

  /* Watches rows one past the edge of the list, so they are filled in before you scroll to them. */
  let lazy = null;
  const watch = (root) => { lazy?.disconnect(); lazy = new IntersectionObserver((es) => es.forEach(async (e) => {
    if (!e.isIntersecting) return; lazy.unobserve(e.target);
    const n = e.target, x = T.rows.find((r) => String(r.id) === n.dataset.id);
    if (x && await read(x.id)) { soon(); if (T.sel === x.id) paintDetail(); }
  }), { root, rootMargin: '100px 0px' }); };
  /* Rows are kept and only redrawn when something in them changed. */
  const kept = new Map();
  function rowFor(x) {
    const sig = [x.r ? `${x.r.give.value}/${x.r.get.value}/${x.r.rapDiff}` : '', !!x.t, T.bad.has(x.id), S.settings.streamer, L.ago(Date.parse(x.created)), (x.look = look(x))[0]?.k].join('|');
    let k = kept.get(x.id);
    if (!k || k.sig !== sig) { k = { sig, n: rowEl(x) }; if (kept.size > 1500) kept.clear(); kept.set(x.id, k); }
    k.n.setAttribute('aria-selected', String(T.sel === x.id));
    if (!x.t) lazy.observe(k.n);
    return k.n;
  }
  function rowEl(x) {
    const minis = (s) => h('span.minis', {}, s.items.slice(0, 4).map((i) => U.img(i.type, i.id)), s.robux ? h('em.tly-num', {}, `+${L.short(s.robux)}`) : null);
    const n = h('button.trow', { type: 'button', role: 'option', 'aria-selected': String(T.sel === x.id), data: { id: x.id }, onclick: () => pick(x.id), onpointerenter: () => { if (!T.data.has(x.id)) read(x.id, N.NOW).then(soon); } },
      S.settings.streamer ? h('span.tly-img.av') : U.img('User', x.user && x.user.id), h('span.who', {}, h('b', {}, U.who(x.user)), h('span.tly-dim', {}, L.ago(Date.parse(x.created)), x.look && x.look[0] ? h(`b.lookat${x.look[0].bad ? '.bad' : ''}`, { title: x.look[0].text }, x.look[0].short) : null)),
      x.r ? U.rowBox(x.r) : h('span.tly-dim', {}, T.bad.has(x.id) ? 'Couldn’t load' : '…'), x.t ? h('span.swap', {}, minis(x.t.give), icon('to', 18), minis(x.t.get)) : h('span.swap'));
    return n;
  }
  function paintList() {
    if (!listEl) return;
    const l = view(), top = listEl.scrollTop;
    if (classic()) {
      listEl.replaceChildren(...TallyClassic.list(l, { type: T.type, busy: T.busy, error: T.error && problem(T.error), more: T.cursor && !T.busy ? () => loadTrades({ more: true }) : null, results: openResults, look: (x) => look(x)[0], reload: () => loadTrades(), onType: (v) => { T.type = v; loadTrades(); }, pick: (x) => showOld(x.id), seen: (n) => lazy.observe(n) })); if (T.type === 'outbound') { paintSent(); if (gateSent.firstChild) gateSent.hidden = false; listEl.firstChild.after(gateSent); }
      listEl.scrollTop = top; return;
    }
    const what = { inbound: 'When someone sends you a trade, it shows up here with its value.', outbound: 'Trades you send appear here until they’re answered.', completed: 'Finished trades will appear here.', inactive: 'Declined and expired trades will appear here.' }[T.type];
    const next = [...(l.length ? l.map(rowFor) : T.busy || T.digging ? [loading(T.digging ? 'Searching older trades' : 'Loading your trades')] : T.error ? [empty('Couldn’t load trades', problem(T.error), btn('Try again', () => loadTrades()))] : T.rows.length ? [T.rows.some((r) => !T.data.has(r.id) && !T.bad.has(r.id)) && needAll() ? loading('Checking every trade') : T.q && T.cursor ? empty('Not in your recent trades', 'Tally can look further back.', btn('Search older trades', deep)) : empty('Nothing matches', 'Try a different filter or search.')] : [empty('No trades here', what)]),
      ...(T.cursor && !T.busy && l.length ? [btn('Load older trades', () => loadTrades({ more: true }), '.wide')] : [])];
    if (T.type === 'completed' && l.length) next.unshift(toProfit);
    if (T.type === 'outbound' || T.type === 'inactive') { paintGate(); next.unshift(gate); }
    if (next.length !== listEl.children.length || next.some((n, i) => n !== listEl.children[i])) listEl.replaceChildren(...next);
    listEl.scrollTop = top;
  }
  /* The way into Offer results, and how the checks are going. */
  const gateSub = h('span.tly-dim'), gateTop = h('button.month', { type: 'button', onclick: () => openResults() }, icon('pulse', 20), h('span', {}, h('b', {}, 'Offer results'), h('span.tly-dim', {}, 'What gets accepted, and when you overpay for nothing'))), gateLook = h('button.lookbar', { type: 'button', onclick: () => { T.only = T.only === 'look' ? 'all' : 'look'; paintHead(); paintList(); } }), gateSent = h('p.sent', { hidden: true }), gate = h('div.gate', {}, gateTop, gateSent, gateLook);
  /* Traders report that Roblox stops at about 100 sent trades a day. Roblox hasn't published the number, so it's only mentioned near the end. */
  function paintSent() { if (T.type !== 'outbound' || Date.now() - (paintSent.at || 0) < 6e4) return; paintSent.at = Date.now(); TO.sentToday(me()).then((s) => { gateSent.hidden = false; gateSent.dataset.near = s.n >= 80 ? '1' : ''; put(gateSent, h('b.tly-num', {}, `${s.unsure ? 'At least ' : ''}${L.full(s.n)}`), ` sent in the last 24 hours${s.n >= 80 ? '. Traders say Roblox stops you at about 100.' : ''}`); }, () => { paintSent.at = 0; }); }
  function paintGate() {
    if (gateSent.parentNode !== gate) gateTop.after(gateSent); paintSent(); if (T.type !== 'outbound') gateSent.hidden = true; else if (gateSent.firstChild) gateSent.hidden = false;
    const n = T.type === 'outbound' ? T.rows.filter((x) => look(x).length).length : 0, r = K.run, text = r ? (r.of ? `Checking ${r.n} of ${r.of} players` : 'Reading your offers') : K.last && K.last.stopped ? 'Roblox asked for a break. The rest are checked next time.' : '';
    gateLook.hidden = T.type !== 'outbound' || (!n && !text); if (gateLook.hidden) return;
    gateSub.textContent = text; put(gateLook, n ? h('b', {}, T.only === 'look' ? 'Show all offers' : `${n} ${n === 1 ? 'offer needs' : 'offers need'} a look`) : null, text ? gateSub : null); gateLook.disabled = !n && T.only !== 'look';
  }
  function openResults() { T.results = true; render(); }
  const toProfit = h('button.month', { type: 'button', onclick: () => go('profit') }, icon('up', 20), h('span', {}, h('b', {}, 'See what you’ve gained or lost'), h('span.tly-dim', {}, 'Every completed trade, added up')));
  async function pick(id) {
    const turned = T.sel !== id;
    T.sel = id; paintSel(); paintDetail(); if (turned) move(detailEl, { opacity: 0.25, transform: 'translateX(14px)' }, 190);
    if (!T.data.has(id)) { T.bad.delete(id); await read(id, N.NOW); if (T.sel === id) { paintList(); paintDetail(); } }
    checkOne(id);
  }
  const paintSel = () => listEl && [...listEl.children].forEach((n) => n.dataset.id && n.setAttribute('aria-selected', String(n.dataset.id === String(T.sel))));

  function sideBox(label, s, r) {
    return h('section.side', {}, h('header', {}, h('h3', {}, label), total(r)), h('div.tiles', {}, s.items.map((i) => tile(U.resolve(i))), s.robux ? h('div.robux', {}, h('b.tly-num', {}, L.full(s.robux)), 'Robux') : null, !s.items.length && !s.robux ? h('p.tly-dim', {}, 'Nothing on this side') : null), lines(r));
  }
  function paintDetail() {
    if (!detailEl) return;
    const x = T.rows.find((r) => r.id === T.sel), t = x && T.data.get(x.id), r = x && ev(x.id);
    detailEl.classList.toggle('open', !!x);
    if (!x) return put(detailEl, T.busy ? '' : empty('Pick a trade', 'Use J and K to move through the list.'));
    if (!t || !r) return put(detailEl, T.bad.has(x.id) ? empty('Couldn’t load this trade', 'Roblox didn’t send the offer.', btn('Try again', () => pick(x.id))) : loading('Loading the offer'));
    const open = T.type === 'inbound' || T.type === 'outbound', uid = x.user && x.user.id;
    put(detailEl, 
      h('div.dhead', {}, h('button.tly-btn.sq.back', { type: 'button', 'aria-label': 'Back to list', onclick: () => { T.sel = null; paintSel(); paintDetail(); } }, icon('list', 20)), S.settings.streamer ? null : U.img('User', uid), h('div', {}, h('h2', {}, S.settings.streamer ? U.who(x.user) : h('a', { href: `/users/${uid}/profile` }, U.who(x.user)), U.trader(uid, U.who(x.user))), h('span.tly-dim', { title: new Date(x.created).toLocaleString() }, `${L.ago(Date.parse(x.created))} at ${new Date(x.created).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}${open && x.expiration ? `, expires ${new Date(x.expiration).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}` : `, ${String(x.status || '').toLowerCase()}`}`)),
        h('div.tly-acts', {}, btn([icon('copy', 20), 'Proof'], () => proof({ ...t, id: x.id, at: Date.parse(x.created) || 0, status: x.status || t.status })), T.type === 'inbound' ? btn('Counter in builder', () => loadBuild({ user: uid, name: x.user && x.user.name, give: t.give.items, get: t.get.items })) : null, open ? btn([icon('out', 20), T.type === 'inbound' ? 'Answer on Roblox' : 'Manage on Roblox'], () => toRoblox(x.id), '.main') : null)),
      open ? (K.note = h('div.notes')) : null, U.pills(r), open ? (Q.node = h('section.checks', { 'aria-label': 'Before you answer' })) : null, h('div.sides', {}, sideBox(T.type === 'completed' ? 'You gave' : 'You give', t.give, r.give), sideBox(T.type === 'completed' ? 'You received' : 'You receive', t.get, r.get)), T.type === 'inbound' && uid ? (P.ideas = h('section.ideas', { hidden: true })) : null, uid ? person(uid) : null);
    paintNote(); paintChecks(); learn(x.id, paintChecks); study(x);
  }
  /* ---------- The person you're trading with ----------
     Their inventory is read once you've stopped on a trade, and kept for ten minutes. It answers two things: what it's worth, and whether there is a better trade in it. */
  const readTrader = (x) => study(x); // Old school's own window has a step of the same name
  const P = { inv: new Map(), ideas: null, worth: null, t: 0, found: new Map() }, TP = root.TallyPartner;
  function theirs(uid) {
    const k = String(uid), had = P.inv.get(k); if (had && Date.now() - had.at < 6e5) return had.job;
    const job = N.inventory(uid, { level: N.SEEN, pages: 12 }); job.catch((e) => { if (e.status !== 403) P.inv.delete(k); });
    if (P.inv.size > 40) P.inv.clear(); P.inv.set(k, { at: Date.now(), job }); return job;
  }
  function study(x) {
    clearTimeout(P.t); const uid = x.user && x.user.id; if (!uid) return;
    const on = () => opened && tab === 'trades' && (classic() ? TallyClassic.id === x.id : T.sel === x.id), go = async () => {
      if (!on()) return;
      let d; try { d = await theirs(uid); } catch (e) { if (on()) put(P.worth, e.status === 403 ? 'Their inventory is private, so be careful: Tally can’t check what they own.' : 'Their inventory couldn’t be loaded.'); return; }
      if (!on()) return;
      const l = d.items.map(U.resolve), v = L.sum(l, (e) => e.worth);
      if (P.worth) put(P.worth, l.length ? h('span', {}, 'Inventory ', h('b.tly-num', {}, `${d.more ? 'over ' : ''}${L.full(v)}`), ` value, ${L.full(l.length)} limiteds, RAP ${L.full(L.sum(l, (e) => e.rap))}`) : 'No limiteds in their inventory.');
      if (T.type === 'inbound') await counterIdeas(x, l, on);
    };
    if (P.inv.has(String(uid))) go(); else P.t = setTimeout(go, 650);
  }
  async function counterIdeas(x, items, on) {
    const t = T.data.get(x.id), r = ev(x.id), sig = `${S.dbAt}|${JSON.stringify(Q.R)}`; if (!t || !r || !Q.R || !t.give.items.length) return;
    let f = P.found.get(x.id);
    if (!f || f.sig !== sig) {
      const give = t.give.items.map(U.resolve), get = t.get.items.map(U.resolve), facts = new Map(Object.entries((await U.ask('factsSaved', { ids: [...new Set(items.map((e) => e.rid).filter(Boolean))] })) || {})), g = TP.counters({ db: S.db, give, get, theirs: items, R: Q.R, facts, pct: r.pct }); let s;
      for (let at = performance.now(); !(s = g.next()).done;) if (performance.now() - at > 6) { await new Promise((q) => setTimeout(q)); at = performance.now(); if (!on()) return; }
      f = { sig, l: s.value }; if (P.found.size > 200) P.found.clear(); P.found.set(x.id, f);
    }
    if (!on() || !P.ideas) return;
    const names = (l) => l.map((e) => e.name).join(' + ');
    P.ideas.hidden = !f.l.length; if (!f.l.length) return put(P.ideas);
    put(P.ideas, h('header', {}, h('h3', {}, 'Better counters from their items'), h('span.tly-dim', {}, 'Same items from you')), ...f.l.map((c) => h('button.idea', { type: 'button', title: 'Open this counter in the builder', onclick: () => { TallyClassic.close(); loadBuild({ user: x.user.id, name: x.user.name, give: t.give.items, get: c.get }); } },
      h('span.minis', {}, c.get.map((e) => U.img(e.type, e.id))), h('span.iname', {}, h('b', {}, names(c.get)), h('span.tly-dim', {}, `${c.kept ? (c.kept === c.get.length ? 'All from their offer' : `Keeps ${c.kept} of what they offered`) : 'New items'}. ${c.fit === 2 ? 'Fits your rules.' : 'Just outside your rules.'}`)), h('span.igain', {}, h('b.tly-num', { data: { v: c.diff > 0 ? 'up' : c.diff < 0 ? 'dn' : '' } }, L.signed(c.diff, L.full) || '0'), h('span.tly-num.tly-dim', {}, L.pctText(c.pct))))));
  }
  function person(uid) {
    const past = h('span.tly-dim', {}, 'Checking past trades…');
    TO.ended(me()).then(async (all) => {
      const l = all.filter((x) => x.user && x.user.id === uid), have = await N.saved(l.map((x) => x.id), me());
      const s = TP.report(l.map((x) => ({ status: x.status, r: have.get(x.id) && S.db ? TO.worthAt(S.db, have.get(x.id), K.hist, x.at) : null })), T.type === 'inbound' ? T.rows.filter((x) => x.user && x.user.id === uid).map((x) => ev(x.id)) : []);
      const bits = [['completed', 'completed'], ['declined', 'declined'], ['countered', 'countered'], ['expired', 'expired']].filter(([k]) => s[k]).map(([k, w]) => `${s[k]} ${w}`), p = (n) => `${Math.min(999, Math.round(Math.abs(n) * 10) / 10)}%`;
      put(past, s.total ? `With you before: ${bits.join(', ')}, last ${L.ago(l[0].at)}.` : 'No finished trades with them in your recent history.', s.known ? ` You came out ${s.diff >= 0 ? 'up' : 'down'} ${p(s.pct)} on the completed ones.` : '', s.offers > 1 ? ` Their ${s.offers} open offers usually leave you ${s.usual >= 0 ? 'up' : 'down'} ${p(s.usual)}.` : '');
    }).catch(() => put(past, 'Past trades couldn’t be loaded.'));
    P.worth = h('span.tly-dim.worth', {}, 'Checking their inventory…');
    return h('section.person', {}, h('h3', {}, 'About this trader'), P.worth, past, h('button.tly-btn.seepast', { type: 'button', onclick: () => { const x = T.rows.find((y) => y.user && y.user.id === uid); pastTrades({ user: uid, name: x ? U.who(x.user) : '' }); } }, icon('past', 18), 'See their past trades'), h('textarea', { rows: 2, maxlength: 400, placeholder: 'Private note: how they trade, what they’re after', 'aria-label': 'Private note about this trader', onchange: (e) => { const n = { ...S.notes }; if (e.target.value.trim()) n[uid] = e.target.value.trim(); else delete n[uid]; U.set('notes', n); } }, S.notes[uid] || ''));
  }
  function toRoblox(id, word) {
    if (word) sessionStorage.setItem('tallySay', word);
    if (T.type === 'inbound') sessionStorage.setItem('tallyOpen', id);
    const here = /\/trades\/?$/.test(location.pathname);
    close(!here);
    if (here) { root.TallyPage.scan(); root.TallyPage.hint(); } else location.assign('/trades');
  }

  /* ================= Builder ================= */
  const side = () => ({ src: 'all', items: null, picked: [], q: '', robux: 0, error: null });
  const B = { user: null, name: '', give: side(), get: side(), lo: 0, hi: 10, finds: null, max: 4 };
  let bEls = {};
  /* Have you already sent this person the same thing? */
  const pals = new Map();
  function sentBefore(user, name, give, get, then) {
    if (!user || !me()) return '';
    let p = pals.get(String(user));
    if (!p || Date.now() - p.at > 6e4) { const old = p; pals.set(String(user), p = { at: Date.now(), d: old && old.d }); TO.between(me(), user).then((d) => { p.d = d; p.then?.(); }, () => { p.at = 0; }); }
    p.then = then; // whoever drew last gets told
    if (!p.d) return '';
    const who = S.settings.streamer || !name ? 'them' : name, x = TO.repeat(p.d.list, give, get, S.db);
    return x ? TO.repeatText(x, who) : p.d.open ? `You have ${p.d.open} open ${p.d.open > 1 ? 'offers' : 'offer'} to ${who} already.` : '';
  }
  /* Your own inventory: the saved copy straight away, then a fresh one. */
  const cachedInv = async () => { const { inv } = await chrome.storage.local.get('inv'); return inv && inv.me === String(me()) ? inv : null; };
  let invJob = null;
  function myInv(part) {
    return invJob ??= N.inventory(me(), { part }).then(async (d) => {
      own(d.items.map(U.resolve));
      await chrome.storage.local.set({ inv: { me: String(me()), at: Date.now(), items: d.items, source: d.source } });
      return d;
    }).finally(() => { invJob = null; });
  }
  const fillPane = {};
  async function pull(which, uid) {
    const s = B[which];
    const run = s.run = {}, tidy = (l) => l.map(U.resolve).sort((a, b) => b.worth - a.worth), mine = which === 'give';
    Object.assign(s, { src: 'user', items: null, error: null, busy: true });
    if (mine) { const c = await cachedInv(); if (c) s.items = tidy(c.items); }
    paintPane(which);
    try {
      const d = mine ? await myInv((l) => { if (s.run === run && !s.items) { s.items = tidy(l); paintPane(which); } }) : await N.inventory(uid, { part: (l) => { if (s.run === run) { s.items = tidy(l); fillPane[which]?.(); } } });
      if (s.run !== run) return; // someone else was loaded meanwhile
      s.items = tidy(d.items); s.src = 'user';
    } catch (e) { if (s.run !== run) return; if (!s.items || !mine) s.error = e; }
    s.busy = false;
    paintPane(which);
  }
  /* Opens Roblox's own trade window in a new tab, where page.js selects these items. Sending stays with you. */
  async function openTrade({ user, give, get, robux = [0, 0] }) {
    const slim = (l) => l.map((e) => ({ rid: e.rid, name: e.name })), k = `plan:${user}`;
    await chrome.storage.local.set({ [k]: { at: Date.now(), give: slim(give), get: slim(get), robux } });
    if (!window.open(`/users/${user}/trade`, '_blank')) location.assign(`/users/${user}/trade`);
  }
  async function loadBuild(o = {}) {
    tab = 'build';
    if (o.give) { B.give.picked = o.give.map(U.resolve); B.get.picked = o.get.map(U.resolve); B.give.robux = B.get.robux = 0; }
    else if (o.user && String(o.user) !== String(B.user)) { B.get.picked = []; }
    if (o.user) { B.user = String(o.user); B.name = o.name || B.name; if (!o.name) N.call(`https://users.roblox.com/v1/users/${o.user}`).then((u) => { B.name = u.name; paintWho(); }, () => {}); }
    B.finds = null; render();
    if (me() && !B.give.items) pull('give', me());
    if (o.user) { paintWho(); pull('get', o.user); }
  }
  function build() {
    bEls = { give: h('div.pane'), get: h('div.pane'), mid: h('div.mid'), who: h('div.bwho'), best: h('section.finder.bestpick'), find: h('section.finder') };
    paintWho(); ['give', 'get'].forEach(paintPane); paintMid();
    if (me() && !B.give.items && !B.give.error && B.give.src === 'all' && !B.give.asked) { B.give.asked = true; pull('give', me()); }
    return h('div.builder', {}, bEls.give, bEls.mid, bEls.get);
  }
  function paintWho() {
    if (!bEls.who) return;
    const go_ = h('button.tly-btn', { type: 'submit' }, 'Load'), input = h('input', { type: 'text', placeholder: 'Roblox username', 'aria-label': 'Trade partner’s username', value: S.settings.streamer && B.user ? '' : B.name, autocomplete: 'off', spellcheck: 'false' });
    put(bEls.who, h('form', { onsubmit: async (e) => {
      e.preventDefault(); const v = input.value.trim(); if (!v) return;
      go_.disabled = true; go_.textContent = 'Loading…';
      try { const u = await N.userByName(v); if (!u) return say(`No Roblox player called ${v}.`); B.name = u.name; loadBuild({ user: u.id, name: u.name }); } catch (err) { say(problem(err)); } finally { go_.disabled = false; go_.textContent = 'Load'; }
    } }, input, go_), B.user ? h('button.tly-btn', { type: 'button', title: 'Trades they’ve completed with anyone', onclick: () => pastTrades({ user: B.user, name: B.name }) }, icon('past', 18), 'Past trades') : null);
  }
  /* Small button on an item for its past trades. */
  const pastBtn = (e) => (e.type !== 'Bundle' && /^\d+$/.test(e.id) ? h('button.tly-btn.sq.pastb', { type: 'button', title: 'Past trades and owners', 'aria-label': `Past trades and owners of ${e.name}`, onclick: (ev) => { ev.stopPropagation(); pastTrades({ item: e.id, copy: e.inst, name: e.name }); } }, icon('past', 20)) : null);
  let every = { at: 0, l: [] };
  const limiteds = () => { if (every.at !== S.dbAt) every = { at: S.dbAt, l: Object.values(S.db.items).map((i) => U.resolve({ id: i.id, name: i.name, type: i.bundle ? 'Bundle' : 'Asset' })).sort((a, b) => b.worth - a.worth) }; return every.l; };
  const markPane = (which) => bEls[which]?.querySelectorAll('.tiles > .tly-tile').forEach((n) => n.setAttribute('aria-pressed', String(inUse(B[which], n.tlyItem))));
  const inUse = (s, e) => s.picked.some((p) => (e.inst ? p.inst === e.inst : false));
  function paintPane(which) {
    const el = bEls[which], s = B[which]; if (!el) return;
    const mine = which === 'give', uid = mine ? me() : B.user;
    const grid = h('div.tiles');
    const fill = () => {
      const q = L.norm(s.q), all = s.src === 'all' ? limiteds() : s.items;
      if (s.src === 'user' && s.error) return put(grid, empty('Couldn’t load items', problem(s.error), btn('Try again', () => pull(which, uid)), btn('Use all limiteds', () => { s.src = 'all'; paintPane(which); })));
      if (!all) return put(grid, loading('Loading items'));
      const l = all.filter((e) => !q || L.norm(e.name).includes(q) || L.norm(e.acr) === q);
      put(grid, ...(l.length ? l.slice(0, 90).map((e) => tile(e, { on: inUse(s, e), onclick: () => add(which, e) })) : [empty('No items', q ? 'Nothing matches that search.' : 'This inventory has no tradable limiteds.')]), l.length > 90 ? h('p.tly-dim.fullrow', {}, `Showing 90 of ${L.full(l.length)}. Search to narrow it down.`) : '', s.src === 'user' && s.busy ? h('p.tly-dim.fullrow', { role: 'status' }, 'Still loading…') : '');
    };
    fillPane[which] = fill;
    if (mine && bEls.mid.firstChild) paintMid();
    put(el, h('header', {}, h('h3', {}, mine ? 'Your side' : 'Their side'), seg([['user', mine ? 'My items' : 'Their items'], ['all', 'All limiteds']], s.src, (v) => { if (v === 'user' && !uid) return say(mine ? 'Sign in to Roblox to load your items.' : 'Enter a username first.'); s.src = v; if (v === 'user' && !s.items) pull(which, uid); else paintPane(which); }, 'Item source')), mine ? null : bEls.who, mine ? null : bEls.best, search('Search name or acronym', s.q, (v) => { s.q = v; fill(); }), mine ? bEls.find : null, grid);
    fill(); if (!mine) paintBest();
  }
  function add(which, e) {
    const s = B[which], at = e.inst ? s.picked.findIndex((p) => p.inst === e.inst) : -1;
    if (at >= 0) s.picked.splice(at, 1); else if (s.picked.length >= B.max) return say(`Roblox allows ${B.max} items per side.`); else s.picked.push(e);
    B.finds = null; paintMid(); markPane(which);
  }
  /* ---------- Best combination of theirs for what you give ---------- */
  const TI = root.TallyIdeas, offerSig = () => JSON.stringify([B.user, ...[B.give, B.get].map((s) => [s.robux, s.picked.map((e) => e.inst || e.rid)])]);
  /* Their items when a player is loaded, otherwise every limited. */
  const bestFrom = () => (B.get.src === 'user' && B.user && B.get.items ? B.get.items : limiteds());
  function paintBest() {
    const el = bEls.best; if (!el) return;
    const A = B.auto, on = A && !A.busy && A.sig === offerSig(), x = on && A.list[A.at], whose = B.get.src === 'user' && B.user ? 'their items' : 'all limiteds';
    const p = (n) => `${Math.round(Math.abs(n) * 10) / 10}%`, deal = (j) => `${{ upgrade: 'Upgrade', downgrade: 'Downgrade', equal: 'Even trade' }[j.kind]}, ${j.give.length} for ${j.get.length}: ${L.signed(j.diff, L.full)} value (${L.pctText(j.pct)}).`;
    const note = (j) => (j.fit === 2 ? 'Fits your trade rules.' : j.misses.some((m) => m.k === 'two') ? 'Your rules have 2-for-1 upgrades turned off.' : j.fit === 1 ? 'Just outside your trade rules.' : A.any ? 'Everything else is ruled out by your trade rules, so check these items first.' : 'Nothing fits your trade rules, so this is the closest.');
    const none = () => (A.G > A.top ? `Their best ${B.max} items come to ${L.full(A.top)}. That’s too far below your ${L.full(A.G)}.` : A.least > A.G ? `Their cheapest item is ${L.full(A.least)}. That’s more than your ${L.full(A.G)}.` : `None of ${whose} add up close to your ${L.full(A.G)}.`) + (A.why.hold ? ` ${A.why.hold} on hold.` : '');
    const n = B.give.picked.length, text = A && A.busy ? `Looking through ${whose}…` : x ? `${deal(x)} ${note(x)}${A.checking ? ' Checking sales…' : A.known(x) ? '' : ' Sales not checked yet.'}` : on ? none()
      : !n ? 'Add what you give, then Tally finds the most profitable return' : `${n > 1 ? 'Best upgrade' : 'Best downgrade'} for what you give, from ${whose}`;
    put(el, h('div.row', {}, h('span', { role: 'status' }, text), btn([icon('bulb', 20), A && A.busy ? 'Finding…' : x && A.list.length > 1 ? `Next best (${A.at + 1} of ${A.list.length})` : 'Best combination'], best, '', { disabled: !!(A && A.busy), title: 'Finds the most profitable items to get for what you give' })));
  }
  /* What Tally picked may be swapped by its next pick. What you picked yourself always stays. */
  const yours = () => B.get.picked.filter((e) => !(B.chosen && B.chosen.has(e.inst || e.rid)));
  function useBest(A) { const kept = new Set(A.locked.map((e) => e.inst || e.rid)); B.get.picked = [...A.list[A.at].get]; B.chosen = new Set(B.get.picked.map((e) => e.inst || e.rid).filter((k) => !kept.has(k))); A.sig = offerSig(); B.finds = null; paintMid(); markPane('get'); }
  async function best() {
    if (!B.give.picked.length) return say('Add what you give first. Tally then finds the best items for it.');
    let A = B.auto;
    if (A && !A.busy && A.sig === offerSig() && A.list.length) { if (A.list.length < 2) return say('That’s the only combination that comes close.'); A.checking = false; A.at = (A.at + 1) % A.list.length; return useBest(A); }
    if (yours().length >= B.max) return say('Their side is full. Take something out first, or clear it.');
    // A name was typed but not loaded yet: load it first.
    const form = bEls.who.querySelector('form'), name = form && form.querySelector('input').value.trim();
    A = B.auto = { busy: true, list: [], at: 0, why: {} }; paintBest();
    try {
      if (name && name.toLowerCase() !== String(B.name || '').toLowerCase()) { const was = B.get.run; form.requestSubmit(); for (let i = 0; i < 50 && B.get.run === was; i++) await new Promise((q) => setTimeout(q, 100)); if (B.get.run === was) return; }
      for (let i = 0; i < 200 && B.get.src === 'user' && B.user && B.get.busy; i++) await new Promise((q) => setTimeout(q, 100));
      if (B.auto !== A) return;
      if (B.get.src === 'user' && B.user && B.get.error) say('Their items couldn’t be loaded, so these come from all limiteds.');
      let from = offerSig(); const ok = () => B.auto === A && offerSig() === from && !A.at;
      const R = TI.readRules((await chrome.storage.local.get('rules')).rules) || TI.RULES, items = bestFrom(), give = [...B.give.picked], locked = A.locked = yours(), tot = U.evalSides({ items: give, robux: B.give.robux }, { items: locked, robux: B.get.robux });
      A.G = tot.give.value; if (!A.G) return say('What you give has no value on Rolimons, so there’s nothing to match.');
      const extra = [A.G - L.sum(give, (e) => e.worth), tot.get.value - L.sum(locked, (e) => e.worth)], facts = new Map(Object.entries((await U.ask('factsSaved', { ids: [...new Set(items.map((e) => e.rid).filter(Boolean))] })) || {})), tried = new Set();
      A.known = (x) => x.get.every((e) => facts.has(e.rid));
      const search = async () => {
        const g = TI.fit({ db: S.db, give, items, locked, R, facts, extra, max: B.max }); let r;
        for (let t = performance.now(); !(r = g.next()).done;) if (performance.now() - t > 6) { await new Promise((q) => setTimeout(q)); t = performance.now(); if (!ok()) return false; }
        if (!ok()) return false;
        Object.assign(A, { list: r.value.list, why: r.value.why, any: r.value.any, top: r.value.best, least: r.value.least, busy: false, sig: from });
        if (A.list.length) { useBest(A); from = A.sig; } else paintBest();
        return A.list.length > 0;
      };
      // Shown at once. The first pick's sales are then checked, and if it sells too slowly the next one takes its place.
      A.checking = true;
      for (let round = 0; round < 5 && await search(); round++) {
        const need = [...new Set(A.list[0].get.map((e) => e.rid))].filter((i) => i && !facts.has(i) && !tried.has(i));
        if (!need.length) break;
        let stop = false;
        for (const id of need) { tried.add(id); const f = await U.ask('facts', { id }); if (!ok()) return; if (f && f.f) facts.set(id, f.f); else if (f && f.busy) { stop = true; break; } }
        if (stop) break;
      }
    } catch (e) { say(problem(e)); } finally { A.checking = false; if (B.auto === A && A.busy) B.auto = null; paintBest(); }
  }
  function paintMid() {
    const el = bEls.mid; if (!el) return;
    const r = U.evalSides({ items: B.give.picked, robux: B.give.robux }, { items: B.get.picked, robux: B.get.robux });
    const slots = (which, label) => h('section.slots', {}, h('header', {}, h('h3', {}, label), h('label.rbx', {}, 'Robux', h('input', { type: 'number', min: 0, value: B[which].robux ? String(B[which].robux) : '', placeholder: '0', onchange: (e) => { B[which].robux = Math.max(0, Math.floor(Number(e.target.value) || 0)); paintMid(); } })), total(r[which])),
      h('div.four', {}, B[which].picked.map((e, i) => tile(e, { onclick: () => { B[which].picked.splice(i, 1); B.finds = null; paintMid(); markPane(which); }, extra: h('span.rm', {}, icon('x', 16)) })), Array.from({ length: Math.max(0, B.max - B[which].picked.length) }, () => h('span.slot', {}, icon('build', 22)))));
    const n = (k, l) => h('input.n', { type: 'number', value: String(B[k]), 'aria-label': l, onchange: (e) => { B[k] = Number(e.target.value) || 0; if (B.lo > B.hi) [B.lo, B.hi] = [B.hi, B.lo]; B.finds = null; paintMid(); } });
    const canFind = B.get.picked.length && B.give.items;
    const t = { id: 'offer', give: { items: B.give.picked, robux: B.give.robux }, get: { items: B.get.picked, robux: B.get.robux, user: { name: B.name } } };
    put(el, slots('give', 'You give'), slots('get', 'You receive'),
      h('div.strip', {}, r.verdict === 'empty' ? h('p.tly-dim', {}, 'Click items below to add them. Click one again to take it out.') : U.pills(r), h('div.tly-acts', {}, B.user && me() ? btn([icon('out', 20), 'Open on Roblox'], () => openTrade({ user: B.user, give: B.give.picked, get: B.get.picked, robux: [B.give.robux, B.get.robux] }), '.main', { title: 'Opens a trade with both sides selected. You press Send.', disabled: !B.give.picked.length && !B.get.picked.length }) : null, btn([icon('copy', 20), 'Proof'], () => proof(t), '', { disabled: r.verdict === 'empty' }), btn('Clear', () => { for (const s of [B.give, B.get]) { s.picked = []; s.robux = 0; } B.finds = null; paintMid(); markPane('give'); markPane('get'); }))));
    const before = B.user && sentBefore(B.user, B.name, B.give.picked, B.get.picked, () => { if (bEls.mid === el && el.isConnected) paintBefore(); });
    const note = h('p.snote.before', { role: 'status', hidden: !before }, icon('warn', 20), h('span', {}, before || '')); el.append(note);
    const paintBefore = () => { const t = sentBefore(B.user, B.name, B.give.picked, B.get.picked, () => {}); note.hidden = !t; note.lastChild.textContent = t; };
    paintBest();
    if (!B.give.items) return put(bEls.find);
    put(bEls.find, h('div.row', { title: 'Pick what you want from them first. Tally then finds items of yours that add up to it.' }, h('span', {}, 'Match their side, overpaying'), n('lo', 'Lowest overpay percent'), h('span', {}, 'to'), h('span.pct', {}, n('hi', 'Highest overpay percent'), '%'), btn('Find offers', () => {
        const pool = B.give.items.filter((e) => !S.keep.includes(e.rid) && !e.hold && !B.get.picked.some((p) => p.rid === e.rid));
        B.finds = L.suggest(pool, r.get.value, { lo: B.lo, hi: B.hi, max: B.max }); paintMid();
      }, '', { disabled: !canFind })),
      B.finds ? (B.finds.length ? h('div.finds', {}, B.finds.map((f) => h('button.find', { type: 'button', onclick: () => { B.give.picked = [...f.items]; paintMid(); markPane('give'); } }, h('span.minis', {}, f.items.map((i) => U.img(i.type, i.id))), h('span', {}, f.items.map((i) => i.acr || i.name).join(' + ')), num(L.pctText(f.pct))))) : h('p.tly-dim', {}, 'Nothing you own adds up to that range. Widen it, or unmark items you’re keeping.')) : null);
  }

  /* ================= Inventory ================= */
  const I = { sort: 'worth', items: null, error: null, q: '', show: 'all', source: '' };
  function own(l) { const ids = [...new Set(l.map((e) => e.rid).filter(Boolean))]; U.set('owned', ids); }
  async function loadInv() {
    const c = I.items ? null : await cachedInv();
    if (c) Object.assign(I, { items: c.items, source: c.source });
    I.error = null; I.busy = true;
    I.history = ((await chrome.storage.local.get('history')).history || {})[me()] || []; render('inventory');
    try {
      const d = await myInv(I.items ? null : (l, source) => { I.items = l; I.source = source; render('inventory'); });
      I.items = d.items; I.source = d.source;
      const es = d.items.map(U.resolve), all = (await chrome.storage.local.get('history')).history || {}, k = me(), day = new Date().toLocaleDateString('en-CA');
      if (es.length) { all[k] = [...(all[k] || []).filter((x) => x.d !== day), { d: day, v: L.sum(es, (e) => e.worth), r: L.sum(es, (e) => e.rap) }].slice(-730); await chrome.storage.local.set({ history: all }); }
      I.history = all[k] || [];
    } catch (e) { if (I.items) say(problem(e)); else I.error = e; }
    I.busy = false; render('inventory');
  }
  function inventory() {
    if (!me()) return empty('Sign in to see your inventory', 'Tally reads it straight from Roblox. Nothing leaves your browser.');
    if (I.error) return empty('Couldn’t load your inventory', problem(I.error), btn('Try again', loadInv));
    if (!I.items) { if (!I.asked) { I.asked = true; queueMicrotask(loadInv); } return loading('Counting your limiteds'); }
    const es = I.items.map(U.resolve), v = L.sum(es, (e) => e.worth), rap = L.sum(es, (e) => e.rap);
    const hot = L.sum(es.filter((e) => e.demand >= 3), (e) => e.worth), hist = I.history || [];
    const base = hist.length > 1 ? hist[Math.max(0, hist.length - 8)] : null, delta = base ? v - base.v : 0;
    const well = TP.health({ items: es, facts: I.facts, way: U.way });
    if (!I.factsAt || Date.now() - I.factsAt > 3e5) { I.factsAt = Date.now(); U.ask('factsSaved', { ids: [...new Set(es.map((e) => e.rid).filter(Boolean))] }).then((d) => { const n = Object.keys(d || {}).length; if (n && n !== (I.facts || new Map()).size) { I.facts = new Map(Object.entries(d)); render('inventory'); } }); }
    const stack = new Map(); for (const e of es) { const k = `${e.rid || e.name}${e.hold ? `|${e.inst}` : ''}`; if (stack.has(k)) stack.get(k).n++; else stack.set(k, { e, n: 1 }); }
    const grid = h('div.tiles.big');
    const fill = () => {
      const q = L.norm(I.q), wants = I.show === 'want';
      let l = wants ? S.want.filter((id) => S.db.items[id]).map((id) => ({ e: U.resolve({ id }), n: 1 })) : [...stack.values()].filter(({ e }) => I.show === 'all' || (I.show === 'keep' ? S.keep.includes(e.rid) : I.show === 'up' ? /up$/.test(U.way(e)) : I.show === 'down' ? /down$/.test(U.way(e)) : I.show === 'hold' ? e.hold : well && well.is[I.show] ? well.is[I.show](e) : e.projected));
      l = l.filter(({ e }) => !q || L.norm(e.name).includes(q) || L.norm(e.acr) === q).sort((a, b) => (I.sort === 'name' ? a.e.name.localeCompare(b.e.name) : (b.e[I.sort] ?? -1) - (a.e[I.sort] ?? -1) || b.e.worth - a.e.worth));
      if (wants && q) { const has = new Set(l.map((x) => x.e.rid)); l.push(...Object.values(S.db.items).filter((i) => !has.has(i.id) && (L.norm(i.name).includes(q) || L.norm(i.acr) === q)).slice(0, 24).map((i) => ({ e: U.resolve({ id: i.id }), n: 1 }))); }
      const mark = (list, e, on, ic) => h('button.tly-btn.sq', { type: 'button', title: on, 'aria-label': `${on}: ${e.name}`, 'aria-pressed': String(S[list].includes(e.rid)), onclick: () => U.toggleIn(list, e.rid) }, icon(ic, 20));
      put(grid, ...(l.length ? l.map(({ e, n }) => tile(e, { count: n, extra: e.rid ? h('span.marks', {}, mark('keep', e, 'Not for trade', 'lock'), mark('want', e, 'Want', 'heart'), pastBtn(e)) : null })) : [empty(wants ? 'Your want list is empty' : 'Nothing here', wants ? 'Search for any limited above, then tap the heart.' : 'No items match this view.')]));
    };
    fill();
    const fit = !well ? null : h('section.fit', {}, h('div.fscore', {}, h('span.tly-dim', {}, 'Inventory health'), h('b.tly-num', {}, String(well.score), h('small', {}, ' / 100')), h('span.meter', { 'aria-hidden': 'true' }, h('i', { style: { width: `${well.score}%` }, data: { v: well.score >= 75 ? 'good' : well.score >= 50 ? 'mid' : 'low' } }))),
      h('div.frows', {}, well.rows.length ? well.rows.slice(0, 4).map((x) => { const pc = `${x.share < 1 ? 'under 1' : Math.round(x.share)}%`; return x.k === 'top' ? h('p', {}, h('span', {}, `${x.text} is ${pc} of your value`), h('span.tly-dim', {}, 'A lot riding on one item')) : h('button', { type: 'button', 'aria-pressed': String(I.show === x.k), onclick: () => { I.show = I.show === x.k ? 'all' : x.k; render('inventory'); } }, h('span', {}, `${L.full(x.n)} ${x.text}`), h('span.tly-num.tly-dim', {}, `${pc} of your value`)); }) : h('p', {}, h('span', {}, 'Nothing is weighing it down right now.'))));
    return h('div.page', {}, h('div.totals', {}, h('div', {}, h('span.tly-dim', {}, I.busy ? 'Total value, updating…' : 'Total value'), h('div.huge', {}, num(L.full(v))), delta ? h(`span.tly-num${delta > 0 ? '.up' : '.dn'}`, {}, `${L.signed(delta, L.full)} since ${new Date(`${base.d}T12:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`) : h('span.tly-dim', {}, 'Your history starts today and fills in daily.'), h('button.tly-btn.casebtn', { type: 'button', onpointerenter: () => root.TallyCase.warm(), onfocus: () => root.TallyCase.warm(), onclick: () => root.TallyCase.open(shadow.querySelector('.desk'), { me: me(), items: es }) }, icon('gem', 18), 'Display case')),
      h('div.tly-stats', {}, [['RAP', L.full(rap)], ['Limiteds', L.full(es.length)], ['In high demand', v ? `${Math.round((hot / v) * 100)}%` : '–']].map(([k, x]) => h('div.tly-stat', {}, h('span.tly-dim', {}, k), num(x)))), hist.length > 1 ? h('div.hist', {}, U.chart(hist.map((x) => ({ t: Date.parse(x.d), v: x.v })), 0, { w: 460, height: 90 })) : null), fit,
      h('div.bar2', {}, seg([['all', 'All'], ['keep', 'Not for trade'], ['up', 'Rising'], ['down', 'Lowering'], ['proj', 'Projected'], ...(I.show === 'hold' || es.some((e) => e.hold) ? [['hold', 'On hold']] : []), ...({ weak: [['weak', 'Low demand']], slow: [['slow', 'Slow selling']], bare: [['bare', 'No set value']] }[I.show] || []), ['want', 'Want list']], I.show, (x) => { I.show = x; render('inventory'); }, 'View'), search(I.show === 'want' ? 'Search every limited' : 'Search your items', I.q, (x) => { I.q = x; fill(); }), select([['worth', 'Highest value'], ['rap', 'Highest RAP'], ['demand', 'Most demand'], ['name', 'Name']], I.sort, (x) => { I.sort = x; fill(); }, 'Sort items'), h('button.tly-btn.sq', { type: 'button', 'aria-label': 'Reload inventory', title: 'Reload', onclick: loadInv }, icon('refresh', 20))),
      I.source === 'inventory' ? h('p.tly-dim', {}, 'Roblox’s tradable list came back empty, so this uses your full inventory. Some items may not be tradable yet.') : null, grid);
  }

  /* ================= Market ================= */
  const M = { mine: false, ads: null, error: null, all: false, at: 0, show: 'signals', q: '' };
  async function loadAds() {
    M.at = Date.now(); const [d, o] = await Promise.all([U.ask('ads'), chrome.storage.local.get('owned')]);
    M.error = !d || !d.ok; M.own = o.owned || []; if (d && d.list) M.ads = d.list; if (M.show === 'ads') M.redraw?.();
  }
  /* The bar on top stays put, so typing never loses its place. */
  function market() {
    const body_ = h('div.mbody'), extra = h('div.mtools');
    const tools = () => put(extra, ...(M.show === 'signals' ? TallyMarket.tools({ seg, select, redraw: tools }) : []));
    const fill = () => { tools(); put(body_, M.show === 'signals' ? TallyMarket.view({ me, btn, empty, q: M.q, isOpen: () => opened && tab === 'market' && M.show === 'signals' }) : M.show === 'ads' ? adsView() : M.show === 'proofs' ? root.TallyProofs.view({ me, q: M.q, seg, select, empty, btn, proof, clear: () => { M.q = ''; const i = bar.querySelector('input'); if (i) i.value = ''; } }) : TallyLive.view(M.show, { q: M.q, seg, select, empty, btn, past: pastTrades })); };
    const top = () => seg([['signals', 'Signals'], ['busy', 'Busiest'], ['live', 'Live trades'], ['proofs', 'Proofs'], ['ads', 'Ads and changes']], M.show, (v) => { M.show = v; const n = top(); bar.firstChild.replaceWith(n); fill(); }, 'Market');
    const bar = h('div.bar2.mbar', {}, top(), search('Search every limited by name, acronym or ID', M.q, (v) => { M.q = v; if (M.show === 'signals') TallyMarket.find(v); else fill(); }), extra);
    M.redraw = () => { if (bar.isConnected && M.show === 'ads') fill(); };
    fill(); return h('div.page', {}, bar, body_);
  }
  function adsView() {
    const find = L.norm(M.q), named = (e) => !find || L.norm(e.name).includes(find) || L.norm(e.acr) === find;
    if (Date.now() - M.at > 60e3) queueMicrotask(loadAds);
    const care = new Set([...(M.own || []), ...S.want]), ch = S.changes.filter((c) => S.db.items[c.id] && (!M.mine || care.has(c.id)) && named(S.db.items[c.id])).slice(0, 80);
    const word = (c) => c.f === 'value' ? [h('span.tly-num', {}, `${c.from ? L.short(c.from) : 'Unset'} to ${c.to ? L.short(c.to) : 'unset'}`), c.from && c.to ? num(L.pctText((c.to / c.from - 1) * 100), c.to > c.from ? '.up' : '.dn') : null] : c.f === 'demand' ? [`Demand: ${L.DEMAND[c.from] || 'unrated'} to ${L.DEMAND[c.to] || 'unrated'}`] : c.f === 'projected' ? [c.to ? 'Marked projected' : 'No longer projected'] : ['New limited'];
    const ads = M.ads ? L.matchAds(M.ads, S.db, { own: M.own, want: S.want, self: me() }) : null, hits = ads && ads.filter((a) => a.score), l = ads && (M.all || find ? ads : hits).filter((a) => !find || [...a.offer, ...a.request].some(named)).slice(0, 40);
    const items = (a, tags, rbx) => h('span.minis', {}, a.map((e) => { const n = h('span.mini', {}, U.img(e.type, e.id)); H.attach(n, () => e); return n; }), rbx ? h('em.tly-num', {}, `+${L.short(rbx)}`) : null, tags ? tags.map((t) => h('em', {}, t)) : null);
    const half = (t, l, tags, rbx) => h('div.aline', {}, h('span.ahalf', {}, h('span.tly-dim', {}, t), l.length ? num(L.short(L.sum(l, (e) => e.worth) + (rbx || 0))) : null), items(l, tags, rbx));
    return h('div.two.mads', {}, h('section', {}, h('div.sh', {}, h('h3', {}, 'Trade ads for you'), seg([[false, 'Matches'], [true, 'All recent']], M.all, (v) => { M.all = v; M.redraw?.(); }, 'Ads'), h('button.tly-btn.sq', { type: 'button', 'aria-label': 'Reload ads', title: 'Reload', onclick: loadAds }, icon('refresh', 20))),
      M.error && !M.ads ? empty('Ads didn’t load', 'Rolimons didn’t answer.', btn('Try again', loadAds)) : !ads ? loading('Reading recent ads') : l.length ? h('div.ads', {}, l.map((a) => h('article.ad', {}, h('div.ahead', {}, h('b', {}, S.settings.streamer ? 'Hidden trader' : a.name), h('span.tly-dim', {}, L.ago(a.t)), h('button.tly-btn', { type: 'button', onclick: () => loadBuild({ user: a.userId, name: a.name }) }, 'Build offer')), h('div.adeal', {}, half('Offers', a.offer, null, a.robux), icon('to', 20), half('Wants', a.request, a.tags)), a.score ? h('p.hit', {}, [a.fits.length ? `Wants ${a.fits.map((i) => S.db.items[i]?.name).join(', ')}, which you own.` : '', a.hits.length ? `Offers ${a.hits.map((i) => S.db.items[i]?.name).join(', ')} from your want list.` : ''].filter(Boolean).join(' ')) : null)))
        : find ? empty('No recent ad has that item', 'Rolimons only shows the latest ads, so try again in a few minutes.') : empty('No matches right now', M.own && M.own.length ? 'None of the latest Rolimons ads want your items or offer something you want.' : 'Open Inventory once so Tally knows what you own, or add items to your want list.', btn('See all recent ads', () => { M.all = true; M.redraw?.(); }))),
    h('section', {}, h('div.sh', {}, h('h3', {}, 'Value changes'), seg([[false, 'All'], [true, 'My items']], M.mine, (v) => { M.mine = v; M.redraw?.(); }, 'Changes')), ch.length ? h('div.chs', {}, ch.map((c) => { const e = U.resolve({ id: c.id }); const n = h('a.ch', { href: U.roli({ rid: c.id }), target: '_blank', rel: 'noopener' }, U.img(S.db.items[c.id].bundle ? 'Bundle' : 'Asset', S.db.items[c.id].bundle || c.id), h('span', {}, h('b', {}, e.name), h('span.chw', {}, word(c))), h('span.tly-dim', {}, L.ago(c.t))); H.attach(n, () => e); return n; })) : find ? empty('No recent change for that item') : empty('No changes yet', M.mine ? 'Nothing you own or want has changed recently.' : 'Tally checks Rolimons every 5 minutes and logs each value, demand and projected change here.')));
  }

  /* ================= Settings ================= */
  async function testAlert(kind) {
    const r = await U.ask('testAlert', { kind });
    if (!r || !r.ok) return say('Chrome is blocking alerts from Tally. Allow them in Chrome’s settings.');
    say({ played: 'Sent, and the sound played. Heard nothing? Check that Chrome isn’t turned down in Windows’ volume mixer.', failed: `Sent, but Tally’s sound couldn’t play, so Chrome used its own. ${r.why || ''}`, none: 'Sent. Its sound is set to “No sound”, just below.', chrome: 'Sent with Chrome’s own sound. Windows can mute that one in Settings, Notifications.' }[r.sound]);
  }
  /* Alert sounds: built in, or your own files. Files stay in this browser. */
  const BUILT = [['chime', 'Chime'], ['coin', 'Coin'], ['pop', 'Pop'], ['bell', 'Bell'], ['knock', 'Knock'], ['win', 'Fanfare'], ['chrome', 'Chrome’s own sound'], ['none', 'No sound']];
  let mySounds = [];
  chrome.storage.local.get('sounds').then((d) => { mySounds = d.sounds || []; });
  const hear = (name) => { if (name === 'none') return; if (name === 'chrome') return say('Chrome plays its own sound with the alert. Use the test buttons above to hear it.'); U.ask('sound', { name, volume: S.settings.soundVolume }).then((r) => { if (!r || !r.ok) say(`That sound couldn’t be played. ${(r && r.error) || ''}`); }); };
  async function addSound(e) {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    if (f.size > 3e6) return say('That file is over 3 MB. Pick a shorter one.');
    const buf = await f.arrayBuffer();
    try { const c = new OfflineAudioContext(1, 1, 44100); await c.decodeAudioData(buf.slice(0)); } catch { return say('Chrome can’t play that file. Try an MP3, WAV or OGG.'); }
    const data = await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(f); });
    const x = { id: Date.now().toString(36), name: f.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'My sound', data };
    mySounds = [...mySounds, x]; await U.set('sounds', mySounds);
    await U.setting('soundTrade', `my:${x.id}`); render('settings'); hear(`my:${x.id}`); say(`${x.name} is now your new trade sound.`);
  }
  async function dropSound(x) {
    mySounds = mySounds.filter((y) => y !== x); await U.set('sounds', mySounds);
    for (const [k, d] of [['soundTrade', 'chime'], ['soundDone', 'win'], ['soundOther', 'pop']]) if (S.settings[k] === `my:${x.id}`) await U.setting(k, d);
    render('settings');
  }
  function sounds() {
    const s = S.settings, row = (k, t) => h('div.set', {}, h('b', {}, t), h('select', { 'aria-label': `Sound for ${t.toLowerCase()}`, onchange: (e) => { U.setting(k, e.target.value); hear(e.target.value); } }, [...mySounds.map((x) => [`my:${x.id}`, x.name]), ...BUILT].map(([v, n]) => h('option', { value: v, selected: v === s[k] }, n))), h('button.tly-btn', { type: 'button', 'aria-label': `Play the sound for ${t.toLowerCase()}`, onclick: () => hear(S.settings[k]) }, 'Play'));
    return h('section.group', {}, h('h3', {}, 'Alert sounds'), row('soundTrade', 'New trades'), row('soundDone', 'Completed trades'), row('soundOther', 'Value changes and the rest'),
      h('label.set', {}, h('b', {}, 'Volume'), h('input', { type: 'range', min: 0.05, max: 1, step: 0.05, value: String(s.soundVolume), 'aria-label': 'Alert volume', onchange: (e) => { U.setting('soundVolume', Number(e.target.value)); hear(S.settings.soundTrade); } })),
      h('div.set', {}, h('span', {}, h('b', {}, 'My sounds'), h('span.tly-dim', {}, 'MP3, WAV or OGG up to 3 MB. The first 10 seconds play. Files stay in this browser.')), h('label.tly-btn', { tabindex: 0 }, 'Add a sound', h('input.addsnd', { type: 'file', accept: 'audio/*', hidden: true, onchange: addSound }))),
      mySounds.map((x) => h('div.set', {}, h('b', {}, x.name), h('button.tly-btn', { type: 'button', onclick: () => hear(`my:${x.id}`) }, 'Play'), h('button.tly-btn.sq', { type: 'button', title: 'Remove', 'aria-label': `Remove ${x.name}`, onclick: () => dropSound(x) }, icon('trash', 18)))));
  }
  /* Alerts for items you pick. Which way the number has to move follows from where the item is now. */
  const AL = { q: '', id: null, f: 'value', to: '', err: '' };
  function itemAlerts() {
    const box = h('div.ialerts'), draw = () => {
      const q = L.norm(AL.q), it = AL.id && S.db.items[AL.id], num_ = AL.f === 'value' || AL.f === 'rap';
      const found = h('div.ifound'), look_ = (v) => { AL.q = v; const n = L.norm(v); put(found, ...(n.length < 2 ? [] : Object.values(S.db.items).filter((i) => L.norm(i.name).includes(n) || L.norm(i.acr) === n).sort((a, b) => (L.norm(b.acr) === n) - (L.norm(a.acr) === n) || (b.value || b.rap) - (a.value || a.rap)).slice(0, 5).map((i) => { const e = U.resolve({ id: i.id }); return h('button', { type: 'button', onclick: () => { Object.assign(AL, { id: i.id, q: '', err: '', f: AL.f === 'value' && !i.value ? 'rap' : AL.f }); draw(); box.querySelector('input, select')?.focus(); } }, U.img(e.type, e.id), h('b', {}, i.name), h('span.tly-dim.tly-num', {}, L.full(i.value || i.rap))); }))); };
      const add = (e) => { e.preventDefault(); const f = e.target.elements.to, a = TallyWatch.make(it, AL.f, f ? f.value.replace(/[,\s]/g, '').replace(/k$/i, 'e3').replace(/m$/i, 'e6') : 0); if (typeof a === 'string') { AL.err = a; AL.to = f.value; return draw(); } Object.assign(AL, { id: null, to: '', err: '' }); U.set('itemAlerts', [a, ...S.itemAlerts.filter((x) => x.key !== a.key)].slice(0, 100)); };
      const e = it && U.resolve({ id: it.id }), said = (a) => (a.f === 'demand' ? 'Demand changes' : a.f === 'projected' ? 'Projected mark changes' : `${a.f === 'rap' ? 'RAP' : 'Value'} ${a.up ? 'rises' : 'falls'} to ${L.full(a.to)}`);
      put(box, it ? h('form.iadd', { onsubmit: add }, h('span.iname', {}, U.img(e.type, e.id), h('span', {}, h('b', {}, it.name), h('span.tly-dim', {}, `Value ${it.value ? L.full(it.value) : 'not set'}, RAP ${L.full(it.rap)}`))), select(TallyWatch.FIELDS, AL.f, (v) => { AL.f = v; AL.err = ''; draw(); }, 'Tell me when'), num_ ? h('input.n', { name: 'to', type: 'text', inputmode: 'numeric', placeholder: '50,000', value: AL.to, 'aria-label': 'Number to wait for', autocomplete: 'off' }) : null, h('button.tly-btn.main', { type: 'submit' }, 'Add alert'), btn('Cancel', () => { Object.assign(AL, { id: null, err: '' }); draw(); }), AL.err ? h('p.ierr', { role: 'alert' }, AL.err) : null) : h('div.ipick', {}, search('Search for an item to watch', AL.q, look_), found),
        ...(S.itemAlerts.length ? S.itemAlerts.map((a) => { const i = S.db.items[a.id]; if (!i) return null; const e2 = U.resolve({ id: i.id }); return h('div.ialert', {}, U.img(e2.type, e2.id), h('span', {}, h('b', {}, i.name), h('span.tly-dim', {}, said(a), a.hit ? `. ${a.f === 'demand' || a.f === 'projected' ? 'Last told you' : 'Told you'} ${L.ago(a.hit)}` : '')), btn(icon('trash', 18), () => U.set('itemAlerts', S.itemAlerts.filter((x) => x.key !== a.key)), '.sq', { 'aria-label': `Remove alert for ${i.name}`, title: 'Remove' })); }) : [h('p.tly-dim', {}, 'No item alerts yet.')]));
      if (q) look_(AL.q);
    };
    draw(); return box;
  }
  function settings() {
    const s = S.settings;
    const sw = (k, t, d) => h('label.set', {}, h('span', {}, h('b', {}, t), d ? h('span.tly-dim', {}, d) : null), h('input.sw', { type: 'checkbox', role: 'switch', checked: s[k], onchange: (e) => U.setting(k, e.target.checked) }));
    const group = (t, ...x) => h('section.group', {}, h('h3', {}, t), x);
    const age = S.dbAt ? L.ago(S.dbAt) : 'never';
    const themes = h('section.group', {}, h('h3', {}, 'Themes'), h('p.tly-dim', {}, 'These dress Tally’s own window. Roblox’s page always keeps its normal look.'), h('div.set.fxset', {}, h('span', {}, h('b', {}, 'Effects'), h('span.tly-dim', {}, FX.state.off ? 'Scenes are paused because this computer was struggling with them. Refresh the page to try again.' : 'Moving scenes, 3D cards and transitions. They only run while this panel is open.')), seg([['full', 'Full'], ['calm', 'Calm'], ['off', 'Off']], s.fx, (v) => { U.setting('fx', v).then(() => { dress(); render('settings'); }); }, 'Effects')), h('div.themes', { role: 'radiogroup', 'aria-label': 'Theme' }, U.THEMES.map(([k, name, text]) => h('button.theme', { type: 'button', role: 'radio', 'aria-checked': String(s.theme === k), onclick: () => U.setting('theme', k).then(dress) }, h('span.sw_', { data: { skin: k } }, h('i'), h('i'), h('i')), h('span', {}, h('b', {}, name), h('span.tly-dim', {}, text))))));
    const secs = [themes,
      group('Trades page', sw('pageValues', 'Value under each item’s RAP'), sw('tradeLines', 'Value and demand totals'), sw('pills', 'Win or loss between the two sides'), sw('proofBtn', 'Proof button on trades', 'Makes a picture and text of the trade to share.'), sw('pastBtn', 'Past trades buttons', 'On trades, profiles and item pages. Tally only asks RoUtility when you press one.'), sw('moreLinks', 'Trader and past owner links', 'Opens the trader, or everyone who owned that copy of an item, on Rolimons.'), sw('rowBoxes', 'Value box on each trade in the list'), sw('yield', 'Step aside for RoValk', 'If RoValk already shows a box or value, Tally won’t add a second one.'), sw('demandBadge', 'Demand rating on thumbnails'), sw('itemFlags', 'Projected and rare flags')),
      group('Other pages', sw('itemBar', 'Value and demand on item pages'), sw('profileBar', 'RAP and value on profiles'), sw('cardTags', 'Values in the Marketplace and inventories'), sw('hoverCards', 'Item card on hover', 'Sales chart, best price and an inflated RAP check.')),
      group('Look', h('div.set', {}, h('span', {}, h('b', {}, 'Win and loss colours'), h('span.tly-dim', {}, 'Blue and orange are easier to tell apart if you’re colourblind.')), seg([['classic', 'Green / red'], ['colorblind', 'Blue / orange']], s.palette, (v) => U.setting('palette', v), 'Colours')), sw('blurSerials', 'Blur serials', 'On Roblox’s trade pages, in the trade panel, on item cards and in Proofs. The eye button on each trade does the same.'), sw('streamer', 'Streamer mode', 'Hides usernames, avatars and serials in the trade panel.')),
      group('Alerts', sw('notifyInbound', 'New inbound trades'), h('label.set', {}, h('span', {}, h('b', {}, 'Only alert me above'), h('span.tly-dim', {}, 'Leave empty for every inbound. Use 0 to skip losses.')), h('span.row', {}, h('input.n', { type: 'number', step: 1, placeholder: 'Any', value: s.notifyMinPct === null ? '' : String(s.notifyMinPct), onchange: (e) => U.setting('notifyMinPct', e.target.value === '' ? null : Number(e.target.value)) }), '%')), sw('notifyCompleted', 'Completed trades'), sw('notifyInactive', 'Declined and expired trades'), sw('notifyValues', 'Value changes on items I own or want'), sw('notifyStay', 'Keep alerts on screen', 'They stay until you close them.'),
        sw('notifyHold', 'Item off hold', 'Tells you when an item you got can be traded again.'), sw('notifyItems', 'Item alerts', 'Pick an item and Tally tells you when its value or RAP reaches a number, or its demand or projected mark changes.'), s.notifyItems ? itemAlerts() : null,
        h('div.set', {}, h('span', {}, h('b', {}, 'Check that alerts work'), h('span.tly-dim', {}, 'Alerts don’t need a Roblox tab, only Chrome. To get them with every window closed too, click Tally in the toolbar and turn on “Alerts with Chrome closed”.')), h('span.row', {}, btn('Test new trade', () => testAlert('new')), btn('Test trade accepted', () => testAlert('completed'))))),
      sounds(),
      group('Status', h('div.set', {}, h('span', {}, h('b', {}, 'Item values'), h('span.tly-dim', {}, S.dbError && S.dbError.at > S.dbAt ? `Last update failed: ${S.dbError.text}. Showing values from ${age}.` : `${L.full(Object.keys(S.db.items).length)} limiteds from Rolimons, updated ${age}.`)), btn('Update now', async (e) => { const b = e.currentTarget; b.disabled = true; const r = await U.ask('refresh', { force: true }); say(r && r.ok ? 'Values are up to date.' : 'Rolimons didn’t answer. Your saved values still work.'); b.disabled = false; })),
        h('div.set', {}, h('span', {}, h('b', {}, 'Roblox trade page'), h('span.tly-dim', {}, S.layoutOk === false ? 'Roblox changed its layout. Inline values are paused, this panel still works.' : S.layoutOk ? 'Inline values are working.' : 'Checked when you open your trades.'))),
        h('div.set', {}, h('span', {}, h('b', {}, 'Saved data'), h('span.tly-dim', {}, 'Settings, lists, notes and history stay in this browser.')), btn('Export', async () => { const d = await chrome.storage.local.get(['settings', 'keep', 'want', 'notes', 'history', 'rules', 'itemAlerts']); const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(d, null, 1)], { type: 'application/json' })), download: 'tally-backup.json' }); a.click(); }),
          h('label.tly-btn', { tabindex: 0 }, 'Import', h('input', { type: 'file', accept: '.json', hidden: true, onchange: async (e) => { try { const d = JSON.parse(await e.target.files[0].text()), o = {}; const obj = (x) => x && typeof x === 'object' && !Array.isArray(x); for (const k of ['keep', 'want']) if (Array.isArray(d[k])) o[k] = d[k].map(String); if (Array.isArray(d.itemAlerts)) o.itemAlerts = d.itemAlerts.filter((a) => obj(a) && a.key && a.id && TallyWatch.FIELDS.some(([f]) => f === a.f)); for (const k of ['settings', 'notes', 'history', 'rules']) if (obj(d[k])) o[k] = d[k]; if (!Object.keys(o).length) throw 0; await chrome.storage.local.set(o); say('Backup restored.'); } catch { say('That file isn’t a Tally backup.'); } } })))),
    ];
    const menu = h('div.smenu', { role: 'navigation', 'aria-label': 'Settings sections' }, secs.map((n, i) => h('button', { type: 'button', 'aria-current': String(!i), onclick: () => n.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }) }, n.querySelector('h3').textContent)));
    requestIdleCallback(() => { const p = FX.pictures(); for (const n of themes.querySelectorAll('.sw_')) if (p[n.dataset.skin]) n.style.backgroundImage = `url(${p[n.dataset.skin]})`; }, { timeout: 600 });
    const page = h('div.page.sets', {}, menu, h('div.scol', {}, secs, h('p.tly-dim.foot', {}, 'Tally isn’t affiliated with Roblox or Rolimons. Values come from Rolimons, sales from Roblox.')));
    page.addEventListener('scroll', () => { const y = page.getBoundingClientRect().top + 120, end = page.scrollTop + page.clientHeight >= page.scrollHeight - 4; let on = secs.findLastIndex((n) => n.getBoundingClientRect().top < y); if (end) on = secs.length - 1; [...menu.children].forEach((b, i) => b.setAttribute('aria-current', String(i === Math.max(0, on)))); }, { passive: true });
    return page;
  }

  /* ================= Shell ================= */
  function say(text) { const t = shadow && shadow.querySelector('.say'); if (!t) return; t.textContent = text; t.classList.add('on'); clearTimeout(say.t); say.t = setTimeout(() => t.classList.remove('on'), 4200); }
  const VIEWS = { trades: () => (me() ? trades() : empty('Sign in to see your trades', 'The builder and market work without signing in.', btn('Open the builder', () => go('build')))), build, inventory, market, settings,
    suggest: () => (me() ? TallySuggest.view({ me, seg, btn, empty, loading, search, say, tile, total, lines, move, problem, cached: cachedInv, fresh: () => myInv(), pastBtn, build: loadBuild, past: pastTrades, send: openTrade, sentBefore, render: () => render(), isOpen: () => opened && tab === 'suggest' }) : empty('Sign in to get suggestions', 'Tally needs your inventory to find trades for you.')),
    profit: () => (me() ? TallyProfit.view({ me, fresh: () => myInv(), seg, btn, empty, loading, search, proof, isOpen: () => opened && tab === 'profit' }) : empty('Sign in to see your profit', 'Tally adds up your completed trades from Roblox.')) };
  const dress = () => { if (!host) return; U.skin(host); host.dataset.tone = document.documentElement.dataset.tlyTheme || 'dark';
    const scene = shadow.querySelector('.fx'), theme = S.settings.theme, how = S.settings.fx;
    FX.tone(host.dataset.tone === 'light'); host.dataset.fx = FX.set(scene, theme, how) ? 'on' : ''; host.dataset.motion = how; if (opened) FX.run(); deck();
    if (dress.last && dress.last !== theme) move(shadow.querySelector('.desk'), { opacity: 0.2, transform: 'perspective(1400px) rotateX(5deg) scale(.95)' }, 460);
    if (dress.last !== theme) FX.gust(9);
    dress.last = theme; if (classic()) return; TallyClassic.close(); };
  /* What hangs around the window. With effects off, only the Christmas lights stay, still. */
  function deck() { if (!host || !opened || !host.dataset.ready) return; clearTimeout(deck.t); const t = S.settings.theme, d = root.TallyDecor; if (d.theme && d.theme !== t) d.clear(); if (getComputedStyle(shadow.querySelector('.desk')).transform !== 'none') { deck.t = setTimeout(deck, 90); return; } if (t === 'christmas' || (S.settings.fx !== 'off' && ['halloween', 'midnight', 'sakura'].includes(t))) d.set(shadow.querySelector('.shade'), t, FX.state.light); else d.clear(); }
  const pastTrades = (q) => root.TallyHistory.open(shadow.querySelector('.desk'), { me: me(), ...q });
  const proof = (t) => root.TallyProof.open(shadow.querySelector('.desk'), t);
  function go(t) { const at = (k) => TABS.findIndex(([x]) => x === k); go.dir = Math.sign(at(t) - at(tab)); if (t !== tab) FX.gust(2.5); tab = t; render(); }
  /* The line under the open tab slides to the next one. */
  // Roblox's own light or dark mode can change while the panel is open.
  new MutationObserver(() => { if (host && opened && host.dataset.tone !== document.documentElement.dataset.tlyTheme) dress(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-tly-theme'] });
  addEventListener('resize', () => { if (!shadow) return; ink(); clearTimeout(deck.t); deck.t = setTimeout(deck, 120); });
  function ink() { const b = shadow.querySelector(`nav [data-t="${tab}"]`), i = shadow.querySelector('.ink'); if (b && b.offsetWidth) i.style.transform = `translateX(${b.offsetLeft}px) scaleX(${b.offsetWidth / 100})`; }
  function render(only) {
    if (!opened || (only && only !== tab)) return;
    H.hide(); TallyClassic.close(); if (!only) { root.TallyProof.close(); root.TallyHistory.close(); root.TallyCase.close(); } dress();
    for (const b of shadow.querySelectorAll('nav button')) b.setAttribute('aria-current', b.dataset.t === tab ? 'page' : 'false');
    ink();
    if (!S.db) { put(body, S.dbError ? empty('Item values didn’t load', 'Rolimons didn’t answer, so there’s nothing to compare yet.', btn('Try again', () => U.ask('refresh', { force: true }))) : loading('Getting item values')); return; }
    const y = only ? body.querySelector('.page')?.scrollTop : 0;
    const f = shadow.activeElement, keep = only && f && f.matches('input[type=checkbox]') ? [...body.querySelectorAll('input[type=checkbox]')].indexOf(f) : -1;
    const v = VIEWS[tab](); if (!only) { v.classList.add('fresh'); v.style.setProperty('--dir', String(go.dir || 0)); go.dir = 0; setTimeout(() => v.classList.remove('fresh'), 700); }
    put(body, v);
    if (y) body.querySelector('.page').scrollTop = y;
    if (keep >= 0) body.querySelectorAll('input[type=checkbox]')[keep]?.focus({ preventScroll: true });
  }
  function mount() {
    host = h('div.tly-deskhost', { style: { position: 'fixed', inset: '0', 'z-index': '2147483000', display: 'none' } });
    shadow = host.attachShadow({ mode: 'open' });
    body = h('main');
    const css = ['page.css', 'desk.css', 'themes.css'].map((f) => h('link', { rel: 'stylesheet', href: chrome.runtime.getURL(`src/${f}`) }));
    const desk = h('div.desk', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Tally trade panel', tabindex: -1 },
      h('header.top', {}, h('button.tly-btn.back-out', { type: 'button', title: 'Close and go back (Esc)', onclick: () => close() }, icon('back', 20), 'Back to Roblox'), h('nav', { 'aria-label': 'Trade panel' }, TABS.map(([k, t, ic]) => h('button', { type: 'button', data: { t: k }, onclick: () => { if (k === 'trades' && tab === k) T.results = false; go(k); } }, icon(ic, 24), h('span', {}, t))), h('i.ink')), h('button.tly-btn.sq.ghost', { type: 'button', 'aria-label': 'Close', title: 'Close (Esc)', onclick: () => close() }, icon('x', 22))), body, h('div.say', { role: 'status' }));
    const shade = h('div.shade', { style: { visibility: 'hidden' }, onmousedown: (e) => { if (e.target === e.currentTarget) close(); }, onpointermove: FX.point }, h('div.plate'), h('canvas.fx', { 'aria-hidden': 'true' }), desk);
    FX.tilt(desk, () => S.settings.fx !== 'off' && !classic() && !calm.matches);
    Promise.all(css.map((l) => new Promise((r) => { l.onload = l.onerror = r; }))).then(() => { shade.style.visibility = ''; host.dataset.ready = '1'; ink(); deck(); if (opened) { desk.focus(); requestAnimationFrame(() => shade.classList.add('in')); } });
    shadow.append(...css, shade);
    for (const e of ['keydown', 'keyup', 'keypress']) host.addEventListener(e, (x) => { if (e === 'keydown') keys(x); x.stopPropagation(); });
    document.documentElement.append(host);
  }
  function keys(e) {
    const f = shadow.activeElement, typing = f && f.matches('input:not([type=checkbox]), textarea, select');
    if (e.key === 'Escape') { if (typing && f.matches('[type=search]') && f.value) return; e.preventDefault(); if (root.TallyCase.close() || root.TallyHistory.close() || root.TallyProof.close() || TallyClassic.close()) return; return close(); }
    if (e.key === 'Tab') {
      const all = [...shadow.querySelectorAll('button:not(:disabled), input:not([hidden]), select, textarea, a[href]')].filter((n) => n.offsetParent !== null);
      const i = all.indexOf(f); if (e.shiftKey ? i <= 0 : i === all.length - 1) { e.preventDefault(); (e.shiftKey ? all[all.length - 1] : all[0])?.focus(); }
      return;
    }
    if (typing || e.ctrlKey || e.metaKey || e.altKey || tab !== 'trades' || T.results || classic()) return;
    const l = view(), i = l.findIndex((x) => x.id === T.sel);
    const step = { j: 1, ArrowDown: 1, k: -1, ArrowUp: -1 }[e.key];
    if (step && l.length) { e.preventDefault(); pick(l[Math.max(0, Math.min(l.length - 1, i + step))].id); listEl.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }
  }
  function open(t, o) {
    if (!host || !host.isConnected) mount();
    if (!opened) back = document.activeElement;
    opened = true; U.theme(document.documentElement);
    // A history entry, so the browser's own Back button closes the panel too.
    if (!(history.state && history.state.tally)) history.pushState({ ...(history.state || {}), tally: 1 }, '');
    clearTimeout(close.t); host.style.display = ''; requestAnimationFrame(() => shadow.querySelector('.shade').classList.toggle('in', opened)); FX.run(); FX.gust(5); document.documentElement.classList.add('tly-lock');
    if (t) tab = t;
    if (o && o.type) { T.results = false; T.type = o.type; T.goal = o.id; T.rows = []; }
    if (t === 'build' && o) loadBuild(o); else render();
    shadow.querySelector('.desk').focus();
  }
  /* stay: leave history alone, because we are about to navigate or Back was already pressed. */
  function close(stay) { if (!opened) return; opened = false; if (stay !== true && history.state && history.state.tally) history.back(); H.hide(); shadow.querySelector('.shade').classList.remove('in'); close.t = setTimeout(() => { host.style.display = 'none'; FX.stop(); }, 170); document.documentElement.classList.remove('tly-lock'); root.TallyPage.scan(); if (back && back.isConnected) back.focus(); }

  addEventListener('keydown', (e) => { if (e.altKey && !e.ctrlKey && !e.shiftKey && e.code === 'KeyT') { e.preventDefault(); if (opened) close(); else open(); } }, true);
  function fromHash() {
    const m = location.hash.match(/tally=([a-z]+)(?:,([a-z]+),(\d+))?/);
    if (!m || !(TABS.some(([k]) => k === m[1]) || (m[1] === 'past' && m[3]))) return;
    history.replaceState(history.state, '', location.pathname + location.search);
    if (m[1] === 'past') { const i = S.db && S.db.items[m[3]]; if (!opened) open(); return pastTrades(m[2] === 'player' ? { user: m[3] } : { item: m[3], name: i ? i.name : '', tab: m[2] === 'owners' ? 'owners' : null }); }
    open(m[1], ['inbound', 'outbound', 'completed', 'inactive'].includes(m[2]) ? { type: m[2], id: m[3] } : undefined);
  }
  addEventListener('hashchange', fromHash);
  addEventListener('popstate', () => { if (opened && !(history.state && history.state.tally)) close(true); });
  U.on((k) => {
    if (!opened) return;
    if (k === 'settings') { U.theme(document.documentElement); if (tab === 'trades' && !T.results && classic() !== !!listEl?.matches('.old')) return render(); dress(); }
    if (k === 'outlook') { for (const n of shadow.querySelectorAll('.tly-tile')) if (n.tlyItem) n.querySelector('.tly-corner')?.replaceChildren(...U.flags(n.tlyItem)); if (tab === 'suggest') TallySuggest.marks(); return; }
    if (k === 'notes' || (k === 'changes' && tab !== 'market')) return;
    if (tab === 'trades' && T.results) { if (TallyResults.on) return TallyResults.paint(); }
    if (tab === 'trades' && listEl && listEl.isConnected && k !== 'all') { paintList(); paintDetail(); } else if (tab === 'build' && bEls.mid?.isConnected && k !== 'db' && k !== 'all') { paintMid(); } else if (tab === 'profit' && TallyProfit.on) TallyProfit.paint(); else if (tab === 'market' && M.show === 'signals') { if (TallyMarket.state.box?.isConnected) TallyMarket.paint(); else render(tab); } else if (tab === 'suggest' && TallySuggest.on && k !== 'all') { if (!TallySuggest.rules()) TallySuggest.paint(); } else render(tab);
  });
  // A new trade came in while the list is open: slide it in.
  chrome.storage.onChanged.addListener((c) => { if (c.newest && T.type === 'inbound') { if (opened && tab === 'trades') loadTrades({ quiet: true }); else T.at = 0; } });
  // Answered and expired trades leave the open lists by themselves, and new ones arrive, once a minute while you're looking.
  setInterval(() => { if (opened && tab === 'trades' && live() && !T.results && !T.busy && !document.hidden && me() && Date.now() - T.at > 55e3) loadTrades({ quiet: true }); }, 15e3);
  root.TallyDesk = { open, close, proofs: (who) => { root.TallyProofs.show(who); M.show = 'proofs'; M.q = ''; open('market'); }, proof: (t) => { open(); proof(t); }, history: (q) => { if (!opened) open(); pastTrades(q); },
    /* From an item's owner list: them on one side with the item picked, and whatever you had picked on yours. */
    build: (o) => { if (!opened) open(); loadBuild({ user: o.user, name: o.name, give: B.give.picked, get: [o.item] }); } };
  S.ready.then(async () => {
    const { lists } = await chrome.storage.local.get('lists');
    if (lists && lists.me === String(me())) { const { me: _, ...m } = lists; T.mem = m; }
    fromHash();
    // Built ahead of time on the trades page, so the first click opens instantly.
    if (/\/trades?(\/|$)/.test(location.pathname)) requestIdleCallback(() => { if (!host) mount(); }, { timeout: 3000 });
  });
})(globalThis);
