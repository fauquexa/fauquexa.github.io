// Seamless forests from real tree data (tools/forest_tile.py: swissSURFACE3D - swissALTI3D canopy height model,
// SWISSIMAGE, NFI forest mixture rate, building footprints). Per 1 km tile: every detected tree (position, height,
// crown, type, shade, photo colour of its crown top) plus a canopy grid, a coverage/conifer texture and a canopy colour.
//
// Every tree is drawn at its measured position, coloured by the aerial photo of its own crown and lit like the ground
// (the photo is already lit: relief light relative to a flat sunlit surface, shared with terrain via shaders.js):
//   near  (< SW0..SW1):    full meshes (spruce whorls, lumpy leafy broadleaf crown, trunk), on the drawn terrain
//   mid   (.. FAR0..FAR1): the same tree as a light cone / dome, same colour, same light. With distance a fixed
//                          per-tree rank thins them (survivors grow, coverage stays); dropped ones shrink away (no dither).
//   canopy shell:          under the trees everywhere (buried near the camera, rising to the crown envelope far away),
//                          photo-coloured, crown-textured; 1 km tiles to HANDR, then 4 km blocks to the horizon.
// The switch distances are per tree (stable hash), so there is no ring. Trees standing on a loaded building footprint
// (window.buildings) are dropped at runtime as a last guard (the pipeline already removes them).
import * as THREE from 'three';
import * as SH from './shaders.js';
import { E0, N0 } from './geo.js';
const { U, CURV_VERT, ATMOS } = SH;

const DATA = new URL('./data/forest/tiles/', import.meta.url).href;
const SW0 = 520, SW1 = 760;           // near mesh -> mid impostor, per tree somewhere in this band (m)
const FAR0 = 3600, FAR1 = 5000;       // mid impostor -> canopy, per tree somewhere in this band (m)
const THIN0 = 900, KEEP_MIN = 0.35;   // rank thinning of the mid impostors: all kept at THIN0, KEEP_MIN of them by FAR0
const SHELL_R = 8200;                 // 1 km canopy tiles up to here, 4 km blocks beyond HANDR
const HANDR = 7000, BLOCK_R = 90000;
const BLOCKS = new URL('./data/forest/blocks/', import.meta.url).href;
const FADE = 0.9;                     // s, grow-in of a freshly decoded tile
const LOOKAHEAD = 4.0;                // s of camera motion to prefetch along
const MAX_FETCH = 6, BUILD_MS = 4;
const HOUSE_DIL = 1.0;                // m around a roof outline (roofs already include the eaves)
// looking straight down from high up, the photo's own trees are the best trees: 3D crowns sink into it
const FU = { uTop: { value: 0 }, uPx: { value: 1150 } };

// photo-relative relief light shared with the ground (shaders.js RELIEF); a local copy if shaders.js lacks it
const LIGHT = SH.RELIEF || /* glsl */`
#define PHOTO_GAIN 1.0
vec3 reliefLight(vec3 n, float sh, float ao) {
  float sRef = max(uSunDir.y, 0.3);
  float direct = min(max(dot(n, uSunDir), 0.0) * sh / sRef, 2.1);
  return uSunCol * (1.0 / 3.1) * direct * 0.68 + uAmbient * (1.0 / 0.46) * 0.32 * ao;
}`;

const VSHADOW = /* glsl */`
uniform sampler2D uLightC, uLightF; uniform vec4 uLightRC, uLightRF;
// terrain cast shadow (R) and sky occlusion (G) baked by stage.js: one or two taps instead of a ray march. Object
// shadows (uObjS) are left out on purpose: a crown stands above its neighbours' ground shadows.
vec2 treeLight(vec3 p) {
  if (uLightRC.w < 0.5) return vec2(1.0);
  vec2 f = vec2((p.x - uLightRF.x) / uLightRF.z + 0.5, 0.5 - (p.z - uLightRF.y) / uLightRF.z);
  vec2 c = vec2((p.x - uLightRC.x) / uLightRC.z + 0.5, 0.5 - (p.z - uLightRC.y) / uLightRC.z);
  vec2 e = min(f, 1.0 - f);
  float wf = smoothstep(0.0, 0.06, min(e.x, e.y));
  vec2 lc = textureLod(uLightC, c, 0.0).rg;
  return wf > 0.0 ? mix(lc, textureLod(uLightF, f, 0.0).rg, wf) : lc;
}
`;
const NOISE3 = /* glsl */`
float h31(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vn3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1, 0, 0)), f.x), mix(h31(i + vec3(0, 1, 0)), h31(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(h31(i + vec3(0, 0, 1)), h31(i + vec3(1, 0, 1)), f.x), mix(h31(i + vec3(0, 1, 1)), h31(i + vec3(1, 1, 1)), f.x), f.y), f.z); }`;
// per-tree switch distances (identical in every shader that draws the tree)
const SWITCH = /* glsl */`
float swNear(float s) { return ${SW0.toFixed(1)} + fract(s * 91.37) * ${(SW1 - SW0).toFixed(1)}; }
float swFar(float s) { return ${FAR0.toFixed(1)} + fract(s * 53.91) * ${(FAR1 - FAR0).toFixed(1)}; }`;

