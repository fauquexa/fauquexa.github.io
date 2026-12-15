// Memorial Glade walks in dark asphalt, and the service yard (parking lot) east of the glade road.
//  * walks: the grounds module draws the glade walks light (concrete / bleached asphalt); in reality they are dark asphalt (ref p13).
//    The grounds files are not touched: we take the same polygons (grounds/data.js SURF.concrete + SURF.asphalt), clip them to the
//    glade (WALK_BOXES), subdivide, drape them on the terrain 8 mm over the walk slab top and draw them in the roads' dark asphalt.
//    Layering: slab top (grounds, offset -2/-3) < this overlay (+8 mm, offset -3.5) < the three seals (superstitions: +98 mm over
//    the terrain, offset -4, renderOrder 2). The overlay is noCollide (the slab underneath is what you walk on).
//  * lot: asphalt floor, white stall lines and parked cars (the streets module's car models) in the yard at x -90..-47, z -177..-110.
import * as THREE from 'three';
import { SURF } from '../grounds/data.js?v=9';
import { asphaltTex } from '../grounds/tex.js?v=2';
import { slabLift, roadMaterials } from '../lib/slab.js?v=3';
import { carGeometries } from '../streets/vehicles.js';
import { rng } from '../doe/tex.js?v=2';

// rectangles [x0, z0, x1, z1] where the grounds' walks are recoloured (disjoint)
export const WALK_BOXES = [[-205, -146, -96, -74], [-96, -108, -62, -92]];

// the lot outline (from the aerial, ESRI z19: gravel/asphalt yard fenced on the west and north)
const LOT_PX = [[165, 322], [170, 290], [215, 235], [250, 200], [330, 190], [378, 222], [440, 232], [478, 300], [476, 352], [490, 420], [532, 470],
  [545, 560], [566, 600], [560, 650], [500, 700], [400, 715], [330, 700], [278, 640], [255, 570], [232, 505], [200, 432], [176, 382]];
export const LOT = LOT_PX.map(([px, py]) => [-110 + px / 8, -200 + py / 8]);
export const LOT_KILL_R = 1.2;   // trees of the map inside the lot (+ this margin) are removed by model.js

