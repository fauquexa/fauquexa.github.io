// Grass and fields around every airfield. Three things, all from one 2 m map per field (distance to tarmac, parcels, ditch):
//  - a tint sheet draped on the ground that only multiplies what is there (mowing lanes, parcels, dry and lush patches, bare
//    soil, the gravel shoulder, blade grain), so light, cloud shadow and seams stay the ground's own;
//  - short tufts, clover and dandelions in a 44 m square in front of the camera, placed entirely by the vertex shader;
//  - standing grass along the parcel borders and ditches, some round bales.
import * as THREE from 'three';
import { U as SU, CURV_VERT, ATMOS, SHADOW, RELIEF, parcelHue } from './shaders.js?v=c1227d';
import { PARCEL_COL, parcelState, parcelJit } from './landcover.js?v=18';
import { tileProbe } from './fields.js?v=c1227d';
import { roadsAt } from './meadowlife.js?v=c1227d';

const CELL = 2, PAD = 140;
const hash = (a, b = 0) => { let h = Math.imul((a | 0) ^ 0x27d4eb2d, 374761393) ^ Math.imul((b | 0) + 1013, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const vn = (x, z) => { const i = Math.floor(x), k = Math.floor(z), a = x - i, b = z - k, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b); return (hash(i, k) * (1 - u) + hash(i + 1, k) * u) * (1 - v) + (hash(i, k + 1) * (1 - u) + hash(i + 1, k + 1) * u) * v; };
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ------------------------------------------------------------------ the map of a field
/** R: metres to tarmac x 2 (0 = tarmac), G: unmown, B: hay just cut / dry, A: ditch */
export function fieldMap(f) { if (!f.map) for (const _ of mapJob(f)); return f.map; }
/** the same in small steps, for big airports */
export function* mapJob(f) {
  if (f.map) return f.map;
  const pts = [f.at(0, 0, 0), f.at(f.L, 0, 0)], ends = [f, ...f.parts].map((q) => [q.at(0, 0, 0), q.at(q.L, 0, 0), q.w]);
  const all = [...ends.flatMap(([a, b]) => [[a.x, a.z], [b.x, b.z]]), ...f.taxi.flatMap((t) => t.p), ...f.apron.flat(), ...f.conc.flat()];
  const x0 = Math.floor(Math.min(...all.map((p) => p[0])) - PAD), x1 = Math.max(...all.map((p) => p[0])) + PAD, z0 = Math.floor(Math.min(...all.map((p) => p[1])) - PAD), z1 = Math.max(...all.map((p) => p[1])) + PAD;
  const W = Math.ceil((x1 - x0) / CELL), H = Math.ceil((z1 - z0) / CELL), c = new OffscreenCanvas(W, H), g = c.getContext('2d', { willReadFrequently: true });
  g.scale(1 / CELL, 1 / CELL); g.translate(-x0, -z0); g.lineJoin = g.lineCap = 'round';
  for (const p of [...f.apron, ...f.conc]) { g.beginPath(); p.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q))); g.closePath(); g.fill(); }
  for (const t of f.taxi) { g.lineWidth = t.w; g.beginPath(); t.p.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q))); g.stroke(); }
  g.lineCap = 'butt'; const strip = () => { for (const [a, b, w] of ends) { g.lineWidth = w; g.beginPath(); g.moveTo(a.x, a.z); g.lineTo(b.x, b.z); g.stroke(); } }; if (!f.grass) strip(); yield;
  const d = new Float32Array(W * H); { const px = g.getImageData(0, 0, W, H).data; for (let i = 0; i < W * H; i++) d[i] = px[i * 4 + 3] > 127 ? 0 : 1e4; } yield;
  if (f.grass) { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H); g.restore(); strip(); const px = g.getImageData(0, 0, W, H).data; for (let i = 0; i < W * H; i++) if (px[i * 4 + 3] > 127) d[i] = Math.min(d[i], 14); }   // a grass strip: mown short like the verge of a runway, without gravel
  const relax = (i, j, w) => { if (d[j] + w < d[i]) d[i] = d[j] + w; };
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; relax(i, i - 1, 2); relax(i, i - W, 2); relax(i, i - W - 1, 2.83); relax(i, i - W + 1, 2.83); if (x === W - 2 && y % 60 === 0) yield; }
  for (let y = H - 2; y > 0; y--) for (let x = W - 2; x > 0; x--) { const i = y * W + x; relax(i, i + 1, 2); relax(i, i + W, 2); relax(i, i + W + 1, 2.83); relax(i, i + W - 1, 2.83); if (x === 1 && y % 60 === 0) yield; }
  const data = new Uint8Array(W * H * 4), A = pts[0], ux = f.dir.x, uz = f.dir.z, seed = Math.round(f.L);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, X = x0 + (x + 0.5) * CELL, Z = z0 + (y + 0.5) * CELL, dist = Math.min(127, f.L < 1000 && d[i] > 28 ? 28 + (d[i] - 28) * 3 : d[i]);   /* a small field ends after some 60 m: its mowing does not run over the farmers' land */
    let long = 0, dry = 0, ditch = 0;
    if (dist > 12 && dist < 127) {
      // parcels: strips across the field, 46 m wide, each cut into lots 70-190 m long, their borders not quite straight
      const s = (X - A.x) * ux + (Z - A.z) * uz, w = -(X - A.x) * uz + (Z - A.z) * ux;
      const wr = (w + 2000 + (vn(s / 37, 3.3) - 0.5) * 7) / 46, row = Math.floor(wr), len = 70 + hash(row, seed) * 120, sr = (s + 3000 + hash(row, 7) * len + (vn(w / 23, 9.1) - 0.5) * 6) / len, lot = Math.floor(sr);
      const k = hash(row * 131 + lot, seed), far = ss(19, 27, dist);
      const eRow = Math.min(wr - row, row + 1 - wr) * 46, eLot = Math.min(sr - lot, lot + 1 - sr) * len, edge = Math.min(eRow, eLot);
      if (k < 0.30) dry = far; else if (k < 0.52) long = 0.9 * far; else if (k < 0.72) dry = 0.45 * far;
      long = Math.max(long, far * (1 - ss(0.8, 2.6, edge + (vn(X / 3, Z / 3) - 0.5) * 2)) * ss(0.3, 0.55, vn(X / 29 + 4, Z / 29)));
      long = Math.max(long, 0.5 * far * (1 - ss(0.9, 2.2, edge)));
      if (hash(row, seed + 5) < 0.22) { const e = Math.abs(wr - row) * 46; ditch = far * (1 - ss(0.6, 2.2, e)); if (e < 4) long = Math.max(long, far * (1 - ss(2, 4, e))); }
      if (edge < 1.4) dry *= edge / 1.4; if (f.L < 1000) { dry *= 0.3; long *= 0.5; }   // a small field: meadow all around, no patchwork
    }
    if (x === W - 1 && y % 8 === 0) yield; data[i * 4] = Math.round(dist * 2); data[i * 4 + 1] = long * 255; data[i * 4 + 2] = dry * 255; data[i * 4 + 3] = ditch * 255;
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat); tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
  const sample = (X, Z, ch) => { const x = Math.floor((X - x0) / CELL), y = Math.floor((Z - z0) / CELL); return x < 0 || y < 0 || x >= W || y >= H ? (ch ? 0 : 255) : data[(y * W + x) * 4 + ch]; };
  return f.map = { tex, x0, z0, W, H, data, sample, rect: new THREE.Vector4(x0, z0, 1 / (W * CELL), 1 / (H * CELL)), axis: new THREE.Vector4(A.x, A.z, ux, uz), dist: (X, Z) => sample(X, Z, 0) / 2 };
}

