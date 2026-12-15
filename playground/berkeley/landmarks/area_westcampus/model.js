// West campus surroundings, UC Berkeley: from just west of Sather Gate (Dwinelle's west side, the lawns round California Hall
// and the VLSB) down through the Grinnell woods and the West Crescent to Oxford Street and the downtown edge (map edge),
// north to the West Circle and University Drive, south to the Bancroft / Oxford corner. Buildings are not touched.
// * Trees: the old generic trees inside the area (outside the creek corridor and the Eucalyptus Grove, which belong to
//   area_creek) are removed whole, floating crowns included, and replaced by trees placed on the real crowns of the ESRI
//   aerial (canopy mask, one tree per crown, trunk set back for the aerial's lean and off the paving): coast live oaks,
//   coast redwoods, deodar cedars, blue gums, London planes and bay / magnolia evergreens, by zone and crown colour.
//   Instanced, one draw call per species and part, in the map's tree textures with a baked darkening towards the
//   crown's underside.
// * Understorey: shrub masses (the small crowns of the aerial) on mulch beds; leaf litter under the woods where no ground
//   module draws a surface (the Grinnell woods, the Crescent's tree clumps, the planting round the VLSB and Weill).
// * Oxford Street, University Avenue and Center Street: the tall cobra-head street lights on the sidewalks (lit at night,
//   with a pool of light drawn on the ground).
// Data: data.js, generated offline by opus/gen/make.py (aerial canopy, OSM, the ground modules' surfaces). Notes in opus/NOTES.md.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { AREA, ALLOW, TREES, SHRUBS, LITTER, MULCH, SITE, FENCE, SLIGHTS } from './data.js?v=1';
import { litterTex, mulchTex, dgTex } from '../groundsw/tex.js?v=2';
import { splitTrees } from '../trees/model.js';

// ------------------------------------------------------------------ old trees
const BOX = [-812, -170, -75, 440];
function inRings(x, z, rings) {   // even-odd over all rings (outer + holes)
  let c = false;
  for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, zi] = r[i], [xj, zj] = r[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}
const ALLOW_BB = ALLOW.map((rings) => { let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (const [x, z] of rings[0]) { a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, z); d = Math.max(d, z); } return [a, b, c, d]; });
function allowed(x, z) {
  for (let k = 0; k < ALLOW.length; k++) { const bb = ALLOW_BB[k]; if (x >= bb[0] && x <= bb[1] && z >= bb[2] && z <= bb[3] && inRings(x, z, ALLOW[k])) return true; }
  return false;
}
// every old tree (and crown piece without a trunk) standing in the area is removed whole: the new trees take their place
export function clearTrees(treesRoot) {
  const { meshes, trees } = splitTrees(treesRoot, BOX);
  const dead = new Map(); let n = 0;
  for (const t of trees) {
    if (!allowed(t.x, t.z)) continue;
    n++; for (const { mesh, id } of t.parts) { let s = dead.get(mesh); if (!s) dead.set(mesh, s = new Set()); s.add(id); }
  }
  for (const [e, ids] of dead) {
    const keep = []; let changed = false;
    for (let t = 0; t < e.idx.length; t += 3) { if (ids.has(e.comp[t / 3])) { changed = true; continue; } keep.push(e.idx[t], e.idx[t + 1], e.idx[t + 2]); }
    if (changed) { e.m.geometry.setIndex(keep); if (e.m.geometry.boundsTree) e.m.geometry.boundsTree = undefined; }
  }
  void meshes;
  return n;
}

