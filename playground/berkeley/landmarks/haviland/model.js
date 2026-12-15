// Haviland Hall, UC Berkeley (John Galen Howard, 1924; School of Social Welfare; National Register 1982). Hand-built landmark
// (opus pass 1; sources and reasoning in opus/NOTES.md and opus/refs/INDEX.md).
// * A 21.9 x 52.9 m Beaux-Arts block (OSM way 24025038), long axis 17 deg east of south, cream cast stone / cement plaster:
//   a rusticated basement, two tall main storeys of six-over-six sash windows, a deep dentil cornice over a fret frieze, and an
//   attic storey of small windows between carved garland panels; red tile hipped roof behind the attic.
// * West front: the centre five bays framed by two ornament strips; in the middle, the grand stair (24 risers between concrete
//   cheek walls with pipe rails) up to a portico of two fluted columns on pedestals, the oak door under "HAVILAND HALL", and the
//   cast-iron balcony on the portico's entablature in front of the second-floor window.
// * Roof (Google aerial): a tile hip all round rising to flat decks over the two ends, and the big glazed hip skylight over the
//   middle (the old Education library's reading room), sunk between tile slopes; a few roof lights in the end slopes.
// * The ground falls ~4 m from the east (Starr Library side) to the west walk: the basement shows on the west, the north door
//   (accessible, at the basement level) and the two east doors are at grade.
// Local frame: u across (east-north-east), v along (south-south-east), y absolute; origin at the OSM north-west corner.
import * as THREE from 'three';
import { envGradient, envNight, rng, greekKeyTex, roofTileTex } from '../doe/tex.js?v=2';
import { ionicColumn } from '../doe/lib.js';
import { stoneTex, winTex, doorTex, railTex, panelTex, bandTex, nameTex, skyTex, grilleTex } from './tex.js?v=1';
import { splitTrees } from '../trees/model.js';

// ------------------------------------------------------------------ frame and plan
const ROT = Math.asin(0.2935);
const A0 = [-305.05, -207.25];
const EU = [Math.cos(ROT), -Math.sin(ROT)], EV = [Math.sin(ROT), Math.cos(ROT)];
const toWorld = (u, v) => [A0[0] + u * EU[0] + v * EV[0], A0[1] + u * EU[1] + v * EV[1]];
const W = 21.9, L = 52.9;
const FACES = [
  { id: 'N', a: [W, 0], d: [-1, 0], n: [0, -1], L: W },
  { id: 'W', a: [0, 0], d: [0, 1], n: [-1, 0], L: L },
  { id: 'S', a: [0, L], d: [1, 0], n: [0, 1], L: W },
  { id: 'E', a: [W, L], d: [0, -1], n: [1, 0], L: L },
];
const fp = (f, s, t) => [f.a[0] + f.d[0] * s + f.n[0] * t, f.a[1] + f.d[1] * s + f.n[1] * t];
// bays: long faces 4 + strip + 5 + strip + 4 (photos 000/001: five bays between the strips), ends 5 (assumed)
const LONG = [], ENDS = [];
for (let k = 0; k < 4; k++) LONG.push(1.6 + 3.7 * (k + 0.5));
for (let k = 0; k < 5; k++) LONG.push(17.6 + 3.54 * (k + 0.5));
for (let k = 0; k < 4; k++) LONG.push(36.5 + 3.7 * (k + 0.5));
for (let k = 0; k < 5; k++) ENDS.push(1.6 + 3.74 * (k + 0.5));
const STRIPS = [[16.4, 17.6], [35.3, 36.5]];
const MID = 26.45;                                               // the west door, the portico and the grand stair

// ------------------------------------------------------------------ levels (m, absolute)
const LAND = 37.4;                                               // the portico landing / door sill (top of the grand stair)
const BASE_T = 38.8, STR1 = 39.35;                               // the rusticated basement's top, the string course over it
const L1S = 40.2, L1H = 42.85, L2S = 44.45, L2H = 46.9;            // main-floor and second-floor window sills and heads
const ARCH = 47.2, FRZ = 47.55, BED = 48.0, CORO = 48.35, CTOP = 48.9;   // cornice: architrave, frieze, bed mould, corona, top
const ATT = CTOP, ATS = 49.35, ATH = 50.85, ATTOP = 51.4, EAVE = 51.6;    // attic wall, its windows, its top, the tile eave
const YR = 53.35, WELL = 52.85, GLR = 53.85;                     // roof plateau, the skylight well's floor, the skylight ridge
const BSILL = 36.05, BHEAD = 38.35;                              // basement windows

// ------------------------------------------------------------------ footprint / carving
const W_ = (p) => p.map(([u, v]) => toWorld(u, v));
const grown = (g) => [[-g, -g], [W + g, -g], [W + g, L + g], [-g, L + g]];
const STAIR_T = 2.3, NRISE = 28, GO = 0.33, STAIR_RUN = NRISE * GO;   // photo 000: about two dozen risers                       // the stair starts STAIR_T out from the wall
const STAIR_POLY = [[-STAIR_T - STAIR_RUN - 1.2, MID - 3.6], [0, MID - 3.6], [0, MID + 3.6], [-STAIR_T - STAIR_RUN - 1.2, MID + 3.6]];
export const footprint = W_(grown(1.2));
export const carveLayers = ['zone', 'props'];
export const carveAboveY = 34.6;
export const carveRegions = [
  { poly: W_(grown(7.0)), aboveY: 33.5, layers: ['zone'] },     // the old block's generic portico and balconies stuck out ~6 m
  { poly: W_(STAIR_POLY), aboveY: 32.0, layers: ['zone', 'props'] },
];

