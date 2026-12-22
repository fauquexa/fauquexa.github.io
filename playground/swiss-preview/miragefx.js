// [mirage fx] Moving parts and effects for the Mirage IIIRS (mirage.js), built on the loaded GLB at run time:
//  - control surfaces: the four elevons and the rudder are cut out of the painted skin along their hinge lines and turn
//    on them (elevator + aileron mixing from the stick, rudder from the pedals)
//  - landing gear: oleo legs, side braces, wheels with tyres and hubs, leg-mounted doors; the mains swing inward into the
//    wing roots and the nose leg swings back, bay doors open around the cycle (~3 s), dark bay openings while open
//  - engine: Atar 9C nozzle petals with heat tint, liner and flame holders glowing with the throttle, afterburner plume
//    with shock diamonds and flicker
//  - condensation: Prandtl-Glauert vapour cone near Mach 1 and in hard pulls at high subsonic speed, vapour over the
//    wing in high-g turns, wingtip vortex trails
//  - antennas: dorsal and ventral UHF blades, nose blade, tail whip
// Model axes (GLB, inside the root rotated by +90 deg about y): +x nose, +y up, +z right wing.
import * as THREE from 'three';
import { U, CURV_VERT } from './shaders.js?v=c1223b';

const D2R = Math.PI / 180;
// [mirage] projection for the jet's own parts. Equal to the camera's, except in the cockpit view (mirage.js jetProj): there
// the jet is drawn with a 0.1 m near plane and its depth squeezed into the front 0.2 % of the range, so the landscape can
// keep a 1.5 m near plane (a 0.25 m one left too little depth precision: distant mountains flickered)
export const JETP = { value: new THREE.Matrix4() };
const jetBasic = (o) => { const m = new THREE.MeshBasicMaterial(o);
  m.onBeforeCompile = (sh) => { sh.uniforms.uJetP = JETP; sh.vertexShader = 'uniform mat4 uJetP;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\ngl_Position = uJetP * mvPosition;'); };
  m.customProgramCacheKey = () => 'jetP'; return m; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// hinge geometry (model metres; measured on mirage_iiirs.glb v6)
export const ELEV = { xh: -3.65, yh: -0.53, zIn: 0.95, zMid: 2.35, zOut: 3.95 };
export const CAN = { z: 0.96, xp: 1.55, yp: 0.2 };   // canards (Swiss upgrade): cut at |z| 0.96 beside the intakes, pivot at 1.55 m
export const RUD = { nx: 1, ny: 0.36, d: -5.458, y0: 1.05, y1: 2.35, px: -6.07, py: 1.7 };   // hinge plane x + 0.36 y = d

// ---------------------------------------------------------------- geometry cutting
// non-indexed geometry -> plain arrays per attribute
function unpack(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo, A = {};
  for (const k in g.attributes) { const a = g.attributes[k]; A[k] = { s: a.itemSize, v: Array.from(a.array), norm: a.normalized, T: a.array.constructor }; }
  return A;
}
function pack(A, tris) {   // tris: list of vertex records {k: [..]}
  const g = new THREE.BufferGeometry();
  for (const k in A) {
    const s = A[k].s, arr = new A[k].T(tris.length * 3 * s);
    let o = 0; for (const t of tris) for (const v of t) { const x = v[k]; for (let i = 0; i < s; i++) arr[o++] = x[i]; }
    g.setAttribute(k, new THREE.BufferAttribute(arr, s, A[k].norm));
  }
  return g;
}
function toTris(A) {
  const n = A.position.v.length / 3, tris = [];
  for (let t = 0; t < n; t += 3) {
    const tri = [];
    for (let j = 0; j < 3; j++) { const v = {}; for (const k in A) { const s = A[k].s; v[k] = A[k].v.slice((t + j) * s, (t + j + 1) * s); } tri.push(v); }
    tris.push(tri);
  }
  return tris;
}
const lerpV = (a, b, t) => { const v = {}; for (const k in a) v[k] = a[k].map((x, i) => x + (b[k][i] - x) * t); return v; };
const cen = (t) => [0, 1, 2].map((i) => (t[0].position[i] + t[1].position[i] + t[2].position[i]) / 3);
// split every triangle that `want` selects along the plane n.p = d (winding kept)
function cutPlane(tris, n, d, want) {
  const out = [];
  for (const t of tris) {
    if (!want(cen(t))) { out.push(t); continue; }
    const s = t.map((v) => v.position[0] * n[0] + v.position[1] * n[1] + v.position[2] * n[2] - d);
    const pos = s.map((x) => x > 1e-5), neg = s.map((x) => x < -1e-5);
    if (!pos.some(Boolean) || !neg.some(Boolean)) { out.push(t); continue; }
    // the lone vertex: the one whose side differs from the other two
    let L = -1;
    for (let i = 0; i < 3; i++) { const a = (i + 1) % 3, b = (i + 2) % 3; if ((s[i] > 0) !== (s[a] > 0) && (s[i] > 0) !== (s[b] > 0) && Math.abs(s[a]) > 1e-5 && Math.abs(s[b]) > 1e-5) L = i; }
    if (L < 0) {   // one vertex on the plane: split into two
      const z = s.findIndex((x) => Math.abs(x) <= 1e-5), a = (z + 1) % 3, b = (z + 2) % 3;
      const p = lerpV(t[a], t[b], s[a] / (s[a] - s[b]));
      out.push([t[z], t[a], p], [t[z], p, t[b]]); continue;
    }
    const v0 = t[L], v1 = t[(L + 1) % 3], v2 = t[(L + 2) % 3], s0 = s[L], s1 = s[(L + 1) % 3], s2 = s[(L + 2) % 3];
    const p01 = lerpV(v0, v1, s0 / (s0 - s1)), p02 = lerpV(v0, v2, s0 / (s0 - s2));
    out.push([v0, p01, p02], [p01, v1, v2], [p01, v2, p02]);
  }
  return out;
}

