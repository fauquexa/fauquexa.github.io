// Grimes Engineering Center, UC Berkeley (SOM, opened April 2025) on the base of the Stephen D. Bechtel Engineering Center
// (George Matsumoto, 1980). Hand-built landmark (opus pass 1; sources and reasoning in opus/NOTES.md and opus/refs/INDEX.md).
// * The base: the 1980 building, sunk into the slope south of Davis Hall. Its roof is the plaza (OSM level 3), part of the
//   raised walkable platform that Davis Hall and Sutardja Dai Hall stand on: one storey over the south walk (level 2), reached
//   by stairs. The south front: level-2 storefront between concrete piers under a white aluminium band with the name and an
//   entrance canopy (east part), board-marked concrete with ivy over the parapet and a recessed window band (west part).
// * The pavilion: a glass-and-steel box (two storeys of floor-to-ceiling glass, white mullions on a 5.2 m bay, a white slab
//   band between the floors, slender V tension rods on the glass) under a big flat white canopy that overhangs it by 4-5 m on
//   every side on slender round white columns; a clerestory over the atrium. The terrace runs round it under the canopy.
// * The plaza is walkable: one paver deck at PLAZA_Y, white picket railings on curbs along every edge that drops, gaps where
//   stairs or decks land; planters along Davis Hall (OSM), cafe tables, benches; concrete stairs (0.165 m risers, 0.31 m
//   treads, landings every 14 risers, cheek walls, railings): west to the O'Brien walk, south to the south walk, east to Bechtel Drive.
//
// PLAZA LEVELS FOR NEIGHBOURING DECKS (read by the sutardjadai / davis modules):
//   PLAZA_Y = 56.9 (absolute y) everywhere on the deck. Outline: BASE below (local frame); Davis Hall's south wall is v = 0,
//   world (-65.73,-248.15) .. (-5.67,-265.04). Decks may land (deck edge at PLAZA_Y, railing left open here) on DECK_EDGES
//   (exported, world coords):
//     - "front": the NW landing's north edge, local u -5.8..-0.3 at v -6.4 = world (-73.05,-252.73) .. (-67.76,-254.22),
//       along Davis Hall's west side;
//     - "back": the NE bump's east edge, local u 62.4, v 0..8 = world (-5.67,-265.04) .. (-3.50,-257.38), along Davis Hall's
//       east side (towards Cory and the Hearst Avenue bus stop).
//   Nothing is built outside the footprint except this module's own stairs (west, south, east).
// Local frame: u along Davis Hall's south wall (east-north-east), v south-south-east, y absolute. Origin: the south-west
// corner of Davis Hall = the first node of OSM way 25079275 (world -65.73, -248.15).
import * as THREE from 'three';
import { envGradient, envNight, rng } from '../doe/tex.js?v=2';
import { concreteTex, curtainTex, storeTex, panelTex, paverTex, louvreTex, railTex, roofTex, ivyTex, letterTex } from './tex.js?v=2';
import { splitTrees } from '../trees/model.js';

// ------------------------------------------------------------------ frame and plan
const ROT = 15.745 * Math.PI / 180;
const O = [-65.73, -248.15];
const EU = [Math.cos(ROT), -Math.sin(ROT)], EV = [Math.sin(ROT), Math.cos(ROT)];
const toWorld = (u, v) => [O[0] + u * EU[0] + v * EV[0], O[1] + u * EU[1] + v * EV[1]];

// levels (absolute m). The map's terrain is flat round the building (52.0-52.6) and falls to ~48 to the south-west.
const G2 = 52.4;                     // the south walk = the storefront floor (level 2)
const T = 56.9;                      // the plaza (level 3) = the pavilion's ground floor = the deck network's level here
export const PLAZA_Y = T;
const F4 = T + 4.6;                  // the pavilion's upper floor
const CB = T + 9.0, RT = CB + 0.65;  // canopy underside, canopy top
const VS = 47.5;                     // the base's south face (the new straight front; aerial, corrected for the canopy's parallax)
// the base (terrace) outline: Davis Hall along v = 0; the west stair's top landing in the north-west; the north-east bump of OSM
const BASE = [[-5.8, -6.4], [-0.3, -6.4], [-0.3, 0.05], [62.4, 0.05], [62.4, 8], [60.2, 8], [60.2, VS], [-5.8, VS]];
const DECK_OPEN = { north: [-5.8, -0.3], ne: [0.05, 8.0] };       // railing gaps where the neighbours' decks land (see header)
const GRID = (k) => 2.4 + 5.2 * k;   // the structural bays along u (canopy columns k = 0..11)
const BOX = [GRID(1), GRID(10), 13.0, 41.6];               // the glass pavilion: u0, u1, v0, v1 (9 x 5 bays)
const CAN = [1.8, 60.2, 8.5, 46.5];                        // the canopy (ESRI aerial; seen 5 m too far north by parallax)
const CROWS = [9.1, 45.9];                                 // canopy column rows along u (north, south)
const PLANTERS = [[2.6, 12.6], [17.4, 27.3], [31.9, 41.8], [46.5, 56.5]];   // OSM man_made=planter, v 5.3 .. 8.3
// stairs: axis, the fixed band [a0, a1] across it, the top edge s0 on the terrace, direction (+1/-1)
const STAIRS = [
  { id: 'west', axis: 'u', a0: -6.4, a1: -3.9, s0: -5.8, dir: -1 },     // to the O'Brien walk
  { id: 'south', axis: 'u', a0: VS + 0.1, a1: VS + 3.5, s0: 19.0, dir: 1, land: [15.6, 19.0] },   // down along the front to the south walk, from a landing (OSM 262146498's top)
  { id: 'east', axis: 'v', a0: 60.3, a1: 63.0, s0: 8.0, dir: 1 },       // to Bechtel Drive
];
const RISE = 0.165, TREAD = 0.31, LAND = 1.5, PER_FLIGHT = 14;
const stairLen = (n) => n * TREAD + Math.max(0, Math.ceil(n / PER_FLIGHT) - 1) * LAND;

const W = (pts) => pts.map(([u, v]) => toWorld(u, v));
const stairRect = (s, n) => { const L = stairLen(n) + 0.4, e = s.s0 + s.dir * L; const [b0, b1] = [Math.min(s.s0, e), Math.max(s.s0, e)]; return s.axis === 'u' ? [[b0, s.a0 - 0.3], [b1, s.a0 - 0.3], [b1, s.a1 + 0.3], [b0, s.a1 + 0.3]] : [[s.a0 - 0.3, b0], [s.a1 + 0.3, b0], [s.a1 + 0.3, b1], [s.a0 - 0.3, b1]]; };
export const footprint = W(BASE);
export const carveLayers = ['zone', 'props', 'site'];   // site: the old baked ramps and railings under the plaza
export const DECK_EDGES = [['front', [[-5.8, -6.4], [-0.3, -6.4]]], ['back', [[62.4, 0.05], [62.4, 8.0]]]].map(([id, e]) => { const [a, b] = W(e); return { id, a, b, y: T }; });
export const carveAboveY = 51.0;
export const carveRegions = [
  ...STAIRS.map((s) => ({ poly: W(stairRect(s, 31)), aboveY: 45.0, layers: ['props'] })),
  { poly: W([[60.2, 0.3], [65.5, 0.3], [65.5, 50.0], [60.2, 50.0]]), aboveY: 51.0, layers: ['zone'] },   // the old campus model's east wing (u 60-65), outside OSM's outline
];

