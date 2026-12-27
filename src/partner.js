/* The person you're trading with, and the state of your own inventory. Pure: no page, no network. */
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports, L = node ? require('./logic.js') : root.TallyLogic, I = node ? require('./ideas.js') : root.TallyIdeas, DAY = 864e5;
  const key = (l) => l.map((e) => e.rid || e.id).sort().join('+');

  /* Better trades out of the same person's items, for the same things you'd give. Only ones inside your trade rules, or just outside,
     that leave you better off than the offer does. What they already offered counts in favour, because they're willing to part with it. */
  function* counters({ db, give, get, theirs, R, facts = new Map(), pct = 0, max = 4, limit = 3 }) {
    const g = I.fit({ db, give, items: theirs, R, facts, max, limit: 60 }); let r;
    while (!(r = g.next()).done) yield;
    const now = key(get), kept = (x) => { const l = get.map((e) => e.rid); return x.get.filter((e) => { const i = l.indexOf(e.rid); if (i < 0) return false; l.splice(i, 1); return true; }).length; }, seen = new Set(), used = new Map(), out = [];
    const all = r.value.any ? [] : r.value.list.filter((x) => x.fit && key(x.get) !== now && x.pct > pct + 0.5).map((x) => ({ ...x, kept: kept(x) }));
    all.sort((a, b) => b.fit - a.fit || b.kept - a.kept || b.score - a.score);
    for (const x of all) {
      const k = key(x.get), top = x.get.reduce((a, b) => (a.worth >= b.worth ? a : b)).rid; if (seen.has(k) || (used.get(top) || 0) >= 2) continue;
      seen.add(k); used.set(top, (used.get(top) || 0) + 1); out.push(x); if (out.length >= limit) break;
    }
    return out;
  }

  /* How trades with one person ended. rows: finished trades with them, { status, r } where r is the result on the day, if known. offers: their open offers to you, as results. */
  function report(rows, offers = []) {
    const n = { completed: 0, declined: 0, expired: 0, countered: 0 }; let gave = 0, got = 0, known = 0;
    for (const x of rows) { const s = String(x.status || '').toLowerCase(); if (s in n) n[s]++; if (s === 'completed' && x.r && x.r.give.value > 0) { gave += x.r.give.value; got += x.r.get.value; known++; } }
    const o = offers.filter((r) => r && r.give.value > 0), pct = o.map((r) => r.pct).sort((a, b) => a - b), mid = pct.length ? (pct[(pct.length - 1) >> 1] + pct[pct.length >> 1]) / 2 : null;
    return { ...n, total: n.completed + n.declined + n.expired + n.countered, pct: gave ? (got / gave - 1) * 100 : null, diff: got - gave, known, offers: o.length, usual: mid };
  }

  /* What weighs an inventory down, by share of its value. Each row takes points off 100: its share times how much it matters. */
  const WEIGH = [['proj', 'projected', 70], ['down', 'lowering or may drop', 45], ['weak', 'in low demand', 30], ['slow', 'selling less than once a day', 25], ['bare', 'without a set value', 15]];
  function health({ items, facts = new Map(), way = () => null }) {
    const all = L.sum(items, (e) => e.worth); if (!all) return null;
    const is = { proj: (e) => e.projected, down: (e) => /down$/.test(way(e) || ''), weak: (e) => e.demand !== null && e.demand !== undefined && e.demand <= 1, slow: (e) => { const f = facts.get(e.rid); return !!f && f.sales < 1; }, bare: (e) => !e.value && !e.projected };
    const rows = []; let lost = 0;
    for (const [k, text, w] of WEIGH) { const l = items.filter(is[k]), v = L.sum(l, (e) => e.worth); if (!l.length) continue; lost += (v / all) * w; rows.push({ k, text, n: l.length, share: (v / all) * 100, off: (v / all) * w }); }
    const top = items.reduce((a, b) => (a.worth >= b.worth ? a : b)), part = (top.worth / all) * 100;
    if (items.length > 1 && part > 40) { const off = (part - 40) * 0.25; lost += off; rows.push({ k: 'top', text: top.name, n: 1, share: part, off }); }
    return { score: Math.max(0, Math.round(100 - lost)), rows: rows.sort((a, b) => b.off - a.off), is };
  }

  /* Offers you sent in the last day. sent: does Tally know it was yours: 1 yes, 0 no, undefined can't tell. */
  const today = (open, ended, sent, now = Date.now()) => { const day = (x) => now - x.at < DAY, l = ended.filter(day); return { n: open.filter(day).length + l.filter((x) => sent(x) === 1).length, unsure: l.some((x) => sent(x) === undefined) }; };

  const api = { counters, report, health, today };
  if (node) module.exports = api; else root.TallyPartner = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
