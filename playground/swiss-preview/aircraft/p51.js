// North American P-51D Mustang of the Swiss Air Force (1948 to 1958), J-2113 in the Flieger Flab Museum. Geometry + paint: tools/aircraft/p51.py,
// p51_air.py, p51_livery.py; sources: p51.md. Interface: see index.js.
import * as THREE from 'three';
import { boardCrew } from './crew.js?v=c1227h';
import { AcMaterials, SelfShadow, Lod, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './acmat.js?v=c1227h';
import { V12Sound } from './p51_sound.js?v=c1227h';
import { P51_FLIGHT } from './p51_flight.js?v=c1227h';
const V_ = 'h1', url = (f) => new URL('./p51/' + f + '?v=' + V_, import.meta.url).href, deg = Math.PI / 180, _v = new THREE.Vector3();
/** paint schemes: one colour texture each (tools/aircraft/p51_livery.py) */
export const LIVERIES = { 'J-2113 as preserved, blue nose panel': 'museum', 'J-2113 in service, olive nose panel': 'service' };
export const VARIANTS = Object.keys(LIVERIES);

/** round instruments of the 1940s on one 4 x 4 sheet, drawn by code: airspeed, turn, altimeter, climb, turn/slip, boost, rpm, oil ... */
function dials() {
  const N = 1024, C = 256, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'); g.fillStyle = '#070707'; g.fillRect(0, 0, N, N); g.textAlign = 'center'; g.textBaseline = 'middle';
  const W = '#d9dcc0', text = (s, x, y, f = 20, col = W) => { g.fillStyle = col; g.font = `600 ${f}px "DIN Alternate", "Arial Narrow", Arial`; g.fillText(s, x, y); };
  const scale = (a0, a1, n, sub, lab, f = 20, r = 108) => { for (let i = 0; i <= n * sub; i++) { const a = (a0 + (a1 - a0) * i / (n * sub)) * deg, m = i % sub === 0, k = r - (m ? 20 : 11); g.strokeStyle = W; g.lineWidth = m ? 5 : 2.5; g.beginPath(); g.moveTo(r * Math.sin(a), -r * Math.cos(a)); g.lineTo(k * Math.sin(a), -k * Math.cos(a)); g.stroke(); if (m && lab[i / sub] !== undefined) text(lab[i / sub], (r - 38) * Math.sin(a), -(r - 38) * Math.cos(a), f); } };
  const hand = (a, r = 84, w = 9) => { g.save(); g.rotate(a * deg); g.fillStyle = '#e6e8c8'; g.beginPath(); g.moveTo(-w / 2, 22); g.lineTo(-w / 2, -r * .75); g.lineTo(0, -r); g.lineTo(w / 2, -r * .75); g.lineTo(w / 2, 22); g.fill(); g.restore(); g.fillStyle = '#1b1b1b'; g.beginPath(); g.arc(0, 0, 11, 0, 7); g.fill(); };
  const arc = (r, a, b, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(0, 0, r, (a - 90) * deg, (b - 90) * deg); g.stroke(); }, num = (a, b, s) => Array.from({ length: Math.round((b - a) / s) + 1 }, (_, i) => String(a + i * s));
  const cell = (i, f) => { g.save(); g.beginPath(); g.rect((i % 4) * C, (i >> 2) * C, C, C); g.clip(); g.translate((i % 4 + .5) * C, ((i >> 2) + .5) * C); g.fillStyle = '#0b0b0b'; g.fillRect(-128, -128, 256, 256); f(); g.restore(); };
  cell(0, () => { scale(20, 340, 7, 5, num(0, 7, 1).map((v) => v * 100 || '0'), 18); arc(114, 280, 340, 5, '#a8231a'); text('MPH', 0, 36, 17); hand(20); });
  cell(1, () => { scale(-60, 60, 6, 1, [], 1); g.fillStyle = W; g.fillRect(-46, 52, 92, 20); g.fillStyle = '#0b0b0b'; g.beginPath(); g.arc(0, 62, 9, 0, 7); g.fill(); hand(0, 78, 12); text('L', -72, -30, 22); text('R', 72, -30, 22); });
  cell(2, () => { scale(0, 360, 10, 5, num(0, 9, 1), 28); text('FEET x 1000', 0, 34, 14); hand(48, 56, 13); hand(166, 92, 8); });
  cell(3, () => { scale(-150, 150, 10, 2, ['10', '8', '6', '4', '2', '0', '2', '4', '6', '8', '10'], 17); text('1000 FT/MIN', 0, 34, 16); hand(0, 86, 8); });
  // cell 4: sixteen engraved labels, cell 5: placard (upper half)
  cell(4, () => { ['AIRSPEED', 'TURN', 'ALTITUDE', 'TACH', 'CLIMB', 'COMPASS', 'OIL TEMP', 'OIL PRESS', 'IGNITION', 'STARTER', 'PRIMER', 'BATTERY', 'LIGHTS', 'RADIO', 'PUMP', 'PITOT'].forEach((s, i) => { const x = -128 + (i % 2) * 128, y = -128 + (i >> 1) * 32; g.fillStyle = '#17191a'; g.fillRect(x, y, 128, 32); g.strokeStyle = '#8b8f86'; g.lineWidth = 2; g.strokeRect(x + 2, y + 2, 124, 28); text(s, x + 64, y + 17, s.length > 9 ? 17 : 21); }); });
  cell(5, () => { g.fillStyle = '#c9c5b4'; g.fillRect(-128, -128, 256, 128); g.strokeStyle = '#2a2b2a'; g.lineWidth = 3; g.strokeRect(-122, -122, 244, 116); [['MAX DIVING SPEED', 19], ['505 MPH', 27], ['FLAPS 50° BELOW 165', 19], ['GEAR BELOW 170 MPH', 17]].forEach(([s, f], i) => text(s, 0, [-104, -78, -49, -24][i], f, '#1d1e1d'));
    ['HEATER', 'POS.LIGHT', 'WARNING', 'COOLANT'].forEach((s, i) => { const x = (i % 2) * 128 - 128, y = (i >> 1) * 32; g.fillStyle = '#17191a'; g.fillRect(x, y, 128, 32); g.strokeStyle = '#8b8f86'; g.lineWidth = 2; g.strokeRect(x + 2, y + 2, 124, 28); text(s, x + 64, y + 17, 21); }); });
  cell(6, () => { scale(-150, 150, 6, 5, num(0, 30, 5), 21); arc(114, 50, 90, 5, '#2f8a3f'); arc(114, 100, 150, 5, '#a8231a'); text('RPM', 0, 34, 15); text('x 100', 0, 52, 13); hand(-150, 88, 8); });
  cell(7, () => { scale(-130, 130, 6, 2, num(0, 120, 20), 18); text('OIL °C', 0, 36, 17); arc(114, 20, 86, 5, '#2f8a3f'); hand(-60); });
  cell(8, () => { scale(-120, 120, 5, 2, num(0, 10, 2), 24); text('PSI', 0, 40, 16); hand(-120); });
  cell(9, () => { scale(-110, 110, 4, 2, ['0', '1/4', '1/2', '3/4', '1/1'], 21); text('GALLONS', 0, 40, 18); hand(62, 82, 8); });
  cell(10, () => { scale(0, 360, 12, 5, ['12', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11'], 25); hand(305, 54, 11); hand(60, 86, 7); });
  cell(11, () => { for (let i = 0; i < 36; i++) { const a = i * 10 * deg; g.strokeStyle = W; g.lineWidth = i % 3 ? 2.5 : 5; g.beginPath(); g.moveTo(108 * Math.sin(a), -108 * Math.cos(a)); g.lineTo((i % 3 ? 98 : 90) * Math.sin(a), -(i % 3 ? 98 : 90) * Math.cos(a)); g.stroke(); if (i % 3 === 0) text(['N', '3', '6', 'E', '12', '15', 'S', '21', '24', 'W', '30', '33'][i / 3], 72 * Math.sin(a), -72 * Math.cos(a), 25); } hand(212, 60, 10); });
  cell(12, () => { scale(-100, 100, 4, 2, ['0', '10', '20', '30', '45'], 21); text('FLAPS', 0, 42, 16); hand(-100); });
  cell(13, () => { scale(-60, 60, 3, 5, ['0', '10', '20', '30'], 22); text('VOLT', 0, 44, 18); hand(36); });
  cell(14, () => { g.fillStyle = '#1d5a2c'; for (const x of [-46, 46]) { g.beginPath(); g.arc(x, -14, 26, 0, 7); g.fill(); } text('GEAR', 0, 46, 19); });
  cell(15, () => { scale(-120, 120, 4, 2, ['0', '50', '100', '150', '200'], 20); text('BRAKE', 0, 42, 16); hand(40); });
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const pitchOf = ({ ground: { nose: a, main: b } }) => Math.atan2(b[0] - a[0], b[1] - a[1]), parked = (e) => { const p = pitchOf(e), b = e.ground.main; return -((b[0] - e.cg[1]) * Math.cos(p) - (b[1] - e.cg[2]) * Math.sin(p)); };
const swap = (m, ...q) => { for (const [a, b] of q) { if (!m.fragmentShader.includes(a)) console.warn('p51.js: shader text not found:', a); m.fragmentShader = m.fragmentShader.replace(a, b); } return m; };

export async function load({ renderer, uniforms, variant = VARIANTS[0], seed }) {
  if (!LIVERIES[variant]) variant = VARIANTS[0]; const tex = {}, skin = async (v) => (tex[v] ??= await loadTexture(url(`livery_${LIVERIES[v]}.webp`)));
  const [gltf, col, det] = await Promise.all([loadGLBZ(url('p51.glbz')), skin(variant), loadTexture(url('detail.webp'), { srgb: false, rg: true })]);
  const M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}; group.name = 'p51'; group.add(root); const dt_ = dials();
  // bare aluminium sheet: broad faint waves, every panel mirrors a little differently; the glare panel is flat paint
  const paint = swap(M.paint(col, det), ['n = normalize(n + 0.0125 * far * vec3(w1 + 0.5 * w2, w3, w2 + w3));', /* glsl */`
  float w4 = nse(mu * vec2(1.4, 1.7) + 57.0) - 0.5, bare = smoothstep(0.35, 0.7, flake);
  n = normalize(n + far * (0.008 + 0.012 * bare) * vec3(w1 + 0.5 * w2, w3 + 0.7 * w4, w2 + w3 + 0.8 * w4));
  rough = mix(max(rough, 0.42 + 0.30 * dirt), 0.235 + 0.40 * dirt + 0.05 * (nse(mu * vec2(9.0, 3.0) + 5.0) - 0.5) + 0.06 * clamp(2.0 * d.g - 1.0, 0.0, 1.0), bare); alb *= 1.0 + 0.10 * bare - 0.45 * dirt * bare;`],
    ['flake * (1.0 - dirt)', 'flake * (1.0 - dirt * (1.0 - 0.7 * bare))']);
  const face = swap(M.screen(dt_), ['lit(n, V, vec3(0.012), 0.12, 0.0, vC.a, uJetSh * selfSh(n)) + texture2D(uScr, vec2(vUv.x, vUv.y)).rgb * 0.55 * uOn', 'lit(n, V, texture2D(uScr, vUv).rgb * 0.8, 0.10, 0.0, vC.a, uJetSh * selfSh(n))']);
  const mats = { paint, parts: M.parts(), ...M.crew(), glass: M.glass([0.74, 0.79, 0.76, 0.055]), screen: face }, glow = {};
  root.traverse((o) => { if (o.name) N[o.name] = o; });
  root.traverse((o) => {
    if (!o.isMesh) return; const m = o.material.name; o.userData.kind = m;
    if (m === 'glow') { const k = o.parent.name; o.material = glow[k] = M.glow(k === 'navL' ? 0xff2a12 : k === 'navR' ? 0x18ff50 : 0xfff2dd, 4); } else o.material = mats[m];
    if (m === 'glass') o.renderOrder = 4; o.frustumCulled = true;
  });
  const R = P51_FLIGHT.prop.diameter / 2, sph = new THREE.Vector3(0, 0, 1.3), extras = root.userData, lod = new Lod(root), self = new SelfShadow(S, 8.2);
  { const g = extras.ground; if (g.nose[1] > g.main[1]) [g.nose, g.main] = [g.main, g.nose]; }      // front contact first (main wheels), tail wheel second
  // propeller disc
  const dg = new THREE.CircleGeometry(R, 72); { const p = dg.attributes.position, u = dg.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / R / 2 + .5, p.getY(i) / R / 2 + .5); }
  dg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(dg.attributes.position.count * 4).fill(1), 4));
  const dm = swap(M.disc(4, [1.65 / R, .05 / R, 5, .01]), ['R = 1.194', `R = ${R.toFixed(3)}`], ['mix(vec3(0.012, 0.013, 0.015), vec3(0.20), clamp(band, 0.0, 1.0))', 'mix(vec3(0.014, 0.015, 0.017), vec3(0.62, 0.42, 0.05), clamp(band, 0.0, 1.0))']), disc = new THREE.Mesh(dg, dm); disc.position.copy(N.prop.position); disc.renderOrder = 5; root.add(disc); self.skip.add(disc);
  const blades = [N.blade0, N.blade1, N.blade2, N.blade3], slide = Object.fromEntries([...'LR'].map((s) => [s, { p: N['slide' + s].position.clone(), a: new THREE.Vector3(...N['slide' + s].userData.axis) }]));

  /** change the paint; resolves when the texture is there */
  async function setVariant(name) { if (!LIVERIES[name]) name = VARIANTS[0]; api.variant = name; mats.paint.uniforms.uMap.value = await skin(name); }
  // side brace: hangs between a fixed point of the wing and the leg, and slides together as the leg folds
  const brace = [...'LR'].map((s) => { const b = N['brace' + s], u = b.userData; return { b, g: N['gear' + s], at: new THREE.Vector3(...u.at), d0: new THREE.Vector3(...u.axis).normalize(), len: u.len, p: b.position.clone(), q: new THREE.Quaternion() }; }), _d = new THREE.Vector3(), _s = new THREE.Matrix4(), _q = new THREE.Matrix4();
  const heads = { t: 0, a: 0, ta: 0 }, st = { p: 0, r: 0, y: 0, f: 0, np: 0, ang: 0, gear: -1, wow: -1, wheel: 0, t: 0, blur: 0 };
  function gearPose(t) { for (const s of 'LR') { const q = sstep(s === 'L' ? 0 : .10, s === 'L' ? .90 : 1, t); hinge(N['gear' + s], N['gear' + s].userData.up * (1 - q)); } for (const o of brace) { _d.copy(o.at).applyQuaternion(o.g.quaternion).add(o.g.position).sub(o.p); const l = Math.max(_d.length(), .02); o.b.visible = l > .1; o.q.setFromUnitVectors(o.d0, _d.normalize()); o.b.quaternion.copy(o.q); o.b.scale.setScalar(l / o.len); }
    // inner doors stand closed on the ground and in flight and open only while the legs move; tail wheel folds forward behind its two doors
    const open = sstep(0, .12, t) * (1 - sstep(.86, 1, t)); for (const s of 'LR') { hinge(N['door' + s], N['door' + s].userData.up * open); hinge(N['tdoor' + s], N['tdoor' + s].userData.up * sstep(.05, .45, t)); } hinge(N.tailRet, N.tailRet.userData.up * (1 - sstep(.25, .85, t))); st.gear = t; }
  // the model stands with the springs pressed in; in the air the legs come out 9 cm, in the wells they are pulled in again
  function legs(w, t) { for (const s of 'LR') N['slide' + s].position.copy(slide[s].p).addScaledVector(slide[s].a, -N['slide' + s].userData.slide * (1 - w) * sstep(.05, .5, t)); }
  const api = {
    group, flight: P51_FLIGHT, materials: M, nodes: N, extras, variant, lod,
    /** eye of the pilot (own frame), and height of the origin above the ground when parked on three wheels */
    eye: [0, extras.eyeF[1] - .015, extras.eyeF[2] + .02], wheels: parked(extras), parkedPitch: pitchOf(extras),
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); thr, gearT (1 = down), flaps 0..1; V m/s; wow = weight on wheels 0..1 */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, thr = 0, gearT = 0, flaps = 0, V = 0, camPos = null, wow = 0, rpm = null, lights = true, blur = null, look = 0 } = {}) {
      st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v); e('p', clamp(pitch, -1, 1), .06); e('r', clamp(roll, -1, 1), .06); e('y', clamp(yaw, -1, 1), .07); e('f', clamp(flaps, 0, 1), 1.0);
      const D = P51_FLIGHT.deflection, el = -st.p * (st.p > 0 ? D.elevatorUp : D.elevatorDown) * deg, ail = (v) => -(v > 0 ? D.aileronUp : D.aileronDown) * v * deg; hinge(N.elevatorL, el); hinge(N.elevatorR, el); hinge(N.aileronL, ail(-st.r)); hinge(N.aileronR, ail(st.r)); hinge(N.rudder, st.y * D.rudder * deg); hinge(N.tailLeg, wow > 0 ? st.y * 20 * deg : 0); for (const s of 'LR') hinge(N['flap' + s], st.f * N['flap' + s].userData.max);
      hinge(N.stickF, st.p * .16); heads.t -= dt; if (heads.t < 0) { heads.t = 1.5 + 3 * Math.random(); heads.ta = (Math.random() - .5) * .5; } heads.a = follow(heads.a, heads.ta, dt, .35); hinge(N.headF, look + heads.a - st.r * .25);
      if (gearT !== st.gear) gearPose(gearT); legs(clamp(wow, 0, 1), gearT); if (wow > 0 && gearT > .9) { st.wheel -= V * dt; hinge(N.wheelL, st.wheel / .343); hinge(N.wheelR, st.wheel / .343); hinge(N.tailWheel, st.wheel / .160); }
      const want = rpm ?? (thr <= 0 && V < 1 ? P51_FLIGHT.prop.groundIdle : 950 + 488 * clamp(thr, 0, 1)), rps = e('np', want, 1.0) / 60; st.ang = (st.ang - rps * 2 * Math.PI * dt) % (2 * Math.PI) /* clockwise for the pilot */; st.creep = ((st.creep || 0) - dt * 1.1) % (2 * Math.PI); hinge(N.prop, st.ang);
      const b = blur ?? sstep(.25, .9, rps * 4 * Math.PI / 60); st.blur = b; for (const q of blades) q.visible = b < .98; disc.visible = b > .02; dm.uniforms.uBlur.value = b; dm.uniforms.uPhase.value = st.creep;
      if (camPos) lod.update(camPos.distanceTo(_v.copy(group.position)));
      const L = lights ? 1 : 0, on = { navL: L, navR: L, navT: L }; for (const k in glow) glow[k].uniforms.uOn.value = on[k] ?? 0;
      disc.updateMatrixWorld(); dm.uniforms.uCtr.value.copy(disc.matrixWorld);
    },
    selfShadow(r, camera) { self.render(r, camera, group, sph); },
    setVariant, sound: new V12Sound(P51_FLIGHT.sound),
    dispose() { api.crew?.dispose(); M.dispose(); self.dispose(); for (const t of Object.values(tex)) t.dispose(); det.dispose(); dt_.dispose(); root.traverse((o) => o.geometry?.dispose()); api.sound.stop(); },
  };
  gearPose(0); api.crew = await boardCrew({ root, materials: mats, lod, seed, seats: [{ body: 'pilotF', head: 'headF', gear: 'leather' }] }); root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; }); return api;
}
