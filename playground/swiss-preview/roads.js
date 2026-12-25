// Roads, rails, paths, markings and street furniture, streamed per 1 km LV95 tile from data/roads/ (tools/roads_tile.py).
// Photoreal: the ribbons are the SWISSIMAGE photo (value kept, meadow-green bleed removed) plus near-camera detail
// (asphalt wear, setts, markings); they exist only near the camera and dissolve into the photo between 120 and 250 m,
// so from the air you see exactly the photo. Footpaths, trails, farm tracks and parking lots are never drawn (photo is better).
// Every vertex is re-draped on the terrain mesh actually drawn, then raised where the terrain pokes up between vertices
// (conservative drape), plus a per-layer pull toward the camera and polygon offset: no sawtooth, no z-fighting.
// Thin painted lines keep >= 1 px and blend by coverage (no sparkle, no dither). One draw call per tile + one per furniture kind.
// Data © OpenStreetMap contributors (ODbL) · heights © swisstopo.
import * as THREE from 'three';
import { U, CURV_VERT, ATMOS, SHADOW } from './shaders.js?v=c1226z';
import { E0, N0, lv95ToWgs, mercX, mercY } from './geo.js?v=c1226z';
import { MAP, HAS, covered, coverReady, mapFetch } from './datahost.js?v=c1226z';
import { ownBridge } from './roadline.js?v=c1226z';
import { StreetFurniture, faceMaterial } from './streetfurniture.js?v=c1226z';
import { SignFont, TileSigns } from './textatlas.js?v=3-c1226z';   // [roads r5] runtime sign faces (street kit v2)
const KITBASE = new URL('./data/kit/street/', import.meta.url).href;
import { buildSteps as bridgeSteps, loadKit as loadBridgeKit } from './bridgekit.js?v=c1226z';
const TBERM = (new URLSearchParams(location.search).get('tberm') ?? '1') !== '0';
const BERMLC = new URLSearchParams(location.search).get('bermlc') === '1';
// [roads r6, Alain c3/c4/c6/c9/c25] unpaved surfaces (gravel, dirt, trails, ruts) are drawn as a soft, alpha-blended
// overlay (own index range, same vertices): ragged soft edges a little wider than the terrain's land-cover band, so the
// trail blends into the grass instead of a hard flat ribbon on top of a pixelated one. ?softpath=0 = old opaque ribbons
// [roads r6] footprint radius (m) per furniture kind (streetfurniture.js KIND) for footHeight: benches 0.8, shelters 1.3,
// bins / hydrants / robidogs / posts 0.25 (0 = signs from the s-file: sign posts)
const FOOT_R = { 0: 0.15, 6: 1.3, 9: 0.0, 10: 0.8, 33: 1.3, 21: 0.3, 22: 0.25, 27: 0.25, 28: 0.25 };
const FOOTSNAP = new URLSearchParams(location.search).get('footsnap') !== '0';
const SOFTPAL = new Set([4, 5, 6, 7, 24, 28]);
const SOFTPATH = new URLSearchParams(location.search).get('softpath') !== '0';
// [trample] path look options for Alain to pick (?pathopt=N): 1 soft ribbon (default), 2 soft ribbon darker / dirtier,
// 3 worn into the terrain (mask, material only), 4 = 3 + shallow groove and trodden margins, 5 = 4 + ruts on farm tracks
// 6 = mixed by context (preview): trails trampled + swaying, farm tracks ruts + groove on flat ground / trampled on steep,
// dead-end tracks end in a dirt parking pad. The quality switch: QUALITY < 2 falls back to the painted ribbon (option 2)
const PATHOPT = Math.min(6, Math.max(1, +(new URLSearchParams(location.search).get('pathopt') || 6)));   // [roads r9] default 6 (mixed trample); ?pathopt=1 = the old soft ribbon
const TRAMPLE = PATHOPT >= 3;      // paths worn into the terrain (roads.js only renders the mask)
const RIBDIRT = PATHOPT === 2;     // dirtier ribbon material
const DRAPE2 = new URLSearchParams(location.search).get('drape2') !== '0';
// [roads r9] ?roadsr8=1: the r8 asphalt look (world-axis patches, wheel tracks / covers / crack seals on every street)
const ROADS_R8 = new URLSearchParams(location.search).get('roadsr8') === '1' ? 1 : 0;   // [roads r5] triangle-interior drape samples

// [roads r9] ?roadsdir=<name>: load every roads tile from data/<name>/ (A/B of a staged regeneration before the swap)
const ROADSDIR = (new URLSearchParams(location.search).get('roadsdir') || '').replace(/[^a-z0-9_]/gi, '');
const BASE = ROADSDIR ? new URL('./data/' + ROADSDIR + '/', import.meta.url).href : MAP + 'roads/';
// [roads r6] ?roadsold=1: tiles listed in data/roads_r5/list.json (the sample set before its r6 regeneration) load from there (A/B)
const OLDBASE = new URL('./data/roads_r5/', import.meta.url).href;
const OLDSET = new URLSearchParams(location.search).get('roadsold') === '1' ? fetch(OLDBASE + 'list.json').then((r) => r.json()).then((l) => new Set(l)).catch(() => new Set()) : Promise.resolve(new Set());
const WMTS = (z, x, y) => `https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/${z}/${x}/${y}.jpeg`;
// surfaces that take their colour from SWISSIMAGE (the real asphalt, patches, wear, shadows); markings, kerbs, rails don't
const PHOTO = new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 12, 16, 17, 21, 22, 24, 28, 29]);

// palette: index (tools/roads_tile.py P) -> [sRGB hex, layer (pull order), pattern]
// patterns: 0 solid, 1 dash 3 m / 6 m, 2 zebra bars 0.5/0.5 across u, 3 ballast + sleepers, 4 short dash, 5 steps, 6 rut
const PAL = [
  [0x6a6966, 1, 19],  //  0 ASPH (worn mid grey, slightly warm)
  [0x575755, 1, 19],  //  1 ASPH_MAIN (newer, darker)
  [0x9a968d, 1, 0],   //  2 PAVING
  [0x7d746a, 1, 0],   //  3 SETT
  [0x9d9585, 0, 0],   //  4 GRAVEL
  [0x7d6a52, 0, 0],   //  5 DIRT
  [0x9e8c70, 0, 0],   //  6 PATH (hiking trail)
  [0xa9a397, 0, 0],   //  7 PATH_ALPINE (rock)
  [0xa29e95, 2, 0],   //  8 SIDEWALK  [roads r9, Fable art 5] pavement #a29e95 (was 0x9d9b96)
  [0xc9c8c2, 2, 0],   //  9 KERB
  [0xeeeeea, 5.5, 0],   // 10 WHITE
  [0xf2c21b, 5.5, 0],   // 11 YELLOW
  [0x8d8578, 0, 3],   // 12 BALLAST (+ sleepers)
  [0x5b5753, 5.5, 0],   // 13 RAIL
  [0xb9bec2, 2, 0],   // 14 GUARD
  [0xa7a39a, 2, 0],   // 15 CONCRETE
  [0x6e6c69, 1, 0],   // 16 PARKING
  [0xaaa59b, 1, 5],   // 17 STEPS
  [0xeeeeea, 5.5, 1],   // 18 WHITE_DASH
  [0xf2c21b, 5.5, 2],   // 19 YELLOW_ZEBRA
  [0xeeeeea, 5.5, 4],   // 20 WHITE_DASH_SHORT
  [0x86837d, 0, 0],   // 21 FOOTWAY  [roads r6, c28] layer 0: under the carriageway where they cross (same layer z-fought)  [roads r4] fine light asphalt (was 0xb4b1aa, read as a white strip next to the road)
  [0x8a847c, 0, 0],   // 22 CYCLE (plain asphalt with a warm cast: Swiss cycleways are not red)
  [0x4a4643, 3, 0],   // 23 RACK
  [0x7f6e57, 0, 6],   // 24 TRACK_RUT
  [0xe4e4e0, 3, 0],   // 25 BAYLINE
  [0x8f959a, 2, 0],   // 26 POST
  [0x9d998f, 2, 0],   // 27 PIER
  [0xa8987e, 0, 0],   // 28 PATH_FAINT
  [0x8f8a82, 1, 8],   // 29 PAVERS (paving stones, running bond along the street)
  [0xeeeeea, 5.5, 18],  // 30 PARK_WHITE  on-street bays
  [0x2f6fd0, 3, 18],  // 31 PARK_BLUE   (blue zone, parking disc)
  [0xf2c21b, 3, 18],  // 32 PARK_YELLOW (reserved / private)
  [0xeeeeea, 5.5, 10],  // 33 TEXT_STOP
  [0xf2c21b, 5.5, 11],  // 34 TEXT_BUS
  [0xf2c21b, 3, 9],   // 35 BUS_ZIGZAG
  [0xeeeeea, 5.5, 12],  // 36 ARROW_T
  [0xeeeeea, 5.5, 13],  // 37 ARROW_L
  [0xeeeeea, 5.5, 14],  // 38 ARROW_R
  [0xeeeeea, 5.5, 15],  // 39 ARROW_LT
  [0xeeeeea, 5.5, 16],  // 40 ARROW_RT
  [0xeeeeea, 5.5, 17],  // 41 ARROW_LR
  [0x4e4c48, 2, 20],  // 42 EDGE (crisp edge seam: the photo darkened, blended by coverage)
  [0x6c7a46, 0, 0],   // 43 BERM (unused since bridges keep the terrain)
  [0xa29e95, 0, 21],  // 44 BR_CONC  bridge concrete (weathered: formwork, rain streaks, damp foot, dark soffit)
  [0x8b9194, 0, 22],  // 45 BR_STEEL painted steel (girders, masts) with rust streaks
  [0x9aa0a3, 0, 23],  // 46 BR_RAIL  galvanised railings and screens
  [0xa3967f, 0, 24],  // 47 BR_STONE ashlar of arch bridges
];
PAL[3] = [0x928777, 1, 7];   // SETT: cobbles / Bogenpflaster

