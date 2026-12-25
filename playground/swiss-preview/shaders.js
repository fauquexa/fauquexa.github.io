// Shared GLSL: Earth curvature, analytic sky + aerial perspective, terrain-heightmap soft shadows.
import * as THREE from 'three';

// One uniform set shared by every material (sun, sky, haze, shadow heightmap).
// Kept on the page: right after an update a cached start page can load two versions of this file, and both must share it.
export const U = globalThis.__swissU ||= {
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunCol: { value: new THREE.Color(1, 1, 1) },
  uZenith: { value: new THREE.Color(0.2, 0.4, 0.8) },
  uHorizon: { value: new THREE.Color(0.7, 0.8, 0.9) },
  uAmbient: { value: new THREE.Color(0.3, 0.35, 0.45) },
  uCamPos: { value: new THREE.Vector3() },
  uHaze: { value: 1.0 },
  uHMap: { value: null },
  uHMapRect: { value: new THREE.Vector4(0, 0, 1, 0) },   // w = enabled
  uHMapMat: { value: new THREE.Matrix4() },
  uLakes: { value: new THREE.Vector2(557.8, 563.7) },
  uSnowLine: { value: 2800 },
  uTime: { value: 0 },
  uReflPass: { value: 0 },
  uWaterLevel: { value: -1e4 },
  uDbg: { value: 0 },   // ground debug view (0 off; 1 shadow, 2 AO, 3 hint, 4 normal, 5 light, 6 rock/snow, 7 albedo)
  // look (stage.js): grade = (S-curve amount, saturation - 1, operator 0 neutral / 1 AgX / 2 ACES, dither)
  uGrade: { value: new THREE.Vector4(0.22, 0.08, 0, 1) },
  uHazeStart: { value: 800 },
  uGrassTint: { value: new THREE.Vector3(1, 1, 1) },
  uRockTint: { value: new THREE.Vector3(1, 1, 1) },
  uLookGrass: { value: 1 },
  uPxK: { value: 0.00065 },   // metres per pixel per metre of distance (2 tan(fov/2) / render height), set every frame (app.js)
  // baked terrain light (stage.js): R cast shadow, G sky occlusion; coarse 64 km and fine 8 km cascades (cx, cz, size, on)
  uLightC: { value: null }, uLightF: { value: null },
  uLightRC: { value: new THREE.Vector4(0, 0, 1, 0) }, uLightRF: { value: new THREE.Vector4(0, 0, 1, 0) },
  uObjS: { value: null }, uObjR: { value: new THREE.Vector4(0, 0, 1, 0) },   // tree + building ground shadows (stage.js), 2 km at 1 m
  uObjNS: { value: null }, uObjNR: { value: new THREE.Vector4(0, 0, 1, 0) },  // the same, near level: 640 m at 0.31 m (crisp)
  // [light] cumulus layer (stage.js update): xy = wind offset (m), zw = sunDir.xz / sunDir.y (ground -> cloud base along the sun)
  uCloud: { value: new THREE.Vector4(0, 0, 0, 0) }, uCirrus: { value: null },
};
// [light] lighting / atmosphere pass (FABLE_REVIEW art 1 + 7). Compile-time switches (zero cost when off):
// ?light=0 all off (old look); ?lclouds=0 clouds + cloud shadows, ?lspec=0 specular / Fresnel sheen, ?lbounce=0 warm
// ground bounce + reduced sky on walls, ?lpal=0 palette (warmer sun, deeper cooler shade, parcel hue spread), ?lhaze=0
// horizon whitening + near haze + lighter bluish far haze.
const _LQ = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
const _LOFF = _LQ.get('light') === '0';
// the user's choice (24 Dec 2026): no cumulus and no cloud shadows, only the high cirrus streaks. ?cumulus=1 brings the volumetric ones back
export const CUMULUS = _LQ.get('cumulus') === '1';
export const LIGHT = Object.fromEntries(['clouds', 'spec', 'bounce', 'pal', 'haze'].map((k) => [k, !_LOFF && _LQ.get('l' + k) !== '0' && (k !== 'clouds' || CUMULUS)]));
if (typeof window !== 'undefined') window.__LIGHT = LIGHT;
// [light] palette: per-parcel hue spread (blue-green pasture .. yellow hay) and ~15 % less meadow chroma. Same rule in GLSL
// (terrain.js, parcel id g = s / 255) and JS (meadowlife.js grass cards), so blades match the ground beneath.
export const PARCEL_HUE_GLSL = LIGHT.pal ? 'pc0 = parcelHue(pc0, L.g, float(pst));' : '';
// hay (states 0-2) only ever shifts warm-yellow, pastures / turf (3+) only cool blue-green: a mown parcel never turns bluer
// than its yellow windrows (that made the windrow stripes stand out)
export const PARCEL_HUE_FN = /* glsl */`vec3 parcelHue(vec3 c, float g, float st) { float hu = fract(g * 29.31 + 0.5) - 0.5; hu = st < 2.5 ? abs(hu) : -abs(hu);
  c *= vec3(1.0 + 0.22 * hu, 1.0 - 0.04 * hu, 1.0 - 0.5 * hu);
  return mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 1.05) * vec3(1.0, 1.045, 0.96); }`;   // [ground] fresh alpine green: a touch more chroma and green, not 15 % less (read olive / dull)
