// Pilatus SB-2 Pelican (1944). Geometry + livery: tools/aircraft/sb2.py, sb2_livery.py. Interface: see index.js. Documented and invented parts: sb2.md.
import * as THREE from 'three';
import { AcMaterials, SelfShadow, Lod, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './sb2/acmat.js?v=c1226c';
import { RadialSound } from './sb2_sound.js?v=c1226c';
import { SB2_FLIGHT } from './sb2_flight.js?v=c1226c';

const V_ = '8', url = (f) => new URL('./sb2/' + f + '?v=' + V_, import.meta.url).href;
const deg = Math.PI / 180, _v = new THREE.Vector3(), RP = 1.34;
export const LIVERIES = { 'HB-AEP 1944, neutrality bands': '1944', 'HB-AEP, bands removed': 'alpar' };
export const VARIANTS = Object.keys(LIVERIES);

export async function load({ renderer, uniforms, variant = VARIANTS[0] }) {
  if (!LIVERIES[variant]) variant = VARIANTS[0]; const tex = {}, skin = async (v) => (tex[v] ??= await loadTexture(url(`livery_${LIVERIES[v]}.webp`)));
  const [gltf, col, det] = await Promise.all([loadGLBZ(url('sb2.glbz')), skin(variant), loadTexture(url('detail.webp'), { srgb: false, rg: true })]);
  const M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}; group.name = 'sb2'; group.add(root);
  const mats = { paint: M.paint(col, det), parts: M.parts(), ...M.crew(), glass: M.glass([0.74, 0.80, 0.76, 0.05]) }, glow = {}; root.traverse((o) => { if (o.name) N[o.name] = o; }); N.headF = N.headL; N.pilotF = N.pilotL;
  // bare aluminium sheet: smoother than metallic paint, and it shows the dents between the rivet rows more clearly
  // and no clear coat; the alpha of the livery says how dull a sheet is; what it mirrors is greyer than the sky, as oxide scatters it
  { let g = mats.paint.fragmentShader; const sub = (x, y) => { if (!g.includes(x)) console.warn('sb2: paint shader changed, metal finish incomplete:', x); g = g.replace(x, y); };
    sub('vec3 lit(vec3 n', 'float gCoat = 1.0;\nvec3 lit(vec3 n'); sub('Fc = 0.045 + 0.955 * pow(1.0 - nv, 5.0)', 'Fc = gCoat * (0.045 + 0.955 * pow(1.0 - nv, 5.0))'); sub('sun * nl * sh * (0.045', 'sun * nl * sh * gCoat * (0.045');
    sub('vec3 col = lit(n, V, alb, rough - 0.12 * flake,', 'float bare = smoothstep(0.70, 0.76, flake); gCoat = 1.0 - bare; vec3 col = lit(n, V, alb, rough - 0.12 * flake + bare * (0.85 * (1.0 - flake) - 0.06),');
    sub('0.0085 * far', '(0.0085 + 0.012 * bare0) * far'); sub('vec2 mu = vUv * 10.37;', 'float bare0 = smoothstep(0.70, 0.76, flake); vec2 mu = vUv * 10.37;');
    sub('gl_FragColor = vec4(aerial(col', 'col = mix(col, vec3(dot(col, vec3(0.30, 0.59, 0.11))) * vec3(1.0, 1.0, 0.985), 0.62 * smoothstep(0.40, 0.60, flake)); gl_FragColor = vec4(aerial(col'); mats.paint.fragmentShader = g; }
  { const f = mats.parts.fragmentShader, g = f.replace('gl_FragColor = vec4(aerial(col', 'col = mix(col, vec3(dot(col, vec3(0.30, 0.59, 0.11))), 0.6 * smoothstep(0.1, 0.4, vUv.y)); gl_FragColor = vec4(aerial(col'); if (f === g) console.warn('sb2: parts shader changed, struts stay blue'); mats.parts.fragmentShader = g; }
  root.traverse((o) => {
    if (!o.isMesh) return; const m = o.material.name; o.userData.kind = m;
    if (m === 'glow') { const k = o.parent.name; glow[k] ??= M.glow(k === 'navL' ? 0xff2a12 : k === 'navR' ? 0x18ff50 : 0xfff2dd, 4); o.material = glow[k]; } else o.material = mats[m];
    if (m === 'glass') o.renderOrder = 4;
  });
  const sph = new THREE.Vector3(0, 0, 1.6), extras = root.userData, lod = new Lod(root), self = new SelfShadow(S, 9.4), LR = ['L', 'R'], D = SB2_FLIGHT.deflection;
  // propeller disc
  const ax = new THREE.Vector3(...N.prop.userData.axis), dg = new THREE.CircleGeometry(RP, 72); { const p = dg.attributes.position, u = dg.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / (2 * RP) + .5, p.getY(i) / (2 * RP) + .5); }
  dg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(dg.attributes.position.count * 4).fill(1), 4));
  const dm = M.disc(2, [2, 0, 2, 0]), disc = new THREE.Mesh(dg, dm); disc.position.copy(N.prop.position); disc.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), ax); disc.renderOrder = 5; root.add(disc); self.skip.add(disc); const blades = [N.blade0, N.blade1];
  const base = {}; for (const k of ['slideL', 'slideR', 'noseSlide', 'slatL0', 'slatL1', 'slatR0', 'slatR1']) base[k] = N[k].position.clone(); const gills = Object.keys(N).filter((k) => /^gill[LR]\d$/.test(k)).map((k) => N[k]);
  const st = { p: 0, r: 0, y: 0, f: 0, sl: 0, np: 0, gi: .5, w: 1, ang: 0, creep: 0, wheel: 0, t: 0 }, look = LR.map(() => ({ a: 0, to: 0, t: 1 }));
  async function setVariant(name) { if (!LIVERIES[name]) name = VARIANTS[0]; api.variant = name; mats.paint.uniforms.uMap.value = await skin(name); }
  const api = {
    group, flight: SB2_FLIGHT, materials: M, nodes: N, extras, variant, lod,
    eye: [extras.eyeL[0], extras.eyeL[1] + .035, extras.eyeL[2] + .03], wheels: extras.cg[1] - extras.ground.main[0],           // pilot's eye (left seat); height of the origin above the ground when parked
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); thr, flaps 0..1; V m/s; alpha degrees; wow = weight on wheels 0..1. The gear is fixed: gearT is ignored */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, thr = 0, flaps = 0, V = 0, alpha = null, camPos = null, wow = 0, rpm = null, lights = true, blur = null, look: lk = 0, slats = null } = {}) {
      st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v); e('p', clamp(pitch, -1, 1), .10); e('r', clamp(roll, -1, 1), .10); e('y', clamp(yaw, -1, 1), .11); e('f', clamp(flaps, 0, 1), 1.6); e('w', clamp(wow, 0, 1), .12);
      const el = -st.p * (st.p > 0 ? D.elevatorUp : D.elevatorDown) * deg, ru = st.y * D.rudder * deg, ail = (v) => (st.f * D.aileronDroop - (v > 0 ? D.aileronUp : D.aileronDown) * v) * deg;
      for (const s of LR) { hinge(N['elevator' + s], el); hinge(N['rudder' + s], ru); for (const i of [0, 1]) hinge(N['flap' + s + i], st.f * D.flaps[1] * deg); } hinge(N.aileronR, ail(st.r)); hinge(N.aileronL, ail(-st.r));
      // the slats open by themselves when the suction at the nose is strong enough
      const a = alpha ?? (V > 1 && V < 27 ? 12 : 0), sl = e('sl', slats ?? sstep(D.slatAlpha - 2, D.slatAlpha + 2, a), .15); for (const k in base) if (k.startsWith('slat')) { N[k].position.copy(base[k]); N[k].position.z -= .075 * sl; N[k].position.y -= .028 * sl; }
      // oil-air legs: modelled standing on the ground, longer in flight
      for (const s of LR) { const k = 'slide' + s; N[k].position.copy(base[k]); N[k].position.y -= N[k].userData.drop * (1 - st.w); } { const n = N.noseSlide, u = n.userData; n.position.copy(base.noseSlide); n.position.x += u.axis[0] * u.drop * (1 - st.w); n.position.y += u.axis[1] * u.drop * (1 - st.w); n.position.z += u.axis[2] * u.drop * (1 - st.w); }
      hinge(N.noseLeg, st.y * 22 * deg * st.w); if (wow > 0) st.wheel -= V * dt; hinge(N.wheelL, st.wheel / .326); hinge(N.wheelR, st.wheel / .326); hinge(N.noseWheel, st.wheel / .262);
      hinge(N.column, st.p * .14); LR.forEach((s, i) => { hinge(N['wheelC' + s], -st.r * 70 * deg); const h = look[i]; h.t -= dt; if (h.t < 0) { h.t = 2 + 4 * Math.random(); h.to = (Math.random() - .5) * .7; } h.a = follow(h.a, h.to, dt, .4); hinge(N['head' + s], (i ? .6 : 1) * lk + h.a - st.r * .15); });
      const P = SB2_FLIGHT.prop, want = rpm ?? (thr <= 0 && V < 1 ? P.groundIdle : 950 + (P.rpm - 950) * Math.sqrt(clamp(thr, 0, 1)) * (.86 + .14 * clamp(V / 60, 0, 1)));
      const n_ = e('np', want, want > st.np ? .7 : 1.1), rps = n_ / 60; api.rpm = n_; st.ang = (st.ang + rps * 2 * Math.PI * dt) % (2 * Math.PI); st.creep = (st.creep + dt * 1.1) % (2 * Math.PI); hinge(N.prop, st.ang);
      const g = e('gi', rpm === 0 ? .45 : clamp(.9 - V / 75 + .4 * thr, .1, 1), 1.5); for (const q of gills) hinge(q, g * 24 * deg);
      const b = blur ?? sstep(5, 26, rps * 2 * Math.PI / 2); for (const q of blades) q.visible = b < .98; disc.visible = b > .02; dm.uniforms.uBlur.value = b; dm.uniforms.uPhase.value = st.creep;
      if (camPos) lod.update(camPos.distanceTo(_v.copy(group.position))); const L = lights ? 1 : 0; for (const k in glow) glow[k].uniforms.uOn.value = L; disc.updateMatrixWorld(); dm.uniforms.uCtr.value.copy(disc.matrixWorld);
    },
    selfShadow(r, camera) { self.render(r, camera, group, sph); }, setVariant, sound: null,
    dispose() { M.dispose(); self.dispose(); dg.dispose(); for (const t of Object.values(tex)) t.dispose(); det.dispose(); root.traverse((o) => o.geometry?.dispose()); api.sound.stop(); },
  };
  api.sound = new RadialSound(SB2_FLIGHT.sound); root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; }); return api;
}
