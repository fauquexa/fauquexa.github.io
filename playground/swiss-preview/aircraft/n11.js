// N-11, fighter project of Emmen, March 1946, never built. Geometry + paint: tools/aircraft/n11.py, n11_air.py, n11_livery.py; sources and guesses: n11.md. Interface: see index.js.
import * as THREE from 'three';
import { AcMaterials, SelfShadow, Lod, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './acmat.js?v=c1227d';
import { JetSound } from './acsound.js?v=c1227d';
import { dials } from './dials.js?v=c1227d';
import { boardCrew } from './crew.js?v=c1227d';
import { N11_FLIGHT } from './n11_flight.js?v=c1227d';
const V_ = '2', url = (f) => new URL('./n11/' + f + '?v=' + V_, import.meta.url).href, deg = Math.PI / 180, _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), LR = ['L', 'R'];
export const LIVERIES = { 'Imagined prototype, bare metal': 'metal', 'Imagined squadron camouflage': 'camo' };
export const VARIANTS = Object.keys(LIVERIES);
// flame of the additional burning: colours and formulas of mirage3rs.js (NOISE, FLAME_V, PLUME_F)
const NOISE = /* glsl */`
float h1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + 1.0), f.x), f.y); }
float fbm(vec2 p) { return 0.55 * vn(p) + 0.3 * vn(p * 2.03 + 7.1) + 0.15 * vn(p * 4.1 + 3.3); }`;
const FLAME_V = /* glsl */`
#ifdef JETP
uniform mat4 uJetP;
#endif
uniform float uX0, uLen; varying vec3 vR, vN; varying float vS, vA;
void main() { vec4 eye = modelViewMatrix * vec4(position, 1.0); vR = eye.xyz; vN = normalMatrix * normal; vS = clamp((position.z - uX0) / uLen, 0.0, 1.0); vA = atan(position.x, position.y);
#ifdef JETP
  gl_Position = uJetP * eye;
#else
  gl_Position = projectionMatrix * eye;
#endif
}`;
const PLUME_F = /* glsl */`
uniform float uT, uI, uCore;
varying vec3 vR, vN; varying float vS, vA;
${NOISE}
void main() {
  vec3 V = -normalize(vR), n = normalize(vN);
  float face = pow(abs(dot(n, V)), 1.2);                       // thick through the middle, thin at the rim
  float fl = 0.7 + 0.6 * fbm(vec2(vS * 9.0 - uT * 76.0, vA * 2.0 + uT * 10.0));
  vec3 col; float a;
  if (uCore > 0.5) {
    // core: yellow-orange from the lip, shock diamonds (bright yellow bands, pale at the centre) fading down the jet
    float dia = 0.0;
    for (int k = 0; k < 5; k++) { float c = 0.1 + float(k) * 0.17; dia += exp(-pow((vS - c) / (0.03 + 0.008 * float(k)), 2.0)) * (1.0 - float(k) * 0.18); }
    col = mix(vec3(1.0, 0.62, 0.26), vec3(1.0, 0.4, 0.1), smoothstep(0.0, 0.6, vS)) + vec3(0.35, 0.3, 0.14) * dia;
    a = face * (0.42 + 1.15 * dia) * (1.0 - smoothstep(0.45, 1.0, vS)) * fl;
  } else {
    // outer flame: orange to deep red down the jet, ragged and eroding into turbulence toward the tail
    float er = fbm(vec2(vS * 6.0 - uT * 52.0, vA * 2.5 - uT * 6.0));
    col = mix(vec3(1.0, 0.42, 0.12), vec3(0.75, 0.12, 0.03), smoothstep(0.05, 0.75, vS));
    a = face * 0.55 * (1.0 - smoothstep(0.15, 1.0, vS)) * fl * smoothstep(vS * 0.75 - 0.05, vS * 0.75 + 0.3, er + 0.25);
  }
  gl_FragColor = vec4(col * 1.35, clamp(a * uI, 0.0, 1.0));
}`;
const swap = (m, ...q) => { for (const [a, b] of q) { if (!m.fragmentShader.includes(a)) console.warn('n11.js: shader text not found:', a); m.fragmentShader = m.fragmentShader.replace(a, b); } return m; };