// ---------------------------------------------------------------- materials for the effects
const PLUME_V = /* glsl */`
${CURV_VERT}
uniform mat4 uJetP;
uniform float uX0, uLen;
varying vec3 vW, vN; varying float vS, vA;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec4 eye = modelViewMatrix * vec4(position, 1.0); vec3 vR = eye.xyz * mat3(viewMatrix); eye.xyz -= viewMatrix[1].xyz * dot(vR.xz, vR.xz) * (1.0 / 12742000.0); vW = vR + cameraPosition; vN = normalize(mat3(modelMatrix) * normal);
  vS = clamp((uX0 - position.x) / uLen, 0.0, 1.0); vA = atan(position.z, position.y - 0.05);
  gl_Position = uJetP * eye;
}`;
const NOISE = /* glsl */`
float h1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + 1.0), f.x), f.y); }
float fbm(vec2 p) { return 0.55 * vn(p) + 0.3 * vn(p * 2.03 + 7.1) + 0.15 * vn(p * 4.1 + 3.3); }`;
const PLUME_F = /* glsl */`
uniform vec3 uCamPos; uniform float uT, uI, uCore;
varying vec3 vW, vN; varying float vS, vA;
${NOISE}
void main() {
  vec3 V = normalize(uCamPos - vW), n = normalize(vN);
  float face = pow(abs(dot(n, V)), 1.2);                       // thick through the middle, thin at the rim
  float fl = 0.7 + 0.6 * fbm(vec2(vS * 9.0 - uT * 76.0, vA * 2.0 + uT * 10.0));
  vec3 col; float a;
  if (uCore > 0.5) {
    // core: yellow-orange from the lip, shock diamonds (bright yellow bands, pale at the centre) fading down the jet
    float dia = 0.0;
    for (int k = 0; k < 5; k++) { float c = 0.1 + float(k) * 0.17; dia += exp(-pow((vS - c) / (0.03 + 0.008 * float(k)), 2.0)) * (1.0 - float(k) * 0.18); }
    col = mix(vec3(1.0, 0.62, 0.26), vec3(1.0, 0.4, 0.1), smoothstep(0.0, 0.6, vS)) + vec3(0.35, 0.3, 0.14) * dia;
    a = face * (0.42 + 1.15 * dia) * (1.0 - smoothstep(0.45, 1.0, vS)) * fl;
  } else {
    // outer flame: orange to deep red down the jet, ragged and eroding into turbulence toward the tail
    float er = fbm(vec2(vS * 6.0 - uT * 52.0, vA * 2.5 - uT * 6.0));
    col = mix(vec3(1.0, 0.42, 0.12), vec3(0.75, 0.12, 0.03), smoothstep(0.05, 0.75, vS));
    a = face * 0.55 * (1.0 - smoothstep(0.15, 1.0, vS)) * fl * smoothstep(vS * 0.75 - 0.05, vS * 0.75 + 0.3, er + 0.25);
  }
  gl_FragColor = vec4(col * 1.35, clamp(a * uI, 0.0, 1.0));
}`;
const HOT_F = /* glsl */`
uniform float uHeat, uT, uHk, uAbI; varying vec3 vO;
${NOISE}
void main() {
  // inner liner / flame holders / turbine disc: dark metal glowing red to yellow-white with the heat
  float r = length(vO.yz - vec2(0.05, 0.0));
  float ang = atan(vO.z, vO.y - 0.05);
  float spokes = 0.9 + 0.1 * smoothstep(0.3, 0.7, abs(sin(ang * 9.0)));
  float turb = 0.82 + 0.3 * fbm(vec2(ang * 2.2 + vO.x * 4.0, r * 9.0 - uT * 10.0));   // hot gas flowing over the metal
  float deep = smoothstep(-6.75, -5.3, vO.x);                  // dry: the glow comes from the turbine end, the duct darkens to the lip
  float h = uHeat * uHk * turb * spokes * mix(0.45 + 0.6 * deep, 1.0, uAbI);
  vec3 c = vec3(0.03, 0.028, 0.026);
  c = mix(c, vec3(0.32, 0.035, 0.008), smoothstep(0.08, 0.32, h));
  c = mix(c, vec3(1.05, 0.3, 0.05), smoothstep(0.32, 0.66, h));
  c = mix(c, vec3(1.45, 0.72, 0.26), smoothstep(0.66, 1.05, h));
  gl_FragColor = vec4(c, 1.0);
}`;
const FLAME_F = /* glsl */`
uniform vec3 uCamPos; uniform float uT, uI;
varying vec3 vW, vN; varying float vS, vA;
${NOISE}
void main() {
  vec3 V = normalize(uCamPos - vW);
  float face = 0.35 + 0.65 * pow(1.0 - abs(dot(normalize(vN), V)), 1.5);   // brighter where the sheet is seen edge-on
  float f = fbm(vec2(vA * 3.0 + vS * 2.0, vS * 6.0 - uT * 60.0));
  float a = smoothstep(0.0, 0.18, vS) * (1.0 - smoothstep(0.55, 1.0, vS)) * smoothstep(0.25, 0.75, f) * face;
  vec3 col = mix(vec3(1.0, 0.62, 0.22), vec3(1.0, 0.34, 0.07), vS);
  gl_FragColor = vec4(col * 1.3, clamp(a * uI, 0.0, 1.0));
}`;
const HOT_V = /* glsl */`
${CURV_VERT}
uniform mat4 uJetP;
varying vec3 vO;
void main() { vO = position; gl_Position = uJetP * modelViewMatrix * vec4(position, 1.0); }`;
const VAP_V = /* glsl */`
${CURV_VERT}
uniform mat4 uJetP;
uniform float uX0, uLen;
varying vec3 vW, vN, vO; varying float vS;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec4 eye = modelViewMatrix * vec4(position, 1.0); vec3 vR = eye.xyz * mat3(viewMatrix); eye.xyz -= viewMatrix[1].xyz * dot(vR.xz, vR.xz) * (1.0 / 12742000.0); vW = vR + cameraPosition; vN = normalize(mat3(modelMatrix) * normal); vO = position;
  vS = clamp((uX0 - position.x) / uLen, 0.0, 1.0);
  gl_Position = uJetP * eye;
}`;
const VAP_F = /* glsl */`
uniform vec3 uCamPos, uSunDir; uniform float uT, uI, uKind;
varying vec3 vW, vN, vO; varying float vS;
${NOISE}
void main() {
  vec3 V = normalize(uCamPos - vW), n = normalize(vN);
  float a;
  if (uKind < 0.5) {
    // vapour cone: soft at the front, a sharp rim where the shock sits, denser seen edge-on
    float edge = 0.45 + 0.6 * pow(1.0 - abs(dot(n, V)), 1.5);
    float nz = fbm(vec2(atan(vO.z, vO.y) * 3.0, vS * 6.0 - uT * 3.0));
    a = edge * smoothstep(0.05, 0.6, vS) * (1.0 - smoothstep(0.92, 1.0, vS)) * (0.25 + 1.1 * nz * nz) * (0.55 + 0.7 * smoothstep(0.5, 0.95, vS)) * 0.8;
  } else {
    // over-wing vapour: streaks along the flow, strongest behind the leading edge, gone at the trailing edge
    float le = 3.6 - (abs(vO.z) - 0.8) * 2.145;
    float back = clamp((le - vO.x) / 4.0, 0.0, 1.0);
    float st = fbm(vec2(vO.z * 7.0, vO.x * 0.9 + uT * 9.0));
    a = smoothstep(0.0, 0.12, back) * (1.0 - smoothstep(0.55, 1.0, back)) * (0.2 + 1.1 * st * st) * 0.8;
  }
  vec3 c = vec3(0.93, 0.95, 0.97) * (0.72 + 0.35 * max(dot(n, uSunDir), 0.0));
  gl_FragColor = vec4(c, clamp(a * uI, 0.0, 0.9));
}`;
const TRAIL_V = /* glsl */`
${CURV_VERT}
attribute float aA;
varying float vA;
void main() { vA = aA; gl_Position = projectionMatrix * eyeOf(curved(vec4(position, 1.0))); }`;
const TRAIL_F = /* glsl */`
varying float vA;
void main() { gl_FragColor = vec4(0.94, 0.95, 0.97, vA); }`;