// ------------------------------------------------------------------ textures
let TEX = null;
function textures() {
  if (TEX) return TEX;
  let q = 11; const rnd = () => { q = (q * 16807) % 2147483647; return q / 2147483647; };
  const N = 256, n = new Uint8Array(N * N * 4); for (let i = 0; i < n.length; i++) n[i] = rnd() * 256;
  const noise = new THREE.DataTexture(n, N, N); noise.wrapS = noise.wrapT = THREE.RepeatWrapping; noise.magFilter = THREE.LinearFilter; noise.minFilter = THREE.LinearMipmapLinearFilter; noise.generateMipmaps = true; noise.needsUpdate = true;
  // blade grain, 2.4 m square: grey 128 = no change; blades lighter and darker, some straw, clover leaves, small stones
  const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, S, S);
  const wrap = (x, y, r, draw) => { for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) if (x + ox > -r && x + ox < S + r && y + oy > -r && y + oy < S + r) draw(x + ox, y + oy); };
  g.lineCap = 'round';
  for (let i = 0; i < 9000; i++) {
    const x = rnd() * S, y = rnd() * S, a = rnd() * 6.283, l = 5 + rnd() * 16, k = rnd();
    const col = k < 0.34 ? [62, 70, 58] : k < 0.62 ? [96, 104, 90] : k < 0.9 ? [160, 168, 140] : [196, 172, 134];
    g.strokeStyle = `rgba(${col},0.85)`; g.lineWidth = 1 + rnd() * 1.6;
    wrap(x, y, l, (X, Y) => { g.beginPath(); g.moveTo(X, Y); g.lineTo(X + Math.cos(a) * l, Y + Math.sin(a) * l); g.stroke(); });
  }
  for (let i = 0; i < 70; i++) { const x = rnd() * S, y = rnd() * S, r = 3 + rnd() * 3; g.fillStyle = 'rgba(92,128,92,0.8)'; for (let k = 0; k < 14; k++) { const a = rnd() * 6.283, dd = rnd() * r * 4; wrap(x + Math.cos(a) * dd, y + Math.sin(a) * dd, r, (X, Y) => { g.beginPath(); g.arc(X, Y, r * (0.5 + rnd() * 0.5), 0, 6.283); g.fill(); }); } }
  const grain = new THREE.CanvasTexture(c); grain.wrapS = grain.wrapT = THREE.RepeatWrapping; grain.anisotropy = 8;
  return TEX = { noise, grain };
}

