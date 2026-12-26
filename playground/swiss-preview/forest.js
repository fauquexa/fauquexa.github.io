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
import { shell, block } from './forestshell.js?v=2';
import * as SH from './shaders.js?v=c1227e';
import { E0, N0 } from './geo.js?v=c1227e';
import { MAP, HAS, covered, coverReady, mapFetch } from './datahost.js?v=c1227e';
import { SPECIES, NV, NVAR, pickSpecies, buildVariants, ATLAS_GLSL, IMP, ImpostorBaker } from './forest_species.js?v=4';   // [qa] v4: neutral bark; [perf] v2: branch-friendly atlas fetch; [objects] v3: tight impostor bounds
const { U, CURV_VERT, ATMOS } = SH;

const DATA = MAP + 'forest/tiles/';
const SW0 = 115, SW1 = 155;           // near mesh -> impostor billboard, per tree somewhere in this band (m)
const FAR0 = 3600, FAR1 = 5000;       // billboard -> canopy, per tree somewhere in this band (m)
const TEX = new URL('./data/tex/', import.meta.url).href;
const THIN0 = 900, KEEP_MIN = 0.35;   // rank thinning of the mid impostors: all kept at THIN0, KEEP_MIN of them by FAR0
const SHELL_R = 8200;                 // 1 km canopy tiles up to here, 4 km blocks beyond HANDR
const HANDR = 7000, BLOCK_R = 60000;
const BLOCKS = MAP + 'forest/blocks/';
const FADE = 0.9;                     // s, grow-in of a freshly decoded tile
const LOOKAHEAD = 4.0;                // s of camera motion to prefetch along
const MAX_FETCH = 6, BUILD_MS = 4;
const HOUSE_DIL = 1.0;                // m around a roof outline (roofs already include the eaves)
// looking straight down from high up, the photo's own trees are the best trees: 3D crowns sink into it
const FU = { uTop: { value: 0 }, uPx: { value: 1150 } };
// [objects] far impostor draw order (see buildFar): thinning buckets
const NBUCK = 15;
const farBucket = (r) => (r < KEEP_MIN ? 0 : Math.min(NBUCK - 1, 1 + Math.floor((r - KEEP_MIN) / 0.05)));
// impostor shader options (A/B: window.__ab.fimp_trim0 / fimp_mip0 drop one live): TRIM tight quads, IMPMIP proper mips
// (the old mip-0 fetches sparkled at distance: sub-pixel white speckle that shimmers in motion; same cost).
// Measured and dropped (same-page A/B, SCRATCH/swiss/perf/OBJECTS_HANDOFF.md): normals fetched after the alpha test,
// aerial perspective per corner, and for the canopy shell aerial per vertex and a far branch: no gain or slower.
const BB_DEFS = { TRIM: 1, IMPMIP: 1 };
function rankPrefix(rk, keep) { let n = 0; for (let i = 0; i < rk.length; i++) if (rk[i] < keep) n++; return n; }

// photo-relative relief light shared with the ground (shaders.js RELIEF); a local copy if shaders.js lacks it
const LIGHT = SH.RELIEF || /* glsl */`
#define PHOTO_GAIN 1.0
vec3 reliefLight(vec3 n, float sh, float ao) {
  float sRef = max(uSunDir.y, 0.3);
  float direct = min(max(dot(n, uSunDir), 0.0) * sh / sRef, 2.1);
  return uSunCol * (1.0 / 3.1) * direct * 0.68 + uAmbient * (1.0 / 0.46) * 0.32 * ao;
}`;

const VSHADOW = /* glsl */`
${SH.CLOUD || 'float cloudShade(vec3 p) { return 1.0; }'}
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
  return (wf > 0.0 ? mix(lc, textureLod(uLightF, f, 0.0).rg, wf) : lc) * vec2(cloudShade(p), 1.0);   // [light] cloud shadow (per vertex)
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

/** a copy of a material without copying its uniforms (they are shared, clone() copied all their textures and warned each time) */
const bare = (m) => { const u = m.uniforms; m.uniforms = {}; const c = m.clone(); m.uniforms = u; return c; };
// ---------------- canopy shell ----------------
const SHELL_VERT = /* glsl */`
${CURV_VERT}
uniform float uBorn, uTime, uTop;
uniform vec3 uSunDir;
${VSHADOW}
// [memory] a grid: x, z and uv follow from the vertex number, a vertex holds the canopy top, the ground and the slope (12 bytes, were 36)
attribute vec2 aTop; attribute vec2 aNor; uniform vec3 uGrid;   // vertices per side, cell, size
varying vec3 vW, vN; varying vec2 vUv; varying float vSh, vD;
void main() {
  float vj = floor((float(gl_VertexID) + 0.5) / uGrid.x), vi = float(gl_VertexID) - vj * uGrid.x;
  vec3 pos = vec3(vi * uGrid.y, aTop.x, vj * uGrid.y); float aGround = aTop.y;
  vec4 wp = modelMatrix * vec4(pos, 1.0);
  float d = length(wp.xyz - uCamPos);
  // buried near the camera (the single trees stand there), crown-base level among the mid impostors, the full crown
  // envelope where the trees have shrunk into it. Grows in with a fresh tile; sinks when looking straight down.
  float k = smoothstep(450.0, 1500.0, d) * mix(0.5, 0.94, smoothstep(2500.0, ${FAR1.toFixed(1)}, d));
  k *= clamp((uTime - uBorn) / ${FADE.toFixed(2)}, 0.0, 1.0) * (1.0 - uTop);
  float g = modelMatrix[3].y + aGround;
  wp.y = mix(g - 3.0, wp.y, k);
  vW = wp.xyz; vN = vec3(aNor.x, sqrt(max(0.0, 1.0 - dot(aNor, aNor))), aNor.y); vUv = pos.xz / uGrid.z; vD = d;
  vSh = treeLight(wp.xyz).r;                                // per vertex (15 m grid)
  gl_Position = projectionMatrix * eyeOf(curved(wp));
}`;
// [bush] Fable art 6 foliage balance + forest-edge feather; ?vegbal=0 = before (A/B)
const VEGBAL = new URLSearchParams(location.search).get('vegbal') !== '0';
const SHELL_FRAG = /* glsl */`
#define VEG_GAIN ${VEGBAL ? '1.5' : '1.0'}   // [bush] mid / far: dark crowns let the additive haze turn them teal; more base value = less haze share
#define VEG_SAT ${VEGBAL ? '0.85' : '1.0'}
uniform sampler2D uCov, uCol;
uniform float uBlock;
uniform vec3 uBroad, uConif;
uniform vec3 uCamPos;
uniform float uDbg;   // [bush]
uniform float uReflPass, uWaterLevel;
varying vec3 vW, vN; varying vec2 vUv; varying float vSh, vD;
uniform sampler2D uHMap; uniform vec4 uHMapRect; uniform mat4 uHMapMat;
${ATMOS}
${LIGHT}
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
void main() {
  if (vD < 420.0) discard;   // buried here anyway, but on cliffs the coarse sheet would float out of the rock (tunnel mouths in gorges)
  vec4 cv = texture2D(uCov, vUv);
  float cover = cv.r, con = cv.g;
  // [bush] Fable art 6: feathered forest edge: the coverage threshold wanders with noise (18 m) and per-crown jitter (6 m),
  // so the edge breaks into bays, single crowns and gaps instead of one knife cut against the meadow
  float thr = 0.36 + ${VEGBAL ? '1.0' : '0.0'} * ((vnoise(vW.xz / 18.0) - 0.5) * 0.34 + (h21(floor(vW.xz / 6.0)) - 0.5) * 0.22);
  if (cover < thr || (uReflPass > 0.5 && vW.y < uWaterLevel)) discard;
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
  vec3 alb = base * mix(0.8, (0.55 + 0.55 * crown) * (0.85 + 0.3 * tint), aa) * (0.93 + 0.14 * mid);
  if (abs(uDbg - 7.0) < 0.5) { gl_FragColor = vec4(sqrt(alb), 1.0); return; }   // [bush] albedo view (uDbg 7, as the terrain)
  vec3 n = normalize(vN);
  vec3 col = alb * max(reliefLight(n, vSh, 1.0), vec3(0.2, 0.22, 0.27));        // same ambient floor as the trees
  col = mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, VEG_SAT) * VEG_GAIN;   // [bush] Fable art 6: one foliage light balance for all tiers
  col = aerial(col, vW, uCamPos);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// ---------------- trees: near meshes (procedural species, forest_species.js) and impostor billboards ----------------
