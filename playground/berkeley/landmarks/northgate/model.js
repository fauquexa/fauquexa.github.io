// North Gate Hall ("the Ark", John Galen Howard 1906, additions 1908/1912 by Howard & Galloway, 1935 west corridor and
// library by Walter Steilberg; Graduate School of Journalism) and Blum Hall (the 1914-18 Naval Architecture Building by Howard,
// restored 2010, with Gensler's cedar-clad new wing and podium) - hand-built landmark model. See opus/NOTES.md.
// Plan: OSM ways 24025048 (North Gate Hall), 24025049 (Blum Hall = the old Naval Architecture Building) and 220721651 (the
// 2010 new wing). All three are square to one frame: origin O = North Gate Hall's NW corner, u east along Hearst Avenue
// (bearing 99.1 deg), v south. The ground falls ~6 m from east to west along Hearst and ~2 m from Hearst to the south.
import * as THREE from 'three';
import { Batcher, M, bench } from '../doe/lib.js';
import { envGradient, envNight, rng } from '../doe/tex.js?v=2';
import { shingleTex, roofTex, cedarTex, winTex, curtainTex, shingleNormal, brickPaveTex, paverTex } from './tex.js?v=2';
import { splitTrees } from '../trees/model.js';

// ------------------------------------------------------------------ frame
const O = [-187.74, -326.90], ANG = 9.0863 * Math.PI / 180;
const CU = [Math.cos(ANG), -Math.sin(ANG)], CV = [Math.sin(ANG), Math.cos(ANG)];
const toW = ([u, v]) => [O[0] + u * CU[0] + v * CV[0], O[1] + u * CU[1] + v * CV[1]];
const area2 = (p) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0);
function grow(poly, d) {                            // offset a local polygon outward by d (mitred)
  const n = poly.length, s = area2(poly) > 0 ? 1 : -1, out = [];
  const nrm = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); return [s * dz / l, -s * dx / l]; };
  for (let i = 0; i < n; i++) {
    const a = nrm(poly[(i + n - 1) % n], poly[i]), b = nrm(poly[i], poly[(i + 1) % n]), k = d / (1 + a[0] * b[0] + a[1] * b[1]);
    out.push([poly[i][0] + k * (a[0] + b[0]), poly[i][1] + k * (a[1] + b[1])]);
  }
  return out;
}
const rect = (u0, u1, v0, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
// North Gate Hall outline (OSM, squared): north bar on Hearst, west wing on Euclid, south (library) wing, the east block,
// and the courtyard opening to the south-east
const NGH = [[0, 0], [57.62, 0], [57.62, 22.25], [47.8, 22.25], [47.8, 27.6], [34.5, 27.6], [34.5, 10.4], [13, 10.4], [13, 30.8],
  [30, 30.8], [30, 39.8], [0.7, 39.8], [0.7, 30.9], [3.03, 30.9], [3.03, 20.46], [0, 20.46]];
const NAB = rect(78.4, 116.9, 8.9, 21.3);           // Blum Hall (the restored Naval Architecture Building)
const WING = rect(62.7, 75.1, 12.1, 38.5);          // the 2010 new wing
const PODIUM = rect(78.4, 103.0, 21.3, 25.3);       // the glazed podium under the terrace, south of the old building

export const footprint = grow(NGH, 1.0).map(toW);
export const carveLayers = ['zone', 'props'];
export const carveAboveY = 47.2;
export const carveRegions = [
  { poly: grow(NAB, 1.2).map(toW), aboveY: 53.6, layers: ['zone', 'props'] },
  { poly: grow(WING, 1.2).map(toW), aboveY: 51.6, layers: ['zone', 'props'] },
  { poly: grow(PODIUM, 0.3).map(toW), aboveY: 54.2, layers: ['zone', 'props'] },
  { poly: rect(13.2, 34.3, 10.6, 30.6).map(toW), aboveY: 52.6, layers: ['zone'] },     // old block roof over the courtyard
  ...[NGH, NAB, WING].map((p) => ({ poly: grow(p, 0.4).map(toW), aboveY: 46.0, layers: ['site'] })),   // old stairs and walls inside the walls
  { poly: grow(NGH, 1.5).map(toW), aboveY: 44.0, layers: ['zone'] },        // the old block's brick plinth (zone_m_nw) reaching below the carve height
  { poly: grow(NAB, 1.5).map(toW), aboveY: 50.0, layers: ['zone'] },
  { poly: grow(WING, 1.5).map(toW), aboveY: 49.0, layers: ['zone'] },
  { poly: rect(13.1, 34.4, 10.5, 30.7).map(toW), aboveY: 46.0, layers: ['site', 'props'] },   // the enclosed courtyard gets its own brick paving
  { poly: rect(75.15, 82.0, 21.4, 29.8).map(toW), aboveY: 51.0, layers: ['zone'] },        // old zone_m_nw kiosk (slate roof, brick, pavers) by the podium stair
];

// ------------------------------------------------------------------ masses (local u, v; absolute heights, see NOTES.md)
// roof: hip | gu (gable, ridge along u) | gv (gable, ridge along v) | flat | shed (falls towards +v)
const MASSES = [
  { id: 'west', u0: 0, u1: 13, v0: 0, v1: 20.46, floor: 51.6, eave: 55.7, roof: 'hip', ridge: 58.4, ov: 1.1, wall: 'ngh' },
  { id: 'westS', u0: 3.03, u1: 13, v0: 20.46, v1: 30.9, floor: 50.5, eave: 54.9, roof: 'flat', ov: 0.35, wall: 'ngh' },
  { id: 'sw', u0: 0.7, u1: 13, v0: 30.9, v1: 39.8, floor: 49.2, eave: 54.0, roof: 'hip', ridge: 56.4, ov: 0.8, wall: 'ngh' },
  { id: 'lib', u0: 13, u1: 30, v0: 30.8, v1: 39.8, floor: 49.8, eave: 54.6, roof: 'gu', ridge: 57.8, ov: 0.9, ovEnd: 1.2, wall: 'ngh' },
  { id: 'north', u0: 13, u1: 44.5, v0: 0, v1: 10.4, floor: 52.1, eave: 57.2, roof: 'gu', ridge: 60.6, ov: 0.8, wall: 'ngh' },
  { id: 'wgallery', u0: 11, u1: 13, v0: 10.4, v1: 30.8, floor: 51.9, eave: 54.8, roof: 'flat', ov: 0.5, wall: 'ngh' },
  { id: 'mid', u0: 34.5, u1: 44.5, v0: 10.4, v1: 27.6, floor: 52.3, eave: 56.6, roof: 'gv', ridge: 59.7, ov: 0.7, wall: 'ngh' },
  { id: 'hip', u0: 44.5, u1: 57.62, v0: 0, v1: 22.25, floor: 53.0, eave: 61.4, roof: 'hip', ridge: 65.6, ov: 1.0, wall: 'ngh' },
  { id: 'eext', u0: 44.5, u1: 47.8, v0: 22.25, v1: 27.6, floor: 52.4, eave: 55.0, roof: 'shed', ridge: 56.2, ov: 0.5, wall: 'ngh' },
  { id: 'wing', u0: 62.7, u1: 75.1, v0: 12.1, v1: 38.5, floor: 52.6, eave: 65.1, roof: 'gv', ridge: 68.7, ov: 0.9, ovEnd: 1.4, wall: 'cedar', top: 63.6, base: 55.2 },
  { id: 'nab', u0: 78.4, u1: 116.9, v0: 8.9, v1: 21.3, floor: 54.8, eave: 66.3, roof: 'gu', ridge: 69.9, ov: 0.75, wall: 'nab' },
  { id: 'podium', u0: 78.4, u1: 103.0, v0: 21.3, v1: 25.3, floor: 54.6, eave: 59.3, roof: 'flat', ov: 0.1, wall: 'conc' },
];
const MS = Object.fromEntries(MASSES.map((m) => [m.id, m]));

// windows: [mass, side, s0, s1, y0, y1, cols, rows, opts]; s is u on N/S faces and v on E/W faces
const WIN = [];
const run = (m, side, from, to, w, pitch, y0, y1, cols, rows, o = {}) => { for (let s = from; s + w <= to + 1e-6; s += pitch) WIN.push([m, side, s, s + w, y0, y1, cols, rows, o]); };
// --- North Gate Hall
// west wing on Euclid: lower floor (the ground falls away) and the main floor with casement groups; the west entrance between
// two small balconies
run('west', 'W', 1.2, 8.2, 1.9, 2.4, 49.0, 50.9, 3, 2);
run('west', 'W', 12.0, 19.6, 1.9, 2.4, 49.0, 50.9, 3, 2);
run('west', 'W', 1.0, 19.8, 1.5, 2.35, 52.5, 55.0, 2, 3);
run('west', 'N', 1.0, 12.4, 2.4, 3.0, 52.4, 55.0, 4, 3);
run('west', 'N', 1.0, 12.4, 2.4, 3.0, 49.3, 51.0, 4, 2, { minGround: 0.3 });
run('westS', 'W', 4.0, 30.0, 2.0, 2.6, 51.4, 54.0, 3, 3);
run('wgallery', 'E', 10.9, 30.2, 2.2, 2.4, 52.0, 54.4, 4, 4, { p: 0.6 });
run('sw', 'W', 31.8, 39.2, 1.8, 2.5, 50.2, 53.2, 3, 3);
run('sw', 'S', 1.6, 12.2, 1.8, 2.5, 50.2, 53.2, 3, 3);
run('lib', 'S', 14.0, 29.4, 1.6, 2.2, 50.6, 54.0, 2, 4);
run('lib', 'N', 14.0, 29.4, 1.6, 2.2, 52.3, 54.2, 2, 3);
run('lib', 'E', 31.6, 39.2, 1.6, 2.4, 50.6, 54.0, 2, 4);
// Hearst front of the studios: low horizontal bands between the three tall studio windows
run('north', 'N', 13.6, 14.6, 1.0, 1.2, 53.2, 55.8, 2, 3);
run('north', 'N', 21.6, 23.6, 0.9, 1.0, 53.2, 55.8, 2, 3);
run('north', 'N', 31.0, 33.0, 0.9, 1.0, 53.2, 55.8, 2, 3);
run('north', 'N', 40.4, 44.2, 1.6, 1.9, 53.4, 55.8, 3, 3);
// the glazed galley closing the north side of the courtyard: big gridded windows, the south entrance (door) at u 26
run('north', 'S', 13.4, 24.6, 2.6, 2.75, 52.4, 54.9, 6, 6, { p: 0.6 });
run('north', 'S', 27.6, 34.2, 2.6, 2.75, 52.4, 54.9, 6, 6, { p: 0.6 });
run('north', 'S', 13.6, 34.2, 2.6, 2.75, 55.6, 56.9, 6, 2, { p: 0.5 });
run('mid', 'W', 11.0, 27.0, 2.2, 2.8, 53.0, 55.6, 4, 4);
run('mid', 'S', 35.6, 43.6, 1.8, 2.6, 53.2, 55.8, 3, 4);
// the east block (1912 auditorium / studio): two floors
run('hip', 'N', 45.6, 56.8, 1.8, 2.3, 54.0, 56.4, 3, 3);
run('hip', 'N', 45.6, 56.8, 1.8, 2.3, 58.0, 60.6, 3, 3);
run('hip', 'E', 1.4, 21.4, 1.8, 2.4, 54.0, 56.4, 3, 3, { skip: [15.8, 18.6] });
run('hip', 'E', 1.4, 21.4, 1.8, 2.4, 58.0, 60.6, 3, 3);
run('hip', 'S', 48.6, 56.8, 1.8, 2.6, 54.0, 56.4, 3, 3);
run('hip', 'S', 45.4, 56.8, 1.8, 2.3, 58.0, 60.6, 3, 3);
run('hip', 'W', 10.0, 21.6, 1.8, 2.4, 58.0, 60.6, 3, 3);
// --- the 2010 wing (cedar): paired tall windows on both floors, clerestory band under the eave
run('wing', 'W', 13.6, 37.4, 0.75, 1.15, 56.0, 58.7, 1, 3);
run('wing', 'W', 13.6, 37.4, 0.75, 1.15, 60.2, 62.9, 1, 3);
run('wing', 'E', 13.6, 20.0, 0.75, 1.15, 56.0, 58.7, 1, 3);
run('wing', 'E', 29.0, 37.4, 0.75, 1.15, 56.0, 58.7, 1, 3);
run('wing', 'E', 13.6, 17.0, 0.75, 1.15, 60.2, 62.9, 1, 3);
run('wing', 'E', 31.0, 37.4, 0.75, 1.15, 60.2, 62.9, 1, 3);
WIN.push(['wing', 'E', 20.6, 28.4, 55.6, 63.3, 6, 6, { curtain: true }]);
for (const [a, b] of [[63.6, 64.4], [64.6, 65.4], [72.4, 73.2], [73.4, 74.2]]) {
  WIN.push(['wing', 'N', a, b, 56.0, 58.7, 1, 3, {}]); WIN.push(['wing', 'N', a, b, 60.2, 62.9, 1, 3, {}]);
}
WIN.push(['wing', 'S', 66.2, 71.6, 52.9, 63.4, 4, 7, { curtain: true }]);
WIN.push(['wing', 'S', 63.4, 65.4, 56.0, 58.7, 1, 3, {}], ['wing', 'S', 72.4, 74.4, 56.0, 58.7, 1, 3, {}]);
WIN.push(['wing', 'S', 63.4, 65.4, 60.2, 62.9, 1, 3, {}], ['wing', 'S', 72.4, 74.4, 60.2, 62.9, 1, 3, {}]);
// --- Blum Hall (Naval Architecture Building): near-continuous bands of multi-pane windows on the long faces, 3 floors
for (const side of ['N', 'S']) {
  for (const [y0, y1] of [[55.6, 58.0], [59.9, 62.3], [63.3, 65.7]]) {
    for (let u = 79.6; u + 3.6 <= 115.9; u += 4.5) for (let k = 0; k < 4; k++) WIN.push(['nab', side, u + k * 0.9, u + k * 0.9 + 0.82, y0, y1, 2, 4, { minGround: 0.35, podium: side === 'S' && y0 < 59 }]);
  }
}
for (const side of ['W', 'E']) {
  for (const [y0, y1] of [[55.6, 58.0], [59.9, 62.3], [63.3, 65.7]]) for (const v of [10.6, 11.6, 17.6, 18.6]) WIN.push(['nab', side, v, v + 0.85, y0, y1, 2, 4, { minGround: 0.35 }]);
  WIN.push(['nab', side, 14.3, 15.9, 66.6, 68.3, 3, 2, {}]);
}
WIN.push(['podium', 'S', 79.0, 102.4, 54.9, 58.6, 16, 2, { curtain: true }]);

const STUDIO = [[14.7, 21.3, 59.4], [23.7, 30.8, 59.0], [33.0, 40.1, 59.2]];      // the three tall studio windows (u0, u1, top)
const CHIMNEYS = [[3.4, 5.6, 60.4], [4.2, 11.0, 60.2], [11.2, 2.2, 61.2]];        // brick chimneys on the west wing (u, v, top)
const DOORS = [                                     // [mass, side, s, width, sill y, height, no stoop]
  ['west', 'W', 10.2, 1.8, 48.6, 2.4], ['north', 'S', 26.1, 1.1, 51.95, 2.4, 1], ['hip', 'E', 17.2, 1.8, 53.1, 2.3],
  ['wing', 'S', 68.9, 2.0, 52.8, 2.6], ['nab', 'S', 106.5, 1.5, 59.3, 2.5, 1],
  ['nab', 'E', 15.1, 1.4, 59.6, 2.4], ['wing', 'E', 23.0, 1.6, 59.3, 2.5, 1],
];

// ------------------------------------------------------------------ trees: remove the old trees that clip the buildings
const SOLIDS = [NGH, NAB, WING, PODIUM].map((p) => grow(p, 0.9).map(toW));
const inPoly = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const segDist = (p, x, z) => { let m = 1e9; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); m = Math.min(m, Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz)); } return m; };
function clipping(treesRoot, margin = 0.3) {
  const all = SOLIDS.flat(), box = [Math.min(...all.map((p) => p[0])) - 15, Math.max(...all.map((p) => p[0])) + 15, Math.min(...all.map((p) => p[1])) - 15, Math.max(...all.map((p) => p[1])) + 15];
  const { meshes, trees } = splitTrees(treesRoot, box), bad = [];
  for (const t of trees) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const { mesh, id } of t.parts) { const s = mesh.comps.get(id); x0 = Math.min(x0, s.mn[0]); x1 = Math.max(x1, s.mx[0]); z0 = Math.min(z0, s.mn[2]); z1 = Math.max(z1, s.mx[2]); }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, r = Math.max(x1 - x0, z1 - z0) / 2 * 0.85;
    if (!isFinite(r)) continue;
    for (const P of SOLIDS) if (inPoly(P, cx, cz) || inPoly(P, t.x, t.z) || segDist(P, cx, cz) < r * 0.8 + margin || segDist(P, t.x, t.z) < 1.0) { bad.push(t); break; }
  }
  return { meshes, bad };
}
export function clearTrees(treesRoot) {
  const first = clipping(treesRoot), dead = new Map();
  for (const t of first.bad) for (const { mesh, id } of t.parts) { let s = dead.get(mesh); if (!s) dead.set(mesh, s = new Set()); s.add(id); }
  for (const [e, ids] of dead) {
    const keep = []; let changed = false;
    for (let t = 0; t < e.idx.length; t += 3) { if (ids.has(e.comp[t / 3])) { changed = true; continue; } keep.push(e.idx[t], e.idx[t + 1], e.idx[t + 2]); }
    if (changed) { e.m.geometry.setIndex(keep); if (e.m.geometry.boundsTree) e.m.geometry.boundsTree = undefined; }
  }
  const after = clipping(treesRoot).bad.length;
  window.__northgateTrees = { before: first.bad.length, after };
  console.log('[northgate] trees clipping before', first.bad.length, 'after', after);
  return first.bad.length;
}

