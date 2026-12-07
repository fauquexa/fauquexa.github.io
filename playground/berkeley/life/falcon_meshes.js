// Peregrine falcon (+ the Campanile nest box) for the ambient-life layer (falcons.js): ONE static low-poly geometry (~900 triangles)
// animated entirely in the vertex shader, drawn as an InstancedMesh pair (toon body + inverted-hull outline) = 2 draw calls, no bones.
// Model frame: nose +z, up +y, wings along +/-x, feet at y = 0, body centre (the pivot) at y = 0.2; real size ~0.45 m beak to tail tip,
// ~1.55 m wingspan (falcons.js draws it a little larger so it reads from the ground).
//   aA = (flap phase, flap amplitude 0..1, fold 0..1 (1 = perched: wings folded, body pitched up, feet down), sweep 0..1 (stoop: wings swept back))
//   aB = (head yaw, head pitch (+ = down), wing-stretch 0..1 (left wing), flag: 0..1 = a bird (plumage seed), +2 = the nest box)
// Parts: 0 body, 1 head, 2 tail, 3/4 wing L/R, 5 feet, 8 nest box. Slots (colour): 0 body (slate back -> barred buff belly), 1 black helmet /
// moustache, 2 white throat, 3 yellow cere, 4 yellow feet, 5 dark beak / eye, 6 wing (slate above, pale barred below), 7 tail (barred, dark
// band, pale tip), 8 box wood, 9 box opening. Cel-shaded like the crowd (life/people_toon.js): 3 light bands + a dark hull outline.
import * as THREE from 'three';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const nrm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

class Builder {
  constructor() { this.P = []; this.N = []; this.A = []; this.I = []; }
  get tris() { return this.I.length / 3; }
  vert(p, n, slot, part, w) { this.P.push(p[0], p[1], p[2]); const l = nrm(n); this.N.push(l[0], l[1], l[2]); this.A.push(slot, part, w); return this.P.length / 3 - 1; }
  tri(a, b, c) {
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
  // pts: ring centres; rad: [rx (along lat), ry] per ring; wt(i) -> weight (0..1 along the part)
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
        idx.push(this.vert(p, nv, o.slot || 0, part, o.wt ? o.wt(i) : 0));
      }
      rings.push({ idx, T });
    }
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < ns; k++) {
      const k1 = (k + 1) % ns;
      this.tri(rings[i].idx[k], rings[i + 1].idx[k], rings[i + 1].idx[k1]); this.tri(rings[i].idx[k], rings[i + 1].idx[k1], rings[i].idx[k1]);
    }
    const cap = (i, s) => {
      const T = rings[i].T, c = this.vert(pts[i], T.map((t) => t * s), o.slot || 0, part, o.wt ? o.wt(i) : 0);
      for (let k = 0; k < ns; k++) this.tri(c, rings[i].idx[k], rings[i].idx[(k + 1) % ns]);
    };
    if (o.capEnd !== false) cap(n - 1, 1);
    if (o.capStart !== false) cap(0, -1);
  }
  // flat wing: rings across the chord (always along z) at increasing x; ring = [x, y, zCentre, chord, thickness]; weight = span fraction
  wing(rings, sg, part, slot, ns = 6) {
    const idx = [];
    rings.forEach((r, i) => {
      const [x, y, zc, ch, th] = r, row = [];
      for (let k = 0; k < ns; k++) {
        const ph = 2 * Math.PI * k / ns, c = Math.cos(ph), sn = Math.sin(ph);
        row.push(this.vert([sg * x, y + th * sn, zc + 0.5 * ch * c], [0, sn / th, c / (0.5 * ch)], slot, part, i / (rings.length - 1)));
      }
      idx.push(row);
    });
    for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < ns; k++) { const k1 = (k + 1) % ns; this.tri(idx[i][k], idx[i + 1][k], idx[i + 1][k1]); this.tri(idx[i][k], idx[i + 1][k1], idx[i][k1]); }
    const last = rings[rings.length - 1], c = this.vert([sg * last[0], last[1], last[2]], [sg, 0, 0], slot, part, 1);
    for (let k = 0; k < ns; k++) this.tri(c, idx[rings.length - 1][k], idx[rings.length - 1][(k + 1) % ns]);
  }
  // axis-aligned box with flat faces; c = centre, h = half extents
  box(c, h, o = {}) {
    const part = o.part || 0, slot = o.slot || 0;
    for (const ax of [0, 1, 2]) for (const sg of [-1, 1]) {
      const u = (ax + 1) % 3, v = (ax + 2) % 3, n = [0, 0, 0]; n[ax] = sg;
      const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const p = [c[0], c[1], c[2]]; p[ax] += sg * h[ax]; p[u] += a * h[u]; p[v] += b * h[v]; return this.vert(p, n, slot, part, 0); });
      this.tri(q[0], q[1], q[2]); this.tri(q[0], q[2], q[3]);
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('aInfo', new THREE.Float32BufferAttribute(this.A, 3));
    g.setIndex(this.I);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.2, 0), 0.8);
    return g;
  }
}