// ---------------- canopy shell ----------------
const SHELL_VERT = /* glsl */`
${CURV_VERT}
uniform float uBorn, uTime, uTop;
uniform vec3 uSunDir;
${VSHADOW}
attribute float aGround;
varying vec3 vW, vN; varying vec2 vUv; varying float vSh, vD;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  float d = length(wp.xyz - uCamPos);
  // buried near the camera (the single trees stand there), crown-base level among the mid impostors, the full crown
  // envelope where the trees have shrunk into it. Grows in with a fresh tile; sinks when looking straight down.
  float k = smoothstep(450.0, 1500.0, d) * mix(0.5, 0.94, smoothstep(2500.0, ${FAR1.toFixed(1)}, d));
  k *= clamp((uTime - uBorn) / ${FADE.toFixed(2)}, 0.0, 1.0) * (1.0 - uTop);
  float g = modelMatrix[3].y + aGround;
  wp.y = mix(g - 3.0, wp.y, k);
  vW = wp.xyz; vN = normal; vUv = uv; vD = d;
  vSh = treeLight(wp.xyz).r;                                // per vertex (15 m grid)
  gl_Position = projectionMatrix * viewMatrix * curved(wp);
}`;
const SHELL_FRAG = /* glsl */`
uniform sampler2D uCov, uCol;
uniform float uBlock;
uniform vec3 uBroad, uConif;
uniform vec3 uCamPos;
uniform float uReflPass, uWaterLevel;
varying vec3 vW, vN; varying vec2 vUv; varying float vSh, vD;
uniform sampler2D uHMap; uniform vec4 uHMapRect; uniform mat4 uHMapMat;
${ATMOS}
${LIGHT}
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec4 cv = texture2D(uCov, vUv);
  float cover = cv.r, con = cv.g;
  if (cover < 0.36 || (uReflPass > 0.5 && vW.y < uWaterLevel)) discard;
  // 1 km tiles near, 4 km blocks far: a hard handover radius (same canopy, same colour; no screen-door dither)
  if (uBlock < 0.5 ? vD > ${HANDR.toFixed(1)} : vD <= ${HANDR.toFixed(1)}) discard;
  // crown texture: one bump per crown (spacing ~ crown size), faded out where it would alias (< ~2 px per crown)
  float sp = mix(5.5, 3.8, con);
  vec2 q = vW.xz / sp;
  float fw = length(fwidth(q));
  float aa = 1.0 - smoothstep(0.25, 0.6, fw);
  vec2 f = fract(q) - 0.5, id = floor(q);
  vec2 jit = vec2(h21(id), h21(id + 17.0)) - 0.5;
  float crown = 1.0 - smoothstep(0.1, 0.5, length(f - jit * 0.4));          // lit crown top vs shaded gap
  float tint = h21(id + 5.0);
  float mid = vnoise(vW.xz / 40.0);
  // the same colour rule as the single trees: species colour by conifer share, a heavily blurred photo hint (15 m)
  vec3 species = mix(uBroad, uConif, smoothstep(0.25, 0.75, con));
  vec3 hint = pow(texture2D(uCol, vUv).rgb, vec3(2.2));
  float hl = dot(hint, vec3(0.2126, 0.7152, 0.0722)), sl = dot(species, vec3(0.2126, 0.7152, 0.0722));
  vec3 base = species * clamp(pow(hl / max(sl, 1e-4), 0.35), 0.8, 1.15);          // the photo only nudges brightness
  base = mix(base, hint * (sl / max(hl, 1e-4)), 0.25);                            // and a little hue
  // crowns seen from afar: lit tips, dark gaps (as the trees' 0.35..1 base-to-tip self-shadow, averaged)
  vec3 alb = base * mix(0.72, (0.45 + 0.6 * crown) * (0.85 + 0.3 * tint), aa) * (0.93 + 0.14 * mid);
  vec3 n = normalize(vN);
  vec3 col = alb * reliefLight(n, vSh, 1.0);
  col = aerial(col, vW, uCamPos);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// ---------------- instanced trees ----------------
const TREE_VERT = /* glsl */`
${CURV_VERT}
uniform float uTime, uTop;
uniform float uFar;   // 0 near mesh, 1 mid impostor
uniform float uKind;  // 0 broadleaf, 1 conifer, 2 shrub (near layers); mid impostors read the type per instance
${SWITCH}
attribute vec4 iPos;   // x, ground y, z, height
attribute vec4 iPar;   // crown radius, shade 0..1, seed, born time (near) / type (mid)
attribute vec4 iCol;   // photo colour hint at the crown top (sRGB, a = 1 if known)
varying vec3 vW, vN, vC, vObj; varying float vY, vSh, vLeaf, vRim, vSky;
uniform vec3 uBase, uBase2, uShrub, uShrub2;
uniform float uBorn;
uniform vec3 uSunDir;
${VSHADOW}
void main() {
  vec3 base = vec3(iPos.x, iPos.y + modelMatrix[3].y, iPos.z);
  float d = length(base + vec3(0.0, iPos.w * 0.5, 0.0) - uCamPos);
  float sn = swNear(iPar.z);
  float cut = swFar(iPar.z);
  bool show = uFar < 0.5 ? d < sn : (d >= sn && d < cut);
  float born = uFar < 0.5 ? iPar.w : uBorn;
  float g = clamp((uTime - born) / ${FADE.toFixed(2)}, 0.0, 1.0) * (1.0 - uTop);
  // thinning by a fixed per-tree rank: fewer, larger crowns with distance (same coverage), the dropped ones shrink away
  float keep = mix(1.0, ${KEEP_MIN.toFixed(2)}, smoothstep(${THIN0.toFixed(1)}, ${FAR0.toFixed(1)}, d)), rank = fract(iPar.z * 173.31);
  float up = 1.0;
  if (uFar > 0.5) {
    g *= smoothstep(cut, cut * 0.85, d);                                     // last 15 %: shrink down to nothing
    g *= smoothstep(keep, keep - 0.06, rank);
    up = min(inversesqrt(keep), 1.45);
  }
  if (!show || g <= 0.002) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  g = g * g * (3.0 - 2.0 * g);
  float s = iPar.z;
  float ang = s * 6.2831, ca = cos(ang), sa = sin(ang);
  bool trunkV = position.y < 0.0;                     // trunk vertices are tagged by y < 0
  vec3 p0 = vec3(position.x, abs(position.y), position.z);
  float kind = uFar > 0.5 ? iPar.w : uKind;
  bool con = abs(kind - 1.0) < 0.5;
  // crown tips: the outer ends of the spruce whorls / the protruding lobes of a broadleaf crown catch the sun
  vRim = trunkV ? 0.0 : con ? length(p0.xz) / max(1.02 - 0.86 * p0.y, 0.12) : length(p0 - vec3(0.0, 0.6, 0.0)) * 1.25 - 0.1;
  float w = iPar.x * (0.92 + 0.16 * fract(s * 7.3)) * mix(0.45, 1.0, g) * up * (con ? 1.0 : 1.2);
  vec3 p = p0;
  p.x *= fract(s * 5.1) > 0.5 ? 1.0 : -1.0;            // mirrored crowns: more variety from one mesh
  p.xz = mat2(ca, -sa, sa, ca) * p.xz * w;
  p.y *= iPos.w * g * mix(1.0, up, 0.5);
  vec3 wp = base - vec3(0.0, 0.4, 0.0) + p;     // trunk sunk 0.4 m into the drawn ground
  vec3 nn = normal; nn.x *= fract(s * 5.1) > 0.5 ? 1.0 : -1.0;
  nn.xz = mat2(ca, -sa, sa, ca) * nn.xz;
  vN = normalize(vec3(nn.x / w, nn.y / max(iPos.w * g, 0.1), nn.z / w));
  vW = wp; vY = abs(position.y);
  vObj = p + vec3(s * 97.0, 0.0, s * 61.0);            // metres, per-tree offset: leaf clusters
  vLeaf = trunkV || uFar > 0.5 ? 0.0 : 1.0 - smoothstep(110.0, 300.0, d);
  float sh = 0.86 + 0.12 * iPar.y + 0.08 * fract(s * 13.7);
  bool shrub = abs(kind - 2.0) < 0.5;
  vec3 styl = (shrub ? mix(uShrub, uShrub2, fract(s * 3.1)) : mix(uBase, uBase2, fract(s * 3.1))) * sh;
  vec3 photo = pow(iCol.rgb, vec3(2.2)) * sh;
  float pl = dot(photo, vec3(0.2126, 0.7152, 0.0722)), sl = dot(styl, vec3(0.2126, 0.7152, 0.0722));
  vec3 hinted = styl * clamp(pow(pl / max(sl, 1e-4), 0.35), 0.8, 1.15);        // species colour, brightness nudged by the photo
  hinted = mix(hinted, photo * (sl / max(pl, 1e-4)), 0.2);                      // and a little of its hue
  vC = trunkV ? vec3(0.05, 0.036, 0.024) : mix(styl, hinted, iCol.a);
  vec2 tl = treeLight(base);
  vSh = tl.r; vSky = mix(1.0, tl.g, 0.6);
  gl_Position = projectionMatrix * viewMatrix * curved(vec4(wp, 1.0));
}`;
const TREE_FRAG = /* glsl */`
uniform float uReflPass, uWaterLevel;
uniform vec3 uCamPos;
varying vec3 vW, vN, vC, vObj; varying float vY, vSh, vLeaf, vRim, vSky;
${NOISE3}
${ATMOS}
${LIGHT}
void main() {
#ifndef FAR
  if (uReflPass > 0.5 && vW.y < uWaterLevel) discard;
#endif
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  float alpha = 1.0, clump = 1.0;
#ifndef FAR
  if (vLeaf > 0.0) {
    // near: ~1 m foliage clumps; the silhouette is eaten away where the surface turns from the eye (alpha to coverage)
    float leaf = vn3(vObj * 1.1) * 0.6 + vn3(vObj * 2.9) * 0.4;
    float facing = abs(dot(n, normalize(uCamPos - vW)));
    float thr = vLeaf * (0.6 - facing * 0.55);
    alpha = clamp((leaf - thr) / max(fwidth(leaf), 1e-3) * 0.5 + 0.5, 0.0, 1.0);
    if (alpha < 0.02) discard;
    n = normalize(n + (vec3(leaf, fract(leaf * 7.13), fract(leaf * 3.71)) - 0.5) * 0.9 * vLeaf);
    clump = mix(1.0, 0.62 + 0.6 * leaf, vLeaf);
  }
#endif
  float sun = max(dot(n, uSunDir), 0.0) * vSh;
  float ao = 0.55 + 0.45 * clamp(vY, 0.0, 1.0);                       // self-shadow, crown base to tip
  float tip = smoothstep(0.55, 1.0, vRim) * sun;                      // sunlit tips, lighter and a bit yellower
  vec3 col = vC * reliefLight(n, vSh, vSky) * ao * clump * (1.0 + vec3(0.55, 0.5, 0.3) * tip);
  col = aerial(col, vW, uCamPos);
  gl_FragColor = vec4(col, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function mergeGeos(list) {
  let n = 0; for (const g of list) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), idx = []; let o = 0;
  for (const g0 of list) {
    const g = g0.index ? g0 : g0; const c = g.attributes.position.count;
    pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3);
    if (g.index) for (const i of g.index.array) idx.push(i + o); else for (let i = 0; i < c; i++) idx.push(i + o);
    o += c;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setIndex(idx);
  return out;
}
// unit trees: height 1 (scaled by the tree height), radius 1 (scaled by the crown radius). Trunk vertices carry y < 0.
function trunk(r, h) {
  const g = new THREE.CylinderGeometry(r, r * 1.3, h, 5, 1, true); g.translate(0, h / 2, 0);
  const p = g.attributes.position.array; for (let i = 1; i < p.length; i += 3) p[i] = -Math.max(p[i], 0.001);
  return g;
}
// share vertices (indexed): facets come from screen-space derivatives in the fragment shader, so the low-poly
// look costs no duplicated vertices (icosphere 240 -> 42 verts)
function weld(g) {
  const p = g.attributes.position.array, map = new Map(), pos = [], idx = [];
  const src = g.index ? g.index.array : Array.from({ length: p.length / 3 }, (_, i) => i);
  for (const i of src) {
    const k = `${p[3 * i].toFixed(4)},${p[3 * i + 1].toFixed(4)},${p[3 * i + 2].toFixed(4)}`;
    let v = map.get(k); if (v === undefined) { v = pos.length / 3; map.set(k, v); pos.push(p[3 * i], p[3 * i + 1], p[3 * i + 2]); }
    idx.push(v);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setIndex(idx); out.computeVertexNormals();
  return out;
}
function coniferGeo() {          // spruce: 6 drooping, jagged whorls (irregular rim), normals outward-up for soft shading
  const parts = []; let seed = 5;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const tiers = 6;
  for (let k = 0; k < tiers; k++) {
    const t = k / tiers, y0 = 0.1 + t * 0.78, y1 = Math.min(1.0, y0 + 0.3 - t * 0.08), r = 1.0 - t * 0.82, seg = 9;
    const pos = [0, y1, 0], idx = [];
    for (let i = 0; i < seg; i++) {         // ragged whorl: long drooping branch tips and short gaps
      const a = (i + rnd() * 0.6) / seg * Math.PI * 2, long = i % 2 === 0, rr = r * (long ? 0.95 + rnd() * 0.3 : 0.55 + rnd() * 0.2);
      pos.push(Math.cos(a) * rr, y0 - (long ? 0.03 + rnd() * 0.06 : 0.0), Math.sin(a) * rr);
    }
    for (let i = 0; i < seg; i++) idx.push(0, 1 + (i + 1) % seg, 1 + i);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    const nor = []; for (let i = 0; i < pos.length; i += 3) { const v = new THREE.Vector3(pos[i], 0.55, pos[i + 2]).normalize(); nor.push(v.x, v.y, v.z); }
    nor[0] = 0; nor[1] = 1; nor[2] = 0;
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    parts.push(g);
  }
  parts.push(weld(trunk(0.07, 0.2)));
  return mergeGeos(parts);
}
function coneLite() { const g = new THREE.ConeGeometry(0.92, 0.88, 6, 1, true); g.translate(0, 0.12 + 0.44, 0); return mergeGeos([weld(g)]); }
function biconeLite() {        // hexagonal dome: rounded like the near crown, 14 vertices
  const pos = [0, 0.2, 0], idx = [], rings = [[0.3, 0.72, 0], [0.58, 1.0, 0.5], [0.88, 0.6, 0]];
  for (const [y, r, o] of rings) for (let i = 0; i < 6; i++) { const a = (i + o) / 6 * Math.PI * 2; pos.push(Math.cos(a) * r, y, Math.sin(a) * r); }
  pos.push(0, 1.02, 0);
  const R = (k, i) => 1 + k * 6 + ((i % 6) + 6) % 6;
  for (let i = 0; i < 6; i++) {
    idx.push(0, R(0, i + 1), R(0, i), 19, R(2, i), R(2, i + 1));
    for (let k = 0; k < 2; k++) { const a = R(k, i), b = R(k, i + 1), c = R(k + 1, i), d = R(k + 1, i + 1); idx.push(a, b, c, b, d, c); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function blobGeo(cy, ry, withTrunk, seed, detail = 1) {
  // lumpy crown baked once: a union of 8 leafy lobes around the centre, read along each sphere direction (no per-vertex
  // noise in the shader); per-tree variety comes from rotation, mirroring and the crown/height ratio
  const g = weld(new THREE.IcosahedronGeometry(1, detail));
  const p = g.attributes.position.array;
  let s = seed;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const lobes = [[0, 0.25, 0, 0.62]];
  for (let k = 0; k < 7; k++) {
    const a = k / 7 * Math.PI * 2 + rnd() * 0.6, el = -0.25 + rnd() * 0.9, rr = 0.42 + rnd() * 0.12;
    lobes.push([Math.cos(a) * Math.cos(el) * rr, Math.sin(el) * rr, Math.sin(a) * Math.cos(el) * rr, 0.4 + rnd() * 0.16]);
  }
  let mx = 0; const rad = [];
  for (let i = 0; i < p.length; i += 3) {
    const dx = p[i], dy = p[i + 1], dz = p[i + 2]; let best = 0.3;
    for (const [cx, cy_, cz, r] of lobes) {
      const b = dx * cx + dy * cy_ + dz * cz, q = b * b - (cx * cx + cy_ * cy_ + cz * cz) + r * r;
      if (q > 0) best = Math.max(best, b + Math.sqrt(q));
    }
    rad.push(best); mx = Math.max(mx, best);
  }
  for (let i = 0, k = 0; i < p.length; i += 3, k++) {
    const f = rad[k] / mx;
    p[i] *= f; p[i + 1] = cy + p[i + 1] * f * ry; p[i + 2] *= f;
    if (p[i + 1] < 0.02) p[i + 1] = 0.02;
  }
  g.computeVertexNormals();
  const parts = [g]; if (withTrunk) parts.push(weld(trunk(0.1, cy)));
  return mergeGeos(parts);
}

const SHRUB = [[0.066, 0.104, 0.030], [0.078, 0.114, 0.034]];
function treeMaterial(base, base2, far = 0, born = 0, kind = 0) {
  // mid impostors: no discard anywhere (early depth test stays on), front faces only, no alpha to coverage
  return new THREE.ShaderMaterial({
    uniforms: { ...U, ...FU, uBase: { value: new THREE.Color(...base) }, uBase2: { value: new THREE.Color(...base2) },
      uShrub: { value: new THREE.Color(...SHRUB[0]) }, uShrub2: { value: new THREE.Color(...SHRUB[1]) }, uFar: { value: far }, uBorn: { value: born },
      uKind: { value: kind } },
    defines: far ? { FAR: 1 } : {},
    vertexShader: TREE_VERT, fragmentShader: TREE_FRAG, side: far ? THREE.FrontSide : THREE.DoubleSide, alphaToCoverage: !far,
  });
}

class TreeLayer {
  constructor(geo, mat, cap) {
    this.cap = cap;
    this.g = new THREE.InstancedBufferGeometry();
    this.g.index = geo.index; this.g.attributes.position = geo.attributes.position; this.g.attributes.normal = geo.attributes.normal;
    this.pos = new Float32Array(cap * 4); this.par = new Float32Array(cap * 4); this.col = new Uint8Array(cap * 4);
    this.aCol = new THREE.InstancedBufferAttribute(this.col, 4, true).setUsage(THREE.DynamicDrawUsage);
    this.aPos = new THREE.InstancedBufferAttribute(this.pos, 4).setUsage(THREE.DynamicDrawUsage);
    this.aPar = new THREE.InstancedBufferAttribute(this.par, 4).setUsage(THREE.DynamicDrawUsage);
    this.g.setAttribute('iPos', this.aPos); this.g.setAttribute('iPar', this.aPar); this.g.setAttribute('iCol', this.aCol);
    this.g.instanceCount = 0;
    this.mesh = new THREE.Mesh(this.g, mat); this.mesh.frustumCulled = false; this.n = 0;
  }
  grow() {
    const cap = this.cap * 2, p = new Float32Array(cap * 4), q = new Float32Array(cap * 4);
    const cc = new Uint8Array(cap * 4); cc.set(this.col); this.col = cc;
    this.aCol = new THREE.InstancedBufferAttribute(cc, 4, true).setUsage(THREE.DynamicDrawUsage); this.g.setAttribute('iCol', this.aCol);
    p.set(this.pos); q.set(this.par); this.pos = p; this.par = q; this.cap = cap;
    this.aPos = new THREE.InstancedBufferAttribute(p, 4).setUsage(THREE.DynamicDrawUsage);
    this.aPar = new THREE.InstancedBufferAttribute(q, 4).setUsage(THREE.DynamicDrawUsage);
    this.g.setAttribute('iPos', this.aPos); this.g.setAttribute('iPar', this.aPar);
  }
  commit() {
    this.g.instanceCount = this.n;
    this.aPos.clearUpdateRanges(); this.aPar.clearUpdateRanges();
    this.aPos.addUpdateRange(0, this.n * 4); this.aPar.addUpdateRange(0, this.n * 4);
    this.aCol.clearUpdateRanges(); this.aCol.addUpdateRange(0, this.n * 4); this.aCol.needsUpdate = true;
    this.aPos.needsUpdate = true; this.aPar.needsUpdate = true;
  }
}

// ---------------- tile decoding ----------------
async function fetchTile(id, base = DATA) {
  const r = await fetch(base + id + '.bin');
  if (!r.ok) throw new Error(r.status);
  const ds = r.body.pipeThrough(new DecompressionStream('gzip'));
  return new Response(ds).arrayBuffer();
}

function decode(buf) {
  const dv = new DataView(buf);
  const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
  if (magic !== 'FST3' && magic !== 'FST4') throw new Error('bad tile ' + magic);
  const v4 = magic === 'FST4';
  const Ek = dv.getUint16(4, true), Nk = dv.getUint16(6, true), n = dv.getUint32(8, true), G = dv.getUint16(12, true), C = dv.getUint16(14, true);
  const cell = dv.getFloat32(16, true), gmin = dv.getInt32(20, true);
  let o = 24;
  const counts = new Uint16Array(buf.slice(o, o + 128)); o += 128;
  const qx = new Uint8Array(buf, o, n); o += n; const qz = new Uint8Array(buf, o, n); o += n;
  const dg = new Int8Array(buf, o, n); o += n; const qh = new Uint8Array(buf, o, n); o += n; const qb = new Uint8Array(buf, o, n); o += n;
  const c565 = v4 ? new Uint16Array(buf.slice(o, o + 2 * n)) : null; if (v4) o += 2 * n;
  const gdel = new Int16Array(buf.slice(o, o + 2 * G * G)); o += 2 * G * G;
  const can = new Uint8Array(buf, o, G * G); o += G * G;
  const cov = new Uint8Array(buf, o, C * C); o += C * C;
  const C2 = C >> 1, con = new Uint8Array(buf, o, C2 * C2); o += C2 * C2;
  const crgb = v4 ? new Uint8Array(buf, o, 64 * 64 * 3) : null;
  const ground = new Float32Array(G * G);
  for (let j = 0; j < G; j++) { let acc = 0; for (let i = 0; i < G; i++) { acc += gdel[j * G + i]; ground[j * G + i] = (acc + gmin) / 10; } }
  const gAt = (x, z) => {      // bilinear grid ground, x east / z south in metres from the NW corner
    const fx = Math.min(Math.max(x / cell, 0), G - 1.0001), fz = Math.min(Math.max(z / cell, 0), G - 1.0001);
    const i = Math.floor(fx), j = Math.floor(fz), a = fx - i, b = fz - j, k = j * G + i;
    return (ground[k] * (1 - a) + ground[k + 1] * a) * (1 - b) + (ground[k + G] * (1 - a) + ground[k + G + 1] * a) * b;
  };
  // trees -> local frame
  const x0 = Ek * 1000 - E0, z0 = -((Nk + 1) * 1000 - N0);     // NW corner in local coords
  const T = { x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), h: new Float32Array(n), r: new Float32Array(n),
    t: new Uint8Array(n), s: new Float32Array(n), seed: new Float32Array(n), cellStart: new Uint32Array(65) };
  let k = 0;
  for (let c = 0; c < 64; c++) {
    T.cellStart[c] = k;
    const cx = (c & 7) * 125, cz = (c >> 3) * 125;
    for (let e = k + counts[c]; k < e; k++) {
      const xm = cx + qx[k] * 0.5, zm = cz + qz[k] * 0.5;
      T.x[k] = x0 + xm; T.z[k] = z0 + zm; T.y[k] = gAt(xm, zm) + dg[k] * 0.2;
      T.h[k] = qh[k] * 0.25; T.r[k] = (qb[k] >> 4) * 0.5; T.t[k] = (qb[k] >> 2) & 3; T.s[k] = (qb[k] & 3) / 3;
      const hs = Math.sin(xm * 12.9898 + zm * 78.233 + Ek) * 43758.5453; T.seed[k] = hs - Math.floor(hs);
    }
  }
  T.cellStart[64] = k;
  T.col = new Uint8Array(n * 4);
  if (c565) for (let q = 0; q < n; q++) { const c = c565[q]; T.col[4 * q] = (c >> 11) << 3 | 4; T.col[4 * q + 1] = ((c >> 5) & 63) << 2 | 2; T.col[4 * q + 2] = (c & 31) << 3 | 4; T.col[4 * q + 3] = 255; }
  T.iso = new Uint8Array(n);       // not under the canopy shell (coverage below the shell's edge threshold)
  for (let q = 0; q < n; q++) {
    const i = Math.min(C - 1, Math.floor((T.x[q] - x0) / 1000 * C)), j = Math.min(C - 1, Math.floor((T.z[q] - z0) / 1000 * C));
    T.iso[q] = cov[j * C + i] < 0.36 * 255 ? 1 : 0;
  }
  // coverage + conifer share texture (RG), conifer upsampled from C/2
  const tex = new Uint8Array(C * C * 4);
  for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) {
    const q = (j * C + i) * 4; tex[q] = cov[j * C + i]; tex[q + 1] = con[(j >> 1) * C2 + (i >> 1)]; tex[q + 3] = 255;
  }
  const ctex = new Uint8Array(64 * 64 * 4);
  for (let q = 0; q < 4096; q++) { if (crgb) { ctex[4 * q] = crgb[3 * q]; ctex[4 * q + 1] = crgb[3 * q + 1]; ctex[4 * q + 2] = crgb[3 * q + 2]; } else { ctex[4 * q] = 40; ctex[4 * q + 1] = 58; ctex[4 * q + 2] = 38; } ctex[4 * q + 3] = 255; }
  return { Ek, Nk, n, G, C, cell, ground, can, cov, tex, ctex, T, x0, z0, gAt, size: 1000 };
}

function shellGeometry(d) {
  const { G, C, cell, ground, can, cov } = d; const S = d.size;
  const covAt = (x, z) => {     // bilinear coverage 0..1
    const fx = Math.min(Math.max(x / S * C - 0.5, 0), C - 1.0001), fz = Math.min(Math.max(z / S * C - 0.5, 0), C - 1.0001);
    const i = Math.floor(fx), j = Math.floor(fz), a = fx - i, b = fz - j, k = j * C + i;
    return ((cov[k] * (1 - a) + cov[k + 1] * a) * (1 - b) + (cov[k + C] * (1 - a) + cov[k + C + 1] * a) * b) / 255;
  };
  const NV = G * G;
  const forest = new Uint8Array(NV);
  let any = false;
  const pos = new Float32Array(NV * 3), gnd = new Float32Array(NV), uv = new Float32Array(NV * 2);
  let ymin = 1e9, ymax = -1e9;
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const v = j * G + i, x = i * cell, z = j * cell;
    // forest vertex if any coverage within half a cell
    let c = 0; const e = cell * 0.4; for (const [dx, dz] of [[0, 0], [-e, 0], [e, 0], [0, -e], [0, e]]) c = Math.max(c, covAt(x + dx, z + dz));
    const f = c > 0.22 && can[v] > 8 && can[v] < 255; forest[v] = f; any ||= f;
    const top = f ? ground[v] + can[v] * 0.25 * (0.75 + 0.25 * Math.min(1, c * 1.6)) : ground[v] - 2.5;
    pos[3 * v] = x; pos[3 * v + 1] = top; pos[3 * v + 2] = z; gnd[v] = ground[v];
    uv[2 * v] = x / S; uv[2 * v + 1] = z / S;
    ymin = Math.min(ymin, ground[v]); ymax = Math.max(ymax, top);
  }
  if (!any) return null;
  const nor = new Float32Array(NV * 3);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const v = j * G + i;
    const hl = pos[3 * (j * G + Math.max(i - 1, 0)) + 1], hr = pos[3 * (j * G + Math.min(i + 1, G - 1)) + 1];
    const hu = pos[3 * (Math.max(j - 1, 0) * G + i) + 1], hd = pos[3 * (Math.min(j + 1, G - 1) * G + i) + 1];
    const nx = -(hr - hl) / (2 * cell), nz = -(hd - hu) / (2 * cell), l = Math.hypot(nx, 1, nz);
    nor[3 * v] = nx / l; nor[3 * v + 1] = 1 / l; nor[3 * v + 2] = nz / l;
  }
  // two index LODs (stride 1 and 2): only quads that touch a forest vertex
  const quads = (st) => {
    const idx = [];
    for (let j = 0; j + st < G; j += st) for (let i = 0; i + st < G; i += st) {
      const a = j * G + i, b = a + st, c = a + st * G, e = c + st;
      if (!(forest[a] || forest[b] || forest[c] || forest[e])) continue;
      if (can[a] === 255 || can[b] === 255 || can[c] === 255 || can[e] === 255) continue;
      idx.push(a, c, b, b, c, e);
    }
    return idx;
  };
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('aGround', new THREE.BufferAttribute(gnd, 1));
  const i1 = quads(1), i2 = quads(2);
  g.userData.lod = [new THREE.Uint16BufferAttribute(i1, 1), new THREE.Uint16BufferAttribute(i2, 1)];
  g.setIndex(g.userData.lod[0]);
  g.userData.ymin = ymin; g.userData.ymax = ymax;
  return g;
}

// distance from point p to triangle abc in the xz plane (0 inside)
function triDist(px, pz, ax, az, bx, bz, cx, cz) {
  const d1 = (px - bx) * (az - bz) - (ax - bx) * (pz - bz), d2 = (px - cx) * (bz - cz) - (bx - cx) * (pz - cz), d3 = (px - ax) * (cz - az) - (cx - ax) * (pz - az);
  if (!((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))) return 0;
  const seg = (x0, z0, x1, z1) => { const dx = x1 - x0, dz = z1 - z0, l = dx * dx + dz * dz; let u = l > 0 ? ((px - x0) * dx + (pz - z0) * dz) / l : 0; u = Math.min(1, Math.max(0, u)); return Math.hypot(px - x0 - u * dx, pz - z0 - u * dz); };
  return Math.min(seg(ax, az, bx, bz), seg(bx, bz, cx, cz), seg(cx, cz, ax, az));
}

// ---------------- exact ground: the same triangles the terrain draws ----------------
function nodeGrid(n) {
  const q = n.qm;
  if (n._fg && n._fg.pos === q.pos) return n._fg;
  const P = q.pos, I = q.idx, G = 24;
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (let i = 0; i < q.n; i++) { const x = P[3 * i], z = P[3 * i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  const sx = G / (x1 - x0 + 1e-3), sz = G / (z1 - z0 + 1e-3), lists = Array.from({ length: G * G }, () => []);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    if (I[t] >= q.n || I[t + 1] >= q.n || I[t + 2] >= q.n) continue;     // skirts
    const i0 = Math.max(0, Math.floor((Math.min(P[a], P[b], P[c]) - x0) * sx)), i1 = Math.min(G - 1, Math.floor((Math.max(P[a], P[b], P[c]) - x0) * sx));
    const j0 = Math.max(0, Math.floor((Math.min(P[a + 2], P[b + 2], P[c + 2]) - z0) * sz)), j1 = Math.min(G - 1, Math.floor((Math.max(P[a + 2], P[b + 2], P[c + 2]) - z0) * sz));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) lists[j * G + i].push(t);
  }
  n._fg = { pos: P, G, x0, z0, sx, sz, lists };
  return n._fg;
}
function meshHeight(n, x, z) {          // world-local x, z -> rendered terrain height or null
  const g = nodeGrid(n), P = n.qm.pos, I = n.qm.idx, lx = x - n.cx, lz = z - n.cz;
  const i = Math.floor((lx - g.x0) * g.sx), j = Math.floor((lz - g.z0) * g.sz);
  if (i < 0 || j < 0 || i >= g.G || j >= g.G) return null;
  for (const t of g.lists[j * g.G + i]) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ax = P[a], az = P[a + 2], bx = P[b], bz = P[b + 2], cx = P[c], cz = P[c + 2];
    const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (det === 0) continue;
    const l0 = ((bz - cz) * (lx - cx) + (cx - bx) * (lz - cz)) / det, l1 = ((cz - az) * (lx - cx) + (ax - cx) * (lz - cz)) / det, l2 = 1 - l0 - l1;
    if (l0 >= -1e-5 && l1 >= -1e-5 && l2 >= -1e-5) return l0 * P[a + 1] + l1 * P[b + 1] + l2 * P[c + 1];
  }
  return null;
}