export function parcelHue(c, s, st) {
  if (!LIGHT.pal) return c;
  const v = (s / 255) * 29.31 + 0.5; let hu = Math.abs(v - Math.floor(v) - 0.5); if (st > 2.5) hu = -hu;
  const r = c[0] * (1 + 0.22 * hu), g = c[1] * (1 - 0.04 * hu), b = c[2] * (1 - 0.5 * hu), l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return [l + (r - l) * 1.05, (l + (g - l) * 1.05) * 1.045, (l + (b - l) * 1.05) * 0.96];   // [ground] same as PARCEL_HUE_FN
}
// cloud layer constants: base height (m a.s.l.), noise scale (m), coverage threshold, shadow strength (fraction of direct sun)
export const EARTH_R = 6371000;
export const CLOUD_K = { base: 3400, thick: 2300, scale: 2600, cover: 0.70, shade: 0.55 };
const VOL = _LQ.get('vclouds') !== '0';   // [clouds] clouds.js draws them; the sky shader keeps its cheap ones for the lake mirror only
// Grade, shared by every material through three's CustomToneMapping (stage.js sets renderer.toneMapping): operator
// (Khronos Neutral, AgX or ACES) after exposure and saturation, then an S-curve in display space and a 1-LSB dither
// against sky banding. Materials without uGrade (none today) get Neutral with no curve.
export const EXPOSURE = 1.0;
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 CustomToneMapping( vec3 color ) { return color; }',
  `uniform vec4 uGrade;
vec3 CustomToneMapping( vec3 color ) {
  color = max(color, 0.0);
  float lm = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = max(mix(vec3(lm), color, 1.0 + uGrade.y), 0.0);
  color = uGrade.z > 1.5 ? ACESFilmicToneMapping(color) : uGrade.z > 0.5 ? AgXToneMapping(color) : NeutralToneMapping(color);
  vec3 g = pow(clamp(color, 0.0, 1.0), vec3(1.0 / 2.2));
  float gl = max(dot(g, vec3(0.2126, 0.7152, 0.0722)), 1e-4); g *= mix(gl, gl * gl * (3.0 - 2.0 * gl), uGrade.x) / gl;   // S-curve on luminance (per channel turned grass mustard)
  g += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0 * uGrade.w;
  return pow(clamp(g, 0.0, 1.0), vec3(2.2));
}`);
if (typeof window !== 'undefined') window.__U = U;

export const CURV_VERT = /* glsl */`
uniform vec3 uCamPos;
vec4 curved(vec4 wp) {
  vec2 d = wp.xz - uCamPos.xz;
  wp.y -= dot(d, d) * (1.0 / 12742000.0);          // d^2 / 2R
  return wp;
}
vec4 eyeOf(vec4 w) { return vec4(mat3(viewMatrix) * (w.xyz - cameraPosition), 1.0); }   // view space without large numbers: viewMatrix * w loses centimetres 100 km from the origin
`;

