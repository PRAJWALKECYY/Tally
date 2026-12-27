/* Three small jobs that need no page: what to check before answering a trade, alerts for items you picked, and when an item on hold can be traded again.
   Pure: no page, no network. */
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports, L = node ? require('./logic.js') : root.TallyLogic, I = node ? require('./ideas.js') : root.TallyIdeas, DAY = 864e5;
  const pct = (n) => (Math.abs(n) >= 999 ? 'over 999%' : `${(Math.round(Math.abs(n) * 10) / 10).toFixed(1).replace(/\.0$/, '')}%`), names = (l) => { const n = [...new Set(l.map((e) => e.name))]; return n.length > 2 ? `${n[0]} and ${n.length - 1} more` : n.join(' and '); };

  /* ---------- Before you answer ---------- */
  /* give, get: resolved items. sales: Map of item to sales a day, where known. Worst first, never more than five lines. */
  function checks({ R, give, get, robux = [0, 0], facts = new Map(), sales = new Map(), keep = [], want = [], way = () => null }) {
    const out = [], add = (k, text, sub = '') => out.push({ k, text, sub }), many = (l) => (new Set(l.map((e) => e.name)).size > 1 ? ['are', 'them', 'they'] : ['is', 'it', 'it']);
    if (give.length && get.length) {
      const j = I.judge(R, give, get, robux), op = j.misses.find((m) => m.k === 'op'), v = j.misses.find((m) => m.k === 'valued'), n = pct(j.op);
      if (j.kind === 'equal') { if (j.pct < -0.05) add(j.pct < -5 ? 'bad' : 'warn', `You lose ${pct(j.pct)} on an even swap`, 'Same number of items each way'); else add('ok', j.pct > 0.05 ? `You gain ${pct(j.pct)} on an even swap` : 'An even swap', 'Same number of items each way'); }
      else if (j.kind === 'upgrade') { if (op && op.side === 'max') add('bad', `You overpay ${n} on this upgrade`, `Your limit is ${pct(op.lim)}`); else add('ok', j.op > 0.05 ? `You overpay ${n} on this upgrade` : j.op < -0.05 ? `You gain ${n} on this upgrade` : 'You overpay nothing on this upgrade', j.op > 0.05 && Number.isFinite(j.hi) ? `Your limit is ${pct(j.hi)}` : ''); }
      else if (op && op.side === 'min') add(j.op < 0 ? 'bad' : 'warn', j.op < 0 ? `You lose ${n} on this downgrade` : `They only overpay ${n} on this downgrade`, `You ask for at least ${pct(op.lim)}`); else add('ok', `They overpay ${n} on this downgrade`, `You ask for at least ${pct(j.lo)}`);
      if (v && !v.near && j.kind === 'downgrade') { const l = get.filter((e) => e.value).length; if (l < get.length) add('warn', l ? `Only ${l} of the ${get.length} items you get has a set value` : 'None of the items you get has a set value', 'The rest go by RAP, which moves more'); }
    }
    const bad = get.filter((e) => e.projected), late = get.filter((e) => !e.projected && (facts.get(e.rid) || {}).proj);
    if (bad.length) add('bad', `${names(bad)} ${many(bad)[0]} projected`, 'Don’t count it at full RAP'); else if (late.length) add('warn', `${names(late)} ${late.length > 1 ? 'were' : 'was'} projected recently`, 'Check the usual sale price'); else if (get.length) add('ok', 'Nothing you get is projected');
    const rate = (e) => sales.get(e.rid) ?? (facts.get(e.rid) || {}).sales, slow = get.filter((e) => rate(e) !== undefined && rate(e) < 1), weak = get.filter((e) => e.demand !== null && e.demand <= 1 && !slow.includes(e));
    if (slow.length) add('warn', `${names(slow)} ${new Set(slow.map((e) => e.name)).size > 1 ? 'sell' : 'sells'} less than once a day`, 'Slower to trade away');
    if (weak.length) add('warn', `${names(weak)} ${weak.length > 1 ? 'have' : 'has'} low demand`, 'Harder to trade away');
    if (!slow.length && !weak.length && get.length && get.every((e) => rate(e) !== undefined)) add('ok', 'Everything you get sells at least once a day', 'Easy to trade away');
    const no = give.filter((e) => e.rid && (keep.includes(e.rid) || R.protected_give_ids.includes(e.rid))), up = give.filter((e) => /up$/.test(way(e) || '') && !no.includes(e)), down = get.filter((e) => /down$/.test(way(e) || ''));
    if (no.length) add('bad', `${names(no)} ${many(no)[0]} on your not-for-trade list`, 'You’d be giving it away');
    if (up.length) add('warn', `${names(up)} may still go up`, 'You’d be giving it away');
    if (down.length) add('warn', `${names(down)} ${down.some((e) => way(e) === 'down') ? (many(down)[0] === 'is' ? 'is lowering' : 'are lowering') : 'may drop'}`, 'You’d be getting it');
    const hit = get.filter((e) => want.includes(e.rid)); if (hit.length) add('ok', `${names(hit)} ${many(hit)[0]} on your want list`);
    const rank = { bad: 0, warn: 1, ok: 2 }; return out.map((x, i) => [x, i]).sort((a, b) => rank[a[0].k] - rank[b[0].k] || a[1] - b[1]).map((x) => x[0]).slice(0, 5);
  }

  /* ---------- Alerts for one item ---------- */
  const FIELDS = [['value', 'Value reaches'], ['rap', 'RAP reaches'], ['demand', 'Demand changes'], ['projected', 'Projected mark changes']];
  const now_ = (e, f) => (f === 'demand' ? e.demand : e[f] || (f === 'projected' ? false : 0));
  /* A new alert, or a sentence saying why it can't be one. Which way it has to move follows from where the item is now. */
  function make(e, f, to, now = Date.now()) {
    const was = now_(e, f), key = `${e.id}:${f}`; if (f === 'demand' || f === 'projected') return { key, id: e.id, f, was, at: now, hit: 0 };
    to = Math.round(Number(to)); if (!(to > 0)) return 'Type the number to wait for.';
    if (to === was) return `Its ${f === 'rap' ? 'RAP' : 'value'} is already ${L.full(to)}.`;
    return { key: `${key}:${to}`, id: e.id, f, to, up: to > was, at: now, hit: 0 };
  }
  /* What to tell you about now. Numbers tell you once. Demand and projected tell you every time. */
  function due(alerts, items, now = Date.now()) {
    const fired = [], list = alerts.map((a) => {
      const e = items[a.id]; if (!e) return a; const v = now_(e, a.f);
      if (a.f === 'demand' || a.f === 'projected') { if (v === a.was) return a; fired.push({ a, e, text: a.f === 'demand' ? `Demand is now ${L.DEMAND[v] || 'unrated'}` : v ? 'Now marked projected' : 'No longer projected' }); return { ...a, was: v, hit: now }; }
      if (a.hit || !v || (a.up ? v < a.to : v > a.to)) return a;
      fired.push({ a, e, text: `${a.f === 'rap' ? 'RAP' : 'Value'} is ${L.full(v)}. You asked to hear at ${L.full(a.to)}.` }); return { ...a, hit: now };
    });
    return { list, fired };
  }

  /* ---------- Items on hold ---------- */
  /* Roblox holds a Limited for up to 2 days after a trade and up to 7 after buying it from someone, and doesn't say when it ends. So this counts from when Tally first knew. */
  const TRADED = 2 * DAY, BOUGHT = 7 * DAY;
  /* old: { copy: { id, name, at, t, seen } }. traded: copies you got in a trade. Returns the new record and what has just come off hold. */
  function holds(old, items, traded = new Set(), now = Date.now()) {
    const next = {}, free = [], by = new Map(items.filter((i) => i.inst).map((i) => [i.inst, i]));
    for (const [k, i] of by) if (i.hold) { const o = old[k]; next[k] = { id: i.id, type: i.type, name: i.name, at: o ? o.at : now, t: !!(o && o.t) || traded.has(k), seen: true }; }
    for (const [k, o] of Object.entries(old)) if (!next[k]) { const i = by.get(k); if (o.seen) { if (i) free.push({ ...o, inst: k }); } else if (now - o.at < 36e5 && !i) next[k] = o; }
    return { next, free };
  }
  const until = (h) => h.at + (h.t ? TRADED : BOUGHT);
  const left = (h, now = Date.now()) => { if (!h) return ''; const m = Math.ceil((until(h) - now) / 6e4), d = Math.floor(m / 1440), r = Math.floor((m % 1440) / 60); return m <= 0 ? 'Any time now' : d ? `${d}d${r ? ` ${r}h` : ''}` : m >= 60 ? `${Math.floor(m / 60)}h` : `${m}m`; };
  /* Worth asking Roblox again? Only once something should be free, every 10 minutes at first, hourly if it drags on. */
  const recheck = (m, last, now = Date.now()) => { const over = Object.values(m).map((h) => now - (h.seen ? until(h) : h.at + 6e5)).filter((x) => x >= 0); return !!over.length && now - last >= (Math.min(...over) < 3 * 36e5 ? 6e5 : 36e5); };

  const api = { checks, FIELDS, make, due, holds, until, left, recheck };
  if (node) module.exports = api; else root.TallyWatch = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
