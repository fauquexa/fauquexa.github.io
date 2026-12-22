// Pilatus B4-PC11AF, all-metal aerobatic glider. Geometry + livery: tools/aircraft/b4.py, b4_livery.py. Interface: see index.js. Sources: b4.md.
import * as THREE from 'three';
import { AcMaterials, SelfShadow, Lod, recolour, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './b4/acmat.js?v=c1223e';
import { boardCrew } from './crew.js?v=c1223e';
import { GliderSound } from './b4_sound.js?v=c1223e';
import { B4_FLIGHT } from './b4_flight.js?v=c1223e';

const V_ = '6', url = (f) => new URL('./b4/' + f + '?v=' + V_, import.meta.url).href, deg = Math.PI / 180, _v = new THREE.Vector3();
export const LIVERIES = { 'Swiss HB-1505': 'swiss', 'D-4255': 'german', 'F-CINH lightning': 'lightning' };
export const VARIANTS = Object.keys(LIVERIES);
// the pilot changes shirt and hat with the paint
const CREW = { german: { '#8fa3b8': '#3a4654', '#8c8069': '#6f6658' }, lightning: { '#8fa3b8': '#c9c6bb' } }, HAT = { german: '#4a5260', lightning: '#a83a3a' };

export async function load({ renderer, uniforms, variant = VARIANTS[0], seed = Math.floor(Math.random() * 2 ** 31) }) {
  if (!LIVERIES[variant]) variant = VARIANTS[0]; const tex = {}, skin = async (v) => (tex[v] ??= await loadTexture(url(`livery_${LIVERIES[v]}.webp`)));
  const [gltf, col, det] = await Promise.all([loadGLBZ(url('b4.glbz')), skin(variant), loadTexture(url('detail.webp'), { srgb: false, rg: true })]);
  const M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}; group.name = 'b4'; group.add(root);
  const mats = { paint: M.paint(col, det), parts: M.parts(), ...M.crew(), glass: M.glass([0.66, 0.80, 0.80, 0.05]) };
  // thin sheet over ribs: shallow oil cans between the rows of rivets, seen only in the reflections
  mats.paint.fragmentShader = mats.paint.fragmentShader.replace('vUv * 10.37', 'vUv * 8.2').replace('0.0085 * far', '0.0135 * far').replace('vec3 col = lit(', 'vec3 oc = vec3(sin(mu.x * 13.9) * sin(mu.y * 9.0 + 1.0), 0.0, cos(mu.y * 15.7) * cos(mu.x * 6.9)) * (0.3 + nse(mu * 1.7 + 3.0)); n = normalize(n + 0.0165 * far * oc);\n  vec3 col = lit(');
  for (const m of [mats.parts, mats.cloth, mats.skin]) m.fragmentShader = m.fragmentShader.replace('i < 16', 'i < 40').replace('f / 16.0', 'f / 40.0').replace('s / 16.0', 's / 40.0').replace('n * (0.012 + 0.03', 'n * (0.024 + 0.04');      // smooth shadows on the cabin walls
  mats.skin.fragmentShader = mats.skin.fragmentShader.replace('vec3(1.03, 0.92, 0.89), vec3(0.97, 1.02, 1.02)', 'vec3(1.02, 0.97, 0.95), vec3(0.99, 1.01, 1.0)').replace('0.93 + 0.14 * t2', '0.975 + 0.05 * t2').replace('mix(0.12, 0.42 * dots, k)', 'mix(0.05, 0.16 * dots, k)');      // calmer complexion
  root.traverse((o) => { if (o.name) N[o.name] = o; });
  root.traverse((o) => { if (!o.isMesh) return; const m = o.material.name; o.userData.kind = m; o.material = mats[m]; if (m === 'glass') o.renderOrder = 4; });
  const sph = new THREE.Vector3(0, 0, .9), extras = root.userData, lod = new Lod(root), seats = [{ body: 'pilot', head: 'head', gear: 'sunhat', shades: true }], self = new SelfShadow(S, 7.9);
  let crew = null; const dress = (v) => { recolour([N.pilot_w, N.pilot_m], CREW[LIVERIES[v]] ?? {}); seats[0].gearColor = HAT[LIVERIES[v]]; crew?.change(seed); }, y0 = { L: N.spoilerL.position.y, R: N.spoilerR.position.y };
  async function setVariant(name) { if (!LIVERIES[name]) name = VARIANTS[0]; api.variant = name; const t = await skin(name); mats.paint.uniforms.uMap.value = t; dress(name); }
  const st = { p: 0, r: 0, y: 0, ab: 0, can: 0, gear: -1, wheel: 0, t: 0, ht: 0, ha: 0, hb: 0 }, sound = new GliderSound(B4_FLIGHT.sound);
  function gearPose(t) {   // small doors first, then the wheel swings forward and down
    const door = sstep(0, .35, t), leg = sstep(.2, 1, t); for (const s of 'LR') hinge(N['gearDoor' + s], N['gearDoor' + s].userData.open * door); hinge(N.gear, -N.gear.userData.up * (1 - leg)); st.gear = t;
  }
  const api = {
    group, flight: B4_FLIGHT, eye: extras.eyeF, wheels: extras.cg[1] - extras.ground.nose[0],      // pilot's eye; height of the origin over the ground on its wheel (m)
    materials: M, nodes: N, extras, variant, lod,
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); gearT (1 = down), brake (airbrakes), canopy 0..1; V m/s; wow = weight on the wheel 0..1 */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, gearT = 0, V = 0, g = 1, camPos = null, brake = 0, wow = 0, look = 0, canopy = 0 } = {}) {
      st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v), D = B4_FLIGHT.deflection;
      e('p', clamp(pitch, -1, 1), .06); e('r', clamp(roll, -1, 1), .06); e('y', clamp(yaw, -1, 1), .08); e('ab', clamp(brake, 0, 1), .22); e('can', clamp(canopy, 0, 1), .4);
      hinge(N.elevator, -st.p * (st.p > 0 ? D.elevatorUp : D.elevatorDown) * deg); const ail = (v) => -(v > 0 ? D.aileronUp : D.aileronDown) * v * deg; hinge(N.aileronL, ail(-st.r)); hinge(N.aileronR, ail(st.r)); hinge(N.rudder, st.y * D.rudder * deg);
      for (const s of 'LR') { N['spoiler' + s].position.y = y0[s] + st.ab * N['spoiler' + s].userData.rise; } hinge(N.stick, st.p * .20); hinge(N.canopy, N.canopy.userData.open * st.can);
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
