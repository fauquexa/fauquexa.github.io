// James K. Moffitt Undergraduate Library, UC Berkeley (John Carl Warnecke, opened 1970; floors 4-5 renovated by Gensler 2016,
// floors 1-3 by BNIM 2024-26). Hand-built landmark (opus pass 1; sources and reasoning in opus/NOTES.md and opus/refs/INDEX.md).
// * Five floors on the slope west of Memorial Glade: floor 3 is at grade on the east (main entrance, "JAMES K. MOFFITT
//   UNDERGRADUATE LIBRARY" over three pairs of bronze doors) and the south (the Free Speech Movement Cafe); floor 2 at grade on
//   the north service yard; floors 1-2 open to the sunken west side.
// * Brutalist grey concrete: every upper floor is ringed by a cantilevered balcony - a thick precast band on tapered brackets,
//   a precast rail beam on short posts - with ribbon glazing set 2.6 m back; a deep roof slab with a heavy fascia on tapered
//   beams; four solid board-formed stair towers at the corners, rising past the fascia.
// * West: a skylit lean-to and the cafe terrace over the lower floors; north: the loading-dock canopy; roof: white membrane,
//   paver walkways, the screened plant well.
// Local frame: u east-north-east along the north wall, v south-south-east along the west wall, y absolute; origin = OSM NW corner.
import * as THREE from 'three';
import { envGradient, envNight, rng } from '../doe/tex.js?v=2';
import { concreteTex, ribbonTex, doorTex, cafeDoorTex, letterTex, cafeSignTex, roofTex, skylightTex, corrugTex, boardTex, railTex } from './tex.js?v=1';
import { splitTrees } from '../trees/model.js';

// ------------------------------------------------------------------ frame and plan
const ROT = Math.asin(0.2737);
const A0 = [-302.56, -68.75];
const EU = [Math.cos(ROT), -Math.sin(ROT)], EV = [Math.sin(ROT), Math.cos(ROT)];
const toWorld = (u, v) => [A0[0] + u * EU[0] + v * EV[0], A0[1] + u * EU[1] + v * EV[1]];
const OSM = [0, 61.0, 0, 47.4];                                  // the OSM outline (way 24025027): the building at its lowest floors
const U0 = 8.5, U1 = 60.8, V0 = 0, V1 = 40.6;                   // the upper block's eave / balcony line (Google z21 aerial)
const GL = 2.6, BT = 0.35;                                      // glass line set back from the band face; band thickness
const F = [0, 23.4, 27.7, 32.0, 36.4, 40.8];                    // floor levels 1..5 (floor 3 = east/south grade ~32)
const ES = 45.2, FT = 46.6, DECK = 46.1, TT = 48.2;             // eave soffit, fascia top, roof deck, tower tops
const TOWERS = [[12.5, 24.2, -2.6, 6.8], [45.2, 56.6, -2.3, 7.3], [12.8, 24.6, 33.6, 43.0], [45.2, 57.2, 33.6, 43.3]];   // u0 u1 v0 v1
const POD = [0, U0, 14.4, OSM[3]], SKY_V = 30.0;               // the west podium: skylight v 13.5..30, cafe terrace v 30..47.4
const SHED = [18.4, 43.8, -7.9, -2.9];                          // loading-dock canopy on the north
const ENT = [20.9, 31.1];                                       // east face, s range of the main entrance screen (v 9.5..19.7)
const CAFE = [17.0, 24.0];                                      // south face, s range of the cafe doors (u 25.5..32.5)
const FACES = [
  { id: 'N', a: [U1, V0], d: [-1, 0], n: [0, -1], L: U1 - U0, np: 8 },
  { id: 'W', a: [U0, V0], d: [0, 1], n: [-1, 0], L: V1 - V0, np: 6 },
  { id: 'S', a: [U0, V1], d: [1, 0], n: [0, 1], L: U1 - U0, np: 8 },
  { id: 'E', a: [U1, V1], d: [0, -1], n: [1, 0], L: V1 - V0, np: 6 },
];
const fp = (f, s, t) => [f.a[0] + f.d[0] * s + f.n[0] * t, f.a[1] + f.d[1] * s + f.n[1] * t];

// ------------------------------------------------------------------ footprint / carving
const W_ = (p) => p.map(([u, v]) => toWorld(u, v));
const rect = ([u0, u1, v0, v1]) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
export const footprint = W_(rect([-1.5, 62.5, -3.4, 49.0]));
export const carveLayers = ['zone', 'props'];
export const carveAboveY = 23.0;
export const carveRegions = [
  { poly: W_(rect([16.5, 46.0, -9.5, -3.0])), aboveY: 27.0, layers: ['zone', 'props'] },   // the loading dock
  { poly: W_(rect([-0.5, U0 + 2.0, 13.0, 48.5])), aboveY: 23.0, layers: ['site'] },        // under the west podium
];

