// Stylised street furniture for the roads layer, one InstancedMesh per kind (UC Berkeley map style: low-poly, flat colours).
// Placement comes from tools/roads_tile.py (OSM tags + rules); this module only owns the shapes and the instancing.
// Model frame: +x = the way the sign / signal face looks (toward the traffic it addresses), y up.
import * as THREE from 'three';
import { U, CURV_VERT, ATMOS, SHADOW } from './shaders.js?v=c1227d';
import { carGeometries } from '../berkeley/landmarks/streets/vehicles.js';

export const KIND = { SIGNAL: 1, STOP: 2, GIVEWAY: 3, LAMP: 4, BUSSTOP: 5, SHELTER: 6, GUIDEPOST: 7, LEVELX: 8, CAR: 9, BENCH: 10, BOLLARD: 11, DELIN: 13, SNOWPOLE: 14,
  // [roads r5] street kit v2 (tools/roads_kit.py): instanced codes; 16 / 29-32 are runtime-text signs (textatlas.js, s-file 'ts')
  SIGN: 15, POSTBOX: 21, BIN: 22, HYDRANT: 27, ROBIDOG: 28, SHELTER_RED: 33, VOTE: 34, LITTER: 35 };
const LAMPS = ['lamp_led', 'lamp_village', 'lamp_box', 'lamp_wood', 'lamp_conc'];
const HIKEYELLOW = (() => { const c = new THREE.Color(0xf2c200); return [c.r, c.g, c.b]; })();   // linear
// [bush] Fable art 9: props too clean and too saturated. Street paint and props: 12 % toward grey and 10 % toward a
// road-grime colour (linear). Not on light sources, signal lenses, reflectors, mirrors and glass (they must stay crisp);
// printed sign faces come from the atlas and are not touched here. ?propwear=0 = clean.
const PROP_WEAR = new URLSearchParams(location.search).get('propwear') !== '0';
const GRIME = [0.16, 0.145, 0.12];
function weatherCol(c, slot = '') {
  if (!PROP_WEAR || /glow|signal|reflector|mirror|glass|water|lamp/.test(slot)) return c;
  const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return c.map((v, i) => { const d = v + (l - v) * 0.12; return d + (GRIME[i] * (0.6 + 0.8 * l) - d) * 0.1; });
}
const EVENTS = { vote: /[?&]vote=1\b/.test(location.search) };   // living-world events toggle these (window.streetEvents)
if (typeof window !== 'undefined') window.streetEvents = EVENTS;

// ---------------------------------------------------------------- tiny geometry accumulator (colour + tint flag per vertex)
class Acc {
  constructor() { this.p = []; this.c = []; this.t = []; }
  tri(a, b, c, col, tint = 0) { this.p.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) { this.c.push(...col); this.t.push(tint); } }
  quad(a, b, c, d, col, tint) { this.tri(a, b, c, col, tint); this.tri(a, c, d, col, tint); }
  // axis-aligned box (x0..x1, y0..y1, z0..z1), all 6 faces wound outward
  box(x0, x1, y0, y1, z0, z1, col, { bottom = false, tint = 0 } = {}) {
    const v = (x, y, z) => [x, y, z];
    this.quad(v(x1, y0, z0), v(x1, y1, z0), v(x1, y1, z1), v(x1, y0, z1), col, tint);   // +x
    this.quad(v(x0, y0, z1), v(x0, y1, z1), v(x0, y1, z0), v(x0, y0, z0), col, tint);   // -x
    this.quad(v(x0, y0, z0), v(x0, y1, z0), v(x1, y1, z0), v(x1, y0, z0), col, tint);   // -z
    this.quad(v(x1, y0, z1), v(x1, y1, z1), v(x0, y1, z1), v(x0, y0, z1), col, tint);   // +z
    this.quad(v(x0, y1, z0), v(x0, y1, z1), v(x1, y1, z1), v(x1, y1, z0), col, tint);   // top
    if (bottom) this.quad(v(x0, y0, z0), v(x1, y0, z0), v(x1, y0, z1), v(x0, y0, z1), col, tint);
  }
  // vertical pole of square section
  pole(x, z, r, y0, y1, col) { this.box(x - r, x + r, y0, y1, z - r, z + r, col); }
  // flat polygon in the plane x = x0 facing +x (pts are [z, y])
  plate(x0, pts, col) {
    for (let i = 1; i < pts.length - 1; i++) this.tri([x0, pts[0][1], pts[0][0]], [x0, pts[i][1], pts[i][0]], [x0, pts[i + 1][1], pts[i + 1][0]], col);
  }
  plateBack(x0, pts, col) {
    for (let i = 1; i < pts.length - 1; i++) this.tri([x0, pts[0][1], pts[0][0]], [x0, pts[i + 1][1], pts[i + 1][0]], [x0, pts[i][1], pts[i][0]], col);
  }
  merge(g, col, tint) {   // append a three geometry (non-indexed or indexed)
    const ng = g.index ? g.toNonIndexed() : g, p = ng.attributes.position.array, c = ng.attributes.color?.array;
    for (let i = 0; i < p.length / 3; i++) {
      this.p.push(p[3 * i], p[3 * i + 1], p[3 * i + 2]);
      if (c) { this.c.push(c[3 * i], c[3 * i + 1], c[3 * i + 2]); this.t.push(0); } else { this.c.push(...col); this.t.push(tint); }
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c.map((v) => Math.pow(v, 2.2)), 3));   // sRGB -> linear
    g.setAttribute('aTint', new THREE.Float32BufferAttribute(this.t, 1));
    const n = this.t.length;
    g.setAttribute('aAO', new THREE.Float32BufferAttribute(new Float32Array(n).fill(1), 1));
    g.setAttribute('aUV', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
    g.setAttribute('aFace', new THREE.Float32BufferAttribute(new Float32Array(n), 1));
    g.computeVertexNormals(); g.computeBoundingSphere();
    return g;
  }
}

