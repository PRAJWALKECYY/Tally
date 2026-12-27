/* Your trading record, read from what sync.js saved in this browser. Shared by the Profit tab, proofs and the toolbar popup. */
(function (root) {
  'use strict';
  const U = root.TallyUI, N = root.TallyNet, { h, svg, S, L } = U, DAY = 864e5;
  const day = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(new Date(t).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });

  async function history(items) {
    const ids = [...new Set(items.map((i) => (L.lookup(S.db, i) || {}).id).filter(Boolean))];
    return Object.fromEntries(Object.entries(await chrome.storage.local.get(ids.map((r) => `h:${r}`))).map(([k, v]) => [k.slice(2), v]));
  }
  async function load(id) {
    const me = String(id), d = await chrome.storage.local.get(['ledger', 'sync', 'inv']), led = d.ledger && d.ledger.me === me ? d.ledger : null;
    const all = led ? led.list : [], got = await N.saved(all.map((x) => x.id), me);
    const trades = all.filter((x) => got.has(x.id)).map((x) => ({ ...x, give: got.get(x.id).give, get: got.get(x.id).get }));
    let owned = d.inv && d.inv.me === me ? d.inv.items : null;
    // Trades newer than the saved inventory.
    if (owned) for (const t of trades.filter((x) => x.at > d.inv.at).reverse()) owned = [...L.without(owned, t.give.items), ...t.get.items.filter((i) => !owned.some((o) => o.inst && o.inst === i.inst))];
    return { me, all, trades, owned, listed: !!(led && led.done), hist: await history(trades.flatMap((t) => [...t.give.items, ...t.get.items])), sync: d.sync && d.sync.me === me ? d.sync : null };
  }
  /* The result for a period, and how much is still to be read before it is exact. */
  function sum(b, days, by = 'worth') {
    const to = Date.now(), from = days ? to - days * DAY : 0, r = L.growth({ trades: b.trades, db: S.db, hist: b.hist, owned: b.owned, from, to, by });
    const read = new Set(b.trades.map((t) => t.id)), unread = b.all.filter((x) => x.at >= from && !read.has(x.id)).length;
    const older = !b.listed && (!b.all.length || b.all[b.all.length - 1].at > from);
    const prices = [...r.missing].filter((k) => { const x = b.hist[k]; return !x || (!x.none && !(x.rat ?? x.at)); }).length;
    // A start of zero or less means items came or went without a trade, so a percentage would mean nothing.
    const start = r.before > 0 ? r.before : null;
    return { ...r, from, unread, prices, early: older || unread > 2, exact: !unread && !older && !prices, start, pct: start ? (r.total / start) * 100 : null };
  }

  /* A plain line with its starting level dashed. `say` hears the hovered point, or null. `pick` hears a click. */
  function line(points, { height = 200, base = 0, tone = 'win', say, pick, ends = true, scale = false, marks = [] } = {}) {
    const v = points.map((p) => p.v), W = 1000, H = 100; let lo = Math.min(base, ...v), hi = Math.max(base, ...v), ticks = [];
    if (scale) { const raw = (hi - lo || 1) / 4, ten = 10 ** Math.floor(Math.log10(raw)), step = Math.max(1, [1, 2, 2.5, 5, 10].find((m) => m * ten >= raw) * ten); lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step || step; for (let n = lo; n <= hi + step / 2; n += step) ticks.push(n); }
    const span = hi - lo || 1;
    const t0 = points[0].t, t1 = points[points.length - 1].t, X = (t) => ((t - t0) / Math.max(1, t1 - t0)) * W, Y = (n) => 4 + (1 - (n - lo) / span) * (H - 8);
    const d = points.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)} ${Y(p.v).toFixed(2)}`).join(''), last = points[points.length - 1];
    const dot = h('i.ldot'), rule = h('i.lrule', { hidden: true });
    const at = (p) => { dot.style.left = rule.style.left = `${X(p.t) / 10}%`; dot.style.top = `${Y(p.v)}%`; };
    const plot = h('div.lplot', { style: { height: `${height}px` }, role: 'img', 'aria-label': `${day(t0)}: ${L.full(points[0].v)}. ${day(t1)}: ${L.full(last.v)}. Lowest ${L.full(Math.min(...v))}, highest ${L.full(Math.max(...v))}.` },
      svg('svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' }, svg('path', { d: scale ? `${d}L${W} ${Y(base)}L0 ${Y(base)}Z` : `${d}L${W} ${H}L0 ${H}Z`, class: 'larea' }), ...ticks.filter((n) => n !== base).map((n) => svg('path', { d: `M0 ${Y(n)}H${W}`, class: 'lgrid' })), svg('path', { d: `M0 ${Y(base)}H${W}`, class: 'lbase' }), svg('path', { d, class: 'lline' })), rule, dot);
    at(last);
    // Your biggest trades sit on the line where they happened.
    const spots = marks.map((m) => ({ ...m, p: points.reduce((a, q) => (Math.abs(q.t - m.t) < Math.abs(a.t - m.t) ? q : a)) }));
    for (const m of spots) plot.append(h('button.lmark', { type: 'button', data: { v: m.gain < 0 ? 'loss' : 'win' }, style: { left: `${X(m.p.t) / 10}%`, top: `${Y(m.p.v)}%` }, 'aria-label': `${m.gain < 0 ? 'Big loss' : 'Big win'} on ${day(m.t)}: ${L.signed(m.gain, L.full)}. Show the trade.`, onclick: (e) => { e.stopPropagation(); m.go(); } }, svg('svg', { viewBox: '0 0 10 10', width: 10, height: 10, 'aria-hidden': 'true' }, svg('path', { d: m.gain < 0 ? 'M5 9 1 2.5h8z' : 'M5 1l4 6.5H1z' }))));
    const tip = scale ? h('div.ltip', { hidden: true }) : null; if (tip) plot.append(tip);
    const tell = (p) => { if (!tip) return; const x = X(p.t) / 10, m = spots.filter((s) => Math.abs(X(s.p.t) - X(p.t)) < 14).sort((a, b) => Math.abs(b.gain) - Math.abs(a.gain))[0]; tip.replaceChildren(h('span.tly-dim', {}, day(p.t)), h('b.tly-num', {}, L.signed(p.v, L.full) || '0'), ...(m ? [h('span', {}, `${m.gain < 0 ? 'Big loss' : 'Big win'}: ${L.signed(m.gain, L.full)}`)] : [])); tip.hidden = false; tip.style.left = `${x}%`; tip.dataset.side = x > 60 ? 'left' : 'right'; };
    const near = (e) => { const b = plot.getBoundingClientRect(), t = t0 + ((e.clientX - b.left) / b.width) * (t1 - t0); return points.reduce((m, q) => (Math.abs(q.t - t) < Math.abs(m.t - t) ? q : m)); };
    plot.addEventListener('pointermove', (e) => { const p = near(e); at(p); rule.hidden = false; say?.(p); tell(p); });
    plot.addEventListener('pointerleave', () => { at(last); rule.hidden = true; say?.(null); if (tip) tip.hidden = true; });
    if (pick) { plot.classList.add('pick'); plot.addEventListener('click', (e) => pick(near(e))); }
    if (scale) {
      const days = (t1 - t0) / DAY, n = Math.min(5, Math.max(2, Math.round(days))), word = (t) => (days > 420 ? new Date(t).toLocaleDateString(undefined, { month: 'short', year: 'numeric' }) : day(t));
      plot.append(...ticks.map((q) => h('span.ltick.tly-num', { 'aria-hidden': 'true', style: { top: `${Y(q)}%` } }, q ? L.signed(q, L.short) : '0')));
      return h('div.line.scaled', { data: { v: tone } }, plot, h('div.lends.tly-dim', {}, Array.from({ length: n }, (_, i) => h('span', {}, i === n - 1 ? 'Today' : word(t0 + ((t1 - t0) * i) / (n - 1))))));
    }
    return h('div.line', { data: { v: tone } }, plot, ends ? h('div.lends.tly-dim', {}, h('span', {}, day(t0)), h('span', {}, 'Today')) : null);
  }
  const DAYS = [[7, '7D'], [30, '30D'], [90, '90D'], [365, '1Y'], [0, 'All']];
  const span = (d) => (d === 0 ? 'all time' : d === 365 ? 'past year' : `past ${d} days`);
  /* How far off a goal is, and when you'd reach it at the last 90 days' pace. */
  function goal(now, r90) {
    const g = S.settings.goal; if (!g || now === null) return null;
    const rate = r90 && r90.exact ? r90.total / 90 : 0, left = g - now, n = rate > 0 ? left / rate : 0;
    return { g, part: Math.max(0, Math.min(1, now / g)), text: left <= 0 ? 'Reached' : `${L.full(left)} to go${n > 0 && n < 1500 ? `, about ${n < 14 ? `${Math.ceil(n)} days` : n < 60 ? `${Math.round(n / 7)} weeks` : `${Math.round(n / 30)} months`} at your pace` : ''}` };
  }
  root.TallyBook = { load, sum, line, history, goal, day, span, DAYS, DAY };
})(globalThis);