// ------------------------------------------------------------------ trees: hide the old trees that clip the building
const inPoly = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const segDist = (p, x, z) => { let m = 1e9; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); m = Math.min(m, Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz)); } return m; };
const SOLID_L = [[U0, U1, V0, V1], ...TOWERS, POD, SHED];
export const SOLIDS = SOLID_L.map((r) => W_(rect(r)));
function clipping(treesRoot) {
  const all = W_(rect([-2, 63, -9, 49])), xs = all.map((p) => p[0]), zs = all.map((p) => p[1]);
  const { trees } = splitTrees(treesRoot, [Math.min(...xs) - 20, Math.max(...xs) + 20, Math.min(...zs) - 20, Math.max(...zs) + 20]), bad = [];
  for (const t of trees) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const { mesh, id } of t.parts) { const s = mesh.comps.get(id); x0 = Math.min(x0, s.mn[0]); x1 = Math.max(x1, s.mx[0]); z0 = Math.min(z0, s.mn[2]); z1 = Math.max(z1, s.mx[2]); }
    if (!isFinite(x0)) continue;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, r = Math.max(x1 - x0, z1 - z0) / 2 * 0.92;
    let hit = false;
    for (const p of SOLIDS) hit = hit || inPoly(p, t.x, t.z) || inPoly(p, cx, cz) || segDist(p, t.x, t.z) < 1.5 || segDist(p, cx, cz) < r * 0.85;
    if (hit) bad.push(t);
  }
  return { bad, n: trees.length };
}
export function clearTrees(treesRoot) {
  const { bad, n } = clipping(treesRoot), dead = new Map();
  for (const t of bad) for (const { mesh, id } of t.parts) { let s = dead.get(mesh); if (!s) dead.set(mesh, s = new Set()); s.add(id); }
  for (const [e, ids] of dead) {
    const keep = []; let changed = false;
    for (let t = 0; t < e.idx.length; t += 3) { if (ids.has(e.comp[t / 3])) { changed = true; continue; } keep.push(e.idx[t], e.idx[t + 1], e.idx[t + 2]); }
    if (changed) { e.m.geometry.setIndex(keep); if (e.m.geometry.boundsTree) e.m.geometry.boundsTree = undefined; }
  }
  const after = clipping(treesRoot).bad.length;
  window.__moffittTrees = { examined: n, clippingBefore: bad.length, clippingAfter: after, killed: bad.map((t) => [+t.x.toFixed(1), +t.z.toFixed(1)]) };
  return bad.length;
}

