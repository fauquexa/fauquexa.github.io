// Lawn life, UC Berkeley 3D: a soft grass carpet with clover, daisies, buttercups, dandelions, seed heads, leafy low bushes and
// storybook mushrooms on the map's lawns, near the camera only.
//
// How it works (all runtime, no baked assets besides trunks.js and parks.js):
//  * LAWN MASK. The lawns are whatever the map draws as grass on top: the terrain (terrain_game_grass), grass_glade and the
//    grounds modules' "*lawn" surfaces. For each 512 m block the camera comes near, the scene is drawn once from straight above
//    (orthographic, 0.5 m per pixel) with every grass mesh in one flat colour and everything else (paving, roads, steps, beds,
//    building footprints, water, litter floors) in another, trees and moving things hidden. The result is a lawn mask and a
//    1 m height grid, kept in memory. Whatever lies on top of the grass therefore always wins: nothing grows on paths or in beds.
//  * TILES. 8 m tiles around the camera (within about 74 m) are generated on demand on the CPU (deterministic per tile), cached
//    and copied into one instance buffer per layer. The grass has four size classes (fine, medium, coarse, tall meadow clumps);
//    each class is only generated and drawn inside its own distance band, and instances shrink in and out in the vertex shader
//    (so there is no ring, and the flat texture takes over at about 66 m).
//  * LAYERS (5 draw calls): grass tufts, blooms (daisy, buttercup, purple clover, dandelion puff, seed stalk: one geometry, picked
//    per instance), clover leaves, bushes, mushrooms. MeshStandardMaterial (roughness 1) like the ground, so sun, hemisphere
//    light, shadows, fog and the sky environment follow day, dusk and night.
//  * PARKS (Memorial Glade, Faculty Glade, the Campanile esplanade lawn, the Crescent): lush grass and a very few daisies only.
//  * Nothing here is collidable (userData.noCollide, raycast disabled). Off with ?nograss=1; ?grass=low for a lighter version.
import * as THREE from 'three';
import { TRUNKS } from './trunks.js?v=1';
import { PARKS } from './parks.js?v=1';

const TS = 8;                                    // tile size (m)
const BLOCK = 512, PX = 0.5, MARGIN = 16;        // mask blocks: 512 m, 0.5 m per pixel, 16 m margin each side
const SPAN = BLOCK + 2 * MARGIN, RES = SPAN / PX, HRES = RES / 2;

// distance bands (m from the camera) of the four grass classes: [fade-in start, fade-in end, fade-out start, fade-out end]
const QUALITY = [
  { name: 'high', cells: [0.2, 0.4, 0.72], sc: [1.05, 1.8, 2.6], hs: [1, 1.35, 1.7], bands: [[-2, -1, 11, 16], [10, 15, 26, 33], [25, 32, 44, 66], [-2, -1, 34, 56]], rMax: 74, patches: 1.0 },
  { name: 'low', cells: [0.3, 0.6, 1.1], sc: [1, 1.9, 2.8], hs: [1, 1.35, 1.7], bands: [[-2, -1, 8, 12], [7, 11, 19, 25], [18, 24, 32, 48], [-2, -1, 26, 42]], rMax: 58, patches: 0.7 },
];

// ---------------------------------------------------------------------------------------------------- small helpers
const hash2 = (a, b, c = 0) => { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0; };
const rng = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const vnoise = (x, z) => {       // smooth value noise 0..1
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const h = (i, j) => hash2(i, j, 77) / 4294967296;
  return (h(ix, iz) * (1 - sx) + h(ix + 1, iz) * sx) * (1 - sz) + (h(ix, iz + 1) * (1 - sx) + h(ix + 1, iz + 1) * sx) * sz;
};
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lin = (hex) => new THREE.Color(hex);       // hex is read as sRGB, stored linear
const STRIDE = 11;                               // per instance: x y z yaw | sx sy sway class-or-kind | r g b

