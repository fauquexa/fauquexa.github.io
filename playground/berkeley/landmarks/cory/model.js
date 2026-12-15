// Cory Hall (UC Berkeley EECS, 1950; fifth floor 1985 by Crosby Thornton Marshall, the "computer chip" crown) - hand-built landmark model.
// Rebuilt from photos (opus/refs/INDEX.md) and Google/ESRI aerials; see opus/NOTES.md for the ground truth.
// Plan: OSM relation 18935 (outer way 24024291, courtyard way 431329575), squared to its four wall lines. Local frame: origin O, x east,
// z south, y absolute. The ground falls 10 m from Hearst Avenue (north, floor 2 at the street) to the service yard and the walk to
// Hearst Mining Circle (south and south-west, floor 1 at grade).
// Facade (all sides): pale precast-panel concrete; floors 1 and M with 4-light steel sash windows; floors 2-3 behind tall 4 x 12-light
// windows; floor 4 small windows between pilaster stems; the 1985 fifth floor recessed behind "chip pin" bracket blocks under a thick
// cantilevered lid with a copper gutter. Corner pavilions; four arched pediments with roundels (two over the Hearst entrances, two at
// the south-west corner over the floor-1 entrance and the A. Richard Newton bridge to Sutardja Dai Hall).
import * as THREE from 'three';
import { Batcher, M, instanced } from '../doe/lib.js';
import { envGradient, envNight, rng } from '../doe/tex.js?v=2';
import { panelTex, doorTex, ribbonTex, gridSashTex, medallionTex, lettersTex, roofTex } from './tex.js?v=3';
import { splitTrees } from '../trees/model.js';
import { zbias } from '../trees/zbias.js';

// ------------------------------------------------------------------ plan
const O = [20.0, -330.0];
// wall lines (world): each through a point, along a direction (fitted to the OSM nodes)
const LN = {
  N: [[-1.21, -355.25], [31.78, -5.39]],
  E: [[61.02, -322.32], [9.47, 32.18]],
  S: [[56.42, -314.98], [-53.70, 16.28]],
  W: [[-8.85, -311.25], [-9.27, -32.29]],
};
function meet(a, b) {
  const [[ax, az], [adx, adz]] = a, [[bx, bz], [bdx, bdz]] = b, den = adx * bdz - adz * bdx;
  const t = ((bx - ax) * bdz - (bz - az) * bdx) / den;
  return [ax + adx * t, az + adz * t];
}
const CW = { NW: meet(LN.W, LN.N), NE: meet(LN.N, LN.E), SE: meet(LN.E, LN.S), SW: meet(LN.S, LN.W) };
const HOLE_W = [[29.34, -340.51], [33.53, -326.27], [14.57, -320.75], [10.37, -334.99]];
const area2 = (p) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0);
const orient = (p, neg) => ((area2(p) < 0) === neg ? p : [...p].reverse());
const loc = (p) => p.map(([x, z]) => [x - O[0], z - O[1]]);
// outer ring NW -> SW -> SE -> NE (shoelace < 0: outward normal (-dz, dx)); courtyard ring with its normal pointing into the court
const PW = [CW.NW, CW.SW, CW.SE, CW.NE];
const P = loc(orient(PW, true)), H = loc(orient(HOLE_W, false));

function offsetPoly(poly, d) {                     // along the outward normal (-dz, dx) of each edge, mitred
  const n = poly.length, out = [];
  const nrm = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); return [-dz / l, dx / l]; };
  for (let i = 0; i < n; i++) {
    const a = nrm(poly[(i + n - 1) % n], poly[i]), b = nrm(poly[i], poly[(i + 1) % n]), k = d / (1 + a[0] * b[0] + a[1] * b[1]);
    out.push([poly[i][0] + k * (a[0] + b[0]), poly[i][1] + k * (a[1] + b[1])]);
  }
  return out;
}
const toW = (poly) => poly.map(([x, z]) => [x + O[0], z + O[1]]);
export const footprint = toW(offsetPoly(P, 1.2));
export const carveLayers = ['zone', 'props'];
export const carveAboveY = 50.0;
export const carveRegions = [
  { poly: footprint, aboveY: 50.0, layers: ['site'] },                     // old paths and terraces under the building
  { poly: toW(offsetPoly(P, 3.2)), aboveY: 78.0, layers: ['zone'] },       // the old block's top band stuck out 1.5 m past the walls
];

// ------------------------------------------------------------------ heights (absolute; see NOTES.md)
const F1 = 55.4, FM = 60.2, F2 = 65.4, F5 = 76.6;
const TIERS = [                                     // window tiers of a regular bay: y0, y1, glass kind
  { y0: 56.0, y1: 59.4, k: 'w46' },                // floor 1
  { y0: 60.8, y1: 64.4, k: 'w47' },                // floor M
  { y0: 65.9, y1: 72.3, k: 'tall' },               // floors 2-3: the tall lab windows
  { y0: 73.3, y1: 75.7, k: 'w44' },                // floor 4, between the piers
];
const TIERS_S = TIERS.map((t, i) => (i === 3 ? { y0: 73.5, y1: 75.4, k: 'small', w: 1.25 } : t));   // the south front: small floor-4 windows
const PAV_TIERS = [
  { y0: 56.0, y1: 59.4, k: 'w46' }, { y0: 60.8, y1: 64.4, k: 'w47' }, { y0: 65.9, y1: 72.3, k: 'tall' }, { y0: 73.3, y1: 75.7, k: 'w44', w: 2.0 },
];
const WT = 0.5;                                     // wall thickness in front of the dark core
const LEDGE0 = 76.3, LEDGE1 = 76.8;                 // the old parapet line, floor of the fifth-floor recess
const REC5 = 1.05;                                  // fifth-floor glass set back behind the wall face
const SOFF = 81.2, LIDTOP = 83.6, LIP = 83.85, LIDOUT = 2.2;     // lid soffit, top, copper gutter, overhang
const PJ = 0.5, PTOP = 77.9;                        // pavilions project 0.5 m; their wall rises to 77.9
const PITCH = 3.35, WIN = 1.75;
const STEM = 1.5, SP = 0.35, BRO = 1.6;             // pier width and projection, bracket block projection

