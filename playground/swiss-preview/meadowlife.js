// Meadow life for the Swiss ground: grass tufts with wind gusts, alpine flower clusters, clover, butterflies, shrubs at
// edges and around houses, alpenrose above 1600 m, stones on scree, mushrooms in the woods. Near the camera only.
// Port of the UC Berkeley lawn system (playground/berkeley/lawnlife/lawnlife.js: geometries, banded size classes, tile
// manager, sway), driven here by data instead of a top-down render: the land-cover class raster (landcover.js), the forest
// mask and the terrain mesh of the finest drawn tile (fields.js tileProbe), plus altitude and slope.
// No ring: every size class thins out per tuft (stable random threshold) and shrinks over its own wide band, the tufts are
// tinted with the ground shader's colour for that class (so blades change texture, not colour), and the terrain shader
// carries a blade-like texture further out. Auto quality step-down (high -> low -> off) when frames stay slow.
import * as THREE from 'three';
import { U as SU, CURV_VERT, ATMOS, SHADOW, RELIEF } from './shaders.js';
import { C, PARCEL_COL, PARCEL_H, parcelState, parcelJit } from './landcover.js?v=7';
import { tileProbe } from './fields.js?v=7';

const TS = 8;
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
// roads / paths / rails (the roads layer's own surface triangles, read only) rasterised per 1 km tile at 0.5 m:
// no blade, flower or stone on pavement, gravel paths or tracks
const RG = 0.5, RN = 2000;
function roadGrid(s) {
  if (s._grass) return s._grass;
  const d = s.data, pos = d.pos, idx = d.idx, nI = d.lod?.[0] || idx.length, g = new Uint8Array(RN * RN);
  for (let t = 0; t < nI; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ax = pos[a] / RG, ay = -pos[a + 2] / RG, bx = pos[b] / RG, by = -pos[b + 2] / RG, cx = pos[c] / RG, cy = -pos[c + 2] / RG;
    const ar = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); if (Math.abs(ar) < 1e-6) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx) - 1)), x1 = Math.min(RN - 1, Math.ceil(Math.max(ax, bx, cx) + 1));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy) - 1)), y1 = Math.min(RN - 1, Math.ceil(Math.max(ay, by, cy) + 1));
    const sg = ar > 0 ? 1 : -1, e = 0.75 * Math.hypot(1, 1);   // ~0.5 m dilation (cell centre tolerance in edge units)
    const E = (px, py, qx, qy, x, y) => sg * ((qx - px) * (y - py) - (qy - py) * (x - px)) / Math.hypot(qx - px, qy - py);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const X = x + 0.5, Y = y + 0.5;
      if (E(ax, ay, bx, by, X, Y) > -e && E(bx, by, cx, cy, X, Y) > -e && E(cx, cy, ax, ay, X, Y) > -e) g[y * RN + x] = 1;
    }
  }
  return (s._grass = g);
}
function roadsAt() {   // -> (x, z) => true on a road / path surface; null when no roads tile covers the point yet
  const R = window.roads; if (!R?.tiles) return null;
  const list = []; for (const s of R.tiles.values()) if (s.state === 2 && s.data && s.mesh) list.push(s);
  if (!list.length) return null;
  let last = null;
  const f = (x, z) => {
    let s = last;
    if (!s || x < s.mesh.position.x || x >= s.mesh.position.x + 1000 || z > s.mesh.position.z || z <= s.mesh.position.z - 1000) {
      s = null; for (const t of list) { const o = t.mesh.position; if (x >= o.x && x < o.x + 1000 && z <= o.z && z > o.z - 1000) { s = t; break; } }
      if (!s) return false; last = s;
    }
    const g = roadGrid(s), o = s.mesh.position, ix = Math.floor((x - o.x) / RG), iy = Math.floor((o.z - z) / RG);
    return ix >= 0 && iy >= 0 && ix < RN && iy < RN && g[iy * RN + ix] === 1;
  };
  f.tiles = list.length; f.covers = (x, z) => list.some((t) => { const o = t.mesh.position; return x >= o.x && x < o.x + 1000 && z <= o.z && z > o.z - 1000; }); return f;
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
  // ground agent: 8 thin tapered blades of 2 triangles (16, about the old 15) instead of 5 wide bent ones, so a tuft reads
  // as a sward and not as a fan of 5 cm triangles (review: 'large flat triangular blades')
  const g = GB(), r = rng(11);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + (r() - 0.5) * 0.8, ca = Math.cos(a), sa = Math.sin(a), h = 0.12 + r() * 0.14, lean = 0.03 + r() * 0.09, rho = 0.006 + r() * 0.04;
    const bx = ca * rho, bz = sa * rho, tx = -sa, tz = ca, w = 0.0065 + r() * 0.0055, side = (r() - 0.5) * 0.03;
    const bl = [bx - tx * w, 0, bz - tz * w], br = [bx + tx * w, 0, bz + tz * w];
    const px = bx + ca * lean + tx * side, pz = bz + sa * lean + tz * side, tw = w * 0.12;
    const tl = [px - tx * tw, h, pz - tz * tw], tr = [px + tx * tw, h, pz + tz * tw];
    // foot dark, tip light; average over the visible blade is ~1, so the tuft matches the ground colour it is tinted with
    const c0 = G3(0.52), c2 = [1.25, 1.28, 1.05];
    tri(g, bl, br, tr, c0, 1, c0, c2); tri(g, bl, tr, tl, c0, 1, c2, c2);
  }
  return finish(g);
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
function bloomGeometry(only) {   // 0 daisy, 1 buttercup, 2 clover head, 3 dandelion puff, 4 seed stalks, 5 gentian (blue cup)
  const g = GB(only), st = [0.3, 0.46, 0.16], stT = [0.42, 0.6, 0.22];
  const stem = (hh, w = 0.005) => { tri(g, [-w, 0, 0], [w, 0, 0], [0.004, hh, 0], st, 0, st, stT); tri(g, [0, 0, -w], [0, 0, w], [0.004, hh, 0], st, 0, st, stT); };
  const leaf = (a, len, wd, y = 0.012) => { const c = Math.cos(a), s = Math.sin(a); tri(g, [c * 0.01 - s * wd, y, s * 0.01 + c * wd], [c * 0.01 + s * wd, y, s * 0.01 - c * wd], [c * len, y + 0.03, s * len], G3(0.3), 0, G3(0.3), [0.52, 0.72, 0.28]); };
  g.k = 0; { const hh = 0.2, R = 0.066; stem(hh); leaf(0.5, 0.07, 0.014); leaf(3.4, 0.06, 0.012);
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2, wd = 0.016, c = Math.cos(a), s = Math.sin(a); tri(g, [c * 0.014 - s * wd, hh, s * 0.014 + c * wd], [c * 0.014 + s * wd, hh, s * 0.014 - c * wd], [c * R, hh - 0.01, s * R], G3(0.9), 1, G3(0.9), G3(1.05)); }
    const eye = [0.95, 0.66, 0.05]; for (let i = 0; i < 8; i++) { const a0 = i / 8 * 6.283, a1 = (i + 1) / 8 * 6.283; tri(g, [0, hh + 0.012, 0], [Math.cos(a0) * 0.022, hh + 0.004, Math.sin(a0) * 0.022], [Math.cos(a1) * 0.022, hh + 0.004, Math.sin(a1) * 0.022], eye, 0); } }
  g.k = 1; { const hh = 0.17; stem(hh); leaf(1.0, 0.06, 0.013); leaf(4.0, 0.055, 0.012);
    for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283, c = Math.cos(a), s = Math.sin(a), c2 = Math.cos(a + 0.62), s2 = Math.sin(a + 0.62), c3 = Math.cos(a - 0.62), s3 = Math.sin(a - 0.62);
      tri(g, [0, hh - 0.012, 0], [c2 * 0.036, hh + 0.004, s2 * 0.036], [c * 0.05, hh + 0.016, s * 0.05], G3(0.85), 1, G3(1), G3(1.1)); tri(g, [0, hh - 0.012, 0], [c * 0.05, hh + 0.016, s * 0.05], [c3 * 0.036, hh + 0.004, s3 * 0.036], G3(0.85), 1, G3(1.1), G3(1)); } }
  g.k = 2; { const hh = 0.13; stem(hh); const ico = new THREE.IcosahedronGeometry(1, 0).toNonIndexed(), p = ico.attributes.position;
    for (let i = 0; i < p.count; i += 3) { const V = [0, 1, 2].map((k) => [p.getX(i + k) * 0.03, hh + 0.012 + p.getY(i + k) * 0.036, p.getZ(i + k) * 0.03]); tri(g, V[0], V[1], V[2], G3(0.75 + 0.45 * (p.getY(i) + 1) / 2)); } }
  g.k = 3; { const hh = 0.22; stem(hh, 0.004); leaf(0.2, 0.09, 0.018); leaf(2.3, 0.085, 0.018);
    const ico = new THREE.IcosahedronGeometry(1, 0).toNonIndexed(), p = ico.attributes.position;   // [perf] 20 faces (was 80): a 3-5 cm puff seen from >= 2 m
    for (let i = 0; i < p.count; i += 3) { const V = [0, 1, 2].map((k) => [p.getX(i + k) * 0.042, hh + 0.03 + p.getY(i + k) * 0.042, p.getZ(i + k) * 0.042]); const sh = 0.82 + 0.25 * (p.getY(i) + 1) / 2; tri(g, V[0], V[1], V[2], [sh, sh * 0.99, sh * 0.93], 0); } }
  g.k = 4; for (let k = 0; k < 3; k++) { const a = k * 2.1 + 0.4, lean = 0.05 + k * 0.012, hh = 0.36 + k * 0.07, ca = Math.cos(a), sa = Math.sin(a), tx = ca * lean, tz = sa * lean, w = 0.005, sc = [0.5, 0.55, 0.25];
    tri(g, [-w, 0, 0], [w, 0, 0], [tx, hh, tz], sc, 0, sc, [0.72, 0.68, 0.34]); tri(g, [0, 0, -w], [0, 0, w], [tx, hh, tz], sc, 0, sc, [0.72, 0.68, 0.34]);
    const hr = 0.012, top = [tx + ca * 0.01, hh + 0.07, tz + sa * 0.01];
    for (let q = 0; q < 4; q++) { const a0 = q * Math.PI / 2, a1 = (q + 1) * Math.PI / 2; tri(g, [tx + Math.cos(a0) * hr, hh, tz + Math.sin(a0) * hr], [tx + Math.cos(a1) * hr, hh, tz + Math.sin(a1) * hr], top, G3(0.8), 1, G3(0.8), G3(1.15)); } }
  g.k = 5; { const hh = 0.09; stem(hh); leaf(0.8, 0.05, 0.012); leaf(3.9, 0.05, 0.012);   // gentian: a deep blue trumpet
    for (let i = 0; i < 5; i++) { const a0 = i / 5 * 6.283, a1 = (i + 1) / 5 * 6.283; const P = (a, r, y) => [Math.cos(a) * r, y, Math.sin(a) * r];
      tri(g, P(a0, 0.012, hh), P(a1, 0.012, hh), P(a1, 0.032, hh + 0.05), G3(0.6), 1, G3(0.6), G3(1.1)); tri(g, P(a0, 0.012, hh), P(a1, 0.032, hh + 0.05), P(a0, 0.032, hh + 0.05), G3(0.6), 1, G3(1.1), G3(1.1)); } }
  return finish(g);
}
function butterflyGeometry() { const g = GB(), c = G3(1); for (const s of [-1, 1]) { tri(g, [0, 0, 0], [s * 0.05, 0, -0.04], [s * 0.075, 0, 0], c, 1); tri(g, [0, 0, 0], [s * 0.075, 0, 0], [s * 0.045, 0, 0.045], c, 1, G3(0.8), G3(0.8)); } tri(g, [-0.004, 0, -0.03], [0.004, 0, -0.03], [0, 0, 0.04], G3(0.15), 0); return finish(g); }
function cloverGeometry() { const g = GB(); for (let k = 0; k < 3; k++) { const a = k * Math.PI * 2 / 3 + 0.4, cx = Math.cos(a) * 0.05, cz = Math.sin(a) * 0.05, rr = 0.055; for (let i = 0; i < 6; i++) { const p = (j) => [cx + Math.cos(j * Math.PI / 3) * rr, 0.03 + 0.012 * Math.cos(j), cz + Math.sin(j * Math.PI / 3) * rr]; tri(g, [cx, 0.055, cz], p(i), p(i + 1), [1.1, 1.1, 1.1], 1, [0.7, 0.7, 0.7], [0.7, 0.7, 0.7]); } } return finish(g); }
function shrubGeometry() {
  const g = GB(), col = (fy, ny, r) => { const s = 0.5 + 0.55 * Math.max(0, Math.min(1, fy / 0.55)) + (ny > 0.5 ? 0.12 : 0) + (r - 0.5) * 0.3; return [s * 0.95, s, s * 0.85]; };
  [[0, 0.2, 0, 0.36, 0.85], [0.3, 0.14, 0.12, 0.26, 0.8], [-0.28, 0.15, 0.14, 0.27, 0.85], [0.08, 0.12, -0.3, 0.27, 0.8], [-0.12, 0.38, 0, 0.24, 0.8], [0.2, 0.3, -0.14, 0.2, 0.8], [-0.1, 0.1, 0.32, 0.22, 0.8]].forEach((b, i) => icoFaces(g, b[0], b[1], b[2], b[3], b[4], 5 + i, col, 0));
  return finish(g, true);
}
function stoneGeometry() { const g = GB(); icoFaces(g, 0, 0.12, 0, 0.3, 0.55, 3, (fy, ny, r) => G3(0.75 + 0.35 * ny + (r - 0.5) * 0.2), 0); return finish(g, true); }
function mushroomGeometry() {
  const g = GB(), stem = [1.0, 0.92, 0.75], gill = [0.45, 0.36, 0.25], M = 8, cap = [[0.062, 0.062], [0.058, 0.078], [0.044, 0.094], [0.02, 0.105], [0, 0.108]];
  const sp = (a, r, y) => [Math.cos(a) * r, y, Math.sin(a) * r];
  for (let i = 0; i < 6; i++) { const a0 = i / 6 * 6.283, a1 = (i + 1) / 6 * 6.283; tri(g, sp(a0, 0.021, 0), sp(a1, 0.021, 0), sp(a1, 0.016, 0.066), stem, 0); tri(g, sp(a0, 0.021, 0), sp(a1, 0.016, 0.066), sp(a0, 0.016, 0.066), stem, 0); }
  for (let i = 0; i < M; i++) tri(g, [0, 0.06, 0], sp((i + 1) / M * 6.283, 0.062, 0.062), sp(i / M * 6.283, 0.062, 0.062), gill, 0);
  for (let k = 0; k < 4; k++) for (let i = 0; i < M; i++) { const a0 = i / M * 6.283, a1 = (i + 1) / M * 6.283, s = 1.25 - k * 0.1; const p00 = sp(a0, cap[k][0], cap[k][1]), p10 = sp(a1, cap[k][0], cap[k][1]), p01 = sp(a0, cap[k + 1][0], cap[k + 1][1]), p11 = sp(a1, cap[k + 1][0], cap[k + 1][1]); tri(g, p00, p10, p11, G3(s), 1); if (k < 3) tri(g, p00, p11, p01, G3(s), 1); }
  return finish(g);
}

