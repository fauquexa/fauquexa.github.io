// Roads, rails, paths, markings and street furniture, streamed per 1 km LV95 tile from data/roads/ (tools/roads_tile.py).
// Photoreal: the ribbons are the SWISSIMAGE photo (value kept, meadow-green bleed removed) plus near-camera detail
// (asphalt wear, setts, markings); they exist only near the camera and dissolve into the photo between 120 and 250 m,
// so from the air you see exactly the photo. Footpaths, trails, farm tracks and parking lots are never drawn (photo is better).
// Every vertex is re-draped on the terrain mesh actually drawn, then raised where the terrain pokes up between vertices
// (conservative drape), plus a per-layer pull toward the camera and polygon offset: no sawtooth, no z-fighting.
// Thin painted lines keep >= 1 px and blend by coverage (no sparkle, no dither). One draw call per tile + one per furniture kind.
// Data © OpenStreetMap contributors (ODbL) · heights © swisstopo.
import * as THREE from 'three';
import { U, CURV_VERT, ATMOS, SHADOW } from './shaders.js';
import { E0, N0, lv95ToWgs, mercX, mercY } from './geo.js';
import { StreetFurniture } from './streetfurniture.js?v=3';

const CUTLID = +(new URLSearchParams(location.search).get('cutlid') ?? 1);
// writes the far depth wherever the lid covers (depthFunc Always): the cut geometry drawn next is then never hidden by the
// terrain that fills the underpass; no colour
const LID_MAT = new THREE.ShaderMaterial({
  vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: 'void main() { gl_FragDepth = 1.0; gl_FragColor = vec4(0.0); }',
  depthFunc: THREE.AlwaysDepth, depthWrite: true, colorWrite: false, side: THREE.DoubleSide });
const BASE = new URL('./data/roads/', import.meta.url).href;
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
  [0x9d9b96, 2, 0],   //  8 SIDEWALK
  [0xc9c8c2, 2, 0],   //  9 KERB
  [0xeeeeea, 3, 0],   // 10 WHITE
  [0xf2c21b, 3, 0],   // 11 YELLOW
  [0x8d8578, 0, 3],   // 12 BALLAST (+ sleepers)
  [0x5b5753, 3, 0],   // 13 RAIL
  [0xb9bec2, 2, 0],   // 14 GUARD
  [0xa7a39a, 2, 0],   // 15 CONCRETE
  [0x6e6c69, 1, 0],   // 16 PARKING
  [0xaaa59b, 1, 5],   // 17 STEPS
  [0xeeeeea, 3, 1],   // 18 WHITE_DASH
  [0xf2c21b, 3, 2],   // 19 YELLOW_ZEBRA
  [0xeeeeea, 3, 4],   // 20 WHITE_DASH_SHORT
  [0xb4b1aa, 1, 0],   // 21 FOOTWAY
  [0x9b6a5c, 1, 0],   // 22 CYCLE
  [0x4a4643, 3, 0],   // 23 RACK
  [0x7f6e57, 0, 6],   // 24 TRACK_RUT
  [0xe4e4e0, 3, 0],   // 25 BAYLINE
  [0x8f959a, 2, 0],   // 26 POST
  [0x9d998f, 2, 0],   // 27 PIER
  [0xa8987e, 0, 0],   // 28 PATH_FAINT
  [0x8f8a82, 1, 8],   // 29 PAVERS (paving stones, running bond along the street)
  [0xeeeeea, 3, 18],  // 30 PARK_WHITE  on-street bays
  [0x2f6fd0, 3, 18],  // 31 PARK_BLUE   (blue zone, parking disc)
  [0xf2c21b, 3, 18],  // 32 PARK_YELLOW (reserved / private)
  [0xeeeeea, 3, 10],  // 33 TEXT_STOP
  [0xf2c21b, 3, 11],  // 34 TEXT_BUS
  [0xf2c21b, 3, 9],   // 35 BUS_ZIGZAG
  [0xeeeeea, 3, 12],  // 36 ARROW_T
  [0xeeeeea, 3, 13],  // 37 ARROW_L
  [0xeeeeea, 3, 14],  // 38 ARROW_R
  [0xeeeeea, 3, 15],  // 39 ARROW_LT
  [0xeeeeea, 3, 16],  // 40 ARROW_RT
  [0xeeeeea, 3, 17],  // 41 ARROW_LR
  [0x4e4c48, 2, 20],  // 42 EDGE (crisp edge seam: the photo darkened, blended by coverage)
];
PAL[3] = [0x928777, 1, 7];   // SETT: cobbles / Bogenpflaster

