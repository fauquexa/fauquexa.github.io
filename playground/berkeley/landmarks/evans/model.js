// Evans Hall, UC Berkeley (Gardner Dailey, 1971; Mathematics, Statistics, Economics). Hand-built landmark (opus pass 2,
// rebuilt from photos and the aerial; sources and the reasoning are in opus/NOTES.md and opus/refs/INDEX.md).
// * The tower: a 40 x 57 m slab, long axis 16.8 deg west of north, eleven floors over a basement. Every face is a rhythm of
//   tall piers (about 6.3 m apart) that run from the ground past the parapet and end in terracotta-orange caps; the bays between
//   them step out and in by 1.6 m (the OSM outline's saw-tooth), and the corners are notched. Each bay has two punched windows
//   per floor in painted, warm grey-beige concrete; the top floor has ribbon windows and corner balconies; boxes jut out at the foot of the projecting bays.
// * Level 1 (the east grade, Mining Circle) is an open arcade: the piers stand free on a brick floor and the glass and
//   board-formed concrete of the ground floor is set 3.2 m back. On the slope to the west and south the arcade stands on a
//   board-formed podium (the basement, level 0) with the doors at the west grade (west main door and the south-west door), a
//   loading door on the south, steps on the north and the south-east, and on the west a raised brick terrace with square
//   planters and a notched parapet, the basement's ventilation shafts (gratings, louvred sides) along its foot.
// * Roof: an open light well over the middle (brick floor, shade sail) ringed by square skylights, a tall south penthouse
//   (lift and plant), a lower north penthouse in two parts, louvred plant on the west and east, a few masts.
// Local frame: x = u (across, east-north-east), z = v (along the tower, south-south-east), y absolute; origin at the OSM centroid.
import * as THREE from 'three';
import { envGradient, envNight, rng } from '../doe/tex.js?v=2';
import { paintTex, boardTex, winTex, curtainTex, soffitTex, roofTex, skyTex, louvreTex, grilleTex } from './tex.js?v=4';
import { brickPaverTex } from '../grounds/tex.js?v=2';
import { splitTrees } from '../trees/model.js';

// ------------------------------------------------------------------ frame and plan (OSM relation 6411209, regularised)
const ROT = 16.8 * Math.PI / 180;
const C0 = [-2.355, -172.28];                                    // centroid of OSM way 235954263 (world x, z)
const EU = [Math.cos(ROT), -Math.sin(ROT)], EV = [Math.sin(ROT), Math.cos(ROT)];
const toWorld = (u, v) => [C0[0] + u * EU[0] + v * EV[0], C0[1] + u * EU[1] + v * EV[1]];
const uW = -18.73, uE = 19.57, vN = -27.37, vS = 26.54;          // the inner planes (corner bays and recessed bays)
const STEP = 1.61;                                               // the projecting bays stand this far out
const lin = (a, b, n) => Array.from({ length: n }, (_, k) => a + (b - a) * k / (n - 1));
// the four faces: a = start corner (on the inner plane), d = along the face, n = outward; piers at s (from a)
const FACES = [
  { id: 'W', a: [uW, vN], d: [0, 1], n: [-1, 0], L: vS - vN, piers: lin(-22.37, 21.68, 8).map((v) => v - vN) },
  { id: 'S', a: [uW, vS], d: [1, 0], n: [0, 1], L: uE - uW, piers: lin(-15.74, 16.21, 6).map((u) => u - uW) },
  { id: 'E', a: [uE, vS], d: [0, -1], n: [1, 0], L: vS - vN, piers: lin(21.78, -22.27, 8).map((v) => vS - v) },
  { id: 'N', a: [uE, vN], d: [-1, 0], n: [0, -1], L: uE - uW, piers: lin(16.15, -15.8, 6).map((u) => uE - u) },
];
const PH = 0.7, PD = STEP + 1.0;                                 // pier half-width; piers stand this far out of the inner plane
const fp = (f, s, t) => [f.a[0] + f.d[0] * s + f.n[0] * t, f.a[1] + f.d[1] * s + f.n[1] * t];
for (const f of FACES) {                                          // bays: corner bays (inner plane), then outer / inner alternately
  const P = f.piers, b = [];
  b.push({ s0: 0, s1: P[0] - PH, c0: 0, c1: P[0], t: 0, kind: 'corner', j: -1 });
  for (let j = 0; j < P.length - 1; j++) b.push({ s0: P[j] + PH, s1: P[j + 1] - PH, c0: P[j], c1: P[j + 1], t: j % 2 ? 0 : STEP, kind: j % 2 ? 'inner' : 'outer', j });
  b.push({ s0: P[P.length - 1] + PH, s1: f.L, c0: P[P.length - 1], c1: f.L, t: 0, kind: 'corner', j: 99 });
  f.bays = b;
}
// the envelope (the bays' planes, stepping at the pier centres), counter-clockwise in (u, v) seen from above
const ENV = [];
for (const f of FACES) for (const b of f.bays) { ENV.push(fp(f, b.c0, b.t)); ENV.push(fp(f, b.c1, b.t)); }
const dedup = (p) => p.filter((q, i) => { const r = p[(i + p.length - 1) % p.length]; return Math.hypot(q[0] - r[0], q[1] - r[1]) > 1e-3; });
const ENVD = dedup(ENV);
const WELL = [-6.9, 6.9, -10.0, 4.9];                            // the light well (OSM inner way 430890042)
const TERR = [-26.2, uW, lin(-22.37, 21.68, 8)[1] + PH, 14.3];   // west terrace at level 0: u0, u1, v0, v1 (OSM wall 430890020)
const VENTS = [[-30.3, -26.2, -14.8, 13.05, 3.3], [-28.2, -24.4, -28.6, -21.6, 1.9]];      // OSM man_made=ventilation_shaft: u0,u1,v0,v1, height
const ENC = 3.2;                                                 // the ground floor's glass and walls stand this far inside the inner planes

// ------------------------------------------------------------------ levels (m, absolute)
const L0 = 48.65, L1 = 53.0, L2 = 58.4, FH = 3.97;               // basement (west grade), arcade (east grade), first tower floor, storey
const LV = (k) => L2 + (k - 2) * FH;                             // floors 2..11, LV(12) = the roof
const ROOF = LV(12), PT = ROOF + 1.1, PTOP = PT + 0.95, CAPT = PTOP + 0.7, BEAM = L2 - 0.75;

