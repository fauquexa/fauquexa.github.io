// Campanile Esplanade, UC Berkeley: the pollarded plane-tree grove north of Sather Tower, its brick floor, lawns, hedges,
// steps and the Mitchell Monument, plus University Drive, the accessible parking, the east service lane and the planted banks.
// opus model. Frame ("uv"): the Campanile tower frame (u along the north face towards ENE, v towards SSE, rotated 15.2 deg),
// origin at the tower centre, so the tree grid, paths and the terrace share one grid. See NOTES.md for sources.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { M, clean, boxUV, lampPost, instanced, lathe } from '../doe/lib.js';
import { rng, envGradient, envNight } from '../doe/tex.js?v=2';
import { herringboneTex, HERRING_TILE, plainStoneTex } from '../campanile/tex.js?v=2';
import { planeTree, conifer2, broadleaf, bareTree, shrubMound, hedge, limb } from './trees.js';
import { speckleTex, accessTex, signTex, sprayTex, inscTex } from './tex.js?v=2';
import { zbias } from '../trees/zbias.js';

// ------------------------------------------------------------------ frame (same as the Campanile model)
const C0 = [-1.03, 0.0], TH = 15.2 * Math.PI / 180, CS = Math.cos(TH), SN = Math.sin(TH);
const toW = (u, v) => [C0[0] + CS * u + SN * v, C0[1] - SN * u + CS * v];
const toUV = (x, z) => { const dx = x - C0[0], dz = z - C0[1]; return [dx * CS - dz * SN, dx * SN + dz * CS]; };

// ------------------------------------------------------------------ layout (uv metres), from OSM + photos (NOTES.md)
// whole area this model owns: old paths/props/zone geometry inside it are carved, old trees removed
const AREA = [[-46, -122], [36, -122], [36, -100], [27.5, -100], [27.5, -18.65], [12, -18.65], [12, -20.65], [-13.4, -20.65], [-13.4, -18.65], [-33, -18.65], [-33, -80], [-46, -87.8]];
// strip between this area and the Campanile's own tree-removal box (old trees standing on the terrace's north edge)
const TREE_STRIP = [[-16.8, -16.2], [16.6, -16.2], [16.6, -20.65], [-16.8, -20.65]];
const COLS = [-16.0, -10.4, -4.9, 2.9, 8.3, 13.6];                 // plane-tree columns (OSM natural=tree, 48 Platanus)
const ROWS = [-21.2, -27.4, -33.6, -39.8, -51.2, -57.5, -63.8, -70.1];  // rows; the gap at v -45.5 is the Mitchell cross-walk
const GROVE = [[-19.6, -18.65], [-13.4, -18.65], [-13.4, -20.65], [12, -20.65], [12, -18.65], [16.3, -18.65], [16.3, -76.4], [1.2, -76.4], [1.2, -77.9], [-4.6, -77.9], [-4.6, -76.4], [-19.6, -76.4]];
const LAWN_PANELS = [[-3.3, -23.8, 1.3, -41.4], [-3.3, -49.6, 1.3, -72.6]];
const MITCHELL = [-1.0, -45.5];
const STEPS_N = { u0: -4.25, u1: 0.85, vTop: -77.9, vBot: -82.3 };  // OSM 311059206 (brick, handrails)
// west stair: runs along the bank face, rising northward from the lower path (v -45.8) to a landing at the grove edge (ref07)
const STAIR_W = { u0: -23.9, u1: -21.6, vTop: -53.0, vBot: -45.8, vLand: -54.6 };
const STALLS_W = [-18.4, -15.6, -12.8, -10.0, -7.2, -4.4];          // stall lines (OSM parking_space 1496772925-929)
const STALLS_E = [1.9, 4.7, 7.5, 10.3, 13.1];
const ROAD_S = -91.3, STALL_HEAD = -85.5;
// University Drive: road north edge (= north sidewalk outer edge) and lawn edge
// (the drive bends north-east past the lawn corner: kerb line through the red-painted kerb and the camera corner of ref03, aerial)
const N_EDGE = [[-46, -98.3], [-21, -98.1], [-8, -99.6], [-3.0, -101.0], [0.4, -103.9], [4.5, -106.3], [9.2, -108.4], [14.0, -111.6], [18.5, -115.6], [22.5, -117.6], [36, -117.6]];
const N_LAWN = [[-46, -99.8], [-21, -99.6], [-8, -101.1], [-3.9, -102.4], [-0.6, -105.4], [3.8, -108.0], [8.6, -110.4], [13.0, -114.0], [17.0, -118.2], [21.5, -119.8], [36, -119.8]];
// kerbed island between the east lane and the parking aisle (ref03 left of centre: concrete walk on its east side, junipers
// round a big bare tree on the west side; outline from the aerial and from photo rays, NOTES.md)
const ISLAND = [[14.4, -84.6], [16.6, -84.6], [17.0, -99.6], [16.4, -101.2], [15.2, -101.4], [12.3, -99.4], [11.8, -98.4], [13.6, -92.0], [14.0, -86.2]];
const JUN_BED = [[13.7, -91.0], [15.3, -89.6], [16.0, -95.0], [15.6, -100.6], [12.6, -99.0], [12.4, -98.2]];
const ASPHALT = [[-46, -89.8], [-21, -89.8], [-21, -85.5], [16.4, -85.5], [16.4, -20.9], [25.5, -20.9], [25.5, -97], [26.5, -102.5], [36, -106], ...N_EDGE.slice(0, -1).reverse()];

// ------------------------------------------------------------------ helpers
function inPoly(x, z, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}
const worldPoly = (p) => p.map(([u, v]) => toW(u, v));
export const carveLayers = ['zone', 'props', 'site'];
export const carveRegions = [{ poly: worldPoly(AREA), aboveY: 43.0, layers: ['zone', 'props', 'site'] }];

