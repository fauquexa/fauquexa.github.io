// Solar Impulse 2 (HB-SIB). Geometry: tools/aircraft/si2.py, si2_air.py, si2_cabin.py; lettering sheet: si2_livery.py; sources and guesses: si2.md. Interface: see index.js.
// The wing bends in the vertex shader: every vertex of the wing and of what hangs on it carries its place along the span (attribute aX), one number (uBend) does the rest.
import * as THREE from 'three';
import { boardCrew } from './crew.js?v=c1226u';
import { AcMaterials, SelfShadow, Lod, COMMON, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './si2/acmat.js?v=c1226u';
import { SolarSound } from './si2_sound.js?v=c1226u';
import { SI2_FLIGHT } from './si2_flight.js?v=c1226u';
const V_ = '2', url = (f) => new URL('./si2/' + f + '?v=' + V_, import.meta.url).href, deg = Math.PI / 180, _v = new THREE.Vector3();
export const VARIANTS = ['HB-SIB, around the world 2015/16'];

const TAIL = /* glsl */`
  gl_FragColor = vec4(aerial(col, vW, uCamPos), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`, HEAD = /* glsl */`
${COMMON}
vec3 bump(vec3 n, float h) { vec3 q0 = dFdx(vR), q1 = dFdy(vR), r1 = cross(q1, n), r2 = cross(n, q0); float det = dot(q0, r1); return abs(det) > 1e-13 ? normalize(abs(det) * n - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2)) : n; }
// lines of half width h at every whole number, averaged exactly over the pixel width w: neither flicker nor vanish far away
float pul(float x, float h) { float k = floor(x + 0.5); return 2.0 * h * k + clamp(x - k, -h, h); }
float lines(float x, float h, float w) { w = max(w, 1e-5); return clamp((pul(x + 0.5 * w, h) - pul(x - 0.5 * w, h)) / w, 0.0, 1.0); }`;
// solar cells: 125 mm squares with cut corners under a clear film, eight to a module. uv = metres / 80 + .5 along the span, metres / 8 along the chord
const CELLS = /* glsl */`${HEAD}
void main() {
  vec3 n = normalize(vN), V = -normalize(vR), n0 = n; vec2 m = vec2((vUv.x - 0.5) * 80.0, vUv.y * 8.0), q = m / 0.1275, w = fwidth(q); float near = 1.0 - smoothstep(0.25, 0.8, max(w.x, w.y)), px = max(w.x, w.y);
  float gap = max(lines(q.x, 0.008, w.x), lines(q.y, 0.008, w.y)); vec2 c = abs(fract(q + 0.5) - 0.5); float cut = mix(0.012, smoothstep(0.085 + px, 0.085 - px, c.x + c.y), near);
  float mod_ = max(0.8 * lines(q.x / 8.0, 0.0045, w.x / 8.0), 0.5 * lines(q.y / 10.0, 0.0022, w.y / 10.0)), bus = near * 0.10 * lines(q.x * 3.0 + 0.5, 0.02, w.x * 3.0);
  vec2 id = floor(q); float r = hsh(id) - 0.5, r2 = hsh(floor(q / vec2(8.0, 10.0)) + 7.0) - 0.5;
  vec3 alb = vec3(0.0085, 0.0115, 0.028) * (1.0 + 0.45 * r * near + 0.35 * r2); alb = mix(alb, vec3(0.34, 0.35, 0.37), clamp(0.65 * gap + 0.8 * cut + bus, 0.0, 1.0)); alb = mix(alb, vec3(0.62, 0.63, 0.63), mod_);
  // the skin sags a little between the ribs, every module lies at a slightly different angle
  float k = 1.0 - smoothstep(0.06, 0.25, fwidth(m.x)); if (k > 0.0) n = bump(n, k * (0.0016 * cos(m.x * 12.566) + 0.0010 * nse(m * 1.7)));
  n = normalize(n + 0.010 * vec3(r2, 0.0, hsh(floor(q / vec2(8.0, 10.0)) + 31.0) - 0.5));
  vec3 col = lit(n, V, alb, 0.20, 0.0, vC.a, uJetSh * selfSh(n0));
${TAIL}`;
// film over ribs: pale skin that lets light through; ribs, spars and seams stand dark against the light. T = share of the light that passes
const FILM = /* glsl */`
uniform float uT, uRib;
${HEAD}
void main() {
  vec3 n = normalize(vN), V = -normalize(vR); if (dot(n, V) < 0.0 && !gl_FrontFacing) n = -n; vec3 n0 = n, alb = vC.rgb * vC.rgb; vec2 m = vec2((vUv.x - 0.5) * 80.0, vUv.y * 8.0), w = fwidth(m);
  float rib = lines(m.x * 2.0, 0.030, w.x * 2.0), seam = lines(m.x * 2.0 / 3.0 + 0.5, 0.004, w.x * 2.0 / 3.0), spar = uRib * (smoothstep(0.55, 0.60, m.y) * smoothstep(1.62, 1.57, m.y) * 0.45 + 0.8 * lines(m.y / 2.75, 0.010, w.y / 2.75) * step(1.9, m.y));
  float cells = uRib * lines(m.x / 0.1275, 0.03, w.x / 0.1275), k = 1.0 - smoothstep(0.06, 0.25, w.x); if (k > 0.0) n = bump(n, k * (0.0022 * cos(m.x * 12.566) + 0.0012 * nse(m * vec2(2.0, 5.0))));
  float str = mix(0.25, smoothstep(0.32, 0.55, m.y), uRib); rib *= str; float le = uRib * (1.0 - smoothstep(0.29, 0.31, m.y)), seg = max(lines(m.x + 0.5, 0.005, w.x), 0.35 * lines(m.x * 0.5 + 0.21, 0.012, w.x * 0.5)); rib *= 1.0 - le; seam *= 1.0 - le; cells *= 1.0 - le; if (uRib < 0.0) { rib = 0.0; seam = 0.0; spar = 0.0; cells = 0.0; }
  alb *= 1.0 - 0.42 * rib - 0.22 * seam - 0.10 * spar + 0.05 * (nse(m * vec2(0.9, 0.5)) - 0.5) * 2.0; alb *= 1.0 - 0.55 * le * seg + 0.10 * le * (hsh(vec2(floor(m.x + 0.5), 5.0)) - 0.5);
  vec3 col = lit(n, V, alb, 0.42, 0.10, vC.a, uJetSh * selfSh(n0));
  float back = max(dot(-n0, uSunDir), 0.0), fwd = pow(max(dot(-V, uSunDir), 0.0), 6.0); vec3 tr = uSunCol * uJetSh * back * (0.55 + 1.6 * fwd) + mix(uHorizon, uZenith, clamp(0.5 - 0.5 * n0.y, 0.0, 1.0)) * 0.55 + uAmbient * 0.30;
  col += uT * tr * mix(vec3(1.0, 0.93, 0.80), vec3(1.0), uRib) * alb * (1.0 - 0.72 * rib) * (1.0 - 0.75 * spar) * (1.0 - 0.45 * seam) * (1.0 + 2.2 * cells);
${TAIL}`;
// polished foil on the shell of the pod: every panel a little different in tone, softly dented, brushed. uv = metres / 8 aft, metres / 4 + .25 up
const FOIL = /* glsl */`${HEAD}
void main() {
  vec3 n = normalize(vN), V = -normalize(vR); if (dot(n, V) < 0.0 && !gl_FrontFacing) n = -n; vec3 n0 = n, alb = vC.rgb * vC.rgb; vec2 m = vec2(vUv.x * 8.0, vUv.y * 4.0 - 1.0); float w = max(fwidth(m.x), fwidth(m.y)), k = 1.0 - smoothstep(0.05, 0.2, w);
  float id = m.x < 0.17 ? 0.0 : m.x < 3.08 ? 1.0 : m.x < 4.02 ? 2.0 + step(0.02, m.y) : m.x < 5.15 ? 4.0 : 5.0, t = hsh(vec2(id, 3.0)) - 0.5, aft = smoothstep(2.6, 3.6, m.x);
  if (k > 0.0) n = bump(n, k * ((0.0016 + 0.0050 * aft) * nse(m * vec2(2.3, 2.9) + id * 7.0) + 0.0016 * aft * nse(m * 6.5 + 3.0)));
  float smear = nse(m * vec2(1.1, 3.5) + 11.0) - 0.5; alb *= 1.0 + 0.10 * t + 0.07 * smear; float dirt = smoothstep(0.05, -0.35, m.y) * (0.5 + nse(m * vec2(2.0, 7.0))); alb *= 1.0 - 0.14 * dirt;
  vec3 col = lit(n, V, alb, 0.27 + 0.05 * t + 0.05 * smear - 0.05 * aft, 0.66, vC.a, uJetSh * selfSh(n0));
${TAIL}`;
const DECAL = /* glsl */`
uniform sampler2D uMap;
${COMMON}
void main() {
  float a = texture2D(uMap, vUv).r; if (a < 0.02) discard; vec3 n = normalize(vN), V = -normalize(vR); if (dot(n, V) < 0.0 && !gl_FrontFacing) n = -n; vec3 col = lit(n, V, vC.rgb * vC.rgb, 0.45, 0.0, vC.a, uJetSh * selfSh(n));
  gl_FragColor = vec4(aerial(col, vW, uCamPos), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const BEND = 'float bs = clamp((abs(aX) - 1.0) / 35.0, 0.0, 1.0); float bw = uBend * bs * bs * (2.0 - bs);';

/** three flat displays: attitude and speed, energy, map (drawn once) */
function displays() {
  const c = document.createElement('canvas'); c.width = 1536; c.height = 400; const g = c.getContext('2d'), T = (s, x, y, f, col = '#e8eef2', al = 'center') => { g.fillStyle = col; g.font = `600 ${f}px Bahnschrift, "DIN Alternate", Arial`; g.textAlign = al; g.fillText(s, x, y); }; g.fillStyle = '#05070a'; g.fillRect(0, 0, 1536, 400);
  g.fillStyle = '#2f6fb4'; g.fillRect(90, 20, 332, 180); g.fillStyle = '#7a5128'; g.fillRect(90, 200, 332, 160); g.strokeStyle = '#fff'; g.lineWidth = 3; for (let i = -3; i < 4; i++) if (i) { g.beginPath(); g.moveTo(256 - 28 - 10 * (i % 2 === 0), 200 + i * 32); g.lineTo(256 + 28 + 10 * (i % 2 === 0), 200 + i * 32); g.stroke(); } g.strokeStyle = '#ffd34a'; g.lineWidth = 7; g.beginPath(); g.moveTo(170, 200); g.lineTo(225, 200); g.lineTo(256, 216); g.lineTo(287, 200); g.lineTo(342, 200); g.stroke();
  for (const [x, v, u] of [[46, [44, 41, 38, 35, 32], 'kt'], [466, [2100, 2050, 2000, 1950, 1900], 'm']]) { v.forEach((s, i) => T(s, x, 76 + i * 64, i === 2 ? 32 : 24, i === 2 ? '#7dff9a' : '#c9d2d8')); T(u, x, 30, 22, '#8fa0ab'); }
  T('ENERGY', 768, 44, 30, '#9fd6ff'); [['SOLAR', 45, 66, '#ffd34a'], ['MOTORS', 21, 52, '#7dff9a'], ['BATTERY', 78, 100, '#5cb8ff']].forEach(([s, v, m, col], i) => { const y = 92 + i * 92; T(s, 540, y + 34, 26, '#c9d2d8', 'left'); g.fillStyle = '#1b242c'; g.fillRect(680, y, 220, 48); g.fillStyle = col; g.fillRect(680, y, 220 * v / m, 48); T(v + (i === 2 ? ' %' : ' kW'), 1000, y + 36, 32, '#fff', 'right'); });
  g.strokeStyle = '#24404f'; g.lineWidth = 2; for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(1280, 330, 60 + i * 55, Math.PI, 2 * Math.PI); g.stroke(); } g.strokeStyle = '#d96bff'; g.lineWidth = 5; g.beginPath(); g.moveTo(1280, 330); g.lineTo(1310, 200); g.lineTo(1420, 90); g.stroke(); g.fillStyle = '#fff'; g.fillRect(1240, 322, 80, 7); g.fillRect(1276, 306, 8, 50); T('TRK 052', 1280, 40, 28, '#7dff9a');
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export async function load({ renderer, uniforms, variant = VARIANTS[0], seed }) {
  const [gltf, sheet] = await Promise.all([loadGLBZ(url('si2.glbz')), loadTexture(url('decal.png'), { srgb: false })]), scr = displays();
  const M = new AcMaterials(uniforms), group = new THREE.Group(), root = gltf.scene, N = {}; group.name = 'si2'; group.add(root); const S = M.shared; S.uBend = { value: 0 }; S.uAcUp = { value: new THREE.Vector3(0, 1, 0) };
  const film = (T, r) => M.make(FILM, { uT: { value: T }, uRib: { value: r } }), mats = { parts: M.parts(), ...M.crew(), cells: M.make(CELLS), foil: M.make(FOIL), cab: M.parts(2.6), cabdecal: M.make(DECAL, { uMap: { value: sheet }, uFill: { value: 2.6 } }, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), film: film(0.06, 1), filmt: film(0.62, 0), filmb: film(0.55, -.0001), decal: M.make(DECAL, { uMap: { value: sheet } }, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), glass: M.glass([0.78, 0.84, 0.86, 0.05]), screen: M.screen(scr) }, glow = {};
  root.updateMatrixWorld(true); root.traverse((o) => { if (o.name) N[o.name] = o; });
  // place along the span: per vertex on the wing, one value for a motor (it moves as a whole)
  const span = (o) => { for (let p = o.parent; p; p = p.parent) { if (/^(wing$|aileron)/.test(p.name)) return 'v'; if (/^(nac|led|nav[LR]|pole\d)/.test(p.name) || /^prop/.test(p.name)) return p.getWorldPosition(_v).x; } return null; };
  const setX = (o, x) => { const p = o.geometry.attributes.position, a = new Float32Array(p.count); for (let i = 0; i < p.count; i++) a[i] = x === 'v' ? _v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).x : x; o.geometry.setAttribute('aX', new THREE.BufferAttribute(a, 1)); };
  root.traverse((o) => {
    if (!o.isMesh) return; const m = o.material.name; o.userData.kind = m; const x = span(o); if (x !== null) setX(o, x);
    if (m === 'glow') { const k = o.parent.name; o.material = glow[k] = M.glow(k === 'navL' || k === 'beacon' ? 0xff2a12 : k === 'navR' ? 0x18ff50 : 0xfff4e2, k.startsWith('led') ? 7 : 4); } else o.material = /^(cabin|shell|stick)/.test(o.parent.name) ? (m === 'parts' ? mats.cab : m === 'decal' ? mats.cabdecal : mats[m]) : mats[m];
    if (m === 'glass') o.renderOrder = 4; if (m === 'decal') o.renderOrder = 1; o.frustumCulled = true;
  });
  const F = SI2_FLIGHT, R = F.prop.diameter / 2, sph = new THREE.Vector3(0, .8, 3), extras = root.userData, lod = new Lod(root, { mid: 110, far: 600, inside: 30 }), self = new SelfShadow(S, 37.5, 4096);
  // propeller discs: faint, the slow blades stay visible
  const dg = new THREE.CircleGeometry(R, 64); { const p = dg.attributes.position, u = dg.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / R / 2 + .5, p.getY(i) / R / 2 + .5); } dg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(dg.attributes.position.count * 4).fill(1), 4));
  const discs = [0, 1, 2, 3].map((k) => { const m = M.disc(2, [2, .01, 2, .01]); m.fragmentShader = m.fragmentShader.replace('R = 1.194', `R = ${R.toFixed(2)}`).replace('vec3(0.012, 0.013, 0.015)', 'vec3(0.46)'); const d = new THREE.Mesh(dg.clone(), m); d.position.copy(N['prop' + k].position); d.renderOrder = 5; root.add(d); setX(d, d.position.x); self.skip.add(d); return d; });
  // one shadow map over 75 m: a texel is 2 cm, so the test point has to stand further off the skin than on the small aircraft
  for (const m of M.all) m.fragmentShader = m.fragmentShader.replace('n * (0.012 + 0.03 * (1.0 - g)) + uSunDir * 0.012', 'n * (0.030 + 0.055 * (1.0 - g)) + uSunDir * 0.030');
  for (const m of M.all) { m.vertexShader = m.vertexShader.replace('attribute vec4 color;', 'attribute vec4 color; attribute float aX; uniform float uBend; uniform vec3 uAcUp;').replace('vec4 eye = modelViewMatrix * vec4(position, 1.0);', `vec4 eye = modelViewMatrix * vec4(position, 1.0); ${BEND} eye.xyz += mat3(viewMatrix) * uAcUp * bw;`); if (!m.vertexShader.includes('bw;')) console.warn('si2.js: vertex shader text not found'); }

  const heads = { t: 0, a: 0, ta: 0 }, st = { p: 0, r: 0, y: 0, np: 0, ang: [0, .7, 1.9, 2.6], gear: -1, wheel: 0, t: 0, b: 0, bv: 0 };
  function gearPose(t) { const leg = sstep(.25, 1, t), d = sstep(0, .3, t); hinge(N.gear, -(1 - leg) * 88 * deg); hinge(N.gearDoorL, -d * 95 * deg); hinge(N.gearDoorR, d * 95 * deg); st.gear = t; }
  const up = () => { const e = group.matrixWorld.elements; S.uAcUp.value.set(e[4], e[5], e[6]); };
  const api = {
    group, flight: F, materials: M, nodes: N, extras, variant: VARIANTS[0], lod,
    /** eye of the pilot (own frame); height of the origin above the ground when parked (it stands almost level); height of the wing tips above the ground at rest */
    eye: extras.eyeF, wheels: 2.70, parkedPitch: Math.atan2(-.035, 17.74), tipHeight: 2.6,
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); thr 0..1, gearT (1 = down); V m/s; g load; wow = weight on wheels 0..1 */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, thr = 0, gearT = 0, V = 0, g = 1, camPos = null, wow = 0, rpm = null, lights = true, blur = null, look = 0, bend = null } = {}) {
      st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v); e('p', clamp(pitch, -1, 1), .25); e('r', clamp(roll, -1, 1), .30); e('y', clamp(yaw, -1, 1), .25);
      const D = F.deflection, el = -st.p * (st.p > 0 ? D.elevatorUp : D.elevatorDown) * deg, ail = (v) => -(v > 0 ? D.aileronUp : D.aileronDown) * v * deg; hinge(N.elevatorL, el); hinge(N.elevatorR, el); for (const k of 'AB') { hinge(N['aileronL' + k], ail(-st.r)); hinge(N['aileronR' + k], ail(st.r)); } hinge(N.rudder, st.y * D.rudder * deg); hinge(N.tailLeg, wow > 0 ? st.y * 25 * deg : 0);
      hinge(N.stick, st.p * .16); heads.t -= dt; if (heads.t < 0) { heads.t = 1.5 + 3 * Math.random(); heads.ta = (Math.random() - .5) * .6; } heads.a = follow(heads.a, heads.ta, dt, .35); hinge(N.headF, look + heads.a - st.r * .25);
      // the wing: modelled as in level flight; without lift the tips hang 1.7 m lower, each g more lifts them 1.1 m. Slow spring, a little life in calm air
      const lift = wow > 0 ? Math.min(1, (V / F.speeds.takeoff) ** 2) : clamp(g, -.5, 2.5), want = bend ?? (lift < 1 ? 1.7 : 1.1) * (lift - 1) + (V > 3 ? .10 * Math.sin(st.t * 1.7) + .07 * Math.sin(st.t * 2.9 + 1) : 0);
      if (bend !== null || dt <= 0 || dt > .5) { st.b = want; st.bv = 0; } else for (let i = 0, h = dt / 4; i < 4; i++) { st.bv += (14 * (want - st.b) - 3.2 * st.bv) * h; st.b += st.bv * h; } S.uBend.value = st.b;
      if (gearT !== st.gear) gearPose(gearT); if (wow > 0) { st.wheel -= V * dt; hinge(N.wheelM, st.wheel / .20); hinge(N.tailWheel, st.wheel / .125); }
      const w = rpm ?? (thr > .01 ? 170 + 355 * Math.sqrt(clamp(thr, 0, 1)) : V > 8 ? 70 : 0), rps = e('np', w, 1.4) / 60; api.sound.rpm = st.np; const b = blur ?? sstep(2.2, 6, rps);
      for (let k = 0; k < 4; k++) { const s = k < 2 ? 1 : -1; st.ang[k] = (st.ang[k] + s * rps * (1 + (k - 1.5) * .006) * 2 * Math.PI * dt) % (2 * Math.PI); hinge(N['prop' + k], st.ang[k]); const d = discs[k], u = d.material.uniforms; d.visible = b > .02 && lod.a < 2; u.uBlur.value = b * .55; u.uPhase.value = st.ang[k]; d.updateMatrixWorld(); u.uCtr.value.copy(d.matrixWorld); }
      if (camPos) lod.update(camPos.distanceTo(_v.copy(group.position)));
      for (const k in glow) glow[k].uniforms.uOn.value = !lights ? 0 : k === 'beacon' ? (st.t % 1.4 < .12 ? 1 : 0) : k.startsWith('led') ? (gearT > .5 ? 1 : .0) : 1;
      up();
    },
    selfShadow(r, camera) {
      self.render(r, camera, group, sph); up();
      if (self.mat && !self.mat.userData.bend) { self.mat.userData.bend = 1; self.mat.onBeforeCompile = (s) => { s.uniforms.uBend = S.uBend; s.uniforms.uAcUp = S.uAcUp; s.vertexShader = 'attribute float aX; uniform float uBend; uniform vec3 uAcUp;\n' + s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>\n${BEND} mvPosition.xyz += mat3(viewMatrix) * uAcUp * bw; gl_Position = projectionMatrix * mvPosition;`); }; self.mat.needsUpdate = true; }
    },
    async setVariant() { api.variant = VARIANTS[0]; }, sound: new SolarSound(F.sound),
    dispose() { api.crew?.dispose(); M.dispose(); self.dispose(); sheet.dispose(); scr.dispose(); root.traverse((o) => o.geometry?.dispose()); api.sound.stop(); },
  };
  gearPose(0); if (N.pilotF && N.headF) api.crew = await boardCrew({ root, materials: mats, lod, seed, seats: [{ body: 'pilotF', head: 'headF', gear: 'headset' }] }); root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; }); return api;
}