// ------------------------------------------------------------------ trees
const inPoly = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const segDist = (p, x, z) => { let m = 1e9; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); m = Math.min(m, Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz)); } return m; };
const BASE_W = W(BASE), CAN_W = W([[CAN[0], CAN[2]], [CAN[1], CAN[2]], [CAN[1], CAN[3]], [CAN[0], CAN[3]]]);
const STAIR_W = STAIRS.map((s) => W(stairRect(s, 31)));
function clipping(treesRoot) {
  const { trees } = splitTrees(treesRoot, [-95, 15, -275, -190]), bad = [];
  for (const t of trees) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, y1 = -1e9;
    for (const { mesh, id } of t.parts) { const s = mesh.comps.get(id); x0 = Math.min(x0, s.mn[0]); x1 = Math.max(x1, s.mx[0]); z0 = Math.min(z0, s.mn[2]); z1 = Math.max(z1, s.mx[2]); y1 = Math.max(y1, s.mx[1]); }
    if (!isFinite(x0)) continue;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, r = Math.max(x1 - x0, z1 - z0) / 2 * 0.85;
    let hit = inPoly(BASE_W, t.x, t.z) || segDist(BASE_W, t.x, t.z) < 1.2;                       // trunk in or at the base
    hit = hit || ((inPoly(BASE_W, cx, cz) || segDist(BASE_W, cx, cz) < r * 0.7) && y1 > T + 0.5);   // crown over the terrace
    hit = hit || ((inPoly(CAN_W, cx, cz) || segDist(CAN_W, cx, cz) < r * 0.8) && y1 > CB - 1);       // crown into the canopy
    for (const p of STAIR_W) hit = hit || inPoly(p, t.x, t.z) || segDist(p, t.x, t.z) < 0.8;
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
  if (typeof window !== 'undefined') window.__grimesTrees = { examined: n, clipping: bad.length, killed: bad.map((t) => [+t.x.toFixed(1), +t.z.toFixed(1)]) };
  return bad.length;
}