// ------------------------------------------------------------------ footprint / carving
function hullOf(pts) {
  const P = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = []; for (const p of P) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  const up = []; for (const p of P.slice().reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
function grow(poly, d) {                                         // convex polygon pushed out by d (mitred)
  const n = poly.length, s = Math.sign(poly.reduce((a, p, i) => { const q = poly[(i + 1) % n]; return a + p[0] * q[1] - q[0] * p[1]; }, 0)), out = [];
  for (let i = 0; i < n; i++) {
    const p = poly[(i + n - 1) % n], q = poly[i], r = poly[(i + 1) % n];
    const nrm = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); return [s * dz / l, -s * dx / l]; };
    const a = nrm(p, q), b = nrm(q, r), k = d / (1 + a[0] * b[0] + a[1] * b[1]);
    out.push([q[0] + k * (a[0] + b[0]), q[1] + k * (a[1] + b[1])]);
  }
  return out;
}
const rectPts = ([u0, u1, v0, v1]) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
const SOLID_L = ENVD.concat(rectPts(TERR), ...VENTS.map((r) => rectPts(r)));
export const footprint = grow(hullOf(SOLID_L.map(([u, v]) => toWorld(u, v))), 5.0);
export const carveLayers = ['zone', 'props', 'site'];
export const carveAboveY = 44.0;

// ------------------------------------------------------------------ trees
const inPoly = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const segDist = (p, x, z) => { let m = 1e9; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); m = Math.min(m, Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz)); } return m; };
const TOWER_W = ENVD.map(([u, v]) => toWorld(u, v));
const LOW_W = [rectPts(TERR), ...VENTS.map((r) => rectPts(r))].map((r) => r.map(([u, v]) => toWorld(u, v)));
function clipping(treesRoot) {
  const { trees } = splitTrees(treesRoot, [-75, 60, -240, -110]), bad = [];
  for (const t of trees) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const { mesh, id } of t.parts) { const s = mesh.comps.get(id); x0 = Math.min(x0, s.mn[0]); x1 = Math.max(x1, s.mx[0]); z0 = Math.min(z0, s.mn[2]); z1 = Math.max(z1, s.mx[2]); }
    if (!isFinite(x0)) continue;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, r = Math.max(x1 - x0, z1 - z0) / 2 * 0.92;
    let hit = inPoly(TOWER_W, cx, cz) || segDist(TOWER_W, cx, cz) < r + 0.6 || inPoly(TOWER_W, t.x, t.z) || segDist(TOWER_W, t.x, t.z) < 1.5;
    for (const p of LOW_W) hit = hit || inPoly(p, t.x, t.z) || segDist(p, t.x, t.z) < 1.0 || inPoly(p, cx, cz) || segDist(p, cx, cz) < r * 0.6;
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
  window.__evansTrees = { examined: n, clippingBefore: bad.length, clippingAfter: after, killed: bad.map((t) => [+t.x.toFixed(1), +t.z.toFixed(1)]) };
  return bad.length;
}

