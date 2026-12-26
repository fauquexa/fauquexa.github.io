// Douglas DC-3 of Swissair, HB-IRN. Geometry + paint: tools/aircraft/dc3.py, dc3_air.py, dc3_livery.py; evidence, sources and guesses: dc3.md.
// Interface: see index.js.
import * as THREE from 'three';
import { boardCrew } from './crew.js?v=c1227f';
import { AcMaterials, SelfShadow, Lod, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './dc3/acmat.js?v=c1227f';
import { dials } from './dials.js?v=c1227f';
import { TwoRadials } from './dc3_sound.js?v=c1227f';
import { DC3_FLIGHT } from './dc3_flight.js?v=c1227f';
const V_ = '4', url = (f) => new URL('./dc3/' + f + '?v=' + V_, import.meta.url).href, deg = Math.PI / 180, _v = new THREE.Vector3();
/** paint schemes: two colour textures each (tools/aircraft/dc3_livery.py) */
export const LIVERIES = { 'Swissair, polished metal': 'polished', 'Swissair, white and red': 'white' };
export const VARIANTS = Object.keys(LIVERIES);
const pitchOf = ({ ground: { nose: a, main: b } }) => Math.atan2(b[0] - a[0], b[1] - a[1]), parked = (e) => { const p = pitchOf(e), b = e.ground.main; return -((b[0] - e.cg[1]) * Math.cos(p) - (b[1] - e.cg[2]) * Math.sin(p)); };
const swap = (m, ...q) => { for (const [a, b] of q) { if (!m.fragmentShader.includes(a)) console.warn('dc3.js: shader text not found:', a); m.fragmentShader = m.fragmentShader.replace(a, b); } return m; };

/** panes: dark with a clear reflection of the sky from outside, clear from the seats */
const darkGlass = (m) => swap(m, ['uTint.a / max(nv, 0.22)', '(inside ? uTint.a : 0.18) / max(nv, 0.22) + (inside ? 0.0 : 0.40)'], ['* F * (inside ? 0.45 : 1.0)', '* F * (inside ? 0.45 : 1.9)'], ['uAmbient) * uTint.a', 'uAmbient) * uTint.a * (inside ? 1.0 : 0.08)']);
export async function load({ renderer, uniforms, variant = VARIANTS[0], seed }) {
  if (!LIVERIES[variant]) variant = VARIANTS[0]; const tex = {}, skin = async (v) => (tex[v] ??= await Promise.all(['', 'body_'].map((q) => loadTexture(url(`livery_${q}${LIVERIES[v]}.webp`)))));
  const [gltf, col, det, detB] = await Promise.all([loadGLBZ(url('dc3.glbz')), skin(variant), loadTexture(url('detail.webp'), { srgb: false, rg: true }), loadTexture(url('detail_body.webp'), { srgb: false, rg: true })]);
  const M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}; group.name = 'dc3'; group.add(root); const dt_ = dials();
  const paint = M.paint(col[0], det), deck = M.paint(col[1], detB);
  const face = swap(M.screen(dt_), ['lit(n, V, vec3(0.012), 0.12, 0.0, vC.a, uJetSh * selfSh(n)) + texture2D(uScr, vec2(vUv.x, vUv.y)).rgb * 0.55 * uOn', 'lit(n, V, texture2D(uScr, vUv).rgb * 0.8, 0.10, 0.0, vC.a, uJetSh * selfSh(n))']);
  const mats = { paint, deck, parts: M.parts(), inner: M.parts(2.6), ...M.crew(2.2), glass: darkGlass(M.glass([0.55, 0.61, 0.60, 0.12])), screen: face }, glow = {};
  root.traverse((o) => { if (o.name) N[o.name] = o; });
  root.traverse((o) => {
    if (!o.isMesh) return; const m = o.material.name; o.userData.kind = m;
    if (m === 'glow') { const k = o.parent.name; o.material = glow[k] = M.glow(k === 'navL' ? 0xff2a12 : k === 'navR' ? 0x18ff50 : k === 'beacon' ? 0xff2010 : 0xfff2dd, 4); } else o.material = mats[m === 'parts' && /^(cabin|seat|stick|yoke)/.test(o.parent.name + o.name) ? 'inner' : m];
    if (m === 'glass') o.renderOrder = 4; o.frustumCulled = true;
  });
  const F = DC3_FLIGHT, R = F.prop.diameter / 2, sph = new THREE.Vector3(0, 0, 3.2), extras = root.userData, lod = new Lod(root, { mid: 110, far: 560, inside: 45 }), self = new SelfShadow(S, 16.2, 4096);
  // propeller discs; each engine turns a little faster or slower than its neighbour
  const dg = new THREE.CircleGeometry(R, 80); { const p = dg.attributes.position, u = dg.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / R / 2 + .5, p.getY(i) / R / 2 + .5); }
  dg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(dg.attributes.position.count * 4).fill(1), 4));
  const props = [0, 1].map((i) => { const m = swap(M.disc(3, [1.70 / R, .052 / R, 5, .01]), ['R = 1.194', `R = ${R.toFixed(3)}`]), d = new THREE.Mesh(dg, m); d.position.copy(N['prop' + i].position); d.renderOrder = 5; root.add(d); self.skip.add(d); return { m, d, hub: N['prop' + i], blades: N['blades' + i], a: i * 1.7 + .3, k: [1.0032, .9990][i] }; });
  const slide = Object.fromEntries([...'LR'].map((s) => [s, { p: N['slide' + s].position.clone(), a: new THREE.Vector3(...N['slide' + s].userData.axis) }]));

  /** the housing of the direction finder under the nose belongs to the white aircraft of the 1950s only */
  const finder = (v) => { if (N.finder) N.finder.visible = LIVERIES[v] === 'white'; }; finder(variant);
  /** change the paint; resolves when the texture is there */
  async function setVariant(name) { if (!LIVERIES[name]) name = VARIANTS[0]; api.variant = name; finder(name); [mats.paint.uniforms.uMap.value, mats.deck.uniforms.uMap.value] = await skin(name); }
  const heads = { F: { t: 0, a: 0, ta: 0 }, R: { t: 1, a: 0, ta: 0 } }, st = { p: 0, r: 0, y: 0, f: 0, np: 0, gear: -1, wheel: 0, t: 0 };
  // upper frame and lower leg fold at the knee, the wheel comes up between them and stays half outside; the brace at the rear follows the leg
  const { u: gu, k: gk, j: gj, q: gq } = extras.gear, turn = ([y, z], [oy, oz], t) => { const c = Math.cos(t), s = Math.sin(t); y -= oy; z -= oz; return [oy + y * c - z * s, oz + y * s + z * c]; }, a0 = Math.atan2(gj[1] - gq[1], gj[0] - gq[0]);
  function gearPose(t) {
    for (const s of 'LR') { const g = N['gear' + s], l = N['leg' + s], k = 1 - sstep(s === 'L' ? 0 : .08, s === 'L' ? .92 : 1, t), t1 = g.userData.up * k, t2 = l.userData.up * k, j = turn(turn(gj, gk, t2), gu, t1); hinge(g, t1); hinge(l, t2); let a = Math.atan2(j[1] - gq[1], j[0] - gq[0]) - a0; if (a > Math.PI) a -= 2 * Math.PI; if (a < -Math.PI) a += 2 * Math.PI; hinge(N['brace' + s], a); }
    st.gear = t;
  }
  // the model stands with the springs pressed in; in the air the legs come out, in the wells they are pulled in again
  function legs(w, t) { for (const s of 'LR') N['slide' + s].position.copy(slide[s].p).addScaledVector(slide[s].a, -N['slide' + s].userData.slide * (1 - w) * sstep(.6, 1, t)); hinge(N.tailLeg, -N.tailLeg.userData.up * (1 - w)); }
  const api = {
    group, flight: F, materials: M, nodes: N, extras, variant, lod,
    /** eye of the pilot in the left seat (own frame), and height of the origin above the ground when parked on three wheels */
    eye: [extras.eyeF[0], extras.eyeF[1], extras.eyeF[2]], get propRpm() { return st.np; }, wheels: parked(extras), parkedPitch: pitchOf(extras),
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); thr, gearT (1 = down), flaps 0..1; V m/s; wow = weight on wheels 0..1 */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, thr = 0, gearT = 0, flaps = 0, V = 0, camPos = null, wow = 0, rpm = null, lights = true, blur = null, look = 0 } = {}) {
      st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v); e('p', clamp(pitch, -1, 1), .12); e('r', clamp(roll, -1, 1), .12); e('y', clamp(yaw, -1, 1), .14); e('f', clamp(flaps, 0, 1), 2.5);
      const D = F.deflection, el = -st.p * (st.p > 0 ? D.elevatorUp : D.elevatorDown) * deg, ail = (v) => -(v > 0 ? D.aileronUp : D.aileronDown) * v * deg; hinge(N.elevatorL, el); hinge(N.elevatorR, el); hinge(N.aileronL, ail(-st.r)); hinge(N.aileronR, ail(st.r)); hinge(N.rudder, st.y * D.rudder * deg); for (const s of 'LR') hinge(N['flap' + s], st.f * N['flap' + s].userData.max);
      for (const s of 'FR') { hinge(N['stick' + s], st.p * .12); hinge(N['yoke' + s], -st.r * 1.1); const h = heads[s]; h.t -= dt; if (h.t < 0) { h.t = 1.5 + 3 * Math.random(); h.ta = (Math.random() - .5) * .6; } h.a = follow(h.a, h.ta, dt, .35); hinge(N['head' + s], look + h.a - st.r * .2); }
      if (gearT !== st.gear) gearPose(gearT); legs(clamp(wow, 0, 1), gearT); if (wow > 0 && gearT > .9) { st.wheel -= V * dt; hinge(N.wheelL, st.wheel / .57); hinge(N.wheelR, st.wheel / .57); hinge(N.tailWheel, st.wheel / .265); }
      const want = rpm ?? (thr <= 0 && V < 1 ? (wow > .5 ? 0 : F.prop.groundIdle) : 780 + 739 * clamp(thr, 0, 1)), w = e('np', want, want ? 1.3 : 2.2) / 60 * 2 * Math.PI, b = blur ?? sstep(.25, .9, w / 60 * 1.5); st.creep = ((st.creep || 0) + dt * 1.1) % (2 * Math.PI);
      for (const q of props) { q.a = (q.a + w * q.k * dt) % (2 * Math.PI); hinge(q.hub, q.a); q.blades.visible = b < .98; q.d.visible = b > .02; q.m.uniforms.uBlur.value = b; q.m.uniforms.uPhase.value = st.creep * q.k + q.a * .02; }
      if (camPos) lod.update(camPos.distanceTo(_v.copy(group.position)));
      const L = lights ? 1 : 0, on = { navL: L, navR: L, navT: L, beacon: L * (Math.sin(st.t * 5.2) > .35 ? 1 : 0), landL: L * sstep(.9, 1, gearT), landR: L * sstep(.9, 1, gearT) }; for (const k in glow) glow[k].uniforms.uOn.value = on[k] ?? 0;
      for (const q of props) { q.d.updateMatrixWorld(); q.m.uniforms.uCtr.value.copy(q.d.matrixWorld); }
    },
    selfShadow(r, camera) { self.render(r, camera, group, sph); },
    setVariant, sound: new TwoRadials(F.sound),
    dispose() { api.crew?.dispose(); M.dispose(); self.dispose(); for (const t of Object.values(tex).flat()) t.dispose(); det.dispose(); detB.dispose(); dt_.dispose(); root.traverse((o) => o.geometry?.dispose()); api.sound.stop(); },
  };
  gearPose(0); api.crew = await boardCrew({ root, materials: mats, lod, seed, seats: [{ body: 'pilotF', head: 'headF', gear: ['headset', 'cap'] }, { body: 'pilotR', head: 'headR', gear: ['headset', 'cap'] }] }); root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; }); return api;
}
