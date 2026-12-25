// [clouds] Volumetric clouds, ray-marched after the main pass against its depth: they stand in front of mountains and jets
// as well as behind them.
//  - shape: 3D Perlin-Worley noise (made once on the GPU) carved by a coverage map; flat bases at the condensation level,
//    domes growing with the coverage, billows eroding the tops and wisps the bases
//  - light: extinction 0.02 - 0.07 / m rising with height (more water higher up), Beer-Lambert toward the sun, two-lobe
//    Henyey-Greenstein phase (silver lining), multiple scattering as octaves (Wrenninge), energy-conserving steps
//    (Hillaire), blue sky light from above and light off the ground from below, aerial perspective of the landscape
//  - the coverage is cloudField() of shaders.js, the same function that shades the ground, so shadows belong to clouds
//  - game: marched at a third of the size, a new sample pattern every frame, reprojected and blended over time, then
//    upsampled by depth. ?cq=2 (film): every pixel, every frame, no history.
// ?vclouds=0 = the old sky-shader clouds.
import * as THREE from 'three';
import { U, ATMOS, CLOUD, CLOUD_K, EARTH_R, CUMULUS } from './shaders.js?v=c1226x';

const Q = new URLSearchParams(location.search);
export const CLOUDS_ON = CUMULUS && Q.get('vclouds') !== '0' && Q.get('light') !== '0' && Q.get('lclouds') !== '0';
const FDIV = +(new URLSearchParams(location.search).get('cfd') || 1);   // film mode under supersampling: clouds at 1 / FDIV
const NT = 128, DT3 = 64, WS = 132000, WN = 1024;   // noise sizes; weather map size (m) and resolution
const TRI = new THREE.BufferGeometry(); TRI.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
const VS = 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const pass = (uniforms, fragmentShader, o = {}) => new THREE.ShaderMaterial({ uniforms, vertexShader: VS, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, ...o });

const NOISE_FN = /* glsl */`
precision highp float; varying vec2 vUv; uniform float uZ, uKindN;
vec3 h33(vec3 p, float n) { p = mod(p, n); uvec3 q = uvec3(ivec3(p) + 7) * uvec3(1597334673U, 3812015801U, 2798796415U); uint x = q.x ^ q.y ^ q.z; uvec3 r = x * uvec3(1597334673U, 3812015801U, 2798796415U); return vec3(r) * (1.0 / 4294967295.0); }
float worley(vec3 p, float n) { p *= n; vec3 i = floor(p), f = fract(p); float d = 1e9; for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) { vec3 o = vec3(x, y, z), r = o + h33(i + o, n) - f; d = min(d, dot(r, r)); } return 1.0 - min(1.0, sqrt(d)); }
float gn(vec3 p, float n) { p *= n; vec3 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  #define G(o) dot(h33(i + o, n) * 2.0 - 1.0, f - o)
  return mix(mix(mix(G(vec3(0, 0, 0)), G(vec3(1, 0, 0)), u.x), mix(G(vec3(0, 1, 0)), G(vec3(1, 1, 0)), u.x), u.y), mix(mix(G(vec3(0, 0, 1)), G(vec3(1, 0, 1)), u.x), mix(G(vec3(0, 1, 1)), G(vec3(1, 1, 1)), u.x), u.y), u.z); }`;
