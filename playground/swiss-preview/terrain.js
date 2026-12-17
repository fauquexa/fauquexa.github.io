// Streaming terrain: swisstopo quantized-mesh (EPSG:4326 TMS) coloured by SWISSIMAGE (WMTS 3857, up to z19) with relief
// lighting only; land-cover classes (landcover.js) add near-camera detail. A screen-space-error quadtree picks tiles every frame.
import * as THREE from 'three';
import { wgsToLV95, lv95ToWgs, E0, N0, mercX, mercY } from './geo.js';
import { decodeMVT } from './mvt.js';
import { U, CURV_VERT, ATMOS, SHADOW, RELIEF } from './shaders.js';
import { buildLandcover, PARCEL_COL } from './landcover.js?v=6';

const TERRAIN = 'https://3d.geo.admin.ch/ch.swisstopo.terrain.3d/v1/20250101/';
const TVER = '?v=1.43646.0';
const WMTS = (z, x, y) => `https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/${z}/${x}/${y}.jpeg`;
const MVT = (z, x, y) => `https://vectortiles${(x + y) % 5}.geo.admin.ch/tiles/ch.swisstopo.base.vt/v1.0.0/${z}/${x}/${y}.pbf`;

export const PILOT = { lon0: 7.543, lat0: 46.409, lon1: 8.198, lat1: 46.771 };
const OUTER = { lon0: 6.9, lat0: 46.05, lon1: 8.95, lat1: 47.25 };
const ROOT_Z = 9;

