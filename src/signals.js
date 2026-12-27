/* Market signals: what stands out about an item right now, and why. Pure: no page, no network.
   Traders' words have no official meaning, so the cutoffs are Tally's. They were set in December 2026 against the lists of a tool traders use, item by item.
   May drop, Semi-proj, Projected and Lowering come straight from the value list. The rest come from the prices Tally saves once a day, helped by an item's own page where one has been read. */
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports, L = node ? require('./logic.js') : root.TallyLogic, I = node ? require('./ideas.js') : root.TallyIdeas, DAY = 864e5;
  const KINDS = [['down', 'May drop', 'RAP is 7% to 20% under value on an item people do trade, so value may come down to meet it.'], ['up', 'May rise', 'RAP has reached value and climbed 5% or more this week, so value may go up next. New ones show as not checked until Tally has read their week, and leave if they aren’t climbing.'], ['low', 'Lowering', 'Rolimons itself lists these as lowering.'], ['semi', 'Semi-proj', 'RAP is above the set value. Go by value, not RAP.'], ['warn', 'Warnings', 'Notes from Rolimons’ value team, such as a hoard being released, plus unstable items and values cut 25% or more at once in the last 14 days.'], ['silent', 'Silent proj', 'No set value and not marked by Rolimons, but RAP jumped 30% or more in one week and hasn’t come back down.'], ['cheap', 'Selling low', 'The cheapest copy is listed 15% or more under the set value. A chance to buy, or a sign that value is about to come down.'], ['new', 'New', 'Limiteds that first showed up on Rolimons’ list in the last 7 days. Their prices are still settling.'], ['proj', 'Projected', 'Marked projected by Rolimons. RAP was pushed up by a few high sales.'], ['nuked', 'Nuked', 'RAP is 30% or more under where it was six months ago, or value was cut in half within 90 days.']];
  const JUMP = 30, STILL = 12, FELL = 30, HALVED = 50, ONCE = 25, UNDER = 15;
  const p = (n) => `${Math.round(Math.abs(n))}%`;

  /* From Rolimons' dated changes: how far value has fallen in 90 days, and the biggest single cut in the last 14. */
  function cuts(past, id, value, now) {
    const h = past && past.m && past.m[id], S = now / 1000; if (!h || !value) return { fell: 0, once: 0 };
    let was = h.v0, first = 0, once = 0; for (const [t, v] of h.v) { if (t >= S - 90 * 86400 && !first) first = was; if (t >= S - 14 * 86400 && was > 0 && v > 0) once = Math.max(once, (1 - v / was) * 100); was = v; }
    return { fell: first > 0 ? (1 - value / first) * 100 : 0, once };
  }
  const near = (e) => !!e.value && !e.projected && e.trend === 2 && Math.abs(e.value - e.rap) <= Math.max(250, e.value * 0.005);
  /* A page read is good for two weeks, or until RAP moves 10%. Whether something is climbing this week needs a newer one. */
  const stale = (e, f, now = Date.now()) => { if (!f || f.half === undefined) return true; const age = now - f.at; return age > 14 * DAY || (age > DAY && (near(e) || (f.rap > 0 && Math.abs(e.rap / f.rap - 1) > 0.1))); };
  /* What an item's saved daily prices show: its climb over the last week, its biggest climb inside a week, and where it was half a year ago. days: [{ at, rap }], oldest first. */
  function saved(days, id, rap, now) {
    const l = days.map((d) => [d.at, d.rap[id]]).filter((x) => x[1] > 0); if (!l.length || !rap) return null;
    const age = (t) => (now - t) / DAY, week = l.filter(([t]) => age(t) >= 5 && age(t) <= 9).pop(), half = l.find(([t]) => age(t) >= 150), out = {}, all = [...l.filter(([t]) => age(t) < 120), [now, rap]];
    let up = 0, base = 0; for (let j = 1; j < all.length; j++) for (let i = j - 1; i >= 0 && all[j][0] - all[i][0] <= 8 * DAY; i--) { const c = (all[j][1] / all[i][1] - 1) * 100; if (c > up) { up = c; base = all[i][1]; } }
    if (week) out.drop = (1 - rap / week[1]) * 100; if (half) out.half = half[1]; if (up) out.jump = [up, base];
    return out;
  }
  /* f: facts from the item's page, if read. was: an earlier RAP, { rap, days }. */
  function signs({ e, f, past, was, days = [], low = 0, born = 0, now = Date.now() }) {
    const own = days.length ? saved(days, e.rid, e.rap, now) : null, weekly = !!own && own.drop !== undefined;
    const out = [], add = (k, text, tag, s = 2) => out.push({ k, text, tag: tag || KINDS.find((x) => x[0] === k)[1], s: Math.min(5, s) }), known = !!(f && f.half !== undefined);
    const week = weekly || (known && now - f.at < 2 * DAY); // its climb this week is still worth something
    const way = I.outlook(e, near(e) && !week ? null : weekly ? { ...f, drop: own.drop } : f), under = e.value ? p((1 - e.rap / e.value) * 100) : '';
    if (way === 'up') add('up', 'Rolimons lists it as rising.', 'Rising', 5); else if (way === 'down') add('low', 'Rolimons lists it as lowering.', null, 4);
    else if (way === 'mayup') add('up', `RAP is up ${p(weekly ? own.drop : f.drop)} this week and has reached its value.`, null, 3 + Math.abs(weekly ? own.drop : f.drop) / 10); else if (!week && near(e) && e.demand >= 2) add('up', 'RAP has reached its value. This week’s climb isn’t checked yet.', 'May rise, not checked', 1); else if (way === 'maydown') add('down', `RAP is ${under} under its value.`, null, 1 + (1 - e.rap / e.value) * 18);
    if (e.value && e.rap > e.value * 1.015) add('semi', `RAP is ${p((e.rap / e.value - 1) * 100)} over its value.`, null, 1 + (e.rap / e.value - 1) * 10);
    if (e.projected) add('proj', 'Marked projected by Rolimons. Don’t count it at RAP.', null, 3);
    else if (!e.value && (known || (own && own.jump))) { const [up, base] = known && !(own && own.jump && own.jump[0] > f.jump[0]) ? f.jump : own.jump; if (up >= JUMP && base && e.rap >= base * (1 + STILL / 100)) add('silent', `RAP jumped ${p(up)} in one week, from ${L.full(base)}.`, null, 1.5 + up / 40); }
    const c = cuts(past, e.rid, e.value, now), half = (own && own.half) || (known && f.half) || 0, old = half ? (1 - e.rap / half) * 100 : 0, lately = was && was.rap ? (1 - e.rap / was.rap) * 100 : 0;
    if (c.fell >= HALVED) add('nuked', `Value fell ${p(c.fell)} within 90 days, to ${L.full(e.value)}.`, null, 5); else if (old >= FELL) add('nuked', `RAP is ${p(old)} lower than six months ago, when it was ${L.full(half)}.`, null, old / 18); else if (lately >= 25) add('nuked', `RAP fell ${p(lately)} in ${was.days} days, to ${L.full(e.rap)}.`, null, lately / 12);
    if (e.value && low > 0 && !e.projected && low <= e.value * (1 - UNDER / 100)) add('cheap', `Cheapest copy is ${L.full(low)}, ${p((1 - low / e.value) * 100)} under its value.`, null, 1 + (1 - low / e.value) * 8);
    if (born) { const n = Math.floor((now - born) / DAY); add('new', `First seen ${n < 1 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`}.`, null, 2.5); }
    if (known && f.note) add('warn', f.note, 'Rolimons note', 4); else if (e.trend === 1) add('warn', 'Rolimons lists it as unstable.', 'Unstable');
    if (c.once >= ONCE) add('warn', `Value was cut ${p(c.once)} in one change in the last 14 days.`, 'Big cut', c.once / 9);
    if (e.hyped) add('warn', 'Rolimons marks it hyped. Hype prices often don’t last.', 'Hyped', 1.5);
    return out;
  }
  /* How much an item stands out: its strongest sign counts most, and a bigger item counts a little more than a small one. */
  const strength = (e, list) => { const s = list.map((x) => x.s).sort((a, b) => b - a); return s.length ? (s[0] + L.sum(s.slice(1), (x) => x) * 0.35) * (0.55 + Math.min(7, Math.log10(Math.max(100, e.value || e.rap))) / 8) : 0; };
  /* Items missing from every older day's prices, and when each first showed up. A crowd turning up at once is a longer list, not new items. */
  function newborn(db, days, now) {
    const out = new Map(), l = days.filter((d) => Object.keys(d.rap).length); if (!l.length) return out;
    for (const id in db.items) { if (l[0].rap[id] || !db.items[id].rap) continue; const at = l.find((d) => d.rap[id]), t = at ? at.at : now; if (now - t < 7 * DAY) out.set(id, t); }
    const by = new Map(); for (const t of out.values()) by.set(t, (by.get(t) || 0) + 1);
    for (const [id, t] of out) if (by.get(t) > 25) out.delete(id);
    return out;
  }
  /* Every limited: what stands out, and which ones still need their own page read, most telling first. */
  function scan({ db, live = {}, facts = new Map(), past, old = null, days = [], first = new Set(), now = Date.now() }) {
    const week7 = days.some((d) => now - d.at >= 5 * DAY && now - d.at <= 9 * DAY), items = [], todo = [], n = Object.fromEntries(KINDS.map(([k]) => [k, 0])), born = newborn(db, days, now);
    for (const id in db.items) {
      const e = I.item(db, id), f = facts.get(id), was = old && old.rap[id] ? { rap: old.rap[id], days: Math.round((now - old.at) / DAY) } : null, list = signs({ e, f, past, was, days, low: live[id] ? live[id][0] : 0, born: born.get(id) || 0, now });
      if (list.length) { items.push({ id, e, live: live[id] || null, list }); for (const k of new Set(list.map((s) => s.k))) n[k]++; }
      if ((e.value || e.rap >= 1000) && stale(e, f, now) && !(near(e) && week7)) {
        const b = live[id] && live[id][0], odd = !e.value && !e.projected && ((b && b < e.rap * 0.85) || (was && Math.abs(e.rap / was.rap - 1) > 0.15));
        todo.push([near(e) ? 6 : odd ? 5 : first.has(id) ? 4 : e.trend === 1 ? 3 : !e.value && !e.projected ? 2 : 1, odd ? Math.max(b ? 1 - b / e.rap : 0, was ? Math.abs(e.rap / was.rap - 1) : 0) : e.worth, id]);
      }
    }
    todo.sort((a, b) => b[0] - a[0] || b[1] - a[1]);
    return { items, todo: todo.map((x) => x[2]), n };
  }
  const api = { KINDS, signs, strength, scan, cuts, stale, saved, newborn };
  if (node) module.exports = api; else root.TallySignals = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
