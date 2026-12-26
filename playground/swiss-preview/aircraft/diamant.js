// FFA Diamant 16.5, glass-fibre glider from Altenrhein. Geometry + livery: tools/aircraft/diamant.py, diamant_livery.py. Interface: see index.js. Sources: diamant.md.
import * as THREE from 'three';
import { AcMaterials, SelfShadow, Lod, recolour, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './acmat.js?v=c1227d';
import { boardCrew } from './crew.js?v=c1227d';
import { GliderSound } from './b4_sound.js?v=c1227d';
import { DIAMANT_FLIGHT } from './diamant_flight.js?v=c1227d';

const V_ = '2', url = (f) => new URL('./diamant/' + f + '?v=' + V_, import.meta.url).href, deg = Math.PI / 180, _v = new THREE.Vector3();
export const LIVERIES = { 'HB-994 white': 'hb994', 'HB-940 red nose': 'hb940' };
export const VARIANTS = Object.keys(LIVERIES);
// the pilot changes shirt and hat with the paint
const CREW = { hb940: { '#c9ccd0': '#8a3a34' } }, HAT = { hb940: '#4a5260' };

export async function load({ renderer, uniforms, variant = VARIANTS[0], seed = Math.floor(Math.random() * 2 ** 31) }) {
  if (!LIVERIES[variant]) variant = VARIANTS[0]; const tex = {}, skin = async (v) => (tex[v] ??= await loadTexture(url(`livery_${LIVERIES[v]}.webp`)));
  const [gltf, col, det] = await Promise.all([loadGLBZ(url('diamant.glbz')), skin(variant), loadTexture(url('detail.webp'), { srgb: false, rg: true })]);
  const M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}; group.name = 'diamant'; group.add(root);
  const mats = { paint: M.paint(col, det), parts: M.parts(), ...M.crew(), glass: M.glass([0.66, 0.80, 0.80, 0.05]) };
  // polished gel coat over glass cloth: long shallow waves from hand sanding instead of oil cans, seen only in the reflections
  mats.paint.fragmentShader = mats.paint.fragmentShader.replace('0.0085 * far', '0.0050 * far').replace('mix(0.42, 0.55, black)', 'mix(0.27, 0.45, black)');
  for (const m of [mats.parts, mats.cloth, mats.skin]) m.fragmentShader = m.fragmentShader.replace('i < 16', 'i < 40').replace('f / 16.0', 'f / 40.0').replace('s / 16.0', 's / 40.0').replace('n * (0.012 + 0.03', 'n * (0.024 + 0.04');      // smooth shadows on the cabin walls
  mats.skin.fragmentShader = mats.skin.fragmentShader.replace('vec3(1.03, 0.92, 0.89), vec3(0.97, 1.02, 1.02)', 'vec3(1.02, 0.97, 0.95), vec3(0.99, 1.01, 1.0)').replace('0.93 + 0.14 * t2', '0.975 + 0.05 * t2').replace('mix(0.12, 0.42 * dots, k)', 'mix(0.05, 0.16 * dots, k)');      // calmer complexion
  root.traverse((o) => { if (o.name) N[o.name] = o; });
  root.traverse((o) => { if (!o.isMesh) return; const m = o.material.name; o.userData.kind = m; o.material = mats[m]; if (m === 'glass') o.renderOrder = 4; });
  const sph = new THREE.Vector3(0, 0, .9), extras = root.userData, lod = new Lod(root), seats = [{ body: 'pilot', head: 'head', gear: '', shades: true }], self = new SelfShadow(S, 7.9);
  let crew = null; const dress = (v) => { recolour([N.pilot_w, N.pilot_m], CREW[LIVERIES[v]] ?? {}); seats[0].gearColor = HAT[LIVERIES[v]]; crew?.change(seed); }, AB = ['L', 'R', 'BL', 'BR'].map((k) => [N['spoiler' + k], N['spoiler' + k].position.y]), z0 = N.canopy.position.z;
  async function setVariant(name) { if (!LIVERIES[name]) name = VARIANTS[0]; api.variant = name; const t = await skin(name); mats.paint.uniforms.uMap.value = t; dress(name); }
  const st = { p: 0, r: 0, y: 0, ab: 0, can: 0, gear: -1, wheel: 0, t: 0, ht: 0, ha: 0, hb: 0, fl: 0 }, sound = new GliderSound(DIAMANT_FLIGHT.sound);
  function gearPose(t) {   // small doors first, then the wheel swings down out of the belly
    const door = sstep(0, .35, t), leg = sstep(.2, 1, t); for (const s of 'LR') hinge(N['gearDoor' + s], N['gearDoor' + s].userData.open * door); hinge(N.gear, -N.gear.userData.up * (1 - leg)); st.gear = t;
  }
  const api = {
    group, flight: DIAMANT_FLIGHT, eye: extras.eyeF, wheels: extras.cg[1] - extras.ground.nose[0],      // pilot's eye; height of the origin over the ground on its wheel (m)
    materials: M, nodes: N, extras, variant, lod,
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); gearT (1 = down), brake (airbrakes), canopy 0..1; V m/s; wow = weight on the wheel 0..1 */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, gearT = 0, V = 0, g = 1, camPos = null, brake = 0, wow = 0, look = 0, canopy = 0, flaps = 0 } = {}) {
      st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v), D = DIAMANT_FLIGHT.deflection;
      e('p', clamp(pitch, -1, 1), .06); e('r', clamp(roll, -1, 1), .06); e('y', clamp(yaw, -1, 1), .08); e('ab', clamp(brake, 0, 1), .22); e('can', clamp(canopy, 0, 1), .4); e('fl', clamp(flaps, -1, 1), .35);
      hinge(N.elevator, -st.p * (st.p > 0 ? D.elevatorUp : D.elevatorDown) * deg); const ail = (v) => -(v > 0 ? D.aileronUp : D.aileronDown) * v * deg; const fl = st.fl * D.flap * deg; hinge(N.flapL, fl); hinge(N.flapR, fl); hinge(N.aileronL, ail(-st.r) + fl * D.droop); hinge(N.aileronR, ail(st.r) + fl * D.droop); hinge(N.rudder, st.y * D.rudder * deg);
      for (const [o, y] of AB) o.position.y = y + st.ab * o.userData.rise; hinge(N.stick, st.p * .20); N.canopy.position.z = z0 - N.canopy.userData.slide * st.can;
      const moving = Math.abs(gearT - st.gear) > 1e-4 && gearT > .01 && gearT < .99 ? 1 : 0; if (gearT !== st.gear) gearPose(gearT); if (wow > 0) { st.wheel -= V * dt; hinge(N.wheel, st.wheel / N.wheel.userData.r); hinge(N.tailWheel, st.wheel / N.tailWheel.userData.r); }
      // the pilot looks into the turn and about for other gliders
      st.ht -= dt; if (st.ht < 0) { st.ht = 1.5 + 3 * Math.random(); st.ha = (Math.random() - .5) * .7; } st.hb = follow(st.hb, st.ha, dt, .4); hinge(N.head, clamp(look + st.hb + Math.sin(st.t * 1.2) * .012 - st.r * .2, -.5, .5));
      Object.assign(sound.state, { brake: st.ab, roll: wow, gear: moving, g }); if (camPos) lod.update(camPos.distanceTo(_v.copy(group.position)));
    },
    selfShadow(r, camera) { self.render(r, camera, group, sph); },
    setVariant, sound,
    dispose() { M.dispose(); self.dispose(); for (const t of Object.values(tex)) t.dispose(); det.dispose(); root.traverse((o) => o.geometry?.dispose()); sound.stop(); },
  };
  gearPose(0); root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; }); dress(variant); crew = api.crew = await boardCrew({ root, materials: mats, lod, seats, seed }); return api;
}
