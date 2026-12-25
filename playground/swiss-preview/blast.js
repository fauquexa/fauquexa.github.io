// Crash explosion: flash, fireball that cools into smoke, burning pieces with smoke trails, sparks, a dust ring along the ground
// and a bang. Everything moves by formula in the vertex shader (nothing is computed per frame on the CPU but the clock), three
// draw calls while it burns, none otherwise.
import * as THREE from 'three';
import { U } from './shaders.js?v=c1226y';

const G = 9.81, rnd = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
let NOISE = null;
function noise() {   // tiling cloud noise, two independent channels
  if (NOISE) return NOISE; const N = 128, d = new Uint8Array(N * N * 4), ch = [0, 1].map(() => { const o = new Float32Array(N * N); let a = 0.5; for (let f = 4; f <= 64; f *= 2, a *= 0.55) { const g = Float32Array.from({ length: f * f }, Math.random); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / N * f, v = y / N * f, i = u | 0, j = v | 0; let s = u - i, t = v - j; s = s * s * (3 - 2 * s); t = t * t * (3 - 2 * t); const q = (m, n) => g[(n % f) * f + (m % f)]; o[y * N + x] += a * ((q(i, j) * (1 - s) + q(i + 1, j) * s) * (1 - t) + (q(i, j + 1) * (1 - s) + q(i + 1, j + 1) * s) * t); } } return o; });
  for (let i = 0; i < N * N; i++) { d[i * 4] = Math.min(255, ch[0][i] * 235); d[i * 4 + 1] = Math.min(255, ch[1][i] * 235); d[i * 4 + 3] = 255; }
  NOISE = new THREE.DataTexture(d, N, N); NOISE.wrapS = NOISE.wrapT = THREE.RepeatWrapping; NOISE.minFilter = THREE.LinearMipmapLinearFilter; NOISE.magFilter = THREE.LinearFilter; NOISE.generateMipmaps = true; NOISE.needsUpdate = true; return NOISE;
}
const PUFF_V = /* glsl */`
attribute vec4 aO, aV, aS, aK; uniform float uT; uniform vec3 uG; varying vec2 vP; varying vec4 vA; varying float vH; varying vec3 vR, vU;
void main() {
  float t = uT - aO.w, k = clamp(t / aS.z, 0.0, 1.0); vP = position.xy; vA = vec4(k, aS.w, aK.x, aK.z); vH = 0.0; vR = vec3(1.0, 0.0, 0.0); vU = vec3(0.0, 1.0, 0.0);
  if (t <= 0.0 || k >= 1.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
  float f = (1.0 - exp(-aV.w * t)) / aV.w; vec3 c = aO.xyz + aV.xyz * f + vec3(1.2, 0.0, 0.7) * t * t * 0.16 * step(0.5, aK.y);
  c.y += aK.y * (t - (1.0 - exp(-1.1 * t)) / 1.1);
  float r = mix(aS.x, aS.y, 1.0 - 0.75 * exp(-5.5 * t) - 0.25 * exp(-2.5 * k)), a = aS.w * 6.283 + t * (fract(aS.w * 7.3) - 0.5) * 0.7, s = sin(a), q = cos(a); vec2 p = mat2(q, s, -s, q) * position.xy;
  vR = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]); vU = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 w = c + (vR * p.x + vU * p.y) * r; vec3 e = vR * q + vU * s; vU = vU * q - vR * s; vR = e;
  vH = (w.y - uG.x - uG.y * w.x - uG.z * w.z) / (0.4 * r + 0.3); vA.w = aK.z; gl_Position = projectionMatrix * modelViewMatrix * vec4(w, 1.0); if (aK.z > 1.5) gl_Position.z = -0.98 * gl_Position.w;   /* the flash lights up everything, no edge where it meets the ground */
}`;
const PUFF_F = /* glsl */`
uniform sampler2D uN; uniform vec3 uSunDir; uniform float uT; uniform vec3 uG; varying vec2 vP; varying vec4 vA; varying float vH; varying vec3 vR, vU;
void main() {
  float d = length(vP), k = vA.x; if (vA.w > 1.5) { float g = max(0.0, 1.0 - d); gl_FragColor = vec4(vec3(1.0, 0.68, 0.42) * g * g * g * (1.0 - k) * (1.0 - k), 0.0); }
  else { vec2 n = texture2D(uN, vP * 0.17 + vA.y * vec2(3.7, 9.1) + vec2(0.0, -uT * 0.03)).rg, m = texture2D(uN, vP * 0.48 + vA.y * vec2(8.3, 1.9) - vec2(0.0, uT * 0.07)).gr;
  vec2 o = texture2D(uN, vP * 1.15 + (n - 0.5) * 0.5 + vA.y * vec2(5.1, 2.7) - vec2(0.0, uT * 0.11)).rg; float b = clamp((n.x * 0.45 + m.x * 0.33 + o.x * 0.22 - 0.5) * 3.4 + 0.5, 0.0, 1.0), e = 0.80 - d + (b - 0.5) * 0.62, a = smoothstep(0.0, 0.26, e) * smoothstep(1.0, 0.86, d);
  float z = sqrt(max(0.0, 1.0 - d * d)); vec3 V = normalize(cross(vR, vU)), N = normalize(vR * (vP.x + (n.y + o.y - 1.0) * 1.3) + vU * (vP.y + (m.y + o.x - 1.0) * 1.3) + V * (z + 0.25));
  float l = 0.5 + 0.5 * dot(N, uSunDir), day = clamp(uSunDir.y * 4.0 + 0.25, 0.06, 1.0);
  vec3 sm = mix(vec3(0.036, 0.033, 0.031), vec3(0.24, 0.17, 0.11), vA.w) * (0.28 + 2.3 * l * l * l) * day * (0.6 + 0.8 * b);
  float h = vA.z * (1.0 - smoothstep(0.0, 0.55, k)) * (0.12 + 0.98 * b) * (0.72 + 0.34 * z) + vA.z * 0.75 * exp(-uT * 7.0) * z;   /* heat: yellow, orange, dark red, then soot; the noise leaves dark veins */
  vec3 fire = mix(vec3(0.0), vec3(0.16, 0.014, 0.002), smoothstep(0.06, 0.24, h)); fire = mix(fire, vec3(0.78, 0.125, 0.010), smoothstep(0.20, 0.48, h)); fire = mix(fire, vec3(1.05, 0.40, 0.045), smoothstep(0.45, 0.80, h)); fire = mix(fire, vec3(1.35, 0.92, 0.30), smoothstep(0.85, 1.35, h));
  a *= (1.0 - smoothstep(0.45, 1.0, k)) * mix(0.92, 0.5, vA.w) * smoothstep(0.0, 0.03, k) * smoothstep(0.0, 1.0, vH);   /* soft where it meets the ground */
  gl_FragColor = vec4(sm + fire, a); }
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  if (vA.w < 1.5) gl_FragColor.rgb *= gl_FragColor.a;   /* after the tone curve, or thin smoke turns yellow */
}`;
const BIT_V = /* glsl */`
attribute vec4 aV, aS; attribute vec3 aAx; uniform float uT; uniform float uSpark; varying float vK, vL; uniform vec3 uSunDir;
void main() {
  float t = min(uT, aV.w), k = uT / aS.w; vK = k; vL = uSpark > 0.5 ? aS.z : 1.0; vec3 c = aV.xyz * t - vec3(0.0, 4.905 * t * t, 0.0), p = position;
  if (uT <= 0.0 || k >= 1.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
  if (uSpark > 0.5) { vec3 v = aV.xyz - vec3(0.0, 9.81 * t, 0.0), f = normalize(v), e = (modelViewMatrix * vec4(c, 1.0)).xyz, s = normalize(cross(mat3(modelViewMatrix) * f, e)); vec4 q = vec4(e + mat3(modelViewMatrix) * f * p.y * aS.y * step(uT, aV.w) + s * p.x * aS.x * clamp(-e.z / 70.0, 0.0, 1.0), 1.0); gl_Position = projectionMatrix * q; return; }
  float a = t * aS.z, s = sin(a), q = cos(a); vec3 x = normalize(aAx); mat3 R = mat3(q) + (1.0 - q) * outerProduct(x, x) + s * mat3(0.0, x.z, -x.y, -x.z, 0.0, x.x, x.y, -x.x, 0.0);
  vL = 0.35 + 0.65 * max(0.0, dot(R * normal, uSunDir)); gl_Position = projectionMatrix * modelViewMatrix * vec4(c + R * (p * vec3(aS.x, 0.12 * aS.x, aS.y)), 1.0);
}`;
const GND_V = /* glsl */`varying vec2 vQ; uniform float uS; void main() { vQ = position.xz / uS; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const GND_F = /* glsl */`
uniform sampler2D uN; uniform float uT; uniform vec3 uSunDir; varying vec2 vQ;
void main() {   /* burnt earth and the light of the fire on the ground */
  float d = length(vQ), a = atan(vQ.y, vQ.x); vec2 n = texture2D(uN, vQ * 0.045).rg, m = texture2D(uN, vQ * 0.19).rg; float ray = texture2D(uN, vec2(a * 0.95493, 0.37)).r;
  float sc = (1.0 - smoothstep(0.45, 1.0, d / (20.0 + 44.0 * (ray - 0.5) + 22.0 * (n.x - 0.5)))) * (0.70 + 0.5 * (m.x - 0.3)) * smoothstep(0.05, 0.5, uT) * (1.0 - smoothstep(17.0, 20.0, uT));
  float fl = (0.3 * exp(-uT * 5.0) + 0.7 * exp(-uT * 0.55) * (0.85 + 0.15 * sin(uT * 23.0) * sin(uT * 37.0))) * smoothstep(0.0, 0.04, uT), g = fl / (1.0 + d * d * 0.012) * (1.0 - smoothstep(30.0, 58.0, d));
  float em = smoothstep(0.62, 0.78, m.y) * (1.0 - smoothstep(8.0, 19.0, d)) * exp(-uT * 0.22) * smoothstep(0.3, 0.8, uT);
  gl_FragColor = vec4(vec3(0.21, 0.048, 0.006) * g * (0.6 + 0.8 * m.x) + vec3(0.9, 0.2, 0.02) * em, 0.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  float b = clamp(sc, 0.0, 0.88); gl_FragColor = vec4(gl_FragColor.rgb + vec3(0.075, 0.066, 0.058) * b, b);
}`;
const BIT_F = /* glsl */`
uniform float uSpark; varying float vK, vL;
void main() {
  float h = 1.0 - smoothstep(0.0, 0.55, vK); vec4 c = uSpark > 0.5 ? vec4(vec3(3.0, 1.3, 0.3) * (1.0 - vK) * (1.0 - vK) * vL, 0.0) : vec4(vec3(0.05, 0.048, 0.046) * vL + vec3(0.75, 0.12, 0.012) * h * h * smoothstep(0.0, 0.06, vK), 1.0);
  gl_FragColor = c;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const inst = (geo, o) => { const g = new THREE.InstancedBufferGeometry(); g.index = geo.index; for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); for (const [k, [a, n]] of Object.entries(o)) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(a), n)); g.instanceCount = Object.values(o)[0][0].length / Object.values(o)[0][1]; return g; };

