// Eastern fox squirrel for the ambient-life layer (squirrels.js): ONE static low-poly geometry (~450 triangles, nose +z, feet
// at y = 0, ~0.5 m nose to tail tip with the tail curled over the back) animated entirely in the vertex shader from two
// per-instance vec4s, so the whole population is two draw calls (toon body + inverted-hull outline), no bones, no scene objects.
//   aA = (gait phase, run amount 0..1.2, sit 0..1, nibble 0..1)
//   aB = (tail angle, head look yaw, climb amount 0..1, fur seed 0..1; +2 = a fat squirrel: torso/head/legs inflated in the shader)
// Cel-shaded like the crowd (life/people_toon.js): 3 light bands + a dark hull outline.
import * as THREE from 'three';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const nrm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// slots: 0 fur (back/belly by normal), 2 dark (eyes, nose), 3 ear/paw, 10..11 tail (core -> fringe)
// parts: 0 body, 1 head, 2 tail, 3/4 fore L/R, 5/6 hind L/R
class Builder {
  constructor() { this.P = []; this.N = []; this.A = []; this.I = []; }
  get tris() { return this.I.length / 3; }
  vert(p, n, slot, part, w) { this.P.push(p[0], p[1], p[2]); const l = nrm(n); this.N.push(l[0], l[1], l[2]); this.A.push(slot, part, w); return this.P.length / 3 - 1; }
  tri(a, b, c) {      // wind outwards: compare the face normal with the vertex normals
    const P = (i) => [this.P[3 * i], this.P[3 * i + 1], this.P[3 * i + 2]], N = (i) => [this.N[3 * i], this.N[3 * i + 1], this.N[3 * i + 2]];
    const fn = cross(sub(P(b), P(a)), sub(P(c), P(a)));
    const nn = [N(a)[0] + N(b)[0] + N(c)[0], N(a)[1] + N(b)[1] + N(c)[1], N(a)[2] + N(b)[2] + N(c)[2]];
    if (dot(fn, nn) < 0) this.I.push(a, c, b); else this.I.push(a, b, c);
  }
  ellipsoid(c, r, nu, nv, o = {}) {
    const base = this.P.length / 3, part = o.part || 0, slot = o.slot || 0;
    const top = this.vert([c[0], c[1] + r[1], c[2]], [0, 1, 0], slot, part, 0);
    for (let j = 1; j < nv; j++) {
      const ph = Math.PI * j / nv, sp = Math.sin(ph), cp = Math.cos(ph);
      for (let i = 0; i < nu; i++) {
        const th = 2 * Math.PI * i / nu, dx = sp * Math.cos(th), dz = sp * Math.sin(th);
        this.vert([c[0] + r[0] * dx, c[1] + r[1] * cp, c[2] + r[2] * dz], [dx / r[0], cp / r[1], dz / r[2]], slot, part, 0);
      }
    }
    const bot = this.vert([c[0], c[1] - r[1], c[2]], [0, -1, 0], slot, part, 0);
    const ring = (j, i) => base + 1 + (j - 1) * nu + (i % nu);
    for (let i = 0; i < nu; i++) { this.tri(top, ring(1, i + 1), ring(1, i)); this.tri(bot, ring(nv - 1, i), ring(nv - 1, i + 1)); }
    for (let j = 1; j < nv - 1; j++) for (let i = 0; i < nu; i++) { this.tri(ring(j, i), ring(j, i + 1), ring(j + 1, i + 1)); this.tri(ring(j, i), ring(j + 1, i + 1), ring(j + 1, i)); }
  }
  // pts: ring centres; rad: [rx (lateral), ry] per ring; lat = lateral axis; fr(i, phi) -> slot value, wt(i) -> weight attribute
  tube(pts, rad, ns, o = {}) {
    const part = o.part || 0, lat = o.lat || [1, 0, 0], n = pts.length, rings = [];
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], T = nrm(sub(b, a));
      let U = sub(lat, T.map((t) => t * dot(T, lat))); U = nrm(U); const V = cross(T, U);
      const idx = [];
      for (let k = 0; k < ns; k++) {
        const ph = 2 * Math.PI * k / ns, cu = Math.cos(ph), sv = Math.sin(ph), rx = rad[i][0], ry = rad[i][1];
        const p = [pts[i][0] + U[0] * rx * cu + V[0] * ry * sv, pts[i][1] + U[1] * rx * cu + V[1] * ry * sv, pts[i][2] + U[2] * rx * cu + V[2] * ry * sv];
        const nv = [U[0] * cu / rx + V[0] * sv / ry, U[1] * cu / rx + V[1] * sv / ry, U[2] * cu / rx + V[2] * sv / ry];
        idx.push(this.vert(p, nv, o.slotf ? o.slotf(i, cu, sv) : (o.slot || 0), part, o.wt ? o.wt(i) : 0));
      }
      rings.push({ idx, T });
    }
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < ns; k++) {
      const k1 = (k + 1) % ns;
      this.tri(rings[i].idx[k], rings[i + 1].idx[k], rings[i + 1].idx[k1]); this.tri(rings[i].idx[k], rings[i + 1].idx[k1], rings[i].idx[k1]);
    }
    const cap = (i, s) => {
      const T = rings[i].T, c = this.vert(pts[i], T.map((t) => t * s), o.slotf ? o.slotf(i, 0, 0) : (o.slot || 0), part, o.wt ? o.wt(i) : 0);
      for (let k = 0; k < ns; k++) this.tri(c, rings[i].idx[k], rings[i].idx[(k + 1) % ns]);
    };
    if (o.capEnd !== false) cap(n - 1, 1);
    if (o.capStart !== false) cap(0, -1);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('aInfo', new THREE.Float32BufferAttribute(this.A, 3));
    g.setIndex(this.I);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.2, 0), 0.6);
    return g;
  }
}

