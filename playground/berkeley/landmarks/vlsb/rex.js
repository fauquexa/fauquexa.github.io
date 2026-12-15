// The atrium's showpieces, hand-built from primitives: the Tyrannosaurus rex cast (UCMP, striding mount, mouth open) and the
// hanging Pteranodon, plus the white spiral stair and gallery rings of the 1990s Life Sciences Addition atrium.
// Local frames: skeleton X forward (head), Y up (0 = plinth top), Z to the animal's left.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { clean, M } from '../doe/lib.js';

const UP = new THREE.Vector3(0, 1, 0);
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
class Acc {
  constructor() { this.m = new Map(); }
  add(k, g) { if (!this.m.has(k)) this.m.set(k, []); this.m.get(k).push(clean(g)); }
  merged() { const o = {}; for (const [k, l] of this.m) { o[k] = mergeGeometries(l, false); } return o; }
}
// tapered rod from a to b
function rod(a, b, r0, r1 = r0, seg = 6) {
  const d = b.clone().sub(a), L = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, L, seg, 1, false);
  g.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()), new THREE.Vector3(1, 1, 1)));
  return g;
}
const ball = (p, r, sx = 1, sy = 1, sz = 1) => new THREE.SphereGeometry(r, 7, 5).applyMatrix4(M(p.x, p.y, p.z, 0, sx, sy, sz));
// box with different cross-sections at its two ends (x from 0 to len), centred on y/z
function wedge(len, h0, h1, w0, w1) {
  const g = new THREE.BoxGeometry(len, 1, 1, 1, 1, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const t = p.getX(i) / len + 0.5; p.setXYZ(i, t * len, p.getY(i) * (h0 + (h1 - h0) * t), p.getZ(i) * (w0 + (w1 - w0) * t)); }
  g.computeVertexNormals(); return g;
}
function place(g, x, y, z, ry = 0, rz = 0, rx = 0) { return g.applyMatrix4(M(x, y, z, ry, 1, 1, 1, rx, rz)); }

// ---- the T. rex cast (UCMP "Wankel rex", VLSB atrium; photos i_trex_mount / _hdr / _vlsb / _ucmp / _parks):
// ~12 m long, hips 3.7 m, striding (left leg forward under the belly, right leg back), back sloping down from the hips to the
// shoulders, S-curved neck rising to a big skull held high and turned to the animal's right (towards the viewer in the photos), jaws wide open; deep ribcage with
// gastralia, tiny two-fingered arms, plate-like ilia, long pubis with its boot, tail held level. Keys: bone, joint (darker), dark
// (skull openings), tooth, steel (support rods).
const quatX = (d) => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.clone().normalize());
// lofted solid along local x from sections [x, top, bottom, halfWidth]; 8-sided rounded-box rings
function loft(secs) {
  const ring = (s) => { const [x, t, b, w] = s, m = (t + b) / 2, h = (t - b) / 2, o = [];
    for (let k = 0; k < 8; k++) { const a = Math.PI * 2 * k / 8, c = Math.cos(a), sn = Math.sin(a); o.push([x, m + h * Math.sign(c) * Math.abs(c) ** 0.6, w * Math.sign(sn) * Math.abs(sn) ** 0.6]); } return o; };
  const R = secs.map(ring), pos = [];
  const tri = (p, q, r) => pos.push(...p, ...q, ...r);
  for (let i = 0; i < R.length - 1; i++) for (let k = 0; k < 8; k++) { const k1 = (k + 1) % 8, a = R[i][k], b = R[i][k1], c = R[i + 1][k1], d = R[i + 1][k]; tri(a, c, b); tri(a, d, c); }
  const cap = (r, back) => { const c = [r[0][0], r.reduce((s, p) => s + p[1], 0) / 8, 0]; for (let k = 0; k < 8; k++) back ? tri(c, r[k], r[(k + 1) % 8]) : tri(c, r[(k + 1) % 8], r[k]); };
  cap(R[0], true); cap(R[R.length - 1], false);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(pos.length / 3 * 2).fill(0), 2)); return g;
}
const lerpSec = (secs, x) => { for (let i = 0; i < secs.length - 1; i++) { const a = secs[i], b = secs[i + 1]; if (x <= b[0]) { const t = Math.max(0, (x - a[0]) / (b[0] - a[0])); return a.map((v, j) => v + (b[j] - v) * t); } } return secs[secs.length - 1]; };

