/* What hangs around Tally's window in each theme: a string of glass bulbs, pumpkins and a spider, a ringed planet, blossom branches.
   Every piece is its own small canvas in the space beside the window, so nothing covers a button, and fx.js decides when they draw. */
(function (root) {
  'use strict';
  const { sin, cos, abs, min, max, PI, round } = Math, Q = PI * 2;
  const seeded = (q) => () => (q = (q * 16807) % 2147483647) / 2147483647;
  const wave = (s) => { const f = (n) => { const x = sin(n * 127.1 + s * 311.7) * 43758.5453; return x - Math.floor(x); }; return (t) => { const i = Math.floor(t), k = t - i, e = k * k * (3 - 2 * k); return f(i) * (1 - e) + f(i + 1) * e; }; }; // smooth, never repeating in step with another
  const sheet = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d')); return c; };
  const ball = (x, r, stops, cx = 0, cy = 0) => { const g = x.createRadialGradient(cx, cy, 0, cx, cy, r); stops.forEach(([p, k]) => g.addColorStop(p, k)); return g; };

  /* ---------- Christmas: a string of bulbs ---------- */
  const GLASS = [['#ff2f35', '#ffd9c9', '#5e0a0f'], ['#1fd158', '#e2ffd6', '#06401b'], ['#2f7dff', '#dcecff', '#0a2360'], ['#ffab1f', '#fff6d2', '#5e3604'], ['#ffe2ad', '#ffffff', '#5b4a2c'], ['#ff4fa3', '#ffe0f0', '#5c0f38']];
  const Z = 6; // sprites are drawn six times larger, so they stay sharp on any screen
  const glassPath = (x) => { x.beginPath(); x.moveTo(-3.3, 0); x.bezierCurveTo(-7.6, 3.6, -7, 11.4, -2.2, 16.6); x.quadraticCurveTo(0, 19.4, 2.2, 16.6); x.bezierCurveTo(7, 11.4, 7.6, 3.6, 3.3, 0); x.closePath(); };
  function bulbs() {
    const one = (f) => sheet(18 * Z, 27 * Z, (x) => { x.scale(Z, Z); x.translate(9, 6); f(x); });
    const cap = (x) => { const g = x.createLinearGradient(-3.6, 0, 3.6, 0); g.addColorStop(0, '#0c2a18'); g.addColorStop(0.35, '#3f8a5c'); g.addColorStop(0.6, '#1d5236'); g.addColorStop(1, '#071a0f'); x.fillStyle = g; x.beginPath(); x.roundRect(-3.6, -5.6, 7.2, 6.4, 1.2); x.fill(); x.strokeStyle = '#04120a99'; x.lineWidth = 0.6; for (const y of [-3.9, -2.2, -0.5]) { x.beginPath(); x.moveTo(-3.6, y); x.quadraticCurveTo(0, y + 0.9, 3.6, y); x.stroke(); } };
    return GLASS.map(([hue, hot, dark]) => ({
      // Lit: a hot core glowing out through coloured glass
      on: one((x) => { x.save(); glassPath(x); x.clip(); x.fillStyle = hue; x.fillRect(-9, -2, 18, 22); x.fillStyle = ball(x, 9, [[0, '#ffffff'], [0.22, hot], [0.6, `${hue}00`]], 0, 8.4); x.fillRect(-9, -2, 18, 22); const g = x.createLinearGradient(-7, 0, 7, 0); g.addColorStop(0, `${dark}cc`); g.addColorStop(0.25, `${dark}00`); g.addColorStop(0.75, `${dark}00`); g.addColorStop(1, `${dark}dd`); x.fillStyle = g; x.fillRect(-9, -2, 18, 22); x.restore(); cap(x); }),
      // Out: dark glass that still catches the light at its edge
      off: one((x) => { x.save(); glassPath(x); x.clip(); x.fillStyle = dark; x.fillRect(-9, -2, 18, 22); x.fillStyle = ball(x, 9, [[0, `${hue}88`], [1, `${hue}22`]], 1.5, 11); x.fillRect(-9, -2, 18, 22); x.strokeStyle = `${hot}66`; x.lineWidth = 1; glassPath(x); x.stroke(); x.restore(); cap(x); }),
      glow: sheet(128, 128, (x) => { x.translate(64, 64); x.fillStyle = ball(x, 64, [[0, `${hue}d0`], [0.18, `${hue}7a`], [0.5, `${hue}24`], [1, `${hue}00`]]); x.fillRect(-64, -64, 128, 128); }),
    }));
  }
  let glass = null, shine = null;
  function lights(w, h) {
    glass ??= bulbs(); shine ??= sheet(32, 64, (x) => { x.translate(16, 32); x.scale(1, 2); x.fillStyle = ball(x, 15, [[0, '#fffffff2'], [0.45, '#ffffff70'], [1, '#ffffff00']]); x.fillRect(-16, -16, 32, 32); });
    const rnd = seeded(2412), wires = [], list = [];
    // Two wires: a smaller one further back, then the near one. Pegs, droop and gaps are all uneven, like lights someone hung by hand.
    for (const [far, k] of [[1, 0.8], [0, 1.24]]) {
      const pegs = [-14 - rnd() * 60]; while (pegs[pegs.length - 1] < w + 10) pegs.push(pegs[pegs.length - 1] + (far ? 150 : 130) + rnd() * (far ? 190 : 210));
      const drops = pegs.slice(1).map((x, i) => ((x - pegs[i]) / 340) * (17 + rnd() * 11) * (far ? 0.8 : 1) + 3), wire = { pegs, drops, far, k }; wires.push(wire);
      let last = -1, x = pegs[0] + 20;
      while (x < w - 6) {
        const i = pegs.findIndex((p) => p > x) - 1, u = (x - pegs[i]) / (pegs[i + 1] - pegs[i]);
        if (u > 0.05 && u < 0.95 && x > 6) { let c; do c = Math.floor(rnd() * GLASS.length); while (c === last); last = c; list.push({ x, i, u, wire, c, k: k * (0.84 + rnd() * 0.3), lead: rnd() * (far ? 2 : 5), rest: (rnd() - 0.5) * 0.34, a: 0, va: 0, b: 0, vb: 0, n: wave(rnd() * 99), m: wave(rnd() * 99), rate: 0.28 + rnd() * 0.75, kind: rnd(), yaw: rnd() * Q, f: 5.2 + rnd() * 2.6 }); }
        x += (far ? 42 : 37) * (0.7 + rnd() * 1.05);
      }
    }
    const push = { x: -1e4, y: 0, v: 0, at: 0 };
    return {
      hz: 30,
      push(x, y, v) { Object.assign(push, { x, y, v }); for (const b of list) { const d = abs(b.x - x); if (d < 46 && y > -14 && y < 58) { const p = (1 - d / 46) * max(-26, min(26, v)); b.va += p * 0.2; b.vb += abs(p) * 0.13; } } },
      draw(x, t, dt) {
        const sag = (wr, i, u) => 3 + wr.drops[i] * 4 * u * (1 - u);
        for (const wr of wires) {
          x.lineWidth = wr.far ? 1.1 : 1.8; x.strokeStyle = wr.far ? '#1d4a31' : '#2b6644'; x.beginPath();
          wr.pegs.slice(1).forEach((p, i) => { const a = wr.pegs[i]; x.moveTo(a, 3); x.quadraticCurveTo((a + p) / 2, 3 + wr.drops[i] * 2, p, 3); }); x.stroke();
          if (!wr.far) { x.lineWidth = 0.6; x.strokeStyle = '#8fd0a899'; x.translate(-0.4, -0.5); x.stroke(); x.translate(0.4, 0.5); }
          for (const b of list) {
            if (b.wire !== wr) continue;
            // It swings two ways: side to side, and toward you, which shows as the bulb getting shorter and nearer.
            const breeze = (b.m(t * 0.35 + b.x * 0.002) - 0.5) * 1.5; b.va += (-b.f * b.f * b.a - 1.5 * b.va + breeze * 5) * dt; b.a += b.va * dt; b.vb += (-b.f * b.f * 0.8 * b.b - 1.5 * b.vb + (b.n(t * 0.3 + 40) - 0.5) * 6) * dt; b.b += b.vb * dt;
            b.a = max(-1.1, min(1.1, b.a)); b.b = max(-0.9, min(0.9, b.b));
            // Each one fades in its own time. Some mostly stay lit, a few flicker.
            const n = b.n(t * b.rate), lit = b.kind < 0.45 ? 0.62 + 0.38 * n : b.kind < 0.88 ? max(0, min(1, (n - 0.24) * 2.1)) : n > 0.42 ? 0.7 + 0.3 * sin(t * 9 + b.yaw) : 0.05;
            const y = sag(wr, b.i, b.u), near = 1 + 0.22 * sin(b.b), s = b.k * near, tilt = b.rest + b.a, short = cos(b.b * 0.9);
            x.save(); x.translate(b.x, y); x.rotate(tilt);
            x.strokeStyle = '#2b6644'; x.lineWidth = 1.4 * b.k; x.beginPath(); x.moveTo(0, 0); x.lineTo(0, b.lead + 1); x.stroke(); x.translate(0, b.lead + 5 * s);
            const g = glass[b.c], dim = wr.far ? 0.72 : 1;
            if (lit > 0.03) { const r = (46 + 12 * lit) * s; x.globalCompositeOperation = 'lighter'; x.globalAlpha = lit * 0.8 * dim; x.drawImage(g.glow, -r / 2, 8 * s * short - r / 2, r, r); x.globalCompositeOperation = 'source-over'; }
            const W = 18 * s, H = 27 * s * short; x.globalAlpha = 1; x.drawImage(g.off, -W / 2, -6 * s * short, W, H); if (lit > 0.02) { x.globalAlpha = lit; x.drawImage(g.on, -W / 2, -6 * s * short, W, H); }
            // The window's light on the glass slides round as the bulb turns.
            const turn = sin(b.yaw + b.a * 2.4 + t * 0.12); x.globalAlpha = (0.75 - 0.2 * lit) * dim; x.drawImage(shine, (-2.6 + turn * 1.9) * s - 1.7 * s, 2.4 * s * short, 3.4 * s, 7.6 * s * short); x.globalAlpha = 0.35 * dim; x.drawImage(shine, (3.6 + turn) * s, 7 * s * short, 1.8 * s, 6 * s * short);
            x.restore();
          }
        }
        x.globalAlpha = 1;
      },
    };
  }

  /* ---------- Halloween: a carved pumpkin with a candle in it, a spider on its thread, a web in the corner ---------- */
  const carve = (x) => { // pumpkin face in a box from -50 to 50
    x.beginPath(); x.moveTo(-31, -8); x.lineTo(-17, -26); x.lineTo(-8, -6); x.closePath(); x.moveTo(31, -8); x.lineTo(17, -26); x.lineTo(8, -6); x.closePath(); x.moveTo(-5, 4); x.lineTo(0, -5); x.lineTo(5, 4); x.closePath();
    x.moveTo(-34, 7); x.quadraticCurveTo(-20, 17, -15, 15); x.lineTo(-12, 9.5); x.lineTo(-6, 17); x.quadraticCurveTo(3, 18, 8, 16.5); x.lineTo(12, 10); x.lineTo(17, 15); x.quadraticCurveTo(26, 13, 34, 7); x.quadraticCurveTo(28, 27, 13, 30.5); x.lineTo(9, 24.5); x.lineTo(4, 32); x.quadraticCurveTo(-6, 32, -10, 31); x.lineTo(-14, 25); x.lineTo(-18, 28); x.quadraticCurveTo(-30, 21, -34, 7); x.closePath();
  };
  function pumpkin(w, h, flip) {
    const k = w / 130, s = 3, make = (f) => sheet(w * s, h * s, (x) => { x.scale(s * k, s * k); x.translate(65, 78); if (flip) x.scale(-1, 1); f(x); });
    const body = make((x) => {
      x.fillStyle = ball(x, 60, [[0, '#000b'], [1, '#0000']], 0, 0); x.save(); x.translate(0, 38); x.scale(1, 0.16); x.fillRect(-64, -64, 128, 128); x.restore();
      for (const [cx, rx, a, b, c] of [[-31, 21, '#a13d05', '#d9620e', '#4d1802'], [31, 21, '#8f3303', '#b84c08', '#3a1101'], [-18, 23, '#c9530a', '#f5861f', '#6b2403'], [18, 23, '#b34507', '#e0700f', '#521a02'], [0, 23, '#d9620e', '#ff9b33', '#7a2c04']]) { const g = x.createRadialGradient(cx - rx * 0.35, -20, 2, cx, 4, 52); g.addColorStop(0, b); g.addColorStop(0.5, a); g.addColorStop(1, c); x.fillStyle = g; x.beginPath(); x.ellipse(cx, 2, rx, 38, 0, 0, Q); x.fill(); x.strokeStyle = '#3a110155'; x.lineWidth = 1.2; x.stroke(); }
      const st = x.createLinearGradient(-8, 0, 9, 0); st.addColorStop(0, '#7a8a3a'); st.addColorStop(0.5, '#4d5a22'); st.addColorStop(1, '#262e0e'); x.fillStyle = st; x.beginPath(); x.moveTo(-8, -32); x.quadraticCurveTo(-5, -48, -13, -58); x.lineTo(-2, -61); x.quadraticCurveTo(5, -48, 9, -32); x.quadraticCurveTo(0, -27, -8, -32); x.fill();
      x.save(); x.translate(0, 2); x.fillStyle = '#2b0d01'; carve(x); x.fill(); x.restore();
    });
    const face = make((x) => { x.translate(0, 2); carve(x); x.save(); x.clip(); x.fillStyle = ball(x, 44, [[0, '#fffbd8'], [0.35, '#ffd34d'], [0.75, '#ff8a12'], [1, '#d14b00']], 0, 14); x.fillRect(-60, -60, 120, 120); x.restore(); x.lineWidth = 1.6; x.strokeStyle = '#ffb44799'; carve(x); x.stroke(); });
    const halo = sheet(160, 160, (x) => { x.translate(80, 80); x.fillStyle = ball(x, 80, [[0, '#ff9a2ea0'], [0.4, '#ff7a1040'], [1, '#ff6a0000']]); x.fillRect(-80, -80, 160, 160); }), n = wave(flip ? 5 : 3), m = wave(17);
    return { hz: 15, draw(x, t) { const f = 0.62 + 0.38 * n(t * 6.5) * (0.75 + 0.25 * m(t * 1.7)); x.globalAlpha = f * 0.9; const r = w * 1.05; x.drawImage(halo, w / 2 - r / 2, h * 0.62 - r / 2, r, r); x.globalAlpha = 1; x.drawImage(body, 0, 0, w, h); x.globalAlpha = f; x.drawImage(face, 0, 0, w, h); x.globalAlpha = 1; } };
  }
  function spider(w, h) {
    let a = 0.12, va = 0; const n = wave(8), m = wave(21), cx = w / 2;
    return {
      hz: 30, push(x, y, v) { if (abs(x - cx) < w && y < h) va += max(-20, min(20, v)) * 0.035; },
      draw(x, t, dt) {
        const len = h * (0.34 + 0.42 * n(t * 0.11)), k = 1 + w / 260; va += (-5.5 * a - 0.45 * va + (m(t * 0.4) - 0.5) * 0.9) * dt; a = max(-0.4, min(0.4, a + va * dt));
        x.save(); x.translate(cx, 0); x.rotate(a * 0.35); x.strokeStyle = '#d9cfe6b0'; x.lineWidth = 0.9; x.beginPath(); x.moveTo(0, 0); x.lineTo(0, len); x.stroke(); x.translate(0, len); x.rotate(a * 0.8 + sin(t * 0.9) * 0.05); x.scale(k, k);
        x.lineCap = 'round'; x.strokeStyle = '#120b18'; x.lineWidth = 1.9;
        for (const side of [-1, 1]) for (let i = 0; i < 4; i++) { const q = sin(t * (2.2 + i * 0.3) + i * 1.7 + side) * 1.3, y = -2 + i * 2.6; x.beginPath(); x.moveTo(side * 3, y + 3); x.quadraticCurveTo(side * (11 + i), y - 9 + i * 5 + q, side * (15 - i * 0.6), y + (i < 2 ? -9 : 9) + i * 2 + q); x.stroke(); }
        x.fillStyle = ball(x, 10, [[0, '#5b4470'], [0.5, '#2c1d3a'], [1, '#0f0916']], -2.4, 6.5); x.beginPath(); x.ellipse(0, 9, 7, 8.6, 0, 0, Q); x.fill(); x.fillStyle = ball(x, 6, [[0, '#4c3860'], [1, '#150d1e']], -1.4, -1.5); x.beginPath(); x.arc(0, 0, 4.7, 0, Q); x.fill();
        x.fillStyle = '#ff8a1f'; x.beginPath(); x.moveTo(-2, 6.5); x.lineTo(2, 6.5); x.lineTo(0, 9.4); x.lineTo(2, 12.4); x.lineTo(-2, 12.4); x.lineTo(0, 9.4); x.fill(); x.fillStyle = '#ffcf6b'; for (const e of [-1.7, 1.7]) { x.beginPath(); x.arc(e, 2, 1, 0, Q); x.fill(); } x.restore();
      },
    };
  }
  function web(w, h) {
    return { hz: 0, draw(x) { x.strokeStyle = '#d9cfe666'; x.lineWidth = 1; const n = 7, R = [0.2, 0.36, 0.53, 0.72, 0.92], at = (i, r) => { const a = (i / (n - 1)) * PI / 2, l = (i % 2 ? 0.94 : 1.04) * r; return [cos(a) * w * l, sin(a) * h * l]; }; x.beginPath(); for (let i = 0; i < n; i++) { x.moveTo(0, 0); x.lineTo(...at(i, 1)); } for (const r of R) for (let i = 0; i < n - 1; i++) { const p = at(i, r), q = at(i + 1, r); x.moveTo(...p); x.quadraticCurveTo((p[0] + q[0]) * 0.43, (p[1] + q[1]) * 0.43, ...q); } x.stroke(); } };
  }

  /* ---------- Midnight: a ringed planet turning behind the window, and its moon ---------- */
  function planet(w, h) {
    const R = w * 0.27, TW = 512, TH = 160, rnd = seeded(77), COL = 46, face = Array.from({ length: COL + 1 }, (_, i) => -PI / 2 + (i / COL) * PI);
    const skin = sheet(TW * 2, TH, (x) => {
      const tones = ['#2b3f8f', '#4a63c4', '#7d8fe0', '#5b6fcf', '#33489c', '#8aa0ee', '#4257b4', '#24357d', '#3b52ab'], lines = Array.from({ length: 34 }, () => [rnd(), rnd() * 6, 1 + Math.floor(rnd() * 3), rnd()]);
      for (let px = 0; px < TW; px += 2) { let y = 0; tones.forEach((c, i) => { const y1 = ((i + 1) / tones.length) * TH + sin((px / TW) * Q * (1 + (i % 3)) + i * 2) * 3.2; x.fillStyle = c; x.fillRect(px, y - 1, 2, y1 - y + 2); y = y1; }); }
      for (const [y, p, f, a] of lines) { x.strokeStyle = a > 0.5 ? '#c3d0ff2e' : '#0f1a4a3a'; x.lineWidth = 1 + a * 4; x.beginPath(); for (let px = 0; px <= TW; px += 8) x.lineTo(px, y * TH + sin((px / TW) * Q * f + p) * 4); x.stroke(); }
      x.fillStyle = '#b9c5ff66'; x.beginPath(); x.ellipse(170, 100, 26, 10, 0, 0, Q); x.fill(); x.fillStyle = '#e3e9ff55'; x.beginPath(); x.ellipse(170, 100, 15, 5, 0, 0, Q); x.fill(); x.drawImage(x.canvas, 0, 0, TW, TH, TW, 0, TW, TH);
    });
    const dark = sheet(256, 256, (x) => { x.translate(128, 128); x.beginPath(); x.arc(0, 0, 127, 0, Q); x.clip(); const g = x.createRadialGradient(-62, -58, 10, -18, -16, 168); g.addColorStop(0, '#dfe7ff55'); g.addColorStop(0.28, '#0a103000'); g.addColorStop(0.62, '#060a22b0'); g.addColorStop(1, '#03050ff5'); x.fillStyle = g; x.fillRect(-128, -128, 256, 256); x.fillStyle = ball(x, 128, [[0, '#8fb0ff00'], [0.88, '#8fb0ff00'], [1, '#a9c2ff66']]); x.fillRect(-128, -128, 256, 256); });
    const air = sheet(256, 256, (x) => { x.translate(128, 128); x.fillStyle = ball(x, 128, [[0, '#7f9dff00'], [0.6, '#7f9dff55'], [1, '#7f9dff00']]); x.fillRect(-128, -128, 256, 256); });
    const ring = (x, from) => { for (const [r, l, c] of [[1.42, 0.1, '#8d9cde66'], [1.58, 0.15, '#c7d1ffa8'], [1.76, 0.12, '#97a6e680'], [1.93, 0.07, '#dfe5ff70']]) { x.strokeStyle = c; x.lineWidth = l * R; x.beginPath(); x.ellipse(0, 0, r * R, r * R * 0.27, 0, from, from + PI); x.stroke(); } };
    const moon = (x, m) => { const mx = cos(m) * R * 2.16, my = sin(m) * R * 0.6, k = 1 + 0.2 * sin(m); x.fillStyle = ball(x, 13 * k, [[0, '#f4f6ff'], [0.55, '#a7b1d6'], [1, '#2b3358']], mx - 3, my - 3); x.beginPath(); x.arc(mx, my, R * 0.1 * k, 0, Q); x.fill(); };
    return {
      hz: 15,
      draw(x, t) {
        const spin = (t * 7) % TW, m = t * 0.16; x.save(); x.translate(w / 2, h / 2); x.rotate(-0.36); x.drawImage(air, -R * 1.5, -R * 1.5, R * 3, R * 3);
        if (sin(m) < 0) moon(x, m); ring(x, PI);
        x.save(); x.beginPath(); x.arc(0, 0, R, 0, Q); x.clip();
        for (let i = 0; i < COL; i++) { const a = sin(face[i]) * R, b = sin(face[i + 1]) * R; x.drawImage(skin, spin + ((face[i] + PI / 2) / Q) * TW, 0, TW / 2 / COL, TH, a, -R, b - a + 0.8, R * 2); }
        x.restore(); x.save(); x.rotate(0.36); x.drawImage(dark, -R - 0.5, -R - 0.5, R * 2 + 1, R * 2 + 1); x.restore();
        ring(x, 0); if (sin(m) >= 0) moon(x, m); x.restore();
      },
    };
  }

  /* ---------- Sakura: blossom on a branch. Drawn once, then only leaned by the breeze. ---------- */
  function branch(w, h, flip) {
    const rnd = seeded(flip ? 91 : 34);
    return {
      hz: 0, sway: true,
      draw(x) {
        if (flip) { x.translate(w, h); x.scale(-1, -1); }
        const spots = [], limb = (px, py, a, len, wd, d) => { const steps = 9; let X = px, Y = py; for (let i = 0; i < steps; i++) { const nx = X + cos(a) * len / steps, ny = Y + sin(a) * len / steps, g = x.createLinearGradient(X - wd, Y, X + wd, Y); g.addColorStop(0, '#8a6152'); g.addColorStop(0.5, '#5b3a30'); g.addColorStop(1, '#331d18'); x.strokeStyle = g; x.lineWidth = max(1, wd * (1 - i / steps * 0.7)); x.lineCap = 'round'; x.beginPath(); x.moveTo(X, Y); x.lineTo(nx, ny); x.stroke(); X = nx; Y = ny; a += (rnd() - 0.5) * 0.34; if (d && i > 0 && rnd() < 0.55) limb(X, Y, a + (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.5), len * (0.25 + rnd() * 0.22), wd * 0.5, d - 1); if (d < 2 || i > 2) spots.push([X + (rnd() - 0.5) * 16, Y + (rnd() - 0.5) * 16]); } };
        limb(-4, h * 0.02, 1.18, h * 0.84, 9, 2);
        const bloom = (r) => { const turn = rnd() * Q, lean = 0.62 + rnd() * 0.38; x.rotate(turn); x.scale(1, lean); for (let i = 0; i < 5; i++) { x.rotate(Q / 5); const g = x.createLinearGradient(0, 0, 0, -r); g.addColorStop(0, '#e86f9d'); g.addColorStop(0.45, '#f9b3cb'); g.addColorStop(1, '#fff1f6'); x.fillStyle = g; x.beginPath(); x.moveTo(0, 0); x.bezierCurveTo(-r * 0.62, -r * 0.35, -r * 0.5, -r, -r * 0.12, -r); x.lineTo(0, -r * 0.86); x.lineTo(r * 0.12, -r); x.bezierCurveTo(r * 0.5, -r, r * 0.62, -r * 0.35, 0, 0); x.fill(); x.strokeStyle = '#d9628f33'; x.lineWidth = 0.6; x.stroke(); } x.fillStyle = '#c2386b'; for (let i = 0; i < 7; i++) { const a = rnd() * Q, l = r * (0.16 + rnd() * 0.24); x.beginPath(); x.arc(cos(a) * l, sin(a) * l, 0.9, 0, Q); x.fill(); } x.fillStyle = '#ffd873'; x.beginPath(); x.arc(0, 0, 1.6, 0, Q); x.fill(); };
        for (const [i, [px, py]] of spots.entries()) { if (rnd() < 0.3) continue; x.save(); x.translate(px, py); x.shadowColor = '#5b1f3844'; x.shadowBlur = 4; x.shadowOffsetY = 2; bloom(i % 5 ? 7 + rnd() * 4 : 11 + rnd() * 3); x.restore(); }
      },
    };
  }

  /* ---------- Where each piece goes ---------- */
  /* d: the window's place on screen. Only the room around it is used. `front` pieces hang over the header's gap. */
  function plan(theme, d) {
    const W = innerWidth, H = innerHeight, side = min(d.left, W - d.right), out = [];
    if (theme === 'christmas') { const top = d.gap.top; if (d.gap.height > 8) out.push({ make: lights, x: d.left, y: top - 3, w: d.width, h: 100, front: true }); }
    if (theme === 'halloween') {
      if (side >= 56) { const p = min(190, side * 1.02); out.push({ make: pumpkin, x: max(0, (d.left - p) / 2), y: H - p - 2, w: p, h: p }); const q = p * 0.74; out.push({ make: pumpkin, x: W - q - max(0, (W - d.right - q) / 2.6), y: H - q - 2, w: q, h: q, arg: true }); out.push({ make: spider, x: d.right + (W - d.right) / 2 - min(120, side) / 2, y: 0, w: min(120, side), h: min(420, H * 0.55) }); }
      const n = max(70, min(210, side * 1.5)); out.push({ make: web, x: 0, y: 0, w: n, h: n });
    }
    if (theme === 'midnight') { const p = max(300, min(620, side * 1.6 + 260)); out.push({ make: planet, x: d.right - p * 0.5 + min(60, side * 0.35), y: d.top - p * 0.5 + 34, w: p, h: p }); }
    if (theme === 'sakura' && side >= 34) { const w = min(420, side + 90); out.push({ make: branch, x: -6, y: -8, w, h: min(H * 0.8, 780) }); out.push({ make: branch, x: W - w * 0.86 + 6, y: H - min(H * 0.5, 460) + 8, w: w * 0.86, h: min(H * 0.5, 460), arg: true }); }
    return out;
  }

  let parts = [], on = null, last = null, sig = '';
  function clear() { for (const p of parts) p.node.remove(); parts = []; on = null; sig = ''; }
  /* Builds the pieces for a theme, once, and again only when the window moves. */
  function set(shade, theme, soft) {
    const desk = shade.querySelector('.desk'), r = desk.getBoundingClientRect(); if (!r.width) return;
    const z = Number(getComputedStyle(desk).getPropertyValue('--z')) || 1, head = shade.querySelector('.top').getBoundingClientRect(), main = shade.querySelector('main').getBoundingClientRect();
    const d = { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, z, gap: { top: head.bottom, height: main.top - head.bottom } }, now = [theme, soft, ...[r.left, r.top, r.width, r.height, head.bottom, innerWidth, innerHeight].map(round)].join();
    if (now === sig) return; clear(); sig = now; on = theme;
    const dpr = soft ? 1 : min(1.5, devicePixelRatio || 1);
    for (const p of plan(theme, d)) {
      const node = document.createElement('canvas'), k = p.front ? dpr : min(dpr, 1.25); node.className = `decor${p.front ? ' front' : ''}`; node.setAttribute('aria-hidden', 'true'); node.width = round(p.w * k); node.height = round(p.h * k);
      Object.assign(node.style, { left: `${p.x}px`, top: `${p.y}px`, width: `${p.w}px`, height: `${p.h}px` });
      const art = p.make(p.w, p.h, p.arg), x = node.getContext('2d', { willReadFrequently: soft }); if (art.sway) node.classList.add(p.arg ? 'sway2' : 'sway');
      p.front ? shade.append(node) : shade.insertBefore(node, shade.firstChild); parts.push({ left: p.x, y: p.y, node, art, x, k, at: -1 });
    }
    draw(40, true);
  }
  function draw(t, all, slower = 1) {
    for (const p of parts) {
      if (!all && (!p.art.hz || (p.at >= 0 && t >= p.at && t - p.at < slower / p.art.hz - 0.004))) continue;
      const dt = p.at < 0 || t < p.at ? 0 : min(0.05, t - p.at); p.at = t; p.x.setTransform(1, 0, 0, 1, 0, 0); p.x.clearRect(0, 0, p.node.width, p.node.height); p.x.setTransform(p.k, 0, 0, p.k, 0, 0); p.art.draw(p.x, t, dt);
    }
  }
  /* The pointer brushing past sets things swinging. */
  function point(e) { const v = last ? e.clientX - last : 0; last = e.clientX; if (!v || e.pointerType === 'touch') return; for (const p of parts) p.art.push?.(e.clientX - p.left, e.clientY - p.y, v); }
  root.TallyDecor = { set, clear, draw, point, get parts() { return parts.length; }, get theme() { return on; } };
})(globalThis);
