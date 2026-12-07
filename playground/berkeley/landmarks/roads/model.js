// Streets of the whole map outside the central grounds and the Campanile Esplanade, UC Berkeley (opus model).
// Every OSM vehicle road (primary .. service, parking aisles outside the lots) at its real kerb-to-kerb width: clean asphalt
// draped exactly on the terrain grid, a kerb along every kerbed edge (none at driveways, lot edges, building walls),
// grassed or concrete islands in the holes of the network (medians, roundabout centres), double-yellow centre lines,
// dashed lane lines, continental crosswalks at the OSM crossings, stop bars at the OSM stop signs and red kerb paint at
// bus stops and hydrants. The old baked road ribbons (site layer) are carved away under it.
// Layout (data.js) is generated offline by opus/gen/gen.py from OpenStreetMap + the old baked asphalt; see opus/NOTES.md.
// Sidewalks are not drawn here: the ground modules (grounds*, groundsw/ne/se) draw them up to the same kerb line
// (opus/carriageway.json).
import * as THREE from 'three';
import { SURF, KERBS, CARVE } from './data.js';
import { lawnTex, paintTex } from './tex.js?v=2';

// data.js packs rings as base64 Int16 streams (cm): per ring [n, xhi, xlo, zhi, zlo, dx, dz, ...]; polygons [nRings, ring...]
function i16(b64) { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return new Int16Array(u.buffer); }
function readRing(a, k) {
  const n = a[k], out = new Float64Array(2 * n); let x = a[k + 1] * 32768 + a[k + 2], z = a[k + 3] * 32768 + a[k + 4]; k += 5;
  out[0] = x / 100; out[1] = z / 100;
  for (let i = 1; i < n; i++) { x += a[k++]; z += a[k++]; out[2 * i] = x / 100; out[2 * i + 1] = z / 100; }
  return [out, k];
}
function decodePolys(b64) {
  const a = i16(b64), out = []; let k = 0;
  while (k < a.length) { const nr = a[k++], rings = []; for (let r = 0; r < nr; r++) { const [ring, k2] = readRing(a, k); rings.push(ring); k = k2; } out.push(rings); }
  return out;
}
function decodeLines(b64) { const a = i16(b64), out = []; let k = 0; while (k < a.length) { const [ring, k2] = readRing(a, k); out.push(ring); k = k2; } return out; }

export const carveRegions = decodePolys(CARVE).map((rings) => { const r = rings[0], poly = []; for (let i = 0; i < r.length; i += 2) poly.push([r[i], r[i + 1]]); return { poly, aboveY: -50, layers: ['site'] }; });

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
  // the terrain's own triangulation: cell split along the (1,0)-(0,1) diagonal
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

