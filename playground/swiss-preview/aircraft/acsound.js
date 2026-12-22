// Aircraft sound from recorded loops (author and licence: CREDITS.md). Shared by the turboprops; every aircraft gives its own numbers.
const url = (f) => new URL('./sound/' + f, import.meta.url).href, cl = (x, a, b) => Math.min(b, Math.max(a, x)), bufs = new WeakMap();
const load = (ctx, f) => { let m = bufs.get(ctx); if (!m) bufs.set(ctx, m = {}); return (m[f] ??= fetch(url(f)).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b))); };

/** p: { blades, diameter (m), bladeHz (blade frequency of the recorded loop), idleNg (gas generator at idle, 0..1), level } */
export class TurbopropSound {
  constructor(p = {}) { this.p = { blades: 5, diameter: 2.39, bladeHz: 75.77, idleNg: 0.55, level: 1, ...p }; this.n = null; }
  /** ctx: AudioContext (after a user gesture), out: node to play into */
  async start(ctx, out = ctx.destination) {
    if (this.n) return; const n = this.n = { ctx }, [prop, core] = await Promise.all([load(ctx, 'pt6_prop.wav'), load(ctx, 'pt6_core.wav')]); if (this.n !== n) return;
    const G = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; }, F = (type, f, q, to) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; };
    const S = (buf, to, at = 0) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(to); s.start(0, at); return s; };
    n.master = G(0, out); n.air = F('lowpass', 18000, 0.4, n.master);
    n.propG = G(0, n.air); n.propLow = F('lowshelf', 230, 0.7, n.propG); n.propLow.gain.value = 7; n.propShelf = F('highshelf', 420, 0.7, n.propLow); n.prop = S(prop, n.propShelf);                  // blade harmonics
    n.prop2G = G(0, n.air); n.prop2 = S(prop, n.prop2G, 2.3);                                                              // the same, a little detuned: keeps the loop from repeating audibly
    n.coreG = G(0, n.air); n.coreHi = F('highshelf', 2600, 0.7, n.coreG); n.core = S(core, n.coreHi);                       // turbine whine and exhaust
    n.windG = G(0, n.air); n.windF = F('lowpass', 500, 0.5, n.windG); n.wind = S(core, n.windF, 1.7); n.wind.playbackRate.value = 0.55; // air over the airframe
    n.ready = true;
  }
  /** rpm of the propeller, thr 0..1, V m/s, dist m from the listener, closing m/s (+ = coming nearer), front = cos of the angle nose - listener, inside: listener in the cockpit */
  update({ rpm = 2000, thr = 0, V = 0, dist = 15, closing = 0, front = 0, inside = false } = {}) {
    const n = this.n, p = this.p; if (!n?.ready) return; const t = n.ctx.currentTime, set = (a, v, k = 0.06) => a.setTargetAtTime(v, t, k);
    const dop = inside ? 1 : 343 / (343 - cl(closing, -200, 200)), bpf = rpm * p.blades / 60, tip = Math.hypot(rpm / 60 * Math.PI * p.diameter, V) / 340, ng = p.idleNg + (1 - p.idleNg) * Math.sqrt(cl(thr, 0, 1));
    const r = bpf / p.bladeHz * dop; set(n.prop.playbackRate, r); set(n.prop2.playbackRate, r * 1.004);
    // blade noise grows steeply with tip speed and with the load on the blades; the higher harmonics come up most
    const load = (0.22 + 0.78 * cl(thr, 0, 1)) * Math.pow(cl(tip, 0.05, 1.05) / 0.78, 3.2); set(n.propG.gain, 0.9 * load * (1 - 0.25 * Math.abs(front))); set(n.prop2G.gain, 0.35 * load); set(n.propShelf.gain, cl((tip - 0.7) * 34 + 5 * thr - 6, -14, 8));
    set(n.core.playbackRate, (0.62 + 0.46 * ng) * dop); set(n.coreG.gain, (0.10 + 0.42 * ng * ng) * (inside ? 0.6 : 1 + 0.35 * front)); set(n.coreHi.gain, inside ? -9 : 5 * front - 1);
    const q = Math.pow(V / 120, 2); set(n.windG.gain, cl(q, 0, 4) * (inside ? 0.40 : 0.16)); set(n.windF.frequency, 260 + 5.5 * V);
    // distance: 1/r, and the air swallows the high notes
    const d = Math.max(dist, 6); set(n.air.frequency, inside ? 2400 : cl(20000 / (1 + d / 260), 380, 18000), 0.1); set(n.master.gain, p.level * (inside ? 0.55 : cl(16 / d, 0, 1.4)), 0.08);
  }
  stop() { const n = this.n; this.n = null; if (!n?.ready) return; const t = n.ctx.currentTime; n.master.gain.setTargetAtTime(0, t, 0.08); for (const k of ['prop', 'prop2', 'core', 'wind']) n[k].stop(t + 0.5); }
}

