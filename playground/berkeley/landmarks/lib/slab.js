// Paved surfaces as raised slabs, shared by every ground module (grounds, grounds2, groundsw, groundsne, groundsse).
// See SLAB.md for the numbers and the rules.
//
// 1. slabLift(x, z, cls): the height of a slab top over the terrain at (x, z). One continuous field for the whole map, so
//    two modules always meet with no step: PAVE in the open, rising to the roads module's kerb top within KERB_HOLD of a
//    kerb line, dropping to the roads asphalt where paving runs onto the carriageway with no kerb (driveways, the joins at
//    the central box). dg and beds sit a little lower (class offsets).
// 2. slabSides(...): vertical side faces along every outer edge of a module's slabs, from the top down to FOOT below the
//    terrain, in the same material a little darker. No face where the slab meets another slab of the same module at the
//    same height or higher, at a kerb (the roads kerb face is there), on the open edge of the road asphalt (flush), or across
//    the module's own border (the neighbour module's slab continues there).
// 3. Car roads of the ground modules ('road' layer, see gen/roadsplit.py) are drawn exactly like the roads module: its dark
//    asphalt material at its lift, its kerbs (kerbs.js) and its white paint. roadMaterials(ctx) / groundKerbs(name, T).
// The draped tops keep the terrain-grid cutting of each module; only their lift changes (a function instead of a constant).
import * as THREE from 'three';
import { SURF as ROAD_SURF, KERBS } from '../roads/data.js';
import { KERBS_GROUND } from './kerbs.js?v=2';
import { paintTex } from '../roads/tex.js?v=2';

export const SLAB = {
  PAVE: 0.08,       // walks, plazas, paths in lawns, service roads, courts: top over the terrain
  KERB: 0.14,       // = KERB_H in roads/model.js: sidewalks along a kerbed street meet the kerb top flush
  OPEN: 0.025,      // = LIFT.asphalt in roads/model.js: paving that runs onto the road asphalt with no kerb
  DG: 0.06,         // decomposed granite
  MULCH: 0.05,      // planting beds (mulch / bark)
  KERB_HOLD: 2.5,   // full kerb height within this distance of a kerb line (m)
  KERB_RAMP: 6.0,   // back to PAVE at this distance (smooth ramp in between)
  OPEN_RAMP: 3.0,   // from OPEN at an unkerbed asphalt edge back to the local height at this distance
  FOOT: 0.10,       // side faces reach this far below the terrain (no gaps on slopes)
  SIDE_DARK: 0.8,   // side face colour = top colour x this
};
// slab classes; any other surface (lawn, turf, dirt, ground, pool...) stays a flat drape at its old lift
export const SLAB_CLASS = {
  asphalt: 'pave', concrete: 'pave', brick: 'pave', pavers: 'pave', plaza: 'pave', sett: 'pave', wood: 'pave',
  court: 'pave', courtg: 'pave', track: 'pave', dg: 'dg', mulch: 'mulch', bed: 'mulch',
};
const OFF = { pave: 0, dg: SLAB.DG - SLAB.PAVE, mulch: SLAB.MULCH - SLAB.PAVE };
const sm = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// ------------------------------------------------------------------ roads data (same packing as roads/model.js)
function i16(b64) { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return new Int16Array(u.buffer); }
function readRing(a, k) {
  const n = a[k], out = new Float64Array(2 * n); let x = a[k + 1] * 32768 + a[k + 2], z = a[k + 3] * 32768 + a[k + 4]; k += 5;
  out[0] = x / 100; out[1] = z / 100;
  for (let i = 1; i < n; i++) { x += a[k++]; z += a[k++]; out[2 * i] = x / 100; out[2 * i + 1] = z / 100; }
  return [out, k];
}
function decodeRings(b64, polys) {
  const a = i16(b64), out = []; let k = 0;
  if (polys) { while (k < a.length) { const nr = a[k++]; for (let r = 0; r < nr; r++) { const [ring, k2] = readRing(a, k); out.push(ring); k = k2; } } }
  else { while (k < a.length) { const [ring, k2] = readRing(a, k); out.push(ring); k = k2; } }
  return out;
}

