// Central campus grounds, UC Berkeley: the open spaces between the buildings from Moffitt/Doe to LeConte/Campbell and from
// Memorial Glade/Evans to Sather Gate/Sproul Plaza - walks at their real widths and materials (asphalt, concrete, brick,
// pavers, decomposed granite), plazas, planting beds, woodland floor, walls, hedges and the outdoor stairs (step counts,
// widths, cheek walls, handrails), stoops up to building entrances.
// opus model. The layout (data.js) is generated offline from OpenStreetMap vector geometry (walks buffered to one measured
// width each, junctions filleted, OSM areas and hand-traced plazas) by opus/gen/*.py; see opus/NOTES.md. Surfaces are draped exactly on the map's terrain grid (every piece is cut along the
// terrain's own triangle edges), so they never sink into it or float above it.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { SURF, CARVE, STAIRS, WALLS, HEDGES, FENCES } from './data.js?v=8';
import { brickPaverTex, dgTex, mulchTex, litterTex, paverTex, asphaltTex } from './tex.js?v=2';
import { envGradient, envNight } from '../doe/tex.js?v=2';
import { liftFor, slabSides, sideMaterial, stairEnd, roadMaterials, groundKerbs, ROAD, SLAB_CLASS } from '../lib/slab.js?v=3';
import { fenceTex } from '../groundsse/tex.js?v=2';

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

// is the triangle (terrain-cell units) within TOL of the terrain at its sample points? then it needs no cutting
const TOL = 0.006;
function flat(tr, T) {
  const w = tr.map(([u, v]) => { const x = T.x0 + u * T.dx, z = T.z0 + v * T.dz; return [x, z, T.H(x, z)]; });
  for (const [a, b] of [[1 / 3, 1 / 3], [0.5, 0.5], [0.5, 0], [0, 0.5], [0.15, 0.15], [0.7, 0.15], [0.15, 0.7]]) {
    const c = 1 - a - b, x = w[0][0] * c + w[1][0] * a + w[2][0] * b, z = w[0][1] * c + w[1][1] * a + w[2][1] * b;
    if (Math.abs(T.H(x, z) - (w[0][2] * c + w[1][2] * a + w[2][2] * b)) > TOL) return false;
  }
  return true;
}

function b64i16(s) {
  const bin = atob(s), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new Int16Array(u8.buffer);
}

