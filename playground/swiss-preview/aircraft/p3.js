// Pilatus P-3-05, piston trainer of the Swiss Air Force. Geometry + livery: tools/aircraft/p3.py, p3_livery.py. Interface: see index.js.
import * as THREE from 'three';
import { AcMaterials, SelfShadow, Lod, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './p3/acmat.js?v=c1226l';
import { PistonSound } from './pistonsound.js?v=c1226l';
import { boardCrew } from './crew.js?v=c1226l';
import { dials } from './dials.js?v=c1226l';
import { P3_FLIGHT } from './p3_flight.js?v=c1226l';

const V_ = '2', url = (f) => new URL('./p3/' + f + '?v=' + V_, import.meta.url).href, deg = Math.PI / 180, _v = new THREE.Vector3(), F = P3_FLIGHT, DF = F.deflection;
export const LIVERIES = { 'Swiss Air Force A-830': 'swiss', 'P3 Flyers HB-RBP': 'flyers' };
const POLISH = { swiss: .3, flyers: 1 };       // satin silver, polished sheet metal
export const VARIANTS = Object.keys(LIVERIES);

export async function load({ renderer, uniforms, variant = VARIANTS[0], seed }) {
  if (!LIVERIES[variant]) variant = VARIANTS[0]; const tex = {}, skin = async (v) => (tex[v] ??= await loadTexture(url(`livery_${LIVERIES[v]}.webp`)));
  const [gltf, col, det] = await Promise.all([loadGLBZ(url('p3.glbz')), skin(variant), loadTexture(url('detail.webp'), { srgb: false, rg: true })]);
  const M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}, face = dials(); group.name = 'p3'; group.add(root);
  const mats = { paint: M.paint(col, det, 4096, POLISH[LIVERIES[variant]]), parts: M.parts(), ...M.crew(), glass: M.glass(), screen: M.screen(face) }, glow = {}; mats.screen.uniforms.uOn.value = .42;
  root.traverse((o) => { if (o.name) N[o.name] = o; });
  root.traverse((o) => {
    if (!o.isMesh) return; const m = o.material.name; o.userData.kind = m;
    if (m === 'glow') { const k = o.parent.name, c = k === 'navL' ? 0xff2a12 : k === 'navR' ? 0x18ff50 : k === 'beacon' ? 0xff3018 : 0xfff2dd; o.material = glow[k] = M.glow(c, k.startsWith('nav') ? 4 : k === 'beacon' ? 22 : 9); } else o.material = mats[m];
    if (m === 'glass') o.renderOrder = 4;
  });
  const sph = new THREE.Vector3(0, 0, .5), extras = root.userData, lod = new Lod(root);
  // propeller disc
  const R = F.prop.diameter / 2, ax = new THREE.Vector3(...N.prop.userData.axis), dg = new THREE.CircleGeometry(R, 72); { const p = dg.attributes.position, u = dg.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / (2 * R) + .5, p.getY(i) / (2 * R) + .5); }
  dg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(dg.attributes.position.count * 4).fill(1), 4));
  const dm = M.disc(3, extras.bands), disc = new THREE.Mesh(dg, dm); disc.position.copy(N.prop.position); disc.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), ax); disc.renderOrder = 5; root.add(disc);
  const blades = [0, 1, 2].map((i) => N['blade' + i]), self = new SelfShadow(S, 6.2); self.skip.add(disc);

  async function setVariant(name) { if (!LIVERIES[name]) name = VARIANTS[0]; api.variant = name; const t = await skin(name); mats.paint.uniforms.uMap.value = t; mats.paint.uniforms.uPolish.value = POLISH[LIVERIES[name]]; }

  const heads = { t: 0, a: 0, b: 0, ta: 0, tb: 0 }, st = { p: 0, r: 0, y: 0, f: 0, np: 0, ang: 0, gear: -1, wheel: 0, t: 0, blur: 0, wow: -1 }, X = (n) => N[n].userData;
  function gearPose(t) {
    // doors first, then the legs; main legs fold inwards into the open wing wells, the nose leg folds back
    const door = sstep(0, .28, t), leg = sstep(.16, 1, t);
    for (const s of 'LR') { hinge(N['noseDoor' + s], -X('noseDoor' + s).open[0] * door); hinge(N['gear' + s], X('gear' + s).up * (1 - leg)); }
    hinge(N.noseGear, X('noseGear').up * (1 - leg)); st.gear = t;
  }
  const slide = [...'LR'].map((s) => N['piston' + s]).concat(N.noseStrut), rest = slide.map((o) => o.position.clone());
  const compress = (c) => { slide.forEach((o, i) => { const a = o.userData.axis, d = o.userData.slide * c; o.position.set(rest[i].x - a[0] * d, rest[i].y - a[1] * d, rest[i].z - a[2] * d); }); st.wow = c; };
  const api = {
    group, flight: F, materials: M, nodes: N, extras, variant, lod, eye: extras.eyeF, wheels: extras.cg[1] - extras.ground.main[0],
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); thr, gearT (1 = down), flaps, 0..1; V m/s; wow = weight on wheels 0..1; no air brake */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, thr = 0, gearT = 0, flaps = 0, V = 0, camPos = null, wow = 0, rpm = null, lights = true, blur = null, look = 0 } = {}) {
      st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v);
      e('p', clamp(pitch, -1, 1), .06); e('r', clamp(roll, -1, 1), .06); e('y', clamp(yaw, -1, 1), .07); e('f', clamp(flaps, 0, 1), .9);
      const el = -st.p * (st.p > 0 ? DF.elevatorUp : DF.elevatorDown) * deg; hinge(N.elevatorL, el); hinge(N.elevatorR, el);
      const ail = (v) => -(v > 0 ? DF.aileronUp : DF.aileronDown) * v * deg; hinge(N.aileronL, ail(-st.r)); hinge(N.aileronR, ail(st.r));
      hinge(N.rudder, st.y * DF.rudder * deg); const f = st.f * DF.flaps.at(-1) * deg; hinge(N.flapL, f); hinge(N.flapR, f); hinge(N.stickF, st.p * .16); hinge(N.stickR, st.p * .16);
      heads.t -= dt; if (heads.t < 0) { heads.t = 1.5 + 3 * Math.random(); heads.ta = (Math.random() - .5) * .5; heads.tb = (Math.random() - .5) * .6; } heads.a = follow(heads.a, heads.ta, dt, .35); heads.b = follow(heads.b, heads.tb, dt, .45); const w = Math.sin(st.t * 1.3) * .012; hinge(N.headF, look + heads.a + w + st.r * -.25); hinge(N.headR, look * .6 + heads.b - w + st.r * -.2);
      if (gearT !== st.gear) gearPose(gearT); if (wow !== st.wow) compress(wow); if (wow > 0 && gearT > .9) { st.wheel -= V * dt; for (const k of ['wheelL', 'wheelR', 'noseWheel']) hinge(N[k], st.wheel / X(k).r); }
      const want = rpm ?? (thr <= 0 && V < 1 ? F.prop.groundIdle : F.prop.rpm * (.80 + .20 * clamp(thr, 0, 1))), rps = e('np', want, 1.0) / 60; api.rpm = st.np; st.ang = (st.ang + rps * 2 * Math.PI * dt) % (2 * Math.PI); st.creep = ((st.creep || 0) + dt * .9) % (2 * Math.PI); hinge(N.prop, st.ang);
      const b = blur ?? sstep(.18, .55, rps * 2 * Math.PI / 60); st.blur = b; for (const q of blades) q.visible = b < .98; disc.visible = b > .02; dm.uniforms.uBlur.value = b; dm.uniforms.uPhase.value = st.creep;
      if (camPos) lod.update(camPos.distanceTo(_v.copy(group.position)));
      const L = lights ? 1 : 0, on = { navL: L, navR: L, navT: L, beacon: L * Math.pow(Math.max(0, Math.sin(st.t * 4.2)), 12), landLight: L * (gearT > .98 ? 1 : 0) }; for (const k in glow) glow[k].uniforms.uOn.value = on[k] ?? 0;
      disc.updateMatrixWorld(); dm.uniforms.uCtr.value.copy(disc.matrixWorld);
    },
    selfShadow(r, camera) { self.render(r, camera, group, sph); },
    setVariant, sound: new PistonSound(F.sound),
    dispose() { M.dispose(); self.dispose(); for (const t of Object.values(tex)) t.dispose(); det.dispose(); face.dispose(); api.crew.dispose(); root.traverse((o) => o.geometry?.dispose()); api.sound.stop(); },
  };
  gearPose(0); compress(0); root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; });
  // cloth helmets with goggles as in the 1950s to 80s; other people on every flight
  api.crew = await boardCrew({ root, materials: mats, lod, seed, seats: [{ body: 'pilotF', head: 'headF', gear: 'leather' }, { body: 'pilotR', head: 'headR', gear: 'leather' }] }); return api;
}
