// F+W C-3605 "Schlepp", turboprop target tug of the Swiss Air Force 1971-1987. Geometry + paint: tools/aircraft/c3605.py, c3605_air.py, c3605_livery.py. Interface: see index.js.
import * as THREE from 'three';
import { AcMaterials, SelfShadow, Lod, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './acmat.js?v=c1227f';
import { TurbopropSound } from './acsound.js?v=c1227f';
import { boardCrew } from './crew.js?v=c1227f';
import { C3605_FLIGHT } from './c3605_flight.js?v=c1227f';
const V_ = '3', url = (f) => new URL('./c3605/' + f + '?v=' + V_, import.meta.url).href, deg = Math.PI / 180, _v = new THREE.Vector3(), RT = { main: .350, tail: .158 };
/** paint schemes: one colour texture each (tools/aircraft/c3605_livery.py) */
export const LIVERIES = { 'Swiss Air Force C-497 (target tug)': 'c497', 'C-509 / HB-RDH, silver': 'c509' };
export const VARIANTS = Object.keys(LIVERIES);

/** round instruments on one 4 x 4 sheet, drawn by code after the panel of the real aircraft */
function dials() {
  const N = 1024, C = 256, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'); g.fillStyle = '#070707'; g.fillRect(0, 0, N, N); g.textAlign = 'center'; g.textBaseline = 'middle';
  const W = '#e2e1d2', text = (s, x, y, f = 20, col = W) => { g.fillStyle = col; g.font = `600 ${f}px "Arial Narrow", Arial`; g.fillText(s, x, y); };
  const scale = (a0, a1, n, sub, lab, f = 20, r = 110) => { for (let i = 0; i <= n * sub; i++) { const a = (a0 + (a1 - a0) * i / (n * sub)) * deg, m = i % sub === 0, k = r - (m ? 20 : 11); g.strokeStyle = W; g.lineWidth = m ? 5 : 2.5; g.beginPath(); g.moveTo(r * Math.sin(a), -r * Math.cos(a)); g.lineTo(k * Math.sin(a), -k * Math.cos(a)); g.stroke(); if (m && lab[i / sub] !== undefined) text(lab[i / sub], (r - 38) * Math.sin(a), -(r - 38) * Math.cos(a), f); } };
  const hand = (a, r = 86, w = 9, col = '#f1f0e4') => { g.save(); g.rotate(a * deg); g.fillStyle = col; g.beginPath(); g.moveTo(-w / 2, 22); g.lineTo(-w / 2, -r * .75); g.lineTo(0, -r); g.lineTo(w / 2, -r * .75); g.lineTo(w / 2, 22); g.fill(); g.restore(); g.fillStyle = '#1b1b1b'; g.beginPath(); g.arc(0, 0, 11, 0, 7); g.fill(); };
  const arc = (r, a, b, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(0, 0, r, (a - 90) * deg, (b - 90) * deg); g.stroke(); }, num = (a, b, s) => Array.from({ length: Math.round((b - a) / s) + 1 }, (_, i) => String(a + i * s));
  const cell = (i, f) => { g.save(); g.beginPath(); g.rect((i % 4) * C, (i >> 2) * C, C, C); g.clip(); g.translate((i % 4 + .5) * C, ((i >> 2) + .5) * C); g.fillStyle = '#0b0b0b'; g.fillRect(-128, -128, 256, 256); f(); g.restore(); };
  cell(0, () => { scale(-150, 165, 7, 4, num(0, 700, 100), 23); text('km/h', 0, 40, 18); hand(-150); });
  cell(1, () => { g.fillStyle = '#4d86a8'; g.fillRect(-100, -100, 200, 104); g.fillStyle = '#2b1f15'; g.fillRect(-100, 4, 200, 100); g.fillStyle = W; g.fillRect(-100, 1, 200, 5); for (const y of [-52, -28, 32, 56]) g.fillRect(-24, y, 48, 3); g.strokeStyle = '#0b0b0b'; g.lineWidth = 46; g.beginPath(); g.arc(0, 0, 122, 0, 7); g.stroke(); g.fillStyle = '#e8b21c'; g.fillRect(-62, 0, 40, 7); g.fillRect(22, 0, 40, 7); g.beginPath(); g.arc(0, 3, 6, 0, 7); g.fill(); });
  cell(2, () => { scale(-270, 90, 8, 5, ['0', '5', '10', '15', '20', '15', '10', '5'], 22); text('Monte', 26, -34, 20); text('Descend', 22, 34, 20); text('m/s', 48, 0, 16); hand(-90, 84, 8); });
  cell(3, () => { scale(0, 360, 10, 5, num(0, 9, 1), 30); text('ALT', 0, -36, 15); text('m', 0, 38, 17); hand(52, 56, 13); hand(170, 92, 8); });
  cell(4, () => { g.fillStyle = '#17191a'; g.fillRect(-92, -34, 184, 72); for (let i = -9; i <= 9; i++) { g.fillStyle = W; g.fillRect(i * 10 - 1.5, 10, 3, i % 3 ? 14 : 24); } text('33', -58, -10, 28); text('N', 2, -10, 30); text('3', 60, -10, 28); g.fillStyle = '#e8b21c'; g.fillRect(-1.5, -40, 3, 84); });
  cell(5, () => { g.fillStyle = W; for (const a of [-28, 0, 28]) { g.save(); g.rotate(a * deg); g.fillRect(-6, -106, 12, 24); g.restore(); } hand(0, 78, 12); g.fillStyle = W; g.beginPath(); g.roundRect(-62, 44, 124, 26, 13); g.fill(); g.fillStyle = '#0b0b0b'; g.beginPath(); g.arc(0, 57, 11, 0, 7); g.fill(); g.fillRect(-20, 44, 3, 26); g.fillRect(17, 44, 3, 26); });
  cell(6, () => { for (let i = 0; i < 36; i++) { g.save(); g.rotate(i * 10 * deg); g.fillStyle = W; g.fillRect(-1.5, -110, 3, i % 3 ? 10 : 18); g.restore(); if (i % 3 === 0) text(['N', '3', '6', 'E', '12', '15', 'S', '21', '24', 'W', '30', '33'][i / 3], 76 * Math.sin(i * 10 * deg), -76 * Math.cos(i * 10 * deg), 22); } g.strokeStyle = W; g.lineWidth = 5; for (const [x, y] of [[34, 48], [-40, 44]]) { g.beginPath(); g.moveTo(-x, y); g.lineTo(x, -y); g.stroke(); } });
  cell(7, () => { scale(0, 360, 12, 5, ['12', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11'], 25); hand(305, 54, 11); hand(60, 86, 7); });
  cell(8, () => { scale(-140, 140, 7, 4, num(0, 70, 10), 22); arc(114, -60, 90, 5, '#2f8a3f'); arc(114, 118, 140, 5, '#a8231a'); text('PSI', 0, 36, 17); text('TORQUE', 0, 56, 14); hand(-140, 86, 8); });
  cell(9, () => { scale(-140, 140, 8, 2, num(0, 8, 1), 23); arc(114, -20, 92, 5, '#2f8a3f'); arc(114, 112, 140, 5, '#a8231a'); text('EGT', 0, 36, 17); text('°C x 100', 0, 56, 14); hand(-132, 86, 8); });
  cell(10, () => { scale(-120, 120, 6, 2, num(0, 150, 25), 20); text('O2', 0, 40, 20); hand(60); });
  cell(11, () => { scale(-150, 150, 5, 5, ['0', '5', '10', '15', '20', '25'], 23); text('KABEL', 0, 34, 18); text('m x 100', 0, 56, 14); hand(-150, 88, 8); });
  cell(12, () => { scale(-110, 110, 5, 2, num(0, 500, 100), 21); text('LITER', 0, 40, 20); hand(62, 82, 9); });
  cell(13, () => { scale(-130, 130, 6, 2, num(0, 120, 20), 21); text('°C', 0, 40, 22); arc(114, 20, 86, 6, '#2f8a3f'); hand(-60); });
  cell(14, () => { scale(-120, 120, 5, 2, num(0, 100, 20), 22); text('PSI', 0, 40, 22); arc(114, 10, 80, 6, '#2f8a3f'); hand(-120); });
  cell(15, () => { scale(-60, 60, 3, 5, ['0', '10', '20', '30'], 25); text('VOLT', 0, 44, 22); hand(36); });
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const pitchOf = ({ ground: { nose: a, main: b } }) => Math.atan2(b[0] - a[0], b[1] - a[1]), parked = (e) => { const p = pitchOf(e), b = e.ground.main; return -((b[0] - e.cg[1]) * Math.cos(p) - (b[1] - e.cg[2]) * Math.sin(p)); };
const swap = (m, ...q) => { for (const [a, b] of q) { if (!(a instanceof RegExp ? a.test(m.fragmentShader) : m.fragmentShader.includes(a))) console.warn('c3605.js: shader text not found:', a); m.fragmentShader = m.fragmentShader.replace(a, b); } return m; };

export async function load({ renderer, uniforms, variant = VARIANTS[0], seed }) {
  if (!LIVERIES[variant]) variant = VARIANTS[0]; const tex = {}, skin = async (v) => (tex[v] ??= await loadTexture(url(`livery_${LIVERIES[v]}.webp`)));
  const [gltf, col, det] = await Promise.all([loadGLBZ(url('c3605.glbz')), skin(variant), loadTexture(url('detail.webp'), { srgb: false, rg: true })]);
  const M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}; group.name = 'c3605'; group.add(root); const dt_ = dials();
  const face = swap(M.screen(dt_), ['lit(n, V, vec3(0.012), 0.12, 0.0, vC.a, uJetSh * selfSh(n)) + texture2D(uScr, vec2(vUv.x, vUv.y)).rgb * 0.55 * uOn', 'lit(n, V, texture2D(uScr, vUv).rgb * 0.95 + 0.004, 0.10, 0.0, vC.a, uJetSh * selfSh(n))']);
  const mats = { paint: swap(M.paint(col, det), [/n = normalize\(n \+ 0\.0\d+ \* far \* vec3\(w1 \+ 0\.5 \* w2, w3, w2 \+ w3\)\);/, /* glsl */`
  // riveted thin sheet: waves in every skin and shallow pillows between the frames of the fuselage (0.41 m apart)
  float body = step(vUv.y, 0.3155), pil = body * sin(6.2832 * (vUv.x * 12.0471 + 0.588) / 0.205);
  n = normalize(n + far * (0.0135 * vec3(w1 + 0.5 * w2, w3, w2 + w3) + vec3(0.0, 0.0, 0.0075 * pil)));`], ['gl_FragColor = vec4(aerial(col, vW, uCamPos), 1.0);', /* glsl */`
  // black paint stays black under the open sky: the blue of the reflected sky is taken out
  float blk = (1.0 - smoothstep(0.03, 0.08, max(pm.r, max(pm.g, pm.b)))) * step(0.9, pm.a); col = mix(col, vec3(dot(col, vec3(0.45, 0.45, 0.10))) * vec3(1.02, 1.0, 1.0), 0.88 * blk);
  gl_FragColor = vec4(aerial(col, vW, uCamPos), 1.0);`]), parts: M.parts(), ...M.crew(), glass: M.glass([0.76, 0.80, 0.78, 0.05]), screen: face }, glow = {};
  root.traverse((o) => { if (o.name) N[o.name] = o; });
  root.traverse((o) => {
    if (!o.isMesh) return; const m = o.material.name; o.userData.kind = m;
    if (m === 'glow') { const k = o.parent.name; o.material = glow[k] ??= M.glow(k === 'navL' ? 0xff2a12 : k === 'navR' ? 0x18ff50 : k === 'beacon' ? 0xff2010 : 0xfff2dd, k === 'beacon' ? 14 : k.startsWith('nav') ? 4 : 10); } else o.material = mats[m];
    if (m === 'glass') o.renderOrder = 4;
  });
  const R = C3605_FLIGHT.prop.diameter / 2, sph = new THREE.Vector3(0, 0, .9), extras = root.userData, lod = new Lod(root), self = new SelfShadow(S, 7.7), LR = ['L', 'R'];
  const dg = new THREE.CircleGeometry(R, 72); { const p = dg.attributes.position, u = dg.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / R / 2 + .5, p.getY(i) / R / 2 + .5); }
  dg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(dg.attributes.position.count * 4).fill(1), 4));
  const dm = swap(M.disc(3, [1.391 / R, .134 / R, 5, .01]), ['R = 1.194', `R = ${R.toFixed(3)}`], ['mix(vec3(0.012, 0.013, 0.015), vec3(0.20), clamp(band, 0.0, 1.0))', 'mix(vec3(0.055, 0.060, 0.064), vec3(0.42, 0.23, 0.01), clamp(band, 0.0, 1.0))']), disc = new THREE.Mesh(dg, dm); disc.position.copy(N.prop.position); disc.renderOrder = 5; root.add(disc); self.skip.add(disc);
  const blades = [N.blade0, N.blade1, N.blade2], slide = Object.fromEntries(LR.map((s) => [s, { p: N['slide' + s].position.clone(), a: new THREE.Vector3(...N['slide' + s].userData.axis) }]));
  /** change the paint; resolves when the texture is there */
  async function setVariant(name) { if (!LIVERIES[name]) name = VARIANTS[0]; api.variant = name; mats.paint.uniforms.uMap.value = await skin(name); }
  const heads = { t: 0, a: 0, b: 0, ta: 0, tb: 0 }, st = { p: 0, r: 0, y: 0, f: 0, np: 0, ang: 0, gear: -1, wheel: 0, t: 0, creep: 0 };
  /** the legs swing backwards one after the other; the lower part turns through 90 degrees on the way, so the wheel lies flat in the wing */
  function gearPose(t) { for (const s of LR) { const q = 1 - sstep(s === 'L' ? 0 : .10, s === 'L' ? .90 : 1, t); hinge(N['gear' + s], N['gear' + s].userData.up * q); hinge(N['twist' + s], N['twist' + s].userData.turn * sstep(.05, .85, q)); } st.gear = t; }
  // modelled with the springs pressed in; in the air the legs come out, in the wells they are pulled in again
  // the two halves of the torque link behind each leg follow the stroke: both ends stay on their hinges, the knee closes
  const knee = Object.fromEntries(LR.map((s) => { const U = N['linkU' + s], D = N['linkD' + s], u = U.userData.knee, d = D.userData.knee, a = slide[s].a, L = N['slide' + s].position; return [s, { a: Math.hypot(u[1], u[2]), b: Math.hypot(d[1], d[2]), pu: Math.atan2(u[2], u[1]), pd: Math.atan2(d[2], d[1]), y: D.position.y + L.y - U.position.y, z: D.position.z + L.z - U.position.z, ay: a.y, az: a.z }]; }));
  function legs(w, t) {
    for (const s of LR) {
      const q = N['slide' + s].userData.slide * (1 - w) * sstep(.4, .95, t), k = knee[s], y = k.y + k.ay * q, z = k.z + k.az * q, D = Math.hypot(y, z), f = Math.atan2(z, y), g = Math.acos(clamp((k.a * k.a + D * D - k.b * k.b) / (2 * k.a * D), -1, 1));
      N['slide' + s].position.copy(slide[s].p).addScaledVector(slide[s].a, q); const h = [f - g, f + g].reduce((m, v) => (Math.cos(v - k.pu) > Math.cos(m - k.pu) ? v : m)), e = Math.atan2(k.a * Math.sin(h) - z, k.a * Math.cos(h) - y); hinge(N['linkU' + s], h - k.pu); hinge(N['linkD' + s], e - k.pd);
    }
  }
  const api = {
    group, flight: C3605_FLIGHT, materials: M, nodes: N, extras, variant, lod,
    /** eye of the pilot (own frame), and height of the origin above the ground when parked on three wheels */
    eye: [0, extras.eyeF[1] + .02, extras.eyeF[2] + .02], wheels: parked(extras), parkedPitch: pitchOf(extras),
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); thr, gearT (1 = down), flaps 0..1; V m/s; wow = weight on wheels 0..1 */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, thr = 0, gearT = 0, flaps = 0, V = 0, camPos = null, wow = 0, rpm = null, lights = true, blur = null, look = 0, inside = false } = {}) {
      st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v); e('p', clamp(pitch, -1, 1), .07); e('r', clamp(roll, -1, 1), .07); e('y', clamp(yaw, -1, 1), .08); e('f', clamp(flaps, 0, 1), 1.2);
      const D = C3605_FLIGHT.deflection, el = -st.p * (st.p > 0 ? D.elevatorUp : D.elevatorDown) * deg, ail = (v) => -(v > 0 ? D.aileronUp : D.aileronDown) * v * deg; hinge(N.elevatorL, el); hinge(N.elevatorR, el); hinge(N.aileronL, ail(-st.r)); hinge(N.aileronR, ail(st.r)); for (const s of LR) { hinge(N['rudder' + s], st.y * D.rudder * deg); hinge(N['flap' + s], st.f * N['flap' + s].userData.max); } hinge(N.tailLeg, wow > 0 ? st.y * 25 * deg : 0);
      hinge(N.stickF, st.p * .16); heads.t -= dt; if (heads.t < 0) { heads.t = 1.5 + 3 * Math.random(); heads.ta = (Math.random() - .5) * .5; heads.tb = (Math.random() - .5) * .8; } heads.a = follow(heads.a, heads.ta, dt, .35); heads.b = follow(heads.b, heads.tb, dt, .45); hinge(N.headF, look + heads.a - st.r * .25); hinge(N.headR, heads.b - st.r * .2);
      if (gearT !== st.gear) gearPose(gearT); legs(clamp(wow, 0, 1), gearT); if (wow > 0 && gearT > .9) { st.wheel -= V * dt; hinge(N.wheelL, st.wheel / RT.main); hinge(N.wheelR, st.wheel / RT.main); hinge(N.tailWheel, st.wheel / RT.tail); }
      const want = rpm ?? (thr <= 0 && V < 1 ? C3605_FLIGHT.prop.groundIdle : C3605_FLIGHT.prop.rpm), rps = e('np', want, 1.2) / 60; st.ang = (st.ang + rps * 2 * Math.PI * dt) % (2 * Math.PI); st.creep = (st.creep + dt * 1.1) % (2 * Math.PI); hinge(N.prop, st.ang);
      const b = blur ?? sstep(.25, .9, rps * 2 * Math.PI / 60); for (const q of blades) q.visible = b < .98; disc.visible = b > .02; dm.uniforms.uBlur.value = b; dm.uniforms.uPhase.value = st.creep;
      if (camPos) lod.update(camPos.distanceTo(_v.copy(group.position)));
      if (mats.glass.uniforms.uInside) mats.glass.uniforms.uInside.value = inside ? 1 : 0;
      const L = lights ? 1 : 0, dn = gearT > .98 ? L : 0, on = { navL: L, navR: L, navT: L, lampL: dn, lampR: dn, landing: dn, beacon: L * ((st.t % 1.2) < .12) }; for (const k in glow) glow[k].uniforms.uOn.value = on[k] ?? 0;
      disc.updateMatrixWorld(); dm.uniforms.uCtr.value.copy(disc.matrixWorld);
    },
    get propRpm() { return st.np; },
    selfShadow(r, camera) { self.render(r, camera, group, sph); }, setVariant, sound: null,
    dispose() { M.dispose(); self.dispose(); for (const t of Object.values(tex)) t.dispose(); det.dispose(); dt_.dispose(); root.traverse((o) => o.geometry?.dispose()); api.sound.stop(); },
  };
  const ts = new TurbopropSound(C3605_FLIGHT.sound), up = ts.update.bind(ts); ts.update = (o = {}) => { ts.p.level = C3605_FLIGHT.sound.level * (o.inside ? .6 : 1); up({ ...o, rpm: st.np }); }; api.sound = ts;
  gearPose(0); api.crew = await boardCrew({ root, materials: mats, lod, seed, seats: ['F', 'R'].map((s) => ({ body: 'pilot' + s, head: 'head' + s, gear: ['headset', 'leather'], shades: .5 })) }); root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; }); return api;
}