// ---------------------------------------------------------------- [pilot]
// Pilot in the front of the seat: flight suit, harness, white helmet with a dark visor and oxygen mask. The head turns
// (lookYaw / lookPitch, + = to the right / up) and the right arm salutes (salute 0..1); left alone the head follows the turn.
// Jet coordinates: x nose, y up, +z right; the shoulders stand at the canopy sill, as in the real, tight cockpit.
class Pilot {
  constructor(root, mk) {
    this.lookYaw = null; this.lookPitch = 0; this.salute = 0; this.y = 0; this.p = 0; this.s = 0; this.t = 0;
    const g = this.g = new THREE.Group(); root.add(g);
    const suit = mk(4, 0x59614c, null), suitD = mk(4, 0x33382d, null), strap = mk(4, 0x1c1d1d, null), white = mk(4, 0xe4e6e6, null), rub = mk(4, 0x232628, null),
      glove = mk(4, 0x8a8468, null), red = mk(4, 0xa8231d, null), visor = mk(1, 0x0b0f14, null, 1);
    const add = (geo, m, par = g) => { const o = new THREE.Mesh(geo, m); o.frustumCulled = false; par.add(o); return o; };
    const ball = (rx, ry, rz, x, y, z, m, par, a = 24, b = 18) => { const geo = new THREE.SphereGeometry(1, a, b); geo.scale(rx, ry, rz); geo.translate(x, y, z); return add(geo, m, par); };
    // torso: chest, shoulders, life vest collar, harness
    ball(0.115, 0.15, 0.175, 4.17, 0.43, 0, suit); for (const sd of [-1, 1]) ball(0.062, 0.058, 0.066, 4.16, 0.525, 0.155 * sd, suit);
    { const t = new THREE.TorusGeometry(0.075, 0.03, 8, 20); t.rotateX(Math.PI / 2); t.scale(1, 0.8, 1.15); t.translate(4.18, 0.575, 0); add(t, suitD); }
    for (const sd of [-1, 1]) { const b = new THREE.BoxGeometry(0.014, 0.2, 0.034); b.rotateX(0.12 * sd); b.rotateZ(0.42); b.translate(4.275, 0.5, 0.075 * sd); add(b, strap); }
    // head, turning about the neck
    const h = this.head = new THREE.Group(); h.position.set(4.185, 0.6, 0); g.add(h);
    ball(0.126, 0.122, 0.112, -0.005, 0.115, 0, white, h, 32, 24);
    { const v = new THREE.SphereGeometry(1, 32, 16, Math.PI - 1.12, 2.24, 1.12, 0.72); v.scale(0.134, 0.131, 0.119); v.translate(-0.003, 0.112, 0); add(v, visor, h); }   // visor: the front of the shell
    { const v = new THREE.TorusGeometry(0.121, 0.008, 6, 28, 2.5); v.rotateX(-Math.PI / 2); v.rotateY(-1.25); v.scale(1.06, 1, 0.94); v.translate(-0.002, 0.168, 0); add(v, red, h); }   // coloured edge above the visor
    ball(0.05, 0.05, 0.048, 0.098, 0.045, 0, rub, h); { const c = new THREE.CylinderGeometry(0.02, 0.024, 0.04, 12); c.rotateZ(Math.PI / 2); c.translate(0.148, 0.036, 0); add(c, strap, h); }   // oxygen mask and valve
    { const c = new THREE.CatmullRomCurve3([[0.125, 0.015, 0.0], [0.135, -0.05, 0.02], [0.1, -0.12, 0.05], [0.06, -0.18, 0.06]].map((a) => new THREE.Vector3(...a))); add(new THREE.TubeGeometry(c, 14, 0.014, 8), rub, h); }
    for (const sd of [-1, 1]) ball(0.036, 0.042, 0.016, -0.012, 0.085, 0.107 * sd, rub, h);
    // arms: two capsules each and a gloved hand
    const arm = () => { const cap = (r, L) => { const c = new THREE.CapsuleGeometry(r, L, 6, 12); c.translate(0, L / 2, 0); return c; };
      const hand = new THREE.Group(); g.add(hand);
      { const b = new THREE.BoxGeometry(0.03, 0.075, 0.062); b.translate(0, 0.035, 0); add(b, glove, hand); const f = new THREE.BoxGeometry(0.018, 0.085, 0.058); f.translate(0.003, 0.105, 0); add(f, glove, hand); const th = new THREE.BoxGeometry(0.018, 0.05, 0.018); th.rotateX(-0.5); th.translate(0.004, 0.05, 0.04); add(th, glove, hand); }
      return { up: add(cap(0.044, 0.2), suit), lo: add(cap(0.036, 0.19), suit), hand }; };
    this.R = arm(); this.L = arm(); this._pose();
  }
  _seg(m, a, b) { m.position.copy(a); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3().subVectors(b, a).normalize()); }
  _arm(A, S, H, pole, l1, l2) {   // two-bone IK, elbow toward the pole
    const d = new THREE.Vector3().subVectors(H, S), D = Math.min(d.length(), l1 + l2 - 0.004); d.normalize();
    const a = (l1 * l1 - l2 * l2 + D * D) / (2 * D), k = Math.sqrt(Math.max(l1 * l1 - a * a, 0));
    const q = pole.clone().addScaledVector(d, -pole.dot(d)).normalize(), E = S.clone().addScaledVector(d, a).addScaledVector(q, k);
    this._seg(A.up, S, E); this._seg(A.lo, E, S.clone().addScaledVector(d, D)); return E;
  }
  _pose() {
    const V = (x, y, z) => new THREE.Vector3(x, y, z), h = this.head;
    h.rotation.set(0, -this.y, 0); h.rotateZ(this.p); h.updateMatrix();
    const s = this.s, brow = V(0.105, 0.155, 0.105).applyMatrix4(h.matrix), rest = V(4.44, 0.47, 0.06);
    const H = rest.clone().lerp(brow, s); H.z += Math.sin(Math.PI * s) * 0.1; H.x += Math.sin(Math.PI * s) * 0.04;   // the hand swings out and up, not through the mask
    const E = this._arm(this.R, V(4.16, 0.53, 0.165), H, V(0.3, -0.45 + 0.25 * s, 0.5 + 0.7 * s), 0.215, 0.215);
    const R = this.R.hand; R.position.copy(H);
    const dir = new THREE.Vector3().subVectors(H, E).normalize(), up = dir.clone().lerp(V(-0.35, 0.55, -0.75).normalize(), 0.55 * s).normalize();   // fingers in line with the forearm, tips to the brow
    const palm = V(1, 0.2, 0.25 * s).addScaledVector(up, -V(1, 0.2, 0.25 * s).dot(up)).normalize(), sd = new THREE.Vector3().crossVectors(palm, up);
    R.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(palm, up, sd)); R.position.addScaledVector(up, -0.075 * s);
    const HL = V(4.42, 0.44, -0.2), EL = this._arm(this.L, V(4.16, 0.53, -0.165), HL, V(-0.2, -0.5, -0.6), 0.215, 0.215); this.L.hand.position.copy(HL);
    this.L.hand.quaternion.setFromUnitVectors(V(0, 1, 0), new THREE.Vector3().subVectors(HL, EL).normalize());
  }
  update(dt, st) {
    this.t += dt;
    const idle = 0.05 * Math.sin(this.t * 0.7) + 0.03 * Math.sin(this.t * 1.9 + 1), g = Math.max(-1, Math.min(6, (st.g ?? 1) - 1));
    const ty = this.lookYaw ?? clamp(st.roll * 0.35, -0.5, 0.5) + idle, tp = (this.lookYaw != null ? this.lookPitch : 0.03 * Math.sin(this.t * 0.9)) - 0.012 * g;
    const k = 1 - Math.exp(-dt / 0.16); this.y += (ty - this.y) * k; this.p += (tp - this.p) * k;
    this.s += clamp((this.salute - this.s), -dt / 0.32, dt / 0.32);   // a crisp ~1/3 s up and down
    this._sE = this.s; const s0 = this.s; this.s = s0 * s0 * (3 - 2 * s0); this._pose(); this.s = s0;
  }
}