// polygons (blob) -> one non-indexed geometry draped on the terrain + lift (metres, or a function of x, z: the slab tops),
// world-planar uv / uvSize metres; the decoded rings go to rings_out when given (the slab side faces follow them)
function drape(blob, T, lift, uvSize, rings_out) {
  const a = b64i16(blob), pos = [], nor = [], uv = [], nrm = [0, 0, 0], lf = typeof lift === 'function' ? lift : () => lift;
  let k = 0;
  const nPoly = a[k++];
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
  for (let p = 0; p < nPoly; p++) {
    const nR = a[k++];
    if (!nR) continue;
    const rings = [];
    for (let r = 0; r < nR; r++) {
      const n = a[k++], pts = [];
      for (let i = 0; i < n; i++) { pts.push(new THREE.Vector2(a[k] / 100, a[k + 1] / 100)); k += 2; }   // Int16 centimetres
      rings.push(pts);
    }
    const contour = rings[0], holes = rings.slice(1);
    let tris;
    try { tris = THREE.ShapeUtils.triangulateShape(contour, holes); } catch (e) { continue; }
    if (rings_out) rings_out.push(rings.map((r) => r.map((q) => [q.x, q.y])));
    const all = contour.concat(...holes).map((q) => [(q.x - T.x0) / T.dx, (q.y - T.z0) / T.dz]);
    for (const [i, j, l] of tris) {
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
// the ground looks the same by day, dusk and night: built once, later calls hand out new groups sharing geometries and materials
export async function build(THREE_, ctx) {
  if (!CACHE) CACHE = await buildOnce(THREE_, ctx);
  const g = new THREE.Group(); g.name = CACHE.name; g.userData.triangles = CACHE.userData.triangles;
  CACHE.traverse((o) => { if (o.isMesh) { const m = new THREE.Mesh(o.geometry, o.material); m.name = o.name; m.receiveShadow = o.receiveShadow; m.castShadow = o.castShadow; m.userData.noShadow = o.userData.noShadow; g.add(m); } });
  return g;
}
async function buildOnce(THREE_, ctx) {
  const t0 = performance.now();
  const T_ = ctx.time || 'day', NIGHT = T_ === 'night';
  const root = new THREE.Group(); root.name = 'grounds_opus';
  if (!ctx.terrain) { console.warn('[grounds] no terrain layer in ctx'); return root; }
  const T = terrainGrid(ctx.terrain);

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const tp = (name, color, o = {}) => { const t = ctx.texPair(name); return std({ map: t.albedo, normalMap: t.normal, color, roughness: 0.92, ...o }); };
  // each material has its own polygon offset (higher priority = more negative), so the mm-wide seams where two materials overlap after rounding resolve the same way everywhere
  const off = (u) => ({ polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: u });
  const mats = {
    asphalt: std({ map: asphaltTex(), roughness: 0.95, ...off(-2) }),
    concrete: tp('path_light', 0xe6e2da, off(-3)),
    brick: std({ map: brickPaverTex(), roughness: 0.9, ...off(-5) }),
    pavers: std({ map: paverTex(), roughness: 0.88, ...off(-5) }),
    dg: std({ map: dgTex(), roughness: 1, ...off(-4) }),
    wood: tp('wood_cedar', 0xb8a890, { roughness: 0.9, ...off(-6) }),
    mulch: std({ map: mulchTex(), roughness: 1, ...off(-2) }),
    ground: std({ map: litterTex(), roughness: 1, color: 0xd8d8d0, ...off(-1) }),
    step: tp('light_concrete', 0xe8e5de),
    stepBrick: tp('red_brick', 0xd9b0a4, { roughness: 0.88 }),
    wall: tp('light_concrete', 0xdedad2),
    hedge: tp('foliage_oak', 0x5e7a50, { roughness: 1 }),
    rail: std({ color: 0x3a3d3f, metalness: 0.6, roughness: 0.45, envMap: env, envMapIntensity: 0.6 }),
    fence: std({ color: 0x24282a, metalness: 0.5, roughness: 0.55, envMap: env, envMapIntensity: 0.4 }),
    fenceMesh: std({ map: fenceTex(), color: 0x24282a, side: THREE.DoubleSide, alphaTest: 0.5, metalness: 0.5, roughness: 0.55, envMap: env, envMapIntensity: 0.4 }),
  };
  // the texPair textures repeat once per world unit; scale them to their real size through uvSize below
  const UVS = { asphalt: 4, concrete: 2.5, brick: 1.6, pavers: 1.8, dg: 2, wood: 2, mulch: 2, ground: 3 };
  // car roads: the roads module's dark asphalt, kerbs and paint (../lib/slab.js, lib/gen/roadsplit.py)
  Object.assign(mats, roadMaterials(ctx)); UVS.road = UVS.paint = ROAD.UV;
  // the woodland floor lies 3.2 cm over the terrain; every paved layer, dg and the beds are raised slabs (../lib/slab.js, SLAB.md):
  // their tops follow one height field shared by all the ground modules, with side faces where they meet lawn or terrain
  const LIFT = { ground: 0.032 };
  LIFT.road = ROAD.LIFT; LIFT.paint = ROAD.PAINT_LIFT;

  // ---------------------------------------------------------------- draped surfaces
  let tris = 0;
  const surf = new THREE.Group(); surf.name = 'grounds_surfaces'; root.add(surf);
  const slabs = [];
  for (const [k, blob] of Object.entries(SURF)) {
    if (!mats[k]) continue;
    const rings = SLAB_CLASS[k] ? [] : null;
    const g = drape(blob, T, liftFor(k, LIFT[k] ?? 0.03), UVS[k] ?? 2, rings);
    const m = new THREE.Mesh(g, mats[k]); m.name = 'grounds_' + k; m.receiveShadow = true; m.castShadow = false; m.userData.noShadow = true;
    surf.add(m); tris += g.attributes.position.count / 3;
    if (rings) slabs.push({ key: k, cls: SLAB_CLASS[k], polys: rings, geo: g, uvSize: UVS[k] ?? 2 });
  }
  // slab side faces; across the area's border (x -305 / 185, z -230 / 240) the neighbour module's slab continues
  const inBox = (x, z) => x > -304.99 && x < 184.99 && z > -229.99 && z < 239.99;
  const tSide = performance.now();
  for (const [k, g] of slabSides(T, slabs, inBox)) {
    const m = new THREE.Mesh(g, sideMaterial(mats[k])); m.name = 'grounds_' + k + '_side'; m.receiveShadow = true; m.castShadow = false; m.userData.noShadow = true;
    surf.add(m); tris += g.attributes.position.count / 3;
  }
  const sideMs = Math.round(performance.now() - tSide);
  const kg = groundKerbs('grounds', T);
  if (kg) { const km = new THREE.Mesh(kg, mats.kerb); km.name = 'grounds_kerb'; km.receiveShadow = true; km.castShadow = false; km.userData.noShadow = true; surf.add(km); tris += kg.attributes.position.count / 3; }
  const tSurf = performance.now() - t0;
  if (/gcheck/.test(location.search)) gCheck(THREE, surf, T, ctx);

  // ---------------------------------------------------------------- stairs
  const G = new Geo();
  const RAIL_H = 0.9;
  for (let s of STAIRS) {
    const L = polyLen(s.pts), n = Math.max(1, s.n), w = s.w;
    if (L < 0.3) continue;
    // an end standing on the ground lands on the slab top (an end at a door or terrace level keeps its height)
    const e0 = s.pts[0], e1 = s.pts[s.pts.length - 1];
    s = { ...s, y0: stairEnd(T, e0[0], e0[1], s.y0), y1: stairEnd(T, e1[0], e1[1], s.y1) };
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
      // the pickets (every 0.12 m): one double-sided plane with an alpha-tested bar texture, uv in metres
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]), g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([p[0], hp + 0.1, p[1], q[0], hq + 0.1, q[1], q[0], hq + fc.h, q[1], p[0], hp + 0.1, p[1], q[0], hq + fc.h, q[1], p[0], hp + fc.h, p[1]], 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, l, 0, l, fc.h - 0.1, 0, 0, l, fc.h - 0.1, 0, fc.h - 0.1], 2));
      g.computeVertexNormals(); G.add('fenceMesh', g);
    });
  }
  tris += G.build(mats, root, 'grounds_');

  root.updateMatrixWorld(true);
  root.userData.triangles = Math.round(tris);
  const ms = Math.round(performance.now() - t0);
  window.__groundsInfo = { tris: Math.round(tris), ms, surfaceMs: Math.round(tSurf), sideMs, stairs: STAIRS.length };
  if (/lab\.html/.test(location.pathname)) { const pre = document.createElement('pre'); pre.id = 'groundsInfo'; pre.hidden = true; pre.textContent = JSON.stringify(window.__groundsInfo); document.body.appendChild(pre); }
  console.log('[grounds opus] triangles', Math.round(tris), 'build ms', ms, '(surfaces', Math.round(tSurf), 'ms)');
  return root;
}

