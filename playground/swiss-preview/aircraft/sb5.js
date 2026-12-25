// Pilatus SB-5 (project of 1944-45, never built). Geometry + livery: tools/aircraft/sb5.py, sb5_livery.py. Interface: see index.js. Documented and invented parts: sb5.md. After sb2.js.
import * as THREE from 'three';
import { AcMaterials, SelfShadow, Lod, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './sb5/acmat.js?v=c1226k';
import { boardCrew } from './crew.js?v=c1226k';
import { RadialSound } from './sb5_sound.js?v=c1226k';
import { SB5_FLIGHT } from './sb5_flight.js?v=c1226k';

const V_ = '1', url = (f) => new URL('./sb5/' + f + '?v=' + V_, import.meta.url).href;
const deg = Math.PI / 180, _v = new THREE.Vector3(), RP = 1.78;
export const LIVERIES = { 'HB-PCH, project 1945': 'silver', 'HB-PCH, neutrality bands': 'bands' };
export const VARIANTS = Object.keys(LIVERIES);

export async function load({ renderer, uniforms, variant = VARIANTS[0], seed }) {
  if (!LIVERIES[variant]) variant = VARIANTS[0]; const tex = {}, skin = async (v) => (tex[v] ??= await loadTexture(url(`livery_${LIVERIES[v]}.webp`)));
  const [gltf, col, det] = await Promise.all([loadGLBZ(url('sb5.glbz')), skin(variant), loadTexture(url('detail.webp'), { srgb: false, rg: true })]);
  const M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}; group.name = 'sb5'; group.add(root);
  const mats = { paint: M.paint(col, det), parts: M.parts(), ...M.crew(), glass: M.glass([0.74, 0.80, 0.76, 0.05]) }, glow = {}; root.traverse((o) => { if (o.name) N[o.name] = o; }); N.headF = N.headL; N.pilotF = N.pilotL;
  // bare aluminium sheet: smoother than metallic paint, and it shows the dents between the rivet rows more clearly
  { const f = mats.paint.fragmentShader, g = f.replace('rough - 0.12 * flake', 'rough - 0.12 * flake - 0.08 * smoothstep(0.75, 1.0, flake)').replace('0.0125 * far', '(0.0125 + 0.006 * smoothstep(0.75, 1.0, flake)) * far'); if (f === g) console.warn('sb5: paint shader changed, metal finish not applied'); mats.paint.fragmentShader = g; }
  root.traverse((o) => {
    if (!o.isMesh) return; const m = o.material.name; o.userData.kind = m;
    if (m === 'glow') { const k = o.parent.name; glow[k] ??= M.glow(k === 'navL' ? 0xff2a12 : k === 'navR' ? 0x18ff50 : 0xfff2dd, k.startsWith('land') ? 6 : 4); o.material = glow[k]; } else o.material = mats[m];
    if (m === 'glass') o.renderOrder = 4;
  });
  const sph = new THREE.Vector3(0, 0, 1.4), extras = root.userData, lod = new Lod(root), self = new SelfShadow(S, 13), LR = ['L', 'R'], D = SB5_FLIGHT.deflection;
  const crew = await boardCrew({ root, materials: mats, lod, seed, seats: [{ body: 'pilotL', head: 'headL', gear: 'cap', gearColor: '#23293a' }, { body: 'pilotR', head: 'headR', gear: 'cap', gearColor: '#23293a' }, { body: 'pilotA', head: 'headA' }, { body: 'pilotB', head: 'headB' }] });
  // propeller disc
  const ax = new THREE.Vector3(...N.prop.userData.axis), dg = new THREE.CircleGeometry(RP, 72); { const p = dg.attributes.position, u = dg.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / (2 * RP) + .5, p.getY(i) / (2 * RP) + .5); }
  dg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(dg.attributes.position.count * 4).fill(1), 4));
  const dm = M.disc(3, [2, 0, 2, 0]), disc = new THREE.Mesh(dg, dm); disc.position.copy(N.prop.position); disc.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), ax); disc.renderOrder = 5; root.add(disc); self.skip.add(disc); const blades = [N.blade0, N.blade1, N.blade2];
  const base = {}; for (const k of ['slideL', 'slideR', 'noseSlide']) base[k] = N[k].position.clone(); const gills = Object.keys(N).filter((k) => /^gill[LR][0-9a-f]$/.test(k)).map((k) => N[k]);
  const st = { p: 0, r: 0, y: 0, f: 0, np: 0, gi: .5, w: 1, ang: 0, creep: 0, wheel: 0, t: 0 }, look = LR.map(() => ({ a: 0, to: 0, t: 1 }));
  async function setVariant(name) { if (!LIVERIES[name]) name = VARIANTS[0]; api.variant = name; mats.paint.uniforms.uMap.value = await skin(name); }
  const api = {
    group, flight: SB5_FLIGHT, materials: M, nodes: N, extras, variant, lod, crew,
    eye: N.headL.userData.eye.map((v, i) => v - extras.cg[i]), wheels: extras.cg[1] - extras.ground.main[0],           // pilot's eye (left seat); height of the origin above the ground when parked
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); thr, flaps 0..1; V m/s; alpha degrees; wow = weight on wheels 0..1. The gear is fixed: gearT is ignored */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, thr = 0, flaps = 0, V = 0, camPos = null, wow = 0, rpm = null, lights = true, blur = null, look: lk = 0 } = {}) {
      st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v); e('p', clamp(pitch, -1, 1), .10); e('r', clamp(roll, -1, 1), .10); e('y', clamp(yaw, -1, 1), .11); e('f', clamp(flaps, 0, 1), 1.6); e('w', clamp(wow, 0, 1), .12);
      const el = -st.p * (st.p > 0 ? D.elevatorUp : D.elevatorDown) * deg, ru = st.y * D.rudder * deg, ail = (v) => (st.f * D.aileronDroop - (v > 0 ? D.aileronUp : D.aileronDown) * v) * deg;
      for (const s of LR) { hinge(N['elevator' + s], el); hinge(N['rudder' + s], ru); hinge(N['flap' + s], st.f * D.flaps[1] * deg); } hinge(N.aileronR, ail(st.r)); hinge(N.aileronL, ail(-st.r));
      // oil-air legs: modelled standing on the ground, longer in flight
      for (const s of LR) { const k = 'slide' + s; N[k].position.copy(base[k]); N[k].position.y -= N[k].userData.drop * (1 - st.w); } { const n = N.noseSlide, u = n.userData; n.position.copy(base.noseSlide); n.position.x += u.axis[0] * u.drop * (1 - st.w); n.position.y += u.axis[1] * u.drop * (1 - st.w); n.position.z += u.axis[2] * u.drop * (1 - st.w); }
      hinge(N.noseLeg, st.y * 22 * deg * st.w); if (wow > 0) st.wheel -= V * dt; hinge(N.wheelL, st.wheel / .43); hinge(N.wheelR, st.wheel / .43); hinge(N.noseWheel, st.wheel / .365);
      hinge(N.column, st.p * .14); if (N.headA) for (const [k, q] of [['headA', .6], ['headB', -.5]]) hinge(N[k], q * (.5 + .5 * Math.sin(st.t * .23 + q * 7))); LR.forEach((s, i) => { hinge(N['wheelC' + s], -st.r * 70 * deg); const h = look[i]; h.t -= dt; if (h.t < 0) { h.t = 2 + 4 * Math.random(); h.to = (Math.random() - .5) * .7; } h.a = follow(h.a, h.to, dt, .4); hinge(N['head' + s], (i ? .6 : 1) * lk + h.a - st.r * .15); });
      const P = SB5_FLIGHT.prop, want = rpm ?? (thr <= 0 && V < 1 ? P.groundIdle : 760 + (P.rpm - 760) * Math.sqrt(clamp(thr, 0, 1)) * (.86 + .14 * clamp(V / 60, 0, 1)));
      const n_ = e('np', want, want > st.np ? .7 : 1.1), rps = n_ / 60; api.rpm = n_; st.ang = (st.ang + rps * 2 * Math.PI * dt) % (2 * Math.PI); st.creep = (st.creep + dt * 1.1) % (2 * Math.PI); hinge(N.prop, st.ang);
      const g = e('gi', rpm === 0 ? .45 : clamp(.9 - V / 75 + .4 * thr, .1, 1), 1.5); for (const q of gills) hinge(q, g * 24 * deg);
      const b = blur ?? sstep(5, 26, rps * 2 * Math.PI / 2); for (const q of blades) q.visible = b < .98; disc.visible = b > .02; dm.uniforms.uBlur.value = b; dm.uniforms.uPhase.value = st.creep;
      if (camPos) lod.update(camPos.distanceTo(_v.copy(group.position))); const L = lights ? 1 : 0; for (const k in glow) glow[k].uniforms.uOn.value = k.startsWith('land') && V < 5 ? 0 : L; disc.updateMatrixWorld(); dm.uniforms.uCtr.value.copy(disc.matrixWorld);
    },
    selfShadow(r, camera) { self.render(r, camera, group, sph); }, setVariant, sound: null,
    dispose() { M.dispose(); self.dispose(); dg.dispose(); for (const t of Object.values(tex)) t.dispose(); det.dispose(); root.traverse((o) => o.geometry?.dispose()); api.sound.stop(); },
  };
  api.sound = new RadialSound(SB5_FLIGHT.sound); root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; }); return api;
}
