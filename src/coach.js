/* What to improve: why one month made more than another, and what cost you Robux. Only works on numbers, so it can be tested on its own. */
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports, L = node ? require('./logic.js') : root.TallyLogic, I = node ? require('./ideas.js') : root.TallyIdeas;
  const DAY = 864e5, sum = L.sum, BANDS = [[0, 1e4, 'Under 10k'], [1e4, 5e4, '10k to 50k'], [5e4, 2e5, '50k to 200k'], [2e5, 1e6, '200k to 1M'], [1e6, Infinity, 'Over 1M']];
  const band = (v) => BANDS.findIndex(([lo, hi]) => v >= lo && v < hi), KINDS = ['upgrade', 'downgrade', 'sidegrade'];
  const key = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
  const bounds = (t, now) => { const d = new Date(t), a = new Date(d.getFullYear(), d.getMonth(), 1).getTime(), z = new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime() - 1; return [a, Math.min(z, now), z]; };

  /* How valued items moved in each month, by size, from Rolimons' dated changes. Counts items that have a value today. */
  function market(all, db, now = Date.now(), count = 13) {
    const at = (r, t) => { let v = r.v0; for (const [s, x] of r.v) { if (s * 1000 > t) break; v = x; } return v; }, out = {}, d = new Date(now);
    for (let i = 0; i < count; i++) {
      const [a, z] = bounds(new Date(d.getFullYear(), d.getMonth() - i, 1).getTime(), now), rows = BANDS.map(() => ({ s: 0, e: 0, up: 0, dn: 0, n: 0 }));
      for (const id in db.items) {
        const it = db.items[id], r = all[id]; if (!it.value) continue;
        const s = r && r.v.length ? at(r, a) : it.value, e = r && r.v.length ? at(r, z) : it.value, k = s && e ? rows[band(s)] : null; if (!k) continue;
        k.n++; k.s += s; k.e += e; if (e > s) k.up++; else if (e < s) k.dn++;
      }
      out[key(a)] = rows.map((k) => [k.s ? Math.round((k.e / k.s - 1) * 1000) / 10 : 0, k.up, k.dn, k.n]);
    }
    return out;
  }

  /* One month in numbers. */
  function month({ trades, db, hist = {}, owned = null, by = 'worth', now = Date.now() }, t) {
    const [from, to, end] = bounds(t, now), g = L.growth({ trades, db, hist, owned, from, to, by }), rows = g.rows, when = (i, x) => L.resolveAt(db, i, hist, x);
    const first = trades.reduce((m, x) => Math.min(m, x.at), now), days = Math.max(1, (to - Math.max(from, Math.min(first, to))) / DAY);
    for (const r of rows) { r.size = by === 'rap' ? r.then.give.rap : r.then.give.value; r.got = r.get.items.map((i) => when(i, r.at)); r.gave = r.give.items.map((i) => when(i, r.at)); }
    const kinds = Object.fromEntries([...KINDS, 'open'].map((k) => { const l = rows.filter((r) => r.kind === k), size = sum(l, (r) => r.size), gain = sum(l, (r) => r.gain); return [k, { n: l.length, size, gain, avg: l.length ? size / l.length : 0, pct: size ? gain / size : 0 }]; }));
    const at = [...rows].map((r) => r.at).sort((a, b) => a - b), marks = [Math.max(from, Math.min(first, to)), ...at, to]; let gap = 0, gapAt = from;
    for (let i = 1; i < marks.length; i++) if (marks[i] - marks[i - 1] > gap) { gap = marks[i] - marks[i - 1]; gapAt = marks[i - 1]; }
    const got = rows.flatMap((r) => r.got), w = sum(got.filter((e) => e.demand !== null), (e) => e.worth), size = sum(rows, (r) => r.size);
    const done = g.held.filter((l) => l.out && l.out >= from && l.out <= to), seen = new Set(rows.map((r) => r.user && r.user.id).filter(Boolean));
    return { t: from, to, key: key(from), over: end <= now, days, g, rows, held: g.held, kinds, n: rows.length, total: g.total, trading: g.trading, holding: g.holding, up: sum(g.held.filter((l) => l.change > 0), (l) => l.change), down: sum(g.held.filter((l) => l.change < 0), (l) => l.change),
      size, avg: rows.length ? size / rows.length : 0, pct: size ? (g.trading / size) * 100 : 0, won: g.won, gap: gap / DAY, gapAt, demand: w ? sum(got.filter((e) => e.demand !== null), (e) => e.worth * e.demand) / w : null, active: new Set(at.map((x) => new Date(x).toDateString())).size,
      projected: got.filter((e) => e.projected).length, rapGain: sum(rows, (r) => r.then.rapDiff), keep: done.length ? sum(done, (l) => l.out - l.in) / done.length / DAY : null, people: seen.size, missing: g.missing, robux: sum(rows, (r) => r.then.get.robux - r.then.give.robux) };
  }

  /* Every Robux between two months, split by cause. The parts always add up to the whole difference. */
  function gap(a, b) {
    const parts = { count: 0, size: 0, edge: 0 }, by = [];
    for (const k of [...KINDS, 'open']) {
      const x = a.kinds[k], y = b.kinds[k]; if (!x.n && !y.n) continue;
      // With none in one of the months there is no average to compare, so all of it is down to the number of trades.
      const p = !x.n || !y.n ? { count: x.gain - y.gain, size: 0, edge: 0 } : { count: (x.n - y.n) * y.avg * y.pct, size: x.n * (x.avg - y.avg) * y.pct, edge: x.n * x.avg * (x.pct - y.pct) };
      for (const q in p) parts[q] += p[q]; by.push({ k, a: x, b: y, ...p });
    }
    const list = [['count', parts.count], ['size', parts.size], ['edge', parts.edge], ['rise', a.up - b.up], ['fall', a.down - b.down]].map(([k, v]) => ({ k, v })).filter((x) => Math.abs(x.v) >= 0.5).sort((x, y) => x.v - y.v);
    return { diff: a.total - b.total, list, kinds: by };
  }

  /* Results by how big the trade or item was. */
  function sizes(m, mk) {
    return BANDS.map(([, , name], i) => {
      const r = m.rows.filter((x) => band(x.then.give.value) === i), l = m.held.filter((x) => band(x.base) === i), base = sum(l, (x) => x.base);
      return { i, name, n: r.length, gain: sum(r, (x) => x.gain), held: l.length, base, change: sum(l, (x) => x.change), pct: base ? (sum(l, (x) => x.change) / base) * 100 : null, market: mk && mk[m.key] && mk[m.key][i][3] ? mk[m.key][i][0] : null };
    }).filter((x) => x.n || x.held);
  }

  /* Things to change, biggest cost first, each with what it's based on. `sum` is what it cost, or null when it has no clear price. */
  function advise({ a, b, R, db, now = Date.now(), facts = {}, mk = null, mine = [], worthNow = null }) {
    const out = [], add = (k, cost, x) => out.push({ k, cost: cost === null ? null : Math.round(cost), ...x }), cur = (i) => L.resolve(db, i), flat = (e) => ({ ...e, trend: null });
    const judged = a.rows.filter((r) => r.give.items.length && r.get.items.length && r.gave.every((e) => e.rid) && r.got.every((e) => e.rid) && (r.kind === 'upgrade' || r.kind === 'downgrade')).map((r) => ({ r, j: I.judge(R, r.gave.map(flat), r.got.map(flat), [r.then.give.robux, r.then.get.robux]) })).filter((x) => x.j.kind === x.r.kind && Number.isFinite(x.j.op));
    const over = judged.filter(({ j }) => j.kind === 'upgrade' && Number.isFinite(j.hi) && j.op > j.hi + 0.05).map((x) => ({ ...x, cost: x.r.then.give.value / (1 + x.j.hi / 100) - x.r.then.get.value })).sort((p, q) => q.cost - p.cost);
    if (over.length) add('over', sum(over, (x) => x.cost), { n: over.length, op: over[0].j.op, lim: over[0].j.hi, trades: over.map((x) => x.r) });
    const low = judged.filter(({ j }) => j.kind === 'downgrade' && Number.isFinite(j.lo) && j.op < j.lo - 0.05).map((x) => ({ ...x, cost: (x.r.then.give.value * (x.j.lo - x.j.op)) / 100 })).sort((p, q) => q.cost - p.cost);
    if (low.length) add('low', sum(low, (x) => x.cost), { n: low.length, op: low[0].j.op, lim: low[0].j.lo, trades: low.map((x) => x.r) });
    const even = a.rows.filter((r) => r.kind === 'sidegrade' && r.gain < 0 && r.pct < -1).sort((p, q) => p.gain - q.gain);
    if (even.length) add('even', -sum(even, (r) => r.gain), { n: even.length, trades: even });

    // Items that fell while held, split by what could have been seen when they were taken.
    const fell = a.held.filter((l) => l.change < 0).sort((p, q) => p.change - q.change), proj = fell.filter((l) => l.start.projected), weak = fell.filter((l) => !l.start.projected && l.start.demand !== null && l.start.demand <= 1), rest = fell.filter((l) => !proj.includes(l) && !weak.includes(l));
    if (proj.length) add('proj', -sum(proj, (l) => l.change), { n: proj.length, items: proj });
    if (weak.length) add('weak', -sum(weak, (l) => l.change), { n: weak.length, items: weak });
    if (rest.length) { const kept = rest.filter((l) => !l.out || l.out > a.to); add('drop', -sum(rest, (l) => l.change), { n: rest.length, kept: kept.length, items: rest }); }

    // Given away, then went up.
    const early = a.rows.flatMap((r) => r.gave.filter((e) => e.rid && e.worth).map((e) => { const c = cur(e), was = e.value && c.value ? e.value : e.rap, is = e.value && c.value ? c.value : c.rap; return { e, in: r.at, out: now, base: was, change: is - was, r }; })).filter((x) => x.change > 0 && x.change / x.base >= 0.05).sort((p, q) => q.change - p.change);
    if (early.length) add('early', sum(early, (x) => x.change), { n: early.length, items: early });

    // Fewer trades than the better month, at the same pace per day.
    const pa = a.n / a.days, pb = b.n / b.days, per = b.n ? b.trading / b.n : 0;
    if (b.n >= 3 && pa < pb * 0.75 && per > 0) add('pace', (pb - pa) * a.days * per, { want: Math.round(pb * a.days), per });
    if (a.gap >= 5 && a.rows.length) add('gap', null, { days: Math.floor(a.gap), from: a.gapAt, to: a.gapAt + a.gap * DAY });

    // Going the wrong way for how well each kind paid.
    for (const k of ['downgrade']) { const x = a.kinds[k], y = b.kinds[k], sa = a.n ? x.n / a.n : 0, sb = b.n ? y.n / b.n : 0; if (y.n >= 3 && y.gain > 0 && sb - sa >= 0.15) add('mix', null, { sa, sb, x, y }); }

    // Where the market went, against where your items were.
    if (mk && mk[a.key]) { const s = sizes(a, mk).filter((x) => x.held && x.base), tot = sum(s, (x) => x.base), bad = s.filter((x) => x.market !== null && x.market <= -2 && x.base / tot >= 0.25).sort((p, q) => q.base - p.base)[0], best = mk[a.key].map((x, i) => ({ i, p: x[0], up: x[1], dn: x[2], n: x[3] })).filter((x) => x.n >= 15 && x.p > 0).sort((p, q) => q.p - p.p)[0]; if (bad) add('market', null, { name: bad.name, part: bad.base / tot, p: bad.market, mine: bad.pct, best: best && best.i !== bad.i ? { name: BANDS[best.i][2], ...best } : null }); }

    if (a.demand !== null && b.demand !== null && a.demand <= b.demand - 0.35) add('demand', null, { a: a.demand, b: b.demand });
    const split = a.rows.filter((r) => r.gain > 0 && r.then.rapPct <= -10).sort((p, q) => p.then.rapDiff - q.then.rapDiff);
    if (split.length >= 2) add('rap', null, { n: split.length, sum: -sum(split, (r) => r.then.rapDiff), trades: split });

    // What you own now.
    const own = mine.filter((m) => m.known && m.in), stuck = own.filter((m) => now - m.in > 30 * DAY && m.change <= 0).sort((p, q) => q.now - p.now), slow = own.filter((m) => facts[m.e.rid] && facts[m.e.rid].sales < 1).sort((p, q) => q.now - p.now);
    const line = (m) => ({ e: m.e, in: m.in, out: null, base: m.was, change: m.change });
    if (stuck.length && worthNow) add('stuck', null, { n: stuck.length, worth: sum(stuck, (m) => m.now), part: sum(stuck, (m) => m.now) / worthNow, items: stuck.map(line) });
    if (slow.length && worthNow) add('slow', null, { n: slow.length, worth: sum(slow, (m) => m.now), items: slow.map((m) => ({ ...line(m), sales: facts[m.e.rid].sales })) });
    const top = [...mine].sort((p, q) => q.now - p.now)[0];
    if (top && mine.length > 1 && worthNow && top.now / worthNow >= 0.4) add('one', null, { e: top.e, part: top.now / worthNow });
    return out.filter((x) => x.cost === null || x.cost >= 1).sort((p, q) => (q.cost ?? -1) - (p.cost ?? -1));
  }

  /* What worked in the better month, so it can be repeated. */
  function worked(b) {
    const k = KINDS.map((kind) => ({ kind, ...b.kinds[kind] })).filter((x) => x.gain > 0).sort((p, q) => q.gain - p.gain)[0] || null, win = b.rows.filter((r) => r.gain > 0).sort((p, q) => q.gain - p.gain), rose = b.held.filter((l) => l.change > 0).sort((p, q) => q.change - p.change);
    return { kind: k, trades: win.slice(0, 5), items: rose.slice(0, 5), tops: b.total > 0 ? sum([...win.slice(0, 3)], (r) => r.gain) : 0 };
  }

  const api = { BANDS, KINDS, bounds, key, market, month, gap, sizes, advise, worked };
  if (node) module.exports = api; else root.TallyCoach = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