/** The bang itself, into any audio context (the film tool renders it offline). s = size 0.6-2 */
export function boom(c, out, t = c.currentTime, s = 1) {
  const N = c.sampleRate * 5 | 0, b = c.createBuffer(2, N, c.sampleRate);
  for (let h = 0; h < 2; h++) { const d = b.getChannelData(h); let l = 0, cr = 0; for (let i = 0; i < N; i++) { const x = i / c.sampleRate, w = Math.random() * 2 - 1; l = (l + 0.03 * w) / 1.03; if (Math.random() < 0.0009 * Math.exp(-x * 0.7)) cr = rnd(0.25, 0.8); cr *= 0.994; d[i] = w * Math.exp(-x * 26) * 0.95 + l * 7 * (Math.exp(-x * 1.5) + 0.7 * Math.exp(-((x - 0.42) ** 2) * 28)) + w * cr * 0.22 * Math.min(1, x * 5); } }
  const n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), o = c.createOscillator(), og = c.createGain(), sh = c.createWaveShaper(), cv = new Float32Array(257); for (let i = 0; i < 257; i++) cv[i] = Math.tanh((i / 128 - 1) * 2.2);
  n.buffer = b; sh.curve = cv; f.type = 'lowpass'; f.frequency.setValueAtTime(9000, t); f.frequency.exponentialRampToValueAtTime(1500, t + 0.35); f.frequency.exponentialRampToValueAtTime(420, t + 3.5);
  g.gain.setValueAtTime(0.85, t); g.gain.linearRampToValueAtTime(0, t + 4.9); o.frequency.setValueAtTime(95 / Math.sqrt(s), t); o.frequency.exponentialRampToValueAtTime(26, t + 0.9); og.gain.setValueAtTime(0.9, t); og.gain.exponentialRampToValueAtTime(0.001, t + 1.5);
  n.connect(f).connect(sh); o.connect(og).connect(sh); sh.connect(g).connect(out); n.start(t); o.start(t); o.stop(t + 1.6); n.onended = () => g.disconnect();
}

