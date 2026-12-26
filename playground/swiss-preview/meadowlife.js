// Meadow life for the Swiss ground: grass tufts with wind gusts, alpine flower clusters, clover, butterflies, shrubs at
// edges and around houses, alpenrose above 1600 m, stones on scree, mushrooms in the woods. Near the camera only.
// Port of the UC Berkeley lawn system (playground/berkeley/lawnlife/lawnlife.js: geometries, banded size classes, tile
// manager, sway), driven here by data instead of a top-down render: the land-cover class raster (landcover.js), the forest
// mask and the terrain mesh of the finest drawn tile (fields.js tileProbe), plus altitude and slope.
// No ring: every size class thins out per tuft (stable random threshold) and shrinks over its own wide band, the tufts are
// tinted with the ground shader's colour for that class (so blades change texture, not colour), and the terrain shader
// carries a blade-like texture further out. Auto quality step-down (high -> low -> off) when frames stay slow.
import * as THREE from 'three';
import { U as SU, CURV_VERT, ATMOS, SHADOW, RELIEF, parcelHue } from './shaders.js?v=c1227b';   // [light] parcelHue
import { C, PARCEL_COL, PARCEL_H, parcelState, parcelJit } from './landcover.js?v=18';
import { tileProbe } from './fields.js?v=c1227b';

const TS = 8;
const FAR_R = 150;   // [meadow] outer radius of the far ring (shrubs / hedges / stones only)
const MFX = new URLSearchParams(location.search).get('meadowfx') !== '0';   // [meadow] bench A/B: ?meadowfx=0 = no weeds / hedges / molehills, old grass bands
const QUALITY = [
  { name: 'high', cells: [0.27, 0.6, 1.1], bands: [[7, 18], [15, 38], [30, 72]], rMax: 78, deco: 1 },   // ~40 % fewer blades (frame budget)
  { name: 'low', cells: [0.32, 0.6, 1.15], bands: [[6, 16], [14, 34], [28, 70]], rMax: 76, deco: 0.6 },
];
const hash2 = (a, b, c = 0) => { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0; };
const rng = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const vnoise = (x, z) => { const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz); const h = (i, j) => hash2(i, j, 77) / 4294967296; return (h(ix, iz) * (1 - sx) + h(ix + 1, iz) * sx) * (1 - sz) + (h(ix, iz + 1) * (1 - sx) + h(ix + 1, iz + 1) * sx) * sz; };
const lin = (hex) => new THREE.Color(hex);
const STRIDE = 11;
const BLK = 4;
// roads / paths / rails (the roads layer's own surface triangles, read only) rasterised at 0.5 m: no blade, flower or stone
// on pavement, gravel paths or tracks. [perf] in blocks of 50 m, each only when somebody asks for a point in it: the whole
// square kilometre in one go held up the picture for up to 150 ms whenever a flight reached a new square of a town
const RG = 0.5, RN = 2000, RB = 100, RK = RN / RB;
function roadGrid(s) {
  if (s._grass) return s._grass;
  const d = s.data, pos = d.pos, idx = d.idx, nI = d.lod?.[2] || idx.length, S = new Uint32Array(RK * RK + 1);   // [meadow] lod[2] = every road, track and path (lod[0] was major roads only: grass through paths, c9 / c27)
  const box = (t) => {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3, ax = pos[a] / RG, ay = -pos[a + 2] / RG, bx = pos[b] / RG, by = -pos[b + 2] / RG, cx = pos[c] / RG, cy = -pos[c + 2] / RG;
    X0 = Math.max(0, Math.floor(Math.min(ax, bx, cx) - 1)); X1 = Math.min(RN - 1, Math.ceil(Math.max(ax, bx, cx) + 1)); Y0 = Math.max(0, Math.floor(Math.min(ay, by, cy) - 1)); Y1 = Math.min(RN - 1, Math.ceil(Math.max(ay, by, cy) + 1));
  };
  let X0 = 0, X1 = 0, Y0 = 0, Y1 = 0;
  const each = (f) => { for (let t = 0; t < nI; t += 3) { box(t); if (X1 < X0 || Y1 < Y0) continue; const i1 = Math.floor(X1 / RB), j1 = Math.floor(Y1 / RB); for (let j = Math.floor(Y0 / RB); j <= j1; j++) for (let i = Math.floor(X0 / RB); i <= i1; i++) f(j * RK + i, t); } };
  each((k) => { S[k + 1]++; }); for (let k = 0; k < RK * RK; k++) S[k + 1] += S[k];
  const at = S.slice(0, RK * RK), L = new Uint32Array(S[RK * RK]); each((k, t) => { L[at[k]++] = t; });
  return (s._grass = { pos, idx, S, L, B: new Array(RK * RK) });
}
function roadBlock(G, k) {
  const { pos, idx, S, L } = G, g = new Uint8Array(RB * RB), bx0 = (k % RK) * RB, by0 = Math.floor(k / RK) * RB, e = 0.75 * Math.hypot(1, 1);   // ~0.5 m dilation (cell centre tolerance in edge units)
  for (let q = S[k]; q < S[k + 1]; q++) {
    const t = L[q], a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ax = pos[a] / RG, ay = -pos[a + 2] / RG, bx = pos[b] / RG, by = -pos[b + 2] / RG, cx = pos[c] / RG, cy = -pos[c + 2] / RG;
    const ar = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); if (Math.abs(ar) < 1e-6) continue;
    const x0 = Math.max(bx0, Math.floor(Math.min(ax, bx, cx) - 1)), x1 = Math.min(bx0 + RB - 1, Math.ceil(Math.max(ax, bx, cx) + 1));
    const y0 = Math.max(by0, Math.floor(Math.min(ay, by, cy) - 1)), y1 = Math.min(by0 + RB - 1, Math.ceil(Math.max(ay, by, cy) + 1));
    const sg = ar > 0 ? 1 : -1, l1 = Math.hypot(bx - ax, by - ay), l2 = Math.hypot(cx - bx, cy - by), l3 = Math.hypot(ax - cx, ay - cy);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const X = x + 0.5, Y = y + 0.5;
      if (sg * ((bx - ax) * (Y - ay) - (by - ay) * (X - ax)) / l1 > -e && sg * ((cx - bx) * (Y - by) - (cy - by) * (X - bx)) / l2 > -e && sg * ((ax - cx) * (Y - cy) - (ay - cy) * (X - cx)) / l3 > -e) g[(y - by0) * RB + x - bx0] = 1;
    }
  }
  return (G.B[k] = g);
}
export function roadsAt() {   // -> (x, z) => true on a road / path surface; null when no roads tile covers the point yet
  const R = window.roads, W = window.streets?.nets.length ? window.streets : null; if (!R?.tiles && !W) return null;   // [streets] also the smooth streets of the whole country
  const list = []; for (const s of R?.tiles.values() || []) if (s.state === 2 && s.data && s.mesh) list.push(s);
  if (!list.length && !W) return null;
  let last = null;
  const f = (x, z) => {
    if (W?.on(x, z)) return true;
    let s = last;
    if (!s || x < s.mesh.position.x || x >= s.mesh.position.x + 1000 || z > s.mesh.position.z || z <= s.mesh.position.z - 1000) {
      s = null; for (const t of list) { const o = t.mesh.position; if (x >= o.x && x < o.x + 1000 && z <= o.z && z > o.z - 1000) { s = t; break; } }
      if (!s) return false; last = s;
    }
    const o = s.mesh.position, ix = Math.floor((x - o.x) / RG), iy = Math.floor((o.z - z) / RG);
    if (!(ix >= 0 && iy >= 0 && ix < RN && iy < RN)) return false;
    const G = roadGrid(s), i = ix / RB | 0, j = iy / RB | 0, k = j * RK + i; return (G.B[k] || roadBlock(G, k))[(iy - j * RB) * RB + ix - i * RB] === 1;
  };
  f.tiles = list.length + (W ? 1000 * W.nets.length : 0); f.covers = (x, z) => !!W || list.some((t) => { const o = t.mesh.position; return x >= o.x && x < o.x + 1000 && z <= o.z && z > o.z - 1000; }); return f;
}   // cells per block side (4 x 8 m = 32 m)   // x y z yaw | sx sy sway class-or-kind | r g b

