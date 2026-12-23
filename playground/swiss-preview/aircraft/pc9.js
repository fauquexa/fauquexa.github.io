// Pilatus PC-9M. Geometry + livery: tools/aircraft/pc9.py, pc9_livery.py. Interface: see index.js.
import * as THREE from 'three';
import { AcMaterials, SelfShadow, Lod, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './pc9/acmat.js?v=c1224e';
import { TurbopropSound } from './acsound.js?v=c1224e';
import { PC9_FLIGHT } from './pc9_flight.js?v=c1224e';

const V_ = '5', url = (f) => new URL('./pc9/' + f + '?v=' + V_, import.meta.url).href;
const deg = Math.PI / 180, _v = new THREE.Vector3();
/** paint schemes: one colour texture each (tools/aircraft/pc9_livery.py) */
export const LIVERIES = { 'Black and gold HB-HPJ': 'gold', 'Swiss Air Force target tug C-412': 'swiss' };
export const VARIANTS = Object.keys(LIVERIES);

/** displays of the EFIS cockpit in one atlas, drawn by code: attitude / navigation display, engine page, stand-by horizon, radio, stores panel */
function screens() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d'), P = Math.PI; g.fillStyle = '#050607'; g.fillRect(0, 0, 1024, 512);
  const T = (s, x, y, col = '#e8efe8', f = 15, al = 'center') => { g.fillStyle = col; g.textAlign = al; g.font = `600 ${f}px "Segoe UI", Arial, sans-serif`; g.fillText(s, x, y); };
  const arc = (x, y, r, a = 0, b = 2 * P, col = '#e8efe8', w = 1.6) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(x, y, r, a, b); g.stroke(); }, L = (x0, y0, x1, y1, col = '#e8efe8', w = 1.6) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  const horizon = (x, y, r, k = 1) => { g.save(); g.beginPath(); g.arc(x, y, r, 0, 2 * P); g.clip(); g.fillStyle = '#2f86d8'; g.fillRect(x - r, y - r, 2 * r, r); g.fillStyle = '#8a5a2a'; g.fillRect(x - r, y, 2 * r, r); for (let i = -4; i < 5; i++) if (i) L(x - (i % 2 ? .14 : .28) * r, y + i * r * .19, x + (i % 2 ? .14 : .28) * r, y + i * r * .19, '#fff', 1.6 * k); L(x - r, y, x + r, y, '#fff', 2 * k); g.restore(); L(x - r * .55, y, x - r * .2, y, '#ffd400', 4 * k); L(x + r * .55, y, x + r * .2, y, '#ffd400', 4 * k); g.fillStyle = '#ffd400'; g.fillRect(x - 3 * k, y - 3 * k, 6 * k, 6 * k); };
  const dial = (x, y, r, v, n, a) => { arc(x, y, r); for (let i = 0; i < 10; i++) { const q = i * P / 5; L(x + r * Math.sin(q), y - r * Math.cos(q), x + r * .84 * Math.sin(q), y - r * .84 * Math.cos(q)); if (i % 2 === 0) T(String(i), x + r * .68 * Math.sin(q), y - r * .68 * Math.cos(q) + 4, '#cfd8d2', 10); } L(x, y, x + r * .8 * Math.sin(a), y - r * .8 * Math.cos(a), '#fff', 2.6); g.fillStyle = '#000'; g.fillRect(x - 21, y + 6, 42, 16); T(v, x, y + 19, '#fff', 14); T(n, x, y + r + 14, '#9fc4ff', 11); };
  // central display, 512 x 512 squeezed on a tall screen: things are drawn 1.57 times wider than high
  g.save(); g.scale(512 / 326, 1); horizon(163, 108, 74); for (let i = -3; i < 4; i++) { const a = i * P / 9; L(163 + 78 * Math.sin(a), 108 - 78 * Math.cos(a), 163 + 88 * Math.sin(a), 108 - 88 * Math.cos(a), '#fff', 2); }
  dial(44, 112, 38, '212', 'KT', 2.2); dial(282, 112, 38, '64', 'FT x100', 1.2); dial(44, 236, 32, '1.0', 'G', .8); dial(282, 236, 32, '+12', 'VS', 1.9);
  arc(163, 366, 104, 0, 2 * P, '#e8efe8', 2); for (let i = 0; i < 72; i++) { const a = i * 5 * deg, r = i % 2 ? 97 : 91; L(163 + 104 * Math.sin(a), 366 - 104 * Math.cos(a), 163 + r * Math.sin(a), 366 - r * Math.cos(a), '#e8efe8', 1.3); } ['N', '3', '6', 'E', '12', '15', 'S', '21', '24', 'W', '30', '33'].forEach((q, i) => { const a = i * 30 * deg - .6; T(q, 163 + 78 * Math.sin(a), 371 - 78 * Math.cos(a), '#fff', 14); });
  L(163, 300, 163, 432, '#ff4be0', 3); L(152, 312, 163, 298, '#ff4be0', 3); L(174, 312, 163, 298, '#ff4be0', 3); L(148, 368, 178, 368, '#fff', 3); L(163, 354, 163, 386, '#fff', 3); L(156, 384, 170, 384, '#fff', 2); T('034', 163, 252, '#fff', 17); T('ILS 1', 18, 300, '#3df58a', 13, 'left'); T('14.2 NM', 18, 318, '#fff', 13, 'left'); T('GS 208', 308, 300, '#fff', 13, 'right'); T('BRG 041', 308, 318, '#5ad1ff', 13, 'right'); T('ATT', 14, 22, '#3df58a', 12, 'left'); T('HDG', 312, 22, '#3df58a', 12, 'right'); g.restore();
  // engine page (307 x 256)
  g.save(); g.translate(512, 0); [['TRQ', '42', 1.1], ['ITT', '690', .9], ['NG', '96', 1.6]].forEach(([n, v, a], i) => { const y = 46 + i * 80; arc(62, y, 32, 2.4, 6.9, '#46525e', 5); arc(62, y, 32, 2.4, 3.6 + a * 1.4, '#3df58a', 5); T(v, 62, y + 6, '#fff', 19); T(n, 122, y - 12, '#9fc4ff', 14); });
  for (let i = 0; i < 4; i++) { const x = 172 + i * 34; L(x, 24, x, 176, '#cfd8d2', 1.5); for (let k = 0; k < 9; k++) L(x, 24 + k * 19, x + 8, 24 + k * 19, '#cfd8d2', 1.5); g.fillStyle = '#fff'; const y = 70 + (i * 37) % 60; g.beginPath(); g.moveTo(x + 9, y); g.lineTo(x + 20, y - 7); g.lineTo(x + 20, y + 7); g.fill(); T(['OILT', 'OILP', 'FUEL', 'FUEL'][i], x + 6, 196, '#9fc4ff', 10); } T('FF 178  NP 2000', 226, 226, '#3df58a', 17); T('28.1 V   46 A', 226, 246, '#3df58a', 15); g.restore();
  // radio strip, stores / transponder panel, stand-by horizon
  g.fillStyle = '#041a0a'; g.fillRect(512, 256, 307, 72); T('118.375   ACT', 524, 284, '#53ff72', 24, 'left'); T('121.500   STBY', 524, 316, '#53ff72', 24, 'left'); g.fillStyle = '#041208'; g.fillRect(512, 328, 246, 184); ['123.500  115.800', '118.375  110.300', '7000     346', 'TCN 068  031'].forEach((q, i) => T(q, 524, 364 + i * 42, i === 2 ? '#7fe0ff' : '#53ff72', 24, 'left'));
  g.save(); g.translate(819, 0); g.scale(205 / 154, 1); horizon(77, 77, 70); arc(77, 77, 71, 0, 2 * P, '#111', 6); g.restore();
  ['STBY HORIZON', 'ENGINE', 'VHF COM', 'NAV / TCN', 'LANDING GEAR'].forEach((q, i) => { const y = 164 + i * 30.7; g.fillStyle = '#14171a'; g.fillRect(819, y, 205, 30.7); T(q, 921, y + 23, '#d8dbd6', 22); });      // name plates of the panel
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export async function load({ renderer, uniforms, variant = VARIANTS[0] }) {
  if (!LIVERIES[variant]) variant = VARIANTS[0]; const tex = {}, skin = async (v) => (tex[v] ??= await loadTexture(url(`livery_${LIVERIES[v]}.webp`)));
  const [gltf, col, det] = await Promise.all([loadGLBZ(url('pc9.glbz')), skin(variant), loadTexture(url('detail.webp'), { srgb: false, rg: true })]);
  const M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}; group.name = 'pc9'; group.add(root);
  const mats = { paint: M.paint(col, det), parts: M.parts(), ...M.crew(), glass: M.glass(), screen: M.screen(screens()) }, glow = {}; root.traverse((o) => { if (o.name) N[o.name] = o; });
  // paint of this aircraft: black stays neutral under a blue sky; the metallic gold keeps its own colour at low angles from below (photographs f065, f081)
  { const p = mats.paint, a = 'gl_FragColor = vec4(aerial(col'; if (!p.fragmentShader.includes(a)) console.warn('pc9: paint shader has changed'); p.fragmentShader = p.fragmentShader.replace(a, `col = mix(col, vec3(dot(col, vec3(0.3, 0.59, 0.11))) * vec3(1.02, 1.0, 0.97), 0.6 * black);
  { float gz = pow(1.0 - clamp(abs(dot(n, V)), 0.0, 1.0), 2.0) * smoothstep(0.05, -0.35, n.y) * clamp(flake * 2.0, 0.0, 1.0); col = mix(col, dot(col, vec3(0.3, 0.59, 0.11)) * 0.62 * alb / max(dot(alb, vec3(0.3, 0.59, 0.11)), 0.01), gz); }
  ` + a); }
  root.traverse((o) => {
    if (!o.isMesh) return; const m = o.material.name;
    if (m === 'glow') { const k = o.parent.name; glow[k] ??= M.glow(k === 'navL' ? 0xff2a12 : k === 'navR' ? 0x18ff50 : k === 'beacon' ? 0xff3018 : 0xfff2dd, k.startsWith('nav') ? 5 : k.startsWith('strobe') || k === 'beacon' ? 30 : 11); o.material = glow[k]; } else o.material = mats[m];
    if (m === 'glass') o.renderOrder = 4;
  });
  const sph = new THREE.Vector3(0, .15, .9), extras = root.userData, lod = new Lod(root); const self = new SelfShadow(S, 6.2), LR = ['L', 'R'];
  // propeller disc
  const RP = 1.219, ax = new THREE.Vector3(...N.prop.userData.axis), dg = new THREE.CircleGeometry(RP, 72); { const p = dg.attributes.position, u = dg.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / RP / 2 + .5, p.getY(i) / RP / 2 + .5); }
  dg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(dg.attributes.position.count * 4).fill(1), 4));
  const dm = M.disc(4, [1.085 / RP, -.0105, 1.155 / RP, -.0105]), disc = new THREE.Mesh(dg, dm); disc.position.copy(N.prop.position); disc.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), ax); disc.renderOrder = 5; root.add(disc); self.skip.add(disc);
  const blades = [0, 1, 2, 3].map((i) => N['blade' + i]);
  async function setVariant(name) { if (!LIVERIES[name]) name = VARIANTS[0]; api.variant = name; mats.paint.uniforms.uMap.value = await skin(name); dress(name); }
  const st = { p: 0, r: 0, y: 0, f: 0, ab: 0, np: 0, creep: 0, ang: 0, gear: -1, wheel: 0, t: 0 }, look = LR.map(() => ({ a: 0, to: 0, t: 1 })), dirs = {};
  /** doors open first; the inner main doors close again behind the extended legs, the nose doors stay open */
  function gearPose(t) {
    const nd = sstep(0, .25, t), md = sstep(0, .22, t) * (1 - sstep(.80, 1, t)); for (const s of LR) { hinge(N['noseDoor' + s], -N['noseDoor' + s].userData.open[0] * nd); hinge(N['mainDoor' + s], -N['mainDoor' + s].userData.open[0] * md); }
    hinge(N.noseGear, -N.noseGear.userData.up * (1 - sstep(.18, .92, t))); N.noseGear.visible = t > .001; const m = 1 - sstep(.14, .84, t); for (const s of LR) { hinge(N['gear' + s], N['gear' + s].userData.up * m); hinge(N['brace' + s], N['brace' + s].userData.up * m); N['brace' + s].visible = t > .5; } st.gear = t;
  }
  const slide = (o, d) => { const u = o.userData, a = u.axis; o.position.copy(dirs[o.name] ??= o.position.clone()); o.position.x -= a[0] * d; o.position.y -= a[1] * d; o.position.z -= a[2] * d; };   // the modelled legs carry the parked weight; without it they extend along their own axis (pointing down)
  const dress = (v) => { N.tug.visible = LIVERIES[v] === 'swiss'; };                 // wing pylons of the target tug
  const api = {
    group, flight: PC9_FLIGHT, eye: extras.eyeF, wheels: extras.cg[1] - extras.ground.main[0],        // pilot's eye and height of the origin over the ground when parked (m)
    materials: M, nodes: N, extras, variant, lod,
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); thr, gearT (1 = down), flaps (1 = 50 degrees) 0..1; brake 0..1; V m/s; wow = weight on wheels 0..1 */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, thr = 0, gearT = 0, flaps = 0, V = 0, camPos = null, brake = 0, wow = 0, rpm = null, blur = null, lights = true, look: lk = 0 } = {}) {
      st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v); e('p', clamp(pitch, -1, 1), .08); e('r', clamp(roll, -1, 1), .08); e('y', clamp(yaw, -1, 1), .09); e('f', clamp(flaps, 0, 1), 1.4);
      const D = PC9_FLIGHT.deflection, el = -st.p * (st.p > 0 ? D.elevatorUp : D.elevatorDown) * deg; hinge(N.elevatorL, el); hinge(N.elevatorR, el); hinge(N.rudder, st.y * D.rudder * deg);
      const ail = (v) => (v > 0 ? -D.aileronUp : -D.aileronDown) * v * deg; hinge(N.aileronR, ail(st.r)); hinge(N.aileronL, ail(-st.r));
      e('ab', clamp(brake, 0, 1), .3); for (const s of LR) hinge(N['flap' + s], st.f * 50 * deg); hinge(N.airbrake, st.ab * D.airbrake * deg);
      ['F', 'R'].forEach((s, i) => { hinge(N['stick' + s], st.p * .16); const h = look[i]; h.t -= dt; if (h.t < 0) { h.t = 2 + 4 * Math.random(); h.to = (Math.random() - .5) * .7; } h.a = follow(h.a, h.to, dt, .4); hinge(N['head' + s], (i ? .6 : 1) * lk + h.a - st.r * .2); });
      if (gearT !== st.gear) { gearPose(gearT); for (const s of LR) { const o = N['legDoor' + s], k = sstep(.15, .9, gearT); o.userData.x0 ??= o.position.x; o.scale.y = 1 + .27 * k; o.position.x = o.userData.x0 + (s === 'L' ? -.062 : .062) * k; } } const ext = -.075 * (1 - clamp(wow, 0, 1)) * sstep(.85, 1, gearT); slide(N.noseStrut, ext); for (const s of LR) slide(N['arm' + s], ext);
      if (wow > 0 && gearT > .9) { st.wheel -= V * dt; hinge(N.wheelL, st.wheel / .254); hinge(N.wheelR, st.wheel / .254); hinge(N.noseWheel, st.wheel / .203); }
      // constant-speed propeller: 2000 rpm in flight, about 1200 at ground idle (estimated)
      const want = rpm ?? (thr <= 0 && V < 1 ? 1200 : 2000), rps = e('np', want, 1.2) / 60; st.ang = (st.ang + rps * 2 * Math.PI * dt) % (2 * Math.PI); st.creep = (st.creep + dt * 1.1) % (2 * Math.PI); hinge(N.prop, st.ang);
      const b = blur ?? sstep(.35, 1.1, rps * 2 * Math.PI / 60); for (const q of blades) q.visible = b < .98; disc.visible = b > .02; dm.uniforms.uBlur.value = b; dm.uniforms.uPhase.value = st.creep;
      if (camPos) lod.update(camPos.distanceTo(_v.copy(group.position)));
      const L = lights ? 1 : 0, fl = (o) => { const q = (st.t + o) % 1.3; return q < .05 || (q > .12 && q < .17) ? 1 : 0; }, dn = gearT > .98 ? L : 0, on = { navL: L, navR: L, tailLight: L, strobeL: L * fl(0), strobeR: L * fl(0), beacon: L * fl(.65), taxiLightL: dn, taxiLightR: dn }; for (const k in glow) glow[k].uniforms.uOn.value = on[k] ?? 0;
      disc.updateMatrixWorld(); dm.uniforms.uCtr.value.copy(disc.matrixWorld);
    },
    selfShadow(r, camera) { self.render(r, camera, group, sph); }, setVariant, sound: null,
    dispose() { M.dispose(); self.dispose(); for (const t of Object.values(tex)) t.dispose(); det.dispose(); root.traverse((o) => o.geometry?.dispose()); api.sound.stop(); },
  };
  const ts = new TurbopropSound(PC9_FLIGHT.sound), up = ts.update.bind(ts); ts.update = (o = {}) => up({ ...o, rpm: st.np }); api.sound = ts;
  gearPose(0); dress(variant); root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; }); return api;
}