// ---------- material ----------
const TERRAIN_VERT = /* glsl */`
${CURV_VERT}
attribute vec2 uvM;
attribute float curv;
varying vec2 vUv, vUvM;
varying vec3 vW, vN;
varying float vCurv;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz; vN = normal; vUv = uv; vUvM = uvM; vCurv = curv;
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
uniform sampler2D map, mask, lc;
uniform sampler2DArray gtex, ctex;   // procedural materials; CC0 photo materials (data/tex, ambientCG) once loaded
uniform float hasCC0;
uniform sampler2D uNoise;
uniform vec3 uMatMean[11];
uniform float hasMask, hasLC, uSnowLine, uTime, uReflPass, uWaterLevel, uDbg, uHintBias;
uniform vec3 uGrassTint, uRockTint;
uniform vec4 uHintRect;
uniform sampler2D relief;
uniform float hasRelief;
uniform vec3 uParcelCol[8];
uniform float uTileM;
uniform vec2 uLakes, uLcSize;
uniform vec3 uCamPos;
varying vec2 vUv, vUvM;
varying vec3 vW, vN;
varying float vCurv;
${ATMOS}
${SHADOW}
${RELIEF}
/*REFL*/
float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
// value noise from a 256 px random texture: one bilinear fetch at the smoothstepped position (was 4 hashes, 18 calls a pixel)
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return textureLod(uNoise, (i + f + 0.5) / 256.0, 0.0).r; }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// one material at two scales (S and S x 4.3, rotated), blended by a slow noise so neither repeat is visible
// layer fetch: CC0 layers (0 grass, 1 forest floor, 4 gravel, 5 scree, 6/9/10 rock, 7 snow) from ctex when loaded,
// procedural 2 soil, 3 asphalt, 8 paving (and everything before the CC0 strip arrives) from gtex
bool isCC(float l) { return hasCC0 > 0.5 && l != 2.0 && l != 3.0 && l != 8.0; }
vec4 texL(float l, vec2 uv) { return isCC(l) ? texture(ctex, vec3(uv, l)) : texture(gtex, vec3(uv, l > 8.5 ? 6.0 : l)); }
vec4 matS(float l, vec2 p, float S, float wv) {
  vec4 a = texL(l, p / S);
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
  return isCC(l) ? textureGrad(ctex, vec3(R * p + o, l), R * dx, R * dy) : textureGrad(gtex, vec3(R * p + o, l > 8.5 ? 6.0 : l), R * dx, R * dy);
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
vec4 rockP(float l, vec2 p, float wv, bool far, bool major) {
  float S = isCC(l) ? 2.6 : 9.0;
  if (!major) return far ? matS1(l, p, S * 5.0) : matS(l, p, S, wv);
  vec4 a = hexTex(l, p / (S * 5.0));                      // the 13 m scale carries the visible repetition: hex-tiled
  if (far) return mix(a, texL(l, mat2(0.8, -0.6, 0.6, 0.8) * p / (S * 27.0) + 0.5), 0.35);
  return mix(texL(l, mat2(0.6, 0.8, -0.8, 0.6) * p / S + 0.21), a, 0.45 + 0.3 * wv);   // fine 2.6 m: one fetch, hidden by the hex layer
}
float matScale(int l) { bool c = hasCC0 > 0.5; return l == 0 ? (c ? 1.3 : 1.6) : l == 1 ? (c ? 2.0 : 3.0) : l == 2 ? 2.4 : l == 3 ? 2.2 : l == 4 ? 1.6 : l == 5 ? (c ? 3.0 : 6.0) : l == 7 ? (c ? 4.0 : 9.0) : l == 8 ? 6.0 : 8.0; }
// hint transfer: material texture x (local low-pass colour / material mean); k = how much hue follows the place
vec3 tinted(vec4 t, int l, vec3 hint, float k, float kl) {
  vec3 M = uMatMean[l];
  vec3 hueR = clamp(hint / max(M, vec3(0.004)), vec3(0.45), vec3(2.2));
  float lumR = clamp(luma(hint) / max(luma(M), 0.004), 0.6, 1.6);
  return t.rgb * mix(vec3(mix(1.0, lumR, kl)), hueR, k);
}

void main() {
  if (uReflPass > 0.5 && vW.y < uWaterLevel - 2.0) discard;
  vec3 n = normalize(vN);
  // the triangle's true orientation: smooth vertex normals at a cliff lip say 'ramp' where the face is vertical, and every
  // top-down projection (relief, hint, planar texture) then smears down it as curtains
  vec3 nF = normalize(cross(dFdx(vW), dFdy(vW))); nF *= sign(nF.y + 1e-4); float fUp = smoothstep(0.15, 0.4, nF.y);
  // per-pixel relief from swissALTI3D 2 m (crisp, ragged ground) replaces the mesh's interpolated vertex normals up to
  // ~70 deg; steeper walls keep the mesh (the 2 m grid has too few samples there)
  float rcurv = 0.0, relW = 0.0, rSlope = 1.0;
  if (hasRelief > 0.5) {
    // on steep faces a 2 m texel spans 1/n.y metres of wall: sample a blurrier mip there so it does not smear into streaks
    vec4 rr = texture2D(relief, vUv, clamp(log2(1.0 / max(n.y, 0.15)) * 0.7, 0.0, 1.5));
    if (rr.a > 0.5) {
      vec2 rxz = rr.rg * 2.0 - 1.0;
      vec3 nr = vec3(rxz.x, sqrt(max(1.0 - dot(rxz, rxz), 0.0)), rxz.y);
      // planar 2 m samples smear down steep faces (vertical streaks): fade the map out between 65 and 50 deg
      float rw = smoothstep(0.5, 0.72, n.y);   // mesh slope only; steeper than ~50 deg the planar map stretches into vertical curtains (Ischmeer)
      rw *= smoothstep(0.35, 0.55, nr.y) * fUp;       // the DEM itself says cliff where the coarse mesh is a 50-60 deg ramp: its few texels smear down it
      n = normalize(mix(n, nr, rw));
      rcurv = (rr.b * 2.0 - 1.0) * rw; relW = rw; rSlope = nr.y;   // the true 2 m slope: decides rock vs ground on coarse cliff triangles
    }
  }
  float slope = n.y, h = vW.y;
  vec2 xz = vW.xz;
  float fw = max(length(fwidth(xz)), 1e-3);            // metres per pixel
  vec4 m = hasMask > 0.5 ? texture2D(mask, vUvM) : vec4(0.0);
  vec4 L = vec4(0.0);
  if (hasLC > 0.5) {
    vec2 j = (vec2(vnoise(xz * 0.9), vnoise(xz * 0.9 + 31.7)) - 0.5) * 0.9 / uLcSize;   // crisp parcel borders, texel stairs broken up
    L = texture2D(lc, vec2(vUvM.x, 1.0 - vUvM.y) + j);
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
  float wsel = smoothstep(0.55, 0.38, slope);            // 0 ground, 1 wall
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
  // roads: the 3D ribbons (roads.js) draw them near the camera, so the ground under the road class is verge there and
  // asphalt only where the ribbons have faded out (120-250 m); no darker band beside the ribbons
  bool farRoad = cls == 31 && camD > 180.0;
  if (cls == 26 || farRoad) { mat = 3; k = 0.1; kl = 0.4; }
  else if (cls == 32 || cls == 33 || cls == 34) { mat = 4; k = 0.35; kl = 0.6; }
  else if (cls == 30) { mat = 8; k = 0.2; kl = 0.5; }
  else if (cls == 25) { mat = 5; k = 0.5; }
  else if (cls >= 5 && cls <= 10) { mat = 2; k = 0.75; }
  else if (forest > 0.5) { mat = 1; k = 0.5; }
  else if (m.b > 0.5 || (snowy > 0.5 && h > 1800.0)) { mat = 7; k = 0.35; }
  else if (cls <= 0 && mtn > 0.5 && veg < 0.4) { mat = 5; k = 0.6; }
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
  if (mat == 0) {
    pst = cls == 1 ? (pseed < 0.34 ? 0 : pseed < 0.66 ? 1 : 2) : (cls == 11 || cls == 16) ? (pseed < 0.5 ? 1 : 2)
        : (cls == 2 || cls == 13) ? 2 : cls == 3 ? 3 : cls == 4 ? 4 : (cls == 23 || cls == 24) ? 5 : (cls == 14 || cls == 22) ? 7
        : (h > 1800.0 ? 4 : 6);
    vec3 pc0 = uParcelCol[pst] * (0.92 + 0.16 * fract(L.g * 13.7));
    if (pst >= 4 && pst != 5) pc0 *= mix(1.0, clamp(luma(hint) / 0.13, 0.75, 1.3), 0.35);
    // ---- field borders, one seeded kind per border (the pair of parcel ids): plain, unmown strip with flowers, bank
    //      (Rain: a low mound, lit on one side), tractor track along the edge, fence line. Near the camera only. ----
    float bEdge = 0.0, bBand = 0.0, bKind = -1.0, bSide = 0.0;
    if (hasLC > 0.5 && fw < 3.0) {
      vec2 q = vec2(vUvM.x, 1.0 - vUvM.y); float o1 = max(1.0, fw * 1.2) / uTileM, o2 = max(2.6, fw * 3.0) / uTileM;   // >= ~1-3 px wide at any range
      vec4 a1 = texture2D(lc, q + vec2(o1, o1)), a2 = texture2D(lc, q - vec2(o1, o1));
      vec4 b1 = texture2D(lc, q + vec2(o2, -o2)), b2 = texture2D(lc, q - vec2(o2, -o2));
      float d1 = step(0.003, abs(a1.g - L.g) + abs(a1.r - L.r)), d2 = step(0.003, abs(a2.g - L.g) + abs(a2.r - L.r));
      float d3 = step(0.003, abs(b1.g - L.g) + abs(b1.r - L.r)), d4 = step(0.003, abs(b2.g - L.g) + abs(b2.r - L.r));
      bEdge = max(d1, d2); bBand = max(d3, d4) * (1.0 - bEdge);
      float nb = d1 > 0.5 ? a1.g : d2 > 0.5 ? a2.g : d3 > 0.5 ? b1.g : b2.g;
      if (bEdge + bBand > 0.0) { bKind = hash(vec2(min(L.g, nb), max(L.g, nb)) * 997.0 + 3.1); bSide = d1 + d3 > 0.5 ? 1.0 : -1.0; }
    }
    float bFade = 1.0 - smoothstep(1.5, 3.0, fw);
    alb = T.rgb * (pc0 / max(uMatMean[0], vec3(0.004))) * uGrassTint;
    // within-parcel variation, several scales, no large gradients: moisture / clover patches (~9 m), tussocks (~2 m),
    // wheel tracks on mown and regrowth parcels, cow paths and trampled spots on pasture, dandelions in short grass
    {
      float m9 = vnoise(pc * 0.11 + L.g * 50.0), m2 = vnoise(pc * 0.55), m25 = vnoise(pc * 0.04 + L.g * 31.0);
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
      if ((pst == 1 || pst == 3 || pst == 5) && fw < 0.06) { vec2 fc = floor(pc * 4.0); alb = mix(alb, vec3(0.75, 0.6, 0.06), step(0.992, hash(fc + 11.0)) * 0.7); }
    }
    if (bKind >= 0.0) {
      float e = bEdge, b = bBand;
      if (bKind < 0.25) {}                                                                                  // plain mown edge
      else if (bKind < 0.5) { alb = mix(alb, alb * vec3(0.78, 0.86, 0.95), e * bFade);                    // unmown strip + flowers
        if (fw < 0.06) { vec2 fc = floor(pc * 5.0); alb = mix(alb, hash(fc + 2.0) < 0.5 ? vec3(0.8, 0.8, 0.75) : vec3(0.55, 0.3, 0.6), e * step(0.95, hash(fc)) * 0.8); } }
      else if (bKind < 0.7) alb *= mix(1.0, 1.0 + 0.16 * bSide, max(e, b) * bFade) * mix(vec3(1.0), vec3(1.08, 1.02, 0.85), max(e, b) * bFade * 0.6);   // bank, drier
      else if (bKind < 0.85) alb = mix(alb, vec3(0.16, 0.13, 0.085), b * bFade * smoothstep(0.35, 0.65, vnoise(pc * 1.3)) * 0.8);   // dirt track
      else alb *= 1.0 - 0.3 * e * bFade * (1.0 - smoothstep(0.0, 0.5, abs(fract(dot(pc, vec2(0.33, 0.21))) - 0.5) * 2.0 - 0.6));   // fence line
    }
    // mown parcels: tractor-width stripes (~6 m, light/dark by mowing direction) and, on some, windrows of drying hay
    if (pst == 0) {
      float st = sin(6.2832 * across / 12.0);
      alb *= 0.955 + 0.09 * smoothstep(-0.25, 0.25, st);
      if (fract(pseed * 7.7) < 0.25) {                                       // windrows (Schwaden), every ~7 m, on some parcels
        float wr = abs(fract(across / 7.0 + pseed + 0.04 * (vnoise(xz * 0.05) - 0.5)) - 0.5) * 7.0;   // metres from the row centre
        float row = 1.0 - smoothstep(0.35, 0.35 + max(0.6, fw * 0.9), wr);
        alb = mix(alb, vec3(0.3, 0.27, 0.12), row * 0.45 * (1.0 - smoothstep(2.0, 4.0, fw)));
      }
    }
    if (pst == 1) alb *= 1.0 + 0.05 * smoothstep(-0.25, 0.25, sin(6.2832 * across / 12.0 + 1.3)) - 0.025;   // faint regrowth stripes
    if (pst == 2 && fw < 0.08) { vec2 fc = floor(pc * 3.0); float fl = step(0.985, hash(fc)); alb = mix(alb, hash(fc + 7.0) < 0.5 ? vec3(0.8, 0.78, 0.7) : vec3(0.75, 0.6, 0.08), fl * 0.8); }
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
  float wall = 1.0 - smoothstep(0.6, 0.72, slope);   // all rock on faces steeper than ~50 deg: top-down ground colour hung down walls as curtains
  float bare = (1.0 - smoothstep(0.55, 0.8, slope)) * (1.0 - veg) * mtn;
  float rockW = built ? 0.0 : clamp(max(wall * (1.0 - 0.6 * veg * smoothstep(0.45, 0.6, slope)), bare * 0.7), 0.0, 1.0) * (1.0 - 0.8 * forest * smoothstep(0.45, 0.65, slope));   // top-down masks never on faces > ~50 deg
  vec3 albG = alb;   // the ground material before rock: grass returns on ledges and in gullies (below)
  float rockH = 0.5, ledge = 0.0, snowCand = 0.0, bedLedge = 0.0, bedTilt = 0.0, ledgeBand = 0.0;
  vec3 bedDir = vec3(0.0, 1.0, 0.0);
  if (rockW > 0.01) {
    // 2D noise fields of the rock vary with height too: xz alone is constant down a wall (vertical colour curtains)
    vec2 xzw = xz + vW.y * vec2(0.6, 0.8);
    // triplanar with the small projections dropped (weights renormalised): usually 1-2 fetches instead of 3 x 2
    vec3 w = pow(abs(n), vec3(4.0)); w /= (w.x + w.y + w.z);
    w.y *= smoothstep(0.6, 0.7, n.y) * fUp;
    w.x *= smoothstep(0.12, 0.3, abs(nF.x)); w.z *= smoothstep(0.12, 0.3, abs(nF.z));   // never a projection the true face runs along (stripes)                   // no top-down projection on faces steeper than ~50 deg (curtains)
    if (w.x + w.y + w.z < 1e-3) w = abs(nF);
    w /= (w.x + w.y + w.z); w = max(w - 0.1, 0.0); w /= (w.x + w.y + w.z + 1e-5);
    float fwr = max(length(fwidth(vW)), 1e-3);   // true footprint on walls (fwidth(xz) is ~0 on a vertical face)
    bool far = fwr > 0.3;
    vec4 R = vec4(0.0);
    float rsel = vnoise(xzw * 0.0015 + 5.0), rl = rsel < 0.42 ? 6.0 : rsel < 0.62 ? 9.0 : 10.0;
    float wm = max(w.x, max(w.y, w.z));
    if (w.x > 0.0) R += w.x * rockP(rl, vec2(vW.z, vW.y), wv, far, w.x == wm);
    if (w.z > 0.0) R += w.z * rockP(rl, vec2(vW.x, vW.y), wv, far, w.z == wm && w.x != wm);
    if (w.y > 0.0) R += w.y * rockP(rl, xz, wv, far, w.y == wm && w.x != wm && w.z != wm);
    vec3 rMean = uMatMean[int(rl)];
    rockH = R.a;
    vec3 lpr = mix(lp, lpW, smoothstep(0.65, 0.35, slope));
    float lpl = luma(lpr), lps = (max(lpr.r, max(lpr.g, lpr.b)) - min(lpr.r, min(lpr.g, lpr.b))) / max(max(lpr.r, max(lpr.g, lpr.b)), 1e-3);
    snowCand = smoothstep(0.35, 0.6, lpl) * (1.0 - smoothstep(0.08, 0.2, lps));
    vec3 lpHue = clamp(lpr / max(lpl, 0.005), vec3(0.8), vec3(1.25));
    lpHue = mix(vec3(1.0), lpHue, 0.5 * (1.0 - smoothstep(0.36, 0.42, lpr.g / (lpr.r + lpr.g + lpr.b + 1e-3))));
    float hintFar = smoothstep(300.0, 800.0, camD) * smoothstep(0.4, 0.6, slope) * fUp;   // walls: never the top-down hint (smeared curtains)
    snowCand *= hintFar;                                                   // near: snow from geometry only, no hint wash
    lpHue = mix(vec3(1.05, 1.0, 0.93), lpHue, hintFar);
    lpl = mix(0.2 + 0.06 * vnoise(xzw * 0.02 + 4.0), lpl, hintFar);
    vec3 rockCol = lpHue * clamp(lpl * 1.3, 0.2, 0.34) * uRockTint;   // limestone albedo ~0.2-0.34 (sunlit ~sRGB 150-175)           // sunlit limestone ~0.25-0.35 after light
    // detail: the CC0 photo rock relative to its own mean (luminance and a little of its colour); procedural fallback greyscale
    vec3 detail3 = hasCC0 > 0.5 ? mix(vec3(luma(R.rgb) / max(luma(rMean), 0.01)), R.rgb / max(rMean, vec3(0.01)), 0.35) : vec3(1.0 + 0.9 * (R.r - 0.5));
    vec3 detail = clamp(detail3, vec3(0.35), vec3(1.8));
    rockCol *= detail * (1.0 - 0.25 * (1.0 - wsel) * smoothstep(-0.03, -0.16, vCurv));
    // bedding anchored in 3D (Helvetic limestone dips gently): bands 0.6-8 m, warped; harder beds lighter and ledged,
    // the octave chosen from the pixel footprint so far faces keep thick bed groups instead of a maze
    {
      float daz = 6.2832 * vnoise(xzw * 0.00025 + 3.7), dip = 0.44 + 0.17 * vnoise(xzw * 0.0007 + 9.1);   // 25-35 deg
      vec3 bd = vec3(sin(dip) * cos(daz), cos(dip), sin(dip) * sin(daz)); bedDir = bd;
      vec2 fcell = floor(vec2(xzw.x + 0.35 * xzw.y, xzw.y) / vec2(260.0, 190.0));   // fault blocks (sheared grid)
      float bwv = 30.0 * vnoise(xzw * 0.004 + 1.3) + 12.0 * step(0.8, hash(fcell)) + (fwr < 1.0 ? 3.0 * (vnoise(vec2(vW.x + vW.z, vW.y) * 0.03) - 0.5) : 0.0);
      float b = dot(vW, bd) + bwv;
      // FIXED octaves: bed scale 1.2 m x 4^k, the two nearest the footprint blended (a scale that followed the footprint
      // continuously made every bed slide as the camera moved: the playtest's 'millions of flickering pixels')
      float thick = 0.6 + 1.4 * vnoise(xzw * 0.003 + 2.3);
      float lev = log2(max(fwr * 6.0 / (1.2 * thick), 1.0)) * 0.5, k0 = floor(lev), kt = fract(lev);
      float bsA = 1.2 * thick * exp2(2.0 * k0), bsB = bsA * 4.0;
      float o3 = b / (bsA * 11.0), h3 = hash(vec2(floor(b / (1.2 * thick * 44.0)), 1.7));   // slab packages: one fixed size
      vec3 bandA, bandB;   // (value, edge profile, sawtooth) per octave
      {
        float bw = b + bsA * (0.2 * sin(b / (bsA * 2.3)) + 0.12 * sin(b / (bsA * 0.83) + h3 * 6.0));   // gentle: strong warps read as wood grain
        float o = bw / (bsA * mix(0.7, 1.6, h3)), aa = clamp(fwr / bsA * 3.0, 0.0, 1.0);   // edge width grows to >= 1 px
        bandA = vec3(hash(vec2(floor(o) + k0 * 17.0, 3.1)), smoothstep(0.0, 0.12 + 0.3 * aa, fract(o)) * (1.0 - smoothstep(0.88 - 0.3 * aa, 1.0, fract(o))), fract(o));
      }
      {
        float bw = b + bsB * (0.2 * sin(b / (bsB * 2.3)) + 0.12 * sin(b / (bsB * 0.83) + h3 * 6.0));   // gentle: strong warps read as wood grain
        float o = bw / (bsB * mix(0.7, 1.6, h3)), aa = clamp(fwr / bsB * 3.0, 0.0, 1.0);
        bandB = vec3(hash(vec2(floor(o) + k0 * 17.0 + 17.0, 3.1)), smoothstep(0.0, 0.12 + 0.3 * aa, fract(o)) * (1.0 - smoothstep(0.88 - 0.3 * aa, 1.0, fract(o))), fract(o));
      }
      vec3 bb = mix(bandA, bandB, smoothstep(0.0, 1.0, kt));
      float band = bb.x, edge = bb.y, h1 = band;
      float resA = 1.0 - smoothstep(0.25, 0.6, fwr / bsA);     // thin-bed relief only while a bed spans a few pixels
      float bedOn = 1.0 - smoothstep(0.72, 0.85, slope);                       // no beds on ground under ~35 deg
      bedOn *= 1.0 - 0.5 * smoothstep(0.7, 0.85, h3);                          // massive slabs: fewer beds (never flat)
      bedOn *= smoothstep(0.3, 0.6, vnoise(vec2(dot(xzw, vec2(-bd.z, bd.x)) * 0.025, b * 0.05)));   // beds die out along strike
      rockCol *= 0.92 + 0.16 * h3;
      // ---- wall-scale structure, 10-100 m (limestone faces are not smooth bulges): gullies and chimneys as noise of the
      // horizontal position only (constant down the face, whatever the wall's orientation; slowly meandering with height),
      // overhang bands on the thick bed packages, lighter fresh scars; gullies bend the normal (real grooves in the light)
      float wallK = 1.0 - smoothstep(0.2, 0.5, slope);      // true walls only: on slabs, xz noise drew contour swirls
      float pkS = 1.2 * thick * 44.0, pk = fract(b / pkS), pkI = floor(b / pkS);
      float ovh = smoothstep(0.86, 0.97, pk) * step(0.45, h3);
      ledgeBand = step(0.3, h3) * smoothstep(0.955, 0.975, pk) * (1.0 - smoothstep(0.993, 0.999, pk));   // top of a bed package: the ledge that holds snow
#ifndef NO_WALLFX
      // ---- joints (all rock): two vertical joint sets, perpendicular and parallel to the bedding strike, offset per
      // bed like brickwork, irregular spacing: blocky fractured limestone instead of smooth or swirly surfaces ----
      {
        vec2 sd = normalize(vec2(-bd.z, bd.x) + 1e-4), dd = vec2(-sd.y, sd.x);
        float bedI = floor(b / (1.2 * thick * 4.0));
        float s1 = 3.5 + 6.0 * hash(vec2(bedI, 2.0)), u1 = dot(vW.xz, sd) / s1 + hash(vec2(bedI, 5.0)) * 7.0;
        float s2 = 5.0 + 9.0 * hash(vec2(bedI, 3.0)), u2 = dot(vW.xz, dd) / s2 + hash(vec2(bedI, 9.0)) * 7.0;
        float aa1 = fwr / s1 * 1.5, aa2 = fwr / s2 * 1.5;
        float j1 = 1.0 - smoothstep(0.0, 0.05 + aa1, min(fract(u1), 1.0 - fract(u1))), j2 = 1.0 - smoothstep(0.0, 0.04 + aa2, min(fract(u2), 1.0 - fract(u2)));
        float jOn = smoothstep(0.35, 0.55, hash(vec2(floor(u1), bedI + 0.5))) * (1.0 - smoothstep(0.3, 0.9, aa1));
        float jOn2 = smoothstep(0.5, 0.7, hash(vec2(floor(u2), bedI + 1.5))) * (1.0 - smoothstep(0.3, 0.9, aa2));
        float jt = max(j1 * jOn, j2 * jOn2) * bedOn;
        rockCol *= 1.0 - 0.38 * jt;
        // block faces: each joint block a little lighter or darker (fresh / weathered)
        rockCol *= 1.0 + 0.1 * (hash(vec2(floor(u1) + 13.0 * floor(u2), bedI)) - 0.5) * bedOn * (1.0 - smoothstep(0.3, 0.9, aa1));
      }
#endif
#ifndef NO_WALLFX
      if (wallK > 0.01) {
        vec2 gq = xz + 9.0 * vec2(vnoise(vec2(vW.y * 0.013, 1.7)), vnoise(vec2(vW.y * 0.013, 4.1)));
        float n1 = vnoise(gq * 0.035), n2 = vnoise(gq * 0.11 + 3.0);
        // gullies: on part of the face only; each one may run for one bed package and stop at the ledge (irregular
        // length), width varies along the face; none across the overhang bands
        float gm = smoothstep(0.45, 0.7, vnoise(vec2(gq.x + gq.y, vW.y * 0.6) * 0.012 + 21.0));
        gm *= step(0.4, hash(vec2(floor(n1 * 6.0), pkI))) * (1.0 - smoothstep(0.82, 0.9, pk));
        float gw = 0.72 + 0.16 * vnoise(gq * 0.02 + 8.0);
        float gul = smoothstep(gw, 0.97, 1.0 - abs(2.0 * n1 - 1.0)) * gm;
        float chim = smoothstep(0.84, 0.98, 1.0 - abs(2.0 * n2 - 1.0)) * gm * step(0.55, hash(vec2(floor(n2 * 9.0), pkI + 3.0)));
        float depth = gul * 0.7 + chim * 0.4;
        float e = 2.5;
        float d1 = smoothstep(gw, 0.97, 1.0 - abs(2.0 * vnoise((gq + vec2(e, 0.0)) * 0.035) - 1.0)) * 0.7 * gm + chim * 0.4;
        float d2 = smoothstep(gw, 0.97, 1.0 - abs(2.0 * vnoise((gq + vec2(0.0, e)) * 0.035) - 1.0)) * 0.7 * gm + chim * 0.4;
        vec2 gg = vec2(d1 - depth, d2 - depth) / e;
        n = normalize(n + wallK * (vec3(gg.x, 0.0, gg.y) * 6.0 - vec3(0.0, 0.9 * ovh, 0.0)));
        // fresh scars only just below the ledge bands and at gully feet
        float below = smoothstep(0.55, 0.7, pk) * (1.0 - smoothstep(0.83, 0.86, pk)) * step(0.45, h3);
        float scar = smoothstep(0.55, 0.75, vnoise(vec2(dot(vW.xz, vec2(0.7, 0.7)), vW.y * 2.0) * 0.03 + 11.0)) * max(below, 0.6 * gul * (1.0 - smoothstep(0.3, 0.5, pk))) * (1.0 - chim);
        float wet = gul * smoothstep(0.45, 0.8, vnoise(vec2((vW.x - vW.z) * 0.15, vW.y * 0.004)));
        rockCol *= mix(vec3(1.0), (1.0 - 0.36 * depth) * (1.0 - 0.3 * smoothstep(0.97, 1.0, pk) * step(0.45, h3)) * mix(vec3(1.0), vec3(1.18, 1.14, 1.06), scar) * (1.0 - 0.35 * wet), wallK);
      }
#endif
      rockCol *= 1.0 + bedOn * (0.24 * band - 0.12);
      rockH = mix(rockH, 0.3 + 0.6 * bb.z * edge, 0.55 * bedOn * resA);   // stepped beds (a ramp per bed), not lines
      bedTilt = bedOn * 0.18 * (bb.z - 0.5) * edge * resA;
      bedLedge = (1.0 - edge) * smoothstep(0.5, 0.6, h1) * resA * bedOn;
      // warm/ochre beds and dark wet streaks down concave lines (waterfall stains), as in the aerial reference
      rockCol *= mix(vec3(1.0), vec3(1.12, 1.0, 0.82), smoothstep(0.55, 0.85, hash(vec2(floor(b / (1.2 * thick * 9.0)), 7.7))) * 0.8);
      if (rcurv < -0.02) {
        float streak = smoothstep(0.7, 0.92, vnoise(vec2(dot(vW.xz, normalize(vec2(-n.z, n.x) + 1e-4)) * 0.07, vW.y * 0.01)));
        rockCol *= 1.0 - 0.25 * streak * smoothstep(0.0, -0.3, rcurv);   // wet stains only down concave lines (no curtain)
      }   // wet stains only down concave lines (no curtain)
    }
    alb = mix(alb, rockCol, rockW);
    bumpH = mix(bumpH, rockH, rockW); bumpK = mix(bumpK, 1.4, rockW);
  }
  // ---- bump from the material height (screen-space derivatives: one fetch, no tangents) ----
  vec3 ln = n;
  {
    float fw3 = max(length(fwidth(vW)), 1e-3);
    float hgt = bumpH * bumpK * S * 0.02 * (1.0 - smoothstep(0.02, 0.12, fw3 / S));
    vec3 dpx = dFdx(vW), dpy = dFdy(vW);
    float dhx = dFdx(hgt), dhy = dFdy(hgt);
    vec3 r1 = cross(dpy, n), r2 = cross(n, dpx);
    float det = dot(dpx, r1);
    if (abs(det) > 1e-8) ln = normalize(abs(det) * n - sign(det) * (dhx * r1 + dhy * r2));
  }
  // grass on steep rock only where it can hold: ledge tops (bumped normal facing up) and gullies, never as hint blobs
  if (rockW > 0.01 && veg > 0.25) {
    float gu = n.y + 0.25 * smoothstep(0.0, -0.4, rcurv) + 0.35 * bedLedge * smoothstep(0.3, 0.45, n.y);   // geometry only: the texture bump streaked turf down the walls
    float gw = clamp(fwidth(gu) * 1.5, 0.05, 0.3);
    float gm = rockW * smoothstep(0.25, 0.5, veg) * smoothstep(0.64 - gw, 0.64 + gw, gu) * (1.0 - smoothstep(2200.0, 2500.0, h)) * smoothstep(0.35, 0.6, nF.y);   // veg is top-down: only on faces that really face up
    alb = mix(alb, uParcelCol[4] * (0.9 + 0.2 * vnoise(xz * 0.3)), gm);   // alpine turf colour (the top-down ground colour is smeared on walls)
  }
  // bed edges tilt the normal toward the bedding plane (ledges catch light and snow, independent of the bump fade)
  if (bedTilt != 0.0) ln = normalize(ln + (bedDir - n * dot(bedDir, n)) * bedTilt * rockW);
  // snow on walls: soft accumulation where the (bumped) surface faces up, thicker in gullies, thinning on the steepest
  // rock so the rock detail shows through; never a cut-out patch
  float snow = 0.0;
  if (h > uSnowLine - 900.0 && rockW > 0.01) {
    vec2 xzs = xz + vW.y * vec2(0.6, 0.8);
    float nz = vnoise(xzs * 0.004) * 1.4 + vnoise(xzs * 0.016) * 0.6 - 1.0;
    float alt = smoothstep(uSnowLine - 700.0, uSnowLine + 300.0, h + nz * 250.0);
    vec3 ns = normalize(mix(normalize(vN), n, 0.5));                    // smooth geometry (mesh + half the relief / gully normal): no texture-bump blotches
    float up = ns.y + 0.1 * (rockH - 0.5) + 0.05 * (vnoise(pc * 0.05) - 0.5);   // geometry first: texture/noise terms made blotches
    float aw = clamp(fwidth(up) * 1.5, 0.03, 0.3);                       // threshold width >= 1.5 px: crisp but never dither
    ledge = max(smoothstep(0.48 - aw, 0.48 + aw, up), bedLedge * smoothstep(0.2, 0.3, ns.y));   // (thin ledge bands aliased into dotted fingerprint lines: removed)
    float gully = smoothstep(-0.03, -0.18, vCurv) * smoothstep(0.2, 0.5, slope);
    snow = clamp((ledge * 0.85 + gully * 0.5) * max(alt, snowCand * 0.5), 0.0, 1.0) * rockW;
    float aw2 = clamp(fwidth(ns.y) * 1.5, 0.03, 0.3);
    snow = max(snow, smoothstep(0.55 - aw2, 0.55 + aw2, ns.y) * smoothstep(uSnowLine + 350.0, uSnowLine + 450.0, h + nz * 120.0) * rockW);   // summit and high ledges
    snow = smoothstep(0.3, 0.6, snow * (0.55 + 0.45 * smoothstep(0.25, 0.55, slope)));   // lying snow covers fully (no blue wash)
    vec4 Sn = matS(7.0, pc, 9.0, wv);
    alb = mix(alb, Sn.rgb * (0.95 + 0.08 * rockH), snow);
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
  float wallL = smoothstep(0.62, 0.3, slope);
  if (wallL > 0.0) {
    tl = mix(tl, vec2(terrainLightCoarse(vW).r, 1.0), wallL);
  }
  float sh = tl.r;
  float cv = vCurv * (1.0 - wsel);   // per-vertex curvature is noise on the tall sliver triangles of a wall
  float ao = tl.g * clamp(1.0 + cv * 1.5, 0.72, 1.08);
  // walls: sky light follows the rock's own relief (bump deviation from the mesh normal), so ledges and gullies read in shade
  ao *= mix(1.0, 0.62 + 0.5 * clamp(ln.y - n.y + 0.45, 0.0, 1.0), wallL);
  vec3 lightF = reliefLight(ln, sh, ao);
  lightF += vec3(0.08, 0.075, 0.065) * rockW * (1.0 - max(ln.y, 0.0)) * (1.0 - 0.6 * sh);   // light bounced off the valley and snow onto shaded walls
  vec3 col = alb * lightF;
  vec3 V = normalize(uCamPos - vW);
  // snow sheen only, broad and weak, from the smoothed normal (bumped normals made rock and snow glitter: 'reflective')
  col += uSunCol * pow(max(dot(reflect(-uSunDir, normalize(mix(ln, n, 0.6))), V), 0.0), 10.0) * sh * 0.03 * (snow + (mat == 7 ? 1.0 : 0.0));
  // ---- water (lakes, rivers): vector-tile mask, or the known lake levels ----
  float water = max(m.r, step(min(abs(h - uLakes.x), abs(h - uLakes.y)), 0.9) * step(0.9995, slope) * (1.0 - hasMask));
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
      vec3 milk = vec3(0.105, 0.13, 0.12) * (0.85 + 0.3 * rip) * reliefLight(vec3(0.0, 1.0, 0.0), sh, 1.0);
      vec3 foamC = vec3(0.55, 0.58, 0.58) * reliefLight(vec3(0.0, 1.0, 0.0), sh, 1.0);
      vec3 rc = mix(mix(milk, refl, clamp(fres * 0.45 + 0.05, 0.0, 1.0)), foamC, foam * 0.8);
      col = mix(mix(deep, refl, clamp(fres + 0.2, 0.0, 1.0)), rc, river);
      col += uSunCol * pow(max(dot(R, uSunDir), 0.0), 300.0) * 3.0 * sh * (1.0 - 0.8 * river);
    } else {
    col = mix(deep, refl, clamp(fres + 0.2, 0.0, 1.0));
    col += uSunCol * pow(max(dot(R, uSunDir), 0.0), 300.0) * 3.0 * sh;
    }
  }
  col = aerial(col, vW, uCamPos);
  if (uDbg > 0.5) {
    int d = int(uDbg + 0.5);
    col = d == 1 ? vec3(sh) : d == 2 ? vec3(ao) : d == 3 ? hint : d == 4 ? ln * 0.5 + 0.5 : d == 5 ? lightF * 0.5 : d == 6 ? vec3(rockW, snow, 0.0) : d == 8 ? vec3(relW, hasRelief, rockW) : alb;
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// Ground materials, generated once (no aerial photo detail anywhere): a 256 px tileable texture per material in one
// array texture, RGB albedo (sRGB) + A height (bump through screen-space derivatives). The low-passed SWISSIMAGE (~30 m)
// only shifts each material's hue and brightness per place (MAT_MEAN is the material's own mean, divided out).
// 0 meadow grass, 1 forest floor, 2 field soil, 3 asphalt, 4 gravel, 5 scree, 6 rock (greyscale), 7 snow, 8 paving
export const MAT = { GRASS: 0, FOREST: 1, SOIL: 2, ASPHALT: 3, GRAVEL: 4, SCREE: 5, ROCK: 6, SNOW: 7, PAVING: 8 };
const MAT_MEAN = [];
let _gtex = null;
let _noise = null;
function noiseTex() {
  if (_noise) return _noise;
  const N = 256, d = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) { let h = Math.imul(i ^ 0x9E3779B9, 0x85EBCA6B); h ^= h >>> 13; h = Math.imul(h, 0xC2B2AE35); h ^= h >>> 16; d[4 * i] = h & 255; d[4 * i + 1] = (h >>> 8) & 255; d[4 * i + 2] = (h >>> 16) & 255; d[4 * i + 3] = 255; }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true;
  return (_noise = t);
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
  loadCC0();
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
function reliefImg(k) {
  if (!reliefImgs.has(k)) {
    if (reliefImgs.size > 160) reliefImgs.delete(reliefImgs.keys().next().value);
    reliefImgs.set(k, fetch(`${RELIEF_URL}${k}.png`).then((r) => (r.ok ? r.blob() : null)).then((b) => b && createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })).catch(() => null));
  }
  return reliefImgs.get(k);
}
async function reliefCanvas(n, mx0, mx1, my0, my1) {
  const steep = (n.maxH - n.minH) / Math.max(n.size, 1) > 0.25;
  if (n.z < 12 || (n.z === 12 && !steep)) return null;
  if (!reliefIndex) reliefIndex = fetch(`${RELIEF_URL}index.json`).then((r) => (r.ok ? r.json() : [])).then((a) => new Set(a)).catch(() => new Set());
  const idx = await reliefIndex;
  const Ea = n.box.min.x + E0, Eb = n.box.max.x + E0, Na = N0 - n.box.max.z, Nb = N0 - n.box.min.z, keys = [];
  for (let e = Math.floor(Ea / 1000); e <= Math.floor(Eb / 1000); e++) for (let k = Math.floor(Na / 1000); k <= Math.floor(Nb / 1000); k++) if (idx.has(`${e}-${k}`)) keys.push([e, k]);
  if (!keys.length) return null;
  const W = n.z <= 13 && steep ? 1024 : n.z >= 14 || steep ? 512 : 256, H = Math.round(W * (my1 - my0) / (mx1 - mx0));
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  const px = (E, N) => { const w = lv95ToWgs(E, N); return [(mercX(w.lon) - mx0) / (mx1 - mx0) * W, (mercY(w.lat) - my0) / (my1 - my0) * H]; };
  const imgs = await Promise.all(keys.map(([e, k]) => reliefImg(`${e}-${k}`)));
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
  vec4 r = texture2D(uRefl, uv);
  return mix(sky, r.rgb, r.a);
}`;

