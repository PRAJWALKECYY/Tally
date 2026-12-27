/* Pure trade maths. No DOM, no network, so it can be unit tested in Node. */
(function (root) {
  'use strict';

  const DEMAND = ['Terrible', 'Low', 'Normal', 'High', 'Amazing'];
  const TREND = ['Lowering', 'Unstable', 'Stable', 'Raising', 'Fluctuating'];
  // Numeric tags in the Rolimons ad feed, as used by the filters on rolimons.com/trades.
  const AD_TAGS = { 1: 'Demand', 2: 'Rares', 3: 'Robux', 4: 'Any', 5: 'Upgrade', 6: 'Downgrade', 7: 'RAP', 8: 'Wishlist', 9: 'Projecteds', 10: 'Adds' };
  const ROBUX_KEEP = 0.7; // Roblox takes 30% of Robux sent in a trade.

  const DEFAULTS = {
    pageValues: true, tradeLines: true, pills: true, proofBtn: true, pastBtn: true, moreLinks: true, rowBoxes: true, yield: true, demandBadge: true, itemFlags: true, hoverCards: true, profileBar: true, itemBar: true, cardTags: true,
    goal: null, soundTrade: 'chime', soundDone: 'win', soundOther: 'pop', soundVolume: 0.7, theme: 'roblox', fx: 'full', palette: 'classic', streamer: false, blurSerials: false, caseBack: 'ivory', casePose: 'throne', caseItems: null,
    notifyInbound: true, notifyCompleted: true, notifyInactive: false, notifyMinPct: null, notifyValues: true, notifyStay: false, notifyItems: false, notifyHold: false,
  };

  const norm = (s) => String(s || '').trim().toLowerCase();
  const has = (n) => typeof n === 'number' && n >= 0;

  function parseDb(raw) {
    const items = {}, byName = {}, list = (raw && raw.items) || {}, extra = (raw && raw.extra) || {}, meta = (raw && raw.meta) || {};
    // The public list leaves some limiteds out. `extra` holds those, read from Rolimons' own catalog page.
    // Only `b…` entries are bundles. Rolimons' own list also has an 11th number, which is not a bundle's ID.
    for (const [id, v] of [...Object.entries(extra).filter(([id]) => !list[id]), ...Object.entries(list)]) {
      items[id] = {
        id, name: v[0], acr: v[1] || '', rap: Math.max(0, v[2] || 0), value: v[3] > 0 ? v[3] : 0,
        demand: has(v[5]) ? v[5] : null, trend: has(v[6]) ? v[6] : null,
        projected: v[7] === 1, hyped: v[8] === 1, rare: v[9] === 1, bundle: /^b\d/.test(id) ? String(v[10] || id.slice(1)) : null, face: !!(meta[id] && meta[id][0]), copies: meta[id] ? meta[id][1] : null,
      };
      const k = norm(v[0]);
      byName[k] = k in byName ? null : id; // null marks an ambiguous name
    }
    return { items, byName, bundles: (raw && raw.bundles) || {} };
  }

  /* Finds the Rolimons entry for something on Roblox. Bundles use a different ID space, so they have their own map, then match by name. */
  /* Rolimons' catalog page into { extra, bundles }: limiteds missing from the public list, and bundle ID to list ID. */
  function readCatalog(html, items) {
    const m = String(html).match(/var item_details = (\{.*?\});/s);
    const c = m ? JSON.parse(m[1]) : {}, extra = {}, bundles = {}, meta = {}, live = {}; // live: cheapest copy and how many sellers
    const n = (x) => (typeof x === 'number' ? x : -1), names = new Map();
    for (const [id, v] of Object.entries(items)) { const k = norm(v[0]); names.set(k, [...(names.get(k) || []), id]); }
    for (const [key, v] of Object.entries(c)) {
      const [kind, id] = key.split(':');
      if (!/^\d+$/.test(id || '') || typeof v[0] !== 'string' || typeof v[8] !== 'number') continue;
      const row = [v[0], v[15] || '', v[8], n(v[16]), n(v[22]), n(v[17]), n(v[18]), n(v[19]), n(v[20]), n(v[21])];
      const now = (r) => { if (v[5] > 0) live[r] = [v[5], v[7] || 0]; };
      const rid = kind === '1' ? id : null, more = [v[1] === 'asset:18' ? 1 : 0, typeof v[11] === 'number' ? v[11] : null];
      if (rid) { meta[rid] = more; now(rid); if (!items[id]) extra[id] = row; }
      else if (names.has(norm(v[0]))) { const l = names.get(norm(v[0])); bundles[id] = l.find((i) => items[i][2] === v[8]) || l[0]; meta[bundles[id]] = more; now(bundles[id]); } // same name, so RAP decides
      else { extra[`b${id}`] = [...row, id]; bundles[id] = `b${id}`; meta[bundles[id]] = more; now(bundles[id]); }
    }
    return Object.keys(c).length > 500 ? { extra, bundles, meta, live } : null;
  }

  function lookup(db, { id, type, name }) {
    if (!db) return null;
    if (type !== 'Bundle' && id && db.items[id]) return db.items[id];
    if (type === 'Bundle' && db.items[db.bundles[id]]) return db.items[db.bundles[id]];
    const hit = name ? db.byName[norm(name)] : null;
    return hit ? db.items[hit] : null;
  }

  function resolve(db, it) {
    const e = lookup(db, it);
    const rap = (e && e.rap) || it.rap || 0;
    return {
      id: String(it.id || (e && (e.bundle || e.id)) || ''), type: it.type || (e && e.bundle ? 'Bundle' : 'Asset'), rid: e ? e.id : null,
      name: it.name || (e && e.name) || 'Unknown item', acr: e ? e.acr : '', rap,
      value: e ? e.value : 0, worth: (e && e.value) || rap, demand: e ? e.demand : null, trend: e ? e.trend : null,
      projected: !!(e && e.projected), rare: !!(e && e.rare), hyped: !!(e && e.hyped),
      serial: it.serial || null, hold: !!it.hold, inst: it.inst || null, known: !!e || rap > 0,
    };
  }

  const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);
  const afterTax = (n) => Math.floor((n || 0) * ROBUX_KEEP);
  const pctOf = (diff, base) => (base > 0 ? (diff / base) * 100 : diff > 0 ? 100 : 0);

  function avgDemand(items) {
    const d = items.filter((i) => i.demand !== null && i.worth > 0);
    const w = sum(d, (i) => i.worth), all = sum(items, (i) => i.worth);
    return w > 0 && w >= all * 0.5 ? sum(d, (i) => i.worth * i.demand) / w : null;
  }

  /* give/get: { items: resolved[], robux }. Returns totals and the win or loss in value and RAP. */
  function evaluate(give, get) {
    const side = (s, robux) => ({
      value: sum(s.items, (i) => i.worth) + robux, rap: sum(s.items, (i) => i.rap) + robux,
      count: s.items.length, robux, demand: avgDemand(s.items),
    });
    const a = side(give, give.robux || 0), b = side(get, afterTax(get.robux));
    const diff = b.value - a.value, rapDiff = b.rap - a.rap;
    const pct = pctOf(diff, a.value), rapPct = pctOf(rapDiff, a.rap);
    const empty = !a.count && !b.count && !a.robux && !b.robux;
    const verdict = empty ? 'empty' : diff > 0 ? 'win' : diff < 0 ? 'loss' : 'even';
    const top = (s) => Math.max(0, ...s.items.map((i) => i.worth));
    const kind = !a.count || !b.count ? 'open' : top(get) > top(give) * 1.1 && b.count <= a.count ? 'upgrade'
      : top(give) > top(get) * 1.1 && a.count <= b.count ? 'downgrade' : 'sidegrade';

    return { give: a, get: b, diff, rapDiff, pct, rapPct, verdict, kind };
  }

  const median = (l) => { if (!l.length) return null; const s = [...l].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

  /* Reads real sales to catch inflated RAP before anyone flags the item by hand. */
  function readSales(points, rap, now = Date.now()) {
    const pts = (points || []).map((p) => ({ t: Date.parse(p.date), v: p.value })).filter((p) => p.t && p.v > 0).sort((x, y) => x.t - y.t);
    const recent = pts.filter((p) => now - p.t <= 90 * 864e5);
    const mid = median(recent.map((p) => p.v));
    const enough = recent.length >= 5;
    const over = enough && rap ? (rap / mid - 1) * 100 : null;
    return { points: recent, median: mid, enough, over, inflated: over !== null && over >= 30 };
  }

  /* Combos of `pool` worth between lo% and hi% relative to `target`. Closest first, then fewer items. */
  function suggest(pool, target, { lo = -5, hi = 5, max = 4, limit = 6 } = {}) {
    const list = pool.filter((i) => i.worth > 0 && i.worth <= target * (1 + hi / 100)).sort((a, b) => b.worth - a.worth).slice(0, 60);
    const min = target * (1 + lo / 100), cap = target * (1 + hi / 100), aim = (min + cap) / 2, out = [], seen = new Set();
    const walk = (start, picked, total) => {
      if (total >= min && picked.length) {
        const key = picked.map((i) => i.rid || i.name).sort().join('|');
        if (!seen.has(key)) { seen.add(key); out.push({ items: [...picked], total, pct: pctOf(total - target, target) }); }
      }
      if (picked.length === max || out.length > 4000) return;
      for (let i = start; i < list.length; i++) {
        const next = total + list[i].worth;
        if (next > cap) continue;
        if (next + list[i].worth * (max - picked.length - 1) < min) break; // sorted, so nothing later can reach it
        picked.push(list[i]); walk(i + 1, picked, next); picked.pop();
      }
    };
    if (target > 0) walk(0, [], 0);
    const score = (o) => Math.abs(o.total - aim) / target + o.items.length * 0.004 + o.items.filter((i) => i.projected).length * 0.05;
    return out.sort((a, b) => score(a) - score(b)).slice(0, limit);
  }

  function diffDb(prev, next, now = Date.now()) {
    const out = [];
    for (const id in next.items) {
      const a = prev.items[id], b = next.items[id];
      if (!a) { out.push({ id, t: now, f: 'new', to: b.value || b.rap }); continue; }
      if (a.value !== b.value) out.push({ id, t: now, f: 'value', from: a.value, to: b.value });
      if (a.demand !== b.demand) out.push({ id, t: now, f: 'demand', from: a.demand, to: b.demand });
      if (a.projected !== b.projected) out.push({ id, t: now, f: 'projected', from: a.projected, to: b.projected });
    }
    return out;
  }

  /* Ads that want something you own, or offer something you want. */
  function matchAds(ads, db, { own = [], want = [], self = null } = {}) {
    const mine = new Set(own.map(String)), wish = new Set(want.map(String)), last = new Set(), out = [];
    for (const [id, t, userId, name, offer = {}, request = {}] of ads || []) {
      if (String(userId) === String(self) || last.has(userId)) continue; // newest ad per person
      last.add(userId);
      const o = (offer.items || []).map(String), r = (request.items || []).map(String);
      const fits = r.filter((x) => mine.has(x)), hits = o.filter((x) => wish.has(x));
      const res = (l) => l.map((x) => resolve(db, { id: x }));
      out.push({ id, t: t * 1000, userId, name, offer: res(o), robux: offer.robux || 0, request: res(r), tags: (request.tags || []).map((x) => AD_TAGS[x]).filter(Boolean), fits, hits, score: hits.length * 2 + fits.length });
    }
    return out.sort((a, b) => b.score - a.score || b.t - a.t);
  }

  /* Roblox v2 trade detail into { give, get } from my side. */
  function fromDetail(d, me) {
    const side = (o) => ({
      user: o.user, robux: o.robux || 0,
      items: (o.items || []).map((i) => ({ id: String((i.itemTarget && i.itemTarget.targetId) || ''), type: (i.itemTarget && i.itemTarget.itemType) || 'Asset', name: i.itemName, rap: i.recentAveragePrice || 0, serial: i.serialNumber || null, hold: !!i.isOnHold, inst: i.collectibleItemInstanceId || null })),
    });
    const A = side(d.participantAOffer), B = side(d.participantBOffer);
    const mineIsB = B.user && String(B.user.id) === String(me);
    return { id: d.tradeId, status: d.status, a: !mineIsB, give: mineIsB ? B : A, get: mineIsB ? A : B };
  }

  /* Matches rows on screen to a trade list in the same order. rows: words shown in each row. Null unless every row fits. */
  function lineUp(rows, list) {
    const out = [];
    let at = 0;
    for (const words of rows) {
      let hit = -1;
      for (let i = at; i < Math.min(list.length, at + 4) && hit < 0; i++) {
        const u = list[i].user || {};
        if (words.some((w) => w === norm(u.displayName) || w === norm(u.name))) hit = i;
      }
      if (hit < 0) return null;
      out.push(String(list[hit].id)); at = hit + 1;
    }
    return out.length ? out : null;
  }

  /* ---------- Profit ---------- */
  /* A Rolimons item page into a small history: value, demand, projected flags and RAP over time (seconds). */
  function readHistory(html, now = Date.now()) {
    const pick = (n, o, c) => { const m = String(html).match(new RegExp(`var ${n} = (\\${o}.*?\\${c});\\s*\\n`, 's')); try { return m ? JSON.parse(m[1]) : null; } catch { return null; } };
    const ch = pick('value_changes', '[', ']'), hs = pick('history_data', '{', '}');
    if (!ch && !hs) return null;
    const of = (k) => (ch || []).filter((c) => c[1] === k).sort((a, b) => a[0] - b[0]);
    const v = of(1), out = { at: now, v0: v.length ? Number(v[0][2]) || 0 : 0, v: v.map((c) => [c[0], Number(c[3]) || 0]), d: of(2).map((c) => [c[0], c[3] === null ? null : Number(c[3])]), p: of(4).map((c) => [c[0], c[3] ? 1 : 0]), r: [] };
    const t = (hs && hs.timestamp) || [], rap = (hs && hs.rap) || [];
    let last = 0;
    t.forEach((x, i) => { if (rap[i] > 0 && (x - last >= (now / 1000 - x < 730 * 86400 ? 3 : 14) * 86400 || i === t.length - 1)) { out.r.push([x, rap[i]]); last = x; } });
    return out;
  }
  /* Rolimons' value changes page: every item's changes in one request. `bundles` maps a bundle's id to the item it is listed as. */
  function readChanges(html, bundles = {}, now = Date.now()) {
    const src = String(html), i = src.search(/value_changes\s*=\s*\[\[/), a = i < 0 ? -1 : src.indexOf('[[', i), z = a < 0 ? -1 : src.indexOf(']]', a);
    let rows; try { rows = z < 0 ? null : JSON.parse(src.slice(a, z + 2)); } catch { rows = null; }
    if (!rows || rows.length < 100) return null;
    const out = {};
    for (const [t, id, kind, type, was, is] of rows.sort((x, y) => x[0] - y[0])) {
      const rid = kind === 2 ? bundles[id] || `b${id}` : String(id), k = out[rid] ??= { at: now, v0: null, v: [], d: [], p: [] };
      if (type === 1) { k.v0 ??= Number(was) || 0; k.v.push([t, Number(is) || 0]); } else if (type === 2) k.d.push([t, is === null ? null : Number(is)]); else if (type === 4) k.p.push([t, is ? 1 : 0]);
    }
    for (const k of Object.values(out)) k.v0 ??= 0;
    return out;
  }
  /* The latest value and demand changes from that page, in the shape diffDb writes them. */
  function recentChanges(all, db, n = 150) {
    const out = [];
    for (const id in all) if (db.items[id]) for (const [k, f] of [['v', 'value'], ['d', 'demand']]) { const l = all[id][k]; for (let i = Math.max(0, l.length - 5); i < l.length; i++) out.push({ id, t: l[i][0] * 1000, f, from: i ? l[i - 1][1] : k === 'v' ? all[id].v0 || null : null, to: l[i][1] || (k === 'd' ? l[i][1] : null) }); }
    return out.filter((c) => c.from !== c.to).sort((a, b) => b.t - a.t).slice(0, n);
  }
  const lastBefore = (l, t) => { let lo = 0, hi = l.length; while (lo < hi) { const m = (lo + hi) >> 1; if (l[m][0] <= t) lo = m + 1; else hi = m; } return l[lo - 1] || null; };
  /* What an item was worth at time t (ms). Today's numbers stand in for anything not known yet, and `exact` and `exactRap` say so.
     k.at: values are known up to here. k.rat: RAP is known up to here, 0 if it was never read. */
  function resolveAt(db, it, hist, t) {
    const e = resolve(db, it), k = hist && e.rid ? hist[e.rid] : null;
    if (!k || k.none) return { ...e, exact: false, exactRap: false };
    const s = t / 1000, rat = k.rat ?? k.at, r = t <= rat ? lastBefore(k.r, s) || k.r[0] : null, rap = r ? r[1] : e.rap, exactRap = !!r || !!(rat && t > rat);
    if (t > k.at) return { ...e, rap, worth: e.value || rap, exact: !!e.value || exactRap, exactRap };
    const v = lastBefore(k.v, s), d = lastBefore(k.d, s), p = lastBefore(k.p, s), value = v ? v[1] : k.v0;
    return { ...e, value, rap, worth: value || rap, demand: d ? d[1] : null, projected: !!(p && p[1]), exact: !!value || exactRap, exactRap };
  }

  /* Where value was gained and lost. trades: [{ id, at, user, give, get }].
     Everything is one of two things: the difference in a trade on the day, or an item changing value while you held it.
     owned: items you have now, or null if unknown. by: 'worth' or 'rap'. */
  function growth({ trades, db, hist = {}, owned = null, from = 0, to = Date.now(), by = 'worth' }) {
    const list = [...trades].sort((a, b) => a.at - b.at || a.id - b.id), memo = new Map(), missing = new Set(), ok = by === 'rap' ? 'exactRap' : 'exact', live = to >= Date.now() - 6e4;
    const at = (it, t, quiet) => {
      const e = resolve(db, it), k = `${e.rid || e.name}|${t}`;
      if (!memo.has(k)) memo.set(k, t >= to && live ? { ...e, exact: true, exactRap: true } : resolveAt(db, it, hist, t));
      const x = memo.get(k);
      if (!x[ok] && !quiet && e.rid) missing.add(e.rid);
      return x;
    };
    const key = by === 'rap' ? 'rapDiff' : 'diff', pkey = by === 'rap' ? 'rapPct' : 'pct';
    const lots = [], open = [], rows = [];
    let rough = 0;
    for (const t of list) {
      if (t.at > to) break;
      if (t.at >= from) {
        const give = { items: t.give.items.map((i) => at(i, t.at)), robux: t.give.robux }, get = { items: t.get.items.map((i) => at(i, t.at)), robux: t.get.robux };
        const then = evaluate(give, get), now = evaluate({ ...give, items: t.give.items.map((i) => at(i, to)) }, { ...get, items: t.get.items.map((i) => at(i, to)) });
        const exact = [...give.items, ...get.items].every((i) => i[ok]);
        rows.push({ ...t, then, now, exact, gain: then[key], pct: then[pkey], since: now[key] - then[key], kind: then.kind }); if (!exact) rough++;
      }
      for (const i of t.give.items) {
        const rid = resolve(db, i).rid || i.name;
        let n = i.inst ? open.findIndex((l) => l.it.inst === i.inst) : -1;
        if (n < 0) n = open.findIndex((l) => l.rid === rid && (!l.it.inst || !i.inst));
        if (n >= 0) open.splice(n, 1)[0].out = t.at;
      }
      t.get.items.forEach((i) => { const l = { it: i, rid: resolve(db, i).rid || i.name, in: t.at, out: null, trade: t.id }; lots.push(l); open.push(l); });
    }
    const rest = [];
    // Anything still open but no longer in the inventory was sold or given away at a price Tally can't see.
    if (owned) {
      const inst = new Set(owned.map((o) => o.inst).filter(Boolean)), left = new Map();
      for (const o of owned) { const r = resolve(db, o).rid || o.name; left.set(r, (left.get(r) || 0) + 1); }
      const has = (l) => l.it.inst && inst.has(l.it.inst);
      for (const l of open) if (has(l)) left.set(l.rid, left.get(l.rid) - 1);
      for (const l of open) if (!has(l)) { if (left.get(l.rid) > 0) left.set(l.rid, left.get(l.rid) - 1); else l.sold = true; }
      for (const o of owned) { const r = resolve(db, o).rid || o.name; if (left.get(r) > 0 && !(o.inst && open.some((l) => l.it.inst === o.inst))) { left.set(r, left.get(r) - 1); rest.push(o); } }
    }
    const worth = (i, t) => at(i, t)[by];
    const change = (l, a, b) => { const s = Math.max(l.in, a), e = Math.min(l.out ?? to, b); return l.sold || e <= s ? 0 : worth(l.it, e) - worth(l.it, s); };
    const held = lots.filter((l) => !l.sold && (l.out ?? to) > from).map((l) => ({ ...l, e: resolve(db, l.it), start: at(l.it, l.in, true), change: change(l, from, to), base: worth(l.it, Math.max(l.in, from)) }));
    const group = (k, l, f) => ({ k, list: l, n: l.length, sum: sum(l, f) });
    const G = (r) => r.gain, C = (l) => l.change, down = held.filter((l) => l.change < 0);
    const bad = (l) => l.start.projected, weak = (l) => !bad(l) && l.start.demand !== null && l.start.demand <= 1;
    const leaks = [
      group('over', rows.filter((r) => r.gain < 0 && r.pct <= -5), G), group('small', rows.filter((r) => r.gain < 0 && r.pct > -5), G),
      group('proj', down.filter(bad), C), group('weak', down.filter(weak), C), group('drop', down.filter((l) => !bad(l) && !weak(l)), C),
    ].filter((x) => x.n).sort((a, b) => a.sum - b.sum);
    const wins = [group('won', rows.filter((r) => r.gain > 0), G), group('rose', held.filter((l) => l.change > 0), C)].filter((x) => x.n).sort((a, b) => b.sum - a.sum);
    const kinds = ['upgrade', 'downgrade', 'sidegrade'].map((k) => { const l = rows.filter((r) => r.kind === k); return { k, n: l.length, sum: sum(l, G), pct: l.length ? sum(l, (r) => r.pct) / l.length : 0 }; }).filter((x) => x.n);
    const trading = sum(rows, G), holding = sum(held, C), start = Math.max(from, list.length ? list[0].at : to), points = [];
    for (let i = 0, n = 90; i <= n && rows.length; i++) { const t = i === n ? to : start + ((to - start) * i) / n; points.push({ t, v: sum(rows.filter((r) => r.at <= t), G) + sum(held, (l) => change(l, from, t)) }); }
    // What you have now, against what it was worth when you got it.
    const mine = [...open.filter((l) => !l.sold).map((l) => { const e = at(l.it, to, true), s = at(l.it, l.in, true); return { e: { ...e, hold: l.it.hold }, in: l.in, was: s[by], known: s[ok], now: e[by], change: s[ok] ? e[by] - s[by] : 0 }; }), ...rest.map((o) => { const e = at(o, to, true); return { e, in: null, was: 0, known: false, now: e[by], change: 0 }; })];
    const worthNow = owned ? sum(owned, (o) => at(o, to, true)[by]) : null, total = trading + holding, order = [...rows].sort((a, b) => b.gain - a.gain);
    const won = rows.filter((r) => r.gain > 0).length;
    return { mine, worthNow, before: worthNow === null ? null : worthNow - total, missing, won, best: order[0] || null, worst: order[order.length - 1] || null, rows: rows.reverse(), held, trading, holding, total: trading + holding, leaks, wins, kinds, points, rough, sold: lots.filter((l) => l.sold).length };
  }

  /* A list of items with some taken out, matched by exact copy where Roblox gives one. */
  function without(list, gone) {
    const l = [...list];
    for (const g of gone) { let n = g.inst ? l.findIndex((x) => x.inst === g.inst) : -1; if (n < 0) n = l.findIndex((x) => x.id === g.id && x.type === g.type); if (n >= 0) l.splice(n, 1); }
    return l;
  }
  /* What you had at time t: today's items with every later trade undone. */
  const ownedAt = (trades, owned, t) => [...trades].sort((a, b) => b.at - a.at || b.id - a.id).filter((x) => x.at > t).reduce((l, x) => [...without(l, x.get.items), ...x.give.items], owned);

  /* Gain per calendar month, oldest first. */
  function months(args, count = 12, now = Date.now()) {
    const out = [], d = new Date(now), first = args.trades.reduce((m, t) => Math.min(m, t.at), now);
    for (let i = count - 1; i >= 0; i--) {
      const a = new Date(d.getFullYear(), d.getMonth() - i, 1).getTime(), b = i ? new Date(d.getFullYear(), d.getMonth() - i + 1, 1).getTime() - 1 : now;
      if (b < first) continue;
      const g = growth({ ...args, from: a, to: b }); out.push({ t: a, v: g.total, n: g.rows.length });
    }
    return out;
  }

  const full = (n) => Math.round(n || 0).toLocaleString('en-US');
  function short(n) {
    const a = Math.abs(n || 0), s = n < 0 ? '-' : '';
    const f = (x, d) => (Math.floor(x * 10 ** d + 1e-6) / 10 ** d).toString();
    if (a >= 1e9) return s + f(a / 1e9, 2) + 'B';
    if (a >= 1e6) return s + f(a / 1e6, 2) + 'M';
    if (a >= 1e4) return s + f(a / 1e3, a >= 1e5 ? 0 : 1) + 'K';
    return s + full(a);
  }
  // Rolimons' five demand levels, shown as a rating out of 5.
  const rating = (d) => (d === null || d === undefined ? null : (d + 1).toFixed(1));
  const signed = (n, f = short) => (n > 0 ? '+' : n < 0 ? '−' : '') + f(Math.abs(n));
  const pctText = (p) => signed(p, (x) => (x >= 999 ? '999' : x >= 10 ? Math.round(x) : x.toFixed(1).replace(/\.0$/, '')) + '%');
  function ago(t, now = Date.now()) {
    const s = Math.max(0, (now - t) / 1000);
    return s < 60 ? 'just now' : s < 3600 ? `${Math.floor(s / 60)}m ago` : s < 86400 ? `${Math.floor(s / 3600)}h ago` : `${Math.floor(s / 86400)}d ago`;
  }

  /* A wait in plain words. */
  const span = (ms) => { const m = Math.ceil(ms / 6e4); return ms < 9e4 ? `${Math.max(1, Math.ceil(ms / 1000))} seconds` : m < 90 ? `${m} minutes` : `${Math.round(m / 60)} hours`; };
  const api = { span, DEMAND, TREND, AD_TAGS, DEFAULTS, parseDb, readCatalog, lookup, resolve, evaluate, readSales, suggest, diffDb, matchAds, fromDetail, afterTax, lineUp, readHistory, readChanges, recentChanges, resolveAt, growth, months, without, ownedAt, full, short, signed, pctText, rating, ago, norm, sum };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TallyLogic = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
