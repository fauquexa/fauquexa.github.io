// Four nine-cylinder Wright Cyclones. No free recording of one was used: the voices come from the two CC0 loops of a 'Proctor' that are already in sound/
// (nearest family: an air-cooled piston engine, see b17.md), played at the firing frequency of nine cylinders and darkened. Every engine has its own voice and
// its own propeller tone, and runs up to half a per cent off the others: that gives the slow beat of a four-engined aeroplane.
const url = (f) => new URL('./sound/' + f, import.meta.url).href, cl = (x, a, b) => Math.min(b, Math.max(a, x)), cache = new WeakMap();
const fetchLoop = (ctx, f) => { let m = cache.get(ctx); if (!m) cache.set(ctx, m = {}); return (m[f] ??= fetch(url(f)).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b))); };
const LOW = 18.54 * 3, HIGH = 39.38 * 3;                              // firing frequency (Hz) of the two loops
const OFF = [1.0040, 0.9985, 1, 0.9952], PAN = [-.5, -.22, .22, .5];   // speed of each engine relative to the third, place in the stereo picture

export class FourRadials {
  /** p: { cylinders, blades, diameter (m), gear (engine turns per propeller turn), maxRpm, idleRpm (propeller), level } */
  constructor(p = {}) { this.p = { cylinders: 9, blades: 3, diameter: 3.53, gear: 16 / 9, maxRpm: 1406, idleRpm: 400, level: 1, ...p }; this.n = null; }
  async start(ctx, out = ctx.destination) {
    if (this.n) return; const n = this.n = { ctx, src: [] }, [lo, hi] = await Promise.all([fetchLoop(ctx, 'v8_low.wav'), fetchLoop(ctx, 'v8_high.wav')]); if (this.n !== n) return;
    const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; }, filt = (type, f, q, to) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; };
    const play = (buf, to, at = 0) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(to); s.start(0, at); n.src.push(s); return s; };
    n.master = gain(0, out); n.air = filt('lowpass', 16000, 0.5, n.master); n.shelf = filt('highshelf', 800, 0.7, n.air); n.body = filt('lowshelf', 160, 0.7, n.shelf); n.body.gain.value = 6;
    const N = 24, re = new Float32Array(N), im = new Float32Array(N); for (let k = 1; k < N; k++) im[k] = Math.pow(0.62, k) * (k % 2 ? 1 : 0.9); const wave = ctx.createPeriodicWave(re, im);
    n.e = PAN.map((x, i) => { const pan = ctx.createStereoPanner(), pp = ctx.createStereoPanner(); pan.pan.value = pp.pan.value = x; pan.connect(n.body); pp.connect(n.air); const gl = gain(0, pan), gh = gain(0, pan), po = ctx.createOscillator(), pg = gain(0, pp); po.setPeriodicWave(wave); po.connect(pg); po.start(); n.src.push(po); return { pan, pp, gl, gh, l: play(lo, gl, i * 1.13), h: play(hi, gh, i * .97), po, pg }; });
    const nb = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate), d = nb.getChannelData(0); let q = 0; for (let i = 0; i < d.length; i++) { q = 0.93 * q + 0.07 * (Math.random() * 2 - 1); d[i] = q * 3; } n.windG = gain(0, n.air); n.windF = filt('bandpass', 420, 0.4, n.windG); play(nb, n.windF); n.ready = true;
  }
  /** rpm of the propellers, thr 0..1, V m/s, dist m, closing m/s (+ = coming nearer), front = cos of the angle nose - listener, inside: listener in the cockpit */
  update({ rpm = 800, thr = 0, V = 0, dist = 25, closing = 0, front = 0, inside = false } = {}) {
    const n = this.n, p = this.p; if (!n?.ready) return; const t = n.ctx.currentTime, set = (a, v, k = 0.07) => a.setTargetAtTime(v, t, k), dop = inside ? 1 : 343 / (343 - cl(closing, -200, 200)), run = rpm > 40 ? 1 : 0, sp = cl(rpm / p.maxRpm, 0, 1.2);
    const near = cl(1 - dist / 120, 0, 1), e = run * 0.55 * (0.34 + 0.66 * cl(thr, 0, 1)) * (0.35 + 0.65 * sp), tip = Math.hypot(rpm / 60 * Math.PI * p.diameter, V) / 335;
    n.e.forEach((q, i) => { const w = OFF[i] + .0008 * Math.sin(t * (.11 + .03 * i) + i * 2), r = rpm * w, fire = r / 60 * p.gear * p.cylinders / 2, x = cl((fire - LOW) / (HIGH * 1.1 - LOW), 0, 1);
      set(q.l.playbackRate, cl(fire / LOW * dop, 0.2, 4)); set(q.h.playbackRate, cl(fire / HIGH * dop, 0.2, 4)); set(q.gl.gain, e * Math.cos(x * Math.PI / 2)); set(q.gh.gain, e * Math.sin(x * Math.PI / 2)); set(q.pan.pan, PAN[i] * (inside ? 1 : near)); set(q.pp.pan, PAN[i] * (inside ? 1 : near));
      set(q.po.frequency, Math.max(r / 60 * p.blades * dop, 1)); set(q.pg.gain, run * cl(0.05 + 0.24 * Math.pow(cl((tip - 0.30) / 0.5, 0, 1.2), 2), 0, 0.32) * (inside ? 0.6 : 1)); });
    set(n.shelf.gain, inside ? -12 : cl(-7 + 4 * thr - 3 * front, -13, 0)); const q = (V / 90) ** 2; set(n.windG.gain, cl(q, 0, 4) * (inside ? 0.40 : 0.12)); set(n.windF.frequency, 220 + 5 * V);
    const d = Math.max(dist, 8); set(n.air.frequency, inside ? 1700 : cl(18000 / (1 + d / 300), 320, 15000), 0.1); set(n.master.gain, p.level * (inside ? 0.5 : cl(24 / d, 0, 1.2)), 0.08);
  }
  stop() { const n = this.n; this.n = null; if (!n?.ready) return; const t = n.ctx.currentTime; n.master.gain.setTargetAtTime(0, t, 0.08); for (const s of n.src) s.stop(t + 0.5); }
}
