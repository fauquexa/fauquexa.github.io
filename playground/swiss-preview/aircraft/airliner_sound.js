// Large turbofans: the recorded jet loops (author and licence: CREDITS.md) pitched down for the big fan, plus synthetic parts: the deep rumble of the
// exhaust, the fan tone, and the "buzz saw" of the blade tips above about 85 % fan speed. p: { engines, blades, rpm (fan at 100 %), idle, level }
const url = (f) => new URL('./sound/' + f, import.meta.url).href, cl = (x, a, b) => Math.min(b, Math.max(a, x)), ss = (a, b, x) => { const t = cl((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export class TurbofanSound {
  constructor(p = {}) { this.p = { engines: 3, blades: 38, rpm: 3600, idle: 0.25, level: 1, ...p }; this.n = null; }
  async start(ctx, out = ctx.destination) {
    if (this.n) return; const n = this.n = { ctx, src: [] }, get = (f) => fetch(url(f)).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b)); const [whine, roar] = await Promise.all([get('jet_whine.wav'), get('jet_roar.wav')]); if (this.n !== n) return;
    const G = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; }, F = (type, f, q, to) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; }, S = (buf, to, at, r = 1) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = r; s.connect(to); s.start(0, at); n.src.push(s); return s; };
    n.master = G(0, out); n.air = F('lowpass', 16000, 0.4, n.master);
    n.whineG = G(0, n.air); n.whine = S(whine, n.whineG, 0); n.whine2 = S(whine, n.whineG, 2.6);
    n.roarG = G(0, n.air); n.roarF = F('lowpass', 700, 0.4, n.roarG); n.roar = S(roar, n.roarF, 0, .62); n.roar2 = S(roar, n.roarF, 2.1, .5);
    n.deepG = G(0, n.air); n.deepF = F('lowpass', 110, 0.8, n.deepG); S(roar, n.deepF, .7, .28); S(roar, n.deepF, 1.9, .36);                      // felt more than heard
    n.windG = G(0, n.air); n.windF = F('bandpass', 420, 0.35, n.windG); S(roar, n.windF, 1.3, 1.3);
    // buzz saw: every blade tip makes a slightly different shock, so the tone holds all multiples of the shaft speed
    const N = 64, re = new Float32Array(N), im = new Float32Array(N); let h = 7; for (let k = 1; k < N; k++) { h = (h * 16807) % 2147483647; im[k] = (0.35 + 0.65 * h / 2147483647) * Math.exp(-Math.pow((k - 17) / 17, 2)); re[k] = im[k] * Math.cos(k * 2.4); im[k] *= Math.sin(k * 2.4); } const w = ctx.createPeriodicWave(re, im);
    n.buzzG = G(0, n.air); n.buzz = []; n.toneG = G(0, n.air); n.tone = []; for (let i = 0; i < Math.min(this.p.engines, 3); i++) { const o = ctx.createOscillator(); o.setPeriodicWave(w); o.connect(n.buzzG); o.start(); n.buzz.push(o); n.src.push(o); const t = ctx.createOscillator(); t.type = 'sine'; t.connect(n.toneG); t.start(); n.tone.push(t); n.src.push(t); }
    n.ready = true;
  }
  /** n1 0..1, V m/s, dist m, closing m/s (+ = coming nearer), front = cos of the angle nose - listener, inside: listener in the cockpit */
  update({ n1 = null, thr = 0, V = 0, dist = 60, closing = 0, front = 0, inside = false } = {}) {
    const n = this.n, p = this.p; if (!n?.ready) return; const t = n.ctx.currentTime, set = (a, v, k = 0.08) => a.setTargetAtTime(v, t, k), dop = inside ? 1 : 343 / (343 - cl(closing, -240, 240)), N = n1 ?? p.idle + (1 - p.idle) * Math.sqrt(cl(thr, 0, 1)), x = cl((N - p.idle) / (1 - p.idle), 0, 1), rev = p.rpm / 60 * N;
    set(n.whine.playbackRate, (0.42 + 0.42 * x) * dop); set(n.whine2.playbackRate, (0.42 + 0.42 * x) * 1.006 * dop); set(n.whineG.gain, (0.15 + 0.10 * x) * cl(1 + 0.8 * front, 0.2, 1.8) * (inside ? 0.16 : 1));
    n.buzz.forEach((o, i) => set(o.frequency, Math.max(rev * (1 + (i - 1) * .006), 1) * dop)); n.tone.forEach((o, i) => set(o.frequency, Math.max(rev * p.blades * (1 + (i - 1) * .004), 20) * dop));
    set(n.buzzG.gain, 0.055 * ss(.80, .97, N) * cl(0.7 + 0.8 * front, 0.15, 1.5) * (inside ? 0.45 : 1)); set(n.toneG.gain, 0.012 * (0.5 + 0.5 * (1 - x)) * cl(0.8 + 0.8 * front, 0.2, 1.6) * (inside ? 0.1 : 1));
    const jet = Math.pow(cl(0.30 + 0.70 * N - V / 900, 0.05, 1), 3.6); set(n.roarG.gain, 1.9 * jet * cl(1 - 0.5 * front, 0.45, 1.5) * (inside ? 0.22 : 1)); set(n.roarF.frequency, (320 + 2600 * x) * dop); set(n.deepG.gain, 4.2 * Math.pow(cl(N, 0, 1), 3) * (inside ? 0.30 : 1));
    set(n.windG.gain, cl(Math.pow(V / 150, 2), 0, 3) * (inside ? 0.50 : 0.20)); set(n.windF.frequency, 260 + 3 * V);
    const d = Math.max(dist, 20); set(n.air.frequency, inside ? 1900 : cl(20000 / (1 + d / 260), 320, 16000), 0.1); set(n.master.gain, 0.29 * p.level * (inside ? 0.5 : cl(55 / d, 0, 1.3)), 0.08);
  }
  stop() { const n = this.n; this.n = null; if (!n?.ready) return; const t = n.ctx.currentTime; n.master.gain.setTargetAtTime(0, t, 0.08); for (const s of n.src) s.stop(t + 0.5); }
}