// pavilions and doors (world points snapped onto their wall)
const ARCHES = [[-1.21, -355.25, 'N'], [30.57, -360.64, 'N'], [2.72, -298.70, 'S'], [-6.44, -302.84, 'W']];
const DOORS = [
  { x: -1.21, z: -355.25, y: F2, name: 'hearst-west', lit: true },        // NW entrance, floor 2 (automatic), steps down to Hearst
  { x: 30.57, z: -360.64, y: F2, name: 'hearst-east', lit: true },        // floor 2, level with the sidewalk
  { x: 2.72, z: -298.70, y: F1, name: 'south', lit: false },              // floor 1 under the south-west pediment
  { x: -6.44, z: -302.84, y: F1, name: 'southwest', lit: true },          // floor 1, SW automatic entrance below the bridge
  { x: 56.42, z: -314.98, y: null, name: 'service-se' },                  // at grade by the south-east corner
  { x: -8.85, z: -311.25, y: null, name: 'west' },                        // at grade on the walk to Sutardja Dai
  { x: -6.44, z: -302.84, y: 69.9, name: 'bridge', bridge: true },        // off the Newton bridge
];
const BRIDGE = { at: [-6.44, -302.84], deck: 69.9, len: 16.6, w: 3.0 };  // A. Richard Newton Bridge to Sutardja Dai Hall
// roof plant (world x0, x1, z0, z1, height, material): read off the z21 aerial, whose roof sits 8.5 m north of the footprint (lean)
const PLANT = [
  [3.9, 11.5, -344.4, -336.8, 3.3, 'lid'],          // stair / elevator penthouse north-west of the court
  [-0.3, 8.0, -348.5, -345.7, 2.2, 'louver'],       // air handler along the north side
  [38.4, 45.6, -345.0, -331.3, 2.7, 'louver'],      // long louvered units east of the court
  [45.8, 48.0, -343.0, -334.0, 1.5, 'metal'],
  [19.8, 29.0, -319.6, -316.1, 1.9, 'louver'],      // unit south of the court
  [-0.3, 7.3, -314.2, -306.6, 2.4, 'lid'],          // screened equipment yard, south-west
  [-2.3, 3.6, -332.7, -317.6, 0.9, 'louver'],       // ribbed vent bank, west
  [-3.3, -1.6, -343.0, -336.5, 0.6, 'metal'],       // row of hatches
  [16.0, 18.5, -352.0, -350.0, 1.3, 'metal'], [33.0, 35.5, -350.0, -348.0, 1.5, 'metal'],
  [34.0, 37.5, -342.0, -330.0, 0.9, 'metal'],       // pipe racks
];
const STACKS = [[36.0, -339.0], [36.5, -335.0], [36.0, -331.0], [12.5, -347.5], [24.0, -345.0], [9.0, -321.0]];

// ------------------------------------------------------------------ trees: remove the old trees that clip the building
const inPoly = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const segDist = (p, x, z) => { let m = 1e9; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); m = Math.min(m, Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz)); } return m; };
const SOLID = toW(offsetPoly(P, PJ)), HOLEW = toW(H);
const BRIDGE_POLY = (() => {                       // world rectangle of the bridge (for the tree test)
  const [x, z] = BRIDGE.at, d = [CW.NW[0] - CW.SW[0], CW.NW[1] - CW.SW[1]], l = Math.hypot(...d), u = [d[0] / l, d[1] / l], n = [-u[1], u[0]];
  const w = BRIDGE.w / 2 + 0.3, L = BRIDGE.len;
  return [[x + u[0] * w, z + u[1] * w], [x - u[0] * w, z - u[1] * w], [x - u[0] * w + n[0] * L, z - u[1] * w + n[1] * L], [x + u[0] * w + n[0] * L, z + u[1] * w + n[1] * L]];
})();
function clipping(treesRoot, margin = 0.5) {
  const box = [Math.min(...PW.map((p) => p[0])) - 25, Math.max(...PW.map((p) => p[0])) + 22, Math.min(...PW.map((p) => p[1])) - 22, Math.max(...PW.map((p) => p[1])) + 22];
  const { meshes, trees } = splitTrees(treesRoot, box), bad = [];
  for (const t of trees) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, y1 = -1e9;
    for (const { mesh, id } of t.parts) { const s = mesh.comps.get(id); x0 = Math.min(x0, s.mn[0]); x1 = Math.max(x1, s.mx[0]); z0 = Math.min(z0, s.mn[2]); z1 = Math.max(z1, s.mx[2]); y1 = Math.max(y1, s.mx[1]); }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, r = Math.max(x1 - x0, z1 - z0) / 2 * 0.92;
    if (!isFinite(r) || cx < box[0] || cx > box[1] || cz < box[2] || cz > box[3]) continue;
    const solid = (x, z) => inPoly(SOLID, x, z) && !inPoly(HOLEW, x, z);
    const near = Math.min(segDist(SOLID, cx, cz), segDist(HOLEW, cx, cz));
    const lidHit = y1 > SOFF - 0.5 && segDist(SOLID, cx, cz) < r + LIDOUT + margin;       // a crown reaching up under the lid
    const bridgeHit = y1 > BRIDGE.deck - 1.5 && (inPoly(BRIDGE_POLY, cx, cz) || segDist(BRIDGE_POLY, cx, cz) < r * 0.8);
    if (solid(cx, cz) || near < r + margin || lidHit || bridgeHit || solid(t.x, t.z) || Math.min(segDist(SOLID, t.x, t.z), segDist(HOLEW, t.x, t.z)) < 1.2) bad.push(t);
  }
  return { meshes, bad };
}
export function clearTrees(treesRoot) {
  const first = clipping(treesRoot), dead = new Map();
  for (const t of first.bad) for (const { mesh, id } of t.parts) { let s = dead.get(mesh); if (!s) dead.set(mesh, s = new Set()); s.add(id); }
  for (const [e, ids] of dead) {
    const keep = []; let changed = false;
    for (let t = 0; t < e.idx.length; t += 3) { if (ids.has(e.comp[t / 3])) { changed = true; continue; } keep.push(e.idx[t], e.idx[t + 1], e.idx[t + 2]); }
    if (changed) { e.m.geometry.setIndex(keep); if (e.m.geometry.boundsTree) e.m.geometry.boundsTree = undefined; }
  }
  const after = clipping(treesRoot).bad.length;
  window.__coryTrees = { before: first.bad.length, after };
  console.log('[cory] trees clipping before', first.bad.length, 'after', after);
  return first.bad.length;
}