// ---------------------------------------------------------------- the module
export class MirageFx {
  constructor(root, scene, mk, paintMesh, oldGear) {
    this.root = root; this.scene = scene; this.t = 0;
    this.def = { eLI: 0, eLO: 0, eRI: 0, eRO: 0, rud: 0, cL: 0, cR: 0 };
    this.ab = 0; this.heat = 0.2; this.petA = 0; this.petals = []; this.iCone = 0; this.iWing = 0; this.iTrail = 0;
    this._surfaces(paintMesh);
    if (oldGear) oldGear.visible = false;
    this._gear(mk);
    // the metal mesh has an inner cone inside the nozzle (x -6.4 .. -6.7): taken away too, the lip rings stay
    root.traverse((o) => { if (o.isMesh && o.name === 'mirage_3') { const A = unpack(o.geometry);
      o.geometry = pack(A, toTris(A).filter((t) => { const c = cen(t); return !(c[0] < -6.3 && Math.hypot(c[1] - 0.05, c[2]) < 0.43); })); } });
    this._engine(mk);
    this._tanks(paintMesh.material, mk);
    this._vapour();
    this._trails();
    this._antennas(mk, paintMesh);
    this.pilot = new Pilot(this.root, mk);
  }

  // ---- control surfaces: cut along the hinge lines, each surface a child mesh on a hinge pivot
  _surfaces(mesh) {
    const E = ELEV, R = RUD, A = unpack(mesh.geometry);
    let tris = toTris(A);
    const wing = (c) => Math.abs(c[2]) > 0.8 && c[1] < -0.2 && c[0] < -2.0;
    tris = cutPlane(tris, [1, 0, 0], E.xh, wing);
    const aft = (c) => wing(c) && c[0] < E.xh;
    for (const z of [E.zIn, E.zMid, E.zOut]) { tris = cutPlane(tris, [0, 0, 1], z, aft); tris = cutPlane(tris, [0, 0, 1], -z, aft); }
    const fin = (c) => Math.abs(c[2]) < 0.3 && c[1] > 0.9 && c[0] < -4.5;
    tris = cutPlane(tris, [R.nx, R.ny, 0], R.d, fin);
    const finAft = (c) => fin(c) && c[0] + R.ny * c[1] < R.d;
    tris = cutPlane(tris, [0, 1, 0], R.y0, finAft); tris = cutPlane(tris, [0, 1, 0], R.y1, finAft);
    // canards: thin plates beside the intakes (flat triangles only, so the intake skin is not taken)
    const can = (c) => c[1] > 0.12 && c[1] < 0.28 && c[0] > 0.85 && c[0] < 2.6 && Math.abs(c[2]) > 0.9;
    tris = cutPlane(tris, [0, 0, 1], CAN.z, can); tris = cutPlane(tris, [0, 0, 1], -CAN.z, can);
    const flat = (t) => Math.max(t[0].position[1], t[1].position[1], t[2].position[1]) - Math.min(t[0].position[1], t[1].position[1], t[2].position[1]) < 0.08;
    const parts = { base: [], eLI: [], eLO: [], eRI: [], eRO: [], rud: [], cL: [], cR: [] };
    for (const t of tris) {
      const c = cen(t), az = Math.abs(c[2]);
      // the fuselage closes in a cone inside the nozzle: taken away, the afterburner duct is built in its place (_engine)
      if (c[0] < -5.2 && Math.hypot(c[1] - 0.05, c[2]) < 0.45) continue;
      let k = 'base';
      if (can(c) && az > CAN.z && flat(t)) { parts[c[2] < 0 ? 'cL' : 'cR'].push(t); continue; }
      if (aft(c) && az > E.zIn && az < E.zOut) k = (c[2] < 0 ? 'eL' : 'eR') + (az < E.zMid ? 'I' : 'O');
      else if (finAft(c) && c[1] > R.y0 && c[1] < R.y1) k = 'rud';
      parts[k].push(t);
    }
    mesh.geometry.dispose(); mesh.geometry = pack(A, parts.base);
    this.surf = {}; this.surfN = {};
    const axisR = new THREE.Vector3(-R.ny, 1, 0).normalize();
    for (const k of ['eLI', 'eLO', 'eRI', 'eRO', 'rud', 'cL', 'cR']) {
      this.surfN[k] = parts[k].length;
      if (!parts[k].length) continue;
      const m = new THREE.Mesh(pack(A, parts[k]), mesh.material); m.frustumCulled = false;
      const piv = new THREE.Group();
      if (k === 'rud') { piv.position.set(R.px, R.py, 0); piv.userData.axis = axisR; }
      else if (k[0] === 'c') { piv.position.set(CAN.xp, CAN.yp, 0); piv.userData.axis = new THREE.Vector3(0, 0, 1); }
      else { piv.position.set(E.xh, E.yh, 0); piv.userData.axis = new THREE.Vector3(0, 0, 1); }
      m.position.copy(piv.position).negate(); piv.add(m); mesh.parent.add(piv); this.surf[k] = piv;
    }
  }

