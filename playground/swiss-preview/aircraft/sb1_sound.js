// Inverted V engine from recorded loops: vee_run.wav (exhaust under load), vee_soft.wav (light running), author and licence in sb1.md; made by tools/aircraft/vloops.py.
// Same structure as sb2_sound.js (InvertedVSound); here the two loops are the same engine at two loads and are blended by rpm and throttle.
const url = (f) => new URL('./sound/' + f, import.meta.url).href, cl = (x, a, b) => Math.min(b, Math.max(a, x)), bufs = new WeakMap();
const load = (ctx, f) => { let m = bufs.get(ctx); if (!m) bufs.set(ctx, m = {}); return (m[f] ??= fetch(url(f)).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b))); };
/** p: { cylinders, gear (engine turns per propeller turn), firingHz, frontHz (firing frequency in the two loops), blades, diameter (m), level }; rpm in update() = propeller speed. Same calls as TurbopropSound. */
export class InvertedVSound {
  constructor(p = {}) { this.p = { cylinders: 12, gear: 2, firingHz: 173.12, frontHz: 143.67, blades: 2, diameter: 2.75, level: 1, ...p }; this.n = null; }
  async start(ctx, out = ctx.destination) {
    if (this.n) return; const n = this.n = { ctx }, [rear, front] = await Promise.all([load(ctx, 'vee_run.wav'), load(ctx, 'vee_soft.wav')]); if (this.n !== n) return;
    const G = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; }, F = (type, f, q, to) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; }, S = (buf, to, at = 0) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(to); s.start(0, at); return s; };
    n.master = G(0, out); n.air = F('lowpass', 18000, 0.4, n.master);
    n.rearG = G(0, n.air); n.lope = G(1, n.rearG); n.rearLow = F('lowshelf', 180, 0.7, n.lope); n.rearLow.gain.value = 5; n.rear = S(rear, n.rearLow); n.rear2G = G(0, n.air); n.rear2 = S(rear, n.rear2G, 2.1);
    n.frontG = G(0, n.air); n.frontHi = F('highshelf', 900, 0.7, n.frontG); n.front = S(front, n.frontHi); n.windG = G(0, n.air); n.windF = F('bandpass', 500, 0.35, n.windG); n.wind = S(front, n.windF, 1.7); n.wind.playbackRate.value = 0.37;
    // at idle the cylinders fire unevenly: a slow, irregular swing of the loudness
    n.lfo = [[1.7, 1], [2.63, 0.7], [5.1, 0.5]].map(([f, a]) => { const o = ctx.createOscillator(), g = G(0, n.lope.gain); o.frequency.value = f; o.connect(g); o.start(); return { o, g, a }; }); n.ready = true;
  }
  /** rpm, thr 0..1, V m/s, dist m, closing m/s (+ = coming nearer), front = cos of the angle nose - listener, inside: listener in the cockpit */
  update({ rpm = 1950, thr = 0, V = 0, dist = 15, closing = 0, front = 0, inside = false } = {}) {
    const n = this.n, p = this.p; if (!n?.ready) return; const t = n.ctx.currentTime, set = (a, v, k = 0.06) => a.setTargetAtTime(v, t, k), dop = inside ? 1 : 343 / (343 - cl(closing, -150, 150)), fire = rpm * p.gear / 120 * p.cylinders * dop, run = cl(rpm / 250, 0, 1);
    const load = 0.30 + 0.70 * cl(thr, 0, 1), tip = Math.hypot(rpm / 60 * Math.PI * p.diameter, V) / 335, idle = cl((700 - rpm) / 300, 0, 1), hard = cl(0.15 + 1.1 * thr - 0.4 * idle, 0.04, 1);
    set(n.rear.playbackRate, Math.max(fire / p.firingHz, 0.05)); set(n.rear2.playbackRate, Math.max(fire / p.firingHz, 0.05) * 1.003); set(n.front.playbackRate, Math.max(fire / p.frontHz, 0.05));
    const r = run * load * cl(1 - 0.45 * front, 0.5, 1.5) * (inside ? 0.8 : 1); set(n.rearG.gain, 0.80 * r * hard); set(n.rear2G.gain, 0.28 * r * hard); set(n.frontG.gain, run * (0.55 * (1 - 0.7 * hard) + 0.5 * load * Math.pow(cl(tip, 0.05, 1.1), 2.6)) * cl(1 + 0.3 * front, 0.5, 1.4) * 0.8); set(n.frontHi.gain, 8 * (tip - 0.75) + 3 * thr);
    for (const { g, a } of n.lfo) set(g.gain, 0.20 * a * idle); set(n.windG.gain, cl(Math.pow(V / 90, 2), 0, 3) * (inside ? 0.45 : 0.15)); set(n.windF.frequency, 260 + 5 * V);
    const d = Math.max(dist, 6); set(n.air.frequency, inside ? 1700 : cl(20000 / (1 + d / 260), 380, 18000), 0.1); set(n.master.gain, p.level * (inside ? 0.6 : cl(16 / d, 0, 1.4)), 0.08);
  }
  stop() { const n = this.n; this.n = null; if (!n?.ready) return; const t = n.ctx.currentTime; n.master.gain.setTargetAtTime(0, t, 0.08); for (const k of ['rear', 'rear2', 'front', 'wind']) n[k].stop(t + 0.5); for (const { o } of n.lfo) o.stop(t + 0.5); }
}
