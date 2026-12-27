/* Display case: your avatar and up to four of your limiteds in front of a backdrop. It lives in Tally's own window and never touches Roblox's page.
   The backdrops are Tally's own pictures and ship with it. */
(function (root) {
  'use strict';
  const U = root.TallyUI, H = root.TallyHover, { h, S, L } = U;
  const BACKS = [['case', 'Gallery'], ['rooftop', 'Rooftop'], ['studio', 'Studio'], ['lake', 'Lake']];
  /* Where things stand in every backdrop, in % of the picture: the middle and top of each block, and the middle of its front. Best item first. */
  const RATIO = 2.4, SPOTS = [[12, 60, 10.9], [88, 60, 89], [25.2, 70.6, 24.5], [74.8, 70.6, 75.4]], FEET = 92.5, TALL = 66;
  let win = null;
  const key = (e) => `${e.type}:${e.id}`, kindOf = (e) => (e.type === 'Bundle' ? 'Bundle' : 'Big');
  /* One of each item, best first. */
  function shelf(items) { const seen = new Map(); for (const e of items) if (/^\d+$/.test(String(e.id)) && !seen.has(key(e))) seen.set(key(e), e); return [...seen.values()].sort((a, b) => b.worth - a.worth); }
  /* What is on show: your own picks that you still own, or your best four. */
  function chosen(all, picks) { return Array.isArray(picks) ? all.filter((e) => picks.includes(key(e))).slice(0, 4) : all.slice(0, 4); }
  /* Sits a picture on a line. `box` is the part of the square picture that isn't empty, so feet and hat brims really touch the ground. */
  function stand(box, x, y, w, tall) {
    const [l, t, r, b] = box, bw = Math.max(0.05, r - l), bh = Math.max(0.05, b - t), size = Math.min(w / bw, tall / RATIO / bh); // both in % of the stage's width
    return { width: `${size}%`, left: `${x - size * (l + bw / 2)}%`, top: `${y - size * b * RATIO}%` };
  }

  function close() { if (!win) return false; const w = win; win = null; w.el.remove(); H.hide(); if (w.back && w.back.isConnected) w.back.focus(); return true; }
  function open(host, { me, items }) {
    close(); H.hide();
    const all = shelf(items), my = { back: host.getRootNode().activeElement }, stage = h('div.cstage'), backs = h('div.cbacks', { role: 'group', 'aria-label': 'Backdrop' }), head = h('div.cpick'), grid = h('div.cgrid');
    const list = () => chosen(all, S.settings.caseItems), hide = () => S.settings.streamer;
    async function paintStage() {
      const run = my.run = {}, on = list(), back = BACKS.some(([k]) => k === S.settings.caseBack) ? S.settings.caseBack : 'case', want = [...(hide() ? [] : [['Full', me]]), ...on.map((e) => [kindOf(e), e.id])];
      stage.style.backgroundImage = `url("${chrome.runtime.getURL(`art/${back}.jpg`)}")`; stage.dataset.back = back;
      const got = (await U.ask('figures', { list: want })) || {}; if (win !== my || my.run !== run) return;
      const put = (f, x, y, w, tall, alt, soft) => (f && f.url ? [h('i.cshade', { style: { left: `${x - soft}%`, width: `${soft * 2}%`, top: `${y - soft * 0.3}%`, height: `${soft * 0.6}%` } }), h('img', { src: f.url, alt, draggable: 'false', style: stand(f.box, x, y, w, tall) })] : []);
      stage.replaceChildren(...on.flatMap((e, i) => { const [x, y, face] = SPOTS[i], bits = put(got[`${kindOf(e)}:${e.id}`], x, y + 0.6, 10.5, 25, e.name, 4.4); if (bits[1]) H.attach(bits[1], () => e); return [...bits, h('b.cval.tly-num', { style: { left: `${face}%`, top: `${y + 13}%` } }, L.short(e.worth))]; }),
        ...(hide() ? [] : put(got[`Full:${me}`], 50, FEET, 30, TALL, 'Your avatar', 9)));
    }
    const paintBacks = () => backs.replaceChildren(...BACKS.map(([k, name]) => h('button', { type: 'button', 'aria-pressed': String((stage.dataset.back || 'case') === k), onclick: () => { U.setting('caseBack', k); stage.dataset.back = k; paintBacks(); backs.querySelector('[aria-pressed="true"]').focus({ preventScroll: true }); paintStage(); } }, h('i', { style: { 'background-image': `url("${chrome.runtime.getURL(`art/${k}.jpg`)}")` } }), name)));
    function paintPicks() {
      const on = list(), full = on.length >= 4;
      head.replaceChildren(...[h('b', {}, `${on.length} of 4 on show`), on.length ? h('span.tly-dim.tly-num', {}, `${L.full(L.sum(on, (e) => e.worth))} value`) : null, h('span.tly-dim', {}, full ? 'Tap one to take it off.' : all.length > on.length ? 'Tap an item to add it.' : ''), Array.isArray(S.settings.caseItems) ? h('button.tly-btn', { type: 'button', onclick: () => { U.setting('caseItems', null); paintPicks(); my.el.firstChild.focus({ preventScroll: true }); paintStage(); } }, 'Show my best four') : null].filter(Boolean));
      grid.replaceChildren(...all.slice(0, 60).map((e) => { const is = on.includes(e); return h('button', { type: 'button', title: e.name, 'aria-pressed': String(is), disabled: full && !is, onclick: () => { const at = [...grid.children].findIndex((n) => n.title === e.name); U.setting('caseItems', is ? on.filter((x) => x !== e).map(key) : [...on, e].map(key)); paintPicks(); grid.children[at]?.focus({ preventScroll: true }); paintStage(); } }, U.img(e.type, e.id), h('span', {}, e.name), h('b.tly-num', {}, L.short(e.worth))); }));
      if (!all.length) grid.replaceChildren(h('p.tly-dim', {}, 'You don’t have any tradable limiteds to show yet.'));
    }
    my.el = h('div.pback', { onmousedown: (e) => { if (e.target === e.currentTarget) close(); } }, h('div.pwin.cwin', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Display case', tabindex: -1 }, h('header', {}, h('h2', {}, 'Display case'), h('button.tly-btn.sq.ghost', { type: 'button', 'aria-label': 'Close', onclick: close }, U.icon('x', 20))), h('div.cbody', {}, stage, backs, head, grid, h('p.tly-dim', {}, 'Only you see this. It doesn’t change your Roblox profile or Roblox’s pages.'))));
    win = my; host.append(my.el); my.el.firstChild.focus(); stage.dataset.back = S.settings.caseBack || 'case'; paintStage(); paintBacks(); paintPicks();
  }
  root.TallyCase = { open, close, shelf, chosen, stand };
})(globalThis);