// dev check (?gcheck=1, gstep=m, gbox=x0,x1,z0,z1): ray-cast a grid over the area onto the draped surfaces: hits within 3 cm of each other
// (z-fighting / overlap), below the terrain, more than 20 cm above it (the slabs stand 5-14 cm); then, once the other modules have built, against them
function gCheck(THREE, surf, T, ctx) {
  const P = new URLSearchParams(location.search);
  const meshes = []; surf.traverse((m) => { if (m.isMesh) { if (m.geometry.computeBoundsTree) m.geometry.computeBoundsTree(); meshes.push(m); } });
  surf.updateMatrixWorld(true);
  const rc = new THREE.Raycaster(), dir = new THREE.Vector3(0, -1, 0), org = new THREE.Vector3();
  const step = +(P.get('gstep') || 2);
  const [X0, X1, Z0, Z1] = (P.get('gbox') || '-305,185,-230,240').split(',').map(Number);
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
    if (ys.length > 1) { multi++; if (ys[1] - ys[0] < 0.03) { flush++; if (ex.flush.length < 10) ex.flush.push([x, z, +(ys[1] - ys[0]).toFixed(3)]); } }
    if (ys[0] < gy - 0.002) { under++; if (ex.under.length < 10) ex.under.push([x, z, +(ys[0] - gy).toFixed(3)]); }
    if (ys[ys.length - 1] > gy + 0.2) { over++; if (ex.over.length < 10) ex.over.push([x, z, +(ys[ys.length - 1] - gy).toFixed(3)]); }
  }
  window.__gCheck = { step, sampled: n, multi, flush, under, over, ex };
  setTimeout(() => {
    const others = []; for (const c of ctx.scene.children) if (c.name && c.name !== 'grounds_opus' && /opus|roads|streets|creek|grounds/.test(c.name)) c.traverse((m) => { if (m.isMesh && !m.isInstancedMesh) { if (m.geometry.computeBoundsTree && !m.geometry.boundsTree) m.geometry.computeBoundsTree(); m.userData.gRoot = c.name; others.push(m); } });
    let cross = 0, nOther = 0; const exc = [], by = {};
    for (const [x, z, gy, mine] of samples) {
      org.set(x, gy + 3, z); rc.set(org, dir); rc.far = 6;
      const ys = []; for (const m of others) for (const h of rc.intersectObject(m, false)) ys.push([h.point.y, m.userData.gRoot + '/' + m.name]);
      if (!ys.length) continue; nOther++;
      const hit = ys.filter(([y]) => mine.some((m2) => Math.abs(y - m2) < 0.03));
      if (hit.length) { cross++; by[hit[0][1]] = (by[hit[0][1]] || 0) + 1; if (exc.length < 30) exc.push([+x.toFixed(1), +z.toFixed(1), hit[0][1]]); }
    }
    window.__gCheck.cross = { others: others.length, sharedPoints: nOther, flushWithOthers: cross, by, ex: exc };
    window.__gCheckDone = JSON.stringify(window.__gCheck);
    console.log('[grounds check]', window.__gCheckDone);
  }, +(P.get('gwait') || 8000));
}