export async function load({ renderer, uniforms, variant = VARIANTS[0], seed }) {
  if (!LIVERIES[variant]) variant = VARIANTS[0]; const tex = {}, skin = async (v) => (tex[v] ??= await loadTexture(url(`livery_${LIVERIES[v]}.webp`)));
  const [gltf, col, det] = await Promise.all([loadGLBZ(url('n11.glbz')), skin(variant), loadTexture(url('detail.webp'), { srgb: false, rg: true })]);
  const F = N11_FLIGHT, M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}, dt_ = dials(), coat = { value: 1 }; group.name = 'n11'; group.add(root); const extras = root.userData;
  // clear coat on the red paint only: neither the bare metal nor the dull camouflage carries one
  const paint = swap(M.paint(col, det), ['Fc = 0.05 + 0.70 * pow(1.0 - nv, 5.0);', 'cw = uCoat * (1.0 - metal), Fc = cw * (0.05 + 0.70 * pow(1.0 - nv, 5.0));'], ['col += sun * nl * sh * (0.045', 'col += cw * sun * nl * sh * (0.045'], ['mix(0.42, 0.55, black)', 'mix(0.42 + 0.10 * (1.0 - uCoat), 0.55, black)'], ['uniform vec3 uCamPos', 'uniform float uCoat; uniform vec3 uCamPos']); paint.uniforms.uCoat = coat;
  const face = swap(M.screen(dt_), ['lit(n, V, vec3(0.012), 0.12, 0.0, vC.a, uJetSh * selfSh(n)) + texture2D(uScr, vec2(vUv.x, vUv.y)).rgb * 0.55 * uOn', 'lit(n, V, texture2D(uScr, vUv).rgb * 0.95 + 0.004, 0.10, 0.0, vC.a, uJetSh * selfSh(n))']);      // dials lit by daylight
  const mats = { paint, parts: M.parts(), inner: M.parts(2.6), ...M.crew(1.4), glass: M.glass([.70, .80, .78, .035]), screen: face }, tint = mats.glass.uniforms.uTint.value, glow = {}; root.traverse((o) => { if (o.name) N[o.name] = o; });
  root.traverse((o) => {
    if (!o.isMesh) return; const m = o.material.name, k = o.parent.name;
    if (m === 'glow') { glow[k] ??= M.glow(k === 'navL' ? 0xff2a12 : k === 'navR' ? 0x18ff50 : 0xfff2dd, k.startsWith('nav') ? 5 : 11); o.material = glow[k]; } else o.material = mats[m === 'parts' && /^(cabin|seat|stick|throttle)/.test(k) ? 'inner' : m];
    if (m === 'glass') o.renderOrder = 4;
  });
  const sph = new THREE.Vector3(0, .35, .2), lod = new Lod(root), self = new SelfShadow(S, 8.6), rest = Object.fromEntries(['oleoL', 'oleoR', 'noseOleo', 'flapL', 'flapR', ...LR.flatMap((s) => [0, 1, 2].map((i) => `slat${i}${s}`))].map((k) => [k, N[k].position.clone()]));
  const setCoat = () => { coat.value = LIVERIES[api.variant] === 'metal' ? 1 : .12; };
  async function setVariant(name) { if (!LIVERIES[name]) name = VARIANTS[0]; const t = await skin(name); api.variant = name; mats.paint.uniforms.uMap.value = t; setCoat(); }
  const st = { p: 0, r: 0, y: 0, f: 0, br: 0, sl: 0, ab: 0, n1: null, gear: -1, wheel: 0, t: 0, hy: 0, w: 0 }, look = { a: 0, to: 0, t: 1 };
  // additional burning: flame from the ring of holders to the nozzle, then a plume with shock diamonds
  const fl = new THREE.Group(), uT = { value: 0 }, plU = [0, 1].map(() => ({ uT, uI: { value: 0 } })); fl.position.fromArray(extras.nozzle); group.add(fl);
  const shell = (q, z0, L, u, seg = 48) => { const c = new THREE.SplineCurve(q.map(([r, z]) => new THREE.Vector2(r, z))), geo = new THREE.LatheGeometry(c.getPoints(40).map((v) => new THREE.Vector2(Math.max(v.x, .002), v.y * L)), seg); geo.rotateX(Math.PI / 2); geo.translate(0, 0, z0); const o = new THREE.Mesh(geo, M.make(PLUME_F, { ...u, uX0: { value: z0 }, uLen: { value: L } }, { vertexShader: FLAME_V, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); o.frustumCulled = false; o.renderOrder = 5; fl.add(o); return o; };
  shell([[.33, 0], [.375, .08], [.41, .18], [.40, .35], [.33, .58], [.19, .82], [.04, 1]], extras.holder, 7.0, { ...plU[0], uCore: { value: 0 } }); shell([[.22, 0], [.27, .1], [.27, .22], [.23, .45], [.15, .74], [.03, 1]], extras.holder, 4.6, { ...plU[1], uCore: { value: 1 } });
  /** two parts of a strut that slide into each other: a on the aircraft, b on a part that turns; both follow the line between their eyes */
  const pairs = [['jackAL', 'jackBL'], ['jackAR', 'jackBR'], ['nbraceA', 'nbraceB'], ['ramAL', 'ramBL'], ['ramAR', 'ramBR']].map(([p, q]) => { const a = N[p], b = N[q], h = b.parent; return { a, b, h, d: b.position.clone().add(h.position).sub(a.position).normalize() }; });
  function struts() { for (const { a, b, h, d } of pairs) { _v.copy(b.position).applyQuaternion(h.quaternion).add(h.position).sub(a.position).normalize(); _q.setFromUnitVectors(d, _v); a.quaternion.copy(_q); b.quaternion.copy(_r.copy(h.quaternion).invert().multiply(_q)); } }
  /** doors first, then the legs, port a little ahead of starboard; the big inner doors close again behind the wheels */
  function gearPose(t) {
    const d = sstep(0, .17, t), out = t > .001; for (const k of ['noseDoorL', 'noseDoorR', 'wheelDoorL', 'wheelDoorR', 'strutDoorL', 'strutDoorR']) { hinge(N[k], N[k].userData.open * d * (k.startsWith('wheelDoor') ? 1 - sstep(.82, 1, t) : 1)); N[k].visible = out; }
    hinge(N.noseGear, N.noseGear.userData.up * (1 - sstep(.16, .84, t))); for (const k of ['noseGear', 'nbraceA', 'jackAL', 'jackAR']) N[k].visible = out; N.covers.visible = !out;
    LR.forEach((s, i) => { const g = N['gear' + s]; g.visible = out; hinge(g, g.userData.up * (1 - (i ? sstep(.24, 1, t) : sstep(.18, .94, t)))); }); st.gear = t;
  }
  /** the struts: long in the air, pressed in on the ground */
  function legs(w, t) {
    const E = extras.ext, m = E.main[0] + (E.main[1] - E.main[0]) * w, n = E.nose[0] + (E.nose[1] - E.nose[0]) * w, [h, z] = extras.scis, a = Math.asin(Math.min((h + n / 2) / Math.hypot(h, z), 1)) - Math.atan2(h, z);
    for (const s of LR) N['oleo' + s].position.y = rest['oleo' + s].y - m; N.noseOleo.position.copy(rest.noseOleo).addScaledVector(_v.fromArray(N.noseOleo.userData.dir), n); hinge(N.nscisU, -a); hinge(N.nscisL, a);
  }
  const api = {
    group, flight: F, materials: M, nodes: N, extras, variant, lod, eye: extras.eye, wheels: 0, parkedPitch: 0,
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); thr, gearT (1 = down), flaps, brake 0..1; V m/s; wow = weight on wheels 0..1; look: pilot's head, + = right (radians); inside: seen from the seat */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, thr = 0, gearT = 0, flaps = 0, V = 0, camPos = null, brake = 0, wow = 0, n1 = null, rpm = null, lights = true, look: lk = null, inside = false } = {}) {
      st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v), D = F.deflection; e('p', clamp(pitch, -1, 1), .07); e('r', clamp(roll, -1, 1), .06); e('y', clamp(yaw, -1, 1), .09); e('f', clamp(flaps, 0, 1), 1.1); e('br', clamp(brake, 0, 1), .3); e('w', clamp(wow, 0, 1), .12);
      const el = -st.p * (st.p > 0 ? D.elevatorUp : D.elevatorDown) * deg, ail = (v) => ((v > 0 ? -D.aileronUp : -D.aileronDown) * v + D.aileronDroop * st.f) * deg; hinge(N.elevatorL, el); hinge(N.elevatorR, el); hinge(N.rudder, st.y * D.rudder * deg); hinge(N.aileronL, ail(-st.r)); hinge(N.aileronR, ail(st.r));
      // Fowler flaps slide back first, then turn. The two inner slats are coupled to them, the outer one comes out by itself when the aircraft is slow or pulled hard
      const f1 = sstep(0, .5, st.f), slow = wow > 0 || V > 1 ? 1 - sstep(72, 96, V) : 0; e('sl', Math.max(st.f, slow, pitch > .6 && V < 150 ? .7 : 0), .35);
      for (const s of LR) {
        const n = N['flap' + s], q = n.userData.slide; hinge(n, (st.f * .75 + .25 * st.f * st.f) * n.userData.max); n.position.copy(rest['flap' + s]).add(_v.set(0, q[1] * f1, q[2] * f1));
        for (let i = 0; i < 3; i++) { const k = `slat${i}${s}`, o = N[k], v = i < 2 ? f1 : st.sl; o.position.copy(rest[k]).addScaledVector(_v.fromArray(o.userData.move), v); hinge(o, -o.userData.tilt * v * (s === 'L' ? -1 : 1)); }
        hinge(N['airbrake' + s], N['airbrake' + s].userData.max * st.br);
      }
      hinge(N.stick, st.p * .16); hinge(N.throttle, .28 - .56 * clamp(thr, 0, 1)); look.t -= dt; if (look.t < 0) { look.t = 2 + 4 * Math.random(); look.to = (Math.random() - .5) * .6; } look.a = follow(look.a, look.to, dt, .4); e('hy', lk != null ? clamp(-lk, -.55, .55) : clamp(look.a - st.r * .15, -.5, .5), .16); hinge(N.headF, st.hy);
      if (gearT !== st.gear) gearPose(gearT); legs(st.w, gearT); if (wow > 0 && gearT > .9) { st.wheel = (st.wheel - V * dt) % 1e4; for (const s of LR) hinge(N['wheel' + s], st.wheel / .365); hinge(N.noseWheel, st.wheel / .200); }
      struts();
      const I = F.sound.idle, want = n1 ?? (rpm === 0 ? 0 : I + (1 - I) * Math.sqrt(clamp(thr, 0, 1))); st.n1 = st.n1 == null ? want : follow(st.n1, want, dt, want > st.n1 ? 1.6 - .8 * st.n1 : 1.2); api.n1 = st.n1; tint.w = inside ? .015 : .035;
      const burn = rpm === 0 ? 0 : sstep(.90, .97, thr); e('ab', burn, .25); uT.value = st.t; fl.visible = st.ab > .01; plU[0].uI.value = st.ab * (.62 + .06 * Math.sin(st.t * 82)); plU[1].uI.value = st.ab * (.80 + .08 * Math.sin(st.t * 106));
      if (camPos) lod.update(camPos.distanceTo(_v.setFromMatrixPosition(group.matrixWorld)));
      const L = lights ? 1 : 0, dn = gearT > .98 ? L : 0, on = { navL: L, navR: L, navT: L, landLight: dn }; for (const k in glow) glow[k].uniforms.uOn.value = on[k] ?? 0;
    },
    selfShadow(r, camera) { self.render(r, camera, group, sph); }, setVariant, sound: null,
    dispose() { M.dispose(); self.dispose(); for (const t of Object.values(tex)) t.dispose(); det.dispose(); dt_.dispose(); root.traverse((o) => o.geometry?.dispose()); api.sound.stop(); },
  };
  { const G = extras.ground, a = G.nose, b = G.main, cg = extras.cg, p = Math.atan2(b[0] - a[0], b[1] - a[1]); api.parkedPitch = api.groundPitch = p; api.wheels = -((b[0] - cg[1]) * Math.cos(p) - (b[1] - cg[2]) * Math.sin(p)); }
  const js = new JetSound(F.sound), up = js.update.bind(js); js.update = (o = {}) => up({ n1: st.n1, ...o }); api.sound = js;
  setCoat(); gearPose(0); legs(0, 0); struts(); fl.visible = false; api.crew = await boardCrew({ root, materials: mats, lod, seed, seats: [{ body: 'pilot', head: 'headF', gear: 'leather' }] }); root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; }); return api;
}
