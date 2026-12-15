// O'Brien Hall (1959, environmental engineering) and Hesse Hall (1924, John Galen Howard, mechanical engineering labs),
// north engineering cluster - hand-built landmark model. Ground truth in opus/NOTES.md, photos in opus/refs/INDEX.md.
// Both buildings sit on one grid turned 16.6 deg from north. Module frame: origin at O'Brien's SW corner, X across (east),
// Z along (south positive), y absolute. O'Brien: a plain 16.8 x 47 m three-storey stucco box with stacked steel windows,
// a white coping and a raised south block; Hesse: a tall single-storey concrete lab west of it, rusticated pilaster strips,
// wooden yard doors in Gibbs surrounds, a dentil cornice, a ribbed membrane roof with skylights, and the two stacks in the
// courtyard to its south. Hesse's west wall is McCone Hall's east wall; O'Brien's south wall meets the O'Brien Breezeway.
import * as THREE from 'three';
import { Batcher, M } from '../doe/lib.js';
import { envGradient, envNight, rng } from '../doe/tex.js?v=2';
import { stuccoTex, concreteTex, obWinTex, woodDoorTex, sashTex, lettersTex, gravelTex, membraneTex, ringTex } from './tex.js?v=2';
import { splitTrees } from '../trees/model.js';
import { zbias } from '../trees/zbias.js';

// ------------------------------------------------------------------ frame
const O = [-112.78, -232.00];
const ANG = 16.62 * Math.PI / 180, CA = Math.cos(ANG), SA = Math.sin(ANG);
const toW = (X, Z) => [O[0] + X * CA + Z * SA, O[1] - X * SA + Z * CA];
const toL = (x, z) => { const dx = x - O[0], dz = z - O[1]; return [dx * CA - dz * SA, dx * SA + dz * CA]; };

// plan (local): O'Brien X 0..OW, Z -OL..0; Hesse X -HW..0, Z HN..HS
const OW = 16.76, OL = 47.0, HW = 36.1, HS = -7.27, HN = -39.03;
const OUTLINE = [[0, 0], [OW, 0], [OW, -OL], [0, -OL], [0, HN], [-HW, HN], [-HW, HS], [0, HS]];   // CCW seen from above (x east, z south)
// carve margins: the old zone block's facade bars stand ~1.5 m proud of the OSM walls, so 1.8 m out on the free faces; none
// against McCone (west) and little against the breezeway (south)
const CARVE = [[-0.0, 0.1], [12.05, 0.1], [12.05, 1.8], [OW + 3.8, 1.8], [OW + 3.8, -OL - 1.8], [-1.8, -OL - 1.8], [-1.8, HN - 1.8], [-HW + 0.05, HN - 1.8],
  [-HW + 0.05, HS], [-0.0, HS]];
// OSM way 431328517 (building=yes) between Hesse and McLaughlin: the Hesse courtyard (open gravel ground with the two
// stacks) and, east of it, a low sawtooth-roofed lab shed against O'Brien's south wall. The zone block over it is a fake
// four-storey building: carve all of it and build both here.
const COURT = [[-HW + 0.05, HS], [0, HS], [0, 0], [6.9, 0], [8.4, 0.8], [8.4, 21.0], [-HW + 0.05, 21.0]];   // incl. the yard notch by O'Brien
const SHED = { x0: -12.9, x1: 6.9, z0: -4.2, z1: 16.0 };
export const footprint = CARVE.map(([X, Z]) => toW(X, Z));
export const carveLayers = ['zone', 'props'];
export const carveRegions = [
  { poly: COURT.map(([X, Z]) => toW(X, Z)), aboveY: 45.9, layers: ['zone', 'props'] },
  { poly: [[-0.1, -0.1], [12.05, -0.1], [12.05, 1.8], [-0.1, 1.8]].map(([X, Z]) => toW(X, Z)), aboveY: 47.0, layers: ['zone'] },   // the old block's south-face bars (the breezeway block's hidden north face goes too)
];
export const carveAboveY = 45.2;

// ------------------------------------------------------------------ heights (absolute)
const OF = [51.4, 55.4, 59.4];                // O'Brien floors (the east walk is at floor 1)
const OROOF = 63.6, OPAR = 64.4;              // roof surface, parapet top (under the coping)
const SB = { roof: 65.4, par: 66.0 };         // the raised south block
const SBW = { west: 13.5, east: 5.5, split: 8.8 };   // its extent north of the south wall, west and east of X = split
const HF = 48.0;                              // Hesse floor (yard doors at grade)
const HFR0 = 56.6, HCOR0 = 57.2, HCOR1 = 57.7, HPAR = 58.2, HROOF = 57.4;
const STACKS = [[-23.5, -6.0], [-20.4, -5.8]], STACK_TOP = 65.5;

// ------------------------------------------------------------------ trees: hide old trees that clip the buildings
const inPoly = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const segDist = (p, x, z) => { let m = 1e9; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); m = Math.min(m, Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz)); } return m; };
const SOLID = OUTLINE.map(([X, Z]) => toW(X, Z));
const STACKW = STACKS.map(([X, Z]) => toW(X, Z));
function clipping(treesRoot, margin = 0.4) {
  const xs = SOLID.map((p) => p[0]), zs = SOLID.map((p) => p[1]);
  const box = [Math.min(...xs) - 20, Math.max(...xs) + 20, Math.min(...zs) - 20, Math.max(...zs) + 20];
  const { meshes, trees } = splitTrees(treesRoot, box), bad = [];
  for (const t of trees) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, y1 = -1e9;
    for (const { mesh, id } of t.parts) { const s = mesh.comps.get(id); x0 = Math.min(x0, s.mn[0]); x1 = Math.max(x1, s.mx[0]); z0 = Math.min(z0, s.mn[2]); z1 = Math.max(z1, s.mx[2]); y1 = Math.max(y1, s.mx[1]); }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, r = Math.max(x1 - x0, z1 - z0) / 2 * 0.92;
    if (!isFinite(r) || cx < box[0] || cx > box[1] || cz < box[2] || cz > box[3]) continue;
    const near = segDist(SOLID, cx, cz);
    const stackHit = STACKW.some(([sx, sz]) => Math.hypot(cx - sx, cz - sz) < r + 1.0);
    if (inPoly(SOLID, cx, cz) || inPoly(SOLID, t.x, t.z) || near < r + margin || segDist(SOLID, t.x, t.z) < 1.2 || stackHit) bad.push(t);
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
  window.__obrienhesseTrees = { before: first.bad.length, after, at: first.bad.map((t) => [+t.x.toFixed(1), +t.z.toFixed(1)]) };
  console.log('[obrienhesse] trees clipping before', first.bad.length, 'after', after);
  return first.bad.length;
}

