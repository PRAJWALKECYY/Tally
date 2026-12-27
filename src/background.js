/* Keeps values fresh, watches trades for alerts, and fetches what a page is not allowed to fetch itself. */
importScripts('logic.js', 'ideas.js', 'signals.js', 'watch.js', 'net.js', 'coach.js', 'offers.js', 'sync.js');
const L = TallyLogic, ID = TallyIdeas, W = TallyWatch, N = TallyNet;
const store = chrome.storage.local;
const get = async (k, d) => (await store.get(k))[k] ?? d;
const settings = async () => ({ ...L.DEFAULTS, ...(await get('settings', {})) });

// 1.2 kept every trade in one big entry, which was slow to open. Each trade now has its own.
get('details').then(async (d) => { if (d) { await store.set(Object.fromEntries(Object.entries(d).map(([k, t]) => [`t:${k}`, t]))); await store.remove('details'); } });

/* ---------- Values ---------- */
let refreshing = null;
function refreshDb(force, age = 4 * 60e3) {
  refreshing ??= (async () => {
    const old = await get('db'); age = force ? 6e4 : Math.max(age, 9 * 60e3); // never more than once a minute, however often it is asked for
    if (old && Date.now() - old.at < age) return { ok: true, at: old.at };
    try {
      const r = await TallySync.list('https://www.rolimons.com/itemapi/itemdetails'); if (!r) { if (old) return { ok: true, at: old.at }; throw new Error('Rolimons asked for a break'); }
      if (!r.ok) throw new Error(`Rolimons answered ${r.status}`);
      const raw = await r.json();
      if (!raw.success || Object.keys(raw.items || {}).length < 500) throw new Error('Rolimons sent an incomplete list');
      const cat = await catalog(raw.items, old);
      const next = { items: raw.items, extra: cat.extra, bundles: cat.bundles, meta: cat.meta };
      const now = L.parseDb(next), told = await itemAlerts(now.items).catch(() => new Set());
      if (old) await recordChanges(L.parseDb(old.raw), now, !old.raw.extra && !!cat.extra, told);
      await store.set({ db: { at: Date.now(), raw: next }, dbError: null });
      return { ok: true, at: Date.now() };
    } catch (e) {
      await store.set({ dbError: { at: Date.now(), text: String(e.message || e) } });
      return { ok: false, error: String(e.message || e), at: old && old.at };
    }
  })().finally(() => { refreshing = null; });
  return refreshing;
}

/* Limiteds the public list leaves out, such as Pinstripe Fedora. The page is large, so it is read every two hours, and a failed try waits an hour. */
/* Every item's RAP once a day, from the list Tally already has: kept daily for two weeks, then one a week for half a year. Market reads climbs and crashes from these. */
async function snap(items, cat) {
  const days = await get('snaps', []), now = Date.now(); if (days.length && now - days[days.length - 1] < 20 * 36e5) return;
  const rap = {}; for (const [id, v] of [...Object.entries(cat.extra), ...Object.entries(items)]) if (v[2] > 0) rap[id] = v[2];
  const keep = days.filter((t, i) => now - t < 14 * 864e5 || (now - t < 190 * 864e5 && (!i || Math.floor(t / 6048e5) !== Math.floor(days[i - 1] / 6048e5)))), drop = days.filter((t) => !keep.includes(t));
  await store.set({ [`snap:${now}`]: rap, snaps: [...keep, now] }); if (drop.length) await store.remove(drop.map((t) => `snap:${t}`));
}
async function catalog(items, old) {
  const had = await get('catalog');
  if (had && had.meta && had.live && Date.now() - had.at < 120 * 60e3) return had;
  if (Date.now() - (await get('catTry', 0)) < 60 * 60e3) return had || {}; await store.set({ catTry: Date.now() });
  try {
    const r = await TallySync.list('https://www.rolimons.com/catalog');
    const c = r && r.ok ? L.readCatalog(await r.text(), items) : null;
    if (c) { const v = { ...c, at: Date.now() }; await store.set({ catalog: v }); await snap(items, v).catch(() => {}); return v; }
  } catch { /* the last good copy still works */ }
  return had || {};
}

/* Alerts for items you picked. They use the values just loaded, so they ask Rolimons for nothing extra. */
async function itemAlerts(items) {
  const told = new Set(), l = await get('itemAlerts', []); if (!l.length || !(await settings()).notifyItems) return told;
  const { list, fired } = W.due(l, items); if (!fired.length) return told;
  // Saved before alerting. Anything you added or removed meanwhile is kept as you left it.
  const by = new Map(list.map((a) => [a.key, a])); await store.set({ itemAlerts: (await get('itemAlerts', [])).map((a) => by.get(a.key) || a) });
  for (const { a, e, text } of fired) { told.add(`${a.id}:${a.f}`); await notify(`value:${a.id}:${a.key}`, e.name, text); }
  return told;
}
async function recordChanges(prev, next, firstExtra, told = new Set()) {
  const fresh = L.diffDb(prev, next).filter((c) => !(firstExtra && c.f === 'new'));
  if (!fresh.length) return;
  const log = [...fresh, ...(await get('changes', []))].slice(0, 400);
  await store.set({ changes: log });
  const s = await settings();
  if (!s.notifyValues) return;
  const mine = new Set([...(await get('owned', [])), ...(await get('want', []))].map(String));
  for (const c of fresh.filter((c) => mine.has(c.id) && c.f !== 'new' && !told.has(`${c.id}:${c.f}`)).slice(0, 4)) {
    const it = next.items[c.id];
    const text = c.f === 'value' ? `Value ${c.from ? L.short(c.from) : 'unset'} to ${c.to ? L.short(c.to) : 'unset'}`
      : c.f === 'demand' ? `Demand is now ${L.DEMAND[c.to] || 'unset'}` : c.to ? 'Now marked projected' : 'No longer projected';
    notify(`value:${c.id}:${c.t}`, it.name, text);
  }
}

