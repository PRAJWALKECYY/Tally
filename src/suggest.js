/* The Suggest tab: trades worth sending, with someone who has the items. It only suggests. You send the trade yourself on Roblox. */
(function (root) {
  'use strict';
  const U = root.TallyUI, N = root.TallyNet, I = root.TallyIdeas, { h, S, L, icon } = U;
  const BATCH = 25, store = chrome.storage.local;
  let C = null, box = null, listEl, detailEl, headEl;
  const G = { rules: null, inv: null, P: null, facts: new Map(), ads: [], ideas: [], why: {}, goal: 0, read: 0, busy: false, wait: 0, error: null, sel: null, who: 0, show: 'all', at: 0, run: 0, tried: new Set(), skip: new Set(), page: 'list', dirty: false };
  const live = () => C && C.isOpen() && box && box.isConnected;
  const put = (n, ...k) => n && n.replaceChildren(...k.flat().filter((x) => x !== null && x !== undefined && x !== false && x !== ''));
  const rest = (ms) => new Promise((r) => setTimeout(r, ms));
  /* Runs a long job in slices of a few milliseconds, so nothing on screen ever waits for it. */
  async function slice(gen, ok) { for (;;) { const t = performance.now(); let r; do { r = gen.next(); if (r.done) return r.value; } while (performance.now() - t < 6); await rest(0); if (!ok()) return null; } }

  /* ---------- Searching ---------- */
  async function start() {
    const run = ++G.run, ok = () => run === G.run && live();
    Object.assign(G, { busy: true, error: null, wait: 0, at: Date.now(), goal: BATCH, read: 0, P: null, hops: 0 }); paint();
    try {
      G.rules ??= I.readRules((await store.get('rules')).rules) || structuredClone(I.RULES);
      const [, ads, own] = await Promise.all([U.ask('refresh', { age: 18e4 }), U.ask('ads'), G.inv ? null : C.cached()]);
      G.ads = (ads && ads.list) || [];
      if (own) G.inv = own.items;
      if (!G.inv) G.inv = (await C.fresh()).items;
      else C.fresh().then((d) => { const id = (l) => l.map((i) => i.inst || i.id).sort().join(), changed = id(d.items) !== id(G.inv); G.inv = d.items; if (changed && ok()) start(); }, () => {});
      if (!ok()) return;
      G.P = await slice(I.plan({ db: S.db, mine: G.inv.map(U.resolve), R: G.rules, keep: S.keep, ads: G.ads }), ok);
      if (!G.P || !ok()) return;
      for (const [k, f] of Object.entries((await U.ask('factsSaved', { ahead: G.P.order.slice(0, 60), ids: [...new Set([...G.P.pool.map((e) => e.rid), ...G.P.order])] })) || {})) G.facts.set(k, f);
      await think(ok); if (!ok()) return;
      // With plenty to show from what is already read, leave Rolimons alone and only check items of yours that are new.
      if (G.ideas.length >= 12) G.goal = Math.min(BATCH, mineLeft().length);
      await read(ok);
    } catch (e) { if (run === G.run) G.error = e; }
    if (run === G.run) { G.busy = false; G.wait = 0; paint(); }
  }
  const mineLeft = () => (G.rules.keep_maybe_rising ? [...new Set(G.P.pool.map((e) => e.rid))].filter((r) => !G.facts.has(r) && !G.tried.has(r)) : []);
  /* Yours and wanted ones in turn: one of yours can only be offered once it's known not to be rising, and a trade needs both. */
  const unread = () => { const m = mineLeft(), o = G.P.order.filter((r) => !G.facts.has(r) && !G.tried.has(r)), l = []; for (let i = 0; i < Math.max(m.length, o.length); i++) { if (m[i]) l.push(m[i]); if (o[i]) l.push(o[i]); } return [...new Set(l)]; };
  async function read(ok) {
    let fresh = 0, last = Date.now(), thinking = null;
    const todo = unread().slice(0, Math.max(0, G.goal - G.read));
    const worker = async () => {
      while (todo.length && ok()) {
        const id = todo.shift(), r = await U.ask('facts', { id });
        if (!ok()) return;
        if (r && r.busy) { todo.unshift(id); G.wait = Math.max(G.wait, Date.now() + r.busy); while (Date.now() < G.wait && ok()) { paintHead(); await rest(1000); } continue; }
        if (r && r.f) { G.facts.set(id, r.f); fresh++; } else G.tried.add(id);
        G.read++; paintHead();
        if (fresh && !thinking && Date.now() - last > 1500) { fresh = 0; thinking = think(ok).finally(() => { thinking = null; last = Date.now(); }); }
      }
    };
    await Promise.all([worker(), worker()]); await thinking;
    if (ok()) await think(ok);
  }
  async function think(ok) {
    const facts = new Map([...new Set([...G.P.order, ...G.P.pool.map((e) => e.rid)])].filter((r) => G.facts.has(r)).map((r) => [r, G.facts.get(r)]));
    const r = await slice(I.find({ db: S.db, P: G.P, facts, R: G.rules, ads: G.ads, self: C.me(), skip: G.skip, unknown: G.tried }), ok);
    if (!r) return;
    Object.assign(G, { ideas: r.ideas, why: r.why, held: r.held, people: r.people });
    const same = G.sel && r.ideas.find((x) => x.key === G.sel.key);
    if (!G.sel && r.ideas.length && innerWidth > 760) auto(r.ideas.find(shown) || r.ideas[0]); else if (same && !G.sel.person) G.sel.who = same.who;
    paintHead(); paintList(); if (!G.sel) paintDetail();
  }
  /* Opens a trade for you. If nobody has the items any more, it moves on to the next by itself. */
  function auto(x) { x.auto = true; pick(x); }
  async function more() { if (G.busy || !G.P) return; const run = G.run, ok = () => run === G.run && live(); G.busy = true; G.goal = G.read + BATCH; paint(); await read(ok); if (run === G.run) { G.busy = false; G.wait = 0; paint(); } }

  /* ---------- Is the person still a match? Asked only for the trade you open. ---------- */
  const seen = new Map();
  function theirs(id) {
    const k = seen.get(id);
    if (k && Date.now() - k.at < 18e4) return k.job;
    const job = Promise.all([N.inventory(id, { pages: 6, level: N.NOW }).then((d) => d, (e) => ({ error: e })), N.call(`https://trades.roblox.com/v1/users/${id}/can-trade-with`, {}, { level: N.SEEN, max: 0 }).catch(() => null)]).then(([d, c]) => ({ ...d, can: c && c.canTrade === false ? false : null }));
    seen.set(id, { at: Date.now(), job }); job.then((d) => { if (d.error) seen.delete(id); });
    return job;
  }
  async function check(x) {
    const run = (check.n = (check.n || 0) + 1);
    for (let tries = 0; tries < 5; tries++) {
      const p = x.who[x.at]; x.state = { k: 'wait' }; if (G.sel === x) paintDetail();
      const d = await theirs(p.id);
      if (run !== check.n || G.sel !== x) return;
      const bad = (k, more_ = {}) => { p.gone = true; x.state = { k, name: p.name, ...more_ }; };
      if (d.error) { if (d.error.status !== 403) { x.state = { k: 'unknown' }; return paintDetail(); } bad('private'); } else if (d.can === false) bad('cant');
      else {
        const all = d.items.map(U.resolve), missing = [], got = x.get.map((e) => { const i = all.findIndex((o) => o.rid === e.rid && !o.hold); if (i < 0) { missing.push(e.name); return e; } return { ...all.splice(i, 1)[0], face: e.face, copies: e.copies }; });
        if (!missing.length) { x.real = { id: p.id, get: got }; x.state = { k: 'ok' }; return paintDetail(); }
        if (d.more) { x.state = { k: 'unknown' }; return paintDetail(); }
        bad('gone', { items: missing });
      }
      G.skip.add(`${x.key}@${p.id}`);
      const next = x.who.findIndex((q) => !q.gone);
      if (next < 0) { G.skip.add(x.key); x.state.last = true; return x.auto && ++G.hops < 10 ? skip(x, true) : paintDetail(); }
      x.at = next; paintList();
    }
    if (G.sel === x) { x.state = { k: 'unknown' }; paintDetail(); }
  }

  /* ---------- On screen ---------- */
  const shown = (x) => G.show === 'all' || x.kind === G.show;
  const word = { upgrade: 'Upgrade', downgrade: 'Downgrade', equal: 'Even swap' };
  const online = (p) => (Date.now() - p.last < 9e5 ? 'Online now' : `${p.ad ? 'Active' : 'Online'} ${L.ago(p.last)}`), named = (p) => (S.settings.streamer ? 'Hidden trader' : p.name);
  const sums = (x) => L.evaluate({ items: x.give, robux: 0 }, { items: x.get, robux: 0 });
  const p1 = (n) => `${(Math.round(n * 10) / 10).toString()}%`;
  function pick(x) {
    const turned = G.sel && G.sel !== x; G.sel = x; x.at ??= 0; paintSel(); paintDetail();
    if (turned) C.move(detailEl, { opacity: 0.25, transform: 'translateX(14px)' }, 190);
    if (!x.state) check(x);
  }
  const paintSel = () => listEl && [...listEl.children].forEach((n) => n.dataset.k && n.setAttribute('aria-selected', String(!!G.sel && n.dataset.k === G.sel.key)));
  function paintHead() {
    if (!headEl || !headEl.isConnected) return;
    const total = G.P ? Math.min(G.goal, G.read + unread().length) : 0, secs = Math.ceil((G.wait - Date.now()) / 1000);
    const text = !G.busy ? (G.P && G.P.pool.length ? `${G.ideas.length} trades from ${L.full(G.P.order.filter((r) => G.facts.has(r)).length)} items checked` : '') : secs > 0 ? `Going easy on Rolimons. ${G.ideas.length ? 'These still work. ' : ''}More in ${L.span(secs * 1000)}` : G.P && total ? `Checking sales and owners, ${G.read} of ${total}` : 'Reading your items and live values';
    headEl.querySelector('.sline').textContent = text;
    const bar = headEl.querySelector('.meter i'); bar.parentNode.classList.toggle('on', G.busy); bar.style.transform = `scaleX(${total ? G.read / total : 0.04})`;
  }
  function head() {
    headEl = h('div.lhead', {}, C.seg([['all', 'All'], ['upgrade', 'Upgrades'], ['downgrade', 'Downgrades']], G.show, (v) => { G.show = v; paint(); }, 'Kind of trade'),
      h('div.row', {}, h('button.tly-btn.grow', { type: 'button', onclick: () => { G.page = 'rules'; G.dirty = false; C.render(); } }, icon('cog', 20), 'My trade rules'), h('button.tly-btn.sq', { type: 'button', title: 'Search again', 'aria-label': 'Search again', onclick: () => { G.inv = null; G.skip.clear(); G.tried.clear(); G.sel = null; start(); } }, icon('refresh', 20))),
      h('div.sprog', {}, h('span.tly-dim.sline', { role: 'status' }), h('div.meter', {}, h('i'))));
    return headEl;
  }
  function row(x) {
    const p = x.who[x.at || 0], minis = (l) => h('span.minis', {}, l.map((i) => U.img(i.type, i.id)));
    return h('button.trow', { type: 'button', role: 'option', data: { k: x.key }, 'aria-selected': String(!!G.sel && G.sel.key === x.key), onclick: () => { x.auto = false; pick(x); } },
      S.settings.streamer ? h('span.tly-img.av') : U.img('User', p.id), h('span.who', {}, h('b', {}, named(p)), h('span.tly-dim', {}, `${word[x.kind]}${x.near ? ', close to your rules' : p.why && p.why.length ? `, ${p.why[0]}` : `, ${online(p).toLowerCase()}`}`)),
      U.rowBox(sums(x)), h('span.swap', {}, minis(x.give), icon('to', 18), minis(x.get)));
  }
  const REASON = { protected: ['is on your never-give list', 'are on your never-give list'], hold: ['is on hold', 'are on hold'], rising: ['is rising', 'are rising'], unknown: ['has no value yet', 'have no value yet'] };
  const left = () => Object.entries(G.P.skipped).map(([k, n]) => `${n} ${REASON[k][n > 1 ? 1 : 0]}`).join(', ');
  function paintList() {
    if (!listEl || !listEl.isConnected) return;
    const l = G.ideas.filter(shown), top = listEl.scrollTop, rules = () => { G.page = 'rules'; C.render(); };
    const tail = !G.busy && G.P && unread().length ? C.btn(`Check ${Math.min(BATCH, unread().length)} more items`, more, '.wide') : null;
    put(listEl, l.length ? l.map(row) : G.error ? C.empty('Couldn’t look for trades', C.problem(G.error), C.btn('Try again', start)) : G.busy || !G.P ? C.loading('Looking for trades') : G.held && G.held.maybe && !G.held.wait && G.held.maybe === G.P.pool.length ? C.empty('Every item you can offer may be rising', 'You asked to keep those, so there is nothing to suggest right now.', C.btn('Change my rules', rules)) : !G.P.pool.length ? C.empty('Nothing to offer', G.inv.length ? `Of your ${G.inv.length} limiteds, ${left()}.` : 'You have no tradable limiteds yet.', G.inv.length ? C.btn('Change my rules', rules) : '') : C.empty('No trade fits yet', G.ideas.length ? 'There are ideas of the other kind. Pick All to see them.' : 'Nobody checked so far has a match inside your ranges.', C.btn('Change my rules', rules)), tail);
    listEl.scrollTop = top;
  }
  const STATE = {
    wait: () => [h('span.spin'), 'Checking they still have it'], ok: (s, x) => [icon('check', 20), `Just checked: they still have ${x.get.length > 1 ? 'all of it' : 'it'}`], unknown: () => ['Couldn’t confirm their items. Check on Roblox before you send.'],
    gone: (s) => [`${s.name} no longer has ${s.items.join(' or ')}.`], private: (s) => [`${s.name} keeps their inventory private.`], cant: (s) => [`${s.name} can’t trade with you.`],
  };
  function reasons(x, p) {
    const up = x.kind === 'upgrade', a = L.evaluate({ items: x.give }, { items: x.get }), range = `${Number.isFinite(x.lo) ? p1(x.lo) : 'any'} to ${Number.isFinite(x.hi) ? p1(x.hi) : 'any'}`, out = [];
    if (x.kind === 'equal') out.push(['Gain', `${p1(x.op)} for you`]); else out.push([up ? 'You overpay' : 'They overpay', `${p1(x.op)}, your range is ${range}`]);
    if (p.why && p.why.length) out.push(['Why this person', p.why.join(', ')]);
    if (a.give.demand !== null || a.get.demand !== null) out.push(['Demand', `${a.give.demand === null ? 'unrated' : (a.give.demand + 1).toFixed(1)} to ${a.get.demand === null ? 'unrated' : (a.get.demand + 1).toFixed(1)}`]);
    for (const e of x.get) { const f = G.facts.get(e.rid); if (f) out.push([e.acr || e.name, `sells ${f.sales >= 10 ? Math.round(f.sales) : f.sales.toFixed(1)} a day, RAP ${f.rise > 0 ? 'up' : f.rise < 0 ? 'down' : 'flat'}${f.rise ? ` ${p1(Math.abs(f.rise))}` : ''} in 30 days`]); }
    const heading = (l, w) => l.filter((e) => w.includes(U.way(e))).map((e) => e.acr || e.name).join(', '), gu = heading(x.get, ['up', 'mayup']), gd = heading(x.get, ['maydown']), ld = heading(x.give, ['down', 'maydown']);
    if (gu) out.push(['You get, may rise', gu]); if (ld) out.push(['You give, may drop', ld]); if (gd) out.push(['Careful, may drop', gd]);
    return out;
  }
  function side(label, l, tot, mine) {
    const mark = (e) => h('span.marks', {}, h('button.tly-btn.sq', { type: 'button', title: mine ? 'Never give this' : 'Never take this', 'aria-label': `${mine ? 'Never give' : 'Never take'} ${e.name}`, onclick: () => ban(e, mine) }, icon(mine ? 'lock' : 'ban', 20)), C.pastBtn(e));
    return h('section.side', {}, h('header', {}, h('h3', {}, label), C.total(tot)), h('div.tiles', {}, l.map((e) => C.tile(e, { extra: mark(e) }))), C.lines(tot));
  }
  function ban(e, mine) {
    const k = mine ? 'protected_give_ids' : 'blocked_receive_ids'; if (!G.rules[k].includes(e.rid)) G.rules[k].push(e.rid);
    store.set({ rules: G.rules }); G.sel = null; C.say(mine ? `${e.name} won’t be offered again. You can undo this in My trade rules.` : `${e.name} won’t be suggested again. You can undo this in My trade rules.`); start();
  }
  function skip(x, onward) { G.skip.add(x.key); const l = G.ideas.filter(shown), i = l.findIndex((y) => y.key === x.key); G.ideas = G.ideas.filter((y) => y.key !== x.key); const n = l[i + 1] || l[i - 1]; G.sel = null; paintList(); paintHead(); if (n) (onward ? auto : pick)(n); else paintDetail(); }
  function paintDetail() {
    if (!detailEl || !detailEl.isConnected) return;
    const x = G.sel; detailEl.classList.toggle('open', !!x);
    if (!x) return put(detailEl, G.busy || G.error || !G.ideas.length ? '' : C.empty('Pick a trade', 'Each one follows your rules and names someone who has the items.'));
    const p = x.who[x.at], r = sums(x), s = x.state || { k: 'wait' }, get = x.real && x.real.id === p.id ? x.real.get : x.get, others = x.who.filter((q) => q !== p && !q.gone).slice(0, 8), dead = s.last;
    const m = x.near && x.misses[0];
    put(detailEl,
      h('div.dhead', {}, h('button.tly-btn.sq.back', { type: 'button', 'aria-label': 'Back to list', onclick: () => { G.sel = null; paintSel(); paintDetail(); } }, icon('list', 20)), S.settings.streamer ? null : U.img('User', p.id), h('div', {}, h('h2', {}, S.settings.streamer ? named(p) : h('a', { href: `/users/${p.id}/profile` }, p.name)), h('span.tly-dim', {}, `${word[x.kind]}. ${online(p)}${p.ad ? ', posting trade ads' : ''}`)),
        h('div.tly-acts', {}, C.btn([icon('past', 20), 'Past trades'], () => C.past({ user: p.id, name: p.name }), '', { title: 'Trades they’ve completed with anyone' }), C.btn('Skip', () => skip(x)), C.btn('Builder', () => C.build({ user: p.id, name: p.name, give: x.give, get }), '', { disabled: !!dead, title: 'Change this trade in the builder' }), C.btn([icon('out', 20), 'Open on Roblox'], () => C.send({ user: p.id, give: x.give, get }), '.main', { disabled: !!dead || s.k === 'wait', title: 'Opens a trade with both sides selected. You press Send.' }))),
      m ? h('p.snote', {}, icon('warn', 20), m.k === 'two' ? `Just outside your rules: you have two-for-one ${x.kind}s turned off.` : `Just outside your rules: ${x.kind === 'upgrade' ? 'you overpay' : 'they overpay'} ${p1(m.op)}, and your ${m.side === 'min' ? 'lowest' : 'highest'} is ${p1(m.lim)}.`) : null,
      (() => { const t = C.sentBefore(p.id, p.name, x.give, get, () => { if (G.sel === x) paintDetail(); }); return t ? h('p.snote', {}, icon('warn', 20), t) : null; })(),
      U.pills(r), h('div.sides', {}, side('You give', x.give, r.give, true), side('You receive', get, r.get, false)),
      h('section.person.why', {}, h('div.sstate', { role: 'status', data: { k: s.k } }, STATE[s.k](s, x), dead ? h('span', {}, ' That was everyone Tally found.') : null), h('dl', {}, reasons(x, p).map(([a, b]) => h('div', {}, h('dt', {}, a), h('dd', {}, b))))),
      others.length ? h('section.person', {}, h('h3', {}, x.get.length > 1 ? 'Others who have all of these' : 'Others who have it'), h('div.owners', {}, others.map((q) => h('button.owner', { type: 'button', onclick: () => { x.at = x.who.indexOf(q); x.real = null; x.person = true; check(x); paintList(); } }, S.settings.streamer ? h('span.tly-img.av') : U.img('User', q.id), h('span.who', {}, h('b', {}, named(q)), h('span.tly-dim', {}, q.why && q.why.length ? q.why[0] : online(q))))))) : null);
  }
  function paint() { if (G.page !== 'list') return; if (headEl && headEl.isConnected) { paintHead(); const b = headEl.querySelectorAll('.seg button'); ['all', 'upgrade', 'downgrade'].forEach((k, i) => b[i].setAttribute('aria-pressed', String(G.show === k))); } paintList(); paintDetail(); }

  /* ---------- Your rules ---------- */
  function rules() {
    const R = G.rules, save = () => { G.dirty = true; store.set({ rules: R }); };
    const field = (o, k, label, none) => h('input.n', { type: 'number', step: 0.5, value: o[k] === null || o[k] === undefined ? '' : String(o[k]), placeholder: none ? 'Any' : '', 'aria-label': label, onchange: (e) => { const v = e.target.value === '' ? null : Number(e.target.value); if (v === null && !none) { e.target.value = String(o[k] ?? ''); return; } o[k] = v; save(); } });
    const sw = (o, k, t, d) => h('label.set', {}, h('span', {}, h('b', {}, t), d ? h('span.tly-dim', {}, d) : null), h('input.sw', { type: 'checkbox', role: 'switch', checked: !!o[k], onchange: (e) => { o[k] = e.target.checked; save(); } }));
    const line = (t, d, ...x) => h('div.set', {}, h('span', {}, h('b', {}, t), d ? h('span.tly-dim', {}, d) : null), h('span.row', {}, x));
    const group = (t, ...x) => h('section.group', {}, h('h3', {}, t), x), pair = (o, a, b, t) => h('span.pair', {}, field(o, a, `${t}, lowest`), 'to', field(o, b, `${t}, highest`), '%');
    const bands = R.value_profiles.enabled ? R.value_profiles.bands : [], cell = (s) => [h('td', {}, pair(s, 'upgrade_min_op_pct', 'upgrade_max_op_pct', 'You overpay on upgrades')), h('td', {}, pair(s, 'downgrade_min_op_pct', 'downgrade_max_op_pct', 'They overpay on downgrades'))];
    const table = h('table.rtable', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Biggest item in the trade'), h('th', {}, 'Upgrade: you overpay'), h('th', {}, 'Downgrade: they overpay'))), h('tbody', {},
      (bands.length ? bands.map((b) => [b.max === null ? `${L.short(b.min)} and up` : b.min ? `${L.short(b.min)} to ${L.short(b.max)}` : `Under ${L.short(b.max)}`, b.settings]) : [['Any value', R]]).map(([t, s]) => h('tr', {}, h('th', { scope: 'row' }, t), cell(s))),
      R.lowering_give.enabled && R.lowering_give.use_custom_limits ? h('tr', {}, h('th', { scope: 'row' }, 'Giving a lowering item'), cell(R.lowering_give.limits)) : null,
      R.item_configs.enabled ? R.item_configs.rules.map((r) => h('tr', {}, h('th', { scope: 'row' }, r.name), cell(r.settings))) : null));
    const chips = (k, none) => { const el = h('div.chips'); const fill = () => put(el, R[k].length ? R[k].map((id) => { const i = S.db.items[id]; return h('span.chip', {}, i ? U.img(i.bundle ? 'Bundle' : 'Asset', i.bundle || id) : null, i ? i.name : `Item ${id}`, h('button', { type: 'button', title: 'Remove', 'aria-label': `Remove ${i ? i.name : id}`, onclick: () => { R[k] = R[k].filter((x) => x !== id); save(); fill(); } }, icon('x', 16))); }) : h('span.tly-dim', {}, none)); fill();
      const found = h('div.finds'), box_ = C.search('Add an item by name', '', (v) => { const q = L.norm(v); put(found, q.length < 2 ? '' : Object.values(S.db.items).filter((i) => (L.norm(i.name).includes(q) || L.norm(i.acr) === q) && !R[k].includes(i.id)).sort((a, b) => (b.value || b.rap) - (a.value || a.rap)).slice(0, 6).map((i) => h('button.find', { type: 'button', onclick: () => { R[k].push(i.id); save(); fill(); box_.querySelector('input').value = ''; put(found); } }, U.img(i.bundle ? 'Bundle' : 'Asset', i.bundle || i.id), h('span', {}, i.name), h('span.tly-num', {}, L.full(i.value || i.rap))))); }); return [el, box_, found]; };
    const bandKey = (k, v) => { R[k] = v; for (const b of R.value_profiles.bands) if (k in b.settings) b.settings[k] = v; save(); };
    const sales = { min_daily_sales: (bands[0] ? bands[0].settings : R).min_daily_sales ?? R.min_daily_sales };
    const text = h('textarea', { rows: 5, spellcheck: 'false', placeholder: 'Paste your settings here', 'aria-label': 'Settings to paste' });
    const done = h('button.tly-btn.main', { type: 'button', onclick: () => { G.page = 'list'; if (G.dirty) { G.sel = null; G.skip.clear(); } C.render(); if (G.dirty) start(); G.dirty = false; } }, 'Done, find trades');
    return h('div.page.rules', {}, h('div.rhead', {}, h('div', {}, h('h2', {}, 'My trade rules'), h('p.tly-dim', {}, 'Suggestions follow these. Changes save as you make them.')), done),
      group('How much to overpay', h('div.scrollx', {}, table)),
      group('Trades to look for', sw(R, 'allow_upgrades', 'Upgrades', 'Several of your items for one bigger one.'), sw(R.two_item_trades.upgrade, 'enabled', 'Two-for-one upgrades'), sw(R, 'allow_downgrades', 'Downgrades', 'One of your items for several smaller ones.'), sw(R.two_item_trades.downgrade, 'enabled', 'One-for-two downgrades'), sw(R, 'give_lowering_first', 'Give away lowering items first'), sw(R, 'smart_partners', 'Pick partners likely to say yes', 'People whose ads ask for this kind of trade, who are online, and who got the item recently.')),
      group('Never give', chips('protected_give_ids', 'Nothing on this list.'), S.keep.length ? h('p.tly-dim', {}, `Your ${S.keep.length} “Not for trade” ${S.keep.length > 1 ? 'items' : 'item'} from Inventory ${S.keep.length > 1 ? 'are' : 'is'} left out too.`) : null, sw(R, 'block_rising_give', 'Keep my rising items'), sw(R, 'keep_maybe_rising', 'Keep items that may rise', 'Judged from recent prices.')),
      group('Never take', chips('blocked_receive_ids', 'Nothing on this list.'), sw(R, 'block_projected', 'Skip projected items'), sw(R, 'block_recent_projected', 'Skip items projected in the last 30 days'), sw({ get x() { return !R.lowering_receive.enabled; }, set x(v) { R.lowering_receive.enabled = !v; } }, 'x', 'Skip lowering items'), sw(R, 'block_unvalued_faces', 'Skip faces with no value'), sw(R, 'block_faces', 'Skip all faces'), sw(R, 'block_egg_items', 'Skip eggs')),
      group('What I receive', line('Sales a day, at least', 'From the last 30 days of real sales.', h('input.n', { type: 'number', min: 0, step: 0.5, value: String(sales.min_daily_sales ?? ''), placeholder: 'Any', 'aria-label': 'Lowest sales a day', onchange: (e) => bandKey('min_daily_sales', e.target.value === '' ? null : Number(e.target.value)) })),
        line('Largest item value', null, field(R, 'target_max_value', 'Largest item value', true)), line('RAP change, at least', 'Below zero means you accept some RAP loss.', field(R, 'min_rap_gain_pct', 'Lowest RAP change', true), '%'), sw(R, 'block_rap_drop_send', `Skip items whose RAP fell ${R.rap_drop_pct ?? 5}% or more this week`), sw(R, 'prioritize_rising', 'Put rising items first', 'And items that may drop last.')),
      group('Paste or reset', h('p.tly-dim', {}, 'Paste settings from another trading tool to replace these rules. Tally uses the parts that decide what a good trade is. It never sends, accepts or declines, so those parts are ignored.'), text, h('div.tly-acts', {}, C.btn('Use pasted settings', () => { let r = null; try { r = I.readRules(JSON.parse(text.value)); } catch { /* handled below */ } if (!r) return C.say('Those settings couldn’t be read. Paste the whole text, from { to }.'); G.rules = r; G.dirty = true; store.set({ rules: r }); C.render(); G.dirty = true; C.say('Your rules now follow the pasted settings.'); }), C.btn('Back to my original rules', () => { G.rules = structuredClone(I.RULES); store.set({ rules: G.rules }); C.render(); G.dirty = true; }))));
  }

  function view(ctx) {
    C = ctx;
    if (G.page === 'rules' && G.rules) { box = rules(); return box; }
    G.page = 'list'; listEl = h('div.list', { role: 'listbox', 'aria-label': 'Suggested trades', tabindex: 0 }); detailEl = h('div.detail');
    box = h('div.split.suggest', {}, h('div.left', {}, head(), listEl), detailEl);
    queueMicrotask(() => { if (!live()) return; if (!G.P || G.error || Date.now() - G.at > 9e5) start(); else { paint(); if (G.busy) { G.busy = false; more(); } } });
    return box;
  }
  store.onChanged.addListener((c) => { if (c.keep && live() && G.page === 'list') start(); });
  root.TallySuggest = { view, marks: () => { if (live() && G.page === 'list' && G.sel) paintDetail(); }, get state() { return { busy: G.busy, read: G.read, ideas: G.ideas, sel: G.sel, wait: G.wait, facts: G.facts.size, plan: G.P }; }, get on() { return !!(box && box.isConnected); }, paint, rules: () => G.page === 'rules' };
})(globalThis);
