// Streaming terrain: swisstopo quantized-mesh (EPSG:4326 TMS) coloured by SWISSIMAGE (WMTS 3857, up to z19) with relief
// lighting only; land-cover classes (landcover.js) add near-camera detail. A screen-space-error quadtree picks tiles every frame.
import * as THREE from 'three';
import { wgsToLV95, lv95ToWgs, E0, N0, mercX, mercY } from './geo.js';
import { decodeMVT } from './mvt.js';
import { U, CURV_VERT, ATMOS, SHADOW, RELIEF, CLOUD, PARCEL_HUE_GLSL, PARCEL_HUE_FN } from './shaders.js?v=20261219h';   // [light] parcel hue
import { buildLandcover, PARCEL_COL } from './landcover.js?v=7';

// [look] strata-ledge relief on rock: off by default (it drew rows of dark dots across rock bands up close); ?strata=1 = on
const STRATA_ON = new URLSearchParams(location.search).get('strata') === '1' ? '1.0' : '0.0';
const TERRAIN = 'https://3d.geo.admin.ch/ch.swisstopo.terrain.3d/v1/20250101/';
const TVER = '?v=1.43646.0';
const WMTS = (z, x, y) => `https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/${z}/${x}/${y}.jpeg`;
const MVT = (z, x, y) => `https://vectortiles${(x + y) % 5}.geo.admin.ch/tiles/ch.swisstopo.base.vt/v1.0.0/${z}/${x}/${y}.pbf`;

export const PILOT = { lon0: 7.543, lat0: 46.409, lon1: 8.198, lat1: 46.771 };
const OUTER = { lon0: 5.9, lat0: 45.8, lon1: 10.5, lat1: 47.85 };   // preview: all of Switzerland
const ROOT_Z = 9;

// ---------- underpass holes (roads.js roads.holes): the swisstopo mesh fills short underpasses at track level; the
// terrain (and its shadow heightmap) discards fragments inside the published boxes within ~2 km of the camera, so the
// roads layer's cut floor, walls and deck show. Up to HOLE_N boxes, nearest first (Terrain.update). ----------
const HOLE_N = 16;
// [roads agent, clip hook 2026-12-17] a box may carry a CLIP heightfield (roads.holes entry .clip, see roads.js buildCut):
// inside it the terrain is discarded only where it rises above that surface (+5 cm), so the roads layer's authored ground
// (road floor, earth at the wall tops, grassed embankments) shows and the old fill is gone, with no gaps. Heights are
// packed into one float atlas (CLIP_W^2, nearest texels, bilinear in the shader). Boxes without .clip cut everything.
const CLIP_W = 512;
const clipTex = new THREE.DataTexture(new Float32Array(CLIP_W * CLIP_W), CLIP_W, CLIP_W, THREE.RedFormat, THREE.FloatType);
clipTex.minFilter = clipTex.magFilter = THREE.NearestFilter; clipTex.needsUpdate = true;
const HOLES = { uHoleA: { value: Array.from({ length: HOLE_N }, () => new THREE.Vector4()) }, uHoleB: { value: Array.from({ length: HOLE_N }, () => new THREE.Vector4()) }, uHoleN: { value: 0 },
  uHoleC: { value: Array.from({ length: HOLE_N }, () => new THREE.Vector4()) }, uHoleD: { value: Array.from({ length: HOLE_N }, () => new THREE.Vector4()) }, uClipTex: { value: clipTex },
  uTrailBox: { value: new THREE.Vector4(0, 0, 0, 0) },
  uTrampleTex: { value: null }, uTrampleRect: { value: new THREE.Vector4(0, 0, 1, 0) } };   // [trample] path mask from roads.js (x0, z0, size, on)   // [roads] world x/z box of the loaded road tiles (roads.js window.roadTrailBox)
