// Hearst Memorial Gymnasium (for Women), UC Berkeley, Julia Morgan with Bernard Maybeck, 1927: hand-built landmark model.
// Building frame ("local"): x = u (east along the Bancroft Way front), z = v (south, towards Bancroft Way), y absolute.
// Origin = OSM relation 1734951 outer-way node 0, rotated 16.5 deg like the campus grid. See opus/NOTES.md.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { Batcher, M, clean, boxUV, lathe, instanced } from '../doe/lib.js';
import { envGradient, envNight, rng } from '../doe/tex.js?v=2';
import { zbias } from '../trees/zbias.js';
import { splitTrees } from '../trees/model.js';
import { stuccoTex, gridGlassTex, meanderTex, doorTexH, litGlassTex, skylightTex, swagFriezeTex } from './tex.js?v=2';

const P0 = [39.9, 292.5], TH = 16.5 * Math.PI / 180;
const CS = Math.cos(TH), SN = Math.sin(TH);
export const toWorld = (u, v) => [P0[0] + CS * u + SN * v, P0[1] - SN * u + CS * v];
export const toLocal = (x, z) => { const dx = x - P0[0], dz = z - P0[1]; return [dx * CS - dz * SN, dx * SN + dz * CS]; };

// ---------------------------------------------------------------- plan (local u, v), from the OSM multipolygon (snapped to the grid)
const NOTCH = [[62.2, -22.3], [59.4, -22.3], [59.4, -7.2], [29.1, -7.2], [29.1, -22.3], [26.5, -22.3]];   // the pool court, open to the strip
const OUT_RAW = [[0, 0], [-4.9, 0], [-4.9, 27.7], [12.4, 27.7], [12.4, 31.6], [36.8, 31.6], [36.8, 26.6], [52.1, 26.6], [52.1, 31.7], [76.8, 31.7], [76.8, 26.8],
  [94.9, 26.8], [94.9, -0.5], [90.5, -0.5], [90.5, -28.5], [98.2, -28.5], [98.2, -40.8], [73, -40.8], [73, -31.5], ...NOTCH, [26.5, -31.6], [17.6, -31.6], [17.6, -40.8], [-9, -40.8], [-9, -27.5], [0, -27.5]];
const HOLES_RAW = [[[16.2, 21.8], [16.2, 28.5], [34, 28.5], [34, 21.8]], [[55.2, 22.7], [55.2, 28.8], [73.4, 28.8], [73.4, 22.7]]];
const STRIP = [[26.5, -29.2], [62.2, -29.2], [62.2, -22.3], [26.5, -22.3]];          // the low terrace wall on the north side of the pool
const POOL = [31.0, 57.5, -20.2, -9.3];                                              // u0, u1, v0, v1 (the swimming pool)
const GREF = 42.6;                                                                   // terrain at the front and the pool
const FLOOR = 43.4, SILL = 43.9, ROOF = 53.15, TOP = 53.9, STRIPTOP = 47.2;
const FOOT = 38.3;

const area = (r) => { let a = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
const inPoly = (r, u, v) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > v) !== (r[j][1] > v) && u < (r[j][0] - r[i][0]) * (v - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
// orient a ring so that the edge normal (-dz, dx) points to the air (out of the solid)
function orient(r, solidOutside) {
  let k = 0, best = 0; for (let i = 0; i < r.length; i++) { const L = Math.hypot(r[(i + 1) % r.length][0] - r[i][0], r[(i + 1) % r.length][1] - r[i][1]); if (L > best) { best = L; k = i; } }
  const a = r[k], b = r[(k + 1) % r.length], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
  const p = [(a[0] + b[0]) / 2 - dz / l * 0.3, (a[1] + b[1]) / 2 + dx / l * 0.3];   // a point on the (-dz, dx) side
  const inside = inPoly(r, p[0], p[1]);
  const airSideIsInside = solidOutside;                                              // hole: the air is inside the ring
  return inside === airSideIsInside ? r : [...r].reverse();
}
const OUT = orient(OUT_RAW, false), HOLES = HOLES_RAW.map((h) => orient(h, true)), STRIPR = orient(STRIP, false);
// move every edge by d along its air-facing normal (d > 0: into the air)
function E(r, d) {
  const n = r.length, nr = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); return [-dz / l, dx / l]; }, o = [];
  for (let i = 0; i < n; i++) {
    const a = nr(r[(i + n - 1) % n], r[i]), b = nr(r[i], r[(i + 1) % n]), k = d / (1 + a[0] * b[0] + a[1] * b[1]);
    o.push([r[i][0] + (a[0] + b[0]) * k, r[i][1] + (a[1] + b[1]) * k]);
  }
  return o;
}
const toShape = (pts) => { const s = new THREE.Path(); pts.forEach(([u, v], i) => (i ? s.lineTo(u, -v) : s.moveTo(u, -v))); s.closePath(); return s; };
// prism of a polygon region (outer ring + holes) from y0 to y1; local (u, v) -> world-local (x = u, z = v)
function prism(outer, holes, y0, y1) {
  const sh = new THREE.Shape(); outer.forEach(([u, v], i) => (i ? sh.lineTo(u, -v) : sh.moveTo(u, -v))); sh.closePath();
  for (const h of holes) sh.holes.push(toShape(h));
  const g = new THREE.ExtrudeGeometry(sh, { depth: y1 - y0, bevelEnabled: false, curveSegments: 1 });
  g.rotateX(-Math.PI / 2); g.translate(0, y0, 0); return g;
}
// band around a ring: between the ring offset by d0 and by d1 (any order)
function band(r, d0, d1, y0, y1) {
  let A = E(r, d0), B = E(r, d1); if (Math.abs(area(A)) < Math.abs(area(B))) [A, B] = [B, A];
  return prism(A, [B], y0, y1);
}