// ---------------------------------------------------------------------------------------------------- geometries (hand-built, low poly)
function GB() { return { pos: [], col: [], msk: [], nor: [], kd: [], k: 0 }; }
function tri(g, a, b, c, col, mask = 1, cb = col, cc = col) {
  g.pos.push(...a, ...b, ...c); g.col.push(...col, ...cb, ...cc); g.msk.push(mask, mask, mask); g.kd.push(g.k, g.k, g.k);
}
function finish(g, withNormals, withKinds) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3));
  geo.setAttribute('aCol', new THREE.Float32BufferAttribute(g.col, 3));
  geo.setAttribute('aMask', new THREE.Float32BufferAttribute(g.msk, 1));
  geo.setAttribute('aKind', new THREE.Float32BufferAttribute(g.kd, 1));
  if (withNormals) geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.nor, 3));
  return geo;
}
const G3 = (v) => [v, v, v];
function tuftGeometry() {       // six curved, tapering blades: dark at the foot, light at the tip (18 triangles)
  const g = GB(), r = rng(11);
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + (r() - 0.5) * 0.9, ca = Math.cos(a), sa = Math.sin(a), h = 0.13 + r() * 0.1, lean = 0.035 + r() * 0.075, rho = 0.012 + r() * 0.03;
    const bx = ca * rho, bz = sa * rho, tx = -sa, tz = ca, w = 0.02 + r() * 0.008, side = (r() - 0.5) * 0.035;
    const bl = [bx - tx * w, 0, bz - tz * w], br = [bx + tx * w, 0, bz + tz * w];
    const mx = bx + ca * lean * 0.38 + tx * side * 0.4, mz = bz + sa * lean * 0.38 + tz * side * 0.4, my = h * 0.55, mw = w * 0.62;
    const ml = [mx - tx * mw, my, mz - tz * mw], mr = [mx + tx * mw, my, mz + tz * mw];
    const tip = [bx + ca * lean + tx * side, h, bz + sa * lean + tz * side];
    const c0 = G3(0.3), c1 = G3(0.78), c2 = [1.22, 1.26, 1.0];
    tri(g, bl, br, mr, c0, 1, c0, c1); tri(g, bl, mr, ml, c0, 1, c1, c1); tri(g, ml, mr, tip, c1, 1, c1, c2);
  }
  return finish(g);
}
function icoFaces(g, cx, cy, cz, rad, sy, seed, colFn, detail = 0, flat = false) {
  const ico = new THREE.IcosahedronGeometry(1, detail).toNonIndexed(), p = ico.attributes.position;
  const jit = (x, y, z) => 1 + (hash2(Math.round(x * 40), Math.round(y * 40), Math.round(z * 40) + seed) / 4294967296 - 0.5) * 0.3;
  for (let i = 0; i < p.count; i += 3) {
    const V = [];
    for (let k = 0; k < 3; k++) { const x = p.getX(i + k), y = p.getY(i + k), z = p.getZ(i + k), j = jit(x, y, z); let py = y * j * sy; if (py < -0.2 * sy) py = -0.2 * sy; V.push([cx + x * j * rad, cy + py * rad, cz + z * j * rad]); }
    const ux = V[1][0] - V[0][0], uy = V[1][1] - V[0][1], uz = V[1][2] - V[0][2], vx = V[2][0] - V[0][0], vy = V[2][1] - V[0][1], vz = V[2][2] - V[0][2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const fy = (V[0][1] + V[1][1] + V[2][1]) / 3, c = colFn(fy, ny, hash2(i, seed, 3) / 4294967296);
    g.pos.push(...V[0], ...V[1], ...V[2]); g.col.push(...c, ...c, ...c); g.msk.push(1, 1, 1); g.kd.push(g.k, g.k, g.k);
    g.nor.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
  }
}
function bloomGeometry() {      // kinds: 0 daisy, 1 buttercup, 2 purple clover head, 3 dandelion puff, 4 seed stalks
  const g = GB(), st = [0.3, 0.46, 0.16], stT = [0.42, 0.6, 0.22];
  const stem = (hh, w = 0.005) => { tri(g, [-w, 0, 0], [w, 0, 0], [0.004, hh, 0], st, 0, st, stT); tri(g, [0, 0, -w], [0, 0, w], [0.004, hh, 0], st, 0, st, stT); };
  const leaf = (a, len, wd, y = 0.012) => { const c = Math.cos(a), s = Math.sin(a); tri(g, [c * 0.01 - s * wd, y, s * 0.01 + c * wd], [c * 0.01 + s * wd, y, s * 0.01 - c * wd], [c * len, y + 0.03, s * len], G3(0.3), 0, G3(0.3), [0.52, 0.72, 0.28]); };
  // 0 daisy: ten white petals around a yellow eye
  g.k = 0; { const hh = 0.2, R = 0.066; stem(hh); leaf(0.5, 0.07, 0.014); leaf(3.4, 0.06, 0.012);
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2, d = 0.15; const wd = 0.016, c = Math.cos(a), s = Math.sin(a);
      tri(g, [c * 0.014 - s * wd, hh, s * 0.014 + c * wd], [c * 0.014 + s * wd, hh, s * 0.014 - c * wd], [c * R, hh - 0.01, s * R], G3(0.9), 1, G3(0.9), G3(1.05)); }
    const eye = [0.95, 0.66, 0.05]; for (let i = 0; i < 8; i++) { const a0 = i / 8 * 6.283, a1 = (i + 1) / 8 * 6.283; tri(g, [0, hh + 0.012, 0], [Math.cos(a0) * 0.022, hh + 0.004, Math.sin(a0) * 0.022], [Math.cos(a1) * 0.022, hh + 0.004, Math.sin(a1) * 0.022], eye, 0); } }
  // 1 buttercup: five round yellow petals in a cup
  g.k = 1; { const hh = 0.17; stem(hh); leaf(1.0, 0.06, 0.013); leaf(4.0, 0.055, 0.012);
    for (let i = 0; i < 5; i++) { const a = i / 5 * 6.283, c = Math.cos(a), s = Math.sin(a), c2 = Math.cos(a + 0.62), s2 = Math.sin(a + 0.62), c3 = Math.cos(a - 0.62), s3 = Math.sin(a - 0.62);
      tri(g, [0, hh - 0.012, 0], [c2 * 0.036, hh + 0.004, s2 * 0.036], [c * 0.05, hh + 0.016, s * 0.05], G3(0.85), 1, G3(1), G3(1.1)); tri(g, [0, hh - 0.012, 0], [c * 0.05, hh + 0.016, s * 0.05], [c3 * 0.036, hh + 0.004, s3 * 0.036], G3(0.85), 1, G3(1.1), G3(1)); } }
  // 2 purple clover head: a faceted ball on a stem with three round leaves
  g.k = 2; { const hh = 0.13; stem(hh); const ico = new THREE.IcosahedronGeometry(1, 0).toNonIndexed(), p = ico.attributes.position;
    for (let i = 0; i < p.count; i += 3) { const V = [0, 1, 2].map((k) => [p.getX(i + k) * 0.03, hh + 0.012 + p.getY(i + k) * 0.036, p.getZ(i + k) * 0.03]); const sh = 0.75 + 0.45 * (p.getY(i) + 1) / 2; tri(g, V[0], V[1], V[2], G3(sh)); }
    for (let k = 0; k < 3; k++) { const a = k * 2.1 + 0.3, cx = Math.cos(a) * 0.04, cz = Math.sin(a) * 0.04; for (let j = 0; j < 6; j++) { const p0 = (q) => [cx + Math.cos(q * Math.PI / 3) * 0.035, 0.022 + 0.01 * Math.cos(q), cz + Math.sin(q * Math.PI / 3) * 0.035]; tri(g, [cx, 0.04, cz], p0(j), p0(j + 1), G3(0.5), 0, G3(0.35), G3(0.35)); } } }
  // 3 dandelion puff: a pale seed ball
  g.k = 3; { const hh = 0.22; stem(hh, 0.004); leaf(0.2, 0.09, 0.018); leaf(2.3, 0.085, 0.018); leaf(4.4, 0.09, 0.018);
    const ico = new THREE.IcosahedronGeometry(1, 1).toNonIndexed(), p = ico.attributes.position;
    for (let i = 0; i < p.count; i += 3) { const V = [0, 1, 2].map((k) => { const j = 1 + (hash2(Math.round(p.getX(i + k) * 30), Math.round(p.getY(i + k) * 30), Math.round(p.getZ(i + k) * 30)) / 4294967296 - 0.5) * 0.3; return [p.getX(i + k) * 0.042 * j, hh + 0.03 + p.getY(i + k) * 0.042 * j, p.getZ(i + k) * 0.042 * j]; }); const sh = 0.82 + 0.25 * (p.getY(i) + 1) / 2; tri(g, V[0], V[1], V[2], [sh, sh * 0.99, sh * 0.93], 0); } }
  // 4 seed stalks: three slender stems with straw-coloured heads
  g.k = 4; for (let k = 0; k < 3; k++) { const a = k * 2.1 + 0.4, lean = 0.05 + k * 0.012, hh = 0.36 + k * 0.07, ca = Math.cos(a), sa = Math.sin(a), tx = ca * lean, tz = sa * lean, w = 0.005;
    const sc = [0.5, 0.55, 0.25];
    tri(g, [-w, 0, 0], [w, 0, 0], [tx, hh, tz], sc, 0, sc, [0.72, 0.68, 0.34]); tri(g, [0, 0, -w], [0, 0, w], [tx, hh, tz], sc, 0, sc, [0.72, 0.68, 0.34]);
    const hy = hh, hx = tx, hz = tz, hr = 0.012, hl = 0.07, top = [hx + ca * 0.01, hy + hl, hz + sa * 0.01];
    for (let q = 0; q < 4; q++) { const a0 = q * Math.PI / 2, a1 = (q + 1) * Math.PI / 2; tri(g, [hx + Math.cos(a0) * hr, hy, hz + Math.sin(a0) * hr], [hx + Math.cos(a1) * hr, hy, hz + Math.sin(a1) * hr], top, G3(0.8), 1, G3(0.8), G3(1.15)); } }
  // 5 California poppy: four broad orange petals in a cup, gold heart
  g.k = 5; { const hh = 0.19; stem(hh); leaf(0.8, 0.07, 0.01); leaf(3.9, 0.06, 0.01);
    for (let i = 0; i < 4; i++) { const a = i / 4 * 6.283 + 0.4, c = Math.cos(a), s = Math.sin(a), c2 = Math.cos(a + 0.8), s2 = Math.sin(a + 0.8), c3 = Math.cos(a - 0.8), s3 = Math.sin(a - 0.8);
      tri(g, [0, hh - 0.015, 0], [c2 * 0.045, hh + 0.012, s2 * 0.045], [c * 0.062, hh + 0.03, s * 0.062], G3(0.8), 1, G3(1), G3(1.15)); tri(g, [0, hh - 0.015, 0], [c * 0.062, hh + 0.03, s * 0.062], [c3 * 0.045, hh + 0.012, s3 * 0.045], G3(0.8), 1, G3(1.15), G3(1)); }
    const gold = [1.0, 0.62, 0.05]; for (let i = 0; i < 6; i++) { const a0 = i / 6 * 6.283, a1 = (i + 1) / 6 * 6.283; tri(g, [0, hh + 0.004, 0], [Math.cos(a0) * 0.016, hh, Math.sin(a0) * 0.016], [Math.cos(a1) * 0.016, hh, Math.sin(a1) * 0.016], gold, 0); } }
  return finish(g);
}
function butterflyGeometry() {  // two wings (flapped in the shader)
  const g = GB(), c = G3(1);
  for (const sgn of [-1, 1]) { tri(g, [0, 0, 0], [sgn * 0.05, 0, -0.04], [sgn * 0.075, 0, 0.0], c, 1); tri(g, [0, 0, 0], [sgn * 0.075, 0, 0.0], [sgn * 0.045, 0, 0.045], c, 1, G3(0.8), G3(0.8)); }
  tri(g, [-0.004, 0, -0.03], [0.004, 0, -0.03], [0, 0, 0.04], G3(0.15), 0);
  return finish(g);
}
function glowGeometry() { const g = GB(); tri(g, [-0.5, -0.5, 0], [0.5, -0.5, 0], [0.5, 0.5, 0], G3(1), 0); tri(g, [-0.5, -0.5, 0], [0.5, 0.5, 0], [-0.5, 0.5, 0], G3(1), 0); return finish(g); }
function cloverGeometry() {     // a rosette of three round leaflets close to the ground
  const g = GB();
  for (let k = 0; k < 3; k++) {
    const a = k * Math.PI * 2 / 3 + 0.4, cx = Math.cos(a) * 0.05, cz = Math.sin(a) * 0.05, rr = 0.055;
    const c = [cx, 0.055, cz];
    for (let i = 0; i < 6; i++) {
      const p = (j) => [cx + Math.cos(j * Math.PI / 3) * rr, 0.03 + 0.012 * Math.cos(j), cz + Math.sin(j * Math.PI / 3) * rr];
      tri(g, c, p(i), p(i + 1), [1.1, 1.1, 1.1], 1, [0.7, 0.7, 0.7], [0.7, 0.7, 0.7]);
    }
  }
  return finish(g);
}
function shrubGeometry() {      // a leafy low bush: a mound of faceted leaf clumps in the map's tree style, flat shaded
  const g = GB();
  const col = (fy, ny, r) => { const s = 0.5 + 0.55 * Math.max(0, Math.min(1, fy / 0.55)) + (ny > 0.5 ? 0.12 : 0) + (r - 0.5) * 0.3; return [s * 0.95, s, s * 0.85]; };
  const blobs = [[0, 0.2, 0, 0.36, 0.85], [0.3, 0.14, 0.12, 0.26, 0.8], [-0.28, 0.15, 0.14, 0.27, 0.85], [0.08, 0.12, -0.3, 0.27, 0.8], [-0.12, 0.38, 0.0, 0.24, 0.8], [0.2, 0.3, -0.14, 0.2, 0.8], [-0.1, 0.1, 0.32, 0.22, 0.8]];
  blobs.forEach((b, i) => icoFaces(g, b[0], b[1], b[2], b[3], b[4], 5 + i, col, 0));
  return finish(g, true);
}
function mushroomGeometry() {   // kinds: 0 red cap with white dots, 1 plain cap (tinted tan, brown or pale)
  const g = GB(), stem = [1.0, 0.92, 0.75], gill = [0.45, 0.36, 0.25], M = 8;
  const cap = [[0.062, 0.062], [0.058, 0.078], [0.044, 0.094], [0.02, 0.105], [0, 0.108]];
  const sp = (a, r, y) => [Math.cos(a) * r, y, Math.sin(a) * r];
  for (let kind = 0; kind < 2; kind++) {
    g.k = kind;
    for (let i = 0; i < 6; i++) { const a0 = i / 6 * 6.283, a1 = (i + 1) / 6 * 6.283; tri(g, sp(a0, 0.021, 0), sp(a1, 0.021, 0), sp(a1, 0.016, 0.066), stem, 0); tri(g, sp(a0, 0.021, 0), sp(a1, 0.016, 0.066), sp(a0, 0.016, 0.066), stem, 0); }
    for (let i = 0; i < M; i++) tri(g, [0, 0.06, 0], sp((i + 1) / M * 6.283, 0.062, 0.062), sp(i / M * 6.283, 0.062, 0.062), gill, 0);
    const red = [1.0, 0.1, 0.07];
    for (let k = 0; k < 4; k++) for (let i = 0; i < M; i++) {
      const a0 = i / M * 6.283, a1 = (i + 1) / M * 6.283, s = 1.25 - k * 0.1, c = kind === 0 ? red.map((v) => v * s) : G3(s * 1.2);
      const p00 = sp(a0, cap[k][0], cap[k][1]), p10 = sp(a1, cap[k][0], cap[k][1]), p01 = sp(a0, cap[k + 1][0], cap[k + 1][1]), p11 = sp(a1, cap[k + 1][0], cap[k + 1][1]);
      const m = kind === 0 ? 0 : 1;
      tri(g, p00, p10, p11, c, m); if (k < 3) tri(g, p00, p11, p01, c, m);
    }
    if (kind === 0) {   // white dots
      const dot = (c, e, t, m, n, rr) => { for (let j = 0; j < 5; j++) { const q0 = j / 5 * 6.283, q1 = (j + 1) / 5 * 6.283; const P = (q) => [c[0] + (t[0] * Math.cos(q) + m[0] * Math.sin(q)) * rr + n[0] * 0.003, c[1] + (t[1] * Math.cos(q) + m[1] * Math.sin(q)) * rr + n[1] * 0.003, c[2] + (t[2] * Math.cos(q) + m[2] * Math.sin(q)) * rr + n[2] * 0.003]; tri(g, [c[0] + n[0] * 0.004, c[1] + n[1] * 0.004, c[2] + n[2] * 0.004], P(q0), P(q1), [1.3, 1.25, 1.1], 0); } };
      for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + 0.3, ca = Math.cos(a), sa = Math.sin(a), e = [ca, 0, sa], t = [-sa, 0, ca], mm = (() => { const v = [e[0] * -0.024, 0.011, e[2] * -0.024], l = Math.hypot(...v); return v.map((x) => x / l); })(), n = (() => { const v = [e[0] * 0.011, 0.024, e[2] * 0.011], l = Math.hypot(...v); return v.map((x) => x / l); })();
        dot([ca * 0.046, 0.092, sa * 0.046], e, t, mm, n, 0.0095); }
      dot([0.004, 0.106, 0], [1, 0, 0], [1, 0, 0], [0, 0, 1], [0, 1, 0], 0.011);
    }
  }
  return finish(g);
}