function build() {
  const g = new Builder();
  // ---- body: barrel chest, tapering rump
  g.ellipsoid([0, 0.2, 0.0], [0.07, 0.07, 0.14], 10, 7, { part: 0, slot: 0 });
  g.ellipsoid([0, 0.195, 0.065], [0.074, 0.074, 0.085], 10, 6, { part: 0, slot: 0 });       // chest
  g.ellipsoid([0, 0.195, -0.11], [0.05, 0.05, 0.1], 8, 5, { part: 0, slot: 0 });            // rump
  // ---- head: black helmet, white cheek/throat, black moustache stripe, yellow cere, hooked beak
  g.ellipsoid([0, 0.232, 0.11], [0.05, 0.05, 0.055], 8, 5, { part: 1, slot: 0 });           // nape / neck (slate)
  g.ellipsoid([0, 0.268, 0.15], [0.043, 0.042, 0.05], 10, 6, { part: 1, slot: 1 });         // helmet
  g.ellipsoid([0, 0.245, 0.168], [0.04, 0.036, 0.038], 8, 5, { part: 1, slot: 2 });         // white throat and cheek
  for (const s of [-1, 1]) {
    g.ellipsoid([0.036 * s, 0.244, 0.18], [0.009, 0.03, 0.014], 5, 4, { part: 1, slot: 1 }); // moustache stripe
    g.ellipsoid([0.034 * s, 0.276, 0.178], [0.008, 0.008, 0.008], 5, 3, { part: 1, slot: 5 }); // eye
  }
  g.ellipsoid([0, 0.264, 0.197], [0.016, 0.014, 0.014], 6, 4, { part: 1, slot: 3 });        // cere
  g.ellipsoid([0, 0.254, 0.214], [0.012, 0.017, 0.02], 6, 4, { part: 1, slot: 5 });         // hooked beak
  // ---- tail: long, narrow; fans out in the shader (width grows with the weight)
  g.tube([[0, 0.2, -0.17], [0, 0.198, -0.265], [0, 0.195, -0.36], [0, 0.19, -0.455]], [[0.035, 0.009], [0.045, 0.008], [0.05, 0.007], [0.052, 0.006]], 6,
    { part: 2, slot: 7, lat: [1, 0, 0], wt: (i) => i / 3 });
  // ---- wings (left = +x), long and pointed, swept back at the tip; weight = span fraction
  // right-wing outline (fractions of the half-span H: x outward from the body side, z forward of the shoulder): a broad rectangular arm,
  // leading edge straight to the wrist then swept hard back, trailing edge almost one straight line, tip on the trailing-edge line
  const H = 0.86, X0 = 0.06, XS = 0.8;
  const LE = [[0, 0.17], [0.2, 0.185], [0.36, 0.19], [0.44, 0.185], [0.52, 0.165], [0.62, 0.11], [0.78, 0.01], [0.9, -0.09], [1, -0.2]];
  const TE = [[0, -0.17], [0.3, -0.18], [0.55, -0.185], [0.75, -0.19], [0.9, -0.2], [1, -0.2]];
  const at = (A, f) => { for (let k = 0; k < A.length - 1; k++) if (f <= A[k + 1][0]) { const t = (f - A[k][0]) / (A[k + 1][0] - A[k][0]); return A[k][1] + t * (A[k + 1][1] - A[k][1]); } return A[A.length - 1][1]; };
  const rings = [0, 0.2, 0.36, 0.44, 0.52, 0.57, 0.62, 0.7, 0.78, 0.84, 0.9, 0.96, 1].map((f) => { const le = at(LE, f) * H, te = at(TE, f) * H; return [X0 + f * XS, 0.225, (le + te) / 2, Math.max(0.008, le - te), 0.03 * (1 - f) + 0.003]; });
  for (const [sg, part] of [[1, 3], [-1, 4]]) g.wing(rings, sg, part, 6);
  // ---- feet: feathered thigh, yellow tarsus and toes
  for (const s of [-1, 1]) {
    g.tube([[0.032 * s, 0.15, 0.02], [0.03 * s, 0.075, 0.035], [0.03 * s, 0.02, 0.04]], [[0.024, 0.024], [0.011, 0.011], [0.009, 0.009]], 5, { part: 5, slot: 4, capStart: false });
    g.ellipsoid([0.03 * s, 0.01, 0.062], [0.026, 0.011, 0.042], 6, 4, { part: 5, slot: 4 });
  }
  // ---- nest box (the Cal Falcons box: a wooden box with a roof overhang and an open front, +z = front)
  g.box([0, 0.17, 0], [0.26, 0.17, 0.23], { part: 8, slot: 8 });
  g.box([0, 0.355, 0.015], [0.29, 0.02, 0.26], { part: 8, slot: 8 });                        // lid
  g.box([0, 0.15, 0.2305], [0.19, 0.12, 0.003], { part: 8, slot: 9 });                       // dark opening
  return g;
}

