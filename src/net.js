/* Roblox requests. Read only: Tally never sends, accepts, declines or changes anything on an account. What you clicked goes first, what is on screen next, bulk reading last.
   Each part of Roblox's API has its own limit, so one slow part never holds up the others. */
(function (root) {
  'use strict';
  const L = root.TallyLogic;
  const T = 'https://trades.roblox.com';
  const NOW = 0, SEEN = 1, BULK = 2; // how urgent a request is
  const ROOM = [8, 5, 1]; // how many may run at once, by urgency
  const queue = [], lanes = new Map();
  let active = 0, timer = 0;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  class HttpError extends Error { constructor(status, body) { super(`HTTP ${status}`); this.status = status; this.body = body; } }

  /* trades.roblox.com/v2/trades/123 and /456 share a limit, while /v1/trades/inbound has its own. */
  const laneOf = (url) => { const u = new URL(url); return u.host + u.pathname.replace(/\d+/g, '#').replace(/\/(inbound|outbound|completed|inactive)$/i, '/list'); };
  const lane = (k) => { if (!lanes.has(k)) lanes.set(k, { until: 0, strikes: 0, gap: 350, next: 0, bulk: 0 }); return lanes.get(k); };

  /* When a job may start. A click may try once even while its lane is resting. */
  const readyAt = (j) => { const l = lane(j.lane); return j.level === NOW && !j.tries ? 0 : Math.max(l.until, j.level === BULK ? l.next : 0); };
  function pump() {
    clearTimeout(timer);
    const now = Date.now();
    queue.sort((a, b) => a.level - b.level || a.n - b.n);
    let soon = Infinity;
    for (let i = 0; i < queue.length; i++) {
      const j = queue[i], at = readyAt(j), l = lane(j.lane);
      if (active >= ROOM[j.level] || (j.level === BULK && l.bulk)) continue;
      if (at > now) { soon = Math.min(soon, at); continue; }
      queue.splice(i--, 1); active++;
      const bulk = j.level === BULK;
      if (bulk) { l.bulk = 1; l.next = now + l.gap; }
      run(j).finally(() => { active--; if (bulk) l.bulk = 0; pump(); });
    }
    if (soon < Infinity) timer = setTimeout(pump, Math.max(20, soon - Date.now()));
  }

  async function run(job) {
    const l = lane(job.lane);
    try {
      const r = await fetch(job.url, { credentials: 'include', signal: AbortSignal.timeout(15e3), ...job.opts });
      if (r.status === 429) {
        l.strikes++;
        const after = Number(r.headers.get('retry-after')) || Math.min(60, 2 * 2 ** l.strikes);
        l.until = Date.now() + after * 1000;
        l.gap = Math.min(6000, l.gap * 2); // read more slowly from now on
        if (job.tries++ < job.max) { queue.push(job); return; }
        throw new HttpError(429, null);
      }
      const text = await r.text();
      let body = null;
      try { body = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
      if (!r.ok) throw new HttpError(r.status, body);
      l.strikes = 0; l.gap = Math.max(350, l.gap * 0.97);
      job.done(body);
    } catch (e) { job.fail(e); }
  }

  let count = 0;
  function start(url, opts = {}, { level = SEEN, max = 5 } = {}) {
    const job = { url, opts, level, max, lane: laneOf(url), tries: 0, n: ++count };
    job.p = new Promise((done, fail) => { job.done = done; job.fail = fail; });
    queue.push(job); pump();
    return job;
  }
  const call = (url, opts, o) => start(url, opts, o).p;

  /* What was offered never changes, so each trade is saved once and never fetched again. */
  const known = new Map(), pending = new Map();
  let asked = null;
  const keep = (id, t) => { known.set(String(id), t); return t; };
  /* Saved copies for many trades in one read. */
  async function saved(ids, me) {
    const need = ids.map(String).filter((i) => !known.has(i));
    if (need.length) for (const [k, t] of Object.entries(await chrome.storage.local.get(need.map((i) => `t:${i}`)))) keep(k.slice(2), t);
    const out = new Map();
    for (const i of ids) { const t = known.get(String(i)); if (t && String(t.me) === String(me)) out.set(i, t); }
    return out;
  }
  /* Single lookups made together share one read. */
  function look(id, me) {
    asked ??= { ids: new Set(), job: Promise.resolve().then(() => { const l = [...asked.ids]; asked = null; return saved(l, me); }) };
    asked.ids.add(id);
    return asked.job.then((m) => m.get(id) || null);
  }
  /* whole: also read again if an older version of Tally saved it without noting which side you were on. */
  async function trade(id, me, level = SEEN, whole = false) {
    const key = String(id), have = known.get(key), full = (t) => !whole || t.a !== undefined;
    if (have && String(have.me) === String(me) && full(have)) return have;
    const p = pending.get(key);
    if (p) { if (p.job && level < p.job.level) { p.job.level = level; pump(); } p.level = Math.min(p.level, level); return p.all; }
    const mine = { job: null, level };
    mine.all = (async () => {
      const old = await look(id, me);
      if (old && full(old)) return old;
      mine.job = start(`${T}/v2/trades/${id}`, {}, { level: mine.level });
      const t = keep(key, { ...L.fromDetail(await mine.job.p, me), me });
      chrome.storage.local.set({ [`t:${key}`]: t });
      return t;
    })().finally(() => pending.delete(key));
    pending.set(key, mine);
    return mine.all;
  }

  const list = (type, cursor = '', limit = 100, level = NOW) => call(`${T}/v1/trades/${type}?sortOrder=Desc&limit=${limit}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, {}, { level });
  /* Tradable list first. If Roblox limits it or sends nothing, use the public inventory at once instead of waiting.
     A refusal (403) means the owner keeps it private, so Tally stops there.
     `part` is told about each page, so items show while the rest is still loading. */
  async function inventory(userId, { pages = 40, level = NOW, part } = {}) {
    let out = [], cursor = '', source = 'trade';
    const page = (u) => call(u + (cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''), {}, { level, max: cursor ? 3 : 0 });
    try {
      for (let i = 0; i < pages; i++) {
        const d = await page(`${T}/v2/users/${userId}/tradableItems?sortBy=CreationTime&sortOrder=Desc&limit=100`);
        for (const g of d.items || []) for (const n of g.instances || []) {
          const t = n.itemTarget || g.itemTarget || {};
          out.push({ id: String(t.targetId || ''), type: t.itemType || 'Asset', name: n.itemName || g.itemName, rap: n.recentAveragePrice || g.recentAveragePrice || 0, serial: n.serialNumber || null, hold: !!n.isOnHold, inst: n.collectibleItemInstanceId });
        }
        cursor = d.nextPageCursor;
        if (!cursor) break;
        part?.(out, source);
      }
    } catch (e) { if (e.status === 403) throw e; out = []; }
    if (!out.length) {
      source = 'inventory'; cursor = '';
      for (let i = 0; i < pages; i++) {
        const d = await call(`https://inventory.roblox.com/v1/users/${userId}/assets/collectibles?sortOrder=Desc&limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, {}, { level });
        for (const n of d.data || []) out.push({ id: String(n.assetId), type: 'Asset', name: n.name, rap: n.recentAveragePrice || 0, serial: n.serialNumber || null, hold: !!n.isOnHold, inst: n.collectibleItemInstanceId || String(n.userAssetId) });
        cursor = d.nextPageCursor;
        if (!cursor) break;
        part?.(out, source);
      }
    }
    return { items: out, source, more: !!cursor };
  }

  /* Does this player still have these exact items? An item only counts as gone when both of Roblox's lists were read to the end without it. */
  async function owns(userId, items, { level = SEEN, pages = 8 } = {}) {
    const left = new Set(items.filter((i) => i.id));
    const take = (id, inst) => { for (const i of left) if (inst && i.inst ? i.inst === inst : i.id === id) { left.delete(i); if (inst) return; } };
    const sweep = async (url, each) => {
      let cursor = '';
      for (let n = 0; n < pages; n++) { const d = await call(url + (cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''), {}, { level, max: 2 }); each(d); cursor = d.nextPageCursor; if (!left.size || !cursor) return true; }
      return false;
    };
    try {
      let whole = !left.size || await sweep(`${T}/v2/users/${userId}/tradableItems?sortBy=CreationTime&sortOrder=Desc&limit=100`, (d) => { for (const g of d.items || []) for (const n of g.instances || []) take(String((n.itemTarget || g.itemTarget || {}).targetId || ''), n.collectibleItemInstanceId); });
      if (left.size && whole) whole = await sweep(`https://inventory.roblox.com/v1/users/${userId}/assets/collectibles?sortOrder=Desc&limit=100`, (d) => { for (const n of d.data || []) take(String(n.assetId), n.collectibleItemInstanceId); });
      return !left.size ? { k: 'ok' } : whole ? { k: 'gone', missing: [...left].map((i) => ({ id: i.id, type: i.type, name: i.name })) } : { k: 'unknown' };
    } catch (e) { return { k: e.status === 403 ? 'private' : 'unknown', status: e.status }; }
  }

  /* A public lookup, sent without your sign-in. */
  async function userByName(name) {
    const d = await call('https://users.roblox.com/v1/usernames/users', { method: 'POST', credentials: 'omit', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ usernames: [name], excludeBannedUsers: true }) }, { level: NOW, max: 2 });
    return (d.data || [])[0] || null;
  }

  root.TallyNet = { NOW, SEEN, BULK, call, list, trade, saved, known, inventory, owns, userByName, wait, HttpError, waiting: (url) => lane(laneOf(url)).until > Date.now() };
})(globalThis);
