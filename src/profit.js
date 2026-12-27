/* The Profit tab: what trading has gained or lost you, and where it went. */
(function (root) {
  'use strict';
  const U = root.TallyUI, N = root.TallyNet, H = root.TallyHover, K = root.TallyBook, { h, S, L } = U, { day, span } = K, A = root.TallyCoach, I = root.TallyIdeas;
  const P = { days: 30, by: 'worth', book: null, open: null, row: null, more: 12, a: null, b: null, tip: null, extra: null, sort: 'new', q: '', on: null, goal: false, loading: null };
  let C = null, box = null, timer = 0;
  const num = (v, c = '') => h(`span.tly-num${c}`, {}, v), tone = (n) => (n > 0 ? '.up' : n < 0 ? '.dn' : '');
  const money = (n) => num(L.signed(n, L.full) || '0', tone(n)), many = (n, w) => `${L.full(n)} ${w}${n === 1 ? '' : 's'}`;

  const refresh = () => (P.loading ??= Promise.all([K.load(C.me()), more()]).then(([b, x]) => { P.book = b; P.extra = x; paint(); }).finally(() => { P.loading = null; }));
  /* Your trade rules, how the market moved, and how fast your items sell: used by What to improve. */
  async function more() {
    const d = await chrome.storage.local.get(['rules', 'market', 'inv']), mine = d.inv && d.inv.me === String(C.me()) ? d.inv.items : [];
    const ids = [...new Set(mine.map((i) => (L.lookup(S.db, i) || {}).id).filter(Boolean))];
    return { R: I.readRules(d.rules) || I.RULES, market: d.market ? d.market.m : null, facts: (ids.length && await U.ask('factsSaved', { ids }).catch(() => null)) || {} };
  }
  /* Reading happens in the background anyway. While this tab is open it just gets asked to hurry. */
  async function run() {
    if (P.running) return;
    P.running = true; P.error = null; status();
    while (box && box.isConnected && C.isOpen()) {
      const r = await U.ask('sync');
      await refresh();
      if (r && r.ok && r.complete) break;
      if (!r || !r.ok || r.busy) { P.error = r && r.busy ? 'Tally is going easy on Rolimons, so this continues on its own' : `${(r && r.error) || 'Roblox didn’t answer'}. Trying again shortly`; status(); await N.wait(12e3); P.error = null; }
    }
    P.running = false; status();
  }
  chrome.storage.onChanged.addListener((c) => {
    if (!box || !box.isConnected || !(c.sync || c.inv)) return;
    if (c.sync && P.book && c.sync.newValue && c.sync.newValue.me === P.book.me) { P.book.sync = c.sync.newValue; status(); }
    const s = c.sync && c.sync.newValue, o = c.sync && c.sync.oldValue;
    if (c.inv || !o || s.got !== o.got || s.read !== o.read) { clearTimeout(timer); timer = setTimeout(refresh, 700); }
  });
  function status() {
    const n = box && box.querySelector('.psync'); if (!n) return;
    const r = P.sum, s = P.book && P.book.sync;
    let text = '';
    if (r && !r.exact) text = r.unread || !P.book.listed ? `Estimate. Still reading your trades${s && s.trades ? `, ${L.full(s.read)} of ${L.full(s.trades)}` : ''}.` : `Estimate. Exact once ${many(r.prices, 'more old price')} ${r.prices === 1 ? 'is' : 'are'} read.`;
    if (text && P.error) text += ` ${P.error}.`;
    n.hidden = !text; n.replaceChildren(h('span.spin'), text);
  }

  const WORDS = {
    over: ['Overpaying', (g) => `${many(g.n, 'trade')} where you gave at least 5% extra`],
    small: ['Small overpays', (g) => `${many(g.n, 'trade')} where you gave up to 5% extra`],
    proj: ['Projected items', (g) => `${many(g.n, 'item')} you took while projected, then lost value`],
    weak: ['Low-demand items', (g) => `${many(g.n, 'item')} rated Low or Terrible when you took them, then dropped`],
    drop: ['Items that dropped', (g) => `${many(g.n, 'item')} lost value while you held them`],
    won: ['Trades you won', (g) => `${many(g.n, 'trade')} where you got more than you gave`],
    rose: ['Items that went up', (g) => `${many(g.n, 'item')} gained value while you held them`],
  };
  function headline(g, r) {
    const amt = L.full(-g.sum);
    if (g.k === 'over' || g.k === 'small') {
      const up = g.list.filter((x) => x.kind === 'upgrade'), avg = L.sum(g.list, (x) => -x.pct) / g.n;
      return [`Overpaying cost you the most: ${amt}.`, `You gave ${avg.toFixed(1).replace(/\.0$/, '')}% extra on average across ${many(g.n, 'trade')}.${up.length * 2 > g.n ? ' Most were upgrades, so that’s where to push for a smaller overpay.' : ''}`];
    }
    if (g.k === 'proj') return [`Projected items cost you the most: ${amt}.`, 'Their RAP was pushed up before you took them. Watch for the yellow Projected tag before you accept.'];
    if (g.k === 'weak') return [`Low-demand items cost you the most: ${amt}.`, 'They already had weak demand when you took them. Ask for more on top when an item is rated Low or Terrible.'];
    const top = [...g.list].sort((a, b) => a.change - b.change)[0];
    return [`Holding items that dropped cost you the most: ${amt}.`, `The biggest was ${top.e.name}, down ${L.full(-top.change)} while you had it. ${r.trading >= 0 ? 'Your trades themselves gained value.' : 'Your trades lost value too.'}`];
  }
  const pics = (s) => h('span.minis', {}, s.items.map((i) => { const n = h('span.mini', {}, U.img(i.type, i.id)); H.attach(n, () => i); return n; }), s.robux ? h('em.tly-num', {}, `+${L.short(s.robux)} R$`) : null);
  const itemLine = (l) => h('div.pit', {}, U.img(l.e.type, l.e.id), h('span', {}, h('b', {}, l.e.name), h('span.tly-dim', {}, `${day(l.in)} to ${l.out ? day(l.out) : 'now'}`)), h('span.tly-num.tly-dim', {}, `${L.full(l.base)} to ${L.full(l.base + l.change)}`), money(l.change));
  function tradeLine(t) {
    const on = P.row === t.id;
    return h('div.ptrade', { data: { on, id: t.id } },
      h('button.ptr', { type: 'button', 'aria-expanded': String(on), onclick: () => { P.row = on ? null : t.id; paint(); } }, h('span', {}, h('b', {}, U.who(t.user)), h('span.tly-dim', {}, day(t.at))), h('span.swap', {}, pics(t.give), U.icon('to', 18), pics(t.get)), h('span.pn', {}, money(t.gain), h('span.tly-dim', {}, L.pctText(t.pct))), h('span.pn', {}, money(t.since), h('span.tly-dim', {}, 'since'))),
      on ? h('div.pmore', {}, h('div', {}, h('h4', {}, `On ${day(t.at)}`), U.pills(t.then)), h('div', {}, h('h4', {}, 'At today’s values'), U.pills(t.now)), h('div.tly-acts', {}, C.btn([U.icon('copy', 18), 'Proof'], () => C.proof({ id: t.id, at: t.at, status: 'Completed', give: t.give, get: t.get }))), t.exact ? null : h('p.tly-dim', {}, 'An old price is missing for an item here, so today’s is used for it.')) : null);
  }
  function groups(l, title, max) {
    return h('section', {}, h('h3', {}, title), l.map((g) => {
      const [name, text] = WORDS[g.k], on = P.open === g.k, trade = !!g.list[0].give;
      const sorted = on ? [...g.list].sort((a, b) => (trade ? Math.abs(b.gain) - Math.abs(a.gain) : Math.abs(b.change) - Math.abs(a.change))).slice(0, 12) : [];
      return h('div.leak', {}, h('button.lk', { type: 'button', 'aria-expanded': String(on), onclick: () => { P.open = on ? null : g.k; paint(); } }, h('b', {}, name), money(g.sum), h('span.bar', { data: { v: g.sum < 0 ? 'loss' : 'win' } }, h('i', { style: { width: `${Math.max(1, (Math.abs(g.sum) / max) * 100)}%` } })), h('span.tly-dim', {}, text(g))),
        on ? h('div.lks', {}, sorted.map((x) => (trade ? tradeLine(x) : itemLine(x))), g.n > sorted.length ? h('p.tly-dim', {}, `The ${sorted.length} biggest of ${g.n}.`) : null) : null);
    }));
  }

  /* Opens one trade in the list below, whatever the list is showing. */
  function show(id) { P.row = id; P.q = ''; P.sort = 'new'; P.more = Math.max(P.more, P.sum.rows.findIndex((t) => t.id === id) + 1); paint(); box.querySelector(`.ptrades [data-id="${id}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }

  /* The two best and two worst trades of the period, leaving out any that would sit on top of another. */
  function peaks(r) {
    if (r.rows.length < 4 || !r.exact) return []; const wide = (r.points[r.points.length - 1].t - r.points[0].t) / 30, by = [...r.rows].sort((a, b) => b.gain - a.gain), out = [];
    for (const [l, ok] of [[by, (g) => g > 0], [[...by].reverse(), (g) => g < 0]]) { let n = 0; for (const t of l) { if (n === 2 || !ok(t.gain)) break; if (out.some((o) => Math.abs(o.t - t.at) < wide)) continue; out.push({ t: t.at, gain: t.gain, go: () => show(t.id) }); n++; } }
    return out;
  }
  /* What can be shown before your trades are read: what you own is already known. */
  function start(b) {
    if (!b) return C.loading('Opening your trades');
    if (!b.owned) { if (!P.asked) { P.asked = true; C.fresh().then(refresh, () => {}); } }
    const es = b.owned ? b.owned.map(U.resolve).sort((x, y) => y[P.by] - x[P.by]) : null, s = b.sync, of = s && s.trades, done = of ? Math.min(1, s.read / of) : 0;
    return h('div.phero.pstart', {}, h('div.ptop', {}, h('div', {}, h('span.tly-dim', {}, `Your items are worth, in ${P.by === 'rap' ? 'RAP' : 'value'}`), h('div.huge', {}, es ? num(L.full(L.sum(es, (e) => e[P.by]))) : h('span.pwait')), h('p.punder', {}, es ? `${many(es.length, 'limited')}. ${P.by === 'rap' ? 'Value' : 'RAP'} ${L.full(L.sum(es, (e) => (P.by === 'rap' ? e.worth : e.rap)))}.` : 'Counting your limiteds'))),
      es && es.length ? h('div.pitems', {}, es.slice(0, 8).map((e) => { const n = h('div.pitem', {}, U.img(e.type, e.id), h('span', {}, h('b', {}, e.name), num(L.full(e[P.by]), '.tly-dim'))); H.attach(n, () => e); return n; })) : null,
      h('div.pread', { role: 'status' }, h('span', {}, of ? `Reading your completed trades, ${L.full(s.read)} of ${L.full(of)}` : 'Reading your completed trades'), h('span.meter', {}, h('i', { style: { width: `${Math.max(2, done * 100)}%` } })), h('span.tly-dim', {}, 'Your profit shows here once they’re in. This only happens once, and carries on if you leave.')));
  }
  function hero(r) {
    const label = h('span.tly-dim'), big = h('div.huge'), under = h('p.punder'), word = P.by === 'rap' ? 'RAP' : 'value', flat = !r.exact;
    const say = (p) => {
      const v = p ? p.v : r.total, now = r.start === null ? null : r.start + v;
      label.textContent = p ? `Up to ${day(p.t)}` : P.days ? `Profit, ${span(P.days)}` : 'Profit, all time';
      big.replaceChildren(num(`${flat && !p ? '≈ ' : ''}${L.signed(v, L.full) || '0'}`, flat ? '' : tone(v)));
      under.replaceChildren(...(now === null ? [r.worthNow === null ? '' : `Your items are worth ${L.full(r.worthNow)} in ${word} now.`] : [`${L.full(r.start)} to ${L.full(now)} in ${word}`, r.start ? `, ${v < 0 ? 'down' : 'up'} ${Math.abs((v / r.start) * 100).toFixed(Math.abs(v / r.start) < .1 ? 1 : 0)}%` : '']));
    };
    say(null);
    return h('div.phero', {}, h('div.ptop', {}, h('div', {}, label, big, under), goalBox(r)),
      r.points.length > 1 ? K.line(r.points, { height: 230, scale: true, marks: peaks(r), tone: flat ? 'even' : r.total < 0 ? 'loss' : 'win', say, pick: P.book.owned ? (p) => { P.on = P.on && P.on.t === p.t ? null : p; paint(); } : null }) : null,
      P.on ? then(P.on) : P.book.owned && r.points.length > 1 ? h('p.tly-dim.phint', {}, 'Click the graph to see what you owned that day.') : null);
  }
  /* What you owned on a past day. */
  function then(p) {
    const l = L.ownedAt(P.book.trades, P.book.owned, p.t).map((i) => ({ ...L.resolveAt(S.db, i, P.book.hist, p.t), serial: i.serial })).sort((a, b) => b[P.by] - a[P.by]);
    return h('div.pthen', {}, h('div.sh', {}, h('h3', {}, `What you owned on ${day(p.t)}`), num(L.full(L.sum(l, (e) => e[P.by]))), C.btn(U.icon('x', 18), () => { P.on = null; paint(); }, '.sq.ghost', { 'aria-label': 'Close' })),
      h('div.pitems', {}, l.map((e) => { const n = h('div.pitem', {}, U.img(e.type, e.id), h('span', {}, h('b', {}, e.name), num(L.full(e[P.by]), '.tly-dim'))); H.attach(n, () => U.resolve(e)); return n; })));
  }
  function goalBox(r) {
    if (P.by === 'rap' || r.worthNow === null) return null;
    const g = K.goal(r.worthNow, P.pace);
    if (P.goal) {
      const go = (e) => { e.preventDefault(); const q = e.target.elements.goal.value.trim(), n = Number(q.replace(/[,\s]/g, '').replace(/k$/i, 'e3').replace(/m$/i, 'e6')), it = !q || n > 0 ? null : Object.values(S.db.items).find((i) => L.norm(i.acr) === L.norm(q)) || Object.values(S.db.items).filter((i) => L.norm(i.name).includes(L.norm(q))).sort((a, b) => a.name.length - b.name.length)[0]; const v = n > 0 ? n : it ? it.value || it.rap : 0; if (q && !v) { e.target.querySelector('p').textContent = 'No limited has that name. Type a number or an item.'; return; } P.goal = false; e.target.elements.goal.blur(); U.setting('goal', v || null).then(paint); };
      return h('form.pgoal', { onsubmit: go }, h('label', { for: 'goal' }, 'Goal'), h('div.row', {}, h('input', { id: 'goal', name: 'goal', type: 'text', placeholder: '100k, or an item name', value: S.settings.goal ? L.full(S.settings.goal) : '', autocomplete: 'off' }), h('button.tly-btn.main', { type: 'submit' }, 'Save')), h('p.tly-dim', {}, 'Leave it empty to remove the goal.'));
    }
    const edit = () => { P.goal = true; paint(); box.querySelector('#goal').focus(); };
    if (!g) return C.btn('Set a goal', edit);
    return h('button.pgoal', { type: 'button', title: 'Change your goal', onclick: edit }, h('span', {}, h('b', {}, `Goal ${L.full(g.g)}`), num(`${Math.floor(g.part * 100)}%`)), h('span.meter', {}, h('i', { style: { width: `${g.part * 100}%` } })), h('span.tly-dim', {}, g.text));
  }
  function stats(r) {
    if (!r.rows.length) return null;
    const cell = (t, v, sub, go) => h(go ? 'button.pstat' : 'div.pstat', { type: go ? 'button' : null, onclick: go }, h('span.tly-dim', {}, t), h('b', {}, v), h('span.tly-dim', {}, sub));
    return h('div.pstats', {}, cell('Trades won', `${Math.round((r.won / r.rows.length) * 100)}%`, `${L.full(r.won)} of ${L.full(r.rows.length)}`), cell('Average trade', money(Math.round(r.trading / r.rows.length)), 'on the day'),
      cell('Best trade', money(r.best.gain), `${day(r.best.at)}, ${U.who(r.best.user)}`, () => show(r.best.id)), cell('Worst trade', money(r.worst.gain), `${day(r.worst.at)}, ${U.who(r.worst.user)}`, () => show(r.worst.id)));
  }
  function mine(r) {
    if (!P.book.owned || !r.mine.length) return null;
    const l = [...r.mine].sort((a, b) => b.now - a.now);
    return h('section', {}, h('h3', {}, 'Items you have now'), h('table.ptable', {}, h('thead', {}, h('tr', {}, ['Item', 'Got it', 'Then', 'Now', 'Change'].map((x) => h('th', {}, x)))), h('tbody', {}, l.slice(0, 30).map((m) => {
      const n = h('td', {}, h('span.pname', {}, U.img(m.e.type, m.e.id), h('span', {}, h('b', {}, m.e.name), m.e.projected ? h('span.tly-proj', {}, 'Projected') : m.e.demand === null ? null : h('span.tly-dim', {}, `Demand ${L.rating(m.e.demand)}`)))); H.attach(n, () => m.e);
      return h('tr', {}, n, h('td.tly-dim', {}, m.in ? day(m.in) : 'Not from a trade'), h('td', {}, num(m.known ? L.full(m.was) : '–')), h('td', {}, num(L.full(m.now))), h('td', {}, m.known ? money(m.change) : '–'));
    }))), l.length > 30 ? h('p.tly-dim', {}, `Your 30 biggest of ${l.length}.`) : null);
  }
  function months() {
    const l = L.months({ trades: P.book.trades, db: S.db, hist: P.book.hist, owned: P.book.owned, by: P.by });
    if (l.length < 2) return null;
    const hi = Math.max(0, ...l.map((m) => m.v)), lo = Math.min(0, ...l.map((m) => m.v)), all = hi - lo || 1, cap = h('p.mcap'), name = (t, long) => new Date(t).toLocaleDateString(undefined, long ? { month: 'long', year: 'numeric' } : { month: 'short' });
    const say = (m) => cap.replaceChildren(h('b', {}, name(m.t, true)), money(m.v), h('span.tly-dim', {}, many(m.n, 'trade'))); say(l[l.length - 1]);
    return h('section', {}, h('div.sh', {}, h('h3', {}, 'By month'), cap), h('div.mbars', { style: { '--n': String(l.length) } }, l.map((m) => h('div.mbar', { tabindex: 0, 'aria-label': `${name(m.t, true)}: ${L.signed(m.v, L.full) || '0'}`, onpointerenter: () => say(m), onfocus: () => say(m) }, h('span.mplot', {}, h('i', { data: { v: m.v < 0 ? 'loss' : 'win' }, style: { top: `${((hi - Math.max(0, m.v)) / all) * 100}%`, height: m.v ? `max(2px, ${(Math.abs(m.v) / all) * 100}%)` : '0' } }), h('u', { style: { top: `${(hi / all) * 100}%` } })), h('span.tly-dim', {}, name(m.t))))));
  }
  function every(r) {
    if (!r.rows.length) return null;
    const list = h('div.ptrades'), sort = { new: () => 0, best: (a, b) => b.gain - a.gain, worst: (a, b) => a.gain - b.gain, aged: (a, b) => a.since - b.since };
    const fill = () => {
      const q = L.norm(P.q), serial = /^#?[\d,]+$/.test(q) ? Number(q.replace(/[#,]/g, '')) : 0;
      const hit = (t) => !q || (!S.settings.streamer && [t.user && t.user.name, t.user && t.user.displayName].some((x) => L.norm(x).includes(q))) || [...t.give.items, ...t.get.items].some((i) => L.norm(i.name).includes(q) || L.norm(U.resolve(i).acr) === q || (serial && i.serial === serial));
      const l = r.rows.filter(hit).sort(sort[P.sort]);
      list.replaceChildren(...(l.length ? l.slice(0, P.more).map(tradeLine) : [h('p.tly-dim', {}, 'No completed trade here matches that. Pick All above to look further back.')]), ...(l.length > P.more ? [C.btn('Show more trades', () => { P.more += 60; fill(); }, '.wide')] : []));
    };
    fill();
    return h('section', {}, h('h3', {}, 'Every trade'), h('div.bar2', {}, C.search('Item, player or serial', P.q, (v) => { P.q = v; fill(); }), C.seg([['new', 'Newest'], ['best', 'Best'], ['worst', 'Worst'], ['aged', 'Lost most since']], P.sort, (v) => { P.sort = v; paint(); }, 'Sort trades')), list);
  }

  /* ---------- What to improve ---------- */
  const nameOf = (t, y) => new Date(t).toLocaleDateString(undefined, { month: 'long', ...(y || new Date(t).getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) });
  const one = (n) => `${Math.round(Math.abs(n) * 10) / 10}%`, signedPct = (n) => L.pctText(n) || '0%', dec = (n) => String(Math.round(n * 10) / 10);
  const KIND = { upgrade: 'upgrades', downgrade: 'downgrades', sidegrade: 'even swaps' }, list = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`);
  const biggest = (l, n = 3) => list(l.slice(0, n).map((x) => `${x.e.name} (${L.signed(x.change, L.full)})`));
  let memo = {};
  function study() {
    const b = P.book, all = L.months({ trades: b.trades, db: S.db, hist: b.hist, owned: b.owned, by: P.by }, 13).filter((m) => m.n || m.v);
    if (all.length < 2) return null;
    const last = all[all.length - 1], cur = all.find((m) => m.t === P.a) || (!last.n && new Date().getDate() < 5 ? all[all.length - 2] : last), i = all.indexOf(cur), others = all.filter((m) => m !== cur);
    const vs = others.find((m) => m.t === P.b) || (i > 0 && all[i - 1].n ? all[i - 1] : others.reduce((p, q) => (q.v > p.v ? q : p)));
    const k = [cur.t, vs.t, P.by, S.dbAt].join(); if (memo.k === k && memo.book === b && memo.extra === P.extra) return memo;
    const args = { trades: b.trades, db: S.db, hist: b.hist, owned: b.owned, by: P.by }, x = P.extra || { R: I.RULES, market: null, facts: {} }, m = A.month(args, cur.t), n = A.month(args, vs.t), today = P.sum;
    const wait = new Set([...m.missing, ...n.missing].filter((r) => { const h_ = b.hist[r]; return !h_ || (!h_.none && !(h_.rat ?? h_.at)); })).size;
    return (memo = { k, book: b, extra: P.extra, all, a: m, b: n, wait, gap: A.gap(m, n), sizes: A.sizes(m, x.market), before: A.sizes(n, x.market), tips: A.advise({ a: m, b: n, R: x.R, db: S.db, facts: x.facts, mk: x.market, mine: today.mine, worthNow: today.worthNow }), good: A.worked(m.total > n.total ? m : n), market: x.market });
  }
  /* What each finding says: title, what happened, what to do about it. */
  const TIPS = {
    over: (x) => ['You overpaid on upgrades', `${many(x.n, 'upgrade')} went past your own limit. The worst was ${one(x.op)} overpay where your limit is ${one(x.lim)}. The amount is what you gave above that limit.`, 'Stop at your limit and send it to another owner instead. If they want a little more, offer a small add rather than a bigger item.'],
    low: (x) => ['You took too little on downgrades', `${many(x.n, 'downgrade')} paid less than your own minimum. The lowest was ${signedPct(x.op)} where you ask for at least ${one(x.lim)}. The amount is what was missing.`, 'When you split a bigger item, the other person is upgrading, so they should overpay. Counter at your minimum before you accept.'],
    even: (x) => ['You lost on even swaps', `${many(x.n, 'trade')} for something about the same size left you with less.`, 'An even swap should at least break even in value, or get you clearly better demand.'],
    proj: (x) => ['You took projected items', `${many(x.n, 'item')} had an inflated RAP when you took ${x.n === 1 ? 'it' : 'them'}, then fell: ${biggest(x.items)}.`, 'Don’t count a projected item at full RAP. Check its usual sale price on the item card first.'],
    weak: (x) => ['You took low-demand items that fell', `${many(x.n, 'item')} rated Low or Terrible when you took ${x.n === 1 ? 'it' : 'them'}: ${biggest(x.items)}.`, 'Only take these with extra on top, and pass them on quickly.'],
    drop: (x) => ['Items fell while you held them', `${many(x.n, 'item')} lost value: ${biggest(x.items)}. ${x.kept ? `You still had ${x.kept === x.n ? (x.n === 1 ? 'it' : 'all of them') : x.kept} at the end of the month.` : 'You’ve traded them all since.'}`, 'If an item starts dropping, trade it while people still count it at the old value. Look for the Lowering and May drop tags.'],
    early: (x) => ['Items went up after you gave them away', `${many(x.n, 'item')} rose at least 5% since: ${biggest(x.items)}.`, 'Nobody calls every one of these. Just ask for more when the item you’re giving has a Rising or May rise tag.'],
    pace: (x, s) => ['You traded less', `${many(s.a.n, 'trade')} in ${Math.round(s.a.days)} days. At ${nameOf(s.b.t)}’s pace it would have been about ${x.want}, and those trades earned ${L.full(x.per)} each on average. This is what the missing ones might have made.`, 'More good offers sent means more trades accepted. Suggest and Best combination in Builder can find them for you.'],
    gap: (x) => [`${x.days} days without a trade`, `Nothing went through from ${day(x.from)} to ${day(x.to)}.`, 'Offers go stale. Cancel ones older than a few days and send new ones.'],
    mix: (x, s) => ['Fewer downgrades', `Downgrades were ${Math.round(x.sa * 100)}% of your trades, against ${Math.round(x.sb * 100)}% in ${nameOf(s.b.t)}, when they made you ${L.full(x.y.gain)}.`, 'After an upgrade, split that item back down. That’s where the overpay you gave comes back to you.'],
    market: (x) => [`Items worth ${x.name.toLowerCase()} are falling for everyone`, `${Math.round(x.part * 100)}% of what you held was this size. Across Rolimons it moved ${signedPct(x.p)} in the month, and yours moved ${signedPct(x.mine)}.${x.best ? ` Items worth ${x.best.name.toLowerCase()} did best: ${signedPct(x.best.p)}, with ${x.best.up} raised and ${x.best.dn} cut.` : ''}`, x.best ? 'Consider holding less at this size until it turns, and more where values are still being raised.' : 'Consider holding these for less time until it turns.'],
    demand: (x, s) => ['You took items with lower demand', `The average demand of what you got was ${x.a.toFixed(1)} out of 4, against ${x.b.toFixed(1)} in ${nameOf(s.b.t)}.`, 'Low demand makes the next trade slower and cheaper. Aim for Normal (2) or better.'],
    rap: (x) => ['Value up, but RAP down', `${many(x.n, 'winning trade')} dropped your RAP by over 10%, ${L.full(x.sum)} in total. Some traders go by RAP, so those items can be harder to move.`, 'It’s fine for items with good demand. For the rest, look for a trade that doesn’t cost RAP.'],
    stuck: (x) => ['Items sitting still', `${many(x.n, 'item')} worth ${L.full(x.worth)} (${Math.round(x.part * 100)}% of everything you own) ${x.n === 1 ? 'has' : 'have'} been with you over 30 days without going up.`, 'Put these in your next offers first. They can’t earn anything until they move.'],
    slow: (x) => ['Slow sellers', `${many(x.n, 'item')} worth ${L.full(x.worth)} sell less than once a day.`, 'Give these away first, as part of a bigger trade.'],
    one: (x) => ['Most of your value is in one item', `${x.e.name} is ${Math.round(x.part * 100)}% of everything you own, so one value cut to it hits your whole total.`, 'Splitting it spreads the risk, and a downgrade usually pays extra.'],
  };
  function tip(x, s) {
    const [name, text, todo] = TIPS[x.k](x, s), l = x.trades || x.items || [], on = P.tip === x.k;
    return h('div.tip', {}, h('div.sh', {}, h('h4', {}, name), x.cost === null ? null : num(`−${L.full(x.cost)}`, '.dn')), h('p', {}, text), h('p.todo', {}, h('b', {}, 'Next time: '), todo),
      l.length ? h('button.tlink', { type: 'button', 'aria-expanded': String(on), onclick: () => { P.tip = on ? null : x.k; paint(); } }, on ? 'Hide' : `Show ${l.length === 1 ? 'it' : `the ${l.length > 12 ? `12 biggest of ${l.length}` : l.length}`}`) : null,
      on ? h('div.lks', {}, l.slice(0, 12).map((y) => (x.trades ? tradeLine(y) : itemLine(y)))) : null);
  }
  function improve() {
    if (!P.book.listed || P.sum.unread) return null;
    const s = study(); if (!s) return h('section.improve', {}, h('h3', {}, 'What to improve'), h('p.tly-dim', {}, 'This compares two months, so it starts once you have trades in two different ones.'));
    const { a, b, gap } = s, an = nameOf(a.t), bn = nameOf(b.t), pick = (v, skip, set, label) => h('select', { 'aria-label': label, onchange: (e) => { set(Number(e.target.value)); P.tip = null; paint(); } }, [...s.all].reverse().filter((m) => m.t !== skip).map((m) => h('option', { value: String(m.t), selected: m.t === v }, `${nameOf(m.t, true)} (${L.signed(m.v, L.short) || '0'})`)));
    const head = h('div.sh', {}, h('h3', {}, 'What to improve'), h('div.vs', {}, pick(a.t, null, (t) => { P.a = t; if (P.b === t) P.b = null; }, 'Month to look at'), h('span.tly-dim', {}, 'against'), pick(b.t, a.t, (t) => { P.b = t; }, 'Month to compare with')));
    const WHY = {
      count: a.n === b.n ? ['Mix of trades', `${a.n} in both months, but not the same upgrades, downgrades and even swaps`] : ['Number of trades', `${a.n} against ${b.n}`], size: ['Size of your trades', `${L.full(a.avg)} given on average, against ${L.full(b.avg)}`], edge: ['What you made per trade', `${signedPct(a.pct)} of what you gave, against ${signedPct(b.pct)}`],
      rise: ['Items that went up', `${L.signed(a.up, L.full) || '0'} against ${L.signed(b.up, L.full) || '0'}`], fall: ['Items that went down', `${L.signed(a.down, L.full) || '0'} against ${L.signed(b.down, L.full) || '0'}`],
    };
    const max = Math.max(1, ...gap.list.map((x) => Math.abs(x.v))), side = gap.diff < 0 ? gap.list.filter((x) => x.v < 0) : gap.list.filter((x) => x.v > 0).reverse(), worse = gap.diff < 0;
    // The cause can point the other way from the plain count: more trades make things worse when those trades lose.
    const SAY = {
      count: a.n === b.n ? 'a different mix of trades' : a.n > b.n ? (worse ? 'more trades that lost value' : 'more trades') : worse ? 'fewer trades' : 'fewer trades that lost value',
      size: (a.avg < b.avg) === worse ? (worse ? 'smaller trades' : 'bigger trades') : worse ? 'bigger trades that lost value' : 'smaller losing trades',
      edge: (a.pct < b.pct) === worse ? (worse ? 'making less on each trade' : 'making more on each trade') : 'how each type of trade paid', rise: worse ? 'items going up less' : 'items going up more', fall: worse ? 'items losing more value' : 'items losing less value',
    };
    const pace = a.over ? null : (a.total / a.days) * ((new Date(new Date(a.t).getFullYear(), new Date(a.t).getMonth() + 1, 1) - a.t) / 864e5);
    const answer = h('div.answer', {}, h('p.big', {}, `${an} is `, num(L.full(Math.abs(gap.diff)), gap.diff < 0 ? '.dn' : '.up'), ` ${gap.diff < 0 ? 'behind' : 'ahead of'} ${bn}${a.over ? '' : ' so far'}.`),
      h('p', {}, side.length ? `Mostly from ${list(side.slice(0, 2).map((x) => `${SAY[x.k]} (${L.signed(x.v, L.full)})`))}.` : 'Both months came out about the same.', pace === null || a.days < 5 ? '' : ` ${an} has made ${L.signed(a.total, L.full) || '0'} in ${Math.round(a.days)} days. At that pace it ends near ${L.signed(pace, L.full) || '0'}.`),
      Math.min(a.n, b.n) < 5 ? h('p.tly-dim', {}, `${a.n <= b.n ? an : bn} only has ${many(Math.min(a.n, b.n), 'trade')}, so one trade can change a lot here.`) : null, s.wait ? h('p.tly-dim', {}, `Estimate. ${many(s.wait, 'old price')} still being read.`) : null);
    const odd = (x) => (x.k === 'count' ? a.n !== b.n && (a.n > b.n) !== (x.v > 0) : x.k === 'size' ? (a.avg > b.avg) !== (x.v > 0) : x.k === 'edge' && (a.pct > b.pct) !== (x.v > 0));
    const why = h('div', {}, h('h4', {}, `Where the difference came from`), gap.list.map((x) => h('div.cause', {}, h('b', {}, WHY[x.k][0]), money(x.v), h('span.bar', { data: { v: x.v < 0 ? 'loss' : 'win' } }, h('i', { style: { width: `${Math.max(1, (Math.abs(x.v) / max) * 100)}%` } })), h('span.tly-dim', {}, WHY[x.k][1], odd(x) ? '. Split by type of trade, so losing trades count against you' : ''))), h('div.cause.sumup', {}, h('b', {}, 'Total difference'), money(gap.diff)));
    const g = s.good, gn = nameOf(a.total > b.total ? a.t : b.t), better = a.total > b.total ? a : b;
    const good = better.total > 0 ? h('div', {}, h('h4', {}, `What worked in ${gn}`), h('p', {}, g.kind ? `Your ${KIND[g.kind.kind]} earned the most: ${L.full(g.kind.gain)} from ${many(g.kind.n, 'trade')}, ${signedPct(g.kind.pct * 100)} on average. ` : '', better.up > 0 ? `Items you held rose ${L.full(better.up)}. ` : '', g.trades.length >= 3 && g.tops > better.total * 0.5 ? `Your three best trades made ${L.full(g.tops)}, so part of ${gn} was a few big wins. Expect some months to be smaller.` : ''),
      g.trades.length ? h('button.tlink', { type: 'button', 'aria-expanded': String(P.tip === 'good'), onclick: () => { P.tip = P.tip === 'good' ? null : 'good'; paint(); } }, P.tip === 'good' ? 'Hide' : 'Show the best trades and items') : null, P.tip === 'good' ? h('div.lks', {}, g.trades.map(tradeLine), g.items.map(itemLine)) : null) : null;
    const tips = h('div', {}, h('h4', {}, `What cost you in ${an}`), s.tips.length ? s.tips.map((x) => tip(x, s)) : h('p', {}, 'Nothing stands out. No trade broke your rules and nothing you held fell.'), s.tips.filter((x) => x.cost !== null).length > 1 ? h('p.tly-dim', {}, 'Some of these overlap, so don’t add them up. Limits come from your trade rules in Suggest.') : null);
    const th = (l) => h('thead', {}, h('tr', {}, l.map((x) => h('th', {}, x)))), row = (n, x, y, f, good_ = 1) => { const d = x === null || y === null ? 0 : (x - y) * good_; return h('tr', {}, h('td', {}, n), h('td', {}, x === null ? '–' : num(f(x), Math.abs(d) < 1e-9 || !good_ ? '' : d > 0 ? '.up' : '.dn')), h('td', {}, y === null ? '–' : num(f(y)))); };
    const sg = (n) => L.signed(n, L.full) || '0', all = L.full, k = (m, q) => m.kinds[q];
    const bySize = s.sizes.length ? h('div', {}, h('h4', {}, `${an} by size of item`), h('div.wide', {}, h('table.ptable.five', {}, th(['Worth', 'Trades', 'Made on trades', 'Your items moved', ...(s.market ? ['Everyone’s moved'] : [])]), h('tbody', {}, s.sizes.map((x) => h('tr', {}, h('td', {}, x.name), h('td', {}, num(all(x.n))), h('td', {}, x.n ? money(x.gain) : '–'), h('td', {}, x.pct === null ? '–' : num(signedPct(x.pct), tone(x.pct))), s.market ? h('td', {}, x.market === null ? '–' : num(signedPct(x.market), tone(x.market))) : null))))), s.market ? h('p.tly-dim', {}, 'Everyone’s is how all items of that size with a Rolimons value moved in the same month.') : null) : null;
    const table = h('div', {}, h('h4', {}, 'Side by side'), h('table.ptable.three', {}, th(['', an, bn]), h('tbody', {}, [
      row('Profit', a.total, b.total, sg), row('Profit a day', a.total / a.days, b.total / b.days, sg), row('From trades', a.trading, b.trading, sg), row('From items changing value', a.holding, b.holding, sg),
      row('Trades', a.n, b.n, all), row('Trades a week', (a.n / a.days) * 7, (b.n / b.days) * 7, dec), row('Days you traded on', a.active, b.active, all), row('Longest break', a.gap, b.gap, (x) => many(Math.floor(x), 'day'), -1), row('Different players', a.people, b.people, all),
      row('Trades won', a.n ? (a.won / a.n) * 100 : null, b.n ? (b.won / b.n) * 100 : null, (x) => `${Math.round(x)}%`), row('Average size', a.n ? a.avg : null, b.n ? b.avg : null, all), row('Made on what you gave', a.n ? a.pct : null, b.n ? b.pct : null, signedPct),
      ...['upgrade', 'downgrade', 'sidegrade'].flatMap((q) => (k(a, q).n || k(b, q).n ? [row(KIND[q][0].toUpperCase() + KIND[q].slice(1), k(a, q).n, k(b, q).n, all, 0), row(`Average ${{ upgrade: 'upgrade', downgrade: 'downgrade', sidegrade: 'even swap' }[q]}`, k(a, q).n ? k(a, q).pct * 100 : null, k(b, q).n ? k(b, q).pct * 100 : null, signedPct)] : [])),
      row('Best trade', a.g.best ? a.g.best.gain : null, b.g.best ? b.g.best.gain : null, sg), row('Worst trade', a.g.worst ? a.g.worst.gain : null, b.g.worst ? b.g.worst.gain : null, sg), row(P.by === 'rap' ? 'RAP from trades' : 'RAP won or lost in trades', a.rapGain, b.rapGain, sg),
      row('Demand of what you got', a.demand, b.demand, (x) => `${x.toFixed(1)} of 4`), row('Projected items taken', a.projected, b.projected, all, -1), row('Days you kept an item', a.keep, b.keep, dec, 0),
    ])));
    return h('section.improve', {}, head, answer, h('div.pcols', {}, why, good), tips, bySize, table);
  }

  function paint() {
    if (!box || !S.db) return;
    const top = box.scrollTop, b = P.book, typing = box.querySelector('input:focus');
    if (typing && P.sum) { status(); return; } // don't pull the box out from under someone typing
    const bar = h('div.bar2.pbar', {}, C.seg(K.DAYS, P.days, (v) => { P.days = v; P.open = P.row = P.on = null; paint(); }, 'Period'), C.seg([['worth', 'Value'], ['rap', 'RAP']], P.by, (v) => { P.by = v; paint(); }, 'Count by'));
    const sync = h('div.psync.tly-dim', { role: 'status', hidden: true });
    let main;
    if (!b || (!b.trades.length && !b.listed)) { P.sum = null; main = [start(b)]; } else if (!b.trades.length) main = [C.empty('No completed trades yet', 'Once a trade goes through, this shows what it gained or lost you.')];
    else {
      const r = P.sum = K.sum(b, P.days, P.by);
      // A total from a handful of trades would only mislead, so wait until this period has been read.
      if (r.early) { P.sum = null; box.replaceChildren(bar, sync, start(b)); return; }
      P.pace = P.by === 'worth' ? (P.days === 90 ? r : K.sum(b, 90)) : null;
      const max = Math.max(1, ...[...r.leaks, ...r.wins].map((g) => Math.abs(g.sum))), hl = r.exact && r.leaks[0] && headline(r.leaks[0], r), kind = { upgrade: 'Upgrades', downgrade: 'Downgrades', sidegrade: 'Even swaps' };
      main = [hero(r), stats(r), hl ? h('div.problem', {}, h('h3', {}, hl[0]), h('p', {}, hl[1])) : null,
        r.exact && (r.leaks.length || r.wins.length) ? h('div.pcols', {}, r.leaks.length ? groups(r.leaks, 'What you lost on', max) : null, r.wins.length ? groups(r.wins, 'What you gained on', max) : null) : null,
        mine(r), b.listed && r.exact ? months() : null,
        r.kinds.length ? h('section', {}, h('h3', {}, 'By type of trade'), h('table.ptable.kinds', {}, h('thead', {}, h('tr', {}, ['Type', 'Trades', 'Average', 'Total'].map((x) => h('th', {}, x)))), h('tbody', {}, r.kinds.map((k) => h('tr', {}, h('td', {}, kind[k.k]), h('td', {}, num(L.full(k.n))), h('td', {}, num(L.pctText(k.pct) || '0%', tone(k.pct))), h('td', {}, money(k.sum))))))) : null,
        every(r), improve(),
        h('p.tly-dim.foot', {}, ['Counts trades only, not items bought or sold for Robux.', r.sold ? ` ${many(r.sold, 'item')} left your inventory another way, so later price changes on ${r.sold === 1 ? 'it aren’t' : 'them aren’t'} counted.` : '', ' Old prices come from Rolimons.'].join(''))];
    }
    box.replaceChildren(...[bar, sync, ...main].filter(Boolean));
    box.scrollTop = top; status();
  }
  function view(ctx) {
    C = ctx;
    if (P.me !== C.me()) Object.assign(P, { me: C.me(), asked: false, book: null, sum: null, on: null });
    box = h('div.page.profit');
    paint(); queueMicrotask(() => { refresh().catch(() => {}); run(); });
    return box;
  }
  root.TallyProfit = { view, paint, get on() { return !!(box && box.isConnected); } };
})(globalThis);
