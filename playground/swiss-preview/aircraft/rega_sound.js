// Twin-turbine helicopter: four main blades (thump, slap and swish at the blade frequency), the buzz of the two-blade tail rotor, gearbox and turbines.
// Everything of the rotors is computed here; the turbines use two loops of the project (authors and licences: CREDITS.md).
const url = (f) => new URL('./sound/' + f, import.meta.url).href, cl = (x, a, b) => Math.min(b, Math.max(a, x)), ss = (a, b, x) => { const t = cl((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export class HelicopterSound {
  constructor(p = {}) { this.p = { rpm: 384, blades: 4, tailRpm: 2085, tailBlades: 2, level: 1, ...p }; this.n = null; }
  /** loops of two rotor turns at 100 %: kind 0 = thump (volume displaced by the blades), 1 = slap (sharp shock), 2 = swish (noise that swells with every blade) */
  loop(ctx, kind) {
    const p = this.p, sr = ctx.sampleRate, turns = 4, N = Math.round(turns * 60 / p.rpm * sr), b = ctx.createBuffer(1, N, sr), d = b.getChannelData(0), n = p.blades * turns, step = N / n; let h = 11, lo = 0, hi = 0; const rnd = () => (h = (h * 16807) % 2147483647) / 1073741823.5 - 1, own = [1, .86, .95, .82];
    if (kind === 2) { const X = new Float32Array(N + 4096); for (let i = 0; i < X.length; i++) { const w = rnd(); lo += .22 * (w - lo); hi += .03 * (lo - hi); X[i] = lo - hi; } for (let i = 0; i < N; i++) { const f = i < 4096 ? i / 4096 : 1, x = X[i] * Math.sqrt(f) + (f < 1 ? X[N + i] * Math.sqrt(1 - f) : 0), k = Math.floor(i / step), u = i / step - k; d[i] = x * own[k % 4] * (.18 + 1.6 * Math.exp(-Math.pow((u - .45) / .20, 2))); } }
    else for (let k = 0; k < n; k++) { const c = (k + .5) * step, a = own[k % 4], w = (kind ? .0011 : .0046) * sr, m = Math.ceil(w * 6); for (let j = -m; j <= m; j++) { const x = j / w, i = (Math.round(c + j) + N) % N; d[i] += a * (kind ? -x * Math.exp(-x * x / 2) * 1.6 + .5 * Math.exp(-Math.pow((j - 5 * w) / w, 2) / 2) : (1 - x * x) * Math.exp(-x * x / 2)); } }
    return b;
  }
  async start(ctx, out = ctx.destination) {
    if (this.n) return; const n = this.n = { ctx, src: [] }, get = (f) => fetch(url(f)).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b)); const [core, whine] = await Promise.all([get('pt6_core.wav'), get('jet_whine.wav')]); if (this.n !== n) return;
    const G = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; }, F = (type, f, q, to) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; };
    const S = (buf, to, at = 0) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(to); s.start(0, at % buf.duration); n.src.push(s); return s; };
    n.master = G(0, out); n.air = F('lowpass', 16000, .4, n.master); n.rot = [];
    n.soft = ctx.createWaveShaper(); n.soft.curve = Float32Array.from({ length: 1025 }, (_, i) => .52 * Math.tanh(2.1 * (i / 512 - 1))); n.soft.connect(n.air);      // rounds the peaks, as air and ear do
    n.thumpG = G(0, n.soft); n.rot.push(S(this.loop(ctx, 0), n.thumpG)); n.slapG = G(0, n.soft); n.slapF = F('lowpass', 2600, .5, n.slapG); n.rot.push(S(this.loop(ctx, 1), n.slapF)); n.swishG = G(0, n.soft); n.swishF = F('bandpass', 700, .5, n.swishG); n.rot.push(S(this.loop(ctx, 2), n.swishF));
    const wave = (f, N) => { const re = new Float32Array(N), im = new Float32Array(N); for (let k = 1; k < N; k++) { im[k] = f(k) * Math.cos(k * k * 1.7); re[k] = f(k) * Math.sin(k * k * 1.7); } return ctx.createPeriodicWave(re, im); };
    n.tailG = G(0, n.air); n.tail = ctx.createOscillator(); n.tail.setPeriodicWave(wave((k) => 1 / Math.pow(k, .85) * Math.exp(-k / 11), 28)); n.tail.connect(n.tailG); n.tail.start(); n.src.push(n.tail);
    n.gearG = G(0, n.air); n.gear = [1, 1.503].map((q) => { const o = ctx.createOscillator(); o.connect(n.gearG); o.start(); n.src.push(o); o.q = q; return o; });
    n.coreG = G(0, n.air); n.core = [S(core, n.coreG), S(core, n.coreG, 1.7)]; n.whineG = G(0, n.air); n.whine = [S(whine, n.whineG), S(whine, n.whineG, 2.3)]; n.windG = G(0, n.air); n.windF = F('bandpass', 380, .4, n.windG); S(core, n.windF, .8);
    n.ready = true;
  }
  /** rotor 0..1.05, coll 0..1, V m/s, sink m/s (+ = descending), dist m, closing m/s (+ = coming nearer), front = cos of the angle nose - listener, inside: listener in the cabin */
  update({ rotor = 1, coll = null, thr = 0, V = 0, sink = 0, dist = 60, closing = 0, front = 0, inside = false } = {}) {
    const n = this.n, p = this.p; if (!n?.ready) return; const t = n.ctx.currentTime, set = (a, v, k = .08) => a.setTargetAtTime(v, t, k), c = cl(coll ?? thr, 0, 1), N = cl(rotor, 0, 1.1), dop = inside ? 1 : 343 / (343 - cl(closing, -200, 200)), q = N * N;
    for (const s of n.rot) set(s.playbackRate, Math.max(N * dop, .01)); set(n.tail.frequency, Math.max(p.tailRpm / 60 * p.tailBlades * N * dop, .5)); for (const o of n.gear) set(o.frequency, Math.max(1840 * o.q * N * dop, 5));
    // slap: hard pulling, fast flight (heard ahead of the disc) and blades that meet their own wake in a shallow descent
    const slap = cl(.10 + .55 * ss(.45, 1, c) + .55 * ss(45, 82, V) * (.35 + .65 * Math.max(front, 0)) + .65 * ss(.8, 3, sink) * ss(12, 25, V) * (1 - ss(45, 60, V)), 0, 1.5) * q * N;
    set(n.thumpG.gain, .58 * q * (.45 + .55 * c) * (inside ? .75 : 1)); set(n.slapG.gain, .62 * slap * (inside ? .35 : cl(.75 + .45 * front, .3, 1.2))); set(n.swishG.gain, .92 * q * (.55 + .45 * c) * (inside ? .35 : 1)); set(n.swishF.frequency, (420 + 420 * N + 260 * c) * dop);
    set(n.tailG.gain, .075 * Math.pow(N, 3) * (inside ? .25 : cl(.95 - .45 * front, .4, 1.4))); set(n.gearG.gain, .0055 * N * (inside ? 2.6 : .8));
    const g = cl(.35 * N + .65 * c * N, 0, 1); for (const [i, s] of n.core.entries()) set(s.playbackRate, (.62 + .42 * N + .06 * c) * (1 + .007 * i) * dop); set(n.coreG.gain, (.16 * Math.min(N * 4, 1) + .34 * g) * (inside ? .4 : cl(1 - .35 * front, .6, 1.4)));
    for (const [i, s] of n.whine.entries()) set(s.playbackRate, (.55 + .62 * N + .05 * c) * (1 + .009 * i) * dop); set(n.whineG.gain, (.05 * Math.min(N * 4, 1) + .045 * N) * (inside ? .5 : cl(1 + .3 * front, .6, 1.3))); set(n.windG.gain, cl(Math.pow(V / 80, 2), 0, 1.4) * (inside ? .5 : .12)); set(n.windF.frequency, 260 + 4 * V);
    const d = Math.max(dist, 14); set(n.air.frequency, inside ? 2300 : cl(20000 / (1 + d / 260), 300, 16000), .1); set(n.master.gain, p.level * (inside ? .55 : cl(55 / d, 0, 1.5)), .08);
  }
  stop() { const n = this.n; this.n = null; if (!n?.ready) return; const t = n.ctx.currentTime; n.master.gain.setTargetAtTime(0, t, .08); for (const s of n.src) s.stop(t + .5); }
}
