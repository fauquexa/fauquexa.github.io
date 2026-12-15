// McCone Hall, UC Berkeley (John Warnecke, 1961; seismic retrofit and renovation 1993-99): Earth and Planetary Science, Geography,
// the Seismological Laboratory, the Earth Sciences and Map Library. Hand-built landmark (opus pass 1; sources and reasoning in
// opus/NOTES.md and opus/refs/INDEX.md).
// * A long six-storey slab, 28.2 x 74.7 m (OSM way 24025437), long axis 16.6 deg east of south. Warm cream stucco with shallow
//   pilasters from the ground to the eave (4 bays on the ends, 11 on the long sides), two punched two-light windows per bay and
//   floor; the fifth floor is a continuous dark glass band recessed between the pilasters, under a deep flat eave with a
//   coffered soffit and a beam on every pilaster.
// * The ground falls 4 m from the north (level 1 at grade) to the south plaza (the ground level, with the south entrance under a
//   cantilevered balcony across the middle two bays).
// * West bay (1999): an open undercroft at level 1 over the west entrance, three levels of balcony + glass box between thick
//   white slabs, a railed terrace on top at level 5.
// * Roof: a long penthouse in the middle, plant on the east strip.
// Local frame: u across (east-north-east), v along (south-south-east), y absolute; origin at the OSM north-west corner.
import * as THREE from 'three';
import { envGradient, envNight, rng } from '../doe/tex.js?v=2';
import { stuccoTex, winTex, bandTex, curtainTex, cofferTex, roofTex, railTex, doorTex, louvreTex, signTex } from './tex.js?v=1';
import { splitTrees } from '../trees/model.js';

// ------------------------------------------------------------------ frame and plan
const ROT = Math.asin(0.2852);
const A0 = [-188.30, -260.25];
const EU = [Math.cos(ROT), -Math.sin(ROT)], EV = [Math.sin(ROT), Math.cos(ROT)];
const toWorld = (u, v) => [A0[0] + u * EU[0] + v * EV[0], A0[1] + u * EU[1] + v * EV[1]];
const W = 28.2, L = 74.7;                                       // the OSM outline = the eave's outline (it matches the roof in the aerials)
const EO = 1.9;                                                 // the eave overhang: the walls stand this far inside it
const X0 = EO, X1 = W - EO, Z0 = EO, Z1 = L - EO, WW = X1 - X0, LL = Z1 - Z0;   // the walls: 24.4 x 70.9 m
const BAY = [-3.4, X0, 23.0, 35.5];                             // the west bay: u0, u1, v0, v1 (OSM + the aerial)
const BOXV = 27.6;                                              // balcony (south of it) | glass box (north of it)
const HESSE = [9.5, 41.3, 58.6];                                // Hesse Hall against the east side: v0, v1, its roof (no windows below)
const lin = (a, b, n) => Array.from({ length: n }, (_, k) => a + (b - a) * k / (n - 1));
const FACES = [
  { id: 'N', a: [X1, Z0], d: [-1, 0], n: [0, -1], L: WW, piers: lin(0, WW, 5) },
  { id: 'W', a: [X0, Z0], d: [0, 1], n: [-1, 0], L: LL, piers: lin(0, LL, 13) },
  { id: 'S', a: [X0, Z1], d: [1, 0], n: [0, 1], L: WW, piers: lin(0, WW, 5) },
  { id: 'E', a: [X1, Z1], d: [0, -1], n: [1, 0], L: LL, piers: lin(0, LL, 13) },
];
const fp = (f, s, t) => [f.a[0] + f.d[0] * s + f.n[0] * t, f.a[1] + f.d[1] * s + f.n[1] * t];

// ------------------------------------------------------------------ levels (m, absolute)
const G0 = 43.85, FH = 3.75;                                      // ground level (south plaza), storey
const LV = (k) => G0 + k * FH;                                  // 0 = G, 1 = level 1 (north and west grade) ... 5
const BAND0 = LV(5) + 0.9, SOFF = LV(6), ROOFT = SOFF + 0.45;    // fifth-floor glass band sill, eave soffit (66.35), roof top
const PLAZA = 43.45;                                            // the south plaza (asphalt), three steps below the ground level
const PH = 0.45, PP = 0.3, REC = 0.6;                           // pilaster half-width, projection; band recess
const PENT = [7.7, 19.9, 10.0, 61.9, 3.3];                      // roof penthouse u0, u1, v0, v1, height (aerial, lean removed)

// ------------------------------------------------------------------ footprint / carving
const rect = ([u0, u1, v0, v1]) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
const W_ = (p) => p.map(([u, v]) => toWorld(u, v));
// the eave outline grown g m, but not into Hesse Hall on the east
const grownL = (g) => [[-g, -g], [W + g, -g], [W + g, HESSE[0] - 1.5], [W + 0.1, HESSE[0] - 1.5], [W + 0.1, HESSE[1] + 1.5], [W + g, HESSE[1] + 1.5],
  [W + g, L + g], [-g, L + g], [-g, BAY[3] + 0.6], [Math.min(-g, BAY[0] - 0.6), BAY[3] + 0.6], [Math.min(-g, BAY[0] - 0.6), BAY[2] - 0.6], [-g, BAY[2] - 0.6]];
export const footprint = W_(grownL(1));
export const carveLayers = ['zone', 'props'];
export const carveAboveY = 43.0;
export const carveRegions = [
  { poly: W_(grownL(5.5)), aboveY: 43.5, layers: ['zone'] },     // the old block's balconies, beams and south portico stuck out ~5 m
  { poly: W_([[4, L], [24, L], [24, L + 9], [4, L + 9]]), aboveY: 41.5, layers: ['zone'] },   // and its granite stair wall in front of the south entrance
  { poly: W_([[X0, Z0], [X1, Z0], [X1, Z1], [20.5, Z1], [20.5, L + 3.5], [5.5, L + 3.5], [5.5, Z1], [X0, Z1]]), aboveY: 43.0, layers: ['site'] },   // an old stair wall in front of the south entrance     // the old block's balconies, beams and south portico stuck out ~5 m
  { poly: W_([[-6, -6], [W + 6, -6], [W + 6, L + 6], [-6, L + 6]]), aboveY: 60.5, layers: ['zone'] },   // the old block's top and its pergola beams (Hesse's roof is at 58.1)
];