// ---- old tree removal: every triangle of the map's trees is given to its nearest trunk; trunks inside the area go.
function removeOldTrees(meshes, polys) {
  let bb = [1e9, -1e9, 1e9, -1e9];
  for (const p of polys) for (const [x, z] of p) bb = [Math.min(bb[0], x - 16), Math.max(bb[1], x + 16), Math.min(bb[2], z - 16), Math.max(bb[3], z + 16)];
  const inAny = (x, z) => polys.some((p) => inPoly(x, z, p));
  const v = new THREE.Vector3(), data = [];
  const trunks = [];
  for (const m of meshes) {
    if (!m.geometry || !m.geometry.index) continue;
    m.updateMatrixWorld(true);
    const pos = m.geometry.attributes.position, idx = m.geometry.index.array, mw = m.matrixWorld, n = idx.length / 3;
    const cx = new Float32Array(n), cz = new Float32Array(n), near = new Uint8Array(n);
    const W = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(mw); W[3 * i] = v.x; W[3 * i + 1] = v.y; W[3 * i + 2] = v.z; }
    for (let t = 0; t < n; t++) {
      const a = idx[3 * t], b = idx[3 * t + 1], c = idx[3 * t + 2];
      cx[t] = (W[3 * a] + W[3 * b] + W[3 * c]) / 3; cz[t] = (W[3 * a + 2] + W[3 * b + 2] + W[3 * c + 2]) / 3;
      near[t] = cx[t] > bb[0] && cx[t] < bb[1] && cz[t] > bb[2] && cz[t] < bb[3] ? 1 : 0;
    }
    data.push({ m, idx, n, cx, cz, near });
    if (/bark|trunk/.test((m.material && m.material.name) || '')) {
      // connected components of the trunk mesh near the area = trunks (and their branches)
      const parent = new Int32Array(pos.count); for (let i = 0; i < parent.length; i++) parent[i] = i;
      const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
      for (let t = 0; t < n; t++) if (near[t]) { const a = find(idx[3 * t]); parent[find(idx[3 * t + 1])] = a; parent[find(idx[3 * t + 2])] = a; }
      const acc = new Map();
      for (let t = 0; t < n; t++) if (near[t]) { const r = find(idx[3 * t]); const s = acc.get(r) || [0, 0, 0, 1e9]; s[0] += cx[t]; s[1] += cz[t]; s[2]++; s[3] = Math.min(s[3], W[3 * idx[3 * t] + 1]); acc.set(r, s); }
      for (const s of acc.values()) if (s[2] >= 6) trunks.push([s[0] / s[2], s[1] / s[2], s[3]]);
    }
  }
  // spatial hash of trunks
  const cell = 6, hash = new Map(), key = (i, j) => i * 100003 + j;
  trunks.forEach((t, k) => { const kk = key(Math.floor(t[0] / cell), Math.floor(t[1] / cell)); if (!hash.has(kk)) hash.set(kk, []); hash.get(kk).push(k); });
  const dead = trunks.map((t) => inAny(t[0], t[1]));
  const owner = (x, z) => {
    let best = -1, bd = 12 * 12; const i0 = Math.floor(x / cell), j0 = Math.floor(z / cell);
    for (let i = i0 - 2; i <= i0 + 2; i++) for (let j = j0 - 2; j <= j0 + 2; j++) for (const k of hash.get(key(i, j)) || []) { const d = (trunks[k][0] - x) ** 2 + (trunks[k][1] - z) ** 2; if (d < bd) { bd = d; best = k; } }
    return best;
  };
  let removed = 0;
  for (const { m, idx, n, cx, cz, near } of data) {
    const keep = []; let changed = false;
    for (let t = 0; t < n; t++) {
      let kill = false;
      if (near[t]) { const o = owner(cx[t], cz[t]); kill = o >= 0 ? dead[o] : inAny(cx[t], cz[t]); }
      if (kill) { removed++; changed = true; continue; }
      keep.push(idx[3 * t], idx[3 * t + 1], idx[3 * t + 2]);
    }
    if (changed) m.geometry.setIndex(keep);
  }
  return removed;
}
const treeMeshes = (root) => { const out = []; root.traverse((m) => { if (m.isMesh && /foliage|bark|trunk/.test((m.material && m.material.name) || '')) out.push(m); }); return out; };
// the live map loads its trees after the landmarks, then calls this with the trees layer
export function clearTrees(treesRoot) { return removeOldTrees(treeMeshes(treesRoot), [worldPoly(AREA), worldPoly(TREE_STRIP)]); }
function clearSceneTrees(scene) {
  const known = new Set([window.__site, window.__props, ...(window.__zones || [])]), meshes = [];
  for (const ch of scene.children) { if (known.has(ch) || ch.userData.esplanade) continue; meshes.push(...treeMeshes(ch)); }
  return meshes.length ? removeOldTrees(meshes, [worldPoly(AREA), worldPoly(TREE_STRIP)]) : 0;
}

// The lab's sampleGround raycasts every ground triangle (no BVH), far too slow for thousands of samples. Same answer, fast:
// rasterise the terrain + site triangles straight into the (u, v) grid, keeping the highest surface (= first hit from above).
function groundGrid(ctx, U0, V0, S, NU, NV) {
  const HG = new Float32Array(NU * NV).fill(-1e9);
  const roots = [ctx.site || window.__site];   // the live map passes its site and terrain layers in ctx
  if (ctx.terrain) roots.push(ctx.terrain);
  else for (const ch of ctx.scene.children) { let terr = false; ch.traverse((m) => { if (m.isMesh && /terrain/.test(m.material && m.material.name || '')) terr = true; }); if (terr) roots.push(ch); }
  const U1 = U0 + (NU - 1) * S, V1 = V0 + (NV - 1) * S, v = new THREE.Vector3(), P = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const root of roots.filter(Boolean)) root.traverse((m) => {
    if (!m.isMesh) return;
    m.updateMatrixWorld(true);
    const pos = m.geometry.attributes.position, idx = m.geometry.index ? m.geometry.index.array : null, n = idx ? idx.length / 3 : pos.count / 3;
    const UV = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld); const [u, w] = toUV(v.x, v.z); UV[3 * i] = u; UV[3 * i + 1] = v.y; UV[3 * i + 2] = w; }
    for (let t = 0; t < n; t++) {
      for (let k = 0; k < 3; k++) { const q = idx ? idx[3 * t + k] : 3 * t + k; P[k][0] = UV[3 * q]; P[k][1] = UV[3 * q + 1]; P[k][2] = UV[3 * q + 2]; }
      const mnu = Math.min(P[0][0], P[1][0], P[2][0]), mxu = Math.max(P[0][0], P[1][0], P[2][0]), mnv = Math.min(P[0][2], P[1][2], P[2][2]), mxv = Math.max(P[0][2], P[1][2], P[2][2]);
      if (mxu < U0 || mnu > U1 || mxv < V0 || mnv > V1) continue;
      const d = (P[1][2] - P[2][2]) * (P[0][0] - P[2][0]) + (P[2][0] - P[1][0]) * (P[0][2] - P[2][2]);
      if (Math.abs(d) < 1e-9) continue;
      const i0 = Math.max(0, Math.ceil((mnu - U0) / S)), i1 = Math.min(NU - 1, Math.floor((mxu - U0) / S)), j0 = Math.max(0, Math.ceil((mnv - V0) / S)), j1 = Math.min(NV - 1, Math.floor((mxv - V0) / S));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const u = U0 + i * S, w = V0 + j * S;
        const a = ((P[1][2] - P[2][2]) * (u - P[2][0]) + (P[2][0] - P[1][0]) * (w - P[2][2])) / d, b = ((P[2][2] - P[0][2]) * (u - P[2][0]) + (P[0][0] - P[2][0]) * (w - P[2][2])) / d, c = 1 - a - b;
        if (a < -1e-6 || b < -1e-6 || c < -1e-6) continue;
        const y = a * P[0][1] + b * P[1][1] + c * P[2][1];
        if (y > HG[j * NU + i]) HG[j * NU + i] = y;
      }
    }
  });
  let miss = 0;
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) if (HG[j * NU + i] < -1e8) { miss++; HG[j * NU + i] = ctx.sampleGround(...toW(U0 + i * S, V0 + j * S)); }
  if (miss) console.log('[esplanade] ground grid misses', miss);
  return HG;
}

