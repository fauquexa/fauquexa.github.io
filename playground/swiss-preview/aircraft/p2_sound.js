// Inverted V-12 with a two-blade propeller. Two loops cut from a recorded run-up of a Daimler-Benz DB 605 (author and licence: p2.md, tools/aircraft/p2_sound.py):
// slow running and a fast run-up. The Argus As 410 is also an inverted V-12, smaller, air-cooled and faster turning, so the loops are played at its crank speed;
// the beat of the two propeller blades and the wind are added here, because the recorded engine drives three geared-down blades.
const url = (f) => new URL('./sound/' + f, import.meta.url).href, cl = (x, a, b) => Math.min(b, Math.max(a, x)), cache = new WeakMap();
const fetchLoop = (ctx, f) => { let m = cache.get(ctx); if (!m) cache.set(ctx, m = {}); return (m[f] ??= fetch(url(f)).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b))); };
const LOW = 16.0, HIGH = 33.5;                                          // crank revolutions per second of the two loops

export class InvertedVSound {
  /** p: { gear (propeller : crank), blades, diameter (m), maxRpm, idleRpm (crank), level } */
  constructor(p = {}) { this.p = { gear: 0.66, blades: 2, diameter: 2.46, maxRpm: 3100, idleRpm: 800, level: 1, ...p }; this.n = null; }
  async start(ctx, out = ctx.destination) {
    if (this.n) return; const n = this.n = { ctx, src: [] }, [lo, hi] = await Promise.all([fetchLoop(ctx, 'v12_low.wav'), fetchLoop(ctx, 'v12_high.wav')]); if (this.n !== n) return;
    const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; }, filt = (type, f, q, to) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; };
    const play = (buf, to, at = 0) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(to); s.start(0, at); n.src.push(s); return s; };
    n.master = gain(0, out); n.air = filt('lowpass', 16000, 0.5, n.master); n.shelf = filt('highshelf', 900, 0.7, n.air);
    // two copies of each loop, a hair apart in speed, hide the repetition
    n.g = [0, 1, 2, 3].map(() => gain(0, n.shelf)); n.s = [play(lo, n.g[0]), play(lo, n.g[1], 2.9), play(hi, n.g[2]), play(hi, n.g[3], 3.1)];
    // propeller: rounded pulses at the blade frequency
    const N = 24, re = new Float32Array(N), im = new Float32Array(N); for (let k = 1; k < N; k++) im[k] = Math.pow(0.70, k) * (k % 2 ? 1 : 0.9); n.prop = ctx.createOscillator(); n.prop.setPeriodicWave(ctx.createPeriodicWave(re, im)); n.propG = gain(0, n.air); n.prop.connect(n.propG); n.prop.start(); n.src.push(n.prop);
    const nb = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate), d = nb.getChannelData(0); let q = 0; for (let i = 0; i < d.length; i++) { q = 0.93 * q + 0.07 * (Math.random() * 2 - 1); d[i] = q * 3; } n.windG = gain(0, n.air); n.windF = filt('bandpass', 500, 0.4, n.windG); play(nb, n.windF); n.ready = true;
  }
  /** rpm of the propeller, thr 0..1, V m/s, dist m, closing m/s (+ = coming nearer), front = cos of the angle nose - listener, inside: listener in the cockpit */
  update({ rpm = 1500, thr = 0, V = 0, dist = 15, closing = 0, front = 0, inside = false } = {}) {
    const n = this.n, p = this.p; if (!n?.ready) return; const t = n.ctx.currentTime, set = (a, v, k = 0.07) => a.setTargetAtTime(v, t, k), dop = inside ? 1 : 343 / (343 - cl(closing, -200, 200));
    const crank = rpm / p.gear / 60, x = cl((crank - LOW * 1.1) / (HIGH - LOW * 1.1), 0, 1), a = Math.cos(x * Math.PI / 2), b = Math.sin(x * Math.PI / 2), run = rpm > 60 ? 1 : 0, sp = cl(crank * 60 / p.maxRpm, 0, 1.2), e = run * (0.30 + 0.70 * cl(thr, 0, 1)) * (0.35 + 0.65 * sp), tip = Math.hypot(rpm / 60 * Math.PI * p.diameter, V) / 340;
    [crank / LOW, crank / LOW * 1.004, crank / HIGH, crank / HIGH * 1.0031].forEach((v, i) => set(n.s[i].playbackRate, cl(v * dop, 0.2, 4))); [0.9 * a, 0.5 * a, 0.9 * b, 0.5 * b].forEach((v, i) => set(n.g[i].gain, v * e));
    set(n.shelf.gain, inside ? -9 : cl(-2 + 5 * thr - 3 * front, -8, 6)); set(n.prop.frequency, Math.max(rpm / 60 * p.blades * dop, 1)); set(n.propG.gain, run * cl(0.05 + 0.50 * Math.pow(cl((tip - 0.35) / 0.5, 0, 1.2), 2), 0, 0.6) * (inside ? 0.5 : 1));
    const q = (V / 80) ** 2; set(n.windG.gain, cl(q, 0, 4) * (inside ? 0.35 : 0.10)); set(n.windF.frequency, 260 + 7 * V);
    const d = Math.max(dist, 5); set(n.air.frequency, inside ? 1800 : cl(20000 / (1 + d / 260), 380, 16000), 0.1); set(n.master.gain, p.level * (inside ? 0.5 : cl(13 / d, 0, 1.3)), 0.08);
  }
  stop() { const n = this.n; this.n = null; if (!n?.ready) return; const t = n.ctx.currentTime; n.master.gain.setTargetAtTime(0, t, 0.08); for (const s of n.src) s.stop(t + 0.5); }
}