const NOISE = NOISE_FN + /* glsl */`
void main() {
  vec3 p = vec3(vUv, uZ);
  if (uKindN < 0.5) {
    float pf = 0.0, a = 1.0, n = 4.0, s = 0.0; for (int i = 0; i < 5; i++) { pf += a * gn(p, n); s += a; a *= 0.55; n *= 2.0; } pf = clamp(pf / s * 1.5 + 0.5, 0.0, 1.0);
    float w1 = worley(p, 4.0) * 0.625 + worley(p, 8.0) * 0.25 + worley(p, 16.0) * 0.125, w2 = worley(p, 8.0) * 0.625 + worley(p, 16.0) * 0.25 + worley(p, 32.0) * 0.125, w3 = worley(p, 16.0) * 0.625 + worley(p, 32.0) * 0.375;
    gl_FragColor = vec4(clamp(w1 + pf * (1.0 - w1), 0.0, 1.0), w1, w2, w3);
  } else gl_FragColor = vec4(worley(p, 3.0) * 0.625 + worley(p, 6.0) * 0.25 + worley(p, 12.0) * 0.125, worley(p, 6.0), gn(p, 3.0) + 0.5, 1.0);
}`;
// coverage map in cloud space (moves with the wind): R coverage, G top height 0..1, B broad variation
const WEATHER = /* glsl */`
precision highp float; varying vec2 vUv; uniform vec3 uWR;
${CLOUD}
void main() { vec2 q = uWR.xy + (vUv - 0.5) * uWR.z; float f = cloudField(q - uCloud.xy), c = smoothstep(${(CLOUD_K.cover - 0.10).toFixed(2)}, ${(CLOUD_K.cover + 0.20).toFixed(2)}, f);
  float v = cNoise(q * (1.0 / 5200.0) + 11.3) * 0.65 + cNoise(q * (1.0 / 1500.0) + 3.7) * 0.35;
  gl_FragColor = vec4(c, clamp(c * (0.35 + 1.1 * v) * (0.55 + 0.75 * cNoise(q * (1.0 / 900.0) + 5.9)), 0.0, 1.0), v, 1.0); }`;

