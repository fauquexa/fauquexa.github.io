// Grounds of the west side of campus, UC Berkeley (x < -305, plus the strips x -305..-232 at z > 240 and x -305..-262 at z < -230): sidewalks,
// footways, lawns, planting beds, stairs, walls, the sports grounds. opus model; the layout (data.js) is generated offline from OpenStreetMap + aerial imagery by opus/gen/make.py
// (see opus/NOTES.md). Same method and materials as landmarks/grounds (central campus): every surface is draped exactly on the
// terrain grid, the old site-layer paths and plazas are carved away inside the listed regions.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { SURF, CARVE, STAIRS, WALLS, HEDGES, FENCES, BOLLARDS, FOUNTAINS } from './data.js?v=2';
import { brickPaverTex, dgTex, mulchTex, litterTex, paverTex, asphaltTex, plazaTex, settTex, lawnTex, trackTex, courtTex, turfTex, whiteTex, chainTex } from './tex.js?v=2';
import { envGradient, envNight } from '../doe/tex.js?v=2';
import { liftFor, slabSides, sideMaterial, stairEnd, roadMaterials, groundKerbs, ROAD, inArea, SLAB_CLASS } from '../lib/slab.js?v=3';

// The old campus model's paths, stairs and terraces (site layer) are removed inside the central area, minus the other
// hand-built models (Doe, Bancroft, Main Stacks, Campanile, Esplanade, Physics) and the Strawberry Creek corridor.
export const carveRegions = CARVE.map((poly) => ({ poly, aboveY: -50, layers: ['site'] }));

// ------------------------------------------------------------------ terrain: the map's regular grid, read from ctx.terrain
function terrainGrid(root) {
  root.updateMatrixWorld(true);
  const v = new THREE.Vector3(), P = [];
  root.traverse((m) => {
    if (!m.isMesh) return;
    const pos = m.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld); P.push(v.x, v.y, v.z); }
  });
  const n = P.length / 3, xs = new Float64Array(n), zs = new Float64Array(n);
  for (let i = 0; i < n; i++) { xs[i] = P[3 * i]; zs[i] = P[3 * i + 2]; }
  xs.sort(); zs.sort();
  const uniq = (a) => { let c = 1; for (let i = 1; i < a.length; i++) if (a[i] - a[i - 1] > 0.5) c++; return c; };
  const nx = uniq(xs), nz = uniq(zs), x0 = xs[0], z0 = zs[0], dx = (xs[n - 1] - x0) / (nx - 1), dz = (zs[n - 1] - z0) / (nz - 1);
  const Hg = new Float32Array(nx * nz);
  for (let i = 0; i < n; i++) {
    const ix = Math.round((P[3 * i] - x0) / dx), iz = Math.round((P[3 * i + 2] - z0) / dz);
    if (ix >= 0 && ix < nx && iz >= 0 && iz < nz) Hg[iz * nx + ix] = P[3 * i + 1];
  }
  // smooth vertex normals of the grid (central differences), interpolated for the draped surfaces
  const NX = new Float32Array(nx * nz), NZ = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = Hg[j * nx + Math.max(0, i - 1)], b = Hg[j * nx + Math.min(nx - 1, i + 1)], c = Hg[Math.max(0, j - 1) * nx + i], d = Hg[Math.min(nz - 1, j + 1) * nx + i];
    NX[j * nx + i] = -(b - a) / (2 * dx); NZ[j * nx + i] = -(d - c) / (2 * dz);
  }
  const cellOf = (x, z) => {
    const fx = (x - x0) / dx, fz = (z - z0) / dz;
    const i = Math.min(nx - 2, Math.max(0, Math.floor(fx))), j = Math.min(nz - 2, Math.max(0, Math.floor(fz)));
    return [i, j, fx - i, fz - j];
  };
  const H = (x, z) => {
    const [i, j, s, t] = cellOf(x, z), k = j * nx + i;
    const h00 = Hg[k], h10 = Hg[k + 1], h01 = Hg[k + nx], h11 = Hg[k + nx + 1];
    return s + t <= 1 ? h00 + s * (h10 - h00) + t * (h01 - h00) : h11 + (1 - s) * (h01 - h11) + (1 - t) * (h10 - h11);
  };
  const N = (x, z, out) => {
    const [i, j, s, t] = cellOf(x, z), k = j * nx + i, w00 = (1 - s) * (1 - t), w10 = s * (1 - t), w01 = (1 - s) * t, w11 = s * t;
    const gx = NX[k] * w00 + NX[k + 1] * w10 + NX[k + nx] * w01 + NX[k + nx + 1] * w11, gz = NZ[k] * w00 + NZ[k + 1] * w10 + NZ[k + nx] * w01 + NZ[k + nx + 1] * w11;
    const l = Math.hypot(gx, 1, gz); out[0] = gx / l; out[1] = 1 / l; out[2] = gz / l; return out;
  };
  return { H, N, x0, z0, dx, dz };
}

