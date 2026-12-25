// Landmarks: single important buildings that the house generators cannot do justice to (tools/landmark/lm.py writes the .lm files).
// One file per building: three levels of detail, one mesh per material, all surface patterns procedural in metres (no textures).
import * as THREE from 'three';
import { U, ATMOS, SHADOW, RELIEF } from '../shaders.js?v=c1226x';
const MATS = ['plain', 'ashlar', 'rubble', 'plaster', 'tile', 'slate', 'copper', 'wood', 'shingle', 'concrete', 'metal', 'gilt', 'glass', 'grass', 'paving', 'decal', 'rock'];
const VERT = /* glsl */`
attribute vec4 aC; attribute vec2 aP;
uniform vec3 uOff; uniform mat3 uRot; uniform mat4 uSelfM; uniform float uSelfN;
varying vec3 vO, vR, vN, vNo; varying vec4 vC, vS; varying vec2 vP;
void main() {
  vO = position; vNo = normal; vN = uRot * normal; vC = aC; vP = aP;
  vec3 r = uRot * position + uOff;                      // relative to the camera: no large numbers 150 km from the origin
  vR = r; vS = uSelfM * vec4(position + normal * uSelfN, 1.0);
  r.y -= dot(r.xz, r.xz) * (1.0 / 12742000.0);
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * r, 1.0);
}`;
const FRAG = /* glsl */`
uniform vec3 uCamPos; uniform sampler2D uSelf, uDecal; uniform float uSelfOn, uGain; uniform mat3 uRot;
varying vec3 vO, vR, vN, vNo; varying vec4 vC, vS; varying vec2 vP;
${ATMOS}
${SHADOW}
${RELIEF}
float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + 1.0), f.x), f.y); }
float fbm(vec2 p) { return vn(p) * 0.5 + vn(p * 2.03 + 7.1) * 0.3 + vn(p * 4.1 + 3.7) * 0.2; }
float h3(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vn3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec2 e = vec2(1, 0);
  return mix(mix(mix(h3(i), h3(i + e.xyy), f.x), mix(h3(i + e.yxy), h3(i + e.xxy), f.x), f.y), mix(mix(h3(i + e.yyx), h3(i + e.xyx), f.x), mix(h3(i + e.yxx), h3(i + 1.0), f.x), f.y), f.z); }
// joint: 1 in the middle of a joint of width w at the cell border, filtered by the pixel size f
float joint(float x, float w, float f) { float d = min(fract(x), 1.0 - fract(x)); return (1.0 - smoothstep(w * 0.5, w * 0.5 + max(f, w * 0.4), d)) * min(1.0, w / max(f, 1e-5)); }
float selfSh() {
  if (uSelfOn < 0.5) return 1.0; vec3 q = vS.xyz * 0.5 + 0.5; if (any(lessThan(q.xy, vec2(0.0))) || any(greaterThan(q.xy, vec2(1.0)))) return 1.0;
  float s = 0.0; float t = 1.0 / float(textureSize(uSelf, 0).x); for (int i = 0; i < 4; i++) { vec2 o = i == 0 ? vec2(0.6, 0.2) : i == 1 ? vec2(-0.2, 0.6) : i == 2 ? vec2(-0.6, -0.2) : vec2(0.2, -0.6);
    vec2 c = (q.xy + o * t * 1.3) / t - 0.5, i0 = floor(c), f = c - i0; vec4 d = vec4(textureLod(uSelf, (i0 + 0.5) * t, 0.0).r, textureLod(uSelf, (i0 + vec2(1.5, 0.5)) * t, 0.0).r, textureLod(uSelf, (i0 + vec2(0.5, 1.5)) * t, 0.0).r, textureLod(uSelf, (i0 + 1.5) * t, 0.0).r); d = step(vec4(q.z - 0.0006), d); s += mix(mix(d.x, d.y, f.x), mix(d.z, d.w, f.x), f.y); }
  return s * 0.25;
}
void main() {
  vec3 n = normalize(vN), no = normalize(vNo); if (!gl_FrontFacing) { n = -n; no = -no; }
  vec3 V = -normalize(vR), alb = vC.rgb * vC.rgb * uGain, wp = vR + uCamPos; float ao = vC.a, rough = vP.x, sc = exp2(vP.y * 4.0 - 2.0), dist = length(vR);
  // pattern frame: u level along the surface, v up it (metres). Taken from the flat facet, so round towers get straight courses.
  vec3 fn = normalize(cross(dFdx(vO), dFdy(vO))); if (dot(fn, no) < 0.0) fn = -fn; vec3 tu = abs(fn.y) > 0.985 ? vec3(1, 0, 0) : normalize(vec3(fn.z, 0.0, -fn.x)), tv = cross(fn, tu);
  vec2 p = vec2(dot(vO, tu), abs(fn.y) > 0.985 ? vO.z : dot(vO, tv)) / sc; vec2 fw = fwidth(p) + 1e-5; float px = max(fw.x, fw.y);
  float gloss = 1.0 - rough, spec = 0.35, big = fbm(vO.xz * 0.13 + vO.y * 0.09), fine = mix(fbm(p * 5.0), 0.5, smoothstep(0.05, 0.3, px)); vec2 bump = vec2(0.0); float mir = 0.0;
#if M == 1        // ashlar
  { float r = floor(p.y / 0.42), x = p.x / 0.9 + 0.5 * mod(r, 2.0) + 0.17 * h1(vec2(r, 3.0)); vec2 id = vec2(floor(x), r); float fd = 1.0 - smoothstep(0.12, 0.45, px), j = max(joint(p.y / 0.42, 0.045, fw.y / 0.42), joint(x, 0.022, fw.x / 0.9)); alb *= 1.0 + fd * (0.2 * (h1(id) - 0.5)) + 0.12 * (fine - 0.5); alb = mix(alb, alb * 0.62, j * 0.8); bump = (fbm(p * 9.0 + id) - 0.5) * vec2(0.25) * fd; }
#elif M == 2      // rubble
  { float fd = 1.0 - smoothstep(0.05, 0.2, px); vec3 pale = vec3(1.0);
    if (fd > 0.0) {   // stones of uneven size and shape: cells round scattered points, wider than high
      vec2 q = p / vec2(0.46, 0.22); q += 0.3 * vec2(vn(p * 0.8), vn(p * 0.8 + 5.0)); vec2 i0 = floor(q), f = q - i0, id = i0; float d1 = 9.0, d2 = 9.0;
      for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(i, j), c = i0 + g, o = g + 0.5 + 0.78 * (vec2(h1(c), h1(c + 37.7)) - 0.5) + vec2(0.5 * mod(c.y, 2.0) - 0.25, 0.0) - f; vec2 a = abs(o); float d = pow(a.x * a.x * a.x + a.y * a.y * a.y, 0.3333) * (0.9 + 0.2 * h1(c + 11.0)); if (d < d1) { d2 = d1; d1 = d; id = c; } else d2 = min(d2, d); }
      float t = h1(id + 3.0), e = d2 - d1 + 0.05 * (vn(p * 14.0) - 0.5), j = 1.0 - smoothstep(0.02, 0.09 + px, e);
      pale = mix(vec3(0.72, 0.71, 0.70), vec3(1.24, 1.20, 1.12), t) * mix(vec3(1.0), vec3(1.08, 0.98, 0.86), step(0.86, h1(id + 21.0))); pale *= 0.92 + 0.16 * fine; pale = mix(pale, vec3(0.62, 0.60, 0.57), j * 0.75); bump = (vec2(h1(id + 5.0), h1(id + 9.0)) - 0.5) * 0.34 * fd * (1.0 - j); pale = mix(pale, vec3(0.82 + 0.3 * fbm(vec2(p.x * 2.0, p.y * 5.0))), 0.8 * smoothstep(1.5, 2.6, sc)); }   // very large scale: rock, not a wall
    alb *= mix(vec3(0.97), pale, fd) * (0.86 + 0.28 * fbm(p * 0.45)); }
#elif M == 3      // plaster
  { alb *= 0.96 + 0.1 * (big - 0.5) + 0.07 * (fine - 0.5); float st = vn(vec2(p.x * 1.3, p.y * 0.08)); alb *= 1.0 - 0.10 * smoothstep(0.62, 0.95, st) * step(abs(fn.y), 0.5); }
#elif M == 4      // clay tiles
  { float r = floor(p.y / 0.17), x = p.x / 0.17 + 0.5 * mod(r, 2.0); vec2 id = vec2(floor(x), r); float fd = 1.0 - smoothstep(0.025, 0.095, px), fy = fract(p.y / 0.17), t = h1(id); alb *= mix(vec3(1.0), mix(vec3(0.72, 0.68, 0.68), vec3(1.25, 1.14, 1.05), t), 0.75 * fd); alb *= 0.86 + 0.3 * fbm(p * 0.35 + 2.0); alb *= 1.0 - fd * (0.5 * (1.0 - smoothstep(0.0, 0.16, fy)) + 0.3 * joint(x, 0.08, fw.x / 0.17)); alb = mix(alb, vec3(0.13, 0.13, 0.09), 0.22 * smoothstep(0.55, 0.8, fbm(p * 0.8))); bump.y = -0.12 * fd; }
#elif M == 5      // slate
  { float r = floor(p.y / 0.2), x = p.x / 0.28 + 0.5 * mod(r, 2.0); vec2 id = vec2(floor(x), r); float fd = 1.0 - smoothstep(0.03, 0.11, px); alb *= 1.0 + fd * 0.4 * (h1(id) - 0.5) + 0.2 * (big - 0.5); alb *= 1.0 - fd * (0.45 * (1.0 - smoothstep(0.0, 0.12, fract(p.y / 0.2))) + 0.25 * joint(x, 0.05, fw.x / 0.28)); gloss = max(gloss, 0.35); }
#elif M == 6      // copper, standing seams
  { float j = joint(p.x / 0.6, 0.06, fw.x / 0.6); alb *= 0.9 + 0.3 * (vn(vec2(p.x * 2.0, p.y * 0.25)) - 0.5) + 0.25 * (big - 0.5) + 0.1 * h1(vec2(floor(p.x / 0.6), floor(p.y / 2.1))); alb *= 1.0 - 0.35 * j; bump.x = 0.5 * j; gloss = max(gloss, 0.4); }
#elif M == 7      // planks
  { float x = p.x / 0.18; float id = floor(x), fd = 1.0 - smoothstep(0.03, 0.1, px); alb *= mix(1.0, 0.8 + 0.4 * h1(vec2(id, 2.0)), fd); alb *= 0.9 + 0.22 * vn(vec2(p.x * 38.0, p.y * 1.3 + id * 7.0)) * fd + 0.1 * (big - 0.5); alb *= 1.0 - 0.6 * fd * joint(x, 0.07, fw.x / 0.18); }
#elif M == 8      // shingles
  { float r = floor(p.y / 0.13), x = p.x / 0.09 + h1(vec2(r, 5.0)) * 7.0; vec2 id = vec2(floor(x), r); float fd = 1.0 - smoothstep(0.015, 0.06, px); alb *= 1.0 + fd * 0.5 * (h1(id) - 0.5) + 0.25 * (big - 0.5); alb *= 1.0 - fd * (0.45 * (1.0 - smoothstep(0.0, 0.2, fract(p.y / 0.13))) + 0.25 * joint(x, 0.1, fw.x / 0.09)); }
#elif M == 9      // concrete
  { float j = max(joint(p.x / 2.5, 0.008, fw.x / 2.5), joint(p.y / 1.25, 0.016, fw.y / 1.25)); alb *= 0.94 + 0.16 * (big - 0.5) + 0.08 * (fine - 0.5) + 0.05 * h1(floor(p / vec2(2.5, 1.25))); alb *= 1.0 - 0.3 * j; alb *= 1.0 - 0.16 * smoothstep(0.6, 0.9, vn(vec2(p.x * 1.1, p.y * 0.06))) * step(abs(fn.y), 0.5); }
#elif M == 10     // metal
  mir = 0.55; gloss = max(gloss, 0.5); alb *= 0.96 + 0.08 * h1(floor(p / 1.5));
#elif M == 11     // gilt
  mir = 0.8; gloss = 0.75;
#elif M == 12     // glass
  { mir = 1.0; gloss = 0.97; vec2 id = floor(p / vec2(0.32, 0.42)); float fd = 1.0 - smoothstep(0.04, 0.2, px); bump = (vec2(h1(id), h1(id + 9.0)) - 0.5) * 0.03 * fd; float j = max(joint(p.x / 0.32, 0.05, fw.x / 0.32), joint(p.y / 0.42, 0.04, fw.y / 0.42)); if (vP.y > 0.01) alb = mix(alb, alb * 0.4 + 0.012, j * 0.7 * fd); }
#elif M == 13     // grass
  alb *= 0.8 + 0.4 * fbm(vO.xz * 0.9); alb *= 0.85 + 0.3 * fine;
#elif M == 14     // paving
  { vec2 q = p / 0.5; q.x += 0.5 * mod(floor(q.y), 2.0); float fd = 1.0 - smoothstep(0.08, 0.3, px); alb *= 1.0 + fd * 0.25 * (h1(floor(q)) - 0.5) + 0.15 * (big - 0.5); alb *= 1.0 - fd * 0.4 * max(joint(q.x, 0.05, fw.x / 0.5), joint(q.y, 0.05, fw.y / 0.5)); }
#elif M == 15     // decal
  { vec4 t = texture2D(uDecal, vP); if (t.a < 0.5) discard; alb = pow(t.rgb, vec3(2.2)); gloss = 0.25; }
#elif M == 16     // living rock: runs through the whole body, not facet by facet; takes only a hint of the given colour
  { vec3 w = vO + 1.6 * (vec3(vn3(vO * 0.31), vn3(vO * 0.31 + 11.0), vn3(vO * 0.31 + 23.0)) - 0.5), q = vec3(w.x + 0.3 * w.y, 0.42 * w.y - 0.2 * w.x, w.z - 0.2 * w.y); float pw = length(fwidth(vO)), f1 = 1.0 - smoothstep(0.08, 0.35, pw), f2 = 1.0 - smoothstep(0.3, 1.2, pw);
    float a = vn3(q * 0.2), b = 1.0 - abs(2.0 * vn3(q * 0.75 + 3.0) - 1.0), c = mix(0.5, 1.0 - abs(2.0 * vn3(q * 2.3 + 7.0) - 1.0), f2), d = mix(0.5, vn3(q * 7.0) * 0.6 + vn3(q * 17.0) * 0.4, f1), h = 0.5 * b * b + 0.28 * c * c + 0.12 * d; vec3 hue = alb / max(0.02, dot(alb, vec3(0.2126, 0.7152, 0.0722)));
    alb = mix(vec3(0.15, 0.137, 0.124), vec3(0.34, 0.315, 0.285), smoothstep(0.2, 0.95, 0.35 * a + 0.35 * b + 0.3 * c)) * mix(vec3(1.0), hue, 0.3) * (0.72 + 0.56 * d);
    vec3 px3 = dFdx(vR), py3 = dFdy(vR), r1 = cross(py3, n), r2 = cross(n, px3); float dt = dot(px3, r1); h = 0.25 * b * b * (1.0 - smoothstep(0.06, 0.22, pw)) + 0.14 * c * c * (1.0 - smoothstep(0.02, 0.07, pw)) + 0.06 * d * (1.0 - smoothstep(0.005, 0.02, pw));   /* relief only where a bump spans many pixels: finer ones turn into 2 x 2 squares */ vec3 nb = abs(dt) * n - sign(dt) * (dFdx(h) * r1 + dFdy(h) * r2); n = normalize(mix(n, normalize(nb + 1e-9 * n), 0.8 * (1.0 - smoothstep(0.3, 1.0, pw)))); gloss = 0.12; }
#else
  alb *= 0.97 + 0.12 * (big - 0.5) + 0.08 * (fine - 0.5);
#endif
  if (mir < 0.7) alb = mix(vec3(dot(alb, vec3(0.2126, 0.7152, 0.0722))), alb, 0.8) * 0.88;   // the grade of the game adds contrast and warmth
  if (mir < 0.7) alb /= 1.0 + 1.1 * max(0.0, dot(alb, vec3(0.2126, 0.7152, 0.0722)) - 0.36);   // even fresh lime wash is not white paper: keeps form in full sun
  n = normalize(n + uRot * (tu * bump.x + tv * bump.y));
  float sh = selfSh() * terrainLightCoarse(wp).r; vec3 L = reliefLight(n, sh, ao), col;
  vec3 R = reflect(-V, n); float F0 = M == 12 ? 0.05 : 0.6, F = F0 + (1.0 - F0) * pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 5.0);
  if (mir > 0.0) {
    vec3 gnd = vec3(0.17, 0.19, 0.13) * (0.4 + 0.6 * uSunDir.y), env = mix(gnd, skyColor(R), smoothstep(-0.06, 0.1, R.y)) * mix(0.5, 1.0, ao); float sp = pow(max(dot(R, uSunDir), 0.0), mix(20.0, 900.0, gloss * gloss)) * mix(1.0, 12.0, gloss * gloss) * sh;
    col = M == 12 ? alb * L * 0.6 + env * F + uSunCol * sp * F : mix(alb * L, alb * env * 1.6, mir) + alb * uSunCol * sp * 0.35;
  } else col = alb * L + sheen(n, V, gloss, spec * ao, sh) * 0.6;
  gl_FragColor = vec4(aerial(col, wp, uCamPos), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
async function read(url) {
  const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status); const b = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), dv = new DataView(b), n = dv.getUint32(4, true); return [JSON.parse(new TextDecoder().decode(new Uint8Array(b, 8, n))), b, 8 + n];
}
const depthMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false });
const NEAR = 130;   // the finest model only close by: from further away its fine detail looks foreign among the plain houses
const GAIN = { grossmuenster: 1.4, basel_muenster: 1.1, landwasser: 1.1, eth_zuerich: 1.9 };   // stone that came out too dark beside the houses
export class Landmark {
  /** toLocal(E, N) -> [x, z] of the game world; the group itself stays at the origin, positions are camera-relative */
  static async load(url, toLocal = (E, N) => [0, 0]) {
    const [J, b, o] = await read(url), L = new Landmark(); L.J = J; const [x, z] = toLocal(J.E, J.N); L.pos = new THREE.Vector3(x, toLocal.length ? J.y : 0, z); L.group = new THREE.Group(); L.group.name = 'landmark_' + J.id; L.group.position.copy(L.pos); L.group.rotation.y = J.yaw; L.group.updateMatrixWorld();
    const un = L.un = { ...U, uOff: { value: new THREE.Vector3() }, uRot: { value: new THREE.Matrix3().setFromMatrix4(L.group.matrixWorld) }, uSelf: { value: null }, uSelfM: { value: new THREE.Matrix4() }, uSelfOn: { value: 0 }, uSelfN: { value: Math.max(0.06, J.r / 1024 * 1.8) },   /* off the wall by nearly two shadow pixels: no stripes on big sites */
       uDecal: { value: null }, uGain: { value: GAIN[J.id] || 1 } };
    if (J.decal) { const t = un.uDecal.value = await new THREE.TextureLoader().loadAsync(new URL(J.decal + new URL(url, location.href).search, new URL(url, location.href)).href); t.colorSpace = THREE.NoColorSpace; t.flipY = false; t.anisotropy = 8; }
    const mats = {}; L.lods = J.lods.map((lod, li) => { const g = new THREE.Group(); g.visible = li === 0; for (const m of lod) {
      const p = new Int16Array(b, o + m.p, m.n * 3), P = new Float32Array(m.n * 3), n = new Int8Array(b, o + m.nor, m.n * 3), N = new Int8Array(m.n * 4), u = new Uint16Array(b.slice(o + m.u, o + m.u + m.n * 4)), W = new Uint16Array(m.n * 2), c = new Uint8Array(b, o + m.col, m.n * 4), C = new Uint8Array(m.n * 4);
      for (let i = 0; i < m.n; i++) { for (let k = 0; k < 3; k++) { P[3 * i + k] = p[k * m.n + i] / 32767 * m.s + m.c[k]; N[4 * i + k] = n[k * m.n + i]; } W[2 * i] = u[i]; W[2 * i + 1] = u[m.n + i]; for (let k = 0; k < 4; k++) C[4 * i + k] = c[k * m.n + i]; }
      const G = new THREE.BufferGeometry(), I = new Uint32Array(b.slice(o + m.i, o + m.i + m.t * 4)); G.setAttribute('position', new THREE.BufferAttribute(P, 3)); G.setAttribute('normal', new THREE.BufferAttribute(N, 4, true)); G.setAttribute('aP', new THREE.BufferAttribute(W, 2, true)); G.setAttribute('aC', new THREE.BufferAttribute(C, 4, true)); G.setIndex(new THREE.BufferAttribute(m.n < 65536 ? Uint16Array.from(I) : I, 1));
      const mat = mats[m.mat] ||= new THREE.ShaderMaterial({ defines: { M: MATS.indexOf(m.mat) }, uniforms: un, vertexShader: VERT, fragmentShader: FRAG, side: m.mat === 'decal' ? THREE.DoubleSide : THREE.FrontSide }); const me = new THREE.Mesh(G, mat); me.name = m.mat; g.add(me);
    } L.group.add(g); return g; });
    return L;
  }
  update(camera, renderer, lod = null) {
    const c = camera.position; this.un.uOff.value.subVectors(this.pos, c); const d = Math.max(0, this.un.uOff.value.length() - this.J.r), k = lod ?? (d < Math.min(this.J.dist[0], NEAR) ? 0 : d < this.J.dist[1] ? 1 : 2); this.lods.forEach((g, i) => { g.visible = i === k; });
    this.shade(renderer, k); return k;
  }
  /** own shadow: one depth picture of the level on show (a finer level would throw stains on a coarser one), drawn again only when the sun has moved or the level has changed */
  shade(renderer, k = 0) {
    const s = U.uSunDir.value; if (this.sd && this.sk === k && this.sd.dot(s) > 0.99999) return; this.sk = k; (this.sd ||= new THREE.Vector3()).copy(s);
    // [memory] a big shadow picture only for landmarks one can see it on: beyond 2.2 km one of its pixels is smaller than one of the screen. All of Zurich's together held 0.8 GB
    const z = k === 2 ? 512 : 2048; if (this.rt && this.rt.width !== z) { this.rt.depthTexture.dispose(); this.rt.dispose(); this.rt = null; }
    const R = this.J.r, q = this.rt ||= (() => { const t = new THREE.WebGLRenderTarget(z, z, { format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); t.depthTexture = new THREE.DepthTexture(z, z, THREE.UnsignedIntType); return t; })();
    this.un.uSelfN.value = Math.max(0.06, R / 1024 * 1.8) * 2048 / z;
    const l = s.clone().applyMatrix3(new THREE.Matrix3().copy(this.un.uRot.value).transpose()), cam = new THREE.OrthographicCamera(-R, R, R, -R, 0, 4 * R); cam.position.copy(l).multiplyScalar(2 * R); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
    const sc = new THREE.Scene(), ov = renderer.getRenderTarget(), ac = renderer.autoClear; sc.overrideMaterial = depthMat; for (const m of this.lods[k].children) if (m.name !== 'grass') sc.add(new THREE.Mesh(m.geometry));
    renderer.setRenderTarget(q); renderer.autoClear = true; renderer.clear(); renderer.render(sc, cam); renderer.setRenderTarget(ov); renderer.autoClear = ac;
    this.un.uSelf.value = q.depthTexture; this.un.uSelfM.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.un.uSelfOn.value = 1;
  }
  /** solid test on a 2 m grid built once from the middle level: is any wall or roof within about r metres of p? */
  hit(p, r) {
    if (!this.grid) { const G = this.grid = new Map(), a = new THREE.Vector3(), b = a.clone(), c = a.clone(), q = a.clone(); for (const m of this.lods[1].children) { const P = m.geometry.attributes.position, I = m.geometry.index.array; for (let t = 0; t < I.length; t += 3) { a.fromBufferAttribute(P, I[t]); b.fromBufferAttribute(P, I[t + 1]); c.fromBufferAttribute(P, I[t + 2]); const n = Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / 1.5) || 1; for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) { q.copy(a).multiplyScalar(1 - (i + j) / n).addScaledVector(b, i / n).addScaledVector(c, j / n); G.set(`${Math.floor(q.x / 2)}_${Math.floor(q.y / 2)}_${Math.floor(q.z / 2)}`, 1); } } } }
    const q = this.group.worldToLocal(p.clone()), k = Math.ceil(r / 2); for (let i = -k; i <= k; i++) for (let j = -k; j <= k; j++) for (let l = -k; l <= k; l++) if (this.grid.has(`${Math.floor(q.x / 2) + i}_${Math.floor(q.y / 2) + j}_${Math.floor(q.z / 2) + l}`)) return true; return false;
  }
  /** plan view of the building: highest point per 2 m cell, in world coordinates (trees must not stand in it) */
  plan() {
    const R = Math.ceil(this.J.r) + 4, n = R, H = new Float32Array(n * n).fill(-1e9), x0 = this.pos.x - R, z0 = this.pos.z - R, a = new THREE.Vector3(), b = a.clone(), c = a.clone();
    for (const m of this.lods[1].children) { if (m.name === 'grass' || m.name === 'paving' || m.name === 'rock') continue; const P = m.geometry.attributes.position, I = m.geometry.index.array;
      for (let t = 0; t < I.length; t += 3) {
        a.fromBufferAttribute(P, I[t]).applyMatrix4(this.group.matrixWorld); b.fromBufferAttribute(P, I[t + 1]).applyMatrix4(this.group.matrixWorld); c.fromBufferAttribute(P, I[t + 2]).applyMatrix4(this.group.matrixWorld);
        const k = Math.max(1, Math.ceil(Math.max(Math.hypot(a.x - b.x, a.z - b.z), Math.hypot(b.x - c.x, b.z - c.z), Math.hypot(c.x - a.x, c.z - a.z)) / 1.5));
        for (let i = 0; i <= k; i++) for (let j = 0; j <= k - i; j++) { const u = i / k, v = j / k, w = 1 - u - v, gx = Math.floor((a.x * w + b.x * u + c.x * v - x0) / 2), gz = Math.floor((a.z * w + b.z * u + c.z * v - z0) / 2);
          if (gx < 0 || gz < 0 || gx >= n || gz >= n) continue; const y = a.y * w + b.y * u + c.y * v; if (y > H[gz * n + gx]) H[gz * n + gx] = y; }
      } }
    return { x0, z0, n, size: 2 * n, H };
  }
  dispose() { this.group.removeFromParent(); this.group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); this.rt?.depthTexture.dispose(); this.rt?.dispose(); this.un.uDecal.value?.dispose(); }
}