// ------------------------------------------------------------------ terrain: the map's regular grid (as the ground modules)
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
function flat(tr, T) {
  const w = tr.map(([u, v]) => { const x = T.x0 + u * T.dx, z = T.z0 + v * T.dz; return [x, z, T.H(x, z)]; });
  for (const [a, b] of [[1 / 3, 1 / 3], [0.5, 0.5], [0.5, 0], [0, 0.5], [0.15, 0.15], [0.7, 0.15], [0.15, 0.7]]) {
    const c = 1 - a - b, x = w[0][0] * c + w[1][0] * a + w[2][0] * b, z = w[0][1] * c + w[1][1] * a + w[2][1] * b;
    if (Math.abs(T.H(x, z) - (w[0][2] * c + w[1][2] * a + w[2][2] * b)) > 0.008) return false;
  }
  return true;
}
// polygons ([outer, hole...] rings of [x, z]) -> one geometry draped on the terrain + lift, world-planar uv
function drape(polys, T, lift, uvSize) {
  const pos = [], nor = [], uv = [], nrm = [0, 0, 0];
  const emit = (P) => {
    const W = P.map(([u, w]) => [T.x0 + u * T.dx, T.z0 + w * T.dz]);
    for (let i = 1; i < W.length - 1; i++) {
      let A = W[0], B = W[i], C = W[i + 1];
      const cy = (B[1] - A[1]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[1] - A[1]);
      if (Math.abs(cy) < 1e-6) continue;
      if (cy < 0) { const t = B; B = C; C = t; }
      for (const [x, z] of [A, B, C]) { pos.push(x, T.H(x, z) + lift, z); T.N(x, z, nrm); nor.push(nrm[0], nrm[1], nrm[2]); uv.push(x / uvSize, -z / uvSize); }
    }
  };
  for (const rings of polys) {
    const vr = rings.map((r) => r.map(([x, z]) => new THREE.Vector2(x, z)));
    let tris;
    try { tris = THREE.ShapeUtils.triangulateShape(vr[0], vr.slice(1)); } catch (e) { continue; }
    const all = vr[0].concat(...vr.slice(1)).map((q) => [(q.x - T.x0) / T.dx, (q.y - T.z0) / T.dz]);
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

// ------------------------------------------------------------------ tree and shrub prototypes (local metres, base at 0)
const hsh = (x, y, z, s = 0) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + s * 19.3) * 43758.5453; return v - Math.floor(v); };
function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
// a foliage lump: an icosahedron (detail 0 or 1) stretched to (rx, ry, rz) at c, its surface roughened; normals point away
// from the crown centre K (soft, volumetric shading); colour = darker towards the crown's underside and inside
function lump(c, rx, ry, rz, detail, seed, K, yLo, yHi, rough = 0.22) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, n = new Float32Array(p.count * 3), col = new Float32Array(p.count * 3), uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + (hsh(x, y, z, seed) - 0.5) * 2 * rough;
    const X = c[0] + x * rx * k, Y = c[1] + y * ry * k, Z = c[2] + z * rz * k;
    p.setXYZ(i, X, Y, Z);
    let ax = X - K[0], ay = (Y - K[1]) * 0.8, az = Z - K[2]; const l = Math.hypot(ax, ay, az) || 1; ax /= l; ay /= l; az /= l;
    let bx = x, by = y, bz = z; const lb = Math.hypot(bx, by, bz) || 1; bx /= lb; by /= lb; bz /= lb;
    const nx = ax * 0.6 + bx * 0.4, ny = ay * 0.6 + by * 0.4 + 0.15, nz = az * 0.6 + bz * 0.4, ln = Math.hypot(nx, ny, nz) || 1;
    n[3 * i] = nx / ln; n[3 * i + 1] = ny / ln; n[3 * i + 2] = nz / ln;
    const t = Math.min(1, Math.max(0, (Y - yLo) / Math.max(0.1, yHi - yLo))), out = Math.min(1, Math.hypot(X - K[0], Z - K[2]) / Math.max(rx, rz, 0.5) * 0.7 + 0.3);
    const a = (0.62 + 0.38 * Math.pow(t, 0.8)) * (0.82 + 0.18 * out) * (0.92 + 0.16 * hsh(X, Y, Z, 3));
    col[3 * i] = a; col[3 * i + 1] = a; col[3 * i + 2] = a;
    uv[2 * i] = (X + Z * 0.5) / 2.2; uv[2 * i + 1] = Y / 2.2;
  }
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
// a tapered limb from a to b (radii r0 -> r1), `sides` around, uv u around / v along (metres / 1.5)
function limb(a, b, r0, r1, sides = 6, shade = 1) {
  const A = new THREE.Vector3(...a), Bv = new THREE.Vector3(...b), d = Bv.clone().sub(A), L = d.length(); d.normalize();
  const side = Math.abs(d.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
  const u = new THREE.Vector3().crossVectors(d, side).normalize(), w = new THREE.Vector3().crossVectors(u, d).normalize();
  const pos = [], nor = [], uv = [], col = [];
  const ring = (P, r, v) => { const out = []; for (let i = 0; i <= sides; i++) { const ph = i / sides * Math.PI * 2, o = u.clone().multiplyScalar(Math.cos(ph)).addScaledVector(w, Math.sin(ph)); out.push([P.clone().addScaledVector(o, r), o, i / sides, v]); } return out; };
  const R0 = ring(A, r0, 0), R1 = ring(Bv, r1, L / 1.5);
  const put = (q) => { pos.push(q[0].x, q[0].y, q[0].z); nor.push(q[1].x, q[1].y, q[1].z); uv.push(q[2] * Math.max(1, r0 * 6.28 / 1.5), q[3]); col.push(shade, shade, shade); };
  for (let i = 0; i < sides; i++) { put(R0[i]); put(R0[i + 1]); put(R1[i + 1]); put(R0[i]); put(R1[i + 1]); put(R1[i]); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
// a drooping tier of a conifer: an open cone (skirt) from radius rTop at yTop to rBot at yBot, ragged rim
function tier(yBot, yTop, rBot, rTop, seg, seed, yLo, yHi, droop = 0.0) {
  const pos = [], nor = [], uv = [], col = [];
  const shade = (y, out) => { const t = Math.min(1, Math.max(0, (y - yLo) / (yHi - yLo))); return (0.62 + 0.38 * t) * out; };
  const rim = [], top = [];
  for (let i = 0; i <= seg; i++) {
    const a = i / seg * Math.PI * 2 + hsh(seed, 7, 7) * 6.283, j = i % seg, k = 1 + (hsh(j, seed, 1) - 0.5) * 0.5, dy = (hsh(j, seed, 2) - 0.5) * 0.25 * (yTop - yBot);
    rim.push([Math.cos(a) * rBot * k, yBot + dy - droop, Math.sin(a) * rBot * k, a]); top.push([Math.cos(a) * rTop, yTop, Math.sin(a) * rTop, a]);
  }
  const slope = (rBot - rTop) / Math.max(0.1, yTop - yBot);
  for (let i = 0; i < seg; i++) {
    const q = [top[i], rim[i], rim[i + 1], top[i], rim[i + 1], top[i + 1]], o = [0.75, 1, 1, 0.75, 1, 0.75];
    q.forEach((v, m) => {
      pos.push(v[0], v[1], v[2]);
      const ny = 1 / Math.hypot(1, slope) + 0.1, l = Math.hypot(Math.cos(v[3]), ny); nor.push(Math.cos(v[3]) / l, ny / l, Math.sin(v[3]) / l);
      uv.push(v[3] * Math.max(rBot, 1) / 2, v[1] / 2); const s = shade(v[1], o[m]); col.push(s, s, s);
    });
  }
  // the underside (seen from below): a flat fan, dark
  for (let i = 0; i < seg; i++) {
    for (const v of [rim[i + 1], rim[i], [0, yBot + (yTop - yBot) * 0.35, 0, 0]]) { pos.push(v[0], v[1], v[2]); nor.push(0, -1, 0); uv.push(v[0] / 2, v[2] / 2); col.push(0.5, 0.5, 0.5); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
const nonIdx = (g) => (g.index ? g.toNonIndexed() : g);
// every triangle wound to face the way its vertex normals point (front faces outward)
function orient(g) {
  const p = g.attributes.position.array, n = g.attributes.normal.array, others = Object.values(g.attributes).filter((a) => a.array !== p);
  for (let t = 0; t < p.length / 9; t++) {
    const o = 9 * t, ax = p[o + 3] - p[o], ay = p[o + 4] - p[o + 1], az = p[o + 5] - p[o + 2], bx = p[o + 6] - p[o], by = p[o + 7] - p[o + 1], bz = p[o + 8] - p[o + 2];
    const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
    if (cx * (n[o] + n[o + 3] + n[o + 6]) + cy * (n[o + 1] + n[o + 4] + n[o + 7]) + cz * (n[o + 2] + n[o + 5] + n[o + 8]) >= 0) continue;
    for (const a of [g.attributes.position, ...others]) { const s = a.itemSize, A = a.array, i1 = (3 * t + 1) * s, i2 = (3 * t + 2) * s; for (let k = 0; k < s; k++) { const v = A[i1 + k]; A[i1 + k] = A[i2 + k]; A[i2 + k] = v; } }
  }
  return g;
}
const merge = (list) => { const g = orient(mergeGeometries(list.map(nonIdx), false)); g.computeBoundingSphere(); return g; };

// Each prototype: { r0, h0, bark: geometry, leaf: geometry } at a nominal crown radius r0 and height h0.
function protoOak() {   // coast live oak: short stout trunk, 3-4 limbs spreading low, a broad dome wider than high
  const r0 = 6, h0 = 11, R = rng(11), bark = [], leaf = [];
  bark.push(limb([0, -0.4, 0], [0.1, 2.4, 0], 0.42, 0.34, 7, 0.9));
  const K = [0, 6.6, 0];
  for (let k = 0; k < 4; k++) {
    const a = k * 1.57 + 0.4 + R() * 0.4, d = 2.6 + R() * 0.8;
    bark.push(limb([0.1, 2.3, 0], [Math.cos(a) * d, 4.6 + R() * 0.8, Math.sin(a) * d], 0.24, 0.12, 5, 0.85));
  }
  leaf.push(lump([0, 6.9, 0], 4.3, 2.6, 4.3, 1, 1, K, 3.8, 10.5));
  for (let k = 0; k < 3; k++) { const a = k * 2.094 + R() * 0.5, d = 3.2 + R() * 0.6; leaf.push(lump([Math.cos(a) * d, 5.6 + R() * 1.0, Math.sin(a) * d], 2.6 + R() * 0.5, 1.9, 2.6 + R() * 0.5, 0, 10 + k, K, 3.8, 10.5)); }
  return { r0, h0, bark: merge(bark), leaf: merge(leaf) };
}
function protoRedwood() {   // coast redwood: straight column, narrow spire of short drooping branch tiers from low down
  const r0 = 3.5, h0 = 28, bark = [], leaf = [];
  bark.push(limb([0, -0.5, 0], [0, 25, 0], 0.62, 0.12, 7, 0.95));
  const n = 7;
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1.35) / n, yB = 4 + t0 * 23, yT = 4 + Math.min(1, t1) * 23 + 0.6, rb = 3.5 * (1 - t0 * 0.82) * (i === 0 ? 0.9 : 1), rt = Math.max(0.15, 3.5 * (1 - Math.min(1, t1) * 0.85) * 0.35);
    leaf.push(tier(yB, yT, rb, rt, 8, 30 + i, 3, 28, 0.5));
  }
  return { r0, h0, bark: merge(bark), leaf: merge(leaf) };
}
function protoCedar() {   // deodar cedar: broad pyramid of flat, drooping, layered tiers, nodding leader
  const r0 = 6, h0 = 18, bark = [], leaf = [];
  bark.push(limb([0, -0.4, 0], [0, 15.5, 0], 0.48, 0.1, 7, 0.9));
  const n = 6;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1), yB = 3.2 + t * 12.2, rb = 6 * (1 - t * 0.78), yT = yB + 2.6 - t * 0.5, rt = rb * 0.22;
    leaf.push(tier(yB, yT, rb, rt, 10, 50 + i, 2.5, 18, 0.9 * (1 - t)));
  }
  leaf.push(tier(15.6, 18, 0.9, 0.05, 6, 60, 2.5, 18, 0));
  return { r0, h0, bark: merge(bark), leaf: merge(leaf) };
}
function protoEuc() {   // blue gum: tall pale trunk forking high, open irregular crown of separate masses
  const r0 = 6, h0 = 28, R = rng(5), bark = [], leaf = [];
  bark.push(limb([0, -0.5, 0], [0.3, 14, 0.2], 0.62, 0.42, 7, 1));
  const K = [0, 21, 0];
  const tips = [[2.6, 22, 1.2], [-2.4, 24, -0.8], [0.4, 26, -2.2]];
  for (const t of tips) bark.push(limb([0.3, 13.6, 0.2], t, 0.32, 0.12, 5, 0.95));
  for (const [i, t] of tips.entries()) leaf.push(lump([t[0] * 1.3, t[1] - 0.2, t[2] * 1.3], 3.0 + R(), 2.4, 2.8 + R(), 1, 70 + i, K, 15, 28, 0.3));
  for (let k = 0; k < 3; k++) { const a = k * 2.1 + 0.7, d = 3.8; leaf.push(lump([Math.cos(a) * d, 18 + R() * 2, Math.sin(a) * d], 2.2, 1.8, 2.2, 0, 80 + k, K, 15, 28, 0.3)); }
  return { r0, h0, bark: merge(bark), leaf: merge(leaf) };
}
function protoPlane() {   // London plane: clean mottled trunk, 3 ascending scaffold limbs, a rounded open crown
  const r0 = 5, h0 = 14, R = rng(9), bark = [], leaf = [];
  bark.push(limb([0, -0.4, 0], [0, 3.6, 0], 0.36, 0.3, 7, 1));
  const K = [0, 9, 0];
  for (let k = 0; k < 3; k++) { const a = k * 2.09 + 0.3; bark.push(limb([0, 3.5, 0], [Math.cos(a) * 2.2, 7.5, Math.sin(a) * 2.2], 0.2, 0.09, 5, 0.95)); }
  leaf.push(lump([0, 9.2, 0], 3.9, 3.4, 3.9, 1, 90, K, 5.2, 14));
  for (let k = 0; k < 3; k++) { const a = k * 2.09 + 1.2; leaf.push(lump([Math.cos(a) * 2.6, 8.0 + R(), Math.sin(a) * 2.6], 2.4, 2.0, 2.4, 0, 91 + k, K, 5.2, 14)); }
  return { r0, h0, bark: merge(bark), leaf: merge(leaf) };
}
function protoBay() {   // bay laurel / magnolia: dense, dark, rounded evergreen on two or three low stems
  const r0 = 4, h0 = 9, bark = [], leaf = [];
  for (let k = 0; k < 3; k++) { const a = k * 2.09; bark.push(limb([Math.cos(a) * 0.2, -0.4, Math.sin(a) * 0.2], [Math.cos(a) * 1.3, 4.2, Math.sin(a) * 1.3], 0.17, 0.1, 5, 0.85)); }
  const K = [0, 5.6, 0];
  leaf.push(lump([0, 5.7, 0], 3.6, 3.1, 3.6, 1, 100, K, 2.2, 9));
  leaf.push(lump([1.6, 4.4, 0.9], 2.1, 1.8, 2.1, 0, 101, K, 2.2, 9));
  leaf.push(lump([-1.4, 4.6, -1.2], 2.0, 1.7, 2.0, 0, 102, K, 2.2, 9));
  return { r0, h0, bark: merge(bark), leaf: merge(leaf) };
}
function protoShrub() {   // a mounded shrub mass, radius 1, height ~1.1
  const K = [0, 0.2, 0];
  return merge([lump([0, 0.35, 0], 1.0, 0.75, 1.0, 0, 200, K, -0.2, 1.1, 0.18), lump([0.5, 0.25, 0.25], 0.62, 0.52, 0.62, 0, 201, K, -0.2, 1.1)]);
}

// ------------------------------------------------------------------ street light (cobra head on a tall steel pole)
function streetLight() {
  const pole = [], head = [];
  const add = (arr, g, m) => { g = nonIdx(g); g.applyMatrix4(m); arr.push(g); };
  add(pole, new THREE.CylinderGeometry(0.085, 0.14, 8.6, 8, 1, true), new THREE.Matrix4().makeTranslation(0, 4.3, 0));
  add(pole, new THREE.CylinderGeometry(0.22, 0.26, 0.5, 8), new THREE.Matrix4().makeTranslation(0, 0.25, 0));
  // the arm: a gentle upsweep out over the road (+x)
  const arm = [[0, 8.5], [0.8, 8.85], [1.8, 9.05], [2.9, 9.1]];
  for (let i = 1; i < arm.length; i++) pole.push(limb([arm[i - 1][0], arm[i - 1][1], 0], [arm[i][0], arm[i][1], 0], 0.06, 0.05, 6));
  const hg = new THREE.SphereGeometry(0.32, 10, 6); hg.scale(1.6, 0.42, 0.8);
  add(head, hg, new THREE.Matrix4().makeTranslation(3.05, 9.0, 0));
  const strip = (arr) => arr.map((g) => { g = nonIdx(g); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return g; });
  return { pole: merge(strip(pole)), head: merge(strip(head)) };
}
function hoardTex() {   // green privacy screen on chain-link, with a white band and a faded banner
  const c = document.createElement('canvas'); c.width = 256; c.height = 256; const x = c.getContext('2d');
  x.fillStyle = '#2f4a3a'; x.fillRect(0, 0, 256, 256);
  x.strokeStyle = 'rgba(0,0,0,0.25)'; for (let i = 0; i < 256; i += 4) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 256); x.stroke(); }
  x.fillStyle = '#8b9196'; x.fillRect(0, 0, 256, 10); x.fillRect(0, 246, 256, 10);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; return t;
}
function poolTex() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,214,150,0.55)'); gr.addColorStop(0.45, 'rgba(255,196,120,0.22)'); gr.addColorStop(1, 'rgba(255,190,110,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ------------------------------------------------------------------ the "University of California" sign at Oxford and Center
// (photos ucb_sign, campus_of_uc, oxford_circle): two granite piers with acorn finials and bronze plaques, between them a
// dark green iron railing with the gilt lettered band, on a low granite curb; clipped shrubs in front, deodars behind.
// Local frame: u along the sign, v out of its face (towards the street corner), y up from the ground at its centre.
const SIGN = { x: -701.8, z: 167.2, face: [-0.86, -0.51], len: 9.6 };
function signTex() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 64;
  const x = c.getContext('2d'); x.fillStyle = '#1d3528'; x.fillRect(0, 0, 1024, 64);
  x.strokeStyle = '#c9a14e'; x.lineWidth = 3; x.strokeRect(6, 6, 1012, 52);
  x.fillStyle = '#d8b25a'; x.font = 'bold 40px Georgia, "Times New Roman", serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText('UNIVERSITY  OF  CALIFORNIA', 512, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
function signGeometry(T) {
  const fx = SIGN.face[0], fz = SIGN.face[1], ux = fz, uz = -fx, y0 = T.H(SIGN.x, SIGN.z);
  const parts = { granite: [], iron: [], gold: [], text: [] };
  const box = (k, u, v, y, su, sv, sy) => { const g = new THREE.BoxGeometry(su, sy, sv); g.translate(u, y + sy / 2, v); parts[k].push(nonIdx(g)); };
  const H = 0.35, P = SIGN.len / 2 - 0.45;
  box('granite', 0, 0, -0.4, SIGN.len, 0.55, H + 0.4);                          // the curb under the railing
  for (const s of [-1, 1]) {
    box('granite', s * P, 0, -0.4, 0.95, 0.95, 0.4 + 0.25);                     // pier plinth
    box('granite', s * P, 0, 0.25, 0.82, 0.82, 1.35);                           // shaft
    box('granite', s * P, 0, 1.6, 1.0, 1.0, 0.14);                              // cap
    box('granite', s * P, 0, 1.74, 0.56, 0.56, 0.12);
    const ac = new THREE.SphereGeometry(0.2, 10, 8); ac.scale(1, 1.45, 1); ac.translate(s * P, 2.12, 0); parts.granite.push(nonIdx(ac));
    const st = new THREE.CylinderGeometry(0.09, 0.14, 0.12, 8); st.translate(s * P, 1.92, 0); parts.granite.push(nonIdx(st));
    box('iron', s * P, 0.42, 0.62, 0.42, 0.03, 0.55);                            // bronze plaque (dark)
  }
  const L0 = -P + 0.45, L1 = P - 0.45;
  box('iron', 0, 0, H, L1 - L0, 0.07, 0.06); box('iron', 0, 0, H + 1.02, L1 - L0, 0.08, 0.07);   // bottom and top rails
  box('iron', 0, 0, H + 0.36, L1 - L0, 0.05, 0.05); box('iron', 0, 0, H + 0.76, L1 - L0, 0.05, 0.05);
  for (let u = L0 + 0.06; u < L1; u += 0.13) { const g = new THREE.BoxGeometry(0.025, 1.0, 0.025); g.translate(u, H + 0.53, 0); parts.iron.push(nonIdx(g)); }
  for (const s of [-1, 1]) { const g = new THREE.CylinderGeometry(0.19, 0.19, 0.04, 16); g.rotateX(Math.PI / 2); g.translate(s * 3.55, H + 0.56, 0); parts.gold.push(nonIdx(g)); }
  // the lettered band, both faces
  for (const s of [-1, 1]) { const g = new THREE.PlaneGeometry(6.2, 0.36); if (s < 0) g.rotateY(Math.PI); g.translate(0, H + 0.56, s * 0.03); parts.text.push(nonIdx(g)); }
  // to world: u -> (ux, uz), v -> (fx, fz)
  const M = new THREE.Matrix4().set(ux, 0, fx, SIGN.x, 0, 1, 0, y0, uz, 0, fz, SIGN.z, 0, 0, 0, 1);
  const out = {};
  for (const [k, list] of Object.entries(parts)) {
    const g = mergeGeometries(list.map((q) => { for (const a of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(a)) q.deleteAttribute(a); return q; }), false);
    g.applyMatrix4(M); g.computeBoundingSphere(); out[k] = g;
  }
  // world box uv for the granite
  const p = out.granite.attributes.position, n = out.granite.attributes.normal, uv = out.granite.attributes.uv;
  for (let i = 0; i < p.count; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)); if (ay >= ax && ay >= az) uv.setXY(i, p.getX(i) / 1.5, p.getZ(i) / 1.5); else if (ax >= az) uv.setXY(i, p.getZ(i) / 1.5, p.getY(i) / 1.5); else uv.setXY(i, p.getX(i) / 1.5, p.getY(i) / 1.5); }
  // clipped shrubs along the front and round the piers
  out.shrubs = [];
  for (let u = -SIGN.len / 2 - 1.2; u <= SIGN.len / 2 + 1.2; u += 1.6) out.shrubs.push([SIGN.x + ux * u + fx * 1.25, SIGN.z + uz * u + fz * 1.25, 0.95]);
  return out;
}

