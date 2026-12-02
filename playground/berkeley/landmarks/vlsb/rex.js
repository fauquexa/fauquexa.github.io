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

export function buildRex() {
  const A = new Acc();
  // spine centre line (x, y) from the tail tip to the skull
  const tail = [], N_T = 28;
  for (let i = N_T; i >= 1; i--) { const t = i / N_T; tail.push([-0.45 - 5.4 * t, 3.42 - 0.75 * Math.sin(t * 1.9) + 0.1 * t * t, t]); }
  const dors = [], N_D = 13;
  for (let i = 0; i < N_D; i++) { const t = i / (N_D - 1); dors.push([0.0 + 2.9 * t, 3.42 + 0.14 * Math.sin(t * 2.6) - 0.05 * t, 0]); }
  const neck = [], N_N = 10;
  for (let i = 1; i <= N_N; i++) { const t = i / N_N; neck.push([2.95 + 1.15 * t - 0.05 * Math.sin(t * 3), 3.45 + 1.15 * t + 0.28 * Math.sin(t * 3.14), 0]); }
  const spine = [...tail, ...dors, ...neck];
  spine.forEach((s, i) => {
    const prev = spine[Math.max(0, i - 1)], next = spine[Math.min(spine.length - 1, i + 1)];
    const ang = Math.atan2(next[1] - prev[1], next[0] - prev[0]);
    let r = 0.2, hs = 0.55;
    if (i < tail.length) { const t = s[2]; r = 0.05 + 0.16 * t; hs = 0.08 + 0.4 * t; }
    else if (i >= tail.length + dors.length) { r = 0.11; hs = 0.2; }
    A.add('bone', place(new THREE.CylinderGeometry(r, r * 1.05, 0.24, 7).rotateZ(Math.PI / 2), s[0], s[1], 0, 0, ang));           // centrum
    A.add('bone', place(new THREE.BoxGeometry(0.1, hs, 0.07).translate(0, hs / 2 + r * 0.5, 0), s[0], s[1], 0, 0, ang));          // neural spine
    if (i < tail.length && i > 2) A.add('bone', place(new THREE.BoxGeometry(0.07, 0.35 * s[2] + 0.05, 0.05).translate(0, -(0.35 * s[2] + 0.05) / 2 - r * 0.6, 0), s[0], s[1], 0, 0, ang));   // chevron
    if (i < tail.length && i > 2) for (const sz of [-1, 1]) A.add('bone', rod(v3(s[0], s[1], sz * r * 0.7), v3(s[0], s[1] + 0.02, sz * (r + 0.12 + 0.2 * s[2])), 0.025, 0.018, 4));   // transverse process
  });
  // ribs: 12 pairs, curving out and down, shorter towards the rear
  for (let i = 1; i < N_D; i++) {
    const [x, y] = dors[i], t = i / (N_D - 1), depth = 1.0 + 0.55 * Math.sin(Math.PI * Math.min(1, t * 1.1 + 0.15)), wid = 0.35 + 0.35 * Math.sin(Math.PI * Math.min(1, t * 1.1 + 0.1));
    for (const sz of [-1, 1]) {
      const c = new THREE.CatmullRomCurve3([v3(x, y - 0.05, sz * 0.1), v3(x - 0.05, y - 0.15, sz * wid * 0.85), v3(x - 0.2, y - depth * 0.55, sz * wid), v3(x - 0.4, y - depth, sz * wid * 0.45)]);
      A.add('bone', new THREE.TubeGeometry(c, 7, 0.035, 4, false));
    }
  }
  // gastralia (belly ribs): a few thin rods under the torso
  for (let k = 0; k < 7; k++) for (const sz of [-1, 1]) { const x = 0.3 + k * 0.36; A.add('bone', rod(v3(x, 2.35, sz * 0.5), v3(x - 0.25, 2.3, sz * 0.05), 0.02, 0.02, 4)); }
  // pelvis: ilium blades, pubic boot, ischium
  for (const sz of [-1, 1]) {
    A.add('bone', new THREE.BoxGeometry(1.85, 0.5, 0.1).applyMatrix4(M(0.5, 3.68, sz * 0.26, 0, 1, 1, 1, 0, 0)));
    A.add('bone', new THREE.BoxGeometry(0.9, 0.35, 0.09).applyMatrix4(M(-0.4, 3.5, sz * 0.26, 0, 1, 1, 1, 0, 0.35)));
    A.add('bone', rod(v3(0.3, 3.05, sz * 0.32), v3(0.95, 2.0, sz * 0.34), 0.09, 0.07));                       // pubis
    A.add('bone', ball(v3(1.0, 1.95, sz * 0.34), 0.13, 2.2, 0.8, 0.6));                                        // pubic boot
    A.add('bone', rod(v3(0.0, 3.0, sz * 0.32), v3(-0.75, 2.2, sz * 0.34), 0.08, 0.05));                        // ischium
  }
  // legs: [hip, knee, ankle, toe base] (z = side); left leg forward, right leg trailing
  const legs = [
    { z: 0.5, pts: [v3(0.3, 3.0, 0.5), v3(1.45, 2.05, 0.58), v3(0.75, 1.05, 0.6), v3(1.25, 0.16, 0.62)] },
    { z: -0.5, pts: [v3(0.3, 3.0, -0.5), v3(-0.35, 1.95, -0.58), v3(-1.2, 1.0, -0.6), v3(-0.7, 0.16, -0.62)] },
  ];
  for (const L of legs) {
    const [h, k, a, f] = L.pts;
    A.add('bone', rod(h, k, 0.16, 0.12)); A.add('bone', ball(h, 0.2)); A.add('bone', ball(k, 0.16));                // femur
    A.add('bone', rod(k, a, 0.1, 0.07)); A.add('bone', ball(a, 0.12));                                          // tibia (fibula alongside)
    A.add('bone', rod(k.clone().add(v3(0, 0, Math.sign(L.z) * 0.1)), a.clone().add(v3(0, 0, Math.sign(L.z) * 0.07)), 0.04, 0.03, 4));
    A.add('bone', rod(a, f, 0.07, 0.06)); A.add('bone', ball(f, 0.09));                                         // metatarsus
    for (const dz of [-0.17, 0, 0.17]) {                                                                          // three toes with claws
      const tip = v3(f.x + 0.6, 0.06, f.z + dz * 2.0), mid = v3(f.x + 0.3, 0.1, f.z + dz * 1.0);
      A.add('bone', rod(f, mid, 0.05, 0.045, 5)); A.add('bone', rod(mid, tip, 0.045, 0.035, 5));
      A.add('tooth', new THREE.ConeGeometry(0.035, 0.2, 5).rotateZ(-Math.PI / 2).translate(tip.x + 0.12, tip.y - 0.02, tip.z));
    }
  }
  // tiny two-fingered arms with the shoulder girdle
  for (const sz of [-1, 1]) {
    A.add('bone', rod(v3(2.55, 3.2, sz * 0.3), v3(2.8, 2.55, sz * 0.4), 0.06, 0.04, 5)); A.add('bone', rod(v3(2.8, 2.55, sz * 0.4), v3(3.15, 2.2, sz * 0.46), 0.04, 0.03, 5));
    A.add('tooth', new THREE.ConeGeometry(0.025, 0.14, 4).rotateZ(-2.2).translate(3.25, 2.12, sz * 0.5));
    A.add('bone', rod(v3(2.45, 3.3, sz * 0.15), v3(2.6, 2.7, sz * 0.4), 0.05, 0.04, 5));                         // scapula/coracoid
  }
  // skull: at the neck top, pitched down; open mouth
  const head = neck[neck.length - 1], S = new THREE.Group();
  const skull = new Acc();
  const pitch = -0.22;
  const sk = (g) => g.applyMatrix4(M(head[0] + 0.1, head[1] + 0.05, 0, 0, 1, 1, 1, 0, pitch));
  skull.add('bone', wedge(1.3, 0.36, 0.2, 0.3, 0.16).translate(0.65, 0.12, 0));                                  // snout and upper jaw
  skull.add('bone', wedge(0.5, 0.62, 0.45, 0.45, 0.3).translate(0.12, 0.2, 0));                                  // braincase / back of skull
  skull.add('bone', wedge(0.35, 0.2, 0.4, 0.5, 0.45).translate(-0.08, 0.35, 0));                                 // crest at the rear
  for (const sz of [-1, 1]) { skull.add('dark', new THREE.BoxGeometry(0.22, 0.17, 0.02).translate(0.45, 0.28, sz * 0.225)); skull.add('dark', new THREE.BoxGeometry(0.28, 0.12, 0.02).translate(0.78, 0.22, sz * 0.166)); skull.add('bone', new THREE.BoxGeometry(0.14, 0.05, 0.06).translate(0.43, 0.42, sz * 0.2)); }
  for (let k = 0; k < 11; k++) for (const sz of [-1, 1]) { const x = 0.45 + k * 0.078; skull.add('tooth', new THREE.ConeGeometry(0.026, 0.13 - k * 0.003, 5).rotateX(Math.PI).translate(x, -0.05, sz * (0.145 + 0.012 * (10 - k) * 0.4))); }
  const sg = skull.merged();
  A.add('bone', sk(sg.bone.clone())); A.add('tooth', sk(sg.tooth.clone())); A.add('dark', sk(sg.dark.clone()));
  const jaw = new Acc(), jp = (g) => g.applyMatrix4(M(head[0] + 0.12, head[1] - 0.12, 0, 0, 1, 1, 1, 0, pitch - 0.46));
  jaw.add('bone', wedge(1.3, 0.2, 0.1, 0.24, 0.12).translate(0.62, -0.06, 0));
  jaw.add('bone', wedge(0.3, 0.3, 0.18, 0.3, 0.24).translate(0.12, 0.0, 0));
  for (let k = 0; k < 12; k++) for (const sz of [-1, 1]) jaw.add('tooth', new THREE.ConeGeometry(0.024, 0.11, 5).translate(0.42 + k * 0.065, 0.1, sz * 0.09));
  const jg = jaw.merged();
  A.add('bone', jp(jg.bone.clone())); A.add('tooth', jp(jg.tooth.clone()));
  // plinth posts (black steel armature)
  for (const [x, z] of [[1.15, 0.66], [-0.95, -0.66]]) A.add('steel', rod(v3(x, 0, z), v3(x - 0.05, 1.2, z), 0.04, 0.04, 6));
  A.add('steel', rod(v3(0.35, 3.0, -0.52), v3(0.35, 0.0, -0.6), 0.03, 0.03, 5));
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