/* ---------- Sales ---------- */
async function ciid(id) {
  const map = await get('ciids', {});
  if (map[id]) return map[id];
  const r = await fetch(`https://catalog.roblox.com/v1/catalog/items/${id}/details?itemType=Asset`, { credentials: 'include' });
  if (!r.ok) throw new Error(`Roblox answered ${r.status}`);
  const d = await r.json();
  if (!d.collectibleItemId) throw new Error('No resale data for this item');
  const v = { c: d.collectibleItemId, low: d.lowestResalePrice || null, qty: d.totalQuantity || null, at: Date.now() };
  const now = await get('ciids', {});
  now[id] = v;
  await store.set({ ciids: now });
  return v;
}
const salesCache = new Map();
function sales(id) {
  const hit = salesCache.get(id);
  if (hit && Date.now() - hit.at < 20 * 60e3) return hit.job;
  const job = (async () => {
    const m = await ciid(id);
    const base = `https://apis.roblox.com/marketplace-sales/v1/item/${m.c}`;
    const [a, b] = await Promise.all([fetch(`${base}/resale-data`), fetch(`${base}/resellers?limit=10`, { credentials: 'include' }).catch(() => null)]);
    if (!a.ok) throw new Error(`Roblox answered ${a.status}`);
    const d = await a.json();
    const res = b && b.ok ? (await b.json()).data || [] : [];
    return { ok: true, points: d.priceDataPoints || [], volume: d.volumeDataPoints || [], low: res[0] ? res[0].price : m.low, qty: m.qty };
  })().catch((e) => { salesCache.delete(id); return { ok: false, error: String(e.message || e) }; });
  salesCache.set(id, { at: Date.now(), job });
  return job;
}

/* Sales a day over the last 30 days, straight from Roblox and kept for two days. */
let paces = null;
async function pace(id) {
  paces ??= get('pace', {}); const all = await paces, had = all[id]; if (had && Date.now() - had.at < KEEP) return had.n;
  const r = await fetch(`https://apis.roblox.com/marketplace-sales/v1/item/${(await ciid(id)).c}/resale-data`); if (!r.ok) return null; const v = (await r.json()).volumeDataPoints; if (!Array.isArray(v)) return null;
  const n = Math.round((L.sum(v.filter((p) => Date.now() - Date.parse(p.date) < 30 * 864e5), (p) => p.value || 0) / 30) * 100) / 100;
  all[id] = { at: Date.now(), n }; for (const k in all) if (Date.now() - all[k].at > KEEP) delete all[k]; await store.set({ pace: all }); return n;
}

/* ---------- Trade ideas ---------- */
/* Sales, price moves and recent owners for one item, from its Rolimons page. Used for two days: these are 30 day averages, and who owns what is checked live when you open a trade. */
const KEEP = 48 * 36e5;
const reading = new Map();
/* Where each read item looks to be heading, for the marks on cards. Saved together a moment later, and only when something changed. */
let looks = null, lookTimer = 0;
async function look4(id, f) {
  const db = await values(); if (!db || !db.items[id]) return;
  looks ??= get('outlook', {}); const all = await looks, now = ID.outlook(ID.item(db, id), f), was = all[id];
  if (now === 'mayup' || now === 'maydown') all[id] = { k: now, at: f.at, saved: was ? was.saved || was.at : 0 }; else delete all[id];
  if ((was && was.k) !== (all[id] && all[id].k) || (was && all[id] && f.at - (was.saved || was.at) > 12 * 36e5)) {
    for (const k in all) if (Date.now() - all[k].at > 2 * 864e5) delete all[k];
    for (const k in all) all[k].saved = all[k].at; clearTimeout(lookTimer); lookTimer = setTimeout(() => store.set({ outlook: all }), 1200); }
}
/* Keeps your own items read, a few at a time, so marks are there before you open anything. */
async function readOwn() {
  const own = (await get('owned', [])).map(String).filter((i) => /^b?\d+$/.test(i)); if (!own.length || Date.now() < (await get('roliUntil', 0))) return;
  const d = await store.get(own.map((i) => `f:${i}`)), age = (i) => { const f = d[`f:${i}`]; return f && f.v === 3 ? Date.now() - f.at : Infinity; };
  for (const i of own.filter((i) => age(i) > 24 * 36e5).slice(0, 2)) if ((await facts(i, { fresh: 24 * 36e5 })).busy) return;
}
/* What Market's signals need from each item's page, kept small and in one place so every limited fits. */
let sigs = null, sigTimer = 0;
async function keepSig(id, f) {
  if (!f || f.half === undefined) return; sigs ??= get('sig', {}); const all = await sigs;
  all[id] = { at: f.at, rap: f.rap, half: f.half, jump: f.jump, drop: f.drop, note: f.note };
  sigTimer ||= setTimeout(() => { sigTimer = 0; store.set({ sig: all }); }, 1500);
}
/* Looks closer at what Market can't tell from saved prices, 30 pages a day at most and only if you opened Market in the last two days. */
async function readSignals() {
  const w = await get('sigAhead'), db = await values(); if (Date.now() < (await get('roliUntil', 0))) return; if (!w || !w.ids.length || !db || Date.now() - w.at > 2 * 864e5) return;
  sigs ??= get('sig', {}); const all = await sigs;
  for (const i of w.ids.filter((i) => db.items[i] && TallySignals.stale(ID.item(db, i), all[i])).slice(0, 1)) if ((await facts(i, { jump: true, kind: 'sig' })).busy) return;
}
/* Reads ahead what Suggest will want, so opening it needs few pages or none. Only if you used it in the last three days. */
async function readAhead() {
  const w = await get('ahead'); if (!w || Date.now() - w.at > 3 * 864e5) return;
  const d = await store.get(w.ids.map((i) => `f:${i}`)), age = (i) => { const f = d[`f:${i}`]; return f && f.v === 3 ? Date.now() - f.at : Infinity; };
  for (const i of w.ids.filter((i) => age(i) > 40 * 36e5).slice(0, 2)) if ((await facts(i, { fresh: 40 * 36e5 })).busy) return;
}
/* The note and price history come first on an item's page. Signals need nothing after them, so the download stops there: about a quarter of the page. */
async function topOf(res) {
  const r = res.body.getReader(), d = new TextDecoder(); let s = '', from = 0;
  for (;;) {
    const { done, value } = await r.read(); if (done) return s + d.decode();
    s += d.decode(value, { stream: true }); from ||= Math.max(0, s.indexOf('var history_data = '));
    if (from && s.indexOf('};', from) > 0) { r.cancel().catch(() => {}); return s; }
  }
}
function facts(id, { fresh = KEEP, urgent = false, jump = false, kind = urgent ? 'you' : 'back' } = {}) {
  const job = id + (urgent ? '!' : '') + (jump ? 'j' : '');
  if (!reading.has(job)) reading.set(job, (async () => {
    const k = `f:${id}`, old = await get(k);
    if (old && old.v === 3 && Date.now() - old.at < fresh && (!jump || old.half !== undefined)) { await look4(id, old); await keepSig(id, old); return { ok: true, f: old }; }
    const r = await TallySync.page(/^b/.test(id) ? `bundle/${id.slice(1)}` : `item/${id}`, kind);
    if (!r) return { ok: false, busy: Math.max(5e3, await TallySync.wait(kind)) };
    const part = jump && !old, f = r.ok ? ID.readFacts(part ? await topOf(r) : await r.text()) : null;
    if (f) { if (!part) await store.set({ [k]: f }); await look4(id, f); await keepSig(id, f); } // a page read only for signals leaves just the small copy
    return { ok: !!f, f };
  })().catch((e) => ({ ok: false, error: String(e.message || e) })).finally(() => reading.delete(job)));
  return reading.get(job);
}