// ------------------------------------------------------------------ build
export async function build(THREE_, ctx) {
  const T = ctx.time || 'day', NIGHT = T === 'night', DUSK = T === 'dusk';
  const root = new THREE.Group(); root.name = 'obrienhesse';
  const bldg = new THREE.Group(); bldg.position.set(O[0], 0, O[1]); bldg.rotation.y = ANG; root.add(bldg);
  const B = new Batcher(), R = rng(1959);
  const gAt = (X, Z) => ctx.sampleGround(...toW(X, Z));
  const mul = (A, Bm) => new THREE.Matrix4().multiplyMatrices(A, Bm);

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const LIFT = NIGHT ? 0 : DUSK ? 0.1 : 0.3, WARM = 0x4a463e;
  const tile = (t, s) => { t.repeat.set(1 / s, 1 / s); return t; };
  const mats = {
    ob: std({ map: tile(stuccoTex({ seed: 3, base: [158, 150, 140] }), 4), roughness: 0.95, emissive: WARM, emissiveIntensity: LIFT }),
    obBase: std({ map: tile(stuccoTex({ seed: 8, base: [218, 205, 182] }), 4), roughness: 0.95, emissive: WARM, emissiveIntensity: LIFT }),
    coping: std({ color: 0xeeeeea, roughness: 0.5, metalness: 0.2, envMap: env, envMapIntensity: 0.3, emissive: WARM, emissiveIntensity: LIFT }),
    hw: std({ map: tile(concreteTex({ seed: 5 }), 2), roughness: 0.9, emissive: WARM, emissiveIntensity: LIFT }),
    hrust: std({ map: tile(concreteTex({ seed: 6, rust: 0.55 }), 2), roughness: 0.9, emissive: WARM, emissiveIntensity: LIFT }),
    hgibbs: std({ map: tile(concreteTex({ seed: 7, rust: 0.6, alt: true }), 2), roughness: 0.9, emissive: WARM, emissiveIntensity: LIFT }),
    htrim: std({ color: 0xc8cbc2, roughness: 0.88, emissive: WARM, emissiveIntensity: LIFT }),
    dark: std({ color: 0x1c1d1c, roughness: 0.95 }),
    gravel: std({ map: tile(gravelTex(), 4), roughness: 1 }),
    cgravel: std({ map: tile(gravelTex('#bcad90', 140), 3), roughness: 1, emissive: WARM, emissiveIntensity: LIFT * 0.6 }),
    disc: std({ map: ringTex(), transparent: true, alphaTest: 0.5, roughness: 0.95, emissive: WARM, emissiveIntensity: LIFT * 0.6 }),
    bench: std({ color: 0xb9b4a8, roughness: 0.9, emissive: WARM, emissiveIntensity: LIFT }),
    planter: std({ color: 0x8f897e, roughness: 0.9, emissive: WARM, emissiveIntensity: LIFT * 0.6 }),
    frame: std({ color: 0xe8e8e2, roughness: 0.5, metalness: 0.3, emissive: WARM, emissiveIntensity: LIFT * 0.6 }),
    steelD: std({ color: 0x2f2b27, roughness: 0.55, metalness: 0.5 }),
    vent: std({ color: 0x51625c, roughness: 0.15, metalness: 0.4, envMap: env, envMapIntensity: 0.6 }),
    wood: std({ color: 0x5c3d27, roughness: 0.75 }),
    rail: std({ color: 0x2b2a28, roughness: 0.5, metalness: 0.6 }),
    stair: std({ color: 0xcdbfa6, roughness: 0.92, emissive: WARM, emissiveIntensity: LIFT }),
    hjoint: std({ color: 0x8e9187, roughness: 0.95, emissive: WARM, emissiveIntensity: LIFT * 0.5 }),
    fence: std({ color: 0x9c7458, roughness: 0.8, metalness: 0.2, emissive: WARM, emissiveIntensity: LIFT * 0.5 }),
    shrub: std({ color: 0x5e6b3c, roughness: 1 }),
    membrane: std({ map: tile(membraneTex(), 8), roughness: 0.9, emissive: WARM, emissiveIntensity: LIFT * 0.6 }),
    hroof: std({ map: tile(membraneTex({ base: [208, 208, 202] }), 8), roughness: 0.9, emissive: WARM, emissiveIntensity: LIFT * 0.6 }),
    pad: std({ color: 0x77736c, roughness: 0.95 }),
    duct: std({ color: 0xdedfdc, roughness: 0.45, metalness: 0.5, envMap: env, envMapIntensity: 0.4, emissive: WARM, emissiveIntensity: LIFT * 0.5 }),
    unit: std({ color: 0xb8bab6, roughness: 0.6, metalness: 0.3, emissive: WARM, emissiveIntensity: LIFT * 0.5 }),
    skylight: std({ color: 0x8fa4ae, roughness: 0.15, metalness: 0.3, envMap: env, envMapIntensity: 0.8 }),
    stack: std({ color: 0xc9b9a0, roughness: 0.9, emissive: WARM, emissiveIntensity: LIFT }),
    stackBase: std({ color: 0xd8d2c4, roughness: 0.9, emissive: WARM, emissiveIntensity: LIFT }),
    stackCap: std({ color: 0x5b5048, roughness: 0.8 }),
    hletters: std({ map: lettersTex('HESSE HALL', 'rgba(52,40,26,0.95)'), transparent: true, alphaTest: 0.3, roughness: 0.6, metalness: 0.4, depthWrite: false }),
    oletters: std({ map: lettersTex("O'BRIEN HALL", 'rgba(40,36,30,0.9)'), transparent: true, alphaTest: 0.3, roughness: 0.9, depthWrite: false }),
    lamp: std({ color: 0xfff1cc, emissive: 0xffd89a, emissiveIntensity: NIGHT ? 2.0 : DUSK ? 1.2 : 0.0, roughness: 0.4 }),
  };
  const EI = NIGHT ? 1.4 : DUSK ? 1.0 : 0.0;
  const glassMats = new Map();
  function gkey(kind, lit) {
    const key = 'g_' + kind + (lit ? '_on' : '_off');
    if (!glassMats.has(key)) {
      let day, on;
      if (kind === 'ob2') { day = obWinTex({ lights: 2 }); on = obWinTex({ lights: 2, lit: true }); }
      else if (kind === 'ob4') { day = sashTex({ cols: 6, rows: 2, frame: '#3a332c' }); on = sashTex({ cols: 6, rows: 2, lit: true }); }
      else if (kind === 'ob1') { day = obWinTex({ lights: 1 }); on = obWinTex({ lights: 1, lit: true }); }
      else if (kind === 'door') { day = woodDoorTex({}); on = woodDoorTex({ lit: true }); }
      else if (kind === 'door5') { day = woodDoorTex({ rows: 5, cols: 2 }); on = woodDoorTex({ rows: 5, cols: 2, lit: true }); }
      else if (kind === 'tr83') { day = sashTex({ cols: 8, rows: 3 }); on = sashTex({ cols: 8, rows: 3, lit: true }); }
      else if (kind === 'tr42') { day = sashTex({ cols: 4, rows: 2 }); on = sashTex({ cols: 4, rows: 2, lit: true }); }
      else if (kind === 'hwin') { day = sashTex({ cols: 4, rows: 6, frame: '#6a4a32' }); on = sashTex({ cols: 4, rows: 6, lit: true }); }
      else if (kind === 'hwin2') { day = sashTex({ cols: 3, rows: 4, frame: '#e6e4da' }); on = sashTex({ cols: 3, rows: 4, lit: true }); }
      const wood = kind.startsWith('door');
      glassMats.set(key, std({ map: day, roughness: wood ? 0.75 : 0.2, metalness: wood ? 0 : 0.2, envMap: env, envMapIntensity: wood ? 0.1 : 0.4,
        emissive: lit ? 0xffffff : 0x000000, emissiveMap: on, emissiveIntensity: lit ? EI * (wood ? 0.35 : 1) : 0 }));
    }
    mats[key] = glassMats.get(key); return key;
  }

  // ---------------------------------------------------------------- face frames (s along, y up, t outward)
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
  const plane = (key, Fm, s0, s1, y0, y1, t) => B.add(key, new THREE.PlaneGeometry(s1 - s0, y1 - y0).translate((s0 + s1) / 2, (y0 + y1) / 2, t), Fm, { uv: false });
  const face = (a, b) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), d = [dx / L, dz / L], n = [-d[1], d[0]];
    const Fm = new THREE.Matrix4().makeBasis(new THREE.Vector3(d[0], 0, d[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(n[0], 0, n[1])).setPosition(a[0], 0, a[1]);
    const at = (s, t) => [a[0] + d[0] * s + n[0] * t, a[1] + d[1] * s + n[1] * t];
    const g = (s, t = 0.8) => gAt(...at(s, t));
    let gmin = 1e9, gmax = -1e9; for (let k = 0; k <= 20; k++) { const v = g(L * k / 20); gmin = Math.min(gmin, v); gmax = Math.max(gmax, v); }
    return { a, b, L, d, n, Fm, at, g, gmin, gmax, yb: gmin - 0.6 };
  };
  const v2 = (poly) => poly.map(([x, z]) => new THREE.Vector2(x, -z));
  function slab(key, poly, y0, y1) {
    B.add(key, new THREE.ExtrudeGeometry(new THREE.Shape(v2(poly)), { depth: y1 - y0, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y0, 0));
  }
  const rect = (x0, z0, x1, z1) => [[x0, z1], [x1, z1], [x1, z0], [x0, z0]];

  let nWin = 0;
  const lights = [];
  const litP = (p) => R() < p;

  // ================================================================= O'BRIEN HALL
  const WT = 0.35;                                   // wall thickness
  // window sill / head per floor; floor 0 (= Hesse's floor, under the east walk) shows only where the ground drops (NW, yard)
  const OF0 = HF;
  const WROWS = [[OF0 + 1.0, OF0 + 2.9], ...OF.map((f, i) => [i === 0 ? f + 0.8 : f + 0.95, i === 0 ? f + 3.2 : f + 3.35])];
  const BAND = OF[0] + 1.4;                          // top of the painted base band
  // window columns per face: [s, kind, floors (bit mask 1|2|4)]
  const COLS = {
    S: [[14.6, 'ob1', 14]],
    E: [[2.6, 'ob1', 14], [7.6, 'ob2', 14], [13.4, 'ob2', 12], [19.3, 'ob2', 14], [25.2, 'ob2', 14], [31.1, 'ob2', 10], [37.0, 'ob2', 14], [42.9, 'ob2', 15]],
    N: [[4.4, 'ob2', 15], [12.4, 'ob2', 15]],
    W: [[2.6, 'ob2', 14], [42.0, 'ob2', 15], [44.6, 'ob1', 7]],
  };
  const obFaces = {
    S: face([0, 0], [OW, 0]), E: face([OW, 0], [OW, -OL]), N: face([OW, -OL], [0, -OL]), W: face([0, -OL], [0, 0]),
  };
  // the west face's s runs north -> south (s = Z + OL); re-key its columns from the south end
  COLS.W = COLS.W.map(([s, k, m]) => [OL - s, k, m]);
  // windows not on the floor rows (fisheye photo): wide 6 x 2 steel ribbons just above Hesse's parapet on the west face,
  // and small openings on the south block's west end. [s, y0, y1, half width, kind]
  const EXTRA = {
    W: [10.5, 16.4, 22.3, 28.2, 34.1].map((q) => [OL - q, 59.3, 60.7, 1.35, 'ob4']),
    S: [[4.0, 63.4, 64.9, 0.7, 'ob2'], [5.4, 59.5, 60.4, 0.3, 'ob1'], [5.7, 56.0, 56.9, 0.3, 'ob1']],
    E: [], N: [],
  };
  // a real steel window: white frame and mullions in the reveal, the bottom vents tilted out, a sheet-metal sill
  function obWindow(Fm, a, b, y0, y1, kind) {
    const fr = kind === 'ob4' ? 'steelD' : 'frame', t0 = -0.2, t1 = -0.1, w = 0.07;
    ebox(fr, Fm, a, b, y1 - w, y1, t0, t1); ebox(fr, Fm, a, b, y0, y0 + w, t0, t1);
    ebox(fr, Fm, a, a + w, y0, y1, t0, t1); ebox(fr, Fm, b - w, b, y0, y1, t0, t1);
    ebox('frame', Fm, a - 0.06, b + 0.06, y0 - 0.07, y0, -0.2, 0.07);                       // sill flashing
    if (kind === 'ob4') {
      for (let k = 1; k < 6; k++) { const x = a + (b - a) * k / 6; ebox('steelD', Fm, x - 0.025, x + 0.025, y0, y1, -0.18, -0.12); }
      ebox('steelD', Fm, a, b, (y0 + y1) / 2 - 0.025, (y0 + y1) / 2 + 0.025, -0.18, -0.12);
      return;
    }
    const lights = kind === 'ob1' ? 1 : 2, hv = (y1 - y0) * 0.2, yv = y0 + hv;
    ebox('frame', Fm, a, b, yv - 0.035, yv + 0.035, t0, t1);
    if (lights === 2) ebox('frame', Fm, (a + b) / 2 - 0.035, (a + b) / 2 + 0.035, y0, y1, t0, t1);
    const lw = (b - a) / lights;
    for (let k = 0; k < lights; k++) {                                                    // vents hinged at the top, bottom out
      const c = a + lw * (k + 0.5), pw = lw - 0.16, ph = hv - 0.08;
      B.add('vent', new THREE.BoxGeometry(pw, ph, 0.025).translate(0, -ph / 2, 0), mul(Fm, M(c, yv - 0.04, -0.13, 0, 1, 1, 1, -0.55)), { uv: false });
      B.add('frame', new THREE.BoxGeometry(pw + 0.06, 0.04, 0.05).translate(0, -ph, 0), mul(Fm, M(c, yv - 0.04, -0.13, 0, 1, 1, 1, -0.55)), { uv: false });
      for (const sx of [-1, 1]) B.add('frame', new THREE.BoxGeometry(0.02, 0.02, 0.32).translate(0, 0, 0.16), mul(Fm, M(c + sx * pw * 0.35, y0 + 0.05, -0.16, 0, 1, 1, 1, 0.5)), { uv: false });   // the arms
    }
  }
  const BREEZE = [6.9, 12.05];                       // the breezeway's width on the south face (X)
  for (const [side, f] of Object.entries(obFaces)) {
    // top of the wall along this face: the south block rises higher
    const topAt = (s) => {
      const [X, Z] = f.at(s, -0.5);
      const inSB = (X < SBW.split && Z > -SBW.west) || (X >= SBW.split && Z > -SBW.east);
      return inSB ? SB.par : OPAR;
    };
    // split the face into runs of constant top height
    const cuts = [0];
    for (let k = 1; k < 200; k++) { const s = f.L * k / 200; if (topAt(s) !== topAt(s - f.L / 200)) cuts.push(s); }
    cuts.push(f.L);
    const holes = [], wins = [];
    for (const [s, kind, mask] of COLS[side]) {
      const hw = kind === 'ob1' ? 0.32 : 1.15;
      WROWS.forEach(([y0, y1], i) => {
        if (!(mask & (1 << i))) return;
        if (i === 0 && kind === 'ob1') return;
        if (side === 'W') { const Z = -(OL - s); if (Z < HS && Z > HN && y0 < HPAR + 0.4) return; }   // behind Hesse
        if (side === 'S' && s > BREEZE[0] - 0.5 && s < BREEZE[1] + 0.5 && y0 < 61.5) return;
        if (Math.max(f.g(s - hw), f.g(s + hw)) > y0 - 0.3) return;                                         // buried
        holes.push([s - hw, s + hw, y0, y1]); wins.push([s - hw, s + hw, y0, y1, kind]);
      });
    }
    for (const [s, y0, y1, hw, kind] of EXTRA[side]) { holes.push([s - hw, s + hw, y0, y1]); wins.push([s - hw, s + hw, y0, y1, kind]); }
    // floor 0 door into the Hesse yard on the west face (north end), with a concrete landing
    if (side === 'W') {
      const s = 5.6, g = f.g(s, 1.0);
      if (g < OF0 + 1.2) {
        const y0 = Math.max(OF0, g + 0.15);
        holes.push([s - 0.9, s + 0.9, y0, y0 + 2.5]);
        plane('dark', f.Fm, s - 0.9, s + 0.9, y0, y0 + 2.5, -0.22);
        plane(gkey('door5', false), f.Fm, s - 0.85, s + 0.85, y0, y0 + 2.45, -0.2);
        ebox('frame', f.Fm, s - 1.1, s + 1.1, y0 + 2.5, y0 + 2.62, -0.05, 0.9);                     // flat canopy
        ebox('stair', f.Fm, s - 1.3, s + 1.3, g - 0.4, y0, 0, 1.5);
        lights.push([...toW(...f.at(s, 1.0)), y0 + 2.4]);
      }
    }
    if (side === 'N') holes.push([7.4, 9.3, Math.max(OF[0], f.g(8.4) + 0.05), OF[0] + 2.7]);              // service door off Soule Road
    for (let i = 0; i < cuts.length - 1; i++) {
      const s0 = cuts[i], s1 = cuts[i + 1], top = topAt((s0 + s1) / 2);
      const hs = holes.filter((h) => h[1] > s0 && h[0] < s1).map((h) => [Math.max(h[0], s0), Math.min(h[1], s1), h[2], h[3]]);
      wallOpen('obBase', f.Fm, s0, s1, f.yb, BAND, -WT, 0, hs);
      wallOpen('ob', f.Fm, s0, s1, BAND, top, -WT, 0, hs);
      ebox('coping', f.Fm, s0 - (i === 0 ? 0.06 : 0), s1 + (i === cuts.length - 2 ? 0.06 : 0), top, top + 0.32, -WT - 0.05, 0.06);   // white sheet-metal coping
      ebox('coping', f.Fm, s0, s1, top - 0.12, top, 0, 0.06);
    }
    for (const w of wins) { plane(gkey(w[4], litP(0.55)), f.Fm, w[0], w[1], w[2], w[3], -0.14); obWindow(f.Fm, w[0], w[1], w[2], w[3], w[4]); nWin++; }
    // the glass back plane behind each opening hides the interior; dark reveal floor under the vents
    for (const w of wins) ebox('dark', f.Fm, w[0], w[1], w[2] - 0.02, w[2], -WT, -0.14);
    if (side === 'N') {
      plane('dark', f.Fm, 7.4, 9.3, Math.max(OF[0], f.g(8.4) + 0.05), OF[0] + 2.7, -0.2);
      ebox('coping', f.Fm, 7.2, 9.5, OF[0] + 2.7, OF[0] + 2.85, -0.05, 0.6);                        // little canopy
      lights.push([...toW(...f.at(8.4, 0.8)), OF[0] + 2.6]);
    }
    if (side === 'E') {                                                                                // small "O'BRIEN HALL" sign by the breezeway
      B.add('oletters', new THREE.PlaneGeometry(1.6, 0.2).translate(5.0, BAND + 0.25, 0.02), f.Fm, { uv: false });
    }
  }
  // inner walls of the south block above the main roof, roof slabs, dark core
  {
    const f1 = face([SBW.split, -SBW.west], [0, -SBW.west]);         // faces north
    ebox('ob', f1.Fm, 0, SBW.split, OROOF, SB.par, -WT, 0); ebox('coping', f1.Fm, -0.05, SBW.split + 0.05, SB.par, SB.par + 0.32, -WT - 0.05, 0.06);
    const f2 = face([OW, -SBW.east], [SBW.split, -SBW.east]);
    ebox('ob', f2.Fm, 0, OW - SBW.split, OROOF, SB.par, -WT, 0); ebox('coping', f2.Fm, -0.05, OW - SBW.split + 0.05, SB.par, SB.par + 0.32, -WT - 0.05, 0.06);
    const f3 = face([SBW.split, -SBW.east], [SBW.split, -SBW.west]);  // the step, faces east
    ebox('ob', f3.Fm, 0, SBW.west - SBW.east, OROOF, SB.par, -WT, 0); ebox('coping', f3.Fm, 0, SBW.west - SBW.east, SB.par, SB.par + 0.32, -WT - 0.05, 0.06);
    slab('gravel', rect(WT - 0.02, -OL + WT - 0.02, OW - WT + 0.02, -0.0), OROOF - 0.3, OROOF);
    slab('membrane', [[0.1, -0.1], [OW - 0.1, -0.1], [OW - 0.1, -SBW.east], [SBW.split, -SBW.east], [SBW.split, -SBW.west], [0.1, -SBW.west]], SB.roof - 0.3, SB.roof);
    slab('dark', rect(WT - 0.05, -OL + WT - 0.05, OW - WT + 0.05, -WT + 0.05), OF[0] - 0.5, OROOF - 0.31);
  }
  // roof: duct up the west face from Hesse's roof, along the roof, a branch to a fan; hatch; units
  {
    const dr = 0.45, cyl = (key, len, r = dr) => new THREE.CylinderGeometry(r, r, len, 14, 1, false);
    const dy = OROOF + 1.0;
    B.add('duct', cyl('duct', dy - HROOF), M(-0.6, (dy + HROOF) / 2, -36.0));                          // riser on the west face
    B.add('duct', cyl('duct', 3.2), mul(M(1.0, dy, -36.0), M(0, 0, 0, 0, 1, 1, 1, 0, Math.PI / 2)));   // over the parapet
    B.add('duct', cyl('duct', 24.5), mul(M(2.5, dy, -36.0 + 12.25), M(0, 0, 0, 0, 1, 1, 1, Math.PI / 2, 0)));   // along the roof to the south block
    B.add('duct', cyl('duct', 6.8, 0.35), mul(M(2.5 + 3.4, dy, -26.0), M(0, 0, 0, 0, 1, 1, 1, 0, Math.PI / 2)));
    B.add('duct', new THREE.SphereGeometry(dr, 12, 8), M(2.5, dy, -36.0));
    B.add('duct', new THREE.SphereGeometry(dr, 12, 8), M(-0.6, dy, -36.0));
    for (let z = -35; z < -13; z += 3.5) B.box('unit', 2.2, OROOF, z - 0.1, 2.8, dy - 0.3, z + 0.1);
    B.box('unit', 9.0, OROOF, -27.0, 10.6, OROOF + 1.4, -25.0);                                         // fan unit
    B.box('unit', 11.3, OROOF, -42.0, 12.7, OROOF + 0.7, -40.6);                                        // roof hatch
    B.box('unit', 8.2, OROOF, -18.6, 9.6, OROOF + 1.1, -17.0);
    B.box('unit', 1.0, SB.roof, -10.0, 2.4, SB.roof + 0.9, -8.6);
    B.box('unit', 12.0, SB.roof, -4.6, 14.6, SB.roof + 0.6, -3.0);
    B.box('unit', 5.0, SB.roof, -3.5, 6.2, SB.roof + 0.4, -2.3);
  }

  // flat arch of radiating voussoirs over an opening, keystone in the middle (face frame, s along, y up)
  function voussoirs(Fm, c, s0, s1, y, h) {
    const n = Math.max(5, Math.round((s1 - s0) / 0.42) | 1), w = (s1 - s0) / n, fx = 3.2;
    for (let i = 0; i < n; i++) {
      const sc = s0 + w * (i + 0.5), key = i === (n - 1) / 2, ang = -Math.atan((sc - c) / fx);
      const hh = key ? h + 0.3 : h, pj = key ? 0.2 : 0.12;
      B.add('hw', new THREE.BoxGeometry(w * 0.9, hh, pj).translate(0, hh / 2, pj / 2), mul(Fm, M(sc, y + 0.03, 0, 0, 1, 1, 1, 0, ang)));
    }
    ebox('hjoint', Fm, s0, s1, y, y + h - 0.05, 0, 0.06);
  }

  // ================================================================= HESSE HALL
  const hFaces = { N: face([0, HN], [-HW, HN]), S: face([-HW, HS], [0, HS]), W: face([-HW + 0.15, HN], [-HW + 0.15, HS]) };
  const BAY = HW / 5, PIL = 1.8, PJ = 0.2;
  const pilC = [PIL / 2, BAY, 2 * BAY, 3 * BAY, 4 * BAY, HW - PIL / 2];
  // bay contents: N (s from the east, O'Brien end), S (s from the west, McCone end)
  const HBAYS = {
    N: ['door_s', 'door_b', 'text', 'door_s', 'win'],
    S: ['blank', 'win2', 'win2', 'win2', 'win2'],
  };
  for (const side of ['N', 'S']) {
    const f = hFaces[side], holes = [], items = [];
    const yb = f.yb, gm = f.gmax;
    HBAYS[side].forEach((kind, i) => {
      const c = (pilC[i] + pilC[i + 1]) / 2, g0 = Math.max(f.g(c - 1.8), f.g(c + 1.8));
      if (kind === 'door_b') { const y0 = Math.max(HF, g0 + 0.02); items.push({ kind, c, y0, hw: 1.65, top: y0 + 5.0, tr: 1.6 }); }
      else if (kind === 'door_s') { const y0 = Math.max(HF, g0 + 0.02); items.push({ kind, c, y0, hw: 1.2, top: y0 + 4.2, tr: 1.1 }); }
      else if (kind === 'win') items.push({ kind, c, y0: HF + 2.2, hw: 1.25, top: HF + 6.6, tr: 0 });
      else if (kind === 'win2') { const y0 = g0 + 1.5; items.push({ kind, c, y0, hw: 1.05, top: y0 + 2.7, tr: 0 }); }
      else items.push({ kind, c });
    });
    for (const it of items) if (it.hw) holes.push([it.c - it.hw, it.c + it.hw, it.y0, it.top + it.tr]);
    wallOpen('hw', f.Fm, 0, f.L, yb, HFR0, -0.4, 0, holes);
    ebox('htrim', f.Fm, 0, f.L, yb, Math.min(gm + 0.35, HF + 0.4), 0, 0.06);                   // low plinth
    // pilaster strips: a flat border fillet each side, rusticated blocks between with recessed joints
    for (const c of pilC) {
      const a = c - PIL / 2, b = c + PIL / 2, bh = 0.56;
      ebox('hw', f.Fm, a, a + 0.16, yb, HFR0 - 0.1, 0, PJ + 0.04); ebox('hw', f.Fm, b - 0.16, b, yb, HFR0 - 0.1, 0, PJ + 0.04);
      ebox('hjoint', f.Fm, a + 0.16, b - 0.16, yb, HFR0 - 0.1, 0, PJ - 0.05);
      for (let y = HF + 0.4; y + bh <= HFR0 - 0.3; y += bh) ebox('hw', f.Fm, a + 0.2, b - 0.2, y + 0.035, y + bh - 0.035, 0, PJ);
      ebox('hw', f.Fm, a, b, HFR0 - 0.3, HFR0 - 0.1, 0, PJ + 0.06);                                          // capital band
    }
    // entablature: architrave fillet, frieze, bed moulding, dentils, corona with drip, cyma; parapet and coping
    ebox('htrim', f.Fm, 0, f.L, HFR0 - 0.12, HFR0, 0, 0.1);
    ebox('hw', f.Fm, 0, f.L, HFR0, HCOR0, 0, 0.05);
    ebox('htrim', f.Fm, 0, f.L, HCOR0 - 0.1, HCOR0, 0, 0.14);
    ebox('htrim', f.Fm, 0, f.L, HCOR0, HCOR0 + 0.06, 0, 0.2);
    for (let s = 0.14; s < f.L - 0.05; s += 0.26) ebox('htrim', f.Fm, s - 0.075, s + 0.075, HCOR0 + 0.06, HCOR0 + 0.24, 0.05, 0.3);   // dentils
    ebox('htrim', f.Fm, 0, f.L, HCOR0 + 0.24, HCOR0 + 0.3, 0, 0.34);
    ebox('htrim', f.Fm, 0, f.L, HCOR0 + 0.3, HCOR1 - 0.08, 0, 0.5);                                          // corona
    ebox('hjoint', f.Fm, 0, f.L, HCOR0 + 0.3, HCOR0 + 0.34, 0.44, 0.48);                                     // drip groove
    ebox('htrim', f.Fm, 0, f.L, HCOR1 - 0.08, HCOR1, 0, 0.42);                                               // cyma
    ebox('hw', f.Fm, 0, f.L, HCOR1, HPAR, -0.3, 0.0);
    ebox('htrim', f.Fm, 0, f.L, HPAR, HPAR + 0.1, -0.36, 0.06);
    for (const it of items) {
      if (!it.hw) {
        if (it.kind === 'text') B.add('hletters', new THREE.PlaneGeometry(3.4, 0.42).translate(it.c - (side === 'N' ? 0.8 : 0), HF + 3.4, 0.03), f.Fm, { uv: false });
        continue;
      }
      const a = it.c - it.hw, b = it.c + it.hw, top = it.top + it.tr;
      if (it.kind.startsWith('door')) {
        plane(gkey(it.kind === 'door_b' ? 'door' : 'door5', litP(0.4)), f.Fm, a, b, it.y0, it.top, -0.34);
        plane(gkey(it.kind === 'door_b' ? 'tr83' : 'tr42', litP(0.5)), f.Fm, a, b, it.top + 0.12, top, -0.3);
        ebox('htrim', f.Fm, a, b, it.top, it.top + 0.12, -0.36, -0.06);                              // transom bar
        // the leaves in depth: stiles and rails proud of the panels, a meeting stile, the transom's white muntins
        const big = it.kind === 'door_b', rows = big ? 7 : 5, cols = big ? 3 : 2, lw = (b - a) / 2;
        for (let l = 0; l < 2; l++) {
          const x0 = a + l * lw, x1 = x0 + lw;
          ebox('wood', f.Fm, x0, x0 + 0.1, it.y0, it.top, -0.34, -0.28); ebox('wood', f.Fm, x1 - 0.1, x1, it.y0, it.top, -0.34, -0.28);
          for (let r = 0; r <= rows; r++) { const y = it.y0 + 0.06 + (it.top - it.y0 - 0.12) * r / rows; ebox('wood', f.Fm, x0, x1, y - 0.05, y + 0.05, -0.34, -0.29); }
          for (let k = 1; k < cols; k++) { const x = x0 + 0.05 + (lw - 0.1) * k / cols; ebox('wood', f.Fm, x - 0.04, x + 0.04, it.y0, it.top, -0.34, -0.3); }
        }
        ebox('steelD', f.Fm, it.c - 0.12, it.c - 0.08, it.y0 + 1.0, it.y0 + 1.45, -0.28, -0.22); ebox('steelD', f.Fm, it.c + 0.08, it.c + 0.12, it.y0 + 1.0, it.y0 + 1.45, -0.28, -0.22);
        const tc = big ? 8 : 4, trr = big ? 3 : 2;
        for (let k = 1; k < tc; k++) { const x = a + (b - a) * k / tc; ebox('frame', f.Fm, x - 0.025, x + 0.025, it.top + 0.12, top, -0.3, -0.26); }
        for (let k = 1; k < trr; k++) { const y = it.top + 0.12 + (top - it.top - 0.12) * k / trr; ebox('frame', f.Fm, a, b, y - 0.025, y + 0.025, -0.3, -0.26); }
        ebox('htrim', f.Fm, a - 0.08, a, it.y0, top, -0.4, 0.02); ebox('htrim', f.Fm, b, b + 0.08, it.y0, top, -0.4, 0.02);   // reveal lining
        // Gibbs surround: alternating long and short blocks with recessed joints, a flat arch of radiating voussoirs, keystone
        const jw = big ? 0.8 : 0.62, ch = 0.6;
        for (let y = Math.max(yb, it.y0 - 0.3), k = 0; y < top - 0.05; y += ch, k++) {
          const w = k % 2 ? jw : jw * 0.6, y1 = Math.min(y + ch, top) - 0.04;
          ebox('hw', f.Fm, a - w, a, y + 0.02, y1, 0, 0.12); ebox('hw', f.Fm, b, b + w, y + 0.02, y1, 0, 0.12);
        }
        ebox('hjoint', f.Fm, a - jw, a, Math.max(yb, it.y0 - 0.3), top, 0, 0.07); ebox('hjoint', f.Fm, b, b + jw, Math.max(yb, it.y0 - 0.3), top, 0, 0.07);
        voussoirs(f.Fm, it.c, a - jw, b + jw, top, big ? 1.0 : 0.85);
        if (side === 'N' && it.kind === 'door_b') { lights.push([...toW(...f.at(it.c, 1.2)), it.top - 0.3]); B.add('lamp', new THREE.SphereGeometry(0.16, 10, 6), mul(f.Fm, M(it.c, it.top - 0.25, 0.25)), { uv: false }); }
      } else {
        plane(gkey(it.kind === 'win' ? 'hwin' : 'hwin2', litP(0.5)), f.Fm, a, b, it.y0, top, -0.25);
        const wc = it.kind === 'win' ? 4 : 3, wr = it.kind === 'win' ? 6 : 4, mat = it.kind === 'win' ? 'wood' : 'frame';
        for (let k = 1; k < wc; k++) { const x = a + (b - a) * k / wc; ebox(mat, f.Fm, x - 0.03, x + 0.03, it.y0, top, -0.25, -0.2); }
        for (let k = 1; k < wr; k++) { const y = it.y0 + (top - it.y0) * k / wr; ebox(mat, f.Fm, a, b, y - 0.03, y + 0.03, -0.25, -0.2); }
        voussoirs(f.Fm, it.c, a - 0.48, b + 0.48, top + 0.48, 0.8);                                   // the stepped sunburst head
        ebox('htrim', f.Fm, a - 0.1, b + 0.1, it.y0 - 0.16, it.y0, -0.3, 0.12);                      // sill
        // stepped (Art Deco) frame: two nested projecting bands
        for (const [o, p] of [[0.22, 0.06], [0.48, 0.12]]) {
          ebox('htrim', f.Fm, a - o, a - o + 0.22, it.y0 - 0.16, top + o, 0, p);
          ebox('htrim', f.Fm, b + o - 0.22, b + o, it.y0 - 0.16, top + o, 0, p);
          ebox('htrim', f.Fm, a - o, b + o, top + o - 0.22, top + o, 0, p);
        }
      }
    }
  }
  // west wall (behind McCone's east wall): plain, set 0.15 m inside the shared line
  { const f = hFaces.W; ebox('hw', f.Fm, 0, f.L, f.yb, HPAR, -0.3, 0); }
  // Hesse roof: membrane slab, ribs, skylights, units, pavers
  {
    slab('dark', rect(-HW + 0.4, HN + 0.4, -0.05, HS - 0.4), HF - 0.3, HROOF - 0.31);
    slab('hroof', rect(-HW + 0.2, HN + 0.2, 0.0, HS - 0.2), HROOF - 0.3, HROOF);
    const rib = (x0, z0, x1, z1, h = 0.45) => B.box('htrim', x0, HROOF, z0, x1, HROOF + h, z1);
    rib(-12.95, HN + 0.3, -12.45, HS - 0.3); rib(-25.25, HN + 0.3, -24.75, HS - 0.3);
    for (let z = HS - 4.6; z > -27.5; z -= 4.6) { rib(-24.75, z - 0.2, -12.95, z + 0.2, 0.35); rib(-12.45, z - 0.2, -0.3, z + 0.2, 0.35); }
    rib(-24.75, -28.2, -0.3, -27.8, 0.35);
    // the south bays slope up to the north (low sawtooth), as their shading in the aerial
    for (let z = HS - 0.3; z > -27.5; z -= 4.6) for (const [x0, x1] of [[-24.75, -12.95], [-12.45, -0.3]]) {
      const z0 = z, z1 = Math.max(z - 4.6, -27.8), h = 0.3;
      const g = new THREE.BufferGeometry(), p = [x0, HROOF + 0.01, z0, x1, HROOF + 0.01, z0, x1, HROOF + h, z1 + 0.2, x0, HROOF + 0.01, z0, x1, HROOF + h, z1 + 0.2, x0, HROOF + h, z1 + 0.2];
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals();
      B.add('hroof', g);
    }
    for (const [x, z] of [[-19.6, -29.5], [-15.6, -29.5], [-19.6, -34.6], [-15.6, -34.6]]) {   // skylights
      B.box('htrim', x - 1.25, HROOF, z - 0.85, x + 1.25, HROOF + 0.35, z + 0.85);
      B.box('skylight', x - 1.1, HROOF + 0.35, z - 0.7, x + 1.1, HROOF + 0.5, z + 0.7);
    }
    for (const [x0, z0, x1, z1] of [[-22.3, -33.2, -12.9, -32.6], [-22.3, -31.4, -21.7, -26.3], [-9.0, -31.0, -1.0, -30.4], [-9.4, -36.0, -8.8, -28.2]]) B.box('pad', x0, HROOF, z0, x1, HROOF + 0.06, z1);   // paver walkways
    for (const [x0, z0, x1, z1, h] of [[-31.5, -36.5, -29.3, -34.7, 0.9], [-30.8, -33.0, -28.4, -31.0, 1.1], [-33.5, -25.5, -31.7, -24.0, 0.6], [-31.0, -19.0, -28.6, -17.0, 1.0], [-14.3, -16.0, -13.3, -15.0, 0.6], [-3.5, -36.5, -1.5, -35.2, 0.7]]) B.box('unit', x0, HROOF, z0, x1, HROOF + h, z1);
  }
  // the two stacks in the courtyard
  {
    for (const [X, Z] of STACKS) {
      const g0 = gAt(X, Z) - 0.3, H = STACK_TOP - g0;
      const r = (y) => 0.78 - 0.16 * (y - g0 - 3.2) / (H - 3.2);           // taper
      B.add('stack', new THREE.CylinderGeometry(0.62, 0.78, H - 3.2, 20, 1, true), M(X, g0 + 3.2 + (H - 3.2) / 2, Z));
      B.add('stackBase', new THREE.CylinderGeometry(0.82, 0.86, 3.2, 20, 1, true), M(X, g0 + 1.6, Z));
      B.add('stackBase', new THREE.CylinderGeometry(0.8, 0.86, 0.12, 20, 1, false), M(X, g0 + 3.22, Z));       // drip ledge on the base
      for (let y = g0 + 7; y < STACK_TOP - 1.5; y += 4.5) B.add('stackCap', new THREE.CylinderGeometry(r(y) + 0.04, r(y) + 0.04, 0.16, 20, 1, true), M(X, y, Z));   // steel bands
      B.add('stackCap', new THREE.CylinderGeometry(0.72, 0.63, 0.55, 20, 1, true), M(X, STACK_TOP - 0.27, Z));   // flared cap
      B.add('stackCap', new THREE.CylinderGeometry(0.72, 0.56, 0.06, 20, 1, false), M(X, STACK_TOP - 0.02, Z));
      B.add('dark', new THREE.CircleGeometry(0.56, 18).rotateX(-Math.PI / 2), M(X, STACK_TOP - 0.3, Z));
      B.add('htrim', new THREE.BoxGeometry(2.0, 0.45, 2.0), M(X, g0 + 0.225, Z));
      B.add('htrim', new THREE.BoxGeometry(1.8, 0.15, 1.8), M(X, g0 + 0.52, Z));
      // ladder on the south side, from 2.5 m up to the cap
      const ly0 = g0 + 2.5, ly1 = STACK_TOP - 0.6;
      for (const sx of [-0.22, 0.22]) B.add('rail', new THREE.BoxGeometry(0.05, ly1 - ly0, 0.05), M(X + sx, (ly0 + ly1) / 2, Z + r((ly0 + ly1) / 2) + 0.2));
      for (let y = ly0; y < ly1; y += 0.4) B.add('rail', new THREE.BoxGeometry(0.44, 0.03, 0.03), M(X, y, Z + r(y) + 0.2));
      for (let y = ly0 + 0.3; y < ly1; y += 3.0) for (const sx of [-0.22, 0.22]) B.add('rail', new THREE.BoxGeometry(0.03, 0.03, 0.24), M(X + sx, y, Z + r(y) + 0.08));
      // flue breeching from Hesse's wall into the base
      const bz0 = HS, bz1 = Z - 0.7;
      B.box('stackBase', X - 0.42, g0 + 1.7, bz0, X + 0.42, g0 + 2.55, bz1);
      B.box('stackCap', X - 0.47, g0 + 1.65, bz1 - 0.12, X + 0.47, g0 + 2.6, bz1);
    }
  }

  // the courtyard floor: gravel draped on the ground, the paved disc, benches, planters
  {
    const x0 = -HW + 0.3, x1 = -13.2, z0 = HS + 0.3, z1 = 18.5, nx = Math.ceil((x1 - x0) / 1.5), nz = Math.ceil((z1 - z0) / 1.5);
    const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, nx, nz).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, 0, (z0 + z1) / 2), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, gAt(p.getX(i), p.getZ(i)) + 0.05);
    g.computeVertexNormals(); B.add('cgravel', g, null, { uvScale: 1 });
    const DC = [-22.0, 1.8], dg = gAt(...DC);
    B.add('disc', new THREE.CircleGeometry(4.3, 40).rotateX(-Math.PI / 2), M(DC[0], dg + 0.12, DC[1]), { uv: false });
    B.add('bench', new THREE.CylinderGeometry(4.4, 4.4, 0.2, 40), M(DC[0], dg + 0.0, DC[1]));
    B.add('htrim', new THREE.CylinderGeometry(4.5, 4.5, 0.08, 48, 1, true), M(DC[0], dg + 0.08, DC[1]));      // curb edge
    // low concrete benches round the disc (slab on two blocks), and along Hesse's wall
    const bench = (x, z, ang) => {
      const y = gAt(x, z), m = M(x, y, z, ang);
      B.add('bench', new THREE.BoxGeometry(1.8, 0.1, 0.48).translate(0, 0.42, 0), m);
      for (const sx of [-0.65, 0.65]) B.add('bench', new THREE.BoxGeometry(0.16, 0.37, 0.4).translate(sx, 0.185, 0), m);
    };
    for (let k = 0; k < 7; k++) { const a = -0.2 + k * 0.5, r = 5.1; bench(DC[0] + Math.cos(a) * r, DC[1] - Math.sin(a) * r, a + Math.PI / 2); }
    for (const x of [-31.5, -27.5, -16.5]) bench(x, HS + 1.0, 0);
    // round concrete tubs with lip, each with a small clipped tree
    for (const [x, z, r] of [[-15.5, 2.0, 0.6], [-16.0, 7.0, 0.55], [-26.5, 9.5, 0.5], [-30.0, -4.0, 0.5], [-18.5, -5.0, 0.45]]) {
      const y = gAt(x, z);
      B.add('planter', new THREE.CylinderGeometry(r, r * 0.88, 0.7, 16), M(x, y + 0.35, z));
      B.add('planter', new THREE.CylinderGeometry(r + 0.05, r + 0.05, 0.08, 16), M(x, y + 0.72, z));
      B.add('dark', new THREE.CircleGeometry(r - 0.04, 16).rotateX(-Math.PI / 2), M(x, y + 0.66, z));
      B.add('wood', new THREE.CylinderGeometry(0.04, 0.06, 0.9, 6), M(x, y + 1.1, z, 0, 1, 1, 1, 0.12));
      B.add('shrub', new THREE.IcosahedronGeometry(r * 0.75, 0), M(x + 0.1, y + 1.55, z, 0.4, 1.3, 0.5, 1));
      B.add('shrub', new THREE.IcosahedronGeometry(r * 0.5, 0), M(x - 0.2, y + 1.2, z + 0.1, 1.1, 1.2, 0.45, 1));
    }
    // a paved walk from the disc to the courtyard's south opening, a drain grate
    { const g2 = new THREE.PlaneGeometry(1.6, 12, 1, 8).rotateX(-Math.PI / 2).translate(-24.0, 0, 12.0), q = g2.attributes.position;
      for (let i = 0; i < q.count; i++) q.setY(i, gAt(q.getX(i), q.getZ(i)) + 0.1); g2.computeVertexNormals(); B.add('bench', g2); }
    B.add('steelD', new THREE.BoxGeometry(0.5, 0.02, 0.5), M(-19.0, gAt(-19, -2) + 0.07, -2.0));
  }

  // the lab shed east of the courtyard: pale concrete walls, a row of north-light sawtooth bays, a corrugated fence on the
  // courtyard side
  {
    const { x0, x1, z0, z1 } = SHED, fl = gAt(-4, 8) + 0.1, top = fl + 3.4;
    const sh = (X0, Z0, X1, Z1) => { const f = face([X0, Z0], [X1, Z1]); ebox('hw', f.Fm, 0, f.L, f.yb, top, -0.3, 0); ebox('htrim', f.Fm, -0.05, f.L + 0.05, top, top + 0.15, -0.35, 0.05); return f; };
    const fw = sh(x0, z0, x0, z1); sh(x0, z1, x1, z1); sh(-6.1, z0, x0, z0);
    sh(-6.1, 0, -6.1, z0); sh(0, 0, -6.1, 0);                                  // the step back to O'Brien's wall
    sh(x1 - 0.15, z1, x1 - 0.15, 0);                                           // against the breezeway
    const fs = face([x0, z1], [x1, z1]);
    for (const c of [-8.5, -3.0, 2.5]) { plane(gkey('hwin2', litP(0.4)), fs.Fm, c - 0.9, c + 0.9, fl + 1.0, fl + 3.4, 0.02); }
    plane(gkey('door5', false), fs.Fm, 4.6, 6.2, Math.max(fl, fs.g(5.4) + 0.02), fl + 2.6, 0.02);
    slab('dark', [[x0 + 0.3, z0 + 0.3], [-6.4, z0 + 0.3], [-6.4, 0.3], [x1 - 0.05, 0.3], [x1 - 0.05, z1 - 0.3], [x0 + 0.3, z1 - 0.3]], fl, top - 0.02);
    slab('hroof', [[x0, z0], [-6.1, z0], [-6.1, 0], [x1, 0], [x1, z1], [x0, z1]], top - 0.2, top);
    // sawtooth bays across the shed (ridges run east-west, glazing faces north)
    for (let z = 1.0; z + 3.6 <= z1 + 0.1; z += 3.75) {
      const a = x0 + 0.4, b = x1 - 0.4, h = 1.0, zn = z, zs = z + 3.6;
      const g = new THREE.BufferGeometry(), p = [a, top, zs, b, top, zs, b, top + h, zn, a, top, zs, b, top + h, zn, a, top + h, zn];
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); B.add('hroof', g);
      B.add('skylight', new THREE.PlaneGeometry(b - a, h).rotateY(Math.PI).translate((a + b) / 2, top + h / 2, zn), null, { uv: false });
      for (const xe of [a, b]) {
        const t = new THREE.BufferGeometry(), q = xe === a ? [xe, top, zs, xe, top + h, zn, xe, top, zn] : [xe, top, zs, xe, top, zn, xe, top + h, zn];
        t.setAttribute('position', new THREE.Float32BufferAttribute(q, 3)); t.computeVertexNormals(); B.add('hw', t);
      }
    }
    // corrugated fence along the courtyard side, rusty
    const ff = face([x0 - 0.3, z1], [x0 - 0.3, -4.0]);
    for (let s = 0; s < ff.L; s += 0.25) ebox('fence', ff.Fm, s, s + 0.13, ff.g(s + 0.06, 0) - 0.1, ff.g(s + 0.06, 0) + 2.4, 0, 0.05);
    for (let s = 0; s < ff.L; s += 0.25) ebox('fence', ff.Fm, s + 0.12, s + 0.25, ff.g(s + 0.18, 0) - 0.1, ff.g(s + 0.18, 0) + 2.4, -0.05, 0);
    for (let s = 0.05; s < ff.L; s += 2.4) ebox('steelD', ff.Fm, s, s + 0.08, ff.g(s, 0) - 0.1, ff.g(s, 0) + 2.55, -0.14, -0.05);
    for (let s = 0.05; s + 2.4 < ff.L + 2.4; s += 2.4) { const s1 = Math.min(s + 2.4, ff.L), y = Math.min(ff.g(s, 0), ff.g(s1, 0)) + 2.3; ebox('steelD', ff.Fm, s, s1, y, y + 0.08, -0.12, -0.05); }
  }

  // the curved exterior stair at McCone's south-east corner (flickr 7105656985): a three-quarter turn of concrete steps
  // rising through an oval opening in a cantilevered landing slab, with dark steel bar railings
  {
    const C = [-32.6, 20.6], g = gAt(...C), up = 3.4, yL = g + up, n = 20, rOut = 1.65, rIn = 0.3, turn = 1.5 * Math.PI, a0 = Math.PI * 0.5;
    const seg = (key, p, q, rad) => {
      const d = new THREE.Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]), len = d.length();
      const m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
      m.setPosition((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2);
      B.add(key, new THREE.CylinderGeometry(rad, rad, len, 6, 1, true), m, { uv: false });
    };
    B.add('stair', new THREE.CylinderGeometry(rIn, rIn, up + 0.1, 14), M(C[0], g + up / 2, C[1]));               // newel
    let prevTop = null;
    for (let i = 0; i < n; i++) {
      const th = a0 + turn * i / n, dth = turn / n * 1.04, y = g + up * (i + 1) / n;
      B.add('stair', new THREE.CylinderGeometry(rOut, rOut, 0.2, 4, 1, false, th, dth), M(C[0], y - 0.1, C[1]));    // tread
      B.add('stair', new THREE.CylinderGeometry(rOut + 0.08, rOut + 0.08, 0.42, 4, 1, true, th, dth), M(C[0], y - 0.06, C[1]));   // curved outer stringer
      const tm = th + dth / 2, px = C[0] + Math.sin(tm) * (rOut - 0.05), pz = C[1] + Math.cos(tm) * (rOut - 0.05);
      for (const f of [0.25, 0.75]) { const tt = th + dth * f; seg('rail', [C[0] + Math.sin(tt) * (rOut - 0.05), y, C[1] + Math.cos(tt) * (rOut - 0.05)], [C[0] + Math.sin(tt) * (rOut - 0.05), y + 0.95, C[1] + Math.cos(tt) * (rOut - 0.05)], 0.012); }
      const top = [px, y + 0.95, pz];
      if (prevTop) seg('rail', prevTop, top, 0.025);
      prevTop = top;
    }
    // landing slab with the oval opening, carried by McCone's wall and two round columns
    const sh = new THREE.Shape(v2([[-36.0, 17.6], [-29.0, 17.6], [-29.0, 23.6], [-36.0, 23.6]]));
    const hole = new THREE.Path(); hole.absellipse(C[0], -C[1], 2.25, 1.9, 0, Math.PI * 2, true);
    sh.holes.push(hole);
    B.add('stair', new THREE.ExtrudeGeometry(sh, { depth: 0.3, bevelEnabled: false, curveSegments: 32 }).rotateX(-Math.PI / 2).translate(0, yL - 0.3, 0));
    for (const [x, z] of [[-29.4, 18.0], [-29.4, 23.2]]) B.add('stair', new THREE.CylinderGeometry(0.18, 0.18, yL - gAt(x, z), 12), M(x, (yL + gAt(x, z)) / 2 - 0.15, z));
    // railings: round the opening (except where the stair arrives) and along the free edges
    const bars = (pts) => { for (let k = 0; k < pts.length; k++) { const [x, z] = pts[k]; seg('rail', [x, yL, z], [x, yL + 1.0, z], 0.012); if (k) seg('rail', [pts[k - 1][0], yL + 1.0, pts[k - 1][1]], [x, yL + 1.0, z], 0.022); } };
    const ell = []; for (let k = 0; k <= 80; k++) { const t = a0 + turn + 0.25 + (2 * Math.PI - turn - 0.5) * 0 + k / 80 * (2 * Math.PI - 0.9); ell.push([C[0] + Math.sin(t) * 2.3, C[1] + Math.cos(t) * 1.95]); }
    bars(ell);
    const edge = (p, q) => { const L = Math.hypot(q[0] - p[0], q[1] - p[1]), m = Math.ceil(L / 0.13), out = []; for (let k = 0; k <= m; k++) out.push([p[0] + (q[0] - p[0]) * k / m, p[1] + (q[1] - p[1]) * k / m]); bars(out); };
    edge([-35.9, 23.5], [-29.1, 23.5]); edge([-29.1, 23.5], [-29.1, 17.7]); edge([-29.1, 17.7], [-35.9, 17.7]);
  }

  // ---------------------------------------------------------------- assemble
  const tris = B.build(mats, bldg);
  if (NIGHT || DUSK) for (const [x, z, y] of lights.slice(0, 3)) { const pl = new THREE.PointLight(0xffd29a, NIGHT ? 12 : 6, 12, 1.6); pl.position.set(x, y, z); root.add(pl); }
  root.userData.triangles = Math.round(tris);
  window.__obrienhesseTris = Math.round(tris);
  console.log('[obrienhesse] triangles ~', Math.round(tris), 'windows', nWin);
  zbias(root, { doe_coping: 1, doe_htrim: 1, doe_hletters: 3, doe_oletters: 3, doe_pad: 1, doe_obBase: 1, doe_frame: 2, doe_steelD: 2, doe_hjoint: 0 });
  return root;
}