export const ATMOS = /* glsl */`
uniform vec3 uSunDir, uSunCol, uZenith, uHorizon, uAmbient;
uniform float uHaze, uHazeStart;
// [light] palette: sun / sky weights for the modules with their own light sum (roads, fields, street furniture)
#define LSUN ${LIGHT.pal ? 'vec3(1.04, 1.0, 0.95)' : 'vec3(1.0)'}
#define LSKY ${LIGHT.pal ? 'vec3(0.74, 0.78, 0.86)' : 'vec3(1.0)'}
vec3 skyColor(vec3 d) {
  float y = max(d.y, 0.0);
  float sunH = uSunDir.y;
  ${LIGHT.haze ? `// [light] horizon whitening: a pale milky band over the last ~8 deg, deep blue only well above it
  vec3 col = mix(uHorizon, uZenith, pow(y, 0.62));
  vec3 hw = mix(uHorizon, vec3(dot(uHorizon, vec3(0.2126, 0.7152, 0.0722))) * vec3(1.0, 1.02, 1.06), 0.55) * 1.12;
  col = mix(col, hw, exp(-y * 14.0) * 0.6);` : 'vec3 col = mix(uHorizon, uZenith, pow(y, 0.5));'}
  float ca = max(dot(d, uSunDir), 0.0);
  // horizon glow toward the sun (warmer when the sun is low)
  float low = 1.0 - smoothstep(0.0, 0.45, sunH);
  float horiz = exp(-y * 7.0);
  col += uSunCol * 2.27 * horiz * (0.06 + 0.45 * low) * pow(ca, 3.0);
  col += uSunCol * 2.27 * (0.05 * pow(ca, 10.0) + 0.3 * pow(ca, 180.0));
  if (d.y < 0.0) col = mix(col, uHorizon * 0.9, clamp(-d.y * 6.0, 0.0, 1.0));
  return col;
}
// height-fog style aerial perspective between camera c and point p
vec3 aerial(vec3 col, vec3 p, vec3 c) {
  vec3 v = p - c; float dist = length(v); vec3 rd = v / max(dist, 1e-3);
  const float H = 1500.0, h0 = 600.0;
  float d0 = 1.0 / 32000.0 * uHaze;
  float k = rd.y * dist / H;
  float od = d0 * exp(-(c.y - h0) / H) * dist * (abs(k) < 1e-3 ? 1.0 - 0.5 * k : (1.0 - exp(-k)) / k);
  od *= smoothstep(uHazeStart, uHazeStart + 5200.0, dist);    // clear near and mid-distance; blue depth for far ridges (red loses ~12 % at 10 km)
  // valley haze (ground agent): a shallow layer (350 m scale height above ~1000 m) integrated along the ray, so valley
  // floors read deeper than the ridges at the same distance (review: flat light, no haze depth in the valley)
  // [perf] one exp: the integral is taken from the lower end of the ray (density there x (1 - e^-x) / x, x >= 0), with
  // (1 - e^-x) / x ~ 1 / sqrt(1 + x + 0.75 x^2) (within ~13 %)
  const float Hv = 450.0, hv = 900.0;
  float kv = abs(rd.y) * dist / Hv;
  od += min(uHaze / 12000.0 * exp(-(min(c.y, p.y) - hv) / Hv) * dist * inversesqrt(1.0 + kv + kv * kv * 0.75), 0.22 * uHaze) * smoothstep(300.0, 3500.0, dist);
  ${LIGHT.haze ? `// [light] near haze: a thin linear layer from ~250 m, so the valley reads in depth layers (was clear under ~3 km)
  od += uHaze * dist * (1.0 / 90000.0) * smoothstep(250.0, 2500.0, dist) * exp(-max(min(c.y, p.y) - 900.0, 0.0) / 2500.0);
  vec3 T = exp(-od * vec3(0.56, 1.1, 2.6));
  vec3 ins = mix(skyColor(normalize(vec3(rd.x, max(rd.y, 0.0) * 0.6 + 0.02, rd.z))), uHorizon, 0.38);
  ins *= 1.0 + 0.2 * pow(max(dot(rd, uSunDir), 0.0), 4.0);                 // brighter toward the sun (forward scatter)
  vec3 a = 1.0 - T; a = mix(vec3(dot(a, vec3(0.2126, 0.7152, 0.0722))), a, 0.5);   // far ground goes pale blue-grey, keeps no green tint
  return col * (1.0 - a) + ins * a;` : `vec3 T = exp(-od * vec3(0.5, 1.15, 2.85));
  vec3 ins = mix(skyColor(normalize(vec3(rd.x, max(rd.y, 0.0) * 0.6 + 0.02, rd.z))), uHorizon, 0.45);
  vec3 a = 1.0 - T; a = mix(vec3(dot(a, vec3(0.2126, 0.7152, 0.0722))), a, 0.55);   // less saturated blue on dark ground (no navy forest)
  return col * (1.0 - a) + ins * a;`}
}
// [light] cheap gloss for smooth / wet materials: Fresnel reflection of the sky dome (no texture) + a broad sun highlight.
// gloss 0..1 (rough .. smooth), k = strength; returns radiance to add. Without ?lspec it returns 0 (compiled out).
vec3 sheen(vec3 n, vec3 V, float gloss, float k, float sh) {
  ${LIGHT.spec ? `vec3 R = reflect(-V, n);
  float F = 0.04 + 0.96 * pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 5.0);
  vec3 sky = R.y > 0.0 ? mix(uHorizon, uZenith, sqrt(R.y)) : uHorizon * 0.3;
  float sp = pow(max(dot(R, uSunDir), 0.0), mix(6.0, 120.0, gloss * gloss)) * mix(0.6, 4.0, gloss * gloss);
  return k * (F * sky * gloss + (0.2 + 0.8 * F) * uSunCol * sp * sh * 0.25);` : 'return vec3(0.0);'}
}`;