// per-tree colour: species texture tint (uniform) x per-tree variation x a faint photo hint (brightness 0.85..1.12, 15 % hue)
const TREE_COMMON = /* glsl */`
vec3 treeVar(vec4 iCol, float shade, float s, vec3 uSpCol) {
  float v = 0.88 + 0.12 * shade + 0.1 * fract(s * 13.7);
  vec3 photo = pow(iCol.rgb, vec3(2.2));
  float pl = dot(photo, vec3(0.2126, 0.7152, 0.0722)), sl = dot(uSpCol, vec3(0.2126, 0.7152, 0.0722));
  vec3 hue = photo / max(pl, 1e-4) * sl / max(uSpCol, vec3(1e-4));
  vec3 h = mix(vec3(1.0), hue, 0.15) * clamp(pow(pl / max(sl, 1e-4), 0.3), 0.85, 1.12);
  return v * mix(vec3(1.0), clamp(h, 0.6, 1.5), iCol.a);
}`;
const NEAR_VERT = /* glsl */`
${CURV_VERT}
uniform float uTime, uTop, uH, uR;
${SWITCH}
attribute vec4 iPos;   // x, ground y, z, height
attribute vec4 iPar;   // crown radius, shade 0..1, seed, born time
attribute vec4 iCol;   // photo colour hint at the crown top (sRGB, a = 1 if known)
attribute vec2 aM;     // 0 bark / 1 foliage card, ambient occlusion
varying vec3 vW, vN, vC; varying vec2 vUv; varying float vMat, vAO, vSh, vSky;
uniform vec3 uSunDir;
uniform vec3 uSpCol;
${VSHADOW}
${TREE_COMMON}
void main() {
  vec3 base = vec3(iPos.x, iPos.y + modelMatrix[3].y, iPos.z);
  float d = length(base + vec3(0.0, iPos.w * 0.5, 0.0) - uCamPos);
  float g = clamp((uTime - iPar.w) / ${FADE.toFixed(2)}, 0.0, 1.0) * (1.0 - uTop);
  // per-instance view culling (selection is by distance only, so turning never rebuilds buffers)
  vec4 cc = projectionMatrix * viewMatrix * vec4(base + vec3(0.0, iPos.w * 0.5, 0.0), 1.0);
  float rr = iPos.w * 0.75 + 4.0;
  bool outside = cc.w < -rr || abs(cc.x) > cc.w + rr * projectionMatrix[0][0] || abs(cc.y) > cc.w + rr * projectionMatrix[1][1];
  if (outside || d >= swNear(iPar.z) || g <= 0.002) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  g = g * g * (3.0 - 2.0 * g);
  float s = iPar.z, ang = s * 6.2831, ca = cos(ang), sa = sin(ang), m = fract(s * 5.1) > 0.5 ? 1.0 : -1.0;
  float sc = iPos.w / uH * g, xr = clamp(iPar.x / max(uR * iPos.w / uH, 0.1), 0.8, 1.25);
  vec3 p = position; p.x *= m;
  p.xz += (vec2(fract(s * 11.3), fract(s * 17.9)) - 0.5) * 0.09 * p.y;     // lean, up to ~2.5 deg
  p.xz = mat2(ca, -sa, sa, ca) * p.xz;
  p *= sc; p.xz *= xr;
  vec3 wp = base + p;
  vec3 nn = normal; nn.x *= m; nn.xz = mat2(ca, -sa, sa, ca) * nn.xz; nn.xz /= xr;
  vN = normalize(nn);
  vW = wp; vUv = uv; vMat = aM.x; vAO = aM.y;
  vC = treeVar(iCol, iPar.y, s, uSpCol);
  vec2 tl = treeLight(base); vSh = tl.r; vSky = mix(1.0, tl.g, 0.6);
  gl_Position = projectionMatrix * eyeOf(curved(vec4(wp, 1.0)));
}`;
const NEAR_FRAG = /* glsl */`
#define VEG_GAIN ${VEGBAL ? '1.3' : '1.0'}   // [bush]
#define VEG_SAT ${VEGBAL ? '0.78' : '1.0'}   // [bush] near leaves: a little more, so near / mid / far end at the same chroma after haze
uniform float uReflPass, uWaterLevel;
uniform vec3 uCamPos;
uniform float uDbg;   // [bush]
varying vec3 vW, vN, vC; varying vec2 vUv; varying float vMat, vAO, vSh, vSky;
${ATMOS}
${LIGHT}
${ATLAS_GLSL}
void main() {
  if (uReflPass > 0.5 && vW.y < uWaterLevel) discard;
  vec4 c = treeTex(vUv, vMat);
  // leaf edges: alpha sharpened to about a pixel, then alpha to coverage (no dither, no hard alias)
  float a = vMat > 0.5 ? clamp((c.a - 0.45) / max(fwidth(c.a), 1e-3) + 0.5, 0.0, 1.0) : 1.0;
  if (a < 0.02) discard;
  vec3 n = normalize(vN); if (!gl_FrontFacing && vMat < 0.5) n = -n;
  vec3 alb = c.rgb * (vMat > 0.5 ? vC : vec3(1.0));
  if (abs(uDbg - 7.0) < 0.5) { gl_FragColor = vec4(sqrt(alb * vAO), a); return; }   // [bush] albedo view (uDbg 7, as the terrain)
  // matte foliage: no specular; light passing through the leaves when looking toward the sun
  float trans = vMat > 0.5 ? pow(max(dot(normalize(vW - uCamPos), uSunDir), 0.0), 5.0) * vSh * 0.55 : 0.0;
  // ambient floor: open-sky fill never lets a crown go black inside a stand or in mountain shadow
  vec3 L = max(reliefLight(n, vSh, vSky) * vAO, vec3(0.17, 0.19, 0.24));
  vec3 col = alb * (L + uSunCol * (1.0 / 1.36) * trans * vec3(0.9, 1.0, 0.5));
  if (vMat > 0.5) col = mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, VEG_SAT) * VEG_GAIN;   // [bush] Fable art 6: one foliage light balance for all tiers
  col = aerial(col, vW, uCamPos);
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const BB_VERT = /* glsl */`
${CURV_VERT}
uniform float uTime, uTop, uBorn;
uniform vec4 uVar[${NVAR}];      // per variant: nominal height, crown centre height, bounding radius, species
uniform vec4 uBnd[${NVAR}];      // [objects] per variant: tight quad (half width, bottom, top) in units of the bounding radius
uniform vec3 uSpCols[${SPECIES.length}];
${SWITCH}
attribute vec4 iPos;   // x, ground y, z, height
attribute vec4 iPar;   // crown radius, shade, seed, variant
attribute vec4 iCol;
varying vec2 vUv, vRot; varying vec4 vSlot, vWt; varying vec3 vW, vC, vX, vY, vZ; varying float vSh, vSky, vMir;
uniform vec3 uSunDir;
${VSHADOW}
${TREE_COMMON}
void main() {
  vec4 vr = uVar[int(iPar.w + 0.5)];
  vec3 spc = uSpCols[int(vr.w + 0.5)];
  vec3 base = vec3(iPos.x, iPos.y + modelMatrix[3].y, iPos.z);
  float d = length(base + vec3(0.0, iPos.w * 0.5, 0.0) - uCamPos);
  float sn = swNear(iPar.z), cut = swFar(iPar.z);
  float g = clamp((uTime - uBorn) / ${FADE.toFixed(2)}, 0.0, 1.0) * (1.0 - uTop);
  float keep = mix(1.0, ${KEEP_MIN.toFixed(2)}, smoothstep(${THIN0.toFixed(1)}, ${FAR0.toFixed(1)}, d)), rank = fract(iPar.z * 173.31);
  g *= smoothstep(cut, cut * 0.85, d) * smoothstep(keep, keep - 0.06, rank);
  if (d < sn || d >= cut || g <= 0.002) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  g = g * g * (3.0 - 2.0 * g);
  float sc = iPos.w / vr.x * min(inversesqrt(keep), 1.4) * g;            // thinned survivors grow: same coverage
  vec3 ctr = base + vec3(0.0, vr.y * sc, 0.0);
  vec3 dir = normalize(uCamPos - ctr);
  vec3 X = cross(vec3(0.0, 1.0, 0.0), dir); X = dot(X, X) < 1e-6 ? vec3(1.0, 0.0, 0.0) : normalize(X);
  vec3 Y = cross(dir, X);
  float R = vr.z * sc;
#ifdef TRIM
  // [objects] quad trimmed to the baked silhouette of this variant (transparent margins were shaded and discarded)
  vec4 bd = uBnd[int(iPar.w + 0.5)];
  vec2 q = vec2(position.x * bd.x, position.y > 0.0 ? bd.z : bd.y);
#else
  vec2 q = position.xy;
#endif
  vec3 wp = ctr + (X * q.x + Y * q.y) * R + dir * R * 0.2;
  // the baked view nearest to this direction, in the tree's own frame (rotation, mirroring)
  float s = iPar.z, ang = s * 6.2831, ca = cos(ang), sa = sin(ang), m = fract(s * 5.1) > 0.5 ? 1.0 : -1.0;
  vec3 dt = vec3(ca * dir.x - sa * dir.z, dir.y, sa * dir.x + ca * dir.z); dt.x *= m;
  float el = degrees(asin(clamp(dt.y, -1.0, 1.0))), az = atan(dt.x, dt.z);
  float fa = mod(az / 0.7853982 + 8.0, 8.0), k0 = floor(fa), fr = fa - k0, k1 = mod(k0 + 1.0, 8.0);
  float lo = el < 45.0 ? 0.0 : 1.0, wB = el < 45.0 ? clamp((el - 12.0) / 33.0, 0.0, 1.0) : clamp((el - 45.0) / 44.0, 0.0, 1.0);
  float v0 = iPar.w * 17.0;
  float rA = v0 + lo * 8.0, rB = lo > 0.5 ? v0 + 16.0 : v0 + 8.0;
  vSlot = vec4(rA + k0, rA + k1, lo > 0.5 ? rB : rB + k0, lo > 0.5 ? rB : rB + k1);
  vWt = vec4((1.0 - fr) * (1.0 - wB), fr * (1.0 - wB), (1.0 - fr) * wB, fr * wB);
  vRot = vec2(cos(az), sin(az)); vMir = m;
  vUv = q * 0.5 + 0.5;
  vX = X; vY = Y; vZ = dir; vW = wp;
  vC = treeVar(iCol, iPar.y, s, spc);
  vec2 tl = treeLight(base); vSh = tl.r; vSky = mix(1.0, tl.g, 0.6);
  gl_Position = projectionMatrix * eyeOf(curved(vec4(wp, 1.0)));
}`;
const BB_FRAG = /* glsl */`
#define VEG_GAIN ${VEGBAL ? '1.5' : '1.0'}   // [bush] mid / far: dark crowns let the additive haze turn them teal; more base value = less haze share
#define VEG_SAT ${VEGBAL ? '0.85' : '1.0'}
uniform sampler2D uImpA, uImpN;
uniform float uReflPass;
uniform vec3 uCamPos;
uniform float uDbg;   // [bush]
varying vec2 vUv, vRot; varying vec4 vSlot, vWt; varying vec3 vW, vC, vX, vY, vZ; varying float vSh, vSky, vMir;
${ATMOS}
${LIGHT}
vec2 slotUV(float sl, vec2 uv) { return (vec2(mod(sl, ${IMP.COLS}.0), floor(sl / ${IMP.COLS}.0)) + clamp(uv, 0.004, 0.996)) / vec2(${IMP.COLS}.0, ${IMP.ROWS}.0); }
void main() {
  if (uReflPass > 0.5) discard;
  vec2 uv = vUv; if (vMir < 0.0) uv.x = 1.0 - uv.x;
  vec4 A = vec4(0.0); vec3 N = vec3(0.0);
#ifdef IMPMIP
  // [objects] proper mips: gradients of the cell coordinates taken outside the loop (no flattening), capped at mip 3
  // (16 px per cell: neighbouring cells would bleed in below that)
  vec2 GX = dFdx(uv) * vec2(1.0 / ${IMP.COLS}.0, 1.0 / ${IMP.ROWS}.0), GY = dFdy(uv) * vec2(1.0 / ${IMP.COLS}.0, 1.0 / ${IMP.ROWS}.0);
  float gm = max(length(GX), length(GY)) * ${IMP.COLS * IMP.S}.0, gc = min(1.0, 8.0 / max(gm, 1e-6));
  GX *= gc; GY *= gc;
  #define IMPTEX(T, P) textureGrad(T, P, GX, GY)
#else
  #define IMPTEX(T, P) textureLod(T, P, 0.0)
#endif
  // [perf] textureLod(.., 0.0) / textureGrad with outside gradients: an implicit-gradient fetch inside this loop
  // (data-dependent 'continue') makes the D3D compiler (ANGLE) flatten it (all 4 views x 2 fetches on every pixel).
  vec2 T4[4];
  for (int i = 0; i < 4; i++) {
    float sl = vSlot[i]; vec2 u2 = uv;
    if (mod(sl, 17.0) > 15.5) { vec2 q = uv * 2.0 - 1.0; u2 = vec2(vRot.x * q.x - vRot.y * q.y, vRot.y * q.x + vRot.x * q.y) * 0.5 + 0.5; }
    T4[i] = slotUV(sl, u2);
  }
  for (int i = 0; i < 4; i++) {
    float w = vWt[i]; if (w < 0.01) continue;
    A += IMPTEX(uImpA, T4[i]) * w; N += (IMPTEX(uImpN, T4[i]).xyz * 2.0 - 1.0) * w;
  }
  // alpha: compensate the mip average (thin crowns would fade out with distance), then about-a-pixel edge for A2C
  float lod = log2(max(length(fwidth(vUv)) * ${IMP.S}.0, 1.0));
  float a = A.a * (1.0 + 0.3 * lod);
  float aa = clamp((a - 0.5) / max(fwidth(a), 1e-3) + 0.5, 0.0, 1.0);
  if (aa < 0.02) discard;
  vec3 alb = A.rgb / max(A.a, 1e-3); alb *= alb;                          // baked sqrt(albedo x ao)
  if (abs(uDbg - 7.0) < 0.5) { gl_FragColor = vec4(sqrt(alb * vC), aa); return; }   // [bush] albedo view (uDbg 7, as the terrain)
  vec3 nv = normalize(N + vec3(0.0, 0.0, 1e-3)); nv.x *= vMir;
  vec3 n = normalize(vX * nv.x + vY * nv.y + vZ * nv.z);
  float trans = pow(max(dot(-vZ, uSunDir), 0.0), 5.0) * vSh * 0.55;
  vec3 L = max(reliefLight(n, vSh, vSky), vec3(0.17, 0.19, 0.24));
  vec3 col = alb * vC * (L + uSunCol * (1.0 / 1.36) * trans * vec3(0.9, 1.0, 0.5));
  col = mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, VEG_SAT) * VEG_GAIN;   // [bush] Fable art 6: one foliage light balance for all tiers
  col = aerial(col, vW, uCamPos);
  gl_FragColor = vec4(col, aa);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