// polygon (uv, any winding) -> triangles subdivided to maxEdge, draped on y(u, v). Returns a non-indexed geometry (u, y, v).
function drape(poly, yFn, maxEdge = 1.2) {
  const contour = poly.map(([u, v]) => new THREE.Vector2(u, v));
  if (THREE.ShapeUtils.isClockWise(contour)) contour.reverse();
  const tris = THREE.ShapeUtils.triangulateShape(contour, []);
  const pos = [], uv = [];
  const emit = (a, b, c) => {
    const L = [Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(b[0] - c[0], b[1] - c[1]), Math.hypot(c[0] - a[0], c[1] - a[1])], m = Math.max(...L);
    if (m > maxEdge) {
      if (m === L[0]) { const d = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; emit(a, d, c); emit(d, b, c); }
      else if (m === L[1]) { const d = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2]; emit(a, b, d); emit(a, d, c); }
      else { const d = [(c[0] + a[0]) / 2, (c[1] + a[1]) / 2]; emit(a, b, d); emit(d, b, c); }
      return;
    }
    // (u, v) CCW seen with v up is CW seen from +y in (x=u, z=v): emit a, c, b so the normal points up
    for (const p of [a, c, b]) { pos.push(p[0], yFn(p[0], p[1]), p[1]); uv.push(p[0], -p[1]); }
  };
  for (const [i, j, k] of tris) emit([contour[i].x, contour[i].y], [contour[j].x, contour[j].y], [contour[k].x, contour[k].y]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals(); return g;
}
// closed polyline -> vertical skirt from y(u,v)+top down to y(u,v)+bot (kerb faces, wall faces), sampled every `step` m
function skirt(poly, yFn, top, bot, { closed = true, step = 1.0 } = {}) {
  const pos = [], uv = [], n = poly.length, segs = closed ? n : n - 1;
  let s0 = 0;
  for (let i = 0; i < segs; i++) {
    const a = poly[i], b = poly[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.ceil(L / step));
    for (let j = 0; j < k; j++) {
      const p = [a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k], q = [a[0] + (b[0] - a[0]) * (j + 1) / k, a[1] + (b[1] - a[1]) * (j + 1) / k];
      const yp = yFn(p[0], p[1]), yq = yFn(q[0], q[1]), l0 = s0 + L * j / k, l1 = s0 + L * (j + 1) / k;
      const P = [[p[0], yp + top, p[1]], [q[0], yq + top, q[1]], [q[0], yq + bot, q[1]], [p[0], yp + bot, p[1]]], U = [[l0, top], [l1, top], [l1, bot], [l0, bot]];
      for (const t of [0, 1, 2, 0, 2, 3]) { pos.push(...P[t]); uv.push(...U[t]); }
    }
    s0 += L;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals(); return g;
}
// polyline -> strip polygon of width w (miter joins), for paths and painted lines
function strip(pts, w) {
  const L = [], R = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let dx = b[0] - a[0], dz = b[1] - a[1]; const l = Math.hypot(dx, dz); dx /= l; dz /= l;
    let nx = -dz, nz = dx, k = 1;
    if (i > 0 && i < pts.length - 1) {
      const d1 = [p[0] - a[0], p[1] - a[1]], l1 = Math.hypot(...d1), n1 = [-d1[1] / l1, d1[0] / l1];
      k = 1 / Math.max(0.5, n1[0] * nx + n1[1] * nz);
    }
    L.push([p[0] + nx * w / 2 * k, p[1] + nz * w / 2 * k]); R.push([p[0] - nx * w / 2 * k, p[1] - nz * w / 2 * k]);
  }
  return [...L, ...R.reverse()];
}
const rect = (u0, v0, u1, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];

class Geo {   // geometry per material key, merged at the end
  constructor() { this.parts = new Map(); }
  add(key, g, m = null, uv = false) { let c = clean(g.clone ? g.clone() : g); if (m) c.applyMatrix4(m); if (uv) boxUV(c, 1); if (!this.parts.has(key)) this.parts.set(key, []); this.parts.get(key).push(c); return this; }
  box(key, u0, y0, v0, u1, y1, v1, rot = 0, cu = null, cv = null) {
    const g = new THREE.BoxGeometry(Math.abs(u1 - u0), Math.abs(y1 - y0), Math.abs(v1 - v0));
    const m = rot ? M(cu, (y0 + y1) / 2, cv, rot) : M((u0 + u1) / 2, (y0 + y1) / 2, (v0 + v1) / 2);
    return this.add(key, g, m, true);
  }
  build(mats, group, prefix) {
    let tris = 0;
    for (const [k, list] of this.parts) {
      if (!mats[k]) { console.warn('[esplanade] no material', k); continue; }
      const g = mergeGeometries(list, false); g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, mats[k]); mesh.name = prefix + k; mesh.receiveShadow = true;
      mesh.castShadow = !/^(asphalt|lawn|brick|conc|dg|mulch|mark|pit|grass)/.test(k);
      if (!mesh.castShadow) mesh.userData.noShadow = true;
      group.add(mesh); tris += g.attributes.position.count / 3;
    }
    return tris;
  }
}