  // ---- landing gear (built here; the GLB's simple gear is hidden)
  _gear(mk) {
    const leg = mk(2, 0x9fa5a9, null), dark = mk(2, 0x2c2f31, null), tyre = mk(2, 0x121314, null), door = mk(2, 0xbfc3c5, null);
    const bayM = jetBasic({ color: 0x0a0b0c, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const cyl = (r0, r1, h, s = 10) => new THREE.CylinderGeometry(r0, r1, h, s);
    const add = (p, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.frustumCulled = false; p.add(m); return m; };
    const wheel = (p, r, w, x, y, z) => {
      const g = new THREE.Group(); g.position.set(x, y, z); p.add(g);
      add(g, new THREE.TorusGeometry(r - w * 0.32, w * 0.42, 10, 24), tyre, 0, 0, 0);
      add(g, cyl(r * 0.62, r * 0.62, w * 0.86, 18), leg, 0, 0, 0, Math.PI / 2);
      add(g, cyl(r * 0.2, r * 0.2, w * 1.05, 10), dark, 0, 0, 0, Math.PI / 2);
      return g;
    };
    this.gear = {};
    // main legs: pivot in the wing at the outboard top of the leg, wheel on the inboard side of the axle
    for (const side of [-1, 1]) {
      const piv = new THREE.Group(); piv.position.set(-1.7, -0.6, 1.75 * side); this.root.add(piv);
      add(piv, cyl(0.07, 0.07, 0.5), leg, 0, -0.25, 0);                         // cylinder
      add(piv, cyl(0.05, 0.05, 0.42), leg, 0, -0.62, 0);                        // oleo piston
      add(piv, new THREE.BoxGeometry(0.06, 0.05, 0.28), dark, 0.02, -0.8, 0.1 * side);   // axle stub (outboard: retracted, the wheel lies under the wing skin, not through it)
      add(piv, cyl(0.025, 0.025, 0.62), leg, 0.2, -0.3, 0.12 * side, 0, 0, -0.55);   // side brace
      add(piv, new THREE.BoxGeometry(0.03, 0.22, 0.04), dark, -0.08, -0.5, 0.05 * side, 0, 0, 0.3);   // torque link
      wheel(piv, 0.33, 0.2, 0, -0.83, 0.25 * side).rotation.y = 0;
      // leg-mounted door on the outboard side: vertical with the leg down, closes the bay flush once the leg is up
      add(piv, new THREE.BoxGeometry(0.72, 0.6, 0.02), door, 0, -0.34, 0.11 * side);
      // bay opening under the wing root (dark, while the bay is open)
      const bay = add(this.root, new THREE.PlaneGeometry(1.0, 0.85), bayM, -1.7, -0.665, 1.33 * side, Math.PI / 2, 0, 0);
      // inner bay door: hinged at the inboard edge, open during the cycle
      const dp = new THREE.Group(); dp.position.set(-1.7, -0.66, 0.9 * side); this.root.add(dp);
      add(dp, new THREE.BoxGeometry(0.95, 0.02, 0.42), door, 0, 0, 0.21 * side);
      this.gear[side < 0 ? 'L' : 'R'] = { piv, bay, dp, side };
    }
    // nose leg: pivot at the front top of the bay, swings back
    const np = new THREE.Group(); np.position.set(4.45, -0.58, 0); this.root.add(np);
    add(np, cyl(0.06, 0.06, 0.48), leg, 0, -0.24, 0);
    add(np, cyl(0.045, 0.045, 0.36), leg, 0.02, -0.6, 0);
    add(np, new THREE.BoxGeometry(0.1, 0.06, 0.26), dark, 0.05, -0.78, 0);    // fork crown
    add(np, cyl(0.02, 0.02, 0.62), leg, -0.22, -0.32, 0, 0, 0, 0.6);          // drag strut
    add(np, new THREE.BoxGeometry(0.04, 0.4, 0.03), dark, 0.05, -0.9, 0.11);   // fork legs
    add(np, new THREE.BoxGeometry(0.04, 0.4, 0.03), dark, 0.05, -0.9, -0.11);
    wheel(np, 0.25, 0.16, 0.05, -0.93, 0);
    add(np, new THREE.BoxGeometry(0.5, 0.42, 0.015), door, -0.05, -0.3, 0.075);   // leg door
    const nbay = add(this.root, new THREE.PlaneGeometry(1.05, 0.34), bayM, 4.05, -0.615, 0, Math.PI / 2, 0, 0);
    const nd = [-1, 1].map((s) => { const p = new THREE.Group(); p.position.set(4.05, -0.61, 0.17 * s); this.root.add(p); add(p, new THREE.BoxGeometry(1.0, 0.015, 0.17), door, 0, 0, -0.085 * s); return { p, s }; });
    this.gear.N = { piv: np, bay: nbay, nd };
    this.gearT = -1;
  }
  setGear(t) {
    if (t === this.gearT) return; this.gearT = t;
    const legT = sstep(0.18, 0.88, t);                 // legs move in the middle of the cycle
    const open = t > 0.002 && t < 0.998 ? 1 : 0;       // inner doors only while moving
    const doorA = sstep(0, 0.18, Math.min(t, 1 - t) * 2.2) * open;
    const vis = t > 0.004;
    for (const k of ['L', 'R']) {
      const g = this.gear[k];
      g.piv.visible = legT > 0.1; g.bay.visible = vis;   // legs only once they have swung below the skin (no clipping through the wing)
      g.piv.rotation.x = g.side * (1 - legT) * Math.PI / 2;   // inward (right +, left -)
      g.piv.position.y = -0.6 + 0.08 * (1 - legT);
      g.dp.visible = doorA > 0.01; g.dp.rotation.x = g.side * doorA * 1.45 * -1;
    }
    const N = this.gear.N;
    N.piv.visible = legT > 0.1; N.bay.visible = vis;
    N.piv.rotation.z = -(1 - legT) * Math.PI / 2 * 0.97;
    N.piv.position.y = -0.58 + 0.06 * (1 - legT);
    const nOpen = sstep(0, 0.15, t) * (t < 0.999 ? 1 : 0.92);   // nose doors stay open with the gear down (leg doors close the rest)
    for (const d of N.nd) { d.p.visible = vis; d.p.rotation.x = d.s * nOpen * 1.4; }
  }

  // ---- engine: nozzle petals, hot liner, flame holders, plume
  // ---- two 500 l supersonic drop tanks under the wings (as on R-2110 in service), on short pylons; painted by the livery projection
  _tanks(paint, mk) {
    const prof = [[0, 0], [0.05, 0.12], [0.12, 0.42], [0.19, 0.9], [0.232, 1.45], [0.24, 2.0], [0.235, 2.6], [0.205, 3.2], [0.13, 3.78], [0.035, 4.0], [0, 4.02]];
    for (const sd of [-1, 1]) {
      const geo = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 28); geo.rotateZ(Math.PI / 2); geo.translate(0.15, -1.0, 2.6 * sd);
      const m = new THREE.Mesh(geo, paint); m.frustumCulled = false; this.root.add(m);
      const pg = new THREE.BoxGeometry(1.1, 0.22, 0.05); pg.translate(-1.45, -0.67, 2.6 * sd);
      const p = new THREE.Mesh(pg, paint); p.frustumCulled = false; this.root.add(p);
    }
  }

  _engine(mk) {
    const X0 = -6.68, CY = 0.05, R0 = 0.5;
    this.hotU = { uHeat: { value: 0.2 }, uT: { value: 0 }, uAbI: { value: 0 } };
    const g = new THREE.Group(); this.root.add(g);
    // petals: 18 flaps on hinges at the front ring (they open and close with the throttle and reheat, update()), gaps between
    const pm = mk(3, 0x4a4440, null), N = 18, Rh = R0 + 0.01, w = (Math.PI * 2 / N) * 0.9, seg = 3, XH = X0 + 0.1;
    for (let i = 0; i < N; i++) {
      const ac = (i + 0.5) / N * Math.PI * 2;
      // geometry in jet coordinates (the nozzle shader tints by position), turned about the hinge tangent in update()
      const pos = [], idx = [], nor = [];
      for (let j = 0; j <= seg; j++) {
        const a = ac - w / 2 + w * j / seg;
        for (const [x, r] of [[XH, Rh], [XH - 0.46, Rh - 0.08]]) { pos.push(x, CY + Math.cos(a) * r, Math.sin(a) * r); nor.push(0.15, Math.cos(a), Math.sin(a)); }
      }
      for (let j = 0; j < seg; j++) { const b = j * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setIndex(idx);
      const hinge = new THREE.Group(); hinge.position.set(XH, CY + Math.cos(ac) * Rh, Math.sin(ac) * Rh); g.add(hinge);
      hinge.userData.axis = new THREE.Vector3(0, -Math.sin(ac), Math.cos(ac));
      const m = new THREE.Mesh(geo, pm); m.frustumCulled = false; m.position.copy(hinge.position).negate(); hinge.add(m); this.petals.push(hinge);
    }
    // actuator ring behind the petals
    const ring = new THREE.Mesh(new THREE.TorusGeometry(R0 + 0.015, 0.025, 6, 36), mk(2, 0x35332f, null)); ring.rotation.y = Math.PI / 2; ring.position.set(X0 + 0.08, CY, 0); g.add(ring);
    // afterburner duct, built where the model closed the fuselage (cut away in _surfaces): ~1.4 m deep from the turbine face
    // (TF) to the nozzle lip, so looking in shows depth: ribbed cooling liner, turbine exit cone with struts, fuel spray ring,
    // two V-gutter flame holder rings with radial gutters, and flame fronts spreading from them with the reheat lit.
    // Lathe profiles [r, s] run aft from x0 (s = metres aft); everything in the jet frame, so the glow shader sees the axis.
    const TF = -5.25, LIP = -6.7;
    const bake = (geo, rot, x) => { geo.rotateY(rot); geo.translate(x, CY, 0); return geo; };
    const lathe0 = (prof, x0, segs = 36) => { const geo = new THREE.LatheGeometry(prof.map(([r, s]) => new THREE.Vector2(r, s)), segs); geo.rotateZ(Math.PI / 2); geo.translate(x0, CY, 0); return geo; };
    const hotM = (k) => { const u = { uHeat: this.hotU.uHeat, uT: this.hotU.uT, uAbI: this.hotU.uAbI, uHk: { value: k } };
      return new THREE.ShaderMaterial({ uniforms: { ...U, uJetP: JETP, ...u }, vertexShader: HOT_V, fragmentShader: HOT_F, side: THREE.DoubleSide }); };
    const add = (geo, mat) => { const m = new THREE.Mesh(geo, mat); g.add(m); return m; };
    // liner: corrugated cooling bands
    const lin = []; for (let i = 0; i <= 58; i++) { const s = (LIP - TF) * -i / 58; lin.push([0.428 + 0.006 * Math.cos(i * Math.PI / 2), s]); }
    add(lathe0(lin, TF, 40), hotM(1.0));
    // turbine face (dim, far back) and exit cone with six struts
    add(lathe0([[0.0, 0.0], [0.43, 0.0]], TF), hotM(0.55));
    add(lathe0([[0.21, 0.0], [0.19, 0.18], [0.12, 0.38], [0.0, 0.5]], TF - 0.001), hotM(0.7));
    const strutM = hotM(0.6);
    for (let i = 0; i < 6; i++) { const a = (i + 0.5) / 6 * Math.PI * 2, b = new THREE.BoxGeometry(0.12, 0.22, 0.014); b.translate(0, 0.32, 0); b.rotateX(a); b.translate(TF - 0.08, CY, 0); add(b, strutM); }
    // fuel spray ring
    add(bake(new THREE.TorusGeometry(0.37, 0.006, 5, 40), Math.PI / 2, TF - 0.42), hotM(0.45));
    // V-gutter flame holders: rings open aft, and radial gutters between them
    const gutM = hotM(0.62);
    for (const R of [0.3, 0.17]) add(lathe0([[R - 0.028, 0.05], [R, 0.0], [R + 0.028, 0.05]], TF - 0.55, 48), gutM);
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2;
      for (const sd of [-1, 1]) { const b = new THREE.BoxGeometry(0.05, 0.26, 0.004); b.rotateY(sd * 0.5); b.translate(-0.025, 0.27, sd * 0.012); b.rotateX(a); b.translate(TF - 0.57, CY, 0); add(b, gutM); }
    }
    // flame fronts: cones from each gutter ring, spreading aft to the lip
    this.flU = { uT: { value: 0 }, uI: { value: 0 } };
    const fl = (prof, L) => {
      const u = { uX0: { value: TF - 0.6 }, uLen: { value: L }, ...this.flU };
      const m = new THREE.Mesh(lathe0(prof, TF - 0.6, 32), new THREE.ShaderMaterial({ uniforms: { ...U, uJetP: JETP, ...u }, vertexShader: PLUME_V, fragmentShader: FLAME_F,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      m.renderOrder = 4; g.add(m);
    };
    const Lf = TF - 0.6 - LIP;
    fl([[0.32, 0], [0.38, Lf * 0.5], [0.41, Lf]], Lf); fl([[0.28, 0], [0.22, Lf * 0.5], [0.2, Lf]], Lf);
    fl([[0.19, 0], [0.22, Lf * 0.6], [0.2, Lf]], Lf); fl([[0.15, 0], [0.08, Lf * 0.5], [0.04, Lf]], Lf);
    for (const m of g.children) m.frustumCulled = false;
    // plume: outer flame and core, lathe profiles along -x from the nozzle exit
    const lathe = (prof, L) => { const geo = new THREE.LatheGeometry(prof.map(([r, s]) => new THREE.Vector2(r, s * L)), 28); geo.rotateZ(Math.PI / 2); geo.translate(X0 - 0.02, CY, 0); return geo; };
    const plume = (prof, L, core) => {
      const u = { uX0: { value: X0 - 0.02 }, uLen: { value: L }, uT: { value: 0 }, uI: { value: 0 }, uCore: { value: core } };
      const m = new THREE.Mesh(lathe(prof, L), new THREE.ShaderMaterial({ uniforms: { ...U, uJetP: JETP, ...u }, vertexShader: PLUME_V, fragmentShader: PLUME_F,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      m.frustumCulled = false; m.renderOrder = 5; this.root.add(m); return u;
    };
    this.plU = [plume([[0.4, 0], [0.48, 0.1], [0.47, 0.3], [0.38, 0.55], [0.22, 0.8], [0.05, 1]], 8.0, 0),
      plume([[0.3, 0], [0.31, 0.12], [0.27, 0.4], [0.17, 0.72], [0.03, 1]], 4.6, 1)];
  }

  // ---- vapour cone + over-wing vapour
  _vapour() {
    const mat = (kind, x0, len) => {
      const u = { uX0: { value: x0 }, uLen: { value: len }, uT: { value: 0 }, uI: { value: 0 }, uKind: { value: kind } };
      return [u, new THREE.ShaderMaterial({ uniforms: { ...U, uJetP: JETP, ...u }, vertexShader: VAP_V, fragmentShader: VAP_F, transparent: true, depthWrite: false, side: THREE.DoubleSide })];
    };
    const X = 1.6, L = 3.4;
    const [cu, cm] = mat(0, X, L);
    const geo = new THREE.LatheGeometry([[0.9, 0], [1.3, 0.25], [2.0, 0.5], [2.9, 0.72], [3.7, 0.9], [4.0, 1.0]].map(([r, s]) => new THREE.Vector2(r, s * L)), 40);
    geo.rotateZ(Math.PI / 2); geo.translate(X, 0.0, 0);
    const cone = new THREE.Mesh(geo, cm); cone.frustumCulled = false; cone.renderOrder = 6; this.root.add(cone);
    // over-wing sheets: the delta planform (both wings) a little above the upper skin
    const [wu, wm] = mat(1, 0, 1);
    const pos = [];
    for (const y of [-0.4, -0.28]) for (const s of [-1, 1]) pos.push(3.3, y, 0.85 * s, -3.6, y, 4.0 * s, -3.6, y, 0.85 * s);
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); wg.computeVertexNormals();
    const wing = new THREE.Mesh(wg, wm); wing.frustumCulled = false; wing.renderOrder = 6; this.root.add(wing);
    this.cone = { u: cu, m: cone }; this.wingV = { u: wu, m: wing };
  }

  // ---- wingtip vortex trails (world space ribbons)
  _trails() {
    const N = 90;
    this.tr = [-1, 1].map((s) => {
      const geo = new THREE.BufferGeometry();
      const pos = new Float32Array(N * 2 * 3), aA = new Float32Array(N * 2), idx = [];
      for (let i = 0; i < N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aA', new THREE.BufferAttribute(aA, 1)); geo.setIndex(idx);
      const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: { ...U }, vertexShader: TRAIL_V, fragmentShader: TRAIL_F, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
      m.frustumCulled = false; m.renderOrder = 6; this.scene.add(m);
      return { s, m, pts: [], tip: new THREE.Vector3(-3.95, -0.53, 4.08 * s) };
    });
  }

  // ---- antennas
  _antennas(mk, mesh) {
    const P = mesh.geometry.attributes.position.array;
    const ext = (x0, up) => { let v = up ? -9 : 9; for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i] - x0) < 0.12 && Math.abs(P[i + 2]) < 0.07) v = up ? Math.max(v, P[i + 1]) : Math.min(v, P[i + 1]); return v; };
    const m = mk(2, 0x2b3037, null), mb = mk(2, 0xb9bdc0, null);
    const blade = (x, h, c, sweep, up, mat) => {
      const y0 = ext(x, up), sh = new THREE.Shape();
      sh.moveTo(0, 0); sh.lineTo(-c, 0); sh.lineTo(-c - sweep, h); sh.lineTo(-sweep - c * 0.35, h); sh.closePath();
      const geo = new THREE.ExtrudeGeometry(sh, { depth: 0.018, bevelEnabled: false }); geo.translate(c * 0.5, 0, -0.009);
      if (!up) geo.scale(1, -1, 1);
      const o = new THREE.Mesh(geo, mat); o.position.set(x, y0 - (up ? 0.01 : -0.01), 0); o.frustumCulled = false; this.root.add(o);
    };
    blade(1.15, 0.3, 0.34, 0.16, true, m);      // dorsal UHF blade behind the canopy
    blade(-2.6, 0.16, 0.2, 0.08, true, m);      // second dorsal blade
    blade(2.7, 0.24, 0.3, 0.12, false, mb);     // ventral UHF blade
    blade(5.8, 0.12, 0.16, 0.06, false, mb);    // IFF blade under the nose
    // pitot vanes on the nose probe, static ports are in the shader; small blades on the spine and under the intakes
    blade(-0.9, 0.1, 0.12, 0.04, true, m);
    blade(-1.0, 0.1, 0.12, 0.04, false, mb);
    // navigation lights: red left tip, green right tip, white tail; anti-collision beacon on the spine
    const lamp = (col, x, y, z, r = 0.045) => { const o = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), jetBasic({ color: col })); o.position.set(x, y, z); o.frustumCulled = false; this.root.add(o); return o; };
    lamp(0xff2a1a, -3.62, -0.53, -4.1); lamp(0x22ff66, -3.62, -0.53, 4.1); lamp(0xffffff, -6.92, 0.66, 0, 0.035);
    this.beacon = lamp(0xff3020, -0.3, ext(-0.3, true) + 0.03, 0, 0.05);
    const whip = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.01, 0.5, 5), m); whip.rotation.z = Math.PI / 2 + 0.25; whip.position.set(-6.95, 2.55, 0); this.root.add(whip);
  }

