// Packard-built Merlin V-1650: V-12 with six open ejector stubs a side, propeller geared .479 : 1, four blades. No free recording was used; the loops of
// p1_sound.js (CC0, see p1.md) are played twice: at the firing frequency of one bank of six and softer at that of all twelve. Propeller beat and wind are synthetic.
import { V8Sound } from './p1_sound.js?v=c1227i';
export class V12Sound {
  constructor(p = {}) { const q = { blades: 4, diameter: 3.4, maxRpm: 1438, idleRpm: 380, level: 1.2, ...p }; this.bank = new V8Sound({ ...q, cylinders: 12.5 }); this.all = new V8Sound({ ...q, cylinders: 25, level: q.level * .34 }); }
  async start(ctx, out = ctx.destination) { await Promise.all([this.bank.start(ctx, out), this.all.start(ctx, out)]); }
  update(o) { this.bank.update(o); this.all.update(o); }
  stop() { this.bank.stop(); this.all.stop(); }
}