const OUT_FULL = orient(OUT_RAW.filter((p, i) => !NOTCH.some((q) => q[0] === p[0] && q[1] === p[1])), false);   // the outline with the pool court closed
// entrances: p = point on a wall edge (u, v), w/h = door leaf, lamp = gets a night light, main = the grand portal.
// Positions: the front doors from the plan (the recess between the pavilions, the two ends), the pool-court door from the plan,
// the north faces of both wings and the east wing end from the photos (refs/r03: a door in the lower end bay of a three-bay north face).
const DOORS = [
  { p: [44.45, 26.6], w: 2.4, h: 3.6, main: true, lamp: true },    // Bancroft Way front, between the two pavilions
  { p: [3.0, 27.7], w: 1.9, h: 3.0 },                               // west end of the front
  { p: [88.0, 26.8], w: 1.9, h: 3.0 },                              // east end of the front
  { p: [-4.9, 13.5], w: 1.9, h: 3.0 },                              // west side
  { p: [44.2, -7.2], w: 2.2, h: 3.2 },                              // from the building to the pool court
  { p: [29.1, -14.7], w: 1.9, h: 3.0 },                             // pool court, west wall
  { p: [59.4, -14.7], w: 1.9, h: 3.0 },                             // pool court, east wall
  { p: [-9, -34.0], w: 1.9, h: 3.0 },                               // west wing, west face
  { p: [1.5, -40.8], w: 1.9, h: 3.0, lamp: true },                  // west wing, north face (r03)
  { p: [78.0, -40.8], w: 1.9, h: 3.0, lamp: true },                 // east wing, north face (r03)
  { p: [98.2, -34.5], w: 1.9, h: 3.0 },                             // east wing, east end
  { p: [94.9, 10.0], w: 1.9, h: 3.0, lamp: true },                  // east side
];
export const footprint = E(OUT_FULL, 2.5).map(([u, v]) => toWorld(u, v));
export const carveLayers = ['zone', 'props'];
export const carveAboveY = 38.0;
// the second front strip removes the old block's stepped granite plinth and its hedge cones in front of the Bancroft facade (they sit below 43 m)
export const carveRegions = [{ poly: [[30, 36.4], [36, 36.4], [36, 39.6], [30, 39.6]].map(([u, v]) => toWorld(u, v)), aboveY: 40.5, layers: ['props'] }, { poly: [[-7, 24], [97, 24], [97, 38], [-7, 38]].map(([u, v]) => toWorld(u, v)), aboveY: 43.0, layers: ['zone', 'props', 'site'] }, { poly: [[-7, 24], [97, 24], [97, 38.5], [-7, 38.5]].map(([u, v]) => toWorld(u, v)), aboveY: 34.0, layers: ['zone'] }, { poly: [[22, -48], [68, -48], [68, -29], [22, -29]].map(([u, v]) => toWorld(u, v)), aboveY: 43.0, layers: ['zone', 'props'] }, { poly: E(OUT_FULL, 3.5).map(([u, v]) => toWorld(u, v)), aboveY: 43.2, layers: ['site'] }, { poly: [[24, -31], [64, -31], [64, -5], [24, -5]].map(([u, v]) => toWorld(u, v)), aboveY: 41.6, layers: ['site'] }];

// ---------------------------------------------------------------- trees
// a tree clips the building when any vertex or triangle centre of its trunk or crown lies inside the walls (or within 0.7 m of them (pilasters, panels) or in a stoop)
const solidNear = (u, v, y, m = 0.7) => {
  if (y > TOP + 0.2) return false;
  if (y < FLOOR + 4.5 && DOORS.some((D) => Math.hypot(u - D.p[0], v - D.p[1]) < (D.main ? 4.2 : 3.2))) return true;   // stoops
  const near = (r) => { for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((u - a[0]) * dx + (v - a[1]) * dz) / (dx * dx + dz * dz))); if (Math.hypot(a[0] + t * dx - u, a[1] + t * dz - v) < m) return true; } return false; };
  if (inPoly(OUT, u, v) && !HOLES.some((h) => inPoly(h, u, v))) return true;
  if (inPoly(STRIPR, u, v) && y < STRIPTOP + 0.8) return true;
  if (u > POOL[0] - 0.5 && u < POOL[1] + 0.5 && v > POOL[2] - 0.5 && v < POOL[3] + 0.5) return true;
  return near(OUT) || HOLES.some(near) || (y < STRIPTOP + 0.8 && near(STRIPR));
};
// the triangles of one tree piece, listed once per mesh (scanning every triangle of the tree layer for each piece took
// up to 0.45 s at load)
const trisOf = (e, id) => { if (!e._byComp) { const m = new Map(), c = e.comp; for (let k = 0; k < c.length; k++) { const r = c[k]; if (r < 0) continue; let a = m.get(r); if (!a) m.set(r, a = []); a.push(k); } e._byComp = m; } return e._byComp.get(id) || []; };
export function treeClips(treesRoot) {
  const { meshes, trees } = splitTrees(treesRoot, [-30, 190, 200, 350]);
  const bad = [], w = new THREE.Vector3();
  for (const t of trees) {
    let hit = false;
    for (const { mesh: e, id } of t.parts) {
      const pos = e.m.geometry.attributes.position, mw = e.m.matrixWorld;
      for (const k of trisOf(e, id)) {
        if (hit) break;
        let cu = 0, cv = 0, cy = 0;
        for (let c = 0; c < 3; c++) {
          w.fromBufferAttribute(pos, e.idx[3 * k + c]).applyMatrix4(mw);
          const [u, v] = toLocal(w.x, w.z); cu += u / 3; cv += v / 3; cy += w.y / 3;
          if (solidNear(u, v, w.y)) { hit = true; break; }
        }
        if (!hit && solidNear(cu, cv, cy)) hit = true;
      }
      if (hit) break;
    }
    if (hit) bad.push(t);
  }
  return { bad, meshes };
}
export function clearTrees(treesRoot) {
  const { bad } = treeClips(treesRoot);
  const dead = new Map();
  for (const t of bad) for (const { mesh, id } of t.parts) { let s = dead.get(mesh); if (!s) dead.set(mesh, s = new Set()); s.add(id); }
  for (const [e, ids] of dead) {
    const keep = []; let ch = false;
    for (let t = 0; t < e.idx.length; t += 3) { if (ids.has(e.comp[t / 3])) { ch = true; continue; } keep.push(e.idx[t], e.idx[t + 1], e.idx[t + 2]); }
    if (ch) { e.m.geometry.setIndex(keep); if (e.m.geometry.boundsTree) e.m.geometry.boundsTree = undefined; }
  }
  const after = treeClips(treesRoot).bad.length;
  console.log('[hearstgym] trees clipping the building: before ' + bad.length + ', after ' + after);
  window.__hearstTrees = { before: bad.length, after };
  return bad.length;
}