// the colour of the ground around a field, as a factor on what the terrain drew (1 = unchanged); the tufts use the same
const TINT = /* glsl */`
uniform sampler2D uMap, uNoise; uniform vec4 uRect, uAxis;
vec3 airTint(vec2 p, out vec4 m, out float d, out float zone) {
  m = textureLod(uMap, (p - uRect.xy) * uRect.zw, 0.0);
  d = m.r * 127.5;
  vec4 n1 = textureLod(uNoise, p / 9000.0, 0.0), n2 = textureLod(uNoise, p / 2300.0 + 0.37, 0.0), n3 = textureLod(uNoise, p / 640.0 + 0.71, 0.0);
  float s = dot(p - uAxis.xy, uAxis.zw), w = dot(p - uAxis.xy, vec2(-uAxis.w, uAxis.z));
  zone = 1.0 - smoothstep(96.0, 126.0, d + (n2.g - 0.5) * 60.0 + (n3.b - 0.5) * 16.0);
  float mown = 1.0 - m.g;
  // mowing lanes, 4.4 m: the mower's way and back lie differently in the light
  float lane = sin((w + (n2.r - 0.5) * 1.6) * 1.428);
  float soft = clamp(1.0 - fwidth(w) * 0.45, 0.0, 1.0);
  vec3 c = vec3(1.0) + vec3(0.115, 0.10, 0.05) * clamp(lane * 3.5, -1.0, 1.0) * soft * mown;
  c *= mix(vec3(1.0), vec3(1.05, 1.03, 0.98), 1.0 - smoothstep(12.0, 30.0, d + (n2.b - 0.5) * 14.0));   // the short mown strip
  c *= mix(vec3(1.0), vec3(1.50, 1.26, 1.45), m.b);                        // hay just cut
  float rows = smoothstep(0.55, 0.9, sin((w + (n2.a - 0.5) * 2.4) * 1.13)) * smoothstep(0.75, 0.95, m.b) * soft;
  c *= mix(vec3(1.0), vec3(1.28, 1.20, 1.30), rows);                        // lying in rows
  c *= mix(vec3(1.0), vec3(0.60, 0.70, 0.76), m.g);                        // standing grass
  c *= mix(vec3(1.0), vec3(1.36, 1.17, 1.18), smoothstep(0.56, 0.70, n1.r * 0.45 + n3.a * 0.55));   // dry
  c *= mix(vec3(1.0), vec3(0.74, 0.90, 0.88), smoothstep(0.56, 0.70, n1.g * 0.5 + n3.r * 0.5));    // lush
  c *= 0.90 + 0.2 * n2.b;
  float bare = smoothstep(0.73, 0.86, n3.g * 0.6 + n2.r * 0.4) * (1.0 - m.g);
  c = mix(c, vec3(1.34, 1.04, 1.55), bare * 0.55);
  c = mix(c, vec3(0.55, 0.62, 0.72), m.a);                                  // ditch
  return c;
}`;

function sheetMaterial(map) {
  const t = textures();
  return new THREE.ShaderMaterial({
    uniforms: { ...SU, uMap: { value: map.tex }, uNoise: { value: t.noise }, uGrain: { value: t.grain }, uRect: { value: map.rect }, uAxis: { value: map.axis } },
    side: THREE.DoubleSide, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcColorFactor,   // result = 2 x sheet x ground
    vertexShader: /* glsl */`
${CURV_VERT}
varying vec3 vW;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; gl_Position = projectionMatrix * eyeOf(curved(wp));
  float d = length(cameraPosition - wp.xyz), k = 1.0 - (min(9.0, 0.2 * d) + min(60.0, 0.3 * d) * smoothstep(40.0, 150.0, d)) / max(d, 1.0); gl_Position.z += projectionMatrix[3][2] * (1.0 / k - 1.0);   // as the runway: over coarse ground
}`,
    fragmentShader: /* glsl */`
uniform vec3 uCamPos; uniform sampler2D uGrain;
varying vec3 vW;
${TINT}
void main() {
  vec4 m; float d, zone; vec3 c = airTint(vW.xz, m, d, zone);
  vec2 p = vW.xz;
  float dist = length(vW - uCamPos);
  // grain at two sizes, turned against each other so that neither repeats visibly
  vec3 g1 = texture2D(uGrain, p / 2.4).rgb, g2 = texture2D(uGrain, mat2(0.8, -0.6, 0.6, 0.8) * p / 13.7).rgb;
  c *= mix(vec3(1.0), g1 * 1.99, 0.9) * mix(vec3(1.0), g2 * 1.99, 0.6);
  // gravel and bare earth along the asphalt, ragged
  if (d < 5.0) {
    float n = textureLod(uNoise, p / 310.0, 0.0).r, fine = textureLod(uNoise, p / 23.0, log2(max(1.0, dist / 12.0))).g;
    float grav = (1.0 - smoothstep(0.5, 2.1, d + (n - 0.5) * 2.6 + (fine - 0.5) * 1.4)) * step(0.01, 1.0 - m.g);
    c = mix(c, vec3(1.45, 1.10, 2.1) * (0.55 + 0.9 * fine), grav * 0.85);
  }
  float k = zone * exp(-dist / 2600.0) * (1.0 - smoothstep(0.6, 0.9, min(m.g, m.b)));
  c = mix(vec3(1.0), c, k);
  gl_FragColor = vec4(clamp(c * 0.5, 0.0, 1.0), 1.0);
}`,
  });
}

