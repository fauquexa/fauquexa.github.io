// Hearst Memorial Mining Building, UC Berkeley (John Galen Howard, 1902-07; base-isolated and renovated by NBBJ 1998-2002) - hand-built
// landmark, rebuilt from photos (opus/NOTES.md, refs in opus/refs/INDEX.md).
// Plan (OSM way 24024353 + Google z21 aerial): a 55 x 59 m hollow block in the campus grid facing south onto Hearst Mining Circle:
// * front block (v 42.5..59): the central pavilion (27.8 m, 0.8 m proud) with the three great arches, porches and fanlights, the frieze
//   with the name, a sunk attic under big timber brackets and a deep eave, a tile roof in two tiers with the three-bay skylight over
//   Memorial Hall (the three glass domes), stone gable walls at both ends; two lower wings with gable roofs and stone end gables;
// * side wings (v 13..42.5): round-arched windows below, paired windows above, tile outer slope, grey metal inner roof, five rows of
//   two tall white ventilation stacks each and a louvered octagonal cupola;
// * rear wing (v 0..13) with stone end gables and big arched windows; a central spine with a glazed ridge between two light courts;
// * at the back (v -11..0): the stone north projection with a cupola between the two 2001 additions (aluminium panels and glass).
// Frame: u east along the front, v south, y absolute; origin = OSM north-west corner (14.2, -281.0).
import * as THREE from 'three';
import { Batcher, M, planarPoly, lampPost, instanced } from '../doe/lib.js';
import { envGradient, envNight, rng, plazaTex } from '../doe/tex.js?v=2';
import { stoneTex, sashTex, archWinTex, pairWinTex, fanTex, doorTex, inscriptionTex, roundelTex, keyBandTex, garlandTex, atticTex, stackTex, louverTex, metalPanelTex, curtainTex, skylightTex, seamTex, consoleTex } from './tex.js?v=5';
import { zbias } from '../trees/zbias.js';
import { splitTrees } from '../trees/model.js';

const TH = Math.atan2(0.2803, 0.9596), CS = Math.cos(TH), SN = Math.sin(TH), P0 = [14.2, -281.0];
const toW = (u, v) => [P0[0] + CS * u + SN * v, P0[1] - SN * u + CS * v];

// ---------------------------------------------------------------- plan (m)
const W = 55.0, VF = 59.0, VP = 59.8;                 // east wall; wing fronts; pavilion front (0.8 m proud, OSM)
const PU0 = 13.4, PU1 = 41.2, PC = 27.3;              // pavilion (OSM), axis
const EWT = 1.3;                                      // the pavilion's stone end walls (gables), thickness
const VB = 42.5;                                      // back of the front block (aerial: end walls stop here)
const VRS = 13.0;                                     // court-side face of the rear wing
const SWD = 13.5;                                     // side wing depth (west u 0..13.5, east 41.5..55)
const SP0 = 19.5, SP1 = 35.5;                         // central spine between the light courts
const NPJ = { u0: 19.5, u1: 35.5, v0: -11.0 };        // stone north projection
const ADD = [{ u0: 8.8, u1: 19.5 }, { u0: 35.5, u1: 48.7 }], AV0 = -10.7;   // the 2001 additions (OSM)
const ARCH = [PC - 7.5, PC, PC + 7.5], AR = 2.7;      // the three great arches (ref02: 5.4 m openings at 7.5 m)
const SIDE_BAYS = Array.from({ length: 6 }, (_, k) => 15.46 + k * 4.92);   // side wing bays (6 arched windows, refs)
const STACK_V = [12.1, 18.4, 24.8, 31.4, 38.1];       // ventilation stack rows (aerial)
const CUP_V = 27.2;                                   // side-wing cupolas
// footprint grown 2.5 m round the block and the additions, plus the entrance forecourt
const FP_L = [[-2.5, -13.5], [W + 2.5, -13.5], [W + 2.5, VF + 3], [38.5, VF + 3], [38.5, 74], [16.5, 74], [16.5, VF + 3], [-2.5, VF + 3]];
export const footprint = FP_L.map(([u, v]) => toW(u, v));
export const carveLayers = ['zone', 'props'];
export const carveAboveY = 51.0;
export const carveRegions = [
  { poly: [[15.5, 59.6], [39.5, 59.6], [39.5, 73.2], [15.5, 73.2]].map(([u, v]) => toW(u, v)), aboveY: 54.0, layers: ['site', 'props'] },   // forecourt and stair
  { poly: [[-2.0, 58.5], [W + 2.0, 58.5], [W + 2.0, 65.0], [-2.0, 65.0]].map(([u, v]) => toW(u, v)), aboveY: 54.0, layers: ['site', 'props'] },     // the old terrace rails in front of the wings
  { poly: [[-6.0, 58.5], [60.0, 58.5], [60.0, 68.8], [-6.0, 68.8]].map(([u, v]) => toW(u, v)), aboveY: 55.75, layers: ['zone'] },   // the old campus model's granite balustrade and hedge along the front (zone m_ne)
];

// ---------------------------------------------------------------- trees that clip the building
const OUT_L = [[-1.6, -12.4], [W + 1.6, -12.4], [W + 1.6, VP + 2.3], [-1.6, VP + 2.3]];
const OUTW = OUT_L.map(([u, v]) => toW(u, v));
const inPoly = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const segDist = (p, x, z) => { let m = 1e9; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); m = Math.min(m, Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz)); } return m; };
function clipping(treesRoot, margin = 0.4) {
  const xs = OUTW.map((p) => p[0]), zs = OUTW.map((p) => p[1]);
  const box = [Math.min(...xs) - 20, Math.max(...xs) + 20, Math.min(...zs) - 20, Math.max(...zs) + 20];
  const { trees } = splitTrees(treesRoot, box), bad = [];
  for (const t of trees) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const { mesh, id } of t.parts) { const s = mesh.comps.get(id); x0 = Math.min(x0, s.mn[0]); x1 = Math.max(x1, s.mx[0]); z0 = Math.min(z0, s.mn[2]); z1 = Math.max(z1, s.mx[2]); }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, r = Math.max(x1 - x0, z1 - z0) / 2 * 0.85;
    if (!isFinite(r) || cx < box[0] || cx > box[1] || cz < box[2] || cz > box[3]) continue;
    if (inPoly(OUTW, cx, cz) || segDist(OUTW, cx, cz) < r * 0.6 + margin || inPoly(OUTW, t.x, t.z) || segDist(OUTW, t.x, t.z) < 1.5) bad.push(t);
  }
  return bad;
}
export function clearTrees(treesRoot) {
  const first = clipping(treesRoot), dead = new Map();
  for (const t of first) for (const { mesh, id } of t.parts) { let s = dead.get(mesh); if (!s) dead.set(mesh, s = new Set()); s.add(id); }
  for (const [e, ids] of dead) {
    const keep = []; let changed = false;
    for (let t = 0; t < e.idx.length; t += 3) { if (ids.has(e.comp[t / 3])) { changed = true; continue; } keep.push(e.idx[t], e.idx[t + 1], e.idx[t + 2]); }
    if (changed) { e.m.geometry.setIndex(keep); if (e.m.geometry.boundsTree) e.m.geometry.boundsTree = undefined; }
  }
  const after = clipping(treesRoot).length;
  window.__miningTrees = { before: first.length, after };
  console.log('[mining] trees clipping before', first.length, 'after', after);
  return first.length;
}