/* ---------- Thumbnails ---------- */
const thumbs = new Map(), links = new Map();
// Picture links are remembered for a day, so pages fill in at once instead of asking Roblox again.
const thumbsReady = get('thumbs', {}).then((o) => { for (const [k, [u, at]] of Object.entries(o)) if (Date.now() - at < 864e5) { thumbs.set(k, Promise.resolve(u)); links.set(k, [u, at]); } });
let linkTimer = 0;
function keepLink(k, u) {
  links.set(k, [u, Date.now()]);
  clearTimeout(linkTimer); linkTimer = setTimeout(() => store.set({ thumbs: Object.fromEntries([...links].slice(-3000)) }), 1500);
}
let thumbJobs = [], thumbTimer = 0;
async function thumb(kind, id) {
  await thumbsReady;
  const key = `${kind}:${id}`;
  if (thumbs.has(key)) return thumbs.get(key);
  const p = new Promise((done) => { thumbJobs.push({ kind, id, key, done, tries: 0 }); });
  thumbs.set(key, p);
  clearTimeout(thumbTimer); thumbTimer = setTimeout(flushThumbs, 15);
  return p;
}
async function flushThumbs() {
  const jobs = thumbJobs; thumbJobs = [];
  const url = {
    Asset: (i) => `v1/assets?assetIds=${i}&size=150x150&format=Webp`,
    Bundle: (i) => `v1/bundles/thumbnails?bundleIds=${i}&size=150x150&format=Webp`,
    Bust: (i) => `v1/users/avatar-bust?userIds=${i}&size=150x150&format=Webp&isCircular=false`,
    Full: (i) => `v1/users/avatar?userIds=${i}&size=720x720&format=Webp&isCircular=false`,
    Big: (i) => `v1/assets?assetIds=${i}&size=420x420&format=Webp`,
    User: (i) => `v1/users/avatar-headshot?userIds=${i}&size=150x150&format=Webp&isCircular=false`,
  };
  for (const kind of Object.keys(url)) {
    const all = jobs.filter((j) => j.kind === kind);
    for (let i = 0; i < all.length; i += 80) {
      const part = all.slice(i, i + 80);
      let data = [];
      try { data = (await (await fetch(`https://thumbnails.roblox.com/${url[kind](part.map((j) => j.id).join(','))}`)).json()).data || []; } catch { /* retried below */ }
      const by = new Map(data.map((d) => [String(d.targetId), d]));
      for (const j of part) {
        const d = by.get(String(j.id));
        if (d && d.state === 'Completed') { if (kind !== 'Full') keepLink(j.key, d.imageUrl); j.done(d.imageUrl); }
        else if (d && d.state === 'Blocked') j.done(null);
        else if (j.tries++ < 3) { thumbJobs.push(j); clearTimeout(thumbTimer); thumbTimer = setTimeout(flushThumbs, 1500 * j.tries); }
        else { thumbs.delete(j.key); j.done(null); }
      }
    }
  }
}
/* A picture and which part of it isn't empty, as fractions, so the display case can stand it on the ground. */
const boxes = new Map();
async function edges(url) {
  if (!/^https:\/\/[a-z0-9.-]+\.rbxcdn\.com\//.test(url || '')) return null;
  const all = [0, 0, 1, 1], n = 120, pic = await createImageBitmap(await (await fetch(url)).blob()), x = new OffscreenCanvas(n, n).getContext('2d', { willReadFrequently: true });
  x.drawImage(pic, 0, 0, n, n); pic.close();
  const a = x.getImageData(0, 0, n, n).data; let l = n, t = n, r = -1, b = -1;
  for (let i = 0; i < n * n; i++) if (a[i * 4 + 3] > 40) { const px = i % n, py = (i / n) | 0; l = Math.min(l, px); r = Math.max(r, px); t = Math.min(t, py); b = Math.max(b, py); }
  if (r < 0) return all;
  let edge = 0; for (let i = 0; i < n; i++) for (const q of [i, (n - 1) * n + i, i * n, i * n + n - 1]) if (a[q * 4 + 3] > 90) edge++;
  return [l / n, t / n, (r + 1) / n, (b + 1) / n, edge > 14 ? 1 : 0]; // 1: the picture is cut off at its border, like glowing swords
}
/* Roblox's own 3D model of an avatar or item, the one behind the 3D button on its pages. Reading it needs you to be signed in; without it the display case uses pictures. */
let no3d = 0;
const shard = (s) => { let n = 31; for (const c of s) n ^= c.charCodeAt(0); return n % 8; };
async function modelFile(name) {
  if (/^https:\/\/[a-z0-9.-]+\.rbxcdn\.com\//.test(name || '')) return fetch(name, { credentials: 'omit' });
  if (!/^[\w-]{16,120}$/.test(name || '')) throw new Error('bad file');
  for (const n of new Set([shard(name), shard(name.slice(0, 38)), 0, 1, 2, 3, 4, 5, 6, 7])) { const r = await fetch(`https://t${n}.rbxcdn.com/${name}`, { credentials: 'omit' }).catch(() => null); if (r && r.ok) return r; }
  throw new Error('no file');
}
async function b64(r) { const b = new Uint8Array(await r.arrayBuffer()); if (b.length > 8e6) throw new Error('too big'); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); }
async function model3d(kind, id) {
  if (Date.now() < no3d) return null;
  const url = kind === 'Full' ? `https://thumbnails.roblox.com/v1/users/avatar-3d?userId=${id}` : `https://thumbnails.roblox.com/v1/assets-thumbnail-3d?assetId=${id}`;
  for (let n = 0; n < 4; n++) {
    const r = await fetch(url, { credentials: 'include' }); if (r.status === 401 || r.status === 403 || r.status === 429) { no3d = Date.now() + 6e5; return null; } if (!r.ok) return null;
    const d = await r.json();
    if (d.state === 'Completed' && d.imageUrl) {
      if (!/^https:\/\/[a-z0-9.-]+\.rbxcdn\.com\//.test(d.imageUrl)) return null;
      const i = await (await fetch(d.imageUrl, { credentials: 'omit' })).json(); if (!i || !i.obj) return null;
      const [obj, mtl] = await Promise.all([modelFile(i.obj).then((q) => q.text()), i.mtl ? modelFile(i.mtl).then((q) => q.text()).catch(() => '') : '']); if (obj.length > 3e7) return null;
      const used = [...new Set([...mtl.matchAll(/^\s*map_Kd\s+(?:.*\s)?(\S+)\s*$/gm)].map((q) => q[1]))], want = (used.length ? used : (i.textures || []).slice(0, 1)).slice(0, 40);
      const pics = Object.fromEntries((await Promise.all(want.map(async (t) => [t, await modelFile(t).then(b64).catch(() => null)]))).filter((q) => q[1]));
      if (want.length && !Object.keys(pics).length) return null;
      return { obj, mtl, pics, dir: (i.camera && i.camera.direction) || null };
    }
    if (d.state !== 'Pending') return null;
    await new Promise((q) => setTimeout(q, 1200 * (n + 1)));
  }
  return null;
}
async function figure(kind, id) {
  if (kind === 'Full') thumbs.delete(`Full:${id}`); // you may have changed your avatar since last time
  const url = await thumb(kind, id); if (!url) return null;
  if (!boxes.has(url)) { if (boxes.size > 200) boxes.clear(); boxes.set(url, await edges(url).catch(() => null) || [0, 0, 1, 1]); }
  return { url, box: boxes.get(url) };
}
async function dataUrl(url) {
  if (!/^https:\/\/[a-z0-9.-]+\.rbxcdn\.com\//.test(url || '')) return null;
  const b = new Uint8Array(await (await fetch(url)).arrayBuffer());
  let s = '';
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return `data:image/webp;base64,${btoa(s)}`;
}

/* ---------- Ads ---------- */
let ads = { at: 0, list: [] };
async function recentAds() {
  if (Date.now() - ads.at < 12e4) return { ok: true, ...ads };
  try {
    const r = await TallySync.list('https://api.rolimons.com/tradeads/v1/getrecentads'); if (!r) throw new Error('Rolimons asked for a break'); const d = await r.json();
    ads = { at: Date.now(), list: d.trade_ads || [] };
    return { ok: true, ...ads };
  } catch (e) { return { ok: false, error: String(e.message || e), ...ads }; }
}

/* ---------- Alerts ---------- */
async function notify(id, title, message, more = {}) {
  const s = await settings(), own = await sound(s, id);
  return chrome.notifications.create(id, { type: 'basic', iconUrl: chrome.runtime.getURL('icons/128.png'), title, message, priority: 2, requireInteraction: !!s.notifyStay, silent: own, ...more });
}
const soundFor = (s, id) => (/^(trade|test):completed/.test(id) ? s.soundDone : /^(trade|test):/.test(id) ? s.soundTrade : s.soundOther);
let rang = 0, ringing = Promise.resolve(true);
/* True when Chrome's own sound should stay quiet. If ours can't play, Chrome makes its sound instead, so an alert is never silent by accident. */
async function sound(s, id) {
  const name = soundFor(s, id);
  if (name === 'chrome') return false;
  if (name === 'none') return true;
  if (Date.now() - rang > 1500 || /^test:/.test(id)) { rang = Date.now(); ringing = ring(name, s.soundVolume); } // several alerts at once ring once
  return ringing;
}
async function ring(name, volume) {
  let why = '';
  for (let i = 0; i < 2; i++) {
    const r = await within(playSound(name, volume, .25).catch((e) => ({ ok: false, error: String(e.message || e) })), 3000) || { ok: false, error: 'No answer from Chrome’s audio.' };
    if (r.ok) { store.set({ lastSound: { at: Date.now(), ok: true } }); return true; }
    why = r.error; await chrome.offscreen.closeDocument().catch(() => {}); // start again with a clean page
  }
  store.set({ lastSound: { at: Date.now(), ok: false, why } });
  return false;
}
let opening = null;
async function playSound(name, volume, lead) {
  let data;
  if (/^my:/.test(name)) { data = ((await get('sounds', [])).find((x) => `my:${x.id}` === name) || {}).data; if (!data) name = 'chime'; }
  if (!(await chrome.offscreen.hasDocument())) await (opening ??= chrome.offscreen.createDocument({ url: 'src/sound.html', reasons: ['AUDIO_PLAYBACK'], justification: 'Play the alert sound you picked.' }).finally(() => { opening = null; }));
  return chrome.runtime.sendMessage({ type: 'play-sound', name, volume, data, lead });
}
const within = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(() => r(null), ms))]);

