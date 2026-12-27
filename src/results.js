/* Offer results: how many of the offers you sent were accepted, by how much you offered. Opened from the Trades tab. */
(function (root) {
  'use strict';
  const U = root.TallyUI, O = root.TallyOffers, { h, S, L, icon } = U, DAY = 864e5;
  const R = { days: 90, data: null, busy: false, box: null };
  let C = null;
  const num = (v, c = '') => h(`span.tly-num${c}`, {}, v), many = (n, w) => `${L.full(n)} ${w}${n === 1 ? '' : 's'}`;
  const pc = (n) => (n === null ? '–' : `${n > 0 && n < 9.95 ? Math.round(n * 10) / 10 : Math.round(n)}%`);
  const NAMES = { upgrade: ['Upgrades', 'upgrades', 'Several smaller items for a bigger one'], downgrade: ['Downgrades', 'downgrades', 'A bigger item for smaller ones'], sidegrade: ['Even swaps', 'even swaps', 'About the same size on both sides'] };
  const low = (s) => s[0].toLowerCase() + s.slice(1);

  /* The two sides of a line, in words. The number is what you gain, so below zero you overpay. */
  const line = (i) => { const lo = O.BANDS[i][0]; return lo < 0 ? `Offers overpaying ${-lo}% or less` : lo ? `Offers asking for ${lo}% or more` : 'Offers that didn’t overpay'; };
  const over = (i) => { const lo = O.BANDS[i][0]; return lo < 0 ? 'Offers overpaying more than that' : lo ? 'Offers asking for less' : 'Offers that overpaid'; };
  function tip(k, x, reading) {
    if (reading) return 'Still reading, so nothing is compared yet.';
    const t = x.tip, w = NAMES[k][1], b = (i) => low(O.BANDS[i][2]);
    if (t.k === 'enough') return [h('b', {}, 'Paying more hasn’t helped so far. '), `${line(t.i)} got ${pc(t.a.rate)} accepted. ${over(t.i)} got ${pc(t.b.rate)}.`, t.extra > 0 ? ` Going past that line gave away about ${L.full(t.extra)} across the ${many(t.b.yes, 'trade')} that went through.` : ''];
    if (t.k === 'best') return [h('b', {}, 'Most accepted: '), `${b(t.i)}, at ${pc(t.a.rate)}.`];
    if (t.k === 'none') return `None of your ${w} have been accepted yet.`;
    if (t.k === 'one') return 'Not enough offers at different prices to compare yet.';
    return `Too few to compare yet. About ${t.need} more and Tally can say whether paying more helps.`;
  }
  function table(k, x, reading) {
    const best = Math.max(1, ...x.bands.map((b) => b.rate));
    return h('section', { data: { k } }, h('div.sh', {}, h('h3', {}, NAMES[k][0]), h('span.tly-dim', {}, `${many(x.sent, 'offer')}, ${pc(x.rate)} accepted`)), h('p.otip', {}, tip(k, x, reading)),
      h('table.ptable.otab', {}, h('thead', {}, h('tr', {}, ['What you offered', 'Sent', 'Accepted', 'Rate'].map((t) => h('th', {}, t)))),
        h('tbody', {}, x.bands.map((b) => h('tr', {}, h('td', {}, b.text), h('td', {}, num(L.full(b.sent))), h('td', {}, num(L.full(b.yes))), h('td', {}, h('span.rate', {}, h('i', {}, h('i', { style: { width: `${(b.rate / best) * 100}%` } })), num(pc(b.rate)))))))));
  }
  function body() {
    const d = R.data, s = d && d.sync, reading = !s || (!s.done && !s.error);
    if (!d || (!d.listed && !(s && s.error))) return [C.loading('Reading your finished offers')];
    const r = O.results({ rows: d.rows, db: S.db, hist: d.hist, from: Date.now() - R.days * DAY }), a = r.all;
    const status = reading ? h('div.psync', { role: 'status' }, h('span.spin'), h('span', {}, s && s.total ? `Reading offers, ${L.full(s.read)} of ${L.full(s.total)}. Numbers fill in as it goes.` : 'Reading your finished offers')) : s && s.error ? h('p.tly-dim', { role: 'status' }, `${s.error}. What’s here is from the last time it worked.`) : null;
    const told = d.told ? null : h('p.snote', {}, icon('warn', 20), h('span', {}, 'Roblox doesn’t say who sent a finished trade. For now this only counts offers Tally has seen in your Outbound list. Older ones are added once you have at least 2 open offers sent and 2 received to compare.'));
    if (!a.sent) return [status, told, reading ? null : C.empty('No finished offers yet', `Offers you send show up here once they’re accepted, declined or expire.${r.failed ? ` ${many(r.failed, 'offer')} failed on Roblox’s side.` : ''}`)];
    const stat = (k, v, sub) => h('div.pstat', {}, h('span.tly-dim', {}, k), h('b', {}, num(v)), sub ? h('span.tly-dim', {}, sub) : null), part = (n) => pc((n / a.sent) * 100);
    const kinds = Object.keys(NAMES).filter((k) => r.kinds[k].sent).sort((x, y) => r.kinds[y].sent - r.kinds[x].sent);
    return [status, told, h('div.pstats', {}, stat('Accepted', pc(a.rate), `${L.full(a.yes)} of ${many(a.sent, 'offer')}`), stat('Declined', part(a.no), L.full(a.no)), stat('Countered', part(a.counter), L.full(a.counter)), stat('Expired', part(a.late), L.full(a.late))),
      ...kinds.map((k) => table(k, r.kinds[k], reading)),
      r.never.length ? h('section', {}, h('div.sh', {}, h('h3', {}, 'Asked for often, never accepted')), h('div.never', {}, r.never.map((n) => { const e = U.resolve({ id: n.id }); return h('div.nv', {}, U.img(e.type, e.id), h('span.who', {}, h('b', {}, e.name), h('span.tly-dim', {}, `${many(n.sent, 'offer')}, worth ${L.full(e.worth)}`))); }))) : null,
      h('p.tly-dim.foot', {}, `${d.from && d.from > Date.now() - (R.days - 1) * DAY ? `Goes back to ${new Date(d.from).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, as far as Tally reads. ` : ''}Uses item values from the day you sent each offer. Offers you cancelled yourself may count as declined.${r.failed ? ` ${many(r.failed, 'offer')} failed on Roblox’s side and ${r.failed === 1 ? 'isn’t' : 'aren’t'} counted.` : ''}`)];
  }
  function paint() {
    if (!R.box || !R.box.isConnected) return;
    const page = R.box.closest('.page'), y = page.scrollTop; R.box.replaceChildren(...body().filter(Boolean)); page.scrollTop = y;
  }
  async function reload() { const d = await O.load(C.me()); if (C.isOpen()) { R.data = d; paint(); } }
  async function read() {
    if (R.busy) return; R.busy = true;
    try { await reload(); for (let i = 0; i < 40 && C.isOpen(); i++) { const r = await U.ask('offers'); await reload(); if (!r || !r.ok || r.done) break; } } finally { R.busy = false; }
  }
  chrome.storage.onChanged.addListener((c) => { if (c.offersSync && R.box && R.box.isConnected && C.isOpen()) reload.t ??= setTimeout(() => { reload.t = null; reload(); }, 900); });
  function view(c) {
    C = c; R.box = h('div.oresults');
    const pick = () => C.seg([[30, '30 days'], [90, '90 days']], R.days, (v) => { R.days = v; bar.replaceWith((bar = head())); paint(); }, 'Period');
    const head = () => h('div.obarx', {}, C.btn([icon('back', 20), 'Back to trades'], C.back), h('h2', {}, 'Offer results'), pick()); let bar = head();
    R.box.replaceChildren(...body().filter(Boolean)); queueMicrotask(read);
    return h('div.page', {}, bar, R.box);
  }
  root.TallyResults = { view, paint, get on() { return !!(R.box && R.box.isConnected); } };
})(globalThis);
