// UC Berkeley 3D: the crowd, in the "toon / cel-shaded" style chosen from the pedestrian lab (peoplelab/).
// Big heads, chunky limbs, 3-band toon lighting, an inverted-hull outline (a second InstancedMesh sharing the same
// geometry, instance matrices and attributes) and a <=150-triangle far LOD. It keeps the old people contract: ONE
// instanced geometry with the per-instance attributes aAnim (phase, stride amplitude, pose, height) and aLook (shirt
// rgb24, pants rgb24, skin*16+hair, backpack colour index). Everything else about a person (hair style, cap, tote,
// skirt, jacket, sleeves, shorts, body width, accent colour, shoes) is derived in the vertex shader from a hash of the
// look, so a given look is always the same person and the rest of life/ needs no new data.
export const G = { PACK: 1, TOTE: 2, CAP: 3, SKIRT: 4, JACKET: 5, LONG: 6, SHORTS: 7 };
export const hairGate = (mask, noCap = false) => 16 + mask + (noCap ? 32 : 0);   // hair styles: 0 short, 1 long, 2 bun, 3 curls
const lin = (hex) => { const f = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return [f((hex >> 16) & 255), f((hex >> 8) & 255), f(hex & 255)]; };

const legPair = (g, f) => { for (const [side, part] of [[1, 1], [-1, 2]]) f(side, part); };
class B {
  constructor() { this.P = []; this.N = []; this.I = []; this.S = []; this.F = []; this.TG = []; }
  get tris() { return this.I.length / 3; }
  // pts [[x,y,z]], tris [[a,b,c]], vs per-vertex slot, vg per-vertex weld group
  add(pts, tris, vs, vg, o = {}) {
    const tf = o.tf || {};
    const sc = tf.s || [1, 1, 1], tp = tf.p || [0, 0, 0], crx = Math.cos(tf.rx || 0), srx = Math.sin(tf.rx || 0);
    const P = pts.map(p => { const x = p[0] * sc[0], y = p[1] * sc[1], z = p[2] * sc[2]; return [x + tp[0], y * crx - z * srx + tp[1], y * srx + z * crx + tp[2]]; });
    const c = [0, 0, 0]; for (const p of P) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; } c[0] /= P.length; c[1] /= P.length; c[2] /= P.length;
    const part = o.part || 0, gate = o.gate || 0, fix = lin(o.fix ?? 0x111114);
    const T = tris.map(([a, b, cc]) => {
      const A = P[a], Bp = P[b], C = P[cc];
      const nx = (Bp[1] - A[1]) * (C[2] - A[2]) - (Bp[2] - A[2]) * (C[1] - A[1]);
      const ny = (Bp[2] - A[2]) * (C[0] - A[0]) - (Bp[0] - A[0]) * (C[2] - A[2]);
      const nz = (Bp[0] - A[0]) * (C[1] - A[1]) - (Bp[1] - A[1]) * (C[0] - A[0]);
      const fx = (A[0] + Bp[0] + C[0]) / 3 - c[0], fy = (A[1] + Bp[1] + C[1]) / 3 - c[1], fz = (A[2] + Bp[2] + C[2]) / 3 - c[2];
      return (nx * fx + ny * fy + nz * fz) < 0 ? [a, cc, b] : [a, b, cc];
    }).filter(([a, b, cc]) => a !== b && b !== cc && a !== cc);
    const base = this.P.length / 3;
    const push = (p, n, s) => { this.P.push(...p); this.N.push(...n); this.S.push(s, part, gate); this.F.push(...fix); };
    const fn = (A, Bp, C) => [(Bp[1] - A[1]) * (C[2] - A[2]) - (Bp[2] - A[2]) * (C[1] - A[1]), (Bp[2] - A[2]) * (C[0] - A[0]) - (Bp[0] - A[0]) * (C[2] - A[2]), (Bp[0] - A[0]) * (C[1] - A[1]) - (Bp[1] - A[1]) * (C[0] - A[0])];
    if (o.flat) {
      let k = base;
      for (const [a, b, cc] of T) {
        const n = fn(P[a], P[b], P[cc]); const l = Math.hypot(...n) || 1; const nn = n.map(x => x / l);
        push(P[a], nn, vs[a]); push(P[b], nn, vs[b]); push(P[cc], nn, vs[cc]);
        this.I.push(k, k + 1, k + 2); k += 3; this.TG.push(gate);
      }
    } else {
      const key = (i) => vg[i] + ':' + P[i].map(x => Math.round(x * 5000)).join(',');
      const acc = new Map();
      for (const [a, b, cc] of T) {
        const n = fn(P[a], P[b], P[cc]);
        for (const i of [a, b, cc]) { const k = key(i); const e = acc.get(k) || [0, 0, 0]; e[0] += n[0]; e[1] += n[1]; e[2] += n[2]; acc.set(k, e); }
      }
      for (let i = 0; i < P.length; i++) {
        const e = acc.get(key(i)) || [0, 1, 0]; const l = Math.hypot(...e) || 1;
        push(P[i], [e[0] / l, e[1] / l, e[2] / l], vs[i]);
      }
      for (const [a, b, cc] of T) { this.I.push(base + a, base + b, base + cc); this.TG.push(gate); }
    }
  }
  // rings: [{y, rx, rz, cx, cz}], per-interval slots; closed with caps unless capTop/capBot === false
  tube(rings, seg, o = {}) {
    const pts = [], vs = [], vg = [], tris = [];
    const slotOf = (i) => Array.isArray(o.slots) ? o.slots[i] : (o.slot ?? 0);
    const mk = (r, s, grp = 0) => {
      const deg = r.rx < 1e-5 && r.rz < 1e-5, st = pts.length, n = deg ? 1 : seg;
      for (let j = 0; j < n; j++) { const a = j / seg * Math.PI * 2; pts.push([(r.cx || 0) + r.rx * Math.sin(a), r.y, (r.cz || 0) + r.rz * Math.cos(a)]); vs.push(s); vg.push(grp); }
      return { st, deg };
    };
    const nI = rings.length - 1;
    for (let i = 0; i < nI; i++) {
      const A = mk(rings[i], slotOf(i)), Bq = mk(rings[i + 1], slotOf(i));
      for (let j = 0; j < seg; j++) {
        const j1 = (j + 1) % seg;
        const a0 = A.st + (A.deg ? 0 : j), a1 = A.st + (A.deg ? 0 : j1), b0 = Bq.st + (Bq.deg ? 0 : j), b1 = Bq.st + (Bq.deg ? 0 : j1);
        if (!Bq.deg) tris.push([a0, b0, b1]);
        if (!A.deg) tris.push([a0, b1, a1]);
      }
    }
    const cap = (r, s, grp) => {
      if (r.rx < 1e-5 && r.rz < 1e-5) return;
      const c = mk(r, s, grp);
      for (let j = 1; j < seg - 1; j++) tris.push([c.st, c.st + j, c.st + j + 1]);
    };
    if (o.capBot !== false) cap(rings[0], slotOf(0), 1);
    if (o.capTop !== false) cap(rings[nI], slotOf(nI - 1), 2);
    this.add(pts, tris, vs, vg, o);
  }
  ellipsoid(rx, ry, rz, nLat, seg, o = {}) {
    const rings = [];
    for (let k = 0; k <= nLat; k++) {
      const th = Math.PI * k / nLat, s = (k === 0 || k === nLat) ? 0 : Math.sin(th);
      rings.push({ y: -ry * Math.cos(th), rx: rx * s, rz: rz * s });
    }
    this.tube(rings, seg, { ...o, capBot: false, capTop: false });
  }
  // box with optional different top rectangle: b/t = [x0,x1,z0,z1]
  hexa(b, t, y0, y1, o = {}) {
    const pts = [[b[0], y0, b[2]], [b[1], y0, b[2]], [b[1], y0, b[3]], [b[0], y0, b[3]], [t[0], y1, t[2]], [t[1], y1, t[2]], [t[1], y1, t[3]], [t[0], y1, t[3]]];
    const q = [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
    const tris = []; for (const [a, b2, c, d] of q) tris.push([a, b2, c], [a, c, d]);
    this.add(pts, tris, pts.map(() => o.slot ?? 0), pts.map(() => 0), { ...o, flat: true });
  }
  box(sx, sy, sz, o = {}) {
    this.hexa([-sx / 2, sx / 2, -sz / 2, sz / 2], [-sx / 2, sx / 2, -sz / 2, sz / 2], -sy / 2, sy / 2, o);
  }
  raw(pts, tris, o = {}) { this.add(pts, tris, pts.map(() => o.slot ?? 0), pts.map(() => 0), { ...o, flat: o.flat ?? true }); }
  geometry(THREE) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('aInfo', new THREE.Float32BufferAttribute(this.S, 3));
    g.setAttribute('aFix', new THREE.Float32BufferAttribute(this.F, 3));
    g.setIndex(this.I); g.computeBoundingSphere();
    g.boundingSphere.radius += 0.6;
    return g;
  }
}