/* Who is signed in. Remembered for five minutes so a quick check costs one request, not three. */
async function me(fresh) {
  const s = await get('session');
  if (!fresh && s && Date.now() - s.at < 5 * 60e3) return s;
  try {
    const u = await N.call('https://users.roblox.com/v1/users/authenticated');
    const v = { id: u.id, name: u.name, at: Date.now() };
    await store.set({ session: v });
    return v;
  } catch (e) { return e.status === 401 ? null : undefined; }
}
async function signedOut() { chrome.action.setBadgeText({ text: '' }); await store.set({ session: null }); }
async function badge() {
  try {
    const c = await N.call('https://trades.roblox.com/v1/trades/inbound/count');
    chrome.action.setBadgeBackgroundColor({ color: '#335fff' });
    chrome.action.setBadgeTextColor({ color: '#ffffff' });
    chrome.action.setBadgeText({ text: c.count ? (c.count > 99 ? '99+' : String(c.count)) : '' });
    await store.set({ inboundCount: c.count });
  } catch { /* badge only */ }
}

let dbMemo = { at: 0, db: null };
async function values() {
  const raw = await get('db');
  if (raw && raw.at !== dbMemo.at) dbMemo = { at: raw.at, db: L.parseDb(raw.raw) };
  return dbMemo.db;
}