// ---------------------------------------------------------------- build
export async function build(THREE_, ctx) {
  const t0 = performance.now();
  const T = ctx.time || 'day', NIGHT = T === 'night', DUSK = T === 'dusk';
  const root = new THREE.Group(); root.name = 'mining';
  const bldg = new THREE.Group(); bldg.position.set(P0[0], 0, P0[1]); bldg.rotation.y = TH; root.add(bldg);
  const B = new Batcher(), R = rng(1907);
  const gAt = (u, v) => ctx.sampleGround(...toW(u, v));
  const mul = (a, b) => new THREE.Matrix4().multiplyMatrices(a, b);
  const V3 = (u, y, v) => new THREE.Vector3(u, y, v);

  // ---------------------------------------------------------------- levels
  const gF = Math.max(gAt(PC, 67.0), gAt(PC - 4, 67.0), gAt(PC + 4, 67.0));     // brick forecourt at the foot of the stair
  const N1 = 3, N2 = 9, RISE = 0.165, TREAD = 0.32;   // ref01 (from the Campanile): 3 steps to a landing between the cheek blocks, 9 below
  const PF = gF + (N1 + N2) * RISE;                    // main floor = porch floor
  const h = (y) => PF + y;
  // heights above the main floor (ref02 measured at 25.3 px/m on the pavilion front)
  const WE = h(10.3), WE2 = WE + 0.35, OVW = 1.3;      // wings: fascia bottom, roof start at the eave edge, overhang
  const PIT = Math.tan(21.7 * Math.PI / 180);            // front wings (ref02: the ridge shows 13.5 m over the main floor from the circle)
  const PITP = Math.tan(21.5 * Math.PI / 180);         // pavilion (ref02: skylight top 16.8 m apparent)
  const PIT2 = Math.tan(24 * Math.PI / 180);           // side and rear wings (refs fl_2786186480, fl_3230448164)
  const PE = h(12.7), PE2 = PE + 0.35, OVP = 2.0;      // pavilion eave
  const PRV = 46.8;                                    // pavilion ridge (aerial)
  const FRV = 49.5;                                    // front wings' ridge (aerial ridge line, ref02 apparent height)
  const RRV = 6.0;                                     // rear wing ridge
  const FRY = WE2 + 0.25 + (VF + OVW - FRV) * PIT;     // front wings' ridge height (lower tier riser 0.25)
  const PRY2 = PE2 + 0.3 + (VP + OVP + 0.45 - PRV) * PITP;   // pavilion ridge height (riser 0.3)
  const TB = Math.tan(30 * Math.PI / 180), PBK = PRY2 - (PRV - VB) * TB;   // pavilion back slope (steeper), its foot
  const RRY = WE2 + (RRV + OVW) * PIT2;                // rear wing ridge height

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const LIFT = NIGHT ? 0 : DUSK ? 0.06 : 0.22, WARM = 0x4a4438;
  const rep = (t, ru, rv = ru) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(ru, rv); return t; };
  const tileT = ctx.texPair('terracotta_tile');
  const tileMap = rep(tileT.albedo.clone(), 1 / 2.2), tileNrm = rep(tileT.normal.clone(), 1 / 2.2);
  tileMap.needsUpdate = tileNrm.needsUpdate = true;
  const brick = plazaTex(); rep(brick, 1 / 6.4);
  const mats = {
    stone: std({ map: rep(stoneTex(), 1 / 6, 1 / 2.4), color: 0xffffff, roughness: 0.82, emissive: WARM, emissiveIntensity: LIFT }),
    trim: std({ map: rep(stoneTex({ seed: 7, tone: 4 }), 1 / 6, 1 / 2.4), color: 0xffffff, roughness: 0.78, emissive: WARM, emissiveIntensity: LIFT }),
    reveal: std({ color: 0xd9d6ce, roughness: 0.85, side: THREE.DoubleSide, emissive: WARM, emissiveIntensity: LIFT * 0.6 }),
    tile: std({ map: tileMap, normalMap: tileNrm, color: 0xffc6a8, roughness: 0.78, side: THREE.DoubleSide }),
    tileEdge: std({ color: 0xa4482e, roughness: 0.8 }),
    wood: std({ color: 0x3b2618, roughness: 0.7 }),
    soffit: std({ color: 0x4a3324, roughness: 0.85, side: THREE.DoubleSide }),
    copper: std({ color: 0x6fa58f, roughness: 0.55, metalness: 0.35, envMap: env, envMapIntensity: 0.4 }),
    skyFrame: std({ color: 0x9cc4a6, roughness: 0.5, metalness: 0.3, envMap: env, envMapIntensity: 0.4 }),
    seam: std({ map: rep(seamTex(), 1, 1), color: 0xffffff, roughness: 0.55, metalness: 0.3, side: THREE.DoubleSide, envMap: env, envMapIntensity: 0.3 }),
    flat: std({ color: 0x9d9a92, roughness: 0.95, side: THREE.DoubleSide }),
    stack: std({ map: rep(stackTex(), 1 / 1.5, 1 / 6), color: 0xffffff, roughness: 0.85, emissive: WARM, emissiveIntensity: LIFT }),
    louver: std({ map: rep(louverTex(), 1, 1), color: 0xffffff, roughness: 0.6, metalness: 0.2 }),
    cupBase: std({ color: 0x6e3a2a, roughness: 0.7 }),
    metal: std({ map: rep(metalPanelTex(), 1 / 6, 1 / 6), color: 0xffffff, roughness: 0.4, metalness: 0.55, envMap: env, envMapIntensity: 0.55 }),
    alum: std({ color: 0xb2b8bb, roughness: 0.35, metalness: 0.65, envMap: env, envMapIntensity: 0.5 }),
    iron: std({ color: 0x2b302e, roughness: 0.5, metalness: 0.5 }),
    rail: std({ color: 0x2a2e30, roughness: 0.5, metalness: 0.4, envMap: env, envMapIntensity: 0.25 }),
    court: std({ map: brick, color: 0xc89a84, roughness: 0.9 }),
    pave: std({ color: 0xa8a49a, roughness: 0.95 }),
    plant: std({ color: 0x4d6a36, roughness: 1.0 }),
    dark: std({ color: 0x1c1a18, roughness: 0.95 }),
    attic: std({ map: rep(atticTex(), 1 / 1.9, 1 / 2.3), color: 0xffffff, roughness: 0.85, emissive: WARM, emissiveIntensity: LIFT }),
    key: std({ map: rep(keyBandTex(), 1 / 0.45, 1 / 0.9), color: 0xffffff, roughness: 0.85, emissive: WARM, emissiveIntensity: LIFT }),
    inscr: std({ map: inscriptionTex(), roughness: 0.85, emissive: WARM, emissiveIntensity: LIFT }),
    roundel: std({ map: roundelTex(), alphaTest: 0.5, roughness: 0.85, emissive: WARM, emissiveIntensity: LIFT }),
    garland: std({ map: garlandTex(), roughness: 0.85, emissive: WARM, emissiveIntensity: LIFT }),
    console: std({ map: consoleTex(), roughness: 0.85, emissive: WARM, emissiveIntensity: LIFT }),
    lamp: std({ color: 0xf2e6c0, emissive: 0xffcf7a, emissiveIntensity: NIGHT ? 3.0 : DUSK ? 1.5 : 0.1, roughness: 0.3 }),
    hall: std({ color: 0xb98a52, roughness: 0.9, side: THREE.BackSide, emissive: 0xffc070, emissiveIntensity: NIGHT ? 0.55 : DUSK ? 0.3 : 0.05 }),
  };
  const EI = NIGHT ? 1.3 : DUSK ? 0.9 : 0;
  const glassCache = new Map();
  function glassKey(kind, lit) {
    const key = 'g_' + kind + (lit && EI > 0 ? '_on' : '');
    if (!glassCache.has(key)) {
      let day, on, alpha = false, k = 0.45;
      if (kind === 'sash') { day = sashTex(2, 3, { seed: 3 }); on = sashTex(2, 3, { lit: true, seed: 3 }); }
      else if (kind === 'sash2') { day = sashTex(2, 3, { seed: 9 }); on = sashTex(2, 3, { lit: true, seed: 9 }); }
      else if (kind === 'base') { day = sashTex(3, 1, { seed: 4 }); on = sashTex(3, 1, { lit: true, seed: 4 }); }
      else if (kind === 'arch') { day = archWinTex({ seed: 5, aspect: 1.24 }); on = archWinTex({ lit: true, seed: 5, aspect: 1.24 }); alpha = true; }
      else if (kind === 'archBig') { day = archWinTex({ seed: 6, big: true, aspect: 2.92 }); on = archWinTex({ lit: true, seed: 6, big: true, aspect: 2.92 }); alpha = true; }
      else if (kind === 'pair') { day = pairWinTex({ seed: 7 }); on = pairWinTex({ lit: true, seed: 7 }); }
      else if (kind === 'fan') { day = fanTex({ aspect: 0.556 }); on = fanTex({ lit: true, aspect: 0.556 }); alpha = true; k = 0.3; }
      else if (kind === 'door') { day = doorTex(); on = doorTex({ lit: true }); k = 0.2; }
      else if (kind === 'ctn') { day = rep(curtainTex(), 1, 1); on = rep(curtainTex({ lit: true }), 1, 1); }
      else { day = rep(skylightTex(), 1, 1); on = rep(skylightTex({ lit: true }), 1, 1); k = 0.6; }
      const L = lit && EI > 0;
      glassCache.set(key, std({ map: day, color: 0xffffff, metalness: 0.2, roughness: 0.2, envMap: env, envMapIntensity: k, alphaTest: alpha ? 0.5 : 0, side: THREE.DoubleSide,
        emissive: L ? 0xffffff : 0x000000, emissiveMap: L ? on : null, emissiveIntensity: L ? EI * (kind === 'door' || kind === 'fan' ? 1.2 : 1) : 0 }));
    }
    mats[key] = glassCache.get(key); return key;
  }

  // ---------------------------------------------------------------- geometry helpers (local u / y / v)
  const box = (key, u0, u1, y0, y1, v0, v1) => { if (u1 - u0 > 1e-4 && y1 - y0 > 1e-4 && v1 - v0 > 1e-4) B.add(key, new THREE.BoxGeometry(u1 - u0, y1 - y0, v1 - v0), M((u0 + u1) / 2, (y0 + y1) / 2, (v0 + v1) / 2)); };
  // a face: x along it (s), y up, z = outward (t). a -> b with the building on the left: outward = (-dv, du)
  const faceM = (a, b) => { const du = b[0] - a[0], dv = b[1] - a[1], L = Math.hypot(du, dv), d = [du / L, dv / L]; return { Fm: new THREE.Matrix4().makeBasis(new THREE.Vector3(d[0], 0, d[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-d[1], 0, d[0])).setPosition(a[0], 0, a[1]), L, a, d, n: [-d[1], d[0]] }; };
  const fp = (f, s, t) => [f.a[0] + f.d[0] * s + f.n[0] * t, f.a[1] + f.d[1] * s + f.n[1] * t];
  const fbox = (key, f, s0, s1, y0, y1, t0, t1) => { if (s1 - s0 > 1e-4 && y1 - y0 > 1e-4 && t1 - t0 > 1e-4) B.add(key, new THREE.BoxGeometry(s1 - s0, y1 - y0, t1 - t0), mul(f.Fm, M((s0 + s1) / 2, (y0 + y1) / 2, (t0 + t1) / 2))); };
  const fquad = (key, f, s0, s1, y0, y1, t, opts) => B.add(key, new THREE.PlaneGeometry(s1 - s0, y1 - y0).translate((s0 + s1) / 2, (y0 + y1) / 2, t), f.Fm, opts || { uv: false });
  const gmin = (f, s0, s1, t = 0.8) => { let m = 1e9; for (let k = 0; k <= 8; k++) { const p = fp(f, s0 + (s1 - s0) * k / 8, t); m = Math.min(m, gAt(p[0], p[1])); } return m; };
  const archPts = (s, y0, ys, r, n = 12) => { const p = [[s - r, y0], [s + r, y0], [s + r, ys]]; for (let i = 1; i < n; i++) { const a = Math.PI * i / n; p.push([s + r * Math.cos(a), ys + r * Math.sin(a)]); } p.push([s - r, ys]); return p; };
  const rectPts = (s0, s1, y0, y1) => [[s0, y0], [s1, y0], [s1, y1], [s0, y1]];
  const circPts = (s, y, r, n = 16) => Array.from({ length: n }, (_, i) => [s + r * Math.cos(2 * Math.PI * i / n), y + r * Math.sin(2 * Math.PI * i / n)]);
  // wall face: a plane with holes (polygons in s, y), at t
  function wallFace(key, f, outline, holes, t = 0) {
    const sh = new THREE.Shape(outline.map(([s, y]) => new THREE.Vector2(s, y)));
    for (const hp of holes) sh.holes.push(new THREE.Path(hp.map(([s, y]) => new THREE.Vector2(s, y))));
    B.add(key, new THREE.ShapeGeometry(sh, 1).translate(0, 0, t), f.Fm);
  }
  // reveal of an opening: a strip from the face (t = 0) back to t = -d along the hole outline
  function reveal(f, pts, d, key = 'reveal') {
    const pos = [];
    for (let i = 0; i < pts.length; i++) {
      const [s0, y0] = pts[i], [s1, y1] = pts[(i + 1) % pts.length];
      pos.push(s0, y0, 0, s1, y1, 0, s1, y1, -d, s0, y0, 0, s1, y1, -d, s0, y0, -d);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    B.add(key, g, f.Fm);
  }
  // a glass pane filling a polygon, UV 0..1 over its bounding box
  function pane(key, f, pts, t, box2 = null) {
    const g = new THREE.ShapeGeometry(new THREE.Shape(pts.map(([s, y]) => new THREE.Vector2(s, y))), 1);
    const p = g.attributes.position, uv = g.attributes.uv;
    const [s0, s1, y0, y1] = box2 || [Math.min(...pts.map((q) => q[0])), Math.max(...pts.map((q) => q[0])), Math.min(...pts.map((q) => q[1])), Math.max(...pts.map((q) => q[1]))];
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - s0) / (s1 - s0), (p.getY(i) - y0) / (y1 - y0));
    g.translate(0, 0, t);
    B.add(key, g, f.Fm, { uv: false });
  }
  const decal = (key, f, s, y, w, hh, t) => fquad(key, f, s - w / 2, s + w / 2, y - hh / 2, y + hh / 2, t);
  // side profile [(t, y)...] extruded along s (from s0, thickness w)
  function profile(key, f, pts, s0, w) {
    const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([t, y]) => new THREE.Vector2(t, y))), { depth: w, bevelEnabled: false, curveSegments: 4 });
    g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0)));
    g.translate(s0 + w, 0, 0);
    B.add(key, g, f.Fm);
  }
  // planar roof polygon (convex, points as [u, y, v]); UV in metres along the eave (ud) and up the slope
  function roof(key, pts, ud = [1, 0, 0]) {
    const P = pts.map((p) => V3(...p)), U = V3(...ud).normalize();
    const n = new THREE.Vector3().subVectors(P[1], P[0]).cross(new THREE.Vector3().subVectors(P[2], P[0])).normalize();
    const Vd = new THREE.Vector3().crossVectors(n, U).normalize();
    B.add(key, planarPoly(P, U, Vd, 1), null, { uv: false });
  }
  let nWin = 0;
  // rectangular window: hole, reveal, glass, stone architrave and sill (optional carved panel over it)
  function rectWin(f, holes, c, y0, y1, w, { kind = 'sash', d = 0.3, lit = 0.42, sur = true, garland = false } = {}) {
    const pts = rectPts(c - w / 2, c + w / 2, y0, y1);
    holes.push(pts); reveal(f, pts, d); pane(glassKey(kind, R() < lit), f, pts, -d); nWin++;
    if (sur) {
      fbox('trim', f, c - w / 2 - 0.2, c - w / 2, y0 - 0.02, y1 + 0.2, -0.01, 0.06);
      fbox('trim', f, c + w / 2, c + w / 2 + 0.2, y0 - 0.02, y1 + 0.2, -0.01, 0.06);
      fbox('trim', f, c - w / 2 - 0.2, c + w / 2 + 0.2, y1, y1 + 0.2, -0.01, 0.06);
      fbox('trim', f, c - w / 2 - 0.22, c + w / 2 + 0.22, y0 - 0.16, y0, -0.01, 0.14);
    }
    if (garland) { const gw = w + 0.5; fbox('trim', f, c - gw / 2 - 0.05, c + gw / 2 + 0.05, y1 + 0.28, y1 + 0.95, -0.01, 0.05); decal('garland', f, c, y1 + 0.615, gw, 0.55, 0.052); }
  }
  function archWin(f, holes, c, y0, ys, r, { kind = 'arch', d = 0.32, lit = 0.42 } = {}) {
    const pts = archPts(c, y0, ys, r, 10);
    holes.push(pts); reveal(f, pts, d); pane(glassKey(kind, R() < lit), f, pts, -d, [c - r, c + r, y0, ys + r]); nWin++;
    // archivolt ring and sill
    const ring = [], k = 10, r2 = r + 0.22;
    for (let i = 0; i <= k; i++) { const a = Math.PI * i / k; ring.push([c + r2 * Math.cos(a), ys + r2 * Math.sin(a)]); }
    for (let i = k; i >= 0; i--) { const a = Math.PI * i / k; ring.push([c + r * Math.cos(a), ys + r * Math.sin(a)]); }
    B.add('trim', new THREE.ShapeGeometry(new THREE.Shape(ring.map(([s, y]) => new THREE.Vector2(s, y)))).translate(0, 0, 0.04), f.Fm);
    fbox('trim', f, c - r - 0.15, c + r + 0.15, y0 - 0.16, y0, -0.01, 0.14);
  }
  // eave along a face (s0..s1): soffit, fascia, brackets at bs[], consoles under them
  function eave(f, s0, s1, yE, ov, bs, { big = false } = {}) {
    fbox('soffit', f, s0, s1, yE - 0.06, yE, -0.3, ov);
    fbox('wood', f, s0, s1, yE, yE + 0.35, ov - 0.16, ov);
    const bp = big ? [[-0.3, yE], [ov - 0.15, yE], [ov - 0.15, yE - 0.4], [ov * 0.6, yE - 0.75], [0.95, yE - 1.1], [0.62, yE - 1.8], [-0.3, yE - 1.8]]
                   : [[0, yE], [ov - 0.12, yE], [ov - 0.12, yE - 0.22], [ov * 0.55, yE - 0.38], [0.22, yE - 0.75], [0, yE - 0.85]];
    const bw = big ? 0.42 : 0.26;
    for (const s of bs) {
      profile('wood', f, bp, s - bw / 2, bw);
      if (!big) { fbox('trim', f, s - 0.2, s + 0.2, yE - 1.35, yE - 0.8, -0.01, 0.22); }
    }
  }
  const lights = [];
  const info = (window.__miningInfo = { PF, gF });

  // ================================================================ walls
  // ---- shared rows (above the main floor)
  const ROW = { bas: [h(-1.45), h(-0.6)], lo: [h(1.0), h(3.9)], up: [h(6.8), h(9.05)] };
  const WWIN = 1.65;                                   // wing window width (ref02)
  // ---- front wings: south faces (3 bays each, ref02), end gables (west / east faces)
  const frontWing = (u0, u1, cols) => {
    const f = faceM([u0, VF], [u1, VF]), holes = [], yb = Math.min(PF - 2.2, gmin(f, 0, f.L) - 0.6);
    for (const c of cols) {
      rectWin(f, holes, c, ROW.lo[0], ROW.lo[1], WWIN, { garland: true });
      rectWin(f, holes, c, ROW.up[0], ROW.up[1], WWIN, { kind: 'sash2' });
      rectWin(f, holes, c, ROW.bas[0], ROW.bas[1], WWIN * 0.85, { kind: 'base', sur: false, lit: 0.25 });
    }
    wallFace('stone', f, rectPts(0, f.L, yb, WE), holes);
    fbox('trim', f, 0, f.L, h(-0.25), h(0.12), -0.01, 0.12);                     // water table at the main floor
    fbox('trim', f, 0, f.L, h(5.55), h(5.8), -0.01, 0.08);                       // string course between the storeys
    const bs = [0.35, ...cols.slice(0, -1).map((c, i) => (c + cols[i + 1]) / 2), f.L - 0.35];
    eave(f, -0.6, f.L, WE, OVW, bs);
    return f;
  };
  frontWing(0, PU0, [3.0, 7.2, 11.4]);
  frontWing(PU1, W, [2.0, 6.2, 10.4]);
  // ---- the outer faces (west u = 0 running north -> south, east u = W running south -> north)
  const sideFace = (west) => {
    const f = west ? faceM([0, -0.0], [0, VF]) : faceM([W, VF], [W, 0]);
    const S = (v) => west ? v : VF - v;                // s along the face for a given v
    const holes = [], yb = Math.min(PF - 2.2, gmin(f, 0, f.L) - 0.6);
    // rear wing gable end (v 0..13): one tall arched window and a basement window
    archWin(f, holes, S(6.5), h(0.6), h(6.9), 1.3, { kind: 'archBig' });
    rectWin(f, holes, S(6.5), ROW.bas[0], ROW.bas[1], 1.6, { kind: 'base', sur: false, lit: 0.2 });
    // side wing (v 13..42.5): six bays, round-arched windows on the main floor, paired windows above
    for (const v of SIDE_BAYS) {
      archWin(f, holes, S(v), h(0.9), h(3.0), 1.42, { kind: 'arch' });
      const c = S(v), pw = 2.9;
      holes.push(rectPts(c - pw / 2, c + pw / 2, ROW.up[0], ROW.up[1] + 0.1));
      reveal(f, rectPts(c - pw / 2, c + pw / 2, ROW.up[0], ROW.up[1] + 0.1), 0.3);
      const lit = R() < 0.42;
      pane(glassKey('pair', lit), f, rectPts(c - pw / 2, c - 0.18, ROW.up[0], ROW.up[1] + 0.1), -0.3);
      pane(glassKey('pair', lit), f, rectPts(c + 0.18, c + pw / 2, ROW.up[0], ROW.up[1] + 0.1), -0.3);
      B.add('trim', new THREE.CylinderGeometry(0.14, 0.16, ROW.up[1] - ROW.up[0] - 0.3, 8), mul(f.Fm, M(c, (ROW.up[0] + ROW.up[1]) / 2 - 0.05, -0.12)));   // colonnette
      fbox('trim', f, c - 0.24, c + 0.24, ROW.up[1] - 0.3, ROW.up[1] + 0.1, -0.2, 0.0);
      fbox('trim', f, c - pw / 2 - 0.2, c + pw / 2 + 0.2, ROW.up[0] - 0.16, ROW.up[0], -0.01, 0.14);
      rectWin(f, holes, c, ROW.bas[0], ROW.bas[1], 1.5, { kind: 'base', sur: false, lit: 0.2 });
      nWin += 2;
    }
    // front wing end (v 42.5..59): two columns, oculus in the gable
    for (const v of [46.6, 54.6]) {
      rectWin(f, holes, S(v), ROW.lo[0], ROW.lo[1], WWIN, { garland: true });
      rectWin(f, holes, S(v), ROW.up[0], ROW.up[1], WWIN, { kind: 'sash2' });
      rectWin(f, holes, S(v), ROW.bas[0], ROW.bas[1], WWIN * 0.85, { kind: 'base', sur: false, lit: 0.2 });
    }
    const oc = circPts(S(FRV), h(13.0), 0.7);
    holes.push(oc); reveal(f, oc, 0.3); pane(glassKey('sash', R() < 0.3), f, oc, -0.3);
    B.add('trim', new THREE.TorusGeometry(0.82, 0.13, 6, 18), mul(f.Fm, M(S(FRV), h(13.0), 0.04)));
    // outline: wall to the eave, with the two gables (rear wing, front wing) rising above it; points ascending in s
    const gab = (vA, vR, vB, yA, yR, yB) => [[S(vA), yA], [S(vR), yR], [S(vB), yB]].sort((p, q) => p[0] - q[0]);
    const rearG = gab(0, RRV, VRS, WE2 + OVW * PIT2 + 0.3, RRY + 0.35, WE2 + OVW * PIT2 + 0.3);
    const frontG = gab(VB, FRV, VF, FRY - (FRV - VB) * PIT + 0.35, FRY + 0.35, WE2 + OVW * PIT + 0.3);
    const lowG = west ? rearG : frontG, highG = west ? frontG : rearG;
    const sR = west ? S(VRS) : S(VB), sF = west ? S(VB) : S(VRS);     // the eave runs from s = min to max of these
    const top = [...lowG, [lowG[2][0], WE], [highG[0][0], WE], ...highG];
    wallFace('stone', f, [[0, yb], [f.L, yb], ...top.reverse()], holes);
    // copings of the gables, water table, string course, eave between the gables
    const coping = (g) => { for (let i = 0; i < 2; i++) { const [s0, y0] = g[i], [s1, y1] = g[i + 1], L = Math.hypot(s1 - s0, y1 - y0); B.add('trim', new THREE.BoxGeometry(L + 0.3, 0.32, 0.9), mul(f.Fm, mul(M((s0 + s1) / 2, (y0 + y1) / 2 + 0.1, -0.25), new THREE.Matrix4().makeRotationZ(Math.atan2(y1 - y0, s1 - s0))))); } };
    coping(rearG); coping(frontG);
    for (const g of [rearG, frontG]) { fbox('trim', f, g[1][0] - 0.45, g[1][0] + 0.45, g[1][1], g[1][1] + 0.7, -0.7, 0.15); fbox('trim', f, g[1][0] - 0.55, g[1][0] + 0.55, g[1][1] + 0.7, g[1][1] + 0.9, -0.8, 0.2); }
    fbox('trim', f, 0, f.L, h(-0.25), h(0.12), -0.01, 0.12);
    fbox('trim', f, 0, f.L, h(5.55), h(5.8), -0.01, 0.08);
    const bs = [];
    for (let i = 0; i <= SIDE_BAYS.length; i++) bs.push(S(VRS + 0.5 + i * (VB - VRS - 1.0) / SIDE_BAYS.length));
    eave(f, Math.min(sR, sF) - 0.3, Math.max(sR, sF) + 0.3, WE, OVW, bs);
    return f;
  };
  sideFace(true); sideFace(false);
  // ---- rear wing north face (v = 0), exposed east and west of the additions
  for (const [u0, u1, cols] of [[0, ADD[0].u0, [4.2]], [ADD[1].u1, W, [52.0]]]) {
    const f = faceM([u1, 0], [u0, 0]), holes = [], yb = Math.min(PF - 2.2, gmin(f, 0, f.L) - 0.6);
    for (const cu of cols) { const s = u1 - cu; rectWin(f, holes, s, ROW.lo[0], ROW.lo[1], WWIN); rectWin(f, holes, s, ROW.up[0], ROW.up[1], WWIN, { kind: 'sash2' }); }
    wallFace('stone', f, rectPts(0, f.L, yb, WE), holes);
    eave(f, -0.3, f.L + 0.3, WE, OVW, [f.L / 2]);
  }

  // ================================================================ the pavilion
  {
    const f = faceM([PU0, VP], [PU1, VP]), L = PU1 - PU0, holes = [];
    const yb = Math.min(PF - 2.2, gmin(f, 0, L, 2.5) - 0.6);
    const ASP = h(6.2), AREC = 1.05;                    // spring line, depth of the arch reveal
    const ENT0 = h(4.6), ENT1 = h(5.9);                 // porch entablature
    for (const u of ARCH) {
      const s = u - PU0, pts = archPts(s, h(0), ASP, AR, 16);
      holes.push(pts); reveal(f, pts, AREC);
      // carved fret bands down the jambs (reveal sides) and the archivolt
      for (const sx of [-1, 1]) B.add('key', new THREE.PlaneGeometry(0.9, ASP - h(0.4)).rotateY(-sx * Math.PI / 2).translate(s + sx * (AR - 0.004), (ASP + h(0.4)) / 2, -0.525), f.Fm, { uv: true, uvScale: 1 });
      const k = 16, r2 = AR + 0.5;
      const arcBand = [];
      for (let i = 0; i <= k; i++) { const a = Math.PI * i / k; arcBand.push([s + r2 * Math.cos(a), ASP + r2 * Math.sin(a)]); }
      for (let i = k; i >= 0; i--) { const a = Math.PI * i / k; arcBand.push([s + AR * Math.cos(a), ASP + AR * Math.sin(a)]); }
      B.add('trim', new THREE.ShapeGeometry(new THREE.Shape(arcBand.map(([a, b]) => new THREE.Vector2(a, b)))).translate(0, 0, 0.05), f.Fm);
      for (const sx of [-1, 1]) fbox('trim', f, s + sx * AR - (sx < 0 ? 0.5 : 0), s + sx * AR + (sx > 0 ? 0.5 : 0), h(0.3), ASP, -0.01, 0.05);
      // fanlight above the porch, the doors and side lights below it (set back in the arch)
      pane(glassKey('fan', R() < 0.95), f, archPts(s, ENT1, ASP, AR - 0.02, 16), -AREC + 0.05, [s - AR, s + AR, ENT1, ASP + AR]);
      pane(glassKey('door', R() < 0.95), f, rectPts(s - AR, s + AR, h(0), ENT0), -AREC - 0.2);
      fbox('stone', f, s - AR, s + AR, h(-0.1), h(0), -AREC - 0.25, -AREC + 0.3);
      // the porch: two free Tuscan columns, pilasters behind, entablature with cornice (a little balcony on top)
      for (const sx of [-1, 1]) {
        const cs = s + sx * 1.55;
        B.add('trim', new THREE.CylinderGeometry(0.26, 0.31, ENT0 - h(0.45), 14), mul(f.Fm, M(cs, (ENT0 + h(0.45)) / 2, 0.22)));
        fbox('trim', f, cs - 0.38, cs + 0.38, h(0.0), h(0.45), -0.16, 0.6);
        B.add('trim', new THREE.CylinderGeometry(0.36, 0.28, 0.22, 14), mul(f.Fm, M(cs, ENT0 - 0.2, 0.22)));
        fbox('trim', f, cs - 0.4, cs + 0.4, ENT0 - 0.1, ENT0, -0.18, 0.62);
        fbox('trim', f, cs - 0.3, cs + 0.3, h(0.0), ENT0, -AREC - 0.2, -AREC + 0.15);           // pilaster at the back
      }
      fbox('trim', f, s - 2.05, s + 2.05, ENT0, ENT0 + 0.75, -AREC - 0.1, 0.55);               // architrave + frieze
      fbox('trim', f, s - 2.3, s + 2.3, ENT0 + 0.75, ENT0 + 0.95, -AREC - 0.1, 0.72);        // cornice
      fbox('trim', f, s - 2.15, s + 2.15, ENT0 + 0.95, ENT1, -AREC - 0.1, 0.62);               // blocking course (balcony)
      lights.push([u, ENT0 - 0.4, VP - 0.4]);
    }
    // the pavilion wall: podium plinth, wall to the frieze, the frieze with the name, cornice, sunk attic
    wallFace('stone', f, rectPts(0, L, yb, h(10.9)), holes);
    fbox('trim', f, -0.05, L + 0.05, yb, h(-0.35), -0.01, 0.35);                     // podium face (torus moulding: below)
    B.add('trim', new THREE.CylinderGeometry(0.2, 0.2, L + 0.1, 8, 1, false).rotateZ(Math.PI / 2), mul(f.Fm, M(L / 2, h(-0.2), 0.3)));
    for (const s of [0.6, L - 0.6]) fbox('trim', f, s - 0.6, s + 0.6, h(0.0), h(10.5), -0.01, 0.06);          // corner strips
    decal('inscr', f, L / 2, h(9.62), 17.5, 0.62, 0.01);
    fbox('trim', f, -0.1, L + 0.1, h(10.25), h(10.55), -0.01, 0.18);
    fbox('trim', f, -0.2, L + 0.2, h(10.55), h(10.9), -0.01, 0.42);                  // cornice under the attic
    for (const s of [1.55, L - 1.55]) decal('roundel', f, s, h(7.5), 2.0, 2.0, 0.07);
    // attic, set back 0.45 m: sunk panels with a small window over each arch
    const fa = faceM([PU0, VP - 0.45], [PU1, VP - 0.45]), attic = [];
    for (const u of ARCH) { const sA = u - PU0, p = rectPts(sA - 0.45, sA + 0.45, h(11.3), h(12.05)); attic.push(p); reveal(fa, p, 0.25); pane(glassKey('sash', R() < 0.5), fa, p, -0.25); nWin++; }
    wallFace('attic', fa, rectPts(-0.3, L + 0.3, h(10.9), PE + 0.02), attic);
    // brackets (8, the big timber ones) with carved consoles at the frieze
    const BR = Array.from({ length: 8 }, (_, i) => 0.5 + i * (L - 1.0) / 7);
    eave(fa, -0.6, L + 0.6, PE, OVP + 0.45, BR, { big: true });
    for (const s of BR) { fbox('trim', f, s - 0.3, s + 0.3, h(9.75), h(10.9), -0.01, 0.32); decal('console', f, s, h(10.3), 0.56, 1.0, 0.33); }
  }
  // the pavilion's back wall and its stone end walls (gables rising above the roofs, front piers with dentil caps)
  const PRY = PRY2;
  {
    const fbk = faceM([PU1, VB], [PU0, VB]), yb = PF - 1.2;
    wallFace('stone', fbk, rectPts(0, PU1 - PU0, yb, PBK), []);
    for (const [u0, u1] of [[PU0, PU0 + EWT], [PU1 - EWT, PU1]]) {
      const pts = [[VP, yb], [VP, h(16.6)], [VP - 1.0, h(16.6)], [PRV, PRY + 0.75], [VB, PBK + 0.6], [VB, yb]];
      const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([v, y]) => new THREE.Vector2(v, y))), { depth: u1 - u0, bevelEnabled: false });
      g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0)));
      g.translate(u0, 0, 0);
      B.add('stone', g);
      // front pier cap with dentils, coping along the gable, chimney cap at the apex
      box('trim', u0 - 0.15, u1 + 0.15, h(16.6), h(16.95), VP - 1.3, VP + 0.15);
      box('trim', u0 - 0.25, u1 + 0.25, h(16.95), h(17.25), VP - 1.45, VP + 0.3);
      for (let k = 0; k < 6; k++) box('trim', u0 - 0.2 + k * (u1 - u0 + 0.4) / 5.5, u0 - 0.06 + k * (u1 - u0 + 0.4) / 5.5, h(16.4), h(16.6), VP, VP + 0.12);
      const cop = [[VP - 1.0, h(16.6) + 0.02], [PRV, PRY + 0.77], [VB, PBK + 0.62]];
      for (let i = 0; i < 2; i++) {
        const [va, ya] = cop[i], [vb2, yb2] = cop[i + 1], Lc = Math.hypot(vb2 - va, yb2 - ya);
        B.add('trim', new THREE.BoxGeometry(u1 - u0 + 0.3, 0.3, Lc + 0.2), mul(M((u0 + u1) / 2, (ya + yb2) / 2 + 0.12, (va + vb2) / 2), new THREE.Matrix4().makeRotationX(Math.atan2(yb2 - ya, va - vb2))));
      }
      box('trim', u0 - 0.1, u1 + 0.1, PRY + 0.6, PRY + 1.6, PRV - 0.6, PRV + 0.6);
      box('trim', u0 - 0.2, u1 + 0.2, PRY + 1.6, PRY + 1.85, PRV - 0.75, PRV + 0.75);
    }
  }

  // ================================================================ roofs
  const tiers = (u0, u1, vEave, yEave, vRidge, pit, { step = 2.0, riser = 0.25, ud = [1, 0, 0] } = {}) => {   // a south-facing slope with the lower tile tier
    const v1 = vEave - step, y1 = yEave + step * pit;
    roof('tile', [[u0, yEave, vEave], [u1, yEave, vEave], [u1, y1, v1], [u0, y1, v1]], ud);
    box('tileEdge', u0, u1, y1 - 0.02, y1 + riser, v1 - 0.12, v1 + 0.02);
    const yR = y1 + riser + (v1 - vRidge) * pit;
    roof('tile', [[u0, y1 + riser, v1], [u1, y1 + riser, v1], [u1, yR, vRidge], [u0, yR, vRidge]], ud);
    B.add('tileEdge', new THREE.CylinderGeometry(0.12, 0.12, u1 - u0, 6, 1, true).rotateZ(Math.PI / 2), M((u0 + u1) / 2, yEave + 0.08, vEave));
    return yR;
  };
  // ---- front wings: gable roofs (ridge E-W), the lower tier on the front; back slopes down to the courts
  tiers(0, PU0, VF + OVW, WE2, FRV, PIT);
  tiers(PU1, W, VF + OVW, WE2, FRV, PIT);
  const FRB = FRY - (FRV - (VB - 1.0)) * PIT;
  for (const [u0, u1] of [[0, PU0], [PU1, W]]) roof('tile', [[u0, FRY, FRV], [u1, FRY, FRV], [u1, FRB, VB - 1.0], [u0, FRB, VB - 1.0]]);
  box('tileEdge', -0.1, PU0, FRY - 0.05, FRY + 0.18, FRV - 0.15, FRV + 0.15); box('tileEdge', PU1, W + 0.1, FRY - 0.05, FRY + 0.18, FRV - 0.15, FRV + 0.15);
  // ---- pavilion: lower tier, upper slope to the ridge, short back slope; the skylight over Memorial Hall
  info.ridge = [PRY2, tiers(PU0, PU1, VP + OVP + 0.45, PE2, PRV, PITP, { step: 3.0, riser: 0.42 })];
  roof('tile', [[PU0 + EWT, PRY2, PRV], [PU1 - EWT, PRY2, PRV], [PU1 - EWT, PBK, VB - 0.3], [PU0 + EWT, PBK, VB - 0.3]]);
  box('tileEdge', PU0 + EWT, PU1 - EWT, PRY2 - 0.05, PRY2 + 0.2, PRV - 0.15, PRV + 0.15);
  {
    // skylight: three bays of glass on a copper curb, parallel to the upper slope from the ridge down to v 55.1 (aerial, ref01)
    const va = 55.1, vb = PRV + 0.3, cu = 0.25, ua = PU0 + EWT + 1.1, ub = PU1 - EWT - 1.1;
    const ys = (v) => PRY2 - (v - PRV) * PITP + cu;
    const bw = (ub - ua) / 3;
    for (let k = 0; k < 3; k++) {
      const u0 = ua + k * bw + 0.08, u1 = ua + (k + 1) * bw - 0.08;
      roof(glassKey('sky', R() < 0.95), [[u0, ys(va), va], [u1, ys(va), va], [u1, ys(vb), vb], [u0, ys(vb), vb]]);
      // the hipped glass lantern at the top of each bay (aerial: triangles at the ridge)
      const um = (u0 + u1) / 2, yt = ys(vb) + 0.4;
      roof(glassKey('sky', R() < 0.95), [[u0, ys(vb), vb], [u1, ys(vb), vb], [um + 1.2, yt, vb - 1.0], [um - 1.2, yt, vb - 1.0]]);
      roof(glassKey('sky', R() < 0.95), [[u1, ys(vb), vb], [u1, ys(vb) - 0.25, vb - 2.0], [um + 1.2, yt, vb - 1.0]], [0, 0, 1]);
      roof(glassKey('sky', R() < 0.95), [[u0, ys(vb) - 0.25, vb - 2.0], [u0, ys(vb), vb], [um - 1.2, yt, vb - 1.0]], [0, 0, 1]);
      box('skyFrame', um - 1.25, um + 1.25, yt - 0.05, yt + 0.08, vb - 1.08, vb - 0.92);
      // glazing bars down the slope
      const L = Math.hypot(va - vb, ys(va) - ys(vb)), ang = Math.atan2(ys(vb) - ys(va), va - vb);
      for (let j = 0; j <= 8; j++) { const u = u0 + (u1 - u0) * j / 8; B.add('skyFrame', new THREE.BoxGeometry(j % 4 === 0 ? 0.16 : 0.07, 0.1, L), mul(M(u, (ys(va) + ys(vb)) / 2 + 0.04, (va + vb) / 2), new THREE.Matrix4().makeRotationX(ang))); }
      B.add('skyFrame', new THREE.BoxGeometry(u1 - u0, 0.08, 0.08), M((u0 + u1) / 2, ys((va + vb) / 2) + 0.06, (va + vb) / 2));
    }
    // copper curb round the three bays
    const L2 = Math.hypot(va - vb, ys(va) - ys(vb)), ang2 = Math.atan2(ys(vb) - ys(va), va - vb);
    for (const u of [ua - 0.1, ub + 0.1]) B.add('copper', new THREE.BoxGeometry(0.22, 0.55, L2), mul(M(u, (ys(va) + ys(vb)) / 2 - 0.25, (va + vb) / 2), new THREE.Matrix4().makeRotationX(ang2)));
    box('copper', ua - 0.2, ub + 0.2, ys(va) - 0.6, ys(va) + 0.05, va - 0.1, va + 0.15);
    for (let k = 1; k < 3; k++) B.add('skyFrame', new THREE.BoxGeometry(0.2, 0.14, L2), mul(M(ua + k * bw, (ys(va) + ys(vb)) / 2 + 0.05, (va + vb) / 2), new THREE.Matrix4().makeRotationX(ang2)));
    // Memorial Hall's three glass domes under the skylight (seen through it, lit at night)
    for (let k = 0; k < 3; k++) {
      const d = new THREE.SphereGeometry(3.1, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.45, 1);
      B.add('hall', d, M(ARCH[k], PRY2 - 3.4, 51.2), { uv: false });
    }
  }
  // ---- side wings: tile outer slope up to u 6 (aerial), grey standing-seam roof inside, both ending in the front/rear roofs
  {
    const yHi = WE2 + (6.0 + OVW) * PIT2, yIn = yHi - 0.4;
    // where a plane y(u) of the side roof meets the front wings' back slope / the rear wing's south slope
    const vFront = (y) => Math.min(FRV, Math.max(VB - 1.0, FRV - (FRY - y) / PIT));
    const vRear = (y) => Math.max(RRV, Math.min(VRS + OVW, RRV + (RRY - y) / PIT2));
    for (const west of [true, false]) {
      const U = (u) => west ? u : W - u;
      const yE = WE2, uE = -OVW;
      // outer tile slope
      const p = [[U(uE), yE, vRear(yE)], [U(6.0), yHi, vRear(yHi)], [U(6.0), yHi, vFront(yHi)], [U(uE), yE, vFront(yE)]];
      roof('tile', west ? p : [p[1], p[0], p[3], p[2]], [0, 0, 1]);
      // inner metal roof, gently falling to the court
      const q = [[U(6.0), yHi, vRear(yHi)], [U(SWD + 0.6), yIn, vRear(yIn)], [U(SWD + 0.6), yIn, vFront(yIn)], [U(6.0), yHi, vFront(yHi)]];
      roof('seam', west ? q : [q[1], q[0], q[3], q[2]], [0, 0, 1]);
      box('tileEdge', Math.min(U(5.9), U(6.1)), Math.max(U(5.9), U(6.1)), yHi - 0.05, yHi + 0.15, vRear(yHi), vFront(yHi));
      // eave course along the outer edge
      B.add('tileEdge', new THREE.CylinderGeometry(0.12, 0.12, vFront(yE) - vRear(yE), 6, 1, true).rotateX(Math.PI / 2), M(U(uE), yE + 0.08, (vFront(yE) + vRear(yE)) / 2));
      // the court-side wall of the side wing (u = 13.5) up to the metal roof
      const fc = west ? faceM([SWD, VB], [SWD, VRS]) : faceM([W - SWD, VRS], [W - SWD, VB]);
      const holes = [];
      for (const v of SIDE_BAYS) { const s = west ? VB - v : v - VRS; for (const y of [h(1.0), h(6.8)]) rectWin(fc, holes, s, y, y + 2.4, 1.6, { kind: 'sash2', sur: false }); }
      wallFace('stone', fc, rectPts(0, VB - VRS, PF - 1.5, yIn), holes);
      // the ventilation stacks: two columns of five slabs, white stucco, 4.5 m long (u) x 1.3 m (v)
      for (const [ua, ub, top] of [[1.0, 5.5, h(19.3)], [7.6, 12.1, h(18.9)]]) for (const v of STACK_V) {
        const u0 = Math.min(U(ua), U(ub)), u1 = Math.max(U(ua), U(ub));
        box('stack', u0, u1, h(9.5), top, v - 0.5, v + 0.5);
        box('trim', u0 - 0.1, u1 + 0.1, top, top + 0.22, v - 0.6, v + 0.6);
      }
      // octagonal louvered cupola on the outer slope (ref 23138909922)
      {
        const cu = U(3.4), cv = CUP_V, yb = WE2 + (3.4 + OVW) * PIT2 - 0.3;
        B.add('cupBase', new THREE.CylinderGeometry(0.95, 0.95, 1.0, 8), M(cu, yb + 0.5, cv, Math.PI / 8));
        B.add('louver', new THREE.CylinderGeometry(0.9, 0.9, 1.2, 8, 1, true), M(cu, yb + 1.6, cv, Math.PI / 8), { uv: false });
        B.add('copper', new THREE.CylinderGeometry(1.05, 1.05, 0.14, 8), M(cu, yb + 2.27, cv, Math.PI / 8));
        B.add('tile', new THREE.ConeGeometry(1.25, 0.95, 8), M(cu, yb + 2.8, cv, Math.PI / 8));
        B.add('copper', new THREE.SphereGeometry(0.11, 8, 6), M(cu, yb + 3.32, cv));
      }
    }
  }
  // ---- rear wing: gable roof (ridge E-W), stone gable ends (in sideFace)
  roof('tile', [[0, WE2, -OVW], [W, WE2, -OVW], [W, RRY, RRV], [0, RRY, RRV]]);
  roof('tile', [[0, RRY, RRV], [W, RRY, RRV], [W, WE2, VRS + OVW], [0, WE2, VRS + OVW]]);
  box('tileEdge', 0, W, RRY - 0.05, RRY + 0.18, RRV - 0.15, RRV + 0.15);
  B.add('tileEdge', new THREE.CylinderGeometry(0.12, 0.12, W, 6, 1, true).rotateZ(Math.PI / 2), M(W / 2, WE2 + 0.08, -OVW));
  // ---- central spine (between the light courts): walls, gable roof N-S with the glazed ridge, copper vent dome
  {
    const yE = h(10.8), SRY = yE + 0.35 + (8.0 + 0.7) * PIT2;
    for (const [a, b] of [[[SP0, VRS], [SP0, VB]], [[SP1, VB], [SP1, VRS]]]) {
      const f = faceM(a, b), holes = [];
      for (let k = 0; k < 6; k++) { const s = 2.0 + k * (f.L - 4.0) / 5; for (const y of [h(1.0), h(6.6)]) rectWin(f, holes, s, y, y + 2.6, 1.7, { kind: 'sash', sur: false }); }
      wallFace('stone', f, rectPts(0, f.L, PF - 1.5, yE), holes);
      eave(f, -0.5, f.L + 0.5, yE, 0.7, []);
    }
    const yEs = yE + 0.35, ue0 = SP0 - 0.7, ue1 = SP1 + 0.7, um = (ue0 + ue1) / 2, vH = -2.0, vR = vH + (um - ue0);
    roof('tile', [[ue0, yEs, VB], [ue0, yEs, vH], [um, SRY, vR], [um, SRY, VB]], [0, 0, 1]);
    roof('tile', [[um, SRY, VB], [um, SRY, vR], [ue1, yEs, vH], [ue1, yEs, VB]], [0, 0, 1]);
    roof('tile', [[ue1, yEs, vH], [ue0, yEs, vH], [um, SRY, vR]], [-1, 0, 0]);
    // glazed ridge (aerial: the long pale strip, u 24.5..30.5), raised over the tiles
    const ga = um - 3.0, gb = um + 3.0, gy = yEs + (ga - ue0) * PIT2 + 0.3, gt = SRY + 0.45, gv0 = vR + 1.5, gv1 = VB - 2.0;
    roof(glassKey('sky', R() < 0.6), [[ga, gy, gv1], [ga, gy, gv0], [um, gt, gv0], [um, gt, gv1]], [0, 0, 1]);
    roof(glassKey('sky', R() < 0.6), [[um, gt, gv1], [um, gt, gv0], [gb, gy, gv0], [gb, gy, gv1]], [0, 0, 1]);
    for (let k = 0; k <= 12; k++) { const v = gv0 + (gv1 - gv0) * k / 12; for (const sgn of [-1, 1]) { const L = Math.hypot(3.0, gt - gy); B.add('skyFrame', new THREE.BoxGeometry(L, 0.09, 0.09), mul(M(um + sgn * 1.5, (gy + gt) / 2 + 0.04, v), new THREE.Matrix4().makeRotationZ(-sgn * Math.atan2(gt - gy, 3.0)))); } }
    box('copper', um - 0.15, um + 0.15, gt, gt + 0.12, gv0, gv1);
    for (const u of [ga, gb]) box('copper', u - 0.12, u + 0.12, gy - 0.3, gy + 0.05, gv0, gv1);
    for (const v of [gv0, gv1]) roof('copper', [[ga, gy, v], [gb, gy, v], [um, gt, v]]);
    // the copper vent dome at the spine's south end (aerial)
    B.add('copper', new THREE.CylinderGeometry(1.0, 1.0, 0.8, 12), M(um, gt + 0.2, VB - 1.2));
    B.add('copper', new THREE.SphereGeometry(1.05, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), M(um, gt + 0.6, VB - 1.2));
    info.spine = [yE, SRY];
  }
  // ---- light courts: paving, the two flat-roofed boxes in each court (stair / plant), plant on top
  for (const [u0, u1] of [[SWD, SP0], [SP1, W - SWD]]) {
    box('pave', u0, u1, PF - 1.6, PF - 1.45, VRS, VB);
    for (const [v0, v1, ht] of [[VRS, 20.8, h(11.6)], [36.6, VB, h(11.0)]]) {
      box('stone', u0, u1, PF - 1.5, ht, v0, v1);
      box('trim', u0 - 0.05, u1 + 0.05, ht, ht + 0.45, v0 - 0.05, v1 + 0.05);
      box('flat', u0 + 0.3, u1 - 0.3, ht + 0.02, ht + 0.1, v0 + 0.3, v1 - 0.3);
      const fcb = v0 < 30 ? faceM([u0, v1], [u1, v1]) : faceM([u1, v0], [u0, v0]), hb = [];
      for (const y of [h(1.0), h(4.8), h(8.4)]) rectWin(fcb, hb, (u1 - u0) / 2, y, y + 2.2, 1.8, { kind: 'sash', sur: false });
      wallFace('stone', fcb, rectPts(0, u1 - u0, PF - 1.5, ht), hb, 0.01);
    }
    box('alum', u0 + 1.0, u0 + 3.4, h(11.7), h(13.0), 14.0, 16.4); box('alum', u0 + 3.0, u1 - 0.8, h(11.7), h(12.7), 17.0, 19.6);
  }

  // ================================================================ the back: north projection (stone, hipped roof, cupola) and the 2001 additions
  {
    const { u0, u1, v0 } = NPJ, yE = h(12.0), yb = PF - 1.0;
    const fN = faceM([u1, v0], [u0, v0]), holes = [];
    for (const s of [3.2, 8.0, 12.8]) {
      for (const [y0, y1] of [[h(4.0), h(6.3)], [h(7.2), h(9.4)], [h(10.0), h(11.4)]]) rectWin(fN, holes, s, y0, y1, 1.5, { kind: 'sash2' });
      if (s !== 8.0) rectWin(fN, holes, s, h(0.9), h(3.1), 1.5);
    }
    holes.push(rectPts(7.2, 8.8, gAt(PC, v0 - 1) + 0.05, gAt(PC, v0 - 1) + 2.6)); fquad('wood', fN, 7.2, 8.8, gAt(PC, v0 - 1) + 0.05, gAt(PC, v0 - 1) + 2.6, -0.2);
    wallFace('stone', fN, rectPts(0, fN.L, yb, yE), holes);
    for (const [a, b] of [[[u0, 0], [u0, v0]], [[u1, v0], [u1, 0]]]) wallFace('stone', faceM(a, b), rectPts(0, -v0, yb, yE), []);
    eave(fN, -0.6, fN.L + 0.6, yE, 1.0, [0.4, 4.0, 8.0, 12.0, fN.L - 0.4]);
    // hipped roof with the cupola at its apex
    const e = 1.0, a = [u0 - e, yE + 0.35, v0 - e], b2 = [u1 + e, yE + 0.35, v0 - e], c = [u1 + e, yE + 0.35, 1.0], d = [u0 - e, yE + 0.35, 1.0];
    const apex = [(u0 + u1) / 2, yE + 0.35 + 6.0 * 0.55, (v0 + 0) / 2];
    roof('tile', [a, b2, apex]); roof('tile', [b2, c, apex], [0, 0, 1]); roof('tile', [c, d, apex], [-1, 0, 0]); roof('tile', [d, a, apex], [0, 0, -1]);
    const cu = apex[0], cv = apex[2], yb2 = apex[1] - 0.4;
    B.add('cupBase', new THREE.CylinderGeometry(1.5, 1.5, 1.2, 8), M(cu, yb2 + 0.6, cv, Math.PI / 8));
    B.add('louver', new THREE.CylinderGeometry(1.45, 1.45, 1.6, 8, 1, true), M(cu, yb2 + 2.0, cv, Math.PI / 8), { uv: false });
    B.add('copper', new THREE.CylinderGeometry(1.6, 1.6, 0.18, 8), M(cu, yb2 + 2.85, cv, Math.PI / 8));
    B.add('tile', new THREE.ConeGeometry(1.9, 1.4, 8), M(cu, yb2 + 3.6, cv, Math.PI / 8));
    B.add('copper', new THREE.SphereGeometry(0.15, 8, 6), M(cu, yb2 + 4.35, cv));
  }
  for (const [i, A] of ADD.entries()) {
    const yT = h(10.2), yb = Math.min(PF - 1.0, gAt((A.u0 + A.u1) / 2, AV0 - 1) - 0.5);
    box('metal', A.u0, A.u1, yb, yT, AV0, 0);
    box('alum', A.u0 - 0.05, A.u1 + 0.05, yT, yT + 0.45, AV0 - 0.05, 0.0);
    box('flat', A.u0 + 0.2, A.u1 - 0.2, yT + 0.02, yT + 0.3, AV0 + 0.2, -0.2);
    box('alum', A.u0 + 2.0, A.u0 + 4.5, yT + 0.3, yT + 1.6, AV0 + 2.0, AV0 + 4.0);
    // curtain-wall glass: the outer corner bay of each (ref05, ref10) and a band on the north face
    const outerU = i === 0 ? A.u0 : A.u1;
    const fN = faceM([A.u1, AV0], [A.u0, AV0]), fS = i === 0 ? faceM([A.u0, AV0], [A.u0, 0]) : faceM([A.u1, 0], [A.u1, AV0]);
    const sN = i === 0 ? [fN.L - 4.6, fN.L - 0.15] : [0.15, 4.6];
    const yb2 = Math.max(yb + 0.6, gAt(outerU, AV0 - 1) + 0.7);
    for (const [f, s0, s1] of [[fN, ...sN], [fS, i === 0 ? 0.15 : fS.L - 6.5, i === 0 ? 6.5 : fS.L - 0.15]]) {
      const g = new THREE.PlaneGeometry(s1 - s0, yT - 0.4 - yb2).translate((s0 + s1) / 2, (yT - 0.4 + yb2) / 2, 0.03), uv = g.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * (s1 - s0) / 1.5, uv.getY(k) * (yT - 0.4 - yb2) / 1.5);
      B.add(glassKey('ctn', R() < 0.5), g, f.Fm, { uv: false });
      for (let s = s0; s <= s1 + 1e-3; s += (s1 - s0) / Math.round((s1 - s0) / 1.5)) fbox('alum', f, s - 0.04, s + 0.04, yb2, yT - 0.4, 0.0, 0.1);
    }
  }

  // ================================================================ entrance: podium, stair, cheek blocks, forecourt, lamps, planting
  {
    const podV = VP + 1.4, yb = gF - 1.0, v1 = podV + N1 * TREAD, vL = v1 + 1.25, v2 = vL + N2 * TREAD;
    box('trim', PU0 - 0.3, PU1 + 0.3, yb, PF - 0.02, VP - 0.1, podV);                   // the porch platform in front of the arches
    box('trim', PU0 - 0.35, PU1 + 0.35, PF - 0.16, PF, VP - 0.1, podV + 0.06);
    B.add('trim', new THREE.CylinderGeometry(0.2, 0.2, PU1 - PU0 + 0.6, 8).rotateZ(Math.PI / 2), M(PC, gF + 0.2, podV + 0.05));   // torus base (ref08b)
    for (let k = 0; k < N1; k++) { const top = PF - (k + 1) * RISE, v0 = podV + k * TREAD; box('trim', PC - 2.45, PC + 2.45, yb, top, v0 - 0.02, v0 + TREAD); }
    box('trim', PC - 3.05, PC + 3.05, yb, PF - N1 * RISE, v1 - 0.02, vL);                  // landing
    for (let k = 0; k < N2; k++) {                                                        // lower flight, the bottom steps spreading round the cheek blocks
      const top = PF - (N1 + k + 1) * RISE, v0 = vL + k * TREAD, w = 3.05 + Math.max(0, k - 4) * 0.8;
      box('trim', PC - w, PC + w, yb, top, v0 - (w > 3.1 ? 2.2 : 0.02), v0 + TREAD);
    }
    for (const sx of [-1, 1]) {                                                          // cheek blocks (ref01/ref08b: plain, 2 m wide)
      const a = PC + sx * 3.05, b = PC + sx * 5.1;
      box('trim', Math.min(a, b), Math.max(a, b), yb, PF + 0.75, VP, vL + 0.6);
      box('trim', Math.min(a, b) - 0.06, Math.max(a, b) + 0.06, PF + 0.75, PF + 0.9, VP, vL + 0.66);
    }
    // basement windows cut into the platform front beside the stair (ref01, ref08b)
    for (const u of [PU0 + 3.2, PU1 - 3.2]) { box('dark', u - 0.75, u + 0.75, PF - 1.45, PF - 0.55, podV + 0.0, podV + 0.02); box('trim', u - 0.95, u + 0.95, PF - 0.55, PF - 0.4, podV - 0.1, podV + 0.08); }
    // brick forecourt (ref01) as wide as the pavilion, then five brick steps down to the street
    const fz1 = 72.4, gR = Math.min(gAt(PC, 75.5), gAt(PC - 8, 75.5), gAt(PC + 8, 75.5));
    const nB = Math.max(1, Math.min(6, Math.round((gF - gR) / 0.15)));
    box('court', 15.8, 38.8, gF - 0.6, gF + 0.02, v2 - 0.5, fz1);
    for (let k = 0; k < nB; k++) { const top = gF - (k + 1) * (gF - gR) / nB; box('court', 15.2 - 0.4 * k, 39.4 + 0.4 * k, top - 0.6, top + 0.02, fz1 + k * 0.42, fz1 + (k + 1) * 0.42 + 0.02); }
    for (const u of [15.6, 39.0]) box('trim', u - 0.2, u + 0.2, gF - 0.3, gF + 0.1, v2 - 0.5, fz1);
    const vEnd = v2;
    // lamps at the forecourt corners (ref02: black posts with lanterns)
    for (const u of [PU0 + 5.3, PU1 - 5.3]) lights.push([u, gF, vEnd + 0.6, 'post']);
    // hedges in front of the wings, the basement areaway rails
    for (const [u0, u1] of [[0.6, PU0 - 0.4], [PU1 + 0.4, W - 0.6]]) {
      const g0 = Math.min(gAt((u0 + u1) / 2, VF + 3.2), gF);
      box('plant', u0, u1, g0 - 0.3, g0 + 0.95, VF + 2.4, VF + 3.6);
      box('dark', u0, u1, PF - 1.75, gF + 0.01, VF + 0.05, VF + 1.3);
      for (let u = u0; u <= u1 + 1e-3; u += (u1 - u0) / Math.round((u1 - u0) / 1.6)) box('rail', u - 0.018, u + 0.018, gF, gF + 0.95, VF + 1.35, VF + 1.386);
      for (const y of [0.45, 0.95]) box('rail', u0, u1, gF + y - 0.02, gF + y + 0.02, VF + 1.35, VF + 1.39);
    }
    // copper downpipes at the pavilion corners
    for (const u of [PU0 + 0.15, PU1 - 0.15]) box('copper', u - 0.07, u + 0.07, gF, PE, VP + 0.05, VP + 0.19);
  }

  // ================================================================ Memorial Hall glimpsed through the arches (warm brick box) and assemble
  {
    const g = new THREE.BoxGeometry(PU1 - PU0 - 2 * EWT - 0.2, 11.0, 12.0);
    B.add('hall', g, M(PC, h(5.5), VP - 1.3 - 6.0), { uv: false });
  }
  const tris = B.build(mats, bldg);
  // lamps: posts at the forecourt, pendant lanterns in the porches; at most 4 point lights
  const posts = lights.filter((l) => l[3] === 'post').map(([u, y, v]) => M(u, y, v)), pend = lights.filter((l) => !l[3]).map(([u, y, v]) => M(u, y, v));
  let extra = 0;
  if (posts.length) {
    const lp = lampPost(3.6);
    const ip = instanced(lp.post, mats.iron, posts, 'mining_lamp_posts'); ip.castShadow = true; bldg.add(ip);
    bldg.add(instanced(lp.glass, mats.lamp, posts, 'mining_lamp_glass'));
    extra += (lp.post.attributes.position.count + lp.glass.attributes.position.count) / 3 * posts.length;
  }
  if (pend.length) { bldg.add(instanced(new THREE.SphereGeometry(0.25, 10, 8), mats.lamp, pend, 'mining_porch_lamps')); extra += 160 * pend.length; }
  if (NIGHT || DUSK) {
    for (const [u, y, v] of [lights[0], lights[2]]) { const pl = new THREE.PointLight(0xffd9a0, NIGHT ? 9 : 4, 12, 1.6); pl.position.set(u, y, v + 1.0); bldg.add(pl); }
    for (const m of posts) { const pl = new THREE.PointLight(0xffc477, NIGHT ? 8 : 3.5, 12, 1.6); pl.position.setFromMatrixPosition(m); pl.position.y += 3.6; bldg.add(pl); }
  }
  bldg.traverse((o) => { if (o.isMesh) { o.receiveShadow = true; o.castShadow = !/g_|hall|lamp/.test(o.name); } });
  root.updateMatrixWorld(true);
  info.tris = Math.round(tris + extra); info.windows = nWin; info.ms = Math.round(performance.now() - t0);
  console.log('[mining] triangles ~', info.tris, 'windows', nWin, 'PF', PF.toFixed(2), 'gF', gF.toFixed(2), 'build ms', info.ms);
  zbias(root, { doe_trim: 1, doe_key: 2, doe_inscr: 2, doe_roundel: 3, doe_garland: 3, doe_console: 3, doe_tileEdge: 1, doe_skyFrame: 2 });
  return root;
}