export async function build(THREE_, ctx) {
  const T = ctx.time || 'day', NIGHT = T === 'night', DUSK = T === 'dusk', DARK = NIGHT || DUSK;
  const root = new THREE.Group(); root.name = 'esplanade_opus'; root.userData.esplanade = true;
  const grp = new THREE.Group(); grp.position.set(C0[0], 0, C0[1]); grp.rotation.y = TH; root.add(grp);
  const treesRemoved = ctx.scene && !ctx.terrain ? clearSceneTrees(ctx.scene) : 0;   // the live map calls clearTrees later
const R = rng(29);

  // ---------------------------------------------------------------- ground heights (lab terrain, sampled once on a grid)
  const GU0 = -48, GU1 = 38, GV0 = -124, GV1 = -14, GS = 1.25, NU = Math.round((GU1 - GU0) / GS) + 1, NV = Math.round((GV1 - GV0) / GS) + 1;
  const HG = groundGrid(ctx, GU0, GV0, GS, NU, NV);
  const H = (u, v) => {
    const fu = Math.min(NU - 1.001, Math.max(0, (u - GU0) / GS)), fv = Math.min(NV - 1.001, Math.max(0, (v - GV0) / GS)), i = Math.floor(fu), j = Math.floor(fv), a = fu - i, b = fv - j;
    return HG[j * NU + i] * (1 - a) * (1 - b) + HG[j * NU + i + 1] * a * (1 - b) + HG[(j + 1) * NU + i] * (1 - a) * b + HG[(j + 1) * NU + i + 1] * a * b;
  };
  // the Campanile terrace level (same rule as the Campanile model)
  // (the Campanile model computes it from the lab ground after carving its footprint: 48.70; a fixed value keeps the joint exact
  // whether or not the Campanile is loaded with this model)
  const PL = 48.74;
  // the grove is a level terrace: its floor sits at the 80th percentile of the terrain inside it (the lab terrain is lumpy),
  // never below the terrain, and rises to the Campanile terrace over the last 3 m
  const gg = []; for (let u = -18; u <= 15; u += 1.5) for (let v = -74; v <= -24; v += 1.5) gg.push(H(u, v)); gg.sort((a, b) => a - b);
  const LG = +(gg[Math.floor(gg.length * 0.8)] + 0.07).toFixed(2);
  const floorY = (u, v) => {
    let y = Math.max(H(u, v) + 0.07, LG);
    if (v > -24) { const t = Math.min(1, (v + 24) / 3.2); y = Math.max(y, LG + (PL - 0.02 - LG) * t); }
    return y;
  };
const gnd = (off) => (u, v) => H(u, v) + off;
  // the road: the highest terrain within 0.8 m + 5 cm, so the lumpy terrain never crosses it (z-fighting with the terrain);
  // everything painted on it follows the same surface at +3.5 cm
  // (replaces the earlier max-filter: the skin follows the real terrain triangles, 4 cm above them, so it neither z-fights with the
  // terrain (< 3 cm) nor floats (> 5 cm) the way a surface draped on the coarse grid does)
  const terrMeshes = []; if (ctx.terrain) ctx.terrain.traverse((m) => { if (m.isMesh) terrMeshes.push(m); });
  const fastTerrain = terrMeshes.length > 0 && terrMeshes.every((m) => m.geometry.boundsTree);
  const trRay = new THREE.Raycaster(), trO = new THREE.Vector3(), trD = new THREE.Vector3(0, -1, 0), skinCache = new Map();
  if (fastTerrain) trRay.firstHitOnly = true;
  const terrY = (u, v) => {
    if (!fastTerrain) return H(u, v);
    const [x, z] = toW(u, v), key = Math.round(x * 25) * 100003 + Math.round(z * 25);
    let y = skinCache.get(key);
    if (y === undefined) { trRay.set(trO.set(x, 300, z), trD); const h = trRay.intersectObjects(terrMeshes, false)[0]; y = h ? h.point.y : H(u, v); skinCache.set(key, y); }
    return y;
  };
  const roadY = (u, v) => terrY(u, v) + 0.04, onRoad = (lift = 0.035) => (u, v) => roadY(u, v) + lift;
  // planted banks: the grove stands ~2 m above the west lawn and ~1.5 m above the parking; the banks slope (junipers, ref07,
  // ref03) from the low wall / sidewalk up to the grove edge instead of leaving the lab terrain's step
  const sm = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
  const bankY = (u, v) => {
    let y = 1e9;
    if (u < -19.6) { const s = sm((u + 24.3) / 4.7); y = Math.min(y, (H(-24.3, v) + 0.62) * (1 - s) + (floorY(-19.6, Math.max(v, -76.4)) - 0.03) * s); }
    if (v < -76.4) { const s = sm((v + 83.9) / 7.5); y = Math.min(y, (H(u, -83.9) + 0.15) * (1 - s) + (floorY(Math.min(16.3, Math.max(-19.6, u)), -76.4) - 0.03) * s); }
    return Math.max(y > 1e8 ? H(u, v) : y, H(u, v) + 0.05);
  };

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const tp = (name, s, color = 0xffffff, o = {}) => { const t = ctx.texPair(name); for (const k of [t.albedo, t.normal]) k.repeat.set(s, s); return std({ map: t.albedo, normalMap: t.normal, color, roughness: 0.92, ...o }); };
  const hb = herringboneTex(); for (const k of ['map', 'normalMap']) if (hb[k]) hb[k].repeat.set(1 / HERRING_TILE, 1 / HERRING_TILE);
  const mulchT = speckleTex('mulch', 5); mulchT.repeat.set(0.5, 0.5);
  const dgT = speckleTex('dg', 7); dgT.repeat.set(0.5, 0.5);
  const stoneT = plainStoneTex(); for (const k of ['map', 'normalMap']) if (stoneT[k]) stoneT[k].repeat.set(0.5, 0.5);
  const decal = (o) => std({ roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, ...o });
  const mats = {
    asphalt: tp('asphalt', 1 / 5, 0xc9cacc, { roughness: 0.95 }),
    conc: tp('path_light', 1 / 2.5, 0xe2ded6),
    kerb: tp('path_light', 1 / 1.5, 0xd2cfc8),
    wall: tp('light_concrete', 1 / 3, 0xe9e6df),
    lawn: tp('grass_glade', 1 / 3, 0xa6b292, { roughness: 1 }),
    brick: std({ map: hb.map, normalMap: hb.normalMap, normalScale: new THREE.Vector2(0.6, 0.6), color: 0xd2c2c2, roughness: 0.88 }),
    stepBrick: tp('red_brick', 1 / 2.2, 0xd9b0a4, { roughness: 0.88 }),
    mulch: std({ map: mulchT, roughness: 1 }),
    dg: std({ map: dgT, roughness: 1, color: 0xe8ddd0 }),
    pit: decal({ map: mulchT, roughness: 1, color: 0xc9bdb0 }),
    hedge: tp('foliage_oak', 1 / 1.6, 0x5e7a50, { roughness: 1 }),
    bark: tp('bark_pale', 1, 0xf2eee6, { roughness: 0.85 }),
    twig: std({ color: 0x5c5148, roughness: 0.9 }),
    conBark: tp('bark_redwood', 1, 0xb08a78),
    conFol: tp('foliage_redwood', 1 / 2, 0x6f8566, { roughness: 1, side: THREE.DoubleSide }),
    juniper: tp('foliage_redwood', 1 / 1.2, 0x9fbcaa, { roughness: 1 }),
    shrub: tp('foliage_oak', 1 / 1.2, 0x86a072, { roughness: 1 }),
    markW: decal({ color: 0xf0f0ea }), markB: decal({ color: 0x2a62b8 }), markR: decal({ color: 0xb8322a }),
    markY: decal({ color: 0xe0b23a }),
    access: decal({ map: accessTex() }),
    iron: std({ color: 0x1e2224, metalness: 0.55, roughness: 0.5, envMap: env, envMapIntensity: 0.5 }),
    rail: std({ color: 0xb8bbbd, metalness: 0.75, roughness: 0.35, envMap: env, envMapIntensity: 0.8 }),
    teak: std({ color: 0xa69a88, roughness: 0.85 }),
    stone: std({ map: stoneT.map, normalMap: stoneT.normalMap, color: 0xe7e3da, roughness: 0.8 }),
    bronze: std({ color: 0x6a6a52, metalness: 0.6, roughness: 0.45, envMap: env, envMapIntensity: 0.8, side: THREE.DoubleSide }),
    white: std({ color: 0xf1f1ee, roughness: 0.6 }), red: std({ color: 0xb02a24, roughness: 0.5 }),
    signA: std({ map: signTex('access'), roughness: 0.6 }), signB: std({ map: signTex('banner'), roughness: 0.7, side: THREE.DoubleSide }),
    usps: std({ color: 0x24477a, roughness: 0.5, metalness: 0.3 }), bin: std({ color: 0x2c3a30, roughness: 0.6, metalness: 0.3 }),
    grate: decal({ color: 0x45433f, roughness: 0.7 }),
    insc: decal({ map: inscTex(), roughness: 0.85, transparent: true }),
    lampGlass: std({ color: 0xf2e6c0, emissive: 0xffd9a0, emissiveIntensity: NIGHT ? 3.0 : DUSK ? 1.6 : 0.08, roughness: 0.3 }),
  };
  mats.access.map.colorSpace = THREE.SRGBColorSpace;
const G = new Geo();

  // ================================================================ GROUND SURFACES
  // grove: brick floor (herringbone like the terrace; OSM paving_stones, the Mitchell photo) with two lawn panels on the axis
  G.add('brick', drape(GROVE, floorY));
  for (const [u0, v0, u1, v1] of LAWN_PANELS) {
    G.add('lawn', drape(rect(u0, v0, u1, v1), (u, v) => floorY(u, v) + 0.05));
    G.add('kerb', drape(strip([[u0, v0], [u1, v0], [u1, v1], [u0, v1], [u0, v0]], 0.16), (u, v) => floorY(u, v) + 0.09));
  }
  // retaining faces round the level grove (west and north it stands above the falling terrain)
  G.add('wall', skirt([[-19.6, -18.7], [-19.6, -76.4], [-4.6, -76.4], [-4.6, -77.9], [1.2, -77.9], [1.2, -76.4], [16.3, -76.4], [16.3, -20.9]], floorY, 0.0, -1.0, { closed: false }));
  // tree pits (bark mulch squares) for every plane in the grove
  for (const u of COLS) for (const v of ROWS) G.add('pit', drape(rect(u - 0.6, v - 0.6, u + 0.6, v + 0.6), (uu, vv) => floorY(uu, vv) + 0.045, 2));

  // University Drive, the parking and the service lane: asphalt
  G.add('asphalt', drape(ASPHALT, roadY, 1.0));
  // north sidewalk + lawn of University Drive, Memorial-Glade side
  const NS = [...N_EDGE, ...N_LAWN.slice().reverse()];
  G.add('conc', drape(NS, gnd(0.15)));
  G.add('kerb', skirt(N_EDGE, gnd(0), 0.15, -0.1, { closed: false }));
  // (the open lawns north of the drive and west of the grove are left to the lab terrain's own grass, so they meet the rest
  //  of Memorial Glade without a seam; only the enclosed lawn panels in the grove are draped)
  G.add('dg', drape([[-3.0, -102.9], [1.4, -105.8], [1.0, -106.6], [-3.4, -103.8]], gnd(0.09), 2));   // worn patch round the corner lamp
  // north-east sidewalk along the east arm of the drive, and its verge
  // the juniper island between the drive and the service lane (ref03 centre-left)
  G.add('conc', drape(ISLAND, gnd(0.17)));
  G.add('mulch', drape(JUN_BED, gnd(0.215)));
  G.add('kerb', skirt(ISLAND, gnd(0), 0.17, -0.1));
  // south sidewalk at the stall heads, the plaza at the foot of the steps, west sidewalk
  const SS = [[-21, -83.9], [-6.0, -83.9], [-6.0, -82.3], [2.2, -82.3], [2.2, -83.9], [16.4, -83.9], [16.4, -85.5], [-21, -85.5]];
  G.add('conc', drape(SS, gnd(0.15)));
  G.add('kerb', skirt([[-21, -85.5], [16.4, -85.5]], gnd(0), 0.15, -0.1, { closed: false }));
  G.add('conc', drape(rect(-46, -87.8, -21, -89.8), gnd(0.15)));
  G.add('kerb', skirt([[-46, -89.8], [-21, -89.8], [-21, -85.5]], gnd(0), 0.15, -0.1, { closed: false }));
  // lawns: west of the grove (lower level), north-west corner
  // lower path along the west foot of the grove (OSM 24026040), turning north-west to Memorial Glade
  G.add('conc', drape(strip([[-25.7, -18.65], [-25.7, -42.2], [-28.0, -46.0], [-33.6, -53.4]], 2.4), gnd(0.1)));
  // planted banks (bark mulch + shrubs): west bank and north bank
  G.add('mulch', drape([[-24.3, -18.65], [-19.6, -18.65], [-19.6, -76.4], [-24.3, -76.4]], bankY, 0.9));
  G.add('mulch', drape([[-19.6, -76.4], [-4.6, -76.4], [-4.6, -82.3], [-6.0, -82.3], [-6.0, -83.9], [-21, -83.9], [-24.3, -83.9], [-24.3, -76.4]], bankY, 0.9));
  G.add('mulch', drape([[1.2, -76.4], [16.3, -76.4], [16.4, -83.9], [2.2, -83.9], [2.2, -82.3], [1.2, -82.3]], bankY, 0.9));
  // decomposed granite strip with the east row of planes (Physics forecourt edge)
  // east lane (aerial: asphalt u 16.4-25.5, cars parked on its west side; OSM 1496870490/491): kerb strip with the banner lamps
  // on its west edge (ref03, UCB photo), sidewalk on its east edge towards LeConte/Physics
  G.add('conc', drape(rect(16.3, -20.9, 17.1, -84.6), gnd(0.13), 1.6));
  G.add('kerb', skirt([[17.1, -20.9], [17.1, -84.6]], gnd(0), 0.13, -0.1, { closed: false }));
  G.add('conc', drape([[25.5, -20.9], [27.5, -20.9], [27.5, -100], [26.6, -100], [25.5, -97]], gnd(0.13), 1.6));
  G.add('kerb', skirt([[25.5, -20.9], [25.5, -97], [26.6, -100]], gnd(0), 0.13, -0.1, { closed: false }));
  // low concrete wall at the foot of the west bank (ref07), open at the west stair
  for (const [a, b] of [[-18.65, -43.6], [STAIR_W.vTop, -76.4]]) {
    const n = Math.ceil(Math.abs(b - a) / 2);
    for (let i = 0; i < n; i++) {
      const v0 = a + (b - a) * i / n, v1 = a + (b - a) * (i + 1) / n, vm = (v0 + v1) / 2, y = H(-24.15, vm);
      G.box('wall', -24.35, y - 0.4, Math.min(v0, v1), -23.95, y + 0.55, Math.max(v0, v1));
      G.box('wall', -24.42, y + 0.55, Math.min(v0, v1), -23.88, y + 0.62, Math.max(v0, v1));
    }
  }

// ================================================================ PAINT (stalls, crosswalk, edge lines)
  const paint = (key, poly, lift = 0.035) => G.add(key, drape(poly, onRoad(lift), 1.0));
  for (const set of [STALLS_W, STALLS_E]) {
    for (const u of set) paint('markB', rect(u - 0.06, STALL_HEAD - 0.1, u + 0.06, ROAD_S + 0.2));
    for (let i = 0; i < set.length - 1; i++) {
      const uc = (set[i] + set[i + 1]) / 2;
      const g = drape(rect(uc - 0.7, -87.2, uc + 0.7, -88.6), onRoad(0.04), 1.0);
      G.add('access', g);
    }
  }
  // blue hatched access aisle between the two east stalls nearest the steps
  for (let k = 0; k < 7; k++) { const v = -86.0 - k * 0.75; paint('markB', strip([[STALLS_E[0] - 0.05, v], [STALLS_E[0] - 2.4, v - 1.0]].map(([u, vv]) => [Math.max(u, -4.3), vv]), 0.1)); }
  // crosswalk from the steps across the drive (OSM 234529333, double white lines)
  for (const u of [-4.0, -0.2]) paint('markW', strip([[u, -85.6], [u - 0.25, -98.0]], 0.3));
  // edge line along the north side of the drive, and a stop bar at the bend (ref03 foreground)
  paint('markW', strip(N_EDGE.slice(0, 6).map(([u, v]) => [u + 0.15, v + 0.55]), 0.12));
  paint('markW', strip([[12.6, -110.6], [19.9, -100.9]], 0.3));                 // line across the east arm (ref03 foreground)
  G.add('conc', drape(rect(16.5, -106.3, 17.9, -104.6), onRoad(0.04), 1.0));            // patched concrete plate in the road
  paint('markR', strip([[0.9, -104.15], [4.5, -106.2], [9.2, -108.3], [13.6, -111.3]], 0.17), 0.162);       // red-painted kerb (ref03)
  // manhole and drain grates in the junction (ref03 foreground)
  G.add('grate', drape([[12.9, -111.0], [14.2, -112.4], [13.5, -112.9], [12.2, -111.5]], onRoad(0.04), 1.0));
  { const c = new THREE.CircleGeometry(0.42, 16).rotateX(-Math.PI / 2); G.add('grate', c, M(7.3, roadY(7.3, -107.2) + 0.045, -107.2)); }

// ================================================================ STEPS AND STAIRS
  const stair = (key, along, a0, a1, c0, c1, yTop, yBot, n) => {   // along = 'v' (north steps) or 'u' (west stair); a0 = top edge
    const rise = (yTop - yBot) / n, tr = (a1 - a0) / n;
    for (let i = 0; i < n; i++) {
      const s0 = a0 + tr * i, s1 = a0 + tr * (i + 1), yt = yTop - rise * (i + 1);
      if (along === 'v') G.box(key, c0, yBot - 0.5, Math.min(s0, s1), c1, yt, Math.max(s0, s1));
      else G.box(key, Math.min(s0, s1), yBot - 0.5, c0, Math.max(s0, s1), yt, c1);
    }
  };
  const railRun = (p0, p1, h = 0.92) => {   // sloped handrail p0 -> p1 ([u, y, v]) with posts
    const a = new THREE.Vector3(p0[0], p0[1] + h, p0[2]), b = new THREE.Vector3(p1[0], p1[1] + h, p1[2]);
    G.add('rail', limb(a, b, 0.024, 0.024, 8, 1));
    const n = Math.max(2, Math.round(a.distanceTo(b) / 1.6));
    for (let i = 0; i <= n; i++) { const t = i / n, p = a.clone().lerp(b, t); G.add('rail', new THREE.CylinderGeometry(0.022, 0.022, h, 6), M(p.x, p.y - h / 2, p.z)); }
  };
  { // north steps (brick, 3 handrails as in ref03)
    const S = STEPS_N, yTop = floorY(-1.7, -77.0), yBot = H(-1.7, -83.0) + 0.15, n = Math.max(3, Math.round((yTop - yBot) / 0.155));
    stair('stepBrick', 'v', S.vTop, S.vBot, S.u0, S.u1, yTop, yBot, n);
    for (const [c0, c1] of [[S.u0 - 0.35, S.u0], [S.u1, S.u1 + 0.35]]) {        // cheek walls with sloped coping
      const p = (v, y) => [0, y, v], pts = [[-76.4, yTop + 0.45], [S.vTop, yTop + 0.45], [S.vBot, yBot + 0.45], [S.vBot - 0.3, yBot + 0.45]];
      for (let i = 0; i < pts.length - 1; i++) {
        const [va, ya] = pts[i], [vb, yb] = pts[i + 1], L = Math.abs(vb - va), mid = (va + vb) / 2, ang = Math.atan2(yb - ya, -(vb - va));
        const g = new THREE.BoxGeometry(c1 - c0, 1.6, L + 0.02); g.translate(0, -0.8, 0);
        G.add('wall', g, new THREE.Matrix4().makeTranslation((c0 + c1) / 2, (ya + yb) / 2, mid).multiply(new THREE.Matrix4().makeRotationX(ang)), true);
      }
      void p;
    }
    for (const u of [S.u0 + 0.25, (S.u0 + S.u1) / 2, S.u1 - 0.25]) railRun([u, yTop, S.vTop + 0.3], [u, yBot, S.vBot - 0.2]);
  }
  { // west stair along the bank (brick, outer parapet with a rail, inner retaining wall), landings top and bottom
    const S = STAIR_W, yTop = floorY(-20.5, -53.8), yBot = H(-24.2, -44.6) + 0.1, n = Math.max(3, Math.round((yTop - yBot) / 0.155));
    stair('stepBrick', 'v', S.vTop, S.vBot, S.u0, S.u1, yTop, yBot, n);
    G.box('stepBrick', S.u0, yTop - 1.2, S.vLand, -19.55, yTop, S.vTop);
    G.add('conc', drape(rect(-25.0, -45.8, S.u1, -43.6), gnd(0.1), 2));
    const cheek = (c0, c1, pts) => {
      for (let i = 0; i < pts.length - 1; i++) {
        const [va, ya] = pts[i], [vb, yb] = pts[i + 1], dv = vb - va, sg = Math.sign(dv) || 1, L = Math.abs(dv), ang = Math.atan2(-(yb - ya) * sg, L);
        const g = new THREE.BoxGeometry(c1 - c0, 1.8, L + 0.02); g.translate(0, -0.9, 0);
        G.add('wall', g, new THREE.Matrix4().makeTranslation((c0 + c1) / 2, (ya + yb) / 2, (va + vb) / 2).multiply(new THREE.Matrix4().makeRotationX(ang)), true);
      }
    };
    cheek(-24.3, S.u0, [[S.vLand, yTop + 0.5], [S.vTop, yTop + 0.5], [S.vBot, yBot + 0.5], [S.vBot + 0.3, yBot + 0.5]]);
    cheek(S.u1, S.u1 + 0.3, [[S.vTop, yTop + 0.1], [S.vBot, yBot + 0.35], [S.vBot + 0.3, yBot + 0.35]]);
    railRun([S.u0 + 0.2, yTop + 0.0, S.vTop + 0.2], [S.u0 + 0.2, yBot, S.vBot - 0.1]);
    railRun([S.u1 - 0.2, yTop + 0.0, S.vTop + 0.2], [S.u1 - 0.2, yBot, S.vBot - 0.1]);
  }

// ================================================================ HEDGES (clipped, OSM barrier=hedge 235955417/419, 1037277598/599)
  const hedgeRun = (pts, w, h, yFn) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, b] = [pts[i], pts[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 3.2)), ang = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n, u = a[0] + (b[0] - a[0]) * t, v = a[1] + (b[1] - a[1]) * t;
        G.add('hedge', hedge(L / n + 0.06, w, h, Math.round(u * 7 + v * 3)), M(u, yFn(u, v) - 0.05, v, ang), true);
      }
    }
  };
  hedgeRun([[-19.6 + 0.05, -75.75], [-4.6, -75.75]], 1.2, 1.3, floorY);
  hedgeRun([[1.2, -75.75], [16.25, -75.75]], 1.2, 1.3, floorY);
  hedgeRun([[-19.0, -19.2], [-19.0, -52.4]], 1.1, 1.1, floorY);
  hedgeRun([[-19.0, -55.2], [-19.0, -75.1]], 1.1, 1.1, floorY);
  hedgeRun([[15.7, -21.6], [15.7, -42.9]], 1.1, 1.1, floorY);
  hedgeRun([[15.7, -48.1], [15.7, -75.1]], 1.1, 1.1, floorY);
  hedgeRun([[-20.8, -83.1], [-6.6, -83.1]], 1.1, 1.25, bankY);         // low hedges behind the stall heads (ref03)
  hedgeRun([[2.8, -83.1], [14.2, -83.1]], 1.1, 1.25, bankY);

  // ================================================================ MITCHELL MONUMENT (1905; granite pedestal, ball, bronze shell basin)
  {
    // square granite pedestal (half-widths from the photo: plinth 0.53, cavetto flare to a 0.38 shaft, 0.42 cap), 1.30 m high,
    // a 0.70 m ball, a bronze shell basin with its spout on the south face, the inscription on the east face, a drain grate
    const [u, v] = MITCHELL, y = floorY(u, v), k = 1 / Math.cos(Math.PI / 4);
    const prof = [[0.5, 0], [0.5, 0.1], [0.48, 0.13], [0.45, 0.19], [0.42, 0.26], [0.395, 0.34], [0.385, 0.42], [0.37, 1.18], [0.395, 1.2], [0.415, 1.23], [0.415, 1.32], [0, 1.32]];
    const ped = clean(lathe(prof.map(([r, h]) => [r * k, h]), 4)); ped.computeVertexNormals();
    G.add('stone', ped, M(u, y, v, Math.PI / 4));
    G.add('stone', new THREE.SphereGeometry(0.35, 24, 16), M(u, y + 1.32 + 0.33, v));
    // scalloped shell bowl (half lathe, radius rippled by 9 flutes), fixed to the face under the spout
    const shell = new THREE.LatheGeometry([[0.001, -0.07], [0.08, -0.068], [0.15, -0.045], [0.2, -0.01], [0.225, 0.03], [0.215, 0.045]].map(([r, h]) => new THREE.Vector2(r, h)), 18, -Math.PI / 2, Math.PI);
    { const p = shell.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), ph = Math.atan2(x, z), k = 1 + 0.07 * Math.cos(ph * 9); p.setX(i, x * k * 1.15); p.setZ(i, z * k * 0.8); } shell.computeVertexNormals(); }
    G.add('bronze', shell, M(u, y + 0.84, v + 0.37));
    G.add('bronze', new THREE.CylinderGeometry(0.025, 0.025, 0.1, 8).rotateX(Math.PI / 2), M(u, y + 0.98, v + 0.42));
    G.add('insc', new THREE.PlaneGeometry(0.66, 0.3).rotateY(Math.PI / 2), M(u + 0.392, y + 1.0, v));
    G.add('grate', new THREE.PlaneGeometry(0.45, 0.26).rotateX(-Math.PI / 2), M(u - 0.1, y + 0.015, v + 0.78));
  }
  // brick roundel round it is part of the floor; teak benches facing it and along the lawn panels (Mitchell photo)
  const benchMats = [];
  // bench seat faces local (-sin ry, -cos ry) in (u, v): ry 0 faces -v, PI faces +v, -PI/2 faces +u, PI/2 faces -u.
  // four round the monument (3 m out, facing it), then two rows along the lawn panels' long edges (u = axis -1 +- 3, facing the lawn),
  // one bench midway between each pair of plane rows (6.3 m apart), none at a trunk
  for (const [bu, bv, rot] of [[-1, -42.5, 0], [-1, -48.5, Math.PI], [-4.0, -45.5, -Math.PI / 2], [2.0, -45.5, Math.PI / 2]]) benchMats.push(M(bu, floorY(bu, bv), bv, rot));
  for (const v of [-30.5, -36.7, -54.35, -60.65, -66.95]) { benchMats.push(M(-4.0, floorY(-4.0, v), v, -Math.PI / 2)); benchMats.push(M(2.0, floorY(2.0, v), v, Math.PI / 2)); }

  // ================================================================ STREET FURNITURE
  // lamps: black cast-iron posts with a lantern; banner pairs on the lane lamps (ref03 left, UCB Campanile photo)
  const lamps = [[16.7, -82.0, 1], [16.7, -62.0, 1], [16.7, -42.0, 1], [16.7, -24.5, 1], [26.6, -75.0, 0], [26.6, -45.0, 0], [-38.0, -100.7, 0], [-18.5, -100.5, 0], [-0.8, -103.6, 0], [-7.0, -84.7, 0], [3.2, -84.7, 0]];
  const postM = [], glassM = [];
  for (const [u, v, banner] of lamps) {
    const y = H(u, v) + 0.12; postM.push(M(u, y, v, R() * 6.28, 1.12, 1.12, 1.12)); glassM.push(M(u, y, v, 0, 1.12, 1.12, 1.12));
    if (banner) for (const s of [-1, 1]) {
      G.box('iron', u - 0.02, y + 3.95, v - 0.02, u + 0.02, y + 3.99, v + 0.02);
      G.add('iron', new THREE.BoxGeometry(0.62, 0.03, 0.03), M(u + s * 0.33, y + 3.97, v));
      G.add('signB', new THREE.PlaneGeometry(0.5, 1.15).rotateY(Math.PI / 2), M(u + s * 0.38, y + 3.4, v));
    }
  }
  // disabled-parking signs at the stall heads
  for (const set of [STALLS_W, STALLS_E]) for (let i = 0; i < set.length - 1; i++) {
    const u = (set[i] + set[i + 1]) / 2, v = -84.95, y = H(u, v) + 0.15;
    G.add('iron', new THREE.CylinderGeometry(0.03, 0.03, 2.3, 6), M(u, y + 1.15, v));
    G.add('signA', new THREE.PlaneGeometry(0.32, 0.48).rotateY(Math.PI), M(u, y + 2.0, v - 0.04));
  }
  // removable white bollards across the service lane (OSM 4301522666; ref03 left)
  for (const u of [17.0, 18.4, 19.8, 21.2]) {
    const y = H(u, -87.6) + 0.03;
    G.add('white', new THREE.CylinderGeometry(0.075, 0.085, 0.95, 10), M(u, y + 0.475, -87.6));
    G.add('red', new THREE.CylinderGeometry(0.088, 0.088, 0.06, 10), M(u, y + 0.78, -87.6));
    G.add('white', new THREE.SphereGeometry(0.075, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), M(u, y + 0.95, -87.6));
  }
  // bins, mail box (OSM 282594622)
  for (const [u, v] of [[2.8, -84.4], [-5.4, -77.4], [15.9, -22.4], [26.4, -66.0]]) { const y = (inPoly(u, v, GROVE) ? floorY(u, v) : H(u, v) + 0.14); G.add('bin', new THREE.CylinderGeometry(0.3, 0.28, 0.95, 14), M(u, y + 0.475, v)); G.add('bin', new THREE.CylinderGeometry(0.33, 0.33, 0.08, 14), M(u, y + 0.96, v)); }
  { const u = 26.8, v = -119.0, y = H(u, v) + 0.15; G.box('usps', u - 0.3, y + 0.25, v - 0.25, u + 0.3, y + 1.15, v + 0.25); G.add('usps', new THREE.CylinderGeometry(0.3, 0.3, 0.5, 14, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2), M(u, y + 1.15, v)); for (const s of [-1, 1]) G.box('usps', u + s * 0.25 - 0.04, y, v - 0.2, u + s * 0.25 + 0.04, y + 0.25, v + 0.2); }

