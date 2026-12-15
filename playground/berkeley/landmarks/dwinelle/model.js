// Dwinelle Hall, UC Berkeley (Weihe, Frick & Kruse, 1949-52; two office floors added 1996-98). Pass 2 (opus), rebuilt from
// photos: see opus/NOTES.md and opus/refs/INDEX.md. A reinforced-concrete complex in cream stucco on a slope west of Sather
// Gate: the seven-storey office block (levels A-G) round Ishi Court, hipped red-tile roofs on its north and west wings, flat
// roofs on the east and south wings (whose two top floors, the 1998 addition, are a greyish taupe outside); every courtyard
// wall is rust red. The classroom block (levels B-F, taller storeys) faces Dwinelle Plaza with a three-storey hipped front:
// three entrances, tall ground-floor windows, a balcony with a lattice rail on level E; behind it the flat-topped lecture-hall
// block, to the south the long hip-and-flat south wing, to the east the cross wing (two hips round a light well) on Sather
// Road. Each wing is a rectangle in its own rotated frame (FR). Walls are built bay by bay with real window openings
// (reveals, glass set back), seated on the ground (base to ground - 0.6 on the perimeter).
import * as THREE from 'three';
import { envGradient, envNight, rng } from '../doe/tex.js?v=2';
import { splitTrees } from '../trees/model.js';
import { zbias } from '../trees/zbias.js';
import { cloneTexture } from '../lib/texmemo.js?v=1';
import { stuccoTex, winTex, doorTex, latticeTex, plateTex, surTex } from './tex.js?v=3';

// ------------------------------------------------------------------ plan (OSM relation 18934; frames checked on the z21 aerial)
const OUT = [[-210.05, 118.41], [-237.27, 126.32], [-237.81, 124.65], [-238.27, 123.21], [-236.86, 122.63], [-242.69, 102.49], [-235.63, 99.98], [-239.92, 86.23], [-271.56, 96.13], [-301.97, 105.65], [-285.71, 159.68], [-278.75, 157.34], [-273.41, 155.53], [-273.63, 154.99], [-260.9, 151.31], [-255.97, 172.98], [-252.12, 189.88], [-256.78, 190.87], [-256.25, 195.49], [-260.43, 196.26], [-257.99, 211.17], [-191.91, 200.29], [-193.1, 192.95], [-194.32, 185.5], [-198.82, 186.28], [-199.6, 181.55], [-216.04, 184.28], [-217.85, 176.68], [-220.87, 162.96], [-221.77, 158.89], [-222.45, 155.8], [-225.19, 143.15], [-209.25, 138.56], [-210.4, 134.1], [-208.27, 133.43], [-206.04, 132.71], [-208.09, 125.38]];
const FR = { R: [[-301.97, 105.65], -17.4], X: [[-237.27, 126.32], -16.8], C: [[-225.19, 143.15], -12.5], S: [[-191.91, 200.29], -9.4] };
const fw = (f, u, v) => { const [[ox, oz], th] = FR[f], t = th * Math.PI / 180, c = Math.cos(t), s = Math.sin(t); return [ox + u * c - v * s, oz + u * s + v * c]; };
const fl = (f, x, z) => { const [[ox, oz], th] = FR[f], t = th * Math.PI / 180, c = Math.cos(t), s = Math.sin(t), dx = x - ox, dz = z - oz; return [dx * c + dz * s, -dx * s + dz * c]; };
const INNER = [[-277.41, 142.64], [-285.59, 113.91], [-256.36, 105.51], [-247.98, 133.75]];     // Ishi Court (OSM inner way)
const inPoly = (poly, x, z) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, zi] = poly[i], [xj, zj] = poly[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };

export const footprint = OUT;
export const carveLayers = ['zone', 'props', 'site'];
export const carveAboveY = 20.0;
function offsetPoly(poly, d) {                                     // grow a polygon by d metres (per-vertex bisector, mitre limited)
  let a = 0; for (let i = 0; i < poly.length; i++) { const [x0, z0] = poly[i], [x1, z1] = poly[(i + 1) % poly.length]; a += x0 * z1 - x1 * z0; }
  const sg = a > 0 ? 1 : -1, n = poly.length;
  return poly.map(([x, z], i) => {
    const [px, pz] = poly[(i + n - 1) % n], [qx, qz] = poly[(i + 1) % n];
    const e1 = [x - px, z - pz], e2 = [qx - x, qz - z], l1 = Math.hypot(...e1) || 1, l2 = Math.hypot(...e2) || 1;
    const n1 = [sg * e1[1] / l1, -sg * e1[0] / l1], n2 = [sg * e2[1] / l2, -sg * e2[0] / l2];
    let bx = n1[0] + n2[0], bz = n1[1] + n2[1]; const bl = Math.hypot(bx, bz) || 1; bx /= bl; bz /= bl;
    const k = Math.min(1 / Math.max(0.5, bx * n1[0] + bz * n1[1]), 2);
    return [x + bx * d * k, z + bz * d * k];
  });
}
// the old generic block's walls and trim sit a little outside the OSM outline: clear that margin in the zone layer too
export const carveRegions = [{ poly: offsetPoly(OUT, 2.6), aboveY: 20.0, layers: ['zone'] }];

// ------------------------------------------------------------------ trees (unchanged since pass 1: same rectangles, same test)
const TREE_RECTS = [['R', [0, 65.1, 0, 14.5]], ['R', [0, 13.4, 6.7, 56.4]], ['R', [43.6, 57.3, 14.5, 43]], ['R', [13.4, 57.3, 43, 56.2]], ['X', [-0.3, 28.4, 0, 19.8]],
  ['C', [-36.5, -18, 0, 42.1]], ['C', [-18.5, 0, 0, 42.1]], ['S', [-62.5, -4.5, -19.9, 0]], ['S', [-67, -62.5, -15.2, 0]], ['S', [-4.5, 0, -15, 0]]];
const TREE_TOP = 56;
const EXTRA = [['C', [0, 4.8, 1.0, 41.0]], ['X', [28.4, 31.0, 3.5, 12.0]], ['X', [28.4, 31.0, 11.5, 19.0]]];
function clips(x, y, z) {
  if (y > TREE_TOP) return false;
  for (const [f, r] of TREE_RECTS) { const [u, v] = fl(f, x, z); if (u > r[0] - 0.9 && u < r[1] + 0.9 && v > r[2] - 0.9 && v < r[3] + 0.9) return true; }
  for (const [f, r] of EXTRA) { const [u, v] = fl(f, x, z); if (u > r[0] && u < r[1] && v > r[2] && v < r[3] && y < 40) return true; }
  return false;
}
const trisOf = (e, id) => { if (!e._byComp) { const m = new Map(), c = e.comp; for (let k = 0; k < c.length; k++) { const r = c[k]; if (r < 0) continue; let a = m.get(r); if (!a) m.set(r, a = []); a.push(k); } e._byComp = m; } return e._byComp.get(id) || []; };
function treeCheck(root) {
  const { meshes, trees } = splitTrees(root, [-330, -170, 60, 230]);
  const v = new THREE.Vector3(), bad = [];
  for (const t of trees) {
    let hit = false;
    for (const { mesh, id } of t.parts) {
      const { m, idx } = mesh, pos = m.geometry.attributes.position;
      for (const k of trisOf(mesh, id)) {
        if (hit) break;
        const L = []; let cx = 0, cy = 0, cz = 0;
        for (let j = 0; j < 3; j++) { v.fromBufferAttribute(pos, idx[3 * k + j]).applyMatrix4(m.matrixWorld); L.push([v.x, v.y, v.z]); cx += v.x / 3; cy += v.y / 3; cz += v.z / 3; }
        L.push([cx, cy, cz]); for (let j = 0; j < 3; j++) L.push([(L[j][0] + L[(j + 1) % 3][0]) / 2, (L[j][1] + L[(j + 1) % 3][1]) / 2, (L[j][2] + L[(j + 1) % 3][2]) / 2]);
        for (const [x, y, z] of L) if (clips(x, y, z)) { hit = true; break; }
      }
      if (hit) break;
    }
    if (hit) bad.push(t);
  }
  return { meshes, bad, n: trees.length };
}
function removeTrees(bad) {
  const dead = new Map();
  for (const t of bad) for (const { mesh, id } of t.parts) { let s = dead.get(mesh); if (!s) dead.set(mesh, s = new Set()); s.add(id); }
  for (const [e, ids] of dead) {
    const keep = []; let changed = false;
    for (let t = 0; t < e.idx.length; t += 3) { if (ids.has(e.comp[t / 3])) { changed = true; continue; } keep.push(e.idx[t], e.idx[t + 1], e.idx[t + 2]); }
    if (changed) { e.m.geometry.setIndex(keep); if (e.m.geometry.boundsTree) e.m.geometry.boundsTree = undefined; }
  }
}
export function clearTrees(treesRoot) {
  const a = treeCheck(treesRoot); removeTrees(a.bad);
  const b = treeCheck(treesRoot);
  window.__dwinelleTrees = { before: a.bad.length, after: b.bad.length, examined: a.n, at: a.bad.map((t) => [+t.x.toFixed(1), +t.z.toFixed(1)]) };
  console.log('[dwinelle] trees examined ' + a.n + '; clipping the building: before ' + a.bad.length + ', removed, after ' + b.bad.length + ' at ' + JSON.stringify(window.__dwinelleTrees.at));
  return a.bad.length;
}

