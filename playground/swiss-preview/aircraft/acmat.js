// Shared runtime for the hangar aircraft: materials lit by the map's uniforms (shaders.js U), the aircraft's shadow on
// itself (same method as mirage.js), the .glbz loader, node animation helpers and the propeller disc.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/GLTFLoader.js';
import { ATMOS } from '../shaders.js?v=c1226w';

const VERT = /* glsl */`
#ifdef JETP
uniform mat4 uJetP;
#endif
#ifdef BEND
uniform vec3 uBO, uBR, uBU; uniform vec2 uBend;   // wing without its flight bend on the ground: root (camera relative), right, up; (from this span on, metres per metre squared)
#endif
attribute vec4 color;
varying vec3 vW, vR, vN, vO; varying vec2 vUv; varying vec4 vC;
void main() {
  // camera relative: exact also 150 km from the origin (viewMatrix * (modelMatrix * p) rounds to a centimetre there and the skin flickers)
  vec4 eye = modelViewMatrix * vec4(position, 1.0); vR = eye.xyz * mat3(viewMatrix);
#ifdef BEND
  float bx = max(abs(dot(vR - uBO, uBR)) - uBend.x, 0.0); vec3 bd = uBU * (uBend.y * bx * bx); vR -= bd; eye.xyz -= mat3(viewMatrix) * bd;
#endif
  eye.xyz -= viewMatrix[1].xyz * dot(vR.xz, vR.xz) * (1.0 / 12742000.0);
  vW = vR + cameraPosition; vN = normalize(mat3(modelMatrix) * normal); vUv = uv; vC = color; vO = position;
#ifdef JETP
  gl_Position = uJetP * eye;
#else
  gl_Position = projectionMatrix * eye;
#endif
}`;
export const COMMON = /* glsl */`
uniform vec3 uCamPos, uGround;
uniform float uJetSh, uSelfOn, uWet, uFill, uBounce;
uniform sampler2D uSelf; uniform mat4 uSelfM;
varying vec3 vW, vR, vN, vO; varying vec2 vUv; varying vec4 vC;
${ATMOS}
float hsh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float nse(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hsh(i), hsh(i + vec2(1, 0)), f.x), mix(hsh(i + vec2(0, 1)), hsh(i + vec2(1, 1)), f.x), f.y); }
float selfSh(vec3 n) {
  if (uSelfOn < 0.5) return 1.0;
  float g = dot(n, uSunDir); if (g <= 0.0) return 1.0;
  vec3 c = (uSelfM * vec4(vR + n * (0.012 + 0.03 * (1.0 - g)) + uSunDir * 0.012, 1.0)).xyz; if (abs(c.x - 0.5) > 0.49 || abs(c.y - 0.5) > 0.49 || c.z > 1.0) return 1.0;
  float a = 6.2832 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), s = 0.0; mat2 m = mat2(cos(a), sin(a), -sin(a), cos(a));
  for (int i = 0; i < 16; i++) { float f = float(i) + 0.5, th = f * 2.39996; vec2 o = m * (vec2(cos(th), sin(th)) * sqrt(f / 16.0)) * 0.0016; s += step(c.z, textureLod(uSelf, c.xy + o, 0.0).r); }
  return s / 16.0;
}
// is the sun hidden by something further away than the own head (roof, frame)? The red light at the edge of the shade is only there in the sun, and even: with the own shadow in it, its border would glow as a line
float sunFar() {
  if (uSelfOn < 0.5) return 1.0;
  vec3 c = (uSelfM * vec4(vR + uSunDir * 0.30, 1.0)).xyz; if (abs(c.x - 0.5) > 0.49 || abs(c.y - 0.5) > 0.49 || c.z > 1.0) return 1.0;
  float s = 0.0; for (int i = 0; i < 8; i++) { float f = float(i) + 0.5, th = f * 2.39996; s += step(c.z, textureLod(uSelf, c.xy + vec2(cos(th), sin(th)) * sqrt(f / 8.0) * 0.003, 0.0).r); }
  return s / 8.0;
}
// what the skin mirrors: the map's sky, a ridge line and sunlit ground; blurred with the roughness r
vec3 envRefl(vec3 R, float r) {
  float az = atan(R.x, R.z), ridge = 0.03 + 0.055 * nse(vec2(az * 3.0 + 9.0, 1.0)) + 0.03 * nse(vec2(az * 9.0, 4.0)), w = 0.012 + r * 0.6;
  vec3 up = skyColor(normalize(vec3(R.x, max(R.y, 0.02) , R.z)));
  float cl = smoothstep(0.50, 0.74, nse(R.xz / max(R.y, 0.06) * 0.8 + 3.0) * 0.6 + nse(R.xz / max(R.y, 0.06) * 2.1) * 0.4) * smoothstep(0.05, 0.25, R.y) * (1.0 - min(r * 2.5, 1.0)); up = mix(up, uSunCol * 0.42 + uHorizon * 0.35, 0.65 * cl);
  vec3 gl = uGround * (uSunCol * max(uSunDir.y, 0.0) + uAmbient);
  float t = nse(R.xz / max(-R.y, 0.08) * 2.3); gl *= 0.75 + 0.5 * mix(0.5, t, 1.0 - min(r * 3.0, 1.0));
  vec3 far = mix(uGround * (uSunCol * 0.45 + uAmbient), uHorizon * 0.55, 0.5);
  vec3 lo = mix(far, gl, smoothstep(0.0, -0.22 - w, R.y));
  return mix(lo, up, smoothstep(ridge - w, ridge + w, R.y));
}
float ggx(float nh, float a) { float a2 = a * a, d = nh * nh * (a2 - 1.0) + 1.0; return a2 / (d * d); }
// n geometric-mapped normal, alb, rough, metal, ao, sh = sun visibility
vec3 lit(vec3 n, vec3 V, vec3 alb, float rough, float metal, float ao, float sh) {
  float nv = clamp(dot(n, V), 0.02, 1.0), nl = max(dot(n, uSunDir), 0.0);
  vec3 sun = uSunCol * LSUN;
  vec3 up = mix(uHorizon, uZenith, clamp(n.y * 0.5 + 0.5, 0.0, 1.0)) * 0.2 + uAmbient * LSKY * (0.62 + 0.38 * n.y);
  vec3 amb = mix(up, vec3(dot(up, vec3(0.3, 0.59, 0.11))), 0.35) + uGround * (sun * max(uSunDir.y, 0.0) + uAmbient) * (0.5 - 0.5 * n.y) * 1.5 * uBounce + uHorizon * 0.10;
  amb *= uFill;                                                 // light from the open sky all round; > 1 for cabins, whose windows and pale trim throw light about
  vec3 F0 = mix(vec3(0.045), alb, metal);
  vec3 F = F0 + (max(vec3(1.0 - rough), F0) - F0) * pow(1.0 - nv, 5.0);
  vec3 col = alb * (1.0 - metal) * (sun * nl * sh + amb * ao) * 0.96;
  vec3 h = normalize(uSunDir + V); float nh = max(dot(n, h), 0.0), vh = max(dot(V, h), 0.0), a = max(rough * rough, 0.0025), k = (rough + 1.0) * (rough + 1.0) / 8.0;
  vec3 Fh = F0 + (1.0 - F0) * pow(1.0 - vh, 5.0);
  col += sun * nl * sh * Fh * min(ggx(nh, a), 900.0) * 0.25 / ((nl * (1.0 - k) + k) * (nv * (1.0 - k) + k));
  // clear coat over paint: a thin, very smooth layer with its own sharp highlight and mirror image
#ifdef COAT
  { float ac = 0.0036, Fc = 0.05 + 0.70 * pow(1.0 - nv, 5.0); col *= 1.0 - Fc * 0.8; col += sun * nl * sh * (0.045 + 0.955 * pow(1.0 - vh, 5.0)) * min(ggx(nh, ac), 5000.0) * 0.25 / ((nl * 0.86 + 0.14) * (nv * 0.86 + 0.14)); col += envRefl(reflect(-V, n), 0.015) * Fc * clamp(ao * 1.25 - 0.2, 0.0, 1.0); }
#endif
  float so = clamp(pow(nv + ao, exp2(-9.0 * rough - 1.0)) - 1.0 + ao, 0.0, 1.0);
#ifdef COAT
  F *= mix(0.22, 1.0, metal);                                  // under a clear coat the pigment itself hardly mirrors: one Fresnel layer, else red turns pink at low angles
#endif
  col += envRefl(reflect(-V, n), rough) * F * so * (1.0 - 0.55 * rough);
  return col;
}`;
const PAINT = /* glsl */`
uniform sampler2D uMap, uDet; uniform float uPx, uClean;
${COMMON}
void main() {
  vec3 n = normalize(vN), V = -normalize(vR); if (dot(n, V) < 0.0 && !gl_FrontFacing) n = -n;
  vec4 pm = texture2D(uMap, vUv); vec3 alb = pm.rgb; float flake = 1.0 - pm.a; vec4 d = texture2D(uDet, vUv);       // sRGB texture, alpha 1 = plain paint, lower = metallic; d = height, roughness + dirt
  // panel lines, fasteners: bump from the height map (1 unit = 6 mm), faded where it is finer than a pixel
  vec3 q0 = dFdx(vR), q1 = dFdy(vR); vec2 s0 = dFdx(vUv), s1 = dFdy(vUv); float fw = max(length(s0), length(s1)) * uPx, near = 1.0 - smoothstep(1.2, 3.5, fw);
  if (near > 0.0) { float h = d.r; vec2 dh = vec2(texture2D(uDet, vUv + s0).r - h, texture2D(uDet, vUv + s1).r - h) * 0.0045 * near; vec3 r1 = cross(q1, n), r2 = cross(n, q0); float det = dot(q0, r1); if (abs(det) > 1e-12) n = normalize(abs(det) * n - sign(det) * (dh.x * r1 + dh.y * r2)); }
  float dirt = clamp((0.5 - d.g) * 2.0, 0.0, 1.0) * uClean;
  alb = mix(alb, alb * 0.45 + 0.012, dirt); alb *= 1.0 - 0.55 * clamp((0.5 - d.r) * 2.0, 0.0, 1.0);
  float black = 1.0 - smoothstep(0.01, 0.05, max(alb.r, max(alb.g, alb.b)));
  float rough = mix(0.42, 0.55, black) + 0.35 * dirt + (d.g - 0.5) * 0.10 * step(0.5, d.g) + 0.02 * (nse(vO.xz * 7.0 + vO.y * 5.0) - 0.5);
  // very slight unevenness of real sheet metal: only seen in the reflections
  vec2 mu = vUv * 10.37; float far = 1.0 - smoothstep(4.0, 16.0, fw), w1 = nse(mu * vec2(4.0, 9.0)) - 0.5, w2 = nse(mu * vec2(6.0, 15.0) + 31.0) - 0.5, w3 = nse(mu * vec2(2.2, 2.6) + 11.0) - 0.5;   // metres on the skin
  n = normalize(n + 0.0125 * far * vec3(w1 + 0.5 * w2, w3, w2 + w3));
  vec3 col = lit(n, V, alb, rough - 0.12 * flake, flake * (1.0 - dirt), vC.a, uJetSh * selfSh(normalize(vN) * sign(dot(normalize(vN), n))));
  gl_FragColor = vec4(aerial(col, vW, uCamPos), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const PARTS = /* glsl */`