// convex polygon (in terrain-cell units) cut along every integer level of f -> pieces
function cutFamily(polys, f) {
  const out = [];
  for (let cur of polys) {
    let lo = Infinity, hi = -Infinity;
    for (const p of cur) { const v = f(p); if (v < lo) lo = v; if (v > hi) hi = v; }
    for (let k = Math.floor(lo + 1e-7) + 1; k < hi - 1e-7; k++) {
      const A = [], B = [], n = cur.length;
      for (let i = 0; i < n; i++) {
        const p = cur[i], q = cur[(i + 1) % n], fp = f(p) - k, fq = f(q) - k;
        if (fp <= 0) A.push(p);
        if (fp >= 0) B.push(p);
        if ((fp < 0 && fq > 0) || (fp > 0 && fq < 0)) { const t = fp / (fp - fq); const r = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; A.push(r); B.push(r); }
      }
      if (A.length >= 3) out.push(A);
      cur = B;
      if (cur.length < 3) break;
    }
    if (cur.length >= 3) out.push(cur);
  }
  return out;
}
const fU = (p) => p[0], fW = (p) => p[1], fUW = (p) => p[0] + p[1];

// is the triangle (terrain-cell units) within TOL of the terrain at its sample points?
const TOL = 0.008;
function flat(tr, T) {
  const w = tr.map(([u, v]) => { const x = T.x0 + u * T.dx, z = T.z0 + v * T.dz; return [x, z, T.H(x, z)]; });
  for (const [a, b] of [[1 / 3, 1 / 3], [0.5, 0.5], [0.5, 0], [0, 0.5], [0.15, 0.15], [0.7, 0.15], [0.15, 0.7]]) {
    const c = 1 - a - b, x = w[0][0] * c + w[1][0] * a + w[2][0] * b, z = w[0][1] * c + w[1][1] * a + w[2][1] * b;
    if (Math.abs(T.H(x, z) - (w[0][2] * c + w[1][2] * a + w[2][2] * b)) > TOL) return false;
  }
  return true;
}
// polygons ([outer, hole...] rings of [x, z]) -> one non-indexed geometry draped on the terrain + lift, world-planar uv
function drape(polys, T, lift, uvSize) {
  const lf = typeof lift === 'function' ? lift : () => lift;   // metres, or a function of (x, z): the slab tops (../lib/slab.js)
  const pos = [], nor = [], uv = [], nrm = [0, 0, 0];
  const emit = (P) => {   // convex piece in cell units -> fan
    const W = P.map(([u, w]) => [T.x0 + u * T.dx, T.z0 + w * T.dz]);
    for (let i = 1; i < W.length - 1; i++) {
      let A = W[0], B = W[i], C = W[i + 1];
      const cy = (B[1] - A[1]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[1] - A[1]);
      if (Math.abs(cy) < 1e-6) continue;
      if (cy < 0) { const t = B; B = C; C = t; }
      for (const [x, z] of [A, B, C]) {
        pos.push(x, T.H(x, z) + lf(x, z), z);
        T.N(x, z, nrm); nor.push(nrm[0], nrm[1], nrm[2]);
        uv.push(x / uvSize, -z / uvSize);
      }
    }
  };
  for (const rings of polys) {
    const vr = rings.map((r) => r.map(([x, z]) => new THREE.Vector2(x, z)));
    const contour = vr[0], holes = vr.slice(1);
    let tris;
    try { tris = THREE.ShapeUtils.triangulateShape(contour, holes); } catch (e) { continue; }
    const all = contour.concat(...holes).map((q) => [(q.x - T.x0) / T.dx, (q.y - T.z0) / T.dz]);
    for (const [i, j, l] of tris) {
      // a triangle that already lies within TOL of the terrain is emitted as it is; the rest is cut exactly along the terrain's grid
      const tr = [all[i], all[j], all[l]];
      if (flat(tr, T)) { emit(tr); continue; }
      for (const P of cutFamily(cutFamily(cutFamily([tr], fU), fW), fUW)) emit(P);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeBoundingSphere();
  return g;
}

// ------------------------------------------------------------------ batching of the built parts (stairs, walls, hedges)
class Geo {
  constructor() { this.parts = new Map(); }
  add(key, g) { if (!this.parts.has(key)) this.parts.set(key, []); this.parts.get(key).push(g); }
  // oriented box: centre (x, z), along direction (dx, dz) unit, length L, width W, from y0 to y1
  obox(key, x, z, dx, dz, L, W, y0, y1, uvs = 1) {
    const g = new THREE.BoxGeometry(L, y1 - y0, W).toNonIndexed();
    const m = new THREE.Matrix4().makeRotationY(Math.atan2(-dz, dx)).setPosition(x, (y0 + y1) / 2, z);
    g.applyMatrix4(m);
    worldUV(g, uvs); this.add(key, g);
  }
  build(mats, group, prefix) {
    let tris = 0;
    for (const [k, list] of this.parts) {
      if (!mats[k]) { console.warn('[grounds] no material', k); continue; }
      const g = mergeGeometries(list, false); g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, mats[k]); mesh.name = prefix + k; mesh.receiveShadow = true; mesh.castShadow = true;
      group.add(mesh); tris += g.attributes.position.count / 3;
    }
    return tris;
  }
}
function worldUV(g, s = 1) {   // box-projected uv in metres from world positions
  const p = g.attributes.position, uv = g.attributes.uv, n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)), x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    if (ay >= ax && ay >= az) uv.setXY(i, x / s, z / s); else if (ax >= az) uv.setXY(i, z / s, y / s); else uv.setXY(i, x / s, y / s);
  }
}
// sloped prism along a segment: from (ax, az) at heights [ya0, ya1] to (bx, bz) at [yb0, yb1], thickness t (cheek walls, rails)
function slab(ax, az, bx, bz, ya0, ya1, yb0, yb1, t) {
  const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 1, nx = -dz / L * t / 2, nz = dx / L * t / 2;
  const V = [[ax - nx, ya0, az - nz], [ax + nx, ya0, az + nz], [bx + nx, yb0, bz + nz], [bx - nx, yb0, bz - nz],
    [ax - nx, ya1, az - nz], [ax + nx, ya1, az + nz], [bx + nx, yb1, bz + nz], [bx - nx, yb1, bz - nz]];
  const F = [[4, 5, 6, 7], [3, 2, 1, 0], [0, 1, 5, 4], [2, 3, 7, 6], [1, 2, 6, 5], [3, 0, 4, 7]];
  const pos = [];
  for (const [a, b, c, d] of F) for (const i of [a, b, c, a, c, d]) pos.push(...V[i]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
  g.computeVertexNormals(); return g;
}

// vertical panel (two triangles) between p and q, from heights a0,b0 (bottom) to a1,b1 (top); uv in metres / 0.5 for the chain-link texture
function panel(p, q, a0, b0, a1, b1) {
  const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
  const pos = [p[0], a0, p[1], q[0], b0, q[1], q[0], b1, q[1], p[0], a0, p[1], q[0], b1, q[1], p[0], a1, p[1]];
  const u1 = L / 0.5, v0 = a0 / 0.5, v1 = a1 / 0.5, v0b = b0 / 0.5, v1b = b1 / 0.5;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, v0, u1, v0b, u1, v1b, 0, v0, u1, v1b, 0, v1], 2));
  g.computeVertexNormals(); return g;
}
// polyline helpers
function polyLen(pts) { let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return L; }
function at(pts, s) {   // point and unit direction at arc length s
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (s <= l || i === pts.length - 1) { const t = Math.min(1, Math.max(0, s / (l || 1))); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, (b[0] - a[0]) / (l || 1), (b[1] - a[1]) / (l || 1)]; }
    s -= l;
  }
  return [pts[0][0], pts[0][1], 1, 0];
}

