/* Theme scenes: snow, bats, stars, petals and gold leaf with real depth, drawn on the graphics card behind Tally's own window.
   Every position is worked out in the shader, so a frame costs the page two draw calls however much is falling.
   It draws only while the panel is open, never faster than 60 times a second. It thins itself out only when it has checked that it is what's slowing things down, and fills back up later. */
(function (root) {
  'use strict';
  const SCENES = { christmas: { mode: 0, n: 520 }, halloween: { mode: 1, n: 190 }, midnight: { mode: 2, n: 700 }, sakura: { mode: 3, n: 190 }, gold: { mode: 4, n: 300 }, roblox: { mode: 5, n: 30 } };
  let pale = false; // Roblox's light mode, for the Normal theme's blocks

  const VERT = `
attribute vec4 a, b; uniform float T, M, H, W; uniform vec2 P;
varying vec4 v; varying vec2 r; varying float s;
void main() {
  float kind = a.w, z = a.z, lean = 0., k = 1. / (1. + 2.4 * z), q = 6.2832, rot = b.x * q, flip = 1., al = 1., sz = 10.; vec2 p = a.xy; s = 1.;
  if (M < .5) {
    p += vec2(T * .014 + .03 * sin(T * (.4 + b.z * .6) + b.w * q), T * (.07 + .04 * b.y)) * k;
    rot += T * (b.x - .5) * 1.4; flip = a.w > .5 && a.w < 2.5 ? cos(T * (.5 + b.y) + b.z * q) * .45 + .55 : 1.;
    sz = (a.w > 2.5 ? 58. : a.w > .5 ? 44. : 16.) * k * (.6 + .7 * b.w); al = a.w > 2.5 ? .26 * k : .35 + .6 * k;
  } else if (M < 1.5) {
    if (a.w > 1.5) {
      float d = b.x > .5 ? 1. : -1.; p = vec2(a.x + d * T * (.035 + .03 * b.y) * k, a.y * .6 + .05 * sin(T * (.7 + b.z) + b.w * q) + .02 * sin(T * 2.3 + b.y * q));
      rot = .22 * sin(T * .9 + b.w * q); kind = 2. + step(0., sin(T * (8. + 5. * b.z) + b.w * q)); sz = 100. * k * (.55 + .6 * b.w); al = .35 + .65 * k;
    } else {
      p += vec2(.035 * sin(T * (.5 + b.z) + b.w * q), -T * (.03 + .05 * b.y)) * k; sz = (9. + 18. * b.w) * k;
      al = (.45 + .55 * sin(T * (2. + 4. * b.z) + b.x * q)) * smoothstep(0., .5, fract(p.y));
    }
  } else if (M < 2.5) {
    z = fract(a.z - T * .022); float e = 1. / (.12 + z); p = .5 + (a.xy - .5) * e * .62;
    sz = (a.w > .5 ? 22. : 7.) * (.5 + b.w) * min(e, 3.4) * .55; al = (1. - z) * smoothstep(.0, .06, z) * (.62 + .38 * sin(T * (.8 + 2.4 * b.y) + b.x * q)); k = e * .2; rot = 0.;
  } else if (M > 4.5) {
    kind = 5.; p += vec2(.02 * sin(T * (.12 + b.z * .1) + b.w * q), -T * (.006 + .009 * b.y)) * (k + .3); rot = b.x * q + T * (.1 + .16 * b.z) * (b.y > .5 ? 1. : -1.); lean = .62 + .3 * sin(b.z * q + T * .13);
    sz = (62. + 108. * b.w * b.w) * (.35 + k); al = .22 + .78 * k; s = (b.y > .8 ? 1. : 0.) + 2. * W;
  } else if (M < 3.5) {
    p += vec2(T * (.022 + .02 * b.z) + .05 * sin(T * (.35 + b.z * .4) + b.w * q), T * (.035 + .03 * b.y)) * k;
    rot += T * (b.x - .5) * 1.8; float f = T * (.8 + 1.3 * b.y) + b.z * q; flip = cos(f); s = .86 + .14 * sin(f); sz = 56. * k * (.55 + .6 * b.w); al = .55 + .45 * k;
  } else {
    p += vec2(.03 * sin(T * (.3 + b.z * .4) + b.w * q), (a.w > .5 ? 1. : -.35) * T * (.018 + .022 * b.y)) * k;
    float f = T * (.9 + 1.6 * b.y) + b.z * q; rot += T * (b.x - .5); flip = a.w > .5 ? cos(f) : 1.; s = a.w > .5 ? .55 + .95 * pow(abs(sin(f)), 6.) : 1.;
    sz = (a.w > .5 ? 34. : 17.) * k * (.5 + .8 * b.w); al = a.w > .5 ? .35 + .6 * k : .25 + .7 * pow(.5 + .5 * sin(T * (1. + 2. * b.y) + b.x * q), 3.);
  }
  if (M < 1.5 || M > 2.5) p = fract(p) * 1.14 - .07;
  p += P * .028 * k;
  gl_Position = vec4(p.x * 2. - 1., 1. - p.y * 2., 0., 1.); gl_PointSize = sz * H;
  v = vec4(kind, flip, clamp(al, 0., 1.), lean); r = vec2(cos(rot), sin(rot));
}`;
  const FRAG = `
precision mediump float; uniform sampler2D A; varying vec4 v; varying vec2 r; varying float s;
/* A studded block, solid: each point looks along a ray and finds which face it meets. */
vec4 block(vec2 g) {
  float ca = cos(v.w), sa = sin(v.w); vec3 o = vec3(g.x, -g.y, 0.) * 2.1 + vec3(0., 0., 2.), d = vec3(0., 0., -1.);
  o = vec3(o.x, ca * o.y + sa * o.z, ca * o.z - sa * o.y); d = vec3(d.x, ca * d.y + sa * d.z, ca * d.z - sa * d.y);
  o = vec3(r.x * o.x - r.y * o.z, o.y, r.y * o.x + r.x * o.z); d = vec3(r.x * d.x - r.y * d.z, d.y, r.y * d.x + r.x * d.z) + 1e-4;
  vec3 e = (-.5 * sign(d) - o) / d, f = (.5 * sign(d) - o) / d; float n = max(e.x, max(e.y, e.z)); if (n > min(f.x, min(f.y, f.z))) return vec4(0.);
  vec3 h = o + d * n, m = e.x >= n ? vec3(1., 0., 0.) : e.y >= n ? vec3(0., 1., 0.) : vec3(0., 0., 1.), w = -sign(d) * m; vec2 c = m.x > .5 ? h.yz : m.y > .5 ? h.xz : h.xy;
  w = vec3(r.x * w.x + r.y * w.z, w.y, r.x * w.z - r.y * w.x); w = vec3(w.x, ca * w.y - sa * w.z, sa * w.y + ca * w.z);
  float lit = .34 + .72 * max(0., dot(w, vec3(-.42, .76, .5))), rim = smoothstep(.44, .49, max(abs(c.x), abs(c.y))), l = length(c), stud = smoothstep(.27, .25, l) * .09 + smoothstep(.035, 0., abs(l - .26)) * .12;
  vec3 k = s > 1.5 ? vec3(.86, .885, .93) : vec3(.27, .285, .34); if (mod(s, 2.) > .5) k = vec3(.2, .37, 1.);
  return vec4(k * (lit + stud) + rim * .1, 1.);
}
void main() {
  if (v.x > 4.5) { vec2 g = gl_PointCoord - .5; vec4 c = vec4(0.); for (int i = 0; i < 4; i++) c += block(g + (vec2(mod(float(i), 2.), floor(float(i) / 2.)) - .5) * .009); c *= .25; if (c.a < .01) discard; gl_FragColor = min(c, 1.) * v.z; return; }
  vec2 q = gl_PointCoord - .5; q = vec2(q.x * r.x + q.y * r.y, q.y * r.x - q.x * r.y); q.x /= max(.1, abs(v.y));
  if (abs(q.x) > .49 || abs(q.y) > .49) discard;
  float k = floor(v.x + .5); vec4 c = texture2D(A, (q + .5 + vec2(mod(k, 2.), floor(k / 2.))) * .5);
  gl_FragColor = vec4(min(c.rgb * s, vec3(c.a)), c.a) * v.z;
}`;
  /* Soft light behind everything. Worked out at 256 by 144 and stretched, which blurs it for free. */
  const QUAD = 'attribute vec4 a; varying vec2 u; void main() { u = a.xy * .5 + .5; gl_Position = vec4(a.xy, 0., 1.); }';
  const SKY = `
precision mediump float; varying vec2 u; uniform float T, M;
float h(vec2 p) { return fract(sin(dot(p, vec2(12.99, 78.23))) * 4375.85); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
float fb(vec2 p) { return n(p) * .55 + n(p * 2.1 + 7.) * .3 + n(p * 4.3 + 3.) * .15; }
void main() {
  vec3 c = vec3(0.); float a = 0.;
  if (M < .5) { a = .2 * pow(1. - u.y, 2.) + .1 * fb(u * 3. + vec2(T * .03, 0.)); c = mix(vec3(.62, .85, 1.), vec3(1., .82, .55), pow(1. - u.y, 3.)); }
  else if (M < 1.5) { float f = fb(vec2(u.x * 3.2 - T * .045, u.y * 4. + T * .02)); a = smoothstep(.12, 1., f + .42 - u.y * .7) * .55; c = mix(vec3(.5, .2, .72), vec3(1., .46, .08), smoothstep(.55, 0., u.y) * f * 1.2); }
  else if (M < 2.5) {
    float w = fb(vec2(u.x * 2.4 + T * .02, T * .045)), y = u.y - .5 - .32 * w, ray = .55 + .45 * n(vec2(u.x * 16. + T * .16, T * .12));
    a = exp(-max(y, 0.) * 6.) * smoothstep(-.06, .05, y) * ray * .55; c = mix(vec3(.16, .95, .72), vec3(.48, .32, 1.), clamp(y * 3.2 + w * .4, 0., 1.));
    float i = floor(T / 5.), g = fract(T / 5.) * 5.; vec2 o = vec2(.15 + .6 * h(vec2(i, 3.)), .72 + .24 * h(vec2(i, 9.))), d = normalize(vec2(1., -.42)), m = (u - o) * vec2(1.78, 1.); float l = dot(m, d), hd = g * 1.5;
    float st = smoothstep(.012, 0., abs(m.x * d.y - m.y * d.x)) * smoothstep(hd - .34, hd, l) * step(l, hd) * smoothstep(.75, .3, g); c = mix(c, vec3(.9, .95, 1.), st); a = max(a, st * .9);
  }
  else if (M < 3.5) { float y = u.x * .9 + u.y; a = (.5 + .5 * sin(y * 9. + T * .12)) * (.5 + .5 * sin(y * 5.3 - T * .09)) * .3 * u.y; c = vec3(1., .72, .84); }
  else if (M > 4.5) { a = .055 * u.y * u.y; c = vec3(.62, .74, 1.); }
  else { float d = fract(T * .055) * 3.4 - .7, y = u.x + u.y * .5; a = exp(-pow((y - d) * 5., 2.)) * .24 + .16 * pow(1. - u.y, 2.); c = vec3(1., .77, .32); }
  gl_FragColor = vec4(c * a, a);
}`;
  const SHOW = 'precision mediump float; varying vec2 u; uniform sampler2D A; void main() { gl_FragColor = texture2D(A, u); }';

  /* Four small pictures per theme, drawn once. */
  const S = 128;
  function sprites(theme) {
    const c = document.createElement('canvas'); c.width = c.height = S * 2; const x = c.getContext('2d');
    const at = (i, f) => { x.save(); x.beginPath(); x.rect((i % 2) * S, (i >> 1) * S, S, S); x.clip(); x.translate((i % 2) * S + S / 2, (i >> 1) * S + S / 2); f(); x.restore(); };
    const glow = (i, stops, rad = 58) => at(i, () => { const g = x.createRadialGradient(0, 0, 0, 0, 0, rad); stops.forEach(([p, k]) => g.addColorStop(p, k)); x.fillStyle = g; x.fillRect(-64, -64, 128, 128); });
    const flake = (i, twigs) => at(i, () => { x.strokeStyle = '#fff'; x.lineWidth = 6; x.lineCap = 'round'; for (let k = 0; k < 6; k++) { x.rotate(Math.PI / 3); x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -52); for (const [y, l] of twigs) { x.moveTo(-l, y - l * 0.7); x.lineTo(0, y); x.lineTo(l, y - l * 0.7); } x.stroke(); } });
    const petal = (i, one, two, notch) => at(i, () => { const g = x.createLinearGradient(0, -50, 0, 50); g.addColorStop(0, one); g.addColorStop(1, two); x.fillStyle = g; x.beginPath(); x.moveTo(0, 52); x.bezierCurveTo(-52, 22, -42, -36, -notch, -50); x.quadraticCurveTo(-3, -44, 0, -34); x.quadraticCurveTo(3, -44, notch, -50); x.bezierCurveTo(42, -36, 52, 22, 0, 52); x.fill(); x.strokeStyle = '#ffffff66'; x.lineWidth = 2.5; x.beginPath(); x.moveTo(0, 44); x.lineTo(0, -20); x.stroke(); });
    if (theme === 'christmas') { glow(0, [[0, '#fff'], [0.35, '#fffd'], [1, '#fff0']]); flake(1, [[-20, 13], [-36, 11]]); flake(2, [[-28, 18]]); glow(3, [[0, '#fffc'], [0.6, '#fff6'], [1, '#fff0']]); }
    if (theme === 'halloween') {
      glow(0, [[0, '#fff3c4'], [0.2, '#ffb84d'], [0.45, '#f07a13aa'], [1, '#f07a1300']]); glow(1, [[0, '#ffd9a0'], [0.25, '#ff7a1c'], [1, '#c23a0000']]);
      // Wings up, then wings down. dy is how far the wing tips sit from the body.
      const bat = (i, dy) => at(i, () => {
        const g = x.createLinearGradient(0, -34, 0, 34); g.addColorStop(0, '#8a5cc0'); g.addColorStop(1, '#3a2060'); x.fillStyle = g; x.strokeStyle = '#ff9a3ccc'; x.lineWidth = 2; x.lineJoin = 'round';
        x.beginPath(); x.moveTo(0, -9); x.lineTo(4, -17); x.lineTo(8, -8);
        x.quadraticCurveTo(24, -14 + dy * 0.7, 61, dy); x.quadraticCurveTo(50, 4 + dy * 0.7, 45, 13 + dy * 0.55); x.quadraticCurveTo(37, 3 + dy * 0.5, 29, 13 + dy * 0.35); x.quadraticCurveTo(20, 5 + dy * 0.25, 9, 11); x.lineTo(0, 19);
        x.lineTo(-9, 11); x.quadraticCurveTo(-20, 5 + dy * 0.25, -29, 13 + dy * 0.35); x.quadraticCurveTo(-37, 3 + dy * 0.5, -45, 13 + dy * 0.55); x.quadraticCurveTo(-50, 4 + dy * 0.7, -61, dy); x.quadraticCurveTo(-24, -14 + dy * 0.7, -8, -8); x.lineTo(-4, -17); x.closePath(); x.fill(); x.stroke();
        x.fillStyle = '#ffb347'; for (const e of [-3, 3]) { x.beginPath(); x.arc(e, -4, 1.7, 0, 7); x.fill(); }
      });
      bat(2, -30); bat(3, 20);
    }
    if (theme === 'midnight') { glow(0, [[0, '#fff'], [0.3, '#dfe7ff'], [1, '#9db4ff00']]); const star = (i, k) => { glow(i, [[0, '#fff'], [0.12, '#fff'], [0.3, k + '66'], [1, k + '00']], 44); at(i, () => { x.fillStyle = '#ffffffc0'; for (let j = 0; j < 2; j++) { x.rotate(Math.PI / 2); x.beginPath(); x.moveTo(-60, 0); x.quadraticCurveTo(0, -4, 60, 0); x.quadraticCurveTo(0, 4, -60, 0); x.fill(); } }); }; star(1, '#8fb0ff'); star(2, '#c9a4ff'); star(3, '#8ff0ff'); }
    if (theme === 'sakura') { petal(0, '#ffd3e1', '#f08bb0', 15); petal(1, '#ffc0d5', '#ea6f9c', 11); petal(2, '#ffe6ee', '#f7a9c4', 18); petal(3, '#ffb3cd', '#e0598c', 13); }
    if (theme === 'gold') { glow(0, [[0, '#fffbe6'], [0.2, '#ffe08a'], [1, '#dcb04a00']]); const leaf = (i, pts) => at(i, () => { const g = x.createLinearGradient(-50, -50, 50, 50); g.addColorStop(0, '#fff0b8'); g.addColorStop(0.5, '#dcab3c'); g.addColorStop(1, '#a87718'); x.fillStyle = g; x.beginPath(); pts.forEach(([p, q], j) => (j ? x.lineTo(p, q) : x.moveTo(p, q))); x.fill(); }); leaf(1, [[-40, -30], [22, -46], [46, 10], [4, 44], [-44, 20]]); leaf(2, [[-20, -50], [38, -18], [22, 46], [-42, 26]]); 
      // A struck coin: milled edge, raised rim, and Tally's mark
      at(3, () => { const g = x.createLinearGradient(-46, -46, 46, 46); g.addColorStop(0, '#fff3c0'); g.addColorStop(0.45, '#e2b34a'); g.addColorStop(1, '#9a6a14'); x.fillStyle = '#8a5d10'; x.beginPath(); x.arc(0, 0, 52, 0, 7); x.fill(); x.strokeStyle = '#f4d27a'; x.lineWidth = 3; x.setLineDash([3, 4]); x.beginPath(); x.arc(0, 0, 50, 0, 7); x.stroke(); x.setLineDash([]); x.fillStyle = g; x.beginPath(); x.arc(0, 0, 47, 0, 7); x.fill(); x.strokeStyle = '#fff6cf'; x.lineWidth = 2.5; x.beginPath(); x.arc(0, 0, 38, 0, 7); x.stroke(); x.strokeStyle = '#8f6312'; x.lineWidth = 11; x.lineCap = 'round'; x.beginPath(); x.moveTo(-19, -15); x.lineTo(19, -15); x.moveTo(0, -15); x.lineTo(0, 20); x.stroke(); x.strokeStyle = '#fff3c0'; x.lineWidth = 5; x.beginPath(); x.moveTo(-19, -17); x.lineTo(19, -17); x.moveTo(0, -17); x.lineTo(0, 18); x.stroke(); });
    }
    return c;
  }
  const kindOf = { roblox: () => 5, christmas: (q) => (q < 0.7 ? 0 : q < 0.82 ? 1 : q < 0.94 ? 2 : 3), halloween: (q) => (q < 0.45 ? 0 : q < 0.8 ? 1 : 2), midnight: (q) => (q < 0.86 ? 0 : 1 + Math.floor((q - 0.86) / 0.047)), sakura: (q) => Math.floor(q * 4), gold: (q) => (q < 0.6 ? 0 : 1 + Math.floor((q - 0.6) / 0.134)) };

  /* The same start every time. Far ones come first, so near ones are drawn over them. */
  function scatter(theme, n) {
    let q = 7; const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647, l = [];
    for (let i = 0; i < 40; i++) rnd();
    for (let i = 0; i < n; i++) l.push([rnd(), rnd(), rnd(), kindOf[theme](rnd()), rnd(), rnd(), rnd(), rnd()]);
    return l.sort((a, b) => b[2] - a[2]);
  }

  /* For a Chrome with graphics acceleration turned off: the same movement worked out here, with fewer, nearer things and a still sky. */
  const LIGHT = { christmas: 300, halloween: 130, midnight: 420, sakura: 130, gold: 230, roblox: 22 };
  function sketcher(canvas) {
    const x = canvas.getContext('2d', { willReadFrequently: true }); if (!x) return null; // kept in ordinary memory, where this Chrome draws from
    const { sin, cos, abs, min, max, pow, PI } = Math, Q = PI * 2, fr = (v) => v - Math.floor(v), ease = (a, b, v) => { v = min(1, max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
    let mode = 0, l = [], cells = [], sky = null;
    const at = (o, T) => {
      const [X, Y, Z, K, bx, by, bz, bw] = o; let k = 1 / (1 + 2.4 * Z), px = X, py = Y, rot = bx * Q, flip = 1, al = 1, sz, kind = K;
      if (mode === 0) { px += (T * .014 + .03 * sin(T * (.4 + bz * .6) + bw * Q)) * k; py += T * (.07 + .04 * by) * k; rot += T * (bx - .5) * 1.4; if (K > .5 && K < 2.5) flip = cos(T * (.5 + by) + bz * Q) * .45 + .55; sz = (K > 2.5 ? 60 : K > .5 ? 46 : 17) * k * (.6 + .7 * bw); al = K > 2.5 ? .3 * k : .45 + .55 * k; }
      else if (mode === 1) {
        if (K > 1.5) { px = X + (bx > .5 ? 1 : -1) * T * (.035 + .03 * by) * k; py = Y * .6 + .05 * sin(T * (.7 + bz) + bw * Q) + .02 * sin(T * 2.3 + by * Q); rot = .22 * sin(T * .9 + bw * Q); kind = sin(T * (8 + 5 * bz) + bw * Q) >= 0 ? 3 : 2; sz = 100 * k * (.55 + .6 * bw); al = .35 + .65 * k; }
        else { px += .035 * sin(T * (.5 + bz) + bw * Q) * k; py -= T * (.03 + .05 * by) * k; sz = (12 + 24 * bw) * k; al = (.45 + .55 * sin(T * (2 + 4 * bz) + bx * Q)) * ease(0, .5, fr(py)); }
      } else if (mode === 2) { const z = fr(Z - T * .022), e = 1 / (.12 + z); px = .5 + (X - .5) * e * .62; py = .5 + (Y - .5) * e * .62; sz = (K > .5 ? 24 : 8) * (.5 + bw) * min(e, 3.4) * .55; al = (1 - z) * ease(0, .06, z) * (.62 + .38 * sin(T * (.8 + 2.4 * by) + bx * Q)); k = e * .2; rot = 0; }
      else if (mode === 3) { px += (T * (.022 + .02 * bz) + .05 * sin(T * (.35 + bz * .4) + bw * Q)) * k; py += T * (.035 + .03 * by) * k; rot += T * (bx - .5) * 1.8; flip = cos(T * (.8 + 1.3 * by) + bz * Q); sz = 58 * k * (.55 + .6 * bw); al = .6 + .4 * k; }
      else { px += .03 * sin(T * (.3 + bz * .4) + bw * Q) * k; py += (K > .5 ? 1 : -.35) * T * (.018 + .022 * by) * k; const f = T * (.9 + 1.6 * by) + bz * Q; rot += T * (bx - .5); if (K > .5) flip = cos(f); sz = (K > .5 ? 36 : 18) * k * (.5 + .8 * bw); al = K > .5 ? .35 + .6 * k : .25 + .7 * pow(.5 + .5 * sin(T * (1 + 2 * by) + bx * Q), 3); }
      if (mode !== 2) { px = fr(px) * 1.14 - .07; py = fr(py) * 1.14 - .07; }
      return [px, py, k, sz, rot, flip, al, kind];
    };
    /* The Normal theme's blocks, face by face. */
    const CORNER = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], FACE = [[[0, 1, 2, 3], [0, 0, -1]], [[5, 4, 7, 6], [0, 0, 1]], [[4, 0, 3, 7], [-1, 0, 0]], [[1, 5, 6, 2], [1, 0, 0]], [[3, 2, 6, 7], [0, 1, 0]], [[4, 5, 1, 0], [0, -1, 0]]];
    function blocks(T, part, mx, my, w, h, H) {
      for (let i = l.length - Math.round(l.length * part); i < l.length; i++) {
        const [X, Y, Zd, , bx, by, bz, bw] = l[i], k = 1 / (1 + 2.4 * Zd), px = (fr(X + .02 * sin(T * (.12 + bz * .1) + bw * Q) * (k + .3)) * 1.14 - .07 + mx * .028 * k) * w, py = (fr(Y - T * (.006 + .009 * by) * (k + .3)) * 1.14 - .07 + my * .028 * k) * h, sz = (62 + 108 * bw * bw) * (.35 + k) * H / 4.2;
        const a = bx * Q + T * (.1 + .16 * bz) * (by > .5 ? 1 : -1), e = .62 + .3 * sin(bz * Q + T * .13), ca = cos(a), sa = sin(a), ce = cos(e), se = sin(e), turn = ([p, q, r]) => { const u = ca * p + sa * r, v = ca * r - sa * p; return [u, ce * q - se * v, se * q + ce * v]; };
        const pts = CORNER.map(turn), base = by > .8 ? [51, 94, 255] : pale ? [219, 226, 237] : [69, 73, 87]; x.globalAlpha = .22 + .78 * k;
        for (const [f, n] of FACE) { const m = turn(n); if (m[2] <= 0.01) continue; const lit = .34 + .72 * max(0, -.42 * m[0] + .76 * m[1] + .5 * m[2]); x.fillStyle = `rgb(${base.map((c) => min(255, c * lit) | 0)})`; x.beginPath(); f.forEach((c, j) => { const u = px + pts[c][0] * sz, v = py - pts[c][1] * sz; j ? x.lineTo(u, v) : x.moveTo(u, v); }); x.closePath(); x.fill(); x.strokeStyle = pale ? '#ffffff90' : '#ffffff1c'; x.lineWidth = 1; x.stroke(); }
      }
      x.globalAlpha = 1;
    }
    return {
      light: true,
      load(theme) {
        mode = SCENES[theme].mode; l = scatter(theme, LIGHT[theme]); const s = sprites(theme);
        cells = [0, 1, 2, 3].map((i) => { const c = document.createElement('canvas'); c.width = c.height = 64; c.getContext('2d', { willReadFrequently: true }).drawImage(s, (i % 2) * S, (i >> 1) * S, S, S, 0, 0, 64, 64); return c; });
        sky = skyOf(theme);
      },
      draw(T, part, mx, my) {
        const w = canvas.width, h = canvas.height, H = max(.35, h / 950); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, w, h); x.globalAlpha = 1;
        // The sky drifts slowly inside a slightly larger frame.
        if (sky) x.drawImage(sky, w * (-.06 + .055 * sin(T * .16)), h * (-.05 + .045 * cos(T * .11)), w * 1.12, h * 1.1);
        if (mode === 5) return blocks(T, part, mx, my, w, h, H);
        for (let i = l.length - Math.round(l.length * part); i < l.length; i++) {
          const [px, py, k, sz, rot, flip, al, kind] = at(l[i], T), X = (px + mx * .028 * k) * w, Y = (py + my * .028 * k) * h, z = sz * H;
          if (al <= .02 || X < -z || Y < -z || X > w + z || Y > h + z) continue;
          x.globalAlpha = min(1, al);
          if (!rot) x.setTransform(1, 0, 0, 1, X, Y); else { const c = cos(rot), s = sin(rot), f = abs(flip) < .1 ? .1 : flip; x.setTransform(c * f, s * f, -s, c, X, Y); }
          x.drawImage(cells[kind], -z / 2, -z / 2, z, z);
        }
        if (mode === 2) {
          // One shooting star every four seconds
          const n = Math.floor(T / 4), g = fr(T / 4) * 4, r = (v) => fr(sin(n * 12.99 + v) * 4375.85); if (g > 1.1) return;
          const X = (.05 + .7 * r(1) + g * .42) * w, Y = (.04 + .3 * r(2)) * h + g * .2 * w, L = .13 * w * min(1, g * 4); x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1 - ease(.6, 1.1, g);
          const c = x.createLinearGradient(X, Y, X - L, Y - L * .476); c.addColorStop(0, '#fff'); c.addColorStop(1, '#9db4ff00'); x.strokeStyle = c; x.lineWidth = max(1.5, 3 * H); x.lineCap = 'round'; x.beginPath(); x.moveTo(X, Y); x.lineTo(X - L, Y - L * .476); x.stroke();
        }
      },
    };
  }

  function painter(canvas, opts) {
    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'low-power', ...opts });
    if (!gl) return null;
    const prog = (vs, fs) => {
      const p = gl.createProgram();
      for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); gl.attachShader(p, o); }
      gl.bindAttribLocation(p, 0, 'a'); gl.bindAttribLocation(p, 1, 'b'); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error('shader');
      return { p, u: (n) => gl.getUniformLocation(p, n) };
    };
    const tex = (w, h, src) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_MIN_FILTER, src ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v); if (src) { gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); gl.generateMipmap(gl.TEXTURE_2D); } else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); return t; };
    let dots, sky, show, quad, small, frame;
    try { dots = prog(VERT, FRAG); sky = prog(QUAD, SKY); show = prog(QUAD, SHOW); } catch { return null; }
    const U = { T: dots.u('T'), M: dots.u('M'), H: dots.u('H'), W: dots.u('W'), P: dots.u('P'), sT: sky.u('T'), sM: sky.u('M') };
    quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 0, 1, 3, -1, 0, 1, -1, 3, 0, 1]), gl.STATIC_DRAW);
    small = tex(256, 144); frame = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, small, 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.enableVertexAttribArray(0);
    const seeds = gl.createBuffer(); let sheet = null, scene = null, turn = 0;
    return {
      gl,
      load(theme) {
        scene = SCENES[theme]; if (sheet) gl.deleteTexture(sheet); sheet = tex(0, 0, sprites(theme)); turn = 0;
        gl.bindBuffer(gl.ARRAY_BUFFER, seeds); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(scatter(theme, scene.n).flat()), gl.STATIC_DRAW);
      },
      draw(t, part, mx, my) {
        const w = canvas.width, h = canvas.height;
        gl.disableVertexAttribArray(1); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
        if (turn++ % 2 === 0) { gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.viewport(0, 0, 256, 144); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.useProgram(sky.p); gl.uniform1f(U.sT, t); gl.uniform1f(U.sM, scene.mode); gl.drawArrays(gl.TRIANGLES, 0, 3); }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(show.p); gl.bindTexture(gl.TEXTURE_2D, small); gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.enableVertexAttribArray(1); gl.bindBuffer(gl.ARRAY_BUFFER, seeds); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);
        gl.useProgram(dots.p); gl.bindTexture(gl.TEXTURE_2D, sheet); gl.uniform1f(U.T, t); gl.uniform1f(U.M, scene.mode); gl.uniform1f(U.H, Math.max(0.35, h / 950)); gl.uniform1f(U.W, pale ? 1 : 0); gl.uniform2f(U.P, mx, my);
        const n = Math.round(scene.n * part); gl.drawArrays(gl.POINTS, scene.n - n, n);
      },
    };
  }

  /* ---------- The running scene ---------- */
  const STEPS = [[1, 1], [0.6, 1], [0.35, 1], [0.35, 2]]; // share of things drawn, and every how many frames
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let canvas = null, art = null, theme = null, level = 'full', raf = 0, last = 0, clock = 40, step = 0, slow = 0, seen = 0, tick = 0, off = false, light = false, rush = 0;
  let busy = false, test = null, rest = 0, fell = 0, lostAt = 0, losses = 0; // busy: something heavier is open on top. test: a short pause to see whether the scene is to blame
  let px = 0, py = 0, mx = 0, my = 0;
  const stats = { frames: 0, cost: 0 };
  function size() { if (!canvas) return; const k = light ? Math.min(0.7, 1344 / innerWidth) : Math.min(1, 1920 / innerWidth), w = Math.round(innerWidth * k), h = Math.round(innerHeight * k); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } }
  function loop(now) {
    raf = requestAnimationFrame(loop);
    const d = now - last; if (d < 14) return; // 60 a second is plenty on a faster screen
    last = now; if (busy) return; // something in front of the whole scene needs the graphics card, so hold still behind it
    if (d < 400) {
      if (test) {
        // Not drawing for a moment. If the page is just as slow without the scene, the scene isn't the problem and stays as it is.
        test.d += d; if (++test.n < 14) return;
        const without = test.d / test.n, was = test.was; test = null; seen = tick = slow = 0; rest = now + 20000;
        if (without < was * 0.75) { rest = now + 3000; fell = now; if (++step >= STEPS.length) { step = STEPS.length - 1; stop(); if (light) { off = true; canvas.style.opacity = 0; } else lighten(); return; } }
        return;
      }
      if (now < rest) seen = tick = slow = 0;
      else {
        // Judge it over a second at a time. Three slow seconds in a row is worth a closer look; a good half minute brings everything back.
        seen++; tick += d;
        if (tick > 1000) { const each = tick / seen; slow = each > 24 ? slow + 1 : 0; seen = tick = 0; if (slow >= 3) { slow = 0; test = { d: 0, n: 0, was: each }; return; } if (step && !slow && now - fell > 30000) { step--; fell = now; } }
      }
      clock += (d / 1000) * (level === 'calm' ? 0.45 : 1 + rush); rush *= Math.exp(-d / 420);
    }
    const [part, every] = STEPS[step]; if (every > 1 && stats.frames++ % every) return;
    const t0 = performance.now();
    mx += (px - mx) * 0.06; my += (py - my) * 0.06;
    art.draw(clock, part * (level === 'calm' ? 0.45 : 1), mx, my);
    root.TallyDecor?.draw(clock, false, step > 1 || level === 'calm' ? 2 : 1);
    if (every === 1) stats.frames++; stats.cost += performance.now() - t0;
  }
  function stop() { cancelAnimationFrame(raf); raf = 0; test = null; }
  /* The graphics card can't do it here, so carry on with the light version on a fresh canvas. */
  function lighten() {
    const n = canvas.cloneNode(), t = theme, go = !!raf || !!canvas.parentNode; stop(); light = true; canvas.replaceWith(n);
    if (t && set(n, t, level) && go && !document.hidden) run();
  }
  /* The graphics card dropped the scene, which can happen when it restarts or something else overloads it. Start again on a fresh canvas; only if it keeps happening, use the light version. */
  function renew() {
    const at = performance.now(); losses = at - lostAt < 60000 ? losses + 1 : 1; lostAt = at; if (losses > 3) return lighten();
    const n = canvas.cloneNode(), t = theme, go = !!raf; stop(); canvas.replaceWith(n); canvas = n; art = null; theme = null;
    setTimeout(() => { if (canvas !== n || art) return; canvas = null; if (t && set(n, t, level) && go && !document.hidden) run(); }, 400 * losses);
  }
  /* A gust: everything rushes by for a moment, then settles. */
  const gust = (v) => { if (raf && level === 'full') rush = Math.max(rush, v); };
  function run() { if (raf || !art || !theme) return; last = performance.now(); size(); if (still.matches) { art.draw(clock, 1, 0, 0); return; } raf = requestAnimationFrame(loop); }
  /* Shows the scene for a theme on this canvas, or nothing. Returns whether there is one. */
  function set(node, name, how) {
    level = how;
    if (how === 'off' || off || !SCENES[name]) { stop(); theme = null; if (node) node.style.opacity = 0; return false; }
    if (canvas !== node) {
      stop(); canvas = node; theme = null;
      art = light ? null : painter(node, { failIfMajorPerformanceCaveat: true });
      if (!art) { light = true; art = sketcher(node); } // Chrome's graphics acceleration is off
      node.addEventListener('webglcontextlost', () => { if (canvas === node && !light) renew(); });
    }
    if (!art) return false;
    size();
    if (theme !== name) { theme = name; step = slow = seen = tick = 0; art.load(name); art.draw(clock, 1, mx, my); }
    node.style.opacity = 1;
    return true;
  }
  addEventListener('resize', () => { if (theme && art) { size(); if (!raf) art.draw(clock, 1, 0, 0); } });
  const point = (e) => { px = e.clientX / innerWidth * 2 - 1; py = e.clientY / innerHeight * 2 - 1; if (raf) root.TallyDecor?.point(e); };

  /* One still picture of a theme's sky, for the light version. */
  const skies = {};
  function skyOf(theme) {
    if (theme in skies) return skies[theme];
    const c = document.createElement('canvas'); c.width = 480; c.height = 270; const p = painter(c, { preserveDrawingBuffer: true }); if (!p) return (skies[theme] = null);
    p.load(theme); p.draw(theme === 'gold' ? 47 : 41, 0, 0, 0); const u = document.createElement('canvas'); u.width = 480; u.height = 270; u.getContext('2d', { willReadFrequently: true }).drawImage(c, 0, 0); p.gl.getExtension('WEBGL_lose_context')?.loseContext();
    return (skies[theme] = u);
  }

  /* Pictures of each scene for the theme picker, taken once. */
  let shots = null;
  function pictures() {
    if (shots) return shots;
    shots = {}; const c = document.createElement('canvas'); c.width = 440; c.height = 190; const p = painter(c, { preserveDrawingBuffer: true });
    if (p) { for (const k of Object.keys(SCENES)) { p.load(k); p.draw(k === 'midnight' ? 41 : 47, k === 'halloween' ? 1 : 0.7, 0, 0); shots[k] = c.toDataURL('image/webp', 0.85); } p.gl.getExtension('WEBGL_lose_context')?.loseContext(); }
    return shots;
  }

  /* ---------- Cards lean toward the pointer ---------- */
  function tilt(area, on) {
    let card = null, ev = null, box = null, job = 0;
    const drop = () => { if (!card) return; const c = card; card = null; c.classList.remove('lean'); for (const k of ['--rx', '--ry', '--gx', '--gy']) c.style.removeProperty(k); };
    area.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      const c = on() ? e.target.closest?.('.tly-tile, .theme') : null;
      if (c !== card) { drop(); if (!c) return; card = c; box = c.getBoundingClientRect(); c.classList.add('lean'); }
      if (!card) return;
      ev = e; job ||= requestAnimationFrame(() => {
        job = 0; if (!card) return;
        const x = Math.min(1, Math.max(0, (ev.clientX - box.left) / box.width)), y = Math.min(1, Math.max(0, (ev.clientY - box.top) / box.height)), s = card.style;
        s.setProperty('--rx', `${((0.5 - y) * 13).toFixed(2)}deg`); s.setProperty('--ry', `${((x - 0.5) * 15).toFixed(2)}deg`); s.setProperty('--gx', `${((x - 0.5) * 100).toFixed(1)}%`); s.setProperty('--gy', `${((y - 0.5) * 100).toFixed(1)}%`);
      });
    }, { passive: true });
    area.addEventListener('pointerleave', drop); area.addEventListener('scroll', drop, { capture: true, passive: true });
  }

  root.TallyFx = { set, tone: (light) => { pale = light; }, run, stop, gust, hold: (v) => { busy = v; last = performance.now(); seen = tick = slow = 0; test = null; }, point, tilt, pictures, has: (t) => !!SCENES[t], stats, get state() { return { running: !!raf, step, off, theme, level, gl: !!art && !light, light }; } };
})(globalThis);
