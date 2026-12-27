/* Keeps the Profit tab ready: your completed trades, then what each item was worth on the day.
   Runs in the background, one request at a time, and everything stays in this browser. */
(function (root) {
  'use strict';
  const L = root.TallyLogic, N = root.TallyNet, store = chrome.storage.local;
  const get = async (k, d) => (await store.get(k))[k] ?? d;
  let job = null, hurry = false; // hurry: the Profit tab is open and waiting

  /* Every request to Rolimons goes through here. People who built on it report about 10 requests a minute, and bans for those who keep pushing, so Tally stays below that and leaves room for your own browsing:
     what you are waiting for may read 6 pages a minute and 250 in 24 hours. Background reading gets 3 a minute and 100 of those 250, Market's signals 30 of those 100.
     When it says stop, everything stops: 30 minutes, then 2 hours, 8 hours and a day if it happens again within a day. */
  const MINUTE = 6e4, DAY = 864e5, BREAKS = [30, 120, 480, 1440], MOST = { all: 250, back: 100, sig: 30 };
  let day = null, ahead = 0, saving = Promise.resolve();
  const today = async () => { day ??= (await get('roliDay', [])); const now = Date.now(); day = day.filter(([t]) => now - t < DAY); return day; };
  /* When the day's share is used up, how long until there is room again. */
  function full(l, kind) {
    const over = (n, most) => (n.length >= most ? n[n.length - most][0] + DAY - Date.now() : 0);
    return Math.max(over(l, MOST.all), kind === 'you' ? 0 : over(l.filter((x) => x[1] !== 'you'), MOST.back), kind === 'sig' ? over(l.filter((x) => x[1] === 'sig'), MOST.sig) : 0);
  }
  /* How long until a page may be read, in ms. 0 when it is only a matter of taking turns. */
  const wait = async (kind = 'you') => Math.max(0, (await get('roliUntil', 0)) - Date.now(), full(await today(), kind));
  async function turn(kind) {
    const urgent = kind === 'you', patience = Date.now() + 12e3; if (urgent) ahead++;
    try {
      for (;;) {
        if (await wait(kind)) return false;
        const now = Date.now(), log = day.filter(([t]) => now - t < MINUTE).map((x) => x[0]), n = log.length, cap = urgent ? 6 : 3, quick = urgent ? 3 : 1;
        const due = n >= cap ? log[n - cap] + MINUTE : (log[n - 1] || 0) + (n < quick ? 1200 : Math.max(1200, (log[0] + MINUTE - now) / (cap + 1 - n)));
        if (now >= due && (urgent || !ahead)) { day.push([now, kind]); const l = day; await (saving = saving.then(() => store.set({ roliDay: l }))); return true; }
        if (!urgent && now > patience) return false;
        await new Promise((r) => setTimeout(r, Math.min(1000, Math.max(60, due - now))));
      }
    } finally { if (urgent) ahead--; }
  }
  /* True when the answer means stop. The break grows each time, and is never shorter than what Rolimons asked for. */
  async function refused(res) {
    if (res.status !== 429 && res.status !== 403 && res.status < 500) return false;
    const now = Date.now(), until = await get('roliUntil', 0); if (now < until && res.status >= 500) return true;
    const asked = (Number(res.headers.get('retry-after')) || 0) * 1000, b = await get('roliBreaks', { n: 0, at: 0 });
    if (res.status >= 500) { await store.set({ roliUntil: now + Math.max(asked, 10 * MINUTE) }); return true; }
    const again = now < b.at + MINUTE, n = again ? b.n : now - b.at < 2 * DAY ? Math.min(b.n + 1, BREAKS.length) : 1; // two refusals at the same moment are one
    await store.set({ roliBreaks: { n, at: again ? b.at : now }, roliUntil: Math.max(until, now + Math.max(asked, BREAKS[n - 1] * MINUTE)) }); return true;
  }
  const ask = (url) => fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(20e3) });
  /* One Rolimons page, without cookies. Null when it has asked for a break, the day's share is used, or background reading should try later. */
  async function rolimons(path, kind = 'back') {
    if (kind === true) kind = 'you'; else if (!kind) kind = 'back';
    if (!(await turn(kind))) return null;
    const res = await ask(`https://www.rolimons.com/${path}`);
    return (await refused(res)) ? null : res;
  }
  /* The lists that cover every item at once. Null during a break. */
  async function list(url) {
    if (Date.now() < (await get('roliUntil', 0))) return null;
    const res = await ask(url); return (await refused(res)) ? null : res;
  }
  /* What you own now, read again after each trade so the totals line up. */
  async function holdings(b, have, me) {
    const inv = await get('inv'), last = b.list.length ? b.list[0].at : 0;
    if (inv && inv.me === me && inv.at > last && Date.now() - inv.at < 6 * 36e5) return;
    try { const d = await N.inventory(me, { level: N.SEEN }); if (!d.more) await store.set({ inv: { at: Date.now(), me, items: d.items, source: d.source } }); } catch (e) { if (e.status === 401) throw e; }
  }

  async function work(who, budget) {
    const me = String(who.id), stop = Date.now() + budget, left = () => Date.now() < stop;
    let b = await get('ledger');
    if (!b || b.me !== me) b = { me, list: [], cursor: '', done: false };
    const state = { me, at: Date.now(), trades: b.list.length, read: 0, items: 0, got: 0, listed: b.done, busy: true, error: null };
    const tell = (o) => { Object.assign(state, o, { at: Date.now() }); return store.set({ sync: { ...state } }); };
    const add = (rows) => { const has = new Set(b.list.map((x) => x.id)), fresh = rows.filter((x) => !has.has(x.id)).map((x) => ({ id: x.id, at: Date.parse(x.created) || 0, user: x.user && { id: x.user.id, name: x.user.name, displayName: x.user.displayName } })); b.list = [...b.list, ...fresh].sort((p, q) => q.at - p.at); return fresh.length; };
    const save = () => { state.trades = b.list.length; state.listed = b.done; return store.set({ ledger: b }); };
    try {
      // New trades first, then further back.
      let cur = '';
      if (b.list.length) do { const d = await N.list('completed', cur, 100, N.BULK); const n = add(d.data || []); cur = n === (d.data || []).length ? d.nextPageCursor || '' : ''; } while (cur && left());
      while (!b.done && left()) { const d = await N.list('completed', b.cursor, 100, N.BULK); add(d.data || []); b.cursor = d.nextPageCursor || ''; b.done = !b.cursor; await save(); await tell(); }
      await save();
      const have = await N.saved(b.list.map((x) => x.id), me);
      await tell({ read: have.size });
      for (const x of b.list) {
        if (!left()) break;
        if (have.has(x.id)) continue;
        try { have.set(x.id, await N.trade(x.id, me, N.BULK)); } catch (e) { if (e.status === 401 || e.status === 429) throw e; continue; }
        await tell({ read: have.size });
      }
      await holdings(b, have, me);
      const raw = await get('db');
      if (!raw) return { ok: false };
      const db = L.parseDb(raw.raw), need = new Map(), now = Date.now(); // item: [first time it matters, last time]
      for (const x of b.list) { const t = have.get(x.id); if (t) for (const i of [...t.give.items, ...t.get.items]) { const e = L.lookup(db, i), n = e && need.get(e.id); if (n) n[0] = x.at; else if (e) need.set(e.id, [x.at, x.at]); } }
      const inv = await get('inv'), held = new Set(((inv && inv.me === me && inv.items) || []).map((i) => (L.lookup(db, i) || {}).id));
      const rec = Object.fromEntries(Object.entries(await store.get([...need.keys()].map((r) => `h:${r}`))).map(([k, v]) => [k.slice(2), v]));
      const put = async (l) => { if (l.length) await store.set(Object.fromEntries(l.map((r) => [`h:${r}`, rec[r]]))); };

      // Values: one page has every change, so one request covers every item. Once a day, or when you trade something new.
      if ((!(await get('seeded')) || [...need].some(([r, n]) => !rec[r] || rec[r].at <= n[1] || now - rec[r].at > 864e5) || !(await get('market')) || !(await get('past'))) && now - (await get('changesAt', 0)) > 3e5) {
        const res = await rolimons('valuechanges');
        const all = res && L.readChanges(await res.text(), ((await get('catalog')) || {}).bundles, now);
        if (all) {
          const log = (await get('changes')) || [], same = (c) => log.some((x) => x.id === c.id && x.f === c.f && x.to === c.to && Math.abs(x.t - c.t) < 2 * 864e5);
          if (root.TallyOffers) await store.set({ past: root.TallyOffers.past(all, now) });
          if (root.TallyCoach) await store.set({ market: { at: now, m: root.TallyCoach.market(all, db, now) } });
          await store.set({ seeded: 1, changes: [...log, ...L.recentChanges(all, db).filter((c) => !same(c))].sort((x, y) => y.t - x.t).slice(0, 400) });
          for (const r of need.keys()) {
            const o = rec[r] && !rec[r].none ? rec[r] : null, n = all[r] || (o && o.v.length ? { v0: o.v0, v: o.v, d: o.d, p: o.p } : { v0: 0, v: [], d: [], p: [] });
            // Listed as changed nowhere but valued today: only its own page can say since when.
            if (!all[r] && !o && db.items[r] && db.items[r].value) continue;
            rec[r] = { ...n, at: now, r: o ? o.r : [], rat: o ? o.rat ?? o.at : 0 };
          }
          await put([...need.keys()].filter((r) => rec[r])); await store.set({ changesAt: now });
        }
      }

      // RAP: today's is noted daily for free. Older RAP has to come from each item's page, so those are read slowly, newest trades first.
      const daily = [];
      for (const [r, n] of need) {
        const k = rec[r], e = db.items[r]; if (!k || k.none || !e || !e.rap || now - raw.at > 36e5) continue;
        const seen = k.rat ?? k.at, last = k.r.length ? k.r[k.r.length - 1][0] * 1000 : 0;
        if (k.r.length ? now - Math.max(seen, last) < 3 * 864e5 && (now - last > 72e6 || n[1] > seen) : now - n[0] < 864e5) { k.r.push([Math.round((k.r.length ? now : n[0]) / 1000), e.rap]); k.rat = now; daily.push(r); }
      }
      await put(daily);
      const fine = (r) => { const k = rec[r]; if (!k) return false; if (k.none) return now - k.at < 7 * 864e5; const seen = k.rat ?? k.at; return seen > need.get(r)[1] && !(held.has(r) && now - seen > 4 * 864e5); };
      const plain = (r) => !(rec[r] && rec[r].v.length && rec[r].v0); // no value of its own, so its worth is its RAP
      // What the 30 day total needs comes first: things you own, however long ago you got them, and things you traded lately.
      const soon = (r) => held.has(r) || now - need.get(r)[1] < 31 * 864e5, rank = (r) => plain(r) * 2 + soon(r);
      const todo = [...need.keys()].filter((r) => !fine(r)).sort((p, q) => rank(q) - rank(p));
      let got = need.size - todo.length, busy = false;
      await tell({ items: need.size, got });
      while (todo.length && left()) {
        const r = todo.shift(), res = await rolimons(/^b/.test(r) ? `bundle/${r.slice(1)}` : `item/${r}`, hurry);
        if (!res) { busy = true; break; }
        const h = res.ok ? L.readHistory(await res.text()) : null;
        rec[r] = h ? { ...h, rat: h.at } : rec[r] && !rec[r].none ? { ...rec[r], rat: rec[r].rat || Date.now() } : { none: true, at: Date.now() };
        await put([r]); await tell({ got: ++got });
      }
      const complete = b.done && got === need.size && b.list.every((x) => have.has(x.id));
      return { ok: true, complete, busy };
    } catch (e) { state.error = e.status === 429 ? 'Roblox asked for a break' : e.status === 401 ? 'Signed out' : String(e.message || e); return { ok: false, error: state.error };
    } finally { await tell({ busy: false }); }
  }
  root.TallySync = { page: rolimons, list, wait, MOST, run: (who, budget, now = false) => ((hurry = hurry || now), who ? (job ??= work(who, budget).finally(() => { job = null; hurry = false; })) : Promise.resolve({ ok: false })) };
})(globalThis);