// ------------------------------------------------------------------ the west stair cuts into the planted slope
// The stair from the North Gate plaza (u -7.5) climbs to the west entrance landing (u -1.4, y 48.6). The map's mound covers its
// treads, so (once, idempotently) every terrain vertex over the stair and its cheek walls is lowered under the stair line and the
// terrain BVH is refitted. The 5 m grid makes the cut a little wider than the stair; the cheek walls hold the sides.
const STAIR = { uw: -7.5, u1: -1.4, vd: 10.2, w: 2.4, yTop: 48.6 };
function cutStair(ctx, gL) {
  const root = ctx.terrain || window.__terrain; if (!root) return -1;
  const yBot = STAIR.yBot ?? (STAIR.yBot = gL(STAIR.uw - 0.4, STAIR.vd)), BB = new THREE.Box3(), v3 = new THREE.Vector3();
  const box = [STAIR.uw - 3, STAIR.u1 + 1, STAIR.vd - STAIR.w / 2 - 3, STAIR.vd + STAIR.w / 2 + 3];
  const lineY = (u) => yBot + Math.max(0, Math.min(1, (u - STAIR.uw) / (STAIR.u1 - STAIR.uw))) * (STAIR.yTop - yBot);
  let total = 0;
  root.updateMatrixWorld(true);
  root.traverse((mesh) => {
    if (!mesh.isMesh || !mesh.geometry.attributes.position) return;
    const g = mesh.geometry;
    if (g.userData.northgateCut !== undefined) { total += g.userData.northgateCut; return; }
    if (!g.boundingBox) g.computeBoundingBox();
    BB.copy(g.boundingBox).applyMatrix4(mesh.matrixWorld);
    const [cx, cz] = toW([STAIR.uw, STAIR.vd]);
    if (BB.max.x < cx - 15 || BB.min.x > cx + 15 || BB.max.z < cz - 15 || BB.min.z > cz + 15) return;
    const pa = g.attributes.position, mw = mesh.matrixWorld, inv = mw.clone().invert();
    let n = 0;
    for (let i = 0; i < pa.count; i++) {
      v3.fromBufferAttribute(pa, i).applyMatrix4(mw);
      const dx = v3.x - O[0], dz = v3.z - O[1], u = dx * CU[0] + dz * CU[1], v = dx * CV[0] + dz * CV[1];
      if (u < box[0] || u > box[1] || v < box[2] || v > box[3]) continue;
      const ymax = lineY(u) - 0.12;
      if (v3.y > ymax) { v3.y = ymax; v3.applyMatrix4(inv); pa.setXYZ(i, v3.x, v3.y, v3.z); n++; }
    }
    if (n) {
      pa.needsUpdate = true; g.computeBoundingBox(); g.computeBoundingSphere();
      if (g.boundsTree) { if (g.boundsTree.refit) g.boundsTree.refit(); else { g.boundsTree = undefined; if (g.computeBoundsTree) g.computeBoundsTree(); } }
    }
    g.userData.northgateCut = n; total += n;
  });
  return total;
}

