// Strawberry Creek on the UC Berkeley campus: the open stretches of the South Fork (Women's Faculty Club, Faculty Glade,
// Stephens / Anthony Hall, Sather Gate, past Dwinelle and the Life Sciences Addition, Grinnell Natural Area, Eucalyptus Grove)
// and of the North Fork (University House to the West Circle), with their bridges.
// opus model. Sources and method: opus/NOTES.md. Data (centrelines snapped to the lidar thalweg, water levels, bank profiles,
// bridges, carve polygons) is generated into data.js by opus/gen/gen.py.
//
// How the ravine is made: the campus terrain is a 5 m grid that smooths the creek's ravine away. On the first build this
// module removes the terrain triangles inside HOLE (11 m either side of the creek; same centroid rule as the map's carving)
// and replaces them with a finer copy (each triangle split 4x4) whose height is min(terrain, channel), where the channel
// comes from the per-station water level and lidar bank profiles. The replacement shares the terrain's material and UVs,
// so it joins the grass seamlessly; cut banks blend to a leaf-litter texture. A fine ribbon carries the bed and low banks.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/BufferGeometryUtils.js';
import { M, Batcher, lathe } from '../doe/lib.js';
import { rng, envGradient, envNight } from '../doe/tex.js?v=2';
import { CREEKS, BRIDGES, HOLE, SITE, SITE_Y, OFFS } from './data.js';
import { waterNormalTex, foamTex, rubbleTex, stoneTex, satherDeckTex, fernTex, plaque1923Tex, litterTex } from './tex.js?v=2';
import { zbias } from '../trees/zbias.js';
import { weights as woodWeights, walkAt } from '../area_creek/mask.js?v=1';   // the woodland floor of the corridor (area_creek)
import { leafLitterTex, duffTex, eucLitterTex, ivyTex } from '../area_creek/tex.js?v=1';

const NO = OFFS.length, BED = 0.34;
const SATHER_ZONE = [[-158.5, 175.0], [-138.5, 175.0], [-138.5, 200.2], [-158.5, 200.2]];   // old balustrades north of the gate (zone layer)

// ------------------------------------------------------------------ carving (old site creek, bridges, paths in the channel)
export const carveRegions = [
  ...SITE.map((poly, i) => ({ poly, aboveY: SITE_Y[i], layers: ['props'] })),   // the site layer is clipped in build()
  { poly: SATHER_ZONE, aboveY: 28.0, layers: ['zone'] },
];

// ------------------------------------------------------------------ decoded data
const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
let D = null;
function data() {
  if (D) return D;
  const creeks = [];
  for (const [id, c] of Object.entries(CREEKS)) {
    const n = c.n, p = new Int32Array(b64(c.pts).buffer), whb = b64(c.wh);
    const x = new Float64Array(n), z = new Float64Array(n), W = new Float64Array(n), wh = new Float64Array(n), nx = new Float64Array(n), nz = new Float64Array(n);
    for (let i = 0; i < n; i++) { x[i] = p[3 * i] / 100; z[i] = p[3 * i + 1] / 100; W[i] = p[3 * i + 2] / 100; wh[i] = whb[i] / 100; }
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 3), b = Math.min(n - 1, i + 3), tx = x[b] - x[a], tz = z[b] - z[a], l = Math.hypot(tx, tz) || 1;
      nx[i] = -tz / l; nz[i] = tx / l;                                   // left normal (as in gen.py)
    }
    creeks.push({ id, n, x, z, W, wh, nx, nz, pr: b64(c.prof), cov: b64(c.cov), dams: c.dams });
  }
  // station hash (4 m cells)
  const CELL = 4, hash = new Map(), key = (i, j) => (i + 1000) * 4000 + (j + 1000);
  creeks.forEach((c, ci) => { for (let j = 0; j < c.n; j++) { const k = key(Math.floor(c.x[j] / CELL), Math.floor(c.z[j] / CELL)); if (!hash.has(k)) hash.set(k, []); hash.get(k).push(ci, j); } });
  const byId = Object.fromEntries(creeks.map((c) => [c.id, c]));
  // bridges: merge the sidewalk bridges into the road bridges they run beside
  const br = BRIDGES.map((b) => ({ ...b }));
  const merge = (roadId, walkId) => {
    const r = br.find((b) => b.id === roadId), s = br.find((b) => b.id === walkId);
    if (!r || !s) return;
    const vx = -r.uz, vz = r.ux, off = (s.x - r.x) * vx + (s.z - r.z) * vz, sg = Math.sign(off) || 1;
    const lo = Math.min(-r.w / 2, off - sg * s.w / 2, off + sg * s.w / 2), hi = Math.max(r.w / 2, off - sg * s.w / 2, off + sg * s.w / 2);
    const c = (lo + hi) / 2;
    r.x += vx * c; r.z += vz * c; r.w = hi - lo + 0.3; r.walk = { v0: (sg > 0 ? off - s.w / 2 : lo) - c, v1: (sg > 0 ? hi : off + s.w / 2) - c };
    r.hl = Math.max(r.hl, s.hl); s.skip = true;
  };
  merge('314578480', '1368012867');
  merge('109187427', '1236396874');
  for (const b of br) { b.c = byId[b.creek]; b.vx = -b.uz; b.vz = b.ux; }
  D = { creeks, hash, CELL, key, bridges: br.filter((b) => !b.skip) };
  return D;
}

// channel height at distance d from station j of creek c, on side 0 (left) or 1 (right)
function Vst(c, j, d, side) {
  const wh = c.wh[j], W = c.W[j];
  if (d < wh) { const t = d / wh; return W - BED * (1 - t * t) - 0.03; }
  let o0 = wh, y0 = 0.04;
  const base = (j * 2 + side) * NO;
  for (let k = 0; k < NO; k++) {
    const o = OFFS[k]; if (o <= wh + 0.05) continue;
    const y = c.pr[base + k] / 20;
    if (d <= o) return W + y0 + (y - y0) * (d - o0) / (o - o0);
    o0 = o; y0 = y;
  }
  return W + y0 + (d - o0) * 1.5;
}
// min over nearby stations -> Q.v (channel height), Q.W, Q.d, Q.c, Q.j of the nearest station, Q.out (beyond a creek end)
const Q = { v: 0, W: 0, d: 0, c: null, j: 0, out: false, side: 0 };
function channel(x, z, R = 11) {
  const { creeks, hash, CELL, key } = data();
  let best = 1e9, nd = 1e9;
  Q.c = null; Q.out = false;
  const i0 = Math.floor(x / CELL), j0 = Math.floor(z / CELL), r = Math.ceil(R / CELL);
  for (let i = i0 - r; i <= i0 + r; i++) for (let jj = j0 - r; jj <= j0 + r; jj++) {
    const L = hash.get(key(i, jj)); if (!L) continue;
    for (let q = 0; q < L.length; q += 2) {
      const c = creeks[L[q]], j = L[q + 1], dx = x - c.x[j], dz = z - c.z[j], d2 = dx * dx + dz * dz;
      if (d2 > R * R) continue;
      const d = Math.sqrt(d2), side = dx * c.nx[j] + dz * c.nz[j] >= 0 ? 0 : 1;
      let v = Vst(c, j, d, side), out = false;
      if (j === 0 || j === c.n - 1) {                           // beyond a culvert end: rise steeply (the headwall stands here)
        const tx = c.nz[j], tz = -c.nx[j], along = (dx * tx + dz * tz) * (j === 0 ? -1 : 1);
        if (along > 0.05) { v += along * 4; out = true; }
      }
      if (v < best) best = v;
      if (d < nd) { nd = d; Q.W = c.W[j]; Q.d = d; Q.c = c; Q.j = j; Q.out = out; Q.side = side; }
    }
  }
  Q.v = best;
  return Q;
}

// ------------------------------------------------------------------ terrain grid (the map's terrain_clean.glb, 5 m)
function inPoly(x, z, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}
const HOLE_BB = HOLE.map((p) => { let a = [1e9, -1e9, 1e9, -1e9]; for (const [x, z] of p) a = [Math.min(a[0], x), Math.max(a[1], x), Math.min(a[2], z), Math.max(a[3], z)]; return a; });
const inHole = (x, z) => { for (let k = 0; k < HOLE.length; k++) { const b = HOLE_BB[k]; if (x >= b[0] && x <= b[1] && z >= b[2] && z <= b[3] && inPoly(x, z, HOLE[k])) return true; } return false; };