// ---------------------------------------------------------------------------------------------------- layer
const U = {
  uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uGlow: { value: 0 }, uDay: { value: 1 }, uNight: { value: 0 },
  uPush: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 1, 0)) }, uPushN: { value: 0 },
};
function makeLayer(name, geo, cap, o) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, side: o.front ? THREE.FrontSide : THREE.DoubleSide, envMapIntensity: o.env ?? 0.55 });
  const band = [new THREE.Vector4(-2, -1, 40, 60), new THREE.Vector4(-2, -1, 40, 60), new THREE.Vector4(-2, -1, 40, 60), new THREE.Vector4(-2, -1, 40, 60)];
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime; sh.uniforms.uCam = U.uCam; sh.uniforms.uSun = U.uSun; sh.uniforms.uGlow = U.uGlow; sh.uniforms.uPush = U.uPush; sh.uniforms.uPushN = U.uPushN; sh.uniforms.uBand = { value: band }; sh.uniforms.uRefH = { value: o.refH }; sh.uniforms.uSwayK = { value: o.sway };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aA;\nattribute vec4 aB;\nattribute vec3 aC;\nattribute float aMask;\nattribute float aKind;\nattribute vec3 aCol;\nuniform float uTime;\nuniform vec3 uCam;\nuniform vec4 uBand[4];\nuniform float uRefH;\nuniform float uSwayK;\nuniform vec3 uSun;\nuniform float uGlow;\nuniform vec4 uPush[8];\nuniform int uPushN;\nvarying vec3 vTint;\nvarying vec3 vGlow;')
      .replace('#include <beginnormal_vertex>', 'float lcy = cos(aA.w), lsy = sin(aA.w);\n' + (o.upNormal
        ? 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);'
        : 'vec3 objectNormal = vec3(normal.x * lcy + normal.z * lsy, normal.y, -normal.x * lsy + normal.z * lcy);'))
      .replace('#include <begin_vertex>', `
        vec3 lp = position * vec3(aB.x, aB.y, aB.x);
        vec3 rp = vec3(lp.x * lcy + lp.z * lsy, lp.y, -lp.x * lsy + lp.z * lcy);
        float dd = length(aA.xyz + vec3(0.0, uRefH * 0.5, 0.0) - uCam);
        ${o.bands ? 'int ci = int(aB.w + 0.5);' : 'int ci = 0;'}
        vec4 bd = uBand[ci];
        float vis = smoothstep(bd.x, bd.y, dd) * (1.0 - smoothstep(bd.z, bd.w, dd));
        ${o.kinds ? 'if (abs(aKind - aB.w) > 0.5) vis = 0.0;' : ''}
        rp *= vis;
        float hh = clamp(position.y / uRefH, 0.0, 1.0);
        float ph = uTime * 1.9 + aA.x * 0.52 + aA.z * 0.41;
        float gw = (0.5 + 0.5 * sin(dot(aA.xz, vec2(0.052, 0.031)) - uTime * 0.8)) * (0.55 + 0.45 * sin(dot(aA.xz, vec2(-0.021, 0.047)) - uTime * 0.45 + 1.3));
        float gust = smoothstep(0.12, 0.7, gw) * uSwayK;
        float bend = hh * hh * aB.z * aB.y * uSwayK * (0.6 + 1.5 * gust);
        rp.x += (sin(ph) + 0.45 * sin(ph * 2.7 + 1.3)) * bend * 0.05;
        rp.z += cos(ph * 0.83 + 0.5) * bend * 0.032;
        rp.x += gust * hh * hh * 0.05 * aB.y;
        rp.z += gust * hh * hh * 0.02 * aB.y;
        ${o.push ? `for (int pi = 0; pi < 8; pi++) { if (pi >= uPushN) break; vec2 pd = aA.xz - uPush[pi].xy; float pl = length(pd) + 0.001; float pw = 1.0 - smoothstep(0.15, uPush[pi].z, pl); rp.xz += pd / pl * pw * hh * uRefH * aB.y * 1.1; rp.y *= 1.0 - 0.35 * pw * hh; }` : ''}
        vec3 transformed = aA.xyz + rp;
        vTint = mix(vec3(1.0), aC, aMask) * aCol * (1.0 + 0.24 * gust * hh);
        vec3 vdir = normalize(transformed - uCam);
        vGlow = vec3(1.0, 0.6, 0.2) * pow(max(0.0, dot(vdir, uSun)), 3.0) * uGlow * hh * hh * 0.8;`);
    sh.fragmentShader = '#undef DOUBLE_SIDED\n' + sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTint;\nvarying vec3 vGlow;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vTint;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vGlow;');
  };
  mat.customProgramCacheKey = () => 'lawn2_' + name;
  const g = new THREE.InstancedBufferGeometry();
  g.index = geo.index; for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
  const arr = new Float32Array(cap * STRIDE), ib = new THREE.InstancedInterleavedBuffer(arr, STRIDE, 1);
  ib.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('aA', new THREE.InterleavedBufferAttribute(ib, 4, 0));
  g.setAttribute('aB', new THREE.InterleavedBufferAttribute(ib, 4, 4));
  g.setAttribute('aC', new THREE.InterleavedBufferAttribute(ib, 3, 8));
  g.instanceCount = 0;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'lawnlife_' + name; mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = false;
  mesh.matrixAutoUpdate = false; mesh.userData.noCollide = true; mesh.userData.noShadow = true; mesh.raycast = () => {};
  mesh.visible = false;
  return { name, mesh, ib, arr, cap, geo: g, mat, count: 0, band };
}

