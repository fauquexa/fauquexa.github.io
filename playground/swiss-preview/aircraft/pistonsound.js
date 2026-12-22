// Six-cylinder piston engine with propeller from recorded loops (author and licence: p3.md). Two loops of a flat six (Continental O-300): run-up at
// about 1,730 rpm and climb / cruise at about 2,490 rpm. The recorded engine turns a two-blade propeller directly, so its propeller and firing
// frequencies stand 2 : 3. The geared P-3 (three blades, 0.642 : 1) has 1.93 : 3 and a direct two-blade six (P-5) exactly 2 : 3: both keep the right chord.
const url = (f) => new URL('./sound/' + f, import.meta.url).href, cl = (x, a, b) => Math.min(b, Math.max(a, x)), bufs = new WeakMap();
const load = (ctx, f) => { let m = bufs.get(ctx); if (!m) bufs.set(ctx, m = {}); return (m[f] ??= fetch(url(f)).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b))); };
const LOW = 28.767, HIGH = 41.43;                                       // crank revolutions per second of the two loops

/** p: { gear (propeller / crank), blades, diameter (m), maxRpm (crank), idleRpm (crank), level } */
export class PistonSound {
  constructor(p = {}) { this.p = { gear: 1, blades: 2, diameter: 2, maxRpm: 2700, idleRpm: 700, level: 1, ...p }; this.n = null; }
  async start(ctx, out = ctx.destination) {
    if (this.n) return; const n = this.n = { ctx }, [low, high] = await Promise.all([load(ctx, 'flat6_low.wav'), load(ctx, 'flat6_high.wav')]); if (this.n !== n) return;
    const G = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; }, F = (type, f, q, to, g = 0) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = g; b.connect(to); return b; }, S = (buf, to, at = 0) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(to); s.start(0, at); return s; };
    n.master = G(0, out); n.air = F('lowpass', 18000, 0.4, n.master);
    // exhaust: soft clipping brings out the bark of the open stubs that the cabin of the recorded aircraft swallowed
    const ws = ctx.createWaveShaper(), c = new Float32Array(1025); for (let i = 0; i < 1025; i++) { const x = i / 512 - 1; c[i] = Math.tanh(2.2 * x + 0.25) - Math.tanh(0.25); } ws.curve = c; ws.oversample = '2x'; n.hi = F('highshelf', 700, 0.7, n.air, 6); ws.connect(n.hi); n.bark = F('peaking', 340, 0.8, ws, 4);
    n.lowG = G(0, n.bark); n.low = S(low, n.lowG); n.low2G = G(0, n.bark); n.low2 = S(low, n.low2G, 1.9); n.highG = G(0, n.bark); n.high = S(high, n.highG); n.high2G = G(0, n.bark); n.high2 = S(high, n.high2G, 2.7);
    n.windG = G(0, n.air); n.windF = F('bandpass', 500, 0.4, n.windG); n.wind = S(high, n.windF, 1.1); n.wind.playbackRate.value = 3.1; n.ready = true; n.t0 = ctx.currentTime;
  }
  /** rpm of the propeller, thr 0..1, V m/s, dist m, closing m/s (+ = coming nearer), front = cos of the angle nose - listener, inside: listener in the cockpit */
  update({ rpm = 2000, thr = 0, V = 0, dist = 15, closing = 0, front = 0, inside = false } = {}) {
    const n = this.n, p = this.p; if (!n?.ready) return; const t = n.ctx.currentTime, set = (a, v, k = 0.06) => a.setTargetAtTime(v, t, k), dop = inside ? 1 : 343 / (343 - cl(closing, -200, 200)), crank = rpm / p.gear / 60, x = cl((crank - LOW) / (HIGH - LOW), 0, 1);
    // idling flat sixes lope a little: a slow wander of the speed
    const lope = 1 + 0.010 * cl(1.6 - crank / 22, 0, 1) * Math.sin(t * 5.1) * Math.sin(t * 1.7 + 1), a = Math.cos(x * Math.PI / 2), b = Math.sin(x * Math.PI / 2), load = 0.28 + 0.72 * cl(thr, 0, 1), sp = cl(crank * 60 / p.maxRpm, 0, 1.2), tip = Math.hypot(rpm / 60 * Math.PI * p.diameter, V) / 340;
    set(n.low.playbackRate, crank / LOW * dop * lope); set(n.low2.playbackRate, crank / LOW * 1.003 * dop * lope); set(n.high.playbackRate, crank / HIGH * dop); set(n.high2.playbackRate, crank / HIGH * 1.0027 * dop);
    const e = load * (0.25 + 0.75 * sp) * (rpm > 60 ? 1 : 0); set(n.lowG.gain, 0.9 * a * e); set(n.low2G.gain, 0.45 * a * e); set(n.highG.gain, 1.0 * b * e); set(n.high2G.gain, 0.5 * b * e);
    set(n.hi.gain, inside ? -7 : cl(3 + 5 * thr + 22 * (tip - 0.72) - 3 * front, -6, 12)); set(n.bark.frequency, 200 + 220 * sp);
    const q = Math.pow(V / 80, 2); set(n.windG.gain, cl(q, 0, 4) * (inside ? 0.40 : 0.12)); set(n.windF.frequency, 260 + 7 * V);
    const d = Math.max(dist, 5); set(n.air.frequency, inside ? 1900 : cl(20000 / (1 + d / 260), 380, 18000), 0.1); set(n.master.gain, p.level * (inside ? 0.5 : cl(13 / d, 0, 1.3)), 0.08);
  }
  stop() { const n = this.n; this.n = null; if (!n?.ready) return; const t = n.ctx.currentTime; n.master.gain.setTargetAtTime(0, t, 0.08); for (const k of ['low', 'low2', 'high', 'high2', 'wind']) n[k].stop(t + 0.5); }
}
