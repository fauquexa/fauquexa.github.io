// Hispano-Suiza 12M: V-12, direct drive, both banks into collectors with one long tail pipe a side. No free recording was used: the loops of p1_sound.js
// (CC0, see p1.md) are played twice, at the firing frequency of one bank of six and softer at that of all twelve. Propeller beat and wind are synthetic.
import { V8Sound } from './p1_sound.js?v=c1227j';
export class V12Sound {
  constructor(p = {}) { const q = { blades: 2, diameter: 2.6, maxRpm: 2000, idleRpm: 450, level: 1.4, ...p }; this.p = q; this.bank = new V8Sound({ ...q, cylinders: 6 }); this.all = new V8Sound({ ...q, cylinders: 12, level: q.level * .34 }); }
  async start(ctx, out = ctx.destination) { await Promise.all([this.bank.start(ctx, out), this.all.start(ctx, out)]); }
  update(o) { const k = o?.inside ? .55 : 1; this.bank.p.level = this.p.level * k; this.all.p.level = this.p.level * .34 * k; this.bank.update(o); this.all.update(o); }
  stop() { this.bank.stop(); this.all.stop(); }
}