export function buildRex() {
  const A = new Acc();
  const curve = (pts) => new THREE.CatmullRomCurve3(pts.map(p => v3(...p)), false, 'centripetal');
  const tailC = curve([[-6.95, 3.05, 0], [-5.0, 3.3, 0], [-3.0, 3.55, 0], [-1.3, 3.72, 0], [-0.3, 3.78, 0]]);
  const backC = curve([[-0.3, 3.78, 0], [0.6, 3.72, 0], [1.5, 3.52, 0], [2.45, 3.28, 0]]);
  const neckC = curve([[2.45, 3.28, 0], [2.85, 3.33, -0.05], [3.12, 3.6, -0.15], [3.3, 3.88, -0.28], [3.47, 4.02, -0.38]]);   // short, thick, S-curved
  // vertebrae: centrum along the curve, neural spine up, (tail) chevron down and transverse processes
  const column = (C, n, rad, spine, chev, tp) => {
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, p = C.getPointAt(t), T = C.getTangentAt(t), q = quatX(T), L = C.getLength() / n;
      const r = rad(t), M4 = new THREE.Matrix4().compose(p, q, new THREE.Vector3(1, 1, 1));
      A.add(i % 2 ? 'bone' : 'joint', new THREE.CylinderGeometry(r, r * 1.08, L * 0.92, 6).rotateZ(Math.PI / 2).applyMatrix4(M4));
      const hs = spine(t); if (hs > 0.02) A.add('bone', new THREE.BoxGeometry(Math.min(0.16, L * 0.6), hs, 0.06).translate(-0.03, r + hs / 2, 0).applyMatrix4(M4));
      const hc = chev ? chev(t) : 0; if (hc > 0.02) A.add('bone', new THREE.BoxGeometry(0.06, hc, 0.05).translate(0.03, -r - hc / 2, 0).applyMatrix4(M4));
      const w = tp ? tp(t) : 0; if (w > 0.03) A.add('bone', new THREE.BoxGeometry(0.07, 0.03, 2 * (r + w)).applyMatrix4(M4));
    }
  };
  column(tailC, 30, t => 0.05 + 0.13 * t, t => 0.05 + 0.3 * t * t, t => t > 0.12 ? 0.05 + 0.38 * t : 0, t => t > 0.35 ? 0.22 * t : 0);   // thick, tall and with chevrons at the hips; thin at the tip
  column(backC, 12, () => 0.16, t => 0.38 - 0.08 * t, null, () => 0.16);
  column(neckC, 8, t => 0.2 - 0.03 * t, t => 0.22 - 0.1 * t, null, () => 0.16);
  // ribs: 12 pairs from the back vertebrae, deep in front, short at the hips
  for (let i = 0; i < 12; i++) {
    const t = (i + 0.5) / 12, p = backC.getPointAt(t), depth = 0.3 + 1.0 * Math.sin(Math.PI * (0.1 + 0.75 * t)) ** 0.8, wid = 0.28 + 0.38 * Math.sin(Math.PI * Math.min(1, 0.15 + 0.9 * t));
    for (const sz of [-1, 1]) {
      const c = new THREE.CatmullRomCurve3([v3(p.x, p.y - 0.05, sz * 0.12), v3(p.x - 0.04, p.y - 0.18, sz * wid * 0.9), v3(p.x - 0.12, p.y - depth * 0.55, sz * wid), v3(p.x - 0.22, p.y - depth, sz * wid * 0.45)]);
      A.add('bone', new THREE.TubeGeometry(c, 6, 0.06, 4, false));
    }
  }
  // gastralia: V-shaped belly ribs closing the ribcage
  for (let k = 0; k < 9; k++) { const x = 0.55 + k * 0.2, y = 2.42 + 0.03 * k; for (const sz of [-1, 1]) A.add('bone', rod(v3(x, y + 0.08, sz * 0.42), v3(x + 0.14, y - 0.04, sz * 0.02), 0.028, 0.022, 4)); }
  // shoulder girdle and the tiny two-fingered arms
  for (const sz of [-1, 1]) {
    A.add('bone', rod(v3(2.05, 3.3, sz * 0.5), v3(2.45, 2.78, sz * 0.58), 0.08, 0.06, 5));                     // scapula, on the ribcage
    A.add('bone', ball(v3(2.52, 2.7, sz * 0.56), 0.1, 1.2, 1, 0.6));                                           // coracoid
    const sh = v3(2.55, 2.68, sz * 0.58), el = v3(2.66, 2.4, sz * 0.6), wr = v3(2.88, 2.38, sz * 0.56);
    A.add('bone', rod(sh, el, 0.055, 0.045, 5)); A.add('joint', ball(el, 0.055)); A.add('bone', rod(el, wr, 0.04, 0.035, 5));
    for (const dz of [0.03, -0.03]) A.add('tooth', new THREE.ConeGeometry(0.02, 0.11, 4).rotateZ(-2.2).translate(wr.x + 0.05, wr.y - 0.04, wr.z + dz));
  }
  // pelvis: ilium plates over the hips, pubis down and forward to its boot, ischium back
  const il = new THREE.Shape([[-1.0, 3.85], [-0.7, 4.15], [0.1, 4.27], [0.8, 4.18], [1.08, 3.92], [0.85, 3.45], [0.2, 3.32], [-0.6, 3.45]].map(([x, y]) => new THREE.Vector2(x, y)));
  for (const sz of [-1, 1]) {
    A.add('bone', new THREE.ExtrudeGeometry(il, { depth: 0.08, bevelEnabled: false }).translate(0, 0, sz * 0.26 - 0.04));
    A.add('bone', rod(v3(0.25, 3.4, sz * 0.24), v3(0.85, 2.3, sz * 0.12), 0.1, 0.07, 6));                       // pubis
    A.add('bone', rod(v3(-0.2, 3.4, sz * 0.22), v3(-0.95, 2.72, sz * 0.1), 0.09, 0.05, 5));                    // ischium
  }
  A.add('bone', ball(v3(0.82, 2.22, 0), 0.4, 1.6, 0.32, 0.55));                                                 // pubic boot
  // legs: hip, knee, ankle, foot (left leg forward under the belly, right leg striding back)
  const legs = [
    [v3(0.05, 3.42, 0.44), v3(0.95, 2.22, 0.5), v3(0.92, 0.95, 0.55), v3(1.35, 0.2, 0.56)],
    [v3(0.05, 3.42, -0.44), v3(-0.45, 2.25, -0.5), v3(-1.38, 0.98, -0.56), v3(-1.32, 0.2, -0.58)],
  ];
  for (const [h, k, a, f] of legs) {
    const s = Math.sign(h.z);
    A.add('joint', ball(h, 0.24)); A.add('bone', rod(h, k, 0.27, 0.17, 8)); A.add('joint', ball(k, 0.2, 1.1, 1, 1));     // femur (massive)
    A.add('bone', rod(k, a, 0.17, 0.1, 7)); A.add('bone', rod(k.clone().add(v3(-0.08, 0, s * 0.12)), a.clone().add(v3(-0.04, 0.05, s * 0.07)), 0.045, 0.03, 4));   // tibia, fibula
    A.add('joint', ball(a, 0.14, 1.2, 1, 1.3));
    for (const dz of [-0.09, 0, 0.09]) A.add('bone', rod(a.clone().add(v3(0, 0, dz)), f.clone().add(v3(0, 0, dz * 1.4)), 0.07, 0.055, 5));   // metatarsals
    A.add('joint', ball(f, 0.11, 1.4, 0.8, 1.6));
    for (const dz of [-0.2, 0, 0.2]) {                                                                          // three toes with claws
      const mid = v3(f.x + 0.32, 0.12, f.z + dz * 1.1), tip = v3(f.x + 0.62, 0.06, f.z + dz * 1.7);
      A.add('bone', rod(f, mid, 0.06, 0.05, 5)); A.add('joint', ball(mid, 0.055)); A.add('bone', rod(mid, tip, 0.05, 0.035, 5));
      A.add('tooth', new THREE.ConeGeometry(0.04, 0.2, 5).rotateZ(-Math.PI / 2 - 0.25).translate(tip.x + 0.09, tip.y - 0.03, tip.z));
    }
  }
  // skull (local x forward from the occiput, y up, z left): big and deep, three openings a side, jaws open, held high, turned left
  const SK = [[-0.18, 0.5, -0.26, 0.36], [0.12, 0.58, -0.3, 0.38], [0.45, 0.5, -0.3, 0.31], [0.85, 0.36, -0.26, 0.23], [1.2, 0.26, -0.23, 0.17], [1.44, 0.18, -0.19, 0.14]];
  const JW = [[-0.12, 0.16, -0.26, 0.34], [0.35, 0.12, -0.22, 0.29], [0.85, 0.07, -0.15, 0.21], [1.33, 0.05, -0.1, 0.13]];
  const S = new Acc(), J = new Acc();
  S.add('bone', loft(SK));
  for (const sz of [-1, 1]) {
    // openings as dark panels lying 1 cm proud of the faceted side of the loft (exact: the loft is linear between ring vertices)
    const surfZ = (sec, sc, y) => { const m = (sc[1] + sc[2]) / 2, h = (sc[1] - sc[2]) / 2, k = Math.SQRT1_2 ** 0.6, t = Math.min(1, Math.abs(y - m) / (h * k)); return sc[3] * (1 - (1 - k) * t); };
    const opening = (x0, x1, y0, y1) => {
      const P = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => v3(x, y, sz * (surfZ(SK, lerpSec(SK, x), y) + 0.012)));
      const g = new THREE.BufferGeometry().setFromPoints([P[0], P[1], P[2], P[0], P[2], P[3], P[0], P[2], P[1], P[0], P[3], P[2]]); g.computeVertexNormals(); S.add('dark', g); };
    opening(0.27, 0.4, 0.2, 0.38);       // orbit
    opening(0.52, 0.84, 0.08, 0.26);     // antorbital fenestra
    opening(-0.08, 0.12, 0.15, 0.38);    // lateral temporal fenestra
    opening(1.18, 1.3, 0.06, 0.13);      // nostril
    S.add('bone', new THREE.BoxGeometry(0.2, 0.08, 0.1).translate(0.33, 0.5, sz * 0.26));   // brow horn
    for (let k = 0; k < 12; k++) { const x = 0.38 + k * 0.088, sc = lerpSec(SK, x), L = 0.1 + 0.06 * Math.sin(Math.PI * Math.min(1, (k + 2) / 10));
      S.add('tooth', new THREE.ConeGeometry(0.03, L, 5).rotateX(Math.PI).translate(x, sc[2] - L / 2 + 0.02, sz * (sc[3] - 0.05))); }
    J.add('dark', new THREE.BoxGeometry(0.34, 0.1, 0.1).translate(0.05, 0.0, sz * 0.3));   // mandibular fenestra
    for (let k = 0; k < 11; k++) { const x = 0.42 + k * 0.085, sc = lerpSec(JW, x), L = 0.09 + 0.05 * Math.sin(Math.PI * (k + 1) / 12);
      J.add('tooth', new THREE.ConeGeometry(0.027, L, 5).translate(x, sc[1] + L / 2 - 0.02, sz * (sc[3] - 0.05))); }
  }
  J.add('bone', loft(JW));
  const head = neckC.getPointAt(1).add(v3(0.08, 0.1, -0.05)), yaw = 0.45, pitch = -0.12, gape = -0.62;
  const HM = new THREE.Matrix4().compose(head, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, pitch, 'YXZ')), new THREE.Vector3(1, 1, 1));
  const JM = HM.clone().multiply(new THREE.Matrix4().makeTranslation(-0.08, -0.26, 0)).multiply(new THREE.Matrix4().makeRotationZ(gape));
  for (const [k, g] of Object.entries(S.merged())) A.add(k, g.applyMatrix4(HM));
  for (const [k, g] of Object.entries(J.merged())) A.add(k, g.applyMatrix4(JM));
  // black steel supports: one under the chest, one under the tail, with floor plates
  for (const [x, y] of [[1.55, 2.5], [-2.7, 3.45]]) { A.add('steel', rod(v3(x, 0, 0), v3(x, y, 0), 0.04, 0.04, 6)); A.add('steel', new THREE.BoxGeometry(0.4, 0.03, 0.4).translate(x, 0.015, 0)); }
  return A.merged();
}