let TER = null;
function terrainSetup(ctx) {
  let mesh = null;
  const root = ctx.terrain || window.__terrain;
  if (root) root.traverse((m) => { if (!mesh && m.isMesh && m.geometry.attributes.position.count > 1000) mesh = m; });
  if (!mesh) throw new Error('creek: no terrain mesh');
  if (TER && TER.mesh === mesh) return TER;
  mesh.updateMatrixWorld(true);
  const g = mesh.geometry, pa = g.attributes.position, n = pa.count, P = new Float64Array(n * 3), v = new THREE.Vector3();
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(pa, i).applyMatrix4(mesh.matrixWorld); P[3 * i] = v.x; P[3 * i + 1] = v.y; P[3 * i + 2] = v.z; }
  let NX = 1; while (NX < n && Math.abs(P[3 * NX + 2] - P[2]) < 1e-3) NX++;
  const NZ = n / NX, x0 = P[0], z0 = P[2], dx = P[3] - P[0], dz = P[3 * NX + 2] - P[2];
  if (!Number.isInteger(NZ)) throw new Error('creek: terrain is not a grid');
  const H = (i, j) => P[3 * (j * NX + i) + 1];
  const at = (x, z) => {
    const fx = (x - x0) / dx, fz = (z - z0) / dz, i = Math.min(NX - 2, Math.max(0, Math.floor(fx))), j = Math.min(NZ - 2, Math.max(0, Math.floor(fz))), a = fx - i, b = fz - j;
    if (a + b <= 1) return H(i, j) + a * (H(i + 1, j) - H(i, j)) + b * (H(i, j + 1) - H(i, j));
    return H(i + 1, j + 1) + (1 - a) * (H(i, j + 1) - H(i + 1, j + 1)) + (1 - b) * (H(i + 1, j) - H(i + 1, j + 1));
  };
  // the triangles to replace (grid pattern [k, k+NX, k+1], [k+1, k+NX, k+NX+1], checked against the file)
  const tris = [];
  for (let j = 0; j < NZ - 1; j++) for (let i = 0; i < NX - 1; i++) {
    const k = j * NX + i;
    for (const t of [[k, k + NX, k + 1], [k + 1, k + NX, k + NX + 1]]) {
      const cx = (P[3 * t[0]] + P[3 * t[1]] + P[3 * t[2]]) / 3, cz = (P[3 * t[0] + 2] + P[3 * t[1] + 2] + P[3 * t[2] + 2]) / 3;
      if (inHole(cx, cz)) tris.push(t);
    }
  }
  // remove them from the terrain itself (once; no-op if the map already carved them)
  const carve = () => {
    const idx = g.index.array, keep = [];
    let cut = 0;
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t], b = idx[t + 1], c = idx[t + 2];
      const cx = (P[3 * a] + P[3 * b] + P[3 * c]) / 3, cz = (P[3 * a + 2] + P[3 * b + 2] + P[3 * c + 2]) / 3;
      if (inHole(cx, cz)) { cut++; continue; }
      keep.push(a, b, c);
    }
    if (cut) { g.setIndex(keep); g.computeBoundingSphere(); rebvh(g); }
    TER.cut = cut;
  };
  TER = { mesh, P, tris, at, cut: 0, carve };
  return TER;
}
function rebvh(g) {
  if (!g.boundsTree) return;
  if (g.disposeBoundsTree) g.disposeBoundsTree(); else g.boundsTree = undefined;
  if (g.computeBoundsTree) g.computeBoundsTree();
}

// ------------------------------------------------------------------ the old site layer along the creek
// The map's site layer has a flat blue ribbon for the creek, sandstone bank strips, little granite/bronze bridges and
// paths/roads that run straight across the ravine. Inside the corridor: creek and bridge materials are removed, and the
// paths/roads/pavers are clipped (cleanly, along a contour) where the channel cuts below the old ground or a new bridge stands.
const SITE_DROP = /creek_water|sandstone|granite|bronze|plaza_paver/;
const SITE_CLIP = /path|asphalt|concrete|brick|gravel/;
let SITE_DONE = null;
function processSite(ctx, T, bridges) {
  const root = ctx.site || window.__site;
  if (!root || SITE_DONE === root) return 0;
  SITE_DONE = root;
  const inRect = (x, z, pad) => { let g = -1e9; for (const B of bridges) { const dx = x - B.x, dz = z - B.z; if (Math.abs(dx) > 40 || Math.abs(dz) > 40) continue; const t = dx * B.ux + dz * B.uz, v = dx * B.vx + dz * B.vz; g = Math.max(g, Math.min(B.hl + pad - Math.abs(t), B.w / 2 + pad - Math.abs(v))); } return g; };
  const field = (x, z) => {                                                         // < 0: keep
    const q = channel(x, z), push = q.c && !q.out ? 0.45 * Math.min(1, Math.max(0, (ribbonR(q.c, q.j) - q.d) / 1.0)) : 0;   // as in vert()
    const d = T.at(x, z) - Math.min(T.at(x, z), q.v) + push;
    return Math.max(d - 0.05, inRect(x, z, 0.15));
  };
  let xmin = 1e9, xmax = -1e9, zmin = 1e9, zmax = -1e9;
  for (const b of HOLE_BB) { xmin = Math.min(xmin, b[0]); xmax = Math.max(xmax, b[1]); zmin = Math.min(zmin, b[2]); zmax = Math.max(zmax, b[3]); }
  const nearHole = (x0, x1, z0, z1) => HOLE_BB.some((b) => x1 >= b[0] && x0 <= b[1] && z1 >= b[2] && z0 <= b[3]);
  let changed = 0;
  root.updateMatrixWorld(true);
  const meshes = []; root.traverse((m) => { if (m.isMesh && !m.isInstancedMesh) meshes.push(m); });
  for (const m of meshes) {
    const name = (m.material && m.material.name) || '', drop = SITE_DROP.test(name), clip = !drop && SITE_CLIP.test(name);
    if (!drop && !clip) continue;
    const g = m.geometry; if (!g.boundingBox) g.computeBoundingBox();
    const bb = g.boundingBox.clone().applyMatrix4(m.matrixWorld);
    if (bb.max.x < xmin || bb.min.x > xmax || bb.max.z < zmin || bb.min.z > zmax) continue;
    const mw = m.matrixWorld, inv = mw.clone().invert(), pos = g.attributes.position, names = Object.keys(g.attributes);
    const A = names.map((k) => g.attributes[k]), extra = names.map(() => []);
    const idx = g.index ? g.index.array : null, n = idx ? idx.length / 3 : pos.count / 3, keep = [];
    let nv = pos.count, cut = 0;
    const W = new Float32Array(pos.count * 3), v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(mw); W[3 * i] = v.x; W[3 * i + 1] = v.y; W[3 * i + 2] = v.z; }
    // a new vertex = barycentric mix of the triangle's three (all attributes interpolated)
    const GC = ['getX', 'getY', 'getZ', 'getW'], gc = (at, i, e) => at[GC[e]](i);
    const mix = (a, b, c, wa, wb, wc) => { names.forEach((k, ai) => { const at = A[ai], s = at.itemSize; for (let e = 0; e < s; e++) extra[ai].push(gc(at, a, e) * wa + gc(at, b, e) * wb + gc(at, c, e) * wc); }); return nv++; };
    for (let t = 0; t < n; t++) {
      const a = idx ? idx[3 * t] : 3 * t, b = idx ? idx[3 * t + 1] : 3 * t + 1, c = idx ? idx[3 * t + 2] : 3 * t + 2;
      const xa = W[3 * a], za = W[3 * a + 2], xb = W[3 * b], zb = W[3 * b + 2], xc = W[3 * c], zc = W[3 * c + 2];
      const x0 = Math.min(xa, xb, xc), x1 = Math.max(xa, xb, xc), z0 = Math.min(za, zb, zc), z1 = Math.max(za, zb, zc);
      if (!nearHole(x0, x1, z0, z1)) { keep.push(a, b, c); continue; }
      if (drop) {
        const cx = (xa + xb + xc) / 3, cz = (za + zb + zc) / 3, q = channel(cx, cz, 9);
        if ((q.c && q.d < q.c.wh[q.j] + 4.5) || inRect(cx, cz, 1.0) > 0) { cut++; continue; }
        keep.push(a, b, c); continue;
      }
      // clip: subdivide into ~1 m pieces, then cut each piece along field = 0
      const L = Math.max(Math.hypot(xa - xb, za - zb), Math.hypot(xb - xc, zb - zc), Math.hypot(xc - xa, zc - za));
      const N = Math.min(24, Math.max(1, Math.ceil(L / 1.0)));
      const fa = field(xa, za), fb = field(xb, zb), fc = field(xc, zc);
      if (N === 1 && fa < 0 && fb < 0 && fc < 0) { keep.push(a, b, c); continue; }
      // sample field on the barycentric lattice
      const F = [], lat = [];
      let anyOut = false;
      for (let i = 0; i <= N; i++) for (let j = 0; j <= N - i; j++) {
        const wb = i / N, wc = j / N, wa = 1 - wb - wc, f = field(xa * wa + xb * wb + xc * wc, za * wa + zb * wb + zc * wc);
        F.push(f); lat.push([wa, wb, wc]); if (f >= 0) anyOut = true;
      }
      if (!anyOut) { keep.push(a, b, c); continue; }
      cut++;
      const L_ = (i, j) => i * (N + 1) - (i * (i - 1)) / 2 + j;          // lattice index
      const vid = new Map();
      const corner = (k) => { if (!vid.has(k)) { const [wa, wb, wc] = lat[k]; vid.set(k, wa === 1 ? a : wb === 1 ? b : wc === 1 ? c : mix(a, b, c, wa, wb, wc)); } return vid.get(k); };
      const edgeV = new Map();
      const cross = (k1, k2) => {
        const key = k1 < k2 ? k1 * 1e6 + k2 : k2 * 1e6 + k1;
        if (!edgeV.has(key)) { const s = F[k1] / (F[k1] - F[k2]), p = lat[k1], q = lat[k2]; edgeV.set(key, mix(a, b, c, p[0] + (q[0] - p[0]) * s, p[1] + (q[1] - p[1]) * s, p[2] + (q[2] - p[2]) * s)); }
        return edgeV.get(key);
      };
      const sub = (k0, k1, k2) => {                                       // clip one lattice triangle (keep f < 0)
        const ks = [k0, k1, k2], ins = ks.map((k) => F[k] < 0), ni = ins.filter(Boolean).length;
        if (ni === 0) return;
        if (ni === 3) { keep.push(corner(k0), corner(k1), corner(k2)); return; }
        const poly = [];
        for (let e = 0; e < 3; e++) { const p = ks[e], q = ks[(e + 1) % 3]; if (F[p] < 0) poly.push(corner(p)); if ((F[p] < 0) !== (F[q] < 0)) poly.push(cross(p, q)); }
        for (let e = 1; e < poly.length - 1; e++) keep.push(poly[0], poly[e], poly[e + 1]);
      };
      for (let i = 0; i < N; i++) for (let j = 0; j < N - i; j++) {
        sub(L_(i, j), L_(i + 1, j), L_(i, j + 1));
        if (j < N - i - 1) sub(L_(i + 1, j), L_(i + 1, j + 1), L_(i, j + 1));
      }
    }
    if (!cut) continue;
    changed += cut;
    if (nv > pos.count) names.forEach((k, ai) => {
      const at = A[ai], s = at.itemSize, arr = new Float32Array(nv * s);
      for (let i = 0; i < at.count; i++) for (let e = 0; e < s; e++) arr[i * s + e] = gc(at, i, e);
      arr.set(extra[ai], at.count * s);
      g.setAttribute(k, new THREE.BufferAttribute(arr, s, at.normalized));
    });
    g.setIndex(keep); g.computeBoundingSphere(); g.computeBoundingBox(); rebvh(g);
  }
  return changed;
}

