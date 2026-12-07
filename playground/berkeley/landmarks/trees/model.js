// Trees that clip into or through the hand-built buildings (and the old generic ones) between Doe and Physics.
// trees.glb is nine merged, flat-shaded meshes (nothing shared, triangles shuffled), so a tree is rebuilt here from the
// geometry: vertices at the same place are welded, connected pieces are the trunk and the crown blobs, and every piece is
// given to the nearest main trunk. A tree is removed whole when its main trunk stands within 0.7 m of a KILL point.
// KILL was produced by the scripted clipping check (opus/probe/model.js: window.__runChecks('trees')) and is the list of
// trunk bases of every tree whose trunk or crown reached a wall or roof. See opus/NOTES.md.
import * as THREE from 'three';

export const KILL = [
  [10.5, -142.5],
  [-247.5, -134.5],
  [73.5, -125.5],
  [59.5, -121.5],
  [49.5, -118.5],
  [139.5, -97.5],
  [13.5, -92.5],
  [79.5, -86.5],
  [-238.5, -81.5],
  [-195.5, -44.5],
  [39.5, -41.5],
  [49.5, -41.5],
  [-195.5, -39.5],
  [69.5, -26.5],
  [-169.5, 24.5],
  [-120.5, 24.5],
  [-145.5, 59.5],
  [6.5, 71.5],
  [-86.5, 85.5],
  [-48.5, 93.5],
  [121.5, -93.5],
  [117.5, -92.5],
  [-195.5, -33.5],
  [72.5, -31.5],
  [25.5, -25.5],
  [74.5, -23.5],
  [29.5, -4.5],
  [72.5, -2.5],
  [55.5, 0.5],
  [48.5, 2.5],
  [41.5, 4.5],
  [33.5, 5.5],
  [-147.5, 33.5],
  [-172.5, 35.5],
  [11.5, 69.5],
  [-76.5, 101.5],
];

const BB = new THREE.Box3();
const WELD = 40;                                   // vertices closer than 1/40 m are the same point
export const AREA = [-262, 150, -150, 105];        // x0, x1, z0, z1 (world m): where trees are examined