const MARCH = (o) => /* glsl */`
precision highp float; precision highp sampler3D; varying vec2 vUv;
layout(location = 1) out highp vec4 outD;
uniform sampler2D uDepth, uWeather; uniform sampler3D uN3, uD3; uniform vec3 uWR; uniform mat4 uInvPV, uInvP; uniform vec3 uCam; uniform float uFrame, uNear, uFar; uniform vec2 uJit;
${ATMOS}
uniform vec4 uCloud;
const float BASE = ${CLOUD_K.base.toFixed(1)}, TOP = ${(CLOUD_K.base + CLOUD_K.thick).toFixed(1)}, R2 = ${(2 * EARTH_R).toFixed(1)}, FAR = 62000.0;
float remap(float v, float a, float b) { return clamp((v - a) / (b - a), 0.0, 1.0); }
float alt(vec3 p) { vec2 d = p.xz - uCam.xz; return p.y + dot(d, d) / R2; }   // height over the curved earth
vec3 weather(vec3 p) { vec3 w = textureLod(uWeather, (p.xz + uCloud.xy - uWR.xy) / uWR.z + 0.5, 0.0).rgb; vec2 d = p.xz - uCam.xz; w.rg *= 1.0 - smoothstep(1.9e9, 3.6e9, dot(d, d)); return w; }
// 0..1 water density. h: height in the cloud 0 base .. 1 top of this cloud
float dens(vec3 p, float a, vec3 w, float lod, out float h) {
  float th = mix(260.0, TOP - BASE, w.g * w.g * w.g * 0.55 + w.g * 0.30), b = BASE + 40.0 * (w.b - 0.5); h = (a - b) / th; if (h <= 0.0 || h >= 1.0) return 0.0;
  // a dome of rising air, bitten into billows of 1300, 650, 330 m and then 260 ... 15 m; crisp edges, dense inside
  vec3 q = vec3(p.x + uCloud.x, a * 1.15, p.z + uCloud.y);
  vec4 n = textureLod(uN3, q * (1.0 / 5200.0), 0.0);
  float M = w.r * (1.0 - h * h) * mix(0.8, 1.0, smoothstep(0.0, 0.2, h));
  float am = smoothstep(0.08, 0.42, M), f = M * 1.25 - 0.50 + ((n.g - 0.48) * 1.5 + (n.b - 0.48) * 1.15 + (n.a - 0.48) * 0.85) * am, bs = smoothstep(0.0, 0.07, h);
  if (lod > 1.5) return clamp(f * 1.5, 0.0, 1.0) * bs;
  if (f < -0.42) return 0.0;
  vec3 e = textureLod(uD3, q * (1.0 / 780.0) + n.a * 0.10, 0.0).rgb; float up = clamp(h * 7.0, 0.0, 1.0);
  f += (mix(1.0 - e.r, e.r, up) - 0.5) * 0.62 * am;                                                        // torn below, cauliflower above
  if (lod < 0.5) { float e2 = textureLod(uD3, q * (1.0 / 170.0) + 0.37, 0.0).r; f += (mix(1.0 - e2, e2, up) - 0.5) * 0.30 * am; }
  float e0 = clamp(f * (1.0 / 0.62), 0.0, 1.0); return e0 * mix(e0, 1.0, 0.25) * mix(0.45, 1.0, smoothstep(0.15, 0.7, w.r)) * bs;
}
float hg(float c, float g) { float g2 = g * g; return (1.0 - g2) / (12.566 * pow(max(1.0 + g2 - 2.0 * g * c, 1e-4), 1.5)); }
float sigma(float h) { return mix(0.014, 0.038, clamp(h * 1.3, 0.0, 1.0)); }                             // 1 / m: water content rises from the base
float sunOD(vec3 p, float lod, float jl) { float od = 0.0, st = ${o.film ? '14.0' : '45.0'}, t = 0.0, h; for (int j = 0; j < ${o.film ? 16 : 5}; j++) { vec3 q = p + uSunDir * (t + st * jl); float a = alt(q); if (a > TOP) break; vec3 w = weather(q); if (w.r > 0.01) { float d = dens(q, a, w, j > ${o.film ? 9 : 1} ? 2.0 : max(lod, 1.0), h); od += d * sigma(h) * st; } t += st; st *= ${o.film ? '1.33' : '2.0'}; } return od; }
// first / last distance at which the ray is between base and top, over the curved earth
vec2 shell(vec3 d, float H) { float a = (1.0 - d.y * d.y) / R2, b = d.y, c = uCam.y - H; if (a < 1e-12) return b == 0.0 ? vec2(-1.0) : vec2(-c / b, 1e9); float q = b * b - 4.0 * a * c; if (q < 0.0) return vec2(-1.0); q = sqrt(q); return vec2(-b - q, -b + q) / (2.0 * a); }
void main() {
  vec2 uv = vUv + uJit; vec4 v = uInvP * vec4(uv * 2.0 - 1.0, 1.0, 1.0); vec3 vd = normalize(v.xyz / v.w); vec3 d = normalize((uInvPV * vec4(vd, 0.0)).xyz);
  float z = textureLod(uDepth, uv, 0.0).r, sky = step(0.9999995, z), zl = uNear * uFar / (uFar - z * (uFar - uNear)), T1 = sky > 0.5 ? FAR : min(FAR, zl / max(-vd.z, 0.05));
  gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); outD = vec4(FAR, T1, 0.0, 1.0);
  vec2 sb = shell(d, BASE - 50.0), st = shell(d, TOP); float t0, t1 = T1;
  if (uCam.y < BASE - 50.0) { t0 = sb.y; t1 = min(t1, st.y); }                                          // from below
  else if (uCam.y > TOP) { if (st.x < 0.0) { t0 = FAR; } else { t0 = st.x; t1 = min(t1, sb.x > 0.0 ? sb.x : st.y); } }   // from above
  else { t0 = 0.0; t1 = min(t1, sb.x > 0.0 ? sb.x : st.y); }                                            // inside the layer
  float mu = dot(d, uSunDir), jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uFrame * 0.61803399);
  vec3 L = vec3(0.0); float tr = 1.0, wt = 0.0, wd = 0.0;
  if (t1 > t0) {
    float el = clamp(uSunDir.y, 0.0, 1.0); vec3 E = mix(uSunCol, vec3(dot(uSunCol, vec3(0.3, 0.55, 0.15))), 0.34 * smoothstep(0.05, 0.3, uSunDir.y)) * 1.85 * mix(0.6, 1.0, smoothstep(0.02, 0.5, el)) * mix(vec3(1.0), vec3(1.06, 1.12, 1.2), 1.0 - el);      // sun at cloud height: less reddened than at the ground
    vec3 zen = mix(uZenith, uHorizon, 0.45) * 0.62 + uAmbient * 0.22, gnd = (uAmbient * 0.30 + uSunCol * vec3(0.055, 0.06, 0.045) * (0.3 + el)) ;
    float ph0 = min(mix(hg(mu, 0.82), hg(mu, -0.18), 0.42), 0.2), ph1 = min(mix(hg(mu, 0.42), hg(mu, -0.1), 0.45), 0.12), ph2 = 0.0796;
    float t = t0, ds = 0.0; t += jit * (${o.film ? '22.0' : '60.0'} + t0 * ${o.film ? '0.004' : '0.011'});
    for (int i = 0; i < ${o.film ? 340 : 92}; i++) {
      if (t >= t1 || tr < 0.012) break;
      ds = ${o.film ? '20.0 + t * 0.0042' : '44.0 + t * 0.0085'}; vec3 p = uCam + d * t; float a = alt(p); vec3 w = weather(p);
      if (w.r < 0.01) { t += ds * 2.2; continue; }
      float h, lod = t < ${o.film ? '9000.0' : '6500.0'} ? 0.0 : 1.0, de = dens(p, a, w, lod, h);
      if (de > 0.002) {
        float s = de * sigma(h), od = sunOD(p, lod, 0.5 + ${o.film ? '0.3' : '0.9'} * (fract(jit + float(i) * 0.381966) - 0.5)), pw = 1.0 - 0.7 * exp(-de * sigma(h) * 260.0) * (0.5 - 0.5 * mu);
        // direct light, then two octaves of repeatedly scattered light: weaker extinction, flatter phase
        vec3 S = E * pw * (exp(-od) * ph0 + 2.1 * exp(-od * 0.14) * ph1 + 1.55 * exp(-od * 0.17) * ph2 + 1.5 * exp(-od * 0.022) * ph2);
        float up = clamp(h, 0.0, 1.0); S += zen * (0.16 + 0.84 * up) * (1.0 - 0.3 * de) * 0.5 + gnd * (1.0 - up) * 0.8 + E * 0.055 * smoothstep(0.1, 0.9, mu);
        float dT = exp(-s * ds); L += tr * (1.0 - dT) * S; float g = tr * (1.0 - dT); wt += g; wd += g * t; tr *= dT;
      }
      t += ds;
    }
  }
  float tm = wt > 0.0 ? wd / wt : FAR;
  if (wt > 0.0) { vec3 c = L / wt; vec3 pm = uCam + d * tm; pm.y = alt(pm); float far = smoothstep(FAR * 0.55, FAR, tm);
    vec3 ae = aerial(c, pm, uCam); ae = mix(ae, skyColor(d), far); L = ae * (1.0 - tr); }
  // high ice cloud: thin streaks at 9.5 km, only against the sky
  if (sky > 0.5 && uCam.y < 9000.0 && d.y > 0.015) {
    float tc = shell(d, 9500.0).y; vec2 q = (uCam.xz + d.xz * tc + uCloud.xy * 2.2) * (1.0 / 42000.0); q = mat2(0.86, 0.5, -0.5, 0.86) * q;
    float wa = textureLod(uN3, vec3(q * 0.7, 0.31), 0.0).g, f = textureLod(uN3, vec3(q.x * 0.55 + wa * 0.2, q.y * 2.6 + wa * 0.35, 0.62), 0.0).r, f2 = textureLod(uN3, vec3(q.x * 1.9 + wa * 0.4, q.y * 9.0, 0.17), 0.0).r;
    float c = smoothstep(0.62, 1.0, f * 0.72 + f2 * 0.34) * smoothstep(0.38, 0.62, wa) * 0.42 * smoothstep(0.015, 0.14, d.y);
    vec3 cs = uSunCol * (0.52 + 1.6 * hg(mu, 0.75)) + uHorizon * 0.2; cs = mix(cs, skyColor(d), 0.25); L += tr * c * cs; tr *= 1.0 - c;
  }
  gl_FragColor = vec4(L, tr); outD = vec4(min(tm, FAR), T1, sky, 1.0);
}`;
// history: where was the cloud seen last frame, clamped to what is seen now
const TAA = /* glsl */`
precision highp float; varying vec2 vUv; layout(location = 1) out highp vec4 outD;
uniform sampler2D uC, uD, uH, uHD; uniform mat4 uInvPV, uInvP, uPrevPV; uniform vec3 uCam; uniform vec2 uPx; uniform float uReset;
void main() {
  vec4 c = textureLod(uC, vUv, 0.0), m1 = c, m2 = c * c; vec4 D = textureLod(uD, vUv, 0.0); float td = D.x, n = 1.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) { if (x == 0 && y == 0) continue; vec2 o = vUv + vec2(x, y) * uPx; vec4 s = textureLod(uC, o, 0.0), e = textureLod(uD, o, 0.0); float b = 1.0 / (1.0 + 60.0 * abs(e.y - D.y) / (min(e.y, D.y) + 50.0)); m1 += s * b; m2 += s * s * b; n += b; if (b > 0.5) td = min(td, e.x); }
  m1 /= n; vec4 sd = sqrt(max(m2 / n - m1 * m1, 0.0)) * 1.4;
  vec4 v = uInvP * vec4(vUv * 2.0 - 1.0, 1.0, 1.0); vec3 d = normalize((uInvPV * vec4(normalize(v.xyz / v.w), 0.0)).xyz);
  vec4 q = uPrevPV * vec4(uCam + d * td, 1.0); vec2 h = q.xy / q.w * 0.5 + 0.5; vec4 o = c;
  if (uReset < 0.5 && q.w > 0.0 && h.x > 0.0 && h.x < 1.0 && h.y > 0.0 && h.y < 1.0) { vec4 p = clamp(textureLod(uH, h, 0.0), m1 - sd - 0.004, m1 + sd + 0.004); float mv = length((h - vUv) / uPx), e = textureLod(uHD, h, 0.0).y, k = smoothstep(0.1, 0.5, abs(e - D.y) / (min(e, D.y) + 50.0)); o = mix(p, c, max(k, clamp(0.07 + mv * 0.004, 0.07, 0.25))); }
  gl_FragColor = o; outD = D;
}`;
const COMP = /* glsl */`
precision highp float; varying vec2 vUv; uniform sampler2D tSrc, uC, uD, uDepth; uniform vec2 uPx, uSz; uniform mat4 uInvP; uniform float uNear, uFar, uFull;
#include <tonemapping_pars_fragment>
vec3 toLin(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c)); }
vec3 toS(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
// distance of the scene at a pixel (sky: far)
float dist(vec2 uv) { float z = textureLod(uDepth, uv, 0.0).r; if (z > 0.9999995) return 62000.0; vec4 v = uInvP * vec4(uv * 2.0 - 1.0, 1.0, 1.0); vec3 vd = normalize(v.xyz / v.w); return min(62000.0, uNear * uFar / (uFar - z * (uFar - uNear)) / max(-vd.z, 0.05)); }
// cloud in front of the scene at distance T: the texels of the smaller cloud picture that looked at the same distance.
// Beside a silhouette the nearest four may all have hit the jet: then the search widens to 4 x 4
vec4 cloudAt(vec2 uv, float T) {
  vec2 g = uv * uSz - 0.5, i = floor(g), f = g - i; vec4 a = vec4(0.0); float w = 0.0;
  for (int x = 0; x < 2; x++) for (int y = 0; y < 2; y++) { ivec2 u = clamp(ivec2(i) + ivec2(x, y), ivec2(0), ivec2(uSz) - 1); float dt = texelFetch(uD, u, 0).y, b = (x == 0 ? 1.0 - f.x : f.x) * (y == 0 ? 1.0 - f.y : f.y) + 1e-3; b *= exp2(-24.0 * abs(dt - T) / (min(dt, T) + 50.0)); a += b * texelFetch(uC, u, 0); w += b; }
  if (w < 0.25) for (int x = -2; x < 4; x++) for (int y = -2; y < 4; y++) { ivec2 u = clamp(ivec2(i) + ivec2(x, y), ivec2(0), ivec2(uSz) - 1); float dt = texelFetch(uD, u, 0).y; vec2 q = vec2(float(x), float(y)) - f; float b = 0.3 * exp2(-dot(q, q) - 24.0 * abs(dt - T) / (min(dt, T) + 50.0)) + 1e-7; a += b * texelFetch(uC, u, 0); w += b; }
  return a / w; }
vec3 over(vec3 lin, vec4 c) { float al = 1.0 - c.a; return al > 0.002 ? lin * c.a + CustomToneMapping(c.rgb / al) * al : lin; }
void main() {
  vec3 s = toLin(textureLod(tSrc, vUv, 0.0).rgb); float T = dist(vUv);
  // silhouettes: the picture is smoothed there, the pixel holds some of the landscape behind. Its share is read off the
  // colours on both sides, and only that share gets the cloud behind: no rim of clear sky around a jet
  vec2 p = 1.0 / vec2(textureSize(tSrc, 0)), fu = vUv, nu = vUv; float Tf = T, Tn = T;
  for (int k = 0; k < 8; k++) { float an = float(k) * 0.7854; vec2 u = vUv + vec2(cos(an), sin(an)) * p * 1.5; float t = dist(u); if (t > Tf) { Tf = t; fu = vUv + (u - vUv) * 1.5; } if (t < Tn) { Tn = t; nu = vUv + (u - vUv) * 1.5; } }
  vec3 o;
  if (Tf > Tn * 1.5 + 100.0) {
    vec3 F = toLin(textureLod(tSrc, nu, 0.0).rgb), B = toLin(textureLod(tSrc, fu, 0.0).rgb), d = B - F; float k = T > sqrt(Tf * Tn) ? 1.0 : 0.0, q = dot(d, d); if (q > 1e-4) k = clamp(dot(s - F, d) / q, 0.0, 1.0);
    vec4 cn = cloudAt(vUv, Tn), cf = cloudAt(vUv, Tf); o = over(max(s - k * B, 0.0) / max(1.0 - k, 1e-3), cn) * (1.0 - k) + over(B, cf) * k; if (k > 0.999) o = over(s, cf);
  } else o = over(s, cloudAt(vUv, T));
  gl_FragColor = vec4(toS(o), 1.0);
}`;