const GREY = [0.55, 0.56, 0.57], DARK = [0.16, 0.17, 0.18], WHITE = [0.93, 0.93, 0.91], RED = [0.78, 0.08, 0.07], AMBER = [1.0, 0.62, 0.05],
  GREEN = [0.10, 0.85, 0.35], YELLOW = [0.98, 0.80, 0.10], GLASS = [0.55, 0.66, 0.72], WOOD = [0.52, 0.36, 0.22], LAMPGLOW = [1.0, 0.93, 0.72];
const octagon = (r, cz, cy) => Array.from({ length: 8 }, (_, i) => { const a = Math.PI / 8 + i * Math.PI / 4; return [cz + r * Math.cos(a), cy + r * Math.sin(a)]; });

function signal() {
  const A = new Acc();
  A.pole(0, 0, 0.06, 0, 3.4, GREY);
  A.box(-0.16, 0.12, 2.2, 3.15, -0.17, 0.17, DARK);
  [[RED, 2.98], [AMBER, 2.68], [GREEN, 2.38]].forEach(([c, y]) => A.plate(0.125, octagon(0.11, 0, y), c));
  A.box(-0.04, 0.04, 2.15, 2.25, -0.22, 0.22, DARK);   // little backplate strip
  return A.geometry();
}
function stopSign() {
  const A = new Acc();
  A.pole(0, 0, 0.035, 0, 2.3, GREY);
  A.plate(0.045, octagon(0.42, 0, 2.05), WHITE); A.plate(0.05, octagon(0.38, 0, 2.05), RED);
  A.plate(0.055, [[-0.24, 1.99], [0.24, 1.99], [0.24, 2.11], [-0.24, 2.11]], WHITE);   // "STOP" as a white bar
  A.plateBack(0.04, octagon(0.42, 0, 2.05), GREY);
  return A.geometry();
}
function giveWay() {
  const A = new Acc();
  A.pole(0, 0, 0.035, 0, 2.2, GREY);
  const tri = (r, cy) => [[0, cy - r], [r * 0.866, cy + r * 0.5], [-r * 0.866, cy + r * 0.5]];
  A.plate(0.045, tri(0.52, 2.0), RED); A.plate(0.05, tri(0.36, 2.03), WHITE);
  A.plateBack(0.04, tri(0.52, 2.0), GREY);
  return A.geometry();
}
function lamp() {
  const A = new Acc(), c = [0.30, 0.33, 0.33];
  A.pole(0, 0, 0.07, 0, 6.0, c);
  A.box(0, 1.3, 5.9, 6.0, -0.04, 0.04, c);
  A.box(1.0, 1.6, 5.82, 5.98, -0.17, 0.17, c);
  A.quad([1.0, 5.815, -0.15], [1.6, 5.815, -0.15], [1.6, 5.815, 0.15], [1.0, 5.815, 0.15], LAMPGLOW);
  return A.geometry();
}
function busStop() {
  const A = new Acc();
  A.pole(0, 0, 0.04, 0, 2.6, GREY);
  // Swiss / PostAuto stop: plain yellow plate (the stop name is added per stop by setStops), timetable box below.
  // No ground marking: Swiss bus stops are not painted on the road.
  A.box(-0.03, 0.03, 2.05, 2.55, -0.28, 0.28, YELLOW);
  A.box(-0.035, 0.035, 2.12, 2.30, -0.10, 0.10, [0.08, 0.08, 0.09]);    // simple dark emblem (generic, no logo artwork)
  A.box(-0.03, 0.03, 1.55, 1.95, -0.22, 0.22, WHITE);                 // timetable
  return A.geometry();
}
function shelter() {
  const A = new Acc();
  for (const z of [-1.5, 1.5]) for (const x of [-0.7, 0.7]) A.pole(x, z, 0.04, 0, 2.3, DARK);
  A.box(-0.85, 0.85, 2.3, 2.42, -1.65, 1.65, [0.36, 0.38, 0.40]);
  A.box(-0.72, -0.68, 0.15, 2.3, -1.5, 1.5, GLASS);                    // back glass
  A.box(-0.7, 0.6, 0.15, 2.3, -1.52, -1.48, GLASS);                    // side
  A.box(-0.55, -0.2, 0.42, 0.48, -1.2, 1.2, WOOD);                     // bench
  return A.geometry();
}
function guidepost(variant) {
  // Swiss hiking signpost: silver pole, yellow arrow plates pointing in 2-4 directions
  const A = new Acc();
  A.pole(0, 0, 0.04, 0, 2.5, [0.70, 0.71, 0.72]);
  const n = 2 + (variant % 3);
  for (let k = 0; k < n; k++) {
    const y = 2.35 - k * 0.17, ang = (k * 2.39 + variant * 0.7) % (2 * Math.PI), c = Math.cos(ang), s = Math.sin(ang);
    // arrow plate 0.46 long, 0.13 tall, pointing along ang (in the xz plane), attached at the pole, both faces
    const L = 0.46, x1 = c * L, z1 = s * L, nx = -s * 0.02, nz = c * 0.02;
    A.quad([nx, y - 0.065, nz], [x1 + nx, y - 0.065, z1 + nz], [x1 + nx, y + 0.065, z1 + nz], [nx, y + 0.065, nz], YELLOW);
    A.quad([-nx, y + 0.065, -nz], [x1 - nx, y + 0.065, z1 - nz], [x1 - nx, y - 0.065, z1 - nz], [-nx, y - 0.065, -nz], YELLOW);
  }
  if (variant & 4) A.box(-0.03, 0.03, 1.7, 1.86, -0.12, 0.12, WHITE);   // location plate
  return A.geometry();
}
function levelCrossing() {
  const A = new Acc();
  A.pole(0, 0, 0.05, 0, 2.6, GREY);
  for (const s of [1, -1]) {
    const a = s * Math.PI / 4, c = Math.cos(a), sn = Math.sin(a), L = 0.6, h = 0.06;
    const P = (u, v) => [0.07, 2.25 + u * sn + v * c, u * c - v * sn];
    A.quad(P(-L, -h), P(-L, h), P(L, h), P(L, -h), WHITE);
    A.quad(P(-L * 0.5, -h * 0.6), P(-L * 0.5, h * 0.6), P(L * 0.5, h * 0.6), P(L * 0.5, -h * 0.6), RED);
  }
  return A.geometry();
}
function bench(back) {
  const A = new Acc();
  A.box(-0.25, 0.25, 0.41, 0.46, -0.9, 0.9, WOOD);
  if (back) A.box(-0.28, -0.24, 0.46, 0.86, -0.87, 0.87, WOOD);
  for (const z of [-0.8, 0.8]) A.box(-0.22, 0.22, 0, 0.41, z - 0.03, z + 0.03, DARK);
  return A.geometry();
}
function edgePost(snow) { const A = new Acc(); if (snow) { A.box(-0.02, 0.02, 0, 2.5, -0.02, 0.02, [0.86, 0.42, 0.12]); return A.geometry(); }
  A.box(-0.06, 0.06, 0, 1.0, -0.06, 0.06, WHITE); A.box(-0.062, 0.062, 0.62, 0.86, -0.062, 0.062, [0.12, 0.12, 0.12]); return A.geometry(); }
