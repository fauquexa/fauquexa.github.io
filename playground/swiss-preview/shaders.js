// Shared GLSL: Earth curvature, analytic sky + aerial perspective, terrain-heightmap soft shadows.
import * as THREE from 'three';

// One uniform set shared by every material (sun, sky, haze, shadow heightmap).
export const U = {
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
  // baked terrain light (stage.js): R cast shadow, G sky occlusion; coarse 64 km and fine 8 km cascades (cx, cz, size, on)
  uLightC: { value: null }, uLightF: { value: null },
  uLightRC: { value: new THREE.Vector4(0, 0, 1, 0) }, uLightRF: { value: new THREE.Vector4(0, 0, 1, 0) },
  uObjS: { value: null }, uObjR: { value: new THREE.Vector4(0, 0, 1, 0) },   // tree + building ground shadows (stage.js), 2 km at 1 m
};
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
}`;

export const ATMOS = /* glsl */`
uniform vec3 uSunDir, uSunCol, uZenith, uHorizon, uAmbient;
uniform float uHaze, uHazeStart;
vec3 skyColor(vec3 d) {
  float y = max(d.y, 0.0);
  float sunH = uSunDir.y;
  vec3 col = mix(uHorizon, uZenith, pow(y, 0.5));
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
  vec3 T = exp(-od * vec3(0.5, 1.15, 2.85));
  vec3 ins = mix(skyColor(normalize(vec3(rd.x, max(rd.y, 0.0) * 0.6 + 0.02, rd.z))), uHorizon, 0.45);
  vec3 a = 1.0 - T; a = mix(vec3(dot(a, vec3(0.2126, 0.7152, 0.0722))), a, 0.55);   // less saturated blue on dark ground (no navy forest)
  return col * (1.0 - a) + ins * a;
}`;

// Terrain light baked by stage.js (one tap): cast shadow and sky occlusion of the ground under p. The fine cascade
// (8 km, 4 m texels) is used where it covers p, the coarse one (64 km) elsewhere. n is unused (kept for callers).
export const SHADOW = /* glsl */`
uniform sampler2D uHMap, uLightC, uLightF, uObjS;
uniform vec4 uHMapRect, uLightRC, uLightRF, uObjR;
uniform mat4 uHMapMat;
vec2 terrainLight(vec3 p) {
  if (uLightRC.w < 0.5) return vec2(1.0);
  vec2 f = vec2((p.x - uLightRF.x) / uLightRF.z + 0.5, 0.5 - (p.z - uLightRF.y) / uLightRF.z);
  vec2 c = vec2((p.x - uLightRC.x) / uLightRC.z + 0.5, 0.5 - (p.z - uLightRC.y) / uLightRC.z);
  vec2 lc = texture2D(uLightC, c).rg;
  vec2 e = min(f, 1.0 - f);
  float wf = smoothstep(0.0, 0.06, min(e.x, e.y));
  vec2 tl = wf > 0.0 ? mix(lc, texture2D(uLightF, f).rg, wf) : lc;
  // objects (trees, buildings) near the camera: their cast shadow (R, min) and contact darkening (G, multiply)
  if (uObjR.w > 0.5) {
    vec2 o = vec2((p.x - uObjR.x) / uObjR.z + 0.5, 0.5 - (p.z - uObjR.y) / uObjR.z);
    vec2 eo = min(o, 1.0 - o);
    float wo = smoothstep(0.0, 0.08, min(eo.x, eo.y));
    if (wo > 0.0) {
      // rotated-grid 4-tap filter (texel-sized stair steps on building and tree shadow edges), then a soft re-sharpen
      const float tx = 1.0 / 2048.0;
      vec2 ob = 0.25 * (texture2D(uObjS, o + vec2(0.6, 0.2) * tx).rg + texture2D(uObjS, o + vec2(-0.2, 0.6) * tx).rg
                      + texture2D(uObjS, o + vec2(-0.6, -0.2) * tx).rg + texture2D(uObjS, o + vec2(0.2, -0.6) * tx).rg);
      ob.r = mix(0.1, 1.0, smoothstep(0.15, 0.95, (ob.r - 0.1) / 0.9));
      ob = mix(vec2(1.0), ob, wo); tl = vec2(min(tl.r, ob.r), tl.g * ob.g);
    }
  }
  return tl;
}
// coarse cascade only (62 m texels): for near-vertical walls, where the 2.5D fine texture repeats one texel down the
// whole face and draws vertical curtains of shadow
vec2 terrainLightCoarse(vec3 p) {
  if (uLightRC.w < 0.5) return vec2(1.0);
  return texture2D(uLightC, vec2((p.x - uLightRC.x) / uLightRC.z + 0.5, 0.5 - (p.z - uLightRC.y) / uLightRC.z)).rg;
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
  return (sunT * direct * 0.65 + SHADE * ambK * ao) / (vec3(0.65) + SHADE);
}
`;

export const SKY_VERT = /* glsl */`
varying vec3 vDir;
void main() { vDir = normalize((modelMatrix * vec4(position, 0.0)).xyz); vec4 p = projectionMatrix * viewMatrix * vec4((modelMatrix * vec4(position, 0.0)).xyz + cameraPosition, 1.0); gl_Position = p.xyww; }`;
export const SKY_FRAG = /* glsl */`
varying vec3 vDir;
${ATMOS}
void main() {
  vec3 d = normalize(vDir);
  vec3 col = skyColor(d);
  float ca = dot(d, uSunDir);
  col += uSunCol * 14.0 * smoothstep(0.99985, 0.99993, ca) + uSunCol * 0.25 * pow(max(ca, 0.0), 600.0);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