// ------------------------------------------------------------------ levels (m, map y). Office block A-G at 3.4 m; classroom
// block B-F with a tall level D (the plaza floor, lecture-hall foyers); storeys measured on the Campanile photo (office 3.2 m,
// classroom 4.45 m, against the 3.83 m classroom bay). Wikipedia: classroom C, D, E meet office C-F, F meets G.
const OFF = { A: 25.1, B: 28.3, C: 31.5, D: 34.7, E: 37.9, F: 41.1, G: 44.3 };
const CLS = { B: 26.5, C: 31.1, D: 35.7, E: 41.4, F: 45.4 };
const RING_EAVE = 48.3, RING_FLAT = 47.9, CLS_EAVE = 50.2, X_EAVE = 45.0, S_EAVE = 46.1, CW_EAVE = 44.6;
const ow = (y, kind = 'new') => ({ y, kind, sill: 0.9, h: 1.65, w: 1.35 });
const OFFICE_ROWS = [ow(OFF.A), ow(OFF.B), ow(OFF.C), ow(OFF.D), ow(OFF.E), ow(OFF.F, 'new'), ow(OFF.G, 'new')];
const cw = (y, o = {}) => ({ y, kind: 'class', sill: 1.0, h: 2.35, w: 1.65, ...o });
const CLASS_ROWS = [cw(CLS.B, { h: 2.0 }), cw(CLS.C, { h: 2.3 }), cw(CLS.D, { sill: 1.0, h: 3.2, kind: 'tall' }), cw(CLS.E, { sill: 0.05, h: 2.95 }), cw(CLS.F, { sill: 0.7, h: 2.35 })];
const SOUTH_ROWS = [cw(CLS.B, { h: 2.0, w: 1.5 }), cw(CLS.C, { h: 2.2, w: 1.5 }), cw(CLS.D, { sill: 0.9, h: 2.8, w: 1.5 }), cw(CLS.E, { sill: 0.5, w: 1.5, h: 2.2 })];
const LECT_ROWS = [cw(CLS.B, { h: 1.9, w: 1.5, every: 2 }), cw(CLS.D + 0.3, { h: 1.8, w: 1.5, every: 2 })];

// the wings. rect = walls [u0,u1,v0,v1] in frame f; eave = top of the walls; roof: hip | hipflat (hip to a flat top, `run`
// wide) | flat (gravel behind a parapet up to the eave); ring = office block (courtyard faces are rust red); taupe = the
// 1998 floors are taupe outside above this height.
const MASSES = [
  { id: 'N1', f: 'R', rect: [0, 65.1, 0, 14.5], eave: RING_EAVE, roof: { t: 'hip' }, rows: OFFICE_ROWS, bay: 3.3, ring: true },
  { id: 'W1', f: 'R', rect: [0, 13.4, 14.5, 56.4], roofRect: [0, 13.4, 6.7, 56.4], eave: RING_EAVE, roof: { t: 'hip', openV0: true }, rows: OFFICE_ROWS, bay: 3.3, ring: true },
  { id: 'E1', f: 'R', rect: [43.6, 57.3, 14.5, 43], eave: RING_FLAT + 0.7, roof: { t: 'flat', y: RING_FLAT }, rows: OFFICE_ROWS, bay: 3.3, ring: true, taupe: OFF.F - 0.15 },
  { id: 'S1', f: 'R', rect: [13.4, 57.3, 43, 56.2], eave: RING_FLAT + 0.7, roof: { t: 'flat', y: RING_FLAT }, rows: OFFICE_ROWS, bay: 3.3, ring: true, taupe: OFF.F - 0.15 },
  { id: 'X', f: 'X', rect: [-0.3, 28.4, 0, 9.9], eave: X_EAVE, roof: { t: 'hip' }, rows: OFFICE_ROWS.slice(1, 6), bay: 3.3 },
  { id: 'X2', f: 'X', rect: [-0.3, 28.4, 9.9, 19.8], eave: X_EAVE - 0.02, roof: { t: 'hip' }, rows: OFFICE_ROWS.slice(1, 6), bay: 3.3 },
  { id: 'Cw', f: 'C', rect: [-36.5, -18, 0, 42.1], eave: CW_EAVE, roof: { t: 'hipflat', runs: [3.5, 0, 4.0, 3.5], flat: 'tanroof' }, rows: LECT_ROWS, bay: 3.83 },
  { id: 'Ce', f: 'C', rect: [-18.5, 0, 0, 42.1], eave: CLS_EAVE, roof: { t: 'hip' }, rows: CLASS_ROWS, bay: 3.83 },
  { id: 'Sa', f: 'S', rect: [-62.5, -4.5, -19.9, 0], eave: S_EAVE, roof: { t: 'hipflat', run: 6.6 }, rows: SOUTH_ROWS, bay: 3.6 },
  { id: 'Sb', f: 'S', rect: [-67, -62.5, -15.2, 0], eave: S_EAVE - 0.03, roof: { t: 'hipflat', run: 2.0 }, rows: SOUTH_ROWS, bay: 3.6 },
  { id: 'Sc', f: 'S', rect: [-4.5, 0, -15, 0], eave: S_EAVE - 0.06, roof: { t: 'hipflat', run: 2.1 }, rows: SOUTH_ROWS, bay: 3.6 },
];
MASSES.forEach((m, i) => { m.idx = i; m.corners = [[m.rect[0], m.rect[2]], [m.rect[1], m.rect[2]], [m.rect[1], m.rect[3]], [m.rect[0], m.rect[3]]].map(([u, v]) => fw(m.f, u, v)); });
const byId = (id) => MASSES.find((m) => m.id === id);
const inRect = (m, x, z, pad = 0, r = m.rect) => { const [u, v] = fl(m.f, x, z); return u > r[0] - pad && u < r[1] + pad && v > r[2] - pad && v < r[3] + pad; };