function bollard() { const A = new Acc(); A.box(-0.08, 0.08, 0, 0.9, -0.08, 0.08, [0.45, 0.46, 0.47]); A.box(-0.085, 0.085, 0.7, 0.78, -0.085, 0.085, WHITE); return A.geometry(); }
function car(type) {
  const g = carGeometries(type), A = new Acc();
  A.merge(g.body, [1, 1, 1], 1); A.merge(g.dark, DARK, 0);
  return A.geometry();
}
const CAR_TYPES = ['hatch', 'sedan', 'suv', 'van', 'hatch'];
// Swiss car-park colours: lots of grey, black, white and silver, a few colours
export const CAR_COLOURS = [0xe9e9e6, 0x1c1d20, 0x6e7276, 0xb4b8bb, 0xe9e9e6, 0x2a2c30, 0x8d9296, 0x1f3555, 0x7c1b1b, 0xc8ccd0, 0x3b4a3a, 0x4a5c74, 0xd8d3c4, 0x101114, 0x9aa0a4, 0x1d4f8a];

const VERT = /* glsl */`
${CURV_VERT}
uniform float uTime; attribute float aTint;
attribute float aAO, aFace;     // Blender street kit: baked AO, 1 = sign face (atlas)
attribute vec2 aUV;
varying vec3 vW, vN, vC;
varying float vAO, vFace;
varying vec2 vUV;
void main() {
  vAO = aAO; vFace = aFace; vUV = aUV;
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vW = wp.xyz; vN = normalize(mat3(modelMatrix * instanceMatrix) * normal);
  vC = mix(color, instanceColor, aTint);
  if (aFace > 1.5) {   // traffic light: one lamp at a time; the two directions of a junction take turns
    vec2 ax = instanceMatrix[0].xz, c = floor(instanceMatrix[3].xz / 70.0); float t = fract(uTime / 56.0 + 0.37 * fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453) + (abs(ax.x) > abs(ax.y) ? 0.5 : 0.0));
    float on = t < 0.52 ? 4.0 : t < 0.575 ? 3.0 : 2.0; bool lit = abs(aFace - on) < 0.5; vC *= lit ? 1.0 : 0.09; vFace = lit ? 2.0 : 0.0;
  }
  gl_Position = projectionMatrix * eyeOf(curved(wp));
}`;
const FRAG = /* glsl */`
uniform vec3 uCamPos;
uniform sampler2D uAtlas;
varying vec3 vW, vN, vC;
varying float vAO, vFace;
varying vec2 vUV;
${ATMOS}
${SHADOW}
void main() {
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
  float sh = terrainShadow(vW, vec3(0.0, 1.0, 0.0));
  float lit = max(dot(n, uSunDir), 0.0) * 0.8 + 0.2;
  vec3 base = vFace > 0.5 && vFace < 1.5 ? texture2D(uAtlas, vUV).rgb : vC;
  float ao = clamp(vAO, 0.0, 1.0);   // STYLE.md: AO on the ambient term, never the sun below 0.75
  vec3 col = base * (uSunCol * LSUN * lit * sh * 0.85 * mix(0.75, 1.0, ao) + uAmbient * LSKY * (0.75 + 0.25 * n.y) * ao);   // [light] LSUN / LSKY palette
  if (vFace > 1.5) col = vC * 2.2;   // a lit lamp
  col = aerial(col, vW, uCamPos);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// [roads r5] the same look for merged, non-instanced kit meshes (textatlas.js per-tile sign meshes): uAtlas = the tile's
// runtime text atlas; vertices with aFace 1 sample it, aFace 2 (a face polygon without a runtime face) stays plain white
const VERT_PLAIN = VERT.replace('modelMatrix * instanceMatrix * vec4', 'modelMatrix * vec4').replace('mat3(modelMatrix * instanceMatrix)', 'mat3(modelMatrix)')
  .replace(/  vC = mix\(color, instanceColor, aTint\);\n  if \(aFace > 1\.5\) \{[^]*?\n  \}\n/, '  vC = aFace > 1.5 ? vec3(0.85) : color;\n').replace('vFace = aFace;', 'vFace = aFace > 1.5 ? 0.0 : aFace;');
export function faceMaterial(tex) {
  return new THREE.ShaderMaterial({ uniforms: { ...U, uAtlas: { value: tex } }, vertexShader: VERT_PLAIN.replace('attribute float aTint;', ''), fragmentShader: FRAG, vertexColors: true, side: THREE.DoubleSide });
}

// ---------------------------------------------------------------- Blender street kit (data/kit/street, STREET_CONTRACT.md)
// Point parts share this module's frame (+x = face, y up; glTF coords used as is), so a kit geometry replaces a placeholder
// 1:1 under the same instance matrix. Colours: palette slot per glTF material (linear), sign faces from the atlas, AO.
async function readGLBFull(url) {
  const buf = await (await fetch(url)).arrayBuffer(), dv = new DataView(buf);
  const jl = dv.getUint32(12, true), J = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl))), bin = 20 + jl + 8;
  const acc = (i) => {
    const A = J.accessors[i], V = J.bufferViews[A.bufferView], off = bin + (V.byteOffset || 0) + (A.byteOffset || 0);
    const nc = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[A.type], sz = { 5126: 4, 5125: 4, 5123: 2, 5121: 1 }[A.componentType], step = V.byteStride || sz * nc;
    const out = new Float32Array(A.count * nc);
    for (let k = 0; k < A.count; k++) for (let c = 0; c < nc; c++) {
      const o = off + k * step + c * sz;
      let v = A.componentType === 5126 ? dv.getFloat32(o, true) : A.componentType === 5125 ? dv.getUint32(o, true) : A.componentType === 5123 ? dv.getUint16(o, true) : dv.getUint8(o);
      if (A.normalized) v /= A.componentType === 5123 ? 65535 : 255;
      out[k * nc + c] = v;
    }
    return { a: out, nc };
  };
  const res = new Map();
  for (const n of J.nodes) {
    if (n.mesh == null) continue;
    res.set(n.name, J.meshes[n.mesh].primitives.map((pr) => ({
      P: acc(pr.attributes.POSITION).a, N: pr.attributes.NORMAL != null ? acc(pr.attributes.NORMAL).a : null,
      T: pr.attributes.TEXCOORD_0 != null ? acc(pr.attributes.TEXCOORD_0).a : null, C: pr.attributes.COLOR_0 != null ? acc(pr.attributes.COLOR_0) : null,
      I: pr.indices != null ? acc(pr.indices).a : null, mat: pr.material != null ? J.materials[pr.material].name : 'galv' })));
  }
  return res;
}
async function loadStreetKit(base) {
  const spec = await (await fetch(base + 'kit.json')).json();
  const G = await readGLBFull(base + spec.files.combined.replace('{n}', 0));
  const atlas = await new THREE.TextureLoader().loadAsync(base + 'tex/signs_atlas.png?v=2');   // [roads r6] ?v: Robidog pictogram redrawn
  atlas.flipY = false; atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = 4; atlas.needsUpdate = true;
  const col = {};
  for (const [m, d] of Object.entries(spec.materials)) { const c = new THREE.Color(spec.palette[d.slot] || '#808080'); col[m] = weatherCol([c.r, c.g, c.b], d.slot); }   // Color() converts sRGB hex -> linear; [bush] weathered
  return { spec, G, atlas, col };
}
// parts of one placed item: [part, dy, yaw, dx]  (dy = height of the part origin above the item origin, dx along the face)
// kit.json may override per code: spec.codes = { "<code>": [[part, dy, yaw, dx], ...] } or { "<code>:<variant>": ... }
function kitRecipe(kind, variant, spec, extra = 0) {
  const C = spec && spec.codes;
  if (C && (C[`${kind}:${variant}`] || C[kind])) return C[`${kind}:${variant}`] || C[kind];
  switch (kind) {
    // [roads r5] v2 codes. SIGN: variant = index of the sign_* parts in kit.json order (roads_kit.sign_index); extra bit 0 =
    // ausserorts (plate centre 1.8 m on a 2.3 m post, else 2.3 m on 2.9 m)
    case KIND.SIGN: {
      const names = Object.keys(spec.parts).filter((n) => n.startsWith('sign_') && n !== 'sign_post'), nm = names[variant];
      if (!nm) return null;
      return extra & 1 ? [['sign_post', 0, 0, 0, { H: 2.3 }], [nm, 1.8, 0]] : [['sign_post', 0, 0], [nm, 2.3, 0]];
    }
    case KIND.HYDRANT: return [[['hydrant_classic', 'hydrant_dark', 'hydrant_blue'][variant % 3], 0, 0]];
    case KIND.ROBIDOG: return [['robidog', 0, 0]];
    case KIND.BIN: return [[['bin_steel', 'bin_steel_slim', 'bin'][variant % 3], 0, 0]];
    case KIND.POSTBOX: return [[variant & 1 ? 'letterbox_tall' : 'letterbox', 0, 0]];
    case KIND.SHELTER_RED: return [['shelter_red', 0, 0]];
    case KIND.VOTE: return [['vote_sign', 0, 0]];
    case KIND.LITTER: return [['litter_sign', 0, 0]];
    case KIND.DELIN: return variant & 1 ? [['delineator', 0, 0, 0], ['snow_pole', 0, 0, -0.15]] : [['delineator', 0, 0, 0]];
    case KIND.SNOWPOLE: return [['snow_pole', 0, 0, 0]];
    case KIND.SIGNAL: return [[variant & 1 ? 'signal_mast' : 'signal_pole', 0, 0]];
    case KIND.STOP: return [['sign_post', 0, 0], ['sign_stop', 2.1, 0]];
    case KIND.GIVEWAY: return [['sign_post', 0, 0], ['sign_giveway', 2.2, 0]];
    case KIND.LAMP: return [[LAMPS[variant] || 'lamp_led', 0, 0]];
    case KIND.BUSSTOP: return [[variant & 1 ? 'bus_stop_blue' : 'bus_stop', 0, 0]];
    case KIND.SHELTER: return [['shelter_glass', 0, 0]];
    case KIND.GUIDEPOST: {
      const n = Math.max(1, Math.min(6, (variant & 7) || 2)), r = [['hike_post', 0, 0]];
      for (let k = 0; k < n; k++) r.push(['hike_arrow', 2.43 - k * 0.17, (k % 2 ? Math.PI : 0) + Math.floor(k / 2) * 0.9]);
      return r;
    }
    case KIND.BENCH: return [[variant & 1 ? 'bench' : 'bench_alp', 0, 0]];
    case KIND.BOLLARD: return [['bollard_steel', 0, 0]];
    default: return null;
  }
}
// [roads r5] per-axis deformation of a kit part (STREET_CONTRACT "Deformation": scale / slice), value P of the axis param
export function axisMap(spec, P) {
  if (!spec || P == null) return (x) => x;
  if (spec.mode === 'scale') return (x) => x * P / spec.default;
  if (spec.mode === 'slice') {
    const d = P - spec.default, [s0, s1] = spec.origin === 'min' ? [0, d] : spec.origin === 'max' ? [-d, 0] : [-d / 2, d / 2];
    return (x) => (x <= spec.lo ? x + s0 : x >= spec.hi ? x + s1 : x + s0 + (s1 - s0) * (x - spec.lo) / (spec.hi - spec.lo));
  }
  return (x) => x;
}
const LENS = { lens_r: 2, lens_y: 3, lens_g: 4 };
function kitGeometry(K, kind, variant, extra = 0) {
  const rec = kitRecipe(kind, variant, K.spec, extra); if (!rec) return null;
  const P = [], N = [], C = [], AO = [], UV = [], F = [];
  for (const [part, dy, yaw, dx = 0, prm = null] of rec) {
    const nodes = [...K.G.keys()].filter((k) => k.startsWith(part + '.'));
    if (!nodes.length) return null;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), ps = K.spec.parts[part] || {};
    const mh = axisMap(ps.h, prm && ps.h && prm[ps.h.param]);
    // [roads r5] hero parts (kit.json edgeLight): COLOR_0 = AO x 0.93 on faces, AO x 1 on bevels: divide the base out
    const EL = K.spec.edgeLight, eb = EL && EL.parts && EL.parts.includes(part) ? 1 / (EL.base || 1) : 1;
    for (const nn of nodes) for (const pr of K.G.get(nn)) {
      // [roads r6, Alain] the timetable faces the street (kit -s, the side the name plate hangs over): turn that node 180 deg
      // about the pole (the kit has it on +s, facing the waiting side)
      const flip = part.startsWith('bus_stop') && nn.endsWith('.timetable') ? -1 : 1;
      // [roads r5] hiking arrows: the atlas cell is greeked (placeholder bars) until destinations are set per post: draw
      // the plate plain hiking yellow instead (Alain: no fake text)
      const blankFace = pr.mat === 'face' && part.startsWith('hike_arrow');
      const cnt = pr.I ? pr.I.length : pr.P.length / 3, face = pr.mat === 'face' && !blankFace, c = blankFace ? HIKEYELLOW : (K.col[pr.mat] || [0.5, 0.5, 0.5]);
      for (let k = 0; k < cnt; k++) {
        const v = pr.I ? pr.I[k] : k, x = flip * pr.P[3 * v], y = mh(pr.P[3 * v + 1]), z = flip * pr.P[3 * v + 2];
        P.push(x * cy + z * sy + dx, y + dy, -x * sy + z * cy);
        if (pr.N) { const nx = flip * pr.N[3 * v], nz = flip * pr.N[3 * v + 2]; N.push(nx * cy + nz * sy, pr.N[3 * v + 1], -nx * sy + nz * cy); } else N.push(0, 1, 0);
        C.push(...c); AO.push(pr.C ? pr.C.a[pr.C.nc * v] * eb : 1); F.push(face ? 1 : LENS[pr.mat] || 0);
        UV.push(pr.T ? pr.T[2 * v] : 0, pr.T ? pr.T[2 * v + 1] : 0);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('aTint', new THREE.Float32BufferAttribute(new Float32Array(AO.length), 1));
  g.setAttribute('aAO', new THREE.Float32BufferAttribute(AO, 1)); g.setAttribute('aUV', new THREE.Float32BufferAttribute(UV, 2)); g.setAttribute('aFace', new THREE.Float32BufferAttribute(F, 1));
  g.computeBoundingSphere();
  return g;
}

export class StreetFurniture {
  constructor(scene) {
    this.group = new THREE.Group(); this.group.name = 'streetFurniture'; scene.add(this.group);
    this.mat = new THREE.ShaderMaterial({ uniforms: { ...U, uAtlas: { value: null } }, vertexShader: VERT, fragmentShader: FRAG, vertexColors: true, side: THREE.DoubleSide });
    this.kit = null;
    if (!/[?&]nokit\b/.test(location.search)) loadStreetKit(new URL('./data/kit/street/', import.meta.url).href).then((K) => {
      this.kit = K; this.mat.uniforms.uAtlas.value = K.atlas;
      for (const [k, mesh] of this.meshes) {                 // swap placeholders for kit geometry where the kit has the part
        const it = mesh.userData.first; if (!it) continue;
        const g = kitGeometry(K, it.kind, it.variant, it.extra);
        if (g) { mesh.geometry = g; this.models.set(k, g); }
      }
      if (this.lastStops) this.setStops(this.lastStops);
    }).catch((e) => console.warn('street kit', e));
    this.models = new Map();   // key -> geometry
    this.meshes = new Map();   // key -> InstancedMesh
    this.count = 0;
  }
  key(kind, variant, extra = 0) {
    if (kind === KIND.CAR) return `car${CAR_TYPES[variant & 7] || 'hatch'}`;
    if (kind === KIND.SIGN) return `k15v${variant}e${extra & 1}`;
    if ([KIND.LAMP, KIND.BUSSTOP, KIND.SIGNAL, KIND.HYDRANT, KIND.BIN, KIND.POSTBOX].includes(kind)) return `k${kind}v${variant}`;
    if (kind === KIND.GUIDEPOST) return `gp${variant & 7}`;
    if (kind === KIND.BENCH) return `bench${variant & 1}`;
    if (kind === KIND.DELIN) return `delin${variant & 1}`;
    return `k${kind}`;
  }
  geometry(key, kind, variant, extra = 0) {
    let g = this.models.get(key);
    if (g) return g;
    if (this.kit && (g = kitGeometry(this.kit, kind, variant, extra))) { this.models.set(key, g); return g; }
    switch (kind) {
      case KIND.SIGNAL: g = signal(); break;
      case KIND.STOP: g = stopSign(); break;
      case KIND.GIVEWAY: g = giveWay(); break;
      case KIND.LAMP: g = lamp(); break;
      case KIND.BUSSTOP: g = busStop(); break;
      case KIND.SHELTER: g = shelter(); break;
      case KIND.GUIDEPOST: g = guidepost(variant & 7); break;
      case KIND.LEVELX: g = levelCrossing(); break;
      case KIND.CAR: g = car(CAR_TYPES[variant & 7] || 'hatch'); break;
      case KIND.BENCH: g = bench(variant & 1); break;
      case KIND.BOLLARD: g = bollard(); break;
      case KIND.DELIN: case KIND.SNOWPOLE: g = edgePost(kind === KIND.SNOWPOLE); break;
      case KIND.SIGN: g = stopSign(); break;
      default: return null;
    }
    this.models.set(key, g); return g;
  }
  // stop name boards on the bus-stop signs: [{ x, y, z, yaw, name }] (world/local coords); one small canvas each, both faces
  setStops(stops) {
    if (this.stopGroup) { for (const m of this.stopGroup.children) { m.material.map.dispose(); m.material.dispose(); } this.group.remove(this.stopGroup); }
    this.stopGroup = new THREE.Group(); this.group.add(this.stopGroup);
    this.lastStops = stops;
    const kit = !!this.kit, geo = kit ? (this.stopGeoK || (this.stopGeoK = new THREE.PlaneGeometry(0.46, 0.12))) : (this.stopGeo || (this.stopGeo = new THREE.PlaneGeometry(0.54, 0.11)));
    for (const st of stops) {
      if (!st.name) continue;
      const cv = document.createElement('canvas'); cv.width = 512; cv.height = 104;
      const g = cv.getContext('2d'); g.fillStyle = '#f2c21b'; g.fillRect(0, 0, 512, 104);
      g.fillStyle = '#111'; let fs = 64; g.font = `bold ${fs}px Arial, Helvetica, sans-serif`;
      while (g.measureText(st.name).width > 490 && fs > 24) { fs -= 4; g.font = `bold ${fs}px Arial, Helvetica, sans-serif`; }
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(st.name, 256, 54);
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      const mat = new THREE.MeshBasicMaterial({ map: tex, color: 0xd8d8d8 });
      for (const side of [1, -1]) {
        const m = new THREE.Mesh(geo, mat);
        const lx = (kit ? 0.018 : 0.036) * side, c = Math.cos(st.yaw), sn = Math.sin(st.yaw);   // kit: attach.name f = +-0.016
        m.position.set(st.x + lx * c, st.y + 2.42, st.z - lx * sn);
        m.rotation.y = st.yaw + (side > 0 ? Math.PI / 2 : -Math.PI / 2);
        this.stopGroup.add(m);
      }
    }
  }
  // items: iterable of { kind, variant, x, y, z, yaw } in world (local) coordinates: x east, y up, z south
  set(items) {
    const by = new Map();
    for (const it of items) {
      if ((it.kind === KIND.DELIN || it.kind === KIND.SNOWPOLE) && window.__tarmac?.(it.x, it.z)) continue;   // no road posts on a runway
      if (it.kind === KIND.VOTE && !EVENTS.vote) continue;     // event-only part (voting Sundays)
      const k = this.key(it.kind, it.variant, it.extra);
      if (!by.has(k)) by.set(k, []);
      by.get(k).push(it);
    }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
    for (const [k, mesh] of this.meshes) if (!by.has(k)) mesh.count = 0;
    this.count = 0;
    for (const [k, list] of by) {
      const first = list[0], geo = this.geometry(k, first.kind, first.variant, first.extra);
      if (!geo) continue;
      let mesh = this.meshes.get(k);
      if (!mesh || mesh.instanceMatrix.count < list.length) {
        if (mesh) { this.group.remove(mesh); mesh.dispose(); }
        const cap = Math.max(64, Math.ceil(list.length * 1.5));
        mesh = new THREE.InstancedMesh(geo, this.mat, cap);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
        mesh.frustumCulled = false; this.meshes.set(k, mesh); this.group.add(mesh);
      }
      mesh.userData.first = { kind: first.kind, variant: first.variant, extra: first.extra };
      list.forEach((it, i) => {
        q.setFromAxisAngle(up, it.yaw); p.set(it.x, it.y, it.z);
        m4.compose(p, q, s); mesh.setMatrixAt(i, m4);
        if (it.kind === KIND.CAR) { col.setHex(CAR_COLOURS[(it.variant >> 3) & 15]); mesh.setColorAt(i, col); }
      });
      mesh.count = list.length; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      this.count += list.length;
    }
  }
}
