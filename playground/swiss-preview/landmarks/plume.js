// Steam over a cooling tower: a small volume marched ray by ray inside a tube that follows the plume.
// Seen from the whole country (the user's wish): true size, and it fades into the haze like everything else; the noise (48 cubed, puffy cells) is made once, at the first tower.
import * as THREE from 'three';
import { U, ATMOS, CUMULUS } from '../shaders.js?v=c1227d';
const REACH = 330000, TOWER = 5000, H = 520, WIND = [0.86, -0.51];   // height of the plume; wind towards the north-east
const drift = (y) => 210 * Math.pow(y / H, 1.6), radius = (y, r) => r * 0.93 + y * 0.21;
let noise = null;
function makeNoise() {   // three sizes of inverted cell noise in one channel, tiles in all directions
  const n = 48, out = new Uint8Array(n * n * n), acc = new Float32Array(n * n * n); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const [c, w] of [[4, 0.58], [8, 0.28], [16, 0.14]]) {
    const P = Float32Array.from({ length: c * c * c * 3 }, rnd), s = c / n;
    for (let z = 0, o = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, o++) {
      const X = x * s, Y = y * s, Z = z * s, ix = Math.floor(X), iy = Math.floor(Y), iz = Math.floor(Z); let d = 9;
      for (let k = -1; k < 2; k++) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const q = (((iz + k + c) % c) * c * c + ((iy + j + c) % c) * c + ((ix + i + c) % c)) * 3, a = ix + i + P[q] - X, b = iy + j + P[q + 1] - Y, e = iz + k + P[q + 2] - Z; d = Math.min(d, a * a + b * b + e * e); }
      acc[o] += w * Math.max(0, 1 - Math.sqrt(d));
    }
  }
  for (let i = 0; i < acc.length; i++) out[i] = Math.min(255, acc[i] * 300);
  const t = new THREE.Data3DTexture(out, n, n, n); t.format = THREE.RedFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}
