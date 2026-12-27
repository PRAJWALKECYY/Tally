/* Market's Proofs: a collection of finished trades, newest first, each written the way traders post them, with the OP or LB worked out.
   Everyone's come from RoUtility's public list of completed trades and are only read while this is open. Yours come from the record in this browser. */
(function (root) {
  'use strict';
  const U = root.TallyUI, H = root.TallyHover, Y = root.TallyHistory, { h, S, L, icon } = U;
  const A = { who: 'all', kind: 'all', range: '30d', item: null, rows: [], next: null, at: 0, wait: '', load: false, mine: null, show: 30, own: new Set() };
  let C = null, box = null;
  const k = (n) => { const a = Math.abs(n); return a >= 1e6 ? `${+(n / 1e6).toFixed(2)}M` : a >= 1e3 ? `${+(n / 1e3).toFixed(1)}K` : L.full(n); }, nick = (e) => e.acr || e.name;

  /* What a trade was: the side with fewer items is what was traded for, and the other side is the offer. OP means the offer was worth more, LB less. */
  function read(p) {
    const [a, b] = p.sides, top = (s) => Math.max(0, ...s.items.map((e) => e.worth)), sum = (s) => L.sum(s.items, (e) => e.worth) + (s.robux || 0), n = (s) => s.items.length + (s.robux ? 1 : 0);
    const flip = n(a) !== n(b) ? n(a) < n(b) : top(a) > top(b), offer = flip ? b : a, goal = flip ? a : b, x = sum(offer), y = sum(goal), d = x - y;
    const list = (s) => [...s.items.map(nick), ...(s.robux ? [`${L.full(s.robux)} Robux`] : [])], sure = [a, b].every((s) => n(s) > 0 && s.items.every((e) => e.worth > 0));
    const word = !sure ? '' : d === 0 ? 'Even' : `${k(Math.abs(d))} ${d > 0 ? 'OP' : 'LB'}`, pct = y ? Math.round(Math.abs(d / y) * 1000) / 10 : 0;
    return { offer, goal, x, y, d, sure, word, pct, line: `${list(offer).join(' + ') || 'Unknown'} / ${list(goal).join(' + ') || 'Unknown'}`, sums: sure ? `${k(x)} v ${k(y)} (${d ? `${word} on ${list(goal).join(' + ')}` : 'even'})` : '' };
  }
  /* RoUtility's answer in the shape above, with its values from the day of the trade. */
  function fromPublic(raw) {
    const t = Y.shape('item', raw), side = (l, u) => ({ user: u && u.name ? { id: String(u.id || ''), name: u.name } : null, robux: 0, items: l.map((i) => { const e = U.resolve({ type: 'Asset', id: String(i.asset_id || ''), name: i.name || 'Item', inst: i.ciid || i.uaid || null }), rap = Number(i.rap) || 0, v = Number(i.value_then) || rap; return { ...e, rap: rap || e.rap, worth: v }; }) });
    return { id: `r${raw.trade_id || `${t.at}-${(t.gave[0] || {}).asset_id}-${(t.got[0] || {}).asset_id}`}`, at: t.at * 1000, lop: !!t.lop, sides: [side(t.gave, t.a), side(t.got, t.b)] };
  }
  const fromMine = (t, hist) => ({ id: `m${t.id}`, at: t.at, mine: t, sides: ['give', 'get'].map((s) => ({ user: s === 'give' ? null : t.get.user || t.user, robux: t[s].robux || 0, items: t[s].items.map((i) => L.resolveAt(S.db, i, hist, t.at)) })) });
  const big = (r) => r.sure && r.pct >= 10, has = (p, f) => p.sides.some((s) => s.items.some(f));

  async function load(more) {
    if (A.load) return; A.load = true; A.wait = ''; if (!more) { A.rows = []; A.next = null; A.show = 30; } const key = `${A.item ? A.item.id : ''}|${A.range}`; paint();
    const r = A.item ? await U.ask('history', { kind: 'item', id: A.item.id, range: A.range, page: more ? A.next : 1 }) : await U.ask('latest', { tier: 'all', older: more ? A.next : null });
    A.load = false; if (key !== `${A.item ? A.item.id : ''}|${A.range}`) return load();
    if (r && r.ok) { const have = new Set(A.rows.map((p) => p.id)); for (const p of r.trades.map(fromPublic)) if (!have.has(p.id)) { have.add(p.id); A.rows.push(p); } A.next = A.item ? (r.page < r.pages ? r.page + 1 : null) : r.next; A.at = r.at || Date.now(); } else A.wait = r && r.wait ? `RoUtility asked for a break. Try again in ${L.span(r.wait)}.` : 'RoUtility didn’t answer.';
    paint();
  }
  async function loadMine() { A.mine = 'wait'; const id = C.me(), b = id ? await root.TallyBook.load(id).catch(() => null) : null; A.mine = b ? b.trades.map((t) => fromMine(t, b.hist)).sort((x, y) => y.at - x.at) : []; paint(); }

  const person = (u, none) => (S.settings.streamer ? 'Hidden player' : !u || !u.name ? none : /^\d{1,20}$/.test(u.id || '') ? h('a', { href: `https://www.roblox.com/users/${u.id}/profile`, target: '_blank', rel: 'noopener' }, u.name) : u.name);
  const plain = (u, none) => (S.settings.streamer || !u || !u.name ? none : u.name);
  function text(p) { const r = read(p); return [r.line, r.sums, `S: ${plain(r.offer.user, p.mine && r.offer === p.sides[0] ? 'Me' : 'Private')}`, `R: ${plain(r.goal.user, p.mine && r.goal === p.sides[0] ? 'Me' : 'Private')}`, `Date: ${new Date(p.at).toLocaleDateString()}`].filter(Boolean).join('\n'); }
  function picture(p) {
    if (p.mine) return C.proof({ ...p.mine, status: 'Completed' });
    const r = read(p), side = (s, title) => ({ ...s, title }); C.proof({ id: p.id.replace(/\W/g, ''), at: p.at, status: 'Completed', then: 'RoUtility values on that day', text: text(p), give: side(r.offer, `${plain(r.offer.user, 'One side')} gave`), get: side(r.goal, `${plain(r.goal.user, 'The other side')} gave`) });
  }
  function card(p) {
    const r = read(p), me = p.mine ? (r.offer === p.sides[0] ? r.y - r.x : r.x - r.y) : 0, name = (s) => (p.mine && s === p.sides[0] ? 'You' : person(s.user, 'Private player'));
    const side = (s, v) => h('div.fside', {}, h('header', {}, h('span', {}, name(s), ' gave'), h('b.tly-num', {}, L.full(v))), h('div.fitems', {}, s.items.map((e) => { const n = h('button.fitem', { type: 'button', title: `Show proofs with ${e.name}`, onclick: () => pick(e) }, U.img(e.type, e.id), h('span', {}, e.name), h('b.tly-num', {}, k(e.worth))); H.attach(n, () => e); return n; }), s.robux ? h('div.fitem.frbx', {}, h('b.tly-num', {}, L.full(s.robux)), h('span', {}, 'Robux')) : null, s.items.length || s.robux ? null : h('span.tly-dim', {}, 'Nothing Tally can see')));
    const copy = h('button.tly-btn', { type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(text(p)); copy.lastChild.textContent = 'Copied'; } catch { copy.lastChild.textContent = 'Couldn’t copy'; } clearTimeout(copy.t); copy.t = setTimeout(() => { copy.lastChild.textContent = 'Copy text'; }, 1600); } }, icon('copy', 18), h('span', {}, 'Copy text'));
    return h('article.fcard', {}, h('div.fhead', {}, h('div', {}, h('h3', {}, r.line), h('p.tly-num', {}, r.sums || 'One side has no known value')), h('div.fwhen', {}, r.word ? h('b.fop', { title: r.d ? `The offer was worth ${r.pct}% ${r.d > 0 ? 'more' : 'less'} than what it was traded for` : 'Both sides were worth the same', data: { v: r.d > 0 ? 'op' : r.d < 0 ? 'lb' : '' } }, r.word) : null, h('span.tly-dim', { title: new Date(p.at).toLocaleString() }, L.ago(p.at)))),
      h('div.fsides', {}, side(r.offer, r.x), side(r.goal, r.y)),
      h('div.ffoot', {}, p.lop ? h('span.hlop', { title: 'One side is worth far more, so Robux or something else was probably added.' }, 'Lopsided') : null, p.mine && r.sure ? h('span.tly-num', { data: { v: me > 0 ? 'up' : me < 0 ? 'dn' : '' } }, me ? `${L.signed(me, L.full)} for you` : 'Even for you') : null, h('div.tly-acts', {}, copy, h('button.tly-btn', { type: 'button', onclick: () => picture(p) }, icon('gem', 18), 'Proof picture'))));
  }
  function pick(e) { if (e.type === 'Bundle' || !/^\d+$/.test(String(e.id))) return; A.item = { id: String(e.id), name: e.name }; C.q = ''; C.clear(); H.hide(); if (A.who === 'all') load(); else paint(); box.closest('.page')?.scrollTo({ top: 0 }); }

  function paint() {
    if (!box || !box.isConnected) return; const page = box.closest('.page'), y = page ? page.scrollTop : 0, mine = A.who === 'mine', q = L.norm(C.q);
    const chips = q && S.db ? Object.values(S.db.items).filter((e) => !e.bundle && (L.norm(e.name).includes(q) || L.norm(e.acr) === q || String(e.id) === C.q.trim())).sort((a, b) => (L.norm(b.acr) === q) - (L.norm(a.acr) === q) || (b.value || b.rap) - (a.value || a.rap)).slice(0, 5) : [];
    const src = mine ? (Array.isArray(A.mine) ? A.mine : []) : A.rows, named = (e) => !q || L.norm(e.name).includes(q) || L.norm(e.acr) === q, since = { '7d': 7, '30d': 30 }[A.range];
    const all = src.filter((p) => (!q || has(p, named)) && (!mine || ((!A.item || has(p, (e) => String(e.id) === A.item.id)) && (!since || Date.now() - p.at < since * 864e5))) && (A.kind !== 'mine' || has(p, (e) => A.own.has(String(e.rid)))) && (A.kind !== 'big' || big(read(p)))), l = all.slice(0, A.show), busy = mine ? A.mine === 'wait' : A.load;
    const head = h('div.bar2', {}, C.seg([['all', 'Everyone'], ['mine', 'Your trades']], A.who, (v) => { A.who = v; A.show = 30; if (v === 'mine') { if (A.kind === 'mine') A.kind = 'all'; loadMine(); } else if (!A.rows.length) load(); paint(); }, 'Whose proofs'), C.seg([['all', 'All'], ...(mine ? [] : [['mine', 'Items you own or want']]), ['big', 'Big OP or LB']], A.kind, (v) => { A.kind = v; paint(); }, 'Which proofs'),
      mine || A.item ? C.select([['7d', '7 days'], ['30d', '30 days'], ['all', 'All time']], A.range, (v) => { A.range = v; if (mine) paint(); else load(); }, 'Period') : null, mine ? null : h('button.tly-btn', { type: 'button', disabled: A.load, onclick: () => load() }, icon('refresh', 18), 'Refresh'), !mine && A.at && !A.load ? h('span.tly-dim', {}, `Read ${L.ago(A.at)}`) : null);
    const on = A.item ? h('div.fpick', {}, h('button.fchip.on', { type: 'button', title: 'Show every item again', onclick: () => { A.item = null; if (mine) paint(); else load(); } }, U.img('Asset', A.item.id), h('span', {}, A.item.name), icon('x', 16)), h('span.tly-dim', {}, 'Only proofs with this item')) : chips.length ? h('div.fpick', {}, h('span.tly-dim', {}, 'Search every proof with'), chips.map((e) => h('button.fchip', { type: 'button', onclick: () => pick({ type: 'Asset', id: e.id, name: e.name }) }, U.img('Asset', e.id), h('span', {}, e.name)))) : null;
    const wait = (t) => h('div.hwait', { role: 'status' }, h('span.spin'), t), none = mine ? (src.length ? 'None of your trades match that' : 'No completed trades saved yet') : A.kind === 'big' ? 'None of these were 10% over or under' : A.kind === 'mine' ? 'None of these include your items or wanted ones' : 'No proofs here';
    const more = all.length > l.length ? C.btn('Show more', () => { A.show += 30; paint(); }, '.wide') : !mine && A.next && !busy && !A.wait ? C.btn('Show older proofs', () => { A.show += 30; load(true); }, '.wide') : null;
    box.replaceChildren(...[head, on, l.length ? h('div.frows2', {}, l.map(card)) : null, busy ? wait(mine ? 'Reading your trades' : 'Loading proofs') : !mine && A.wait ? h('div.hwait', {}, h('p', {}, A.wait), C.btn('Try again', () => load(A.rows.length > 0))) : !l.length ? C.empty(none, mine && !src.length ? 'Open Profit once so Tally can read your completed trades.' : A.next && !mine ? 'Older ones may match. Use the button below.' : '') : null, more,
      h('p.lcredit.tly-dim', {}, 'OP means the offer was worth more than what it was traded for, LB less. ', ...(mine ? ['Uses Rolimons values from the day of the trade where Tally has them.'] : ['Data from ', h('a', { href: 'https://routility.io', target: '_blank', rel: 'noopener' }, 'RoUtility'), ', with its values from that day. Worked out from items changing hands, so some trades are missing.']))].filter(Boolean)); if (page) page.scrollTop = y;
  }
  function view(ctx) {
    C = ctx; box = h('div.lbox'); queueMicrotask(async () => { const { owned } = await chrome.storage.local.get('owned'); A.own = new Set([...(owned || []).map(String), ...S.want]); paint(); if (A.who === 'mine') { if (!Array.isArray(A.mine)) loadMine(); } else if (!A.rows.length || Date.now() - A.at > 3e5) load(); });
    return box;
  }
  root.TallyProofs = { view, read, fromPublic, show: (who) => { A.who = who; A.mine = null; } };
})(globalThis);
