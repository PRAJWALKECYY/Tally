/* Plays alert sounds. Chrome opens this hidden page when an alert needs one and closes it afterwards. */
(() => {
  'use strict';
  let last = null;
  // [frequency, start, length, loudness, wave]
  const TUNES = {
    chime: [[880, 0, .5, .5, 'sine'], [1318.5, .11, .75, .45, 'sine']],
    coin: [[987.8, 0, .09, .3, 'square'], [1318.5, .08, .42, .3, 'square']],
    pop: [[520, 0, .1, .8, 'sine', 940]],
    bell: [[659.3, 0, 1.3, .45, 'sine'], [1318.5, 0, .8, .2, 'sine'], [1976, 0, .4, .12, 'sine']],
    knock: [[190, 0, .09, .9, 'triangle', 90], [190, .15, .09, .9, 'triangle', 90]],
    win: [[523.3, 0, .16, .4, 'triangle'], [659.3, .1, .16, .4, 'triangle'], [784, .2, .16, .4, 'triangle'], [1046.5, .3, .6, .45, 'triangle']],
  };
  const RATE = 44100, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function tune(name) {
    const notes = TUNES[name] || TUNES.chime, c = new OfflineAudioContext(1, Math.ceil(RATE * (Math.max(...notes.map((n) => n[1] + n[2])) + .05)), RATE);
    for (const [f, t, len, vol, wave, to] of notes) {
      const o = c.createOscillator(), g = c.createGain();
      o.type = wave; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
      g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + len);
      o.connect(g).connect(c.destination); o.start(t); o.stop(t + len + .02);
    }
    return c.startRendering();
  }
  /* Where the sound starts and how loud it gets, so silence at the front of a file is skipped and quiet ones are lifted. */
  function measure(buf) {
    let peak = 0, first = -1;
    for (let ch = 0; ch < buf.numberOfChannels; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < d.length; i++) { const v = Math.abs(d[i]); if (v > .01 && (first < 0 || i < first)) first = i; if (v > peak) peak = v; } }
    return { peak, from: Math.max(0, first / buf.sampleRate - .01) };
  }
  /* Answers only once Chrome's audio is really running, so an alert knows whether to fall back to Chrome's own sound. */
  async function play({ name, volume = .7, data, lead = .02 }) {
    if (last) { const old = last; last = null; old.close().catch(() => {}); }
    const ctx = last = new AudioContext(); // a new one each time, so it follows a change of speakers or headphones
    const buf = data ? await ctx.decodeAudioData(await (await fetch(data)).arrayBuffer()) : await tune(name), { peak, from } = measure(buf);
    if (peak < .01) throw Error('That file is silent.');
    if (ctx.state !== 'running') await Promise.race([ctx.resume(), wait(1000)]);
    const n = ctx.createBufferSource(), out = ctx.createGain(), len = Math.min(10, buf.duration - from), t = ctx.currentTime + lead; // long files stop after 10 seconds
    const level = Math.max(0, Math.min(1, volume)) * Math.min(4, .9 / peak);
    n.buffer = buf; out.gain.setValueAtTime(level, t); out.gain.setValueAtTime(level, t + Math.max(0, len - Math.min(.3, len / 4))); out.gain.linearRampToValueAtTime(.0001, t + len);
    n.connect(out).connect(ctx.destination); n.start(t, from, len);
    n.onended = () => { if (last === ctx) last = null; ctx.close().catch(() => {}); };
    const was = ctx.currentTime;
    for (let i = 0; i < 20 && ctx.currentTime <= was; i++) await wait(40);
    if (ctx.currentTime <= was && last === ctx) throw Error(`Chrome’s audio didn’t start (${ctx.state}).`);
  }
  chrome.runtime.onMessage.addListener((m, from, reply) => {
    if (from.id !== chrome.runtime.id || !m || m.type !== 'play-sound') return;
    play(m).then(() => reply({ ok: true }), (e) => reply({ ok: false, error: String(e.message || e) }));
    return true;
  });
})();