// ================================================================ ASSEMBLE STATIC GEOMETRY
  let tris = G.build(mats, grp, 'esp_');
  const inst = (geo, mat, list, name, shadow = true) => { if (!list.length) return null; const im = instanced(geo, mat, list, name); im.castShadow = shadow; im.receiveShadow = true; grp.add(im); tris += ((geo.index ? geo.index.count : geo.attributes.position.count) / 3) * list.length; return im; };

  // ---- teak benches (slatted seat and back on cast legs)
  {
    const parts = [];
    for (let i = 0; i < 4; i++) parts.push(clean(new THREE.BoxGeometry(1.8, 0.035, 0.09).translate(0, 0.45, -0.2 + i * 0.105)));
    for (let i = 0; i < 3; i++) parts.push(clean(new THREE.BoxGeometry(1.8, 0.09, 0.03).rotateX(-0.18).translate(0, 0.6 + i * 0.13, 0.26 + i * 0.024)));
    for (const s of [-0.82, 0.82]) {
      parts.push(clean(new THREE.BoxGeometry(0.06, 0.45, 0.06).translate(s, 0.225, -0.2)), clean(new THREE.BoxGeometry(0.06, 0.88, 0.06).translate(s, 0.44, 0.26)));
      parts.push(clean(new THREE.BoxGeometry(0.06, 0.05, 0.56).translate(s, 0.66, 0.0)));
    }
    inst(mergeGeometries(parts), mats.teak, benchMats, 'esp_benches');
  }
  // ---- lamps
  { const lp = lampPost(3.9); inst(lp.post, mats.iron, postM, 'esp_lamp_posts'); inst(lp.glass, mats.lampGlass, glassM, 'esp_lamp_glass', false); }

  // ---- pollarded London planes, bare (winter look, as in ref03/ref07): 4 variants, instanced
  {
    const variants = [1, 2, 3, 4].map((s) => planeTree(s, { height: 2.9 + (s % 2) * 0.3 }));
    const lists = variants.map(() => []);
    const all = [];
    for (const u of COLS) for (const v of ROWS) all.push([u, v, floorY(u, v)]);
    all.forEach(([u, v, y], k) => { const s = 0.92 + R() * 0.16; lists[(k * 7 + Math.floor(R() * 4)) % 4].push(M(u + (R() - 0.5) * 0.25, y, v + (R() - 0.5) * 0.25, R() * 6.28, s, 0.94 + R() * 0.12, s)); });
    variants.forEach((vg, k) => { inst(vg.bark, mats.bark, lists[k], 'esp_plane_bark_' + k); inst(vg.twig, mats.twig, lists[k], 'esp_plane_twigs_' + k); });
    root.userData.planes = all.length;
  }
  // ---- trees north of the grove (ref03): two narrow dark conifers on the bank, a round evergreen oak at the west end,
  // a big bare deciduous tree on the island and two on the north lawn. Positions from photo bearings + the aerial (NOTES.md).
  {
    const needle = std({ map: sprayTex('needle', 11), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 1, color: 0xb8c8b0 });
    const leaf = std({ map: sprayTex('leaf', 12), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.8, color: 0x9aa48c });
    const coreDark = std({ color: 0x1e2a1c, roughness: 1 }), coreOak = std({ color: 0x27331f, roughness: 1 });
    for (const [seed, u, v, Hh, R0] of [[5, -6.5, -81.0, 15.0, 2.4], [9, -12.6, -82.2, 12.5, 2.2]]) {
      const c = conifer2(seed, { H: Hh, R0 }), m = [M(u, H(u, v), v, R() * 6.28)];
      inst(c.trunk, mats.conBark, m, 'esp_conifer_trunk'); inst(c.core, coreDark, m, 'esp_conifer_core'); inst(c.cards, needle, m, 'esp_conifer_cards');
    }
    // round evergreens: a live oak at the north-west corner (ref03 right), the big southern magnolia and a darker evergreen on
    // the west lawn below the bank (ref07 centre)
    for (const [seed, u, v, Hh, R0, nm] of [[3, -21.5, -80.8, 10, 4.4, 'oak'], [13, -28.8, -27.5, 12, 4.6, 'magnolia'], [17, -27.6, -38.5, 9, 2.7, 'evergreen']]) {
      const o = broadleaf(seed, { H: Hh, R0 }), m = [M(u, H(u, v), v, R() * 6.28)];
      inst(o.bark, mats.conBark, m, 'esp_' + nm + '_bark'); inst(o.core, coreOak, m, 'esp_' + nm + '_core'); inst(o.cards, leaf, m, 'esp_' + nm + '_cards');
    }
    const bareBark = tp('bark_pale', 1, 0xb3aca2, { roughness: 0.9 });
    for (const [seed, u, v, Hh, R0, y0] of [[4, 14.6, -93.6, 12.0, 3.6, 0.17], [6, -11.0, -108.6, 9.0, 4.0, 0.07], [8, -24.5, -108.6, 9.5, 4.2, 0.07]]) {
      const t = bareTree(seed, { H: Hh, R0, trunkH: Hh > 11 ? 4.0 : 2.4 }), m = [M(u, H(u, v) + y0, v, R() * 6.28)];
      inst(t.bark, bareBark, m, 'esp_bare_bark'); inst(t.twig, mats.twig, m, 'esp_bare_twig');
    }
  }
  // ---- shrubs: junipers on the island and banks, darker mounded shrubs on the banks
  {
    const jun = [], dark = [];
    const scatter = (poly, step, fn) => { for (let u = -46; u < 36; u += step) for (let v = -122; v < -18; v += step) { const pu = u + (R() - 0.5) * step * 0.8, pv = v + (R() - 0.5) * step * 0.8; if (inPoly(pu, pv, poly)) fn(pu, pv); } };
    scatter(JUN_BED, 1.2, (u, v) => jun.push(M(u, H(u, v) + 0.15, v, R() * 6.28, 0.9 + R() * 0.4, 0.45 + R() * 0.2, 0.9 + R() * 0.4)));
    const okW = (u, v) => !(v > STAIR_W.vLand - 0.6 && v < -43.0 && u > STAIR_W.u0 - 0.6);
    scatter([[-24.0, -19.2], [-20.0, -19.2], [-20.0, -76.0], [-24.0, -76.0]], 1.15, (u, v) => { if (okW(u, v)) (R() < 0.6 ? jun : dark).push(M(u, bankY(u, v) - 0.05, v, R() * 6.28, 1.0 + R() * 0.6, 0.5 + R() * 0.4, 1.0 + R() * 0.6)); });
    const okN = (u, v) => !(u > STEPS_N.u0 - 1.2 && u < STEPS_N.u1 + 1.2) && Math.hypot(u + 6.5, v + 81.0) > 2.0 && Math.hypot(u + 12.6, v + 82.2) > 2.0 && Math.hypot(u + 21.5, v + 80.8) > 2.2;
    scatter([[-23.8, -76.8], [16.1, -76.8], [16.1, -82.4], [-23.8, -82.4]], 1.3, (u, v) => { if (okN(u, v)) (R() < 0.6 ? dark : jun).push(M(u, bankY(u, v) - 0.05, v, R() * 6.28, 1.0 + R() * 0.5, 0.6 + R() * 0.5, 1.0 + R() * 0.5)); });
    inst(shrubMound(3, 1), mats.juniper, jun, 'esp_junipers');
    inst(shrubMound(8, 1), mats.shrub, dark, 'esp_shrubs');
  }

  // ---------------------------------------------------------------- night lighting
  if (DARK) {
    const k = NIGHT ? 1 : 0.45;
    for (const [u, v] of [[16.7, -82.0], [16.7, -42.0], [-18.5, -100.5], [-0.8, -103.6], [-7.0, -84.7], [3.2, -84.7]]) {
      const pl = new THREE.PointLight(0xffc98a, 16 * k, 16, 1.8); pl.position.set(u, H(u, v) + 4.2, v); grp.add(pl);
    }
  }

  root.updateMatrixWorld(true);
  root.userData.triangles = Math.round(tris);
  window.__espInfo = { PL, LG, tris: Math.round(tris), treesRemoved };
  console.log('[esplanade opus] PL', PL, 'grove level', LG, 'triangles ~', Math.round(tris), 'old tree triangles removed', treesRemoved);
  // surfaces exactly in the plane of another one: the front one is drawn over the back one (see trees/zbias.js, opus/NOTES.md)
  zbias(root, { esp_asphalt: 1, esp_conc: 2, esp_stepBrick: 1, esp_mulch: 3, esp_junipers: 4, esp_shrubs: 4, esp_markW: 3, esp_markB: 3, esp_markR: 3, esp_bin: 2, esp_plane_twigs_0: 1, esp_plane_twigs_1: 1, esp_plane_twigs_2: 1, esp_plane_twigs_3: 1 });
  return root;
}