// ------------------------------------------------------------------ trees: hide the old trees that clip the building
const inPoly = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const segDist = (p, x, z) => { let m = 1e9; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); m = Math.min(m, Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz)); } return m; };
const BODY_W = W_(grown(0.9)), STAIR_W = W_([[-STAIR_T - STAIR_RUN - 0.3, MID - 2.9], [0, MID - 2.9], [0, MID + 2.9], [-STAIR_T - STAIR_RUN - 0.3, MID + 2.9]]);
export const SOLIDS = { body: BODY_W, stair: STAIR_W, top: EAVE };
function clipping(treesRoot) {
  const xs = BODY_W.map((p) => p[0]), zs = BODY_W.map((p) => p[1]);
  const { trees } = splitTrees(treesRoot, [Math.min(...xs) - 25, Math.max(...xs) + 20, Math.min(...zs) - 20, Math.max(...zs) + 20]), bad = [];
  for (const t of trees) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, y1 = -1e9;
    for (const { mesh, id } of t.parts) { const s = mesh.comps.get(id); x0 = Math.min(x0, s.mn[0]); x1 = Math.max(x1, s.mx[0]); z0 = Math.min(z0, s.mn[2]); z1 = Math.max(z1, s.mx[2]); y1 = Math.max(y1, s.mx[1]); }
    if (!isFinite(x0)) continue;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, r = Math.max(x1 - x0, z1 - z0) / 2 * 0.85;
    let hit = inPoly(BODY_W, t.x, t.z) || inPoly(BODY_W, cx, cz) || segDist(BODY_W, t.x, t.z) < 1.5 || segDist(BODY_W, cx, cz) < r * 0.8 + 0.3;
    hit = hit || inPoly(STAIR_W, t.x, t.z) || segDist(STAIR_W, t.x, t.z) < 0.8;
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
  window.__havilandTrees = { examined: n, clippingBefore: bad.length, clippingAfter: after, killed: bad.map((t) => [+t.x.toFixed(1), +t.z.toFixed(1)]) };
  return bad.length;
}