export function makeTerrainMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...U, gtex: { value: groundTextures() }, ctex: CC.tex, hasCC0: CC.on, uNoise: { value: noiseTex() }, uMatMean: { value: MAT_MEAN }, uHintBias: { value: 0 }, uHintRect: { value: new THREE.Vector4(0, 0, 1, 1) }, uParcelCol: { value: PARCEL_COL.map((c) => new THREE.Vector3(...c)) }, relief: { value: null }, hasRelief: { value: 0 }, uTileM: { value: 1000 }, map: { value: null }, mask: { value: null }, hasMask: { value: 0 }, lc: { value: null }, hasLC: { value: 0 }, uLcSize: { value: new THREE.Vector2(256, 256) }, uRefl: reflTexUniform, uReflMat: reflMatUniform, uReflOn: reflOn },
    vertexShader: TERRAIN_VERT,
    fragmentShader: TERRAIN_FRAG.replace('/*REFL*/', REFL), side: THREE.FrontSide,
  });
}
export const reflection = { tex: reflTexUniform, mat: reflMatUniform, on: reflOn };

// height-only material for the shadow heightmap pass (no curvature, writes world y)
// Out-of-frustum cover tiles are coarse (stopped early in the quadtree) and sit metres above the real valley floor; in the
// shadow heightmap they became raised plates casting straight-edged shadows onto the visible tiles (fields200). They are
// drawn lowered by their geometric error so they still shade from big relief but never from their tile edges.
export const heightMatLow = new THREE.ShaderMaterial({
  uniforms: { uOff: { value: 0 } },
  vertexShader: `uniform float uOff; varying float vY; void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vY = wp.y - uOff; gl_Position = projectionMatrix * viewMatrix * vec4(wp.x, vY, wp.z, 1.0); }`,
  fragmentShader: `varying float vY; void main(){ gl_FragColor = vec4(vY, 0.0, 0.0, 1.0); }`,
  side: THREE.DoubleSide,
});
export const coverDrop = (z) => (z >= 14 ? 0 : Math.min(150, 1.5 * geCache(z)));   // fine near ring tiles are exact
export const heightMat = new THREE.ShaderMaterial({
  vertexShader: `varying float vY; void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vY = wp.y; gl_Position = projectionMatrix * viewMatrix * wp; }`,
  fragmentShader: `varying float vY; void main(){ gl_FragColor = vec4(vY, 0.0, 0.0, 1.0); }`,
  side: THREE.DoubleSide,
});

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
const RING_M = +(new URLSearchParams(location.search).get('ring') ?? 10000);
const ROUGH = +(new URLSearchParams(location.search).get('rough') ?? 1.0);
export const LAKE_LEVELS = [557.8, 563.7];

