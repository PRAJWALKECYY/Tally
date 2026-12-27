/* The 3D viewer behind the display case. It puts Roblox's own model of your avatar into a throne room, gives it a simple skeleton so it can sit, stand, wave or float,
   and adds the fire, fog and weather. Every room is a picture with a depth map, so shadows, fog and the camera all follow its real shape.
   It stops drawing when the window is closed, hidden or scrolled away. On a slow computer it draws less often rather than less sharply. */
(function (root) {
  'use strict';
  /* The rooms were made with this camera: 12 back, eye at 1.7. Where z is 0 the picture is 12.6 wide and 5.25 tall, centred .35 above the eye. */
  const EYE = [0, 1.7, 12], WIDE = 12.6, HIGH = 5.25, UP = 0.35, FLOOR = 0.6;
  /* A point in the room to a place on the still picture, in %. */
  const place = (x, y, z) => { const k = 12 / (12 - z); return [50 + (x * k / WIDE) * 100, 50 - (((y - EYE[1]) * k - UP) / HIGH) * 100, k]; };

  function readMtl(text) {
    const out = {}; let m = null;
    for (const line of String(text).split('\n')) { const [k, ...v] = line.trim().split(/\s+/); if (k === 'newmtl') m = out[v.join(' ')] = { map: null, color: [0.8, 0.8, 0.8] }; else if (m && k === 'map_Kd') m.map = v[v.length - 1]; else if (m && k === 'Kd') m.color = v.slice(0, 3).map(Number); }
    return out;
  }
  /* The text model into one list of corners (place, normal, picture position), with a range for each material. */
  const run = (g) => { let r; do r = g.next(); while (!r.done); return r.value; };
  /* The same work in slices of a few milliseconds, so the page never freezes while a model is read. */
  const pause = () => (root.scheduler && root.scheduler.yield ? root.scheduler.yield() : new Promise((r) => setTimeout(r)));
  const calmly = async (g) => { let until = performance.now() + 6; for (;;) { const r = g.next(); if (r.done) return r.value; if (performance.now() > until) { await pause(); until = performance.now() + 6; } } };
  const readObj = (text) => run(reading(text));
  function* reading(text) {
    let lines = 0;
    const P = [], T = [], N = [], groups = []; let cur = null;
    const use = (mtl) => { cur = groups.find((g) => g.mtl === mtl); if (!cur) groups.push(cur = { mtl, d: [] }); };
    for (const line of String(text).split('\n')) {
      if (++lines % 500 === 0) yield;
      const c = line.charCodeAt(0);
      if (c === 118) { const s = line.trim().split(/\s+/); if (s[0] === 'v') P.push(+s[1], +s[2], +s[3]); else if (s[0] === 'vt') T.push(+s[1], +s[2]); else if (s[0] === 'vn') N.push(+s[1], +s[2], +s[3]); }
      else if (c === 117 && line.startsWith('usemtl')) use(line.slice(6).trim());
      else if (c === 102 && line[1] === ' ') {
        if (!cur) use('');
        const f = line.trim().split(/\s+/).slice(1).map((q) => { const [a, b, n] = q.split('/').map(Number); return [a < 0 ? P.length / 3 + a : a - 1, b ? (b < 0 ? T.length / 2 + b : b - 1) : -1, n ? (n < 0 ? N.length / 3 + n : n - 1) : -1]; });
        for (let i = 1; i + 1 < f.length; i++) {
          const tri = [f[0], f[i], f[i + 1]], at = tri.map(([a]) => [P[a * 3], P[a * 3 + 1], P[a * 3 + 2]]);
          if (at.some((q) => !(Number.isFinite(q[0]) && Number.isFinite(q[1]) && Number.isFinite(q[2])))) continue;
          let flat = null;
          tri.forEach(([, b, n], j) => {
            if (n * 3 + 2 >= N.length) n = -1;
            if (n < 0 && !flat) { const u = at[1].map((q, k) => q - at[0][k]), v = at[2].map((q, k) => q - at[0][k]); flat = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; }
            cur.d.push(...at[j], ...(n < 0 ? flat : [N[n * 3], N[n * 3 + 1], N[n * 3 + 2]]), b < 0 ? 0 : T[b * 2] || 0, b < 0 ? 0 : T[b * 2 + 1] || 0);
          });
        }
      }
    }
    const parts = []; let n = 0; for (const g of groups) if (g.d.length) { parts.push({ mtl: g.mtl, at: n, count: g.d.length / 8 }); n += g.d.length / 8; }
    const data = new Float32Array(n * 8); for (const [i, g] of groups.filter((q) => q.d.length).entries()) data.set(g.d, parts[i].at * 8);
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < data.length; i += 8) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], data[i + k]); max[k] = Math.max(max[k], data[i + k]); }
    return n ? { data, parts, min, max } : null;
  }
  /* A flat picture as a model, for anything Roblox has no 3D model of. `box` is the part of the picture that isn't empty. */
  function card(bmp, box) {
    const [l, t, r, b] = box, w = Math.max(0.05, r - l), h = Math.max(0.05, b - t), q = [[-w / 2, 0, l, 1 - b], [w / 2, 0, r, 1 - b], [w / 2, h, r, 1 - t], [-w / 2, 0, l, 1 - b], [w / 2, h, r, 1 - t], [-w / 2, h, l, 1 - t]];
    return { m: { data: new Float32Array(q.flatMap(([x, y, u, v]) => [x, y, 0, 0, 0.25, 1, u, v])), parts: [{ mtl: 'card', at: 0, count: 6 }], min: [-w / 2, 0, -0.02], max: [w / 2, h, 0.02] }, mats: { card: { map: 'card', color: [1, 1, 1] } }, pics: new Map([['card', bmp]]), dir: null, card: true };
  }
  /* How big to draw an item and how to turn it: to the side Roblox photographs. */
  function fit(m, dir, spot) {
    const w = m.max[0] - m.min[0], h = m.max[1] - m.min[1], d = m.max[2] - m.min[2], face = spot.person ? Math.PI : dir && Number.isFinite(dir.x) && Number.isFinite(dir.z) ? -Math.atan2(dir.x, dir.z) : 0;
    const c = Math.abs(Math.cos(face)), s = Math.abs(Math.sin(face)), across = w * c + d * s;
    /* Swords, staffs and other long things lean over, so they fill the space instead of standing there as a thin line. */
    const tip = spot.lean && h > across * 2.4 ? -0.72 : 0, tc = Math.cos(tip), ts = Math.abs(Math.sin(tip)), W = across * tc + h * ts, H = across * ts + h * tc;
    return { face, tip, high: H, scale: Math.min(spot.w / Math.max(W, 0.01), spot.h / Math.max(H, 0.01), (spot.deep || 99) / Math.max(w * s + d * c, 0.01)), mid: [(m.min[0] + m.max[0]) / 2, m.min[1], (m.min[2] + m.max[2]) / 2], tall: h };
  }

  /* ---------- Maths ---------- */
  const { sin, cos, min, max, abs, PI, hypot } = Math, clamp = (x, a, b) => min(b, max(a, x)), mix = (a, b, k) => a + (b - a) * k, ease = (a, b, x) => { const k = clamp((x - a) / (b - a || 1e-6), 0, 1); return k * k * (3 - 2 * k); };
  const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
  const box3 = (l, r, b, t, n, f) => new Float32Array([2 / (r - l), 0, 0, 0, 0, 2 / (t - b), 0, 0, 0, 0, -2 / (f - n), 0, -(r + l) / (r - l), -(t + b) / (t - b), -(f + n) / (f - n), 1]);
  const norm = (a) => { const l = hypot(...a) || 1; return a.map((q) => q / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const lookAt = (e, c, up) => { const z = norm(sub(e, c)), x = norm(cross(up, z)), y = cross(z, x); return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]); };
  const spin = (ax, a) => { const [x, y, z] = ax, c = cos(a), s = sin(a), t = 1 - c; return new Float32Array([t * x * x + c, t * x * y + s * z, t * x * z - s * y, 0, t * x * y - s * z, t * y * y + c, t * y * z + s * x, 0, t * x * z + s * y, t * y * z - s * x, t * z * z + c, 0, 0, 0, 0, 1]); };
  const slide = (x, y, z) => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
  /* The shortest turn from one direction to another. */
  const swing = (a, b) => { const u = norm(a), v = norm(b), d = dot(u, v), c = cross(u, v); return d < -0.9999 ? spin([1, 0, 0], PI) : hypot(...c) < 1e-5 ? spin([1, 0, 0], 0) : spin(norm(c), Math.acos(clamp(d, -1, 1))); };
  const about = (p, r) => mul(slide(...p), mul(r, slide(-p[0], -p[1], -p[2]))), hit = (m, p) => [0, 1, 2].map((i) => m[i] * p[0] + m[4 + i] * p[1] + m[8 + i] * p[2] + m[12 + i]), aim = (m, p) => [0, 1, 2].map((i) => m[i] * p[0] + m[4 + i] * p[1] + m[8 + i] * p[2]);
  const lin = (h) => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2);

  /* ---------- A skeleton for any avatar ----------
     Roblox sends one still model with no bones. The loose pieces are sorted into head, body, arms and legs by where they are, and the limbs get an elbow and a knee.
     Bones: 0 body, 1 head, then upper and lower: 2 3 one arm, 4 5 the other, 6 7 one leg, 8 9 the other. */
  const rig = (m) => run(rigging(m));
  function* rigging(m) {
    const D = m.data, n = D.length / 8, own = new Int32Array(n), P = (i) => [D[i * 8], D[i * 8 + 1], D[i * 8 + 2]], up = Int32Array.from({ length: n }, (_, i) => i), top = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
    for (const p of m.parts) {
      /* Two triangles belong together when they share an edge that isn't taken yet. Square legs that only touch share corners and edges too, but each of theirs is already taken by its own leg. */
      const seen = new Map(), id = new Int32Array(p.count), open = new Map(); for (let i = p.at; i < p.at + p.count; i++) { const k = `${Math.round(D[i * 8] * 500)},${Math.round(D[i * 8 + 1] * 500)},${Math.round(D[i * 8 + 2] * 500)}`; if (i % 1500 === 0) yield; if (!seen.has(k)) seen.set(k, seen.size); id[i - p.at] = seen.get(k); }
      for (let i = p.at; i < p.at + p.count; i += 3) {
        if (i % 1500 === 0) yield; up[top(i + 1)] = top(i); up[top(i + 2)] = top(i);
        for (let e = 0; e < 3; e++) { const a = id[i - p.at + e], b = id[i - p.at + (e + 1) % 3]; if (a === b) continue; const k = min(a, b) * n + max(a, b); if (open.has(k)) { up[top(i)] = top(open.get(k)); open.delete(k); } else open.set(k, i); }
      }
    }
    const span = (l) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const i of l) for (let k = 0; k < 3; k++) { lo[k] = min(lo[k], D[i * 8 + k]); hi[k] = max(hi[k], D[i * 8 + k]); } return { l, lo, hi, c: lo.map((q, k) => (q + hi[k]) / 2), s: lo.map((q, k) => hi[k] - q) }; };
    yield; const by = new Map(), named = m.parts.some((p) => /^Player/i.test(p.mtl)), skin = [], worn = [];
    for (const p of m.parts) { const body = !named || /^Player/i.test(p.mtl); if (!body) { worn.push(span(Array.from({ length: p.count }, (_, i) => p.at + i))); continue; } for (let i = p.at; i < p.at + p.count; i++) { const k = top(i); by.has(k) ? by.get(k).push(i) : by.set(k, [i]); } }
    for (const l of by.values()) skin.push(span(l));
    yield; const all = span(skin.flatMap((c) => c.l)), [W, H] = all.s, y0 = all.lo[1]; if (!(H > 0.5) || H / max(W, 0.01) < 0.6) return null;
    const trunk = skin.filter((c) => abs(c.c[0] - all.c[0]) < W * 0.12 && (c.s[1] > H * 0.08 || c.s[0] > W * 0.3) && c.c[1] - y0 > H * 0.33 && c.c[1] - y0 < H * 0.75), t = trunk.length ? span(trunk.flatMap((c) => c.l)) : null;
    const good = t && t.lo[1] - y0 > H * 0.22 && t.lo[1] - y0 < H * 0.6 && t.hi[1] - y0 > H * 0.6 && t.s[0] < W * 0.8;
    const hip = good ? t.lo[1] : y0 + H * 0.4, neck = good ? min(t.hi[1], y0 + H * 0.88) : y0 + H * 0.78, half = good ? t.s[0] / 2 : W * 0.26, cx = good ? t.c[0] : all.c[0], cz = good ? t.c[2] : all.c[2], deep = good ? t.s[2] / 2 : all.s[2] / 2;
    const where = new Uint8Array(n), LEG = 1, ARM = 2, HEAD = 3, FREE = 4, put = (c, k, side = 0) => { for (const i of c.l) where[i] = k + (side ? 8 : 0); }, right = (x) => x > cx;
    const limbs = [[], [], [], []];
    /* Anything that still covers both legs is cut down the middle, unless it is one piece of cloth like a skirt. */
    const whole = skin.flatMap((c) => {
      if (!good || !(c.c[1] < hip && c.lo[0] < cx - half * 0.35 && c.hi[0] > cx + half * 0.35)) return [c]; const two = [[], []]; let both = 0;
      for (let i = 0; i < c.l.length; i += 3) { const x = [0, 1, 2].map((q) => D[c.l[i + q] * 8]); if (min(...x) < cx - half * 0.15 && max(...x) > cx + half * 0.15) both++; two[(x[0] + x[1] + x[2]) / 3 > cx ? 1 : 0].push(c.l[i], c.l[i + 1], c.l[i + 2]); }
      return both * 3 > c.l.length * 0.04 || !two[0].length || !two[1].length ? [c] : two.map(span);
    });
    for (const c of whole) {
      const [x, y] = c.c; if (!good && skin.length < 3) put(c, FREE);
      else if (c.lo[1] > neck - H * 0.04 && abs(x - cx) < half * 1.2) put(c, HEAD);
      else if (abs(x - cx) > half * 0.88 && y > hip - H * 0.28 && c.hi[1] > hip - H * 0.1) { put(c, ARM, right(x)); limbs[right(x) ? 1 : 0].push(c); }
      else if (y < hip) { put(c, LEG, right(x)); limbs[right(x) ? 3 : 2].push(c); }
    }
    if (limbs[2].length === 0 || limbs[3].length === 0) for (const c of skin) if (c.lo[1] < y0 + H * 0.1) put(c, FREE);
    const legR = limbs[2].length && limbs[3].length ? min(H * 0.11, max(...[...limbs[2], ...limbs[3]].map((c) => min(c.s[0], c.s[2]) / 2))) : H * 0.09, armR = limbs[0].length && limbs[1].length ? min(H * 0.11, max(...[...limbs[0], ...limbs[1]].map((c) => min(c.s[0], c.s[2]) / 2))) : H * 0.09;
    const knee = y0 + (hip - y0) * 0.46, joint = [], arm = limbs.slice(0, 2).map((l) => (l.length ? span(l.flatMap((c) => c.l)) : null)), leg = limbs.slice(2).map((l) => (l.length ? span(l.flatMap((c) => c.l)) : null));
    /* The middle of a limb at some height. */
    const mid = (s, y, def) => { if (!s) return def; let x = 0, z = 0, k = 0; for (const i of s.l) if (abs(D[i * 8 + 1] - y) < H * 0.05) { x += D[i * 8]; z += D[i * 8 + 2]; k++; } return k > 5 ? [x / k, y, z / k] : [s.c[0], y, s.c[2]]; };
    for (const [i, sg] of [[0, -1], [1, 1]]) {
      const a = arm[i], hi = a ? min(a.hi[1], neck + H * 0.02) : neck, lo = a ? a.lo[1] : hip, d = [cx + sg * (half + armR), 0, cz], el = (hi + lo) / 2; joint.push({ r: armR, root: mid(a, hi - armR, [d[0], hi - armR, d[2]]), mid: mid(a, el, [d[0], el, d[2]]), end: mid(a, lo + H * 0.03, [d[0], lo, d[2]]) });
    }
    for (const [i, sg] of [[0, -1], [1, 1]]) { const l = leg[i], hy = min(hip, l ? l.hi[1] : hip) - legR, d = [cx + sg * half * 0.5, 0, cz]; joint.push({ r: legR, root: mid(l, hy, [d[0], hy, d[2]]), mid: mid(l, knee, [d[0], knee, d[2]]), end: mid(l, y0 + H * 0.02, [d[0], y0, d[2]]) }); }
    /* Clothing that wraps the body follows whatever is under it. Anything else is stiff and hangs on the nearest part. */
    for (const c of worn) {
      const [x, y, z] = c.c, wraps = abs(x - cx) < half * 0.5 && c.s[0] > half * 1.7 && abs(z - cz) < deep * 0.7 && c.hi[1] < neck + H * 0.08 && c.lo[1] < neck - H * 0.1 && c.s[2] < deep * 4;
      if (wraps) put(c, FREE); else if (y > neck - H * 0.02 && abs(x - cx) < half * 1.6) put(c, HEAD); else if (abs(x - cx) > half * 1.05 && c.s[0] < half * 1.8 && c.s[1] < H * 0.45 && y > hip - H * 0.1) put(c, 16 + (right(x) ? 4 : 2) + (y < joint[0].mid[1] ? 1 : 0)); else if (y < hip - H * 0.08 && c.s[1] < H * 0.3 && c.s[0] < half * 1.3 && abs(z - cz) < deep * 1.6 && abs(x - cx) > half * 0.2) put(c, 16 + (right(x) ? 8 : 6) + (y < knee ? 1 : 0));
    }
    /* Cut the triangles around knees and elbows so blocky limbs can bend. */
    const out = [], tag = [], parts = [];
    const cutAt = (list, y) => { const o = []; for (const f of list) { const s = f.map((v) => v[1] - y); if (!(min(...s) < -1e-4 && max(...s) > 1e-4)) { o.push(f); continue; } const k = s.findIndex((q, i) => (q > 0) !== (s[(i + 1) % 3] > 0) && (q > 0) !== (s[(i + 2) % 3] > 0)), a = f[k], b = f[(k + 1) % 3], c = f[(k + 2) % 3], sa = s[k], q1 = sa / (sa - s[(k + 1) % 3]), q2 = sa / (sa - s[(k + 2) % 3]), ab = a.map((q, i) => mix(q, b[i], q1)), ac = a.map((q, i) => mix(q, c[i], q2)); o.push([a, ab, ac], [ab, b, c], [ab, c, ac]); } return o; };
    for (const p of m.parts) {
      const at = tag.length;
      for (let i = p.at; i < p.at + p.count; i += 3) {
        if (i % 600 === 0) yield;
        const w = where[i], k = w & 7, sd = w & 8; let f = [[0, 1, 2].map((j) => Array.from(D.subarray((i + j) * 8, (i + j) * 8 + 8)))].flat(); f = [f];
        if (w < 16 && (k === LEG || k === ARM)) { const j = joint[(k === LEG ? 2 : 0) + (sd ? 1 : 0)]; for (const q of [-1, -0.5, 0, 0.5, 1]) f = cutAt(f, j.mid[1] + q * j.r); }
        for (const tri of f) for (const v of tri) { out.push(...v); tag.push(w); }
      }
      parts.push({ ...p, at, count: tag.length - at });
    }
    const bone = new Float32Array(tag.length * 3), bend = (a, y, j, i) => { bone[i * 3] = a; bone[i * 3 + 1] = a + 1; bone[i * 3 + 2] = 1 - ease(j.mid[1] - j.r, j.mid[1] + j.r, y); };
    tag.forEach((w, i) => {
      const x = out[i * 8], y = out[i * 8 + 1], k = w & 7, sd = w & 8 ? 1 : 0;
      if (w >= 16) { bone[i * 3] = bone[i * 3 + 1] = w - 16; } else if (k === HEAD) bone[i * 3] = bone[i * 3 + 1] = 1; else if (k === LEG) bend(6 + sd * 2, y, joint[2 + sd], i); else if (k === ARM) bend(2 + sd * 2, y, joint[sd], i);
      else if (k === FREE) { const s = right(x) ? 1 : 0; if (y > neck) { bone[i * 3 + 1] = 1; bone[i * 3 + 2] = ease(neck, neck + H * 0.04, y); } else if (y > hip - H * 0.25 && abs(x - cx) > half * 1.02) { const e = ease(half, half * 1.25, abs(x - cx)); if (e < 1) { bone[i * 3 + 1] = 2 + s * 2; bone[i * 3 + 2] = e * ease(mix(neck, hip, 0.55), mix(neck, hip, 0.2), y); } else bend(2 + s * 2, y, joint[s], i); } else if (y < hip) { const e = ease(hip, hip - legR, y); if (e < 1) { bone[i * 3 + 1] = 6 + s * 2; bone[i * 3 + 2] = e; } else bend(6 + s * 2, y, joint[2 + s], i); } }
    });
    /* The outermost points of each foot. Whichever is lowest in a pose is what stands on the floor. */
    yield; const ways = []; for (let a = 0; a < 8; a++) for (const h of [-0.5, -1.5, -5]) ways.push([Math.cos(a * PI / 4), h, Math.sin(a * PI / 4)]);
    const sole = [7, 9].map((b, i) => {
      const best = ways.map(() => [-1e9, 0]); let any = false;
      for (let q = 0; q < tag.length; q++) { const w = bone[q * 3 + 2]; if ((w > 0.9 ? bone[q * 3 + 1] : w < 0.1 ? bone[q * 3] : -1) !== b) continue; any = true; for (let k = 0; k < ways.length; k++) { const v = ways[k], d = v[0] * out[q * 8] + v[1] * out[q * 8 + 1] + v[2] * out[q * 8 + 2]; if (d > best[k][0]) best[k] = [d, q]; } }
      return any ? [...new Set(best.map((x) => x[1]))].map((q) => [out[q * 8], out[q * 8 + 1], out[q * 8 + 2]]) : [joint[2 + i].end];
    });
    return { m: { data: new Float32Array(out), parts, min: m.min, max: m.max }, sole, bone, joint, y0, top: m.max[1] - y0, H, hip, neck, half, deep, cx, cz, legR, armR, knee };
  }

  /* ---------- Poses ----------
     Every pose is a few numbers, so any two can be mixed. Directions are [out to the side, up, forward]. */
  const DOWN = [0, -1, 0];
  const POSES = {
    throne: (t) => { const b = sin(t * 1.5), tap = ease(0.9, 1, sin(t * 0.55)) * max(0, sin(t * 9)); return { at: [0, 0, 0], sit: 1, lean: -0.07 + b * 0.012, roll: 0.045 + sin(t * 0.31) * 0.022, yaw: 0.06 + sin(t * 0.23) * 0.05, head: [sin(t * 0.37) * 0.16, 0.05 + b * 0.012, sin(t * 0.29) * 0.05], arms: [[0.05, -1, 0.12, 0.02, 0.03, 1], [0.05, -1, 0.12, -0.06, 0.03 + tap * 0.22, 1]], legs: [[0.27, 0, 1, 0.03, -1, -0.03], [0.33, 0, 1, 0.03, -1, 0.02]] }; },
    stand: (t) => { const b = sin(t * 1.6), s = sin(t * 0.55); return { at: [s * 0.02, 0, 0], sit: 0, lean: b * 0.012, roll: s * 0.018, yaw: s * 0.06, head: [sin(t * 0.41) * 0.2, b * 0.02, 0], arms: [[0.1 + b * 0.015, -1, 0.04, 0.05, -1, 0.2], [0.1 + b * 0.015, -1, 0.04, 0.05, -1, 0.2]], legs: [[0.07, -1, 0.02, 0.05, -1, 0], [0.07, -1, 0.02, 0.05, -1, 0]] }; },
    wave: (t) => { const b = sin(t * 1.6), w = sin(t * 6.2); return { ...POSES.stand(t), roll: 0.03, head: [0.1, 0.03, 0.1 + w * 0.02], arms: [[0.12, -1, 0.05, 0.06, -1, 0.22], [1, 0.42 + b * 0.02, 0.1, 0.25 + w * 0.42, 1, 0.12]] }; },
    float: (t) => { const b = sin(t * 1.15); return { at: [sin(t * 0.5) * 0.05, 0.36 + b * 0.08, 0], sit: 0, lean: -0.1 + sin(t * 0.8) * 0.03, roll: sin(t * 0.62) * 0.04, yaw: sin(t * 0.4) * 0.14, head: [sin(t * 0.4) * 0.12, -0.08, 0], arms: [[0.75, -0.8 + b * 0.1, 0.12, 0.7, -0.35 + b * 0.14, 0.62], [0.75, -0.8 + b * 0.1, 0.12, 0.7, -0.35 + b * 0.14, 0.62]], legs: [[0.1, -1, 0.42 + b * 0.05, 0.02, -1, -0.45], [0.1, -1, 0.02 + b * 0.05, 0.02, -1, -0.32]] }; },
  };
  const blend = (a, b, k) => (typeof a === 'number' ? mix(a, b, k) : Array.isArray(a) ? a.map((q, i) => blend(q, b[i], k)) : Object.fromEntries(Object.keys(a).map((q) => [q, blend(a[q], b[q], k)])));
  /* How big an avatar is drawn: seated, its shoulders fit between the arm rests and its head stays under the top of the throne. */
  const bodyScale = (R) => { const seated = R.neck - (R.hip - R.legR - R.knee) - R.y0 + R.H * 0.24; const s = min(0.62 / R.half, 2.8 / seated, 3.3 / R.H); return min(s, max(s * 0.8, 3.4 / R.top)); }; // a tall hat makes everything a little smaller, so it stays in the picture
  /* The bones for a pose, in the model's own space, and where its middle stands in the room. */
  function bones(R, p, s, look = [0, 0]) {
    const f = [0, 0, -1], dirOf = (sg, d) => [sg * d[0], d[1], -d[2]], out = [], up = [0, 1, 0], side = [1, 0, 0];
    const base = [R.cx, R.hip, R.cz], body = about(base, mul(spin(up, p.yaw), mul(spin(side, -p.lean), spin(f, p.roll)))); out[0] = body;
    out[1] = mul(body, about([R.cx, R.neck, R.cz], mul(spin(up, p.head[0] + look[0]), mul(spin(side, -(p.head[1] + look[1])), spin(f, p.head[2])))));
    [0, 1].forEach((i) => { const sg = i ? 1 : -1, j = R.joint[2 + i], d = p.legs[i], r1 = swing(sub(j.mid, j.root), dirOf(sg, d.slice(0, 3))), up_ = about(j.root, r1), kn = hit(up_, j.mid), r2 = swing(aim(up_, sub(j.end, j.mid)), dirOf(sg, d.slice(3))); out[6 + i * 2] = up_; out[7 + i * 2] = mul(slide(...kn), mul(r2, mul(slide(-kn[0], -kn[1], -kn[2]), up_))); });
    const foot = [0, 1].map((i) => R.sole[i].map((q) => hit(out[7 + i * 2], q))), drop = min(...foot.flat().map((q) => q[1])) - R.y0;
    [0, 1].forEach((i) => {
      const sg = i ? 1 : -1, j = R.joint[i], d = p.arms[i], back = body; let a = dirOf(sg, d.slice(0, 3)), b = dirOf(sg, d.slice(3));
      if (p.sit > 0) { const Lu = j.root[1] - j.mid[1], want = (0.55 / s) + R.y0 + R.armR + 0.02, sh = hit(back, j.root)[1] - drop, c = clamp((sh - want) / max(Lu, 0.01), -0.3, 1), q = Math.sqrt(1 - c * c); a = norm(a.map((v, k) => mix(v, [sg * 0.25 * q, -c, 0.75 * q][k], p.sit))); }
      const r1 = swing(aim(back, sub(j.mid, j.root)), a), up_ = mul(slide(...hit(back, j.root)), mul(r1, mul(slide(...hit(back, j.root).map((v) => -v)), back))), el = hit(up_, j.mid), r2 = swing(aim(up_, sub(j.end, j.mid)), b); out[2 + i * 2] = up_; out[3 + i * 2] = mul(slide(...el), mul(r2, mul(slide(-el[0], -el[1], -el[2]), up_)));
    });
    return { out, drop, feet: foot.map((l) => { const at = (k, g) => g(...l.map((q) => q[k])), lo = at(1, min); return [(at(0, min) + at(0, max)) / 2, lo, (at(2, min) + at(2, max)) / 2, max(at(0, max) - at(0, min), at(2, max) - at(2, min)) / 2]; }) };
  }

  /* ---------- Rooms: light, fire and weather ---------- */
  const F2 = (h, x = 2.45, z = -1.1) => [[-x, h, z], [x, h, z]];
  const ROOMS = {
    ivory: { key: [-0.5, 0.75, 0.55], keyc: '#ffe9c8', p: 2.1, sky: '#dfe4ee', low: '#a08a6c', amb: 0.5, rim: '#fff1d2', r: 0.55, cast: 0.7, fire: [], mist: ['#ffe9c4', 0.05], rays: ['#ffe2ae', 0.75], glow: '#ffd98a', bits: ['dust', 90, '#ffe3a6'] },
    emerald: { key: [-0.3, 0.82, 0.6], keyc: '#e6fff0', p: 1.5, sky: '#4f8a6c', low: '#143524', amb: 0.42, rim: '#4dffa0', r: 1.5, cast: 0.68, fire: [...F2(1.75), ...F2(1.75, 6, -2.2)], flame: ['#0c8f4a', '#7dffbe'], mist: ['#2fae70', 0.13], rays: ['#a5ffd0', 0.2], glow: '#4dffa0', bits: ['ember', 70, '#5dffa6'] },
    inferno: { key: [0.3, 0.82, 0.6], keyc: '#ffe6cd', p: 1.45, sky: '#8a3d22', low: '#c23c0c', amb: 0.4, rim: '#ff7a2c', r: 1.7, cast: 0.68, fire: F2(1.6), flame: ['#e03a08', '#ffc65a'], mist: ['#e0420f', 0.11], rays: ['#ff8a3c', 0.13], glow: '#ff7a1e', bits: ['ember', 150, '#ff8a2c'], pulse: 0.35 },
    frost: { key: [-0.3, 0.82, 0.6], keyc: '#f3f8ff', p: 1.65, sky: '#9cc8f2', low: '#44709c', amb: 0.5, rim: '#bfe6ff', r: 0.9, cast: 0.55, fire: [], mist: ['#b4d6f7', 0.16], rays: ['#d8ecff', 0.17], glow: '#9fdcff', bits: ['snow', 190, '#ffffff'], sky2: 1 },
    void: { key: [0.3, 0.82, 0.6], keyc: '#efe6ff', p: 1.5, sky: '#5f58b8', low: '#2b1a63', amb: 0.46, rim: '#a56bff', r: 1.6, cast: 0.65, fire: [], mist: ['#6a43e0', 0.14], rays: ['#b48cff', 0.18], glow: '#a56bff', bits: ['mote', 110, '#c9a6ff'], pulse: 0.3, sky2: 2 },
    storm: { key: [-0.3, 0.82, 0.6], keyc: '#eef3ff', p: 1.5, sky: '#7f96c4', low: '#2c3444', amb: 0.46, rim: '#ffb066', r: 1.1, cast: 0.62, fire: F2(1.7), flame: ['#d9560c', '#ffd27a'], mist: ['#8096c0', 0.12], rays: ['#bcd0ff', 0.12], glow: '#ffb352', bits: ['rain', 260, '#b9cdf5'], sky2: 3 },
  };
  const NICHE = 1.12; // how much brighter the light is on the items

  /* ---------- Shaders ---------- */
  const TOP = `#version 300 es
precision highp float;precision highp sampler2DShadow;
`;
  const SKIN = 'in vec3 p;in vec3 n;in vec2 t;in vec3 b;uniform mat4 M,V,L;uniform mat4 B[10];mat4 bone(){return mix(1.,0.,b.z)*B[int(b.x+.5)]+b.z*B[int(b.y+.5)];}';
  const VS = `${TOP}${SKIN}out vec3 w,nn;out vec2 uv;out vec4 sh;void main(){mat4 k=M*bone();vec4 q=k*vec4(p,1.);w=q.xyz;nn=mat3(k)*n;uv=t;sh=L*q;gl_Position=V*q;}`;
  const DVS = `${TOP}${SKIN}out vec2 uv;void main(){uv=t;gl_Position=L*M*bone()*vec4(p,1.);}`, DFS = `${TOP}in vec2 uv;uniform sampler2D map;uniform float hasMap,cut;void main(){if(hasMap>.5&&cut>0.&&texture(map,uv).a<cut)discard;}`;
  const FIRE = 'uniform vec4 fire[4];uniform vec3 firec;uniform int fires;uniform float flash;';
  const FS = `${TOP}in vec3 w,nn;in vec2 uv;in vec4 sh;out vec4 o;uniform sampler2D map;uniform sampler2DShadow dep;uniform vec3 tint,key,keyc,sky,low,rim,eye,glowc;uniform float hasMap,cut,floorY,shine,flatOne,under;${FIRE}
void main(){vec4 c=hasMap>.5?texture(map,uv):vec4(tint,1.);if(cut>0.&&c.a<cut)discard;vec3 a=hasMap>.5?pow(c.rgb,vec3(2.2)):tint;vec3 e=normalize(eye-w),n=normalize(nn);if(dot(n,e)<-.02)n=-n;
vec3 q=sh.xyz*.5+.5;float s=0.;for(int i=-2;i<=2;i++)for(int j=-2;j<=2;j++)s+=texture(dep,vec3(q.xy+vec2(float(i)/2048.,float(j)/1024.)*1.3,q.z-.0016));s/=25.;
float d=max(dot(n,key)*.94+.06,0.),up=n.y*.5+.5,ao=mix(.6,1.,smoothstep(0.,1.2,w.y-floorY));vec3 l=a*(keyc*d*s+mix(low,sky,up)*ao);
vec3 h=normalize(key+e);l+=keyc*pow(max(dot(n,h),0.),38.)*shine*s;float r=pow(1.-max(dot(n,e),0.),2.6);l+=rim*r*(.4+a)*(.45+.55*smoothstep(-.4,.5,n.y+abs(n.x)*.6));
for(int i=0;i<fires;i++){vec3 v=fire[i].xyz+vec3(0,.35,0)-w;float k=dot(v,v);l+=(a+.04)*firec*fire[i].w*max(dot(n,v)/sqrt(k)*.7+.3,0.)*1.5/(.5+k);}
l+=a*under*max(dot(n,e),0.)*max(dot(n,e),0.)*.2;l+=glowc*under*pow(max(dot(n,normalize(vec3(-key.x,.35,.5)+e)),0.),24.)*.12;l+=a*glowc*under*.7*max(-n.y*.6+.4,0.)*exp(-(w.y-floorY)*1.6);l+=a*vec3(.75,.85,1.1)*flash*(.3+up);l=mix(l,a*(.5+.55*s)*(.85+.15*keyc)+a*glowc*.05,flatOne);
l=l*(1.+l*.1)/(1.+l*.4);o=vec4(pow(clamp(l,0.,1.),vec3(1./2.2)),1.);}`;
  const QV = `${TOP}in vec2 p;out vec2 uv;void main(){uv=p*.5+.5;gl_Position=vec4(p,0.,1.);}`;
  /* Fog and light beams change slowly from place to place, so they are worked out small, at ten distances, side by side in one picture. The room then looks up its own distance. */
  const HAZE = `${TOP}in vec2 uv;out vec4 o;uniform sampler2D noise;uniform vec3 eye,key;uniform vec4 win;uniform float t;float N(vec2 q){return texture(noise,q/64.).r;}float fbm(vec2 q){return N(q)*.55+N(q*2.1+7.3)*.3+N(q*4.3+1.7)*.15;}
void main(){vec2 g=uv*vec2(5.,2.),c=floor(g);int last=int(c.x+c.y*5.+1.)*2;vec2 u=(fract(g)-.5)/vec2(.96,.94)+.5;vec3 r=(vec3(mix(win.xy,win.zw,u),0.)-eye)/12.;float s=.675*length(r),f=0.,b=0.;vec3 kx=normalize(cross(key,vec3(0,0,1))),ky=cross(key,kx);
for(int i=0;i<20;i++){if(i>=last)break;vec3 q=eye+r*(12.-4.5+(float(i)+.5)*.675);f+=exp(-max(q.y,0.)*1.5)*(.25+1.6*fbm(q.xz*2.2+vec2(t*.35,t*.12)))*s;vec2 k=vec2(dot(q,kx),dot(q,ky));float cone=exp(-pow(length(q.xz-vec2(0.,-.9+q.y*.1))/(.75+(6.5-q.y)*.12),2.)*1.4);b+=(cone*.55+smoothstep(.52,.75,N(k*9.+vec2(t*.12,0.)))*.28)*(.6+.7*N(q.xy*5.+t*.4))*smoothstep(-.5,3.5,q.y)*s;}
o=vec4(f/20.,b/12.,0.,1.);}`;
  /* The room: finds which part of the picture this pixel looks at from where the camera is now, then adds shadows, flicker, fog and light beams.
     `spots` are the soft dark patches under feet and floating things: place, size. `lit` is where each model is as the light sees it, so nothing else needs checking for shadow. */
  const FIND = `${TOP}in vec2 uv;out uvec4 o;uniform sampler2D far;uniform vec3 eye;uniform vec4 win;
float D(ivec2 i){vec2 c=texelFetch(far,clamp(i,ivec2(0),ivec2(1439,599)),0).rg*255.;return(c.r*16.+c.g/17.)/4095.;}
float near(vec2 u){return 7./max(D(ivec2(floor(u*vec2(1440.,600.)))),.07);}
float dist(vec2 u){vec2 q=u*vec2(1440.,600.)-.5,f=fract(q);ivec2 i=ivec2(floor(q));float a=D(i),b=D(i+ivec2(1,0)),c=D(i+ivec2(0,1)),d=D(i+ivec2(1,1));float lo=min(min(a,b),min(c,d)),hi=max(max(a,b),max(c,d));float v;if(hi-lo<.012)v=mix(mix(a,b,f.x),mix(c,d,f.x),f.y);else{float m=(hi+lo)*.5;vec4 k=step(m,vec4(a,b,c,d));v=mix(mix(k.x,k.y,f.x),mix(k.z,k.w,f.x),f.y)>.36?hi:lo;}return 7./max(v,.07);}
vec2 where(vec3 P){float k=12./(12.-P.z);return vec2(P.x*k/12.6+.5,((P.y-1.7)*k-.35)/5.25+.5);}
void main(){vec3 Q=vec3(mix(win.xy,win.zw,uv),0.),r=Q-eye;float s0=.125,s1=.125,m=.125;
/* only as many steps as there are dots of the picture between the nearest and farthest place this pixel could be */
vec2 ua=where(eye+r*(1./(.125*12.))),ub=where(eye+r*(1./(.0112*12.))),u=ua;int n=int(clamp(ceil(length((ub-ua)*vec2(1440.,600.))/1.8),2.,18.));bool hit=false;
for(int i=1;i<=n;i++){s1=mix(.125,.0112,float(i)/float(n));u=where(eye+r*(1./(s1*12.)));if(1./s1>=near(u)){hit=true;break;}s0=s1;}
if(!hit)hit=1./s1>=dist(u);if(hit)for(int i=0;i<4;i++){m=(s0+s1)*.5;if(1./m>=dist(where(eye+r*(1./(m*12.)))))s1=m;else s0=m;}
vec2 a0=where(eye+r*(1./(s0*12.))),a1=where(eye+r*(1./(s1*12.)));float d0=dist(a0),d1=dist(a1);if(hit&&1./s1-d1>.5){vec2 g=ua-a1;a0+=g/max(length(g*vec2(1440.,600.)),.001)*3.;d1=max(dist(a0),d0);u=a0;}else u=a1;
o=uvec4(clamp(u*.8+.1,0.,1.)*65535.+.5,clamp(d1/110.,0.,1.)*65535.+.5,1u);}`;
  /* Then the room itself, from what was found. */
  const ROOM = `${TOP}in vec2 uv;out vec4 o;uniform sampler2D pic,noise,haze;uniform highp usampler2D found;uniform vec3 eye0;uniform sampler2DShadow dep;uniform mat4 V,L;uniform vec3 eye,mist,ray,glowc;uniform vec4 win,spots[8],lit[5];uniform float t,fog,rays,dark,pulse,aura,force[8];uniform int sky2,many,things;${FIRE}
float N(vec2 q){return texture(noise,q/64.).r;}float fbm(vec2 q){return N(q)*.55+N(q*2.1+7.3)*.3+N(q*4.3+1.7)*.15;}
vec2 mistAt(float k,vec2 u){float i=clamp(k,1.,10.)-1.;return texture(haze,(vec2(mod(i,5.),floor(i/5.))+(u-.5)*vec2(.96,.94)+.5)/vec2(5.,2.)).rg*vec2(20.,12.);}
void main(){vec3 Q=vec3(mix(win.xy,win.zw,uv),0.);uvec4 w=texelFetch(found,ivec2(gl_FragCoord.xy),0);vec2 u=(vec2(w.xy)/65535.-.1)/.8;float d1=float(w.z)/65535.*110.;vec3 r=Q-eye0;
float z=12.-d1;vec3 P=eye0+r*(d1/12.);
vec3 c=pow(texture(pic,u).rgb,vec3(2.2));float lum=max(c.r,max(c.g,c.b)),away=12.-z;
if(away<22.){vec3 a=(L*vec4(P,1.)).xyz*.5+.5;bool in_=false;for(int i=0;i<things;i++)if(all(lessThan(abs(a.xy-lit[i].xy),lit[i].zw)))in_=true;
if(in_&&a.z<1.){float s=0.,g=0.,j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5)*6.28;
/* most of the floor is plainly lit or plainly dark: look around first, and only soften where there is an edge */
float e=0.;for(int i=0;i<6;i++){float k=float(i)*1.0472+.4;e+=texture(dep,vec3(a.xy+vec2(cos(k),sin(k)*2.)*(i%2==0?36.:18.)/2048.,a.z-.008));}
if(e<.01||e>5.99)s=g=e*2.;else for(int i=0;i<12;i++){float k=float(i)*2.39996+j,d=sqrt((float(i)+.5)/12.);vec2 v=vec2(cos(k),sin(k))*d*vec2(1.,2.)/2048.;s+=texture(dep,vec3(a.xy+v*5.,a.z-.004));g+=texture(dep,vec3(a.xy+v*34.,a.z-.012));}c*=mix(1.,s/12.,dark)*mix(1.,g/12.,dark*.5);}
for(int i=0;i<many;i++){vec3 v=P-spots[i].xyz;float w=spots[i].w,h=max(-v.y,0.),q=w*(1.+h*1.3);if(force[i]<0.)c*=1.+force[i]*exp(-dot(v,v)/(w*w));else {v.z*=v.z>0.?.55:1.;c*=1.-force[i]*exp(-pow(dot(v.xz,v.xz)/(q*q),1.4))*exp(-h*1.25)*(1.-smoothstep(.05,.2,v.y));}}}
if(pulse>0.)c*=1.+pulse*smoothstep(.35,.8,lum)*(fbm(P.xy*3.+vec2(t*.6,-t*.9))*2.4-1.2);
for(int i=0;i<fires;i++){vec3 v=P-fire[i].xyz;c*=1.+(fire[i].w-1.)*exp(-length(v)*.55)*1.5;c+=firec*.05*fire[i].w*exp(-length(v)*1.4);}
c*=1.+flash*vec3(1.6,1.9,2.6)*(away>25.?1.5:.55);
if(sky2==1&&away>30.){float a=0.;for(int i=0;i<3;i++){float f=float(i),x=u.x*5.+f*1.7,y=u.y-.62-f*.07-.10*sin(x+t*.13+f)-.05*fbm(vec2(x*3.,t*.4+f*9.));a+=smoothstep(-.01,.02,y)*exp(-max(y,0.)*9.)*(.5+.5*fbm(vec2(x*9.,t*.7)));}c+=a*mix(vec3(.05,.55,.38),vec3(.25,.2,.75),smoothstep(.6,.95,u.y))*.55;}
if(sky2==2&&away>30.){c*=1.+smoothstep(.5,.9,lum)*(sin(t*2.+N(u*900.)*40.)*.7);c+=vec3(.25,.1,.6)*pow(fbm(u*vec2(9.,5.)+vec2(t*.05,t*.02)),3.)*.9;}
if(sky2==3&&away>30.){float n=fbm(u*vec2(7.,9.)+vec2(t*.10,0.)),m=fbm(u*vec2(15.,17.)-vec2(t*.16,2.));c*=.16+n*m*1.9;if(flash>.02){float x=.5+.32*sin(floor(t*.16)*2.7+1.);float y=u.y,b=abs(u.x-x-.11*(N(vec2(y*16.,floor(t*.16)*13.))-.5)-.035*(N(vec2(y*47.,3.))-.5));c+=vec3(.8,.9,1.2)*flash*(.0012/(b+.0007))*smoothstep(.42,.5,y);}}
float k=clamp((4.5-P.z)/1.35,0.,10.),k0=floor(k);vec2 fb=mix(k0<1.?vec2(0.):mistAt(k0,uv),mistAt(k0+1.,uv),k-k0);
c=mix(c,mist*(.55+lum),1.-exp(-fb.x*fog*.33));c+=ray*fb.y*rays*.085;c+=glowc*aura*exp(-pow(length((P.xy-vec2(0.,2.))*vec2(1.,.8)),2.)*.5)*.10;
vec4 q=V*vec4(P,1.);gl_FragDepth=clamp(q.z/q.w*.5+.5,0.,.99999);o=vec4(pow(clamp(c,0.,1.),vec3(1./2.2))+(fract(sin(dot(gl_FragCoord.xy,vec2(39.3,11.1)))*4375.5)-.5)/255.,1.);}`;
  /* Things in front are made a dot wider in the depth map, so the soft edge around them in the picture moves with them instead of staying behind as an outline. */
  const GROW = `${TOP}in vec2 uv;out vec4 o;uniform sampler2D map;void main(){ivec2 i=ivec2(gl_FragCoord.xy);vec4 a=texelFetch(map,i,0),b=a;float lo=9.,hi=0.;for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){vec4 c=texelFetch(map,clamp(i+ivec2(x,y),ivec2(0),textureSize(map,0)-1),0);float v=(c.r*4080.+c.g*15.)/4095.;lo=min(lo,v);if(v>hi){hi=v;b=c;}}o=hi-lo>.012?b:a;}`;
  /* Fire, and soft round glows. */
  const FLV = `${TOP}in vec2 p;uniform mat4 V;uniform vec4 at;uniform vec2 size;out vec2 uv;void main(){uv=p*.5+.5;gl_Position=V*vec4(at.xyz+vec3(p.x*size.x,p.y*size.y,0.),1.);}`;
  const FLF = `${TOP}in vec2 uv;out vec4 o;uniform sampler2D noise;uniform float t,seed,kind,pow_;uniform vec3 a,b;float N(vec2 q){return texture(noise,q/64.).r;}
void main(){vec2 c=uv*2.-1.;if(kind<.5){float y=uv.y,n=N(vec2(uv.x*7.+seed*9.,y*6.-t*5.2+seed*20.))*.6+N(vec2(uv.x*15.-seed*4.,y*11.-t*8.5))*.4;float x=c.x+(N(vec2(seed*30.,y*3.-t*2.6))-.5)*1.1*y;float w=mix(.62,.05,pow(y,.75))*smoothstep(-.02,.12,y);float f=smoothstep(1.,.15,abs(x)/max(w,.01))*smoothstep(y*1.25-.22,y*1.25+.28,n+.18);f*=smoothstep(1.,.7,y);vec3 k=mix(a,b,smoothstep(.35,1.,f))+b*smoothstep(.7,1.,f)*(1.-y)*.45;o=vec4(k*f*pow_,f*.25);}
else if(kind<1.5){float d=length(c);o=vec4(a*pow(max(1.-d,0.),2.4)*pow_,0.);}
else{float y=uv.y,w=mix(.42,.95,y);o=vec4(a*smoothstep(1.,.0,abs(c.x)/w)*pow(1.-y,1.6)*(.75+.35*N(vec2(c.x*8.,y*5.-t*1.4+seed*9.)))*pow_,0.);}}`;
  /* Sparks, dust, snow and rain: every one works out its own path from its number and the time. */
  const PV = `${TOP}in vec2 p;uniform mat4 V;uniform float t,kind;uniform vec3 col;out vec2 uv;out vec4 c;float H(float n){return fract(sin(n*127.1)*43758.5453);}
void main(){float i=float(gl_InstanceID),a=H(i+1.),b=H(i+51.3),d=H(i+97.7),e=H(i+143.1);vec3 q;vec2 s;float k=1.;uv=p;
if(kind<.5){float l=fract(t*(.012+.02*a)+b);q=vec3((d-.5)*13.+sin(t*.2+i)*.5,mix(.2,4.8,fract(b*7.+l)),mix(3.5,-6.,e)+cos(t*.15+i)*.4);s=vec2(.012+.018*a);k=(.35+.65*sin(t*(.6+a)+i)*.5+.3)*.8;}
else if(kind<1.5){float l=fract(t*(.07+.11*a)+b);q=vec3((d-.5)*13.+sin(t*(.7+a)+i)*.35*l*2.,mix(-.1,5.2,l),mix(3.,-7.,e)+cos(t*.6+i)*.3);s=vec2(.012+.02*d);k=smoothstep(0.,.08,l)*smoothstep(1.,.45,l)*(.7+.5*sin(t*9.+i*3.))*1.6;}
else if(kind<2.5){float l=fract(t*(.05+.05*a)+b);q=vec3((d-.5)*14.+sin(t*.5+i)*.5-l*1.2,mix(5.4,-.1,l),mix(4.5,-9.,e));s=vec2(.016+.026*a);k=.8*smoothstep(0.,.05,l);}
else if(kind<3.5){float l=fract(t*(1.1+.5*a)+b);q=vec3((d-.5)*20.-l*.7,mix(6.,-.4,l),mix(-9.3,-24.,e));s=vec2(.011,.26);k=.42;}
else{float l=fract(t*(.03+.04*a)+b),g=t*(.1+.1*a)+i;float R=mix(2.2,6.5,d);q=vec3(cos(g)*R,mix(.1,5.,l),sin(g)*R*.7-1.5);s=vec2(.014+.022*e);k=smoothstep(0.,.1,l)*smoothstep(1.,.7,l)*(.6+.6*sin(t*2.+i));}
c=vec4(col*k,kind>1.5&&kind<2.5?k:0.);vec2 v=p*s;if(kind>2.5&&kind<3.5)v.x-=p.y*.03;gl_Position=V*vec4(q+vec3(v,0.),1.);}`;
  const PF = `${TOP}in vec2 uv;in vec4 c;out vec4 o;uniform float kind;void main(){float d=kind>2.5&&kind<3.5?abs(uv.x):length(uv);float k=pow(max(1.-d,0.),1.5);o=vec4(c.rgb*k,c.a*k);}`;
  const BLUR = `${TOP}in vec2 uv;out vec4 o;uniform sampler2D map;uniform vec2 dir;uniform float cutoff;void main(){vec3 s=vec3(0.);float k=0.;for(int i=-6;i<=6;i++){float g=exp(-float(i*i)/14.);vec3 c=texture(map,uv+dir*float(i)).rgb;if(cutoff>0.)c*=smoothstep(cutoff,1.,max(c.r,max(c.g,c.b)));s+=c*g;k+=g;}o=vec4(s/k,1.);}`;
  const LAST = `${TOP}in vec2 uv;out vec4 o;uniform sampler2D map,soft;uniform float dim,t;void main(){vec3 c=texture(map,uv).rgb,b=texture(soft,uv).rgb;c=1.-(1.-c)*(1.-b*.75);vec2 v=(uv-.5)*vec2(1.,.9);c*=1.-dot(v,v)*.6;c+=(fract(sin(dot(gl_FragCoord.xy+fract(t)*61.,vec2(12.9898,78.233)))*43758.5)-.5)*.012;o=vec4(c*dim,1.);}`;

  function view(canvas, onLost) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' }); if (!gl) return null;
    let dead = false;
    /* The graphics card's driver takes a moment to get the drawing code ready. It does that in the background; nothing here waits for it. */
    const quick = gl.getExtension('KHR_parallel_shader_compile'), build = (v, f) => { const g = gl.createProgram(), l = [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]].map(([t, s]) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); gl.attachShader(g, x); return x; }); ['p', 'n', 't', 'b'].forEach((a, i) => gl.bindAttribLocation(g, i, a)); gl.linkProgram(g); return { g, u: {}, l }; };
    const main = build(VS, FS), deep = build(DVS, DFS), find = build(QV, FIND), room = build(QV, ROOM), haze = build(QV, HAZE), flame = build(FLV, FLF), bits = build(PV, PF), blur = build(QV, BLUR), last = build(QV, LAST), grow = build(QV, GROW), all = [main, deep, find, room, haze, flame, bits, blur, last, grow];
    const finish = ({ g, u, l }) => { if (!gl.getProgramParameter(g, gl.LINK_STATUS)) throw new Error(l.map((x) => gl.getShaderInfoLog(x)).join(' ') || gl.getProgramInfoLog(g) || 'shader'); for (let i = 0; i < gl.getProgramParameter(g, gl.ACTIVE_UNIFORMS); i++) { const q = gl.getActiveUniform(g, i).name; u[q.replace('[0]', '')] = gl.getUniformLocation(g, q); } };
    let ok = false; const ready = (async () => { for (const p of all) { while (quick && !dead && !gl.getProgramParameter(p.g, quick.COMPLETION_STATUS_KHR)) await new Promise((r) => setTimeout(r, 12)); if (dead) return; finish(p); } ok = true; redraw(); })().catch((e) => { view.why = String(e.message || e); if (!dead) { dead = true; if (onLost) onLost(); } });
    const tex = (w, h, inside, fmt, type, data = null, near, wrap = gl.CLAMP_TO_EDGE) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, inside, w, h, 0, fmt, type, data); const f = near ? gl.NEAREST : gl.LINEAR; for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, f], [gl.TEXTURE_MAG_FILTER, f], [gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, wrap]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
    const target = (t, at = gl.COLOR_ATTACHMENT0) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, at, gl.TEXTURE_2D, t, 0); return f; };
    const depth = tex(2048, 1024, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); const depthTo = target(depth, gl.DEPTH_ATTACHMENT); gl.drawBuffers([gl.NONE]);
    const quad = gl.createVertexArray(); gl.bindVertexArray(quad); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    let sd = 9; const rnd = () => { sd = (sd * 16807) % 2147483647; return sd & 255; }, noise = tex(64, 64, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, Uint8Array.from({ length: 16384 }, rnd), false, gl.REPEAT), blank = tex(1, 1, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic'), none = Array.from({ length: 10 }, () => slide(0, 0, 0)), EYE4 = new Float32Array(160); none.forEach((q, i) => EYE4.set(q, i * 16));
    const me = { on: true, move: true, calm: false, frames: 0, q: 1 }, made = [], pictures = new Map(), look = [0, 0], want = [0, 0], cam = [0, 0]; let R = ROOMS.ivory, name = 'ivory', queued = 0, frame = null, born = -9, t = 3, was = 0, slow = 0, count = 0, turn = 0, pace = 1, base = 1, hz = 0, good = 0, gaps = [], drawn = 0, pose = 'throne', from = null, since = -9, light = null, dim = 1, seen = true, V = null, eye = EYE.slice(), win = null;
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (dead) return; dead = true; if (onLost) onLost(); });

    const FOG = [5 * 200, 2 * 84], hazy = tex(...FOG, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE), hazyTo = target(hazy);
    /* Where the drawing goes before it reaches the screen: smooth edges, then glow. */
    function size(W, H) {
      if (frame && frame.W === W && frame.H === H) return; if (frame) { frame.t.forEach((q) => gl.deleteTexture(q)); frame.f.forEach((q) => gl.deleteFramebuffer(q)); frame.b.forEach((q) => gl.deleteRenderbuffer(q)); }
      const n = min(4, gl.getParameter(gl.MAX_SAMPLES)), rb = (k) => { const b = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, b); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, k, W, H); return b; }, c = rb(gl.RGBA8), z = rb(gl.DEPTH_COMPONENT24), ms = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, ms); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, z);
      const w = max(1, W >> 2), h = max(1, H >> 2), a = tex(W, H, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE), b1 = tex(w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE), b2 = tex(w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE); frame = { W, H, w, h, ms, a, b1, b2, t: [a, b1, b2], b: [c, z] }; frame.found = tex(W, H, gl.RGBA16UI, gl.RGBA_INTEGER, gl.UNSIGNED_SHORT, null, true); frame.t.push(frame.found); frame.fo = target(frame.found); frame.at = null; frame.fa = target(a); frame.f1 = target(b1); frame.f2 = target(b2); frame.f = [ms, frame.fo, frame.fa, frame.f1, frame.f2];
    }
    /* Adds one model. An avatar gets its skeleton here; if that can't work, it stands as Roblox sent it. */
    function add(u, spot) {
      drawn = 0;
      const { mats, pics, dir } = u, sk = spot.person && !u.card ? (u.rig ??= rig(u.m) || 0) || null : null, m = sk ? sk.m : u.m, o = { spot, card: !!u.card, turn: 0, rig: sk, fit: fit(m, dir, u.card ? { ...spot, person: false, lean: false } : spot), parts: [], born: t }, only = pics.size === 1 ? [...pics.values()][0] : null, up = new Map(); o.shown = me.move ? 0 : 1; if (sk) o.fit.scale = bodyScale(sk);
      o.vao = gl.createVertexArray(); gl.bindVertexArray(o.vao); o.buf = [gl.createBuffer(), gl.createBuffer()]; gl.bindBuffer(gl.ARRAY_BUFFER, o.buf[0]); gl.bufferData(gl.ARRAY_BUFFER, m.data, gl.STATIC_DRAW); [[0, 3, 0], [1, 3, 12], [2, 2, 24]].forEach(([i, n, at]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 32, at); });
      if (sk) { gl.bindBuffer(gl.ARRAY_BUFFER, o.buf[1]); gl.bufferData(gl.ARRAY_BUFFER, sk.bone, gl.STATIC_DRAW); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 3, gl.FLOAT, false, 0, 0); }
      const load = (bmp) => { if (!up.has(bmp)) { const x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bmp); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8); if (u.card) { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); } up.set(bmp, x); } return up.get(bmp); };
      for (const p of m.parts) { const k = mats[p.mtl] || { color: [0.8, 0.8, 0.8] }, bmp = pics.get(k.map) || only; o.parts.push({ ...p, tex: bmp ? load(bmp) : null, color: k.color.map((q) => q ** 2.2), cut: /^Player\d/i.test(p.mtl) ? 0 : u.card ? 0.35 : 0.1 }); }
      o.parts.box = m; o.tex = [...up.values()]; made.push(o); return o;
    }
    /* Where a thing is right now. */
    function settle(o) {
      const g = o.fit, k = made.indexOf(o), [x, y, z] = o.spot.at; let a = g.face + o.turn, s = g.scale, at = [x, y, z], mid = g.mid;
      o.bones = EYE4;
      if (o.spot.person) {
        const p = now(); at = [p.at[0], FLOOR + p.at[1], mix(-0.02, -1.05, p.sit)];
        if (o.rig) { const r = o.rig, b = bones(r, p, s, [look[0] * 0.55 * (cos(o.turn) > 0 ? 1 : 0), look[1] * 0.3]); mid = [r.cx, r.y0, r.cz]; at[1] -= b.drop * s; o.feet = b.feet; at[2] += p.sit * (r.deep * s + 0.08); o.bones = new Float32Array(160); b.out.forEach((q, i) => o.bones.set(q, i * 16));
          } else at = [0, FLOOR + (o.card ? p.at[1] : 0), 0.12];
      } else { at = [x, y + (me.move ? sin(t * 1.1 + k * 1.7) * 0.045 : 0), z]; a += (me.move ? sin(t * 0.6 + k * 1.3) * (o.card ? 0.28 : 0.5) : o.card ? 0 : 0.25) + (o.spun || 0);
        const m = made[k].fit, box = o.rigless ??= (() => { const q = o.parts.box; return [(q.min[0] + q.max[0]) / 2, (q.min[1] + q.max[1]) / 2, (q.min[2] + q.max[2]) / 2]; })(), w = o.shown;
        o.at = at; o.dark = [[[at[0], o.spot.at[1] - 0.17, at[2], 0.62], 0.55 * w]];
        o.M = mul(slide(at[0], at[1] + m.high * s / 2, at[2]), mul(spin([0, 1, 0], a - g.face), mul(spin([0, 0, 1], m.tip), mul(spin([0, 1, 0], g.face), mul(new Float32Array([s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1]), slide(-box[0], -box[1], -box[2])))))); return; }
      const c = cos(a) * s, d = sin(a) * s; o.at = at;
      const put = (q) => [at[0] + c * (q[0] - mid[0]) + d * (q[2] - mid[2]), at[1] + s * (q[1] - mid[1]), at[2] - d * (q[0] - mid[0]) + c * (q[2] - mid[2])], w = o.shown;
      /* what it darkens: the floor right under each foot, a wider soft patch below the body, and the throne behind it */
      o.dark = o.feet ? [...o.feet.map((f) => [[...put(f), max(0.3, f[3] * s * 1.8)], 0.86 * w]), [[at[0], put(o.feet[0])[1], (put(o.feet[0])[2] + put(o.feet[1])[2]) / 2 + 0.12, 1.35], 0.7 * w], [[at[0], at[1] + 1.35, at[2] - 0.35, 1.05], -0.42 * w]] : [[[at[0], at[1], at[2], 0.8], 0.75 * w]]; o.M = new Float32Array([c, 0, -d, 0, 0, s, 0, 0, d, 0, c, 0, at[0] - c * mid[0] - d * mid[2], at[1] - s * mid[1], at[2] + d * mid[0] - c * mid[2], 1]);
    }
    const now = () => { const p = POSES[pose](t); return from && t - since < 0.9 ? blend(from, p, ease(0, 0.9, t - since)) : p; };
    function models(prog) {
      const u = prog.u; gl.activeTexture(gl.TEXTURE0); gl.uniform1i(u.map, 0);
      for (const o of made) {
        if (o.shown < 0.02) continue; const part = !!u.tint && o.shown < 1;
        gl.uniformMatrix4fv(u.M, false, o.M); gl.uniformMatrix4fv(u.B, false, o.bones); if (u.floorY) { const it = !o.spot.person; gl.uniform1f(u.floorY, it ? o.spot.at[1] - 0.2 : FLOOR + max(0, o.at[1] - FLOOR)); gl.uniform1f(u.shine, it ? 0.42 : 0.05); gl.uniform1f(u.flatOne, o.card ? 1 : 0); gl.uniform1f(u.under, it ? 1.5 : 0); gl.uniform3fv(u.keyc, light.key.map((q) => q * (it ? NICHE : 1))); }
        gl.bindVertexArray(o.vao); if (!o.rig) gl.vertexAttrib3f(3, 0, 0, 0);
        for (const go of part ? [0, 1] : [1]) { // still fading in: first only its shape, then its colours, partly see-through
        if (part) { gl.colorMask(!!go, !!go, !!go, !!go); if (go) { gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, o.shown); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA); } }
        for (const p of o.parts) { gl.bindTexture(gl.TEXTURE_2D, p.tex || blank); gl.uniform1f(u.hasMap, p.tex ? 1 : 0); if (u.tint) gl.uniform3fv(u.tint, p.color); gl.uniform1f(u.cut, p.cut); gl.drawArrays(gl.TRIANGLES, p.at, p.count); }
        }
        if (part) gl.disable(gl.BLEND);
      }
    }
    const bind = (n, x, u) => { gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(gl.TEXTURE_2D, x); gl.uniform1i(u, n); };
    function paint() {
      if (dead || !ok || !canvas.isConnected) return; const pic = pictures.get(name); if (!pic || !pic.color) return;
      const k = min(1.75, root.devicePixelRatio || 1) * me.q, [W, H] = me.big || [Math.round(canvas.clientWidth * k), Math.round(canvas.clientHeight * k)]; if (!W || !H) return;
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; } size(W, H);
      /* the camera: a slow drift and a little of your pointer */
      const zoom = 0.958; eye = [cam[0] * 0.3 + (me.move && !me.calm ? sin(t * 0.17) * 0.11 : 0), EYE[1] + cam[1] * 0.18 + (me.move && !me.calm ? sin(t * 0.13) * 0.05 : 0), 12];
      const cy = EYE[1] + UP; win = [-WIDE / 2 * zoom, cy - HIGH / 2 * zoom, WIDE / 2 * zoom, cy + HIGH / 2 * zoom];
      const n = 2, f = 95, q = n / eye[2], l = (win[0] - eye[0]) * q, r = (win[2] - eye[0]) * q, b = (win[1] - eye[1]) * q, tp = (win[3] - eye[1]) * q; V = mul(new Float32Array([2 * n / (r - l), 0, 0, 0, 0, 2 * n / (tp - b), 0, 0, (r + l) / (r - l), (tp + b) / (tp - b), -(f + n) / (f - n), -1, 0, 0, -2 * f * n / (f - n), 0]), slide(-eye[0], -eye[1], -eye[2]));
      const key = norm(R.key), mid = [0, 1.9, -0.6], L = mul(box3(-6.1, 6.1, -3.05, 3.05, 0.1, 22), lookAt(mid.map((v, i) => v + key[i] * 10), mid, [0, 1, 0])), fl = me.move ? (i) => 1 + (sin(t * 11 + i * 4) * 0.12 + sin(t * 17.3 + i * 7) * 0.1 + sin(t * 5.1 + i) * 0.1) : () => 1;
      const st = (t % 6.25) / 6.25, flash = R.sky2 === 3 && me.move && !me.calm && Math.floor(t / 6.25) % 2 ? max(0, 1 - abs(st - 0.1) * 28) * 0.8 + max(0, 1 - abs(st - 0.16) * 18) * 0.5 : 0, fires = new Float32Array(16); R.fire.forEach((p, i) => fires.set([...p, fl(i)], i * 4)); const firec = R.flame ? lin(R.flame[1]) : [0, 0, 0];
      light = { key: lin(R.keyc).map((v) => v * R.p) }; const glowc = lin(R.glow); made.forEach(settle);
      gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.clearDepth(1);
      gl.bindFramebuffer(gl.FRAMEBUFFER, depthTo); gl.viewport(0, 0, 2048, 1024); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3); gl.useProgram(deep.g); gl.uniformMatrix4fv(deep.u.L, false, L); models(deep); gl.disable(gl.POLYGON_OFFSET_FILL);
      const lamps = (u) => { gl.uniform4fv(u.fire, fires); gl.uniform1i(u.fires, R.fire.length); gl.uniform3fv(u.firec, firec); gl.uniform1f(u.flash, flash); };
      let u = haze.u; gl.disable(gl.DEPTH_TEST); if (!(turn++ % 2) || !me.move) { gl.useProgram(haze.g); gl.bindFramebuffer(gl.FRAMEBUFFER, hazyTo); gl.viewport(0, 0, ...FOG); bind(3, noise, u.noise); gl.uniform3fv(u.eye, eye); gl.uniform3fv(u.key, key); gl.uniform4fv(u.win, win); gl.uniform1f(u.t, t); gl.bindVertexArray(quad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
      /* Which part of the picture each dot shows only changes when the camera moves. Until it has moved by about a tenth of a dot, the last answer still holds. */
      const from0 = frame.at, moved = from0 && from0.pic === pic ? hypot(eye[0] - from0.eye[0], eye[1] - from0.eye[1]) * W / WIDE : 9;
      if (moved > 0.12) { gl.useProgram(find.g); gl.bindFramebuffer(gl.FRAMEBUFFER, frame.fo); gl.viewport(0, 0, W, H); bind(2, pic.far, find.u.far); gl.uniform3fv(find.u.eye, eye); gl.uniform4fv(find.u.win, win); gl.bindVertexArray(quad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); frame.at = { eye: eye.slice(), pic }; me.found = (me.found || 0) + 1; }
      gl.enable(gl.DEPTH_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, frame.ms); gl.viewport(0, 0, W, H); gl.clear(gl.DEPTH_BUFFER_BIT);
      const dark = made.flatMap((o) => o.dark).slice(0, 8), lit = new Float32Array(20), who = made.find((o) => o.spot.person); made.slice(0, 5).forEach((o, i) => { const p = hit(L, [o.at[0], o.at[1] + (o.spot.person ? 1.5 : 0.95), o.at[2]]), b = o.spot.person ? 2.7 : 1.45; lit.set([p[0] * 0.5 + 0.5, p[1] * 0.5 + 0.5, b / 12.2, b / 6.1], i * 4); });
      u = room.u; gl.useProgram(room.g); bind(0, pic.color, u.pic); bind(1, depth, u.dep); bind(2, frame.found, u.found); gl.uniform3fv(u.eye0, frame.at.eye); bind(3, noise, u.noise); bind(5, hazy, u.haze); gl.uniform1i(u.many, dark.length); if (dark.length) { gl.uniform4fv(u.spots, dark.flatMap((d) => d[0])); gl.uniform1fv(u.force, dark.map((d) => d[1])); } gl.uniform1i(u.things, min(5, made.length)); gl.uniform4fv(u.lit, lit); gl.uniformMatrix4fv(u.V, false, V); gl.uniformMatrix4fv(u.L, false, L); gl.uniform3fv(u.eye, eye); gl.uniform4fv(u.win, win); gl.uniform1f(u.t, t); gl.uniform3fv(u.mist, lin(R.mist[0])); gl.uniform1f(u.fog, R.mist[1]); gl.uniform3fv(u.ray, lin(R.rays[0])); gl.uniform1f(u.rays, R.rays[1]); gl.uniform3fv(u.glowc, glowc); gl.uniform1f(u.dark, R.cast * (who ? who.shown : made.length ? made[0].shown : 1)); gl.uniform1f(u.pulse, me.move ? R.pulse || 0 : 0); gl.uniform1f(u.aura, me.aura || 0); gl.uniform1i(u.sky2, R.sky2 || 0); lamps(u); gl.bindVertexArray(quad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (made.length) { const s = (h, p) => lin(h).map((v) => v * p); u = main.u; gl.useProgram(main.g); gl.uniformMatrix4fv(u.V, false, V); gl.uniformMatrix4fv(u.L, false, L); gl.uniform3fv(u.eye, eye); gl.uniform3fv(u.key, key); gl.uniform3fv(u.sky, s(R.sky, R.amb)); gl.uniform3fv(u.low, s(R.low, R.amb)); gl.uniform3fv(u.rim, s(R.rim, R.r)); gl.uniform3fv(u.glowc, glowc); lamps(u); bind(1, depth, u.dep); models(main); }
      /* fire, glows and weather on top; they add light and hide behind whatever is in front */
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.bindVertexArray(quad); u = flame.u; gl.useProgram(flame.g); bind(3, noise, u.noise); gl.uniformMatrix4fv(u.V, false, V); gl.uniform1f(u.t, t);
      const puff = (kind, at, w, h, a, c, pw, seed = 0) => { gl.uniform1f(u.kind, kind); gl.uniform4f(u.at, ...at, 1); gl.uniform2f(u.size, w, h); gl.uniform3fv(u.a, a); gl.uniform3fv(u.b, c); gl.uniform1f(u.pow_, pw); gl.uniform1f(u.seed, seed); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); };
      if (R.flame) { const a = lin(R.flame[0]).map((v) => v ** 0.5), c = firec.map((v) => v ** 0.6); R.fire.forEach((p, i) => { puff(1, [p[0], p[1] + 0.35, p[2] + 0.02], 1.5, 1.5, a, a, 0.3 * fl(i)); puff(0, [p[0], p[1] + 0.82, p[2]], 0.62, 0.95, a, c, 0.95, i * 0.37 + 0.1); puff(0, [p[0], p[1] + 0.48, p[2] + 0.05], 0.42, 0.6, a, c, 0.7, i * 0.61 + 0.5); }); }
      for (const o of made) if (!o.spot.person) { const g = glowc.map((v) => v ** 0.7 * o.shown), y = o.spot.at[1] - 0.18; puff(2, [o.spot.at[0], y + 0.8, o.spot.at[2] - 0.5], 0.8, 0.8, g, g, 0.3, o.spot.at[0]); puff(1, [o.spot.at[0], y + 0.02, o.spot.at[2] + 0.3], 0.7, 0.09, g, g, 0.5); }
      if (me.aura) puff(1, [0, FLOOR + 0.05, 0.4], 1.3, 0.22, glowc, glowc, 1.1 * me.aura);
      if (me.move) { const [kind, many, col] = R.bits; u = bits.u; gl.useProgram(bits.g); gl.uniformMatrix4fv(u.V, false, V); gl.uniform1f(u.t, t); gl.uniform1f(u.kind, ['dust', 'ember', 'snow', 'rain', 'mote'].indexOf(kind)); gl.uniform3fv(u.col, lin(col).map((v) => v ** 0.6)); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, me.calm ? many >> 1 : many); }
      gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, frame.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, frame.fa); gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      u = blur.u; gl.useProgram(blur.g); gl.viewport(0, 0, frame.w, frame.h); for (const [src, to, d, c] of [[frame.a, frame.f1, [1.6 / frame.w, 0], name === 'ivory' ? 0.93 : 0.66], [frame.b1, frame.f2, [0, 1.6 / frame.h], 0], [frame.b2, frame.f1, [3.4 / frame.w, 0], 0], [frame.b1, frame.f2, [0, 3.4 / frame.h], 0]]) { gl.bindFramebuffer(gl.FRAMEBUFFER, to); bind(0, src, u.map); gl.uniform2f(u.dir, ...d); gl.uniform1f(u.cutoff, c); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
      u = last.u; gl.useProgram(last.g); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); bind(0, frame.a, u.map); bind(4, frame.b2, u.soft); gl.uniform1f(u.dim, dim * (me.move ? mix(0.45, 1, ease(0, 0.5, t - born)) : 1)); gl.uniform1f(u.t, me.move ? t : 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      me.frames++; if (me.frames === 1 && me.first) me.first(); if (me.after) me.after();
    }
    /* A point in the room to a place on the moving picture, in %. */
    const spotOf = (x, y, z) => { if (!V) return place(x, y, z); const c = [x, y, z, 1], w = V[3] * x + V[7] * y + V[11] * z + V[15], X = (V[0] * c[0] + V[4] * c[1] + V[8] * c[2] + V[12]) / w, Y = (V[1] * c[0] + V[5] * c[1] + V[9] * c[2] + V[13]) / w; return [50 + X * 50, 50 - Y * 50, 12 / (12 - z)]; };
    /* Frames land on every screen refresh, or every second or third one, always evenly: 60 to 80 a second on any screen. If the computer can't keep up it draws less often, never less sharply. */
    function tick(ms) {
      queued = 0; if (dead || !canvas.isConnected) return; const again = () => { queued = requestAnimationFrame(tick); };
      if (!ok || !me.move) { was = 0; paint(); if (ok && me.move) again(); return; }
      if (me.seenAt) { const g = ms - me.seenAt; if (g > 2 && g < 60) { gaps.push(g); if (gaps.length >= 40) { gaps.sort((a, b) => a - b); const h = gaps[6]; hz = hz ? min(hz * 1.02, h) : h; gaps = []; const b = max(1, Math.round(1000 / 75 / hz)); if (b !== base) { pace = max(b, pace + b - base); base = b; } } } } me.seenAt = ms;
      if (was && hz && ms - was < (pace - 0.5) * hz) return again();
      if (me.calm && was && ms - was < 30) return again();
      const gap = was ? ms - was : 16, even = hz ? pace * hz : gap, d = min(0.05, (abs(gap - even) < hz * 0.6 ? even : gap) / 1000), first = !was; was = ms; t += d;
      const k = 1 - Math.exp(-d * 3.2); for (const i of [0, 1]) { look[i] += (want[i] - look[i]) * k; cam[i] += ((me.calm ? 0 : want[i]) - cam[i]) * k * 0.6; } me.aura = (me.aura || 0) + ((pose === 'float' ? 1 : 0) - (me.aura || 0)) * k;
      for (const o of made) { if (o.shown < 1 && drawn > 1) o.shown = min(1, o.shown + d / 0.45); if (o.spot.person) { if (!o.held && pose === 'throne') o.turn += (0 - o.turn) * k * 0.5; } else if (!o.held && o.spun) { o.spun = Math.atan2(sin(o.spun), cos(o.spun)) * (1 - k * 0.35); } }
      drawn++; if (hz && !first && !me.calm) {
        slow += min(gap, 1000); count++; const each = slow / count;
        if (slow > 1200 && count > 3) {
          if (each > pace * hz * 1.3) { good = 0; if (pace * hz < 30) pace++; else if (each > 70) { if (me.q > 0.5) me.q *= 0.7; else { me.move = false; me.stopped = true; } } } // the last two only without a working graphics card
          else if (pace > base && (good += slow) > 8000 * (me.falls = me.falls || 1)) { pace--; good = 0; me.falls *= 2; }
          slow = count = 0;
        }
      }
      paint(); if (seen && me.on) again(); else { was = 0; me.seenAt = 0; }
    }
    /* A picture of what is on show right now, drawn once more at a bigger size. */
    function snap(w) {
      if (dead || !ok || !me.frames) return null; const after = me.after, c = document.createElement('canvas'); c.width = w; c.height = Math.round(w / 2.4); me.after = null; me.big = [c.width, c.height];
      try { paint(); c.getContext('2d').drawImage(canvas, 0, 0); } finally { me.big = null; me.after = after; paint(); } return dead ? null : c;
    }
    const redraw = () => { if (!queued && !dead) queued = requestAnimationFrame(tick); };
    const drop = (o) => { o.buf.forEach((b) => gl.deleteBuffer(b)); gl.deleteVertexArray(o.vao); o.tex.forEach((x) => gl.deleteTexture(x)); };
    const sized = new ResizeObserver(redraw); sized.observe(canvas); const watch = new IntersectionObserver((l) => { seen = l[l.length - 1].isIntersecting; if (seen) redraw(); }); watch.observe(canvas);
    const picture = async (u, near) => { const b = await createImageBitmap(await (await fetch(u)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: 'flipY' }); if (dead) return null; const x = tex(1, 1, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, null, near); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, b); return x; };
    /* Shows a room. Its two pictures are read once. */
    async function go(k, url) { if (!ROOMS[k]) return false; const fresh = !me.frames; if (!pictures.has(k)) { const p = {}; pictures.set(k, p); p.wait = Promise.all([picture(url(`${k}.jpg`)), picture(url(`${k}.webp`), true)]).then(async ([c, f]) => {
      await ready; if (dead) return; const w = 1440, h = 600, wide = tex(w, h, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, null, true), to = target(wide); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.useProgram(grow.g); gl.viewport(0, 0, w, h); bind(0, f, grow.u.map); gl.bindVertexArray(quad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(to); gl.deleteTexture(f); p.color = c; p.far = wide;
    }); } me.next = k; try { await pictures.get(k).wait; } catch (e) { pictures.delete(k); throw e; } if (dead || me.next !== k) return false; if (name !== k && !fresh) born = t; name = k; R = ROOMS[k]; redraw(); return true; }
    const strike = (k) => { if (!POSES[k] || k === pose) return; from = now(); since = t; pose = k; if (!me.move) from = null; const o = made.find((q) => q.spot.person); if (o && k === 'throne') o.turn = Math.atan2(sin(o.turn), cos(o.turn)); redraw(); };
    return { me, ready, snap, get rate() { return hz ? 1000 / hz / pace : 0; }, add, redraw, go, spotOf, strike, face: (x, y) => { want[0] = clamp(x, -1, 1); want[1] = clamp(y, -1, 1); }, clear: () => { made.splice(0).forEach(drop); redraw(); }, get list() { return made; }, get dead() { return dead; }, get pose() { return pose; }, end: () => { sized.disconnect(); watch.disconnect(); cancelAnimationFrame(queued); dead = true; gl.getExtension('WEBGL_lose_context')?.loseContext(); } };
  }
  const bytes = (u) => { const s = atob(u), o = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i); return o; };
  /* What the service worker sent, ready to draw. */
  async function unpack(r, person) {
    const m = await calmly(reading(r.obj)); if (!m) throw new Error('empty model');
    const pics = new Map(await Promise.all(Object.entries(r.pics).map(async ([k, u]) => [k, await createImageBitmap(new Blob([bytes(u)]), { premultiplyAlpha: 'none', imageOrientation: 'flipY' })])));
    return { m, mats: readMtl(r.mtl), pics, dir: r.dir, ...(person ? { rig: (await calmly(rigging(m))) || 0 } : {}) };
  }
  root.TallyFigure = { view, unpack, place, readObj, readMtl, fit, card, rig, bones, bodyScale, POSES, ROOMS };
})(globalThis);
