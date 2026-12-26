// Water around a boat: spray and foam wake, computed relative to the boat (exact far from the origin), and a lake surface for the hangar viewer.
// Everything is soft: puffs are torn by noise, fade at the water line and close to the camera, and are lit by the map's sun and sky.
import * as THREE from 'three';
import { COMMON } from './acmat.js?v=c1227f';

const NP = 3000, NW = 110, NC = 13, _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _m = new THREE.Matrix4();
const HEAD = /* glsl */`
#ifdef JETP
uniform mat4 uJetP;
#endif
varying vec3 vW, vR, vN, vO; varying vec2 vUv; varying vec4 vC;
void put(vec4 eye) {
  vR = eye.xyz * mat3(viewMatrix); eye.xyz -= viewMatrix[1].xyz * dot(vR.xz, vR.xz) * (1.0 / 12742000.0); vW = vR + cameraPosition;
#ifdef JETP
  gl_Position = uJetP * eye;
#else
  gl_Position = projectionMatrix * eye;
#endif
}`;
// one puff: iP = place (metres from the boat) and size, iV = speed and age 0..1, iS = seed, strength, height above the water, kind
const PUFF_V = HEAD + /* glsl */`
attribute vec4 iP, iV, iS;
varying vec4 vS;
void main() {
  vec4 eye = modelViewMatrix * vec4(iP.xyz, 1.0); vec3 vel = mat3(modelViewMatrix) * iV.xyz; float sp = length(vel.xy); vec2 a = sp > 0.01 ? vel.xy / sp : vec2(1.0, 0.0), b = vec2(-a.y, a.x);
  float st = 1.0 + min(length(iV.xyz) * 0.055, 1.3) * (1.0 - iS.w * 0.6); eye.xy += (a * position.x * st + b * position.y) * iP.w;
  vUv = position.xy; vS = vec4(iS.xyz, iV.w); vN = vec3(0.0, 1.0, 0.0); vO = vec3(iS.w, position.y * iP.w, iP.w); vC = vec4(1.0); put(eye);
}`;
const PUFF_F = /* glsl */`
${COMMON}
varying vec4 vS;
void main() {
  float r = length(vUv); if (r > 1.0) discard; float age = vS.w, kind = vO.x; vec2 s = vec2(vS.x * 37.0, vS.x * 91.0); vec2 q = vUv * mix(2.6, 1.7, kind) + s;
  float n = nse(q) * 0.52 + nse(q * 2.3 + 7.0) * 0.28 + nse(q * 5.6 + 3.0) * 0.20, fine = nse(q * 13.0 + 1.0) * 0.6 + nse(q * 27.0) * 0.4;
  float body = 1.0 - smoothstep(0.10, 1.0, r), a = smoothstep(0.30 + 0.34 * age, 0.95, n * 0.75 + body * 0.62) * body; a *= mix(0.55 + 0.9 * smoothstep(0.35, 0.75, fine), 1.0, max(kind, smoothstep(0.1, 0.5, vO.z)));
  float h = vS.z + (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).y * vO.y; a *= smoothstep(-0.02, 0.10 + 0.25 * vO.z, h); a *= vS.y * smoothstep(0.0, 0.07, age) * pow(1.0 - age, 1.3) * smoothstep(0.6, 3.0, length(vR)); if (a < 0.003) discard;
  // thin water dust: forward scattering towards the sun, sky light from above, a little shade at the underside
  vec3 V = normalize(vR); float mu = dot(V, uSunDir), ph = 0.55 + 1.5 * pow(max(mu, 0.0), 6.0) + 0.22 * max(-mu, 0.0), up = 0.72 + 0.28 * vUv.y;
  vec3 col = vec3(0.90, 0.93, 0.95) * (uSunCol * LSUN * 0.62 * ph * uJetSh * up + (uAmbient * LSKY + mix(uHorizon, uZenith, 0.6) * 0.25) * 0.75 * up);
  gl_FragColor = vec4(aerial(col, vW, uCamPos), clamp(a, 0.0, 0.9));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
// the wake lies on the water: vC = across (-1..1), half width, age 0..1, strength; vUv = metres across and along the track
const WAKE_V = HEAD + /* glsl */`
attribute vec4 color;
void main() { vN = vec3(0.0, 1.0, 0.0); vUv = uv; vC = color; vO = position; put(modelViewMatrix * vec4(position, 1.0)); }`;
const WAKE_F = /* glsl */`
uniform float uLift, uHead, uAft;
${COMMON}
void main() {
  float x = vC.x, hw = vC.y, age = vC.z, m = x * hw; vec2 q = vUv; float fw = length(fwidth(q));
  vec2 w = q + 0.35 * vec2(nse(q * 0.9) - 0.5, nse(q * 0.9 + 9.0) - 0.5); float k1 = 1.0 - smoothstep(0.25, 1.2, fw), k2 = 1.0 - smoothstep(0.06, 0.3, fw), k3 = 1.0 - smoothstep(0.015, 0.08, fw);
  float cell = 1.0 - abs(2.0 * nse(w * 1.7) - 1.0), n = 0.5 + (nse(w * vec2(1.1, 0.7)) - 0.5) * 0.9 * k1 + (cell - 0.6) * 0.45 * k1 + (nse(w * 5.3) - 0.5) * 0.55 * k2 + (nse(w * 15.0) - 0.5) * 0.35 * k3;
  float mid = exp(-pow((m + (nse(vec2(q.y * 0.35, 2.0)) - 0.5) * 0.5) / ((0.30 + 1.5 * age) * (0.65 + 0.8 * nse(vec2(q.y * 0.55, 7.0)))), 2.0)), tr = 0.0, foil = 0.0; for (int i = 0; i < 3; i++) { float t = abs(abs(m) - (0.71 + 0.175 * float(i)) * (1.0 + 0.25 * age) + 0.10 * (nse(vec2(q.y * 0.8, float(i) * 5.0 + sign(m) * 3.0)) - 0.5) * (0.2 + 3.0 * age)); foil += exp(-pow(t / (0.055 + 1.5 * age), 2.0)) * (1.0 - 0.75 * smoothstep(0.0, 0.35, age)); } foil *= 0.55 + 0.9 * nse(vec2(m * 1.5, q.y * 0.45));
  float behind = uHead - q.y; mid *= smoothstep(uAft - 0.3, uAft + 0.5, behind); foil *= smoothstep(0.0, 0.25, behind); foil = max(foil, 0.0);
  float arm = exp(-pow((1.0 - abs(x)) / 0.10, 2.0)) * 0.55, edge = 1.0 - smoothstep(0.86, 1.0, abs(x));
  float d = (mid * 1.05 + min(foil, 1.0) * 1.05 * uLift + arm * (1.0 - uLift * 0.8) + 0.30 * edge * (1.0 - uLift * 0.4)) * vC.w, fade = pow(1.0 - age, 1.6);
  float a = smoothstep(0.98 - 0.80 * d * fade, 1.30 - 0.62 * d * fade, n + 0.30 * d) * edge * (0.35 + 0.65 * fade) * step(0.001, d); a = clamp(a, 0.0, 0.93); if (a < 0.004) discard;
  vec3 nn = normalize(vec3((nse(w * 6.0) - 0.5) * 0.7, 1.0, (nse(w * 6.0 + 31.0) - 0.5) * 0.7)); float sh = selfSh(vec3(0.0, 1.0, 0.0)) * uJetSh;
  vec3 col = vec3(0.74, 0.79, 0.80) * (uSunCol * LSUN * max(dot(nn, uSunDir), 0.0) * sh + (mix(uHorizon, uZenith, 0.6) * 0.2 + uAmbient * LSKY)) * 0.96;
  gl_FragColor = vec4(aerial(col, vW, uCamPos), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const LAKE_F = /* glsl */`
uniform vec2 uOff; uniform float uTime;
${COMMON}
void main() {
  vec2 q = vW.xz + uOff; float d = length(vR), fw = max(length(fwidth(q)), 1e-4), t = uTime; vec2 g = vec2(0.0); vec3 V = -vR / d;
  // wind ripples and a low swell: the slopes of travelling noise octaves, faded where they are finer than a pixel
  float f = 0.16, amp = 0.050; vec2 dr = vec2(0.8, 0.6); for (int i = 0; i < 7; i++) { float k = 1.0 - smoothstep(0.18, 0.55, fw * f); if (k > 0.0) { vec2 p = q * f * vec2(1.0, 1.35) + dr * t * sqrt(f) * 0.55 + float(i) * 13.7; const float e = 0.12; float n0 = nse(p); g += k * amp * vec2(nse(p + vec2(e, 0.0)) - n0, nse(p + vec2(0.0, e)) - n0) / e; } f *= 2.05; amp *= 0.93; dr = mat2(0.62, 0.78, -0.78, 0.62) * dr; }
  g *= 0.42 + 0.35 * smoothstep(0.3, 0.7, nse(q * 0.021)); vec3 n = normalize(vec3(-g.x, 1.0, -g.y)); if (dot(n, V) < 0.02) n = normalize(n + V * (0.02 - dot(n, V)));
  float nv = clamp(dot(n, V), 0.0, 1.0), F = 0.02 + 0.98 * pow(1.0 - nv, 5.0), sh = selfSh(vec3(0.0, 1.0, 0.0)) * uJetSh; vec3 R = reflect(-V, n); R.y = abs(R.y);
  vec3 h = normalize(uSunDir + V); float ro = 0.05 + 0.10 * smoothstep(0.02, 0.4, fw), gl = min(ggx(max(dot(n, h), 0.0), ro), 700.0);
  vec3 body = vec3(0.006, 0.030, 0.034) * (uSunCol * LSUN * max(uSunDir.y, 0.0) * (0.35 + 0.65 * sh) + uAmbient * LSKY) * 1.25 + vec3(0.004, 0.020, 0.016) * uSunCol * pow(max(dot(-V, uSunDir), 0.0), 3.0) * sh;
  vec3 col = envRefl(R, 0.02 + ro * 0.4) * F + uSunCol * LSUN * sh * F * gl * 0.20 + body; float see = exp(-0.55 / max(V.y, 0.05)) * 0.85;
  gl_FragColor = vec4(aerial(col, vW, uCamPos), 1.0 - see * (1.0 - F));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// mirror image of the boat on any water: a sheet round the boat, each reflected ray is tested against a few ellipsoids that stand for hull, canopy, arms and struts.
// Alpha replaces only the sky's part of the water colour, so it works over every lake shader.
const MIRR_V = HEAD + /* glsl */`
uniform float uY;
void main() { vN = vec3(0.0, 1.0, 0.0); vUv = uv; vC = vec4(1.0); vO = position + vec3(0.0, uY, 0.0); put(modelViewMatrix * vec4(position, 1.0)); }`;
const MIRR_F = /* glsl */`
uniform mat3 uB; uniform vec2 uOff; uniform vec4 uE[12]; uniform vec3 uEr[12]; uniform vec3 uEc[12];
${COMMON}
void main() {
  float d = length(vR); vec3 V = -vR / d; vec2 q = vO.xz + uOff; float fw = max(length(fwidth(q)), 1e-4); vec2 g = vec2(0.0);
  float f = 0.5, amp = 0.05; for (int i = 0; i < 5; i++) { float k = 1.0 - smoothstep(0.18, 0.55, fw * f); vec2 p = q * f * vec2(1.0, 1.35) + float(i) * 13.7; const float e = 0.12; float n0 = nse(p); g += k * amp * vec2(nse(p + vec2(e, 0.0)) - n0, nse(p + vec2(0.0, e)) - n0) / e; f *= 2.05; amp *= 0.93; }
  vec3 n = normalize(vec3(-g.x * 0.38, 1.0, -g.y * 0.38)); float nv = max(dot(n, V), 0.02), F = 0.02 + 0.98 * pow(1.0 - nv, 5.0); vec3 R = reflect(-V, n); R.y = abs(R.y); vec3 o = uB * vO, r = uB * R;
  float best = 1e9, cov = 0.0; vec3 bn = vec3(0.0, 1.0, 0.0), bc = vec3(0.4);
  for (int i = 0; i < 12; i++) { vec3 er = uEr[i], a = (o - uE[i].xyz) / er, b = r / er; float A = dot(b, b), B = dot(a, b), t = -B / A; if (t < 0.0) continue; vec3 c = a + b * t; float m2 = dot(c, c), soft = 0.05 + 0.10 * uE[i].w, cv = 1.0 - smoothstep(1.0 - soft, 1.0 + soft, m2); if (cv <= 0.0) continue; float t1 = t - sqrt(max(1.0 - m2, 0.0) / A); cov = 1.0 - (1.0 - cov) * (1.0 - cv); if (t1 < best) { best = t1; bn = normalize((a + b * t1) / er); bc = uEc[i]; } }
  if (cov < 0.004) discard; vec3 wn = normalize(bn * uB); vec3 sky = mix(uHorizon, uZenith, 0.5), hull = bc * (uSunCol * LSUN * max(dot(wn, uSunDir), 0.0) * 0.8 + (uAmbient * LSKY + sky * 0.35) * (0.45 + 0.55 * max(wn.y, 0.0)) + vec3(0.01, 0.03, 0.035) * uSunCol);
  vec3 env = envRefl(R, 0.04); float E = dot(env, vec3(0.3, 0.6, 0.1)), W = 0.022 * dot(uSunCol, vec3(0.33)) + 1e-4, a = F * E / (W + F * E) * cov;
  gl_FragColor = vec4(aerial(hull * (W + F * E) / max(E, 1e-4), vW, uCamPos), clamp(a, 0.0, 0.97));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class BoatFx {
  /** M: AcMaterials; src: { skis: [[x, y, z]], prop: [x, y, z], beam } in the frame of the boat */
  constructor(M, src, group = null) {
    this.M = M; this.src = src; this.root = new THREE.Group(); this.root.name = 'fx'; this.t = 0; this.track = 0; this.acc = 0; this.k = 0; this.size = src.size || 1; this.L = 7.5 * this.size;
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = 0;
    for (const n of ['iP', 'iV', 'iS']) { const a = new THREE.InstancedBufferAttribute(new Float32Array(NP * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); }
    const soft = { transparent: true, depthWrite: false, side: THREE.DoubleSide }; this.puff = new THREE.Mesh(g, M.make(PUFF_F, {}, { ...soft, vertexShader: PUFF_V })); this.puff.renderOrder = 3;
    this.p = []; for (let i = 0; i < NP; i++) this.p.push({ on: 0 });
    const w = new THREE.BufferGeometry(); w.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NW * NC * 3), 3)); w.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(NW * NC * 2), 2)); w.setAttribute('color', new THREE.BufferAttribute(new Float32Array(NW * NC * 4), 4));
    const ix = []; for (let i = 0; i < NW - 1; i++) for (let j = 0; j < NC - 1; j++) { const a = i * NC + j; ix.push(a, a + NC, a + 1, a + 1, a + NC, a + NC + 1); } w.setIndex(ix); this.uLift = { value: 0 };
    this.wake = new THREE.Mesh(w, M.make(WAKE_F, { uLift: this.uLift, uHead: { value: 0 }, uAft: { value: 5 } }, { ...soft, vertexShader: WAKE_V, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 })); this.wake.renderOrder = 2; this.hist = []; this.uHead = this.wake.material.uniforms.uHead; this.uAft = this.wake.material.uniforms.uAft;
    if (src.hole) {                                                // keeps the lake out of the open boat: an invisible lid at the sill, drawn after the cabin and before the water
      const n = src.hole.half.length, P = [], I = []; src.hole.half.forEach((h, i) => { const z = src.hole.z[0] + (src.hole.z[1] - src.hole.z[0]) * i / (n - 1); P.push(-h, src.hole.y, z, h, src.hole.y, z); if (i) I.push(2 * i - 2, 2 * i, 2 * i - 1, 2 * i - 1, 2 * i, 2 * i + 1); });
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); lg.setIndex(I); this.lid = new THREE.Mesh(lg, new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, side: THREE.DoubleSide })); this.lid.renderOrder = .5; group?.add(this.lid);
    }
    if (src.mirror) { const e = src.mirror, v3 = (a) => new THREE.Vector3(...a), pad = (a, z) => { while (a.length < 12) a.push(z()); return a; }; const mg = new THREE.PlaneGeometry(16, 20, 1, 1); mg.rotateX(-Math.PI / 2);
      this.mirror = new THREE.Mesh(mg, M.make(MIRR_F, { uY: { value: 0 }, uB: { value: new THREE.Matrix3() }, uOff: { value: new THREE.Vector2() }, uE: { value: pad(e.map((q) => new THREE.Vector4(...q[0], q[3] ?? 0)), () => new THREE.Vector4(0, -99, 0, 0)) }, uEr: { value: pad(e.map((q) => v3(q[1])), () => v3([.01, .01, .01])) }, uEc: { value: pad(e.map((q) => v3(q[2])), () => v3([0, 0, 0])) } }, { ...soft, vertexShader: MIRR_V, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 })); this.mirror.renderOrder = 1.5; this.mirror.frustumCulled = false; this.root.add(this.mirror); }
    this.puff.frustumCulled = this.wake.frustumCulled = false; this.root.add(this.wake, this.puff);
  }
  spawn(x, y, z, vx, vy, vz, size, grow, life, a, kind) { const o = this.p[this.k = (this.k + 1) % NP]; o.on = 1; o.x = x; o.y = y; o.z = z; o.vx = vx; o.vy = vy; o.vz = vz; o.s = size; o.g = grow; o.life = life; o.t = 0; o.a = a; o.kind = kind; o.seed = Math.random(); }
  /** group: the boat; wet: false when there is no water under the boat; V: speed over the water, water: height of the surface relative to the boat's origin, lift 0..1 = up on the foils, thr 0..1 */
  update(group, dt, { V = 0, water = 0, lift = 0, thr = 0, turn = 0, wet = true, coast = false }) {
    if (coast && !wet && this.hist.length) { this._coast(group, dt, water); return; } const gap = this.off && this.hist[0]; this.off = 0;
    if (this.lid) this.lid.visible = wet; this.root.visible = wet = wet && water > -1.7 && water < 1.7; if (!wet) { if (this.hist.length) { this.hist.length = 0; for (const o of this.p) o.on = 0; } return; }                 // on land, on the hook or in the air: no mirror image, wake or spray
    group.getWorldQuaternion(_q); this.root.quaternion.copy(_q).invert(); const n = Math.min(60, Math.ceil(dt / .034)); for (let i = 0; i < n; i++) this.step(dt / n, V, water, lift, thr, turn); if (gap && n) this.hist.splice(1, 0, { ...this.hist[0], a: 0 }, { ...gap, a: 0 }); if (n) this.write(water, V, lift); if (coast) this.w1 = this.root.getWorldPosition(this.w1 || new THREE.Vector3());
  }
  step(dt, V, water, lift, thr, turn) {
    const R = Math.random, at = (p) => _v.set(p[0], p[1], p[2]).applyQuaternion(_q), fw = new THREE.Vector3(0, 0, -1).applyQuaternion(_q); fw.y = 0; fw.normalize(); const rx = -fw.z, rz = fw.x; this.t += dt; const vx = fw.x * V, vz = fw.z * V;
    for (const o of this.p) if (o.on) {                                 // each puff keeps the speed it has over the water; air drag stops it
      o.t += dt; if (o.t > o.life) { o.on = 0; continue; } const k = Math.exp(-dt * (o.kind ? 1.9 : 1.0)); o.vx *= k; o.vz *= k; o.vy = (o.vy - (o.kind ? 1.3 : 7.5) * dt) * (o.kind ? k : 1); o.x += (o.vx - vx) * dt; o.y += o.vy * dt; o.z += (o.vz - vz) * dt; o.s += o.g * dt; if (o.y < water + (o.kind ? .05 : -.1) && o.vy < 0) { if (o.kind) { o.y = water + .05; o.vy = 0; } else o.on = 0; }
    }
    this.w0 = water; this.v0 = V; this.l0 = lift; for (const h of this.hist) { h.x -= vx * dt; h.z -= vz * dt; h.t += dt; } while (this.hist.length && this.hist[this.hist.length - 1].t > this.L) this.hist.pop();
    this.track += V * dt; const zf = Math.min(...this.src.skis.map((p) => p[2])) - .45; const s = at([0, 0, zf]), last = this.hist[1]; const head = { x: s.x, z: s.z, rx, rz, t: 0, s: this.track, a: Math.min(1, V / 6) * (.55 + .45 * Math.max(thr, lift)), hw: 1.30 }; if (!this.hist.length) this.hist.push(head); else this.hist[0] = head;
    if (V > .3 && (!last || this.track - last.s > Math.max(.6, V * this.L / (NW - 4)))) { this.hist.splice(1, 0, { ...head }); if (this.hist.length > NW) this.hist.pop(); }
    if (V < 2) return; const v = Math.min(V / 28, 1.3), P = (rate) => { let c = rate * dt, i = Math.floor(c); return i + (R() < c - i ? 1 : 0); };
    // every foil cuts the surface: a thin sheet of water torn off sideways and back, short drops at the contact line, and mist from the front pair that closes up behind the bow
    for (const p of this.src.skis) {
      const q = at(p), out = Math.sign(p[0]), aft = p[2] > 0, oz = () => (R() - .3) * .7; for (let i = P((aft ? 80 : 130) * v * lift); i > 0; i--) { const o = out * (.3 + 2.6 * R() ** 1.5) * (.4 + v) * (R() < .25 ? -.6 : 1), b = oz(); this.spawn(q.x + rx * .1 * (R() - .5) - fw.x * b, water + .03, q.z + rz * .1 * (R() - .5) - fw.z * b, vx * (.25 + .4 * R()) + rx * o, (.6 + 3.0 * R() ** 1.8) * (.35 + v), vz * (.25 + .4 * R()) + rz * o, .05 + .09 * R() ** 2, .60, .25 + .40 * R(), .72, 0); }
      for (let i = P(60 * v * lift); i > 0; i--) { const b = oz(); this.spawn(q.x - fw.x * b, water + .02, q.z - fw.z * b, vx * .75, .25 + .5 * R(), vz * .75, .06 + .07 * R(), .25, .16 + .12 * R(), .85, 0); }
      if (!aft) for (let i = P(22 * v * v * lift); i > 0; i--) { const o = out * R() * 1.2; this.spawn(q.x - fw.x * .9, water + .12, q.z - fw.z * .9, vx * .4 + rx * o, .5 + 1.1 * R(), vz * .4 + rz * o, .18 + .16 * R(), .9, .5 + .7 * R(), .26, 1); }
    }
    // the propeller throws a high plume that hangs behind as mist
    const q = at(this.src.prop); for (let i = P((190 + 260 * thr) * v * (.35 + .65 * lift)); i > 0; i--) { const o = (R() + R() - 1) * 1.6 * v; this.spawn(q.x + rx * (R() - .5) * .3 - fw.x * .3, water + .05, q.z + rz * (R() - .5) * .3 - fw.z * .3, vx * (.20 + .45 * R()) + rx * o, (1.4 + 5.4 * R() ** 1.7) * (.35 + .75 * v), vz * (.20 + .45 * R()) + rz * o, .10 + .12 * R(), .90, .55 + .75 * R(), .55, 0); }
    for (let i = P(230 * v * v); i > 0; i--) { const o = (R() - .5) * 1.7, b = R() * .7; this.spawn(q.x - fw.x * (1 + b) + rx * o * .4, water + .2 + .7 * R() * v, q.z - fw.z * (1 + b) + rz * o * .4, vx * .35 + rx * o, 1.4 * R() * v + .3, vz * .35 + rz * o, .38 + .34 * R(), 1.15, 1.2 + 1.6 * R(), .40, 1); }
    // bow wave and side wash while the hull still swims
    const low = Math.max(0, 1 - lift * 1.4) * Math.min(1, V / 5); for (let i = P(190 * low); i > 0; i--) { const sd = R() < .5 ? -1 : 1, z = -2.7 + 4.5 * R(), e = at([sd * (.25 + .11 * (z + 2.7)), 0, z]); this.spawn(e.x, water + .02, e.z, vx * .6 + rx * sd * (.6 + R()) * V * .16, (.3 + R()) * V * .17, vz * .6 + rz * sd * (.6 + R()) * V * .16, .04 + .06 * R(), .40, .3 + .3 * R(), .50, 0); }
  }
  /** the aircraft has left the water: foam and spray stay behind on the lake, spread and fade out there; nothing new is thrown up */
  _coast(group, dt, water) {
    const w = this.root.getWorldPosition(new THREE.Vector3()), l = this.off || this.w1 || w, dx = w.x - l.x, dz = w.z - l.z, dy = water - this.w0; this.off = w; this.w0 = water;
    if (Math.hypot(dx, dz) > 60) { this.hist.length = 0; for (const o of this.p) o.on = 0; this.root.visible = false; return; }   // set down somewhere else
    let live = 0; for (const o of this.p) if (o.on) { o.t += dt; if (o.t > o.life) { o.on = 0; continue; } const k = Math.exp(-dt * (o.kind ? 1.9 : 1.0)); o.vx *= k; o.vz *= k; o.vy = (o.vy - (o.kind ? 1.3 : 7.5) * dt) * (o.kind ? k : 1); o.x += o.vx * dt - dx; o.y += o.vy * dt + dy; o.z += o.vz * dt - dz; o.s += o.g * dt; if (o.y < water + (o.kind ? .05 : -.1) && o.vy < 0) { if (o.kind) { o.y = water + .05; o.vy = 0; } else o.on = 0; } live = 1; }
    for (const h of this.hist) { h.x -= dx; h.z -= dz; h.t += dt; } while (this.hist.length && this.hist[this.hist.length - 1].t > this.L) this.hist.pop();
    if (this.lid) this.lid.visible = false; group.getWorldQuaternion(_q); this.root.quaternion.copy(_q).invert(); this.root.visible = !!(live || this.hist.length > 2); if (this.root.visible) this.write(water, this.v0, this.l0); else this.hist.length = 0;
  }
  write(water, V, lift) {
    const g = this.puff.geometry, A = g.attributes.iP.array, B = g.attributes.iV.array, C = g.attributes.iS.array; let n = 0;
    for (const o of this.p) if (o.on) { const i = n++ * 4; A[i] = o.x; A[i + 1] = o.y; A[i + 2] = o.z; A[i + 3] = o.s; B[i] = o.vx; B[i + 1] = o.vy; B[i + 2] = o.vz; B[i + 3] = o.t / o.life; C[i] = o.seed; C[i + 1] = o.a; C[i + 2] = o.y - water; C[i + 3] = o.kind; }
    g.instanceCount = n; this.puff.visible = n > 0; for (const k of ['iP', 'iV', 'iS']) g.attributes[k].needsUpdate = true; this.uLift.value = lift; if (this.hist.length) { this.uHead.value = this.hist[0].s / this.size % 4096; this.uAft.value = this.src.prop[2] - Math.min(...this.src.skis.map((p) => p[2])) + .45; } if (this.mirror) { const u = this.mirror.material.uniforms; u.uY.value = water; this.mirror.position.y = water + .008; u.uB.value.setFromMatrix4(_m.makeRotationFromQuaternion(_q)).transpose(); u.uOff.value.y = -this.track % 1000; }
    const w = this.wake.geometry, P = w.attributes.position.array, U = w.attributes.uv.array, K = w.attributes.color.array, H = this.hist; this.wake.visible = H.length > 2; if (H.length < 3) return;
    for (let i = 0; i < NW; i++) { const h = H[Math.min(i, H.length - 1)], a = i < H.length - 1 ? h.t / this.L : 1, z = this.size, hw = h.hw + h.t / z * (.42 + .10 * Math.min(V, 12) * (1 - lift)); for (let j = 0; j < NC; j++) { const x = j / (NC - 1) * 2 - 1, k = i * NC + j; P[k * 3] = h.x + h.rx * x * hw * z; P[k * 3 + 1] = water + .012; P[k * 3 + 2] = h.z + h.rz * x * hw * z; U[k * 2] = x * hw; U[k * 2 + 1] = h.s / z % 4096; K[k * 4] = x; K[k * 4 + 1] = hw; K[k * 4 + 2] = Math.min(a, 1); K[k * 4 + 3] = h.a; } }
    for (const k of ['position', 'uv', 'color']) w.attributes[k].needsUpdate = true;
  }
  dispose() { this.puff.geometry.dispose(); this.wake.geometry.dispose(); this.mirror?.geometry.dispose(); this.lid?.geometry.dispose(); }
}
/** water surface for the hangar viewer; uOff moves it along under a boat that stands still */
export function lakeMaterial(M, uTime = { value: 0 }) { const m = M.make(LAKE_F, { uTime, uOff: { value: new THREE.Vector2() } }, { transparent: true, depthWrite: false }); return m; }