const HOLE_GLSL = /* glsl */`
uniform vec4 uHoleA[${HOLE_N}], uHoleB[${HOLE_N}], uHoleC[${HOLE_N}], uHoleD[${HOLE_N}]; uniform int uHoleN;
uniform vec4 uTrailBox;   // [roads]
uniform sampler2D uClipTex;
float clipTexel(float x, float y) { return texture2D(uClipTex, (vec2(x, y) + 0.5) / ${CLIP_W}.0).r; }
// true = discard this terrain fragment (world xz p, world height y)
bool inHole(vec2 p, float y) {
  for (int i = 0; i < ${HOLE_N}; i++) {
    if (i >= uHoleN) break;
    vec2 d = p - uHoleA[i].xy; float a = dot(d, uHoleA[i].zw), b = dot(d, vec2(-uHoleA[i].w, uHoleA[i].z));
    if (abs(a) <= uHoleB[i].x && abs(b) <= uHoleB[i].y) {
      if (uHoleD[i].z < 0.5) return true;                                   // plain hole
      vec4 C = uHoleC[i];                                                   // atlas origin (texels), grid steps nA, nB
      float fa = clamp((a + uHoleD[i].x) / (2.0 * uHoleD[i].x), 0.0, 1.0) * C.z, fb = clamp((-b + uHoleD[i].y) / (2.0 * uHoleD[i].y), 0.0, 1.0) * C.w;
      float ia = min(floor(fa), C.z - 1.0), ib = min(floor(fb), C.w - 1.0), ta = fa - ia, tb = fb - ib;
      float h = mix(mix(clipTexel(C.x + ia, C.y + ib), clipTexel(C.x + ia + 1.0, C.y + ib), ta),
                    mix(clipTexel(C.x + ia, C.y + ib + 1.0), clipTexel(C.x + ia + 1.0, C.y + ib + 1.0), ta), tb);
      if (y > h + 0.05) return true;
    }
  }
  return false;
}`;
// [trample] unpaved paths are worn into the ground itself (no ribbon): roads.js rasterises their centre-line profile
// into a top-down mask around the camera (R: 1 at the centre .. 0 at the edge, G: 1 = farm track); the terrain sinks a
// few cm there and takes a trodden-earth material
const TRAMPLE_GLSL = /* glsl */`
uniform sampler2D uTrampleTex; uniform vec4 uTrampleRect;
vec4 trampleAt(vec2 xz) {
  vec2 t = (xz - uTrampleRect.xy) / vec2(uTrampleRect.z, -uTrampleRect.z);   // rect.y = the mask's max z (v = 0 row)
  if (uTrampleRect.w < 0.5 || t.x <= 0.0 || t.y <= 0.0 || t.x >= 1.0 || t.y >= 1.0) return vec4(0.0);
  return texture2D(uTrampleTex, t);
}
float trampleLane(float p, float trk) { float l = trk > 0.5 ? 1.0 - abs((1.0 - p) - 0.42) / 0.24 : smoothstep(0.05, 0.75, p); return clamp(l, 0.0, 1.0); }
// ruts weight: option 5 on every farm track; option 6 (mixed) only where the ground is flattish (< ~12 %), else trampled
float trampleRuts(vec4 m, float ny) { return m.g * (uTrampleRect.w > 3.5 ? smoothstep(0.988, 0.995, ny) : step(2.5, uTrampleRect.w)) * (1.0 - smoothstep(0.05, 0.35, m.b)); }   // [trample] ruts just stop where the pad begins (its edge ring must not join them into a U)
float trampleDepth(vec4 m, float ny) {   // groove / ruts / parking pad (m): options 4..6
  if (uTrampleRect.w < 1.5 || (m.r <= 0.0 && m.b <= 0.0)) return 0.0;
  float gro = 0.07 * trampleLane(m.r, 0.0), rut = 0.06 * trampleLane(m.r, 1.0), rw = trampleRuts(m, ny);
  return max(mix(gro, uTrampleRect.w > 3.5 ? max(rut, 0.4 * gro) : rut, rw), 0.035 * m.b);   // mixed: ruts over a shallow groove
}
`;
// [ground] ---------- meadow micro-relief (ground agent, Alain 2026-12-18 'meadows look too flat'; options to choose) ----------
// uGRel: 0 off, 1 hummocks (tussocks, ~2-7 m), 2 swells (gentle 7-25 m undulation), 3 terracettes on slopes + small
// hummocks, 4 natural mix (swells + hummocks + mole / ant hills), 5 = 4 with the swells also as geometry (vertex shader,
// PREVIEW: objects are not re-snapped to it yet). Shading only for 1-4: nothing moves, so no object can float or sink.
// One tileable gradient-noise texture (groundDetailTex: RG gradient / GD_K, B height), mipmapped: a feature that shrinks
// under a pixel averages out (smooth falloff with distance, no aliasing). Never on roads, buildings, paths, water.
const GD_K = 24;
const GROUND_REL = { value: +(new URLSearchParams(location.search).get('grel') ?? 5) };   // Alain 22:40: option 5 (natural mix + swells) at 2x is the default
const GROUND_AMP = { value: +(new URLSearchParams(location.search).get('gamp') ?? 2) };   // option 5 strength (1 = +-0.45 m; geometry: applied at tile load, see groundSwell)
if (typeof window !== 'undefined') window.__gamp = (v) => { GROUND_AMP.value = v; };
if (typeof window !== 'undefined') window.__grel = (v) => { GROUND_REL.value = v; };
const GROUND_VERT = new URLSearchParams(location.search).get('gvert') !== '1' ? '' : /* glsl */`   // legacy GPU-only preview (objects did not follow; it ADDS to the CPU swells): ?gvert=1 only with ?gswell=0
#define G_VERT
uniform sampler2D uNoise, lc, mask;   // [ground] the gradient noise lives in uNoise.ba: a 16th fragment sampler lost the WebGL context (Intel / ANGLE)
uniform float uGRel, uGAmp, hasLC, hasMask, uTileM;
float gVn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return textureLod(uNoise, (i + f + 0.5) / 256.0, 0.0).r; }
// option 5: the 7-25 m swells as geometry (+-0.45 m), zero within ~4 m of roads, tracks, paths, buildings and water
float gVertSwell(vec2 p, vec2 uvm, float ny) {
  float k = smoothstep(0.55, 0.75, ny);
  if (hasLC > 0.5) {
    vec2 q = vec2(uvm.x, 1.0 - uvm.y); float o = 4.0 / uTileM, bad = 0.0;
    float c0 = textureLod(lc, q, 0.0).r * 255.0;
    bad += step(25.5, textureLod(lc, q + vec2(o, 0.0), 0.0).r * 255.0) + step(25.5, textureLod(lc, q - vec2(o, 0.0), 0.0).r * 255.0)
         + step(25.5, textureLod(lc, q + vec2(0.0, o), 0.0).r * 255.0) + step(25.5, textureLod(lc, q - vec2(0.0, o), 0.0).r * 255.0);
    k *= (1.0 - step(25.5, c0)) * (1.0 - 0.25 * bad);
  }
  if (hasMask > 0.5) k *= 1.0 - smoothstep(0.02, 0.2, textureLod(mask, uvm, 2.0).r);
  if (uTrampleRect.w > 0.5) { vec4 t = trampleAt(p); k *= 1.0 - smoothstep(0.0, 0.1, max(t.r, t.b)); }
  if (k <= 0.0) return 0.0;
  return k * uGAmp * ((gVn(mat2(-0.28, 0.96, -0.96, -0.28) * p / 22.0 + 0.13) - 0.5) * 0.7 + (gVn(mat2(0.8, 0.6, -0.6, 0.8) * p / 6.0 + 0.57) - 0.5) * 0.2);
}
`;
const GROUND_GLSL = new URLSearchParams(location.search).get('gfrag') === '0' ? 'uniform float uGTog;\nfloat gT(float b) { return 0.0; }\n' : /* glsl */`
#define G_FRAG
${new URLSearchParams(location.search).get('gterr') === '1' ? '#define G_TERR' : ''}
${new URLSearchParams(location.search).get('gmole') !== '0' ? '#define G_MOLE' : ''}
${new URLSearchParams(location.search).get('gswell') !== '0' ? '#define G_VERTF' : ''}
uniform float uGAmp;
uniform float uGTog;   // [ground] debug: per-layer kill bits (1 DEM relief, 2 material bump, 4 wall relief macroH, 8 wall lumps, 16 smooth n = vertex normal only), window.__gtog
float gT(float b) { return mod(floor(uGTog / b + 0.5 / b), 2.0); }
#ifdef G_VERTF
// option 5: the vertex swell field (same value noise as gVertSwell) and its slope, so the shading follows the geometry
float gSw(vec2 p) { return (vnoise(mat2(-0.28, 0.96, -0.96, -0.28) * p / 22.0 + 0.13) - 0.5) * 0.7 + (vnoise(mat2(0.8, 0.6, -0.6, 0.8) * p / 6.0 + 0.57) - 0.5) * 0.2; }
vec2 gSwGrad(vec2 p) { float c = gSw(p); return vec2(gSw(p + vec2(0.6, 0.0)) - c, gSw(p + vec2(0.0, 0.6)) - c) / 0.6; }
#endif
#define uGDet uNoise   // [ground] gradient noise in uNoise.ba (no new sampler: 16 in the fragment shader lost the WebGL context)
uniform float uGRel;
const float GD_K = ${GD_K}.0;
// three octaves at 23, 71 and 263 m periods (features ~2, ~7, ~25 m), each rotated so no repeat lines up; k = height
// amplitude (m) per octave. Returns (dh/dx, dh/dz, height m).
// explicit LODs from the footprint fw (no gradient fetch inside the branch: the D3D compiler flattens it, and this shader
// is at its compile limit - the implicit-LOD version lost the WebGL context on compile)
vec3 gRelief(vec2 p, vec3 k, float fw) {
  const mat2 R1 = mat2(0.8, 0.6, -0.6, 0.8), R2 = mat2(-0.28, 0.96, -0.96, -0.28);
  float l0 = log2(max(fw * 256.0, 1e-3));
  vec4 a = textureLod(uGDet, p / 23.0 + 0.31, max(l0 - log2(23.0), 0.0)), b = textureLod(uGDet, R1 * p / 71.0 + 0.57, max(l0 - log2(71.0), 0.0)), c = textureLod(uGDet, R2 * p / 263.0 + 0.13, max(l0 - log2(263.0), 0.0));
  vec2 g = (a.ba * 2.0 - 1.0) * (k.x * GD_K / 23.0) + ((b.ba * 2.0 - 1.0) * (k.y * GD_K / 71.0)) * R1 + ((c.ba * 2.0 - 1.0) * (k.z * GD_K / 263.0)) * R2;
  // height: the gradient's divergence sign stands in (bumps convex, hollows concave) - no height channel left
  return vec3(g, 0.0);
}
// the options: (dh/dx, dh/dz, height normalised to about +-0.5, fresh-earth weight)
vec4 gMeadowRelief(vec2 p, float opt, vec3 nn, float h, float fw) {
  vec3 k = opt < 1.5 ? vec3(0.4, 1.4, 0.0) : opt < 2.5 ? vec3(0.0, 0.9, 5.0) : opt < 3.5 ? vec3(0.25, 0.9, 1.8) : vec3(0.35, 1.2, 3.5);   // slopes ~5-12 deg
  k *= mix(1.0, uGAmp, step(4.5, opt));
  vec3 r = gRelief(p, k, fw); r.z /= k.x + k.y + k.z;
  float earth = 0.0;
#ifdef G_TERR
  if (opt > 2.5 && opt < 3.5) {   // terracettes: cattle-trodden steps along the contours, broken into short pieces
    float tn = length(nn.xz) / max(nn.y, 0.2);
    float on = smoothstep(0.2, 0.4, tn) * (1.0 - smoothstep(1.0, 1.3, tn));
    float sp = 0.7, aw = fw * tn / sp;
    if (on > 0.0 && aw < 0.4) {
      float hc = (h + 1.2 * (vnoise(p * 0.07 + 3.3) - 0.5)) / sp, f = fract(hc);
      float brk = smoothstep(0.35, 0.6, vnoise(vec2(dot(p, normalize(vec2(-nn.z, nn.x) + 1e-4)) * 0.08, floor(hc) * 0.37)));
      float d = mix(-0.55, 2.2, smoothstep(0.72, 0.8, f) * (1.0 - smoothstep(0.92, 1.0, f)));   // tread flatter, riser steeper
      vec2 gh = -nn.xz / max(nn.y, 0.2);   // rise per metre of the ground
      float w = on * brk * (1.0 - smoothstep(0.2, 0.4, aw));
      r.xy += d * gh * w; r.z += 0.3 * (0.5 - f) * w;
    }
  }
#endif
#if defined(G_MOLE) && !defined(MID_TIER)   // [perf] MID_TIER: fw >= ~0.8 m/px, the fade below is 0 there
  if (opt > 3.5 && fw < 0.12) {   // mole hills (bare earth) and ant hills (grassed): ~10 % of 7 m cells
    vec2 c = floor(p / 7.0), q = p / 7.0 - c; float hh = hash(c + 41.7);
    if (hh < 0.12) {
      vec2 dq = q - (vec2(hash(c + 3.1), hash(c + 8.9)) * 0.6 + 0.2);
      float rad = (0.22 + 0.2 * hash(c + 5.5)) / 7.0, H = 0.12 + 0.12 * hash(c + 6.6), s = dot(dq, dq) / (rad * rad);
      if (s < 1.0) { float u = 1.0 - s; float fade = 1.0 - smoothstep(0.05, 0.12, fw);
        r.xy += H * 2.0 * u * (-2.0 * dq / (rad * rad)) / 7.0 * fade; r.z += u * u * 0.8 * fade;
        earth = (hh < 0.08 ? 0.85 : 0.12) * smoothstep(0.0, 0.4, u) * fade; }
    }
  }
#endif
  return vec4(r, earth);
}
`;
// ---------- material ----------
const TERRAIN_VERT = /* glsl */`
${TRAMPLE_GLSL}
${GROUND_VERT}
${CURV_VERT}
attribute vec2 uvM;
attribute float curv;
attribute float ny0;   // [ground] vertex normal .y before the wall smoothing (snow ledges)
varying vec2 vUv, vUvM;
varying vec3 vW, vN;
varying float vCurv, vNy0;
#ifdef FAR_LITE
${ATMOS}
${CLOUD}
varying vec3 vAerA, vAerI;
varying float vCloud;
#endif
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  if (uTrampleRect.w > 0.5) wp.y -= trampleDepth(trampleAt(wp.xz), normal.y) * (1.0 - smoothstep(110.0, 150.0, length(cameraPosition - wp.xyz)));   // [trample]
#ifdef G_VERT
  if (uGRel > 4.5) wp.y += gVertSwell(wp.xz, uvM, normal.y);   // [ground] option 5 (preview, ?gvert=1)
#endif
  vW = wp.xyz; vN = normal; vUv = uv; vUvM = uvM; vCurv = curv; vNy0 = ny0;
#ifdef FAR_LITE
  // [perf] far tier: haze (linear in the colour: col * A + I) and cloud shade per vertex (the far triangles are ~1 px)
  vAerI = aerial(vec3(0.0), wp.xyz, uCamPos); vAerA = aerial(vec3(1.0), wp.xyz, uCamPos) - vAerI;
  vCloud = cloudShade(wp.xyz);
#endif
  gl_Position = projectionMatrix * viewMatrix * curved(wp);
}`;
// Photoreal generated ground: no aerial photo is visible. The land-cover class (landcover.js: LWB parcels, vector-tile
// roads/buildings/landuse, relief scree, forest/glacier/water masks) picks a generated material (groundTextures), whose
// hue and brightness follow SWISSIMAGE low-passed to ~30 m. Lit by the sun with cast shadows from the heightmap, valley and
// gully occlusion, and bump from the material height. Walls get triplanar rock coloured by the low-pass, snow only where
// the rock faces up.
const TERRAIN_FRAG = /* glsl */`
precision highp sampler2DArray;
${new URLSearchParams(location.search).get('wallfx') === '0' ? '#define NO_WALLFX' : ''}
${new URLSearchParams(location.search).get('gwall') === '0' ? '#define NO_GWALL' : ''}   // [ground] ?gwall=0 = walls without the 2026-12-18 tone / strata pass
${new URLSearchParams(location.search).get('meadowfx') === '0' ? '#define NO_MEADOWFX' : ''}   // [meadow] bench A/B: ?meadowfx=0 = without the meadow ground work
${new URLSearchParams(location.search).get('gmid') === '0' ? '#define NO_GMID' : ''}${new URLSearchParams(location.search).get('gsnow') === '0' ? '\n#define NO_GSNOW' : ''}${new URLSearchParams(location.search).get('gwater') === '0' ? '\n#define NO_GWATER' : ''}   // [ground] ?gmid=0: without the mid-distance meadow variation
uniform sampler2D map, mask, lc;
uniform sampler2DArray ctex;   // every ground material: the CC0 strip (data/tex, ambientCG) with the procedural layers in its free slots; the procedural array until it loads
uniform float hasCC0;
uniform sampler2D uNoise;
uniform vec3 uMatMean[11];
uniform float hasMask, hasLC, uSnowLine, uTime, uReflPass, uWaterLevel, uDbg, uHintBias, uWallGeo, uPxK;
uniform vec3 uGrassTint, uRockTint;
uniform vec4 uHintRect;
uniform sampler2D relief;
uniform float hasRelief;
uniform float uMeadowFx;   // [meadow] 1 = meadow ground work on (bench live A/B 'nomeadow' sets 0)
uniform float uNoRock;   // [roads agent] 1 = never rock (road embankments drawn with this material)
uniform vec3 uParcelCol[8];
uniform float uTileM;
uniform vec2 uLakes, uLcSize;
uniform vec3 uCamPos;
varying vec2 vUv, vUvM;
varying vec3 vW, vN;
varying float vCurv, vNy0;   // [ground] vNy0
${ATMOS}
${SHADOW}
${RELIEF}
${HOLE_GLSL}
${TRAMPLE_GLSL}
/*REFL*/
float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
// value noise from a 256 px random texture: one bilinear fetch at the smoothstepped position (was 4 hashes, 18 calls a pixel)
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return textureLod(uNoise, (i + f + 0.5) / 256.0, 0.0).r; }
vec2 vnoise2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);   // two independent channels, one fetch
  return textureLod(uNoise, (i + f + 0.5) / 256.0, 0.0).rg; }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
${PARCEL_HUE_GLSL ? PARCEL_HUE_FN : ''}
// [meadow] ground blossoms (replace the old hash-cell squares, which read as flat paper rectangles): a 0.2 m grid, at most
// one blossom per cell at a random centre, a round 5-lobed silhouette 2-5 cm wide with a darker eye, clumped by ~3 m noise
// and coloured per ~10 m patch (yellow buttercup/dandelion, white daisy/yarrow, purple clover/bellflower, red campion;
// alpine: gentian blue). Once a blossom is under ~1.5 px it turns into the mean-colour speckle of the patch (no aliasing).
vec3 bloomCol(float r, float alp) {
  if (alp > 0.5) return r < 0.35 ? vec3(0.06, 0.12, 0.6) : r < 0.6 ? vec3(0.8, 0.62, 0.05) : r < 0.8 ? vec3(0.42, 0.2, 0.55) : vec3(0.82, 0.8, 0.74);
  return r < 0.32 ? vec3(0.8, 0.62, 0.04) : r < 0.55 ? vec3(0.82, 0.8, 0.74) : r < 0.72 ? vec3(0.72, 0.5, 0.03) : r < 0.88 ? vec3(0.45, 0.24, 0.55) : vec3(0.66, 0.13, 0.22);
}
vec4 meadowBloom(vec2 p, float fw, float dens, float seed, float alp) {
  float d = dens * smoothstep(0.3, 0.72, vnoise(p * 0.33 + seed * 13.0));   // clumps of a few metres
  if (d < 0.004 || fw > 1.5) return vec4(0.0);
  float kind = vnoise(p * 0.09 + seed * 7.0);
  vec3 farC = mix(vec3(0.62, 0.55, 0.3), bloomCol(fract(kind * 2.7), alp), 0.55);   // a patch is mixed: half its main colour
  float farA = min(0.04, d * 0.04) * (1.0 - smoothstep(0.3, 0.8, fw));   // faint: never a colour patch   // mean cover of the patch (a few % of the sward)
  if (fw > 0.08) return vec4(farC, farA);
#ifdef MID_TIER
  return vec4(farC, farA);   // [perf] never reached below (fw > 0.08 on every MID_TIER pixel)
#endif
  const float G = 0.2;
  vec2 c = floor(p / G), f = p / G - c;
  float h = hash(c + seed);
  float w = smoothstep(0.05, 0.08, fw);
  if (h > d) return vec4(farC, farA * w);   // empty cell: no blossom work
  vec2 q = f - (vec2(hash(c + 3.7), hash(c + 9.1)) * 0.6 + 0.2);
  float r = (0.012 + 0.014 * hash(c + 5.3)) / G, lq = length(q), aa = 0.5 * fw / G;
  float rr = r * (0.78 + 0.22 * cos(5.0 * atan(q.y, q.x) + h * 31.0));
  float cov = 1.0 - smoothstep(rr - aa, rr + aa, lq);
  vec3 col = bloomCol(fract(kind * 2.7 + 0.25 * (hash(c + 1.3) - 0.5)), alp) * (0.85 + 0.3 * hash(c + 2.9));
  col = mix(col, vec3(0.62, 0.45, 0.03), (1.0 - smoothstep(0.3 * r - aa, 0.3 * r + aa, lq)) * 0.7);   // the eye
  return vec4(mix(col, farC, w), mix(cov, farA, w));
}
// one material at two scales (S and S x 4.3, rotated), blended by a slow noise so neither repeat is visible
// layer fetch: CC0 layers (0 grass, 1 forest floor, 4 gravel, 5 scree, 6/9/10 rock, 7 snow) from ctex when loaded,
// procedural 2 soil, 3 asphalt, 8 paving (and everything before the CC0 strip arrives) from gtex
bool isCC(float l) { return hasCC0 > 0.5 && l != 2.0 && l != 3.0 && l != 8.0; }
// [perf] one array for every layer (loadCC0 copies procedural 2/3/8 into the strip's free slots): one fetch per material
// sample; the old per-pixel choice between two arrays (a ternary) fetched both (GPU findings G2)
float layI(float l) { return hasCC0 > 0.5 || l < 8.5 ? l : 6.0; }
#ifdef OLD_TEXL
uniform sampler2DArray gtex;   // bench A/B 'texl2' only: the old two-array fetch
vec4 texL(float l, vec2 uv) { return isCC(l) ? texture(ctex, vec3(uv, l)) : texture(gtex, vec3(uv, l > 8.5 ? 6.0 : l)); }
#else
vec4 texL(float l, vec2 uv) { return texture(ctex, vec3(uv, layI(l))); }
#endif
#ifdef FAR_TIER
// [perf] far tier (tiles whose nearest point is beyond ~5 km, >= ~3 m per pixel): a material's fine scale is minified to its
// mean there anyway; the top mip (one fetch, the same texel for every pixel) stands in for it and for the hex-tiled rock
vec4 texMean(float l) { return textureLod(ctex, vec3(0.5, 0.5, layI(l)), 12.0); }
#endif
vec4 matS(float l, vec2 p, float S, float wv) {
#ifdef FAR_TIER
  vec4 a = texMean(l);
#else
  vec4 a = texL(l, p / S);
#endif
  vec4 b = texL(l, mat2(0.8, -0.6, 0.6, 0.8) * p / (S * 4.3) + 0.37);
  return mix(a, b, 0.3 + 0.4 * wv);
}
// one fetch: the large scale only (used where the fine scale no longer resolves)
vec4 matS1(float l, vec2 p, float S) { return texL(l, mat2(0.8, -0.6, 0.6, 0.8) * p / (S * 4.3) + 0.37); }
// rock projection: two scales near, one beyond ~0.3 m per pixel; the CC0 rock sets are ~2-3 m swatches, scale 4 m
// hex-tiled stochastic sampling (Mikkelsen 2022 style): 3 fetches per scale, each hex cell its own random rotation and
// offset, blended with contrast-preserving weights. No visible repetition of the small CC0 swatches on 1 km walls.
vec4 hexS(float l, vec2 v, vec2 p, vec2 dx, vec2 dy) {
  float a = 6.2832 * hash(v); mat2 R = mat2(cos(a), sin(a), -sin(a), cos(a)); vec2 o = vec2(hash(v + 7.1), hash(v + 3.3));
#ifdef OLD_TEXL
  return isCC(l) ? textureGrad(ctex, vec3(R * p + o, l), R * dx, R * dy) : textureGrad(gtex, vec3(R * p + o, l > 8.5 ? 6.0 : l), R * dx, R * dy);
#else
  return textureGrad(ctex, vec3(R * p + o, layI(l)), R * dx, R * dy);
#endif
}
vec4 hexTex(float l, vec2 p) {
  const mat2 toTri = mat2(1.0, 0.0, -0.57735027, 1.15470054);
  vec2 st = toTri * p * 3.4641016;
  vec2 b = floor(st), f = fract(st);
  vec3 w; vec2 v1, v2, v3;
  if (f.x + f.y < 1.0) { w = vec3(1.0 - f.x - f.y, f.x, f.y); v1 = b; v2 = b + vec2(1.0, 0.0); v3 = b + vec2(0.0, 1.0); }
  else { w = vec3(f.x + f.y - 1.0, 1.0 - f.y, 1.0 - f.x); v1 = b + 1.0; v2 = b + vec2(1.0, 0.0); v3 = b + vec2(0.0, 1.0); }
  vec2 dx = dFdx(p), dy = dFdy(p);
  vec4 c1 = hexS(l, v1, p, dx, dy), c2 = hexS(l, v2, p, dx, dy), c3 = hexS(l, v3, p, dx, dy);
  w = pow(w, vec3(5.0)); w /= (w.x + w.y + w.z);
  return c1 * w.x + c2 * w.y + c3 * w.z;
}
// rock: hex-tiled at ~2.5 m and ~13 m near, the 13 m and ~70 m scales beyond ~0.3 m per pixel
float gFwr = 1.0;   // wall footprint (m per pixel), set before the rockP calls
float gFb = 0.0;   // [ground] near -> far rock detail crossfade weight (set with gFwr)
vec4 rockP(float l, vec2 p, float wv, bool far, bool major) {
  float S = isCC(l) ? 2.6 : 9.0;
#ifndef NO_GWALL
  // [ground] Eiger 'weird sharp change in pattern': the near and far detail paths switched hard at 0.3 m per pixel (a contour
  // line across the face); both are evaluated and crossfaded over 0.22-0.45 m per pixel (+1-2 fetches on rock pixels)
  if (!major) return mix(matS(l, p, S, wv), matS1(l, p, S * 5.0), gFb);
  {
#ifdef FAR_TIER
    vec4 a = texMean(l);
#else
    vec4 a = hexTex(l, p / (S * 5.0));
#endif
    vec2 wqF = gFwr < 6.0 ? p + (vnoise2(p * 0.004 + 1.7) - 0.5) * 70.0 : p;
    vec4 fv = mix(a, texL(l, mat2(0.8, -0.6, 0.6, 0.8) * wqF / (S * 27.0) + 0.5), 0.35);
    vec2 wqN = p + (vnoise2(p * 0.09 + 3.1) - 0.5) * 2.6;
    vec4 nv = mix(texL(l, mat2(0.6, 0.8, -0.8, 0.6) * wqN / S + 0.21), a, 0.45 + 0.3 * wv);
    return mix(nv, fv, gFb);
  }
#endif
  if (!major) return far ? matS1(l, p, S * 5.0) : matS(l, p, S, wv);
#ifdef FAR_TIER
  vec4 a = texMean(l);                                    // the 13 m hex layer averages out beyond ~3 m per pixel
#else
  vec4 a = hexTex(l, p / (S * 5.0));
#endif                      // the 13 m scale carries the visible repetition: hex-tiled
  // the single-fetch layers are domain-warped (a 70 m and a 2.6 m period tiled whole walls as a visible grid: owner
  // 'repeating texture')
  // warp strength kept below a Jacobian of ~0.4: stronger warps fold the layered CC0 swatches into concentric swirls
  // (look B2: the 'wood grain' rings were the 220 m / 7 m warps, Jacobian ~1.3, bending the swatches' horizontal layering)
  if (far) { vec2 wq = gFwr < 6.0 ? p + (vnoise2(p * 0.004 + 1.7) - 0.5) * 70.0 : p;   // [perf] beyond ~6 km the warp is not seen
    return mix(a, texL(l, mat2(0.8, -0.6, 0.6, 0.8) * wq / (S * 27.0) + 0.5), 0.35); }
  vec2 wq = p + (vnoise2(p * 0.09 + 3.1) - 0.5) * 2.6;
  return mix(texL(l, mat2(0.6, 0.8, -0.8, 0.6) * wq / S + 0.21), a, 0.45 + 0.3 * wv);   // fine 2.6 m: one fetch, hidden by the hex layer
}
float matScale(int l) { bool c = hasCC0 > 0.5; return l == 0 ? (c ? 1.3 : 1.6) : l == 1 ? (c ? 2.0 : 3.0) : l == 2 ? 2.4 : l == 3 ? 2.2 : l == 4 ? 1.6 : l == 5 ? (c ? 3.0 : 6.0) : l == 7 ? (c ? 4.0 : 9.0) : l == 8 ? 6.0 : 8.0; }
// hint transfer: material texture x (local low-pass colour / material mean); k = how much hue follows the place
vec3 tinted(vec4 t, int l, vec3 hint, float k, float kl) {
  vec3 M = uMatMean[l];
  vec3 hueR = clamp(hint / max(M, vec3(0.004)), vec3(0.45), vec3(2.2));
  float lumR = clamp(luma(hint) / max(luma(M), 0.004), 0.6, 1.6);
  return t.rgb * mix(vec3(mix(1.0, lumR, kl)), hueR, k);
}
/*GROUND*/
#ifdef FAR_LITE
// [perf] compact far shader (tiles beyond FAR_D, >= ~3 m per pixel). The full ground shader cost 5.7 of 10.9 ms on the
// hero view there: the far triangles are sub-pixel, so every pixel is shaded several times over (2x2 quads) with a very
// large program (register pressure). This keeps only what still shows at that footprint: the material choice and hint
// colour, parcel tone, rock colour with the 70 m texture scale, weathering and the 100 m bedding, snow, turf ledges,
// relief normal and curvature, baked shadow / sky light, flat water. Gone (all faded out before ~3 m per pixel in the
// full shader anyway): material and wall-relief bump, joints, gullies, blossoms, field borders, object shadows.
// Haze and cloud shade come per vertex (vAerA / vAerI / vCloud). ?farlite=0 = the full shader on far tiles.
varying vec3 vAerA, vAerI;
varying float vCloud;
vec3 farLight(vec3 p) {   // (cast shadow, sky light, coarse-cascade shadow for walls)
  if (uLightRC.w < 0.5) return vec3(vCloud, 1.0, vCloud);
  vec2 f = vec2((p.x - uLightRF.x) / uLightRF.z + 0.5, 0.5 - (p.z - uLightRF.y) / uLightRF.z);
  vec2 c = vec2((p.x - uLightRC.x) / uLightRC.z + 0.5, 0.5 - (p.z - uLightRC.y) / uLightRC.z);
  vec2 lc = textureLod(uLightC, c, 0.0).rg;
  vec2 e = min(f, 1.0 - f);
  float wf = smoothstep(0.0, 0.06, min(e.x, e.y));
  vec4 lf = wf > 0.0 ? textureLod(uLightF, f, 0.0) : vec4(1.0);
  vec2 tl = mix(lc, lf.rg, wf), ob = mix(vec2(1.0), lf.ba, wf);
  ob.r = mix(0.1, 1.0, smoothstep(0.15, 0.95, (ob.r - 0.1) / 0.9));
  return vec3(min(tl.r, ob.r) * vCloud, tl.g * ob.g, lc.r * vCloud);
}
void farMain() {
  vec3 n = normalize(vN);
  vec3 nF = normalize(cross(dFdx(vW), dFdy(vW))); nF *= sign(nF.y + 1e-4); float fUp = smoothstep(0.15, 0.4, nF.y);
  vec3 nFs = normalize(mix(nF, n * sign(vN.y + 1e-4), 0.7));
  float rcurv = 0.0;
  if (hasRelief > 0.0) {
    vec4 rr = texture2D(relief, vUv, clamp(log2(1.0 / max(n.y, 0.15)) * 0.7, 0.0, 1.5));
    if (rr.a > 0.5) {
      vec2 rxz = rr.rg * 2.0 - 1.0;
      vec3 nr = vec3(rxz.x, sqrt(max(1.0 - dot(rxz, rxz), 0.0)), rxz.y);
      float rw = smoothstep(0.5, 0.72, n.y) * smoothstep(0.35, 0.55, nr.y) * fUp * smoothstep(0.6, 0.8, nF.y) * smoothstep(0.55, 0.75, nr.y) * hasRelief;
      n = normalize(mix(n, nr, rw * (1.0 - gT(1.0))));
      rcurv = (rr.b * 2.0 - 1.0) * rw;
    }
  }
  float slope = n.y, h = vW.y;
  float slopeC = min(slope, nF.y + 0.28);
  vec2 xz = vW.xz;
  vec4 m = hasMask > 0.5 ? texture2D(mask, vUvM) : vec4(0.0);
  vec4 L = hasLC > 0.5 ? textureLod(lc, vec2(vUvM.x, 1.0 - vUvM.y), 0.0) : vec4(0.0);
  int cls = hasLC > 0.5 ? int(L.r * 255.0 + 0.5) : -1;
  bool built = cls >= 26;
  vec2 hUv = uHintRect.xy + vUv * uHintRect.zw;
  vec3 lp = texture2D(map, hUv, uHintBias + 2.0).rgb;
  vec3 lpW = textureLod(map, hUv, uHintBias + 3.5).rgb;
  float wsel = smoothstep(0.55, 0.38, slopeC);
  vec3 hint = mix(texture2D(map, hUv, uHintBias).rgb, lpW, wsel);
  vec2 tH = normalize(vec2(-n.z, n.x) + vec2(1e-4, 0.0));
  vec2 pc = wsel > 0.5 ? vec2(dot(xz, tH), vW.y) : xz;
  float hl = luma(hint);
  float gr = hint.g / (hint.r + hint.g + hint.b + 1e-3);
  float sat = (max(hint.r, max(hint.g, hint.b)) - min(hint.r, min(hint.g, hint.b))) / max(max(hint.r, max(hint.g, hint.b)), 1e-3);
  float veg = smoothstep(0.35, 0.41, gr) * (1.0 - smoothstep(0.4, 0.6, hl));
  float mtn = smoothstep(1100.0, 1600.0, h);
  float forest = built ? 0.0 : m.g;
  int mat = 0; float k = 0.7, kl = 1.0;
  float snowy = smoothstep(0.4, 0.6, hl) * (1.0 - smoothstep(0.1, 0.22, sat));
  float camD = length(vW - uCamPos);
  float fwS = 1.4 * camD * uPxK / max(abs(dot(normalize(vN), (uCamPos - vW) / max(camD, 1e-3))), 0.2);
  if (cls == 26 || cls == 31) { mat = 3; k = 0.1; kl = 0.4; }
  else if (cls == 32 || cls == 33 || cls == 34) { mat = 4; k = 0.35; kl = 0.6; }
  else if (cls == 30) { mat = 8; k = 0.2; kl = 0.5; }
  else if (cls == 25) { mat = 5; k = 0.5; }
  else if (cls >= 5 && cls <= 10) { mat = 2; k = 0.75; }
  else if (forest > 0.5) { mat = 1; k = 0.5; }
  else if (m.b > 0.5 || (snowy > 0.5 && h > 1800.0 && (h > uSnowLine - 300.0 || slopeC > 0.9))) { mat = 7; k = 0.35; }
  else if (cls <= 0 && mtn > 0.5 && veg < 0.4) { float hi = smoothstep(1900.0, 2500.0, h); mat = 5; k = mix(0.6, 0.25, hi); kl = mix(1.0, 0.35, hi); }
  vec4 T = texMean(float(mat));
  vec3 alb = tinted(T, mat, hint, k, kl);
  if (mat == 1) alb = luma(T.rgb) / max(luma(uMatMean[1]), 0.01) * vec3(0.05, 0.062, 0.032) * clamp(luma(hint) / 0.05, 0.8, 1.25);
  if (mat == 0) {
    float pseed = fract(L.g * 7.13 + 0.17);
    int pst = cls == 1 ? (pseed < 0.34 ? 0 : pseed < 0.66 ? 1 : 2) : (cls == 11 || cls == 16) ? (pseed < 0.5 ? 1 : 2)
        : (cls == 2 || cls == 13) ? 2 : cls == 3 ? 3 : cls == 4 ? 4 : (cls == 23 || cls == 24) ? 5 : (cls == 14 || cls == 22) ? 7
        : (h > 1800.0 ? 4 : 6);
    if (pst == 0 && h > 1600.0) pst = 1;
    vec3 pc0 = uParcelCol[pst] * (0.92 + 0.16 * fract(L.g * 13.7));
    ${PARCEL_HUE_GLSL}
    if (pst >= 4 && pst != 5) pc0 *= mix(1.0, clamp(luma(hint) / 0.13, 0.75, 1.3), 0.35);
    alb = T.rgb * (pc0 / max(uMatMean[0], vec3(0.004))) * uGrassTint;
    float m9 = vnoise(pc * 0.11 + L.g * 50.0), m25 = vnoise(pc * 0.04 + L.g * 31.0);
    alb *= (0.93 + 0.14 * m25) * (0.94 + 0.12 * m9);
    alb.b *= 1.0 + 0.18 * (m9 - 0.5);
    if (pst == 3) alb *= 0.86 + 0.28 * vnoise(pc * 0.13);
#ifndef NO_GMID
    float slp = 1.0 - n.y;
    float wetM = clamp(smoothstep(-0.02, -0.15, vCurv) * (1.0 - smoothstep(0.08, 0.25, slp)) + 0.6 * (vnoise(pc * 0.009 + L.g * 3.0) - 0.5), 0.0, 1.0);
    float dryM = smoothstep(0.12, 0.35, slp) * (1.0 - wetM);
    alb *= mix(vec3(1.0), vec3(0.88, 0.97, 0.97), wetM) * mix(vec3(1.0), vec3(1.07, 1.03, 0.86), 0.8 * dryM);
#endif
    if (mtn > 0.0 && cls <= 0) {
      vec4 T2 = texMean(5.0);
      float toScree = smoothstep(-0.06, 0.06, (0.4 - veg) * mtn + 0.25 * (T2.a - T.a) + 0.08 * (vnoise(pc * 0.07) - 0.5));
      if (toScree > 0.01) alb = mix(alb, tinted(T2, 5, hint, 0.6, 1.0), toScree);
    }
  }
  // ---- rock (as the full shader at >= 3 m per pixel: the 70 m texture scale, weathering tone, 100 m bed groups) ----
  float wall = 1.0 - smoothstep(0.6, 0.72, slopeC);
  float bare = (1.0 - smoothstep(0.55, 0.8, slopeC)) * (1.0 - veg) * mtn;
  float rockW = built || uNoRock > 0.5 ? 0.0 : clamp(max(wall * (1.0 - 0.6 * veg * smoothstep(0.45, 0.6, slopeC)), bare * 0.7), 0.0, 1.0) * (1.0 - 0.8 * forest * smoothstep(0.45, 0.65, slopeC));
  float rockH = 0.5, bedLedge = 0.0, bedTilt = 0.0;
  vec3 bedDir = vec3(0.0, 1.0, 0.0);
  if (rockW > 0.01) {
    vec2 xzw = xz + vW.y * vec2(0.6, 0.8);
    float fwr = fwS; gFwr = fwr; gFb = 1.0;
    // the dominant projection of the full shader's triplanar set (one texture fetch)
    vec3 w = pow(abs(n), vec3(4.0));
    w.y *= smoothstep(0.6, 0.7, n.y) * fUp * smoothstep(0.5, 0.68, nF.y);
    w.x *= smoothstep(0.12, 0.3, abs(nFs.x)); w.z *= smoothstep(0.12, 0.3, abs(nFs.z));
    if (w.x + w.y + w.z < 1e-3) w = abs(nFs);
    vec2 rp = w.y >= max(w.x, w.z) ? xz : w.x >= w.z ? vec2(vW.z, vW.y) : vec2(vW.x, vW.y);
    float rsel = vnoise(xzw * 0.0015 + 5.0), rl = rsel < 0.42 ? 6.0 : rsel < 0.62 ? 9.0 : 10.0;
    vec4 R = rockP(rl, rp, 0.5, true, true);
    vec3 rMean = uMatMean[int(rl)];
    rockH = R.a;
    vec3 lpr = mix(lp, lpW, smoothstep(0.65, 0.35, slopeC));
    float lpl = luma(lpr);
    vec3 lpHue = clamp(lpr / max(lpl, 0.005), vec3(0.8), vec3(1.25));
    lpHue = mix(vec3(1.0), lpHue, 0.5 * (1.0 - smoothstep(0.36, 0.42, lpr.g / (lpr.r + lpr.g + lpr.b + 1e-3))));
    float hintFar = smoothstep(300.0, 800.0, camD) * smoothstep(0.4, 0.6, slopeC) * fUp;
    lpHue = mix(vec3(1.05, 1.0, 0.93), lpHue, hintFar);
    float lplN = 0.2 + 0.06 * vnoise(xzw * 0.02 + 4.0);
    lpl = mix(lplN, lpl, hintFar);
    vec3 rockCol = lpHue * clamp(lpl * 1.3, 0.2, 0.34) * uRockTint;
#ifndef NO_GWALL
    float gWk = smoothstep(0.78, 0.45, slopeC);
    if (gWk > 0.0) {
      vec2 ax = abs(nFs.xz) + 1e-3; ax /= ax.x + ax.y;
      float m1 = ax.x * vnoise(vec2(vW.z, vW.y) * 0.014 + 7.7) + ax.y * vnoise(vec2(vW.x, vW.y) * 0.014 + 3.1);
      float m2 = ax.x * vnoise(vec2(vW.z, vW.y) * 0.06 + 2.3) + ax.y * vnoise(vec2(vW.x, vW.y) * 0.06 + 6.4);
      float tone = 0.62 + 0.3 * m1 + 0.25 * (m2 - 0.5);
      float lw = mix(lplN, clamp(lpl * 1.3, 0.2, 0.34), 0.35);
      rockCol = mix(rockCol, mix(lpHue, vec3(1.04, 1.0, 0.94), gWk) * lw * uRockTint * tone, gWk);
    }
#endif
    vec3 detail = clamp(hasCC0 > 0.5 ? mix(vec3(luma(R.rgb) / max(luma(rMean), 0.01)), R.rgb / max(rMean, vec3(0.01)), 0.35) : vec3(1.0 + 0.9 * (R.r - 0.5)), vec3(0.35), vec3(1.8));
#ifndef NO_GWALL
    detail = mix(detail, clamp(pow(detail, vec3(1.7)), vec3(0.3), vec3(2.0)), smoothstep(0.78, 0.45, slopeC));
#endif
    rockCol *= detail * (1.0 - 0.25 * (1.0 - wsel) * smoothstep(-0.03, -0.16, vCurv));
    {   // bedding: the full shader's fixed octaves; at >= 3 m per pixel only the bed-group tone, package tone, scars and the bed tilt remain
      float daz = 6.2832 * vnoise(xzw * 0.00025 + 3.7), dip = 0.14 + 0.17 * vnoise(xzw * 0.0007 + 9.1);
      vec3 bd = vec3(sin(dip) * cos(daz), cos(dip), sin(dip) * sin(daz)); bedDir = bd;
      vec2 fcell = floor(vec2(xzw.x + 0.35 * xzw.y, xzw.y) / vec2(260.0, 190.0));
      float b = dot(vW, bd) + 7.0 * vnoise(xzw * 0.0025 + 1.3) + 12.0 * step(0.8, hash(fcell));
      b += 40.0 * vnoise(vec2(b * 0.006, 4.4));
      const float thick = 1.3;
      float lev = log2(max(fwr * 6.0 / (1.2 * thick), 1.0)) * 0.5, k0 = floor(lev), kt = fract(lev);
      float bsA = 1.2 * thick * exp2(2.0 * k0), bsB = bsA * 4.0;
      float h3 = hash(vec2(floor(b / (1.2 * thick * 44.0)), 1.7));
      float strk = dot(vW.xz, normalize(vec2(-bd.z, bd.x) + 1e-4));
      vec3 bandA, bandB;
      {
        float bw = b + bsA * (0.2 * sin(b / (bsA * 2.3)) + 0.12 * sin(b / (bsA * 0.83) + h3 * 6.0) + 0.9 * (vnoise(vec2(strk / (bsA * 6.0), b / (bsA * 2.5)) + k0 * 3.7) - 0.5));
        float o = bw / (bsA * mix(0.7, 1.6, h3)), aa = clamp(fwr / bsA * 3.0, 0.0, 1.0);
        bandA = vec3(hash(vec2(floor(o) + k0 * 17.0, 3.1)), smoothstep(0.0, 0.12 + 0.3 * aa, fract(o)) * (1.0 - smoothstep(0.88 - 0.3 * aa, 1.0, fract(o))), fract(o));
      }
      {
        float bw = b + bsB * (0.2 * sin(b / (bsB * 2.3)) + 0.12 * sin(b / (bsB * 0.83) + h3 * 6.0) + 0.9 * (vnoise(vec2(strk / (bsB * 6.0), b / (bsB * 2.5)) + (k0 + 1.0) * 3.7) - 0.5));
        float o = bw / (bsB * mix(0.7, 1.6, h3)), aa = clamp(fwr / bsB * 3.0, 0.0, 1.0);
        bandB = vec3(hash(vec2(floor(o) + k0 * 17.0 + 17.0, 3.1)), smoothstep(0.0, 0.12 + 0.3 * aa, fract(o)) * (1.0 - smoothstep(0.88 - 0.3 * aa, 1.0, fract(o))), fract(o));
      }
      bandA = mix(vec3(0.5, 1.0, 0.5), bandA, smoothstep(2.5, 5.0, bsA * 0.7 / fwr));
      bandB = mix(vec3(0.5, 1.0, 0.5), bandB, smoothstep(2.5, 5.0, bsB * 0.7 / fwr));
      vec3 bb = mix(bandA, bandB, smoothstep(0.0, 1.0, kt));
      float band = bb.x, edge = bb.y;
      float resA = 1.0 - smoothstep(0.12, 0.25, fwr / mix(bsA, bsB, smoothstep(0.0, 1.0, kt)));
      float parF = 1.0 - smoothstep(0.5, 0.8, abs(dot(normalize(vN), bd)));
      float bedOn = (1.0 - smoothstep(0.72, 0.85, slope)) * (1.0 - 0.5 * smoothstep(0.7, 0.85, h3)) * parF;
#ifndef NO_GWALL
      bedOn *= max(smoothstep(0.3, 0.6, vnoise(vec2(dot(xzw, vec2(-bd.z, bd.x)) * 0.025, b * 0.05))), 0.55 * smoothstep(0.78, 0.45, slopeC));
#else
      bedOn *= smoothstep(0.3, 0.6, vnoise(vec2(dot(xzw, vec2(-bd.z, bd.x)) * 0.025, b * 0.05)));
#endif
      rockCol *= 1.0 + (0.16 * h3 - 0.08) * parF;
#ifndef NO_WALLFX
      float wallK = 1.0 - smoothstep(0.2, 0.5, slope);
      if (wallK > 0.01) {   // fresh scars just below the package ledges (gullies, chimneys and overhang lines are gone at this footprint)
        float pk = fract(b / (1.2 * thick * 44.0));
        float below = smoothstep(0.55, 0.7, pk) * (1.0 - smoothstep(0.83, 0.86, pk)) * step(0.45, h3);
        float scar = smoothstep(0.55, 0.75, vnoise(vec2(dot(vW.xz, vec2(0.7, 0.7)), vW.y * 2.0) * 0.03 + 11.0)) * below;
        rockCol *= mix(vec3(1.0), mix(vec3(1.0), vec3(1.18, 1.14, 1.06), scar), wallK);
      }
#endif
      rockCol *= 1.0 + bedOn * (0.12 * band - 0.06);
      float hard = smoothstep(0.5, 0.75, band);
      bedTilt = bedOn * 0.15 * (bb.z - 0.5) * edge * resA * hard;
      bedLedge = (1.0 - edge) * smoothstep(0.5, 0.6, band) * resA * bedOn;
    }
    alb = mix(alb, rockCol, rockW);
  }
  vec3 ln = n;
  if (rockW > 0.01 && veg > 0.25) {
    float gu = n.y + 0.25 * smoothstep(0.0, -0.4, rcurv) + 0.35 * bedLedge * smoothstep(0.3, 0.45, n.y);
    float gw = clamp(fwidth(gu) * 1.5, 0.05, 0.3);
    float gm = rockW * smoothstep(0.25, 0.5, veg) * smoothstep(0.64 - gw, 0.64 + gw, gu) * (1.0 - smoothstep(2200.0, 2500.0, h)) * smoothstep(0.35, 0.6, nF.y);
    alb = mix(alb, uParcelCol[4] * 0.95, gm);   // (the 3 m turf noise of the full shader is sub-pixel here)
  }
  if (bedTilt != 0.0) ln = normalize(ln + (bedDir - n * dot(bedDir, n)) * bedTilt * rockW);
  // ---- snow: the full shader's rules (height, slope, north faces, hollows); the bump-relief terms are flat at this range ----
  float snow = 0.0;
  if (h > uSnowLine - 900.0 && !built && mat != 7) {
    vec2 xzs = xz + vW.y * vec2(0.6, 0.8);
    vec2 nz2 = vnoise2(xzs * 0.004);
    float nz = nz2.x * 1.4 + nz2.y * 0.6 - 1.0;
    vec3 ns = normalize(mix(normalize(vN), n, 0.5));
    float north = clamp(-ns.z / max(length(ns.xz), 0.05), -1.0, 1.0) * smoothstep(0.98, 0.7, ns.y);
    float hS = h + nz * 180.0 + 150.0 * north;
#ifndef NO_GSNOW
    hS += 70.0 * (vnoise(xzs * 0.017 + 1.7) - 0.5) + 60.0 * smoothstep(0.5, 0.9, ns.y);
#endif
    float alt = smoothstep(uSnowLine - 100.0, uSnowLine + 450.0, hS), altG = smoothstep(uSnowLine - 450.0, uSnowLine - 100.0, hS);
    if (max(alt, altG) > 0.01) {
      float hollow = smoothstep(-0.03, -0.2, vCurv) + 0.6 * smoothstep(0.0, -0.4, rcurv) - 0.5 * smoothstep(0.0, 0.5, rcurv);
      float gLd = (vNy0 - normalize(vN).y) * smoothstep(0.25, 0.5, vNy0);
      float up = ns.y + 0.85 * gLd + 0.12 * hollow + 0.1 * (vnoise(pc * 0.045 + 3.0) - 0.5);
      float aw = clamp(0.05 + 0.04 * fwS, 0.05, 0.25) + 0.08 * smoothstep(0.0, 0.1, abs(gLd));
      float thr = mix(0.77, 0.6, smoothstep(uSnowLine, uSnowLine + 600.0, hS));
      float nev = altG * smoothstep(0.45, 0.7, nz2.y) * smoothstep(0.35, 0.8, hollow) * smoothstep(0.55 - aw, 0.55 + aw, up);
      snow = max(smoothstep(thr - aw, thr + aw, up) * alt, nev);
      snow *= 1.0 - smoothstep(0.3, 0.55, veg) * (1.0 - rockW) * (1.0 - smoothstep(uSnowLine, uSnowLine + 400.0, h));
      snow = smoothstep(0.2, 0.55, snow);
      alb = mix(alb, texMean(7.0).rgb * (0.95 + 0.08 * rockH), snow);
      ln = normalize(mix(ln, ns, 0.7 * snow));
    }
  }
  if (rcurv != 0.0) {
    float cav = smoothstep(0.0, -0.6, rcurv), rid = smoothstep(0.0, 0.6, rcurv);
    alb *= 1.0 - mix(0.15, 0.35, smoothstep(300.0, 1500.0, camD)) * cav;
    alb = mix(alb, vec3(luma(alb)) * 1.12, 0.12 * rid * (1.0 - snow)) * (1.0 + 0.1 * rid);
  }
  // ---- light ----
  vec3 tl3 = farLight(vW);
  float wallL = smoothstep(0.62, 0.3, slopeC);
  vec2 tl = mix(tl3.xy, vec2(tl3.z, 1.0), wallL);
  float sh = tl.r;
  float ao = tl.g * clamp(1.0 + vCurv * (1.0 - wsel) * 1.5, 0.72, 1.08);
  ao *= mix(1.0, 0.62 + 0.5 * clamp(ln.y - n.y + 0.45, 0.0, 1.0), wallL);
  vec3 lightF = reliefLight(ln, sh, ao);
  lightF += vec3(0.08, 0.075, 0.065) * rockW * (1.0 - max(ln.y, 0.0)) * (1.0 - 0.6 * sh);
  vec3 col = alb * lightF;
  vec3 V = normalize(uCamPos - vW);
  col += uSunCol * pow(max(dot(reflect(-uSunDir, normalize(mix(ln, n, 0.6))), V), 0.0), 10.0) * sh * 0.03 * (snow + (mat == 7 ? 1.0 : 0.0));
  // ---- water: flat, Fresnel sky (the mirror at the lake level), the bed colour by depth; no ripples at this range ----
  float wA = hasMask > 0.5 ? smoothstep(0.12, 0.45, m.r) : step(min(abs(h - uLakes.x), abs(h - uLakes.y)), 0.9) * step(0.9995, slope);
  col *= 1.0 - 0.4 * smoothstep(0.01, 0.15, m.r) * (1.0 - wA) * (1.0 - rockW);
  if (wA > 0.01 && uReflPass < 0.5) {
    float dep = hasMask > 0.5 ? smoothstep(0.55, 0.95, textureLod(mask, vUvM, 2.0).r) : 1.0;
    vec3 R = reflect(-V, vec3(0.0, 1.0, 0.0)); R.y = abs(R.y);
    float fres = 0.02 + 0.98 * pow(1.0 - max(V.y, 0.0), 5.0);
    vec3 refl = abs(h - uWaterLevel) < 3.0 ? reflSample(R) : skyColor(R);
    vec3 Lw = reliefLight(vec3(0.0, 1.0, 0.0), sh, 1.0);
    vec3 body = mix(vec3(0.075, 0.08, 0.055), vec3(0.016, 0.042, 0.04), dep) * Lw;
    col = mix(col, mix(body, refl * mix(0.45, 1.0, dep), clamp(fres, 0.0, 1.0)), wA);
  }
  col = col * vAerA + vAerI;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
#endif
void main() {
  if (uReflPass > 0.5 && vW.y < uWaterLevel - 2.0) discard;
  if (uHoleN > 0 && inHole(vW.xz, vW.y)) discard;
#ifdef FAR_LITE
  farMain(); return;
#endif
  vec3 n = normalize(vN);
  // the triangle's true orientation: smooth vertex normals at a cliff lip say 'ramp' where the face is vertical, and every
  // top-down projection (relief, hint, planar texture) then smears down it as curtains
  vec3 nF = normalize(cross(dFdx(vW), dFdy(vW))); nF *= sign(nF.y + 1e-4); float fUp = smoothstep(0.15, 0.4, nF.y);
#ifndef NO_GWALL
  // [ground] Alain 21:35 'narrow long vertical features (Ischmeer, Eiger): are they triangles?' - yes: the quantized mesh
  // spans cliffs with long lip-to-foot slivers, and every projection choice keyed to the per-triangle face normal switched
  // from sliver to sliver (x vs z projection, rib direction, tone axes): one stripe per triangle. Those choices now use a
  // face normal pulled 70 % toward the smooth vertex normal; fUp / slopeC keep the true face (curtain guards).
  vec3 nFs = normalize(mix(nF, normalize(vN) * sign(vN.y + 1e-4), 0.7));
#else
  vec3 nFs = nF;
#endif
  // per-pixel relief from swissALTI3D 2 m (crisp, ragged ground) replaces the mesh's interpolated vertex normals up to
  // ~70 deg; steeper walls keep the mesh (the 2 m grid has too few samples there)
  float rcurv = 0.0, relW = 0.0, rSlope = 1.0;
  if (hasRelief > 0.0) {   // [load] 0..1: fades in when the map arrives after the tile
    // on steep faces a 2 m texel spans 1/n.y metres of wall: sample a blurrier mip there so it does not smear into streaks
    vec4 rr = texture2D(relief, vUv, clamp(log2(1.0 / max(n.y, 0.15)) * 0.7, 0.0, 1.5));
    if (rr.a > 0.5) {
      vec2 rxz = rr.rg * 2.0 - 1.0;
      vec3 nr = vec3(rxz.x, sqrt(max(1.0 - dot(rxz, rxz), 0.0)), rxz.y);
      // planar 2 m samples smear down steep faces (vertical streaks): fade the map out between 65 and 50 deg
      float rw = smoothstep(0.5, 0.72, n.y);   // mesh slope only; steeper than ~50 deg the planar map stretches into vertical curtains (Ischmeer)
      rw *= smoothstep(0.35, 0.55, nr.y) * fUp;       // the DEM itself says cliff where the coarse mesh is a 50-60 deg ramp: its few texels smear down it
#ifndef NO_GWALL
      rw *= smoothstep(0.6, 0.8, nF.y) * smoothstep(0.55, 0.75, nr.y);   // [ground] Ischmeer / Eiger: the 2 m top-down DEM normals drew the dense vertical hairlines on 40-60 deg faces (uDbg 4); walls keep the mesh + wall relief
#endif
      rw *= hasRelief;
      n = normalize(mix(n, nr, rw * (1.0 - gT(1.0))));
      rcurv = (rr.b * 2.0 - 1.0) * rw; relW = rw; rSlope = mix(1.0, nr.y, hasRelief);   // the true 2 m slope: decides rock vs ground on coarse cliff triangles
    }
  }
  float slope = n.y, h = vW.y;
  // rock / ground decisions: a coarse lip triangle that really is a wall (true face > ~65 deg) stays rock even where its
  // smooth vertex normals still say 'ledge' (top-down grass and hint hung down the Ischmeer wall as green drips)
  float slopeC = min(slope, nF.y + 0.28);   // only true walls: a +0.15 margin turned 55-60 deg road-cut facets into rock triangles
  vec2 xz = vW.xz;
  float fw = max(length(fwidth(xz)), 1e-3);            // metres per pixel
  vec4 m = hasMask > 0.5 ? texture2D(mask, vUvM) : vec4(0.0);
  vec4 L = vec4(0.0);
  vec2 j = vec2(0.0);
  if (hasLC > 0.5) {
    // class borders: the nearest-sampled raster is domain-warped by two octaves scaled to its own texel (~1.5 and ~0.5
    // texels), so its pixel stairs become a ragged 1-3 m natural edge (review: staircase land-cover edges)
    float tm = uTileM / uLcSize.x;
    // [perf] only where a texel is at least ~1 px: further out the stairs are sub-pixel
    if (fw < 1.2 * tm) j = ((vnoise2(xz / (2.6 * tm)) - 0.5) * 1.6 + (fw < 0.4 * tm ? (vnoise2(xz / (0.9 * tm) + 17.3) - 0.5) * 0.6 : vec2(0.0))) / uLcSize;
    L = textureLod(lc, vec2(vUvM.x, 1.0 - vUvM.y) + j, 0.0);   // NEAREST, no mips: textureLod keeps the branch real (G3)
  }
  int cls = hasLC > 0.5 ? int(L.r * 255.0 + 0.5) : -1;
  float ang = L.b * 3.14159;
  vec2 acr = vec2(-sin(ang), cos(ang));
  float across = dot(xz, acr);
  bool built = cls >= 26;
  // ---- the place's colour: SWISSIMAGE low-passed to ~30 m (never shown as an image) ----
  vec2 hUv = uHintRect.xy + vUv * uHintRect.zw;   // inside the padded hint canvas (blur continues across tile edges)
  vec3 lp = texture2D(map, hUv, uHintBias + 2.0).rgb;   // ~80 m, for rock colour and water
  // on walls the orthophoto is stretched vertically (any variation becomes vertical streaks): take a ~300 m average there
  vec3 lpW = textureLod(map, hUv, uHintBias + 3.5).rgb;   // explicit LOD: on walls the screen derivatives pick a sharp mip and draw hairline streaks
  float wsel = smoothstep(0.55, 0.38, slopeC);           // 0 ground, 1 wall
  vec3 hint = mix(texture2D(map, hUv, uHintBias).rgb, lpW, wsel);
  // surface coordinates: plan view on the ground, (horizontal tangent, height) on walls, so nothing is projected
  // straight down a wall (which streaks)
  vec2 tH = normalize(vec2(-n.z, n.x) + vec2(1e-4, 0.0));
  vec2 wc = vec2(dot(xz, tH), vW.y);
  vec2 pc = wsel > 0.5 ? wc : xz;
  float hl = luma(hint);
  float gr = hint.g / (hint.r + hint.g + hint.b + 1e-3);
  float sat = (max(hint.r, max(hint.g, hint.b)) - min(hint.r, min(hint.g, hint.b))) / max(max(hint.r, max(hint.g, hint.b)), 1e-3);
  float veg = smoothstep(0.35, 0.41, gr) * (1.0 - smoothstep(0.4, 0.6, hl));
  float mtn = smoothstep(1100.0, 1600.0, h);
  float forest = built ? 0.0 : m.g;
  // ---- material choice: land-cover class first, then forest/glacier masks, then the hint (alpine ground without LWB data) ----
  int mat = 0; float k = 0.7, kl = 1.0;
  float snowy = smoothstep(0.4, 0.6, hl) * (1.0 - smoothstep(0.1, 0.22, sat));
  float camD = length(vW - uCamPos);
  // smooth pixel footprint (m) on the surface, from distance and the interpolated normal: fades of bumped heights must not
  // use fwidth, which steps from quad to quad (the steps' derivatives drew the pixel checker on the hero rock bands, B3)
  float fwS = 1.4 * camD * uPxK / max(abs(dot(normalize(vN), (uCamPos - vW) / max(camD, 1e-3))), 0.2);
  // roads: the 3D ribbons (roads.js) draw them near the camera, so the ground under the road class is verge there and
  // asphalt only where the ribbons have faded out (120-250 m); no darker band beside the ribbons
  bool farRoad = cls == 31 && camD > 180.0;
  if (cls == 26 || farRoad) { mat = 3; k = 0.1; kl = 0.4; }
  // [roads] r6: tracks (not paths: some swisstopo paths have no OSM way, c25) near the camera inside the loaded road tiles are drawn by roads.js (soft blended overlay): the
  // ground there is verge, so no pixel-edged gravel band shows beside or across the narrow trail (Alain c3 / c4 / c9)
  else if (cls == 33 && camD < 150.0 && trampleAt(vW.xz).a > 0.5) { }   // [trample] the OSM path is worn into the ground here
  else if (cls == 32 && camD < 160.0 && vW.x > uTrailBox.x && vW.x < uTrailBox.z && vW.z > uTrailBox.y && vW.z < uTrailBox.w) { }
  else if (cls == 32 || cls == 33 || cls == 34) { mat = 4; k = 0.35; kl = 0.6; }
  else if (cls == 30) { mat = 8; k = 0.2; kl = 0.5; }
  else if (cls == 25) { mat = 5; k = 0.5; }
  else if (cls >= 5 && cls <= 10) { mat = 2; k = 0.75; }
  else if (forest > 0.5) { mat = 1; k = 0.5; }
  else if (m.b > 0.5 || (snowy > 0.5 && h > 1800.0 && (h > uSnowLine - 300.0 || slopeC > 0.9))) { mat = 7; k = 0.35; }   // photo-white below the snow line: only flat firn (else pale rock or another season)
  else if (cls <= 0 && mtn > 0.5 && veg < 0.4) { float hi = smoothstep(1900.0, 2500.0, h); mat = 5; k = mix(0.6, 0.25, hi); kl = mix(1.0, 0.35, hi); }   // high debris: the photo's shade (north faces) made it mud-olive
  float wv = vnoise(pc * 0.021);
  float S = matScale(mat);
  vec4 T = matS(float(mat), xz, S, wv);
  if (wsel > 0.0) T = mix(T, matS(float(mat), wc, S, wv), wsel);
  vec3 alb = tinted(T, mat, hint, k, kl);
  if (mat == 1) alb = luma(T.rgb) / max(luma(uMatMean[1]), 0.01) * vec3(0.05, 0.062, 0.032) * clamp(luma(hint) / 0.05, 0.8, 1.25);   // forest floor: dark olive (hint hue went purple in shade)
  float bumpH = T.a, bumpK = mat == 0 ? 0.25 : mat == 5 ? 1.2 : mat == 4 ? 0.6 : mat == 7 ? 0.15 : 0.4;
  // ---- grassland patchwork: one uniform state per LWB parcel (landcover.js parcelState), crisp parcel edges, no
  //      large-scale gradients (the hint only nudges brightness of unmapped natural/alpine grass) ----
  float pseed = fract(L.g * 7.13 + 0.17);
  int pst = -1;
  float gSheen = 0.0;   // [meadow] sward sheen weight (set in the meadow block, used in the light)
  if (mat == 0) {
    pst = cls == 1 ? (pseed < 0.34 ? 0 : pseed < 0.66 ? 1 : 2) : (cls == 11 || cls == 16) ? (pseed < 0.5 ? 1 : 2)
        : (cls == 2 || cls == 13) ? 2 : cls == 3 ? 3 : cls == 4 ? 4 : (cls == 23 || cls == 24) ? 5 : (cls == 14 || cls == 22) ? 7
        : (h > 1800.0 ? 4 : 6);
    if (pst == 0 && h > 1600.0) pst = 1;   // same rule as landcover.js parcelState: mown pale parcels read as flat rectangles up high
    vec3 pc0 = uParcelCol[pst] * (0.92 + 0.16 * fract(L.g * 13.7));
    ${PARCEL_HUE_GLSL}   // [light] parcel hue spread, less chroma (?lpal=0 off)
    if (pst >= 4 && pst != 5) pc0 *= mix(1.0, clamp(luma(hint) / 0.13, 0.75, 1.3), 0.35);
    // ---- field borders, one seeded kind per border (the pair of parcel ids): plain, unmown strip with flowers, bank
    //      (Rain: a low mound, lit on one side), tractor track along the edge, fence line. Near the camera only. ----
    float bEdge = 0.0, bBand = 0.0, bKind = -1.0, bSide = 0.0;
#ifndef FAR_TIER
    if (hasLC > 0.5 && fw < 3.0) {
      vec2 q = vec2(vUvM.x, 1.0 - vUvM.y) + j; float o1 = max(1.0, fw * 1.2) / uTileM, o2 = max(2.6, fw * 3.0) / uTileM;   // >= ~1-3 px wide at any range
      vec4 a1 = textureLod(lc, q + vec2(o1, o1), 0.0), a2 = textureLod(lc, q - vec2(o1, o1), 0.0);
      vec4 b1 = textureLod(lc, q + vec2(o2, -o2), 0.0), b2 = textureLod(lc, q - vec2(o2, -o2), 0.0);
      float d1 = step(0.003, abs(a1.g - L.g) + abs(a1.r - L.r)), d2 = step(0.003, abs(a2.g - L.g) + abs(a2.r - L.r));
      float d3 = step(0.003, abs(b1.g - L.g) + abs(b1.r - L.r)), d4 = step(0.003, abs(b2.g - L.g) + abs(b2.r - L.r));
      bEdge = max(d1, d2); bBand = max(d3, d4) * (1.0 - bEdge);
      float nb = d1 > 0.5 ? a1.g : d2 > 0.5 ? a2.g : d3 > 0.5 ? b1.g : b2.g;
      if (bEdge + bBand > 0.0) { bKind = hash(vec2(min(L.g, nb), max(L.g, nb)) * 997.0 + 3.1); bSide = d1 + d3 > 0.5 ? 1.0 : -1.0; }
    }
#endif
    float bFade = 1.0 - smoothstep(1.5, 3.0, fw);
    alb = T.rgb * (pc0 / max(uMatMean[0], vec3(0.004))) * uGrassTint;
    // within-parcel variation, several scales, no large gradients: moisture / clover patches (~9 m), tussocks (~2 m),
    // wheel tracks on mown and regrowth parcels, cow paths and trampled spots on pasture, dandelions in short grass
    {
#ifdef FAR_TIER
      float m9 = vnoise(pc * 0.11 + L.g * 50.0), m2 = 0.5, m25 = vnoise(pc * 0.04 + L.g * 31.0);   // m2 is weighted 0 beyond 0.4 m/px
#else
      float m9 = vnoise(pc * 0.11 + L.g * 50.0), m2 = vnoise(pc * 0.55), m25 = vnoise(pc * 0.04 + L.g * 31.0);
#endif
      alb *= 0.93 + 0.14 * m25;                                            // 20-30 m patches (moisture, regrowth, dung)
      alb *= (0.94 + 0.12 * m9) * mix(1.0, 0.95 + 0.1 * m2, 1.0 - smoothstep(0.15, 0.4, fw));
      alb.b *= 1.0 + 0.18 * (m9 - 0.5);                                   // clover-rich patches a touch bluer
      if (pst <= 1) {
        float tr = fract(across / 18.0 + pseed);
        float rut = (smoothstep(0.095, 0.1, tr) - smoothstep(0.12, 0.125, tr)) + (smoothstep(0.195, 0.2, tr) - smoothstep(0.22, 0.225, tr));
        alb *= 1.0 - 0.08 * rut * (1.0 - smoothstep(0.2, 0.6, fw));
      }
      if (pst == 3) {
        float path = 1.0 - smoothstep(0.004, 0.012, abs(vnoise(pc * 0.025 + 7.0) - 0.5));
        alb = mix(alb, vec3(0.13, 0.11, 0.07), 0.6 * path * (1.0 - smoothstep(0.3, 1.0, fw)));
        alb *= 0.86 + 0.28 * vnoise(pc * 0.13);
      }
    }
#ifndef NO_GMID
    { // [ground] mid-distance meadow (100-800 m, Fable art 3), rule-based: concave flat ground wetter (deeper, bluer green),
      // steep thin soil drier (yellower), ~100 m moisture patches; on pasture / natural grass, shrub clumps and stones
      // as dots from ~130 m (the 3D shrubs of meadowlife.js end at 150 m), denser on steep ground, stones higher up
      float slp = 1.0 - n.y;
      float wetM = clamp(smoothstep(-0.02, -0.15, vCurv) * (1.0 - smoothstep(0.08, 0.25, slp)) + 0.6 * (vnoise(pc * 0.009 + L.g * 3.0) - 0.5), 0.0, 1.0);
      float dryM = smoothstep(0.12, 0.35, slp) * (1.0 - wetM);
      alb *= mix(vec3(1.0), vec3(0.88, 0.97, 0.97), wetM) * mix(vec3(1.0), vec3(1.07, 1.03, 0.86), 0.8 * dryM);
      vec2 gc = floor(pc / 9.0), gf = fract(pc / 9.0) - 0.5, go = vec2(hash(gc + 5.1), hash(gc + 9.7)) - 0.5;
      float gDen = ((pst >= 3 && pst != 5) ? 1.0 : 0.0) * (0.1 + 0.35 * smoothstep(0.1, 0.4, slp));
      float gRad = 1.1 + 1.6 * hash(gc + 2.3), gAa = max(0.4, fw);
      float gDot = step(hash(gc * 1.7 + 0.3), gDen) * (1.0 - smoothstep(gRad - gAa, gRad + gAa, length(gf - go * 0.6) * 9.0))
                 * smoothstep(120.0, 170.0, camD) * (1.0 - smoothstep(1.2, 2.5, fw));
      float gRock = step(0.55, hash(gc + 7.7)) * smoothstep(1500.0, 1900.0, h + 300.0 * slp);
      alb = mix(alb, mix(alb * vec3(0.5, 0.6, 0.46), vec3(0.2, 0.195, 0.18), gRock), 0.8 * gDot);
    }
#endif
#ifndef FAR_TIER
#ifndef NO_MEADOWFX
    // [meadow] sward volume: ~0.4 m tufts and ~1.5 m clumps as a height field, darker hollows and lighter sun-facing tops
    // (the field sampled again a step towards the sun), lush / dry patches, contour cow paths on steep pasture. Fades out
    // before its scales alias; the 3D tufts of meadowlife.js carry it near the camera.
    // (round 2: the tuft / clump / dry-patch colouring and the sheen were cut: at 20 m they read as pale patchy blotches;
    // the base colour stays the parcel colour, the 3D tufts carry the texture)
#ifndef MID_TIER   // [perf] fw < 0.8 only: compiled out of the mid tier
    if (fw < 0.12 && uMeadowFx > 0.5) {   // fine tuft grain only, close up, +-5 %
      float tall = (pst == 2 || pst == 6 || pst == 7) ? 1.0 : pst == 0 ? 0.3 : 0.6;
      alb *= 1.0 + 0.1 * (vnoise(pc * 2.4 + 5.1) - 0.5) * tall * (1.0 - smoothstep(0.05, 0.12, fw));
    }
    if ((pst == 3 || pst == 4) && fw < 0.8 && uMeadowFx > 0.5) {
      float tn = sqrt(max(1.0 - n.y * n.y, 0.0)) / max(n.y, 0.2);   // rise per metre
      float steepP = smoothstep(0.45, 0.65, tn) * (1.0 - smoothstep(1.0, 1.3, tn));   // only really steep pasture (> ~25 deg)
      float sp = 0.55, hc = (h + 1.6 * (vnoise(pc * 0.06 + 3.3) - 0.5)) / sp, aw = fw * tn / sp;
      if (steepP > 0.0 && aw < 0.35) {
        float tp = fract(hc), pw = 0.12 + 0.6 * aw;
        float trod = (1.0 - smoothstep(pw * 0.5, pw, abs(tp - 0.5) * 2.0 - 0.6)) * smoothstep(0.5, 0.7, vnoise(vec2(dot(pc, vec2(-n.z, n.x)) * 0.06, floor(hc) * 0.37)));   // broken, short pieces (no contour rings)
        trod *= steepP * (1.0 - smoothstep(0.2, 0.35, aw));
        alb = mix(alb, alb * vec3(0.88, 0.84, 0.76), 0.5 * trod);   // trodden: darker, browner sward, not bare earth stripes
        alb *= 1.0 + 0.05 * steepP * (1.0 - smoothstep(0.2, 0.35, aw)) * smoothstep(0.62, 0.8, tp) * (1.0 - smoothstep(0.8, 0.9, tp));   // the lip below each path catches light
      }
    }
#endif
#endif
#endif
#ifndef NO_MEADOWFX
    if (uMeadowFx > 0.5) {   // [meadow] round blossoms by state (none on mown parcels' fresh cut, many on tall / natural meadows)
      float bd = pst == 2 ? 0.6 : pst == 6 ? 0.45 : pst == 4 ? 0.42 : pst == 7 ? 0.25 : pst == 1 ? 0.22 : pst == 3 ? 0.18 : pst == 5 ? 0.1 : 0.03;
      vec4 bl = meadowBloom(pc, fw, bd, fract(L.g * 5.3) * 10.0, step(1800.0, h));
      alb = mix(alb, bl.rgb, bl.a);
    }
#endif
    if (bKind >= 0.0) {
      float e = bEdge, b = bBand;
      if (bKind < 0.25) {}                                                                                  // plain mown edge
      else if (bKind < 0.5) { alb = mix(alb, alb * vec3(0.78, 0.86, 0.95), e * bFade);                    // unmown strip + flowers
        vec4 bl = meadowBloom(pc, fw, 0.75 * e, 4.7, step(1800.0, h)); alb = mix(alb, bl.rgb, bl.a); }   // [meadow] round blossoms
      else if (bKind < 0.7) alb *= mix(1.0, 1.0 + 0.16 * bSide, max(e, b) * bFade) * mix(vec3(1.0), vec3(1.08, 1.02, 0.85), max(e, b) * bFade * 0.6);   // bank, drier
      else if (bKind < 0.85) {}   // [ground] c26: the parcel-edge 'dirt track' ran along field edges and stopped short of the roads (no connection): removed
      else alb *= 1.0 - 0.3 * e * bFade * (1.0 - smoothstep(0.0, 0.5, abs(fract(dot(pc, vec2(0.33, 0.21))) - 0.5) * 2.0 - 0.6));   // fence line
    }
    // mown parcels: tractor-width stripes (~6 m, light/dark by mowing direction) and, on some, windrows of drying hay
    if (pst == 0) {
      float st = sin(6.2832 * across / 12.0);
      alb *= 0.98 + 0.04 * smoothstep(-0.25, 0.25, st) * (1.0 - smoothstep(0.15, 0.5, fw));   // [ground] faint, near only (read as stripes from afar)
      if (fract(pseed * 7.7) < 0.15) {   // [ground] fewer                                       // windrows (Schwaden), every ~7 m, on some parcels
        float wr = abs(fract(across / 7.0 + pseed + 0.04 * (vnoise(xz * 0.05) - 0.5)) - 0.5) * 7.0;   // metres from the row centre
        float row = 1.0 - smoothstep(0.35, 0.35 + max(0.6, fw * 0.9), wr);
        alb = mix(alb, alb * vec3(1.12, 1.02, 0.7), row * 0.5 * (1.0 - smoothstep(0.3, 0.8, fw)));   // [ground] hay relative to the sward, near only: no far stripes
      }
    }
    if (pst == 1) alb *= 1.0 + (0.025 * smoothstep(-0.25, 0.25, sin(6.2832 * across / 12.0 + 1.3)) - 0.0125) * (1.0 - smoothstep(0.15, 0.5, fw));   // [ground] fainter, near only   // faint regrowth stripes
    // [meadow] (the pst 2 square flower cells are now meadowBloom above)
  }
  // alpine grass thins into scree where the hint turns grey: height-blended, a narrow (1-2 m) transition
  if (mat == 0 && mtn > 0.0 && cls <= 0) {
    vec4 T2 = matS(5.0, xz, 6.0, wv);
    float toScree = smoothstep(-0.06, 0.06, (0.4 - veg) * mtn + 0.25 * (T2.a - T.a) + 0.08 * (vnoise(pc * 0.07) - 0.5));
    if (toScree > 0.01) { alb = mix(alb, tinted(T2, 5, hint, 0.6, 1.0), toScree); bumpH = mix(bumpH, T2.a, toScree); }
  }
  // crop rows (maize, potato, beet, vine): green rows over soil, <5 % value change; the 3D maize is fields.js
  if (cls == 5 || cls == 7 || cls == 8 || cls == 12) {
    float P = cls == 8 ? 0.5 : cls == 12 ? 1.8 : 0.75, row = smoothstep(-0.2, 0.6, sin(6.2832 * across / P)) * (1.0 - smoothstep(0.2, 0.5, fw / P));
    vec4 G = matS(0.0, xz, 1.6, wv);
    alb = mix(alb, tinted(G, 0, hint, 0.6, 1.0), row * 0.7);
  }
  vec3 bumpN = vec3(0.0);
  // ---- cliffs: triplanar greyscale rock detail x the 120 m low-pass colour (snow-white and green taken out) ----
  float wall = 1.0 - smoothstep(0.6, 0.72, slopeC);   // all rock on faces steeper than ~50 deg: top-down ground colour hung down walls as curtains
  float bare = (1.0 - smoothstep(0.55, 0.8, slopeC)) * (1.0 - veg) * mtn;
  float rockW = built || uNoRock > 0.5 ? 0.0 : clamp(max(wall * (1.0 - 0.6 * veg * smoothstep(0.45, 0.6, slopeC)), bare * 0.7), 0.0, 1.0) * (1.0 - 0.8 * forest * smoothstep(0.45, 0.65, slopeC));   // top-down masks never on faces > ~50 deg
  vec3 albG = alb;   // the ground material before rock: grass returns on ledges and in gullies (below)
  float gullyW = 0.0;   // wall gullies and chimneys (snow below the line lies only there)
  vec3 dbgA = vec3(0.5), dbgB = vec3(0.5);   // debug 11: rock texture detail, 12: rock structure factor (beds, joints, gullies)
  float rockH = 0.5, ledge = 0.0, snowCand = 0.0, bedLedge = 0.0, bedTilt = 0.0, ledgeBand = 0.0, macroH = 0.0;
  vec3 bedDir = vec3(0.0, 1.0, 0.0);
  if (rockW > 0.01) {
    // 2D noise fields of the rock vary with height too: xz alone is constant down a wall (vertical colour curtains)
    vec2 xzw = xz + vW.y * vec2(0.6, 0.8);
    // triplanar with the small projections dropped (weights renormalised): usually 1-2 fetches instead of 3 x 2
    vec3 w = pow(abs(n), vec3(4.0)); w /= (w.x + w.y + w.z);
    w.y *= smoothstep(0.6, 0.7, n.y) * fUp;
#ifndef NO_GWALL
    w.y *= smoothstep(0.5, 0.68, nF.y);   // [ground] Ischmeer: the top-down projection on true faces > ~50 deg is stretched down them (long vertical streaks)
#endif
    w.x *= smoothstep(0.12, 0.3, abs(nFs.x)); w.z *= smoothstep(0.12, 0.3, abs(nFs.z));   // never a projection the true face runs along (stripes)                   // no top-down projection on faces steeper than ~50 deg (curtains)
    if (w.x + w.y + w.z < 1e-3) w = abs(nFs);
    w /= (w.x + w.y + w.z); w = max(w - 0.1, 0.0); w /= (w.x + w.y + w.z + 1e-5);
    float fwr = fwS;   // footprint on walls (fwidth(xz) is ~0 on a vertical face); smooth, see fwS
    bool far = fwr > 0.3; gFwr = fwr; gFb = smoothstep(0.22, 0.45, fwr);   // [ground] gFb: soft near/far switch
    vec4 R = vec4(0.0);
    float rsel = vnoise(xzw * 0.0015 + 5.0), rl = rsel < 0.42 ? 6.0 : rsel < 0.62 ? 9.0 : 10.0;
    float wm = max(w.x, max(w.y, w.z));
    if (w.x > 0.0) R += w.x * rockP(rl, vec2(vW.z, vW.y), wv, far, w.x == wm);
    if (w.z > 0.0) R += w.z * rockP(rl, vec2(vW.x, vW.y), wv, far, w.z == wm && w.x != wm);
    if (w.y > 0.0) R += w.y * rockP(rl, xz, wv, far, w.y == wm && w.x != wm && w.z != wm);
    vec3 rMean = uMatMean[int(rl)];
    rockH = R.a;
    vec3 lpr = mix(lp, lpW, smoothstep(0.65, 0.35, slopeC));
    float lpl = luma(lpr), lps = (max(lpr.r, max(lpr.g, lpr.b)) - min(lpr.r, min(lpr.g, lpr.b))) / max(max(lpr.r, max(lpr.g, lpr.b)), 1e-3);
    snowCand = smoothstep(0.35, 0.6, lpl) * (1.0 - smoothstep(0.08, 0.2, lps));
    vec3 lpHue = clamp(lpr / max(lpl, 0.005), vec3(0.8), vec3(1.25));
    lpHue = mix(vec3(1.0), lpHue, 0.5 * (1.0 - smoothstep(0.36, 0.42, lpr.g / (lpr.r + lpr.g + lpr.b + 1e-3))));
    float hintFar = smoothstep(300.0, 800.0, camD) * smoothstep(0.4, 0.6, slopeC) * fUp;   // walls: never the top-down hint (smeared curtains)
    snowCand *= hintFar;                                                   // near: snow from geometry only, no hint wash
    lpHue = mix(vec3(1.05, 1.0, 0.93), lpHue, hintFar);
    lpl = mix(0.2 + 0.06 * vnoise(xzw * 0.02 + 4.0), lpl, hintFar);
    vec3 rockCol = lpHue * clamp(lpl * 1.3, 0.2, 0.34) * uRockTint;   // limestone albedo ~0.2-0.34 (sunlit ~sRGB 150-175)           // sunlit limestone ~0.25-0.35 after light
#ifndef NO_GWALL
    // [ground] Eiger north face / Ischmeer (Alain 2026-12-18: 'why can't it all be like the darker parts'): near walls had one
    // flat light grey (lpl = 0.2 + noise, clamped at 0.34) and far walls the photo's brightness smeared down the face as long
    // streaks. On steep faces the brightness now comes from weathering tone in face coordinates (along the face, height):
    // 40-120 m patches of darker and lighter weathered limestone; the photo keeps only the hue there.
    float gWk = smoothstep(0.78, 0.45, slopeC);
    if (gWk > 0.0) {
      // two vertical projections blended by the true face direction (a tangent from the per-pixel normal drew hairline streaks)
      vec2 ax = abs(nFs.xz) + 1e-3; ax /= ax.x + ax.y;
      float m1 = ax.x * vnoise(vec2(vW.z, vW.y) * 0.014 + 7.7) + ax.y * vnoise(vec2(vW.x, vW.y) * 0.014 + 3.1);
      float m2 = ax.x * vnoise(vec2(vW.z, vW.y) * 0.06 + 2.3) + ax.y * vnoise(vec2(vW.x, vW.y) * 0.06 + 6.4);
      float tone = 0.62 + 0.3 * m1 + 0.25 * (m2 - 0.5);
      float lw = mix(0.2 + 0.06 * vnoise(xzw * 0.02 + 4.0), clamp(lpl * 1.3, 0.2, 0.34), 0.35);   // photo brightness: a third at most
      rockCol = mix(rockCol, mix(lpHue, vec3(1.04, 1.0, 0.94), gWk) * lw * uRockTint * tone, gWk);   // [ground] walls: photo luminance only, no smeared photo chroma
    }
#endif
    // detail: the CC0 photo rock relative to its own mean (luminance and a little of its colour); procedural fallback greyscale
    vec3 detail3 = hasCC0 > 0.5 ? mix(vec3(luma(R.rgb) / max(luma(rMean), 0.01)), R.rgb / max(rMean, vec3(0.01)), 0.35) : vec3(1.0 + 0.9 * (R.r - 0.5));
    vec3 detail = clamp(detail3, vec3(0.35), vec3(1.8));
#ifndef NO_GWALL
    detail = mix(detail, clamp(pow(detail, vec3(1.7)), vec3(0.3), vec3(2.0)), smoothstep(0.78, 0.45, slopeC));   // [ground] walls: crisper rock grain (the smooth light planes)
#endif
    rockCol *= detail * (1.0 - 0.25 * (1.0 - wsel) * smoothstep(-0.03, -0.16, vCurv));
    dbgA = detail * 0.5; vec3 rc0 = rockCol;
    // bedding anchored in 3D (Helvetic limestone dips gently): bands 0.6-8 m, warped; harder beds lighter and ledged,
    // the octave chosen from the pixel footprint so far faces keep thick bed groups instead of a maze
    {
      // gentle dips (8-18 deg): on a steep face the beds then run as near-level strata whatever the face's bulges; with
      // 25-35 deg every 50 m bulge moved the beds by ~25 m and they closed into contour swirls (look B2, wood grain)
      float daz = 6.2832 * vnoise(xzw * 0.00025 + 3.7), dip = 0.14 + 0.17 * vnoise(xzw * 0.0007 + 9.1);
      vec3 bd = vec3(sin(dip) * cos(daz), cos(dip), sin(dip) * sin(daz)); bedDir = bd;
      vec2 fcell = floor(vec2(xzw.x + 0.35 * xzw.y, xzw.y) / vec2(260.0, 190.0));   // fault blocks (sheared grid)
      float bwv = 7.0 * vnoise(xzw * 0.0025 + 1.3) + 12.0 * step(0.8, hash(fcell)) + 3.0 * (1.0 - smoothstep(0.7, 1.0, fwr)) * (vnoise(vec2(vW.x + vW.z, vW.y) * 0.03) - 0.5);   // no hard switch: a step in b is a step in the bumped strata
      float b = dot(vW, bd) + bwv;
      // FIXED octaves: bed scale 1.2 m x 4^k, the two nearest the footprint blended (a scale that followed the footprint
      // continuously made every bed slide as the camera moved: the playtest's 'millions of flickering pixels')
      // bed thickness varies with the stratigraphic level (a monotone 1D warp of b, +-35 %), never with map position: a
      // thickness from 2D noise divided b by a field and drew closed rings around its extrema (look B2, the wood grain)
      b += 40.0 * vnoise(vec2(b * 0.006, 4.4));
      float thick = 1.3;
      float lev = log2(max(fwr * 6.0 / (1.2 * thick), 1.0)) * 0.5, k0 = floor(lev), kt = fract(lev);
      float bsA = 1.2 * thick * exp2(2.0 * k0), bsB = bsA * 4.0;
      float o3 = b / (bsA * 11.0), h3 = hash(vec2(floor(b / (1.2 * thick * 44.0)), 1.7));   // slab packages: one fixed size
      vec3 bandA, bandB;   // (value, edge profile, sawtooth) per octave
      // ragged beds (look B2, wood grain): the bed coordinate is warped in 2D, along the strike and across the beds, by about
      // one bed (each boundary wanders on its own, beds pinch out into lenses); a 1D warp of b only respaced the same smooth
      // contours, which on a curved face close into concentric rings
      float strk = dot(vW.xz, normalize(vec2(-bd.z, bd.x) + 1e-4));
      {
        float bw = b + bsA * (0.2 * sin(b / (bsA * 2.3)) + 0.12 * sin(b / (bsA * 0.83) + h3 * 6.0) + 0.9 * (vnoise(vec2(strk / (bsA * 6.0), b / (bsA * 2.5)) + k0 * 3.7) - 0.5));
        float o = bw / (bsA * mix(0.7, 1.6, h3)), aa = clamp(fwr / bsA * 3.0, 0.0, 1.0);   // edge width grows to >= 1 px
        bandA = vec3(hash(vec2(floor(o) + k0 * 17.0, 3.1)), smoothstep(0.0, 0.12 + 0.3 * aa, fract(o)) * (1.0 - smoothstep(0.88 - 0.3 * aa, 1.0, fract(o))), fract(o));
      }
      {
        float bw = b + bsB * (0.2 * sin(b / (bsB * 2.3)) + 0.12 * sin(b / (bsB * 0.83) + h3 * 6.0) + 0.9 * (vnoise(vec2(strk / (bsB * 6.0), b / (bsB * 2.5)) + (k0 + 1.0) * 3.7) - 0.5));
        float o = bw / (bsB * mix(0.7, 1.6, h3)), aa = clamp(fwr / bsB * 3.0, 0.0, 1.0);
        bandB = vec3(hash(vec2(floor(o) + k0 * 17.0 + 17.0, 3.1)), smoothstep(0.0, 0.12 + 0.3 * aa, fract(o)) * (1.0 - smoothstep(0.88 - 0.3 * aa, 1.0, fract(o))), fract(o));
      }
      // per-bed values (random tone, edge, sawtooth) fade to neutral before a bed is ~3 px: at 1-3 px they alias into the
      // pixel checker of the hero rock bands (look B3); the 4x octave carries the beds there
      bandA = mix(vec3(0.5, 1.0, 0.5), bandA, smoothstep(2.5, 5.0, bsA * 0.7 / fwr));
      bandB = mix(vec3(0.5, 1.0, 0.5), bandB, smoothstep(2.5, 5.0, bsB * 0.7 / fwr));
      vec3 bb = mix(bandA, bandB, smoothstep(0.0, 1.0, kt));
      float band = bb.x, edge = bb.y, h1 = band;
      float resA = 1.0 - smoothstep(0.12, 0.25, fwr / mix(bsA, bsB, smoothstep(0.0, 1.0, kt)));     // thin-bed relief (tilt, steps) only while a bed spans >= ~5 px
      float bedOn = 1.0 - smoothstep(0.72, 0.85, slope);                       // no beds on ground under ~35 deg
      bedOn *= 1.0 - 0.5 * smoothstep(0.7, 0.85, h3);                          // massive slabs: fewer beds (never flat)
      float parF = 1.0 - smoothstep(0.5, 0.8, abs(dot(normalize(vN), bd)));   // faces near parallel to the beds cut them in ring mazes (wood grain)
      bedOn *= parF;
#ifndef NO_GWALL
      bedOn *= max(smoothstep(0.3, 0.6, vnoise(vec2(dot(xzw, vec2(-bd.z, bd.x)) * 0.025, b * 0.05))), 0.55 * smoothstep(0.78, 0.45, slopeC));   // [ground] beds thin out along strike but never vanish on walls (smooth planes)
#else
      bedOn *= smoothstep(0.3, 0.6, vnoise(vec2(dot(xzw, vec2(-bd.z, bd.x)) * 0.025, b * 0.05)));   // beds die out along strike
#endif
      rockCol *= 1.0 + (0.16 * h3 - 0.08) * parF;
      // ---- wall-scale structure, 10-100 m (limestone faces are not smooth bulges): gullies and chimneys as noise of the
      // horizontal position only (constant down the face, whatever the wall's orientation; slowly meandering with height),
      // overhang bands on the thick bed packages, lighter fresh scars; gullies bend the normal (real grooves in the light)
      float wallK = 1.0 - smoothstep(0.2, 0.5, slope);      // true walls only: on slabs, xz noise drew contour swirls
      float pkS = 1.2 * thick * 44.0, pk = fract(b / pkS), pkI = floor(b / pkS);
      float pkAA = smoothstep(2.0, 4.0, 0.03 * pkS / fwr);   // the package-top line (3 % of a package) only while >= ~3 px wide
      float ovh = smoothstep(0.86, 0.97, pk) * step(0.45, h3) * parF * smoothstep(2.5, 5.0, 0.11 * pkS / fwr);
      ledgeBand = step(0.3, h3) * smoothstep(0.955, 0.975, pk) * (1.0 - smoothstep(0.993, 0.999, pk));   // top of a bed package: the ledge that holds snow
#ifndef NO_WALLFX
      // ---- joints (all rock): two vertical joint sets, perpendicular and parallel to the bedding strike, offset per
      // bed like brickwork, irregular spacing: blocky fractured limestone instead of smooth or swirly surfaces ----
      if (fwr < 6.0) {   // beyond, every joint set is faded out by its own footprint test: skip the work
        vec2 sd = normalize(vec2(-bd.z, bd.x) + 1e-4), dd = vec2(-sd.y, sd.x);
        float bedI = floor(b / (1.2 * thick * 4.0));
        float s1 = 3.5 + 6.0 * hash(vec2(bedI, 2.0)), u1 = dot(vW.xz, sd) / s1 + hash(vec2(bedI, 5.0)) * 7.0;
        float s2 = 5.0 + 9.0 * hash(vec2(bedI, 3.0)), u2 = dot(vW.xz, dd) / s2 + hash(vec2(bedI, 9.0)) * 7.0;
        float aa1 = fwr / s1 * 1.5, aa2 = fwr / s2 * 1.5;
        float j1 = 1.0 - smoothstep(0.0, 0.05 + aa1, min(fract(u1), 1.0 - fract(u1))), j2 = 1.0 - smoothstep(0.0, 0.04 + aa2, min(fract(u2), 1.0 - fract(u2)));
        float jOn = smoothstep(0.35, 0.55, hash(vec2(floor(u1), bedI + 0.5))) * (1.0 - smoothstep(0.15, 0.45, aa1));   // off before the spacing is < ~4-10 px (aliasing)
        float jOn2 = smoothstep(0.5, 0.7, hash(vec2(floor(u2), bedI + 1.5))) * (1.0 - smoothstep(0.15, 0.45, aa2));
        float jt = max(j1 * jOn, j2 * jOn2) * bedOn * smoothstep(0.35, 0.65, vnoise(vec2(dot(vW.xz, sd) * 0.05, vW.y * 0.04) + 2.0));   // joints die out: no brickwork grid
        rockCol *= 1.0 - 0.26 * jt;
        // block faces: each joint block a little lighter or darker (fresh / weathered)
        rockCol *= 1.0 + 0.1 * (hash(vec2(floor(u1) + 13.0 * floor(u2), bedI)) - 0.5) * bedOn * (1.0 - smoothstep(0.15, 0.45, max(aa1, aa2)));
      }
#endif
#ifndef NO_WALLFX
      if (wallK > 0.01) {
        vec2 gq = xz + 9.0 * vec2(vnoise(vec2(vW.y * 0.013, 1.7)), vnoise(vec2(vW.y * 0.013, 4.1)));
        float n1 = vnoise(gq * 0.035), n2 = vnoise(gq * 0.11 + 3.0);
        // gullies: on part of the face only; each one may run for one bed package and stop at the ledge (irregular
        // length), width varies along the face; none across the overhang bands
        float gmN = vnoise(vec2(gq.x + gq.y, vW.y * 0.6) * 0.012 + 21.0), gm = smoothstep(0.45, 0.7, gmN);
        // which gullies run: a per-package hash of a slow field (floor(n1 * 6) switched at n1 = 0.5, the gully centre line:
        // half-gullies with a hard edge down the middle, a bump spike)
        gm *= step(0.4, hash(vec2(floor(gmN * 5.0), pkI))) * (1.0 - smoothstep(0.82, 0.9, pk));
        float gw = 0.72 + 0.16 * vnoise(gq * 0.02 + 8.0);
        float gul = smoothstep(gw, 0.97, 1.0 - abs(2.0 * n1 - 1.0)) * gm;
        float chim = smoothstep(0.84, 0.98, 1.0 - abs(2.0 * n2 - 1.0)) * gm * step(0.55, hash(vec2(floor(n2 * 2.0 + 0.5) + 3.0 * floor(n1 * 2.0 + 0.5), pkI + 3.0)));   // selector constant across a chimney
#ifndef NO_GWALL
        // [ground] Alain 22:40 'sharp long narrow features' (Ischmeer, Eiger): uDbg 10 with / without wallfx showed them to be these
        // gullies and chimneys (noise of the horizontal position only: a ~1 m chimney band runs the full face height). Chimneys off,
        // gullies only close up (they read as hairlines from a few hundred m)
        chim = 0.0; gul *= 1.0 - smoothstep(0.1, 0.35, fwr);
#endif
        float depth = gul * 0.7 + chim * 0.4; gullyW = wallK * max(gul, chim);
        macroH -= wallK * depth * 2.5 * (1.0 - smoothstep(0.6, 1.5, fwr));     // gullies and chimneys cut ~2 m into the face (bumped below)
        n = normalize(n - wallK * vec3(0.0, 0.9 * ovh, 0.0));
        // fresh scars only just below the ledge bands and at gully feet
        float below = smoothstep(0.55, 0.7, pk) * (1.0 - smoothstep(0.83, 0.86, pk)) * step(0.45, h3);
        float scar = smoothstep(0.55, 0.75, vnoise(vec2(dot(vW.xz, vec2(0.7, 0.7)), vW.y * 2.0) * 0.03 + 11.0)) * max(below, 0.6 * gul * (1.0 - smoothstep(0.3, 0.5, pk))) * (1.0 - chim);
        float wet = gul * smoothstep(0.55, 0.85, vnoise(vec2((vW.x - vW.z) * 0.15, vW.y * 0.012)));   // ~80 m stains (250 m ones hung as curtains)
        rockCol *= mix(vec3(1.0), (1.0 - 0.36 * depth) * (1.0 - 0.3 * smoothstep(0.97, 1.0, pk) * step(0.45, h3) * parF * pkAA) * mix(vec3(1.0), vec3(1.18, 1.14, 1.06), scar) * (1.0 - 0.35 * wet), wallK);
      }
#endif
      rockCol *= 1.0 + bedOn * (0.12 * band - 0.06);   // half: many even thin beds read as wood grain
      // relief only on the harder (lighter) beds: a ramp on every bed shaded each ring of the grain
      float hard = smoothstep(0.5, 0.75, band);
      rockH = mix(rockH, 0.3 + 0.6 * bb.z * edge, 0.55 * bedOn * resA * hard);   // stepped beds (a ramp per bed), not lines
      bedTilt = bedOn * 0.15 * (bb.z - 0.5) * edge * resA * hard;
      bedLedge = (1.0 - edge) * smoothstep(0.5, 0.6, h1) * resA * bedOn;
      // 10-30 m strata steps as relief (ground agent): each bed package leans out a little and drops back at its base, a
      // step in the light whose top holds snow; the drop widens with the pixel footprint so it never aliases
      {
        // (screen-space derivatives are per 2x2 quad: the step must stay >= ~4 px wide and fade before 10 px per period)
        // [look] 8 px drop and fade at 20-40 px per period (was 4 px, 10-20): on rock bands seen at a grazing angle the smooth
        // footprint fwr under-counts the down-slope pixel size and the step edges sparkled as white single-pixel flecks (hero view)
        float Ps = 1.2 * thick * 12.0, soft = clamp(fwr * 8.0 / Ps, 0.3, 1.0);
        float sp = fract((b + Ps * 0.8 * (vnoise(vec2(strk / (Ps * 5.0), b / (Ps * 2.0)) + 9.3) - 0.5)) / Ps);   // ragged like the beds
        macroH += ${STRATA_ON} * bedOn * Ps * 0.07 * (smoothstep(0.0, 1.0 - soft, sp) - smoothstep(1.0 - soft, 1.0, sp)) * (1.0 - smoothstep(Ps / 40.0, Ps / 20.0, fwr));
      }
      // warm/ochre beds and dark wet streaks down concave lines (waterfall stains), as in the aerial reference
      rockCol *= mix(vec3(1.0), vec3(1.12, 1.0, 0.82), smoothstep(0.55, 0.85, hash(vec2(floor(b / (1.2 * thick * 9.0)), 7.7))) * 0.45 * parF * smoothstep(2.5, 5.0, 1.2 * thick * 9.0 / fwr));   // ochre beds fade before ~3 px
      if (rcurv < -0.02) {
        float streak = smoothstep(0.7, 0.92, vnoise(vec2(dot(vW.xz, normalize(vec2(-n.z, n.x) + 1e-4)) * 0.07, vW.y * 0.01)));
        rockCol *= 1.0 - 0.25 * streak * smoothstep(0.0, -0.3, rcurv);   // wet stains only down concave lines (no curtain)
      }   // wet stains only down concave lines (no curtain)
    }
#ifndef NO_WALLFX
    // 10-100 m wall relief (ground agent): ribs, buttresses and couloirs down the fall line, ridged noise on the true face's
    // two vertical projections stretched ~3x vertically; a height for the screen-space bump below (the walls were smooth
    // pillows between 20 and 100 m)
    {
      float kr = (1.0 - smoothstep(0.6, 0.72, slope)) * (1.0 - smoothstep(2.5, 5.0, fwr));
#ifndef NO_GWALL
      kr *= 1.0 - smoothstep(0.3, 1.2, fwr);   // [ground] Ischmeer (proven with uGTog 4): the 34 x 95 m ridged ribs drew the fine vertical hairlines from a few hundred m
#endif   // smooth normal: the per-triangle slopeC stepped the bumped height at every triangle edge
      if (kr > 0.0) {
        vec2 ax = abs(nFs.xz) + 1e-3; ax /= ax.x + ax.y;
        vec2 qa = vec2(vW.z, vW.y), qb = vec2(vW.x, vW.y);
        const vec2 F1 = vec2(1.0 / 34.0, 1.0 / 95.0), F2 = vec2(1.0 / 11.0, 1.0 / 30.0);
        // smooth ridges 4n(1-n): a ridged |2n-1| crease flips the per-quad bump normal (2x2 checker)
        float a1 = vnoise(qa * F1 + 3.3), b1 = vnoise(qb * F1 + 7.9);
        float r1 = ax.x * 4.0 * a1 * (1.0 - a1) + ax.y * 4.0 * b1 * (1.0 - b1);
        float k2 = 1.0 - smoothstep(0.6, 1.2, fwr);
#ifndef NO_GWALL
        k2 *= 1.0 - smoothstep(0.1, 0.3, fwr);   // [ground] the 11 x 30 m ribs read as vertical hairlines beyond ~100 m
#endif
        float r2 = k2 > 0.0 ? ax.x * vnoise(qa * F2 + 1.1) + ax.y * vnoise(qb * F2 + 5.5) - 0.5 : 0.0;
        macroH += kr * (r1 * r1 * 4.5 * (1.0 - smoothstep(2.5, 5.0, fwr)) + r2 * 1.4 * k2);
      }
    }
#endif
    dbgB = rockCol / max(rc0, vec3(1e-4)) * 0.5;
    alb = mix(alb, rockCol, rockW);
    bumpH = mix(bumpH, rockH, rockW); bumpK = mix(bumpK, 1.4, rockW);
  }
  // ---- bump from the material height (screen-space derivatives: one fetch, no tangents) ----
  vec3 ln = n, lnM = n;   // lnM: the 10-100 m wall relief only (snow and turf ledges follow it, not the texture grain)
  float fw3 = max(length(fwidth(vW)), 1e-3);   // true footprint (m per pixel), also on walls; uniform control flow here
  {
    // the bumped wall relief is weighted by a smooth rock mask (vertex normal): rockW follows the per-triangle face normal, and
    // its steps at triangle edges became bump lines along every edge (stair-stepped rock band edges, look B3)
    float rockWs = built ? 0.0 : (1.0 - smoothstep(0.55, 0.8, slope)) * (1.0 - 0.8 * forest);
    float hM = rockWs * macroH * (1.0 - 0.5 * uWallGeo);   // refined tiles carry part of it as geometry
    float hgt = bumpH * bumpK * S * 0.02 * (1.0 - smoothstep(0.02, 0.12, fwS / S)) + hM;
#ifndef NO_GWALL
    // [ground] Alain 21:35 'narrow long vertical features': uDbg 4 / 9 / 11 showed them in the material-texture bump on
    // steep faces (albedo and geometry clean): fade that bump on walls beyond close range and give the faces isotropic
    // 3-12 m lumps instead, in the two vertical projections blended by the smooth normal (no per-triangle switch)
    {
      float gWs = (1.0 - smoothstep(0.45, 0.75, slope)) * rockW;
      hgt -= (hgt - hM) * 0.9 * gWs * smoothstep(0.15, 0.6, fwS);
      vec3 vNn = normalize(vN); vec2 axs = abs(vNn.xz) + 1e-3; axs /= axs.x + axs.y;
      vec2 qa = vec2(vW.z, vW.y), qb = vec2(vW.x, vW.y);
      float lump = axs.x * (vnoise(qa / 9.0) + 0.5 * vnoise(qa / 3.5 + 4.0)) + axs.y * (vnoise(qb / 9.0 + 2.0) + 0.5 * vnoise(qb / 3.5 + 6.0));
      float gLump = gWs * lump * 2.2 * (1.0 - smoothstep(1.5, 4.0, fwS)) * (1.0 - gT(8.0));
      hgt = hM * (1.0 - gT(4.0)) + (hgt - hM) * (1.0 - gT(2.0)) + gLump;
    }
#endif
    vec3 dpx = dFdx(vW), dpy = dFdy(vW);
    vec3 r1 = cross(dpy, n), r2 = cross(n, dpx);
    float det = dot(dpx, r1);
    if (abs(det) > 1e-8) {
      ln = normalize(abs(det) * n - sign(det) * (dFdx(hgt) * r1 + dFdy(hgt) * r2));
      lnM = normalize(abs(det) * n - sign(det) * (dFdx(hM) * r1 + dFdy(hM) * r2));
    }
  }
#if defined(G_FRAG) && !defined(FAR_TIER)
  // [ground] meadow micro-relief options (see GROUND_GLSL): grassland only, faded out on the trampled paths; the fetch
  // runs in uniform control flow (mipmapped lookups need their screen derivatives)
  {   // branch-free (the D3D compile of this shader is at Chrome's GPU watchdog limit: branches with fetches get flattened)
    vec4 gmr = gMeadowRelief(xz, uGRel, n, h, fw);
    float gk = step(0.5, uGRel) * (mat == 0 && !built ? 1.0 : 0.0) * smoothstep(0.45, 0.65, slopeC) * (1.0 - rockW);
    vec3 G = vec3(gmr.x, 0.0, gmr.y) * gk;
#ifdef G_VERTF
    { vec2 sg = gSwGrad(xz) * uGAmp * step(4.5, uGRel); G += vec3(sg.x, 0.0, sg.y) * gk; }
#endif
    ln = normalize(ln - (G - ln * dot(ln, G)));
    alb *= 1.0 + 0.2 * gk * clamp(gmr.z, -0.6, 0.6);           // hollows a touch darker (damper, less sky), tops lighter
    alb = mix(alb, vec3(0.085, 0.062, 0.042), gmr.w * gk);      // fresh earth on mole hills
  }
#endif
  // grass on steep rock only where it can hold: ledge tops (bumped normal facing up) and gullies, never as hint blobs
  if (rockW > 0.01 && veg > 0.25) {
    float gu = mix(n.y, lnM.y, 0.5) + 0.25 * smoothstep(0.0, -0.4, rcurv) + 0.35 * bedLedge * smoothstep(0.3, 0.45, n.y);   // geometry only: the texture bump streaked turf down the walls
    float gw = clamp(fwidth(gu) * 1.5, 0.05, 0.3);
    float gm = rockW * smoothstep(0.25, 0.5, veg) * smoothstep(0.64 - gw, 0.64 + gw, gu) * (1.0 - smoothstep(2200.0, 2500.0, h)) * smoothstep(0.35, 0.6, nF.y);   // veg is top-down: only on faces that really face up
    alb = mix(alb, uParcelCol[4] * (0.9 + 0.2 * vnoise(xz * 0.3)), gm);   // alpine turf colour (the top-down ground colour is smeared on walls)
  }
  // bed edges tilt the normal toward the bedding plane (ledges catch light and snow, independent of the bump fade)
  if (bedTilt != 0.0) ln = normalize(ln + (bedDir - n * dot(bedDir, n)) * bedTilt * rockW);
  // snow (ground agent): one layer over rock and ground alike (the rock-only snow left the flat ledge tops bare: dark holes
  // in the Eiger snow). It lies where the wall relief faces up (never on faces steeper than ~53 deg), more in hollows,
  // on ledges and on north faces, less on crests; the edge widens with distance so it never dithers.
  float snow = 0.0;
  if (h > uSnowLine - 900.0 && !built && mat != 7) {
    vec2 xzs = xz + vW.y * vec2(0.6, 0.8);
    vec2 nz2 = vnoise2(xzs * 0.004);
    float nz = nz2.x * 1.4 + nz2.y * 0.6 - 1.0;
    vec3 ns = normalize(mix(normalize(vN), n, 0.5));   // smooth geometry only (the bump relief striped the snow in dashes)
    float north = clamp(-ns.z / max(length(ns.xz), 0.05), -1.0, 1.0) * smoothstep(0.98, 0.7, ns.y);   // shaded north faces keep it longer
    // late summer (the presets' sun is early September; uSnowLine = the seasonal line): snow on ledges and gentle ground
    // above the line, the steeper the higher (~40 deg at the line, ~53 deg 600 m above); below it only firn in hollows and
    // gullies, ~500 m down at most; none on steep walls below the line (look B1: the Eiger's lower half was white)
    float hS = h + nz * 180.0 + 150.0 * north;
#ifndef NO_GSNOW
    hS += 70.0 * (vnoise(xzs * 0.017 + 1.7) - 0.5) + 60.0 * smoothstep(0.5, 0.9, ns.y);   // [ground] world-scale edge: finer noise, gentle ground holds it longer
    snowCand = 0.0;   // [ground] rule-based edge (noise + slope + height), not the photo-white threshold
#endif
    float alt = smoothstep(uSnowLine - 100.0, uSnowLine + 450.0, hS), altG = smoothstep(uSnowLine - 450.0, uSnowLine - 100.0, hS);
    snowCand *= smoothstep(uSnowLine - 400.0, uSnowLine, hS);   // photo-white low down: pale rock or another season
    if (max(max(alt, altG), snowCand) > 0.01) {
    float hollow = smoothstep(-0.03, -0.2, vCurv) + 0.6 * smoothstep(0.0, -0.4, rcurv) - 0.5 * smoothstep(0.0, 0.5, rcurv);
    float gLd = (vNy0 - normalize(vN).y) * smoothstep(0.25, 0.5, vNy0);   // [ground] ledge term from the unsmoothed normal
    float up = ns.y + 0.85 * gLd + 0.12 * hollow + 0.1 * (vnoise(pc * 0.045 + 3.0) - 0.5);   // geometry only: thin-bed and texture terms striped the snow with dashes
    float aw = clamp(0.05 + 0.04 * fw3, 0.05, 0.25) + 0.08 * smoothstep(0.0, 0.1, abs(gLd));   // [ground] softer edge where the ledge term acts (spiky facet edges, 1-px flecks)   // edge width from the footprint (fwidth inside this branch is undefined: 2x2 checker)
    float thr = mix(0.77, 0.6, smoothstep(uSnowLine, uSnowLine + 600.0, hS));
    float nev = altG * smoothstep(0.45, 0.7, nz2.y) * max(smoothstep(0.35, 0.8, hollow) * smoothstep(0.55 - aw, 0.55 + aw, up), 0.6 * smoothstep(0.4, 0.8, gullyW) * smoothstep(0.2, 0.3, ns.y));   // clustered: a few firn fields, no confetti
    snow = max(smoothstep(thr - aw, thr + aw, up) * max(alt, snowCand * 0.6), nev);
    snow *= 1.0 - smoothstep(0.3, 0.55, veg) * (1.0 - rockW) * (1.0 - smoothstep(uSnowLine, uSnowLine + 400.0, h));   // summer meadows stay green
    snow = smoothstep(0.2, 0.55, snow);
    vec4 Sn = matS(7.0, pc, 9.0, wv);
    alb = mix(alb, Sn.rgb * (0.95 + 0.08 * rockH), snow);
    ln = normalize(mix(ln, ns, 0.7 * snow));   // lying snow fills the rock grain
    }
  }
  // ---- cavity and ridge from the relief curvature: gullies darker (up to 35 %), crests lighter and drier ----
  if (rcurv != 0.0) {
    float cav = smoothstep(0.0, -0.6, rcurv), rid = smoothstep(0.0, 0.6, rcurv);
    alb *= 1.0 - mix(0.15, 0.35, smoothstep(300.0, 1500.0, camD)) * cav;
    alb = mix(alb, vec3(luma(alb)) * 1.12, 0.12 * rid * (1.0 - snow)) * (1.0 + 0.1 * rid);
  }
  // ---- light: albedo x sun + blue sky light; cast shadow, valley AO, gully darkening ----
  // the baked light is 2.5D (one value per x,z): on walls a whole column of pixels shares a texel, so any texel-to-texel
  // change became vertical streaks. Walls take a 30 m average instead, and their sky occlusion mostly from the normal.
  vec2 tl = terrainLight(vW);
  float wallL = smoothstep(0.62, 0.3, slopeC);
  if (wallL > 0.0) {
    tl = mix(tl, vec2(terrainLightCoarse(vW).r, 1.0), wallL);
  }
  float sh = tl.r;
  float cv = vCurv * (1.0 - wsel);   // per-vertex curvature is noise on the tall sliver triangles of a wall
  float ao = tl.g * clamp(1.0 + cv * 1.5, 0.72, 1.08);
  // walls: sky light follows the rock's own relief (bump deviation from the mesh normal), so ledges and gullies read in shade
  ao *= mix(1.0, 0.62 + 0.5 * clamp(ln.y - n.y + 0.45, 0.0, 1.0), wallL);
  if (uDbg > 8.5 && uDbg < 10.5) ln = uDbg < 9.5 ? n : lnM;   // debug 9: no bump, 10: wall relief only (shaded as usual)
  // [trample] worn path: compacted dark earth with damp patches and small stones in the tread (two ruts and a grassy crown
  // on farm tracks), browner trodden sward at the margins, an irregular edge, the groove's slopes in the lit normal
  if (uTrampleRect.w > 0.5 && camD < 150.0) {
    vec4 tm = trampleAt(vW.xz);
    if (tm.r > 0.0 || tm.b > 0.0) {
      float tf = 1.0 - smoothstep(110.0, 150.0, camD), trk = trampleRuts(tm, n.y), opt4 = step(1.5, uTrampleRect.w);
      float p = clamp(tm.r + 0.22 * (vnoise(vW.xz * 1.3 + 4.1) - 0.5) + 0.1 * (vnoise(vW.xz * 5.0) - 0.5), 0.0, 1.0);
      float bare = mix(smoothstep(0.12, 0.5, p), smoothstep(0.25, 0.7, trampleLane(p, 1.0)), trk);
      bare = max(bare, tm.b * smoothstep(0.2, 0.6, tm.b + 0.3 * (vnoise(vW.xz * 0.9) - 0.5)));   // parking pad: bare, ragged edge
      bare *= 0.75 + 0.25 * smoothstep(0.3, 0.6, vnoise(vW.xz * 0.6 + 2.0));
      vec3 earth = vec3(0.17, 0.135, 0.095) * (0.82 + 0.36 * vnoise(vW.xz * 3.1));
      earth *= 1.0 - 0.25 * smoothstep(0.55, 0.8, vnoise(vW.xz * 0.55 + 7.3));                                      // damp patches
      earth = mix(earth, vec3(0.36, 0.34, 0.3), smoothstep(0.82, 0.92, vnoise(vW.xz * 22.0 + 1.7)) * 0.55 * (1.0 - smoothstep(0.03, 0.08, fwS)));   // small stones
      alb = mix(alb, alb * vec3(1.04, 1.01, 0.86), smoothstep(0.0, 0.25, p) * (1.0 - bare) * tf * opt4);   // worn margins / crown: a touch drier and yellower, not darker   // trodden sward at the margins / crown
      earth *= 1.0 - 0.3 * tm.b * smoothstep(0.75, 0.9, tm.r);   // [trample] tyre marks come from the pad mask (deeper R lines); NO world-space stripe pattern here (Alain: nothing striped)
      alb = mix(alb, earth, bare * tf);
      if (opt4 > 0.5) { float e = uTrampleRect.z / 2048.0;
      float g0 = trampleDepth(tm, n.y), gx = trampleDepth(trampleAt(vW.xz + vec2(e, 0.0)), n.y), gz = trampleDepth(trampleAt(vW.xz + vec2(0.0, e)), n.y);
      ln = normalize(ln + vec3(gx - g0, 0.0, gz - g0) / e * tf); }
    }
  }
  vec3 lightF = reliefLight(ln, sh, ao);
  lightF += vec3(0.08, 0.075, 0.065) * rockW * (1.0 - max(ln.y, 0.0)) * (1.0 - 0.6 * sh);   // light bounced off the valley and snow onto shaded walls
  vec3 col = alb * lightF;
  vec3 V = normalize(uCamPos - vW);
  // [meadow] sward sheen: blade sides catch the light at grazing view angles (brighter, a little desaturated, more against the sun)
  if (gSheen > 0.0) { float gz = 1.0 - max(dot(V, n), 0.0); gz *= gz; gz *= gz;
    col += alb * vec3(1.0, 1.05, 0.8) * lightF * gz * gSheen * (1.0 - rockW) * (1.0 - snow) * (0.2 + 0.25 * max(dot(-V.xz, normalize(uSunDir.xz + vec2(1e-4))), 0.0)); }
  // snow sheen only, broad and weak, from the smoothed normal (bumped normals made rock and snow glitter: 'reflective')
  col += uSunCol * pow(max(dot(reflect(-uSunDir, normalize(mix(ln, n, 0.6))), V), 0.0), 10.0) * sh * 0.03 * (snow + (mat == 7 ? 1.0 : 0.0));
  col += sheen(normalize(mix(ln, n, 0.7)), V, 0.25, 0.1 * rockW * (1.0 - snow), sh) * ao;   // [light] rock: faint satin sheen at grazing angles (smoothed normal: no glitter)
  // ---- water (lakes, rivers): vector-tile mask, or the known lake levels ----
  float water = max(m.r, step(min(abs(h - uLakes.x), abs(h - uLakes.y)), 0.9) * step(0.9995, slope) * (1.0 - hasMask));
#ifndef NO_GWATER
  // [ground] c41 / Fable art 8 ('water is horrific': grey hatching, no reflection, no shore). Soft shore over the mask's
  // bilinear ramp, wet dark bank just outside; lake vs stream from the mask's blurred width (a mip), not the lake levels;
  // ripples from the mipmapped gradient noise (uNoise.ba, explicit LOD: they fade to flat instead of aliasing), drifting
  // on lakes, stretched and fast along the flow on streams; Schlick Fresnel sky (the planar mirror only at its own level),
  // banks darken the reflection near the shore; depth from the mask mip: bed colour in the shallows, dark green-blue in
  // deep ponds, milky grey-turquoise glacial streams with white water on steep reaches.
  float wA = clamp(max(smoothstep(0.12, 0.45, m.r), water * (1.0 - hasMask)), 0.0, 1.0);
  col *= 1.0 - 0.4 * smoothstep(0.01, 0.15, m.r) * (1.0 - wA) * (1.0 - rockW);   // wet bank
  // [ground] shore scree (swisstopo maps lake beaches as scree): wet, darker, less contrast within ~20 m of the water
  float nearW = hasMask > 0.5 ? smoothstep(0.005, 0.06, textureLod(mask, vUvM, 4.0).r) * (mat == 5 ? 1.0 : 0.0) * (1.0 - wA) : 0.0;
  col = mix(col, vec3(luma(col)) * vec3(0.95, 0.95, 0.9) * 0.6, 0.6 * nearW);
  if (wA > 0.01 && uReflPass < 0.5) {
    float lakeL = step(min(abs(h - uLakes.x), abs(h - uLakes.y)), 4.0);
    float wide = hasMask > 0.5 ? textureLod(mask, vUvM, 5.0).r : 1.0, dep = hasMask > 0.5 ? smoothstep(0.55, 0.95, textureLod(mask, vUvM, 2.0).r) : 1.0;
    float river = (1.0 - lakeL) * (1.0 - smoothstep(0.12, 0.3, wide));   // a lake's shore is still 'wide' at this mip (a finer one made every shore a foaming stream)
    vec3 gN = normalize(vN); vec2 fd = normalize(gN.xz + vec2(1e-4));
    vec2 fx = mix(xz, vec2(dot(xz, fd), dot(xz, vec2(-fd.y, fd.x))) * vec2(0.4, 1.0), river);
    float l0 = log2(max(fw * 256.0, 1e-3)), sp = 1.0 + 5.0 * river;
    vec4 r1 = textureLod(uNoise, (fx - vec2(0.35, 0.2) * uTime * sp) / 40.0 + 0.21, max(l0 - log2(40.0), 0.0));
    vec4 r2 = textureLod(uNoise, (mat2(0.8, 0.6, -0.6, 0.8) * fx - vec2(0.5, -0.3) * uTime * sp) / 11.0 + 0.63, max(l0 - log2(11.0), 0.0));
    vec2 g = (r1.ba * 2.0 - 1.0) * 0.6 + (r2.ba * 2.0 - 1.0) * 0.4;
    vec3 wn = normalize(vec3(g.x * (0.1 + 0.15 * river), 1.0, g.y * (0.1 + 0.15 * river)));
    vec3 R = reflect(-V, wn); R.y = abs(R.y);
    float fres = 0.02 + 0.98 * pow(1.0 - max(dot(V, wn), 0.0), 5.0);
    vec3 refl = abs(h - uWaterLevel) < 3.0 ? reflSample(R) : skyColor(R);
    refl *= mix(0.45, 1.0, smoothstep(0.0, 1.0, dep));   // dark banks and trees mirrored near the shore
    vec3 Lw = reliefLight(vec3(0.0, 1.0, 0.0), sh, 1.0);
    vec3 body = mix(vec3(0.075, 0.08, 0.055), vec3(0.016, 0.042, 0.04), dep) * Lw;   // shallows show the bed, deep is dark
    float steep = smoothstep(0.9985, 0.985, gN.y);
    float rip = r2.b * 0.5 + r1.a * 0.5;
    vec3 milk = vec3(0.1, 0.13, 0.125) * (0.9 + 0.2 * rip) * mix(vec3(luma(Lw)), Lw, 0.35);
    float foam = river * smoothstep(0.55 - 0.2 * steep, 0.8, rip) * (0.05 + 0.95 * steep) * (1.0 - smoothstep(0.5, 2.0, fw));
    vec3 wc = mix(mix(body, milk, river), refl, clamp(fres * (1.0 - 0.6 * river), 0.0, 1.0));
    wc = mix(wc, vec3(0.6, 0.63, 0.63) * mix(vec3(luma(Lw)), Lw, 0.35), foam * 0.8);
    wc += uSunCol * pow(max(dot(R, uSunDir), 0.0), 400.0) * 2.5 * sh * (1.0 - 0.7 * river);
    wc = mix(wc, wc * 0.85 + vec3(0.04), (1.0 - smoothstep(0.6, 0.75, m.r)) * hasMask * (1.0 - river) * 0.6);   // faint lighter shore line
    col = mix(col, wc, wA);
  }
#else
  if (water > 0.5 && uReflPass < 0.5) {
    vec2 q = xz * 0.05 + vec2(uTime * 0.3, uTime * 0.2);
    vec3 wn = normalize(vec3((vnoise(q) - 0.5) * 0.08, 1.0, (vnoise(q + 17.0) - 0.5) * 0.08));
    vec3 R = reflect(-V, wn);
    float fres = 0.03 + 0.97 * pow(1.0 - max(dot(V, wn), 0.0), 5.0);
    vec3 deep = lp * 0.8 * reliefLight(vec3(0.0, 1.0, 0.0), sh, 1.0);   // the water's own colour (turquoise lake, milky river)
    vec3 refl = reflSample(R);
    float river = smoothstep(1.5, 4.0, min(abs(h - uLakes.x), abs(h - uLakes.y)));   // not at a lake level: a mountain river
    if (river > 0.0) {
      // glacial Luetschine: milky grey-green, rough (little sky mirror), flow-stretched ripples, white water on steeper reaches
      vec3 gN = normalize(vN); vec2 fd = normalize(gN.xz + vec2(1e-4));   // downhill
      vec2 fx = vec2(dot(xz, fd), dot(xz, vec2(-fd.y, fd.x)));
      float rip = vnoise(vec2(fx.x * 0.25 - uTime * 2.2, fx.y * 1.1)) * 0.6 + vnoise(vec2(fx.x * 0.9 - uTime * 3.5, fx.y * 3.0) + 5.0) * 0.4;
      float steep = smoothstep(0.9985, 0.985, gN.y);
      float foam = smoothstep(0.62 - 0.25 * steep, 0.85, rip) * (0.25 + 0.75 * steep);
      vec3 Lr = reliefLight(vec3(0.0, 1.0, 0.0), sh, 1.0); Lr = mix(vec3(luma(Lr)), Lr, 0.35);   // milky glacier water stays grey-green in shade (was blue)
      vec3 milk = vec3(0.105, 0.13, 0.12) * (0.85 + 0.3 * rip) * Lr;
      vec3 foamC = vec3(0.55, 0.58, 0.58) * Lr;
      vec3 rc = mix(mix(milk, mix(vec3(luma(refl)), refl, 0.5), clamp(fres * 0.4 + 0.04, 0.0, 1.0)), foamC, foam * 0.8);
      col = mix(mix(deep, refl, clamp(fres + 0.2, 0.0, 1.0)), rc, river);
      col += uSunCol * pow(max(dot(R, uSunDir), 0.0), 300.0) * 3.0 * sh * (1.0 - 0.8 * river);
    } else {
    col = mix(deep, refl, clamp(fres + 0.2, 0.0, 1.0));
    col += uSunCol * pow(max(dot(R, uSunDir), 0.0), 300.0) * 3.0 * sh;
    }
  }
#endif
  col = aerial(col, vW, uCamPos);
  if (uDbg > 0.5 && (uDbg < 8.5 || uDbg > 10.5)) {
    int d = int(uDbg + 0.5);
    col = d == 1 ? vec3(sh) : d == 2 ? vec3(ao) : d == 3 ? hint : d == 4 ? ln * 0.5 + 0.5 : d == 5 ? lightF * 0.5 : d == 6 ? vec3(rockW, snow, 0.0) : d == 8 ? vec3(relW, hasRelief, rockW) : d == 11 ? dbgA : d == 12 ? dbgB : alb;
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// Ground materials, generated once (no aerial photo detail anywhere): a 256 px tileable texture per material in one
// array texture, RGB albedo (sRGB) + A height (bump through screen-space derivatives). The low-passed SWISSIMAGE (~30 m)
// only shifts each material's hue and brightness per place (MAT_MEAN is the material's own mean, divided out).
// 0 meadow grass, 1 forest floor, 2 field soil, 3 asphalt, 4 gravel, 5 scree, 6 rock (greyscale), 7 snow, 8 paving
export const MEADOW_FX = { value: 1 }; window.__meadowFx = MEADOW_FX;   // [meadow] shared uniform (bench A/B)
export const MAT = { GRASS: 0, FOREST: 1, SOIL: 2, ASPHALT: 3, GRAVEL: 4, SCREE: 5, ROCK: 6, SNOW: 7, PAVING: 8 };
const MAT_MEAN = [];
let _gtex = null, _gdata = null;
let _noise = null;
function noiseTex() {
  if (_noise) return _noise;
  const N = 256, d = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) { let h = Math.imul(i ^ 0x9E3779B9, 0x85EBCA6B); h ^= h >>> 13; h = Math.imul(h, 0xC2B2AE35); h ^= h >>> 16; d[4 * i] = h & 255; d[4 * i + 1] = (h >>> 8) & 255; d[4 * i + 2] = (h >>> 16) & 255; d[4 * i + 3] = 255; }
  // [ground] B, A = the meadow micro-relief gradient noise (groundDetailData); mipmapped for it (vnoise reads level 0 only)
  const gd = groundDetailData(); for (let i = 0; i < N * N; i++) { d[4 * i + 2] = gd[2 * i]; d[4 * i + 3] = gd[2 * i + 1]; }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;   // [ground] mips (were off)
  return (_noise = t);
}
// [ground] tileable gradient noise for the meadow micro-relief: periodic Perlin noise (8, 16, 32 cells over the tile,
// weights 0.6 / 0.3 / 0.1), height normalised to 0..1; RG = its gradient per tile unit / GD_K (0.5 = flat), B = height.
// Mipmapped, so far pixels average the gradient to zero instead of aliasing.
function groundDetailData() {
  const N = 256, H = new Float32Array(N * N);
  const hs = (x, y, s) => { let h = Math.imul(x, 0x9E3779B1) + Math.imul(y, 0x85EBCA77) + Math.imul(s, 0xC2B2AE3D) | 0; h ^= h >>> 16; h = Math.imul(h, 0x85EBCA6B); h ^= h >>> 13; return ((h >>> 0) / 4294967296) * 6.2832; };
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const perlin = (u, v, P, s) => {
    const x = u * P, y = v * P, ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const g = (i, j, dx, dy) => { const a = hs(((i % P) + P) % P, ((j % P) + P) % P, s); return Math.cos(a) * dx + Math.sin(a) * dy; };
    const sx = fade(fx), sy = fade(fy);
    const a = g(ix, iy, fx, fy) * (1 - sx) + g(ix + 1, iy, fx - 1, fy) * sx, b = g(ix, iy + 1, fx, fy - 1) * (1 - sx) + g(ix + 1, iy + 1, fx - 1, fy - 1) * sx;
    return a * (1 - sy) + b * sy;
  };
  let lo = 1e9, hi = -1e9;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, h = 0.6 * perlin(u, v, 8, 1) + 0.3 * perlin(u, v, 16, 2) + 0.1 * perlin(u, v, 32, 3);
    H[y * N + x] = h; lo = Math.min(lo, h); hi = Math.max(hi, h);
  }
  const d = new Uint8Array(N * N * 2), at = (x, y) => (H[((y + N) % N) * N + ((x + N) % N)] - lo) / (hi - lo);
  const enc = (g) => Math.max(0, Math.min(255, Math.round(127.5 + 127.5 * g / GD_K)));
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const o = (y * N + x) * 2;
    d[o] = enc((at(x + 1, y) - at(x - 1, y)) * N / 2); d[o + 1] = enc((at(x, y + 1) - at(x, y - 1)) * N / 2);
  }
  return d;
}
// [ground] option 5 swells as real geometry (Alain 22:40: '2x'): applied to a tile's vertices on the CPU at load, so every
// height reader (heightAt, forest, fields, roads, buildings2: all read n.qm.pos) and the shadow heightmap get the same
// ground and objects sit on it. Same value noise as the shader's vnoise (uNoise R) and gSw: +-0.45 m x GROUND_AMP on ground
// under ~35 deg, zero on and within ~4 m of roads, tracks, paths, rail, sealed ground and buildings, and at water.
const GROUND_TOG = { value: 0 }; if (typeof window !== 'undefined') window.__gtog = (v) => { GROUND_TOG.value = v; };   // [ground] debug layer toggles
const GROUND_SWELL_ON = new URLSearchParams(location.search).get('gswell') !== '0';
function swellNoise(x, z) {
  const d = noiseTex().image.data;
  const vn = (px, py) => {
    const ix = Math.floor(px), iy = Math.floor(py); let fx = px - ix, fy = py - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const T = (a, b) => d[4 * ((b & 255) * 256 + (a & 255))] / 255;
    return (T(ix, iy) * (1 - fx) + T(ix + 1, iy) * fx) * (1 - fy) + (T(ix, iy + 1) * (1 - fx) + T(ix + 1, iy + 1) * fx) * fy;
  };
  return (vn((-0.28 * x - 0.96 * z) / 22 + 0.13, (0.96 * x - 0.28 * z) / 22 + 0.13) - 0.5) * 0.7 + (vn((0.8 * x - 0.6 * z) / 6 + 0.57, (0.6 * x + 0.8 * z) / 6 + 0.57) - 0.5) * 0.2;
}
// [ground] Ischmeer / Eiger 'sharp long narrow features': what remains with every wall effect off (uDbg 9 / 10) follows the
// mesh: the quantized mesh spans cliffs with long lip-to-foot slivers, and its per-vertex normals (from the 2 m source) differ
// sharply between neighbouring wall vertices, so each sliver shades as its own stripe. Steep vertices get their normals
// averaged with their mesh neighbours (2 passes): the wall shades as one surface. Ground (n.y > ~0.85) is untouched.
const WALL_NSMOOTH = new URLSearchParams(location.search).get('gwall') !== '0';
function smoothWallNormals(geo, nv) {
  const N = geo.attributes.normal.array, I = geo.index.array;
  for (let it = 0; it < 4; it++) {   // 4 passes (2 left the sliver bands, proven with uGTog 15)
    const acc = new Float32Array(nv * 3), cnt = new Float32Array(nv);
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t], b = I[t + 1], c = I[t + 2]; if (a >= nv || b >= nv || c >= nv) continue;
      for (const [p, q] of [[a, b], [b, c], [c, a]]) { for (let k = 0; k < 3; k++) { acc[3 * p + k] += N[3 * q + k]; acc[3 * q + k] += N[3 * p + k]; } cnt[p]++; cnt[q]++; }
    }
    for (let i = 0; i < nv; i++) {
      const ny = N[3 * i + 1]; if (ny > 0.88 || !cnt[i]) continue;
      const w = 0.85 * Math.min(1, (0.88 - ny) / 0.15);
      let x = N[3 * i] * (1 - w) + acc[3 * i] / cnt[i] * w, y = ny * (1 - w) + acc[3 * i + 1] / cnt[i] * w, z = N[3 * i + 2] * (1 - w) + acc[3 * i + 2] / cnt[i] * w;
      const l = Math.hypot(x, y, z) || 1; N[3 * i] = x / l; N[3 * i + 1] = y / l; N[3 * i + 2] = z / l;
    }
  }
  geo.attributes.normal.needsUpdate = true;
}
function groundSwell(n, geo, nv, lcr, mask) {
  const amp = GROUND_AMP.value; if (!(amp > 0)) return;
  const P = geo.attributes.position.array, N = geo.attributes.normal?.array, UV = geo.attributes.uvM?.array; if (!N || !UV) return;
  const L = lcr && lcr.data, LW = lcr ? lcr.W : 0, LH = lcr ? lcr.H : 0;
  let R = null, MW = 0, MH = 0;
  if (mask && mask.wcount > 0) { MW = mask.canvas.width; MH = mask.canvas.height; R = mask.canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, MW, MH).data; }
  const bad = (u, v) => { if (!L) return 0; const x = Math.min(LW - 1, Math.max(0, Math.floor(u * LW))), y = Math.min(LH - 1, Math.max(0, Math.floor((1 - v) * LH))); return L[4 * (y * LW + x)] >= 26 ? 1 : 0; };
  const wet = (u, v) => { if (!R) return 0; const x0 = Math.floor(u * MW), y0 = Math.floor((1 - v) * MH); let w = 0;
    for (let dy = -3; dy <= 3; dy += 3) for (let dx = -3; dx <= 3; dx += 3) { const x = Math.min(MW - 1, Math.max(0, x0 + dx)), y = Math.min(MH - 1, Math.max(0, y0 + dy)); w = Math.max(w, R[4 * (y * MW + x)]); }
    return w > 30 ? 1 : 0; };
  const ou = 4 / Math.max(n.size, 1), ov = 4 / Math.max(n.box.max.z - n.box.min.z, 1);
  const ss = (a, b, t) => { t = Math.min(1, Math.max(0, (t - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let i = 0; i < nv; i++) {
    let k = ss(0.55, 0.75, N[3 * i + 1]); if (k <= 0) continue;
    const u = UV[2 * i], v = UV[2 * i + 1];
    if (bad(u, v)) continue;
    k *= 1 - 0.25 * (bad(u + ou, v) + bad(u - ou, v) + bad(u, v + ov) + bad(u, v - ov));
    if (k <= 0 || wet(u, v)) continue;
    P[3 * i + 1] += k * amp * swellNoise(P[3 * i] + n.cx, P[3 * i + 2] + n.cz);
  }
  geo.attributes.position.needsUpdate = true;
}
// CC0 photo materials (ambientCG, data/tex/CREDITS.md): two opaque WebP strips (colour, height), 512 px layers, loaded
// once in the background; until then (or if they fail) every material uses the procedural layer
const CC = { tex: { value: null }, on: { value: 0 } };
const TEX_URL = new URL('./data/tex/', import.meta.url).href;
async function loadCC0() {
  try {
    const [meta, col, hgt] = await Promise.all([
      fetch(TEX_URL + 'ground.json').then((r) => r.json()),
      fetch(TEX_URL + 'ground_col.webp').then((r) => r.blob()).then((b) => createImageBitmap(b, { colorSpaceConversion: 'none' })),
      fetch(TEX_URL + 'ground_h.webp').then((r) => r.blob()).then((b) => createImageBitmap(b, { colorSpaceConversion: 'none' })),
    ]);
    const S = meta.size, N = meta.layers, cv = new OffscreenCanvas(S, S * N), g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(col, 0, 0); const c = g.getImageData(0, 0, S, S * N).data;
    g.drawImage(hgt, 0, 0); const h = g.getImageData(0, 0, S, S * N).data;
    const d = new Uint8Array(S * S * N * 4);
    for (let i = 0; i < S * S * N; i++) { d[4 * i] = c[4 * i]; d[4 * i + 1] = c[4 * i + 1]; d[4 * i + 2] = c[4 * i + 2]; d[4 * i + 3] = h[4 * i]; }
    // [perf] the procedural layers (2 soil, 3 asphalt, 8 paving) into the strip's free slots, bilinear and periodic from
    // 256 px: one array texture for every material (the shader fetched from both arrays at every material sample)
    const G = _gdata, gs = 256;
    if (G) for (const l of [2, 3, 8]) if (!meta.used.includes(l) && l < N) for (let y = 0; y < S; y++) {
      const v = (y + 0.5) * gs / S - 0.5, y0 = Math.floor(v), fy = v - y0, ya = ((y0 % gs) + gs) % gs, yb = (ya + 1) % gs;
      for (let x = 0; x < S; x++) {
        const u = (x + 0.5) * gs / S - 0.5, x0 = Math.floor(u), fx = u - x0, xa = ((x0 % gs) + gs) % gs, xb = (xa + 1) % gs, o = ((l * S + y) * S + x) * 4;
        const A = ((l * gs + ya) * gs + xa) * 4, B = ((l * gs + ya) * gs + xb) * 4, Cc = ((l * gs + yb) * gs + xa) * 4, D = ((l * gs + yb) * gs + xb) * 4;
        for (let k = 0; k < 4; k++) d[o + k] = Math.round((G[A + k] * (1 - fx) + G[B + k] * fx) * (1 - fy) + (G[Cc + k] * (1 - fx) + G[D + k] * fx) * fy);
      }
    }
    const t = new THREE.DataArrayTexture(d, S, S, N);
    t.format = THREE.RGBAFormat; t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.anisotropy = 4; t.needsUpdate = true;
    for (const k of meta.used) { const m = meta.mean[k]; if (MAT_MEAN[k]) MAT_MEAN[k].set(m[0], m[1], m[2]); }
    CC.tex.value = t; CC.on.value = _Q.get('cc0') === '0' ? 0 : 1;
  } catch (e) { console.warn('cc0 ground textures', e); }
}
function groundTextures() {
  if (_gtex) return _gtex;
  const S = 256, NL = 9, data = new Uint8Array(S * S * 4 * NL);
  const hsh = (x, y, s) => {   // murmur3-style finaliser: no lattice structure (a weak hash showed as a dot grid on rock)
    let h = Math.imul(x | 0, 0x9E3779B1) + Math.imul(y | 0, 0x85EBCA77) + Math.imul(s | 0, 0xC2B2AE3D) | 0;
    h ^= h >>> 16; h = Math.imul(h, 0x85EBCA6B); h ^= h >>> 13; h = Math.imul(h, 0xC2B2AE35); h ^= h >>> 16; return (h >>> 0) / 4294967296;
  };
  const vn = (u, v, px, py, s) => {   // periodic value noise, px x py cells over the tile
    const x = u * px, y = v * py, ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const g = (i, j) => hsh(((i % px) + px) % px, ((j % py) + py) % py, s);
    return (g(ix, iy) * (1 - sx) + g(ix + 1, iy) * sx) * (1 - sy) + (g(ix, iy + 1) * (1 - sx) + g(ix + 1, iy + 1) * sx) * sy;
  };
  const fbm = (u, v, p0, oct, s) => { let a = 0, w = 0.5, t = 0; for (let o = 0; o < oct; o++) { a += w * vn(u, v, p0 << o, p0 << o, s + o); t += w; w *= 0.5; } return a / t; };
  const cells = (u, v, n, s, jit = 1) => {   // periodic Voronoi: [F1, F2, cell id] (round stones, not joints)
    const x = u * n, y = v * n, ix = Math.floor(x), iy = Math.floor(y); let f1 = 9, f2 = 9, id = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const wx = (((ix + i) % n) + n) % n, wy = (((iy + j) % n) + n) % n;
      const dx = ix + i + 0.5 + (hsh(wx, wy, s) - 0.5) * jit - x, dy = iy + j + 0.5 + (hsh(wx, wy, s + 7) - 0.5) * jit - y, d = Math.hypot(dx, dy);
      if (d < f1) { f2 = f1; f1 = d; id = hsh(wx, wy, s + 13); } else if (d < f2) f2 = d;
    }
    return [f1, f2, id];
  };
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const L = [
    (u, v) => {   // meadow: dense blades (short anisotropic streaks in many directions), dark gaps, dry tips, clover
      const n1 = fbm(u, v, 8, 3, 1), b1 = vn(u * 1.0 + 0.3 * n1, v, 96, 24, 2), b2 = vn(u, v + 0.3 * n1, 24, 96, 3), b3 = vn(u + v * 0.5, v, 64, 64, 4);
      const blade = Math.max(b1, b2, b3 * 0.9), dry = sm(0.62, 0.85, fbm(u, v, 4, 3, 5)) * 0.5, gap = sm(0.45, 0.2, blade);
      const g = 0.55 + 0.6 * blade - 0.35 * gap, clover = sm(0.72, 0.8, vn(u, v, 40, 40, 6)) * 0.4;
      return [g * (0.085 + 0.06 * dry), g * (0.14 + 0.03 * dry + 0.03 * clover), g * (0.055 + 0.015 * dry), blade * 0.8 + 0.2 * n1];
    },
    (u, v) => {   // forest floor: brown needles and litter, moss patches, dark humus
      const n1 = fbm(u, v, 4, 5, 11), moss = sm(0.55, 0.7, fbm(u, v, 4, 3, 12)), nd = Math.max(vn(u, v, 128, 16, 13), vn(u, v, 16, 128, 14));
      const k = 0.5 + 0.7 * n1 + 0.3 * sm(0.6, 0.85, nd);
      return [k * (0.075 - 0.035 * moss), k * (0.055 + 0.03 * moss), k * (0.035 - 0.012 * moss), n1 * 0.6 + nd * 0.4];
    },
    (u, v) => {   // field soil: clods and crumbs
      const c = cells(u, v, 24, 21), n1 = fbm(u, v, 8, 5, 22), clod = sm(0.0, 0.25, c[1] - c[0]);
      const k = 0.55 + 0.5 * n1 + 0.25 * clod + 0.1 * (c[2] - 0.5);
      return [k * 0.13, k * 0.095, k * 0.065, clod * 0.6 + n1 * 0.4];
    },
    (u, v) => {   // asphalt: dark binder, light aggregate speckle, worn patches
      const sp = vn(u, v, 128, 128, 31), sp2 = vn(u, v, 64, 64, 32), wear = fbm(u, v, 4, 4, 33);
      const k = 0.75 + 0.35 * wear + 0.5 * sm(0.72, 0.9, sp) + 0.2 * sm(0.75, 0.9, sp2);
      return [k * 0.085, k * 0.085, k * 0.082, sp * 0.5 + sp2 * 0.5];
    },
    (u, v) => {   // gravel: small rounded stones, beige-grey
      const c = cells(u, v, 40, 41), stone = sm(0.0, 0.18, c[1] - c[0]), k = (0.45 + 0.5 * stone) * (0.8 + 0.4 * c[2]) * (0.85 + 0.3 * fbm(u, v, 8, 3, 42));
      return [k * 0.3, k * 0.27, k * 0.22, stone];
    },
    (u, v) => {   // scree: angular rock fragments in several sizes, dark gaps
      const a = cells(u, v, 10, 51, 0.9), b = cells(u, v, 26, 52, 0.9), fa = sm(0.0, 0.12, a[1] - a[0]), fb = sm(0.0, 0.1, b[1] - b[0]);
      const big = a[2] > 0.55, st = big ? fa : fb, id = big ? a[2] : b[2], k = (0.35 + 0.6 * st) * (0.75 + 0.5 * id) * (0.85 + 0.3 * fbm(u, v, 16, 3, 53));
      return [k * 0.24, k * 0.235, k * 0.225, st * (big ? 1 : 0.6)];
    },
    (u, v) => {   // rock (greyscale detail, mean ~0.5): broad mottling and fine grain only, no joints or streaks
      const n1 = fbm(u, v, 4, 6, 61), n2 = fbm(u, v, 32, 3, 62);
      const r = 1 - Math.abs(2 * fbm(u, v, 8, 4, 63) - 1), r2 = 1 - Math.abs(2 * fbm(u, v, 24, 3, 64) - 1);   // ridged: sharp fractured relief
      const k = 0.5 + 0.5 * (n1 - 0.5) + 0.35 * (r * r * r - 0.3) + 0.15 * (r2 * r2 - 0.45) + 0.12 * (n2 - 0.5);
      return [k, k, k, 0.45 * n1 + 0.4 * r * r + 0.15 * r2];
    },
    (u, v) => {   // snow: soft drifts, fine grain
      const n1 = fbm(u, v, 4, 4, 71), g = vn(u, v, 128, 128, 72), k = 0.9 + 0.08 * n1 + 0.03 * g;
      return [k * 0.86, k * 0.9, k * 0.95, n1];
    },
    (u, v) => {   // paving: concrete slabs with joints and stains
      const x = u * 8, y = v * 8, jx = Math.abs(x - Math.round(x)), jy = Math.abs(y - Math.round(y)), joint = sm(0.03, 0.0, Math.min(jx, jy));
      const n1 = fbm(u, v, 8, 4, 81), k = (0.8 + 0.3 * n1 + 0.1 * (hsh(Math.floor(x), Math.floor(y), 82) - 0.5)) * (1 - 0.45 * joint);
      return [k * 0.3, k * 0.29, k * 0.27, 1 - joint];
    },
  ];
  const enc = (x) => { x = Math.max(0, Math.min(1, x)); return Math.round(255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055)); };
  for (let l = 0; l < NL; l++) {
    const m = [0, 0, 0];
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const r = L[l](x / S, y / S), o = ((l * S + y) * S + x) * 4;
      data[o] = enc(r[0]); data[o + 1] = enc(r[1]); data[o + 2] = enc(r[2]); data[o + 3] = Math.max(0, Math.min(255, r[3] * 255));
      m[0] += r[0]; m[1] += r[1]; m[2] += r[2];
    }
    MAT_MEAN.push(new THREE.Vector3(m[0] / S / S, m[1] / S / S, m[2] / S / S));
  }
  MAT_MEAN.push(MAT_MEAN[6].clone(), MAT_MEAN[6].clone());   // rock B, C (CC0 only; procedural falls back to layer 6)
  _gdata = data; loadCC0();
  const t = new THREE.DataArrayTexture(data, S, S, NL);
  t.format = THREE.RGBAFormat; t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4; t.needsUpdate = true;
  _gtex = t; return t;
}

// ---------- per-pixel relief (tools/relief_build.py: swissALTI3D 2 m normal + curvature per 1 km tile) ----------
// For near tiles (z >= 13) the km PNGs are warped into the tile's own mercator uv (same as the hint), so the shader samples
// them with vUv. Alpha marks covered pixels; elsewhere the mesh normal stays.
const RELIEF_URL = new URL('./data/relief/', import.meta.url).href;
let reliefIndex = null;
const reliefImgs = new Map();
// [load] relief pyramid (tools/relief_pyramid.py): level 0 = 2 m (500 px per km), l1 = 4 m (250 px), l2 = 8 m (125 px).
// A tile reads the coarsest level whose texels are no larger than ~1.25x its own canvas pixels: far tiles used to pull the
// 2 m maps for whole mountainsides (97 MB at startup, queued in front of buildings, roads and fields). ?relpyr=0 = 2 m only
const _RQ = new URLSearchParams(location.search), REL_LATE = _RQ.get('rellate') === '1', REL_FADE_MS = 700, REL_PYR = _RQ.get('relpyr') !== '0', REL_LV = ['', 'l1/', 'l2/'], REL_LV_M = [2, 4, 8];
function reliefImg(k, lv = 0) {
  const key = lv + ':' + k;
  if (!reliefImgs.has(key)) {
    if (reliefImgs.size > 160) reliefImgs.delete(reliefImgs.keys().next().value);   // (no close(): a tile may still be drawing it)
    reliefImgs.set(key, fetch(`${RELIEF_URL}${REL_LV[lv]}${k}.png`, { priority: 'low' }).then((r) => (r.ok ? r.blob() : null)).then((b) => b && createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })).catch(() => null));
  } else { const p = reliefImgs.get(key); reliefImgs.delete(key); reliefImgs.set(key, p); }   // LRU: recently used stays
  return reliefImgs.get(key);
}
async function reliefCanvas(n, mx0, mx1, my0, my1) {
  const steep = (n.maxH - n.minH) / Math.max(n.size, 1) > 0.25;
  if (n.z < 12 || (n.z === 12 && !steep)) return null;
  if (!reliefIndex) reliefIndex = fetch(`${RELIEF_URL}index.json`).then((r) => (r.ok ? r.json() : [])).then((a) => new Set(a)).catch(() => new Set());
  const idx = await reliefIndex;
  const Ea = n.box.min.x + E0, Eb = n.box.max.x + E0, Na = N0 - n.box.max.z, Nb = N0 - n.box.min.z, keys = [];
  for (let e = Math.floor(Ea / 1000); e <= Math.floor(Eb / 1000); e++) for (let k = Math.floor(Na / 1000); k <= Math.floor(Nb / 1000); k++) if (idx.has(`${e}-${k}`)) keys.push([e, k]);
  if (!keys.length) return null;
  // [perf] the source is a 2 m grid: never finer than ~0.8 m per pixel (a z17 tile is ~105 m wide: 512 px was 0.2 m/px, 16x
  // the pixels of 128 px for the same bilinear image; z15-17 relief was ~600 MB of GPU memory at village150)
  // [load] z12-13 steep tiles were 1024 px (1.6-3.3 m/px), but the quadtree only draws them where a screen pixel covers
  // >= ~5 m (z13) / ~10 m (z12) of ground (steep relief splits them sooner): 512 px is still finer than the screen there
  const W0 = n.z <= 13 && steep ? (REL_PYR ? 512 : 1024) : n.z >= 14 || steep ? 512 : 256, fitW = 2 ** Math.round(Math.log2(Math.max(64, (n.box.max.x - n.box.min.x) / REL_M)));   // [perf-mem] REL_M m per px (?relm=)
  const W = _Q.get('relfit') === '0' ? W0 : Math.min(W0, fitW), H = Math.round(W * (my1 - my0) / (mx1 - mx0));
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d', CV2D);   // [perf-mem] CPU canvas (see CV2D)
  const px = (E, N) => { const w = lv95ToWgs(E, N); return [(mercX(w.lon) - mx0) / (mx1 - mx0) * W, (mercY(w.lat) - my0) / (my1 - my0) * H]; };
  const mpp = (n.box.max.x - n.box.min.x) / W;   // this canvas's metres per pixel
  const lv = !REL_PYR ? 0 : mpp >= REL_LV_M[2] * 0.8 ? 2 : mpp >= REL_LV_M[1] * 0.8 ? 1 : 0;
  const imgs = await Promise.all(keys.map(([e, k]) => reliefImg(`${e}-${k}`, lv)));
  await window.sched?.gate(1);   // the warp below is a heavy synchronous step: run it inside the frame budget
  let any = false;
  keys.forEach(([e, k], i) => {
    const im = imgs[i]; if (!im) return; any = true;
    const nw = px(e * 1000, k * 1000 + 1000), ne = px(e * 1000 + 1000, k * 1000 + 1000), sw = px(e * 1000, k * 1000);
    const S = im.width;
    g.setTransform((ne[0] - nw[0]) / S, (ne[1] - nw[1]) / S, (sw[0] - nw[0]) / S, (sw[1] - nw[1]) / S, nw[0], nw[1]);
    g.drawImage(im, 0, 0);
  });
  return any ? cv : null;
}

let reflTexUniform = { value: null }, reflMatUniform = { value: new THREE.Matrix4() }, reflOn = { value: 0 };
const REFL = /* glsl */`
uniform sampler2D uRefl; uniform mat4 uReflMat; uniform float uReflOn;
vec3 reflSample(vec3 R) {
  vec3 sky = skyColor(R);
  if (uReflOn < 0.5) return sky;
  vec4 c = uReflMat * vec4(vW + vec3(R.x, 0.0, R.z) * 4.0, 1.0);
  vec2 uv = c.xy / c.w * 0.5 + 0.5;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return sky;
  vec4 r = textureLod(uRefl, uv, 0.0);   // no mips; textureLod after the early returns (G4)
  return mix(sky, r.rgb, r.a);
}`;

export function makeTerrainMaterial() {
  groundTextures(); if (!CC.tex.value) CC.tex.value = _gtex;   // procedural layers until the CC0 strip arrives
  return new THREE.ShaderMaterial({
    uniforms: { ...U, ...HOLES, uMeadowFx: MEADOW_FX, uNoRock: { value: 0 }, gtex: { value: groundTextures() }, ctex: CC.tex, hasCC0: CC.on, uNoise: { value: noiseTex() }, uMatMean: { value: MAT_MEAN }, uHintBias: { value: 0 }, uWallGeo: { value: 0 }, uHintRect: { value: new THREE.Vector4(0, 0, 1, 1) }, uParcelCol: { value: PARCEL_COL.map((c) => new THREE.Vector3(...c)) }, relief: { value: null }, hasRelief: { value: 0 }, uTileM: { value: 1000 }, map: { value: null }, mask: { value: null }, hasMask: { value: 0 }, lc: { value: null }, hasLC: { value: 0 }, uLcSize: { value: new THREE.Vector2(256, 256) }, uRefl: reflTexUniform, uReflMat: reflMatUniform, uReflOn: reflOn,
      uGRel: GROUND_REL, uGAmp: GROUND_AMP, uGTog: GROUND_TOG },   // [ground]
    vertexShader: TERRAIN_VERT,
    fragmentShader: TERRAIN_FRAG.replace('/*REFL*/', REFL).replace('/*GROUND*/', GROUND_GLSL), side: THREE.FrontSide, defines: { ...TDEF },   // [perf] A/B defines   // [ground]
  });
}
// far-tier twin of a tile material: same uniforms object (per-tile textures, shared U), compiled with FAR_TIER
// [perf] FAR_LITE: the compact far shader (farMain in TERRAIN_FRAG); ?farlite=0 = the full shader on far tiles too
const FAR_LITE = new URLSearchParams(location.search).get('farlite') !== '0';
function farMaterial(m, def = 'FAR_TIER') { return new THREE.ShaderMaterial({ uniforms: m.uniforms, vertexShader: m.vertexShader, fragmentShader: m.fragmentShader, side: m.side, defines: { ...TDEF, [def]: 1, ...(def === 'FAR_TIER' && FAR_LITE ? { FAR_LITE: 1 } : {}) } }); }
const TDEF = {};   // [perf] extra A/B defines for every terrain variant
export const reflection = { tex: reflTexUniform, mat: reflMatUniform, on: reflOn };
export const holeTest = (x, z) => !!(window.roadHoles && window.roadHoles.list && window.roadHoles.list.length && window.roadHoles.test(x, z));

// height-only material for the shadow heightmap pass (no curvature, writes world y)
// Out-of-frustum cover tiles are coarse (stopped early in the quadtree) and sit metres above the real valley floor; in the
// shadow heightmap they became raised plates casting straight-edged shadows onto the visible tiles (fields200). They are
// drawn lowered by their geometric error so they still shade from big relief but never from their tile edges.
export const heightMatLow = new THREE.ShaderMaterial({
  uniforms: { uOff: { value: 0 }, ...HOLES },
  vertexShader: `uniform float uOff; varying float vY; varying vec2 vXZ; void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vY = wp.y - uOff; vXZ = wp.xz; gl_Position = projectionMatrix * viewMatrix * vec4(wp.x, vY, wp.z, 1.0); }`,
  fragmentShader: `${HOLE_GLSL}\nvarying float vY; varying vec2 vXZ; void main(){ if (uHoleN > 0 && inHole(vXZ, vY)) discard; gl_FragColor = vec4(vY, 0.0, 0.0, 1.0); }`,
  side: THREE.DoubleSide,
});
export const coverDrop = (z) => (z >= 14 ? 0 : Math.min(150, 1.5 * geCache(z)));   // fine near ring tiles are exact
export const heightMat = new THREE.ShaderMaterial({
  uniforms: { ...HOLES },
  vertexShader: `varying float vY; varying vec2 vXZ; void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vY = wp.y; vXZ = wp.xz; gl_Position = projectionMatrix * viewMatrix * wp; }`,
  fragmentShader: `${HOLE_GLSL}\nvarying float vY; varying vec2 vXZ; void main(){ if (uHoleN > 0 && inHole(vXZ, vY)) discard; gl_FragColor = vec4(vY, 0.0, 0.0, 1.0); }`,
  side: THREE.DoubleSide,
});


// ---------- near-wall refinement (ground agent) ----------
// The quantized mesh is coarse on cliffs (z14 edges ~20 m, long slivers from lip to foot): walls rendered as smooth pillows
// with vertical curtains along the slivers. For near steep tiles (z >= 14) every steep triangle is bisected along its
// longest edge until edges are about L metres (conforming: neighbours share the midpoint), new points sit on a Phong-
// curved surface through the vertex normals, and wall vertices are displaced along the normal by the same rules the
// shader draws: strata steps along the bedding (10-30 m) and ribs / couloirs down the fall line (30-100 m). Tile-border
// edges stay straight and undisplaced (no cracks against neighbours or skirts). Experimental: ?wallgeo=1 turns it on.
const WALLGEO = new URLSearchParams(location.search).get('wallgeo') === '1';   // OFF by default: 2-3x the triangles, +100 % frame time at eigerclose (u4); (_Q is declared further down: TDZ)
let _nd = null;
function nzv(x, y) {   // the shader's vnoise(), same 256 px texture, same smoothstep-bilinear lookup
  if (!_nd) _nd = noiseTex().image.data;
  const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const t = (i, j) => _nd[4 * (((j & 255) << 8) | (i & 255))] / 255;
  return (t(ix, iy) * (1 - fx) + t(ix + 1, iy) * fx) * (1 - fy) + (t(ix, iy + 1) * (1 - fx) + t(ix + 1, iy + 1) * fx) * fy;
}
const F = Math.fround, fr = (v) => F(v - Math.floor(v));
function hashG(px, py) {   // the shader's hash(), in float32 steps
  let a = fr(F(px * F(0.1031))), b = fr(F(py * F(0.1031))), c = a;
  const d = F(F(a * F(b + 33.33)) + F(F(b * F(c + 33.33)) + F(c * F(a + 33.33))));
  a = F(a + d); b = F(b + d); c = F(c + d);
  return fr(F(F(a + b) * c));
}
// displacement (m, along the normal) of a wall point at local (x, y, z) with unit normal (nx, ny, nz)
function wallDisp(x, y, z, nx, ny, nz) {
  const xw = x + y * 0.6, zw = z + y * 0.8;
  const daz = 6.2832 * nzv(xw * 0.00025 + 3.7, zw * 0.00025 + 3.7), dip = 0.14 + 0.17 * nzv(xw * 0.0007 + 9.1, zw * 0.0007 + 9.1);
  const bx = Math.sin(dip) * Math.cos(daz), by = Math.cos(dip), bz = Math.sin(dip) * Math.sin(daz);
  const fcx = Math.floor((xw + 0.35 * zw) / 260), fcz = Math.floor(zw / 190);
  const b = x * bx + y * by + z * bz + 7 * nzv(xw * 0.0025 + 1.3, zw * 0.0025 + 1.3) + (hashG(fcx, fcz) >= 0.8 ? 12 : 0);
  const bS = b + 40 * nzv(b * 0.006, 4.4), thick = 1.3, Ps = 1.2 * thick * 12, sp = bS / Ps - Math.floor(bS / Ps);   // as the shader
  const par = Math.abs(nx * bx + ny * by + nz * bz), bedOn = 1 - sstep(0.45, 0.75, par);
  let D = bedOn * Ps * 0.11 * (sstep(0, 0.75, sp) - sstep(0.75, 1, sp) - 0.4);
  let ax = Math.abs(nx) + 1e-3, az = Math.abs(nz) + 1e-3; const s = ax + az; ax /= s; az /= s;
  const a1 = nzv(z / 34 + 3.3, y / 95 + 3.3), b1 = nzv(x / 34 + 7.9, y / 95 + 7.9);
  const r1 = ax * 4 * a1 * (1 - a1) + az * 4 * b1 * (1 - b1);
  D += (r1 * r1 - 0.45) * 7;
  return D;
}
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function refineWalls(n, g, nT0) {
  const L = n.z >= 17 ? 3 : n.z >= 16 ? 4 : n.z >= 15 ? 6 : 10;
  const A = g.attributes, idx0 = g.index.array;
  const pos = Array.from(A.position.array), nor = Array.from(A.normal.array), uv = Array.from(A.uv.array), uvm = Array.from(A.uvM.array), cv = Array.from(A.curv.array);
  const nOld = pos.length / 3, MAXV = nOld + 50000;
  let tris = Array.from(idx0.subarray(0, nT0 * 3)); const skirt = Array.from(idx0.subarray(nT0 * 3));
  const isNew = []; const mid = new Map();
  const bord = (i) => { const u = uv[2 * i], v = uv[2 * i + 1]; return (u < 1e-4 ? 1 : 0) | (u > 1 - 1e-4 ? 2 : 0) | (v < 1e-4 ? 4 : 0) | (v > 1 - 1e-4 ? 8 : 0); };
  const key = (a, b) => (a < b ? a * 4194304 + b : b * 4194304 + a);
  const steep = (a, b, c) => {
    const ux = pos[3 * b] - pos[3 * a], uy = pos[3 * b + 1] - pos[3 * a + 1], uz = pos[3 * b + 2] - pos[3 * a + 2];
    const vx = pos[3 * c] - pos[3 * a], vy = pos[3 * c + 1] - pos[3 * a + 1], vz = pos[3 * c + 2] - pos[3 * a + 2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx, l = Math.hypot(cx, cy, cz) || 1;
    return Math.abs(cy) / l < 0.64;   // steeper than ~50 deg
  };
  const L2 = (a, b) => { const dx = pos[3 * b] - pos[3 * a], dy = pos[3 * b + 1] - pos[3 * a + 1], dz = pos[3 * b + 2] - pos[3 * a + 2]; return dx * dx + dy * dy + dz * dz; };
  const midpoint = (a, b) => {
    const k = key(a, b); let m = mid.get(k); if (m !== undefined) return m;
    m = pos.length / 3; mid.set(k, m);
    const ax_ = pos[3 * a], ay = pos[3 * a + 1], az = pos[3 * a + 2], bx = pos[3 * b], by = pos[3 * b + 1], bz = pos[3 * b + 2];
    let mx = (ax_ + bx) / 2, my = (ay + by) / 2, mz = (az + bz) / 2;
    const onB = (bord(a) & bord(b)) !== 0;   // a tile-border edge: stays the straight segment the skirt and neighbour share
    if (!onB) {   // Phong tessellation (shape factor 0.5): the midpoint moves onto the surface the vertex normals describe
      const na = [nor[3 * a], nor[3 * a + 1], nor[3 * a + 2]], nb = [nor[3 * b], nor[3 * b + 1], nor[3 * b + 2]];
      const da = (mx - ax_) * na[0] + (my - ay) * na[1] + (mz - az) * na[2], db = (mx - bx) * nb[0] + (my - by) * nb[1] + (mz - bz) * nb[2];
      const ox = -0.25 * (da * na[0] + db * nb[0]), oy = -0.25 * (da * na[1] + db * nb[1]), oz = -0.25 * (da * na[2] + db * nb[2]);
      const lim = 0.2 * Math.sqrt(L2(a, b)), ol = Math.hypot(ox, oy, oz), k2 = ol > lim ? lim / ol : 1;
      mx += ox * k2; my += oy * k2; mz += oz * k2;
    }
    pos.push(mx, my, mz);
    let nx = nor[3 * a] + nor[3 * b], ny = nor[3 * a + 1] + nor[3 * b + 1], nz = nor[3 * a + 2] + nor[3 * b + 2]; const l = Math.hypot(nx, ny, nz) || 1;
    nor.push(nx / l, ny / l, nz / l);
    uv.push((uv[2 * a] + uv[2 * b]) / 2, (uv[2 * a + 1] + uv[2 * b + 1]) / 2); uvm.push((uvm[2 * a] + uvm[2 * b]) / 2, (uvm[2 * a + 1] + uvm[2 * b + 1]) / 2);
    cv.push((cv[a] + cv[b]) / 2); isNew[m] = onB ? 2 : 1;
    return m;
  };
  for (let pass = 0; pass < 7; pass++) {
    const mark = new Set();
    for (let t = 0; t < tris.length; t += 3) {
      const a = tris[t], b = tris[t + 1], c = tris[t + 2]; if (!steep(a, b, c)) continue;
      const lab = L2(a, b), lbc = L2(b, c), lca = L2(c, a), mx = Math.max(lab, lbc, lca); if (mx < L * L) continue;
      mark.add(mx === lab ? key(a, b) : mx === lbc ? key(b, c) : key(c, a));
    }
    if (!mark.size || pos.length / 3 + mark.size > MAXV) break;
    const out = [];
    for (let t = 0; t < tris.length; t += 3) {
      let a = tris[t], b = tris[t + 1], c = tris[t + 2];
      let mab = mark.has(key(a, b)), mbc = mark.has(key(b, c)), mca = mark.has(key(c, a)); const cnt = mab + mbc + mca;
      if (!cnt) { out.push(a, b, c); continue; }
      if (cnt === 3) { const m1 = midpoint(a, b), m2 = midpoint(b, c), m3 = midpoint(c, a); out.push(a, m1, m3, m1, b, m2, m3, m2, c, m1, m2, m3); continue; }
      // rotate so the marked edges are ab (one) or ab + bc (two)
      if (cnt === 1) { if (mbc) [a, b, c] = [b, c, a]; else if (mca) [a, b, c] = [c, a, b]; const m = midpoint(a, b); out.push(a, m, c, m, b, c); continue; }
      if (!mca) {} else if (!mab) [a, b, c] = [b, c, a]; else [a, b, c] = [c, a, b];
      const m1 = midpoint(a, b), m2 = midpoint(b, c); out.push(m1, b, m2, a, m1, m2, a, m2, c);
    }
    tris = out;
  }
  const nNew = pos.length / 3; if (nNew === nOld) return false;
  // displacement of the new interior points (and the old wall vertices away from the border), faded at the tile edge
  const ox = n.cx, oz = n.cz;
  for (let i = 0; i < nNew; i++) {
    if (i < nOld ? bord(i) || i >= n.qm0 : isNew[i] !== 1) continue;
    const ny = nor[3 * i + 1]; if (ny > 0.72) continue;
    const u = uv[2 * i], v = uv[2 * i + 1], e = sstep(0, 0.04, Math.min(u, 1 - u, v, 1 - v)) * (1 - sstep(0.55, 0.72, ny));
    if (e <= 0) continue;
    const D = e * wallDisp(pos[3 * i] + ox, pos[3 * i + 1], pos[3 * i + 2] + oz, nor[3 * i], ny, nor[3 * i + 2]);
    pos[3 * i] += nor[3 * i] * D; pos[3 * i + 1] += ny * D; pos[3 * i + 2] += nor[3 * i + 2] * D;
  }
  // normals of the displaced surface, blended into the smooth ones (old vertices keep most of the DEM normal)
  const acc = new Float32Array(nNew * 3);
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t], b = tris[t + 1], c = tris[t + 2];
    const ux = pos[3 * b] - pos[3 * a], uy = pos[3 * b + 1] - pos[3 * a + 1], uz = pos[3 * b + 2] - pos[3 * a + 2];
    const vx = pos[3 * c] - pos[3 * a], vy = pos[3 * c + 1] - pos[3 * a + 1], vz = pos[3 * c + 2] - pos[3 * a + 2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    for (const k of [a, b, c]) { acc[3 * k] += cx; acc[3 * k + 1] += cy; acc[3 * k + 2] += cz; }
  }
  for (let i = 0; i < nNew; i++) {
    let x = acc[3 * i], y = acc[3 * i + 1], z = acc[3 * i + 2]; const l = Math.hypot(x, y, z); if (!l || (i < nOld && (bord(i) || i >= n.qm0))) continue;
    if (y < 0) { x = -x; y = -y; z = -z; }
    const w = i < nOld ? 0.35 : 0.7;
    let nx = nor[3 * i] * (1 - w) + x / l * w, ny = nor[3 * i + 1] * (1 - w) + y / l * w, nz = nor[3 * i + 2] * (1 - w) + z / l * w; const m = Math.hypot(nx, ny, nz) || 1;
    nor[3 * i] = nx / m; nor[3 * i + 1] = ny / m; nor[3 * i + 2] = nz / m;
  }
  const all = tris.concat(skirt);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2)); g.setAttribute('uvM', new THREE.BufferAttribute(new Float32Array(uvm), 2));
  g.setAttribute('curv', new THREE.BufferAttribute(new Float32Array(cv), 1));
  g.setIndex(nNew > 65535 ? new THREE.Uint32BufferAttribute(all, 1) : new THREE.Uint16BufferAttribute(all, 1));
  return true;
}

// ---------- quantized-mesh decoding ----------
function zz(a) { let v = 0; for (let i = 0; i < a.length; i++) { const d = a[i]; v += (d >> 1) ^ -(d & 1); a[i] = v; } return a; }
function hwm(idx) { let h = 0; for (let i = 0; i < idx.length; i++) { const c = idx[i]; idx[i] = h - c; if (c === 0) h++; } return idx; }
function octDecode(x, y, out) {
  let fx = x / 255 * 2 - 1, fy = y / 255 * 2 - 1, fz = 1 - Math.abs(fx) - Math.abs(fy);
  if (fz < 0) { const ox = fx; fx = (1 - Math.abs(fy)) * Math.sign(ox || 1); fy = (1 - Math.abs(ox)) * Math.sign(fy || 1); }
  const l = Math.hypot(fx, fy, fz); out[0] = fx / l; out[1] = fy / l; out[2] = fz / l; return out;
}
export function decodeQM(buf) {
  const dv = new DataView(buf); let p = 88;
  const minH = dv.getFloat32(24, true), maxH = dv.getFloat32(28, true);
  const n = dv.getUint32(p, true); p += 4;
  const uvh = new Uint16Array(buf.slice(p, p + 6 * n)); p += 6 * n;
  const u = zz(new Int32Array(uvh.subarray(0, n))), v = zz(new Int32Array(uvh.subarray(n, 2 * n))), hq = zz(new Int32Array(uvh.subarray(2 * n)));
  const big = n > 65536, isz = big ? 4 : 2;
  if (p % isz) p += isz - (p % isz);
  const tc = dv.getUint32(p, true); p += 4;
  const idx = hwm(big ? new Uint32Array(buf.slice(p, p + tc * 12)) : new Uint16Array(buf.slice(p, p + tc * 6))); p += tc * 3 * isz;
  const edges = [];
  for (let e = 0; e < 4; e++) {
    const c = dv.getUint32(p, true); p += 4;
    edges.push(big ? new Uint32Array(buf.slice(p, p + c * 4)) : new Uint16Array(buf.slice(p, p + c * 2))); p += c * isz;
  }
  let normals = null;
  while (p < buf.byteLength) {
    const id = dv.getUint8(p), len = dv.getUint32(p + 1, true); p += 5;
    if (id === 1) normals = new Uint8Array(buf.slice(p, p + len));
    p += len;
  }
  return { n, u, v, hq, minH, maxH, idx, edges, normals };
}

// ---------- tiles ----------
class Node {
  constructor(z, x, y, parent) {
    this.z = z; this.x = x; this.y = y; this.parent = parent;
    this.d = 180 / 2 ** z; this.lon0 = -180 + x * this.d; this.lat0 = -90 + y * this.d;
    this.key = `${z}/${x}/${y}`;
    this.state = 0; this.children = null; this.leaf = false; this.mesh = null; this.used = 0;
    this.minH = parent ? parent.minH : -100; this.maxH = parent ? parent.maxH : 4800;
    this.inPilot = !(this.lon0 > PILOT.lon1 || this.lon0 + this.d < PILOT.lon0 || this.lat0 > PILOT.lat1 || this.lat0 + this.d < PILOT.lat0);
    // local-frame xz box from the corners and edge midpoints
    const o = {}; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const a of [0, 0.5, 1]) for (const b of [0, 0.5, 1]) {
      wgsToLV95(this.lon0 + a * this.d, this.lat0 + b * this.d, o);
      const lx = o.E - E0, lz = -(o.N - N0);
      x0 = Math.min(x0, lx); x1 = Math.max(x1, lx); z0 = Math.min(z0, lz); z1 = Math.max(z1, lz);
    }
    this.box = new THREE.Box3(new THREE.Vector3(x0, this.minH, z0), new THREE.Vector3(x1, this.maxH, z1));
    this.size = x1 - x0;
  }
  setH(a, b) { this.minH = a; this.maxH = b; this.box.min.y = a; this.box.max.y = b; }
}

const geCache = (z) => 19.27 * 2 ** (12 - z);
const _Q = new URLSearchParams(location.search);
const FAR_K = +(_Q.get('fark') ?? 0.7);   // error budget factor 1-RING_M km, all directions alike
const NEAR_ALL = +(_Q.get('nearall') ?? 1000);   // shared-memory iGPU: cap the all-around near set (tiles x 4 textures)
// [perf-mem] the per-tile hint and relief canvases are only composed, uploaded once and stubbed: as GPU (accelerated)
// canvases each one also lived in the GPU process with its raster cache and the decoded tile images (about 1 GB at
// village150 with --disable-accelerated-2d-canvas). CPU canvases: ?cv2d=gpu = before
const CV2D = _Q.get('cv2d') === 'gpu' ? undefined : { willReadFrequently: true };
// [load] opt-in only (Alain: tiles changed after appearing, close ground pixelated, more hitches in fast flight):
// ?rellate=1 late relief fade, ?hintcrop=1 colour hint cut from the parent, ?tilegate=1 tile work behind the frame gate
const HINT_CROP = _Q.get('hintcrop') === '1', TILE_GATE = _Q.get('tilegate') === '1';
function copyCanvas(src) { const c = document.createElement('canvas'); c.width = src.width; c.height = src.height; c.getContext('2d', CV2D).drawImage(src, 0, 0); return c; }
// [load] child hint from the parent's: both canvases are linear in web-mercator over their padded bounds b = [mx0, mx1, my0, my1]
function cropHint(P, b, W, H) {
  const pb = P.b, pw = P.cv.width, ph = P.cv.height;
  const sx = (b[0] - pb[0]) / (pb[1] - pb[0]) * pw, sw = (b[1] - b[0]) / (pb[1] - pb[0]) * pw;
  const sy = (b[2] - pb[2]) / (pb[3] - pb[2]) * ph, sh = (b[3] - b[2]) / (pb[3] - pb[2]) * ph;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d', CV2D); g.fillStyle = '#6f7a62'; g.fillRect(0, 0, W, H);
  g.imageSmoothingQuality = 'high'; g.drawImage(P.cv, sx, sy, sw, sh, 0, 0, W, H);
  return cv;
}
const MID_FW = +(_Q.get('midt') ?? 0);   // [perf] mid shading tier from this many m per pixel (see farTier); off: no measured gain (benchab g2), ?midt=1 = on
const HINT_HALF = _Q.get('hinthalf') !== '0', REL_M = +(_Q.get('relm') || 1.6);   // [perf-mem] hint map half size where it stays as blurred; relief at 1.6 m/px of a 2 m source (was 0.8)
const LOD_HYS = +(_Q.get('lodhys') ?? 1);   // [perf-thrash] ?lodhys=0.75: merge below 75 % of the split error (see visit()); off: no measured gain (t_fix6 vs t_nohys)
const RING_M = +(new URLSearchParams(location.search).get('ring') ?? 10000);
const ROUGH = +(new URLSearchParams(location.search).get('rough') ?? 1.0);
const FAR_D = +(_Q.get('fart') ?? 5000);   // far shading tier from this distance (m), 0 = off
export const LAKE_LEVELS = [557.8, 563.7];

export class Terrain {
  constructor(scene, opts = {}) {
    this.scene = scene;
    this.group = new THREE.Group(); scene.add(this.group);
    this.nodes = new Map(); this.roots = [];
    this.inflight = 0; this.maxInflight = +(_RQ.get('inflight') || 8);   // [load] ?inflight=16 loads more at once but hitched more in fast low flight
    this.queue = new Map(); this.relFading = new Map();
    this.maxSSE = opts.maxSSE || 3.0;
    // lab mode: full detail only inside this LV95 box [E0, N0, E1, N1], z12 elsewhere
    this.labBox = opts.box ? { x0: opts.box[0] - E0, x1: opts.box[2] - E0, z0: -(opts.box[3] - N0), z1: -(opts.box[1] - N0) } : null;
    this.drawn = []; this.hmCover = []; this.frame = 0; this.version = 0;
    this.mvtCache = new Map(); this.mvtPending = new Map();
    this.stats = { tiles: 0, loaded: 0, req: 0, img: 0, mvt: 0 };
    this.onTileReady = null;
    const d = 180 / 2 ** ROOT_Z;
    for (let x = Math.floor((OUTER.lon0 + 180) / d); x <= Math.floor((OUTER.lon1 + 180) / d); x++)
      for (let y = Math.floor((OUTER.lat0 + 90) / d); y <= Math.floor((OUTER.lat1 + 90) / d); y++) {
        const n = new Node(ROOT_Z, x, y, null); this.nodes.set(n.key, n); this.roots.push(n);
      }
    this.frustum = new THREE.Frustum(); this._m = new THREE.Matrix4(); this._v = new THREE.Vector3(); this._b = new THREE.Box3();
    this.farK = FAR_K; this.farRough = +(_Q.get('farrough') ?? 1e9);   // far error budget; steep-tile boost cap beyond 6 km
    (window.__ab ||= {}).fark45 = { on: () => { this.farK = 0.45; }, off: () => { this.farK = FAR_K; } };
    this.farD = FAR_D; window.__ab.fart3k = { on: () => { this.farD = 3000; }, off: () => { this.farD = FAR_D; } };
    window.__ab.farrough = { on: () => { this.farRough = 1.5; }, off: () => { this.farRough = +(_Q.get('farrough') ?? 1e9); } };
    window.__ab.fartier0 = { on: () => { this.farOff = true; }, off: () => { this.farOff = false; } };
    window.__ab.fartier0w = window.__ab.fartier0;   // same variant under a second name: absorbs the first compile in an ABBA run
    // 'texl2': the old per-pixel choice between the two material arrays (G2), recompiled live on every tile material
    const setDef = (on) => { for (const m of this.group.children) { const u = m.userData; for (const mt of [u.matN || m.material, u.matF]) if (mt?.defines) { if (on) mt.defines.OLD_TEXL = 1; else delete mt.defines.OLD_TEXL; mt.needsUpdate = true; } } };
    window.__ab.texl2 = { on: () => setDef(true), off: () => setDef(false) }; window.__ab.texl2w = window.__ab.texl2;
  }

  maxZ(n) {
    const b = this.labBox;
    if (b) return n.box.max.x < b.x0 || n.box.min.x > b.x1 || n.box.max.z < b.z0 || n.box.min.z > b.z1 ? 12 : 17;
    return n.inPilot ? 17 : 12;
  }

  update(camera, viewH) {
    this.frame++;
    camera.updateMatrixWorld();
    this._m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this._m);
    this.K = viewH / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    this.cam = camera.position;
    for (const m of this.drawn) m.visible = false;
    this.drawn = []; this.hmCover = []; this.viewPending = 0;   // [load] in-view tiles still missing this frame (app.js: loading screen)
    for (const r of this.roots) this.visit(r);
    for (const m of this.drawn) m.visible = true;
    this.farTier();
    this.fadeRelief();
    this.pump();
    this.updateHoles();
    if (this.frame % 120 === 0) this.evict();
    this.stats.tiles = this.drawn.length;
  }

  // [load] relief maps that arrived after their tile: blend in over REL_FADE_MS instead of popping
  fadeRelief() {
    if (!this.relFading.size) return;
    const t = performance.now();
    for (const [mat, t0] of this.relFading) {
      const k = Math.min(1, (t - t0) / REL_FADE_MS); mat.uniforms.hasRelief.value = Math.max(0.001, k * k * (3 - 2 * k));
      if (k >= 1) this.relFading.delete(mat);
    }
  }

  // [perf] far shading tier (GPU findings #2): a tile whose nearest point is beyond FAR_D draws with the FAR_TIER twin of
  // its material (10 % hysteresis). ?fart=0 = off; bench A/B variant 'fartier0' turns it off live.
  // [perf] Fable opt. 2: a mid tier between: tiles whose nearest point is at >= MID_FW m per pixel (distance / K) draw with
  // the MID_TIER twin, which compiles out the blocks that only act below 0.8 m per pixel (mole hills, tuft grain, cow
  // paths, single blossoms): the same pixels, a smaller program (D3D flattens the branches, so they cost on every pixel).
  // default off (MID_FW = 0): no measured gain in headless 1600x900 (benchab g2); ?midt=1 = on
  farTier() {
    const D = this.farD, on = D > 0 && !this.farOff, DM = MID_FW > 0 ? MID_FW * this.K : 1e12;
    for (const m of this.drawn) {
      const u = m.userData, d = u.node._d, far = on && d > (u.isFar ? D * 0.9 : D), mid = !far && d > (u.isMid ? DM * 1.05 : DM * 1.15);
      if (far === !!u.isFar && mid === !!u.isMid) continue;
      if (!u.matN) u.matN = m.material;
      if (far && !u.matF) u.matF = farMaterial(u.matN);
      if (mid && !u.matM) u.matM = farMaterial(u.matN, 'MID_TIER');
      u.isFar = far; u.isMid = mid; m.material = far ? u.matF : mid ? u.matM : u.matN;
    }
  }

  // [perf] the FAR_TIER twin of a drawn tile's material (lake mirror pass: app.js renderReflection draws every tile with it)
  farMatOf(m) { const u = m.userData; if (!u.matN) u.matN = m.material; return u.matF || (u.matF = farMaterial(u.matN)); }

  // nearest underpass boxes (roads.holes) within 2 km into the shared uniforms; position / data driven only
  updateHoles() {
    const TB = window.roadTrailBox; if (TB) HOLES.uTrailBox.value.set(TB[0], TB[1], TB[2], TB[3]);   // [roads]
    const TM = window.trampleMask;   // [trample]
    if (TM && TM.tex) { HOLES.uTrampleTex.value = TM.tex; HOLES.uTrampleRect.value.set(TM.x0, TM.zTop, TM.size, TM.mode || 1); } else HOLES.uTrampleRect.value.w = 0;
    const H = window.roadHoles; if (!H || !H.list) { HOLES.uHoleN.value = 0; return; }
    const c = this.cam; if (H.version === this._hv && this._hc && Math.hypot(c.x - this._hc.x, c.z - this._hc.z) < 200) return;
    this._hv = H.version; this._hc = { x: c.x, z: c.z };
    const near = H.list.map((h) => [Math.hypot(h.x - c.x, h.z - c.z), h]).filter((e) => e[0] < 2000 + e[1].hl).sort((a, b) => a[0] - b[0]).slice(0, HOLE_N);
    // [roads agent, clip hook] shelf-pack the clip heightfields of the picked boxes into the atlas (world y = h + yo)
    let px = 0, py = 0, rowH = 0; const A = clipTex.image.data; let packed = false;
    near.forEach(([, h], i) => {
      HOLES.uHoleA.value[i].set(h.x, h.z, h.c, h.s); HOLES.uHoleB.value[i].set(h.hl, h.hw, 0, 0); HOLES.uHoleD.value[i].set(1, 1, 0, 0);
      const K = h.clip;
      if (!K || K.yo === undefined) return;
      const W = K.nA + 1, Hh = K.nB + 1;
      if (px + W > CLIP_W) { px = 0; py += rowH; rowH = 0; }
      if (py + Hh > CLIP_W || W > CLIP_W) return;                           // atlas full: plain hole
      for (let ia = 0; ia < W; ia++) for (let ib = 0; ib < Hh; ib++) A[(py + ib) * CLIP_W + px + ia] = K.h[ia * Hh + ib] + K.yo;
      HOLES.uHoleC.value[i].set(px, py, K.nA, K.nB); HOLES.uHoleD.value[i].set(K.gA, K.gB, 1, 0);
      px += W; rowH = Math.max(rowH, Hh); packed = true;
    });
    if (packed) clipTex.needsUpdate = true;
    HOLES.uHoleN.value = near.length;
    const key = near.map(([, h]) => `${h.x.toFixed(1)},${h.z.toFixed(1)},${h.clip && h.clip.yo !== undefined ? h.clip.yo.toFixed(2) : '-'}`).join('|');
    if (key !== this._hk) { this._hk = key; this.holeVersion = (this.holeVersion || 0) + 1; this.version++; }   // shadow heightmaps re-render without the fill
  }
  dist(n) {
    // curvature: far boxes sit lower than their nominal heights
    const b = this._b.copy(n.box), c = this.cam;
    const dx = Math.max(b.min.x - c.x, 0, c.x - b.max.x), dz = Math.max(b.min.z - c.z, 0, c.z - b.max.z);
    const drop = (dx * dx + dz * dz) / 12742000;
    b.min.y -= drop; b.max.y -= drop;
    return { d: Math.max(b.distanceToPoint(c), 1), b };
  }

  // [perf-thrash] split / merge hysteresis: a node that is split stays split until its error falls below LOD_HYS of the
  // split threshold, so a tile on the LOD boundary does not swap with its parent back and forth during a flight
  // (flips while flying: 58-98 per minute before, about the same with every perf.js feature off). default off (LOD_HYS)
  visit(n) {
    n.used = this.frame;
    const { d, b } = this.dist(n); n._d = d;
    if (!this.frustum.intersectsBox(b)) {
      // playtest: turning the camera stalled while out-of-view tiles streamed in. Keep a ring of lower-resolution tiles
      // loaded behind and beside the camera (1/4 of the in-view error budget, within RING_M), low priority.
      // within NEAR_ALL the cut is chosen by distance alone (same error budget as in view): turning only changes which
      // loaded tiles are drawn, never what is requested or built (Alain: frame rate drops for as long as the camera turns)
      // beyond it, the same distance-only rule with the far budget (FAR_K) in every direction up to RING_M: in-view and
      // out-of-view tiles get the same cut, so a turn requests nothing (perf agent: 37-55 tile requests per turn before)
      const near = d < NEAR_ALL;
      const rough = n.state === 2 || n.parent ? 1 + ROUGH * Math.min(2, (n.maxH - n.minH) / Math.max(n.size, 1)) : 1;
      const sseO = geCache(n.z) * this.K / d * (d > 6000 ? Math.min(rough, this.farRough) : rough) * (near ? 1 : this.farK);
      if (sseO > this.maxSSE * (n.split && LOD_HYS ? LOD_HYS : 1) && n.z < this.maxZ(n) && !n.leaf) {   // no distance cap: far peaks seen on a turn are already loaded
        if (!n.children) n.children = [0, 1, 2, 3].map((i) => {
          const c = new Node(n.z + 1, 2 * n.x + (i & 1), 2 * n.y + (i >> 1), n); this.nodes.set(c.key, c); return c;
        });
        if (n.children.every((c) => c.state === 2)) { n.split = true; for (const c of n.children) this.visit(c); return; }
        for (const c of n.children) this.request(c, sseO * (near ? 0.5 : 0.2));
      }
      n.split = false;
      if (n.state === 2) this.hmCover.push(n.mesh); else if (!n.parent) this.request(n, 0.01);
      return;
    }
    // swisstopo's nominal error (geCache) holds for gentle ground; on walls the decimated mesh loses far more (z14 edges
    // ~20 m), so steep tiles count their relief: ?rough=0 turns it off
    const rough = n.state === 2 || n.parent ? 1 + ROUGH * Math.min(2, (n.maxH - n.minH) / Math.max(n.size, 1)) : 1;
    const sse = geCache(n.z) * this.K / d * (d > 6000 ? Math.min(rough, this.farRough) : rough) * (d < NEAR_ALL ? 1 : this.farK);
    if (sse > this.maxSSE * (n.split && LOD_HYS ? LOD_HYS : 1) && n.z < this.maxZ(n) && !n.leaf) {
      if (!n.children) n.children = [0, 1, 2, 3].map((i) => {
        const c = new Node(n.z + 1, 2 * n.x + (i & 1), 2 * n.y + (i >> 1), n); this.nodes.set(c.key, c); return c;
      });
      let ready = true;
      for (const c of n.children) {
        if (c.state === 2) continue;
        if (!this.frustum.intersectsBox(this.dist(c).b)) continue;
        ready = false; this.request(c, sse); this.viewPending++;
      }
      if (ready) { n.split = true; for (const c of n.children) this.visit(c); return; }
    }
    n.split = false;
    if (n.state === 2) { this.drawn.push(n.mesh); return; }
    this.request(n, sse + 1); this.viewPending++;
    if (n.children && n.children.every((c) => c.state === 2)) for (const c of n.children) this.visit(c);
  }

  request(n, prio) {
    if (n.state !== 0) return;
    const q = this.queue.get(n);
    if (q === undefined || q < prio) this.queue.set(n, prio);
  }

  pump() {
    if (this.inflight >= this.maxInflight || !this.queue.size) { this.queue.clear(); return; }
    const list = [...this.queue.entries()].sort((a, b) => b[1] - a[1]);
    this.queue.clear();
    for (const [n] of list) {
      if (this.inflight >= this.maxInflight) break;
      if (n.state !== 0) continue;
      n.state = 1; this.inflight++;
      this.load(n).then(() => { n.state = 2; this.version++; this.onTileReady?.(n); })
        .catch((e) => { n.state = 3; if (n.parent) n.parent.leaf = true; if (!/404|403/.test(String(e))) console.warn('tile', n.key, e); })
        .finally(() => { this.inflight--; });
    }
  }

  evict() {
    const old = this.frame - 600;
    for (const n of this.nodes.values()) {
      if (n.z > ROOT_Z && n.state === 2 && n.used < old) this.evictNode(n);
    }
  }
  // [perf] one node's eviction, also called by perf.js trim() for loaded tiles outside the cut and the resident radius
  evictNode(n) {
    if (n.z <= ROOT_Z || n.state !== 2 || !n.mesh) return;
    this.group.remove(n.mesh); n.mesh.geometry.dispose();
    n.mesh.material.uniforms.map.value?.dispose(); n.mesh.material.uniforms.mask.value?.dispose(); n.mesh.material.uniforms.lc.value?.dispose(); n.mesh.material.uniforms.relief.value?.dispose(); n.mesh.material.dispose();
    n.mesh.userData.matN?.dispose(); n.mesh.userData.matF?.dispose(); n.mesh.userData.matM?.dispose();   // [perf] matM: mid tier
    n.fieldObjs?.dispose?.(); n.fieldObjs = undefined; n.lc = null; n.imgCanvas = null;
    n.mesh = null; n.state = 0; n.trees?.dispose?.(); n.trees = null; n.hint = null;
  }

  async fetchBuf(url) {
    this.stats.req++;
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${r.status} ${url}`);
    return r.arrayBuffer();
  }

  async load(n) {
    const tPromise = this.fetchBuf(`${TERRAIN}${n.key}.terrain${TVER}`);
    // imagery mercator window = the tile's lon/lat box
    const mx0 = mercX(n.lon0), mx1 = mercX(n.lon0 + n.d), my0 = mercY(n.lat0 + n.d), my1 = mercY(n.lat0);
    // SWISSIMAGE only as a colour hint: never finer than z14 (~6.6 m/px here), blurred to ~30 m in the shader, so it never
    // reads as a photo (no cars, roofs, baked shadows). Far tiles keep their own coarser resolution.
    const Z = Math.min(14, n.z + 2);
    const W00 = Math.max(32, Math.min(512, Math.round(128 * 2 ** (Z - n.z))));
    // [perf-mem] the hint is only read at mip bias >= +2 (uHintBias keeps it at ~20 m per texel): where a texel is under
    // 10 m, half the width gives the same blur (the bias drops by one) at a quarter of the bytes. ?hinthalf=0 = full size
    const W = HINT_HALF && n.size / W00 < 10 ? W00 / 2 : W00, H = Math.round(W * (my1 - my0) / (mx1 - mx0));
    // padded by PAD px on every side so the shader's mip blur matches across tile edges (no seams)
    const PAD = 8, dx = (mx1 - mx0) / W, dy = (my1 - my0) / H;
    // [load] z14+ tiles read the same z14 imagery as their parent (Z = min(14, z + 2)) at the same or a finer pixel size:
    // the hint is cut from the parent's (CPU copy, n.hint) instead of fetching and decoding the WMTS tiles again. That
    // fetch was the slowest part of a tile load (~200 ms median); a flight streams hundreds of these. ?hintcrop=0 = fetch
    const hb = [mx0 - PAD * dx, mx1 + PAD * dx, my0 - PAD * dy, my1 + PAD * dy], P = n.parent?.hint;
    const imgPromise = (HINT_CROP && n.z >= 14 && P && P.Z === Z ? Promise.resolve(cropHint(P, hb, W + 2 * PAD, H + 2 * PAD))
      : this.composite(Z, hb[0], hb[1], hb[2], hb[3], W + 2 * PAD, H + 2 * PAD, n))
      .then((cv) => { if (n.z >= 13 && cv) n.hint = { Z, b: hb, cv: copyCanvas(cv) }; return cv; });   // own copy: perf.js stubs the texture's canvas
    const maskPromise = n.z >= 11 ? this.mask(n, mx0, mx1, my0, my1) : Promise.resolve(null);
    const buf = await tPromise;
    // [load] decode + geometry (and below, the mask raster and the post passes) are synchronous: run each inside the
    // shared frame budget, so a burst of tiles finishing together (16 in flight, crops in ~0 ms) spreads over frames
    if (TILE_GATE) await window.sched?.gate(1);
    const qm = decodeQM(buf);
    n.setH(qm.minH - 60, qm.maxH - 40);   // ellipsoidal -> roughly orthometric bounds (refined below)
    const geo = this.buildGeometry(n, qm, mx0, mx1, my0, my1);
    const lcPromise = maskPromise.then((mk) => {
      if (!mk) return null;
      const e = [], nn = [];
      for (const [x, z] of [[n.box.min.x, n.box.min.z], [n.box.max.x, n.box.max.z]]) { e.push(x + E0); nn.push(N0 - z); }
      return buildLandcover(n, { mx0, mx1, my0, my1 }, { E0: Math.min(...e), E1: Math.max(...e), N0: Math.min(...nn), N1: Math.max(...nn) }, mk.tiles, {})
        .catch((err) => { console.warn('landcover', n.key, err); return null; });
    });
    const reliefPromise = reliefCanvas(n, mx0, mx1, my0, my1).catch((e) => { console.warn('relief', n.key, e); return null; });
    // [load] the tile no longer waits for its relief map: when the map is not in by the time the rest is (plus a short grace),
    // the tile is drawn with its mesh normals and the relief fades in when it arrives (fadeRelief). ?rellate=0 = wait as before
    let relIn = false, rel = null; reliefPromise.then((r) => { relIn = true; rel = r; });
    const [canvas, mask, lcr] = await Promise.all([imgPromise, maskPromise, lcPromise]);
    if (!relIn) await (REL_LATE ? Promise.race([reliefPromise, new Promise((r) => setTimeout(r, 150))]) : reliefPromise);
    if (TILE_GATE) await window.sched?.gate(1);
    let wallGeo = false;
    if (WALLGEO && n.z >= 14 && (n.maxH - n.minH) / Math.max(n.size, 1) > 0.3) {
      await window.sched?.gate(1);   // a few ms of JS per steep tile: inside the frame budget
      n.qm0 = qm.n;   // vertices from here on are skirts (never moved)
      try { wallGeo = refineWalls(n, geo, qm.idx.length / 3); } catch (e) { console.warn('wallgeo', n.key, e); }
    }
    if (n.z >= 13 && GROUND_SWELL_ON) { try { groundSwell(n, geo, qm.n, lcr, mask); } catch (e) { console.warn('groundSwell', n.key, e); } }   // [ground]
    if (!/[?&]gledge=0/.test(location.search)) { const NA = geo.attributes.normal.array, c = NA.length / 3, y0 = new Float32Array(c); for (let i = 0; i < c; i++) y0[i] = NA[3 * i + 1]; geo.setAttribute('ny0', new THREE.BufferAttribute(y0, 1)); }   // [ground] unsmoothed ny for the snow ledges
    if (WALL_NSMOOTH && (n.maxH - n.minH) / Math.max(n.size, 1) > 0.25) { try { smoothWallNormals(geo, qm.n); } catch (e) { console.warn('wallNormals', n.key, e); } }   // [ground]
    const mat = makeTerrainMaterial();
    mat.uniforms.uWallGeo.value = wallGeo ? 1 : 0;
    const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
    mat.uniforms.map.value = tex;
    const setRelief = (r, fade) => {
      const rt = new THREE.CanvasTexture(r); rt.colorSpace = THREE.NoColorSpace; rt.premultiplyAlpha = false; rt.anisotropy = 4;
      rt.generateMipmaps = true; rt.minFilter = THREE.LinearMipmapLinearFilter;
      mat.uniforms.relief.value = rt; mat.uniforms.hasRelief.value = fade ? 0.001 : 1;
      if (fade) this.relFading.set(mat, performance.now());
    };
    if (relIn) { if (rel) setRelief(rel, false); }
    else reliefPromise.then((r) => { if (r && n.mesh && n.mesh.material.uniforms === mat.uniforms) setRelief(r, true); });
    mat.uniforms.uTileM.value = n.size;
    mat.uniforms.uHintRect.value.set(PAD / (W + 2 * PAD), PAD / (H + 2 * PAD), W / (W + 2 * PAD), H / (H + 2 * PAD));
    mat.uniforms.uHintBias.value = Math.max(0, Math.log2(20 / Math.max(n.size / W, 0.1)));
    if (mask) {
      const mt = new THREE.CanvasTexture(mask.canvas); mt.colorSpace = THREE.NoColorSpace;
      mat.uniforms.mask.value = mt; mat.uniforms.hasMask.value = 1;
      n.maskCanvas = mask.canvas;
      n.hasWater = mask.wcount > 3 && LAKE_LEVELS.some((L) => n.minH < L + 4);
    }
    if (n.z >= 15) {   // meadowlife / fields tint from the hint under their root: the unpadded part
      const ic = document.createElement('canvas'); ic.width = W; ic.height = H; ic.getContext('2d', { willReadFrequently: true }).drawImage(canvas, -PAD, -PAD); n.imgCanvas = ic;   // fields.js reads it back (CPU canvas: no GPU readback stall)
    }
    if (lcr) {
      mat.uniforms.lc.value = lcr.tex; mat.uniforms.hasLC.value = 1; mat.uniforms.uLcSize.value.set(lcr.W, lcr.H);
      n.lc = lcr;   // { tex, W, H, data (class raster), trees (LWB orchard/single-tree points, mercator) } for fields.js / forest.js
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(n.cx, 0, n.cz); mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    mesh.visible = false; mesh.frustumCulled = false; mesh.userData.node = n;
    n.mesh = mesh; n.qm = { u: qm.u, v: qm.v, idx: qm.idx, pos: geo.attributes.position.array, n: qm.n };
    this.group.add(mesh);
    this.stats.loaded++;
  }

  buildGeometry(n, qm, mx0, mx1, my0, my1) {
    const N = qm.n, o = {}, nn = [0, 0, 0];
    // edge vertices get a skirt copy
    const skirtIdx = []; for (const e of qm.edges) skirtIdx.push(...e);
    const total = N + skirtIdx.length;
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2), uvm = new Float32Array(total * 2);
    // tile centre in local coords
    wgsToLV95(n.lon0 + n.d / 2, n.lat0 + n.d / 2, o);
    n.cx = o.E - E0; n.cz = -(o.N - N0);
    const dH = (qm.maxH - qm.minH) / 32767;
    let ymin = 1e9, ymax = -1e9;
    const lat0r = n.lat0 * Math.PI / 180, dr = n.d * Math.PI / 180, lon0r = n.lon0 * Math.PI / 180;
    for (let i = 0; i < N; i++) {
      const fu = qm.u[i] / 32767, fv = qm.v[i] / 32767;
      const lon = n.lon0 + fu * n.d, lat = n.lat0 + fv * n.d;
      wgsToLV95(lon, lat, o);
      const y = qm.minH + qm.hq[i] * dH + o.dh;
      pos[3 * i] = o.E - E0 - n.cx; pos[3 * i + 1] = y; pos[3 * i + 2] = -(o.N - N0) - n.cz;
      ymin = Math.min(ymin, y); ymax = Math.max(ymax, y);
      uv[2 * i] = (mercX(lon) - mx0) / (mx1 - mx0); uv[2 * i + 1] = 1 - (mercY(lat) - my0) / (my1 - my0);
      uvm[2 * i] = uv[2 * i]; uvm[2 * i + 1] = uv[2 * i + 1];
      if (qm.normals) {
        octDecode(qm.normals[2 * i], qm.normals[2 * i + 1], nn);
        const la = lat0r + fv * dr, lo = lon0r + fu * dr, sla = Math.sin(la), cla = Math.cos(la), slo = Math.sin(lo), clo = Math.cos(lo);
        const e = -slo * nn[0] + clo * nn[1];
        const no = -sla * clo * nn[0] - sla * slo * nn[1] + cla * nn[2];
        const up = cla * clo * nn[0] + cla * slo * nn[1] + sla * nn[2];
        nor[3 * i] = e; nor[3 * i + 1] = up; nor[3 * i + 2] = -no;
      } else nor[3 * i + 1] = 1;
    }
    n.setH(ymin, ymax);
    const skirt = Math.max(8, n.size * 0.015);
    for (let k = 0; k < skirtIdx.length; k++) {
      const s = skirtIdx[k], t = N + k;
      pos[3 * t] = pos[3 * s]; pos[3 * t + 1] = pos[3 * s + 1] - skirt; pos[3 * t + 2] = pos[3 * s + 2];
      nor[3 * t] = nor[3 * s]; nor[3 * t + 1] = nor[3 * s + 1]; nor[3 * t + 2] = nor[3 * s + 2];
      uv[2 * t] = uv[2 * s]; uv[2 * t + 1] = uv[2 * s + 1]; uvm[2 * t] = uvm[2 * s]; uvm[2 * t + 1] = uvm[2 * s + 1];
    }
    // skirt triangles: walk each edge sorted along the edge
    const idx = Array.from(qm.idx);
    let base = N;
    qm.edges.forEach((e, ei) => {
      const ord = Array.from(e.keys()).sort((a, b) => (ei === 0 || ei === 2) ? qm.v[e[a]] - qm.v[e[b]] : qm.u[e[a]] - qm.u[e[b]]);
      for (let k = 0; k + 1 < ord.length; k++) {
        const a = e[ord[k]], b = e[ord[k + 1]], as = base + ord[k], bs = base + ord[k + 1];
        idx.push(a, as, b, b, as, bs);
      }
      base += e.length;
    });
    // per-vertex curvature (normal change along edges, dimensionless): < 0 gullies, > 0 ridges. Snow and rock shading use it.
    const curv = new Float32Array(total), cnt = new Uint16Array(N), I = qm.idx;
    if (qm.normals) for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) {
      const a = I[t + e], b = I[t + (e + 1) % 3];
      const dx = pos[3 * b] - pos[3 * a], dy = pos[3 * b + 1] - pos[3 * a + 1], dz = pos[3 * b + 2] - pos[3 * a + 2];
      const L = Math.sqrt(dx * dx + dy * dy + dz * dz); if (!L) continue;
      const k = ((nor[3 * b] - nor[3 * a]) * dx + (nor[3 * b + 1] - nor[3 * a + 1]) * dy + (nor[3 * b + 2] - nor[3 * a + 2]) * dz) / L;
      curv[a] += k; curv[b] += k; cnt[a]++; cnt[b]++;
    }
    for (let i = 0; i < N; i++) if (cnt[i]) curv[i] /= cnt[i];
    for (let k = 0; k < skirtIdx.length; k++) curv[N + k] = curv[skirtIdx[k]];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('curv', new THREE.BufferAttribute(curv, 1));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('uvM', new THREE.BufferAttribute(uvm, 2));
    g.setIndex(total > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
    return g;
  }

  async composite(Z, mx0, mx1, my0, my1, W, H, n) {
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d', CV2D);   // [perf-mem] CPU canvas (see CV2D)
    g.fillStyle = '#6f7a62'; g.fillRect(0, 0, W, H);
    const s = 2 ** Z, px0 = mx0 * s, px1 = mx1 * s, py0 = my0 * s, py1 = my1 * s;
    const sx = W / (px1 - px0), sy = H / (py1 - py0);
    const jobs = [];
    for (let tx = Math.floor(px0); tx < px1; tx++) for (let ty = Math.floor(py0); ty < py1; ty++) {
      jobs.push(fetch(WMTS(Z, tx, ty)).then((r) => r.ok ? r.blob() : null).then((b) => b && createImageBitmap(b)).then((bm) => {
        if (!bm) return; this.stats.img++;
        g.drawImage(bm, (tx - px0) * sx - 0.3, (ty - py0) * sy - 0.3, sx + 0.6, sy + 0.6); bm.close();
      }).catch(() => {}));
    }
    await Promise.all(jobs);
    return cv;
  }

  getMVT(z, x, y) {
    const k = `${z}/${x}/${y}`;
    if (this.mvtCache.has(k)) return Promise.resolve(this.mvtCache.get(k));
    if (this.mvtPending.has(k)) return this.mvtPending.get(k);
    const p = fetch(MVT(z, x, y)).then((r) => r.ok ? r.arrayBuffer() : null).then((b) => {
      const d = b ? decodeMVT(b, new Set(['water', 'landcover', 'transportation'])) : {};
      this.stats.mvt++;
      this.mvtCache.set(k, d); this.mvtPending.delete(k);
      if (this.mvtCache.size > 160) this.mvtCache.delete(this.mvtCache.keys().next().value);
      return d;
    }).catch(() => ({}));
    this.mvtPending.set(k, p); return p;
  }

  // mask canvas: R water, G forest, B glacier. Roads returned as polylines in mask-uv space.
  async mask(n, mx0, mx1, my0, my1) {
    const Zm = Math.min(14, n.z + 1);
    const s = 2 ** Zm, W = 256, H = Math.round(256 * (my1 - my0) / (mx1 - mx0));
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'lighter';
    const roads = [];
    const jobs = [];
    for (let tx = Math.floor(mx0 * s); tx < mx1 * s; tx++) for (let ty = Math.floor(my0 * s); ty < my1 * s; ty++) jobs.push(this.getMVT(Zm, tx, ty).then((d) => ({ d, tx, ty })));
    const tiles = await Promise.all(jobs);
    if (TILE_GATE) await window.sched?.gate(1);   // [load] rasterising the vector tiles is synchronous
    const fx = W / ((mx1 - mx0) * s), fy = H / ((my1 - my0) * s);
    const path = (f, tx, ty) => {
      g.beginPath();
      const k = 1 / f.extent;
      for (const r of f.rings) {
        for (let i = 0; i < r.length; i += 2) {
          const X = (tx + r[i] * k - mx0 * s) * fx, Y = (ty + r[i + 1] * k - my0 * s) * fy;
          if (i === 0) g.moveTo(X, Y); else g.lineTo(X, Y);
        }
      }
    };
    for (const { d, tx, ty } of tiles) {
      for (const f of d.water || []) if (f.type === 3) { path(f, tx, ty); g.fillStyle = '#ff0000'; g.fill('evenodd'); }
      for (const f of d.landcover || []) if (f.type === 3) {
        const c = f.props.class;
        if (c === 'forest' || c === 'wood') { path(f, tx, ty); g.fillStyle = '#00ff00'; g.fill('evenodd'); }
        else if (c === 'glacier' || c === 'ice') { path(f, tx, ty); g.fillStyle = '#0000ff'; g.fill('evenodd'); }
      }
      if (n.z >= 13) for (const f of d.transportation || []) if (f.type === 2) {
        const c = f.props.class;
        const w = { motorway: 13, trunk: 10, primary: 8, secondary: 7, tertiary: 6, minor: 4.5, service: 3.2, track: 2.6, rail: 3, transit: 3 }[c];
        if (!w || f.props.brunnel === 'tunnel') continue;
        const k = 1 / f.extent;
        for (const r of f.rings) {
          const pts = [];
          for (let i = 0; i < r.length; i += 2) pts.push((tx + r[i] * k - mx0 * s) / ((mx1 - mx0) * s), (ty + r[i + 1] * k - my0 * s) / ((my1 - my0) * s));
          roads.push({ pts, w, rail: c === 'rail' || c === 'transit' });
        }
      }
    }
    // per-class names, logged once for tuning
    if (!Terrain._logged && tiles.length) {
      Terrain._logged = true;
      const cl = new Set(); for (const { d } of tiles) { for (const f of d.landcover || []) cl.add('lc:' + f.props.class); for (const f of d.transportation || []) cl.add('tr:' + f.props.class); for (const f of d.water || []) cl.add('w:' + f.props.class); }
      console.log('mvt classes', [...cl].join(' '));
    }
    const red = g.getImageData(0, 0, W, H).data; let wcount = 0;
    for (let i = 0; i < red.length; i += 64) if (red[i] > 128) wcount++;
    return { canvas: cv, roads, wcount, tiles: tiles.map((t) => ({ ...t, s })) };
  }

  paintRoads(cv, roads, metres) {
    const g = cv.getContext('2d'), W = cv.width, H = cv.height;
    // metres per canvas pixel: tile width in metres / W
    const mpp = metres / W;
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const pass of [0, 1]) for (const r of roads) {
      g.beginPath();
      for (let i = 0; i < r.pts.length; i += 2) { const X = r.pts[i] * W, Y = r.pts[i + 1] * H; if (i === 0) g.moveTo(X, Y); else g.lineTo(X, Y); }
      const wpx = r.w / mpp;
      if (r.rail) { if (pass) { g.strokeStyle = 'rgba(70,62,55,0.55)'; g.lineWidth = Math.max(1, wpx * 0.6); g.stroke(); } continue; }
      if (pass === 0) { g.strokeStyle = 'rgba(40,40,38,0.35)'; g.lineWidth = wpx + 2; }
      else { g.strokeStyle = 'rgba(112,112,110,0.78)'; g.lineWidth = Math.max(1, wpx); }
      g.stroke();
    }
  }

  // ground height (orthometric) under local x,z from the finest loaded tile, or null
  heightAt(x, z) {
    // finest drawn tile first; a tile's LV95 bounding box is larger than the (rotated) tile, so fall back to coarser ones
    const cand = [];
    for (const m of this.drawn.concat(this.hmCover || [])) {   // drawn + loaded out-of-view tiles: the answer must not depend on view direction
      const n = m.userData.node;
      if (x < n.box.min.x || x > n.box.max.x || z < n.box.min.z || z > n.box.max.z) continue;
      cand.push(n);
    }
    cand.sort((a, b) => b.z - a.z);
    for (const n of cand) { const y = triHeight(n, x - n.cx, z - n.cz); if (y != null) return y; }
    return null;
  }

}

// brute-force point-in-triangle over the tile (fine for a few calls per frame)
export function triHeight(n, x, z) {
  const P = n.qm.pos, I = n.qm.idx;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const x0 = P[a], z0 = P[a + 2], x1 = P[b], z1 = P[b + 2], x2 = P[c], z2 = P[c + 2];
    const det = (z1 - z2) * (x0 - x2) + (x2 - x1) * (z0 - z2);
    if (det === 0) continue;
    const l0 = ((z1 - z2) * (x - x2) + (x2 - x1) * (z - z2)) / det;
    const l1 = ((z2 - z0) * (x - x2) + (x0 - x2) * (z - z2)) / det;
    const l2 = 1 - l0 - l1;
    if (l0 >= -1e-6 && l1 >= -1e-6 && l2 >= -1e-6) return l0 * P[a + 1] + l1 * P[b + 1] + l2 * P[c + 1];
  }
  return null;
}