const VERT = /* glsl */`
uniform vec3 uOff; varying vec3 vR;
void main() { vec3 r = position + uOff; vR = r; r.y -= dot(r.xz, r.xz) * (1.0 / 12742000.0); gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * r, 1.0); }`;
const FRAG = /* glsl */`
precision highp sampler3D;
uniform vec3 uOff, uCamPos; uniform float uT, uR0; uniform sampler3D uNoise; varying vec3 vR;
${ATMOS}
const float H = ${H.toFixed(1)}; const vec2 W = vec2(${WIND});
float side(vec3 p, out float r) { float y = max(p.y, 0.0); r = uR0 * 0.93 + y * 0.21; return length(p.xz - W * 210.0 * pow(y / H, 1.6)); }
float shape(vec3 p, float q, bool fine) {
  float k = clamp(p.y / H, 0.0, 1.0); vec3 s = p - vec3(W.x * 5.0, 7.0, W.y * 5.0) * uT;
  float n = textureLod(uNoise, s / 260.0, 0.0).r; if (fine) n = n * 0.72 + 0.28 * textureLod(uNoise, s / 83.0 + 0.37, 0.0).r;
  return clamp((1.0 - q + (n - 0.52) * mix(0.5, 2.1, sqrt(k)) - 0.55 * smoothstep(0.35, 1.0, k)) * 3.2, 0.0, 1.0) * step(0.0, p.y) * smoothstep(1.5, 1.25, q) * (1.0 - smoothstep(0.8, 1.0, k));
}
float dens(vec3 p, bool fine) { float r, d = side(p, r); return d > r * 1.5 ? 0.0 : shape(p, d / r, fine); }
void main() {
  vec3 rd = normalize(vR), o = -uOff; float t = gl_FrontFacing ? length(vR) : 0.0, T = 1.0, hit = 0.0, ws = 0.0; vec3 c = vec3(0.0);
  t += 9.0 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float ph = 0.8 + 0.5 * pow(max(dot(rd, uSunDir), 0.0), 6.0);
  for (int i = 0; i < 46; i++) {
    vec3 p = o + rd * t; if ((p.y < -2.0 && rd.y <= 0.0) || (p.y > H && rd.y >= 0.0)) break;
    float r, d = side(p, r), out_ = d - r * 1.5; if (out_ > 4.0) { if (out_ > 700.0) break; t += max(out_ * 0.8, 8.0); continue; }
    float ds = p.y < 60.0 ? 7.0 : 11.0, a = shape(p, d / r, true);
    if (a > 0.01) {
#ifdef DEPTH
      T *= exp(-a * ds * 0.045); ws = 1.0; if (T < 0.4) break;
#else
      float s1 = dens(p + uSunDir * 16.0, false), s2 = dens(p + uSunDir * 48.0, false), od = s1 * 0.9 + s2 * 1.5, sun = 0.72 * exp(-od) + 0.28 * exp(-od * 0.25);   // second term: light scattered on inside
      vec3 L = uSunCol * LSUN * sun * ph * 1.3 + uAmbient * LSKY * (0.75 + 0.35 * clamp(p.y / H, 0.0, 1.0)) * (1.0 - 0.35 * a);
      float al = 1.0 - exp(-a * ds * 0.045); c += T * al * L; hit += T * al * t; ws += T * al; T *= 1.0 - al; if (T < 0.02) break;
#endif
    }
    t += ds;
  }
  if (ws < 0.01) discard; float al = 1.0 - T;
#ifdef DEPTH
  if (al < 0.6) discard;
#endif
  hit = max(hit, 1.0); c /= ws; gl_FragColor = vec4(aerial(c * 0.92, uCamPos + rd * (hit / ws), uCamPos), al);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
// the tower from afar, before its model is loaded: a plain concrete shell under the steam
const TF = /* glsl */`
varying vec3 vR; uniform vec3 uCamPos; uniform vec3 uOff;
${ATMOS}
void main() { vec3 n = normalize(vec3(vR.x - uOff.x, 0.0, vR.z - uOff.z)); vec3 c = vec3(0.50, 0.49, 0.46) * (uSunCol * max(dot(n, uSunDir), 0.0) * 0.62 + uAmbient * 1.1);
  gl_FragColor = vec4(aerial(c, uCamPos + vR, uCamPos), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
export class Plume {
  /** x, y, z: middle of the tower mouth in the game world; r: inner radius of the mouth */
  constructor(scene, x, y, z, r) { this.scene = scene; this.pos = new THREE.Vector3(x, y, z); this.r = r; this.group = null; }
  build() {
    noise ||= makeNoise(); const P = [], I = [], n = 20, m = 12, r = this.r;
    for (let j = 0; j <= m; j++) { const y = H * j / m, R = radius(y, r) * 1.53, d = drift(y); for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; P.push(WIND[0] * d + R * Math.cos(a), y, WIND[1] * d + R * Math.sin(a)); } }
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + (i + 1) % n; I.push(a, a + n, b, b, a + n, b + n); }
    for (const [j, up] of [[0, 0], [m, 1]]) for (let i = 1; i < n - 1; i++) up ? I.push(j * n, j * n + i + 1, j * n + i) : I.push(j * n, j * n + i, j * n + i + 1);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
    this.un = { ...U, uOff: { value: new THREE.Vector3() }, uT: { value: 0 }, uR0: { value: r }, uNoise: { value: noise } };
    const mat = (o) => new THREE.ShaderMaterial({ uniforms: this.un, vertexShader: VERT, fragmentShader: FRAG, ...o });
    this.group = new THREE.Group(); this.group.name = 'plume'; this.col = new THREE.Mesh(g, mat({ transparent: true, depthWrite: false })); this.dep = new THREE.Mesh(g, mat({ transparent: true, colorWrite: false, defines: { DEPTH: 1 } }));   // second, invisible pass: clouds further away stay behind the steam
    this.col.renderOrder = 4; this.dep.renderOrder = 5; for (const o of [this.col, this.dep]) { o.frustumCulled = false; this.group.add(o); } { const h = 150, w = this.r, g2 = new THREE.LatheGeometry([[1.62, 0], [1.36, 0.25], [1.14, 0.5], [1.03, 0.75], [1.05, 1]].map(([a, b]) => new THREE.Vector2(a * w, (b - 1) * h)), 20); this.tower = new THREE.Mesh(g2, new THREE.ShaderMaterial({ uniforms: this.un, vertexShader: VERT, fragmentShader: TF, side: THREE.DoubleSide })); this.tower.frustumCulled = false; this.group.add(this.tower); }
    this.scene.add(this.group);
  }
  update(camera, now) {
    const c = camera.position, d = Math.hypot(this.pos.x - c.x, this.pos.z - c.z), on = d < REACH; if (!on) { if (this.group) this.group.visible = false; return; }
    if (!this.group) this.build(); this.group.visible = true; this.un.uOff.value.subVectors(this.pos, c); this.un.uT.value = (now * 0.001) % 7800;
    const y = c.y - this.pos.y, k = Math.max(0, Math.min(H, y)), a = drift(k), inside = y > -4 && y < H + 4 && Math.hypot(c.x - this.pos.x - WIND[0] * a, c.z - this.pos.z - WIND[1] * a) < radius(k, this.r) * 1.6 + 4;
    this.col.material.side = this.dep.material.side = inside ? THREE.BackSide : THREE.FrontSide; this.dep.visible = !inside && CUMULUS; this.tower.visible = !this.site?.o && d > TOWER;
  }
}