// ------------------------------------------------------------------ layers (Swiss lighting: shared sun/sky/shadow uniforms)
const LU = { uBand: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] }, uAglFade: { value: 0 } };
function makeLayer(name, geo, cap, o) {
  const band = o.bands ? LU.uBand : { value: [new THREE.Vector4(-2, -1, o.fade[0], o.fade[1]), new THREE.Vector4(), new THREE.Vector4()] };
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...SU, uBand: band, uAglFade: LU.uAglFade, uRefH: { value: o.refH }, uSwayK: { value: o.sway }, uFly: { value: o.fly ? 1 : 0 } },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */`
${CURV_VERT}
attribute vec4 aA; attribute vec4 aB; attribute vec3 aC; attribute float aMask; attribute float aKind; attribute vec3 aCol;
uniform float uTime, uRefH, uSwayK, uFly, uAglFade; uniform vec4 uBand[3]; uniform vec3 uSunDir;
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
    rp = vec3(lp.x * lcy + lp.z * lsy, lp.y, -lp.x * lsy + lp.z * lcy);
    float dd = length(aA.xyz - uCamPos);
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
    rp.xz *= (1.0 + 0.8 * g) * step(0.001, vis);
    rp.y *= mix(0.25, 1.0, vis) * step(0.001, vis);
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
  vTint = aCol * aC;
  vN = normalize(vec3(normal.x * lcy + normal.z * lsy, normal.y, -normal.x * lsy + normal.z * lcy));
  vW = wp;
  gl_Position = projectionMatrix * viewMatrix * curved(vec4(wp, 1.0));
}`,
    fragmentShader: /* glsl */`
uniform vec3 uCamPos;
varying vec3 vTint, vW, vN; varying float vH;
uniform vec3 uGrassTint;
${ATMOS}
${SHADOW}
${RELIEF}
void main() {
  vec3 n = normalize(vN);
  float sh = terrainShadow(vW, vec3(0.0, 1.0, 0.0));
  // same relief light as the terrain shader (photo colour x 1 on flat sunlit ground), so blades match the ground they stand on
  vec3 ln = ${o.solid ? 'n' : 'vec3(0.0, 1.0, 0.0)'};   // blades take the ground's light: same value as the ground beneath
  vec3 col = vTint * ${o.solid ? 'vec3(1.0)' : 'uGrassTint'} * reliefLight(ln, sh, ${o.solid ? '0.75 + 0.25 * n.y' : '0.8 + 0.2 * vH'}) * PHOTO_GAIN;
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
const BLOOM = { white: lin(0xfbfaf4), yellow: lin(0xffd21a), purple: lin(0x9a5ad8), puff: lin(0xffffff), straw: lin(0xd9c47a), blue: lin(0x2050d8) };
for (const k in BLOOM) BLOOM[k].multiplyScalar(0.72);   // lit petals, never clipped white
const BFLY = [lin(0xffffff), lin(0xffd830), lin(0xff7a1a), lin(0x6aa0ff)];
const SHRUB = [0x3f7a2e, 0x4f8a34, 0x2e6a35, 0x6a8f3a, 0x3a6b4a].map(lin), ALPENROSE = [lin(0x2f5a2a), lin(0x3b6a30)], ROSE = lin(0xe0407a);
const CAPS = [0xd2b48c, 0x8b5a3c, 0xe8dcc0, 0xc77a3a, 0xb02010].map(lin);

export class MeadowLife {
  constructor(scene, terrain, camera) {
    this.terrain = terrain; this.camera = camera; this.qi = new URLSearchParams(location.search).get('grass') === 'low' ? 1 : 0;
    if (new URLSearchParams(location.search).get('nograss')) this.qi = 2;
    this.force = new URLSearchParams(location.search).get('grass') === 'force';
    this.Q = QUALITY[Math.min(1, this.qi)];
    this.root = new THREE.Group(); this.root.name = 'meadowlife'; scene.add(this.root);
    this.L = {
      grass: makeLayer('grass', tuftGeometry(), 150000, { refH: 0.3, sway: 1, bands: true }),
      fl0: makeLayer('blooms', bloomGeometry(0), 4000, { refH: 0.4, sway: 1, fade: [30, 48] }),
      fl1: makeLayer('blooms', bloomGeometry(1), 4000, { refH: 0.4, sway: 1, fade: [30, 48] }),
      fl2: makeLayer('blooms', bloomGeometry(2), 4000, { refH: 0.4, sway: 1, fade: [30, 48] }),
      fl3: makeLayer('blooms', bloomGeometry(3), 4000, { refH: 0.4, sway: 1, fade: [30, 48] }),
      fl4: makeLayer('blooms', bloomGeometry(4), 4000, { refH: 0.4, sway: 1, fade: [30, 48] }),
      fl5: makeLayer('blooms', bloomGeometry(5), 4000, { refH: 0.4, sway: 1, fade: [30, 48] }),
      clover: makeLayer('clover', cloverGeometry(), 6000, { refH: 0.06, sway: 0, fade: [18, 28] }),
      shrub: makeLayer('shrubs', shrubGeometry(), 2500, { refH: 1, sway: 0, fade: [55, 72], solid: true }),
      stone: makeLayer('stones', stoneGeometry(), 5000, { refH: 0.2, sway: 0, fade: [35, 55], solid: true }),
      mush: makeLayer('mushrooms', mushroomGeometry(), 1200, { refH: 0.12, sway: 0, fade: [16, 26] }),
      fly: makeLayer('butterflies', butterflyGeometry(), 600, { refH: 0.1, sway: 0, fade: [99, 99], fly: true }),
    };
    for (let k = 1; k < 6; k++) { this.L['fl' + k].mesh.material.dispose(); this.L['fl' + k].mesh.material = this.L.fl0.mesh.material; }   // one program
    this.blocks = new Map(); this.genId = 0;   // 32 m blocks (BLK cells), see update()
    this.tiles = new Map(); this.last = new THREE.Vector3(1e9, 0, 1e9); this.desired = []; this.queue = []; this.dirty = false; this.active = false;
    this.frames = []; this.lastNow = 0; this.started = performance.now(); this.busy = false;
    this.applyBands();
    window.__MEADOW__ = this;
    // bench A/B: 'meadowall' = draw every instance of every block (the old way), for a same-page GPU comparison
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

  gen(tx, tz) {
    const X0 = tx * TS, Z0 = tz * TS, P = this.probeAt(X0 + TS / 2, Z0 + TS / 2); if (!P || !P.data) return null;
    const Q = this.Q, snow = SU.uSnowLine.value;
    // points near a terrain-tile edge are answered by the neighbouring tile
    const other = new Map();
    const alt = (x, z) => { const k = Math.floor(x / 40) + ',' + Math.floor(z / 40); if (!other.has(k)) other.set(k, this.probeAt(x, z, P.node)); return other.get(k); };
    const own = { y: 0, ny: 1 };
    const onRoad = roadsAt();
    const holes = window.roadHoles?.list?.length ? window.roadHoles : null;   // underpass cuts (roads.holes): nothing grows in them
    const at = (x, z) => { if ((onRoad && onRoad(x, z)) || (holes && holes.test(x, z))) return null; let g = P.at(x, z), q = P; if (!g) { q = alt(x, z); g = q && q.at(x, z); } if (!g) return null; return { y: g.y, ny: g.ny, q }; };
    const out = { grass: [], fl0: [], fl1: [], fl2: [], fl3: [], fl4: [], fl5: [], clover: [], shrub: [], stone: [], mush: [], fly: [], roads: !!(onRoad && onRoad.covers(X0 + TS / 2, Z0 + TS / 2)) };
    const put = (a, x, y, z, yaw, sx, sy, sway, w4, c) => a.push(x, y, z, yaw, sx, sy, sway, w4, c[0] ?? c.r, c[1] ?? c.g, c[2] ?? c.b);
    // what grows here: class -> [ground colour, height scale, density, flower rate]
    const PC = (c, s, alt) => { const p = PARCEL_COL[parcelState(c, s, alt)], j = parcelJit(s); return [p[0] * j, p[1] * j, p[2] * j]; };
    const kindAt = (x, z, g) => {
      const q = g.q, i = q.lc(x, z); if (i < 0 || !q.data) return null;
      const D = q.data, c = D[i], s = D[i + 1], cov = q.cover(x, z), alt = g.y;
      if (cov === 2 || alt > snow - 150 || g.ny < 0.62) return null;
      if (cov === 1 && c < 26) return { col: GC.forest, h: 0.9, dens: 0.18, fl: 0, forest: true, c };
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
    const r = rng(hash2(tx, tz, 10)), tmp = [0, 0, 0];
    const rk = rng(hash2(tx, tz, 23)), RK = () => rk() * 0.998;   // per-instance fade rank (own stream: placements unchanged)
    const pc = [0, 0, 0];
    const photoAt = (x, z) => { const q = P; return q.photo ? q.photo(x, z, pc) : null; };
    const tint = (col, x, z, rv, straw = 0) => { const v = 0.92 + rv * 0.16; tmp[0] = col[0] * v; tmp[1] = col[1] * v; tmp[2] = col[2] * v; if (straw) { tmp[0] += (0.3 - tmp[0]) * straw; tmp[1] += (0.26 - tmp[1]) * straw; tmp[2] += (0.09 - tmp[2]) * straw; } return tmp; };
    // grass: three size classes, each fading out (thinning + shrinking) over its own band
    for (let ci = 0; ci < 3; ci++) {
      const cs = Q.cells[ci], n = Math.ceil(TS / cs), sc = [1.05, 1.8, 2.6][ci], hsc = [1, 1.35, 1.7][ci];
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const x = X0 + (i + r()) * cs, z = Z0 + (j + r()) * cs, r1 = r(), r2 = r(), r3 = r(), r4 = r();
        const g = at(x, z); if (!g) continue;
        const k = kindAt(x, z, g); if (!k || k.stones) continue;
        const nz = vnoise(x * 0.7 + 2, z * 0.7) * 0.4 + vnoise(x * 0.23 + 5, z * 0.23) * 0.35 + vnoise(x * 0.07, z * 0.07 + 9) * 0.25;
        if (r1 > k.dens * SU.uLookGrass.value * (0.62 + 0.38 * Math.min(1, nz * 1.6))) continue;
        const hs = (0.3 + r2 * r2 * 1.1 + r3 * 0.35 + nz * 0.6) * hsc * k.h;
        put(out.grass, x, g.y - 0.02, z, r4 * 6.283, sc * (0.65 + r4 * 0.8), hs, 0.5 + r3, ci + RK(), tint(k.col, x, z, r3, k.stalks && hs > 1.6 ? 0.25 : 0));
      }
    }
    // flower clusters, clover, butterflies
    const dq = Q.deco;
    // real meadow flowers are small (1-3 cm heads) and many, scattered loosely, not big blobs in tight clumps
    for (let p = 0; p < 9; p++) {
      const cx = X0 + r() * TS, cz = Z0 + r() * TS, pr = r(), rad = 1.5 + r() * 3.5, cnt = 28 + Math.floor(r() * 60), k1 = r(), k2 = r();
      const g0 = at(cx, cz); if (!g0) continue; const y0 = g0.y; const k = kindAt(cx, cz, g0); if (!k || k.stones || k.forest || pr > k.fl * 0.6 * dq) continue;
      const alp = k.alpine || g0.y > 1800;
      const pick = (q) => alp ? (q < 0.4 ? 5 : q < 0.75 ? 1 : 0) : (q < 0.32 ? 0 : q < 0.6 ? 1 : q < 0.78 ? 2 : 3);
      const primary = pick(k1), second = pick(k2);
      const cntA = alp ? Math.ceil(cnt * 0.5) : cnt;
      for (let i = 0; i < cntA; i++) {
        const a = r() * 6.283, d = Math.sqrt(r()) * rad, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d, rr = r(), rs = r();
        const g = at(x, z); if (!g || !kindAt(x, z, g)) continue;
        const kind = rr < 0.72 ? primary : second, col = [BLOOM.white, BLOOM.yellow, BLOOM.purple, BLOOM.puff, BLOOM.straw, BLOOM.blue][kind];
        // heads ~35 % smaller than before (2-5 cm): at 20 m the old 8 cm discs read as white and yellow quads (review)
        const fc = [col.r * (0.8 + rs * 0.26), col.g * (0.8 + rs * 0.26), col.b * (0.8 + rs * 0.26)];
        put(out['fl' + kind], x, g.y - 0.01, z, rs * 6.283, (alp ? 0.29 : 0.26) + rs * 0.13, (alp ? 0.65 : 0.75) + rr * 0.3, 1, RK(), fc);
        // seed stalks with every flower, in the flower's tint (until the kind fix every flower carried them: the fine
        // coloured verticals that made the sward read as flowering)
        if (kind !== 4) put(out.fl4, x, g.y - 0.01, z, rs * 6.283 + 2.0, (alp ? 0.29 : 0.26) + rs * 0.13, (alp ? 0.65 : 0.75) + rr * 0.3, 1, RK(), fc);
      }
      if (k.stalks) for (let i = 0; i < 10; i++) { const x = cx + (r() - 0.5) * 2 * rad, z = cz + (r() - 0.5) * 2 * rad, g = at(x, z); if (g) put(out.fl4, x, g.y - 0.01, z, r() * 6.283, 0.8, 0.75 + r() * 0.3, 1, RK(), BLOOM.straw); }
      if (r() < 0.6 * dq) { const nb = 1 + (r() < 0.4 ? 1 : 0); for (let q = 0; q < nb; q++) put(out.fly, cx, y0, cz, r() * 60, 0.7 + r(), 0.55 + r() * 0.5, 0.9 + r() * 0.5, 0.35 + r() * 0.55, BFLY[Math.floor(r() * 4)]); }
    }
    if (r() < 0.25 * dq) {
      const cx = X0 + r() * TS, cz = Z0 + r() * TS, rad = 0.8 + r(), cnt = 14 + Math.floor(r() * 20);
      for (let i = 0; i < cnt; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * rad, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d, rr = r(), g = at(x, z); if (!g) continue; const k = kindAt(x, z, g); if (!k || k.stones || k.forest || k.c === C.HAY && k.h > 1) continue; put(out.clover, x, g.y - 0.01, z, rr * 6.283, 1 + rr * 0.9, 1, 0, RK(), [k.col[0] * 0.8, k.col[1] * 1.25, k.col[2] * 0.6]); if (rr > 0.86 && !k.alpine) put(out.fl2, x, g.y - 0.01, z, rr * 40, 1, 0.8, 1, RK(), BLOOM.purple); }
    }
    // shrubs: at edges (meadow next to road/building/forest), around houses, scrub classes; alpenrose 1600-2300 m
    for (let i = 0; i < 6; i++) {
      const x = X0 + r() * TS, z = Z0 + r() * TS, pr = r(), m = 1 + Math.floor(r() * 2.6), sA = r();
      const g = at(x, z); if (!g) continue; const k = kindAt(x, z, g); if (!k || k.stones) continue;
      let edge = false; const q = g.q, D = q.data; for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) { const j = q.lc(x + dx, z + dz); if (j >= 0 && (D[j] >= 26 || (q.cover(x + dx, z + dz) === 1) !== !!k.forest)) { edge = true; break; } }
      const rose = g.y > 1600 && g.y < 2300 && (k.alpine || k.c === C.NONE || k.c === C.SCRUB);
      const p = k.shrubby ? 0.6 : rose ? 0.3 : k.garden ? (edge ? 0.6 : 0.15) : edge ? 0.3 : 0.01;
      if (pr > p * dq || vnoise(x * 0.04 + 11, z * 0.04) < 0.35) continue;
      for (let q = 0; q < m; q++) {
        const a = r() * 6.283, d = q ? 0.5 + r() * 0.6 : 0, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, rv = r(), s = (rose ? 0.55 : 0.8) + rv * 0.7, gg = at(px, pz); if (!gg) continue;
        const c = rose ? ALPENROSE[q & 1] : SHRUB[Math.floor(rv * 5 + sA * 5) % 5];
        put(out.shrub, px, gg.y - 0.03, pz, r() * 6.283, s, s * (0.8 + sA * 0.4), 0, RK(), c);
        if (rose) for (let f = 0; f < 5; f++) { const fa = r() * 6.283, fd = r() * 0.3 * s; put(out.fl2, px + Math.cos(fa) * fd, gg.y + 0.25 * s, pz + Math.sin(fa) * fd, r() * 6, 1.6, 0.5, 0, RK(), ROSE); }
      }
    }
    // stones on scree and bare alpine ground; a few in pasture
    for (let i = 0; i < 20; i++) {
      const x = X0 + r() * TS, z = Z0 + r() * TS, rv = r(), g = at(x, z); if (!g) continue; const k = kindAt(x, z, g);
      const p = !k ? (g.ny > 0.45 && g.ny < 0.8 ? 0.6 : 0) : k.stones ? 1 : k.c === C.ALP || k.alpine ? 0.12 : k.c === C.PASTURE ? 0.03 : 0;
      if (rv > p) continue; const s = 0.3 + r() * r() * 2.2, v = 0.22 + r() * 0.12;
      put(out.stone, x, g.y - 0.08 * s, z, r() * 6.283, s, s * (0.6 + r() * 0.6), 0, RK(), [v * 1.02, v, v * 0.95]);
    }
    // mushrooms in the woods
    if (r() < 0.25 * dq) { const cx = X0 + r() * TS, cz = Z0 + r() * TS, g0 = at(cx, cz); if (g0 && g0.q.cover(cx, cz) === 1) { const red = r() < 0.4, cap = red ? CAPS[4] : CAPS[Math.floor(r() * 4)]; for (let m = 0; m < 3 + r() * 5; m++) { const x = cx + (r() - 0.5) * 2, z = cz + (r() - 0.5) * 2, g = at(x, z); if (g) put(out.mush, x, g.y - 0.005, z, r() * 6.283, 2.3 + r(), 2.5 + r(), 0, RK(), cap); } } }
    const res = {}; for (const k in out) res[k] = new Float32Array(out[k]);
    res.node = P.node; return res;
  }

  update() {
    if (this.qi >= 2) return;
    const now = performance.now(), cam = this.camera.position;
    let g = this.terrain.heightAt(cam.x, cam.z);
    if (g == null) { const pr = this.probeAt(cam.x, cam.z), q = pr && pr.at(cam.x, cam.z); g = q ? q.y : null; }
    const agl = g == null ? 1e4 : cam.y - g;
    const bk = Math.min(1.6, Math.max(1, 1 + (agl - 4) / 40)); this.applyBands(bk);
    LU.uAglFade.value = Math.min(1, Math.max(0, (agl - 25) / 25));
    const on = agl < 50;
    if (on !== this.active) { this.active = on; for (const b of this.blocks.values()) for (const k in b.m) b.m[k].visible = on && b.m[k].geometry.instanceCount > 0; if (on) this.dirty = true; }
    this.busy = false;
    if (!on) return;
    // underpass cuts published after their cells were grown: regrow just the cells under them
    const RH = window.roadHoles;
    if (RH && RH.version !== this.holeVer) {
      this.holeVer = RH.version;
      for (const h of RH.list || []) { const r = Math.hypot(h.hl, h.hw) + TS;
        for (let tx = Math.floor((h.x - r) / TS); tx <= Math.floor((h.x + r) / TS); tx++) for (let tz = Math.floor((h.z - r) / TS); tz <= Math.floor((h.z + r) / TS); tz++) this.tiles.delete(tx + ',' + tz); }
      this.dirty = true;
    }
    if (Math.hypot(cam.x - this.last.x, cam.z - this.last.z) > 2 || Math.abs((this.lastBk || 1) - bk) > 0.1) {
      this.last.copy(cam); this.lastBk = bk; const R = this.Q.rMax * bk + TS; this.desired = [];
      for (let tx = Math.floor((cam.x - R) / TS); tx <= Math.floor((cam.x + R) / TS); tx++) for (let tz = Math.floor((cam.z - R) / TS); tz <= Math.floor((cam.z + R) / TS); tz++) {
        const d = Math.hypot((tx + 0.5) * TS - cam.x, (tz + 0.5) * TS - cam.z); if (d < R) this.desired.push({ key: tx + ',' + tz, tx, tz, d });
      }
      this.desired.sort((a, b) => a.d - b.d); this.dirty = true;
    }
    // (re)generate tiles that are missing or were built on a coarser / evicted terrain tile
    // cells are keyed to position: a cell is rebuilt only when its terrain tile was evicted or a finer one arrived, never
    // because the view turned (drawn-set membership made turns rebuild grass: lag and mid-view pop-in). Old blades stay
    // until the new ones are ready.
    let spent = 0; const t0 = performance.now(), mb = window.sched ? window.sched.budget('meadow', 3) : 3;   // [perf] shared per-frame budget (scheduler.js)
    for (const t of this.desired) {
      if (spent > mb) { this.busy = true; break; }
      const rec = this.tiles.get(t.key);
      if (rec && rec.out && rec.out.node.mesh && rec.out.node.state === 2) {
        if (now - (rec.chk || 0) < 2000) continue;
        rec.chk = now; const p = this.probeAt((t.tx + 0.5) * TS, (t.tz + 0.5) * TS);
        // rebuild only for a finer terrain tile, or when the roads tile covering this cell has just arrived (not on every
        // roads tile loaded anywhere)
        if ((!p || p.node.z <= rec.out.node.z) && (rec.out.roads || !roadsAt()?.covers((t.tx + 0.5) * TS, (t.tz + 0.5) * TS))) continue;
      }
      if (rec && rec.out === null && now - rec.t < 1500) continue;
      const out = this.gen(t.tx, t.tz); this.tiles.set(t.key, { out, t: now, id: ++this.genId }); if (out) this.dirty = true;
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
          m.frustumCulled = k !== 'fly'; m.visible = this.active;
          m.userData.n = n; m.userData.cum = k === 'fly' ? null : this.rankSort(arr, n, this.L[k]);
          m.userData.box = [w.bx * BLK * TS, (w.bx + 1) * BLK * TS, w.bz * BLK * TS, (w.bz + 1) * BLK * TS, arr._y0, arr._y1]; m.userData.bands = this.L[k].bands;
        }
      }
      if (this.tiles.size > 3000) { const keep = new Set(this.desired.map((t) => t.key)); for (const k of this.tiles.keys()) if (!keep.has(k)) this.tiles.delete(k); }
      this.dirty = false; this.lastAsm = now;
    }
    this.cull(cam, bk);
    // automatic quality step-down when frames stay slow (never steps up)
    if (!this.force && this.lastNow && !document.hidden && now - this.started > 20000) {
      const ft = now - this.lastNow; if (ft < 250) { this.frames.push(ft); if (this.frames.length > 180) this.frames.shift(); }
      if (this.frames.length >= 120 && this.frames.reduce((a, c) => a + c, 0) / this.frames.length > 52) { this.frames.length = 0; this.setLevel(this.qi + 1); console.log('[meadowlife] slow frames: level', this.qi); }
    }
    this.lastNow = now;
  }
}
