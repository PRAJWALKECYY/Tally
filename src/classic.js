/* The Old school theme: Roblox's 2010s trade list and Trade Request window, redrawn inside Tally's own panel.
   Roblox's page is left alone. Answering a trade always happens there, with Roblox's own buttons. */
(function (root) {
  'use strict';
  const U = root.TallyUI, H = root.TallyHover, { h, S, L } = U;
  const date = (d) => { const t = Date.parse(d); return t ? new Date(t).toLocaleDateString(undefined, { month: 'numeric', day: 'numeric', year: '2-digit' }) : ''; };
  const STATE = { inbound: 'Open', outbound: 'Open', completed: 'Completed', inactive: 'Closed' };
  let win = null;

  function list(rows, { type, busy, error, more, reload, onType, pick, seen, results, look }) {
    const row = (x) => {
      const n = h('tr', { data: { id: x.id }, onclick: () => pick(x) }, h('td', {}, date(x.created)), h('td', {}, date(x.expiration)), h('td', {}, h('span.op', {}, S.settings.streamer ? null : U.img('User', x.user && x.user.id), h('b', {}, U.who(x.user)))), h('td', {}, x.status || STATE[type], look && look(x) ? h('b.olook', { title: look(x).text }, look(x).short) : null),
        h('td.onum', {}, x.r ? h(`span.tly-num${x.r.diff > 0 ? '.up' : x.r.diff < 0 ? '.dn' : ''}`, {}, `${L.signed(x.r.diff, L.full) || '0'} (${L.pctText(x.r.pct)})`) : '…'), h('td', {}, h('button.olink', { type: 'button', onclick: (e) => { e.stopPropagation(); pick(x); } }, 'View Details')));
      if (!x.t) seen(n);
      return n;
    };
    return [h('div.obar', {}, h('label', {}, 'Trade Type: ', h('select', { onchange: (e) => onType(e.target.value) }, [['inbound', 'Inbound'], ['outbound', 'Outbound'], ['completed', 'Completed'], ['inactive', 'Inactive']].map(([v, t]) => h('option', { value: v, selected: v === type }, t)))), h('button.olink', { type: 'button', onclick: reload }, 'Refresh'), results && (type === 'outbound' || type === 'inactive') ? h('button.olink', { type: 'button', onclick: results }, 'Offer results') : null),
      rows.length ? h('table.otable', {}, h('thead', {}, h('tr', {}, ['Date', 'Expires', 'Trade Partner', 'Status', 'Value', 'Action'].map((t) => h('th', {}, t)))), h('tbody', {}, rows.map(row))) : busy ? h('p.onone', { role: 'status' }, 'Loading trades…') : h('p.onone', {}, error || `You have no ${type} trades.`),
      more ? h('button.ogray', { type: 'button', onclick: more }, 'Load older trades') : null].filter(Boolean);
  }

  function close() { if (!win) return false; const w = win; win = null; w.el.remove(); H.hide(); if (w.back && w.back.isConnected) w.back.focus(); return true; }

  function side(title, s, r) {
    const cell = (i) => { const e = U.resolve(i), n = h('div.oslot', {}, h('a', { href: U.shop(e), target: '_blank', rel: 'noopener' }, e.name), U.img(e.type, e.id), h('span.tly-num', {}, L.full(e.worth))); H.attach(n, () => e); return n; };
    const cells = s.items.map(cell);
    if (s.robux) cells.push(h('div.oslot.orbx', {}, h('span', {}, 'R$'), h('b.tly-num', {}, L.full(s.robux))));
    while (cells.length < 5) cells.push(h('div.oslot'));
    return h('section.oside', {}, h('header', {}, h('h3', {}, title), h('span', {}, 'RAP: ', h('b.omoney', {}, `R$ ${L.full(r.rap)}`), '  Value: ', h('b.omoney', {}, L.full(r.value)))), h('div.oslots', {}, cells));
  }
  /* host: element to open over. x: list row, t: offer, r: result, type: which list. */
  function open(host, { x, t, r, type, answer, counter, retry, notes = [], extra = [] }) {
    const back = win ? win.back : host.getRootNode().activeElement;
    if (win) win.el.remove();
    const done = type === 'completed', live = type === 'inbound' || type === 'outbound', name = U.who(x.user);
    const who = S.settings.streamer ? name : h('a', { href: `/users/${x.user && x.user.id}/profile`, target: '_blank', rel: 'noopener' }, name), link = U.trader(x.user && x.user.id, name);
    const say = done ? ['Trade with ', who, ' was completed!'] : live ? ['Trade with ', who, ' has been opened.'] : ['Trade with ', who, ` ${/declin|expir|counter|reject/i.test(x.status || '') ? `was ${x.status.toLowerCase()}` : 'is closed'}.`];
    const btn = (text, cls, go) => h(`button.${cls}`, { type: 'button', onclick: go }, text);
    const box = h('div.owin', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Trade Request', tabindex: -1 }, h('h2', {}, 'Trade Request'), h('button.ox', { type: 'button', 'aria-label': 'Close', onclick: close }, U.icon('x', 14)),
      h('div.obody', {}, h('aside', {}, S.settings.streamer ? h('span.oav') : U.img('Bust', x.user && x.user.id), h('p', {}, say, link), live && x.expiration ? h('p.oexp', {}, `Expires ${date(x.expiration)}`) : null),
        !t || !r ? h('div.owait', {}, retry ? [h('p', {}, 'Roblox didn’t send this trade.'), btn('Try again', 'ogray', retry)] : 'Loading…') : h('div.omain', {}, side(done ? 'Items you gave' : 'Items you will give', t.give, r.give), h('div.omid', {}, h('span', {}, '⇅')), side(done ? 'Items you received' : 'Items you will receive', t.get, r.get), U.pills(r), notes.map((f) => h('p.onote', {}, f.text))),
        h('footer', {}, type === 'inbound' ? [btn('ACCEPT', 'ogreen', () => answer('Accept')), btn('COUNTER', 'oblue', counter), btn('DECLINE', 'ogray', () => answer('Decline'))] : type === 'outbound' ? [btn('OK', 'oblue', close), btn('CANCEL TRADE', 'ogray', () => answer('Decline'))] : btn('OK', 'oblue', close), type === 'inbound' ? h('small', {}, 'Accept and Decline take you to Roblox’s own buttons.') : null), t && r && extra.length ? h('div.oextra', {}, extra) : null));
    const el = h('div.oback', { onmousedown: (e) => { if (e.target === e.currentTarget) close(); } }, box);
    win = { el, id: x.id, back }; host.append(el); box.focus();
  }
  root.TallyClassic = { list, open, close, get id() { return win && win.el.isConnected ? win.id : null; } };
})(globalThis);
