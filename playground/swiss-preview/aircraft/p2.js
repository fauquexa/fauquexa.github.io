// Pilatus P-2, trainer of the Swiss Air Force 1946-1981. Geometry + paint: tools/aircraft/p2.py, p2_air.py, p2_livery.py. Interface: see index.js.
import * as THREE from 'three';
import { AcMaterials, SelfShadow, Lod, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './p2/acmat.js?v=c1224u';
import { InvertedVSound } from './p2_sound.js?v=c1224u';
import { boardCrew } from './crew.js?v=c1224u';
import { P2_FLIGHT } from './p2_flight.js?v=c1224u';
const V_ = '1', url = (f) => new URL('./p2/' + f + '?v=' + V_, import.meta.url).href, deg = Math.PI / 180, _v = new THREE.Vector3();
/** paint schemes: one colour texture each (tools/aircraft/p2_livery.py) */
export const LIVERIES = { 'Swiss Air Force U-134': 'u134', 'Swiss Air Force A-126': 'a126' };
export const VARIANTS = Object.keys(LIVERIES);

/** round instruments of the 1940s on one 4 x 4 sheet, drawn by code: airspeed, turn, altimeter, climb, turn/slip, boost, rpm, oil ... */
function dials() {
  const N = 1024, C = 256, c = document.createElement('canvas'); c.width = N; c.height = N * 1.25; const g = c.getContext('2d'); g.fillStyle = '#070707'; g.fillRect(0, 0, N, N * 1.25); g.textAlign = 'center'; g.textBaseline = 'middle';
  const W = '#d9dcc0', text = (s, x, y, f = 20, col = W) => { g.fillStyle = col; g.font = `600 ${f}px "DIN Alternate", "Arial Narrow", Arial`; g.fillText(s, x, y); };
  const scale = (a0, a1, n, sub, lab, f = 20, r = 108) => { for (let i = 0; i <= n * sub; i++) { const a = (a0 + (a1 - a0) * i / (n * sub)) * deg, m = i % sub === 0, k = r - (m ? 20 : 11); g.strokeStyle = W; g.lineWidth = m ? 5 : 2.5; g.beginPath(); g.moveTo(r * Math.sin(a), -r * Math.cos(a)); g.lineTo(k * Math.sin(a), -k * Math.cos(a)); g.stroke(); if (m && lab[i / sub] !== undefined) text(lab[i / sub], (r - 38) * Math.sin(a), -(r - 38) * Math.cos(a), f); } };
  const hand = (a, r = 84, w = 9) => { g.save(); g.rotate(a * deg); g.fillStyle = '#e6e8c8'; g.beginPath(); g.moveTo(-w / 2, 22); g.lineTo(-w / 2, -r * .75); g.lineTo(0, -r); g.lineTo(w / 2, -r * .75); g.lineTo(w / 2, 22); g.fill(); g.restore(); g.fillStyle = '#1b1b1b'; g.beginPath(); g.arc(0, 0, 11, 0, 7); g.fill(); };
  const arc = (r, a, b, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(0, 0, r, (a - 90) * deg, (b - 90) * deg); g.stroke(); }, num = (a, b, s) => Array.from({ length: Math.round((b - a) / s) + 1 }, (_, i) => String(a + i * s));
  const cell = (i, f) => { g.save(); g.beginPath(); g.rect((i % 4) * C, (i >> 2) * C, C, C); g.clip(); g.translate((i % 4 + .5) * C, ((i >> 2) + .5) * C); g.fillStyle = '#0b0b0b'; g.fillRect(-128, -128, 256, 256); f(); g.restore(); };
  cell(0, () => { scale(20, 340, 7, 5, num(0, 70, 10).map((v) => v * 10 || '0'), 19); arc(114, 200, 340, 5, '#a8231a'); text('km/h', 0, 36, 17); hand(20); });
  cell(1, () => { scale(-60, 60, 6, 1, [], 1); g.fillStyle = W; g.fillRect(-46, 52, 92, 20); g.fillStyle = '#0b0b0b'; g.beginPath(); g.arc(0, 62, 9, 0, 7); g.fill(); hand(0, 78, 12); text('L', -72, -30, 22); text('R', 72, -30, 22); });
  cell(2, () => { scale(0, 360, 10, 5, num(0, 9, 1), 28); text('m x 100', 0, 34, 14); hand(48, 56, 13); hand(166, 92, 8); });
  cell(3, () => { scale(-150, 150, 10, 2, ['10', '8', '6', '4', '2', '0', '2', '4', '6', '8', '10'], 17); text('m/s', 0, 34, 16); hand(0, 86, 8); });
  cell(4, () => { scale(0, 270, 6, 5, num(0, 6, 1), 24); hand(0); });
  cell(5, () => { scale(-140, 140, 7, 5, ['.6', '.8', '1.0', '1.2', '1.4', '1.6', '1.8', '2.0'], 18); arc(114, 20, 60, 5, '#2f8a3f'); text('ata', 0, 36, 17); hand(-84); });
  cell(6, () => { scale(-150, 150, 8, 4, num(0, 32, 4), 19); arc(114, 45, 112, 5, '#2f8a3f'); arc(114, 131, 150, 5, '#a8231a'); text('U/min', 0, 34, 15); text('x 100', 0, 52, 13); hand(-150, 88, 8); });
  cell(7, () => { scale(-130, 130, 6, 2, num(0, 120, 20), 18); text('°C Öl', 0, 36, 17); arc(114, 20, 86, 5, '#2f8a3f'); hand(-60); });
  cell(8, () => { scale(-120, 120, 5, 2, num(0, 10, 2), 24); text('kg/cm²', 0, 40, 16); hand(-120); });
  cell(9, () => { scale(-110, 110, 4, 2, ['0', '1/4', '1/2', '3/4', '1/1'], 21); text('LITER', 0, 40, 18); hand(62, 82, 8); });
  cell(10, () => { scale(0, 360, 12, 5, ['12', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11'], 25); hand(305, 54, 11); hand(60, 86, 7); });
  cell(11, () => { for (let i = 0; i < 36; i++) { const a = i * 10 * deg; g.strokeStyle = W; g.lineWidth = i % 3 ? 2.5 : 5; g.beginPath(); g.moveTo(108 * Math.sin(a), -108 * Math.cos(a)); g.lineTo((i % 3 ? 98 : 90) * Math.sin(a), -(i % 3 ? 98 : 90) * Math.cos(a)); g.stroke(); if (i % 3 === 0) text(['N', '3', '6', 'E', '12', '15', 'S', '21', '24', 'W', '30', '33'][i / 3], 72 * Math.sin(a), -72 * Math.cos(a), 25); } hand(212, 60, 10); });
  cell(12, () => { scale(-100, 100, 4, 2, ['0', '10', '20', '30', '45'], 21); text('KLAPPEN', 0, 42, 16); hand(-100); });
  cell(13, () => { scale(-60, 60, 3, 5, ['0', '10', '20', '30'], 22); text('VOLT', 0, 44, 18); hand(36); });
  cell(14, () => { g.fillStyle = '#1d5a2c'; for (const x of [-46, 46]) { g.beginPath(); g.arc(x, -14, 26, 0, 7); g.fill(); } text('FAHRWERK', 0, 46, 19); });
  cell(15, () => { scale(-120, 120, 4, 2, ['0', '50', '100', '150', '200'], 20); text('BREMSE', 0, 42, 16); hand(40); });
  ['KM/H', 'LAGE', 'HÖHE', 'WENDEZEIGER', 'VARIO', 'LADEDRUCK', 'DREHZAHL', 'ÖLTEMP.', 'ÖLDRUCK', 'KRAFTSTOFF', 'UHR', 'KOMPASS', 'KLAPPEN', 'VOLT', 'FAHRWERK', 'BREMSE'].forEach((s, i) => { g.fillStyle = '#17191a'; g.fillRect((i % 4) * C, N + (i >> 2) * 64, C, 64); text(s, (i % 4 + .5) * C, N + (i >> 2) * 64 + 34, 38); });
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const pitchOf = ({ ground: { nose: a, main: b } }) => Math.atan2(b[0] - a[0], b[1] - a[1]), parked = (e) => { const p = pitchOf(e), b = e.ground.main; return -((b[0] - e.cg[1]) * Math.cos(p) - (b[1] - e.cg[2]) * Math.sin(p)); };
const swap = (m, ...q) => { for (const [a, b] of q) { if (!m.fragmentShader.includes(a)) console.warn('p2.js: shader text not found:', a); m.fragmentShader = m.fragmentShader.replace(a, b); } return m; };

export async function load({ renderer, uniforms, variant = VARIANTS[0], seed }) {
  if (!LIVERIES[variant]) variant = VARIANTS[0]; const tex = {}, skin = async (v) => (tex[v] ??= await loadTexture(url(`livery_${LIVERIES[v]}.webp`)));
  const [gltf, col, det] = await Promise.all([loadGLBZ(url('p2.glbz')), skin(variant), loadTexture(url('detail.webp'), { srgb: false, rg: true })]);
  const M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}; group.name = 'p2'; group.add(root); const dt_ = dials();
  // hand-beaten bare sheet: stronger waves than on painted skins, and shallow pillows between the frames of the fuselage (0.18 m apart)
  const paint = swap(M.paint(col, det), ['n = normalize(n + 0.0085 * far * vec3(w1 + 0.5 * w2, w3, w2 + w3));', /* glsl */`
  float body = step(vUv.y, 0.3215), pil = body * sin(6.2832 * (vUv.x * 8.5333 + 0.4517) / 0.18), w4 = nse(mu * vec2(1.4, 1.7) + 57.0) - 0.5, bare = smoothstep(0.35, 0.9, flake);
  n = normalize(n + far * (0.010 + 0.016 * bare) * vec3(w1 + 0.5 * w2, w3 + 0.7 * w4, w2 + w3 + 0.8 * w4) + vec3(0.0, 0.0, 0.016 * pil * bare * far));
  // every sheet lies a little differently, so the mirror image jumps at the joints (stations and longerons in metres, as in p2_livery.py)
  float zz = vUv.x * 8.5333 + 0.4517, tt = fract(vUv.y * 6.2061), sheet = step(2.18, zz) + step(3.53, zz) + step(4.43, zz) + step(5.30, zz) + step(6.72, zz) + step(7.47, zz) + 7.0 * (step(0.44, tt) + step(0.80, tt)) + 40.0 * step(0.1611, vUv.y);
  vec3 tilt = fract(sin(vec3(sheet + 1.0, sheet + 2.3, sheet + 3.7) * 12.9898) * 43758.5453) - 0.5; n = normalize(n + body * bare * vec3(0.0, 0.040 * tilt.x, 0.032 * tilt.y));
  rough = mix(rough, 0.135 + 0.05 * (tilt.z + 0.5) * body + 0.45 * dirt + 0.04 * (nse(mu * vec2(9.0, 3.0) + 5.0) - 0.5) + 0.04 * clamp(2.0 * d.g - 1.0, 0.0, 1.0), smoothstep(0.75, 0.9, flake)); alb *= 1.0 + 0.12 * bare - 0.55 * dirt * bare;`],
    ['flake * (1.0 - dirt)', 'flake * (1.0 - dirt * (1.0 - 0.85 * bare))']);
  const face = swap(M.screen(dt_), ['lit(n, V, vec3(0.012), 0.12, 0.0, vC.a, uJetSh * selfSh(n)) + texture2D(uScr, vec2(vUv.x, vUv.y)).rgb * 0.55 * uOn', 'lit(n, V, texture2D(uScr, vUv).rgb * 0.95 + 0.004, 0.10, 0.0, vC.a, uJetSh * selfSh(n))']);
  const mats = { paint, parts: M.parts(), ...M.crew(), glass: M.glass([0.74, 0.79, 0.76, 0.055]), screen: face }, glow = {};
  root.traverse((o) => { if (o.name) N[o.name] = o; });
  root.traverse((o) => {
    if (!o.isMesh) return; const m = o.material.name; o.userData.kind = m;
    if (m === 'glow') { const k = o.parent.name; o.material = glow[k] = M.glow(k === 'navL' ? 0xff2a12 : k === 'navR' ? 0x18ff50 : k === 'beacon' ? 0xff2010 : 0xfff2dd, k === 'beacon' ? 14 : 4); } else o.material = mats[m];
    if (m === 'glass') o.renderOrder = 4; o.frustumCulled = true;
  });
  const R = P2_FLIGHT.prop.diameter / 2, sph = new THREE.Vector3(0, 0, .8), extras = root.userData, lod = new Lod(root), self = new SelfShadow(S, 7.0);
  { const g = extras.ground; if (g.nose[1] > g.main[1]) [g.nose, g.main] = [g.main, g.nose]; }      // front contact first (main wheels), tail wheel second
  // propeller disc
  const dg = new THREE.CircleGeometry(R, 72); { const p = dg.attributes.position, u = dg.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / R / 2 + .5, p.getY(i) / R / 2 + .5); }
  dg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(dg.attributes.position.count * 4).fill(1), 4));
  const dm = swap(M.disc(2, [1.172 / R, .058 / R, 5, .01]), ['R = 1.194', `R = ${R.toFixed(3)}`], ['mix(vec3(0.012, 0.013, 0.015), vec3(0.20), clamp(band, 0.0, 1.0))', 'mix(vec3(0.055, 0.060, 0.064), vec3(0.42, 0.23, 0.01), clamp(band, 0.0, 1.0))']), disc = new THREE.Mesh(dg, dm); disc.position.copy(N.prop.position); disc.renderOrder = 5; root.add(disc); self.skip.add(disc);
  const blades = [N.blade0, N.blade1], slide = Object.fromEntries([...'LR'].map((s) => [s, { p: N['slide' + s].position.clone(), a: new THREE.Vector3(...N['slide' + s].userData.axis) }]));

  /** change the paint; resolves when the texture is there */
  async function setVariant(name) { if (!LIVERIES[name]) name = VARIANTS[0]; api.variant = name; mats.paint.uniforms.uMap.value = await skin(name); }
  const heads = { t: 0, a: 0, b: 0, ta: 0, tb: 0 }, st = { p: 0, r: 0, y: 0, f: 0, np: 0, ang: 0, gear: -1, wow: -1, wheel: 0, t: 0, blur: 0 };
  function gearPose(t) { for (const s of 'LR') { const q = sstep(s === 'L' ? 0 : .10, s === 'L' ? .90 : 1, t); hinge(N['gear' + s], N['gear' + s].userData.up * (1 - q)); } st.gear = t; }
  // the model stands with the springs pressed in; in the air the legs come out 7.5 cm, in the wells they are pulled in again
  function legs(w, t) { for (const s of 'LR') N['slide' + s].position.copy(slide[s].p).addScaledVector(slide[s].a, -N['slide' + s].userData.slide * (1 - w) * sstep(.05, .5, t)); }
  const api = {
    group, flight: P2_FLIGHT, materials: M, nodes: N, extras, variant, lod,
    /** eye of the front pilot (own frame), and height of the origin above the ground when parked on three wheels */
    eye: [0, extras.eyeF[1] + .03, extras.eyeF[2] + .02], wheels: parked(extras), parkedPitch: pitchOf(extras),
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); thr, gearT (1 = down), flaps 0..1; V m/s; wow = weight on wheels 0..1 */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, thr = 0, gearT = 0, flaps = 0, V = 0, camPos = null, wow = 0, rpm = null, lights = true, blur = null, look = 0 } = {}) {
      st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v); e('p', clamp(pitch, -1, 1), .06); e('r', clamp(roll, -1, 1), .06); e('y', clamp(yaw, -1, 1), .07); e('f', clamp(flaps, 0, 1), 1.0);
      const D = P2_FLIGHT.deflection, el = -st.p * (st.p > 0 ? D.elevatorUp : D.elevatorDown) * deg, ail = (v) => -(v > 0 ? D.aileronUp : D.aileronDown) * v * deg; hinge(N.elevatorL, el); hinge(N.elevatorR, el); hinge(N.aileronL, ail(-st.r)); hinge(N.aileronR, ail(st.r)); hinge(N.rudder, st.y * D.rudder * deg); hinge(N.tailLeg, wow > 0 ? st.y * 20 * deg : 0); for (const s of 'LR') hinge(N['flap' + s], st.f * N['flap' + s].userData.max);
      hinge(N.stickF, st.p * .16); hinge(N.stickR, st.p * .16); heads.t -= dt; if (heads.t < 0) { heads.t = 1.5 + 3 * Math.random(); heads.ta = (Math.random() - .5) * .5; heads.tb = (Math.random() - .5) * .6; } heads.a = follow(heads.a, heads.ta, dt, .35); heads.b = follow(heads.b, heads.tb, dt, .45); hinge(N.headF, look + heads.a - st.r * .25); hinge(N.headR, look * .6 + heads.b - st.r * .2);
      if (gearT !== st.gear) gearPose(gearT); legs(clamp(wow, 0, 1), gearT); if (wow > 0 && gearT > .9) { st.wheel -= V * dt; hinge(N.wheelL, st.wheel / .300); hinge(N.wheelR, st.wheel / .300); hinge(N.tailWheel, st.wheel / .136); }
      const want = rpm ?? (thr <= 0 && V < 1 ? P2_FLIGHT.prop.groundIdle : 1350 + 700 * clamp(thr, 0, 1)), rps = e('np', want, 1.0) / 60; st.ang = (st.ang + rps * 2 * Math.PI * dt) % (2 * Math.PI); st.creep = ((st.creep || 0) + dt * 1.1) % (2 * Math.PI); hinge(N.prop, st.ang);
      const b = blur ?? sstep(.25, .9, rps * 2 * Math.PI / 60); st.blur = b; for (const q of blades) q.visible = b < .98; disc.visible = b > .02; dm.uniforms.uBlur.value = b; dm.uniforms.uPhase.value = st.creep;
      if (camPos) lod.update(camPos.distanceTo(_v.copy(group.position)));
      const L = lights ? 1 : 0, on = { navL: L, navR: L, navT: L, beacon: L * ((st.t % 1.4) < .14) }; for (const k in glow) glow[k].uniforms.uOn.value = on[k] ?? 0;
      disc.updateMatrixWorld(); dm.uniforms.uCtr.value.copy(disc.matrixWorld);
    },
    selfShadow(r, camera) { self.render(r, camera, group, sph); },
    setVariant, sound: new InvertedVSound(P2_FLIGHT.sound),
    dispose() { M.dispose(); self.dispose(); for (const t of Object.values(tex)) t.dispose(); det.dispose(); dt_.dispose(); root.traverse((o) => o.geometry?.dispose()); api.sound.stop(); },
  };
  gearPose(0); root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; });
  api.crew = await boardCrew({ root, materials: mats, lod, seed, seats: ['F', 'R'].map((s) => ({ body: 'pilot' + s, head: 'head' + s, gear: 'leather' })) }); root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; }); return api;
}