// ------------------------------------------------------------------ tufts near the camera
const SIDE = 110, STEP = 0.395;   // 110 x 110 cells of 0.395 m: a 43 m square, 8 triangles a cell
function ringMesh() {
  const P = [], K = [], I = [];
  let q = 5; const rnd = () => { q = (q * 16807) % 2147483647; return q / 2147483647; };
  for (let i = 0; i < 6; i++) {
    const a = i * 1.047 + rnd() * 0.8, r = 0.02 + rnd() * 0.19, x = Math.cos(a) * r, z = Math.sin(a) * r, b = rnd() * 6.283, w = 0.012 + rnd() * 0.007, lean = 0.25 + rnd() * 0.6, h = 0.65 + rnd() * 0.6;
    P.push(x - Math.sin(b) * w, 0, z + Math.cos(b) * w, x + Math.sin(b) * w, 0, z - Math.cos(b) * w, x + Math.cos(b) * lean * 0.09, h, z + Math.sin(b) * lean * 0.09);
    K.push(0, 0, 1);
  }
  // the flower head: a small flat diamond
  P.push(-1, 1, 0, 0, 1, -1, 1, 1, 0, -1, 1, 0, 1, 1, 0, 0, 1, 1); K.push(2, 2, 2, 2, 2, 2);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aKind', new THREE.Float32BufferAttribute(K, 1));
  g.instanceCount = SIDE * SIDE; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
  return g;
}
const HN = 48, HS = 2, RN = 192;   // heights and ground colour around the camera: 48 x 48 samples, 2 m; roads at 0.5 m
function tufts() {
  const t = textures(), hd = new Float32Array(HN * HN * 4), htex = new THREE.DataTexture(hd, HN, HN, THREE.RGBAFormat, THREE.FloatType); htex.needsUpdate = true;
  const rd = new Uint8Array(RN * RN), rtex = new THREE.DataTexture(rd, RN, RN, THREE.RedFormat); rtex.magFilter = rtex.minFilter = THREE.LinearFilter; rtex.needsUpdate = true;
  const own = { uRoad: { value: rtex }, uMap: { value: null }, uNoise: { value: t.noise }, uRect: { value: new THREE.Vector4() }, uAxis: { value: new THREE.Vector4() }, uH: { value: htex }, uHOrg: { value: new THREE.Vector3() } };
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...SU, ...own }, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
${CURV_VERT}
attribute float aKind;
uniform vec3 uHOrg; uniform float uTime; uniform sampler2D uH, uRoad;
varying vec3 vCol, vW;
${TINT.replace('fwidth(w)', '0.0')}
void main() {
  vec3 fwd = -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
  vec2 f2 = fwd.xz / max(length(fwd.xz), 1e-3);
  vec2 mid = uCamPos.xz + f2 * 18.0;
  float side = ${SIDE}.0, st = ${STEP};
  vec2 cell = vec2(mod(float(gl_InstanceID), side), floor(float(gl_InstanceID) / side));
  vec2 org = floor(mid / st - side * 0.5);
  cell = org + mod(cell - org, side);   // the same cell of the world keeps its tuft while the square moves over it
  vec2 key = mod(cell, 256.0);
  vec4 r = textureLod(uNoise, (key + 0.5) / 256.0, 0.0), r2 = textureLod(uNoise, (key.yx + vec2(37.5, 91.5)) / 256.0, 0.0);
  vec2 p = (cell + r.xy) * st;
  vec2 hp = clamp((p - uHOrg.xz) / ${HS}.0, vec2(0.0), vec2(${HN - 1.001}));
  ivec2 hi = ivec2(hp); vec2 hf = fract(hp);
  vec4 gs = mix(mix(texelFetch(uH, hi, 0), texelFetch(uH, hi + ivec2(1, 0), 0), hf.x), mix(texelFetch(uH, hi + ivec2(0, 1), 0), texelFetch(uH, hi + ivec2(1, 1), 0), hf.x), hf.y);
  float y = gs.r + uHOrg.y;
  float road = textureLod(uRoad, (p - uHOrg.xz) / ${HN * HS}.0, 0.0).r;
  vec3 root = vec3(p.x, y - 0.015, p.y);
  // cells outside the picture cost nothing more
  vec4 cr = projectionMatrix * eyeOf(curved(vec4(root, 1.0)));
  if (cr.w < -0.5 || abs(cr.x) > cr.w * 1.05 + 1.0 || abs(cr.y) > cr.w * 1.1 + 1.0) { gl_Position = vec4(0.0, 0.0, -2.0, 1.0); return; }
  vec4 m; float d, zone; vec3 tint = airTint(p, m, d, zone);
  float dist = length(root - uCamPos);
  vec2 rel = abs(p - mid) / (side * st * 0.5);
  float fade = (1.0 - smoothstep(9.0 + r2.x * 18.0, 21.0 + r2.x * 18.0, dist)) * (1.0 - smoothstep(0.7, 0.99, max(rel.x, rel.y)));
  float live = step(0.65, d + r2.y * 0.6) * step(r2.z, zone * 1.2) * step(road, 0.02);
  // height: mown short, longer in a ragged band at the asphalt and in the standing parcels
  float edge = (1.0 - smoothstep(1.0, 3.2, d)) * step(0.55, textureLod(uNoise, p / 420.0, 0.0).a + r.z * 0.35);
  float h = 0.085 + 0.075 * r.z * r.z + 0.12 * edge * r.w + 0.17 * m.g * (0.5 + r.w) - 0.03 * m.b + 0.03 * step(0.94, r2.w);
  float s = fade * live;
  vec3 lp = position;
  float near = 1.0 - smoothstep(6.0, 24.0, dist);
  vec3 base = gs.gba * mix(vec3(1.0), vec3(0.8, 0.93, 0.93), step(0.6, r.y) * near);
  base = mix(base, gs.gba * vec3(1.75, 1.4, 1.5), step(0.93 - 0.40 * m.b - 0.16 * edge, r2.w) * (0.25 + 0.75 * near));   // dry blades
  base *= pow(tint, vec3(2.0)) * (0.82 + 0.36 * r.w);
  float a = r.z * 40.0, ca = cos(a), sa = sin(a);
  vec3 rp;
  if (aKind < 1.5) {
    float wide = 1.0 + smoothstep(7.0, 30.0, dist) * 2.0;   // thin blades would sparkle: wider as they get further
    lp.xz *= wide * (1.0 + 0.3 * edge);
    float sway = sin(uTime * 1.7 + p.x * 0.6 + p.y * 0.4) * 0.14 * aKind * h;
    rp = vec3(lp.x * ca + lp.z * sa + sway, lp.y * h, -lp.x * sa + lp.z * ca);
    vCol = base * mix(mix(1.0, 0.55, near), mix(1.03, 1.55, near), aKind);
  } else {
    // one cell in 30 carries a flower: dandelion or white clover, in drifts
    float drift = textureLod(uNoise, p / 1900.0 + 0.13, 0.0).b;
    float fl = step(0.94 - 0.14 * smoothstep(0.45, 0.75, drift), r2.x) * step(dist, 24.0);
    float rad = (r.w < 0.45 ? 0.022 : 0.017) * fl;
    rp = vec3((lp.x * ca + lp.z * sa) * rad, h * 0.85 + 0.012, (-lp.x * sa + lp.z * ca) * rad);
    vCol = r.w < 0.45 ? vec3(0.62, 0.42, 0.02) : vec3(0.46, 0.48, 0.36);
  }
  vec3 wp = root + rp * s;
  vW = wp;
  gl_Position = s > 0.001 ? projectionMatrix * eyeOf(curved(vec4(wp, 1.0))) : vec4(0.0, 0.0, -2.0, 1.0);
}`,
    fragmentShader: /* glsl */`
