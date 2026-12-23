// Solar Impulse 2: everything synthesised here, no recordings. A faint electric hum of four motors with their reduction gears, the slow swish of eight long
// blades, and the wind, which is louder than both.
const cl = (x, a, b) => Math.min(b, Math.max(a, x));
export class SolarSound {
  constructor(p = {}) { this.p = { blades: 2, diameter: 4, maxRpm: 525, level: 1, ...p }; this.n = null; this.rpm = null; }
  async start(ctx, out = ctx.destination) {
    if (this.n) return; const n = this.n = { ctx, src: [] }, G = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; }, F = (type, f, q, to) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; };
    const run = (s, to) => { s.connect(to); s.start(); n.src.push(s); return s; }, osc = (type, to) => { const o = ctx.createOscillator(); o.type = type; return run(o, to); };
    n.master = G(0, out); n.far = F('lowpass', 16000, 0.4, n.master);
    // brown and white noise, five seconds, ends blended
    const L = ctx.sampleRate * 5, X = ctx.sampleRate >> 1, mk = (k) => { const b = ctx.createBuffer(1, L, ctx.sampleRate), d = b.getChannelData(0), t = new Float32Array(L + X); let q = 0; for (let i = 0; i < L + X; i++) { q = k * q + (1 - k) * (Math.random() * 2 - 1); t[i] = q / Math.sqrt(1 - k) * 0.6; } for (let i = 0; i < L; i++) { const a = i < X ? i / X : 1; d[i] = t[i] * Math.sqrt(a) + (i < X ? t[L + i] * Math.sqrt(1 - a) : 0); } return b; }, play = (b, to, r = 1) => { const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.playbackRate.value = r; return run(s, to); };
    const brown = mk(0.985), white = mk(0.3);
    n.windG = G(0, n.far); n.windF = F('lowpass', 500, 0.3, n.windG); play(brown, n.windF); n.hissG = G(0, n.far); n.hissF = F('bandpass', 1400, 0.6, n.hissG); play(white, n.hissF, 0.8);
    n.gust = G(0, n.windG.gain); const lf = F('lowpass', 0.5, 0.5, n.gust); play(white, lf, 0.25);                                                                        // slow gusts
    n.humG = G(0, n.far); n.hum = [0, 1, 2, 3].map((i) => { const g = G(0.25, n.humG); return [osc('sine', g), osc('triangle', G(0.35, g)), osc('sine', G(0.16, g)), 1 + (i - 1.5) * 0.0045]; });
    // swish: noise that swells once per blade; two pairs of motors a little out of step
    n.sw = [0, 1].map(() => { const g = G(0, n.far), a = G(0.5, g), f = F('bandpass', 420, 0.8, a); play(white, f, 0.6); const o = osc('sine', G(0.5, a.gain)); return { g, f, o }; });
    n.ready = true;
  }
  /** thr 0..1, V m/s, dist m, closing m/s, inside; rpm of the propellers comes from the model (this.rpm) */
  update({ rpm = 0, thr = 0, V = 0, dist = 15, closing = 0, front = 0, inside = false } = {}) {
    const n = this.n, p = this.p; if (!n?.ready) return; const t = n.ctx.currentTime, set = (a, v, k = 0.1) => a.setTargetAtTime(v, t, k), dop = inside ? 1 : 343 / (343 - cl(closing, -60, 60)), w = this.rpm ?? rpm, x = cl(w / p.maxRpm, 0, 1.1), bp = Math.max(w / 60 * p.blades, 0.05);
    for (const [a, b, c, k] of n.hum) { const f = Math.max(w * 0.62 * k * dop, 1); set(a.frequency, f); set(b.frequency, f * 2); set(c.frequency, f * 6.02); }
    set(n.humG.gain, 0.055 * x * (0.35 + 0.65 * cl(thr, 0, 1)) * (inside ? 0.8 : 1));
    n.sw.forEach((s, i) => { set(s.o.frequency, bp * (1 + i * 0.013) * dop); set(s.f.frequency, 240 + 420 * x); set(s.g.gain, 0.30 * x * x * (inside ? 0.35 : 1)); });
    const v = V / 20, q = cl(v * v, 0, 4); set(n.windG.gain, q * (inside ? 0.55 : 0.30)); set(n.gust.gain, q * 1.2); set(n.windF.frequency, 180 + 330 * v); set(n.hissG.gain, q * (inside ? 0.050 : 0.035)); set(n.hissF.frequency, 700 + 700 * v);
    const d = Math.max(dist, 12); set(n.far.frequency, inside ? 3500 : cl(20000 / (1 + d / 240), 380, 16000)); set(n.master.gain, p.level * (inside ? 0.7 : cl(32 / d, 0, 1.1)), 0.08);
  }
  stop() { const n = this.n; this.n = null; if (!n?.ready) return; const t = n.ctx.currentTime; n.master.gain.setTargetAtTime(0, t, 0.08); for (const s of n.src) s.stop(t + 0.5); }
}