// ------------------------------------------------------------------ build
export async function build(THREE_, ctx) {
  const t0 = performance.now();
  const T = ctx.time || 'day', NIGHT = T === 'night', DUSK = T === 'dusk';
  const root = new THREE.Group(); root.name = 'moffitt';
  const bldg = new THREE.Group(); bldg.position.set(A0[0], 0, A0[1]); bldg.rotation.y = ROT; root.add(bldg);
  const R = rng(1970);
  const gAt = (u, v) => { const [x, z] = toWorld(u, v); return ctx.sampleGround(x, z); };

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const LIFT = NIGHT ? 0 : DUSK ? 0.03 : 0.08, WARM = 0x3a3936;
  const tiled = (t, ru, rv) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(ru, rv); return t; };
  const EI = NIGHT ? 1.5 : DUSK ? 1.0 : 0.0;
  const mats = {
    conc: std({ map: tiled(concreteTex(0, 5), 1 / 4, 1 / 4), color: 0xc9c5bc, roughness: 0.92, emissive: WARM, emissiveIntensity: LIFT }),
    under: std({ map: tiled(concreteTex(0, 9), 1 / 4, 1 / 4), color: 0xa9a59d, roughness: 0.95, emissive: WARM, emissiveIntensity: LIFT * 0.8 }),
    tower: std({ map: tiled(concreteTex(1, 3), 1 / 4, 1 / 4), color: 0xc2bdb3, roughness: 0.95, emissive: WARM, emissiveIntensity: LIFT }),
    wall: std({ map: tiled(concreteTex(2, 7), 1 / 4, 1 / 4), color: 0xb9b5ac, roughness: 0.95, emissive: WARM, emissiveIntensity: LIFT }),
    roof: std({ map: tiled(roofTex(), 1 / 8, 1 / 8), color: 0xf2f2ee, roughness: 0.95 }),
    pave: std({ map: tiled(concreteTex(2, 13), 1 / 4, 1 / 4), color: 0xa9a59c, roughness: 0.97 }),
    mull: std({ color: 0x2a2622, roughness: 0.5, metalness: 0.5 }),
    metal: std({ color: 0x8f9290, roughness: 0.5, metalness: 0.55, envMap: env, envMapIntensity: 0.5 }),
    dark: std({ color: 0x1d1f20, roughness: 0.8 }),
    corrug: std({ map: tiled(corrugTex(), 1 / 2, 1 / 2), color: 0xd0d3d2, roughness: 0.5, metalness: 0.45, envMap: env, envMapIntensity: 0.4, side: THREE.DoubleSide }),
    wood: std({ map: tiled(boardTex(), 1, 1 / 3), color: 0xffffff, roughness: 0.85 }),
    railM: std({ map: railTex(), color: 0xffffff, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.4 }),
    letters: std({ map: letterTex(), transparent: true, alphaTest: 0.3, roughness: 0.4, metalness: 0.6, envMap: env, envMapIntensity: 0.6 }),
    csign: std({ map: cafeSignTex(), roughness: 0.9, emissive: WARM, emissiveIntensity: LIFT }),
    lamp: std({ color: 0xf6f0e0, emissive: 0xffe2b0, emissiveIntensity: NIGHT ? 2.2 : DUSK ? 1.2 : 0.05 }),
    globe: std({ color: 0xf8f6f0, emissive: 0xfff0d0, emissiveIntensity: NIGHT ? 2.0 : DUSK ? 1.0 : 0.15, roughness: 0.3 }),
    paper: std({ color: 0xf2efe6, roughness: 0.9, emissive: 0xffffff, emissiveIntensity: NIGHT ? 0.35 : 0 }),
  };
  const glass = (day, on, lit, ei = 1) => std({ map: day, emissiveMap: on, emissive: lit ? 0xffffff : 0x000000, emissiveIntensity: lit ? EI * ei : 0, roughness: 0.15, metalness: 0.3, envMap: env, envMapIntensity: 0.6 });
  mats.rib_off = glass(ribbonTex(false, 1), null, false);
  mats.rib_on = glass(ribbonTex(false, 1), ribbonTex(true, 1), true);
  mats.door = glass(doorTex(false), doorTex(true), true, 0.9);
  mats.cafe = glass(cafeDoorTex(false), cafeDoorTex(true), true, 0.9);
  mats.sky = std({ map: tiled(skylightTex(false), 1 / 3, 1 / 2.5), emissiveMap: tiled(skylightTex(true), 1 / 3, 1 / 2.5), emissive: 0xffffff, emissiveIntensity: EI * 0.6, roughness: 0.15, metalness: 0.3, envMap: env, envMapIntensity: 0.7, transparent: true, opacity: 0.88 });
  const litP = 0.6;

  // ---------------------------------------------------------------- geometry buffers (building-local u / y / v)
  const Gb = new Map();
  const buf = (k) => { let b = Gb.get(k); if (!b) Gb.set(k, b = { p: [], n: [], uv: [] }); return b; };
  function q4(key, P, N, UV) {
    const ax = P[1][0] - P[0][0], ay = P[1][1] - P[0][1], az = P[1][2] - P[0][2], bx = P[2][0] - P[0][0], by = P[2][1] - P[0][1], bz = P[2][2] - P[0][2];
    const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
    const ord = cx * N[0] + cy * N[1] + cz * N[2] >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    const b = buf(key); for (const i of ord) { b.p.push(P[i][0], P[i][1], P[i][2]); b.n.push(N[0], N[1], N[2]); b.uv.push(UV[i][0], UV[i][1]); }
  }
  // a quad whose normal is computed and turned away from the point C
  function q4c(key, P, C, UV) {
    const ax = P[1][0] - P[0][0], ay = P[1][1] - P[0][1], az = P[1][2] - P[0][2], bx = P[3][0] - P[0][0], by = P[3][1] - P[0][1], bz = P[3][2] - P[0][2];
    let n = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx]; const l = Math.hypot(...n) || 1; n = n.map((x) => x / l);
    const m = [0, 1, 2].map((i) => (P[0][i] + P[1][i] + P[2][i] + P[3][i]) / 4 - C[i]);
    if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0) n = n.map((x) => -x);
    q4(key, P, n, UV || [[0, 0], [1, 0], [1, 1], [0, 1]]);
  }
  function lbox(key, u0, u1, y0, y1, v0, v1, skip = '') {
    if (u1 - u0 < 1e-4 || y1 - y0 < 1e-4 || v1 - v0 < 1e-4) return;
    if (!skip.includes('w')) q4(key, [[u0, y0, v0], [u0, y0, v1], [u0, y1, v1], [u0, y1, v0]], [-1, 0, 0], [[v0, y0], [v1, y0], [v1, y1], [v0, y1]]);
    if (!skip.includes('e')) q4(key, [[u1, y0, v1], [u1, y0, v0], [u1, y1, v0], [u1, y1, v1]], [1, 0, 0], [[v1, y0], [v0, y0], [v0, y1], [v1, y1]]);
    if (!skip.includes('n')) q4(key, [[u1, y0, v0], [u0, y0, v0], [u0, y1, v0], [u1, y1, v0]], [0, 0, -1], [[u1, y0], [u0, y0], [u0, y1], [u1, y1]]);
    if (!skip.includes('s')) q4(key, [[u0, y0, v1], [u1, y0, v1], [u1, y1, v1], [u0, y1, v1]], [0, 0, 1], [[u0, y0], [u1, y0], [u1, y1], [u0, y1]]);
    if (!skip.includes('t')) q4(key, [[u0, y1, v0], [u0, y1, v1], [u1, y1, v1], [u1, y1, v0]], [0, 1, 0], [[u0, v0], [u0, v1], [u1, v1], [u1, v0]]);
    if (!skip.includes('b')) q4(key, [[u0, y0, v0], [u1, y0, v0], [u1, y0, v1], [u0, y0, v1]], [0, -1, 0], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
  }
  const fbox = (key, f, s0, s1, y0, y1, t0, t1, skip = '') => {
    const A = fp(f, s0, t0), B = fp(f, s1, t1);
    lbox(key, Math.min(A[0], B[0]), Math.max(A[0], B[0]), y0, y1, Math.min(A[1], B[1]), Math.max(A[1], B[1]), skip);
  };
  const P3 = (f, s, y, t) => { const [u, v] = fp(f, s, t); return [u, y, v]; };
  const N3 = (d) => [d[0], 0, d[1]];
  function frect(key, f, s0, s1, y0, y1, t, uv) {
    if (s1 - s0 < 1e-4 || y1 - y0 < 1e-4) return;
    const U = uv || [[s0, y0], [s1, y1]];
    q4(key, [P3(f, s0, y0, t), P3(f, s1, y0, t), P3(f, s1, y1, t), P3(f, s0, y1, t)], N3(f.n), [[U[0][0], U[0][1]], [U[1][0], U[0][1]], [U[1][0], U[1][1]], [U[0][0], U[1][1]]]);
  }
  // a tapered bracket under a slab: width 2w at s, from tA (deep end, depth dA below yTop) to tB (shallow end, depth dB)
  function bracket(key, f, s, w, tA, tB, yTop, dA, dB) {
    const C = P3(f, s, yTop - (dA + dB) / 4, (tA + tB) / 2);
    const p = (ss, tt, yy) => P3(f, ss, yy, tt);
    const a0 = p(s - w, tA, yTop), a1 = p(s + w, tA, yTop), a2 = p(s + w, tA, yTop - dA), a3 = p(s - w, tA, yTop - dA);
    const b0 = p(s - w, tB, yTop), b1 = p(s + w, tB, yTop), b2 = p(s + w, tB, yTop - dB), b3 = p(s - w, tB, yTop - dB);
    q4c(key, [a0, b0, b3, a3], C, [[0, yTop], [1, yTop], [1, yTop - dB], [0, yTop - dA]]);
    q4c(key, [a1, b1, b2, a2], C, [[0, yTop], [1, yTop], [1, yTop - dB], [0, yTop - dA]]);
    q4c(key, [a3, a2, b2, b3], C, [[0, 0], [0.4, 0], [0.4, 1], [0, 1]]);
    q4c(key, [b0, b1, b2, b3], C, [[0, 0], [0.4, 0], [0.4, 0.4], [0, 0.4]]);
  }
  const gMinF = (f, s0, s1, t) => { let m = 1e9; for (let k = 0; k <= 6; k++) { const [u, v] = fp(f, s0 + (s1 - s0) * k / 6, t); m = Math.min(m, gAt(u, v)); } return m; };
  const info = (window.__moffittInfo = { bays: [] });
  const lights = [];
  const inTower = (u, v, pad = 0) => TOWERS.some(([a, b, c, d]) => u > a - pad && u < b + pad && v > c - pad && v < d + pad);

  // ================================================================ the four faces of the upper block
  for (const f of FACES) {
    const L = f.L, n = f.np, sp = (L - 2 * GL) / n;
    const P = Array.from({ length: n + 1 }, (_, i) => GL + i * sp);           // structural bays at the glass line
    const B = [f.id === 'W' || f.id === 'E' ? BT : 0, ...P.slice(1, n), f.id === 'W' || f.id === 'E' ? L - BT : L];   // band joints
    const trimW = f.id === 'W' || f.id === 'E';
    for (let j = 0; j < n; j++) {
      const s0 = B[j], s1 = B[j + 1], gs0 = Math.max(s0, GL), gs1 = Math.min(s1, L - GL);
      const [mu, mv] = fp(f, (s0 + s1) / 2, -GL);
      const hidden = inTower(...fp(f, s0 + 0.4, 0.1), 0) && inTower(...fp(f, s1 - 0.4, 0.1), 0);
      if (hidden) continue;                                                      // wholly inside a stair tower
      const pod = f.id === 'W' && s1 > POD[2] + 0.5;                             // over the west podium (deck at floor 3)
      let g = gMinF(f, s0, s1, 0.6);
      if (pod) g = F[3];
      let kb = 5; for (let k = 1; k <= 5; k++) if (F[k] >= g - 0.6) { kb = k; break; }
      info.bays.push([f.id, j, +g.toFixed(1), kb]);
      for (let k = kb; k <= 5; k++) {
        const y0 = F[k], head = k < 5 ? F[k + 1] - 0.3 : ES;
        // ribbon glazing (or the entrances), mullions every 1.5 m, a transom
        const isEnt = f.id === 'E' && k === 3, isCafe = f.id === 'S' && k === 3;
        const segs = [];
        if (isEnt && gs1 > ENT[0] && gs0 < ENT[1]) { if (ENT[0] > gs0) segs.push([gs0, ENT[0]]); if (gs1 > ENT[1]) segs.push([ENT[1], gs1]); }
        else if (isCafe && gs1 > CAFE[0] && gs0 < CAFE[1]) { if (CAFE[0] > gs0) segs.push([gs0, CAFE[0]]); if (gs1 > CAFE[1]) segs.push([CAFE[1], gs1]); }
        else segs.push([gs0, gs1]);
        for (const [a, b] of segs) {
          if (b - a < 0.05) continue;
          const on = R() < litP, ou = Math.floor(R() * 4) * 0.25;
          frect(on ? 'rib_on' : 'rib_off', f, a, b, y0, head, -GL, [[ou + a / 6, 0], [ou + b / 6, 1]]);
          for (let s = Math.ceil((a + 0.05) / 1.5) * 1.5; s < b - 0.05; s += 1.5) fbox('mull', f, s - 0.04, s + 0.04, y0, head, -GL, -GL + 0.1, 'tb');
          fbox('mull', f, a, b, y0 + 2.27 * (head - y0) / 3.6 - 0.04, y0 + 2.27 * (head - y0) / 3.6 + 0.04, -GL, -GL + 0.09, '');
          fbox('mull', f, a, b, y0, y0 + 0.12, -GL, -GL + 0.12, 'b');
        }
        // the balcony: band, slab, brackets, posts and rail
        const band = (k > kb || F[k] - g > 1.5) && !(pod && k <= 3) && !((f.id === 'S' || f.id === 'E') && k <= 3);   // floor 3 is the grade on the east and south
        if (band) {
          const yb = F[k];
          fbox('conc', f, s0 + 0.012, s1 - 0.012, yb - 0.6, yb + 0.5, -BT, 0, '');
          const ss0 = trimW ? Math.max(s0, GL) : s0, ss1 = trimW ? Math.min(s1, L - GL) : s1;
          fbox('under', f, ss0, ss1, yb - 0.3, yb, -GL, -BT, trimW ? '' : 'ew');
          const posts = [s0 + 0.45, (s0 + s1) / 2, s1 - 0.45];
          for (const ps of posts) fbox('conc', f, ps - 0.16, ps + 0.16, yb + 0.5, yb + 0.82, -BT + 0.05, -0.05, 'tb');
          fbox('conc', f, s0 + 0.012, s1 - 0.012, yb + 0.82, yb + 1.3, -BT + 0.02, -0.02, '');
          for (const ps of P.slice(1, n)) if (ps > s0 - 0.01 && ps < s1 + 0.01 && ps > s0 + 0.3) bracket('under', f, ps, 0.2, -GL, -BT, yb - 0.3, 0.95, 0.3);
        }
      }
      // below the lowest floor: the plinth at the glass line, down into the ground
      if (!pod && F[kb] > g - 0.6) fbox('wall', f, gs0, gs1, g - 0.7, F[kb], -GL - 0.3, -GL + 0.02, 't');
      if (!pod && kb >= 2 && g < F[kb] - 0.2) {                                // floor above the ground here: the slab edge is the band
        // nothing more: the band of floor kb hangs over the walk
      }
      // the eave: fascia segment, soffit, a beam at each interior pier
      const ss0 = trimW ? Math.max(s0, GL) : s0, ss1 = trimW ? Math.min(s1, L - GL) : s1;
      fbox('conc', f, s0 + 0.012, s1 - 0.012, ES - 0.15, FT, -BT, 0, '');
      fbox('under', f, ss0, ss1, ES, ES + 0.45, -GL, -BT, 'twe' + (trimW ? '' : ''));
      for (const ps of P.slice(1, n)) if (ps > s0 + 0.3 && ps < s1 + 0.01) bracket('under', f, ps, 0.22, -GL, -BT, ES, 1.0, 0.35);
      // the at-grade arcade at floor 3 on the east and south: downlights in the balcony soffit
      if ((f.id === 'E' || f.id === 'S') && kb === 3) for (const s of [s0 + 1.5, s1 - 1.5]) fbox('lamp', f, s - 0.2, s + 0.2, F[4] - 0.34, F[4] - 0.3, -1.7, -1.3, 't');
    }
    // structural piers at the glass line, ground to eave (the corner piers belong to the north and south faces)
    for (let i = 0; i <= n; i++) {
      if ((i === 0 || i === n) && (f.id === 'W' || f.id === 'E')) continue;
      const s = P[i], [u, v] = fp(f, s, -GL);
      if (inTower(u, v, 0.4)) continue;
      const pod = f.id === 'W' && s > POD[2];
      let yb = pod ? F[3] - 0.05 : Math.min(gMinF(f, s - 0.4, s + 0.4, -GL + 0.6), 40) - 0.6;
      if ((f.id === 'E' && s > ENT[0] - 0.5 && s < ENT[1] + 0.5) || (f.id === 'S' && s > CAFE[0] - 0.5 && s < CAFE[1] + 0.5)) yb = F[4] - 0.3;   // no pier in front of the doors
      fbox('conc', f, s - 0.38, s + 0.38, yb, ES, -GL - 0.2, -GL + 0.42, 'tb');
    }
  }
  // ================================================================ the roof deck, parapet backs, plant well, walkways
  {
    lbox('roof', U0 + BT, U1 - BT, DECK - 0.4, DECK, V0 + BT, V1 - BT, 'nsewb');
    lbox('conc', U0 + 0.02, U1 - 0.02, FT, FT + 0.06, V0 + 0.02, V0 + BT + 0.05, 'b'); lbox('conc', U0 + 0.02, U1 - 0.02, FT, FT + 0.06, V1 - BT - 0.05, V1 - 0.02, 'b');
    lbox('conc', U0 + 0.02, U0 + BT + 0.05, FT, FT + 0.06, V0 + BT + 0.05, V1 - BT - 0.05, 'b'); lbox('conc', U1 - BT - 0.05, U1 - 0.02, FT, FT + 0.06, V0 + BT + 0.05, V1 - BT - 0.05, 'b');
    // the screened plant well (aerial: u 34.9..45.8, v 13.7..25.1): concrete curb, louvred screen walls, fans and units inside
    const [p0, p1, q0, q1] = [34.9, 45.8, 13.7, 25.1], top = DECK + 2.5;
    lbox('conc', p0, p1, DECK, DECK + 0.5, q0, q1, 'b');
    for (const [a, b, c, d] of [[p0, p1, q0, q0 + 0.25], [p0, p1, q1 - 0.25, q1], [p0, p0 + 0.25, q0, q1], [p1 - 0.25, p1, q0, q1]]) lbox('metal', a, b, DECK + 0.5, top, c, d, '');
    lbox('dark', p0 + 0.25, p1 - 0.25, DECK + 0.5, DECK + 0.52, q0 + 0.25, q1 - 0.25, 'b');
    for (const [a, b, c, d, h] of [[p0 + 1.3, p0 + 5.4, q0 + 1.4, q0 + 6.8, 1.8], [p0 + 6.2, p1 - 1.0, q0 + 1.0, q0 + 4.2, 1.4], [p0 + 1.3, p0 + 6.0, q1 - 3.6, q1 - 1.0, 1.2]]) {
      lbox('metal', a, b, DECK + 0.5, DECK + 0.5 + h, c, d, 'b');
      lbox('dark', a + 0.2, b - 0.2, DECK + 0.5 + h, DECK + 0.52 + h, c + 0.2, d - 0.2, 'b');
    }
    for (const [cu, cv] of [[p0 + 2.4, q0 + 3.0], [p0 + 4.3, q0 + 3.0], [p0 + 2.4, q0 + 5.1], [p0 + 4.3, q0 + 5.1]]) {
      const geo = new THREE.CylinderGeometry(0.85, 0.85, 0.5, 14, 1, true); const m = new THREE.Mesh(geo, mats.metal); m.position.set(cu, DECK + 2.55, cv); bldg.add(m);
      const fan = new THREE.Mesh(new THREE.CircleGeometry(0.8, 14), mats.dark); fan.rotation.x = -Math.PI / 2; fan.position.set(cu, DECK + 2.45, cv); bldg.add(fan);
    }
    // paver walkways (aerial): along the north, down the middle to the well, diagonal from the SW tower
    const walk = (u0, u1, v0, v1) => lbox('pave', u0, u1, DECK, DECK + 0.04, v0, v1, 'b');
    walk(19.0, 47.5, 4.0, 5.2); walk(33.5, 34.7, 5.2, 13.7); walk(45.6, 46.8, 5.2, 13.7); walk(46.8, 52.5, 12.6, 13.8);
    { const a = [24.6, DECK + 0.04, 35.5], b = [p0, DECK + 0.04, q1]; const dx = b[0] - a[0], dz = b[2] - a[2], l = Math.hypot(dx, dz), nx = -dz / l * 0.6, nz = dx / l * 0.6;
      q4('pave', [[a[0] - nx, a[1], a[2] - nz], [a[0] + nx, a[1], a[2] + nz], [b[0] + nx, b[1], b[2] + nz], [b[0] - nx, b[1], b[2] - nz]], [0, 1, 0], [[0, 0], [1.2, 0], [1.2, l], [0, l]]); }
    for (const [u, v, a, h] of [[27.5, 8.5, 0.8, 0.7], [37.0, 31.5, 0.9, 0.8], [52.0, 31.0, 1.2, 0.9], [24.0, 15.5, 0.6, 0.6], [55.5, 18.5, 0.7, 0.6]]) {
      lbox('metal', u, u + a, DECK, DECK + h, v, v + a, 'b');
    }
    lbox('metal', 53.0, 54.4, DECK, DECK + 1.1, 21.5, 23.8, 'b');              // the roof hatch housing
  }
  // ================================================================ the stair towers (board-formed, slot windows, coping)
  for (const [a, b, c, d] of TOWERS) {
    const gmin = Math.min(gAt(a, c), gAt(b, c), gAt(a, d), gAt(b, d)) - 0.6;
    lbox('tower', a, b, gmin, TT, c, d, 't');
    lbox('roof', a + 0.3, b - 0.3, TT - 0.5, TT - 0.45, c + 0.3, d - 0.3, 'nsewb');
    lbox('conc', a - 0.06, b + 0.06, TT, TT + 0.12, c - 0.06, c + 0.3, 'b'); lbox('conc', a - 0.06, b + 0.06, TT, TT + 0.12, d - 0.3, d + 0.06, 'b');
    lbox('conc', a - 0.06, a + 0.3, TT, TT + 0.12, c + 0.3, d - 0.3, 'b'); lbox('conc', b - 0.3, b + 0.06, TT, TT + 0.12, c + 0.3, d - 0.3, 'b');
    lbox('tower', a + 0.3, b - 0.3, TT - 0.5, TT, c + 0.3, c + 0.32, 'tb'); lbox('tower', a + 0.3, b - 0.3, TT - 0.5, TT, d - 0.32, d - 0.3, 'tb');
    lbox('tower', a + 0.3, a + 0.32, TT - 0.5, TT, c + 0.3, d - 0.3, 'tb'); lbox('tower', b - 0.32, b - 0.3, TT - 0.5, TT, c + 0.3, d - 0.3, 'tb');
    // a slot of small stair windows on the outer long face (north towers: north face; south towers: south face)
    const north = c < 0, vF = north ? c : d, nrm = north ? -1 : 1, um = (a + b) / 2;
    for (let k = 3; k <= 5; k++) {
      const y = (F[k] + (k < 5 ? F[k + 1] : ES)) / 2 + 0.3;
      if (y < gAt(um, vF) + 1) continue;
      const on = R() < 0.7 ? 'rib_on' : 'rib_off';
      const vw = vF + nrm * 0.025, vo = vF + nrm * 0.14;
      q4(on, [[um - 0.45, y - 0.9, vw], [um + 0.45, y - 0.9, vw], [um + 0.45, y + 0.9, vw], [um - 0.45, y + 0.9, vw]], [0, 0, nrm], [[0.1, 0.05], [0.22, 0.05], [0.22, 0.95], [0.1, 0.95]]);
      const [va, vb] = [Math.min(vF, vo), Math.max(vF, vo)];
      lbox('conc', um - 0.6, um + 0.6, y - 1.05, y - 0.9, va, vb, ''); lbox('conc', um - 0.6, um + 0.6, y + 0.9, y + 1.05, va, vb, '');
      lbox('conc', um - 0.6, um - 0.45, y - 0.9, y + 0.9, va, vb, 'tb'); lbox('conc', um + 0.45, um + 0.6, y - 0.9, y + 0.9, va, vb, 'tb');
      lbox('mull', um - 0.03, um + 0.03, y - 0.9, y + 0.9, Math.min(vF, vw + nrm * 0.03), Math.max(vF, vw + nrm * 0.03), 'tb');
    }
  }
  // ================================================================ the main entrance (east face, floor 3)
  {
    const f = FACES[3], [e0, e1] = ENT, y0 = F[3], yl = F[3] + 2.75, yt = F[4] - 0.3, t = -GL;
    const DW = 2.2, JW = (e1 - e0 - 3 * DW) / 4;
    fbox('conc', f, e0, e1, yl, yt, t - 0.25, t + 0.25, 'b');                       // lintel (the letters on it)
    q4('letters', [P3(f, e0 + 0.4, yl + 0.25, t + 0.27), P3(f, e1 - 0.4, yl + 0.25, t + 0.27), P3(f, e1 - 0.4, yl + 0.7, t + 0.27), P3(f, e0 + 0.4, yl + 0.7, t + 0.27)], N3(f.n), [[0, 0], [1, 0], [1, 1], [0, 1]]);
    for (let i = 0; i <= 3; i++) {
      const a = e0 + i * (JW + DW);
      fbox('wall', f, a, a + JW, y0, yl, t - 0.25, t + 0.2, 't');                    // fluted jambs: a jamb with four flutes
      for (let q = 0; q < 4; q++) fbox('conc', f, a + 0.08 + q * (JW - 0.16) / 4 + 0.03, a + 0.08 + (q + 1) * (JW - 0.16) / 4 - 0.03, y0 + 0.15, yl - 0.1, t + 0.2, t + 0.27, 'tb');
      if (i < 3) { frect('door', f, a + JW, a + JW + DW, y0, yl, t - 0.2, [[0, 0], [1, 1]]); fbox('under', f, a + JW, a + JW + DW, yl - 0.02, yl, t - 0.2, t + 0.2, 't'); }
    }
    fbox('pave', f, e0 - 1, e1 + 1, y0 - 0.5, y0 + 0.02, t - 0.2, 0.4, 'b');        // the entrance apron
    lights.push(P3(f, (e0 + e1) / 2, F[4] - 1.0, -1.4));
    // the newspaper display wall and timber pergola beside the doors (north of them)
    const pa = e1 + 0.8, pb = e1 + 4.6, gy = gAt(...fp(f, (pa + pb) / 2, 1.5));
    for (const s of [pa, pb]) for (const tt of [0.9, 2.6]) fbox('wood', f, s - 0.12, s + 0.12, gy - 0.3, gy + 3.6, tt - 0.12, tt + 0.12, 'b');
    for (let i = 0; i < 6; i++) { const s = pa - 0.5 + i * (pb - pa + 1.0) / 5; fbox('wood', f, s - 0.06, s + 0.06, gy + 3.25, gy + 3.45, 0.3, 3.3, ''); }
    for (const tt of [0.9, 2.6]) fbox('wood', f, pa - 0.6, pb + 0.6, gy + 3.45, gy + 3.7, tt - 0.09, tt + 0.09, '');
    for (const s of [pa + 0.95, pb - 0.95]) { fbox('dark', f, s - 0.7, s + 0.7, gy + 0.6, gy + 2.3, 1.62, 1.88, ''); frect('paper', f, s - 0.62, s + 0.62, gy + 0.7, gy + 2.2, 1.89); }
  }
  // ================================================================ the Free Speech Movement Cafe (south face, floor 3)
  {
    const f = FACES[2], [c0, c1] = CAFE, y0 = F[3], yh = F[3] + 2.9, t = -GL;
    frect('cafe', f, c0, c1, y0, yh, t, [[0, 0], [(c1 - c0) / 2.4, 1]]);
    fbox('under', f, c0, c1, yh, F[4] - 0.3, t - 0.15, t + 0.05, 'b');
    for (const s of [c0, c1]) fbox('conc', f, s - 0.2, s + 0.2, y0, F[4] - 0.3, t - 0.2, t + 0.15, 'tb');
    // the cafe pylon: board-formed concrete, raised name, cork board (photos FreeSpeechCafe1, Free_Speech_Cafe)
    const ps = c0 - 0.4, gy = gAt(...fp(f, ps, 1.2));
    fbox('tower', f, ps - 0.5, ps + 0.5, gy - 0.3, gy + 3.3, 0.9, 1.6, '');
    frect('csign', f, ps - 0.5, ps + 0.5, gy + 0.6, gy + 3.25, 1.612, [[0, 0], [1, 1]]);
    lights.push(P3(f, (c0 + c1) / 2, F[4] - 1.0, -1.4));
    // globe lamp posts on the south plaza (photo "upper")
    for (const s of [c0 - 6, c1 + 5]) {
      const [u, v] = fp(f, s, 3.5), gyy = gAt(u, v);
      lbox('mull', u - 0.06, u + 0.06, gyy, gyy + 3.4, v - 0.06, v + 0.06, 'b');
      const gl = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 8), mats.globe); gl.position.set(u, gyy + 3.62, v); bldg.add(gl);
    }
  }
  // ================================================================ the west podium: skylight lean-to and the cafe terrace
  {
    const [u0, u1, v0, v1] = POD, D = F[3] - 0.02;
    const gw = (v) => gAt(u0 - 0.6, v);
    const gmin = Math.min(gw(v0), gw((v0 + v1) / 2), gw(v1), gAt(u1, v1 + 0.6)) - 0.6;
    // west wall: plywood-formed concrete with two rows of deep-set windows (floors 1 and 2) where the ground is low
    const holes = [];
    for (let v = v0 + 1.5; v < v1 - 2; v += 3.0) for (const k of [1, 2]) { if (gw(v + 1) < F[k] + 0.6) holes.push([v, v + 2.0, F[k] + 0.9, F[k] + 3.2]); }
    {
      const ys = [gmin, D + 1.0];
      const f = { a: [u0, v0], d: [0, 1], n: [-1, 0] };
      // wall with holes (row by row)
      const cuts = [...new Set([gmin, D + 1.0, ...holes.flatMap((h) => [h[2], h[3]])])].sort((a, b) => a - b);
      for (let i = 0; i < cuts.length - 1; i++) {
        const ya = cuts[i], yb = cuts[i + 1], ym = (ya + yb) / 2; let s = v0;
        for (const h of holes.filter((h) => h[2] < ym && h[3] > ym)) { frect('wall', f, s - v0, h[0] - v0, ya, yb, 0); s = h[1]; }
        frect('wall', f, s - v0, v1 - v0, ya, yb, 0);
      }
      for (const [a, b, c, d] of holes) {
        const on = R() < litP;
        frect(on ? 'rib_on' : 'rib_off', f, a - v0, b - v0, c, d, -0.35, [[0, 0], [2.0 / 6, 1]]);
        fbox('under', f, a - v0, b - v0, c - 0.02, c, 0, -0.35, 'tb'); fbox('under', f, a - v0, b - v0, d, d + 0.02, 0, -0.35, 'tb');
        fbox('under', f, a - v0 - 0.02, a - v0, c, d, 0, -0.35, 'tb'); fbox('under', f, b - v0, b - v0 + 0.02, c, d, 0, -0.35, 'tb');
        fbox('conc', f, a - v0 - 0.1, b - v0 + 0.1, c - 0.15, c, 0, 0.12, '');
      }
      void ys;
    }
    lbox('wall', u0, u1 + BT, gmin, D + 1.0, v1 - 0.3, v1, 'w');                    // south wall of the terrace
    lbox('wall', u0, u1 + BT, gmin, D + 1.0, v0, v0 + 0.3, 'w');                    // north end (faces the NW light well)
    lbox('conc', u0 - 0.05, u0 + 0.3, D + 1.0, D + 1.12, v0, v1, 'b');               // coping
    lbox('conc', u0, u1 + BT, D + 1.0, D + 1.12, v1 - 0.35, v1 + 0.05, 'b');
    q4('railM', [[u0 + 0.1, D + 1.12, v0 + 0.3], [u0 + 0.1, D + 1.12, v1 - 0.3], [u0 + 0.1, D + 1.6, v1 - 0.3], [u0 + 0.1, D + 1.6, v0 + 0.3]], [-1, 0, 0], [[0, 0], [(v1 - v0) / 1.5, 0], [(v1 - v0) / 1.5, 1], [0, 1]]);
    // the terrace deck (cafe seating), v SKY_V..v1, out to the glass line
    lbox('pave', u0 + 0.3, U0 + GL, D - 0.3, D, SKY_V, v1 - 0.3, 'b');
    lbox('wall', u0 + 0.3, U0 + GL, D - 0.3, D + 1.0, SKY_V - 0.25, SKY_V, 'b');      // parapet between skylight and terrace
    // the skylight: a glazed lean-to from the parapet up to the floor-3 balcony, glazing bars
    {
      const ya = D + 1.0, yb = F[3] + 1.6, ua = u0 + 0.3, ub = U0 + 0.02;
      q4('sky', [[ua, ya, v0 + 0.3], [ub, yb, v0 + 0.3], [ub, yb, SKY_V - 0.25], [ua, ya, SKY_V - 0.25]], [-(yb - ya), ub - ua, 0].map((x) => x / Math.hypot(yb - ya, ub - ua)), [[0, 0], [ub - ua, 0], [ub - ua, SKY_V - v0], [0, SKY_V - v0]]);
      for (let v = v0 + 0.3; v <= SKY_V - 0.2; v += 2.4) { const a = [ua, ya + 0.03, v], b = [ub, yb + 0.03, v]; q4c('mull', [[a[0], a[1], v - 0.04], [b[0], b[1], v - 0.04], [b[0], b[1] + 0.1, v - 0.04], [a[0], a[1] + 0.1, v - 0.04]], [a[0], a[1], v + 1], [[0, 0], [1, 0], [1, 1], [0, 1]]); q4('mull', [[a[0], a[1] + 0.1, v - 0.04], [b[0], b[1] + 0.1, v - 0.04], [b[0], b[1] + 0.1, v + 0.04], [a[0], a[1] + 0.1, v + 0.04]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]); }
      lbox('dark', ua, ub, Math.max(gmin + 0.5, F[1] - 0.1), Math.max(gmin + 0.6, F[1]), v0 + 0.3, SKY_V - 0.25, 'nsewb');
      lbox('wall', U0 - 0.3, U0 + 0.02, F[3] - 0.3, yb, v0 + 0.3, SKY_V - 0.25, 'b');   // the upstand the skylight leans on
      lbox('pave', U0, U0 + GL, F[3] - 0.3, F[3] - 0.02, v0, SKY_V, 'b');               // floor 3 behind it   // the space under it, dark from outside the glass
    }
    // cafe tables and umbrellas on the terrace (aerial: 2 x 3 tables)
    for (const v of [33.5, 38.0, 42.5]) for (const u of [2.8, 7.0]) {
      lbox('metal', u - 0.45, u + 0.45, D + 0.72, D + 0.76, v - 0.45, v + 0.45, 'b');
      lbox('metal', u - 0.04, u + 0.04, D, D + 0.72, v - 0.04, v + 0.04, 'tb');
      for (const [du, dv] of [[-0.75, 0], [0.75, 0]]) lbox('metal', u + du - 0.2, u + du + 0.2, D + 0.43, D + 0.47, v + dv - 0.2, v + dv + 0.2, 'b');
    }
  }
  // ================================================================ the loading-dock canopy on the north
  {
    const [a, b, c, d] = SHED, g = gAt((a + b) / 2, c);
    const yi = F[3] - 0.75, yo = yi - 0.6;
    q4('corrug', [[a, yo, c], [b, yo, c], [b, yi, d], [a, yi, d]], [0, 1, -0.12], [[a, c], [b, c], [b, d], [a, d]]);
    lbox('metal', a, b, yo - 0.3, yo, c - 0.05, c + 0.1, '');
    for (let u = a + 0.3; u <= b; u += (b - a - 0.6) / 4) { lbox('metal', u - 0.12, u + 0.12, g - 0.3, yo, c + 0.2, c + 0.44, 't'); lbox('metal', u - 0.06, u + 0.06, yo - 0.25, yo, c + 0.2, d, ''); }
    lbox('pave', a + 1, b - 1, g - 0.5, g + 1.2, d - 0.2, GL - 0.06, 'b');      // the dock platform against the wall
    for (const u of [a + 4, a + 9, b - 6]) { fbox('dark', FACES[0], U1 - u - 1.6, U1 - u + 1.6, g + 1.2, g + 4.0, -GL + 0.05, -GL + 0.1, ''); }
    lbox('dark', a + 2, a + 4.2, g, g + 2.1, c - 1.6, c - 0.4, '');                // dumpster
  }

  // ---------------------------------------------------------------- meshes
  let tris = 0;
  for (const [k, b] of Gb) {
    if (!mats[k]) { console.warn('[moffitt] no material', k); continue; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mats[k]); m.name = 'moffitt_' + k;
    m.castShadow = !/^(rib|door|cafe|lamp|rail|letters|paper|sky|csign)/.test(k); m.receiveShadow = true;
    bldg.add(m); tris += b.p.length / 9;
  }
  bldg.traverse((o) => { if (o.isMesh && !o.name) { o.castShadow = true; o.receiveShadow = true; tris += o.geometry.index ? o.geometry.index.count / 3 : o.geometry.attributes.position.count / 3; } });
  if (NIGHT || DUSK) for (const [u, y, v] of lights.slice(0, 2)) { const pl = new THREE.PointLight(0xffd29a, NIGHT ? 12 : 6, 16, 1.6); pl.position.set(u, y, v); bldg.add(pl); }
  info.triangles = Math.round(tris); info.ms = Math.round(performance.now() - t0); info.calls = Gb.size;
  root.userData.triangles = Math.round(tris);
  return root;
}