// segment sets in a dense bucket grid (CELL m), each segment registered in every cell within R of it
const CELL = 8;
function segGrid(segs, R) {   // segs: Float64Array [ax, az, bx, bz] * n
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < segs.length; i += 2) { const x = segs[i], z = segs[i + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  x0 -= R + CELL; z0 -= R + CELL; x1 += R + CELL; z1 += R + CELL;
  const nx = Math.max(1, Math.ceil((x1 - x0) / CELL)), nz = Math.max(1, Math.ceil((z1 - z0) / CELL)), cells = new Array(nx * nz);
  for (let s = 0; s < segs.length; s += 4) {
    const ax = segs[s], az = segs[s + 1], bx = segs[s + 2], bz = segs[s + 3];
    const i0 = Math.floor((Math.min(ax, bx) - R - x0) / CELL), i1 = Math.floor((Math.max(ax, bx) + R - x0) / CELL);
    const j0 = Math.floor((Math.min(az, bz) - R - z0) / CELL), j1 = Math.floor((Math.max(az, bz) + R - z0) / CELL);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const c = j * nx + i; (cells[c] ||= []).push(s); }
  }
  const dist = (x, z, cap) => {
    const i = Math.floor((x - x0) / CELL), j = Math.floor((z - z0) / CELL);
    if (i < 0 || j < 0 || i >= nx || j >= nz) return cap;
    const L = cells[j * nx + i]; if (!L) return cap;
    let best = cap * cap;
    for (let k = 0; k < L.length; k++) {
      const s = L[k], ax = segs[s], az = segs[s + 1], ex = segs[s + 2] - ax, ez = segs[s + 3] - az;
      const l2 = ex * ex + ez * ez; let t = l2 > 0 ? ((x - ax) * ex + (z - az) * ez) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const dx = x - ax - ex * t, dz = z - az - ez * t, d2 = dx * dx + dz * dz;
      if (d2 < best) best = d2;
    }
    return Math.sqrt(best);
  };
  return { dist, n: segs.length / 4 };
}

let FIELD = null;
function field() {
  if (FIELD) return FIELD;
  const t0 = performance.now();
  const ks = [];
  for (const b64 of [KERBS.plain, KERBS.red, ...Object.values(KERBS_GROUND)]) for (const r of decodeRings(b64, false)) for (let i = 2; i < r.length; i += 2) ks.push(r[i - 2], r[i - 1], r[i], r[i + 1]);
  const kerb = segGrid(new Float64Array(ks), SLAB.KERB_RAMP);
  // the asphalt outline minus the kerbed stretches: pieces of <= 1 m whose middle is more than 0.3 m from any kerb line
  const os = [];
  for (const r of decodeRings(ROAD_SURF.asphalt, true)) {
    const n = r.length / 2;
    for (let i = 0; i < n; i++) {
      const ax = r[2 * i], az = r[2 * i + 1], bx = r[(2 * i + 2) % r.length], bz = r[(2 * i + 3) % r.length];
      const l = Math.hypot(bx - ax, bz - az), m = Math.max(1, Math.ceil(l));
      let run = -1;
      for (let j = 0; j <= m; j++) {
        const open = j < m && kerb.dist(ax + (bx - ax) * (j + 0.5) / m, az + (bz - az) * (j + 0.5) / m, 1) > 0.3;
        if (open && run < 0) run = j;
        if (!open && run >= 0) { os.push(ax + (bx - ax) * run / m, az + (bz - az) * run / m, ax + (bx - ax) * j / m, az + (bz - az) * j / m); run = -1; }
      }
    }
  }
  const open = segGrid(new Float64Array(os), SLAB.OPEN_RAMP);
  const P = SLAB.PAVE, K = SLAB.KERB, O = SLAB.OPEN, H = SLAB.KERB_HOLD, R = SLAB.KERB_RAMP, OR = SLAB.OPEN_RAMP;
  const exact = (x, z) => {
    const dK = kerb.dist(x, z, R);
    const Lk = dK <= H ? K : P + (K - P) * sm((R - dK) / (R - H));
    const dO = open.dist(x, z, OR);
    return dO >= OR ? Lk : Lk + (O - Lk) * sm(1 - dO / OR);
  };
  // sampled on a 1 m lattice in 32 m tiles made on first use (the field only varies over metres), read back bilinearly
  const TS = 32, NG = TS + 1, tiles = new Map();
  const tile = (ti, tj) => {
    const key = ti * 100003 + tj;
    let t = tiles.get(key);
    if (t === undefined) {
      t = new Float32Array(NG * NG); let flat = true;
      for (let j = 0; j < NG; j++) for (let i = 0; i < NG; i++) { const v = exact(ti * TS + i, tj * TS + j); t[j * NG + i] = v; if (v !== P) flat = false; }
      if (flat) t = null;
      tiles.set(key, t);
    }
    return t;
  };
  const pave = (x, z) => {
    const ti = Math.floor(x / TS), tj = Math.floor(z / TS), t = tile(ti, tj);
    if (t === null) return P;
    const fx = x - ti * TS, fz = z - tj * TS, i = Math.min(TS - 1, Math.floor(fx)), j = Math.min(TS - 1, Math.floor(fz)), s = fx - i, u = fz - j, k = j * NG + i;
    return (t[k] * (1 - s) + t[k + 1] * s) * (1 - u) + (t[k + NG] * (1 - s) + t[k + NG + 1] * s) * u;
  };
  FIELD = { pave, exact, kerb, open, ms: Math.round(performance.now() - t0) };
  return FIELD;
}