${COMMON}
void main() {
  vec3 n = normalize(vN), V = -normalize(vR); if (dot(n, V) < 0.0 && !gl_FrontFacing) n = -n;
  vec3 alb = vC.rgb * vC.rgb;
  // handling wear: roughness breaks up, faint scuffs and grime on close view
  float cl = 1.0 - smoothstep(0.0015, 0.006, length(fwidth(vR))), g1 = nse(vO.xy * 91.0 + vO.z * 57.0), g2 = nse(vO.zy * 23.0 + vO.x * 31.0), ro = clamp(vUv.x, 0.05, 1.0);
  ro = clamp(ro + cl * ((g1 - 0.5) * 0.10 + (g2 - 0.5) * 0.12) * (0.4 + ro), 0.04, 1.0); alb *= 1.0 + cl * (g1 * g2 - 0.25) * 0.22;
  vec3 col = lit(n, V, alb, ro, vUv.y, vC.a, uJetSh * selfSh(n));
  gl_FragColor = vec4(aerial(col, vW, uCamPos), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
// crew and seat fabrics: uv = metres on the cloth. Weave and fibres close by, a soft sheen at grazing angles; the folds are in the mesh
const BUMP = /* glsl */`
vec3 bump(vec3 n, float h) { vec3 q0 = dFdx(vR), q1 = dFdy(vR), r1 = cross(q1, n), r2 = cross(n, q0); float det = dot(q0, r1); return abs(det) > 1e-13 ? normalize(abs(det) * n - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2)) : n; }
// what glossy things mirror inside a cockpit: sky through the canopy above, dark panels and consoles below
vec3 cockEnv(vec3 R, float r) { vec3 e = envRefl(R, r); float up = smoothstep(-0.10 - r, 0.16 + r, R.y + 0.10 * sin(atan(R.x, R.z) * 5.0) * 0.4); return mix(vec3(0.010, 0.011, 0.012) * dot(uSunCol, vec3(0.6)), e, up); }`;
const CLOTH = /* glsl */`
${COMMON}${BUMP}
void main() {
  vec3 n = normalize(vN), V = -normalize(vR); if (dot(n, V) < 0.0 && !gl_FrontFacing) n = -n; vec3 alb = vC.rgb * vC.rgb, n0 = n;
  float px = length(fwidth(vR)), k1 = 1.0 - smoothstep(0.00025, 0.0009, px), k2 = 1.0 - smoothstep(0.0012, 0.005, px); vec2 q = vUv;
  float fib = nse(q * vec2(420.0, 300.0)) * 0.6 + nse(q * vec2(150.0, 110.0)) * 0.4, mot = nse(q * 34.0) * 0.6 + nse(q * 11.0 + 7.0) * 0.4;
  alb *= (1.0 + 0.26 * (mot - 0.5)) * (1.0 + 0.22 * k2 * (fib - 0.5));
  if (k1 > 0.0) { float tw = sin((q.x + q.y * 0.55) * 5200.0) * 0.5 + 0.5, cr = sin((q.x * 0.55 - q.y) * 5200.0) * 0.5 + 0.5, h = tw * 0.7 + cr * 0.3; alb *= 1.0 + k1 * 0.22 * (h - 0.5); n = bump(n, h * 0.00012 * k1); }
  // fine creases a few millimetres deep, stretched along the garment
  if (k2 > 0.0) { float w = nse(vec2(q.x * 26.0, q.y * 62.0 + 2.0 * nse(q * 17.0))) + 0.5 * nse(vec2(q.x * 70.0 + 5.0, q.y * 120.0)); n = normalize(mix(n, bump(n, w * w * 0.0015), k2)); alb *= 1.0 + 0.10 * k2 * (w - 0.75); }
  float sh = uJetSh * selfSh(n0), nv = clamp(dot(n, V), 0.0, 1.0); vec3 col = lit(n, V, alb, 0.93, 0.0, vC.a, sh);
  col += alb * pow(1.0 - nv, 3.0) * 0.55 * (uAmbient * LSKY * vC.a + uSunCol * LSUN * sh * max(dot(n, uSunDir) * 0.6 + 0.2, 0.0) * 0.35);
  gl_FragColor = vec4(aerial(col, vW, uCamPos), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
// skin: light softened and reddened at the shadow edge, uneven tone, pores, stubble (uv.x)
const SKIN = /* glsl */`
${COMMON}${BUMP}
void main() {
  vec3 n = normalize(vN), V = -normalize(vR), alb = vC.rgb * vC.rgb, p = vO * 100.0; float px = length(fwidth(vR)), k = 1.0 - smoothstep(0.0004, 0.0016, px);
  float t1 = nse(p.xy * 0.55 + p.z * 0.4), t2 = nse(p.zy * 1.7 + p.x), t3 = nse(p.xy * 5.0 + p.z * 3.1); alb *= mix(vec3(1.03, 0.92, 0.89), vec3(0.97, 1.02, 1.02), t1); alb *= 0.93 + 0.14 * t2;
  float st = vUv.x, dots = smoothstep(0.52, 0.80, nse(vec2(p.x + p.z * 0.6, p.y * 0.8) * 13.0)); alb *= 1.0 - st * mix(0.12, 0.42 * dots, k) * vec3(1.0, 0.97, 0.90); alb *= 1.0 + 0.10 * k * (t3 - 0.5);
  vec3 m = k > 0.0 ? bump(n, (nse(p.xy * 9.0 + p.z * 5.0) * 0.00010 + t3 * 0.00012) * k) : n; float g = dot(m, uSunDir), sh = uJetSh * selfSh(n);
  vec3 col = lit(m, V, alb, 0.46 + 0.14 * st, 0.0, vC.a, sh), wrap = max((vec3(g) + vec3(0.32, 0.21, 0.17)) / (1.0 + vec3(0.32, 0.21, 0.17)), 0.0) - max(g, 0.0); col += alb * uSunCol * LSUN * wrap * 0.35 * sunFar() * uJetSh * vC.a;
  gl_FragColor = vec4(aerial(col, vW, uCamPos), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
// painted helmet shell: lacquer with orange peel, hairline scratches, rubbed spots and a film of dust
const GLOSS = /* glsl */`
${COMMON}${BUMP}
float hair(vec2 p, float a, float s) { p = mat2(cos(a), sin(a), -sin(a), cos(a)) * p; vec2 i = floor(p * vec2(s, s * 0.09)); float r = hsh(i), x = fract(p.x * s) - 0.5 - 0.5 * (r - 0.5) + 0.30 * sin(p.y * s * 0.09 * 3.0 + r * 9.0); return step(0.80, r) * smoothstep(0.06, 0.0, abs(x)); }
void main() {
  vec3 n = normalize(vN), V = -normalize(vR); if (dot(n, V) < 0.0 && !gl_FrontFacing) n = -n; vec3 alb = vC.rgb * vC.rgb, n0 = n, p = vO * 100.0; float px = length(fwidth(vR)), k = 1.0 - smoothstep(0.0005, 0.0022, px);
  vec3 w = abs(n); vec2 q = w.y > max(w.x, w.z) ? p.xz : w.x > w.z ? p.zy : p.xy; float rub = smoothstep(0.58, 0.85, nse(q * 0.45 + 3.0) * 0.7 + nse(q * 1.9) * 0.3), sc = k * (hair(q, 0.5, 2.1) + 0.8 * hair(q, 2.1, 3.0) + 0.6 * hair(q, 1.2, 4.3)), sm = nse(q * 0.8 + 9.0);
  float ro = 0.28 + 0.20 * rub + 0.10 * (sm - 0.5) + 0.25 * min(sc, 1.0); alb = mix(alb, alb * 0.8 + 0.035, 0.55 * min(sc, 1.0) + 0.20 * rub); alb = mix(alb, vec3(0.20, 0.19, 0.17), 0.05 * smoothstep(0.2, 1.0, n.y) * (0.6 + 0.8 * sm));
  n = normalize(n + 0.010 * k * vec3(nse(q * 6.0) - 0.5, nse(q * 6.0 + 17.0) - 0.5, nse(q * 6.0 + 41.0) - 0.5) + 0.012 * vec3(nse(q * 0.8) - 0.5, nse(q * 0.8 + 5.0) - 0.5, 0.0));
  float sh = uJetSh * selfSh(n0), nv = clamp(dot(n, V), 0.02, 1.0), nl = max(dot(n, uSunDir), 0.0); vec3 h = normalize(uSunDir + V); float nh = max(dot(n, h), 0.0), F = 0.045 + 0.7 * pow(1.0 - nv, 5.0);
  vec3 col = lit(n, V, alb, 1.0, 0.0, vC.a, sh) + uSunCol * LSUN * sh * nl * 0.045 * min(ggx(nh, ro * ro), 60.0) * 0.25 / (nl * 0.6 + nv * 0.4 + 0.1) + cockEnv(reflect(-V, n), ro) * F * vC.a;
  gl_FragColor = vec4(aerial(col, vW, uCamPos), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
// smoked visor: nearly black, with the sky and the dark cockpit mirrored in it
const VISOR = /* glsl */`
${COMMON}${BUMP}
void main() {
  vec3 n = normalize(vN), V = -normalize(vR); if (dot(n, V) < 0.0) n = -n; vec3 q = vO * 100.0; float sh = uJetSh * selfSh(n), nv = clamp(dot(n, V), 0.0, 1.0), nl = max(dot(n, uSunDir), 0.0), sm = nse(q.xy * 1.3 + q.z);
  vec3 h = normalize(uSunDir + V); float nh = max(dot(n, h), 0.0), F = 0.075 + 0.92 * pow(1.0 - nv, 5.0);
  // tint: a little light comes back from the face behind it
  vec3 col = vC.rgb * vC.rgb * (uSunCol * nl * sh * 0.6 + uAmbient) + vec3(0.0042, 0.0032, 0.0026) * nv * nv * (uAmbient + uSunCol * sh * 0.5) * 3.0;
  col += cockEnv(reflect(-V, n), 0.02) * F * 1.15 * (0.55 + 0.45 * vC.a) + uSunCol * LSUN * sh * nl * (0.05 * min(ggx(nh, 0.0032), 700.0) * 0.25 + 0.010 * pow(nh, 40.0) * (0.5 + sm));
  gl_FragColor = vec4(aerial(col, vW, uCamPos), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const GLASS = /* glsl */`
uniform vec4 uTint;
${COMMON}
void main() {
  vec3 n = normalize(vN), V = -normalize(vR); bool inside = dot(n, V) < 0.0; if (inside) n = -n;
  float nv = clamp(dot(n, V), 0.0, 1.0), F = 0.04 + 0.96 * pow(1.0 - nv, 5.0), sh = uJetSh;
  float a = clamp(uTint.a / max(nv, 0.22) + F * 0.6, 0.0, 0.9);
  vec3 col = envRefl(reflect(-V, n), 0.02) * F * (inside ? 0.45 : 1.0);
  vec3 h = normalize(uSunDir + V); float nh = max(dot(n, h), 0.0); col += uSunCol * sh * (min(ggx(nh, 0.0008), 2500.0) * 0.045 + 0.012 * pow(nh, 60.0)) * max(dot(n, uSunDir), 0.0) * (inside ? 0.4 : 1.0);
  col += uTint.rgb * (uSunCol * 0.4 * sh + uAmbient) * uTint.a;
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const GLOW = /* glsl */`
uniform float uOn; uniform vec3 uGlow;
${COMMON}
void main() {
  vec3 n = normalize(vN), V = -normalize(vR); if (dot(n, V) < 0.0) n = -n; vec3 alb = vC.rgb * vC.rgb;
  // switched off: a silvered reflector behind ribbed glass
  float rib = 1.0 - smoothstep(0.0008, 0.004, length(fwidth(vR))); vec3 m = normalize(n + 0.30 * rib * vec3(sin(vO.x * 520.0), sin(vO.y * 520.0), 0.0));
  vec3 col = lit(n, V, alb * 0.05, 0.06, 0.0, 1.0, uJetSh * selfSh(n)) + envRefl(reflect(-V, m), 0.06) * alb * (0.30 + 0.45 * dot(n, V)) + uOn * alb * uGlow * (0.4 + 0.6 * dot(n, V)) * (1.0 - vUv.y);      // uv.y: 0 glows all over, up to 1 = dark part of a lamp (aclib.lens)
  gl_FragColor = vec4(aerial(col, vW, uCamPos), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const SCREEN = /* glsl */`
uniform sampler2D uScr; uniform float uOn;
${COMMON}
void main() {
  vec3 n = normalize(vN), V = -normalize(vR); vec3 col = lit(n, V, vec3(0.012), 0.12, 0.0, vC.a, uJetSh * selfSh(n)) + texture2D(uScr, vec2(vUv.x, vUv.y)).rgb * 0.55 * uOn;
  gl_FragColor = vec4(aerial(col, vW, uCamPos), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
// the turning propeller: the blades smeared over the exposure of a frame. vUv = position in the disc (-1..1)
const DISC = /* glsl */`
uniform mat4 uCtr; uniform float uBlur, uPhase, uBlades; uniform vec4 uBand;
${COMMON}
void main() {
  vec2 p = vUv * 2.0 - 1.0; float r = length(p); if (r > 1.0 || r < 0.2) discard;
  float R = 1.194, chord = mix(0.12, 0.225, smoothstep(0.17, 0.5, r)) * (1.0 - 0.45 * smoothstep(0.72, 1.0, r)), pitch = 1.0 - 0.75 * r;   // projected chord
  float cov = uBlades * chord * mix(0.72, 0.98, r) / (6.2832 * r * R);
  // the camera catches each blade over a part of a turn: five soft-edged arcs that creep round, over a faint full disc
  float a = fract((atan(p.y, p.x) - uPhase) * uBlades / 6.2832), arc = 0.40, st = 0.35 + 1.75 * smoothstep(0.0, 0.16, a) * smoothstep(arc + 0.24, arc - 0.02, a);
  float band = smoothstep(0.022, -0.012, abs(r - uBand.x) - uBand.y) + smoothstep(0.022, -0.012, abs(r - uBand.z) - uBand.w); band *= clamp(st - 0.35, 0.0, 1.0);
  float al = clamp(cov * st * 0.62, 0.0, 1.0) * smoothstep(1.0, 0.93, r) * smoothstep(0.2, 0.24, r);
  vec3 n = normalize(vN), V = -normalize(vR); float edge = abs(dot(n, V)); al *= mix(1.6, 1.0, smoothstep(0.0, 0.35, edge));
  vec3 amb = uAmbient + uHorizon * 0.15, alb = mix(vec3(0.012, 0.013, 0.015), vec3(0.20), clamp(band, 0.0, 1.0));
  // sun glint: each blade element flashes when its (twisted) face mirrors the sun: a bright sector
  vec3 h = normalize(uSunDir + V);
  vec3 rad = normalize(vW - (uCtr * vec4(0.0, 0.0, 0.0, 1.0)).xyz), tn = normalize(cross(rad, n)), bn = normalize(n * cos(pitch * 0.9) + tn * sin(pitch * 0.9));
  float gl = pow(abs(dot(bn, h)), 90.0) + 0.35 * pow(abs(dot(bn, h)), 14.0);
  vec3 col = alb * (uSunCol * (0.25 + 0.5 * abs(dot(bn, uSunDir))) * uJetSh + amb) + uSunCol * uJetSh * gl * 0.10;
  al = clamp(al * uBlur, 0.0, 0.85);
  gl_FragColor = vec4(aerial(col, vW, uCamPos), al);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class AcMaterials {
  /** U: the map's uniform set (shaders.js); it may also carry uJetP (own projection in the cockpit) and uJetSh (sun / terrain shade 0..1) */
  constructor(U) {
    this.shared = { ...U, uGround: U.uGround || { value: new THREE.Color(0.115, 0.14, 0.06) }, uJetSh: U.uJetSh || { value: 1 }, uFill: { value: 1 }, uBounce: { value: 1 }, uWet: { value: 0 }, uSelf: { value: null }, uSelfM: { value: new THREE.Matrix4() }, uSelfOn: { value: 0 } };
    this.defines = U.uJetP ? { JETP: 1 } : {}; this.all = [];
  }
  /** wing that bends in flight, before any material is made: from = span where it starts, k = metres per metre squared; uBend.y is the part taken off again (0 = as built) */
  bend(from) {
    const v = () => ({ value: new THREE.Vector3() }); Object.assign(this.shared, { uBO: v(), uBR: v(), uBU: v(), uBend: { value: new THREE.Vector2(from, 0) } }); this.defines.BEND = 1;
  }
  make(frag, uniforms = {}, opt = {}) { const m = new THREE.ShaderMaterial({ uniforms: { ...this.shared, ...uniforms }, vertexShader: VERT, fragmentShader: frag, defines: { ...this.defines }, ...opt }); this.all.push(m); return m; }
  paint(map, det, px = 4096) { return this.make('#define COAT\n' + PAINT, { uMap: { value: map }, uDet: { value: det }, uPx: { value: px }, uClean: { value: 1 } }); }
  /** fill: factor on the soft light, own to this material (1 = shared default) */
  parts(fill = 0) { return this.make(PARTS, fill ? { uFill: { value: fill } } : {}); }
  /** crew and seats: materials named cloth, skin, gloss, visor in the GLB */
  crew(fill = 0) { const u = () => (fill ? { uFill: { value: fill } } : {}); return { cloth: this.make(CLOTH, u()), skin: this.make(SKIN, u()), gloss: this.make(GLOSS, u()), visor: this.make(VISOR) }; }
  glass(tint = [0.72, 0.8, 0.8, 0.045]) { return this.make(GLASS, { uTint: { value: new THREE.Vector4(...tint) } }, { transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }); }
  glow(color = 0xffffff, k = 6) { return this.make(GLOW, { uOn: { value: 0 }, uGlow: { value: new THREE.Color(color).multiplyScalar(k) } }); }
  screen(tex) { return this.make(SCREEN, { uScr: { value: tex }, uOn: { value: 1 } }); }
  disc(blades, band) { return this.make(DISC, { uCtr: { value: new THREE.Matrix4() }, uBlur: { value: 1 }, uPhase: { value: 0 }, uBlades: { value: blades }, uBand: { value: new THREE.Vector4(...band) } }, { transparent: true, depthWrite: false, side: THREE.DoubleSide }); }
  dispose() { for (const m of this.all) m.dispose(); }
}

/** depth of the aircraft seen from the sun, for its shadow on itself (mirage.js selfShadow); radius = half extent in metres */
export class SelfShadow {
  constructor(shared, radius, size = 2048) { this.u = shared; this.r = radius; this.size = size; this.rt = null; this.skip = new Set(); this.c = new THREE.Vector3(); this.W = new THREE.Matrix4();
    // the shaders look the shadow up camera-relative: matrix for the camera that is drawing (set as onBeforeRender on every mesh)
    this.relative = (r, sc, cam) => { const e = cam.matrixWorld.elements; this.u.uSelfM.value.copy(this.W).multiply(_t.makeTranslation(e[12], e[13], e[14])); };
  }
  render(r, camera, group, center) {
    const u = this.u, s = u.uSunDir.value; group.updateMatrixWorld(true); this.c.copy(center).applyMatrix4(group.matrixWorld);
    const on = group.visible && u.uJetSh.value > 0.02 && s.y > -0.05 && camera.position.distanceToSquared(this.c) < 250000; u.uSelfOn.value = on ? 1 : 0; if (!on) return;
    const R = this.r;
    if (!this.rt) {
      const z = this.size; this.rt = new THREE.WebGLRenderTarget(z, z, { depthTexture: new THREE.DepthTexture(z, z, THREE.UnsignedIntType), generateMipmaps: false }); u.uSelf.value = this.rt.depthTexture;
      this.cam = new THREE.OrthographicCamera(-R, R, R, -R, 1, 1 + 2.4 * R); this.mat = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
      if (u.uBend) {                                                       // the same bend in the picture of the shadow
        const b = this.b = { uBO: { value: new THREE.Vector3() }, uBR: { value: new THREE.Vector3() }, uBU: { value: new THREE.Vector3() }, uBend: u.uBend };
        this.mat.onBeforeCompile = (q) => { Object.assign(q.uniforms, b); q.vertexShader = 'uniform vec3 uBO, uBR, uBU; uniform vec2 uBend;\n' + q.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n float bx = max(abs(dot(mvPosition.xyz - uBO, uBR)) - uBend.x, 0.0); mvPosition.xyz -= uBU * (uBend.y * bx * bx); gl_Position = projectionMatrix * mvPosition;'); };
      }
    }
    const c = this.cam; c.up.set(0, 1, 0); if (Math.abs(s.y) > 0.98) c.up.set(1, 0, 0);
    c.position.copy(this.c).addScaledVector(s, 1 + 1.2 * R); c.lookAt(this.c); c.updateMatrixWorld(); c.updateProjectionMatrix();
    if (this.b) { const m = _t.multiplyMatrices(c.matrixWorldInverse, group.matrixWorld), e = m.elements; this.b.uBO.value.set(e[12], e[13], e[14]); this.b.uBR.value.set(e[0], e[1], e[2]); this.b.uBU.value.set(e[4], e[5], e[6]); }
    this.W.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse); this.relative(null, null, camera);
    const back = []; group.traverse((o) => { if (!o.isMesh && !o.isPoints && !o.isSprite && !o.isLine) return; back.push([o, o.material, o.visible]); if (o.isMesh && !this.skip.has(o) && !o.material.transparent) o.material = this.mat; else o.visible = false; });
    const t = r.getRenderTarget(), ac = r.autoClear; r.autoClear = true; r.setRenderTarget(this.rt); r.render(group, c); r.setRenderTarget(t); r.autoClear = ac;
    for (const [o, m, v] of back) { o.material = m; o.visible = v; }
  }
  dispose() { this.rt?.depthTexture.dispose(); this.rt?.dispose(); this.mat?.dispose(); }
}

/** undo the difference filter of aclib.py Model.write (vertex stride 20 = 4 words, 4 bytes, 2 words, 4 bytes) */
function unfilter(buf) {
  const d = new DataView(buf), jl = d.getUint32(12, true), g = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl))); if (!g.scenes[0].extras?.filter) return;
  const wo = [0, 2, 4, 6, 12, 14], bo = [8, 9, 10, 11, 16, 17, 18, 19], size = {}; for (const a of g.accessors) size[a.bufferView] = a.componentType === 5125 ? 4 : 2;
  g.bufferViews.forEach((v, i) => {
    const o = 28 + jl + v.byteOffset, s = new Uint8Array(buf.slice(o, o + v.byteLength)), t = new Uint8Array(buf, o, v.byteLength);
    if (v.target === 34962) {
      const n = v.byteLength / 20; for (let k = 0; k < 6; k++) { let p = 0; for (let j = 0; j < n; j++) { const z = s[k * n + j] | s[(k + 6) * n + j] << 8; p = p + ((z >>> 1) ^ -(z & 1)) & 65535; t[j * 20 + wo[k]] = p & 255; t[j * 20 + wo[k] + 1] = p >> 8; } }
      for (let k = 0; k < 8; k++) { let p = 0; for (let j = 0; j < n; j++) t[j * 20 + bo[k]] = p = p + s[(12 + k) * n + j] & 255; }
    } else { const w = size[i], n = v.byteLength / w; let p = 0; for (let j = 0; j < n; j++) { let z = 0; for (let k = w - 1; k >= 0; k--) z = z * 256 + s[k * n + j]; p += z % 2 ? -(z + 1) / 2 : z / 2; for (let k = 0, q = p; k < w; k++) { t[j * w + k] = q & 255; q = Math.floor(q / 256); } } }
  });
}
/** fetch a gzipped GLB (.glbz) and parse it; also accepts a body the server already decompressed */
export async function loadGLBZ(url) {
  const res = await fetch(url); if (!res.ok) throw new Error(url + ' ' + res.status);
  let buf = await res.arrayBuffer(); const b = new Uint8Array(buf, 0, 2);
  if (b[0] === 0x1f && b[1] === 0x8b) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  unfilter(buf); return new Promise((ok, no) => new GLTFLoader().parse(buf, '', ok, no));
}
export async function loadTexture(url, { srgb = true, rg = false, aniso = 8 } = {}) {
  const im = await createImageBitmap(await (await fetch(url)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const t = new THREE.Texture(im); t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; if (rg) t.format = THREE.RGFormat; t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; return t;
}
const _q = new THREE.Quaternion(), _t = new THREE.Matrix4();
/** turn a named node about its hinge axis (extras.axis from the generator) */
export function hinge(node, angle) { if (!node) return; if (!node._ax) { node._ax = new THREE.Vector3(...node.userData.axis); node._q0 = node.quaternion.clone(); } node.quaternion.copy(node._q0).premultiply(_q.setFromAxisAngle(node._ax, angle)); }
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const follow = (v, w, dt, tau) => v + (w - v) * (1 - Math.exp(-dt / tau));

/** Three levels of detail, chosen by the distance of the camera (metres): 0 near, 1 beyond mid, 2 beyond far. Meshes carry userData.lod, their nodes
 *  userData.inside = 1 for cockpit, cabin and crew: those are drawn in full only within `inside` metres, as a light version up to `far`, then not at all.
 *  Meshes without a level are always drawn. A little hysteresis keeps a camera on the limit from switching to and fro. */
export class Lod {
  constructor(root, { mid = 60, far = 400, inside = 30 } = {}) { this.d = [mid, far, inside]; this.out = [[], [], []]; this.ins = [[], [], []]; this.a = this.b = -1; root.traverse((o) => { if (o.isMesh && o.userData.lod !== undefined) (o.parent.userData.inside ? this.ins : this.out)[o.userData.lod].push(o); }); this.set(0, 0); }
  set(a, b) { if (a !== this.a) { this.a = a; this.out.forEach((L, i) => { for (const o of L) o.visible = i === a; }); } if (b !== this.b) { this.b = b; this.ins.forEach((L, i) => { for (const o of L) o.visible = i === b; }); } }
  update(dist) { const [m, f, i] = this.d, k = (lim, now) => dist > lim * (now ? .95 : 1.05); const a = k(f, this.a > 1) ? 2 : k(m, this.a > 0) ? 1 : 0; this.set(a, a === 2 ? 3 : k(i, this.b > 0) ? 1 : 0); }
  get triangles() { let n = 0; for (const L of [this.out[this.a], this.ins[this.b] ?? []]) for (const o of L) n += o.geometry.index.count / 3; return n; }
}

/** Repaint crew and seats without new geometry: map = { '#from': '#to' } in display colours. Vertex colours of the same tint as `from` (whatever their
 *  shading) take the tint of `to`; the untouched colours are kept on the mesh, so an empty map restores them. */
export function recolour(nodes, map) {
  const lin = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; }, L = Object.entries(map).map(([a, b]) => { const f = lin(a), n = Math.hypot(...f); return { f, n, t: lin(b) }; });
  for (const root of nodes) root?.traverse((o) => {
    if (!o.isMesh || !['cloth', 'gloss', 'parts'].includes(o.material.userData.kind ?? o.userData.kind)) return; const at = o.geometry.attributes.color, src = at.isInterleavedBufferAttribute ? at.data : at, st = at.isInterleavedBufferAttribute ? at.data.stride : at.itemSize, off = at.offset ?? 0, a = src.array; src.orig ??= a.slice(); a.set(src.orig);
    for (let i = off; i < a.length; i += st) { const v = [0, 1, 2].map((k) => (a[i + k] / 255) ** 2), n = Math.hypot(...v); if (n < 1e-5) continue; for (const { f, n: m, t } of L) { const c = (v[0] * f[0] + v[1] * f[1] + v[2] * f[2]) / (n * m), k = n / m; if (c > .985 && k > .35 && k < 1.9) { for (let j = 0; j < 3; j++) a[i + j] = Math.min(255, Math.round(Math.sqrt(t[j] * k) * 255)); break; } } }
    src.needsUpdate = true;
  });
}
