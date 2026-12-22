// Sound of a glider: air over the cockpit, rolling on grass, buffeting airbrakes. Loops cut from recordings made on board a sailplane (b4.md).
const url = (f) => new URL('./b4/' + f, import.meta.url).href, cl = (x, a, b) => Math.min(b, Math.max(a, x)), bufs = new WeakMap();
const load = (ctx, f) => { let m = bufs.get(ctx); if (!m) bufs.set(ctx, m = {}); return (m[f] ??= fetch(url(f)).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b))); };
export class GliderSound {
  constructor(p = {}) { this.p = { level: 1, ...p }; this.n = null; this.state = { brake: 0, roll: 0, gear: 0, g: 1 }; }
  async start(ctx, out = ctx.destination) {
    if (this.n) return; const n = this.n = { ctx }, [air, roll] = await Promise.all([load(ctx, 'air.wav'), load(ctx, 'roll.wav')]); if (this.n !== n) return;
    const G = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; }, F = (type, f, q, to) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; }, S = (buf, to, at = 0, rate = 1) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; s.connect(to); s.start(0, at); return s; };
    n.master = G(0, out); n.far = F('lowpass', 18000, 0.4, n.master);
    n.airG = G(0, n.far); n.airHi = F('highshelf', 1100, 0.6, n.airG); n.air = S(air, n.airHi); n.air2G = G(0, n.far); n.air2 = S(air, n.air2G, 2.1, 0.79);                // two copies at different speeds: no audible repeat
    n.whG = G(0, n.far); n.whF = F('bandpass', 1500, 7, n.whG); n.wh = S(air, n.whF, 1.0, 1.31);                                                                              // whistle at the canopy gap and the vent window
    n.brG = G(0, n.far); n.brA = G(0.7, n.brG); n.brF = F('lowpass', 190, 0.9, n.brA); n.br = S(air, n.brF, 0.6, 0.62); n.lfo = ctx.createOscillator(); n.lfo.frequency.value = 13; n.lfoG = G(0.45, n.brA.gain); n.lfo.connect(n.lfoG); n.lfo.start();   // spoilers out: low, pulsing rumble of the torn-off flow
    n.rollG = G(0, n.far); n.rollF = F('lowshelf', 160, 0.7, n.rollG); n.rollF.gain.value = 5; n.roll = S(roll, n.rollF);                                                      // wheel on grass, rattling canopy and gear
    n.ratG = G(0, n.far); n.ratF = F('bandpass', 950, 1.2, n.ratG); n.rat = S(roll, n.ratF, 0.9, 1.35); n.ready = true;
  }
  /** V m/s, dist m, closing m/s, inside: in the cockpit; brake, roll (weight on the wheel 0..1), gear (moving 0..1), g come from the model itself */
  update({ V = 0, dist = 15, closing = 0, inside = false, brake = null, wow = null } = {}) {
    const n = this.n, s = this.state; if (!n?.ready) return; const t = n.ctx.currentTime, set = (a, v, k = 0.08) => a.setTargetAtTime(v, t, k), dop = inside ? 1 : 343 / (343 - cl(closing, -150, 150)), x = V / 30, br = brake ?? s.brake, on = wow ?? s.roll;
    const q = cl(Math.pow(x, 2.3), 0, 9); set(n.air.playbackRate, cl(0.62 + 0.36 * x, 0.6, 1.7) * dop); set(n.air2.playbackRate, cl(0.50 + 0.28 * x, 0.45, 1.4) * dop); set(n.airG.gain, 0.24 * q); set(n.air2G.gain, 0.17 * q); set(n.airHi.gain, cl(-9 + 7 * x, -10, 9));
    set(n.whG.gain, inside ? 0.10 * cl(q - 0.4, 0, 5) : 0.35 * q * cl(20 / Math.max(dist, 8), 0, 1)); set(n.whF.frequency, cl(520 + 680 * x, 400, 3200) * dop); set(n.brG.gain, 1.7 * br * cl(q, 0, 4)); set(n.lfo.frequency, 9 + 4 * x);
    set(n.roll.playbackRate, cl(0.45 + 0.5 * x, 0.4, 1.3)); set(n.rollG.gain, 0.9 * on * cl(V / 14, 0, 1.3), 0.04); set(n.ratG.gain, 0.8 * (0.5 * on * cl(V / 14, 0, 1.2) + 0.10 * br * q + 0.5 * s.gear + 0.05 * cl(Math.abs(s.g - 1) - 1.5, 0, 4)), 0.04);
    const d = Math.max(dist, 5); set(n.far.frequency, inside ? 7000 : cl(20000 / (1 + d / 200), 380, 18000), 0.1); set(n.master.gain, this.p.level * (inside ? 0.6 : 0.8 * cl(10 / d, 0, 1.3)), 0.08);
  }
  stop() { const n = this.n; this.n = null; if (!n?.ready) return; const t = n.ctx.currentTime; n.master.gain.setTargetAtTime(0, t, 0.08); for (const k of ['air', 'air2', 'wh', 'br', 'lfo', 'roll', 'rat']) n[k].stop(t + 0.5); }
}
