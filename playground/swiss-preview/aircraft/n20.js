// EFW N-20.10 Aiguillon, four-engined tailless fighter, Emmen 1952. Geometry + paint: tools/aircraft/n20.py, n20_air.py, n20_livery.py; sources: n20.md. Interface: see index.js.
import * as THREE from 'three';
import { AcMaterials, SelfShadow, Lod, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './acmat.js?v=c1227e';
import { JetSound } from './acsound.js?v=c1227e';
import { dials } from './dials.js?v=c1227e';
import { N20_FLIGHT } from './n20_flight.js?v=c1227e';
const V_ = '2', url = (f) => new URL('./n20/' + f + '?v=' + V_, import.meta.url).href, deg = Math.PI / 180, _v = new THREE.Vector3(), LR = ['L', 'R'];
export const LIVERIES = { 'Aiguillon, 1952': 'std' };
export const VARIANTS = Object.keys(LIVERIES);
const swap = (m, ...q) => { for (const [a, b] of q) { if (!m.fragmentShader.includes(a)) console.warn('n20.js: shader text not found:', a); m.fragmentShader = m.fragmentShader.replace(a, b); } return m; };

export async function load({ renderer, uniforms, variant = VARIANTS[0] }) {
  if (!LIVERIES[variant]) variant = VARIANTS[0]; const tex = {}, skin = async (v) => (tex[v] ??= await loadTexture(url(`livery_${LIVERIES[v]}.webp`)));
  const [gltf, col, det] = await Promise.all([loadGLBZ(url('n20.glbz')), skin(variant), loadTexture(url('detail.webp'), { srgb: false, rg: true })]);
  const F = N20_FLIGHT, M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}, dt_ = dials(), coat = { value: 1 }; group.name = 'n20'; group.add(root); const extras = root.userData;
  // aluminium paint: metal flakes under a clear coat
  const paint = swap(M.paint(col, det), ['Fc = 0.05 + 0.70 * pow(1.0 - nv, 5.0);', 'cw = uCoat, Fc = cw * (0.05 + 0.70 * pow(1.0 - nv, 5.0));'], ['col += sun * nl * sh * (0.045', 'col += cw * sun * nl * sh * (0.045'], ['mix(0.42, 0.55, black)', 'mix(0.42 + 0.10 * (1.0 - uCoat), 0.55, black)'], ['uniform vec3 uCamPos', 'uniform float uCoat; uniform vec3 uCamPos']); paint.uniforms.uCoat = coat;
  const face = swap(M.screen(dt_), ['lit(n, V, vec3(0.012), 0.12, 0.0, vC.a, uJetSh * selfSh(n)) + texture2D(uScr, vec2(vUv.x, vUv.y)).rgb * 0.55 * uOn', 'lit(n, V, texture2D(uScr, vUv).rgb * 0.95 + 0.004, 0.10, 0.0, vC.a, uJetSh * selfSh(n))']);      // dials lit by daylight
  const mats = { paint, parts: M.parts(), inner: M.parts(2.6), ...M.crew(1.4), glass: M.glass([.70, .80, .78, .035]), screen: face }, tint = mats.glass.uniforms.uTint.value, glow = {}; root.traverse((o) => { if (o.name) N[o.name] = o; });
  root.traverse((o) => {
    if (!o.isMesh) return; const m = o.material.name, k = o.parent.name;
    if (m === 'glow') { glow[k] ??= M.glow(k === 'navL' ? 0xff2a12 : k === 'navR' ? 0x18ff50 : 0xfff2dd, k.startsWith('nav') ? 5 : 11); o.material = glow[k]; } else o.material = mats[m === 'parts' && /^(cabin|seat|stick|throttle)/.test(k) ? 'inner' : m];
    if (m === 'glass') o.renderOrder = 4;
  });
  const sph = new THREE.Vector3(0, .3, -.1), lod = new Lod(root), self = new SelfShadow(S, 9.4), rest = Object.fromEntries(['oleoL', 'oleoR'].map((k) => [k, N[k].position.clone()]));
  async function setVariant(name) { if (!LIVERIES[name]) name = VARIANTS[0]; const t = await skin(name); api.variant = name; mats.paint.uniforms.uMap.value = t; }
  const st = { p: 0, r: 0, y: 0, f: 0, br: 0, n1: null, gear: -1, wheel: 0, t: 0, hy: 0, w: 0 }, look = { a: 0, to: 0, t: 1 };
  /** folding strut between the wing (A) and the leg (B, turning about P by a): where the knee is, and the turn of both halves. [y, z], angles as in hinge() about -x */
  function fold(q, na, nb, a) {
    const c = Math.cos(a), i = Math.sin(a), y = q.B[0] - q.P[0], z = q.B[1] - q.P[1], by = q.P[0] + y * c + z * i, bz = q.P[1] - y * i + z * c, r1 = Math.hypot(q.K[0] - q.A[0], q.K[1] - q.A[1]), r2 = Math.hypot(q.K[0] - q.B[0], q.K[1] - q.B[1]), dy = by - q.A[0], dz = bz - q.A[1], d = clamp(Math.hypot(dy, dz), Math.abs(r1 - r2) + 1e-4, r1 + r2 - 1e-5);
    const side = Math.sign((q.B[0] - q.A[0]) * (q.K[1] - q.A[1]) - (q.B[1] - q.A[1]) * (q.K[0] - q.A[0])), u = (r1 * r1 - r2 * r2 + d * d) / (2 * d), h = side * Math.sqrt(Math.max(r1 * r1 - u * u, 0)), l = Math.hypot(dy, dz) || 1, ey = dy / l, ez = dz / l, ky = q.A[0] + ey * u - ez * h, kz = q.A[1] + ez * u + ey * h;
    hinge(na, Math.atan2(ky - q.A[0], kz - q.A[1]) - Math.atan2(q.K[0] - q.A[0], q.K[1] - q.A[1])); hinge(nb, Math.atan2(ky - by, kz - bz) - Math.atan2(q.K[0] - q.B[0], q.K[1] - q.B[1]) - a);
  }
  /** doors first, then the legs, port a little ahead of starboard; all three swing aft */
  function gearPose(t) {
    const d = sstep(0, .17, t), out = t > .001, X = extras.fold; for (const k of ['noseDoorL', 'noseDoorR']) { hinge(N[k], N[k].userData.open * d); N[k].visible = out; }
    const n = N.noseGear.userData.up * (1 - sstep(.16, .84, t)); hinge(N.noseGear, n); fold(X.nose, N.noseBraceA, N.noseBraceB, n); N.noseGear.visible = N.noseBraceA.visible = out; N.covers.visible = !out;
    LR.forEach((s, i) => { const g = N['gear' + s]; g.visible = N['braceA' + s].visible = out; const a = g.userData.up * (1 - (i ? sstep(.24, 1, t) : sstep(.18, .94, t))); hinge(g, a); fold(X.main, N['braceA' + s], N['braceB' + s], a); }); st.gear = t;
  }
  /** the struts: long in the air, pressed in on the ground, pulled in for the wells */
  function legs(w, t) {
    const E = extras.ext, k = sstep(.55, 1, t), d = (E.main[0] + (E.main[1] - E.main[0]) * w) * k; for (const s of LR) N['oleo' + s].position.y = rest['oleo' + s].y - d; hinge(N.noseArm, (extras.link[0] + (extras.link[1] - extras.link[0]) * w) * k);
  }
  const api = {
    group, flight: F, materials: M, nodes: N, extras, variant, lod, eye: extras.eye, wheels: 0, parkedPitch: 0,
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); thr, gearT (1 = down), flaps, brake 0..1; V m/s; wow = weight on wheels 0..1; look: pilot's head, + = right (radians); inside: seen from the seat */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, thr = 0, gearT = 0, flaps = 0, V = 0, camPos = null, brake = 0, wow = 0, n1 = null, rpm = null, lights = true, look: lk = null, inside = false } = {}) {
      st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v), D = F.deflection; e('p', clamp(pitch, -1, 1), .07); e('r', clamp(roll, -1, 1), .06); e('y', clamp(yaw, -1, 1), .09); e('f', clamp(flaps, 0, 1), 1.1); e('br', clamp(brake, 0, 1), .3); e('w', clamp(wow, 0, 1), .12);
      // no tailplane: the elevons do the work of elevator and ailerons; the shoulder flaps beside the wing root open with the landing setting and as air brakes
      const el = -st.p * (st.p > 0 ? D.elevatorUp : D.elevatorDown), ail = (v) => (v > 0 ? -D.aileronUp : -D.aileronDown) * v; hinge(N.elevonL, clamp(el + ail(-st.r), -D.elevonMax, D.elevonMax) * deg); hinge(N.elevonR, clamp(el + ail(st.r), -D.elevonMax, D.elevonMax) * deg); hinge(N.rudder, st.y * D.rudder * deg);
      const c = Math.max(st.f, st.br); for (const s of LR) hinge(N['canard' + s], N['canard' + s].userData.max * c);
      hinge(N.stick, st.p * .16); hinge(N.throttle, .28 - .56 * clamp(thr, 0, 1)); look.t -= dt; if (look.t < 0) { look.t = 2 + 4 * Math.random(); look.to = (Math.random() - .5) * .6; } look.a = follow(look.a, look.to, dt, .4); e('hy', lk != null ? clamp(-lk, -.55, .55) : clamp(look.a - st.r * .15, -.5, .5), .16); hinge(N.headF, st.hy);
      if (gearT !== st.gear) gearPose(gearT); legs(st.w, gearT); if (wow > 0 && gearT > .9) { st.wheel = (st.wheel - V * dt) % 1e4; for (const k of ['wheelL', 'wheelL2', 'wheelR', 'wheelR2']) hinge(N[k], st.wheel / .29); hinge(N.noseWheel, st.wheel / .27); }
      const I = F.sound.idle, want = n1 ?? (rpm === 0 ? 0 : I + (1 - I) * Math.sqrt(clamp(thr, 0, 1))); st.n1 = st.n1 == null ? want : follow(st.n1, want, dt, want > st.n1 ? 1.6 - .8 * st.n1 : 1.2); api.n1 = st.n1; tint.w = inside ? .015 : .035;
      if (camPos) lod.update(camPos.distanceTo(_v.setFromMatrixPosition(group.matrixWorld)));
      const L = lights ? 1 : 0, dn = gearT > .98 ? L : 0, on = { navL: L, navR: L, navT: L, landLight: dn }; for (const k in glow) glow[k].uniforms.uOn.value = on[k] ?? 0;
    },
    selfShadow(r, camera) { self.render(r, camera, group, sph); }, setVariant, sound: null,
    dispose() { M.dispose(); self.dispose(); for (const t of Object.values(tex)) t.dispose(); det.dispose(); dt_.dispose(); root.traverse((o) => o.geometry?.dispose()); api.sound.stop(); },
  };
  { const G = extras.ground, a = G.nose, b = G.main, cg = extras.cg, p = Math.atan2(b[0] - a[0], b[1] - a[1]); api.parkedPitch = api.groundPitch = p; api.wheels = -((b[0] - cg[1]) * Math.cos(p) - (b[1] - cg[2]) * Math.sin(p)); }
  const js = new JetSound(F.sound), up = js.update.bind(js); js.update = (o = {}) => up({ n1: st.n1, ...o }); api.sound = js;
  gearPose(0); legs(0, 0); root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; }); return api;
}
