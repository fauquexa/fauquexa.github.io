// [mirage] Fly a Swiss Air Force Mirage IIIRS (R-2110 "Mirage Swiss Farewell") over the map: a simple flight sim at real speed.
// Loaded lazily by app.js when the "Mirage" movement mode is chosen. Model: data/kit/mirage/mirage_iiirs.glb
// (tools/blender/build_mirage.py). Physics on a fixed 120 Hz step: thrust (Atar 9C, dry 42 kN, afterburner 59 kN, falling with
// air density), lift CL = CLa * alpha up to the stall, drag CD0 (+ transonic rise, + gear) + k CL^2, gravity; body rates from
// the stick with dynamic-pressure authority, a G limit and weathervane stability. Stall: alpha > 24 deg or too slow, the
// nose drops and the camera buffets. Crash on terrain / buildings: flash + dust, respawn at the last safe spot.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/GLTFLoader.js';
import { U, CURV_VERT, ATMOS, SHADOW } from './shaders.js?v=c1227a';
import { holdKeys } from './keyhold.js?v=c1227a';
import { lv95ToLocal, localToLV95 } from './geo.js?v=c1227a';
import { MirageFx, JetSound, JETP } from './miragefx.js?v=c1227a';   // [mirage fx] moving surfaces, gear, engine, vapour, antennas, sound
import { Blast, boom } from './blast.js?v=c1227a';   // crash explosion

const MODEL = new URL('./data/kit/mirage/mirage_iiirs.glb?v=6', import.meta.url).href;
const LIVERY = new URL('./data/kit/mirage/mirage_livery.png?v=6', import.meta.url).href;   // [mirage] Staffel 10 'Swiss Farewell' (R-2110), drawn by tools/mirage_livery.py, projected from the side/top/bottom
const LIVERY_L = new URL('./data/kit/mirage/mirage_livery_light.png?v=6', import.meta.url).href;   // R-2116, the pearl grey sister
const PAINT = new URL('./data/kit/mirage/mirage_paint.png?v=1', import.meta.url).href;   // [mirage] edit this file to repaint the jet (bump ?v= after editing)   // relative to this module (works in the dev app and the preview snapshot)
const _m9 = new THREE.Matrix4();
const DT = 1 / 120, G0 = 9.81;
const MIRAGE = { m: 9000, S: 34.85, CLa: 3.0, aStall: 0.42, CD0: 0.024, k: 0.33, Tdry: 41970, Tab: 58840,
  rollMax: 3.6, pitchMax: 0.5, yawMax: 0.18, gMax: 7.5, gMin: -3,
  vStall: 61, qAuth: 9000, qVane: 20000, CDgear: 0.025, CDflaps: 0, CDbrake: 0.05, dCL: 0, wheels: 1.76, low: 1.0, wing: 3.6, camera: 1, eye: [0, 1.0, -3.85], brakeG: 0.35 };
export const START = { E: 2646600, N: 1164300, agl: 600, to: [2643300, 1158700], kmh: 600 };   // above Grindelwald, toward the Eiger