// ------------------------------------------------------------------ build
let CACHE = null;
function buildGeometry(ctx) {
  const t0 = performance.now();
  const T = terrainGrid(ctx.terrain);
  const G = { T };
  G.litter = drape(LITTER, T, 0.009, 3);
  G.mulch = drape(MULCH, T, 0.03, 2);
  G.site = drape(SITE, T, 0.02, 3);
  // the construction hoarding: a 2.4 m screen on posts every 3 m, following the ground
  const fp = [], fn = [], fu = [], posts = [];
  for (const L of FENCE) for (let i = 1; i < L.length; i++) {
    const [ax, az] = L[i - 1], [bx, bz] = L[i], l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(l / 3));
    for (let k = 0; k < n; k++) {
      const x0 = ax + (bx - ax) * k / n, z0 = az + (bz - az) * k / n, x1 = ax + (bx - ax) * (k + 1) / n, z1 = az + (bz - az) * (k + 1) / n;
      const y0 = T.H(x0, z0), y1 = T.H(x1, z1), nx = -(z1 - z0) / (l / n), nz = (x1 - x0) / (l / n), u0 = 0, u1 = l / n / 2.4;
      const v = [[x0, y0 - 0.1, z0, u0, 0], [x1, y1 - 0.1, z1, u1, 0], [x1, y1 + 2.4, z1, u1, 1], [x0, y0 - 0.1, z0, u0, 0], [x1, y1 + 2.4, z1, u1, 1], [x0, y0 + 2.4, z0, u0, 1]];
      for (const side of [1, -1]) for (const q of (side > 0 ? v : [v[0], v[2], v[1], v[3], v[5], v[4]])) { fp.push(q[0], q[1], q[2]); fn.push(nx * side, 0, nz * side); fu.push(q[3], q[4]); }
      posts.push([x0, z0]);
    }
  }
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3)); fg.setAttribute('normal', new THREE.Float32BufferAttribute(fn, 3)); fg.setAttribute('uv', new THREE.Float32BufferAttribute(fu, 2)); fg.computeBoundingSphere();
  G.fence = fg;
  const pg0 = []; for (const [x, z] of posts) { const g = new THREE.CylinderGeometry(0.04, 0.04, 2.6, 6, 1, true); g.translate(x, T.H(x, z) + 1.2, z); pg0.push(nonIdx(g)); }
  G.posts = pg0.length ? mergeGeometries(pg0, false) : null;
  G.protos = [protoOak(), protoRedwood(), protoCedar(), protoEuc(), protoPlane(), protoBay()];
  G.shrub = protoShrub();
  G.light = streetLight();
  G.sign = signGeometry(T);
  // instance matrices per species
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  G.inst = G.protos.map(() => []);
  for (const [x, z, sp, r, h, rot] of TREES) {
    const P = G.protos[sp], k = r / P.r0;
    p.set(x, T.H(x, z), z); q.setFromAxisAngle(Y, rot); s.set(k, h / P.h0, k);
    G.inst[sp].push(m.compose(p, q, s).clone());
  }
  G.shrubInst = [[], []];
  for (const [x, z, r, rot, kind] of SHRUBS) {
    p.set(x, T.H(x, z) - 0.05, z); q.setFromAxisAngle(Y, rot); s.set(r, Math.min(1.9, 0.55 + r * 0.45), r * (0.85 + 0.3 * hsh(x, z, 1)));
    G.shrubInst[kind].push(m.compose(p, q, s).clone());
  }
  for (const [x, z, r] of G.sign.shrubs) { p.set(x, T.H(x, z) - 0.05, z); q.setFromAxisAngle(Y, hsh(x, z, 2) * 6); s.set(r, 0.95, r * 0.8); G.shrubInst[0].push(m.compose(p, q, s).clone()); }
  G.lightInst = SLIGHTS.map(([x, z, a]) => { p.set(x, T.H(x, z) + 0.1, z); q.setFromAxisAngle(Y, -a); s.set(1, 1, 1); return m.compose(p, q, s).clone(); });
  // light pools under the street lights (night): small draped discs, merged
  const pp = [], pu = [];
  for (const [x, z, a] of SLIGHTS) {
    const cx = x + Math.cos(a) * 2.6, cz = z + Math.sin(a) * 2.6, R = 7.5, N = 8;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const c = (u, v) => { const X = cx + (u / N * 2 - 1) * R, Z = cz + (v / N * 2 - 1) * R; pp.push(X, T.H(X, Z) + 0.07, Z); pu.push(u / N, v / N); };
      c(i, j); c(i, j + 1); c(i + 1, j + 1); c(i, j); c(i + 1, j + 1); c(i + 1, j);
    }
  }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3)); pg.setAttribute('uv', new THREE.Float32BufferAttribute(pu, 2)); pg.computeBoundingSphere();
  G.pools = pg;
  G.ms = Math.round(performance.now() - t0);
  return G;
}
function instanced(geo, mat, list, name, shadow = true) {
  const im = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
  list.forEach((mm, i) => im.setMatrixAt(i, mm)); im.count = list.length; im.instanceMatrix.needsUpdate = true;
  im.computeBoundingBox(); im.computeBoundingSphere();
  im.name = name; im.castShadow = shadow; im.receiveShadow = true; return im;
}
export async function build(THREE_, ctx) {
  const t0 = performance.now();
  const root = new THREE.Group(); root.name = 'area_westcampus';
  if (!ctx.terrain) { console.warn('[westcampus] no terrain layer'); return root; }
  if (!CACHE) CACHE = buildGeometry(ctx);
  const G = CACHE, phase = ctx.time || 'day', NIGHT = phase === 'night', DUSK = phase === 'dusk';
  const ground = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 };
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const tp = (name, color, o = {}) => { const t = ctx.texPair(name); return std({ map: t.albedo, normalMap: t.normal, color, roughness: 0.9, ...o }); };
  const fol = (name, color) => { const m = tp(name, color, { vertexColors: true, roughness: 0.85, side: THREE.FrontSide }); m.normalScale = new THREE.Vector2(0.6, 0.6); m.envMapIntensity = 0.3; return m; };
  const barkM = (name, color) => tp(name, color, { vertexColors: true, roughness: 0.95 });
  let tris = 0; const by = {};
  const add = (o) => { root.add(o); const g = o.geometry, n = (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); tris += n; by[o.name || '?'] = (by[o.name || '?'] || 0) + Math.round(n); return o; };
  // ground: woodland floor and mulch beds
  const lit = add(new THREE.Mesh(G.litter, std({ map: litterTex(), color: 0xd6cbb4, roughness: 1, ...ground }))); lit.name = 'wc_litter'; lit.receiveShadow = true; lit.castShadow = false; lit.userData.noShadow = true;
  const mul = add(new THREE.Mesh(G.mulch, std({ map: mulchTex(), color: 0xc8bcaa, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 }))); mul.name = 'wc_mulch'; mul.receiveShadow = true; mul.castShadow = false; mul.userData.noShadow = true;
  if (G.site.attributes.position.count) { const st = add(new THREE.Mesh(G.site, std({ map: dgTex(), color: 0xb08f6a, roughness: 1, ...ground }))); st.name = 'wc_site'; st.castShadow = false; st.userData.noShadow = true; }
  if (G.fence.attributes.position.count) {
    add(new THREE.Mesh(G.fence, std({ map: hoardTex(), color: 0xffffff, roughness: 0.9, side: THREE.FrontSide }))).name = 'wc_hoarding';
    if (G.posts) add(new THREE.Mesh(G.posts, std({ color: 0x9a9ea2, metalness: 0.5, roughness: 0.5 }))).name = 'wc_hoarding_posts';
  }
  // trees
  const SPEC = [
    ['oak', barkM('tree_trunk', 0x8a8178), fol('foliage_oak', 0xb0bc98)],
    ['redwood', barkM('bark_redwood', 0xb08a78), fol('foliage_redwood', 0xa8b496)],
    ['cedar', barkM('tree_trunk', 0x8c847c), fol('foliage_redwood', 0xb4c4bc)],
    ['euc', barkM('bark_pale', 0xe6e0d4), fol('foliage_eucalyptus', 0xd4d8c4)],
    ['plane', barkM('bark_pale', 0xcfc6b0), fol('foliage_london_plane', 0xc8d4a8)],
    ['bay', barkM('tree_trunk', 0x7a7068), fol('foliage_oak', 0x96a684)],
  ];
  G.protos.forEach((P, i) => {
    if (!G.inst[i].length) return;
    add(instanced(P.bark, SPEC[i][1], G.inst[i], 'wc_bark_' + SPEC[i][0]));
    add(instanced(P.leaf, SPEC[i][2], G.inst[i], 'wc_leaf_' + SPEC[i][0]));
  });
  add(instanced(G.shrub, fol('foliage_bright', 0xa0b08a), G.shrubInst[0], 'wc_shrub'));
  add(instanced(G.shrub, fol('foliage_redwood', 0xa8b8aa), G.shrubInst[1], 'wc_juniper'));
  // the University of California sign
  { const gt = ctx.texPair('beaux_arts_granite');
    add(new THREE.Mesh(G.sign.granite, std({ map: gt.albedo, normalMap: gt.normal, color: 0xe4e0d8, roughness: 0.8 }))).name = 'wc_sign_granite';
    add(new THREE.Mesh(G.sign.iron, std({ color: 0x1f3529, metalness: 0.55, roughness: 0.45 }))).name = 'wc_sign_iron';
    add(new THREE.Mesh(G.sign.gold, std({ color: 0xc9a14e, metalness: 0.85, roughness: 0.35 }))).name = 'wc_sign_gold';
    add(new THREE.Mesh(G.sign.text, std({ map: signTex(), metalness: 0.3, roughness: 0.5, emissive: new THREE.Color(0xffffff), emissiveMap: null, emissiveIntensity: 0 }))).name = 'wc_sign_text'; }
  // street lights
  const steel = std({ color: 0x8d9296, metalness: 0.6, roughness: 0.45 });
  const lamp = std({ color: 0xd8d4c8, roughness: 0.4, emissive: new THREE.Color(0xffd29a), emissiveIntensity: NIGHT ? 2.2 : DUSK ? 1.2 : 0.0 });
  add(instanced(G.light.pole, steel, G.lightInst, 'wc_streetlight'));
  add(instanced(G.light.head, lamp, G.lightInst, 'wc_streetlight_head', false));
  if (NIGHT || DUSK) {
    const pm = new THREE.MeshBasicMaterial({ map: poolTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: NIGHT ? 1 : 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
    const pools = add(new THREE.Mesh(G.pools, pm)); pools.name = 'wc_lightpools'; pools.castShadow = false; pools.receiveShadow = false; pools.userData.noShadow = true; pools.renderOrder = 2;
  }
  root.userData.triangles = Math.round(tris);
  root.userData.noCollide = true;   // nothing here is walked on: the drapes lie 1-3 cm over the terrain, the rest is instanced decor
  window.__westcampusInfo = { tris: Math.round(tris), geomMs: G.ms, ms: Math.round(performance.now() - t0), trees: TREES.length, shrubs: SHRUBS.length, lights: SLIGHTS.length, by };
  console.log('[westcampus] triangles', Math.round(tris), 'build ms', Math.round(performance.now() - t0), 'geometry ms', G.ms, JSON.stringify(by));
  void AREA;
  return root;
}
