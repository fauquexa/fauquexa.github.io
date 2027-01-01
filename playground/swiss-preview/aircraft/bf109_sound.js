// Daimler-Benz DB 601: inverted V-12 with six short stubs a side, geared propeller. No free recording was found; the loops of p1_sound.js (inverted
// six-cylinder 'Proctor', CC0, see p1.md) are played twice: at the firing frequency of one bank of six, which a listener beside the aircraft hears
// strongest, and softer at that of all twelve. Propeller beat and wind are synthetic. Nearest engine family available, not a Daimler-Benz.
import { V8Sound } from './p1_sound.js?v=c1227j';
export class V12Sound {
  constructor(p = {}) { const q = { blades: 3, diameter: 3, maxRpm: 1550, idleRpm: 400, level: 1.2, ...p }; this.bank = new V8Sound({ ...q, cylinders: 9 }); this.all = new V8Sound({ ...q, cylinders: 18, level: q.level * .34 }); }
  async start(ctx, out = ctx.destination) { await Promise.all([this.bank.start(ctx, out), this.all.start(ctx, out)]); }
  update(o) { this.bank.update(o); this.all.update(o); }
  stop() { this.bank.stop(); this.all.stop(); }
}
