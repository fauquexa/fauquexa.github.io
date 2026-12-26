// SAAC-23, the business jet that the Swiss American Aviation Corporation designed at Altenrhein (never finished there; it became the Learjet 23).
// Geometry + paint: tools/aircraft/saac23.py, saac23_air.py, saac23_livery.py; sources: saac23.md. Interface: see index.js.
import * as THREE from 'three';
import { AcMaterials, SelfShadow, Lod, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './acmat.js?v=c1227d';
import { boardCrew } from './crew.js?v=c1227d';
import { JetSound } from './acsound.js?v=c1227d';
import { dials } from './dials.js?v=c1227d';
import { SAAC23_FLIGHT } from './saac23_flight.js?v=c1227d';

const V_ = '1', url = (f) => new URL('./saac23/' + f + '?v=' + V_, import.meta.url).href;
const deg = Math.PI / 180, _v = new THREE.Vector3();
export const LIVERIES = { 'Company painting, blue and red': 'painting', 'Company model N63L': 'model' };
export const VARIANTS = Object.keys(LIVERIES);
const swap = (m, ...q) => { for (const [a, b] of q) { if (!m.fragmentShader.includes(a)) console.warn('saac23.js: shader text not found:', a); m.fragmentShader = m.fragmentShader.replace(a, b); } return m; };

export async function load({ renderer, uniforms, variant = VARIANTS[0], seed }) {
  if (!LIVERIES[variant]) variant = VARIANTS[0]; const tex = {}, skin = async (v) => (tex[v] ??= await loadTexture(url(`livery_${LIVERIES[v]}.webp`)));
  const [gltf, col, det] = await Promise.all([loadGLBZ(url('saac23.glbz')), skin(variant), loadTexture(url('detail.webp'), { srgb: false, rg: true })]);
  const M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}; group.name = 'saac23'; const dt_ = dials(); S.uBounce.value = 1.5; group.add(root);
  const mats = { paint: M.paint(col, det), parts: M.parts(), inner: M.parts(1.7), ...M.crew(1.5), glass: M.glass(), screen: swap(M.screen(dt_), ['lit(n, V, vec3(0.012), 0.12, 0.0, vC.a, uJetSh * selfSh(n)) + texture2D(uScr, vec2(vUv.x, vUv.y)).rgb * 0.55 * uOn', 'lit(n, V, texture2D(uScr, vUv).rgb * 1.3 + 0.004, 0.10, 0.0, vC.a, uJetSh * selfSh(n)) + texture2D(uScr, vUv).rgb * 0.10']) }, glow = {}; root.traverse((o) => { if (o.name) N[o.name] = o; });
  root.traverse((o) => {
    if (!o.isMesh) return; const m = o.material.name;
    if (m === 'glow') { const k = o.parent.name; glow[k] ??= M.glow(k === 'navL' ? 0xff2a12 : k === 'navR' ? 0x18ff50 : k === 'beacon' ? 0xff3018 : 0xfff2dd, k.startsWith('nav') ? 5 : k === 'beacon' ? 22 : 11); o.material = glow[k]; } else o.material = m === 'parts' && (o.parent.userData.inside || o.userData.inside) ? mats.inner : mats[m];
    if (m === 'glass') o.renderOrder = 4;
  });
  const sph = new THREE.Vector3(0, .6, .2), extras = root.userData, lod = new Lod(root); const self = new SelfShadow(S, 7.6), LR = ['L', 'R'];
  async function setVariant(name) { if (!LIVERIES[name]) name = VARIANTS[0]; api.variant = name; mats.paint.uniforms.uMap.value = await skin(name); }
  const st = { p: 0, r: 0, y: 0, f: 0, ab: 0, n1: null, ang: 0, gear: -1, wheel: 0, t: 0 }, look = LR.map(() => ({ a: 0, to: 0, t: 1 })), base = {}; for (const k of ['flapL', 'flapR', 'noseStrut', 'strutL', 'strutR']) base[k] = N[k].position.clone(); const slide = (k, d) => { N[k].position.copy(base[k]).addScaledVector(_v.set(...N[k].userData.axis), -d); };
  /** the wheel doors in the belly open only while the leg travels; the long nose door stays open with the leg down */
  function gearPose(t) {
    const open = sstep(0, .20, t), shut = open * (1 - sstep(.82, 1, t)); hinge(N.noseDoor, N.noseDoor.userData.open * open); for (const s of LR) hinge(N['mainDoor' + s], N['mainDoor' + s].userData.open * shut);
    hinge(N.noseGear, N.noseGear.userData.up * (1 - sstep(.16, .82, t))); hinge(N.gearL, N.gearL.userData.up * (1 - sstep(.16, .78, t))); hinge(N.gearR, N.gearR.userData.up * (1 - sstep(.18, .82, t))); st.gear = t;
  }
  const api = {
    group, flight: SAAC23_FLIGHT, eye: extras.eyeL, wheels: extras.cg[1] - extras.ground.main[0], materials: M, nodes: N, extras, variant, lod,
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); thr, gearT (1 = down), flaps (1 = 33 degrees), brake 0..1; V m/s; wow = weight on wheels 0..1 */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, thr = 0, gearT = 0, flaps = 0, V = 0, camPos = null, brake = 0, wow = 0, n1 = null, rpm = null, lights = true, look: lk = 0 } = {}) {
      st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v); e('p', clamp(pitch, -1, 1), .08); e('r', clamp(roll, -1, 1), .08); e('y', clamp(yaw, -1, 1), .09); e('f', clamp(flaps, 0, 1), 1.4); e('ab', clamp(brake, 0, 1), .3);
      const D = SAAC23_FLIGHT.deflection, el = -st.p * (st.p > 0 ? D.elevatorUp : D.elevatorDown) * deg; hinge(N.elevatorL, el); hinge(N.elevatorR, el); hinge(N.rudder, st.y * D.rudder * deg);
      const ail = (v) => (v > 0 ? -D.aileronUp : -D.aileronDown) * v * deg; hinge(N.aileronR, ail(st.r)); hinge(N.aileronL, ail(-st.r));
      for (const s of LR) { hinge(N['flap' + s], st.f * D.flaps[2] * deg); N['flap' + s].position.copy(base['flap' + s]); N['flap' + s].position.z += .05 * Math.min(st.f * 2, 1); hinge(N['spoiler' + s], -st.ab * D.airbrake * deg); }
      LR.forEach((s, i) => { hinge(N['yoke' + s], -st.r * 55 * deg); hinge(N['lever' + s], .06 - .26 * clamp(thr, 0, 1)); const h = look[i]; h.t -= dt; if (h.t < 0) { h.t = 2 + 4 * Math.random(); h.to = (Math.random() - .5) * .7; } h.a = follow(h.a, h.to, dt, .4); hinge(N['head' + s], (i ? .6 : 1) * lk + h.a - st.r * .15); });
      if (gearT !== st.gear) gearPose(gearT); slide('noseStrut', .05 * wow); slide('strutL', .075 * wow); slide('strutR', .075 * wow);
      if (wow > 0 && gearT > .9) { st.wheel -= V * dt; hinge(N.wheelL, st.wheel / .205); hinge(N.wheelR, st.wheel / .205); hinge(N.noseWheel, st.wheel / .200); }
      // fan speed: slow to spool up from idle, windmilling when shut down (rpm = 0)
      const want = n1 ?? (rpm === 0 ? 0 : SAAC23_FLIGHT.sound.idle + (1 - SAAC23_FLIGHT.sound.idle) * Math.sqrt(clamp(thr, 0, 1))); st.n1 = st.n1 == null ? want : follow(st.n1, want, dt, want > st.n1 ? 1.5 - .7 * st.n1 : 1.3); api.n1 = st.n1; st.ang = (st.ang + Math.min(st.n1 * 1727 * dt, st.n1 * 7)) % (2 * Math.PI); hinge(N.fanL, st.ang); hinge(N.fanR, st.ang * 1.0 + .13);
      if (camPos) lod.update(camPos.distanceTo(_v.copy(group.position)));
      const L = lights ? 1 : 0, dn = gearT > .98 ? L : 0, on = { navL: L, navR: L, navT: L, beacon: L * (Math.sin(st.t * 7) > .6 ? 1 : 0), taxiLight: dn, landLightL: dn, landLightR: dn }; for (const k in glow) glow[k].uniforms.uOn.value = on[k] ?? 0;
    },
    selfShadow(r, camera) { self.render(r, camera, group, sph); }, setVariant, sound: null,
    dispose() { M.dispose(); self.dispose(); for (const t of Object.values(tex)) t.dispose(); det.dispose(); dt_.dispose(); root.traverse((o) => o.geometry?.dispose()); api.sound.stop(); },
  };
  const js = new JetSound(SAAC23_FLIGHT.sound), up = js.update.bind(js); js.update = (o = {}) => up({ n1: st.n1, ...o }); api.sound = js;
  gearPose(0); root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; });
  api.crew = await boardCrew({ root, materials: { ...mats, parts: mats.inner }, lod, seed, seats: LR.map((k) => ({ body: 'pilot' + k, head: 'head' + k, gear: 'headset', shades: .5 })) });      // other people on every flight: api.crew.change()
  return api;
}