// ------------------------------------------------------------------ helpers
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function hash2(x, z) { const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, z) {
  const i = Math.floor(x), j = Math.floor(z), a = x - i, b = z - j, u = a * a * (3 - 2 * a), w = b * b * (3 - 2 * b);
  return (hash2(i, j) * (1 - u) + hash2(i + 1, j) * u) * (1 - w) + (hash2(i, j + 1) * (1 - u) + hash2(i + 1, j + 1) * u) * w;
}
const ribbonR = (c, j) => c.wh[j] + 1.7;

// ------------------------------------------------------------------ geometry (built once, shared by the day/dusk/night variants)
let PACK = null;
function buildPack(ctx) {
  const t0 = performance.now();
  const { creeks, bridges } = data();
  const T0 = terrainSetup(ctx), siteCut = processSite(ctx, T0, bridges);
  // bridge deck end heights: sampled on the path/road just outside the carved rectangle, before the terrain is carved
  for (const B of bridges) {
    const S = (t) => { let y = -1e9; for (const v of [-B.w / 4, 0, B.w / 4]) y = Math.max(y, ctx.sampleGround(B.x + B.ux * t + B.vx * v, B.z + B.uz * t + B.vz * v)); return y; };
    if (B.yA === undefined) { B.yA = S(-B.hl - 0.7); B.yB = S(B.hl + 0.7); }
  }
  const T = terrainSetup(ctx);
  T.carve();
  const ground = (x, z) => Math.min(T.at(x, z), channel(x, z).v);
  const R = rng(77);

  // ---------------------------------------------------------------- 1. ground: refined copy of the carved terrain triangles
  const pos = [], col = [], bl = [], ivl = [], uv = [], ind = [], vmap = new Map(), WW = [0, 0, 0];
  function vert(x, z, hT) {
    const k = (Math.round(x * 32) + 40000) * 100000 + (Math.round(z * 32) + 40000);
    let id = vmap.get(k);
    if (id !== undefined) return id;
    const q = channel(x, z), y0 = Math.min(hT, q.v);
    let push = 0;
    if (q.c && !q.out) { const R0 = ribbonR(q.c, q.j); push = 0.45 * Math.min(1, Math.max(0, (R0 - q.d) / 1.0)); }
    id = pos.length / 3; pos.push(x, y0 - push, z); uv.push(x / 16, 1 - z / 16);
    groundColour(x, z, hT, y0, q);
    vmap.set(k, id); return id;
  }
  function groundColour(x, z, hT, y, q) {
    // leaf litter on the cut banks (depth below the old terrain) and, from area_creek's woodland mask, under the canopy
    // of the whole corridor (oak/bay litter with ivy carpets, redwood duff, eucalyptus bark); lawn stays lawn
    const dep = hT - y, ww = woodWeights(x, z, WW), wsum = ww[0] + ww[1] + ww[2];
    const wood = wsum * sstep(0.3, 0.7, wsum * 0.55 + 0.45 * vnoise(x * 0.45 + 3.1, z * 0.45 + 1.7));
    const b = Math.max(sstep(0.03, 0.4, dep), 0.96 * wood);
    let r = 1, g = 1, bb = 1, iv = 0, ds = 0, es = 0;
    if (b > 0) {
      const share = wsum > 0.05 ? [ww[0] / wsum, ww[1] / wsum, ww[2] / wsum] : [1, 0, 0];
      iv = share[0] * Math.max(sstep(0.42, 0.62, vnoise(x * 0.11 + 13, z * 0.11 + 5)), 0.8 * sstep(0.5, 0.75, vnoise(x * 0.35, z * 0.35)));
      let cr = 1, cg = 1, cb = 1; ds = share[1]; es = share[2];
      if (q.c && y < q.W + 0.15) { cr = 0.78; cg = 0.78; cb = 0.8; iv = 0; }            // wet cobble bed
      else if (q.c && y < q.W + 0.6) iv *= sstep(q.W + 0.15, q.W + 0.6, y);             // the ivy stops above the waterline
      r = 1 + (cr - 1) * b; g = 1 + (cg - 1) * b; bb = 1 + (cb - 1) * b;
    }
    col.push(r, g, bb); bl.push(b); ivl.push(ds, es, iv * b);
  }
  const NS = 4;
  for (const t of T.tris) {
    const A = [T.P[3 * t[0]], T.P[3 * t[0] + 1], T.P[3 * t[0] + 2]], B_ = [T.P[3 * t[1]], T.P[3 * t[1] + 1], T.P[3 * t[1] + 2]], C = [T.P[3 * t[2]], T.P[3 * t[2] + 1], T.P[3 * t[2] + 2]];
    const id = [];
    for (let i = 0; i <= NS; i++) { id.push([]); for (let j = 0; j <= NS - i; j++) {
      const a = i / NS, b = j / NS;
      id[i].push(vert(A[0] + (B_[0] - A[0]) * a + (C[0] - A[0]) * b, A[2] + (B_[2] - A[2]) * a + (C[2] - A[2]) * b, A[1] + (B_[1] - A[1]) * a + (C[1] - A[1]) * b));
    } }
    for (let i = 0; i < NS; i++) for (let j = 0; j < NS - i; j++) {
      ind.push(id[i][j], id[i + 1][j], id[i][j + 1]);
      if (j < NS - i - 1) ind.push(id[i + 1][j], id[i + 1][j + 1], id[i][j + 1]);
    }
  }
  // ---------------------------------------------------------------- 2. channel ribbon (bed and low banks at a finer section)
  const water = { pos: [], uv: [], ind: [] };
  for (const c of creeks) {
    const base = pos.length / 3, wbase = water.pos.length / 3;
    let COLS = 0;
    for (let j = 0; j < c.n; j++) {
      const wh = c.wh[j], R0 = ribbonR(c, j);
      const offs = [-R0, -(wh + 0.8), -(wh + 0.25), -0.55 * wh, 0, 0.55 * wh, wh + 0.25, wh + 0.8, R0];
      COLS = offs.length;
      for (const o of offs) {
        const x = c.x[j] + c.nx[j] * o, z = c.z[j] + c.nz[j] * o, hT = T.at(x, z);
        const y = Math.min(hT, Vst(c, j, Math.abs(o), o >= 0 ? 0 : 1));
        pos.push(x, y, z); uv.push(x / 16, 1 - z / 16);
        groundColour(x, z, hT, y, { c, W: c.W[j] });
      }
      const ww = wh + 0.4;
      for (const o of [-ww, 0, ww]) water.pos.push(c.x[j] + c.nx[j] * o, c.W[j] - 0.03, c.z[j] + c.nz[j] * o), water.uv.push(o / 3 + 0.5, j / 3);
    }
    for (let j = 0; j < c.n - 1; j++) for (let k = 0; k < COLS - 1; k++) {
      const a = base + j * COLS + k, b = a + 1, d = a + COLS, e = d + 1;
      ind.push(a, b, d, b, e, d);
    }
    for (let j = 0; j < c.n - 1; j++) for (let k = 0; k < 2; k++) {
      const a = wbase + j * 3 + k, b = a + 1, d = a + 3, e = d + 1;
      water.ind.push(a, b, d, b, e, d);
    }
  }
  const gGeo = new THREE.BufferGeometry();
  gGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  gGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  gGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  gGeo.setAttribute('blend', new THREE.Float32BufferAttribute(bl, 1)); gGeo.setAttribute('wdx', new THREE.Float32BufferAttribute(ivl, 3));
  gGeo.setIndex(ind); gGeo.computeVertexNormals(); gGeo.computeBoundingSphere();
  const wGeo = new THREE.BufferGeometry();
  wGeo.setAttribute('position', new THREE.Float32BufferAttribute(water.pos, 3));
  wGeo.setAttribute('uv', new THREE.Float32BufferAttribute(water.uv, 2));
  wGeo.setIndex(water.ind); wGeo.computeVertexNormals(); wGeo.computeBoundingSphere();

  // ---------------------------------------------------------------- 3. check dams, falls, culvert headwalls, rock walls
  const bt = new Batcher();
  const foam = { pos: [], uv: [], ind: [] };
  const frameAt = (c, j) => ({ x: c.x[j], z: c.z[j], tx: c.nz[j], tz: -c.nx[j], nx: c.nx[j], nz: c.nz[j], ry: Math.atan2(c.nz[j], -c.nx[j]) });
  for (const c of creeks) {
    for (const jd of c.dams) {
      const j = Math.min(c.n - 4, Math.max(3, jd)), Wt = c.W[j - 3], Wb = c.W[j + 3], drop = Wt - Wb;
      if (drop < 0.25) continue;
      const f = frameAt(c, j), wh = c.wh[j], big = drop > 0.9, half = wh + (big ? 1.4 : 0.45);
      // sill across the channel (rubble masonry), its downstream face at the station
      const h = drop + 0.5, y0 = Wb - 0.45;
      bt.add('rubble', new THREE.BoxGeometry(half * 2, h, big ? 1.0 : 0.6), M(f.x - f.tx * 0.3, y0 + h / 2, f.z - f.tz * 0.3, f.ry), { uvScale: 0.5 });
      // white water from the lip to the pool
      const fb = foam.pos.length / 3, fw = wh * 0.85, x1 = f.x + f.tx * (0.15 + drop * 0.5), z1 = f.z + f.tz * (0.15 + drop * 0.5);
      for (const [x, y, z] of [[f.x, Wt + 0.02, f.z], [x1, Wb + 0.02, z1]]) for (const s of [-1, 1]) foam.pos.push(x + f.nx * fw * s, y, z + f.nz * fw * s);
      foam.uv.push(0, 0, 1, 0, 0, 1, 1, 1); foam.ind.push(fb, fb + 2, fb + 1, fb + 1, fb + 2, fb + 3);
    }
    // culvert headwalls where the creek leaves / enters a culvert
    const ends = c.id === 'south' ? [0, c.n - 1] : c.id === 'north' ? [0, c.n - 1] : [0];
    for (const j of ends) {
      const f = frameAt(c, j), wh = c.wh[j], half = wh + 3.2, dir = j === 0 ? -1 : 1;
      const wx = f.x + f.tx * dir * 0.35, wz = f.z + f.tz * dir * 0.35;
      let top = -1e9; for (const s of [-1, -0.5, 0, 0.5, 1]) top = Math.max(top, T.at(wx + f.nx * half * s, wz + f.nz * half * s));
      const yb = c.W[j] - 0.6, H = top + 0.25 - yb, oh = 1.55, ow = wh * 2 + 0.5;
      const wall = (w, h, ox, oy) => bt.add('rubble', new THREE.BoxGeometry(w, h, 0.7), M(wx + f.nx * ox, oy, wz + f.nz * ox, f.ry), { uvScale: 0.5 });
      wall(half - ow / 2, H, (half + ow / 2) / 2, yb + H / 2); wall(half - ow / 2, H, -(half + ow / 2) / 2, yb + H / 2);
      if (H > oh + 0.3) wall(ow, H - oh - 0.3, 0, yb + 0.3 + oh + (H - oh - 0.3) / 2);
      bt.add('conc', new THREE.BoxGeometry(half * 2 + 0.2, 0.18, 0.85), M(wx, yb + H + 0.09, wz, f.ry), { uvScale: 0.5 });   // cap
      bt.add('dark', new THREE.BoxGeometry(ow, oh, 0.6), M(wx + f.tx * dir * 0.4, yb + 0.3 + oh / 2, wz + f.tz * dir * 0.4, f.ry));
    }
    // rubble retaining walls where the lidar banks are near vertical (rock-walled reaches, e.g. above the Sather falls)
    for (let side = 0; side < 2; side++) {
      let run = [];
      const flush = () => {
        if (run.length >= 4) {
          const wp = [], wi = [], wuv = [];
          for (const j of run) {
            const s = side ? -1 : 1, d = c.wh[j] + 0.12, hh = Math.min(2.6, c.pr[(j * 2 + side) * NO + 1] / 20 + 0.1);
            const x = c.x[j] + c.nx[j] * d * s, z = c.z[j] + c.nz[j] * d * s, yb = c.W[j] - 0.3, yt = Math.min(c.W[j] + hh, T.at(x, z) + 0.1);
            wp.push(x, yb, z, x + c.nx[j] * s * 0.25, yt, z + c.nz[j] * s * 0.25); wuv.push(j * 0.5, yb * 0.5, j * 0.5, yt * 0.5);
          }
          for (let k = 0; k < run.length - 1; k++) { const a = 2 * k; wi.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
          const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(wuv, 2)); g.setIndex(wi);
          bt.add('rubbleWall', g, null, { uv: false });
        }
        run = [];
      };
      for (let j = 0; j < c.n; j++) {
        const steep = (c.pr[(j * 2 + side) * NO + 1] / 20) - 0.04 > 1.35 * (OFFS[1] - c.wh[j]);
        if (steep && !c.cov[j]) run.push(j); else flush();
      }
      flush();
    }
  }
  const fGeo = new THREE.BufferGeometry();
  fGeo.setAttribute('position', new THREE.Float32BufferAttribute(foam.pos, 3)); fGeo.setAttribute('uv', new THREE.Float32BufferAttribute(foam.uv, 2)); fGeo.setIndex(foam.ind); fGeo.computeVertexNormals();

  // ---------------------------------------------------------------- 4. bridges
  const inBridge = (x, z, pad = 0.6) => bridges.some((B) => { const dx = x - B.x, dz = z - B.z, t = dx * B.ux + dz * B.uz, v = dx * B.vx + dz * B.vz; return Math.abs(t) < B.hl + pad && Math.abs(v) < B.w / 2 + pad; });
  const balMats = [], urnMats = [], plaques = [];
  for (const B of bridges) buildBridge(B, bt, ground, balMats, urnMats, plaques);

  // ---------------------------------------------------------------- 5. rocks, shrubs and ferns
  const rockGeos = [0, 1, 2].map((s) => {
    const r = rng(100 + s), g = new THREE.IcosahedronGeometry(1, 0), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const k = 0.72 + r() * 0.4; p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.62, p.getZ(i) * k); }
    const m = mergeVertices(g); m.computeVertexNormals(); return m;
  });
  const rockM = [[], [], []], shrubM = [[], []], fernM = [];
  const m4 = (x, y, z, ry, sx, sy, sz) => M(x, y, z, ry, sx, sy, sz);
  for (const c of creeks) {
    for (let j = 1; j < c.n - 1; j += 2) for (let side = 0; side < 2; side++) {
      const s = side ? -1 : 1;
      if (R() < 0.6) {
        const d = c.wh[j] * (0.75 + R() * 0.45) + 0.1, x = c.x[j] + c.nx[j] * d * s, z = c.z[j] + c.nz[j] * d * s;
        if (!inBridge(x, z, 0.2)) { const sc = 0.16 + R() * 0.32; rockM[(R() * 3) | 0].push(m4(x, ground(x, z) - sc * 0.15, z, R() * 6.28, sc * (1 + R() * 0.5), sc, sc)); }
      }
      if (c.pr[(j * 2 + side) * NO] / 20 > 0.75 && R() < 0.7) {                        // riprap on steep low banks
        const d = c.wh[j] + 0.4 + R() * 1.0, x = c.x[j] + c.nx[j] * d * s, z = c.z[j] + c.nz[j] * d * s;
        if (!inBridge(x, z, 0.2)) { const sc = 0.32 + R() * 0.35; rockM[(R() * 3) | 0].push(m4(x, ground(x, z) - sc * 0.2, z, R() * 6.28, sc * 1.3, sc, sc * 1.1)); }
      }
    }
    for (let j = 2; j < c.n - 2; j += 3) for (let side = 0; side < 2; side++) {
      const s = side ? -1 : 1;
      if (R() < 0.45) {                                                                  // ferns near the water
        const d = c.wh[j] + 0.35 + R() * 1.6, x = c.x[j] + c.nx[j] * d * s, z = c.z[j] + c.nz[j] * d * s;
        if (!inBridge(x, z)) { const sc = 0.7 + R() * 0.55; fernM.push(m4(x, ground(x, z) - 0.05, z, R() * 6.28, sc, sc * (0.8 + R() * 0.3), sc)); }
      }
      if (j % 6 === 2 && R() < 0.5) {                                                   // shrubs on the banks (bay, snowberry, blackberry, ivy mounds)
        const d = c.wh[j] + 1.4 + R() * 5.0, x = c.x[j] + c.nx[j] * d * s, z = c.z[j] + c.nz[j] * d * s;
        if (!inBridge(x, z, 1.2) && T.at(x, z) - ground(x, z) > -0.5) {
          const w = 0.7 + R() * 0.9; shrubM[R() < 0.6 ? 0 : 1].push(m4(x, ground(x, z) - 0.15, z, R() * 6.28, w * (0.9 + R() * 0.4), w * (0.55 + R() * 0.35), w));
        }
      }
    }
  }
  // the woodland understorey of the banks, under the corridor canopy (area_creek's mask; not on or by a walk): bay, toyon
  // and snowberry mounds and sword ferns, much denser than the scattered shrubs above (refs StrawberryCreek3/5/8/12)
  const WW2 = [0, 0, 0];
  for (const c of creeks) for (let j = 1; j < c.n - 1; j += 2) for (let side = 0; side < 2; side++) {
    const s = side ? -1 : 1, d = c.wh[j] + 1.1 + R() * 8.8, x = c.x[j] + c.nx[j] * d * s, z = c.z[j] + c.nz[j] * d * s, u = R(), sz = R();
    const ww = woodWeights(x, z, WW2), w = ww[0] + ww[1] + ww[2];
    if (w < 0.5 || walkAt(x, z) || inBridge(x, z, 1.5) || ww[2] > 0.5 * w && u > 0.15) continue;   // the eucalyptus floor stays mostly bare
    if (u < 0.24) {
      const wd = 0.42 + sz * 0.55; shrubM[R() < 0.65 ? 0 : 1].push(m4(x, ground(x, z) - 0.15, z, R() * 6.28, wd * (0.9 + R() * 0.3), wd * (0.6 + R() * 0.35), wd));
    } else if (u < 0.62) {
      const sc = 0.7 + sz * 0.6; fernM.push(m4(x, ground(x, z) - 0.05, z, R() * 6.28, sc, sc * (0.8 + R() * 0.3), sc));
    }
  }
  const shrubGeo = (() => {
    const g = new THREE.IcosahedronGeometry(1, 1); g.deleteAttribute('uv'); g.deleteAttribute('normal');
    const m = mergeVertices(g), p = m.attributes.position, uvs = [];
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.6 + 0.65 * vnoise(x * 3.1 + 5, z * 3.1 + y * 2.3);
      p.setXYZ(i, x * k, Math.max(-0.25, y) * k + 0.25, z * k); uvs.push(Math.atan2(z, x) / Math.PI * 1.5, y * 1.2);
    }
    m.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); m.computeVertexNormals(); return m;
  })();
  const fernGeo = (() => { const parts = []; for (let k = 0; k < 3; k++) { const p = new THREE.PlaneGeometry(1.2, 0.9); p.translate(0, 0.45, 0); p.rotateX(-0.25); p.rotateY(k * Math.PI / 3); parts.push(p); } return mergeGeometries(parts); })();

  PACK = { gGeo, wGeo, fGeo, bt, balMats, urnMats, plaques, rockGeos, rockM, shrubGeo, shrubM, fernGeo, fernM, holeTris: T.tris.length, cut: T.cut, siteCut, ms: performance.now() - t0 };
  return PACK;
}