// top of a slab of class cls ('pave' | 'dg' | 'mulch') over the terrain at (x, z)
export function slabLift(x, z, cls = 'pave') {
  const L = field().pave(x, z) + (OFF[cls] || 0);
  return L < 0.015 ? 0.015 : L;
}
// lift for a surface key: a function for slab classes, the given constant otherwise
export function liftFor(key, fallback) {
  const c = SLAB_CLASS[key];
  if (!c) return fallback;
  return (x, z) => slabLift(x, z, c);
}
// a stair end standing on the ground (within 5 cm of the terrain) lands on the slab top
export function stairEnd(T, x, z, y) { const h = T.H(x, z); return Math.abs(y - h) < 0.05 ? h + slabLift(x, z) : y; }

// the five ground modules tile the map (boxes x0, z0, x1, z1, from their opus/gen scripts); inArea(name)(x, z) is true
// strictly inside the module's own area (1 cm), so no side face stands on a border between two modules
const AREAS = {
  grounds: [[-305, -230, 185, 240]],
  grounds2: [[-262, -1e4, 132, -230], [-232, 240, 142, 1e4]],
  groundsw: [[-1e4, -1e4, -305, 1e4], [-305, 240, -232, 1e4], [-305, -1e4, -262, -230]],
  groundsne: [[185, -1e4, 1e4, 96], [132, -1e4, 185, -230]],
  groundsse: [[185, 96, 1e4, 1e4], [142, 240, 185, 1e4]],
};
export function inArea(name) {
  const B = AREAS[name];
  return (x, z) => { for (const b of B) if (x > b[0] + 0.01 && x < b[2] - 0.01 && z > b[1] + 0.01 && z < b[3] - 0.01) return true; return false; };
}

// the side material: the top's material, a little darker, without the polygon offset of the draped tops
export function sideMaterial(m) {
  const s = m.clone();
  if (s.color) s.color.multiplyScalar(SLAB.SIDE_DARK);
  s.polygonOffset = false; s.polygonOffsetFactor = 0; s.polygonOffsetUnits = 0;
  return s;
}