// ------------------------------------------------------------------ build
export async function build(THREE_, ctx) {
  const t0 = performance.now();
  const T = ctx.time || 'day', NIGHT = T === 'night', DUSK = T === 'dusk';
  const root = new THREE.Group(); root.name = 'evans';
  const bldg = new THREE.Group(); bldg.position.set(C0[0], 0, C0[1]); bldg.rotation.y = ROT; root.add(bldg);
  const R = rng(1971);
  const gAt = (u, v) => { const [x, z] = toWorld(u, v); return ctx.sampleGround(x, z); };

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const LIFT = NIGHT ? 0 : DUSK ? 0.06 : 0.22, WARM = 0x3c4344;   // emissive lift: cool grey, like the photos' shade
  const tiled = (t, ru, rv, ou = 0, ov = 0) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(ru, rv); t.offset.set(ou, ov); return t; };
  const PAINT = 0xd2d6d3;                                         // the tower's paint: cool light grey (photos: sun ~#e3dedd, shade ~#5f6a6e)
  const mats = {
    wall: std({ map: tiled(paintTex(true, 3), 1 / 2, 1 / FH, 0, -((L2 / FH) % 1)), color: PAINT, roughness: 0.9, emissive: WARM, emissiveIntensity: LIFT }),
    pier: std({ map: tiled(paintTex(false, 5), 1 / 2, 1 / 2), color: PAINT, roughness: 0.9, emissive: WARM, emissiveIntensity: LIFT }),
    side: std({ map: tiled(paintTex(false, 5), 1 / 2, 1 / 2), color: 0xb0b6b4, roughness: 0.9, emissive: WARM, emissiveIntensity: LIFT * 0.7 }),   // pier flanks, reveals: a touch darker (reads as depth)
    pent: std({ map: tiled(paintTex(false, 9), 1 / 2, 1 / 2), color: 0xbcc3b6, roughness: 0.9, emissive: WARM, emissiveIntensity: LIFT }),
    cap: std({ color: 0xd9835e, roughness: 0.8, emissive: 0x3a1a10, emissiveIntensity: LIFT }),
    board: std({ map: tiled(boardTex(7), 1 / 2.4, 1 / 2.4), color: 0xa9aeac, roughness: 0.95, emissive: WARM, emissiveIntensity: LIFT * 0.6 }),
    soffit: std({ map: tiled(soffitTex(false), 1 / 3.2, 1 / 3.2), emissiveMap: tiled(soffitTex(true), 1 / 3.2, 1 / 3.2), emissive: 0xffffff, emissiveIntensity: NIGHT ? 1.6 : DUSK ? 0.9 : 0, color: 0xe8e2d4, roughness: 0.9 }),
    brick: std({ map: tiled(brickPaverTex(), 1 / 1.6, 1 / 1.6), roughness: 0.92, emissive: WARM, emissiveIntensity: LIFT * 0.4 }),
    roof: std({ map: tiled(roofTex(), 1 / 4, 1 / 4), color: 0xf0efe8, roughness: 0.95 }),
    sky: std({ map: tiled(skyTex(), 1 / 2.2, 1), roughness: 0.4, metalness: 0.2, envMap: env, envMapIntensity: 0.4 }),
    louvre: std({ map: tiled(louvreTex(false), 1 / 1.2, 1 / 1.2), roughness: 0.55, metalness: 0.35 }),
    roll: std({ map: tiled(louvreTex(true), 1 / 0.8, 1 / 0.8), color: 0xc8c8c0, roughness: 0.5, metalness: 0.4 }),
    grille: std({ map: tiled(grilleTex(), 1, 1), roughness: 0.6, metalness: 0.4 }),
    metal: std({ color: 0x8e9290, roughness: 0.45, metalness: 0.6, envMap: env, envMapIntensity: 0.5 }),
    dark: std({ color: 0x24221f, roughness: 0.9 }),
    plant: std({ color: 0x4f6a39, roughness: 1.0, flatShading: true }),
    sail: std({ color: 0x8fb39a, roughness: 0.8, side: THREE.DoubleSide }),
    lamp: std({ color: 0xf2ead8, emissive: 0xffd9a0, emissiveIntensity: NIGHT ? 2.2 : DUSK ? 1.2 : 0.05 }),
  };
  const EI = NIGHT ? 1.45 : DUSK ? 1.0 : 0.0;
  const glass = (day, on, lit, ei = 1) => std({ map: day, emissiveMap: on, emissive: lit ? 0xffffff : 0x000000, emissiveIntensity: lit ? EI * ei : 0, roughness: 0.2, metalness: 0.25, envMap: env, envMapIntensity: 0.5 });
  mats.win_off = glass(winTex({ n: 4, panes: 2, seed: 1 }), null, false);
  mats.win_on = glass(winTex({ n: 4, panes: 2, seed: 1 }), winTex({ n: 4, panes: 2, seed: 1, lit: true }), true);
  mats.rib_off = glass(winTex({ n: 4, panes: 4, seed: 5, wide: true }), null, false);
  mats.rib_on = glass(winTex({ n: 4, panes: 4, seed: 5, wide: true }), winTex({ n: 4, panes: 4, seed: 5, wide: true, lit: true }), true);
  mats.cur = glass(tiled(curtainTex({ seed: 4 }), 1, 1), tiled(curtainTex({ lit: true }), 1, 1), true, 0.7);
  const litP = NIGHT ? 0.5 : DUSK ? 0.42 : 0.42;

  // ---------------------------------------------------------------- geometry buffers (building-local u / y / v)
  const G = new Map();
  const buf = (k) => { let b = G.get(k); if (!b) G.set(k, b = { p: [], n: [], uv: [] }); return b; };
  function q4(key, P, N, UV) {                                   // P: four [u, y, v] corners in a cycle, N: outward normal
    const ax = P[1][0] - P[0][0], ay = P[1][1] - P[0][1], az = P[1][2] - P[0][2], bx = P[2][0] - P[0][0], by = P[2][1] - P[0][1], bz = P[2][2] - P[0][2];
    const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
    const ord = cx * N[0] + cy * N[1] + cz * N[2] >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    const b = buf(key); for (const i of ord) { b.p.push(P[i][0], P[i][1], P[i][2]); b.n.push(N[0], N[1], N[2]); b.uv.push(UV[i][0], UV[i][1]); }
  }
  function lbox(key, u0, u1, y0, y1, v0, v1, skip = '') {        // axis-aligned box, metre UVs; skip: faces to leave out (e.g. 'b' bottom)
    if (u1 - u0 < 1e-4 || y1 - y0 < 1e-4 || v1 - v0 < 1e-4) return;
    if (!skip.includes('w')) q4(key, [[u0, y0, v0], [u0, y0, v1], [u0, y1, v1], [u0, y1, v0]], [-1, 0, 0], [[v0, y0], [v1, y0], [v1, y1], [v0, y1]]);
    if (!skip.includes('e')) q4(key, [[u1, y0, v1], [u1, y0, v0], [u1, y1, v0], [u1, y1, v1]], [1, 0, 0], [[v1, y0], [v0, y0], [v0, y1], [v1, y1]]);
    if (!skip.includes('n')) q4(key, [[u1, y0, v0], [u0, y0, v0], [u0, y1, v0], [u1, y1, v0]], [0, 0, -1], [[u1, y0], [u0, y0], [u0, y1], [u1, y1]]);
    if (!skip.includes('s')) q4(key, [[u0, y0, v1], [u1, y0, v1], [u1, y1, v1], [u0, y1, v1]], [0, 0, 1], [[u0, y0], [u1, y0], [u1, y1], [u0, y1]]);
    if (!skip.includes('t')) q4(key, [[u0, y1, v0], [u0, y1, v1], [u1, y1, v1], [u1, y1, v0]], [0, 1, 0], [[u0, v0], [u0, v1], [u1, v1], [u1, v0]]);
    if (!skip.includes('b')) q4(key, [[u0, y0, v0], [u1, y0, v0], [u1, y0, v1], [u0, y0, v1]], [0, -1, 0], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
  }
  const fbox = (key, f, s0, s1, y0, y1, t0, t1, skip = '', sideKey = null) => {
    const A = fp(f, s0, t0), B = fp(f, s1, t1), bx = [Math.min(A[0], B[0]), Math.max(A[0], B[0]), y0, y1, Math.min(A[1], B[1]), Math.max(A[1], B[1])];
    if (!sideKey) return lbox(key, ...bx, skip);
    const sides = f.d[0] !== 0 ? 'we' : 'ns';                       // the box's faces across the face direction (its flanks)
    lbox(key, ...bx, skip + sides);
    lbox(sideKey, ...bx, 'tb' + 'nsew'.replace(sides[0], '').replace(sides[1], ''));
  };
  const P3 = (f, s, y, t) => { const [u, v] = fp(f, s, t); return [u, y, v]; };
  const N3 = (d) => [d[0], 0, d[1]];
  function frect(key, f, s0, s1, y0, y1, t, uv) {               // a rectangle on a face plane, facing out; uv: [[u0,v0],[u1,v1]] or metres
    if (s1 - s0 < 1e-4 || y1 - y0 < 1e-4) return;
    const U = uv || [[s0, y0], [s1, y1]];
    q4(key, [P3(f, s0, y0, t), P3(f, s1, y0, t), P3(f, s1, y1, t), P3(f, s0, y1, t)], N3(f.n), [[U[0][0], U[0][1]], [U[1][0], U[0][1]], [U[1][0], U[1][1]], [U[0][0], U[1][1]]]);
  }
  function hpoly(key, contour, holes, y, up = true) {             // horizontal polygon (u, v) at height y, metre UVs
    const V2 = (p) => new THREE.Vector2(p[0], p[1]);
    const tris = THREE.ShapeUtils.triangulateShape(contour.map(V2), holes.map((h) => h.map(V2)));
    const all = contour.concat(...holes), b = buf(key);
    for (const t of tris) {
      let [i, j, k] = t; const A = all[i], B = all[j], Cc = all[k];
      const cr = (B[0] - A[0]) * (Cc[1] - A[1]) - (B[1] - A[1]) * (Cc[0] - A[0]);   // >0: counter-clockwise in (u, v) = clockwise seen from above (v is south)
      if ((cr > 0) === up) [j, k] = [k, j];
      for (const q of [i, j, k]) { const p = all[q]; b.p.push(p[0], y, p[1]); b.n.push(0, up ? 1 : -1, 0); b.uv.push(p[0], p[1]); }
    }
  }
  // a wall on a face plane with rectangular holes [s0, s1, y0, y1]; with reveals (depth rd) and the glass set back
  function wallHoles(key, f, s0, s1, y0, y1, t, holes, rd = 0.28, revKey = key === 'wall' ? 'side' : key) {
    const hs = holes.filter((h) => h[3] > y0 && h[2] < y1 && h[1] > s0 && h[0] < s1);
    const ys = [...new Set([y0, y1, ...hs.flatMap((h) => [h[2], h[3]])])].filter((y) => y >= y0 - 1e-6 && y <= y1 + 1e-6).sort((a, b) => a - b);
    for (let i = 0; i < ys.length - 1; i++) {
      const ya = ys[i], yb = ys[i + 1], ym = (ya + yb) / 2;
      const cut = hs.filter((h) => h[2] < ym && h[3] > ym).sort((a, b) => a[0] - b[0]);
      let s = s0;
      for (const h of cut) { if (h[0] > s + 1e-3) frect(key, f, s, h[0], ya, yb, t); s = Math.max(s, h[1]); }
      if (s1 > s + 1e-3) frect(key, f, s, s1, ya, yb, t);
    }
    if (rd > 0) for (const [h0, h1, hy0, hy1] of hs) {
      const tb = t - rd;
      q4(revKey, [P3(f, h0, hy0, t), P3(f, h0, hy0, tb), P3(f, h0, hy1, tb), P3(f, h0, hy1, t)], N3(f.d), [[0, hy0], [rd, hy0], [rd, hy1], [0, hy1]]);
      q4(revKey, [P3(f, h1, hy0, tb), P3(f, h1, hy0, t), P3(f, h1, hy1, t), P3(f, h1, hy1, tb)], N3([-f.d[0], -f.d[1]]), [[0, hy0], [rd, hy0], [rd, hy1], [0, hy1]]);
      q4(revKey, [P3(f, h0, hy1, t), P3(f, h1, hy1, t), P3(f, h1, hy1, tb), P3(f, h0, hy1, tb)], [0, -1, 0], [[h0, 0], [h1, 0], [h1, rd], [h0, rd]]);
      q4(revKey, [P3(f, h0, hy0, tb), P3(f, h1, hy0, tb), P3(f, h1, hy0, t), P3(f, h0, hy0, t)], [0, 1, 0], [[h0, 0], [h1, 0], [h1, rd], [h0, rd]]);
    }
  }
  const glassAt = (f, h, t, wide) => {                            // one window in the atlas (4 variants), lit or not
    const k = Math.floor(R() * 4), on = R() < litP;
    frect((wide ? 'rib_' : 'win_') + (on ? 'on' : 'off'), f, h[0], h[1], h[2], h[3], t, [[k / 4 + 0.002, 0], [(k + 1) / 4 - 0.002, 1]]);
  };
  const gMinF = (f, s0, s1, t) => { let m = 1e9; for (let k = 0; k <= 6; k++) { const [u, v] = fp(f, s0 + (s1 - s0) * k / 6, t); m = Math.min(m, gAt(u, v)); } return m; };
  const gMaxF = (f, s0, s1, t) => { let m = -1e9; for (let k = 0; k <= 6; k++) { const [u, v] = fp(f, s0 + (s1 - s0) * k / 6, t); m = Math.max(m, gAt(u, v)); } return m; };
  const info = (window.__evansInfo = { doors: [], stairs: [] });
  const lights = [];
  const stripTop = ([a0, a1, b0, b1]) => { let g = L0; for (let u = a0; u <= a1 + 1e-6; u += 0.5) for (let v = b0; v <= b1 + 1e-6; v += 0.5) g = Math.max(g, gAt(u, v)); return g + 0.03; };
  // a porch floor on the terrace: the terrace level, or a threshold step above the map's terrain where it rises into the porch
  const porchTop = (f, s0, s1, t0, t1) => { let g = L0; for (let s = s0; s <= s1 + 1e-6; s += 0.4) for (let t = t0; t <= t1 + 1e-6; t += 0.4) { const [u, v] = fp(f, s, t); g = Math.max(g, gAt(u, v)); } return g + 0.03; };
  const APRON_R = [-23.5, uW, lin(-22.37, 21.68, 8)[0] - PH, TERR[2]], APRON = stripTop(APRON_R);   // the apron at the west main door

  // ================================================================ the tower's faces
  const DOORS = { W: [{ j: 0, kind: 'door', name: 'west main door (level 0)' }, { j: 5, kind: 'door', name: 'terrace door (level 0)' }, { j: 6, kind: 'door', name: 'south-west door (level 0)' }], S: [{ j: 0, kind: 'roll', name: 'loading door (level 0)' }] };
  const STAIRS = { N: [{ j: 0 }, { j: 4 }], S: [{ j: 99, w: 2.3 }] };
  const BOXES = (f, b) => b.kind === 'outer';
  for (const f of FACES) {
    for (const b of f.bays) {
      const cw = b.s1 - b.s0, mid = (b.s0 + b.s1) / 2, holes = [], wide = [], balc = [];
      // windows, floors 2..11
      for (let k = 2; k <= 11; k++) {
        const y = LV(k);
        const sill = y + 0.85, head = y + 2.55;
        if (k === 11 && b.kind === 'corner') { balc.push([b.s0 + 0.3, b.s1 - 0.3, y + 0.05, y + 2.75]); continue; }   // corner balconies on the top floor
        if (k === 11) { const w = Math.max(1.5, cw - 0.6); holes.push([mid - w / 2, mid + w / 2, sill, head]); wide.push(holes.length - 1); continue; }
        if (b.kind === 'corner') { const w = Math.min(1.7, cw - 0.6), c = b.j < 0 ? b.s1 - 0.3 - w / 2 : b.s0 + 0.3 + w / 2; holes.push([c - w / 2, c + w / 2, sill, head]); }
        else for (const c of [mid - 1.2, mid + 1.2]) holes.push([c - 1.05, c + 1.05, sill, head]);
      }
      wallHoles('wall', f, b.s0, b.s1, BEAM, PT, b.t, holes.concat(balc), 0.4);
      holes.forEach((h, i) => glassAt(f, h, b.t - 0.4, wide.includes(i)));
      for (const h of balc) {                                            // recessed corner balcony: glass 1.3 m back, a steel rail at the face
        wallHoles('wall', f, h[0], h[1], h[2], h[3], b.t - 1.3, [[h[0] + 0.25, h[1] - 0.25, h[2] + 0.15, h[3] - 0.25]], 0.05);
        glassAt(f, [h[0] + 0.25, h[1] - 0.25, h[2] + 0.15, h[3] - 0.25], b.t - 1.35, true);
        fbox('roof', f, h[0], h[1], h[2] - 0.05, h[2], b.t - 1.3, b.t, 'b');
        fbox('metal', f, h[0], h[1], h[2] + 1.02, h[2] + 1.07, b.t - 0.12, b.t - 0.06);
        for (let q = h[0] + 0.05; q < h[1]; q += 0.12) fbox('metal', f, q, q + 0.02, h[2], h[2] + 1.02, b.t - 0.1, b.t - 0.08, 'tb');
      }
      // parapet: coping and the inner face above the roof
      fbox('pier', f, b.s0 - 0.02, b.s1 + 0.02, PT, PT + 0.12, b.t - 0.4, b.t + 0.06, '');
      frect('wall', { ...f, n: [-f.n[0], -f.n[1]], d: [-f.d[0], -f.d[1]], a: fp(f, b.s1 + b.s0, 0) }, b.s0, b.s1, ROOF, PT, -(b.t - 0.38));
      // boxes at the foot of some projecting bays (with two little downlights)
      if (BOXES(f, b)) {
        fbox('wall', f, b.s0 + 0.08, b.s1 - 0.08, L2 - 0.95, L2 + 0.95, b.t - 0.1, b.t + 0.95, 'b', 'side');
        fbox('side', f, b.s0 + 0.08, b.s1 - 0.08, L2 - 0.95, L2 - 0.94, b.t - 0.1, b.t + 0.95, 'tnsew');
        for (const c of [mid - 1.2, mid + 1.2]) fbox('lamp', f, c - 0.12, c + 0.12, L2 - 0.97, L2 - 0.95, b.t + 0.5, b.t + 0.74, '');
      }
    }
    // piers and their caps
    for (const p of f.piers) {
      const yb = Math.min(gMinF(f, p - PH, p + PH, PD + 0.1), L1) - 0.6;
      fbox('pier', f, p - PH, p + PH, yb, PTOP, -0.42, PD, '', 'side');
      fbox('cap', f, p - PH - 0.03, p + PH + 0.03, PTOP, PTOP + 0.38, -0.45, PD + 0.03);
      fbox('cap', f, p - PH - 0.03, p + PH + 0.03, PTOP + 0.38, CAPT, PD - 0.8, PD + 0.03);
      fbox('dark', f, p - 0.13, p + 0.13, PT - 1.5, PTOP - 0.02, PD, PD + 0.02, 'tbnsew'.replace(f.id === 'W' ? 'w' : f.id === 'E' ? 'e' : f.id === 'S' ? 's' : 'n', ''));   // the slot under each cap
    }
  }

  // ================================================================ level 1 (the arcade) and the podium below it
  // soffit under the tower and the arcade's brick floor (the whole envelope)
  hpoly('soffit', ENVD, [], BEAM, false);
  hpoly('brick', ENVD, [], L1 + 0.03, true);
  // the ground floor's enclosure: glass under the projecting bays (the lobbies), board-formed concrete elsewhere
  for (const f of FACES) {
    const e0 = ENC, e1 = f.L - ENC, pieces = [];
    let s = e0;
    for (const b of f.bays) {
      const a0 = Math.max(e0, b.s0), a1 = Math.min(e1, b.s1);
      if (a1 - a0 < 0.3) continue;
      if (a0 > s + 1e-3) pieces.push([s, a0, 'board']);
      pieces.push([a0, a1, b.kind === 'outer' || (f.id === 'E' && b.j === 1) ? 'glass' : 'board']);
      s = a1;
    }
    if (e1 > s + 1e-3) pieces.push([s, e1, 'board']);
    for (const [a0, a1, kind] of pieces) {
      if (kind === 'board') frect('board', f, a0, a1, L1, BEAM, -ENC);
      else {
        frect('cur', f, a0, a1, L1, BEAM, -ENC - 0.15, [[0, 0], [(a1 - a0) / 6, 1]]);
        for (const q of [a0, a1]) fbox('dark', f, q - 0.08, q + 0.08, L1, BEAM, -ENC - 0.25, -ENC + 0.05);
        fbox('dark', f, a0, a1, BEAM - 0.25, BEAM, -ENC - 0.25, -ENC + 0.05, 'b');
      }
    }
  }
  // Level 0 (the basement) shows on the west and south, where the ground falls away: its board-formed walls stand in the bays'
  // planes under the arcade's slab edge, with the doors in porches (west main door, the terrace door, the south-west door),
  // tall slit windows on the terrace, and the loading door on the south. The arcade's edge has a notched parapet wherever it
  // stands clear of the ground; stairs come up to it on the north and the south-east.
  const notched = (f, a0, a1, t, y) => {                              // parapet with regular notches (2005 photo, west side)
    for (let s = a0; s < a1 - 0.01; s += 2.4) {
      const e = Math.min(a1, s + 2.4), m = Math.min(e, s + 1.95);
      fbox('board', f, s, m, y, y + 1.05, t - 0.3, t, '');
      if (e > m + 0.01) fbox('board', f, m, e, y, y + 0.72, t - 0.3, t, '');
    }
  };
  for (const f of FACES) {
    for (const b of f.bays) {
      const gmin = gMinF(f, b.s0, b.s1, b.t + 0.4), drop = L1 - gmin;
      const [mu, mv] = fp(f, (b.s0 + b.s1) / 2, b.t), onTerr = f.id === 'W' && mv > TERR[2] - 0.1 && mv < vS + 0.5;
      const yfoot = onTerr ? L0 + 0.03 : gmin;
      const holes = [];
      const door = (DOORS[f.id] || []).find((d) => d.j === b.j);
      if (door) {
        const c = (b.s0 + b.s1) / 2, w = door.kind === 'roll' ? 3.6 : Math.min(4.5, b.s1 - b.s0 - 0.3), [du, dv] = fp(f, c, b.t + 0.5), yd = onTerr ? porchTop(f, c - w / 2, c + w / 2, b.t - 1.6, b.t) : f.id === 'W' && b.j === 0 ? APRON : Math.max(gAt(du, dv), L0 - 0.3) + 0.02, h = door.kind === 'roll' ? 3.6 : 3.1;
        holes.push([c - w / 2, c + w / 2, yd, yd + h]);
        const tb = b.t - 1.6;                                              // the porch
        frect('board', { ...f, n: f.d, d: [-f.n[0], -f.n[1]], a: fp(f, c - w / 2, 0) }, -b.t, -tb, yd, yd + h, 0);
        frect('board', { ...f, n: [-f.d[0], -f.d[1]], d: f.n, a: fp(f, c + w / 2, 0) }, tb, b.t, yd, yd + h, 0);
        fbox('soffit', f, c - w / 2, c + w / 2, yd + h, yd + h + 0.05, tb, b.t, 'tnsew');
        fbox('brick', f, c - w / 2, c + w / 2, yd - 0.3, yd, tb, b.t + (onTerr ? 0 : 0.3), 'b');
        if (door.kind === 'roll') frect('roll', f, c - w / 2, c + w / 2, yd, yd + h, tb);
        else {
          frect('cur', f, c - w / 2, c + w / 2, yd, yd + h, tb, [[0, 0], [w / 6, 1]]);
          fbox('lamp', f, c - 0.2, c + 0.2, yd + h - 0.04, yd + h, b.t - 0.9, b.t - 0.5, '');
          const [lu, lv] = fp(f, c, b.t + 0.8); lights.push([lu, yd + h - 0.4, lv]);
        }
        info.doors.push([door.name, ...toWorld(...fp(f, c, b.t)).map((x) => +x.toFixed(2)), +yd.toFixed(2)]);
      } else if (L1 - yfoot > 3.2 && b.kind !== 'corner') {                // tall slit windows of the basement rooms
        for (const c of [(b.s0 + b.s1) / 2 - 1.2, (b.s0 + b.s1) / 2 + 1.2]) { const h = [c - 0.45, c + 0.45, yfoot + 0.5, Math.min(L1 - 0.9, yfoot + 3.1)]; holes.push(h); glassAt(f, h, b.t - 0.3, false); }
      }
      if (drop > 0.05) wallHoles('board', f, b.s0 - 0.01, b.s1 + 0.01, gmin - 0.6, L1, b.t, holes, door ? 0 : 0.3);
      // parapet / stairs at the arcade's edge
      const st = (STAIRS[f.id] || []).find((q) => q.j === b.j);
      if (drop > 0.45) {
        let ranges = [[b.s0, b.s1]];
        if (st) {
          const c = (b.s0 + b.s1) / 2, w = st.w || 3.0, gb = gMaxF(f, c - w / 2, c + w / 2, b.t + 2.5), n = Math.max(2, Math.round((L1 - gb) / 0.165)), rise = (L1 - gb) / n, tread = 0.32;
          for (let i = 0; i < n; i++) fbox('board', f, c - w / 2, c + w / 2, gb - 0.4, L1 - (i + 1) * rise, b.t + i * tread, b.t + (i + 1) * tread + 0.02, 'b');
          for (const sx of [-1, 1]) {                                     // cheek walls and a handrail
            const x = c + sx * (w / 2 + 0.12);
            fbox('board', f, x - 0.12, x + 0.12, gb - 0.4, L1 + 0.15, b.t, b.t + n * tread, 'b');
            fbox('metal', f, x - 0.025, x + 0.025, L1 + 0.95, L1 + 1.0, b.t - 0.3, b.t + n * tread);
          }
          ranges = [[b.s0, c - w / 2 - 0.24], [c + w / 2 + 0.24, b.s1]];
          info.stairs.push([f.id, b.j, n, +gb.toFixed(2)]);
        }
        for (const [a0, a1] of ranges) if (a1 - a0 > 0.05) notched(f, a0, a1, b.t, L1);
      } else if (drop > 0.05) fbox('board', f, b.s0, b.s1, gmin - 0.3, L1 + 0.03, b.t, b.t + 0.3, 'b');   // a kerb step
    }
  }

  // ================================================================ the west terrace (level 0) and the basement's ventilation shafts
  {
    const [u0, u1, v0, v1] = TERR, uo = uW - STEP;
    const strips = [[u0, u1, v0, v1], [-23.0, u1, v1, vS + STEP + 0.6], [-23.5, u1, -vN - 57.6, v0]];   // the terrace, the walk on to the south walk, the apron at the west main door
    strips[2] = APRON_R;
    // each strip lies at the terrace level, or just above the ground where the map's terrain rises over it (the apron at the
    // west main door: the terrain there is smoothed up towards the arcade, so it stands one step above the terrace)
    const stripY = strips.map(stripTop);
    if (stripY[2] > L0 + 0.08) fbox('board', { a: [-23.5, v0], d: [1, 0], n: [0, 1] }, 0, u1 + 23.5, L0, stripY[2], -0.3, 0, 'b');   // the step down to the terrace
    for (const [i, [a0, a1, b0, b1]] of strips.entries()) {
      const ys = stripY[i];
      hpoly('brick', [[a0, b0], [a0, b1], [a1, b1], [a1, b0]], [], ys, true);
      for (const F of [{ a: [a0, b0], d: [0, 1], n: [-1, 0], L: b1 - b0 }, { a: [a0, b1], d: [1, 0], n: [0, 1], L: uo - a0 }, { a: [uo, b0], d: [-1, 0], n: [0, -1], L: uo - a0 }]) {
        const g = gMinF(F, 0, F.L, 0.3); if (g < ys - 0.05) frect('board', F, 0, F.L, g - 0.6, ys, 0);   // the edge down to the ground
      }
    }
    const W = { a: [u0, v0], d: [0, 1], n: [-1, 0], L: v1 - v0 };
    notched(W, 0, W.L, 0, L0);                                            // parapet along the glade side
    fbox('board', { a: [u0, v1], d: [1, 0], n: [0, 1] }, 0, -23.0 - u0, L0, L0 + 0.55, -0.3, 0, '');            // low wall at the south end
    fbox('board', { a: [uo, v0], d: [-1, 0], n: [0, -1] }, 0, uo - u0, L0, L0 + 1.05, -0.3, 0, '');                // and at the north end
    // square planters with shrubs (aerial: one row along the terrace)
    for (let k = 0; k < 7; k++) {
      const v = v0 + 2.4 + k * (v1 - v0 - 4.8) / 6, u = (u0 + uo) / 2 - 0.3;
      lbox('board', u - 0.65, u + 0.65, L0, L0 + 0.62, v - 0.65, v + 0.65, 'b');
      const sh = new THREE.IcosahedronGeometry(0.75 + R() * 0.25, 0).toNonIndexed(); sh.scale(1, 0.75, 1); sh.translate(u, L0 + 1.05, v);
      const pa = sh.attributes.position, b = buf('plant'); sh.computeVertexNormals();
      for (let i = 0; i < pa.count; i++) { b.p.push(pa.getX(i), pa.getY(i), pa.getZ(i)); b.n.push(sh.attributes.normal.getX(i), sh.attributes.normal.getY(i), sh.attributes.normal.getZ(i)); b.uv.push(0, 0); }
    }
    for (const [a0, a1, b0, b1, h] of VENTS) {                          // ventilation shafts: louvred sides between posts, gratings on top
      let gmax = -1e9, gmin = 1e9;
      for (const [u, v] of [[a0, b0], [a1, b0], [a0, b1], [a1, b1], [(a0 + a1) / 2, (b0 + b1) / 2]]) { const g = gAt(u, v); gmax = Math.max(gmax, g); gmin = Math.min(gmin, g); }
      const top = Math.max(gmax + 0.6, Math.min(gmax + h, L0 + 0.4));
      lbox('louvre', a0 + 0.05, a1 - 0.05, gmin - 0.5, top - 0.25, b0 + 0.05, b1 - 0.05, 'tb');
      for (let v = b0; v <= b1 + 0.01; v += (b1 - b0) / Math.max(1, Math.round((b1 - b0) / 3.2))) lbox('board', a0, a1, gmin - 0.5, top - 0.25, v - 0.2, v + 0.2, 'b');
      for (const u of [a0, a1]) lbox('board', u - 0.2, u + 0.2, gmin - 0.5, top - 0.25, b0, b1, 'b');
      lbox('board', a0 - 0.2, a1 + 0.2, top - 0.25, top, b0 - 0.2, b1 + 0.2, 't');
      q4('grille', [[a0 + 0.2, top + 0.01, b0 + 0.2], [a0 + 0.2, top + 0.01, b1 - 0.2], [a1 - 0.2, top + 0.01, b1 - 0.2], [a1 - 0.2, top + 0.01, b0 + 0.2]], [0, 1, 0], [[a0, b0], [a0, b1], [a1, b1], [a1, b0]]);
      lbox('board', a0 - 0.2, a1 + 0.2, top - 0.02, top + 0.05, b0 - 0.2, b0 + 0.2, 'b'); lbox('board', a0 - 0.2, a1 + 0.2, top - 0.02, top + 0.05, b1 - 0.2, b1 + 0.2, 'b');
    }
  }

  // ================================================================ the light well
  {
    const [a0, a1, b0, b1] = WELL;
    hpoly('brick', [[a0, b0], [a0, b1], [a1, b1], [a1, b0]], [], L2 + 0.02, true);
    const faces = [{ a: [a0, b1], d: [1, 0], n: [0, -1], L: a1 - a0 }, { a: [a1, b0], d: [-1, 0], n: [0, 1], L: a1 - a0 }, { a: [a0, b0], d: [0, 1], n: [1, 0], L: b1 - b0 }, { a: [a1, b1], d: [0, -1], n: [-1, 0], L: b1 - b0 }];
    for (const f of faces) {
      // the face frames above are set up with n pointing into the well; flip d where needed so (d, up, n) stays right-handed
      if (f.d[0] * -f.n[1] + f.d[1] * f.n[0] < 0) { f.a = fp(f, f.L, 0); f.d = [-f.d[0], -f.d[1]]; }
      const holes = [];
      for (let k = 2; k <= 11; k++) for (let i = 0; i < 3; i++) { const c = f.L * (i + 0.5) / 3; holes.push([c - 0.85, c + 0.85, LV(k) + 1.0, LV(k) + 2.45]); }
      wallHoles('wall', f, 0, f.L, L2, ROOF + 1.0, 0, holes);
      holes.forEach((h) => glassAt(f, h, -0.28, false));
      fbox('pier', f, -0.3, f.L + 0.3, ROOF + 1.0, ROOF + 1.12, -0.3, 0.05, '');
    }
    // shade sail (green, three masts) over the well floor
    const S = [[a0 + 1.2, b0 + 1.5, L2 + 4.2], [a1 - 1.5, b0 + 3.5, L2 + 3.2], [a0 + 4.5, b1 - 1.2, L2 + 3.6]], b = buf('sail');
    for (const p of S) { b.p.push(p[0], p[2], p[1]); b.n.push(0, 1, 0); b.uv.push(0, 0); lbox('metal', p[0] - 0.06, p[0] + 0.06, L2, p[2] + 0.3, p[1] - 0.06, p[1] + 0.06, 'b'); }
    for (const k of [0, 1]) lbox('board', a0 + 2 + k * 6, a0 + 3.6 + k * 6, L2, L2 + 0.5, b1 - 3.0, b1 - 1.4, 'b');
  }

  // ================================================================ roof
  {
    const [a0, a1, b0, b1] = WELL;
    hpoly('roof', ENVD, [[[a0, b0], [a1, b0], [a1, b1], [a0, b1]]], ROOF, true);
    // ring of square skylights round the light well
    const y = ROOF + 0.14, RU = 1.9, RN = 1.8, RS = 2.5;
    for (const [u0, u1, v0, v1] of [[a0 - RU, a1 + RU, b0 - RN, b0], [a0 - RU, a1 + RU, b1, b1 + RS], [a0 - RU, a0, b0, b1], [a1, a1 + RU, b0, b1]]) {
      const alongU = u1 - u0 > v1 - v0;
      q4('sky', [[u0, y, v0], [u0, y, v1], [u1, y, v1], [u1, y, v0]], [0, 1, 0], alongU ? [[u0, 0], [u0, (v1 - v0) / 2.2], [u1, (v1 - v0) / 2.2], [u1, 0]] : [[v0, 0], [v1, 0], [v1, (u1 - u0) / 2.2], [v0, (u1 - u0) / 2.2]]);
      lbox('roof', u0, u1, ROOF, y - 0.01, v0, v1, 'tb');
    }
    // penthouses: the tall south one (lift machine room and plant), the lower north one in two parts
    const pent = (u0, u1, v0, v1, h, joints = []) => {
      lbox('pent', u0, u1, ROOF, ROOF + h, v0, v1, 'b');
      lbox('pier', u0 - 0.08, u1 + 0.08, ROOF + h, ROOF + h + 0.12, v0 - 0.08, v1 + 0.08, 'b');
      for (const u of joints) lbox('dark', u - 0.08, u + 0.08, ROOF, ROOF + h - 0.02, v1, v1 + 0.04, 'b');
    };
    pent(-13.5, 13.0, 10.0, 21.0, 7.0, [-3.2, 5.3]);
    pent(-15.0, -0.5, -26.0, -12.0, 6.0);
    pent(7.0, 15.0, -21.0, -12.0, 4.6);
    lbox('pent', -0.5, 7.0, ROOF, ROOF + 2.6, -14.5, -12.0, 'b');
    for (const [u, v] of [[11, -16.5]]) q4('sky', [[u - 0.8, ROOF + 4.74, v - 0.8], [u - 0.8, ROOF + 4.74, v + 0.8], [u + 0.8, ROOF + 4.74, v + 0.8], [u + 0.8, ROOF + 4.74, v - 0.8]], [0, 1, 0], [[0, 0], [0, 1], [1, 1], [1, 0]]);
    for (const [u, v, h] of [[-8, 14, 7.14], [-7, 18, 7.14], [7, 16, 7.14], [-6, -16, 6.14], [-11, -21, 6.14]]) q4('sky', [[u - 0.8, ROOF + h, v - 0.8], [u - 0.8, ROOF + h, v + 0.8], [u + 0.8, ROOF + h, v + 0.8], [u + 0.8, ROOF + h, v - 0.8]], [0, 1, 0], [[0, 0], [0, 1], [1, 1], [1, 0]]);
    // louvre panels on the south penthouse's flanks
    lbox('louvre', -13.56, -13.5, ROOF + 1.0, ROOF + 5.0, 12.0, 19.0, 'tbnse');
    lbox('louvre', 13.0, 13.06, ROOF + 1.0, ROOF + 5.0, 12.0, 19.0, 'tbnsw');
    // rooftop plant: louvred units west of the well, a smaller one east, the cooling unit by the south-west corner
    for (const [u0, u1, v0, v1, h] of [[-13.2, -10.2, -6.0, -2.4, 2.2], [-13.2, -10.2, -1.4, 2.4, 2.2], [11.0, 13.4, 3.0, 8.0, 1.6], [-16.4, -14.0, 11.0, 14.2, 2.6]]) {
      lbox('louvre', u0, u1, ROOF, ROOF + h, v0, v1, 'bt');
      lbox('metal', u0 - 0.05, u1 + 0.05, ROOF + h, ROOF + h + 0.1, v0 - 0.05, v1 + 0.05, 'b');
    }
    for (const [u, v, y, h] of [[-4, 18, 7.1, 4.5], [12, -19, 4.7, 3.5], [-15, -22, 0, 3.0], [-11.5, -3, 2.3, 2.2]]) lbox('metal', u - 0.05, u + 0.05, ROOF + y, ROOF + y + h, v - 0.05, v + 0.05, 'b');   // masts
  }

  // ---------------------------------------------------------------- meshes
  let tris = 0;
  const KEYS = Object.keys(mats);
  for (const [k, b] of G) {
    if (!mats[k]) { console.warn('[evans] no material', k); continue; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    if (k === 'sail' || k === 'plant') g.computeVertexNormals();
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mats[k]); m.name = 'evans_' + k;
    m.castShadow = !/^(win|rib|cur|sky|soffit|lamp)/.test(k); m.receiveShadow = true;
    bldg.add(m); tris += b.p.length / 9;
  }
  void KEYS;
  if (NIGHT || DUSK) for (const [u, y, v] of lights.slice(0, 2)) { const pl = new THREE.PointLight(0xffd29a, NIGHT ? 10 : 5, 14, 1.6); pl.position.set(u, y, v); bldg.add(pl); }
  if (NIGHT || DUSK) for (const [u, v] of [[18.0, 12.0], [0, -26.0]]) { const pl = new THREE.PointLight(0xffd8a8, NIGHT ? 14 : 7, 18, 1.6); pl.position.set(u, BEAM - 0.5, v); bldg.add(pl); }
  info.triangles = Math.round(tris); info.ms = Math.round(performance.now() - t0); info.roof = ROOF; info.calls = G.size;
  root.userData.triangles = Math.round(tris);
  return root;
}