class TreeLayer {

  constructor(geo, mat, cap) {
    this.cap = cap;
    this.g = new THREE.InstancedBufferGeometry();
    this.g.index = geo.index;
    for (const a of ['position', 'normal', 'uv', 'aM']) if (geo.attributes[a]) this.g.attributes[a] = geo.attributes[a];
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
  const r = await mapFetch(base + id + '.bin');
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
      // on rock walls (steeper than ~57 deg) only a few small trees hold on; the others would stand glued to bare rock
      const sx = gAt(xm + 5, zm) - gAt(xm - 5, zm), sz = gAt(xm, zm + 5) - gAt(xm, zm - 5), sl = Math.hypot(sx, sz) / 10;
      if (sl > 1.55) { const u = T.seed[k] * 17.3 % 1; if (u > 0.22) { T.h[k] = 0.01; T.r[k] = 0.01; } else { const q = Math.min(1, 8 / Math.max(T.h[k], 1)); T.h[k] *= q; T.r[k] *= q; } }
    }
  }
  T.cellStart[64] = k;
  T.vi = new Uint8Array(n);              // species x variant (forest_species.js), from type, altitude and a per-tree hash
  for (let q = 0; q < n; q++) {
    const a = T.seed[q] * 7.31, b = T.seed[q] * 3.77;
    T.vi[q] = pickSpecies(T.t[q], T.y[q], a - Math.floor(a)) * NV + Math.min(NV - 1, Math.floor((b - Math.floor(b)) * NV));
  }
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

