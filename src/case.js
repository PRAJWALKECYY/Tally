/* Display case: your avatar on a throne, with up to four of your limiteds floating beside it. It lives in Tally's own window and never touches Roblox's page.
   The rooms are Tally's own pictures and ship with it. Where Roblox has no 3D model, or you're signed out, its normal picture stands there instead. */
(function (root) {
  'use strict';
  const U = root.TallyUI, H = root.TallyHover, F = root.TallyFigure, { h, S, L } = U;
  const BACKS = [['ivory', 'Ascendant'], ['emerald', 'Dominion'], ['inferno', 'Inferno'], ['frost', 'Frost'], ['void', 'Void'], ['storm', 'Storm']], MOVES = [['throne', 'Throne'], ['stand', 'Stand'], ['wave', 'Wave'], ['float', 'Float']];
  /* Where things stand in every room, in the room's own measurements. Best item first, next to you. */
  const RATIO = 2.4, YOU = { at: [0, 0.6, 0.12], w: 3.6, h: 3.1, person: true }, STANDS = [[-3.3, 0.5], [3.3, 0.5], [-5.15, -0.3], [5.15, -0.3]].map(([x, z]) => ({ at: [x, 1.2, z], w: 1.64, h: 1.8, deep: 2.6, lean: true }));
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

  /* Pointing at the Display case button gets the room and the drawing code ready, so opening it doesn't have to wait. Nothing is asked of Roblox until it opens. */
  let ready = null;
  const art = (f) => chrome.runtime.getURL(`art/${f}`), roomNow = () => (BACKS.some(([k]) => k === S.settings.caseBack) ? S.settings.caseBack : 'ivory');
  function dropReady() { if (!ready) return; clearTimeout(ready.t); if (ready.v) ready.v.end(); ready = null; }
  function warm() {
    if (win || ready) return; const cv = h('canvas', { 'aria-hidden': 'true' }), my = ready = { cv, lost: null };
    my.v = F.view(cv, () => { if (my.lost) my.lost(); else if (ready === my) ready = null; }); if (my.v) my.v.go(roomNow(), art).catch(() => {}); my.t = setTimeout(() => { if (ready === my) dropReady(); }, 25000);
  }
  function close() { if (!win) return false; const w = win; win = null; if (root.TallyFx) root.TallyFx.hold(false); if (w.v) w.v.end(); w.el.remove(); H.hide(); if (w.back && w.back.isConnected) w.back.focus(); return true; }
  function open(host, { me, items }) {
    close(); H.hide();
    const all = shelf(items), my = { got: new Map(), back: host.getRootNode().activeElement }, stage = h('div.cstage'), backs = h('div.cbacks', { role: 'group', 'aria-label': 'Room' }), head = h('div.cpick'), grid = h('div.cgrid');
    const list = () => chosen(all, S.settings.caseItems), hide = () => S.settings.streamer;
    const back = roomNow, pose = () => (MOVES.some(([k]) => k === S.settings.casePose) ? S.settings.casePose : 'throne');
    const moves = () => S.settings.fx !== 'off' && !root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    /* Without 3D drawing at all, plain pictures stand in the room. */
    function flat(f, spot, alt) {
      const [x, y, k] = F.place(...spot.at), at = stand(f.box, x, y, spot.w * k / 12.6 * 100, spot.h * k / 5.25 * 100);
      return [h('i.cshade', { style: { left: `${x - 4.6}%`, width: '9.2%', top: `${y - 1.6}%`, height: '3.6%' } }), h(`img.${f.box[4] ? 'cfig.cut' : 'cfig'}`, { src: f.url, alt, draggable: 'false', style: at })];
    }
    const say = (t) => { hint.textContent = t; hint.hidden = !t; };
    async function paintStage() {
      const on = list(), room = back();
      stage.style.backgroundImage = `url("${art(`${room}.jpg`)}")`; stage.dataset.back = room; if (my.v) my.v.go(room, art).catch(lost);
      const things = [...(hide() ? [] : [{ kind: 'Full', id: me, spot: YOU, name: 'Your avatar' }]), ...on.map((e, i) => ({ kind: kindOf(e), id: e.id, spot: STANDS[i], name: e.name, e }))], sig = things.map((t) => `${t.kind}:${t.id}`).join();
      if (my.sig === sig) return; // only the room changed
      my.sig = sig; const run = my.run = {}, now = () => win === my && my.run === run;
      if (!my.v && !my.flatOnly) {
        const had = ready && ready.v && !ready.v.dead ? ready : null; ready = null; if (had) { clearTimeout(had.t); had.lost = lost; }
        const cv = had ? had.cv : h('canvas', { 'aria-hidden': 'true' }); stage.replaceChildren(cv); my.v = had ? had.v : F.view(cv, lost); if (my.v) { my.cv = cv; cv.classList.add('soon'); my.v.me.first = () => cv.classList.remove('soon'); my.v.me.move = moves(); my.v.me.calm = S.settings.fx === 'calm'; my.v.strike(pose()); my.v.go(room, art).catch(lost); } else { my.flatOnly = true; cv.remove(); }
      }
      const v = my.v; if (v) v.clear(); stage.classList.remove('turns'); stage.removeAttribute('tabindex'); stage.removeAttribute('role'); stage.removeAttribute('aria-label'); poses.hidden = snap.hidden = again.hidden = true; say('');
      const put = (n, at, box) => { const [x, y, k] = v ? v.spotOf(...at) : F.place(...at); n.style.left = `${x}%`; n.style.top = `${y}%`; if (box) { n.style.width = `${box[0] * k / 12.6 * 100}%`; n.style.height = `${box[1] * k / 5.25 * 100}%`; } };
      const tags = things.filter((t) => t.e).map((t) => { const [x, , z] = t.spot.at, zone = h('div.cspot'), tag = h('b.cval.tly-num', {}, L.short(t.e.worth)); H.attach(zone, () => t.e); t.zone = zone; t.tag = tag; let n = 0;
        /* The price rides on its plaque every frame, so it only slides and the page never has to be laid out again. The part you point at can lag behind. */
        return () => { if (n++ < 4 || !(n % 40)) put(zone, [x, 0, z], [1.8, 3.1]); const [px, py] = v ? v.spotOf(x, 0.595, z + 0.41) : F.place(x, 0.595, z + 0.41); tag.style.transform = `translate(-50%, -50%) translate(${px.toFixed(3)}cqw, ${(py / RATIO).toFixed(3)}cqw)`; return [zone, tag]; }; });
      my.things = things;
      stage.replaceChildren(...(v ? [my.cv] : []), ...tags.flatMap((f) => f())); if (v) v.me.after = () => tags.forEach((f) => f());
      const pics = U.ask('figures', { list: things.map((t) => [t.kind, t.id]) });
      await Promise.all(things.map(async (t) => {
        const k = `${t.kind}:${t.id}`; let u = null;
        if (v) {
          if (t.kind !== 'Bundle' && !my.got.has(k)) my.got.set(k, U.ask('model', { kind: t.kind, id: String(t.id) }).then((r) => r && r.obj && F.unpack(r, !!t.spot.person)).catch(() => null)); // kept while the window is open
          u = await my.got.get(k); if (!now()) return;
          if (!u) { const f = ((await pics) || {})[k]; if (f && f.url) { const [d] = (await U.ask('dataUrls', { urls: [f.url] })) || [], i = new Image(); i.src = d || ''; u = await i.decode().then(() => createImageBitmap(i, { premultiplyAlpha: 'none', imageOrientation: 'flipY' })).then((b) => F.card(b, f.box), () => null); if (u) my.got.set(k, Promise.resolve(u)); } }
          if (!now() || !u || v.dead) return; const o = v.add(u, t.spot); my.cv.dataset.solid = String(v.list.length);
          if (t.spot.person) { stage.classList.add('turns'); stage.tabIndex = 0; stage.setAttribute('role', 'group'); my.cv.dataset.rig = o.rig ? 'yes' : 'no'; poses.hidden = !o.rig; stage.setAttribute('aria-label', o.card ? 'Your avatar as a picture.' : 'Your avatar in 3D. Drag, or use the left and right arrow keys, to turn it.'); say(o.card ? 'Roblox didn’t send your 3D avatar, so its picture is standing in. Sign in to Roblox, or try again in a few minutes.' : 'Drag your avatar or an item to turn it.'); }
          snap.hidden = false; v.redraw(); return;
        }
        const f = ((await pics) || {})[k]; if (!now() || !f || !f.url) return; const bits = flat(f, t.spot, t.name); if (t.zone) t.zone.before(...bits); else stage.append(...bits);
      }));
    }
    /* The graphics card gave up, or a room wouldn't load: start again with plain pictures. */
    function lost() { if (win !== my || my.flatOnly) return; const v = my.v; my.v = null; my.flatOnly = true; my.sig = ''; if (v && !v.dead) v.end(); paintStage(); }
    /* Turning: drag your avatar, or an item. Your avatar's head follows the pointer. */
    const hint = h('p.tly-dim.cturn', { hidden: true });
    /* Take picture: the room, your avatar, the items and their prices in one picture, bigger and sharper than on screen. */
    const again = h('button.tly-btn', { type: 'button', hidden: true, onclick: async () => { const b = my.shot; if (!b) return; try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': b })]); say('Copied. Paste it anywhere.'); } catch { say('Chrome didn’t allow copying. The saved picture is in your downloads.'); } } }, U.icon('copy', 18), 'Copy it');
    const snap = h('button.tly-btn.main', { type: 'button', hidden: true, onclick: async () => {
      const v = my.v, c = v && v.snap(2400); if (!c) return say('That didn’t work. Try again in a moment.'); const g = c.getContext('2d'), size = c.width * 0.0162;
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = back() === 'ivory' ? '#241603' : '#fff';
      for (const t of my.things) if (t.tag) { g.font = `700 ${size}px ${getComputedStyle(t.tag).fontFamily}`; const [x, y] = v.spotOf(t.spot.at[0], 0.595, t.spot.at[2] + 0.41); g.fillText(t.tag.textContent, x / 100 * c.width, y / 100 * c.height); }
      if (moves()) { const f = h('i.cflash'); stage.append(f); setTimeout(() => f.remove(), 450); }
      const b = await new Promise((ok) => c.toBlob(ok, 'image/png')); if (win !== my || !b) return; my.shot = b;
      const a = h('a', { href: URL.createObjectURL(b), download: `display-case-${(BACKS.find(([k]) => k === back()) || BACKS[0])[1].toLowerCase()}.png` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      again.hidden = false; say('Picture saved to your downloads.');
    } }, U.icon('camera', 18), 'Take picture');
    stage.onpointermove = (e) => { if (!my.v || !moves()) return; const q = stage.getBoundingClientRect(); my.v.face(((e.clientX - q.left) / q.width) * 2 - 1, 0.6 - ((e.clientY - q.top) / q.height) * 1.6); };
    stage.onpointerleave = () => { if (my.v) my.v.face(0, 0); };
    stage.onpointerdown = (e) => {
      if (!my.v || !my.v.list.length || e.button) return; const q = stage.getBoundingClientRect(), x = ((e.clientX - q.left) / q.width) * 100, v = my.v;
      const o = v.list.find((n) => !n.spot.person && Math.abs(v.spotOf(...n.spot.at)[0] - x) < 7) || v.list.find((n) => n.spot.person); if (!o) return;
      stage.setPointerCapture(e.pointerId); H.hide(); let last = e.clientX; stage.classList.add('held'); o.held = true;
      const drag = (m) => { const d = (m.clientX - last) / q.width * 8; last = m.clientX; if (o.spot.person) { o.turn += d; if (v.pose === 'throne') o.turn = Math.max(-0.6, Math.min(0.6, o.turn)); } else o.spun = (o.spun || 0) + d; v.redraw(); };
      const up = () => { o.held = false; stage.classList.remove('held'); stage.removeEventListener('pointermove', drag); stage.removeEventListener('pointerup', up); stage.removeEventListener('pointercancel', up); };
      stage.addEventListener('pointermove', drag); stage.addEventListener('pointerup', up); stage.addEventListener('pointercancel', up);
    };
    stage.onkeydown = (e) => { const o = my.v && my.v.list.find((n) => n.spot.person); if (!o || !/^Arrow(Left|Right)$/.test(e.key)) return; e.preventDefault(); e.stopPropagation(); o.turn += e.key === 'ArrowLeft' ? -0.2 : 0.2; if (my.v.pose === 'throne') o.turn = Math.max(-0.6, Math.min(0.6, o.turn)); my.v.redraw(); };
    const poses = h('div.seg.cposes', { role: 'group', 'aria-label': 'Pose', hidden: true }, MOVES.map(([k, name]) => h('button', { type: 'button', 'aria-pressed': String(k === pose()), onclick: (e) => { U.setting('casePose', k); for (const b of poses.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); if (my.v) my.v.strike(k); } }, name)));
    const paintBacks = () => backs.replaceChildren(...BACKS.map(([k, name]) => h('button', { type: 'button', 'aria-pressed': String((stage.dataset.back || 'ivory') === k), onclick: () => { U.setting('caseBack', k); stage.dataset.back = k; paintBacks(); backs.querySelector('[aria-pressed="true"]').focus({ preventScroll: true }); paintStage(); } }, h('i', { style: { 'background-image': `url("${chrome.runtime.getURL(`art/${k}.jpg`)}")` } }), name)));
    function paintPicks() {
      const on = list(), full = on.length >= 4;
      head.replaceChildren(...[h('b', {}, `${on.length} of 4 on show`), on.length ? h('span.tly-dim.tly-num', {}, `${L.full(L.sum(on, (e) => e.worth))} value`) : null, h('span.tly-dim', {}, full ? 'Tap one to take it off.' : all.length > on.length ? 'Tap an item to add it.' : ''), Array.isArray(S.settings.caseItems) ? h('button.tly-btn', { type: 'button', onclick: () => { U.setting('caseItems', null); paintPicks(); my.el.firstChild.focus({ preventScroll: true }); paintStage(); } }, 'Show my best four') : null].filter(Boolean));
      grid.replaceChildren(...all.slice(0, 60).map((e) => { const is = on.includes(e); return h('button', { type: 'button', title: e.name, 'aria-pressed': String(is), disabled: full && !is, onclick: () => { const at = [...grid.children].findIndex((n) => n.title === e.name); U.setting('caseItems', is ? on.filter((x) => x !== e).map(key) : [...on, e].map(key)); paintPicks(); grid.children[at]?.focus({ preventScroll: true }); paintStage(); } }, U.img(e.type, e.id), h('span', {}, e.name), h('b.tly-num', {}, L.short(e.worth))); }));
      if (!all.length) grid.replaceChildren(h('p.tly-dim', {}, 'You don’t have any tradable limiteds to show yet.'));
    }
    my.el = h('div.pback', { onmousedown: (e) => { if (e.target === e.currentTarget) close(); } }, h('div.pwin.cwin', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Display case', tabindex: -1 }, h('header', {}, h('h2', {}, 'Display case'), h('button.tly-btn.sq.ghost', { type: 'button', 'aria-label': 'Close', onclick: close }, U.icon('x', 20))), h('div.cbody', {}, stage, h('div.cline', {}, poses, snap, again, hint), backs, head, grid, h('p.tly-dim', {}, 'Only you see this. It doesn’t change your Roblox profile or Roblox’s pages.'))));
    if (root.TallyFx) root.TallyFx.hold(true);
    win = my; host.append(my.el); my.el.firstChild.focus(); stage.dataset.back = back(); paintStage(); paintBacks(); paintPicks();
  }
  root.TallyCase = { open, warm, close, shelf, chosen, stand };
})(globalThis);
