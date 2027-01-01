// Dewoitine D.27 (built under licence by the federal works in Thun), no. 257 of the Swiss Air Force. Geometry + paint: tools/aircraft/d27.py,
// d27_air.py, d27_livery.py; sources: d27.md. Interface: see index.js.
import * as THREE from 'three';
import { boardCrew } from './crew.js?v=c1227j';
import { AcMaterials, SelfShadow, Lod, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './acmat.js?v=c1227j';
import { V12Sound } from './d27_sound.js?v=c1227j';
import { D27_FLIGHT } from './d27_flight.js?v=c1227j';
const V_ = 'h2', url = (f) => new URL('./d27/' + f + '?v=' + V_, import.meta.url).href, deg = Math.PI / 180, _v = new THREE.Vector3();
/** one paint scheme (tools/aircraft/d27_livery.py) */
export const LIVERIES = { 'Swiss Air Force no. 257': '257' };
export const VARIANTS = Object.keys(LIVERIES);

const pitchOf = ({ ground: { nose: a, main: b } }) => Math.atan2(b[0] - a[0], b[1] - a[1]), parked = (e) => { const p = pitchOf(e), b = e.ground.main; return -((b[0] - e.cg[1]) * Math.cos(p) - (b[1] - e.cg[2]) * Math.sin(p)); };
const swap = (m, ...q) => { for (const [a, b] of q) { if (!m.fragmentShader.includes(a)) console.warn('d27.js: shader text not found:', a); m.fragmentShader = m.fragmentShader.replace(a, b); } return m; };

export async function load({ renderer, uniforms, variant = VARIANTS[0], seed }) {
  if (!LIVERIES[variant]) variant = VARIANTS[0]; const tex = {}, skin = async (v) => (tex[v] ??= await loadTexture(url(`livery_${LIVERIES[v]}.webp`)));
  const [gltf, col, det] = await Promise.all([loadGLBZ(url('d27.glbz')), skin(variant), loadTexture(url('detail.webp'), { srgb: false, rg: true })]);
  const M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}; group.name = 'd27'; group.add(root);
  // bare duralumin sheet and silver dope: faint waves in the sheet, brushed shine
  const paint = swap(M.paint(col, det), ['n = normalize(n + 0.0125 * far * vec3(w1 + 0.5 * w2, w3, w2 + w3));', /* glsl */`
  float w4 = nse(mu * vec2(1.4, 1.7) + 57.0) - 0.5, bare = smoothstep(0.35, 0.7, flake);
  n = normalize(n + far * (0.007 + 0.010 * bare) * vec3(w1 + 0.5 * w2, w3 + 0.7 * w4, w2 + w3 + 0.8 * w4));
  rough = mix(max(rough, 0.40 + 0.30 * dirt), 0.27 + 0.40 * dirt + 0.05 * (nse(mu * vec2(9.0, 3.0) + 5.0) - 0.5) + 0.06 * clamp(2.0 * d.g - 1.0, 0.0, 1.0), bare); alb *= 1.0 + 0.08 * bare - 0.45 * dirt * bare;`],
    ['flake * (1.0 - dirt)', 'flake * (1.0 - dirt * (1.0 - 0.7 * bare))']);
  const mats = { paint, parts: M.parts(), ...M.crew(), glass: M.glass([0.74, 0.79, 0.76, 0.055]) };
  root.traverse((o) => { if (o.name) N[o.name] = o; });
  root.traverse((o) => {
    if (!o.isMesh) return; const m = o.material.name; o.userData.kind = m;
    o.material = mats[m];
    if (m === 'glass') o.renderOrder = 4; o.frustumCulled = true;
  });
  const R = D27_FLIGHT.prop.diameter / 2, sph = new THREE.Vector3(0, 0, .9), extras = root.userData, lod = new Lod(root), self = new SelfShadow(S, 8.6);
  // propeller disc
  const dg = new THREE.CircleGeometry(R, 72); { const p = dg.attributes.position, u = dg.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / R / 2 + .5, p.getY(i) / R / 2 + .5); }
  dg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(dg.attributes.position.count * 4).fill(1), 4));
  const dm = swap(M.disc(2, [1.1525 / R, .038 / R, 5, .01]), ['R = 1.194', `R = ${R.toFixed(3)}`], ['mix(vec3(0.012, 0.013, 0.015), vec3(0.20), clamp(band, 0.0, 1.0))', 'mix(vec3(0.014, 0.015, 0.017), vec3(0.50, 0.50, 0.47), clamp(band, 0.0, 1.0))']), disc = new THREE.Mesh(dg, dm); disc.position.copy(N.prop.position); disc.renderOrder = 5; root.add(disc); self.skip.add(disc);

  /** change the paint; resolves when the texture is there */
  async function setVariant(name) { if (!LIVERIES[name]) name = VARIANTS[0]; api.variant = name; mats.paint.uniforms.uMap.value = await skin(name); }
  const heads = { t: 0, a: 0, ta: 0 }, st = { p: 0, r: 0, y: 0, np: 0, ang: 0, wheel: 0, t: 0, blur: 0 };
  const snd = new V12Sound(D27_FLIGHT.sound);
  const api = {
    group, flight: D27_FLIGHT, materials: M, nodes: N, extras, variant, lod,
    /** eye of the pilot (own frame), and height of the origin above the ground on wheels and tail skid */
    eye: extras.eye, wheels: parked(extras), parkedPitch: pitchOf(extras),
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); thr 0..1; V m/s; wow = weight on wheels 0..1 */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, thr = 0, V = 0, camPos = null, wow = 0, rpm = null, blur = null, look = 0 } = {}) {
      st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v); e('p', clamp(pitch, -1, 1), .06); e('r', clamp(roll, -1, 1), .06); e('y', clamp(yaw, -1, 1), .07); 
      // the tail skid turns with the rudder
      const D = D27_FLIGHT.deflection, el = st.p * (st.p > 0 ? D.elevatorUp : D.elevatorDown), aL = -st.r * (st.r > 0 ? D.aileronDown : D.aileronUp), aR = st.r * (st.r > 0 ? D.aileronUp : D.aileronDown);
      hinge(N.aileronL, -aL * deg); hinge(N.aileronR, -aR * deg);
      hinge(N.elevatorL, -el * deg); hinge(N.elevatorR, -el * deg); hinge(N.rudder, st.y * D.rudder * deg); hinge(N.tailWheel, wow > 0 ? st.y * 18 * deg : 0); hinge(N.pedals, -st.y * .25);
      N.stick.rotation.set(st.p * .16, 0, -st.r * .14); heads.t -= dt; if (heads.t < 0) { heads.t = 1.5 + 3 * Math.random(); heads.ta = (Math.random() - .5) * .6; } heads.a = follow(heads.a, heads.ta, dt, .35); hinge(N.head, look + heads.a - st.r * .25);
      if (wow > 0) { st.wheel -= V * dt; hinge(N.wheelL, st.wheel / .375); hinge(N.wheelR, st.wheel / .375); }
      const want = rpm ?? (thr <= 0 && V < 1 ? D27_FLIGHT.prop.groundIdle : D27_FLIGHT.prop.rpm * (.62 + .38 * clamp(thr, 0, 1))), rps = e('np', want, 1.0) / 60; st.ang = (st.ang + rps * 2 * Math.PI * dt) % (2 * Math.PI); st.creep = ((st.creep || 0) + dt * 1.1) % (2 * Math.PI); hinge(N.prop, -st.ang);
      const b = blur ?? sstep(.25, .9, rps * 2 * Math.PI / 60); st.blur = b; N.prop.visible = b < .98; disc.visible = b > .02; dm.uniforms.uBlur.value = b; dm.uniforms.uPhase.value = -st.creep;
      if (camPos) lod.update(camPos.distanceTo(_v.copy(group.position)));
      disc.updateMatrixWorld(); dm.uniforms.uCtr.value.copy(disc.matrixWorld);
    },
    selfShadow(r, camera) { self.render(r, camera, group, sph); },
    get propRpm() { return st.np; }, setVariant, sound: snd,
    dispose() { api.crew?.dispose(); M.dispose(); self.dispose(); for (const t of Object.values(tex)) t.dispose(); det.dispose(); root.traverse((o) => o.geometry?.dispose()); api.sound.stop(); },
  };
  api.crew = await boardCrew({ root, materials: mats, lod, seed, seats: [{ body: 'pilot', head: 'head', gear: 'leather' }] }); root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; }); return api;
}