let CACHE = null;
// the ground looks the same by day, dusk and night: build once, hand out new groups that share geometries and materials
export async function build(THREE_, ctx) {
  if (!CACHE) CACHE = await buildOnce(THREE_, ctx);
  const g = new THREE.Group(); g.name = CACHE.name; g.userData.triangles = CACHE.userData.triangles;
  CACHE.traverse((o) => { if (o.isMesh) { const m = new THREE.Mesh(o.geometry, o.material); m.name = o.name; m.receiveShadow = o.receiveShadow; m.castShadow = o.castShadow; m.userData.noShadow = o.userData.noShadow; g.add(m); } });
  return g;
}
async function buildOnce(THREE_, ctx) {
  const t0 = performance.now();
  const T_ = ctx.time || 'day', NIGHT = T_ === 'night';
  const root = new THREE.Group(); root.name = 'groundsw_opus';
  if (!ctx.terrain) { console.warn('[grounds] no terrain layer in ctx'); return root; }
  const T = terrainGrid(ctx.terrain);

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const tp = (name, color, o = {}) => { const t = ctx.texPair(name); return std({ map: t.albedo, normalMap: t.normal, color, roughness: 0.92, ...o }); };
  const ground = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 };
  const mats = {
    asphalt: std({ map: asphaltTex(), roughness: 0.95, ...ground }),
    concrete: tp('path_light', 0xe6e2da, ground),
    plaza: std({ map: plazaTex(), roughness: 0.92, ...ground }),
    sett: std({ map: settTex(), roughness: 0.9, ...ground }),
    lawn: std({ map: lawnTex(), roughness: 1, ...ground }),
    water: std({ color: 0x4f7f8f, roughness: 0.08, metalness: 0.1, envMap: env, envMapIntensity: 0.9 }),
    brick: std({ map: brickPaverTex(), color: 0xf2cdbd, roughness: 0.9, ...ground }),
    bed: std({ map: mulchTex(), roughness: 1, ...ground }),
    dirt: std({ map: dgTex(), color: 0xc8a070, roughness: 1, ...ground }),
    turf: std({ map: turfTex(), roughness: 1, ...ground }),
    track: std({ map: trackTex(), roughness: 0.9, ...ground }),
    court: std({ map: courtTex([52, 78, 150]), roughness: 0.8, ...ground }),
    courtg: std({ map: courtTex([58, 104, 76]), roughness: 0.8, ...ground }),
    pool: std({ color: 0x3fa6c4, roughness: 0.12, metalness: 0.05, envMap: env, envMapIntensity: 0.8, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }),
    line: std({ map: whiteTex(), roughness: 0.7, ...ground }),
    pavers: std({ map: paverTex(), roughness: 0.88, ...ground }),
    dg: std({ map: dgTex(), roughness: 1, ...ground }),
    wood: tp('wood_cedar', 0xb8a890, { roughness: 0.9, ...ground }),
    mulch: std({ map: mulchTex(), roughness: 1, ...ground }),
    ground: std({ map: litterTex(), roughness: 1, color: 0xd8d8d0, ...ground }),
    step: tp('light_concrete', 0xe8e5de),
    stepBrick: tp('red_brick', 0xd9b0a4, { roughness: 0.88 }),
    wall: tp('light_concrete', 0xdedad2),
    hedge: tp('foliage_oak', 0x5e7a50, { roughness: 1 }),
    rail: std({ color: 0x3a3d3f, metalness: 0.6, roughness: 0.45, envMap: env, envMapIntensity: 0.6 }),
    chain: std({ map: chainTex(), transparent: false, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.3 }),
    fence: std({ color: 0x24282a, metalness: 0.5, roughness: 0.55, envMap: env, envMapIntensity: 0.4 }),
  };
  if (/gwdebug/.test(location.search)) { const C = { lawn: 0x00ff00, bed: 0x804000, dg: 0xffff00, concrete: 0xff00ff, plaza: 0xff8800, asphalt: 0x0000ff, pavers: 0x00ffff, brick: 0xff0000, turf: 0x00aa00, track: 0xaa5500, court: 0x0000aa, courtg: 0x006600, line: 0xffffff, dirt: 0x886600 }; for (const k in C) if (mats[k]) { mats[k].map = null; mats[k].normalMap = null; mats[k].color.set(C[k]); } }
  // the texPair textures repeat once per world unit; scale them to their real size through uvSize below
  const UVS = { pool: 3, bed: 2, dirt: 2, turf: 5, track: 4, court: 4, courtg: 4, line: 1, plaza: 3, sett: 1.6, lawn: 3, asphalt: 4, concrete: 2.5, brick: 1.6, pavers: 1.8, dg: 2, wood: 2, mulch: 2, ground: 3 };
  // car roads: the roads module's dark asphalt, kerbs and paint (../lib/slab.js, lib/gen/roadsplit.py)
  Object.assign(mats, roadMaterials(ctx)); UVS.road = UVS.paint = ROAD.UV;
  const LIFT = { pool: 0.018, bed: 0.02, dirt: 0.022, turf: 0.016, track: 0.024, court: 0.034, courtg: 0.034, line: 0.04, plaza: 0.028, sett: 0.034, lawn: 0.012, asphalt: 0.025, concrete: 0.03, brick: 0.032, pavers: 0.032, dg: 0.022, wood: 0.05, mulch: 0.02, ground: 0.015 };
  LIFT.road = ROAD.LIFT; LIFT.paint = ROAD.PAINT_LIFT;

  // ---------------------------------------------------------------- draped surfaces
  let tris = 0;
  const surf = new THREE.Group(); surf.name = 'grounds_surfaces'; root.add(surf);
  // paved layers, dg and beds are raised slabs (../lib/slab.js, SLAB.md) with side faces where they meet lawn or terrain
  const slabs = [];
  for (const [k, polys] of Object.entries(SURF)) {
    if (!mats[k] || !polys.length) continue;
    const g = drape(polys, T, k === 'line' ? (x, z) => liftFor('court', 0)(x, z) + 0.006 : liftFor(k, LIFT[k] ?? 0.03), UVS[k] ?? 2);
    const m = new THREE.Mesh(g, mats[k]); m.name = 'grounds_' + k; m.receiveShadow = true; m.castShadow = false; m.userData.noShadow = true;
    surf.add(m); tris += g.attributes.position.count / 3; (window.__gwBy = window.__gwBy || {})[k] = Math.round(g.attributes.position.count / 3);
    if (SLAB_CLASS[k]) slabs.push({ key: k, cls: SLAB_CLASS[k], polys, geo: g, uvSize: UVS[k] ?? 2 });
  }
  const tSide = performance.now();
  for (const [k, g] of slabSides(T, slabs, inArea('groundsw'))) {
    const m = new THREE.Mesh(g, sideMaterial(mats[k])); m.name = 'grounds_' + k + '_side'; m.receiveShadow = true; m.castShadow = false; m.userData.noShadow = true;
    surf.add(m); tris += g.attributes.position.count / 3;
  }
  const sideMs = Math.round(performance.now() - tSide);
  const kg = groundKerbs('groundsw', T);
  if (kg) { const km = new THREE.Mesh(kg, mats.kerb); km.name = 'grounds_kerb'; km.receiveShadow = true; km.castShadow = false; km.userData.noShadow = true; surf.add(km); tris += kg.attributes.position.count / 3; }
  const tSurf = performance.now() - t0;
  if (/gwcheck/.test(location.search)) gwCheck(THREE, surf, T, ctx);

  // ---------------------------------------------------------------- stairs
  const G = new Geo();
  const RAIL_H = 0.9;
  for (const s of STAIRS) {
    const L = polyLen(s.pts), w = s.w;
    if (L < 0.3) continue;
    const p0 = s.pts[0], p1 = s.pts[s.pts.length - 1];
    // both ends stand on the ground: they land on the slab tops
    s.y0 = stairEnd(T, p0[0], p0[1], T.H(p0[0], p0[1])); s.y1 = stairEnd(T, p1[0], p1[1], T.H(p1[0], p1[1]));
    const dy = Math.abs(s.y1 - s.y0);
    if (dy < 0.3 && !s.n) continue;       // practically level: the footway surface covers it
    const n = Math.max(2, s.n || Math.round(dy / 0.165));
    if (s.n && dy < 0.12 * s.n) { /* tagged step count wins; treads shrink */ }
    const up = s.y1 >= s.y0, yLo = Math.min(s.y0, s.y1), rise = Math.abs(s.y1 - s.y0) / n;
    const key = s.mat === 'brick' ? 'stepBrick' : 'step';
    const base = yLo - 0.6;
    for (let i = 0; i < n; i++) {
      // step i counted from the bottom end; along the polyline from the start when it rises along it
      const sa = up ? L * i / n : L * (n - 1 - i) / n, sb = sa + L / n;
      const [x, z, dx, dz] = at(s.pts, (sa + sb) / 2);
      G.obox(key, x, z, dx, dz, L / n + 0.02, w, base, yLo + rise * (i + 1));
    }
    const top = up ? s.pts[s.pts.length - 1] : s.pts[0], prev = up ? at(s.pts, L - 0.01) : at(s.pts, 0.01);
    const yTop = Math.max(s.y0, s.y1);
    if (s.mode === 'stoop' || s.bld) {
      // landing at the top (against the building for an entrance stoop)
      const dx = up ? prev[2] : -prev[2], dz = up ? prev[3] : -prev[3], D = s.bld ? 1.6 : 1.2;
      G.obox(key, top[0] + dx * D / 2, top[1] + dz * D / 2, dx, dz, D, w + 0.4, base, yTop);
    }
    // cheek walls and handrails along both sides
    if (s.cheek || s.rail) {
      for (const side of [-1, 1]) {
        const off = side * (w / 2 + (s.cheek ? 0.15 : -0.12));
        for (let i = 1; i < s.pts.length; i++) {
          const a = s.pts[i - 1], b = s.pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (l < 0.05) continue;
          const nx = -(b[1] - a[1]) / l * off, nz = (b[0] - a[0]) / l * off;
          let sa = 0; for (let j = 1; j < i; j++) sa += Math.hypot(s.pts[j][0] - s.pts[j - 1][0], s.pts[j][1] - s.pts[j - 1][1]);
          const yA = s.y0 + (s.y1 - s.y0) * (sa / L), yB = s.y0 + (s.y1 - s.y0) * ((sa + l) / L);
          if (s.cheek) {
            const ch = s.cheekH ?? 0.3;   // low cheek wall, or a solid balustrade (cheekH ~0.85) on the split entrance stairs
            G.add('wall', worldUVd(slab(a[0] + nx, a[1] + nz, b[0] + nx, b[1] + nz, base, yA + ch, base, yB + ch, 0.3)));
          }
          if (s.rail) {
            const k2 = s.cheek ? 0.3 : 0;
            G.add('rail', slab(a[0] + nx, a[1] + nz, b[0] + nx, b[1] + nz, yA + k2 + RAIL_H - 0.05, yA + k2 + RAIL_H, yB + k2 + RAIL_H - 0.05, yB + k2 + RAIL_H, 0.05));
            const np = Math.max(1, Math.round(l / 1.8));
            for (let p = 0; p <= np; p++) {
              const t = p / np, x = a[0] + nx + (b[0] - a[0]) * t, z = a[1] + nz + (b[1] - a[1]) * t, y = yA + (yB - yA) * t + k2;
              G.add('rail', slab(x - 0.02, z, x + 0.02, z, y - 0.1, y + RAIL_H, y - 0.1, y + RAIL_H, 0.04));
            }
          }
        }
      }
    }
  }
  function worldUVd(g) { worldUV(g, 1.5); return g; }

  // ---------------------------------------------------------------- walls, hedges, fences (following the ground)
  const along = (pts, step, fn) => {
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.ceil(l / step));
      for (let j = 0; j < k; j++) fn([a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k], [a[0] + (b[0] - a[0]) * (j + 1) / k, a[1] + (b[1] - a[1]) * (j + 1) / k]);
    }
  };
  for (const wl of WALLS) {
    along(wl.pts, 2.5, (p, q) => {
      const hp = T.H(p[0], p[1]), hq = T.H(q[0], q[1]);
      G.add('wall', worldUVd(slab(p[0], p[1], q[0], q[1], hp - 0.6, hp + wl.h, hq - 0.6, hq + wl.h, wl.t)));
      // coping
      G.add('wall', worldUVd(slab(p[0], p[1], q[0], q[1], hp + wl.h, hp + wl.h + 0.06, hq + wl.h, hq + wl.h + 0.06, wl.t + 0.08)));
    });
  }
  for (const hd of HEDGES) {
    along(hd.pts, 2.0, (p, q) => {
      const hp = T.H(p[0], p[1]), hq = T.H(q[0], q[1]);
      const g = slab(p[0], p[1], q[0], q[1], hp - 0.1, hp + hd.h, hq - 0.1, hq + hd.h, hd.w); worldUV(g, 1.6); G.add('hedge', g);
    });
  }
  for (const fc of FENCES) {
    along(fc.pts, 2.4, (p, q) => {
      const hp = T.H(p[0], p[1]), hq = T.H(q[0], q[1]);
      G.add('fence', slab(p[0], p[1], q[0], q[1], hp + fc.h - 0.05, hp + fc.h, hq + fc.h - 0.05, hq + fc.h, 0.05));
      G.add('fence', slab(p[0], p[1], q[0], q[1], hp + 0.1, hp + 0.15, hq + 0.1, hq + 0.15, 0.04));
      G.add('fence', slab(p[0] - 0.03, p[1], p[0] + 0.03, p[1], hp - 0.1, hp + fc.h, hp - 0.1, hp + fc.h, 0.06));
      G.add('chain', panel(p, q, hp + 0.1, hq + 0.1, hp + fc.h, hq + fc.h));
    });
  }
  // bollards (0.18 m steel posts, 0.9 m)
  for (const [bx, bz] of BOLLARDS) { const y = T.H(bx, bz); G.obox('fence', bx, bz, 1, 0, 0.18, 0.18, y - 0.05, y + 0.9); }
  // round fountain basins: a stone rim, a sunken water disc, an optional central jet
  const wtr = [];
  for (const f of FOUNTAINS) {
    const y = T.H(f.x, f.z), rim = f.rim ?? 0.45, seg = 40;
    const ring = new THREE.CylinderGeometry(f.r + 0.35, f.r + 0.35, rim + 0.3, seg, 1, true); ring.translate(f.x, y + (rim - 0.3) / 2, f.z);
    const top = new THREE.RingGeometry(f.r, f.r + 0.35, seg); top.rotateX(-Math.PI / 2); top.translate(f.x, y + rim, f.z);
    const inner = new THREE.CylinderGeometry(f.r, f.r, rim, seg, 1, true); inner.scale(-1, 1, 1); inner.translate(f.x, y + rim / 2 - 0.05, f.z);
    for (const g of [ring, top, inner]) { const ng = g.index ? g.toNonIndexed() : g; worldUV(ng, 1.5); G.add('wall', ng); }
    const disc = new THREE.CircleGeometry(f.r - 0.02, seg); disc.rotateX(-Math.PI / 2); disc.translate(f.x, y + rim - 0.14, f.z);
    G.add('water', disc.toNonIndexed());
    if (f.jet) { const j = new THREE.CylinderGeometry(0.1, 0.25, 0.9, 10); j.translate(f.x, y + rim, f.z); G.add('water', j.toNonIndexed()); }
  }
  const tG = G.build(mats, root, 'groundsw_'); tris += tG; console.log('[groundsw opus] by material', JSON.stringify(window.__gwBy), 'built parts', Math.round(tG));

  root.updateMatrixWorld(true);
  root.userData.triangles = Math.round(tris);
  const ms = Math.round(performance.now() - t0);
  window.__groundswInfo = { tris: Math.round(tris), ms, surfaceMs: Math.round(tSurf), stairs: STAIRS.length };
  if (/lab\.html/.test(location.pathname)) { const pre = document.createElement('pre'); pre.id = 'groundswInfo'; pre.hidden = true; pre.textContent = JSON.stringify(window.__groundswInfo); document.body.appendChild(pre); }
  console.log('[groundsw opus] triangles', Math.round(tris), 'build ms', ms, '(surfaces', Math.round(tSurf), 'ms)');
  return root;
}