// ------------------------------------------------------------------ side faces
// parts: [{ key, cls, polys, geo, uvSize }] - polys: [[ring, ...], ...] with rings of [x, z] pairs (outer first, then holes),
// geo: the draped top (non-indexed; its x-z triangles say what is covered). inside(x, z): is the point in this module's own
// territory (outside it the neighbour's slab is assumed to continue). Returns Map key -> BufferGeometry.
export function slabSides(T, parts, inside = () => true) {
  const t0 = performance.now(), F = field();
  // coverage, tested locally: a probe just outside one ring's edge is covered when the nearest edge of another ring (within
  // NEAR) has the probe on its inner side - two slabs meeting edge to edge (materials, tiles) share their boundary.
  // Every ring edge in C-metre buckets (compressed rows): [ax, az, bx, bz, inward x, inward z, ring id, class offset]
  const C = 1.0, NEAR = 0.06;
  const sides = new Map();
  let ne = 0; for (const p of parts) for (const rings of p.polys) for (const r of rings) ne += r.length;
  if (!ne) return sides;
  const E = new Float64Array(ne * 8);
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, q = 0, rid = 0;
  for (const p of parts) {
    const o = OFF[p.cls] || 0;
    for (const rings of p.polys) {
      rings.forEach((r, ri) => {
        const n = r.length; let A2 = 0;
        for (let i = 0; i < n; i++) { const a = r[i], b = r[(i + 1) % n]; A2 += a[0] * b[1] - b[0] * a[1]; }
        // outward: right of travel for a CCW outer ring, left for a CCW hole
        const sgn = (A2 > 0) === (ri === 0) ? 1 : -1;
        for (let i = 0; i < n; i++) {
          const a = r[i], b = r[(i + 1) % n], ex = b[0] - a[0], ez = b[1] - a[1], l = Math.hypot(ex, ez) || 1, t = q * 8;
          E[t] = a[0]; E[t + 1] = a[1]; E[t + 2] = b[0]; E[t + 3] = b[1]; E[t + 4] = -sgn * ez / l; E[t + 5] = sgn * ex / l; E[t + 6] = rid; E[t + 7] = o;
          if (a[0] < x0) x0 = a[0]; if (a[0] > x1) x1 = a[0]; if (a[1] < z0) z0 = a[1]; if (a[1] > z1) z1 = a[1];
          q++;
        }
        rid++;
      });
    }
  }
  ne = q;
  x0 -= 2 * C; z0 -= 2 * C;
  const nx = Math.ceil((x1 - x0) / C) + 3, nz = Math.ceil((z1 - z0) / C) + 3, cnt = new Int32Array(nx * nz + 1);
  const span = (k, f) => {
    const t = k * 8;
    const i0 = Math.floor((Math.min(E[t], E[t + 2]) - NEAR - x0) / C), i1 = Math.floor((Math.max(E[t], E[t + 2]) + NEAR - x0) / C);
    const j0 = Math.floor((Math.min(E[t + 1], E[t + 3]) - NEAR - z0) / C), j1 = Math.floor((Math.max(E[t + 1], E[t + 3]) + NEAR - z0) / C);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(j * nx + i);
  };
  for (let k = 0; k < ne; k++) span(k, (c) => { cnt[c + 1]++; });
  for (let c = 0; c < nx * nz; c++) cnt[c + 1] += cnt[c];
  const fill = cnt.slice(0, nx * nz), list = new Int32Array(cnt[nx * nz]);
  for (let k = 0; k < ne; k++) span(k, (c) => { list[fill[c]++] = k; });
  // is the probe (x, z), just outside an edge of ring `own`, covered by a slab of class offset >= o?
  const cover = (x, z, own, o) => {
    const i = Math.floor((x - x0) / C), j = Math.floor((z - z0) / C);
    if (i < 0 || j < 0 || i >= nx || j >= nz) return false;
    const c = j * nx + i;
    let best = NEAR * NEAR, hit = -1;
    for (let k = cnt[c], e = cnt[c + 1]; k < e; k++) {
      const t = list[k] * 8;
      if (E[t + 6] === own) continue;
      const ax = E[t], az = E[t + 1], ex = E[t + 2] - ax, ez = E[t + 3] - az, l2 = ex * ex + ez * ez;
      let s = l2 > 0 ? ((x - ax) * ex + (z - az) * ez) / l2 : 0; s = s < 0 ? 0 : s > 1 ? 1 : s;
      const dx = x - ax - ex * s, dz = z - az - ez * s, d2 = dx * dx + dz * dz;
      if (d2 < best) { best = d2; hit = t; }
    }
    if (hit < 0) return false;
    // inner side of that edge (measured from its line, so a probe right on it counts as inside)
    return E[hit + 7] >= o - 0.005 && (x - E[hit]) * E[hit + 4] + (z - E[hit + 1]) * E[hit + 5] >= -0.005;
  };
  // SAMPLE: coverage probes along each edge (m); PROBE: probe distance outside the edge. A face may cut a corner of the slab
  // by up to TOLP_IN (the top overhangs it) but stand out of it by only TOLP_OUT; its top runs LIP above the straight line
  // between its ends, which may pass below the slab edge by up to LIP (never a gap) and above it by up to TOLY - LIP
  const SAMPLE = 0.8, PROBE = 0.03, TOLP_IN = 0.05, TOLP_OUT = 0.015, TOLY = 0.02, LIP = 0.006;
  // grid-line parameters in (t0, t1) crossed by the segment a -> b (u, w, u + w integer: the terrain's triangle edges)
  const cuts = (ax, az, bx, bz, t0_, t1_, out) => {
    const ua = (ax - T.x0) / T.dx, wa = (az - T.z0) / T.dz, ub = (bx - T.x0) / T.dx, wb = (bz - T.z0) / T.dz, ts = [];
    for (const [fa, fb] of [[ua, ub], [wa, wb], [ua + wa, ub + wb]]) {
      if (Math.abs(fb - fa) < 1e-9) continue;
      const lo = Math.min(fa, fb), hi = Math.max(fa, fb);
      for (let k = Math.floor(lo) + 1; k < hi; k++) { const t = (k - fa) / (fb - fa); if (t > t0_ + 1e-6 && t < t1_ - 1e-6) ts.push(t); }
    }
    ts.sort((p, q) => p - q);
    for (const t of ts) out.push(t);
  };
  rid = 0;   // ring ids again, in the same order
  for (const p of parts) {
    const myOff = OFF[p.cls] || 0, cls = p.cls, uvs = p.uvSize || 2;
    const pos = [], nor = [], uv = [];
    const pt = (x, z) => { const h = T.H(x, z); return [x, z, h + slabLift(x, z, cls), h]; };
    // greedy simplification of a run: indices of P kept so every dropped point passes test(A, B, q, t, d)
    // (t: position along the chord A -> B, d: offset from it in plan, positive outwards)
    const simplify = (P, sgn, test) => {
      const keep = [0];
      let s = 0;
      while (s < P.length - 1) {
        let e = s + 1;
        for (let e2 = s + 2; e2 < P.length && e2 - s <= 40; e2++) {
          const A = P[s], B = P[e2], ex = B[0] - A[0], ez = B[1] - A[1], l2 = ex * ex + ez * ez;
          if (l2 < 1e-8) break;
          const l = Math.sqrt(l2);
          let ok = true;
          for (let k = s + 1; k < e2; k++) {
            const q = P[k], t = ((q[0] - A[0]) * ex + (q[1] - A[1]) * ez) / l2;
            if (t <= 0 || t >= 1 || !test(A, B, q, t, sgn * ((q[0] - A[0]) * ez - (q[1] - A[1]) * ex) / l)) { ok = false; break; }
          }
          if (!ok) break;
          e = e2;
        }
        keep.push(e); s = e;
      }
      return keep;
    };
    // top edge: within TOLP_IN / TOLP_OUT of the slab edge in plan, LIP .. TOLY - LIP above it (never below: no gap)
    const topTest = (A, B, q, t, d) => { if (d > TOLP_IN || d < -TOLP_OUT) return false; const dy = A[2] + (B[2] - A[2]) * t + LIP - q[2]; return dy >= 0 && dy <= TOLY; };
    // foot: buried (>= 3 cm under the terrain at every dropped point), up to 8 cm inside the edge in plan (the face may lean in)
    const footTest = (A, B, q, t, d) => d <= 0.08 && d >= -TOLP_OUT && A[3] + (B[3] - A[3]) * t - SLAB.FOOT <= q[3] - 0.03;
    // a run of boundary points -> one strip between the simplified top edge and the (coarser) simplified foot
    const emitRun = (P, sgn) => {
      const top = simplify(P, sgn, topTest), bot = simplify(P, sgn, footTest);
      const s = [0]; for (let k = 1; k < P.length; k++) s.push(s[k - 1] + Math.hypot(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]));
      const T_ = (k) => [P[k][0], P[k][2] + LIP, P[k][1], s[k] / uvs, (P[k][2] + LIP) / uvs];
      const B_ = (k) => [P[k][0], P[k][3] - SLAB.FOOT, P[k][1], s[k] / uvs, (P[k][3] - SLAB.FOOT) / uvs];
      // one triangle; k0 .. k1: the stretch of P it spans (its outward reference direction)
      const tri = (a, b, c, k0, k1) => {
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        let nx = uy * vz - uz * vy, nz = ux * vy - uy * vx;
        const ex = P[k1][0] - P[k0][0], ez = P[k1][1] - P[k0][1], ox = sgn * ez, oz = -sgn * ex;
        if (nx * ox + nz * oz < 0) { const t = b; b = c; c = t; }
        // the normal shading uses the stretch's outward direction (the face is vertical up to the foot's small lean)
        const l = Math.hypot(ox, oz) || 1;
        for (const v of [a, b, c]) { pos.push(v[0], v[1], v[2]); nor.push(ox / l, 0, oz / l); uv.push(v[3], v[4]); }
      };
      let i = 0, j = 0;
      while (i < top.length - 1 || j < bot.length - 1) {
        const nt = i < top.length - 1 ? top[i + 1] : Infinity, nb = j < bot.length - 1 ? bot[j + 1] : Infinity;
        if (nt <= nb) { tri(T_(top[i]), B_(bot[j]), T_(nt), Math.min(top[i], bot[j]), nt); i++; }
        else { tri(T_(top[i]), B_(bot[j]), B_(nb), Math.min(top[i], bot[j]), nb); j++; }
      }
    };
    for (const rings of p.polys) {
      rings.forEach((ring, ri) => {
        const own = rid++;
        const n = ring.length; if (n < 3) return;
        let A2 = 0; for (let i = 0; i < n; i++) { const a = ring[i], b = ring[(i + 1) % n]; A2 += a[0] * b[1] - b[0] * a[1]; }
        // outward (away from the polygon's interior): right of travel for a CCW outer ring, left for a CCW hole
        const sgn = (A2 > 0) === (ri === 0) ? 1 : -1;
        // probe intervals around the ring: [edge i, t0, t1, need]
        const iv = [];
        for (let i = 0; i < n; i++) {
          const a = ring[i], b = ring[(i + 1) % n], ex = b[0] - a[0], ez = b[1] - a[1], l = Math.hypot(ex, ez);
          if (l < 0.005) continue;
          const ox = sgn * ez / l, oz = -sgn * ex / l, m = Math.max(1, Math.ceil(l / SAMPLE));
          const needAt = (t) => { const px = a[0] + ex * t + ox * PROBE, pz = a[1] + ez * t + oz * PROBE; return !cover(px, pz, own, myOff) && inside(px, pz) && F.kerb.dist(px, pz, 1) > 0.2 && F.open.dist(px, pz, 1) > 0.2; };
          const first = iv.length;
          for (let j = 0; j < m; j++) iv.push([i, j / m, (j + 1) / m, needAt((j + 0.5) / m)]);
          // where the answer changes inside the edge, move the boundary between the two probes to the change (to ~3 cm)
          for (let j = first + 1; j < iv.length; j++) {
            if (iv[j][3] === iv[j - 1][3]) continue;
            let lo = (iv[j - 1][1] + iv[j - 1][2]) / 2, hi = (iv[j][1] + iv[j][2]) / 2;
            for (let it = 0; it < 5; it++) { const mid = (lo + hi) / 2; if (needAt(mid) === iv[j - 1][3]) lo = mid; else hi = mid; }
            iv[j - 1][2] = iv[j][1] = (lo + hi) / 2;
          }
        }
        const N = iv.length; if (!N) return;
        let start = iv.findIndex((v) => !v[3]);
        const closed = start < 0; if (closed) start = 0;
        let P = null;
        const flush = () => { if (P && P.length > 1) emitRun(P, sgn); P = null; };
        for (let c = 0; c < N; c++) {
          const [i, t0_, t1_, need] = iv[(start + c) % N];
          if (!need) { flush(); continue; }
          const a = ring[i], b = ring[(i + 1) % n], ex = b[0] - a[0], ez = b[1] - a[1];
          if (!P) P = [pt(a[0] + ex * t0_, a[1] + ez * t0_)];
          const ts = []; cuts(a[0], a[1], b[0], b[1], t0_, t1_, ts);
          // the probe stations inside an edge are no vertices: the top is straight between grid lines; keep the edge's end and run ends
          const nx_ = iv[(start + c + 1) % N];
          if (t1_ > 1 - 1e-9 || !nx_[3] || nx_[0] !== i || (closed && c === N - 1)) ts.push(t1_);
          for (const t of ts) P.push(pt(a[0] + ex * t, a[1] + ez * t));
        }
        flush();
      });
    }
    if (!pos.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeBoundingSphere();
    if (sides.has(p.key)) { const prev = sides.get(p.key); sides.set(p.key, mergePair(prev, g)); } else sides.set(p.key, g);
  }
  slabSides.lastMs = Math.round(performance.now() - t0);
  return sides;
}
function mergePair(a, b) {
  const g = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'uv']) {
    const A = a.attributes[k].array, B = b.attributes[k].array, C = new Float32Array(A.length + B.length);
    C.set(A); C.set(B, A.length); g.setAttribute(k, new THREE.BufferAttribute(C, a.attributes[k].itemSize));
  }
  g.computeBoundingSphere(); return g;
}
export function fieldInfo() { const F = field(); return { kerbSegs: F.kerb.n, openSegs: F.open.n, ms: F.ms }; }

