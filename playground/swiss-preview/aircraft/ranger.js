// ADS 95 Ranger, reconnaissance drone of the Swiss Air Force. Geometry + paint: tools/aircraft/ranger.py, ranger_air.py, ranger_livery.py; sources:
// ranger.md. Interface: see index.js. No crew and no cockpit: the inside view is that of the camera ball.
import * as THREE from 'three';
import { AcMaterials, SelfShadow, Lod, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './ranger/acmat.js?v=c1227a';
import { TwoStrokeSound } from './ranger_sound.js?v=c1227a';
import { RANGER_FLIGHT } from './ranger_flight.js?v=c1227a';
const V_ = '1', url = (f) => new URL('./ranger/' + f + '?v=' + V_, import.meta.url).href, deg = Math.PI / 180, _v = new THREE.Vector3();
/** paint schemes: one colour texture each (tools/aircraft/ranger_livery.py) */
export const LIVERIES = { 'Dayglow orange, D-109': 'd109', 'Red markings, D-129': 'd129' };
export const VARIANTS = Object.keys(LIVERIES);
const pitchOf = ({ ground: { nose: a, main: b } }) => Math.atan2(b[0] - a[0], b[1] - a[1]), parked = (e) => { const p = pitchOf(e), b = e.ground.main; return -((b[0] - e.cg[1]) * Math.cos(p) - (b[1] - e.cg[2]) * Math.sin(p)); };
const swap = (m, ...q) => { for (const [a, b] of q) { if (!m.fragmentShader.includes(a)) console.warn('ranger.js: shader text not found:', a); m.fragmentShader = m.fragmentShader.replace(a, b); } return m; };

export async function load({ renderer, uniforms, variant = VARIANTS[0] }) {
  if (!LIVERIES[variant]) variant = VARIANTS[0]; const tex = {}, skin = async (v) => (tex[v] ??= await loadTexture(url(`livery_${LIVERIES[v]}.webp`)));
  const [gltf, col, det] = await Promise.all([loadGLBZ(url('ranger.glbz')), skin(variant), loadTexture(url('detail.webp'), { srgb: false, rg: true })]);
  const M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}; group.name = 'ranger'; group.add(root);
  // composite skin under satin paint: smoother than sheet metal, shine from the roughness map
  const paint = swap(M.paint(col, det), ['n = normalize(n + 0.0125 * far * vec3(w1 + 0.5 * w2, w3, w2 + w3));', /* glsl */`
  n = normalize(n + far * 0.0035 * vec3(w1 + 0.5 * w2, w3, w2 + w3));
  rough = max(rough, 0.37 + 0.30 * dirt + 0.05 * (nse(mu * vec2(9.0, 3.0) + 5.0) - 0.5));`]);
  const mats = { paint, parts: M.parts() }, glow = {}; root.traverse((o) => { if (o.name) N[o.name] = o; });
  root.traverse((o) => { if (!o.isMesh) return; const m = o.material.name; o.userData.kind = m; if (m === 'glow') { const k = o.parent.name; o.material = glow[k] = M.glow(k === 'navL' ? 0xff2a12 : k === 'navR' ? 0x18ff50 : 0xfff2dd, k === 'strobe' ? 9 : 4); } else o.material = mats[m]; });
  const F = RANGER_FLIGHT, R = F.prop.diameter / 2, extras = root.userData, lod = new Lod(root), self = new SelfShadow(S, 4.1), sph = new THREE.Vector3(0, 0, .75);
  const dg = new THREE.CircleGeometry(R, 72); { const p = dg.attributes.position, u = dg.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / R / 2 + .5, p.getY(i) / R / 2 + .5); }
  dg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(dg.attributes.position.count * 4).fill(1), 4));
  const dm = swap(M.disc(2, [.955, .045, 1, .01]), ['R = 1.194', `R = ${R.toFixed(3)}`], ['mix(0.12, 0.225,', 'mix(0.052, 0.080,'], ['mix(vec3(0.012, 0.013, 0.015), vec3(0.20), clamp(band, 0.0, 1.0))', 'mix(vec3(0.17, 0.18, 0.18), vec3(0.38, 0.39, 0.38), clamp(band, 0.0, 1.0))']), disc = new THREE.Mesh(dg, dm); disc.position.copy(N.prop.position); disc.renderOrder = 5; root.add(disc); self.skip.add(disc);
  const blades = [N.blade0, N.blade1], st = { p: 0, r: 0, y: 0, f: 0, np: 0, ang: 0, t: 0, blur: 0, az: 0, el: 0 };
  async function setVariant(name) { if (!LIVERIES[name]) name = VARIANTS[0]; api.variant = name; mats.paint.uniforms.uMap.value = await skin(name); }
  const api = {
    group, flight: F, materials: M, nodes: N, extras, variant, lod,
    /** eye in front of the camera ball; height of the origin above the ground when standing on the three skids */
    eye: extras.eyeF, wheels: parked(extras), parkedPitch: pitchOf(extras),
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); thr, flaps 0..1; V m/s; wow = weight on the skids 0..1; the skids do not fold */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, thr = 0, flaps = 0, V = 0, camPos = null, wow = 0, rpm = null, lights = true, blur = null, look = 0 } = {}) {
      st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v); e('p', clamp(pitch, -1, 1), .05); e('r', clamp(roll, -1, 1), .05); e('y', clamp(yaw, -1, 1), .06); e('f', clamp(flaps, 0, 1), .8);
      const D = F.deflection, el = -st.p * (st.p > 0 ? D.elevatorUp : D.elevatorDown) * deg, ail = (v) => -(v > 0 ? D.aileronUp : D.aileronDown) * v * deg; for (const s of 'LR') { hinge(N['elevator' + s], el); hinge(N['aileron' + s], ail(s === 'L' ? -st.r : st.r)); hinge(N['rudder' + s], st.y * D.rudder * deg); hinge(N['flap' + s], st.f * N['flap' + s].userData.max); }
      // the camera ball looks about, a little downwards in flight
      const fly = 1 - clamp(wow, 0, 1); hinge(N.ballAz, e('az', look + fly * (.55 * Math.sin(st.t * .21) + .25 * Math.sin(st.t * .083 + 1)), .8)); hinge(N.ball, e('el', -fly * (.38 + .16 * Math.sin(st.t * .13)), .8));
      const want = rpm ?? (thr <= 0 && V < 1 ? F.prop.groundIdle : 3000 + 2600 * clamp(thr, 0, 1)), rps = e('np', want, .5) / 60; st.ang = (st.ang + rps * 2 * Math.PI * dt) % (2 * Math.PI); st.creep = ((st.creep || 0) + dt * 1.1) % (2 * Math.PI); hinge(N.prop, st.ang);
      const b = blur ?? sstep(.25, .9, rps * 2 * Math.PI / 60); st.blur = b; for (const q of blades) q.visible = b < .98; disc.visible = b > .02; dm.uniforms.uBlur.value = b; dm.uniforms.uPhase.value = st.creep;
      if (camPos) { const d = camPos.distanceTo(_v.copy(group.position)); lod.update(d); N.skidN.visible = N.ballAz.visible = N.ball.visible = d > .75; }      // the drone's own camera sees neither itself nor the leg in front of it
      const f = st.t % 1.1 < .07 ? 1 : 0, on = { navL: 1, navR: 1, tailL: 1, tailR: 1, strobe: f }; for (const k in glow) glow[k].uniforms.uOn.value = lights ? on[k] ?? 0 : 0;
      disc.updateMatrixWorld(); dm.uniforms.uCtr.value.copy(disc.matrixWorld);
    },
    selfShadow(r, camera) { self.render(r, camera, group, sph); },
    setVariant, sound: new TwoStrokeSound(F.sound),
    dispose() { M.dispose(); self.dispose(); for (const t of Object.values(tex)) t.dispose(); det.dispose(); root.traverse((o) => o.geometry?.dispose()); api.sound.stop(); },
  };
  root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; }); return api;
}