// ------------------------------------------------------------------ bridges
// local frame: t along the bridge axis (u), v across (left), deck height yd(t) between the sampled path ends
function buildBridge(B, bt, ground, balMats, urnMats, plaques) {
  const P = (t, v) => [B.x + B.ux * t + B.vx * v, B.z + B.uz * t + B.vz * v];
  const W2 = B.w / 2, hl = B.hl, st = 0.5, NT = Math.round(2 * hl / st);
  const ts = [], yd = [];
  let yA = B.yA, yB = B.yB;
  if (!(yA > -1e8)) yA = ground(...P(-hl, 0)) + 0.05; if (!(yB > -1e8)) yB = ground(...P(hl, 0)) + 0.05;
  const gmax = (t) => Math.max(ground(...P(t, -W2)), ground(...P(t, 0)), ground(...P(t, W2)));
  const gmin = (t) => Math.min(ground(...P(t, -W2)), ground(...P(t, 0)), ground(...P(t, W2)));
  for (let k = 0; k <= NT; k++) { const t = -hl + k * st, a = k / NT; ts.push(t); yd.push(Math.max(yA + (yB - yA) * a, gmax(t) + 0.04)); }
  for (let pass = 0; pass < 3; pass++) for (let k = 1; k < NT; k++) yd[k] = Math.max(yd[k], (yd[k - 1] + yd[k + 1]) / 2 - 0.02);
  if (B.type === 'arch1910') {                          // level over the arch, then a flight of steps up to the pylon end (LHP vignette)
    const up = yB > yA, lo = up ? yA : yB, hi = up ? yB : yA;
    for (let k = 0; k <= NT; k++) { const a = up ? k / NT : 1 - k / NT; yd[k] = Math.max(lo + (hi - lo) * Math.max(0, (a - 0.4) / 0.6), lo); }
  }
  const Y = (t) => { const f = Math.min(NT - 1e-6, Math.max(0, (t + hl) / st)), k = Math.floor(f), a = f - k; return yd[k] * (1 - a) + yd[Math.min(NT, k + 1)] * a; };
  // span = where the ground is clearly below the deck
  let t0 = 1e9, t1 = -1e9;
  for (const t of ts) if (Y(t) - gmin(t) > 0.55) { t0 = Math.min(t0, t); t1 = Math.max(t1, t); }
  if (t0 > t1) { t0 = -1; t1 = 1; }
  const yLow = Math.min(...ts.map(gmin)) - 0.6;
  const ry = Math.atan2(B.ux, B.uz);                    // box local z along u
  const post = (key, t, v, y0, y1, s = 0.12) => { const [x, z] = P(t, v); bt.add(key, new THREE.BoxGeometry(s, y1 - y0, s), M(x, (y0 + y1) / 2, z, ry), { uvScale: 0.5 }); };
  const beam = (key, a, b, sw, sh) => {
    const pa = new THREE.Vector3(...a), pb = new THREE.Vector3(...b), L = pa.distanceTo(pb); if (L < 1e-3) return;
    const g = new THREE.BoxGeometry(sw, sh, L), m = new THREE.Matrix4().lookAt(pb, pa, Math.abs(pb.y - pa.y) > 0.98 * L ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0));
    m.setPosition(pa.clone().add(pb).multiplyScalar(0.5)); bt.add(key, g, m, { uvScale: 0.5 });
  };
  const P3 = (t, v, dy) => { const [x, z] = P(t, v); return [x, Y(t) + dy, z]; };
  // prism following the deck: v0..v1 across, bottom/top given as functions of t
  const follow = (key, ta, tb, v0, v1, bot, top, uvScale = 0.5) => {
    const n = Math.max(1, Math.ceil((tb - ta) / st)), p = [], idx = [];
    for (let k = 0; k <= n; k++) {
      const t = ta + (tb - ta) * k / n, [xa, za] = P(t, v0), [xb, zb] = P(t, v1), yb = bot(t), yt = top(t);
      p.push(xa, yb, za, xb, yb, zb, xb, yt, zb, xa, yt, za);
    }
    for (let k = 0; k < n; k++) { const a = 4 * k, b = a + 4; for (let e = 0; e < 4; e++) { const e1 = (e + 1) % 4; idx.push(a + e, b + e, a + e1, a + e1, b + e, b + e1); } }
    const L = 4 * n; idx.push(0, 1, 2, 0, 2, 3, L, L + 2, L + 1, L, L + 3, L + 2);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx);
    bt.add(key, g, null, { uvScale });
  };
  const deckY = (dy) => (t) => Y(t) + dy;
  // side elevation body with an opening over the creek, extruded across the deck width
  const body = (key, ta, tb, w, deckT, kind) => {
    const c = B.c, tc = (c.x[B.i] - B.x) * B.ux + (c.z[B.i] - B.z) * B.uz;      // where the creek passes under
    const hw = kind === 'rect' ? (t1 - t0) / 2 - 0.4 : Math.min((t1 - t0) / 2 - 0.4, c.wh[B.i] + (B.w > 10 ? 1.6 : 1.1));
    const o0 = Math.max(t0 + 0.2, tc - hw), o1 = Math.min(t1 - 0.2, tc + hw), ys = B.W + 0.35, sh = new THREE.Shape();
    const mid = (o0 + o1) / 2, half = (o1 - o0) / 2;
    const yc = Math.min(Y(mid) - deckT - 0.3, ys + half);
    sh.moveTo(ta, yLow); sh.lineTo(o0, yLow); sh.lineTo(o0, ys);
    if (kind === 'rect' || yc - ys < 0.5) { sh.lineTo(o0, yc); sh.lineTo(o1, yc); }
    else {
      const rise = yc - ys, r = (half * half + rise * rise) / (2 * rise), cy = yc - r, a0 = Math.atan2(ys - cy, -half);
      for (let k = 0; k <= 16; k++) { const a = a0 + (Math.PI - 2 * (Math.PI - a0) + 0) * 0, ang = a0 - (a0 - (Math.PI - a0)) * k / 16; sh.lineTo(mid + r * Math.cos(ang), cy + r * Math.sin(ang)); }
    }
    sh.lineTo(o1, ys); sh.lineTo(o1, yLow); sh.lineTo(tb, yLow);
    for (let k = 0; k <= 24; k++) { const t = tb - (tb - ta) * k / 24; sh.lineTo(t, Y(t) - deckT); }
    const g = new THREE.ExtrudeGeometry(sh, { depth: w, bevelEnabled: false, curveSegments: 4 });
    g.translate(0, 0, -w / 2);
    const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(B.ux, 0, B.uz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(B.vx, 0, B.vz)).setPosition(B.x, 0, B.z);
    bt.add(key, g, m, { uvScale: 0.5 });
  };
  const abut = (t) => { const [x, z] = P(t, 0), yt = Y(t) - 0.12, yb = gmin(t) - 0.7; bt.add('conc', new THREE.BoxGeometry(B.w + 0.5, yt - yb, 0.7), M(x, (yt + yb) / 2, z, ry), { uvScale: 0.5 }); };
  // balustrade (Sather, Howard): plinth, low-poly balusters, rail, pedestals
  const balustrade = (ta, tb, v, key = 'lime') => {
    follow(key, ta, tb, v - 0.2, v + 0.2, deckY(0), deckY(0.2));
    follow(key, ta, tb, v - 0.2, v + 0.2, deckY(0.86), deckY(1.0));
    const nP = Math.max(1, Math.round((tb - ta) / 3.4));
    for (let k = 0; k <= nP; k++) {
      const t = ta + (tb - ta) * k / nP, [x, z] = P(t, v), y = Y(t);
      bt.add(key, new THREE.BoxGeometry(0.55, 1.08, 0.55), M(x, y + 0.54, z, ry), { uvScale: 0.5 });
      bt.add(key, new THREE.BoxGeometry(0.68, 0.1, 0.68), M(x, y + 1.13, z, ry), { uvScale: 0.5 });
      if (k < nP) {
        const tn = ta + (tb - ta) * (k + 1) / nP, nb = Math.floor((tn - t - 0.55) / 0.3);
        for (let q = 0; q < nb; q++) { const tt = t + 0.275 + 0.15 + (tn - t - 0.55) * (q + 0.5) / nb - 0.15, [bx, bz] = P(tt, v); balMats.push(M(bx, Y(tt) + 0.2, bz, ry)); }
      }
    }
  };
  // ---- by type
  const tp = B.type;
  if (tp === 'timber' || tp === 'concrete') {
    const da = t0 - 0.5, db = t1 + 0.5, wood = tp === 'timber';
    follow(wood ? 'wood' : 'conc', da, db, -W2, W2, deckY(wood ? -0.1 : -0.35), deckY(0), wood ? 0.8 : 0.5);
    if (wood) for (const v of [-W2 + 0.3, W2 - 0.3]) follow('woodDark', da, db, v - 0.1, v + 0.1, deckY(-0.45), deckY(-0.1));
    abut(da + 0.3); abut(db - 0.3);
    // pads (decomposed granite / concrete walk) out to the path ends
    const padBot = (t) => Math.min(Y(t) - 0.3, gmin(t) - 0.15);                      // pads reach down to the bank (no thin edge in the air)
    follow(wood ? 'dg' : 'walk', -hl, da, -W2, W2, padBot, deckY(0)); follow(wood ? 'dg' : 'walk', db, hl, -W2, W2, padBot, deckY(0));
    const nb = Math.max(2, Math.ceil((db - da) / (wood ? 1.9 : 1.6)));
    for (const s of [-1, 1]) {
      const v = s * (W2 + (wood ? 0.06 : -0.1));
      for (let k = 0; k <= nb; k++) { const t = da + (db - da) * k / nb; post(wood ? 'woodDark' : 'steel', t, v, Y(t) - (wood ? 0.4 : 0.0), Y(t) + 1.07, wood ? 0.12 : 0.06); }
      if (wood) {
        beam('wood', P3(da, v, 1.07), P3(db, v, 1.07), 0.14, 0.09);
        beam('wood', P3(da, v, 0.15), P3(db, v, 0.15), 0.08, 0.12);
        for (let k = 0; k < nb; k++) {                                                  // X-braced bays (natural-area standard, LHP 2003 photo)
          const ta = da + (db - da) * k / nb, tb2 = da + (db - da) * (k + 1) / nb;
          beam('wood', P3(ta, v, 0.2), P3(tb2, v, 1.02), 0.06, 0.06); beam('wood', P3(ta, v, 1.02), P3(tb2, v, 0.2), 0.06, 0.06);
        }
      } else {
        follow('conc', da, db, s * W2 - 0.12, s * W2 + 0.12, deckY(-0.35), deckY(0.15));
        beam('steel', P3(da, v, 1.07), P3(db, v, 1.07), 0.05, 0.05); beam('steel', P3(da, v, 0.55), P3(db, v, 0.55), 0.035, 0.035);
      }
    }
  } else if (tp === 'timberRoad') {
    follow('asphalt', -hl, hl, -W2, W2, deckY(-0.12), deckY(0.0));
    follow('wood', t0 - 0.5, t1 + 0.5, -W2, W2, deckY(-0.55), deckY(-0.12), 0.8);
    abut(t0 - 0.2); abut(t1 + 0.2);
    if (B.walk) follow('wood', -hl, hl, B.walk.v0, B.walk.v1, deckY(0), deckY(0.16), 0.8);
    for (const s of [-1, 1]) {
      const v = s * (W2 - 0.12);
      follow('woodDark', -hl + 0.5, hl - 0.5, v - 0.12, v + 0.12, deckY(0), deckY(0.25));
      const nb = Math.ceil((2 * hl - 1) / 2.2);
      for (let k = 0; k <= nb; k++) { const t = -hl + 0.5 + (2 * hl - 1) * k / nb; post('woodDark', t, v, Y(t), Y(t) + 1.1, 0.2); }
      beam('wood', P3(-hl + 0.5, v, 1.05), P3(hl - 0.5, v, 1.05), 0.16, 0.2); beam('wood', P3(-hl + 0.5, v, 0.55), P3(hl - 0.5, v, 0.55), 0.12, 0.18);
    }
  } else if (tp === 'roadConc') {
    body('conc', -hl, hl, B.w, 0.25, 'rect');
    follow('asphalt', -hl, hl, -W2 + 0.3, W2 - 0.3, deckY(-0.25), deckY(0.0));
    for (const s of [-1, 1]) {
      const v = s * (W2 - 0.15);
      follow('conc', -hl, hl, v - 0.15, v + 0.15, deckY(-0.25), deckY(0.82));
      follow('conc', -hl, hl, v - 0.2, v + 0.2, deckY(0.82), deckY(0.92));
      for (const t of [-hl, hl]) post('conc', t, v, Y(t), Y(t) + 1.15, 0.5);
    }
  } else if (tp === 'howard1908') {
    body('conc', -hl, hl, B.w, 0.3, 'arch');
    follow('asphalt', -hl, hl, -W2 + 0.3, W2 - 0.3, deckY(-0.3), deckY(0.0));
    if (B.walk) follow('conc', -hl, hl, B.walk.v0, B.walk.v1, deckY(0), deckY(0.15));
    for (const s of [-1, 1]) balustrade(-hl + 0.3, hl - 0.3, s * (W2 - 0.22));
  } else if (tp === 'sather') {
    // Sather Bridge (J. G. Howard, 1910): concrete, neoclassical balustrades, the gate stands at its south end
    body('conc', -hl, hl, B.w, 0.4, 'arch');
    follow('sather', -hl, hl, -W2 + 0.4, W2 - 0.4, deckY(-0.4), deckY(0.0), 0.125);
    const gateEnd = B.z + B.uz * hl > B.z - B.uz * hl ? 1 : -1, tg = gateEnd * (hl - 0.25), tn = -gateEnd * hl;
    for (const s of [-1, 1]) {
      balustrade(Math.min(tg, tn), Math.max(tg, tn), s * (W2 - 0.25));
      const [x, z] = P(tn, s * (W2 - 0.25)); urnMats.push(M(x, Y(tn) + 1.18, z, 0));
    }
  } else if (tp === 'arch1910' || tp === 'c1923') {
    const is10 = tp === 'arch1910', key = is10 ? 'cream' : 'conc';
    body(key, -hl, hl, B.w, 0.35, 'arch');
    if (!is10) follow('brick', -hl, hl, -W2 + 0.3, W2 - 0.3, deckY(-0.35), deckY(0.0), 0.8);
    else {
      const up = B.yB > B.yA ? 1 : -1, lo = Math.min(Y(-hl), Y(hl)), hi = Math.max(Y(-hl), Y(hl)), N = Math.max(1, Math.round((hi - lo) / 0.16)), L = 0.6 * 2 * hl / N;
      const tl0 = -up * hl, tl1 = -up * hl + up * 0.4 * 2 * hl;                 // level part
      follow('cream', Math.min(tl0, tl1), Math.max(tl0, tl1), -W2 + 0.3, W2 - 0.3, deckY(-0.35), () => lo, 0.5);
      for (let k = 0; k < N; k++) {
        const ta = tl1 + up * k * L, tm = ta + up * L / 2, top = lo + (k + 1) * (hi - lo) / N, bot = Y(ta) - 0.35, [x, z] = P(tm, 0);
        bt.add('cream', new THREE.BoxGeometry(B.w - 0.6, top - bot, L + 0.02), M(x, (top + bot) / 2, z, ry), { uvScale: 0.5 });
      }
    }
    // solid parapets; the 1910 bridge steps its parapet with the rising walk (LHP vignette)
    const step = (t) => is10 ? Math.ceil((Y(t) + 0.95) / 0.3) * 0.3 : Y(t) + 0.95;
    for (const s of [-1, 1]) {
      const v = s * (W2 - 0.15);
      follow(key, -hl, hl, v - 0.15, v + 0.15, deckY(-0.35), step);
      follow(key, -hl, hl, v - 0.21, v + 0.21, step, (t) => step(t) + 0.08);
      if (!is10) for (const t of [-hl, hl]) { post(key, t, v, Y(t), Y(t) + 1.25, 0.55); post(key, t, v, Y(t) + 1.25, Y(t) + 1.35, 0.68); }
    }
    if (is10) {                                                                          // pylons at the upper (north-west) end
      const tu = (B.yB > B.yA ? 1 : -1) * (hl - 0.5);
      for (const s of [-1, 1]) {
        const [x, z] = P(tu, s * (W2 + 0.35)), y = Y(tu);
        bt.add('cream', new THREE.BoxGeometry(1.2, 0.45, 1.2), M(x, y + 0.22, z, ry), { uvScale: 0.5 });
        bt.add('cream', new THREE.BoxGeometry(0.95, 3.0, 0.95), M(x, y + 1.95, z, ry), { uvScale: 0.5 });
        bt.add('cream', new THREE.BoxGeometry(1.2, 0.3, 1.2), M(x, y + 3.6, z, ry), { uvScale: 0.5 });
        const [nx_, nz_] = P(tu, s * (W2 + 0.35 + 0.46));
        bt.add('creamDark', new THREE.BoxGeometry(0.5, 1.3, 0.06), M(nx_, y + 1.55, nz_, ry + Math.PI / 2));   // niche, round-headed (1918 photo)
        bt.add('creamDark', new THREE.CylinderGeometry(0.25, 0.25, 0.06, 12, 1, false, Math.PI / 2, Math.PI).rotateX(Math.PI / 2), M(nx_, y + 2.2, nz_, ry + Math.PI / 2));
      }
    } else {
      const [x, z] = P(0, W2 - 0.31);
      plaques.push({ x, y: Y(0) + 0.55, z, ry: Math.atan2(-B.vx, -B.vz) });
    }
  }
}

