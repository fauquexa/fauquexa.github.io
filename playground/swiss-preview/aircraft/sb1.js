// SB-1, design study of 1939 (never built). Geometry + livery: tools/aircraft/sb1_air.py, sb1.py, sb1_livery.py. Interface: see index.js. Documented and invented parts: sb1.md. Structure as sb1.js.
import * as THREE from 'three';
import { AcMaterials, SelfShadow, Lod, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './sb1/acmat.js?v=c1224g';
import { boardCrew } from './crew.js?v=c1224g';
import { InvertedVSound } from './sb1_sound.js?v=c1224g';
import { SB1_FLIGHT } from './sb1_flight.js?v=c1224g';

const V_ = '7', url = (f) => new URL('./sb1/' + f + '?v=' + V_, import.meta.url).href;
const deg = Math.PI / 180, _v = new THREE.Vector3(), RP = 1.375;
export const LIVERIES = { 'Study 1939, X-HB-ETH': 'eth', 'What if: trials 1940': '1940' };
export const VARIANTS = Object.keys(LIVERIES);

export async function load({ renderer, uniforms, variant = VARIANTS[0], seed }) {
  if (!LIVERIES[variant]) variant = VARIANTS[0]; const tex = {}, skin = async (v) => (tex[v] ??= await loadTexture(url(`livery_${LIVERIES[v]}.webp`)));
  const [gltf, col, det] = await Promise.all([loadGLBZ(url('sb1.glbz')), skin(variant), loadTexture(url('detail.webp'), { srgb: false, rg: true })]);
  const M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}; group.name = 'sb1'; group.add(root);
  const mats = { paint: M.paint(col, det), parts: M.parts(), ...M.crew(), glass: M.glass([0.74, 0.80, 0.76, 0.05]) }, glow = {}; root.traverse((o) => { if (o.name) N[o.name] = o; }); N.headF = N.headL; N.pilotF = N.pilotL;
  // bare aluminium sheet: smoother than metallic paint, and it shows the dents between the rivet rows more clearly
  { const f = mats.paint.fragmentShader, g = f.replace('rough - 0.12 * flake', 'rough - 0.12 * flake - 0.08 * smoothstep(0.75, 1.0, flake)').replace('0.0125 * far', '(0.0125 + 0.008 * smoothstep(0.75, 1.0, flake)) * far'); if (f === g) console.warn('sb1: paint shader changed, metal finish not applied'); mats.paint.fragmentShader = g; }
  root.traverse((o) => {
    if (!o.isMesh) return; const m = o.material.name; o.userData.kind = m;
    if (m === 'glow') { const k = o.parent.name; glow[k] ??= M.glow(k === 'navL' ? 0xff2a12 : k === 'navR' ? 0x18ff50 : 0xfff2dd, 4); o.material = glow[k]; } else o.material = mats[m];
    if (m === 'glass') o.renderOrder = 4;
  });
  const sph = new THREE.Vector3(0, 0, 1.6), extras = root.userData, lod = new Lod(root), self = new SelfShadow(S, 9.4), LR = ['L', 'R'], D = SB1_FLIGHT.deflection;
  // one disc per propeller
  const props = LR.map((s) => { const P = N['prop' + s], dg = new THREE.CircleGeometry(RP, 72), p = dg.attributes.position, u = dg.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / (2 * RP) + .5, p.getY(i) / (2 * RP) + .5); dg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(p.count * 4).fill(1), 4));
    const dm = M.disc(2, [2, 0, 2, 0], 2.1), disc = new THREE.Mesh(dg, dm); disc.position.copy(P.position); disc.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...P.userData.axis)); disc.renderOrder = 5; root.add(disc); self.skip.add(disc); return { P, dg, dm, disc, blades: [N[`blade${s}0`], N[`blade${s}1`]] }; });
  const base = {}; for (const k of ['pistonL', 'pistonR', 'slatL0', 'slatL1', 'slatR0', 'slatR1']) base[k] = N[k].position.clone();
  const G = extras.ground, gp = Math.atan2(G.main[0] - G.nose[0], G.main[1] - G.nose[1]);
  const st = { p: 0, r: 0, y: 0, f: 0, sl: 0, np: 0, w: 1, ang: 0, creep: 0, wheel: 0, t: 0 }, look = LR.map(() => ({ a: 0, to: 0, t: 1 }));
  async function setVariant(name) { if (!LIVERIES[name]) name = VARIANTS[0]; api.variant = name; mats.paint.uniforms.uMap.value = await skin(name); }
  const api = {
    group, flight: SB1_FLIGHT, materials: M, nodes: N, extras, variant, lod,
    eye: [extras.eyeL[0], extras.eyeL[1] + .05, extras.eyeL[2] + .03], eyePitch: -.35,           // pilot's eye (left seat)
    // tail-wheel aircraft: extras.ground.nose = contact of the main wheels, .main = contact of the tail wheel; parked nose-up by groundPitch (radians); wheels = height of the origin above the ground then, wheelsLevel = with the tail up
    tailwheel: true, groundPitch: gp, wheels: -((G.nose[0] - extras.cg[1]) * Math.cos(gp) - (G.nose[1] - extras.cg[2]) * Math.sin(gp)), wheelsLevel: extras.cg[1] - G.nose[0],
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); thr, flaps 0..1; V m/s; alpha degrees; wow = weight on wheels 0..1. The gear is fixed: gearT is ignored. rpm = propeller speed (both turn the same way) */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, thr = 0, flaps = 0, V = 0, alpha = null, camPos = null, wow = 0, rpm = null, lights = true, blur = null, look: lk = 0, slats = null } = {}) {
      st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v); e('p', clamp(pitch, -1, 1), .10); e('r', clamp(roll, -1, 1), .10); e('y', clamp(yaw, -1, 1), .11); e('f', clamp(flaps, 0, 1), 1.6); e('w', clamp(wow, 0, 1), .12);
      const el = -st.p * (st.p > 0 ? D.elevatorUp : D.elevatorDown) * deg, ru = st.y * D.rudder * deg, ail = (v) => (st.f * D.aileronDroop - (v > 0 ? D.aileronUp : D.aileronDown) * v) * deg;
      for (const s of LR) { hinge(N['elevator' + s], el); hinge(N['rudder' + s], ru); hinge(N['flap' + s], st.f * D.flaps[1] * deg); } hinge(N.aileronR, ail(st.r)); hinge(N.aileronL, ail(-st.r));
      // the slats open by themselves when the suction at the nose is strong enough
      const a = alpha ?? (V > 1 && V < 27 ? 12 : 0), sl = e('sl', slats ?? sstep(D.slatAlpha - 2, D.slatAlpha + 2, a), .15); for (const k in base) if (k.startsWith('slat')) { N[k].position.copy(base[k]); N[k].position.z -= .075 * sl; N[k].position.y -= .028 * sl; }
      // oil-air legs: modelled standing on the ground; in flight the arms swing down and the piston follows
      for (const s of LR) { hinge(N['arm' + s], N['arm' + s].userData.drop * (1 - st.w)); const n = N['piston' + s], u = n.userData, k = u.drop * (1 - st.w); n.position.copy(base['piston' + s]); n.position.x += u.axis[0] * k; n.position.y += u.axis[1] * k; n.position.z += u.axis[2] * k; }
      hinge(N.tailLeg, -st.y * 25 * deg * st.w); if (wow > 0) st.wheel -= V * dt; hinge(N.wheelL, st.wheel / .365); hinge(N.wheelR, st.wheel / .365); hinge(N.tailWheel, st.wheel / .185);
      hinge(N.column, st.p * .14); LR.forEach((s, i) => { hinge(N['wheelC' + s], -st.r * 70 * deg); const h = look[i]; h.t -= dt; if (h.t < 0) { h.t = 2 + 4 * Math.random(); h.to = (Math.random() - .5) * .7; } h.a = follow(h.a, h.to, dt, .4); hinge(N['head' + s], (i ? .6 : 1) * lk + h.a - st.r * .15); });
      const P = SB1_FLIGHT.prop, want = rpm ?? (thr <= 0 && V < 1 ? P.groundIdle : 620 + (P.rpm - 620) * Math.sqrt(clamp(thr, 0, 1)) * (.86 + .14 * clamp(V / 60, 0, 1)));
      const n_ = e('np', want, want > st.np ? .7 : 1.1), rps = n_ / 60; api.rpm = n_; st.ang = (st.ang + rps * 2 * Math.PI * dt) % (2 * Math.PI); st.creep = (st.creep + dt * 1.1) % (2 * Math.PI); for (const q of props) hinge(q.P, st.ang);
      const b = blur ?? sstep(5, 26, rps * 2 * Math.PI / 2); for (const { blades, disc, dm } of props) { for (const q of blades) q.visible = b < .98; disc.visible = b > .02; dm.uniforms.uBlur.value = b; dm.uniforms.uPhase.value = st.creep; }
      if (camPos) lod.update(camPos.distanceTo(_v.copy(group.position))); const L = lights ? 1 : 0; for (const k in glow) glow[k].uniforms.uOn.value = L; for (const { disc, dm } of props) { disc.updateMatrixWorld(); dm.uniforms.uCtr.value.copy(disc.matrixWorld); }
    },
    selfShadow(r, camera) { self.render(r, camera, group, sph); }, setVariant, sound: null,
    dispose() { M.dispose(); self.dispose(); for (const q of props) q.dg.dispose(); for (const t of Object.values(tex)) t.dispose(); det.dispose(); root.traverse((o) => o.geometry?.dispose()); api.sound.stop(); },
  };
  api.sound = new InvertedVSound(SB1_FLIGHT.sound); root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; });
  api.crew = await boardCrew({ root, materials: mats, lod, seed, seats: [{ body: 'pilotL', head: 'headL', gear: ['leather', 'leather', ''] }, { body: 'pilotR', head: 'headR', gear: ['', 'leather'] }] }); return api;
}
