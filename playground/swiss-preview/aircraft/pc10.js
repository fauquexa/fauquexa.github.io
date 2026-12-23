// Pilatus PC-10 "Twin Projekt", twin turboprop transport, never built. Geometry + livery: tools/aircraft/pc10.py, pc10_livery.py. What is documented: pc10.md. Interface: index.js.
import * as THREE from 'three';
import { AcMaterials, SelfShadow, Lod, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './pc10/acmat.js?v=c1224d';
import { boardCrew } from './crew.js?v=c1224d';
import { TurbopropSound } from './acsound.js?v=c1224d';
import { PC10_FLIGHT } from './pc10_flight.js?v=c1224d';

const V_ = '3', url = (f) => new URL('./pc10/' + f + '?v=' + V_, import.meta.url).href;
const deg = Math.PI / 180, _v = new THREE.Vector3();
export const LIVERIES = { 'Swiss survey aircraft T-743': 'topo', 'Pilatus demonstrator HB-LPX': 'demo' };
export const VARIANTS = Object.keys(LIVERIES);

/** sixteen round instruments of about 1970, 4 x 4 cells: speed, horizon, altimeter, turn, compass, climb; torque, ITT, Ng, propeller; fuel, oil, volts; clock; ADF, VOR */
function dials() {
  const C = 256, c = document.createElement('canvas'); c.width = 4 * C; c.height = 5 * C; const g = c.getContext('2d'), W = '#ece9da'; g.fillStyle = '#060606'; g.fillRect(0, 0, 4 * C, 5 * C); g.textAlign = 'center'; g.textBaseline = 'middle';
  const text = (s, x, y, f = 20, col = W) => { g.fillStyle = col; g.font = `600 ${f}px Arial`; g.fillText(s, x, y); }, tick = (a, r0, r1, w = 3, col = W) => { a *= deg; g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(r0 * Math.sin(a), -r0 * Math.cos(a)); g.lineTo(r1 * Math.sin(a), -r1 * Math.cos(a)); g.stroke(); };
  const arc = (r, a, b, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(0, 0, r, (a - 90) * deg, (b - 90) * deg); g.stroke(); }, scale = (a0, a1, lab, sub = 5, f = 22, r = 68) => { const n = (lab.length - 1) * sub; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; tick(a, i % sub ? 94 : 86, 106, i % sub ? 2 : 4); if (i % sub === 0) text(lab[i / sub], r * Math.sin(a * deg), -r * Math.cos(a * deg), f); } };
  const hand = (a, r = 90, w = 8, col = W) => { g.save(); g.rotate(a * deg); g.fillStyle = col; g.beginPath(); g.moveTo(-w / 2, 22); g.lineTo(-w / 2, -r * .72); g.lineTo(0, -r); g.lineTo(w / 2, -r * .72); g.lineTo(w / 2, 22); g.fill(); g.restore(); g.fillStyle = '#151515'; g.beginPath(); g.arc(0, 0, 11, 0, 7); g.fill(); };
  const cell = (i, f) => { g.save(); g.translate((i % 4 + .5) * C, ((i >> 2) + .5) * C); g.beginPath(); g.rect(-128, -128, C, C); g.clip(); f(); const s = g.createLinearGradient(-90, -110, 60, 60); s.addColorStop(0, 'rgba(255,255,255,.07)'); s.addColorStop(.5, 'rgba(255,255,255,.015)'); s.addColorStop(.52, 'rgba(255,255,255,0)'); g.fillStyle = s; g.fillRect(-128, -128, C, C); g.restore(); };
  const two = (a, b) => { hand(a, 88, 8); text('L', 0, -34, 0); hand(b, 78, 5, '#d8b23a'); };
  cell(0, () => { scale(30, 330, ['40', '60', '80', '100', '120', '140', '160', '180', '200'], 4, 19); arc(112, 45, 225, 8, '#2f9a46'); arc(100, 32, 120, 6, W); tick(262, 82, 118, 7, '#d02a1c'); text('KNOTS', 0, 40, 15); hand(210); });
  cell(1, () => { g.save(); g.beginPath(); g.arc(0, 0, 100, 0, 7); g.clip(); g.fillStyle = '#3d86b8'; g.fillRect(-110, -110, 220, 114); g.fillStyle = '#4b3220'; g.fillRect(-110, 4, 220, 110); g.fillStyle = W; g.fillRect(-110, 2.5, 220, 3); for (const y of [-44, -22, 26, 48]) g.fillRect(-(Math.abs(y) > 30 ? 30 : 16), y, Math.abs(y) > 30 ? 60 : 32, 2.5); g.restore(); for (const a of [-60, -30, -20, -10, 0, 10, 20, 30, 60]) tick(a, 98, a % 30 ? 108 : 116, 3); g.strokeStyle = '#f0a030'; g.lineWidth = 7; g.beginPath(); g.moveTo(-70, 0); g.lineTo(-26, 0); g.lineTo(-14, 14); g.moveTo(70, 0); g.lineTo(26, 0); g.lineTo(14, 14); g.stroke(); g.fillStyle = '#f0a030'; g.beginPath(); g.arc(0, 0, 5, 0, 7); g.fill(); });
  cell(2, () => { scale(0, 360, ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', ''], 5, 26); g.fillStyle = '#e2dfce'; g.fillRect(40, -13, 42, 26); text('1013', 61, 1, 17, '#111'); hand(118, 58, 13); hand(72, 98, 7); text('ALT', 0, 42, 16); });
  cell(3, () => { for (const a of [-26, 0, 26]) { g.save(); g.rotate(a * deg); g.fillStyle = W; g.fillRect(-6, -106, 12, 24); g.restore(); } g.fillStyle = W; g.beginPath(); g.moveTo(-6, 8); g.lineTo(0, -80); g.lineTo(6, 8); g.fill(); g.fillStyle = '#cdd6b0'; g.beginPath(); g.ellipse(0, 58, 78, 18, 0, 0, 7); g.fill(); g.fillStyle = '#0a0a0a'; g.beginPath(); g.arc(2, 60, 14, 0, 7); g.fill(); g.fillRect(-20, 40, 3, 37); g.fillRect(17, 40, 3, 37); text('2 MIN', 0, 96, 14); });
  const rose = (rot) => { g.save(); g.rotate(rot * deg); for (let i = 0; i < 72; i++) tick(i * 5, i % 2 ? 98 : 90, 108, 2.5); ['N', '3', '6', 'E', '12', '15', 'S', '21', '24', 'W', '30', '33'].forEach((s, i) => { g.save(); g.rotate(i * 30 * deg); text(s, 0, -74, 22); g.restore(); }); g.restore(); };
  cell(4, () => { rose(-118); g.strokeStyle = '#f0a030'; g.lineWidth = 5; g.beginPath(); g.moveTo(0, -52); g.lineTo(0, 50); g.moveTo(-40, 0); g.lineTo(40, 0); g.moveTo(-16, 38); g.lineTo(16, 38); g.stroke(); tick(0, 96, 122, 6, '#f0a030'); });
  cell(5, () => { scale(-90, 80, ['0', '5', '10', '15', '20'], 5, 20); scale(-90, -260, ['', '5', '10', '15', '20'], 5, 20); text('100 FT/MIN', 20, 34, 13); text('UP', -30, -26, 14); text('DN', -30, 26, 14); hand(-90); });
  cell(6, () => { scale(-140, 140, ['0', '10', '20', '30', '40', '50', '60'], 5, 20); arc(112, -80, 80, 8, '#2f9a46'); tick(93, 82, 118, 7, '#d02a1c'); text('TORQUE', 0, 46, 15); text('PSI', 0, 64, 13); hand(38); });
  cell(7, () => { scale(-140, 140, ['0', '2', '4', '6', '7', '8', '9', '10'], 4, 20); arc(112, -20, 62, 8, '#2f9a46'); tick(66, 82, 118, 7, '#d02a1c'); text('ITT', 0, 44, 18); text('°C x 100', 0, 64, 13); hand(28); });
  cell(8, () => { scale(-140, 140, ['0', '20', '40', '60', '80', '100'], 4, 20); arc(112, 0, 144, 8, '#2f9a46'); text('% RPM', 0, 46, 16); text('GAS GEN', 0, 64, 12); hand(121); });
  cell(9, () => { scale(-140, 140, ['0', '5', '10', '15', '20', '25'], 5, 20); arc(112, 70, 106, 8, '#2f9a46'); tick(107, 82, 118, 7, '#d02a1c'); text('PROP', 0, 44, 16); text('RPM x 100', 0, 63, 12); hand(98); });
  cell(10, () => { scale(-110, 110, ['E', '1/4', '1/2', '3/4', 'F'], 2, 26); text('FUEL', 0, 50, 22); hand(46, 88, 12); }); cell(11, () => { scale(-110, 110, ['0', '40', '80', '120'], 2, 26); arc(110, 30, 80, 12, '#2f9a46'); text('OIL', 0, 50, 22); hand(52, 88, 12); }); cell(12, () => { scale(-80, 80, ['20', '24', '28', '32'], 2, 26); text('VOLTS', 0, 46, 20); hand(26, 88, 12); });
  cell(13, () => { scale(0, 360, ['12', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', ''], 5, 22); hand(312, 54, 10); hand(60, 86, 7); });
  cell(14, () => { rose(-118); hand(-38, 92, 12, '#e8c23a'); text('ADF', 0, 40, 15); }); cell(15, () => { rose(-140); g.fillStyle = W; g.fillRect(-10, -50, 4, 100); for (const x of [-44, -30, 30, 44]) { g.beginPath(); g.arc(x, 0, 3.5, 0, 7); g.fill(); } text('VOR', 28, 38, 14); });
  // fifth row: engraved plates, 4 x 8, same order as LAB in pc10.py
  ['MASTER', 'BATTERY', 'GEN 1', 'GEN 2', 'IGNITION', 'START 1', 'START 2', 'INVERTER', 'PUMP 1', 'PUMP 2', 'PITOT', 'WIPER', 'NAV LT', 'BEACON', 'LANDING', 'TAXI', 'CABIN', 'PANEL', 'SPEED', 'ALTITUDE', 'CLIMB', 'TURN', 'HEADING', 'ENGINE 1', 'ENGINE 2', 'COM 1', 'COM 2', 'NAV 1', 'FIRE 1', 'FIRE 2', 'POWER', 'PC-10'].forEach((s, i) => { g.fillStyle = '#0b0b0b'; g.fillRect((i % 4) * C, 4 * C + (i >> 2) * 32, C, 32); text(s, (i % 4 + .5) * C, 4 * C + (i >> 2) * 32 + 17, 27); });
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export async function load({ renderer, uniforms, variant = VARIANTS[0], seed }) {
  if (!LIVERIES[variant]) variant = VARIANTS[0]; const tex = {}, skin = async (v) => (tex[v] ??= await loadTexture(url(`livery_${LIVERIES[v]}.webp`)));
  const [gltf, col, det] = await Promise.all([loadGLBZ(url('pc10.glbz')), skin(variant), loadTexture(url('detail.webp'), { srgb: false, rg: true })]);
  const M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}; group.name = 'pc10'; group.add(root);
  const mats = { paint: M.paint(col, det), parts: M.parts(), ...M.crew(), glass: M.glass(), screen: M.screen(dials()) }, glow = {}; mats.paint.uniforms.uWave.value = 2.1; root.traverse((o) => { if (o.name) N[o.name] = o; });
  root.traverse((o) => {
    if (!o.isMesh) return; const m = o.material.name;
    if (m === 'glow') { const k = o.parent.name; glow[k] ??= M.glow(k === 'navL' ? 0xff2a12 : k === 'navR' ? 0x18ff50 : k === 'beacon' ? 0xff3018 : 0xfff2dd, k.startsWith('nav') ? 5 : k === 'beacon' ? 26 : 11); o.material = glow[k]; } else o.material = mats[m];
    if (m === 'glass') o.renderOrder = 4;
  });
  const sph = new THREE.Vector3(0, .4, 2.0), extras = root.userData, lod = new Lod(root), self = new SelfShadow(S, 11.2), LR = ['L', 'R'];
  // two propellers of the same kind, turning the same way, never quite in step
  const RP = 1.295, props = LR.map((s, i) => {
    const dg = new THREE.CircleGeometry(RP, 72), p = dg.attributes.position, u = dg.attributes.uv; for (let k = 0; k < p.count; k++) u.setXY(k, p.getX(k) / RP / 2 + .5, p.getY(k) / RP / 2 + .5);
    dg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(p.count * 4).fill(1), 4)); const dm = M.disc(3, [1.195 / RP, .04 / RP, 2, .001]), disc = new THREE.Mesh(dg, dm); disc.position.copy(N['prop' + s].position); disc.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...N['prop' + s].userData.axis)); disc.renderOrder = 5; root.add(disc); self.skip.add(disc);
    return { node: N['prop' + s], disc, dm, blades: [0, 1, 2].map((k) => N[`blade${s}${k}`]), rate: i ? 1.004 : 1, ang: i ? .7 : .1, creep: i * 1.3 };
  });
  async function setVariant(name) { if (!LIVERIES[name]) name = VARIANTS[0]; api.variant = name; mats.paint.uniforms.uMap.value = await skin(name); }
  const st = { p: 0, r: 0, y: 0, f: 0, np: 0, wheel: 0, t: 0 }, look = LR.map(() => ({ a: 0, to: 0, t: 1 })), strut0 = N.noseStrut.position.clone(), F = PC10_FLIGHT;
  const api = {
    group, flight: F, materials: M, nodes: N, extras, variant, lod, eye: extras.eye, wheels: extras.cg[1] - extras.ground.main[0],
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); thr, flaps (1 = 40 degrees) 0..1; fixed gear, no airbrake; V m/s; wow = weight on wheels 0..1 */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, thr = 0, flaps = 0, V = 0, camPos = null, wow = 0, rpm = null, blur = null, lights = true, look: lk = 0 } = {}) {
      st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v), D = F.deflection; e('p', clamp(pitch, -1, 1), .08); e('r', clamp(roll, -1, 1), .08); e('y', clamp(yaw, -1, 1), .09); e('f', clamp(flaps, 0, 1), 1.4);
      const el = -st.p * (st.p > 0 ? D.elevatorUp : D.elevatorDown) * deg, ail = (v) => (v > 0 ? -D.aileronUp : -D.aileronDown) * v * deg;
      for (const s of LR) { hinge(N['elevator' + s], s === 'R' ? el : -el); hinge(N['flap' + s], (s === 'R' ? 1 : -1) * st.f * 40 * deg); } hinge(N.aileronR, ail(st.r)); hinge(N.aileronL, -ail(-st.r)); hinge(N.rudder, st.y * D.rudder * deg);
      LR.forEach((s, i) => { hinge(N['yoke' + s], -st.r * 60 * deg); const h = look[i]; h.t -= dt; if (h.t < 0) { h.t = 2 + 4 * Math.random(); h.to = (Math.random() - .5) * .7; } h.a = follow(h.a, h.to, dt, .4); hinge(N['head' + s], (i ? .6 : 1) * lk + h.a - st.r * .15); });
      hinge(N.leverL, .32 - .72 * clamp(thr, 0, 1)); hinge(N.leverR, .30 - .55 * st.f);
      N.noseStrut.position.copy(strut0); N.noseStrut.position.y += .035 * wow - .015; N.noseGear.rotation.y = wow * clamp(-st.y, -1, 1) * .35;
      if (wow > 0) { st.wheel -= V * dt; for (const s of LR) hinge(N['wheel' + s], st.wheel / .345); hinge(N.noseWheel, st.wheel / .345); }
      const want = rpm ?? (thr <= 0 && V < 1 ? F.prop.groundIdle : F.prop.rpm * (.90 + .10 * clamp(thr * 1.4, 0, 1))), rps = e('np', want, 1.2) / 60, b = blur ?? sstep(.35, 1.1, rps * 2 * Math.PI / 60);
      for (const p of props) { p.ang = (p.ang + rps * p.rate * 2 * Math.PI * dt) % (2 * Math.PI); p.creep = (p.creep + dt * (p.rate > 1 ? 1.25 : 1.1)) % (2 * Math.PI); hinge(p.node, p.ang); for (const q of p.blades) q.visible = b < .98; p.disc.visible = b > .02; p.dm.uniforms.uBlur.value = b; p.dm.uniforms.uPhase.value = p.creep; }
      if (camPos) lod.update(camPos.distanceTo(_v.copy(group.position)));
      const L = lights ? 1 : 0, w = .5 + .5 * Math.sin(st.t * 5.4), on = { navL: L, navR: L, navT: L, beacon: L * Math.pow(w, 6), taxiLight: L * (V < 60 && thr > 0 ? 1 : 0), landLightL: L * (V > 20 ? 1 : 0), landLightR: L * (V > 20 ? 1 : 0) }; for (const k in glow) glow[k].uniforms.uOn.value = on[k] ?? 0;
      for (const p of props) { p.disc.updateMatrixWorld(); p.dm.uniforms.uCtr.value.copy(p.disc.matrixWorld); }
    },
    selfShadow(r, camera) { self.render(r, camera, group, sph); }, setVariant, sound: null,
    dispose() { M.dispose(); self.dispose(); for (const t of Object.values(tex)) t.dispose(); det.dispose(); root.traverse((o) => o.geometry?.dispose()); api.sound.stop(); },
  };
  // two engines: two voices a few turns apart, so that the slow beat of a twin is heard
  const v = [new TurbopropSound(F.sound), new TurbopropSound(F.sound)];
  api.sound = { start: (...a) => Promise.all(v.map((q) => q.start(...a))), update: (o = {}) => v.forEach((q, i) => q.update({ ...o, rpm: st.np * props[i].rate })), stop: () => v.forEach((q) => q.stop()) };
  api.crew = await boardCrew({ root, materials: mats, lod, seed, seats: LR.map((s) => ({ body: 'pilot' + s, head: 'head' + s, gear: 'headset', shades: .5 })) });
  root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; }); return api;
}