const lin = (h) => { const c = new THREE.Color(h); return `${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)}`; };
const VERT = /* glsl */`
${CURV_VERT}
attribute vec4 aExt;   // ex, ey (unit perpendicular, LV95 east/north), half width (0 = rigid), v (-1..1 across)
attribute float aU;    // metres along (strips)
attribute float aPal;
attribute vec2 aPhoto;
attribute float aAO;   // baked AO of the Blender bridge kit (bridge meshes only; uAOOn = 1 on their material)
uniform float uAOOn;
varying float vAO;
uniform float uPhotoMix[48];
varying vec2 vPhoto;
varying float vPhotoMix;
uniform vec4 uPal[48];
uniform float uPat[48];
uniform float uPx;     // minimum strip half width per metre of distance (keeps trails ~1.5 px wide)
uniform float uPull;
uniform float uHw0[48]; // true half width of thin painted lines / rails / edge seams (never-widen strips)
varying vec3 vW, vN, vC, vRel;
varying float vU, vV, vPat, vD, vCov, vHw;
varying vec2 vDir;
void main() {
  vDir = vec2(aExt.x, -aExt.y);
  int pi = int(aPal + 0.5);
  if (uHw0[pi] < 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }   // not drawn: the photo is better there
  vPhoto = aPhoto; vPhotoMix = uPhotoMix[pi]; vAO = uAOOn > 0.5 ? aAO : 1.0;
  vec4 pal = uPal[pi];
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec3 toC = uCamPos - wp.xyz; float d = length(toC);
  vCov = 1.0;
  vHw = aExt.z;
  if (aExt.z > 0.0) {
    float ex = max(0.0, d * uPx - aExt.z);
#ifdef SOFT
    // trails: +0.15 m to veil the land-cover band's pixel edge under the soft fringe; tracks drawn 25 % narrower (the soft
    // fringe eats the rest: a 2.8 m farm track reads ~1.5 m of worn gravel with grassy margins)
    ex = aExt.z < 1.0 ? max(ex, 0.15) : max(ex - 0.35 * aExt.z, -0.35 * aExt.z);
#endif
    wp.x += aExt.x * ex; wp.z -= aExt.y * ex;
  } else if (uHw0[pi] > 0.0) {
    // thin line: keep >= ~1.2 px wide and fade its paint by the true coverage (analytic AA, no sub-pixel sparkle or dither)
    float w = max(uHw0[pi], d * uPx * 0.8), ex = w - uHw0[pi];
    wp.x += aExt.x * ex; wp.z -= aExt.y * ex;
    vCov = uHw0[pi] / w;
  }
  float L = pal.w;
  float pull = uPull * ((0.06 + 0.05 * L) + d * (0.0018 + 0.0007 * L));
  wp.xyz += toC / max(d, 1e-3) * min(pull, d * 0.25);
  vW = wp.xyz; vRel = wp.xyz - cameraPosition; vN = normalize(mat3(modelMatrix) * normal); vC = pal.rgb;
  vU = aU; vV = aExt.w; vPat = uPat[pi]; vD = d;
#ifdef SOFT
  // [roads r6, Alain c9 clipping] decal-style depth bias: slide the vertex toward the camera along its own view ray (same
  // pixel, nearer depth) by 0.25 m + 0.8 % of the distance, so terrain bumps between drape vertices never poke through
  // the blended trail; grass, rocks and anything standing > ~0.3 m in front still hide it
  { vec3 tc = uCamPos - wp.xyz; float dc = length(tc); wp.xyz += tc / max(dc, 1e-3) * min(0.25 + 0.008 * dc, dc * 0.5); }
#endif
  gl_Position = projectionMatrix * eyeOf(curved(wp));
}`;
const FRAG = /* glsl */`
#define ROADS_R8 ${ROADS_R8}.0
uniform vec3 uCamPos;
varying vec3 vW, vN, vC, vRel;
varying float vU, vV, vPat, vD, vCov, vHw;
varying vec2 vDir;
varying vec2 vPhoto;
varying float vPhotoMix;
varying float vAO;
uniform sampler2D uPhoto;
uniform float uPhotoOn;
// [roads r6] wrapped first: at 2-8 km from the origin p * 456 lost every fractional bit in float32 and the hash degenerated
// into world-axis stripes (~0.3 m, Alain c9 / c10 / c28)
float h21(vec2 p) { p = mod(p, 4096.0); vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
// 3x5 road font (rows top..bottom, 3 bits each, bit 2 = left column)
int glyph(int c) {
  if (c == 0) return 31183;   // S 111 100 111 001 111
  if (c == 1) return 29842;   // T 111 010 010 010 010
  if (c == 2) return 31599;   // O 111 101 101 101 111
  if (c == 3) return 31716;   // P 111 101 111 100 100
  if (c == 4) return 27566;   // B 110 101 110 101 110
  if (c == 5) return 23407;   // U 101 101 101 101 111
  return 0;
}
// painted text across a lane: u = metres across (0 at the left end), v = +1 far .. -1 near; letters 0.6 m wide, 0.75 m pitch
float roadText(float u, float v, int word) {
  int n = word == 0 ? 4 : 3;
  float cell = 0.75; int ci = int(floor(u / cell));
  if (ci < 0 || ci >= n) return 0.0;
  float cx = fract(u / cell) * cell / 0.6; if (cx >= 1.0) return 0.0;
  int col = int(floor(cx * 3.0)), row = int(floor((1.0 - v) * 0.5 * 5.0)); row = clamp(row, 0, 4);
  int ch = word == 0 ? (ci == 0 ? 0 : ci == 1 ? 1 : ci == 2 ? 2 : 3) : (ci == 0 ? 4 : ci == 1 ? 5 : 0);
  return float((glyph(ch) >> ((4 - row) * 3 + (2 - col))) & 1);
}
// lane arrows in a 5 m strip: x = 0..1 along travel, y = -1..1 across (+ = left)
float arrow(float x, float y, int k) {
  float shaft = step(abs(y), 0.13) * step(x, 0.62) * step(0.0, x);
  float thr = step(0.6, x) * step(x, 1.0) * step(abs(y), (1.0 - x) / 0.4 * 0.55);
  float lb = step(0.45, x) * step(x, 0.62) * step(0.0, y) * step(y, 0.55);
  float lh = step(0.5, y) * step(y, 1.0) * step(abs(x - 0.535), (1.0 - y) / 0.5 * 0.2);
  float rb = step(0.45, x) * step(x, 0.62) * step(-y, 0.55) * step(0.0, -y);
  float rh = step(0.5, -y) * step(-y, 1.0) * step(abs(x - 0.535), (1.0 + y) / 0.5 * 0.2);
  float L = max(lb, lh), R = max(rb, rh);
  if (k == 0) return max(shaft, thr);
  if (k == 1) return max(shaft * step(x, 0.62), L);
  if (k == 2) return max(shaft, R);
  if (k == 3) return max(max(shaft, thr), L);
  if (k == 4) return max(max(shaft, thr), R);
  return max(shaft, max(L, R));
}
${ATMOS}
${SHADOW}
// bridge decks (roads_tile.py s-file 'decks', nearest 16): world centre x/z, unit axis (c, s); half length, half width,
// soffit and top height. Sun shadow of the deck on whatever is under it, and its sky occlusion (dark opening).
uniform vec4 uDk[16], uDkB[16];
uniform int uDkN;
vec2 deckLight(vec3 p) {
  float shd = 1.0, ao = 1.0;
  for (int i = 0; i < 16; i++) {
    if (i >= uDkN) break;
    vec4 A = uDk[i], B = uDkB[i];
    if (p.y > B.z - 0.02) continue;
    vec2 d = p.xz - A.xy; vec2 l = vec2(dot(d, A.zw), dot(d, vec2(-A.w, A.z)));
    if (abs(l.x) < B.x + 1.0 && abs(l.y) < B.y + 1.0) {
      float e = min(B.x - abs(l.x), B.y - abs(l.y));
      ao = min(ao, mix(1.0, mix(0.8, 0.58, smoothstep(0.0, 5.0, e)), smoothstep(-1.0, 0.5, e)));
    }
    float t = (B.z - p.y) / max(uSunDir.y, 0.08);
    vec2 q = p.xz + uSunDir.xz * t - A.xy; vec2 m = vec2(dot(q, A.zw), dot(q, vec2(-A.w, A.z)));
    if (abs(m.x) < B.x && abs(m.y) < B.y) shd = 0.0;
  }
  return vec2(shd, ao);
}
// box-filtered square wave: fraction of [u-w/2, u+w/2] inside the "on" part [0, duty) of each period p (analytic AA stripes)
float stripeI(float x, float duty) { return floor(x) * duty + min(fract(x), duty); }
float stripes(float u, float w, float p, float duty) {
  float a = (u - 0.5 * w) / p, b = (u + 0.5 * w) / p;
  return (b - a) < 1e-4 ? step(fract(a), duty) : clamp((stripeI(b, duty) - stripeI(a, duty)) / (b - a), 0.0, 1.0);
}
// smooth value noise + 3-octave fbm, each octave faded out once it is smaller than a pixel (fw = metres per pixel)
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
float fbmF(vec2 p, float scale, float fw) {
  float s = 0.0, a = 0.5, w = 0.0;
  for (int k = 0; k < 3; k++) { float vis = 1.0 - smoothstep(0.3, 1.0, fw / scale); s += a * mix(0.5, vn(p / scale), vis); w += a; a *= 0.5; scale *= 0.5; p += 17.3; }
  return s / w;
}
// generated structure surfaces (BRIDGES.md): k 21 concrete, 22 painted steel, 23 galvanised. h = height above the DTM.
vec3 structCol(vec3 c, int k, vec3 p, vec3 n, float h, float fw) {
  vec2 hz = abs(n.y) > 0.7 ? p.xz : vec2(dot(p.xz, normalize(vec2(-n.z, n.x) + 1e-5)), p.y);   // face plane coordinates
  float big = fbmF(hz + 31.0, 6.0, fw), mid = fbmF(hz * 1.7 + 7.0, 1.2, fw);
  vec3 col = c * (0.86 + 0.24 * big) * (0.95 + 0.1 * mid);
  float vert = 1.0 - smoothstep(0.35, 0.75, abs(n.y));
  if (k == 21) {
    // formwork board bands (0.25 m) and tie holes on walls, fading with pixel size
    float near = 1.0 - smoothstep(0.03, 0.12, fw);
    float board = smoothstep(0.0, 0.02 + fw, abs(fract(p.y / 0.25) - 0.5) - 0.47);
    col *= 1.0 - 0.06 * board * near * vert;
    vec2 th = fract(vec2(hz.x / 0.9, p.y / 0.75)) - 0.5;
    col *= 1.0 - 0.35 * (1.0 - smoothstep(0.012, 0.02 + fw, length(th * vec2(0.9, 0.75)))) * near * vert;
    // rain streaks running down from edges, damp splash zone and moss tint at the foot, soot/dirt band under the deck edge
    float st = vn(vec2(hz.x * 2.2, p.y * 0.12)) * vn(vec2(hz.x * 0.7 + 4.0, p.y * 0.05));
    col *= 1.0 - 0.32 * smoothstep(0.25, 0.75, st) * vert;
    float foot = 1.0 - smoothstep(0.0, 0.9, h);
    col = mix(col, col * vec3(0.62, 0.66, 0.55), foot * vert * 0.8);
    if (n.y < -0.5) col *= vec3(0.80, 0.82, 0.80);                     // soffit: damp, never washed by rain
    col *= 0.93 + 0.12 * vn(hz * 0.35 + 9.0);
  } else if (k == 22) {
    float rs = smoothstep(0.55, 0.9, vn(vec2(hz.x * 3.0, p.y * 0.6)) * (0.6 + 0.6 * vn(hz * 0.4)));
    col = mix(col, vec3(0.20, 0.085, 0.035), rs * 0.55);                // rust streaks
    col *= 0.9 + 0.1 * mid;
  } else if (k == 24) {   // courses of about 0.45 m, joints fading with distance
    float row = floor(p.y / 0.45), u = hz.x / 0.95 + 0.5 * mod(row, 2.0) + 0.23 * h21(vec2(row, 3.0)), nr = 1.0 - smoothstep(0.05, 0.3, fw); vec2 id = vec2(floor(u), row);
    vec2 e = abs(fract(vec2(u, p.y / 0.45)) - 0.5) * vec2(0.95, 0.45), j = vec2(0.475, 0.225) - e; float jt = 1.0 - smoothstep(0.006, 0.03 + fw, min(j.x, j.y));
    if (vert > 0.5) { col *= mix(1.0, 0.80 + 0.4 * h21(id), nr); col = mix(col, col * vec3(1.05, 0.97, 0.88), nr * h21(id + 5.0)); col *= 1.0 - 0.42 * jt * nr; }
    float st = vn(vec2(hz.x * 1.6, p.y * 0.1)); col *= 1.0 - 0.28 * smoothstep(0.35, 0.8, st) * vert; col = mix(col, col * vec3(0.55, 0.60, 0.48), (1.0 - smoothstep(0.0, 1.4, h)) * vert * 0.85);
    if (n.y < -0.3) col *= vec3(0.78, 0.78, 0.76);
  } else {
    col *= 0.9 + 0.18 * vn(hz * 2.0);
  }
  return col;
}
// Generated, photoreal surfaces (no aerial photo): asphalt = palette value x macro patchiness (25 m, 4 m) x aggregate grain,
// darker patch repairs and crack-seal lines, wheel tracks / oil stripe (pattern 19). Unpaved = warm base x mottling x
// stones speckle. Every term is filtered by pixel size, so the far road is the average colour, never noise or moire.
float gMain = 0.0;   // [roads r9] 1 on main-road asphalt (u >= 350: tools/roads_tile.py asph_frame): patches, crack seals, covers there only
vec3 asphaltCol(vec3 c, vec2 p, float fw) {
  float macro = fbmF(p, 26.0, fw), mid = fbmF(p + 50.0, 3.5, fw);
  float grain = mix(0.5, vn(p / 0.04), 1.0 - smoothstep(0.015, 0.06, fw));   // [roads r6] smooth (no square texels)
  vec3 col = c * (0.84 + 0.30 * macro) * (0.93 + 0.14 * mid) * (0.94 + 0.12 * grain);
  // patch repairs: darker, fresher rectangles every ~30 m (rare), crack-seal tar lines
  vec2 cell = floor(p / 9.0); float pr = h21(cell + 7.7);
  vec2 q = fract(p / 9.0) - 0.5;
  // [roads r5, Alain GREEN] rarer (5 % of 9 m cells), softer edged (a sawn joint reads as a fine line, not a blocky step)
  float ex_ = 0.18 + 0.2 * h21(cell), ey_ = 0.14 + 0.2 * h21(cell + 1.3), ef = max(fw / 9.0, 0.003);
  float patchy = step(0.95, pr) * (1.0 - smoothstep(ex_ - ef, ex_ + ef, abs(q.x))) * (1.0 - smoothstep(ey_ - ef, ey_ + ef, abs(q.y)));
  col *= 1.0 - 0.07 * patchy * (1.0 - smoothstep(0.2, 1.5, fw)) * ROADS_R8;   // [roads r9] world-axis cells: replaced by street-aligned repairs (main roads, pat 19)
  // [roads r4, Alain GREEN] sealed cracks: short, nearly straight bitumen bands (4-5 cm) in ~7 % of 6 m cells, a slight
  // wander along them; they fade out by 15 cm/px (were long iso-line squiggles of a 3 m noise)
  vec2 cc = floor(p / 6.0); float cr = h21(cc + 17.3);
  if (cr > 0.93 && fw < 0.15 && gMain + ROADS_R8 > 0.5) {   // [roads r9] crack seals on main roads only
    vec2 f = p - (cc + 0.5) * 6.0; float ang = h21(cc + 4.1) * 3.14159;
    vec2 dd = vec2(cos(ang), sin(ang));
    float t = dot(f, dd), sx = dot(f, vec2(-dd.y, dd.x)) - (h21(cc + 9.2) - 0.5) * 1.2;
    sx += 0.025 * sin(t * 3.7 + cr * 40.0) + 0.012 * sin(t * 11.3 + cr * 7.0);
    float len = 1.2 + 1.2 * h21(cc + 2.2), hw = 0.022;
    float ln = (1.0 - smoothstep(hw, hw + max(fw, 0.004), abs(sx))) * (1.0 - smoothstep(len - 0.4, len, abs(t)));
    col *= 1.0 - 0.2 * ln * (1.0 - smoothstep(0.03, 0.15, fw));
  }
  return col;
}
vec3 unpavedCol(vec3 c, vec2 p, float fw) {
  float mot = fbmF(p, 8.0, fw);
  float st = vn(p / 0.05), stv = 1.0 - smoothstep(0.02, 0.08, fw);   // [roads r6] smooth pebble mottle (hard 6 cm cells read as a pixel checker)
  vec3 col = c * (0.80 + 0.36 * mot);
  col *= mix(1.0, 0.75 + 0.5 * st, stv);
  return col;
}
void main() {
  vec3 base = vC;
  int pi0 = int(vPat + 0.5);
  gMain = (pi0 == 19 && vU > 350.0) ? 1.0 : 0.0;
  float mpp = max(length(fwidth(vRel.xz)), 1e-3);            // metres per pixel
  vec2 wp2 = vW.xz;
  vec2 dk = deckLight(vW);
  // upright concrete of the road tiles (retaining walls, piers): same shading as the bridges; as a flat surface its colour
  // fell into the asphalt range and its normal pointed into the hill, so the walls came out almost black
  bool upright = pi0 == 0 && abs(vN.y) < 0.35 * length(vN) && vC.r < 0.45 && vC.r > 0.3;
  if (pi0 >= 21 || upright) {                               // bridge structure: faceted normal from the geometry, facing the camera
    vec3 ng = normalize(cross(dFdx(vRel), dFdy(vRel)));
    if (dot(ng, uCamPos - vW) < 0.0) ng = -ng;
    float fws = length(fwidth(vRel));
    vec3 sb = structCol(vC, upright ? 21 : pi0, vW, ng, upright ? 2.0 : vU, fws);
    float shs = terrainShadow(vW, ng) * dk.x;
    float ndl = max(dot(ng, uSunDir), 0.0);
    float bounce = 0.16 * (1.0 - max(ng.y, 0.0)) * max(uSunDir.y, 0.0);   // light reflected by the sunlit ground onto walls / soffits
    float ao = 0.55 + 0.45 * clamp(vAO, 0.0, 1.0);   // the kit's walls are baked nearly black: keep them readable as concrete in the open
    vec3 cs = sb * (uSunCol * LSUN * (ndl * shs * mix(0.75, 1.0, ao) + bounce * dk.y * ao) + uAmbient * LSKY * (0.78 + 0.22 * max(ng.y, 0.0)) * dk.y * ao);   // [light] LSUN / LSKY palette
    if (pi0 != 21 && pi0 != 24 && !upright) { vec3 V = normalize(uCamPos - vW); cs += uSunCol * pow(max(dot(reflect(-uSunDir, ng), V), 0.0), pi0 == 23 ? 24.0 : 10.0) * shs * (pi0 == 23 ? 0.18 : 0.06); }
    cs = aerial(cs, vW, uCamPos);
    gl_FragColor = vec4(cs, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    return;
  }
  bool unpaved = vC.r > vC.b * 1.12 && vC.r < 0.6;          // gravel, dirt, trails, ballast (warm palette entries)
  bool paved = !unpaved && vC.r < 0.4 && pi0 != 7 && pi0 != 8;
  if (unpaved) base = unpavedCol(vC, wp2, mpp);
  else if (paved) base = asphaltCol(vC, wp2, mpp);
  if (uPhotoOn > 0.5 && vPhotoMix > 0.0) base = mix(base, texture2D(uPhoto, vPhoto).rgb, vPhotoMix * 0.5);   // optional (?photo)
  // what lies under a painted line: the carriageway asphalt (lines are drawn wider than the paint at distance)
  vec3 under = asphaltCol(vec3(${lin(0x6a6966)}), wp2, mpp);
  int pat = pi0;
  float fw = fwidth(vU);
  // painted lines / zebras / rails: paint blended over the asphalt by its coverage (true width / drawn width, dash duty)
  // instead of dithering or discarding: crisp near, a faint correct-width line far away, no sparkle
  float paint = 1.0;
  if (vPhotoMix == 0.0) {
    if (pat == 20 && length(uCamPos - vW) < 35.0) discard;   // the edge seam lies in the asphalt's own plane: close up it showed as saw teeth
    if (pat == 1) paint = stripes(vU, fw, 9.0, 1.0 / 3.0);
    else if (pat == 2 || pat == 4) paint = stripes(vU, fw, 1.0, 0.5);
    float cov = vCov * paint;
    if (pat == 20) { base = under * 0.62; cov *= 0.9; }
    if ((pat <= 4 && pat != 3 && (vC.r > 0.6 || vCov < 0.999)) || pat == 20) {
      if (cov < 0.02) discard;                   // dash gaps near the camera: nothing drawn
      // worn paint: slightly patchy near the camera
      float wear = 0.88 + 0.12 * vn(wp2 * 3.0) * (1.0 - smoothstep(0.02, 0.1, mpp));
      base = mix(under, base * (pat == 20 ? 1.0 : wear), cov);
    }
  }
  if (pat == 3) {                         // sleepers every 0.6 m in the middle of the ballast bed
    float sl = step(fract(vU / 0.6), 0.36) * step(abs(vV), 0.72);
    float fade = clamp(fw / 0.5, 0.0, 1.0);
    base = mix(base, mix(vec3(0.24, 0.20, 0.17), base, fade * 0.6 + 0.0), sl * (1.0 - fade * 0.5));
  }
  else if (pat == 5) { base *= 0.94 + 0.08 * vn(vW.xz * 0.7); }   // [r6, Alain: nothing striped] steps: plain worn concrete (the 0.32 m tread bands read as stripes)
  else if (pat == 6) { base *= 0.9 + 0.1 * step(0.6, abs(vV)); }
  else if (pat == 9) {                         // bus bay zigzag (yellow) with a border line
    float z = 1.0 - 2.0 * abs(fract(vU / 1.5) * 2.0 - 1.0);
    if (!(abs(vV - z * 0.82) < 0.14 || abs(vV) > 0.9) && fw < 0.5) discard;
    if (fw >= 0.5) discard;
  }
  else if (pat == 10 || pat == 11) { if (fw > 0.4 || roadText(vU, vV, pat - 10) < 0.5) discard; }
  else if (pat >= 12 && pat <= 17) { if (fw > 0.6 || arrow(vU / 5.0, vV, pat - 12) < 0.5) discard; }
  else if (pat == 18) { if ((vV > -0.9 && fract(vU / 6.0) * 6.0 > 0.12) || fw > 0.6) discard; }
  vec3 n = normalize(vN); if (n.y < 0.0) n = -n;          // surfaces face up whatever their winding (walls: either side)
  if (pat == 19) {
    // [roads r9] u = 300 + offset on side streets, 380 + 32 j + offset on main roads (half width 3 + 0.5 j)
    float jm = floor((vU - 364.0) / 32.0), hwM = 3.0 + 0.5 * jm;
    float ac = vU - (gMain > 0.5 ? 380.0 + 32.0 * jm : 300.0), aa = abs(ac);
    float far = clamp(fw * 3.0 - 0.3, 0.0, 1.0);      // fw ~ metres per pixel here: details fade out with distance
    vec2 wp = vW.xz;
    vec2 dd = length(vDir) > 0.1 ? normalize(vDir) : vec2(1.0, 0.0);
    float al = dot(wp, dd);
    float nhi = h21(floor(wp / 0.6));
    float m = 1.0 + 0.04 * (nhi - 0.5);
    if (gMain > 0.5 || ROADS_R8 > 0.5) {
      // lanes ~3.2 m: wheel tracks lighter at 0.75 m either side of the lane centre, oil stripe darker at the centre
      // (main roads only: in side streets and lots the bands drew concentric stripes)
      float lc = abs(aa - 1.6);
      float wheel = exp(-pow((abs(lc - 0.78)) / 0.28, 2.0));
      float oil = exp(-pow(lc / 0.32, 2.0)) * step(aa, 3.4);
      m += 0.06 * wheel - 0.08 * oil;
    }
    if (gMain > 0.5) {
      // patch repairs: right-angled, street-aligned rectangles of darker, newer asphalt with a thin bitumen seal at the joint
      float cP = floor(al / 14.0), hP = h21(vec2(cP, 3.7));
      if (hP > 0.72) {
        float c0 = (cP + 0.5) * 14.0 + (h21(vec2(cP, 5.1)) - 0.5) * 6.0, hl = 1.0 + 2.5 * h21(vec2(cP, 6.3));
        float sd = h21(vec2(cP, 8.9)) > 0.5 ? 1.0 : -1.0, a0 = sd * (0.4 + 1.2 * h21(vec2(cP, 9.7))), hwp = 0.6 + 0.9 * h21(vec2(cP, 2.9));
        a0 = clamp(a0, -hwM + hwp, hwM - hwp);
        float e = max(fw, 0.01), dx = abs(al - c0) - hl, dy = abs(ac - a0) - hwp, dq = max(dx, dy);
        float inP = 1.0 - smoothstep(-e, e, dq);
        float seam = (1.0 - smoothstep(0.0, 0.03 + e, abs(dq))) * (1.0 - smoothstep(0.02, 0.08, fw));
        m *= 1.0 - (0.13 * inP + 0.18 * seam) * (1.0 - far);
      }
      // transverse and longitudinal crack seals (dark bitumen, 2-3 cm, slight wander), near only
      if (fw < 0.12) {
        float cT = floor(al / 9.0), hT = h21(vec2(cT, 21.1));
        float fadeC = 1.0 - smoothstep(0.03, 0.12, fw), e = max(fw, 0.006);
        if (hT > 0.68) {
          float a0 = (cT + 0.2 + 0.6 * h21(vec2(cT, 22.3))) * 9.0, w0 = (h21(vec2(cT, 23.9)) - 0.5) * 2.0 * hwM, hw0 = 0.8 + 1.6 * h21(vec2(cT, 24.1));
          float dl = abs(al - a0 - 0.06 * sin(ac * 2.7 + hT * 30.0) - 0.03 * sin(ac * 7.9));
          m *= 1.0 - 0.32 * (1.0 - smoothstep(0.012, 0.012 + e, dl)) * (1.0 - smoothstep(hw0 - 0.2, hw0, abs(ac - w0))) * fadeC;
        }
        float cL = floor(al / 17.0), hL = h21(vec2(cL, 31.3));
        if (hL > 0.55) {
          float dl = abs(ac - 0.05 * sin(al * 1.3 + hL * 20.0) - 0.02 * sin(al * 5.1));
          float run = 1.0 - smoothstep(4.0, 5.0, abs(al - (cL + 0.5) * 17.0) - 2.0 * h21(vec2(cL, 32.9)));
          m *= 1.0 - 0.28 * (1.0 - smoothstep(0.012, 0.012 + e, dl)) * run * fadeC;
        }
      }
    }
    base *= mix(m, 1.0, far * 0.8);
    // street furniture in the asphalt (main roads only): cast-iron manhole covers (0.62 m) on a lane centre every ~35 m,
    // small square valve covers near the edge, and gully grates (0.5 x 0.35 m) at the kerb every ~22 m; fade by ~6 cm/px
    if (fw < 0.06 && (gMain > 0.5 || ROADS_R8 > 0.5)) {
      float cA = floor(al / 35.0), hA = h21(vec2(cA, floor(ac / 3.2) + 41.0));
      float fade = 1.0 - smoothstep(0.02, 0.06, fw);
      if (hA > 0.4) {
        vec2 q = vec2(al - (cA + 0.2 + 0.6 * h21(vec2(cA, 7.0))) * 35.0, aa - 1.6);
        float r = length(q), e = max(fw, 0.01);
        float disc = 1.0 - smoothstep(0.31 - e, 0.31 + e, r);
        float ring = (1.0 - smoothstep(0.02, 0.02 + e, abs(r - 0.27))) * disc;
        float grid = step(0.5, fract((q.x + q.y) / 0.07)) * step(r, 0.25) * (1.0 - smoothstep(0.008, 0.02, fw));
        base = mix(base, vec3(0.085, 0.08, 0.075) * (0.9 + 0.2 * grid) + 0.03 * ring, disc * fade);
      }
      float cV = floor(al / 23.0), hV = h21(vec2(cV, 13.0 + sign(ac)));
      if (hV > 0.7) {
        vec2 q = vec2(al - (cV + 0.5) * 23.0, aa - 2.9);
        float e = max(fw, 0.008), sq = max(abs(q.x), abs(q.y));
        float cov = 1.0 - smoothstep(0.08 - e, 0.08 + e, sq);
        base = mix(base, vec3(0.16, 0.15, 0.13), cov * fade);
      }
      if (gMain > 0.5) {
        float cG = floor(al / 22.0), sg = mod(cG, 2.0) < 1.0 ? 1.0 : -1.0;
        vec2 q = vec2(al - (cG + 0.5) * 22.0, ac - sg * (hwM - 0.4));
        float e = max(fw, 0.008), sq = max(abs(q.x) - 0.25, abs(q.y) - 0.175);
        float frame = 1.0 - smoothstep(-e, e, sq);
        float bars = step(0.45, fract(q.x / 0.05)) * (1.0 - smoothstep(0.006, 0.015, fw));   // slots across the flow, nearest only
        float inner = 1.0 - smoothstep(-e, e, sq + 0.03);
        base = mix(base, mix(vec3(0.13, 0.125, 0.115), vec3(0.03, 0.03, 0.028), inner * (0.55 + 0.45 * bars)), frame * fade);
      }
    }
  }
  if (pat == 7 || pat == 8) {                  // setts / pavers laid along the street (direction from the data)
    vec2 d = length(vDir) > 0.1 ? normalize(vDir) : vec2(1.0, 0.0), pp = vec2(-d.y, d.x);
    float al = dot(vW.xz, d), ac = dot(vW.xz, pp);
    vec2 cs; vec2 cid; vec2 f;
    if (pat == 7) {                            // Bogenpflaster: arcs 1.8 m wide, stones ~0.11 m
      float fa = fract(ac / 1.8) - 0.5; al += 0.55 * (0.25 - fa * fa) * 4.0 * 0.45;
      cs = vec2(0.115, 0.115);
    } else cs = vec2(0.22, 0.11);              // pavers 22 x 11 cm, running bond
    float row = floor(ac / cs.y), sh = mod(row, 2.0) * 0.5;
    vec2 g = vec2(al / cs.x + sh, ac / cs.y); cid = floor(g); f = fract(g);
    float fwp = fwidth(al) / cs.y;
    float fade = clamp(fwp * 1.6 - 0.25, 0.0, 1.0);
    float h = h21(cid);
    float edge = min(min(f.x, 1.0 - f.x) * cs.x, min(f.y, 1.0 - f.y) * cs.y);
    float joint = 1.0 - smoothstep(0.006, 0.016 + fwp * 0.02, edge);
    float var = (pat == 7 ? 0.80 + 0.36 * h : 0.90 + 0.18 * h);
    base *= mix(var * (1.0 - joint * 0.55), 0.93, fade);
    // a domed stone: tilt the normal toward the stone centre, fading with distance
    vec2 dome = (f - 0.5) * (1.0 - fade) * (pat == 7 ? 0.55 : 0.25);
    n = normalize(n + vec3(d.x * dome.x + pp.x * dome.y, 0.0, d.y * dome.x + pp.y * dome.y));
  }
#if defined(SOFT) && defined(TRAMPLE)
  // [roads r6, Alain] trodden ground within ~150 m: darker compacted earth worn into the middle, damp patches, small stones,
  // shading of a shallow groove (normal tilted toward the centre, banks at the edges); farm tracks: two ruts, grassy crown
  float tpl = 1.0 - smoothstep(110.0, 150.0, length(uCamPos - vW));
  float trk = 0.0, rut = 0.0;
  if (tpl > 0.0 && vHw > 0.0) {
    vec2 td = length(vDir) > 0.1 ? normalize(vDir) : vec2(1.0, 0.0), tp = vec2(-td.y, td.x);
    float av = abs(vV), sv = sign(vV);
    trk = 0.0;   // ribbon option: one tread (ruts are option 5, in the terrain)
    float lane = trk > 0.5 ? 1.0 - abs(av - 0.42) / 0.22 : 1.0 - av / 0.75;   // ruts at 42 % out on tracks, one tread on trails
    rut = clamp(lane, 0.0, 1.0); rut = rut * rut * (3.0 - 2.0 * rut);
    float damp = smoothstep(0.55, 0.8, vn(wp2 / 1.6 + 3.7)), stones = smoothstep(0.8, 0.9, vn(wp2 / 0.03 + 9.1)) * (1.0 - smoothstep(0.02, 0.05, mpp));
    vec3 earth = vec3(0.24, 0.19, 0.14) * (0.85 + 0.3 * vn(wp2 / 0.35));
    vec3 tb = mix(base, earth, 0.35 + 0.35 * rut);
    tb *= 1.0 - 0.22 * damp * (0.5 + 0.5 * rut);
    tb = mix(tb, vec3(0.42, 0.40, 0.36), stones * 0.4);
    base = mix(base, tb, tpl);
    // groove: the profile slopes down toward each tread (sign flips across it) and up into the bank at the edge
    float slope = (trk > 0.5 ? sign(av - 0.42) * (1.0 - rut) * 0.35 : av * 0.4) + smoothstep(0.75, 1.0, av) * 0.35;
    n = normalize(n + vec3(tp.x, 0.0, tp.y) * sv * slope * tpl);
  }
#endif
  if (paved) base = mix(base, base * 1.5 + 0.045, smoothstep(120.0, 700.0, length(uCamPos - vW)));   // from the air asphalt is pale grey: the streets of a town read as a net
  // full sun + sky light (generated materials are unlit albedo); faint sun sheen on asphalt at grazing angles
  float sh = terrainShadow(vW, vec3(0.0, 1.0, 0.0)) * dk.x;
  float ndl = max(dot(n, uSunDir), 0.0);
  // under a deck: sunlight bounced off the sunlit road / walls beyond keeps the shade from going black (no hard dark wedge)
  vec3 col = base * (uSunCol * LSUN * (ndl * sh + 0.32 * max(uSunDir.y, 0.0) * (1.0 - dk.x) * dk.y) + uAmbient * LSKY * (0.62 + 0.38 * max(n.y, 0.0)) * dk.y);   // [light] LSUN / LSKY palette
  if (paved) {
    vec3 V = normalize(uCamPos - vW);
    float spec = pow(max(dot(reflect(-uSunDir, n), V), 0.0), 12.0);
    col += uSunCol * spec * sh * 0.05;
    col += sheen(n, V, 0.3, 0.2, sh) * dk.y;   // [light] asphalt / paving: grazing sky sheen, broad sun glint toward the sun
  }
  col = aerial(col, vW, uCamPos);
#ifdef SOFT
  // [roads r6] soft trail: opacity breaks up along the way (worn / grassed-over patches), the edge is ragged and fades over
  // the outer ~half of the drawn width; areas (lots, gravel squares: no strip frame) get a soft uniform cover
  float brk = fbmF(wp2 + 17.0, 2.2, mpp), rag = fbmF(wp2 * 2.6 + 5.0, 0.6, mpp);
  float a = 0.82 * (0.55 + 0.6 * brk);   // worn, partly grassed over
  if (vHw > 0.0) a *= 1.0 - smoothstep(0.2, 1.0, abs(vV) + 0.18 * (rag - 0.5));   // soft, fine-grained fringe (no torn-paper edge)
#ifdef TRAMPLE
  a = mix(a, max(a, 0.9 * rut), tpl);                                       // the trodden line itself is bare
  if (trk > 0.5) a *= 1.0 - 0.75 * tpl * (1.0 - smoothstep(0.12, 0.26, abs(vV)));   // grassy crown between the ruts
#endif
  a = clamp(a, 0.0, 1.0);
  if (a < 0.01) discard;
  gl_FragColor = vec4(col, a);
#else
  gl_FragColor = vec4(col, 1.0);
#endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// [memory] what only the graphics chip reads goes from the page's memory once it is there: over Zurich the copies took 0.4 GB
const ZERO = { aExt: [0, 0, 0, 0], aPhoto: [0, 0] };   // for meshes without these attributes
const once = (a) => { a.onUpload(function () { this.array = null; }); return a; };
const HF_N = Uint16Array.from({ length: 256 }, (_, i) => THREE.DataUtils.toHalfFloat((i > 127 ? i - 256 : i) / 127)), HF_W = Uint16Array.from({ length: 128 }, (_, i) => THREE.DataUtils.toHalfFloat(i * 0.1));
function parse(buf) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x31525753) throw new Error('not SWR1');
  const ver = dv.getUint32(4, true), small = (ver & 0x10000) !== 0;
  let o = 8;
  const E = dv.getInt32(o, true), N = dv.getInt32(o + 4, true), zbase = dv.getFloat32(o + 8, true), zstep = dv.getFloat32(o + 12, true);
  const nv = dv.getUint32(o + 16, true), ni = dv.getUint32(o + 20, true), nf = dv.getUint32(o + 24, true); o += 28;
  const lod = [dv.getUint32(o, true), dv.getUint32(o + 4, true), dv.getUint32(o + 8, true)]; o += 12;
  const G = (ver & 0x20000) ? 33 : 9;
  const grid = new Float32Array(buf.slice(o, o + G * G * 4)); o += G * G * 4;
  const VS = (ver & 0x40000) ? 14 : 12;
  const vb = o; o += nv * VS;
  const idx = small ? new Uint16Array(buf.slice(o, o + ni * 2)) : new Uint32Array(buf.slice(o, o + ni * 4)); o += ni * (small ? 2 : 4);
  const pos = new Float32Array(nv * 3), ext = new Uint16Array(nv * 4), u = new Float32Array(nv), pal = new Float32Array(nv), lx = new Float32Array(nv), ly = new Float32Array(nv), lift = new Float32Array(nv), vfl = new Uint8Array(nv);
  for (let i = 0; i < nv; i++) {
    const b = vb + i * VS;
    const x = dv.getUint16(b, true) / 10, y = dv.getUint16(b + 2, true) / 10, z = zbase + dv.getUint16(b + 4, true) * zstep;
    pos[3 * i] = x; pos[3 * i + 1] = z; pos[3 * i + 2] = -y; lx[i] = x; ly[i] = y;
    const pb = dv.getUint8(b + 6); pal[i] = pb & 63; vfl[i] = pb >> 6; const hw = dv.getUint8(b + 7);   // flags: 1 rigid (underpass opening), 2 structure (bridges)
    ext[4 * i] = HF_N[dv.getUint8(b + 8)]; ext[4 * i + 1] = HF_N[dv.getUint8(b + 9)]; ext[4 * i + 2] = HF_W[hw & 127]; ext[4 * i + 3] = hw & 128 ? 0xbc00 : 0x3c00;   // half floats
    u[i] = dv.getUint16(b + 10, true) / 100;
    lift[i] = VS === 14 ? dv.getInt16(b + 12, true) / 100 : 0;
  }
  const furn = [];
  for (let i = 0; i < nf; i++) {
    const b = o + i * 10;
    furn.push({ kind: dv.getUint8(b), variant: dv.getUint8(b + 1), lx: dv.getUint16(b + 2, true) / 10, ly: dv.getUint16(b + 4, true) / 10,
      h: zbase + dv.getUint16(b + 6, true) * zstep, yaw: dv.getUint8(b + 8) / 256 * Math.PI * 2, extra: dv.getUint8(b + 9) });
  }
  return { E, N, G, grid, nv, pos, ext, u, pal, idx, lod, furn, lx, ly, lift, vfl };
}

// the same as three's computeVertexNormals, straight on the arrays
function normalsOf(P, I) {
  const N = new Float32Array(P.length);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ux = P[c] - P[b], uy = P[c + 1] - P[b + 1], uz = P[c + 2] - P[b + 2], vx = P[a] - P[b], vy = P[a + 1] - P[b + 1], vz = P[a + 2] - P[b + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    N[a] += x; N[a + 1] += y; N[a + 2] += z; N[b] += x; N[b + 1] += y; N[b + 2] += z; N[c] += x; N[c + 1] += y; N[c + 2] += z;
  }
  for (let i = 0; i < N.length; i += 3) { const l = 1 / (Math.sqrt(N[i] * N[i] + N[i + 1] * N[i + 1] + N[i + 2] * N[i + 2]) || 1); N[i] *= l; N[i + 1] *= l; N[i + 2] *= l; }
  return N;
}

// point-in-triangle over a terrain node, accelerated by a 16x16 bucket grid cached on the node
function bucketHeight(n, x, z) {
  if (!n.qm) return null;               // tile freed while a street square was still being fitted
  let B = n._rb;
  if (!B) {
    const P = n.qm.pos, I = n.qm.idx; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < n.qm.n; i++) { const px = P[3 * i], pz = P[3 * i + 2]; if (px < x0) x0 = px; if (px > x1) x1 = px; if (pz < z0) z0 = pz; if (pz > z1) z1 = pz; }
    const K = Math.min(96, Math.max(16, Math.round(Math.sqrt(I.length / 6)))), gx = K / (x1 - x0 + 1e-3), gz = K / (z1 - z0 + 1e-3), S = new Uint32Array(K * K + 1); let L = null;
    const fill = (put) => {   /* [perf] one list and where each cell starts in it, not up to 9216 small arrays */
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      const i0 = Math.max(0, Math.floor((Math.min(P[a], P[b], P[c]) - x0) * gx)), i1 = Math.min(K - 1, Math.floor((Math.max(P[a], P[b], P[c]) - x0) * gx));
      const j0 = Math.max(0, Math.floor((Math.min(P[a + 2], P[b + 2], P[c + 2]) - z0) * gz)), j1 = Math.min(K - 1, Math.floor((Math.max(P[a + 2], P[b + 2], P[c + 2]) - z0) * gz));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) put(j * K + i, t);
    } };
    fill((k) => { S[k + 1]++; }); for (let k = 0; k < K * K; k++) S[k + 1] += S[k]; L = new Uint32Array(S[K * K]); const at = S.slice(0, K * K); fill((k, t) => { L[at[k]++] = t; });
    B = n._rb = { x0, z0, gx, gz, K, S, L };
  }
  const i = Math.floor((x - B.x0) * B.gx), j = Math.floor((z - B.z0) * B.gz);
  if (i < 0 || j < 0 || i >= B.K || j >= B.K) return null;
  const P = n.qm.pos, I = n.qm.idx, S = B.S, L = B.L, k = j * B.K + i;
  for (let q = S[k], e = S[k + 1]; q < e; q++) {
    const t = L[q], a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const x0 = P[a], z0 = P[a + 2], x1 = P[b], z1 = P[b + 2], x2 = P[c], z2 = P[c + 2];
    const det = (z1 - z2) * (x0 - x2) + (x2 - x1) * (z0 - z2);
    if (det === 0) continue;
    const l0 = ((z1 - z2) * (x - x2) + (x2 - x1) * (z - z2)) / det, l1 = ((z2 - z0) * (x - x2) + (x0 - x2) * (z - z2)) / det, l2 = 1 - l0 - l1;
    if (l0 >= -1e-6 && l1 >= -1e-6 && l2 >= -1e-6) return l0 * P[a + 1] + l1 * P[b + 1] + l2 * P[c + 1];
  }
  return null;
}

// berm ground: a 1x1 land-cover texel of class HAY (landcover.js C.HAY = 1, seed 90) and a 1x1 meadow colour hint
let _bermTex = null;
function BERM_U() {
  if (!_bermTex) {
    const lc = new THREE.DataTexture(new Uint8Array([1, 90, 0, 255]), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType); lc.needsUpdate = true;
    const hint = new THREE.DataTexture(new Uint8Array([112, 126, 64, 255]), 1, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
    hint.colorSpace = THREE.SRGBColorSpace; hint.needsUpdate = true;
    _bermTex = { lc, hint };
  }
  // [roads r5, backlog YELLOW] the berm keeps the terrain node's own land cover and colour hint (uv / uvM fitted), so the
  // hole boxes no longer show as a differently green, stair-stepped patch; ?bermlc=1 = the old forced hay meadow
  if (!BERMLC) return { uNoRock: { value: 1 } };
  return { lc: { value: _bermTex.lc }, hasLC: { value: 1 }, uLcSize: { value: new THREE.Vector2(1, 1) },
    map: { value: _bermTex.hint }, uHintRect: { value: new THREE.Vector4(0, 0, 1, 1) }, uNoRock: { value: 1 } };
}
// affine least-squares fit uv(x, z), uvM(x, z) over a terrain node's vertices (node-local x/z), cached on the node
function uvFit(n) {
  if (n._uvfit) return n._uvfit;
  const g = n.mesh.geometry, P = g.attributes.position.array, UV = g.attributes.uv.array, UM = g.attributes.uvM ? g.attributes.uvM.array : null, N = P.length / 3;
  const A = [0, 0, 0, 0, 0, 0, 0, 0, 0], bu = [0, 0, 0], bv = [0, 0, 0], bmu = [0, 0, 0], bmv = [0, 0, 0];
  for (let i = 0; i < N; i++) {
    const r = [P[3 * i], P[3 * i + 2], 1];
    for (let a = 0; a < 3; a++) {
      for (let b = 0; b < 3; b++) A[3 * a + b] += r[a] * r[b];
      bu[a] += r[a] * UV[2 * i]; bv[a] += r[a] * UV[2 * i + 1];
      if (UM) { bmu[a] += r[a] * UM[2 * i]; bmv[a] += r[a] * UM[2 * i + 1]; }
    }
  }
  const M = new THREE.Matrix3().set(A[0], A[1], A[2], A[3], A[4], A[5], A[6], A[7], A[8]).invert();
  const sol = (b) => new THREE.Vector3(...b).applyMatrix3(M).toArray();
  n._uvfit = { u: sol(bu), v: sol(bv), mu: sol(bmu), mv: sol(bmv) };
  return n._uvfit;
}
export class Roads {
  constructor(scene, terrain, opts = {}) {
    this.terrain = terrain; this.group = new THREE.Group(); this.group.name = 'roads'; scene.add(this.group);
    const pal = [], pat = [];
    for (let i = 0; i < 48; i++) {
      const p = PAL[i] || PAL[0], c = new THREE.Color(p[0]);   // three converts sRGB hex to linear already (ColorManagement)
      pal.push(new THREE.Vector4(c.r, c.g, c.b, p[1])); pat.push(p[2]);
    }
    const pmix = []; for (let i = 0; i < 48; i++) pmix.push(PHOTO.has(i) ? (i === 12 ? 0.6 : 0.92) : 0);
    // true half widths of the never-widened thin strips (tools/roads_tile.py): they stay >= 1 px and fade by coverage
    // (a negative entry hides a palette: unused now that there is no aerial photo to show paths and parking)
    const HW0 = { 10: 0.08, 11: 0.08, 13: 0.045, 18: 0.07, 20: 0.2, 23: 0.06, 25: 0.06, 42: 0.09 };
    const hw0 = []; for (let i = 0; i < 48; i++) hw0.push(HW0[i] || 0);
    if (TBERM) hw0[43] = -1;   // underpass berm: drawn with the terrain's own material instead (buildBerm)
    const dk = [], dkb = []; for (let i = 0; i < 16; i++) { dk.push(new THREE.Vector4()); dkb.push(new THREE.Vector4()); }
    this.uniforms = { ...U, uPal: { value: pal }, uPat: { value: pat }, uPx: { value: 0.0006 }, uPull: { value: 1 }, uPhotoMix: { value: pmix }, uHw0: { value: hw0 }, uPhoto: { value: null }, uPhotoOn: { value: 0 },
      uDk: { value: dk }, uDkB: { value: dkb }, uDkN: { value: 0 } };
    this.photo = opts.photo === true;   // Alain: no aerial photo on screen; generated materials only (photo kept as an option)
    this.base = opts.base || BASE;
    this.mat = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, extensions: { derivatives: true } });
    this.furniture = new StreetFurniture(scene);
    // [roads r5] runtime text signs: font + street-name styles, loaded once; per tile a TileSigns (atlas + merged mesh)
    this.signFont = null; this.nameStyles = {};
    if (!/[?&]nokit\b/.test(location.search)) {
      this.furniture.noStopBoards = true;
      SignFont.load(KITBASE + 'font/FiraSansCondensed-SemiBold.ttf').then((f) => { this.signFont = f; this.furnDirty = true; }).catch((e) => { console.warn('sign font', e); this.furniture.noStopBoards = false; });
      fetch(KITBASE + 'name_styles.json').then((r) => r.json()).then((j) => { this.nameStyles = j.styles || {}; }).catch(() => {});
    }
    this.tiles = new Map();          // id -> { state, mesh, data, corr, cver, d }
    // list: terrain holes (underpass boxes); corr: keep-clear corridors (rail beds, through roads) for trees / meadow objects
    // only, in a 50 m hash (not read by the terrain)
    this.holes = { list: [], version: 0, corr: new Map(), test(x, z) {
      for (const h of this.list) { const dx = x - h.x, dz = z - h.z, a = dx * h.c + dz * h.s, b = -dx * h.s + dz * h.c; if (Math.abs(a) <= h.hl && Math.abs(b) <= h.hw) return true; }
      const cell = this.corr.get(`${Math.floor(x / 50)},${Math.floor(z / 50)}`);
      if (cell) for (const g of cell) {
        const vx = g[2] - g[0], vz = g[3] - g[1], L2 = vx * vx + vz * vz || 1, t = Math.max(0, Math.min(1, ((x - g[0]) * vx + (z - g[1]) * vz) / L2));
        const ex = x - g[0] - vx * t, ez = z - g[1] - vz * t; if (ex * ex + ez * ez <= g[4] * g[4]) return true;
      }
      return false; } };
    window.roadHoles = this.holes;
    this.index = null; this.inflight = 0; this.t = 0; this.furnDirty = false; this.furnKey = '';
    this.radius = opts.radius || 0; this.on = true; this.furnRadius = opts.furnRadius || 1400;
    this.stats = { tiles: 0, tris: 0, furn: 0 };
    this.index = null; coverReady.then(() => { this.index = new Map(); });   // tile id -> { id, E, N }, filled as they come near
  }

  // [roads r6] also busy while a near tile still waits for its re-drape (shots were taken on roads fitted to a coarser terrain)
  get busy() { if (!this.index || this.inflight > 0 || this.photoInflight > 0 || this.brPend > 0) return true; for (const t of this.tiles.values()) if (t.d < 1500 && t.fitJob) return true; return !!this.sigDue && this.tiles.size > 0; }

  // Underpass cuts: the swisstopo terrain mesh fills a short underpass at track level. roads_tile.py exports oriented
  // boxes over each cut (between its walls); they are published as roads.holes / window.roadHoles for the ground layers:
  // terrain must discard inside them and meadow / forest must not place anything there.
  //   holes.list: [{x, z, c, s, hl, hw}] world x/z of the centre, unit axis (c, s) in x/z, half length / half width (m)
  //   holes.version: bumps on every change;  holes.test(x, z): true inside any box
  buildCut(s) {
    if (!s.mesh || !s.lids || s.holeSet) return;
    s.holeSet = [];
    for (const L of s.lids) for (const [x, y, a, hl, hw] of L.holes || []) {
      // clip heightfield (roads_tile.py): the authored ground over the box; the terrain cuts only what rises above it.
      // h: absolute heights (cm ints from base b), row-major along a then across; world y = h + yo, set once the tile is fitted
      const K = L.clip ? { nA: L.clip.n[0], nB: L.clip.n[1], gA: L.clip.g[0], gB: L.clip.g[1], h: Float32Array.from(L.clip.h, (v) => L.clip.b + v / 100), yo: undefined } : null;
      s.holeSet.push({ x: s.data.E - E0 + x, z: -(s.data.N - N0 + y), c: Math.cos(a), s: -Math.sin(a), hl, hw, clip: K });
    }
    this.clipOffset(s);
    if (s.holeSet.length || (s.keep && s.keep.length)) this.publishHoles();
  }
  // the 16 deck boxes nearest the camera -> uDk / uDkB (world x/z, axis, half sizes, soffit / top as drawn: + corrMed)
  pickDecks(camera) {
    const cx = camera.position.x, cz = camera.position.z, all = [];
    for (const s of this.tiles.values()) {
      if (s.state !== 2 || !s.decks || !s.decks.length) continue;
      const ox = s.data.E - E0, oz = -(s.data.N - N0), o = s.corrMed || 0;
      for (const [x, y, a, hl, hw, zb, zt] of s.decks) {
        const wx = ox + x, wz = oz - y;
        all.push([Math.hypot(wx - cx, wz - cz), wx, wz, Math.cos(a), -Math.sin(a), hl, hw, zb + o, zt + o]);
      }
    }
    all.sort((p, q) => p[0] - q[0]);
    const n = Math.min(16, all.length), A = this.uniforms.uDk.value, B = this.uniforms.uDkB.value;
    for (let i = 0; i < n; i++) { const d = all[i]; A[i].set(d[1], d[2], d[3], d[4]); B[i].set(d[5], d[6], d[7], d[8]); }
    this.uniforms.uDkN.value = n;
  }

  // Berm (palette 43, the retained ground behind underpass walls inside a terrain hole) drawn with the material of the
  // terrain tile under it, so it is lit and coloured exactly like the surrounding ground. uv / uvM come from an affine fit
  // of that tile's own vertices (quantized-mesh uv are linear in x/z within a tile); the hole discard is off for it, and so
  // is the 2 m relief, which still describes the cut face there; land cover is forced to managed meadow (hay) and the
  // colour hint to a sunlit-meadow constant, so an underpass embankment is grassed like Swiss ones are.
  // [perf] in small steps (up to 50 ms in one go over Zurich); the old slopes stay until the new ones are complete
  * buildBerm(s, cov) {
    const made = [], swap = () => { if (s.berm) for (const m of s.berm) { s.mesh.remove(m); m.userData.of?.guests?.delete(m); m.geometry.dispose(); m.material.dispose(); } s.berm = null; };
    const d = s.data, I = d.idx, P = s.mesh.geometry.attributes.position.array, ox = d.E - E0, oz = -(d.N - N0);
    const cand = this.tileCand(s, cov).filter((n) => n.mesh && n.mesh.material && n.mesh.material.uniforms && n.mesh.geometry.attributes.uv);
    if (!cand.length) { swap(); return; }
    let step = 0; const groups = new Map();
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t], b = I[t + 1], c = I[t + 2];
      if (d.pal[a] !== 43 || d.pal[b] !== 43 || d.pal[c] !== 43) continue;
      if (++step % 40 === 0) yield;
      const wx = ox + (P[3 * a] + P[3 * b] + P[3 * c]) / 3, wz = oz + (P[3 * a + 2] + P[3 * b + 2] + P[3 * c + 2]) / 3;
      const inBox = (q) => wx >= q.box.min.x && wx <= q.box.max.x && wz >= q.box.min.z && wz <= q.box.max.z;
      // a node that holds the point, else any whose box does (a cut slope reaching past the finest node), never dropped:
      // a dropped berm triangle leaves the ground hole open (sky)
      const n = cand.find((q) => inBox(q) && bucketHeight(q, wx - q.cx, wz - q.cz) != null) || cand.find(inBox) || cand[0];
      if (!groups.has(n)) groups.set(n, []);
      // wind every triangle counter-clockwise seen from above: the terrain shader reads the vertex normal as is, and a
      // downward normal (the mirrored side of the cut) made it a rock overhang
      const ux = P[3 * b] - P[3 * a], uz = P[3 * b + 2] - P[3 * a + 2], vx = P[3 * c] - P[3 * a], vz = P[3 * c + 2] - P[3 * a + 2];
      if (uz * vx - ux * vz < 0) groups.get(n).push(a, c, b); else groups.get(n).push(a, b, c);
    }
    for (const [n, tri] of groups) {
      yield; if (!n.qm || !n.mesh) continue;   // gone meanwhile: the ground has changed, so the square is fitted again anyway
      const F = uvFit(n), g0 = n.mesh.geometry, hasM = !!g0.attributes.uvM, nv = tri.length;
      const pos = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), uvM = new Float32Array(nv * 2), curv = new Float32Array(nv);
      for (let k = 0; k < nv; k++) {
        if (k % 120 === 119) yield;
        const v = tri[k], x = ox + P[3 * v] - n.cx, z = oz + P[3 * v + 2] - n.cz;
        // [roads r4] where the authored ground is within ~0.6 m of the drawn terrain (outside the real cut) the berm takes
        // the drawn height, blended, so its edge meets the terrain without a step or a sky slit
        let y = P[3 * v + 1];
        const hd = bucketHeight(n, x, z);
        if (hd != null) { const e = Math.abs(hd - y), w = Math.min(1, Math.max(0, (e - 0.25) / 0.45)); y = hd + (y - hd) * (w * w * (3 - 2 * w)); }
        pos[3 * k] = x; pos[3 * k + 1] = y; pos[3 * k + 2] = z;
        uv[2 * k] = F.u[0] * x + F.u[1] * z + F.u[2]; uv[2 * k + 1] = F.v[0] * x + F.v[1] * z + F.v[2];
        if (hasM) { uvM[2 * k] = F.mu[0] * x + F.mu[1] * z + F.mu[2]; uvM[2 * k + 1] = F.mv[0] * x + F.mv[1] * z + F.mv[2]; }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.setAttribute('uvM', new THREE.BufferAttribute(uvM, 2)); g.setAttribute('curv', new THREE.BufferAttribute(curv, 1));
      g.computeVertexNormals();
      const nm = n.mesh?.material; if (!nm) { g.dispose(); continue; }
      const mat = new THREE.ShaderMaterial({ uniforms: { ...nm.uniforms, uHoleN: { value: 0 }, hasRelief: { value: 0 }, hasMask: { value: 0 }, ...BERM_U() }, vertexShader: nm.vertexShader, fragmentShader: nm.fragmentShader,
        defines: { ...(nm.defines || {}) }, glslVersion: nm.glslVersion, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
      const m = new THREE.Mesh(g, mat); m.userData.of = n;
      // node-local positions: undo the road tile's own offset, apply the terrain node's
      m.position.set(n.cx - s.mesh.position.x, s.mesh.position.y ? -s.mesh.position.y : 0, n.cz - s.mesh.position.z); m.updateMatrix(); m.matrixAutoUpdate = false;
      m.receiveShadow = true; m.renderOrder = 1;
      made.push([m, n]);
    }
    swap(); s.berm = []; for (const [m, n] of made) { if (!n.mesh) { m.geometry.dispose(); m.material.dispose(); continue; } s.mesh.add(m); s.berm.push(m); (n.guests ||= new Set()).add(m); }   /* they share its textures: hidden when the ground tile goes (terrain.js evictNode), drawn anew with the next one */
  }

  // bridges (s-file 'bridges', BRIDGES.md archetypes): parts built by bridgekit.js as children of the tile mesh, in its frame,
  // placed rigidly like the deck running surfaces (absolute height + the tile's median terrain offset)
  buildBridges(s) {
    if (!s.mesh || !s.bridges || !s.bridges.length || s.br) return;
    if (!this.brMat) this.brMat = new THREE.ShaderMaterial({ uniforms: { ...this.uniforms, uPhoto: { value: null }, uPhotoOn: { value: 0 }, uAOOn: { value: 1 } }, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide }); this.brMat.defaultAttributeValues = ZERO;
    if (this.kitState === undefined) {   // Blender bridge kit (data/kit/bridges); placeholders until (or if never) loaded
      this.kitState = 0;
      if (!/[?&]nokit\b/.test(location.search)) loadBridgeKit(new URL('./data/kit/bridges/', import.meta.url).href).then(() => { this.kitState = 1; this.rebuildBridges(); }).catch(() => { this.kitState = -1; });
    }
    const old = s.brOld; s.br = []; s.brFine = []; s.brOld = null;
    const mine = s.br, gone = () => this.tiles.get(s.t.id) !== s || s.br !== mine, self = this;
    const work = function* () {
      for (const b of s.bridges) {
        const q = b.p?.[0]?.pts?.[0]; if (q && ownBridge(s.data.E + q[0], s.data.N + q[1])) continue;   // a landmark stands here
        const { geo, fine } = yield* bridgeSteps(b.a, b, 0);
        for (const [g, list] of [[geo, null], [fine, s.brFine]]) {
          if (!g) continue;
          const m = new THREE.Mesh(g, self.brMat); m.position.y = s.corrMed || 0; m.matrixAutoUpdate = false; m.updateMatrix();
          m.renderOrder = 2; if (!old) s.mesh.add(m); mine.push(m); if (list) list.push(m);
        }
        yield;
      }
    }();
    this.brPend = (this.brPend || 0) + 1;
    this.schedule(() => {
      const t0 = performance.now();
      for (;;) {
        if (gone()) { for (const m of mine) { s.mesh?.remove(m); m.geometry.dispose(); } if (old) for (const m of old) { s.mesh?.remove(m); m.geometry.dispose(); } this.brPend--; return false; }
        if (work.next().done) break;
        if (performance.now() - t0 > 1.5) return true;
      }
      if (old) { for (const m of old) { s.mesh.remove(m); m.geometry.dispose(); } for (const m of mine) { m.position.y = s.corrMed || 0; m.updateMatrix(); s.mesh.add(m); } }   // the finished ones replace the placeholders in one frame
      s.lodSet = -1; this.brPend--; return false;
    }, 5 - Math.min(4, s.d / 1000), 'bridges', { gone, at: () => 5 - Math.min(4, s.d / 1000), drop: () => { for (const m of mine.concat(old || [])) { s.mesh?.remove(m); m.geometry.dispose(); } this.brPend--; } });
  }

  rebuildBridges() {
    for (const s of this.tiles.values()) {
      if (!s.br) continue;
      s.brOld = s.br; s.br = null; s.brFine = null; this.buildBridges(s);
    }
  }

  clipOffset(s) {
    if (!s.holeSet || s.corrMed === undefined || !s.mesh) return;
    const yo = (s.corrMed || 0) + s.mesh.position.y; let ch = false;
    for (const h of s.holeSet) if (h.clip && h.clip.yo !== yo) { h.clip.yo = yo; ch = true; }
    if (ch) this.publishHoles();
  }

  publishHoles() { this.holesDue = true; }   // [perf] once per frame, however many squares arrived
  publishNow() {
    this.holesDue = false;
    // [perf] the corridors of a square are entered once and taken out when it goes: all squares anew took 10-20 ms for every one that arrived
    const list = [], corr = this.corrM ||= new Map(), on = this.corrOn ||= new Map();
    const cells = (g, f) => {
      const hw = g[4], cx0 = Math.floor((Math.min(g[0], g[2]) - hw) / 50), cx1 = Math.floor((Math.max(g[0], g[2]) + hw) / 50);
      const cz0 = Math.floor((Math.min(g[1], g[3]) - hw) / 50), cz1 = Math.floor((Math.max(g[1], g[3]) + hw) / 50);
      for (let a = cx0; a <= cx1; a++) for (let b = cz0; b <= cz1; b++) f(`${a},${b}`);
    };
    for (const [t, o] of on) if (t.state !== 2 || !t.data || t.keep !== o.keep || this.tiles.get(t.t.id) !== t) { for (const g of o.L) cells(g, (k) => { const c = corr.get(k), i = c ? c.indexOf(g) : -1; if (i >= 0) c.splice(i, 1); if (c && !c.length) corr.delete(k); }); on.delete(t); }
    for (const t of this.tiles.values()) {
      if (t.state !== 2) continue;
      if (t.holeSet) list.push(...t.holeSet);
      if (t.keep && t.keep.length && t.data && !on.has(t)) {
        const ox = t.data.E - E0, oz = -(t.data.N - N0), L = []; on.set(t, { keep: t.keep, L });
        for (const [x0, y0, x1, y1, hw] of t.keep) {
          const g = [ox + x0, oz - y0, ox + x1, oz - y1, hw]; L.push(g);
          cells(g, (k) => { const c = corr.get(k); if (c) c.push(g); else corr.set(k, [g]); });
        }
      }
    }
    const H = this.holes;
    H.list = list; H.corr = corr; H.version++;
    window.roadHoles = H;
  }

  update(camera, agl = 300) {
    if (TRAMPLE) this.trampleUpdate(camera);   // [trample]
    if (this.holesDue) this.publishNow();
    if (!this.index) return;
    const now = performance.now();
    const cE = camera.position.x + E0, cN = N0 - camera.position.z;
    const R = this.radius || Math.min(5200, Math.max(2200, 1600 + agl * 1.6));
    if (now - this.t > 400) {
      this.t = now;
      const want = [];
      for (let e = Math.floor((cE - R) / 1000); e <= (cE + R) / 1000; e++) for (let n = Math.floor((cN - R) / 1000); n <= (cN + R) / 1000; n++) {
        if (!covered(e, n, HAS.roads) || (this.only && !this.only(e * 1000 + 500, n * 1000 + 500))) continue; const id = `${e}-${n}`; let t = this.index.get(id); if (!t) this.index.set(id, t = { id, E: e * 1000, N: n * 1000 });
        const d = Math.hypot(Math.max(0, Math.abs(t.E + 500 - cE) - 500), Math.max(0, Math.abs(t.N + 500 - cN) - 500));   // to the tile's nearest edge
        if (d < R) want.push([d, t]);
      }
      want.sort((a, b) => a[0] - b[0]);
      const keep = new Set(want.map((w) => w[1].id));
      for (const [d, t] of want) {
        let s = this.tiles.get(t.id);
        if (!s) { s = { state: 0, t, d }; this.tiles.set(t.id, s); }
        s.d = d;
        if (s.state === 0 && this.inflight < 4) this.load(s);
        if (s.mesh && this.photo && !s.photoBusy && s.photoTex) {   // photo LOD: 0.4 m/px (z18) for the nearest tiles, 0.8 m/px to 2.6 km
          const z = this.photoZoom(d, s.photoZ);
          if (z !== s.photoZ) { s.photoZ = z; this.loadPhoto(s, s.mesh.material, s.data, this.photoUV(s.data, z)); }   // uv swapped with the texture
        }
        if (s.mesh) {
          const lod = d < 700 ? 2 : d < 2200 ? 1 : 0;
          if (s.lodSet !== lod) {
            s.mesh.geometry.setDrawRange(0, (s.data.lodK || s.data.lod)[lod]); s.lodSet = lod;
            if (s.soft) s.soft.geometry.setDrawRange(0, s.softLod[lod]);
          }
          if (s.brFine) for (const m of s.brFine) m.visible = d < 600;
        }
      }
      for (const [id, s] of this.tiles) if (!keep.has(id) && (s.d = Math.hypot(Math.max(0, Math.abs(s.t.E + 500 - cE) - 500), Math.max(0, Math.abs(s.t.N + 500 - cN) - 500))) > R + 700) this.drop(id, s);
      this.pickDecks(camera);
      // furniture set = tiles within furnRadius
      const fk = want.filter(([d]) => d < this.furnRadius).map(([, t]) => t.id).filter((id) => this.tiles.get(id)?.state === 2).join(',');
      if (fk !== this.furnKey) { this.furnKey = fk; this.furnDirty = true; }
      // [roads r6] where road tiles are loaded the terrain leaves tracks / trails near the camera to the soft overlay
      { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
        for (const s of this.tiles.values()) if (s.state === 2 && s.fitted && this.on) { const ox = s.t.E - E0, oz = -(s.t.N - N0); x0 = Math.min(x0, ox); x1 = Math.max(x1, ox + 1000); z0 = Math.min(z0, oz - 1000); z1 = Math.max(z1, oz); }
        window.roadTrailBox = SOFTPATH && x1 > x0 ? [x0, z0, x1, z1] : [0, 0, 0, 0]; }
    }
    // Nothing here depends on the view direction (Alain: frame rate drops while turning). Re-drape a tile only when the
    // terrain nodes under it change: the view-independent cover (drawn + out-of-view ring, terrain.js picks the near cut
    // by distance alone), checked on the 400 ms tick; the work runs sliced in the shared scheduler (window.sched).
    if (this.sigDue || this.terrain.version !== this.sigVer) {
      if (!(now - this.sigT < 400)) {
        this.sigT = now; this.sigVer = this.terrain.version; this.sigDue = false;
        const turning = !!(window.sched && window.sched.turning), cov = this.coverNodes();
        for (const s of this.tiles.values()) {
          if (s.state !== 2) continue;
          // [roads r6, "roads clip through the ground when flying"] a fit in flight was sampled on the old cover: check this
          // tile again on the next tick (before, the version change was consumed and the tile kept the stale drape)
          if (s.fitJob) { this.sigDue = true; continue; }
          if (turning && s.fitted && s.d > 900) { this.sigDue = true; continue; }   // far tiles wait until the turn ends
          // [perf] in flight the ground changes under a distant street several times a second: laid anew every 5 s there, at once when the camera rests
          if (s.fitted && s.d > 1500 && now - (s.fitT || 0) < 5000 && window.sched && !window.sched.still && !window.life?.hurry) { this.sigDue = true; continue; }
          const sig = this.tileSig(s, cov);
          if (sig !== s.sig) { s.fitT = now; this.queueFit(s, sig, cov); }
        }
      }
    }
    if (this.furnDirty && !this.furnJob) {
      this.furnDirty = false;
      const gen = this.furnGen();
      this.furnJob = this.schedule(() => {
        const t0 = performance.now();
        for (;;) { if (gen.next().done) { this.furnJob = null; return false; } if (performance.now() - t0 > 0.7) return true; }
      }, 1, 'roads-furniture');
    }
  }

  // run fn in the shared per-frame budget (scheduler.js) when present, else now
  schedule(fn, prio, name, o) {
    const S = window.sched;
    if (S && !S.off) return S.add(fn, prio, { name, ...o });
    while (fn() === true);
    return null;
  }
  // terrain nodes with geometry that cover the ground independently of the view direction
  coverNodes() {
    const T = this.terrain, f = T.frame;
    if (f !== undefined && this._covF === f) return this._cov;
    const out = [], seen = new Set();
    for (const list of [T.drawn, T.hmCover || []]) for (const m of list) {
      const n = m.userData && m.userData.node;
      if (n && n.qm && !seen.has(n)) { seen.add(n); out.push(n); }
    }
    this._cov = out; this._covF = f; return out;
  }
  tileCand(s, cov) {
    const d = s.data, ox = d.E - E0, oz = -(d.N - N0), cand = [];
    for (const n of cov) if (n.box.max.x >= ox && n.box.min.x <= ox + 1000 && n.box.max.z >= oz - 1000 && n.box.min.z <= oz) cand.push(n);
    cand.sort((p, q) => q.z - p.z);
    return cand;
  }
  tileSig(s, cov) {
    let sig = '';
    for (const n of this.tileCand(s, cov)) { if (n._rid === undefined) n._rid = (Roads._rid = (Roads._rid || 0) + 1); sig += n._rid + ','; }
    return sig;
  }
  queueFit(s, sig, cov) {
    const self = this, gen = (function* () {
      const v = yield* self.fitGen(s, self.tileCand(s, cov));
      if (s.br) for (const m of s.br) { m.position.y = s.corrMed || 0; m.updateMatrix(); }   // bridges ride with the rigid deck
      self.clipOffset(s);
      if (TBERM && s.lids && s.lids.length) { yield; yield* self.buildBerm(s, cov); }
      return v;
    })();
    s.fitJob = this.schedule(() => {
      const t0 = performance.now();
      for (;;) {
        const r = gen.next();
        if (r.done) {
          s.fitJob = null; s.sig = sig;
          if (r.value && s.d < this.furnRadius) this.furnDirty = true;
          return false;
        }
        if (performance.now() - t0 > (s.d < 2500 ? 1.8 : 0.7)) return true;   // near streets must not lie on the coarse ground for long
      }
    }, 5 - Math.min(4, s.d / 1000), 'roads-fit', { gone: () => this.tiles.get(s.t.id) !== s, at: () => 5 - Math.min(4, s.d / 1000), drop: () => { s.fitJob = null; } });
  }

  load(s) {
    s.state = 1; this.inflight++;
    OLDSET.then((old) => { const base = old.has(s.t.id) ? OLDBASE : this.base;
    mapFetch(base + 's/' + s.t.id + '.json').then((r) => (r.ok ? r.json() : [])).catch(() => []).then((j) => {   // bus stop names, underpass lids
      s.stops = Array.isArray(j) ? j : (j.stops || []); s.lids = Array.isArray(j) ? [] : (j.lids || []); s.decks = Array.isArray(j) ? [] : (j.decks || []);
      s.bridges = Array.isArray(j) ? [] : (j.bridges || []); s.keep = Array.isArray(j) ? [] : (j.corr || []); s.ts = Array.isArray(j) ? [] : (j.ts || []); s.pk = Array.isArray(j) ? [] : (j.pk || []); this.maskDirty = true;
      if (s.state === 2) { this.furnDirty = true; this.buildCut(s); this.buildBridges(s); }
    });
    mapFetch(base + 'r/' + s.t.id + '.bin').then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
      .then(async (buf) => {
        const turn = async () => { await window.sched?.gate(3); return s.state === 1; };   // [perf] a step at a time: a square of Zurich took 30 ms in one go
        if (!await turn()) return;
        const d = parse(buf); s.data = d; { const A = window.__fields; if (A) { await A.ready; A.trim(d, d.E - E0, -(d.N - N0)); } }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(d.pos, 3));
        g.setAttribute('aExt', once(new THREE.Float16BufferAttribute(d.ext, 4)));
        g.setAttribute('aU', once(new THREE.BufferAttribute(d.u, 1))); d.ext = d.u = null;
        g.setAttribute('aPal', new THREE.BufferAttribute(d.pal, 1));
        g.setIndex(new THREE.BufferAttribute(d.idx, 1));
        if (!await turn()) return;
        g.setAttribute('normal', once(new THREE.BufferAttribute(normalsOf(d.pos, d.idx), 3)));
        d.y0 = new Float32Array(d.pos.length / 3); for (let i = 0; i < d.y0.length; i++) d.y0[i] = d.pos[3 * i + 1];
        if (!await turn()) return;
        // [roads r6] unpaved triangles -> their own index (soft overlay); normals were computed on the full index above
        let soft = null;
        if (SOFTPATH) {
          const I = d.idx, keep = [], sft = [], kl = [0, 0, 0], sl = [0, 0, 0];
          for (let t = 0; t < I.length; t += 3) {
            const isS = SOFTPAL.has(d.pal[I[t]]) && SOFTPAL.has(d.pal[I[t + 1]]) && SOFTPAL.has(d.pal[I[t + 2]]);
            (isS ? sft : keep).push(I[t], I[t + 1], I[t + 2]);
            for (let k = 0; k < 3; k++) if (t < d.lod[k]) { if (isS) sl[k] += 3; else kl[k] += 3; }
          }
          if (sft.length) {
            const Ctor = d.idx.constructor;
            g.setIndex(once(new THREE.BufferAttribute(new Ctor(keep), 1)));
            const gs = new THREE.BufferGeometry();
            for (const k of Object.keys(g.attributes)) gs.setAttribute(k, g.attributes[k]);
            gs.setIndex(once(new THREE.BufferAttribute(new Ctor(sft), 1)));
            soft = { g: gs, lod: sl }; d.lodK = kl;
          }
        }
        if (!await turn()) return;
        // per-tile material sharing every uniform object except the photo
        // polygon offset on top of the per-layer pull: no z-fighting with the terrain at grazing angles
        const mat = new THREE.ShaderMaterial({ uniforms: { ...this.uniforms, uPhoto: { value: null }, uPhotoOn: { value: 0 } }, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide,
          polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
        mat.defaultAttributeValues = ZERO; const pz = this.photoZoom(s.d, 0);
        if (this.photo) g.setAttribute('aPhoto', new THREE.BufferAttribute(this.photoUV(d, pz), 2));   /* without photographs: not there = zero */
        const m = new THREE.Mesh(g, mat);
        s.photoZ = pz;
        if (soft) {   // child of the tile mesh: moves, hides and is re-draped with it (shared position attribute)
          const sm = new THREE.Mesh(soft.g, this.softMat());
          sm.renderOrder = 3; sm.frustumCulled = false; sm.matrixAutoUpdate = false; sm.name = 'softPaths';
          m.add(sm); s.soft = sm; s.softLod = soft.lod;
          if (TRAMPLE) { sm.visible = false; this.trampleAdd(s, soft.g, m, g); }   // [trample] worn into the terrain instead
        }
        if (this.photo) this.loadPhoto(s, mat, d);
        m.position.set(d.E - E0, 0, -(d.N - N0)); m.matrixAutoUpdate = false; m.updateMatrix(); m.frustumCulled = true;
        if (s.mask) s.mask.matrix.copy(m.matrix);
        if (TRAMPLE && !this.renderer) m.onBeforeRender = (r) => { this.renderer = r; };
        g.boundingSphere = new THREE.Sphere(new THREE.Vector3(500, d.grid[(d.G * d.G) >> 1], -500), 760 + (Math.max(...d.grid) - Math.min(...d.grid)));
        m.renderOrder = 2; m.visible = false;
        s.mesh = m; s.state = 2; this.buildCut(s); this.buildBridges(s); s.lodSet = -1; s.corr = new Float32Array(d.G * d.G); this.sigDue = true;   // drape it on the next tick
        this.group.add(m); this.stats.tiles++; this.stats.tris += d.idx.length / 3;
      })
      .catch(() => { s.state = 3; })
      .finally(() => { this.inflight--; });
    });
  }

  // [trample] the unpaved paths' profile, rendered top-down (max blend) into a 2048^2 mask over 300 m around the camera:
  // R = 1 - |across| (1 on the centre line), G = farm track. terrain.js samples it (window.trampleMask).
  trampleAdd(s, g, m, gAll) {
    if (!this.maskScene) {
      this.maskScene = new THREE.Scene();
      this.maskRT = new THREE.WebGLRenderTarget(2048, 2048, { depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
      this.maskCam = new THREE.OrthographicCamera(-150, 150, 150, -150, -20000, 20000); this.maskCam.up.set(0, 0, -1);
      this.maskMat = new THREE.ShaderMaterial({
        vertexShader: `attribute vec4 aExt; varying float vV, vT, vA; uniform float uSway;