/* One look at Roblox. Level 2 covers every list, 1 new and accepted trades, 0 only new ones with a single request. */
let watching = null, depth = 0;
function watchTrades(level = 2) {
  level = Number(level === true ? 2 : level);
  if (watching) return depth >= level ? watching : watching.catch(() => {}).then(() => watchTrades(level)); // a small look must not swallow a bigger one
  depth = level;
  return (watching = look(level).finally(() => { watching = null; }));
}
async function look(level) {
  const full = level > 1;
  const s = await settings();
  if (!level && (!s.notifyInbound || N.waiting('https://trades.roblox.com/v1/trades/inbound'))) return; // Roblox asked us to slow down
  const who = await me(full);
  if (who === undefined) return; // offline or rate limited: keep the last known state
  if (!who) return signedOut();
  const lists = [['inbound', s.notifyInbound], ...(level ? [['completed', s.notifyCompleted]] : []), ...(full ? [['inactive', s.notifyInactive]] : [])];
  const pages = await Promise.all(lists.map(([type, on]) => (on ? N.list(type, '', type === 'inbound' ? 10 : 100).then((d) => d.data || [], (e) => { if (e.status === 401) store.set({ session: null }); return null; }) : null)));
  const all = await get('seen', {}), mine = all[who.id] || {}, jobs = [];
  let news = false;
  lists.forEach(([type, on], i) => {
    if (!on) { delete mine[type]; if (type === 'inbound') delete mine.mark; return; }
    const page = pages[i];
    if (!page) return;
    const seen = mine[type], when = (t) => Date.parse(t.created) || 0;
    // First look only records what is already there, so turning alerts on never floods you.
    // An old offer accepted today can sit far down the list, so all 100 are compared. Earlier versions only remembered the top 10.
    const wide = type === 'inbound' || (mine.wide && mine.wide[type]);
    let fresh = seen ? page.filter((t, n) => (wide || n < 10) && !seen.includes(t.id)) : [];
    if (type !== 'inbound') mine.wide = { ...mine.wide, [type]: true };
    if (type === 'inbound') {
      // Declining trades pulls older ones up the list. Those are not new.
      const mark = mine.mark ?? Math.max(0, ...page.filter((t) => seen && seen.includes(t.id)).map(when));
      fresh = fresh.filter((t) => when(t) > mark);
      mine.mark = Math.max(mark, ...page.map(when));
      news = fresh.length > 0;
    }
    mine[type] = [...new Set([...page.map((t) => t.id), ...(seen || [])])].slice(0, 400);
    for (const t of fresh.slice(0, 5)) jobs.push([type, t]);
  });
  // Saved before alerting, so an alert can never be sent twice.
  all[who.id] = mine;
  await store.set({ seen: all, ...(news ? { newest: Date.now() } : {}) });
  const side = full || news ? badge() : null;
  await Promise.all(jobs.map(([type, t]) => tell(type, t, who, s)));
  const done = jobs.filter(([type]) => type === 'completed').map(([, t]) => t); if (done.length) await gotItems(done, who).catch(() => {});
  await side;
  // Read the newest offers ahead of time, so they are ready when you open the page.
  if (full && pages[0]) await Promise.all(pages[0].map((t) => N.trade(t.id, who.id, N.BULK).catch(() => null)));
}

