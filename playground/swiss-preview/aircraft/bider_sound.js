// Gnome rotary: seven cylinders that turn with the propeller and know no throttle, only a button that cuts the ignition ("blip switch"). No free recording of one was
// used: the firing comes from the two CC0 loops of a 'Proctor' already in sound/ (see p1.md), played at seven cylinders' frequency; the whirl of the turning
// cylinders, the ragged firing, the propeller and the wind are synthesis.
const url = (f) => new URL('./sound/' + f, import.meta.url).href, cl = (x, a, b) => Math.min(b, Math.max(a, x)), cache = new WeakMap();
const fetchLoop = (ctx, f) => { let m = cache.get(ctx); if (!m) cache.set(ctx, m = {}); return (m[f] ??= fetch(url(f)).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b))); };
const LOW = 18.54 * 3, HIGH = 39.38 * 3;
/** ignition on (1) or cut (0) at the time t (s): from two thirds of the lever the engine runs through, below it is blipped, the shorter the less power is asked for */
export const blip = (thr, t) => { if (thr >= .66) return 1; const duty = .26 + .95 * thr, T = 1.15, n = Math.floor(t / T), j = .18 * Math.sin(n * 12.9898) , x = t / T - n; return x < duty * (1 + j) ? 1 : 0; };
export class RotarySound {
  constructor(p = {}) { this.p = { cylinders: 7, blades: 2, diameter: 2.55, maxRpm: 1200, idleRpm: 640, level: 1, ...p }; this.n = null; this.t = 0; this.fire = 1; }
  async start(ctx, out = ctx.destination) {
    if (this.n) return; const n = this.n = { ctx, src: [] }, [lo, hi] = await Promise.all([fetchLoop(ctx, 'v8_low.wav'), fetchLoop(ctx, 'v8_high.wav')]); if (this.n !== n) return;
    const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; }, filt = (type, f, q, to) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; };
    const play = (buf, to, at = 0) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(to); s.start(0, at); n.src.push(s); return s; }, osc = (h, d) => { const N = h, re = new Float32Array(N), im = new Float32Array(N); for (let k = 1; k < N; k++) im[k] = Math.pow(d, k) * (k % 2 ? 1 : .85); const o = ctx.createOscillator(); o.setPeriodicWave(ctx.createPeriodicWave(re, im)); o.start(); n.src.push(o); return o; };
    n.comp = ctx.createDynamicsCompressor(); n.comp.threshold.value = -14; n.comp.ratio.value = 4; n.comp.attack.value = .004; n.comp.release.value = .12; n.comp.connect(out); n.master = gain(0, n.comp); n.air = filt('lowpass', 14000, .5, n.master); n.shelf = filt('highshelf', 1100, .7, n.air); n.body = filt('peaking', 210, .8, n.shelf); n.body.gain.value = 5;
    n.fireG = gain(1, n.body); n.g = [0, 1, 2].map(() => gain(0, n.fireG)); n.s = [play(lo, n.g[0]), play(lo, n.g[1], 2.3), play(hi, n.g[2], 1.1)];
    // each exhaust note swells and falls once a turn, because the open valves pass the listener
    n.trem = ctx.createOscillator(); n.trem.frequency.value = 20; n.tremG = ctx.createGain(); n.tremG.gain.value = .22; n.trem.connect(n.tremG); n.tremG.connect(n.fireG.gain); n.trem.start(); n.src.push(n.trem);
    n.prop = osc(20, .66); n.propG = gain(0, n.air); n.prop.connect(n.propG);
    const nb = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate), d = nb.getChannelData(0); let q = 0; for (let i = 0; i < d.length; i++) { q = .93 * q + .07 * (Math.random() * 2 - 1); d[i] = q * 3; }
    n.whirlG = gain(0, n.air); n.whirlM = gain(.6, n.whirlG); n.whirlF = filt('bandpass', 620, .8, n.whirlM); play(nb, n.whirlF); n.wo = ctx.createOscillator(); n.wo.frequency.value = 140; n.woG = ctx.createGain(); n.woG.gain.value = .4; n.wo.connect(n.woG); n.woG.connect(n.whirlM.gain); n.wo.start(); n.src.push(n.wo);
    n.windG = gain(0, n.air); n.windF = filt('bandpass', 420, .4, n.windG); play(nb, n.windF, 1.3); n.hum = osc(6, .4); n.humG = gain(0, n.air); n.hum.connect(n.humG); n.ready = true;      // singing wires
  }
  /** rpm of the propeller, thr 0..1, V m/s, dist m, closing m/s (+ = coming nearer), front = cos of the angle nose - listener, inside: listener in the cockpit */
  update({ rpm = 900, thr = 0, V = 0, dist = 15, closing = 0, front = 0, inside = false } = {}) {
    const n = this.n, p = this.p; if (!n?.ready) return; const t = n.ctx.currentTime, set = (a, v, k = .05) => a.setTargetAtTime(v, t, k), dop = inside ? 1 : 343 / (343 - cl(closing, -200, 200)), run = rpm > 60 ? 1 : 0, sp = cl(rpm / p.maxRpm, 0, 1.2), turn = rpm / 60;
    const on = run * blip(thr, performance.now() / 1000), fire = turn * p.cylinders / 2, x = cl((fire - LOW) / (HIGH - LOW), 0, 1), a = Math.cos(x * Math.PI / 2), b = Math.sin(x * Math.PI / 2), e = 1.15 * (.42 + .58 * sp);
    [fire / LOW, fire / LOW * 1.006, fire / HIGH].forEach((v, i) => set(n.s[i].playbackRate, cl(v * dop, .2, 4))); [.95 * a, .6 * a, 1.1 * b].forEach((v, i) => set(n.g[i].gain, v * e * on, on ? .018 : .035)); set(n.trem.frequency, Math.max(turn * dop, .5)); set(n.wo.frequency, Math.max(turn * p.cylinders * dop, 1));
    set(n.shelf.gain, inside ? -5 : cl(-1 + 3 * sp - 3 * front, -8, 5)); const tip = Math.hypot(turn * Math.PI * p.diameter, V) / 340; set(n.prop.frequency, Math.max(turn * p.blades * dop, 1)); set(n.propG.gain, run * cl(.07 + .55 * Math.pow(cl((tip - .15) / .5, 0, 1.2), 2), 0, .4) * (inside ? .6 : 1));
    set(n.whirlG.gain, run * .22 * sp * sp); const q = (V / 30) ** 2; set(n.windG.gain, cl(q, 0, 2.5) * (inside ? .55 : .10)); set(n.windF.frequency, 260 + 14 * V); set(n.hum.frequency, 90 + 9 * V); set(n.humG.gain, cl(q, 0, 2) * (inside ? .018 : .008));
    const d = Math.max(dist, 5); set(n.air.frequency, inside ? 5200 : cl(20000 / (1 + d / 260), 380, 14000), .1); set(n.master.gain, .9 * p.level * (inside ? .55 : cl(60 / d, 0, 2.2)), .08);
  }
  stop() { const n = this.n; this.n = null; if (!n?.ready) return; const t = n.ctx.currentTime; n.master.gain.setTargetAtTime(0, t, .08); for (const s of n.src) s.stop(t + .5); }
}