// ------------------------------------------------------------------ geometries (from lawnlife.js, unchanged shapes)
function GB(only = -1) { return { pos: [], col: [], msk: [], nor: [], kd: [], k: 0, only }; }
// only >= 0: keep that kind's triangles (one geometry per bloom kind: the merged one drew all six kinds on top of each
// other at every flower, 174 triangles instead of 14-84)
function tri(g, a, b, c, col, mask = 1, cb = col, cc = col) { if (g.only >= 0 && g.k !== g.only) return; g.pos.push(...a, ...b, ...c); g.col.push(...col, ...cb, ...cc); g.msk.push(mask, mask, mask); g.kd.push(g.k, g.k, g.k); }
function finish(g, withNormals) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3)); geo.setAttribute('aCol', new THREE.Float32BufferAttribute(g.col, 3));
  geo.setAttribute('aMask', new THREE.Float32BufferAttribute(g.msk, 1)); geo.setAttribute('aKind', new THREE.Float32BufferAttribute(g.kd, 1));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(withNormals ? g.nor : g.pos.map((v, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return geo;
}
const G3 = (v) => [v, v, v];
function tuftGeometry() {
  // 10 bent blades (root pair, bend pair, tip: 3 triangles). The position holds only the middle line of a blade; the way to its
  // edge is in 'normal' in real metres (grass does not use a normal for its light), so a blade keeps its real width of 5-9 mm
  // however large the tuft is scaled, and the shader widens it with the distance, where it would be thinner than a pixel
  const g = GB(), r = rng(11), N = 10, wd = [];
  for (let k = 0; k < N; k++) {
    const a = (k * 2.399) + (r() - 0.5) * 0.7, ca = Math.cos(a), sa = Math.sin(a), h = 0.11 + r() * 0.19, bend = r(), lean = 0.025 + bend * bend * 0.12, rho = 0.008 + Math.sqrt(k / N) * 0.085, w = 0.0026 + r() * 0.002;
    const f = a + (r() - 0.5) * 2.2, tx = -Math.sin(f), tz = Math.cos(f), bx = ca * rho, bz = sa * rho, q = [bx + ca * lean * 0.32, h * 0.6, bz + sa * lean * 0.32], t = [bx + ca * lean, h * (1 - bend * 0.12), bz + sa * lean], b = [bx, 0, bz];
    const dry = k % 5 === 3 ? 1 : 0, v = 0.86 + r() * 0.3, c0 = [0.42 * v, 0.44 * v, 0.4 * v], c1 = dry ? [1.35 * v, 1.12 * v, 1.2 * v] : [0.92 * v, 1.0 * v, 0.9 * v], c2 = dry ? [1.9, 1.45, 1.9] : [1.35 * v, 1.3 * v, 1.15 * v];
    tri(g, b, b, q, c0, 1, c0, c1); tri(g, b, q, q, c0, 1, c1, c1); tri(g, q, q, t, c1, 1, c1, c2);
    for (const e of [-1, 1, 0.8, -1, 0.8, -0.8, -0.8, 0.8, 0]) wd.push(tx * w * e, 0, tz * w * e);
  }
  g.nor = wd; return finish(g, true);
}
function icoFaces(g, cx, cy, cz, rad, sy, seed, colFn, detail = 0) {
  const ico = new THREE.IcosahedronGeometry(1, detail).toNonIndexed(), p = ico.attributes.position;
  const jit = (x, y, z) => 1 + (hash2(Math.round(x * 40), Math.round(y * 40), Math.round(z * 40) + seed) / 4294967296 - 0.5) * 0.3;
  for (let i = 0; i < p.count; i += 3) {
    const V = [];
    for (let k = 0; k < 3; k++) { const x = p.getX(i + k), y = p.getY(i + k), z = p.getZ(i + k), j = jit(x, y, z); let py = y * j * sy; if (py < -0.2 * sy) py = -0.2 * sy; V.push([cx + x * j * rad, cy + py * rad, cz + z * j * rad]); }
    const ux = V[1][0] - V[0][0], uy = V[1][1] - V[0][1], uz = V[1][2] - V[0][2], vx = V[2][0] - V[0][0], vy = V[2][1] - V[0][1], vz = V[2][2] - V[0][2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const fy = (V[0][1] + V[1][1] + V[2][1]) / 3, c = colFn(fy, ny, hash2(i, seed, 3) / 4294967296);
    g.pos.push(...V[0], ...V[1], ...V[2]); g.col.push(...c, ...c, ...c); g.msk.push(1, 1, 1); g.kd.push(g.k, g.k, g.k); { const q = [0, 1, 2].map((k) => { const x = p.getX(i + k), y = p.getY(i + k), z = p.getZ(i + k), l = Math.hypot(x, y * 1.2, z) || 1; return [(x / l + nx) * 0.5, (y * 1.2 / l + ny) * 0.5, (z / l + nz) * 0.5]; });
      for (const v of q) { const l = Math.hypot(...v) || 1; g.nor.push(v[0] / l, v[1] / l, v[2] / l); } }   // smooth rounded shading, no flat facets
  }
}
// [meadow] blooms in real metres (instances scale ~0.85-1.15): small clusters of tiny heads (1-3 cm) on thin stems at
// different heights, petals cupped or tilted, eye darker, petal tips lighter. The old single 7-13 cm discs, scaled flat to
// 2-5 cm and lit from straight up, read as white and yellow paper squares (owner: 'square thin sheets').
// 0 star heads (daisy / campion / yarrow-like, tinted white or red-pink), 1 buttercup cups, 2 clover heads,
// 3 dandelion (flat rayed head + leaf rosette), 4 seed stalks, 5 nodding bells (gentian / bellflower)
function bloomGeometry(only) {
  const g = GB(only), st = [0.13, 0.22, 0.05], stT = [0.19, 0.29, 0.07], r = rng(31 + Math.max(0, only));
  const P = (o, a, rad, y) => [o[0] + Math.cos(a) * rad, o[1] + y, o[2] + Math.sin(a) * rad];
  g.wd = [];   // stems hold their middle line only, the way to the edge is in 'normal' (as the grass): the shader keeps them at least a pixel wide
  const strip = (A, B, wa, wb, ca, cb, mask = 0) => { for (const [dx, dz] of [[1, 0], [0, 1]]) for (const q of [[[A, -wa, ca], [A, wa, ca], [B, wb, cb]], [[A, -wa, ca], [B, wb, cb], [B, -wb, cb]]]) { const n0 = g.pos.length; tri(g, q[0][0], q[1][0], q[2][0], q[0][2], mask, q[1][2], q[2][2]); if (g.pos.length > n0) for (let i = 0; i < 3; i++) { const w = q[i][1], o = n0 + 3 * i; g.wd[o] = dx * w; g.wd[o + 2] = dz * w; } } };
  const stem = (x, z, hh, lx = 0, lz = 0, w = 0.0017) => { const m = [x + lx * 0.3, hh * 0.5, z + lz * 0.3], t = [x + lx, hh, z + lz], sm = [0.16, 0.25, 0.06]; strip([x, 0, z], m, w, w * 0.85, st, sm); strip(m, t, w * 0.85, w * 0.65, sm, stT); return t; };
  const leaf = (a, len, wd, y = 0.006) => { const c = Math.cos(a), s = Math.sin(a); tri(g, [-s * wd, y, c * wd], [s * wd, y, -c * wd], [c * len, y + len * 0.35, s * len], [0.09, 0.16, 0.04], 0, [0.09, 0.16, 0.04], [0.16, 0.25, 0.07]); };
  // a flower head: n petals around o, radius R, tilted by (tx, tz), cup = how much the petals rise
  const head = (o, n, R, wPet, cup, tx, tz, eyeR, eyeC) => {
    const tilt = (v) => [v[0], v[1] + (v[0] - o[0]) * tx + (v[2] - o[2]) * tz, v[2]];
    const a0 = r() * 6.283;
    for (let i = 0; i < n; i++) { const a = a0 + i / n * 6.283;
      const Q = (f, d, u) => tilt(P(o, a + wPet * f, R * d, R * cup * u)), z = Math.max(eyeR * 0.8 / R, 0.08), b0 = Q(-0.6, z, 0), b1 = Q(0.6, z, 0), cb = G3(0.6), cm = G3(0.95), ct = G3(1.15);   // a petal: narrow foot, broad middle, rounded tip
      if (n > 8) { tri(g, b0, b1, Q(0.7, 1, 1), cb, 1, cb, ct); tri(g, b0, Q(0.7, 1, 1), Q(-0.7, 1, 1), cb, 1, ct, ct); continue; }
      const m0 = Q(-0.95, 0.66, 0.55), m1 = Q(0.95, 0.66, 0.55), t0 = Q(-0.42, 0.97, 1), t1 = Q(0.42, 0.97, 1);
      tri(g, b0, b1, m1, cb, 1, cb, cm); tri(g, b0, m1, m0, cb, 1, cm, cm); tri(g, m0, m1, t1, cm, 1, cm, ct); tri(g, m0, t1, t0, cm, 1, ct, ct); }
    if (eyeR > 0) for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283, b = (i + 1) / 5 * 6.283; tri(g, tilt([o[0], o[1] + eyeR * 0.6, o[2]]), tilt(P(o, a, eyeR, 0.001)), tilt(P(o, b, eyeR, 0.001)), eyeC, 0); }
  };
  const tl = () => [(r() - 0.5) * 0.9, (r() - 0.5) * 0.9];
  g.k = 0; { leaf(0.4, 0.05, 0.008); leaf(2.6, 0.045, 0.008); leaf(4.5, 0.04, 0.007);
    for (let q = 0; q < 3; q++) { const a = q * 2.1 + r(), d = 0.012 + r() * 0.02, hh = 0.11 + r() * 0.12, t = tl();
      const o = stem(Math.cos(a) * d, Math.sin(a) * d, hh, Math.cos(a) * 0.012, Math.sin(a) * 0.012);
      head(o, q === 2 ? 5 : 8, 0.011 + r() * 0.006, q === 2 ? 0.5 : 0.24, q === 2 ? 0.5 : 0.12, t[0], t[1], 0.0035, [0.92, 0.66, 0.08]); } }
  g.k = 1; { leaf(1.0, 0.045, 0.012); leaf(3.6, 0.04, 0.011);
    for (let q = 0; q < 4; q++) { const a = q * 1.6 + r(), d = 0.01 + r() * 0.03, hh = 0.13 + r() * 0.14, t = tl();
      const o = stem(Math.cos(a) * d, Math.sin(a) * d, hh, Math.cos(a) * 0.02, Math.sin(a) * 0.02);
      head(o, 5, 0.009 + r() * 0.004, 0.55, 0.8, t[0], t[1], 0.0025, [0.8, 0.72, 0.1]); } }
  g.k = 2; { leaf(0.6, 0.03, 0.012); leaf(2.7, 0.03, 0.012); leaf(4.8, 0.03, 0.012);
    const ico = new THREE.IcosahedronGeometry(1, 0).toNonIndexed(), p = ico.attributes.position;
    for (let q = 0; q < 2; q++) { const a = q * 3 + r(), hh = 0.07 + q * 0.04 + r() * 0.03, o = stem(Math.cos(a) * 0.015, Math.sin(a) * 0.015, hh);
      for (let i = 0; i < p.count; i += 3) { const V = [0, 1, 2].map((k) => [o[0] + p.getX(i + k) * 0.009, o[1] + 0.008 + p.getY(i + k) * 0.011, o[2] + p.getZ(i + k) * 0.009]); tri(g, V[0], V[1], V[2], G3(0.7 + 0.5 * (p.getY(i) + 1) / 2)); } } }
  g.k = 3; { for (let i = 0; i < 6; i++) leaf(i * 1.05 + 0.3, 0.07 + (i % 3) * 0.015, 0.012);
    const o = stem(0, 0, 0.12, 0.01, 0.004, 0.0028), t = tl(); head(o, 14, 0.017, 0.13, 0.1, t[0] * 0.6, t[1] * 0.6, 0.004, [0.95, 0.7, 0.05]);
    head([o[0], o[1] + 0.002, o[2]], 9, 0.011, 0.16, 0.3, t[0] * 0.6, t[1] * 0.6, 0, null); }
  g.k = 4; for (let k = 0; k < 3; k++) { const a = k * 2.1 + 0.4, lean = 0.02 + k * 0.006, hh = 0.16 + k * 0.03, ca = Math.cos(a), sa = Math.sin(a), tx = ca * lean, tz = sa * lean, sc = [0.3, 0.32, 0.14];
    strip([0, 0, 0], [tx, hh, tz], 0.0014, 0.0009, sc, [0.45, 0.42, 0.2]);
    const hr = 0.0032, top = [tx + ca * 0.007, hh + 0.05, tz + sa * 0.007], low = [tx, hh - 0.004, tz], ry = hh + 0.014;   // a slender ear, thickest in its lower third
    for (let q = 0; q < 4; q++) { const a0 = q * Math.PI / 2, a1 = (q + 1) * Math.PI / 2; const A = [tx + Math.cos(a0) * hr, ry, tz + Math.sin(a0) * hr], B = [tx + Math.cos(a1) * hr, ry, tz + Math.sin(a1) * hr], cq = G3(q & 1 ? 0.6 : 0.85); tri(g, A, B, top, cq, 1, cq, G3(1.05)); tri(g, low, B, A, G3(0.5), 1, cq, cq); } }
  g.k = 5; { leaf(0.8, 0.035, 0.008); leaf(3.9, 0.035, 0.008);   // 2-3 nodding bells on arching stems
    for (let q = 0; q < 3; q++) { const a = q * 2.1 + r(), hh = 0.08 + r() * 0.07, o = stem(Math.cos(a) * 0.01, Math.sin(a) * 0.01, hh, Math.cos(a) * 0.025, Math.sin(a) * 0.025);
      const b = [o[0] + Math.cos(a) * 0.006, o[1] - 0.004, o[2] + Math.sin(a) * 0.006], m = [b[0] + Math.cos(a) * 0.01, b[1] - 0.016, b[2] + Math.sin(a) * 0.01];
      for (let i = 0; i < 5; i++) { const a0 = i / 5 * 6.283, a1 = (i + 1) / 5 * 6.283, rr = 0.0095, f0 = G3(0.38 + 0.12 * (i & 1)), f1 = G3(1.25 - 0.4 * (i & 1));
        tri(g, [b[0] + Math.cos(a0) * 0.003, b[1], b[2] + Math.sin(a0) * 0.003], [b[0] + Math.cos(a1) * 0.003, b[1], b[2] + Math.sin(a1) * 0.003], [m[0] + Math.cos(a1) * rr, m[1], m[2] + Math.sin(a1) * rr], f0, 1, f0, f1);
        tri(g, [b[0] + Math.cos(a0) * 0.003, b[1], b[2] + Math.sin(a0) * 0.003], [m[0] + Math.cos(a1) * rr, m[1], m[2] + Math.sin(a1) * rr], [m[0] + Math.cos(a0) * rr, m[1], m[2] + Math.sin(a0) * rr], f0, 1, f1, f1); } } }
  g.nor = Array.from({ length: g.pos.length }, (_, i) => g.wd[i] || 0); return finish(g, true);
}
function butterflyGeometry() { const g = GB(), c = G3(1); for (const s of [-1, 1]) { tri(g, [0, 0, 0], [s * 0.05, 0, -0.04], [s * 0.075, 0, 0], c, 1); tri(g, [0, 0, 0], [s * 0.075, 0, 0], [s * 0.045, 0, 0.045], c, 1, G3(0.8), G3(0.8)); } tri(g, [-0.004, 0, -0.03], [0.004, 0, -0.03], [0, 0, 0.04], G3(0.15), 0); return finish(g); }
function cloverGeometry() { const g = GB(); for (let k = 0; k < 3; k++) { const a = k * Math.PI * 2 / 3 + 0.4, cx = Math.cos(a) * 0.05, cz = Math.sin(a) * 0.05, rr = 0.055; for (let i = 0; i < 6; i++) { const p = (j) => [cx + Math.cos(j * Math.PI / 3) * rr, 0.03 + 0.012 * Math.cos(j), cz + Math.sin(j * Math.PI / 3) * rr]; tri(g, [cx, 0.055, cz], p(i), p(i + 1), [1.1, 1.1, 1.1], 1, [0.7, 0.7, 0.7], [0.7, 0.7, 0.7]); } } return finish(g); }
function shrubGeometry() {
  // [meadow] c22 'prettier bushes, like the trees': a dark core of a few small lumps inside a shell of ~90 small leaves
  // (6-12 cm diamonds, tilted out from an irregular ellipsoid, each its own shade, lighter at the top and the tips), normals
  // from the bush centre so it shades as one volume; the leaves break the outline like foliage instead of smooth blobs
  const g = GB(), rr = rng(77), C0 = [0, 0.3, 0];
  const core = (fy, ny, r) => { const s = 0.26 + 0.3 * Math.min(1, fy / 0.6) + (r - 0.5) * 0.08; return [s * 0.95, s, s * 0.85]; };
  for (let i = 0; i < 5; i++) { const a = rr() * 6.283, d = rr() * 0.16; icoFaces(g, Math.cos(a) * d, 0.2 + rr() * 0.14, Math.sin(a) * d, 0.24 + rr() * 0.06, 0.8, 9 + i, core, 0); }
  g.ctr = C0;
  for (let i = 0; i < 90; i++) {
    let u = rr() * 1.35 - 0.35; const ph = rr() * 6.283, sq = Math.sqrt(Math.max(0, 1 - u * u));
    const R = 0.43 * (0.9 + rr() * 0.16) * (1 + 0.06 * Math.sin(ph * 3 + u * 5));   // round 3: rounder, a little larger
    const nx = sq * Math.cos(ph), ny = u, nz = sq * Math.sin(ph);
    const p = [C0[0] + nx * R, Math.max(0.03, C0[1] + ny * R * 0.78), C0[2] + nz * R];
    let tx = -nz, tz = nx; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
    const bx = ny * tz, by = nz * tx - nx * tz, bz = -ny * tx, an = rr() * 6.283, ca = Math.cos(an), sa = Math.sin(an);
    const Lx = ca * tx + sa * bx, Ly = sa * by, Lz = ca * tz + sa * bz, Wx = -sa * tx + ca * bx, Wy = ca * by, Wz = -sa * tz + ca * bz;
    const L = 0.11 + rr() * 0.06, W = L * 0.5, lift = 0.15;   // round 3: bigger, flatter leaves close the shell (less dotty)
    const tip = [p[0] + (Lx + nx * lift) * L, p[1] + (Ly + ny * lift) * L, p[2] + (Lz + nz * lift) * L];
    const mid = [p[0] + (Lx + nx * 0.15) * L * 0.5, p[1] + (Ly + ny * 0.15) * L * 0.5, p[2] + (Lz + nz * 0.15) * L * 0.5];
    const l = [mid[0] + Wx * W, mid[1] + Wy * W, mid[2] + Wz * W], rt = [mid[0] - Wx * W, mid[1] - Wy * W, mid[2] - Wz * W];
    const v = (0.3 + 0.6 * Math.min(1, p[1] / 0.68) + 0.3 * Math.max(0, ny)) * (0.93 + rr() * 0.14), cb = [v * 0.88 * 0.95, v * 0.88, v * 0.88 * 0.85], ct = [v * 1.06 * 0.97, v * 1.06, v * 1.06 * 0.84];   // sky-lit top, dark underside (AO)
    triN(g, p, l, tip, cb, cb, ct, C0, 0.75); triN(g, p, tip, rt, cb, ct, cb, C0, 0.75);
  }
  return finish(g, true);
}
// the shrub before the feedback round (bench A/B 'nomeadow' swaps it back in)
function shrubGeometryOld() {
  const g = GB(), col = (fy, ny, r) => { const s = 0.5 + 0.55 * Math.max(0, Math.min(1, fy / 0.55)) + (ny > 0.5 ? 0.12 : 0) + (r - 0.5) * 0.3; return [s * 0.95, s, s * 0.85]; };
  [[0, 0.2, 0, 0.36, 0.85], [0.3, 0.14, 0.12, 0.26, 0.8], [-0.28, 0.15, 0.14, 0.27, 0.85], [0.08, 0.12, -0.3, 0.27, 0.8], [-0.12, 0.38, 0, 0.24, 0.8], [0.2, 0.3, -0.14, 0.2, 0.8], [-0.1, 0.1, 0.32, 0.22, 0.8]].forEach((b, i) => icoFaces(g, b[0], b[1], b[2], b[3], b[4], 5 + i, col, 0));
  return finish(g, true);
}
// [meadow] far stand-in for shrubs (45-165 m): three flattened lumps, 60 triangles, the near shrub's mean shade
function shrubFarGeometry() {
  const g = GB(), col = (fy, ny, r) => { const s = 0.4 + 0.45 * Math.min(1, fy / 0.6) + (r - 0.5) * 0.2; return [s * 0.95, s, s * 0.85]; };
  [[0, 0.24, 0, 0.36, 0.8], [0.2, 0.18, 0.12, 0.26, 0.75], [-0.18, 0.18, -0.1, 0.27, 0.75]].forEach((b, i) => icoFaces(g, b[0], b[1], b[2], b[3], b[4], 31 + i, col, 0));
  return finish(g, true);
}
// [meadow] c23 insects. A fly / mosquito: dark body, two greyish wings (1 cm at scale 1). A dragonfly: a 7 cm blue-green body
// and four 4 cm wings. Both use the butterfly flight (circles at a height, wing flap).
function insectGeometry() { const g = GB(), b = G3(1), w = G3(3.5);
  tri(g, [-0.0015, 0, -0.005], [0.0015, 0, -0.005], [0, 0, 0.005], b, 1); tri(g, [0, -0.0015, -0.005], [0, 0.0015, -0.005], [0, 0, 0.005], b, 1);
  for (const s of [-1, 1]) tri(g, [0, 0, 0.001], [s * 0.007, 0, -0.001], [s * 0.005, 0, -0.005], w, 1);
  return finish(g); }
function dragonflyGeometry() { const g = GB(), b = [0.6, 1.2, 1.3], w = G3(1.3);
  tri(g, [-0.003, 0, -0.045], [0.003, 0, -0.045], [0, 0, 0.025], b, 0); tri(g, [0, -0.003, -0.045], [0, 0.003, -0.045], [0, 0, 0.025], b, 0);
  for (const s of [-1, 1]) for (const zz of [0.012, 0.0]) tri(g, [0, 0, zz + 0.004], [s * 0.042, 0.002, zz + 0.002], [s * 0.04, 0.002, zz - 0.006], w, 1, G3(1.3), G3(1.0));
  return finish(g); }
// [bush] Fable art 9: moss on the upper faces (green-olive), pale lichen speckles, darker foot; the per-instance tint picks how mossy
const STONEFX = new URLSearchParams(location.search).get('stonefx') !== '0';   // [bush] ?stonefx=0 = the old boulders (A/B)
function stoneGeometry() { const g = GB(); if (!STONEFX) { icoFaces(g, 0, 0.12, 0, 0.3, 0.55, 3, (fy, ny, r) => G3(0.75 + 0.35 * ny + (r - 0.5) * 0.2), 0); return finish(g, true); } icoFaces(g, 0, 0.12, 0, 0.3, 0.55, 3, (fy, ny, r) => { const s = 0.72 + 0.35 * ny + (r - 0.5) * 0.2;
  if (r > 0.88) return [s * 1.1, s * 1.08, s * 0.98];                                     // pale lichen speckle (yellow-grey)
  // moss: darker and olive on the upper faces (moss is darker than the rock, never a green lift: under the blue sky fill a
  // green lift reads mint); ~0.36 : 0.40 : 0.28 at full moss, i.e. a dark olive
  const m = Math.max(0, ny - 0.4) * 0.8, d = 1 - 0.3 * m; return [s * d * (1 - 0.1 * m), s * d, s * d * (1 - 0.3 * m)]; }, 1); return finish(g, true); }
function mushroomGeometry() {
  const g = GB(), stem = [1.0, 0.92, 0.75], gill = [0.45, 0.36, 0.25], M = 8, cap = [[0.062, 0.062], [0.058, 0.078], [0.044, 0.094], [0.02, 0.105], [0, 0.108]];
  const sp = (a, r, y) => [Math.cos(a) * r, y, Math.sin(a) * r];
  for (let i = 0; i < 6; i++) { const a0 = i / 6 * 6.283, a1 = (i + 1) / 6 * 6.283; tri(g, sp(a0, 0.021, 0), sp(a1, 0.021, 0), sp(a1, 0.016, 0.066), stem, 0); tri(g, sp(a0, 0.021, 0), sp(a1, 0.016, 0.066), sp(a0, 0.016, 0.066), stem, 0); }
  for (let i = 0; i < M; i++) tri(g, [0, 0.06, 0], sp((i + 1) / M * 6.283, 0.062, 0.062), sp(i / M * 6.283, 0.062, 0.062), gill, 0);
  for (let k = 0; k < 4; k++) for (let i = 0; i < M; i++) { const a0 = i / M * 6.283, a1 = (i + 1) / M * 6.283, s = 1.25 - k * 0.1; const p00 = sp(a0, cap[k][0], cap[k][1]), p10 = sp(a1, cap[k][0], cap[k][1]), p01 = sp(a0, cap[k + 1][0], cap[k + 1][1]), p11 = sp(a1, cap[k + 1][0], cap[k + 1][1]); tri(g, p00, p10, p11, G3(s), 1); if (k < 3) tri(g, p00, p11, p01, G3(s), 1); }
  return finish(g);
}

// ------------------------------------------------------------------ [meadow] weeds and herbs: low-poly clumps with rounded
// normals (each vertex's normal leans out from the clump centre, so a clump shades as a volume, not as facets or cards) and
// a darker base (AO in the vertex colour). Colours are in the geometry (linear); the instance colour is a +-10 % jitter.
function GN() { const g = GB(); g.ctr = [0, 0.2, 0]; return g; }
function triN(g, a, b, c, ca, cb = ca, cc = ca, ctr = g.ctr, k = 0.65) {
  g.pos.push(...a, ...b, ...c); g.col.push(...ca, ...cb, ...cc); g.msk.push(1, 1, 1); g.kd.push(0, 0, 0);
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  let fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx; const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl; if (fy < 0) { fx = -fx; fy = -fy; fz = -fz; }
  for (const v of [a, b, c]) { let x = v[0] - ctr[0], y = (v[1] - ctr[1]) * 0.8 + 0.25, z = v[2] - ctr[2]; const l = Math.hypot(x, y, z) || 1; x = x / l * k + fx * (1 - k); y = y / l * k + fy * (1 - k); z = z / l * k + fz * (1 - k); const m = Math.hypot(x, y, z) || 1; g.nor.push(x / m, y / m, z / m); }
}
const ao = (c, y, h) => { const f = 0.45 + 0.55 * Math.min(1, Math.max(0, y / h)); return [c[0] * f, c[1] * f, c[2] * f]; };
// a leaf blade from base b along azimuth a: length L, width W, rising to height H at its tip (bent), n segments
function leafN(g, b, a, L, W, H, col, tipCol, n = 3, hRef = 0.5, droop = 0.4) {
  const ca = Math.cos(a), sa = Math.sin(a), px = -sa, pz = ca, pts = [];
  for (let i = 0; i <= n; i++) { const t = i / n, w = W * Math.sin(Math.PI * Math.min(0.98, 0.15 + t * 0.85)) * (i === n ? 0 : 1), y = b[1] + H * (Math.sin(t * Math.PI * 0.5) - droop * t * t), d = L * t;
    pts.push([[b[0] + ca * d - px * w, y, b[2] + sa * d - pz * w], [b[0] + ca * d, y + W * 0.25, b[2] + sa * d], [b[0] + ca * d + px * w, y, b[2] + sa * d + pz * w]]); }
  const C = (v) => { const t = Math.min(1, Math.max(0, v[1] / hRef)); return ao([col[0] + (tipCol[0] - col[0]) * t, col[1] + (tipCol[1] - col[1]) * t, col[2] + (tipCol[2] - col[2]) * t], v[1], hRef); };
  for (let i = 0; i < n; i++) { const A = pts[i], B = pts[i + 1];
    for (const [p, q] of [[0, 1], [1, 2]]) { triN(g, A[p], A[q], B[q], C(A[p]), C(A[q]), C(B[q])); triN(g, A[p], B[q], B[p], C(A[p]), C(B[q]), C(B[p])); } }
}
function stalkN(g, b, top, w, col, tcol) { tri(g, [b[0] - w, b[1], b[2]], [b[0] + w, b[1], b[2]], top, col, 1, col, tcol); tri(g, [b[0], b[1], b[2] - w], [b[0], b[1], b[2] + w], top, col, 1, col, tcol); for (let i = 0; i < 6; i++) g.nor.push(0, 1, 0); }
function weedGeometry(kind) {
  const g = GN(), r = rng(101 + kind);
  const DG = [0.05, 0.1, 0.025], LG = [0.1, 0.17, 0.04];
  if (kind === 0) {   // dock (Blacke): broad oval leaves, 0.25-0.4 m, from a rosette; a rusty seed stalk
    g.ctr = [0, 0.05, 0];
    for (let i = 0; i < 8; i++) leafN(g, [0, 0.01, 0], i * 0.785 + r() * 0.5, 0.25 + r() * 0.15, 0.07 + r() * 0.03, 0.12 + r() * 0.12, [0.05, 0.09, 0.02], [0.09, 0.15, 0.035], 3, 0.25, 0.6);
    const t = [0.03, 0.75, 0.01]; stalkN(g, [0, 0, 0], t, 0.008, [0.12, 0.07, 0.03], [0.25, 0.09, 0.04]);
    for (let i = 0; i < 6; i++) { const y = 0.4 + i * 0.06, a = i * 2.4; stalkN(g, [0.03 * y / 0.75, y, 0.01 * y / 0.75], [Math.cos(a) * 0.06, y + 0.08, Math.sin(a) * 0.06], 0.006, [0.2, 0.07, 0.03], [0.3, 0.1, 0.04]); }
  } else if (kind === 1) {   // nettles: a patch of 5 upright stems with opposite, toothed, drooping leaf pairs
    g.ctr = [0, 0.35, 0];
    for (let s = 0; s < 5; s++) { const sx = (r() - 0.5) * 0.35, sz = (r() - 0.5) * 0.35, hh = 0.5 + r() * 0.4;
      stalkN(g, [sx, 0, sz], [sx, hh, sz], 0.005, [0.06, 0.1, 0.03], [0.09, 0.15, 0.04]);
      for (let k = 0; k < 4; k++) { const y = hh * (0.3 + k * 0.18), a = r() * 3.14 + k * 1.57, L = 0.09 - k * 0.012;
        for (const sg of [0, Math.PI]) leafN(g, [sx, y, sz], a + sg, L, 0.03, -0.02, [0.04, 0.08, 0.02], [0.07, 0.13, 0.03], 2, 0.9, 0.2); } }
  } else if (kind === 2) {   // thistle: spiky rosette, a stem with 1-3 purple heads
    g.ctr = [0, 0.1, 0];
    for (let i = 0; i < 7; i++) { const a = i * 0.9 + r() * 0.3, L = 0.18 + r() * 0.08, ca = Math.cos(a), sa = Math.sin(a);
      for (let k = 0; k < 3; k++) { const d0 = L * k / 3, d1 = L * (k + 1) / 3, w = 0.05 * (1 - k / 3), y0 = 0.02 + d0 * 0.4, y1 = 0.02 + d1 * 0.4;
        const c0 = [ca * d0, y0, sa * d0], c1 = [ca * d1, y1, sa * d1], sp = [ca * (d0 + d1) / 2 - sa * w * 1.4, (y0 + y1) / 2 + 0.01, sa * (d0 + d1) / 2 + ca * w * 1.4], sm = [ca * (d0 + d1) / 2 + sa * w * 1.4, (y0 + y1) / 2 + 0.01, sa * (d0 + d1) / 2 - ca * w * 1.4];
        triN(g, c0, c1, sp, ao([0.08, 0.13, 0.06], y0, 0.3), ao([0.1, 0.15, 0.07], y1, 0.3), [0.12, 0.17, 0.08]); triN(g, c0, sm, c1, ao([0.08, 0.13, 0.06], y0, 0.3), [0.12, 0.17, 0.08], ao([0.1, 0.15, 0.07], y1, 0.3)); } }
    const hh = 0.5 + r() * 0.2; stalkN(g, [0, 0, 0], [0.02, hh, 0], 0.007, [0.08, 0.12, 0.05], [0.1, 0.14, 0.06]);
    const ico = new THREE.IcosahedronGeometry(1, 0).toNonIndexed(), p = ico.attributes.position;
    for (const [ox, oy, oz, rad] of [[0.02, hh + 0.02, 0, 0.022], [0.06, hh - 0.08, 0.03, 0.017], [-0.04, hh - 0.12, -0.02, 0.015]]) {
      for (let i = 0; i < p.count; i += 3) { const V = [0, 1, 2].map((k) => [ox + p.getX(i + k) * rad, oy + p.getY(i + k) * rad, oz + p.getZ(i + k) * rad]); const top = p.getY(i) + p.getY(i + 1) + p.getY(i + 2) > 0.5;
        triN(g, V[0], V[1], V[2], top ? [0.4, 0.1, 0.38] : [0.12, 0.16, 0.08], undefined, undefined, [ox, oy, oz], 0.9); } }
  } else if (kind === 3) {   // umbellifer (cow parsley / hogweed): 3 stems with domed white umbels of small florets, cut leaves low
    g.ctr = [0, 0.5, 0];
    for (let i = 0; i < 5; i++) leafN(g, [0, 0.02, 0], i * 1.25 + r() * 0.4, 0.22, 0.06, 0.18, [0.06, 0.11, 0.03], [0.1, 0.17, 0.04], 3, 0.4, 0.5);
    for (let s = 0; s < 3; s++) { const a = s * 2.1 + r(), hh = 0.8 + r() * 0.45, tx = Math.cos(a) * 0.08, tz = Math.sin(a) * 0.08;
      stalkN(g, [Math.cos(a) * 0.02, 0, Math.sin(a) * 0.02], [tx, hh, tz], 0.006, [0.08, 0.13, 0.04], [0.12, 0.17, 0.06]);
      const R = 0.06 + r() * 0.04;
      for (let u = 0; u < 9; u++) { const ua = u * 2.399, ur = R * Math.sqrt((u + 0.5) / 9), cx = tx + Math.cos(ua) * ur, cz = tz + Math.sin(ua) * ur, cy = hh + 0.025 - ur * ur * 4, fr = 0.014;
        stalkN(g, [tx, hh, tz], [cx, cy, cz], 0.0015, [0.1, 0.14, 0.05], [0.12, 0.16, 0.06]);
        for (let k = 0; k < 4; k++) { const b0 = k * 1.5708 + ua, b1 = b0 + 1.5708; triN(g, [cx, cy + 0.004, cz], [cx + Math.cos(b0) * fr, cy, cz + Math.sin(b0) * fr], [cx + Math.cos(b1) * fr, cy, cz + Math.sin(b1) * fr], [0.62, 0.62, 0.56], [0.5, 0.5, 0.45], [0.5, 0.5, 0.45], [tx, hh - 0.05, tz], 0.6); } } }
  } else if (kind === 4) {   // fern: 7 arching fronds, pinnae along each
    g.ctr = [0, 0.15, 0];
    for (let f = 0; f < 7; f++) { const a = f * 0.9 + r() * 0.4, L = 0.5 + r() * 0.25, ca = Math.cos(a), sa = Math.sin(a), px = -sa, pz = ca, N = 6;
      const pt = (t) => [ca * L * t, 0.02 + L * (0.9 * t - 0.95 * t * t), sa * L * t];
      for (let i = 0; i < N; i++) { const t0 = i / N, t1 = (i + 1) / N, A = pt(t0), B = pt(t1), w = 0.09 * Math.sin(Math.PI * (0.2 + 0.8 * t0)) * (1 - t0 * 0.5);
        const cA = ao([0.07, 0.14, 0.03], A[1], 0.3), cB = [0.11, 0.2, 0.05];
        for (const sg of [-1, 1]) { const tip = [(A[0] + B[0]) / 2 + px * w * sg, (A[1] + B[1]) / 2 - 0.02, (A[2] + B[2]) / 2 + pz * w * sg]; triN(g, A, B, tip, cA, cA, cB); } } }
  } else if (kind === 6) {   // [meadow] broad-leaved plantain (path verges, c6): a flat rosette of 6 ribbed oval leaves and 1-3 seed spikes
    g.ctr = [0, 0.02, 0];
    for (let i = 0; i < 6; i++) leafN(g, [0, 0.005, 0], i * 1.05 + r() * 0.4, 0.09 + r() * 0.05, 0.035 + r() * 0.012, 0.025 + r() * 0.02, [0.06, 0.1, 0.03], [0.1, 0.15, 0.05], 3, 0.06, 0.8);
    for (let k = 0; k < 1 + Math.floor(r() * 3); k++) { const a = r() * 6.283, hh = 0.14 + r() * 0.1, tp = [Math.cos(a) * 0.03, hh, Math.sin(a) * 0.03];
      stalkN(g, [0, 0, 0], tp, 0.0025, [0.12, 0.14, 0.06], [0.16, 0.15, 0.08]);
      stalkN(g, [tp[0] * 0.75, hh * 0.72, tp[2] * 0.75], [tp[0] * 1.05, hh + 0.01, tp[2] * 1.05], 0.005, [0.2, 0.17, 0.09], [0.24, 0.2, 0.11]); }
  } else if (kind === 5) {   // bramble / raspberry: arching canes with leaf clusters, low and tangled
    g.ctr = [0, 0.3, 0];
    for (let c = 0; c < 6; c++) { const a = c * 1.05 + r() * 0.5, L = 0.7 + r() * 0.5, ca = Math.cos(a), sa = Math.sin(a);
      const pt = (t) => [ca * L * t, 0.05 + L * (1.1 * t - 1.0 * t * t), sa * L * t];
      for (let i = 0; i < 4; i++) { const A = pt(i / 4), B = pt((i + 1) / 4); stalkN(g, A, B, 0.006, [0.16, 0.08, 0.06], [0.2, 0.1, 0.07]);
        for (let k = 0; k < 3; k++) leafN(g, B, a + (k - 1) * 1.3 + r() * 0.3, 0.07, 0.035, 0.01, [0.04, 0.08, 0.02], [0.06, 0.11, 0.03], 2, 0.8, 0.5); } }
  }
  // leaves let light through: normals leaned to the sky and lighter roots, or a plant between the camera and the sun is a black star
  for (let i = 0; i < g.nor.length; i += 3) { const x = g.nor[i] * 0.45, y = g.nor[i + 1] * 0.45 + 0.75, z = g.nor[i + 2] * 0.45, l = Math.hypot(x, y, z) || 1; g.nor[i] = x / l; g.nor[i + 1] = y / l; g.nor[i + 2] = z / l; }
  for (let i = 0; i < g.col.length; i++) if (g.col[i] < 0.3) g.col[i] = g.col[i] * 0.95 + 0.022;
  return finish(g, true);
}

// ------------------------------------------------------------------ layers (Swiss lighting: shared sun/sky/shadow uniforms)
// boulders seen from close by: grain, cracks and lichen from one noise, relief from its slope; q fades it out with the distance
const ROCKFN = `float rh(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float rn(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(rh(i), rh(i + vec3(1, 0, 0)), f.x), mix(rh(i + vec3(0, 1, 0)), rh(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(rh(i + vec3(0, 0, 1)), rh(i + vec3(1, 0, 1)), f.x), mix(rh(i + vec3(0, 1, 1)), rh(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
float rf(vec3 p) { float a = rn(p * 5.0), b = rn(p * vec3(13.0, 21.0, 13.0) + 7.0); return 0.55 * a + 0.3 * b + 0.15 * rn(p * 47.0) - 0.5 * (1.0 - smoothstep(0.0, 0.07, abs(a - 0.5))) * smoothstep(0.35, 0.6, b); }
void rockSkin(vec3 w, float q, inout vec3 n, inout vec3 c) {
  vec3 p = vec3(mod(w.x, 512.0), w.y, mod(w.z, 512.0)); float h = rf(p), e = 0.012; vec3 g = vec3(rf(p + vec3(e, 0, 0)), rf(p + vec3(0, e, 0)), rf(p + vec3(0, 0, e))) - h;
  n = normalize(n - q * 0.035 / e * (g - n * dot(g, n))); float li = smoothstep(0.62, 0.72, rn(p * 9.0 + 31.0)) * smoothstep(0.35, 0.6, rn(p * 40.0));
  c = mix(vec3(1.0), mix(vec3(0.5 + 1.0 * h), vec3(1.25, 1.22, 0.95), 0.6 * li), q); }`;
const LU = { uBand: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] }, uAglFade: { value: 0 }, uCut: { value: Array.from({ length: 12 }, () => new THREE.Vector4(0, 0, 0, 1)) } };
window.__cut = LU.uCut.value;   // [life] short grass under the everyday scenes: x, z, radius, height share (life.js)
function makeLayer(name, geo, cap, o) {
  const band = o.bands ? LU.uBand : { value: [new THREE.Vector4(o.near ? o.near[0] : -2, o.near ? o.near[1] : -1, o.fade[0], o.fade[1]), new THREE.Vector4(), new THREE.Vector4()] };
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...SU, uBand: band, uAglFade: LU.uAglFade, uCut: LU.uCut, uRefH: { value: o.refH }, uSwayK: { value: o.sway }, uFly: { value: o.fly ? 1 : 0 } },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */`
${CURV_VERT}
attribute vec4 aA; attribute vec4 aB; attribute vec3 aC; attribute float aMask; attribute float aKind; attribute vec3 aCol;
uniform float uTime, uRefH, uSwayK, uFly, uAglFade; uniform vec4 uBand[3], uCut[12]; uniform vec3 uSunDir;
varying vec3 vTint, vW, vN; varying float vH;
void main() {
  float lcy = cos(aA.w), lsy = sin(aA.w);
  vec3 lp = position * vec3(aB.x, aB.y, aB.x), rp;
  float vis = 1.0;
  if (uFly > 0.5) {
    float t = uTime * aB.y + aA.w, ba = t, bb = t * 0.77 + aA.w * 1.7;
    vec3 off = vec3(cos(ba) * aB.x, aB.w + 0.12 * sin(t * 1.9), sin(bb) * aB.x * 0.8);
    vec3 vel = vec3(-sin(ba), 0.0, cos(bb) * 0.6); float th = atan(vel.x, vel.z), fl = uTime * 26.0 + aA.w * 5.0;
    lp = position * aB.z; lp.y += abs(lp.x) * sin(fl); lp.x *= 0.55 + 0.45 * cos(fl);
    vis = (1.0 - smoothstep(18.0, 36.0, length(aA.xyz + off - uCamPos))) * step(0.05, uSunDir.y);
    rp = vec3(lp.x * cos(th) + lp.z * sin(th), lp.y, -lp.x * sin(th) + lp.z * cos(th)) * vis + off;
    vH = 1.0;
  } else {
    float dd = length(aA.xyz - uCamPos);
    ${o.bands ? 'lp.xz += normal.xz * mix(1.0 + 0.25 * step(1.5, aB.w), 4.2 * max(1.0, aB.x), smoothstep(4.0, 17.0, dd));   // the blade edge: real width near, the old cover far' : o.stems ? 'lp.xz += normal.xz * max(1.0, 0.36 * dd) / max(aB.x, 0.5);   // stems never thinner than about a pixel' : ''}
    rp = vec3(lp.x * lcy + lp.z * lsy, lp.y, -lp.x * lsy + lp.z * lcy);
    vec4 bd = uBand[${o.bands ? 'int(aB.w)' : '0'}];
    // thinning: each instance has a stable random threshold (aC is colour; use position hash) and shrinks as it goes
    // [perf] the rank comes with the instance (aB.w = size class + rank * 0.998), so the CPU knows from which distance on
    // an instance is collapsed and draws only the rank-sorted prefix of each block that can still be visible (MeadowLife.cull)
    float rnd = fract(aB.w);
    float f = smoothstep(bd.z, bd.w, dd);
    // thinning by a stable per-instance rank, also as the camera climbs (25-50 m); survivors widen as their neighbours go
    // (coverage stays constant) and shrink in height, so the edge of the 3D grass never reads as a cut-out
    float g = max(f, uAglFade);
    vis = (1.0 - smoothstep(rnd * 0.85, rnd * 0.85 + 0.15, g)) * smoothstep(bd.x, bd.y, dd);
    rp.xz *= (1.0 + 1.1 * g) * step(0.001, vis);   // [meadow] survivors widen a little more: the sward stays full as it thins
    rp.y *= mix(0.25, 1.0, vis) * step(0.001, vis);
    for (int i = 0; i < 12; i++) { vec4 c = uCut[i]; if (c.z <= 0.0) break; vec2 dc = aA.xz - c.xy; float k = 1.0 - smoothstep(c.z * c.z * 0.7, c.z * c.z, dot(dc, dc)); if (k > 0.0) { float f = mix(1.0, uSwayK < 0.5 ? 0.0 : c.w, k); rp.y *= f; if (f < 0.06) rp = vec3(0.0, -9.0, 0.0); } }
    float hh = clamp(position.y / uRefH, 0.0, 1.0);
    float ph = uTime * 1.9 + aA.x * 0.52 + aA.z * 0.41;
    float gw = (0.5 + 0.5 * sin(dot(aA.xz, vec2(0.052, 0.031)) - uTime * 0.8)) * (0.55 + 0.45 * sin(dot(aA.xz, vec2(-0.021, 0.047)) - uTime * 0.45 + 1.3));
    float gust = smoothstep(0.12, 0.7, gw) * uSwayK;
    float bend = hh * hh * aB.z * aB.y * uSwayK * (0.6 + 1.5 * gust);
    rp.x += (sin(ph) + 0.45 * sin(ph * 2.7 + 1.3)) * bend * 0.05 + gust * hh * hh * 0.05 * aB.y;
    rp.z += cos(ph * 0.83 + 0.5) * bend * 0.032 + gust * hh * hh * 0.02 * aB.y;
    vH = hh;
  }
  vec3 wp = aA.xyz + rp;
  vec3 ac = aCol;
  ${o.bands ? '// [meadow] far tufts: blade foot / tip contrast fades into the ground colour (no dark dashes at 20 m)\n  ac = mix(ac, vec3(0.92), 0.8 * smoothstep(9.0, 28.0, length(aA.xyz - uCamPos)));' : ''}
  vTint = ac * (aMask > 0.5 ? aC : vec3(0.6));   // [meadow] mask 0 (stems, leaves, eyes): own colour, not the bloom tint
  vN = normalize(vec3(normal.x * lcy + normal.z * lsy, normal.y, -normal.x * lsy + normal.z * lcy));
  vW = wp;
  gl_Position = projectionMatrix * eyeOf(curved(vec4(wp, 1.0)));
}`,
    fragmentShader: /* glsl */`
uniform vec3 uCamPos;
varying vec3 vTint, vW, vN; varying float vH;
uniform vec3 uGrassTint;
${o.rock ? ROCKFN : ''}
${ATMOS}
${SHADOW}
${RELIEF}
void main() {
  vec3 n = normalize(vN);
  float sh = terrainShadow(vW, vec3(0.0, 1.0, 0.0));
  // same relief light as the terrain shader (photo colour x 1 on flat sunlit ground), so blades match the ground they stand on
  vec3 ln = ${o.solid ? 'n' : 'vec3(0.0, 1.0, 0.0)'};   // blades take the ground's light: same value as the ground beneath
  ${o.rock ? 'vec3 rt = vec3(1.0); { float q = 1.0 - smoothstep(14.0, 40.0, length(vW - uCamPos)); if (q > 0.0) rockSkin(vW, q, ln, rt); }' : ''}
  vec3 col = vTint * ${o.rock ? 'rt *' : ''} ${o.solid ? 'vec3(1.0)' : 'uGrassTint'} * reliefLight(ln, sh, ${o.solid ? '0.75 + 0.25 * n.y' : '0.8 + 0.2 * vH'}) * PHOTO_GAIN;
  col = aerial(col, vW, uCamPos);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
  const g = new THREE.InstancedBufferGeometry();
  g.index = geo.index; for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
  const arr = new Float32Array(cap * STRIDE), ib = new THREE.InstancedInterleavedBuffer(arr, STRIDE, 1); ib.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('aA', new THREE.InterleavedBufferAttribute(ib, 4, 0)); g.setAttribute('aB', new THREE.InterleavedBufferAttribute(ib, 4, 4)); g.setAttribute('aC', new THREE.InterleavedBufferAttribute(ib, 3, 8));
  g.instanceCount = 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.visible = false; mesh.name = 'meadow_' + name;
  return { mesh, ib, arr, cap, geo: g, count: 0, fade: o.fade || null, bands: !!o.bands };
}

// ground colours of the terrain shader per class (linear), so tufts carry the same colour as the ground under them
const GC = {
  hay: [0.065, 0.114, 0.021], mown: [0.1, 0.135, 0.033], ext: [0.085, 0.115, 0.027], pasture: [0.058, 0.105, 0.02], lawn: [0.06, 0.13, 0.022],
  alp: [0.095, 0.105, 0.035], natural: [0.062, 0.115, 0.02], wet: [0.14, 0.135, 0.06], forest: [0.04, 0.07, 0.025],
};
const st8 = (s) => { const v = (s / 255) * 7.13 + 0.17; return v - Math.floor(v); };
const BLOOM = { white: lin(0xfbfaf4), yellow: lin(0xffd21a), purple: lin(0x9a5ad8), puff: lin(0xffffff), straw: lin(0xd9c47a), blue: lin(0x3c60cc), red: lin(0xd8305a), lilac: lin(0x8a6ae0), gold: lin(0xffc010) };
for (const k in BLOOM) BLOOM[k].multiplyScalar(0.72);   // lit petals, never clipped white
const BFLY = [lin(0xffffff), lin(0xffd830), lin(0xff7a1a), lin(0x6aa0ff)];
// [ground] Alain 2026-12-18 'bushes too dark green': lighter, less saturated (were 0x2b4422.. 0x3a4c28)
const SHRUB = [0x4d603a, 0x56683f, 0x485c40, 0x5c6a3d, 0x4a5e47].map(lin), ALPENROSE = [lin(0x44603a), lin(0x506a3e)], ROSE = lin(0xe0407a);
const CAPS = [0xd2b48c, 0x8b5a3c, 0xe8dcc0, 0xc77a3a, 0xb02010].map(lin);
// [bush] Blender bush kit (tools/blender/build_bush_kit.py, notes in kit/BUSH_NOTES.md): 14 species x 3 variants, LOD0 <= 1500
// and LOD1 <= 300 triangles, branch skeletons with leaf sprays (no balls). Replaces the ball shrubs; ?bushkit=0 = old shrubs.
// bush_kit.bin: per mesh int16 positions (mm, three frame), int8 normals (bent to the crown), u8 sqrt(linear albedo x AO).
const BUSHKIT = new URLSearchParams(location.search).get('bushkit') !== '0';
const BUSH_GAIN = 0.66;   // [bush] kit albedo -> app albedo (the app's meadow ground is ~0.6 x the Blender sheet ground)
async function loadBushKit() {
  const base = new URL('./data/kit/bush/', import.meta.url).href;
  const [idx, buf] = await Promise.all([fetch(base + 'bush_kit.json').then((r) => r.json()), fetch(base + 'bush_kit.bin').then((r) => r.arrayBuffer())]);
  const geos = {}, info = {};
  for (const e of idx.meshes) {
    const n = e.n, P = new Int16Array(buf, e.pos, n * 3), N = new Int8Array(buf, e.nor, n * 3), Cc = new Uint8Array(buf, e.col, n * 3);
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) { pos[i] = P[i] / 1000; nor[i] = N[i] / 127; const c = Cc[i] / 255; col[i] = c * c; }
    for (let i = 0; i < n * 3; i += 3) {   // [bush] in-app match (Fable: judge in the app light): 15 % toward grey, a touch cooler / olive like the sward
      const l = 0.3 * col[i] + 0.59 * col[i + 1] + 0.11 * col[i + 2];
      col[i] = (col[i] + (l - col[i]) * 0.15) * 0.96; col[i + 1] += (l - col[i + 1]) * 0.15; col[i + 2] = (col[i + 2] + (l - col[i + 2]) * 0.15) * 1.06;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('aCol', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aMask', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1)); g.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(n), 1));
    geos[`b_${e.sp}${e.v}_${e.lod}`] = g; if (e.lod === 0) info[e.sp + e.v] = e;
  }
  return { geos, info };
}
// [bush] which bush grows here: weighted by altitude, land cover and what the spot borders (water, forest, garden)
const BUSH_SETS = {
  rose: [['alpenrose', 6], ['juniper', 2], ['mugo', 2]],
  highWet: [['willow', 5], ['alder', 4], ['rowan', 1]], highSteep: [['alder', 5], ['mugo', 2], ['juniper', 1.5], ['spruce', 1.5]],
  high: [['spruce', 3], ['juniper', 2.5], ['alder', 2.5], ['rowan', 2]],
  midWet: [['willow', 6], ['alder', 3], ['elder', 1]], midForest: [['spruce', 3], ['hazel', 2.5], ['rowan', 2], ['elder', 1.5], ['bramble', 1]],
  midGarden: [['privet', 5], ['elder', 2], ['wildrose', 1.5], ['hazel', 1.5]],
  mid: [['hazel', 2.5], ['hawthorn', 1.5], ['rowan', 1.5], ['wildrose', 1.5], ['elder', 1], ['alder', 1], ['blackthorn', 1]],
  lowWet: [['willow', 6], ['alder', 2], ['elder', 2]], lowForest: [['hazel', 2.5], ['bramble', 2], ['elder', 2], ['blackthorn', 1.5], ['spruce', 1], ['hawthorn', 1]],
  lowGarden: [['privet', 4.5], ['elder', 1.5], ['wildrose', 1.5], ['hazel', 1.5], ['hawthorn', 1]],
  low: [['hawthorn', 2], ['blackthorn', 2], ['hazel', 2], ['wildrose', 1.5], ['elder', 1.5], ['privet', 1]],
};
function bushPick(o, u) {
  const band = o.alt > 1500 ? 'high' : o.alt > 1000 ? 'mid' : 'low';
  const set = o.rose ? 'rose' : band === 'high' ? (o.wet ? 'highWet' : o.steep > 0.18 ? 'highSteep' : 'high')
    : band + (o.wet ? 'Wet' : o.forest ? 'Forest' : o.garden ? 'Garden' : '');
  const L = BUSH_SETS[set] || BUSH_SETS[band]; let s = 0; for (const [, w] of L) s += w; u *= s;
  for (const [sp, w] of L) { if (u < w) return sp; u -= w; }
  return L[0][0];
}

export class MeadowLife {
  constructor(scene, terrain, camera) {
    this.terrain = terrain; this.camera = camera; this.qi = new URLSearchParams(location.search).get('grass') === 'low' ? 1 : 0;
    if (new URLSearchParams(location.search).get('nograss')) this.qi = 2;
    this.force = new URLSearchParams(location.search).get('grass') === 'force';
    this.Q = QUALITY[Math.min(1, this.qi)];
    this.root = new THREE.Group(); this.root.name = 'meadowlife'; scene.add(this.root);
    this.L = {
      grass: makeLayer('grass', tuftGeometry(), 150000, { refH: 0.3, sway: 1, bands: true }),
      fl0: makeLayer('blooms', bloomGeometry(0), 4000, { refH: 0.4, sway: 1, fade: [22, 36], stems: true }),
      fl1: makeLayer('blooms', bloomGeometry(1), 4000, { refH: 0.4, sway: 1, fade: [22, 36], stems: true }),
      fl2: makeLayer('blooms', bloomGeometry(2), 4000, { refH: 0.4, sway: 1, fade: [22, 36], stems: true }),
      fl3: makeLayer('blooms', bloomGeometry(3), 4000, { refH: 0.4, sway: 1, fade: [22, 36], stems: true }),
      fl4: makeLayer('blooms', bloomGeometry(4), 4000, { refH: 0.4, sway: 1, fade: [22, 36], stems: true }),
      fl5: makeLayer('blooms', bloomGeometry(5), 4000, { refH: 0.4, sway: 1, fade: [22, 36], stems: true }),
      clover: makeLayer('clover', cloverGeometry(), 6000, { refH: 0.06, sway: 0, fade: [18, 28] }),
      shrub: makeLayer('shrubs', shrubGeometry(), 2500, { refH: 1, sway: 0, fade: [45, 60], solid: true }),
      stone: makeLayer('stones', stoneGeometry(), 5000, { refH: 0.2, sway: 0, fade: [70, 110], solid: true, rock: true }),   // [meadow] c8: further out (20 triangles each)
      mush: makeLayer('mushrooms', mushroomGeometry(), 1200, { refH: 0.12, sway: 0, fade: [16, 26] }),
      fly: makeLayer('butterflies', butterflyGeometry(), 600, { refH: 0.1, sway: 0, fade: [99, 99], fly: true }),
      // [meadow] weeds and herbs (one program: the shrubs' solid variant), fading out at 35-75 m
      dock: makeLayer('dock', weedGeometry(0), 3000, { refH: 0.7, sway: 0, fade: [40, 60], solid: true }),
      nettle: makeLayer('nettle', weedGeometry(1), 2000, { refH: 0.9, sway: 0, fade: [35, 55], solid: true }),
      thistle: makeLayer('thistle', weedGeometry(2), 2000, { refH: 0.7, sway: 0, fade: [35, 55], solid: true }),
      umbel: makeLayer('umbel', weedGeometry(3), 3000, { refH: 1.2, sway: 0, fade: [50, 75], solid: true }),
      fern: makeLayer('fern', weedGeometry(4), 3000, { refH: 0.5, sway: 0, fade: [35, 55], solid: true }),
      bramble: makeLayer('bramble', weedGeometry(5), 1500, { refH: 0.7, sway: 0, fade: [45, 65], solid: true }),
      plantain: makeLayer('plantain', weedGeometry(6), 2000, { refH: 0.3, sway: 0, fade: [25, 40], solid: true }),
      // [meadow] far shrubs (c8): a 60-triangle stand-in that takes over from the full shrub at 45-60 m and carries the
      // bushes out to ~160 m (the 80-170 m ring is grown by 'lite' cells: shrubs, hedges and stones only)
      shrubFar: makeLayer('shrubFar', shrubFarGeometry(), 6000, { refH: 1, sway: 0, fade: [115, 145], near: [45, 60], solid: true }),
      insect: makeLayer('insects', insectGeometry(), 1500, { refH: 0.1, sway: 0, fade: [99, 99], fly: true }),
      dfly: makeLayer('dragonflies', dragonflyGeometry(), 300, { refH: 0.1, sway: 0, fade: [99, 99], fly: true }),
    };
    for (let k = 1; k < 6; k++) { this.L['fl' + k].mesh.material.dispose(); this.L['fl' + k].mesh.material = this.L.fl0.mesh.material; }   // one program
    // [bush] kit layers (LOD0 to 45-60 m, LOD1 45-150 m) are added once the kit has loaded; until then the meadow waits (busy),
    // so a shot never mixes the old balls with the kit. On failure the old shrubs stay.
    if (BUSHKIT && this.qi < 2) {
      this.kitWait = true;
      loadBushKit().then((K) => {
        for (const key in K.geos) { const lod = +key.slice(-1); this.L[key] = makeLayer(key, K.geos[key], 16, lod ? { refH: 1, sway: 0, fade: [130, 150], near: [45, 60], solid: true } : { refH: 1, sway: 0, fade: [45, 60], solid: true }); }
        this.kit = K; this.kitWait = false; this.tiles.clear(); this.dirty = true;
      }).catch((err) => { console.warn('[bush] kit failed, keeping the old shrubs', err); this.kitWait = false; });
    }
    // [meadow] weeds share one solid material per fade band group would change the fade: keep their own uniforms but the same
    // shader source, so three links one program for all of them (and the shrubs / stones)
    this.blocks = new Map(); this.genId = 0;   // 32 m blocks (BLK cells), see update()
    this.tiles = new Map(); this.last = new THREE.Vector3(1e9, 0, 1e9); this.desired = []; this.queue = []; this.dirty = false; this.active = false;
    this.frames = []; this.lastNow = 0; this.started = performance.now(); this.busy = false;
    this.applyBands();
    window.__MEADOW__ = this;
    // bench A/B: 'meadowall' = draw every instance of every block (the old way), for a same-page GPU comparison
    // [meadow] bench A/B 'nomeadow' (?bench=1&bphases=ab&bab=nomeadow): B = without this round's meadow work, live on the same
    // page: the terrain's meadow ground terms (uMeadowFx), weeds and herbs hidden, the old grass bands
    const WEEDS = ['dock', 'nettle', 'thistle', 'umbel', 'fern', 'bramble', 'plantain', 'shrubFar', 'insect', 'dfly'];
    const ALT = { shrub: [this.L.shrub.geo, shrubGeometryOld()] };
    const swap = (old) => { for (const k in ALT) { const src = ALT[k][old ? 1 : 0]; for (const b of this.blocks.values()) { const m = b.m[k]; if (!m) continue; const g = m.geometry; g.index = src.index; for (const a of ['position', 'aCol', 'aMask', 'aKind', 'normal']) if (src.attributes[a]) g.setAttribute(a, src.attributes[a]); } } };
    (window.__ab ||= {}).nomeadow = { on: () => { if (window.__meadowFx) window.__meadowFx.value = 0; for (const k of WEEDS) this.L[k].mesh.material.visible = false; this.oldBands = true; swap(true); },
      off: () => { if (window.__meadowFx) window.__meadowFx.value = 1; for (const k of WEEDS) this.L[k].mesh.material.visible = true; this.oldBands = false; swap(false); } };
    (window.__ab ||= {}).meadowall = { on: () => { this.noCull = true; for (const b of this.blocks.values()) for (const k in b.m) { const m = b.m[k]; if (m.userData.n) { m.geometry.instanceCount = m.userData.n; m.visible = this.active; } } }, off: () => { this.noCull = false; } };
  }
  // fade bands grow with camera height (looking down from 15 m still fills the view); applied every frame
  applyBands(k = 1) { this.Q.bands.forEach((b, i) => LU.uBand.value[i].set(-2, -1, b[0] * k, b[1] * k)); }
  setLevel(i) { this.qi = i; if (i >= 2) { this.root.visible = false; return; } this.Q = QUALITY[i]; this.applyBands(); this.tiles.clear(); for (const b of this.blocks.values()) this.dropBlock(b); this.blocks.clear(); this.last.set(1e9, 0, 1e9); }
  dropBlock(b) { for (const k in b.m) { this.root.remove(b.m[k]); b.m[k].geometry.dispose(); } }

  // [perf] rank-sorted prefix per block (GPU findings #1: grass 2.4 M + blooms 3.0 M triangles at meadow20, nearly all of
  // them vertex-shaded and then collapsed by the band fade). Each instance's last visible distance follows from its rank
  // and band: the vertex shader hides it once smoothstep(z, w, d) >= 0.15 + 0.85 rank. Instances are counting-sorted by
  // that distance (0.5 m bins, far-reaching first) and cum[b] = how many reach beyond bin b; every frame each block draws
  // only cum[nearest distance of the block]. Image-identical: what is cut was collapsed to a point anyway.
  rankSort(arr, n, L) {
    const NB = 256, bin = new Uint16Array(n), cnt = new Uint32Array(NB + 1);
    const inv = (t) => 0.5 - Math.sin(Math.asin(1 - 2 * Math.min(1, t)) / 3);   // inverse smoothstep
    let y0 = 1e9, y1 = -1e9;
    for (let i = 0; i < n; i++) {
      const o = i * STRIDE, w4 = arr[o + 7], cls = Math.floor(w4), rnd = w4 - cls;
      const b = L.bands ? this.Q.bands[Math.min(2, cls)] : L.fade, z = b[0], w = b[1];
      const dmax = z + (w - z) * inv(0.15 + 0.85 * rnd) + 0.5;
      const q = Math.min(NB - 1, Math.floor(dmax * 2)); bin[i] = q; cnt[q]++;
      const y = arr[o + 1]; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    const cum = new Uint32Array(NB + 1); for (let q = NB - 1; q >= 0; q--) cum[q] = cum[q + 1] + cnt[q];   // cum[q]: bins >= q
    const pos = new Uint32Array(NB); for (let q = 0; q < NB; q++) pos[q] = cum[q + 1];   // far-reaching first
    const tmp = new Float32Array(n * STRIDE);
    for (let i = 0; i < n; i++) { const d = pos[bin[i]]++ * STRIDE; for (let j = 0; j < STRIDE; j++) tmp[d + j] = arr[i * STRIDE + j]; }
    arr.set(tmp); arr._y0 = y0 - 1; arr._y1 = y1 + 2;
    return cum;
  }
  cull(cam, bk) {
    if (this.noCull) return;
    for (const blk of this.blocks.values()) for (const k in blk.m) {
      const m = blk.m[k], u = m.userData; if (!u.cum || !u.box) continue;
      const b = u.box, dx = Math.max(b[0] - cam.x, 0, cam.x - b[1]), dz = Math.max(b[2] - cam.z, 0, cam.z - b[3]), dy = Math.max(b[4] - cam.y, 0, cam.y - b[5]);
      const q = Math.floor(Math.hypot(dx, dy, dz) / (u.bands ? bk : 1) * 2), c = q >= 256 ? 0 : u.cum[q];
      m.geometry.instanceCount = c; m.visible = this.active && c > 0;
    }
  }

  // finest drawn terrain tile with a land-cover raster under (x, z)
  probeAt(x, z, not) {
    let best = null;
    for (const arr of [this.terrain.drawn, this.terrain.hmCover]) for (const m of arr) { const n = m.userData.node; if (!n.lc || n.z < 15 || n === not) continue; const b = n.box; if (x < b.min.x || x > b.max.x || z < b.min.z || z > b.max.z) continue; if (!best || n.z > best.z) best = n; }
    return best ? tileProbe(best) : null;
  }

  gen(tx, tz, lite = false) {
    const X0 = tx * TS, Z0 = tz * TS, P = this.probeAt(X0 + TS / 2, Z0 + TS / 2); if (!P || !P.data) return null;
    const Q = this.Q, snow = SU.uSnowLine.value;
    // points near a terrain-tile edge are answered by the neighbouring tile
    const other = new Map();
    const alt = (x, z) => { const k = Math.floor(x / 40) + ',' + Math.floor(z / 40); if (!other.has(k)) other.set(k, this.probeAt(x, z, P.node)); return other.get(k); };
    const own = { y: 0, ny: 1 };
    const onRoad = roadsAt();
    const holes = window.roadHoles?.list?.length ? window.roadHoles : null;   // underpass cuts (roads.holes): nothing grows in them
    // roads have a mown verge: metres to the nearest road surface (3 = none within 2.5 m), on a 1 m lattice of the cell
    let mow = null; if (onRoad && !lite) { const M = TS + 5, A = new Uint8Array(M * M); let any = false; for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) if (onRoad(X0 - 2 + i, Z0 - 2 + j)) { A[i * M + j] = 1; any = true; }
      if (any) { mow = new Float32Array((TS + 1) ** 2).fill(3); for (let i = 0; i <= TS; i++) for (let j = 0; j <= TS; j++) for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (A[(i + 2 + a) * M + j + 2 + b]) mow[i * (TS + 1) + j] = Math.min(mow[i * (TS + 1) + j], Math.hypot(a, b)); } }
    const verge = (x, z) => { if (!mow) return 3; const u = Math.min(TS - 0.001, Math.max(0, x - X0)), v = Math.min(TS - 0.001, Math.max(0, z - Z0)), i = Math.floor(u), j = Math.floor(v), p = u - i, q = v - j, k = i * (TS + 1) + j; return (mow[k] * (1 - p) + mow[k + TS + 1] * p) * (1 - q) + (mow[k + 1] * (1 - p) + mow[k + TS + 2] * p) * q; };
    const air = (x, z) => window.__airDist?.(x, z) ?? 1e4;   // metres to an airfield's tarmac: mown there, airgrass.js grows it
    const at = (x, z) => { if (air(x, z) < 46 + 22 * vnoise(x * 0.06, z * 0.06) || window.__tarmac?.(x, z) || (onRoad && onRoad(x, z)) || (holes && holes.test(x, z))) return null; let g = P.at(x, z), q = P; if (!g) { q = alt(x, z); g = q && q.at(x, z); } if (!g) return null; return { y: g.y, ny: g.ny, q }; };
    const out = { grass: [], fl0: [], fl1: [], fl2: [], fl3: [], fl4: [], fl5: [], clover: [], shrub: [], stone: [], mush: [], fly: [], dock: [], nettle: [], thistle: [], umbel: [], fern: [], bramble: [], shrubFar: [], plantain: [], insect: [], dfly: [], roads: !!(onRoad && onRoad.covers(X0 + TS / 2, Z0 + TS / 2)) };
    const put = (a, x, y, z, yaw, sx, sy, sway, w4, c) => a.push(x, y, z, yaw, sx, sy, sway, w4, c[0] ?? c.r, c[1] ?? c.g, c[2] ?? c.b);
    // [bush] one kit bush: variant by position hash; the whole canopy (rmax x s) must clear roads, tracks, paths, rail,
    // bridges, underpass cuts, sealed ground and buildings; it stands on the lowest ground under its stem footprint (the real
    // terrain mesh, swells included: P.at reads n.qm.pos; cells rebuild when a finer tile arrives, so it re-snaps)
    const kit = this.kit;
    const bushClear = (x, z, R) => {
      for (let i = 0; i < 17; i++) {
        const a = i * 0.967, d = i === 0 ? 0 : i < 9 ? R : R * 0.5, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
        if (window.__tarmac?.(px, pz) || (onRoad && onRoad(px, pz)) || (holes && holes.test(px, pz))) return false;
        const q = P.lc(px, pz) >= 0 ? P : alt(px, pz); if (!q || !q.data) continue; const j = q.lc(px, pz); if (j < 0) continue;
        if (q.data[j] >= 26 || q.cover(px, pz) === 2) return false;
      }
      return true;
    };
    const bput = (sp, x, z, s, yaw, rkv, rv) => {
      const v = hash2(Math.floor(x * 7), Math.floor(z * 7), 91) % 3, I = kit.info[sp + v]; if (!I) return 0;
      if (!bushClear(x, z, I.rmax * s + 0.3)) return 0;
      const g0 = at(x, z); if (!g0) return 0; let y = g0.y; const rf = Math.max(0.2, I.r * s * 0.6);
      for (let i = 0; i < 8; i++) { const a = i * 0.785, g = at(x + Math.cos(a) * rf, z + Math.sin(a) * rf); if (!g) return 0; if (g.y < y) y = g.y; }
      const j = BUSH_GAIN * (0.92 + rv * 0.16);
      for (const L of [0, 1]) (out[`b_${sp}${v}_${L}`] ||= []).push(x, y - 0.05, z, yaw, s, s, 0, rkv, j, j * (0.97 + rv * 0.06), j);
      return I.rmax * s;
    };
    // what grows here: class -> [ground colour, height scale, density, flower rate]
    const PC = (c, s, alt) => { const ps = parcelState(c, s, alt), p = parcelHue(PARCEL_COL[ps], s, ps), j = parcelJit(s); return [p[0] * j, p[1] * j, p[2] * j]; };   // [light] parcelHue as the ground
    const kindAt = (x, z, g) => {
      const q = g.q, i = q.lc(x, z); if (i < 0 || !q.data) return null;
      const D = q.data, c = D[i], s = D[i + 1], cov = q.cover(x, z), alt = g.y;
      if (cov === 2 || alt > snow - 150 || g.ny < 0.62) return null;
      if (cov === 1 && c < 26) return { col: GC.forest, h: 0.9, dens: 0.18, fl: 0, forest: true, c };
      if (c === C.NONE || c === C.OTHER) { const hd = window.life?.houseDist?.(x, z); if (hd != null && hd < 21 + 7 * vnoise(x * 0.05, z * 0.05)) return { col: PC(c, s, alt), h: 0.38, dens: 0.95, fl: 0.05, c, garden: true }; }   // [life] lawns round the houses
      switch (c) {
        case C.HAY: case C.ORCHARD: case C.OTHER: { const m = parcelState(c, s, alt) === 0; return m ? { col: PC(c, s, alt), h: 0.45, dens: 0.75, fl: 0.03, c } : { col: PC(c, s, alt), h: 1.9 * PARCEL_H[parcelState(c, s, alt)] / 2, dens: 1, fl: 0.35, c }; }
        case C.HAY_EXT: case C.FALLOW: return { col: PC(c, s, alt), h: 2.1, dens: 0.95, fl: 1, c, stalks: true };
        case C.PASTURE: return { col: PC(c, s, alt), h: 0.9, dens: 0.9, fl: 0.25, c };
        case C.ALP: return { col: PC(c, s, alt), h: 0.55, dens: 0.8, fl: 0.4, c, alpine: true };
        case C.PARK: case C.GARDEN: return { col: PC(c, s, alt), h: 0.55, dens: 0.95, fl: c === C.GARDEN ? 0.15 : 0.03, c, garden: c === C.GARDEN };
        case C.LITTER: case C.WET: return { col: PC(c, s, alt), h: 2.2, dens: 0.8, fl: 0.15, c, stalks: true };
        case C.HEDGE: case C.SCRUB: return { col: PC(c, s, alt), h: 1.2, dens: 0.6, fl: 0.1, c, shrubby: true };
        case C.SCREE: return { stones: true, c };
        case C.NONE: return alt < 2500 ? { col: PC(c, s, alt), h: alt > 1800 ? 0.5 : 1.1, dens: 0.85, fl: alt > 1800 ? 0.35 : 0.25, c, alpine: alt > 1800 } : { stones: true, c };
        default: return null;   // crops, roads, buildings, paving: the ground shader and fields.js handle those
      }
    };
    let r = rng(hash2(tx, tz, 10)), rk = rng(hash2(tx, tz, 23)); const tmp = [0, 0, 0], RK = () => rk() * 0.998;   // per-instance fade rank (own stream: placements unchanged)
    const pc = [0, 0, 0];
    const photoAt = (x, z) => { const q = P; return q.photo ? q.photo(x, z, pc) : null; };
    const tint = (col, x, z, rv, straw = 0) => { const v = 0.92 + rv * 0.16; tmp[0] = col[0] * v; tmp[1] = col[1] * v; tmp[2] = col[2] * v; if (straw) { tmp[0] += (0.3 - tmp[0]) * straw; tmp[1] += (0.26 - tmp[1]) * straw; tmp[2] += (0.09 - tmp[2]) * straw; } return tmp; };
    const dq = Q.deco;
    if (!lite) {
    // grass: three size classes, each fading out (thinning + shrinking) over its own band
    for (let ci = 0; ci < 3; ci++) {
      const cs = Q.cells[ci], n = Math.ceil(TS / cs), sc = [1.05, 1.8, 2.6][ci], hsc = [1, 1.35, 1.7][ci];
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const x = X0 + (i + r()) * cs, z = Z0 + (j + r()) * cs, r1 = r(), r2 = r(), r3 = r(), r4 = r();
        const g = at(x, z); if (!g) continue;
        const k = kindAt(x, z, g); if (!k || k.stones) continue;
        const nz = vnoise(x * 0.7 + 2, z * 0.7) * 0.4 + vnoise(x * 0.23 + 5, z * 0.23) * 0.35 + vnoise(x * 0.07, z * 0.07 + 9) * 0.25;
        if (r1 > k.dens * SU.uLookGrass.value * (0.62 + 0.38 * Math.min(1, nz * 1.6))) continue;
        let hs = (0.3 + r2 * r2 * 1.1 + r3 * 0.35 + nz * 0.6) * hsc * k.h; const vg = mow ? verge(x, z) + r3 * 0.6 - 0.3 : 3; if (vg < 2.6) hs = Math.min(hs, 0.35 + 0.3 * r2 + Math.max(0, vg - 1.7) * 1.2);
        put(out.grass, x, g.y - 0.02, z, r4 * 6.283, sc * (0.65 + r4 * 0.8), hs, 0.5 + r3, ci + RK(), tint(k.col, x, z, r3, k.stalks && hs > 1.6 ? 0.25 : 0));
      }
    }
    // flower clusters, clover, butterflies
    // [meadow] flowers: clumps of small multi-head plants (bloomGeometry, real size: heads 1-3 cm), clumped by noise,
    // more in tall / extensive meadows than in pasture, none on mown parcels' fresh cut, roads, rock or forest floor
    for (let p = 0; p < 12; p++) {
      const cx = X0 + r() * TS, cz = Z0 + r() * TS, pr = r(), rad = 1.2 + r() * 3.5, cnt = 14 + Math.floor(r() * 30), k1 = r(), k2 = r();
      const g0 = at(cx, cz); if (!g0) continue; const y0 = g0.y; const k = kindAt(cx, cz, g0); if (!k || k.stones || k.forest) continue;
      const clump = vnoise(cx * 0.12 + 3.1, cz * 0.12);
      if (pr > k.fl * 1.1 * dq * (0.35 + 1.3 * clump)) continue;
      const alp = k.alpine || g0.y > 1800;
      // kind and colour: [geometry, colour]
      const pick = (q) => alp ? (q < 0.35 ? [5, BLOOM.blue] : q < 0.62 ? [1, BLOOM.gold] : q < 0.82 ? [0, BLOOM.white] : [2, BLOOM.purple])
        : (q < 0.26 ? [0, BLOOM.white] : q < 0.46 ? [1, BLOOM.yellow] : q < 0.62 ? [2, BLOOM.purple] : q < 0.78 ? [3, BLOOM.yellow] : q < 0.9 ? [0, BLOOM.red] : [5, BLOOM.lilac]);
      const primary = pick(k1), second = pick(k2);
      for (let i = 0; i < cnt; i++) {
        const a = r() * 6.283, d = Math.sqrt(r()) * rad, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d, rr = r(), rs = r();
        const g = at(x, z); if (!g) continue; const kk = kindAt(x, z, g); if (!kk || kk.stones || kk.forest) continue;
        if (verge(x, z) < 2) continue;   // mown
        const [kind, col] = rr < 0.7 ? primary : second, v = 0.82 + rs * 0.3;
        put(out['fl' + kind], x, g.y - 0.01, z, rs * 6.283, 1.3 + rs * 0.5, (0.8 + rr * 0.4) * (0.8 + 0.7 * kk.h), 1, RK(), [col.r * v, col.g * v, col.b * v]);   // stems clear the sward
        if (rr > 0.72) put(out.fl4, x + 0.05, g.y - 0.01, z, rs * 6.283 + 2.0, 1, (kk.h > 1.5 ? 1.6 : 1) * (0.8 + rr * 0.4), 1, RK(), BLOOM.straw);
      }
      if (k.stalks) for (let i = 0; i < 10; i++) { const x = cx + (r() - 0.5) * 2 * rad, z = cz + (r() - 0.5) * 2 * rad, g = at(x, z); if (g && verge(x, z) > 2) put(out.fl4, x, g.y - 0.01, z, r() * 6.283, 1.6, 1.6 + r() * 0.6, 1, RK(), BLOOM.straw); }
      if (r() < 0.12 * dq) { const nb = 1; for (let q = 0; q < nb; q++) put(out.fly, cx, y0, cz, r() * 60, 0.7 + r(), 0.55 + r() * 0.5, 0.9 + r() * 0.5, 0.35 + r() * 0.55, BFLY[Math.floor(r() * 4)]); }
    }
    if (r() < 0 * dq) {   // [meadow] round 3: the flat clover patches read as decals (review), off
      const cx = X0 + r() * TS, cz = Z0 + r() * TS, rad = 0.8 + r(), cnt = 14 + Math.floor(r() * 20);
      for (let i = 0; i < cnt; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * rad, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d, rr = r(), g = at(x, z); if (!g) continue; const k = kindAt(x, z, g); if (!k || k.stones || k.forest || k.c === C.HAY && k.h > 1) continue; put(out.clover, x, g.y - 0.01, z, rr * 6.283, 0.45 + rr * 0.35, 0.8, 0, RK(), [k.col[0] * 0.8, k.col[1] * 1.25, k.col[2] * 0.6]); if (rr > 0.86 && !k.alpine) put(out.fl2, x, g.y - 0.01, z, rr * 40, 1, 0.8, 1, RK(), BLOOM.purple); }   // [meadow] real-size clover heads
    }
    }   // [meadow] end of the near-only part (lite cells: shrubs, hedges and stones only, for the 80-170 m ring)
    const edgeAt = (x, z, g, R = 1.6) => {   // what lies next to this point: bit 1 road / rail, 2 building / sealed, 4 other parcel, 8 forest, 16 water, 32 footpath / track
      const q = g.q, D = q.data, i0 = q.lc(x, z); if (i0 < 0) return 0; const c0 = D[i0], s0 = D[i0 + 1], f0 = q.cover(x, z) === 1; let e = 0;
      for (let t = 0; t < 4; t++) { const dx = t === 0 ? R : t === 1 ? -R : 0, dz = t === 2 ? R : t === 3 ? -R : 0, j = q.lc(x + dx, z + dz); if (j < 0) continue;
        const c = D[j]; if (c === 32 || c === 33) e |= 32; else if (c >= 31 || (onRoad && onRoad(x + dx, z + dz))) e |= 1; else if (c >= 26) e |= 2; else if (c !== c0 || D[j + 1] !== s0) e |= 4;
        const cv = q.cover(x + dx, z + dz); if ((cv === 1) !== f0) e |= 8; if (cv === 2) e |= 16; }
      return e;
    };
    // shrubs: at edges (meadow next to building/forest), around houses, scrub classes; alpenrose 1600-2300 m
    // [meadow] own random streams, so a far 'lite' cell and its later full rebuild place the same shrubs (no pop)
    r = rng(hash2(tx, tz, 41)); rk = rng(hash2(tx, tz, 42));
    for (let i = 0; i < 6; i++) {
      const x = X0 + r() * TS, z = Z0 + r() * TS, pr = r(), m = 1 + Math.floor(r() * 2.6), sA = r();
      const g = at(x, z); if (!g || air(x, z) < 79) continue; const k = kindAt(x, z, g); if (!k || k.stones) continue;
      let edge = false; const q = g.q, D = q.data; for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) { const j = q.lc(x + dx, z + dz); if (j >= 0 && ((D[j] >= 26 && D[j] < 31) || (q.cover(x + dx, z + dz) === 1) !== !!k.forest)) { edge = true; break; } }
      const rose = g.y > 1600 && g.y < 2300 && (k.alpine || k.c === C.NONE || k.c === C.SCRUB);
      const p = k.shrubby ? 0.6 : rose ? 0.3 : k.garden ? (edge ? 0.6 : 0.15) : edge ? 0.3 : 0.01;
      if (pr > p * dq || vnoise(x * 0.04 + 11, z * 0.04) < (rose || k.shrubby ? 0.52 : 0.35)) continue;   // [meadow] c8: alpine shrubs in clumps, not an even spotting
      // [bush] kit: one species per clump, picked from what the spot borders; members spaced by their own canopy size
      let bsp = null, brad = 0;
      if (kit) { const e = edgeAt(x, z, g, 2.5); bsp = bushPick({ alt: g.y, steep: 1 - g.ny, rose, wet: !!(e & 16) || k.c === C.WET, forest: !!(e & 8) || !!k.forest, garden: !!k.garden }, sA); }
      for (let q = 0; q < m; q++) {
        if (bsp) {   // [bush]
          const a = r() * 6.283, rv = r(), s = 0.75 + rv * 0.45, d = q ? (0.55 + r() * 0.35) * (brad + kit.info[bsp + '0'].rmax * s) : 0;
          const rr = bput(bsp, x + Math.cos(a) * d, z + Math.sin(a) * d, s, r() * 6.283, RK(), rv); if (!q) { if (!rr) break; brad = rr; }
          continue;
        }
        const a = r() * 6.283, d = q ? 0.5 + r() * 0.6 : 0, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, rv = r(), s = (rose ? 0.55 : 0.8) + rv * 0.7, gg = at(px, pz); if (!gg) continue;
        if (edgeAt(px, pz, gg, 0.9 + 0.45 * s) & 33) continue;   // [meadow] never on or overhanging a road or footpath (c6)
        const c = rose ? ALPENROSE[q & 1] : SHRUB[Math.floor(rv * 5 + sA * 5) % 5];
        { const yw = r() * 6.283, sy = s * (0.8 + sA * 0.4), rkv = RK(); put(out.shrub, px, gg.y - 0.03, pz, yw, s, sy, 0, rkv, c); put(out.shrubFar, px, gg.y - 0.03, pz, yw, s, sy, 0, rkv, c); }
        if (rose && !kit) for (let f = 0; f < 5; f++) { const fa = r() * 6.283, fd = r() * 0.3 * s; put(out.fl2, px + Math.cos(fa) * fd, gg.y + 0.25 * s, pz + Math.sin(fa) * fd, r() * 6, 1.6, 0.5, 0, RK(), ROSE); }
      }
    }
    // [meadow] weeds, herbs, hedges and field-edge detail, by rules from the data under each point: land-cover class and
    // parcel seed (field boundaries), the forest / water mask (forest edges, stream banks), roads (verges), buildings
    // (farm edges), altitude and slope. Seeded noise decides which stretches of an edge carry what.
    if (!lite) {
    // 36 probes per cell: edges (verges, field boundaries, forest edges, banks) get their strips from all of them, the open
    // meadow only from the first 12 (same rates as one sparse pass)
    for (let i = 0; i < (MFX ? 36 : 0); i++) {
      const x = X0 + r() * TS, z = Z0 + r() * TS, pr = r(), rv = r(), ra = r();
      const g = at(x, z); if (!g) continue; const k = kindAt(x, z, g); if (!k || k.stones) continue;
      if (verge(x, z) < 2.4) continue;   // mown strip beside a road
      const e = edgeAt(x, z, g); if (!e && i >= 12) continue;
      const tallG = (h) => { for (let t = 0; t < 2; t++) put(out.grass, x + (r() - 0.5) * 0.5, g.y - 0.02, z + (r() - 0.5) * 0.5, r() * 6.283, 2.4, (h + r() * 0.8) * 1.2, 1, 2 + RK(), tint(k.col, x, z, rv, 0.18)); };
      const nz = vnoise(x * 0.05 + 21, z * 0.05 - 4), steep = 1 - g.ny, alt = g.y, past = k.c === C.PASTURE || k.c === C.ALP;
      const dung = vnoise(x * 0.09 - 7, z * 0.09 + 2);   // fertilised / trampled spots of a few metres
      const yaw = ra * 6.283, jit = 0.9 + rv * 0.2, J = [jit, jit, jit];
      if (k.forest) {   // forest floor: ferns at the edge and in gaps, bramble in clearings at the edge
        if ((e & 8) && pr < 0.55 * dq) put(nz > 0.55 ? out.bramble : out.fern, x, g.y - 0.02, z, yaw, 0.8 + rv * 0.5, 0.8 + rv * 0.4, 0, RK(), J);
        else if (pr < 0.06 * dq && alt < 1700) put(out.fern, x, g.y - 0.02, z, yaw, 0.7 + rv * 0.5, 0.7 + rv * 0.5, 0, RK(), J);
        continue;
      }
      if (e & 32) {   // [meadow] footpath / track verge (c6): low, trodden plants, no shrubs or tall herbs: broad-leaved plantain,
        // short pale trampled grass, clover; tall grass only a little further from the tread (the R = 1.6 probe already is)
        if (pr < 0.35 * dq) put(out.plantain, x, g.y - 0.01, z, yaw, 0.8 + rv * 0.5, 0.8 + rv * 0.4, 0, RK(), J);
        else if (pr < 0.75) for (let t = 0; t < 2; t++) put(out.grass, x + (r() - 0.5) * 0.6, g.y - 0.02, z + (r() - 0.5) * 0.6, r() * 6.283, 1.2, 0.35 + r() * 0.3, 0.6, RK(), tint(k.col, x, z, rv, 0.35));
        else if (pr < 0.85) put(out.fl2, x, g.y - 0.01, z, yaw, 1.2, 0.7, 1, RK(), [BLOOM.purple.r, BLOOM.purple.g, BLOOM.purple.b]);   // a clover head
        continue;
      }
      if (e & 8) {   // meadow side of a forest edge: ferns (more on steep, shady ground), bramble / raspberry, tall grass
        if (pr < 0.35 * dq) put(nz > 0.6 && alt < 1500 ? out.bramble : out.fern, x, g.y - 0.02, z, yaw, 0.8 + rv * 0.5, 0.8 + rv * 0.5, 0, RK(), J);
        else if (pr < 0.8) tallG(2.3);
        continue;
      }
      if (e & 3) {   // verges (roads, tracks) and farm edges (buildings, yards): tall uncut grass, cow parsley, nettles, dock
        const farm = (e & 2) && alt < 1800;
        if (pr < 0.55) tallG(2.6);
        else if (farm && pr < 0.72 * dq) put(nz > 0.45 ? out.nettle : out.dock, x, g.y - 0.02, z, yaw, 0.8 + rv * 0.5, 0.8 + rv * 0.4, 0, RK(), J);
        else if (alt < 1700 && pr < 0.8 * dq && nz > 0.35) put(out.umbel, x, g.y - 0.02, z, yaw, 0.8 + rv * 0.4, 0.8 + rv * 0.4, 0, RK(), J);
        continue;
      }
      if (e & 16) {   // stream banks: tall herbs and nettles; dragonflies patrolling the bank (c23)
        if (pr > 0.93 && i < 12) put(out.dfly, x, g.y, z, r() * 60, 1.5 + r() * 2.5, 0.5 + r() * 0.4, 0.9 + r() * 0.3, 0.6 + r() * 0.7, [0.25, 0.65, 0.75]);
        if (pr < 0.4 * dq) put(nz > 0.5 ? out.umbel : out.nettle, x, g.y - 0.02, z, yaw, 0.8 + rv * 0.5, 0.9 + rv * 0.4, 0, RK(), J);
        continue;
      }
      if (e & 4) {   // field boundary between parcels: an unmown strip on some stretches, umbellifers, thistles on pasture
        if (nz < 0.45) continue;
        if (pr < 0.6) tallG(2.1);
        else if (pr < 0.65 * dq && alt < 1700) put(out.umbel, x, g.y - 0.02, z, yaw, 0.8 + rv * 0.4, 0.8 + rv * 0.4, 0, RK(), J);
        else if (past && pr < 0.75 * dq) put(out.thistle, x, g.y - 0.02, z, yaw, 0.9 + rv * 0.4, 0.8 + rv * 0.4, 0, RK(), J);
        continue;
      }
      // [meadow] small insects (c23): flies over dung spots and around farms, mosquito swarms at forest edges and wet ground
      if (i < 12 && ((dung > 0.75 && past) || (e & 2)) && pr > 0.96) { for (let q = 0; q < 3; q++) put(out.insect, x, g.y, z, r() * 60, 0.3 + r() * 0.5, 1.6 + r() * 1.2, 0.8 + r() * 0.3, 0.25 + r() * 0.6, [0.12, 0.12, 0.12]); }
      if (i < 12 && ((e & 8) || k.c === C.WET) && pr > 0.97) { const hy = 1.3 + r() * 0.8; for (let q = 0; q < 14; q++) put(out.insect, x, g.y, z, r() * 60, 0.1 + r() * 0.3, 3 + r() * 3, 0.45, hy + (r() - 0.5) * 0.4, [0.15, 0.14, 0.13]); }
      if (i < 12 && k.c === C.WET && pr < 0.02) put(out.dfly, x, g.y, z, r() * 60, 1.5 + r() * 2.5, 0.5 + r() * 0.4, 0.9 + r() * 0.3, 0.6 + r() * 0.7, [0.25, 0.65, 0.75]);
      // open meadow: dock on fertilised pasture and hay (patches), thistles on pasture, nettles at dung spots, alpine dock
      // (Alpenblacke) near huts high up
      if (dung > 0.7 && (past || k.c === C.HAY) && pr < (past ? 0.25 : 0.1) * dq) put(out.dock, x, g.y - 0.02, z, yaw, 0.8 + rv * 0.5, 0.7 + rv * 0.5, 0, RK(), J);
      else if (past && nz > 0.6 && pr < 0.08 * dq) put(out.thistle, x, g.y - 0.02, z, yaw, 0.8 + rv * 0.4, 0.8 + rv * 0.4, 0, RK(), J);
      else if (steep > 0.12 && g.ny > 0.62 && alt < 1600 && nz < 0.3 && pr < 0.05 * dq) put(out.fern, x, g.y - 0.02, z, yaw, 0.7 + rv * 0.4, 0.7 + rv * 0.4, 0, RK(), J);
    }
    // molehills: short lines of 2-6 small earth mounds in hay meadows and pasture below ~1700 m
    if (MFX && r() < 0.12 * dq) { const cx = X0 + r() * TS, cz = Z0 + r() * TS, a = r() * 6.283, n = 2 + Math.floor(r() * 5);
      for (let m = 0; m < n; m++) { const x = cx + Math.cos(a + (r() - 0.5)) * m * 0.9, z = cz + Math.sin(a + (r() - 0.5)) * m * 0.9, g = at(x, z); if (!g || g.y > 1700) continue; const k = kindAt(x, z, g);
        if (!k || k.forest || k.stones || !(k.c === C.HAY || k.c === C.PASTURE || k.c === C.HAY_EXT || k.c === C.NONE)) continue;
        const s = 0.35 + r() * 0.2, v = 0.1 + r() * 0.03; put(out.stone, x, g.y - 0.06, z, r() * 6.283, s, s * 0.5, 0, RK(), [v * 1.5, v * 1.05, v * 0.7]); } }
    }
    r = rng(hash2(tx, tz, 43)); rk = rng(hash2(tx, tz, 44));
    // hedges and bushes along field boundaries and streams (hazel, hawthorn / blackthorn, elder) below 1400 m; green alder on
    // steep wet slopes and avalanche tracks 1200-2000 m; juniper on dry steep pasture above 1500 m
    for (let i = 0; i < (MFX ? 4 : 0); i++) {
      const x = X0 + r() * TS, z = Z0 + r() * TS, pr = r(), rv = r();
      const g = at(x, z); if (!g) continue; const k = kindAt(x, z, g); if (!k || k.stones || k.forest) continue;
      const alt = g.y, steep = 1 - g.ny, hz = vnoise(x * 0.03 - 13, z * 0.03 + 5);
      let c = null, s = 1, sy = 1, n = 1, bsp = null;
      if (alt < 1400 && hz > 0.62) { const e = edgeAt(x, z, g, 2.2); if ((e & 20) && !(e & 33) && pr < 0.55 * dq) { const sp = Math.floor(rv * 3); c = [lin(0x324c24), lin(0x243a20), lin(0x2f4622)][sp]; s = [1.6, 1.0, 1.3][sp] + r() * 0.6; sy = [1.4, 1.1, 1.3][sp]; n = 2;
        if (kit) bsp = bushPick({ alt, steep, wet: !!(e & 16), forest: false, garden: false }, rv); } }   // [bush] hedge / bank species
      if (!c && alt > 1200 && alt < 2000 && steep > 0.18 && hz < 0.3 && (k.c === C.NONE || k.c === C.SCRUB || k.c === C.WET || k.alpine) && pr < 0.3 * dq) { c = lin(0x30502a); s = 1.1 + r() * 0.6; sy = 0.9; n = 3; bsp = kit && 'alder'; }   // green alder
      if (!c && alt > 1500 && steep > 0.12 && g.ny > 0.62 && hz > 0.55 && k.alpine && pr < 0.18 * dq) { c = lin(0x2c4a38); s = 0.6 + r() * 0.3; sy = 0.4; n = 2; bsp = kit && (rv < 0.7 ? 'juniper' : 'mugo'); }   // juniper: low, spreading, blue-green
      if (!c) continue;
      if (bsp) {   // [bush] kit: a hedge / clump of n, spaced by canopy size along the boundary
        let brad = 0; const ha = r() * 6.283;
        for (let q = 0; q < n; q++) { const sc = 0.75 + r() * 0.45, d = q ? (0.6 + r() * 0.3) * (brad + kit.info[bsp + '0'].rmax * sc) * q : 0;
          const rr = bput(bsp, x + Math.cos(ha) * d, z + Math.sin(ha) * d, sc, r() * 6.283, RK(), r()); if (!q) { if (!rr) break; brad = rr; } }
        continue;
      }
      for (let q = 0; q < n; q++) { const a = r() * 6.283, d = q ? 0.6 + r() * 0.8 * s : 0, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, gg = at(px, pz); if (!gg || (edgeAt(px, pz, gg, 0.9 + 0.45 * s) & 33)) continue;
        const yw = r() * 6.283, s1 = s * (0.85 + r() * 0.3), s2 = s * sy * (0.85 + r() * 0.3), rkv = RK(); put(out.shrub, px, gg.y - 0.04, pz, yw, s1, s2, 0, rkv, c); put(out.shrubFar, px, gg.y - 0.04, pz, yw, s1, s2, 0, rkv, c); }
    }
    r = rng(hash2(tx, tz, 45)); rk = rng(hash2(tx, tz, 46));
    // stones on scree and bare alpine ground; a few in pasture
    for (let i = 0; i < 20; i++) {
      const x = X0 + r() * TS, z = Z0 + r() * TS, rv = r(), g = at(x, z); if (!g) continue; const k = kindAt(x, z, g);
      const p = !k ? (g.ny > 0.45 && g.ny < 0.8 ? 0.6 : 0) : k.stones ? 1 : (k.c === C.ALP || k.alpine ? 0.12 : k.c === C.PASTURE ? 0.03 : 0) + ((k.c === C.PASTURE || k.c === C.ALP || k.alpine) && !k.forest ? 0.25 * Math.max(0, Math.min(1, (0.93 - g.ny) / 0.15)) : 0);   // [meadow] steep pasture: stones and small boulders
      if (rv > p) continue; const s = 0.3 + r() * r() * 2.2 + (rv < p * 0.12 ? 1.6 + rv / p * 9 : 0), v = 0.22 + r() * 0.12;   // now and then a boulder of about a metre
      // [bush] Fable art 9: sunk 20 % deeper (0.2 x the ~0.22 m unit height), a moss / lichen tint (mossier in pasture and on
      // shady north slopes), grass tufts around the foot in pasture (near cells only: no grass in lite cells or on scree)
      const sy = s * (0.6 + r() * 0.6), moss = STONEFX ? Math.min(1, (k && !k.stones ? 0.5 : 0.15) + vnoise(x * 0.3, z * 0.3) * 0.5) : 0;
      put(out.stone, x, g.y - 0.08 * s - (STONEFX ? 0.045 * sy : 0), z, r() * 6.283, s, sy, 0, RK(), [v * (1.02 - 0.06 * moss), v, v * (0.95 - 0.1 * moss)]);
      if (STONEFX && !lite && k && !k.stones && s > 0.45) { const nt = 4 + Math.floor(s * 3); for (let q = 0; q < nt; q++) { const a = q / nt * 6.283 + r() * 0.6, d = 0.27 * s + r() * 0.12, gx = x + Math.cos(a) * d, gz = z + Math.sin(a) * d, gq = at(gx, gz); if (gq) put(out.grass, gx, gq.y - 0.02, gz, r() * 6.283, 1.6, 0.9 + r() * 0.8, 0.7, 1 + RK(), tint(k.col, gx, gz, r(), 0.1)); } }
    }
    // mushrooms in the woods
    if (!lite && r() < 0.25 * dq) { const cx = X0 + r() * TS, cz = Z0 + r() * TS, g0 = at(cx, cz); if (g0 && g0.q.cover(cx, cz) === 1) { const red = r() < 0.4, cap = red ? CAPS[4] : CAPS[Math.floor(r() * 4)]; for (let m = 0; m < 3 + r() * 5; m++) { const x = cx + (r() - 0.5) * 2, z = cz + (r() - 0.5) * 2, g = at(x, z); if (g) put(out.mush, x, g.y - 0.005, z, r() * 6.283, 1.0 + r() * .5, 1.1 + r() * .5, 0, RK(), cap); } } }
    const res = {}; for (const k in out) res[k] = new Float32Array(out[k]);
    res.node = P.node; res.lite = lite; return res;
  }

  /** [life] everything within r metres of the camera has grown */
  ready(r) { for (const t of this.desired) { if (t.d > r) break; const q = this.tiles.get(t.key); if (!q || q.old) return false; } return !this.kitWait; }
  /** [life] grow this area again (houses are known now) */
  regrow(x0, z0, x1, z1) { let n = 0; for (let tx = Math.floor(x0 / TS); tx <= Math.floor(x1 / TS); tx++) for (let tz = Math.floor(z0 / TS); tz <= Math.floor(z1 / TS); tz++) { const r = this.tiles.get(tx + ',' + tz); if (r?.out) { r.chk = 0; r.old = true; n++; } } this.dirty = true; return n; }

  update() {
    if (this.qi >= 2) { this.busy = false; return; }
    const now = performance.now(), cam = this.camera.position;
    let g = this.terrain.heightAt(cam.x, cam.z);
    if (g == null) { const pr = this.probeAt(cam.x, cam.z), q = pr && pr.at(cam.x, cam.z); g = q ? q.y : null; }
    const agl = g == null ? 1e4 : cam.y - g;
    const bk = Math.min(1.6, Math.max(1, 1 + (agl - 4) / 40)); this.applyBands(bk);   // ([meadow] round 2: the wider bands were reverted, cost)
    LU.uAglFade.value = Math.min(1, Math.max(0, (agl - 25) / 25));
    const on = agl < 50;
    if (on !== this.active) { this.active = on; for (const b of this.blocks.values()) for (const k in b.m) b.m[k].visible = on && b.m[k].geometry.instanceCount > 0; if (on) this.dirty = true; }
    this.busy = false;
    if (!on) return;
    if (this.kitWait) { this.busy = true; return; }   // [bush] kit still loading
    // underpass cuts published after their cells were grown: regrow just the cells under them
    const RH = window.roadHoles;
    if (RH && RH.version !== this.holeVer) {
      this.holeVer = RH.version;
      for (const h of RH.list || []) { const r = Math.hypot(h.hl, h.hw) + TS;
        for (let tx = Math.floor((h.x - r) / TS); tx <= Math.floor((h.x + r) / TS); tx++) for (let tz = Math.floor((h.z - r) / TS); tz <= Math.floor((h.z + r) / TS); tz++) this.tiles.delete(tx + ',' + tz); }
      this.dirty = true;
    }
    if (Math.hypot(cam.x - this.last.x, cam.z - this.last.z) > 2 || Math.abs((this.lastBk || 1) - bk) > 0.1) {
      this.last.copy(cam); this.lastBk = bk; const Rn = this.Q.rMax * bk + TS, R = MFX ? Math.max(Rn, FAR_R) : Rn; this.desired = [];
      for (let tx = Math.floor((cam.x - R) / TS); tx <= Math.floor((cam.x + R) / TS); tx++) for (let tz = Math.floor((cam.z - R) / TS); tz <= Math.floor((cam.z + R) / TS); tz++) {
        const d = Math.hypot((tx + 0.5) * TS - cam.x, (tz + 0.5) * TS - cam.z); if (d < R) this.desired.push({ key: tx + ',' + tz, tx, tz, d, lite: d >= Rn });
      }
      this.desired.sort((a, b) => a.d - b.d); this.dirty = true;
    }
    // (re)generate tiles that are missing or were built on a coarser / evicted terrain tile
    // cells are keyed to position: a cell is rebuilt only when its terrain tile was evicted or a finer one arrived, never
    // because the view turned (drawn-set membership made turns rebuild grass: lag and mid-view pop-in). Old blades stay
    // until the new ones are ready.
    let spent = 0; const t0 = performance.now(), wantMs = window.life?.hurry ? 12 : 3, mb = window.sched ? window.sched.budget('meadow', wantMs) : wantMs;   // [perf] shared per-frame budget (scheduler.js)
    for (const t of this.desired) {
      if (spent > mb) { this.busy = true; break; }
      const rec = this.tiles.get(t.key);
      if (rec && rec.out && rec.out.node.mesh && rec.out.node.state === 2 && !rec.old && !(rec.out.lite && !t.lite)) {   // a lite cell now in the near disc: grow it in full
        if (now - (rec.chk || 0) < 2000) continue;
        rec.chk = now; const p = this.probeAt((t.tx + 0.5) * TS, (t.tz + 0.5) * TS);
        // rebuild only for a finer terrain tile, or when the roads tile covering this cell has just arrived (not on every
        // roads tile loaded anywhere)
        if ((!p || p.node.z <= rec.out.node.z) && (rec.out.roads || !roadsAt()?.covers((t.tx + 0.5) * TS, (t.tz + 0.5) * TS))) continue;
      }
      if (rec && rec.out === null && now - rec.t < 1500) continue;
      const out = this.gen(t.tx, t.tz, t.lite); this.tiles.set(t.key, { out, t: now, id: ++this.genId }); if (out) this.dirty = true;
      spent = performance.now() - t0;
    }
    window.sched?.charge(spent);
    // assembly into 32 m blocks, one instanced draw per block and layer with a real bounding sphere: three culls the blocks
    // outside the view (one un-culled draw vertex-shaded the whole disc), and only changed blocks are re-uploaded
    if (this.dirty && now - (this.lastAsm || 0) > 150) {
      const want = new Map();
      for (const t of this.desired) { const rec = this.tiles.get(t.key); if (!rec || !rec.out) continue;
        const bk = Math.floor(t.tx / BLK) + ',' + Math.floor(t.tz / BLK); let b = want.get(bk); if (!b) want.set(bk, b = { cells: [], bx: Math.floor(t.tx / BLK), bz: Math.floor(t.tz / BLK) }); b.cells.push(rec); }
      for (const [bk, blk] of this.blocks) if (!want.has(bk)) { this.dropBlock(blk); this.blocks.delete(bk); }
      for (const [bk, w] of want) {
        const sig = w.cells.map((r) => r.id).sort((a, b) => a - b).join(',');
        let blk = this.blocks.get(bk); if (blk && blk.sig === sig) continue;
        if (!blk) { blk = { m: {} }; this.blocks.set(bk, blk); }
        blk.sig = sig;
        const cx = (w.bx + 0.5) * BLK * TS, cz = (w.bz + 0.5) * BLK * TS;
        for (const k in this.L) {
          let n = 0; for (const r of w.cells) n += (r.out[k]?.length || 0) / STRIDE;
          let m = blk.m[k];
          if (!n) { if (m) { m.visible = false; m.userData.cum = null; m.userData.n = 0; } continue; }
          if (!m || m.userData.cap < n) {
            if (m) { this.root.remove(m); m.geometry.dispose(); }
            const L = this.L[k], g = new THREE.InstancedBufferGeometry(), base = L.geo;
            g.index = base.index; for (const a of ['position', 'aCol', 'aMask', 'aKind', 'normal']) if (base.attributes[a]) g.setAttribute(a, base.attributes[a]);
            const cap = Math.ceil(n * 1.3) + 16, ib = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * STRIDE), STRIDE, 1);
            g.setAttribute('aA', new THREE.InterleavedBufferAttribute(ib, 4, 0)); g.setAttribute('aB', new THREE.InterleavedBufferAttribute(ib, 4, 4)); g.setAttribute('aC', new THREE.InterleavedBufferAttribute(ib, 3, 8));
            m = new THREE.Mesh(g, L.mesh.material); m.matrixAutoUpdate = false; m.userData = { cap, ib }; m.name = L.mesh.name + '_blk';
            blk.m[k] = m; this.root.add(m);
          }
          const arr = m.userData.ib.array; let o = 0, ys = 0;
          for (const r of w.cells) { const src = r.out[k]; if (!src || !src.length) continue; arr.set(src, o); o += src.length; }
          for (let i = 1; i < o; i += STRIDE * 16) ys += arr[i];
          m.geometry.instanceCount = n; m.userData.ib.needsUpdate = true;
          m.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, ys / Math.max(1, Math.ceil(o / (STRIDE * 16))), cz), BLK * TS * 0.75 + 8);
          const flyK = k === 'fly' || k === 'insect' || k === 'dfly';
          m.frustumCulled = !flyK; m.visible = this.active;
          m.userData.n = n; m.userData.cum = flyK ? null : this.rankSort(arr, n, this.L[k]);
          m.userData.box = [w.bx * BLK * TS, (w.bx + 1) * BLK * TS, w.bz * BLK * TS, (w.bz + 1) * BLK * TS, arr._y0, arr._y1]; m.userData.bands = this.L[k].bands;
        }
      }
      if (this.tiles.size > 6000) { const keep = new Set(this.desired.map((t) => t.key)); for (const k of this.tiles.keys()) if (!keep.has(k)) this.tiles.delete(k); }
      this.dirty = false; this.lastAsm = now;
    }
    this.cull(cam, bk);
    // automatic quality step-down when frames stay slow (never steps up)
    if (!this.force && this.lastNow && !document.hidden && now - this.started > 20000) {
      const ft = now - this.lastNow; if (window.life?.hurry) this.frames.length = 0;   // behind the frozen picture of the cinema mode everything loads at full speed: no measure of the computer
      else if (ft < 250) { this.frames.push(ft); if (this.frames.length > 180) this.frames.shift(); }
      if (this.frames.length >= 120 && this.frames.reduce((a, c) => a + c, 0) / this.frames.length > 52) { this.frames.length = 0; this.setLevel(this.qi + 1); console.log('[meadowlife] slow frames: level', this.qi); }
    }
    this.lastNow = now;
  }
}