export function buildPteranodon() {
  const A = new Acc();
  // body and neck/head (beak forward +X), wingspan ~6 m, banked and pitched; origin at the body centre
  A.add('bone', wedge(1.1, 0.34, 0.22, 0.3, 0.14).translate(0, 0, 0));
  A.add('bone', wedge(2.1, 0.12, 0.05, 0.08, 0.03).translate(1.2, 0.1, 0));                                       // beak/head
  A.add('bone', wedge(0.9, 0.04, 0.22, 0.03, 0.03).translate(-0.05, 0.22, 0).applyMatrix4(M(0, 0, 0, 0, 1, 1, 1, 0, 0.12)));  // backward crest
  A.add('bone', rod(v3(0.4, 0.1, 0), v3(1.3, 0.15, 0), 0.07, 0.05));                                              // neck
  A.add('bone', wedge(1.4, 0.08, 0.04, 0.12, 0.05).translate(-1.0, 0.0, 0).applyMatrix4(M(0, 0, 0, 0, 1, 1, 1, 0, 0)));  // tail stub/legs
  const mem = [];
  for (const s of [-1, 1]) {
    const sh = v3(0.45, 0.1, s * 0.15), el = v3(0.35, 0.28, s * 1.5), wr = v3(0.1, 0.12, s * 2.3), tip = v3(-0.8, -0.25, s * 5.6);
    A.add('bone', rod(sh, el, 0.05, 0.04)); A.add('bone', rod(el, wr, 0.04, 0.035)); A.add('bone', rod(wr, tip, 0.035, 0.012, 4));
    for (const [fx, fz] of [[-0.9, 3.0], [-1.5, 3.2], [-2.0, 3.0]]) A.add('bone', rod(wr, v3(fx, -0.2, s * (fz)), 0.02, 0.01, 4));
    const hip = v3(-0.6, 0.0, s * 0.15);
    for (const tri of [[sh, tip, hip], [wr, tip, v3(-0.95, -0.1, s * 1.6)], [hip, tip, v3(-1.4, -0.12, s * 0.2)]]) mem.push(tri);
    A.add('tooth', ball(v3(0.1, 0.12, s * 2.3), 0.05));
  }
  const pos = []; for (const t of mem) for (const p of t) pos.push(p.x, p.y, p.z);
  const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); mg.computeVertexNormals();
  const out = A.merged(); out.membrane = mg; return out;
}