  // ---------------------------------------------------------------- per frame
  // st: { dt, pitch, roll, yaw, alpha, ab, thr, gearT, mach, g, V, jet (Object3D, world matrix current), camPos }
  update(st) {
    const dt = st.dt; this.t += dt;
    // control surfaces: elevator (pull = trailing edges up) + aileron mixing, rudder; rate-limited like actuators
    const pe = -st.pitch * 24 - clamp(st.alpha / D2R, -5, 15) * 0.35, ra = st.roll * 20;
    const want = { eLI: pe + ra, eLO: pe + ra * 1.15, eRI: pe - ra, eRO: pe - ra * 1.15, rud: st.yaw * 25,
      cL: st.pitch * 14 - st.roll * 5, cR: st.pitch * 14 + st.roll * 5 };   // canards: leading edge up when pulling, a little roll
    const rate = 90 * dt;
    for (const k in want) {
      const w = clamp(want[k], -25, 25); this.def[k] += clamp(w - this.def[k], -rate, rate);
      const p = this.surf[k]; if (p) p.quaternion.setFromAxisAngle(p.userData.axis, this.def[k] * D2R);
    }
    this.setGear(st.gearT);
    if (this.beacon) this.beacon.visible = (this.t % 1.2) < 0.12;
    // engine
    this.ab += ((st.ab ? 1 : 0) - this.ab) * (1 - Math.exp(-dt / (st.ab ? 0.25 : 0.12)));
    const heat = 0.12 + 0.3 * st.thr + 0.6 * this.ab; this.heat += (heat - this.heat) * (1 - Math.exp(-dt / 0.6));
    this.hotU.uHeat.value = this.heat; this.hotU.uT.value = this.t; this.hotU.uAbI.value = this.ab;
    // reheat, and a faint flame without it (grows a little with the throttle)
    const lit = this.ab + (1 - this.ab) * (0.1 + 0.14 * st.thr);
    this.flU.uT.value = this.t; this.flU.uI.value = lit * (0.85 + 0.15 * Math.sin(this.t * 82));
    const flick = 0.9 + 0.1 * Math.sin(this.t * 106);
    this.plU[0].uT.value = this.plU[1].uT.value = this.t;
    this.plU[0].uI.value = this.ab * flick;   // outer flame: reheat only (it wraps the petals)
    this.plU[1].uI.value = lit * flick;       // core: the faint dry flame too
    // nozzle petals (Atar 9C): open at idle, closing toward full dry thrust, wide open with the reheat lit
    const pw = (1 - this.ab) * (0.05 - 0.17 * st.thr) + this.ab * 0.16;   // + = open (rad about the hinge)
    this.petA += (pw - this.petA) * (1 - Math.exp(-dt / 0.35));
    for (const pv of this.petals) pv.quaternion.setFromAxisAngle(pv.userData.axis, -this.petA);
    // condensation
    const m = st.mach, g = st.g;
    const cone = 0;   // shock cone and wingtip trails off (Alain): only the vapour over the wing in hard turns
    const wing = sstep(3.0, 6.0, g) * sstep(0.45, 0.7, m);
    const trail = 0;
    const k = 1 - Math.exp(-dt / 0.15);
    this.iCone += (cone - this.iCone) * k; this.iWing += (wing - this.iWing) * k; this.iTrail += (trail - this.iTrail) * k;
    this.cone.u.uI.value = this.iCone; this.cone.u.uT.value = this.t; this.cone.m.visible = this.iCone > 0.01;
    this.wingV.u.uI.value = this.iWing; this.wingV.u.uT.value = this.t; this.wingV.m.visible = this.iWing > 0.01;
    this._trailStep(st);
    this.pilot.update(dt, st);
  }
  _trailStep(st) {
    const LIFE = 1.4, now = this.t, cam = st.camPos;
    for (const T of this.tr) {
      const w = this.root.localToWorld(T.tip.clone());
      if (this.iTrail > 0.02) T.pts.unshift({ p: w, t: now, i: this.iTrail });
      while (T.pts.length && (now - T.pts[T.pts.length - 1].t > LIFE || T.pts.length > 90)) T.pts.pop();
      const pos = T.m.geometry.attributes.position.array, aA = T.m.geometry.attributes.aA.array, n = T.pts.length;
      T.m.visible = n > 1;
      if (n < 2) continue;
      const side = new THREE.Vector3(), dir = new THREE.Vector3(), toC = new THREE.Vector3();
      for (let i = 0; i < 90; i++) {
        const q = T.pts[Math.min(i, n - 1)], q2 = T.pts[Math.min(i + 1, n - 1)], q0 = T.pts[Math.min(Math.max(i - 1, 0), n - 1)];
        dir.subVectors(q0.p, q2.p); if (dir.lengthSq() < 1e-6) dir.set(1, 0, 0);
        toC.subVectors(cam, q.p); side.crossVectors(dir, toC).normalize();
        const age = (now - q.t) / LIFE, wdt = 0.06 + 0.5 * age;
        const a = i < n ? q.i * (1 - age) * (1 - age) * 0.55 * Math.min(1, i / 3) : 0;
        pos[i * 6] = q.p.x + side.x * wdt; pos[i * 6 + 1] = q.p.y + side.y * wdt; pos[i * 6 + 2] = q.p.z + side.z * wdt;
        pos[i * 6 + 3] = q.p.x - side.x * wdt; pos[i * 6 + 4] = q.p.y - side.y * wdt; pos[i * 6 + 5] = q.p.z - side.z * wdt;
        aA[i * 2] = aA[i * 2 + 1] = a;
      }
      T.m.geometry.attributes.position.needsUpdate = true; T.m.geometry.attributes.aA.needsUpdate = true;
    }
  }
  setVisible(v) { for (const T of this.tr) if (!v) { T.m.visible = false; T.pts.length = 0; } }
}

