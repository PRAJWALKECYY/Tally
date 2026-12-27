/* Adds values to Roblox's own pages, using Roblox's own lines and rows as the template so they match its look.
   It only adds to the page, and reads only what the page shows. It never hides, replaces or restyles anything of Roblox's,
   except serial numbers, and only while you have Blur serials on.
   If Roblox changes its layout this file goes quiet, and the trade panel (which uses the API) keeps working. */
(function (root) {
  'use strict';
  const U = root.TallyUI, N = root.TallyNet, H = root.TallyHover, { h, S, L } = U;
  const $ = (s, n = document) => n.querySelector(s), $$ = (s, n = document) => [...n.querySelectorAll(s)];
  const PRICE = '.item-card-price:not(.tly-line), .item-value:not(.tly-line)';
  const path = () => location.pathname.replace(/^\/[a-z]{2}(-[a-z]{2})?(?=\/)/i, '');
  const meId = () => ($('meta[name="user-data"]') || { dataset: {} }).dataset.userid || null;
  const route = () => {
    const p = path();
    let m;
    if (/^\/trades?\/?$/i.test(p)) return { page: 'trades' };
    if ((m = p.match(/^\/users\/(\d+)\/trade/i))) return { page: 'window', user: m[1] };
    if (/^\/trades?\//i.test(p)) return { page: 'window' };
    if ((m = p.match(/^\/users\/(\d+)\/profile/i))) return { page: 'profile', user: m[1] };
    if ((m = p.match(/^\/(catalog|bundles)\/(\d+)/i))) return { page: 'item', id: m[2], type: m[1].toLowerCase() === 'bundles' ? 'Bundle' : 'Asset' };
    return { page: 'other' };
  };
  const num = (v) => h('span.tly-num', {}, v);
  const say = (el) => { for (const t of ['click', 'mousedown', 'pointerdown']) el.addEventListener(t, (e) => { e.stopPropagation(); if (t !== 'click') return; e.preventDefault(); el.tlyGo(); }); return el; };
  function roliLink(e) {
    if (!e.rid) return null;
    const a = say(h('span.tly-link', { role: 'link', tabindex: 0, title: 'Open on Rolimons', 'aria-label': `${e.name} on Rolimons` }, U.icon('out', 17)));
    a.tlyGo = () => window.open(U.roli(e), '_blank', 'noopener');
    a.addEventListener('keydown', (x) => { if (x.key === 'Enter') { x.preventDefault(); x.stopPropagation(); a.tlyGo(); } });
    return a;
  }

  /* Copies one of Roblox's own number lines, then swaps in our icon, label and number. */
  function twin(line, { label, value, cls, icon = true }) {
    const c = line.cloneNode(true), from = $('.robux-line-value, [class*="text-robux"]:not(.valueSpan)', line);
    c.classList.add(...cls.split(' '));
    $$('.valueSpan', c).forEach((n) => { const p = n.previousElementSibling; if (p && /^(img|svg)$/i.test(p.tagName)) p.remove(); n.remove(); }); // another extension's number
    c.removeAttribute('id');
    $$('.tly-line, .tly-link, .tly-total', c).forEach((n) => n.remove());
    const old = $('[class*="icon-robux"]', c);
    const spot = $('.robux-line-value, [class*="text-robux"]', c) || [...c.querySelectorAll('*')].filter((n) => !n.children.length && /\d/.test(n.textContent)).pop();
    if (!spot) return null;
    spot.textContent = value;
    spot.classList.add('tly-num');
    // Other extensions add up everything with Roblox's price classes, so our copies must not carry them.
    if (from) { const f = getComputedStyle(from); spot.style.fontSize = f.fontSize; spot.style.fontWeight = f.fontWeight; }
    spot.classList.remove(...[...spot.classList].filter((x) => /^text-robux/.test(x)));
    if (old) { if (icon) old.replaceWith(U.mark()); else old.remove(); } else if (icon) spot.before(U.mark());
    if (label) {
      const w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
      let t, done = false;
      while ((t = w.nextNode())) if (t.data.trim() && !spot.contains(t)) { t.data = done ? '' : label; done = true; }
      if (!done) c.prepend(h('span', {}, label));
    }
    return c;
  }

  /* Opens the list of past owners of this exact copy. */
  function pastLink(e) {
    const url = U.owners(e); if (!url) return null;
    const a = say(h('span.tly-link.tly-past', { role: 'link', tabindex: 0, title: 'Past owners of this copy', 'aria-label': `Past owners of this ${e.name}` }, U.icon('past', 17)));
    a.tlyGo = () => window.open(url, '_blank', 'noopener');
    a.addEventListener('keydown', (x) => { if (x.key === 'Enter') { x.preventDefault(); x.stopPropagation(); a.tlyGo(); } });
    return a;
  }
  /* Which copy each card shows, from Roblox's own trade data. Cards get reused for other trades, so a copy only counts for the trade and item it was found for. */
  const copies = new WeakMap();
  const withCopy = (card, it) => { const c = it && copies.get(card); return c && c.id === it.id && c.trade === $('.trade-row.selected')?.dataset.tlyTrade ? { ...it, inst: c.inst } : it; };
  function tagCopies(cards, items, offer, trade) {
    const shape = (l) => l.map((i) => L.norm(i.name)).join('|'), inOrder = shape(items) === shape(offer);
    cards.forEach((c, k) => {
      const it = items[k], same = offer.filter((o) => L.norm(o.name) === L.norm(it.name)), no = Number(($('.limited-number', c)?.textContent || '').replace(/\D/g, '')) || 0;
      const byNo = no ? same.filter((o) => o.serial === no) : [], hit = byNo.length === 1 ? byNo[0] : same.length === 1 ? same[0] : inOrder && !no ? offer[k] : null; // unsure means no link
      if (hit && hit.inst) copies.set(c, { id: it.id, trade, inst: hit.inst }); else copies.delete(c);
    });
  }

  function itemOf(card) {
    let id = '', type = 'Asset';
    for (const a of $$('a[href]', card).concat(card.matches('a[href]') ? card : [])) {
      const m = (a.getAttribute('href') || '').match(/\/(catalog|bundles)\/(\d+)/);
      if (m) { id = m[2]; type = m[1] === 'bundles' ? 'Bundle' : 'Asset'; break; }
    }
    const name = ($('.item-card-name, .item-name', card)?.textContent || '').trim();
    const price = $(PRICE, card);
    const rap = price ? Number((price.textContent.match(/[\d,]+/) || ['0'])[0].replace(/,/g, '')) : 0;
    return id || name ? { id, type, name, rap } : null;
  }

  function dress(card, it, key) {
    it = withCopy(card, it);
    const s = S.settings, e = U.resolve(it);
    const sig = [key, U.owners(e), e.name, e.worth, e.demand, e.projected, e.rare, S.want.includes(e.rid), U.way(e), s.yield && !!$('.valueSpan', card), s.demandBadge, s.itemFlags].join('|');
    if (card.dataset.tlyKey === sig && (!key || $('.tly-line, .valueSpan', card))) return;
    card.dataset.tlyKey = sig;
    $$('.tly-line, .tly-corner, .tly-badge', card).forEach((n) => n.remove());
    if (!key || !e.worth) return;
    const price = $(PRICE, card), theirs = s.yield && price && $('.valueSpan', price);
    const line = theirs ? null : (price && twin(price, { value: L.full(e.worth), cls: 'tly-line' })) || h('div.tly-line', {}, U.mark(), num(L.full(e.worth)));
    if (line) {
    line.title = e.value ? 'Value' : 'No set value, so this is RAP';
    const link = roliLink(e);
    if (link) line.append(link);
    const past = pastLink(e); if (past) line.append(past);
    if (price) price.after(line); else card.append(line);
    }
    const thumb = $('.item-card-thumb-container', card);
    if (thumb) {
      const f = s.itemFlags ? U.flags(e) : [];
      if (f.length) thumb.append(h('span.tly-corner', {}, f));
      if (s.demandBadge && e.demand !== null) thumb.append(U.badge(e.demand));
    }
    H.attach(card, () => withCopy(card, itemOf(card)) || it);
  }

  /* ---------- Trade list ---------- */
  const rowSeen = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { rowSeen.unobserve(e.target); boxFor(e.target); } }), { rootMargin: '200px' });
  async function boxFor(row) {
    const id = row.dataset.tlyTrade, me = meId();
    if (!id || !me || !S.db) return;
    if (document.documentElement.classList.contains('tly-lock')) { delete row.dataset.tlyDone; return; } // covered by the panel: read it once that closes
    try {
      const t = await N.trade(id, me);
      if (row.dataset.tlyTrade !== id) return;
      $$('.tly-box', row).forEach((n) => n.remove());
      if (S.settings.rowBoxes && !(S.settings.yield && $('.tradeListValuesBox', row))) row.append(U.rowBox(U.evalTrade(t)));
    } catch { delete row.dataset.tlyDone; }
  }
  /* Works out which trade each row is, from the names on screen and Roblox's own list in the same order.
     A row gets an ID only when the whole list lines up. */
  const WORDS = { received: 'inbound', inbound: 'inbound', sent: 'outbound', outbound: 'outbound', completed: 'completed', closed: 'inactive', inactive: 'inactive' };
  const ALL = ['inbound', 'outbound', 'completed', 'inactive'];
  let feeds = {}, tagged = { sig: '', at: 0, job: null };
  const names = (row) => [...row.querySelectorAll('*')].filter((n) => !n.children.length && !n.closest('[class^="tly-"]:not(html), .tradeListValuesBox')).map((n) => n.textContent.trim().replace(/^@/, '').toLowerCase()).filter(Boolean);
  function tabName() {
    const on = $$('.trades-container [aria-selected="true"], .trades-container .active, .trades-header [aria-selected="true"], .trades-container [role="combobox"], .trades-container .input-dropdown-btn, .trades-container select').map((n) => WORDS[((n.selectedOptions ? n.selectedOptions[0]?.textContent : n.textContent) || '').trim().toLowerCase()]);
    return on.find(Boolean) || null;
  }
  const whenOf = (id) => { for (const f of Object.values(feeds)) { const x = f.rows.find((r) => String(r.id) === String(id)); if (x) return Date.parse(x.created) || 0; } return 0; };
  async function feed(type, need) {
    let f = feeds[type];
    if (!f || Date.now() - f.at > 15e3) { const d = await N.list(type, '', 100, N.SEEN); f = feeds[type] = { at: Date.now(), rows: d.data || [], next: d.nextPageCursor }; }
    while (f.rows.length < need && f.next) { const d = await N.list(type, f.next, 100, N.SEEN); f.rows.push(...(d.data || [])); f.next = d.nextPageCursor; }
    return f.rows;
  }
  async function tagRows(all) {
    const seen = all.map(names), hint = tabName(), sig = `${hint}|${JSON.stringify(seen.map((l) => l.slice(0, 2)))}`;
    if (!all.length || (tagged.sig === sig && (Date.now() - tagged.at < 20e3 || all.every((r) => r.dataset.tlyTrade)))) return;
    tagged = { sig, at: Date.now() };
    let fits = [];
    for (const type of hint ? [hint] : ALL) {
      let ids = L.lineUp(seen, await feed(type, all.length).catch(() => []));
      if (!ids && feeds[type] && Date.now() - feeds[type].at > 1500) { delete feeds[type]; ids = L.lineUp(seen, await feed(type, all.length).catch(() => [])); } // the list may just have changed
      if (ids) fits.push([type, ids]);
    }
    if (tagged.sig !== sig) return;
    const hit = fits.length === 1 ? fits[0][1] : null; // two lists that both fit prove nothing
    all.forEach((r, i) => { if (hit) r.dataset.tlyTrade = hit[i]; else delete r.dataset.tlyTrade; });
    if (hit) scan();
  }
  function rows() {
    const all = $$('.trade-row');
    tagRows(all).catch(() => {});
    for (const r of all) {
      const id = r.dataset.tlyTrade || '', theirs = S.settings.yield && !!$('.tradeListValuesBox', r);
      const sig = `${id}|${S.dbAt}|${S.settings.rowBoxes}|${theirs}`;
      if (r.dataset.tlyDone === sig) continue;
      r.dataset.tlyDone = sig;
      $$('.tly-box', r).forEach((n) => n.remove());
      if (id && !theirs) rowSeen.observe(r);
    }
    const goal = sessionStorage.getItem('tallyOpen');
    const hit = goal && all.find((r) => r.dataset.tlyTrade === goal);
    if (hit) { sessionStorage.removeItem('tallyOpen'); hit.click(); hit.scrollIntoView({ block: 'center' }); }
    return all;
  }

  /* ---------- Both sides of an open trade ---------- */
  const numIn = (n) => Number(((n && (n.value ?? n.textContent)) || '').replace(/[^\d]/g, '')) || 0;
  const lines = (s) => $$('.robux-line:not(.tly-total)', s).filter((n) => $('.robux-line-value', n));
  let extra = null, turn = 0;
  function dropTrade() { $$('.tly-total, .tly-between').forEach((n) => n.remove()); extra = null; }
  function totals(side, t, items) {
    const at = lines(side).pop(), s = S.settings;
    const sig = [t.value, t.demand, s.tradeLines, items].join('|');
    const have = $$('.tly-total', side);
    if (side.dataset.tlyTot === sig && (have.length || !s.tradeLines || !items)) return;
    side.dataset.tlyTot = sig;
    have.forEach((n) => n.remove());
    if (!s.tradeLines || !items) return;
    const make = (label, value, icon) => (at && twin(at, { label, value, cls: 'tly-total', icon })) || h('div.tly-total.tly-plain', {}, h('span', {}, label), h('span.robux-line-amount', {}, icon ? U.mark() : null, num(value)));
    const add = [make('Value:', L.full(t.value), true)];
    if (t.demand !== null) add.push(make('Demand:', `${(t.demand + 1).toFixed(1)}/5.0`, false));
    if (at) at.after(...add); else side.append(...add);
  }
  async function offers(kind) {
    const mine = ++turn;
    const sides = $$(kind === 'trades' ? '.trade-list-detail-offer' : '.trade-request-window-offer');
    if (sides.length !== 2) { dropTrade(); return false; }
    const cards = sides.map((s) => $$(kind === 'trades' ? '.trade-item-card' : '.trade-request-item', s).filter((c) => itemOf(c)));
    const items = cards.map((l) => l.map(itemOf));
    cards.flat().forEach((c) => dress(c, itemOf(c), S.settings.pageValues));
    let robux = [0, 0], shown = null;
    if (kind === 'trades') {
      const id = $('.trade-row.selected')?.dataset.tlyTrade;
      robux = sides.map((s) => { const l = lines(s); return l.length > 1 ? numIn($('.robux-line-value', l[0])) : 0; });
      if (id && meId()) {
        const t = await N.trade(id, meId(), N.NOW).catch(() => null);
        const same = (a, b) => a.map((i) => L.norm(i.name)).sort().join() === b.map((i) => L.norm(i.name)).sort().join();
        // Only trust the API copy if it matches what is on screen.
        if (t && same(t.give.items, items[0]) && same(t.get.items, items[1])) { robux = [t.give.robux, t.get.robux]; shown = t; if (mine === turn) { trader = { trade: id, user: t.get.user && t.get.user.id }; [t.give, t.get].forEach((o, i) => { tagCopies(cards[i], items[i], o.items, id); cards[i].forEach((c, k) => dress(c, items[i][k], S.settings.pageValues)); }); } }
      }
    } else robux = sides.map((s, i) => numIn($('.robux-input-group input', s) || $$('.trade-request-window .robux-input-group input')[i]));
    if (mine !== turn || !sides[0].isConnected) return true; // a newer look has taken over
    const r = U.evalSides({ items: items[0].map(U.resolve), robux: robux[0] }, { items: items[1].map(U.resolve), robux: robux[1] });
    totals(sides[0], r.give, items[0].length + robux[0]); totals(sides[1], r.get, items[1].length + robux[1]);
    const theirs = S.settings.yield && !!$('#winLossStatsContainer')?.children.length; // RoValk already shows the same two boxes
    const again = kind !== 'trades' && partner.past ? root.TallyOffers.repeatText(root.TallyOffers.repeat(partner.past, items[0].map(U.resolve), items[1].map(U.resolve), S.db)) : '';
    const u = shown && ((shown.get && shown.get.user) || shown.user), them = u && u.id ? { id: String(u.id), name: u.name } : partner.id ? { id: String(partner.id) } : null, doors = [them && S.settings.pastBtn ? h('button.tly-btn', { type: 'button', title: 'Trades they’ve completed with anyone', onclick: () => root.TallyDesk.history({ user: them.id, name: them.name && !S.settings.streamer ? them.name : '' }) }, U.icon('past', 18), 'Their past trades') : null, shown && S.settings.proofBtn ? h('button.tly-btn', { type: 'button', onclick: () => root.TallyDesk.proof({ ...shown, at: whenOf(shown.id), status: /complet/i.test(shown.status || '') ? 'Completed' : shown.status }) }, U.icon('copy', 18), 'Proof') : null].filter(Boolean);
    const key = JSON.stringify([shown && shown.id, again, theirs, r.diff, r.rapDiff, r.verdict, S.settings.pills, S.settings.pastBtn, them && them.id, partner.text, plan && [plan.at, plan.robux, filling], plan && items, plan && robux]);
    if (extra && extra.isConnected && extra.nextElementSibling === sides[1] && extra.dataset.k === key) return true;
    $$('.tly-between').forEach((n) => n.remove());
    const kids = [S.settings.pills && !theirs && r.verdict !== 'empty' ? U.pills(r) : null, partner.text ? h('p.tly-partner', {}, partner.text) : null, again ? h('p.tly-partner', {}, again) : null, planList(items, robux), doors.length ? h('div.tly-doors', {}, doors) : null].filter(Boolean);
    if (!kids.length) { extra = null; return true; }
    extra = h('div.tly-between', { data: { k: key } }, kids);
    sides[1].before(extra);
    return true;
  }

  /* ---------- Trade window ---------- */
  let partner = { id: null, text: '' }, plan = null, trader = {};
  async function meet(id) {
    if (!id || partner.id === id) return;
    partner = { id, text: '' };
    const k = `plan:${id}`; plan = null; filling = null;
    chrome.storage.local.get(k).then(({ [k]: p }) => { if (partner.id !== id) return; if (p && Date.now() - p.at > 36e5) { chrome.storage.local.remove(k); p = null; } plan = p ? { ...p, key: k } : null; scan(); if (plan && !plan.filled && Date.now() - plan.at < 18e4) fill(); });
    const past = await root.TallyOffers.between(meId(), id).catch(() => null), out = past ? past.open : 0;
    if (partner.id !== id) return;
    const bits = [];
    if (out) bits.push(`You already have ${out} open ${out > 1 ? 'trades' : 'trade'} sent to this person.`);
    if (S.notes[id]) bits.push(`Note: ${S.notes[id]}`);
    partner = { id, text: bits.join(' '), past: past && past.list };
    scan();
  }
  /* ---------- Selecting the items you chose ----------
     Runs once, after you press Open on Roblox. It clicks the same cards you would and stops the moment you click yourself.
     It never touches Roblox's send button. */
  let filling = null; // null, 'busy', 'done', 'stopped', or the names that couldn't be found
  const nap = (ms) => new Promise((r) => setTimeout(r, ms));
  async function until(find, ms, ok) { const end = Date.now() + ms; for (;;) { const v = find(); if (v) return v; if (Date.now() > end || !ok()) return null; await nap(50); } }
  const panels = () => $$('.trade-request-window .trade-inventory-panel');
  const ridOf = (card) => { const it = itemOf(card), e = it && L.lookup(S.db, it); return e ? e.id : null; };
  const isIt = (card, w) => { const it = itemOf(card); return !!it && (w.rid ? ridOf(card) === w.rid : L.norm(it.name) === L.norm(w.name)); };
  const picked = (at) => $$('.trade-request-item', $$('.trade-request-window-offer')[at] || document.createElement('i')).filter((c) => itemOf(c));
  const count = (at, w) => picked(at).filter((c) => isIt(c, w)).length;
  const open_ = (at, w) => $$('.trade-inventory-card', panels()[at] || document.createElement('i')).find((c) => isIt(c, w) && c.getAttribute('aria-pressed') !== 'true' && c.getAttribute('aria-disabled') !== 'true');
  function type(input, v) { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, v); input.dispatchEvent(new Event('input', { bubbles: true })); }
  const searchBox = (at) => $('.inventory-search input, input[type="search"]', panels()[at] || document.createElement('i'));
  let way = 0;
  async function select(at, w, ok) {
    let card = open_(at, w);
    if (!card) { // not on the page of the list that is showing, so use Roblox's own search
      const opener = $('.inventory-search-toggle', panels()[at] || document.createElement('i'));
      if (!searchBox(at) && opener) opener.click();
      const box = await until(() => searchBox(at), 2500, ok); if (!box) return false;
      type(box, w.name); card = await until(() => open_(at, w), 12e3, ok);
    }
    const had = count(at, w); let done = false;
    if (card && ok()) {
      // A click first. If the page only listens for Enter on a card, remember that for the rest.
      const ways = [(c) => c.click(), (c) => c.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))];
      for (const i of way ? [1] : [0, 1]) {
        if (!ok() || !(card = open_(at, w))) break;
        ways[i](card); done = !!(await until(() => count(at, w) > had, i ? 2500 : 1200, ok));
        if (done) { way = i; break; }
      }
    }
    return done;
  }
  async function fill() {
    const p = plan; if (!p || filling === 'busy') return;
    let mine = false; const ok = () => !mine && plan === p && route().page === 'window';
    const stop = (e) => { if (e.isTrusted && e.target.closest && e.target.closest('.trade-request-window') && !e.target.closest('.tly-between')) mine = true; };
    for (const t of ['pointerdown', 'keydown']) document.addEventListener(t, stop, true);
    filling = 'busy'; scan();
    try {
      const ready = await until(() => { const l = panels(); return l.length > 1 && l.every((x) => $('.trade-inventory-card', x)); }, 25e3, ok), missing = [];
      if (ready) {
        p.filled = true; chrome.storage.local.set({ [p.key]: { ...p } }); // a reload must not add back what you took out
        for (const [at, list] of [[0, p.give], [1, p.get]]) {
          const seen = new Map();
          for (const w of list) {
            if (!ok()) break;
            const k = w.rid || w.name, n = (seen.get(k) || 0) + 1; seen.set(k, n);
            if (count(at, w) >= n) continue;
            if (!(await select(at, w, ok))) missing.push(w.name);
          }
          const box = searchBox(at); if (box && box.value && ok()) type(box, ''); // leave the list as it was
        }
      }
      if (plan === p) filling = mine ? 'stopped' : !ready ? 'late' : missing.length ? missing : 'done';
    } catch (e) { console.warn('[Tally]', e); if (plan === p) filling = 'late'; } finally { for (const t of ['pointerdown', 'keydown']) document.removeEventListener(t, stop, true); scan(); }
  }
  function planList(items, robux) {
    if (!plan) return null;
    const side = (label, want, have) => {
      const left = have.map((i) => L.norm(i.name));
      return h('div', {}, h('span.tly-dim', {}, label), want.map(({ name: n }) => { const at = left.indexOf(L.norm(n)); if (at >= 0) left.splice(at, 1); return h('span.tly-todo', { data: { done: at >= 0 } }, at >= 0 ? U.icon('check', 18) : null, n); }));
    };
    const same = (want, have) => want.length === have.length && want.map((w) => L.norm(w.name)).sort().join() === have.map((i) => L.norm(i.name)).sort().join(), all = same(plan.give, items[0]) && same(plan.get, items[1]);
    const text = filling === 'busy' ? 'Selecting your trade…' : all ? 'Both sides are selected. Check them, then send it yourself.' : Array.isArray(filling) ? `Couldn’t select ${filling.join(', ')}. Add ${filling.length > 1 ? 'them' : 'it'} yourself, or it may have been traded away.` : filling === 'stopped' ? 'Stopped, because you clicked. Finish it yourself or select the rest.' : filling === 'late' ? 'Roblox didn’t show the items in time.' : 'This is the trade you chose.';
    const ask = (plan.robux || [0, 0]).map((n, i) => (n && robux[i] !== n ? `${i ? 'ask for' : 'add'} ${L.full(n)} Robux` : null)).filter(Boolean);
    return h('div.tly-plan', {}, h('p.tly-planmsg', { role: 'status', data: { ok: all } }, all ? U.icon('check', 18) : null, text), all || filling === 'busy' ? null : [side('Yours:', plan.give, items[0]), side('Theirs:', plan.get, items[1])], ask.length ? h('div', {}, `Still to do: ${ask.join(', and ')}.`) : null,
      filling === 'busy' ? null : h('div', {}, all ? null : h('button.tly-text', { type: 'button', onclick: fill }, 'Select the rest'), h('button.tly-text', { type: 'button', onclick: () => { chrome.storage.local.remove(plan.key); plan = null; scan(); } }, all ? 'Hide this' : 'Clear list')));
  }

  /* ---------- Item page: extra rows in Roblox's own details list ---------- */
  let placed = [], placedKey = '';
  function unplace() { placed.forEach((n) => n.remove()); placed = []; placedKey = ''; }
  async function itemRows(r) {
    const at = $('.price-row-container');
    if (!at || !S.settings.itemBar) return unplace();
    const name = ($('.item-details-name-row h1, #item-details-container h1, .item-details-info-header h1')?.textContent || '').trim();
    const e0 = L.lookup(S.db, { id: r.id, type: r.type, name });
    if (!e0) return unplace();
    const key = `${e0.id}|${S.dbAt}|${S.want.includes(e0.id)}`;
    if (placed.length && placed.every((n) => n.isConnected) && placedKey === key) return;
    unplace(); placedKey = key;
    const e = U.resolve({ id: r.id, type: r.type, name: e0.name }), on = S.want.includes(e0.id);
    const row = (label, ...v) => h('div.item-info-row-container.tly-row', {}, h('div.text-label.row-label', {}, label), h('div.row-content.tly-rowval', {}, v));
    const want = h('button.tly-text', { type: 'button', 'aria-pressed': String(on), onclick: () => U.toggleIn('want', e0.id) }, U.icon('heart', 18), on ? 'On want list' : 'Add to want list');
    const value = row('Value', U.mark(), h('b.tly-num', {}, e.value ? L.full(e.value) : 'Not set'), roliLink(e), want);
    H.attach(value.lastChild.children[1], () => e);
    placed = [value, row('RAP', h('b.tly-num', {}, L.full(e.rap))), row('Demand', h('b', {}, e.demand === null ? 'Not rated' : `${L.rating(e.demand)}/5.0 ${L.DEMAND[e.demand]}`), e.trend === null ? null : h('span.tly-dim', {}, L.TREND[e.trend]), ...(e.projected || e.rare ? U.flags({ ...e, rid: '-' , id: '-' }) : []))];
    if (S.settings.pastBtn && e.type !== 'Bundle' && /^\d+$/.test(e.id)) { const door = (t, view) => h('button.tly-text', { type: 'button', onclick: () => root.TallyDesk.history({ item: e.id, name: e.name, tab: view }) }, t); placed.push(row('History', door('Past trades'), door('Owners', 'owners'))); }
    at.after(...placed);
  }

  /* ---------- Profile: two more pills beside Friends and Followers ---------- */
  async function profilePills(r) {
    if (!S.settings.profileBar) return unplace();
    const last = $$('a, button').filter((n) => !n.closest('.tly-prof') && /^[\d.,]+[KMB+]*\s+Following$/i.test((n.textContent || '').trim())).pop();
    const strip = last && last.parentElement;
    if (!strip) return;
    const key = `${r.user}|${S.dbAt}|${S.settings.pastBtn}`;
    if (placedKey === key && (!placed.length || placed.every((n) => n.isConnected))) return;
    unplace(); placedKey = key;
    if (S.settings.pastBtn) { // works for private inventories too
      const c = last.cloneNode(true), w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT); let t, done = false;
      while ((t = w.nextNode())) if (t.data.trim()) { t.data = done ? '' : 'Past trades'; done = true; }
      c.classList.add('tly-prof'); c.removeAttribute('aria-disabled'); c.style.opacity = '1'; c.title = 'Trades they’ve completed, from RoUtility';
      if (c.tagName === 'A') { c.href = `/trades#tally=past,player,${r.user}`; c.removeAttribute('target'); }
      c.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); root.TallyDesk.history({ user: r.user }); }, true);
      placed = [c]; strip.append(c); strip.style.flexWrap = 'wrap';
    }
    let inv;
    try { inv = await N.inventory(r.user, { pages: 12, level: N.SEEN }); } catch { return; } // private or unavailable: add nothing
    if (placedKey !== key || !inv.items.length || !strip.isConnected) return;
    const es = inv.items.map(U.resolve), plus = inv.more ? '+' : '';
    const make = (n, label, title) => {
      const c = last.cloneNode(true);
      c.classList.add('tly-prof'); c.removeAttribute('aria-disabled'); c.style.opacity = '1';
      c.setAttribute('href', `https://www.rolimons.com/player/${r.user}`); c.target = '_blank'; c.rel = 'noopener'; c.title = title;
      const w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
      let t, done = false;
      while ((t = w.nextNode())) if (t.data.trim()) { t.data = done ? '' : `${L.short(n)}${plus} ${label}`; done = true; }
      return c;
    };
    const v = L.sum(es, (e) => e.worth), rap = L.sum(es, (e) => e.rap);
    const vals = [make(rap, 'RAP', `${L.full(rap)}${plus} RAP`), make(v, 'Value', `${L.full(v)}${plus} value across ${es.length} limiteds`)];
    placed = [...vals, ...placed]; strip.append(...placed);
    strip.style.flexWrap = 'wrap';
  }

  /* Marketplace and inventory grids: one more line under the price, on limiteds only. */
  function grid() {
    for (const c of $$('.item-card-container')) {
      if (c.closest('.trades-container, .trade-request-window')) continue;
      const it = itemOf(c), e = it && L.lookup(S.db, it);
      if (e || c.dataset.tlyKey) dress(c, it || {}, !!e && S.settings.cardTags);
    }
  }

  /* ---------- Scanner ---------- */
  let queued = 0, lost = 0, warned = false, lastUrl = '';
  function launcher(r) {
    let b = $('.tly-launch');
    if (r.page !== 'trades' && r.page !== 'window') return b?.remove();
    const home = $('.trades-header .trades-header-actions') || $('.trades-header');
    if (b && (home ? b.parentElement === home : b.parentElement === document.body)) return;
    b?.remove();
    b = h(`button.tly-launch${home ? '' : '.float'}`, { type: 'button', title: 'Open the trade panel (Alt+T)', onclick: () => root.TallyDesk.open() }, U.mark(22), 'Trade panel');
    (home || document.body).append(b);
  }
  /* Off unless asked for. The stylesheet covers the serials; this also marks any "#123" on an item card, in case Roblox renames its classes. */
  function cover() {
    const on = !!S.settings.blurSerials && ['trades', 'window'].includes(route().page), root_ = document.documentElement;
    if (root_.classList.contains('tly-noserial') !== on) root_.classList.toggle('tly-noserial', on);
    if (on) for (const n of $$('.item-card-container span, .trade-inventory-card span, .trade-request-item span')) if (!n.childElementCount && !n.closest('.limited-number-container, .tly-line, .tly-thumbs') && /^\s*#\s*\d[\d,]*\s*$/.test(n.textContent)) n.classList.add('tly-hash');
  }
  /* The trader's page on Rolimons: whoever the open trade is with. */
  function traderId(kind) {
    if (kind === 'window') return route().user || null;
    const row = $('.trade-row.selected'), at = (n) => (n && (n.getAttribute('href') || '').match(/\/users\/(\d+)/) || [])[1];
    return at($('.trades-header-nowrap .paired-name a[href*="/users/"]')) || (row && at($('a[href*="/users/"]', row))) || (row && row.dataset.tlyTrade && row.dataset.tlyTrade === trader.trade ? String(trader.user || '') : '') || null;
  }
  /* Two small tools on the trade itself: the trader on Rolimons and the serial switch. They sit beside the trader's name, or above the items when that can't be found. */
  function tools(kind) {
    const on = !!S.settings.blurSerials, who = S.settings.yield && $('.trades-header-nowrap a[href*="rolimons.com/player"]:not(.tly-trader)') ? null : traderId(kind), link = () => U.trader(who), k = `${on}|${link() ? who : ''}`, hosts = [...new Set($$('.trades-header-nowrap .paired-name').map((n) => (n.parentNode.parentNode && $('.text-label', n.parentNode.parentNode)) || n.parentNode))].filter((n) => n.getClientRects().length);
    const make = () => h('span.tly-tools', { data: { k } }, link(), h('button.tly-btn.tly-blurbtn', { type: 'button', title: on ? 'Show serials' : 'Blur serials', 'aria-label': 'Blur serials', 'aria-pressed': String(on), onclick: (e) => { e.preventDefault(); e.stopPropagation(); U.setting('blurSerials', !S.settings.blurSerials); cover(); tools(kind); } }, U.icon(on ? 'eyeoff' : 'eye', 24)));
    const first = $(kind === 'trades' ? '.trade-list-detail-offer' : '.trade-request-window-offers'), spots = hosts.length ? hosts : first ? [first] : [];
    const has = (x) => (hosts.length ? $(':scope > .tly-tools', x) : x.previousElementSibling?.matches('.tly-tools') ? x.previousElementSibling : null), keep = new Set();
    for (const x of spots) { let b = has(x); if (!b || b.dataset.k !== k) { const n = make(), held = b && b.contains(document.activeElement) && document.activeElement.className; if (b) b.replaceWith(n); else if (hosts.length) x.append(n); else x.before(n); if (held) $(`.${held.split(' ').pop()}`, n)?.focus(); b = n; } keep.add(b); }
    $$('.tly-tools').forEach((n) => { if (!keep.has(n)) n.remove(); });
  }
  /* Reacts almost at once, then at most a few times a second however busy the page is. */
  let ranAt = 0;
  function scan() { if (queued) return; queued = setTimeout(() => { queued = 0; ranAt = Date.now(); run(); }, Math.max(30, 180 - (Date.now() - ranAt))); }
  async function run() {
    if (!U.alive()) { observer.disconnect(); return; }
    U.theme(document.documentElement); cover();
    if (!S.db) return;
    const r = route();
    const here = location.href.replace(/#tally=.*$/, '').replace(/#$/, ''); // opening the panel is not a new page
    if (here !== lastUrl) { lastUrl = here; lost = 0; tagged = { sig: '', at: 0, job: null }; unplace(); dropTrade(); H.hide(); }
    launcher(r);
    if (r.page === 'trades' || r.page === 'window') {
      if (r.page === 'window') meet(r.user); else partner = { id: null, text: '' };
      tools(r.page);
      const all = r.page === 'trades' ? rows() : [];
      const ok = await offers(r.page).catch((e) => { console.warn('[Tally]', e); return false; });
      tools(r.page);
      $$('.trade-inventory-card').forEach((c) => { const it = itemOf(c); if (it) dress(c, it, S.settings.pageValues); });
      if (r.page === 'window' ? ok : all.some((x) => x.dataset.tlyTrade)) { lost = 0; S.layoutOk = true; }
      else if (!lost) { lost = Date.now(); setTimeout(scan, 9000); }
      else if (Date.now() - lost > 8500) lostPage(r);
      return;
    }
    if (r.page === 'item') itemRows(r); else if (r.page === 'profile') profilePills(r);
    grid();
  }
  async function lostPage(r) {
    if (r.page !== 'trades' || !meId() || warned || document.documentElement.classList.contains('tly-lock')) return;
    const c = await N.call('https://trades.roblox.com/v1/trades/inbound/count').catch(() => null);
    if (!c || !c.count || $$('.trade-row').some((x) => x.dataset.tlyTrade)) return; // an empty list is not a broken page
    warned = true; S.layoutOk = false;
    toast('Roblox changed this page, so values can’t show inline. The trade panel still works.', 'Open panel', () => root.TallyDesk.open('trades'));
  }
  function toast(text, label, go) {
    $('.tly-toast')?.remove();
    const t = h('div.tly-toast', { role: 'status' }, h('span', {}, text), label ? h('button.tly-btn', { type: 'button', onclick: () => { t.remove(); go(); } }, label) : null, h('button.tly-btn.ghost', { type: 'button', 'aria-label': 'Dismiss', onclick: () => t.remove() }, U.icon('x', 18)));
    document.documentElement.append(t);
    setTimeout(() => t.remove(), 14000);
  }

  const ours = (x) => x.nodeType === 1 && /(^|\s)tly-/.test(x.getAttribute('class') || '');
  const inside = (x) => { const e = x.nodeType === 1 ? x : x.parentElement; return !!(e && e.closest('.tly-between, .tly-box, .tly-line, .tly-total, .tly-row, .tly-prof')); };
  const observer = new MutationObserver((ms) => {
    if (ms.some((m) => !inside(m.target) && (m.type !== 'childList' || [...m.addedNodes, ...m.removedNodes].some((x) => !ours(x))))) scan();
  });
  /* Arriving from the panel to answer a trade: say which of Roblox's buttons finishes it. */
  function hint() { const w = sessionStorage.getItem('tallySay'); sessionStorage.removeItem('tallySay'); if (w && route().page === 'trades') toast(`Press ${w} on Roblox’s page to finish.`); }
  root.TallyPage = { scan, toast, meId, hint };
  S.ready.then(() => {
    observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['href'] });
    document.addEventListener('input', (e) => { if (e.target.closest && e.target.closest('.trade-request-window')) scan(); }, true);
    document.addEventListener('click', () => { if (route().page === 'trades') setTimeout(scan, 60); }, true);
    addEventListener('popstate', scan);
    U.on(scan);
    cover(); scan(); hint();
  });
})(globalThis);
