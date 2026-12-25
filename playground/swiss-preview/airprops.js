// The things that stand on an airfield: ground lights, signs, windsock, and parked vehicles. Everything follows from the
// outlines in data/airfields.json: runway designators from the field's ref, lengths from its thresholds. Taxiway letters are
// not in our data, so no sign carries one. Vehicles park only where there is no tarmac, no building and no road.
import { WINCH, winchAt, winchGeo } from './winch.js?v=c1226x';
import { parkedKit } from './airparked.js?v=c1226x';
import * as THREE from 'three';
import { U as SU, CURV_VERT, ATMOS, SHADOW, RELIEF } from './shaders.js?v=c1226x';
import { carGeometries } from '../berkeley/landmarks/streets/vehicles.js';
import { roadsAt } from './meadowlife.js?v=c1226x';
import { fieldMap } from './airgrass.js?v=c1226x';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z), UP = V3(0, 1, 0), rgb = (h) => new THREE.Color(h).toArray();
const NIGHT = 'float night = 1.0 - smoothstep(0.03, 0.30, uSunDir.y);';

// ------------------------------------------------------------------ materials
export function solid(tex) {
  return new THREE.ShaderMaterial({
    uniforms: { ...SU, uTex: { value: tex || null } }, side: THREE.DoubleSide, vertexColors: true,
    vertexShader: /* glsl */`
${CURV_VERT}
attribute float aTint, aGlow;
varying vec3 vCol, vW, vN; varying float vGlow; varying vec2 vUv;
void main() {
  mat4 M = modelMatrix;
#ifdef USE_INSTANCING
  M = M * instanceMatrix;
#endif
  vec4 wp = M * vec4(position, 1.0); vW = wp.xyz; vN = normalize(mat3(M) * normal); vUv = uv;
  vCol = color;
#ifdef USE_INSTANCING_COLOR
  vCol = mix(color, instanceColor * color.r, aTint);
#endif
  vGlow = aGlow;
  gl_Position = projectionMatrix * eyeOf(curved(wp));
}`,
    fragmentShader: /* glsl */`
uniform vec3 uCamPos; uniform sampler2D uTex;
varying vec3 vCol, vW, vN; varying float vGlow; varying vec2 vUv;
${ATMOS}
${SHADOW}
${RELIEF}
void main() {
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
  float sh = terrainShadow(vW, vec3(0.0, 1.0, 0.0));
  ${NIGHT}
  vec3 base = vCol;
  ${tex ? 'vec4 t = texture2D(uTex, vUv); base = mix(vCol, t.rgb, step(0.0, vUv.x));' : ''}
  vec3 col = base * reliefLight(n, sh, 0.8 + 0.2 * n.y) * PHOTO_GAIN;
  // glazing (the near-black blue of the windows) mirrors the sky above and the land below; paint has a faint gloss
  { vec3 V = normalize(uCamPos - vW), R = reflect(-V, n); float mx = max(base.r, max(base.g, base.b)), gl = step(mx, 0.03) * step(base.r * 1.4, base.b), F = 0.07 + 0.6 * pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 3.0);
    vec3 env = mix(vec3(0.05, 0.065, 0.035) * reliefLight(vec3(0.0, 1.0, 0.0), 1.0, 1.0), mix(uHorizon, mix(uZenith, uHorizon, 0.45), sqrt(max(R.y, 0.0))), smoothstep(-0.04, 0.1, R.y));
    col = mix(col, env, gl * F); col += sheen(n, V, 0.45, 0.35 * (1.0 - gl), sh); }
  col += base * night * ${tex ? '0.13 * step(0.0, vUv.x)' : '2.2 * vGlow'};
  gl_FragColor = vec4(aerial(col, vW, uCamPos), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
}
function wire(far = 1, px = 0.55, shade = [0.09, 0.085, 0.075]) {   // px: half its least width in pixels   // two strands; never thinner than about a pixel, gone before they would sparkle
  return new THREE.ShaderMaterial({
    uniforms: { ...SU }, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
${CURV_VERT}
attribute float aSide; attribute vec2 aLat; uniform float uPxK;
varying vec3 vW;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0); float d = length(wp.xyz - uCamPos);
  wp.xyz += vec3(aLat.x, aSide, aLat.y) * max(0.008, ${px.toFixed(2)} * uPxK * d) * (1.0 - smoothstep(${(140 * far).toFixed(1)}, ${(230 * far).toFixed(1)}, d)); vW = wp.xyz;
  gl_Position = projectionMatrix * eyeOf(curved(wp));
}`,
    fragmentShader: /* glsl */`
uniform vec3 uCamPos;
varying vec3 vW;
${ATMOS}
${SHADOW}
${RELIEF}
void main() {
  gl_FragColor = vec4(aerial(vec3(${shade.join(', ')}) * reliefLight(vec3(0.0, 1.0, 0.0), terrainShadow(vW, vec3(0.0, 1.0, 0.0)), 0.9) * PHOTO_GAIN, vW, uCamPos), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
}
function halo() {   // a soft glow around each lamp from dusk on; nothing by day
  return new THREE.ShaderMaterial({
    uniforms: { ...SU }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true,
    vertexShader: /* glsl */`
${CURV_VERT}
uniform vec3 uSunDir; uniform float uPxK;
varying vec3 vCol; varying float vA;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0); float d = length(wp.xyz - uCamPos);
  ${NIGHT}
  vCol = color; vA = night * 0.75 * (1.0 - smoothstep(2500.0, 6000.0, d));
  gl_PointSize = clamp(1.2 / (uPxK * max(d, 1.0)), 3.0, 24.0);
  gl_Position = vA > 0.001 ? projectionMatrix * eyeOf(curved(wp)) : vec4(0.0, 0.0, -2.0, 1.0);
}`,
    fragmentShader: /* glsl */`
varying vec3 vCol; varying float vA;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0, a = max(0.0, 1.0 - r); gl_FragColor = vec4(vCol, a * a * vA);
  #include <colorspace_fragment>
}`,
  });
}
function shade() {   // soft contact shadow under a vehicle
  return new THREE.ShaderMaterial({
    uniforms: { ...SU }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -40,
    vertexShader: /* glsl */`
${CURV_VERT}
varying vec2 vUv;
void main() { vUv = uv; vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * eyeOf(curved(wp)); }`,
    fragmentShader: /* glsl */`