// ---------------------------------------------------------------- [mirage fx] engine sound (Web Audio, synthesized)
// Deep rumble from low-passed brown noise and a sub tone, the jet roar band, turbine whine rising with the spool, an
// afterburner roar with crackle, wind with airspeed. Everything follows the spool (rpm lags the throttle ~1.5 s).
// Cockpit view: muffled. M mutes. Starts on the click that enters Mirage mode (browsers need a user gesture).
export class JetSound {
  constructor() { this.ctx = null; this.on = false; this.muted = false; this.rpm = 0.6; this.abS = 0; }
  start() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      const c = this.ctx = new AC();
      const noise = (brown, sec = 3) => {
        const b = c.createBuffer(1, c.sampleRate * sec, c.sampleRate), d = b.getChannelData(0); let l = 0;
        for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (brown) { l = (l + 0.02 * w) / 1.02; d[i] = l * 3.5; } else d[i] = w; }
        const s = c.createBufferSource(); s.buffer = b; s.loop = true; s.start(0, Math.random() * sec); return s;
      };
      const filt = (type, f, q = 0.7) => { const x = c.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; return x; };
      const gain = (v = 0) => { const g = c.createGain(); g.gain.value = v; return g; };
      this.master = gain(0); this.muff = filt('lowpass', 18000, 0.5);
      const comp = c.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 4;
      this.master.connect(this.muff).connect(comp).connect(c.destination);
      // rumble
      this.rumF = filt('lowpass', 120, 0.9); this.rumG = gain(); noise(true).connect(this.rumF).connect(this.rumG).connect(this.master);
      this.subO = c.createOscillator(); this.subO.type = 'sine'; this.subO.frequency.value = 42; this.subG = gain(); this.subO.connect(this.subG).connect(this.master); this.subO.start();
      // roar band
      this.roarF = filt('bandpass', 500, 0.6); this.roarG = gain(); noise(false).connect(this.roarF).connect(this.roarG).connect(this.master);
      // turbine whine (two partials)
      this.whO = [c.createOscillator(), c.createOscillator()]; this.whG = gain(); const whF = filt('bandpass', 2000, 3);
      this.whO[0].type = 'sawtooth'; this.whO[1].type = 'triangle';
      for (const o of this.whO) { o.connect(whF); o.start(); } whF.connect(this.whG).connect(this.master);
      // afterburner: low roar + crackle (noise gated by a fast random gain)
      this.abF = filt('lowpass', 380, 0.8); this.abG = gain(); noise(true).connect(this.abF).connect(this.abG).connect(this.master);
      this.crF = filt('bandpass', 1400, 0.9); this.crG = gain(); noise(false).connect(this.crF).connect(this.crG).connect(this.master);
      // wind
      this.wiF = filt('bandpass', 900, 0.5); this.wiG = gain(); noise(false).connect(this.wiF).connect(this.wiG).connect(this.master);
    }
    this.ctx.resume(); this.on = true;
  }
  stop() { if (!this.ctx) return; this.on = false; this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15); setTimeout(() => { if (!this.on) this.ctx.suspend(); }, 600); }
  toggleMute() { this.muted = !this.muted; }
  // st: { dt, thr, ab, V, cockpit, paused }
  update(st) {
    if (!this.ctx || !this.on) return;
    const c = this.ctx, t = c.currentTime, set = (p, v, tc = 0.08) => p.setTargetAtTime(v, t, tc);
    const want = st.ab ? 1 : 0.42 + 0.53 * st.thr;
    this.rpm += (want - this.rpm) * (1 - Math.exp(-st.dt / (want > this.rpm ? 1.6 : 1.1)));
    this.abS += ((st.ab ? 1 : 0) - this.abS) * (1 - Math.exp(-st.dt / 0.35));
    const r = this.rpm, a = this.abS, v = Math.min(1.3, st.V / 300);
    set(this.master.gain, this.muted || st.paused ? 0 : 0.55, 0.12);
    set(this.muff.frequency, st.cockpit ? 900 : 16000, 0.2);
    set(this.rumF.frequency, 70 + 260 * r * r + 200 * a); set(this.rumG.gain, 0.35 + 0.9 * r * r + 0.5 * a);
    set(this.subO.frequency, 34 + 22 * r); set(this.subG.gain, 0.08 + 0.18 * r + 0.1 * a);
    set(this.roarF.frequency, 260 + 900 * r + 300 * a); set(this.roarG.gain, 0.02 + 0.16 * r * r * r + 0.12 * a);
    set(this.whO[0].frequency, 700 + 2300 * r); set(this.whO[1].frequency, 1400 + 4600 * r); set(this.whG.gain, (0.004 + 0.018 * r * r) * (st.cockpit ? 1.8 : 1));
    set(this.abF.frequency, 260 + 140 * a); set(this.abG.gain, 1.1 * a);
    set(this.crG.gain, a * (0.02 + 0.09 * Math.random() * Math.random()), 0.01);
    set(this.wiF.frequency, 500 + 900 * v); set(this.wiG.gain, 0.06 * v * v * (st.cockpit ? 2.0 : 1));
  }
}
