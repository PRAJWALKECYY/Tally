(() => {
  'use strict';
  const U = TallyUI, N = TallyNet, K = TallyBook, { h, S, L, icon } = U;
  const app = document.getElementById('app');
  let who, page = null, count = '', failed = false, bg = false, book = null, days = 30;
  const go = async (hash) => {
    const url = `https://www.roblox.com/trades#tally=${hash}`;
    const [t] = await chrome.tabs.query({ active: true, currentWindow: true });
    // Reuse the current tab when it is already Roblox, so the desk opens in place.
    if (t && /^https:\/\/www\.roblox\.com\//.test(t.url || '')) await chrome.tabs.update(t.id, { url: `${t.url.split('#')[0]}#tally=${hash}` });
    else await chrome.tabs.create({ url });
    close();
  };
  /* One box for both: an item by name, acronym or ID, or a player by name or profile link. It stays put while the rest redraws. */
  const F = { q: '', open: null }, hits = h('div.hits'), field = h('input', { type: 'search', placeholder: 'Find an item or a player', 'aria-label': 'Find an item or a player', autocomplete: 'off', spellcheck: 'false', oninput: (e) => { F.q = e.target.value; F.open = null; paintHits(); }, onkeydown: (e) => { if (e.key === 'Enter') hits.querySelector('button')?.click(); if (e.key === 'Escape' && F.q) { e.preventDefault(); field.value = F.q = ''; paintHits(); } } }), finder = h('section.finder', {}, h('label.look', {}, icon('search', 18), field), hits);
  const visit = (url) => { chrome.tabs.create({ url }); close(); };
  async function toPlayer(name, past) {
    const to = (id) => (past ? go(`past,player,${id}`) : visit(`https://www.roblox.com/users/${id}/trade`)), link = /roblox\.com\/(?:[a-z-]+\/)?users\/(\d+)/i.exec(name); if (link) return to(link[1]);
    const say = hits.querySelector(past ? '.player.pastof small' : '.player small'); if (say) say.textContent = 'Looking them up…';
    const u = await N.userByName(name.trim().replace(/^@/, '')).catch(() => undefined); if (u) return to(u.id);
    if (say && say.isConnected) say.textContent = u === null ? 'No Roblox player has that name.' : 'Roblox didn’t answer. Try again.';
  }
  function itemCard(e) {
    const low = h('b.tly-num', {}, '…'), stat = (k, v) => h('span', {}, h('small', {}, k), v), id = (/^\d+$/.test(e.rid || '') && e.rid) || (e.type === 'Asset' ? e.id : null);
    (id ? U.ask('sales', { id }) : Promise.resolve(null)).then((d) => { low.textContent = d && d.ok && d.low ? L.full(d.low) : '–'; });
    return h('div.icard', {}, h('div.istats', {}, stat('Value', h('b.tly-num', {}, e.value ? L.full(e.value) : 'Not set')), stat('RAP', h('b.tly-num', {}, L.full(e.rap))), stat('Cheapest', low)), h('div.iflags', {}, U.demand(e.demand, true), U.trend(e.trend, true), ...U.flags(e)),
      h('div.iacts', {}, h('button.tly-btn', { type: 'button', onclick: () => visit(U.roli(e)) }, 'Rolimons'), /^\d+$/.test(e.id) ? h('button.tly-btn', { type: 'button', onclick: () => visit(U.shop(e)) }, 'Item page') : null, e.type !== 'Bundle' && /^\d+$/.test(e.id) ? h('button.tly-btn', { type: 'button', onclick: () => go(`past,item,${e.id}`) }, 'Past trades') : null));
  }
  function paintHits() {
    const raw = F.q.trim(), q = L.norm(raw); app.classList.toggle('finding', !!raw); if (!raw) return hits.replaceChildren();
    const link = /users\/\d+/i.test(raw), rank = (i) => (L.norm(i.acr) === q || i.id === raw ? 0 : L.norm(i.name).startsWith(q) ? 1 : 2);
    const l = link || !q || !S.db ? [] : Object.values(S.db.items).filter((i) => i.id === raw || L.norm(i.acr) === q || L.norm(i.name).includes(q)).sort((a, b) => rank(a) - rank(b) || (b.value || b.rap) - (a.value || a.rap)).slice(0, 5).map((i) => U.resolve({ id: i.id, name: i.name, type: i.bundle ? 'Bundle' : 'Asset' }));
    hits.replaceChildren(...l.flatMap((e) => [h('button.t.c', { type: 'button', 'aria-expanded': String(F.open === e.rid), onclick: () => { F.open = F.open === e.rid ? null : e.rid; paintHits(); } }, U.img(e.type, e.id), h('span', {}, h('b', {}, e.name), h('small', {}, `RAP ${L.full(e.rap)}`)), h('span.tly-num', {}, e.value ? L.full(e.value) : 'No value')), ...(F.open === e.rid ? [itemCard(e)] : [])]),
      ...(link || /^@?\w{3,20}$/.test(raw) ? [h('button.t.player', { type: 'button', onclick: () => toPlayer(raw) }, h('span', {}, h('b', {}, link ? 'Open a trade with this player' : `Trade with ${raw.replace(/^@/, '')}`), h('small', {}, 'Opens their trade page on Roblox')), icon('out', 18)), h('button.t.player.pastof', { type: 'button', onclick: () => toPlayer(raw, true) }, h('span', {}, h('b', {}, link ? 'This player’s past trades' : `Past trades of ${raw.replace(/^@/, '')}`), h('small', {}, 'Everything they’ve completed, with anyone')), icon('past', 18))] : l.length ? [] : [h('p.msg', {}, 'No item or player matches that.')]));
  }
  async function draw() {
    const dark = matchMedia('(prefers-color-scheme: dark)').matches;
    document.body.style.backgroundColor = dark ? '#111214' : '#f4f4f2';
    U.theme(document.documentElement); U.skin(document.body); document.body.style.backgroundColor = '';
    const { owned } = await chrome.storage.local.get('owned'), mine = new Set([...((book && book.owned) || []).map((i) => U.resolve(i).rid), ...(owned || []), ...S.want]);
    const ch = S.db ? S.changes.filter((c) => c.f === 'value' && c.from && c.to && S.db.items[c.id] && mine.has(c.id)).slice(0, 2) : [];
    const note = (t) => h('p.msg', {}, t), pics = (s) => h('span.pics', {}, s.items.slice(0, 4).map((i) => U.img(i.type, i.id)), s.robux ? h('em', {}, 'R$') : null);
    const trades = who === undefined ? note('Checking Roblox…') : !who ? note('Sign in to Roblox in this browser to see your trades.') : failed ? note('Roblox didn’t answer. Try again in a minute.') : !page ? note('Loading trades…') : !page.length ? note('No inbound trades right now.')
      : h('div', {}, page.map((x) => h('button.t', { type: 'button', onclick: () => go(`trades,inbound,${x.id}`) }, h('span', {}, h('span.by', {}, h('b', {}, U.who(x.user)), h('small', {}, L.ago(Date.parse(x.created)))), x.t ? h('span.sw2', {}, pics(x.t.give), icon('to', 14), pics(x.t.get)) : null), x.t && S.db ? U.rowBox(U.evalTrade(x.t)) : h('small', {}, '…'))));
    const tab = (k, ic, t) => h('button.nav', { type: 'button', onclick: () => go(k) }, icon(ic, 22), t);
    const typing = document.activeElement === field;
    app.replaceChildren(h('header', {}, U.mark(24), h('h1', {}, 'Tally'), h('button.tly-btn.sq.ghost', { type: 'button', 'aria-label': 'Settings', title: 'Settings', onclick: () => go('settings') }, icon('cog', 20))),
      finder, hero() || '', h('div.h', {}, h('h2', {}, 'Inbound'), h('button.all', { type: 'button', onclick: () => go('trades') }, count ? `See all ${count}` : 'See all')), trades,
      ...(ch.length ? [h('div.h', {}, h('h2', {}, 'Your items')), ...ch.map((c) => h('button.t.c', { type: 'button', onclick: () => go('market') }, U.img(S.db.items[c.id].bundle ? 'Bundle' : 'Asset', S.db.items[c.id].bundle || c.id), h('span', {}, h('b', {}, S.db.items[c.id].name), h('small', {}, `${L.short(c.from)} to ${L.short(c.to)}, ${L.ago(c.t)}`)), h(`span.tly-num.${c.to > c.from ? 'up' : 'dn'}`, {}, L.pctText((c.to / c.from - 1) * 100))))] : []),
      h('label.keep', {}, h('span', {}, h('b', {}, 'Alerts with Chrome closed'), h('small', {}, 'Chrome stays in the system tray.')), h('input.sw', { type: 'checkbox', role: 'switch', checked: bg, onchange: async (e) => { const on = e.target.checked; try { bg = on ? await chrome.permissions.request({ permissions: ['background'] }) : !(await chrome.permissions.remove({ permissions: ['background'] })); } catch { bg = !on; } draw(); } })),
      h('footer', {}, S.dbAt ? `Values updated ${L.ago(S.dbAt)}${S.dbError && S.dbError.at > S.dbAt ? '. Last refresh failed.' : ''}` : 'Getting item values…'),
      h('nav', {}, tab('trades', 'list', 'Trades'), tab('profit', 'up', 'Profit'), tab('build', 'build', 'Builder'), tab('inventory', 'box', 'Inventory')));
    if (typing) field.focus();
  }
  /* What you're worth, and how that has moved. */
  function hero() {
    if (!who || !S.db || !book || !book.owned) return null;
    const r = K.sum(book, days), g = K.goal(r.worthNow, days === 90 ? r : K.sum(book, 90)), big = h('b.big'), sub = h('span.move');
    const say = (p) => { if (r.early) { big.textContent = L.full(r.worthNow); sub.textContent = 'Reading your trade history'; return; } const v = p ? p.v : r.total; big.textContent = L.full(r.worthNow - r.total + v); sub.replaceChildren(h(`b.tly-num${!r.exact ? '' : v > 0 ? '.up' : v < 0 ? '.dn' : ''}`, {}, `${r.exact ? '' : '≈ '}${L.signed(v, L.full) || '0'}`), h('span', {}, p ? `by ${K.day(p.t)}` : r.exact ? K.span(days) : 'still reading old trades')); };
    say(null);
    return h('section.sum', {}, h('button.open', { type: 'button', title: 'Open Profit', onclick: () => go('profit') }, h('span.tly-dim', {}, 'Your value'), big, sub),
      !r.early && r.start !== null && r.points.length > 1 ? K.line(r.points, { height: 78, tone: !r.exact ? 'even' : r.total < 0 ? 'loss' : 'win', say, ends: false }) : null,
      h('div.days', { role: 'group', 'aria-label': 'Period' }, K.DAYS.map(([d, t]) => h('button', { type: 'button', 'aria-pressed': String(d === days), onclick: () => { days = d; draw(); } }, t))),
      g ? h('button.goal', { type: 'button', onclick: () => go('profit') }, h('span', {}, h('b', {}, `Goal ${L.full(g.g)}`), h('span.tly-num', {}, `${Math.floor(g.part * 100)}%`)), h('span.meter', {}, h('i', { style: { width: `${g.part * 100}%` } }))) : null);
  }
  S.ready.then(async () => {
    // Show the last known list straight away, then refresh it.
    const [{ session, lists }, has] = await Promise.all([chrome.storage.local.get(['session', 'lists']), chrome.permissions.contains({ permissions: ['background'] })]);
    bg = has;
    if (session && lists && lists.me === String(session.id) && lists.inbound) { who = session; page = lists.inbound.slice(0, 3); await Promise.all(page.map(async (x) => { x.t = await Promise.race([N.trade(x.id, who.id).catch(() => null), N.wait(60).then(() => null)]); })); }
    draw(); U.on(draw);
    const read = (id) => K.load(id).then((b) => { book = b; return draw(); }).catch(() => {});
    if (session) read(session.id);
    try { who = await N.call('https://users.roblox.com/v1/users/authenticated'); } catch (e) { who = null; failed = e.status !== 401; }
    if (who && (!session || String(who.id) !== String(session.id))) { book = null; read(who.id); }
    draw(); if (!who) return;
    const old = new Map((page || []).map((x) => [x.id, x.t]));
    try { const d = await N.list('inbound', '', 100), n = (d.data || []).length; count = n > 3 ? `${n}${d.nextPageCursor ? '+' : ''}` : ''; page = (d.data || []).slice(0, 3).map((x) => ({ ...x, t: old.get(x.id) })); } catch { failed = true; }
    draw();
    await Promise.all((page || []).map(async (x) => { x.t = await N.trade(x.id, who.id).catch(() => null); }));
    draw();
  });
})();