// [memory] the page's copy of a buffer goes once the graphics chip has it (nothing here changes afterwards)
const once = (a) => { a.onUpload(function () { this.array = null; }); return a; };
function shellGeometry(d) { return geometryOf(shell(d)); }
function geometryOf(s) {
  if (!s) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('aTop', once(new THREE.BufferAttribute(s.pos, 2)));
  g.setAttribute('aNor', once(new THREE.BufferAttribute(s.nor, 2, true)));
  g.userData.grid = new THREE.Vector3(s.G, s.cell, s.S);
  g.userData.lod = [once(new THREE.BufferAttribute(s.i1, 1)), once(new THREE.BufferAttribute(s.i2, 1))];
  g.setIndex(g.userData.lod[0]);
  g.userData.ymin = s.ymin; g.userData.ymax = s.ymax;
  return g;
}
// [perf] the blocks are worked out off the main thread: 30-110 ms each, one after the other, was the largest single part of the stutter in flight
const SHW = { w: null, n: 0, wait: new Map(), off: false,
  run(buf, d) {   // buf: a block file; d: a single square's numbers (copied over)
    if (!this.w && !this.off) try {
      this.w = new Worker(new URL('./forestshell.js?v=2', import.meta.url), { type: 'module' });
      this.w.onmessage = (e) => { const { id, o, err } = e.data, p = this.wait.get(id); this.wait.delete(id); if (p) err ? p.no(new Error(err)) : p.ok(o); };
      this.w.onerror = () => { this.off = true; this.w = null; for (const p of this.wait.values()) p.no(new Error('forest worker')); this.wait.clear(); };
    } catch (e) { this.off = true; }
    if (!this.w) return Promise.resolve(d ? shell(d) : block(buf));
    return new Promise((ok, no) => { const id = ++this.n; this.wait.set(id, { ok, no }); this.w.postMessage({ id, buf, d }, d ? [] : [buf]); });
  } };

const boxOf = (BB, P) => { let bb = BB.get(P); if (!bb) { bb = [1e9, 1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i += 2) { if (P[i] < bb[0]) bb[0] = P[i]; if (P[i] > bb[2]) bb[2] = P[i]; if (P[i + 1] < bb[1]) bb[1] = P[i + 1]; if (P[i + 1] > bb[3]) bb[3] = P[i + 1]; } BB.set(P, bb); } return bb; };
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
  if (!n.qm) return null;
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

// landmarks that are open to the sky (stadium bowl): trees standing inside are removed like trees in houses
const CLEAR = [['letzigrund', 2680425.6, 1248541.9, 110], ['avenches', 2569814, 1192290, 48]].map(([key, E, N, r]) => {
  const a = [], c = (i) => [r * Math.cos(i * Math.PI / 8), r * Math.sin(i * Math.PI / 8)];
  for (let i = 0; i < 16; i++) a.push(0, 0, ...c(i), ...c(i + 1));
  return { key, ox: E - 2645000, oz: 1160000 - N, tris: Float32Array.from(a) };
});

export class Forest {
  constructor(scene, terrain, renderer) {
    this.terrain = terrain; this.renderer = renderer || null;
    this.group = new THREE.Group(); scene.add(this.group);
    this.shellGroup = new THREE.Group(); this.group.add(this.shellGroup);
    this.index = null; this.tiles = new Map(); this.queue = []; this.inflight = 0;
    this.total = 0; this.busy = true; this.enabled = true;
    this.shellMat = new THREE.ShaderMaterial({ uniforms: { ...U, ...FU, uCov: { value: null }, uCol: { value: null }, uBroad: { value: new THREE.Color(...SPECIES[3].col).multiplyScalar(0.85) }, uConif: { value: new THREE.Color(...SPECIES[0].col).multiplyScalar(0.85) }, uBlock: { value: 0 }, uGrid: { value: new THREE.Vector3(2, 1, 1) }, uBorn: { value: 0 } }, vertexShader: SHELL_VERT, fragmentShader: SHELL_FRAG });
    // trees: procedural species variants (near meshes) + impostors baked from them, once the texture atlas is in
    this.layers = []; this.bbMat = null; this.baker = null;
    this.farGroup = new THREE.Group(); this.group.add(this.farGroup);
    Promise.all([fetch(TEX + 'forest_atlas.json').then((r) => r.json()), new THREE.TextureLoader().loadAsync(TEX + 'forest_atlas.webp')])
      .then(([meta, tex]) => this.initTrees(meta, tex)).catch((e) => console.warn('forest atlas', e));
    // app.js toggles forest.mat.visible
    const grp = this.group; this.mat = { get visible() { return grp.visible; }, set visible(v) { grp.visible = v; } };
    this.lastSel = { x: 1e9, z: 1e9, y: 0, dx: 0, dz: 0, n: -1 };
    this.prevCam = null; this.vel = new THREE.Vector3(); this.pred = new THREE.Vector3();
    this.frustum = new THREE.Frustum(); this._m = new THREE.Matrix4(); this._s = new THREE.Sphere();
    this.version = 0;
    this.blockR = BLOCK_R; this.blocks = new Map(); this.bIndex = null; this.bInflight = 0;
    mapFetch(BLOCKS + 'index.json').then((r) => r.ok ? r.json() : { blocks: {} }).then((j) => { this.bIndex = j.blocks || {}; }).catch(() => { this.bIndex = {}; });
    coverReady.then(() => { this.index = true; });
    this.abHooks();
  }