const gradient = () => {
  const t = new THREE.DataTexture(new Uint8Array([90, 165, 255]), 3, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
};

const ANIM = /* glsl */`
attribute vec3 aInfo; attribute vec4 aA; attribute vec4 aB;
const vec3 PV = vec3(0.0, 0.2, 0.0), NECK = vec3(0.0, 0.235, 0.11), SHL = vec3(0.06, 0.225, 0.0), TRT = vec3(0.0, 0.2, -0.17);
mat3 fRotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
mat3 fRotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 fRotZ(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }
void fPiv(inout vec3 p, inout vec3 n, vec3 piv, mat3 m) { p = m * (p - piv) + piv; n = m * n; }
bool fHidden() { return (aB.w > 1.5) != (aInfo.y > 7.5); }       // the bird instance hides the box, the box instance hides the bird
void fAnimate(inout vec3 p, inout vec3 n) {
  float part = aInfo.y, s = aInfo.z;
  if (fHidden()) { p = vec3(0.0); return; }
  if (part > 7.5) return;
  float ph = aA.x, amp = aA.y, fold = aA.z, sweep = aA.w;
  float hy = aB.x, hp = aB.y, stretch = aB.z;
  if (part > 4.5) {                                    // feet: tucked into the belly in flight
    float k = smoothstep(0.3, 0.95, fold);
    p = PV + (p - PV) * (0.001 + 0.999 * k);
    return;
  }
  if (part > 2.5) {                                    // wings
    float side = part < 3.5 ? 1.0 : -1.0;
    float F = fold * (part < 3.5 ? 1.0 - 0.92 * stretch : 1.0);
    float d = abs(p.x) - 0.06;
    vec3 sh = vec3(side * 0.06, 0.225, 0.0);
    float lift = (part < 3.5 ? stretch * 0.55 : 0.0);
    float al = 0.06 + lift * (0.4 + 0.6 * s) + amp * 0.65 * sin(ph - s * 1.1) * (0.3 + 0.9 * s) + 0.02 * sin(ph * 0.5 + s) * (1.0 - amp);
    vec3 v = p - sh, vn = n;
    v = fRotZ(side * al) * v; vn = fRotZ(side * al) * vn;
    float sw = sweep * 1.0 + 0.1 * amp * (1.0 - cos(ph));
    v = fRotY(side * sw) * v; vn = fRotY(side * sw) * vn;
    vec3 sp = sh + v;
    vec3 fp = vec3(side * (0.073 + 0.011 * s + (p.y - 0.225)), 0.2 - 0.03 * s + p.z * 0.42, 0.05 - d * 0.55);   // folded: a sheet on the flank (chord -> height)
    vec3 fn = normalize(vec3(side * n.y, n.z * 0.8, -n.x * 0.3));
    float f = smoothstep(0.0, 1.0, F);
    p = mix(sp, fp, f); n = normalize(mix(vn, fn, f));
  } else if (part > 1.5) {                             // tail: fans out when soaring, closed when perched or in a stoop
    float spread = (1.0 - fold) * (1.0 - 0.75 * sweep);
    p.x *= 1.0 + 0.9 * spread * (0.2 + 0.8 * s);
    fPiv(p, n, TRT, fRotX(-0.3 * fold + 0.05 * sin(ph * 0.5) * (1.0 - fold)));
  } else if (part > 0.5) {                             // head
    fPiv(p, n, NECK, fRotX(hp));
    fPiv(p, n, NECK, fRotY(hy));
  }
  // perched: the whole body (not the feet) pitches nose-up about the centre
  fPiv(p, n, PV, fRotX(-0.62 * fold));
  p.y -= 0.075 * fold;                                 // perched: sit low on the legs (the belly feathers hide the thighs)
}
`;
const COL = /* glsl */`
vec3 fC(float r, float g, float b) { return pow(vec3(r, g, b), vec3(2.2)); }
float fBarW = 0.0, fBarC = 0.0; vec3 fBarCol = vec3(0.0);
vec3 fColor(float nY, vec3 p0) {
  float slot = aInfo.x, s = aInfo.z;
  vec3 slate = fC(0.4, 0.48, 0.6), buff = fC(0.94, 0.85, 0.69), under = fC(0.8, 0.8, 0.82);
  fBarCol = fC(0.15, 0.16, 0.2); fBarW = 0.0;
  if (aB.w > 1.5) { return slot > 8.5 ? fC(0.05, 0.04, 0.04) : mix(fC(0.5, 0.36, 0.22), fC(0.62, 0.47, 0.3), step(0.0, nY)); }
  if (slot < 0.5) {
    float belly = smoothstep(0.4, -0.3, nY);
    fBarW = belly * 0.85 * smoothstep(0.13, 0.08, p0.z); fBarC = p0.z * 44.0;
    return mix(slate, buff, belly);
  }
  if (slot < 1.5) return fC(0.07, 0.08, 0.1);
  if (slot < 2.5) return fC(0.97, 0.95, 0.91);
  if (slot < 4.5) return fC(1.0, 0.76, 0.1);
  if (slot < 5.5) return fC(0.15, 0.17, 0.22);
  if (slot < 6.5) {
    float top = smoothstep(-0.15, 0.25, nY);
    fBarW = (1.0 - top) * 0.75; fBarC = abs(p0.x) * 42.0;
    return mix(under, slate * (1.0 - 0.38 * s), top);
  }
  float top = smoothstep(-0.2, 0.3, nY), band = smoothstep(0.58, 0.7, s) * (1.0 - smoothstep(0.86, 0.96, s));
  fBarW = 0.75 * (1.0 - band); fBarC = p0.z * 46.0;
  vec3 c = mix(mix(buff * 0.95, slate, top), fC(0.09, 0.1, 0.13), band);
  return mix(c, mix(buff, slate, top * 0.5) * 1.05, smoothstep(0.96, 1.0, s));
}
`;

export function falconMaterial() {
  const m = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: gradient() });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vQCol; varying vec2 vBar; varying vec3 vBarCol;\n' + ANIM + COL + sh.vertexShader
      .replace('#include <beginnormal_vertex>', `vec3 objectNormal = vec3(normal); vec3 _pp = position; float _ny = normal.y; vec3 _p0 = position; fAnimate(_pp, objectNormal);
        #ifdef USE_TANGENT
        vec3 objectTangent = vec3(tangent.xyz);
        #endif`)
      .replace('#include <begin_vertex>', 'vec3 transformed = _pp; vQCol = fColor(_ny, _p0); vBar = vec2(fBarW, fBarC); vBarCol = fBarCol;');
    sh.fragmentShader = 'varying vec3 vQCol; varying vec2 vBar; varying vec3 vBarCol;\n' + sh.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\n diffuseColor.rgb *= vQCol; diffuseColor.rgb = mix(diffuseColor.rgb, vBarCol, vBar.x * smoothstep(0.42, 0.5, fract(vBar.y)) * 0.65);');
  };
  m.customProgramCacheKey = () => 'life-falcon-1';
  return m;
}
export function falconHullMaterial(thick = 0.006) {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.BackSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vQCol;\n' + ANIM + COL + sh.vertexShader
      .replace('#include <beginnormal_vertex>', `vec3 objectNormal = vec3(normal); vec3 _pp = position; float _ny = normal.y; vec3 _p0 = position; fAnimate(_pp, objectNormal);
        float _th = (aInfo.y > 2.5 && aInfo.y < 4.5) ? ${(thick * 0.55).toFixed(4)} : ${thick.toFixed(4)};
        _pp += normalize(objectNormal) * _th;
        if (fHidden() || aInfo.x > 8.5) _pp = vec3(0.0);
        #ifdef USE_TANGENT
        vec3 objectTangent = vec3(tangent.xyz);
        #endif`)
      .replace('#include <begin_vertex>', 'vec3 transformed = _pp; vQCol = fColor(_ny, _p0) * 0.3;');
    sh.fragmentShader = 'varying vec3 vQCol;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb = vQCol;');
  };
  m.customProgramCacheKey = () => 'life-falcon-hull-' + thick;
  return m;
}

// two InstancedMeshes (body + outline hull) sharing geometry, instance matrices and the two pose attributes
export function createFalconMeshes(max) {
  const b = build(), geo = b.geometry();
  const aA = new THREE.InstancedBufferAttribute(new Float32Array(4 * max), 4).setUsage(THREE.DynamicDrawUsage);
  const aB = new THREE.InstancedBufferAttribute(new Float32Array(4 * max), 4).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('aA', aA); geo.setAttribute('aB', aB);
  const body = new THREE.InstancedMesh(geo, falconMaterial(), max);
  body.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const hull = new THREE.InstancedMesh(geo, falconHullMaterial(), max);
  hull.instanceMatrix = body.instanceMatrix;
  for (const m of [body, hull]) { m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false; m.count = 0; m.name = 'falcons'; }
  return { body, hull, aA, aB, tris: b.tris };
}
