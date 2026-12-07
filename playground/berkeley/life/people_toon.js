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
void tAnimate(inout vec3 p, inout vec3 n) {
  float part = aInfo.y, ph = aAnim.x, amp = aAnim.y, pose = aAnim.z, sw = sin(ph);
  bool sit1 = pose > 0.5 && pose < 1.5, ride = pose > 1.5 && pose < 2.5, sit3 = pose > 2.5 && pose < 3.5, cheer = pose > 3.5;
  if (part > 0.5) {
    float side = mod(part, 2.0) > 0.5 ? 1.0 : -1.0;
    if (part < 2.5) {
      float a = sit1 ? -1.45 + side * 0.06 : sit3 ? -1.5 : side * amp * SW * sw;
      float k = sit3 ? 1.45 : sit1 ? 0.0 : amp * 1.05 * max(0.0, -side * cos(ph));
      float w = 1.0 - smoothstep(KNEE - 0.07, KNEE + 0.07, p.y);
      mat3 rk = tRotX(k * w); p.y -= KNEE; p = rk * p; p.y += KNEE; n = rk * n;
      mat3 rh = tRotX(a); p.y -= HIP; p = rh * p; p.y += HIP; n = rh * n;
    } else {
      float a = cheer ? -2.75 - 0.35 * sin(ph * 2.0 + side * 1.4) * amp : ride ? -0.95 : (sit1 || sit3) ? -0.45 : -side * amp * SW * 0.9 * sw;
      float e = cheer ? -0.3 : (ride || sit1 || sit3) ? -0.5 : -amp * (0.18 + 0.55 * max(0.0, -a / SW));
      float w = 1.0 - smoothstep(ELB - 0.06, ELB + 0.06, p.y);
      mat3 re = tRotX(e * w); p.y -= ELB; p = re * p; p.y += ELB; n = re * n;
      mat3 rs = tRotX(a); p.y -= SHO; p = rs * p; p.y += SHO; n = rs * n;
    }
  }
  if (sit1) p.y -= 0.53; else if (sit3) p.y -= 0.19; else p.y -= amp * HIP * (1.0 - cos(SW * sw));
  float r1 = tHash(1.0);
  float hs = r1 < 0.36 ? 0.0 : r1 < 0.64 ? 1.0 : r1 < 0.80 ? 2.0 : r1 < 0.90 ? 3.0 : 0.0;
  float pack = aLook.w > 0.5 ? 1.0 : 0.0;
  float cap = tHash(2.0) < 0.16 ? 1.0 : 0.0;
  float tote = (pack < 0.5 && tHash(3.0) < 0.22) ? 1.0 : 0.0;
  float skirt = ((hs > 0.5 && hs < 2.5) && tHash(4.0) < 0.4) ? 1.0 : 0.0;
  float jacket = tHash(5.0) < 0.3 ? 1.0 : 0.0, lng = tHash(6.0) < 0.4 ? 1.0 : 0.0, shorts = (skirt < 0.5 && tHash(7.0) < 0.15) ? 1.0 : 0.0;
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
  return jacket > 0.5 ? acc : shirt;
}
`;
const gradient = (THREE) => {
  const t = new THREE.DataTexture(new Uint8Array([85, 160, 255]), 3, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
};
// 3-band toon lighting; skin (the face) is held at the mid band or lighter even where the sun is blocked
export function personMaterial(THREE) {
  const m = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: gradient(THREE) });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vTCol;\nvarying float vTFace;\nfloat tJ;\n' + ANIM + COL + sh.vertexShader
      .replace('#include <beginnormal_vertex>', `vec3 objectNormal = vec3(normal); vec3 _pp = position; tAnimate(_pp, objectNormal);
        #ifdef USE_TANGENT
        vec3 objectTangent = vec3(tangent.xyz);
        #endif`)
      .replace('#include <begin_vertex>', 'vec3 transformed = _pp; vTCol = tColor(); vTFace = (aInfo.x > 1.5 && aInfo.x < 2.5) ? 1.0 : 0.0;');
    sh.fragmentShader = 'varying vec3 vTCol;\nvarying float vTFace;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= vTCol;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
        if (vTFace > 0.5) reflectedLight.directDiffuse = max(reflectedLight.directDiffuse, diffuseColor.rgb * directionalLights[0].color * RECIPROCAL_PI * 0.72);
        #endif`);
  };
  m.customProgramCacheKey = () => 'life-toon-person-1';
  return m;
}
// the outline: back faces pushed out along the (animated) normal, a dark version of the person's colour, lit by the scene
// (Lambert) so it dims with dusk and night instead of glowing
export function personHullMaterial(THREE, thick = 0.02) {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.BackSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vTCol;\nfloat tJ;\n' + ANIM + COL + sh.vertexShader
      .replace('#include <beginnormal_vertex>', `vec3 objectNormal = vec3(normal); vec3 _pp = position; tAnimate(_pp, objectNormal);
        _pp += normalize(objectNormal) * ${thick.toFixed(4)};
        if (aInfo.x > 5.5 && aInfo.x < 6.5) _pp = vec3(0.0);        // no outline round the eyes
        #ifdef USE_TANGENT
        vec3 objectTangent = vec3(tangent.xyz);
        #endif`)
      .replace('#include <begin_vertex>', 'vec3 transformed = _pp; vTCol = tColor() * 0.3;');
    sh.fragmentShader = 'varying vec3 vTCol;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb = vTCol;');
  };
  m.customProgramCacheKey = () => 'life-toon-hull-' + thick;
  return m;
}
// an outline mesh that mirrors `mesh` (same geometry, same instance matrices, same count)
export function personHull(THREE, mesh, thick) {
  const h = new THREE.InstancedMesh(mesh.geometry, personHullMaterial(THREE, thick), mesh.instanceMatrix.count);
  h.instanceMatrix = mesh.instanceMatrix; h.frustumCulled = false; h.castShadow = false; h.receiveShadow = false; h.count = 0;
  return h;
}