  // [objects] live A/B variants for bench.js / the objects probe (window.__ab[name] = { on, off }); B = variant on
  abHooks() {
    const ab = window.__ab = window.__ab || {};
    const mats = () => [this.bbMat, ...this.farGroup.children.map((m) => m.material)].filter(Boolean);
    const def = (name, on) => ({ on: () => { for (const m of mats()) { if (on) m.defines[name] = 1; else delete m.defines[name]; m.needsUpdate = true; } },
      off: () => { for (const m of mats()) { if (on) delete m.defines[name]; else m.defines[name] = 1; m.needsUpdate = true; } } });
    ab.fimp_trim0 = def('TRIM', false);
    ab.fimp_mip0 = def('IMPMIP', false);
    // the old rank order as a second geometry per far mesh (uploaded once; toggling swaps the geometry)
    const rankGeo = (m, t) => {
      if (m.userData.gRank) return m.userData.gRank;
      const B = m.userData.base, n = m.userData.n, key = new Float64Array(n);
      for (let i = 0; i < n; i++) key[i] = Math.floor(B.rk[i] * 1e6) * 262144 + i;
      key.sort();
      const P = new Float32Array(n * 4), Q = new Float32Array(n * 4), K = new Uint8Array(n * 4);
      for (let j = 0; j < n; j++) { const i = key[j] % 262144; P.set(B.P.subarray(4 * i, 4 * i + 4), 4 * j); Q.set(B.Q.subarray(4 * i, 4 * i + 4), 4 * j); K.set(B.K.subarray(4 * i, 4 * i + 4), 4 * j); }
      const g = new THREE.InstancedBufferGeometry(); g.index = this.bbGeo.index; g.attributes.position = this.bbGeo.attributes.position;
      g.setAttribute('iPos', new THREE.InstancedBufferAttribute(P, 4)); g.setAttribute('iPar', new THREE.InstancedBufferAttribute(Q, 4)); g.setAttribute('iCol', new THREE.InstancedBufferAttribute(K, 4, true));
      g.boundingSphere = m.geometry.boundingSphere;
      const d = Math.hypot(t.cx - this._cam.x, t.cz - this._cam.z) - 707, sm = Math.min(1, Math.max(0, (d - THIN0) / (FAR0 - THIN0))), keep = 1 - (1 - KEEP_MIN) * sm * sm * (3 - 2 * sm);
      g.instanceCount = rankPrefix(B.rk, keep);
      return (m.userData.gRank = g);
    };
    const farMeshes = () => { const a = []; for (const t of this.tiles.values()) if (t.far) for (const m of t.far) a.push([m, t]); return a; };
    ab.fimp_sort0 = { on: () => { for (const [m, t] of farMeshes()) { const g = rankGeo(m, t); if (m.geometry !== g) { m.userData.gSorted = m.geometry; m.geometry = g; } } },
      off: () => { for (const [m] of farMeshes()) if (m.userData.gSorted) { m.geometry = m.userData.gSorted; m.userData.gSorted = null; } } };
  }

  initTrees(meta, tex) {
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.needsUpdate = true;
    const vars = this.vars = buildVariants(meta);
    vars.forEach((v) => {
      const m = new THREE.ShaderMaterial({
        uniforms: { ...U, ...FU, uAtlas: { value: tex }, uBark: { value: new THREE.Vector4(...v.bark) }, uTint: { value: new THREE.Vector3(...v.tint) },
          uSpCol: { value: new THREE.Vector3(...v.sp.col) }, uH: { value: v.H }, uR: { value: v.R } },
        vertexShader: NEAR_VERT, fragmentShader: NEAR_FRAG, side: THREE.DoubleSide, alphaToCoverage: true,
      });
      const L = new TreeLayer(v.geo, m, 256); this.layers.push(L); this.group.add(L.mesh);
    });
    if (this.renderer) {
      this.baker = new ImpostorBaker(this.renderer, vars, tex);
      this.bbGeo = new THREE.PlaneGeometry(2, 2);
      this.bbMat = new THREE.ShaderMaterial({
        uniforms: { ...U, ...FU, uImpA: { value: this.baker.alb.texture }, uImpN: { value: this.baker.nrm.texture },
          uVar: { value: vars.map((v) => new THREE.Vector4(v.H, v.cy, v.rad, SPECIES.indexOf(v.sp))) },
          uSpCols: { value: SPECIES.map((sp) => new THREE.Vector3(...sp.col)) }, uBorn: { value: 0 },
          uBnd: { value: vars.map((v) => new THREE.Vector4(v.bnd[0], v.bnd[1], v.bnd[2], 0)) } },
        defines: { ...BB_DEFS },
        vertexShader: BB_VERT, fragmentShader: BB_FRAG, side: THREE.DoubleSide, alphaToCoverage: true,
      });
    }
    this.version++;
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
    if (this.baker && !this.baker.done && !window.sched?.turning) { this.baker.step(2); if (this.baker.done) this.version++; }   // [perf] no impostor bakes while turning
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
    // [perf] every 5th frame (each one while a place is being loaded): the squares are 1 km wide
    const redo = !this._want || window.life?.hurry || (this._wTick = (this._wTick || 0) + 1) % 5 === 0 || Math.hypot(cam.x - this._wantC.x, cam.z - this._wantC.z) > 150;
    if (redo) {
    this._wantC = (this._wantC || new THREE.Vector3()).copy(cam);
    const want = this._want = this.tilesNear(cam, SHELL_R, new Map());
    const nearWant = this.tilesNear(this.pred, SW1 + 1200, new Map());
    this.tilesNear(cam, SW1 + 900, nearWant);
    for (const [id, d] of nearWant) want.set(id, Math.min(want.get(id) ?? 1e9, d * 0.25));   // near tiles first
    const pending = [];
    for (const [id, d] of want) {
      if (!covered(+id.slice(0, 4), +id.slice(5), HAS.forest) || (this.only && !this.only(+id.slice(0, 4) * 1000 + 500, +id.slice(5) * 1000 + 500))) continue;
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
    this._pend = pending.some(([d]) => d < SHELL_R * 0.5);
    }
    const want = this._want;
    // decode + build, time-sliced (nearest first)
    const t0 = performance.now();
    if (this.queue.length > 1) this.queue.sort((a, b) => (want.get(a.id) ?? 1e9) - (want.get(b.id) ?? 1e9));
    const bud = window.sched ? window.sched.budget('forest', BUILD_MS) : BUILD_MS;   // [perf] shared per-frame budget (scheduler.js)
    while (this.queue.length && performance.now() - t0 < bud) this.build(this.queue.shift(), now);
    window.sched?.charge(performance.now() - t0);
    this.busy = this.inflight > 0 || this.queue.length > 0 || this._pend;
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
      if (!t.far && this.baker?.done && d < FAR1 + 900 && built < 2) { this.buildFar(t); built++; }
      else if (t.far && d > FAR1 + 2500) this.dropFar(t);
      if (!t.far) continue;
      const g = t.d.ground, ymin = t.gmin, ymax = t.gmax;
      this._s.center.set(t.cx, (ymin + ymax) / 2 + 20, t.cz); this._s.radius = 760 + (ymax - ymin) / 2;
      const vis = d < FAR1 && d + 1414 > SW0 && this.frustum.intersectsSphere(this._s);
      // rank thinning (same keep() as the vertex shader, at this tile's nearest point): skip the dropped instances
      const sm = Math.min(1, Math.max(0, (d - THIN0) / (FAR0 - THIN0))), keep = 1 - (1 - KEEP_MIN) * sm * sm * (3 - 2 * sm);
      for (const m of t.far) {
        const S = m.userData.sorted, B = m.userData.base;
        const lo = !S || S.near ? m.userData.n : B.cum[farBucket(keep)];
        m.geometry.instanceCount = lo; m.visible = vis && lo > 0;
      }
    }
    // terrain change near the camera, keyed by position (the loaded tiles within reach), not terrain.version, which
    // ticks for any tile anywhere, about 50 times per turn (ground agent, turn work)
    const tv = (this.evictTick % 10) === 0 || this._tvK == null ? (this._tvK = this.terrainKey(cam, 5000)) : this._tvK;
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
    this._cam = (this._cam || new THREE.Vector3()).copy(cam);
    if (this.bbMat) this.sortTick(cam);
    this.updateBlocks(cam);
    this.selectTrees(cam, camera);
  }