// ------------------------------------------------------------------ geometry accumulator (one merged mesh per material)
class Acc {
  constructor() { this.m = new Map(); }
  a(k) { let a = this.m.get(k); if (!a) this.m.set(k, a = { p: [], n: [], u: [] }); return a; }
  // a, b, c, d counter-clockwise seen from the front; want = optional [x,y,z] the face should point to (fixes the winding)
  quad(k, A, B, C, D, uv, want) {
    let ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = D[0] - A[0], vy = D[1] - A[1], vz = D[2] - A[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (want && nx * want[0] + ny * want[1] + nz * want[2] < 0) { [B, D] = [D, B]; uv = [uv[0], uv[3], uv[2], uv[1]]; nx = -nx; ny = -ny; nz = -nz; }
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const a = this.a(k);
    for (const i of [0, 1, 2, 0, 2, 3]) { const P = [A, B, C, D][i]; a.p.push(P[0], P[1], P[2]); a.n.push(nx, ny, nz); a.u.push(uv[i][0], uv[i][1]); }
  }
  tri(k, A, B, C, uv, want) {
    let ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (want && nx * want[0] + ny * want[1] + nz * want[2] < 0) { [B, C] = [C, B]; uv = [uv[0], uv[2], uv[1]]; nx = -nx; ny = -ny; nz = -nz; }
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const a = this.a(k);
    for (let i = 0; i < 3; i++) { const P = [A, B, C][i]; a.p.push(P[0], P[1], P[2]); a.n.push(nx, ny, nz); a.u.push(uv[i][0], uv[i][1]); }
  }
  build(mats, group) {
    let tris = 0, calls = 0; const hide = (new URLSearchParams(location.search).get('hide') || '').split(',');
    for (const [k, a] of this.m) {
      if (hide.includes(k)) continue;
      if (!mats[k]) { console.warn('[dwinelle] no material', k); continue; }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(a.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(a.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(a.u, 2));
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mats[k]); m.name = 'dwinelle_' + k; m.castShadow = !/^g_|door|lattice|plate|curtain|sky/.test(k); m.receiveShadow = true;
      group.add(m); tris += a.p.length / 9; calls++;
    }
    return { tris, calls };
  }
}

// ------------------------------------------------------------------ build
export async function build(THREE_, ctx) {
  const t0 = performance.now();
  const TM = ctx.time || 'day', NIGHT = TM === 'night', DUSK = TM === 'dusk';
  const Q = new URLSearchParams(location.search);
  const A = new Acc(), R = rng(1952);
  const gnd = (x, z) => { const y = ctx.sampleGround(x, z); return Number.isFinite(y) ? y : 30; };

  // ---- faces: a wall plane with P (start, world xz), t (along, to the right seen from outside), n (outward)
  const W = (F, s, y, d = 0) => [F.P[0] + F.t[0] * s + F.n[0] * d, y, F.P[1] + F.t[1] * s + F.n[1] * d];
  const N3 = (F) => [F.n[0], 0, F.n[1]], T3 = (F) => [F.t[0], 0, F.t[1]];
  const UVM = 1 / 4;                                                                   // stucco tile every 4 m
  const fq = (k, F, s0, s1, y0, y1, d = 0, uv) => A.quad(k, W(F, s0, y0, d), W(F, s1, y0, d), W(F, s1, y1, d), W(F, s0, y1, d),
    uv || [[s0 * UVM, y0 * UVM], [s1 * UVM, y0 * UVM], [s1 * UVM, y1 * UVM], [s0 * UVM, y1 * UVM]], N3(F));
  const sideQ = (k, F, s, y0, y1, d0, d1, dir) => {                                   // a plane across the wall at s (jamb, box side)
    const t = T3(F); A.quad(k, W(F, s, y0, d0), W(F, s, y0, d1), W(F, s, y1, d1), W(F, s, y1, d0), [[d0 * UVM, y0 * UVM], [d1 * UVM, y0 * UVM], [d1 * UVM, y1 * UVM], [d0 * UVM, y1 * UVM]], [t[0] * dir, 0, t[2] * dir]);
  };
  const flatQ = (k, F, s0, s1, y, d0, d1, dir) => A.quad(k, W(F, s0, y, d0), W(F, s1, y, d0), W(F, s1, y, d1), W(F, s0, y, d1), [[s0 * UVM, d0 * UVM], [s1 * UVM, d0 * UVM], [s1 * UVM, d1 * UVM], [s0 * UVM, d1 * UVM]], [0, dir, 0]);
  const fbox = (k, F, s0, s1, y0, y1, d0, d1, { back = false, bottom = true, l = true, r = true } = {}) => {
    fq(k, F, s0, s1, y0, y1, d1);
    if (back) A.quad(k, W(F, s1, y0, d0), W(F, s0, y0, d0), W(F, s0, y1, d0), W(F, s1, y1, d0), [[0, 0], [1, 0], [1, 1], [0, 1]], N3(F).map((c) => -c));
    if (l) sideQ(k, F, s0, y0, y1, d0, d1, -1); if (r) sideQ(k, F, s1, y0, y1, d0, d1, 1);
    flatQ(k, F, s0, s1, y1, d0, d1, 1); if (bottom) flatQ(k, F, s0, s1, y0, d0, d1, -1);
  };
  const framePt = (f, u, v, y) => { const [x, z] = fw(f, u, v); return [x, y, z]; };
  const rbox = (k, f, u0, u1, y0, y1, v0, v1, { top = true } = {}) => {               // box in frame f: 4 walls + top
    const th = FR[f][1] * Math.PI / 180, U = [Math.cos(th), 0, Math.sin(th)], V = [-Math.sin(th), 0, Math.cos(th)];
    const P = (u, v, y) => framePt(f, u, v, y);
    const L = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) * UVM;
    const wall = (a, b, want) => { const l = L(a, b); A.quad(k, P(...a, y0), P(...b, y0), P(...b, y1), P(...a, y1), [[0, y0 * UVM], [l, y0 * UVM], [l, y1 * UVM], [0, y1 * UVM]], want); };
    wall([u0, v0], [u1, v0], V.map((c) => -c)); wall([u1, v0], [u1, v1], U); wall([u1, v1], [u0, v1], V); wall([u0, v1], [u0, v0], U.map((c) => -c));
    if (top) A.quad(k, P(u0, v0, y1), P(u1, v0, y1), P(u1, v1, y1), P(u0, v1, y1), [[u0 * UVM, v0 * UVM], [u1 * UVM, v0 * UVM], [u1 * UVM, v1 * UVM], [u0 * UVM, v1 * UVM]], [0, 1, 0]);
  };
  // a sloped roof quad / triangle with uv along the eave and up the slope (m / 1.6)
  const slopeUV = (pts, sc = 1 / 1.6) => {
    const [a, b] = pts, e = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    const c = pts[pts.length - 1], n = new THREE.Vector3().crossVectors(e, new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2])).normalize();
    if (n.y < 0) n.negate();
    const sd = new THREE.Vector3().crossVectors(n, e).normalize();
    return pts.map((q) => { const r = new THREE.Vector3(q[0] - a[0], q[1] - a[1], q[2] - a[2]); return [r.dot(e) * sc, r.dot(sd) * sc]; });
  };
  const roofQ = (k, a, b, c, d) => A.quad(k, a, b, c, d, slopeUV([a, b, c, d]), [0, 1, 0]);
  const roofT = (k, a, b, c) => A.tri(k, a, b, c, slopeUV([a, b, c]), [0, 1, 0]);

  // ---- edges of every wing (k: 0 = v0 side, 1 = u1, 2 = v1, 3 = u0)
  for (const m of MASSES) {
    const th = FR[m.f][1] * Math.PI / 180, U = [Math.cos(th), Math.sin(th)], V = [-Math.sin(th), Math.cos(th)];
    const cs = m.corners, spec = [[0, 1, [-V[0], -V[1]]], [1, 2, U], [2, 3, V], [3, 0, [-U[0], -U[1]]]];
    m.edges = spec.map(([a, b, n], k) => {
      let P = cs[a], Qp = cs[b]; const t = [n[1], -n[0]];
      if ((Qp[0] - P[0]) * t[0] + (Qp[1] - P[1]) * t[1] < 0) [P, Qp] = [Qp, P];
      return { m, k, P, t, n, L: Math.hypot(Qp[0] - P[0], Qp[1] - P[1]) };
    });
  }
  const sOf = (e, x, z) => (x - e.P[0]) * e.t[0] + (z - e.P[1]) * e.t[1];
  const eg = (e, s, d) => gnd(...[e.P[0] + e.t[0] * s + e.n[0] * d, e.P[1] + e.t[1] * s + e.n[1] * d]);
  const coverAt = (x, z, except) => { let c = -1e9; for (const m of MASSES) if (m !== except && inRect(m, x, z)) c = Math.max(c, m.eave); return c; };
  const gRange = (e, s0, s1, ds = [0.3, 1.5]) => { let lo = 1e9, hi = -1e9; for (let f = 0; f <= 1.0001; f += 0.25) for (const d of ds) { const g = eg(e, s0 + (s1 - s0) * f, d); lo = Math.min(lo, g); hi = Math.max(hi, g); } return [lo, hi]; };

  // ---- materials
  const env = NIGHT ? envNight() : envGradient();
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const tp = (name, s, color, o = {}) => { const t = ctx.texPair(name), al = cloneTexture(t.albedo), nm = cloneTexture(t.normal); for (const k of [al, nm]) { k.repeat.set(s, s); k.wrapS = k.wrapT = THREE.RepeatWrapping; k.needsUpdate = true; } return std({ map: al, normalMap: nm, color, roughness: 0.85, ...o }); };
  const lift = NIGHT ? 0x000000 : DUSK ? 0x100f0c : 0x1c1b18;
  const litE = NIGHT ? 1.3 : DUSK ? 0.75 : 0;
  const stu = stuccoTex();
  const wallMat = (color) => std({ map: stu, color, roughness: 0.92, emissive: lift });
  const mats = {
    cream: wallMat(0xece6da), rust: wallMat(0xb5603f), taupe: wallMat(0xb3a596), creamR: wallMat(0xd9d2c4), rustR: wallMat(0x9c4f34), taupeR: wallMat(0x9d9183),
    base: tp('light_concrete', 0.35, 0xd5cfc3, { roughness: 0.92, emissive: lift }),
    trim: std({ map: stu, color: 0xf6f3ec, roughness: 0.85, emissive: lift }),
    soffit: std({ color: 0xd8d2c6, roughness: 0.95, emissive: lift }),
    step: tp('light_concrete', 0.5, 0xd6d1c6, { roughness: 0.9, emissive: lift }),
    tile: tp('terracotta_tile', 0.45, 0xe2b6a6, { roughness: 0.72 }),
    tanroof: tp('flat_gravel_roof', 0.3, 0xc9a785, { roughness: 1 }),
    pave: tp('red_brick', 0.5, 0xc7a99a, { roughness: 0.95 }),
    planter: tp('light_concrete', 0.4, 0xb9b2a6, { roughness: 0.95, emissive: lift }),
    shrub: std({ color: 0x5a8a3c, roughness: 1, emissive: NIGHT ? 0x000000 : 0x0c1408 }),
    gravel: tp('flat_gravel_roof', 0.3, 0xc9c6bd, { roughness: 1 }),
    parapetIn: std({ color: 0xc2beb4, roughness: 0.95, emissive: lift }),
    mech: std({ color: 0xb4b6b3, roughness: 0.55, metalness: 0.35, envMap: env, envMapIntensity: 0.5 }),
    barrel: std({ color: 0xaeb3b5, roughness: 0.45, metalness: 0.5, envMap: env, envMapIntensity: 0.6 }),
    iron: std({ color: 0x2b2f2e, roughness: 0.5, metalness: 0.5, envMap: env, envMapIntensity: 0.4 }),
    rail: std({ color: 0xc9ccca, roughness: 0.35, metalness: 0.7, envMap: env, envMapIntensity: 0.6 }),
    skyglass: std({ color: 0x8fb7a5, roughness: 0.2, metalness: 0.4, envMap: env, envMapIntensity: 0.9, emissive: 0xffd9a0, emissiveIntensity: NIGHT ? 0.45 : DUSK ? 0.2 : 0 }),
    lattice: std({ map: latticeTex(), transparent: false, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.6, color: 0xf2f2ee, emissive: lift }),
    plate: std({ map: plateTex(), alphaTest: 0.35, roughness: 0.5, metalness: 0.6 }),
    sur: std({ map: surTex(), alphaTest: 0.5, roughness: 0.85, color: 0xf4f1ea, emissive: lift }),
  };
  mats.lattice.map.repeat.set(1, 1);
  const glassK = (kind, frame = 'w') => {                                              // 3 variants per kind: lit / unlit / dim rooms
    const r = R(), v = r < 0.38 ? 0 : r < 0.8 ? 1 : 2, k = 'g_' + kind + v; void frame;
    if (!mats[k]) mats[k] = std({ map: winTex(kind, { v }), roughness: 0.3, metalness: 0.15, envMap: env, envMapIntensity: 0.55, emissive: 0xffffff, emissiveMap: winTex(kind, { lit: true, v }), emissiveIntensity: v === 1 ? 0 : litE * (v === 2 ? 0.7 : 1) });
    return k;
  };
  const doorK = (leaves = 2) => { const k = 'door' + leaves; if (!mats[k]) mats[k] = std({ map: doorTex({ leaves }), roughness: 0.25, metalness: 0.3, envMap: env, envMapIntensity: 0.6, emissive: 0xffffff, emissiveMap: doorTex({ lit: true, leaves }), emissiveIntensity: litE }); return k; };

  // ---- entrances (from OSM entrance nodes, the DAC access page and the photos); each takes over its bay's openings
  const doors = [];
  const eOf = (id, k) => byId(id).edges[k];
  { // 1. the plaza front of the classroom block, level D: three doorways in the middle bays (photos: Commons "Dwinelle hall uc berkeley", DAC)
    const e = eOf('Ce', 1), bw = e.L / 11;
    for (const i of [4, 5, 6]) doors.push({ e, s: (i + 0.5) * bw, w: 2.9, h: 4.2, y: CLS.D, type: 'plaza', bay: i });
  }
  { // 2. Sather Road side: the cross wing's east face, two doors (OSM), the north one under a two-storey glazed portal with a balcony (photo)
    const e = eOf('X2', 1), e2 = eOf('X', 1);
    const s1 = sOf(e, -208.3, 133.4), s2 = sOf(e2, -208.1, 125.4);
    const g1 = Math.max(...[0.5, 2, 4].map((d) => eg(e, s1, d))), g2 = Math.max(...[0.5, 2, 4].map((d) => eg(e2, s2, d)));
    doors.push({ e, s: s1, w: 3.0, h: 3.1, ht: 6.5, y: +(g1 + 1.2).toFixed(2), type: 'portal' });
    doors.push({ e: e2, s: s2, w: 1.9, h: 2.7, y: +(g2 + 0.7).toFixed(2), type: 'plain' });
  }
  { // 3. north face, level B (OSM door, wheelchair; photo: steps with rails)
    const e = eOf('N1', 0), s = sOf(e, -271.6, 96.1), g = Math.max(...[0.5, 2, 4].map((d) => eg(e, s, d)));
    doors.push({ e, s, w: 2.2, h: 2.8, y: Math.max(OFF.B, +(g + 0.5).toFixed(2)), type: 'plain', canopy: true });
    const s2 = sOf(e, ...fw('R', 7.5, 0)), g2 = Math.max(...[0.5, 2].map((d) => eg(e, s2, d)));   // the back entrance by VLSB (DAC photo)
    doors.push({ e, s: s2, w: 1.8, h: 2.6, y: +(g2 + 0.15).toFixed(2), type: 'recess' });
  }
  { // 4. the south wing's east end, level C (OSM node, level:ref C)
    const e = eOf('Sc', 1), s = sOf(e, -193.1, 193.0), g = Math.max(...[0.5, 2].map((d) => eg(e, s, d)));
    doors.push({ e, s, w: 1.9, h: 2.7, y: Math.max(CLS.C, +(g + 0.2).toFixed(2)), type: 'plain' });
  }
  { // 5. west side: Durham Studio Theater (lecture block, level B) and the office block's west door (level A)
    const e = eOf('Cw', 3), s = e.L * 0.62, g = Math.max(...[0.5, 2].map((d) => eg(e, s, d)));
    doors.push({ e, s, w: 2.0, h: 2.7, y: +(g + 0.15).toFixed(2), type: 'recess', plate: true });
    const e2 = eOf('W1', 3), s2 = e2.L * 0.55, g2 = Math.max(...[0.5, 2].map((d) => eg(e2, s2, d)));
    doors.push({ e: e2, s: s2, w: 1.8, h: 2.6, y: +(g2 + 0.15).toFixed(2), type: 'recess' });
  }
  const courtY = (() => { let gm = -1e9; for (let i = 0; i <= 10; i++) for (let j = 0; j <= 10; j++) gm = Math.max(gm, gnd(...fw('R', 14 + 2.9 * i, 15 + 2.75 * j))); return Math.max(OFF.B - 0.05, gm + 0.04); })();
  { // 6. Ishi Court: glass doors in the middle of the north wing's court face (photo), at the court's paving
    const e = eOf('N1', 2), s = sOf(e, ...fw('R', 28.5, 14.5));
    doors.push({ e, s, w: 2.0, h: 2.6, y: +courtY.toFixed(2), type: 'recess', nostoop: true });
  }

  // ---- walls, bay by bay, with real openings
  const stats = { bays: 0, skipped: 0, windows: 0 };
  const DEPTH = 0.24;
  const opening = (F, wk, h, glass, { depth = DEPTH, sill = true, frame = true } = {}) => {     // reveals + glass + sill of a hole [s0,s1,y0,y1]
    const [s0, s1, y0, y1] = h;
    sideQ(wk + 'R', F, s0, y0, y1, -depth, 0, 1); sideQ(wk + 'R', F, s1, y0, y1, -depth, 0, -1);
    flatQ(wk + 'R', F, s0, s1, y1, -depth, 0, -1); flatQ(wk + 'R', F, s0, s1, y0, -depth, 0, 1);
    fq(glass, F, s0, s1, y0, y1, -depth, [[0, 0], [1, 0], [1, 1], [0, 1]]);
    if (sill) { fq('trim', F, s0 - 0.06, s1 + 0.06, y0 - 0.08, y0 + 0.01, 0.06); flatQ('trim', F, s0 - 0.06, s1 + 0.06, y0 + 0.01, 0, 0.06, 1); }
    if (frame) fq('sur', F, s0 - 0.13, s1 + 0.13, y0 - 0.02, y1 + 0.13, 0.015, [[0, 0], [1, 0], [1, 1], [0, 1]]);   // flat white surround (alpha-tested)
  };
  const wallOpen = (F, s0, s1, y0, y1, holes, keyAt, cuts = []) => {                 // wall quads round rectangular holes
    const hs = holes.filter((h) => h[3] > y0 && h[2] < y1 && h[1] > s0 && h[0] < s1);
    const ys = [...new Set([y0, y1, ...cuts, ...hs.flatMap((h) => [h[2], h[3]])])].filter((y) => y >= y0 - 1e-6 && y <= y1 + 1e-6).sort((a, b) => a - b);
    for (let i = 0; i < ys.length - 1; i++) {
      const ya = ys[i], yb = ys[i + 1], ym = (ya + yb) / 2; if (yb - ya < 1e-3) continue;
      const k = keyAt(ym), cut = hs.filter((h) => h[2] < ym && h[3] > ym).sort((a, b) => a[0] - b[0]);
      let s = s0;
      for (const h of cut) { if (h[0] > s + 1e-3) fq(k, F, s, h[0], ya, yb); s = Math.max(s, h[1]); }
      if (s1 > s + 1e-3) fq(k, F, s, s1, ya, yb);
    }
  };
  const plazaE = eOf('Ce', 1), nEast = eOf('N1', 1);
  for (const m of MASSES) {
    for (const e of m.edges) {
      const nb = e === nEast ? 3 : Math.max(1, Math.round(e.L / m.bay)), bw = e.L / nb;
      const mid = [e.P[0] + e.t[0] * e.L / 2 + e.n[0] * 1.5, e.P[1] + e.t[1] * e.L / 2 + e.n[1] * 1.5];
      const court = m.ring && inPoly(INNER, mid[0], mid[1]);
      const tone = court ? 'rust' : 'cream';
      const keyAt = (y) => (court ? 'rust' : (m.taupe && y > m.taupe ? 'taupe' : 'cream'));
      for (let i = 0; i < nb; i++) {
        const s0 = i * bw, s1 = s0 + bw, c = (s0 + s1) / 2;
        let covered = 0, cov = 1e9;
        for (const f of [0.12, 0.5, 0.88]) { const p = [e.P[0] + e.t[0] * (s0 + bw * f) + e.n[0] * 0.35, e.P[1] + e.t[1] * (s0 + bw * f) + e.n[1] * 0.35], cv = coverAt(p[0], p[1], m); if (cv > -1e8) { covered++; cov = Math.min(cov, cv); } }
        if (covered === 3 && cov >= m.eave - 0.05) { stats.skipped++; continue; }
        const [glo, ghi] = gRange(e, s0, s1);
        let yb = glo - 0.6; if (covered === 3) yb = Math.max(yb, cov - 0.4);
        const lowOK = covered === 3 ? cov + 0.35 : ghi + 0.45;
        const holes = [], wins = [];
        const myDoors = doors.filter((d) => d.e === e && d.s > s0 - 0.01 && d.s < s1 + 0.01);
        for (const d of myDoors) holes.push(d.hole = [d.s - d.w / 2, d.s + d.w / 2, d.y, d.y + (d.ht || d.h)]);
        const rows = e === nEast ? [...m.rows.slice(0, 5), { y: OFF.F, kind: 'big', sill: 0.5, h: 6.3, w: 2.5 }] : m.rows;
        for (const r of rows) {
          if (r.every && i % r.every !== (nb > 2 ? 1 : 0)) continue;
          const lift0 = court && r.y === OFF.B ? Math.max(0, courtY + 0.85 - (r.y + r.sill)) : 0;   // the court paving sits above level B: keep the sill 0.85 m over it
          const y0 = r.y + r.sill + lift0, y1 = y0 + r.h - lift0 * 0.5, w = r.w;
          if (y0 < lowOK || y1 > m.eave - 0.45) continue;
          if (myDoors.some((d) => y1 > d.y - 0.2 && y0 < d.y + (d.ht || d.h) + 0.4)) continue;
          if (e === plazaE && r.y === CLS.D && (i === 0 || i === nb - 1)) continue;
          wins.push({ h: [c - w / 2, c + w / 2, y0, y1], kind: r.kind });
        }
        for (const wv of wins) holes.push(wv.h);
        const F = { P: e.P, t: e.t, n: e.n };
        // stucco down to the ground, a concrete base course at the bottom
        const firstWin = wins.length ? Math.min(...wins.map((w) => w.h[2])) : m.eave;
        const plinth = covered === 3 ? yb : Math.min(ghi + 0.35, firstWin - 0.25);
        wallOpen(F, s0, s1, yb, m.eave, holes, (y) => (y < plinth ? 'base' : keyAt(y)), [plinth, ...(m.taupe && !court ? [m.taupe] : [])]);
        for (const wv of wins) { opening(F, keyAt((wv.h[2] + wv.h[3]) / 2), wv.h, glassK(wv.kind, court ? 'w' : 'c')); stats.windows++; }
        // belt at the 1998 floors, frieze line under the eave
        const ends = { l: i === 0, r: i === nb - 1 };
        if (m.taupe && !court) fbox('trim', F, s0, s1, m.taupe - 0.12, m.taupe + 0.1, 0, 0.1, ends);
        if (m.roof.t !== 'flat') fbox('trim', F, s0 - (i === 0 ? 0.12 : 0), s1 + (i === nb - 1 ? 0.12 : 0), m.eave - 0.32, m.eave, 0, 0.12, { bottom: true, ...ends });
        else fbox('trim', F, s0 - (i === 0 ? 0.1 : 0), s1 + (i === nb - 1 ? 0.1 : 0), m.eave, m.eave + 0.08, -0.32, 0.08, ends);   // parapet coping
        if (plinth > yb + 0.05 && covered < 3) fbox('base', F, s0, s1, plinth - 0.06, plinth, 0, 0.05, { bottom: false, l: false, r: false });
        stats.bays++;
      }
      void tone;
    }
  }

  // ---- roofs
  const SLOPE = 0.42, O = 0.8;
  for (const m of MASSES) {
    const rr = m.roofRect || m.rect, [u0, u1, v0, v1] = rr, P = (u, v, y) => framePt(m.f, u, v, y);
    if (m.roof.t === 'flat') {
      const yr = m.roof.y;
      A.quad('gravel', P(u0, v0, yr), P(u1, v0, yr), P(u1, v1, yr), P(u0, v1, yr), [[u0 / 3, v0 / 3], [u1 / 3, v0 / 3], [u1 / 3, v1 / 3], [u0 / 3, v1 / 3]], [0, 1, 0]);
      // inner faces of the parapet
      const th = FR[m.f][1] * Math.PI / 180, U = [Math.cos(th), 0, Math.sin(th)], V = [-Math.sin(th), 0, Math.cos(th)], d = 0.32, yt = m.eave;
      const pin = (a, b, want) => A.quad('parapetIn', P(...a, yr), P(...b, yr), P(...b, yt), P(...a, yt), [[0, 0], [1, 0], [1, 0.2], [0, 0.2]], want);
      pin([u0 + d, v0 + d], [u1 - d, v0 + d], V); pin([u1 - d, v0 + d], [u1 - d, v1 - d], U.map((c) => -c)); pin([u1 - d, v1 - d], [u0 + d, v1 - d], V.map((c) => -c)); pin([u0 + d, v1 - d], [u0 + d, v0 + d], U);
      m.roofTop = yr; continue;
    }
    const RN = m.roof.runs, oo = (k) => (RN && RN[k] === 0 ? 0 : O);
    const ye = m.eave + 0.02, eu0 = u0 - oo(3), eu1 = u1 + oo(1), ev0 = v0 - (m.roof.openV0 ? 0 : oo(0)), ev1 = v1 + oo(2);
    const half = Math.min(eu1 - eu0, ev1 - ev0) / 2;
    const run = m.roof.t === 'hip' ? half : RN ? Math.max(...RN) : Math.min(m.roof.run, half - 0.3), yt = ye + SLOPE * run;
    const alongU = (eu1 - eu0) >= (ev1 - ev0);
    let tu0 = eu0 + run, tu1 = eu1 - run, tv0 = ev0 + (m.roof.openV0 ? 0 : run), tv1 = ev1 - run;
    if (RN) { tv0 = ev0 + RN[0]; tu1 = eu1 - RN[1]; tv1 = ev1 - RN[2]; tu0 = eu0 + RN[3]; }
    if (m.roof.t === 'hip') { if (alongU && !m.roof.openV0) { tv0 = tv1 = (ev0 + ev1) / 2; } else { tu0 = tu1 = (eu0 + eu1) / 2; } }
    const E = [P(eu0, ev0, ye), P(eu1, ev0, ye), P(eu1, ev1, ye), P(eu0, ev1, ye)], T = [P(tu0, tv0, yt), P(tu1, tv0, yt), P(tu1, tv1, yt), P(tu0, tv1, yt)];
    const face = (i) => { const j = (i + 1) % 4; const deg = Math.hypot(T[i][0] - T[j][0], T[i][2] - T[j][2]) < 0.01; if (deg) roofT('tile', E[i], E[j], T[i]); else roofQ('tile', E[i], E[j], T[j], T[i]); };
    for (let i = 0; i < 4; i++) { if ((i === 0 && m.roof.openV0) || (RN && RN[i] === 0)) continue; face(i); }
    if (m.roof.t === 'hipflat') A.quad(m.roof.flat || 'gravel', T[0], T[1], T[2], T[3], [[0, 0], [(tu1 - tu0) / 3, 0], [(tu1 - tu0) / 3, (tv1 - tv0) / 3], [0, (tv1 - tv0) / 3]], [0, 1, 0]);
    // eave: fascia and a flat soffit back to the wall
    const Wd = [P(u0, v0, ye - 0.25), P(u1, v0, ye - 0.25), P(u1, v1, ye - 0.25), P(u0, v1, ye - 0.25)], Ed = E.map((p) => [p[0], ye - 0.25, p[2]]);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4; if ((i === 0 && m.roof.openV0) || (RN && RN[i] === 0)) continue;
      A.quad('soffit', Wd[i], Wd[j], Ed[j], Ed[i], [[0, 0], [1, 0], [1, 1], [0, 1]], [0, -1, 0]);
      const out = [(E[i][0] + E[j][0]) / 2 - (Wd[i][0] + Wd[j][0]) / 2, 0, (E[i][2] + E[j][2]) / 2 - (Wd[i][2] + Wd[j][2]) / 2];
      A.quad('trim', [E[i][0], ye - 0.25, E[i][2]], [E[j][0], ye - 0.25, E[j][2]], [E[j][0], ye + 0.05, E[j][2]], [E[i][0], ye + 0.05, E[i][2]], [[0, 0], [1, 0], [1, 1], [0, 1]], out);
    }
    m.roofTop = yt; m.roofT = { tu0, tu1, tv0, tv1, yt };
  }
  // roof vents (round tile-covered vents seen on every slope in the aerial and from the Campanile)
  const vent = (f, u, v, y) => { rbox('creamR', f, u - 0.35, u + 0.35, y - 0.4, y + 0.55, v - 0.35, v + 0.35, { top: false }); rbox('tile', f, u - 0.45, u + 0.45, y + 0.55, y + 0.7, v - 0.45, v + 0.45); };
  for (const [id, pts] of [['N1', [[20, 3], [38, 3], [50, 3], [12, 11.5], [44, 11.5]]], ['W1', [[3, 22], [3, 36], [10.5, 30], [10.5, 47]]], ['Ce', [[-4, 10], [-4, 30], [-14, 20]]], ['Sa', [[-20, -2.5], [-35, -2.5], [-50, -2.5], [-28, -17.5], [-45, -17.5]]]]) {
    const m = byId(id);
    for (const [u, v] of pts) { const r = m.roofRect || m.rect; const d = Math.min(u - r[0] + O, r[1] + O - u, m.roof.openV0 ? 99 : v - r[2] + O, r[3] + O - v); vent(m.f, u, v, m.eave + SLOPE * d); }
  }

  // ---- roof features
  { // classroom block: two flat skylights on the west slope (aerial)
    const m = byId('Ce'), P = (u, v, y) => framePt('C', u, v, y);
    for (const v of [9.5, 29.5]) {
      const u0 = -13.2, u1 = -10.6, v0 = v - 1.8, v1 = v + 1.8, y0 = m.eave + SLOPE * (u0 + 18.5 + O), y1 = m.eave + SLOPE * (u1 + 18.5 + O);
      rbox('creamR', 'C', u0, u1, y0 - 0.5, y0 + 0.45, v0, v1, { top: false });
      A.quad('skyglass', P(u0, v0, y0 + 0.45), P(u1, v0, y1 + 0.55), P(u1, v1, y1 + 0.55), P(u0, v1, y0 + 0.45), [[0, 0], [1, 0], [1, 1], [0, 1]], [0, 1, 0]);
    }
  }
  // office block: lift / stair penthouses, the rust block with a curved roof at the south-west of the court (1998), the small
  // hipped stair tower on the south wing, plant on the flat roofs (aerial z21 + Campanile photo)
  rbox('rust', 'R', 26, 33.5, RING_EAVE - 1, 52.9, 4.0, 10.5); rbox('trim', 'R', 25.8, 33.7, 52.9, 53.1, 3.8, 10.7);
  rbox('cream', 'R', 8.5, 14.5, RING_EAVE, 54.4, 41.5, 48.5);
  { const y0 = RING_FLAT, y1 = RING_FLAT + 3.4; rbox('rust', 'R', 15.5, 27, y0, y1, 44, 55, { top: false });
    const P = (u, v, y) => framePt('R', u, v, y), n = 8;                              // barrel roof along u
    for (let i = 0; i < n; i++) {
      const a0 = Math.PI * i / n, a1 = Math.PI * (i + 1) / n, vc = 49.5, r = 5.5, h = 1.6;
      const va = vc - r * Math.cos(a0), vb = vc - r * Math.cos(a1), ya = y1 + h * Math.sin(a0), yb = y1 + h * Math.sin(a1);
      A.quad('barrel', P(15.3, va, ya), P(27.2, va, ya), P(27.2, vb, yb), P(15.3, vb, yb), [[0, 0], [3, 0], [3, 0.3], [0, 0.3]], [0, 1, 0]);
      for (const u of [15.5, 27]) A.tri('rust', P(u, va, ya), P(u, vb, yb), P(u, vb, y1), [[0, 0], [0.3, 0], [0.3, 0.3]], [u < 20 ? -Math.cos(-17.4 * Math.PI / 180) : Math.cos(-17.4 * Math.PI / 180), 0, u < 20 ? -Math.sin(-17.4 * Math.PI / 180) : Math.sin(-17.4 * Math.PI / 180)]);
    }
    rbox('cream', 'R', 18.5, 23.5, y1, y1 + 4.6, 46.5, 52.5);                     // lift overrun (white box)
  }
  { const y0 = RING_FLAT, y1 = RING_FLAT + 5.2, u0 = 45, u1 = 50, v0 = 48.5, v1 = 54.5;       // small hipped stair tower
    rbox('cream', 'R', u0, u1, y0, y1, v0, v1, { top: false });
    const P = (u, v, y) => framePt('R', u, v, y), o = 0.45, yt = y1 + 1.6;
    const E = [P(u0 - o, v0 - o, y1), P(u1 + o, v0 - o, y1), P(u1 + o, v1 + o, y1), P(u0 - o, v1 + o, y1)], T = P((u0 + u1) / 2, (v0 + v1) / 2, yt);
    for (let i = 0; i < 4; i++) roofT('tile', E[i], E[(i + 1) % 4], T);
    A.quad('soffit', P(u0, v0, y1), P(u1, v0, y1), P(u1, v1, y1), P(u0, v1, y1), [[0, 0], [1, 0], [1, 1], [0, 1]], [0, -1, 0]);
  }
  for (const [u0, u1, v0, v1, h] of [[47, 52, 20, 23, 1.4], [48.5, 50, 28, 37, 0.7], [30, 38, 46, 48, 1.1], [40, 42, 50, 53, 1.6]]) rbox('mech', 'R', u0, u1, RING_FLAT, RING_FLAT + h, v0, v1);
  rbox('mech', 'S', -40, -30, byId('Sa').roofT.yt, byId('Sa').roofT.yt + 1.3, -12.5, -7.5); rbox('mech', 'S', -24, -20, byId('Sa').roofT.yt, byId('Sa').roofT.yt + 2.0, -11.5, -8.5);

  // ---- stair tower glazing on the east wing's outer face (Campanile photo: a full-height glass strip)
  { const e = eOf('E1', 1), F = { P: e.P, t: e.t, n: e.n }, s = sOf(e, ...fw('R', 57.3, 34.8)), w = 2.1, y0 = Math.max(...[0.5, 2].map((d) => eg(e, s, d))) + 0.6, y1 = RING_FLAT - 0.6;
    fq('cream', F, s - w / 2 - 0.5, s + w / 2 + 0.5, y0, y1, 0.02);                   // re-face the wall locally (glass is proud of it)
    fbox('trim', F, s - w / 2 - 0.35, s - w / 2, y0, y1 + 0.3, 0, 0.3); fbox('trim', F, s + w / 2, s + w / 2 + 0.35, y0, y1 + 0.3, 0, 0.3);
    const gk = glassK('tall', 'w');
    for (let y = y0; y < y1 - 0.5; y += 3.4) fq(gk, F, s - w / 2, s + w / 2, y, Math.min(y + 3.4, y1), 0.12, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  }

  // ---- entrance works
  const stoop = (F, sc, hw, landD, topY, { riser = 0.165, tread = 0.34, cheek = true, rails = false } = {}) => {
    const gs = (d) => Math.min(...[-hw, 0, hw].map((o) => gnd(...[F.P[0] + F.t[0] * (sc + o) + F.n[0] * d, F.P[1] + F.t[1] * (sc + o) + F.n[1] * d])));
    let gb = gs(0); for (let d = 0; d <= landD + 8; d += 0.8) gb = Math.min(gb, gs(d));
    gb -= 0.5;
    fbox('step', F, sc - hw, sc + hw, gb, topY, 0.0, landD);
    let d = landD, n = 0;
    for (let j = 1; j <= 30; j++) {
      const y = topY - riser * j; if (y <= gs(d + tread) + 0.04) break;
      fbox('step', F, sc - hw, sc + hw, gb, y, d, d + tread); d += tread; n++;
    }
    if (cheek && d > landD + 0.1) { fbox('step', F, sc - hw - 0.3, sc - hw, gb, topY + 0.35, 0, d); fbox('step', F, sc + hw, sc + hw + 0.3, gb, topY + 0.35, 0, d); }
    if (rails && n > 0) for (const o of [-hw + 0.25, hw - 0.25]) {                    // handrails down the flight
      const P0 = W(F, sc + o, topY + 0.9, landD), P1 = W(F, sc + o, topY - riser * n + 0.9, d);
      const t = T3(F), L = 0.025;
      A.quad('rail', [P0[0] - t[0] * L, P0[1], P0[2] - t[2] * L], [P1[0] - t[0] * L, P1[1], P1[2] - t[2] * L], [P1[0] + t[0] * L, P1[1] + 0.05, P1[2] + t[2] * L], [P0[0] + t[0] * L, P0[1] + 0.05, P0[2] + t[2] * L], [[0, 0], [1, 0], [1, 1], [0, 1]], [0, 1, 0]);
      for (const [dd, yy] of [[landD, topY], [d - 0.1, topY - riser * n]]) fbox('rail', F, sc + o - 0.025, sc + o + 0.025, yy, yy + 0.92, dd - 0.05, dd);
    }
    return { d, n };
  };
  const stoops = [];
  for (const dr of doors) {
    const { e, s, w, h, y } = dr, F = { P: e.P, t: e.t, n: e.n };
    if (dr.type === 'plaza') {                                                        // deep reveal, glass doors with a transom
      const dep = 1.0;
      sideQ('creamR', F, s - w / 2, y, y + h, -dep, 0, 1); sideQ('creamR', F, s + w / 2, y, y + h, -dep, 0, -1); flatQ('creamR', F, s - w / 2, s + w / 2, y + h, -dep, 0, -1);
      flatQ('step', F, s - w / 2, s + w / 2, y + 0.01, -dep, 0, 1);
      fq(doorK(2), F, s - w / 2, s + w / 2, y, y + h, -dep, [[0, 0], [1, 0], [1, 1], [0, 1]]);
      continue;
    }
    if (dr.type === 'portal') {                                                       // two-storey glazed portal between pilasters, balcony over it
      const H2 = dr.ht, dep = 0.6, bw2 = w / 2 + 3.2;
      sideQ('creamR', F, s - w / 2, y, y + H2, -dep, 0, 1); sideQ('creamR', F, s + w / 2, y, y + H2, -dep, 0, -1); flatQ('creamR', F, s - w / 2, s + w / 2, y + H2, -dep, 0, -1);
      fq(doorK(4), F, s - w / 2, s + w / 2, y, y + h, -dep, [[0, 0], [1, 0], [1, 1], [0, 1]]);
      fq(glassK('tall', 'w'), F, s - w / 2, s + w / 2, y + h, y + H2, -dep, [[0, 0], [1, 0], [1, 1], [0, 1]]);
      for (const o of [-1, 1]) { fbox('trim', F, s + o * (w / 2 + 0.5) - 0.5, s + o * (w / 2 + 0.5) + 0.5, y - 0.05, y + H2 + 0.25, 0, 0.3); fbox('trim', F, s + o * (w / 2 + 1.25) - 0.25, s + o * (w / 2 + 1.25) + 0.25, y - 0.05, y + H2 + 0.25, 0, 0.12); }
      fbox('trim', F, s - w / 2 - 1.5, s + w / 2 + 1.5, y + H2 + 0.25, y + H2 + 0.85, 0, 0.32);
      fbox('trim', F, s - bw2, s + bw2, y + H2 + 0.85, y + H2 + 1.05, 0, 0.95);
      fbox('rail', F, s - bw2, s + bw2, y + H2 + 2.0, y + H2 + 2.05, 0.86, 0.93);
      A.quad('lattice', W(F, s - bw2, y + H2 + 1.05, 0.9), W(F, s + bw2, y + H2 + 1.05, 0.9), W(F, s + bw2, y + H2 + 2.0, 0.9), W(F, s - bw2, y + H2 + 2.0, 0.9), [[0, 0], [2 * bw2 / 1.6, 0], [2 * bw2 / 1.6, 1], [0, 1]]);
      for (const o of [-1, 1]) fq('plate', F, s + o * (w / 2 + 0.5) - 0.4, s + o * (w / 2 + 0.5) + 0.4, y + 1.5, y + 1.7, 0.32, [[0, 0], [1, 0], [1, 1], [0, 1]]);
      stoops.push(stoop(F, s, w / 2 + 1.2, 2.2, y - 0.01, { rails: true }));
      continue;
    }
    const dep = dr.type === 'recess' ? 1.1 : 0.3;
    sideQ('creamR', F, s - w / 2, y, y + h, -dep, 0, 1); sideQ('creamR', F, s + w / 2, y, y + h, -dep, 0, -1); flatQ('creamR', F, s - w / 2, s + w / 2, y + h, -dep, 0, -1);
    flatQ('step', F, s - w / 2, s + w / 2, y + 0.01, -dep, 0, 1);
    fq(doorK(2), F, s - w / 2, s + w / 2, y, y + h, -dep, [[0, 0], [1, 0], [1, 1], [0, 1]]);
    if (dr.type === 'plain') { fbox('trim', F, s - w / 2 - 0.18, s - w / 2, y, y + h + 0.18, 0, 0.08); fbox('trim', F, s + w / 2, s + w / 2 + 0.18, y, y + h + 0.18, 0, 0.08); fbox('trim', F, s - w / 2 - 0.18, s + w / 2 + 0.18, y + h, y + h + 0.18, 0, 0.08); }
    if (dr.canopy) fbox('trim', F, s - w / 2 - 0.8, s + w / 2 + 0.8, y + h + 0.35, y + h + 0.55, 0, 1.2);
    if (dr.plate) fq('plate', F, s - w / 2 - 2.6, s - w / 2 - 0.4, y + 2.2, y + 2.75, 0.03, [[0, 0], [1, 0], [1, 1], [0, 1]]);
    if (!dr.nostoop) stoops.push(stoop(F, s, w / 2 + 0.5, 1.6, y - 0.01, { rails: true }));
  }
  { // plaza front: a landing along the doors, the flight down to the plaza, the balcony on level E with its lattice rail
    const e = plazaE, F = { P: e.P, t: e.t, n: e.n }, bw = e.L / 11;
    stoops.push(stoop(F, 5.5 * bw, 3.6 * bw, 3.2, CLS.D - 0.01, { tread: 0.38, cheek: true }));
    const yb = CLS.E - 0.05, s0 = 2.2 * bw, s1 = 8.8 * bw;
    fbox('trim', F, s0, s1, yb - 0.3, yb, 0, 1.0);
    fbox('rail', F, s0 + 0.03, s1 - 0.03, yb + 1.0, yb + 1.06, 0.9, 0.97);
    A.quad('lattice', W(F, s0 + 0.05, yb, 0.93), W(F, s1 - 0.05, yb, 0.93), W(F, s1 - 0.05, yb + 1.0, 0.93), W(F, s0 + 0.05, yb + 1.0, 0.93), [[0, 0], [(s1 - s0) / 1.6, 0], [(s1 - s0) / 1.6, 1], [0, 1]]);
    for (const s of [s0, s1]) sideQ('lattice', F, s + (s === s0 ? 0.05 : -0.05), yb, yb + 1.0, 0, 0.93, s === s0 ? -1 : 1);
    for (const s of [3.05 * bw, 7.95 * bw]) fq('plate', F, s - 0.9, s + 0.9, CLS.D + 2.2, CLS.D + 2.5, 0.03, [[0, 0], [1, 0], [1, 1], [0, 1]]);   // "DWINELLE HALL" beside the doors
  }

  // ---- Ishi Court (inside the footprint, so it is ours): brick paving at level B, concrete planter boxes (photos), a door in the
  // north wing's court face
  { const yc = courtY, P = (u, v, y) => framePt('R', u, v, y);
    A.quad('pave', P(13.4, 14.5, yc), P(43.6, 14.5, yc), P(43.6, 43, yc), P(13.4, 43, yc), [[0, 0], [7.5, 0], [7.5, 7.1], [0, 7.1]], [0, 1, 0]);
    for (const [u, v, a, b] of [[19, 21, 5, 2.4], [27, 20, 4, 2.2], [36, 22, 5, 2.4], [22, 30, 3, 3], [33, 31, 6, 2.6], [20, 38, 5, 2.2], [31, 38.5, 4, 2.2], [39, 35, 2.4, 4]]) {
      rbox('planter', 'R', u - a / 2, u + a / 2, yc - 0.3, yc + 0.6, v - b / 2, v + b / 2, { top: false });
      A.quad('shrub', P(u - a / 2 + 0.15, v - b / 2 + 0.15, yc + 0.5), P(u + a / 2 - 0.15, v - b / 2 + 0.15, yc + 0.5), P(u + a / 2 - 0.15, v + b / 2 - 0.15, yc + 0.5), P(u - a / 2 + 0.15, v + b / 2 - 0.15, yc + 0.5), [[0, 0], [1, 0], [1, 1], [0, 1]], [0, 1, 0]);
    }
    window.__dwinelleCourt = +yc.toFixed(2);
  }

  // ---- night lights (at most 4)
  const lights = [];
  if (NIGHT || DUSK) {
    const k = NIGHT ? 1 : 0.5;
    const mk = (p, y, I, d) => { const l = new THREE.PointLight(0xffc477, I * k, d, 1.6); l.position.set(p[0], y, p[2]); lights.push(l); };
    const pe = plazaE, Fp = { P: pe.P, t: pe.t, n: pe.n };
    mk(W(Fp, pe.L / 2, 0, 3.5), CLS.D + 3.2, 12, 18);
    for (const dr of doors.filter((d) => d.type === 'portal' || d.canopy)) mk(W({ P: dr.e.P, t: dr.e.t, n: dr.e.n }, dr.s, 0, 2.0), dr.y + 2.6, 6, 10);
  }

  // ---- group
  const root = new THREE.Group(); root.name = 'dwinelle';
  const { tris, calls } = A.build(mats, root);
  for (const l of lights) root.add(l);
  const ms = performance.now() - t0;
  window.__dwinelleInfo = { triangles: Math.round(tris), calls, ms: Math.round(ms), stats, stoops: stoops.map((q) => q.n), doors: doors.map((d) => [d.type, +d.y.toFixed(2)]) };
  console.log('[dwinelle] triangles ' + Math.round(tris) + ', draw calls ' + calls + ', windows ' + stats.windows + ', build ' + ms.toFixed(0) + ' ms');
  zbias(root, { dwinelle_trim: 1, dwinelle_plate: 2, dwinelle_lattice: 1, dwinelle_base: 1 });
  return root;
}
