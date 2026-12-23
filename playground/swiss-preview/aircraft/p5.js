// Pilatus P-5, artillery observation project of 1951, never built. Geometry and paint: tools/aircraft/p5_air.py, p5.py, p5_livery.py. Interface: see index.js. Sources and what is invented: p5.md.
import * as THREE from 'three';
import { AcMaterials, SelfShadow, Lod, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './p5/acmat.js?v=c1224m';
import { PistonSound } from './pistonsound.js?v=c1224m';
import { P5_FLIGHT } from './p5_flight.js?v=c1224m';
import { dials } from './dials.js?v=c1224m';
import { boardCrew } from './crew.js?v=c1224m';

const V_ = '1', url = (f) => new URL('./p5/' + f + '?v=' + V_, import.meta.url).href, D = Math.PI / 180, _v = new THREE.Vector3();
/** paint schemes; no paint of the project is documented: the first follows a display model on Wikimedia Commons, the second is imagined, see p5.md */
export const LIVERIES = { 'Field green KAB-304': 'kab304', 'Prototype silver (imagined)': 'silver' };
export const VARIANTS = Object.keys(LIVERIES);

export async function load({ renderer, uniforms, variant = VARIANTS[0], seed }) {
  if (!LIVERIES[variant]) variant = VARIANTS[0]; const tex = {}, skin = async (v) => (tex[v] ??= await loadTexture(url(`livery_${LIVERIES[v]}.webp`)));
  const [gltf, col, det] = await Promise.all([loadGLBZ(url('p5.glbz')), skin(variant), loadTexture(url('detail.webp'), { srgb: false, rg: true })]);
  const M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}, glow = {}; group.name = 'p5'; group.add(root);
  const mats = { paint: M.paint(col, det), parts: M.parts(), ...M.crew(), glass: M.glass([.74, .80, .78, .05]), screen: M.screen(dials()) }; mats.screen.uniforms.uOn.value = .55;   // dials are lit by daylight, they do not shine
  // matt field paint and doped cloth, not car lacquer: a dull, blurred coat
  mats.paint.fragmentShader = mats.paint.fragmentShader.replace('ac = 0.0036, Fc = 0.05 + 0.70 *', 'ac = 0.050, Fc = 0.028 + 0.42 *').replace('envRefl(reflect(-V, n), 0.015)', 'envRefl(reflect(-V, n), 0.22)').replace('mix(0.42, 0.55, black)', 'mix(0.56, 0.52, black)')
    .replace('Fc = 0.028 + 0.42 *', 'Fc = (0.028 + 0.42 * (1.0 - 0.75 * step(0.377, vUv.y) * step(vUv.y, 0.863))) *').replace('float black = 1.0', 'float fab = step(0.377, vUv.y) * step(vUv.y, 0.863); n = normalize(n + 0.05 * fab * near * vec3(sin(vUv.x * 9000.0), 0.0, sin(vUv.y * 9000.0))); float black = 1.0').replace('+ 0.35 * dirt', '+ 0.35 * dirt + 0.16 * fab');   // the atlas rows of wing and tail are cloth: duller, with a trace of weave
  root.traverse((o) => { if (o.name) N[o.name] = o; });
  root.traverse((o) => {
    if (!o.isMesh) return; const m = o.material.name; o.userData.kind = m;
    if (m === 'glow') { const k = o.parent.name; o.material = glow[k] = M.glow(k === 'navL' ? 0xff2a12 : k === 'navR' ? 0x18ff50 : 0xfff2dd, k.startsWith('nav') ? 3 : 9); } else o.material = mats[m];
    if (m === 'glass') o.renderOrder = 4;
  });
  const sph = new THREE.Vector3(0, 0, 1.4), extras = root.userData, lod = new Lod(root), R = P5_FLIGHT.prop.diameter / 2;
  const ax = new THREE.Vector3(...N.prop.userData.axis), dg = new THREE.CircleGeometry(R, 72); { const p = dg.attributes.position, u = dg.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / R / 2 + .5, p.getY(i) / R / 2 + .5); }
  dg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(dg.attributes.position.count * 4).fill(1), 4));
  const dm = M.disc(2, [2, 0, 2, 0]), disc = new THREE.Mesh(dg, dm); disc.position.copy(N.prop.position); disc.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), ax); disc.renderOrder = 5; root.add(disc);
  const blades = [N.blade0, N.blade1], self = new SelfShadow(S, 7); self.skip.add(disc);
  async function setVariant(name) { if (!LIVERIES[name]) name = VARIANTS[0]; api.variant = name; mats.paint.uniforms.uMap.value = await skin(name); }

  const st = { p: 0, r: 0, y: 0, f: 0, np: 0, ang: 0, wheel: 0, t: 0, creep: 0, w: 0 }, look = { t: 0, F: [0, 0], R: [0, 0] };
  const api = {
    group, flight: P5_FLIGHT, materials: M, nodes: N, extras, variant, lod,
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); thr, flaps 0..1; V m/s; wow = weight on wheels 0..1; the gear is fixed (gearT is ignored) */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, thr = 0, flaps = 0, V = 0, camPos = null, wow = 0, rpm = null, lights = true, blur = null } = {}) {
      st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v), F = P5_FLIGHT.deflection;
      e('p', clamp(pitch, -1, 1), .06); e('r', clamp(roll, -1, 1), .06); e('y', clamp(yaw, -1, 1), .07); e('f', clamp(flaps, 0, 1), .9); e('w', wow, .10);
      const el = -st.p * (st.p > 0 ? F.elevatorUp : F.elevatorDown) * D, ail = (v) => -v * (v > 0 ? F.aileronUp : F.aileronDown) * D; hinge(N.elevatorL, el); hinge(N.elevatorR, el); hinge(N.aileronL, ail(-st.r)); hinge(N.aileronR, ail(st.r)); hinge(N.rudder, st.y * F.rudder * D);
      for (const s of 'LR') { hinge(N['flap' + s], st.f * F.flaps[1] * D); hinge(N['gear' + s], N['gear' + s].userData.hang * (1 - st.w)); }
      for (const k of [0, 1]) { const n = N['stick' + k]; n.rotation.set(st.p * .16, 0, -st.r * .20); hinge(N['lever' + k], .35 - .8 * clamp(thr, 0, 1)); }
      if (wow > 0) { st.wheel -= V * dt; hinge(N.wheelL, st.wheel / .246); hinge(N.wheelR, st.wheel / .246); hinge(N.tailWheel, st.wheel / .100); } hinge(N.tailGear, wow > 0 ? st.y * N.tailGear.userData.steer : 0);
      look.t -= dt; if (look.t < 0) { look.t = 1.5 + 3 * Math.random(); look.F[1] = (Math.random() - .5) * .6; look.R[1] = .25 + (Math.random() - .5) * .9; } for (const k of 'FR') { look[k][0] = follow(look[k][0], look[k][1], dt, .4); hinge(N['head' + k], look[k][0] - st.r * .2); }
      // fixed-pitch wooden propeller on the crankshaft: the speed follows throttle and airspeed
      const Q = P5_FLIGHT.prop, vr = clamp(V / P5_FLIGHT.limits.vmo, 0, 1.2), want = rpm ?? (thr <= 0 && V < 1 ? Q.groundIdle : Math.max(Q.groundIdle + 950 * vr, (2180 + 320 * vr) * Math.pow(clamp(thr, .04, 1), .38))), w = e('np', want, .9) / 60 * 2 * Math.PI; st.ang = (st.ang + w * dt) % (2 * Math.PI); st.creep = (st.creep + dt * .9) % (2 * Math.PI); hinge(N.prop, st.ang);
      const b = blur ?? sstep(.25, .9, w / 60); for (const q of blades) q.visible = b < .98; disc.visible = b > .02; dm.uniforms.uBlur.value = b; dm.uniforms.uPhase.value = st.creep;
      if (camPos) lod.update(camPos.distanceTo(_v.copy(group.position))); for (const k in glow) glow[k].uniforms.uOn.value = lights && (!k.startsWith('landLight') || st.f > .3) ? 1 : 0;
      disc.updateMatrixWorld(); dm.uniforms.uCtr.value.copy(disc.matrixWorld);
    },
    selfShadow(r, camera) { self.render(r, camera, group, sph); },
    setVariant, sound: new PistonSound(P5_FLIGHT.sound),
    dispose() { api.crew?.clear(); M.dispose(); self.dispose(); for (const t of Object.values(tex)) t.dispose(); det.dispose(); mats.screen.uniforms.uScr.value.dispose(); root.traverse((o) => o.geometry?.dispose()); api.sound.stop(); },
  };
  root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; });
  api.crew = await boardCrew({ root, materials: mats, lod, seed, seats: [{ body: 'pilotF', head: 'headF', gear: 'leather', gearColor: '#4a3321' }, { body: 'pilotR', head: 'headR', gear: ['headset', 'cap'], gearColor: '#545a4d' }] }); return api;
}
