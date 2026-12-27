/* Past trades of a player, an item or one exact copy, and who owns an item now, from RoUtility's public API (routility.io/api).
   Asked for only when you press a button. Their one rule is a visible credit with a link, so the credit stays on this window. */
(function (root) {
  'use strict';
  const U = root.TallyUI, H = root.TallyHover, { h, S, L } = U, many = (n, w) => `${L.full(n)} ${w}${n === 1 ? '' : 's'}`;
  let win = null;
  const worth = (l) => { let v = 0, sure = true; for (const i of l) { const x = Number(i.value_then) || Number(i.rap) || 0; if (!x) sure = false; v += x; } return { v, sure: sure && l.length > 0 }; };
  /* Every kind of answer as one shape: who gave what, from the left person's side. */
  const shape = (kind, t) => (kind === 'player' ? { at: t.ts, who: t.partner, gave: t.gave || [], got: t.got || [], lop: t.lopsided } : { at: t.ts_latest || t.ts, a: t.side_a, b: t.side_b, gave: t.side_a_items || [], got: t.side_b_items || [], lop: t.lopsided });
  const id = (x) => /^\d{1,20}$/.test(String(x || ''));
  const person = (u) => (S.settings.streamer ? 'Hidden player' : !u || !u.name || !id(u.id) ? 'Private player' : h('a', { href: `https://www.roblox.com/users/${u.id}/profile`, target: '_blank', rel: 'noopener' }, u.name));

  function pics(l) {
    return h('div.hitems', {}, l.map((i) => { const it = { type: 'Asset', id: String(i.asset_id || ''), name: i.name || 'Item', inst: i.ciid || i.uaid || null }, n = h('div.hitem', { data: { id: it.id } }, U.img('Asset', it.id), h('span', {}, it.name)); if (id(it.id)) H.attach(n, () => U.resolve(it)); return n; }), l.length ? null : h('span.tly-dim', {}, 'Nothing Tally can see'));
  }
  /* What an item usually brings on top of its value when it goes alone for several items. The middle of the trades given, or null under three. */
  function usual(list, asset) {
    const l = [];
    for (const raw of list) { const t = shape('item', raw); if (t.lop) continue; for (const [one, many_] of [[t.gave, t.got], [t.got, t.gave]]) { if (one.length !== 1 || many_.length < 2 || String(one[0].asset_id) !== String(asset)) continue; const a = worth(one), b = worth(many_); if (a.sure && b.sure && Math.abs(b.v / a.v - 1) <= 0.6) l.push({ pct: (b.v / a.v - 1) * 100, by: b.v - a.v }); } }
    const mid = (k) => { const s = l.map((x) => x[k]).sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
    return l.length < 3 ? null : { n: l.length, pct: mid('pct'), by: mid('by') };
  }
  function row(kind, raw, live) {
    const t = shape(kind, raw), a = worth(t.gave), b = worth(t.got), sure = a.sure && b.sure, d = b.v - a.v, when = new Date(t.at * 1000), dt = h('span.tly-dim', { title: when.toLocaleString() }, live ? L.ago(+when) : when.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }));
    const side = (title, l, w) => h('div.hside', {}, h('header', {}, h('span.tly-dim', {}, title), h('b.tly-num', {}, w.v ? `${w.sure ? '' : 'about '}${L.full(w.v)}` : 'No value')), pics(l));
    return h('article.hrow', {}, h('div.hhead', {}, kind === 'player' ? h('b', {}, 'With ', person(t.who)) : h('b', {}, person(t.a), ' and ', person(t.b)), dt, t.lop ? h('span.hlop', { title: 'One side is worth far more, so Robux or something else was probably added.' }, 'Lopsided') : null, kind === 'player' && sure ? h('b.tly-num.hnet', { data: { v: d > 0 ? 'up' : d < 0 ? 'dn' : '' } }, `${L.signed(d, L.full) || '0'} (${L.pctText(a.v ? (d / a.v) * 100 : 0)})`) : live && sure && d ? h('span.tly-num.tly-dim.hnet', {}, `${L.full(Math.abs(d))} apart (${Math.round((Math.abs(d) / Math.max(a.v, b.v)) * 1000) / 10}%)`) : null),
      h('div.hsides', {}, side(kind === 'player' ? 'They gave' : [person(t.a), ' gave'], t.gave, a), side(kind === 'player' ? 'They got' : [person(t.b), ' gave'], t.got, b)));
  }

  /* One owner of the item, with a way to start an offer to them. */
  function owner(q, o) {
    const mine = q.me && String(q.me) === o.id, seen = o.now ? 'Online now' : o.seen ? `Online ${L.ago(o.seen * 1000)}` : 'Last online unknown';
    return h('article.hown', {}, S.settings.streamer ? h('span.tly-img.av') : U.img('User', o.id), h('div', {}, h('b', {}, mine ? 'You' : person(o)), h('span.tly-dim', {}, [seen, o.since ? `got it ${L.ago(o.since * 1000)}` : '', o.serial ? `serial #${L.full(o.serial)}` : '', o.hold ? 'on hold' : ''].filter(Boolean).join(', '))),
      mine ? null : h('div.tly-acts', {}, h('button.tly-btn', { type: 'button', onclick: () => open(win.host, { user: o.id, name: o.name, me: q.me, from: q }) }, 'Past trades'), h('button.tly-btn', { type: 'button', title: 'Opens the Builder with this item on their side', onclick: () => root.TallyDesk.build({ user: o.id, name: o.name, item: { type: 'Asset', id: String(q.item), name: q.name, inst: o.copy } }) }, 'Build offer')));
  }

  function close() { if (!win) return false; const w = win; win = null; w.el.remove(); H.hide(); if (w.back && w.back.isConnected) w.back.focus(); return true; }
  /* q: { user, name } or { item, copy, name, tab: 'owners' }. `from` is what the back button returns to. */
  function open(host, q) {
    close(); H.hide();
    const me = { host, tab: q.tab === 'owners' && !q.user ? 'owners' : 'trades', sort: 'online', raw: [], kind: q.user ? 'player' : 'item', range: 'all', page: 0, pages: 1, rows: [], total: 0, busy: false, error: '', back: host.getRootNode().activeElement }, list = h('div.hlist'), bar = h('div.hbar');
    const seg = (opts, v, go, label) => h('div.seg', { role: 'group', 'aria-label': label }, opts.map(([k, t]) => h('button', { type: 'button', 'aria-pressed': String(k === v), onclick: () => { if (k !== v) go(k); } }, t)));
    const paint = () => {
      const own = me.tab === 'owners', views = q.user ? null : seg([['trades', 'Past trades'], ['owners', 'Owners']], me.tab, (k) => { me.tab = q.tab = k; load(true); }, 'What to show');
      if (own) bar.replaceChildren(views, seg([['online', 'Online lately'], ['new', 'Newest owners'], ['serial', 'Serial']], me.sort, (k) => { me.sort = k; load(true); }, 'Order'), me.page && !me.error ? h('span.tly-dim', {}, `${L.full(me.total)} with a visible owner${me.hidden ? `, ${L.full(me.hidden)} hidden` : ''}`) : '');
      else bar.replaceChildren(...[views, q.copy && !q.user ? seg([['item', 'Every copy'], ['copy', 'This copy']], me.kind, (k) => { me.kind = k; load(true); }, 'Which copies') : null, seg([['all', 'All time'], ['30d', '30 days'], ['7d', '7 days']], me.range, (k) => { me.range = k; load(true); }, 'Period'), me.page && !me.error ? h('span.tly-dim', {}, `${many(me.total, 'trade')} found`) : null].filter(Boolean));
      const more = !me.busy && !me.error && me.page && me.page < me.pages;
      const u = !own && me.kind === 'item' && me.raw.length ? usual(me.raw, q.item) : null;
      list.classList.toggle('own', own);
      list.replaceChildren(...[u ? h('p.husual', {}, 'Traded alone for several items, it usually brings back ', h('b.tly-num', { data: { v: u.pct >= 0 ? 'up' : 'dn' } }, `${Math.round(Math.abs(u.pct) * 10) / 10}% ${u.pct >= 0 ? 'more' : 'less'}`), ` than its value, about ${L.full(Math.round(Math.abs(u.by)))}.`, h('span.tly-dim', {}, ` From ${u.n} of the trades below.`)) : null, ...me.rows, me.busy ? h('div.hwait', { role: 'status' }, h('span.spin'), own ? 'Loading owners' : 'Loading past trades') : null,
        me.error ? h('div.hwait', {}, h('p', {}, me.error), h('button.tly-btn', { type: 'button', onclick: () => load() }, 'Try again')) : !me.busy && !me.rows.length ? h('div.hwait', {}, h('p', {}, own ? 'RoUtility doesn’t list any owners for this item.' : me.range === 'all' ? 'RoUtility hasn’t seen any completed trades here.' : 'No trades in this period.')) : null,
        more ? h('button.tly-btn.wide', { type: 'button', onclick: () => load() }, 'Show more') : null].filter(Boolean));
    };
    async function load(fresh) {
      if (fresh) Object.assign(me, { page: 0, pages: 1, rows: [], raw: [], total: 0, error: '', busy: false }); if (me.busy) return;
      const run = me.run = {}; me.busy = true; me.error = ''; paint();
      const own = me.tab === 'owners', r = own ? await U.ask('owners', { id: String(q.item), sort: me.sort, page: me.page }) : await U.ask('history', { kind: me.kind, id: String(me.kind === 'player' ? q.user : me.kind === 'copy' ? q.copy : q.item), range: me.range, page: me.page + 1 });
      if (win !== me || me.run !== run) return; me.busy = false;
      if (!r || !r.ok) me.error = r && r.wait ? `RoUtility asked for a break. Try again in ${L.span(r.wait)}.` : 'RoUtility didn’t answer.';
      else if (own) { me.page = r.page + 1; me.pages = r.more ? me.page + 1 : me.page; me.total = r.known; me.hidden = r.hidden; me.rows.push(...r.list.map((o) => owner(q, o))); }
      else { me.raw.push(...r.trades); me.page = r.page; me.pages = r.pages; me.total = r.total; me.rows.push(...r.trades.map((t) => row(me.kind, t))); }
      paint();
    }
    const title = q.user ? `Past trades${q.name && !S.settings.streamer ? ` of ${q.name}` : ''}` : q.name || 'This item';
    me.el = h('div.pback', { onmousedown: (e) => { if (e.target === e.currentTarget) close(); } }, h('div.pwin.hwin', { role: 'dialog', 'aria-modal': 'true', 'aria-label': title, tabindex: -1 }, h('header', {}, q.from ? h('button.tly-btn.sq.ghost', { type: 'button', 'aria-label': 'Back', title: 'Back', onclick: () => open(host, q.from) }, U.icon('back', 20)) : null, h('h2', {}, title), h('button.tly-btn.sq.ghost', { type: 'button', 'aria-label': 'Close', onclick: close }, U.icon('x', 20))), bar, list,
      h('footer.hcredit', {}, h('span', {}, 'Data from ', h('a', { href: 'https://routility.io', target: '_blank', rel: 'noopener' }, 'RoUtility')), h('span.tly-dim', {}, 'Worked out from items changing hands, so some trades are missing. Uses RoUtility’s values from that day, or RAP.'))));
    win = me; host.append(me.el); me.el.firstChild.focus(); load();
  }
  root.TallyHistory = { open, close, shape, worth, usual, row };
})(globalThis);
