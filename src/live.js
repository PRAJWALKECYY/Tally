/* Market's Busiest and Live trades, from RoUtility's public API. Asked for only while one of them is open, and credited where it shows, which is their rule. */
(function (root) {
  'use strict';
  const U = root.TallyUI, H = root.TallyHover, { h, S, L, icon } = U;
  const A = { span: '24h', busy: {}, tier: 'all', mine: false, rows: [], next: null, at: 0, wait: '', load: false, own: new Set() };
  let C = null, box = null, kind = '';
  const credit = () => h('p.lcredit.tly-dim', {}, 'Data from ', h('a', { href: 'https://routility.io', target: '_blank', rel: 'noopener' }, 'RoUtility'), '. Worked out from items changing hands, so some trades are missing.');
  const fail = (r) => (r && r.wait ? `RoUtility asked for a break. Try again in ${L.span(r.wait)}.` : 'RoUtility didn’t answer.');
  const named = (e) => { const q = L.norm(C.q); return !q || L.norm(e.name).includes(q) || L.norm(e.acr) === q; };
  const wait = (t) => h('div.hwait', { role: 'status' }, h('span.spin'), t), stop = (go) => h('div.hwait', {}, h('p', {}, A.wait), C.btn('Try again', go));

  async function readBusy() {
    if (A.load) return; A.load = true; A.wait = ''; const span = A.span; paint(); const r = await U.ask('busiest', { span }); A.load = false;
    if (r && r.ok) A.busy[span] = r; else A.wait = fail(r); paint(); if (span !== A.span && !A.busy[A.span]) readBusy();
  }
  /* The hotter the tile, the more trades the item was in. */
  function busiest() {
    const r = A.busy[A.span], day = A.span === '24h', head = h('div.bar2', {}, C.seg([['24h', '24 hours'], ['7d', '7 days']], A.span, (v) => { A.span = v; A.wait = ''; paint(); if (!A.busy[v]) readBusy(); }, 'Period'), r ? h('span.tly-dim', {}, `${L.full(r.total)} trades seen in the last ${day ? '24 hours' : '7 days'}`) : null);
    if (!r) return [head, A.wait ? stop(readBusy) : wait('Finding the busiest items')];
    const top = r.items[0] ? r.items[0].n : 1, l = r.items.map((x) => ({ ...x, e: U.resolve({ type: 'Asset', id: x.id }) })).filter((x) => named(x.e));
    return [head, l.length ? h('div.heat', {}, l.map((x) => {
      const d = x.was ? Math.round((x.n / x.was - 1) * 100) : null, n = h('button.hot', { type: 'button', style: { '--heat': `${Math.round(8 + (x.n / top) * 34)}%` }, onclick: () => C.past({ item: x.id, name: x.e.name }) }, U.img('Asset', x.id), h('span.hotm', {}, h('b', {}, x.e.name), h('span.tly-num', {}, `${L.full(x.n)} trades`), h('span.tly-dim', {}, d === null ? `Not traded the ${day ? 'day' : 'week'} before` : d === 0 ? `Same as the ${day ? 'day' : 'week'} before` : `${Math.abs(d)}% ${d > 0 ? 'more' : 'fewer'} than the ${day ? 'day' : 'week'} before`), A.own.has(String(x.e.rid)) ? h('span.hoty', {}, 'Yours or wanted') : null));
      H.attach(n, () => x.e); return n;
    })) : C.empty('None of the busiest items match that'), credit()];
  }

  async function readLive(more) {
    if (A.load) return; A.load = true; A.wait = ''; if (!more) { A.rows = []; A.next = null; } const tier = A.tier; paint();
    const r = await U.ask('latest', { tier, older: more ? A.next : null }); A.load = false; if (tier !== A.tier) return readLive();
    if (r && r.ok) { const have = new Set(A.rows.map((t) => t.trade_id)); A.rows.push(...r.trades.filter((t) => !have.has(t.trade_id))); A.next = r.next; A.at = r.at; } else A.wait = fail(r); paint();
  }
  function live() {
    const items = (t) => [...(t.side_a_items || []), ...(t.side_b_items || [])].map((i) => U.resolve({ type: 'Asset', id: String(i.asset_id), name: i.name || 'Item' }));
    const l = A.rows.filter((t) => { if (!A.mine && !C.q) return true; const es = items(t); return (!A.mine || es.some((e) => A.own.has(String(e.rid)))) && (!C.q || es.some(named)); });
    const head = h('div.bar2', {}, C.seg([['all', 'Any size'], ['small', '10K to 100K'], ['mid', '100K to 1M'], ['big', '1M and up']], A.tier, (v) => { A.tier = v; readLive(); }, 'Trade size'), C.seg([[false, 'All items'], [true, 'Mine and wanted']], A.mine, (v) => { A.mine = v; paint(); }, 'Items'), h('button.tly-btn', { type: 'button', disabled: A.load, onclick: () => readLive() }, icon('refresh', 18), 'Refresh'), A.at ? h('span.tly-dim', {}, `Read ${L.ago(A.at)}`) : null);
    return [head, l.length ? h('div.lrows', {}, l.map((t) => root.TallyHistory.row('item', t, true))) : null, A.load ? wait('Loading the latest trades') : A.wait ? stop(() => readLive(A.rows.length > 0)) : !l.length ? C.empty('No trades here yet', A.mine ? 'None of the trades loaded so far include your items or wanted ones.' : C.q ? 'None of the trades loaded so far include that item.' : '') : null, !A.load && !A.wait && A.next ? C.btn('Show older trades', () => readLive(true), '.wide') : null, credit()];
  }
  function paint() { if (!box || !box.isConnected) return; const page = box.closest('.page'), y = page ? page.scrollTop : 0; box.replaceChildren(...(kind === 'busy' ? busiest() : live()).filter(Boolean)); if (page) page.scrollTop = y; }
  function view(k, ctx) {
    C = ctx; kind = k; box = h('div.lbox');
    queueMicrotask(async () => { const { owned } = await chrome.storage.local.get('owned'); A.own = new Set([...(owned || []).map(String), ...S.want]); paint(); if (k === 'busy') { if (!A.busy[A.span] || Date.now() - A.busy[A.span].at > 9e5) readBusy(); } else if (!A.rows.length || Date.now() - A.at > 3e5) readLive(); });
    return box;
  }
  root.TallyLive = { view };
})(globalThis);
