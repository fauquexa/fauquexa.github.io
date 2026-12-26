// Pilatus PC-12 NGX, single turboprop. Geometry + livery: tools/aircraft/pc12.py, pc12_livery.py. Interface: see index.js.
import * as THREE from 'three';
import { AcMaterials, SelfShadow, Lod, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './pc12/acmat.js?v=c1227d';
import { boardCrew } from './crew.js?v=c1227d';
import { TurbopropSound } from './acsound.js?v=c1227d';
import { PC12_FLIGHT } from './flightdata.js?v=c1227d';

const V_ = '8', url = (f) => new URL('./pc12/' + f + '?v=' + V_, import.meta.url).href;
const deg = Math.PI / 180, _v = new THREE.Vector3();
export const LIVERIES = { 'PC-12 NGX HB-FXA': 'ngx', 'Silver HB-FRA': 'silver' };
export const VARIANTS = Object.keys(LIVERIES);

/** four displays (2 x 2 on the canvas): PFD, engine and systems page, map, PFD (own drawing in the style of the type) */
function screens() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 768; const g = c.getContext('2d'), T = (s, x, y, col = '#e8f0f4', f = 15) => { g.fillStyle = col; g.font = `600 ${f}px sans-serif`; g.fillText(s, x, y); }, W = 512, H = 384; g.fillStyle = '#020304'; g.fillRect(0, 0, 1024, 768);
  const cell = (i, f) => { g.save(); g.translate((i % 2) * W, Math.floor(i / 2) * H); g.beginPath(); g.rect(4, 4, W - 8, H - 8); g.clip(); f(); g.restore(); };
  const pfd = () => {
    const s = g.createLinearGradient(0, 0, 0, 210); s.addColorStop(0, '#0a4fae'); s.addColorStop(1, '#5ba4e6'); g.fillStyle = s; g.fillRect(0, 0, W, 210); const e = g.createLinearGradient(0, 210, 0, H); e.addColorStop(0, '#8a6a3c'); e.addColorStop(1, '#4a3014'); g.fillStyle = e; g.fillRect(0, 210, W, H);
    g.fillStyle = '#4f6b3a'; g.beginPath(); g.moveTo(0, 214); for (let x = 0; x <= W; x += 16) g.lineTo(x, 206 - 22 * Math.abs(Math.sin(x * .021) * Math.sin(x * .0073 + 1))); g.lineTo(W, 214); g.fill();                    // synthetic terrain
    g.strokeStyle = '#fff'; g.lineWidth = 2; for (let k = -4; k < 5; k++) if (k) { const w = k % 2 ? 18 : 42; g.beginPath(); g.moveTo(256 - w, 190 + k * 24); g.lineTo(256 + w, 190 + k * 24); g.stroke(); if (!(k % 2)) T(String(Math.abs(k) * 5), 256 + w + 6, 195 + k * 24, '#fff', 12); }
    g.beginPath(); g.arc(256, 190, 140, -2.6, -.54); g.stroke(); g.fillStyle = '#ffd400'; g.fillRect(170, 187, 50, 6); g.fillRect(292, 187, 50, 6); g.fillRect(253, 187, 6, 6); g.strokeStyle = '#f3f'; g.lineWidth = 3; g.beginPath(); g.moveTo(206, 214); g.lineTo(256, 196); g.lineTo(306, 214); g.stroke();
    g.fillStyle = 'rgba(8,10,14,.62)'; g.fillRect(24, 48, 70, 250); g.fillRect(400, 48, 88, 250); for (let k = 0; k < 9; k++) { T(String(208 - k * 10), 44, 64 + k * 29, '#dfe8ee', 14); T(String(24400 - k * 100), 410, 64 + k * 29, '#dfe8ee', 14); } g.fillStyle = '#000'; g.fillRect(28, 162, 64, 30); g.fillRect(402, 162, 84, 30); T('168', 38, 185, '#fff', 22); T('24000', 408, 185, '#fff', 21);
    g.fillStyle = 'rgba(5,7,10,.8)'; g.beginPath(); g.arc(256, 372, 96, 0, 7); g.fill(); g.strokeStyle = '#cfe'; g.lineWidth = 1.5; for (let k = 0; k < 72; k++) { const a = k * 5 * deg, r = k % 2 ? 90 : 84; g.beginPath(); g.moveTo(256 + 96 * Math.sin(a), 372 - 96 * Math.cos(a)); g.lineTo(256 + r * Math.sin(a), 372 - r * Math.cos(a)); g.stroke(); } T('118', 240, 304, '#0f6', 16); T('AP  YD', 30, 24, '#0f6'); T('LNAV', 180, 24, '#0f6'); T('VPTH', 280, 24, '#0f6'); T('FL240', 420, 24, '#4df');
  };
  cell(0, pfd); cell(3, pfd);
  cell(1, () => { g.fillStyle = '#05080b'; g.fillRect(0, 0, W, H); for (const [k, n, v] of [[0, 'TRQ PSI', '36.2'], [1, 'ITT', '742'], [2, 'NG', '98.4']]) { const x = 68 + k * 122; g.lineWidth = 7; g.strokeStyle = '#2b3540'; g.beginPath(); g.arc(x, 86, 46, 2.4, 6.9); g.stroke(); g.strokeStyle = '#27e06a'; g.beginPath(); g.arc(x, 86, 46, 2.4, 5.9 + .1 * k); g.stroke(); T(v, x - 20, 92, '#fff', 19); T(n, x - 24, 146, '#9cc', 14); } ['NP    1700 RPM', 'OIL   94 C  112 PSI', 'FF    212 KG/H', 'FUEL  L 402  R 398', 'BATT  28 V  12 A'].forEach((q, i) => T(q, 34, 186 + i * 27, i === 3 ? '#4df' : '#27e06a', 17)); g.strokeStyle = '#46525e'; g.lineWidth = 1; g.strokeRect(384, 20, 112, 320); ['CAB 6800', 'DP 5.5', 'FLAP 0', 'TRIM .8', 'GEAR UP', 'PROP HT', 'DE-ICE'].forEach((q, i) => T(q, 392, 50 + i * 40, i > 4 ? '#889' : '#dfe', 14)); });
  cell(2, () => { g.fillStyle = '#0a1a10'; g.fillRect(0, 0, W, H); for (let i = 0; i < 150; i++) { g.fillStyle = ['#12391d', '#1f5a2c', '#5b5a25', '#6e4a22', '#87633a'][i % 5]; g.beginPath(); g.ellipse((i * 137) % W, (i * 89) % H, 16 + (i * 13) % 40, 9 + (i * 7) % 24, i, 0, 7); g.fill(); } g.fillStyle = '#1c4c86'; for (const [x, y, a, b] of [[120, 250, 60, 11], [330, 120, 48, 14]]) { g.beginPath(); g.ellipse(x, y, a, b, -.4, 0, 7); g.fill(); } g.strokeStyle = '#f3f'; g.lineWidth = 3; g.beginPath(); g.moveTo(90, 380); g.lineTo(240, 230); g.lineTo(290, 110); g.lineTo(430, 20); g.stroke(); g.strokeStyle = '#eee'; g.lineWidth = 1.5; g.beginPath(); g.arc(240, 230, 120, 0, 7); g.stroke(); T('LSMA', 300, 108, '#7ff'); T('LSZC', 252, 222, '#7ff'); T('LSGG', 100, 362, '#7ff'); T('GS 271  TAS 268', 14, 26, '#fff'); });
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export async function load({ renderer, uniforms, variant = VARIANTS[0], seed }) {
  if (!LIVERIES[variant]) variant = VARIANTS[0]; const tex = {}, skin = async (v) => (tex[v] ??= await loadTexture(url(`livery_${LIVERIES[v]}.webp`)));
  const [gltf, col, det] = await Promise.all([loadGLBZ(url('pc12.glbz')), skin(variant), loadTexture(url('detail.webp'), { srgb: false, rg: true })]);
  const M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}; group.name = 'pc12'; S.uBounce.value = 2.4; group.add(root);
  const mats = { paint: M.paint(col, det), parts: M.parts(), inner: M.parts(1.5), ...M.crew(1.4), glass: M.glass(), screen: M.screen(screens()) }, glow = {}; root.traverse((o) => { if (o.name) N[o.name] = o; });
  root.traverse((o) => {
    if (!o.isMesh) return; const m = o.material.name;
    if (m === 'glow') { const k = o.parent.name; glow[k] ??= M.glow(k === 'navL' ? 0xff2a12 : k === 'navR' ? 0x18ff50 : k === 'beacon' ? 0xff3018 : 0xfff2dd, k.startsWith('nav') ? 5 : k.startsWith('strobe') || k === 'beacon' ? 30 : 11); o.material = glow[k]; } else o.material = m === 'parts' && (o.parent.userData.inside || o.userData.inside) ? mats.inner : mats[m];
    if (m === 'glass') o.renderOrder = 4;
  });
  const sph = new THREE.Vector3(0, .35, 1.6), extras = root.userData, lod = new Lod(root); const self = new SelfShadow(S, 9.2), LR = ['L', 'R'];
  // propeller disc
  const RP = 1.334, ax = new THREE.Vector3(...N.prop.userData.axis), dg = new THREE.CircleGeometry(RP, 72); { const p = dg.attributes.position, u = dg.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / RP / 2 + .5, p.getY(i) / RP / 2 + .5); }
  dg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(dg.attributes.position.count * 4).fill(1), 4));
  const dm = M.disc(5, [1.31 / RP, .024 / RP, 2, .001]), disc = new THREE.Mesh(dg, dm); disc.position.copy(N.prop.position); disc.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), ax); disc.renderOrder = 5; root.add(disc); self.skip.add(disc);
  const blades = [0, 1, 2, 3, 4].map((i) => N['blade' + i]);
  async function setVariant(name) { if (!LIVERIES[name]) name = VARIANTS[0]; api.variant = name; mats.paint.uniforms.uMap.value = await skin(name); }
  const st = { p: 0, r: 0, y: 0, f: 0, ab: 0, np: 0, creep: 0, ang: 0, gear: -1, wheel: 0, t: 0 }, look = LR.map(() => ({ a: 0, to: 0, t: 1 })), base = {}; for (const s of LR) base['flap' + s] = N['flap' + s].position.clone(); const strut0 = N.noseStrut.position.clone();
  /** nose doors first (they stay open while the leg is down), then the legs one after the other */
  function gearPose(t) {
    const dr = sstep(0, .25, t); for (const s of LR) hinge(N['noseDoor' + s], -N['noseDoor' + s].userData.open * dr);
    hinge(N.noseGear, N.noseGear.userData.up * (1 - sstep(.18, .92, t))); N.noseGear.visible = t > .001; hinge(N.gearL, N.gearL.userData.up * (1 - sstep(.05, .93, t))); hinge(N.gearR, N.gearR.userData.up * (1 - sstep(.10, 1, t))); for (const s of LR) hinge(N['brace' + s], N['brace' + s].userData.up * (1 - sstep(.35, 1, t))); st.gear = t;
  }
  const api = {
    group, flight: PC12_FLIGHT, eye: extras.eyeL, wheels: 1.70,        // pilot's eye and height of the origin over the ground when parked (m)
    materials: M, nodes: N, extras, variant, lod,
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); thr, gearT (1 = down), flaps (1 = 40 degrees) 0..1; no airbrake; V m/s; wow = weight on wheels 0..1 */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, thr = 0, gearT = 0, flaps = 0, V = 0, camPos = null, brake = 0, wow = 0, rpm = null, blur = null, lights = true, look: lk = 0 } = {}) {
      st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v); e('p', clamp(pitch, -1, 1), .08); e('r', clamp(roll, -1, 1), .08); e('y', clamp(yaw, -1, 1), .09); e('f', clamp(flaps, 0, 1), 1.4);
      const D = PC12_FLIGHT.deflection, el = -st.p * (st.p > 0 ? D.elevatorUp : D.elevatorDown) * deg; hinge(N.elevatorL, el); hinge(N.elevatorR, el); hinge(N.rudder, st.y * D.rudder * deg);
      const ail = (v) => (v > 0 ? -D.aileronUp : -D.aileronDown) * v * deg; hinge(N.aileronR, ail(st.r)); hinge(N.aileronL, ail(-st.r));
      // single-slotted flaps: they run back a little while they turn
      for (const s of LR) { const f = st.f; hinge(N['flap' + s], f * 40 * deg); N['flap' + s].position.copy(base['flap' + s]); N['flap' + s].position.z += .07 * Math.min(f * 2.2, 1); N['flap' + s].position.y -= .010 * f; }
      LR.forEach((s, i) => { hinge(N['yoke' + s], -st.r * 55 * deg);  const h = look[i]; h.t -= dt; if (h.t < 0) { h.t = 2 + 4 * Math.random(); h.to = (Math.random() - .5) * .7; } h.a = follow(h.a, h.to, dt, .4); hinge(N['head' + s], (i ? .6 : 1) * lk + h.a - st.r * .15); });
      hinge(N.leverL, .30 - .80 * clamp(thr, 0, 1)); hinge(N.leverR, -.35 * st.f);
      if (gearT !== st.gear) gearPose(gearT); N.noseStrut.position.copy(strut0); N.noseStrut.position.y += .075 * wow; N.noseStrut.position.z -= .0044 * wow; for (const s of LR) hinge(N['arm' + s], N['arm' + s].userData.comp * wow);
      if (wow > 0 && gearT > .9) { st.wheel -= V * dt; hinge(N.wheelL, st.wheel / .318); hinge(N.wheelR, st.wheel / .318); hinge(N.noseWheel, st.wheel / .219); }
      // constant-speed propeller: 1700 rpm in flight, about 1050 at ground idle (estimated)
      const want = rpm ?? (thr <= 0 && V < 1 ? 1050 : 1700), rps = e('np', want, 1.2) / 60; st.ang = (st.ang + rps * 2 * Math.PI * dt) % (2 * Math.PI); st.creep = (st.creep + dt * 1.1) % (2 * Math.PI); hinge(N.prop, st.ang);
      const b = blur ?? sstep(.35, 1.1, rps * 2 * Math.PI / 60); for (const q of blades) q.visible = b < .98; disc.visible = b > .02; dm.uniforms.uBlur.value = b; dm.uniforms.uPhase.value = st.creep;
      if (camPos) lod.update(camPos.distanceTo(_v.copy(group.position)));
      const L = lights ? 1 : 0, fl = (o) => { const q = (st.t + o) % 1.3; return q < .05 || (q > .12 && q < .17) ? 1 : 0; }, dn = gearT > .98 ? L : 0, on = { navL: L, navR: L, navT: L, strobeL: L * fl(0), strobeR: L * fl(0), beacon: L * fl(.65), taxiLight: dn, gearLightL: dn, gearLightR: dn, landLightL: dn, landLightR: dn }; for (const k in glow) glow[k].uniforms.uOn.value = on[k] ?? 0;
      disc.updateMatrixWorld(); dm.uniforms.uCtr.value.copy(disc.matrixWorld);
    },
    selfShadow(r, camera) { self.render(r, camera, group, sph); }, setVariant, sound: null,
    dispose() { M.dispose(); self.dispose(); for (const t of Object.values(tex)) t.dispose(); det.dispose(); root.traverse((o) => o.geometry?.dispose()); api.sound.stop(); },
  };
  const ts = new TurbopropSound(PC12_FLIGHT.sound), up = ts.update.bind(ts); ts.update = (o = {}) => up({ ...o, rpm: st.np }); api.sound = ts;
  gearPose(0); root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; });
  api.crew = await boardCrew({ root, materials: { ...mats, parts: mats.inner }, lod, seed, seats: LR.map((k) => ({ body: 'pilot' + k, head: 'head' + k, gear: 'headset', shades: .5 })) });      // other people on every flight: api.crew.change()
  return api;
}