export class Forest {
  constructor(scene, terrain, renderer) {
    this.terrain = terrain; this.renderer = renderer || null;
    this.group = new THREE.Group(); scene.add(this.group);
    this.shellGroup = new THREE.Group(); this.group.add(this.shellGroup);
    this.index = null; this.tiles = new Map(); this.queue = []; this.inflight = 0;
    this.total = 0; this.busy = true; this.enabled = true;
    this.shellMat = new THREE.ShaderMaterial({ uniforms: { ...U, ...FU, uCov: { value: null }, uCol: { value: null }, uBroad: { value: new THREE.Color(0.060, 0.104, 0.029) }, uConif: { value: new THREE.Color(0.034, 0.055, 0.027) }, uBlock: { value: 0 }, uBorn: { value: 0 } }, vertexShader: SHELL_VERT, fragmentShader: SHELL_FRAG });
    // broadleaf (finer sphere: the vertex shader carves per-tree leafy lobes), conifer, shrub/hedge
    const geos = [blobGeo(0.62, 0.42, true, 7, 2), coniferGeo(), blobGeo(0.5, 0.5, false, 11, 1)];
    // species colours (linear; sRGB about 62/92/40 beech-maple, 36/54/38 spruce-fir, 70/92/45 shrubs); the photo is only a hint
    this.cols = [[[0.062, 0.110, 0.030], [0.078, 0.124, 0.034]], [[0.036, 0.058, 0.028], [0.044, 0.066, 0.032]], SHRUB];
    this.layers = [];
    for (let t = 0; t < 3; t++) this.layers.push(new TreeLayer(geos[t], treeMaterial(this.cols[t][0], this.cols[t][1], 0, 0, t), 8192));
    this.lite = [biconeLite(), coneLite()];      // mid impostors: broadleaf+shrub, conifer
    this.farGroup = new THREE.Group(); this.group.add(this.farGroup);
    for (const L of this.layers) this.group.add(L.mesh);
    // app.js toggles forest.mat.visible
    const grp = this.group; this.mat = { get visible() { return grp.visible; }, set visible(v) { grp.visible = v; } };
    this.lastSel = { x: 1e9, z: 1e9, y: 0, dx: 0, dz: 0, n: -1 };
    this.prevCam = null; this.vel = new THREE.Vector3(); this.pred = new THREE.Vector3();
    this.frustum = new THREE.Frustum(); this._m = new THREE.Matrix4(); this._s = new THREE.Sphere();
    this.version = 0;
    this.blocks = new Map(); this.bIndex = null; this.bInflight = 0;
    fetch(BLOCKS + 'index.json').then((r) => r.ok ? r.json() : { blocks: {} }).then((j) => { this.bIndex = j.blocks || {}; }).catch(() => { this.bIndex = {}; });
    fetch(DATA + 'index.json').then((r) => r.ok ? r.json() : { tiles: {} }).then((j) => { this.index = j.tiles || {}; })
      .catch(() => { this.index = {}; });
  }