// far LOD (<=150 tris): chunky silhouette with the same slots, parts and gates as the full model
function buildLOD(c) {
  const g = new B(); const S = 6;
  for (const [side, part] of [[1, 1], [-1, 2]]) {
    const x = c.legX * side;
    g.tube([{ y: 0.02, rx: c.legR * 0.8, rz: c.legR * 0.9 }, { y: c.hip, rx: c.legR * 1.15, rz: c.legR * 1.15 }], 5, { slot: 8, part, capTop: false, tf: { p: [x, 0, 0] }, flat: true });
    g.tube([{ y: 0.02, rx: c.legR * 0.9, rz: c.legR * 1.5, cz: 0.04 }, { y: c.legR * 0.8, rx: c.legR * 0.9, rz: c.legR * 1.5, cz: 0.04 }], 4, { slot: 4, part, capTop: false, capBot: false, tf: { p: [x, 0, 0] }, flat: true });
  }
  g.tube([{ y: c.hip - 0.02, rx: c.torsoX, rz: c.torsoZ }, { y: c.sh + 0.03, rx: c.torsoX * 1.1, rz: c.torsoZ }, { y: c.sh + 0.07, rx: c.torsoX * 0.35, rz: c.torsoZ * 0.5 }], S, { slot: 9, capBot: false, flat: true });
  for (const [side, part] of [[1, 3], [-1, 4]]) {
    const x = c.armX * side;
    g.tube([{ y: c.sh + 0.02, rx: c.armR, rz: c.armR }, { y: c.hip - 0.06, rx: c.armR * 0.8, rz: c.armR * 0.8 }], 4, { slots: [7], part, capBot: false, tf: { p: [x, 0, 0] }, flat: true });
  }
  g.ellipsoid(c.hx, c.hy, c.hx, 2, 6, { slot: 2, tf: { p: [0, c.headY, 0] }, flat: true });
  g.ellipsoid(c.hx * 1.08, c.hy * 0.85, c.hx * 1.08, 2, 6, { slot: 3, gate: hairGate(1 | 2 | 4 | 8, true), tf: { p: [0, c.headY + c.hy * 0.28, -0.01] }, flat: true });
  g.box(c.torsoX * 1.5, c.sh - c.hip - 0.1, c.torsoZ, { slot: 5, gate: G.PACK, tf: { p: [0, (c.sh + c.hip) / 2, -c.torsoZ - 0.03] } });
  g.tube([{ y: c.hip + 0.02, rx: c.torsoX, rz: c.torsoZ }, { y: c.hip - 0.35, rx: c.torsoX * 1.5, rz: c.torsoZ * 1.7 }], 6, { slot: 1, gate: G.SKIRT, flat: true, capTop: false, capBot: false });
  return g;
}