async function tell(type, t, who, s) {
  const offer = N.trade(t.id, who.id, N.NOW).catch(() => null);
  // A slow answer from Roblox must not hold up the alert, unless a minimum win % has to be checked first.
  const d = await (type === 'inbound' && s.notifyMinPct !== null ? offer : within(offer, 2500));
  if (d && d.give.user && String(d.give.user.id) !== String(who.id)) return store.set({ session: null }); // account was switched
  const db = await values();
  let r = null, get_ = [];
  if (d && db) {
    get_ = d.get.items.map((i) => L.resolve(db, i));
    r = L.evaluate({ items: d.give.items.map((i) => L.resolve(db, i)), robux: d.give.robux }, { items: get_, robux: d.get.robux });
  }
  if (type === 'inbound' && s.notifyMinPct !== null && r && r.pct < s.notifyMinPct) return;
  const from = s.streamer ? 'a trader' : (t.user && (t.user.displayName || t.user.name)) || 'a trader';
  const head = { inbound: `New trade from ${from}`, completed: `Trade completed with ${from}`, inactive: `Trade with ${from}: ${String(t.status || 'closed').toLowerCase()}` }[type];
  const lines = r ? [`Value ${L.signed(r.diff, L.full)} (${L.pctText(r.pct)}), RAP ${L.signed(r.rapDiff, L.full)} (${L.pctText(r.rapPct)})`] : ['Open to see the offer.'];
  if (d) {
    lines.push(`You ${type === 'completed' ? 'got' : 'get'}: ${[...get_.map((e) => e.acr || e.name), ...(d.get.robux ? [`${L.full(d.get.robux)} Robux`] : [])].join(', ') || 'nothing'}`);
    const want = (await get('want', [])).map(String), hit = get_.filter((e) => want.includes(e.rid)), bad = get_.filter((e) => e.projected);
    if (type === 'inbound' && (hit.length || bad.length)) lines.push([hit.length ? `On your want list: ${hit.map((e) => e.acr || e.name).join(', ')}` : '', bad.length ? `Projected: ${bad.map((e) => e.acr || e.name).join(', ')}` : ''].filter(Boolean).join('. '));
  }
  const best = [...get_].sort((a, b) => b.worth - a.worth)[0];
  const pic = best ? await within(thumb(best.type, best.id).then((u) => u && dataUrl(u)).catch(() => null), 900) : null;
  const id = `trade:${type}:${t.id}`;
  try { await notify(id, head, lines.join('\n'), pic ? { iconUrl: pic } : {}); } catch { await notify(id, head, lines.join('\n')); }
}

chrome.notifications.onClicked.addListener(async (id) => {
  const [kind, a, b] = id.split(':');
  chrome.notifications.clear(id);
  if (kind === 'test') return;
  const url = kind === 'trade' ? `https://www.roblox.com/trades#tally=trades,${a},${b}` : kind === 'hold' ? 'https://www.roblox.com/trades#tally=inventory' : `https://www.roblox.com/${/^b/.test(a) ? `bundles/${a.slice(1)}` : `catalog/${a}/item`}`;
  // With every window closed there is nowhere to put a tab, so open a window.
  const w = await chrome.windows.getLastFocused({ windowTypes: ['normal'] }).catch(() => null);
  if (!w) return chrome.windows.create({ url, focused: true });
  await chrome.tabs.create({ url, windowId: w.id });
  chrome.windows.update(w.id, { focused: true });
});

/* ---------- Items on hold ---------- */
const holdsOf = async (id) => { const h = await get('holds'); return h && h.me === String(id) ? h.m : {}; };
/* A trade just went through, so its items start their hold now. Your inventory is read again to match. */
async function gotItems(done, who) {
  const m = { ...(await holdsOf(who.id)) }, at = Date.now();
  for (const t of done) for (const i of (await N.trade(t.id, who.id, N.SEEN)).get.items) if (i.inst) m[i.inst] = { id: i.id, type: i.type, name: i.name, at, t: true, seen: false };
  await store.set({ holds: { me: String(who.id), m } }); await readInv(who);
}
async function readInv(who) { await store.set({ holdAt: Date.now() }); const d = await N.inventory(who.id, { level: N.SEEN }); if (!d.more) await store.set({ inv: { at: Date.now(), me: String(who.id), items: d.items, source: d.source } }); }
/* Whoever saved your inventory, the holds follow it. One at a time, so two saves can't undo each other. */
let holding = Promise.resolve();
chrome.storage.onChanged.addListener((c) => { if (c.inv && c.inv.newValue) holding = holding.then(() => noteHolds(c.inv.newValue)).catch(() => {}); });
async function noteHolds(inv) {
  const old = await holdsOf(inv.me), fresh = inv.items.filter((i) => i.hold && i.inst && !old[i.inst]), traded = new Set();
  if (fresh.length) { const led = await get('ledger'), l = led && led.me === inv.me ? led.list.filter((x) => Date.now() - x.at < 9 * 864e5) : []; for (const t of (await N.saved(l.map((x) => x.id), inv.me)).values()) for (const i of t.get.items) if (i.inst) traded.add(i.inst); }
  const { next, free } = W.holds(old, inv.items, traded); if (JSON.stringify(old) !== JSON.stringify(next)) await store.set({ holds: { me: inv.me, m: next } });
  if (free.length && (await settings()).notifyHold) { const n = [...new Set(free.map((f) => f.name))]; await notify(`hold:${free[0].inst}`, n.length > 1 ? `${free.length} items can be traded again` : `${n[0]} can be traded again`, n.length > 1 ? n.slice(0, 6).join(', ') : 'Its hold on Roblox has ended.'); }
}
async function watchHolds() {
  if (!(await settings()).notifyHold) return; const who = await me(); if (!who) return;
  if (W.recheck(await holdsOf(who.id), await get('holdAt', 0))) await readInv(who).catch(() => {});
}