// spiral ribbon stair (white concrete with steel balustrade): centre (0,0), radius r (centre line), width w, from angle a0 to a1,
// rising y0 -> y1. Returns { white, steel } geometries in the stair's local frame (y absolute).
export function spiralStair(r, w, a0, a1, y0, y1, fasciaH = 0.55, n = 40) {
  const pos = [], idx = [], ps = [];
  const rin = r - w / 2, rout = r + w / 2;
  const add = (p) => { pos.push(p[0], p[1], p[2]); return pos.length / 3 - 1; };
  const rows = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = a0 + (a1 - a0) * t, y = y0 + (y1 - y0) * t, c = Math.cos(a), s = Math.sin(a);
    rows.push({ y, ti: [rin * c, y, rin * s], to: [rout * c, y, rout * s], bi: [rin * c, y - fasciaH, rin * s], bo: [rout * c, y - fasciaH, rout * s] });
  }
  const quad = (a, b, c, d) => idx.push(a, b, c, a, c, d);
  const base = [];
  for (const R of rows) base.push([add(R.ti), add(R.to), add(R.bi), add(R.bo)]);
  for (let i = 0; i < n; i++) {
    const P = base[i], Q = base[i + 1];
    quad(P[0], Q[0], Q[1], P[1]);              // tread top (wound for +y)
    quad(P[3], Q[3], Q[2], P[2]);              // soffit
    quad(P[1], Q[1], Q[3], P[3]);              // outer fascia
    quad(P[2], Q[2], Q[0], P[0]);              // inner fascia
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const white = clean(g.toNonIndexed()); white.computeVertexNormals();
  // balustrade on the inner edge: top rail tube, mid rail, posts
  const mk = (k, h) => new THREE.CatmullRomCurve3(rows.filter((_, i) => i % 2 === 0 || i === n).map((R) => v3(R[k][0], R.y + h, R[k][2])));
  const st = [];
  for (const [k, h] of [['ti', 1.05], ['ti', 0.55], ['to', 1.05], ['to', 0.55]]) st.push(new THREE.TubeGeometry(mk(k, h), 40, 0.025, 4, false));
  for (let i = 0; i <= n; i += 2) for (const k of ['ti', 'to']) st.push(rod(v3(rows[i][k][0], rows[i].y, rows[i][k][2]), v3(rows[i][k][0], rows[i].y + 1.05, rows[i][k][2]), 0.016, 0.016, 4));
  return { white, steel: mergeGeometries(st.map(clean), false) };
}