// ------------------------------------------------------------------ build
export async function build(THREE_, ctx) {
  const t0 = performance.now();
  const T = ctx.time || 'day', NIGHT = T === 'night', DUSK = T === 'dusk';
  const root = new THREE.Group(); root.name = 'haviland';
  const bldg = new THREE.Group(); bldg.position.set(A0[0], 0, A0[1]); bldg.rotation.y = ROT; root.add(bldg);
  const R = rng(1924);
  const gAt = (u, v) => { const [x, z] = toWorld(u, v); return ctx.sampleGround(x, z); };

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const LIFT = NIGHT ? 0 : DUSK ? 0.05 : 0.18, WARM = 0x3f3d38;
  const tiled = (t, ru, rv, ou = 0, ov = 0) => { t = t.clone(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(ru, rv); t.offset.set(ou, ov); t.needsUpdate = true; return t; };
  const CREAM = 0xf2ebdb;                                          // photos 000/001: sunlit ~ #e4ddcc, shade ~ #b5ae9c
  const stoneM = (rust, seed, col, k = 1) => std({ map: tiled(stoneTex(rust, seed), 1 / 2, 1 / 2), color: col, roughness: 0.93, emissive: WARM, emissiveIntensity: LIFT * k });
  const mats = {
    wall: stoneM(false, 3, CREAM),
    rust: std({ map: tiled(stoneTex(true, 4), 1 / 2, 1 / 2, 0, -((BASE_T / 2) % 1)), color: 0xece5d4, roughness: 0.95, emissive: WARM, emissiveIntensity: LIFT }),
    side: stoneM(false, 5, 0xdcd6ca, 0.7),
    trim: stoneM(false, 7, 0xf8f5ee),
    att: stoneM(false, 9, 0xf5f2ea),
    fret: std({ map: tiled(greekKeyTex(), 1 / 3.2, 1), color: 0xf4efe4, roughness: 0.9, emissive: WARM, emissiveIntensity: LIFT }),
    band: std({ map: tiled(bandTex(), 1 / 1.0, 1 / 1.0), color: 0xffffff, roughness: 0.93, emissive: WARM, emissiveIntensity: LIFT }),
    panel: std({ map: panelTex(), color: 0xffffff, roughness: 0.93, emissive: WARM, emissiveIntensity: LIFT }),
    name: std({ map: nameTex(), color: 0xffffff, roughness: 0.9, emissive: WARM, emissiveIntensity: LIFT }),
    tile: std({ map: tiled(roofTileTex(), 1 / 3, 1 / 3), color: 0xd8a088, roughness: 0.85 }),
    deck: std({ color: 0x8a5a42, roughness: 0.95 }),
    sashF: std({ color: 0xeeeae0, roughness: 0.6, emissive: WARM, emissiveIntensity: LIFT * 0.5 }),
    dark: std({ color: 0x2a2826, roughness: 0.6, metalness: 0.35 }),
    iron: std({ color: 0x34433d, roughness: 0.5, metalness: 0.55, envMap: env, envMapIntensity: 0.4 }),
    conc: std({ map: tiled(stoneTex(false, 13), 1 / 2, 1 / 2), color: 0xc8c3b8, roughness: 0.95, emissive: WARM, emissiveIntensity: LIFT * 0.6 }),
    brick: std({ color: 0xa0533e, roughness: 0.9 }),
    brickR: std({ color: 0x8a4434, roughness: 0.9 }),
    wood: std({ color: 0x5c3a1e, roughness: 0.6 }),
    bal: std({ map: railTex('balcony'), color: 0xffffff, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.5 }),
    grille: std({ map: tiled(grilleTex(), 1 / 1.4, 1 / 2.3), color: 0xffffff, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.4 }),
    plant: std({ color: 0x3f5a2e, roughness: 1, flatShading: true }),
    plant2: std({ color: 0x55703a, roughness: 1, flatShading: true }),
    lamp: std({ color: 0xf2ead8, emissive: 0xffd9a0, emissiveIntensity: NIGHT ? 2.4 : DUSK ? 1.3 : 0.05 }),
  };
  const EI = NIGHT ? 1.4 : DUSK ? 0.9 : 0.0;
  const glass = (day, on, lit, ei = 1) => std({ map: day, emissiveMap: on, emissive: lit ? 0xffffff : 0x000000, emissiveIntensity: lit ? EI * ei : 0, roughness: 0.2, metalness: 0.25, envMap: env, envMapIntensity: 0.5 });
  mats.win_off = glass(winTex({ n: 4, seed: 1 }), null, false);
  mats.win_on = glass(winTex({ n: 4, seed: 1 }), winTex({ n: 4, seed: 1, lit: true }), true);
  mats.awin_off = glass(winTex({ n: 4, seed: 5, rows: 1 }), null, false);
  mats.awin_on = glass(winTex({ n: 4, seed: 5, rows: 1 }), winTex({ n: 4, seed: 5, rows: 1, lit: true }), true);
  mats.door = glass(doorTex(false), doorTex(true), true, 0.7); mats.door.roughness = 0.55; mats.door.metalness = 0.1;
  mats.sky = glass(tiled(skyTex(false), 1 / 2, 1 / 2), tiled(skyTex(true), 1 / 2, 1 / 2), true, 0.6);
  const litP = 0.42;

  // ---------------------------------------------------------------- geometry buffers (building-local u / y / v)
  const Gb = new Map();
  const buf = (k) => { let b = Gb.get(k); if (!b) Gb.set(k, b = { p: [], n: [], uv: [] }); return b; };
  function q4(key, P, N, UV) {
    const ax = P[1][0] - P[0][0], ay = P[1][1] - P[0][1], az = P[1][2] - P[0][2], bx = P[2][0] - P[0][0], by = P[2][1] - P[0][1], bz = P[2][2] - P[0][2];
    const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
    const ord = cx * N[0] + cy * N[1] + cz * N[2] >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    const b = buf(key); for (const i of ord) { b.p.push(P[i][0], P[i][1], P[i][2]); b.n.push(N[0], N[1], N[2]); b.uv.push(UV[i][0], UV[i][1]); }
  }
  function tri(key, A, B, C, UV) {                                  // one triangle, normal from the winding (A, B, C counter-clockwise seen from outside)
    const ax = B[0] - A[0], ay = B[1] - A[1], az = B[2] - A[2], bx = C[0] - A[0], by = C[1] - A[1], bz = C[2] - A[2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const b = buf(key); for (const [P, T] of [[A, UV[0]], [B, UV[1]], [C, UV[2]]]) { b.p.push(...P); b.n.push(nx, ny, nz); b.uv.push(...T); }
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
  // a wall on a face plane with rectangular holes [s0, s1, y0, y1], reveals of depth rd
  function wallHoles(key, f, s0, s1, y0, y1, t, holes, rd = 0.3, revKey = 'side') {
    const hs = holes.filter((h) => h[3] > y0 && h[2] < y1 && h[1] > s0 && h[0] < s1).map((h) => [h[0], h[1], Math.max(h[2], y0), Math.min(h[3], y1)]);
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
  const glassAt = (f, h, t, pre = 'win') => {                       // one window of the atlas (4 variants), lit or not
    const k = Math.floor(R() * 4), on = R() < litP;
    frect(pre + '_' + (on ? 'on' : 'off'), f, h[0], h[1], h[2], h[3], t, [[k / 4 + 0.002, 0], [(k + 1) / 4 - 0.002, 1]]);
  };
  // the painted wood sash frame in depth: jambs, head, sill rail and the meeting rail, proud of the glass
  function sashFrame(f, h0, h1, y0, y1, t) {
    const tf = t - 0.01, to = t + 0.06, fw = 0.07;
    fbox('sashF', f, h0, h1, y1 - fw, y1, tf, to); fbox('sashF', f, h0, h1, y0, y0 + fw, tf, to);
    fbox('sashF', f, h0, h0 + fw, y0 + fw, y1 - fw, tf, to, 'tb'); fbox('sashF', f, h1 - fw, h1, y0 + fw, y1 - fw, tf, to, 'tb');
    const ym = (y0 + y1) / 2; fbox('sashF', f, h0 + fw, h1 - fw, ym - 0.04, ym + 0.04, tf, to + 0.03);
  }
  const gMinF = (f, s0, s1, t) => { let m = 1e9; for (let k = 0; k <= 8; k++) { const [u, v] = fp(f, s0 + (s1 - s0) * k / 8, t); m = Math.min(m, gAt(u, v)); } return m; };
  const info = (window.__havilandInfo = { doors: [] });
  const lights = [];

  // ================================================================ the four faces
  const STAIR_S = [MID - 2.75, MID + 2.75];
  for (const f of FACES) {
    const long = f.id === 'W' || f.id === 'E', bays = long ? LONG : ENDS;
    const yb = gMinF(f, 0, f.L, 0.3) - 0.6;
    const holes = [], aholes = [];
    for (const s of bays) {
      const portico = f.id === 'W' && Math.abs(s - MID) < 0.1;
      // doors: west portico; north door (accessible, basement level); two east doors at grade (OSM entrance nodes)
      const eDoor = f.id === 'E' && (Math.abs(s - (L - 42.05)) < 0.1 || Math.abs(s - (L - 14.55)) < 0.1);
      const nDoor = f.id === 'N' && Math.abs(s - W / 2) < 0.2;
      // basement window or door
      const [gu, gv] = fp(f, s, 0.6), gs = gAt(gu, gv);
      if (portico) { /* the stair and landing cover it */ }
      else if (eDoor || nDoor) {
        const sd = f.id === 'E' && Math.abs(s - (L - 42.05)) < 0.1 ? L - 40.2 : s;   // the south-east door sits on the path at v 40.2 (site paving, OSM node)
        const y0 = Math.max(gs, 35.45) + (eDoor ? 0.17 : 0.02), h = [sd - 0.95, sd + 0.95, y0, y0 + 2.55];
        holes.push(h); frect('door', f, h[0], h[1], h[2], h[3], -0.32, [[0.06, 0.0], [0.94, 0.72]]);
        fbox('trim', f, h[0] - 0.3, h[1] + 0.3, h[3], h[3] + 0.32, 0, 0.14);            // lintel
        fbox('trim', f, h[0] - 0.5, h[1] + 0.5, h[3] + 0.32, h[3] + 0.46, 0, 0.32);     // cap / hood moulding
        for (const e of [h[0] - 0.3, h[1]]) fbox('trim', f, e, e + 0.3, h[2], h[3], 0, 0.1, 'b');
        if (eDoor) { fbox('conc', f, h[0] - 0.6, h[1] + 0.6, gs - 0.4, y0, 0, 1.3, 'b'); }
        else fbox('conc', f, h[0] - 1.6, h[1] + 1.6, gs - 0.4, y0, 0, 2.2, 'b');
        info.doors.push([f.id, +sd.toFixed(1), +y0.toFixed(2)]); lights.push([...fp(f, sd, 1.2), h[3] + 0.3]);
      } else if (gs < BHEAD - 0.6 && !(f.id === 'W' && s > STAIR_S[0] - 1.6 && s < STAIR_S[1] + 1.6 && false)) {
        const h = [s - 0.72, s + 0.72, Math.max(BSILL, gs + 0.15), BHEAD];
        holes.push(h); glassAt(f, h, -0.3); sashFrame(f, h[0], h[1], h[2], h[3], -0.3);
        frect('grille', f, h[0], h[1], h[2], h[3], -0.08, [[0, 0], [1.44 / 1.4, (h[3] - h[2]) / 2.3]]);
      }
      // main floor and second floor
      for (const [y0, y1, lv] of [[L1S, L1H, 1], [L2S, L2H, 2]]) {
        if (portico && lv === 1) continue;
        const hw = portico ? 0.8 : 0.76, h = [s - hw, s + hw, y0, y1];
        holes.push(h); glassAt(f, h, -0.32); sashFrame(f, h[0], h[1], h[2], h[3], -0.32);
        fbox('trim', f, h[0] - 0.14, h[1] + 0.14, y0 - 0.13, y0, 0, 0.14);              // the stone sill
        if (lv === 2) fbox('trim', f, h[0] - 0.08, h[1] + 0.08, y0 - 0.26, y0 - 0.13, 0, 0.06, 't');   // its apron
      }
      // attic window
      { const h = [s - 0.62, s + 0.62, ATS, ATH]; aholes.push(h); glassAt(f, h, -0.42, 'awin'); sashFrame(f, h[0], h[1], h[2], h[3], -0.42); fbox('trim', f, h[0] - 0.06, h[1] + 0.06, ATS - 0.1, ATS, -0.15, -0.02); }
    }
    // the portico door (the west front)
    if (f.id === 'W') { const h = [MID - 1.05, MID + 1.05, LAND, 43.05]; holes.push(h); frect('door', f, h[0], h[1], h[2], h[3], -0.36, [[0, 0], [1, 1]]); }
    // walls: rusticated basement, the main wall up to the architrave
    wallHoles('rust', f, 0, f.L, yb, BASE_T, 0, holes, 0.3);
    wallHoles('wall', f, 0, f.L, BASE_T, ARCH, 0, holes, 0.32);
    // the attic, set back 0.15
    wallHoles('att', f, 0.15, f.L - 0.15, ATT, ATTOP, -0.15, aholes, 0.27);
    // carved garland panels between the attic windows (photos 000/001), and plain blocks at the corners
    const pS = [0.0, ...bays, f.L];
    for (let j = 0; j < pS.length - 1; j++) {
      const a = j === 0 ? 0.25 : pS[j] + 0.72, b = j === pS.length - 2 ? f.L - 0.25 : pS[j + 1] - 0.72;
      if (b - a < 0.6) continue;
      const m = (a + b) / 2, hw = Math.min(1.05, (b - a) / 2 - 0.05);
      fbox('att', f, m - hw, m + hw, ATS - 0.15, ATH + 0.1, -0.15, -0.04, 'b');
      if (j > 0 && j < pS.length - 2) frect('panel', f, m - hw + 0.04, m + hw - 0.04, ATS - 0.11, ATH + 0.06, -0.035, [[0, 0], [1, 1]]);
    }
    // string course over the basement, the main-floor sill band, the corners
    const ext = (t) => (f.id === 'N' || f.id === 'S' ? [-t, f.L + t] : [0, f.L]);
    const band = (key, y0, y1, t1, skip = '') => { const [a, b] = ext(t1); fbox(key, f, a, b, y0, y1, 0, t1, skip); };
    band('trim', BASE_T, STR1, 0.14); band('trim', BASE_T - 0.12, BASE_T, 0.18); band('trim', L1S - 0.13, L1S - 0.02, 0.07);
    // the ornament strips that frame the west and east centres
    if (long) for (const [a, b] of STRIPS) {
      fbox('trim', f, a, b, STR1, ARCH, 0, 0.1, 'bt');
      frect('band', f, a + 0.08, b - 0.08, STR1 + 0.15, ARCH - 0.1, 0.105, [[0, 0], [1, (ARCH - STR1 - 0.25) / 1.0]]);
    }
    // the cornice: architrave, fret frieze, bed mould, dentils, corona, cyma
    band('trim', ARCH, ARCH + 0.16, 0.05); band('trim', ARCH + 0.16, FRZ, 0.09);
    band('wall', FRZ, BED, 0.03, 'tb'); { const [a, b] = ext(0.035); frect('fret', f, a, b, FRZ + 0.04, BED - 0.04, 0.035, [[0, 0], [(b - a), 1]]); }
    band('trim', BED, BED + 0.15, 0.2); band('trim', CORO, CORO + 0.42, 0.88); band('trim', CORO + 0.42, CTOP, 0.98, '');
    // dentils
    { const [a, b] = ext(0.32); for (let s = a + 0.08; s < b - 0.12; s += 0.26) fbox('trim', f, s, s + 0.13, BED + 0.15, CORO, 0.2, 0.32, 't'); }
    // eave of the tile roof over the attic (a short tile lip all round, the "green" edge in the photos)
    const [ea, eb] = ext(0.35);
    fbox('trim', f, ea, eb, ATTOP, EAVE - 0.03, f.id === 'N' || f.id === 'S' ? -0.15 : -0.15, 0.35);
  }

  // ================================================================ the portico and the grand stair (west front)
  const WF = FACES[1];
  {
    // landing between the pedestals, at the door sill
    const gL = gMinF(WF, MID - 3, MID + 3, STAIR_T);
    fbox('conc', WF, MID - 2.75, MID + 2.75, gL - 0.5, LAND, 0, STAIR_T, 'b');
    // pedestals and fluted columns (photos: on square pedestals at the stair head, ~1.7 m in front of the wall)
    const colH = 43.55 - 38.45;
    const col = ionicColumn(colH, 0.62);
    const pc = col.attributes.position;
    for (const s of [MID - 2.05, MID + 2.05]) {
      fbox('trim', WF, s - 0.47, s + 0.47, LAND, LAND + 0.15, 1.25, 2.2); fbox('trim', WF, s - 0.42, s + 0.42, LAND + 0.15, 38.3, 1.3, 2.15); fbox('trim', WF, s - 0.47, s + 0.47, 38.3, 38.45, 1.25, 2.2);
      const [cu, cv] = fp(WF, s, 1.72);
      const b = buf('trim');
      for (let i = 0; i < pc.count; i++) { b.p.push(cu + pc.getX(i), 38.45 + pc.getY(i), cv + pc.getZ(i)); }
      const nc = col.attributes.normal, uc = col.attributes.uv; for (let i = 0; i < nc.count; i++) { b.n.push(nc.getX(i), nc.getY(i), nc.getZ(i)); b.uv.push(uc.getX(i), uc.getY(i)); }
      // flutes: thin dark strips are too fine at map distance; the lathe shading carries it
      // the anta (pilaster) against the wall behind each column
      fbox('trim', WF, s - 0.36, s + 0.36, LAND, 43.55, 0, 0.22, 'b');
      fbox('trim', WF, s - 0.42, s + 0.42, 43.25, 43.55, 0, 0.28, 'b');
    }
    // the entablature on the columns and its slab: the balcony floor
    fbox('trim', WF, MID - 2.6, MID + 2.6, 43.55, 44.0, 0, 2.15);
    fbox('trim', WF, MID - 2.7, MID + 2.7, 44.0, 44.35, 0, 2.3);
    fbox('trim', WF, MID - 2.85, MID + 2.85, 44.35, 44.55, 0, 2.45);
    // the cast-iron balcony
    frect('bal', WF, MID - 2.75, MID + 2.75, 44.55, 45.5, 2.38, [[0, 0], [1, 1]]);
    for (const e of [MID - 2.75, MID + 2.75]) { const a = fp(WF, e, 0.05), b = fp(WF, e, 2.38); q4('bal', [[a[0], 44.55, a[1]], [b[0], 44.55, b[1]], [b[0], 45.5, b[1]], [a[0], 45.5, a[1]]], [0, 0, e < MID ? -1 : 1], [[0.02, 0], [0.4, 0], [0.4, 1], [0.02, 1]]); }
    fbox('iron', WF, MID - 2.8, MID + 2.8, 45.48, 45.56, 2.32, 2.44);
    // door surround: moulded architrave and the lintel with the name
    fbox('trim', WF, MID - 1.4, MID - 1.05, LAND, 43.05, 0, 0.14, 'b'); fbox('trim', WF, MID + 1.05, MID + 1.4, LAND, 43.05, 0, 0.14, 'b');
    fbox('trim', WF, MID - 1.4, MID + 1.4, 43.05, 43.55, 0, 0.12, 'b');
    frect('name', WF, MID - 1.3, MID + 1.3, 43.1, 43.5, 0.125, [[0, 0], [1, 1]]);
    fbox('iron', WF, MID - 0.12, MID + 0.12, 42.6, 42.9, 0.12, 0.5);                       // the lantern over the door
    fbox('lamp', WF, MID - 0.1, MID + 0.1, 42.35, 42.6, 0.3, 0.48);
    lights.unshift([...fp(WF, MID, 1.0), 42.4]);
    // the grand stair: red tile treads between concrete cheek walls (photo 000: about 24 risers)
    const tFoot0 = STAIR_T + STAIR_RUN, gFoot = gMinF(WF, MID - 2.3, MID + 2.3, tFoot0 + 0.3);
    const N = NRISE, rise = (LAND - gFoot) / N, go = GO;
    info.stair = { risers: N, rise: +rise.toFixed(3), foot: +gFoot.toFixed(2) };
    for (let i = 0; i < N; i++) {
      const yT = LAND - (i + 1) * rise, ta = STAIR_T + i * go, tb = ta + go;
      fbox('brick', WF, MID - 2.3, MID + 2.3, Math.min(gFoot - 0.4, yT - 0.4), yT, ta, tb, 'b');
      fbox('brickR', WF, MID - 2.3, MID + 2.3, yT - 0.03, yT + 0.012, tb - 0.015, tb + 0.025, 'b');   // nosing
    }
    // cheek walls with a sloped coping, pipe handrails on posts
    const tEnd = STAIR_T + N * go;
    for (const [a, b] of [[MID - 2.75, MID - 2.3], [MID + 2.3, MID + 2.75]]) {
      const yA = LAND + 0.55, yB = gFoot + 0.45, yBot = gFoot - 0.5;
      const P = (s, t, y) => P3(WF, s, y, t);
      const top = (t) => yA + (yB - yA) * (t - STAIR_T) / (tEnd - STAIR_T);
      // sides, top, end
      for (const [s, nn] of [[a, -1], [b, 1]]) q4('conc', [P(s, STAIR_T, yBot), P(s, tEnd + 0.3, yBot), P(s, tEnd + 0.3, yB), P(s, STAIR_T, yA)], [0, 0, nn], [[STAIR_T, yBot], [tEnd, yBot], [tEnd, yB], [STAIR_T, yA]]);
      q4('conc', [P(a, STAIR_T, yA), P(b, STAIR_T, yA), P(b, tEnd + 0.3, yB), P(a, tEnd + 0.3, yB)], [-0.3, 1, 0], [[0, 0], [0.45, 0], [0.45, 8], [0, 8]]);
      q4('conc', [P(a, tEnd + 0.3, yBot), P(b, tEnd + 0.3, yBot), P(b, tEnd + 0.3, yB), P(a, tEnd + 0.3, yB)], [-1, 0, 0], [[0, 0], [0.45, 0], [0.45, 1], [0, 1]]);
      // the landing's side walls up to the pedestals
      fbox('conc', WF, a, b, gL - 0.5, LAND + 0.55, 0.0, STAIR_T, '');
      // handrail: posts and a sloped rail
      const sm = (a + b) / 2;
      for (let t = STAIR_T + 0.3; t < tEnd; t += 1.6) fbox('iron', WF, sm - 0.025, sm + 0.025, top(t), top(t) + 0.9, t - 0.025, t + 0.025, 'b');
      const r0 = P(sm, STAIR_T, yA + 0.9), r1 = P(sm, tEnd, yB + 0.9);
      const w = 0.03;
      q4('iron', [[r0[0], r0[1] - w, r0[2] - w], [r1[0], r1[1] - w, r1[2] - w], [r1[0], r1[1] + w, r1[2] - w], [r0[0], r0[1] + w, r0[2] - w]], [0, 0, -1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
      q4('iron', [[r0[0], r0[1] - w, r0[2] + w], [r1[0], r1[1] - w, r1[2] + w], [r1[0], r1[1] + w, r1[2] + w], [r0[0], r0[1] + w, r0[2] + w]], [0, 0, 1], [[0, 0], [1, 0], [1, 1], [0, 1]]);
      q4('iron', [[r0[0], r0[1] + w, r0[2] - w], [r1[0], r1[1] + w, r1[2] - w], [r1[0], r1[1] + w, r1[2] + w], [r0[0], r0[1] + w, r0[2] + w]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    }
    // juniper banks either side of the stair (photos 000/001), low mounds hugging the cheek walls and the basement
    const mound = (s0, s1, t0, t1, h, key) => {
      const n = 7, pts = [];
      for (let i = 0; i <= n; i++) for (let j = 0; j <= 3; j++) {
        const s = s0 + (s1 - s0) * i / n, t = t0 + (t1 - t0) * j / 3, [u, v] = fp(WF, s, t);
        const e = Math.sin(Math.PI * i / n) * Math.sin(Math.PI * (j + 0.5) / 4);
        pts.push([u, gAt(u, v) - 0.2 + h * e * (0.8 + R() * 0.4), v]);
      }
      for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) {
        const A = pts[i * 4 + j], B = pts[(i + 1) * 4 + j], C = pts[(i + 1) * 4 + j + 1], D = pts[i * 4 + j + 1];
        tri(key, A, D, C, [[0, 0], [1, 0], [1, 1]]); tri(key, A, C, B, [[0, 0], [1, 1], [0, 1]]);
      }
    };
    for (const [s0, s1, k] of [[MID - 9.5, MID - 2.8, 'plant'], [MID + 2.8, MID + 9.5, 'plant2']]) {
      mound(s0, s1, 1.0, 3.6, 1.1, k);
      mound(s0 + 1.5, s1 - 1.0, 3.0, tEnd - 0.5, 0.9, k === 'plant' ? 'plant2' : 'plant');
    }
  }

  // ================================================================ roof (Google z20 aerial)
  {
    const o = 0.35, E0 = [-o, W + o, -o, L + o], run = (YR - EAVE) / 0.45;
    const RR = [E0[0] + run, E0[1] - run, E0[2] + run, E0[3] - run];
    const C = (u, y, v) => [u, y, v];
    // the four hip slopes from the eave to the plateau
    const slope = (A, B, Cc, D) => q4('tile', [A, B, Cc, D], [0, 1, 0], [[0, 0], [Math.hypot(B[0] - A[0], B[2] - A[2]), 0], [Math.hypot(B[0] - A[0], B[2] - A[2]), run * 1.1], [0, run * 1.1]]);
    const nrm = (A, B, Cc) => { const ax = B[0] - A[0], ay = B[1] - A[1], az = B[2] - A[2], bx = Cc[0] - A[0], by = Cc[1] - A[1], bz = Cc[2] - A[2]; return [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx]; };
    const quad = (key, A, B, Cc, D, uv) => { const n = nrm(A, B, Cc); const l = Math.hypot(...n) || 1; q4(key, [A, B, Cc, D], n[1] < 0 ? [-n[0] / l, -n[1] / l, -n[2] / l] : [n[0] / l, n[1] / l, n[2] / l], uv); };
    const tq = (A, B, Cc, D) => { const w = Math.hypot(B[0] - A[0], B[2] - A[2]), h = Math.hypot(D[0] - A[0], D[1] - A[1], D[2] - A[2]); quad('tile', A, B, Cc, D, [[0, 0], [w, 0], [w, h], [0, h]]); };
    tq(C(E0[0], EAVE, E0[2]), C(E0[1], EAVE, E0[2]), C(RR[1], YR, RR[2]), C(RR[0], YR, RR[2]));     // north
    tq(C(E0[1], EAVE, E0[3]), C(E0[0], EAVE, E0[3]), C(RR[0], YR, RR[3]), C(RR[1], YR, RR[3]));     // south
    tq(C(E0[0], EAVE, E0[3]), C(E0[0], EAVE, E0[2]), C(RR[0], YR, RR[2]), C(RR[0], YR, RR[3]));     // west
    tq(C(E0[1], EAVE, E0[2]), C(E0[1], EAVE, E0[3]), C(RR[1], YR, RR[3]), C(RR[1], YR, RR[2]));     // east
    // the plateau: flat decks over the two ends, the skylight well in the middle
    const DK = [12.0, 41.0], GB = [6.3, W - 6.3, 14.7, 38.3];
    lbox('deck', RR[0], RR[1], YR - 0.2, YR, RR[2], DK[0], 'b'); lbox('deck', RR[0], RR[1], YR - 0.2, YR, DK[1], RR[3], 'b');
    tq(C(RR[0], YR, DK[0]), C(RR[0], YR, DK[1]), C(GB[0], WELL, GB[3]), C(GB[0], WELL, GB[2]));       // well slopes, down to the glass
    tq(C(RR[1], YR, DK[1]), C(RR[1], YR, DK[0]), C(GB[1], WELL, GB[2]), C(GB[1], WELL, GB[3]));
    tq(C(RR[1], YR, DK[0]), C(RR[0], YR, DK[0]), C(GB[0], WELL, GB[2]), C(GB[1], WELL, GB[2]));
    tq(C(RR[0], YR, DK[1]), C(RR[1], YR, DK[1]), C(GB[1], WELL, GB[3]), C(GB[0], WELL, GB[3]));
    // hip ridge cappings
    for (const [a, b] of [[[E0[0], E0[2]], [RR[0], RR[2]]], [[E0[1], E0[2]], [RR[1], RR[2]]], [[E0[0], E0[3]], [RR[0], RR[3]]], [[E0[1], E0[3]], [RR[1], RR[3]]]]) {
      const n = 8; for (let k = 0; k < n; k++) { const u = a[0] + (b[0] - a[0]) * (k + 0.5) / n, v = a[1] + (b[1] - a[1]) * (k + 0.5) / n, y = EAVE + (YR - EAVE) * (k + 0.5) / n; lbox('deck', u - 0.13, u + 0.13, y - 0.02, y + 0.11, v - 0.13, v + 0.13, 'b'); }
    }
    // the hipped glass skylight over the reading room, on a low curb
    lbox('trim', GB[0] - 0.15, GB[1] + 0.15, WELL - 0.1, WELL + 0.15, GB[2] - 0.15, GB[3] + 0.15, 'b');
    const hw = (GB[1] - GB[0]) / 2, um = (GB[0] + GB[1]) / 2, R0 = [GB[2] + hw, GB[3] - hw], yb0 = WELL + 0.15;
    const gq = (A, B, Cc, D) => { const w = Math.hypot(B[0] - A[0], B[2] - A[2]), h = Math.hypot(D[0] - A[0], D[1] - A[1], D[2] - A[2]); quad('sky', A, B, Cc, D, [[0, 0], [w, 0], [w, h], [0, h]]); };
    gq(C(GB[0], yb0, GB[3]), C(GB[0], yb0, GB[2]), C(um, GLR, R0[0]), C(um, GLR, R0[1]));
    gq(C(GB[1], yb0, GB[2]), C(GB[1], yb0, GB[3]), C(um, GLR, R0[1]), C(um, GLR, R0[0]));
    { const A = C(GB[0], yb0, GB[2]), B = C(GB[1], yb0, GB[2]), Cc = C(um, GLR, R0[0]); tri('sky', A, B, Cc, [[0, 0], [hw * 2, 0], [hw, hw]]); tri('sky', A, Cc, B, [[0, 0], [hw, hw], [hw * 2, 0]]); }
    { const A = C(GB[1], yb0, GB[3]), B = C(GB[0], yb0, GB[3]), Cc = C(um, GLR, R0[1]); tri('sky', A, B, Cc, [[0, 0], [hw * 2, 0], [hw, hw]]); tri('sky', A, Cc, B, [[0, 0], [hw, hw], [hw * 2, 0]]); }
    lbox('dark', um - 0.08, um + 0.08, GLR - 0.02, GLR + 0.1, R0[0], R0[1], 'b');
    for (let v = GB[2] + 1.6; v < GB[3] - 0.5; v += 1.6) {                                     // glazing bars across the long slopes
      const dy = (GLR - yb0), du = hw;
      for (const sg of [-1, 1]) { const ua = um + sg * du, va = v; const pA = [ua, yb0, va], pB = [um, GLR, va]; if (va < R0[0] || va > R0[1]) continue;
        q4('dark', [[pA[0], pA[1] + 0.02, va - 0.03], [pB[0], pB[1] + 0.02, va - 0.03], [pB[0], pB[1] + 0.06, va + 0.03], [pA[0], pA[1] + 0.06, va + 0.03]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]); }
    }
    // roof lights in the end slopes (the dark squares in the aerial), and a vent stack or two
    const onSlope = (u, v) => { const d = Math.min(u - E0[0], E0[1] - u, v - E0[2], E0[3] - v); return EAVE + Math.min(d, run) * 0.45; };
    for (const [u, v] of [[3.2, 1.6], [7.2, 1.6], [11.0, 1.6], [15.0, 1.6], [1.6, 4.8], [1.6, 8.6], [20.3, 4.8], [20.3, 8.6], [5.0, 51.3], [9.4, 51.3], [13.0, 51.3], [1.6, 46.0], [20.3, 44.5], [20.3, 48.0]]) {
      const y = onSlope(u, v); lbox('dark', u - 0.45, u + 0.45, y - 0.15, y + 0.22, v - 0.45, v + 0.45, 'b');
    }
    for (const [u, v] of [[16.5, 6.0], [5.5, 46.5]]) lbox('trim', u - 0.35, u + 0.35, YR, YR + 1.1, v - 0.35, v + 0.35, 'b');
  }

  // ---------------------------------------------------------------- meshes
  let tris = 0;
  for (const [k, b] of Gb) {
    if (!mats[k]) { console.warn('[haviland] no material', k); continue; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mats[k]); m.name = 'haviland_' + k;
    m.castShadow = !/^(win|awin|door|lamp|bal|grille|sky|name|panel|band|fret)/.test(k); m.receiveShadow = true;
    bldg.add(m); tris += b.p.length / 9;
  }
  if (NIGHT || DUSK) for (const [u, v, y] of lights.slice(0, 3)) { const pl = new THREE.PointLight(0xffd29a, NIGHT ? 9 : 4, 12, 1.6); pl.position.set(u, y, v); bldg.add(pl); }
  info.triangles = Math.round(tris); info.ms = Math.round(performance.now() - t0); info.calls = Gb.size;
  root.userData.triangles = Math.round(tris);
  return root;
}