/* Runs without any Roblox tab. New trades are checked every 15 seconds, accepted ones every 30, everything else every minute. */
async function setup() {
  await chrome.alarms.create('values', { periodInMinutes: 5, delayInMinutes: 0.5 });
  await chrome.alarms.create('trades', { periodInMinutes: 0.5, delayInMinutes: 0.1 });
}
async function tick() {
  const last = await get('fullAt', 0), full = Date.now() - last > 55e3;
  if (full) await store.set({ fullAt: Date.now() });
  setTimeout(() => watchTrades(0).catch(() => {}), 15e3);
  await watchTrades(full ? 2 : 1);
  if (full) { await TallySync.run(await me(), 15e3); await readOwn(); await readAhead(); await readSignals(); await readOffers(); await watchHolds(); }
}
// Alarms can be lost when the browser updates, so check for them whenever this wakes up.
chrome.alarms.get('trades').then((a) => { if (!a || a.periodInMinutes !== 0.5) setup(); });
chrome.runtime.onInstalled.addListener(async (d) => {
  // Before 1.14 Tally could run into Rolimons' limit, so the first thing the new version does is leave it alone for two hours.
  const [a, b] = String((d && d.previousVersion) || '9').split('.').map(Number); if (a === 1 && b < 14) await store.set({ roliUntil: Math.max(await get('roliUntil', 0), Date.now() + 72e5) });
  looks = {}; store.set({ outlook: {} }); setup(); refreshDb(true); });
chrome.runtime.onStartup.addListener(() => { setup(); refreshDb(); });
chrome.alarms.onAlarm.addListener((a) => { if (a.name === 'values') refreshDb(); if (a.name === 'trades') tick().catch(() => {}); });

/* Notes which offers are yours every few minutes, and reads how they ended twice an hour. */
async function readOffers() {
  const who = await me(); if (!who) return;
  const s = await get('offersSync'), mine = s && s.me === String(who.id) ? s : null;
  if (!mine || !mine.done || Date.now() - mine.at > 18e5) return TallyOffers.run(who, 12e3);
  if (Date.now() - (await get('sentAt', 0)) > 24e4) { await store.set({ sentAt: Date.now() }); await N.list('outbound', '', 100, N.BULK).then((d) => TallyOffers.mark(who.id, d.data || [], true), () => {}); }
}

