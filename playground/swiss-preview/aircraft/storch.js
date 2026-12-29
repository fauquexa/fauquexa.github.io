// Fieseler Fi 156 Storch A-97 of the Swiss Air Force. Geometry and paint: tools/aircraft/storch_air.py, storch.py, storch_livery.py. Interface: see index.js. Sources: storch.md.
import * as THREE from 'three';
import { AcMaterials, SelfShadow, Lod, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './acmat.js?v=c1227h';
import { PistonSound } from './pistonsound.js?v=c1227h';
import { boardCrew } from './crew.js?v=c1227h';
import { STORCH_FLIGHT } from './storch_flight.js?v=c1227h';

const V_ = 'h1', url = (f) => new URL('./storch/' + f + '?v=' + V_, import.meta.url).href, D = Math.PI / 180, _v = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3();
export const LIVERIES = { 'A-97 Swiss Air Force': 'a97' };
export const VARIANTS = Object.keys(LIVERIES);

/** thirteen round instruments of the late 1940s in a 4 x 4 atlas */
function dials() {
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d'), W = '#e6e2cc'; g.fillStyle = '#050505'; g.fillRect(0, 0, 1024, 1024); g.textAlign = 'center'; g.textBaseline = 'middle';
  const text = (s, x, y, f = 18, col = W) => { g.fillStyle = col; g.font = `600 ${f}px Arial`; g.fillText(s, x, y); }, tick = (a, r0, r1, w, col = W) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(r0 * Math.sin(a), -r0 * Math.cos(a)); g.lineTo(r1 * Math.sin(a), -r1 * Math.cos(a)); g.stroke(); };
  const arc = (a, b, col) => { g.strokeStyle = col; g.lineWidth = 7; g.beginPath(); g.arc(0, 0, 111, a * D - Math.PI / 2, b * D - Math.PI / 2); g.stroke(); }, hand = (a, r = 88, w = 8) => { g.save(); g.rotate(a * D); g.fillStyle = W; g.beginPath(); g.moveTo(-w / 2, 20); g.lineTo(-w / 2, -r * .7); g.lineTo(0, -r); g.lineTo(w / 2, -r * .7); g.lineTo(w / 2, 20); g.fill(); g.restore(); g.fillStyle = '#1a1a1a'; g.beginPath(); g.arc(0, 0, 10, 0, 7); g.fill(); };
  const scale = (a0, a1, lab, sub = 4, f = 19) => { const n = (lab.length - 1) * sub; for (let i = 0; i <= n; i++) { const a = (a0 + (a1 - a0) * i / n) * D; tick(a, i % sub ? 95 : 87, 106, i % sub ? 2 : 4); if (i % sub === 0) text(lab[i / sub], 68 * Math.sin(a), -68 * Math.cos(a), f); } };
  const cell = (i, f) => { g.save(); g.beginPath(); g.rect((i % 4) * 256, (i >> 2) * 256, 256, 256); g.clip(); g.translate((i % 4) * 256 + 128, (i >> 2) * 256 + 128); f(); g.restore(); };
  cell(0, () => { scale(-150, 150, ['0', '40', '80', '120', '160', '200', '240'], 4); arc(-88, 6, '#d8d6cc'); arc(-68, 69, '#2f9a46'); arc(69, 138, '#d9b32a'); text('km/h', 0, 42); hand(-150); });
  cell(1, () => { g.fillStyle = '#466f80'; g.beginPath(); g.arc(0, 0, 92, Math.PI, 0); g.fill(); g.fillStyle = '#33281f'; g.beginPath(); g.arc(0, 0, 92, 0, Math.PI); g.fill(); g.fillStyle = W; g.fillRect(-92, -2, 184, 4); for (const a of [-60, -30, 0, 30, 60]) tick(a * D, 95, 110, 4); g.strokeStyle = W; g.lineWidth = 6; g.beginPath(); g.moveTo(-60, 6); g.lineTo(-18, 6); g.lineTo(0, 18); g.lineTo(18, 6); g.lineTo(60, 6); g.stroke(); });
  cell(2, () => { scale(0, 360, ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', ''], 5, 24); text('m', 0, 40); hand(16, 56, 13); hand(162); });
  cell(3, () => { for (const a of [-26, 0, 26]) tick(a * D, 82, 106, 11); g.fillStyle = W; g.beginPath(); g.moveTo(-6, 6); g.lineTo(0, -76); g.lineTo(6, 6); g.fill(); g.fillStyle = '#bfc9a6'; g.beginPath(); g.ellipse(0, 58, 76, 17, 0, 0, 7); g.fill(); g.fillStyle = '#0a0a0a'; g.beginPath(); g.arc(2, 60, 13, 0, 7); g.fill(); });
  cell(4, () => { g.fillStyle = '#0c0c0c'; g.fillRect(-100, -34, 200, 68); for (let i = -8; i <= 8; i++) { g.fillStyle = W; g.fillRect(i * 12 - 1, 6, 2, i % 3 ? 14 : 24); } text('21', -66, -12, 25); text('24', 0, -12, 25); text('W', 66, -12, 25); g.fillStyle = W; g.fillRect(-2, -34, 4, 68); });
  cell(5, () => { scale(-250, 70, ['-8', '-6', '-4', '-2', '0', '2', '4', '6', '8'], 2); text('m/s', 34, 22); hand(-90); });
  cell(6, () => { scale(-150, 150, ['10', '15', '20', '25', '30', '35', '40'], 5); arc(-20, 50, '#2f9a46'); tick(92 * D, 84, 116, 6, '#c02a20'); text('LADEDRUCK', 0, 44, 13); hand(95); });
  cell(7, () => { scale(-150, 150, ['0', '4', '8', '12', '16', '20', '24'], 4); arc(25, 88, '#2f9a46'); tick(100 * D, 84, 116, 6, '#c02a20'); text('U/min x100', 0, 44, 14); hand(-86); });
  cell(8, () => { scale(-130, 130, ['0', '2', '4', '6', '8'], 4, 23); arc(0, 60, '#2f9a46'); text('ÖLDRUCK', 0, 46, 17); hand(28); });
  cell(9, () => { scale(0, 360, ['12', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', ''], 5, 21); hand(-48, 54, 10); hand(54, 86, 6); });
  cell(10, () => { scale(-110, 110, ['0', '60', '115', '170', '230'], 2, 22); text('BENZIN l', 0, 46, 17); hand(52); });
  cell(11, () => { scale(-130, 130, ['0', '30', '60', '90', '120'], 3, 22); arc(0, 80, '#2f9a46'); text('ÖL °C', 0, 46, 18); hand(6); });
  cell(12, () => { scale(-130, 130, ['0', '100', '200', '300'], 4, 22); arc(0, 78, '#2f9a46'); text('ZYL °C', 0, 46, 18); hand(22); });
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export async function load({ renderer, uniforms, variant = VARIANTS[0], seed }) {
  if (!LIVERIES[variant]) variant = VARIANTS[0]; const tex = {}, skin = async (v) => (tex[v] ??= await loadTexture(url(`livery_${LIVERIES[v]}.webp`)));
  const [gltf, col, det] = await Promise.all([loadGLBZ(url('storch.glbz')), skin(variant), loadTexture(url('detail.webp'), { srgb: false, rg: true })]);
  const M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}, glow = {}; group.name = 'storch'; group.add(root);
  const mats = { paint: M.paint(col, det), parts: M.parts(), ...M.crew(), glass: M.glass([.74, .80, .78, .05]), screen: M.screen(dials()) }; mats.screen.uniforms.uOn.value = .8;   // dials are lit by daylight, they do not shine
  // aluminium dope on cloth and plywood, not car lacquer: a dull, blurred coat
  mats.paint.fragmentShader = mats.paint.fragmentShader.replace('ac = 0.0036, Fc = 0.045 + 0.955 *', 'ac = 0.045, Fc = 0.030 + 0.50 *').replace('envRefl(reflect(-V, n), 0.015)', 'envRefl(reflect(-V, n), 0.20)').replace('mix(0.42, 0.55, black)', 'mix(0.56, 0.50, black)');
  root.traverse((o) => { if (o.name) N[o.name] = o; });
  root.traverse((o) => {
    if (!o.isMesh) return; const m = o.material.name; o.userData.kind = m;
    if (m === 'glow') { const k = o.parent.name; o.material = glow[k] = M.glow(k === 'navL' ? 0xff2a12 : k === 'navR' ? 0x18ff50 : 0xfff2dd, k.startsWith('nav') ? 4 : 9); } else o.material = mats[m];
    if (m === 'glass') o.renderOrder = 4;
  });
  const sph = new THREE.Vector3(0, 0, 1.4), extras = root.userData, lod = new Lod(root), R = STORCH_FLIGHT.prop.diameter / 2;
  const ax = new THREE.Vector3(...N.prop.userData.axis), dg = new THREE.CircleGeometry(R, 72); { const p = dg.attributes.position, u = dg.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / R / 2 + .5, p.getY(i) / R / 2 + .5); }
  dg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(dg.attributes.position.count * 4).fill(1), 4));
  const dm = M.disc(2, [2, 0, 2, 0]), disc = new THREE.Mesh(dg, dm); disc.position.copy(N.prop.position); disc.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), ax); disc.renderOrder = 5; root.add(disc);
  const blades = [N.blade0, N.blade1], self = new SelfShadow(S, 7); self.skip.add(disc);
  async function setVariant(name) { if (!LIVERIES[name]) name = VARIANTS[0]; api.variant = name; mats.paint.uniforms.uMap.value = await skin(name); }

  const st = { p: 0, r: 0, y: 0, f: 0, np: 0, ang: 0, wheel: 0, t: 0, creep: 0, w: 0 }, look = { t: 0, F: [0, 0], R: [0, 0] }, g0 = {}; for (const k of ['gearL', 'gearR']) g0[k] = N[k].position.clone();
  const api = {
    group, flight: STORCH_FLIGHT, materials: M, nodes: N, extras, variant, lod,
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); thr, flaps 0..1; V m/s; wow = weight on wheels 0..1; the gear is fixed (gearT is ignored) */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, thr = 0, flaps = 0, V = 0, camPos = null, wow = 0, rpm = null, lights = true, blur = null } = {}) {
      st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v), F = STORCH_FLIGHT.deflection;
      e('p', clamp(pitch, -1, 1), .06); e('r', clamp(roll, -1, 1), .06); e('y', clamp(yaw, -1, 1), .07); e('f', clamp(flaps, 0, 1), .9); e('w', wow, .10);
      const el = -st.p * (st.p > 0 ? F.elevatorUp : F.elevatorDown) * D, ail = (v) => -v * (v > 0 ? F.aileronUp : F.aileronDown) * D; hinge(N.elevatorL, el); hinge(N.elevatorR, el); const dr = st.f * F.aileronDroop * D; hinge(N.aileronL, ail(-st.r) + dr); hinge(N.aileronR, ail(st.r) + dr); hinge(N.rudder, st.y * F.rudder * D);
      for (const s of 'LR') {
        hinge(N['flap' + s], st.f * F.flaps[1] * D); const n = N['gear' + s], sl = _v.fromArray(n.userData.slide).multiplyScalar(.10 + .50 * st.w); n.position.copy(g0['gear' + s]).add(sl);   // the long oil legs hang out in flight
        for (const i of [0, 1]) { const v = N['vee' + i + s]; _a.fromArray(v.userData.aim); _b.copy(_a).add(sl); v.scale.setScalar(_b.length() / _a.length()); v.quaternion.setFromUnitVectors(_a.normalize(), _b.normalize()); }   // V struts follow the axle
      }
      N.stick.rotation.set(st.p * .22, 0, -st.r * .22);
      if (wow > 0) { st.wheel -= V * dt; hinge(N.wheelL, st.wheel / .277); hinge(N.wheelR, st.wheel / .277); hinge(N.tailWheel, st.wheel / .125); } hinge(N.tailGear, wow > 0 ? st.y * N.tailGear.userData.steer : 0);
      look.t -= dt; if (look.t < 0) { look.t = 1.5 + 3 * Math.random(); look.F[1] = (Math.random() - .5) * .6; look.R[1] = .25 + (Math.random() - .5) * .9; } for (const k of 'FR') { look[k][0] = follow(look[k][0], look[k][1], dt, .4); hinge(N['head' + k], look[k][0] - st.r * .2); }
      // fixed wooden propeller, straight on the crankshaft
      const want = rpm ?? (thr <= 0 && V < 1 ? STORCH_FLIGHT.prop.groundIdle : thr <= 0 ? Math.min(1900, 550 + 22 * V) : 1150 + 850 * thr), w = e('np', want, .9) / 60 * 2 * Math.PI; st.ang = (st.ang + w * dt) % (2 * Math.PI); st.creep = (st.creep + dt * .9) % (2 * Math.PI); hinge(N.prop, st.ang);
      const b = blur ?? sstep(.25, .9, w / 60); for (const q of blades) q.visible = b < .98; disc.visible = b > .02; dm.uniforms.uBlur.value = b; dm.uniforms.uPhase.value = st.creep;
      if (camPos) lod.update(camPos.distanceTo(_v.copy(group.position))); for (const k in glow) glow[k].uniforms.uOn.value = lights && (k !== 'landLight' || st.f > .3) ? 1 : 0;
      disc.updateMatrixWorld(); dm.uniforms.uCtr.value.copy(disc.matrixWorld);
    },
    selfShadow(r, camera) { self.render(r, camera, group, sph); },
    setVariant, sound: new PistonSound(STORCH_FLIGHT.sound),
    dispose() { M.dispose(); self.dispose(); for (const t of Object.values(tex)) t.dispose(); det.dispose(); mats.screen.uniforms.uScr.value.dispose(); root.traverse((o) => o.geometry?.dispose()); api.sound.stop(); },
  };
  root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; });
  api.crew = await boardCrew({ root, materials: mats, lod, seed, seats: [{ body: 'pilotF', head: 'headF', gear: ['cap', 'headset'], sex: 'm' }, { body: 'pilotR', head: 'headR', gear: ['', 'cap'] }] });
  return api;
}