/** the texture of the cirrus streaks in the sky shader: three layers of the cloud noise, made once on the GPU */
export function cirrusTexture(renderer) {
  const n = 256, t = new THREE.WebGLRenderTarget(n, n, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 4 });
  const m = pass({ uZ: { value: 0 }, uKindN: { value: 0 } }, NOISE_FN + /* glsl */`
void main() {
  vec3 o = vec3(0.0);
  for (int k = 0; k < 3; k++) { vec3 p = vec3(vUv, k == 0 ? 0.31 : k == 1 ? 0.62 : 0.17); float pf = 0.0, a = 1.0, n = 4.0, s = 0.0; for (int i = 0; i < 5; i++) { pf += a * gn(p, n); s += a; a *= 0.55; n *= 2.0; }
    pf = clamp(pf / s * 1.5 + 0.5, 0.0, 1.0); float w = worley(p, 4.0) * 0.625 + worley(p, 8.0) * 0.25 + worley(p, 16.0) * 0.125; o[k] = k == 0 ? w : clamp(w + pf * (1.0 - w), 0.0, 1.0); }
  gl_FragColor = vec4(o, 1.0); }`);
  const mesh = new THREE.Mesh(TRI, m); mesh.frustumCulled = false; const old = renderer.getRenderTarget(); renderer.setRenderTarget(t); renderer.render(mesh, new THREE.OrthographicCamera()); renderer.setRenderTarget(old); m.dispose(); return t.texture;
}