const lin = (h) => { const c = new THREE.Color(h); return `${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)}`; };
const VERT = /* glsl */`
${CURV_VERT}
attribute vec4 aExt;   // ex, ey (unit perpendicular, LV95 east/north), half width (0 = rigid), v (-1..1 across)
attribute float aU;    // metres along (strips)
attribute float aPal;
attribute vec2 aPhoto;
uniform float uPhotoMix[48];
varying vec2 vPhoto;
varying float vPhotoMix;
uniform vec4 uPal[48];
uniform float uPat[48];
uniform float uPx;     // minimum strip half width per metre of distance (keeps trails ~1.5 px wide)
uniform float uPull;
uniform float uHw0[48]; // true half width of thin painted lines / rails / edge seams (never-widen strips)
varying vec3 vW, vN, vC;
varying float vU, vV, vPat, vD, vCov;
varying vec2 vDir;
void main() {
  vDir = vec2(aExt.x, -aExt.y);
  int pi = int(aPal + 0.5);
  if (uHw0[pi] < 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }   // not drawn: the photo is better there
  vPhoto = aPhoto; vPhotoMix = uPhotoMix[pi];
  vec4 pal = uPal[pi];
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec3 toC = uCamPos - wp.xyz; float d = length(toC);
  vCov = 1.0;
  if (aExt.z > 0.0) {
    float ex = max(0.0, d * uPx - aExt.z);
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
  vW = wp.xyz; vN = normalize(mat3(modelMatrix) * normal); vC = pal.rgb;
  vU = aU; vV = aExt.w; vPat = uPat[pi]; vD = d;
  gl_Position = projectionMatrix * viewMatrix * curved(wp);
}`;
const FRAG = /* glsl */`
uniform vec3 uCamPos;
varying vec3 vW, vN, vC;
varying float vU, vV, vPat, vD, vCov;
varying vec2 vDir;
varying vec2 vPhoto;
varying float vPhotoMix;
uniform sampler2D uPhoto;
uniform float uPhotoOn;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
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
// Generated, photoreal surfaces (no aerial photo): asphalt = palette value x macro patchiness (25 m, 4 m) x aggregate grain,
// darker patch repairs and crack-seal lines, wheel tracks / oil stripe (pattern 19). Unpaved = warm base x mottling x
// stones speckle. Every term is filtered by pixel size, so the far road is the average colour, never noise or moire.
vec3 asphaltCol(vec3 c, vec2 p, float fw) {
  float macro = fbmF(p, 26.0, fw), mid = fbmF(p + 50.0, 3.5, fw);
  float grain = mix(0.5, h21(floor(p / 0.05)), 1.0 - smoothstep(0.02, 0.08, fw));
  vec3 col = c * (0.84 + 0.30 * macro) * (0.93 + 0.14 * mid) * (0.94 + 0.12 * grain);
  // patch repairs: darker, fresher rectangles every ~30 m (rare), crack-seal tar lines
  vec2 cell = floor(p / 9.0); float pr = h21(cell + 7.7);
  vec2 q = fract(p / 9.0) - 0.5;
  float patchy = step(0.88, pr) * step(abs(q.x), 0.18 + 0.2 * h21(cell)) * step(abs(q.y), 0.14 + 0.2 * h21(cell + 1.3));
  col *= 1.0 - 0.09 * patchy * (1.0 - smoothstep(0.2, 1.5, fw));
  float crack = abs(vn(p * 0.35 + 3.1) - 0.5);
  col *= 1.0 - 0.28 * (1.0 - smoothstep(0.0, 0.012 + fw * 0.05, crack)) * step(0.55, vn(p * 0.05)) * (1.0 - smoothstep(0.05, 0.25, fw));
  return col;
}
vec3 unpavedCol(vec3 c, vec2 p, float fw) {
  float mot = fbmF(p, 8.0, fw);
  float st = h21(floor(p / 0.06)), stv = 1.0 - smoothstep(0.03, 0.12, fw);
  vec3 col = c * (0.80 + 0.36 * mot);
  col *= mix(1.0, 0.75 + 0.5 * st, stv);
  return col;
}
void main() {
  vec3 base = vC;
  int pi0 = int(vPat + 0.5);
  float mpp = max(length(fwidth(vW.xz)), 1e-3);            // metres per pixel
  vec2 wp2 = vW.xz;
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
  else if (pat == 5) { base *= 0.82 + 0.18 * step(0.5, fract(vU / 0.32)); }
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
    float ac = vU - 300.0, aa = abs(ac);
    float far = clamp(fw * 3.0 - 0.3, 0.0, 1.0);      // fw ~ metres per pixel here: details fade out with distance
    // lanes ~3.2 m: wheel tracks lighter at 0.75 m either side of the lane centre, oil stripe darker at the centre
    float lc = abs(aa - 1.6);
    float wheel = exp(-pow((abs(lc - 0.78)) / 0.28, 2.0));
    float oil = exp(-pow(lc / 0.32, 2.0)) * step(aa, 3.4);
    vec2 wp = vW.xz;
    float nlo = h21(floor(wp / 7.0)), nhi = h21(floor(wp / 0.6));
    float ptch = step(0.86, nlo) * (0.5 + 0.5 * h21(floor(wp / 7.0) + 3.1));
    float m = 1.0 + 0.07 * wheel - 0.10 * oil - 0.06 * ptch + 0.05 * (nhi - 0.5);
    base *= mix(m, 1.0, far * 0.8);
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
  // full sun + sky light (generated materials are unlit albedo); faint sun sheen on asphalt at grazing angles
  float sh = terrainShadow(vW, vec3(0.0, 1.0, 0.0));
  float ndl = max(dot(n, uSunDir), 0.0);
  vec3 col = base * (uSunCol * ndl * sh + uAmbient * (0.62 + 0.38 * max(n.y, 0.0)));
  if (paved) {
    vec3 V = normalize(uCamPos - vW);
    float spec = pow(max(dot(reflect(-uSunDir, n), V), 0.0), 12.0);
    col += uSunCol * spec * sh * 0.05;
  }
  col = aerial(col, vW, uCamPos);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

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
  const pos = new Float32Array(nv * 3), ext = new Float32Array(nv * 4), u = new Float32Array(nv), pal = new Float32Array(nv), lx = new Float32Array(nv), ly = new Float32Array(nv), lift = new Float32Array(nv), vfl = new Uint8Array(nv);
  for (let i = 0; i < nv; i++) {
    const b = vb + i * VS;
    const x = dv.getUint16(b, true) / 10, y = dv.getUint16(b + 2, true) / 10, z = zbase + dv.getUint16(b + 4, true) * zstep;
    pos[3 * i] = x; pos[3 * i + 1] = z; pos[3 * i + 2] = -y; lx[i] = x; ly[i] = y;
    const pb = dv.getUint8(b + 6); pal[i] = pb & 63; vfl[i] = pb >> 6; const hw = dv.getUint8(b + 7);   // flags: 1 rigid, 2 cut floor
    ext[4 * i] = dv.getInt8(b + 8) / 127; ext[4 * i + 1] = dv.getInt8(b + 9) / 127; ext[4 * i + 2] = (hw & 127) * 0.1; ext[4 * i + 3] = hw & 128 ? -1 : 1;
    u[i] = dv.getUint16(b + 10, true) / 100;
    lift[i] = VS === 14 ? dv.getInt16(b + 12, true) / 100 : 0;
  }
  const furn = [];
  for (let i = 0; i < nf; i++) {
    const b = o + i * 10;
    furn.push({ kind: dv.getUint8(b), variant: dv.getUint8(b + 1), lx: dv.getUint16(b + 2, true) / 10, ly: dv.getUint16(b + 4, true) / 10,
      h: zbase + dv.getUint16(b + 6, true) * zstep, yaw: dv.getUint8(b + 8) / 256 * Math.PI * 2 });
  }
  return { E, N, G, grid, nv, pos, ext, u, pal, idx, lod, furn, lx, ly, lift, vfl };
}

// point-in-triangle over a terrain node, accelerated by a 16x16 bucket grid cached on the node
function bucketHeight(n, x, z) {
  let B = n._rb;
  if (!B) {
    const P = n.qm.pos, I = n.qm.idx; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < n.qm.n; i++) { const px = P[3 * i], pz = P[3 * i + 2]; if (px < x0) x0 = px; if (px > x1) x1 = px; if (pz < z0) z0 = pz; if (pz > z1) z1 = pz; }
    const K = 16, gx = K / (x1 - x0 + 1e-3), gz = K / (z1 - z0 + 1e-3), cells = Array.from({ length: K * K }, () => []);
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      const i0 = Math.max(0, Math.floor((Math.min(P[a], P[b], P[c]) - x0) * gx)), i1 = Math.min(K - 1, Math.floor((Math.max(P[a], P[b], P[c]) - x0) * gx));
      const j0 = Math.max(0, Math.floor((Math.min(P[a + 2], P[b + 2], P[c + 2]) - z0) * gz)), j1 = Math.min(K - 1, Math.floor((Math.max(P[a + 2], P[b + 2], P[c + 2]) - z0) * gz));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) cells[j * K + i].push(t);
    }
    B = n._rb = { x0, z0, gx, gz, K, cells };
  }
  const i = Math.floor((x - B.x0) * B.gx), j = Math.floor((z - B.z0) * B.gz);
  if (i < 0 || j < 0 || i >= B.K || j >= B.K) return null;
  const P = n.qm.pos, I = n.qm.idx;
  for (const t of B.cells[j * B.K + i]) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const x0 = P[a], z0 = P[a + 2], x1 = P[b], z1 = P[b + 2], x2 = P[c], z2 = P[c + 2];
    const det = (z1 - z2) * (x0 - x2) + (x2 - x1) * (z0 - z2);
    if (det === 0) continue;
    const l0 = ((z1 - z2) * (x - x2) + (x2 - x1) * (z - z2)) / det, l1 = ((z2 - z0) * (x - x2) + (x0 - x2) * (z - z2)) / det, l2 = 1 - l0 - l1;
    if (l0 >= -1e-6 && l1 >= -1e-6 && l2 >= -1e-6) return l0 * P[a + 1] + l1 * P[b + 1] + l2 * P[c + 1];
  }
  return null;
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
    this.uniforms = { ...U, uPal: { value: pal }, uPat: { value: pat }, uPx: { value: 0.0006 }, uPull: { value: 1 }, uPhotoMix: { value: pmix }, uHw0: { value: hw0 }, uPhoto: { value: null }, uPhotoOn: { value: 0 } };
    this.photo = opts.photo === true;   // Alain: no aerial photo on screen; generated materials only (photo kept as an option)
    this.base = opts.base || BASE;
    this.mat = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, extensions: { derivatives: true } });
    this.furniture = new StreetFurniture(scene);
    this.tiles = new Map();          // id -> { state, mesh, data, corr, cver, d }
    this.index = null; this.inflight = 0; this.t = 0; this.furnDirty = false; this.furnKey = '';
    this.radius = opts.radius || 0; this.on = true; this.furnRadius = opts.furnRadius || 1400;
    this.stats = { tiles: 0, tris: 0, furn: 0 };
    fetch(this.base + 'index.json').then((r) => r.ok ? r.json() : { tiles: [] }).then((j) => { this.index = j.tiles.map((t) => { const [e, n] = t.split('-').map(Number); return { id: t, E: e * 1000, N: n * 1000 }; }); })
      .catch(() => { this.index = []; });
  }

  get busy() { return !this.index || this.inflight > 0 || this.photoInflight > 0; }

  // Underpass cuts: the swisstopo terrain mesh fills a short underpass at track level, so inside each lid outline (from
  // roads_tile.py) the terrain's depth is cleared and the cut (floor, walls, deck, rails: rigid vertices) drawn again on
  // top. Interim until the ground shader discards inside roads.holes itself (then ?cutlid=0). Only within 350 m.
  buildCut(s) {
    if (!s.mesh || !s.lids || !s.lids.length || s.cut || CUTLID === 0) return;
    const d = s.data, F = d.vfl, I = d.idx, sel = [];
    for (let t = 0; t < I.length; t += 3) if ((F[I[t]] | F[I[t + 1]] | F[I[t + 2]]) & 1) sel.push(I[t], I[t + 1], I[t + 2]);
    const g0 = s.mesh.geometry, g = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'aExt', 'aU', 'aPal', 'aPhoto']) if (g0.attributes[k]) g.setAttribute(k, g0.attributes[k]);
    g.setIndex(sel); g.boundingSphere = g0.boundingSphere;
    const zm = new THREE.Mesh(g, s.mesh.material); zm.renderOrder = 61; zm.matrixAutoUpdate = false;
    const pos = [], idx = [];
    for (const L of s.lids) {
      const pts = L.ring.map(([x, y]) => new THREE.Vector2(x, y)), base = pos.length / 3;
      for (const p of pts) pos.push(p.x, L.z, -p.y);
      for (const t of THREE.ShapeUtils.triangulateShape(pts, [])) idx.push(base + t[0], base + t[1], base + t[2]);
    }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); lg.setIndex(idx); lg.computeBoundingSphere();
    const lid = new THREE.Mesh(lg, LID_MAT); lid.renderOrder = 60; lid.castShadow = false;
    lid.position.y = s.corrMed || 0;
    s.cut = { zm, lid, c: lg.boundingSphere.center.clone() };
    s.mesh.add(lid); s.mesh.add(zm);
  }

  update(camera, agl = 300) {
    if (!this.index) return;
    const now = performance.now();
    const cE = camera.position.x + E0, cN = N0 - camera.position.z;
    const R = this.radius || Math.min(5200, Math.max(2200, 1600 + agl * 1.6));
    if (now - this.t > 400) {
      this.t = now;
      const want = [];
      for (const t of this.index) {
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
          if (s.lodSet !== lod) { s.mesh.geometry.setDrawRange(0, s.data.lod[lod]); s.lodSet = lod; }
        }
      }
      for (const [id, s] of this.tiles) if (!keep.has(id) && (s.d = Math.hypot(Math.max(0, Math.abs(s.t.E + 500 - cE) - 500), Math.max(0, Math.abs(s.t.N + 500 - cN) - 500))) > R + 700) this.drop(id, s);
      // furniture set = tiles within furnRadius
      const fk = want.filter(([d]) => d < this.furnRadius).map(([, t]) => t.id).filter((id) => this.tiles.get(id)?.state === 2).join(',');
      if (fk !== this.furnKey) { this.furnKey = fk; this.furnDirty = true; }
    }
    // Nothing here depends on the view direction (Alain: frame rate drops while turning). Re-drape a tile only when the
    // terrain nodes under it change: the view-independent cover (drawn + out-of-view ring, terrain.js picks the near cut
    // by distance alone), checked on the 400 ms tick; the work runs sliced in the shared scheduler (window.sched).
    if (this.sigDue || this.terrain.version !== this.sigVer) {
      if (!(now - this.sigT < 400)) {
        this.sigT = now; this.sigVer = this.terrain.version; this.sigDue = false;
        const turning = !!(window.sched && window.sched.turning), cov = this.coverNodes();
        for (const s of this.tiles.values()) {
          if (s.state !== 2 || s.fitJob) continue;
          if (turning && s.fitted && s.d > 900) { this.sigDue = true; continue; }   // far tiles wait until the turn ends
          const sig = this.tileSig(s, cov);
          if (sig !== s.sig) this.queueFit(s, sig, cov);
        }
      }
    }
    for (const s of this.cutTiles()) {
      const c = s.cut, dx = camera.position.x - (s.mesh.position.x + c.c.x), dz = camera.position.z - (s.mesh.position.z + c.c.z);
      const on = dx * dx + dz * dz < 350 * 350; c.lid.visible = on; c.zm.visible = on; c.lid.position.y = s.corrMed || 0; c.lid.updateMatrix();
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

  cutTiles() { const out = []; for (const s of this.tiles.values()) if (s.cut && s.state === 2) out.push(s); return out; }
  // run fn in the shared per-frame budget (scheduler.js) when present, else now
  schedule(fn, prio, name) {
    const S = window.sched;
    if (S && !S.off) return S.add(fn, prio, { name });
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
    const gen = this.fitGen(s, this.tileCand(s, cov));
    s.fitJob = this.schedule(() => {
      const t0 = performance.now();
      for (;;) {
        const r = gen.next();
        if (r.done) {
          s.fitJob = null; s.sig = sig;
          if (r.value && s.d < this.furnRadius) this.furnDirty = true;
          return false;
        }
        if (performance.now() - t0 > 0.7) return true;
      }
    }, 5 - Math.min(4, s.d / 1000), 'roads-fit');
  }

  load(s) {
    s.state = 1; this.inflight++;
    fetch(this.base + 's/' + s.t.id + '.json').then((r) => (r.ok ? r.json() : [])).catch(() => []).then((j) => {   // bus stop names, underpass lids
      s.stops = Array.isArray(j) ? j : (j.stops || []); s.lids = Array.isArray(j) ? [] : (j.lids || []);
      if (s.state === 2) { this.furnDirty = true; this.buildCut(s); }
    });
    fetch(this.base + 'r/' + s.t.id + '.bin').then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
      .then((buf) => {
        if (s.state !== 1) return;
        const d = parse(buf); s.data = d;
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(d.pos, 3));
        g.setAttribute('aExt', new THREE.BufferAttribute(d.ext, 4));
        g.setAttribute('aU', new THREE.BufferAttribute(d.u, 1));
        g.setAttribute('aPal', new THREE.BufferAttribute(d.pal, 1));
        g.setIndex(new THREE.BufferAttribute(d.idx, 1));
        g.computeVertexNormals();
        d.y0 = d.pos.filter((_, i) => i % 3 === 1);
        // per-tile material sharing every uniform object except the photo
        // polygon offset on top of the per-layer pull: no z-fighting with the terrain at grazing angles
        const mat = new THREE.ShaderMaterial({ uniforms: { ...this.uniforms, uPhoto: { value: null }, uPhotoOn: { value: 0 } }, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide,
          polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
        const pz = this.photoZoom(s.d, 0);
        g.setAttribute('aPhoto', new THREE.BufferAttribute(this.photo ? this.photoUV(d, pz) : new Float32Array(d.nv * 2), 2));
        const m = new THREE.Mesh(g, mat);
        s.photoZ = pz;
        if (this.photo) this.loadPhoto(s, mat, d);
        m.position.set(d.E - E0, 0, -(d.N - N0)); m.matrixAutoUpdate = false; m.updateMatrix(); m.frustumCulled = true;
        g.boundingSphere = new THREE.Sphere(new THREE.Vector3(500, d.grid[(d.G * d.G) >> 1], -500), 760 + (Math.max(...d.grid) - Math.min(...d.grid)));
        m.renderOrder = 2; m.visible = false;
        s.mesh = m; this.buildCut(s); s.state = 2; s.lodSet = -1; s.corr = new Float32Array(d.G * d.G); this.sigDue = true;   // drape it on the next tick
        this.group.add(m); this.stats.tiles++; this.stats.tris += d.idx.length / 3;
      })
      .catch(() => { s.state = 3; })
      .finally(() => { this.inflight--; });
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
    if (s.mesh) { s.mesh.material.dispose(); this.group.remove(s.mesh); s.mesh.geometry.dispose(); this.stats.tiles--; this.stats.tris -= s.data.idx.length / 3; }
    s.state = 4; this.tiles.delete(id);
  }

  // Re-drape the tile on the terrain mesh actually drawn (any LOD): sample it on the file's DTM lattice (31.25 m),
  // take (terrain - DTM) and add its bilinear interpolation to every vertex. Coarse far tiles are matched exactly at
  // the lattice; the fine near tiles differ from the DTM by centimetres. Re-run whenever the terrain version changes.
  *fitGen(s, cand) {
    const d = s.data, G = d.G, step = 1000 / (G - 1), ox = d.E - E0, oz = -(d.N - N0), corr = new Float32Array(G * G);
    const hAt = (x, z) => {
      for (const n of cand) {
        if (x < n.box.min.x || x > n.box.max.x || z < n.box.min.z || z > n.box.max.z) continue;
        const h = bucketHeight(n, x - n.cx, z - n.cz); if (h != null) return h;
      }
      return null;
    };
    let ok = 0;
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
      if (i === 0 && j && (j & 3) === 0) yield;
      const h = hAt(ox + i * step, oz - j * step);
      if (h == null || !isFinite(h)) { corr[j * G + i] = NaN; continue; }
      corr[j * G + i] = Math.max(-150, Math.min(150, h - d.grid[j * G + i])); ok++;
    }
    if (!ok) return false;
    // holes (terrain not loaded there yet): nearest valid neighbour along the row, else the mean
    let m = 0, k = 0; for (const c of corr) if (!isNaN(c)) { m += c; k++; } m /= k;
    for (let i = 0; i < corr.length; i++) if (isNaN(corr[i])) corr[i] = m;
    let delta = 0; for (let i = 0; i < corr.length; i++) delta = Math.max(delta, Math.abs(corr[i] - s.corr[i]));
    if (delta < 0.02 && s.fitted) return false;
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
      if (F && F[v] & 1) a[3 * v + 1] = d.y0[v] + s.corrMed;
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
      if (e > 0.02 && (e < 0.6 || (F && (F[i] & F[j] & 2) && e < 4))) {   // more = a wall / step in the DTM: leave it (cut floors: lift over the drawn mesh)
        if (e > raise[i]) raise[i] = e; if (e > raise[j]) raise[j] = e; }
    }
    // spread each raise over ~6 m (max over 3x3 cells of 2 m) so a surface and the markings painted on it move together
    // (otherwise a raised asphalt triangle could bury its centre line)
    const C = 2, cell = new Map(), key = (i, j) => i * 4096 + j;
    for (let v = 0; v < d.nv; v++) if (raise[v] > 0) {
      const k = key(Math.floor(d.lx[v] / C), Math.floor(d.ly[v] / C));
      if (!(cell.get(k) >= raise[v])) cell.set(k, raise[v]);
    }
    if (cell.size) for (let v = 0; v < d.nv; v++) {
      if (Math.abs(Lf[v]) > 0.4) continue;                                   // bridges stay as built; sidewalks/kerbs move with the road
      const ci = Math.floor(d.lx[v] / C), cj = Math.floor(d.ly[v] / C);
      let r = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const c = cell.get(key(ci + di, cj + dj)); if (c > r) r = c; }
      a[3 * v + 1] += r;
    }
    geoA.array.set(a); geoA.needsUpdate = true;
    s.fitted = true; s.mesh.visible = true;   // hidden until draped on the drawn terrain
    return true;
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
        const h = this.drawnHeight(ox + f.lx, oz - f.ly);
        items.push({ kind: f.kind, variant: f.variant, x: ox + f.lx, y: h != null ? h : f.h + this.corrAt(s, f.lx, f.ly), z: oz - f.ly, yaw: f.yaw });
      }
      for (const st of s.stops || []) {
        const h = this.drawnHeight(ox + st.x, oz - st.y);
        stops.push({ x: ox + st.x, y: h != null ? h : st.z + this.corrAt(s, st.x, st.y), z: oz - st.y, yaw: st.yaw, name: st.name });
      }
    }
    this.furniture.set(items); this.stats.furn = this.furniture.count;
    const sk = stops.map((t) => t.name + t.x.toFixed(0)).join('|');
    if (sk !== this.stopKey) { this.stopKey = sk; this.furniture.setStops(stops); }
  }

  setVisible(v) { this.on = v; this.group.visible = v; this.furniture.group.visible = v; }
}
