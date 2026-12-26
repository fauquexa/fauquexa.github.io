// Swiss Excellence Risen. Geometry + livery: tools/aircraft/risen.py, risen_air.py, risen_livery.py. Interface: see index.js.
import * as THREE from 'three';
import { AcMaterials, SelfShadow, Lod, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './acmat.js?v=c1227f';
import { PistonSound } from './pistonsound.js?v=c1227f';
import { boardCrew } from './crew.js?v=c1227f';
import { RISEN_FLIGHT } from './risen_flight.js?v=c1227f';

const V_ = '1', url = (f) => new URL('./risen/' + f + '?v=' + V_, import.meta.url).href;
const deg = Math.PI / 180, _v = new THREE.Vector3();
/** paint schemes: one colour texture each (tools/aircraft/risen_livery.py) */
export const LIVERIES = { 'N716T silver and blue': 'n716t', 'D-MIAW white, red and black': 'dmiaw' };
export const VARIANTS = Object.keys(LIVERIES);

/** the two large displays and the radio / navigator in the middle, drawn by code in the manner of the real pages */
function screens() {
  const c = document.createElement('canvas'); c.width = 1536; c.height = 768; const g = c.getContext('2d'); g.fillStyle = '#050607'; g.fillRect(0, 0, 1536, 768);
  const T = (s, x, y, col = '#fff', f = 15, al = 'center') => { g.fillStyle = col; g.textAlign = al; g.font = `600 ${f}px "Segoe UI", Arial, sans-serif`; g.fillText(s, x, y); };
  const L = (x0, y0, x1, y1, col = '#fff', w = 1.6) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }, arc = (x, y, r, a = 0, b = 7, col = '#fff', w = 1.6) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.arc(x, y, r, a, b); g.stroke(); };
  const poly = (q, col) => { g.beginPath(); q.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fillStyle = col; g.fill(); }; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // left: flight display over the terrain, engine strip at the side
  g.save(); g.beginPath(); g.rect(0, 0, 576, 384); g.clip(); let k = g.createLinearGradient(0, 0, 0, 170); k.addColorStop(0, '#1d5cc0'); k.addColorStop(1, '#a4c9ee'); g.fillStyle = k; g.fillRect(0, 0, 576, 384);
  poly([[96, 150], [150, 104], [190, 130], [250, 86], [300, 124], [360, 98], [430, 136], [500, 92], [576, 120], [576, 384], [96, 384]], '#8a7a58'); poly([[96, 180], [200, 160], [320, 176], [460, 158], [576, 178], [576, 384], [96, 384]], '#6d8540');
  for (let i = -3; i < 4; i++) if (i) { const w = i % 2 ? 20 : 40; L(336 - w, 150 + i * 26, 336 + w, 150 + i * 26, '#fff', 2.2); } arc(336, 150, 96, -2.4, -.74, '#fff', 2.2); poly([[336, 58], [329, 46], [343, 46]], '#fff'); poly([[336, 150], [292, 170], [308, 171], [336, 158], [364, 171], [380, 170]], '#ffd21f');
  for (const [x, v, n, s] of [[118, 296, 10, 1], [500, 3450, 100, -1]]) { g.fillStyle = 'rgba(18,22,28,.6)'; g.fillRect(x, 26, 58, 250); for (let i = -5; i < 6; i++) { const y = 150 + i * 23; L(s > 0 ? x + 58 : x, y, (s > 0 ? x + 58 : x) - s * 8, y); if (i % 2 === 0) T(String(v - v % 10 - i * n), x + (s > 0 ? 24 : 34), y + 5, '#fff', 14); } g.fillStyle = '#000'; g.fillRect(x - 3, 134, 64, 32); T(String(v), x + 29, 157, '#fff', 20); }
  g.fillStyle = 'rgba(14,18,22,.65)'; g.beginPath(); g.arc(336, 304, 70, 0, 7); g.fill(); for (let i = 0; i < 36; i++) { const a = i * 10 * deg, r = i % 3 ? 62 : 56; L(336 + 68 * Math.sin(a), 304 - 68 * Math.cos(a), 336 + r * Math.sin(a), 304 - r * Math.cos(a)); } ['N', 'E', 'S', 'W'].forEach((q, i) => { const a = i * 90 * deg - .6; T(q, 336 + 46 * Math.sin(a), 309 - 46 * Math.cos(a), '#fff', 15); }); L(336, 248, 336, 360, '#ff4be0', 3.4);
  g.fillStyle = '#0a0d10'; g.fillRect(0, 0, 96, 384); g.fillRect(96, 0, 480, 22); T('COM 121.500', 170, 16, '#53ff72', 14); T('NAV 113.90', 420, 16, '#53ff72', 14); [['RPM', '5400', .8], ['MAP', '27.1', .7]].forEach(([n, v, a], i) => { const y = 54 + i * 76; arc(46, y, 30, 2.6, 6.8, '#3c464c', 6); arc(46, y, 30, 2.6, 2.6 + 4.2 * a, '#39f07c', 6); T(v, 48, y + 22, '#fff', 17); T(n, 48, y - 2, '#9fc4ff', 12); });
  ['OIL P', 'OIL T', 'CHT', 'EGT', 'FUEL', 'VOLT'].forEach((q, i) => { const y = 200 + i * 30; T(q, 6, y, '#9fc4ff', 12, 'left'); T(['3.9', '94', '96', '788', '61', '14.1'][i], 90, y, '#fff', 13, 'right'); g.fillStyle = '#2b3338'; g.fillRect(6, y + 5, 84, 5); g.fillStyle = '#39f07c'; g.fillRect(6, y + 5, 30 + (i * 37) % 48, 5); }); g.restore();
  // right: moving map
  g.save(); g.translate(576, 0); g.beginPath(); g.rect(0, 0, 576, 384); g.clip(); g.fillStyle = '#d9dcb8'; g.fillRect(0, 0, 576, 384); for (let i = 0; i < 54; i++) { const a = 24 + rnd() * 60; g.fillStyle = ['#cfe0b0', '#e6dfb2', '#dcc896', '#c6b07c', '#bcd4a4'][i % 5]; g.beginPath(); g.ellipse(rnd() * 576, rnd() * 384, a, a * (.35 + rnd() * .5), rnd() * 3, 0, 7); g.fill(); }
  const wig = (n, col, w) => { let x = rnd() * 576, y = rnd() * 384, a = rnd() * 6; g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); for (let i = 0; i < n; i++) { a += (rnd() - .5) * .9; x += 15 * Math.cos(a); y += 15 * Math.sin(a); g.lineTo(x, y); } g.stroke(); }; for (let i = 0; i < 9; i++) wig(24, '#4f93c8', 2); for (let i = 0; i < 9; i++) wig(28, '#b8423a', 1.4); poly([[90, 250], [170, 226], [230, 262], [180, 292], [110, 286]], '#6fb0dc');
  [[180, 120, 70], [420, 250, 84]].forEach(([x, y, r]) => arc(x, y, r, 0, 7, 'rgba(38,84,190,.85)', 3)); ['LOCARNO', 'LUGANO', 'BIASCA', 'AIROLO', 'ALTDORF', 'SAMEDAN'].forEach((q, i) => T(q, 70 + (i * 173) % 460, 60 + (i * 97) % 290, '#1d2023', 14)); L(288, 210, 340, -10, '#d02ad0', 4); poly([[288, 190], [302, 226], [288, 216], [274, 226]], '#101010'); g.fillStyle = '#0a0d10'; g.fillRect(0, 0, 576, 24); T('GS 301   TRK 012\u00b0   DIS 24.6   ETE 04:54', 288, 17, '#ff7be8', 15); g.restore();
  // middle: navigator above, transponder and autopilot below
  g.save(); g.translate(1152, 0); g.fillStyle = '#10151a'; g.fillRect(0, 0, 384, 576); g.fillStyle = '#e2cf57'; g.fillRect(12, 60, 360, 330); for (let i = 0; i < 12; i++) { g.fillStyle = ['#d5b944', '#c8d472', '#e8dd86'][i % 3]; g.beginPath(); g.ellipse(12 + rnd() * 360, 90 + rnd() * 270, 40, 22, rnd() * 3, 0, 7); g.fill(); } g.fillStyle = '#10151a'; g.fillRect(0, 390, 384, 190); g.fillRect(0, 0, 384, 60); L(192, 230, 240, 60, '#d02ad0', 6); poly([[192, 206], [210, 252], [192, 240], [174, 252]], '#101010'); T('121.500', 14, 42, '#53ff72', 32, 'left'); T('122.900', 370, 42, '#9fb0b8', 28, 'right'); ['Map', 'Traffic', 'FPL', 'Wx'].forEach((q, i) => { g.fillStyle = '#26323b'; g.fillRect(12 + i * 92, 406, 84, 62); T(q, 54 + i * 92, 444, '#dfe8ee', 20); }); T('SQ 7000 ALT', 192, 530, '#53ff72', 38); g.restore();
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export async function load({ renderer, uniforms, variant = VARIANTS[0], seed }) {
  if (!LIVERIES[variant]) variant = VARIANTS[0]; const tex = {}, skin = async (v) => (tex[v] ??= await loadTexture(url(`livery_${LIVERIES[v]}.webp`)));
  const [gltf, col, det] = await Promise.all([loadGLBZ(url('risen.glbz')), skin(variant), loadTexture(url('detail.webp'), { srgb: false, rg: true })]);
  const M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}; group.name = 'risen'; group.add(root); const scr = screens();
  const mats = { paint: M.paint(col, det), parts: M.parts(), ...M.crew(), glass: M.glass([.10, .11, .12, .22]), screen: M.screen(scr) }, tint = mats.glass.uniforms.uTint.value, glow = {}; root.traverse((o) => { if (o.name) N[o.name] = o; });
  root.traverse((o) => {
    if (!o.isMesh) return; const m = o.material.name; o.userData.kind = m;
    if (m === 'glow') { const k = o.parent.name; glow[k] ??= M.glow(k === 'navL' ? 0xff2a12 : k === 'navR' ? 0x18ff50 : 0xfff6ea, k.startsWith('strobe') ? 26 : 5); o.material = glow[k]; } else o.material = mats[m];
    if (m === 'glass') o.renderOrder = 4;
  });
  const sph = new THREE.Vector3(0, .05, .9), extras = root.userData, lod = new Lod(root), self = new SelfShadow(S, 5.2), LR = ['L', 'R'];
  // propeller disc
  const RP = .875, ax = new THREE.Vector3(...N.prop.userData.axis), dg = new THREE.CircleGeometry(RP, 72); { const p = dg.attributes.position, u = dg.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / RP / 2 + .5, p.getY(i) / RP / 2 + .5); }
  dg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(dg.attributes.position.count * 4).fill(1), 4));
  const dm = M.disc(2, [.765 / RP, -.03, .87 / RP, -.03]), disc = new THREE.Mesh(dg, dm); disc.position.copy(N.prop.position); disc.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), ax); disc.renderOrder = 5; root.add(disc); self.skip.add(disc); const blades = [N.blade0, N.blade1];
  async function setVariant(name) { if (!LIVERIES[name]) name = VARIANTS[0]; api.variant = name; mats.paint.uniforms.uMap.value = await skin(name); }
  const st = { p: 0, r: 0, y: 0, f: 0, np: 0, creep: 0, ang: 0, gear: -1, wheel: 0, t: 0 }, look = LR.map(() => ({ a: 0, to: 0, t: 1 }));
  /** all three legs swing aft; the bays are closed when the gear is up */
  function gearPose(t) {
    const up = t < .012; N.noseDoor.visible = up; hinge(N.noseGear, -N.noseGear.userData.up * (1 - sstep(.05, .95, t))); N.noseGear.visible = !up; for (const s of LR) { N['mainDoor' + s].visible = up; hinge(N['gear' + s], N['gear' + s].userData.up * (1 - sstep(.02, .92, t))); N['gear' + s].visible = !up; } st.gear = t;
  }
  const D = RISEN_FLIGHT.deflection;
  const api = {
    group, get propRpm() { return st.np; }, flight: RISEN_FLIGHT, eye: extras.eyeL, wheels: extras.cg[1] - extras.ground.main[0], materials: M, nodes: N, extras, variant, lod,
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); thr, gearT (1 = down), flaps (1 = 38 degrees) 0..1; V m/s; wow = weight on wheels 0..1 */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, thr = 0, gearT = 0, flaps = 0, V = 0, camPos = null, wow = 0, inside = false, rpm = null, blur = null, lights = true, look: lk = 0 } = {}) {
      tint.w = inside ? .05 : .22; st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v); e('p', clamp(pitch, -1, 1), .08); e('r', clamp(roll, -1, 1), .08); e('y', clamp(yaw, -1, 1), .09); e('f', clamp(flaps, 0, 1), 1.4);
      const el = -st.p * .75, ru = st.y * .55, v2 = (q) => clamp(q, -1, 1) * D.ruddervator * deg; hinge(N.tailR, v2(el + ru)); hinge(N.tailL, v2(el - ru));                  // V-tail: both together for pitch, against each other for yaw
      const ail = (v) => (v > 0 ? -D.aileronUp : -D.aileronDown) * v * deg; hinge(N.aileronR, ail(st.r)); hinge(N.aileronL, ail(-st.r)); for (const s of LR) hinge(N['flap' + s], st.f * D.flaps[1] * deg);
      LR.forEach((s, i) => { hinge(N['stick' + s], st.p * .16); const h = look[i]; h.t -= dt; if (h.t < 0) { h.t = 2 + 4 * Math.random(); h.to = (Math.random() - .5) * .7; } h.a = follow(h.a, h.to, dt, .4); hinge(N['head' + s], (i ? .6 : 1) * lk + h.a - st.r * .2); });
      if (gearT !== st.gear) gearPose(gearT); if (wow > 0 && gearT > .9) { st.wheel -= V * dt; for (const k of ['wheelL', 'wheelR', 'noseWheel']) hinge(N[k], st.wheel / .150); }
      const want = rpm ?? (V < 1 && thr <= 0 ? 740 : clamp(1300 + 1087 * Math.max(thr, V / 80), 740, 2387)), rps = e('np', want, .8) / 60; st.ang = (st.ang + rps * 2 * Math.PI * dt) % (2 * Math.PI); st.creep = (st.creep + dt * 1.1) % (2 * Math.PI); hinge(N.prop, st.ang);
      const b = blur ?? sstep(.35, 1.1, rps * 2 * Math.PI / 60); for (const q of blades) q.visible = b < .98; disc.visible = b > .02; dm.uniforms.uBlur.value = b; dm.uniforms.uPhase.value = st.creep;
      if (camPos) lod.update(camPos.distanceTo(_v.copy(group.position)));
      const l = lights ? 1 : 0, q = st.t % 1.2, fl = q < .05 || (q > .12 && q < .17) ? 1 : 0, on = { navL: l, navR: l, tailLight: l, strobeL: l * fl, strobeR: l * fl }; for (const k in glow) glow[k].uniforms.uOn.value = on[k] ?? 0;
      disc.updateMatrixWorld(); dm.uniforms.uCtr.value.copy(disc.matrixWorld);
    },
    selfShadow(r, camera) { self.render(r, camera, group, sph); }, setVariant, sound: null,
    dispose() { api.crew?.dispose(); M.dispose(); self.dispose(); for (const t of Object.values(tex)) t.dispose(); det.dispose(); scr.dispose(); root.traverse((o) => o.geometry?.dispose()); api.sound.stop(); },
  };
  const ps = new PistonSound(RISEN_FLIGHT.sound), up = ps.update.bind(ps); ps.update = (o = {}) => up({ ...o, rpm: st.np }); api.sound = ps;
  gearPose(0); api.crew = await boardCrew({ root, materials: mats, lod, seed, seats: [{ body: 'pilotL', head: 'headL', gear: 'headset', shades: .6 }, { body: 'pilotR', head: 'headR', gear: 'headset', shades: .4 }] });
  root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; }); return api;
}