// ------------------------------------------------------------------ build
export async function build(THREE_, ctx) {
  const T = ctx.time || 'day', NIGHT = T === 'night', DUSK = T === 'dusk';
  const t0 = performance.now();
  const root = new THREE.Group(); root.name = 'northgate';
  const bldg = new THREE.Group(); bldg.position.set(O[0], 0, O[1]); bldg.rotation.y = ANG; root.add(bldg);
  const B = new Batcher(), R = rng(1906), info0 = {};
  const gL = (u, v) => ctx.sampleGround(...toW([u, v]));
  info0.stairCut = cutStair(ctx, gL);

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const LIFT = NIGHT ? 0 : DUSK ? 0.08 : 0.22;
  const tex = (t, rep) => { t.repeat.set(rep, rep); return t; };
  const mats = {
    ngh: std({ map: tex(shingleTex({ seed: 1, base: [60, 42, 31], vary: 12 }), 0.5), normalMap: tex(shingleNormal({ seed: 1 }), 0.5), normalScale: new THREE.Vector2(1.4, 1.4), roughness: 0.92, emissive: 0x2e2218, emissiveIntensity: LIFT * 0.7 }),
    nab: std({ map: tex(shingleTex({ seed: 7, base: [118, 72, 46], vary: 20 }), 0.5), normalMap: tex(shingleNormal({ seed: 7 }), 0.5), normalScale: new THREE.Vector2(1.4, 1.4), roughness: 0.92, emissive: 0x3e2a1e, emissiveIntensity: LIFT }),
    cedar: std({ map: tex(cedarTex(), 1 / 4.8), roughness: 0.8, emissive: 0x3e2a1e, emissiveIntensity: LIFT }),
    conc: std({ color: 0xa9a7a1, roughness: 0.92, emissive: 0x3a3a38, emissiveIntensity: LIFT }),
    base: std({ color: 0x5a4a3e, roughness: 0.95 }),
    roof: std({ map: tex(roofTex({ seed: 2 }), 0.5), roughness: 0.95, side: THREE.DoubleSide, emissive: 0x2e241c, emissiveIntensity: LIFT }),
    roofNab: std({ map: tex(roofTex({ seed: 5, base: [104, 80, 64] }), 0.5), roughness: 0.95, side: THREE.DoubleSide, emissive: 0x2e241c, emissiveIntensity: LIFT }),
    roofWing: std({ map: tex(roofTex({ seed: 8, base: [118, 104, 90], vary: 7 }), 0.5), roughness: 0.95, side: THREE.DoubleSide, emissive: 0x2e2a24, emissiveIntensity: LIFT }),
    soffit: std({ color: 0x8f949a, roughness: 0.6, metalness: 0.3, side: THREE.DoubleSide }),
    trim: std({ color: 0x3b2a1e, roughness: 0.85 }),
    fasciaW: std({ color: 0xd8d4c8, roughness: 0.8, emissive: 0x444038, emissiveIntensity: LIFT }),
    alum: std({ color: 0xa6aaa9, roughness: 0.45, metalness: 0.5, envMap: env, envMapIntensity: 0.5 }),
    brick: std({ color: 0x8e4632, roughness: 0.9, emissive: 0x2a120a, emissiveIntensity: LIFT }),
    cap: std({ color: 0x6f6a62, roughness: 0.8 }),
    step: std({ color: 0xb4b0a6, roughness: 0.92, emissive: 0x3a3a36, emissiveIntensity: LIFT }),
    pave: std({ map: tex(brickPaveTex(), 0.5), roughness: 0.95, emissive: 0x2a140c, emissiveIntensity: LIFT * 0.8 }),
    paver: std({ map: tex(paverTex(), 1 / 2.4), roughness: 0.9, emissive: 0x3a3a36, emissiveIntensity: LIFT }),
    trimG: std({ color: 0x7a5a50, roughness: 0.8, emissive: 0x2a1e1a, emissiveIntensity: LIFT }),
    steel: std({ color: 0x4a4e50, roughness: 0.5, metalness: 0.6, envMap: env, envMapIntensity: 0.4 }),
    mesh: std({ color: 0x8a8f90, roughness: 0.5, metalness: 0.5, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide }),
    wood: std({ color: 0x8a6440, roughness: 0.85 }),
    shrub: std({ color: 0x5b7a3c, roughness: 1, flatShading: true }),
    beam: std({ color: 0x4d3a2a, roughness: 0.85 }),
    rail: std({ color: 0x3c3f40, roughness: 0.5, metalness: 0.5 }),
    door: std({ color: 0x5b4330, roughness: 0.75 }),
    plant: std({ color: 0x4c6a34, roughness: 1 }),
    skylight: std({ color: 0xc9d6dc, roughness: 0.15, metalness: 0.3, envMap: env, envMapIntensity: 0.8, emissive: 0xffd9a0, emissiveIntensity: NIGHT ? 0.5 : 0 }),
    solar: std({ color: 0x2b3442, roughness: 0.3, metalness: 0.4, envMap: env, envMapIntensity: 0.6 }),
  };
  const EI = NIGHT ? 1.4 : DUSK ? 1.0 : 0;
  const gcache = new Map();
  function glassKey(cols, rows, lit, curtain) {
    const key = (curtain ? 'cw' : 'g' + cols + 'x' + rows) + (lit ? '_on' : '_off');
    if (!gcache.has(key)) {
      const day = curtain ? curtainTex() : winTex(cols, rows, { seed: cols * 3 + rows });
      const on = curtain ? curtainTex({ lit: true }) : winTex(cols, rows, { lit: true, seed: cols * 5 + rows });
      if (curtain) { day.repeat.set(1 / 1.5, 1 / 1.5); on.repeat.set(1 / 1.5, 1 / 1.5); }
      gcache.set(key, std({ map: day, roughness: 0.2, metalness: 0.2, envMap: env, envMapIntensity: 0.45, emissive: lit && EI ? 0xffffff : 0x000000, emissiveMap: on, emissiveIntensity: lit ? EI : 0 }));
    }
    mats[key] = gcache.get(key); return key;
  }

  // ---------------------------------------------------------------- helpers (local frame: x = u, z = v)
  const box = (key, u0, u1, y0, y1, v0, v1, o) => { if (u1 - u0 > 1e-3 && y1 - y0 > 1e-3 && v1 - v0 > 1e-3) B.box(key, u0, y0, v0, u1, y1, v1, o); };
  const faceM = (m, side, s, y, d) => side === 'N' ? M(s, y, m.v0 - d, Math.PI) : side === 'S' ? M(s, y, m.v1 + d, 0)
    : side === 'E' ? M(m.u1 + d, y, s, Math.PI / 2) : M(m.u0 - d, y, s, -Math.PI / 2);
  const fbox = (key, m, side, s0, s1, y0, y1, d0, d1) => B.add(key, new THREE.BoxGeometry(s1 - s0, y1 - y0, d1 - d0), faceM(m, side, (s0 + s1) / 2, (y0 + y1) / 2, (d0 + d1) / 2));
  const fplane = (key, m, side, s0, s1, y0, y1, d, worldUV) => {
    const g = new THREE.PlaneGeometry(s1 - s0, y1 - y0);
    if (worldUV) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * (s1 - s0) + s0) * 1, uv.getY(i) * (y1 - y0) + y0); }
    B.add(key, g, faceM(m, side, (s0 + s1) / 2, (y0 + y1) / 2, d), { uv: false });
  };
  const facePt = (m, side, s, d) => side === 'N' ? [s, m.v0 - d] : side === 'S' ? [s, m.v1 + d] : side === 'E' ? [m.u1 + d, s] : [m.u0 - d, s];
  const gF = (m, side, s, d = 0.6) => gL(...facePt(m, side, s, d));
  // triangle / polygon with a given outward hint (local), UV from a 2-axis projection
  function poly(key, pts, hint, uvf) {
    const pos = [], uv = [];
    const n = new THREE.Vector3().subVectors(pts[1], pts[0]).cross(new THREE.Vector3().subVectors(pts[2], pts[0]));
    const P = n.dot(hint) < 0 ? [...pts].reverse() : pts;
    for (let i = 1; i < P.length - 1; i++) for (const p of [P[0], P[i], P[i + 1]]) { pos.push(p.x, p.y, p.z); uv.push(...uvf(p)); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals(); B.add(key, g, null, { uv: false });
  }
  const V = (u, y, v) => new THREE.Vector3(u, y, v);
  const UP = V(0, 1, 0);

  // ---------------------------------------------------------------- walls
  const info = { masses: 0, ...info0 };
  for (const m of MASSES) {
    info.masses++;
    let gmin = 1e9;
    for (let k = 0; k <= 8; k++) for (const [u, v] of [[m.u0 + (m.u1 - m.u0) * k / 8, m.v0], [m.u0 + (m.u1 - m.u0) * k / 8, m.v1], [m.u0, m.v0 + (m.v1 - m.v0) * k / 8], [m.u1, m.v0 + (m.v1 - m.v0) * k / 8]]) gmin = Math.min(gmin, gL(u, v));
    m.yb = Math.min(gmin, m.floor) - 0.6;
    const top = m.top ?? m.eave, wall = m.wall;
    if (wall === 'cedar') {
      box('conc', m.u0, m.u1, m.yb, m.base, m.v0, m.v1);
      box('cedar', m.u0, m.u1, m.base, top, m.v0, m.v1);
      // clerestory band between the cedar box and the eave: glass on all four sides, slim posts
      const k = glassKey(6, 1, R() < 0.7, true);
      for (const side of ['N', 'S', 'E', 'W']) {
        const [s0, s1] = side === 'N' || side === 'S' ? [m.u0, m.u1] : [m.v0, m.v1];
        fplane(k, m, side, s0, s1, top, m.eave, -0.25, true);
      }
      box('trim', m.u0 + 0.3, m.u1 - 0.3, top, m.eave, m.v0 + 0.3, m.v1 - 0.3);
    } else {
      // a darker foundation course from the ground up to the floor line, the shingled wall above
      const fl = m.floor - 0.15;
      if (fl > m.yb + 0.05) box(m.wall === 'conc' ? 'conc' : 'base', m.u0 + 0.03, m.u1 - 0.03, m.yb, fl, m.v0 + 0.03, m.v1 - 0.03);
      box(wall, m.u0, m.u1, Math.max(fl, m.yb), top, m.v0, m.v1);
      if (wall !== 'conc') {                         // trim board at the floor line and corner boards
        for (const side of ['N', 'S']) fbox('trim', m, side, m.u0 - 0.05, m.u1 + 0.05, fl - 0.02, fl + 0.2, 0, 0.05);
        for (const side of ['E', 'W']) fbox('trim', m, side, m.v0 - 0.05, m.v1 + 0.05, fl - 0.02, fl + 0.2, 0, 0.05);
      }
    }
  }

  // ---------------------------------------------------------------- roofs
  const roofKey = (m) => m.wall === 'nab' ? 'roofNab' : m.wall === 'cedar' ? 'roofWing' : 'roof';
  const uvU = (p) => [p.x / 2 * 2, p.z * 1.15], uvV = (p) => [p.z, p.x * 1.15];
  function fascia(m, key, y, ov) {                   // eave boards all round (thickness of the roof edge)
    const t = 0.22, k = key || 'trim';
    box(k, m.u0 - ov, m.u1 + ov, y - t, y, m.v0 - ov, m.v0 - ov + 0.06);
    box(k, m.u0 - ov, m.u1 + ov, y - t, y, m.v1 + ov - 0.06, m.v1 + ov);
    box(k, m.u0 - ov, m.u0 - ov + 0.06, y - t, y, m.v0 - ov, m.v1 + ov);
    box(k, m.u1 + ov - 0.06, m.u1 + ov, y - t, y, m.v0 - ov, m.v1 + ov);
  }
  for (const m of MASSES) {
    const rk = roofKey(m), ov = m.ov;
    if (m.roof === 'flat') {
      box(m.wall === 'conc' ? 'step' : rk === 'roof' ? 'roof' : rk, m.u0 - ov, m.u1 + ov, m.eave - 0.25, m.eave, m.v0 - ov, m.v1 + ov);
      box(m.trim || 'trim', m.u0 - ov - 0.04, m.u1 + ov + 0.04, m.eave - 0.3, m.eave + 0.18, m.v0 - ov - 0.04, m.v0 - ov + 0.08);
      box(m.trim || 'trim', m.u0 - ov - 0.04, m.u1 + ov + 0.04, m.eave - 0.3, m.eave + 0.18, m.v1 + ov - 0.08, m.v1 + ov + 0.04);
      continue;
    }
    if (m.roof === 'shed') {                          // high side on v0, falling towards v1
      const k = (m.ridge - m.eave) / (m.v1 - m.v0), yH = m.ridge, yL = m.eave - k * ov;
      poly(rk, [V(m.u0 - ov, yH, m.v0), V(m.u1 + ov, yH, m.v0), V(m.u1 + ov, yL, m.v1 + ov), V(m.u0 - ov, yL, m.v1 + ov)], UP, uvU);
      for (const u of [m.u0, m.u1]) poly(m.wall, [V(u, m.eave, m.v1), V(u, m.ridge, m.v0), V(u, m.eave, m.v0)], V(u === m.u0 ? -1 : 1, 0, 0), (p) => [p.z, p.y]);
      box(m.trim || 'trim', m.u0 - ov, m.u1 + ov, yL - 0.2, yL, m.v1 + ov - 0.06, m.v1 + ov);
      continue;
    }
    const W = m.u1 - m.u0, D = m.v1 - m.v0;
    if (m.roof === 'gu' || m.roof === 'gv') {
      const alongU = m.roof === 'gu', half = (alongU ? D : W) / 2, k = (m.ridge - m.eave) / half;
      const oe = m.ovEnd ?? ov, yE = m.eave - k * ov;
      if (alongU) {
        const vm = (m.v0 + m.v1) / 2, a = m.u0 - oe, b = m.u1 + oe;
        poly(rk, [V(a, yE, m.v0 - ov), V(b, yE, m.v0 - ov), V(b, m.ridge, vm), V(a, m.ridge, vm)], V(0, 1, -1), uvU);
        poly(rk, [V(a, yE, m.v1 + ov), V(b, yE, m.v1 + ov), V(b, m.ridge, vm), V(a, m.ridge, vm)], V(0, 1, 1), uvU);
        for (const u of [m.u0, m.u1]) poly(m.wall === 'cedar' ? glassKey(6, 1, R() < 0.7, true) : m.wall, [V(u, m.eave, m.v0), V(u, m.eave, m.v1), V(u, m.ridge - 0.05, vm)], V(u === m.u0 ? -1 : 1, 0, 0), (p) => [p.z, p.y]);
        box(m.trim || 'trim', a, b, yE - 0.22, yE, m.v0 - ov, m.v0 - ov + 0.07); box(m.trim || 'trim', a, b, yE - 0.22, yE, m.v1 + ov - 0.07, m.v1 + ov);
        for (const u of [a, b]) for (const [v0, v1] of [[m.v0 - ov, vm], [vm, m.v1 + ov]]) {    // barge boards
          const g = new THREE.BoxGeometry(0.09, 0.38, Math.hypot(v1 - v0, (m.ridge - yE)) + 0.05), sgn = v0 < vm - 0.01 ? 1 : -1;
          B.add('trim', g, M(u, (yE + m.ridge) / 2 - 0.1, (v0 + v1) / 2, 0, 1, 1, 1, -sgn * Math.atan2(m.ridge - yE, v1 - v0)));
        }
      } else {
        const um = (m.u0 + m.u1) / 2, a = m.v0 - oe, b = m.v1 + oe;
        poly(rk, [V(m.u0 - ov, yE, a), V(m.u0 - ov, yE, b), V(um, m.ridge, b), V(um, m.ridge, a)], V(-1, 1, 0), uvV);
        poly(rk, [V(m.u1 + ov, yE, a), V(m.u1 + ov, yE, b), V(um, m.ridge, b), V(um, m.ridge, a)], V(1, 1, 0), uvV);
        for (const v of [m.v0, m.v1]) {
          const key = m.wall === 'cedar' ? glassKey(6, 1, R() < 0.8, true) : m.wall;
          poly(key, [V(m.u0, m.eave, v), V(m.u1, m.eave, v), V(um, m.ridge - 0.05, v)], V(0, 0, v === m.v0 ? -1 : 1), (p) => [p.x, p.y]);
          if (m.wall === 'cedar') {                     // mullions of the glass gable
            for (let u = m.u0 + 1.55; u < m.u1 - 0.5; u += 1.55) { const h = m.eave + (m.ridge - m.eave) * (1 - Math.abs(u - um) / (W / 2)); box('alum', u - 0.05, u + 0.05, m.top, h, v - 0.06, v + 0.06); }
            box('alum', m.u0, m.u1, m.eave - 0.08, m.eave + 0.04, v - 0.08, v + 0.08);
          }
        }
        box(m.trim || 'trim', m.u0 - ov, m.u0 - ov + 0.07, yE - 0.22, yE, a, b); box(m.trim || 'trim', m.u1 + ov - 0.07, m.u1 + ov, yE - 0.22, yE, a, b);
        for (const v of [a, b]) for (const [u0, u1] of [[m.u0 - ov, um], [um, m.u1 + ov]]) {
          const g = new THREE.BoxGeometry(Math.hypot(u1 - u0, m.ridge - yE) + 0.05, m.wall === 'cedar' ? 0.26 : 0.38, 0.09), sgn = u0 < um - 0.01 ? 1 : -1;
          B.add(m.wall === 'cedar' ? 'alum' : 'trim', g, M((u0 + u1) / 2, (yE + m.ridge) / 2 - 0.1, v, 0, 1, 1, 1, 0, sgn * Math.atan2(m.ridge - yE, u1 - u0)));
        }
        if (m.wall === 'cedar') box('soffit', m.u0 - ov, m.u1 + ov, m.eave - 0.02, m.eave + 0.02, a, m.v0);
      }
      box('trim', (alongU ? m.u0 - oe : (m.u0 + m.u1) / 2 - 0.12), (alongU ? m.u1 + oe : (m.u0 + m.u1) / 2 + 0.12), m.ridge - 0.08, m.ridge + 0.12,
        alongU ? (m.v0 + m.v1) / 2 - 0.12 : m.v0 - oe, alongU ? (m.v0 + m.v1) / 2 + 0.12 : m.v1 + oe);   // ridge cap
      continue;
    }
    // hip: ridge along the longer side
    const a0 = m.u0 - ov, a1 = m.u1 + ov, b0 = m.v0 - ov, b1 = m.v1 + ov, half = Math.min(W, D) / 2, k = (m.ridge - m.eave) / half, yE = m.eave - k * ov;
    const h2 = half + ov;
    if (W >= D) {
      const vm = (m.v0 + m.v1) / 2, r0 = a0 + h2, r1 = a1 - h2;
      poly(rk, [V(a0, yE, b0), V(a1, yE, b0), V(r1, m.ridge, vm), V(r0, m.ridge, vm)], V(0, 1, -1), uvU);
      poly(rk, [V(a0, yE, b1), V(a1, yE, b1), V(r1, m.ridge, vm), V(r0, m.ridge, vm)], V(0, 1, 1), uvU);
      poly(rk, [V(a0, yE, b0), V(a0, yE, b1), V(r0, m.ridge, vm)], V(-1, 1, 0), uvV);
      poly(rk, [V(a1, yE, b0), V(a1, yE, b1), V(r1, m.ridge, vm)], V(1, 1, 0), uvV);
    } else {
      const um = (m.u0 + m.u1) / 2, r0 = b0 + h2, r1 = b1 - h2;
      poly(rk, [V(a0, yE, b0), V(a0, yE, b1), V(um, m.ridge, r1), V(um, m.ridge, r0)], V(-1, 1, 0), uvV);
      poly(rk, [V(a1, yE, b0), V(a1, yE, b1), V(um, m.ridge, r1), V(um, m.ridge, r0)], V(1, 1, 0), uvV);
      poly(rk, [V(a0, yE, b0), V(a1, yE, b0), V(um, m.ridge, r0)], V(0, 1, -1), uvU);
      poly(rk, [V(a0, yE, b1), V(a1, yE, b1), V(um, m.ridge, r1)], V(0, 1, 1), uvU);
      box('trim', um - 0.12, um + 0.12, m.ridge - 0.08, m.ridge + 0.1, r0, r1);
    }
    fascia(m, m.trim, yE, ov);
  }

  // ---------------------------------------------------------------- Craftsman eaves: exposed rafter tails, knee braces under the gables
  for (const m of MASSES) {
    if (m.wall !== 'ngh' && m.wall !== 'nab') continue;
    if (m.roof === 'flat' || m.roof === 'shed') continue;
    const ov = m.ov, W = m.u1 - m.u0, D = m.v1 - m.v0;
    const half = m.roof === 'gu' ? D / 2 : m.roof === 'gv' ? W / 2 : Math.min(W, D) / 2, k = (m.ridge - m.eave) / half;
    const yT = (d) => m.eave - k * d;              // underside of the roof plane d m outside the wall line
    const eaves = m.roof === 'gu' ? ['N', 'S'] : m.roof === 'gv' ? ['E', 'W'] : ['N', 'S', 'E', 'W'];
    for (const side of eaves) {
      const [a, b] = side === 'N' || side === 'S' ? [m.u0, m.u1] : [m.v0, m.v1];
      for (let t = a + 0.3; t < b - 0.2; t += 0.61) {
        const g = new THREE.BoxGeometry(0.07, 0.15, ov - 0.06), L = ov - 0.06, ang = Math.atan(k);
        const [pu, pv] = facePt(m, side, t, L / 2 + 0.03), yc = yT(L / 2 + 0.03) - 0.14;
        const ry = side === 'N' ? Math.PI : side === 'S' ? 0 : side === 'E' ? Math.PI / 2 : -Math.PI / 2;
        B.add('trim', g, M(pu, yc, pv, ry, 1, 1, 1, ang));
      }
    }
    const ends = m.roof === 'gu' ? ['W', 'E'] : m.roof === 'gv' ? ['N', 'S'] : [];
    for (const side of ends) {
      const oe = m.ovEnd ?? ov; if (oe < 0.5) continue;
      const [a, b] = side === 'N' || side === 'S' ? [m.u0, m.u1] : [m.v0, m.v1], mid = (a + b) / 2;
      for (const t of [a + 0.25 * (b - a), mid, a + 0.75 * (b - a)]) {
        const yr = m.eave + (m.ridge - m.eave) * (1 - Math.abs(t - mid) / (half)) - 0.42;
        const L = Math.hypot(oe, 1.1);
        const [pu, pv] = facePt(m, side, t, oe / 2);
        const ry = side === 'N' ? Math.PI : side === 'S' ? 0 : side === 'E' ? Math.PI / 2 : -Math.PI / 2;
        B.add('trim', new THREE.BoxGeometry(0.14, 0.16, oe), M(pu, yr, pv, ry));                                    // outrigger under the barge board
        B.add('trim', new THREE.BoxGeometry(0.12, 0.12, L), M(pu, yr - 0.55, pv, ry, 1, 1, 1, -Math.atan2(1.1, oe)));  // diagonal brace
        fbox('trim', m, side, t - 0.08, t + 0.08, yr - 1.25, yr + 0.08, 0, 0.1);                                      // wall plate
      }
    }
  }

  // ---------------------------------------------------------------- the three studio windows rising through the Hearst eave
  {
    const m = MS.north, vm = (m.v0 + m.v1) / 2, k = (m.ridge - m.eave) / (vm - m.v0);
    for (const [u0, u1, top] of STUDIO) {
      box('ngh', u0 - 0.25, u1 + 0.25, m.eave - 0.4, top, m.v0, m.v0 + 0.35);
      const kk = glassKey(8, 6, R() < 0.6, false);
      fplane(kk, { ...m, v0: m.v0 }, 'N', u0, u1, 53.0, top - 0.35, 0.03);
      for (let u = u0; u <= u1 + 1e-3; u += (u1 - u0) / 4) fbox('trim', m, 'N', u - 0.07, u + 0.07, 53.0, top - 0.3, 0, 0.12);
      fbox('trim', m, 'N', u0 - 0.1, u1 + 0.1, 55.4, 55.55, 0, 0.12);
      // raised pitch behind: a steeper roof from the top of the studio wall back to the ridge
      const yR = m.ridge - 0.02, vTop = m.v0 - 0.5;
      poly('roof', [V(u0 - 0.45, top + 0.05, vTop), V(u1 + 0.45, top + 0.05, vTop), V(u1 + 0.45, yR, vm), V(u0 - 0.45, yR, vm)], V(0, 1, -1), uvU);
      for (const u of [u0 - 0.25, u1 + 0.25]) poly('ngh', [V(u, top, m.v0), V(u, m.ridge - 0.05, vm), V(u, m.eave + k * 0.4, m.v0 + 0.4)], V(u < (u0 + u1) / 2 ? -1 : 1, 0, 0), (p) => [p.z, p.y]);
      box('trim', u0 - 0.5, u1 + 0.5, top - 0.15, top + 0.08, vTop - 0.02, vTop + 0.06);
    }
    // solar panels / skylights on the south slope of the studio bar (aerial)
    const kS = (m.ridge - m.eave) / (vm - m.v0);
    for (const [u0, u1] of [[16.0, 21.5], [25.0, 30.0]]) {
      const yA = m.eave + kS * 0.6 + 0.1, yB = m.ridge - kS * 0.3 + 0.1;
      poly('skylight', [V(u0, yA, m.v1 - 0.6), V(u1, yA, m.v1 - 0.6), V(u1, yB, vm + 0.3), V(u0, yB, vm + 0.3)], V(0, 1, 1), uvU);
    }
  }
  // pyramid skylight on the west wing and the skylight at the mid / east block junction (aerial)
  for (const [u, v, s, y] of [[11.0, 5.6, 2.2, 57.0], [41.0, 11.4, 2.6, 59.2]]) {
    box('trim', u - s / 2, u + s / 2, y - 1.8, y, v - s / 2, v + s / 2);
    poly('skylight', [V(u - s / 2, y, v - s / 2), V(u + s / 2, y, v - s / 2), V(u, y + 0.9, v)], V(0, 1, -1), uvU);
    poly('skylight', [V(u - s / 2, y, v + s / 2), V(u + s / 2, y, v + s / 2), V(u, y + 0.9, v)], V(0, 1, 1), uvU);
    poly('skylight', [V(u - s / 2, y, v - s / 2), V(u - s / 2, y, v + s / 2), V(u, y + 0.9, v)], V(-1, 1, 0), uvU);
    poly('skylight', [V(u + s / 2, y, v - s / 2), V(u + s / 2, y, v + s / 2), V(u, y + 0.9, v)], V(1, 1, 0), uvU);
  }
  // hipped dormers on the east slope of the west wing
  for (const v of [8.5, 12.0, 15.5]) {
    const u0 = 8.6, u1 = 11.2, y0 = 55.9;
    box('ngh', u0, u1, y0, y0 + 1.2, v - 0.9, v + 0.9);
    fplane(glassKey(3, 2, R() < 0.5, false), { u0, u1, v0: v - 0.9, v1: v + 0.9 }, 'E', v - 0.65, v + 0.65, y0 + 0.15, y0 + 1.05, 0.02);
    poly('roof', [V(u0 - 0.2, y0 + 1.2, v - 1.1), V(u1 + 0.25, y0 + 1.2, v - 1.1), V(u1 - 0.4, y0 + 1.9, v)], V(0, 1, -1), uvU);
    poly('roof', [V(u0 - 0.2, y0 + 1.2, v + 1.1), V(u1 + 0.25, y0 + 1.2, v + 1.1), V(u1 - 0.4, y0 + 1.9, v)], V(0, 1, 1), uvU);
    poly('roof', [V(u1 + 0.25, y0 + 1.2, v - 1.1), V(u1 + 0.25, y0 + 1.2, v + 1.1), V(u1 - 0.4, y0 + 1.9, v)], V(1, 1, 0), uvV);
  }
  // brick chimneys with caps
  for (const [u, v, top] of CHIMNEYS) {
    box('brick', u - 0.45, u + 0.45, 54.0, top, v - 0.35, v + 0.35);
    box('brick', u - 0.55, u + 0.55, top - 0.35, top - 0.15, v - 0.45, v + 0.45);
    box('cap', u - 0.32, u + 0.32, top, top + 0.35, v - 0.25, v + 0.25);
  }

  // ---------------------------------------------------------------- windows
  let nWin = 0;
  for (const [id, side, s0, s1, y0, y1, cols, rows, o] of WIN) {
    const m = MS[id], sm = (s0 + s1) / 2;
    if (o.skip && sm > o.skip[0] && sm < o.skip[1]) continue;
    if (o.minGround !== undefined && y0 < gF(m, side, sm, 0.6) + o.minGround) continue;
    if (o.podium) { const [u] = facePt(m, side, sm, 0); if (u > PODIUM[0][0] && u < PODIUM[1][0]) continue; }
    const lit = R() < (o.p ?? 0.5);
    const key = glassKey(cols, rows, lit, !!o.curtain);
    if (o.curtain) {
      fplane(key, m, side, s0, s1, y0, y1, 0.03, true);
      fbox('alum', m, side, s0 - 0.06, s1 + 0.06, y1, y1 + 0.12, 0, 0.12); fbox('alum', m, side, s0 - 0.06, s1 + 0.06, y0 - 0.1, y0, 0, 0.12);
      for (let s = s0; s <= s1 + 1e-3; s += (s1 - s0) / Math.max(1, Math.round((s1 - s0) / 1.5))) fbox('alum', m, side, s - 0.05, s + 0.05, y0, y1, 0, 0.14);
      nWin++; continue;
    }
    fplane(key, m, side, s0, s1, y0, y1, 0.03);
    const cedarW = m.wall === 'cedar', galley = (id === 'north' && side === 'S') || id === 'wgallery';
    const tk = cedarW ? 'alum' : galley ? 'trimG' : 'trim', c = cedarW ? 0.06 : 0.12, D = cedarW ? 0.1 : 0.16;
    // casing (jambs, head with a drip cap, sill with an apron) standing proud of the wall: the glass sits in a 0.13 m reveal
    fbox(tk, m, side, s0 - c, s0, y0, y1, 0, D); fbox(tk, m, side, s1, s1 + c, y0, y1, 0, D);
    fbox(tk, m, side, s0 - c, s1 + c, y1, y1 + c + 0.06, 0, D);
    if (!cedarW) fbox(tk, m, side, s0 - c - 0.06, s1 + c + 0.06, y1 + c + 0.06, y1 + c + 0.12, 0, D + 0.06);
    fbox(tk, m, side, s0 - c - 0.05, s1 + c + 0.05, y0 - 0.08, y0, 0, D + 0.07);
    if (!cedarW) fbox(tk, m, side, s0 - c + 0.02, s1 + c - 0.02, y0 - 0.26, y0 - 0.08, 0, 0.06);
    // muntins and mullions in depth
    for (let i = 1; i < cols; i++) { const s = s0 + (s1 - s0) * i / cols; fbox(tk, m, side, s - 0.022, s + 0.022, y0, y1, 0.03, 0.075); }
    for (let j = 1; j < rows; j++) { const y = y0 + (y1 - y0) * j / rows; fbox(tk, m, side, s0, s1, y - 0.022, y + 0.022, 0.03, 0.075); }
    nWin++;
  }

  // ---------------------------------------------------------------- doors, stoops, balconies
  for (const [id, side, s, w, y, h, noStoop] of DOORS) {
    const m = MS[id];
    const dk = id === 'north' ? 'trimG' : m.wall === 'cedar' ? 'alum' : 'trim';
    fplane('door', m, side, s - w / 2, s + w / 2, y, y + h, 0.04);
    if (m.wall !== 'cedar') {                       // glazed upper panel and rails of the door
      fplane(glassKey(2, 3, R() < 0.6, false), m, side, s - w / 2 + 0.15, s + w / 2 - 0.15, y + h * 0.45, y + h - 0.15, 0.05);
      fbox(dk, m, side, s - w / 2, s + w / 2, y + h * 0.42, y + h * 0.45, 0.04, 0.09);
    }
    fbox(dk, m, side, s - w / 2 - 0.15, s + w / 2 + 0.15, y + h, y + h + 0.2, 0, 0.18);
    fbox(dk, m, side, s - w / 2 - 0.25, s + w / 2 + 0.25, y + h + 0.2, y + h + 0.28, 0, 0.3);
    fbox(dk, m, side, s - w / 2 - 0.15, s - w / 2, y, y + h, 0, 0.16); fbox(dk, m, side, s + w / 2, s + w / 2 + 0.15, y, y + h, 0, 0.16);
    const g = gF(m, side, s, 1.4);
    if (noStoop) continue;
    if (y - g > 0.1) {                                // steps out to the ground (0.16 m risers, 0.32 m treads)
      const n = Math.min(14, Math.ceil((y - g) / 0.165));
      for (let i = 0; i < n; i++) { const yt = y - i * (y - g) / n; fbox('step', m, side, s - w / 2 - 0.4, s + w / 2 + 0.4, g - 0.3, yt, 0, 1.0 + i * 0.32); fbox('step', m, side, s - w / 2 - 0.4, s + w / 2 + 0.4, yt - 0.04, yt, 1.0 + i * 0.32, 1.04 + i * 0.32); }
    } else fbox('step', m, side, s - w / 2 - 0.4, s + w / 2 + 0.4, Math.min(g, y) - 0.4, y, 0, 1.2);
  }
  // the west entrance: two small balconies on the main floor flanking it (NRHP)
  for (const v of [7.6, 12.8]) {
    const m = MS.west;
    fbox('beam', m, 'W', v - 0.9, v + 0.9, 51.45, 51.65, 0, 0.9);
    fbox('ngh', m, 'W', v - 0.9, v + 0.9, 51.65, 52.6, 0.8, 0.9);
    fbox('ngh', m, 'W', v - 0.9, v - 0.8, 51.65, 52.6, 0, 0.9); fbox('ngh', m, 'W', v + 0.8, v + 0.9, 51.65, 52.6, 0, 0.9);
    fbox('trim', m, 'W', v - 0.95, v + 0.95, 52.6, 52.7, 0, 0.95);
    for (const dv of [-0.7, 0.7]) fbox('beam', m, 'W', v + dv - 0.08, v + dv + 0.08, 51.0, 51.45, 0, 0.75);
  }
  // the North Gate plaza side: a board-formed concrete planter wall along the plaza edge (photos), the planted slope behind it,
  // and the stair from the plaza up to the west entrance between handrails
  {
    const m = MS.west, uw = STAIR.uw, vd = STAIR.vd, wS = STAIR.w;
    const gw = (v) => gL(uw - 0.4, v);
    for (let v = -3; v < 24; v += 1.5) {
      if (Math.abs(v + 0.75 - vd) < wS / 2 + 0.9) continue;
      const g0 = Math.min(gw(v), gw(v + 1.5)), top = Math.max(gw(v), gw(v + 1.5)) + 0.75;
      box('conc', uw - 0.3, uw, g0 - 0.5, top, v, v + 1.5);
      box('conc', uw - 0.35, uw + 0.05, top, top + 0.06, v, v + 1.5);
    }
    const yBot = STAIR.yBot ?? gw(vd), yTop = 48.6, n = Math.max(1, Math.round((yTop - yBot) / 0.16)), run = (-1.4 - uw) / n;
    for (let i = 0; i < n; i++) {
      const u0 = uw + i * run, yt = yBot + (i + 1) * (yTop - yBot) / n;
      box('step', u0, -1.2, Math.min(yBot, gL(u0, vd)) - 0.5, yt, vd - wS / 2, vd + wS / 2);
      box('step', u0 - 0.03, u0 + 0.02, yt - 0.04, yt, vd - wS / 2, vd + wS / 2);
    }
    box('step', -1.4, 0, yTop - 0.6, yTop, vd - wS / 2 - 0.4, vd + wS / 2 + 0.4);           // landing at the door
    for (const dv of [-wS / 2 - 0.15, wS / 2 + 0.15]) {                                        // cheek walls and handrails
      const v = vd + dv;
      for (let i = 0; i < n; i += 2) { const u0 = uw + i * run, yt = yBot + (i + 1) * (yTop - yBot) / n; box('conc', u0, Math.min(u0 + 2 * run, -1.2), Math.min(yBot, gL(u0, v)) - 0.5, Math.max(yt + 0.35, gL(u0, v + Math.sign(dv) * 0.4) + 0.15, gL(Math.min(u0 + 2 * run, -1.2), v + Math.sign(dv) * 0.4) + 0.15), v - 0.15, v + 0.15); }
      const L = Math.hypot(-1.4 - uw, yTop - yBot), a = Math.atan2(yTop - yBot, -1.4 - uw);
      B.add('steel', new THREE.CylinderGeometry(0.025, 0.025, L, 6), M((uw - 1.4) / 2, (yBot + yTop) / 2 + 0.9, v, 0, 1, 1, 1, 0, a - Math.PI / 2));
      for (let i = 0; i <= 3; i++) { const u = uw + 0.3 + i * (-1.7 - uw) / 3, y = yBot + (u - uw) / (-1.4 - uw) * (yTop - yBot); box('steel', u - 0.03, u + 0.03, y, y + 0.92, v - 0.03, v + 0.03); }
    }
    void m;
  }

  // pergola along the galley (the "south entrance" photo): beams over the courtyard edge
  {
    const m = MS.north;
    for (let u = 13.8; u <= 34.0; u += 0.9) box('trimG', u - 0.06, u + 0.06, 55.0, 55.3, m.v1, m.v1 + 2.4);
    for (const vv of [m.v1 + 1.85, m.v1 + 0.15]) box('trimG', 13.4, 34.3, 54.8, 55.02, vv, vv + 0.16);
    for (const u of [14.0, 20.0, 26.9, 33.8]) box('trimG', u - 0.1, u + 0.1, 51.2, 54.8, m.v1 + 1.83, m.v1 + 2.03);
  }
  // the courtyard: brick paving (enclosed by the building), a planting strip along the west gallery
  {
    const hgt = (u, v) => Math.max(gL(u, v) + 0.06, 0);
    void hgt;
    let gm = 1e9, gx = -1e9; for (let u = 13; u <= 34.5; u += 1.5) for (let v = 10.5; v <= 30.5; v += 1.5) { const g = gL(u, v); gm = Math.min(gm, g); gx = Math.max(gx, g); }
    const yC = gx + 0.05;
    box('pave', 13.05, 30.5, gm - 0.3, yC, 10.45, 30.75);
    box('step', 30.5, 34.45, gm - 0.3, yC - 0.02, 10.45, 27.55);
    // planting beds with concrete curbs (aerial: a bed along the west gallery, one along the middle wing, shrubs), benches, bins
    for (const [u0, u1, v0, v1] of [[13.05, 15.0, 13.0, 29.0], [28.6, 30.4, 14.0, 26.5], [17.5, 22.5, 26.2, 28.4]]) {
      box('conc', u0, u1, yC - 0.1, yC + 0.42, v0, v0 + 0.15); box('conc', u0, u1, yC - 0.1, yC + 0.42, v1 - 0.15, v1);
      box('conc', u0, u0 + 0.15, yC - 0.1, yC + 0.42, v0, v1); box('conc', u1 - 0.15, u1, yC - 0.1, yC + 0.42, v0, v1);
      box('plant', u0 + 0.15, u1 - 0.15, yC, yC + 0.36, v0 + 0.15, v1 - 0.15);
      for (let v = v0 + 0.8; v < v1 - 0.5; v += 1.3) {
        const r = 0.45 + R() * 0.35, g = new THREE.IcosahedronGeometry(r, 0);
        B.add('shrub', g, M(u0 + (u1 - u0) * (0.3 + R() * 0.4), yC + 0.35 + r * 0.6, v, R() * 6, 1, 0.8 + R() * 0.4, 1), { uv: false });
      }
    }
    const bg = bench();
    for (const [u, v, ry] of [[18.0, 12.2, 0], [23.5, 12.2, 0], [16.0, 20.5, Math.PI / 2], [26.5, 20.5, Math.PI / 2]]) {
      B.add('wood', bg, M(u, yC, v, ry), { uvScale: 1 });
      if (ry) box('wood', u - 0.33, u - 0.27, yC + 0.5, yC + 0.9, v - 1.0, v + 1.0); else box('wood', u - 1.0, u + 1.0, yC + 0.5, yC + 0.9, v - 0.33, v - 0.27);
    }
    box('steel', 27.6, 28.1, yC, yC + 1.0, 11.0, 11.5);
    info.courtY = +yC.toFixed(2);
  }

  // ---------------------------------------------------------------- Blum: bridge between the wing and the terrace, terrace rail and planters
  {
    const p = MS.podium, deck = p.eave;
    // bridge: concrete deck on two steel stringers, steel posts, top rail, mesh infill panels, a soffit
    box('paver', 75.1, 78.4, deck - 0.2, deck + 0.02, 21.6, 24.4);
    box('conc', 75.1, 78.4, deck - 0.45, deck - 0.2, 21.75, 24.25);
    for (const v of [21.7, 24.3]) {
      box('steel', 75.0, 78.5, deck - 0.75, deck - 0.05, v - 0.12, v + 0.12);
      box('steel', 75.1, 78.4, deck + 1.02, deck + 1.08, v - 0.04, v + 0.04);
      for (let u = 75.25; u < 78.45; u += 1.05) box('steel', u - 0.04, u + 0.04, deck, deck + 1.05, v - 0.04, v + 0.04);
      B.add('mesh', new THREE.PlaneGeometry(3.3, 0.95), M(76.75, deck + 0.52, v, 0), { uv: false });
    }
    // terrace: square concrete pavers, cedar-capped planters, steel rail with mesh infill
    box('paver', p.u0 + 0.02, p.u1 - 0.02, deck - 0.05, deck + 0.02, p.v0, p.v1 - 0.02);
    box('steel', p.u0, p.u1, deck + 1.02, deck + 1.08, p.v1 - 0.07, p.v1);
    for (let u = p.u0 + 0.2; u < p.u1; u += 1.2) box('steel', u - 0.035, u + 0.035, deck, deck + 1.02, p.v1 - 0.07, p.v1);
    B.add('mesh', new THREE.PlaneGeometry(p.u1 - p.u0, 0.95), M((p.u0 + p.u1) / 2, deck + 0.52, p.v1 - 0.035, 0), { uv: false });
    for (let u = p.u0 + 1.0; u < p.u1 - 3.0; u += 4.6) {
      box('conc', u, u + 3.6, deck, deck + 0.5, p.v1 - 1.25, p.v1 - 0.3);
      box('wood', u - 0.05, u + 3.65, deck + 0.5, deck + 0.56, p.v1 - 1.3, p.v1 - 0.25);
      box('plant', u + 0.1, u + 3.5, deck + 0.5, deck + 0.62, p.v1 - 1.15, p.v1 - 0.4);
      for (let k = 0; k < 3; k++) { const r = 0.35 + R() * 0.25; B.add('shrub', new THREE.IcosahedronGeometry(r, 0), M(u + 0.6 + k * 1.2, deck + 0.6 + r * 0.5, p.v1 - 0.78, R() * 6), { uv: false }); }
    }
    for (const u of [84.0, 92.5, 99.0]) B.add('wood', bench(), M(u, deck, p.v0 + 1.2, 0));
    // the gabled porch on the old building's south front, on the terrace
    const u = 106.5, y0 = deck, m = MS.nab;
    box('trim', u - 1.4, u - 1.25, y0, y0 + 2.9, m.v1, m.v1 + 1.6); box('trim', u + 1.25, u + 1.4, y0, y0 + 2.9, m.v1, m.v1 + 1.6);
    poly('roofNab', [V(u - 1.8, y0 + 2.9, m.v1), V(u - 1.8, y0 + 2.9, m.v1 + 1.9), V(u, y0 + 4.0, m.v1 + 1.9), V(u, y0 + 4.0, m.v1)], V(-1, 1, 0), uvV);
    poly('roofNab', [V(u + 1.8, y0 + 2.9, m.v1), V(u + 1.8, y0 + 2.9, m.v1 + 1.9), V(u, y0 + 4.0, m.v1 + 1.9), V(u, y0 + 4.0, m.v1)], V(1, 1, 0), uvV);
    poly('nab', [V(u - 1.4, y0 + 2.9, m.v1 + 1.6), V(u + 1.4, y0 + 2.9, m.v1 + 1.6), V(u, y0 + 3.85, m.v1 + 1.6)], V(0, 0, 1), (q) => [q.x, q.y]);
    box('step', u - 1.6, u + 1.6, deck - 0.4, deck + 0.02, m.v1, m.v1 + 1.9);
    // podium deck where it is not under the terrace planter: a slab at the terrace level from the NAB wall to the rail (walkable)
    box('step', 103.0, 108.4, gL(105, 23) - 0.4, deck, 21.3, 23.4);
  }

  // ---------------------------------------------------------------- night lights (at most 2)
  const lights = [];
  if (NIGHT || DUSK) {
    for (const [u, y, v, i] of [[24, 54.6, 12.0, 6], [92, 61.0, 24.5, 5]]) {
      const L = new THREE.PointLight(0xffc98a, NIGHT ? i : i * 0.5, 16, 2); const [x, z] = toW([u, v]); L.position.set(x, y, z); lights.push(L);
    }
  }

  const tris = B.build(mats, bldg);
  for (const L of lights) root.add(L);
  bldg.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  window.__northgateInfo = { tris: Math.round(tris), windows: nWin, meshes: bldg.children.length, ms: Math.round(performance.now() - t0), ...info };
  console.log('[northgate] built', JSON.stringify(window.__northgateInfo));
  return root;
}