// ------------------------------------------------------------------ build
export async function build(THREE_, ctx) {
  const T = ctx.time || 'day', NIGHT = T === 'night', DUSK = T === 'dusk';
  const root = new THREE.Group(); root.name = 'cory';
  const bldg = new THREE.Group(); bldg.position.set(O[0], 0, O[1]); root.add(bldg);
  const B = new Batcher(), R = rng(1950);
  const gAt = (x, z) => ctx.sampleGround(x + O[0], z + O[1]);
  const mul = (A, Bm) => new THREE.Matrix4().multiplyMatrices(A, Bm);

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const copT = ctx.texPair('copper_patina');
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const LIFT = NIGHT ? 0 : DUSK ? 0.1 : 0.3;
  const mk = (map, rep, o = {}) => { map.repeat.set(rep, rep); return std({ map, roughness: 0.88, emissive: 0x4a463e, emissiveIntensity: LIFT, ...o }); };
  const mats = {
    wall: mk(panelTex({ seed: 3, base: [222, 220, 213] }), 1 / 4, { color: 0xffffff }),
    lid: mk(panelTex({ seed: 5, base: [228, 226, 219] }), 1 / 4, { color: 0xffffff }),
    base: mk(panelTex({ seed: 8, base: [200, 198, 190], joints: false }), 1 / 4),
    trim: std({ color: 0xd9d4c6, roughness: 0.86, emissive: 0x4a463e, emissiveIntensity: LIFT }),
    step: std({ color: 0xbdb8aa, roughness: 0.92, emissive: 0x4a463e, emissiveIntensity: LIFT }),
    alum: std({ color: 0x9a9fa1, roughness: 0.4, metalness: 0.6, envMap: env, envMapIntensity: 0.5 }),
    louver: std({ color: 0xb9bcba, roughness: 0.6, metalness: 0.3, emissive: 0x3a3a3a, emissiveIntensity: LIFT }),
    metal: std({ color: 0x8b9092, roughness: 0.5, metalness: 0.5 }),
    dark: std({ color: 0x1b1916, roughness: 0.95 }),
    slot: std({ color: 0x46484a, roughness: 0.95 }),
    roof: mk(roofTex(), 1 / 8, { roughness: 0.95 }),
    pad: std({ color: 0xa88f6c, roughness: 0.95 }),
    copper: std({ map: copT.albedo, normalMap: copT.normal, color: 0x86b8a0, metalness: 0.3, roughness: 0.55, envMap: env, envMapIntensity: 0.35, emissive: 0x2a4a3a, emissiveIntensity: LIFT * 0.6 }),
    medal: std({ map: medallionTex(), metalness: 0.35, roughness: 0.5, envMap: env, envMapIntensity: 0.3, emissive: 0x404038, emissiveIntensity: LIFT }),
    letters: std({ map: lettersTex('CORY HALL'), transparent: true, alphaTest: 0.3, roughness: 0.9, depthWrite: false }),
    steel: std({ color: 0x6f7376, roughness: 0.5, metalness: 0.55, envMap: env, envMapIntensity: 0.4 }),
    railglass: std({ color: 0xcfe0e6, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.35, envMap: env, envMapIntensity: 0.6, depthWrite: false }),
    timber: std({ color: 0x8a5a33, roughness: 0.85 }),
    umbrella: std({ color: 0xa8332a, roughness: 0.8 }),
    deckc: std({ color: 0xc9c3b4, roughness: 0.9, emissive: 0x4a463e, emissiveIntensity: LIFT }),
  };
  for (const m of ['map', 'normalMap']) if (mats.copper[m]) mats.copper[m].repeat.set(1 / 2, 1 / 2);
  const glassCache = new Map(), EI = NIGHT ? 1.45 : DUSK ? 1.1 : 0.03;
  const GL = { w46: [4, 6], w47: [4, 7], tall: [4, 12, 8], small: [2, 3], w44: [4, 4] };
  function glassKey(kind, lit) {
    const key = 'g_' + kind + (lit ? '_on' : '_off');
    if (!glassCache.has(key)) {
      let day, on;
      if (kind === 'rib') { day = ribbonTex(); on = ribbonTex({ lit: true }); }
      else if (kind === 'door') { day = doorTex(); on = doorTex({ lit: true }); }
      else { const [c, r, hop] = GL[kind]; day = gridSashTex(c, r, { seed: 3, hopper: hop ?? -1 }); on = gridSashTex(c, r, { lit: true, seed: 9, hopper: hop ?? -1 }); }
      glassCache.set(key, std({ map: day, color: 0xffffff, metalness: 0.2, roughness: 0.2, envMap: env, envMapIntensity: kind === 'door' ? 0.2 : kind === 'rib' ? 0.15 : 0.4, emissive: lit ? 0xffffff : 0x000000, emissiveMap: on, emissiveIntensity: lit ? EI * (kind === 'door' ? 0.6 : 1) : 0 }));
    }
    mats[key] = glassCache.get(key); return key;
  }
  const glassK = (kind, p = 0.5) => glassKey(kind, R() < p);

  // ---------------------------------------------------------------- geometry helpers (edge frame: s along, y up, t outward)
  const ebox = (key, Fm, s0, s1, y0, y1, t0, t1) => { if (s1 - s0 < 1e-3 || y1 - y0 < 1e-3 || t1 - t0 < 1e-3) return; B.add(key, new THREE.BoxGeometry(s1 - s0, y1 - y0, t1 - t0), mul(Fm, M((s0 + s1) / 2, (y0 + y1) / 2, (t0 + t1) / 2))); };
  function wallOpen(key, Fm, s0, s1, y0, y1, t0, t1, holes) {
    const ys = [...new Set([y0, y1, ...holes.flatMap((h) => [h[2], h[3]])])].filter((y) => y >= y0 - 1e-6 && y <= y1 + 1e-6).sort((a, b) => a - b);
    for (let i = 0; i < ys.length - 1; i++) {
      const ya = ys[i], yb = ys[i + 1], ym = (ya + yb) / 2;
      const cut = holes.filter((h) => h[2] < ym && h[3] > ym).sort((a, b) => a[0] - b[0]);
      let s = s0;
      for (const h of cut) { if (h[0] > s + 1e-3) ebox(key, Fm, s, h[0], ya, yb, t0, t1); s = Math.max(s, h[1]); }
      if (s1 > s + 1e-3) ebox(key, Fm, s, s1, ya, yb, t0, t1);
    }
  }
  const v2 = (poly) => poly.map(([x, z]) => new THREE.Vector2(x, -z));
  function slab(key, Ap, Hp, y0, y1) {                 // outline minus courtyard, extruded y0..y1
    const sh = new THREE.Shape(v2(Ap)); if (Hp) sh.holes.push(new THREE.Path(v2(Hp)));
    B.add(key, new THREE.ExtrudeGeometry(sh, { depth: y1 - y0, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y0, 0));
  }
  function ring(key, A, Bp, y0, y1) {
    const [big, small] = Math.abs(area2(A)) >= Math.abs(area2(Bp)) ? [A, Bp] : [Bp, A];
    slab(key, big, small, y0, y1);
  }
  const glass = (Fm, s0, s1, y0, y1, t, kind, p) => B.add(glassK(kind, p), new THREE.PlaneGeometry(s1 - s0, y1 - y0).translate((s0 + s1) / 2, (y0 + y1) / 2, t), Fm, { uv: false });
  const sill = (Fm, s0, s1, y, t) => ebox('trim', Fm, s0 - 0.05, s1 + 0.05, y - 0.12, y, t, 0.07);

  // ---------------------------------------------------------------- edges
  const mkEdges = (poly, hole) => poly.map((a, i) => {
    const b = poly[(i + 1) % poly.length], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), d = [dx / L, dz / L], n = [-d[1], d[0]];
    const Fm = new THREE.Matrix4().makeBasis(new THREE.Vector3(d[0], 0, d[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(n[0], 0, n[1])).setPosition(a[0], 0, a[1]);
    const side = hole ? 'court' : Math.abs(n[0]) > Math.abs(n[1]) ? (n[0] > 0 ? 'E' : 'W') : (n[1] > 0 ? 'S' : 'N');
    return { a, b, L, d, n, Fm, hole, side, doors: [], arches: [] };
  });
  const outer = mkEdges(P, false), court = mkEdges(H, true);
  const onEdge = (wx, wz) => {                       // nearest outer edge and the position along it
    const px = wx - O[0], pz = wz - O[1]; let best = null;
    for (const e of outer) { const s = (px - e.a[0]) * e.d[0] + (pz - e.a[1]) * e.d[1], t = (px - e.a[0]) * e.n[0] + (pz - e.a[1]) * e.n[1]; if (s < -1 || s > e.L + 1) continue; if (!best || Math.abs(t) < Math.abs(best.t)) best = { e, s, t }; }
    return best;
  };
  for (const [x, z] of ARCHES) { const h = onEdge(x, z); h.e.arches.push(h.s); }
  for (const dr of DOORS) { const h = onEdge(dr.x, dr.z); h.e.doors.push({ ...dr, s: h.s }); }
  const at = (e, s, t) => [e.a[0] + e.d[0] * s + e.n[0] * t, e.a[1] + e.d[1] * s + e.n[1] * t];
  const gE = (e, s, t) => gAt(...at(e, s, t));

  let nWin = 0, nSkip = 0;
  const lights = [], info = {};
  const AW = 5.6;
  for (const e of outer) {
    const { Fm, L } = e;
    // corner pavilion widths: narrower at the south-west corner, where the two pediments stand close to it
    const swEnd = (k) => { const c = k ? e.b : e.a, sw = loc([CW.SW])[0]; return Math.hypot(c[0] - sw[0], c[1] - sw[1]) < 0.5; };
    const cw0 = swEnd(0) ? 3.2 : 4.4, cw1 = swEnd(1) ? 3.2 : 4.4;
    const pav = [{ s0: 0, s1: cw0, kind: 'corner', end: 0 }, { s0: L - cw1, s1: L, kind: 'corner', end: 1 }];
    for (const c of e.arches) pav.push({ s0: c - AW / 2, s1: c + AW / 2, kind: 'arch' });
    pav.sort((a, b) => a.s0 - b.s0);
    for (let i = 1; i < pav.length; i++) if (pav[i].s0 < pav[i - 1].s1 + 0.6) pav[i].s0 = pav[i - 1].s1 + 0.6;   // keep a 0.6 m recessed joint
    // regular spans between pavilions -> bays
    const spans = [];
    for (let i = 0; i < pav.length - 1; i++) {
      const s0 = pav[i].s1, s1 = pav[i + 1].s0, len = s1 - s0;
      if (len < 2.6) { spans.push({ s0, s1, bays: [] }); continue; }
      const nb = Math.max(1, Math.round(len / PITCH)), w = len / nb;
      spans.push({ s0, s1, bays: Array.from({ length: nb }, (_, k) => ({ c: s0 + (k + 0.5) * w, w })) });
    }
    // ground along the face: the base runs down below it
    let gmin = 1e9;
    for (let k = 0; k <= 16; k++) gmin = Math.min(gmin, gE(e, L * k / 16, 0.7));
    const yb = gmin - 0.7;
    const gOut = (s0, s1) => Math.max(gE(e, s0, 0.9), gE(e, (s0 + s1) / 2, 0.9), gE(e, s1, 0.9));
    // doors -> the bay or pavilion that holds them
    for (const d of e.doors) {
      const g0 = gE(e, d.s, 1.2);
      d.sill = d.y != null ? Math.max(d.y, g0 + 0.02) : Math.max(g0 + 0.15, F1);
      d.hw = 1.15; d.top = d.sill + 2.9;
      const p = pav.find((q) => d.s > q.s0 - 0.1 && d.s < q.s1 + 0.1);
      if (p) { const pc = (p.s0 + p.s1) / 2; d.s = p.kind === 'arch' ? pc + 1.5 : pc; d.hw = p.kind === 'arch' ? 0.95 : d.hw; d.top = d.sill + 3.1; (p.doors = p.doors || []).push(d); if (d.bridge) e.bridgeS = d.s; continue; }
      let bb = null; for (const sp of spans) for (const b of sp.bays) if (!bb || Math.abs(b.c - d.s) < Math.abs(bb.c - d.s)) bb = b;
      if (bb) { d.s = bb.c; d.hw = Math.min(1.15, bb.w / 2 - 0.4); (bb.doors = bb.doors || []).push(d); }
    }
    const holesFor = (c, ww, tiers, doors, keepBuried) => {
      const hs = [], ws = [];
      for (const tr of tiers) {
        const hw = (tr.w || ww) / 2;
        if ((doors || []).some((d) => d.sill < tr.y1 && d.top > tr.y0 && Math.abs(d.s - c) < d.hw + hw + 0.2)) continue;
        if (!keepBuried && gOut(c - hw, c + hw) > tr.y0 - 0.25) { nSkip++; continue; }
        hs.push([c - hw, c + hw, tr.y0, tr.y1]); ws.push([c - hw, c + hw, tr.y0, tr.y1, tr.k]);
      }
      for (const d of doors || []) hs.push([d.s - d.hw, d.s + d.hw, d.sill, d.top]);
      return { hs, ws };
    };

    // ---- regular spans: recessed window wall between full-height piers; the piers end in the chip-pin brackets under the lid
    const tiers = e.side === 'S' ? TIERS_S : TIERS;
    for (const sp of spans) {
      const hs = [], ws = [];
      for (const b of sp.bays) { const r = holesFor(b.c, WIN, tiers, b.doors); hs.push(...r.hs); ws.push(...r.ws); }
      wallOpen('base', Fm, sp.s0, sp.s1, yb, F1, -WT, 0, hs.filter((h) => h[2] < F1));
      wallOpen('wall', Fm, sp.s0, sp.s1, F1, LEDGE0, -WT, 0, hs);
      for (const w of ws) { glass(Fm, w[0], w[1], w[2], w[3], -0.3, w[4], w[4] === 'tall' ? 0.6 : 0.5); sill(Fm, w[0], w[1], w[2], -0.3); nWin++; }
      ebox('trim', Fm, sp.s0, sp.s1, LEDGE0, LEDGE1, -REC5 - 0.1, 0.12);                                      // old parapet line / recess floor
      if (sp.bays.length) for (const b of sp.bays) { glass(Fm, b.c - b.w / 2, b.c + b.w / 2, LEDGE1, SOFF, -REC5, 'rib', 0.5); nWin++; }
      else ebox('wall', Fm, sp.s0, sp.s1, LEDGE1, SOFF, -REC5 - 0.1, -0.2);
      if (sp.bays.length) {
        const lines = [sp.s0 + STEM / 2, ...sp.bays.slice(1).map((b) => b.c - b.w / 2), sp.s1 - STEM / 2];
        for (const c of lines) {
          const a = c - STEM / 2, b = c + STEM / 2;
          ebox('base', Fm, a, b, yb, F1, 0, SP);
          ebox('wall', Fm, a, b, F1, SOFF, 0, SP);                                                              // pier, up to the lid
          ebox('wall', Fm, a, b, LEDGE0, SOFF, -REC5 - 0.05, 0);                                                // its back, beside the fifth-floor glass
          ebox('lid', Fm, a, b, 77.5, SOFF - 0.6, SP, BRO);                                                     // the bracket block
          ebox('lid', Fm, a, b, SOFF - 0.6, SOFF, BRO - 0.5, BRO);                                              // the pin's tip
          ebox('slot', Fm, a + 0.02, b - 0.02, SOFF - 0.6, SOFF, SP, SP + 0.04);                                // dark slot between tip and pier
          ebox('lid', Fm, a, b, 76.9, 77.5, SP, SP + 0.5);                                                      // stepped underside
        }
      }
      ebox('wall', Fm, sp.s0, sp.s1, 72.5, 73.1, 0, 0.03);                                                      // spandrel band
    }

    // ---- pavilions: project 0.45 m, solid up to 78.0, ribbon glazing of the fifth floor under the lid
    for (const p of pav) {
      const c = (p.s0 + p.s1) / 2, ext0 = p.kind === 'corner' && p.end === 0 ? PJ : 0, ext1 = p.kind === 'corner' && p.end === 1 ? PJ : 0;
      const wPav = p.kind === 'arch' ? 2.0 : Math.min(2.0, p.s1 - p.s0 - 1.6);
      const wc = p.kind === 'arch' && p.doors && p.doors.length ? c - 1.7 : c;     // a door in an arch pavilion goes to one side of the window column
      const r = holesFor(wc, wPav === 2.0 && wc !== c ? 1.75 : wPav, PAV_TIERS, p.doors);
      wallOpen('base', Fm, p.s0 - ext0, p.s1 + ext1, yb, F1, -WT, PJ, r.hs.filter((h) => h[2] < F1));
      wallOpen('wall', Fm, p.s0 - ext0, p.s1 + ext1, F1, PTOP, -WT, PJ, r.hs);
      for (const w of r.ws) { glass(Fm, w[0], w[1], w[2], w[3], PJ - 0.36, w[4], 0.55); sill(Fm, w[0], w[1], w[2], PJ - 0.36); nWin++; }
      ebox('trim', Fm, p.s0 - ext0, p.s1 + ext1, PTOP, PTOP + 0.3, -0.7, PJ + 0.08);
      if (ext0) ebox('wall', Fm, 0, 0.6, PTOP + 0.3, SOFF, -0.62, -0.02);
      if (ext1) ebox('wall', Fm, L - 0.6, L, PTOP + 0.3, SOFF, -0.62, -0.02);
      glass(Fm, p.s0 + (ext0 ? 0.6 : 0), p.s1 - (ext1 ? 0.6 : 0), PTOP + 0.3, SOFF, -0.6, 'rib', 0.5); nWin++;   // ribbon; the two faces meet at the corner
      if (p.kind === 'arch') {                         // big stepped brackets at the pavilion's edges carry the pediment's shoulders
        for (const sx of [-1, 1]) {
          const x = sx < 0 ? p.s0 + 0.55 : p.s1 - 0.55;
          ebox('lid', Fm, x - 0.55, x + 0.55, PTOP - 1.6, SOFF, PJ, PJ + 1.0);
          ebox('lid', Fm, x - 0.55, x + 0.55, PTOP - 0.4, SOFF, PJ + 1.0, PJ + 1.5);
        }
      }
      for (const d of p.doors || []) d.t0 = PJ;
    }

    // ---- doors: glass, frame, landing and steps down to the ground; lettering at the Hearst entrances
    const allDoors = [...pav.flatMap((p) => p.doors || []), ...spans.flatMap((sp) => sp.bays.flatMap((b) => b.doors || []))];
    for (const d of allDoors) {
      const t0 = d.t0 || 0, s0 = d.s - d.hw, s1 = d.s + d.hw, H3 = d.top - d.sill;
      const dIn = t0 > 0 ? 0.9 : 0.55;
      B.add(glassKey('door', !!d.lit && (NIGHT || DUSK || R() < 0.5)), new THREE.PlaneGeometry(s1 - s0, Math.min(H3, 2.9)).translate(d.s, d.sill + Math.min(H3, 2.9) / 2, t0 - dIn), Fm, { uv: false });
      if (H3 > 2.95) B.add(glassKey('tall', !!d.lit && (NIGHT || DUSK)), new THREE.PlaneGeometry(s1 - s0, H3 - 2.9).translate(d.s, d.sill + 2.9 + (H3 - 2.9) / 2, t0 - dIn), Fm, { uv: false });
      ebox('alum', Fm, s0, s1, d.sill + 2.25, d.sill + 2.32, t0 - dIn - 0.05, t0 - dIn + 0.05);
      if (t0 > 0) ebox('dark', Fm, s0, s1, d.sill - 0.02, d.sill, t0 - 0.95, t0); else                             // transom bar
      ebox('dark', Fm, s0, s1, d.sill - 0.02, d.sill, t0 - 0.9, t0);                                          // threshold
      const gl = (t, ds = 0) => gE(e, d.s + ds, t0 + t);
      const DEP = 1.6, cw = d.hw + 0.5, top = d.sill;
      if (d.bridge) { info[d.name] = { sill: d.sill }; continue; }
      const gBase = Math.min(gl(DEP), gl(DEP, -cw), gl(DEP, cw), gl(0.3)) - 0.5;
      if (top > gl(0.5) + 0.03) ebox('step', Fm, d.s - cw, d.s + cw, gBase, top, t0, t0 + DEP);
      const rise = 0.165, tread = 0.32; d.steps = 0;
      for (let i = 1; i <= 30; i++) {
        const ta = DEP + (i - 1) * tread, tb = DEP + i * tread, tm = (ta + tb) / 2, ty = top - i * rise;
        const g = Math.max(gl(tm), gl(tm, -cw + 0.3), gl(tm, cw - 0.3));
        if (ty <= g + 0.04) break;
        ebox('step', Fm, d.s - cw, d.s + cw, Math.min(gl(tm, -cw), gl(tm, cw), g) - 0.5, ty, t0 + ta, t0 + tb);
        d.steps = i;
      }
      if (d.name.startsWith('hearst')) B.add('letters', new THREE.PlaneGeometry(0.95, 0.125).translate(d.s - d.hw - 0.86, d.sill + 1.25, t0 + 0.025), Fm, { uv: false });
      if (t0 > 0) {                                  // the deep entrance vestibule with its projecting concrete frame (photos)
        ebox('wall', Fm, s0 - 0.35, s0, d.sill, d.top + 0.4, t0 - 0.95, t0 + 0.25); ebox('wall', Fm, s1, s1 + 0.35, d.sill, d.top + 0.4, t0 - 0.95, t0 + 0.25);
        ebox('wall', Fm, s0 - 0.35, s1 + 0.35, d.top, d.top + 0.45, t0 - 0.95, t0 + 0.25);
      }
      if (d.lit) lights.push([...at(e, d.s, t0 + 1.0), d.sill + 2.9]);
      info[d.name] = { sill: +d.sill.toFixed(2), steps: d.steps, ground: +gl(0.6).toFixed(2) };
    }

    // ---- arched pediments: a tombstone panel flush with the fascia, its half-round head above the lid, a bronze roundel,
    //      a copper loop on top, stepped blocks either side
    for (const p of pav) {
      if (p.kind !== 'arch') continue;
      const c = (p.s0 + p.s1) / 2, rA = 3.0, yc = LIDTOP - 0.15, t0 = 0.6, t1 = LIDOUT + 0.1;
      const tomb = (r, y0) => { const sh = new THREE.Shape(); sh.moveTo(-r, y0 - yc); sh.lineTo(r, y0 - yc); sh.lineTo(r, 0); sh.absarc(0, 0, r, 0, Math.PI, false); sh.lineTo(-r, y0 - yc); return sh; };
      B.add('lid', new THREE.ExtrudeGeometry(tomb(rA, SOFF), { depth: t1 - t0, bevelEnabled: false, curveSegments: 20 }), mul(Fm, M(c, yc, t0)));
      B.add('trim', new THREE.ExtrudeGeometry(tomb(rA - 0.45, SOFF + 0.5), { depth: 0.06, bevelEnabled: false, curveSegments: 18 }), mul(Fm, M(c, yc, t1)));   // the inner field, a shade darker
      B.add('medal', new THREE.CylinderGeometry(1.0, 1.0, 0.1, 28).rotateX(Math.PI / 2), mul(Fm, M(c, yc + 0.1, t1 + 0.1)), { uv: false });
      B.add('copper', new THREE.TorusGeometry(0.5, 0.08, 8, 22), mul(Fm, M(c, yc + rA + 0.42, t1 - 0.4)), { uv: false });
      for (const sx of [-1, 1]) {                       // stepped blocks
        const x0 = c + sx * (rA - 0.1), x1 = c + sx * (rA + 1.1);
        ebox('lid', Fm, Math.min(x0, x1), Math.max(x0, x1), SOFF - 1.8, LIDTOP + 0.9, t1 - 0.9, t1 + 0.45);
        const y0 = c + sx * (rA - 0.1), y1 = c + sx * (rA + 0.6);
        ebox('lid', Fm, Math.min(y0, y1), Math.max(y0, y1), LIDTOP + 0.9, LIDTOP + 1.6, t1 - 0.7, t1 + 0.2);
        ebox('slot', Fm, Math.min(x0, x1) + 0.35, Math.max(x0, x1) - 0.35, LIDTOP - 0.6, LIDTOP + 0.5, t1 + 0.45, t1 + 0.47);
      }
    }
    e.pav = pav; e.spans = spans;
  }

  // ---------------------------------------------------------------- courtyard walls (punched windows, floor M up)
  const CF = 61.9;
  for (const e of court) {
    const { Fm, L } = e, nb = Math.max(1, Math.round((L - 1.6) / 3.2)), w = (L - 1.6) / nb, hs = [], ws = [];
    const rows = [[62.6, 64.6, 'w44'], [66.2, 68.8, 'w44'], [69.8, 72.2, 'w44'], [73.3, 75.6, 'w44']];
    for (let k = 0; k < nb; k++) { const c = 0.8 + (k + 0.5) * w; for (const [y0, y1, kd] of rows) { hs.push([c - 0.85, c + 0.85, y0, y1]); ws.push([c - 0.85, c + 0.85, y0, y1, kd]); } }
    wallOpen('wall', Fm, 0, L, CF - 0.5, LEDGE0, -WT, 0, hs);
    for (const q of ws) { glass(Fm, q[0], q[1], q[2], q[3], -0.3, q[4], 0.5); sill(Fm, q[0], q[1], q[2], -0.3); nWin++; }
    ebox('trim', Fm, 0, L, LEDGE0, LEDGE1, -0.9, 0.12);
    for (let k = 0; k < nb; k++) { const c = 0.8 + (k + 0.5) * w; glass(Fm, c - w / 2 + 0.35, c + w / 2 - 0.35, LEDGE1 + 0.3, SOFF - 0.2, -0.7, 'rib', 0.5); ebox('wall', Fm, c - w / 2 - 0.35, c - w / 2 + 0.35, LEDGE1, SOFF, -0.8, 0); }
    ebox('wall', Fm, L - 0.8 - 0.35, L, LEDGE1, SOFF, -0.8, 0); ebox('wall', Fm, 0, 0.45, LEDGE1, SOFF, -0.8, 0);
  }
  slab('deckc', offsetPoly(H, -0.3), null, CF - 0.6, CF);                       // courtyard paving
  {                                                                             // courtyard: timber-roofed pavilion, picnic tables, red umbrellas
    const [A, Bq, Cq, D] = [HOLE_W[3], HOLE_W[0], HOLE_W[1], HOLE_W[2]].map(([x, z]) => [x - O[0], z - O[1]]);
    const cp = (fx, fy) => [A[0] + fx * (Bq[0] - A[0]) + fy * (D[0] - A[0]), A[1] + fx * (Bq[1] - A[1]) + fy * (D[1] - A[1])];
    const yaw = Math.atan2(-(Bq[1] - A[1]), Bq[0] - A[0]);
    const [px, pz] = cp(0.69, 0.5);
    for (const [ox, oz] of [[-2.9, -2.6], [2.9, -2.6], [-2.9, 2.6], [2.9, 2.6]]) B.add('timber', new THREE.BoxGeometry(0.25, 2.9, 0.25), mul(M(px, CF, pz, yaw), M(ox, 1.45, oz)));
    B.add('timber', new THREE.BoxGeometry(7.0, 0.25, 6.4), M(px, CF + 3.0, pz, yaw));
    for (let k = -3; k <= 3; k++) B.add('timber', new THREE.BoxGeometry(0.12, 0.2, 6.6), mul(M(px, CF, pz, yaw), M(k * 1.0, 3.22, 0)));
    for (const fy of [0.32, 0.62]) {
      const [tx, tz] = cp(0.25, fy);
      B.add('timber', new THREE.BoxGeometry(0.8, 0.06, 4.0), mul(M(tx, CF, tz, yaw), M(0, 0.74, 0)));
      for (const sx of [-0.7, 0.7]) B.add('timber', new THREE.BoxGeometry(0.3, 0.05, 4.0), mul(M(tx, CF, tz, yaw), M(sx, 0.45, 0)));
      B.add('metal', new THREE.BoxGeometry(0.06, 0.74, 3.6), mul(M(tx, CF, tz, yaw), M(0, 0.37, 0)));
    }
    for (const [fx, fy] of [[0.42, 0.2], [0.45, 0.5], [0.42, 0.8]]) {
      const [ux, uz] = cp(fx, fy);
      B.add('umbrella', new THREE.ConeGeometry(1.4, 0.45, 8), M(ux, CF + 2.45, uz), { uv: false });
      B.add('metal', new THREE.CylinderGeometry(0.03, 0.03, 2.3, 5), M(ux, CF + 1.15, uz), { uv: false });
    }
  }

  // ---------------------------------------------------------------- lid, roof, core
  const lidOut = offsetPoly(P, LIDOUT), lidIn = offsetPoly(H, 0.35);
  slab('lid', lidOut, lidIn, SOFF, LIDTOP);
  slab('roof', offsetPoly(P, LIDOUT - 0.35), offsetPoly(H, 0), LIDTOP, LIDTOP + 0.06);
  ring('copper', lidOut, offsetPoly(P, LIDOUT - 0.35), LIDTOP - 0.04, LIP);                 // gutter and parapet cap
  ring('copper', lidIn, offsetPoly(H, 0), LIDTOP - 0.04, LIP - 0.08);
  ring('lid', offsetPoly(P, -9.6), offsetPoly(P, -9.9), LIDTOP + 0.06, LIDTOP + 0.32);      // the inner curb line seen on the aerials
  ring('pad', offsetPoly(H, -4.4), offsetPoly(H, -3.6), LIDTOP + 0.06, LIDTOP + 0.09);        // walkway pads round the court
  ring('pad', offsetPoly(P, -11.6), offsetPoly(P, -12.4), LIDTOP + 0.06, LIDTOP + 0.09);
  slab('dark', offsetPoly(P, -WT + 0.04), offsetPoly(H, -WT + 0.04), 52.0, LEDGE0 + 0.02);
  slab('dark', offsetPoly(P, -REC5 - 0.06), offsetPoly(H, -0.75), LEDGE0 + 0.02, SOFF + 0.02);
  // roof plant
  const okRoof = (x, z) => inPoly(offsetPoly(P, -1.5), x, z) && !inPoly(offsetPoly(H, -1.0), x, z);
  for (const [x0, x1, z0, z1, h, mt] of PLANT) {
    const cx = (x0 + x1) / 2 - O[0], cz = (z0 + z1) / 2 - O[1];
    if (!okRoof(cx, cz)) continue;
    B.add(mt, new THREE.BoxGeometry(x1 - x0, h, z1 - z0), M(cx, LIDTOP + 0.06 + h / 2, cz));
    if (mt === 'lid') B.add('trim', new THREE.BoxGeometry(x1 - x0 + 0.3, 0.2, z1 - z0 + 0.3), M(cx, LIDTOP + 0.06 + h + 0.1, cz));
  }
  const stackM = [];
  for (const [x, z] of STACKS) { const px = x - O[0], pz = z - O[1]; if (okRoof(px, pz)) stackM.push(M(px, LIDTOP + 0.06 + 1.3, pz)); }

  // ---------------------------------------------------------------- the A. Richard Newton Bridge (to Sutardja Dai Hall)
  {
    const h = onEdge(...BRIDGE.at), e = h.e, s = h.e.bridgeS ?? h.s, L = BRIDGE.len, w = BRIDGE.w / 2, y = BRIDGE.deck;
    const bf = mul(e.Fm, M(s, 0, PJ));                 // bridge frame: x across, z outward (west)
    const bx = (key, x0, x1, y0, y1, z0, z1) => B.add(key, new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mul(bf, M((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)));
    bx('deckc', -w, w, y - 0.25, y, 0, L);                                           // deck
    for (const sx of [-1, 1]) {
      bx('steel', sx * w - 0.18, sx * w + 0.18, y - 0.85, y - 0.2, 0, L);             // edge girders
      bx('steel', sx * w - 0.04, sx * w + 0.04, y + 1.08, y + 1.16, 0, L);           // top rail
      B.add('railglass', new THREE.PlaneGeometry(L, 1.05).rotateY(Math.PI / 2).translate(sx * (w - 0.05), y + 0.55, L / 2), bf, { uv: false });
      for (let k = 0; k <= 6; k++) bx('steel', sx * w - 0.05, sx * w + 0.05, y, y + 1.1, k * L / 6 - 0.05, k * L / 6 + 0.05);
      // shallow arched bottom chord with hangers (photos: a bowed steel underside)
      const seg = 8, sag = 1.5;
      for (let k = 0; k < seg; k++) {
        const z0 = k * L / seg, z1 = (k + 1) * L / seg, f = (z) => y - 0.85 - sag * Math.sin(Math.PI * z / L);
        const y0 = f(z0), y1 = f(z1), len = Math.hypot(z1 - z0, y1 - y0);
        B.add('steel', new THREE.BoxGeometry(0.16, 0.2, len), mul(bf, M(sx * w, (y0 + y1) / 2, (z0 + z1) / 2, 0, 1, 1, 1, Math.atan2(y0 - y1, z1 - z0))));
        if (k) bx('steel', sx * w - 0.04, sx * w + 0.04, y0, y - 0.85, z0 - 0.04, z0 + 0.04);
      }
    }
    for (let k = 1; k < 8; k++) bx('steel', -w, w, y - 0.75, y - 0.6, k * L / 8 - 0.07, k * L / 8 + 0.07);   // cross beams
    for (const zz of [0.6, L - 0.6]) {                                                 // lamp posts at both ends
      bx('steel', w - 0.25, w - 0.15, y, y + 3.4, zz - 0.05, zz + 0.05);
      B.add('trim', new THREE.SphereGeometry(0.22, 10, 6), mul(bf, M(w - 0.2, y + 3.55, zz)), { uv: false });
      if (zz < 1) lights.push([...at(e, s, PJ + 1.2), y + 3.2]);
    }
  }

  // ---------------------------------------------------------------- assemble
  let tris = B.build(mats, bldg);
  const fan = new THREE.CylinderGeometry(0.45, 0.5, 2.6, 10);
  if (stackM.length) { const im = instanced(fan, mats.metal, stackM, 'cory_stacks'); bldg.add(im); tris += fan.index.count / 3 * stackM.length; }
  if (NIGHT || DUSK) for (const [x, z, y] of lights.slice(0, 3)) { const pl = new THREE.PointLight(0xffd29a, NIGHT ? 14 : 7, 14, 1.6); pl.position.set(x, y, z); bldg.add(pl); }
  root.userData.triangles = Math.round(tris);
  window.__coryTris = Math.round(tris); window.__coryInfo = info;
  console.log('[cory] triangles ~', Math.round(tris), 'windows', nWin, 'skipped (buried)', nSkip, 'doors', JSON.stringify(info), 'corners', JSON.stringify(CW));
  zbias(root, { doe_trim: 1, doe_alum: 2, doe_letters: 3, doe_medal: 2, doe_pad: 1 });
  return root;
}