// dev check (?gwcheck=1): ray-cast a grid over my area onto my draped surfaces: hits within 3 cm of each other (z-fighting / overlap),
// hits below the terrain, hits more than 5 cm above it; then (after the neighbours have built) the same against the other ground modules
function gwCheck(THREE, surf, T, ctx) {
  const P = new URLSearchParams(location.search);
  const meshes = []; surf.traverse((m) => { if (m.isMesh) { if (m.geometry.computeBoundsTree) m.geometry.computeBoundsTree(); meshes.push(m); } });
  surf.updateMatrixWorld(true);
  const rc = new THREE.Raycaster(), dir = new THREE.Vector3(0, -1, 0), org = new THREE.Vector3();
  const step = +(P.get('gwstep') || 3);
  const [X0, X1, Z0, Z1] = (P.get('gwbox') || '-806,-232,-505,429').split(',').map(Number);
  const samples = [];
  let n = 0, flush = 0, under = 0, over = 0, multi = 0; const ex = { flush: [], under: [], over: [] };
  for (let x0 = X0; x0 < X1; x0 += step) for (let z0 = Z0; z0 < Z1; z0 += step) {
    const x = x0 + 0.37, z = z0 + 0.41;
    const gy = T.H(x, z); org.set(x, gy + 3, z); rc.set(org, dir); rc.far = 6;
    const ys = [];
    for (const m of meshes) for (const h of rc.intersectObject(m, false)) ys.push(h.point.y);
    if (!ys.length) continue;
    samples.push([x, z, gy, ys.slice()]);
    n++; ys.sort((a, b) => a - b);
    if (ys.length > 1) { multi++; if (ys[1] - ys[0] < 0.03) { flush++; if (ex.flush.length < 8) ex.flush.push([x, z, +(ys[1] - ys[0]).toFixed(3)]); } }
    if (ys[0] < gy - 0.002) { under++; if (ex.under.length < 8) ex.under.push([x, z, +(ys[0] - gy).toFixed(3)]); }
    if (ys[ys.length - 1] > gy + 0.05) { over++; if (ex.over.length < 8) ex.over.push([x, z, +(ys[ys.length - 1] - gy).toFixed(3)]); }
  }
  window.__gwCheck = { step, sampled: n, multi, flush, under, over, ex };
  console.log('[groundsw check] own', JSON.stringify(window.__gwCheck));
  setTimeout(() => {
    const others = []; for (const c of ctx.scene.children) if (/^(roads|streets|creek|grounds|vlsb|esplanade)/.test(c.name) && c.name !== 'groundsw_opus') c.traverse((m) => { if (m.isMesh && !m.isInstancedMesh) { if (m.geometry.computeBoundsTree && !m.geometry.boundsTree) m.geometry.computeBoundsTree(); m.userData.gwRoot = c.name; others.push(m); } });
    let cross = 0, nOther = 0; const exc = [];
    for (const [x, z, gy, mine] of samples) {
      org.set(x, gy + 3, z); rc.set(org, dir); rc.far = 6;
      const ys = []; for (const m of others) for (const h of rc.intersectObject(m, false)) ys.push([h.point.y, m.userData.gwRoot + '/' + m.name]);
      if (!ys.length) continue; nOther++;
      const hit = ys.filter(([y]) => mine.some((m2) => Math.abs(y - m2) < 0.03));
      if (hit.length) { cross++; if (exc.length < 20) exc.push([+x.toFixed(1), +z.toFixed(1), hit[0][1]]); }
    }
    window.__gwCheck.cross = { others: others.length, sharedPoints: nOther, flushWithOthers: cross, ex: exc };
    console.log('[groundsw check] vs neighbours', JSON.stringify(window.__gwCheck.cross));
  }, 6000);
}