// ------------------------------------------------------------------ trees: hide the old trees that clip the building
const inPoly = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const segDist = (p, x, z) => { let m = 1e9; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); m = Math.min(m, Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz)); } return m; };
const SLAB_W = W_([[X0, Z0], [X1, Z0], [X1, Z1], [X0, Z1]]), BAY_W = W_(rect(BAY)), EAVE_W = W_([[0, 0], [W, 0], [W, L], [0, L]]);
export const SOLIDS = { slab: SLAB_W, bay: BAY_W, eave: EAVE_W, eaveY: SOFF };
function clipping(treesRoot) {
  const xs = EAVE_W.map((p) => p[0]), zs = EAVE_W.map((p) => p[1]);
  const { trees } = splitTrees(treesRoot, [Math.min(...xs) - 20, Math.max(...xs) + 20, Math.min(...zs) - 20, Math.max(...zs) + 20]), bad = [];
  for (const t of trees) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, y1 = -1e9;
    for (const { mesh, id } of t.parts) { const s = mesh.comps.get(id); x0 = Math.min(x0, s.mn[0]); x1 = Math.max(x1, s.mx[0]); z0 = Math.min(z0, s.mn[2]); z1 = Math.max(z1, s.mx[2]); y1 = Math.max(y1, s.mx[1]); }
    if (!isFinite(x0)) continue;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, r = Math.max(x1 - x0, z1 - z0) / 2 * 0.92;
    let hit = false;
    for (const p of [SLAB_W, BAY_W]) hit = hit || inPoly(p, t.x, t.z) || inPoly(p, cx, cz) || segDist(p, t.x, t.z) < 1.5 || segDist(p, cx, cz) < r + 0.3;
    if (y1 > SOFF - 0.5) hit = hit || inPoly(EAVE_W, cx, cz) || segDist(EAVE_W, cx, cz) < r * 0.8;   // tall crowns under the eave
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
  window.__mcconeTrees = { examined: n, clippingBefore: bad.length, clippingAfter: after, killed: bad.map((t) => [+t.x.toFixed(1), +t.z.toFixed(1)]) };
  return bad.length;
}