function toonBuild() {
  const g = new B();
  legPair(g, (s, part) => {
    const x = 0.08 * s;
    g.tube([{ y: 0.06, rx: 0.056, rz: 0.058 }, { y: 0.24, rx: 0.066, rz: 0.068 }, { y: 0.42, rx: 0.074, rz: 0.076 }, { y: 0.62, rx: 0.072, rz: 0.09 }], 8,
      { slots: [8, 8, 1], part, capBot: false, capTop: false, tf: { p: [x, 0, 0] } });
    g.ellipsoid(0.07, 0.06, 0.125, 3, 8, { slot: 4, part, tf: { p: [x, 0.06, 0.04] } });
  });
  g.tube([{ y: 0.54, rx: 0.19, rz: 0.125 }, { y: 0.78, rx: 0.16, rz: 0.11 }, { y: 1.0, rx: 0.19, rz: 0.125 }, { y: 1.1, rx: 0.12, rz: 0.09 }], 8, { slot: 9, capBot: false, capTop: false });
  g.ellipsoid(0.17, 0.185, 0.17, 4, 10, { slot: 2, tf: { p: [0, 1.3, 0.0] } });                                                     // big head
  for (const s of [-1, 1]) g.ellipsoid(0.024, 0.04, 0.014, 2, 8, { slot: 6, fix: 0x1b1a22, tf: { p: [0.07 * s, 1.31, 0.158] } });   // eyes
  g.ellipsoid(0.185, 0.17, 0.185, 3, 8, { slot: 3, gate: hairGate(7, true), tf: { p: [0, 1.375, -0.02] } });
  g.tube([{ y: 1.42, rx: 0.17, rz: 0.1, cz: -0.1 }, { y: 1.18, rx: 0.17, rz: 0.08, cz: -0.125 }, { y: 0.98, rx: 0.12, rz: 0.06, cz: -0.1 }], 6, { slot: 3, gate: hairGate(2), capTop: false, capBot: false });
  g.ellipsoid(0.07, 0.07, 0.07, 3, 6, { slot: 3, gate: hairGate(4), tf: { p: [0, 1.56, -0.1] } });
  g.ellipsoid(0.235, 0.22, 0.225, 3, 8, { slot: 3, gate: hairGate(8, true), tf: { p: [0, 1.36, 0] } });
  g.ellipsoid(0.19, 0.1, 0.195, 3, 6, { slot: 5, gate: G.CAP, tf: { p: [0, 1.45, -0.01] } });
  g.hexa([-0.17, 0.17, 0.0, 0.17], [-0.17, 0.17, 0.0, 0.17], -0.007, 0.007, { slot: 5, gate: G.CAP, tf: { p: [0, 1.42, 0.14], rx: 0.15 } });
  legPair(g, (s, part) => {
    const x = 0.225 * s; const pp = part + 2;
    g.tube([{ y: 1.0, rx: 0.06, rz: 0.06 }, { y: 0.9, rx: 0.066, rz: 0.066 }, { y: 0.78, rx: 0.056, rz: 0.056 }, { y: 0.64, rx: 0.052, rz: 0.052 }], 6,
      { slots: [9, 7, 7], part: pp, capBot: false, tf: { p: [x, 0, 0] } });
    g.ellipsoid(0.055, 0.058, 0.05, 2, 8, { slot: 2, part: pp, tf: { p: [x, 0.6, 0] } });
  });
  g.ellipsoid(0.15, 0.2, 0.09, 3, 8, { slot: 5, gate: G.PACK, tf: { p: [0, 0.85, -0.2] } });
  g.ellipsoid(0.05, 0.14, 0.14, 2, 6, { slot: 5, gate: G.TOTE, tf: { p: [-0.33, 0.55, 0.02] } });
  g.tube([{ y: 0.64, rx: 0.012, rz: 0.012, cx: -0.33 }, { y: 1.05, rx: 0.012, rz: 0.012, cx: -0.2 }], 3, { slot: 5, gate: G.TOTE, capTop: false, capBot: false });
  g.tube([{ y: 0.62, rx: 0.165, rz: 0.12 }, { y: 0.32, rx: 0.27, rz: 0.22 }], 10, { slot: 1, gate: G.SKIRT, capTop: false, capBot: false });
  return g;
}
const toonLodBuild = () => buildLOD({ legX: 0.085, legR: 0.07, hip: 0.62, torsoX: 0.17, torsoZ: 0.115, sh: 1.04, armX: 0.225, armR: 0.058, hx: 0.17, hy: 0.185, headY: 1.3 });


