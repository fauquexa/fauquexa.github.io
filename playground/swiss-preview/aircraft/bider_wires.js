// Bracing wires and spokes. Each is a strip that faces the camera, as thick as the real wire but never thinner than about one pixel; what it lacks in width
// it loses in opacity, so wires fade with distance and do not flicker. All wires of one node are one draw call.
import * as THREE from 'three';
import { ATMOS } from '../shaders.js?v=c1226f';
const VERT = /* glsl */`
#ifdef JETP
uniform mat4 uJetP;
#endif
uniform vec4 uView; attribute vec3 other; attribute vec3 info; attribute float dark;                 // info: radius, side -1 / 1, end 0 / 1
varying vec3 vW, vD; varying float vA, vS, vK;
vec4 eyeOf(vec3 p) { vec4 e = modelViewMatrix * vec4(p, 1.0); vec3 r = e.xyz * mat3(viewMatrix); e.xyz -= viewMatrix[1].xyz * dot(r.xz, r.xz) * (1.0 / 12742000.0); return e; }
void main() {
#ifdef JETP
  mat4 P = uJetP;
#else
  mat4 P = projectionMatrix;
#endif
  vec4 a = eyeOf(position), b = eyeOf(other); vD = normalize((b.xyz - a.xyz) * (info.z > 0.5 ? -1.0 : 1.0)) * mat3(viewMatrix);
  const float N = 0.08; if (a.z > -N && b.z > -N) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  if (a.z > -N) a = mix(a, b, (a.z + N) / (a.z - b.z)); if (b.z > -N) b = mix(b, a, (b.z + N) / (b.z - a.z));
  vW = a.xyz * mat3(viewMatrix) + cameraPosition;
  vec4 A = P * a, B = P * b; vec2 half_ = uView.zw * 0.5, d = (B.xy / B.w - A.xy / A.w) * half_; float l = length(d); d = l > 1e-4 ? d / l : vec2(1.0, 0.0); if (info.z > 0.5) d = -d;
  float px = info.x * P[1][1] * half_.y / max(A.w, 0.01), w = max(px, 0.62); vA = px < 0.62 ? pow(px / 0.62, 0.72) : 1.0; vS = info.y; vK = dark;
  A.xy += vec2(-d.y, d.x) * info.y * (w + 0.35) / half_ * A.w; gl_Position = A;
}`;
const FRAG = /* glsl */`
uniform vec3 uCamPos; uniform float uJetSh, uShow;
${ATMOS}
varying vec3 vW, vD; varying float vA, vS, vK;
void main() {
  vec3 d = normalize(vD), V = normalize(cameraPosition - vW), h = normalize(uSunDir + V); float dl = dot(d, uSunDir), dh = dot(d, h);
  float a = vA * uShow * (1.0 - smoothstep(0.62, 1.0, abs(vS))); if (a < 0.02) discard; vec3 alb = mix(vec3(0.20, 0.20, 0.19), vec3(0.035), vK);
  vec3 col = alb * (uSunCol * LSUN * uJetSh * sqrt(max(1.0 - dl * dl, 0.0)) * 0.55 + uAmbient * LSKY + uHorizon * 0.15) + uSunCol * uJetSh * pow(max(1.0 - dh * dh, 0.0), 60.0) * 0.30 * (1.0 - 0.7 * vK);
  gl_FragColor = vec4(aerial(col, vW, uCamPos), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
export class Wires {
  /** list: [ax, ay, az, bx, by, bz, radius, kind] in the frame of the parent node; kind 1 and 3 = end b sits on the wing, 5 elevator, 6 rudder, 4 = turnbuckle */
  constructor(M, list) {
    const n = list.length, pos = new Float32Array(n * 12), oth = new Float32Array(n * 12), inf = new Float32Array(n * 12), dark = new Float32Array(n * 4), idx = new Uint16Array(n * 6);
    list.forEach((w, i) => { for (let v = 0; v < 4; v++) { inf.set([w[6], v % 2 ? 1 : -1, v > 1 ? 1 : 0], (i * 4 + v) * 3); dark[i * 4 + v] = w[7] === 4 ? .45 : .25; } idx.set([0, 1, 2, 1, 3, 2].map((k) => k + i * 4), i * 6); });
    this.list = list; this.pos = pos; this.oth = oth; const g = new THREE.BufferGeometry(); this.view = { value: new THREE.Vector4(0, 0, 1000, 1000) };
    this.ap = new THREE.BufferAttribute(pos, 3); this.ao = new THREE.BufferAttribute(oth, 3); g.setAttribute('position', this.ap); g.setAttribute('other', this.ao); g.setAttribute('info', new THREE.BufferAttribute(inf, 3)); g.setAttribute('dark', new THREE.BufferAttribute(dark, 1)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    this.show = { value: 1 }; const m = M.make(FRAG, { uView: this.view, uShow: this.show }, { vertexShader: VERT, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; this.mesh.name = 'wires'; this.mesh.onBeforeRender = (r) => { r.getCurrentViewport(this.view.value); }; this.place();
  }
  /** move(x, y, z) -> new y of a point on the wing; link(kind, v) moves a point (THREE.Vector3) that sits on the elevator (5) or the rudder (6). Kind 4 is the turnbuckle on the wire before it */
  place(move, link) {
    const { list, pos, oth } = this, a = [0, 0, 0], b = [0, 0, 0], p = this.p ??= new THREE.Vector3(); let A0 = a, B0 = b;
    list.forEach((w, i) => {
      if (w[7] === 4) { const c = A0, d = B0, l = Math.hypot(d[0] - c[0], d[1] - c[1], d[2] - c[2]); const q = (t) => [0, 1, 2].map((k) => c[k] + (d[k] - c[k]) * t / l); A0 = q(.10); B0 = q(.19); }
      else { A0 = [w[0], w[1], w[2]]; B0 = [w[3], move && (w[7] === 1 || w[7] === 3) ? move(w[3], w[4], w[5]) : w[4], w[5]]; if (link && w[7] > 4) { link(w[7], p.set(w[3], w[4], w[5])); B0 = [p.x, p.y, p.z]; } }
      for (let v = 0; v < 4; v++) { pos.set(v > 1 ? B0 : A0, (i * 4 + v) * 3); oth.set(v > 1 ? A0 : B0, (i * 4 + v) * 3); }
    });
    this.ap.needsUpdate = this.ao.needsUpdate = true;
  }
}