  build(t, now) {
    let d;
    try { d = decode(t.buf); } catch (e) { console.warn('forest tile', t.id, e); t.state = 4; return; }
    t.buf = null; t.d = d; t.state = 3; t.born = U.uTime.value;
    t.cx = d.x0 + 500; t.cz = d.z0 + 500;
    SHW.run(null, { G: d.G, C: d.C, cell: d.cell, ground: d.ground, can: d.can, cov: d.cov, size: d.size }).then(async (s) => { if (!s) return; await window.sched?.gate(1); if (t.state === 3 && !t.gone) this.addShell(t, geometryOf(s)); }).catch((e) => console.warn('forest shell', t.id, e));
  }
  addShell(t, g) {
    const d = t.d;
    {
      const tex = new THREE.DataTexture(d.tex, d.C, d.C, THREE.RGBAFormat);
      tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
      const ct = new THREE.DataTexture(d.ctex, 64, 64, THREE.RGBAFormat);
      ct.magFilter = THREE.LinearFilter; ct.minFilter = THREE.LinearFilter; ct.colorSpace = THREE.NoColorSpace; ct.needsUpdate = true;
      const m = bare(this.shellMat);
      m.uniforms = { ...U, ...FU, uCov: { value: tex }, uCol: { value: ct }, uBroad: { value: new THREE.Color(...SPECIES[3].col).multiplyScalar(0.85) }, uConif: { value: new THREE.Color(...SPECIES[0].col).multiplyScalar(0.85) }, uBlock: { value: 0 }, uGrid: { value: g.userData.grid }, uBorn: { value: t.born } };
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
    if (this._bL?.src !== this.bIndex) { this._bL = Object.keys(this.bIndex).map((id) => [id, +id.slice(0, 4) * 1000, +id.slice(5) * 1000]); this._bL.src = this.bIndex; }   // [perf] the names were taken apart every frame
    for (const [id, Eb, Nb] of this._bL) {
      if ((Eb - E > BLOCK_R * 1.2 || E - Eb - 4000 > BLOCK_R * 1.2) && !this.blocks.has(id)) continue;
      const dx = Math.max(Eb - E, 0, E - Eb - 4000), dn = Math.max(Nb - N, 0, N - Nb - 4000), d = Math.hypot(dx, dn);
      const b = this.blocks.get(id);
      if (b) {
        if (d > BLOCK_R * 1.15 && b.state >= 3) { b.gone = true; if (b.mesh) { const g = b.mesh.geometry, u = b.mesh.material.uniforms; this.shellGroup.remove(b.mesh); u.uCov.value.dispose(); u.uCol.value.dispose(); g.dispose(); b.mesh.material.dispose(); } this.blocks.delete(id); continue; }   // [memory] left behind: without this a long flight kept the forests of the whole country (2 GB)
        b.used = now;
        if (b.mesh) {
          const far = d > 15000 ? 1 : 0, g = b.mesh.geometry;
          if (g.index !== g.userData.lod[far]) g.setIndex(g.userData.lod[far]);
          this._s.center.set(Eb - E0 + 2000, (g.userData.ymin + g.userData.ymax) / 2, -(Nb + 2000 - N0)); this._s.radius = 2900 + (g.userData.ymax - g.userData.ymin) / 2;
          b.mesh.visible = d < BLOCK_R && d + 5700 > HANDR && this.frustum.intersectsSphere(this._s);
        }
      } else if (d < this.blockR) want.push([d, id]);
    }
    want.sort((a, b) => a[0] - b[0]);
    for (const [, id] of want) {
      if (this.bInflight >= 3) break;
      const b = { state: 1, used: now }; this.blocks.set(id, b); this.bInflight++;
      fetchTile(id, BLOCKS).then((buf) => this.buildBlock(b, buf)).catch((e) => { b.state = 4; console.warn('forest block', id, e); }).finally(() => { this.bInflight--; });
    }
  }

  async buildBlock(b, buf) {
    const { Ek, Nk, C, tex, ctex, s } = await SHW.run(buf); await window.sched?.gate(1); if (b.gone) return; const g = geometryOf(s);
    b.state = 3;
    if (!g) return;
    const mk = (data, n) => { const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; t.onUpdate = () => { t.image = { width: n, height: n }; t.onUpdate = null; }; return t; };
    const m = bare(this.shellMat);
    m.uniforms = { ...U, ...FU, uCov: { value: mk(tex, C) }, uCol: { value: mk(ctex, 64) }, uBroad: { value: new THREE.Color(...SPECIES[3].col).multiplyScalar(0.85) }, uConif: { value: new THREE.Color(...SPECIES[0].col).multiplyScalar(0.85) }, uBlock: { value: 1 }, uGrid: { value: g.userData.grid }, uBorn: { value: U.uTime.value } };
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(Ek * 1000 - E0, 0, -((Nk + 4) * 1000 - N0)); mesh.matrixAutoUpdate = false; mesh.updateMatrix(); mesh.frustumCulled = false; mesh.visible = false;
    b.mesh = mesh; this.shellGroup.add(mesh);
  }

  // impostor billboards of one tile: every tree, one draw call. [objects] Drawn front to back (early-z rejects the crowns
  // behind; the quads were drawn in thinning-rank order, i.e. spatially at random): a tile within THIN0 of the camera is
  // sorted by distance only; beyond, by thinning bucket (rank < KEEP_MIN, then 0.05 wide) and by distance inside each
  // bucket, so a distant tile still draws a prefix (whole buckets; the shader collapses the few extra instances).
  // Re-sorted after the camera has moved a fraction of the tile's distance, one tile per frame (orderFar / sortTick).
  buildFar(t) {
    const T = t.d.T, n = t.d.n;
    if (t.gmin === undefined) { let a = 1e9, b = -1e9; for (const v of t.d.ground) { if (v < a) a = v; if (v > b) b = v; } t.gmin = a; t.gmax = b + 40; }
    t.far = [];
    const ord = []; for (let k = 0; k < n; k++) if (!(t.inB && t.inB[k])) ord.push(k);
    const m = ord.length; if (!m) return;
    const rank = (k) => { const v = T.seed[k] * 173.31; return v - Math.floor(v); };   // = the shader's thinning rank
    const P = new Float32Array(m * 4), Q = new Float32Array(m * 4), K = new Uint8Array(m * 4), bk = new Uint8Array(m), rk = new Float32Array(m); let o = 0;
    for (let i = 0; i < m; i++, o += 4) {
      const k = ord[i];
      P[o] = T.x[k]; P[o + 1] = T.y[k]; P[o + 2] = T.z[k]; P[o + 3] = (T.h[k] < 0.1 ? 0.001 : Math.max(T.h[k], 1.5));
      Q[o] = T.r[k]; Q[o + 1] = T.s[k]; Q[o + 2] = T.seed[k]; Q[o + 3] = T.vi[k];
      K[o] = T.col[4 * k]; K[o + 1] = T.col[4 * k + 1]; K[o + 2] = T.col[4 * k + 2]; K[o + 3] = T.col[4 * k + 3];
      rk[i] = rank(k); bk[i] = farBucket(rk[i]);
    }
    const cum = new Uint32Array(NBUCK); for (let i = 0; i < m; i++) cum[bk[i]]++;
    for (let b = 1; b < NBUCK; b++) cum[b] += cum[b - 1];
    const g = new THREE.InstancedBufferGeometry();
    g.index = this.bbGeo.index; g.attributes.position = this.bbGeo.attributes.position;
    g.setAttribute('iPos', new THREE.InstancedBufferAttribute(P.slice(), 4)); g.setAttribute('iPar', new THREE.InstancedBufferAttribute(Q.slice(), 4)); g.setAttribute('iCol', new THREE.InstancedBufferAttribute(K.slice(), 4, true));
    g.instanceCount = m;
    // tile sphere: three sorts the opaque draws front to back by it (the instanced quad alone sits at the origin)
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(t.cx, (t.gmin + t.gmax) / 2, t.cz), 760 + (t.gmax - t.gmin) / 2);
    const mat = bare(this.bbMat); mat.uniforms = { ...this.bbMat.uniforms, uBorn: { value: t.born } };
    const mesh = new THREE.Mesh(g, mat);
    mesh.position.y = t.off || 0; mesh.matrixAutoUpdate = false; mesh.updateMatrix(); mesh.frustumCulled = false; mesh.visible = false;
    mesh.userData.n = m; mesh.userData.base = { P, Q, K, bk, rk, cum, key: new Float64Array(m) }; mesh.userData.sorted = null;
    this.farGroup.add(mesh); t.far.push(mesh);
    if (this._cam) this.orderFar(mesh, this._cam, t);
  }