const VERT = /* glsl */`
${CURV_VERT}
uniform mat4 uJetP;   // = the camera's projection, but a near plane of 0.1 m in the cockpit view (miragefx.js JETP)
varying vec3 vW, vR, vN, vO, vON; varying vec2 vUv;
void main() {
  vec4 eye = modelViewMatrix * vec4(position, 1.0); vR = eye.xyz * mat3(viewMatrix); eye.xyz -= viewMatrix[1].xyz * dot(vR.xz, vR.xz) * (1.0 / 12742000.0);   // camera relative: exact also 100 km from the origin
  vW = vR + cameraPosition; vN = normalize(mat3(modelMatrix) * normal); vUv = uv; vO = position; vON = normal;
  gl_Position = uJetP * eye;
}`;
const FRAG = /* glsl */`
uniform vec3 uCamPos;
uniform sampler2D uMap, uNMap, uRMap, uLiv;
uniform vec3 uCol;
uniform float uLift;   // exposure lift for the jet (anthracite read as near-black in the evening light)
uniform float uJetSh;   // sun or terrain shade at the jet (one value, traced toward the sun over the terrain: jetShade)
uniform sampler2D uSelf; uniform mat4 uSelfM; uniform float uSelfOn;   // [mirage] the jet's own shadow map (selfShadow)
uniform float uKind, uOpacity;   // 0 paint (texture), 1 glass, 2 metal, 3 heat-tinted nozzle metal, 4 matte (cockpit, pilot)
varying vec3 vW, vR, vN, vO, vON; varying vec2 vUv;
// livery (tools/mirage_livery.py). The fuselage and fin take the side artwork straight through, so the markings run over the
// shoulders in one piece, as they are painted; the wings, canards and tanks take the top map; everything under the belly
// line (side map alpha 0) or facing down on the wings takes the bottom map.
float bodyW(float x) { return x > 1.0 ? 0.98 : 0.80; }   // half width inside which a surface is fuselage (intakes forward), not wing
vec3 livery(vec3 o, vec3 on) {
  float az = abs(o.z), ny = normalize(on).y, xs = o.x;
  if (o.z > 0.0 && o.x > -6.14 && o.x < -5.53 && o.y > 0.08 && o.y < 0.3) xs = -11.678 - o.x;   // serial and 'Mirage III RS' read forwards on both sides
  if (o.z > 0.0 && o.x > 4.49 && o.x < 5.78 && o.y > -0.185 && o.y < 0.19) xs = 10.275 - o.x;
  float u = (o.x + 7.2) / 16.4, zz = clamp(az / 4.3, 0.004, 0.996);
  vec2 gx = vec2(dFdx(o.x) / 16.4, -dFdx(o.y) / 8.4), gy = vec2(dFdy(o.x) / 16.4, -dFdy(o.y) / 8.4);   // explicit gradients: no seam round the mirrored lettering
  vec4 S = textureGrad(uLiv, vec2((xs + 7.2) / 16.4, clamp((3.0 - o.y) / 4.2, 0.002, 0.998) * 0.5), gx, gy);
  vec3 T = texture2D(uLiv, vec2(u, 0.5 + zz * 0.25)).rgb;
  vec3 B = texture2D(uLiv, vec2(u, 0.75 + zz * 0.25)).rgb;
  vec3 base = texture2D(uLiv, vec2(0.6, 0.02)).rgb;
  float fw = max(fwidth(o.y), 0.002);
  bool body = az < bodyW(o.x) || (o.y > -0.28 && az < 0.95 && o.x < 3.0);
  if (body) {
    if (ny > 0.25 && o.y < -0.28 && o.x < 3.6) return T;                                   // wing surface reaching in to the root
    S.rgb = mix(S.rgb, base, step(az, 0.085) * smoothstep(0.6, 0.8, ny) * step(o.y, 0.95));   // the narrow spine between the two brows stays plain
    float up = smoothstep(0.35, 0.65, S.a);
    if (o.x < 2.6 && o.x > -4.5) up *= smoothstep(-0.44 - fw, -0.44 + fw, o.y);   // under the wing root the fuselage is belly colour (in profile the wing edge hides it)
    return mix(B, S.rgb, up);
  }
  return mix(B, o.y < -0.28 ? T : base, smoothstep(-0.3, -0.15, ny));
}
// [mirage fx] surface detail drawn from the model coordinates (x nose, y up, z right), over the paint: panel seams, frames,
// access panels with fasteners, rivet rows (close up only), panel-to-panel tone, exhaust soot, the IIIRS camera windows
float hsh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float seam(float d, float w) { float f = max(fwidth(d), 1e-5); return clamp(1.0 - (abs(d) - w) / f, 0.0, 1.0) * min(1.0, 2.0 * w / f); }
float box(vec2 p, vec2 c, vec2 h, float w) { vec2 q = abs(p - c) - h; float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0); return seam(d, w); }
const float FR[16] = float[16](7.6, 6.9, 6.1, 5.3, 4.6, 3.4, 2.5, 1.6, 0.6, -0.4, -1.5, -2.6, -3.6, -4.5, -5.4, -6.2);
// x: seam darkness, y: fastener / rivet, z: panel tone (-1..1), w: camera window
vec4 detail(vec3 o) {
  float az = abs(o.z), L = 0.0, R = 0.0, tone = 0.0, win = 0.0, w = 0.0045;
  float close = 1.0 - smoothstep(0.006, 0.02, fwidth(o.x) + fwidth(o.z));
  bool wing = (az > 1.0 && o.y < -0.2) || (az > 0.8 && o.y < -0.3 && o.x < -2.4);
  bool fin = o.y > 0.95 && az < 0.3 && o.x < -3.5;
  if (wing) {
    float le = 3.6 - (az - 0.8) * 2.145;
    L = max(L, seam((le - o.x - 0.34) * 0.42, w));                                // leading-edge skin joint
    if (az > 0.95 && az < 3.95) L = max(L, seam(o.x + 3.65, w * 1.3));            // elevon hinge line
    if (o.x < -3.65) { L = max(L, seam(az - 0.95, w)); L = max(L, seam(az - 2.35, w * 1.3)); L = max(L, seam(az - 3.95, w)); }
    for (int i = 0; i < 3; i++) { float x = -2.5 + float(i) * 1.45; if (o.x < le - 0.34) L = max(L, seam(o.x - x, w)); }   // spars
    for (int i = 0; i < 3; i++) { float z = 1.45 + float(i) * 0.9; if (o.x > -3.65 && o.x < le - 0.34) L = max(L, seam(az - z, w)); }   // ribs
    // access panels: one per spar / rib cell, some cells left plain
    vec2 cell = vec2(floor((o.x + 2.5) / 1.45), floor((az - 1.45) / 0.9));
    float hc = hsh(cell + (o.z < 0.0 ? 17.0 : 0.0));
    vec2 cc = vec2(-2.5 + (cell.x + 0.5) * 1.45, 1.45 + (cell.y + 0.5) * 0.9);
    if (hc > 0.35 && cc.x < le - 0.6 && az > 1.0) {
      vec2 hs = vec2(0.22 + 0.2 * hsh(cell + 3.1), 0.13 + 0.1 * hsh(cell + 5.7));
      L = max(L, box(vec2(o.x, az), cc, hs, w * 0.8));
      vec2 q = abs(vec2(o.x, az) - cc) - hs + 0.035; R = max(R, close * (1.0 - smoothstep(0.009, 0.013, length(q))));
    }
    tone = hsh(vec2(floor((o.x + 2.5) / 1.45), floor((az - 1.45) / 0.9) + (o.z < 0.0 ? 9.0 : 0.0))) * 2.0 - 1.0;
    // rivet rows along spars and the hinge line
    float rx = 1e3; for (int i = 0; i < 3; i++) rx = min(rx, abs(o.x - (-2.5 + float(i) * 1.45) - 0.03)); rx = min(rx, abs(o.x + 3.65 - 0.035));
    R = max(R, close * (1.0 - smoothstep(0.006, 0.009, length(vec2(rx, (fract(az / 0.06) - 0.5) * 0.06)))));
  } else if (fin) {
    float hx = o.x + 0.36 * o.y + 5.458;
    if (o.y > 1.05 && o.y < 2.35) L = max(L, seam(hx * 0.94, w * 1.3));             // rudder hinge
    if (hx < 0.0) { L = max(L, seam(o.y - 1.05, w)); L = max(L, seam(o.y - 2.35, w)); }
    L = max(L, seam(o.y - 1.7, w)); L = max(L, seam((o.x + 0.36 * o.y + 4.6) * 0.94, w));
    L = max(L, box(o.xy, vec2(-4.9, 1.3), vec2(0.18, 0.1), w * 0.8));
    tone = hsh(vec2(floor(o.y / 0.65), floor(o.x / 1.1))) * 2.0 - 1.0;
    R = max(R, close * (1.0 - smoothstep(0.006, 0.009, length(vec2(o.y - 1.7 - 0.03, (fract(o.x / 0.06) - 0.5) * 0.06)))));
  } else {
    // fuselage: frames around the body, longitudinal seams, side access panels, rivet rows beside the frames
    float s = atan(o.z, o.y - 0.1) * 0.72;
    float fx = 1e3, fi = 0.0;
    for (int i = 0; i < 16; i++) { float d = o.x - FR[i]; if (abs(d) < abs(fx)) { fx = d; fi = float(i); } }
    if (o.x < 7.8 && !(o.x > 3.45 && o.y > 0.35)) L = max(L, seam(fx, w));
    float as = abs(s);
    L = max(L, seam(as - 0.42, w) * step(o.x, 6.9)); L = max(L, seam(as - 1.15, w) * step(o.x, 6.1)); L = max(L, seam(as - 1.85, w) * step(-6.3, o.x));
    float lo = fx < 0.0 ? fi - 1.0 : fi, c0 = FR[int(clamp(lo, 0.0, 15.0))], c1 = FR[int(clamp(lo + 1.0, 0.0, 15.0))];
    float hp = hsh(vec2(lo, sign(o.z) + floor(as / 0.7)));
    if (hp > 0.45 && lo >= 0.0 && lo < 15.0 && o.x < 6.0) {
      vec2 cc = vec2((c0 + c1) * 0.5, (floor(as / 0.7) + 0.5) * 0.7), hs = vec2(abs(c0 - c1) * (0.25 + 0.15 * hp), 0.16);
      L = max(L, box(vec2(o.x, as), cc, hs, w * 0.8));
      vec2 q = abs(vec2(o.x, as) - cc) - hs + 0.03; R = max(R, close * (1.0 - smoothstep(0.008, 0.012, length(q))));
    }
    tone = hsh(vec2(lo, floor((s + 3.0) / 0.7))) * 2.0 - 1.0;
    R = max(R, close * step(o.x, 7.5) * (1.0 - smoothstep(0.006, 0.009, length(vec2(abs(fx) - 0.03, (fract(s / 0.055) - 0.5) * 0.055)))));
    // IIIRS reconnaissance nose: oblique camera windows on both sides, a vertical camera window underneath
    { vec2 e = vec2(max(fwidth(o.x), 0.004), max(fwidth(o.y), 0.004)); float px = min(abs(o.x - 6.87), abs(o.x - 6.27));
      win = max(win, (1.0 - smoothstep(0.095 - e.x, 0.095 + e.x, px)) * (1.0 - smoothstep(0.06 - e.y, 0.06 + e.y, abs(o.y + 0.32)))); }
    win = max(win, (1.0 - smoothstep(0.0, max(fwidth(o.x), 0.004) * 1.5, length((vec2(o.x, as) - vec2(5.9, 2.1)) / vec2(0.18, 0.12)) - 1.0)) * step(o.y, -0.2));   // (bracketed: the whole upper body was 'window')
  }
  return vec4(L, R, tone, win);
}
${ATMOS}
${SHADOW}
// normal map without tangents: cotangent frame from screen derivatives (glTF UVs: v flipped -> green negated)
vec3 perturb(vec3 n, vec3 p, vec2 uv, vec3 m) {
  vec3 q0 = dFdx(p), q1 = dFdy(p); vec2 st0 = dFdx(uv), st1 = dFdy(uv);
  vec3 q1p = cross(q1, n), q0p = cross(n, q0);
  vec3 T = q1p * st0.x + q0p * st1.x, B = q1p * st0.y + q0p * st1.y;
  float det = max(dot(T, T), dot(B, B)); float sc = det == 0.0 ? 0.0 : inversesqrt(det);
  return normalize(T * (m.x * sc) + B * (-m.y * sc) + n * m.z);
}
// the jet's shadow on itself: fin and canopy on the fuselage, fuselage on the wing, wing on the tanks. 12 taps, ~4 cm soft edge
float selfSh(vec3 n) {
  if (uSelfOn < 0.5) return 1.0;
  float g = dot(n, uSunDir); if (g <= 0.0) return 1.0;                        // facing away: ndl is 0 anyway
  vec3 c = (uSelfM * vec4(vR + n * (0.02 + 0.035 * (1.0 - g)) + uSunDir * 0.02, 1.0)).xyz; if (abs(c.x - 0.5) > 0.49 || abs(c.y - 0.5) > 0.49) return 1.0;
  float a = 6.2832 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), s = 0.0; mat2 m = mat2(cos(a), sin(a), -sin(a), cos(a));
  for (int i = 0; i < 12; i++) { float f = float(i) + 0.5, th = f * 2.39996; vec2 o = m * (vec2(cos(th), sin(th)) * sqrt(f / 12.0)) * 0.0021; s += step(c.z, texture2D(uSelf, c.xy + o).r); }
  return s / 12.0;
}
void main() {
  vec3 n = normalize(vN); vec3 V = -normalize(vR);
  if (dot(n, V) < 0.0) n = -n;
  // not terrainShadow(): that is the light on the ground below, and the shadows of trees, houses and slopes crawled over the wings
  float sh = uJetSh * selfSh(n);
  vec3 alb = uKind < 0.5 ? livery(vO, vON) : uCol;
  // cockpit under the glass: black deck, coaming and seat (the canopy bows keep the paint)
  bool pit = uKind < 0.5 && vO.x > 3.5 && vO.x < 5.72 && vO.y > 0.27 && abs(vO.z) < 0.335 - 0.17 * max(vO.x - 4.9, 0.0) && !(vO.y > 0.5 && (vO.x < 3.73 || (vO.x > 4.64 && vO.x < 4.76)));
  if (pit) alb = vO.y > 0.67 ? vec3(0.07, 0.065, 0.05) : vec3(0.022, 0.024, 0.026);
  float rough = uKind < 0.5 ? max(texture2D(uRMap, vUv).g, 0.72) : uKind < 1.5 ? 0.05 : uKind > 3.5 ? 0.85 : 0.35;   // paint: flat satin, not glossy
  if (uKind < 0.5) n = perturb(n, vR, vUv, texture2D(uNMap, vUv).xyz * 2.0 - 1.0);
  if (uKind < 0.5 && !pit) {
    vec4 dt = detail(vO);
    float lum = dot(alb, vec3(0.33));
    alb *= 1.0 + 0.035 * dt.z;                                                     // panel-to-panel paint tone
    rough = clamp(rough + 0.06 * dt.z, 0.05, 1.0);
    alb = mix(alb, alb * 0.55 + (lum < 0.12 ? 0.004 : 0.0), dt.x * 0.7);            // seams (a touch lighter on the anthracite)
    alb = mix(alb, alb * (lum < 0.12 ? 1.5 : 0.78), dt.y * 0.6);                     // fasteners
    float soot = smoothstep(-5.2, -6.7, vO.x) * (0.55 + 0.45 * smoothstep(0.4, -0.4, vO.y));
    alb *= 1.0 - 0.45 * soot; rough = mix(rough, 0.8, soot * 0.6);
    alb = mix(alb, vec3(0.015, 0.02, 0.025), dt.w); rough = mix(rough, 0.04, dt.w);  // camera windows
  } else if (uKind > 2.5 && uKind < 3.5) {
    // nozzle petals: titanium heat tint (straw / bronze at the hot lip, blue-violet band, grey upstream), petal-to-petal tone,
    // soot streaks along the flow, darker edges between petals
    float ang = atan(vO.z, vO.y - 0.05), pid = floor(ang * 2.8648 + 0.5);   // 18 petals
    float hp = hsh(vec2(pid, 1.0)), hq = hsh(vec2(pid, 7.0));
    float f = smoothstep(-6.98, -6.5, vO.x + (hp - 0.5) * 0.06);           // 0 aft lip .. 1 upstream
    vec3 straw = vec3(0.27, 0.2, 0.12), bronze = vec3(0.2, 0.135, 0.1), blue = vec3(0.11, 0.12, 0.2), grey = vec3(0.17, 0.18, 0.2);
    alb = f < 0.35 ? mix(straw, bronze, f / 0.35) : f < 0.65 ? mix(bronze, blue, (f - 0.35) / 0.3) : mix(blue, grey, (f - 0.65) / 0.35);
    alb *= 0.72 + 0.38 * hp;
    float edge = abs(fract(ang * 2.8648 + 0.5) - 0.5) * 2.0;               // 0 petal centre .. 1 edge
    float streak = smoothstep(0.55, 0.9, hsh(vec2(floor(ang * 30.0), floor(vO.x * 3.0))) * (0.6 + 0.4 * hq));
    alb *= 1.0 - 0.45 * streak * (1.0 - f * 0.6);
    alb *= 1.0 - 0.35 * smoothstep(0.7, 1.0, edge);
    alb *= 0.55;
    rough = 0.5 + 0.25 * hq + 0.2 * streak;
  }
  float ndl = max(dot(n, uSunDir), 0.0);
  // sky dome by the normal (zenith above, horizon to the sides, a little ground bounce below), plus a soft fill from the viewer
  vec3 sky = mix(uHorizon, uZenith, clamp(n.y * 0.5 + 0.5, 0.0, 1.0)) * 0.2 + uAmbient * LSKY * (0.6 + 0.4 * n.y) + uHorizon * 0.08 * max(-n.y, 0.0);
  if (uKind < 0.5 || uKind > 3.5) sky = mix(sky, vec3(dot(sky, vec3(0.3, 0.59, 0.11))), 0.5);   // grey paint in shade stays grey, not navy
  float liftK = mix(uLift, 0.92, smoothstep(0.08, 0.4, dot(alb, vec3(0.33))));   // the lift is for dark finishes; the pearl grey must not burn out
  vec3 col = alb * liftK * (uSunCol * LSUN * ndl * sh + sky + uSunCol * 0.06 * max(dot(n, V), 0.0));
  float gloss = 1.0 - rough;
  col += sheen(n, V, gloss, uKind < 0.5 ? 0.3 : uKind < 1.5 ? 0.55 : uKind > 3.5 ? 0.15 : uKind > 2.5 ? 0.45 : 1.1, sh);   // glass: a real canopy reflects, but not a milky sheet at grazing angles
  col = aerial(col, vW, uCamPos);
  gl_FragColor = vec4(col, uOpacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q2v = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3(), _v5 = new THREE.Vector3(), _v6 = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();

export class Mirage {
  constructor({ scene, camera, terrain, canvas }) {
    this.scene = scene; this.camera = camera; this.terrain = terrain; this.canvas = canvas;
    this.AC = MIRAGE; this.spot = START; this.wind = new THREE.Vector3(); this.flaps = 0; this.brake = 0; this.wow = 0;
    this.on = false; this.ready = false; this.paused = new URLSearchParams(location.search).get('mirpause') === '1';   // P pauses
    this.shU = { value: 1 };   // sun / shade on the jet (jetShade)
    this.selfT = { value: null }; this.selfM = { value: new THREE.Matrix4() }; this.selfW = new THREE.Matrix4(); this._relS = (r, s, c) => { this.selfM.value.copy(this.selfW).multiply(_m9.makeTranslation(c.matrixWorld.elements[12], c.matrixWorld.elements[13], c.matrixWorld.elements[14])); }; this.selfOn = { value: 0 };   // own shadow map (selfShadow)
    this.liftU = { value: +(new URLSearchParams(location.search).get('mirlift') || 1.45) };   // exposure lift, shared by the jet materials
    this.jet = new THREE.Group(); this.jet.visible = false; scene.add(this.jet);
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.rate = new THREE.Vector3();
    this.thr = 0.85; this.ab = false; this.gear = false; this.gearT = 0; this.view = 0;   // 0 chase, 1 cockpit
    this.keys = new Set(); this.acc = 0;
    this.look = { drag: false, act: false, yaw: 0, pitch: 0, yT: 0, pT: 0, yV: 0, pV: 0, lx: 0, ly: 0 };   // free look: hold the left mouse button and drag
    this.zoom = this.zoomT = 1; this.show = null;   // mouse wheel / two fingers; show: standing in the air on the start screen
    this.camOff = new THREE.Vector3(0, 6, 22); this.alpha = 0; this.beta = 0; this.stall = 0; this.gLoad = 1;
    this.crash = null; this.safe = []; this.safeT = 0; this.bldT = 0; this.agl = 1000; this.ground = null; this.buffet = 0;
    this.hud = this._makeHud(); this.blast = new Blast(this.scene); this.lt = this._makeLowerThird(); this.cine = null;
    this._bind();
  }

  async load() {
    const gltf = await new GLTFLoader().loadAsync(MODEL);
    const root = gltf.scene; root.rotation.y = Math.PI / 2;   // GLB nose +X -> -Z (three's forward)
    const mats = {};
    if (!this.livTex) this.livTex = this._livLoad(LIVERY);
    const mk = (kind, col, map, opacity = 1, nmap = null, rmap = null) => new THREE.ShaderMaterial({ uniforms: { ...U, uMap: { value: map }, uLiv: { value: this.livTex }, uNMap: { value: nmap }, uRMap: { value: rmap }, uLift: this.liftU, uJetP: JETP, uJetSh: this.shU, uSelf: this.selfT, uSelfM: this.selfM, uSelfOn: this.selfOn,
      uCol: { value: new THREE.Color(col) }, uKind: { value: kind }, uOpacity: { value: opacity } },
      vertexShader: VERT, fragmentShader: FRAG, transparent: opacity < 1, depthWrite: opacity >= 1, side: THREE.DoubleSide });
    root.traverse((o) => {
      if (!o.isMesh) return;
      const name = o.material.name || '';
      if (name.includes('glow')) {
        o.material = new THREE.MeshBasicMaterial({ color: 0xff8a3a, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
        this.glow = o; o.renderOrder = 3; return;
      }
      if (name.includes('paint') && !this.paintMesh) this.paintMesh = o;
      if (!mats[name]) {
        if (name.includes('paint')) { const t = o.material.map; t.anisotropy = 4; mats[name] = mk(0, 0xffffff, t, 1, o.material.normalMap, o.material.roughnessMap || o.material.metalnessMap); }
        if (name.includes('paint')) {   // [mirage] editable paint: data/kit/mirage/mirage_paint.png replaces the paint baked into the GLB (same UV layout)
          const t = o.material.map, m = mats[name];
          new THREE.TextureLoader().load(PAINT, (x) => { x.flipY = false; x.colorSpace = t.colorSpace; x.anisotropy = 4; x.wrapS = t.wrapS; x.wrapT = t.wrapT; x.generateMipmaps = true; m.uniforms.uMap.value = x; }, undefined, () => {});
        }
        else if (name.includes('glass')) mats[name] = mk(1, 0x1a2226, null, 0.3);
        else mats[name] = mk(2, 0x2a2b2d, null);
      }
      o.material = mats[name]; o.frustumCulled = false;
      if (name.includes('glass')) o.renderOrder = 2;
    });
    root.traverse((o) => { if (o.name === 'gear') this.gearNode = o; if (o.name === 'afterburner') this.abNode = o; });
    this.jet.add(root);
    // [mirage fx] ?mirfx=0: the jet as before (simple gear, cone afterburner, no sound)
    if (new URLSearchParams(location.search).get('mirfx') !== '0') {
      try {
        this.fx2 = new MirageFx(root, this.scene, mk, this.paintMesh, this.gearNode); this.snd = new JetSound();
        if (this.abNode) this.abNode.visible = false; if (this.glow) this.glow.visible = false; this.abNode = null; this.gearNode = null;
      } catch (e) { console.warn('[mirage fx]', e); this.fx2 = null; }
    }
    this.ready = true;
  }

  // [livery] 'dark' = R-2110, 'light' = R-2116
  setLivery(name) {
    this.livery = name; const tex = (this.livT = this.livT || { dark: this.livTex })[name] || (this.livT[name] = this._livLoad(LIVERY_L));
    this.jet.traverse((o) => { if (o.material?.uniforms?.uLiv) o.material.uniforms.uLiv.value = tex; });
  }
  nextPaint() { this.setLivery(this.livery === 'light' ? 'dark' : 'light'); }
  _livLoad(url) { const t = new THREE.TextureLoader().load(url); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t; }

  // ---------- mode ----------
  enter(from) {
    this.on = true; this.jet.visible = true; this.hud.root.hidden = false;
    this.keys.clear(); this._lookReset(); this.snd?.start();
    if (!this.started) { this.respawn(null); this.started = true; }
    this.hud.root.classList.add('keys'); clearTimeout(this._kt); this._kt = setTimeout(() => this.hud.root.classList.remove('keys'), 14000);   // the key list goes after a while (K shows it again)
    this._touchUi(true); document.body.classList.add('mir-on');   // [look] hides the preview / comment bar under the HUD
  }
  /** the start screen: the aircraft stands in the air at its start place, the camera turns round it (drag, wheel) */
  showcase(keep, low) {
    const L = this.look; this.crash = null; this.home = null; this.respawn(null); this.vel.set(0, 0, 0); this.gLoad = 1; this.alpha = this.beta = this.buffet = 0; this.thr = 0.3; this.ab = false; this.view = 0; this.paused = false; this.gear = !!this.gearFix; this.gearT = this.gear ? 1 : 0; this.started = false;
    if (!keep) { L.yaw = L.yT = 2.45; L.pitch = L.pT = -0.2; L.yV = L.pV = 0; this.zoom = this.zoomT = 0.82; } L.act = true; L.k = 1; this.show = { idle: 0, low }; this.on = true; this.jet.visible = true; this.hud.root.hidden = true;
  }
  /** from the start screen straight into the air: the camera swings round behind the aircraft */
  launch() { const L = this.look; this.show = null; this.on = false; this.started = false; this.home = null; this.thr = 0.85; this.zoomT = 1; L.w = 3.2; L.yaw -= Math.round(L.yaw / (2 * Math.PI)) * 2 * Math.PI; }
  exit() { this.blast?.stop(); if (this.shP) { this.scene.remove(this.shP); this.shP.geometry.dispose(); this.shP.material.dispose(); this.shP = null; } if (this.show) { this.show = null; this.thr = 0.85; this.zoom = this.zoomT = 1; Object.assign(this.look, { k: 0, yaw: 0, pitch: 0, yT: 0, pT: 0, yV: 0, pV: 0 }); this._lookReset(); }
    this.snd?.stop(); this.fx2?.setVisible(false); this.setCinema(false); this.on = false; this.jet.visible = false; this.hud.root.hidden = true; this._touchUi(false); document.body.classList.remove('mir-on'); }

  groundAt(x, z) { const g = this.terrain.heightAt(x, z), w = this.runway?.()?.height(x, z); return w ?? g; }
  respawn(st) {
    if (!st && this.home) st = this.home;
    if (!st) {
      const S0 = this.spot, [x, , z] = lv95ToLocal(S0.E, S0.N, 0), [x2, , z2] = lv95ToLocal(S0.to[0], S0.to[1], 0);
      const g = S0.h != null ? S0.h - S0.agl : this.terrain.heightAt(x, z) ?? 1040;   // h: fixed altitude, for places whose terrain is not loaded yet
      const yaw = Math.atan2(-(x2 - x), -(z2 - z));
      st = { pos: new THREE.Vector3(x, g + S0.agl, z), yaw, pitch: 0, v: Math.min(S0.kmh / 3.6, this.AC.vCruise || 1e9) };
    }
    this.pos.copy(st.pos); this.q.setFromEuler(_e.set(st.pitch || 0, st.yaw, 0, 'YXZ'));
    this.vel.set(0, 0, -1).applyQuaternion(this.q).multiplyScalar(st.v); this.rate.set(0, 0, 0);
    this.crash = null; this.jet.visible = true; this.stall = 0; this.wow = st.wheels ? 1 : 0; if (st.wheels) { this.gear = true; this.gearT = 1; this.thr = 0; this.ab = false; this.flapSet = this.flaps = this.AC.dCL ? 0.5 : 0; } else { this.gear = false; this.gearT = 0; this.flapSet = 0; } this.camOff.set(0, 6, 22); this.safe.length = 0; this.safeT = 0;
  }

  // ---------- per frame ----------
  step(dt) {
    if (!this.ready) return;
    const now = (this.simT = (this.simT || 0) + dt); if (!this.paused) this.blast?.update(dt);   // sim time (crash timer, safe spots)
    if (this.show) { const S = this.show, L = this.look; S.idle = L.drag ? 0 : S.idle + dt; if (S.idle > 3) L.yT += 0.13 * dt * Math.min(1, (S.idle - 3) / 2); L.act = true;
      this.jet.position.copy(this.pos); this.jet.quaternion.copy(this.q); this.jet.updateMatrixWorld(true); this.inp = { pitch: 0, roll: 0, yaw: 0 }; this._anim(dt); this._camera(dt); return; }
    if (this.crash) { this._stepCrash(dt, now); this._camera(dt); this._hudUpdate(); return; }
    if (this.paused) { this.jet.position.copy(this.pos); this.jet.quaternion.copy(this.q); this._anim(dt); this._camera(this.cine ? 0 : dt); this._hudUpdate(); return; }
    this.acc = Math.min(this.acc + dt, 8 * DT);
    const inp = this.inp = this.cine ? this._auto(dt) : this._input(dt);   // [cinema] autopilot flies the same model
    while (this.acc >= DT) { this._physics(DT, inp); this.acc -= DT; }
    // ground and buildings
    this.ground = this.groundAt(this.pos.x, this.pos.z);
    const g = this.ground; this.agl = g != null ? this.pos.y - g : 1000;
    if (g != null) {
      const roll = Math.abs(_e.setFromQuaternion(this.q, 'YXZ').z), low = this.AC.low + this.AC.wing * Math.min(1, Math.abs(Math.sin(roll)));
      const wh = this._wheelH(_e.setFromQuaternion(this.q, 'YXZ').x), onW = this.pos.y - wh < g + 0.05;
      if (onW && this._touch(dt, g)) { /* rolling */ } else { if (this.pos.y - wh > g + 0.25) this.wow = 0; if (this.pos.y - low < g) return this._startCrash(now, 'terrain'); }
    }
    if (!this.wow && this.agl < 160 && (this.bldT += dt) > 1 / 30) { this.bldT = 0; if (this._hitBuilding()) return this._startCrash(now, 'building'); }
    // last safe spots (every second, flying normally and clear of the ground)
    if ((this.safeT += dt) > 1 && this.agl > 150 && !this.stall && this.vel.length() > Math.min(70, (this.AC.vStall || 70) * 1.3)) {
      this.safeT = 0; const yaw = Math.atan2(-this.vel.x, -this.vel.z);
      this.safe.push({ t: now, pos: this.pos.clone().add(new THREE.Vector3(0, 150, 0)), yaw, pitch: 0, v: Math.max(this.vel.length(), Math.min(140, this.AC.vCruise || 140)) });
      if (this.safe.length > 40) this.safe.shift();
    }
    this.jet.position.copy(this.pos); this.jet.quaternion.copy(this.q);
    this._anim(dt);
    this._shadow();
    this._camera(dt);
    this._hudUpdate();
  }
  // the aircraft's shadow on the runway: one flat patch that looks up the shadow map the aircraft draws of itself (selfShadow), with soft edges
  _shadow() {
    const sf = this.surf, open = sf && (sf.afloat || sf.onSnow), up = open && sf.onSnow ? 0.18 : 0.03, w = open ? { height: (x, z) => this.terrain.heightAt(x, z) } : this.runway?.(), h = w && this.jet.visible && !this.crash && this.agl < 80 && this.shU.value > 0.05 ? w.height(this.pos.x, this.pos.z) : null, s = U.uSunDir.value;
    if (h == null || s.y < 0.06) { if (this.shP) this.shP.visible = false; return; }
    if (!this.shP) {
      let u = null; this.jet.traverse((o) => { if (!u && o.isMesh && o.material.uniforms?.uSelfM) u = o.material.uniforms; }); if (!u) return;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(12), 3)); g.setIndex([0, 2, 1, 1, 2, 3]);
      this.shP = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uSelf: u.uSelf, uSelfM: u.uSelfM, uSelfOn: u.uSelfOn, uSh: this.shU, uSoft: { value: 0.001 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6,
        vertexShader: 'varying vec3 vR; void main() { vR = position - cameraPosition; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
        fragmentShader: `varying vec3 vR; uniform sampler2D uSelf; uniform mat4 uSelfM; uniform float uSelfOn, uSh, uSoft;
          void main() { vec3 k = (uSelfM * vec4(vR, 1.0)).xyz; if (uSelfOn < 0.5 || k.x < 0.0 || k.y < 0.0 || k.x > 1.0 || k.y > 1.0) discard; float a = 0.0, r0 = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584)))) * 6.283;
            for (int i = 0; i < 12; i++) { float f = float(i) + 0.5, q = r0 + f * 2.39996; a += texture2D(uSelf, k.xy + vec2(cos(q), sin(q)) * sqrt(f / 12.0) * uSoft).r < 0.9999 ? 1.0 : 0.0; }
            gl_FragColor = vec4(0.012, 0.016, 0.026, a / 12.0 * 0.62 * uSh); }` })); this.shP.frustumCulled = false; this.shP.renderOrder = 1; this.scene.add(this.shP);
    }
    const d = this.pos.y - h, R = this.AC.size ? this.AC.size * 0.62 : 9, r = Math.min(120, R / s.y + 2), cx = this.pos.x - s.x / s.y * d, cz = this.pos.z - s.z / s.y * d, P = this.shP.geometry.attributes.position; let n = 0;
    for (const a of [-1, 1]) for (const b of [-1, 1]) { const x = cx + a * r, z = cz + b * r; P.setXYZ(n++, x, (w.height(x, z) ?? h) + up, z); } P.needsUpdate = true; this.shP.visible = true; this.shP.material.uniforms.uSoft.value = 0.0012 + Math.min(0.03, d * 0.00045);
  }
  near() { return 1.5; }   // the cockpit view draws the jet itself with a 0.1 m near plane (jetProj)
  // after app.js has set the camera's projection: the jet's projection (miragefx.js JETP)
  jetProj(cam) {
    if (this.view !== 1 || this.crash) { JETP.value.copy(cam.projectionMatrix); return; }
    const n = cam.near; cam.near = 0.1; cam.updateProjectionMatrix(); JETP.value.copy(cam.projectionMatrix); cam.near = n; cam.updateProjectionMatrix();
    // clip z' = k z + (k - 1) w: depth of the jet in [0, k] of the buffer, in front of any landscape (>= 1.5 m away)
    const k = 0.002, e = JETP.value.elements;
    for (let c = 0; c < 4; c++) e[c * 4 + 2] = k * e[c * 4 + 2] + (k - 1) * e[c * 4 + 3];
  }
  // the jet's shadow on itself: depth of the jet seen from the sun, 18 m square, redrawn every frame the jet is near and sunlit
  selfShadow(r) {
    const s = U.uSunDir.value, near = this.jet.visible && this.shU.value > 0.02 && s.y > -0.05 && this.camera.position.distanceToSquared(this.jet.position) < 250000;
    this.selfOn.value = near ? 1 : 0; if (!near || !this.ready) return;
    if (!this.selfRT) {
      const z = 1024; this.selfRT = new THREE.WebGLRenderTarget(z, z, { depthTexture: new THREE.DepthTexture(z, z, THREE.UnsignedIntType), generateMipmaps: false }); this.selfT.value = this.selfRT.depthTexture;
      this.selfC = new THREE.OrthographicCamera(-9, 9, 9, -9, 1, 41); this.selfD = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
    }
    const c = this.selfC; c.up.set(0, 1, 0); if (Math.abs(s.y) > 0.98) c.up.set(1, 0, 0); this.jet.updateMatrixWorld(true);
    _v6.set(0, 0, -1).applyQuaternion(this.jet.quaternion).add(this.jet.position); c.position.copy(_v6).addScaledVector(s, 21); c.lookAt(_v6); c.updateMatrixWorld(); c.updateProjectionMatrix();
    this.selfW.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    const back = []; this.jet.traverse((o) => { if (!o.isMesh && !o.isPoints && !o.isSprite && !o.isLine) return; const k = o.material?.uniforms?.uKind; if (o.isMesh && k && k.value !== 1) { back.push([o, o.material, o.visible]); o.material = this.selfD; o.onBeforeRender = this._relS; } else { back.push([o, o.material, o.visible]); o.visible = false; } });
    const t = r.getRenderTarget(), ac = r.autoClear; r.autoClear = true; r.setRenderTarget(this.selfRT); r.render(this.jet, c); r.setRenderTarget(t); r.autoClear = ac;
    for (const [o, m, v] of back) { o.material = m; o.visible = v; }
  }
  // sun or shade on the jet: a ray toward the sun over the terrain, soft over the sun's width, smoothed in time
  _jetShade(dt) {
    const s = U.uSunDir.value; let sh = 1;
    if (s.y > -0.05) for (const d of [15, 40, 90, 180, 350, 650, 1100, 1800, 2800, 4200, 6500, 10000]) {
      const x = this.pos.x + s.x * d, y = this.pos.y + s.y * d, z = this.pos.z + s.z * d;
      const h = this.terrain.heightAt(x, z); if (h == null) continue;
      sh = Math.min(sh, clamp(0.5 + (y - h) / (d * 0.012 + 2), 0, 1));
      if (sh <= 0) break;
    }
    this.shU.value += (sh - this.shU.value) * (1 - Math.exp(-dt / 0.12));
  }

  _input(dt) {
    const K = this.keys, has = (...a) => a.some((k) => K.has(k));
    let pitch = (has('s', 'arrowdown') ? 1 : 0) - (has('w', 'arrowup') ? 1 : 0);   // S / down = pull (nose up)
    let roll = (has('d', 'arrowright') ? 1 : 0) - (has('a', 'arrowleft') ? 1 : 0);
    const yaw = (has('e') ? 1 : 0) - (has('q') ? 1 : 0);
    if (this.touch?.on) { pitch += this.touch.y; roll += this.touch.x; }   // on-screen stick (touch screens); the mouse only looks around
    this.brake = clamp(this.brake + (has('x') && !this.AC.noBrakes ? 3 : -3) * dt, 0, 1); this.flaps = clamp(this.flaps + ((this.flapSet || 0) > this.flaps ? 0.35 : -0.35) * dt, 0, 1); if (Math.abs(this.flaps - (this.flapSet || 0)) < 0.01) this.flaps = this.flapSet || 0;
    if (has('shift', 'r', '+', '=')) this.thr = Math.min(1, this.thr + 0.45 * dt);
    if (has('control', 'f', '-')) { this.ab = false; this.thr = Math.max(0, this.thr - 0.45 * dt); }
    return { pitch: clamp(pitch, -1, 1), roll: clamp(roll, -1, 1), yaw };
  }

  _thrust(rho, mach) { const AC = this.AC; return (this.ab ? AC.Tab : AC.Tdry * this.thr) * Math.pow(rho / 1.225, 0.7) * (1 + 0.15 * Math.min(mach, 1.2)); }
  // height of the origin above the ground with the wheels on it, at pitch p: the lower of the front and the rear wheels (AC.gnd: [y, z] of both, own frame)
  _wheelH(p) { const G = this.AC.gnd; if (!G) return this.AC.wheels; const c = Math.cos(p), s = Math.sin(p); return Math.max(G[1] * s - G[0] * c, G[3] * s - G[2] * c); }
  // wheels on the ground: gear down, slow sink, wings about level. Returns false when that is a crash instead
  _touch(dt, g) {
    const AC = this.AC, e = _e.setFromQuaternion(this.q, 'YXZ'), p = e.x, r = e.z, V = Math.hypot(this.vel.x, this.vel.z);
    if (this.gearT < 0.98) return false;
    if (!this.wow && (this.vel.y < -4.5 || Math.abs(r) > 0.35 || p < -0.2)) return false;
    const gx = this.groundAt(this.pos.x + 6, this.pos.z), gz = this.groundAt(this.pos.x, this.pos.z + 6);
    if (V > 12 && gx != null && gz != null && Math.hypot(gx - g, gz - g) / 6 > 0.35) return false;   // a slope, not a field
    if (!this.wow) this.bump = clamp(-this.vel.y / 3, 0.15, 1); this.wow = 1; if (this.vel.y < 0) this.vel.y = 0;
    const dec = (0.25 + 9.81 * AC.brakeG * Math.max(this.brake, this.thr < 0.02 ? 0.5 : 0)) * dt, k = V > 1e-3 ? Math.max(0, V - dec) / V : 0; this.vel.x *= k; this.vel.z *= k;   // rolling and brakes
    // the nose wheel steers; the tyres do not slip; wings level, nose down on the wheels until there is lift
    const yaw = e.y - this.inp.yaw * clamp(V / 6, 0, 1) * clamp(1.1 - V / 70, 0.12, 0.7) * dt, roll = r * Math.exp(-dt * 6);
    // at rest it stands on all its wheels: a tail-wheel aircraft nose up, and its tail comes up while it gathers speed
    const p0 = AC.pitch0 || 0, rest = p0 > 0.05 ? p0 * (1 - THREE.MathUtils.smoothstep(V, AC.vStall * 0.4, AC.vStall * 0.7)) : p0, pit = p > rest && V > AC.vStall * 0.7 ? Math.min(p, Math.max(0.24, p0)) : rest + (p - rest) * Math.exp(-dt * 4);
    this.pos.y = Math.max(this.pos.y, g + this._wheelH(pit)); this.q.setFromEuler(_e.set(pit, yaw, roll, 'YXZ')); const w = k * V; this.vel.x += (-Math.sin(yaw) * w - this.vel.x) * Math.min(1, dt * 8); this.vel.z += (-Math.cos(yaw) * w - this.vel.z) * Math.min(1, dt * 8); this.rate.z = 0;
    return true;
  }

  _physics(dt, inp) {
    const AC = this.AC, q = this.q; _v.copy(this.vel).sub(this.wind); const V = _v.length() || 1, vhat = _v.divideScalar(V);   // speed through the air
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q), up = new THREE.Vector3(0, 1, 0).applyQuaternion(q), right = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    const rho = 1.225 * Math.exp(-Math.max(this.pos.y, 0) / 8500), qbar = 0.5 * rho * V * V, mach = this.mach = V / (340 - 0.004 * Math.max(this.pos.y, 0));
    // angle of attack / sideslip from the velocity in body axes
    const vf = vhat.dot(fwd), vu = vhat.dot(up), vr = vhat.dot(right);
    const slow = this.wow ? THREE.MathUtils.smoothstep(V, Math.min(4, AC.vStall * 0.3), Math.min(14, AC.vStall * 0.9)) : 1;   // standing on the wheels there is no flow, so no angle of attack either (it shook)
    const inc = AC.inc || 0, alpha = Math.atan2(-vu, vf) * slow + inc, beta = Math.atan2(vr, vf) * slow; this.alpha = alpha; this.beta = beta;
    const aS = AC.aStall, over = Math.abs(alpha) - aS;
    const CL = AC.dCL * this.flaps + (over < 0 ? AC.CLa * alpha : Math.sign(alpha) * AC.CLa * aS * Math.max(0.45, 1 - over * 2.2)), vS = AC.vStall * (1 - 0.16 * this.flaps * (AC.dCL ? 1 : 0));
    this.stall = this.wow ? 0 : over > 0 || V < vS ? Math.min(1, Math.max(over * 6, (vS - V) / 12, 0.2)) : 0;
    const CD = AC.CD0 + 0.02 * THREE.MathUtils.smoothstep(mach, 0.92, 1.12) + AC.CDgear * this.gearT + AC.CDflaps * this.flaps + AC.CDbrake * this.brake + AC.k * CL * CL + (over > 0 ? 0.5 * over : 0);
    const thrust = this._thrust(rho, mach, V);
    // forces (N): lift perpendicular to the velocity in the body's symmetry plane, drag against it, side force from sideslip
    const liftDir = _v2.copy(up).addScaledVector(vhat, -up.dot(vhat)).normalize();
    const F = new THREE.Vector3().addScaledVector(liftDir, qbar * AC.S * CL).addScaledVector(vhat, -qbar * AC.S * CD).addScaledVector(fwd, thrust)
      .addScaledVector(right, -qbar * AC.S * 0.6 * beta).add(new THREE.Vector3(0, -AC.m * G0, 0));
    this.gLoad = qbar * AC.S * CL / (AC.m * G0);
    this.vel.addScaledVector(F, dt / AC.m);
    // body rates: stick -> target rates, authority grows with dynamic pressure, G limit on pitch, stall robs authority
    const auth = clamp(qbar / AC.qAuth, this.wow ? 0.5 : 0.15, 1) * (1 - 0.6 * this.stall);
    let pr = inp.pitch * AC.pitchMax * auth;
    const gLim = (inp.pitch >= 0 ? AC.gMax : -AC.gMin) * G0 / Math.max(V, 30); if (Math.abs(pr) > gLim) pr = Math.sign(pr) * gLim;
    const tr = new THREE.Vector3(pr, -inp.yaw * AC.yawMax * auth, -inp.roll * AC.rollMax * auth);
    // weathervane: nose follows the velocity (pitch and yaw), stronger with speed; stalled: the nose drops
    const wv = clamp(qbar / AC.qVane, 0.1, 1.2);
    // hands off: trimmed for the lift that flaps and thrust leave to the wing, and held on the climb angle at which the stick
    // was let go, so more throttle means faster and not nose up. On the wheels nothing lifts the nose but the pilot.
    const gam = Math.asin(clamp(vhat.y, -1, 1)), qs = Math.max(qbar * AC.S * AC.CLa, 1); let n1 = Math.max(0, up.y);
    if (inp.pitch !== 0 || this.wow || up.y < 0.5 || this.stall) { this.gamT = null; this.gamW = 0; }
    else if ((this.gamW = (this.gamW || 0) + dt) > 0.35 && !this.soar) { if (this.gamT == null) this.gamT = Math.abs(gam) < 0.035 ? 0 : gam; const low = 1.3 * vS - V, e = Math.min(this.gamT, low > 0 ? -0.012 * low : 9) - gam; n1 += clamp(e * V / G0 / 1.2, -0.35, 0.35); }
    const aTrim = this.wow && inp.pitch === 0 ? Math.min(alpha, inc) : clamp((AC.m * G0 * n1 - qbar * AC.S * AC.dCL * this.flaps - thrust * Math.sin(clamp(alpha - inc, -0.3, 0.3))) / qs, -0.12, Math.min(0.34, AC.aStall * 0.85));
    tr.x += -(alpha - aTrim) * 1.6 * wv * (inp.pitch === 0 ? 1 : 0.25) - this.stall * 0.45;
    tr.y += -beta * 2.0 * wv;
    if (this.stall > 0.3) tr.z += (Math.random() - 0.5) * this.stall * 1.2;   // wing drop wobble
    this.rate.lerp(tr, 1 - Math.exp(-dt / 0.12));
    _q.setFromEuler(_e.set(this.rate.x * dt, this.rate.y * dt, this.rate.z * dt, 'XYZ'));
    q.multiply(_q).normalize();
    this.pos.addScaledVector(this.vel, dt);
    this.buffet = this.wow ? 0 : this.stall > 0 ? this.stall : Math.max(0, (Math.abs(alpha) - Math.max(0.3, AC.aStall * 0.9)) * 4) * 0.4;
  }

  _hitBuilding() {
    if (window.__marks?.hit(this.pos, 2)) return true;
    const B = window.buildings; if (!B || !B.chunks || this.runway?.()?.height(this.pos.x, this.pos.z) != null) return false;
    const lv = localToLV95(this.pos.x, this.pos.z);
    for (const c of B.chunks.values()) {
      if (c.state !== 2 || !c.list || Math.abs(c.E + 500 - lv.E) > 700 || Math.abs(c.N + 500 - lv.N) > 700) continue;
      for (const b of c.list) {
        const r = Math.sqrt(b.A || 80) * 0.42 + 1;   // inside the walls whatever way the house is turned: never a crash into thin air
        if (Math.abs(b.x - this.pos.x) < r && Math.abs(b.z - this.pos.z) < r && this.pos.y - 1 < b.y + (b.H || 8)) return true;
      }
    }
    return false;
  }

  _startCrash(now, what) {
    this.crash = { t: now, what, at: this.pos.clone(), v: this.vel.clone() };
    this.jet.visible = false; this.vel.set(0, 0, 0);
    const v = this.crash.v, s = Math.min(1.9, Math.max(0.65, Math.sqrt((this.AC.wing || 5) / 5))) * (this.F && !this.F.power && !this.F.thrust ? 0.6 : 1)   /* gliders carry no fuel */; v.y = 0;
    this.crash.dir = v.lengthSq() > 9 ? v.clone().normalize() : new THREE.Vector3(0, 0, -1).applyQuaternion(this.q).setY(0).normalize(); this.crash.s = s; this.crash.cam = this.camera.position.clone();
    let up = 32 * s; for (let i = 1; i < 7; i++) { const u = i / 7, g = this.groundAt(this.pos.x - this.crash.dir.x * 78 * s * u, this.pos.z - this.crash.dir.z * 78 * s * u); if (g != null) up = Math.max(up, Math.min(90, (g + 4 - this.pos.y - 5 * s) / u + 5 * s)); } this.crash.up = up;   // high enough to look over a rise in between
    this.blast.start(this.pos, v, s, (x, z) => this.groundAt(x, z), this.camera.position);
    const c = this.actx || this.snd?.ctx; if (c && c.state === 'running' && !this.muted && !this.snd?.muted) boom(c, c.destination, c.currentTime, s);

  }
  _stepCrash(dt, now) {
    const k = now - this.crash.t;
    if (k > 4.2) {
      const old = this.safe.filter((s) => s.t < this.crash.t - 4); this.respawn(old.length ? old[old.length - 1] : null);
    }
  }

  _anim(dt) {
    // gear: G toggles, 0.4 s fold; afterburner glow with throttle
    this.gearT = clamp(this.gearT + (this.gear ? dt : -dt) / (this.fx2 ? 3.2 : 0.4), 0, 1);   // [mirage fx] full cycle ~3 s
    this._jetShade(dt);
    if (this.fx2) {
      const i = this.paused || this.crash ? { pitch: 0, roll: 0, yaw: 0 } : this.inp || { pitch: 0, roll: 0, yaw: 0 };
      this.fx2.update({ dt, pitch: i.pitch, roll: i.roll, yaw: i.yaw, alpha: this.alpha, ab: this.ab && !this.crash, thr: this.thr, gearT: this.gearT,
        mach: this.paused ? 0 : this.mach || 0, g: this.paused ? 1 : this.gLoad, V: this.vel.length(), jet: this.jet, camPos: this.camera.position });
      this.snd?.update({ dt, thr: this.crash ? 0 : this.thr, ab: this.ab && !this.crash, V: this.vel.length(), cockpit: this.view === 1, paused: this.paused || !!this.crash });
    }
    if (this.gearNode) { this.gearNode.visible = this.gearT > 0.02; this.gearNode.scale.set(1, this.gearT, 1); }
    if (this.abNode) { this.abNode.visible = this.ab; if (this.ab) { const fl = 0.85 + 0.15 * Math.sin(performance.now() * 0.05); this.abNode.scale.set(fl, 1, 1); } }
  }

  _camera(dt) {
    if (this.cine && !this.crash) return this._cineCam(dt);
    const cam = this.camera, q = this.q;
    if (this.dbgCam) { cam.position.copy(this.pos).add(_v.copy(this.dbgCam[0]).applyQuaternion(q)); cam.up.set(0, 1, 0); cam.lookAt(_v2.copy(this.dbgCam[1]).applyQuaternion(q).add(this.pos)); return; }   // close-up checks (console)
    if (this.crash) {   // back off to where the whole fireball fits in, shaken by the blast
      const C = this.crash, c = C.at, k = 1 - Math.exp(-(this.simT - C.t) * 3.4), a = this.blast?.shake() || 0, t = this.simT * 31; _v.copy(C.dir).multiplyScalar(-78 * C.s).add(c); _v.y += C.up;
      const p = cam.position.lerpVectors(C.cam, _v, k), g = this.groundAt(p.x, p.z); if (g != null) p.y = Math.max(p.y, g + 5);
      p.x += a * Math.sin(t * 1.3); p.y += a * Math.sin(t * 1.7 + 1); p.z += a * Math.sin(t + 2); cam.up.set(0.02 * a * Math.sin(t * 0.9), 1, 0); _v2.copy(c); _v2.y += 9 * C.s * k; cam.lookAt(_v2); return;
    }
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q), fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
    // free look (left mouse drag): eases back to the normal view once a flight key is pressed (_lookReset)
    const L = this.look;
    // the hand moves a target, the view follows it on a critically damped spring: starts softly, no overshoot, at rest about 0.25 s after the hand
    if (!L.act) L.yT = L.pT = 0; else L.pT = this.view === 1 ? clamp(L.pT, -1.3, 1.3) : clamp(L.pT, -1.58, 1.1);
    { const w = L.w || (this.view === 1 ? 20 : 15), e = Math.exp(-w * dt); for (const [p, t, v] of [['yaw', 'yT', 'yV'], ['pitch', 'pT', 'pV']]) { const d = L[p] - L[t], n = (L[v] || 0) + w * d; L[p] = L[t] + (d + n * dt) * e; L[v] = ((L[v] || 0) - w * n * dt) * e; } if (!L.act && Math.abs(L.yaw) + Math.abs(L.pitch) < 1e-3) L.yaw = L.pitch = L.yV = L.pV = L.w = 0; if (L.act) L.w = 0; }
    L.k = (L.k || 0) + ((L.act || this.show || L.w ? 1 : 0) - (L.k || 0)) * (1 - Math.exp(-dt / (L.act || this.show ? 0.15 : 0.3))); const lk = L.k < 0.002 ? 0 : L.k;   // 0 normal view .. 1 looking round (by time, not by angle: straight from behind is a view like any other)
    this.zoom += (this.zoomT - this.zoom) * (1 - Math.exp(-dt / 0.1));
    if (this.view === 1) {   // cockpit: eye above the seat, looking along the nose (or turned by the free look)
      cam.position.copy(this.pos).add(_v.fromArray(this.AC.eye).applyQuaternion(q));
      cam.quaternion.copy(q); if (this.heli) cam.rotateX(-(this.bp || 0) * 0.3 * (1 - lk));   // a helicopter flies nose down: the pilot looks ahead, not at the floor
      if (lk > 0) { cam.rotateY(L.yaw); cam.rotateX(-L.pitch); }
    } else {                 // chase: behind and above, looking along the flight path so the way ahead stays in view
      const V = this.vel.length(), dir = this.heli ? _v3.set(fwd.x, 0, fwd.z).normalize().lerp(_v4.copy(this.vel).divideScalar(V || 1), 0.8 * THREE.MathUtils.smoothstep(V, 15, 45)).normalize() : V > 20 ? _v3.copy(this.vel).divideScalar(V) : _v3.copy(fwd);
      if (this.tow?.state === 'pull') { dir.y *= 0.12; dir.normalize(); }   // on the winch: the land and the cable stay in view
      const back = _v.copy(dir).negate();
      const wup = _v2.set(0, 1, 0).lerp(up, 0.35).normalize();
      const nar = this.AC.camera * Math.max(1, 1.0 / Math.max(0.3, cam.aspect || 1.6));   // [mirage] narrow / portrait screens: step back so the wings fit
      const tgt = back.multiplyScalar(25 * nar).addScaledVector(wup, 6 * nar);
      { const w = this.tow?.state === 'pull' ? THREE.MathUtils.smoothstep(this.agl, 3, 45) : 0; this.towK = (this.towK || 0) + (w - (this.towK || 0)) * (1 - Math.exp(-dt / 0.9)); if (this.towK > 0.002) tgt.addScaledVector(_v5.crossVectors(dir, _v6.set(0, 1, 0)).normalize(), 17 * nar * this.towK).addScaledVector(dir, 6 * nar * this.towK).addScaledVector(_v6, 1.5 * nar * this.towK); }   // winch launch: from the side, so that the steep climb and the cable show
      this.camOff.lerp(tgt, 1 - Math.exp(-dt / 0.18));
      const off = _v4.copy(this.camOff);
      if (lk > 0) {   // looking round: a plain orbit about the aircraft, level with the horizon, from its heading
        const hl = Math.hypot(fwd.x, fwd.z); if (hl > 0.25 || !this._hd) this._hd = [fwd.x / (hl || 1), fwd.z / (hl || 1)];
        off.lerp(_v5.set(-this._hd[0] * 25 * nar, 6 * nar, -this._hd[1] * 25 * nar), lk).applyAxisAngle(_v5.set(0, 1, 0), L.yaw);
        const right = _v5.crossVectors(off, _v6.set(0, 1, 0)).normalize();
        const el = Math.asin(clamp(off.y / off.length(), -1, 1)); off.applyAxisAngle(right, clamp(L.pitch, -1.35 - el, 1.35 - el));
      }
      off.multiplyScalar(this.zoom); cam.position.copy(this.pos).add(off);
      const cg = this.groundAt(cam.position.x, cam.position.z); if (cg != null && cam.position.y < cg + 0.8) cam.position.y = cg + 0.8;
      // normal: aim ahead along the flight path (jet in the lower part of the frame); looking round: at the jet (start screen: a little below it, the text covers the lower part)
      const at = _v6.copy(this.pos); if (this.show) at.y -= off.length() * (this.show.low || 0);
      const aim = _v.copy(this.pos).addScaledVector(dir, 40 * this.zoom).addScaledVector(wup, -1.2).lerp(at, lk);
      cam.up.copy(wup).lerp(_v6.set(0, 1, 0), lk); cam.lookAt(aim); cam.up.set(0, 1, 0);   // [mirage] view tilted toward where it flies (Alain)
    }
    if (this.buffet > 0.02) { const b = this.buffet * 0.006; cam.rotateX((Math.random() - 0.5) * b); cam.rotateY((Math.random() - 0.5) * b); }
  }

  // ---------- [cinema] autopilot + flight-sim replay cameras ----------
  async setCinema(on) {
    if (!!this.cine === on) return;
    if (!on) { this.cine = null; this.keys.clear(); this.lt.root.hidden = true; this.hud.root.hidden = !this.on; this.camera.fov = this.fov0 || this.camera.fov; this.camera.updateProjectionMatrix(); return; }
    if (!this.peaks) {
      try { const rows = await (await fetch(new URL('./data/labels/major.json?v=2', import.meta.url))).json();
        this.peaks = rows.filter((r) => r[1] === 0 || r[1] === 6 || r[1] === 1).map(([name, cls, E, N, h]) => { const [x, , z] = lv95ToLocal(E, N, h); return { name, cls, h, x, z, E, N }; });
      } catch (e) { this.peaks = []; }
    }
    this.fov0 = this.camera.fov;
    this.cine = { wp: 0, leg: null, shot: null, tShot: 0, loops: 0, far: null };
    this.hud.root.hidden = true; this.lt.root.hidden = false; this.lt.hint.style.opacity = 1; setTimeout(() => { if (this.lt) this.lt.hint.style.opacity = 0; }, 4000);
    this.paused = false; this.crash = null; this.jet.visible = true;
    this._nextShot(true);
  }
  _route() {
    // Jungfrau region loop (LV95 E, N, altitude m): Eiger north face, Kleine Scheidegg, Lauterbrunnen cliffs low, up the valley,
    // pull-up over the Männlichen ridge, Mönch / Jungfraujoch / Jungfrau, Fiescherwand / Ischmeer, back over Grindelwald
    return [[2643300, 1160600, 2700], [2639700, 1158900, 2500], [2635700, 1160200, 1350], [2635100, 1165200, 1250], [2637200, 1167200, 1500],
      [2639600, 1162900, 2650], [2641200, 1158200, 3700], [2641300, 1155300, 4300], [2643800, 1155600, 4250], [2647200, 1157800, 3700],
      [2648800, 1161500, 2700], [2647000, 1164400, 1900]];
  }
  // [cinema] scripted flight program (montage): steps of { k: 'level' | 'turn' | 'peak', ... } flown in order, then back to the route.
  //   level { dur, alt? }   turn { dh (rad, + = left), bank? }   peak { x, z, h }: approach, roll inverted just before the summit,
  //   pull through over the top into a steep dive, roll upright, pull out with margin over the terrain ahead
  program(steps) { if (this.cine) this.cine.prog = { i: 0, steps: steps.map((x) => ({ ...x, t: 0 })) }; }
  _prog(dt) {
    const C = this.cine, P = C.prog, S = P.steps[P.i];
    if (!S) { C.prog = null; return this._auto(dt); }
    S.t += dt;
    const V = Math.max(this.vel.length(), 60), hx = this.vel.x / V, hz = this.vel.z / V, hy = this.vel.y / V;
    const gam = Math.asin(clamp(hy, -1, 1)), head = Math.atan2(-hx, -hz);
    const eu = _e.setFromQuaternion(this.q, 'YXZ'), bank = -eu.z;
    const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    let floor = -1e9;
    for (const d of [300, 900, 1800, 3000]) { const g = this.terrain.heightAt(this.pos.x + hx * d, this.pos.z + hz * d); if (g != null) floor = Math.max(floor, g + 230 + d * 0.02); }
    const gHere = this.terrain.heightAt(this.pos.x, this.pos.z); if (gHere != null) floor = Math.max(floor, gHere + 160);
    if (S.alt0 == null) S.alt0 = this.pos.y;
    const next = () => { P.i++; };
    const fly = (bankW, altW, abOn = true) => {   // bank / altitude hold, the same laws as the route autopilot
      const gamW = clamp((Math.max(altW, floor) - this.pos.y) / (V * 9), -0.3, 0.35);
      const roll = clamp(wrap(bankW - bank) * 2.0, -1, 1);
      const pull = clamp((gamW - gam) * 4.0 + (1 / Math.max(Math.cos(bank), 0.35) - 1) * 0.55, -0.6, 1);
      if (this.ab && V > 250) P.abHold = 1; else if (P.abHold && V < 215) P.abHold = 0;   // reheat, but not past ~900 km/h
      this.ab = abOn && !P.abHold; this.thr = this.ab ? 1 : abOn ? 0.9 : 0.62;
      return { pitch: pull, roll, yaw: clamp(roll * 0.5, -1, 1) };
    };
    this.gear = false; S.ph = S.ph || 'go';
    if (S.k === 'level') { if (S.t > S.dur) next(); return fly(0, S.alt ?? S.alt0, S.ab ?? true); }
    if (S.k === 'turn') {
      if (S.h == null) S.h = head + S.dh;
      const herr = wrap(S.h - head), bk = S.bank ?? 1.2;
      const bankW = Math.abs(herr) > 0.3 ? Math.sign(herr) * -bk : clamp(-herr * 5, -bk, bk);
      if ((Math.abs(herr) < 0.14 && Math.abs(bank) < 0.6) || S.t > 12) next();
      return fly(bankW, S.alt ?? S.alt0, S.ab ?? true);
    }
    if (S.k === 'peak') {
      P.dbg = S.ph;
      const dx = S.x - this.pos.x, dz = S.z - this.pos.z, dist = Math.hypot(dx, dz), want = Math.atan2(-dx, -dz), herr = wrap(want - head);
      if (S.ph === 'go') {   // approach: aim at the summit, 170 m above it
        P.dist = dist; P.herr = herr;
        S.dmin = Math.min(S.dmin ?? 1e9, dist);
        const passed = S.dmin < 1300 && dist > S.dmin + 60;   // went by it off-line: commit anyway, don't circle the summit
        if ((dist < Math.max(V * 2.3, 460) && Math.abs(herr) < 1.0) || passed || S.t > 14) S.ph = 'roll';
        return fly(clamp(-herr * 2.5, -1.3, 1.3), S.h + 420);
      }
      this.ab = true; this.thr = 1;
      const pullOut = () => {   // ground ahead along the path within the turn radius (with margin)?
        const R = V * V / (9.81 * 7.0);
        for (let t = 0; t <= 7; t += 0.5) {
          const px = this.pos.x + this.vel.x * t, pz = this.pos.z + this.vel.z * t, py = this.pos.y + this.vel.y * t;
          const g = this.terrain.heightAt(px, pz); if (g != null && py - g < R * (1 - Math.cos(Math.max(-gam, 0))) + 190) return true;
        }
        return this.pos.y - (gHere ?? 0) < R * (1 - Math.cos(Math.max(-gam, 0))) + 300;
      };
      if (S.ph === 'roll') {   // half roll onto the back, nose held level
        if (Math.abs(bank) > 2.95) S.ph = 'pull';
        return { pitch: clamp(-gam * 3, -0.4, 0.4) * Math.cos(bank), roll: 1, yaw: 0 };
      }
      if (S.ph === 'pull') {   // inverted pull: the nose comes down over the top
        if (gam < -1.1) S.ph = 'upright';
        if (gam < -0.7 && pullOut()) S.ph = 'out';
        return { pitch: 1, roll: clamp(wrap(Math.PI - bank) * 2, -1, 1), yaw: 0 };
      }
      if (S.ph === 'upright') {   // roll the shortest way upright while diving
        if (pullOut()) S.ph = 'out';
        if (Math.abs(bank) < 0.25) { S.ph = S.ph === 'out' ? 'out' : 'dive'; S.td = 0; }
        return { pitch: 0, roll: bank > 0 ? -1 : 1, yaw: 0 };
      }
      if (S.ph === 'dive') {   // steep dive past the mountain
        S.td += dt; if (pullOut() || S.td > 4) S.ph = 'out';
        return { pitch: clamp((-1.1 - gam) * 4, -0.6, 1), roll: clamp(-bank * 2, -1, 1), yaw: 0 };
      }
      if (S.ph === 'out') {   // full pull out, wings level
        if (gam > 0.05) next();
        if (Math.abs(bank) > 1.5) return { pitch: 0, roll: bank > 0 ? -1 : 1, yaw: 0 };   // still on the back: roll upright first
        return { pitch: 1, roll: clamp(-bank * 2, -1, 1), yaw: 0 };
      }
    }
    next(); return this._prog(0);
  }
  _auto(dt) {
    if (this.cine.prog) return this._prog(dt);
    const C = this.cine, R = this._route();
    if (!C.leg) {
      if (C.far && C.far.state === 'go') C.leg = [C.far.x, C.far.z, C.far.alt];
      else { const w = R[C.wp % R.length]; const [x, , z] = lv95ToLocal(w[0], w[1], 0); C.leg = [x, z, w[2]]; }
    }
    const [tx, tz, talt] = C.leg, dx = tx - this.pos.x, dz = tz - this.pos.z, dist = Math.hypot(dx, dz);
    if (dist < 700) {   // waypoint reached
      C.leg = null; C.abLeg = null;
      if (C.far && C.far.state === 'go') C.far.state = 'back';
      else if (C.far && C.far.state === 'back') { C.far = null; C.wp = 0; }
      else if (++C.wp % R.length === 0) {
        C.loops++;
        // now and then a long leg to one of the big peaks further away (picked from the label data), then back
        const big = (this.peaks || []).filter((p) => p.cls === 0 && p.h > 2900 && Math.hypot(p.x - this.pos.x, p.z - this.pos.z) > 25000 && Math.hypot(p.x - this.pos.x, p.z - this.pos.z) < 110000);
        if (big.length && C.loops % 2 === 1) { const p = big[Math.floor(Math.random() * big.length)]; C.far = { state: 'go', x: p.x + 1500, z: p.z + 1500, alt: p.h + 500, name: p.name }; }
      }
      return this._auto(0);
    }
    // terrain look-ahead along the flight path: climb early for ridges (clearance 250 m), dive back down after
    const V = Math.max(this.vel.length(), 60), hx = this.vel.x / V, hz = this.vel.z / V;
    let need = talt;
    for (const d of [300, 900, 1800, 3000, 4500]) { const g = this.terrain.heightAt(this.pos.x + hx * d, this.pos.z + hz * d); if (g != null) need = Math.max(need, g + 250 + d * 0.02); }
    const gHere = this.ground ?? this.terrain.heightAt(this.pos.x, this.pos.z); if (gHere != null) need = Math.max(need, gHere + 180);
    // heading error -> bank; altitude error -> flight-path angle
    const want = Math.atan2(-dx, -dz), have = Math.atan2(-hx, -hz);
    let herr = want - have; herr = Math.atan2(Math.sin(herr), Math.cos(herr));
    const eu = _e.setFromQuaternion(this.q, 'YXZ'), bank = -eu.z;   // + = right wing down
    const bankW = clamp(-herr * 2.2, -1.15, 1.15);
    const roll = clamp((bankW - bank) * 2.0, -1, 1);
    const gam = Math.asin(clamp(this.vel.y / V, -1, 1)), gamW = clamp((need - this.pos.y) / (V * 9), -0.3, 0.35);
    const pull = clamp((gamW - gam) * 4.0 + (1 / Math.max(Math.cos(bank), 0.35) - 1) * 0.55, -0.6, 1);
    // speed and reheat: most legs in afterburner (picked per leg), always in climbs; off above ~950 km/h, lit again below ~810
    if (C.abLeg == null) C.abLeg = Math.random() < 0.7;
    const vt = C.far ? 260 : 205;
    if (this.ab && V > 264) C.abHold = 1; else if (C.abHold && V < 225) C.abHold = 0;
    this.ab = !C.abHold && (C.abLeg || gamW > 0.06 || V < vt - 30);
    this.thr = this.ab ? 1 : clamp(0.75 + (vt - V) * 0.02, 0.35, 1);
    this.gear = false;
    return { pitch: pull, roll, yaw: clamp(roll * 0.6 + Math.sin(this.simT * 0.7) * 0.3, -1, 1) };   // a little rudder with the roll (and drift), so it is seen moving
  }
  _nextShot(first, force) {
    // weights: shots that look across or down onto the landscape; the one from the ground (jet against the sky) is rare
    const C = this.cine, W = { chase: 3, high: 2.5, side: 2, orbit: 2, flyby: 2.2, cockpit: 1.4, ground: 0.4 };
    let k = force || 'chase';
    if (!force && !first) { let r = Math.random() * Object.values(W).reduce((a, b) => a + b, 0); for (const [n, w] of Object.entries(W)) { if ((r -= w) < 0) { k = n; break; } } }
    if (!force && C.shot && k === C.shot.k) k = k === 'high' ? 'side' : 'high';
    const V = Math.max(this.vel.length(), 60), f = _v.copy(this.vel).divideScalar(V);
    // the nearest big peak, to frame it behind the jet (camera on the other side of the jet)
    let pk = null, pd = 1e9; for (const p of this.peaks || []) { if (p.cls !== 0) continue; const d = Math.hypot(p.x - this.pos.x, p.z - this.pos.z); if (d < pd && d < 15000) { pd = d; pk = p; } }
    const side = new THREE.Vector3(-f.z, 0, f.x).normalize();
    let sgn = Math.random() < 0.5 ? 1 : -1;
    if (pk) { const toPk = new THREE.Vector3(pk.x - this.pos.x, 0, pk.z - this.pos.z); sgn = toPk.dot(side) > 0 ? -1 : 1; }
    const shot = { k, t: 0, dur: 6 + Math.random() * 6, sgn, side: side.clone(), a: Math.random() * Math.PI * 2 };
    if (k === 'flyby' || k === 'ground') {   // a fixed camera ahead of the jet, off to the side; held until it has passed
      const ahead = V * (k === 'flyby' ? 2.6 : 3.0), off = k === 'flyby' ? 70 : 45;
      const p = this.pos.clone().addScaledVector(f, ahead).addScaledVector(side, sgn * off);
      const g = this.terrain.heightAt(p.x, p.z);
      if (k === 'ground') p.y = (g ?? this.pos.y - 200) + 2.5; else p.y = Math.max(this.pos.y + 12 + Math.random() * 45, (g ?? -1e9) + 12);
      if (k === 'ground' && (g == null || this.pos.y - g > 350)) shot.k = 'flyby', p.y = this.pos.y + 25;
      shot.p = p; shot.dur = 7.5;
    }
    if (k === 'high') { shot.back = 38 + Math.random() * 22; shot.up = 20 + Math.random() * 16; }   // above and behind, looking down past the jet
    C.shot = shot; this.view = shot.k === 'cockpit' ? 1 : 0;
    this.camera.fov = shot.k === 'flyby' || shot.k === 'ground' ? 24 : this.fov0; this.camera.updateProjectionMatrix();
  }
  _cineCam(dt) {
    const C = this.cine, S = C.shot, cam = this.camera, q = this.q;
    S.t += dt; if (S.t > S.dur) { this._nextShot(false); return this._cineCam(0); }
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q), fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q), e = (x) => x * x * (3 - 2 * x);
    if (S.k === 'chase' || S.k === 'cockpit') { const v = this.view; this.view = S.k === 'cockpit' ? 1 : 0; this.cine = null; this._camera(dt); this.cine = C; this.view = v; }
    else if (S.k === 'flyby' || S.k === 'ground') {
      cam.position.copy(S.p); cam.up.set(0, 1, 0); cam.lookAt(this.pos);
      // tower-cam zoom: keep the jet about a third of the frame wide, whatever its distance
      const d = this.pos.distanceTo(S.p), fov = THREE.MathUtils.clamp(2 * Math.atan(26 / d) * 180 / Math.PI, 3, 50);
      S.fov = S.fov ? S.fov + (fov - S.fov) * (1 - Math.exp(-dt / 0.35)) : fov; cam.fov = S.fov; cam.updateProjectionMatrix();
      if (d > 2500) S.dur = Math.min(S.dur, S.t);   // flew away (turned): cut
      if (S.t > 1.5 && this.pos.distanceTo(S.p) > 500 && _v.copy(this.pos).sub(S.p).dot(fwd) > 0) S.dur = Math.min(S.dur, S.t + 0.6);   // passed: cut soon
    } else if (S.k === 'high') {   // above and behind the jet, a little to the side: the valley ahead below it
      const V = this.vel.length(), back = V > 20 ? _v.copy(this.vel).divideScalar(-V) : _v.copy(fwd).negate();
      const tgt = back.multiplyScalar(S.back).add(_v2.set(0, S.up, 0)).addScaledVector(S.side, S.sgn * 9);
      this.camOff.lerp(tgt, 1 - Math.exp(-dt / 0.35)); cam.position.copy(this.pos).add(this.camOff); cam.up.set(0, 1, 0);
      const hd = _v2.set(fwd.x, 0, fwd.z).normalize();   // level heading: the framing does not swing with the jet's pitch
      cam.lookAt(_v.copy(this.pos).addScaledVector(hd, 30).add(_q2v.set(0, 2, 0)));   // jet in the lower third, the valley ahead above it
    } else if (S.k === 'side') {   // tracking alongside, drifting slowly forward along the jet, a little above it
      const u = e(Math.min(1, S.t / S.dur));
      const tgt = _v2.copy(S.side).multiplyScalar(S.sgn * 38).addScaledVector(fwd, -14 + 30 * u).add(new THREE.Vector3(0, 10, 0));
      this.camOff.lerp(tgt, 1 - Math.exp(-dt / 0.25)); cam.position.copy(this.pos).add(this.camOff); cam.up.set(0, 1, 0); cam.lookAt(this.pos);
    } else if (S.k === 'orbit') {  // slow orbit round the jet
      const a = S.a + S.sgn * S.t * 0.32, r = 34;
      cam.position.set(this.pos.x + Math.cos(a) * r, this.pos.y + 11 + 4 * Math.sin(S.t * 0.4), this.pos.z + Math.sin(a) * r); cam.up.set(0, 1, 0); cam.lookAt(this.pos);
      this.camOff.copy(cam.position).sub(this.pos);
    }
    // never under the ground
    const g = this.terrain.heightAt(cam.position.x, cam.position.z); if (g != null && cam.position.y < g + 1.5) cam.position.y = g + 1.5;
    this._lowerThird();
  }
  _lowerThird() {
    const L = this.lt; if (!this.peaks) return;
    if ((this._ltT = (this._ltT || 0) + 1) % 20) return;   // a few times a second
    let best = null, bd = 1e9;
    for (const p of this.peaks) { const d = Math.hypot(p.x - this.pos.x, p.z - this.pos.z) * (p.cls === 0 ? 1 : 1.6); if (d < bd) { bd = d; best = p; } }
    const far = this.cine?.far;
    const txt = bd < 7000 && best ? best.name : far && far.state === 'go' ? `→ ${far.name}` : '';
    const sub = bd < 7000 && best ? (best.cls === 0 ? `${Math.round(best.h)} m` : best.cls === 1 ? `pass · ${Math.round(best.h)} m` : 'valley') : far ? 'long leg' : '';
    if (L.cur !== txt) { L.cur = txt; L.name.textContent = txt; L.sub.textContent = sub; L.box.style.opacity = txt ? 1 : 0; }
  }

  // ---------- UI ----------
  _makeHud() {
    const root = document.createElement('div'); root.id = 'mirHud'; root.hidden = true;
    root.innerHTML = `<div class="mh-row"><b id="mhSpd">0</b><small>km/h</small><span id="mhMach"></span></div>
      <div class="mh-row"><b id="mhAlt">0</b><small>m alt</small><span id="mhAgl"></span></div>
      <div class="mh-row"><b id="mhThr">0</b><small>% thr</small><span id="mhAb"></span><span id="mhGear"></span></div>
      <div id="mhWarn"></div>
      <div class="mh-help"><b>R faster · F slower</b> (hold; or Shift) · W/S or ↑/↓ pitch · A/D or ←/→ roll · Q/E yaw<span class="mh-ab"> · B afterburner</span> · T flaps<span class="mh-g"> · G gear</span> · X brake · V view · N paint · M sound · P pause · drag = look around, wheel = zoom, C = back behind the aircraft · K keys · Esc menu</div>`;
    const st = document.createElement('style');
    st.textContent = `body.mir-on #cmBar{display:none}#mirHud{position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:15;display:flex;gap:18px;align-items:baseline;padding:8px 16px;border-radius:10px;background:rgba(12,14,16,.55);color:#e8ece6;font:500 13px var(--code,monospace);pointer-events:none;flex-wrap:wrap;justify-content:center;max-width:92vw}