// ------------------------------------------------------------------ build
export async function build(THREE_, ctx) {
  const t0 = performance.now();
  const T = ctx.time || 'day', NIGHT = T === 'night', DUSK = T === 'dusk';
  const root = new THREE.Group(); root.name = 'mccone';
  const bldg = new THREE.Group(); bldg.position.set(A0[0], 0, A0[1]); bldg.rotation.y = ROT; root.add(bldg);
  const R = rng(1961);
  const gAt = (u, v) => { const [x, z] = toWorld(u, v); return ctx.sampleGround(x, z); };

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const LIFT = NIGHT ? 0 : DUSK ? 0.05 : 0.2, WARM = 0x3f3d38;
  const tiled = (t, ru, rv, ou = 0, ov = 0) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(ru, rv); t.offset.set(ou, ov); return t; };
  const CREAM = 0xf2eadb, PIER = 0xfaf5ea;                       // photos: sunlit ~ #ebe6d7, shade ~ #b8b2a2
  const mats = {
    wall: std({ map: tiled(stuccoTex(true, 3), 1 / 2, 1 / FH, 0, -((G0 / FH) % 1)), color: CREAM, roughness: 0.95, emissive: WARM, emissiveIntensity: LIFT }),
    pier: std({ map: tiled(stuccoTex(false, 5), 1 / 2, 1 / 2), color: PIER, roughness: 0.95, emissive: WARM, emissiveIntensity: LIFT }),
    side: std({ map: tiled(stuccoTex(false, 5), 1 / 2, 1 / 2), color: 0xc9bea6, roughness: 0.95, emissive: WARM, emissiveIntensity: LIFT * 0.7 }),
    slab: std({ map: tiled(stuccoTex(false, 8), 1 / 2, 1 / 2), color: 0xf4f0e6, roughness: 0.9, emissive: WARM, emissiveIntensity: LIFT }),
    fascia: std({ color: 0xf6f4ee, roughness: 0.8, emissive: WARM, emissiveIntensity: LIFT }),
    soffit: std({ map: tiled(cofferTex(false), 1 / 2.3, 1 / 2.3, 0, 0), emissiveMap: tiled(cofferTex(true), 1 / 2.3, 1 / 2.3), emissive: 0xffffff, emissiveIntensity: NIGHT ? 0.9 : DUSK ? 0.5 : 0, color: 0xf2e9d6, roughness: 0.95 }),
    roof: std({ map: tiled(roofTex(), 1 / 4, 1 / 4), color: 0xf0efe8, roughness: 0.95 }),
    pave: std({ map: tiled(stuccoTex(false, 11), 1 / 1.5, 1 / 1.5), color: 0xbdb8ad, roughness: 0.95 }),
    louvre: std({ map: tiled(louvreTex(), 1 / 1.2, 1 / 1.2), roughness: 0.55, metalness: 0.35 }),
    metal: std({ color: 0x9a9c98, roughness: 0.45, metalness: 0.6, envMap: env, envMapIntensity: 0.5 }),
    dark: std({ color: 0x23211e, roughness: 0.7, metalness: 0.3 }),
    railB: std({ map: railTex(true), color: 0xffffff, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.4 }),
    railP: std({ map: railTex(false), color: 0xffffff, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.4 }),
    sign: std({ map: signTex(), roughness: 0.4 }),
    rock: std({ color: 0x8a8174, roughness: 1, flatShading: true }),
    asph: std({ map: tiled(stuccoTex(false, 17), 1 / 3, 1 / 3), color: 0x77746f, roughness: 0.97 }),
    conc: std({ map: tiled(stuccoTex(false, 13), 1 / 2, 1 / 2), color: 0xc9c5bc, roughness: 0.95, emissive: WARM, emissiveIntensity: LIFT * 0.6 }),
    plant: std({ color: 0x4d6a38, roughness: 1, flatShading: true }),
    bronze: std({ color: 0x4a3c2c, roughness: 0.45, metalness: 0.7, envMap: env, envMapIntensity: 0.6, flatShading: true }),
    paver: std({ color: 0x8c6a55, roughness: 0.95 }),
    lamp: std({ color: 0xf2ead8, emissive: 0xffd9a0, emissiveIntensity: NIGHT ? 2.4 : DUSK ? 1.3 : 0.05 }),
  };
  const EI = NIGHT ? 1.45 : DUSK ? 1.0 : 0.0;
  const glass = (day, on, lit, ei = 1) => std({ map: day, emissiveMap: on, emissive: lit ? 0xffffff : 0x000000, emissiveIntensity: lit ? EI * ei : 0, roughness: 0.2, metalness: 0.25, envMap: env, envMapIntensity: 0.5 });
  mats.win_off = glass(winTex({ n: 4, seed: 1 }), null, false);
  mats.sash = std({ map: winTex({ n: 4, seed: 1 }), color: 0x9aa2a6, roughness: 0.35, metalness: 0.1, side: THREE.DoubleSide });
  mats.win_on = glass(winTex({ n: 4, seed: 1 }), winTex({ n: 4, seed: 1, lit: true }), true);
  mats.band = glass(bandTex({ seed: 9 }), bandTex({ seed: 9, lit: true }), true, 0.9);
  mats.cur = glass(curtainTex({ seed: 4 }), curtainTex({ seed: 4, lit: true }), true, 0.8);
  mats.door = glass(doorTex(false), doorTex(true), true, 0.8);
  const litP = 0.45;

  // ---------------------------------------------------------------- geometry buffers (building-local u / y / v)
  const Gb = new Map();
  const buf = (k) => { let b = Gb.get(k); if (!b) Gb.set(k, b = { p: [], n: [], uv: [] }); return b; };
  function q4(key, P, N, UV) {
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
  function wallHoles(key, f, s0, s1, y0, y1, t, holes, rd = 0.22, revKey = 'side') {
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
  const glassAt = (f, h, t) => {                                  // one window of the atlas (4 variants), lit or not
    const k = Math.floor(R() * 4), on = R() < litP;
    frect('win_' + (on ? 'on' : 'off'), f, h[0], h[1], h[2], h[3], t, [[k / 4 + 0.002, 0], [(k + 1) / 4 - 0.002, 1]]);
  };
  const gMinF = (f, s0, s1, t) => { let m = 1e9; for (let k = 0; k <= 6; k++) { const [u, v] = fp(f, s0 + (s1 - s0) * k / 6, t); m = Math.min(m, gAt(u, v)); } return m; };
  const info = (window.__mcconeInfo = { doors: [] });
  const lights = [];

  // dark bronze window frames in depth: jambs, head, sill rail, the mullion between the two casements, the transom over the hopper
  function frame(f, h0, h1, y0, y1, t, nLights = 2, tr = 0.72) {
    const tf = t - 0.02, to = t + 0.045, fw = 0.055;
    fbox('dark', f, h0, h1, y1 - fw, y1, tf, to, ''); fbox('dark', f, h0, h1, y0, y0 + fw, tf, to, '');
    fbox('dark', f, h0, h0 + fw, y0 + fw, y1 - fw, tf, to, 'tb'); fbox('dark', f, h1 - fw, h1, y0 + fw, y1 - fw, tf, to, 'tb');
    const yt = y0 + (y1 - y0) * (1 - tr);
    fbox('dark', f, h0 + fw, h1 - fw, yt - 0.025, yt + 0.025, tf, to - 0.01, '');
    for (let i = 1; i < nLights; i++) { const m = h0 + (h1 - h0) * i / nLights; fbox('dark', f, m - 0.025, m + 0.025, yt + 0.025, y1 - fw, tf, to - 0.01, 'tb'); }
  }
  // an open casement, swung out ~40 deg on its outer hinge (DAC photos: a few in every face)
  function sash(f, h0, h1, y0, y1) {
    const left = R() < 0.5, ws = (h1 - h0) / 2 - 0.03, a = 0.55 + R() * 0.35, yb = y0 + (y1 - y0) * 0.28, yt = y1 - 0.06;
    const hs = left ? h0 + 0.05 : h1 - 0.05, sg = left ? 1 : -1, t0 = -0.2;
    const se = hs + sg * ws * Math.cos(a), te = t0 + ws * Math.sin(a);
    const A = P3(f, hs, yb, t0), B = P3(f, se, yb, te), C = P3(f, se, yt, te), D = P3(f, hs, yt, t0);
    const nx = (B[2] - A[2]), nz = -(B[0] - A[0]), nl = Math.hypot(nx, nz) || 1;
    const k = Math.floor(R() * 4), uv = [[k / 4 + 0.01, 0.3], [k / 4 + 0.12, 0.3], [k / 4 + 0.12, 1], [k / 4 + 0.01, 1]];
    q4('sash', [A, B, C, D], [nx / nl, 0, nz / nl], uv);
    for (const [P0, P1] of [[A, B], [D, C], [B, C]]) {                  // its frame
      const lo = [Math.min(P0[0], P1[0]) - 0.025, Math.min(P0[1], P1[1]) - 0.025, Math.min(P0[2], P1[2]) - 0.025], hi = [Math.max(P0[0], P1[0]) + 0.025, Math.max(P0[1], P1[1]) + 0.025, Math.max(P0[2], P1[2]) + 0.025];
      if (P0[1] === P1[1]) continue;
      lbox('dark', lo[0], hi[0], lo[1], hi[1], lo[2], hi[2], '');
    }
  }
  // ================================================================ the four faces
  const inBay = (f, s) => f.id === 'W' && s > BAY[2] - Z0 - 0.05 && s < BAY[3] - Z0 + 0.05;
  for (const f of FACES) {
    const P = f.piers, yb = gMinF(f, 0, f.L, 0.3) - 0.6;
    const holes = [], doors = [];
    for (let j = 0; j < P.length - 1; j++) {
      const c = (P[j] + P[j + 1]) / 2, half = (P[j + 1] - P[j]) / 2, off = Math.min(1.4, half - 1.0);
      for (let k = 0; k <= 4; k++) {
        const y = LV(k), sill = y + 1.0, head = y + 2.8;
        for (const s of [c - off, c + off]) {
          const h = [s - 0.58, s + 0.58, sill, head];
          if (inBay(f, s - 0.7) || inBay(f, s + 0.7)) continue;             // the west bay covers the wall there
          if (f.id === 'E' && s > Z1 - HESSE[1] - 0.8 && s < Z1 - HESSE[0] + 0.8 && sill < HESSE[2]) continue;   // hidden by Hesse Hall
          if (k === 0) {                                                      // the ground level shows only where the ground falls away
            const [u, v] = fp(f, s, 0.5); if (gAt(u, v) > sill - 0.35) continue;
            if (f.id === 'S' && (j === 1 || j === 2)) continue;              // the south entrance bays (below)
          }
          if (f.id === 'N' && k === 1 && j === 1) continue;                  // the north (service) door
          holes.push(h);
        }
      }
    }
    if (f.id === 'S') {                                                       // south entrance: glass doors, and a shop window under the balcony
      doors.push([7.9, 10.5, G0, G0 + 2.7]);                                 // s along the south wall (u - X0)
      holes.push([13.6, 17.2, G0 + 0.3, G0 + 2.8]);
    }
    if (f.id === 'N') {                                                       // the third entrance (DAC: three entrances): north, level 1 at grade
      const c = (P[1] + P[2]) / 2, gy = Math.max(gAt(...fp(f, c, 1.0)), LV(1) - 0.3);
      doors.push([c - 1.0, c + 1.0, LV(1), LV(1) + 2.6]);
      fbox('conc', f, c - 1.8, c + 1.8, gy - 0.4, LV(1), 0, 1.6, 'b');
      fbox('slab', f, c - 1.6, c + 1.6, LV(1) + 2.95, LV(1) + 3.12, 0, 1.4, '');
      fbox('lamp', f, c - 0.15, c + 0.15, LV(1) + 2.91, LV(1) + 2.95, 0.6, 0.9, 't');
    }
    if (f.id === 'W') {
      doors.push([BAY[2] - Z0 + 1.4, BAY[2] - Z0 + 3.4, LV(1), LV(1) + 2.6]);      // the west entrance (level 1) under the bay
      for (let k = 2; k <= 4; k++) doors.push([BAY[2] - Z0 + 1.8, BAY[2] - Z0 + 3.2, LV(k), LV(k) + 2.4]);   // balcony doors
    }
    wallHoles('wall', f, 0, f.L, yb, BAND0, 0, holes.concat(doors));
    for (const h of holes) {
      const [h0, h1, y0, y1] = h, wide = h1 - h0 > 2;
      if (wide) frect('cur', f, h0, h1, y0, y1, -0.22, [[0, 0], [(h1 - h0) / 2.2, 0.72]]);
      else glassAt(f, h, -0.24);
      frame(f, h0, h1, y0, y1, -0.24, wide ? Math.round((h1 - h0) / 1.1) : 2, 0.72);
      fbox('slab', f, h0 - 0.05, h1 + 0.05, y0 - 0.07, y0 + 0.005, -0.22, 0.055, '');     // the sill, a little proud of the stucco
      if (!wide && R() < 0.09) sash(f, h0, h1, y0, y1);
    }
    for (const h of doors) {
      frect('door', f, h[0], h[1], h[2], h[3], -0.22, [[0, 0], [1, 1]]); info.doors.push([f.id, ...h.map((x) => +x.toFixed(2))]);
      fbox('dark', f, h[0], h[1], h[3] - 0.06, h[3], -0.26, -0.16, '');
      for (const q of [h[0], h[1] - 0.07]) fbox('dark', f, q, q + 0.07, h[2], h[3], -0.26, -0.16, 'tb');
    }
    // pilasters (the corner ones wrap the corner), ground to the eave; at the fifth floor they stand clear of the recessed glass
    for (const p of P) {
      const s0 = p === 0 ? -PP : p - PH, s1 = p === f.L ? f.L + PP : p + PH;
      const ybp = Math.min(gMinF(f, s0, s1, PP + 0.1), yb + 0.6) - 0.6;
      fbox('pier', f, s0, s1, ybp, SOFF, -REC - 0.05, PP, 'tb');
    }
    // the fifth-floor band: ledge, recessed glass, the soffit over the recess
    for (let j = 0; j < P.length - 1; j++) {
      const a = P[j] + (P[j] === 0 ? 0 : PH), b = P[j + 1] - (P[j + 1] === f.L ? 0 : PH);
      fbox('slab', f, a, b, BAND0 - 0.14, BAND0 + 0.02, -REC, 0.1, '');
      for (let q = a + 0.12; q < b - 0.2; q += 0.36) fbox('pier', f, q, q + 0.14, BAND0 - 0.36, BAND0 - 0.14, 0, 0.09, 't');   // the dentil row under the ledge
      frect('band', f, a, b, BAND0, SOFF, -REC, [[0, 0], [(b - a) / 5.2, 1]]);
      for (let q = a + 5.2 / 6; q < b - 0.3; q += 5.2 / 6) fbox('dark', f, q - 0.035, q + 0.035, BAND0, SOFF, -REC, -REC + 0.07, 'tb');   // mullions
      fbox('dark', f, a, b, SOFF - (SOFF - BAND0) * 0.18 - 0.03, SOFF - (SOFF - BAND0) * 0.18 + 0.03, -REC, -REC + 0.06, '');
      fbox('dark', f, a, b, BAND0 + 0.02, BAND0 + 0.09, -REC, -REC + 0.06, '');
      fbox('side', f, a, b, SOFF - 0.02, SOFF, -REC, 0, 'tnsew');
    }
  }
  // ================================================================ the eave: slab with coffered soffit, beams, fascia
  {
    const u0 = 0, u1 = W, v0 = 0, v1 = L;
    lbox('fascia', u0, u1, SOFF, ROOFT, v0, v1, 'tb');
    q4('roof', [[u0, ROOFT, v0], [u0, ROOFT, v1], [u1, ROOFT, v1], [u1, ROOFT, v0]], [0, 1, 0], [[u0, v0], [u0, v1], [u1, v1], [u1, v0]]);
    // soffit: only the overhang ring (inside the walls it is hidden)
    const ring = [[u0, X0, v0, Z0], [X0, X1, v0, Z0], [X1, u1, v0, Z0], [u0, X0, Z0, Z1], [X1, u1, Z0, Z1], [u0, X0, Z1, v1], [X0, X1, Z1, v1], [X1, u1, Z1, v1]];
    for (const [a0, a1, b0, b1] of ring) q4('soffit', [[a0, SOFF, b0], [a1, SOFF, b0], [a1, SOFF, b1], [a0, SOFF, b1]], [0, -1, 0], [[a0, b0], [a1, b0], [a1, b1], [a0, b1]]);
    // beams on every pilaster line, out to the fascia; a rim beam behind the fascia
    const BD = 0.55, BW = 0.22;
    for (const f of FACES) for (const p of f.piers) {
      if (p === 0 || p === f.L) continue;
      fbox('pier', f, p - BW, p + BW, SOFF - BD, SOFF, 0, EO - 0.05, 't');
    }
    for (const f of FACES) {                                         // the coffers: two lighter beams per bay and a rib along the middle of the overhang
      const P = f.piers;
      for (let j = 0; j < P.length - 1; j++) for (const k of [1, 2]) { const q = P[j] + (P[j + 1] - P[j]) * k / 3; fbox('pier', f, q - 0.12, q + 0.12, SOFF - 0.32, SOFF, 0, EO - 0.05, 't'); }
      fbox('pier', f, -EO * 0.5, f.L + EO * 0.5, SOFF - 0.32, SOFF, EO * 0.5 - 0.11, EO * 0.5 + 0.11, 't');
      for (const q of [-EO * 0.5, f.L + EO * 0.5]) fbox('pier', f, q - 0.12, q + 0.12, SOFF - 0.32, SOFF, 0, EO - 0.05, 't');
    }
    lbox('pier', u0 + 0.05, u1 - 0.05, SOFF - 0.3, SOFF, v0 + 0.05, v0 + 0.3, 't'); lbox('pier', u0 + 0.05, u1 - 0.05, SOFF - 0.3, SOFF, v1 - 0.3, v1 - 0.05, 't');
    lbox('pier', u0 + 0.05, u0 + 0.3, SOFF - 0.3, SOFF, v0 + 0.3, v1 - 0.3, 't'); lbox('pier', u1 - 0.3, u1 - 0.05, SOFF - 0.3, SOFF, v0 + 0.3, v1 - 0.3, 't');
  }
  // ================================================================ south front: the level-1 balcony, the entrance stoop
  {
    const f = FACES[2], a = 6.6, b = 17.8, D = 1.6, y = LV(1);
    fbox('slab', f, a, b, y - 0.32, y + 0.04, 0, D, '');
    const rail = (s0, s1, t0, t1) => { const P0 = P3(f, s0, y + 0.04, t0), P1 = P3(f, s1, y + 0.04, t1), len = Math.hypot(P1[0] - P0[0], P1[2] - P0[2]); q4('railP', [P0, P1, [P1[0], y + 1.1, P1[2]], [P0[0], y + 1.1, P0[2]]], [0, 0, 1], [[0, 0], [len / 1.5, 0], [len / 1.5, 1], [0, 1]]); };
    rail(a + 0.05, b - 0.05, D - 0.06, D - 0.06); rail(a + 0.05, a + 0.05, 0, D - 0.06); rail(b - 0.05, b - 0.05, 0, D - 0.06);
    fbox('dark', f, a + 0.02, b - 0.02, y + 1.06, y + 1.12, D - 0.1, D - 0.02);
    // the south plaza (DAC south face / south entrance photos): asphalt at PLAZA from the wall out ~9 m past the eave, on a
    // board-formed retaining wall where the ground falls to the Glade (pipe rail on top), concrete planters along the wall
    const PD = EO + 9.0, s0p = -X0, s1p = WW + X0;
    {
      let gmin = 1e9; for (let q = s0p; q <= s1p; q += 2) for (let t = 0; t <= PD; t += 2) { const [u, v] = fp(f, q, t); gmin = Math.min(gmin, gAt(u, v)); }
      fbox('asph', f, s0p, s1p, PLAZA - 0.02, PLAZA, 0, PD, 'b');
      fbox('conc', f, s0p, s1p, gmin - 0.6, PLAZA - 0.02, PD - 0.3, PD, 't');                                   // south retaining wall
      fbox('conc', f, s0p - 0.3, s0p, gmin - 0.6, PLAZA + 0.08, 0, PD, '');                                    // west edge wall
      fbox('conc', f, s0p, s1p, PLAZA - 0.02, PLAZA + 0.12, PD - 0.3, PD, 'b');                                // curb on the edge
      fbox('conc', f, s0p, s1p, gmin - 0.6, PLAZA - 0.02, 0.3, PD - 0.3, 'tnsew');
      for (let q = s0p + 0.2; q < s1p - 7; q += 1.9) {                                                    // pipe rail where the drop is real
        const [u, v] = fp(f, q, PD + 0.6); if (PLAZA - gAt(u, v) < 0.7) continue;
        fbox('metal', f, q - 0.03, q + 0.03, PLAZA + 0.12, PLAZA + 1.07, PD - 0.18, PD - 0.12, 'b');
        fbox('metal', f, q - 0.03, q + 1.93, PLAZA + 1.04, PLAZA + 1.09, PD - 0.18, PD - 0.12, '');
        fbox('metal', f, q - 0.03, q + 1.93, PLAZA + 0.55, PLAZA + 0.59, PD - 0.17, PD - 0.13, '');
      }
    }
    // stoop: the landing at the doors, three treads down to the plaza, a handrail; a ramp east along the wall to the plaza
    const DS0 = 7.3, DS1 = 11.1, TR = (G0 - PLAZA) / 3;
    fbox('conc', f, DS0 - 0.5, DS1 + 0.3, PLAZA - 0.3, G0, 0, 1.7, 'b');
    for (let i = 1; i <= 2; i++) fbox('conc', f, DS0 - 0.5, DS1 - 0.6, PLAZA - 0.3, G0 - i * TR, 1.7, 1.7 + i * 0.33, 'b');
    for (const q of [DS0 - 0.2, (DS0 + DS1) / 2 - 0.4]) {
      fbox('metal', f, q - 0.025, q + 0.025, PLAZA, G0 + 0.95, 2.0, 2.05, 'b'); fbox('metal', f, q - 0.025, q + 0.025, G0, G0 + 0.95, 0.3, 0.35, 'b');
      lbox('metal', ...(() => { const A = P3(f, q - 0.025, 0, 0.3), B = P3(f, q + 0.025, 0, 2.05); return [Math.min(A[0], B[0]), Math.max(A[0], B[0])]; })(), G0 + 0.9, G0 + 0.95, ...(() => { const A = P3(f, q, 0, 0.3), B = P3(f, q, 0, 2.05); return [Math.min(A[2], B[2]), Math.max(A[2], B[2])]; })(), '');
    }
    {
      const r0 = DS1 + 0.3, r1 = 18.8, n = 8;                                                     // the ramp (1:20) between the wall and a planter
      for (let i = 0; i < n; i++) { const a0 = r0 + (r1 - r0) * i / n, a1 = r0 + (r1 - r0) * (i + 1) / n, y = G0 - (G0 - PLAZA) * (i + 0.5) / n; fbox('conc', f, a0, a1, PLAZA - 0.3, y, 0.2, 1.7, 'b'); }
      for (const t of [0.35, 1.6]) {
        for (let q = r0 + 0.3; q < r1; q += 1.8) fbox('metal', f, q - 0.025, q + 0.025, PLAZA, G0 + 0.92, t - 0.025, t + 0.025, 'b');
        fbox('metal', f, r0, r1, G0 + 0.86, G0 + 0.91, t - 0.03, t + 0.03, '');
      }
      // planters (board-formed concrete, shrubs) west of the stoop and south of the ramp, and one east of it
      const RP = rng(31);
      for (const [a0, a1, t0, t1] of [[0.5, DS0 - 0.7, 0.3, 1.8], [r0 - 0.2, r1 + 0.6, 1.9, 3.0], [r1 + 1.0, WW - 0.6, 0.0, 1.8]]) {
        fbox('conc', f, a0, a1, PLAZA - 0.2, PLAZA + 0.55, t0, t1, '');
        for (let q = a0 + 0.6; q < a1 - 0.4; q += 0.9 + RP() * 0.5) {
          const [u, v] = fp(f, q, (t0 + t1) / 2), r = 0.45 + RP() * 0.35, g = new THREE.IcosahedronGeometry(r, 0);
          const m = new THREE.Mesh(g, mats.plant); m.position.set(u, PLAZA + 0.55 + r * 0.35, v); m.scale.set(1.2, 0.75 + RP() * 0.4, 1.0); m.rotation.y = RP() * 6; m.castShadow = true; bldg.add(m);
        }
      }
      // the bronze saber-tooth cat on its boulder in front of the ramp planter (DAC south face photo)
      const [cu, cv] = fp(f, 14.4, 3.9);
      const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(0.75, 1), mats.rock); rock.scale.set(1.25, 0.45, 0.95); rock.position.set(cu, PLAZA + 0.2, cv); bldg.add(rock);
      const cat = new THREE.Group(); cat.position.set(cu, PLAZA + 0.48, cv); cat.rotation.y = 0.4; bldg.add(cat);
      const part = (geo, x, y, z, sx, sy, sz, rz = 0) => { const m = new THREE.Mesh(geo, mats.bronze); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.z = rz; m.castShadow = true; cat.add(m); };
      const sp = new THREE.IcosahedronGeometry(0.5, 1), bx = new THREE.BoxGeometry(1, 1, 1);
      part(sp, 0, 0.55, 0, 0.55, 0.85, 0.5, -0.35);                     // haunches and chest, sitting up
      part(sp, 0.18, 1.15, 0, 0.3, 0.3, 0.3);                           // head
      part(sp, 0.4, 1.1, 0, 0.2, 0.14, 0.18);                           // muzzle
      for (const z of [-0.12, 0.12]) { part(bx, 0.28, 0.45, z, 0.1, 0.9, 0.1); part(bx, 0.46, 0.95, z * 0.6, 0.03, 0.22, 0.03, 0.1); }   // forelegs, sabre teeth
    }
    lights.push([...P3(f, 9.2, G0 + 3.0, 1.0)]);
    for (const s of [8.2, 10.2, 15.4]) fbox('lamp', f, s - 0.15, s + 0.15, y - 0.36, y - 0.32, 0.5, 0.8, 't');
  }
  // ================================================================ the west bay (1999)
  {
    const [u0, u1, v0, v1] = BAY, y1 = LV(1);
    const floorY = Math.max(gAt(u0 + 0.5, v0 + 2), gAt(u0 + 0.5, v1 - 2), gAt(X0 - 1, (v0 + v1) / 2)) + 0.04;
    lbox('pave', u0, u1, floorY - 0.5, floorY, v0, v1, 'b');
    for (let k = 2; k <= 5; k++) {
      const y = LV(k);
      lbox('slab', u0, u1, y - 0.36, y + 0.1, v0, v1, '');
      if (k === 5) continue;
      // glass box north of BOXV, its west, north and south walls glazed
      const g0 = y + 0.1, g1 = LV(k + 1) - 0.36, cu0 = u0 + 0.3;
      q4('cur', [[cu0, g0, BOXV], [cu0, g0, v1 - 0.3], [cu0, g1, v1 - 0.3], [cu0, g1, BOXV]], [-1, 0, 0], [[0, 0], [(v1 - 0.3 - BOXV) / 2.2, 0], [(v1 - 0.3 - BOXV) / 2.2, 1], [0, 1]]);
      q4('cur', [[u1, g0, v1 - 0.3], [cu0, g0, v1 - 0.3], [cu0, g1, v1 - 0.3], [u1, g1, v1 - 0.3]], [0, 0, 1], [[0, 0], [(u1 - cu0) / 2.2, 0], [(u1 - cu0) / 2.2, 1], [0, 1]]);
      q4('cur', [[cu0, g0, BOXV], [u1, g0, BOXV], [u1, g1, BOXV], [cu0, g1, BOXV]], [0, 0, -1], [[0, 0], [(u1 - cu0) / 2.2, 0], [(u1 - cu0) / 2.2, 1], [0, 1]]);
      lbox('dark', cu0 - 0.04, cu0 + 0.06, g0, g1, BOXV - 0.04, BOXV + 0.06, 'tb'); lbox('dark', cu0 - 0.04, cu0 + 0.06, g0, g1, v1 - 0.36, v1 - 0.26, 'tb');
      for (let v = BOXV + 1.1; v < v1 - 0.5; v += 1.1) lbox('dark', cu0 - 0.05, cu0 + 0.02, g0, g1, v - 0.03, v + 0.03, 'tb');   // mullions
      for (const yy of [g0 + 0.8, g1 - 0.55]) lbox('dark', cu0 - 0.05, cu0 + 0.02, yy - 0.03, yy + 0.03, BOXV, v1 - 0.3, '');
      for (let u = cu0 + 1.1; u < u1 - 0.3; u += 1.1) lbox('dark', u - 0.03, u + 0.03, g0, g1, v1 - 0.33, v1 - 0.26, 'tb');
      for (let v = v0 + 0.06; v <= BOXV; v += (BOXV - v0 - 0.06) / 3) lbox('dark', u0 + 0.03, u0 + 0.09, y + 0.1, y + 1.2, v - 0.03, v + 0.03, 'tb');   // rail posts
      lbox('dark', u0 + 0.02, u0 + 0.1, y + 1.15, y + 1.21, v0 + 0.02, BOXV, ''); lbox('dark', u0 + 0.02, u1, y + 1.15, y + 1.21, v0 + 0.02, v0 + 0.1, '');
      // balcony rail (horizontal bars) on the west and south edges
      const ry = y + 0.1, rh = 1.1;
      q4('railB', [[u0 + 0.06, ry, v0 + 0.06], [u0 + 0.06, ry, BOXV], [u0 + 0.06, ry + rh, BOXV], [u0 + 0.06, ry + rh, v0 + 0.06]], [-1, 0, 0], [[0, 0], [(BOXV - v0) / 1.5, 0], [(BOXV - v0) / 1.5, 1], [0, 1]]);
      q4('railB', [[u1, ry, v0 + 0.06], [u0 + 0.06, ry, v0 + 0.06], [u0 + 0.06, ry + rh, v0 + 0.06], [u1, ry + rh, v0 + 0.06]], [0, 0, -1], [[0, 0], [(u1 - u0) / 1.5, 0], [(u1 - u0) / 1.5, 1], [0, 1]]);
    }
    // terrace rail on the bay's roof (level 5)
    {
      const ry = LV(5) + 0.1, rh = 1.1;
      q4('railB', [[u0 + 0.06, ry, v0 + 0.06], [u0 + 0.06, ry, v1 - 0.06], [u0 + 0.06, ry + rh, v1 - 0.06], [u0 + 0.06, ry + rh, v0 + 0.06]], [-1, 0, 0], [[0, 0], [(v1 - v0) / 1.5, 0], [(v1 - v0) / 1.5, 1], [0, 1]]);
      for (const v of [v0 + 0.06, v1 - 0.06]) q4('railB', [[u1, ry, v], [u0 + 0.06, ry, v], [u0 + 0.06, ry + rh, v], [u1, ry + rh, v]], [0, 0, v < 30 ? -1 : 1], [[0, 0], [(u1 - u0) / 1.5, 0], [(u1 - u0) / 1.5, 1], [0, 1]]);
    }
    // structure: square piers at the bay's ends and behind the balconies, a round column at level 1
    for (const [a0, a1, b0, b1] of [[u0, u0 + 0.6, v0, v0 + 0.6], [u0, u0 + 0.6, v1 - 0.6, v1]]) lbox('pier', a0, a1, floorY - 0.5, LV(2) - 0.36, b0, b1, 'tb');
    lbox('pier', X0 - 1.75, X0 - 1.2, floorY - 0.5, LV(5) - 0.36, v0 + 0.8, v0 + 1.35, 'tb');
    {
      const cu = u0 + 0.55, cv = BOXV, r = 0.3, n = 12;
      for (let i = 0; i < n; i++) {
        const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2, am = (a0 + a1) / 2;
        q4('pier', [[cu + Math.cos(a0) * r, floorY, cv + Math.sin(a0) * r], [cu + Math.cos(a1) * r, floorY, cv + Math.sin(a1) * r], [cu + Math.cos(a1) * r, LV(2) - 0.36, cv + Math.sin(a1) * r], [cu + Math.cos(a0) * r, LV(2) - 0.36, cv + Math.sin(a0) * r]],
          [Math.cos(am), 0, Math.sin(am)], [[i / n * 1.9, floorY], [(i + 1) / n * 1.9, floorY], [(i + 1) / n * 1.9, LV(2)], [i / n * 1.9, LV(2)]]);
      }
    }
    // the "McCone Henge" board on the back wall, downlights in the undercroft ceiling
    q4('sign', [[X0 - 0.03, floorY + 1.0, BOXV + 1.2], [X0 - 0.03, floorY + 1.0, BOXV + 4.0], [X0 - 0.03, floorY + 2.4, BOXV + 4.0], [X0 - 0.03, floorY + 2.4, BOXV + 1.2]], [-1, 0, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    for (const v of [v0 + 2.4, BOXV + 1.6, v1 - 3.0]) lbox('lamp', X0 - 2.2, X0 - 1.9, LV(2) - 0.4, LV(2) - 0.36, v - 0.15, v + 0.15, 't');
    lights.push([X0 - 2.0, LV(2) - 1.0, BOXV]);
    // McCone Henge: boulders along the west walk (refs: DAC west face, flickr 3044766309)
    const RK = rng(77);
    for (const [u, v, s] of [[-6.2, 21.5, 0.9], [-5.8, 37.0, 1.0], [-7.5, 31.5, 0.7], [-4.9, 19.4, 0.6], [-8.6, 25.5, 0.8], [-6.8, 40.5, 0.85]]) {
      const gy = gAt(u, v), geo = new THREE.DodecahedronGeometry(s, 0);   // shared corners move together (a hash of the position), so no cracks
      const pa = geo.attributes.position, h = (x, y, z) => { const t = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719 + s * 11.1) * 43758.5453; return t - Math.floor(t); };
      for (let i = 0; i < pa.count; i++) { const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i), k = 0.8 + h(+x.toFixed(3), +y.toFixed(3), +z.toFixed(3)) * 0.4; pa.setXYZ(i, x * k, y * k, z * k); }
      geo.computeVertexNormals(); const m = new THREE.Mesh(geo, mats.rock); m.position.set(u, gy + s * 0.25, v); m.scale.set(1.3, 0.75, 1.0); m.rotation.y = RK() * 6; m.castShadow = true; bldg.add(m);
    }
  }
  // ================================================================ roof: the penthouse and the plant
  {
    const [p0, p1, q0, q1, ph] = PENT, top = ROOFT + ph;
    lbox('pier', p0, p1, ROOFT - 0.1, top, q0, q1, 't');
    q4('roof', [[p0, top, q0], [p0, top, q1], [p1, top, q1], [p1, top, q0]], [0, 1, 0], [[p0, q0], [p0, q1], [p1, q1], [p1, q0]]);
    lbox('fascia', p0 - 0.08, p1 + 0.08, top - 0.25, top + 0.08, q0 - 0.08, q1 + 0.08, 'b');
    lbox('pier', p0 + 2.0, p1 - 3.0, top, top + 1.6, q1 - 9.0, q1 - 3.0, 'b');      // the lift overrun / stair head near the south end
    for (let v = q0 + 3; v < q1 - 4; v += 7.5) q4('louvre', [[p1 + 0.02, ROOFT + 0.6, v], [p1 + 0.02, ROOFT + 0.6, v + 3.6], [p1 + 0.02, top - 0.6, v + 3.6], [p1 + 0.02, top - 0.6, v]], [1, 0, 0], [[v, ROOFT], [v + 3.6, ROOFT], [v + 3.6, top], [v, top]]);
    for (let v = q0 + 6; v < q1 - 4; v += 12) q4('louvre', [[p0 - 0.02, ROOFT + 0.6, v + 3.0], [p0 - 0.02, ROOFT + 0.6, v], [p0 - 0.02, top - 0.6, v], [p0 - 0.02, top - 0.6, v + 3.0]], [-1, 0, 0], [[v, ROOFT], [v + 3, ROOFT], [v + 3, top], [v, top]]);
    for (const [u, v, a, b, h] of [[22.5, 16.0, 2.4, 2.4, 1.4], [23.0, 31.0, 2.0, 3.0, 1.2], [22.0, 44.0, 2.2, 2.2, 1.3], [21.5, 58.5, 3.0, 2.0, 1.5], [10.5, 64.0, 2.0, 2.0, 1.0], [4.2, 20.0, 1.6, 1.6, 0.9]]) {
      lbox('louvre', u, u + a, ROOFT, ROOFT + h, v, v + b, 'bt');
      lbox('metal', u - 0.05, u + a + 0.05, ROOFT + h, ROOFT + h + 0.1, v - 0.05, v + b + 0.05, 'b');
    }
    for (const [u, v, h] of [[3.2, 12.0, 2.6], [12.5, 14.0, 2.2], [16.0, 30.0, 1.8]]) {                // masts (the Seismo Lab's GPS / radio antennas)
      const yb0 = u > p0 && u < p1 && v > q0 && v < q1 ? top : ROOFT;
      lbox('metal', u - 0.04, u + 0.04, yb0, yb0 + h, v - 0.04, v + 0.04, 'b'); lbox('fascia', u - 0.15, u + 0.15, yb0 + h, yb0 + h + 0.18, v - 0.15, v + 0.15, 'b');
    }
    // roof curb round the eave, the paver walkway on the west strip, dark hatches/skylights (aerial)
    lbox('fascia', 0, W, ROOFT, ROOFT + 0.15, 0, 0.25, 'b'); lbox('fascia', 0, W, ROOFT, ROOFT + 0.15, L - 0.25, L, 'b');
    lbox('fascia', 0, 0.25, ROOFT, ROOFT + 0.15, 0.25, L - 0.25, 'b'); lbox('fascia', W - 0.25, W, ROOFT, ROOFT + 0.15, 0.25, L - 0.25, 'b');
    for (let v = 26; v < 66; v += 1.25) { if ((v * 7) % 3 < 1) continue; lbox('paver', 5.2, 6.4, ROOFT, ROOFT + 0.05, v, v + 1.1, 'b'); }
    for (let v = 64; v < 67; v += 1.25) for (let u = 6.6; u < 22; u += 1.25) lbox('paver', u, u + 1.1, ROOFT, ROOFT + 0.05, v, v + 1.1, 'b');
    for (const [u, v, a, b] of [[4.2, 4.2, 3.4, 0.9], [4.6, 6.4, 0.9, 2.6], [4.9, 22.0, 0.9, 1.8], [5.2, 25.0, 0.9, 1.8]]) lbox('dark', u, u + a, ROOFT, ROOFT + 0.2, v, v + b, 'b');
    for (const [u, v, h] of [[23.7, 17.2, 1.5], [24.0, 32.5, 1.3], [23.1, 45.1, 1.4]]) for (const du of [-0.55, 0.55]) {   // condenser fans on the plant
      const n = 10, r = 0.4, cy = ROOFT + h + 0.02;
      for (let i = 0; i < n; i++) { const a0 = i / n * 6.283, a1 = (i + 1) / n * 6.283; q4('dark', [[u + du, cy, v], [u + du + Math.cos(a0) * r, cy, v + Math.sin(a0) * r], [u + du + Math.cos(a1) * r, cy, v + Math.sin(a1) * r], [u + du, cy, v]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]); }
    }
    // penthouse: steel doors and a ladder to its roof
    for (const v of [q0 + 2.0, q1 - 12.0]) lbox('dark', p0 - 0.06, p0, ROOFT, ROOFT + 2.2, v, v + 1.0, 'b');
    lbox('dark', p1, p1 + 0.06, ROOFT, ROOFT + 2.2, q1 - 4.0, q1 - 2.2, 'b');
    for (let y = ROOFT + 0.3; y < top; y += 0.3) lbox('metal', p1 + 0.05, p1 + 0.25, y, y + 0.03, q0 + 1.0, q0 + 1.5, '');
  }

  // ---------------------------------------------------------------- meshes
  let tris = 0;
  for (const [k, b] of Gb) {
    if (!mats[k]) { console.warn('[mccone] no material', k); continue; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mats[k]); m.name = 'mccone_' + k;
    m.castShadow = !/^(win|band|cur|door|soffit|lamp|rail|sign)/.test(k); m.receiveShadow = true;
    bldg.add(m); tris += b.p.length / 9;
  }
  if (NIGHT || DUSK) for (const [u, y, v] of lights.slice(0, 2)) { const pl = new THREE.PointLight(0xffd29a, NIGHT ? 10 : 5, 14, 1.6); pl.position.set(u, y, v); bldg.add(pl); }
  info.triangles = Math.round(tris); info.ms = Math.round(performance.now() - t0); info.calls = Gb.size;
  root.userData.triangles = Math.round(tris);
  return root;
}