// ------------------------------------------------------------------ old trees standing in the water or on the decks
export function clearTrees(treesRoot) {
  const { bridges } = data();
  const dead = (x, z) => {
    const q = channel(x, z, 4); if (q.c && q.d < q.c.wh[q.j] + 1.0 && !q.out) return true;
    return bridges.some((B) => { const dx = x - B.x, dz = z - B.z, t = dx * B.ux + dz * B.uz, v = dx * B.vx + dz * B.vz; return Math.abs(t) < B.hl + 0.3 && Math.abs(v) < B.w / 2 + 0.3; });
  };
  const meshes = []; treesRoot.traverse((m) => { if (m.isMesh && !m.isInstancedMesh && m.geometry.index && /foliage|bark|trunk/.test((m.material && m.material.name) || '')) meshes.push(m); });
  const v = new THREE.Vector3(), trunks = [], data_ = [];
  for (const m of meshes) {
    m.updateMatrixWorld(true);
    const pos = m.geometry.attributes.position, idx = m.geometry.index.array, n = idx.length / 3, Wp = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld); Wp[3 * i] = v.x; Wp[3 * i + 1] = v.y; Wp[3 * i + 2] = v.z; }
    const cx = new Float32Array(n), cz = new Float32Array(n);
    for (let t = 0; t < n; t++) { const a = idx[3 * t], b = idx[3 * t + 1], c = idx[3 * t + 2]; cx[t] = (Wp[3 * a] + Wp[3 * b] + Wp[3 * c]) / 3; cz[t] = (Wp[3 * a + 2] + Wp[3 * b + 2] + Wp[3 * c + 2]) / 3; }
    data_.push({ m, idx, n, cx, cz });
    if (/bark|trunk/.test(m.material.name)) {
      const parent = new Int32Array(pos.count); for (let i = 0; i < parent.length; i++) parent[i] = i;
      const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
      for (let t = 0; t < n; t++) { const a = find(idx[3 * t]); parent[find(idx[3 * t + 1])] = a; parent[find(idx[3 * t + 2])] = a; }
      const acc = new Map();
      for (let t = 0; t < n; t++) { const r = find(idx[3 * t]); const s = acc.get(r) || [0, 0, 0, 1e9, 0, 0]; const y = Wp[3 * idx[3 * t] + 1]; s[0] += cx[t]; s[1] += cz[t]; s[2]++; if (y < s[3]) { s[3] = y; s[4] = cx[t]; s[5] = cz[t]; } acc.set(r, s); }
      for (const s of acc.values()) if (s[2] >= 6) trunks.push([s[0] / s[2], s[1] / s[2], s[4], s[5]]);
    }
  }
  const cell = 6, hash = new Map(), key = (i, j) => i * 100003 + j;
  trunks.forEach((t, k) => { const kk = key(Math.floor(t[0] / cell), Math.floor(t[1] / cell)); if (!hash.has(kk)) hash.set(kk, []); hash.get(kk).push(k); });
  const kill = trunks.map((t) => dead(t[2], t[3]));
  if (!kill.some(Boolean)) return 0;
  const owner = (x, z) => {
    let best = -1, bd = 12 * 12; const i0 = Math.floor(x / cell), j0 = Math.floor(z / cell);
    for (let i = i0 - 2; i <= i0 + 2; i++) for (let j = j0 - 2; j <= j0 + 2; j++) for (const k of hash.get(key(i, j)) || []) { const d = (trunks[k][0] - x) ** 2 + (trunks[k][1] - z) ** 2; if (d < bd) { bd = d; best = k; } }
    return best;
  };
  let removed = 0;
  for (const { m, idx, n, cx, cz } of data_) {
    const keep = []; let changed = false;
    for (let t = 0; t < n; t++) { const o = owner(cx[t], cz[t]); if (o >= 0 && kill[o]) { removed++; changed = true; continue; } keep.push(idx[3 * t], idx[3 * t + 1], idx[3 * t + 2]); }
    if (changed) { m.geometry.setIndex(keep); if (m.geometry.boundsTree) m.geometry.boundsTree = undefined; }
  }
  return removed;
}