function makeFx(name, geo, cap, type) {     // butterflies (flapping, wander over a point) and fireflies (additive glow points)
  const bfly = type === 'fly';
  const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, fog: bfly });
  if (!bfly) { mat.transparent = true; mat.blending = THREE.AdditiveBlending; mat.depthWrite = false; }
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime; sh.uniforms.uCam = U.uCam; sh.uniforms.uVis = bfly ? U.uDay : U.uNight;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aA;\nattribute vec4 aB;\nattribute vec3 aC;\nattribute vec3 aCol;\nuniform float uTime;\nuniform vec3 uCam;\nuniform float uVis;\nvarying vec3 vTint;\nvarying vec2 vP;\nvarying float vBl;')
      .replace('#include <begin_vertex>', `
        float t = uTime * aB.y + aA.w;
        float ba = t, bb = t * 0.77 + aA.w * 1.7;
        vec3 off = vec3(cos(ba) * aB.x, aB.w + 0.12 * sin(t * 1.9), sin(bb) * aB.x * 0.8);
        vec3 wc = aA.xyz + off;
        float dd = length(wc - uCam);
        float vis = uVis * (1.0 - smoothstep(${bfly ? '18.0, 36.0' : '16.0, 38.0'}, dd));
        vP = position.xy; vBl = 0.55 + 0.45 * sin(uTime * 2.6 + aA.w * 9.0);
        vTint = aC * aCol;
        ${bfly ? `
        vec3 vel = vec3(-sin(ba) * aB.x, 0.0, cos(bb) * 0.77 * aB.x * 0.8);
        float th = atan(vel.x, vel.z);
        float fl = uTime * 26.0 + aA.w * 5.0;
        vec3 lp = position * aB.z;
        lp.y += abs(lp.x) * sin(fl);
        lp.x *= 0.55 + 0.45 * cos(fl);
        vec3 rp = vec3(lp.x * cos(th) + lp.z * sin(th), lp.y, -lp.x * sin(th) + lp.z * cos(th)) * vis;
        vec3 transformed = wc + rp;` : `
        vec3 transformed = position;`}`)
      .replace('#include <project_vertex>', bfly ? '#include <project_vertex>' : 'vec4 mvPosition = viewMatrix * vec4(wc, 1.0); mvPosition.xy += position.xy * aB.z * vis; gl_Position = projectionMatrix * mvPosition;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTint;\nvarying vec2 vP;\nvarying float vBl;')
      .replace('#include <color_fragment>', bfly ? '#include <color_fragment>\ndiffuseColor.rgb *= vTint;' : 'float rr = length(vP) * 2.0; float ga = pow(max(0.0, 1.0 - rr), 2.0); diffuseColor.rgb = vTint * 2.2; diffuseColor.a = ga * vBl;');
  };
  mat.customProgramCacheKey = () => 'lawnfx_' + name;
  const g = new THREE.InstancedBufferGeometry();
  g.index = geo.index; for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
  const arr = new Float32Array(cap * STRIDE), ib = new THREE.InstancedInterleavedBuffer(arr, STRIDE, 1);
  ib.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('aA', new THREE.InterleavedBufferAttribute(ib, 4, 0)); g.setAttribute('aB', new THREE.InterleavedBufferAttribute(ib, 4, 4)); g.setAttribute('aC', new THREE.InterleavedBufferAttribute(ib, 3, 8));
  g.instanceCount = 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'lawnlife_' + name; mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = false; mesh.matrixAutoUpdate = false;
  mesh.userData.noCollide = true; mesh.userData.noShadow = true; mesh.raycast = () => {}; mesh.visible = false; if (!bfly) mesh.renderOrder = 5;
  return { name, mesh, ib, arr, cap, geo: g, mat, count: 0, band: [] };
}

