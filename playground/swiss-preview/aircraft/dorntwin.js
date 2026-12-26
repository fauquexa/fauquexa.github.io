// Runtime shared by the two Altenrhein twin jets P-25.11 and P-23 (p25.js, p23.js), after p16.js. Geometry + paint: tools/aircraft/dorn_*.py; sources: p25.md, p23.md. Interface: see index.js.
import * as THREE from 'three';
import { AcMaterials, SelfShadow, Lod, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './acmat.js?v=c1227f';
import { JetSound } from './acsound.js?v=c1227f';
import { dials } from './dials.js?v=c1227f';
import { boardCrew } from './crew.js?v=c1227f';
const deg = Math.PI / 180, _v = new THREE.Vector3(), LR = ['L', 'R'];
export const LIVERIES = { 'Prototype, bare metal': 'metal', 'Air force green, 1948': 'green' };
export const VARIANTS = Object.keys(LIVERIES);
const swap = (m, ...q) => { for (const [a, b] of q) { if (!m.fragmentShader.includes(a)) console.warn('dorntwin.js: shader text not found:', a); m.fragmentShader = m.fragmentShader.replace(a, b); } return m; };

export async function loadTwin(id, F, V_, { renderer, uniforms, variant = VARIANTS[0], seed }) {
  const url = (f) => new URL('./' + id + '/' + f + '?v=' + V_, import.meta.url).href;
  if (!LIVERIES[variant]) variant = VARIANTS[0]; const tex = {}, skin = async (v) => (tex[v] ??= await loadTexture(url(`livery_${LIVERIES[v]}.webp`)));
  const [gltf, col, det] = await Promise.all([loadGLBZ(url(id + '.glbz')), skin(variant), loadTexture(url('detail.webp'), { srgb: false, rg: true })]);
  const M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}, dt_ = dials(), coat = { value: 1 }; group.name = id; group.add(root); const extras = root.userData;
  // clear coat on the red paint only: the bare metal and the matt green carry none
  const paint = swap(M.paint(col, det), ['Fc = 0.05 + 0.70 * pow(1.0 - nv, 5.0);', 'cw = uCoat * (1.0 - metal), Fc = cw * (0.05 + 0.70 * pow(1.0 - nv, 5.0));'], ['col += sun * nl * sh * (0.045', 'col += cw * sun * nl * sh * (0.045'], ['lit(n, V, alb, rough - 0.12 * flake', 'lit(n, V, alb * vC.rgb * vC.rgb, rough - 0.12 * flake'], ['mix(0.42, 0.55, black)', 'mix(0.42 + 0.10 * (1.0 - uCoat), 0.55, black)'], ['uniform vec3 uCamPos', 'uniform float uCoat; uniform vec3 uCamPos']); paint.uniforms.uCoat = coat;
  const face = swap(M.screen(dt_), ['lit(n, V, vec3(0.012), 0.12, 0.0, vC.a, uJetSh * selfSh(n)) + texture2D(uScr, vec2(vUv.x, vUv.y)).rgb * 0.55 * uOn', 'lit(n, V, texture2D(uScr, vUv).rgb * 0.95 + 0.004, 0.10, 0.0, vC.a, uJetSh * selfSh(n))']);      // dials lit by daylight
  const crew = M.crew(1.4); swap(crew.cloth, ['smoothstep(0.00025, 0.0009, px)', 'smoothstep(0.00005, 0.00018, px)']);      // the weave fades before it is finer than the pixels
  // aerial wire: never thinner than about a pixel, but fainter the further away it is, so it stays one line
  const wire = M.parts(); wire.vertexShader = wire.vertexShader.replace('modelViewMatrix * vec4(position, 1.0)', 'modelViewMatrix * vec4(position + normal * max(length((modelViewMatrix * vec4(position, 1.0)).xyz) * 0.00030 - 0.0021, 0.0), 1.0)'); swap(wire, ['gl_FragColor = vec4(aerial(col, vW, uCamPos), 1.0);', 'gl_FragColor = vec4(aerial(col, vW, uCamPos), clamp(0.0034 / (length(vR) * 0.00030), 0.0, 1.0));']); wire.transparent = true;
  const mats = { paint, wire, parts: M.parts(), inner: M.parts(2.6), ...crew, glass: M.glass([.70, .80, .78, .035]), screen: face }, tint = mats.glass.uniforms.uTint.value, glow = {}; root.traverse((o) => { if (o.name) N[o.name] = o; });
  root.traverse((o) => {
    if (!o.isMesh) return; const m = o.material.name, k = o.parent.name;
    if (m === 'glow') { glow[k] ??= M.glow(k === 'navL' ? 0xff2a12 : k === 'navR' ? 0x18ff50 : 0xfff2dd, k.startsWith('nav') ? 5 : 11); o.material = glow[k]; } else o.material = k === 'aerial' ? mats.wire : mats[m === 'parts' && /^(cabin|seat|stick|throttle)/.test(k) ? 'inner' : m];
    if (m === 'glass') o.renderOrder = 4;
  });
  const sph = new THREE.Vector3(0, .30, 1.9), lod = new Lod(root), self = new SelfShadow(S, 9.6), rest = Object.fromEntries(['oleoL', 'oleoR', 'flapL', 'flapR'].map((k) => [k, N[k].position.clone()]));
  const setCoat = () => { coat.value = LIVERIES[api.variant] === 'metal' ? 1 : .12; };
  async function setVariant(name) { if (!LIVERIES[name]) name = VARIANTS[0]; const t = await skin(name); api.variant = name; mats.paint.uniforms.uMap.value = t; setCoat(); }
  const st = { p: 0, r: 0, y: 0, f: 0, br: 0, n1: null, gear: -1, wheel: 0, t: 0, hy: 0, w: 0, spool: 0 }, look = { a: 0, to: 0, t: 1 };
  /** side strut: outer tube on the wing, rod on the leg, always in one line (|x|, y from the pivot of the leg) */
  function brace(s, a) {
    const [px, py, bx, by] = extras.brace, c = Math.cos(a), i = Math.sin(a), d = Math.atan2(py - by, px - bx) - Math.atan2(-px * i + py * c - by, px * c + py * i - bx), w = Math.atan2(Math.sin(d), Math.cos(d)); hinge(N['braceA' + s], w); hinge(N['braceB' + s], w - a);
  }
  /** doors first, then the legs, port a little ahead of starboard */
  function gearPose(t) {
    const d = sstep(0, .17, t); for (const k of ['noseDoorL', 'noseDoorR', 'noseDoorBL', 'noseDoorBR', 'wheelDoorL', 'wheelDoorR']) hinge(N[k], N[k].userData.open * d);
    const nu = 1 - sstep(.16, .84, t); hinge(N.noseGear, N.noseGear.userData.up * nu); hinge(N.noseTurn, N.noseTurn.userData.up * sstep(.05, .80, nu));     // the wheel turns flat on its way in
    const out = t > .001; N.noseGear.visible = out; N.covers.visible = !out;
    LR.forEach((s, i) => { const g = N['gear' + s]; g.visible = out; const a = g.userData.up * (1 - (i ? sstep(.24, 1, t) : sstep(.18, .94, t))); hinge(g, a); brace(s, a); N['braceA' + s].visible = g.visible; N['wheelDoor' + s].visible = out; }); st.gear = t;
  }
  /** the struts: long in the air, pressed in on the ground, pulled in for the wells */
  function legs(w, t) {
    const E = extras.ext, k = sstep(.55, 1, t), d = (E.main[0] + (E.main[1] - E.main[0]) * w) * k, [h, z] = extras.scis, a0 = Math.atan2(h, z), a = Math.asin(Math.min((h + d / 2) / Math.hypot(h, z), 1)) - a0;
    for (const s of LR) { N['oleo' + s].position.y = rest['oleo' + s].y - d; hinge(N['scisU' + s], -a); hinge(N['scisL' + s], a); }
    hinge(N.noseArm, (extras.link[0] + (extras.link[1] - extras.link[0]) * w) * k);
  }
  /** slotted plate and the lattice arm that pushes it out of the side */
  function brakes(b) {
    for (const s of LR) {
      const n = N['airbrake' + s], q = N['brakeArm' + s], max = n.userData.max, sg = s === 'L' ? -1 : 1; hinge(n, max * b);
      const e = _v.fromArray(q.userData.to).add(q.position).sub(n.position), a = sg * max * b, c = Math.cos(a), i = Math.sin(a), x = e.x * c + e.z * i + n.position.x - q.position.x, z = -e.x * i + e.z * c + n.position.z - q.position.z, to = q.userData.to;
      hinge(q, sg * (Math.atan2(x, z) - Math.atan2(to[0], to[2]))); const l = Math.hypot(x, z) / Math.hypot(to[0], to[2]); q.scale.set(l, 1, l); q.visible = b > .02;
    }
  }
  const api = {
    group, flight: F, materials: M, nodes: N, extras, variant, lod, eye: extras.eye, wheels: 0, parkedPitch: 0,
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); thr, gearT (1 = down), flaps, brake 0..1; V m/s; wow = weight on wheels 0..1; look: pilot's head, + = right (radians); inside: seen from the seat */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, thr = 0, gearT = 0, flaps = 0, V = 0, camPos = null, brake = 0, wow = 0, n1 = null, rpm = null, lights = true, look: lk = null, inside = false } = {}) {
      st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v), D = F.deflection; e('p', clamp(pitch, -1, 1), .07); e('r', clamp(roll, -1, 1), .06); e('y', clamp(yaw, -1, 1), .09); e('f', clamp(flaps, 0, 1), 1.1); e('br', clamp(brake, 0, 1), .3); e('w', clamp(wow, 0, 1), .12);
      const el = -st.p * (st.p > 0 ? D.elevatorUp : D.elevatorDown) * deg, ail = (v) => ((v > 0 ? -D.aileronUp : -D.aileronDown) * v + D.aileronDroop * st.f) * deg; hinge(N.elevatorL, el); hinge(N.elevatorR, el); hinge(N.rudder, st.y * D.rudder * deg); hinge(N.aileronL, ail(-st.r)); hinge(N.aileronR, ail(st.r));
      // slotted flaps; the nose flaps (Krueger) swing out from under the wing at the first stage, the inner pair also serves as dive brake
      const f1 = sstep(0, .5, st.f), fk = sstep(0, .4, st.f); for (const s of LR) { const n = N['flap' + s], q = n.userData.slide; hinge(n, st.f * n.userData.max); n.position.copy(rest['flap' + s]).add(_v.set(0, q[1] * f1, q[2] * f1)); const i = N['krugerIn' + s], o = N['krugerOut' + s]; hinge(i, i.userData.up * (1 - Math.max(fk, st.br))); hinge(o, o.userData.up * (1 - fk)); }
      hinge(N.splitFlap, N.splitFlap.userData.max * sstep(.3, 1, st.f));
      brakes(st.br);
      hinge(N.stick, st.p * .16); hinge(N.throttle, .28 - .56 * clamp(thr, 0, 1)); look.t -= dt; if (look.t < 0) { look.t = 2 + 4 * Math.random(); look.to = (Math.random() - .5) * .6; } look.a = follow(look.a, look.to, dt, .4); e('hy', lk != null ? clamp(-lk, -.55, .55) : clamp(look.a - st.r * .15, -.5, .5), .16); hinge(N.head, st.hy);
      if (gearT !== st.gear) gearPose(gearT); legs(st.w, gearT); if (wow > 0 && gearT > .9) { st.wheel = (st.wheel - V * dt) % 1e4; for (const k of ['wheelL', 'wheelR']) hinge(N[k], st.wheel / .330); hinge(N.noseWheel, st.wheel / .250); }
      const I = F.sound.idle, want = n1 ?? (rpm === 0 ? 0 : I + (1 - I) * Math.sqrt(clamp(thr, 0, 1))); st.n1 = st.n1 == null ? want : follow(st.n1, want, dt, want > st.n1 ? 1.6 - .8 * st.n1 : 1.2); api.n1 = st.n1; st.spool = (st.spool + st.n1 * 9 * dt) % 6.2831853; hinge(N.spoolL, st.spool); hinge(N.spoolR, st.spool + .4); tint.w = inside ? .015 : .035;
      if (camPos) lod.update(camPos.distanceTo(_v.setFromMatrixPosition(group.matrixWorld)));
      const L = lights ? 1 : 0, dn = gearT > .98 ? L : 0, on = { navL: L, navR: L, navT: L, landLight: dn }; for (const k in glow) glow[k].uniforms.uOn.value = on[k] ?? 0;
    },
    selfShadow(r, camera) { self.render(r, camera, group, sph); }, setVariant, sound: null,
    dispose() { M.dispose(); self.dispose(); for (const t of Object.values(tex)) t.dispose(); det.dispose(); dt_.dispose(); root.traverse((o) => o.geometry?.dispose()); api.sound.stop(); },
  };
  { const G = extras.ground, a = G.nose, b = G.main, cg = extras.cg, p = Math.atan2(b[0] - a[0], b[1] - a[1]); api.parkedPitch = api.groundPitch = p; api.wheels = -((b[0] - cg[1]) * Math.cos(p) - (b[1] - cg[2]) * Math.sin(p)); }
  const js = new JetSound(F.sound), up = js.update.bind(js); js.update = (o = {}) => up({ n1: st.n1, ...o }); api.sound = js;
  api.crew = await boardCrew({ root, materials: mats, lod, seed, seats: [{ body: 'pilot', head: 'head', gear: 'leather' }] });
  setCoat(); gearPose(0); legs(0, 0); brakes(0); root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; }); return api;
}