// hole-free polygons -> clipped against every terrain half-cell they touch (Sutherland-Hodgman, the cell triangle is
// convex), each piece triangulated: a fully covered half-cell is ONE triangle, so the asphalt costs about one triangle per
// 12 m2 plus the pieces along its edges; every vertex lies on the terrain's own plane, so it never pokes through
function drapeCells(polys, T, lift, uvSize) {
  const pos = [], nor = [], uv = [], nrm = [0, 0, 0];
  const put = (x, z) => { pos.push(x, T.H(x, z) + lift, z); T.N(x, z, nrm); nor.push(nrm[0], nrm[1], nrm[2]); uv.push(x / uvSize, -z / uvSize); };
  const clip = (P, a, b, c) => {           // keep the part of P on the left of every edge (a->b, b->c, c->a), cell units, CCW triangle
    let out = P;
    for (const [p, q] of [[a, b], [b, c], [c, a]]) {
      const inp = out; out = []; const n = inp.length; if (!n) break;
      const ex = q[0] - p[0], ew = q[1] - p[1], side = (v) => ex * (v[1] - p[1]) - ew * (v[0] - p[0]);
      for (let i = 0; i < n; i++) {
        const u = inp[i], v = inp[(i + 1) % n], su = side(u), sv = side(v);
        if (su >= 0) out.push(u);
        if ((su >= 0) !== (sv >= 0)) { const t = su / (su - sv); out.push([u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t]); }
      }
    }
    return out;
  };
  for (const rings of polys) {
    const r = rings[0], P = [];
    let u0 = Infinity, u1 = -Infinity, w0 = Infinity, w1 = -Infinity;
    for (let i = 0; i < r.length; i += 2) {
      const u = (r[i] - T.x0) / T.dx, w = (r[i + 1] - T.z0) / T.dz; P.push([u, w]);
      if (u < u0) u0 = u; if (u > u1) u1 = u; if (w < w0) w0 = w; if (w > w1) w1 = w;
    }
    // make the ring CCW in (u, w) so 'left of the edge' is inside the triangles below
    let A2 = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; A2 += p[0] * q[1] - q[0] * p[1]; }
    if (A2 < 0) P.reverse();
    for (let j = Math.floor(w0); j < w1; j++) for (let i = Math.floor(u0); i < u1; i++) {
      // the two triangles of cell (i, j): lower (i,j)-(i+1,j)-(i,j+1), upper (i+1,j+1)-(i,j+1)-(i+1,j)
      for (const tri of [[[i, j], [i + 1, j], [i, j + 1]], [[i + 1, j + 1], [i, j + 1], [i + 1, j]]]) {
        let [a, b, c] = tri;
        if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0) { const t = b; b = c; c = t; }
        const Q = clip(P, a, b, c);
        if (Q.length < 3) continue;
        const W = Q.map(([u, w]) => [T.x0 + u * T.dx, T.z0 + w * T.dz]);
        let tris;
        if (W.length === 3) tris = [[0, 1, 2]];
        else { try { tris = THREE.ShapeUtils.triangulateShape(W.map(([x, z]) => new THREE.Vector2(x, z)), []); } catch (e) { continue; } }
        for (let [i0, i1, i2] of tris) {
          const A = W[i0], B = W[i1], Cc = W[i2];
          const cy = (B[1] - A[1]) * (Cc[0] - A[0]) - (B[0] - A[0]) * (Cc[1] - A[1]);
          if (Math.abs(cy) < 1e-6) continue;
          if (cy < 0) { put(A[0], A[1]); put(Cc[0], Cc[1]); put(B[0], B[1]); } else { put(A[0], A[1]); put(B[0], B[1]); put(Cc[0], Cc[1]); }
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeBoundingSphere();
  return g;
}

// kerbs: along each polyline (the outside of the carriageway is on the right, in x-z as a math plane), a vertical face from
// below the asphalt up to KERB_H, then a top sloping back down to the sidewalk 0.2 m outside; split where the terrain grid
// lines cross, so it follows the terrain exactly.
const KERB_H = 0.146, KERB_W = 0.2, KERB_BACK = 0.146;   // flat top 6 mm proud of the 14 cm sidewalk slabs (lib/SLAB.md)
function kerbGeometry(lines, T) {
  const pos = [], nor = [], uv = [];
  const tri = (a, b, c, n) => { for (const p of [a, b, c]) { pos.push(p[0], p[1], p[2]); nor.push(n[0], n[1], n[2]); } };
  let along = 0;
  for (const flat of lines) {
    const pts = []; for (let i = 0; i < flat.length; i += 2) pts.push([flat[i], flat[i + 1]]);
    // split each segment at the grid lines (u, w, u + w integer) crossed by the kerb line
    const seq = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const ua = (a[0] - T.x0) / T.dx, wa = (a[1] - T.z0) / T.dz, ub = (b[0] - T.x0) / T.dx, wb = (b[1] - T.z0) / T.dz;
      const ts = [];
      for (const [fa, fb] of [[ua, ub], [wa, wb]]) {
        const lo = Math.min(fa, fb), hi = Math.max(fa, fb);
        for (let k = Math.floor(lo) + 1; k < hi; k++) ts.push((k - fa) / (fb - fa));
      }
      ts.sort((p, q) => p - q);
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      let last = 0;
      for (const t of ts) if ((t - last) * L > 0.4 && (1 - t) * L > 0.4) { seq.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); last = t; }
      seq.push(b);
    }
    // per-vertex outward normal (averaged over the two segments)
    const n = seq.length; if (n < 2) continue;
    const off = [];
    for (let i = 0; i < n; i++) {
      const a = seq[Math.max(0, i - 1)], b = seq[Math.min(n - 1, i + 1)];
      let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      off.push([tz, -tx]);
    }
    for (let i = 0; i < n - 1; i++) {
      const p = seq[i], q = seq[i + 1], op = off[i], oq = off[i + 1];
      const hp = T.H(p[0], p[1]), hq = T.H(q[0], q[1]);
      const pb = [p[0] + op[0] * KERB_W, p[1] + op[1] * KERB_W], qb = [q[0] + oq[0] * KERB_W, q[1] + oq[1] * KERB_W];
      const hpb = T.H(pb[0], pb[1]), hqb = T.H(qb[0], qb[1]);
      const P0 = [p[0], hp - 0.03, p[1]], Q0 = [q[0], hq - 0.03, q[1]], P1 = [p[0], hp + KERB_H, p[1]], Q1 = [q[0], hq + KERB_H, q[1]];
      const P2 = [pb[0], hpb + KERB_BACK, pb[1]], Q2 = [qb[0], hqb + KERB_BACK, qb[1]];
      // face (towards the road = left of travel): normal -outward
      const fn = [-(op[0] + oq[0]) / 2, 0, -(op[1] + oq[1]) / 2];
      tri(P0, P1, Q1, fn); tri(P0, Q1, Q0, fn);
      // sloped top: normal mostly up, tilted outward
      const s = (KERB_H - KERB_BACK) / KERB_W, l = Math.hypot(1, s), tn = [-fn[0] * s / l, 1 / l, -fn[2] * s / l];
      tri(P1, P2, Q2, tn); tri(P1, Q2, Q1, tn);
      // back face down to the sidewalk, so the kerb reads as its own band next to the raised slabs
      const P3 = [pb[0], hpb - 0.03, pb[1]], Q3 = [qb[0], hqb - 0.03, qb[1]], bn = [-fn[0], 0, -fn[2]];
      tri(P2, P3, Q3, bn); tri(P2, Q3, Q2, bn);
      const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      uv.push(along, 0, along, 0.17, along + L, 0.17, along, 0, along + L, 0.17, along + L, 0);
      uv.push(along, 0.17, along, 0.37, along + L, 0.37, along, 0.17, along + L, 0.37, along + L, 0.17);
      uv.push(along, 0.37, along, 0.54, along + L, 0.54, along, 0.37, along + L, 0.54, along + L, 0.37);
      along += L;
    }
  }
  // the winding above follows the travel direction; make every triangle face its normal
  for (let i = 0; i < pos.length; i += 9) {
    const ax = pos[i], ay = pos[i + 1], az = pos[i + 2], bx = pos[i + 3] - ax, by = pos[i + 4] - ay, bz = pos[i + 5] - az, cx = pos[i + 6] - ax, cy = pos[i + 7] - ay, cz = pos[i + 8] - az;
    const nx = by * cz - bz * cy, ny = bz * cx - bx * cz, nz = bx * cy - by * cx;
    if (nx * nor[i] + ny * nor[i + 1] + nz * nor[i + 2] < 0) {
      for (let k = 0; k < 3; k++) { const t = pos[i + 3 + k]; pos[i + 3 + k] = pos[i + 6 + k]; pos[i + 6 + k] = t; }
      const j = (i / 9) * 6; const u0 = uv[j + 2], v0 = uv[j + 3]; uv[j + 2] = uv[j + 4]; uv[j + 3] = uv[j + 5]; uv[j + 4] = u0; uv[j + 5] = v0;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeBoundingSphere();
  return g;
}

// built once (the ground is the same by day, dusk and night); later builds reuse geometries and materials
let CACHE = null;
const LIFT = { asphalt: 0.025, lawn: 0.03, conc: 0.032, white: 0.04, yellow: 0.04 };

export async function build(THREE_, ctx) {
  const t0 = performance.now();
  const root = new THREE.Group(); root.name = 'roads_opus';
  if (!ctx.terrain) { console.warn('[roads] no terrain layer in ctx'); return root; }
  if (!CACHE) {
    const T = terrainGrid(ctx.terrain);
    const std = (o) => new THREE.MeshStandardMaterial(o);
    const tp = (name, s, color, o = {}) => { const t = ctx.texPair(name); for (const k of [t.albedo, t.normal]) k.repeat.set(s, s); return std({ map: t.albedo, normalMap: t.normal, color, roughness: 0.92, ...o }); };
    const ground = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 };
    const decal = { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 };
    const pt = paintTex();
    const lawnT = lawnTex(); lawnT.repeat.set(1 / 3, 1 / 3);
    const mats = {
      asphalt: tp('asphalt', 1 / 5, 0xb9babd, { roughness: 0.95, ...ground }),
      lawn: std({ map: lawnT, roughness: 1, ...ground }),
      conc: tp('path_light', 1 / 2.5, 0xe2ded6, ground),
      white: std({ map: pt, color: 0xf4f4f0, roughness: 0.7, ...decal }),
      yellow: std({ map: pt, color: 0xe0b23a, roughness: 0.7, ...decal }),
      kerb: tp('path_light', 1 / 1.2, 0xd8d5ce, { roughness: 0.9 }),
      kerbRed: std({ color: 0xa8302a, roughness: 0.6 }),
    };
    const geos = [];
    const tm = {};
    for (const [k, b64] of Object.entries(SURF)) {
      const a = performance.now(), polys = decodePolys(b64);
      if (polys.length) geos.push([k, drapeCells(polys, T, LIFT[k], 1)]);
      tm[k] = Math.round(performance.now() - a);
    }
    const a = performance.now();
    geos.push(['kerb', kerbGeometry(decodeLines(KERBS.plain), T)]);
    geos.push(['kerbRed', kerbGeometry(decodeLines(KERBS.red), T)]);
    tm.kerb = Math.round(performance.now() - a);
    let tris = 0; for (const [k, g] of geos) { const n = g.attributes.position.count / 3; tris += n; tm['tri_' + k] = n; }
    CACHE = { geos, mats, tris: Math.round(tris), firstMs: Math.round(performance.now() - t0), tm };
  }
  for (const [k, g] of CACHE.geos) {
    const m = new THREE.Mesh(g, CACHE.mats[k]); m.name = 'roads_' + k;
    m.receiveShadow = true; m.castShadow = false; m.userData.noShadow = true;
    m.matrixAutoUpdate = false;
    root.add(m);
  }
  root.userData.triangles = CACHE.tris;
  const ms = Math.round(performance.now() - t0);
  const info = { tris: CACHE.tris, ms, firstMs: CACHE.firstMs, parts: CACHE.tm, time: ctx.time };
  if (typeof window !== 'undefined') {
    window.__roadsInfo = info;
    if (/lab\.html/.test(location.pathname)) { let pre = document.getElementById('roadsInfo'); if (!pre) { pre = document.createElement('pre'); pre.id = 'roadsInfo'; pre.hidden = true; document.body.appendChild(pre); } pre.textContent = JSON.stringify(info); }
  }
  console.log('[roads opus] triangles', CACHE.tris, 'build ms', ms, '(first build', CACHE.firstMs, 'ms)', JSON.stringify(CACHE.tm));
  return root;
}
