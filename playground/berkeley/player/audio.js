// Vehicle sounds, synthesized on the map's existing WebAudio context (no files): a petrol engine (two detuned
// sawtooths + a sub square through a low-pass whose cut-off follows the revs), an electric hum (triangle + whine)
// for scooters and carts, tyre squeal (filtered noise) when sliding, and a thump on impacts.
// The graph is built once and left running at zero gain; parameters move with setTargetAtTime ~20 times a second.

export function createVehicleAudio() {
  let ac = null, g = null, last = 0;
  function build(ctx) {
    ac = ctx;
    const out = ac.createGain(); out.gain.value = 0.0; out.connect(ac.destination);
    // engine
    const eg = ac.createGain(); eg.gain.value = 0; const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 400; lp.Q.value = 2.5;
    const o1 = ac.createOscillator(), o2 = ac.createOscillator(), o3 = ac.createOscillator();
    o1.type = 'sawtooth'; o2.type = 'sawtooth'; o3.type = 'square';
    o1.frequency.value = 40; o2.frequency.value = 40; o3.frequency.value = 20; o2.detune.value = 9;
    const g3 = ac.createGain(); g3.gain.value = 0.5;
    o1.connect(lp); o2.connect(lp); o3.connect(g3).connect(lp); lp.connect(eg).connect(out);
    // electric
    const xg = ac.createGain(); xg.gain.value = 0; const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 1.2;
    const e1 = ac.createOscillator(), e2 = ac.createOscillator(); e1.type = 'triangle'; e2.type = 'sine'; e1.frequency.value = 120; e2.frequency.value = 900;
    const g2 = ac.createGain(); g2.gain.value = 0.25;
    e1.connect(bp); e2.connect(g2).connect(bp); bp.connect(xg).connect(out);
    // tyres
    const len = ac.sampleRate, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const ns = ac.createBufferSource(); ns.buffer = buf; ns.loop = true;
    const tf = ac.createBiquadFilter(); tf.type = 'bandpass'; tf.frequency.value = 1500; tf.Q.value = 6;
    const tg = ac.createGain(); tg.gain.value = 0;
    ns.connect(tf).connect(tg).connect(out);
    const now = ac.currentTime;
    o1.start(now); o2.start(now); o3.start(now); e1.start(now); e2.start(now); ns.start(now);
    g = { out, eg, lp, o1, o2, o3, xg, bp, e1, e2, tg, tf, noise: buf };
  }
  // u: { on, kind: 'gas'|'electric', rpm 0..1, load 0..1, speed m/s, slip 0..1 }
  function update(ctx, u, nowMs) {
    if (!ctx) { if (g) g.out.gain.setTargetAtTime(0, ac.currentTime, 0.05); return; }
    if (ctx !== ac) build(ctx);
    if (nowMs - last < 50) return;
    last = nowMs;
    const t = ac.currentTime, k = 0.06;
    g.out.gain.setTargetAtTime(u.on ? 1 : 0, t, u.on ? 0.15 : 0.08);
    if (!u.on) return;
    if (u.kind === 'gas') {
      const f = 32 + u.rpm * 95;
      g.o1.frequency.setTargetAtTime(f, t, k); g.o2.frequency.setTargetAtTime(f * 1.005, t, k); g.o3.frequency.setTargetAtTime(f * 0.5, t, k);
      g.lp.frequency.setTargetAtTime(260 + u.rpm * 900 + u.load * 700, t, k);
      g.eg.gain.setTargetAtTime(0.05 + 0.05 * u.load + 0.025 * u.rpm, t, k);
      g.xg.gain.setTargetAtTime(0, t, k);
    } else {
      const s = Math.min(1, u.speed / 7);
      g.e1.frequency.setTargetAtTime(90 + s * 260, t, k); g.e2.frequency.setTargetAtTime(700 + s * 1900, t, k);
      g.bp.frequency.setTargetAtTime(500 + s * 1500, t, k);
      g.xg.gain.setTargetAtTime((0.012 + 0.045 * s) * (0.6 + 0.4 * u.load), t, k);
      g.eg.gain.setTargetAtTime(0, t, k);
    }
    g.tg.gain.setTargetAtTime(u.slip > 0.25 && u.speed > 3 ? Math.min(0.09, (u.slip - 0.25) * 0.15) : 0, t, 0.05);
  }
  function thump(ctx, strength) {
    if (!ctx || !g || ctx !== ac) return;
    const src = ac.createBufferSource(), f = ac.createBiquadFilter(), gg = ac.createGain(), t = ac.currentTime;
    src.buffer = g.noise; f.type = 'lowpass'; f.frequency.value = 260; gg.gain.setValueAtTime(Math.min(0.5, 0.08 + strength * 0.05), t);
    gg.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    src.connect(f).connect(gg).connect(ac.destination); src.start(t, Math.random() * 0.5, 0.4);
  }
  function door(ctx) {
    if (!ctx || !g || ctx !== ac) return;
    const src = ac.createBufferSource(), f = ac.createBiquadFilter(), gg = ac.createGain(), t = ac.currentTime;
    src.buffer = g.noise; f.type = 'bandpass'; f.frequency.value = 520; f.Q.value = 2; gg.gain.setValueAtTime(0.12, t);
    gg.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    src.connect(f).connect(gg).connect(ac.destination); src.start(t, Math.random() * 0.5, 0.2);
  }
  return { update, thump, door };
}