/** business jet: fan and turbine whine (ahead), exhaust roar (behind) and wind. p: { idle: N1 at idle (0..1), level } */
export class JetSound {
  constructor(p = {}) { this.p = { idle: 0.27, level: 1, ...p }; this.n = null; }
  async start(ctx, out = ctx.destination) {
    if (this.n) return; const n = this.n = { ctx }, [whine, roar] = await Promise.all([load(ctx, 'jet_whine.wav'), load(ctx, 'jet_roar.wav')]); if (this.n !== n) return;
    const G = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; }, F = (type, f, q, to) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; }, S = (buf, to, at = 0) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(to); s.start(0, at); return s; };
    n.master = G(0, out); n.air = F('lowpass', 18000, 0.4, n.master);
    n.whineG = G(0, n.air); n.whine = S(whine, n.whineG); n.whine2G = G(0, n.air); n.whine2 = S(whine, n.whine2G, 2.6);           // two engines, never quite the same speed: a slow beat
    n.roarG = G(0, n.air); n.roarF = F('lowpass', 900, 0.4, n.roarG); n.roar = S(roar, n.roarF); n.roar2 = S(roar, n.roarF, 2.1); n.roar2.playbackRate.value = 0.83;
    n.windG = G(0, n.air); n.windF = F('bandpass', 500, 0.35, n.windG); n.wind = S(roar, n.windF, 1.3); n.wind.playbackRate.value = 1.4; n.ready = true;
  }
  /** n1 0..1, V m/s, dist m, closing m/s (+ = coming nearer), front = cos of the angle nose - listener, inside: listener in the cabin */
  update({ n1 = null, thr = 0, V = 0, dist = 15, closing = 0, front = 0, inside = false } = {}) {
    const n = this.n, p = this.p; if (!n?.ready) return; const t = n.ctx.currentTime, set = (a, v, k = 0.06) => a.setTargetAtTime(v, t, k), dop = inside ? 1 : 343 / (343 - cl(closing, -240, 240)), N = n1 ?? p.idle + (1 - p.idle) * Math.sqrt(cl(thr, 0, 1)), x = cl((N - p.idle) / (1 - p.idle), 0, 1);
    set(n.whine.playbackRate, (0.80 + 0.62 * x) * dop); set(n.whine2.playbackRate, (0.80 + 0.62 * x) * 1.0035 * dop); const w = (0.20 + 0.16 * x) * cl(1 + 0.75 * front, 0.25, 1.75) * (inside ? 0.25 : 1); set(n.whineG.gain, w); set(n.whine2G.gain, w * 0.8);
    // jet noise rises with about the eighth power of the exhaust speed relative to the air
    const jet = Math.pow(cl(0.32 + 0.68 * N - V / 900, 0.05, 1), 4.2); set(n.roarG.gain, 1.9 * jet * cl(1 - 0.45 * front, 0.5, 1.45) * (inside ? 0.30 : 1)); set(n.roarF.frequency, (500 + 5200 * x) * dop); set(n.roar.playbackRate, (0.80 + 0.30 * x) * dop);
    set(n.windG.gain, cl(Math.pow(V / 150, 2), 0, 3) * (inside ? 0.42 : 0.22)); set(n.windF.frequency, 300 + 4 * V);
    const d = Math.max(dist, 8); set(n.air.frequency, inside ? 2200 : cl(20000 / (1 + d / 260), 380, 18000), 0.1); set(n.master.gain, p.level * (inside ? 0.5 : cl(20 / d, 0, 1.3)), 0.08);
  }
  stop() { const n = this.n; this.n = null; if (!n?.ready) return; const t = n.ctx.currentTime; n.master.gain.setTargetAtTime(0, t, 0.08); for (const k of ['whine', 'whine2', 'roar', 'roar2', 'wind']) n[k].stop(t + 0.5); }
}