  // tile ids (EEEE-NNNN, km of the SW corner) whose square is within r of local point p
  tilesNear(p, r, out) {
    const E = p.x + E0, N = N0 - p.z;
    for (let ek = Math.floor((E - r) / 1000); ek <= Math.floor((E + r) / 1000); ek++)
      for (let nk = Math.floor((N - r) / 1000); nk <= Math.floor((N + r) / 1000); nk++) {
        const dx = Math.max(ek * 1000 - E, 0, E - ek * 1000 - 1000), dn = Math.max(nk * 1000 - N, 0, N - nk * 1000 - 1000);
        const d = Math.hypot(dx, dn); if (d > r) continue;
        const id = `${ek}-${nk}`; const prev = out.get(id); if (prev === undefined || d < prev) out.set(id, d);
      }
    return out;
  }

  update(camera) {
    if (!this.enabled || !this.index) return;
    const now = performance.now() / 1000, cam = camera.position;
    // camera velocity (smoothed) -> predicted position for prefetching
    if (this.prevCam) {
      const dt = Math.max(now - this.prevT, 1e-3);
      const v = new THREE.Vector3().subVectors(cam, this.prevCam).divideScalar(dt);
      if (v.length() > 3000) v.set(0, 0, 0);         // teleport (preset jump)
      this.vel.lerp(v, Math.min(1, dt * 3));
    }
    this.prevCam = (this.prevCam || new THREE.Vector3()).copy(cam); this.prevT = now;
    const ahead = this.vel.clone().multiplyScalar(LOOKAHEAD); if (ahead.length() > 4000) ahead.setLength(4000);
    this.pred.copy(cam).add(ahead);
    // wanted tiles: shell radius around the camera, plus a tree-radius bubble around the predicted position
    const want = this.tilesNear(cam, SHELL_R, new Map());
    const nearWant = this.tilesNear(this.pred, SW1 + 1200, new Map());
    this.tilesNear(cam, SW1 + 900, nearWant);
    for (const [id, d] of nearWant) want.set(id, Math.min(want.get(id) ?? 1e9, d * 0.25));   // near tiles first
    const pending = [];
    for (const [id, d] of want) {
      if (!(id in this.index)) continue;
      const t = this.tiles.get(id);
      if (t) { t.used = now; continue; }
      pending.push([d, id]);
    }
    pending.sort((a, b) => a[0] - b[0]);
    for (const [, id] of pending) {
      if (this.inflight >= MAX_FETCH) break;
      const t = { id, state: 1, used: now };
      this.tiles.set(id, t); this.inflight++;
      fetchTile(id).then((buf) => { t.buf = buf; t.state = 2; this.queue.push(t); })
        .catch(() => { t.state = 4; }).finally(() => { this.inflight--; });
    }
    // decode + build, time-sliced (nearest first)
    const t0 = performance.now();
    if (this.queue.length > 1) this.queue.sort((a, b) => (want.get(a.id) ?? 1e9) - (want.get(b.id) ?? 1e9));
    while (this.queue.length && performance.now() - t0 < BUILD_MS) this.build(this.queue.shift(), now);
    this.busy = this.inflight > 0 || this.queue.length > 0 || pending.some(([d]) => d < SHELL_R * 0.5);
    // evict far tiles
    if ((this.evictTick = (this.evictTick || 0) + 1) % 90 === 0) {
      for (const [id, t] of this.tiles) if (t.state === 3 && now - t.used > 20) this.drop(id, t);
    }
    // shell LOD + visibility
    camera.updateMatrixWorld();
    this._m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this._m);
    for (const t of this.tiles.values()) {
      if (!t.shell) continue;
      const g = t.shell.geometry, d = Math.hypot(t.cx - cam.x, t.cz - cam.z) - 707;
      const want2 = d > 1600 ? 1 : 0;
      if (g.index !== g.userData.lod[want2]) g.setIndex(g.userData.lod[want2]);
      this._s.center.set(t.cx, (g.userData.ymin + g.userData.ymax) / 2, t.cz); this._s.radius = 760 + (g.userData.ymax - g.userData.ymin) / 2;
      t.shell.visible = d < HANDR && this.frustum.intersectsSphere(this._s);
    }
    // pixels per metre at 1 m distance (crown size test), and the photo gain that undoes the renderer exposure
    if (this.renderer) {
      const h = this.renderer.getDrawingBufferSize(this._v2 ||= new THREE.Vector2()).y;
      FU.uPx.value = camera.projectionMatrix.elements[5] * h * 0.5;
    }
    this.houseCheck(cam);
    // mid impostors: one static instanced mesh pair per tile, built when the tile comes within reach
    let built = 0;
    for (const t of this.tiles.values()) {
      if (t.state !== 3) continue;
      const d = Math.hypot(t.cx - cam.x, t.cz - cam.z) - 707;
      if (!t.far && d < FAR1 + 900 && built < 2) { this.buildFar(t); built++; }
      else if (t.far && d > FAR1 + 2500) this.dropFar(t);
      if (!t.far) continue;
      const g = t.d.ground, ymin = t.gmin, ymax = t.gmax;
      this._s.center.set(t.cx, (ymin + ymax) / 2 + 20, t.cz); this._s.radius = 760 + (ymax - ymin) / 2;
      const vis = d < FAR1 && d + 1414 > SW0 && this.frustum.intersectsSphere(this._s);
      // rank thinning (same keep() as the vertex shader, at this tile's nearest point): skip the dropped instances
      const sm = Math.min(1, Math.max(0, (d - THIN0) / (FAR0 - THIN0))), keep = 1 - (1 - KEEP_MIN) * sm * sm * (3 - 2 * sm);
      for (const m of t.far) {
        const R = m.userData.rk; let lo = 0, hi = R.length;
        while (lo < hi) { const md = (lo + hi) >> 1; if (R[md] < keep) lo = md + 1; else hi = md; }
        m.geometry.instanceCount = lo; m.visible = vis && lo > 0;
      }
    }
    const tv = this.terrain ? this.terrain.version : 0;
    if (this.terrain && (tv !== this._alignTv || (this.evictTick % 20) === 0)) {
      this._alignTv = tv; this.refreshNodes();
      for (const t of this.tiles.values()) if (t.state === 3 && Math.hypot(t.cx - cam.x, t.cz - cam.z) < 5000) this.alignShell(t);
    }
    if ((this.evictTick % 6) === 0 && this.terrain?.heightAt) {
      const gh = this.terrain.heightAt(cam.x, cam.z); if (gh != null) this._agl = cam.y - gh;
    }
    const vd = new THREE.Vector3(); camera.getWorldDirection(vd);
    const sst = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    FU.uTop.value = sst(0.80, 0.96, -vd.y) * sst(700, 1200, this._agl ?? 0);
    this.updateBlocks(cam);
    this.selectTrees(cam, camera);
  }

  build(t, now) {
    let d;
    try { d = decode(t.buf); } catch (e) { console.warn('forest tile', t.id, e); t.state = 4; return; }
    t.buf = null; t.d = d; t.state = 3; t.born = U.uTime.value;
    t.cx = d.x0 + 500; t.cz = d.z0 + 500;
    const g = shellGeometry(d);
    if (g) {
      const tex = new THREE.DataTexture(d.tex, d.C, d.C, THREE.RGBAFormat);
      tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
      const ct = new THREE.DataTexture(d.ctex, 64, 64, THREE.RGBAFormat);
      ct.magFilter = THREE.LinearFilter; ct.minFilter = THREE.LinearFilter; ct.colorSpace = THREE.NoColorSpace; ct.needsUpdate = true;
      const m = this.shellMat.clone();
      m.uniforms = { ...U, ...FU, uCov: { value: tex }, uCol: { value: ct }, uBroad: { value: new THREE.Color(0.060, 0.104, 0.029) }, uConif: { value: new THREE.Color(0.034, 0.055, 0.027) }, uBlock: { value: 0 }, uBorn: { value: t.born } };
      t.ctex = ct;
      const mesh = new THREE.Mesh(g, m);
      mesh.position.set(d.x0, 0, d.z0); mesh.matrixAutoUpdate = false; mesh.updateMatrix(); mesh.frustumCulled = false;
      t.shell = mesh; t.tex = tex; this.shellGroup.add(mesh);
    }
    this.version++;
  }

  // 4x4 km canopy blocks: forest continues to the horizon (one draw call per 16 km2)
  updateBlocks(cam) {
    if (!this.bIndex) return;
    const E = cam.x + E0, N = N0 - cam.z, now = U.uTime.value;
    const want = [];
    for (const id in this.bIndex) {
      const Eb = +id.slice(0, 4) * 1000, Nb = +id.slice(5) * 1000;
      const dx = Math.max(Eb - E, 0, E - Eb - 4000), dn = Math.max(Nb - N, 0, N - Nb - 4000), d = Math.hypot(dx, dn);
      const b = this.blocks.get(id);
      if (b) {
        b.used = now;
        if (b.mesh) {
          const far = d > 15000 ? 1 : 0, g = b.mesh.geometry;
          if (g.index !== g.userData.lod[far]) g.setIndex(g.userData.lod[far]);
          this._s.center.set(Eb - E0 + 2000, (g.userData.ymin + g.userData.ymax) / 2, -(Nb + 2000 - N0)); this._s.radius = 2900 + (g.userData.ymax - g.userData.ymin) / 2;
          b.mesh.visible = d < BLOCK_R && d + 5700 > HANDR && this.frustum.intersectsSphere(this._s);
        }
      } else if (d < BLOCK_R) want.push([d, id]);
    }
    want.sort((a, b) => a[0] - b[0]);
    for (const [, id] of want) {
      if (this.bInflight >= 3) break;
      const b = { state: 1, used: now }; this.blocks.set(id, b); this.bInflight++;
      fetchTile(id, BLOCKS).then((buf) => this.buildBlock(b, buf)).catch((e) => { b.state = 4; console.warn('forest block', id, e); }).finally(() => { this.bInflight--; });
    }
  }

  buildBlock(b, buf) {
    const dv = new DataView(buf);
    const Ek = dv.getUint16(4, true), Nk = dv.getUint16(6, true), G = dv.getUint16(8, true), C = dv.getUint16(10, true), cell = dv.getFloat32(12, true), gmin = dv.getInt32(16, true);
    let o = 20;
    const gdel = new Int16Array(buf.slice(o, o + 2 * G * G)); o += 2 * G * G;
    const can = new Uint8Array(buf, o, G * G); o += G * G;
    const cov = new Uint8Array(buf, o, C * C); o += C * C;
    const con = new Uint8Array(buf, o, 64 * 64); o += 64 * 64;
    const rgb = new Uint8Array(buf, o, 64 * 64 * 3);
    const ground = new Float32Array(G * G);
    for (let j = 0; j < G; j++) { let acc = 0; for (let i = 0; i < G; i++) { acc += gdel[j * G + i]; ground[j * G + i] = (acc + gmin) / 10; } }
    const tex = new Uint8Array(C * C * 4), ctex = new Uint8Array(64 * 64 * 4);
    for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) { const q = (j * C + i) * 4; tex[q] = cov[j * C + i]; tex[q + 1] = con[(j >> 1) * 64 + (i >> 1)]; tex[q + 3] = 255; }
    for (let q = 0; q < 4096; q++) { ctex[4 * q] = rgb[3 * q]; ctex[4 * q + 1] = rgb[3 * q + 1]; ctex[4 * q + 2] = rgb[3 * q + 2]; ctex[4 * q + 3] = 255; }
    const g = shellGeometry({ G, C, cell, ground, can, cov, size: 4000 });
    b.state = 3;
    if (!g) return;
    const mk = (data, n) => { const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
    const m = this.shellMat.clone();
    m.uniforms = { ...U, ...FU, uCov: { value: mk(tex, C) }, uCol: { value: mk(ctex, 64) }, uBroad: { value: new THREE.Color(0.060, 0.104, 0.029) }, uConif: { value: new THREE.Color(0.034, 0.055, 0.027) }, uBlock: { value: 1 }, uBorn: { value: U.uTime.value } };
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(Ek * 1000 - E0, 0, -((Nk + 4) * 1000 - N0)); mesh.matrixAutoUpdate = false; mesh.updateMatrix(); mesh.frustumCulled = false; mesh.visible = false;
    b.mesh = mesh; this.shellGroup.add(mesh);
  }

  buildFar(t) {
    const T = t.d.T, n = t.d.n;
    if (t.gmin === undefined) { let a = 1e9, b = -1e9; for (const v of t.d.ground) { if (v < a) a = v; if (v > b) b = v; } t.gmin = a; t.gmax = b + 40; }
    t.far = [];
    for (const kind of [0, 1]) {         // 0: broadleaf + shrub (bicone), 1: conifer (cone)
      const ord = []; for (let k = 0; k < n; k++) if ((T.t[k] === 1) === (kind === 1) && !(t.inB && t.inB[k])) ord.push(k);
      const m = ord.length;
      if (!m) continue;
      const P = new Float32Array(m * 4), Q = new Float32Array(m * 4), K = new Uint8Array(m * 4); let o = 0;
      const rank = (k) => { const v = T.seed[k] * 173.31; return v - Math.floor(v); };   // = the shader's thinning rank
      ord.sort((a, b) => rank(a) - rank(b));            // lowest rank first: distant tiles draw only the kept prefix
      for (const k of ord) {
        P[o] = T.x[k]; P[o + 1] = T.y[k]; P[o + 2] = T.z[k]; P[o + 3] = Math.max(T.h[k], 1.5);
        Q[o] = T.r[k]; Q[o + 1] = T.s[k]; Q[o + 2] = T.seed[k]; Q[o + 3] = T.t[k];
        K[o] = T.col[4 * k]; K[o + 1] = T.col[4 * k + 1]; K[o + 2] = T.col[4 * k + 2]; K[o + 3] = T.col[4 * k + 3];
        o += 4;
      }
      const src = this.lite[kind], g = new THREE.InstancedBufferGeometry();
      g.index = src.index; g.attributes.position = src.attributes.position; g.attributes.normal = src.attributes.normal;
      g.setAttribute('iPos', new THREE.InstancedBufferAttribute(P, 4)); g.setAttribute('iPar', new THREE.InstancedBufferAttribute(Q, 4)); g.setAttribute('iCol', new THREE.InstancedBufferAttribute(K, 4, true));
      g.instanceCount = m;
      const c = this.cols[kind === 1 ? 1 : 0];
      const mesh = new THREE.Mesh(g, treeMaterial(c[0], c[1], 1, t.born));
      mesh.position.y = t.off || 0; mesh.matrixAutoUpdate = false; mesh.updateMatrix(); mesh.frustumCulled = false; mesh.visible = false;
      mesh.userData.n = m; mesh.userData.rk = Float32Array.from(ord, rank); this.farGroup.add(mesh); t.far.push(mesh);
    }
  }

  dropFar(t) {
    for (const m of t.far) { this.farGroup.remove(m); m.geometry.dispose(); m.material.dispose(); }
    t.far = null;
  }

  drop(id, t) {
    if (t.far) this.dropFar(t);
    if (t.shell) { this.shellGroup.remove(t.shell); t.shell.geometry.dispose(); t.shell.material.dispose(); t.tex.dispose(); t.ctex?.dispose(); }
    this.tiles.delete(id); this.version++;
  }

  // finest drawn terrain node under (x, z) and its height there
  groundAt(x, z, hint) {
    if (hint && hint.mesh && hint.qm && this._drawnSet.has(hint)) { const y = meshHeight(hint, x, z); if (y != null) return [y, hint]; }
    for (const n of this._nodes) {
      if (x < n.box.min.x || x > n.box.max.x || z < n.box.min.z || z > n.box.max.z) continue;
      const y = meshHeight(n, x, z); if (y != null) return [y, n];
    }
    return null;
  }

  refreshNodes() {
    const drawn = this.terrain?.drawn || [];
    this._nodes = drawn.map((m) => m.userData.node).filter((n) => n && n.qm).sort((a, b) => b.z - a.z);
    this._drawnSet = new Set(this._nodes);
  }

  // per 125 m cell: tree heights on the rendered mesh, cached until a finer/other terrain tile takes over that cell
  cellGround(t, c, ccx, ccz) {
    const T = t.d.T, a = T.cellStart[c], b = T.cellStart[c + 1];
    const top = this.groundAt(ccx, ccz, null);
    const node = top ? top[1] : null;
    t.gc ||= new Array(64);
    const e = t.gc[c];
    if (e && e.node === node && (!node || e.mesh === node.mesh)) return e.ys;
    const ys = new Float32Array(b - a);
    let hint = node, off = t.off || 0;
    for (let k = a; k < b; k++) {
      const r = this.terrain ? this.groundAt(T.x[k], T.z[k], hint) : null;
      if (r) { ys[k - a] = r[0]; hint = r[1]; } else ys[k - a] = T.y[k] + off;
    }
    t.gc[c] = { node, mesh: node && node.mesh, ys };
    return ys;
  }

  // shell: shift each near tile by the median (rendered terrain - DTM) so its skirts meet the drawn ground
  alignShell(t) {
    const d = t.d, diffs = [];
    for (const [fx, fz] of [[0.5, 0.5], [0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8]]) {
      const r = this.groundAt(d.x0 + fx * 1000, d.z0 + fz * 1000, null);
      if (r) diffs.push(r[0] - d.gAt(fx * 1000, fz * 1000));
    }
    if (!diffs.length) return;
    diffs.sort((p, q) => p - q); t.off = diffs[diffs.length >> 1];
    if (t.shell && Math.abs(t.shell.position.y - t.off) > 0.05) { t.shell.position.y = t.off; t.shell.updateMatrix(); }
    if (t.far) for (const m of t.far) if (Math.abs(m.position.y - t.off) > 0.05) { m.position.y = t.off; m.updateMatrix(); }
  }

  // ---- last guard against trees in houses: roof outlines of the loaded buildings layer ----
  // buildings2.js exposes footprints(); buildings.js (v1): roof-facing triangles of each loaded chunk mesh
  footprints() {
    const B = window.buildings; if (!B) return [];
    if (typeof B.footprints === 'function') return B.footprints();
    const out = []; this._fp ||= new WeakMap();
    for (const c of B.chunks?.values() || []) {
      if (c.state !== 2 || !c.mesh) continue;
      let tris = this._fp.get(c.mesh);
      if (!tris) {
        const P = c.mesh.geometry.attributes.position.array, Nn = c.mesh.geometry.attributes.normal.array, a = [];
        for (let v = 0; v + 2 < P.length / 3; v += 3) if (Nn[3 * v + 1] > 0.3) a.push(P[3 * v], P[3 * v + 2], P[3 * v + 3], P[3 * v + 5], P[3 * v + 6], P[3 * v + 8]);
        tris = Float32Array.from(a); this._fp.set(c.mesh, tris);
      }
      out.push({ key: c.key, ox: c.mesh.position.x, oz: c.mesh.position.z, tris });
    }
    return out;
  }

  houseCheck(cam) {
    if ((this._hTick = (this._hTick || 0) + 1) % 15 !== 1 && !this._hTodo?.length) return;
    if (this._hTick % 15 === 1) {
      const fps = this.footprints(); let sig = fps.length; for (const f of fps) sig += f.tris.length * 1e-6;
      this._fpList = fps;
      if (sig !== this._hSig) { this._hSig = sig; for (const t of this.tiles.values()) t.hSig = -1; }
      this._hTodo = [...this.tiles.values()].filter((t) => t.state === 3 && t.hSig !== sig && Math.hypot(t.cx - cam.x, t.cz - cam.z) < 6000);
    }
    const t0 = performance.now();
    while (this._hTodo.length && performance.now() - t0 < 3) {
      const t = this._hTodo.pop(); if (t.state !== 3) continue;
      t.hSig = this._hSig;
      const r = this.markHouses(t);
      if (r.changed) { if (t.far) this.dropFar(t); this.version++; }
    }
    let n0 = 0, n1 = 0; for (const t of this.tiles.values()) { n0 += t.house0 || 0; n1 += t.house1 || 0; }
    this.houses = { inside: n0, nearWall: n1 };     // trees the runtime check removed (inside a roof / within HOUSE_DIL)
  }

  markHouses(t) {
    const T = t.d.T, n = t.d.n, x0 = t.d.x0, z0 = t.d.z0, S = 1000, GC = 100, cs = S / GC, D = HOUSE_DIL;
    const grid = new Map();
    for (const f of this._fpList || []) {
      const P = f.tris;
      for (let i = 0; i < P.length; i += 6) {
        const ax = P[i] + f.ox - x0, az = P[i + 1] + f.oz - z0, bx = P[i + 2] + f.ox - x0, bz = P[i + 3] + f.oz - z0, cx = P[i + 4] + f.ox - x0, cz = P[i + 5] + f.oz - z0;
        const i0 = Math.floor((Math.min(ax, bx, cx) - D) / cs), i1 = Math.floor((Math.max(ax, bx, cx) + D) / cs);
        const j0 = Math.floor((Math.min(az, bz, cz) - D) / cs), j1 = Math.floor((Math.max(az, bz, cz) + D) / cs);
        if (i1 < 0 || j1 < 0 || i0 >= GC || j0 >= GC) continue;
        for (let j = Math.max(j0, 0); j <= Math.min(j1, GC - 1); j++) for (let ii = Math.max(i0, 0); ii <= Math.min(i1, GC - 1); ii++) {
          const k = j * GC + ii; let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(ax, az, bx, bz, cx, cz);
        }
      }
    }
    const prev = t.inB; const inB = new Uint8Array(n); let n0 = 0, n1 = 0, changed = false;
    if (grid.size) for (let k = 0; k < n; k++) {
      const px = T.x[k] - x0, pz = T.z[k] - z0, l = grid.get(Math.floor(pz / cs) * GC + Math.floor(px / cs)); if (!l) continue;
      let best = 1e9;
      for (let i = 0; i < l.length && best > 0; i += 6) best = Math.min(best, triDist(px, pz, l[i], l[i + 1], l[i + 2], l[i + 3], l[i + 4], l[i + 5]));
      if (best <= 0) { inB[k] = 1; n0++; } else if (best <= D) { inB[k] = 1; n1++; }
    }
    for (let k = 0; k < n && !changed; k++) changed = (prev ? prev[k] : 0) !== inB[k];
    t.inB = n0 + n1 ? inB : null; t.house0 = n0; t.house1 = n1;
    return { changed };
  }

  selectTrees(cam, camera) {
    const L = this.lastSel;
    const dir = new THREE.Vector3(); camera.getWorldDirection(dir);
    const tv = this.terrain ? this.terrain.version : 0;
    const moved = Math.hypot(cam.x - L.x, cam.z - L.z) > 12 || Math.abs(cam.y - L.y) > 12 || dir.x * L.dx + dir.z * L.dz + dir.y * L.dy < 0.9994;
    if (!moved && this.version === L.n && tv === L.tv) return;
    L.x = cam.x; L.z = cam.z; L.y = cam.y; L.dx = dir.x; L.dy = dir.y; L.dz = dir.z; L.n = this.version; L.tv = tv;
    this.refreshNodes();
    for (const ly of this.layers) ly.n = 0;
    const R = SW1 + 30;
    const ids = this.tilesNear(cam, R + 100, new Map());
    for (const id of ids.keys()) {
      const t = this.tiles.get(id); if (!t || t.state !== 3) continue;
      const T = t.d.T;
      for (let c = 0; c < 64; c++) {
        const a = T.cellStart[c], b = T.cellStart[c + 1]; if (a === b) continue;
        const ccx = t.d.x0 + (c & 7) * 125 + 62.5, ccz = t.d.z0 + (c >> 3) * 125 + 62.5;
        const dd = Math.hypot(ccx - cam.x, ccz - cam.z);
        if (dd > R + 90) continue;
        const gy = t.d.gAt((c & 7) * 125 + 62.5, (c >> 3) * 125 + 62.5);
        if (Math.hypot(dd, gy - cam.y) > R + 120) continue;
        this._s.center.set(ccx, gy + 20, ccz); this._s.radius = 120;
        if (!this.frustum.intersectsSphere(this._s)) continue;
        const ys = this.cellGround(t, c, ccx, ccz);
        const inB = t.inB;
        for (let k = a; k < b; k++) {
          if (inB && inB[k]) continue;
          const ly = this.layers[T.t[k] > 2 ? 0 : T.t[k]];
          if (ly.n >= ly.cap) ly.grow();
          const o = ly.n * 4;
          ly.pos[o] = T.x[k]; ly.pos[o + 1] = ys[k - a]; ly.pos[o + 2] = T.z[k]; ly.pos[o + 3] = Math.max(T.h[k], 1.5);
          ly.par[o] = T.r[k]; ly.par[o + 1] = T.s[k]; ly.par[o + 2] = T.seed[k]; ly.par[o + 3] = t.born;
          ly.col[o] = T.col[4 * k]; ly.col[o + 1] = T.col[4 * k + 1]; ly.col[o + 2] = T.col[4 * k + 2]; ly.col[o + 3] = T.col[4 * k + 3];
          ly.n++;
        }
      }
    }
    let tot = 0; for (const ly of this.layers) { ly.commit(); tot += ly.n; }
    this.total = tot;
  }
}
