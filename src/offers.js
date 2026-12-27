/* Offers: what needs a second look before you send or accept, and which of the offers you sent got accepted.
   Only reads. Cancelling, sending and answering stay on Roblox's own pages. */
(function (root) {
  'use strict';
  const L = root.TallyLogic, N = root.TallyNet, DAY = 864e5, SPAN = 90;
  const store = () => chrome.storage.local, get = async (k, d) => (await store().get(k))[k] ?? d;

  /* ---------- Who sent it ----------
     Roblox's list of finished trades doesn't say. An offer seen in Outbound is yours for certain, and is remembered.
     Older ones are only counted when your own open trades show a clear pattern in which side Roblox puts you on. */
  const noted = new Set();
  async function mark(me, rows, sent) {
    const fresh = rows.filter((x) => !noted.has(x.id)); if (!fresh.length) return;
    fresh.forEach((x) => noted.add(x.id));
    await store().set(Object.fromEntries(fresh.map((x) => [`o:${x.id}`, { me: String(me), s: sent ? 1 : 0 }])));
  }
  async function sides(me, ids) {
    const out = new Map(); if (!ids.length) return out;
    for (const [k, v] of Object.entries(await store().get(ids.map((i) => `o:${i}`)))) if (v.me === String(me)) out.set(k.slice(2), v.s);
    return out;
  }
  /* known: [{ s, a }]. s: 1 if you sent it. a: true if Roblox lists you first. Returns the side a sender is on, or null if that can't be told. */
  function rule(known) {
    const l = known.filter((x) => typeof x.a === 'boolean'), sent = l.filter((x) => x.s), got = l.filter((x) => !x.s);
    if (sent.length < 2 || got.length < 2) return null;
    const a = sent[0].a;
    return sent.every((x) => x.a === a) && got.every((x) => x.a === !a) ? a : null;
  }

  /* ---------- Reading ---------- */
  let job = null;
  async function work(who, budget) {
    const me = String(who.id), now = Date.now(), stop = now + budget, left = () => Date.now() < stop, from = now - SPAN * DAY, when = (x) => Date.parse(x.created) || 0;
    const state = { me, busy: true, read: 0, total: 0, done: false, error: null }, tell = (o) => { Object.assign(state, o, { at: Date.now() }); return store().set({ offersSync: { ...state } }); };
    const slim = (x) => ({ id: x.id, at: when(x), status: x.status, user: x.user && { id: x.user.id, name: x.user.name, displayName: x.user.displayName } });
    try {
      const pages = async (type, max) => { const out = []; let cur = ''; for (let i = 0; i < max; i++) { const d = await N.list(type, cur, 100, N.BULK), l = d.data || []; out.push(...l); cur = d.nextPageCursor || ''; if (!cur || (l.length && when(l[l.length - 1]) < from)) return { l: out, all: true }; } return { l: out, all: false }; };
      const old = await get('closedTrades'), recent = old && old.me === me && now - old.at < 3e5;
      const [out, inn] = await Promise.all([pages('outbound', 5), N.list('inbound', '', 100, N.BULK).then((d) => d.data || [])]);
      await mark(me, out.l, true); await mark(me, inn, false);
      let closed = old;
      if (!recent) { const [c, d] = await Promise.all([pages('inactive', 10), pages('completed', 10)]), cut = Math.max(from, ...[c, d].map((p) => (p.all || !p.l.length ? from : when(p.l[p.l.length - 1])))); closed = { me, at: Date.now(), list: [...c.l, ...d.l].map(slim).filter((x) => x.at >= cut).sort((a, b) => b.at - a.at), from: cut }; await store().set({ closedTrades: closed }); }
      const ended = closed.list;
      const dir = await sides(me, [...out.l, ...inn, ...ended].map((x) => x.id)), probe = [];
      for (const s of [1, 0]) for (const x of [...out.l, ...inn, ...ended].filter((y) => dir.get(String(y.id)) === s).slice(0, 5)) { try { probe.push({ s, a: (await N.trade(x.id, me, N.BULK, true)).a }); } catch (e) { if (e.status === 401 || e.status === 429) throw e; } }
      const side = rule(probe); await store().set({ sideRule: { me, a: side } });
      const todo = ended.filter((x) => (dir.has(String(x.id)) ? dir.get(String(x.id)) === 1 : side !== null)).slice(0, 600), have = await N.saved(todo.map((x) => x.id), me);
      const need = todo.filter((x) => { const t = have.get(x.id); return !t || (t.a === undefined && !dir.has(String(x.id))); }); let bad = 0;
      await tell({ total: todo.length, read: todo.length - need.length });
      for (const x of need) {
        if (!left()) return { ok: true, done: false };
        try { await N.trade(x.id, me, N.BULK, true); } catch (e) { if (e.status === 401 || e.status === 429) throw e; bad++; }
        await tell({ read: state.read + 1 });
      }
      await tell({ done: true, bad });
      return { ok: true, done: true };
    } catch (e) { state.error = e.status === 429 ? 'Roblox asked for a break' : e.status === 401 ? 'Signed out' : 'Roblox didn’t answer'; return { ok: false, error: state.error };
    } finally { await tell({ busy: false }); }
  }
  const run = (who, budget) => (who ? (job ??= work(who, budget).finally(() => { job = null; })) : Promise.resolve({ ok: false }));

  /* ---------- Worth on the day ---------- */
  /* Rolimons' dated value changes, cut down to what an offer from the last few months can need. */
  function past(all, now = Date.now()) {
    const s = (now - (SPAN + 40) * DAY) / 1000, m = {};
    for (const id in all) { const v = all[id].v, i = v.findIndex((x) => x[0] >= s); if (i >= 0) m[id] = { v0: i ? v[i - 1][1] : all[id].v0 || 0, v: v.slice(i) }; }
    return { at: now, m };
  }
  const histOf = (p) => { const out = {}; if (p) for (const id in p.m) out[id] = { ...p.m[id], at: p.at, d: [], p: [], r: [] }; return out; };
  const worthAt = (db, t, hist, at) => { const f = (s) => ({ items: s.items.map((i) => (at ? L.resolveAt(db, i, hist, at) : L.resolve(db, i))), robux: s.robux }); return L.evaluate(f(t.give), f(t.get)); };

  /* ---------- Results ---------- */
  const OUTCOME = { completed: 'yes', declined: 'no', expired: 'late', countered: 'counter' };
  /* pct is what you gain on what you give, so below zero means you overpay. */
  const BANDS = [[10, Infinity, 'Asking for over 10% more'], [5, 10, 'Asking for 5% to 10% more'], [0, 5, 'Even to 5% more'], [-5, 0, 'Overpaying up to 5%'], [-10, -5, 'Overpaying 5% to 10%'], [-20, -10, 'Overpaying 10% to 20%'], [-Infinity, -20, 'Overpaying over 20%']];
  const band = (p) => BANDS.findIndex(([lo, hi]) => p >= lo && (p < hi || hi === Infinity));
  function tally(l) { const n = { sent: l.length, yes: 0, no: 0, late: 0, counter: 0 }; for (const x of l) n[x.out]++; return { ...n, rate: n.sent ? (n.yes / n.sent) * 100 : null }; }
  /* rows: [{ id, at, status, user, t }], your own finished offers. */
  function results({ rows, db, hist = {}, from = 0 }) {
    const list = []; let failed = 0;
    for (const x of rows) {
      if (x.at < from || !x.t) continue;
      const out = OUTCOME[String(x.status || '').toLowerCase()]; if (!out) { failed++; continue; }
      const r = worthAt(db, x.t, hist, x.at); list.push({ ...x, out, r, kind: r.kind, pct: r.pct, band: band(r.pct) });
    }
    const kinds = {};
    for (const k of ['upgrade', 'downgrade', 'sidegrade']) { const l = list.filter((x) => x.kind === k); kinds[k] = { ...tally(l), bands: BANDS.map((b, i) => ({ i, text: b[2], ...tally(l.filter((x) => x.band === i)) })).filter((b) => b.sent), tip: insight(l) }; }
    const asked = new Map();
    for (const x of list) for (const id of new Set(x.r && x.t.get.items.map((i) => (L.lookup(db, i) || {}).id).filter(Boolean))) { const a = asked.get(id) || { id, sent: 0, yes: 0 }; a.sent++; if (x.out === 'yes') a.yes++; asked.set(id, a); }
    return { list, failed, all: tally(list), kinds, never: [...asked.values()].filter((a) => a.sent >= 5 && !a.yes).sort((a, b) => b.sent - a.sent).slice(0, 6) };
  }
  /* Did paying more get more accepted? Only answered with enough offers on both sides, otherwise it says so. */
  const ENOUGH = 20;
  function insight(l) {
    if (l.length < ENOUGH * 2) return { k: 'few', need: ENOUGH * 2 - l.length };
    let split = false;
    for (let i = 0; i < BANDS.length - 1; i++) {
      const a = tally(l.filter((x) => x.band <= i)), more = l.filter((x) => x.band > i), b = tally(more);
      if (a.sent < ENOUGH || b.sent < ENOUGH) continue;
      split = true;
      if (a.yes >= 3 && b.rate < a.rate + 2) return { k: 'enough', i, a, b, extra: Math.round(L.sum(more.filter((x) => x.out === 'yes'), (x) => Math.max(0, (BANDS[i][0] - x.pct) / 100) * x.r.give.value)) };
    }
    if (!split) return { k: 'one' };
    const best = BANDS.map((_, i) => ({ i, ...tally(l.filter((x) => x.band === i)) })).filter((b) => b.sent >= ENOUGH).sort((a, b) => b.rate - a.rate)[0];
    return best && best.yes ? { k: 'best', i: best.i, a: best } : { k: 'none' };
  }

  /* ---------- Checks ---------- */
  const names = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`);
  const keyOf = (db, l) => l.map((i) => i.rid || (L.lookup(db, i) || {}).id || `${i.type}${i.id}`).sort().join();
  const sameKey = (db, t) => `${keyOf(db, t.give.items)}|${t.give.robux || 0}|${keyOf(db, t.get.items)}|${t.get.robux || 0}`;
  const p1 = (n) => `${Math.round(Math.abs(n) * 10) / 10}%`, says = (p) => (p >= 0 ? `up ${p1(p)}` : `down ${p1(p)}`);
  /* What to look at in one open trade, most serious first. check: { theirs, mine } from N.owns. twin: another open offer just like it. */
  function flags({ x, t, type, db, hist = {}, check, twin, who = 'They', now = Date.now() }) {
    const out = [], sent = Date.parse(x.created) || now, ends = Date.parse(x.expiration) || 0, c = check || {};
    for (const [k, r] of [['theirs', c.theirs], ['mine', c.mine]]) if (r && r.k === 'gone') {
      const hard = r.missing.filter((i) => i.type !== 'Bundle'), l = hard.length ? hard : r.missing, item = names(l.map((i) => i.name));
      // Roblox's inventory list leaves bundles out, so for those there is only the tradable list to go by.
      out.push({ k: 'gone', bad: true, short: 'Item gone', text: hard.length ? (k === 'mine' ? `You no longer have ${item}, so this trade can’t go through.` : `${who} no longer ${who === 'They' ? 'have' : 'has'} ${item}, so this trade can’t go through.`) : `Roblox no longer lists ${item} as tradable for ${k === 'mine' ? 'you' : who === 'They' ? 'them' : who}.` });
    }
    if (t) {
      const was = worthAt(db, t, hist, sent), is = worthAt(db, t, hist, 0);
      if (is.pct - was.pct <= -3) out.push({ k: 'drift', bad: true, short: 'Worse now', text: `Values changed since this was sent. You’d come out ${says(is.pct)} now, and it was ${says(was.pct)} then.` });
    }
    if (twin) out.push({ k: 'twin', short: 'Sent twice', text: 'You have this same offer open with them more than once.' });
    if (ends && ends > now && ends - now < DAY) out.push({ k: 'ends', short: 'Ends soon', text: `This expires in ${Math.max(1, Math.round((ends - now) / 36e5))}h.` });
    else if (type === 'outbound' && now - sent >= 3 * DAY) out.push({ k: 'old', short: 'No answer yet', text: `No answer for ${Math.floor((now - sent) / DAY)} days. If you’d rather offer those items to someone else, cancel it on Roblox.` });
    return out;
  }
  /* Open offers with the same person, the same items and the same Robux. */
  function twins(rows, data, db) {
    const by = new Map(), out = new Set();
    for (const x of rows) { const t = data.get(x.id); if (!t || !x.user) continue; const k = `${x.user.id}|${sameKey(db, t)}`; if (by.has(k)) { out.add(x.id); out.add(by.get(k)); } else by.set(k, x.id); }
    return out;
  }

  /* Your offers to one player: the open ones, and those that ended in the last 90 days. */
  let sentList = { at: 0, me: '', job: null };
  function openOffers(me) {
    if (sentList.me === String(me) && Date.now() - sentList.at < 6e4) return sentList.job;
    const p = N.list('outbound', '', 100, N.SEEN).then(async (d) => { await mark(me, d.data || [], true); return d.data || []; });
    p.catch(() => { sentList.at = 0; });
    sentList = { at: Date.now(), me: String(me), job: p }; return p;
  }
  async function between(me, user) {
    const [open, d] = await Promise.all([openOffers(me).catch(() => []), store().get(['closedTrades', 'sideRule'])]), hit = (x) => x.user && String(x.user.id) === String(user);
    const now = open.filter(hit), ended = ((d.closedTrades && d.closedTrades.me === String(me) && d.closedTrades.list) || []).filter(hit), dir = await sides(me, ended.map((x) => x.id)), have = await N.saved(ended.map((x) => x.id), me), a = d.sideRule && d.sideRule.me === String(me) ? d.sideRule.a : null;
    const mine = ended.filter((x) => { const s = dir.get(String(x.id)), t = have.get(x.id); return t && (s === undefined ? a !== null && a !== undefined && t.a === a : s === 1); });
    const got = await Promise.all(now.slice(0, 12).map((x) => N.trade(x.id, me, N.SEEN).then((t) => ({ id: x.id, at: Date.parse(x.created) || 0, open: true, t }), () => null)));
    return { open: now.length, list: [...got.filter(Boolean), ...mine.map((x) => ({ id: x.id, at: x.at, status: x.status, t: have.get(x.id) }))] };
  }
  /* Everything finished lately: the saved record, plus the newest page of each list. One read a minute at most, shared by all who ask. */
  let endedList = { at: 0, me: '', job: null };
  function ended(me) {
    if (endedList.me === String(me) && Date.now() - endedList.at < 12e4) return endedList.job;
    const slim = (x) => ({ id: x.id, at: Date.parse(x.created) || 0, status: x.status, user: x.user });
    const p = Promise.all([store().get('closedTrades'), ...['completed', 'inactive'].map((t) => N.list(t, '', 100, N.SEEN).then((d) => (d.data || []).map(slim)))]).then(([d, ...l]) => { const old = d.closedTrades && d.closedTrades.me === String(me) ? d.closedTrades.list : []; return [...new Map([...old, ...l.flat()].map((x) => [x.id, x])).values()].sort((a, b) => b.at - a.at); });
    p.catch(() => { endedList.at = 0; }); endedList = { at: Date.now(), me: String(me), job: p }; return p;
  }
  /* How many trades you sent in the last 24 hours. */
  async function sentToday(me) {
    const [open, l, d] = await Promise.all([openOffers(me), ended(me), store().get('sideRule')]), late = l.filter((x) => Date.now() - x.at < DAY), dir = await sides(me, late.map((x) => x.id)), have = await N.saved(late.map((x) => x.id), me), a = d.sideRule && d.sideRule.me === String(me) ? d.sideRule.a : null;
    return root.TallyPartner.today(open.map((x) => ({ at: Date.parse(x.created) || 0 })), late, (x) => { const s = dir.get(String(x.id)), t = have.get(x.id); return s !== undefined ? s : typeof a === 'boolean' && t && t.a !== undefined ? Number(t.a === a) : undefined; });
  }
  /* The same items again? give and get: resolved items. */
  function repeat(list, give, get, db) {
    if (!give.length || !get.length) return null;
    const k = `${keyOf(db, give)}|${keyOf(db, get)}`, l = list.filter((x) => `${keyOf(db, x.t.give.items)}|${keyOf(db, x.t.get.items)}` === k).sort((a, b) => b.at - a.at);
    return l.find((x) => x.open) || l.find((x) => /declined|expired/i.test(x.status || '')) || null;
  }
  const repeatText = (x, name = 'them') => (!x ? '' : x.open ? `You already have an open offer to ${name} with these same items, sent ${L.ago(x.at)}.` : /expired/i.test(x.status) ? `You sent ${name} these same items ${L.ago(x.at)} and it expired.` : `You sent ${name} these same items ${L.ago(x.at)} and it was declined.`);

  /* Everything the results page needs, from what is saved. */
  async function load(id) {
    const me = String(id), d = await store().get(['closedTrades', 'sideRule', 'offersSync', 'past']), own = (x) => (x && x.me === me ? x : null);
    const c = own(d.closedTrades), side = own(d.sideRule), ended = (c && c.list) || [];
    const ids = ended.map((x) => x.id), [dir, have] = await Promise.all([sides(me, ids), N.saved(ids, me)]), a = side ? side.a : null;
    const rows = ended.map((x) => ({ ...x, t: have.get(x.id), s: dir.get(String(x.id)) })).filter((x) => x.t && (x.s === undefined ? a !== null && x.t.a === a : x.s === 1));
    return { rows, hist: histOf(d.past), sync: own(d.offersSync), told: a !== null, from: c ? c.from : null, listed: !!c };
  }
  root.TallyOffers = { SPAN, BANDS, mark, sides, rule, run, past, histOf, worthAt, band, results, insight, flags, twins, between, openOffers, ended, sentToday, repeat, repeatText, load, sameKey };
})(globalThis);