/* RoUtility's public API: past trades, owners, the busiest items and the latest trades. Only when asked for, reused for a while, 20 reads a minute at most (it allows about 120), and it waits when told to. */
const old = new Map(), reads = [];
async function rtu(path, shape, keep = 9e5) {
  const url = `https://routility.io/web/${path}`, now = Date.now(), had = old.get(url); if (had && now - had.at < keep) return had.d;
  const stop = await get('rtuStop', 0); if (stop > now) return { ok: false, wait: stop - now };
  while (reads.length && now - reads[0] > 6e4) reads.shift(); if (reads.length >= 20) return { ok: false, wait: 6e4 - (now - reads[0]) }; reads.push(now);
  const res = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(15e3) });
  if (res.status === 429) { const wait = Math.min(36e5, Math.max(60, Number(res.headers.get('retry-after')) || 0) * 1e3); await store.set({ rtuStop: now + wait }); return { ok: false, wait }; }
  if (!res.ok && res.status !== 404) return { ok: false };
  const d = shape(res.ok ? await res.json() : {}, res.ok); if (!d) return { ok: false };
  const out = { ok: true, at: now, ...d }; if (old.size > 80) old.clear(); old.set(url, { at: now, d: out }); return out;
}
const whole = (n, top) => Math.min(top, Math.max(0, Math.floor(Number(n)) || 0)), digits = (x) => /^\d{1,20}$/.test(x);
async function history({ kind, id, range, page }) {
  if (!(kind === 'copy' ? /^(\d{1,20}|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i : /^\d{1,20}$/).test(id) || !['player', 'item', 'copy'].includes(kind)) return { ok: false };
  const p = Math.max(1, whole(page, 1000)), r = ['7d', '30d', 'all'].includes(range) ? range : 'all';
  return rtu(`${kind}-trades/${id}?range=${r}&page=${p}&limit=20&lopsided=show`, (d, ok) => {
    if (!ok) return { trades: [], page: 1, pages: 1, total: 0 }; if (!Array.isArray(d.trades)) return null;
    const m = d.meta || d; return { trades: d.trades.slice(0, 50), page: p, pages: Number(m.pages) || 1, total: Number(m.total_range ?? m.total ?? d.trades.length) || 0 };
  });
}
async function owners({ id, sort, page }) {
  if (!digits(id)) return { ok: false }; const p = whole(page, 1000), by = { online: 'lastonline&dir=desc', new: 'since&dir=desc', serial: 'serial&dir=asc' }[sort] || 'lastonline&dir=desc';
  return rtu(`item-uaids/${id}?page=${p}&limit=50&filter=all&sort=${by}`, (d, ok) => {
    if (!ok) return { list: [], page: p, more: false, known: 0, hidden: 0 }; if (!Array.isArray(d.uaids)) return null;
    return { list: d.uaids.filter((x) => digits(String(x.owner_id || '')) && x.owner_name).slice(0, 100).map((x) => ({ id: String(x.owner_id), name: String(x.owner_name), since: Number(x.ts) || 0, seen: Number(x.last_online) || 0, now: /^(online|in )/i.test(x.presence || ''), serial: Number(x.serial) || null, copy: x.ciid ? String(x.ciid) : null, hold: !!x.on_hold })), page: p, more: !!d.hasMore, known: Number(d.known) || 0, hidden: Number(d.unknown) || 0 };
  });
}
const busiest = ({ span }) => rtu(`most-traded?window=${span === '7d' ? '7d' : '24h'}`, (d) => (Array.isArray(d.items) ? { items: d.items.slice(0, 25).map((x) => ({ id: String(x.asset_id), n: Number(x.trades) || 0, was: Number(x.prev) || 0 })).filter((x) => digits(x.id) && x.n), total: Number(d.total) || 0, was: Number(d.prev_total) || 0 } : null));
const latest = ({ tier, older }) => rtu(`trades/recent?kind=trade&range=7d&limit=30&tier=${['big', 'mid', 'small'].includes(tier) ? tier : 'all'}${/^[\w:.-]{1,90}$/.test(older || '') ? `&older=${encodeURIComponent(older)}` : ''}`, (d) => (Array.isArray(d.trades) ? { trades: d.trades.slice(0, 60), next: d.next_older ? String(d.next_older) : null } : null), 45e3);

const handlers = {
  history: (m) => history({ kind: String(m.kind), id: String(m.id), range: m.range, page: m.page }),
  owners: (m) => owners({ id: String(m.id), sort: m.sort, page: m.page }),
  busiest: (m) => busiest(m),
  latest: (m) => latest(m),
  offers: async () => { const who = await me(); return who ? TallyOffers.run(who, 24e3) : { ok: false }; },
  refresh: (m) => refreshDb(!!m.force, m.age),
  facts: async (m) => (/^b?\d+$/.test(m.id) ? facts(String(m.id), { urgent: true, jump: !!m.jump }) : { ok: false }),
  factsSaved: async (m) => { if (m.ahead && m.ahead.length) store.set({ ahead: { at: Date.now(), ids: m.ahead } }); const out = await (async () => { const l = (m.ids || []).slice(0, 3000).map((i) => `f:${i}`), d = await store.get(l); return Object.fromEntries(Object.entries(d).filter(([, f]) => f.v === 3 && Date.now() - f.at < KEEP).map(([k, f]) => [k.slice(2), f])); })(); (async () => { for (const id in out) await look4(id, out[id]); })(); return out; },
sigs: async () => { sigs ??= get('sig', {}); return sigs; },
  sales: (m) => sales(String(m.id)),
  pace: async (m) => Object.fromEntries((await Promise.all((m.ids || []).filter((i) => /^\d+$/.test(i)).slice(0, 4).map(async (i) => [i, await pace(i).catch(() => null)]))).filter((x) => x[1] !== null)),
  thumbs: async (m) => Object.fromEntries(await Promise.all((m.list || []).slice(0, 300).map(async ([k, i]) => [`${k}:${i}`, await thumb(k, i)]))),
  figures: async (m) => Object.fromEntries(await Promise.all((m.list || []).filter(([k, i]) => ['Full', 'Big', 'Bundle'].includes(k) && /^\d+$/.test(i)).slice(0, 5).map(async ([k, i]) => [`${k}:${i}`, await figure(k, i).catch(() => null)]))),
  model: async (m) => (['Full', 'Big'].includes(m.kind) && /^\d+$/.test(m.id) ? model3d(m.kind, m.id).catch(() => null) : null),
  dataUrls: (m) => Promise.all((m.urls || []).slice(0, 12).map((u) => dataUrl(u).catch(() => null))),
  ads: () => recentAds(),
  testAlert: async (m = {}) => {
    const level = await chrome.notifications.getPermissionLevel();
    if (level !== 'granted') return { ok: false };
    const done = m.kind === 'completed', s = await settings(), name = done ? s.soundDone : s.soundTrade;
    await notify(`test:${done ? 'completed' : 'new'}:${Date.now()}`, done ? 'Test: trade completed' : 'Test: new trade', done ? 'Accepted trades show up like this, even with no Roblox tab open.' : 'New trades show up like this, even with no Roblox tab open.');
    return { ok: true, sound: /^(none|chrome)$/.test(name) ? name : (await get('lastSound', {})).ok ? 'played' : 'failed', why: (await get('lastSound', {})).why };
  },
  sync: async () => { const who = await me(); return who ? TallySync.run(who, 24e3, true) : { ok: false }; },
  sound: async (m) => (await playSound(String(m.name), Number(m.volume))) || { ok: false },
  poll: async () => { await watchTrades(); return { ok: true }; },
};
chrome.runtime.onMessage.addListener((m, from, reply) => {
  if (from.id !== chrome.runtime.id || !Object.hasOwn(handlers, m && m.type)) return;
  handlers[m.type](m).then(reply, (e) => reply({ ok: false, error: String(e.message || e) }));
  return true;
});
