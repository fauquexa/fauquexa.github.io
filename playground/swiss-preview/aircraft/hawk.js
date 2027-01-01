// BAe Hawk T.66 of the Swiss Air Force. Geometry + paint: tools/aircraft/hawk.py, hawk_air.py, hawk_livery.py; sources: hawk.md. Interface: see index.js.
import * as THREE from 'three';
import { AcMaterials, SelfShadow, Lod, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './acmat.js?v=c1227j';
import { JetSound } from './acsound.js?v=c1227j';
import { dials } from './dials.js?v=c1227j';
import { HAWK_FLIGHT } from './hawk_flight.js?v=c1227j';
const V_ = 'h1', url = (f) => new URL('./hawk/' + f + '?v=' + V_, import.meta.url).href, deg = Math.PI / 180, _v = new THREE.Vector3(), _a = new THREE.Vector3(), _q = new THREE.Quaternion(), LR = ['L', 'R'];
export const LIVERIES = { 'Red and white, U-1251': 'swiss' };
export const VARIANTS = Object.keys(LIVERIES);
const swap = (m, ...q) => { for (const [a, b] of q) { if (!m.fragmentShader.includes(a)) console.warn('hawk.js: shader text not found:', a); m.fragmentShader = m.fragmentShader.replace(a, b); } return m; };
export async function load({ renderer, uniforms, variant = VARIANTS[0] }) {
  if (!LIVERIES[variant]) variant = VARIANTS[0]; const tex = {}, skin = async (v) => (tex[v] ??= await loadTexture(url(`livery_${LIVERIES[v]}.webp`)));
  const [gltf, col, det] = await Promise.all([loadGLBZ(url('hawk.glbz')), skin(variant), loadTexture(url('detail.webp'), { srgb: false, rg: true })]);
  const F = HAWK_FLIGHT, M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}, dt_ = dials(), coat = { value: .62 }; group.name = 'hawk'; group.add(root); const extras = root.userData;
  // satin paint: only a weak clear coat
  const paint = swap(M.paint(col, det), ['Fc = 0.05 + 0.70 * pow(1.0 - nv, 5.0);', 'cw = uCoat, Fc = cw * (0.05 + 0.70 * pow(1.0 - nv, 5.0));'], ['col += sun * nl * sh * (0.045', 'col += cw * sun * nl * sh * (0.045'], ['uniform vec3 uCamPos', 'uniform float uCoat; uniform vec3 uCamPos']); paint.uniforms.uCoat = coat;
  const face = swap(M.screen(dt_), ['lit(n, V, vec3(0.012), 0.12, 0.0, vC.a, uJetSh * selfSh(n)) + texture2D(uScr, vec2(vUv.x, vUv.y)).rgb * 0.55 * uOn', 'lit(n, V, texture2D(uScr, vUv).rgb * 0.95 + 0.004, 0.10, 0.0, vC.a, uJetSh * selfSh(n)) + texture2D(uScr, vUv).rgb * 0.16 * uOn']);
  const mats = { paint, parts: M.parts(), inner: M.parts(2.2), ...M.crew(1.4), glass: M.glass([.78, .80, .80, .035]), screen: face }, tint = mats.glass.uniforms.uTint.value, glow = {}; root.traverse((o) => { if (o.name) N[o.name] = o; });
  root.traverse((o) => {
    if (!o.isMesh) return; const m = o.material.name, k = o.parent.name;
    if (m === 'glow') { glow[k] ??= M.glow(k === 'navL' ? 0xff2a12 : k === 'navR' ? 0x18ff50 : k === 'beacon' ? 0xff3018 : 0xfff2dd, k.startsWith('nav') ? 5 : k === 'beacon' ? 22 : 11); o.material = glow[k]; } else o.material = mats[m === 'parts' && /^(cabin|seat|stick|throttle|frame[IR])/.test(k) ? 'inner' : m];
    if (m === 'glass') o.renderOrder = 4;
  });
  const sph = new THREE.Vector3(0, .5, -.3), lod = new Lod(root), self = new SelfShadow(S, 7.6), rest = {}; for (const k in N) if (/^(noseStrut|noseGear|strut|brace|brake|gear|airbrake)/.test(k)) rest[k] = N[k].position.clone();
  async function setVariant(name) { if (!LIVERIES[name]) name = VARIANTS[0]; const t = await skin(name); api.variant = name; mats.paint.uniforms.uMap.value = t; }
  const st = { p: 0, r: 0, y: 0, f: 0, br: 0, n1: null, gear: -1, fold: [0, 0], wheel: 0, t: 0, hy: 0, w: 0 }, look = { a: 0, to: 0, t: 1 };
  /** two halves of a telescopic strut: a sits on the body, b on a part that turns about its own pivot; both point at each other */
  function ram(a, b, arm) {
    const A = N[a], B = N[b], p = _v.copy(rest[b]).sub(rest[arm]).applyQuaternion(N[arm].quaternion).add(rest[arm]); B.position.copy(p); _a.copy(rest[b]).sub(rest[a]).normalize(); A.quaternion.setFromUnitVectors(_a, p.sub(rest[a]).normalize()); B.quaternion.copy(A.quaternion);
  }
  /** doors, then the legs; the wheel doors stay open while the gear is down, as on the photographs */
  function gearPose(t) {
    const d = sstep(0, .20, t), out = t > .001; for (const s of LR) hinge(N['noseDoor' + s], N['noseDoor' + s].userData.open * d); hinge(N.noseDoorB, N.noseDoorB.userData.open * d); hinge(N.noseGear, N.noseGear.userData.up * (1 - sstep(.18, .84, t))); N.noseGear.visible = N.braceAN.visible = N.braceBN.visible = out; ram('braceAN', 'braceBN', 'noseGear');
    LR.forEach((s, i) => { const g = N['gear' + s], u = 1 - (i ? sstep(.24, .86, t) : sstep(.18, .80, t)); hinge(N['wheelDoor' + s], N['wheelDoor' + s].userData.open * d); hinge(g, g.userData.up * u); st.fold[i] = u; ram('braceA' + s, 'braceB' + s, 'gear' + s); N['braceA' + s].visible = N['braceB' + s].visible = N['wheel' + s].visible = N['strut' + s].visible = out; }); st.gear = t;
  }
  function brakes(b) { hinge(N.airbrake, N.airbrake.userData.max * b); ram('brakeA', 'brakeB', 'airbrake'); N.brakeA.visible = N.brakeB.visible = b > .02; }
  const slide = (k, d) => N[k].position.copy(rest[k]).addScaledVector(_v.fromArray(N[k].userData.axis), -d);
  const api = {
    group, flight: F, materials: M, nodes: N, extras, variant, lod, eye: extras.eye, eyeRear: extras.eyeR, wheels: 0, parkedPitch: 0,
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); thr 0..1, gearT (1 = down), flaps, brake 0..1; V m/s; wow = weight on wheels 0..1; look: pilot's head, + = right (radians); inside: seen from the seat */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, thr = 0, gearT = 0, flaps = 0, V = 0, camPos = null, brake = 0, wow = 0, n1 = null, rpm = null, lights = true, look: lk = null, inside = false } = {}) {
      st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v), D = F.deflection; e('p', clamp(pitch, -1, 1), .06); e('r', clamp(roll, -1, 1), .05); e('y', clamp(yaw, -1, 1), .08); e('f', clamp(flaps, 0, 1), .8); e('br', clamp(brake, 0, 1), .25); e('w', clamp(wow, 0, 1), .10);
      // all-moving tailplane: nose up = leading edge down
      const el = -st.p * (st.p > 0 ? D.tailUp : D.tailDown) * deg; hinge(N.tailL, el); hinge(N.tailR, el); hinge(N.rudder, st.y * D.rudder * deg); hinge(N.aileronL, st.r * D.aileron * deg); hinge(N.aileronR, -st.r * D.aileron * deg); const fl = N.flapL.userData.max * st.f; hinge(N.flapL, fl); hinge(N.flapR, fl);
      brakes(st.br); for (const k of ['F', 'R']) { hinge(N['stick' + k], st.p * .14); hinge(N['throttle' + k], .24 - .48 * clamp(thr, 0, 1)); } look.t -= dt; if (look.t < 0) { look.t = 2 + 4 * Math.random(); look.to = (Math.random() - .5) * .6; } look.a = follow(look.a, look.to, dt, .4); e('hy', lk != null ? clamp(-lk, -.55, .55) : clamp(look.a - st.r * .15, -.5, .5), .16); hinge(N.headF, st.hy); hinge(N.headR, -st.hy * .6 + .1 * Math.sin(st.t * .37));
      if (gearT !== st.gear) gearPose(gearT); slide('noseStrut', N.noseStrut.userData.slide * st.w); LR.forEach((s, i) => slide('strut' + s, N['strut' + s].userData.slide * st.w - .42 * st.fold[i])); if (wow > 0 && gearT > .9) { st.wheel = (st.wheel - V * dt) % 1e4; for (const s of LR) hinge(N['wheel' + s], st.wheel / .25); hinge(N.noseWheel, st.wheel / .205); }
      const I = F.sound.idle, want = n1 ?? (rpm === 0 ? 0 : I + (1 - I) * Math.sqrt(clamp(thr, 0, 1))); st.n1 = st.n1 == null ? want : follow(st.n1, want, dt, want > st.n1 ? 1.4 - .8 * st.n1 : 1.1); api.n1 = st.n1; tint.w = inside ? .015 : .035;
      if (camPos) lod.update(camPos.distanceTo(_v.setFromMatrixPosition(group.matrixWorld)));
      const L = lights ? 1 : 0, on = { navL: L, navR: L, navT: L, beacon: L * (st.t % 1.2 < .12 ? 1 : 0), taxiLight: gearT > .98 ? L : 0 }; for (const k in glow) glow[k].uniforms.uOn.value = on[k] ?? 0;
    },
    selfShadow(r, camera) { self.render(r, camera, group, sph); }, setVariant, sound: null,
    dispose() { M.dispose(); self.dispose(); for (const t of Object.values(tex)) t.dispose(); det.dispose(); dt_.dispose(); group.traverse((o) => o.geometry?.dispose()); api.sound.stop(); },
  };
  { const G = extras.ground, a = G.nose, b = G.main, cg = extras.cg, p = Math.atan2(b[0] - a[0], b[1] - a[1]); api.parkedPitch = api.groundPitch = p; api.wheels = -((b[0] - cg[1]) * Math.cos(p) - (b[1] - cg[2]) * Math.sin(p)); }
  const js = new JetSound(F.sound), up = js.update.bind(js); js.update = (o = {}) => up({ n1: st.n1, ...o }); api.sound = js;
  gearPose(0); brakes(0); root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; }); return api;
}