export class Blast {
  constructor(scene) { this.scene = scene; this.t = -1; this.g = new THREE.Group(); this.g.visible = false; scene.add(this.g); this.uT = { value: -1 };
    const uni = { uT: this.uT, uSunDir: U.uSunDir }, PM = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide }, box = this.box = new THREE.BoxGeometry(1, 1, 1), quad = this.quad = new THREE.PlaneGeometry(2, 2), z4 = [[0, 0, 0, 1], 4], z3 = [[0, 1, 0], 3];
    const mk = (geo, vs, fs, u, o, ro) => { const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: { ...uni, ...u }, vertexShader: vs, fragmentShader: fs, ...o })); m.frustumCulled = false; m.renderOrder = ro; this.g.add(m); return m; };   // there from the start, so that the shaders are ready before the first crash
    this.m = [mk(inst(box, { aV: z4, aS: z4, aAx: z3 }), BIT_V, BIT_F, { uSpark: { value: 0 } }, {}, 3), mk(inst(quad, { aO: z4, aV: z4, aS: z4, aK: z4 }), PUFF_V, PUFF_F, { uN: { value: noise() }, uG: this.uG = { value: new THREE.Vector3(-1e4, 0, 0) } }, PM, 4), mk(inst(quad, { aV: z4, aS: z4, aAx: z3 }), BIT_V, BIT_F, { uSpark: { value: 1 } }, PM, 5), mk(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(9), 3)), GND_V, GND_F, { uN: { value: noise() }, uS: this.uS = { value: 1 } }, { ...PM, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }, 2)];
  }
  get busy() { return this.t >= 0; }
  /** at: where; vel: velocity at impact; s: size (1 = fighter or business jet); ground(x, z): height or null; eye: camera position */
  start(at, vel, s, ground, eye) {
    this.stop(); const h0 = ground(at.x, at.z), y0 = h0 == null || h0 < at.y - 25 ? -6 : h0 - at.y, d = 6, gh = (x, z) => { const h = ground(at.x + x, at.z + z); return h == null ? y0 : h - at.y; }, sx = y0 > -6 ? (gh(d, 0) - gh(-d, 0)) / (2 * d) : 0, sz = y0 > -6 ? (gh(0, d) - gh(0, -d)) / (2 * d) : 0, fl = (x, z) => y0 + sx * x + sz * z;
    const P = [], fw = new THREE.Vector3(vel.x, 0, vel.z), sp = fw.length(); fw.multiplyScalar(sp > 1 ? Math.min(sp, 90) / sp * 0.32 : 0); const up = new THREE.Vector3(-sx, 1, -sz).normalize();
    const add = (o, b, v, dr, r0, r1, life, heat, rise, tone) => P.push({ o, b, v, dr, r0, r1, life, heat, rise, tone });
    const dir = (lo = 0) => { const a = rnd(6.283), y = rnd(lo, 1), r = Math.sqrt(1 - y * y); return new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r); };
    add([0, 3 * s, 0], 0, new THREE.Vector3(0, 1, 0), 1, 34 * s, 62 * s, 0.38, 0, 0, 2);   // flash
    for (let i = 0; i < 74; i++) { const u = dir(0.02), v = u.multiplyScalar(rnd(16, 78) * s).add(fw); add([0, 1.5 * s, 0], rnd(0, 0.07), v, 2.9, 2.5 * s, rnd(5, 10) * s, rnd(2, 5), rnd(0.9, 1.5), rnd(3.5, 7), 0); }                 // fireball
    for (let i = 0; i < 30; i++) { const u = dir(0.3), v = u.multiplyScalar(rnd(10, 52) * s).add(fw); add([rnd(-4, 4) * s, 2 * s, rnd(-4, 4) * s], rnd(0.32, 0.6), v, 2.3, 2 * s, rnd(6, 11) * s, rnd(2.6, 5.4), rnd(0.9, 1.4), rnd(5, 9), 0); }   // second burst: the fuel
    for (let i = 0; i < 22; i++) add([rnd(-7, 7) * s, rnd(1, 4) * s, rnd(-7, 7) * s], rnd(0.5, 3.4), dir(0.5).multiplyScalar(rnd(3, 9) * s), 1.2, 3 * s, rnd(9, 16) * s, rnd(4.5, 7), rnd(0.2, 0.7), rnd(6, 11), 0);                         // column of smoke
    if (y0 > -6) for (let i = 0; i < 34; i++) { const a = (i + rnd()) / 34 * 6.283, w = rnd(38, 62) * s, v = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)); v.y = sx * v.x + sz * v.z + 0.05; add([0, y0 + 1, 0], 0.03, v.multiplyScalar(w), 2.1, 1.5 * s, rnd(5, 8) * s, rnd(2.6, 5.5), 0, 0.8, 1); }   // dust ring
    if (y0 > -6) for (let i = 0; i < 130; i++) { const a = rnd(6.283), q = Math.sqrt(rnd()) * 14 * s, x = Math.cos(a) * q, w = Math.sin(a) * q, k = 1.25 - q / (26 * s); add([x, fl(x, w) + 0.5 * s, w], rnd(0.35, 10), new THREE.Vector3(rnd(-1, 1), rnd(1, 3), rnd(-1, 1)), 1, 1.4 * s * k, rnd(2.6, 4.8) * s * k, rnd(0.9, 2), rnd(0.8, 1.25), rnd(3, 5.5), 0); }   // burning fuel on the ground: low flames, wide and ragged
    if (y0 > -6) for (let i = 0; i < 46; i++) { const b = 2.6 + i * 0.27, k = 1 - i / 95; add([rnd(-6, 6) * s, fl(0, 0) + 2 * s, rnd(-6, 6) * s], b, new THREE.Vector3(rnd(-2, 2), rnd(3, 6), rnd(-2, 2)), 1, 2.4 * s * k, rnd(6.5, 10) * s * k, rnd(4.5, 6.5), rnd(0.1, 0.45), rnd(6, 9), 0); }   // the column goes on as long as the ground burns
    const V = [], S = [], X = []; for (let i = 0; i < 44; i++) {
      const v = dir(0.15).multiplyScalar(rnd(14, 44) * Math.sqrt(s)).add(fw), big = i < 11; let t = 0.2; while (t < 7 && v.y * t - G / 2 * t * t > fl(v.x * t, v.z * t)) t += 0.05; V.push(v.x, v.y, v.z, t); S.push(rnd(0.3, big ? 1.5 : 0.7) * s, rnd(0.4, big ? 2.6 : 1) * s, rnd(4, 15), 9); X.push(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1) || 1);
      if (i < 8) for (let q = 0.1; q < Math.min(t, 2.4); q += 0.016 + 0.006 * q) add([v.x * q, v.y * q - G / 2 * q * q, v.z * q], q + rnd(0.02), new THREE.Vector3(rnd(-1, 1), rnd(1), rnd(-1, 1)), 1, (0.95 - 0.2 * q) * s, rnd(1.3, 2) * s, rnd(0.5, 1.5), 1.2 - q * 0.42, 1.2, 0);                       // burning pieces trail smoke
    }
    const kV = [], kS = [], kX = []; for (let i = 0; i < 90; i++) { const v = dir(0.05).multiplyScalar(rnd(30, 95) * Math.sqrt(s)).add(fw); let t = 0.1; while (t < 4 && v.y * t - G / 2 * t * t > fl(v.x * t, v.z * t)) t += 0.05; kV.push(v.x, v.y, v.z, t); { const q = Math.random() ** 2; kS.push((0.03 + 0.09 * q) * s, (0.25 + 2.3 * q) * s, 0.25 + q, rnd(0.4, 2.2)); }; kX.push(0, 1, 0); }
    const e = new THREE.Vector3().subVectors(eye, at); if (e.lengthSq() < 1) e.set(0, 1, 0); e.normalize(); const z = (p) => (p.o[0] + p.v.x / p.dr) * e.x + (p.o[1] + p.v.y / p.dr) * e.y + (p.o[2] + p.v.z / p.dr) * e.z; P.sort((a, b) => z(a) - z(b));   // far ones first, as seen when it starts
    for (const p of P) { const q = p.o[0] + p.v.x / p.dr, w = p.o[2] + p.v.z / p.dr, lift = fl(q, w) + p.r1 * (p.tone === 2 ? -9 : p.tone ? 0.35 : 0.5) - (p.o[1] + p.v.y / p.dr); if (lift > 0) p.v.y += lift * p.dr; }   // no puff ends up buried
    const f4 = (f) => [P.flatMap(f), 4], put = (n, g) => { this.m[n].geometry.dispose(); this.m[n].geometry = g; };
    put(0, inst(this.box, { aV: [V, 4], aS: [S, 4], aAx: [X, 3] })); put(2, inst(this.quad, { aV: [kV, 4], aS: [kS, 4], aAx: [kX, 3] }));
    put(1, inst(this.quad, { aO: f4((p) => [...p.o, p.b]), aV: f4((p) => [p.v.x, p.v.y, p.v.z, p.dr]), aS: f4((p) => [p.r0, p.r1, p.life, Math.random()]), aK: f4((p) => [p.heat, p.rise, p.tone, 0]) }));
    if (y0 > -6) { const R = 58 * s, M = 28, a = new Float32Array((M + 1) ** 2 * 3), ix = []; for (let j = 0, k = 0; j <= M; j++) for (let i = 0; i <= M; i++, k += 3) { const f = (u) => Math.sign(u) * Math.abs(u) ** 1.5 * R, x = f(i / M * 2 - 1), z = f(j / M * 2 - 1); a[k] = x; a[k + 1] = gh(x, z) + 0.15; a[k + 2] = z; if (i < M && j < M) { const q = j * (M + 1) + i; ix.push(q, q + M + 1, q + 1, q + 1, q + M + 1, q + M + 2); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.setIndex(ix); put(3, g); } this.m[3].visible = y0 > -6; this.uS.value = s; this.uG.value.set(y0 > -6 ? y0 : -1e4, sx, sz);
    this.t = 0; this.uT.value = 0; this.s = s; this.g.position.copy(at); this.g.visible = true;
  }
  update(dt) { if (this.t < 0) return; this.t += dt; this.uT.value = this.t; if (this.t > 20) this.stop(); }
  /** camera shake now, metres at 80 m distance */
  shake() { const t = this.t; return t < 0 ? 0 : this.s * (1.5 * Math.exp(-t * 3.2) + (t > 0.36 ? 0.8 * Math.exp(-(t - 0.36) * 3) : 0)); }
  stop() { this.t = -1; this.uT.value = -1; this.g.visible = false; }
  dispose() { this.stop(); this.scene.remove(this.g); for (const m of this.m) { m.geometry.dispose(); m.material.dispose(); } }
}