function build() {
  const g = new Builder();
  g.ellipsoid([0, 0.092, -0.02], [0.05, 0.052, 0.105], 8, 6, { part: 0 });            // body
  g.ellipsoid([0, 0.082, -0.085], [0.056, 0.06, 0.07], 8, 5, { part: 0 });            // haunches
  g.ellipsoid([0, 0.118, 0.098], [0.036, 0.036, 0.042], 8, 5, { part: 1 });           // head
  g.ellipsoid([0, 0.108, 0.138], [0.017, 0.016, 0.022], 6, 3, { part: 1 });           // snout
  g.ellipsoid([0, 0.108, 0.158], [0.007, 0.006, 0.006], 5, 3, { part: 1, slot: 2 });  // nose
  for (const s of [-1, 1]) {
    g.ellipsoid([0.026 * s, 0.128, 0.11], [0.006, 0.008, 0.007], 5, 3, { part: 1, slot: 2 });          // eyes
    g.ellipsoid([0.024 * s, 0.158, 0.082], [0.011, 0.016, 0.007], 5, 3, { part: 1, slot: 3 });         // ears
  }
  for (const [s, pf, ph] of [[-1, 3, 5], [1, 4, 6]]) {
    g.tube([[0.032 * s, 0.07, 0.07], [0.032 * s, 0.03, 0.078], [0.032 * s, 0.004, 0.088]], [[0.016, 0.016], [0.011, 0.011], [0.012, 0.013]], 5, { part: pf, slot: 0, capStart: false });   // forelegs
    g.tube([[0.04 * s, 0.075, -0.075], [0.04 * s, 0.03, -0.07], [0.04 * s, 0.004, -0.05]], [[0.024, 0.024], [0.014, 0.014], [0.014, 0.02]], 5, { part: ph, slot: 0, capStart: false });   // hind legs
  }
  // the tail: wide and flat, curled up and forward over the back; core fur -> orange fringe at the edges and tip
  const tp = [[0, 0.1, -0.12], [0, 0.15, -0.175], [0, 0.23, -0.2], [0, 0.31, -0.175], [0, 0.365, -0.115], [0, 0.375, -0.045], [0, 0.35, 0.005]];
  const tr = [[0.02, 0.02], [0.033, 0.026], [0.048, 0.03], [0.055, 0.032], [0.051, 0.03], [0.039, 0.025], [0.017, 0.015]];
  g.tube(tp, tr, 8, { part: 2, lat: [1, 0, 0], slotf: (i, cu) => 10 + Math.min(1, cu * cu * cu * cu * 0.9 + (i >= 5 ? 0.3 : 0) + (i === 6 ? 0.4 : 0)), wt: (i) => i / (tp.length - 1) });
  return g;
}