float h1(vec2 p) { p = mod(p, 4096.0); vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n1(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + vec2(1, 1)), f.x), f.y); }
void main() { vec4 wp = modelMatrix * vec4(position, 1.0); float hw = aExt.z;
  if (hw > 0.0) { float ex = hw < 1.0 ? max(0.0, 0.45 - hw) : -0.2 * hw;   // trails >= 0.9 m, tracks 80 %
    if (uSway > 0.5) {   // less clinical: the worn line sways +-0.3..0.8 m about the OSM line (world-space noise, so ways meeting at a junction move together) and breathes in width
      // footpaths: strong sway + breathing width; wheel-rut tracks: nearly straight (+-0.15 m over ~40 m), constant gauge
      float tr = step(1.0, hw);
      float sw = tr > 0.5 ? (n1(wp.xz / 40.0) - 0.5) * 0.3 : (n1(wp.xz / 16.0) - 0.5) * 1.5 + (n1(wp.xz / 5.0 + 9.0) - 0.5) * 0.35;
      ex += (1.0 - tr) * max(hw, 0.45) * 0.55 * (n1(wp.xz / 7.0 + 3.0) - 0.5) * 2.0;
      vec2 side = aExt.xy * sign(aExt.w); wp.x += side.x * sw; wp.z -= side.y * sw; }
    wp.x += aExt.x * ex; wp.z -= aExt.y * ex; }
  vV = aExt.w; vT = step(1.0, hw); vA = step(hw, 0.0); gl_Position = projectionMatrix * viewMatrix * wp; }`,
        uniforms: { uSway: { value: PATHOPT === 6 ? 1 : 0 } },
        fragmentShader: `varying float vV, vT, vA; void main() { gl_FragColor = vec4(mix(1.0 - min(abs(vV), 1.0), 0.6, vA), vT * (1.0 - vA), 0.0, 0.0); }`,
        depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
      this.maskC = null; this.maskDirty = true;
    }
    const mk = new THREE.Mesh(g, this.maskMat); mk.matrixAutoUpdate = false; mk.frustumCulled = false; mk.matrix.copy(m.matrix);
    // A channel: 'an OSM way within ~4 m' (terrain.js drops its own land-cover path band there: no doubled path beside the swaying one)
    if (!this.maskWide) this.maskWide = new THREE.ShaderMaterial({ vertexShader: 'attribute vec4 aExt; void main() { vec4 wp = modelMatrix * vec4(position, 1.0); if (aExt.z > 0.0) { wp.x += aExt.x * 4.0; wp.z -= aExt.y * 4.0; } gl_Position = projectionMatrix * viewMatrix * wp; }',
      fragmentShader: 'void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); }', depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    const mw = new THREE.Mesh(g, this.maskWide); mw.matrixAutoUpdate = false; mw.frustumCulled = false; mk.add(mw);
    // [r8, Alain: no gravel bands beside village paths] paved ways (footways, sidewalks, roads) mark the 'OSM way within 4 m'
    // channel too, so the terrain drops its land-cover path band beside them as well
    if (gAll) { const ma = new THREE.Mesh(gAll, this.maskWide); ma.matrixAutoUpdate = false; ma.frustumCulled = false; mk.add(ma); }   // identity: follows mk
    this.maskScene.add(mk); s.mask = mk; this.maskDirty = true;
  }
  trampleUpdate(camera) {
    const r = this.renderer; if (!r || !this.maskScene) return;
    const cx = Math.round(camera.position.x / 25) * 25, cz = Math.round(camera.position.z / 25) * 25;
    const moved = !this.maskC || Math.hypot(cx - this.maskC[0], cz - this.maskC[1]) > 40;
    if (!moved && !this.maskDirty && !(this.maskT && performance.now() - this.maskT > 2000 && this.maskWait)) return;
    if (moved) this.maskC = [cx, cz];
    const [mx, mz] = this.maskC, C = this.maskCam;
    C.position.set(mx, 10000, mz); C.lookAt(mx, 0, mz); C.updateMatrixWorld();
    if (PATHOPT === 6) for (const s of this.tiles.values()) if (s.pk && s.pk.length && !s.pkM && s.state === 2) {   // dirt parking pads at dead-end farm tracks
      if (!this.pkMat) this.pkMat = new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vQ; void main() { vQ = uv * 2.0 - 1.0; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }',
        fragmentShader: 'varying vec2 vQ; float hq(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }'
          + ' float nq(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hq(i), hq(i + vec2(1, 0)), f.x), mix(hq(i + vec2(0, 1)), hq(i + vec2(1, 1)), f.x), f.y); }'
          + ' void main() { vec2 q = vQ * vec2(5.5, 4.0);'   // metres in the 11 x 8 m quad
          + ' float d = length(vQ * vec2(1.0, 1.2)) + 0.35 * (nq(q * 0.45) - 0.5) + 0.12 * (nq(q * 1.3 + 7.0) - 0.5);'   // irregular edge
          + ' float k = 1.0 - smoothstep(0.45, 0.95, d);'
          // one pair of soft wheel depressions (gauge 1.6 m) curving in from the track end and fading out: no stripe pattern
          + ' float yc = 0.5 * sin(q.x * 0.35 + 0.8) - 0.2, w = abs(abs(q.y - yc) - 0.8);'
          + ' float ty = (1.0 - smoothstep(0.12, 0.35, w)) * (1.0 - smoothstep(-1.0, 3.0, q.x)) * (0.6 + 0.4 * nq(q * 0.8));'
          + ' gl_FragColor = vec4(k * (0.62 + 0.3 * ty), 0.0, k, 1.0); }',
        depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
      const g = new THREE.PlaneGeometry(11, 8); g.rotateX(-Math.PI / 2);
      s.pkM = s.pk.map(([x, y, dx, dy]) => { const m = new THREE.Mesh(g, this.pkMat); m.position.set(s.t.E - E0 + x, 0, -(s.t.N - N0 + y)); m.rotation.y = Math.atan2(dy, dx); m.updateMatrix(); m.matrixAutoUpdate = false; m.frustumCulled = false; this.maskScene.add(m); return m; });   // pads: tile-local (roads_tile.track_pads)
    }
    for (const mk of this.maskScene.children) { mk.matrixWorld.copy(mk.matrix); for (const c of mk.children) c.matrixWorld.copy(mk.matrix); }
    const prev = r.getRenderTarget(), pc = new THREE.Color(); r.getClearColor(pc); const pa = r.getClearAlpha();
    r.setRenderTarget(this.maskRT); r.setClearColor(0x000000, 0); r.clear(true, false, false);
    r.render(this.maskScene, C);
    r.setRenderTarget(prev); r.setClearColor(pc, pa);
    this.maskDirty = false; this.maskT = performance.now(); this.maskWait = this.busy;   // re-render once more after loading settles
    window.trampleMask = { tex: this.maskRT.texture, x0: mx - 150, zTop: mz + 150, size: 300, mode: PATHOPT - 2 };
    this.maskSerial = (this.maskSerial || 0) + 1;
  }
  // [roads r6] one shared material for every tile's soft overlay (blended, no depth write, same uniforms as the roads)
  softMat() {
    if (!this._softMat) this._softMat = new THREE.ShaderMaterial({ uniforms: { ...this.uniforms, uPhoto: { value: null }, uPhotoOn: { value: 0 } }, vertexShader: VERT, fragmentShader: FRAG,
      defines: RIBDIRT ? { SOFT: 1, TRAMPLE: 1 } : { SOFT: 1 }, side: THREE.DoubleSide, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    this._softMat.defaultAttributeValues ||= ZERO; return this._softMat;
  }
  photoZoom(d, cur) {   // with hysteresis around the current zoom
    if (d < (cur === 18 ? 600 : 400)) return 18;    // d: to the tile's nearest edge (photo is off by default: no aerial photo on screen)
    return d < (cur === 15 ? 2200 : 2700) ? 17 : 15;
  }
  // mercator bbox of the tile, snapped to WMTS tiles at zoom z
  photoBox(d, z) {
    let x0 = 1, x1 = 0, y0 = 1, y1 = 0;
    for (const [e, n] of [[0, 0], [1000, 0], [0, 1000], [1000, 1000]]) {
      const g = lv95ToWgs(d.E + e, d.N + n), mx = mercX(g.lon), my = mercY(g.lat);
      x0 = Math.min(x0, mx); x1 = Math.max(x1, mx); y0 = Math.min(y0, my); y1 = Math.max(y1, my);
    }
    const k = 2 ** z, tx0 = Math.floor(x0 * k), tx1 = Math.floor(x1 * k), ty0 = Math.floor(y0 * k), ty1 = Math.floor(y1 * k);
    return { z, tx0, tx1, ty0, ty1, mx0: tx0 / k, mx1: (tx1 + 1) / k, my0: ty0 / k, my1: (ty1 + 1) / k };
  }
  photoUV(d, z) {
    const b = this.photoBox(d, z), uv = new Float32Array(d.nv * 2);   // uv over the mercator bbox (zoom-independent)
    d.pbox = b;
    for (let i = 0; i < d.nv; i++) {
      const g = lv95ToWgs(d.E + d.lx[i], d.N + d.ly[i]);
      uv[2 * i] = (mercX(g.lon) - b.mx0) / (b.mx1 - b.mx0); uv[2 * i + 1] = 1 - (mercY(g.lat) - b.my0) / (b.my1 - b.my0);
    }
    return uv;
  }
  loadPhoto(s, mat, d, uv = null) {
    const b = d.pbox, nx = b.tx1 - b.tx0 + 1, ny = b.ty1 - b.ty0 + 1, px = 256;
    const cv = document.createElement('canvas'); cv.width = nx * px; cv.height = ny * px;
    const ctx = cv.getContext('2d'); ctx.fillStyle = '#7f7d79'; ctx.fillRect(0, 0, cv.width, cv.height);
    const bz = b, z = b.z, tx0 = b.tx0, ty0 = b.ty0;
    const jobs = [];
    for (let ty = bz.ty0; ty <= bz.ty1; ty++) for (let tx = bz.tx0; tx <= bz.tx1; tx++) {
      jobs.push(new Promise((res) => {
        const im = new Image(); im.crossOrigin = 'anonymous';
        im.onload = () => { ctx.drawImage(im, (tx - tx0) * px, (ty - ty0) * px, px, px); res(); };
        im.onerror = () => res();
        im.src = WMTS(z, tx, ty);
      }));
    }
    this.photoInflight = (this.photoInflight || 0) + 1; s.photoBusy = true;
    Promise.all(jobs).then(() => {
      if (s.state !== 2) return;
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      if (s.photoTex) s.photoTex.dispose();
      if (uv) s.mesh.geometry.setAttribute('aPhoto', new THREE.BufferAttribute(uv, 2));
      mat.uniforms.uPhoto.value = tex; mat.uniforms.uPhotoOn.value = 1; s.photoTex = tex;
    }).finally(() => { this.photoInflight--; s.photoBusy = false; });
  }

  drop(id, s) {
    if (s.photoTex) s.photoTex.dispose();
    if (s.signs) { s.signs.dispose(); s.signs = null; }
    if (s.br) for (const m of s.br) m.geometry.dispose();
    if (s.mask) { this.maskScene.remove(s.mask); s.mask = null; this.maskDirty = true; }
    if (s.pkM) { for (const m of s.pkM) this.maskScene.remove(m); s.pkM = null; }
    if (s.soft) { s.soft.geometry.dispose(); s.soft = null; }
    if (s.mesh) { s.mesh.material.dispose(); this.group.remove(s.mesh); s.mesh.geometry.dispose(); this.stats.tiles--; this.stats.tris -= s.data.idx.length / 3; }
    s.state = 4; this.tiles.delete(id);
    if ((s.holeSet && s.holeSet.length) || (s.keep && s.keep.length)) this.publishHoles();
  }

  /** height of the rails (rail: true) or of the asphalt of a bridge as drawn at x, z, looking along ux, uz; the one next to yref, null where this
   *  tile draws none. For the trains and cars, which follow measured lines but must stand on what is seen */
  drawnAt(x, z, ux, uz, yref, rail) {
    const E = Math.floor((x + E0) / 1000), N = Math.floor((N0 - z) / 1000), s = this.tiles.get(`${E}-${N}`); if (!s || s.state !== 2 || !s.fitted) return null;
    const d = s.data, C = 12; if (!d.top) { const T = d.top = [new Map(), new Map(), new Map()], p = d.pal, l = d.lift, f = d.vfl; for (let v = 0; v < d.nv; v++) { const k = p[v] === 13 ? 1 : p[v] < 2 && f[v] !== 2 && Math.abs(l[v]) > .25 ? 0 : (p[v] < 9 || p[v] === 21 || p[v] === 22 || p[v] === 29) && f[v] !== 2 && l[v] > .25 ? 2 : -1; if (k < 0) continue; const q = Math.floor(d.lx[v] / C) * 128 + Math.floor(d.ly[v] / C), c = T[k].get(q); if (c) c.push(v); else T[k].set(q, [v]); } }
    const T = d.top[rail === 2 ? 2 : rail ? 1 : 0]; if (!T.size) return null; const a = s.mesh.geometry.attributes.position.array, X = x + E0 - d.E, Y = N0 - z - d.N, i = Math.floor(X / C), j = Math.floor(Y / C), side = rail === 2 ? 2.2 : rail ? 3.2 : 7, R = C * 1.4; let f = R, b = R, yf = 0, yb = 0;
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { const L = T.get((i + di) * 128 + j + dj); if (L) for (const v of L) {   // the nearest one ahead and behind, height in between
      const dx = d.lx[v] - X, dz = Y - d.ly[v], t = dx * ux + dz * uz; if (Math.abs(dx * uz - dz * ux) > side) continue; const y = a[3 * v + 1] + s.mesh.position.y, e = Math.abs(y - yref); if (e > 9) continue;
      if (t >= 0) { const w = t + e * .4; if (w < f) { f = w; yf = y; this._tf = t; } } else { const w = -t + e * .4; if (w < b) { b = w; yb = y; this._tb = -t; } } } }
    if (f >= R && b >= R) return null; if (f >= R) return this._tb < 3 ? yb : null; if (b >= R) return this._tf < 3 ? yf : null; return yb + (yf - yb) * this._tb / Math.max(1e-3, this._tb + this._tf);
  }
  // Re-drape the tile on the terrain mesh actually drawn (any LOD): sample it on the file's DTM lattice (31.25 m),
  // take (terrain - DTM) and add its bilinear interpolation to every vertex. Coarse far tiles are matched exactly at
  // the lattice; the fine near tiles differ from the DTM by centimetres. Re-run whenever the terrain version changes.
  *fitGen(s, cand) {
    const d = s.data, G = d.G, step = 1000 / (G - 1), ox = d.E - E0, oz = -(d.N - N0), corr = new Float32Array(G * G);
    // [perf] the ground tiles per 50 m cell of the square, in the same order: every point used to walk through all of them
    const CG = 20, CL = new Array(CG * CG), near = (x, z) => {
      const i = Math.min(CG - 1, Math.max(0, Math.floor((x - ox) / 50))), j = Math.min(CG - 1, Math.max(0, Math.floor((oz - z) / 50))), k = j * CG + i; if (CL[k]) return CL[k];
      const x0 = i ? ox + i * 50 : -1e9, x1 = i < CG - 1 ? ox + i * 50 + 50 : 1e9, z1 = j ? oz - j * 50 : 1e9, z0 = j < CG - 1 ? oz - j * 50 - 50 : -1e9;
      return (CL[k] = cand.filter((n) => n.box.max.x >= x0 - 0.01 && n.box.min.x <= x1 + 0.01 && n.box.max.z >= z0 - 0.01 && n.box.min.z <= z1 + 0.01));
    };
    const hAt0 = (x, z) => {
      for (const n of near(x, z)) {
        if (x < n.box.min.x || x > n.box.max.x || z < n.box.min.z || z > n.box.max.z) continue;
        const h = bucketHeight(n, x - n.cx, z - n.cz); if (h != null) return h;
      }
      return null;
    };
    // [roads r4] inside an underpass hole box the terrain is cut down to the authored ground: drape on that (a footpath
    // crossing the cut slope was left floating on the old fill as a grey band)
    const hasClip = !!(s.holeSet && s.holeSet.some((h) => h.clip));
    const hAt = !hasClip ? hAt0 : (x, z) => {
      const h = hAt0(x, z); if (h == null || s.corrMed === undefined) return h;
      const c = this.clipAt(s, x, z); return c == null ? h : Math.min(h, c + s.corrMed + s.mesh.position.y);
    };
    let ok = 0;
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      if (i === 0 && j && (j & 3) === 0) yield;
      const h = hAt0(ox + i * step, oz - j * step);   // [roads r4] lattice: the terrain as drawn
      if (h == null || !isFinite(h)) { corr[j * G + i] = NaN; continue; }
      corr[j * G + i] = Math.max(-150, Math.min(150, h - d.grid[j * G + i])); ok++;
    }
    if (!ok) return false;
    // holes (terrain not loaded there yet): nearest valid neighbour along the row, else the mean
    let m = 0, k = 0; for (const c of corr) if (!isNaN(c)) { m += c; k++; } m /= k;
    for (let i = 0; i < corr.length; i++) if (isNaN(corr[i])) corr[i] = m;
    // [roads r6] no 'lattice unchanged -> skip' early-out any more: a finer terrain node can agree with the coarse one at
    // the 31 m lattice points and still differ by metres between them (stale drape = road floating / buried after a refine)
    yield;
    s.corr = corr; s.corrMed = Float32Array.from(corr).sort()[corr.length >> 1];
    const F = d.vfl;
    // per vertex: drawn terrain height + lift (exact at every vertex); lattice correction where no terrain is drawn.
    // Built in a scratch copy and swapped in at the end, so a half-fitted tile is never drawn.
    const geoA = s.mesh.geometry.attributes.position, a = new Float32Array(geoA.array);
    for (let v = 0; v < d.nv; v++) {
      const h = hAt(ox + d.lx[v], oz - d.ly[v]);
      // rigid (underpass deck, walls, rails on the deck): as built, shifted by the tile's median terrain offset only, so
      // the coarse drawn mesh across a cut cannot bend them
      // and bridge structures (flag 2) the same way: one rigid body with the rails over it
      // the rails and the asphalt on a bridge belong to it as well: draped, they would follow the gorge or the bank below
      const up = Math.min(1, Math.max(0, (Math.abs(d.lift[v]) - 0.35) / 0.65));
      if (F && F[v] || up === 1) a[3 * v + 1] = d.y0[v] + s.corrMed;
      else if (up && h != null) a[3 * v + 1] = (h + d.lift[v]) * (1 - up) + (d.y0[v] + s.corrMed) * up;
      else a[3 * v + 1] = h != null ? h + d.lift[v] : d.y0[v] + this.corrAt(s, d.lx[v], d.ly[v]);
      if ((v & 2047) === 2047) yield;
    }
    // conservative drape: between two vertices the drawn terrain can rise above the straight ribbon edge (a terrain vertex
    // or crease inside a long road triangle) and poke through as a sawtooth. Sample every edge longer than 1.5 m at its
    // midpoint and raise both ends by what is missing, so the ribbon is never buried (it may float by that amount instead).
    const I = d.idx, Lf = d.lift, raise = new Float32Array(d.nv);
    for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++) {
      if (k === 0 && t % 3072 === 0 && t) yield;
      const i = I[t + k], j = I[t + (k + 1) % 3];
      if (Math.abs(Lf[i]) > 0.05 || Math.abs(Lf[j]) > 0.05) continue;       // bridges, raised sidewalks, kerb tops: as built
      const dx = d.lx[i] - d.lx[j], dy = d.ly[i] - d.ly[j];
      if (dx * dx + dy * dy < 2.25) continue;
      const h = hAt(ox + (d.lx[i] + d.lx[j]) * 0.5, oz - (d.ly[i] + d.ly[j]) * 0.5);
      if (h == null) continue;
      const e = h - (a[3 * i + 1] + a[3 * j + 1]) * 0.5;
      if (F && ((F[i] | F[j]) & 2)) continue;                                // bridge structures stay as built
      if (e > 0.02 && e < 0.6) {   // more = a wall / step in the DTM: leave it
        if (e > raise[i]) raise[i] = e; if (e > raise[j]) raise[j] = e; }
    }
    // [roads r5, Alain "the street clips through the ground"] the drawn terrain can also rise inside a large road triangle
    // (a terrain vertex under a 6 m grid cell of a road polygon) where no edge midpoint sees it: sample the centroid and the
    // three edge-centroid midpoints of every triangle wider than 1.5 m and raise its corners by the largest deficit
    const BC = [[1 / 3, 1 / 3, 1 / 3], [2 / 3, 1 / 6, 1 / 6], [1 / 6, 2 / 3, 1 / 6], [1 / 6, 1 / 6, 2 / 3]];
    if (DRAPE2) for (let t = 0; t < I.length; t += 3) {
      if (t % 3072 === 0 && t) yield;
      const i0 = I[t], i1 = I[t + 1], i2 = I[t + 2];
      if (Math.abs(Lf[i0]) > 0.05 || Math.abs(Lf[i1]) > 0.05 || Math.abs(Lf[i2]) > 0.05) continue;
      if (F && (F[i0] | F[i1] | F[i2])) continue;
      const ax = d.lx[i1] - d.lx[i0], ay = d.ly[i1] - d.ly[i0], bx = d.lx[i2] - d.lx[i0], by = d.ly[i2] - d.ly[i0];
      if (Math.abs(ax * by - ay * bx) < 2.25) continue;                       // < ~1.1 m2: the edge samples are enough
      let em = 0;
      for (const [u, v, w] of BC) {
        const h = hAt(ox + u * d.lx[i0] + v * d.lx[i1] + w * d.lx[i2], oz - (u * d.ly[i0] + v * d.ly[i1] + w * d.ly[i2]));
        if (h == null) continue;
        const e = h - (u * a[3 * i0 + 1] + v * a[3 * i1 + 1] + w * a[3 * i2 + 1]);
        if (e > em) em = e;
      }
      if (em > 0.02 && em < 0.6) for (const i of [i0, i1, i2]) if (em > raise[i]) raise[i] = em;
    }
    // spread each raise over ~6 m (max over 3x3 cells of 2 m) so a surface and the markings painted on it move together
    // (otherwise a raised asphalt triangle could bury its centre line)
    const C = 2, cell = new Map(), key = (i, j) => i * 4096 + j;
    for (let v = 0; v < d.nv; v++) if (raise[v] > 0) {
      const k = key(Math.floor(d.lx[v] / C), Math.floor(d.ly[v] / C));
      if (!(cell.get(k) >= raise[v])) cell.set(k, raise[v]);
    }
    if (cell.size) for (let v = 0; v < d.nv; v++) {
      if (Math.abs(Lf[v]) > 0.4 || (F && F[v])) continue;                    // bridges stay as built; sidewalks/kerbs move with the road
      const ci = Math.floor(d.lx[v] / C), cj = Math.floor(d.ly[v] / C);
      let r = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const c = cell.get(key(ci + di, cj + dj)); if (c > r) r = c; }
      a[3 * v + 1] += r;
    }
    // platforms and other raised paving (lift above 5 cm: left out so far): grass came through the slab where the drawn ground is
    // higher than the measured one. The slab, its edge, line and walls rise together, by the largest gap within 2-4 m
    if (d.pal) {
      const cp = new Map(), Pl = d.pal; let any = false, seen = 0;
      for (let t = 0; t < I.length; t += 3) {
        if (t % 3072 === 0 && t) yield;
        const i0 = I[t], i1 = I[t + 1], i2 = I[t + 2]; if (Pl[i0] !== 2 || Pl[i1] !== 2 || Pl[i2] !== 2) continue;
        const lo = Math.min(Lf[i0], Lf[i1], Lf[i2]), hi = Math.max(Lf[i0], Lf[i1], Lf[i2]); if (hi < 0.05 || lo < -0.05 || hi > 1.3 || (F && (F[i0] | F[i1] | F[i2]))) continue;
        const m = Math.min(8, Math.max(2, Math.ceil(Math.sqrt(Math.max((d.lx[i1] - d.lx[i0]) ** 2 + (d.ly[i1] - d.ly[i0]) ** 2, (d.lx[i2] - d.lx[i0]) ** 2 + (d.ly[i2] - d.ly[i0]) ** 2, (d.lx[i2] - d.lx[i1]) ** 2 + (d.ly[i2] - d.ly[i1]) ** 2)) / 1.5))); let top = 0;
        for (let p = 0; p <= m; p++) for (let q = 0; q <= m - p; q++) {
          const u = p / m, v = q / m, w = 1 - u - v, X = u * d.lx[i0] + v * d.lx[i1] + w * d.lx[i2], Y = u * d.ly[i0] + v * d.ly[i1] + w * d.ly[i2], h = hAt(ox + X, oz - Y); if (h == null) continue;
          const e = h + 0.03 - (u * a[3 * i0 + 1] + v * a[3 * i1 + 1] + w * a[3 * i2 + 1]), k = key(Math.floor(X / C), Math.floor(Y / C));
          if (e > 0.01 && e < 1) { if (!(cp.get(k) >= e)) cp.set(k, e); if (e > top) top = e; any = true; }
        }
        if (top) for (const i of [i0, i1, i2]) { const k = key(Math.floor(d.lx[i] / C), Math.floor(d.ly[i] / C)); if (!(cp.get(k) >= top)) cp.set(k, top); }   // a wide triangle: its corners carry the middle
      }
      if (any) for (let v = 0; v < d.nv; v++) {
        const p = Pl[v]; if (Lf[v] < 0.02 || Lf[v] > 1.4 || p === 4 || p === 12 || p === 13 || p === 14 || (F && F[v])) continue;
        const ci = Math.floor(d.lx[v] / C), cj = Math.floor(d.ly[v] / C); let r = 0; if ((++seen & 255) === 0) yield;
        for (let dj = -8; dj <= 8; dj++) for (let di = -8; di <= 8; di++) { const c = cp.get(key(ci + di, cj + dj)); if (c > r) { const q = c * Math.min(1, (9 - Math.hypot(di, dj)) / 7); if (q > r) r = q; } }   // long ramps: a slab is no blanket
        a[3 * v + 1] += r;
      }
    }
    geoA.array.set(a); geoA.needsUpdate = true;
    s.fitted = true; s.mesh.visible = true;   // hidden until draped on the drawn terrain
    return true;
  }
  // [roads r4] authored underpass ground (clip heightfield of tile s's hole boxes) at world x/z, as an absolute (DTM)
  // height; null outside every box. Same bilinear lookup as terrain.js inHole.
  clipAt(s, x, z) {
    if (!s.holeSet) return null; let best = null;
    for (const h of s.holeSet) {
      const K = h.clip; if (!K) continue;
      const dx = x - h.x, dz = z - h.z, a = dx * h.c + dz * h.s, b = -dx * h.s + dz * h.c;
      if (Math.abs(a) > h.hl || Math.abs(b) > h.hw) continue;
      const fa = Math.min(1, Math.max(0, (a + K.gA) / (2 * K.gA))) * K.nA, fb = Math.min(1, Math.max(0, (-b + K.gB) / (2 * K.gB))) * K.nB;
      const ia = Math.min(Math.floor(fa), K.nA - 1), ib = Math.min(Math.floor(fb), K.nB - 1), ta = fa - ia, tb = fb - ib, W = K.nB + 1, H = K.h;
      const v = (H[ia * W + ib] * (1 - ta) + H[(ia + 1) * W + ib] * ta) * (1 - tb) + (H[ia * W + ib + 1] * (1 - ta) + H[(ia + 1) * W + ib + 1] * ta) * tb;
      if (best === null || v < best) best = v;
    }
    return best;
  }
  // [roads r6, Alain "bins must not float"] street furniture stands on the LOWEST ground under its footprint (centre + 4
  // points at the kind's radius), sunk 2.5 cm, so no corner hangs in the air on a slope; re-run on every re-drape (furnDirty)
  footHeight(x, z, kind) {
    if (!FOOTSNAP) return this.groundHeight(x, z);   // ?footsnap=0: the old centre height (A/B)
    const R = FOOT_R[kind] ?? 0.3;
    let h = this.groundHeight(x, z); if (h == null) return h;
    for (const [dx, dz] of [[R, 0], [-R, 0], [0, R], [0, -R]]) { const g = this.groundHeight(x + dx, z + dz); if (g != null && g < h) h = g; }
    return h - 0.025;
  }
  // [roads r4] ground as seen: the drawn terrain, but never above an underpass's authored ground (the terrain is cut there)
  groundHeight(x, z) {
    const h = this.drawnHeight(x, z); if (h == null) return h;
    let g = h;
    for (const s of this.tiles.values()) {
      if (!s.holeSet || !s.holeSet.length || s.corrMed === undefined) continue;
      const c = this.clipAt(s, x, z); if (c != null) g = Math.min(g, c + s.corrMed + (s.mesh ? s.mesh.position.y : 0));
    }
    return g;
  }
  // height of the terrain as drawn: finest drawn node at (x, z), triangle lookup through a cached bucket grid
  drawnHeight(x, z) {
    let best = null;
    for (const n of this.coverNodes()) {
      if (x < n.box.min.x || x > n.box.max.x || z < n.box.min.z || z > n.box.max.z) continue;
      if (best && best.z >= n.z) continue;
      best = n;
    }
    if (!best) return null;
    return bucketHeight(best, x - best.cx, z - best.cz);
  }
  corrAt(s, lx, ly) {
    const c = s.corr, G = s.data.G, k = G - 1; if (!c) return 0;
    const fx = Math.min(k - 1e-4, Math.max(0, lx / 1000 * k)), fy = Math.min(k - 1e-4, Math.max(0, ly / 1000 * k)), i = fx | 0, j = fy | 0, tx = fx - i, ty = fy - j;
    return c[j * G + i] * (1 - tx) * (1 - ty) + c[j * G + i + 1] * tx * (1 - ty) + c[j * G + i + G] * (1 - tx) * ty + c[j * G + i + G + 1] * tx * ty;
  }

  buildFurniture() { const g = this.furnGen(); while (!g.next().done); }
  *furnGen() {
    const items = [], stops = [];
    for (const id of this.furnKey ? this.furnKey.split(',') : []) {
      const s = this.tiles.get(id);
      if (!s || s.state !== 2) continue;
      const d = s.data, ox = d.E - E0, oz = -(d.N - N0);
      for (const f of d.furn) {
        if ((items.length & 63) === 63) yield;
        let h = this.footHeight(ox + f.lx, oz - f.ly, f.kind);   // [roads r6] lowest ground under the footprint, sunk 2.5 cm
        // [roads r6] extra bit 7: stands on a built surface above the ground (railway platform): keep the authored height
        if (f.extra & 128) { const hb = f.h + (h != null && f.h - h > 1.5 ? s.corrMed || 0 : this.corrAt(s, f.lx, f.ly)); h = h != null ? Math.max(h, hb) : hb; }
        items.push({ kind: f.kind, variant: f.variant, extra: f.extra & 127, x: ox + f.lx, y: h != null ? h : f.h + this.corrAt(s, f.lx, f.ly), z: oz - f.ly, yaw: f.yaw });
      }
      for (const st of s.stops || []) {
        const h = this.groundHeight(ox + st.x, oz - st.y);
        stops.push({ x: ox + st.x, y: h != null ? h : st.z + this.corrAt(s, st.x, st.y), z: oz - st.y, yaw: (Math.round(st.yaw / (2 * Math.PI) * 256) & 255) / 128 * Math.PI, name: st.name });   // [roads r6] same yaw as the pole
      }
    }
    this.furniture.set(items); this.stats.furn = this.furniture.count;
    // [roads r5] runtime-text signs per tile: atlas once per tile (TileSigns ctor), geometry re-made here with the current heights
    const K = this.furniture.kit, want = new Set(this.furnKey ? this.furnKey.split(',') : []);
    for (const [id, s] of this.tiles) {
      if (s.signs && s.signs.mesh) s.signs.mesh.visible = want.has(id);
      if (!want.has(id) || s.state !== 2 || !K || !this.signFont) continue;
      if (!s.signs && ((s.ts && s.ts.length) || (s.stops && s.stops.length))) {
        yield;
        const list = (s.ts || []).slice();
        for (const st of s.stops || []) if (st.name) {
          // [roads r6] the pole comes from the .bin with its yaw quantised to 1/256 turn; the s-file yaw is exact. The text
          // quad hangs only 2 mm in front of the kit plate, so 0.7 deg of difference buried half of it (Bahnhof A blank).
          const qyaw = (Math.round(st.yaw / (2 * Math.PI) * 256) & 255) / 256 * Math.PI * 2;
          // [roads r5] roads_kit.bus_labels: st.pa (PostAuto plate) / operator, st.line + st.dest from the route relations
          const blue = st.pa === false || (st.pa === undefined && st.op && !/post\s*auto/i.test(st.op));
          list.push({ x: st.x, y: st.y, yaw: qyaw, p: [{ part: '_busplate', face: { fam: 'busstop', variant: blue ? 'blue' : 'pa', name: st.name, line: st.line || '', dest: st.dest || '', op: blue ? (st.op || 'Bus') : 'PostAuto' } }] });
        }
        s.signs = new TileSigns(this.signFont, K, list, { x: s.data.E - E0, z: -(s.data.N - N0) }, faceMaterial, this.nameStyles);
      }
      if (s.signs) { yield; const m = s.signs?.build((x, z) => this.footHeight(x, z, 0)); if (m && !m.parent) this.furniture.group.add(m); }
    }
    const sk = stops.map((t) => t.name + t.x.toFixed(0)).join('|');
    if (sk !== this.stopKey && !this.furniture.noStopBoards) { this.stopKey = sk; this.furniture.setStops(stops); }
  }

  setVisible(v) { this.on = v; this.group.visible = v; this.furniture.group.visible = v; }
}