export function startLawn(env) {
  const { scene, camera, renderer } = env;
  const params = new URLSearchParams(location.search);
  let qi = params.get('grass') === 'low' ? 1 : 0, Q = QUALITY[qi];
  const force = params.get('grass') === 'force';

  // ground colour: the average of the terrain's own grass texture, so the tufts blend in
  const ground = { r: 90 / 255, g: 119 / 255, b: 57 / 255, env: 0.55 };
  try {
    let tm = null;
    env.layers.terrain.traverse((o) => { if (!tm && o.isMesh && o.material && o.material.name === 'terrain_game_grass') tm = o.material; });
    if (tm) {
      ground.env = tm.envMapIntensity ?? 0.55;
      const im = tm.map && tm.map.image;
      if (im && im.width) {
        const cv = document.createElement('canvas'); cv.width = cv.height = 16; const cx = cv.getContext('2d'); cx.drawImage(im, 0, 0, 16, 16);
        const d = cx.getImageData(0, 0, 16, 16).data; let r = 0, g = 0, b = 0;
        for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
        const n = d.length / 4 * 255; ground.r = r / n; ground.g = g / n; ground.b = b / n;
      }
    }
  } catch (e) { /* defaults */ }
  const gc = new THREE.Color().setRGB(ground.r, ground.g, ground.b, THREE.SRGBColorSpace);
  const base = [gc.r, gc.g, gc.b];

  const root = new THREE.Group(); root.name = 'lawnlife'; root.userData.noCollide = true; root.matrixAutoUpdate = false;
  const L = {
    grass: makeLayer("grass", tuftGeometry(), 140000, { push: true, refH: 0.3, sway: 1, upNormal: true, bands: true, env: ground.env }),
    flower: makeLayer('blooms', bloomGeometry(), 6000, { push: true, refH: 0.4, sway: 1, upNormal: true, kinds: true, env: ground.env }),
    clover: makeLayer('clover', cloverGeometry(), 6000, { refH: 0.06, sway: 0, upNormal: true, env: ground.env }),
    shrub: makeLayer('bushes', shrubGeometry(), 1500, { refH: 1, sway: 0, upNormal: false, front: true, env: ground.env }),
    fly: makeFx('butterflies', butterflyGeometry(), 600, 'fly'),
    glow: makeFx('fireflies', glowGeometry(), 3000, 'glow'),
    mush: makeLayer('mushrooms', mushroomGeometry(), 1200, { refH: 0.12, sway: 0, upNormal: true, kinds: true, env: ground.env }),
  };
  for (const k in L) root.add(L[k].mesh);
  scene.add(root);

  // ------------------------------------------------------------------------------------------------ lawn mask (top-down render)
  const maskRT = new THREE.WebGLRenderTarget(RES, RES, { depthBuffer: true, samples: 0, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
  maskRT.texture.colorSpace = THREE.NoColorSpace;
  const maskCam = new THREE.OrthographicCamera(-SPAN / 2, SPAN / 2, SPAN / 2, -SPAN / 2, 1, 1600);
  const maskUni = { uFlag: { value: 1 }, uCamY: { value: 800 } };
  const maskMat = (flag) => new THREE.ShaderMaterial({
    uniforms: { uFlag: { value: flag }, uCamY: maskUni.uCamY }, side: THREE.DoubleSide, blending: THREE.NoBlending, transparent: false, depthTest: true, depthWrite: true, toneMapped: false, fog: false,
    vertexShader: 'uniform float uCamY;\nvarying float vY;\nvoid main(){\n#include <begin_vertex>\n#include <project_vertex>\nvY = uCamY + mvPosition.z;\n}',
    fragmentShader: 'uniform float uFlag;\nvarying float vY;\nvoid main(){\nfloat v = floor(clamp((vY + 50.0) * 100.0, 1.0, 65534.0) + 0.5);\nfloat hi = floor(v / 256.0);\nfloat lo = v - hi * 256.0;\ngl_FragColor = vec4(uFlag, hi / 255.0, lo / 255.0, 1.0);\n}',
  });
  const MG = maskMat(1), MO = maskMat(0);
  const cls = new WeakMap();
  const classify = (o) => {       // 0 other (paving, buildings ...), 1 grass, 2 left out (trees, moving things, glow)
    let c = cls.get(o); if (c !== undefined) return c;
    const m = Array.isArray(o.material) ? o.material[0] : o.material, mn = (m && m.name) || '', on = o.name || '';
    if (o.isInstancedMesh || o.isSkinnedMesh || o.isPoints || o.isLine || o.isSprite || !m) c = 2;
    else if (/^(foliage_|tree_trunk|bark_)/.test(mn) || /(^|_)(trees?|foliage|shrubs?|canopy)(_|$)/i.test(on)) c = 2;
    else if (mn === 'terrain_game_grass' || mn === 'grass_glade' || (/lawn/i.test(on) && !/turf|field/i.test(on))) c = 1;
    else if (m.isMeshBasicMaterial) c = 2;
    else if ((m.transparent || m.depthWrite === false) && !/floor|litter|mulch|ivy|path|road|paint|mark/i.test(on + mn)) c = 2;
    else c = 0;
    cls.set(o, c); return c;
  };
  const blocks = new Map();
  const readBuf = new Uint8Array(RES * RES * 4);
  function bakeBlock(bx, bz) {
    const t0 = performance.now();
    const x0 = bx * BLOCK - MARGIN, zS = (bz + 1) * BLOCK + MARGIN, cx = x0 + SPAN / 2, cz = zS - SPAN / 2;
    maskCam.position.set(cx, 800, cz); maskCam.up.set(0, 0, -1); maskCam.lookAt(cx, 0, cz); maskCam.updateProjectionMatrix(); maskCam.updateMatrixWorld(true);
    const undo = [];
    const walk = (o) => {
      if (!o.visible || o === root) return;
      if (o.isMesh || o.isPoints || o.isLine || o.isSprite) {
        const c = classify(o);
        if (c === 2) { o.visible = false; undo.push(o, null); }
        else if (o.isMesh) {
          const prev = o.material; undo.push(o, prev);
          o.material = Array.isArray(prev) ? prev.map(() => (c ? MG : MO)) : (c ? MG : MO);
        }
      }
      const ch = o.children; for (let i = 0; i < ch.length; i++) walk(ch[i]);
    };
    walk(scene);
    const sv = { rt: renderer.getRenderTarget(), ac: renderer.autoClear, sa: renderer.shadowMap.autoUpdate, sn: renderer.shadowMap.needsUpdate, bg: scene.background, fog: scene.fog, cc: renderer.getClearColor(new THREE.Color()), ca: renderer.getClearAlpha(), pr: renderer.getPixelRatio() };
    renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = false; scene.background = null; scene.fog = null;
    renderer.setRenderTarget(maskRT); renderer.setClearColor(0x000000, 1); renderer.autoClear = true; renderer.clear();
    renderer.render(scene, maskCam);
    renderer.readRenderTargetPixels(maskRT, 0, 0, RES, RES, readBuf);
    renderer.setRenderTarget(sv.rt); renderer.setClearColor(sv.cc, sv.ca); renderer.autoClear = sv.ac;
    renderer.shadowMap.autoUpdate = sv.sa; renderer.shadowMap.needsUpdate = sv.sn; scene.background = sv.bg; scene.fog = sv.fog;
    for (let i = 0; i < undo.length; i += 2) { const o = undo[i], m = undo[i + 1]; if (m === null) o.visible = true; else o.material = m; }
    const mask = new Uint8Array(RES * RES), hts = new Uint16Array(HRES * HRES);
    for (let i = 0, n = RES * RES; i < n; i++) mask[i] = readBuf[4 * i] > 127 ? 1 : 0;
    for (let r = 0; r < HRES; r++) for (let c = 0; c < HRES; c++) {
      for (let k = 0; k < 4; k++) {
        const i = (2 * r + (k >> 1)) * RES + 2 * c + (k & 1);
        if (mask[i]) { hts[r * HRES + c] = readBuf[4 * i + 1] * 256 + readBuf[4 * i + 2]; break; }
      }
    }
    const b = { x0, zS, mask, hts, ms: performance.now() - t0 };
    blocks.set(bx + ',' + bz, b); return b;
  }
  const blockOf = (x, z) => blocks.get(Math.floor(x / BLOCK) + ',' + Math.floor(z / BLOCK));
  const maskIdx = (b, x, z) => { const c = Math.floor((x - b.x0) / PX), r = Math.floor((b.zS - z) / PX); return (c < 0 || r < 0 || c >= RES || r >= RES) ? -1 : r * RES + c; };
  const isGrassPx = (b, x, z) => { const i = maskIdx(b, x, z); return i >= 0 && b.mask[i] === 1; };
  const lawnAt = (b, x, z, e) => isGrassPx(b, x, z) && isGrassPx(b, x + e, z) && isGrassPx(b, x - e, z) && isGrassPx(b, x, z + e) && isGrassPx(b, x, z - e);
  function heightAt(b, x, z) {
    const c = Math.floor(x - b.x0), r = Math.floor(b.zS - z);
    for (let d = 0; d < 2; d++) for (let dr = -d; dr <= d; dr++) for (let dc = -d; dc <= d; dc++) {
      const rr = r + dr, cc = c + dc; if (rr < 0 || cc < 0 || rr >= HRES || cc >= HRES) continue;
      const v = b.hts[rr * HRES + cc]; if (v) return v / 100 - 50;
    }
    return NaN;
  }
  function edgeDist(b, x, z) {
    for (const r of [0.9, 1.7, 2.6]) for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; if (!isGrassPx(b, x + Math.cos(a) * r, z + Math.sin(a) * r)) return r; }
    return 9;
  }
  const park = (x, z) => {
    for (let p = 0; p < PARKS.length; p++) {
      const P = PARKS[p]; if (x < P.bb[0] || x > P.bb[2] || z < P.bb[1] || z > P.bb[3]) continue;
      const poly = P.poly; let inside = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1];
        if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside;
      }
      if (inside) return true;
    }
    return false;
  };
  PARKS.forEach((P) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const [x, z] of P.poly) { a = Math.min(a, x); b = Math.min(b, z); c = Math.max(c, x); d = Math.max(d, z); } P.bb = [a, b, c, d]; });


  // ------------------------------------------------------------------------------------------------ tile generation
  const TG = 16, trunkGrid = new Map();
  for (let i = 0; i < TRUNKS.length; i += 2) { const k = Math.floor(TRUNKS[i] / TG) + ',' + Math.floor(TRUNKS[i + 1] / TG); (trunkGrid.get(k) || trunkGrid.set(k, []).get(k)).push(TRUNKS[i], TRUNKS[i + 1]); }
  const nearTrunk = (x, z, r) => {
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const a = trunkGrid.get((Math.floor(x / TG) + dx) + ',' + (Math.floor(z / TG) + dz)); if (!a) continue;
      for (let i = 0; i < a.length; i += 2) if (Math.hypot(a[i] - x, a[i + 1] - z) < r) return true;
    }
    return false;
  };
  const KB = 1.0;                                                  // overall brightness of the blades against the ground texture
  const YG = [1.15, 1.04, 0.68], BG = [0.82, 1.0, 1.1], STRAW = [1.15, 0.95, 0.45];
  const grassTint = (c, x, z, rv, pk, mixStraw = 0) => {            // per-tuft hue: yellow-green to blue-green in soft patches
    const t = sstep(0.3, 0.72, vnoise(x * 0.07 + 3, z * 0.07 + 8)), v = (0.86 + rv * 0.3) * KB * (pk ? 1.02 : 1);
    let r = YG[0] + (BG[0] - YG[0]) * t, g = YG[1] + (BG[1] - YG[1]) * t, b = YG[2] + (BG[2] - YG[2]) * t;
    if (pk) { r *= 0.93; g *= 1.04; b *= 0.95; }
    if (mixStraw) { r += (STRAW[0] - r) * mixStraw; g += (STRAW[1] - g) * mixStraw; b += (STRAW[2] - b) * mixStraw; }
    return c.setRGB(base[0] * r * v, base[1] * g * v, base[2] * b * v);
  };
  const SHRUB = [0x3f7a2e, 0x4f8a34, 0x2e6a35, 0x6a8f3a, 0x3a6b4a, 0x5c8a2c].map(lin);
  const CAPS = [0xd2b48c, 0x8b5a3c, 0xe8dcc0, 0xc77a3a, 0xa9744a].map(lin);
  const BLOOM = { white: lin(0xfbfaf4), yellow: lin(0xffd21a), purple: lin(0x9a5ad8), puff: lin(0xffffff), straw: lin(0xd9c47a), orange: lin(0xff8a0a) };
  const BFLY = [lin(0xffffff), lin(0xffd830), lin(0xff7a1a), lin(0x6aa0ff)], FFLY = lin(0xd8ff50);
  const S = { fly: new Float32Array(40 * STRIDE), glow: new Float32Array(30 * STRIDE), g: new Float32Array(1700 * STRIDE), tallG: new Float32Array(60 * STRIDE), flower: new Float32Array(800 * STRIDE), clover: new Float32Array(340 * STRIDE), shrub: new Float32Array(40 * STRIDE), mush: new Float32Array(100 * STRIDE) };
  const put = (buf, n, x, y, z, yaw, sx, sy, sway, w4, c) => {
    const o = n * STRIDE; buf[o] = x; buf[o + 1] = y; buf[o + 2] = z; buf[o + 3] = yaw; buf[o + 4] = sx; buf[o + 5] = sy; buf[o + 6] = sway; buf[o + 7] = w4; buf[o + 8] = c.r; buf[o + 9] = c.g; buf[o + 10] = c.b;
  };
  const tmpC = new THREE.Color();
  const slopeOk = (b, x, z, h) => { const h2 = heightAt(b, x + 1.5, z), h3 = heightAt(b, x, z + 1.5); return !(Math.abs(h2 - h) > 1.5 || Math.abs(h3 - h) > 1.5); };

  function genGrass(tx, tz, c) {
    const b = blockOf(tx * TS + TS / 2, tz * TS + TS / 2); if (!b) return null;
    const X0 = tx * TS, Z0 = tz * TS, r = rng(hash2(tx, tz, 10 + c)), cs = Q.cells[c], n = Math.ceil(TS / cs), sc = Q.sc[c], hsc = Q.hs[c], buf = S.g, cap = buf.length / STRIDE - 1;
    let k = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n && k < cap; j++) {
      const x = X0 + (i + r()) * cs, z = Z0 + (j + r()) * cs, r1 = r(), r2 = r(), r3 = r(), r4 = r();
      if (x >= X0 + TS || z >= Z0 + TS || !lawnAt(b, x, z, 0.25)) continue;
      const nz = vnoise(x * 0.7 + 2, z * 0.7) * 0.4 + vnoise(x * 0.23 + 5, z * 0.23) * 0.35 + vnoise(x * 0.07, z * 0.07 + 9) * 0.25, pk = park(x, z);
      const keep = pk ? 0.62 + 0.38 * sstep(0.2, 0.5, nz) : 0.22 + 0.78 * sstep(0.34, 0.6, nz);
      if (r1 > keep) continue;
      const h = heightAt(b, x, z); if (h !== h) continue;
      const hs = (0.3 + r2 * r2 * 1.1 + r3 * 0.35 + nz * 0.6) * hsc * (pk ? 0.95 : 1);
      put(buf, k++, x, h - 0.02, z, r4 * 6.283, sc * (0.65 + r4 * 0.8 + (hs > 1.1 ? 0.25 : 0)), hs, 0.5 + r3 * 1.0, c, grassTint(tmpC, x, z, r3, pk));
    }
    return { grass: buf.slice(0, k * STRIDE) };
  }
  function genTall(tx, tz) {        // taller meadow clumps with seed stalks, at lawn edges and by trees (ordinary lawns only)
    const b = blockOf(tx * TS + TS / 2, tz * TS + TS / 2); if (!b) return null;
    const X0 = tx * TS, Z0 = tz * TS, r = rng(hash2(tx, tz, 40)), gb = S.tallG, fb = S.flower; let gk = 0, fk = 0;
    if (park(X0 + TS / 2, Z0 + TS / 2)) return { grass: gb.slice(0, 0), flower: fb.slice(0, 0) };
    for (let i = 0; i < 6; i++) {
      const x = X0 + r() * TS, z = Z0 + r() * TS, pr = r(), m = 2 + Math.floor(r() * 3), ra = r();
      if (!lawnAt(b, x, z, 0.5) || park(x, z)) continue;
      const tr = nearTrunk(x, z, 1.8), ed = tr ? 9 : edgeDist(b, x, z), p = tr ? 0.7 : ed < 2.4 ? 0.3 : 0.012;
      if (pr > p * Q.patches) continue;
      const h = heightAt(b, x, z); if (h !== h || !slopeOk(b, x, z, h)) continue;
      for (let q = 0; q < m && gk < 55; q++) {
        const a = r() * 6.283, d = r() * 0.4, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, rv = r();
        if (!lawnAt(b, px, pz, 0.2)) continue;
        put(gb, gk++, px, h - 0.02, pz, r() * 6.283, 1.3 + rv * 0.5, 1.6 + r() * 0.8, 1.0, 3, grassTint(tmpC, px, pz, rv, false, 0.35 + r() * 0.3));
        if (q < 2 && fk < 790) put(fb, fk++, px + 0.05, h - 0.01, pz, r() * 6.283, 0.9 + r() * 0.4, 0.9 + r() * 0.4, 1, 4, BLOOM.straw);
      }
    }
    return { grass: gb.slice(0, gk * STRIDE), flower: fb.slice(0, fk * STRIDE) };
  }
  function genDeco(tx, tz) {
    const b = blockOf(tx * TS + TS / 2, tz * TS + TS / 2); if (!b) return null;
    const X0 = tx * TS, Z0 = tz * TS, r = rng(hash2(tx, tz, 99)), parkTile = park(X0 + TS / 2, Z0 + TS / 2);
    const fb = S.flower, cb = S.clover, sb = S.shrub, mb = S.mush; let fk = 0, ck = 0, sk = 0, mk = 0, yk = 0, gk = 0;
    // -- small natural clusters of blooms
    for (let p = 0; p < 3; p++) {
      const pr = r(), cx = X0 + r() * TS, cz = Z0 + r() * TS, rad = 0.6 + r() * 1.4, cnt = 8 + Math.floor(r() * 20), k1 = r(), k2 = r();
      if (pr > (parkTile ? 0.025 : 0.42) * Q.patches || !lawnAt(b, cx, cz, 0.5)) continue;
      const primary = parkTile ? 0 : k1 < 0.26 ? 0 : k1 < 0.44 ? 1 : k1 < 0.6 ? 2 : k1 < 0.74 ? 3 : 5, second = parkTile ? 0 : [0, 1, 2, 3, 5][Math.floor(k2 * 5)];
      for (let i = 0; i < cnt && fk < 780; i++) {
        const a = r() * 6.283, d = Math.sqrt(r()) * rad, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d, rr = r(), rs = r();
        if (park(x, z) !== parkTile || !lawnAt(b, x, z, 0.2)) continue;
        const h = heightAt(b, x, z); if (h !== h) continue;
        const kind = rr < 0.72 ? primary : second, col = (kind === 0 ? BLOOM.white : kind === 1 ? BLOOM.yellow : kind === 2 ? BLOOM.purple : kind === 5 ? BLOOM.orange : BLOOM.puff);
        tmpC.copy(col).multiplyScalar(0.86 + rs * 0.26); tmpC.r *= 0.94 + rr * 0.12; tmpC.b *= 0.94 + (1 - rr) * 0.12;
        put(fb, fk++, x, h - 0.01, z, rs * 6.283, 2.0 + rs * 0.8, 1.4 + rr * 0.6, 1, kind, tmpC);
      }
      if (!parkTile && S.fly) { const nb = r() < 0.75 ? 1 + (r() < 0.4 ? 1 : 0) : 0; for (let q = 0; q < nb && yk < 36; q++) { const hc = heightAt(b, cx, cz); if (hc !== hc) break; put(S.fly, yk++, cx, hc, cz, r() * 60, 0.7 + r() * 1.0, 0.55 + r() * 0.5, 0.9 + r() * 0.5, 0.35 + r() * 0.55, BFLY[Math.floor(r() * 4)]); } }
    }
    if (parkTile && r() < 0.7) { const nf = 2 + Math.floor(r() * 3); for (let q = 0; q < nf && gk < 28; q++) { const x = X0 + r() * TS, z = Z0 + r() * TS, ra = r(); if (!lawnAt(b, x, z, 0.3)) continue; const hf = heightAt(b, x, z); if (hf !== hf) continue; put(S.glow, gk++, x, hf, z, r() * 60, 0.5 + ra * 1.4, 0.5 + r() * 0.6, 0.07 + r() * 0.03, 0.5 + r() * 1.1, FFLY); } }
    if (!parkTile) {
      // -- clover patches (leaves, with a few purple heads)
      if (r() < 0.22 * Q.patches) {
        const cx = X0 + r() * TS, cz = Z0 + r() * TS, rad = 0.8 + r() * 1.1, cnt = 14 + Math.floor(r() * 24);
        if (lawnAt(b, cx, cz, 0.5)) for (let i = 0; i < cnt && ck < 190; i++) {
          const a = r() * 6.283, d = Math.sqrt(r()) * rad, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d, rr = r();
          if (!lawnAt(b, x, z, 0.2)) continue;
          const h = heightAt(b, x, z); if (h !== h) continue;
          tmpC.setRGB(base[0] * 0.7, base[1] * 1.25, base[2] * 0.6).multiplyScalar(0.85 + rr * 0.35);
          put(cb, ck++, x, h - 0.01, z, rr * 6.283, 1.0 + rr * 0.9, 1, 0, 0, tmpC);
          if (rr > 0.86 && fk < 790) put(fb, fk++, x, h - 0.01, z, rr * 40, 1.0, 0.8, 1, 2, BLOOM.purple);
        }
      }
      // -- small clover and leaf cover at the foot of the grass along paths
      for (let i = 0; i < 8 && ck < 330; i++) {
        const x = X0 + r() * TS, z = Z0 + r() * TS, pr = r(), rr = r();
        if (pr > 0.5 || !lawnAt(b, x, z, 0.3) || edgeDist(b, x, z) > 1.5) continue;
        const h = heightAt(b, x, z); if (h !== h) continue;
        tmpC.setRGB(base[0] * 0.7, base[1] * 1.2, base[2] * 0.6).multiplyScalar(0.8 + rr * 0.35);
        put(cb, ck++, x, h - 0.01, z, rr * 6.283, 1.2 + rr, 1, 0, 0, tmpC);
      }
      // -- leafy low bushes along the lawn's edges, in loose groups; never out in the open
      for (let i = 0; i < 5; i++) {
        const x = X0 + r() * TS, z = Z0 + r() * TS, pr = r(), m = 1 + Math.floor(r() * 2.6), sA = r();
        if (!lawnAt(b, x, z, 0.7)) continue;
        if (vnoise(x * 0.04 + 11, z * 0.04) < 0.5 || pr > 0.35 * Q.patches || edgeDist(b, x, z) >= 2.7) continue;
        const h = heightAt(b, x, z); if (h !== h || !slopeOk(b, x, z, h)) continue;
        for (let q = 0; q < m && sk < 36; q++) {
          const a = r() * 6.283, d = q ? 0.5 + r() * 0.6 : 0, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, rv = r(), s = 0.8 + rv * 0.7;
          if (!lawnAt(b, px, pz, 0.6)) continue;
          put(sb, sk++, px, h - 0.03, pz, r() * 6.283, s, s * (0.8 + sA * 0.4), 0, 0, SHRUB[Math.floor(rv * 6 + sA) % SHRUB.length]);
        }
      }
      // -- storybook mushrooms by the trunks (rare)
      const tr = trunkGrid.get(Math.floor((X0 + TS / 2) / TG) + ',' + Math.floor((Z0 + TS / 2) / TG));
      if (tr) for (let i = 0; i < tr.length; i += 2) {
        const tx0 = tr[i], tz0 = tr[i + 1]; if (tx0 < X0 || tx0 >= X0 + TS || tz0 < Z0 || tz0 >= Z0 + TS) continue;
        const hh = hash2(Math.round(tx0 * 10), Math.round(tz0 * 10), 5) / 4294967296;
        if (hh > 0.2 * Q.patches || park(tx0, tz0)) continue;
        const rm = rng(hash2(Math.round(tx0 * 10), Math.round(tz0 * 10), 6)), cnt = 3 + Math.floor(rm() * 5), red = rm() < 0.55, cap = CAPS[Math.floor(rm() * CAPS.length)];
        for (let m = 0; m < cnt && mk < 95; m++) {
          const a = rm() * 6.283, d = 0.45 + rm() * 1.1, x = tx0 + Math.cos(a) * d, z = tz0 + Math.sin(a) * d, s = 2.3 + rm() * 1.0;
          if (!lawnAt(b, x, z, 0.12)) continue;
          const h = heightAt(b, x, z); if (h !== h) continue;
          put(mb, mk++, x, h - 0.005, z, rm() * 6.283, s, s * (0.9 + rm() * 0.4), 0, red ? 0 : 1, cap);
        }
      }
    }
    return { flower: fb.slice(0, fk * STRIDE), clover: cb.slice(0, ck * STRIDE), shrub: sb.slice(0, sk * STRIDE), mush: mb.slice(0, mk * STRIDE), fly: S.fly.slice(0, yk * STRIDE), glow: S.glow.slice(0, gk * STRIDE) };
  }
  const gen = (tx, tz, kind) => kind === 'deco' ? genDeco(tx, tz) : kind === 'tall' ? genTall(tx, tz) : genGrass(tx, tz, +kind[1]);

  // ------------------------------------------------------------------------------------------------ tile manager
  const tiles = new Map();       // 'tx,tz,kind' -> { out, used }
  const KINDS = ['g0', 'g1', 'g2', 'tall', 'deco'];
  let lastEval = new THREE.Vector3(1e9, 0, 1e9), desired = [], queue = [], dirty = false, active = false, started = performance.now(), lastNow = 0, lastAsm = 0;
  const decoEnd = () => Q.bands[2][3] + 14;
  const reach = (kind) => (kind === 'deco' ? decoEnd() : Q.bands[kind === 'tall' ? 3 : +kind[1]][3]) + TS * 0.75;
  function applyBands() {
    for (let i = 0; i < 4; i++) L.grass.band[i].set(...Q.bands[i]);
    const f = Q.bands[2];
    L.flower.band[0].set(-2, -1, f[2] * 0.9, f[3] * 0.95); L.clover.band[0].set(-2, -1, f[2] * 0.55, f[3] * 0.65);
    L.shrub.band[0].set(-2, -1, f[3] * 0.8, f[3] + 14); L.mush.band[0].set(-2, -1, f[2] * 0.7, f[3] * 0.85);
  }
  applyBands();
  function evaluate(cx, cz) {
    lastEval.set(cx, 0, cz); desired = [];
    const R = Q.rMax + TS, t0x = Math.floor((cx - R) / TS), t1x = Math.floor((cx + R) / TS), t0z = Math.floor((cz - R) / TS), t1z = Math.floor((cz + R) / TS);
    for (let tx = t0x; tx <= t1x; tx++) for (let tz = t0z; tz <= t1z; tz++) {
      const d = Math.hypot((tx + 0.5) * TS - cx, (tz + 0.5) * TS - cz);
      for (const kd of KINDS) if (d < reach(kd)) desired.push({ tx, tz, kd, d, key: tx + ',' + tz + ',' + kd });
    }
    desired.sort((a, b) => a.d - b.d);
    queue = desired.filter((t) => !tiles.has(t.key));
    dirty = true;
  }
  const DST = { g0: ['grass'], g1: ['grass'], g2: ['grass'], tall: ['grass', 'flower'], deco: ['flower', 'clover', 'shrub', 'mush', 'fly', 'glow'] };
  function assemble() {
    const cnt = { grass: 0, flower: 0, clover: 0, shrub: 0, mush: 0, fly: 0, glow: 0 }, now = performance.now();
    for (const t of desired) {
      const rec = tiles.get(t.key); if (!rec) continue; rec.used = now;
      for (const k of DST[t.kd]) { const src = rec.out[k]; if (!src || !src.length) continue; const l = L[k], n = src.length / STRIDE; if (cnt[k] + n > l.cap) continue; l.arr.set(src, cnt[k] * STRIDE); cnt[k] += n; }
    }
    for (const k in cnt) { const l = L[k]; l.count = cnt[k]; l.geo.instanceCount = cnt[k]; l.ib.clearUpdateRanges(); l.ib.addUpdateRange(0, cnt[k] * STRIDE); l.ib.needsUpdate = true; l.mesh.visible = active && cnt[k] > 0; }
    if (tiles.size > 4000) { const list = [...tiles.entries()].sort((a, b) => a[1].used - b[1].used); for (let i = 0; i < 1500; i++) tiles.delete(list[i][0]); }
    dirty = false;
  }
  function setActive(on) { if (active === on) return; active = on; for (const k in L) L[k].mesh.visible = on && L[k].count > 0; if (on) dirty = true; }
  const sun = scene.children.find((o) => o.isDirectionalLight && o.castShadow) || null;
  let lifeGrp = null, pushT = 0; const others = [];
  const pv = new THREE.Vector3(), pcap = U.uPush.value;
  function gatherPush(now) {
    if (now - pushT > 100) {
      pushT = now; others.length = 0;
      if (!lifeGrp) lifeGrp = scene.getObjectByName('life');
      if (lifeGrp && lifeGrp.visible) lifeGrp.traverse((o) => {
        if (!o.isInstancedMesh || !o.visible || !o.count) return;
        const a = o.instanceMatrix.array, n = Math.min(o.count, 600);
        for (let i = 0; i < n && others.length < 40; i++) { const x = a[i * 16 + 12], z = a[i * 16 + 14]; if (Math.abs(x - camera.position.x) < 14 && Math.abs(z - camera.position.z) < 14) others.push(x, z); }
      });
    }
    let n = 0; const pl = scene.getObjectByName('player');
    if (pl && pl.visible) { pl.getWorldPosition(pv); pcap[n++].set(pv.x, pv.z, 1.2, 0); }
    for (let i = 0; i < others.length && n < 8; i += 2) {
      let dup = false; for (let j = 0; j < n; j++) if (Math.abs(pcap[j].x - others[i]) < 0.7 && Math.abs(pcap[j].y - others[i + 1]) < 0.7) { dup = true; break; }
      if (!dup) pcap[n++].set(others[i], others[i + 1], 0.9, 0);
    }
    U.uPushN.value = n;
  }
  const frames = []; let lowSince = 0;
  const api = {
    info: () => ({ level: qi, active, tiles: tiles.size, blocks: [...blocks.entries()].map(([k, b]) => k + ':' + Math.round(b.ms) + 'ms'), counts: Object.fromEntries(Object.entries(L).map(([k, l]) => [k, l.count])) }),
    setLevel(i) {   // 0 high, 1 low, 2 off
      if (i >= 2) { qi = 2; setActive(false); root.visible = false; return; }
      qi = i; Q = QUALITY[i]; root.visible = true; tiles.clear(); lastEval.set(1e9, 0, 1e9); queue = []; desired = []; applyBands();
    },
    genTile: gen, tiles, trunks: TRUNKS, park, blocks, bakeBlock, maskInfo: (x, z) => { const b = blockOf(x, z); return b ? { grass: isGrassPx(b, x, z), h: heightAt(b, x, z) } : null; },
    mask: (bx, bz) => blocks.get(bx + ',' + bz) || null, RES, BLOCK, PX, MARGIN, TS, L, root,
    update(dt, now) {
      if (qi >= 2) return;
      U.uTime.value = now * 0.001; U.uCam.value.copy(camera.position);
      if (sun) { U.uSun.value.copy(sun.position).normalize(); const I = sun.intensity; U.uGlow.value = (1 - sstep(2.2, 3.0, I)) * sstep(0.8, 1.6, I) * Math.max(0, Math.min(1, U.uSun.value.y * 6 + 0.2)); U.uDay.value = sstep(1.2, 2.0, I); U.uNight.value = 1 - sstep(0.5, 1.4, I); }
      gatherPush(now);
      const cx = camera.position.x, cz = camera.position.z;
      const bx = Math.floor(cx / BLOCK), bz = Math.floor(cz / BLOCK);
      let b = blocks.get(bx + ',' + bz);
      if (!b && camera.position.y < 260) { b = bakeBlock(bx, bz); }
      if (!b) { setActive(false); return; }
      const h = heightAt(b, cx, cz), camH = camera.position.y - (h === h ? h : camera.position.y - 2);
      // neighbouring blocks when we are near an edge (one bake per frame, never while flying high)
      if (camH < 90) {
        const fx = cx - bx * BLOCK, fz = cz - bz * BLOCK, ex = fx < Q.rMax ? -1 : fx > BLOCK - Q.rMax ? 1 : 0, ez = fz < Q.rMax ? -1 : fz > BLOCK - Q.rMax ? 1 : 0;
        for (const [dx, dz] of [[ex, 0], [0, ez], [ex, ez]]) if ((dx || dz) && !blocks.has((bx + dx) + ',' + (bz + dz))) { bakeBlock(bx + dx, bz + dz); break; }
      }
      const on = camH < Math.min(90, Q.bands[2][3] + 31);
      setActive(on);
      if (!on) return;
      if (Math.hypot(cx - lastEval.x, cz - lastEval.z) > 2) evaluate(cx, cz);
      let spent = 0; const t0 = performance.now();
      while (queue.length && spent < 2.5) {
        const t = queue.shift();
        if (!tiles.has(t.key)) { const out = gen(t.tx, t.tz, t.kd); if (out) { tiles.set(t.key, { out, used: now }); dirty = true; } }
        spent = performance.now() - t0;
      }
      if (dirty && now - lastAsm > 120) { assemble(); lastAsm = now; }
      // automatic quality: if the frame rate stays very low while the lawn is on, step down (never up)
      if (!force && lastNow && !document.hidden && now - started > 20000) {
        const ft = now - lastNow;
        if (ft < 250) { frames.push(ft); if (frames.length > 180) frames.shift(); }
        if (frames.length >= 120) {
          const avg = frames.reduce((a, c) => a + c, 0) / frames.length;
          if (avg > 52 && now - lowSince > 6000) { lowSince = now; frames.length = 0; api.setLevel(qi + 1); console.log('[lawnlife] low frame rate: level', qi); }
        }
      }
      lastNow = now;
    },
  };
  // compile the programs ahead of time (parallel), so the first visit of a lawn does not hitch
  try { for (const k in L) { L[k].mesh.visible = true; } renderer.compileAsync(root, camera, scene).catch(() => {}).then(() => { for (const k in L) L[k].mesh.visible = false; }); } catch (e) { for (const k in L) L[k].mesh.visible = false; }
  window.__LAWN__ = api;
  return api;
}