// ---------------------------------------------------------------- exports for meshes.js / life.js
export function personGeometry(THREE) { return toonBuild().geometry(THREE); }
export const personBuilder = () => toonBuild();     // the raw builder (P, N, I, S = slot/part/gate per vertex, F = fixed colours, TG = gate per triangle), for the player body
export function personLodGeometry(THREE) { return toonLodBuild().geometry(THREE); }
export const personTriangles = () => ({ full: toonBuild().tris, lod: toonLodBuild().tris });

// ---------------------------------------------------------------- shader
// rig (toon proportions): hip 0.62, knee 0.34, shoulder 1.04, elbow 0.80; the model is 1.075x the old 1.77 m person at scale 1
const ANIM = /* glsl */`
attribute vec3 aInfo; attribute vec3 aFix; attribute vec4 aAnim; attribute vec4 aLook;
const float HIP = 0.62, KNEE = 0.34, SHO = 1.04, ELB = 0.80, SW = 0.40, KS = 1.075;
mat3 tRotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
float tHash(float k) { return fract(sin(aLook.x * 1.7e-4 + aLook.y * 9.1e-5 + aLook.z * 3.7 + k * 19.31) * 43758.5453); }
bool tGateOk(float hs, float pack, float tote, float cap, float skirt, float jacket, float lng, float shorts) {
  float g = aInfo.z;
  if (g < 0.5) return true;
  if (g > 47.5) { g -= 32.0; if (cap > 0.5) return false; }
  if (g > 15.5) return mod(floor((g - 16.0) / exp2(hs)), 2.0) > 0.5;
  if (g < 1.5) return pack > 0.5;
  if (g < 2.5) return tote > 0.5;
  if (g < 3.5) return cap > 0.5;
  if (g < 4.5) return skirt > 0.5;
  if (g < 5.5) return jacket > 0.5;
  if (g < 6.5) return lng > 0.5;
  return shorts > 0.5;
}
// e-scooter rider: the trunk leans RLEAN forward about the hips and each arm is put on its grip by two-bone IK
// (shoulder > elbow 0.24 > centre of the fist 0.20, model units). The grip is the handlebar of life/meshes.js's scooter
// (centre y 1.06, z 0.49, ends at x +-0.25; fist centre at x +-0.19; the rider is pitched with the scooter by its matrix),
// taken into this person's model units (the rider stands on the deck, 0.15 m up; scale aAnim.w * KS, xz also the
// per-person width factor; the 3.8 cm ride drop is undone) and into the unleaned trunk frame. Same solution as
// player.js handsOnBar: elbow in the plane of shoulder, fist and a pole outwards / down / back; both bones share the hinge.
const float RLEAN = 0.26;      // reach: 0.79-0.95 of the arm for every person size and width
void tRideArm(inout vec3 p, inout vec3 n, float side) {
  float m = aAnim.w * KS, sx = 0.95 + 0.14 * tHash(8.0);
  vec3 T = vec3(side * 0.19 / (m * sx), (1.06 - 0.15) / m + 0.038, 0.49 / (m * sx));
  mat3 ul = tRotX(-RLEAN);
  T.y -= HIP; T = ul * T; T.y += HIP;
  vec3 S = vec3(side * 0.225, SHO, 0.0), D = T - S;
  const float L1 = SHO - ELB, L2 = ELB - 0.60;
  float d0 = length(D); vec3 u = D / max(d0, 1e-4);
  float d = clamp(d0, abs(L1 - L2) + 0.01, (L1 + L2) * 0.9995);
  float a = (L1 * L1 - L2 * L2 + d * d) / (2.0 * d), h = sqrt(max(0.0, L1 * L1 - a * a));
  vec3 pole = ul * vec3(side, -0.6, -0.35); pole = normalize(pole - dot(pole, u) * u);
  vec3 E = S + u * a + pole * h, u1 = normalize(E - S), u2 = normalize(S + u * d - E), hn = normalize(cross(u, pole));
  mat3 R1 = mat3(hn, -u1, cross(hn, -u1));
  float phi = atan(-dot(cross(hn, -u1), u2), dot(u1, u2));
  float w = 1.0 - smoothstep(ELB - 0.06, ELB + 0.06, p.y);
  mat3 re = tRotX(phi * w); p.y -= ELB; p = re * p; p.y += ELB; n = re * n;
  p = S + R1 * (p - S); n = R1 * n;
}
void tAnimate(inout vec3 p, inout vec3 n) {
  float part = aInfo.y, ph = aAnim.x, amp = aAnim.y, pose = aAnim.z, sw = sin(ph);
  bool sit1 = pose > 0.5 && pose < 1.5, ride = pose > 1.5 && pose < 2.5, sit3 = pose > 2.5 && pose < 3.5, cheer = pose > 3.5 && pose < 4.5, rub = pose > 4.5;   // 5: both hands out, rubbing the 4.0 ball
#ifdef HERO
  { float bel = smoothstep(0.58, 0.72, p.y) * (1.0 - smoothstep(1.02, 1.16, p.y)); p.xz *= 1.0 + 0.2 * bel; }   // heavy-set
#endif
  if (part > 0.5) {
    float side = mod(part, 2.0) > 0.5 ? 1.0 : -1.0;
    if (part < 2.5) {
      float a = sit1 ? -1.45 + side * 0.06 : sit3 ? -1.5 : side * amp * SW * sw;
      float k = sit3 ? 1.45 : sit1 ? 0.0 : amp * 1.05 * max(0.0, -side * cos(ph));
      // riding an e-scooter: left foot forward (shin upright, knee bent), right foot ~0.35 m behind it, turned out 34 deg
      // and flattened at the ankle; both legs drawn in towards the deck's centre line; the body drops 3.8 cm (below)
      if (ride) { a = side > 0.0 ? -0.5 : 0.22; k = side > 0.0 ? 0.5 : 0.18; }
      if (ride && side < 0.0) {
        float wf = 1.0 - smoothstep(0.07, 0.13, p.y), cy = cos(-0.6 * wf), sy = sin(-0.6 * wf);
        vec3 q = p - vec3(-0.08, 0.07, 0.0);
        q = vec3(cy * q.x + sy * q.z, q.y, -sy * q.x + cy * q.z); n = vec3(cy * n.x + sy * n.z, n.y, -sy * n.x + cy * n.z);
        mat3 rf = tRotX(-0.4 * wf); q = rf * q; n = rf * n;
        p = q + vec3(-0.08, 0.07, 0.0);
      }
      float w = 1.0 - smoothstep(KNEE - 0.07, KNEE + 0.07, p.y);
      mat3 rk = tRotX(k * w); p.y -= KNEE; p = rk * p; p.y += KNEE; n = rk * n;
      mat3 rh = tRotX(a); p.y -= HIP; p = rh * p; p.y += HIP; n = rh * n;
      if (ride) {
        float cz = cos(-0.12 * side), sz = sin(-0.12 * side);
        vec3 q = p - vec3(side * 0.08, HIP, 0.0);
        q = vec3(cz * q.x - sz * q.y, sz * q.x + cz * q.y, q.z); n = vec3(cz * n.x - sz * n.y, sz * n.x + cz * n.y, n.z);
        p = q + vec3(side * 0.08, HIP, 0.0);
      }
    } else if (ride) {
      tRideArm(p, n, side);
    } else {
      float a = rub ? -2.0 + 0.16 * sin(ph * 2.0 + side * 1.6) : cheer ? -2.75 - 0.35 * sin(ph * 2.0 + side * 1.4) * amp : ride ? -0.95 : (sit1 || sit3) ? -0.45 : -side * amp * SW * 0.9 * sw;
      float e = rub ? -0.35 + 0.12 * cos(ph * 2.0 + side * 1.6) : cheer ? -0.3 : (ride || sit1 || sit3) ? -0.5 : -amp * (0.18 + 0.55 * max(0.0, -a / SW));
      float w = 1.0 - smoothstep(ELB - 0.06, ELB + 0.06, p.y);
      mat3 re = tRotX(e * w); p.y -= ELB; p = re * p; p.y += ELB; n = re * n;
      mat3 rs = tRotX(a); p.y -= SHO; p = rs * p; p.y += SHO; n = rs * n;
    }
  }
  if (ride && (part < 0.5 || part > 2.5)) {
    float wl = part > 2.5 ? 1.0 : smoothstep(HIP - 0.04, HIP + 0.1, p.y);
    mat3 rl = tRotX(RLEAN * wl); p.y -= HIP; p = rl * p; p.y += HIP; n = rl * n;
  }
  if (sit1) p.y -= 0.53; else if (sit3) p.y -= 0.19; else if (ride) p.y -= 0.038; else p.y -= amp * HIP * (1.0 - cos(SW * sw));
  float r1 = tHash(1.0);
  float hs = r1 < 0.36 ? 0.0 : r1 < 0.64 ? 1.0 : r1 < 0.80 ? 2.0 : r1 < 0.90 ? 3.0 : 0.0;
  float pack = aLook.w > 0.5 ? 1.0 : 0.0;
  float cap = tHash(2.0) < 0.16 ? 1.0 : 0.0;
  float tote = (pack < 0.5 && tHash(3.0) < 0.22) ? 1.0 : 0.0;
  float skirt = ((hs > 0.5 && hs < 2.5) && tHash(4.0) < 0.1) ? 1.0 : 0.0;
  float jacket = tHash(5.0) < 0.3 ? 1.0 : 0.0, lng = tHash(6.0) < 0.4 ? 1.0 : 0.0, shorts = (skirt < 0.5 && tHash(7.0) < 0.15) ? 1.0 : 0.0;
#ifdef HERO
  hs = 1.0; pack = 0.0; cap = 0.0; tote = 0.0; skirt = 0.0; jacket = 0.0; lng = 0.0; shorts = 0.0;   // the Hell Yeah guy: long hair, short sleeves, no bag
#endif
  if (!tGateOk(hs, pack, tote, cap, skirt, jacket, lng, shorts)) p = vec3(0.0);
  p.xz *= 0.95 + 0.14 * tHash(8.0);
  p *= aAnim.w * KS;
  tJ = jacket + 2.0 * lng + 4.0 * shorts;
}
`;
const SKINS = 'vec3(1.0, 0.839, 0.722), vec3(0.949, 0.706, 0.549), vec3(0.847, 0.58, 0.416), vec3(0.663, 0.435, 0.298), vec3(0.478, 0.29, 0.188), vec3(0.333, 0.2, 0.122)';
const COL = /* glsl */`
vec3 tSrgb(float f) { return pow(vec3(floor(f / 65536.0), mod(floor(f / 256.0), 256.0), mod(f, 256.0)) / 255.0, vec3(2.2)); }
vec3 tSat(vec3 c, float s) { float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); return mix(vec3(l), c, s); }
vec3 tPal(int i, vec3 a, vec3 b, vec3 c, vec3 d, vec3 e, vec3 f) { return i == 0 ? a : i == 1 ? b : i == 2 ? c : i == 3 ? d : i == 4 ? e : f; }
vec3 tColor() {
  float slot = aInfo.x, jacket = mod(tJ, 2.0), lng = mod(floor(tJ / 2.0), 2.0), shorts = floor(tJ / 4.0);
  int sk = int(floor(aLook.z / 16.0)), hr = int(mod(aLook.z, 16.0));
  vec3 skin = pow(tPal(sk, ${SKINS}), vec3(2.2));
  if (slot > 1.5 && slot < 2.5) return skin;
  vec3 shirt = tSat(tSrgb(aLook.x), 1.2), pants = tSat(tSrgb(aLook.y), 1.1);
  int ai = int(tHash(9.0) * 5.99);
  vec3 acc = pow(tPal(ai, vec3(1.0, 0.353, 0.373), vec3(0.247, 0.663, 1.0), vec3(1.0, 0.69, 0.18), vec3(0.212, 0.769, 0.478), vec3(0.702, 0.302, 0.941), vec3(1.0, 0.435, 0.694)), vec3(2.2));
  if (slot < 0.5) return shirt;
  if (slot < 1.5) return pants;
  if (slot < 3.5) return pow(tPal(hr, vec3(0.165, 0.133, 0.188), vec3(0.42, 0.239, 0.118), vec3(0.639, 0.353, 0.141), vec3(0.949, 0.784, 0.294), vec3(0.722, 0.722, 0.784), vec3(0.851, 0.29, 0.169)), vec3(2.2));
  if (slot < 4.5) { int si = int(tHash(10.0) * 2.99); return pow(si == 0 ? vec3(0.173, 0.243, 0.439) : si == 1 ? vec3(1.0) : vec3(0.91, 0.314, 0.227), vec3(2.2)); }
  if (slot < 5.5) {
    if (aInfo.z > 0.5 && aInfo.z < 1.5) return tPal(int(mod(aLook.w, 6.0)), vec3(0.1, 0.1, 0.12), vec3(0.08, 0.16, 0.35), vec3(0.45, 0.08, 0.08), vec3(0.15, 0.3, 0.18), vec3(0.85, 0.65, 0.15), vec3(0.4, 0.4, 0.42));
    return acc;
  }
  if (slot < 6.5) return aFix;
  if (slot < 7.5) return (lng + jacket > 0.5) ? (jacket > 0.5 ? acc : shirt) : skin;
  if (slot < 8.5) return shorts > 0.5 ? skin : pants;
  if (slot > 9.5) return slot < 10.5 ? vec3(1.0) : aFix;      // 10: the printed shirt patch (hero only), 11: fixed-colour extras (hero)
  return jacket > 0.5 ? acc : shirt;
}
`;
const gradient = (THREE) => {
  const t = new THREE.DataTexture(new Uint8Array([85, 160, 255]), 3, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
};
// 3-band toon lighting; skin (the face) is held at the mid band or lighter even where the sun is blocked
export function personMaterial(THREE, heroTex = null) {
  const m = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: gradient(THREE) });
  if (heroTex) m.defines = { HERO: 1 };
  m.onBeforeCompile = (sh) => {
    if (heroTex) sh.uniforms.tHY = { value: heroTex };
    sh.vertexShader = 'varying vec3 vTCol;\nvarying float vTFace;\nfloat tJ;\n' + (heroTex ? 'varying vec3 vHY;\nattribute vec2 aUv;\n' : '') + ANIM + COL + sh.vertexShader
      .replace('#include <beginnormal_vertex>', `vec3 objectNormal = vec3(normal); vec3 _pp = position; tAnimate(_pp, objectNormal);
        #ifdef USE_TANGENT
        vec3 objectTangent = vec3(tangent.xyz);
        #endif`)
      .replace('#include <begin_vertex>', 'vec3 transformed = _pp; vTCol = tColor(); vTFace = (aInfo.x > 1.5 && aInfo.x < 2.5) ? 1.0 : 0.0;' + (heroTex ? ' vHY = vec3(aUv, aInfo.x);' : ''));
    sh.fragmentShader = 'varying vec3 vTCol;\nvarying float vTFace;\n' + (heroTex ? 'varying vec3 vHY;\nuniform sampler2D tHY;\n' : '') + sh.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= vTCol;' + (heroTex ? '\n if (vHY.z > 9.5 && vHY.z < 10.5) { vec4 tx = texture2D(tHY, vHY.xy); if (tx.a < 0.5) discard; diffuseColor.rgb = tx.rgb; }' : ''))
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
        if (vTFace > 0.5) reflectedLight.directDiffuse = max(reflectedLight.directDiffuse, diffuseColor.rgb * directionalLights[0].color * RECIPROCAL_PI * 0.72);
        #endif`);
  };
  m.customProgramCacheKey = () => heroTex ? 'life-toon-person-hero-1' : 'life-toon-person-1';
  return m;
}
// the outline: back faces pushed out along the (animated) normal, a dark version of the person's colour, lit by the scene
// (Lambert) so it dims with dusk and night instead of glowing
export function personHullMaterial(THREE, thick = 0.02, hero = false) {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.BackSide });
  if (hero) m.defines = { HERO: 1 };
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vTCol;\nfloat tJ;\n' + ANIM + COL + sh.vertexShader
      .replace('#include <beginnormal_vertex>', `vec3 objectNormal = vec3(normal); vec3 _pp = position; tAnimate(_pp, objectNormal);
        _pp += normalize(objectNormal) * ${thick.toFixed(4)};
        if ((aInfo.x > 5.5 && aInfo.x < 6.5) || (aInfo.x > 9.5 && aInfo.x < 10.5)) _pp = vec3(0.0);        // no outline round the eyes (or the printed patch)
        #ifdef USE_TANGENT
        vec3 objectTangent = vec3(tangent.xyz);
        #endif`)
      .replace('#include <begin_vertex>', 'vec3 transformed = _pp; vTCol = tColor() * 0.3;');
    sh.fragmentShader = 'varying vec3 vTCol;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb = vTCol;');
  };
  m.customProgramCacheKey = () => 'life-toon-hull-' + thick + (hero ? '-hero' : '');
  return m;
}
// an outline mesh that mirrors `mesh` (same geometry, same instance matrices, same count)
export function personHull(THREE, mesh, thick, hero = false) {
  const h = new THREE.InstancedMesh(mesh.geometry, personHullMaterial(THREE, thick, hero), mesh.instanceMatrix.count);
  h.instanceMatrix = mesh.instanceMatrix; h.frustumCulled = false; h.castShadow = false; h.receiveShadow = false; h.count = 0;
  return h;
}