uniform vec3 uCamPos, uGrassTint;
varying vec3 vCol, vW;
${ATMOS}
${SHADOW}
${RELIEF}
void main() {
  float sh = terrainShadow(vW, vec3(0.0, 1.0, 0.0));
  vec3 col = vCol * uGrassTint * reliefLight(vec3(0.0, 1.0, 0.0), sh, 0.95) * PHOTO_GAIN;
  gl_FragColor = vec4(aerial(col, vW, uCamPos), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
  const mesh = new THREE.Mesh(ringMesh(), mat); mesh.frustumCulled = false; mesh.name = 'airfield tufts';
  return { mesh, own, hd, htex, rd, rtex, key: '' };
}

// ------------------------------------------------------------------ standing things
function standing(color) {
  const t = textures(), m = new THREE.ShaderMaterial({
    uniforms: { ...SU, uCol: { value: new THREE.Color(...color) }, uNoise: { value: t.noise }, uFar: { value: new THREE.Vector2(170, 330) } }, side: THREE.DoubleSide, vertexColors: true,
    vertexShader: /* glsl */`
${CURV_VERT}
uniform vec2 uFar;
varying vec3 vCol, vW;
void main() {
  vec3 root = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float dist = length(root - uCamPos), f = 1.0 - smoothstep(uFar.x, uFar.y, dist);
  vec3 lp = position; lp.y *= f; lp.xz *= (1.0 + smoothstep(25.0, 150.0, dist) * 1.6) * step(0.01, f);
  vec4 wp = modelMatrix * instanceMatrix * vec4(lp, 1.0); vW = wp.xyz;
  vCol = color * instanceColor;
  gl_Position = projectionMatrix * eyeOf(curved(wp));
}`,
    fragmentShader: /* glsl */`
uniform vec3 uCamPos, uGrassTint;
varying vec3 vCol, vW;
${ATMOS}
${SHADOW}
${RELIEF}
void main() {
  float sh = terrainShadow(vW, vec3(0.0, 1.0, 0.0));
  vec3 col = vCol * reliefLight(vec3(0.0, 1.0, 0.0), sh, 0.9) * PHOTO_GAIN;
  gl_FragColor = vec4(aerial(col, vW, uCamPos), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
  return m;
}
function clumpGeometry() {
  const P = [], C = []; let q = 23; const rnd = () => { q = (q * 16807) % 2147483647; return q / 2147483647; };
  for (let i = 0; i < 6; i++) {
    const a = rnd() * 6.283, r = rnd() * 0.45, x = Math.cos(a) * r, z = Math.sin(a) * r, b = rnd() * 6.283, w = 0.04 + rnd() * 0.025, h = 0.6 + rnd() * 0.5;
    P.push(x - Math.sin(b) * w, 0, z + Math.cos(b) * w, x + Math.sin(b) * w, 0, z - Math.cos(b) * w, x + Math.cos(a) * 0.12, h, z + Math.sin(a) * 0.12);
    const tip = rnd() < 0.3 ? [1.9, 1.5, 1.1] : [1.25, 1.25, 1]; C.push(0.6, 0.6, 0.6, 0.6, 0.6, 0.6, ...tip);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); return g;
}

// ------------------------------------------------------------------ grass and gravel creeping over the tarmac edge
function edgeMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...SU, uNoise: { value: textures().noise } }, side: THREE.DoubleSide, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -80,
    vertexShader: /* glsl */`
${CURV_VERT}
attribute float aT;
varying vec3 vCol, vW; varying float vT;
void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; vCol = color; vT = aT; gl_Position = projectionMatrix * eyeOf(curved(wp)); }`,
    fragmentShader: /* glsl */`
uniform vec3 uCamPos, uGrassTint; uniform sampler2D uNoise;
varying vec3 vCol, vW; varying float vT;
${ATMOS}
${SHADOW}
${RELIEF}
void main() {
  // crumbs and tufts, not a painted band: ragged to a few centimetres (mip-mapped, so calm in the distance)
  float n = texture2D(uNoise, vW.xz / 9.0).r, n2 = texture2D(uNoise, vW.zx / 4.7).g;
  if (vT > 0.25 + n * 1.05) discard;
  float sh = terrainShadow(vW, vec3(0.0, 1.0, 0.0));
  gl_FragColor = vec4(aerial(vCol * (0.45 + 1.1 * n2) * reliefLight(vec3(0.0, 1.0, 0.0), sh, 0.9) * PHOTO_GAIN, vW, uCamPos), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
}
/** points every 0.45 m along the outline of all tarmac, with the direction off it; in 50 m buckets */
function* edgePoints(f) {
  const segs = new Map(), key = (x, z) => Math.floor(x / 40) * 100000 + Math.floor(z / 40), polys = [...f.apron, ...f.conc];
  for (const t of f.taxi) for (let i = 0; i + 1 < t.p.length; i++) {
    const [ax, az] = t.p[i], [bx, bz] = t.p[i + 1], r = t.w / 2;
    for (let x = Math.floor((Math.min(ax, bx) - r - 1) / 40); x <= Math.floor((Math.max(ax, bx) + r + 1) / 40); x++) for (let z = Math.floor((Math.min(az, bz) - r - 1) / 40); z <= Math.floor((Math.max(az, bz) + r + 1) / 40); z++) { const k = x * 100000 + z; let a = segs.get(k); if (!a) segs.set(k, (a = [])); a.push([ax, az, bx, bz, r]); }
  }
  const boxes = polys.map((p) => { const X = p.map((q) => q[0]), Z = p.map((q) => q[1]); return [Math.min(...X), Math.max(...X), Math.min(...Z), Math.max(...Z)]; });
  const inPoly = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [xi, zi] = p[i], [xj, zj] = p[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
  const inside = (x, z) => {
    if (!f.grass) for (const q of [f, ...f.parts]) { const [s, w] = q.sw(x, z); if (s > 0 && s < q.L && Math.abs(w) < q.hw) return true; }
    for (const [ax, az, bx, bz, r] of segs.get(key(x, z)) || []) { const dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); if (Math.hypot(x - ax - dx * t, z - az - dz * t) < r) return true; }
    return polys.some((p, i) => { const b = boxes[i]; return x >= b[0] && x <= b[1] && z >= b[2] && z <= b[3] && inPoly(p, x, z); });
  };
  const out = new Map(), line = (ax, az, bx, bz, nx, nz) => {
    const l = Math.hypot(bx - ax, bz - az), n = Math.floor(l / 0.45);
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t; if (inside(x + nx * 0.2, z + nz * 0.2) || !inside(x - nx * 0.2, z - nz * 0.2)) continue; const k = Math.floor(x / 50) + ',' + Math.floor(z / 50); let a = out.get(k); if (!a) out.set(k, (a = { x: (Math.floor(x / 50) + 0.5) * 50, z: (Math.floor(z / 50) + 0.5) * 50, p: [] })); a.p.push([x, z, nx, nz]); }
  };
  const both = (ax, az, bx, bz, r) => { const l = Math.hypot(bx - ax, bz - az); if (l < 0.05) return; const nx = -(bz - az) / l, nz = (bx - ax) / l; for (const s of [-1, 1]) line(ax + nx * r * s, az + nz * r * s, bx + nx * r * s, bz + nz * r * s, nx * s, nz * s); };
  if (!f.grass) for (const q of [f, ...f.parts]) { const a = q.at(0, 0, 0), b = q.at(q.L, 0, 0); both(a.x, a.z, b.x, b.z, q.hw); }
  yield; for (const t of f.taxi) for (let i = 0; i + 1 < t.p.length; i++) { both(...t.p[i], ...t.p[i + 1], t.w / 2); yield; }
  for (const p of polys) for (let i = 0; i < p.length; i++) { both(...p[i], ...p[(i + 1) % p.length], 0); yield; }
  return out;
}

export class AirGrass {
  constructor(airfields) {
    this.af = airfields; this.sheets = new Map();
    this.ring = tufts(); this.ring.mesh.onBeforeRender = (r, s, cam) => this.follow(cam);
    airfields.scene.add(this.ring.mesh);
    this.clump = clumpGeometry(); this.clumpMat = standing([1, 1, 1]); this.clumpMat.uniforms.uFar.value.set(260, 450); this.edgeMat = edgeMaterial();
  }
  /** called when a field is built: the sheet joins f.soft, so it is draped together with the taxiways */
  build(f) {
    const map = fieldMap(f), C = 14, P = [], I = [], id = new Map();
    const vert = (i, j) => { const k = i * 4096 + j; let v = id.get(k); if (v === undefined) { v = P.length / 3; P.push(map.x0 + i * C, 0, map.z0 + j * C); id.set(k, v); } return v; };
    const nx = Math.floor(map.W * CELL / C), nz = Math.floor(map.H * CELL / C);
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      let near = false, grass = false; for (let a = 0; a <= 1; a += 0.25) for (let b = 0; b <= 1; b += 0.25) { const d = map.dist(map.x0 + (i + a) * C, map.z0 + (j + b) * C); if (d < 126) near = true; if (d > 0) grass = true; }
      if (!near || !grass) continue;
      const a = vert(i, j), b = vert(i + 1, j), c = vert(i, j + 1), d = vert(i + 1, j + 1); I.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
    const o = new THREE.Mesh(g, sheetMaterial(map)); o.frustumCulled = false; o.renderOrder = -0.45; o.name = 'airfield sheet'; f.grp.add(o); f.soft.push([o, 0.04]);
    return o;
  }
  * stand(f, map, clear) {
    // clumps of standing grass on borders and ditches, in 200 m blocks so that the ones out of view are not drawn
    const blocks = new Map(), step = 2.8;
    for (let j = 0; j * step < map.H * CELL; j++) for (let i = 0; i * step < map.W * CELL; i++) {
      if (!(i & 255)) yield;
      const x = map.x0 + (i + hash(i, j)) * step, z = map.z0 + (j + hash(j, i + 9)) * step, d = map.dist(x, z);
      if (d < 31 || d > 110 || !clear(x, z)) continue;
      const long = map.sample(x, z, 1), ditch = map.sample(x, z, 3);
      const h = hash(i * 7, j * 3);
      if ((long > 150 && h < 0.7) || (ditch > 60 && h < 0.85)) { const k = Math.floor(x / 200) + ',' + Math.floor(z / 200); let b = blocks.get(k); if (!b) blocks.set(k, (b = [])); b.push([x, z, h, ditch > 60]); }
    }
    f.stand = [];
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
    const add = (geo, mat, list, place) => {
      if (!list.length) return;
      const g = new THREE.BufferGeometry(); for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); if (geo.index) g.setIndex(geo.index);
      const im = new THREE.InstancedMesh(g, mat, list.length);
      list.forEach((e, n) => { const [s, c] = place(e); Q.setFromAxisAngle(UP, e[2] * 61); M.compose(new THREE.Vector3(e[0], 0, e[1]), Q, s); im.setMatrixAt(n, M); im.setColorAt(n, c); });
      f.grp.add(im); f.stand.push(im);
    };
    for (const list of blocks.values()) add(this.clump, this.clumpMat, list, ([x, z, h, wet]) => { const s = 0.9 + (h * 7.7 % 1) * 0.7; col.setRGB(0.075, 0.108, 0.026); if (wet) col.setRGB(0.09, 0.11, 0.045); else if (h * 13.1 % 1 > 0.7) col.setRGB(0.16, 0.15, 0.055); return [new THREE.Vector3(s, 0.5 * (0.8 + (h * 29.3 % 1) * 0.6) * (wet ? 1.1 : 1), s), col]; });
    f.standLod = -1;
  }
  /** build the ragged edge around the camera, give it back when far */
  edges(f, cam) {
    if (!f.edge) { f.edgeJob ||= edgePoints(f); return; }
    let budget = 40;
    for (const b of f.edge.values()) {
      const d = Math.hypot(cam.x - b.x, cam.z - b.z), gy = this.af.terrain.heightAt(b.x, b.z), near = d < 200 && gy != null && cam.y - gy < 40;
      if (b.o && (!near && d > 240 || b.lod !== f.lod)) { f.grp.remove(b.o); b.o.geometry.dispose(); b.o = null; }
      if (!near || b.o || budget-- <= 0) continue;
      const P = [], C = [], T = [];
      let prev = null;
      for (const [x, z, nx, nz] of b.p) {
        const F = f.parts.length ? this.af.nearest(f, x, z) : f, [s, w] = F.sw(x, z), y = !f.grass && s > -0.5 && s < F.L + 0.5 && Math.abs(w) < F.hw + 0.3 ? F.Y(s) + 0.012 : this.af.lay(f, x, z, 0.16) + 0.008;
        const h = hash(Math.round(x * 5), Math.round(z * 5)), h2 = hash(Math.round(z * 7), Math.round(x * 3));
        // how far it has crept in: smooth over a few metres, ragged from point to point
        const reach = 0.02 + 0.2 * vn(x / 1.9, z / 1.9) * vn(x / 0.7 + 5, z / 0.7) * 1.6 + 0.09 * h * h;
        const green = vn(x / 3.1 + 7, z / 3.1), k = ss(0.35, 0.65, green + (h2 - 0.5) * 0.3);
        const c = [0.13 + (0.07 - 0.13) * k, 0.11 + (0.10 - 0.11) * k, 0.065 + (0.025 - 0.065) * k].map((v) => v * (0.8 + 0.4 * h2));
        const cur = { x, z, c, out: [x + nx * 0.1, y, z + nz * 0.1], in: [x - nx * reach, y, z - nz * reach] };
        const put = (pt, col, m = 1, t = 0) => { P.push(...pt); C.push(col[0] * m, col[1] * m, col[2] * m); T.push(t); };
        if (prev && Math.hypot(x - prev.x, z - prev.z) < 0.8) { put(prev.out, prev.c); put(cur.out, c); put(cur.in, c, 1, 1); put(prev.out, prev.c); put(cur.in, c, 1, 1); put(prev.in, prev.c, 1, 1); }
        prev = cur;
        if (h < 0.6 && green > 0.4) for (let i = 0; i < 3; i++) {   // blades standing in the crack
          const a = h2 * 20 + i * 2.1, bx = x - nx * reach * 0.5 + Math.cos(a) * 0.09, bz = z - nz * reach * 0.5 + Math.sin(a) * 0.09;
          put([bx - nz * 0.01, y, bz + nx * 0.01], c); put([bx + nz * 0.01, y, bz - nx * 0.01], c); put([bx + Math.cos(a) * 0.05, y + 0.04 + 0.08 * h2, bz + Math.sin(a) * 0.05], c, 1.5);
        }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setAttribute('aT', new THREE.Float32BufferAttribute(T, 1)); g.computeBoundingSphere();
      b.o = new THREE.Mesh(g, this.edgeMat); b.lod = f.lod; b.o.name = 'airfield edge'; f.grp.add(b.o);
    }
  }
  /** once a second: lay the standing things on the ground as it gets finer */
  settle(f, cam) {
    this.edges(f, cam);
    if (!f.stand) return;
    const gy = this.af.terrain.heightAt(cam.x, cam.z), high = f.high = gy != null && cam.y - gy > 60;   // from up there the blades are smaller than a pixel
    for (const im of f.stand) { const b = im.boundingSphere, far = im.material.uniforms.uFar.value.y; im.visible = !high && (!b || Math.hypot(cam.x - b.center.x, cam.z - b.center.z) < far + b.radius); }
    if (f.standLod === f.lod) return; f.standLod = f.lod;
    const M = new THREE.Matrix4();
    for (const im of f.stand) { for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, M); const e = M.elements; e[13] = this.af.lay(f, e[12], e[14], 0) - 0.02; im.setMatrixAt(i, M); } im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); }
  }
  follow(cam) {
    const R = this.ring, g = R.mesh.geometry, p = cam.position;
    let f = null; for (const q of this.af.list) { const m = q.map; if (m && q.grp?.visible && p.x > m.x0 && p.z > m.z0 && p.x < m.x0 + m.W * CELL && p.z < m.z0 + m.H * CELL) { f = q; break; } }
    const e = cam.matrixWorld.elements, fl = Math.hypot(e[8], e[10]) || 1, mx = p.x - e[8] / fl * 15, mz = p.z - e[10] / fl * 15;
    const gy = f ? this.af.terrain.heightAt(p.x, p.z) : null;
    if (!f || gy == null || p.y - gy > 45) { g.instanceCount = 0; return; }
    g.instanceCount = SIDE * SIDE;
    const o = R.own; o.uMap.value = f.map.tex; o.uRect.value.copy(f.map.rect); o.uAxis.value.copy(f.map.axis);
    const half = HN * HS / 2, cx = Math.round(mx / 10) * 10, cz = Math.round(mz / 10) * 10, now = performance.now();
    const road = roadsAt(), key = f.id + ',' + cx + ',' + cz + ',' + f.lod + ',' + (road?.tiles || 0);
    if (key === R.key && now - R.at < 2000) return;
    R.key = key; R.at = now;
    const x0 = cx - half, z0 = cz - half; o.uHOrg.value.set(x0, gy, z0);
    const probes = new Map(), drawn = this.af.terrain.drawn, mown = [0.1, 0.135, 0.033];
    const probe = (x, z) => { const k = Math.floor(x / 40) * 100000 + Math.floor(z / 40); let q = probes.get(k); if (q === undefined) { let best = null; for (const m of drawn) { const n = m.userData.node; if (!n.lc || n.z < 15) continue; const b = n.box; if (x >= b.min.x && x <= b.max.x && z >= b.min.z && z <= b.max.z && (!best || n.z > best.z)) best = n; } probes.set(k, (q = best ? tileProbe(best) : null)); } return q; };
    for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++) {
      const x = x0 + i * HS, z = z0 + j * HS, o4 = (j * HN + i) * 4, y = this.af.lay(f, x, z, 0.01), q = probe(x, z), c = q ? q.lc(x, z) : -1;
      let col = mown;
      if (c >= 0 && q.data && q.data[c] <= 24) { const sd = q.data[c + 1], ps = parcelState(q.data[c], sd, y), p = parcelHue(PARCEL_COL[ps], sd, ps), jt = parcelJit(sd); col = [p[0] * jt, p[1] * jt, p[2] * jt]; }
      R.hd[o4] = y - gy; R.hd[o4 + 1] = col[0]; R.hd[o4 + 2] = col[1]; R.hd[o4 + 3] = col[2];
    }
    R.htex.needsUpdate = true;
    const st = HN * HS / RN;
    for (let j = 0; j < RN; j++) for (let i = 0; i < RN; i++) R.rd[j * RN + i] = road && road(x0 + (i + 0.5) * st, z0 + (j + 0.5) * st) ? 255 : 0;
    R.rtex.needsUpdate = true;
  }
  /** metres to the tarmac of the field at x, z (large when there is none) */
  dist(x, z) {
    for (const f of this.af.list) { const [a, b, c, d] = f.box; if (x < a - PAD || x > c + PAD || z < b - PAD || z > d + PAD) continue; if (!f.map) { if (this.af.near(x, z, 60)) return 20; continue; } const v = f.map.dist(x, z); if (v < 127) return v; }
    return 1e4;
  }
}
