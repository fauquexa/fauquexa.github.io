// SkyWork Airlines Dornier 328-110 HB-AES, twin turboprop airliner of Bern. Geometry + paint: tools/aircraft/do328.py, do328_air.py, do328_livery.py, airliner.py;
// sources, measurements and guesses: do328.md. Interface: see index.js.
import * as THREE from 'three';
import { boardCrew } from './crew.js?v=c1226u';
import { AcMaterials, SelfShadow, Lod, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './do328/acmat.js?v=c1226u';
import { TurbopropSound } from './acsound.js?v=c1226u';
import { DO328_FLIGHT } from './do328_flight.js?v=c1226u';
const V_ = '2', url = (f) => new URL('./do328/' + f + '?v=' + V_, import.meta.url).href, deg = Math.PI / 180, _v = new THREE.Vector3(), LR = ['L', 'R'];
/** paint schemes: one colour texture each */
export const LIVERIES = { 'SkyWork, blue and lime': 'skywork', 'SkyWork, white, 2010': 'white2010' };
export const VARIANTS = Object.keys(LIVERIES);

/** pages of the displays (3 x 2 on the canvas): PFD, engines and alerts, map; standby horizon, second map, radio unit (own drawing in the style of the type) */
function screens() {
  const c = document.createElement('canvas'); c.width = 1152; c.height = 1152; const g = c.getContext('2d'), W = 384, H = 384, T = (s, x, y, col = '#e8f0f4', f = 15) => { g.fillStyle = col; g.font = `600 ${f}px sans-serif`; g.fillText(s, x, y); }; g.fillStyle = '#020304'; g.fillRect(0, 0, 1152, 1152);
  const cell = (i, f) => { g.save(); g.translate((i % 3) * W, Math.floor(i / 3) * H); g.beginPath(); g.rect(4, 4, W - 8, H - 8); g.clip(); f(); g.restore(); }, ball = (x, y, r) => { g.save(); g.beginPath(); g.arc(x, y, r, 0, 7); g.clip(); g.fillStyle = '#2f7fd0'; g.fillRect(x - r, y - r, 2 * r, r); g.fillStyle = '#7a5226'; g.fillRect(x - r, y, 2 * r, r); g.strokeStyle = '#fff'; g.lineWidth = 2; for (let k = -4; k < 5; k++) { const w = k ? (k % 2 ? 14 : 30) : r; g.beginPath(); g.moveTo(x - w, y + k * r * .19); g.lineTo(x + w, y + k * r * .19); g.stroke(); } g.fillStyle = '#ffd400'; g.fillRect(x - r * .62, y - 3, r * .34, 6); g.fillRect(x + r * .28, y - 3, r * .34, 6); g.fillRect(x - 3, y - 3, 6, 6); g.restore(); };
  cell(0, () => { ball(190, 132, 104); g.fillStyle = '#11161b'; g.fillRect(18, 34, 58, 200); g.fillRect(306, 34, 64, 200); for (let k = 0; k < 7; k++) { T(String(220 - k * 10), 32, 54 + k * 29, '#dfe8ee', 14); T(String(12300 - k * 100), 314, 54 + k * 29, '#dfe8ee', 14); } g.strokeStyle = '#fff'; g.lineWidth = 2; g.strokeRect(20, 122, 54, 26); g.strokeRect(308, 122, 60, 26); g.strokeStyle = '#cfe'; g.beginPath(); g.arc(190, 338, 84, 0, 7); g.stroke(); for (let k = 0; k < 36; k++) { const a = k * 10 * deg, r = k % 3 ? 78 : 70; g.beginPath(); g.moveTo(190 + 84 * Math.sin(a), 338 - 84 * Math.cos(a)); g.lineTo(190 + r * Math.sin(a), 338 - r * Math.cos(a)); g.stroke(); } g.strokeStyle = '#f3f'; g.lineWidth = 4; g.beginPath(); g.moveTo(190, 370); g.lineTo(214, 272); g.stroke(); T('ALT  HDG  AP', 118, 22, '#0f6'); T('DME 24.6', 18, 290, '#4df'); T('BRN', 18, 312, '#4df'); });
  cell(1, () => { for (let e = 0; e < 2; e++) [['TRQ', .72], ['NP', .85], ['ITT', .64], ['NH', .9]].forEach(([n, v], i) => { const x = 70 + e * 240, y = 58 + i * 74; g.lineWidth = 6; g.strokeStyle = '#2b3540'; g.beginPath(); g.arc(x, y, 30, 2.4, 6.9); g.stroke(); g.strokeStyle = '#27e06a'; g.beginPath(); g.arc(x, y, 30, 2.4, 2.4 + 4.5 * v); g.stroke(); T((v * 100).toFixed(0), x - 10, y + 6, '#fff', 16); if (!e) T(n, 178, y + 6, '#9cc', 15); }); T('FUEL 1240   1236', 60, 348, '#4df', 17); T('FLAP 0', 160, 372, '#27e06a', 15); });
  const map = () => { g.fillStyle = '#04080b'; g.fillRect(0, 0, W, H); g.strokeStyle = '#dfe8ee'; g.lineWidth = 2; g.beginPath(); g.arc(192, 330, 270, 3.6, 5.8); g.stroke(); g.setLineDash([6, 8]); g.beginPath(); g.arc(192, 330, 135, 3.4, 6.0); g.stroke(); g.setLineDash([]); g.strokeStyle = '#f3f'; g.lineWidth = 3; g.beginPath(); g.moveTo(192, 330); g.lineTo(210, 210); g.lineTo(150, 96); g.stroke(); T('LSZB', 218, 212, '#7ff'); T('FRI', 158, 98, '#7ff'); T('LSGG', 60, 150, '#7ff'); T('GS 286  TAS 301', 14, 26, '#fff'); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(192, 316); g.lineTo(204, 344); g.lineTo(180, 344); g.fill(); }; cell(2, map);
  cell(3, () => { ball(192, 192, 188); }); cell(4, map); cell(5, () => { g.fillStyle = '#06110b'; g.fillRect(0, 0, W, H); [['COM 1', '121.025'], ['COM 2', '121.500'], ['NAV 1', '110.10'], ['ATC', '7000'], ['ADF', '335.0']].forEach(([a, b], i) => { T(a, 24, 62 + i * 68, '#7fd', 30); T(b, 196, 62 + i * 68, '#fff', 34); }); });
  // third row: legends of the overhead panel, the pedestal and the mode panel under the glare shield
  const box = (x, y, w, h, t) => { g.fillStyle = '#16181a'; g.fillRect(x, y, w, h); g.strokeStyle = '#7b8288'; g.lineWidth = 1.5; g.strokeRect(x + 3, y + 3, w - 6, h - 6); T(t, x + 8, y + 15, '#c9d0d4', 10); };
  cell(6, () => { g.fillStyle = '#2b2e31'; g.fillRect(0, 0, W, H); [['ELEC', 'BAT 1  GEN 1  GEN 2  BAT 2'], ['FUEL', 'PUMP L  XFEED  PUMP R'], ['HYD', 'MAIN  AUX  STBY'], ['ANTI-ICE', 'PROP  WING  WSHLD  PITOT'], ['AIR', 'BLEED L  PACK  BLEED R'], ['LIGHTS', 'LDG  TAXI  NAV  STROBE']].forEach(([a, b], i) => { const x = 8 + (i % 2) * 186, y = 8 + (i >> 1) * 124; box(x, y, 182, 120, a); b.split('  ').forEach((s, k, q) => { const cx = x + 91 + (k - (q.length - 1) / 2) * 42; g.fillStyle = '#d7dadb'; g.beginPath(); g.arc(cx, y + 62, 9, 0, 7); g.fill(); g.fillStyle = '#0b0c0d'; g.fillRect(cx - 2, y + 50, 4, 14); g.fillStyle = (i + k) % 4 ? '#123018' : '#2ee06c'; g.fillRect(cx - 14, y + 84, 28, 11); T(s, cx - s.length * 2.6, y + 40, '#dfe4e6', 8.5); }); }); });
  cell(7, () => { g.fillStyle = '#26292c'; g.fillRect(0, 0, W, H); for (let i = 0; i < 6; i++) { const x = 8 + (i % 3) * 124, y = 8 + (i > 2 ? 186 : 0); box(x, y, 120, 182, ['TRIM', 'AUDIO', 'RADAR', 'FMS', 'CVR', 'PRESS'][i]); if (i === 3) { g.fillStyle = '#06110b'; g.fillRect(x + 12, y + 24, 96, 56); T('LSZB', x + 18, y + 46, '#5f9', 14); } for (let k = 0; k < 12; k++) { g.fillStyle = k % 5 ? '#5a6066' : '#c9cdd0'; g.fillRect(x + 16 + (k % 3) * 32, y + (i === 3 ? 90 : 34) + (k >> 2) * (i === 3 ? 22 : 34), 22, 14); } } });
  g.save(); g.translate(768, 768); g.fillStyle = '#1c1e20'; g.fillRect(0, 0, W, 42); ['HDG', 'NAV', 'APP', 'AP', 'YD', 'IAS', 'VS', 'ALT'].forEach((s, i) => { g.fillStyle = '#3a3f44'; g.fillRect(6 + i * 47, 6, 41, 30); T(s, 12 + i * 47, 20, '#e8f0f4', 11); g.fillStyle = [1, 3, 4, 7].includes(i) ? '#35e070' : '#20352a'; g.fillRect(14 + i * 47, 26, 25, 5); }); g.restore();
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/** panes that look dark from outside (by day the flight deck is much darker than the skin) with the reflection of a double pane, and stay clear from inside */
function darkGlass(m) {
  const put = (a, b) => { if (!m.fragmentShader.includes(a)) console.warn('do328.js: glass shader changed'); m.fragmentShader = m.fragmentShader.replace(a, b); };
  put('uTint.a / max(nv, 0.22)', '(inside ? uTint.a : 0.20) / max(nv, 0.22) + (inside ? 0.0 : 0.38)'); put('* F * (inside ? 0.45 : 1.0)', '* F * (inside ? 0.45 : 1.9)'); put('uAmbient) * uTint.a', 'uAmbient) * uTint.a * (inside ? 1.0 : 0.30)'); return m;
}

export async function load({ renderer, uniforms, variant = VARIANTS[0], seed }) {
  if (!LIVERIES[variant]) variant = VARIANTS[0]; const tex = {}, skin = async (v) => (tex[v] ??= await Promise.all(['', 'body_'].map((q) => loadTexture(url(`livery_${q}${LIVERIES[v]}.webp`)))));
  const [gltf, col, det, detB] = await Promise.all([loadGLBZ(url('do328.glbz')), skin(variant), loadTexture(url('detail.webp'), { srgb: false, rg: true }), loadTexture(url('detail_body.webp'), { srgb: false, rg: true })]);
  const M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}, scr = screens(); group.name = 'do328'; group.add(root);
  const mats = { paint: M.paint(col[0], det), deck: M.paint(col[1], detB), parts: M.parts(), ...M.crew(), glass: darkGlass(M.glass([.50, .57, .59, .16])), screen: M.screen(scr) }, glow = {}; root.traverse((o) => { if (o.name) N[o.name] = o; });
  root.traverse((o) => {
    if (!o.isMesh) return; const m = o.material.name;
    if (m === 'glow') { const k = o.parent.name; glow[k] ??= M.glow(k === 'navL' ? 0xff2a12 : k === 'navR' ? 0x18ff50 : k === 'beacon' ? 0xff3018 : 0xfff2dd, k.startsWith('nav') || k.startsWith('logo') ? 5 : k.startsWith('strobe') || k === 'beacon' ? 30 : 11); o.material = glow[k]; } else o.material = mats[m];
    if (m === 'glass') o.renderOrder = 4;
  });
  const F = DO328_FLIGHT, R = F.prop.diameter / 2, sph = new THREE.Vector3(0, 1.0, 1.9), extras = root.userData, lod = new Lod(root, { mid: 130, far: 560, inside: 45 }), self = new SelfShadow(S, 13.6, 4096), cg = extras.cg, parked = cg[1] - extras.ground.main[0];
  const dg = new THREE.CircleGeometry(R, 80); { const p = dg.attributes.position, u = dg.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / R / 2 + .5, p.getY(i) / R / 2 + .5); }
  dg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(dg.attributes.position.count * 4).fill(1), 4));
  // the two engines run at almost the same speed; discs with the light rings of the blade tips
  const props = [0, 1].map((i) => { const m = M.disc(6, [1.78 / R, .018 / R, 1, .001]), d = new THREE.Mesh(dg, m); if (!m.fragmentShader.includes('R = 1.194')) console.warn('do328.js: disc shader changed'); m.fragmentShader = m.fragmentShader.replace('R = 1.194', `R = ${R.toFixed(3)}`); d.position.copy(N['prop' + i].position); d.renderOrder = 5; root.add(d); self.skip.add(d); return { m, d, hub: N['prop' + i], blades: N['blades' + i], a: i * .7, k: i ? .9985 : 1.0015 }; });
  /** change the paint; resolves when the texture is there */
  async function setVariant(name) { if (!LIVERIES[name]) name = VARIANTS[0]; api.variant = name; [mats.paint.uniforms.uMap.value, mats.deck.uniforms.uMap.value] = await skin(name); }
  const st = { p: 0, r: 0, y: 0, f: 0, ab: 0, np: 0, creep: 0, gear: -1, wheel: 0, t: 0 }, look = LR.map(() => ({ a: 0, to: 0, t: 1 })), base = {}, doorY = { L: N.noseDoorRL.position.y, R: N.noseDoorRR.position.y }, strut0 = N.noseStrut.position.clone(); for (const s of LR) for (const i of [0, 1]) base[s + i] = N['flap' + s + i].position.clone();
  /** doors first, then the legs; the front nose doors close again behind the leg */
  function gearPose(t) {
    const dr = sstep(0, .25, t), front = sstep(0, .22, t) * (1 - sstep(.80, 1, t));
    for (const s of LR) { hinge(N['noseDoorR' + s], N['noseDoorR' + s].userData.open * dr); N['noseDoorR' + s].position.y = doorY[s] - .10 * dr; hinge(N['noseDoorF' + s], N['noseDoorF' + s].userData.open * front); hinge(N['doorL' + s], N['doorL' + s].userData.open * sstep(0, .40, t)); hinge(N['doorU' + s], N['doorU' + s].userData.open * dr); }
    hinge(N.noseGear, N.noseGear.userData.up * (1 - sstep(.18, .80, t))); N.noseGear.visible = t > .001; LR.forEach((s, i) => { const g = N['gear' + s]; hinge(g, g.userData.up * (1 - sstep(.22 + .04 * i, .94 + .06 * i, t))); }); st.gear = t;
  }
  const api = {
    group, flight: F, materials: M, nodes: N, extras, variant, lod,
    /** eye of the captain (own frame); height of the origin above the ground when parked on three wheels */
    eye: [extras.eyeL[0], extras.eyeL[1], extras.eyeL[2]], wheels: parked,
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); thr, gearT (1 = down), flaps (1 = 32 degrees), brake (spoilers) 0..1; V m/s; wow = weight on wheels 0..1 */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, thr = 0, gearT = 0, flaps = 0, V = 0, camPos = null, brake = 0, wow = 0, rpm = null, blur = null, lights = true, look: lk = 0 } = {}) {
      st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v); e('p', clamp(pitch, -1, 1), .10); e('r', clamp(roll, -1, 1), .10); e('y', clamp(yaw, -1, 1), .12); e('f', clamp(flaps, 0, 1), 2.2); e('ab', clamp(brake, 0, 1), .3);
      const D = F.deflection, el = -st.p * (st.p > 0 ? D.elevatorUp : D.elevatorDown) * deg, ail = (v) => (v > 0 ? -D.aileronUp : -D.aileronDown) * v * deg; hinge(N.elevatorL, el); hinge(N.elevatorR, el); hinge(N.rudder, st.y * D.rudder * deg); hinge(N.aileronR, ail(st.r)); hinge(N.aileronL, ail(-st.r));
      // single-slotted flaps run back a little while they turn; the outer spoilers help the ailerons
      LR.forEach((s, k) => { for (const i of [0, 1]) { const n = N['flap' + s + i], f = st.f; hinge(n, f * n.userData.max); n.position.copy(base[s + i]); n.position.z += .045 * Math.min(f * 1.8, 1); n.position.y -= .012 * f; hinge(N['spoiler' + s + i], -N['spoiler' + s + i].userData.max * Math.max(st.ab, i ? .5 * Math.max((k ? 1 : -1) * st.r - .1, 0) : 0)); } });
      LR.forEach((s, i) => { hinge(N['yoke' + s], -st.r * 60 * deg); hinge(N['lever' + s], .30 - .75 * clamp(thr, 0, 1)); const h = look[i]; h.t -= dt; if (h.t < 0) { h.t = 2 + 4 * Math.random(); h.to = (Math.random() - .5) * .6; } h.a = follow(h.a, h.to, dt, .4); hinge(N['head' + s], (i ? .6 : 1) * lk + h.a - st.r * .15); });
      if (gearT !== st.gear) gearPose(gearT); const sag = (1 - wow) * sstep(.3, 1, gearT); N.noseStrut.position.copy(strut0); N.noseStrut.position.y -= .08 * sag; for (const s of LR) hinge(N['arm' + s], N['arm' + s].userData.comp * -sag);
      if (wow > 0 && gearT > .9) { st.wheel -= V * dt; hinge(N.wheelL, st.wheel / .33); hinge(N.wheelR, st.wheel / .33); hinge(N.noseWheel, st.wheel / .235); }
      const want = rpm ?? (thr <= 0 && V < 1 ? F.prop.groundIdle : F.prop.rpm), w = e('np', want, 1.3) / 60 * 2 * Math.PI, b = blur ?? sstep(.25, .85, w / 60); st.creep = (st.creep + dt * 1.1) % (2 * Math.PI);
      for (const q of props) { q.a = (q.a + w * q.k * dt) % (2 * Math.PI); hinge(q.hub, q.a); q.blades.visible = b < .98; q.d.visible = b > .02; q.m.uniforms.uBlur.value = b; q.m.uniforms.uPhase.value = st.creep * q.k; }
      if (camPos) lod.update(camPos.distanceTo(_v.copy(group.position)));
      const L = lights ? 1 : 0, fl = (o) => { const q = (st.t + o) % 1.3; return q < .05 || (q > .12 && q < .17) ? 1 : 0; }, dn = gearT > .98 ? L : 0, on = { navL: L, navR: L, navT: L, logoLightL: L * .6, logoLightR: L * .6, strobeL: L * fl(0), strobeR: L * fl(0), beacon: L * fl(.65), taxiLightL: dn, taxiLightR: dn, landLightL: dn, landLightR: dn }; for (const k in glow) glow[k].uniforms.uOn.value = on[k] ?? 0;
      for (const q of props) { q.d.updateMatrixWorld(); q.m.uniforms.uCtr.value.copy(q.d.matrixWorld); }
    },
    selfShadow(r, camera) { self.render(r, camera, group, sph); }, setVariant, sound: null,
    dispose() { api.crew?.dispose(); M.dispose(); self.dispose(); for (const t of Object.values(tex).flat()) t.dispose(); det.dispose(); detB.dispose(); scr.dispose(); root.traverse((o) => o.geometry?.dispose()); api.sound.stop(); },
  };
  const ts = new TurbopropSound(F.sound), up = ts.update.bind(ts); ts.update = (o = {}) => up({ ...o, rpm: st.np }); api.sound = ts;
  gearPose(0); api.crew = await boardCrew({ root, materials: mats, lod, seed, seats: [{ body: 'pilotL', head: 'headL', gear: ['headset', 'headset', 'cap'] }, { body: 'pilotR', head: 'headR', gear: 'headset' }] }); root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; }); return api;
}