const b64i16 = (s) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new Int16Array(u.buffer); };
const inPoly = (x, z, P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { if ((P[i][1] > z) !== (P[j][1] > z) && x < (P[j][0] - P[i][0]) * (z - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; } return c; };
export const inLot = (x, z, m = 0) => inPoly(x, z, LOT) || (m > 0 && LOT.some(([a, b]) => Math.hypot(a - x, b - z) < m));

function clipRect(poly, [x0, z0, x1, z1]) {   // Sutherland-Hodgman against an axis-aligned rectangle
  const edges = [[0, 1, x0], [0, -1, -x1], [1, 1, z0], [1, -1, -z1]];
  for (const [ax, sg, lim] of edges) {
    const out = [], n = poly.length;
    for (let i = 0; i < n; i++) {
      const p = poly[i], q = poly[(i + 1) % n], dp = sg * p[ax] - lim, dq = sg * q[ax] - lim;
      if (dp >= 0) out.push(p);
      if ((dp > 0 && dq < 0) || (dp < 0 && dq > 0)) { const t = dp / (dp - dq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
    }
    poly = out; if (poly.length < 3) return null;
  }
  return poly;
}

// ---- the map's terrain grid and cutting along its triangle edges: copied from grounds/model.js (not exported there), so the
// overlay lies exactly on the same terrain triangles as the slab tops it covers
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


// triangle (world) -> convex pieces (world), each inside one terrain triangle
function cutWorld(T, tri) {
  const cell = tri.map(([x, z]) => [(x - T.x0) / T.dx, (z - T.z0) / T.dz]);
  return cutFamily(cutFamily(cutFamily([cell], fU), fW), fUW).map((P) => P.map(([u, w]) => [T.x0 + u * T.dx, T.z0 + w * T.dz]));
}

function polyTris(blob) {   // grounds blob -> [ [a, b, c], ... ] in world metres
  const a = b64i16(blob), out = []; let k = 0;
  const nPoly = a[k++];
  for (let p = 0; p < nPoly; p++) {
    const nR = a[k++]; if (!nR) continue;
    const rings = [];
    for (let r = 0; r < nR; r++) { const n = a[k++], pts = []; for (let i = 0; i < n; i++) { pts.push(new THREE.Vector2(a[k] / 100, a[k + 1] / 100)); k += 2; } rings.push(pts); }
    let tris; try { tris = THREE.ShapeUtils.triangulateShape(rings[0], rings.slice(1)); } catch (e) { continue; }
    const all = rings[0].concat(...rings.slice(1));
    for (const [i, j, l] of tris) out.push([[all[i].x, all[i].y], [all[j].x, all[j].y], [all[l].x, all[l].y]]);
  }
  return out;
}

export function buildWalks(ctx, add) {
  const T = terrainGrid(ctx.terrain), H = T.H;
  const pos = [], uv = [];
  const UVS = 5;   // roads' asphalt: texture repeat 1/5 on world metres
  const emit = (a, b, c) => {
    if ((b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) < 0) { const t = b; b = c; c = t; }   // up-facing winding
    for (const [x, z] of [a, b, c]) { pos.push(x, H(x, z) + slabLift(x, z, 'pave') + 0.008, z); uv.push(x, -z); }
  };
  for (const key of ['concrete', 'asphalt']) {
    for (const t of polyTris(SURF[key])) {
      for (const box of WALK_BOXES) {
        const c = clipRect(t, box); if (!c) continue;
        for (let i = 1; i < c.length - 1; i++) {
          const a = c[0], b = c[i], d = c[i + 1];
          if (Math.abs((b[1] - a[1]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[1] - a[1])) < 1e-5) continue;
          for (const P of cutWorld(T, [a, b, d])) for (let q = 1; q < P.length - 1; q++) emit(P[0], P[q], P[q + 1]);
        }
      }
    }
  }
  if (!pos.length) return;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals(); g.computeBoundingSphere();
  const base = roadMaterials(ctx).road;
  const mat = base.clone(); mat.color.setHex(0xa4a6aa); mat.polygonOffset = true; mat.polygonOffsetFactor = -1; mat.polygonOffsetUnits = -3.5;
  const m = new THREE.Mesh(g, mat); m.name = 'glade_walks_asphalt'; m.userData.noShadow = true; m.userData.noCollide = true; m.userData.recv = true; add(m);
}

// ------------------------------------------------------------------ the lot
const CAR_COLORS = [0xe8e8e4, 0x1c1f20, 0xa9b3b3, 0x6b7e76, 0x23293a, 0x9b4a3f, 0x2d4f8a, 0xc9c6bb, 0x7a8087, 0x3d3a37];
const TYPES = ['sedan', 'hatch', 'suv', 'van', 'pickup'];

// stall rows: baseline start, direction along the row, normal into the stalls, count, pitch, depth; cars: [stall, type, colour, flip]
const ROWS = [
  { p: [-88.0, -158.4], d: [0.36, 0.93], n: [0.93, -0.36], count: 8, cars: [[0, 0, 1, 0], [1, 2, 0, 1], [2, 1, 2, 0], [3, 0, 7, 1], [4, 2, 1, 0], [5, 1, 4, 1], [7, 0, 6, 0]] },
  { p: [-69.4, -168.0], d: [0.0, 1.0], n: [1.0, 0.0], count: 7, cars: [[0, 3, 0, 0], [1, 0, 5, 1], [2, 1, 3, 0], [3, 0, 0, 1], [5, 2, 8, 0]] },
  { p: [-84.0, -168.6], d: [1.0, 0.0], n: [0.0, 1.0], count: 5, cars: [[0, 0, 9, 0], [2, 1, 7, 1], [3, 0, 2, 0]] },
];
const SINGLES = [[-71.3, -144.4, 0.4, 1, 6], [-55.0, -149.4, 1.9, 0, 0], [-47.6, -120.2, 0.3, 4, 7], [-58.6, -131.5, 1.2, 2, 1]];
const PITCH = 2.6, DEPTH = 5.0;

export function buildLot(ctx, add) {
  const T = terrainGrid(ctx.terrain), H = T.H;
  const LIFT = 0.04, LINE_LIFT = 0.049;
  // ---- floor
  const contour = LOT.map(([x, z]) => new THREE.Vector2(x, z));
  const tris = THREE.ShapeUtils.triangulateShape(contour, []);
  const pos = [], uv = [];
  const emit = (a, b, c) => {
    if ((b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) < 0) { const t = b; b = c; c = t; }
    for (const [x, z] of [a, b, c]) { pos.push(x, H(x, z) + LIFT, z); uv.push(x / 4, -z / 4); }
  };
  for (const [i, j, l] of tris) for (const P of cutWorld(T, [[contour[i].x, contour[i].y], [contour[j].x, contour[j].y], [contour[l].x, contour[l].y]])) for (let q = 1; q < P.length - 1; q++) emit(P[0], P[q], P[q + 1]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals(); g.computeBoundingSphere();
  const floor = new THREE.MeshStandardMaterial({ map: asphaltTex(), color: 0xa7a8aa, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  const fm = new THREE.Mesh(g, floor); fm.name = 'glade_lot_floor'; fm.userData.noShadow = true; fm.userData.noCollide = true; fm.userData.recv = true; add(fm);

  // ---- stall lines (white paint, 10 cm): a line between stalls and a back line along each row
  const lp = [], li = [];
  const line = (x0, z0, x1, z1, hw) => {
    const dx = x1 - x0, dz = z1 - z0, L = Math.hypot(dx, dz), nx = -dz / L * hw, nz = dx / L * hw, k = Math.max(1, Math.ceil(L / 1.2));
    const base = lp.length / 3;
    for (let s = 0; s <= k; s++) {
      const x = x0 + dx * s / k, z = z0 + dz * s / k, y = H(x, z) + LINE_LIFT;
      lp.push(x - nx, y, z - nz, x + nx, y, z + nz);
    }
    for (let s = 0; s < k; s++) { const a = base + s * 2; li.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  };
  const stall = (r, i) => [r.p[0] + r.d[0] * i * PITCH, r.p[1] + r.d[1] * i * PITCH];
  for (const r of ROWS) {
    for (let i = 0; i <= r.count; i++) { const [x, z] = stall(r, i); line(x, z, x + r.n[0] * DEPTH, z + r.n[1] * DEPTH, 0.05); }
    const [ax, az] = stall(r, 0), [bx, bz] = stall(r, r.count);
    line(ax + r.n[0] * DEPTH, az + r.n[1] * DEPTH, bx + r.n[0] * DEPTH, bz + r.n[1] * DEPTH, 0.04);
  }
  // keep only the paint that lies on the lot
  {
    const keep = [];
    for (let i = 0; i < li.length; i += 6) {
      const x = (lp[li[i] * 3] + lp[li[i + 2] * 3]) / 2, z = (lp[li[i] * 3 + 2] + lp[li[i + 2] * 3 + 2]) / 2;
      if (inLot(x, z)) keep.push(...li.slice(i, i + 6));
    }
    li.length = 0; li.push(...keep);
  }
  if (li.length) {
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3)); lg.setIndex(li); lg.computeVertexNormals(); lg.computeBoundingSphere();
    const lm = new THREE.MeshStandardMaterial({ color: 0xe9e9e4, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    const m = new THREE.Mesh(lg, lm); m.name = 'glade_lot_lines'; m.userData.noShadow = true; m.userData.noCollide = true; m.userData.recv = true; add(m);
  }

  // ---- parked cars (streets' car models, instanced per type)
  const R = rng(4242), cars = [];
  for (const r of ROWS) for (const [s, ty, col, flip] of r.cars) {
    const [x, z] = stall(r, s + 0.5);
    const cx = x + r.n[0] * (DEPTH / 2 - 0.1) + (R() - 0.5) * 0.3, cz = z + r.n[1] * (DEPTH / 2 - 0.1) + (R() - 0.5) * 0.3;
    cars.push([cx, cz, Math.atan2(r.n[1], r.n[0]) + (flip ? Math.PI : 0) + (R() - 0.5) * 0.06, ty, col]);
  }
  for (const [x, z, a, ty, col] of SINGLES) cars.push([x, z, a, ty, col]);
  const byType = TYPES.map(() => []);
  for (const c of cars) if (inLot(c[0], c[1])) byType[c[3]].push(c);
  const mBody = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.32, metalness: 0.4 });
  const mDark = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.45, metalness: 0.2 });
  const M4 = new THREE.Matrix4(), fv = new THREE.Vector3(), rv = new THREE.Vector3(), uv_ = new THREE.Vector3();
  const basis = (x, y, z, f, r) => { f.normalize(); uv_.crossVectors(r, f).normalize(); rv.crossVectors(f, uv_).normalize(); return M4.makeBasis(f, uv_, rv).setPosition(x, y, z); };
  TYPES.forEach((name, ti) => {
    const list = byType[ti]; if (!list.length) return;
    const { body, dark, type: T } = carGeometries(name);
    const ib = new THREE.InstancedMesh(body, mBody, list.length), id = new THREE.InstancedMesh(dark, mDark, list.length);
    list.forEach(([x, z, ang, , col], k) => {
      const ca = Math.cos(ang), sa = Math.sin(ang), hb = T.wb / 2, hw = T.W / 2 - 0.1;
      const h = (a, b) => H(x + ca * a - sa * b, z + sa * a + ca * b) + LIFT;
      const fl = h(hb, -hw), fr = h(hb, hw), rl = h(-hb, -hw), rr = h(-hb, hw);
      fv.set(ca, ((fl + fr) / 2 - (rl + rr) / 2) / T.wb, sa); rv.set(-sa, ((fr + rr) / 2 - (fl + rl) / 2) / (2 * hw), ca);
      ib.setMatrixAt(k, basis(x, (fl + fr + rl + rr) / 4, z, fv, rv)); id.setMatrixAt(k, M4);
      ib.setColorAt(k, new THREE.Color(CAR_COLORS[col % CAR_COLORS.length]));
    });
    for (const m of [ib, id]) { m.instanceMatrix.needsUpdate = true; m.frustumCulled = false; m.userData.cars = true; }
    ib.instanceColor.needsUpdate = true;
    ib.name = 'glade_lot_cars_' + name + '_body'; id.name = 'glade_lot_cars_' + name + '_dark';
    ib.boundingSphere = new THREE.Sphere(new THREE.Vector3(-68, 0, -148), 60); id.boundingSphere = ib.boundingSphere;
    add(ib); add(id);
  });
}