// [light] cumulus layer: one analytic value-noise field (no texture, no sampler) at a fixed base height, drifting with the
// wind. cloudShade(p) = share of direct sun reaching p through the layer (the ground point is projected to the cloud base
// along the sun, so shadows line up with the clouds drawn in the sky). Self-contained: own uniform, usable in any stage.
export const CLOUD = /* glsl */`
uniform vec4 uCloud;
float cHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float cNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(cHash(i), cHash(i + vec2(1.0, 0.0)), f.x), mix(cHash(i + vec2(0.0, 1.0)), cHash(i + vec2(1.0, 1.0)), f.x), f.y); }
float cHash3(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float cNoise3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(cHash3(i), cHash3(i + vec3(1, 0, 0)), f.x), mix(cHash3(i + vec3(0, 1, 0)), cHash3(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(cHash3(i + vec3(0, 0, 1)), cHash3(i + vec3(1, 0, 1)), f.x), mix(cHash3(i + vec3(0, 1, 1)), cHash3(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
float cloudField(vec2 xz) { vec2 q = (xz + uCloud.xy) * (1.0 / ${CLOUD_K.scale.toFixed(1)}); q += 0.24 * sin(q.yx * 1.7 + vec2(0.3, 1.9)); vec2 r = mat2(0.8, -0.6, 0.6, 0.8) * q; return cNoise(q) * 0.62 + cNoise(r * 2.37 + 7.1) * 0.38 + 0.34 * (cNoise(r * 0.21 + 2.7) - 0.52); }   // the last term groups the puffs into fields with clear sky between
float cloudShade(vec3 p) {
  ${LIGHT.clouds ? `vec2 xz = p.xz + uCloud.zw * max(${CLOUD_K.base.toFixed(1)} - p.y, 0.0);
  return 1.0 - ${CLOUD_K.shade.toFixed(2)} * smoothstep(${(CLOUD_K.cover + 0.02).toFixed(2)}, ${(CLOUD_K.cover + 0.2).toFixed(2)}, cloudField(xz));   // ~ the sky clouds' base threshold` : 'return 1.0;'}
}`;

// Terrain light baked by stage.js (one tap): cast shadow and sky occlusion of the ground under p. The fine cascade
// (8 km, 4 m texels) is used where it covers p, the coarse one (64 km) elsewhere. n is unused (kept for callers).
export const SHADOW = /* glsl */`
${CLOUD}
uniform sampler2D uHMap, uLightC, uLightF, uObjS, uObjNS;
uniform vec4 uHMapRect, uLightRC, uLightRF, uObjR, uObjNR;
uniform mat4 uHMapMat;
// [perf] textureLod everywhere (none of these targets has mipmaps): a gradient fetch inside a branch makes the D3D
// compiler flatten the branch (X3595), so every pixel paid all the object-shadow taps
// rotated-grid 4-tap filter of an object-shadow texture (texel-sized stair steps on building and tree shadow edges)
vec2 objTaps(sampler2D t, vec2 o) {
  const float tx = 1.0 / 2048.0;
  return 0.25 * (textureLod(t, o + vec2(0.6, 0.2) * tx, 0.0).rg + textureLod(t, o + vec2(-0.2, 0.6) * tx, 0.0).rg
               + textureLod(t, o + vec2(-0.6, -0.2) * tx, 0.0).rg + textureLod(t, o + vec2(0.2, -0.6) * tx, 0.0).rg);
}
float objW(vec2 o, float k) { vec2 e = min(o, 1.0 - o); return smoothstep(0.0, k, min(e.x, e.y)); }
vec2 terrainLight(vec3 p) {
  if (uLightRC.w < 0.5) return vec2(1.0);
  vec2 f = vec2((p.x - uLightRF.x) / uLightRF.z + 0.5, 0.5 - (p.z - uLightRF.y) / uLightRF.z);
  vec2 c = vec2((p.x - uLightRC.x) / uLightRC.z + 0.5, 0.5 - (p.z - uLightRC.y) / uLightRC.z);
  vec2 lc = textureLod(uLightC, c, 0.0).rg;
  vec2 e = min(f, 1.0 - f);
  float wf = smoothstep(0.0, 0.06, min(e.x, e.y));
  vec4 lf = wf > 0.0 ? textureLod(uLightF, f, 0.0) : vec4(1.0);
  vec2 tl = mix(lc, lf.rg, wf);
  // objects: buildings stamped into the fine cascade (B shadow, A contact; 4 m, out to ~4 km), replaced near the camera by
  // the object-shadow levels (trees + buildings: 1 m within 1 km, 0.31 m within 320 m)
  vec2 ob = mix(vec2(1.0), lf.ba, wf);
  float wn = uObjNR.w > 0.5 ? objW(vec2((p.x - uObjNR.x) / uObjNR.z + 0.5, 0.5 - (p.z - uObjNR.y) / uObjNR.z), 0.12) : 0.0;
  if (uObjR.w > 0.5 && wn < 1.0) {
    vec2 o = vec2((p.x - uObjR.x) / uObjR.z + 0.5, 0.5 - (p.z - uObjR.y) / uObjR.z);
    float wo = objW(o, 0.08);
    if (wo > 0.0) ob = mix(ob, objTaps(uObjS, o), wo);
  }
  // [perf] near level: one bilinear tap (0.31 m texels have no visible stairs)
  if (wn > 0.0) ob = mix(ob, textureLod(uObjNS, vec2((p.x - uObjNR.x) / uObjNR.z + 0.5, 0.5 - (p.z - uObjNR.y) / uObjNR.z), 0.0).rg, wn);
  ob.r = mix(0.1, 1.0, smoothstep(0.15, 0.95, (ob.r - 0.1) / 0.9));   // soft re-sharpen of the filtered edge
  return vec2(min(tl.r, ob.r) * cloudShade(p), tl.g * ob.g);   // [light] cloud shadow on the direct sun
}
// coarse cascade only (62 m texels): for near-vertical walls, where the 2.5D fine texture repeats one texel down the
// whole face and draws vertical curtains of shadow
vec2 terrainLightCoarse(vec3 p) {
  if (uLightRC.w < 0.5) return vec2(1.0);
  return textureLod(uLightC, vec2((p.x - uLightRC.x) / uLightRC.z + 0.5, 0.5 - (p.z - uLightRC.y) / uLightRC.z), 0.0).rg * vec2(cloudShade(p), 1.0);   // [light]
}
// rock walls: the light map holds one value per ground point, so on a wall every texel became a bar over its whole height.
// The wall takes the light of the open ground just in front of it, averaged over ~120 m along the face (nh: its horizontal
// facing, smooth).
float terrainLightWall(vec3 p, vec2 nh) {
  if (uLightRC.w < 0.5) return 1.0;
  nh /= max(length(nh), 1e-3); vec2 q = p.xz + nh * 24.0, t = vec2(-nh.y, nh.x) * 30.0; float s = 0.0;
  for (int i = -2; i <= 2; i++) { vec2 g = q + t * float(i); s += (i == 0 ? 0.28 : i * i == 1 ? 0.22 : 0.14) * textureLod(uLightC, vec2((g.x - uLightRC.x) / uLightRC.z + 0.5, 0.5 - (g.y - uLightRC.y) / uLightRC.z), 0.0).r; }
  return s * cloudShade(p);
}
float terrainShadow(vec3 p, vec3 n) { return terrainLight(p).r; }
float valleyAO(vec3 p) { return terrainLight(p).g; }`;

// Light for generated albedo (terrain, meadow, forest): sun + blue sky light, normalised so flat sunlit ground at the
// default sun receives 1; sun-facing slopes up to ~1.3, shadow ~0.36 (never black). Include after ATMOS and SHADOW.
export const RELIEF = /* glsl */`
#define PHOTO_GAIN ${(1 / EXPOSURE).toFixed(3)}   // 1.0: kept for modules that still multiply by it
vec3 reliefLight(vec3 n, float sh, float ao) {
  float sRef = max(uSunDir.y, 0.3);
  vec3 sunT = uSunCol * (1.0 / 1.36);                                 // ~1 by day, dim and orange at dusk
  float ambK = dot(uAmbient, vec3(0.2126, 0.7152, 0.0722)) * (1.0 / 0.2);
  float direct = min(max(dot(n, uSunDir), 0.0) * sh / sRef, 1.2);
  // shadow = blue open-shade light, ~33 % of flat sunlit ground (never black); flat sunlit ground = 1 per channel
  const vec3 SHADE = vec3(0.36, 0.42, 0.56);   // blue sky fill: ref shaded rock ~62/73/96
  ${LIGHT.pal || LIGHT.bounce ? `// [light] palette: warmer, stronger sun and a darker, cooler sky fill (shade / sun ~0.39 -> ~0.29 on flat ground)
  vec3 sun = sunT * direct * 0.65 ${LIGHT.pal ? '* 1.1 * LSUN' : ''};
  vec3 sky = SHADE * ambK * ao ${LIGHT.pal ? '* LSKY' : ''};
  ${LIGHT.bounce ? `// [light] bounce: walls and undersides see less sky and get light reflected off the sunlit ground below them
  // (green-yellow meadow / path albedo ~0.2-0.3, view factor 0.5 on a wall, 1 facing down)
  float dn = 0.5 - 0.5 * n.y;
  sky *= 1.0 - 0.4 * dn;
  sun += vec3(0.22, 0.21, 0.11) * sunT * min(max(uSunDir.y, 0.0) / sRef, 1.0) * dn * ao;` : ''}
  return (sun + sky) / (vec3(0.65) + SHADE);` : 'return (sunT * direct * 0.65 + SHADE * ambK * ao) / (vec3(0.65) + SHADE);'}
}
`;

export const SKY_VERT = /* glsl */`
varying vec3 vDir;
void main() { vDir = normalize((modelMatrix * vec4(position, 0.0)).xyz); vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * vDir, 1.0); gl_Position = p.xyww; }   /* by direction only: a 1 m dome at the camera's map position (up to 100 km) was rounded to 8 mm, the clouds jittered by up to 0.4 degrees */`;
export const SKY_FRAG = /* glsl */`
varying vec3 vDir;
${ATMOS}
${CLOUD}
uniform float uReflPass; ${CUMULUS ? '' : 'uniform sampler2D uCirrus;'}
#define CSTEPS ${Math.max(12, Math.min(128, +(_LQ.get('csteps') || 24)))}
void main() {
  vec3 d = normalize(vDir);
  vec3 col = skyColor(d);
  float ca = dot(d, uSunDir);
  col += uSunCol * 14.0 * smoothstep(0.99985, 0.99993, ca) + uSunCol * 0.25 * pow(max(ca, 0.0), 600.0) + uSunCol * 2.4 * smoothstep(0.32, 0.08, uSunDir.y) * smoothstep(0.15, 0.3, uSunCol.r) * pow(max(ca, 0.0), 2600.0);   // low sun: a glowing ball, not a pale disc
  ${CUMULUS ? '' : `// high ice cloud: thin streaks at 9.5 km (cirrus.js makes the texture), thinner towards the horizon and while flying up to them
  { float up = max(d.y, 0.004), h = max(9500.0 - cameraPosition.y, 200.0), tc = 2.0 * h / (up + sqrt(up * up + 4.0 * h / ${(2 * EARTH_R).toFixed(1)}));
    vec2 q = (cameraPosition.xz + d.xz * tc + uCloud.xy * 2.2) * (1.0 / 42000.0); q = mat2(0.86, 0.5, -0.5, 0.86) * q;
    float wa = texture2D(uCirrus, q * 0.7).r, f = texture2D(uCirrus, vec2(q.x * 0.55 + wa * 0.2, q.y * 2.6 + wa * 0.35)).g, f2 = texture2D(uCirrus, vec2(q.x * 1.9 + wa * 0.4, q.y * 9.0)).b;
    float c = smoothstep(0.62, 1.0, f * 0.72 + f2 * 0.34) * smoothstep(0.38, 0.62, wa) * 0.42 * smoothstep(0.015, 0.14, d.y) * (1.0 - smoothstep(8300.0, 9100.0, cameraPosition.y));
    float ph = 0.4375 / (12.566 * pow(max(1.5625 - 1.5 * ca, 1e-4), 1.5)); vec3 cs = uSunCol * (0.52 + 1.6 * ph) + uHorizon * 0.2; col = mix(col, mix(cs, skyColor(d), 0.25), c); }`}
  ${LIGHT.clouds ? `// [light] cumulus: the field of cloudShade() (same base shapes as the cloud shadows on the ground) as a 1 km layer above
  // the base, with billowy detail eroding the edges, flat bases and domed tops (the threshold rises with height). Lit by a
  // short march toward the sun (Beer-Lambert + powder: dark cores, bright rims), a forward-scattering phase (silver lining
  // against the sun), sky light from above and a darker base. 24 jittered steps, sky pixels only; seen from below and
  // from inside the layer.
  float CT = ${(CLOUD_K.base + 1000).toFixed(1)};
  if (${VOL ? 'uReflPass > 0.5 && ' : ''}d.y > 0.0 && cameraPosition.y < CT) {
    float t0 = max(0.0, (${CLOUD_K.base.toFixed(1)} - cameraPosition.y) / max(d.y, 0.012));
    float t1 = (CT - cameraPosition.y) / max(d.y, 0.012);
    t1 = min(t1, t0 + 5000.0);                                   // horizontal run capped (low rays): steps stay <= ~210 m
    float span = t1 - t0, dt; bool ins = t0 <= 0.0;               // inside / just under the layer: short steps first, no grain rings around the camera
    float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));   // interleaved gradient noise: finer grain than white noise
    vec3 sd = normalize(uSunDir + vec3(0.0, 0.05, 0.0));
    float mu = dot(d, sd);
    float hg1 = (1.0 - 0.36) / pow(1.0 + 0.36 - 1.2 * mu, 1.5), hg2 = (1.0 - 0.04) / pow(1.0 + 0.04 + 0.4 * mu, 1.5);
    float phase = mix(hg2, hg1, 0.6) * 0.55;                     // forward peak + a little back-scatter
    vec3 skyTop = mix(uHorizon, uZenith, 0.55) * 0.62 + uAmbient * 0.45, skyBase = mix(uHorizon, uZenith, 0.3) * 0.36 + uAmbient * 0.22;
    vec3 acc = vec3(0.0); float tr = 1.0;
    for (int k = 0; k < CSTEPS; k++) {
      float s0 = float(k) / float(CSTEPS), s1 = float(k + 1) / float(CSTEPS); if (ins) { s0 *= s0; s1 *= s1; }
      dt = span * (s1 - s0); float t = t0 + span * s0 + dt * jit;
      vec3 p = cameraPosition + d * t;
      float hk = clamp((p.y - ${CLOUD_K.base.toFixed(1)}) / 1000.0, 0.0, 1.0);
      vec2 q = p.xz + uCloud.xy;
      float f = cloudField(p.xz) + 0.3 * (cNoise(q * (1.0 / 520.0) + 3.3) - 0.5);
      float shape = f - (${CLOUD_K.cover.toFixed(2)} + 0.05 + 0.26 * hk * hk) - 0.06 * (1.0 - smoothstep(0.0, 0.08, hk));   // dome; soft flat base
      if (shape > -0.12) {
        // cauliflower billows: three octaves eroding the outline from the puff scale down, stronger up the towers
        vec3 q3 = vec3(q.x, p.y - uCloud.x * 0.15, q.y);           // 3D: no columns; tops boil slowly upward with time
        float det = cNoise3(q3 * (1.0 / 420.0)) * 0.55;
        if (t < 16000.0) det += cNoise3(q3 * (1.0 / 160.0) + 5.2) * 0.3 + cNoise3(q3 * (1.0 / 66.0) + 1.3) * 0.15; else det += 0.225;   // far: the fine octaves average out
        float den = clamp((shape - 0.42 * (0.62 - det) * (0.45 + 0.55 * hk) - 0.01) * 11.0, 0.0, 1.0);
        if (den > 0.001) {
          // light: optical depth toward the sun (two taps)
          float od = 0.0;
          for (int j = 1; j <= 2; j++) {
            vec3 ps = p + sd * (float(j * j) * 160.0);
            float hs = clamp((ps.y - ${CLOUD_K.base.toFixed(1)}) / 1000.0, 0.0, 1.0);
            od += clamp((cloudField(ps.xz) - (${CLOUD_K.cover.toFixed(2)} + 0.05 + 0.26 * hs * hs)) * 9.0, 0.0, 1.0);
          }
          float beer = exp(-od * 1.8) + 0.12 * exp(-od * 0.35), powder = 1.0 - exp(-den * 3.0);
          vec3 sun = uSunCol * (beer * phase * (0.35 + 0.65 * powder) * 2.1);
          vec3 amb = mix(skyBase, skyTop, smoothstep(0.0, 0.8, hk)) * (0.75 + 0.25 * det);   // sky light; crevices between billows darker
          vec3 cl = sun + amb;
          float a = 1.0 - exp(-den * dt * 0.012);
          acc += tr * a * cl; tr *= 1.0 - a;
          if (tr < 0.02) break;
        }
      }
    }
    float cov = 1.0 - tr;
    if (cov > 0.0) {
      vec3 cc = acc / max(cov, 1e-3);
      float fade = smoothstep(0.0, 0.05, d.y) * exp(-t0 / 70000.0);
      cc = mix(cc, col, 1.0 - exp(-t0 / 30000.0));                // far clouds sink into the horizon light
      col = mix(col, cc, cov * fade);
    }
  }` : ''}
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