// ------------------------------------------------------------------ build
export async function build(THREE_, ctx) {
  const t0 = performance.now();
  const TM = ctx.time || 'day', NIGHT = TM === 'night', DUSK = TM === 'dusk';
  const root = new THREE.Group(); root.name = 'grimes';
  const bldg = new THREE.Group(); bldg.position.set(O[0], 0, O[1]); bldg.rotation.y = ROT; root.add(bldg);
  const R = rng(2025);
  const gAt = (u, v) => { const [x, z] = toWorld(u, v); return ctx.sampleGround(x, z); };

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const LIFT = NIGHT ? 0 : DUSK ? 0.06 : 0.2, GREY = 0x3e4244;
  const tiled = (t, ru, rv, ou = 0, ov = 0) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(ru, rv); t.offset.set(ou, ov); return t; };
  const EI = NIGHT ? 1.35 : DUSK ? 0.9 : 0.0;
  const mats = {
    conc: std({ map: tiled(concreteTex(3), 1 / 4.8, 1 / 2.4), color: 0xe2ded6, roughness: 0.92, emissive: GREY, emissiveIntensity: LIFT }),
    panel: std({ map: tiled(panelTex(), 1 / 3, 1 / 1.2), color: 0xffffff, roughness: 0.45, metalness: 0.15, emissive: GREY, emissiveIntensity: LIFT * 1.2 }),
    white: std({ color: 0xf2f3f1, roughness: 0.4, metalness: 0.2, emissive: GREY, emissiveIntensity: LIFT * 1.2 }),
    paver: std({ map: tiled(paverTex(), 1 / 2.4, 1 / 2.4), roughness: 0.9, emissive: GREY, emissiveIntensity: LIFT * 0.5 }),
    roof: std({ map: tiled(roofTex(), 1 / 5.2, 1 / 5.2, -2.4 / 5.2, 0), roughness: 0.85, emissive: GREY, emissiveIntensity: LIFT * 0.6 }),
    louvre: (NIGHT || DUSK) ? std({ map: tiled(louvreTex(false), 1 / 1.3, 1 / 1.3), emissiveMap: tiled(louvreTex(true), 1 / 1.3, 1 / 1.3), emissive: 0xffffff, emissiveIntensity: NIGHT ? 1.5 : 0.9, roughness: 0.6, color: 0xf4f4f0 })
      : std({ map: tiled(louvreTex(false), 1 / 1.3, 1 / 1.3), emissive: 0x9a9c98, emissiveIntensity: 0.55, roughness: 0.6, color: 0xf4f4f0 }),   // the soffit is bright white by day (bounce light off the terrace)
    rail: std({ map: tiled(railTex(), 1 / 1.2, 1 / 1.1), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.2, emissive: GREY, emissiveIntensity: LIFT }),
    soil: std({ color: 0x4a3b2c, roughness: 1.0 }),
    plant: std({ color: 0x55703c, roughness: 1.0, flatShading: true }),
    steel: std({ color: 0x9a9e9f, roughness: 0.4, metalness: 0.6, envMap: env, envMapIntensity: 0.5 }),
    letters: std({ map: letterTex(), roughness: 0.5, emissive: GREY, emissiveIntensity: LIFT }),
    ivy: std({ map: tiled(ivyTex(), 1 / 3, 1 / 2.15), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1.0 }),
    dark: std({ color: 0x2b2e30, roughness: 0.5, metalness: 0.5 }),
    wood: std({ color: 0x8a6a48, roughness: 0.8 }),
    lamp: std({ color: 0xf2ead8, emissive: 0xffd9a0, emissiveIntensity: NIGHT ? 2.2 : DUSK ? 1.2 : 0.05 }),
  };
  const glass = (day, on, lit, ei = 1) => std({ map: day, emissiveMap: on, emissive: lit ? 0xffffff : 0x000000, emissiveIntensity: lit ? EI * ei : 0, roughness: 0.15, metalness: 0.3, envMap: env, envMapIntensity: 0.6 });
  mats.cur_off = glass(tiled(curtainTex({ seed: 4 }), 1 / 5.2, 1), null, false);
  mats.cur_on = glass(tiled(curtainTex({ seed: 4 }), 1 / 5.2, 1), tiled(curtainTex({ seed: 4, lit: true }), 1 / 5.2, 1), true);
  mats.cur2_on = glass(tiled(curtainTex({ seed: 4, top: true }), 1 / 5.2, 1), tiled(curtainTex({ seed: 4, top: true, lit: true }), 1 / 5.2, 1), true);
  mats.store_on = glass(tiled(storeTex({}), 1 / 5.2, 1 / 3.3), tiled(storeTex({ lit: true }), 1 / 5.2, 1 / 3.3), true, 0.9);
  mats.store_off = glass(tiled(storeTex({}), 1 / 5.2, 1 / 3.3), null, false);
  const litP = NIGHT ? 0.8 : 0.75;

  // ---------------------------------------------------------------- geometry buffers (building-local u / y / v)
  const G = new Map();
  const buf = (k) => { let b = G.get(k); if (!b) G.set(k, b = { p: [], n: [], uv: [] }); return b; };
  function q4(key, P, N, UV) {                                   // P: four [u, y, v] corners in a cycle, N: outward normal
    const ax = P[1][0] - P[0][0], ay = P[1][1] - P[0][1], az = P[1][2] - P[0][2], bx = P[2][0] - P[0][0], by = P[2][1] - P[0][1], bz = P[2][2] - P[0][2];
    const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
    const ord = cx * N[0] + cy * N[1] + cz * N[2] >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    const b = buf(key); for (const i of ord) { b.p.push(P[i][0], P[i][1], P[i][2]); b.n.push(N[0], N[1], N[2]); b.uv.push(UV[i][0], UV[i][1]); }
  }
  function lbox(key, u0, u1, y0, y1, v0, v1, skip = '') {        // axis-aligned box, metre UVs; skip: faces to leave out
    if (u1 - u0 < 1e-4 || y1 - y0 < 1e-4 || v1 - v0 < 1e-4) return;
    if (!skip.includes('w')) q4(key, [[u0, y0, v0], [u0, y0, v1], [u0, y1, v1], [u0, y1, v0]], [-1, 0, 0], [[v0, y0], [v1, y0], [v1, y1], [v0, y1]]);
    if (!skip.includes('e')) q4(key, [[u1, y0, v1], [u1, y0, v0], [u1, y1, v0], [u1, y1, v1]], [1, 0, 0], [[v1, y0], [v0, y0], [v0, y1], [v1, y1]]);
    if (!skip.includes('n')) q4(key, [[u1, y0, v0], [u0, y0, v0], [u0, y1, v0], [u1, y1, v0]], [0, 0, -1], [[u1, y0], [u0, y0], [u0, y1], [u1, y1]]);
    if (!skip.includes('s')) q4(key, [[u0, y0, v1], [u1, y0, v1], [u1, y1, v1], [u0, y1, v1]], [0, 0, 1], [[u0, y0], [u1, y0], [u1, y1], [u0, y1]]);
    if (!skip.includes('t')) q4(key, [[u0, y1, v0], [u0, y1, v1], [u1, y1, v1], [u1, y1, v0]], [0, 1, 0], [[u0, v0], [u0, v1], [u1, v1], [u1, v0]]);
    if (!skip.includes('b')) q4(key, [[u0, y0, v0], [u1, y0, v0], [u1, y0, v1], [u0, y0, v1]], [0, -1, 0], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
  }
  function hpoly(key, contour, y, up = true) {                    // horizontal polygon (u, v) at height y, metre UVs
    const V2 = (p) => new THREE.Vector2(p[0], p[1]);
    const tris = THREE.ShapeUtils.triangulateShape(contour.map(V2), []);
    const b = buf(key);
    for (const t of tris) {
      let [i, j, k] = t; const A = contour[i], B = contour[j], Cc = contour[k];
      const cr = (B[0] - A[0]) * (Cc[1] - A[1]) - (B[1] - A[1]) * (Cc[0] - A[0]);
      if ((cr > 0) === up) [j, k] = [k, j];
      for (const q of [i, j, k]) { const p = contour[q]; b.p.push(p[0], y, p[1]); b.n.push(0, up ? 1 : -1, 0); b.uv.push(p[0], p[1]); }
    }
  }
  // a vertical wall along the segment a -> b (u, v) from the ground (sampled every <= 3 m, minus 0.5) up to y1; n = outward
  function wallSeg(key, a, b, y1, n, minBottom = -1e9) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.ceil(L / 3));
    for (let i = 0; i < k; i++) {
      const p = [a[0] + (b[0] - a[0]) * i / k, a[1] + (b[1] - a[1]) * i / k], q = [a[0] + (b[0] - a[0]) * (i + 1) / k, a[1] + (b[1] - a[1]) * (i + 1) / k];
      const yp = Math.max(minBottom, Math.min(gAt(p[0], p[1]), gAt(q[0], q[1])) - 0.5), s0 = L * i / k, s1 = L * (i + 1) / k;
      if (y1 - yp < 0.01) continue;
      q4(key, [[p[0], yp, p[1]], [q[0], yp, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]], [n[0], 0, n[1]], [[s0, yp], [s1, yp], [s1, y1], [s0, y1]]);
    }
  }
  // a thin prism (rod, handrail, round column) from A to B ([u, y, v]), radius r, m sides
  function rod(key, A, B, r, m = 4) {
    const d = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], L = Math.hypot(...d); if (L < 1e-4) return;
    const t = d.map((x) => x / L), up = Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], nz = (a) => { const l = Math.hypot(...a); return a.map((x) => x / l); };
    const e1 = nz(cr(t, up)), e2 = cr(t, e1);
    for (let i = 0; i < m; i++) {
      const a0 = (i + 0.5) * 2 * Math.PI / m, a1 = (i + 1.5) * 2 * Math.PI / m, am = (i + 1) * 2 * Math.PI / m;
      const o0 = e1.map((x, j) => (Math.cos(a0) * x + Math.sin(a0) * e2[j]) * r), o1 = e1.map((x, j) => (Math.cos(a1) * x + Math.sin(a1) * e2[j]) * r);
      const N = e1.map((x, j) => Math.cos(am) * x + Math.sin(am) * e2[j]);
      q4(key, [A.map((x, j) => x + o0[j]), A.map((x, j) => x + o1[j]), B.map((x, j) => x + o1[j]), B.map((x, j) => x + o0[j])], N, [[0, 0], [1, 0], [1, L], [0, L]]);
    }
  }
  // railing: a picket panel between two points at deck height y (or along a slope: ya at a, yb at b), 1.07 m tall, top rail
  function railing(a, b, ya, yb = ya) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.05) return;
    const n = [-(b[1] - a[1]) / L, 0, (b[0] - a[0]) / L], H = 1.07;
    q4('rail', [[a[0], ya, a[1]], [b[0], yb, b[1]], [b[0], yb + H, b[1]], [a[0], ya + H, a[1]]], n, [[0, 0], [L, 0], [L, 1], [0, 1]]);
    rod('white', [a[0], ya + H, a[1]], [b[0], yb + H, b[1]], 0.035, 4);
  }

  // ================================================================ the base
  const segs = BASE.map((p, i) => [p, BASE[(i + 1) % BASE.length]]);
  const outward = (a, b) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[1] - a[1]) / L, -(b[0] - a[0]) / L]; };   // BASE runs clockwise seen from above (v south) -> right-hand normal is outward
  const isDavis = (a, b) => a[1] === 0.05 && b[1] === 0.05;
  hpoly('paver', BASE, T, true);                                          // the plaza deck
  for (const [a, b] of segs) {
    if (isDavis(a, b)) continue;
    if (!(a[1] === VS && b[1] === VS)) wallSeg('conc', a, b, T - 0.35, outward(a, b));   // the old board-marked concrete
    const n = outward(a, b), L = Math.hypot(b[0] - a[0], b[1] - a[1]);  // the slab edge: a white fascia, 2 cm proud
    q4('panel', [[a[0] + n[0] * 0.04, T - 0.42, a[1] + n[1] * 0.04], [b[0] + n[0] * 0.04, T - 0.42, b[1] + n[1] * 0.04], [b[0] + n[0] * 0.04, T + 0.01, b[1] + n[1] * 0.04], [a[0] + n[0] * 0.04, T + 0.01, a[1] + n[1] * 0.04]], [n[0], 0, n[1]], [[0, 0], [L, 0], [L, 0.43], [0, 0.43]]);
    q4('panel', [[a[0] + n[0] * 0.04, T - 0.42, a[1] + n[1] * 0.04], [b[0] + n[0] * 0.04, T - 0.42, b[1] + n[1] * 0.04], [b[0], T - 0.42, b[1]], [a[0], T - 0.42, a[1]]], [0, -1, 0], [[0, 0], [L, 0], [L, 0.04], [0, 0.04]]);
  }
  // a storefront bay with depth: glass set back RB between pier faces, a sill, mullions every 1.3 m, a head (soffit)
  const storeBay = (u0, u1, y0, y1, v, RB, door = false) => {
    q4(R() < litP ? 'store_on' : 'store_off', [[u0, y0, v - RB], [u1, y0, v - RB], [u1, y1, v - RB], [u0, y1, v - RB]], [0, 0, 1], [[(u0 - 2.4) / 5.2, (y0 - G2) / 3.3], [(u1 - 2.4) / 5.2, (y0 - G2) / 3.3], [(u1 - 2.4) / 5.2, (y1 - G2) / 3.3], [(u0 - 2.4) / 5.2, (y1 - G2) / 3.3]]);
    q4('conc', [[u0, y1, v - RB], [u1, y1, v - RB], [u1, y1, v], [u0, y1, v]], [0, -1, 0], [[u0, 0], [u1, 0], [u1, RB], [u0, RB]]);   // head soffit
    lbox('steel', u0, u1, y0 - 0.02, y0 + 0.1, v - RB, v - RB + 0.12, 'b');                                                         // sill
    const np = Math.max(1, Math.round((u1 - u0) / 1.3));
    for (let i = 1; i < np; i++) { const u = u0 + (u1 - u0) * i / np; lbox('steel', u - 0.035, u + 0.035, y0, y1, v - RB, v - RB + 0.1, 'bt'); }
    lbox('steel', u0, u1, y0 + 2.55, y0 + 2.62, v - RB, v - RB + 0.09, 'b');                                                         // transom
    if (door) {                                                                                                                      // a pair of glass doors: dark frames, push bars
      const um = (u0 + u1) / 2;
      for (const [d0, d1] of [[um - 1.2, um], [um, um + 1.2]]) {
        lbox('dark', d0, d0 + 0.06, y0, y0 + 2.5, v - RB, v - RB + 0.12, 'bt'); lbox('dark', d1 - 0.06, d1, y0, y0 + 2.5, v - RB, v - RB + 0.12, 'bt');
        lbox('dark', d0, d1, y0 + 2.44, y0 + 2.5, v - RB, v - RB + 0.12, 'b'); lbox('dark', d0, d1, y0, y0 + 0.12, v - RB, v - RB + 0.12, 'b');
        lbox('steel', d0 + 0.15, d1 - 0.15, y0 + 1.0, y0 + 1.05, v - RB + 0.12, v - RB + 0.18);
      }
    }
  };
  // south face, west part (u -5.8 .. 19): board-marked concrete, ivy over the parapet, the lower window band (rendering)
  {
    const g0 = Math.min(gAt(-5.8, VS + 0.6), gAt(19, VS + 0.6));
    wallSeg('conc', [19.0, VS], [-5.8, VS], T - 0.42, [0, 1]);
    q4('ivy', [[-5.8, T - 1.9, VS + 0.09], [19.0, T - 1.9, VS + 0.09], [19.0, T + 0.25, VS + 0.09], [-5.8, T + 0.25, VS + 0.09]], [0, 0, 1], [[0, 0], [24.8, 0], [24.8, 2.15], [0, 2.15]]);
    for (const [u0, u1] of [[-3.6, 1.6], [2.8, 8.0], [9.2, 14.4]]) {
      const gb = Math.max(g0, Math.min(gAt(u0, VS + 0.6), gAt(u1, VS + 0.6))) + 0.15;
      lbox('conc', u0 - 0.3, u1 + 0.3, gb - 0.15, gb, VS - 0.3, VS + 0.2, 'b');                     // a sill ledge
      storeBay(u0, u1, gb, Math.min(gb + 2.7, T - 2.0), VS + 0.01, 0.3);
      for (const u of [u0, u1]) q4('conc', [[u, gb, VS - 0.29], [u, gb, VS + 0.01], [u, Math.min(gb + 2.7, T - 2.0), VS + 0.01], [u, Math.min(gb + 2.7, T - 2.0), VS - 0.29]], [u === u0 ? 1 : -1, 0, 0], [[0, 0], [0.3, 0], [0.3, 2.7], [0, 2.7]]);
    }
  }
  // south face, east part (u 19 .. 60.2): the level-2 storefront set 0.45 m back between concrete piers (one per bay), the
  // white aluminium band with the name, a slim entrance canopy over the doors (open_ribbon)
  {
    const RB = 0.45, top = G2 + 3.3;
    const piers = [19.0]; for (let k = 4; GRID(k) < 60.0; k++) piers.push(GRID(k)); piers.push(60.2);
    for (let i = 0; i < piers.length; i++) {
      const u = piers[i], w0 = i === 0 ? 19.0 : u - 0.3, w1 = i === piers.length - 1 ? 60.2 : u + 0.3;
      lbox('conc', w0, w1, Math.min(gAt(u, VS), G2) - 0.5, top, VS - RB, VS, 'tb');
      if (i < piers.length - 1) {
        const a = w1, b = (i + 1 === piers.length - 1 ? 60.2 : piers[i + 1] - 0.3), ga = Math.max(G2 - 0.1, Math.min(gAt(a, VS + 0.5), gAt(b, VS + 0.5)));
        storeBay(a, b, ga, top, VS, RB, a < 41.4 && b > 41.4);   // the doors: the bay between GRID(7) and GRID(8)
      }
    }
    lbox('panel', 19.0, 60.2, top, T - 0.42, VS - 0.05, VS + 0.05, 'b');                        // the white band
    for (let u = 22.0; u < 60; u += 3.0) lbox('steel', u - 0.01, u + 0.01, top, T - 0.42, VS + 0.05, VS + 0.06, 'b');   // panel joints
    q4('letters', [[35.4, top + 0.3, VS + 0.08], [47.4, top + 0.3, VS + 0.08], [47.4, top + 1.05, VS + 0.08], [35.4, top + 1.05, VS + 0.08]], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    lbox('panel', 37.6, 45.2, top - 0.3, top - 0.1, VS, VS + 1.6);                              // the entrance canopy
    for (const u of [38.6, 44.2]) lbox('steel', u - 0.02, u + 0.02, top - 0.1, top + 0.9, VS + 1.45, VS + 1.5, 'b');   // its hangers
    for (const u of [36.8, 46.0]) lbox('lamp', u - 0.25, u + 0.25, top - 0.55, top - 0.42, VS + 0.02, VS + 0.18);      // wall lights
  }
  // the east face (Bechtel Drive): the level-2 windows south of the east stair, in reveals
  for (let v = 22.0; v < VS - 2; v += 5.2) {
    const v1 = Math.min(v + 4.4, VS - 1.5), g = Math.max(gAt(60.4, v), gAt(60.4, v1)) + 0.2, y1 = Math.min(g + 2.8, T - 1.0);
    q4(R() < litP ? 'store_on' : 'store_off', [[60.0, g, v1], [60.0, g, v], [60.0, y1, v], [60.0, y1, v1]], [1, 0, 0], [[0, 0], [(v1 - v) / 5.2, 0], [(v1 - v) / 5.2, (y1 - g) / 3.3], [0, (y1 - g) / 3.3]]);
    q4('conc', [[60.0, y1, v], [60.0, y1, v1], [60.2, y1, v1], [60.2, y1, v]], [0, -1, 0], [[0, 0], [1, 0], [1, 0.2], [0, 0.2]]);
    q4('conc', [[60.0, g, v1], [60.0, g, v], [60.2, g, v], [60.2, g, v1]], [0, 1, 0], [[0, 0], [1, 0], [1, 0.2], [0, 0.2]]);
    q4('conc', [[60.0, g, v], [60.2, g, v], [60.2, y1, v], [60.0, y1, v]], [0, 0, 1], [[0, 0], [0.2, 0], [0.2, 2.8], [0, 2.8]]);
    q4('conc', [[60.2, g, v1], [60.0, g, v1], [60.0, y1, v1], [60.2, y1, v1]], [0, 0, -1], [[0, 0], [0.2, 0], [0.2, 2.8], [0, 2.8]]);
    for (let k = 1; k < 3; k++) { const vv = v + (v1 - v) * k / 3; lbox('steel', 60.0, 60.1, g, y1, vv - 0.035, vv + 0.035, 'bt'); }
  }

  // ---------------------------------------------------------------- plaza edges: concrete curb + white picket railing (posts every
  // 2.4 m), left open where a stair or a neighbouring deck lands (DECK_OPEN, see the header)
  {
    const OPEN = { west: [-6.4, -3.9], south: [15.6, 19.0], east: [60.2, 62.4] };
    const curbRail = (a, b) => {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = outward(a, b), inn = [-n[0] * 0.2, -n[1] * 0.2];
      const A = [a[0] + inn[0], a[1] + inn[1]], B = [b[0] + inn[0], b[1] + inn[1]];
      const P = (p, y, o) => [p[0] - n[0] * o, y, p[1] - n[1] * o];
      q4('conc', [P(a, T, -0.02), P(b, T, -0.02), P(b, T + 0.2, -0.02), P(a, T + 0.2, -0.02)], [n[0], 0, n[1]], [[0, 0], [L, 0], [L, 0.2], [0, 0.2]]);
      q4('conc', [P(b, T, 0.3), P(a, T, 0.3), P(a, T + 0.2, 0.3), P(b, T + 0.2, 0.3)], [-n[0], 0, -n[1]], [[0, 0], [L, 0], [L, 0.2], [0, 0.2]]);
      q4('conc', [P(a, T + 0.2, -0.02), P(b, T + 0.2, -0.02), P(b, T + 0.2, 0.3), P(a, T + 0.2, 0.3)], [0, 1, 0], [[0, 0], [L, 0], [L, 0.3], [0, 0.3]]);
      railing(A, B, T + 0.2);
      for (let s = 0; s <= L + 1e-6; s += Math.max(L / Math.ceil(L / 2.4), 0.5)) { const t = s / L; rod('white', [A[0] + (B[0] - A[0]) * t, T + 0.2, A[1] + (B[1] - A[1]) * t], [A[0] + (B[0] - A[0]) * t, T + 1.27, A[1] + (B[1] - A[1]) * t], 0.03, 4); }
    };
    for (const [a, b] of segs) {
      if (isDavis(a, b)) continue;
      if (a[0] === -0.3 && b[0] === -0.3) continue;                      // against Davis Hall's west end
      if (a[1] === -6.4 && b[1] === -6.4) continue;                      // DECK_OPEN.north: the "front" deck lands here
      if (a[0] === 62.4 && b[0] === 62.4) continue;                      // DECK_OPEN.ne: the "back" deck lands here
      let cuts = [];
      if (a[0] === -5.8 && b[0] === -5.8) cuts = [OPEN.west];
      if (a[1] === VS && b[1] === VS) cuts = [OPEN.south];
      if (a[1] === 8 && b[1] === 8) cuts = [OPEN.east];
      const alongU = a[1] === b[1], s0 = alongU ? a[0] : a[1], s1 = alongU ? b[0] : b[1], fixed = alongU ? a[1] : a[0];
      const lo = Math.min(s0, s1), hi = Math.max(s0, s1), pieces = []; let s = lo;
      for (const [c0, c1] of cuts.sort((x, y) => x[0] - y[0])) { if (c0 > s) pieces.push([s, c0]); s = Math.max(s, c1); }
      if (hi > s) pieces.push([s, hi]);
      for (const [p0, p1] of pieces) {
        const [q0, q1] = s1 > s0 ? [p0, p1] : [p1, p0];
        curbRail(alongU ? [q0, fixed] : [fixed, q0], alongU ? [q1, fixed] : [fixed, q1]);
      }
    }
  }

  // ---------------------------------------------------------------- planters along Davis Hall (OSM man_made=planter)
  for (const [u0, u1] of PLANTERS) {
    lbox('conc', u0, u1, T, T + 0.55, 5.3, 8.3, 'bt');
    lbox('conc', u0, u1, T + 0.5, T + 0.6, 5.3, 5.55, 'b'); lbox('conc', u0, u1, T + 0.5, T + 0.6, 8.05, 8.3, 'b');
    lbox('conc', u0, u0 + 0.25, T + 0.5, T + 0.6, 5.55, 8.05, 'b'); lbox('conc', u1 - 0.25, u1, T + 0.5, T + 0.6, 5.55, 8.05, 'b');
    hpoly('soil', [[u0 + 0.25, 5.55], [u1 - 0.25, 5.55], [u1 - 0.25, 8.05], [u0 + 0.25, 8.05]], T + 0.45);
    for (let u = u0 + 0.9; u < u1 - 0.5; u += 1.35 + R() * 0.4) {
      const sh = new THREE.IcosahedronGeometry(0.55 + R() * 0.25, 0).toNonIndexed(); sh.scale(1, 0.8, 1); sh.translate(u, T + 0.85, 6.8 + (R() - 0.5) * 0.6); sh.computeVertexNormals();
      const pa = sh.attributes.position, na = sh.attributes.normal, b = buf('plant');
      for (let i = 0; i < pa.count; i++) { b.p.push(pa.getX(i), pa.getY(i), pa.getZ(i)); b.n.push(na.getX(i), na.getY(i), na.getZ(i)); b.uv.push(0, 0); }
    }
  }
  // cafe tables on the plaza's west part and south-east corner (renderings, OSM outdoor_seating): round tops on a stem, four chairs
  for (const [u, v] of [[-2.5, 18], [-2.5, 23], [-2.5, 28], [-2.5, 33], [1.0, 20.5], [1.0, 25.5], [1.0, 30.5], [55.5, 44.0], [50.5, 44.0], [10.5, 44.2]]) {
    rod('dark', [u, T, v], [u, T + 0.72, v], 0.04, 4); lbox('dark', u - 0.25, u + 0.25, T, T + 0.03, v - 0.25, v + 0.25, 'b');
    rod('white', [u, T + 0.72, v], [u, T + 0.75, v], 0.4, 8);
    for (const [du, dv] of [[0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]]) {
      const cu = u + du, cv = v + dv;
      lbox('dark', cu - 0.22, cu + 0.22, T + 0.43, T + 0.47, cv - 0.22, cv + 0.22);
      for (const [a, b] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) lbox('dark', cu + a - 0.015, cu + a + 0.015, T, T + 0.43, cv + b - 0.015, cv + b + 0.015, 'bt');
      const bk = [du, dv].map((x) => Math.sign(x) * 0.2); lbox('dark', cu + bk[0] - (bk[0] ? 0.015 : 0.22), cu + bk[0] + (bk[0] ? 0.015 : 0.22), T + 0.47, T + 0.85, cv + bk[1] - (bk[1] ? 0.015 : 0.22), cv + bk[1] + (bk[1] ? 0.015 : 0.22));
    }
  }
  // benches on the plaza: concrete blocks with wooden slat tops
  for (const [u, v] of [[30, 45.2], [36, 45.2], [5, 45.2], [-4.6, 12], [-4.6, 5]]) {
    const along = v > 35; const [hu, hv] = along ? [1.0, 0.25] : [0.25, 1.0];
    lbox('conc', u - hu, u + hu, T, T + 0.38, v - hv, v + hv, 'b');
    for (let k = 0; k < 5; k++) { const o = -0.2 + k * 0.1; if (along) lbox('wood', u - hu, u + hu, T + 0.38, T + 0.45, v + o - 0.04, v + o + 0.04, 'b'); else lbox('wood', u + o - 0.04, u + o + 0.04, T + 0.38, T + 0.45, v - hv, v + hv, 'b'); }
  }

  // ================================================================ the pavilion
  const [U0, U1, V0, V1] = BOX;
  // glass faces: per bay and storey, lit / unlit; tile = one 5.2 m bay x one storey
  const face = (a, b, n, s0) => {           // a, b: [u, v] ends; s0: texture origin along the face
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), nb = a[1] === b[1] ? 9 : 5;
    for (let i = 0; i < nb; i++) for (const [y0, y1, top] of [[T, F4, false], [F4, CB, true]]) {
      const p = [a[0] + (b[0] - a[0]) * i / nb, a[1] + (b[1] - a[1]) * i / nb], q = [a[0] + (b[0] - a[0]) * (i + 1) / nb, a[1] + (b[1] - a[1]) * (i + 1) / nb];
      const on = R() < litP, key = !on && (NIGHT || DUSK) ? 'cur_off' : top ? 'cur2_on' : 'cur_on';
      const uA = (s0 + L * i / nb) / 5.2 * 5.2, uB = (s0 + L * (i + 1) / nb);
      q4(key, [[p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]], [n[0], 0, n[1]], [[uA, 0], [uB, 0], [uB, 1], [uA, 1]]);
    }
  };
  // real mullions (white, 7 x 16 cm, 4 per bay), a transom at door-head height, the floor joint, on every face
  const mullions = (a, b, n) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), nb = a[1] === b[1] ? 9 : 5, np = nb * 4, d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    for (let i = 1; i < np; i++) {
      if (i % 4 === 0) continue;                                    // the bay lines carry the box columns
      const c = [a[0] + (b[0] - a[0]) * i / np + n[0] * 0.08, a[1] + (b[1] - a[1]) * i / np + n[1] * 0.08];
      lbox('white', c[0] - Math.abs(d[0]) * 0.035 - Math.abs(n[0]) * 0.08, c[0] + Math.abs(d[0]) * 0.035 + Math.abs(n[0]) * 0.08, T + 0.12, CB, c[1] - Math.abs(d[1]) * 0.035 - Math.abs(n[1]) * 0.08, c[1] + Math.abs(d[1]) * 0.035 + Math.abs(n[1]) * 0.08, 'bt');
    }
    for (const y of [T + 3.0, F4 + 3.0]) {
      const p0 = [a[0] + n[0] * 0.05, a[1] + n[1] * 0.05], p1 = [b[0] + n[0] * 0.05, b[1] + n[1] * 0.05];
      lbox('white', Math.min(p0[0], p1[0]) - Math.abs(n[0]) * 0.05, Math.max(p0[0], p1[0]) + Math.abs(n[0]) * 0.05, y, y + 0.08, Math.min(p0[1], p1[1]) - Math.abs(n[1]) * 0.05, Math.max(p0[1], p1[1]) + Math.abs(n[1]) * 0.05, '');
    }
  };
  // entrance doors in the glass (pairs of glass doors with dark frames and push bars): south face centre bay, west face's south
  // bay (som_094: the door with the name over it), north face towards Davis Hall
  const doorPair = (c, n, d) => {                                   // c: centre on the face, n: outward, d: along the face
    const P = (s, t) => [c[0] + d[0] * s + n[0] * t, c[1] + d[1] * s + n[1] * t];
    const box = (s0, s1, y0, y1, t0, t1) => { const A = P(s0, t0), B = P(s1, t1); lbox('dark', Math.min(A[0], B[0]), Math.max(A[0], B[0]), y0, y1, Math.min(A[1], B[1]), Math.max(A[1], B[1]), 'b'); };
    for (const s of [-1.25, -0.03, 1.19]) box(s, s + 0.06, T, T + 2.6, 0.0, 0.14);
    box(-1.25, 1.25, T + 2.54, T + 2.62, 0.0, 0.14);
    for (const s of [-0.95, 0.15]) { const A = P(s, 0.2), B = P(s + 0.8, 0.2); rod('steel', [A[0], T + 1.05, A[1]], [B[0], T + 1.05, B[1]], 0.025, 4); }
    const A = P(-1.6, 0), B = P(1.6, 1.4); lbox('panel', Math.min(A[0], B[0]), Math.max(A[0], B[0]), T + 2.9, T + 3.05, Math.min(A[1], B[1]), Math.max(A[1], B[1]));   // a slim canopy
  };
  doorPair([(GRID(5) + GRID(6)) / 2, V1], [0, 1], [1, 0]);
  doorPair([U0, V1 - 2.9], [-1, 0], [0, 1]);
  doorPair([(GRID(5) + GRID(6)) / 2, V0], [0, -1], [1, 0]);
  q4('letters', [[U0 - 0.17, T + 3.15, V1 - 0.6], [U0 - 0.17, T + 3.15, V1 - 5.2], [U0 - 0.17, T + 3.43, V1 - 5.2], [U0 - 0.17, T + 3.43, V1 - 0.6]], [-1, 0, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
  mullions([U0, V1], [U1, V1], [0, 1]); mullions([U1, V0], [U0, V0], [0, -1]); mullions([U0, V0], [U0, V1], [-1, 0]); mullions([U1, V1], [U1, V0], [1, 0]);
  face([U0, V1], [U1, V1], [0, 1], 0);        // south
  face([U1, V0], [U0, V0], [0, -1], 0);       // north
  face([U0, V0], [U0, V1], [-1, 0], 0);       // west
  face([U1, V1], [U1, V0], [1, 0], 0);        // east
  // the white slab band at the upper floor and a base sill, all round; 
  lbox('panel', U0 - 0.12, U1 + 0.12, F4 - 0.2, F4 + 0.55, V0 - 0.12, V1 + 0.12);
  lbox('panel', U0 - 0.06, U1 + 0.06, T, T + 0.12, V0 - 0.06, V1 + 0.06, 'b');
  // white box columns at every bay line on the glass, and the V tension rods in front of the glass
  const ring = [];
  for (let k = 1; k <= 10; k++) { ring.push([GRID(k), V1, [0, 1]]); ring.push([GRID(k), V0, [0, -1]]); }
  for (let j = 0; j <= 5; j++) { const v = V0 + (V1 - V0) * j / 5; if (j > 0 && j < 5) { ring.push([U0, v, [-1, 0]]); ring.push([U1, v, [1, 0]]); } }
  for (const [u, v, n] of ring) lbox('white', u - 0.2 + n[0] * 0.22, u + 0.2 + n[0] * 0.22, T, CB, v - 0.2 + n[1] * 0.22, v + 0.2 + n[1] * 0.22, 'b');
  const vRods = (a, b, n) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), nb = a[1] === b[1] ? 9 : 5, off = 0.45;
    for (let i = 0; i < nb; i++) {
      const P = (t, y) => [a[0] + (b[0] - a[0]) * t + n[0] * off, y, a[1] + (b[1] - a[1]) * t + n[1] * off];
      const t0 = i / nb, t1 = (i + 1) / nb, tm = (t0 + t1) / 2;
      rod('steel', P(t0, CB - 0.1), P(tm, F4 + 0.6), 0.022, 3); rod('steel', P(t1, CB - 0.1), P(tm, F4 + 0.6), 0.022, 3);
      rod('steel', P(t0, F4 - 0.25), P(tm, T + 0.4), 0.022, 3); rod('steel', P(t1, F4 - 0.25), P(tm, T + 0.4), 0.022, 3);
    }
  };
  vRods([U0, V1], [U1, V1], [0, 1]); vRods([U1, V0], [U0, V0], [0, -1]); vRods([U0, V0], [U0, V1], [-1, 0]); vRods([U1, V1], [U1, V0], [1, 0]);
  // the canopy: white membrane on top, white aluminium fascia, louvred soffit with downlights
  {
    const [a0, a1, b0, b1] = CAN;
    hpoly('roof', [[a0, b0], [a1, b0], [a1, b1], [a0, b1]], RT, true);
    hpoly('louvre', [[a0, b0], [a1, b0], [a1, b1], [a0, b1]], CB, false);
    lbox('panel', a0, a1, CB, RT, b0, b1, 'tb');
    q4('letters', [[24.0, CB + 0.02, b1 + 0.03], [36.0, CB + 0.02, b1 + 0.03], [36.0, CB + 0.63, b1 + 0.03], [24.0, CB + 0.63, b1 + 0.03]], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);   // the name on the canopy's south fascia
    lbox('white', a0 - 0.05, a1 + 0.05, RT - 0.02, RT + 0.12, b0 - 0.05, b0 + 0.25, 'b'); lbox('white', a0 - 0.05, a1 + 0.05, RT - 0.02, RT + 0.12, b1 - 0.25, b1 + 0.05, 'b');
    lbox('white', a0 - 0.05, a0 + 0.25, RT - 0.02, RT + 0.12, b0, b1, 'b'); lbox('white', a1 - 0.25, a1 + 0.05, RT - 0.02, RT + 0.12, b0, b1, 'b');
    // the round columns at the canopy's edge
    const cols = [];
    for (let k = 0; k <= 11; k++) for (const v of CROWS) cols.push([GRID(k), v]);
    for (let j = 1; j < 6; j++) { const v = CROWS[0] + (CROWS[1] - CROWS[0]) * j / 6; cols.push([GRID(0), v]); cols.push([GRID(11), v]); }
    for (const [u, v] of cols) {
      rod('white', [u, T, v], [u, CB, v], 0.2, 8);
      lbox('white', u - 0.28, u + 0.28, CB - 0.25, CB, v - 0.28, v + 0.28, 't');            // cap plate
      lbox('steel', u - 0.3, u + 0.3, T, T + 0.04, v - 0.3, v + 0.3, 'b');                  // base plate
      for (const [du, dv] of [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]]) lbox('steel', u + du - 0.03, u + du + 0.03, T + 0.04, T + 0.08, v + dv - 0.03, v + dv + 0.03, 'b');   // anchor nuts
    }
    // the canopy's edge beams over the column lines (white, 0.55 m deep) and the cross girders to the box (photos: the soffit is ribbed)
    for (const v of CROWS) lbox('white', a0 + 0.3, a1 - 0.3, CB - 0.55, CB, v - 0.18, v + 0.18, 't');
    for (const u of [GRID(0), GRID(11)]) lbox('white', u - 0.18, u + 0.18, CB - 0.55, CB, b0 + 0.3, b1 - 0.3, 't');
    for (let k = 0; k <= 11; k++) { lbox('white', GRID(k) - 0.12, GRID(k) + 0.12, CB - 0.4, CB, b0 + 0.3, BOX[2], 't'); lbox('white', GRID(k) - 0.12, GRID(k) + 0.12, CB - 0.4, CB, BOX[3], b1 - 0.3, 't'); }
    for (let j = 0; j <= 5; j++) { const v = BOX[2] + (BOX[3] - BOX[2]) * j / 5; lbox('white', a0 + 0.3, BOX[0], CB - 0.4, CB, v - 0.12, v + 0.12, 't'); lbox('white', BOX[1], a1 - 0.3, CB - 0.4, CB, v - 0.12, v + 0.12, 't'); }
    // the canopy's outer fascia: a reveal line and a drip edge
    lbox('steel', a0 - 0.02, a1 + 0.02, CB + 0.28, CB + 0.31, b0 - 0.02, b1 + 0.02, 'tb');
    // roof seams over the bays (a raised batten every 5.2 m), the clerestory over the atrium, a louvred plant screen
    for (let k = 0; k <= 11; k++) lbox('white', GRID(k) - 0.06, GRID(k) + 0.06, RT, RT + 0.06, b0 + 0.3, b1 - 0.3, 'b');
    const [cu0, cu1, cv0, cv1] = [GRID(4), GRID(7), 20.4, 31.8], CH = 1.7;
    for (const [a, b, n] of [[[cu0, cv1], [cu1, cv1], [0, 1]], [[cu1, cv0], [cu0, cv0], [0, -1]], [[cu0, cv0], [cu0, cv1], [-1, 0]], [[cu1, cv1], [cu1, cv0], [1, 0]]]) {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      q4('cur2_on', [[a[0], RT, a[1]], [b[0], RT, b[1]], [b[0], RT + CH, b[1]], [a[0], RT + CH, a[1]]], [n[0], 0, n[1]], [[0, 0.15], [L, 0.15], [L, 0.62], [0, 0.62]]);
    }
    lbox('panel', cu0 - 0.4, cu1 + 0.4, RT + CH, RT + CH + 0.35, cv0 - 0.4, cv1 + 0.4);
    lbox('steel', GRID(8) + 0.6, GRID(10) - 0.6, RT, RT + 2.0, 23.0, 32.0, 'b');
    lbox('white', GRID(8) + 0.5, GRID(10) - 0.5, RT + 2.0, RT + 2.12, 22.9, 32.1, 'b');
    for (let u = GRID(8) + 1.0; u < GRID(10) - 1.0; u += 0.6) lbox('dark', u, u + 0.06, RT + 0.3, RT + 1.8, 22.93, 22.99, 'b');   // louvres of the plant screen
    // rooftop units and the clerestory's maintenance walk (aerial: small grey boxes on the white roof)
    for (const [u, v, w, d, h] of [[12, 16, 2.4, 1.6, 1.3], [12, 21, 2.4, 1.6, 1.3], [46, 15, 3.0, 2.0, 1.5], [18, 36, 1.4, 1.4, 0.9], [44, 37, 1.4, 1.4, 0.9]]) {
      lbox('steel', u - w / 2, u + w / 2, RT, RT + h, v - d / 2, v + d / 2, 'b');
      lbox('dark', u - w / 2 + 0.2, u + w / 2 - 0.2, RT + h, RT + h + 0.05, v - d / 2 + 0.2, v + d / 2 - 0.2, 'b');
    }
    for (const u of [cu0 - 1.2, cu1 + 1.2]) lbox('steel', u - 0.4, u + 0.4, RT, RT + 0.08, cv0, cv1, 'b');
  }

  // ================================================================ stairs (concrete flights, landings every 14 risers)
  const stairInfo = [];
  for (const s of STAIRS) {
    // the ground at the foot: walk out until the treads reach the ground
    const at = (d, c) => (s.axis === 'u' ? [s.s0 + s.dir * d, c] : [c, s.s0 + s.dir * d]);
    const gFoot = (d) => Math.max(gAt(...at(d, s.a0)), gAt(...at(d, s.a1)), gAt(...at(d, (s.a0 + s.a1) / 2)));
    let n = Math.round((T - 52.2) / RISE);
    for (let it = 0; it < 4; it++) n = Math.max(0, Math.min(40, Math.round((T - gFoot(stairLen(Math.max(n, 1)) + 0.3)) / RISE)));
    if (n < 2) { stairInfo.push({ id: s.id, risers: n, skipped: true }); continue; }
    if (s.land) {                                                    // a landing at terrace level between the deck's opening and the top step
      const [l0, l1] = s.land, gl = Math.min(gAt(l0, s.a1), gAt(l1, s.a1)) - 0.4;
      lbox('conc', l0, l1, gl, T, s.a0 - 0.1, s.a1, 'tn');
      hpoly('paver', [[l0, s.a0 - 0.1], [l1, s.a0 - 0.1], [l1, s.a1], [l0, s.a1]], T, true);
      railing([l0 + 0.12, s.a0 - 0.1], [l0 + 0.12, s.a1 - 0.12], T); railing([l0 + 0.12, s.a1 - 0.12], [l1, s.a1 - 0.12], T);
    }
    const rise = (T - gFoot(stairLen(n) + 0.3)) / n;
    let d = 0, y = T;
    const prof = [];                                                 // [d0, d1, yTop] of each tread / landing
    for (let i = 1; i <= n; i++) {
      y = T - i * rise;
      prof.push([d, d + TREAD, y]); d += TREAD;
      if (i % PER_FLIGHT === 0 && i < n) { prof.push([d, d + LAND, y]); d += LAND; }
    }
    // treads as solid blocks down to the ground; their cheeks closed by concrete side walls
    for (const [d0, d1, yt] of prof) {
      const [p, q] = [at(d0, s.a0), at(d1, s.a1)], u0 = Math.min(p[0], q[0]), u1 = Math.max(p[0], q[0]), v0 = Math.min(p[1], q[1]), v1 = Math.max(p[1], q[1]);
      const gb = Math.min(gAt(u0, v0), gAt(u1, v1)) - 0.4;
      lbox('conc', u0, u1, gb, yt, v0, v1, s.axis === 'u' ? 'ns' : 'we');
    }
    // the side walls (stepped tops 0.15 over the treads) with a picket railing and handrail along the slope
    for (const c of [s.a0, s.a1]) {
      const side = c === s.a0 ? -1 : 1, w = 0.2, c0 = side < 0 ? c - w : c, c1 = side < 0 ? c : c + w;
      for (const [d0, d1, yt] of prof) {
        const [p, q] = [at(d0, c0), at(d1, c1)], u0 = Math.min(p[0], q[0]), u1 = Math.max(p[0], q[0]), v0 = Math.min(p[1], q[1]), v1 = Math.max(p[1], q[1]);
        lbox('conc', u0, u1, Math.min(gAt(u0, v0), gAt(u1, v1)) - 0.4, yt + 0.15, v0, v1, 'b');
      }
      const cm = (c0 + c1) / 2;
      for (let i = 0; i < prof.length; i++) {
        const [d0, d1, yt] = prof[i], yp = i === 0 ? T : prof[i - 1][2];
        railing(at(d0, cm), at(d1, cm), yp + 0.15, yt + 0.15);
      }
    }
    stairInfo.push({ id: s.id, risers: n, rise: +rise.toFixed(3), length: +d.toFixed(2), foot: +gFoot(d).toFixed(2) });
  }

  // ---------------------------------------------------------------- meshes
  let tris = 0;
  for (const [k, b] of G) {
    if (!mats[k]) { console.warn('[grimes] no material', k); continue; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mats[k]); m.name = 'grimes_' + k;
    m.castShadow = !/^(cur|store|louvre|letters|ivy|lamp)/.test(k); m.receiveShadow = true;
    if (k === 'plant' || k === 'ivy') m.userData.noCollide = true;
    bldg.add(m); tris += b.p.length / 9;
  }
  if (NIGHT || DUSK) for (const [u, v] of [[16, 44], [45, 44]]) { const pl = new THREE.PointLight(0xffd8a8, NIGHT ? 16 : 8, 18, 1.6); pl.position.set(u, CB - 1.0, v); bldg.add(pl); }
  const info = { triangles: Math.round(tris), ms: Math.round(performance.now() - t0), calls: G.size, T, stairs: stairInfo };
  if (typeof window !== 'undefined') { window.__grimes = info; if (/lab\.html/.test(location.pathname)) console.log('[grimes] ' + JSON.stringify(info) + ' trees ' + JSON.stringify(window.__grimesTrees || null)); }
  root.userData.triangles = Math.round(tris);
  return root;
}