varying vec2 vUv;
void main() { vec2 q = abs(vUv - 0.5) * 2.0; gl_FragColor = vec4(0.0, 0.0, 0.0, 0.5 * (1.0 - smoothstep(0.55, 1.0, q.x)) * (1.0 - smoothstep(0.5, 1.0, q.y))); }`,
  });
}

// ------------------------------------------------------------------ geometry
export class Acc {
  constructor() { this.p = []; this.c = []; this.t = []; this.g = []; this.u = []; }
  tri(a, b, c, col, tint = 0, glow = 0, uv) { this.p.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) { this.c.push(...col); this.t.push(tint); this.g.push(glow); this.u.push(...(uv ? uv[i] : [-1, -1])); } }
  quad(a, b, c, d, col, tint, glow, uv) { this.tri(a, b, c, col, tint, glow, uv && [uv[0], uv[1], uv[2]]); this.tri(a, c, d, col, tint, glow, uv && [uv[0], uv[2], uv[3]]); }
  box(x0, x1, y0, y1, z0, z1, col, tint, glow) {
    const q = (a, b, c, d) => this.quad(a, b, c, d, col, tint, glow);
    q([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]);
    q([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]); q([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
    q([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]); q([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
  }
  geo() {
    const g = new THREE.BufferGeometry(), f = (a, n) => new THREE.Float32BufferAttribute(a, n);
    g.setAttribute('position', f(this.p, 3)); g.setAttribute('color', f(this.c, 3)); g.setAttribute('aTint', f(this.t, 1)); g.setAttribute('aGlow', f(this.g, 1)); g.setAttribute('uv', f(this.u, 2));
    g.computeVertexNormals(); g.computeBoundingSphere(); return g;
  }
}
const DARK = rgb(0x26282a), STEEL = rgb(0x8d9194), GLASS = rgb(0x1c2630), WHITE = rgb(0xe8e8e4), TYRE = rgb(0x17181a);
function lampGeo() {   // base, stem, housing and a lens in the instance's colour
  const A = new Acc();
  A.box(-0.09, 0.09, 0, 0.05, -0.09, 0.09, STEEL); A.box(-0.022, 0.022, 0.05, 0.27, -0.022, 0.022, rgb(0xd8a81c));
  A.box(-0.08, 0.08, 0.27, 0.32, -0.08, 0.08, DARK);
  A.box(-0.055, 0.055, 0.32, 0.41, -0.055, 0.055, WHITE, 1, 1);
  return A.geo();
}
export function car(type) {
  const g = carGeometries(type), A = new Acc();
  for (const [geo, tint] of [[g.body, 1], [g.dark, 0]]) { const p = geo.attributes.position.array, c = geo.attributes.color?.array; for (let i = 0; i < p.length; i += 9) A.tri(p.slice(i, i + 3), p.slice(i + 3, i + 6), p.slice(i + 6, i + 9), c ? [c[i], c[i + 1], c[i + 2]] : [1, 1, 1], tint); }
  return A.geo();
}
const wheels = (A, xs, hw, r) => { for (const x of xs) for (const s of [-1, 1]) A.box(x - r, x + r, 0, 2 * r, s * hw - 0.18, s * hw + 0.18, TYRE); };
function fuelTruck(paint = 0x5c6650) {   // x = front
  const A = new Acc(), body = rgb(paint);
  wheels(A, [2.4, -1.3, -2.5], 1.05, 0.5); A.box(-3.4, 3.4, 0.6, 0.95, -1.0, 1.0, DARK);
  A.box(1.7, 3.4, 0.95, 2.5, -1.15, 1.15, body); A.box(3.38, 3.42, 1.7, 2.3, -1.0, 1.0, GLASS); A.box(2.3, 3.2, 1.7, 2.3, -1.17, 1.17, GLASS);
  const n = 10; for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = (i + 1) / n * 6.2832, P = (x, t) => [x, 1.85 + Math.sin(t) * 0.85, Math.cos(t) * 1.12]; A.quad(P(-3.3, a), P(1.4, a), P(1.4, b), P(-3.3, b), rgb(0xb9bcb8)); A.tri([-3.3, 1.85, 0], P(-3.3, a), P(-3.3, b), STEEL); A.tri([1.4, 1.85, 0], P(1.4, b), P(1.4, a), STEEL); }
  return A.geo();
}
function fireTruck() {
  const A = new Acc(), red = rgb(0xa81c14);
  wheels(A, [2.6, -1.2, -2.7], 1.1, 0.6); A.box(-3.9, 3.9, 0.7, 1.15, -1.2, 1.2, red);
  A.box(1.9, 3.9, 1.15, 3.0, -1.22, 1.22, red); A.box(3.88, 3.93, 2.0, 2.75, -1.08, 1.08, GLASS); A.box(2.4, 3.6, 2.0, 2.7, -1.24, 1.24, GLASS);
  A.box(-3.9, 1.7, 1.15, 2.8, -1.22, 1.22, red); A.box(-3.91, 1.71, 1.55, 1.75, -1.23, 1.23, WHITE);
  A.box(-3.4, 1.2, 2.8, 2.98, -0.45, 0.45, STEEL); A.box(2.3, 2.7, 3.0, 3.18, -0.8, 0.8, rgb(0x2448a0));
  return A.geo();
}
const suitcases = [0x2a3d5c, 0x7a1f1f, 0x222326, 0x4a5a3a, 0x9a9da0, 0x5a3a24];
function cart() {   // a baggage cart with its roof and some suitcases
  const A = new Acc(); wheels(A, [0.9, -0.9], 0.6, 0.2); A.box(-1.35, 1.35, 0.4, 0.5, -0.75, 0.75, STEEL); A.box(1.35, 2.0, 0.42, 0.48, -0.04, 0.04, DARK);
  for (const x of [-1.3, 1.3]) for (const z of [-0.7, 0.7]) A.box(x - 0.03, x + 0.03, 0.5, 1.75, z - 0.03, z + 0.03, STEEL); A.box(-1.4, 1.4, 1.75, 1.8, -0.8, 0.8, rgb(0xd6d8d6));
  for (let i = 0; i < 9; i++) { const x = -1.05 + (i % 4) * 0.68, y = i < 6 ? 0.5 : 0.95, z = i % 2 ? -0.36 : 0.36; A.box(x - 0.29, x + 0.29, y, y + 0.36 + (i % 3) * 0.06, z - 0.3, z + 0.3, rgb(suitcases[i % 6])); }
  return A.geo();
}
function lorry(A, col, l) { wheels(A, [l / 2 - 1, -l / 2 + 1.2], 0.95, 0.42); A.box(-l / 2, l / 2, 0.5, 0.85, -1, 1, DARK); A.box(l / 2 - 1.5, l / 2, 0.85, 2.05, -1.02, 1.02, col); A.box(l / 2 - 0.02, l / 2 + 0.02, 1.35, 1.95, -0.92, 0.92, GLASS); A.box(l / 2 - 1.1, l / 2 - 0.2, 1.35, 1.95, -1.04, 1.04, GLASS); }
function stairs() {   // passenger stairs on a small lorry, up over its cab to the front
  const A = new Acc(), n = 14; lorry(A, rgb(0xe6e7e4), 6.4);
  for (let i = 0; i < n; i++) { const x = -3 + i * 0.4, y = 0.9 + i * 0.2; A.box(x, x + 0.42, y, y + 0.06, -0.7, 0.7, STEEL); A.box(x, x + 0.03, y - 0.2, y, -0.7, 0.7, DARK); for (const z of [-0.76, 0.76]) { A.box(x, x + 0.42, y - 0.2, y + 0.12, z - 0.03, z + 0.03, WHITE); A.box(x, x + 0.42, y + 0.95, y + 1.02, z - 0.03, z + 0.03, STEEL); if (i % 3 === 0) A.box(x, x + 0.05, y + 0.1, y + 0.97, z - 0.025, z + 0.025, STEEL); } }
  A.box(2.55, 3.9, 3.62, 3.7, -0.8, 0.8, STEEL); for (const z of [-0.78, 0.78]) { A.box(2.55, 3.9, 4.62, 4.7, z - 0.03, z + 0.03, STEEL); A.box(3.85, 3.9, 3.7, 4.65, z - 0.03, z + 0.03, STEEL); } for (const z of [-0.6, 0.6]) A.box(-0.1, 0.05, 0.85, 2.2, z - 0.05, z + 0.05, DARK);
  return A.geo();
}
function belt() {   // belt loader: a low cart with a sloping conveyor
  const A = new Acc(), y = rgb(0xd8a01a); wheels(A, [1.3, -1.3], 0.85, 0.36); A.box(-2.2, 2.2, 0.4, 0.85, -0.95, 0.95, y); A.box(-1.6, -0.7, 0.85, 1.25, 0.35, 0.95, DARK);
  const n = 10, X = (i) => -3.4 + i * 0.7, Y = (i) => 0.75 + i * 0.19; for (let i = 0; i < n; i++) { const a = [X(i), Y(i), -0.62], b = [X(i), Y(i), 0.1], c = [X(i + 1), Y(i + 1), 0.1], d = [X(i + 1), Y(i + 1), -0.62]; A.quad(a, b, c, d, i % 2 ? DARK : rgb(0x333538)); for (const z of [-0.66, 0.14]) { const h = 0.14; A.quad([X(i), Y(i) - h, z], [X(i + 1), Y(i + 1) - h, z], [X(i + 1), Y(i + 1) + h, z], [X(i), Y(i) + h, z], y); A.quad([X(i), Y(i) + h, z], [X(i + 1), Y(i + 1) + h, z], [X(i + 1), Y(i + 1) - h, z], [X(i), Y(i) - h, z], y); } A.quad([X(i), Y(i) - 0.14, 0.1], [X(i), Y(i) - 0.14, -0.62], [X(i + 1), Y(i + 1) - 0.14, -0.62], [X(i + 1), Y(i + 1) - 0.14, 0.1], DARK); }
  return A.geo();
}
function apronBus() {
  const A = new Acc(); wheels(A, [4, -3.6], 1.15, 0.48); A.box(-6, 6, 0.3, 1.25, -1.4, 1.4, WHITE); A.box(-5.96, 5.96, 1.25, 2.45, -1.37, 1.37, GLASS); A.box(-6, 6, 2.45, 2.95, -1.4, 1.4, WHITE); for (const x of [-6, -3.6, -1.2, 1.2, 3.6, 5.85]) A.box(x, x + 0.15, 1.25, 2.45, -1.4, 1.4, WHITE); A.box(-5.9, 5.9, 0.75, 0.95, -1.41, 1.41, rgb(0xb8201a));
  return A.geo();
}
function chute() {   // the small parachute that keeps the end of a winch cable tidy; opens downwards along -y
  const A = new Acc(), n = 10, P = (i, r, y) => [Math.cos(i / n * 6.2832) * r, y, Math.sin(i / n * 6.2832) * r]; for (let i = 0; i < n; i++) { const c = i % 2 ? rgb(0xf0ece2) : rgb(0xe8610e); A.tri([0, 0.55, 0], P(i + 1, 0.45, 0.42), P(i, 0.45, 0.42), c); A.quad(P(i, 0.45, 0.42), P(i + 1, 0.45, 0.42), P(i + 1, 0.7, 0), P(i, 0.7, 0), c); A.quad(P(i, 0.7, 0), P(i + 0.15, 0.7, 0), [0, -1.5, 0], [0, -1.5, 0], DARK); }
  return A.geo();
}
function person(arm = 0) {   // ground crew: work trousers, a bright vest in the instance's colour
  const A = new Acc(), skin = rgb(0xc99a78), navy = rgb(0x22293a); for (const z of [-0.1, 0.1]) { A.box(-0.09, 0.09, 0.08, 0.84, z - 0.085, z + 0.085, navy); A.box(-0.1, 0.17, 0, 0.09, z - 0.085, z + 0.085, DARK); }
  A.box(-0.13, 0.13, 0.82, 1.42, -0.21, 0.21, [1, 1, 1], 1); A.box(-0.135, 0.135, 1.02, 1.08, -0.215, 0.215, rgb(0xd8dad8)); for (const z of [-0.27, 0.27]) { if (z > 0 && arm === 1) { A.box(-0.06, 0.06, 1.26, 1.4, 0.21, 0.76, navy); A.box(-0.05, 0.07, 1.22, 1.38, 0.76, 0.88, skin); continue; } if (z > 0 && arm === 2) { A.box(-0.06, 0.06, 1.3, 1.92, z - 0.06, z + 0.06, navy); A.box(-0.05, 0.05, 1.92, 2.03, z - 0.05, z + 0.05, skin); continue; }   /* 1: holds a wing tip, 2: gives the signal */
    A.box(-0.07, 0.07, 0.86, 1.4, z - 0.06, z + 0.06, navy); A.box(-0.05, 0.05, 0.76, 0.86, z - 0.05, z + 0.05, skin); }
  A.box(-0.1, 0.1, 1.44, 1.7, -0.09, 0.09, skin); A.box(-0.12, 0.11, 1.62, 1.76, -0.1, 0.1, rgb(0x2a221c)); for (const z of [-0.115, 0.115]) A.box(-0.05, 0.05, 1.5, 1.62, z - 0.025, z + 0.025, rgb(0xc8201a));
  return A.geo();
}
function board() { const A = new Acc(); A.box(-0.9, 0.9, 0.02, 0.24, -0.16, 0.16, [1, 1, 1], 1); return A.geo(); }   // white and orange boards along a grass strip
function tug() {
  const A = new Acc(), y = rgb(0xc8920e);
  wheels(A, [1.0, -1.0], 0.85, 0.42); A.box(-1.8, 1.8, 0.35, 1.05, -0.8, 0.8, y); A.box(-1.6, -0.3, 1.05, 1.9, -0.75, 0.75, GLASS); A.box(-1.65, -0.25, 1.9, 2.0, -0.8, 0.8, y); A.box(1.8, 2.3, 0.45, 0.6, -0.1, 0.1, DARK);
  return A.geo();
}


// ------------------------------------------------------------------ signs: one painted sheet per field
function signSheet(list) {
  const W = 256, H = 96, c = document.createElement('canvas'); c.width = W * 2; c.height = H * Math.ceil(list.length / 2); const g = c.getContext('2d');
  const uv = list.map((s, i) => {
    const x = (i % 2) * W, y = Math.floor(i / 2) * H, [bg, fg] = { hold: ['#b4141a', '#fff'], dir: ['#f0c016', '#111'], dist: ['#101113', '#fff'] }[s.kind];
    g.fillStyle = bg; g.fillRect(x, y, W, H); g.strokeStyle = s.kind === 'dir' ? '#111' : '#fff'; g.lineWidth = 6; g.strokeRect(x + 8, y + 8, W - 16, H - 16);
    g.fillStyle = fg; g.font = '700 58px "Arial Narrow", Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s.text, x + W / 2, y + H / 2 + 3, W - 30);
    const u0 = x / c.width, u1 = (x + W) / c.width, v0 = 1 - (y + H) / c.height, v1 = 1 - y / c.height; return [u0, u1, v0, v1];
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; return { tex: t, uv };
}

export class AirProps {
  constructor(airfields) {
    this.af = airfields; this.solid = solid(); this.wire = wire(); this.cable = wire(12, 0.75, [0.02, 0.02, 0.022]); this.helper = person(1); this.signaller = person(2); this.chute = chute(); this.winch = winchGeo(Acc, rgb); this.halo = halo(); this.shade = shade();
    this.lamp = lampGeo(); this.cars = ['hatch', 'sedan', 'suv', 'van'].map(car); this.follow = car('suv'); this.fuel = fuelTruck(); this.fire = fireTruck(); this.tug = tug(); this.fuelCiv = fuelTruck(0xe4e6e3); this.cart = cart(); this.stairs = stairs(); this.belt = belt(); this.bus = apronBus(); this.person = person(); this.board = board(); this.kit = parkedKit(Acc);
    this.blob = new THREE.PlaneGeometry(1, 1); this.blob.rotateX(-Math.PI / 2);
  }
  put(f, geo, mat, list) {   // list: [x, z, yaw, lift, colour, scale]
    if (!list.length) return null;
    const im = new THREE.InstancedMesh(geo, mat, list.length), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), one = V3(1, 1, 1), col = new THREE.Color();
    list.forEach((e, i) => { M.compose(V3(e[0], this.af.lay(f, e[0], e[1], 0) + e[3], e[1]), Q.setFromAxisAngle(UP, e[2]), e[5] || one); im.setMatrixAt(i, M); if (e[4] !== undefined) im.setColorAt(i, col.set(e[4])); });
    im.userData.items = list; im.computeBoundingSphere(); f.grp.add(im); f.props.push(im); return im;
  }
  build(f) {
    f.props = []; f.propLod = -1;
    const map = fieldMap(f), lights = [], boards = [];
    const lamp = (x, z, c) => lights.push([x, z, 0, -0.02, c]);
    const WHITE_L = 0xfff0cc, GREEN = 0x1fd66a, RED = 0xe8261c, BLUE = 0x1c46e0;
    for (const q of [f, ...f.parts]) { const L = q.L, hw = q.hw, at = (s, w) => { const p = q.at(s, w, 0); return [p.x, p.z]; }, n = Math.max(2, Math.round(L / 60));
    if (f.grass) { const yaw = -Math.atan2(f.dir.z, f.dir.x); for (let i = 0; i <= n; i++) for (const e of [-1, 1]) { const [x, z] = at(L * i / n, e * (hw + 0.6)); boards.push([x, z, yaw, 0, i === 0 || i === n ? 0xe05a1a : 0xf2f2ee]); } continue; }
    for (let i = 0; i <= n; i++) for (const e of [-1, 1]) lamp(...at(L * i / n, e * (hw + 1.2)), WHITE_L);
    for (const [s, o] of [[0, -1], [L, 1]]) {   // ends: green towards the approach, red towards the runway
      for (let i = 0; i < 8; i++) { const w = -hw + 1 + i * (2 * hw - 2) / 7; lamp(...at(s + o * 6, w), GREEN); lamp(...at(s + o * 5.4, w), RED); }
      if (L > 700) for (let r = 1; r <= 5; r++) for (let i = -2; i <= 2; i++) { const [x, z] = at(s + o * (6 + r * 30), i * 1.6); if (map.dist(x, z) > 3) lamp(x, z, WHITE_L); }   // approach lights, where there is room
    }
    }
    // taxiways: blue on both edges; holding and direction signs where one reaches the runway
    const holds = [], refs = String(f.ref || '').split('/');
    for (const t of f.taxi) {
      let run = 8;
      for (let i = 0; i + 1 < t.p.length; i++) {
        const [x0, z0] = t.p[i], [x1, z1] = t.p[i + 1], l = Math.hypot(x1 - x0, z1 - z0); if (l < 0.05) continue;
        const ux = (x1 - x0) / l, uz = (z1 - z0) / l;
        for (; run < l; run += 30) for (const e of [-1, 1]) {
          const x = x0 + ux * run - uz * e * (t.w / 2 + 0.9), z = z0 + uz * run + ux * e * (t.w / 2 + 0.9), [s, w] = f.sw(x, z);
          if (map.dist(x, z) > 0 && !(s > -5 && s < f.L + 5 && Math.abs(w) < f.hw + 4)) lamp(x, z, BLUE);
        }
        run -= l;
        const [s0, w0] = f.sw(x0, z0), [s1, w1] = f.sw(x1, z1), H = f.hw + (f.L < 1000 ? 14 : 32);
        if (refs.length === 2 && (Math.abs(w0) - H) * (Math.abs(w1) - H) < 0) {
          const k = (H - Math.abs(w0)) / (Math.abs(w1) - Math.abs(w0)), s = s0 + (s1 - s0) * k, side = Math.sign(Math.abs(w0) > H ? w0 : w1);
          if (!f.grass && s > -30 && s < f.L + 30 && !holds.some((h) => Math.abs(h.s - s) < 60 && h.side === side)) holds.push({ s, side, x: x0 + (x1 - x0) * k, z: z0 + (z1 - z0) * k, ux, uz, hw: t.w / 2 });
        }
      }
    }
    this.put(f, this.lamp, this.solid, f.grass ? [] : lights); this.put(f, this.board, this.solid, boards);
    if (!f.grass) { const P = [], C = [], col = new THREE.Color(); for (const e of lights) { P.push(e[0], 0, e[1]); col.set(e[4]); C.push(col.r, col.g, col.b); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
      const pts = new THREE.Points(g, this.halo); pts.frustumCulled = false; f.grp.add(pts); f.halos = pts; }
    this.signs(f, map, holds, refs);
    this.windsock(f, map); if (WINCH.has(f.id)) { const p = winchAt(f); const y = -Math.atan2(f.dir.z, f.dir.x); this.put(f, this.winch, this.solid, [[p.x, p.z, y, -0.07]]); this.put(f, this.blob, this.shade, [[p.x, p.z, y, 0.05, undefined, V3(9, 1, 3.6)]]); }
    f.parked = false;
  }
  signs(f, map, holds, refs) {
    const list = [], add = (kind, text, x, z, fx, fz, w) => list.push({ kind, text, x, z, fx, fz, w });   // f*: the way the face looks
    for (const h of holds) {
      // the aircraft comes towards the runway: its heading, and the two sides of it
      const p = f.at(h.s, 0, 0), hx0 = p.x - h.x, hz0 = p.z - h.z, sg = Math.sign(h.ux * hx0 + h.uz * hz0) || 1, hx = h.ux * sg, hz = h.uz * sg, lx = hz, lz = -hx;
      const a = f.at(0, 0, 0), aLeft = (a.x - h.x) * lx + (a.z - h.z) * lz > 0, l = aLeft ? refs[0] : refs[1], r = aLeft ? refs[1] : refs[0];
      const off = h.hw + 3.5;
      add('hold', `${l}-${r}`, h.x + lx * off, h.z + lz * off, -hx, -hz, 1.9);
      add('dir', `\u2190${l}   ${r}\u2192`, h.x - lx * off, h.z - lz * off, -hx, -hz, 2.1);
    }
    // distance boards: metres of runway left, every 300 m, on one side
    if (f.L > 1200) for (let s = 300; s < f.L - 250; s += 300) {
      const p = f.at(s, f.hw + 14, 0); if (map.dist(p.x, p.z) < 4) continue;
      const rem = (v) => String(Math.round(v / 100) * 100);
      add('dist', rem(f.L - s), p.x, p.z, -f.dir.x, -f.dir.z, 1.3); add('dist', rem(s), p.x + f.dir.x * 0.08, p.z + f.dir.z * 0.08, f.dir.x, f.dir.z, 1.3);
    }
    if (!list.length) return;
    const { tex, uv } = signSheet(list), A = new Acc(), ys = [];
    list.forEach((s, i) => {
      const rx = s.fz, rz = -s.fx, h = s.w / 2, v0 = A.p.length / 3, [u0, u1, q0, q1] = uv[i];   // r: the viewer's right
      const P = (a, y, o = 0) => [s.x + rx * a + s.fx * o, y, s.z + rz * a + s.fz * o];
      A.quad(P(-h, 0.3, 0.03), P(h, 0.3, 0.03), P(h, 0.3 + s.w * 0.375, 0.03), P(-h, 0.3 + s.w * 0.375, 0.03), WHITE, 0, 0, [[u0, q0], [u1, q0], [u1, q1], [u0, q1]]);
      if (s.kind !== 'dist') A.quad(P(h, 0.3, -0.03), P(-h, 0.3, -0.03), P(-h, 0.3 + s.w * 0.375, -0.03), P(h, 0.3 + s.w * 0.375, -0.03), DARK);
      for (const a of [-h * 0.7, h * 0.7]) A.quad(P(a - 0.04, 0), P(a + 0.04, 0), P(a + 0.04, 0.3), P(a - 0.04, 0.3), STEEL);
      ys.push([v0, A.p.length / 3, s.x, s.z]);
    });
    const g = A.geo(), o = new THREE.Mesh(g, solid(tex)); o.frustumCulled = false; f.grp.add(o);
    f.signMesh = { o, ys, base: Float32Array.from(g.attributes.position.array) };
  }
  windsock(f, map) {
    let p = null; for (const [s, w] of [[260, f.hw + 45], [260, -f.hw - 45], [f.L - 260, f.hw + 45], [f.L - 260, -f.hw - 45]]) { const q = f.at(s, w, 0); if (map.dist(q.x, q.z) > 14) { p = q; break; } }
    if (!p) return;
    const A = new Acc(), orange = rgb(0xe8610e);
    A.box(-0.06, 0.06, 0, 5.5, -0.06, 0.06, STEEL); A.box(-0.6, 0.6, 0, 0.04, -0.6, 0.6, WHITE);
    const n = 8, ring = (i) => { const x = 0.15 + i * 0.55, r = 0.45 - i * 0.055, y = 5.35 - i * i * 0.045; return Array.from({ length: n }, (_, k) => [x, y + Math.cos(k / n * 6.2832) * r, Math.sin(k / n * 6.2832) * r]); };
    for (let i = 0; i < 5; i++) { const a = ring(i), b = ring(i + 1); for (let k = 0; k < n; k++) A.quad(a[k], b[k], b[(k + 1) % n], a[(k + 1) % n], i % 2 ? WHITE : orange); }
    this.put(f, A.geo(), this.solid, [[p.x, p.z, -Math.atan2(f.dir.z, f.dir.x), 0]]);
  }
  /** cars beside the buildings of the field and ground vehicles at the edge of the aprons, once the buildings are there */
  park(f, cam) {
    if (Math.hypot(cam.x - f.mid[0], cam.z - f.mid[1]) > 2500) return;
    const B = window.buildings, marks = window.__marks, map = fieldMap(f);
    if (this.af.terrain.viewPending > 0 || !B?.footprints || B.pending !== 0 || !marks) return;
    if (marks.busy) return;
    f.parked = true; f.parkJob = this._park(f, map, B, marks);
  }
  * _park(f, map, B, marks) {   /* in steps, see Airfields.work */
    const small = f.grass || f.L < 1000, big = f.L > 2400 && f.apron.length > 5 && f.taxi.length > 100 && /^(LSZH|LSGG|LFSB)$/.test(f.id), civil = big || /^(LSZB|LSZA|LSGS|LSZR|LSZG|LSZS)$/.test(f.id);
    const { x0, z0, W, H, data } = map, occ = new OffscreenCanvas(W, H), g = occ.getContext('2d', { willReadFrequently: true }), centres = [];
    g.scale(0.5, 0.5); g.translate(-x0, -z0); g.lineWidth = 4; g.lineJoin = 'round';
    const halls = [];
    for (const c of B.footprints()) { const t = c.tris; for (let i = 0; i + 5 < t.length; i += 6) { const x = t[i] + c.ox, z = t[i + 1] + c.oz; if (x < x0 || z < z0 || x > x0 + W * 2 || z > z0 + H * 2) continue;
      g.beginPath(); g.moveTo(x, z); g.lineTo(t[i + 2] + c.ox, t[i + 3] + c.oz); g.lineTo(t[i + 4] + c.ox, t[i + 5] + c.oz); g.closePath(); g.fill(); g.stroke(); centres.push([x, z]); } yield; }
    for (const l of marks.list) if (/flugplatz|pilatus/.test(l.id)) for (const q of l.at || []) { const p = f.localOf(q); if (p[0] > x0 && p[1] > z0 && p[0] < x0 + W * 2 && p[1] < z0 + H * 2) halls.push(p); }
    const px = g.getImageData(0, 0, W, H).data, road = roadsAt(), probe = V3(0, 0, 0), taken = [];
    const hallNear = (x, z) => halls.some((h) => Math.abs(h[0] - x) < 60 && Math.abs(h[1] - z) < 60);
    const open = (x, z) => { const i = Math.floor((x - x0) / 2), j = Math.floor((z - z0) / 2); if (i < 0 || j < 0 || i >= W || j >= H || px[(j * W + i) * 4 + 3] > 60 || road?.(x, z)) return false; if (!hallNear(x, z)) return true; probe.set(x, this.af.lay(f, x, z, 1.2), z); return !marks.hit(probe, 2.5); };
    const free = (x, z, clear) => { const i = Math.floor((x - x0) / 2), j = Math.floor((z - z0) / 2); if (i < 0 || j < 0 || i >= W || j >= H) return false;
      if (px[(j * W + i) * 4 + 3] > 60 || map.dist(x, z) < clear || road?.(x, z)) return false;
      const [s, w] = f.sw(x, z); if (s > (small ? -110 : -250) && s < f.L + (small ? 110 : 250) && Math.abs(w) < f.hw + (small ? 32 : 75)) return false;   // nothing parks in the strip around the runway
      probe.set(x, this.af.lay(f, x, z, 1.2), z); return !marks.hit(probe, 2.5); };
    let q = Math.round(f.L) % 2147483647; const rnd = () => { q = (q * 16807) % 2147483647; return q / 2147483647; };
    const yaw = -Math.atan2(f.dir.z, f.dir.x), ux = f.dir.x, uz = f.dir.z, cars = [[], [], [], []], blobs = [];
    const COLS = [0xd9d9d5, 0x1c1d20, 0x60656a, 0xa4a8ab, 0x2a2c30, 0x84898d, 0x22364f, 0x6e1d1d, 0x3b4a3a, 0xc9c5b8];
    // candidate spots around the buildings, near tarmac first (hangars, tower), well apart from each other
    const cand = [];
    const beside = (c, offs, bonus) => { for (const [a, b] of offs) { const x = c[0] + ux * a - uz * b, z = c[1] + uz * a + ux * b, dd = map.dist(x, z); if (dd > 14 && dd < 125) cand.push([x, z, dd + rnd() * 30 - bonus]); } };
    for (const c of halls) beside(c, [[0, 22], [0, -22], [24, 0], [-24, 0], [0, 34], [0, -34], [36, 0], [-36, 0]], 500);   // the airfield's own halls and tower first
    for (let i = 0; i < centres.length; i += Math.max(1, Math.floor(centres.length / 160))) beside(centres[i], [[0, 16], [0, -16], [18, 0], [-18, 0]], 0);
    cand.sort((a, b) => a[2] - b[2]);
    let lots = 0;
    for (const [cx, cz] of cand) {
      if (lots >= (small ? 1 : 6)) break; yield;
      if (taken.some((t) => Math.hypot(t[0] - cx, t[1] - cz) < 45)) continue;
      const count = small ? 3 + Math.floor(rnd() * 3) : 5 + Math.floor(rnd() * 8), half = count * 1.4;
      let ok = true; for (let a = -half - 1; ok && a <= half + 1; a += 2) for (let b = -3.5; b <= 3.5; b += 1.75) if (!free(cx + ux * a - uz * b, cz + uz * a + ux * b, 9)) { ok = false; break; }
      if (!ok) continue;
      taken.push([cx, cz]); lots++;
      // gravel under the row: the grass map says "tarmac edge" there, so nothing grows through the cars
      for (let a = -half - 1; a <= half + 1; a++) for (let b = -3.5; b <= 3.5; b++) { const i = Math.floor((cx + ux * a - uz * b - x0) / 2), j = Math.floor((cz + uz * a + ux * b - z0) / 2); if (i >= 0 && j >= 0 && i < W && j < H) { const k = (j * W + i) * 4; data[k] = Math.min(data[k], 1); data[k + 1] = data[k + 2] = data[k + 3] = 0; } }
      for (let n = 0; n < count; n++) {
        if (rnd() < 0.22) continue;
        const a = -half + 1.4 + n * 2.8 + (rnd() - 0.5) * 0.3, b = (rnd() - 0.5) * 0.5, x = cx + ux * a - uz * b, z = cz + uz * a + ux * b, t = Math.floor(rnd() * 4), turn = yaw + Math.PI / 2 + (rnd() < 0.3 ? Math.PI : 0) + (rnd() - 0.5) * 0.08;
        cars[t].push([x, z, turn, 0.03, COLS[Math.floor(rnd() * COLS.length)]]); blobs.push([x, z, turn, 0.1, undefined, V3(5.4, 1, 2.6)]);
      }
    }
    // ground vehicles: just off the tarmac, beside aprons and halls, never on it
    const spots = [];
    for (const poly of [...f.apron, ...f.conc]) for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 12) continue;
      const nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l; for (const s of [-1, 1]) spots.push([(a[0] + b[0]) / 2 + nx * s * 9, (a[1] + b[1]) / 2 + nz * s * 9, -Math.atan2(b[1] - a[1], b[0] - a[0]), rnd()]); }
    spots.sort((a, b) => a[3] - b[3]);
    const people = [], man = (x, z, a) => people.push([x, z, a, 0.02, [0xe8c81a, 0xe8641a, 0xe8c81a][people.length % 3]]);
    if (small && taken[0]) { const [x, z] = taken[0]; man(x + ux * 1.5 - uz * 4.6, z + uz * 1.5 + ux * 4.6, yaw); if (rnd() < 0.4) man(x + ux * 2.7 - uz * 4.8, z + uz * 2.7 + ux * 4.8, yaw + 2.6); }   // one or two people, no more
    const kinds = small ? [[f.grass ? this.tug : civil ? this.fuelCiv : this.fuel, f.grass ? 4 : 7, 2.4, 0xffffff]] : [[civil ? this.fuelCiv : this.fuel, 7, 2.6, 0xffffff], [this.tug, 4, 2, 0xffffff], [this.follow, 4.8, 2.3, 0xd9a400], [this.fire, 8, 2.8, 0xffffff], [this.tug, 4, 2, 0xffffff]];
    let k = 0;
    for (const [x, z, a] of spots) {
      if (k >= kinds.length) break;
      const [geo, len, wid, col] = kinds[k], ax = Math.cos(a), az = -Math.sin(a);
      if (taken.some((t) => Math.hypot(t[0] - x, t[1] - z) < 16) || ![-len / 2, 0, len / 2].every((o) => free(x + ax * o, z + az * o, 4))) continue;
      taken.push([x, z]); k++;
      this.put(f, geo, this.solid, [[x, z, a, 0.03, col]]); blobs.push([x, z, a, 0.1, undefined, V3(len + 0.8, 1, wid + 0.6)]); if (k === 1 || k === 4) man(x - Math.sin(a) * (wid / 2 + 0.9), z - Math.cos(a) * (wid / 2 + 0.9), a);
    }
    yield* this.planes(f, map, px, taken, blobs, man, rnd, big, small, civil, road);
    if (civil) yield* this.service(f, map, px, taken, blobs, man, rnd, big);
    this.put(f, this.person, this.solid, people);
    cars.forEach((list, i) => this.put(f, this.cars[i], this.solid, list));
    this.put(f, this.blob, this.shade, blobs);
    // no paint on roads and paths: the sheet knows them as "unmown and cut at once", which no parcel is
    if (road) for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const o = (j * W + i) * 4; if (map.data[o] < 254 && road(x0 + i * 2 + 1, z0 + j * 2 + 1)) map.data[o + 1] = map.data[o + 2] = 255; }
    map.tex.needsUpdate = true;
    yield* this.border(f, map, open, (x, z) => { for (let a = -12; a <= 12; a += 4) for (let b = -12; b <= 12; b += 4) { const i = Math.floor((x + a - x0) / 2), j = Math.floor((z + b - z0) / 2); if (i >= 0 && j >= 0 && i < W && j < H && px[(j * W + i) * 4 + 3] > 60) return false; } return true; });
    yield* this.af.grass.stand(f, map, open); f.standLod = -1;
    f.propLod = -1;
  }
  /** what breaks the skyline: a wire fence 72 m out from the tarmac with tall grass at its foot, bales and bushes beyond it */
  /** parked aircraft: at the end of the guide lines and on free apron, with their ground crew; beside the strip on small fields */
  * planes(f, map, px, taken, blobs, man, rnd, big, small, civil, road) {
    if (/^(LSMP|LSME|LSMD|LSMA|LSMM|VITT)$/.test(f.id)) return;   // military, or closed
    const { x0, z0, W, H } = map, K = this.kit, lists = new Map(), bld = (x, z) => { const i = Math.floor((x - x0) / 2), j = Math.floor((z - z0) / 2); return i < 0 || j < 0 || i >= W || j >= H || px[(j * W + i) * 4 + 3] > 60; };
    const fits = (k, x, z, a, tar) => { const c = Math.cos(a), s = Math.sin(a), { l, w } = K[k]; for (let u = -1; u <= 1; u += 0.25) for (let v = -1; v <= 1; v += 0.25) { const body = Math.abs(v) < 0.2, wing = Math.abs(u) < 0.4; if (!body && !wing) continue; const X = x + c * u * l + s * v * w, Z = z - s * u * l + c * v * w; if (bld(X, Z) || (tar === 3 ? false : tar === 1 ? map.dist(X, Z) > 0 : tar === 2 ? map.dist(X, Z) > 2 && !body && Math.abs(v) < 0.6 : map.dist(X, Z) < 14.5 || road?.(X, Z))) return false; }
      for (const q of [f, ...f.parts]) { const [u, v] = q.sw(x, z); if (u > -60 && u < q.L + 60 && Math.abs(v) < q.hw + (small ? 14 : 70) + w) return false; } return !taken.some((t) => Math.hypot(t[0] - x, t[1] - z) < w + (t[2] ?? 6) + 1.5); };
    const put = (k, x, z, a) => { if (!lists.has(k)) lists.set(k, []); lists.get(k).push([x, z, a, 0.02, K[k].cols[Math.floor(rnd() * K[k].cols.length)]]); taken.push([x, z, K[k].w]); const { l, w } = K[k]; blobs.push([x, z, a, 0.1, undefined, V3(l * 1.9, 1, w * 0.35)]); blobs.push([x, z, a, 0.1, undefined, V3(l * 0.5, 1, w * 1.8)]); };
    const n = { airliner: big ? (f.id === 'LFSB' ? 12 : 34) : 0, bizjet: big ? 12 : civil ? 5 : 0, light: big ? 0 : small ? (f.L < 450 ? 2 : 4) : 6 };
    /* the real parking positions (OpenStreetMap): nose wheel on the end of the line, about two in three taken */
    const crew = [], st = (f.st || []).map((p) => [p[0], p[1], p[2], p[3], rnd()]).sort((a, b) => a[4] - b[4]);
    for (const [i, [x, z, a, c, q]] of st.entries()) { const k = c === 2 && big ? 'airliner' : c && civil ? 'bizjet' : rnd() < 0.5 ? 'high' : 'low', kind = k === 'high' || k === 'low' ? 'light' : k; if (n[kind] <= 0 || q > 0.7) continue; const o = k === 'airliner' ? 13.2 : k === 'bizjet' ? 5.4 : 2.1, X = x - Math.cos(a) * o, Z = z + Math.sin(a) * o; if (fits(k, X, Z, a, 3)) { put(k, X, Z, a); n[kind]--; if (k === 'airliner') crew.push([X, Z, a]); } if (i % 6 === 0) yield; }
    if (st.length > 8) n.airliner = n.bizjet = 0;
    // the ends of taxi lines that lead nowhere are parking stands
    const ends = [], all = f.taxi.flatMap((t, i) => t.p.map((p) => [p[0], p[1], i])); let c = 0; if (big || civil) for (const [i, t] of f.taxi.entries()) for (const e of [0, 1]) { const p = e ? t.p.at(-1) : t.p[0]; if (all.some((q) => q[2] !== i && Math.hypot(q[0] - p[0], q[1] - p[1]) < 2)) continue; let q = null; for (let k = 1; k < t.p.length; k++) { q = e ? t.p[t.p.length - 1 - k] : t.p[k]; if (Math.hypot(q[0] - p[0], q[1] - p[1]) > 8) break; } if (q) ends.push([p[0], p[1], -Math.atan2(p[1] - q[1], p[0] - q[0]), rnd()]); if (++c % 12 === 0) yield; }
    /* airliners stand at the terminals, not out by the runway: how much building there is around */
    const halls = (x, z) => { let c = 0; for (const q of [40, 65, 90, 120]) for (let k = 0; k < 16; k++) if (bld(x + Math.cos(k * Math.PI / 8) * q, z + Math.sin(k * Math.PI / 8) * q)) c += q < 70 ? 2 : 1; return c; };
    for (const e of ends) e[4] = big ? halls(e[0], e[1]) : 1; ends.sort((a, b) => b[4] + b[3] * 6 - a[4] - a[3] * 6);
    for (const [x, z, a, , hl] of ends) for (const k of ['airliner', 'bizjet']) { if (n[k] <= 0 || (big && hl < (k === 'airliner' ? 5 : 2))) continue; let ok = false; for (const back of k === 'airliner' ? [12, 18, 24, 30] : [5, 10]) { const X = x - Math.cos(a) * back, Z = z + Math.sin(a) * back; if (!fits(k, X, Z, a, 2)) continue; put(k, X, Z, a); n[k]--; if (k === 'airliner') crew.push([X, Z, a]); ok = true; break; } yield; if (ok) break; }
    // what is left: rows on free apron, tails to the edge
    for (const k of ['airliner', 'bizjet', rnd() < 0.5 ? 'high' : 'low']) { const kind = K[k] === K.high || K[k] === K.low ? 'light' : k; if (n[kind] <= 0) continue;
      for (const p of [...f.apron, ...f.conc]) for (let i = 0; i < p.length && n[kind] > 0; i++) { const [ax, az] = p[i], [bx, bz] = p[(i + 1) % p.length], l = Math.hypot(bx - ax, bz - az), g = K[k].w * 2 + (k === 'airliner' ? 8 : 3); if (l < g) continue; yield;
        for (let t = g / 2; t < l && n[kind] > 0; t += g) for (const e of [-1, 1]) { const nx = -(bz - az) / l * e, nz = (bx - ax) / l * e, X = ax + (bx - ax) * t / l + nx * (K[k].l + 3), Z = az + (bz - az) * t / l + nz * (K[k].l + 3), a = -Math.atan2(nz, nx); if (rnd() < 0.25) break; const m = kind === 'light' ? (rnd() < 0.5 ? 'high' : 'low') : k; if (fits(m, X, Z, a, 1) && (k !== 'airliner' || halls(X, Z) >= 3)) { put(m, X, Z, a); n[kind]--; if (k === 'airliner') crew.push([X, Z, a]); break; } } } }
    // light aircraft on the grass near the halls, all facing the same way
    if (n.light > 0 && small) { const yaw = -Math.atan2(f.dir.z, f.dir.x) + 0.6, near = taken[0] || [f.mid[0], f.mid[1]]; let best = []; for (let s = 20; s < f.L - 20; s += 9) for (const e of [-1, 1]) for (const w of [20, 26, 34]) { const p = f.at(s, e * (f.hw + w), 0); best.push([p.x, p.z, Math.hypot(p.x - near[0], p.z - near[1])]); } best.sort((a, b) => a[2] - b[2]); let q = 0; for (const [x, z] of best) { if (n.light <= 0) break; if (++q % 20 === 0) yield; const m = rnd() < 0.5 ? 'high' : 'low'; if (fits(m, x, z, yaw, 0)) { put(m, x, z, yaw); n.light--; } } }
    for (const [k, l] of lists) this.put(f, K[k].geo, this.solid, l); f.planes = [...lists].map(([k, l]) => [k, l.length]);
    // turnaround of some airliners: stairs at the front door, belt loader at the hold, fuel under the wing, a baggage train
    const it = new Map(), add = (g, x, z, a, len, wid) => { if (bld(x, z) || map.dist(x, z) > 0) return; if (!it.has(g)) it.set(g, []); it.get(g).push([x, z, a, 0.03, 0xffffff]); taken.push([x, z, 5]); blobs.push([x, z, a, 0.1, undefined, V3(len, 1, wid)]); };
    crew.forEach(([x, z, a], i) => { if (i % 5 > 2) return; const at = (u, v) => [x + Math.cos(a) * u + Math.sin(a) * v, z - Math.sin(a) * u + Math.cos(a) * v];
      add(this.stairs, ...at(13.4, -6.2), a - Math.PI / 2, 7.6, 3); add(this.belt, ...at(-7.4, 5.7), a + Math.PI / 2, 7.4, 3); if (i % 2 === 0) add(this.fuelCiv, ...at(-0.5, 12.5), a, 7.8, 3.2); add(this.tug, ...at(-9.5, 11.5), a, 4.4, 2.2); for (let k = 0; k < 3; k++) add(this.cart, ...at(-13.6 - k * 3.3, 11.5), a, 3.4, 2); man(...at(-8.6, 9.3), a + 2); if (i % 2) man(...at(17, 5), a + 3); });
    for (const [g, l] of it) this.put(f, g, this.solid, l); yield;
  }
  /** the apron of an airport: fuel trucks, stairs, belt loaders, buses and baggage trains near the buildings, some of them on the move */
  * service(f, map, px, taken, blobs, man, rnd, big) {
    const { x0, z0, W, H } = map, bld = (x, z) => { const i = Math.floor((x - x0) / 2), j = Math.floor((z - z0) / 2); return i < 0 || j < 0 || i >= W || j >= H || px[(j * W + i) * 4 + 3] > 60; };
    const lanes = f.taxi.flatMap((t) => t.p.slice(1).map((p, i) => [...t.p[i], ...p, t.w / 2 + 3])), onLane = (x, z) => lanes.some(([ax, az, bx, bz, h]) => { const dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - ax - dx * t, z - az - dz * t) < h; });
    const ok = (x, z, m) => { for (const a of [-m, 0, m]) for (const b of [-m, 0, m]) if (map.dist(x + a, z + b) > 0 || bld(x + a, z + b)) return false; return !onLane(x, z); };
    const house = (x, z) => { for (let r = 8; r <= 48; r += 8) for (let k = 0; k < 8; k++) if (bld(x + Math.cos(k * 0.785) * r, z + Math.sin(k * 0.785) * r)) return r; return 99; };
    const spots = []; for (const p of [...f.apron, ...f.conc]) for (let i = 0; i < p.length; i++) { const [ax, az] = p[i], [bx, bz] = p[(i + 1) % p.length], l = Math.hypot(bx - ax, bz - az), n = Math.floor(l / 26); if (l < 14) continue;
      for (let k = 0; k <= n; k++) for (const e of [-1, 1]) { const t = (k + 0.5) / (n + 1), x = ax + (bx - ax) * t - (bz - az) / l * 9 * e, z = az + (bz - az) * t + (bx - ax) / l * 9 * e; if (map.dist(x, z) > 0) continue; if (ok(x, z, 6)) spots.push([x, z, -Math.atan2(bz - az, bx - ax) + (rnd() < 0.5 ? Math.PI : 0), house(x, z) + rnd() * 22]); } yield; }
    spots.sort((a, b) => a[3] - b[3]);
    const train = (x, z, a) => { const c = Math.cos(a), s = -Math.sin(a), out = [[this.tug, 0]]; for (let i = 0; i < 3; i++) out.push([this.cart, -4.1 - i * 3.3]); return out.map(([g, o]) => [g, x + c * o, z + s * o]); };
    const kinds = ['bags', this.fuelCiv, this.stairs, this.belt, 'bags', this.bus, this.stairs, this.belt], items = new Map(), add = (g, e) => { if (!items.has(g)) items.set(g, []); items.get(g).push(e); }, len = new Map([[this.fuelCiv, 7], [this.stairs, 7], [this.belt, 7], [this.bus, 12]]);
    let k = 0; for (const [x, z, a] of spots) { if (k >= (big ? 14 : 3)) break; if (taken.some((t) => Math.hypot(t[0] - x, t[1] - z) < 24)) continue; const g = kinds[k % kinds.length], turn = a + (rnd() - 0.5) * 0.25; taken.push([x, z]); k++;
      if (g === 'bags') for (const [q, X, Z] of train(x, z, turn)) { add(q, [X, Z, turn, 0.03, 0xffffff]); blobs.push([X, Z, turn, 0.1, undefined, V3(3.4, 1, 2)]); } else { add(g, [x, z, turn, 0.03, 0xffffff]); blobs.push([x, z, turn, 0.1, undefined, V3(len.get(g) + 0.8, 1, 3.1)]); }
      if (k % 3 === 0) man(x - Math.sin(turn) * 2.6, z - Math.cos(turn) * 2.6, turn + rnd() * 6); }
    for (const [g, list] of items) this.put(f, g, this.solid, list); yield;
    // on the move: a long narrow round between two free places, the carts follow the tug along the same line
    f.rides = []; const want = big ? 9 : 1; for (let t = 0; t < 3000 && f.rides.length < want && spots.length > 1; t++) {
      const [ax, az] = spots[Math.floor(rnd() * Math.min(spots.length, 160))], [bx, bz] = spots[Math.floor(rnd() * Math.min(spots.length, 160))], l = Math.hypot(bx - ax, bz - az); if (!(t & 3)) yield; if (l < 40 || l > 260) continue;
      const ux = (bx - ax) / l, uz = (bz - az) / l; let free = true; for (let s = -8; free && s <= l + 8; s += 4) for (const w of [-1.2, 3.75, 8.7]) { const x = ax + ux * s - uz * w, z = az + uz * s + ux * w; if (map.dist(x, z) > 0 || bld(x, z) || taken.some((q) => Math.hypot(q[0] - x, q[1] - z) < 7)) { free = false; break; } } if (!free) continue;
      if (f.rides.some((o) => Math.hypot(o.ax - ax, o.az - az) < 30)) continue;
      const v = f.rides.length % 3 === 2 ? [[this.fuelCiv, 0]] : [[this.tug, 0], [this.cart, 4.1], [this.cart, 7.4], [this.cart, 10.7]]; f.rides.push({ ax, az, ux, uz, l, v, v0: 4 + rnd() * 2.5, t0: rnd() * 500 }); }
    if (f.rides.length) { const by = new Map(); for (const o of f.rides) for (const e of o.v) by.set(e[0], (by.get(e[0]) || 0) + 1); f.rideM = new Map([...by].map(([g, n]) => { const im = new THREE.InstancedMesh(g, this.solid, n); im.frustumCulled = false; for (let i = 0; i < n; i++) im.setColorAt(i, new THREE.Color(1, 1, 1)); f.grp.add(im); return [g, im]; })); }
  }
  /** every frame */
  drive(t) {
    const cam = this.af.cam; for (const f of this.af.list) { if (!f.rideM) continue; const on = f.grp.visible && cam && Math.hypot(cam.x - f.mid[0], cam.z - f.mid[1]) < 3500; for (const im of f.rideM.values()) im.visible = on; if (!on) continue;
      const n = new Map(), M = this._M ||= new THREE.Matrix4(), Q = this._Q ||= new THREE.Quaternion(), P = this._P ||= V3(0, 0, 0), one = this._1 ||= V3(1, 1, 1), R = 3.75;
      for (const o of f.rides) { const T = 2 * o.l + 2 * Math.PI * R; for (const [g, back] of o.v) { let s = (((t + o.t0) * o.v0 - back) % T + T) % T, a, w, dir; const arc = Math.PI * R;   // a: along, w: across, dir: heading from the line
            if (s < o.l) { a = s; w = 0; dir = 0; } else if (s < o.l + arc) { const q = (s - o.l) / R; a = o.l + Math.sin(q) * R; w = R - Math.cos(q) * R; dir = q; } else if (s < 2 * o.l + arc) { a = o.l - (s - o.l - arc); w = 2 * R; dir = Math.PI; } else { const q = (s - 2 * o.l - arc) / R; a = -Math.sin(q) * R; w = R + Math.cos(q) * R; dir = Math.PI + q; }
            const x = o.ax + o.ux * a - o.uz * w, z = o.az + o.uz * a + o.ux * w, i = n.get(g) || 0; n.set(g, i + 1); P.set(x, this.af.lay(f, x, z, 0.16) + 0.03, z); M.compose(P, Q.setFromAxisAngle(UP, -Math.atan2(o.uz, o.ux) - dir), one); f.rideM.get(g).setMatrixAt(i, M); } }
      for (const im of f.rideM.values()) im.instanceMatrix.needsUpdate = true; }
  }
  * border(f, map, open, apart) {
    const hash = (a, b) => { let h = Math.imul((a | 0) ^ 0x5bd1e995, 374761393) ^ Math.imul((b | 0) + 7, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
    const C = 5, LV = f.L > 2000 ? 115 : 72, nx = Math.floor(map.W * 2 / C), nz = Math.floor(map.H * 2 / C), blocks = new Map(), block = (x, z) => { const k = Math.floor(x / 150) + ',' + Math.floor(z / 150); let b = blocks.get(k); if (!b) blocks.set(k, (b = { posts: [], grass: [], wire: [] })); return b; };
    // never in the funnel off the runway ends
    const funnel = (x, z, side) => { const [s, w] = f.sw(x, z); return (s < 0 || s > f.L) && Math.abs(w) < f.hw + side; };
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { if (!(j & 127)) yield;
      const x = map.x0 + i * C, z = map.z0 + j * C, v = [map.dist(x, z), map.dist(x + C, z), map.dist(x + C, z + C), map.dist(x, z + C)];
      if (Math.min(...v) > LV || Math.max(...v) <= LV) continue;
      const q = [[x, z], [x + C, z], [x + C, z + C], [x, z + C]], cut = [];
      for (let k = 0; k < 4; k++) { const a = v[k], b = v[(k + 1) % 4]; if ((a > LV) !== (b > LV)) { const t = (LV - a) / (b - a), p = q[k], r = q[(k + 1) % 4]; cut.push([p[0] + (r[0] - p[0]) * t, p[1] + (r[1] - p[1]) * t]); } }
      if (cut.length < 2) continue;
      const [a, b] = cut, l = Math.hypot(b[0] - a[0], b[1] - a[1]), mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      if (l < 0.8 || funnel(mx, mz, 60) || !open(a[0], a[1]) || !open(b[0], b[1]) || !open(mx, mz)) continue;
      const B = block(mx, mz), yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]);
      B.posts.push([a[0], a[1], yaw, 0, 0x6e5a42]); B.wire.push([a, b]);
      for (let t = 0; t < l; t += 0.75) {   // tall grass nobody mows
        const h = hash(i * 31 + Math.round(t * 4), j), off = (hash(j, i + Math.round(t * 9)) - 0.5) * 2.6, gx = a[0] + (b[0] - a[0]) * t / l - (b[1] - a[1]) / l * off, gz = a[1] + (b[1] - a[1]) * t / l + (b[0] - a[0]) / l * off;
        if (hash(Math.floor(gx / 7), Math.floor(gz / 7)) < 0.18 || !open(gx, gz)) continue;
        const s = 0.8 + h * 0.7; B.grass.push([gx, gz, h * 40, -0.02, h > 0.62 ? 0x8f8550 : h > 0.3 ? 0x566a2c : 0x6a7434, V3(s, 0.45 + 0.35 * hash(i + 3, j + Math.round(t * 5)), s)]);
      }
    }
    const post = new Acc(); post.box(-0.06, 0.06, 0, 1.25, -0.06, 0.06, [1, 1, 1], 1); const postGeo = post.geo();
    f.wires = [];
    for (const B of blocks.values()) {
      this.put(f, postGeo, this.solid, B.posts);
      this.put(f, this.af.grass.clump, this.af.grass.clumpMat, B.grass);
      if (!B.wire.length) continue;
      const P = [], S = [], base = [];
      for (const [a, b] of B.wire) for (const y of [0.65, 1.12]) for (const [p, s] of [[a, -1], [b, -1], [b, 1], [a, -1], [b, 1], [a, 1]]) { P.push(p[0], 0, p[1]); S.push(s); base.push(y); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aSide', new THREE.Float32BufferAttribute(S, 1));
      const o = new THREE.Mesh(g, this.wire); o.frustumCulled = false; f.grp.add(o); f.wires.push({ o, base, x: B.wire[0][0][0], z: B.wire[0][0][1] });
    }
    // between the runway and the taxiway: a shallow drain nobody mows, never nearer than 30 m to the runway
    const DV = 37;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { if (!(j & 127)) yield;
      const x = map.x0 + i * C, z = map.z0 + j * C, v = [map.dist(x, z), map.dist(x + C, z), map.dist(x + C, z + C), map.dist(x, z + C)];
      if (Math.min(...v) > DV || Math.max(...v) <= DV) continue;
      for (let t = 0; t < C; t += 0.85) {
        const h = hash(i * 17 + Math.round(t * 5), j * 3), gx = x + t + (hash(j, Math.round(t * 7) + i) - 0.5) * 1.6, gz = z + C / 2 + (h - 0.5) * 3;
        const [s, w] = f.sw(gx, gz);
        if (s < 0 || s > f.L || Math.abs(w) < f.hw + 31 || Math.abs(map.dist(gx, gz) - DV) > 2.2 || hash(Math.floor(s / 45), Math.sign(w) + 3) < 0.35 || !open(gx, gz)) continue;
        const k = 0.8 + h * 0.6; block(gx, gz).grass.push([gx, gz, h * 40, -0.03, h > 0.6 ? 0x8a7e48 : h > 0.3 ? 0x4c6228 : 0x5f7030, V3(k, 0.4 + 0.25 * hash(i, Math.round(t * 3) + j), k)]);
      }
    }
    // bales in groups outside the fence (the shrubs there grow with the meadow, meadowlife.js)
    const bales = [];
    yield; for (let i = 0; i * 38 < map.W * 2; i++) for (let j = 0; j * 38 < map.H * 2; j++) {
      const x = map.x0 + (i + hash(i, j)) * 38, z = map.z0 + (j + hash(j, i)) * 38, d = map.dist(x, z), k = hash(i + 101, j + 53);
      if (f.L > 2000 || d < 80 || d > 122 || funnel(x, z, 130) || !open(x, z)) continue;
      const ux = f.dir.x, uz = f.dir.z;
      if (k < 0.16) { const n = 4 + Math.floor(hash(j, i + 9) * 8), wrap = hash(i, j + 77) < 0.3; for (let m = 0; m < n; m++) { const a = (m % 4) * 3.4 + hash(m, i) * 1.5, b = Math.floor(m / 4) * 3.2 + hash(m, j) * 1.5, bx = x + ux * a - uz * b, bz = z + uz * a + ux * b; if (map.dist(bx, bz) > 77 && open(bx, bz)) bales.push([bx, bz, hash(m, i + j) * 6.3, 0, wrap ? 0xd9ddd6 : 0xc2a25a]); } }
    }
    const bale = new THREE.CylinderGeometry(0.68, 0.68, 1.25, 12).toNonIndexed(); bale.rotateZ(Math.PI / 2); bale.translate(0, 0.66, 0);
    const B = new Acc(); { const p = bale.attributes.position.array, n = bale.attributes.normal.array; for (let i = 0; i < p.length; i += 9) { const v = Math.abs(n[i]) > 0.9 ? 0.7 : 1; B.tri([p[i], p[i + 1], p[i + 2]], [p[i + 3], p[i + 4], p[i + 5]], [p[i + 6], p[i + 7], p[i + 8]], [v, v, v], 1); } }
    this.put(f, B.geo(), this.solid, bales);
  }
  /** once a second: heights follow the ground as it gets finer */
  settle(f, cam) {
    if (!f.props) return;
    if (!f.parked) this.park(f, cam);
    for (const w of f.wires || []) w.o.visible = Math.hypot(cam.x - w.x, cam.z - w.z) < 420;
    for (const im of f.props) if (im.boundingSphere) im.visible = Math.hypot(cam.x - im.boundingSphere.center.x, cam.z - im.boundingSphere.center.z) < 2600 + im.boundingSphere.radius && (im.material !== this.af.grass.clumpMat || !f.high && Math.hypot(cam.x - im.boundingSphere.center.x, cam.z - im.boundingSphere.center.z) < 450 + im.boundingSphere.radius);
    if (f.propLod === f.lod) return; f.propLod = f.lod;
    for (const w of f.wires || []) { const a = w.o.geometry.attributes.position; for (let i = 0; i < a.count; i += 3) for (let k = i; k < i + 3; k++) a.setY(k, this.af.lay(f, a.getX(k), a.getZ(k), 0) + w.base[k]); a.needsUpdate = true; }
    const M = new THREE.Matrix4();
    for (const im of f.props) { im.userData.items.forEach((e, i) => { im.getMatrixAt(i, M); M.elements[13] = this.af.lay(f, e[0], e[1], 0) + e[3]; im.setMatrixAt(i, M); }); im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); }
    if (f.halos) { const a = f.halos.geometry.attributes.position; for (let i = 0; i < a.count; i++) a.setY(i, this.af.lay(f, a.getX(i), a.getZ(i), 0) + 0.38); a.needsUpdate = true; }
    const S = f.signMesh; if (S) { const a = S.o.geometry.attributes.position; for (const [v0, v1, x, z] of S.ys) { const y = this.af.lay(f, x, z, 0); for (let i = v0; i < v1; i++) a.setY(i, S.base[3 * i + 1] + y); } a.needsUpdate = true; }
  }
}