// ---------------------------------------------------------------- detail geometry (frame: s along the wall, y absolute, t out of the wall)
class Acc {
  constructor() { this.m = new Map(); }
  add(key, geo, mat, uv = true) {
    const g = clean(geo.clone()); if (mat) g.applyMatrix4(mat); if (uv) boxUV(g, 0.5);
    let l = this.m.get(key); if (!l) this.m.set(key, l = []); l.push(g);
  }
  box(key, s0, s1, y0, y1, t0, t1) { this.add(key, new THREE.BoxGeometry(Math.abs(s1 - s0), Math.abs(y1 - y0), Math.abs(t1 - t0)), M((s0 + s1) / 2, (y0 + y1) / 2, (t0 + t1) / 2)); }
  get(key) { const l = this.m.get(key); return l && l.length ? mergeGeometries(l, false) : null; }
}
// giant-order pilaster: stepped base, 7-flute shaft, Corinthian-style capital (two acanthus rows, volutes, flower, abacus)
function makePilaster() {
  const A = new Acc(), PJ = 0.28, y0 = FLOOR, yb = FLOOR + 0.92, yc = 50.95;
  A.box('pil', -0.64, 0.64, FOOT, y0 + 0.6, -0.05, 0.40);
  A.box('pil', -0.59, 0.59, y0 + 0.6, y0 + 0.7, -0.05, 0.35);
  A.box('pil', -0.55, 0.55, y0 + 0.7, y0 + 0.77, -0.05, 0.32);
  A.box('pil', -0.53, 0.53, y0 + 0.77, y0 + 0.84, -0.05, 0.30);
  A.box('pil', -0.50, 0.50, y0 + 0.84, yb, -0.05, 0.27);
  const sh = new THREE.Shape(), pitch = 1 / 7, fw = 0.108, fd = 0.045;
  sh.moveTo(-0.5, 0.05); sh.lineTo(-0.5, -PJ);
  for (let f = 0; f < 7; f++) { const x0 = -0.5 + f * pitch + (pitch - fw) / 2; sh.lineTo(x0, -PJ); sh.lineTo(x0 + fw / 2, -PJ + fd); sh.lineTo(x0 + fw, -PJ); }
  sh.lineTo(0.5, -PJ); sh.lineTo(0.5, 0.05); sh.closePath();
  const sg = new THREE.ExtrudeGeometry(sh, { depth: yc - yb, bevelEnabled: false, curveSegments: 1 }); sg.rotateX(-Math.PI / 2); sg.translate(0, yb, 0);
  A.add('pil', sg, null);
  A.box('pil', -0.56, 0.56, yc - 0.03, yc + 0.07, -0.05, 0.32);                       // astragal ring under the capital
  const bell = new THREE.CylinderGeometry(0.82, 0.61, 0.9, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 0.5).translate(0, yc + 0.5, 0.12);
  A.add('pil', bell, null);
  A.box('pil', -0.67, 0.67, 51.9, 52.1, -0.05, 0.46);                                 // abacus
  const leaf = new THREE.ConeGeometry(0.11, 0.5, 4);
  for (let i = 0; i < 5; i++) A.add('pil', leaf, M(-0.4 + i * 0.2, yc + 0.38, 0.33, 0, 1, 1, 0.7, 0.35));
  for (let i = 0; i < 4; i++) A.add('pil', leaf, M(-0.3 + i * 0.2, yc + 0.7, 0.37, 0, 1.15, 1.1, 0.8, 0.5));
  const vol = new THREE.CylinderGeometry(0.12, 0.12, 0.22, 6).rotateX(Math.PI / 2);
  for (const sg2 of [-1, 1]) A.add('pil', vol, M(sg2 * 0.52, 51.7, 0.3));
  A.add('pil', new THREE.IcosahedronGeometry(0.09, 0), M(0, 51.84, 0.42));
  return A.get('pil');
}
// baluster-urn post (upper) and tapered lantern post (lower) of the bronze bays; y relative to the post foot
const octa = (prof, seg = 6) => clean(new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0001), y)), seg));
const UPPER_POST = octa([[0, 0], [0.16, 0], [0.16, 0.06], [0.07, 0.16], [0.17, 0.5], [0.2, 0.85], [0.06, 1.45], [0.06, 2.55], [0.16, 2.8], [0.17, 2.9], [0.04, 3.1], [0, 3.18]]);
const LOWER_POST = octa([[0, 0.5], [0.14, 0.5], [0.17, 0.6], [0.13, 1.6], [0.1, 1.76], [0.09, 1.95], [0.14, 2.02], [0, 2.06]]);
const LOWER_CAP = octa([[0.2, 2.62], [0.08, 2.8], [0.11, 2.88], [0, 3.1]]);
// the bay between two pilasters: backing, frame, mullions, sill apron, bronze lion-head panel, lamp posts. cached by (gw, hw)
function makeBay(gw, hw, main) {
  const A = new Acc(), SL = 43.8, PB = 47.02, PT = 47.95, UT = 51.15, hg = gw / 2;
  const door = hw > 0;
  if (!main) A.box('frame', -hg - 0.1, hg + 0.1, SILL - 0.1, PB, -0.06, 0.06);
  A.box('frame', -hg - 0.1, hg + 0.1, PT, UT + 0.1, -0.06, 0.06);
  for (const sg of [-1, 1]) {
    A.box('frame', sg * hg, sg * (hg + 0.1), PT, UT + 0.1, -0.06, 0.15);
    if (!main) A.box('frame', sg * hg, sg * (hg + 0.1), SILL - 0.1, PB, -0.06, 0.15);
  }
  A.box('frame', -hg - 0.1, hg + 0.1, UT, UT + 0.12, -0.06, 0.16);
  const vx = [-gw * 0.26, gw * 0.26];
  for (const x of vx) { A.box('rust', x - 0.04, x + 0.04, PT, UT, 0.075, 0.15); if (!door) A.box('rust', x - 0.04, x + 0.04, SILL, PB, 0.075, 0.15); }
  for (const y of [49.0, 50.1]) A.box('frame', -hg, hg, y - 0.035, y + 0.035, 0.075, 0.14);
  if (!door) for (const y of [SILL + 1.1, SILL + 2.2]) A.box('frame', -hg, hg, y - 0.035, y + 0.035, 0.075, 0.14);
  if (!door) A.box('frame', -hg, hg, SILL, SILL + 0.06, 0.07, 0.17);
  // stone sill apron (broken at the door)
  const apron = (s0, s1) => { A.box('step', s0, s1, FOOT, SL, -0.05, 0.46); A.box('step', s0 - 0.05, s1 + 0.05, SL, SL + 0.07, -0.05, 0.5); };
  if (!door) apron(-hg - 0.4, hg + 0.4); else { apron(-hg - 0.4, -hw - 0.3); apron(hw + 0.3, hg + 0.4); }
  // bronze lion-head panel: projecting box with a key border, five lion heads joined by two swags, torches, two cartouches
  if (!main) {
    const pw = hg + 0.2;
    A.box('bronze', -pw, pw, PB, PT, -0.02, 0.3);
    A.box('bronze', -pw - 0.04, pw + 0.04, PT, PT + 0.05, -0.02, 0.34); A.box('bronze', -pw - 0.04, pw + 0.04, PB - 0.05, PB, -0.02, 0.34);
    const ins = 0.09;
    A.box('frame', -pw + ins, pw - ins, PT - ins - 0.05, PT - ins, 0.3, 0.33); A.box('frame', -pw + ins, pw - ins, PB + ins, PB + ins + 0.05, 0.3, 0.33);
    for (const sg of [-1, 1]) A.box('frame', sg * (pw - ins), sg * (pw - ins - 0.05), PB + ins, PT - ins, 0.3, 0.33);
    A.box('frame', -pw + ins + 0.1, pw - ins - 0.1, PT - ins - 0.2, PT - ins - 0.17, 0.3, 0.33); A.box('frame', -pw + ins + 0.1, pw - ins - 0.1, PB + ins + 0.17, PB + ins + 0.2, 0.3, 0.33);
    const hx = [-0.42, -0.21, 0, 0.21, 0.42].map((f) => f * (pw - 0.2) * 2.0);
    const head = new THREE.IcosahedronGeometry(0.13, 0), snout = new THREE.BoxGeometry(0.1, 0.09, 0.09), ear = new THREE.IcosahedronGeometry(0.035, 0);
    hx.forEach((x) => {
      A.add('bronze', head, M(x, 47.7, 0.37, 0, 1, 1.05, 0.7)); A.add('bronze', snout, M(x, 47.66, 0.42));
    });
    for (let i = 0; i < 4; i++) {
      const x0 = hx[i], x1 = hx[i + 1];
      const cv = new THREE.CatmullRomCurve3([new THREE.Vector3(x0 + 0.08, 47.62, 0.36), new THREE.Vector3((x0 * 2 + x1) / 3, 47.4, 0.37), new THREE.Vector3((x0 + x1 * 2) / 3, 47.4, 0.37), new THREE.Vector3(x1 - 0.08, 47.62, 0.36)]);
      A.add('bronze', new THREE.TubeGeometry(cv, 6, 0.03, 3), null);
    }
    const torch = octa([[0, 0], [0.06, 0], [0.04, 0.08], [0.08, 0.18], [0, 0.34]]);
    for (let i = 0; i < 4; i++) A.add('bronze', torch, M((hx[i] + hx[i + 1]) / 2, 47.12, 0.34, 0, 1, 1, 1));
    for (const sg of [-1, 1]) { A.add('bronze', new THREE.BoxGeometry(0.3, 0.36, 0.05), M(sg * (pw - 0.32), 47.5, 0.34)); A.add('bronze', new THREE.IcosahedronGeometry(0.15, 0), M(sg * (pw - 0.32), 47.55, 0.36, 0, 1, 1, 0.3)); }
  } else {
    A.box('bronze', -hg - 0.2, hg + 0.2, 47.5, 47.92, -0.02, 0.28);                     // lintel band of the portal
  }
  // lamp posts: lower tapered lantern posts on the apron, upper baluster urns on the panel
  for (const sg of [-1, 1]) {
    const x = sg * (hg - 0.22);
    A.box('bronze', x - 0.17, x + 0.17, SL + 0.07, SL + 0.57, 0.05, 0.39);
    A.add('bronze', LOWER_POST, M(x, SL + 0.07, 0.22));
    A.box('lamp', x - 0.1, x + 0.1, SL + 0.07 + 2.05, SL + 0.07 + 2.55, 0.12, 0.32);                                   // the lantern glass
    A.box('bronze', x - 0.13, x + 0.13, SL + 0.07 + 2.0, SL + 0.07 + 2.05, 0.09, 0.35); A.box('bronze', x - 0.13, x + 0.13, SL + 0.07 + 2.55, SL + 0.07 + 2.6, 0.09, 0.35);
    A.add('bronze', LOWER_CAP, M(x, SL + 0.07 - 0.0, 0.22));
    if (!main) A.add('bronze', UPPER_POST, M(x, PT, 0.22));
  }
  return A;
}