  // write the instances of one far mesh in draw order for camera position c (see buildFar)
  orderFar(mesh, c, t) {
    const B = mesh.userData.base, m = mesh.userData.n, g = mesh.geometry, key = B.key;
    const dTile = Math.hypot(t.cx - c.x, t.cz - c.z) - 707, near = dTile < THIN0;
    const P = B.P, oy = t.off || 0;
    for (let i = 0; i < m; i++) {
      const dx = P[4 * i] - c.x, dy = P[4 * i + 1] + oy + P[4 * i + 3] * 0.5 - c.y, dz = P[4 * i + 2] - c.z;
      const d = Math.min(Math.sqrt(dx * dx + dy * dy + dz * dz), 99999);
      key[i] = (Math.floor(d * 4) + (near ? 0 : B.bk[i] * 400000)) * 262144 + i;   // exact in a double (< 2^53)
    }
    key.sort();
    const aP = g.attributes.iPos, aQ = g.attributes.iPar, aK = g.attributes.iCol, dP = aP.array, dQ = aQ.array, dK = aK.array;
    for (let j = 0; j < m; j++) {
      const i = key[j] % 262144, s = 4 * i, o = 4 * j;
      dP[o] = P[s]; dP[o + 1] = P[s + 1]; dP[o + 2] = P[s + 2]; dP[o + 3] = P[s + 3];
      dQ[o] = B.Q[s]; dQ[o + 1] = B.Q[s + 1]; dQ[o + 2] = B.Q[s + 2]; dQ[o + 3] = B.Q[s + 3];
      dK[o] = B.K[s]; dK[o + 1] = B.K[s + 1]; dK[o + 2] = B.K[s + 2]; dK[o + 3] = B.K[s + 3];
    }
    aP.needsUpdate = true; aQ.needsUpdate = true; aK.needsUpdate = true;
    mesh.userData.sorted = { x: c.x, y: c.y, z: c.z, near };
  }

  // re-sort the far mesh whose order is the most out of date (camera moved > 25 % of its distance, min 60 m), one per frame
  sortTick(cam) {
    let best = null, bw = 1;
    for (const t of this.tiles.values()) {
      if (!t.far) continue;
      for (const m of t.far) {
        if (!m.visible) continue;
        const S = m.userData.sorted; if (!S) { best = [m, t]; bw = 1e9; continue; }
        const dc = Math.hypot(t.cx - cam.x, t.cz - cam.z), near = dc - 707 < THIN0;
        const w = near !== S.near ? 1e6 : Math.hypot(cam.x - S.x, cam.y - S.y, cam.z - S.z) / Math.max(60, 0.25 * dc);
        if (w > bw) { bw = w; best = [m, t]; }
      }
    }
    if (best) this.orderFar(best[0], cam, best[1]);
  }

  dropFar(t) {
    for (const m of t.far) { this.farGroup.remove(m); m.geometry.dispose(); m.material.dispose(); }
    t.far = null;
  }

  drop(id, t) {
    t.gone = true; if (t.far) this.dropFar(t);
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
    if (typeof B.footprints === 'function') return [...B.footprints(), ...CLEAR];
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
    return [...out, ...CLEAR];
  }

  houseCheck(cam) {
    if ((this._hTick = (this._hTick || 0) + 1) % 15 !== 1 && !this._hTodo?.length && !this._hGen) return;
    if (this._hTick % 15 === 1) {
      const fps = this.footprints(); let sig = fps.length + (window.roadHoles?.version || 0) * 1000; for (const f of fps) sig += f.tris.length * 1e-6;   // [objects] road holes published later re-run the check too
      this._fpList = fps;
      // [perf] a square is looked at again only when something over it changed: every new block of houses or streets used to re-run all squares within 6 km
      if (sig !== this._hSig && performance.now() - (this._hAt || 0) > 900) { this._hAt = performance.now(); this._hSig = sig; }   /* the look itself: below, a few squares per frame */
      const mk = window.__marks;   // a landmark has just arrived: look again at the tiles it stands on
      if (mk?.fresh?.length) { for (const p of mk.fresh) for (const t of this.tiles.values()) if (t.state === 3 && p.x0 < t.d.x0 + 1010 && p.x0 + p.size > t.d.x0 - 10 && p.z0 < t.d.z0 + 1010 && p.z0 + p.size > t.d.z0 - 10) t.hSig = -1; mk.fresh.length = 0; }
      this._hTodo = [...this.tiles.values()].filter((t) => t.state === 3 && t.hSig !== this._hSig && Math.hypot(t.cx - cam.x, t.cz - cam.z) < 6000);
    }
    const t0 = performance.now(), hb = window.sched ? window.sched.budget('forest-houses', 3) : 3;   // [perf] shared budget
    while ((this._hGen || this._hTodo.length) && performance.now() - t0 < hb) {
      if (!this._hGen) {
        const t = this._hTodo.pop(); if (t.state !== 3) continue;
        const q = this.houseSig(t, this._fpList), same = q === t.hOwn && t.hSig !== -1; t.hSig = this._hSig; if (same) continue; t.hOwn = q;
        this._hGen = { t, it: this.markHouses(t) };
      }
      const { t, it } = this._hGen; if (t.state !== 3) { this._hGen = null; continue; }
      const e = it.next(); if (!e.done) continue; this._hGen = null; const r = e.value;
      if (r.changed) { if (t.far) this.dropFar(t); this.version++; }
    }
    window.sched?.charge(performance.now() - t0);
    let n0 = 0, n1 = 0; for (const t of this.tiles.values()) { n0 += t.house0 || 0; n1 += t.house1 || 0; }
    this.houses = { inside: n0, nearWall: n1 };     // trees the runtime check removed (inside a roof / within HOUSE_DIL)
  }

