/* Item card on hover: value, demand, real sales, and whether RAP looks honest.
   It stays open while the pointer is on it, so its links and chart can be used. */
(function (root) {
  'use strict';
  const U = root.TallyUI, { h, S, L } = U;
  const GRACE = 260; // time to cross from the item to its card
  let card = null, inner = null, opening = 0, closing = 0, token = 0, anchor = null, shown = null;

  function hide() { clearTimeout(opening); clearTimeout(closing); token++; anchor = shown = null; if (card) card.classList.remove('on'); }
  const leave = () => { clearTimeout(opening); clearTimeout(closing); anchor = null; closing = setTimeout(hide, GRACE); };
  const stay = () => { clearTimeout(opening); clearTimeout(closing); anchor = null; };
  /* `hold`: the pointer is on the card, so only slide it up if it grew past the bottom of the screen. */
  let top = 0;
  function place(node, hold) {
    if (!node.isConnected || (hold && top + card.offsetHeight <= innerHeight - 8)) return;
    const r = node.getBoundingClientRect(), w = card.offsetWidth, ht = card.offsetHeight;
    let x = r.right + 6, side = 'right';
    if (x + w > innerWidth - 8) { x = r.left - w - 6; side = 'left'; }
    if (x < 8) x = Math.max(8, Math.min(innerWidth - w - 8, r.left));
    const y = top = Math.max(8, Math.min(innerHeight - ht - 8, r.top - 8));
    card.dataset.side = side;
    card.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }
  function make() {
    inner = h('div.tly-hin');
    card = h('div.tly-hover.tly-scope', { role: 'group', 'aria-label': 'Item details' }, inner);
    card.addEventListener('pointerenter', stay);
    card.addEventListener('pointerleave', leave);
    // Clicks belong to the card, not to the trade or item behind it.
    for (const t of ['click', 'mousedown', 'pointerdown']) card.addEventListener(t, (e) => e.stopPropagation());
    document.documentElement.append(card);
  }
  function links(e) {
    const want = e.rid ? h('button.tly-btn', { type: 'button', 'aria-pressed': String(S.want.includes(e.rid)), onclick: (ev) => { const b = ev.currentTarget, on = !S.want.includes(e.rid); U.toggleIn('want', e.rid); b.setAttribute('aria-pressed', String(on)); b.lastChild.textContent = on ? 'Wanted' : 'Want'; } }, U.icon('heart', 18), h('span', {}, S.want.includes(e.rid) ? 'Wanted' : 'Want')) : null;
    const to = (href, text) => h('a.tly-btn', { href, target: '_blank', rel: 'noopener' }, text);
    return h('div.tly-hacts', {}, e.rid ? to(U.roli(e), 'Rolimons') : null, /^\d+$/.test(e.id) ? to(U.shop(e), 'Item page') : null, U.owners(e) ? to(U.owners(e), 'Owners') : null, root.TallyDesk && e.type !== 'Bundle' && /^\d+$/.test(e.id) ? h('button.tly-btn', { type: 'button', title: 'Trades this item was in', onclick: () => { hide(); root.TallyDesk.history({ item: e.id, copy: e.inst, name: e.name }); } }, U.icon('past', 18), 'Past trades') : null, want);
  }
  async function show(node, it) {
    const mine = ++token;
    clearTimeout(closing); shown = node;
    if (!card || !card.isConnected) make();
    U.theme(document.documentElement); U.skin(card);
    const e = U.resolve(it);
    const stat = (k, v) => h('div', {}, h('span.tly-dim', {}, k), h('span.tly-num', {}, v));
    const box = h('div.tly-hsales', {}, h('div.tly-skel')), extra = h('div.tly-hstats'), warn = h('p.tly-hwarn', { hidden: true });
    inner.replaceChildren(
      h('div.tly-hhead', {}, h('strong', {}, e.name), h('span.tly-hflags', {}, U.flags(e))),
      h('div.tly-hbig', {}, stat('Value', e.value ? L.full(e.value) : 'Not set'), stat('RAP', e.rap ? L.full(e.rap) : '–')),
      h('div.tly-hmeta', {}, U.demand(e.demand, true), U.trend(e.trend, true), U.serial(e)),
      box, extra, warn, links(e));
    card.classList.add('on');
    place(node);
    const id = (/^\d+$/.test(e.rid || '') && e.rid) || (e.type === 'Asset' ? e.id : null);
    const d = id ? await U.ask('sales', { id }) : null;
    if (mine !== token) return;
    if (!d || !d.ok) box.replaceChildren(h('div.tly-dim.tly-nochart', {}, 'Sales aren’t available for this item right now.'));
    else {
      const s = L.readSales(d.points, e.rap);
      box.replaceChildren(U.chart(s.points, e.rap));
      extra.replaceChildren(...[d.low ? stat('Lowest price', L.full(d.low)) : null, s.median ? stat('90-day median', L.full(s.median)) : null, d.qty ? stat('Copies', L.full(d.qty)) : null].filter(Boolean));
      if (s.inflated) { warn.hidden = false; warn.textContent = `RAP is ${Math.round(s.over)}% above what this usually sells for.`; }
    }
    // The card must not move away from a pointer that is already on it.
    place(node, card.matches(':hover'));
  }
  /* Attach to any element. `get` returns the item when it is needed. */
  function attach(node, get) {
    if (node.tlyHover) { node.tlyHover = get; return; }
    node.tlyHover = get;
    node.addEventListener('pointerenter', (ev) => {
      if (!S.settings.hoverCards || ev.pointerType === 'touch') return;
      clearTimeout(opening); anchor = node;
      if (shown === node) { clearTimeout(closing); return; }
      opening = setTimeout(() => { if (anchor === node && node.isConnected) show(node, node.tlyHover()); }, 280);
    });
    node.addEventListener('pointerleave', leave);
  }
  addEventListener('scroll', (e) => { if (!card || !card.contains(e.target)) hide(); }, { passive: true, capture: true });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(); });
  setInterval(() => { if (shown && !shown.isConnected && !card.matches(':hover')) hide(); }, 700);
  root.TallyHover = { attach, hide };
})(globalThis);