// ---------------------------------------------------------------- build
export async function build(THREE_, ctx) {
  const t0 = performance.now();
  const T = ctx.time || 'day', NIGHT = T === 'night', DUSK = T === 'dusk';
  const root = new THREE.Group(); root.name = 'hearstgym';
  const bldg = new THREE.Group(); bldg.position.set(P0[0], 0, P0[1]); bldg.rotation.y = TH; root.add(bldg);
  const B = new Batcher(), R = rng(1927);
  const env = NIGHT ? envNight() : envGradient();
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const LIFT = NIGHT ? 0 : DUSK ? 0.1 : 0.28;
  const gravel = ctx.texPair('flat_gravel_roof');
  const stucco = stuccoTex(); stucco.repeat.set(1 / 5, 1 / 5);
  const wallM = std({ map: stucco, color: 0xd8cfba, roughness: 0.92, emissive: 0x4a463e, emissiveIntensity: LIFT });
  const roofM = std({ map: gravel.albedo, normalMap: gravel.normal, color: 0xc4beb2, roughness: 0.95 });
  for (const m of ['map', 'normalMap']) roofM[m].repeat.set(1 / 6, 1 / 6);
  const skyT = skylightTex(); skyT.repeat.set(1 / 1.2, 1 / 1.2);
  const swagT = swagFriezeTex(); swagT.repeat.set(1, 1);
  const mats = {
    wall: wallM,
    trim: std({ color: 0xe9dfc6, roughness: 0.85, emissive: 0x5a5242, emissiveIntensity: LIFT }),
    pil: std({ color: 0xe9dfc6, roughness: 0.85, emissive: 0x5a5242, emissiveIntensity: LIFT }),
    step: std({ color: 0xcdc7b8, roughness: 0.9, emissive: 0x4a463e, emissiveIntensity: LIFT }),
    bronze: std({ color: 0x4f6a5c, metalness: 0.55, roughness: 0.5, envMap: env, envMapIntensity: 0.4 }),
    frame: std({ color: 0x5b7a68, metalness: 0.5, roughness: 0.55, envMap: env, envMapIntensity: 0.3 }),
    dark: std({ color: 0x24211d, roughness: 0.95 }),
    rust: std({ color: 0xa06c45, metalness: 0.4, roughness: 0.65 }),
    coping: std({ color: 0xd9d4c6, roughness: 0.85, emissive: 0x4a463e, emissiveIntensity: LIFT }),
    urn: std({ color: 0xdcd2b9, roughness: 0.85, emissive: 0x4a463e, emissiveIntensity: LIFT }),
    steel: std({ color: 0x9aa0a2, metalness: 0.5, roughness: 0.5 }),
    lamp: std({ color: 0xffe2a0, emissive: 0xffc060, emissiveIntensity: NIGHT ? 2.2 : DUSK ? 1.4 : 0.15, roughness: 0.4 }),
    sky: std({ map: skyT, color: 0xffffff, roughness: 0.15, metalness: 0.2, envMap: env, envMapIntensity: 0.6, emissive: 0x6a9ab0, emissiveIntensity: NIGHT ? 0.35 : 0.0, emissiveMap: skyT }),
    swag: std({ map: swagT, color: 0xffffff, roughness: 0.9, emissive: 0x4a463e, emissiveIntensity: LIFT, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }),
  };
  const water = std({ color: 0x35a9cf, roughness: 0.12, metalness: 0.1, envMap: env, envMapIntensity: 0.8, emissive: 0x0b4a63, emissiveIntensity: NIGHT ? 0.9 : 0.25, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
  const EI = NIGHT ? 1.5 : DUSK ? 1.15 : 0.03;
  const glassCache = new Map();
  const dayTex = {};
  // glass kinds: small / grand / door; mode 0 = dark, 1 = warm lit, 2 = cool lit
  const glassKey = (kind, mode) => {
    const key = 'g_' + kind + '_' + mode;
    if (!glassCache.has(key)) {
      const cols = kind === 'small' ? 2 : kind === 'door' ? 3 : 4, rows = kind === 'small' ? 4 : kind === 'door' ? 5 : 9;
      const dk = kind + '';
      const day = dayTex[dk] || (dayTex[dk] = kind === 'door' ? doorTexH() : gridGlassTex(cols, rows));
      const on = mode ? (kind === 'door' ? doorTexH({ lit: true }) : litGlassTex(cols, rows, mode === 2 ? 1 : 0, kind.length)) : null;
      glassCache.set(key, std({ map: day, metalness: 0.25, roughness: 0.2, envMap: env, envMapIntensity: 0.5, emissive: mode ? 0xffffff : 0x000000, emissiveMap: on, emissiveIntensity: mode ? EI : 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }));
    }
    mats[key] = glassCache.get(key); return key;
  };
  const pickMode = (p) => { const r = R(); return r < p ? (R() < 0.7 ? 1 : 2) : 0; };
  const meander = meanderTex(); meander.repeat.set(1, 1);
  mats.frieze = std({ map: meander, color: 0xffffff, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -3 });

  const meshes = [];
  const addMesh = (geo, mat, name) => { const m = new THREE.Mesh(geo, mat); m.name = name; bldg.add(m); meshes.push(m); return m; };
  const mul = (A, Bm) => new THREE.Matrix4().multiplyMatrices(A, Bm);
  // box in the edge frame: s along the edge, y absolute, t out of the wall
  const ebox = (key, Fm, s0, s1, y0, y1, t0, t1, o) => B.add(key, new THREE.BoxGeometry(Math.abs(s1 - s0), Math.abs(y1 - y0), Math.abs(t1 - t0)), mul(Fm, M((s0 + s1) / 2, (y0 + y1) / 2, (t0 + t1) / 2)), o);
  const quad = (key, Fm, s0, s1, y0, y1, t) => B.add(key, new THREE.PlaneGeometry(s1 - s0, y1 - y0).translate((s0 + s1) / 2, (y0 + y1) / 2, t), Fm, { uv: false });
  const frameOf = (a, d, n) => new THREE.Matrix4().makeBasis(new THREE.Vector3(d[0], 0, d[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(n[0], 0, n[1])).setPosition(a[0], 0, a[1]);
  const place = (A, Fm, s) => { const gs = A._g || (A._g = new Map([...A.m.keys()].map((k) => [k, A.get(k)]))); for (const [k, g] of gs) B.add(k, g, mul(Fm, M(s, 0, 0)), { uv: false }); };

  // ---------------------------------------------------------------- masses
  const gTall = prism(OUT, HOLES, FOOT, ROOF), gStrip = prism(STRIPR, [], FOOT, STRIPTOP);
  addMesh(gTall, [roofM, wallM], 'hg_mass');
  addMesh(gStrip, [roofM, wallM], 'hg_strip');
  const rings = [OUT, ...HOLES];
  for (const r of rings) {                                   // parapet, cornice, plinth
    B.add('trim', band(r, 0, -0.4, ROOF - 0.05, TOP), null, { uvScale: 0.5 });
    B.add('trim', band(r, 0.38, -0.25, 52.15, 53.1), null, { uvScale: 0.5 });
    B.add('trim', band(r, 0.14, -0.2, 52.1 - 0.02, 52.2), null, { uvScale: 0.5 });
    B.add('trim', band(r, 0.14, -0.2, FOOT, FLOOR), null, { uvScale: 0.5 });
    B.add('trim', band(r, 0.02, -0.2, FLOOR + 0.0, FLOOR + 0.06), null, { uvScale: 0.5 });
  }
  const PIL = makePilaster();
  const bayCache = new Map();
  const bayOf = (gw, hw, main) => { const k = gw.toFixed(2) + '_' + hw + (main ? 'm' : ''); let A = bayCache.get(k); if (!A) bayCache.set(k, A = makeBay(gw, hw, main)); return A; };

  const urns = [], dents = [], lights = [], doorLog = [];
  // ---------------------------------------------------------------- facades
  for (const r of rings) {
    const n0 = r.length;
    for (let i = 0; i < n0; i++) {
      const a = r[i], b = r[(i + 1) % n0], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), d = [dx / L, dz / L], nn = [-d[1], d[0]];
      const Fm = frameOf(a, d, nn);
      if (L < 3.4) continue;
      const m = Math.max(1, Math.round(L / 5.6)), bw = L / m;
      const doors = DOORS.map((D) => { const s = (D.p[0] - a[0]) * d[0] + (D.p[1] - a[1]) * d[1], t = (D.p[0] - a[0]) * nn[0] + (D.p[1] - a[1]) * nn[1]; return Math.abs(t) < 0.35 && s > 0.6 && s < L - 0.6 ? { ...D, s } : null; }).filter(Boolean);
      for (const D of doors) { D.k = Math.min(m - 1, Math.max(0, Math.round(D.s / bw - 0.5))); D.s = (D.k + 0.5) * bw; }
      const gpar = doors.length && m >= 3 ? doors[0].k % 2 : (m % 2 === 1 ? 0 : 1);
      for (let k = 0; k < m; k++) {
        const c = (k + 0.5) * bw;
        const grand = m >= 3 ? k % 2 === gpar : m === 2 ? (doors.length ? k === doors[0].k : k === 0) : L >= 5;
        const dr = doors.find((D) => D.k === k);
        if (grand) {
          const gw = Math.min(3.4, bw - 2.3);
          if (gw < 1.6) continue;
          for (const sg of [-1, 1]) {
            const pc = c + sg * (gw / 2 + 0.62);
            B.add('pil', PIL, mul(Fm, M(pc, 0, 0)), { uv: false });
          }
          urns.push({ Fm, s: c, t: -0.2 });
          place(bayOf(gw, dr ? dr.w / 2 : 0, !!(dr && dr.main)), Fm, c);
          quad(glassKey('grand', pickMode(0.62)), Fm, c - gw / 2, c + gw / 2, 47.95, 51.15, 0.07);
          if (!(dr && dr.main)) quad(glassKey('grand', pickMode(0.55)), Fm, c - gw / 2, c + gw / 2, SILL, 47.0, 0.07);
          quad('frieze', Fm, c - gw / 2, c + gw / 2, 51.35, 51.9, 0.05);                     // Greek key above the bay
        } else {
          const sw = 0.62;
          if (!dr) {
            ebox('trim', Fm, c - sw - 0.1, c + sw + 0.1, 44.2 - 0.12, 44.2, -0.05, 0.12); quad(glassKey('small', pickMode(0.5)), Fm, c - sw, c + sw, 44.2, 46.5, 0.03);
            ebox('frame', Fm, c - sw - 0.07, c + sw + 0.07, 46.5, 46.62, -0.05, 0.08);
            ebox('frame', Fm, c - 0.03, c + 0.03, 44.2, 46.5, 0.03, 0.07); ebox('frame', Fm, c - sw, c + sw, 45.3, 45.36, 0.03, 0.07);
          }
          ebox('trim', Fm, c - sw - 0.1, c + sw + 0.1, 48.4 - 0.12, 48.4, -0.05, 0.12); quad(glassKey('small', pickMode(0.5)), Fm, c - sw, c + sw, 48.4, 50.8, 0.03);
          ebox('frame', Fm, c - sw - 0.07, c + sw + 0.07, 50.8, 50.92, -0.05, 0.08);
          ebox('frame', Fm, c - 0.03, c + 0.03, 48.4, 50.8, 0.03, 0.07); ebox('frame', Fm, c - sw, c + sw, 49.6, 49.66, 0.03, 0.07);
        }
      }
      // the sculpted frieze (swags between rosettes) runs the whole facade below the cornice
      { const g = new THREE.PlaneGeometry(L, 0.58).translate(L / 2, 51.61, 0.02), uv = g.attributes.uv; for (let q = 0; q < uv.count; q++) uv.setX(q, uv.getX(q) * L / 3.2); B.add('swag', g, Fm, { uv: false }); }
      for (let s = 0.4; s < L - 0.3; s += 0.8) dents.push(mul(Fm, M(s, 52.0, 0.065)));          // dentils under the cornice
      for (const D of doors) {                                                    // door, surround and steps
        const s = D.s, hw = D.w / 2;
        const fu = a[0] + d[0] * s + nn[0] * 1.5, fv = a[1] + d[1] * s + nn[1] * 1.5, [fx, fz] = toWorld(fu, fv);
        let g = GREF; try { const y = ctx.sampleGround(fx, fz); if (Number.isFinite(y)) g = y; } catch (e) { /* keep GREF */ }
        const n = Math.max(1, Math.min(14, Math.round((FLOOR - g) / 0.17))), rise = (FLOOR - g) / n;
        doorLog.push(`${D.p[0]},${D.p[1]} ground ${g.toFixed(2)} steps ${n}`);
        ebox('frame', Fm, s - hw - 0.2, s + hw + 0.2, FLOOR, FLOOR + D.h + 0.2, -0.06, 0.1);
        quad(glassKey('door', pickMode(0.85) ? 1 : 0), Fm, s - hw, s + hw, FLOOR + 0.05, FLOOR + D.h, 0.115);
        ebox('frame', Fm, s - 0.035, s + 0.035, FLOOR + 0.05, FLOOR + D.h, 0.115, 0.17);           // centre stile
        ebox('frame', Fm, s - hw, s + hw, FLOOR + 2.3, FLOOR + 2.37, 0.115, 0.17);                 // transom bar
        ebox('bronze', Fm, s - hw, s + hw, FLOOR + 0.05, FLOOR + 0.5, 0.115, 0.15);                // kick plates
        for (const sg of [-1, 1]) ebox('bronze', Fm, s + sg * 0.14 - 0.015, s + sg * 0.14 + 0.015, FLOOR + 1.0, FLOOR + 1.35, 0.17, 0.22);   // pulls
        ebox('trim', Fm, s - hw - 0.55, s + hw + 0.55, FLOOR + D.h + 0.2, FLOOR + D.h + 0.45, -0.05, 0.3);
        if (D.main) ebox('bronze', Fm, s - hw - 0.1, s + hw + 0.1, FLOOR + D.h + 0.45, FLOOR + D.h + 0.85, -0.02, 0.2);
        for (let k = 0; k < n; k++) {                                            // landing (k = 0) at floor level, each lower tread projects further
          const top = FLOOR - k * rise - (k === 0 ? 0.03 : 0), depth = 1.3 + 0.32 * k, wd = hw + 0.7 + 0.12 * k;
          ebox('step', Fm, s - wd, s + wd, g - 0.5, top, 0.0, depth);
        }
        if (D.main) for (const sg of [-1, 1]) urns.push({ Fm, s: s + sg * (hw + 1.5), t: 0.9, y: FLOOR + 0.05 });
        if (D.lamp) lights.push([a[0] + d[0] * s + nn[0] * 0.9, a[1] + d[1] * s + nn[1] * 0.9]);
      }
    }
  }
  // the pool-side (north) windows of the terrace strip are drawn below; a modest number of rooftop things first
  // ---------------------------------------------------------------- the terrace strip north of the pool: arcade, pavilion, balustrade
  {
    const L = 35.7;
    const FN = new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1)).setPosition(62.2, 0, -29.2);
    for (let k = 0; k < 6; k++) {                                                // six dark glazed openings between piers
      const c = 3.3 + k * 5.85; if (Math.abs(c - L / 2) < 3.2) continue;
      ebox('trim', FN, c - 1.5, c + 1.5, SILL - 0.1, 46.5, -0.05, 0.1);
      quad(glassKey('grand', pickMode(0.5)), FN, c - 1.35, c + 1.35, SILL + 0.1, 46.3, 0.115);
      for (const x of [-0.45, 0.45]) ebox('frame', FN, c + x - 0.035, c + x + 0.035, SILL + 0.1, 46.3, 0.115, 0.17);
      ebox('frame', FN, c - 1.35, c + 1.35, 45.1, 45.16, 0.115, 0.17);
      ebox('trim', FN, c - 0.3, c + 0.3, FLOOR, STRIPTOP - 0.8, -0.05, 0.2);
    }
    // the terrace deck and balustrade (replaces the solid parapet): rails, 5-sided balusters, piers with urns
    B.add('trim', band(STRIPR, 0, -0.35, STRIPTOP - 0.05, STRIPTOP + 0.22), null);
    B.add('trim', band(STRIPR, 0.06, -0.4, STRIPTOP + 0.72, STRIPTOP + 0.9), null);
    B.add('trim', band(STRIPR, 0.3, -0.2, STRIPTOP - 0.8, STRIPTOP - 0.05), null);
    B.add('trim', band(STRIPR, 0.12, -0.2, FOOT, FLOOR), null);
    B.add('step', new THREE.BoxGeometry(34.6, 0.08, 6.0), M(44.35, STRIPTOP + 0.04 - 0.0, -25.95));
    const bal = [], pier = [], bg = clean(lathe([[0, 0], [0.055, 0], [0.055, 0.04], [0.035, 0.09], [0.065, 0.28], [0.04, 0.45], [0.055, 0.5], [0, 0.5]], 5));
    const wall = (u0, v0, u1, v1) => {
      const len = Math.hypot(u1 - u0, v1 - v0), nb = Math.floor(len / 0.5), ux = (u1 - u0) / len, vz = (v1 - v0) / len;
      for (let q = 0; q <= nb; q++) { const f = q * (len / nb), u = u0 + ux * f, v = v0 + vz * f; if (v < -28.9 && u > 38.5 && u < 50.2) continue; if (q === 0 || q === nb) continue; bal.push(M(u, STRIPTOP + 0.22, v)); }
      const np = Math.max(1, Math.round(len / 3.3));
      for (let q = 0; q <= np; q++) { const f = q * (len / np), u = u0 + ux * f, v = v0 + vz * f; if (v < -28.9 && u > 38.2 && u < 50.5) continue; pier.push([u, v]); }
    };
    const sd = 0.17;
    wall(26.5 + sd, -29.2 + sd, 62.2 - sd, -29.2 + sd); wall(62.2 - sd, -22.3 - sd, 26.5 + sd, -22.3 - sd); wall(26.5 + sd, -29.2 + sd, 26.5 + sd, -22.3 - sd); wall(62.2 - sd, -29.2 + sd, 62.2 - sd, -22.3 - sd);
    bldg.add(instanced(bg, mats.urn, bal, 'hg_balusters'));
    for (const [u, v] of pier) {
      B.add('trim', new THREE.BoxGeometry(0.42, 0.95, 0.42), M(u, STRIPTOP + 0.45, v)); B.add('trim', new THREE.BoxGeometry(0.52, 0.08, 0.52), M(u, STRIPTOP + 0.95, v));
      urns.push({ plain: true, u, v, y: STRIPTOP + 0.99 });
    }
    // central pavilion with the arched window (rises above the terrace)
    const pu0 = 39.2, pu1 = 49.5, pv0 = -28.6, pv1 = -24.0, py = 51.4;
    B.add('wall', new THREE.BoxGeometry(pu1 - pu0, py - STRIPTOP, pv1 - pv0), M((pu0 + pu1) / 2, (py + STRIPTOP) / 2, (pv0 + pv1) / 2));
    B.add('trim', new THREE.BoxGeometry(pu1 - pu0 + 0.7, 0.55, pv1 - pv0 + 0.7), M((pu0 + pu1) / 2, py + 0.275, (pv0 + pv1) / 2));
    B.add('trim', new THREE.BoxGeometry(pu1 - pu0 + 0.3, 0.2, pv1 - pv0 + 0.3), M((pu0 + pu1) / 2, py - 0.5, (pv0 + pv1) / 2));
    const FP = new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1)).setPosition(pu1, 0, pv0);
    const pw = pu1 - pu0, cc = pw / 2;
    ebox('trim', FP, cc - 1.9, cc + 1.9, STRIPTOP + 0.05, 50.3, -0.04, 0.16);
    quad(glassKey('door', 1), FP, cc - 1.5, cc + 1.5, STRIPTOP + 0.4, 49.6, 0.17);
    const arch = new THREE.CircleGeometry(1.5, 20, 0, Math.PI).translate(cc, 49.6, 0.17); B.add('g_door_1', arch, FP, { uv: false });
    ebox('frame', FP, cc - 1.5, cc + 1.5, 49.6, 49.66, 0.17, 0.21); ebox('frame', FP, cc - 0.03, cc + 0.03, STRIPTOP + 0.4, 51.1, 0.17, 0.21);
    ebox('trim', FP, cc - 3.9, cc - 3.0, STRIPTOP + 0.2, 50.8, -0.04, 0.22); ebox('trim', FP, cc + 3.0, cc + 3.9, STRIPTOP + 0.2, 50.8, -0.04, 0.22);
  }

  // ---------------------------------------------------------------- the pool, its deck, coping, ladders and the court
  {
    const [u0, u1, v0, v1] = POOL, y = GREF + 0.1;
    water.side = THREE.FrontSide;
    addMesh(new THREE.PlaneGeometry(u1 - u0, v1 - v0).rotateX(-Math.PI / 2).translate((u0 + u1) / 2, y + 0.02, (v0 + v1) / 2), water, 'hg_water');
    const cp = (a0, a1, b0, b1) => B.add('coping', new THREE.BoxGeometry(a1 - a0, 0.12, b1 - b0), M((a0 + a1) / 2, GREF + 0.07, (b0 + b1) / 2));
    cp(u0 - 0.5, u1 + 0.5, v0 - 0.5, v0); cp(u0 - 0.5, u1 + 0.5, v1, v1 + 0.5); cp(u0 - 0.5, u0, v0, v1); cp(u1, u1 + 0.5, v0, v1);
    for (let k = 1; k < 8; k++) { const vv = v0 + k * (v1 - v0) / 8; B.add('dark', new THREE.BoxGeometry(u1 - u0 - 2, 0.01, 0.1), M((u0 + u1) / 2, y + 0.035, vv)); }
    B.add('dark', new THREE.BoxGeometry(u1 - u0 - 2, 0.01, 0.2), M((u0 + u1) / 2, y + 0.037, (v0 + v1) / 2));
    // paved deck round the pool (court walls to coping), with a joint pattern
    const dk = (a0, a1, b0, b1) => B.add('step', new THREE.BoxGeometry(a1 - a0, 0.3, b1 - b0), M((a0 + a1) / 2, GREF - 0.07, (b0 + b1) / 2));
    dk(29.3, 59.2, -22.2, v0 - 0.5); dk(29.3, 59.2, v1 + 0.5, -7.3); dk(29.3, u0 - 0.5, v0 - 0.5, v1 + 0.5); dk(u1 + 0.5, 59.2, v0 - 0.5, v1 + 0.5);
    // ladders (two chrome rails and a loop) at the east end, a diving stand and board at the west end
    for (const vv of [v0 + 2.5, v1 - 2.5]) for (const dz of [-0.2, 0.2]) {
      B.add('steel', new THREE.CylinderGeometry(0.025, 0.025, 0.7, 6), M(u1 + 0.25, GREF + 0.4, vv + dz));
      B.add('steel', new THREE.TorusGeometry(0.2, 0.02, 4, 8, Math.PI).rotateY(Math.PI / 2), M(u1 + 0.25, GREF + 0.72, vv));
    }
    B.add('steel', new THREE.BoxGeometry(0.4, 0.5, 0.5), M(u0 - 0.2, GREF + 0.3, (v0 + v1) / 2)); B.add('step', new THREE.BoxGeometry(2.4, 0.06, 0.5), M(u0 + 0.7, GREF + 0.55, (v0 + v1) / 2));
    // starting blocks along the east end
    for (let q = 0; q < 6; q++) B.add('coping', new THREE.BoxGeometry(0.5, 0.35, 0.7), M(u1 + 0.9, GREF + 0.17, v0 + 0.9 + q * (v1 - v0 - 1.8) / 5));
  }

  // ---------------------------------------------------------------- roof: skylights (glazed gables on curbs), penthouses, vents
  {
    const sky = [[22, 45.5, 5.0, 10.0], [50, 73.5, 5.0, 10.0], [79, 91.5, 4.0, 10.0], [-1.5, 12, 5.0, 10.0], [-5, 13.5, -37.2, -31.5], [77.5, 95, -37.2, -31.5], [31, 57, 12.5, 17.5]];
    for (const [u0, u1, v0, v1] of sky) {
      if (![[u0, v0], [u1, v0], [u0, v1], [u1, v1]].every(([u, v]) => inPoly(OUT, u, v) && !HOLES.some((h) => inPoly(h, u, v)))) { console.warn('[hearstgym] skylight outside roof', u0, v0); continue; }
      const len = u1 - u0, wd = v1 - v0, cu = (u0 + u1) / 2, cv = (v0 + v1) / 2, curb = 0.5, ht = Math.min(1.5, wd * 0.28);
      B.add('trim', new THREE.BoxGeometry(len + 0.3, curb + 0.1, wd + 0.3), M(cu, ROOF + curb / 2 - 0.0, cv));
      const sh = new THREE.Shape(); sh.moveTo(-wd / 2, 0); sh.lineTo(wd / 2, 0); sh.lineTo(0, ht); sh.closePath();
      const gg = new THREE.ExtrudeGeometry(sh, { depth: len, bevelEnabled: false, curveSegments: 1 }); gg.rotateY(Math.PI / 2); gg.translate(u0, ROOF + curb + 0.05, cv);
      B.add('sky', gg, null);
      B.add('steel', new THREE.BoxGeometry(len, 0.08, 0.08), M(cu, ROOF + curb + 0.05 + ht, cv));
    }
    // penthouses, vent hoods and ladders on the roof (positions from the aerial, refs/r05)
    const pent = [[18, 22, 10.5, 12.5, 1.6], [66, 69, 16, 18, 1.2], [84, 87, 14, 16, 1.0], [2, 5, -30, -28, 1.1], [86, 89, -33, -31, 1.1], [41, 45, 17, 19, 1.4]];
    for (const [u0, u1, v0, v1, h] of pent) {
      if (![[u0, v0], [u1, v0], [u0, v1], [u1, v1]].every(([u, v]) => inPoly(OUT, u, v) && !HOLES.some((hh) => inPoly(hh, u, v)))) continue;
      B.add('wall', new THREE.BoxGeometry(u1 - u0, h, v1 - v0), M((u0 + u1) / 2, ROOF + h / 2 - 0.05, (v0 + v1) / 2));
      B.add('trim', new THREE.BoxGeometry(u1 - u0 + 0.3, 0.12, v1 - v0 + 0.3), M((u0 + u1) / 2, ROOF + h + 0.01, (v0 + v1) / 2));
    }
    for (const [u, v] of [[10, 18], [30, 3], [60, 3], [90, 3], [8, -34], [84, -34], [48, 8]]) {
      if (!inPoly(OUT, u, v) || HOLES.some((hh) => inPoly(hh, u, v))) continue;
      B.add('steel', new THREE.CylinderGeometry(0.28, 0.35, 0.5, 8), M(u, ROOF + 0.2, v)); B.add('steel', new THREE.CylinderGeometry(0.45, 0.45, 0.05, 8), M(u, ROOF + 0.5, v));
    }
  }

  // ---------------------------------------------------------------- urns (instanced lathe): on the parapet above the pilasters, flanking the main door, on the terrace piers
  const urnGeo = clean(lathe([[0, 0], [0.22, 0], [0.16, 0.16], [0.3, 0.45], [0.33, 0.62], [0.16, 0.92], [0.24, 1.0], [0, 1.08]], 8));
  const um = urns.map((o) => {
    if (o.plain) return M(o.u, o.y, o.v, 0, 0.8, 0.8, 0.8);
    const p = new THREE.Vector3(o.s, o.y !== undefined ? o.y : ROOF + 0.25, o.t === undefined ? 0 : o.t).applyMatrix4(o.Fm);
    if (o.y === undefined) p.y = TOP - 0.02;
    const s = o.y !== undefined ? 1 : 0.9;
    return M(p.x, p.y, p.z, 0, s, s, s);
  });
  if (um.length) bldg.add(instanced(urnGeo, mats.urn, um, 'hg_urns'));
  if (dents.length) bldg.add(instanced(clean(new THREE.BoxGeometry(0.2, 0.15, 0.13)), mats.trim, dents, 'hg_dentils'));

  // ---------------------------------------------------------------- night: entrance lamps (<= 4 point lights)
  if (NIGHT || DUSK) for (const [u, v] of lights.slice(0, 4)) { const pl = new THREE.PointLight(0xffc477, NIGHT ? 9 : 4, 13, 1.6); pl.position.set(u, FLOOR + 3.6, v); bldg.add(pl); }

  const tris0 = B.build(mats, bldg);
  bldg.traverse((m) => { if (m.isMesh && /^doe_/.test(m.name)) m.name = m.name.replace('doe_', 'hg_'); });
  let tris = tris0; for (const m of meshes) tris += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
  bldg.traverse((m) => { if (m.isInstancedMesh) tris += m.count * m.geometry.attributes.position.count / 3; });
  zbias(root, { hg_wall: 1, hg_trim: 2, hg_coping: 3, hg_pil: 2, hg_step: 2, hg_bronze: 3, hg_frame: 5, hg_dark: 4, hg_steel: 3, hg_lamp: 4, hg_rust: 4 });
  root.userData.triangles = Math.round(tris);
  root.userData.buildMs = Math.round(performance.now() - t0);
  { const br = {}; bldg.traverse((m) => { if (m.isMesh) br[m.name] = Math.round((m.isInstancedMesh ? m.count : 1) * (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3); }); console.log('[hearstgym] breakdown ' + JSON.stringify(br)); }
  console.log('[hearstgym] build ' + root.userData.buildMs + ' ms, ' + root.userData.triangles + ' triangles, ' + T + ' | ' + doorLog.join(' ; '));
  return root;
}