// Split the tree meshes under `root` into trees. Returns { meshes, trees }:
//   meshes[i] = { m, idx, comp: Int32Array(tri -> component or -1), comps: Map(id -> {mn, mx, n, bark, mesh}) }
//   trees[k]  = { x, y, z (base of the main trunk), parts: [{ mesh, id }] }
export function splitTrees(root, box = AREA) {
  const meshes = [], v = new THREE.Vector3();
  root.updateMatrixWorld(true);
  root.traverse((m) => {
    if (!m.isMesh || m.isInstancedMesh || !m.geometry.index || !/foliage|bark|trunk/.test((m.material && m.material.name) || '')) return;
    const g = m.geometry, pos = g.attributes.position, idx = g.index.array, mw = m.matrixWorld;
    // a mesh (the live map splits the trees into spatial chunks, treechunks.js) whose box does not reach `box` has no triangle in it
    if (!g.boundingBox) g.computeBoundingBox();
    BB.copy(g.boundingBox).applyMatrix4(mw);
    if (BB.max.x < box[0] || BB.min.x > box[1] || BB.max.z < box[2] || BB.min.z > box[3]) return;
    const W = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(mw); W[3 * i] = v.x; W[3 * i + 1] = v.y; W[3 * i + 2] = v.z; }
    const par = new Int32Array(pos.count); for (let i = 0; i < par.length; i++) par[i] = i;
    const find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
    const weld = new Map(), used = new Uint8Array(pos.count), tris = [];
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t], x = W[3 * a], z = W[3 * a + 2];
      if (x < box[0] || x > box[1] || z < box[2] || z > box[3]) continue;
      tris.push(t);
      for (let k = 0; k < 3; k++) {
        const i = idx[t + k]; used[i] = 1;
        const key = Math.round(W[3 * i] * WELD) + ',' + Math.round(W[3 * i + 1] * WELD) + ',' + Math.round(W[3 * i + 2] * WELD);
        const o = weld.get(key); if (o === undefined) weld.set(key, i); else par[find(i)] = find(o);
      }
      par[find(idx[t + 1])] = find(a); par[find(idx[t + 2])] = find(a);
    }
    const comp = new Int32Array(idx.length / 3).fill(-1), comps = new Map();
    const bark = /bark|trunk/.test(m.material.name);
    for (const t of tris) {
      const r = find(idx[t]); comp[t / 3] = r;
      let s = comps.get(r); if (!s) comps.set(r, s = { mn: [1e9, 1e9, 1e9], mx: [-1e9, -1e9, -1e9], n: 0, bark });
      for (let k = 0; k < 3; k++) { const i = idx[t + k]; for (let c = 0; c < 3; c++) { const w = W[3 * i + c]; if (w < s.mn[c]) s.mn[c] = w; if (w > s.mx[c]) s.mx[c] = w; } }
      s.n++;
    }
    const e = { m, idx, comp, comps }; for (const s of comps.values()) s.mesh = e; meshes.push(e);
  });
  // a tree = every bark piece within 2.5 m (horizontally) of another one (trunk segments and branch stubs), based at its
  // lowest piece; the crown pieces go to the nearest tree by distance to its trunk axis
  const barks = [];
  for (const e of meshes) for (const [id, s] of e.comps) if (s.bark) barks.push({ e, id, s, x: (s.mn[0] + s.mx[0]) / 2, z: (s.mn[2] + s.mx[2]) / 2 });
  const bp = barks.map((_, i) => i), bf = (a) => { while (bp[a] !== a) { bp[a] = bp[bp[a]]; a = bp[a]; } return a; };
  const bc = 3, bh = new Map(), bk = (i, j) => i * 100003 + j;
  barks.forEach((b, k) => { const kk = bk(Math.floor(b.x / bc), Math.floor(b.z / bc)); if (!bh.has(kk)) bh.set(kk, []); bh.get(kk).push(k); });
  barks.forEach((b, k) => { const i0 = Math.floor(b.x / bc), j0 = Math.floor(b.z / bc); for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) for (const o of bh.get(bk(i, j)) || []) if (o !== k && Math.hypot(barks[o].x - b.x, barks[o].z - b.z) <= 2.5) bp[bf(o)] = bf(k); });
  const groups = new Map();
  barks.forEach((b, k) => { const r = bf(k); let g = groups.get(r); if (!g) groups.set(r, g = []); g.push(b); });
  const trees = [];
  for (const g of groups.values()) {
    let low = g[0]; for (const b of g) if (b.s.mn[1] < low.s.mn[1]) low = b;
    let ax = 0, az = 0; for (const b of g) { ax += b.x; az += b.z; }
    trees.push({ x: low.x, y: low.s.mn[1], z: low.z, ax: ax / g.length, az: az / g.length, parts: g.map((b) => ({ mesh: b.e, id: b.id })) });
  }
  const cell = 8, hash = new Map(), key = (i, j) => i * 100003 + j;
  trees.forEach((t, k) => { const kk = key(Math.floor(t.ax / cell), Math.floor(t.az / cell)); if (!hash.has(kk)) hash.set(kk, []); hash.get(kk).push(k); });
  const nearest = (x, z) => {
    let best = -1, bd = 14 * 14; const i0 = Math.floor(x / cell), j0 = Math.floor(z / cell);
    for (let i = i0 - 2; i <= i0 + 2; i++) for (let j = j0 - 2; j <= j0 + 2; j++) for (const k of hash.get(key(i, j)) || []) { const d = (trees[k].ax - x) ** 2 + (trees[k].az - z) ** 2; if (d < bd) { bd = d; best = k; } }
    return best;
  };
  const orphans = [];
  for (const e of meshes) for (const [id, s] of e.comps) {
    if (s.bark) continue;
    const k = nearest((s.mn[0] + s.mx[0]) / 2, (s.mn[2] + s.mx[2]) / 2);
    if (k >= 0) trees[k].parts.push({ mesh: e, id }); else orphans.push({ x: (s.mn[0] + s.mx[0]) / 2, y: s.mn[1], z: (s.mn[2] + s.mx[2]) / 2, parts: [{ mesh: e, id }], orphan: true });
  }
  return { meshes, trees: trees.concat(orphans) };
}

// remove the trees whose main trunk stands at one of the points; returns the number of trees removed
export function removeTreesAt(root, points, tol = 0.7) {
  if (!points.length) return 0;
  const box = [Math.min(...points.map((p) => p[0])) - 16, Math.max(...points.map((p) => p[0])) + 16, Math.min(...points.map((p) => p[1])) - 16, Math.max(...points.map((p) => p[1])) + 16];
  const { meshes, trees } = splitTrees(root, [Math.max(box[0], AREA[0]), Math.min(box[1], AREA[1]), Math.max(box[2], AREA[2]), Math.min(box[3], AREA[3])]);
  const dead = new Map(); let n = 0;
  for (const t of trees) {
    if (t.orphan || !points.some((p) => Math.hypot(p[0] - t.x, p[1] - t.z) < tol)) continue;
    n++; for (const { mesh, id } of t.parts) { let s = dead.get(mesh); if (!s) dead.set(mesh, s = new Set()); s.add(id); }
  }
  for (const [e, ids] of dead) {
    const keep = []; let changed = false;
    for (let t = 0; t < e.idx.length; t += 3) { if (ids.has(e.comp[t / 3])) { changed = true; continue; } keep.push(e.idx[t], e.idx[t + 1], e.idx[t + 2]); }
    if (changed) { e.m.geometry.setIndex(keep); if (e.m.geometry.boundsTree) e.m.geometry.boundsTree = undefined; }
  }
  return n;
}

export function clearTrees(treesRoot) { return removeTreesAt(treesRoot, KILL); }

export async function build(THREE_, ctx) {            // nothing to draw: this module only clears trees
  const g = new THREE.Group(); g.name = 'trees_tidy'; return g;
}
