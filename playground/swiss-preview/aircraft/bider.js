// Bleriot XI in which Oskar Bider crossed the Alps on 13 July 1913. Geometry + paint: tools/aircraft/bider.py, bider_air.py, bider_livery.py; what is documented
// and what is guessed: bider.md. Interface: see index.js. The wing really twists (its vertices are moved when the stick goes sideways), the wires go with it.
import * as THREE from 'three';
import { boardCrew } from './crew.js?v=c1226e';
import { AcMaterials, COMMON, SelfShadow, Lod, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './bider/acmat.js?v=c1226e';
import { Wires } from './bider_wires.js?v=c1226e';
import { RotarySound, blip } from './bider_sound.js?v=c1226e';
import { BIDER_FLIGHT } from './bider_flight.js?v=c1226e';
const V_ = '1', url = (f) => new URL('./bider/' + f + '?v=' + V_, import.meta.url).href, deg = Math.PI / 180, _v = new THREE.Vector3(), _u = new THREE.Vector3();
export const VARIANTS = ['Alpine flight, July 1913'];

// linen, painted sheet and varnished wood from one atlas. det: r height (1 = 6 mm), g dirt < 0.5 < rougher, b = light that comes through the cloth
const FABRIC = /* glsl */`
uniform sampler2D uMap, uDet;
${COMMON}
vec3 bump(vec3 n, float h) { vec3 q0 = dFdx(vR), q1 = dFdy(vR), r1 = cross(q1, n), r2 = cross(n, q0); float det = dot(q0, r1); return abs(det) > 1e-13 ? normalize(abs(det) * n - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2)) : n; }
void main() {
  vec3 n = normalize(vN), V = -normalize(vR); bool in_ = !gl_FrontFacing; if (in_) n = -n; vec3 n0 = n, d = texture2D(uDet, vUv).rgb, alb = texture2D(uMap, vUv).rgb * vC.rgb * vC.rgb; float T = max(d.b - 0.015, 0.0), px = length(fwidth(vR)), near = 1.0 - smoothstep(0.003, 0.016, px), cloth = smoothstep(0.0, 0.04, T);
  float dirt = clamp((0.5 - d.g) * 2.0, 0.0, 1.0), rough = mix(0.40, 0.72, cloth) + 0.25 * dirt + max(d.g - 0.5, 0.0) * 0.5; vec2 m = vUv * 10.503;
  float h = d.r * 0.006; float k1 = 1.0 - smoothstep(0.0002, 0.0009, px); if (k1 * cloth > 0.0) { float w = sin(m.x * 6900.0) * sin(m.y * 6900.0); h += w * 0.00006 * k1 * cloth; alb *= 1.0 + 0.10 * k1 * cloth * w; }
  if (near > 0.0) n = normalize(mix(n, bump(n, h), near)); float sl = nse(m * vec2(2.3, 5.0)) - 0.5, s2 = nse(m * vec2(6.0, 3.1) + 9.0) - 0.5; n = normalize(n + cloth * 0.030 * vec3(sl, s2 * 0.5, s2));
  float ao = vC.a * (in_ ? 0.55 : 1.0); vec3 col = lit(n, V, alb, rough, 0.0, ao, uJetSh * selfSh(n0));
  // sun and sky through the cloth: warmer, and the frame shows as shadow
  if (T > 0.0) { vec3 a2 = alb * mix(vec3(1.0), alb, 0.6) * vec3(1.10, 1.0, 0.80); float b = max(-dot(n0, uSunDir), 0.0); col += a2 * T * (uSunCol * LSUN * uJetSh * (0.30 * b + 0.70 * b * b) * 1.05 + (uAmbient * LSKY + uHorizon * 0.2) * 0.45 * (0.55 - 0.45 * n0.y)); }
  gl_FragColor = vec4(aerial(col, vW, uCamPos), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
// the turning cylinders: three smeared discs one behind the other
const WHIRL = /* glsl */`
uniform float uBlur, uPhase;
${COMMON}
void main() {
  float r = length(vO.xy) / 0.4425; if (r > 1.0 || r < 0.30) discard; float a = atan(vO.y, vO.x) * 7.0 - uPhase, cov = mix(0.92, 0.50, smoothstep(0.36, 1.0, r)) * (0.86 + 0.14 * sin(a)) * smoothstep(1.0, 0.985, r);
  vec3 n = normalize(vN), V = -normalize(vR), t = normalize(cross(n, normalize(vR - dot(vR, n) * n + 1e-4))); if (dot(n, V) < 0.0) n = -n; float fin = 0.5 + 0.5 * sin(r * 0.4425 * 6.2832 / 0.0118) * (1.0 - smoothstep(0.001, 0.005, length(fwidth(vR)))) * step(0.42, r) * step(r, 0.88);
  vec3 alb = mix(vec3(0.10, 0.10, 0.105), vec3(0.17, 0.125, 0.09), smoothstep(0.6, 0.95, r)) * (0.65 + 0.5 * fin); vec3 col = lit(n, V, alb, 0.45, 0.35, vC.a * 0.8, uJetSh * selfSh(n));
  gl_FragColor = vec4(aerial(col, vW, uCamPos), cov * uBlur);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
/** revolution counter, altimeter, watch, compass and the pilot's map (route Bern - Domodossola - Milan), drawn by code */
function dials() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1536; const g = c.getContext('2d'); g.fillStyle = '#e9e3cf'; g.fillRect(0, 0, 1024, 1536); g.textAlign = 'center'; g.textBaseline = 'middle'; const K = '#1a1713', F = '"Bodoni MT", "Times New Roman", serif';
  const at = (i, f) => { g.save(); g.translate((i % 2 + .5) * 512, ((i >> 1) + .5) * 512); f(); g.restore(); }, tx = (s, x, y, f, col = K, w = '') => { g.fillStyle = col; g.font = `${w} ${f}px ${F}`; g.fillText(s, x, y); };
  const scale = (a0, a1, n, sub, lab, f, r = 226) => { for (let i = 0; i <= n * sub; i++) { const a = (a0 + (a1 - a0) * i / (n * sub)) * deg, m = i % sub === 0, k = r - (m ? 34 : 18); g.strokeStyle = K; g.lineWidth = m ? 6 : 2.5; g.beginPath(); g.moveTo(r * Math.sin(a), -r * Math.cos(a)); g.lineTo(k * Math.sin(a), -k * Math.cos(a)); g.stroke(); if (m && lab[i / sub] !== undefined) tx(lab[i / sub], (r - 64) * Math.sin(a), -(r - 64) * Math.cos(a), f); } };
  const hand = (a, r, w, col = '#20242c') => { g.save(); g.rotate(a * deg); g.fillStyle = col; g.beginPath(); g.moveTo(-w / 2, 50); g.lineTo(-w / 3, -r * .8); g.lineTo(0, -r); g.lineTo(w / 3, -r * .8); g.lineTo(w / 2, 50); g.fill(); g.restore(); g.beginPath(); g.arc(0, 0, 17, 0, 7); g.fillStyle = '#9c7a3a'; g.fill(); };
  at(0, () => { scale(-140, 140, 7, 5, ['0', '200', '400', '600', '800', '1000', '1200', '1400'], 40); tx('COMPTE-TOURS', 0, 78, 27); tx('tours / minute', 0, 112, 22); hand(100, 196, 17); });
  at(1, () => { scale(-150, 150, 5, 10, ['0', '1000', '2000', '3000', '4000', '5000'], 38); tx('ALTITUDE', 0, 82, 30); tx('mètres', 0, 118, 24); hand(-60, 200, 15); });
  at(2, () => { scale(0, 360, 12, 5, ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'], 44); hand(148, 118, 24); hand(60, 186, 15); });
  at(3, () => { for (let i = 0; i < 72; i++) { const a = i * 5 * deg, r = 232, k = i % 6 ? 212 : 194; g.strokeStyle = K; g.lineWidth = i % 6 ? 2.5 : 6; g.beginPath(); g.moveTo(r * Math.sin(a), -r * Math.cos(a)); g.lineTo(k * Math.sin(a), -k * Math.cos(a)); g.stroke(); } g.rotate(160 * deg); for (let i = 0; i < 16; i++) { g.save(); g.rotate(i * 22.5 * deg); g.fillStyle = i % 4 ? '#7d6a48' : '#7a1d18'; g.beginPath(); g.moveTo(0, i % 4 ? (i % 2 ? -80 : -120) : -172); g.lineTo(18, -22); g.lineTo(-18, -22); g.fill(); g.restore(); } ['N', 'E', 'S', 'O'].forEach((s, i) => { g.save(); g.rotate([0, 90, 180, 270][i] * deg); tx(s, 0, -152, 54, K, 'bold'); g.restore(); }); });
  // map sheet 384 x 512
  g.save(); g.translate(0, 1024); g.beginPath(); g.rect(0, 0, 384, 512); g.clip(); g.fillStyle = '#e6dcc0'; g.fillRect(0, 0, 384, 512); let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 900; i++) { const x = rnd() * 384, y = 100 + rnd() * 270, l = 5 + 12 * rnd(), a = -.5 + rnd(); g.strokeStyle = `rgba(110,74,40,${.15 + .3 * rnd()})`; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x, y); g.lineTo(x + l * Math.cos(a), y + l * Math.sin(a)); g.lineTo(x + l * 1.6 * Math.cos(a + .7), y + l * 1.6 * Math.sin(a + .7)); g.stroke(); }
  g.strokeStyle = '#4c7892'; g.lineWidth = 3; for (const L of [[[60, 0], [70, 40], [92, 60], [150, 92], [190, 80]], [[20, 230], [90, 214], [170, 190], [230, 150]], [[210, 250], [232, 300], [250, 360], [262, 420], [300, 512]]]) { g.beginPath(); L.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.stroke(); } g.fillStyle = '#7ea6b8'; g.beginPath(); g.ellipse(168, 88, 34, 9, -.35, 0, 7); g.ellipse(246, 356, 9, 52, .12, 0, 7); g.fill();
  g.strokeStyle = '#a3201b'; g.lineWidth = 5; g.beginPath(); g.moveTo(80, 52); g.lineTo(150, 160); g.lineTo(212, 262); g.lineTo(312, 440); g.stroke(); for (const [n, x, y, k] of [['BERN', 80, 52, 1], ['JUNGFRAUJOCH', 150, 160, 1], ['DOMODOSSOLA', 212, 262, -1], ['MAILAND', 312, 440, -1]]) { g.fillStyle = '#a3201b'; g.beginPath(); g.arc(x, y, 8, 0, 7); g.fill(); g.textAlign = k > 0 ? 'left' : 'right'; g.fillStyle = K; g.font = 'bold 23px Arial, Helvetica, sans-serif'; g.fillText(n, x + 14 * k, y - 12); } g.strokeStyle = 'rgba(90,70,40,.4)'; g.lineWidth = 2; for (const y of [128, 256, 384]) { g.beginPath(); g.moveTo(0, y); g.lineTo(384, y); g.stroke(); } g.restore();
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
const pitchOf = ({ ground: { nose: a, main: b } }) => Math.atan2(b[0] - a[0], b[1] - a[1]), parked = (e) => { const p = pitchOf(e), b = e.ground.main; return -((b[0] - e.cg[1]) * Math.cos(p) - (b[1] - e.cg[2]) * Math.sin(p)); };
const swap = (m, ...q) => { for (const [a, b] of q) { if (!m.fragmentShader.includes(a)) console.warn('bider.js: shader text not found:', a); m.fragmentShader = m.fragmentShader.replace(a, b); } return m; };

// the coat: smooth leather (uv.x > 5) with broad creases and a dull shine; the other cloth keeps the shared shader with calmer creases
function leather(m) {
  const put = (a, b) => { if (!m.fragmentShader.includes(a)) throw new Error('bider: cloth shader changed'); m.fragmentShader = m.fragmentShader.replace(a, b); };
  put('w * w * 0.0015', 'w * w * 0.0005');
  put('void main() {', `void main() {
  if (vUv.x > 5.0) {
    vec3 n = normalize(vN), V = -normalize(vR), alb = vC.rgb * vC.rgb; if (dot(n, V) < 0.0 && !gl_FrontFacing) n = -n; vec3 n0 = n; vec2 q = vUv - vec2(10.0, 0.0); float px = length(fwidth(vR)), kb = 1.0 - smoothstep(0.004, 0.016, px), ks = 1.0 - smoothstep(0.0004, 0.0016, px);
    vec3 o = vO + 0.03 * nse(vO.xy * 7.0 + vO.z * 5.0);
    #define TRI(f, s) clamp(0.5 + 1.7 * ((nse(o.yz * f + s) + nse(o.xz * f + s) + nse(o.xy * f + s)) / 3.0 - 0.5), 0.0, 1.0)
    float a = TRI(vec2(11.0, 15.0), 0.0), b = TRI(31.0, 4.0), c = 1.0 - abs(2.0 * a - 1.0), g = nse(q * 900.0);
    n = normalize(mix(n, bump(n, c * c * 0.0016 + b * 0.0012 + g * 0.00006 * ks), kb)); float wear = smoothstep(0.62, 0.95, c) * kb;
    alb *= (0.86 + 0.28 * TRI(6.0, 2.0)) * (1.0 + 0.22 * wear) * (1.0 + 0.10 * ks * (g - 0.5)); float sh = uJetSh * selfSh(n0);
    gl_FragColor = vec4(aerial(lit(n, V, alb, 0.50 - 0.06 * wear, 0.0, vC.a, sh), vW, uCamPos), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    return;
  }`);
}
export async function load({ renderer, uniforms, variant = VARIANTS[0], seed }) {
  const [gltf, col, det] = await Promise.all([loadGLBZ(url('bider.glbz')), loadTexture(url('livery_1913.webp')), loadTexture(url('detail.webp'), { srgb: false })]);
  const M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}; group.name = 'bider'; group.add(root); const dt_ = dials(), extras = root.userData, cg = extras.cg, F = BIDER_FLIGHT;
  const paint = M.make(FABRIC, { uMap: { value: col }, uDet: { value: det } });      // one-sided: cloth and sheet have their own inner face in the mesh, 3 mm behind
  const face = swap(M.screen(dt_), ['lit(n, V, vec3(0.012), 0.12, 0.0, vC.a, uJetSh * selfSh(n)) + texture2D(uScr, vec2(vUv.x, vUv.y)).rgb * 0.55 * uOn', 'lit(n, V, texture2D(uScr, vUv).rgb * 0.78, 0.14, 0.0, vC.a, uJetSh * selfSh(n))']);
  const mats = { paint, parts: M.parts(), ...M.crew(), screen: face };
  const capCloth = mats.cloth; mats.cloth = M.crew().cloth; mats.cloth.side = THREE.DoubleSide; leather(mats.cloth); leather(capCloth);      // the open coat shows its inside, not a hole; the cap has a lining of its own
  root.traverse((o) => { if (o.name) N[o.name] = o; }); root.traverse((o) => { if (!o.isMesh) return; const m = o.material.name; o.userData.kind = m; o.material = mats[m] ?? mats.parts; o.frustumCulled = true; });
  const R = F.prop.diameter / 2, sph = new THREE.Vector3(0, .1, 1.6), lod = new Lod(root, { mid: 45, far: 260, inside: 30 }), self = new SelfShadow(S, 6.6);
  // propeller and cylinders in motion
  const ring = (r, m, at, z = 0) => { const g = new THREE.CircleGeometry(r, 72), p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / r / 2 + .5, p.getY(i) / r / 2 + .5); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(p.count * 4).fill(1), 4)); const d = new THREE.Mesh(g, m); d.position.copy(at); d.position.z += z; root.add(d); self.skip.add(d); return d; };
  const dm = swap(M.disc(2, [3, 0, 3, 0]), ['R = 1.194', `R = ${R.toFixed(3)}`], ['mix(vec3(0.012, 0.013, 0.015), vec3(0.20), clamp(band, 0.0, 1.0))', 'vec3(0.120, 0.050, 0.018)'], ['r < 0.2', 'r < 0.09'], ['smoothstep(0.2, 0.24, r)', 'smoothstep(0.09, 0.13, r)']), disc = ring(R, dm, N.prop.position); disc.renderOrder = 5;
  const wm = M.make(WHIRL, { uBlur: { value: 1 }, uPhase: { value: 0 } }, { transparent: true, depthWrite: false, side: THREE.DoubleSide }), whirl = [.07, 0, -.07].map((z, i) => { const d = ring(.4425, wm, N.engine.position, z); d.renderOrder = 1 + i * .1; return d; });
  // wires: aircraft coordinates -> frame of their node
  const byNode = {}; for (const w of extras.wires) (byNode[w[0]] ??= []).push(w.slice(1)); const nets = {};
  const abs = (n) => { const p = new THREE.Vector3(); for (let o = N[n]; o && o !== root; o = o.parent) p.add(o.position); return p; };
  for (const k in byNode) { const o = k ? abs(k) : new THREE.Vector3(), c = k ? [o.x + cg[0], o.y + cg[1], o.z + cg[2]] : cg; const L = byNode[k].map((w) => [w[0] - c[0], w[1] - c[1], w[2] - c[2], w[3] - c[0], w[4] - c[1], w[5] - c[2], w[6], w[7]]); nets[k] = new Wires(M, L); (k ? N[k] : root).add(nets[k].mesh); self.skip.add(nets[k].mesh); }
  // the wing: vertices as floats in the aircraft's frame, so that they can be moved
  const wings = []; root.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), m4 = new THREE.Matrix4();
  for (const n of ['wingL', 'wingR']) { N[n].traverse((o) => { if (!o.isMesh) return; m4.multiplyMatrices(inv, o.matrixWorld); const p = o.geometry.attributes.position, q = o.geometry.attributes.normal, P = new Float32Array(p.count * 3), Q = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { _v.fromBufferAttribute(p, i).applyMatrix4(m4).toArray(P, i * 3); Q[i * 3] = q.getX(i); Q[i * 3 + 1] = q.getY(i); Q[i * 3 + 2] = q.getZ(i); } wings.push({ o, P, Q }); }); }
  for (const w of wings) { w.o.position.set(0, 0, 0); w.o.scale.set(1, 1, 1); w.o.parent.position.set(0, 0, 0); w.o.geometry.setAttribute('position', new THREE.BufferAttribute(w.P.slice(), 3)); w.o.geometry.setAttribute('normal', new THREE.BufferAttribute(w.Q.slice(), 3)); w.o.geometry.computeBoundingSphere(); w.o.geometry.boundingSphere.radius += .4; }
  const [spar, s0, s1] = extras.spar, TW = Math.tan(F.deflection.aileronUp * deg), shape = { w: 9, f: 9, e: 9 };
  const lift = (x, z, w, f) => { const s = Math.max(Math.abs(x) - s0, 0), h = s / (s1 - s0), b = z + cg[2] - spar; return Math.sign(x) * w * TW * h * (b > 0 ? b : b * .25) + f * .0062 * s * s; }, slope = (x, z, w) => Math.sign(x) * w * TW * Math.max(Math.abs(x) - s0, 0) / (s1 - s0) * (z + cg[2] - spar > 0 ? 1 : .25);
  function warp(w, f) {
    const el = N.elevator.rotation.x + N.rudder.quaternion.y * 2, moved = Math.abs(w - shape.w) >= .004 || Math.abs(f - shape.f) >= .01; if (!moved && Math.abs(el - shape.e) < .003) return; shape.e = el; if (moved) { shape.w = w; shape.f = f; }
    if (moved) for (const { o, P, Q } of wings) { const a = o.geometry.attributes.position, b = o.geometry.attributes.normal, p = a.array, q = b.array; for (let i = 0; i < p.length; i += 3) { p[i + 1] = P[i + 1] + lift(P[i], P[i + 2], w, f); q[i + 2] = Q[i + 2] - slope(P[i], P[i + 2], w) * Q[i + 1]; } a.needsUpdate = b.needsUpdate = true; }
    nets[''].place((x, y, z) => y + lift(x, z, shape.w, shape.f), (k, p) => { const o = k === 5 ? N.elevator : N.rudder; p.sub(o.position).applyQuaternion(o.quaternion).add(o.position); });
  }
  // undercarriage: sleeve, fork, rod, rubber cords
  const gear = Object.fromEntries([...'LR'].map((s) => { const c = N['castor' + s], loc = (n) => N[n + s].position.clone(), sl = N['slide' + s], ax = new THREE.Vector3(...sl.userData.axis); return [s, { c, sl, s0: loc('slide'), f0: loc('fork'), w0: loc('wheel'), ax, travel: sl.userData.slide }]; })), axle0 = N.axle.position.clone(), qa = new THREE.Quaternion();
  function legs(w, turn) {
    for (const s of 'LR') {
      const g = gear[s], d = -g.travel * (1 - w), rel = _v.copy(g.w0).sub(g.f0), th = -d / rel.z; hinge(N['fork' + s], th); hinge(g.c, turn); rel.applyAxisAngle(_u.set(1, 0, 0), th).add(g.f0); N['wheel' + s].position.copy(rel); g.sl.position.copy(g.s0).addScaledVector(g.ax, d);
      const rod = N['rod' + s]; rod.position.copy(rel); const a = _u.copy(g.s0).sub(g.w0).normalize().clone(), b = g.sl.position.clone().sub(rel).normalize(); rod.quaternion.setFromUnitVectors(a, b); const cd = N['cord' + s]; cd.scale.y = (g.sl.position.y - cd.position.y) / (g.s0.y - cd.position.y);
    }
    const g = gear.R; N.axle.position.copy(axle0); N.axle.position.y += N.wheelR.position.y - g.w0.y; { const q = N.wheelR.position, t = _u.copy(q).applyQuaternion(g.c.quaternion).sub(q); N.axle.position.x += t.x; N.axle.position.y += t.y; N.axle.position.z += q.z - g.w0.z + t.z; }
  }
  const st = { p: 0, r: 0, y: 0, np: 0, ang: 0, wheel: 0, t: 0, w: 1, c: 0 }, heads = { t: 0, a: 0, ta: 0 };
  const api = {
    group, flight: F, materials: M, nodes: N, extras, variant: VARIANTS[0], lod, eye: extras.eye, wheels: parked(extras), parkedPitch: pitchOf(extras), get propRpm() { return st.np; },
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); thr 0..1; V m/s; wow = weight on wheels 0..1; g = load factor */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, thr = 0, V = 0, camPos = null, wow = 0, rpm = null, blur = null, look = 0, g = 1 } = {}) {
      st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v); e('p', clamp(pitch, -1, 1), .08); e('r', clamp(roll, -1, 1), .14); e('y', clamp(yaw, -1, 1), .09); e('w', clamp(wow, 0, 1), .10); e('c', wow > 0 && V < 9 ? st.y * 7 * deg : 0, .4);
      const D = F.deflection, load = sstep(5, 17, V); hinge(N.elevator, -st.p * (st.p > 0 ? D.elevatorUp : D.elevatorDown) * deg + (1 - load) * 16 * deg * (wow > 0 ? 1 : 0)); hinge(N.rudder, st.y * D.rudder * deg); hinge(N.footbar, -st.y * .20);
      warp(st.r, wow > 0 ? -(1 - load) : clamp((g - 1) * .35, -.6, .6)); legs(st.w, st.c); N.stick.rotation.set(st.p * .055, 0, -st.r * .07);
      heads.t -= dt; if (heads.t < 0) { heads.t = 1.5 + 3 * Math.random(); heads.ta = (Math.random() - .5) * .6; } heads.a = follow(heads.a, heads.ta, dt, .35); hinge(N.headF, look + heads.a - st.r * .25);
      if (wow > 0) { st.wheel -= V * dt; hinge(N.wheelL, st.wheel / .345); hinge(N.wheelR, st.wheel / .345); }
      const on = blip(thr, performance.now() / 1000), want = rpm ?? (thr <= 0 && V < 1 ? F.prop.groundIdle + (on ? 90 : -90) : on ? 1040 + 160 * clamp(thr, 0, 1) + V * 1.5 : 430 + 16 * V), rps = e('np', want, on ? .5 : .9) / 60; st.ang = (st.ang + rps * 2 * Math.PI * dt) % (2 * Math.PI); st.creep = ((st.creep || 0) + dt * 1.1) % (2 * Math.PI); hinge(N.prop, st.ang); hinge(N.engine, st.ang);
      const b = blur ?? sstep(.22, .75, rps * 2 * Math.PI / 60), far = lod.a === 2; for (const k of ['blade0', 'blade1']) N[k].visible = b < .98; disc.visible = b > .02; N.cyls.visible = b < .98 || far; for (const w of whirl) w.visible = b > .02 && !far; wm.uniforms.uBlur.value = dm.uniforms.uBlur.value = b; dm.uniforms.uPhase.value = st.creep; wm.uniforms.uPhase.value = st.creep * 2;
      if (camPos) { const d = camPos.distanceTo(_v.copy(group.position)); lod.update(d); for (const k in nets) { nets[k].mesh.visible = d < (k ? 120 : 420); nets[k].show.value = k ? 1 - sstep(50, 110, d) : 1 - sstep(260, 410, d); } }
      disc.updateMatrixWorld(); dm.uniforms.uCtr.value.copy(disc.matrixWorld);
    },
    selfShadow(r, camera) { self.render(r, camera, group, sph); },
    async setVariant() { api.variant = VARIANTS[0]; }, sound: new RotarySound(F.sound),
    dispose() { api.crew?.dispose(); M.dispose(); self.dispose(); col.dispose(); det.dispose(); dt_.dispose(); root.traverse((o) => o.geometry?.dispose()); api.sound.stop(); },
  };
  // Oskar Bider: one of the shared faces (no portrait) with his soft cap, round goggles, moustache, thick jacket and scarf
  legs(1, 0); warp(0, 0); api.crew = await boardCrew({ root, materials: mats, lod, seed, seats: [{ body: 'pilotF', head: 'headF', gear: '', look: 'm2' }] }); { const g = N.headF.children.find((o) => o.name.startsWith('headF_')); N.cap.position.set(0, 0, 0); N.cap.traverse((o) => { if (o.isMesh && o.material === mats.cloth) o.material = capCloth; }); g.add(N.cap); for (const o of g.children.filter((o) => o.name === 'crew_hair')) { o.removeFromParent(); for (const L of lod.ins) if (L.includes(o)) L.splice(L.indexOf(o), 1); } } root.traverse((o) => { if (o.isMesh && o.name !== 'wires') { const f = o.onBeforeRender; o.onBeforeRender = o.name.startsWith('crew_') ? f : f === THREE.Object3D.prototype.onBeforeRender ? self.relative : (...a) => { f.apply(o, a); self.relative(...a); }; } }); return api;
}
