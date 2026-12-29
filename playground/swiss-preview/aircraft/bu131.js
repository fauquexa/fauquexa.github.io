// Bücker Bü 131 B Jungmann (Dornier-Werke Altenrhein), A-43 of the Swiss Air Force. Geometry + paint: tools/aircraft/bu131.py,
// bu131_air.py, bu131_livery.py; sources: bu131.md. Interface: see index.js.
import * as THREE from 'three';
import { boardCrew } from './crew.js?v=c1227h';
import { AcMaterials, SelfShadow, Lod, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './acmat.js?v=c1227h';
import { V8Sound } from './p1_sound.js?v=c1227h';
import { BU131_FLIGHT } from './bu131_flight.js?v=c1227h';
const V_ = 'h1', url = (f) => new URL('./bu131/' + f + '?v=' + V_, import.meta.url).href, deg = Math.PI / 180, _v = new THREE.Vector3();
/** one paint scheme (tools/aircraft/bu131_livery.py) */
export const LIVERIES = { 'Swiss Air Force A-43': 'a43' };
export const VARIANTS = Object.keys(LIVERIES);

const pitchOf = ({ ground: { nose: a, main: b } }) => Math.atan2(b[0] - a[0], b[1] - a[1]), parked = (e) => { const p = pitchOf(e), b = e.ground.main; return -((b[0] - e.cg[1]) * Math.cos(p) - (b[1] - e.cg[2]) * Math.sin(p)); };
const swap = (m, ...q) => { for (const [a, b] of q) { if (!m.fragmentShader.includes(a)) console.warn('bu131.js: shader text not found:', a); m.fragmentShader = m.fragmentShader.replace(a, b); } return m; };

export async function load({ renderer, uniforms, variant = VARIANTS[0], seed }) {
  if (!LIVERIES[variant]) variant = VARIANTS[0]; const tex = {}, skin = async (v) => (tex[v] ??= await loadTexture(url(`livery_${LIVERIES[v]}.webp`)));
  const [gltf, col, det] = await Promise.all([loadGLBZ(url('bu131.glbz')), skin(variant), loadTexture(url('detail.webp'), { srgb: false, rg: true })]);
  const M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}; group.name = 'bu131'; group.add(root);
  // doped and varnished fabric: soft gloss
  const paint = swap(M.paint(col, det), ['n = normalize(n + 0.0125 * far * vec3(w1 + 0.5 * w2, w3, w2 + w3));', /* glsl */`n = normalize(n + 0.006 * far * vec3(w1 + 0.5 * w2, w3, w2 + w3)); rough = mix(0.30, 0.72, clamp(rough, 0.0, 1.0));`]);
  const mats = { paint, parts: M.parts(), ...M.crew(), glass: M.glass([0.74, 0.79, 0.76, 0.055]) };
  root.traverse((o) => { if (o.name) N[o.name] = o; });
  root.traverse((o) => {
    if (!o.isMesh) return; const m = o.material.name; o.userData.kind = m;
    o.material = mats[m];
    if (m === 'glass') o.renderOrder = 4; o.frustumCulled = true;
  });
  const R = BU131_FLIGHT.prop.diameter / 2, sph = new THREE.Vector3(0, 0, .9), extras = root.userData, lod = new Lod(root), self = new SelfShadow(S, 8.4);
  // propeller disc
  const dg = new THREE.CircleGeometry(R, 72); { const p = dg.attributes.position, u = dg.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / R / 2 + .5, p.getY(i) / R / 2 + .5); }
  dg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(dg.attributes.position.count * 4).fill(1), 4));
  const dm = swap(M.disc(2, [.10 / R, .058 / R, 5, .01]), ['R = 1.194', `R = ${R.toFixed(3)}`], ['mix(vec3(0.012, 0.013, 0.015), vec3(0.20), clamp(band, 0.0, 1.0))', 'vec3(0.30, 0.17, 0.075)']), disc = new THREE.Mesh(dg, dm); disc.position.copy(N.prop.position); disc.renderOrder = 5; root.add(disc); self.skip.add(disc);

  /** change the paint; resolves when the texture is there */
  async function setVariant(name) { if (!LIVERIES[name]) name = VARIANTS[0]; api.variant = name; mats.paint.uniforms.uMap.value = await skin(name); }
  const heads = { t: 0, a: 0, ta: 0 }, st = { p: 0, r: 0, y: 0, np: 0, ang: 0, wheel: 0, t: 0, blur: 0 };
  // engine in front of two open cockpits: the wind and the four short exhaust stubs are close, but the seat must not drown everything
  const snd = new V8Sound(BU131_FLIGHT.sound), sndUp = snd.update.bind(snd), lev = BU131_FLIGHT.sound.level; snd.update = (o, ...q) => { snd.p.level = o?.inside ? lev * .55 : lev; sndUp(o, ...q); };
  const rods = ['rodL', 'rodR'].map((k) => [N[k], N[k].position.y]);
  const api = {
    group, flight: BU131_FLIGHT, materials: M, nodes: N, extras, variant, lod,
    /** eye of the pilot in the rear seat (own frame), and height of the origin above the ground on its three wheels */
    eye: extras.eyeR, eyeFront: extras.eyeF, wheels: parked(extras), parkedPitch: pitchOf(extras),
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); thr 0..1; V m/s; wow = weight on wheels 0..1 */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, thr = 0, V = 0, camPos = null, wow = 0, rpm = null, blur = null, look = 0 } = {}) {
      st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v); e('p', clamp(pitch, -1, 1), .06); e('r', clamp(roll, -1, 1), .06); e('y', clamp(yaw, -1, 1), .07); 
      // ailerons on all four wing panels, upper and lower ones joined by a push rod; the tail wheel turns with the rudder
      const D = BU131_FLIGHT.deflection, el = st.p * (st.p > 0 ? D.elevatorUp : D.elevatorDown), aL = -st.r * (st.r > 0 ? D.aileronDown : D.aileronUp), aR = st.r * (st.r > 0 ? D.aileronUp : D.aileronDown);
      for (const k of 'UL') { hinge(N[`aileron${k}L`], -aL * deg); hinge(N[`aileron${k}R`], -aR * deg); } rods.forEach(([o, y], i) => { o.position.y = y + .055 * Math.sin((i ? aR : aL) * deg); });
      hinge(N.elevatorL, -el * deg); hinge(N.elevatorR, -el * deg); hinge(N.rudder, st.y * D.rudder * deg); hinge(N.tailWheel, wow > 0 ? st.y * 18 * deg : 0); hinge(N.pedalsF, -st.y * .25); hinge(N.pedalsR, -st.y * .25);
      for (const k of 'FR') N['stick' + k].rotation.set(st.p * .16, 0, -st.r * .14); heads.t -= dt; if (heads.t < 0) { heads.t = 1.5 + 3 * Math.random(); heads.ta = (Math.random() - .5) * .5; } heads.a = follow(heads.a, heads.ta, dt, .35); hinge(N.headR, look + heads.a - st.r * .25); hinge(N.headF, -heads.a * .8 - st.r * .2);
      if (wow > 0) { st.wheel -= V * dt; hinge(N.wheelL, st.wheel / .210); hinge(N.wheelR, st.wheel / .210); hinge(N.tailRoll, st.wheel / .078); }
      const want = rpm ?? (thr <= 0 && V < 1 ? BU131_FLIGHT.prop.groundIdle : BU131_FLIGHT.prop.rpm * (.62 + .38 * clamp(thr, 0, 1))), rps = e('np', want, 1.0) / 60; st.ang = (st.ang + rps * 2 * Math.PI * dt) % (2 * Math.PI); st.creep = ((st.creep || 0) + dt * 1.1) % (2 * Math.PI); hinge(N.prop, -st.ang);
      const b = blur ?? sstep(.25, .9, rps * 2 * Math.PI / 60); st.blur = b; N.prop.visible = b < .98; disc.visible = b > .02; dm.uniforms.uBlur.value = b; dm.uniforms.uPhase.value = -st.creep;
      if (camPos) { const d = camPos.distanceTo(_v.copy(group.position)); lod.update(d); N.tailWires.visible = d < 8; }      // thinner than a pixel further off
      disc.updateMatrixWorld(); dm.uniforms.uCtr.value.copy(disc.matrixWorld);
    },
    selfShadow(r, camera) { self.render(r, camera, group, sph); },
    get propRpm() { return st.np; }, setVariant, sound: snd,
    dispose() { api.crew?.dispose(); M.dispose(); self.dispose(); for (const t of Object.values(tex)) t.dispose(); det.dispose(); root.traverse((o) => o.geometry?.dispose()); api.sound.stop(); },
  };
  api.crew = await boardCrew({ root, materials: mats, lod, seed, seats: [{ body: 'pilotF', head: 'headF', gear: 'leather' }, { body: 'pilotR', head: 'headR', gear: 'leather' }] }); root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; }); return api;
}