const gradient = () => {
  const t = new THREE.DataTexture(new Uint8Array([90, 165, 255]), 3, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
};

// pivots (local metres)
const ANIM = /* glsl */`
attribute vec3 aInfo; attribute vec4 aA; attribute vec4 aB;
const vec3 NECK = vec3(0.0, 0.11, 0.075), TB = vec3(0.0, 0.1, -0.11), SP = vec3(0.0, 0.035, -0.1);
mat3 qRotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
mat3 qRotZ(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }
mat3 qRotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
void qPiv(inout vec3 p, inout vec3 n, vec3 piv, mat3 m) { p = m * (p - piv) + piv; n = m * n; }
void qAnimate(inout vec3 p, inout vec3 n) {
  float part = aInfo.y, ph = aA.x, run = aA.y, sit = aA.z, nib = aA.w;
  float tail = aB.x, look = aB.y, climb = aB.z;
  float sw = sin(ph), cw = cos(ph);
  float fat = aB.w > 1.5 ? 1.0 : 0.0;
  if (fat > 0.5) {                                    // chonky: inflate round the body axis (widest at the rump), cheeks, wider-set shorter legs
    if (part < 0.5) {
      float f = 1.0 + 0.75 * (0.75 + 0.25 * smoothstep(0.05, -0.06, p.z));
      float dy = p.y - 0.085;
      float jig = dy < 0.0 ? 0.012 * (0.5 + 0.5 * sin(ph * 2.0 + p.z * 14.0)) * (0.3 + run) : 0.0;
      p.x *= f; p.y = 0.085 + dy * f - jig; n = normalize(vec3(n.x / f, n.y / f, n.z));
    } else if (part < 1.5) {
      p.x = p.x * 1.3; p.y = 0.118 + (p.y - 0.118) * 1.18; p.z = 0.098 + (p.z - 0.098) * 1.1; n = normalize(vec3(n.x / 1.3, n.y / 1.18, n.z));
    } else if (part > 2.5) { p.x += (p.x > 0.0 ? 1.0 : -1.0) * 0.04; p.y *= 0.88; }
  }
  if (part > 5.5) {                                   // hind legs: stride, folded when sitting
    float side = part > 5.5 && part < 6.5 ? 1.0 : 1.0;
    float a = run * 1.0 * sin(ph + 2.5 + (part - 5.0) * 0.18) + climb * 0.7 * sin(ph * 0.5 + (part - 5.0) * 3.1);
    a = a * (1.0 - sit) + sit * 0.0;
    qPiv(p, n, vec3(0.0, 0.075, -0.075), qRotX(-a - sit * 0.55));
  } else if (part > 4.5) {
    float a = run * 1.0 * sin(ph + 2.5 + (part - 5.0) * 0.18) + climb * 0.7 * sin(ph * 0.5 + (part - 5.0) * 3.1);
    a = a * (1.0 - sit);
    qPiv(p, n, vec3(0.0, 0.075, -0.075), qRotX(-a - sit * 0.55));
  } else if (part > 2.5) {                           // forelegs: stride, raised to the mouth when sitting, nibbling
    float a = run * 0.95 * sin(ph + (part - 3.0) * 0.22) + climb * 0.8 * sin(ph * 0.5 + (part - 3.0) * 3.1 + 1.5);
    a = a * (1.0 - sit);
    float up = sit * (1.35 + 0.35 * nib + 0.12 * nib * sin(ph * 6.0 + part)) ;
    qPiv(p, n, vec3(0.0, 0.085, 0.065), qRotX(a + up));
  } else if (part > 1.5) {                           // tail
    float w = smoothstep(0.0, 0.3, aInfo.z);
    qPiv(p, n, TB, qRotX((tail - run * 0.45) * w));
    qPiv(p, n, TB, qRotY(0.12 * sin(ph * 0.5 + 1.0) * run * w));
  } else if (part > 0.5) {                           // head
    qPiv(p, n, NECK, qRotX(-nib * 0.22 * (0.5 + 0.5 * sin(ph * 5.0))));
    qPiv(p, n, NECK, qRotY(look));
  }
  // upright when sitting, stretched when bounding
  qPiv(p, n, SP, qRotX(-sit * 1.05 + run * 0.1 * cw));
  if (fat > 0.5) qPiv(p, n, vec3(0.0), qRotZ(0.1 * run * sin(ph * 0.5 + 0.7) * (1.0 - climb)));      // waddle
  p.y += run * 0.06 * (1.0 - 0.45 * fat) * max(0.0, sw) * (1.0 - sit) * (1.0 - climb);
}
`;
const COL = /* glsl */`
vec3 qC(float r, float g, float b) { return pow(vec3(r, g, b), vec3(2.2)); }
vec3 qColor(float nY) {
  float slot = aInfo.x, seed = aB.w - (aB.w > 1.5 ? 2.0 : 0.0), grey = seed > 0.84 ? 1.0 : 0.0;
  float var = 0.88 + 0.24 * fract(seed * 7.13);
  vec3 backR = qC(0.62, 0.34, 0.16), bellyR = qC(0.9, 0.66, 0.4), tailR = qC(0.5, 0.27, 0.12), fringeR = qC(1.0, 0.62, 0.25);
  vec3 backG = qC(0.52, 0.5, 0.47), bellyG = qC(0.82, 0.77, 0.67), tailG = qC(0.44, 0.42, 0.4), fringeG = qC(0.84, 0.81, 0.74);
  vec3 back = mix(backR, backG, grey), belly = mix(bellyR, bellyG, grey), tl = mix(tailR, tailG, grey), fr = mix(fringeR, fringeG, grey);
  if (slot > 9.5) return mix(tl, fr, clamp(slot - 10.0, 0.0, 1.0)) * var;
  if (slot > 2.5) return mix(back, belly, 0.35) * 0.8 * var;
  if (slot > 1.5) return qC(0.07, 0.05, 0.05);
  return mix(belly, back, smoothstep(-0.25, 0.3, nY)) * var;
}
`;

export function squirrelMaterial() {
  const m = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: gradient() });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vQCol;\n' + ANIM + COL + sh.vertexShader
      .replace('#include <beginnormal_vertex>', `vec3 objectNormal = vec3(normal); vec3 _pp = position; float _ny = normal.y; qAnimate(_pp, objectNormal);
        #ifdef USE_TANGENT
        vec3 objectTangent = vec3(tangent.xyz);
        #endif`)
      .replace('#include <begin_vertex>', 'vec3 transformed = _pp; vQCol = qColor(_ny);');
    sh.fragmentShader = 'varying vec3 vQCol;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= vQCol;');
  };
  m.customProgramCacheKey = () => 'life-squirrel-1';
  return m;
}
export function squirrelHullMaterial(thick = 0.006) {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.BackSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vQCol;\n' + ANIM + COL + sh.vertexShader
      .replace('#include <beginnormal_vertex>', `vec3 objectNormal = vec3(normal); vec3 _pp = position; float _ny = normal.y; qAnimate(_pp, objectNormal);
        _pp += normalize(objectNormal) * ${thick.toFixed(4)};
        if (aInfo.x > 1.5 && aInfo.x < 2.5) _pp = vec3(0.0);
        #ifdef USE_TANGENT
        vec3 objectTangent = vec3(tangent.xyz);
        #endif`)
      .replace('#include <begin_vertex>', 'vec3 transformed = _pp; vQCol = qColor(_ny) * 0.28;');
    sh.fragmentShader = 'varying vec3 vQCol;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb = vQCol;');
  };
  m.customProgramCacheKey = () => 'life-squirrel-hull-' + thick;
  return m;
}

// two InstancedMeshes (body + outline hull) sharing geometry, instance matrices and the two pose attributes
export function createSquirrelMeshes(max) {
  const b = build(), geo = b.geometry();
  const aA = new THREE.InstancedBufferAttribute(new Float32Array(4 * max), 4).setUsage(THREE.DynamicDrawUsage);
  const aB = new THREE.InstancedBufferAttribute(new Float32Array(4 * max), 4).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aA', aA); geo.setAttribute('aB', aB);
  const body = new THREE.InstancedMesh(geo, squirrelMaterial(), max);
  body.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const hull = new THREE.InstancedMesh(geo, squirrelHullMaterial(), max);
  hull.instanceMatrix = body.instanceMatrix;
  for (const m of [body, hull]) { m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false; m.count = 0; m.name = 'squirrels'; }
  return { body, hull, aA, aB, tris: b.tris };
}