// ------------------------------------------------------------------ materials and assembly
export async function build(THREE_, ctx) {
  const t0 = performance.now();
  const T = ctx.time || 'day', NIGHT = T === 'night', DARK = NIGHT || T === 'dusk';
  const pack = PACK || buildPack(ctx);
  const root = new THREE.Group(); root.name = 'creek_opus';
  const env = NIGHT ? envNight() : envGradient();
  const tp = (name, rep = 1, opts = {}) => {
    const t = ctx.texPair(name), m = new THREE.MeshStandardMaterial({ map: t.albedo, normalMap: t.normal, roughness: 0.9, side: THREE.DoubleSide, ...opts });
    return m;
  };
  const std = (o) => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, ...o });
  const rub = rubbleTex();
  const mats = {
    wood: std({ color: 0xa99d8b, roughness: 0.92, normalMap: ctx.texPair('wood_cedar').normal }),            // weathered silver-tan timber (LHP 2003 photo);
    woodDark: std({ color: 0x847a6d, roughness: 0.92, normalMap: ctx.texPair('wood_cedar').normal }),        // the cedar albedo is too orange for it
    conc: tp('light_concrete', 1, { color: 0xf4f0ea }), walk: tp('path_light'),
    cream: std({ color: 0xe9dfca, roughness: 0.88, normalMap: ctx.texPair('light_concrete').normal }), creamDark: std({ color: 0x6c645a, roughness: 1 }),
    lime: tp('warm_limestone', 1, { color: 0xf1ece2 }), asphalt: tp('asphalt'), brick: tp('red_brick'),
    dg: tp('path_light', 1, { color: 0xe0c99c }), steel: std({ color: 0x1d2420, roughness: 0.45, metalness: 0.6, envMap: env }),
    rubble: std({ map: rub, roughness: 0.95 }), rubbleWall: std({ map: rub, roughness: 0.95 }), dark: new THREE.MeshBasicMaterial({ color: 0x050605 }),
    sather: std({ map: satherDeckTex(), roughness: 0.85 }),
  };
  const bgrp = new THREE.Group(); bgrp.name = 'creek_bridges';
  const tris = { bridges: pack.bt.build(mats, bgrp) };
  root.add(bgrp);
  // ground: the terrain's own material (same grass, UVs, shading) + leaf litter on the cut banks
  let terrMat = null; (ctx.terrain || window.__terrain).traverse((m) => { if (!terrMat && m.isMesh) terrMat = m.material; });
  const gm = terrMat.clone(); gm.vertexColors = true;
  // the litters are area_creek's (same textures and scale, 1 tile = 4 m, as its woodland floor beside the ravine)
  const dtex = { dirtMap: leafLitterTex(), duffMap: duffTex(), eucMap: eucLitterTex(), ivyMap: ivyTex() };
  gm.onBeforeCompile = (sh) => {
    for (const [k, v] of Object.entries(dtex)) sh.uniforms[k] = { value: v };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float blend;\nattribute vec3 wdx;\nvarying float vBlend;\nvarying vec3 vWdx;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBlend = blend; vWdx = wdx;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D dirtMap; uniform sampler2D duffMap; uniform sampler2D eucMap; uniform sampler2D ivyMap;\nvarying float vBlend;\nvarying vec3 vWdx;')
      .replace('#include <map_fragment>', `#ifdef USE_MAP
 vec4 sampledDiffuseColor = texture2D( map, vMapUv );
 vec2 luv = vMapUv * 4.0;
 vec3 dtx = texture2D( dirtMap, luv ).rgb * (1.0 - vWdx.x - vWdx.y) + texture2D( duffMap, luv ).rgb * vWdx.x + texture2D( eucMap, luv * 0.8 ).rgb * vWdx.y;
 dtx = mix( dtx, texture2D( ivyMap, luv * 1.3 ).rgb, clamp( vWdx.z / max( vBlend, 1e-3 ), 0.0, 1.0 ) );
 sampledDiffuseColor.rgb = mix( sampledDiffuseColor.rgb, dtx, vBlend );
 diffuseColor *= sampledDiffuseColor;
#endif`);
  };
  gm.customProgramCacheKey = () => 'creek_ground';
  const gmesh = new THREE.Mesh(pack.gGeo, gm); gmesh.name = 'creek_ground'; gmesh.receiveShadow = true; root.add(gmesh);
  tris.ground = pack.gGeo.index.count / 3;
  // water
  const wn = waterNormalTex(); wn.repeat.set(1, 1);
  const wm = new THREE.MeshStandardMaterial({ color: DARK ? 0x1c2a28 : 0x3b5249, roughness: 0.08, metalness: 0.15, normalMap: wn, normalScale: new THREE.Vector2(0.35, 0.35), envMap: env, envMapIntensity: NIGHT ? 0.4 : 1.0, transparent: true, opacity: 0.86, depthWrite: false });
  const wmesh = new THREE.Mesh(pack.wGeo, wm); wmesh.name = 'creek_water'; wmesh.userData.noShadow = true; wmesh.castShadow = false; wmesh.renderOrder = 2;
  wmesh.onBeforeRender = () => { wn.offset.y = -(performance.now() * 0.00015) % 1; };
  root.add(wmesh);
  const fm = new THREE.MeshStandardMaterial({ map: foamTex(), color: 0xf4f7f6, transparent: true, opacity: 0.85, depthWrite: false, roughness: 0.6, side: THREE.DoubleSide });
  const ft = foamTex();
  const fmesh = new THREE.Mesh(pack.fGeo, fm); fmesh.name = 'creek_falls'; fmesh.renderOrder = 3; fmesh.castShadow = false; fmesh.userData.noShadow = true;
  fmesh.onBeforeRender = () => { ft.offset.y = (performance.now() * 0.0012) % 1; };
  root.add(fmesh);
  tris.water = pack.wGeo.index.count / 3 + pack.fGeo.index.count / 3;
  // instanced details
  const inst = (geo, mat, list, name) => { if (!list.length) return 0; const im = new THREE.InstancedMesh(geo, mat, list.length); list.forEach((m, i) => im.setMatrixAt(i, m)); im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.name = name; root.add(im); return list.length * (geo.index ? geo.index.count : geo.attributes.position.count) / 3; };
  const rockMat = new THREE.MeshStandardMaterial({ map: stoneTex(), roughness: 0.92, color: 0xb8b2aa });
  tris.rocks = pack.rockGeos.reduce((s, g, i) => s + inst(g, rockMat, pack.rockM[i], 'creek_rocks' + i), 0);
  const fol = (name, color) => { const t = ctx.texPair(name); return new THREE.MeshStandardMaterial({ map: t.albedo, normalMap: t.normal, color, roughness: 0.85 }); };
  tris.shrubs = inst(pack.shrubGeo, fol('foliage_bright', 0xc8d6b0), pack.shrubM[0], 'creek_shrubs0') + inst(pack.shrubGeo, fol('foliage_oak', 0xd0d8b8), pack.shrubM[1], 'creek_shrubs1');
  const fernMat = new THREE.MeshStandardMaterial({ map: fernTex(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85 });
  tris.ferns = inst(pack.fernGeo, fernMat, pack.fernM, 'creek_ferns');
  // balusters and urns
  const balGeo = lathe([[0.09, 0], [0.09, 0.06], [0.06, 0.1], [0.11, 0.24], [0.1, 0.34], [0.05, 0.5], [0.08, 0.6], [0.08, 0.66]], 6);
  tris.balusters = inst(balGeo, mats.lime, pack.balMats, 'creek_balusters');
  const urnGeo = lathe([[0.001, 0], [0.24, 0], [0.24, 0.06], [0.1, 0.12], [0.09, 0.22], [0.2, 0.3], [0.34, 0.55], [0.38, 0.8], [0.4, 0.84], [0.001, 0.84]], 12);
  tris.urns = inst(urnGeo, mats.lime, pack.urnMats, 'creek_urns');
  if (pack.plaques.length) {
    const pm = new THREE.MeshStandardMaterial({ map: plaque1923Tex(), roughness: 0.5, metalness: 0.3 });
    for (const p of pack.plaques) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.55), pm); m.position.set(p.x, p.y, p.z); m.rotation.y = p.ry; root.add(m); }
  }
  // accent pendants over the historic South Fork bridges (LHP sec. 4: "accent fixtures" hung over several bridges, 2003 photo:
  // a black stepped pendant on a cable from the canopy). Lit at dusk and night; by day they are dark shapes.
  {
    const k = NIGHT ? 1 : T === 'dusk' ? 0.45 : 0;
    const penGeo = lathe([[0.001, 0], [0.09, 0.05], [0.1, 0.12], [0.24, 0.2], [0.07, 0.3], [0.08, 0.36], [0.2, 0.42], [0.05, 0.5], [0.05, 0.62], [0.001, 0.62]], 10);
    const penMat = new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.5, metalness: 0.5 });
    const glowMat = new THREE.MeshStandardMaterial({ color: 0xf2e6c0, emissive: 0xffd9a0, emissiveIntensity: NIGHT ? 3.0 : T === 'dusk' ? 1.6 : 0.05, roughness: 0.3 });
    let n = 0;
    for (const B of data().bridges) {
      if (!/^(howard1908|arch1910|c1923)$/.test(B.type)) continue;              // wooded crossings (Sather Bridge is open sky)
      const y = Math.max(B.yA, B.yB) + 3.3, x = B.x, z = B.z;
      const pen = new THREE.Mesh(penGeo, penMat); pen.position.set(x, y, z); root.add(pen);
      const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.1, 10), glowMat); glow.position.set(x, y - 0.03, z); root.add(glow);
      const cab = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 5.5, 4), penMat); cab.position.set(x, y + 0.62 + 2.75, z); root.add(cab);
      if (k) { const pl = new THREE.PointLight(0xffc98a, 14 * k, 15, 1.8); pl.position.set(x, y - 0.25, z); root.add(pl); }
      n += penGeo.index ? penGeo.index.count / 3 : penGeo.attributes.position.count / 3; n += 60;
    }
    tris.pendants = n;
  }
  // the lab has no separate trees pass for landmarks: clear old trees in the water there
  if (!ctx.terrain && window.__trees && !PACK.treesCleared) { PACK.treesCleared = clearTrees(window.__trees); }
  const total = Object.values(tris).reduce((a, b) => a + b, 0);
  console.log(`[creek] ${T}: pack ${Math.round(pack.ms)} ms (first build), build ${Math.round(performance.now() - t0)} ms, hole tris ${pack.holeTris} (cut ${pack.cut}), site tris clipped ${pack.siteCut}, triangles ${Math.round(total)}`, JSON.stringify(tris));
  root.userData.stats = { tris, total, ms: pack.ms };
  // z-fighting: details lying exactly in the plane of the surface behind them are drawn over it (see ../trees/zbias.js)
  zbias(root, { doe_woodDark: 1 });
  return root;
}