// ------------------------------------------------------------------ car roads of the ground modules (= roads module)
// lifts and uv scale of the roads module (roads/model.js LIFT, drapeCells uvSize 1)
export const ROAD = { LIFT: 0.025, PAINT_LIFT: 0.04, UV: 1 };
// the roads module's materials: same texture pair, repeat, colour, roughness and polygon offsets
export function roadMaterials(ctx) {
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const tp = (name, s, color, o = {}) => { const t = ctx.texPair(name); for (const k of [t.albedo, t.normal]) k.repeat.set(s, s); return std({ map: t.albedo, normalMap: t.normal, color, roughness: 0.92, ...o }); };
  const ground = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 };
  const decal = { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 };
  return {
    road: tp('asphalt', 1 / 5, 0xb9babd, { roughness: 0.95, ...ground }),
    paint: std({ map: paintTex(), color: 0xf4f4f0, roughness: 0.7, ...decal }),
    kerb: tp('path_light', 1 / 1.2, 0xd8d5ce, { roughness: 0.9 }),
  };
}
// kerbs (after roads/model.js kerbGeometry): a vertical face on the road side from below the asphalt up to KERB_H, a flat
// top 0.2 m wide standing 6 mm proud of the sidewalk slab (SLAB.KERB 14 cm), so the kerb reads as its own band at the
// sidewalk edge, and a back face down into the ground where lawn, not paving, is behind it; split where the grid lines cross
const KERB_H = 0.146, KERB_W = 0.2, KERB_BACK = 0.146;
export function kerbGeometry(lines, T) {
  const pos = [], nor = [], uv = [];
  const tri = (a, b, c, n) => { for (const p of [a, b, c]) { pos.push(p[0], p[1], p[2]); nor.push(n[0], n[1], n[2]); } };
  let along = 0;
  for (const flat of lines) {
    const pts = []; for (let i = 0; i < flat.length; i += 2) pts.push([flat[i], flat[i + 1]]);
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
      const fn = [-(op[0] + oq[0]) / 2, 0, -(op[1] + oq[1]) / 2];
      tri(P0, P1, Q1, fn); tri(P0, Q1, Q0, fn);
      const s = (KERB_H - KERB_BACK) / KERB_W, l = Math.hypot(1, s), tn = [-fn[0] * s / l, 1 / l, -fn[2] * s / l];
      tri(P1, P2, Q2, tn); tri(P1, Q2, Q1, tn);
      const P3 = [pb[0], hpb - 0.03, pb[1]], Q3 = [qb[0], hqb - 0.03, qb[1]], bn = [-fn[0], 0, -fn[2]];
      tri(P2, P3, Q3, bn); tri(P2, Q3, Q2, bn);
      const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      uv.push(along, 0, along, 0.17, along + L, 0.17, along, 0, along + L, 0.17, along + L, 0);
      uv.push(along, 0.17, along, 0.37, along + L, 0.37, along, 0.17, along + L, 0.37, along + L, 0.17);
      uv.push(along, 0.37, along, 0.54, along + L, 0.54, along, 0.37, along + L, 0.54, along + L, 0.37);
      along += L;
    }
  }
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
// the kerb geometry of one ground module's car roads (null when it has none)
export function groundKerbs(name, T) {
  const b = KERBS_GROUND[name]; if (!b) return null;
  const g = kerbGeometry(decodeRings(b, false), T);
  return g.attributes.position.count ? g : null;
}
