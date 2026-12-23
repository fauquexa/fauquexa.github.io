// de Havilland D.H.100 Vampire Mk 6 of the Swiss Air Force. Geometry + paint: tools/aircraft/vampire.py, vampire_air.py, vampire_livery.py; sources: vampire.md. Interface: see index.js.
import * as THREE from 'three';
import { AcMaterials, SelfShadow, Lod, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './vampire/acmat.js?v=c1225h';
import { JetSound } from './acsound.js?v=c1225h';
import { dials } from './dials.js?v=c1225h';
import { VAMPIRE_FLIGHT } from './vampire_flight.js?v=c1225h';
const V_ = '1', url = (f) => new URL('./vampire/' + f + '?v=' + V_, import.meta.url).href, deg = Math.PI / 180, _v = new THREE.Vector3(), _e = new THREE.Vector3(), _q = new THREE.Quaternion(), LR = ['L', 'R'];
export const LIVERIES = { 'Silver J-1127': 'silver', 'Target tug J-1081, orange and black': 'tug' };
export const VARIANTS = Object.keys(LIVERIES);

const swap = (m, ...q) => { for (const [a, b] of q) { if (!m.fragmentShader.includes(a)) console.warn('vampire.js: shader text not found:', a); m.fragmentShader = m.fragmentShader.replace(a, b); } return m; };

export async function load({ renderer, uniforms, variant = VARIANTS[0] }) {
  if (!LIVERIES[variant]) variant = VARIANTS[0]; const tex = {}, skin = async (v) => (tex[v] ??= await loadTexture(url(`livery_${LIVERIES[v]}.webp`)));
  const [gltf, col, det] = await Promise.all([loadGLBZ(url('vampire.glbz')), skin(variant), loadTexture(url('detail.webp'), { srgb: false, rg: true })]);
  const F = VAMPIRE_FLIGHT, M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}, dt_ = dials(); group.name = 'vampire'; group.add(root); const extras = root.userData;
  // aluminium paint over wood and light alloy: soft, never like polished metal
  const paint = swap(M.paint(col, det), ['mix(0.42, 0.55, black)', '0.50'], ['n = normalize(n + 0.0125 * far * vec3(w1 + 0.5 * w2, w3, w2 + w3));', /* glsl */`
  float w4 = nse(mu * vec2(1.4, 1.7) + 57.0) - 0.5, bare = smoothstep(0.15, 0.5, flake);
  n = normalize(n + far * (0.009 + 0.012 * bare) * vec3(w1 + 0.5 * w2, w3 + 0.7 * w4, w2 + w3 + 0.8 * w4));
  rough = mix(rough, 0.42 + 0.35 * dirt + 0.05 * (nse(mu * vec2(9.0, 3.0) + 5.0) - 0.5), bare);`]);
  const mats = { paint, parts: M.parts(), ...M.crew(), glass: M.glass([.70, .80, .78, .035]), screen: M.screen(dt_) }, glow = {}; root.traverse((o) => { if (o.name) N[o.name] = o; });
  root.traverse((o) => {
    if (!o.isMesh) return; const m = o.material.name, k = o.parent.name;
    if (m === 'glow') { glow[k] ??= M.glow(k === 'navL' ? 0xff2a12 : k === 'navR' ? 0x18ff50 : k === 'beacon' ? 0xff3018 : 0xfff2dd, k.startsWith('nav') ? 5 : k === 'beacon' ? 24 : 11); o.material = glow[k]; } else o.material = mats[m];
    if (m === 'glass') o.renderOrder = 4;
  });
  const sph = new THREE.Vector3(0, .0, 1.1), lod = new Lod(root), self = new SelfShadow(S, 7.4);
  async function setVariant(name) { if (!LIVERIES[name]) name = VARIANTS[0]; api.variant = name; mats.paint.uniforms.uMap.value = await skin(name); }
  const st = { p: 0, r: 0, y: 0, f: 0, n1: null, gear: -1, wheel: 0, t: 0, hy: 0 }, look = { a: 0, to: 0, t: 1 };
  /** retraction jack: turns towards its eye on the leg, the rod slides to the distance */
  function jack(s, a) {
    const g = N['gear' + s], n = N['jack' + s], to = n.userData.to, L = Math.hypot(to[0], to[1]), q = _q.setFromAxisAngle(_v.fromArray(g.userData.axis), a), e = _e.fromArray(to).add(n.position).sub(g.position).applyQuaternion(q).add(g.position).sub(n.position), l = Math.hypot(e.x, e.y);
    hinge(n, Math.atan2(to[0] * e.y - to[1] * e.x, to[0] * e.x + to[1] * e.y)); N['rod' + s].position.set(to[0] / L * (l - L), to[1] / L * (l - L), 0);
  }
  /** doors first, then the legs, port a little ahead of starboard */
  function gearPose(t) {
    const d = sstep(0, .30, t); for (const k of ['noseDoor', 'wheelDoorL', 'wheelDoorR']) hinge(N[k], N[k].userData.open * d);
    hinge(N.noseGear, N.noseGear.userData.up * (1 - sstep(.16, .84, t))); { const out = t > .001; N.noseGear.visible = out; N.covers.visible = !out; for (const k of ['gearL', 'gearR', 'jackL', 'jackR']) N[k].visible = out; } LR.forEach((s, i) => { const a = N['gear' + s].userData.up * (1 - (i ? sstep(.24, 1, t) : sstep(.18, .94, t))); hinge(N['gear' + s], a); jack(s, a); }); st.gear = t;
  }
  const api = {
    group, flight: F, materials: M, nodes: N, extras, variant, lod, eye: extras.eye, wheels: 0, parkedPitch: 0,
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); thr, gearT (1 = down), flaps 0..1; V m/s; wow = weight on wheels 0..1; look: pilot's head, + = right (radians) */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, thr = 0, gearT = 0, flaps = 0, V = 0, camPos = null, wow = 0, n1 = null, rpm = null, lights = true, look: lk = null } = {}) {
      st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v), D = F.deflection; e('p', clamp(pitch, -1, 1), .07); e('r', clamp(roll, -1, 1), .06); e('y', clamp(yaw, -1, 1), .09); e('f', clamp(flaps, 0, 1), 1.1);
      const el = -st.p * (st.p > 0 ? D.elevatorUp : D.elevatorDown) * deg, ail = (v) => (v > 0 ? -D.aileronUp : -D.aileronDown) * v * deg; hinge(N.elevator, el); hinge(N.rudderL, st.y * D.rudder * deg); hinge(N.rudderR, st.y * D.rudder * deg); hinge(N.aileronL, ail(-st.r)); hinge(N.aileronR, ail(st.r));
      for (const s of LR) for (const k of ['flapI', 'flapO']) hinge(N[k + s], st.f * N[k + s].userData.max);
      hinge(N.stick, st.p * .16); hinge(N.throttle, .28 - .56 * clamp(thr, 0, 1)); look.t -= dt; if (look.t < 0) { look.t = 2 + 4 * Math.random(); look.to = (Math.random() - .5) * .6; } look.a = follow(look.a, look.to, dt, .4); e('hy', lk != null ? clamp(-lk, -.55, .55) : clamp(look.a - st.r * .15, -.5, .5), .16); hinge(N.headF, st.hy);
      if (gearT !== st.gear) gearPose(gearT); hinge(N.noseArm, -N.noseArm.userData.comp * (1 - clamp(wow, 0, 1))); if (wow > 0 && gearT > .9) { st.wheel = (st.wheel - V * dt) % 1e4; hinge(N.wheelL, st.wheel / .300); hinge(N.wheelR, st.wheel / .300); hinge(N.noseWheel, st.wheel / .215); }
      const I = F.sound.idle, want = n1 ?? (rpm === 0 ? 0 : I + (1 - I) * Math.sqrt(clamp(thr, 0, 1))); st.n1 = st.n1 == null ? want : follow(st.n1, want, dt, want > st.n1 ? 2.6 - 1.4 * st.n1 : 1.6); api.n1 = st.n1;
      if (camPos) lod.update(camPos.distanceTo(_v.setFromMatrixPosition(group.matrixWorld)));
      const L = lights ? 1 : 0, dn = gearT > .98 ? L : 0, on = { navL: L, navR: L, navT: L, beacon: L * (st.t % 1.2 < .12 ? 1 : 0), landLight: dn }; for (const k in glow) glow[k].uniforms.uOn.value = on[k] ?? 0;
    },
    selfShadow(r, camera) { self.render(r, camera, group, sph); }, setVariant, sound: null,
    dispose() { M.dispose(); self.dispose(); for (const t of Object.values(tex)) t.dispose(); det.dispose(); dt_.dispose(); root.traverse((o) => o.geometry?.dispose()); api.sound.stop(); },
  };
  { const G = extras.ground, a = G.nose, b = G.main, cg = extras.cg, p = Math.atan2(b[0] - a[0], b[1] - a[1]); api.parkedPitch = api.groundPitch = p; api.wheels = -((b[0] - cg[1]) * Math.cos(p) - (b[1] - cg[2]) * Math.sin(p)); }
  const js = new JetSound(F.sound), up = js.update.bind(js); js.update = (o = {}) => up({ n1: st.n1, ...o }); api.sound = js;
  gearPose(0); root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; }); return api;
}
