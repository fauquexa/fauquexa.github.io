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
};

export const CURV_VERT = /* glsl */`
uniform vec3 uCamPos;
vec4 curved(vec4 wp) {
  vec2 d = wp.xz - uCamPos.xz;
  wp.y -= dot(d, d) * (1.0 / 12742000.0);          // d^2 / 2R
  return wp;
}`;

export const ATMOS = /* glsl */`
uniform vec3 uSunDir, uSunCol, uZenith, uHorizon, uAmbient;
uniform float uHaze;
vec3 skyColor(vec3 d) {
  float y = max(d.y, 0.0);
  float sunH = uSunDir.y;
  vec3 col = mix(uHorizon, uZenith, pow(y, 0.42));
  float ca = max(dot(d, uSunDir), 0.0);
  // horizon glow toward the sun (warmer when the sun is low)
  float low = 1.0 - smoothstep(0.0, 0.45, sunH);
  float horiz = exp(-y * 7.0);
  col += uSunCol * horiz * (0.06 + 0.45 * low) * pow(ca, 3.0);
  col += uSunCol * (0.06 * pow(ca, 10.0) + 0.35 * pow(ca, 180.0));
  if (d.y < 0.0) col = mix(col, uHorizon * 0.9, clamp(-d.y * 6.0, 0.0, 1.0));
  return col;
}
// height-fog style aerial perspective between camera c and point p
vec3 aerial(vec3 col, vec3 p, vec3 c) {
  vec3 v = p - c; float dist = length(v); vec3 rd = v / max(dist, 1e-3);
  const float H = 2400.0, h0 = 600.0;
  float d0 = 1.0 / 42000.0 * uHaze;
  float k = rd.y * dist / H;
  float od = d0 * exp(-(c.y - h0) / H) * dist * (abs(k) < 1e-3 ? 1.0 - 0.5 * k : (1.0 - exp(-k)) / k);
  vec3 T = exp(-od * vec3(0.55, 0.85, 1.45));
  vec3 ins = skyColor(normalize(vec3(rd.x, max(rd.y, 0.0) * 0.6 + 0.02, rd.z)));
  return col * T + ins * (1.0 - T);
}`;

export const SHADOW = /* glsl */`
uniform sampler2D uHMap;
uniform vec4 uHMapRect;
uniform mat4 uHMapMat;
float terrainShadow(vec3 p, vec3 n) {
  if (uHMapRect.w < 0.5 || uSunDir.y < -0.05) return uSunDir.y < -0.05 ? 0.0 : 1.0;
  vec3 L = uSunDir;
  float res = 1.0, t = 25.0;
  vec3 o = p + n * 6.0;
  for (int i = 0; i < 18; i++) {
    vec3 q = o + L * t;
    vec2 uv = (uHMapMat * vec4(q, 1.0)).xy * 0.5 + 0.5;
    if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0 || q.y > 4900.0) break;
    float h = texture2D(uHMap, uv).r;
    res = min(res, 9.0 * (q.y - h) / t + 0.5);
    if (res < 0.0) break;
    t *= 1.45;
  }
  return smoothstep(0.0, 1.0, res);
}`;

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
  col += uSunCol * 8.0 * smoothstep(0.99985, 0.99993, ca);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