export class Clouds {
  constructor(renderer) {
    this.r = renderer; this.film = Q.get('cq') === '2'; this.div = +(Q.get('cdiv') || 3); this.f = 0; this.reset = 1;
    this.cam = new THREE.OrthographicCamera(); this.mesh = new THREE.Mesh(TRI, null); this.mesh.frustumCulled = false;
    const noise = (n, k) => {
      const t = new THREE.WebGL3DRenderTarget(n, n, n, { depthBuffer: false, format: THREE.RGBAFormat, type: THREE.UnsignedByteType }); t.texture.wrapS = t.texture.wrapT = t.texture.wrapR = THREE.RepeatWrapping; t.texture.minFilter = t.texture.magFilter = THREE.LinearFilter; t.texture.generateMipmaps = false;
      const m = pass({ uZ: { value: 0 }, uKindN: { value: k } }, NOISE); for (let i = 0; i < n; i++) { m.uniforms.uZ.value = (i + 0.5) / n; this.draw(m, t, i); } m.dispose(); return t.texture;
    };
    const hf = { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.wrt = new THREE.WebGLRenderTarget(WN, WN, { ...hf, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping }); this.WR = { value: new THREE.Vector3(1e9, 0, WS) };
    this.n3 = noise(NT, 0); this.d3 = noise(DT3, 1);
    this.wm = pass({ ...U, uWR: this.WR }, WEATHER);
    const mrt = () => { const t = new THREE.WebGLRenderTarget(4, 4, { ...hf, count: 2 }); return t; };
    this.a = mrt(); this.h = this.film ? null : [mrt(), mrt()];
    this.M = { uInvPV: { value: new THREE.Matrix4() }, uInvP: { value: new THREE.Matrix4() }, uPrevPV: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() }, uNear: { value: 1 }, uFar: { value: 1 }, uDepth: { value: null }, uPx: { value: new THREE.Vector2() }, uSz: { value: new THREE.Vector2() } };
    this.mm = pass({ ...U, ...this.M, uWR: this.WR, uWeather: { value: this.wrt.texture }, uN3: { value: this.n3 }, uD3: { value: this.d3 }, uFrame: { value: 0 }, uJit: { value: new THREE.Vector2() } }, MARCH({ film: this.film }));
    this.tm = this.film ? null : pass({ ...this.M, uC: { value: this.a.textures[0] }, uD: { value: this.a.textures[1] }, uH: { value: null }, uHD: { value: null }, uReset: { value: 1 } }, TAA);
    this.cm = pass({ ...this.M, uGrade: U.uGrade, tSrc: { value: null }, uC: { value: null }, uD: { value: null }, uFull: { value: this.film ? 1 : 0 }, toneMappingExposure: { value: 1 } }, COMP);
  }
  draw(m, target, layer = 0) { const r = this.r, ac = r.autoClear; r.autoClear = false; this.mesh.material = m; r.setRenderTarget(target, layer); r.render(this.mesh, this.cam); r.autoClear = ac; }
  // T: the main pass with a depth texture; out: target (null = canvas)
  render(camera, T, out) {
    const M = this.M, r = this.r, w = this.film ? Math.ceil(T.width / FDIV) : Math.ceil(T.width / this.div), h = this.film ? Math.ceil(T.height / FDIV) : Math.ceil(T.height / this.div), sh = r.shadowMap.enabled;
    if (this.a.width !== w || this.a.height !== h) { this.a.setSize(w, h); this.h?.forEach((t) => t.setSize(w, h)); this.reset = 1; }
    const cx = camera.position.x + U.uCloud.value.x, cz = camera.position.z + U.uCloud.value.y, W = this.WR.value;
    if (Math.hypot(cx - W.x, cz - W.y) > 9000) { W.x = Math.round(cx / 1000) * 1000; W.y = Math.round(cz / 1000) * 1000; this.draw(this.wm, this.wrt); }
    M.uInvPV.value.copy(camera.matrixWorld); M.uInvP.value.copy(camera.projectionMatrixInverse); M.uCam.value.copy(camera.position); M.uNear.value = camera.near; M.uFar.value = camera.far; M.uDepth.value = T.depthTexture; M.uPx.value.set(1 / w, 1 / h); M.uSz.value.set(w, h);
    if (this.lastP && this.lastP.distanceToSquared(camera.position) > 250000) this.reset = 1; this.lastP = (this.lastP || new THREE.Vector3()).copy(camera.position);
    const mu = this.mm.uniforms; this.f++; mu.uFrame.value = this.film ? 0 : this.f % 64; if (!this.film) { const n = this.f % 9; mu.uJit.value.set(((n % 3) - 1) / 3 / w, (Math.floor(n / 3) - 1) / 3 / h); }
    this.draw(this.mm, this.a); let c = this.a;
    if (!this.film) { const [p, q] = this.h; this.tm.uniforms.uH.value = p.textures[0]; this.tm.uniforms.uHD.value = p.textures[1]; this.tm.uniforms.uReset.value = this.reset; this.draw(this.tm, q); this.h.reverse(); c = q; this.reset = 0; }
    M.uPrevPV.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const u = this.cm.uniforms; u.tSrc.value = T.texture; u.uC.value = c.textures[0]; u.uD.value = c.textures[1]; u.toneMappingExposure.value = r.toneMappingExposure; this.draw(this.cm, out); r.setRenderTarget(null);
  }
}
