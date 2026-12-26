// Boeing B-17G 42-32073 'QJ-D', landed at Dübendorf on 13 April 1944, repaired and flown by the Swiss Air Force. Geometry + paint:
// tools/aircraft/b17.py, b17_air.py, b17_livery.py; evidence, sources and guesses: b17.md. Interface: see index.js.
import * as THREE from 'three';
import { boardCrew } from './crew.js?v=c1227f';
import { AcMaterials, SelfShadow, Lod, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './b17/acmat.js?v=c1227f';
import { dials } from './dials.js?v=c1227f';
import { FourRadials } from './b17_sound.js?v=c1227f';
import { B17_FLIGHT } from './b17_flight.js?v=c1227f';
const V_ = '1', url = (f) => new URL('./b17/' + f + '?v=' + V_, import.meta.url).href, deg = Math.PI / 180, _v = new THREE.Vector3();
/** paint schemes: one colour texture each (tools/aircraft/b17_livery.py) */
export const LIVERIES = { 'Swiss Air Force, 1944': 'swiss', 'As landed, April 1944': 'us' };
export const VARIANTS = Object.keys(LIVERIES);
const pitchOf = ({ ground: { nose: a, main: b } }) => Math.atan2(b[0] - a[0], b[1] - a[1]), parked = (e) => { const p = pitchOf(e), b = e.ground.main; return -((b[0] - e.cg[1]) * Math.cos(p) - (b[1] - e.cg[2]) * Math.sin(p)); };
const swap = (m, ...q) => { for (const [a, b] of q) { if (!m.fragmentShader.includes(a)) console.warn('b17.js: shader text not found:', a); m.fragmentShader = m.fragmentShader.replace(a, b); } return m; };

export async function load({ renderer, uniforms, variant = VARIANTS[0], seed }) {
  if (!LIVERIES[variant]) variant = VARIANTS[0]; const tex = {}, skin = async (v) => (tex[v] ??= await loadTexture(url(`livery_${LIVERIES[v]}.webp`)));
  const [gltf, col, det] = await Promise.all([loadGLBZ(url('b17.glbz')), skin(variant), loadTexture(url('detail.webp'), { srgb: false, rg: true })]);
  const M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}; group.name = 'b17'; group.add(root); const dt_ = dials();
  const paint = swap(M.paint(col, det), ['mix(0.42, 0.55, black)', 'mix(0.66 - 0.22 * flake, 0.60, black)'], ['#define COAT', '#define FLAT_PAINT']);     // flat wartime paint and bare aluminium, no clear coat
  const face = swap(M.screen(dt_), ['lit(n, V, vec3(0.012), 0.12, 0.0, vC.a, uJetSh * selfSh(n)) + texture2D(uScr, vec2(vUv.x, vUv.y)).rgb * 0.55 * uOn', 'lit(n, V, texture2D(uScr, vUv).rgb * 0.8, 0.10, 0.0, vC.a, uJetSh * selfSh(n))']);
  const mats = { paint, parts: M.parts(), ...M.crew(), glass: M.glass([0.76, 0.80, 0.77, 0.05]), screen: face }, glow = {};
  root.traverse((o) => { if (o.name) N[o.name] = o; });
  root.traverse((o) => {
    if (!o.isMesh) return; const m = o.material.name; o.userData.kind = m;
    if (m === 'glow') { const k = o.parent.name; o.material = glow[k] = M.glow(k === 'navL' ? 0xff2a12 : k === 'navR' ? 0x18ff50 : 0xfff2dd, 4); } else o.material = mats[m];
    if (m === 'glass') o.renderOrder = 4; o.frustumCulled = true;
  });
  const F = B17_FLIGHT, R = F.prop.diameter / 2, sph = new THREE.Vector3(0, 0, 4.8), extras = root.userData, lod = new Lod(root, { mid: 100, far: 650, inside: 45 }), self = new SelfShadow(S, 16.8);
  // propeller discs; each engine turns a little faster or slower than its neighbour
  const dg = new THREE.CircleGeometry(R, 80); { const p = dg.attributes.position, u = dg.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / R / 2 + .5, p.getY(i) / R / 2 + .5); }
  dg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(dg.attributes.position.count * 4).fill(1), 4));
  const props = [0, 1, 2, 3].map((i) => { const m = swap(M.disc(3, [1.712 / R, .053 / R, 5, .01]), ['R = 1.194', `R = ${R.toFixed(3)}`]), d = new THREE.Mesh(dg, m); d.position.copy(N['prop' + i].position); d.renderOrder = 5; root.add(d); self.skip.add(d); return { m, d, hub: N['prop' + i], blades: N['blades' + i], a: i * 1.7 + .3, k: [1.0040, .9985, 1, .9952][i] }; });
  const slide = Object.fromEntries([...'LR'].map((s) => [s, { p: N['slide' + s].position.clone(), a: new THREE.Vector3(...N['slide' + s].userData.axis) }]));

  /** change the paint; resolves when the texture is there */
  async function setVariant(name) { if (!LIVERIES[name]) name = VARIANTS[0]; api.variant = name; mats.paint.uniforms.uMap.value = await skin(name); }
  const heads = { F: { t: 0, a: 0, ta: 0 }, R: { t: 1, a: 0, ta: 0 } }, st = { p: 0, r: 0, y: 0, f: 0, np: 0, gear: -1, wheel: 0, t: 0 };
  // the wheels swing forward and up; the telescopic drag strut (front pivot fixed, rear end on the leg) is aimed from its two ends
  const { pivot: [py, pz], front: [fy, fz], joint: [jy, jz] } = extras.drag, ang0 = Math.atan2(jz - fz, jy - fy);
  function gearPose(t) {
    for (const s of 'LR') { const g = N['gear' + s], th = g.userData.up * (1 - sstep(s === 'L' ? 0 : .06, s === 'L' ? .94 : 1, t)), c = Math.cos(th), n = Math.sin(th), y = py + (jy - py) * c - (jz - pz) * n, z = pz + (jy - py) * n + (jz - pz) * c, a = Math.atan2(z - fz, y - fy) - ang0; hinge(g, th); hinge(N['dragA' + s], a); hinge(N['dragB' + s], a - th); }
    hinge(N.tailLeg, N.tailLeg.userData.up * (1 - sstep(0, .8, t))); st.gear = t;
  }
  // the model stands with the springs pressed in; in the air the legs come out, in the wells they are pulled in again
  function legs(w, t) { for (const s of 'LR') N['slide' + s].position.copy(slide[s].p).addScaledVector(slide[s].a, -N['slide' + s].userData.slide * (1 - w) * sstep(.05, .5, t)); }
  const api = {
    group, flight: F, materials: M, nodes: N, extras, variant, lod,
    /** eye of the pilot in the left seat (own frame), and height of the origin above the ground when parked on three wheels */
    eye: [extras.eyeF[0], extras.eyeF[1], extras.eyeF[2]], wheels: parked(extras), parkedPitch: pitchOf(extras),
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); thr, gearT (1 = down), flaps 0..1; V m/s; wow = weight on wheels 0..1 */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, thr = 0, gearT = 0, flaps = 0, V = 0, camPos = null, wow = 0, rpm = null, lights = true, blur = null, look = 0 } = {}) {
      st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v); e('p', clamp(pitch, -1, 1), .12); e('r', clamp(roll, -1, 1), .12); e('y', clamp(yaw, -1, 1), .14); e('f', clamp(flaps, 0, 1), 2.5);
      const D = F.deflection, el = -st.p * (st.p > 0 ? D.elevatorUp : D.elevatorDown) * deg, ail = (v) => -(v > 0 ? D.aileronUp : D.aileronDown) * v * deg; hinge(N.elevatorL, el); hinge(N.elevatorR, el); hinge(N.aileronL, ail(-st.r)); hinge(N.aileronR, ail(st.r)); hinge(N.rudder, st.y * D.rudder * deg); for (const s of 'LR') hinge(N['flap' + s], st.f * N['flap' + s].userData.max);
      for (const s of 'FR') { hinge(N['stick' + s], st.p * .14); hinge(N['yoke' + s], -st.r * 1.1); const h = heads[s]; h.t -= dt; if (h.t < 0) { h.t = 1.5 + 3 * Math.random(); h.ta = (Math.random() - .5) * .6; } h.a = follow(h.a, h.ta, dt, .35); hinge(N['head' + s], look + h.a - st.r * .2); }
      if (gearT !== st.gear) gearPose(gearT); legs(clamp(wow, 0, 1), gearT); if (wow > 0 && gearT > .9) { st.wheel -= V * dt; hinge(N.wheelL, st.wheel / .698); hinge(N.wheelR, st.wheel / .698); hinge(N.tailWheel, st.wheel / .33); }
      const want = rpm ?? (thr <= 0 && V < 1 ? F.prop.groundIdle : 850 + 556 * clamp(thr, 0, 1)), w = e('np', want, 1.3) / 60 * 2 * Math.PI, b = blur ?? sstep(.25, .9, w / 60 * 1.5); st.creep = ((st.creep || 0) + dt * 1.1) % (2 * Math.PI);
      for (const q of props) { q.a = (q.a + w * q.k * dt) % (2 * Math.PI); hinge(q.hub, q.a); q.blades.visible = b < .98; q.d.visible = b > .02; q.m.uniforms.uBlur.value = b; q.m.uniforms.uPhase.value = st.creep * q.k + q.a * .02; }
      if (camPos) lod.update(camPos.distanceTo(_v.copy(group.position)));
      const L = lights ? 1 : 0, on = { navL: L, navR: L, navT: L, landL: L * sstep(.9, 1, gearT), landR: L * sstep(.9, 1, gearT) }; for (const k in glow) glow[k].uniforms.uOn.value = on[k] ?? 0;
      for (const q of props) { q.d.updateMatrixWorld(); q.m.uniforms.uCtr.value.copy(q.d.matrixWorld); }
    },
    selfShadow(r, camera) { self.render(r, camera, group, sph); },
    setVariant, sound: new FourRadials(F.sound),
    dispose() { api.crew?.dispose(); M.dispose(); self.dispose(); for (const t of Object.values(tex)) t.dispose(); det.dispose(); dt_.dispose(); root.traverse((o) => o.geometry?.dispose()); api.sound.stop(); },
  };
  gearPose(0); api.crew = await boardCrew({ root, materials: mats, lod, seed, seats: [{ body: 'pilotF', head: 'headF', gear: ['headset', 'cap'] }, { body: 'pilotR', head: 'headR', gear: ['headset', 'cap'] }] }); root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; }); return api;
}
