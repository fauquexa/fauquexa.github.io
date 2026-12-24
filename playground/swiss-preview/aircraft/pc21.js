// Pilatus PC-21 of the Swiss Air Force. Geometry + livery: tools/aircraft/pc21.py, pc21_livery.py. Interface: see index.js.
import * as THREE from 'three';
import { AcMaterials, SelfShadow, Lod, recolour, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './pc21/acmat.js?v=c1226i';
import { TurbopropSound } from './acsound.js?v=c1226i';
import { PC21_FLIGHT } from './flightdata.js?v=c1226i';

const V_ = '9', url = (f) => new URL('./pc21/' + f + '?v=' + V_, import.meta.url).href;
const deg = Math.PI / 180, _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
/** paint schemes: one colour texture each (tools/aircraft/pc21_livery.py) */
export const LIVERIES = { 'RAAF Roulettes A54-034': 'raaf', 'Swiss Air Force A-106': 'swiss' };
export const VARIANTS = Object.keys(LIVERIES);

/** the three displays (PFD, map, engine page), drawn by code */
function screens() {
  const c = document.createElement('canvas'); c.width = 768; c.height = 340; const g = c.getContext('2d'); g.fillStyle = '#020304'; g.fillRect(0, 0, 768, 340); const T = (s, x, y, col = '#dfe', f = 13) => { g.fillStyle = col; g.font = `600 ${f}px monospace`; g.fillText(s, x, y); };
  g.save(); g.beginPath(); g.rect(6, 6, 244, 328); g.clip(); g.fillStyle = '#1763b8'; g.fillRect(6, 6, 244, 165); g.fillStyle = '#6b4420'; g.fillRect(6, 165, 244, 60); g.strokeStyle = '#fff'; g.lineWidth = 1.5; for (let i = -3; i < 4; i++) { const w = i % 2 ? 14 : 30; g.beginPath(); g.moveTo(128 - w, 165 + i * 18); g.lineTo(128 + w, 165 + i * 18); g.stroke(); }
  g.fillStyle = '#0a0c0e'; g.fillRect(6, 225, 244, 110); g.strokeStyle = '#cfe'; g.beginPath(); g.arc(128, 300, 62, 0, 7); g.stroke(); for (let i = 0; i < 36; i++) { const a = i * 10 * deg; g.beginPath(); g.moveTo(128 + 62 * Math.sin(a), 300 - 62 * Math.cos(a)); g.lineTo(128 + (i % 3 ? 57 : 52) * Math.sin(a), 300 - (i % 3 ? 57 : 52) * Math.cos(a)); g.stroke(); }
  g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(12, 60, 42, 150); g.fillRect(200, 60, 46, 150); T('250', 18, 140, '#fff', 17); T('8500', 203, 140, '#fff', 16); T('HDG', 100, 242, '#0f6'); g.strokeStyle = '#ffd400'; g.lineWidth = 3; g.beginPath(); g.moveTo(85, 165); g.lineTo(112, 165); g.lineTo(118, 173); g.moveTo(171, 165); g.lineTo(144, 165); g.lineTo(138, 173); g.stroke(); g.restore();
  g.save(); g.beginPath(); g.rect(262, 6, 244, 328); g.clip(); g.fillStyle = '#04140a'; g.fillRect(262, 6, 244, 328); for (let i = 0; i < 70; i++) { g.fillStyle = ['#0b3a1c', '#155028', '#4a4a1a', '#5a3a18'][i % 4]; g.beginPath(); g.ellipse(262 + (i * 97) % 244, 6 + (i * 61) % 328, 14 + (i * 13) % 26, 8 + (i * 7) % 18, i, 0, 7); g.fill(); } g.strokeStyle = '#f3f'; g.lineWidth = 2; g.beginPath(); g.moveTo(300, 320); g.lineTo(384, 200); g.lineTo(420, 90); g.lineTo(480, 30); g.stroke(); g.strokeStyle = '#eee'; g.beginPath(); g.arc(384, 220, 80, 0, 7); g.stroke(); T('LSMM', 402, 88, '#7ff'); T('GS 268', 270, 24, '#fff'); g.restore();
  for (let i = 0; i < 6; i++) { const x = 545 + (i % 2) * 110, y = 55 + Math.floor(i / 2) * 78; g.strokeStyle = '#9ab'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 27, 2.3, 7.0); g.stroke(); g.strokeStyle = '#2f6'; g.beginPath(); g.arc(x, y, 27, 2.3, 4.8 + (i % 3) * .5); g.stroke(); T(['TQ', 'ITT', 'NG', 'NP', 'OIL', 'FUEL'][i], x - 12, y + 40, '#9cf', 12); T(['82', '690', '97', '2000', '94', '410'][i], x - 12, y + 5, '#fff', 13); } for (let i = 0; i < 4; i++) T(['HYD 3000', 'CAB 6.2', 'FLAP UP', 'TRIM 0'][i], 530 + (i % 2) * 110, 290 + Math.floor(i / 2) * 20, '#2f6', 12);
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export async function load({ renderer, uniforms, variant = VARIANTS[0] }) {
  if (!LIVERIES[variant]) variant = VARIANTS[0]; const tex = {}, skin = async (v) => (tex[v] ??= await loadTexture(url(`livery_${LIVERIES[v]}.webp`)));
  const [gltf, col, det] = await Promise.all([loadGLBZ(url('pc21.glbz')), skin(variant), loadTexture(url('detail.webp'), { srgb: false, rg: true })]);
  const M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}; group.name = 'pc21'; S.uBounce.value = 1.5; group.add(root);
  const mats = { paint: M.paint(col, det), parts: M.parts(), ...M.crew(), glass: M.glass(), screen: M.screen(screens()) }, glow = {};
  root.traverse((o) => { if (o.name) N[o.name] = o; });
  root.traverse((o) => {
    if (!o.isMesh) return; const m = o.material.name; o.userData.kind = m;
    if (m === 'glow') { const k = o.parent.name, c = k === 'navL' ? 0xff2a12 : k === 'navR' ? 0x18ff50 : 0xfff2dd; o.material = glow[k] = M.glow(c, k.startsWith('nav') ? 5 : k.startsWith('strobe') || k === 'beacon' ? 30 : 9); } else o.material = mats[m];
    if (m === 'glass') o.renderOrder = 4; o.frustumCulled = true;
  });
  const sph = new THREE.Vector3(0, 0, .9), extras = root.userData, lod = new Lod(root);
  // Swiss crews: grey-green overalls, light grey helmet (photograph 08); the Roulettes navy and red (43, 45)
  const CREW = { swiss: { '#222d45': '#5b6152', '#a3121f': '#c9ccca', '#14161b': '#c9ccca', '#d9d9d2': '#c9ccca', '#4d5f49': '#3f4638' } }, crew = ['pilotF', 'pilotR', 'headF', 'headR'].map((k) => N[k]);
  const dress = (v) => { recolour(crew, CREW[LIVERIES[v]] ?? {}); N.pods.visible = LIVERIES[v] === 'raaf'; };
  // propeller disc
  const ax = new THREE.Vector3(...N.prop.userData.axis), dg = new THREE.CircleGeometry(1.194, 72); { const p = dg.attributes.position, u = dg.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / 2.388 + .5, p.getY(i) / 2.388 + .5); }
  dg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(dg.attributes.position.count * 4).fill(1), 4));
  const dm = M.disc(5, [1.105 / 1.194, .02 / 1.194, 1.18 / 1.194, .0145 / 1.194]), disc = new THREE.Mesh(dg, dm); disc.position.copy(N.prop.position); disc.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), ax); disc.renderOrder = 5; root.add(disc);
  const blades = [0, 1, 2, 3, 4].map((i) => N['blade' + i]), self = new SelfShadow(S, 6.4); self.skip.add(disc);

  /** change the paint; resolves when the texture is there */
  async function setVariant(name) { if (!LIVERIES[name]) name = VARIANTS[0]; api.variant = name; const t = await skin(name); mats.paint.uniforms.uMap.value = t; dress(name); }

  const heads = { t: 0, a: 0, b: 0, ta: 0, tb: 0 };                       // the crew look about a little
  const st = { p: 0, r: 0, y: 0, f: 0, ab: 0, sp: 0, np: 0, ang: 0, gear: -1, wheel: 0, t: 0, comp: 0, blur: 0 };
  function gearPose(t) {
    // doors open first, legs swing, belly doors stay open while the gear is down
    const door = sstep(0, .30, t), nose = sstep(.18, .92, t), main = sstep(.12, 1, t), show = t > .001;
    hinge(N.noseDoorL, -N.noseDoorL.userData.open[0] * door); hinge(N.noseDoorR, -N.noseDoorR.userData.open[0] * door);
    hinge(N.noseGear, -N.noseGear.userData.up * (1 - nose)); for (const s of 'LR') hinge(N['gear' + s], N['gear' + s].userData.up * (1 - main)); for (const s of 'LR') N['legDoor' + s] && hinge(N['legDoor' + s], N['legDoor' + s].userData.up * main); for (const s of 'LR') hinge(N['brace' + s], N['brace' + s].userData.up * (1 - main));
    N.noseGear.visible = show; st.gear = t;
  }
  function compress(c) {
    N.noseStrut.position.y = c * .165; if (st.pz == null) st.pz = N.noseStrut.position.z; N.noseStrut.position.z = st.pz + c * .016; for (const s of 'LR') hinge(N['arm' + s], N['arm' + s].userData.comp * c);
  }
  const api = {
    group, flight: PC21_FLIGHT, eye: extras.eyeF, wheels: 1.17,      // pilot's eye (front seat), height of the origin over the ground when parked (m)
    materials: M, nodes: N, extras, variant, lod,
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); thr, gearT (1 = down), flaps, brake 0..1; V m/s; wow = weight on wheels 0..1 */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, thr = 0, gearT = 0, flaps = 0, V = 0, alpha = 0, g = 1, camPos = null, brake = 0, wow = 0, rpm = null, lights = true, blur = null, look = 0 } = {}) {
      st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v);
      e('p', clamp(pitch, -1, 1), .05); e('r', clamp(roll, -1, 1), .05); e('y', clamp(yaw, -1, 1), .06); e('f', clamp(flaps, 0, 1), .8); e('ab', clamp(brake, 0, 1), .25); 
      const up = st.p > 0 ? 23 : 16; hinge(N.elevatorL, -st.p * up * deg); hinge(N.elevatorR, -st.p * up * deg);
      const ail = (v) => -(v > 0 ? 17.5 : 14) * v * deg; hinge(N.aileronL, ail(-st.r)); hinge(N.aileronR, ail(st.r));
      hinge(N.rudder, st.y * 28 * deg); const f = st.f * 34 * deg; hinge(N.flapL, f); hinge(N.flapR, f); hinge(N.airbrake, st.ab * 65.5 * deg);
      hinge(N.stickF, st.p * .16); hinge(N.stickR, st.p * .16); if (N.headF) { heads.t -= dt; if (heads.t < 0) { heads.t = 1.5 + 3 * Math.random(); heads.ta = (Math.random() - .5) * .5; heads.tb = (Math.random() - .5) * .6; } heads.a = follow(heads.a, heads.ta, dt, .35); heads.b = follow(heads.b, heads.tb, dt, .45); const w = Math.sin(st.t * 1.3) * .012; hinge(N.headF, look + heads.a + w + st.r * -.25); hinge(N.headR, look * .6 + heads.b - w + st.r * -.2); }
      if (gearT !== st.gear) gearPose(gearT); compress(wow); if (wow > 0 && gearT > .9) { st.wheel -= V * dt; hinge(N.wheelL, st.wheel / .252); hinge(N.wheelR, st.wheel / .252); hinge(N.noseWheel, st.wheel / .199); }
      // constant-speed propeller: 2000 rpm in flight, about 1200 at ground idle (estimated)
      const want = rpm ?? (thr <= 0 && V < 1 ? 1200 : 2000), rps = e('np', want, 1.2) / 60; st.ang = (st.ang + rps * 2 * Math.PI * dt) % (2 * Math.PI); st.creep = ((st.creep || 0) + dt * 1.1) % (2 * Math.PI); hinge(N.prop, st.ang);
      const b = blur ?? sstep(.35, 1.1, rps * 2 * Math.PI / 60); st.blur = b; for (const q of blades) q.visible = b < .98; disc.visible = b > .02; dm.uniforms.uBlur.value = b; dm.uniforms.uPhase.value = st.creep;
      if (camPos) lod.update(camPos.distanceTo(_v.copy(group.position)));
      const L = lights ? 1 : 0, fl = (o) => { const q = (st.t + o) % 1.2; return q < .05 || (q > .12 && q < .17) ? 1 : 0; };
      const on = { navL: L, navR: L, strobeL: L * fl(0), strobeR: L * fl(0), beacon: L * fl(.6), taxiLightL: L * (gearT > .98), taxiLightR: L * (gearT > .98), landLight: L * (gearT > .98) }; for (const k in glow) glow[k].uniforms.uOn.value = on[k] ?? 0;
      disc.updateMatrixWorld(); dm.uniforms.uCtr.value.copy(disc.matrixWorld);
    },
    selfShadow(r, camera) { self.render(r, camera, group, sph); },
    setVariant, sound: new TurbopropSound(PC21_FLIGHT.sound),
    dispose() { M.dispose(); self.dispose(); for (const t of Object.values(tex)) t.dispose(); det.dispose(); root.traverse((o) => o.geometry?.dispose()); api.sound.stop(); },
  };
  gearPose(0); root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; }); dress(variant); return api;
}