export class Terrain {
  constructor(scene, opts = {}) {
    this.scene = scene;
    this.group = new THREE.Group(); scene.add(this.group);
    this.nodes = new Map(); this.roots = [];
    this.inflight = 0; this.maxInflight = 8; this.queue = new Map();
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
    this.drawn = []; this.hmCover = [];
    for (const r of this.roots) this.visit(r);
    for (const m of this.drawn) m.visible = true;
    this.pump();
    if (this.frame % 120 === 0) this.evict();
    this.stats.tiles = this.drawn.length;
  }

  dist(n) {
    // curvature: far boxes sit lower than their nominal heights
    const b = this._b.copy(n.box), c = this.cam;
    const dx = Math.max(b.min.x - c.x, 0, c.x - b.max.x), dz = Math.max(b.min.z - c.z, 0, c.z - b.max.z);
    const drop = (dx * dx + dz * dz) / 12742000;
    b.min.y -= drop; b.max.y -= drop;
    return { d: Math.max(b.distanceToPoint(c), 1), b };
  }

  visit(n) {
    n.used = this.frame;
    const { d, b } = this.dist(n);
    if (!this.frustum.intersectsBox(b)) {
      // playtest: turning the camera stalled while out-of-view tiles streamed in. Keep a ring of lower-resolution tiles
      // loaded behind and beside the camera (1/4 of the in-view error budget, within RING_M), low priority.
      // within NEAR_ALL the cut is chosen by distance alone (same error budget as in view): turning only changes which
      // loaded tiles are drawn, never what is requested or built (Alain: frame rate drops for as long as the camera turns)
      // beyond it, the same distance-only rule with the far budget (FAR_K) in every direction up to RING_M: in-view and
      // out-of-view tiles get the same cut, so a turn requests nothing (perf agent: 37-55 tile requests per turn before)
      const near = d < NEAR_ALL;
      const rough = n.state === 2 || n.parent ? 1 + ROUGH * Math.min(2, (n.maxH - n.minH) / Math.max(n.size, 1)) : 1;
      const sseO = geCache(n.z) * this.K / d * rough * (near ? 1 : FAR_K);
      if (sseO > this.maxSSE && n.z < this.maxZ(n) && !n.leaf) {   // no distance cap: far peaks seen on a turn are already loaded
        if (!n.children) n.children = [0, 1, 2, 3].map((i) => {
          const c = new Node(n.z + 1, 2 * n.x + (i & 1), 2 * n.y + (i >> 1), n); this.nodes.set(c.key, c); return c;
        });
        if (n.children.every((c) => c.state === 2)) { for (const c of n.children) this.visit(c); return; }
        for (const c of n.children) this.request(c, sseO * (near ? 0.5 : 0.2));
      }
      if (n.state === 2) this.hmCover.push(n.mesh); else if (!n.parent) this.request(n, 0.01);
      return;
    }
    // swisstopo's nominal error (geCache) holds for gentle ground; on walls the decimated mesh loses far more (z14 edges
    // ~20 m), so steep tiles count their relief: ?rough=0 turns it off
    const rough = n.state === 2 || n.parent ? 1 + ROUGH * Math.min(2, (n.maxH - n.minH) / Math.max(n.size, 1)) : 1;
    const sse = geCache(n.z) * this.K / d * rough * (d < NEAR_ALL ? 1 : FAR_K);
    if (sse > this.maxSSE && n.z < this.maxZ(n) && !n.leaf) {
      if (!n.children) n.children = [0, 1, 2, 3].map((i) => {
        const c = new Node(n.z + 1, 2 * n.x + (i & 1), 2 * n.y + (i >> 1), n); this.nodes.set(c.key, c); return c;
      });
      let ready = true;
      for (const c of n.children) {
        if (c.state === 2) continue;
        if (!this.frustum.intersectsBox(this.dist(c).b)) continue;
        ready = false; this.request(c, sse);
      }
      if (ready) { for (const c of n.children) this.visit(c); return; }
    }
    if (n.state === 2) { this.drawn.push(n.mesh); return; }
    this.request(n, sse + 1);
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
      if (n.z > ROOT_Z && n.state === 2 && n.used < old) {
        this.group.remove(n.mesh); n.mesh.geometry.dispose();
        n.mesh.material.uniforms.map.value?.dispose(); n.mesh.material.uniforms.mask.value?.dispose(); n.mesh.material.uniforms.lc.value?.dispose(); n.mesh.material.uniforms.relief.value?.dispose(); n.mesh.material.dispose();
        n.fieldObjs?.dispose?.(); n.fieldObjs = undefined; n.lc = null; n.imgCanvas = null;
        n.mesh = null; n.state = 0; n.trees?.dispose?.(); n.trees = null;
      }
    }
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
    const W = Math.max(32, Math.min(512, Math.round(128 * 2 ** (Z - n.z)))), H = Math.round(W * (my1 - my0) / (mx1 - mx0));
    // padded by PAD px on every side so the shader's mip blur matches across tile edges (no seams)
    const PAD = 8, dx = (mx1 - mx0) / W, dy = (my1 - my0) / H;
    const imgPromise = this.composite(Z, mx0 - PAD * dx, mx1 + PAD * dx, my0 - PAD * dy, my1 + PAD * dy, W + 2 * PAD, H + 2 * PAD, n);
    const maskPromise = n.z >= 11 ? this.mask(n, mx0, mx1, my0, my1) : Promise.resolve(null);
    const buf = await tPromise;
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
    const [canvas, mask, lcr, rel] = await Promise.all([imgPromise, maskPromise, lcPromise, reliefPromise]);
    const mat = makeTerrainMaterial();
    const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
    mat.uniforms.map.value = tex;
    if (rel) {
      const rt = new THREE.CanvasTexture(rel); rt.colorSpace = THREE.NoColorSpace; rt.premultiplyAlpha = false; rt.anisotropy = 4;
      rt.generateMipmaps = true; rt.minFilter = THREE.LinearMipmapLinearFilter;
      mat.uniforms.relief.value = rt; mat.uniforms.hasRelief.value = 1;
    }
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
    const g = cv.getContext('2d');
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