  /** what stands over a forest square: its house outlines, underpasses and road corridors, as one text */
  houseSig(t, fps) {
    const x0 = t.d.x0, z0 = t.d.z0, D = HOUSE_DIL, BB = this._fpBB || (this._fpBB = new WeakMap()), RH = window.roadHoles; let s = window.__fields?.list.length ? 'a' : '';
    for (const f of fps) { const b = boxOf(BB, f.tris); if (b[2] + f.ox - x0 < -D || b[0] + f.ox - x0 > 1000 + D || b[3] + f.oz - z0 < -D || b[1] + f.oz - z0 > 1000 + D) continue; s += `${f.key}:${f.ox},${f.oz},${f.tris.length};`; }
    if (RH) { let n = 0; for (let i = Math.floor(x0 / 50); i <= Math.floor((x0 + 1000) / 50); i++) for (let j = Math.floor(z0 / 50); j <= Math.floor((z0 + 1000) / 50); j++) n += RH.corr?.get(`${i},${j}`)?.length || 0; s += n; for (const h of RH.list || []) if (Math.abs(h.x - x0 - 500) < 700 + h.hl + h.hw && Math.abs(h.z - z0 - 500) < 700 + h.hl + h.hw) s += `|${h.x},${h.z},${h.hl},${h.hw}`; }
    return s;
  }
  // [perf] in small steps (10-55 ms in one go over a town); the square keeps its old marks until the new ones are complete
  * markHouses(t) {
    let step = 0;
    const T = t.d.T, n = t.d.n, x0 = t.d.x0, z0 = t.d.z0, S = 1000, GC = 100, cs = S / GC, D = HOUSE_DIL;
    const grid = new Map();
    const BB = this._fpBB || (this._fpBB = new WeakMap());
    for (const f of this._fpList || []) {
      const P = f.tris;
      // [perf] skip chunks whose footprints cannot reach this tile: every tile used to bin every footprint triangle in
      // view (up to ~110 ms per call, one call per tick: the forest part of the flight frames over 300 ms)
      const bb = boxOf(BB, P);
      if (bb[2] + f.ox - x0 < -D || bb[0] + f.ox - x0 > S + D || bb[3] + f.oz - z0 < -D || bb[1] + f.oz - z0 > S + D) continue;
      yield;
      for (let i = 0; i < P.length; i += 6) {
        if (++step % 2000 === 0) yield;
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
      if ((k & 1023) === 1023) yield;
      const px = T.x[k] - x0, pz = T.z[k] - z0, l = grid.get(Math.floor(pz / cs) * GC + Math.floor(px / cs)); if (!l) continue;
      let best = 1e9;
      for (let i = 0; i < l.length && best > 0; i += 6) best = Math.min(best, triDist(px, pz, l[i], l[i + 1], l[i + 2], l[i + 3], l[i + 4], l[i + 5]));
      if (best <= 0) { inB[k] = 1; n0++; } else if (best <= D) { inB[k] = 1; n1++; }
    }
    // no tree in or right beside a landmark. The tree survey also took slim towers and lattice bridges for trees as high as
    // they are (two rows of 36 m along the Kirchenfeld bridge): very tall ones go within a wider strip
    for (const p of window.__marks?.plans || []) {
      if (p.x0 > x0 + 1010 || p.x0 + p.size < x0 - 10 || p.z0 > z0 + 1010 || p.z0 + p.size < z0 - 10) continue;
      yield; for (let k = 0; k < n; k++) {
        if (inB[k]) continue; const gx = Math.floor((T.x[k] - p.x0) / 2), gz = Math.floor((T.z[k] - p.z0) / 2), m = T.h[k] > 30 ? 5 : 1; if (gx < -m || gz < -m || gx >= p.n + m || gz >= p.n + m) continue;
        const y = T.y[k] + (t.off || 0) + 3;
        out: for (let j = Math.max(0, gz - m); j <= Math.min(p.n - 1, gz + m); j++) for (let i = Math.max(0, gx - m); i <= Math.min(p.n - 1, gx + m); i++) if (p.H[j * p.n + i] > y) { inB[k] = 1; n1++; break out; }
      }
    }
    // above the timber line the survey took crevasses and boulders for trees (the Aletsch glacier was full of them)
    for (let k = 0; k < n; k++) if (!inB[k] && T.y[k] + (t.off || 0) > 2330) { inB[k] = 1; n1++; }
    // none on the runways, taxiways and aprons of an airfield
    { const A = window.__fields; if (A?.list.some((f) => f.box[0] < x0 + 1010 && f.box[2] > x0 - 10 && f.box[1] < z0 + 1010 && f.box[3] > z0 - 10)) for (let k = 0; k < n; k++) { if ((k & 1023) === 0) yield; if (!inB[k] && A.tarmac(T.x[k], T.z[k])) { inB[k] = 1; n1++; } } }
    // [ground agent] no tree in an underpass cut (roads.holes)
    // [roads r6, Alain standing rule] ... and none whose trunk or crown touches a road / rail / bridge / path corridor: the
    // corridors (roads.holes.corr) carry a crown radius. The test used to run only when an underpass cut existed (list).
    const RH = window.roadHoles; if (RH && (RH.list?.length || RH.corr?.size)) {
      // [perf] the same test as RH.test, with the 50 m cells and the underpasses of this square looked up once, not per tree
      let nc = 0; const L = (RH.list || []).filter((h) => Math.abs(h.x - x0 - 500) < 520 + h.hl + h.hw && Math.abs(h.z - z0 - 500) < 520 + h.hl + h.hw), CE = new Map(), bx = Math.floor(x0 / 50), bz = Math.floor(z0 / 50);
      const hit = (x, z) => {
        for (const h of L) { const dx = x - h.x, dz = z - h.z; if (Math.abs(dx * h.c + dz * h.s) <= h.hl && Math.abs(-dx * h.s + dz * h.c) <= h.hw) return true; }
        const a = Math.floor(x / 50), b = Math.floor(z / 50), q = (a - bx + 2) * 64 + b - bz + 2; let c = CE.get(q); if (c === undefined) CE.set(q, c = RH.corr?.get(`${a},${b}`) || null); if (!c) return false;
        for (const g of c) { const vx = g[2] - g[0], vz = g[3] - g[1], L2 = vx * vx + vz * vz || 1, u = Math.max(0, Math.min(1, ((x - g[0]) * vx + (z - g[1]) * vz) / L2)), ex = x - g[0] - vx * u, ez = z - g[1] - vz * u; if (ex * ex + ez * ez <= g[4] * g[4]) return true; }
        return false;
      };
      for (let k = 0; k < n; k++) { if ((k & 1023) === 0) yield; if (!inB[k] && hit(T.x[k], T.z[k])) { inB[k] = 1; n1++; nc++; } } t.roadCut = nc; }
    for (let k = 0; k < n && !changed; k++) changed = (prev ? prev[k] : 0) !== inB[k];
    t.inB = n0 + n1 ? inB : null; t.house0 = n0; t.house1 = n1;
    return { changed };
  }

  // near trees: every tree within SW1 + MARGIN of the last selection point, by distance only. Turning the camera never
  // rebuilds anything (the vertex shader drops instances outside the view and beyond their own switch distance); the
  // buffers are refilled only after MARGIN / 2 of travel or when tiles, terrain or houses change.
  terrainKey(cam, r) {   // sum over loaded terrain tiles within r of the camera: changes only when one of them changes
    if (!this.terrain) return 0; let k = 0;
    for (const arr of [this.terrain.drawn, this.terrain.hmCover || []]) for (const m of arr) { const n = m.userData.node, b = n.box;
      const dx = Math.max(b.min.x - cam.x, 0, cam.x - b.max.x), dz = Math.max(b.min.z - cam.z, 0, cam.z - b.max.z);
      if (dx * dx + dz * dz < r * r) k += n.z * 7919 + n.x * 31 + n.y; }
    return k;
  }
  selectTrees(cam, camera) {
    const L = this.lastSel, MARGIN = 90;
    const tv = this.terrainKey(cam, SW1 + MARGIN + 200);
    const moved = Math.hypot(cam.x - L.x, cam.z - L.z) > MARGIN / 2 || Math.abs(cam.y - L.y) > MARGIN / 2;
    if (!moved && this.version === L.n && tv === L.tv) return;
    L.x = cam.x; L.z = cam.z; L.y = cam.y; L.n = this.version; L.tv = tv;
    this.refreshNodes();
    for (const ly of this.layers) ly.n = 0;
    const R = SW1 + MARGIN;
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
        const ys = this.cellGround(t, c, ccx, ccz);
        const inB = t.inB;
        for (let k = a; k < b; k++) {
          if (inB && inB[k]) continue;
          const ly = this.layers[T.vi[k]]; if (!ly) continue;
          if (ly.n >= ly.cap) ly.grow();
          const o = ly.n * 4;
          ly.pos[o] = T.x[k]; ly.pos[o + 1] = ys[k - a]; ly.pos[o + 2] = T.z[k]; ly.pos[o + 3] = (T.h[k] < 0.1 ? 0.001 : Math.max(T.h[k], 1.5));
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
