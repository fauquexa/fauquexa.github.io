// Junkers Ju 52/3m g4e A-701 of the Swiss Air Force. Geometry + paint: tools/aircraft/ju52.py, ju52_air.py, ju52_livery.py; evidence, sources and guesses: ju52.md.
// Interface: see index.js.
import * as THREE from 'three';
import { boardCrew } from './crew.js?v=c1226n';
import { AcMaterials, SelfShadow, Lod, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './ju52/acmat.js?v=c1226n';
import { dials } from './dials.js?v=c1226n';
import { ThreeRadials } from './ju52_sound.js?v=c1226n';
import { JU52_FLIGHT } from './ju52_flight.js?v=c1226n';
const V_ = '1', url = (f) => new URL('./ju52/' + f + '?v=' + V_, import.meta.url).href, deg = Math.PI / 180, _v = new THREE.Vector3();
/** paint schemes: one colour texture each (tools/aircraft/ju52_livery.py) */
export const LIVERIES = { 'Swiss Air Force, blue cowlings': 'silver', 'Swiss Air Force, grey': 'grey' };
export const VARIANTS = Object.keys(LIVERIES);
const pitchOf = ({ ground: { nose: a, main: b } }) => Math.atan2(b[0] - a[0], b[1] - a[1]), parked = (e) => { const p = pitchOf(e), b = e.ground.main; return -((b[0] - e.cg[1]) * Math.cos(p) - (b[1] - e.cg[2]) * Math.sin(p)); };
const swap = (m, ...q) => { for (const [a, b] of q) { if (!m.fragmentShader.includes(a)) console.warn('ju52.js: shader text not found:', a); m.fragmentShader = m.fragmentShader.replace(a, b); } return m; };

/** corrugated sheet in the paint shader: waves across the airflow, counted in metres on the skin (the charts of the atlas are to scale; on the body uRib gives girth and the
 *  height of the reference line for each station). Finer than two pixels they fade into a rougher, slightly darker skin, so there is no moire. */
const RIPPLE = /* glsl */`
  const float T1 = 48.0 / 120.0, T2 = 98.0 / 120.0, T3 = 105.0 / 120.0;
  float cm = d.b, tone = 0.0;
  if (cm > 0.02) {
    vec2 px = vUv * 4096.0; float s;
    #ifdef DECK
    float st = floor(px.y / 1024.0), t = (px.y - st * 1024.0 - 4.0) / 1012.0, q = clamp(((px.x - 4.0) / 425.0 + 9.5 * mod(st, 2.0)) / 20.0, 0.0, 0.9999) * 255.0, i = floor(q); vec4 a = mix(texelFetch(uRib, ivec2(int(i), 0), 0), texelFetch(uRib, ivec2(int(i) + 1, 0), 0), q - i); s = t < T1 ? -(a.x + (T1 - t) / T1 * a.y) : t < T2 ? (t - T1) / (T2 - T1) * a.z - a.x : t < T3 ? a.z - a.x : (1.0 - t) / (1.0 - T3) * a.w; if (q < 3.46 / 20.0 * 255.0 && t < T2) s = -(vO.y * uRef.x + uRef.y);      // beside the flight deck: level lines, counted from the height itself
    #else
    s = px.y < 2400.0 ? px.x / 278.0 : px.y < 3172.0 ? mod(px.x - 4.0, 2046.0) / 138.0 : px.x < 1270.0 ? px.y / 170.0 : px.x / 170.0;
    #endif
    float pw = 0.048, w = length(vec2(dFdx(s), dFdy(s))) / pw, k = cm * (1.0 - smoothstep(0.16, 0.46, w)), ph = s / pw * 6.28318;
    vec3 a1 = cross(q1, n), a2 = cross(n, q0); float dt = dot(q0, a1); if (abs(dt) > 1e-13) { vec3 g = (dFdx(s) * a1 + dFdy(s) * a2) / dt; n = normalize(n - 0.62 * k * cos(ph) * g); }
    tone = cm; alb *= 1.0 - k * 0.30 * (0.5 - 0.5 * sin(ph)) - 0.12 * (cm - k); dirt = clamp(dirt + 0.10 * k * (0.5 - 0.5 * sin(ph)), 0.0, 1.0);
  }
  float dirt0 = dirt;`;
export async function load({ renderer, uniforms, variant = VARIANTS[0], seed }) {
  if (!LIVERIES[variant]) variant = VARIANTS[0]; const tex = {}, skin = async (v) => (tex[v] ??= await Promise.all(['', 'body_'].map((k) => loadTexture(url(`livery_${k}${LIVERIES[v]}.webp`)))));
  const [gltf, col, det, detB] = await Promise.all([loadGLBZ(url('ju52.glbz')), skin(variant), loadTexture(url('detail.webp'), { srgb: false }), loadTexture(url('detail_body.webp'), { srgb: false })]);
  const M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}; group.name = 'ju52'; group.add(root); const dt_ = dials();
  const skinMat = (c, d) => swap(M.paint(c, d), ['uniform sampler2D uMap, uDet;', 'uniform sampler2D uMap, uDet, uRib; uniform vec2 uRef;'], ['alb = mix(alb, alb * 0.45 + 0.012, dirt);', RIPPLE + ' alb = mix(alb, alb * 0.45 + 0.012, dirt);'], ['0.02 * (nse(vO', '0.10 * tone + 0.02 * (nse(vO']), paint = skinMat(col[0], det), deck = skinMat(col[1], detB); deck.defines = { ...deck.defines, DECK: 1 };
  { const r = root.userData.rib, a = new Float32Array(256 * 4); for (let i = 0; i < 256; i++) { for (let k = 0; k < 4; k++) a[i * 4 + k] = r[k][i]; } const t = new THREE.DataTexture(a, 256, 1, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; paint.uniforms.uRib = deck.uniforms.uRib = { value: t }; const ref = new THREE.Vector2(1, 0); paint.uniforms.uRef = deck.uniforms.uRef = { value: ref }; root.traverse((o) => { if (o.isMesh && o.material.name === 'deck' && o.name.startsWith('airframe') && !o.userData.lod) ref.set(o.scale.y, o.position.y); }); tex.rib = t; }
  const face = swap(M.screen(dt_), ['lit(n, V, vec3(0.012), 0.12, 0.0, vC.a, uJetSh * selfSh(n)) + texture2D(uScr, vec2(vUv.x, vUv.y)).rgb * 0.55 * uOn', 'lit(n, V, texture2D(uScr, vUv).rgb * 0.8, 0.10, 0.0, vC.a, uJetSh * selfSh(n))']);
  const mats = { paint, deck, parts: M.parts(), inner: M.parts(4.2), ...M.crew(2.8), glass: M.glass([0.62, 0.67, 0.66, 0.10]), screen: face }, glow = {};
  root.traverse((o) => { if (o.name) N[o.name] = o; });
  root.traverse((o) => {
    if (!o.isMesh) return; const m = o.material.name; o.userData.kind = m;
    if (m === 'glow') { const k = o.parent.name; o.material = glow[k] = M.glow(k === 'navL' ? 0xff2a12 : k === 'navR' ? 0x18ff50 : k.startsWith('beacon') ? 0xff2010 : 0xfff2dd, 4); } else o.material = mats[m === 'parts' && /^(cabin|seat|stick|yoke)/.test(o.parent.name + o.name) ? 'inner' : m];
    if (m === 'glass') o.renderOrder = 4; o.frustumCulled = true;
  });
  const F = JU52_FLIGHT, R = F.prop.diameter / 2, sph = new THREE.Vector3(0, 0, 3.6), extras = root.userData, lod = new Lod(root, { mid: 110, far: 560, inside: 45 }), self = new SelfShadow(S, 16.6, 4096);
  // the outer engines stand turned outward: engine and propeller of each side in a frame of their own
  const mounts = [1, 2].map((i) => { const g = new THREE.Group(); g.position.copy(N['engine' + i].position); g.rotation.y = extras.toe * (i === 1 ? 1 : -1); root.add(g); for (const k of ['engine', 'prop']) { N[k + i].position.set(0, 0, 0); g.add(N[k + i]); } return g; });
  // propeller discs; each engine turns a little faster or slower than its neighbour
  const dg = new THREE.CircleGeometry(R, 80); { const p = dg.attributes.position, u = dg.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / R / 2 + .5, p.getY(i) / R / 2 + .5); }
  dg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(dg.attributes.position.count * 4).fill(1), 4));
  const props = [0, 1, 2].map((i) => { const m = swap(M.disc(2, [1.36 / R, .10 / R, 5, .01]), ['R = 1.194', `R = ${R.toFixed(3)}`]), d = new THREE.Mesh(dg, m); d.position.z = .115; d.renderOrder = 5; if (i) mounts[i - 1].add(d); else { d.position.add(N.prop0.position); root.add(d); } self.skip.add(d); return { m, d, hub: N['prop' + i], blades: N['blades' + i], a: [.5, 1.9, 2.6][i], k: [1, 1.0068, .9945][i] }; });
  const slide = Object.fromEntries([...'LR'].map((s) => [s, { p: N['slide' + s].position.clone(), a: new THREE.Vector3(...N['slide' + s].userData.axis) }]));

  /** change the paint; resolves when the texture is there */
  async function setVariant(name) { if (!LIVERIES[name]) name = VARIANTS[0]; api.variant = name; [mats.paint.uniforms.uMap.value, mats.deck.uniforms.uMap.value] = await skin(name); }
  const heads = { F: { t: 0, a: 0, ta: 0 }, R: { t: 1, a: 0, ta: 0 } }, st = { p: 0, r: 0, y: 0, f: 0, np: 0, gear: -1, wheel: 0, t: 0 };
  // fixed undercarriage: the axle struts swing about the lower edge of the body, the spring leg follows them and gets longer
  const { h: gh, j: gj, t: gt } = extras.gear, A0 = Math.atan2(gj[1] - gt[1], gj[0] - gt[0]), L0 = Math.hypot(gj[0] - gt[0], gj[1] - gt[1]);
  function legs(w) {
    for (const s of 'LR') { const a = N['gear' + s].userData.down * (1 - w), c = Math.cos(a), q = Math.sin(a), x = gj[0] - gh[0], y = gj[1] - gh[1], X = gh[0] + x * c + y * q, Y = gh[1] + y * c - x * q; hinge(N['gear' + s], a); hinge(N['leg' + s], A0 - Math.atan2(Y - gt[1], X - gt[0])); N['slide' + s].position.copy(slide[s].p).addScaledVector(slide[s].a, Math.hypot(X - gt[0], Y - gt[1]) - L0); }
    hinge(N.tailLeg, N.tailLeg.userData.down * (1 - w));
  }
  const api = {
    group, flight: F, materials: M, nodes: N, extras, variant, lod,
    /** eye of the pilot in the left seat (own frame), and height of the origin above the ground when parked on three wheels */
    eye: [extras.eyeF[0], extras.eyeF[1], extras.eyeF[2]], get propRpm() { return st.np; }, wheels: parked(extras), parkedPitch: pitchOf(extras),
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); thr, gearT (1 = down), flaps 0..1; V m/s; wow = weight on wheels 0..1 */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, thr = 0, gearT = 1, flaps = 0, V = 0, camPos = null, wow = 0, rpm = null, lights = true, blur = null, look = 0, inside = false } = {}) {
      st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v); e('p', clamp(pitch, -1, 1), .12); e('r', clamp(roll, -1, 1), .12); e('y', clamp(yaw, -1, 1), .14); e('f', clamp(flaps, 0, 1), 2.5);
      const D = F.deflection, el = -st.p * (st.p > 0 ? D.elevatorUp : D.elevatorDown) * deg, ail = (v) => -(v > 0 ? D.aileronUp : D.aileronDown) * v * deg + st.f * .16; hinge(N.elevatorL, el); hinge(N.elevatorR, el); hinge(N.aileronL, ail(-st.r)); hinge(N.aileronR, ail(st.r)); hinge(N.rudder, st.y * D.rudder * deg); for (const s of 'LR') hinge(N['flap' + s], st.f * N['flap' + s].userData.max);
      for (const s of 'FR') { hinge(N['stick' + s], st.p * .12); hinge(N['yoke' + s], -st.r * 1.6); const h = heads[s]; h.t -= dt; if (h.t < 0) { h.t = 1.5 + 3 * Math.random(); h.ta = (Math.random() - .5) * .6; } h.a = follow(h.a, h.ta, dt, .35); hinge(N['head' + s], look + h.a - st.r * .2); }
      legs(clamp(wow, 0, 1)); mats.glass.uniforms.uTint.value.w = inside ? .03 : .14; if (wow > 0) { st.wheel -= V * dt; hinge(N.wheelL, st.wheel / .51); hinge(N.wheelR, st.wheel / .51); hinge(N.tailWheel, st.wheel / .225); }
      const want = rpm ?? (thr <= 0 && V < 1 ? (wow > .5 ? 0 : F.prop.groundIdle) : 1250 + 800 * clamp(thr, 0, 1)), w = e('np', want, want ? 1.3 : 2.2) / 60 * 2 * Math.PI, b = blur ?? sstep(.25, .9, w / 60 * 1.1); st.creep = ((st.creep || 0) + dt * 1.1) % (2 * Math.PI);
      for (const q of props) { q.a = (q.a + w * q.k * dt) % (2 * Math.PI); hinge(q.hub, q.a); q.blades.visible = b < .98; q.d.visible = b > .02; q.m.uniforms.uBlur.value = b; q.m.uniforms.uPhase.value = st.creep * q.k + q.a * .02; }
      if (camPos) lod.update(camPos.distanceTo(_v.copy(group.position)));
      const L = lights ? 1 : 0, on = { navL: L, navR: L, navT: L, beacon: L * (Math.sin(st.t * 5.2) > .35 ? 1 : 0), beaconB: L * (Math.sin(st.t * 5.2 + 2) > .35 ? 1 : 0), landL: L, landR: L }; for (const k in glow) glow[k].uniforms.uOn.value = on[k] ?? 0;
      for (const q of props) { q.d.updateMatrixWorld(); q.m.uniforms.uCtr.value.copy(q.d.matrixWorld); }
    },
    selfShadow(r, camera) { self.render(r, camera, group, sph); },
    setVariant, sound: new ThreeRadials(F.sound),
    dispose() { api.crew?.dispose(); M.dispose(); self.dispose(); for (const t of Object.values(tex).flat()) t.dispose(); det.dispose(); detB.dispose(); dt_.dispose(); root.traverse((o) => o.geometry?.dispose()); api.sound.stop(); },
  };
  legs(0); api.crew = await boardCrew({ root, materials: mats, lod, seed, seats: [{ body: 'pilotF', head: 'headF', gear: ['headset', 'cap'] }, { body: 'pilotR', head: 'headR', gear: ['headset', 'cap'] }] }); root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; }); return api;
}
