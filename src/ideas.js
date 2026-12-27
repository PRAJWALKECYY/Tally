/* Works out trades worth sending, from your rules, live values and who owns what.
   Pure maths: no page, no network, and nothing here can send anything. */
(function (root) {
  'use strict';
  const L = root.TallyLogic || (typeof require !== 'undefined' ? require('./logic.js') : null);
  const DAY = 864e5;
  /* OP is the overpay: in an upgrade you pay it, in a downgrade they do. */
  const band = (min, max, u0, u1, d0, d1, valued) => ({ min, max, settings: { upgrade_min_op_pct: u0, upgrade_max_op_pct: u1, downgrade_min_op_pct: d0, downgrade_max_op_pct: d1, min_daily_sales: 1, upgrade_min_item_step_pct: 20, downgrade_min_valued_items: 1, downgrade_valued_min_main_value: 10000, allow_upgrades: true, allow_downgrades: true, upgrade_valued_only: valued, downgrade_valued_only: valued } });
  const LIMITS = { upgrade_min_op_pct: 0, upgrade_max_op_pct: 8, upgrade_max_op_value: null, upgrade_max_rap_op_pct: null, downgrade_min_op_pct: 5, downgrade_max_op_pct: 15, downgrade_min_op_value: null, downgrade_min_rap_gain_pct: null, min_daily_sales: 1, upgrade_min_item_step_pct: 20, downgrade_min_valued_items: 1, downgrade_valued_min_main_value: 10000, allow_upgrades: true, allow_downgrades: true, upgrade_valued_only: false, downgrade_valued_only: false };
  const RULES = {
    ...LIMITS, min_rap_gain_pct: -10, protected_give_ids: [], blocked_receive_ids: [],
    block_projected: true, block_recent_projected: true, block_faces: false, block_unvalued_faces: true, block_egg_items: true, block_slow_selling: true, block_rising_give: true, block_rap_drop_send: true, rap_drop_pct: 5,
    min_receive_demand: null, allow_unknown_demand: true, use_rap_as_value: true, target_min_rap: null, target_max_rap: null, target_min_value: null, target_max_value: null, min_item_copies: null, max_item_copies: null, max_daily_sales: null, receive_item_value_floor: null,
    keep_maybe_rising: true, give_lowering_first: true, smart_partners: true, prioritize_rising: true, prioritize_smaller_active_inventories: true, max_give_items: null, max_receive_items: null,
    allow_equal: false, equal_min_gain_pct: null, equal_max_gain_pct: 5,
    lowering_receive: { enabled: false }, lowering_give: { enabled: true, use_custom_limits: true, limits: { upgrade_min_op_pct: 0, upgrade_max_op_pct: 10, upgrade_max_op_value: null, upgrade_max_rap_op_pct: null, downgrade_min_op_pct: 3, downgrade_max_op_pct: 10, downgrade_min_op_value: null, downgrade_min_rap_gain_pct: null } },
    two_item_trades: { upgrade: { enabled: true, use_default_limits: true, min_op_pct: 0, max_op_pct: 8 }, downgrade: { enabled: true, use_default_limits: true, min_op_pct: 5, max_op_pct: 15 } },
    value_profiles: { enabled: true, bands: [band(0, 10000, 0, 10, 8, 20, false), band(10000, 50000, 0, 8, 6, 16, false), band(50000, null, 0, 6, 5, 14, false)] },
    item_configs: { enabled: true, rules: [] },
  };
  const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x), isNum = (x) => typeof x === 'number' && Number.isFinite(x);
  const numbers = (o) => Object.fromEntries(Object.keys(LIMITS).filter((k) => isObj(o) && k in o && (typeof LIMITS[k] === 'boolean' ? typeof o[k] === 'boolean' : o[k] === null || isNum(o[k]))).map((k) => [k, o[k]]));
  const ids = (l) => [...new Set(l.map(String).filter((x) => /^b?\d+$/.test(x)))];
  /* Pasted settings into rules. Anything missing or of the wrong kind keeps its usual value. Null when it isn't settings at all. */
  function readRules(raw) {
    if (!isObj(raw) || Object.keys(raw).filter((k) => k in RULES).length < 3) return null;
    const out = structuredClone(RULES), flag = (o, k, to) => { if (isObj(o) && typeof o[k] === 'boolean') to[k] = o[k]; };
    for (const [k, d] of Object.entries(RULES)) {
      const v = raw[k];
      if (v === undefined || isObj(d)) continue;
      if (Array.isArray(d)) { if (Array.isArray(v)) out[k] = ids(v); } else if (typeof d === 'boolean') { if (typeof v === 'boolean') out[k] = v; } else if (v === null || isNum(v)) out[k] = v;
    }
    flag(raw.lowering_receive, 'enabled', out.lowering_receive);
    if (isObj(raw.lowering_give)) { flag(raw.lowering_give, 'enabled', out.lowering_give); flag(raw.lowering_give, 'use_custom_limits', out.lowering_give); if (isObj(raw.lowering_give.limits)) out.lowering_give.limits = numbers(raw.lowering_give.limits); }
    for (const k of ['upgrade', 'downgrade']) { const t = isObj(raw.two_item_trades) && raw.two_item_trades[k], o = out.two_item_trades[k]; if (isObj(t)) { flag(t, 'enabled', o); flag(t, 'use_default_limits', o); for (const q of ['min_op_pct', 'max_op_pct']) if (isNum(t[q])) o[q] = t[q]; } }
    if (isObj(raw.value_profiles)) { flag(raw.value_profiles, 'enabled', out.value_profiles); if (Array.isArray(raw.value_profiles.bands)) out.value_profiles.bands = raw.value_profiles.bands.filter((b) => isObj(b) && isNum(b.min) && (b.max === null || isNum(b.max))).slice(0, 12).map((b) => ({ min: b.min, max: b.max, settings: numbers(b.settings) })); }
    if (isObj(raw.item_configs)) { flag(raw.item_configs, 'enabled', out.item_configs); if (Array.isArray(raw.item_configs.rules)) out.item_configs.rules = raw.item_configs.rules.filter((r) => isObj(r) && Array.isArray(r.item_ids)).slice(0, 100).map((r) => ({ name: String(r.name || 'Item limits').slice(0, 80), side: r.side === 'receive' ? 'receive' : 'give', item_ids: ids(r.item_ids), settings: numbers(r.settings) })); }
    return out;
  }

  /* The limits for one trade: the usual ones, then its value band, then lowering items, then limits set for one item. */
  function limitsFor(R, main, give, get = []) {
    const b = R.value_profiles.enabled ? R.value_profiles.bands.find((x) => main >= x.min && (x.max === null || main < x.max)) : null;
    const l = { ...Object.fromEntries(Object.keys(LIMITS).map((k) => [k, R[k]])), ...(b ? b.settings : {}) };
    if (R.lowering_give.enabled && R.lowering_give.use_custom_limits && give.some((e) => e.trend === 0)) Object.assign(l, R.lowering_give.limits);
    if (R.item_configs.enabled) for (const r of R.item_configs.rules) if ((r.side === 'give' ? give : get).some((e) => r.item_ids.includes(e.rid))) Object.assign(l, r.settings);
    for (const k of ['allow_upgrades', 'allow_downgrades']) l[k] = R[k] && l[k];
    return l;
  }

  /* Where an item looks to be heading: 'up' and 'down' are Rolimons' own labels, 'mayup' and 'maydown' are read from its prices.
     Checked against past prices of real items: see README. Null when nothing stands out. */
  function outlook(e, f) {
    if (e.trend === 3) return 'up';
    if (e.trend === 0) return 'down';
    if (!e.value || e.projected || e.trend !== 2) return null; // with no set value, no sign beat a coin flip
    // Set against a list a trader showed me in December 2026: these gave all 6 of its rising items, and 12 of its 14 lowering items in a list of 20.
    const under = e.value - e.rap;
    if (Math.abs(under) <= Math.max(250, e.value * 0.005)) return f && -f.drop >= 5 ? 'mayup' : null; // RAP has reached value and is still climbing, so value is next
    return e.demand >= 2 && under >= 1000 && e.rap >= e.value * 0.8 && e.rap <= e.value * 0.935 ? 'maydown' : null; // value was set higher than copies have been selling for
  }
  /* Why an item of yours can't be offered, or null. */
  function cantGive(e, R, keep = []) {
    if (!e.rid || !e.worth) return 'unknown';
    if (e.hold) return 'hold';
    if (R.protected_give_ids.includes(e.rid) || keep.includes(e.rid)) return 'protected';
    return R.block_rising_give && e.trend === 3 ? 'rising' : null;
  }
  /* Why an item isn't wanted, from the value list alone. */
  function cantGet(e, R) {
    if (!e.rid || !e.worth) return 'unknown';
    if (R.blocked_receive_ids.includes(e.rid)) return 'blocked';
    if (R.block_projected && e.projected) return 'projected';
    if (R.block_egg_items && /\begg/i.test(e.name)) return 'egg';
    if (e.face && (R.block_faces || (R.block_unvalued_faces && !e.value))) return 'face';
    if (!R.lowering_receive.enabled && e.trend === 0) return 'lowering';
    if (!R.use_rap_as_value && !e.value) return 'unvalued';
    if (e.demand === null ? !R.allow_unknown_demand : R.min_receive_demand !== null && e.demand < R.min_receive_demand) return 'demand';
    const out = (v, lo, hi) => (lo !== null && v < lo) || (hi !== null && v > hi);
    if (out(e.rap, R.target_min_rap, R.target_max_rap) || out(e.worth, R.target_min_value, R.target_max_value) || (R.receive_item_value_floor !== null && e.worth < R.receive_item_value_floor)) return 'range';
    return e.copies !== null && e.copies !== undefined && out(e.copies, R.min_item_copies, R.max_item_copies) ? 'copies' : null;
  }
  /* The same, from what its own page says about sales and price. */
  function badFacts(f, R, minSales) {
    if (!f) return 'unread';
    if (R.block_recent_projected && f.proj) return 'recent';
    if (R.block_slow_selling && minSales !== null && f.sales < minSales) return 'slow';
    if (R.max_daily_sales !== null && f.sales > R.max_daily_sales) return 'fast';
    return R.block_rap_drop_send && R.rap_drop_pct !== null && f.drop >= R.rap_drop_pct ? 'dropping' : null;
  }

  const NEAR = 2.5; // points outside your range that still count as a near miss
  /* Holds one trade against the rules. ok, or near with what is just outside, or neither. */
  function judge(R, give, get, extra = [0, 0]) { // extra: what Robux on each side counts for
    const kind = give.length > get.length ? 'upgrade' : give.length < get.length ? 'downgrade' : 'equal', up = kind !== 'downgrade';
    const G = L.sum(give, (e) => e.worth) + extra[0], H = L.sum(get, (e) => e.worth) + extra[1], gr = L.sum(give, (e) => e.rap) + extra[0], hr = L.sum(get, (e) => e.rap) + extra[1], top = (l) => Math.max(...l.map((e) => e.worth));
    const main = up ? top(get) : top(give), lim = limitsFor(R, main, give, get), pct = ((H - G) / G) * 100, rapPct = gr ? ((hr - gr) / gr) * 100 : 0;
    const out = { kind, give, get, main, pct, rapPct, diff: H - G, rapDiff: hr - gr, ok: false, near: false, misses: [] }, no = (k, near, x = {}) => { out.misses.push({ k, near, ...x }); };
    if (give.some((a) => get.some((b) => a.rid === b.rid))) no('same');
    if (give.length > Math.min(4, R.max_give_items ?? 4) || get.length > Math.min(4, R.max_receive_items ?? 4)) no('count');
    if (R.min_rap_gain_pct !== null && rapPct < R.min_rap_gain_pct) no('rap');
    let lo, hi, op;
    if (kind === 'equal') { op = pct; lo = R.equal_min_gain_pct ?? 0; hi = R.equal_max_gain_pct ?? Infinity; if (!R.allow_equal) no('off'); }
    else {
      const two = give.length + get.length === 3 ? R.two_item_trades[kind] : null;
      op = up ? ((G - H) / H) * 100 : pct; lo = lim[`${kind}_min_op_pct`] ?? (up ? -Infinity : 0); hi = lim[`${kind}_max_op_pct`] ?? Infinity;
      if (two && !two.enabled) no('two', true); else if (two && !two.use_default_limits) { lo = two.min_op_pct; hi = two.max_op_pct; }
      if (!lim[`allow_${kind}s`]) no('off');
      if (lim[`${kind}_valued_only`] && get.some((e) => !e.value)) no('valued');
      if (up) {
        if (lim.upgrade_min_item_step_pct !== null && main < top(give) * (1 + lim.upgrade_min_item_step_pct / 100)) no('step');
        if (lim.upgrade_max_op_value !== null && G - H > lim.upgrade_max_op_value) no('cap');
        if (lim.upgrade_max_rap_op_pct !== null && hr && ((gr - hr) / hr) * 100 > lim.upgrade_max_rap_op_pct) no('rap');
      } else {
        if (lim.downgrade_min_valued_items !== null && main >= (lim.downgrade_valued_min_main_value ?? 0) && get.filter((e) => e.value).length < lim.downgrade_min_valued_items) no('valued');
        if (top(get) >= main) no('step');
        if (lim.downgrade_min_op_value !== null && H - G < lim.downgrade_min_op_value) no('cap');
        if (lim.downgrade_min_rap_gain_pct !== null && rapPct < lim.downgrade_min_rap_gain_pct) no('rap');
      }
    }
    if (op < lo - 1e-9) no('op', lo - op <= NEAR, { op, lim: lo, side: 'min' }); else if (op > hi + 1e-9) no('op', op - hi <= NEAR, { op, lim: hi, side: 'max' });
    out.op = op; out.lo = lo; out.hi = hi; out.ok = !out.misses.length; out.near = !out.ok && out.misses.length === 1 && !!out.misses[0].near;
    return out;
  }

  /* Every set of `min` to `max` items adding up to between lo and hi. Largest first, each set of items once. */
  function* combos(pool, lo, hi, min, max, cap = 1500) {
    const l = pool.filter((e) => e.worth <= hi).sort((a, b) => b.worth - a.worth), seen = new Set(), at = [];
    let n = 0;
    function* walk(from, total) {
      if (at.length >= min && total >= lo) { const k = at.map((e) => e.rid).sort().join('|'); if (!seen.has(k)) { seen.add(k); n++; yield [...at]; } }
      if (at.length === max) return;
      for (let i = from; i < l.length && n < cap; i++) {
        if (i > from && l[i].rid === l[i - 1].rid) continue; // a second copy of the same item only counts after the first
        const t = total + l[i].worth;
        if (t > hi) continue;
        if (t + l[i].worth * (max - at.length - 1) < lo) break;
        at.push(l[i]); yield* walk(i + 1, t); at.pop();
      }
    }
    yield* walk(0, 0);
  }

  /* The widest overpay any rule allows, so the search never has to look further out. */
  function reach(R) {
    const all = [R, ...(R.value_profiles.enabled ? R.value_profiles.bands.map((b) => b.settings) : []), ...(R.lowering_give.enabled ? [R.lowering_give.limits] : []), ...(R.item_configs.enabled ? R.item_configs.rules.map((r) => r.settings) : [])];
    const two = R.two_item_trades, pick = (k, f, d) => { const v = all.map((o) => o[k]).filter((x) => x !== undefined); return v.includes(null) ? d : f(...v); };
    return {
      up: [Math.min(pick('upgrade_min_op_pct', Math.min, -10), two.upgrade.min_op_pct) - NEAR, Math.max(pick('upgrade_max_op_pct', Math.max, 30), two.upgrade.max_op_pct) + NEAR],
      down: [Math.min(pick('downgrade_min_op_pct', Math.min, 0), two.downgrade.min_op_pct) - NEAR, Math.max(pick('downgrade_max_op_pct', Math.max, 40), two.downgrade.max_op_pct) + NEAR],
    };
  }

  const dem = (l) => { const w = L.sum(l, (e) => e.worth); return w ? L.sum(l, (e) => e.worth * (e.demand ?? 1)) / w : 1; };
  const heading = (e, facts) => outlook(e, facts.get(e.rid));
  const PULL = { up: 3, mayup: 2.4, maydown: -2.4, down: -3 };
  /* How good a trade is for you. Upgrades and downgrades are each scored against their own range, so neither crowds out the other. */
  function rate(j, facts, R) {
    const way = (l, m) => { const w = L.sum(l, (e) => e.worth); const v = l.map((e) => m[heading(e, facts)] || 0); return (l.reduce((s, e, i) => s + e.worth * v[i], 0) / w + v.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a), 0)) / 2; }; // half for how much of the trade it is, half for being there at all
    const width = (j.kind === 'upgrade' ? j.hi - j.op : j.op - j.lo), sales = Math.min(...j.get.map((e) => (facts.get(e.rid) || {}).sales ?? 0));
    return Math.max(-3, Math.min(5, Number.isFinite(width) ? width : 2)) * 1.4 + (dem(j.get) - dem(j.give)) * 2.5 + Math.max(-10, Math.min(15, j.rapPct)) * 0.15
      + (R.prioritize_rising ? way(j.get, { up: 14, mayup: 11, maydown: -11, down: -14 }) : 0) + (R.give_lowering_first ? way(j.give, { down: 11, maydown: 9 }) : 0) + Math.min(3, Math.log2(1 + sales)) - (j.get.length - 1) * 0.4 - (j.near ? 16 : 0);
  }

  /* How likely this person is to say yes, and why. Every sign is something they did: what they ask for, when they were on, how fast they trade. */
  function chance(p, j, now, R) {
    const up = j.kind === 'upgrade', why = [], on = (now - p.last) / 36e5; let fit = on < 0.25 ? 2 : on < 1 ? 1.5 : on < 24 ? 1 : 0;
    const asks = j.give.some((e) => p.wants.has(e.rid));
    if (asks) { fit += 5; why.push('asks for your item'); }
    if (!R.smart_partners) return { fit, asks, why };
    // In an ad, 5 means they want to upgrade, 6 to downgrade, 4 anything. Your upgrade is their downgrade.
    const wish = up ? 6 : 5, other = up ? 5 : 6;
    if (p.tags.includes(wish)) { fit += 3; why.push(up ? 'wants to downgrade' : 'wants to upgrade'); } else if (p.tags.includes(4)) { fit += 1; why.push('open to any offer'); } else if (p.tags.includes(other)) fit -= 3;
    const own = j.get.map((e) => p.copies.get(e.rid)).filter(Boolean), days = own.length ? Math.min(...own.map(([s]) => (s ? now / 1000 - s : 9e9))) / 86400 : null, old = own.length ? Math.max(...own.map(([s]) => (s ? now / 1000 - s : 0))) / 86400 : null;
    if (days !== null && days < 30) { fit += 1.5; why.push(`got ${j.get.length > 1 ? 'one' : 'it'} ${days < 1 ? 'today' : `${Math.floor(days)}d ago`}`); }
    if (old !== null && old > 365) fit -= 1.5; // held for over a year: probably a keeper
    if (own.some(([, n]) => n > 1)) { fit += 1; why.push('has more than one'); }
    if (R.prioritize_smaller_active_inventories) fit -= p.items.size > 20 ? 2 : p.items.size > 8 ? 1 : 0; // big collectors get more offers than they answer
    return { fit, asks, why };
  }

  /* What you can offer, what you'd take, and the order to read item pages in: the ones most likely to matter first. */
  function* plan({ db, mine, R, keep = [], ads = [] }) {
    const skipped = {}, pool = [], add = (m, k) => { m[k] = (m[k] || 0) + 1; };
    for (const e of mine) { const w = cantGive(e, R, keep); if (w) add(skipped, w); else pool.push(e); }
    pool.sort((a, b) => b.worth - a.worth);
    if (!pool.length) return { pool, skipped, order: [], targets: [], pieces: [] };
    const big = pool[0].worth, four = L.sum(pool.slice(0, 4), (e) => e.worth), small = Math.max(500, pool[pool.length - 1].worth * 0.12), W = reach(R), inAds = new Set(ads.flatMap((a) => ((a[4] || {}).items || []).map(String)));
    const targets = [], pieces = [];
    let n = 0;
    for (const i of Object.values(db.items)) {
      const w = i.value || i.rap;
      if (++n % 25 === 0) yield;
      if (w < small || w > Math.max(four, big)) continue;
      const e = item(db, i.id); if (cantGet(e, R)) continue;
      const s = (e.demand ?? 1) * 1.2 + (e.trend === 3 ? 2 : 0) + Math.min(5, Math.log10(1 + (e.copies || 0)) * 1.3) + (inAds.has(e.rid) ? 2 : 0) + (e.value ? 1.5 : 0);
      if (w < big) pieces.push([e, s + (w > big * 0.18 ? 1.5 : 0)]);
      const near = pool.find((p) => p.worth < w); // something of yours small enough to go up from
      if (near && targets.length < 700) { const it = combos(pool, w * (1 + W.up[0] / 100), w * (1 + W.up[1] / 100), 2, 4, 60); let hit = false; for (const c of it) if (judge(R, c, [e]).ok) { hit = true; break; } if (hit) targets.push([e, s + 2]); }
    }
    const best = new Map(); for (const [e, s] of [...targets, ...pieces]) best.set(e.rid, Math.max(s, best.get(e.rid) ?? -99));
    return { pool, skipped, order: [...best].sort((a, b) => b[1] - a[1]).map(([r]) => r), targets: targets.map(([e]) => e.rid), pieces: pieces.map(([e]) => e.rid) };
  }
  const item = (db, rid) => { const i = db.items[rid]; return { ...L.resolve(db, { id: i.bundle || i.id, name: i.name, type: i.bundle ? 'Bundle' : 'Asset' }), rid, face: i.face, copies: i.copies }; };

  /* Looks for trades with real people. A generator, so the caller can stop to breathe. Returns the best, most useful first. */
  function* find({ db, P: all, facts, R, ads = [], self = null, limit = 40, near = true, skip = new Set(), unknown = new Set() }) {
    // Your own items have to be read too, so nothing that may be rising is offered.
    const held = { wait: 0, maybe: 0 }, P = { pool: all.pool.filter((e) => { if (!R.keep_maybe_rising) return true; if (!facts.has(e.rid) && !unknown.has(e.rid)) { held.wait++; return false; } if (outlook(e, facts.get(e.rid)) === 'mayup') { held.maybe++; return false; } return true; }) };
    const W = reach(R), good = new Map(), why = {}, people = new Map(), out = [], now = Date.now();
    const person = (id, name, last) => { const k = String(id); if (!people.has(k)) people.set(k, { id: k, name, last, items: new Set(), wants: new Set(), tags: [], copies: new Map() }); const p = people.get(k); p.last = Math.max(p.last, last); return p; };
    for (const rid of facts.keys()) {
      if (!db.items[rid]) continue;
      const e = item(db, rid), f = facts.get(rid), lim = limitsFor(R, e.worth, []), bad = cantGet(e, R) || badFacts(f, R, lim.min_daily_sales);
      if (bad) { why[bad] = (why[bad] || 0) + 1; continue; }
      good.set(rid, e);
      for (const [id, name, last, since, n] of f.owners) if (String(id) !== String(self)) { const p = person(id, name, last * 1000); p.items.add(rid); p.copies.set(rid, [since || 0, n || 1]); }
    }
    for (const [, t, id, name, offer, request] of ads) {
      if (String(id) === String(self)) continue;
      const has = ((offer || {}).items || []).map(String).filter((r) => good.has(r)); if (!has.length && !people.has(String(id))) continue;
      const p = person(id, name, t * 1000); p.ad = true; if (!p.tags.length) p.tags = (request || {}).tags || []; has.forEach((r) => p.items.add(r)); ((request || {}).items || []).forEach((r) => p.wants.add(String(r)));
    }
    const push = (j, list) => {
      if (!(j.ok || (near && j.near))) return;
      const key = `${j.give.map((e) => e.rid).sort().join('+')}>${j.get.map((e) => e.rid).sort().join('+')}`;
      const who = list.filter((p) => !skip.has(`${key}@${p.id}`)).map((p) => ({ ...p, ...chance(p, j, now, R) })).sort((a, b) => b.fit - a.fit || b.last - a.last).slice(0, 12);
      if (who.length && !skip.has(key)) out.push({ ...j, key, who, score: rate(j, facts, R) + Math.min(6, who[0].fit) });
    };
    // Up: several of yours for one of theirs. Any owner will do, so each target is worked out once.
    const owners = new Map(); for (const p of people.values()) for (const r of p.items) { if (!owners.has(r)) owners.set(r, []); owners.get(r).push(p); }
    for (const [rid, e] of good) {
      const l = owners.get(rid); if (!l) continue;
      const found = [];
      for (const c of combos(P.pool, e.worth * (1 + W.up[0] / 100), e.worth * (1 + W.up[1] / 100), 2, 4, 400)) { const j = judge(R, c, [e]); if (j.ok || j.near) found.push(j); }
      found.sort((a, b) => b.ok - a.ok || rate(b, facts, R) - rate(a, facts, R)).slice(0, 5).forEach((j) => push(j, l));
      yield;
    }
    // Down: one of yours for several of theirs, so one person has to have them all.
    const mains = [...new Map(P.pool.map((e) => [e.rid, e])).values()], done = new Map();
    for (const p of people.values()) {
      if (p.items.size < 2) continue;
      const theirs = [...p.items].map((r) => good.get(r)).map((e) => [e, (e.demand ?? 1) + (R.prioritize_rising ? PULL[heading(e, facts)] || 0 : 0)]).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([e]) => e);
      for (const m of mains) {
        const found = [];
        for (const c of combos(theirs.filter((e) => e.worth < m.worth && e.rid !== m.rid), m.worth * (1 + W.down[0] / 100), m.worth * (1 + W.down[1] / 100), 2, 4, 300)) { const j = judge(R, [m], c); if (j.ok || j.near) found.push(j); }
        found.sort((a, b) => b.ok - a.ok || rate(b, facts, R) - rate(a, facts, R)).slice(0, 3).forEach((j) => { const k = `${m.rid}>${j.get.map((e) => e.rid).sort().join('+')}`; if (!done.has(k)) done.set(k, { j, l: [] }); done.get(k).l.push(p); });
      }
      yield;
    }
    for (const { j, l } of done.values()) push(j, l);
    // Best first, but not the same item or the same person over and over.
    const best = out.sort((a, b) => b.score - a.score), used = new Map(), ideas = [], hit = (k) => used.get(k) || 0;
    for (const x of best) {
      const main = (x.kind === 'downgrade' ? x.give : x.get).reduce((a, b) => (a.worth > b.worth ? a : b)).rid, ks = [`${x.kind}:${main}`, `who:${x.who[0].id}`, x.kind];
      if (hit(ks[0]) >= (x.kind === 'downgrade' ? 4 : 2) || hit(ks[1]) >= 3 || hit(ks[2]) >= limit * 0.7 || (x.near && ideas.length >= 24)) continue;
      ks.forEach((k) => used.set(k, hit(k) + 1)); ideas.push(x); if (ideas.length >= limit) break;
    }
    return { ideas, why, held, good: good.size, people: people.size, at: now };
  }

  /* The best sets of items for what you give, best first. Whatever is already picked on their side stays.
     One item given means a downgrade, several an upgrade; the other way comes after. Within that: inside your rules, then near
     misses, and in each the one that leaves you with the most. Only with none of those does it fall back to the closest trade. */
  function* fit({ db, give, items, locked = [], R, facts, extra = [0, 0], max = 4, limit = 12 }) {
    const full = (e) => { const i = db.items[e.rid]; return i ? { ...e, face: i.face, copies: i.copies } : e; };
    const G = L.sum(give, (e) => e.worth) + extra[0], base = L.sum(locked, (e) => e.worth) + extra[1], mine = new Set(give.map((e) => e.rid)), used = new Set(locked.map((e) => e.inst || e)), why = {}, W = reach(R), good = [], rest = [];
    const dir = give.length > 1 && locked.length < give.length - 1 ? 'upgrade' : 'downgrade', out = { list: [], why, dir, best: 0, least: 0 };
    if (!give.length || !(G > 0)) return out;
    for (const e of items.map(full)) {
      if (used.has(e.inst || e) || mine.has(e.rid) || !e.rid || !e.worth) continue;
      if (e.hold) { why.hold = (why.hold || 0) + 1; continue; }
      const f = facts.get(e.rid), bad = cantGet(e, R) || (f ? badFacts(f, R, limitsFor(R, e.worth, []).min_daily_sales) : null);
      rest.push(e); if (bad) why[bad] = (why[bad] || 0) + 1; else good.push(e);
    }
    const sizes = rest.map((e) => e.worth).sort((a, b) => b - a);
    out.best = base + L.sum(sizes.slice(0, max - locked.length), (x) => x); out.least = sizes.length ? base + sizes.at(-1) : base;
    const want = (e) => (e.demand ?? 1) + (R.prioritize_rising ? PULL[heading(e, facts)] || 0 : 0) + (e.value ? 1 : 0) + Math.min(1, e.worth / G);
    const fixed = locked.map(full), found = [];
    const look = function* (from, loose) {
      const all = from.filter((e) => e.worth >= G * 0.02 && e.worth <= G * 1.4).sort((a, b) => want(b) - want(a));
      for (let n = Math.max(1, fixed.length + 1); n <= max; n++) {
        const k = n - fixed.length, [lo, hi] = loose ? [G * 0.8, G * 1.35] : n < give.length ? [G / (1 + W.up[1] / 100), G / (1 + W.up[0] / 100)] : n > give.length ? [G * (1 + W.down[0] / 100), G * (1 + W.down[1] / 100)] : [G, G * 1.06];
        if (hi - base <= 0) continue;
        let c = 0;
        // Every item is tried alone; bigger sets are built from the most wanted ones.
        for (const s of combos(k === 1 ? all : all.slice(0, k === 2 ? 200 : 60), Math.max(1, lo - base), hi - base, k, k, 3000)) {
          if (++c % 40 === 0) yield;
          const j = judge(R, give, [...fixed, ...s], extra); if (j.misses.some((m) => m.k === 'same')) continue;
          const f = j.ok ? 2 : j.near ? 1 : 0, off = Math.max(0, j.lo - j.op, j.op - j.hi);
          if (loose || f) found.push({ ...j, fit: f, score: f ? j.pct * 3 + rate(j, facts, R) * 0.4 : (j.kind === 'equal' ? -40 : j.kind === dir ? 12 : 0) - (Number.isFinite(off) ? off : Math.abs(j.pct)) * 3 - j.misses.length * 4 + rate(j, facts, R) * 0.2 });
        }
        yield;
      }
    };
    yield* look(good, false);
    if (!found.length) yield* look(good, true);
    if (!found.length) { yield* look(rest, true); out.any = found.length > 0; } // items your rules would skip, only when there is nothing else
    const rank = (x) => (x.fit ? 10 + (x.kind === dir ? 5 : 0) + x.fit : x.pct < -10 ? -1 : 0); // with nothing in your rules, avoiding a big loss matters more than the direction
    found.sort((a, b) => rank(b) - rank(a) || b.score - a.score);
    const seen = new Map(); // not the same main item over and over
    for (const x of found) { const m = x.get.filter((e) => !fixed.includes(e)).reduce((a, b) => (a.worth >= b.worth ? a : b)).rid, n = seen.get(m) || 0; if (n >= 3) continue; seen.set(m, n + 1); out.list.push(x); if (out.list.length >= limit) break; }
    return out;
  }

  /* A Rolimons item page into the few facts the rules need. */
  function readFacts(html, now = Date.now()) {
    const src = String(html), grab = (n, o, c) => { const i = src.indexOf(`var ${n} = ${o}`); if (i < 0) return null; const z = src.indexOf(`${c};`, i); try { return JSON.parse(src.slice(src.indexOf(o, i), z + c.length)); } catch { return null; } };
    const s = grab('sales_data', '{', '}'), h = grab('history_data', '{', '}'), c = grab('bc_copies_data', '{', '}'), ch = grab('value_changes', '[', ']');
    if (!h && !c) return null;
    const S = now / 1000, st = (s && s.timestamp) || [], sv = (s && s.sales_volume) || [], from = S - 30 * 86400;
    let sold = 0; for (let i = st.length - 1; i >= 0 && st[i] >= from; i--) sold += sv[i] || 0;
    const ht = (h && h.timestamp) || [], hr = (h && h.rap) || [], rapAt = (t) => { for (let i = ht.length - 1; i >= 0; i--) if (ht[i] <= t && hr[i] > 0) return hr[i]; return null; };
    const rap = rapAt(S), was = rapAt(S - 7 * 86400), old = rapAt(S - 30 * 86400), flags = (ch || []).filter((x) => x[1] === 4).sort((a, b) => a[0] - b[0]), last = flags[flags.length - 1];
    // The biggest climb RAP made inside one week, and where it started: in the last 120 days, then in the last year. That is what a projection looks like.
    const climb = (days) => { let up = 0, base = 0; for (let i = ht.length - 1, j = i; i >= 0 && ht[i] > S - days * 86400; i--) { while (j >= 0 && ht[j] > ht[i] - 7 * 86400) j--; if (j >= 0 && hr[j] > 0 && hr[i] / hr[j] - 1 > up) { up = hr[i] / hr[j] - 1; base = hr[j]; } } return [Math.round(up * 1000) / 10, base]; };
    const owners = c ? c.owner_ids.map((id, i) => [id, c.owner_names[i], (c.bc_last_online || [])[i] || 0, Math.round(((c.bc_updated || [])[i] || 0) / 1000), (c.quantities || [])[i] || 1]).filter(([id, n, t]) => id > 1 && n && S - t < 7 * 86400).sort((a, b) => b[2] - a[2]) : [];
    // The usual cheapest price: the middle of each of the last three days, then the middle of those. One odd hour can't move it.
    const bp = (h && h.best_price) || [], mid = (l) => { const o = [...l].sort((a, b) => a - b), n = o.length; return n ? (o[(n - 1) >> 1] + o[n >> 1]) / 2 : 0; }, days = [[], [], []];
    for (let i = bp.length - 1; i >= 0 && S - ht[i] < 3 * 86400; i--) if (bp[i]) days[Math.max(0, Math.floor((S - ht[i]) / 86400))].push(bp[i]);
    const best = Math.round(mid(days.filter((l) => l.length).map(mid)));
    const note = /<pre[^<>]*value_changers_notes_text[^<>]*>([^<]*)</.exec(src), plain = (x) => x.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (m, d, x16, n) => (d ? String.fromCodePoint(+d) : x16 ? String.fromCodePoint(parseInt(x16, 16)) : { amp: '&', quot: '"', apos: '’', lt: '<', gt: '>', nbsp: ' ' }[n] || m)).replace(/\s+/g, ' ').trim();
    return { v: 3, at: now, rap: rap || 0, half: rapAt(S - 180 * 86400) || 0, note: note ? plain(note[1]).slice(0, 500) : '', jump: [...climb(120), ...climb(365)], best, sales: Math.round((sold / 30) * 100) / 100, drop: rap && was ? Math.round((1 - rap / was) * 1000) / 10 : 0, rise: rap && old ? Math.round((rap / old - 1) * 1000) / 10 : 0, proj: !!(last && (last[3] || S - last[0] < 30 * 86400)), owners: [...new Map(owners.map((o) => [o[0], o])).values()].slice(0, 250) };
  }

  const api = { RULES, outlook, chance, readRules, limitsFor, cantGive, cantGet, badFacts, judge, combos, plan, find, fit, item, readFacts, NEAR };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TallyIdeas = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