// ---------------------------------------------------------------- the Hell Yeah guy (Telegraph Avenue street character)
// Same toon rig and shader (HERO define: long hair, short sleeves, no bag, heavy-set) plus a grey stubble beard, a red cap in
// his hand (rides on the arm), and a shirt patch with marker scribbles and "HELL YEAH" (a curved decal on the torso, own UVs).
export function heroGeometry(THREE) {
  const g = toonBuild();
  g.ellipsoid(0.13, 0.09, 0.125, 3, 8, { slot: 11, fix: 0x9a9a9f, tf: { p: [0, 1.17, 0.035] } });                  // grey stubble
  g.ellipsoid(0.085, 0.052, 0.085, 3, 8, { slot: 11, fix: 0xd0182e, part: 3, tf: { p: [0.24, 0.575, 0.075] } });    // red cap, crown
  g.hexa([-0.075, 0.075, 0, 0.12], [-0.075, 0.075, 0, 0.12], -0.006, 0.006, { slot: 11, fix: 0xa51024, part: 3, tf: { p: [0.24, 0.55, 0.11], rx: -0.1 } });   // brim
  // shirt patch: an elliptical strip just outside the torso rings (y 0.54 .78 1.0), 9 x 6 quads
  const n0 = g.P.length / 3, NU = 9, NV = 6, uv = [];
  const rr = (y) => y < 0.78 ? [0.19 + (0.16 - 0.19) * (y - 0.54) / 0.24, 0.125 + (0.11 - 0.125) * (y - 0.54) / 0.24] : [0.16 + 0.03 * (y - 0.78) / 0.22, 0.11 + 0.015 * (y - 0.78) / 0.22];
  for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
    const a = (i / NU - 0.5) * 1.5, y = 0.66 + 0.34 * j / NV, [rx, rz] = rr(y), ex = rx + 0.016, ez = rz + 0.016;
    const nx = Math.sin(a) / ex, nz = Math.cos(a) / ez, nl = Math.hypot(nx, nz);
    g.P.push(ex * Math.sin(a), y, ez * Math.cos(a)); g.N.push(nx / nl, 0, nz / nl); g.S.push(10, 0, 0); g.F.push(1, 1, 1);
    uv.push(i / NU, j / NV);
  }
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
    const a = n0 + j * (NU + 1) + i, b = a + 1, c = a + NU + 1, d = c + 1;
    for (const [p, q, r] of [[a, b, c], [b, d, c]]) { g.I.push(p, q, r); g.TG.push(0); }
  }
  const geo = g.geometry(THREE), all = new Float32Array(geo.attributes.position.count * 2);
  all.set(uv, n0 * 2);
  geo.setAttribute('aUv', new THREE.BufferAttribute(all, 2));
  return geo;
}
export function heroTexture(THREE) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const x = c.getContext('2d');
  x.strokeStyle = '#0d0d10'; x.fillStyle = '#0d0d10'; x.lineCap = 'round'; x.lineJoin = 'round';
  let s = 77; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  x.lineWidth = 6;
  for (let k = 0; k < 14; k++) {          // marker scribbles: wavy lines, loops
    x.beginPath(); let px = r() * 256, py = r() * 256; x.moveTo(px, py);
    for (let q = 0; q < 5; q++) { px += (r() - 0.5) * 70; py += (r() - 0.5) * 50; x.lineTo(px, py); }
    x.stroke();
  }
  for (let k = 0; k < 4; k++) { x.beginPath(); x.arc(30 + r() * 196, 20 + r() * 216, 8 + r() * 12, 0, 6.3); x.stroke(); }
  x.save(); x.translate(128, 120); x.rotate(-0.12);
  x.font = 'bold 58px "Marker Felt", "Comic Sans MS", "Segoe Print", cursive'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.lineWidth = 3; x.fillText('HELL', 0, -26); x.fillText('YEAH', 0, 34); x.strokeText('HELL', 0, -26); x.strokeText('YEAH', 0, 34);
  x.restore();
  x.lineWidth = 7; x.beginPath(); x.moveTo(40, 205); x.lineTo(210, 198); x.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