#mirHud[hidden]{display:none}#mirHud b{font-size:20px;font-weight:600;margin-right:3px}#mirHud small{opacity:.7;margin-right:6px}#mirHud span{opacity:.85;margin-left:4px}
#mhWarn{color:#ff5a4a;font-weight:700;font-size:16px;min-width:0}#mirHud .mh-help{display:none;flex-basis:100%;text-align:center;font-size:12px;opacity:.85}#mirHud.keys .mh-help{display:block}
body.shot #mirHud .mh-help{display:none}
#mirTouch{position:fixed;inset:0;z-index:14;pointer-events:none}#mirTouch[hidden]{display:none}
#mirStick{position:absolute;left:24px;bottom:90px;width:130px;height:130px;border-radius:50%;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.35);pointer-events:auto;touch-action:none}
#mirKnob{position:absolute;left:45px;top:45px;width:40px;height:40px;border-radius:50%;background:rgba(255,255,255,.55)}
#mirThr{position:absolute;right:24px;bottom:90px;width:46px;height:170px;border-radius:12px;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.35);pointer-events:auto;touch-action:none}
#mirThrK{position:absolute;left:3px;width:38px;height:18px;border-radius:6px;background:rgba(255,200,120,.8)}
#mirBtns{position:absolute;right:84px;bottom:90px;display:flex;flex-direction:column;gap:8px;pointer-events:auto}
#mirBtns button{width:56px;height:36px;border-radius:8px;border:1px solid rgba(255,255,255,.4);background:rgba(20,22,26,.6);color:#fff;font:600 12px sans-serif}`;
    document.head.appendChild(st); document.body.appendChild(root);
    const $ = (id) => root.querySelector('#' + id);
    return { root, spd: $('mhSpd'), mach: $('mhMach'), alt: $('mhAlt'), agl: $('mhAgl'), thr: $('mhThr'), ab: $('mhAb'), gear: $('mhGear'), warn: $('mhWarn'), last: '' };
  }
  _hudUpdate() {
    const h = this.hud, V = this.vel.length(), mach = V / (340 - 0.004 * Math.max(this.pos.y, 0));
    const set = (el, t) => { if (el.textContent !== t) el.textContent = t; };
    set(h.spd, String(Math.round(V * 3.6))); set(h.mach, `M ${mach.toFixed(2)}`);
    set(h.alt, String(Math.round(this.pos.y))); set(h.agl, this.ground != null ? `${Math.round(this.agl)} m AGL` : '');
    set(h.thr, String(Math.round((this.ab ? 1 : this.thr) * 100))); set(h.ab, this.ab ? 'AB' : ''); set(h.gear, (this.gear ? 'GEAR DN' : '') + (this.flaps > 0.05 ? ` FLAPS ${Math.round(this.flaps * 100)}` : '') + (this.brake > 0.3 ? ' BRAKE' : ''));
    const vs = this.vel.y, tti = vs < -1 ? this.agl / -vs : 99;
    const w = this.crash ? (this.crash.what === 'building' ? 'CRASHED (building)' : 'CRASHED') : this.stall > 0.05 ? 'STALL' : !this.wow && (this.alpha > this.AC.aStall * 0.8 || V < this.AC.vStall * 1.13) ? 'STALL WARNING' : tti < 6 && this.agl < 600 && this.gearT < 0.9 ? 'PULL UP' : '';
    const blink = w && (performance.now() % 600 < 380) ? w : (w.startsWith('CRASH') ? w : '');
    set(h.warn, blink);
  }
  _makeLowerThird() {
    const root = document.createElement('div'); root.id = 'mirLt'; root.hidden = true;
    root.innerHTML = '<div class="lt-box"><div class="lt-name"></div><div class="lt-sub"></div></div><div class="lt-hint">CINEMA · Mirage IIIRS R-2110 · press any key or click to take the controls</div>';
    const st = document.createElement('style');
    st.textContent = `#mirLt{position:fixed;inset:0;z-index:15;pointer-events:none}#mirLt[hidden]{display:none}
#mirLt .lt-box{position:absolute;left:28px;bottom:42px;padding:8px 16px 9px 14px;border-left:3px solid #e8c27a;background:linear-gradient(90deg,rgba(10,12,14,.62),rgba(10,12,14,0));color:#fff;transition:opacity .8s}
#mirLt .lt-name{font:600 22px var(--serif,Georgia,serif);letter-spacing:.01em;text-shadow:0 1px 3px rgba(0,0,0,.5)}
#mirLt .lt-sub{font:500 11.5px var(--code,monospace);opacity:.8;margin-top:2px;text-transform:uppercase;letter-spacing:.08em}
#mirLt .lt-hint{position:absolute;left:50%;top:14px;transform:translateX(-50%);font:500 11.5px var(--code,monospace);color:#fff;background:rgba(10,12,14,.5);padding:5px 12px;border-radius:7px;transition:opacity 1.2s}
body.shot #mirLt .lt-hint{display:none}`;
    document.head.appendChild(st); document.body.appendChild(root);
    const q = (c) => root.querySelector(c);
    return { root, box: q('.lt-box'), name: q('.lt-name'), sub: q('.lt-sub'), hint: q('.lt-hint'), cur: null };
  }
  _touchUi(on) {
    const coarse = matchMedia('(pointer: coarse)').matches;
    if (!this.touchEl && coarse) {
      const el = document.createElement('div'); el.id = 'mirTouch';
      el.innerHTML = '<div id="mirStick"><div id="mirKnob"></div></div><div id="mirThr"><div id="mirThrK"></div></div><div id="mirBtns"><button data-k="b" class="mh-ab">AB</button><button data-k="g">GEAR</button><button data-k="v">VIEW</button><button data-k="esc">MENU</button></div>';
      document.body.appendChild(el); this.touchEl = el; this.touch = { x: 0, y: 0, on: false };
      const stick = el.querySelector('#mirStick'), knob = el.querySelector('#mirKnob'), thr = el.querySelector('#mirThr'), thk = el.querySelector('#mirThrK');
      const mv = (e) => { const r = stick.getBoundingClientRect(); const x = clamp((e.clientX - r.left - r.width / 2) / (r.width / 2), -1, 1), y = clamp((e.clientY - r.top - r.height / 2) / (r.height / 2), -1, 1);
        this.touch.x = x; this.touch.y = y; this.touch.on = true; knob.style.left = 45 + x * 45 + 'px'; knob.style.top = 45 + y * 45 + 'px'; };
      stick.addEventListener('pointerdown', (e) => { stick.setPointerCapture(e.pointerId); mv(e); });
      stick.addEventListener('pointermove', (e) => { if (this.touch.on) mv(e); });
      const up = () => { this.touch.on = false; this.touch.x = this.touch.y = 0; knob.style.left = knob.style.top = '45px'; };
      stick.addEventListener('pointerup', up); stick.addEventListener('pointercancel', up); stick.addEventListener('lostpointercapture', up);
      const tv = (e) => { const r = thr.getBoundingClientRect(); this.thr = clamp(1 - (e.clientY - r.top) / r.height, 0, 1); thk.style.top = (1 - this.thr) * (r.height - 20) + 'px'; };
      thr.addEventListener('pointerdown', (e) => { thr.setPointerCapture(e.pointerId); tv(e); }); thr.addEventListener('pointermove', (e) => { if (e.buttons) tv(e); });
      el.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => this._key(b.dataset.k)));
      this._thk = () => { const r = thr.getBoundingClientRect(); thk.style.top = (1 - this.thr) * (r.height - 20) + 'px'; };
    }
    if (this.touchEl) { this.touchEl.hidden = !on; if (on && this._thk) this._thk(); }
  }
  _key(k) {
    if (k === 'esc') return window.__pause?.();
    if (k === 'b' && this.AC.Tab) this.ab = !this.ab;
    if (k === 't' && this.AC.dCL) this.flapSet = ((this.flapSet || 0) + 0.5) % 1.5;
    if (k === 'n') this.nextPaint?.();
    if (k === 'k') this.hud.root.classList.toggle('keys');
    if (k === 'm') this.snd?.toggleMute();
    else if (k === 'g') this.gear = !this.gear;
    else if (k === 'v') this.view = 1 - this.view;
    else if (k === 'p') this.paused = !this.paused;
  }
  _lookReset() { const L = this.look; if (this.show) return; const n = Math.round(L.yaw / (2 * Math.PI)) * 2 * Math.PI; L.yaw -= n; L.act = false; L.drag = false; }   // eases back in _camera
  _bind() {
    const hold = holdKeys(this.keys);
    const own = new Set(['x', 'w', 'a', 's', 'd', 'q', 'e', 'r', 'f', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift', 'control', '+', '=', '-', ' ']);
    const steer = new Set(['c', 'w', 'a', 's', 'd', 'q', 'e', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright']);   // these end the free look
    addEventListener('keydown', (e) => {
      if (!this.on || this.show || this.menu || e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      if (this.cine && e.key !== 'Escape') { this.setCinema(false); }   // [cinema] any key: the player takes over here
      const k = e.key.toLowerCase();
      if (k === 'b' || k === 'g' || k === 'v' || k === 'p' || k === 'm' || k === 't' || k === 'n' || k === 'k') { if (!e.repeat) this._key(k); e.preventDefault(); return; }
      if (own.has(k)) { hold(e); if (k.startsWith('arrow') || k === ' ') e.preventDefault(); }
      if (steer.has(k) && !this.look.drag) this._lookReset();
    });

    addEventListener('blur', () => { P.clear(); L.drag = false; });
    // free look: hold the left mouse button (or drag a finger on the map) and move to turn the camera round the jet; the view
    // stays where it was left until a flight key is pressed (the mouse no longer steers)
    const c = this.canvas, L = this.look;
    const P = new Map(), gap = () => { const [a, b] = [...P.values()]; return Math.hypot(a.x - b.x, a.y - b.y); }, zoom = (f) => { this.zoomT = clamp(this.zoomT * f, 0.42, 9); };
    c.addEventListener('pointerdown', (e) => { if (this.cine) { this.setCinema(false); return; }   // [cinema] click / touch takes over
      if (!this.on || this.menu || e.button !== 0) return; P.set(e.pointerId, { x: e.clientX, y: e.clientY }); L.drag = L.act = true; L.w = 0; L.yT = L.yaw; L.pT = L.pitch; L.lx = e.clientX; L.ly = e.clientY; L.gap = P.size === 2 ? gap() : 0; c.setPointerCapture(e.pointerId); });
    c.addEventListener('pointermove', (e) => { const p = P.get(e.pointerId); if (!this.on || !L.drag || !p) return; if (e.pointerType === 'mouse' && !(e.buttons & 1)) { end(e); return; } p.x = e.clientX; p.y = e.clientY;
      if (P.size > 1) { const g = gap(); if (L.gap > 0 && g > 0) zoom(L.gap / g); L.gap = g; return; }   // two fingers: zoom
      L.yT -= (e.clientX - L.lx) * 0.0046; L.pT += (e.clientY - L.ly) * 0.0036; L.lx = e.clientX; L.ly = e.clientY; });
    const end = (e) => { P.delete(e.pointerId); if (!P.size) L.drag = false; else { const [p] = P.values(); L.lx = p.x; L.ly = p.y; } }; c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end); c.addEventListener('lostpointercapture', end);
    c.addEventListener('wheel', (e) => { if (!this.on || this.menu) return; zoom(Math.exp(clamp(e.deltaY * (e.deltaMode ? 30 : 1), -240, 240) * 0.0012)); e.preventDefault(); }, { passive: false });
  }
}
