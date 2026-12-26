// Pilatus PC-7 MkII / MKX. Geometry + livery: tools/aircraft/pc7mk2.py, pc7mk2_air.py, pc7mk2_livery.py. Interface: see index.js.
import * as THREE from 'three';
import { AcMaterials, SelfShadow, Lod, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './acmat.js?v=c1227f';
import { TurbopropSound } from './acsound.js?v=c1227f';
import { PC7MK2_FLIGHT } from './pc7mk2_flight.js?v=c1227f';

const V_ = '1', url = (f) => new URL('./pc7mk2/' + f + '?v=' + V_, import.meta.url).href;
const deg = Math.PI / 180, _v = new THREE.Vector3();
/** paint schemes: one colour texture each (tools/aircraft/pc7mk2_livery.py) */
export const LIVERIES = { 'Pilatus demonstrator HB-HHH': 'mkx', 'South African Air Force 2055': 'saaf' };
export const VARIANTS = Object.keys(LIVERIES);

/** displays of the MKX cockpit in one atlas, drawn by code in the manner of the real pages: moving map, primary flight display, engine / alert page (384 x 512 each),
 *  fourth column: stand-by display, up-front control panel */
function screens() {
  const c = document.createElement('canvas'); c.width = 1536; c.height = 512; const g = c.getContext('2d'), P = Math.PI; g.fillStyle = '#050607'; g.fillRect(0, 0, 1536, 512);
  const T = (s, x, y, col = '#e8efe8', f = 15, al = 'center') => { g.fillStyle = col; g.textAlign = al; g.font = `600 ${f}px "Segoe UI", Arial, sans-serif`; g.fillText(s, x, y); };
  const arc = (x, y, r, a = 0, b = 2 * P, col = '#e8efe8', w = 1.6) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(x, y, r, a, b); g.stroke(); }, L = (x0, y0, x1, y1, col = '#e8efe8', w = 1.6) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  const poly = (q, col, st, w = 1) => { g.beginPath(); q.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); if (col) { g.fillStyle = col; g.fill(); } if (st) { g.strokeStyle = st; g.lineWidth = w; g.stroke(); } };
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // 1 aeronautical chart
  g.save(); g.beginPath(); g.rect(0, 0, 384, 512); g.clip(); g.fillStyle = '#e4eadf'; g.fillRect(0, 60, 384, 412);
  for (let i = 0; i < 46; i++) { const x = rnd() * 384, y = 60 + rnd() * 412, a = 20 + rnd() * 52; g.fillStyle = ['#cfe0c2', '#dfe6c9', '#efe3c3', '#e3d2b4', '#c9dcc6'][i % 5]; g.beginPath(); g.ellipse(x, y, a, a * (.35 + rnd() * .5), rnd() * 3, 0, 7); g.fill(); }
  const wig = (x, y, a, n, col, w) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); for (let i = 0; i < n; i++) { a += (rnd() - .5) * .9; x += 15 * Math.cos(a); y += 15 * Math.sin(a); g.lineTo(x, y); } g.stroke(); };
  for (let i = 0; i < 9; i++) wig(rnd() * 384, 60 + rnd() * 400, rnd() * 6, 22, '#5b9fd0', 1.6); for (let i = 0; i < 8; i++) wig(rnd() * 384, 60 + rnd() * 400, rnd() * 6, 26, '#b8423a', 1.3); for (let i = 0; i < 16; i++) wig(rnd() * 384, 60 + rnd() * 400, rnd() * 6, 14, '#a99a7c', .8);
  poly([[210, 300], [250, 286], [286, 310], [262, 336], [222, 330]], '#7fb9dc'); poly([[60, 150], [110, 140], [120, 168], [78, 178]], '#7fb9dc');
  [[70, 60, 330, 470], [20, 330, 384, 180], [250, 60, 150, 472], [0, 210, 384, 400]].forEach(([a, b, d, e]) => { L(a, b, d, e, 'rgba(110,60,170,.35)', 9); L(a, b, d, e, '#5a3aa0', 1.4); });
  [[150, 190, 62], [262, 380, 74], [70, 400, 46]].forEach(([x, y, r]) => { arc(x, y, r, 0, 7, 'rgba(38,84,190,.9)', 3); arc(x, y, r - 5, 0, 7, 'rgba(38,84,190,.3)', 6); }); ['BUOCHS', 'LUZERN', 'ALPNACH', 'EMMEN', 'STANS', 'ENGELBERG', 'ALTDORF', 'SURSEE'].forEach((q, i) => T(q, 60 + (i * 83) % 290, 110 + (i * 131) % 340, '#23262a', 11));
  poly([[192, 262], [204, 292], [192, 284], [180, 292]], '#101010', '#fff', 1.5); L(192, 262, 192, 90, '#d02ad0', 2.6);
  g.fillStyle = '#0c0f12'; g.fillRect(0, 0, 384, 60); g.fillRect(0, 472, 384, 40); ['Traffic', 'Map', 'Radios', 'Flight Plan', 'Charts'].forEach((q, i) => { const x = 38 + i * 77; if (i === 1) { g.fillStyle = '#1779c4'; g.fillRect(x - 24, 8, 48, 26); } arc(x, 21, 8, 0, 7, '#eef3f6', 2); T(q, x, 51, '#dfe6ea', 13); }); ['Swap', '\u2190', '\u25a6', '\u2261', '\u2316'].forEach((q, i) => T(q, 38 + i * 77, 499, '#dfe6ea', i ? 20 : 14)); g.restore();
  // 2 primary flight display: synthetic view, tapes, compass rose
  g.save(); g.translate(384, 0); g.beginPath(); g.rect(0, 0, 384, 512); g.clip(); let k = g.createLinearGradient(0, 0, 0, 210); k.addColorStop(0, '#1f5fc0'); k.addColorStop(1, '#a9cdf0'); g.fillStyle = k; g.fillRect(0, 0, 384, 210);
  poly([[0, 176], [40, 128], [74, 150], [120, 96], [158, 142], [204, 118], [240, 160], [300, 110], [344, 150], [384, 132], [384, 230], [0, 230]], '#7d8468'); poly([[0, 206], [70, 180], [150, 204], [250, 184], [384, 208], [384, 512], [0, 512]], '#6f8a3c'); k = g.createLinearGradient(0, 200, 0, 512); k.addColorStop(0, 'rgba(90,120,50,0)'); k.addColorStop(1, 'rgba(40,70,20,.85)'); g.fillStyle = k; g.fillRect(0, 200, 384, 312);
  for (let i = -3; i < 4; i++) if (i) { const w = i % 2 ? 24 : 44, y = 190 + i * 34; L(192 - w, y, 192 + w, y, '#fff', 2.4); if (i % 2 === 0) { T(String(Math.abs(i) * 5), 192 - w - 14, y + 5, '#fff', 14); T(String(Math.abs(i) * 5), 192 + w + 14, y + 5, '#fff', 14); } } L(110, 190, 274, 190, '#fff', 2); arc(192, 190, 118, -2.3, -.84, '#fff', 2.4); poly([[192, 74], [184, 60], [200, 60]], '#fff');
  poly([[192, 190], [152, 212], [168, 212], [192, 200], [216, 212], [232, 212]], '#ffd21f', '#000', 1.4); arc(204, 176, 8, 0, 7, '#39f07c', 3);
  for (const [x, v, n, s] of [[22, 212, 10, 1], [306, 6480, 100, -1]]) { g.fillStyle = 'rgba(20,24,30,.55)'; g.fillRect(x, 66, 56, 250); for (let i = -5; i < 6; i++) { const y = 190 + i * 24; L(s > 0 ? x + 56 : x, y, (s > 0 ? x + 56 : x) - s * 9, y, '#fff', 2); if (i % 2 === 0) T(String(v - i * n), x + (s > 0 ? 24 : 34), y + 5, '#fff', 14); } g.fillStyle = '#000'; g.fillRect(x - 4, 174, 64, 32); g.strokeStyle = '#fff'; g.lineWidth = 1.6; g.strokeRect(x - 4, 174, 64, 32); T(String(v), x + 28, 197, '#fff', 20); }
  g.fillStyle = 'rgba(16,20,24,.6)'; g.beginPath(); g.arc(192, 392, 92, 0, 7); g.fill(); for (let i = 0; i < 72; i++) { const a = i * 5 * deg, r = i % 2 ? 84 : 78; L(192 + 90 * Math.sin(a), 392 - 90 * Math.cos(a), 192 + r * Math.sin(a), 392 - r * Math.cos(a), '#fff', 1.6); } ['N', '3', '6', 'E', '12', '15', 'S', '21', '24', 'W', '30', '33'].forEach((q, i) => { const a = i * 30 * deg - .99; T(q, 192 + 64 * Math.sin(a), 398 - 64 * Math.cos(a), '#fff', 16); }); L(192, 330, 192, 454, '#ff4be0', 4); poly([[192, 322], [184, 338], [200, 338]], '#ff4be0'); L(178, 392, 206, 392, '#ffd21f', 4); g.fillStyle = '#000'; g.fillRect(168, 284, 48, 24); T('057\u00b0', 194, 303, '#fff', 18);
  T('GS 218', 14, 440, '#39f07c', 16, 'left'); T('ILS 1', 14, 462, '#39f07c', 16, 'left'); T('14.2 NM', 370, 440, '#fff', 16, 'right'); T('BRG 041', 370, 462, '#5ad1ff', 16, 'right'); g.fillStyle = '#0c0f12'; g.fillRect(0, 484, 384, 28); T('210\u00b0 HDG', 14, 504, '#5ad1ff', 16, 'left'); T('QNH 1017', 370, 504, '#5ad1ff', 16, 'right'); T('ALT', 340, 50, '#39f07c', 16); g.restore();
  // 3 engine page with the alert list
  g.save(); g.translate(768, 0); g.fillStyle = '#07090a'; g.fillRect(0, 0, 384, 512); [['TRQ', '42.0', 1.7], ['ITT', '690', 1.3], ['NG', '96.2', 2.2]].forEach(([n, v, a], i) => { const y = 74 + i * 92; arc(74, y, 38, 2.4, 6.9, '#3c464c', 7); arc(74, y, 38, 2.4, 3.2 + a, '#39f07c', 7); L(74, y, 74 + 36 * Math.cos(3.2 + a), y + 36 * Math.sin(3.2 + a), '#fff', 3); T(v, 82, y + 28, '#fff', 21); T(n, 24, y - 30, '#9fc4ff', 14); });
  [170, 206].forEach((x, i) => { g.fillStyle = '#20282c'; g.fillRect(x, 44, 16, 120); g.fillStyle = '#5ad1ff'; g.fillRect(x, 74 + i * 4, 16, 90 - i * 4); T(['L', 'R'][i], x + 8, 38, '#9fc4ff', 14); T(['204', '199'][i], x + 8, 182, '#fff', 14); }); T('FUEL KG', 196, 20, '#9fc4ff', 14); T('403', 196, 204, '#fff', 18); L(248, 14, 248, 330, '#59646a', 1.6); T('CAS', 270, 30, '#fff', 15); ['OXY', 'GEN', 'EMER BAT', 'FUEL PRESS LOW', 'PROBES', 'CANOPY'].forEach((q, i) => T(q, 258, 58 + i * 22, i ? '#ffc62a' : '#ff4a3a', 14, 'left'));
  ['OIL P  92', 'OIL T  71', 'NP  2000', 'FF  168'].forEach((q, i) => T(q, 150, 236 + i * 24, '#39f07c', 15, 'left')); L(14, 344, 370, 344, '#59646a', 1.6); ['TRIM', 'GEAR', 'FLAPS', 'ELEC'].forEach((q, i) => T(q, 54 + i * 92, 366, '#9fc4ff', 14)); [30, 54, 78].forEach((x) => { arc(x + 92, 396, 9, 0, 7, '#39f07c', 3); }); L(30, 396, 78, 396, '#e8efe8', 2); poly([[54, 390], [48, 378], [60, 378]], '#39f07c'); T('UP', 238, 402, '#fff', 18); T('28.1 V', 330, 392, '#39f07c', 15); T('46 A', 330, 412, '#39f07c', 15); poly([[150, 470], [186, 462], [186, 440], [198, 440], [198, 462], [234, 470], [234, 476], [150, 476]], null, '#e8efe8', 2); T('CAB ALT 5200', 300, 470, '#fff', 14); T('Split', 30, 500, '#dfe6ea', 14); g.restore();
  // 4 stand-by display and up-front control panel
  g.save(); g.translate(1152, 0); g.scale(1.5, 1); g.beginPath(); g.rect(0, 0, 256, 256); g.clip(); g.fillStyle = '#2f86d8'; g.fillRect(0, 0, 256, 128); g.fillStyle = '#8a5a2a'; g.fillRect(0, 128, 256, 128); L(0, 128, 256, 128, '#fff', 3); for (let i = -3; i < 4; i++) if (i) L(128 - (i % 2 ? 16 : 32), 128 + i * 22, 128 + (i % 2 ? 16 : 32), 128 + i * 22, '#fff', 2.4); g.fillStyle = 'rgba(0,0,0,.7)'; g.fillRect(0, 0, 52, 256); g.fillRect(204, 0, 52, 256); T('212', 26, 136, '#fff', 24); T('6480', 230, 136, '#fff', 20); L(74, 128, 106, 128, '#ffd21f', 7); L(150, 128, 182, 128, '#ffd21f', 7); g.restore();
  g.fillStyle = '#031208'; g.fillRect(1152, 256, 384, 256); T('C1 121.500   C2 122.905', 1344, 299, '#53ff72', 29); [['COM1', 1168], ['COM2', 1360]].forEach(([q, x]) => { T(q, x, 346, '#53ff72', 30, 'left'); T('SQ OFF', x, 384, '#53ff72', 30, 'left'); });
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export async function load({ renderer, uniforms, variant = VARIANTS[0] }) {
  if (!LIVERIES[variant]) variant = VARIANTS[0]; const tex = {}, skin = async (v) => (tex[v] ??= await loadTexture(url(`livery_${LIVERIES[v]}.webp`)));
  const [gltf, col, det] = await Promise.all([loadGLBZ(url('pc7mk2.glbz')), skin(variant), loadTexture(url('detail.webp'), { srgb: false, rg: true })]);
  const M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}; group.name = 'pc7mk2'; group.add(root);
  const mats = { paint: M.paint(col, det), parts: M.parts(), ...M.crew(), glass: M.glass(), screen: M.screen(screens()) }, tint = mats.glass.uniforms.uTint.value, glow = {}; root.traverse((o) => { if (o.name) N[o.name] = o; });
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
  const aerial = (name) => { for (const [k, v] of [['aerialX', 'mkx'], ['aerialK', 'saaf']]) if (N[k]) N[k].visible = v === LIVERIES[name]; }; aerial(variant);      // belly aerial: different place on the two aircraft
  async function setVariant(name) { if (!LIVERIES[name]) name = VARIANTS[0]; api.variant = name; aerial(name); mats.paint.uniforms.uMap.value = await skin(name); }
  const st = { p: 0, r: 0, y: 0, f: 0, ab: 0, np: 0, creep: 0, ang: 0, gear: -1, wheel: 0, t: 0 }, look = LR.map(() => ({ a: 0, to: 0, t: 1 })), dirs = {};
  /** doors open first; the inner main doors close again behind the extended legs, the nose doors stay open */
  function gearPose(t) {
    const nd = sstep(0, .25, t), md = sstep(0, .22, t) * (1 - sstep(.80, 1, t)); for (const s of LR) { hinge(N['noseDoor' + s], -N['noseDoor' + s].userData.open[0] * nd); hinge(N['mainDoor' + s], -N['mainDoor' + s].userData.open[0] * md); }
    hinge(N.noseGear, -N.noseGear.userData.up * (1 - sstep(.18, .92, t))); N.noseGear.visible = t > .001; const m = 1 - sstep(.14, .84, t); for (const s of LR) { hinge(N['gear' + s], N['gear' + s].userData.up * m); hinge(N['brace' + s], N['brace' + s].userData.up * m); N['brace' + s].visible = t > .5; } for (const s of LR) { const o = N['lamp' + s], k = sstep(.1, .5, t); hinge(o, 1.5 * (1 - k)); o.visible = k > .02; } st.gear = t;
  }
  const slide = (o, d) => { const u = o.userData, a = u.axis; o.position.copy(dirs[o.name] ??= o.position.clone()); o.position.x -= a[0] * d; o.position.y -= a[1] * d; o.position.z -= a[2] * d; };   // the modelled legs carry the parked weight; without it they extend along their own axis (pointing down)
  const api = {
    group, get propRpm() { return st.np; }, flight: PC7MK2_FLIGHT, eye: extras.eyeF, wheels: extras.cg[1] - extras.ground.main[0],        // pilot's eye and height of the origin over the ground when parked (m)
    materials: M, nodes: N, extras, variant, lod,
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); thr, gearT (1 = down), flaps (1 = 50 degrees) 0..1; brake 0..1; V m/s; wow = weight on wheels 0..1 */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, thr = 0, gearT = 0, flaps = 0, V = 0, camPos = null, brake = 0, wow = 0, inside = false, rpm = null, blur = null, lights = true, look: lk = 0 } = {}) {
      tint.w = inside ? .015 : .045; st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v); e('p', clamp(pitch, -1, 1), .08); e('r', clamp(roll, -1, 1), .08); e('y', clamp(yaw, -1, 1), .09); e('f', clamp(flaps, 0, 1), 1.4);
      const D = PC7MK2_FLIGHT.deflection, el = -st.p * (st.p > 0 ? D.elevatorUp : D.elevatorDown) * deg; hinge(N.elevatorL, el); hinge(N.elevatorR, el); hinge(N.rudder, st.y * D.rudder * deg);
      const ail = (v) => (v > 0 ? -D.aileronUp : -D.aileronDown) * v * deg; hinge(N.aileronR, ail(st.r)); hinge(N.aileronL, ail(-st.r));
      e('ab', clamp(brake, 0, 1), .3); for (const s of LR) hinge(N['flap' + s], st.f * 50 * deg); hinge(N.airbrake, st.ab * D.airbrake * deg);
      ['F', 'R'].forEach((s, i) => { hinge(N['stick' + s], st.p * .16); const h = look[i]; h.t -= dt; if (h.t < 0) { h.t = 2 + 4 * Math.random(); h.to = (Math.random() - .5) * .7; } h.a = follow(h.a, h.to, dt, .4); hinge(N['head' + s], (i ? .6 : 1) * lk + h.a - st.r * .2); });
      if (gearT !== st.gear) { gearPose(gearT); for (const s of LR) { const o = N['legDoor' + s], k = sstep(.15, .9, gearT); o.userData.x0 ??= o.position.x; const o_ = s === 'L' ? -1 : 1; o.userData.y0 ??= o.position.y; o.position.y = o.userData.y0 - .05 * k; o.scale.y = 1 + .47 * k; o.position.x = o.userData.x0 - o_ * .12 * k; hinge(o, o_ * .47 * k); } } const ext = -.075 * (1 - clamp(wow, 0, 1)) * sstep(.85, 1, gearT); slide(N.noseStrut, ext); for (const s of LR) slide(N['arm' + s], ext);
      if (wow > 0 && gearT > .9) { st.wheel -= V * dt; hinge(N.wheelL, st.wheel / .254); hinge(N.wheelR, st.wheel / .254); hinge(N.noseWheel, st.wheel / .213); }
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
  const ts = new TurbopropSound(PC7MK2_FLIGHT.sound), up = ts.update.bind(ts); const lv = ts.p.level; ts.update = (o = {}) => { ts.p.level = lv * (o.inside ? .6 : 1); up({ ...o, rpm: st.np }); }; api.sound = ts;
  gearPose(0); root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; }); return api;
}
