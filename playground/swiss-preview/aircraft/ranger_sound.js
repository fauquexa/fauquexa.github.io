// Two-cylinder two-stroke driving a two-blade pusher propeller: two firings a turn, about 190 Hz at full power. No free recording of this engine was found.
// Body of the sound: the recorded piston-engine loops of p1_sound.js (CC0, see p1.md) at the two-stroke's firing frequency. On top a loop calculated here:
// 96 single firings, each a sharp exhaust pulse ringing in an expansion chamber, uneven in strength and timing as two-strokes are, above all when idling.
import { V8Sound } from './p1_sound.js?v=c1225n';
const cl = (x, a, b) => Math.min(b, Math.max(a, x)), N = 96, F0 = 120;
function pulses(ctx, uneven, seed) {
  const sr = 44100, L = Math.round(N / F0 * sr), b = ctx.createBuffer(1, L, sr), d = b.getChannelData(0); let s = seed; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, ring = [[250, 1, 150], [560, .55, 230], [1230, .34, 420], [2350, .16, 800]];
  for (let i = 0; i < N; i++) {
    const at = (i + (rnd() - .5) * .05 * uneven) * L / N, amp = (1 - uneven * .55 * rnd() ** 2) * (i % 2 ? .88 : 1), det = 1 + (rnd() - .5) * .03; let lp = 0;
    for (let k = 0; k < sr * .03; k++) { const t = k / sr, j = (Math.round(at) + k) % L; let v = 0; for (const [f, a, q] of ring) v += a * Math.sin(2 * Math.PI * f * det * t) * Math.exp(-q * t); lp += .35 * (rnd() * 2 - 1 - lp); d[(j + L) % L] += amp * (v + .7 * lp * Math.exp(-t * 260)) * Math.min(1, t * 5000); }
  }
  let m = 0, a = 0; for (const v of d) a += v / L; for (let i = 0; i < L; i++) { d[i] -= a; m = Math.max(m, Math.abs(d[i])); } for (let i = 0; i < L; i++) d[i] *= .8 / m; return b;
}
export class TwoStrokeSound {
  constructor(p = {}) { this.p = { blades: 2, diameter: 1, maxRpm: 5600, idleRpm: 1900, level: 1, ...p }; this.body = new V8Sound({ ...this.p, cylinders: 4, level: this.p.level * .42 }); this.n = null; }
  async start(ctx, out = ctx.destination) {
    if (this.n) return; const n = this.n = { ctx, src: [] }, gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; }; n.master = gain(0, out); n.air = ctx.createBiquadFilter(); n.air.type = 'lowpass'; n.air.frequency.value = 9000; n.air.connect(n.master);
    n.g = [gain(0, n.air), gain(0, n.air)]; n.s = [pulses(ctx, 1, 7), pulses(ctx, .35, 77)].map((b, i) => { const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; s.connect(n.g[i]); s.start(); n.src.push(s); return s; }); n.ready = true; await this.body.start(ctx, out);
  }
  update(o = {}) {
    this.body.update(o); const n = this.n, p = this.p; if (!n?.ready) return; const { rpm = 1900, thr = 0, dist = 15, closing = 0, inside = false } = o, t = n.ctx.currentTime, set = (a, v, k = .07) => a.setTargetAtTime(v, t, k), dop = inside ? 1 : 343 / (343 - cl(closing, -200, 200)), fire = rpm / 60 * 2, d = Math.max(dist, 5), x = cl((rpm - p.idleRpm) / (p.maxRpm - p.idleRpm), 0, 1);
    for (const s of n.s) set(s.playbackRate, cl(fire / F0 * dop, .1, 3)); const e = rpm > 60 ? .30 + .70 * cl(.5 * thr + .5 * x, 0, 1) : 0; set(n.g[0].gain, e * (1 - x) * .8); set(n.g[1].gain, e * (.2 + .8 * x) * .8); set(n.air.frequency, inside ? 1500 : cl((1800 + 5200 * cl(thr, 0, 1)) / (1 + d / 420), 380, 9000), .1); set(n.master.gain, p.level * (inside ? .35 : cl(9 / d, 0, 1)) * .55, .08);
  }
  stop() { this.body.stop(); const n = this.n; this.n = null; if (!n?.ready) return; n.master.gain.setTargetAtTime(0, n.ctx.currentTime, .08); for (const s of n.src) s.stop(n.ctx.currentTime + .5); }
}
