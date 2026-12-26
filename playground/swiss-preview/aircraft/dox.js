// Dornier Do X D-1929 with twelve Curtiss Conqueror engines (state of 1930 to 1932), built at Altenrhein. Geometry + paint: tools/aircraft/dox.py, dox_air.py, dox_livery.py; evidence, sources and guesses: dox.md.
// Interface: see index.js. A flying boat: api.surface (kind 'float', same fields as the Porter on floats), no wheels at all.
import * as THREE from 'three';
import { boardCrew } from './crew.js?v=c1227d';
import { AcMaterials, SelfShadow, Lod, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './acmat.js?v=c1227d';
import { dials } from './dials.js?v=c1227d';
import { TwelveEngines } from './dox_sound.js?v=c1227d';
import { DOX_FLIGHT } from './dox_flight.js?v=c1227d';
const V_ = '1', url = (f) => new URL('./dox/' + f + '?v=' + V_, import.meta.url).href, deg = Math.PI / 180, _v = new THREE.Vector3();
export const VARIANTS = ['D-1929, 1930'];
const swap = (m, ...q) => { for (const [a, b] of q) { if (!m.fragmentShader.includes(a)) console.warn('dox.js: shader text not found:', a); m.fragmentShader = m.fragmentShader.replace(a, b); } return m; };
/** beaded sheet of the leading edge and the tail: round ribs along the airflow, counted in metres on the skin (the charts of the atlas are to scale). Finer than two pixels they fade into a duller skin, so there is no moire. */
const BEADS = /* glsl */`
  float cm = d.b, tone = 0.0;
  if (cm > 0.02) {
    vec2 px = vUv * 4096.0; float pw = 0.062, s;
    #ifdef DECK
    s = px.x / 116.0; pw = 0.07;
    #else
    if (px.y < 3370.0) { s = px.x / 173.0; pw = 0.078; } else if (px.y < 3874.0) s = px.x < 2170.0 ? px.x / 140.0 : px.y / 140.0; else s = px.x < 796.0 ? px.x / 126.0 : px.y / 100.0;
    #endif
    float w = length(vec2(dFdx(s), dFdy(s))) / pw, k = cm * (1.0 - smoothstep(0.16, 0.46, w)), ph = s / pw * 6.28318, sn = sin(ph * 0.5), ab = abs(sn), dv = sign(sn) * cos(ph * 0.5);
    vec3 a1 = cross(q1, n), a2 = cross(n, q0); float dt = dot(q0, a1); if (abs(dt) > 1e-13) { vec3 g = (dFdx(s) * a1 + dFdy(s) * a2) / dt; n = normalize(n - 0.60 * k * dv * g); }
    tone = cm; float groove = 1.0 - smoothstep(0.0, 0.45, ab); alb *= 1.0 - 0.38 * k * groove - 0.07 * (cm - k); dirt = clamp(dirt + 0.16 * k * groove, 0.0, 1.0);
  }`;
export async function load({ renderer, uniforms, variant = VARIANTS[0], seed }) {
  const [gltf, hull, wing, detH, detW] = await Promise.all([loadGLBZ(url('dox.glbz')), loadTexture(url('skin_hull.webp')), loadTexture(url('skin_wing.webp')), loadTexture(url('detail_hull.webp'), { srgb: false }), loadTexture(url('detail_wing.webp'), { srgb: false })]);
  const M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}; group.name = 'dox'; group.add(root); const dt_ = dials();
  // sd: stains of the two sides differ although they share a chart
  const skinMat = (c, d) => swap(M.paint(c, d), ['alb = mix(alb, alb * 0.45 + 0.012, dirt);', BEADS + ' { float sd = vO.x > 0.0 ? 11.3 : 4.1, s1 = nse(vec2(vO.z * 0.55 + sd, vO.y * 0.9 + vO.x * 0.35)), s2 = nse(vec2(vO.z * 3.1 + vO.x * 0.4, vO.y * 0.55 + sd)), s3 = nse(vO.xz * 1.7 + vO.y + sd); alb *= 1.0 - 0.16 * smoothstep(0.42, 0.85, s1) * (0.4 + 0.6 * s2) - 0.07 * s3; dirt = clamp(dirt * (0.55 + 0.9 * s1) + 0.10 * smoothstep(0.55, 0.9, s2) * s1, 0.0, 1.0); } alb = mix(alb, alb * 0.45 + 0.012, dirt);'], ['0.02 * (nse(vO', '0.08 * tone + 0.02 * (nse(vO']), paint = skinMat(wing, detW), deck = skinMat(hull, detH); deck.defines = { ...deck.defines, DECK: 1 };
  const face = swap(M.screen(dt_), ['lit(n, V, vec3(0.012), 0.12, 0.0, vC.a, uJetSh * selfSh(n)) + texture2D(uScr, vec2(vUv.x, vUv.y)).rgb * 0.55 * uOn', 'lit(n, V, texture2D(uScr, vUv).rgb * 0.8, 0.10, 0.0, vC.a, uJetSh * selfSh(n))']);
  const mats = { paint, deck, parts: M.parts(), inner: M.parts(3.6), wood: swap(M.parts(), ['float cl = 1.0', `if (vUv.y < 0.3) {      // varnished wood: grain along the blade, darker glue lines
    vec2 w = abs(vO.x) > abs(vO.y) ? vec2(vO.y, vO.x) : vec2(vO.x, vO.y); float r = w.x * 60.0 + 5.0 * nse(w * vec2(7.0, 1.4) + 3.0), g = nse(vec2(r, w.y * 1.6)), f = nse(vec2(w.x * 330.0, w.y * 7.0)), l = smoothstep(0.90, 0.98, abs(fract(w.x * 26.0 + 0.5) * 2.0 - 1.0));
    alb *= mix(vec3(0.52, 0.42, 0.32), vec3(1.16, 1.08, 0.98), smoothstep(0.2, 0.8, g)) * (0.86 + 0.28 * f) * (1.0 - 0.22 * l); }
  float cl = 1.0`]), ...M.crew(2.8), glass: M.glass([0.62, 0.67, 0.66, 0.10]), screen: face }, glow = {}, letters = skinMat(wing, detW); letters.polygonOffset = true; letters.polygonOffsetFactor = -2; letters.polygonOffsetUnits = -6;
  root.traverse((o) => { if (o.name) N[o.name] = o; });
  root.traverse((o) => {
    if (!o.isMesh) return; const m = o.material.name; o.userData.kind = m;
    if (m === 'glow') { const k = o.parent.name; o.material = glow[k] = M.glow(k === 'navL' ? 0xff2a12 : k === 'navR' ? 0x18ff50 : 0xfff2dd, 4); } else o.material = mats[m === 'parts' && /^(cabin|seat|stick|yoke|saloon)/.test(o.parent.name + o.name) ? 'inner' : m === 'parts' && /^blades/.test(o.parent.name + o.name) ? 'wood' : m];
    if (m === 'glass') o.renderOrder = 4; o.frustumCulled = true;
    if ((o.parent.name + o.name).includes('letters')) { o.material = letters; o.renderOrder = 1; }
  });
  const F = DOX_FLIGHT, R = F.prop.diameter / 2, sph = new THREE.Vector3(0, .6, 6), extras = root.userData, lod = new Lod(root, { mid: 190, far: 900, inside: 60 }), self = new SelfShadow(S, 31, 4096);
  // twelve propellers, front ones pull, rear ones push and turn the other way; no two at exactly the same speed. One disc geometry, one material each (own phase)
  const dg = new THREE.CircleGeometry(R, 72); { const p = dg.attributes.position, u = dg.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / R / 2 + .5, p.getY(i) / R / 2 + .5); }
  dg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(dg.attributes.position.count * 4).fill(1), 4));
  const props = Array.from({ length: 12 }, (_, i) => { const m = swap(M.disc(4, [1.72 / R, .06 / R, 5, .01]), ['R = 1.194', `R = ${R.toFixed(3)}`]), d = new THREE.Mesh(dg, m); d.renderOrder = 5; d.position.copy(N['prop' + i].position); root.add(d); self.skip.add(d); return { m, d, hub: N['prop' + i], blades: N['blades' + i], a: (i * 2.399) % 6.283, k: 1 + .012 * Math.sin(i * 5.1), dir: i % 2 ? 1 : -1 }; });
  const heads = { F: { t: 0, a: 0, ta: 0 }, R: { t: 1, a: 0, ta: 0 } }, st = { p: 0, r: 0, y: 0, np: 0, t: 0 }, s_ = { ...extras.surface, trim: 1.5 };
  const api = {
    group, flight: F, materials: M, nodes: N, extras, variant: VARIANTS[0], lod,
    /** eye of the pilot in the left seat (own frame) */
    eye: [extras.eyeF[0], extras.eyeF[1], extras.eyeF[2]], get propRpm() { return st.np; },
    /** height of the origin above the lowest point of the KEEL, nose level (there is no undercarriage); at rest the water stands `surface.draft` above the keel, so the origin floats wheels - draft above the water */
    wheels: extras.cg[1], parkedPitch: 0, surface: s_,
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); thr 0..1; V m/s; wow = on the water 0..1 */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, thr = 0, V = 0, camPos = null, wow = 0, rpm = null, lights = true, blur = null, look = 0, inside = false } = {}) {
      st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v); e('p', clamp(pitch, -1, 1), .30); e('r', clamp(roll, -1, 1), .30); e('y', clamp(yaw, -1, 1), .35);      // heavy surfaces
      const D = F.deflection, el = -st.p * (st.p > 0 ? D.elevatorUp : D.elevatorDown) * deg, ail = (v) => -(v > 0 ? D.aileronUp : D.aileronDown) * v * deg, ru = st.y * D.rudder * deg; hinge(N.rudder, ru); hinge(N.auxRL, ru * .8); hinge(N.auxRR, ru * .8);
      for (const s of 'LR') { const a = ail(s === 'L' ? -st.r : st.r); hinge(N['elevator' + s], el); hinge(N['auxE' + s], el * .9); hinge(N['aileron' + s], a); hinge(N['auxA' + s], a * .9); }
      for (const s of 'FR') { hinge(N['stick' + s], st.p * .16); hinge(N['yoke' + s], -st.r * 2.0); const h = heads[s]; h.t -= dt; if (h.t < 0) { h.t = 1.5 + 3 * Math.random(); h.ta = (Math.random() - .5) * .6; } h.a = follow(h.a, h.ta, dt, .35); hinge(N['head' + s], look + h.a - st.r * .15); }
      mats.glass.uniforms.uTint.value.w = inside ? .03 : .14;
      const want = rpm ?? (thr <= 0 && V < 1 ? (wow > .5 ? 0 : F.prop.groundIdle) : 620 + 605 * clamp(thr, 0, 1)), w = e('np', want, want ? 1.5 : 2.4) / 60 * 2 * Math.PI, b = blur ?? sstep(.25, .9, w / 60 * 2.0); st.creep = ((st.creep || 0) + dt * 1.1) % (2 * Math.PI);
      for (const q of props) { q.a = (q.a + q.dir * w * q.k * dt) % (2 * Math.PI); hinge(q.hub, q.a); q.blades.visible = b < .98; q.d.visible = b > .02; q.m.uniforms.uBlur.value = b; q.m.uniforms.uPhase.value = q.dir * st.creep * q.k + q.a * .02; }
      if (camPos) lod.update(camPos.distanceTo(_v.copy(group.position)));
      for (const k in glow) glow[k].uniforms.uOn.value = lights ? 1 : 0;
      for (const q of props) { q.d.updateMatrixWorld(); q.m.uniforms.uCtr.value.copy(q.d.matrixWorld); }
    },
    selfShadow(r, camera) { self.render(r, camera, group, sph); },
    async setVariant() {}, sound: new TwelveEngines(F.sound),
    dispose() { api.crew?.dispose(); M.dispose(); self.dispose(); for (const t of [hull, wing, detH, detW, dt_]) t.dispose(); root.traverse((o) => o.geometry?.dispose()); api.sound.stop(); },
  };
  api.crew = await boardCrew({ root, materials: mats, lod, seed, seats: [{ body: 'pilotF', head: 'headF', gear: 'cap' }, { body: 'pilotR', head: 'headR', gear: 'cap' }] }); root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; }); return api;
}
