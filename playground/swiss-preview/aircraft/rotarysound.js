// Boat with a rotary engine, from recorded loops (authors and licences: zisch74.md). Same calls as the classes in acsound.js.
const url = (f) => new URL('./sound/' + f, import.meta.url).href, cl = (x, a, b) => Math.min(b, Math.max(a, x)), bufs = new WeakMap();
const load = (ctx, f) => { let m = bufs.get(ctx); if (!m) bufs.set(ctx, m = {}); return (m[f] ??= fetch(url(f)).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b))); };
const LOW = 200, HIGH = 320;                                            // firing frequency (Hz) of the two engine loops

/** p: { idle, max (rpm), pulses (combustion pulses per turn), level } */
export class RotarySound {
  constructor(p = {}) { this.p = { idle: 900, max: 7000, pulses: 4, level: 1, ...p }; this.n = null; }
  async start(ctx, out = ctx.destination) {
    if (this.n) return; const n = this.n = { ctx }, [low, high, water] = await Promise.all(['zisch_low.wav', 'zisch_high.wav', 'zisch_water.wav'].map((f) => load(ctx, f))); if (this.n !== n) return;
    const G = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; }, F = (type, f, q, to) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; }, S = (buf, to, at = 0) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(to); s.start(0, at); return s; };
    n.master = G(0, out); n.air = F('lowpass', 18000, .4, n.master); n.engF = F('highshelf', 900, .7, n.air);
    n.lowG = G(0, n.engF); n.low = S(low, n.lowG); n.low2G = G(0, n.engF); n.low2 = S(low, n.low2G, .9); n.highG = G(0, n.engF); n.high = S(high, n.highG); n.high2G = G(0, n.engF); n.high2 = S(high, n.high2G, .6);     // each twice, slightly detuned: hides the short loops
    n.washG = G(0, n.air); n.washF = F('lowpass', 900, .4, n.washG); n.wash = S(water, n.washF); n.windG = G(0, n.air); n.windF = F('highpass', 700, .4, n.windG); n.wind = S(water, n.windF, 2.2); n.wind.playbackRate.value = 1.25; n.ready = true;
  }
  /** rpm of the engine, thr 0..1, V m/s, dist m, closing m/s (+ = coming nearer), front = cos of the angle bow - listener, inside: listener under the canopy */
  update({ rpm = 900, thr = 0, V = 0, dist = 15, closing = 0, front = 0, inside = false } = {}) {
    const n = this.n, p = this.p; if (!n?.ready) return; const t = n.ctx.currentTime, set = (a, v, k = .05) => a.setTargetAtTime(v, t, k), dop = inside ? 1 : 343 / (343 - cl(closing, -60, 60)), f = rpm / 60 * p.pulses * dop;
    for (const [k, b, d] of [['low', LOW, 1], ['low2', LOW, 1.006], ['high', HIGH, 1], ['high2', HIGH, .995]]) set(n[k].playbackRate, f / b * d);
    const x = cl((f - 190) / 110, 0, 1), rev = cl((rpm - p.idle) / (p.max - p.idle), 0, 1), e = (.16 + .30 * rev + .54 * cl(thr, 0, 1) * (.4 + .6 * rev)) * (inside ? .75 : 1 - .30 * front), a = Math.cos(x * Math.PI / 2) * e, b = Math.sin(x * Math.PI / 2) * e;
    set(n.lowG.gain, a * .7); set(n.low2G.gain, a * .45); set(n.highG.gain, b * .7); set(n.high2G.gain, b * .45); set(n.engF.gain, (inside ? -9 : -3) + 8 * thr * rev);
    set(n.washG.gain, .55 * cl(V / 14, 0, 1) * (inside ? .5 : 1)); set(n.washF.frequency, 350 + 90 * V); set(n.windG.gain, .35 * cl(V / 28, 0, 1.3) ** 2 * (inside ? .8 : .6));
    const d = Math.max(dist, 5); set(n.air.frequency, inside ? 2600 : cl(20000 / (1 + d / 260), 380, 18000), .1); set(n.master.gain, p.level * (inside ? .5 : cl(12 / d, 0, 1.2)), .08);
  }
  stop() { const n = this.n; this.n = null; if (!n?.ready) return; const t = n.ctx.currentTime; n.master.gain.setTargetAtTime(0, t, .08); for (const k of ['low', 'low2', 'high', 'high2', 'wash', 'wind']) n[k].stop(t + .5); }
}
