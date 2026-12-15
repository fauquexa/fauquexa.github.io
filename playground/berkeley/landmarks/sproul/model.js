// Sproul Hall (UC Berkeley administration building, Arthur Brown Jr., 1941) - hand-built landmark, opus pass. See opus/NOTES.md.
// Masses (from the Google aerial, the views from the Campanile and ~30 photos of the plaza front, refs in opus/refs/INDEX.md):
// * the TALL BLOCK facing Sproul Plaza (west): 50.5 x 19.2 m, three storeys of tall steel windows, a full entablature, an attic
//   storey with small windows and a red tile hip roof with a flat deck (radio mast). In the middle of the west front the portico:
//   four giant Ionic columns on square pedestals between two broad antae, three bays (doors, French windows with iron
//   balconettes, upper windows), entablature and a low pediment roofed in grey lead;
// * two WINGS at the north and south ends reaching 10 m further west, one storey lower than the tall block: two tall storeys over a
//   basement that shows on the low side, cornice and blocking course, red tile hip roofs; two windows and an iron balcony on each
//   end, the side entrances (OSM) in the middle of the outer long faces;
// * a lower flat-roofed EAST SECTION along the service road behind the tall block, between the wings;
// * the FREE SPEECH MOVEMENT (Mario Savio) STEPS: porch, upper flight between cheek walls with lamps, a broad terrace with planters,
//   lower flight onto the plaza. Their heights follow the map's terrain (which rises from 34.6 to 36.6 m towards the porch).
// Local frame: the building follows the campus grid rotated 8.7 degrees; x = east (away from the plaza), z = south, y absolute.
// Origin at the front of the portico (OSM way 24025028). Porch / ground floor G = 36.70.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { Batcher, M, clean, planarPoly, lathe, lampPost, instanced } from '../doe/lib.js';
import { envGradient, envNight, rng } from '../doe/tex.js?v=2';
import { plaqueTex, ashlarTex, winTex, leadTex } from './tex.js?v=3';
import { splitTrees } from '../trees/model.js';
import { brickPaverTex } from '../grounds2/tex.js?v=2';
import { slabLift } from '../lib/slab.js?v=3';
import { zbias } from '../trees/zbias.js';

// ------------------------------------------------------------------ frame
const TH = 8.7 * Math.PI / 180, O = [-100.4, 275.0];
export const toWorld = (x, z) => [O[0] + x * Math.cos(TH) + z * Math.sin(TH), O[1] - x * Math.sin(TH) + z * Math.cos(TH)];

// OSM way 24025028 (the real outline, world metres)
export const footprint = [[-100.0, 275.2], [-98.9, 282.9], [-96.1, 282.5], [-95.5, 286.9], [-93.6, 300.0], [-92.5, 299.9], [-92.3, 302.4], [-101.9, 303.9], [-100.0, 316.9], [-81.6, 314.0], [-61.9, 310.7], [-64.6, 297.6], [-66.1, 297.9], [-66.4, 295.4], [-63.5, 294.8], [-71.6, 244.6], [-74.5, 245.0], [-74.9, 242.9], [-72.9, 242.5], [-75.1, 228.8], [-94.9, 231.8], [-95.2, 231.8], [-114.0, 234.7], [-111.6, 249.2], [-101.2, 247.5], [-99.0, 263.2], [-98.3, 267.6], [-100.9, 268.0]];
export const carveLayers = ['zone', 'props'];
export const carveAboveY = 34.4;
const quad = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => toWorld(x, z));
export const carveRegions = [
  { poly: quad(-26.0, -24.0, 0.5, 25.0), aboveY: 32.5, layers: ['site', 'props'] },       // old steps / paths in front of the porch (under the steps and apron)
  { poly: quad(-26.0, -30.0, 8.0, 31.0), aboveY: 28.0, layers: ['zone', 'props'] },       // the old block's terraces, stair sides (tall slabs down to 29.8 m), balustrades in the forecourt
  { poly: quad(-10.5, -45.5, 35.5, -25.0), aboveY: 34.6, layers: ['zone', 'props'] },      // the old block is a few metres off the OSM outline: clear a margin round each wing
  { poly: quad(-1.5, -29.0, 36.5, 30.0), aboveY: 34.6, layers: ['zone', 'props'] },
  { poly: quad(-9.0, 26.0, 35.5, 45.0), aboveY: 34.6, layers: ['zone', 'props'] },
];

// ------------------------------------------------------------------ dimensions (m); heights relative to the porch floor G
const G = 36.7, Z = (h) => G + h;
const ZC = 0.55;                                     // centre line of the west front (z)
// tall block
const HALF = 26.1;                                     // half-length of the tall block's west front (52.2 m, fitted on two photos)
const T = { x0: 3.2, x1: 22.4, z0: ZC - HALF, z1: ZC + HALF };
const R1 = [1.45, 4.6], R2 = [6.45, 9.4], R3 = [11.1, 13.15], FR = 5.6;   // window rows of the west front; FR = sill of the portico's French windows   // the three window rows of the west front
const CAP = 13.3, ARCH = 14.0, CB = Z(15.0);        // column capital top / architrave top / cornice base
const COR = 0.6, CT = CB + 1.4 * COR;                // cornice height 0.84 -> CT = G + 15.89
const AT = Z(18.05), EAVE = AT + 0.2;                 // attic top, roof eave
const SIDE_C = [11.45, 15.25, 19.1, 22.95];             // window columns either side of the portico (c = z - ZC)
const BAYS = [-4.5, 0, 4.5];                         // the three portico bays
const COLS = [-6.75, -2.25, 2.25, 6.75];             // Ionic columns
const ANTA = [7.95, 10.05];                          // antae |c| range
const PED_HALF = 8.1, PED_TOP = Z(18.9);          // pediment half-width (raking cornice ends) and the top of its apex
// wings (OSM) and the lower east section
const WN = { x0: -7.4, x1: 32.0, z0: -41.9, z1: -27.2, door: 11.8, out: 'N' };
const WS = { x0: -5.9, x1: 32.65, z0: 28.35, z1: 41.5, door: 12.7, out: 'S' };
const WR1 = [1.45, 4.6], WR2 = [6.7, 9.4], WRE = [6.95, 9.75];   // wing window rows (WRE: the French windows on the balconies)
const WCB = Z(10.55), WCOR = 0.57, WCT = WCB + 1.4 * WCOR, WPAR = Z(12.5);
const E = { x0: T.x1, x1: 33.0, z0: WN.z1, z1: WS.z0, top: Z(8.0), par: Z(8.45) };
// steps
const ST = { porch: -0.6, tread: 0.4, up: 8, upRise: 0.14, upHalf: 11.8,          // porch edge, upper flight 36.70 -> 35.58
  l1: Z(-1.12), l1X: -6.4, l1Half: 19.6, mid: 3, midRise: 0.16, midHalf: 16.0,                      // landing with the agave planters, middle flight -> 35.10
  l2: Z(-1.6), l2X: -12.0, lo: 5, loTread: 0.42, loHalf: 21.0 };                      // the terrace, lower flight down to the terrain (~34.35)
ST.footX = ST.l2X - ST.lo * ST.loTread;

const RY = { N: 0, S: Math.PI, W: Math.PI / 2, E: -Math.PI / 2 };
const frame = (side, ox, oz) => new THREE.Matrix4().makeRotationY(RY[side]).setPosition(ox, 0, oz);
const mul = (F, L) => new THREE.Matrix4().multiplyMatrices(F, L);

// ------------------------------------------------------------------ trees: hide the old trees that clip the building or stand on the steps
const inPoly = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const segDist = (p, x, z) => { let m = 1e9; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); m = Math.min(m, Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz)); } return m; };
const xB_ = ST.l1X - ST.mid * ST.tread;
const STEPS_POLYS = [quad(xB_, ZC - ST.l1Half, 0.4, ZC + ST.l1Half), quad(ST.footX, ZC - ST.loHalf, xB_, ZC + ST.loHalf)];
function clipping(treesRoot, margin = 0.6) {
  const PW = footprint, xs = PW.map((p) => p[0]), zs = PW.map((p) => p[1]);
  const box = [Math.min(...xs) - 22, Math.max(...xs) + 22, Math.min(...zs) - 22, Math.max(...zs) + 22];
  const { trees } = splitTrees(treesRoot, box), bad = [];
  for (const t of trees) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const { mesh, id } of t.parts) { const s = mesh.comps.get(id); x0 = Math.min(x0, s.mn[0]); x1 = Math.max(x1, s.mx[0]); z0 = Math.min(z0, s.mn[2]); z1 = Math.max(z1, s.mx[2]); }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, r = Math.max(x1 - x0, z1 - z0) / 2 * 0.92;
    if (!isFinite(r) || cx < box[0] || cx > box[1] || cz < box[2] || cz > box[3]) continue;
    if (inPoly(PW, cx, cz) || segDist(PW, cx, cz) < r + margin || inPoly(PW, t.x, t.z) || segDist(PW, t.x, t.z) < 1.2 || STEPS_POLYS.some((q) => inPoly(q, t.x, t.z))) bad.push(t);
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
  window.__sproulTrees = { before: first.length, after };
  console.log('[sproul] trees clipping before', first.length, 'after', after, JSON.stringify(first.map((t) => [Math.round(t.x * 10) / 10, Math.round(t.z * 10) / 10])));
  return first.length;
}

export async function build(THREE_, ctx) {
  const t0 = performance.now();
  const TM = ctx.time || 'day', NIGHT = TM === 'night', DUSK = TM === 'dusk';
  const root = new THREE.Group(); root.name = 'sproul_opus';
  const bldg = new THREE.Group(); bldg.position.set(O[0], 0, O[1]); bldg.rotation.y = TH; root.add(bldg);
  const B = new Batcher();
  const R = rng(1941);
  const groundAt = (x, z) => { const [wx, wz] = toWorld(x, z); return ctx.sampleGround(wx, wz); };
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const tp = (name) => ctx.texPair(name);
  const tile = tp('terracotta_tile'), conc = tp('light_concrete'), gravel = tp('flat_gravel_roof'), dark = tp('flat_dark_roof');
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const LIFT = NIGHT ? 0 : DUSK ? 0.12 : 0.24;
  const emis = { emissive: 0x4a4740, emissiveIntensity: LIFT };
  const ash = ashlarTex();
  const mats = {
    wall: std({ map: ash, color: 0xf4f3ef, roughness: 0.9, ...emis }),
    trim: std({ color: 0xe2e0da, roughness: 0.85, ...emis }),
    stone: std({ map: ash, color: 0xfbfaf6, roughness: 0.84, ...emis }),
    step: std({ map: conc.albedo, normalMap: conc.normal, color: 0xe4e2dc, roughness: 0.9, ...emis }),
    tile: std({ map: tile.albedo, normalMap: tile.normal, color: 0xf0b49a, roughness: 0.82 }),
    lead: std({ map: leadTex(), color: 0xe8e8e4, roughness: 0.7, metalness: 0.1, ...emis }),
    deck: std({ map: gravel.albedo, color: 0xc4c0b8, roughness: 0.95 }),
    flat: std({ map: dark.albedo, color: 0xb9b8b4, roughness: 0.95 }),
    iron: std({ color: 0x2a2d2e, metalness: 0.6, roughness: 0.5, envMap: env, envMapIntensity: 0.4 }),
    mech: std({ color: 0x9a9c9a, metalness: 0.3, roughness: 0.6, envMap: env, envMapIntensity: 0.3 }),
    hedge: std({ color: 0x34522c, roughness: 1 }),
    soil: std({ color: 0x4a3a2c, roughness: 1 }),
    brick: std({ map: brickPaverTex(), color: 0xf2cdbd, roughness: 0.9, ...emis }),
  };
  mats.brickW = std({ map: brickPaverTex(), color: 0xf2cdbd, roughness: 0.9, ...emis, polygonOffset: true, polygonOffsetUnits: -2 });
  for (const [k, t] of Object.entries({ wall: 1 / 4, stone: 1 / 4, step: 1 / 3, brick: 1 / 1.6, tile: 1 / 3.4, deck: 1 / 6, flat: 1 / 6, lead: 1 / 2 }))
    for (const map of ['map', 'normalMap']) if (mats[k][map]) mats[k][map].repeat.set(t, t);
  const carved = mats.stone.clone(); carved.side = THREE.DoubleSide;
  const mPlaque = std({ map: plaqueTex(), roughness: 0.8, ...emis });
  const mLampGlass = std({ color: 0xf2e6c0, emissive: 0xffcf7a, emissiveIntensity: NIGHT ? 3.2 : DUSK ? 1.6 : 0.12, roughness: 0.3 });
  const mLampIron = std({ color: 0x3e4a44, metalness: 0.45, roughness: 0.5, envMap: env, envMapIntensity: 0.4 });
  const mFlood = std({ color: 0x8d8f8c, metalness: 0.4, roughness: 0.5, emissive: 0xfff2d0, emissiveIntensity: 0 });
  // glass kinds: steel windows (panes drawn on the texture), lit offices at dusk / night through the emissive map
  const EI = NIGHT ? 1.25 : DUSK ? 0.85 : 0;
  const GK = {
    g1: { cols: 3, rows: 5, transom: 0.2 }, g2: { cols: 3, rows: 4, transom: 0 }, g3: { cols: 3, rows: 3 }, ga: { cols: 3, rows: 1 },
    gw: { cols: 2, rows: 5, transom: 0.2 }, ge: { cols: 2, rows: 4 }, gb: { cols: 2, rows: 1 }, gd: { door: true },
  };
  const gmat = {};
  for (const [k, o] of Object.entries(GK)) {
    gmat[k] = std({ map: winTex({ ...o, seed: k.charCodeAt(1) }), color: 0xffffff, metalness: 0.25, roughness: 0.2, envMap: env, envMapIntensity: 0.55, emissive: EI ? 0xffffff : 0x000000, emissiveMap: EI ? winTex({ ...o, lit: true, seed: k.charCodeAt(1) }) : null, emissiveIntensity: EI * (k === 'gb' ? 0.6 : 1) });
    mats[k] = gmat[k];
  }

  const fbox = (key, F, s0, s1, y0, y1, t0, t1) => B.add(key, new THREE.BoxGeometry(Math.abs(s1 - s0), Math.abs(y1 - y0), Math.abs(t1 - t0)), mul(F, M((s0 + s1) / 2, (y0 + y1) / 2, (t0 + t1) / 2)), { uvScale: 1 });
  const upPoly = (pts, ud, vd, sc = 1) => {
    const n = new THREE.Vector3().subVectors(pts[1], pts[0]).cross(new THREE.Vector3().subVectors(pts[2], pts[0]));
    return planarPoly(n.y >= 0 ? pts : [...pts].reverse(), ud, vd, sc);
  };
  // wall slab with rectangular openings (horizontal strips between the y-breaks)
  function wallOpen(key, F, s0, s1, y0, y1, t0, t1, holes) {
    const ys = [...new Set([y0, y1, ...holes.flatMap((h) => [h[2], h[3]])])].filter((y) => y >= y0 - 1e-6 && y <= y1 + 1e-6).sort((a, b) => a - b);
    for (let i = 0; i < ys.length - 1; i++) {
      const ya = ys[i], yb = ys[i + 1], ym = (ya + yb) / 2;
      if (yb - ya < 1e-4) continue;
      const cut = holes.filter((h) => h[2] < ym && h[3] > ym).sort((a, b) => a[0] - b[0]);
      let s = s0;
      for (const h of cut) { if (h[0] > s + 1e-3) fbox(key, F, s, h[0], ya, yb, t0, t1); s = Math.max(s, h[1]); }
      if (s1 > s + 1e-3) fbox(key, F, s, s1, ya, yb, t0, t1);
    }
  }
  // a glass pane (one quad, UV on one of the four texture variants), seen from outside (-t)
  let litN = 0, winN = 0;
  function glass(kind, F, s, y0, w, h, t) {
    const g = new THREE.PlaneGeometry(w, h); g.rotateY(Math.PI);
    const v = NIGHT || DUSK ? (R() < (NIGHT ? 0.62 : 0.78) ? (R() * 3) | 0 : 3) : (R() * 4) | 0;
    if (v < 3) litN++; winN++;
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, (v + 0.01 + 0.98 * uv.getX(i)) / 4);
    g.translate(s, y0 + h / 2, t);
    B.add(kind, g, F, { uv: false });
  }
  // one opening: hole in the slab + recessed glass + a stone sill
  const T_GLASS = 0.28, SLAB = 0.5;
  function opening(holes, F, kind, s, y0, y1, w, { sill = true } = {}) {
    holes.push([s - w / 2, s + w / 2, y0, y1]);
    glass(kind, F, s, y0, w, y1 - y0, T_GLASS);
    if (sill) fbox('trim', F, s - w / 2 - 0.1, s + w / 2 + 0.1, y0 - 0.14, y0, -0.1, 0.05);
  }
  // lowest ground along a facade line (local frame)
  function footOf(F, L) {
    let m = 1e9;
    for (let k = 0; k <= 12; k++) { const p = V3((L * k) / 12, 0, -0.3).applyMatrix4(F); m = Math.min(m, groundAt(p.x, p.z)); }
    return m - 0.6;
  }

  // ---------------------------------------------------------------- cornice profile (extruded along s)
  const corniceShape = (() => {
    const p = [[0, 0], [0.07, 0], [0.07, 0.08], [0.17, 0.12], [0.17, 0.32], [0.25, 0.36], [0.25, 0.68], [0.95, 0.68], [0.95, 1.0], [1.0, 1.03], [1.0, 1.08], [1.05, 1.1], [1.12, 1.22], [1.16, 1.32], [1.16, 1.4], [-1.2, 1.4], [-1.2, 0]];
    const s = new THREE.Shape(); s.moveTo(p[0][0], p[0][1]); for (const q of p.slice(1)) s.lineTo(q[0], q[1]); s.closePath(); return s;
  })();
  const CORNICE_GEO = new THREE.ExtrudeGeometry(corniceShape, { depth: 1, bevelEnabled: false });
  const PROF = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0));
  function cornice(F, s0, s1, y, tf, { slope = 0, k = COR } = {}) {
    const g = CORNICE_GEO.clone().applyMatrix4(new THREE.Matrix4().makeScale(k, k, s1 - s0)).applyMatrix4(PROF);
    const Lm = new THREE.Matrix4().makeTranslation(s0, y, tf);
    if (slope) Lm.multiply(new THREE.Matrix4().makeRotationZ(slope));
    B.add('trim', g, mul(F, Lm), { uvScale: 1 / 1.5 });
  }
  // iron balcony on a stone slab with consoles (face frame F, from s0 to s1, floor at y)
  const balcRails = [];
  function balcony(F, s0, s1, y, depth = 1.0) {
    fbox('stone', F, s0, s1, y - 0.25, y, -depth, 0.05);
    fbox('trim', F, s0 - 0.05, s1 + 0.05, y - 0.05, y + 0.05, -depth - 0.05, -depth + 0.08);
    for (let s = s0 + 0.4; s < s1 - 0.3; s += 1.0) fbox('stone', F, s - 0.1, s + 0.1, y - 0.6, y - 0.25, -depth * 0.85, 0);   // consoles
    fbox('iron', F, s0, s1, y + 0.95, y + 1.02, -depth + 0.02, -depth + 0.08);
    fbox('iron', F, s0, s1, y + 0.1, y + 0.15, -depth + 0.02, -depth + 0.07);
    for (const [a, b] of [[s0, s0 + 0.05], [s1 - 0.05, s1]]) { fbox('iron', F, a, b, y, y + 1.02, -depth + 0.02, -depth + 0.08); fbox('iron', F, a, b, y + 0.95, y + 1.02, -depth, 0.02); }
    const n = Math.max(2, Math.round((s1 - s0) / 0.16));
    for (let i = 1; i < n; i++) balcRails.push(mul(F, M(s0 + ((s1 - s0) * i) / n, y + 0.15, -depth + 0.05)));
  }

  // ================================================================ TALL BLOCK
  const cOfS = (s) => HALF - s;                       // west front: s runs north from the south end, c = z - ZC
  const sOfC = (c) => HALF - c;
  {
    // ---- west front
    const F = frame('W', T.x0, T.z1), L = T.z1 - T.z0, foot = footOf(F, L), holes = [];
    for (const sg of [-1, 1]) for (const c of SIDE_C) {
      const s = sOfC(sg * c);
      opening(holes, F, 'g1', s, Z(R1[0]), Z(R1[1]), 1.85);
      opening(holes, F, 'g2', s, Z(R2[0]), Z(R2[1]), 1.85);
      opening(holes, F, 'g3', s, Z(R3[0]), Z(R3[1]), 1.85);
    }
    BAYS.forEach((c, i) => {
      const s = sOfC(c);
      holes.push([s - 1.0, s + 1.0, Z(0), Z(4.5)]); glass('gd', F, s, Z(0), 2.0, 4.5, T_GLASS + 0.1);
      fbox('trim', F, s - 1.0, s + 1.0, Z(0), Z(0.03), 0, T_GLASS + 0.1);
      // door architrave and lintel
      for (const sg of [-1, 1]) fbox('stone', F, s + sg * 1.15 - 0.15, s + sg * 1.15 + 0.15, Z(0), Z(4.8), -0.1, 0.02);
      fbox('stone', F, s - 1.3, s + 1.3, Z(4.5), Z(4.8), -0.12, 0.02);
      fbox('trim', F, s - 1.4, s + 1.4, Z(4.8), Z(4.95), -0.2, 0.02);
      opening(holes, F, 'g2', s, Z(FR), Z(R2[1]), 1.9, { sill: false });
      opening(holes, F, 'g3', s, Z(R3[0]), Z(R3[1]), 1.9);
      // iron balconette under the French window
      fbox('stone', F, s - 1.3, s + 1.3, Z(FR) - 0.25, Z(FR), -0.5, 0.05);
      for (let k = -2; k <= 2; k++) fbox('stone', F, s + k * 0.55 - 0.07, s + k * 0.55 + 0.07, Z(FR) - 0.55, Z(FR) - 0.25, -0.36, 0);
      fbox('iron', F, s - 1.25, s + 1.25, Z(FR) + 0.95, Z(FR) + 1.0, -0.47, -0.42);
      fbox('iron', F, s - 1.25, s + 1.25, Z(FR) + 0.05, Z(FR) + 0.1, -0.47, -0.42);
      for (let k = 0; k <= 16; k++) balcRails.push(mul(F, M(s - 1.25 + (2.5 * k) / 16, Z(FR) - 0.05, -0.45)));
      if (i === 1) { const pl = new THREE.PlaneGeometry(1.6, 0.26); pl.rotateY(Math.PI); pl.translate(s, Z(4.63), -0.135); B.add('plaque', pl, F, { uv: false }); }
    });
    wallOpen('wall', F, 0, L, foot, CB, 0, SLAB, holes);
    // plinth and water table, corner pilasters, the entablature band (architrave + frieze) and the main cornice
    fbox('stone', F, -0.1, L + 0.1, foot, Z(0.9), -0.1, 0.1);
    fbox('trim', F, -0.14, L + 0.14, Z(0.9), Z(1.05), -0.16, 0.1);
    for (const [a, b] of [[0, 1.3], [L - 1.3, L]]) fbox('stone', F, a - (a === 0 ? 0.12 : 0), b + (b === L ? 0.12 : 0), Z(1.05), Z(CAP), -0.12, 0.05);
    fbox('stone', F, -0.12, L + 0.12, Z(CAP), Z(ARCH), -0.14, 0.05);
    fbox('trim', F, -0.12, L + 0.12, Z(CAP + 0.32), Z(CAP + 0.36), -0.17, 0.05);
    fbox('trim', F, -0.12, L + 0.12, Z(CAP + 0.66), Z(CAP + 0.7), -0.17, 0.05);
    fbox('stone', F, -0.12, L + 0.12, Z(ARCH), CB, -0.1, 0.05);
    // the portico's antae (broad flat piers either side of the columns)
    for (const sg of [-1, 1]) {
      const a = sOfC(sg * ANTA[0]), b = sOfC(sg * ANTA[1]), s0 = Math.min(a, b), s1 = Math.max(a, b);
      fbox('stone', F, s0, s1, Z(0), Z(CAP - 0.55), -0.75, 0.02);
      fbox('trim', F, s0 - 0.08, s1 + 0.08, Z(CAP - 0.55), Z(CAP), -0.85, 0.02);            // anta capital
      fbox('trim', F, s0 - 0.06, s1 + 0.06, Z(0), Z(0.45), -0.82, 0.02);                    // base
    }
    cornice(F, -0.75, L + 0.75, CB, 0);
    // floodlights on the cornice (they light the plaza at night)
    for (const c of [-12.6, 12.6]) B.add('flood', new THREE.BoxGeometry(0.45, 0.4, 0.5), mul(F, M(sOfC(c), CT + 0.2, 0.2)), { uv: false });

    // ---- east face (above the lower east section): one row of offices, the top row, the attic
    const FE = frame('E', T.x1, T.z0), hE = [];
    for (let s = 2.2; s < L - 1; s += 3.5) {
      opening(hE, FE, 'ge', s, Z(9.0), Z(10.5), 1.5);
      opening(hE, FE, 'g3', s, Z(R3[0]), Z(R3[1]), 1.5);
    }
    wallOpen('wall', FE, 0, L, E.top - 0.6, CB, 0, SLAB, hE);
    fbox('stone', FE, -0.12, L + 0.12, Z(CAP), Z(ARCH), -0.14, 0.05);
    fbox('stone', FE, -0.12, L + 0.12, Z(ARCH), CB, -0.1, 0.05);
    cornice(FE, -0.75, L + 0.75, CB, 0);
    // ---- north and south ends (above the wing roofs)
    for (const [side, ox, oz] of [['N', T.x0, T.z0], ['S', T.x1, T.z1]]) {
      const FN = frame(side, ox, oz), Ln = T.x1 - T.x0;
      wallOpen('wall', FN, 0, Ln, WCB, CB, 0, SLAB, []);
      fbox('stone', FN, -0.12, Ln + 0.12, Z(CAP), Z(ARCH), -0.14, 0.05);
      fbox('stone', FN, -0.12, Ln + 0.12, Z(ARCH), CB, -0.1, 0.05);
      cornice(FN, -0.75, Ln + 0.75, CB, 0);
    }
    // core
    B.box('wall', T.x0 + SLAB, foot, T.z0 + SLAB, T.x1 - SLAB, CB + 0.05, T.z1 - SLAB);

    // ---- attic storey (set back 0.25 m) with small windows, its cap, then the hip roof with a flat deck
    const ax0 = T.x0 + 0.25, ax1 = T.x1 - 0.25, az0 = T.z0 + 0.25, az1 = T.z1 - 0.25;
    const attic = (F2, Lf, cs) => { const h = []; for (const s of cs) opening(h, F2, 'ga', s, Z(16.65), Z(17.2), 1.6, { sill: false }); wallOpen('wall', F2, 0, Lf, CT - 0.05, AT, 0, 0.4, h); };
    const aw = []; for (const sg of [-1, 1]) for (const c of SIDE_C.slice(0, 3)) aw.push(sOfC(sg * c) - 0.25);
    attic(frame('W', ax0, az1), az1 - az0, aw);
    const ae = []; for (let s = 2.0; s < az1 - az0 - 1; s += 3.5) ae.push(s);
    attic(frame('E', ax1, az0), az1 - az0, ae);
    attic(frame('N', ax0, az0), ax1 - ax0, [4.6, 9.45, 14.3]);
    attic(frame('S', ax1, az1), ax1 - ax0, [4.6, 9.45, 14.3]);
    B.box('wall', ax0 + 0.4, CT - 0.1, az0 + 0.4, ax1 - 0.4, AT, az1 - 0.4);
    B.box('trim', ax0 - 0.3, AT, az0 - 0.3, ax1 + 0.3, EAVE, az1 + 0.3);
    B.box('trim', ax0 - 0.36, AT + 0.18, az0 - 0.36, ax1 + 0.36, EAVE, az1 + 0.36);
  }

  // ================================================================ PORTICO: pedestals, four Ionic columns, entablature, pediment
  const ioCols = [];
  {
    const F = frame('W', T.x0, T.z1);                   // s = sOfC(c), t inward (+x)
    const tFront = -(T.x0 - 0.85);                     // entablature front plane (x = 0.85) in t
    const sA = sOfC(PED_HALF), sB = sOfC(-PED_HALF);    // s range of the projecting entablature
    for (const c of COLS) {
      const s = sOfC(c), tc = -(T.x0 - 1.6);
      B.add('stone', new THREE.BoxGeometry(1.9, 1.2, 1.9), mul(F, M(s, Z(0.6), tc)), { uvScale: 1 });
      B.add('trim', new THREE.BoxGeometry(2.02, 0.16, 2.02), mul(F, M(s, Z(1.28), tc)), { uvScale: 1 });
      B.add('trim', new THREE.BoxGeometry(2.0, 0.16, 2.0), mul(F, M(s, Z(0.08), tc)), { uvScale: 1 });
      ioCols.push(mul(F, M(s, Z(1.36), tc)));
    }
    // entablature: architrave (three fasciae), frieze, cornice; returns back to the wall at both ends
    fbox('stone', F, sA, sB, Z(CAP), Z(CAP + 0.34), tFront + 0.08, 0.02);
    fbox('stone', F, sA, sB, Z(CAP + 0.34), Z(CAP + 0.68), tFront + 0.04, 0.02);
    fbox('stone', F, sA, sB, Z(CAP + 0.68), Z(ARCH), tFront, 0.02);
    fbox('stone', F, sA - 0.05, sB + 0.05, Z(ARCH), CB, tFront - 0.02, 0.02);
    cornice(F, sA - 0.75, sB + 0.75, CB, tFront - 0.02);
    for (const [side, s] of [['S', sA], ['N', sB]]) {       // cornice returns along x at both ends
      const Fr = side === 'N' ? frame('N', 0.85 - 0.02, ZC - PED_HALF) : frame('S', T.x0, ZC + PED_HALF);
      cornice(Fr, -0.75, T.x0 - 0.83, CB, 0);
      void s;
    }
    // pediment: tympanum, raking cornices, lead-covered roof running back into the hip roof
    const PED = Math.atan2(PED_TOP - CT + 0.37 - 1.4 * COR, PED_HALF), sc = sOfC(0);
    const tri = new THREE.Shape(), hw = PED_HALF - 0.5;
    tri.moveTo(sc - hw, CT); tri.lineTo(sc + hw, CT); tri.lineTo(sc, CT + hw * Math.tan(PED)); tri.closePath();
    B.add('stone', new THREE.ExtrudeGeometry(tri, { depth: T.x0 + 0.3 - 1.05, bevelEnabled: false }).translate(0, 0, tFront + 0.2), F, { uvScale: 1 });
    const yR = CT - 0.32, rl = PED_HALF / Math.cos(PED) + 0.1;
    cornice(F, sc - PED_HALF - 0.1 * Math.cos(PED), sc - PED_HALF - 0.1 * Math.cos(PED) + rl, yR - 0.05, tFront - 0.02, { slope: PED });
    cornice(F, sc, sc + rl, yR - 0.05 + PED_HALF * Math.tan(PED), tFront - 0.02, { slope: -PED });
    const ye = CT + 1.4 * COR - 0.38, yA = ye + (PED_HALF + 0.75) * Math.tan(PED);
    const tBack = 1.9;                                  // the roof runs back to x = T.x0 + 1.9 (into the hip roof)
    for (const sg of [-1, 1]) {
      const sE = sc + sg * (PED_HALF + 0.8);
      B.add('lead', upPoly([V3(sE, ye, tFront - 0.75), V3(sE, ye, tBack), V3(sc, yA, tBack), V3(sc, yA, tFront - 0.75)].map((p) => p.applyMatrix4(F)), V3(0, 0, 1), V3(0, 1, 0), 1), null, { uv: false });
    }
    B.add('lead', new THREE.BoxGeometry(0.3, 0.16, tBack - tFront + 0.75), mul(F, M(sc, yA + 0.02, (tBack + tFront - 0.75) / 2)), { uv: false });
  }

  // ================================================================ WINGS (two tall storeys over a basement, lower than the tall block)
  function wingFace(F, L, wins, { balc = null, door = null, foot, ww = 1.9 }) {
    const holes = [];
    for (const s of wins) {
      if (door !== null && Math.abs(s - door) < 1e-6) continue;
      const onB = balc && s > balc[0] && s < balc[1], w = onB ? 1.4 : ww;
      opening(holes, F, 'gw', s, Z(WR1[0]), Z(WR1[1]), w);
      if (onB) opening(holes, F, 'gw', s, Z(WRE[0]), Z(WRE[1]), w, { sill: false });
      else opening(holes, F, 'gw', s, Z(WR2[0]), Z(WR2[1]), w);
    }
    // basement windows where the ground falls away
    for (const s of wins) {
      const p = V3(s, 0, -0.4).applyMatrix4(F), gy = groundAt(p.x, p.z);
      if (gy < G - 1.35 && (door === null || Math.abs(s - door) > 2)) opening(holes, F, 'gb', s, gy + 0.3, Math.min(gy + 1.1, Z(0.8)), 1.3, { sill: false });
    }
    if (door !== null) {
      const p = V3(door, 0, -1.6).applyMatrix4(F), gy = groundAt(p.x, p.z), d0 = Math.min(Z(0), gy + 0.5);
      holes.push([door - 1.1, door + 1.1, d0, d0 + 3.6]); glass('gd', F, door, d0, 2.2, 3.6, T_GLASS + 0.1);
      fbox('trim', F, door - 1.1, door + 1.1, d0, d0 + 0.03, 0, T_GLASS + 0.1);
      for (const sg of [-1, 1]) fbox('stone', F, door + sg * 1.35 - 0.22, door + sg * 1.35 + 0.22, d0, d0 + 4.1, -0.25, 0.02);
      fbox('stone', F, door - 1.7, door + 1.7, d0 + 3.6, d0 + 4.1, -0.3, 0.02);
      fbox('trim', F, door - 1.85, door + 1.85, d0 + 4.1, d0 + 4.3, -0.45, 0.02);
      // stoop and steps down to the walk
      const n = Math.max(1, Math.round((d0 - gy) / 0.16)), r = (d0 - gy) / n;
      fbox('step', F, door - 1.9, door + 1.9, gy - 0.5, d0, -1.4, 0.05);
      for (let k = 1; k <= n; k++) fbox('step', F, door - 1.9, door + 1.9, gy - 0.5, d0 - k * r, -1.4 - k * 0.36, -1.4 - (k - 1) * 0.36);
    }
    wallOpen('wall', F, 0, L, foot, WCB, 0, SLAB, holes);
    fbox('stone', F, -0.1, L + 0.1, foot, Z(0.9), -0.1, 0.1);
    fbox('trim', F, -0.14, L + 0.14, Z(0.9), Z(1.05), -0.16, 0.1);
    fbox('trim', F, -0.06, L + 0.06, WCB - 0.45, WCB - 0.4, -0.08, 0.05);
    cornice(F, -0.7, L + 0.7, WCB, 0, { k: WCOR });
    fbox('stone', F, -0.6, L + 0.6, WCT - 0.02, WPAR, -0.6, 0.4);                              // blocking course
    fbox('trim', F, -0.64, L + 0.64, WPAR - 0.08, WPAR, -0.64, 0.4);
    if (balc) balcony(F, balc[0], balc[1], Z(WRE[0]), 1.0);
  }
  function wing(W) {
    const Lz = W.z1 - W.z0, Lx = W.x1 - W.x0, out = W.out;
    const ends = (L) => [L / 2 - 2.3, L / 2 + 2.3];
    // west end
    let F = frame('W', W.x0, W.z1); wingFace(F, Lz, ends(Lz), { balc: [Lz / 2 - 3.9, Lz / 2 + 3.9], foot: footOf(F, Lz) });
    // east end
    F = frame('E', W.x1, W.z0); wingFace(F, Lz, ends(Lz), { balc: [Lz / 2 - 3.9, Lz / 2 + 3.9], foot: footOf(F, Lz) });
    // outer long face with the side entrance in the middle
    const dx = W.door - W.x0, pat = [-11.0, -6.6, -2.6, 0, 2.6, 6.6, 11.0, 15.4].map((d) => dx + d).filter((s) => s > 1.6 && s < Lx - 1.6);
    const sOut = (s) => (out === 'N' ? s : Lx - s);
    F = out === 'N' ? frame('N', W.x0, W.z0) : frame('S', W.x1, W.z1);
    wingFace(F, Lx, pat.map(sOut).sort((a, b) => a - b), { balc: [sOut(dx) - 3.4, sOut(dx) + 3.4].sort((a, b) => a - b), door: sOut(dx), foot: footOf(F, Lx) });
    // inner face towards the forecourt (from the west end to the front of the tall block): two windows
    const Li = T.x0 - W.x0, inn = [0.33, 0.68].map((k) => k * Li);
    F = out === 'N' ? frame('S', T.x0, W.z1) : frame('N', W.x0, W.z0);
    wingFace(F, Li, out === 'N' ? inn.map((s) => Li - s) : inn, { foot: footOf(F, Li) });
    // inner face east of the east section (seen above its roof): plain
    F = out === 'N' ? frame('S', W.x1, W.z1) : frame('N', E.x0, W.z0);
    wallOpen('wall', F, 0, W.x1 - E.x0, E.par - 0.3, WCB, 0, SLAB, []);
    cornice(F, -0.7, W.x1 - E.x0 + 0.7, WCB, 0, { k: WCOR });
    fbox('stone', F, -0.6, W.x1 - E.x0 + 0.6, WCT - 0.02, WPAR, -0.6, 0.4);
    // core
    const foot = Math.min(groundAt(W.x0, (W.z0 + W.z1) / 2), groundAt(W.x1, (W.z0 + W.z1) / 2)) - 0.6;
    B.box('wall', W.x0 + SLAB, foot, W.z0 + SLAB, W.x1 - SLAB, WPAR - 0.05, W.z1 - SLAB);
    // hip roof (ridge along x) inside the blocking course
    hip(W.x0 + 0.35, W.x1 - 0.35, W.z0 + 0.35, W.z1 - 0.35, WPAR - 0.12, 27 * Math.PI / 180);
  }
  // link between each wing and the tall block (front ~1.6 m wide, one narrow window column), at wing height
  function link(z0, z1, side) {
    const F = frame('W', T.x0, z1), L = z1 - z0, foot = footOf(F, L);
    wingFace(F, L, [L / 2], { foot, ww: 0.95 });
    B.box('wall', T.x0 + SLAB, foot, z0, T.x1, WPAR - 0.05, z1);
    B.box('flat', T.x0 + 0.4, WPAR - 0.1, z0, T.x1, WPAR - 0.02, z1);
    void side;
  }

  // ---------------------------------------------------------------- hip roof helper (optionally with a flat deck)
  function hip(x0, x1, z0, z1, yE, pitch, { deckInset = 0 } = {}) {
    const hh = (z1 - z0) / 2, wh = (x1 - x0) / 2, run = deckInset > 0 ? deckInset : Math.min(hh, wh), tn = Math.tan(pitch), yR = yE + run * tn;
    const xm0 = x0 + run, xm1 = x1 - run, zm0 = z0 + run, zm1 = z1 - run;
    const P = [
      [[V3(x0, yE, z1), V3(x1, yE, z1), V3(xm1, yR, zm1), V3(xm0, yR, zm1)], V3(1, 0, 0)],
      [[V3(x1, yE, z0), V3(x0, yE, z0), V3(xm0, yR, zm0), V3(xm1, yR, zm0)], V3(1, 0, 0)],
      [[V3(x0, yE, z0), V3(x0, yE, z1), V3(xm0, yR, zm1), V3(xm0, yR, zm0)], V3(0, 0, 1)],
      [[V3(x1, yE, z1), V3(x1, yE, z0), V3(xm1, yR, zm0), V3(xm1, yR, zm1)], V3(0, 0, 1)],
    ];
    for (const [q, ud] of P) {
      const pts = q.filter((p, i) => p.distanceTo(q[(i + q.length - 1) % q.length]) > 1e-4);
      const n = new THREE.Vector3().subVectors(pts[1], pts[0]).cross(new THREE.Vector3().subVectors(pts[2], pts[0])).normalize();
      const vd = new THREE.Vector3().crossVectors(n, ud).normalize();
      B.add('tile', upPoly(pts, ud, vd, 1), null, { uv: false });
    }
    // hip and ridge caps
    const capAlong = (a, b) => { const d = new THREE.Vector3().subVectors(b, a), l = d.length(); if (l < 0.1) return; const g = new THREE.BoxGeometry(0.22, 0.12, l); const m = new THREE.Matrix4().lookAt(a, b, V3(0, 1, 0)); m.setPosition(a.clone().add(b).multiplyScalar(0.5).add(V3(0, 0.04, 0))); B.add('tile', g, m, { uv: false }); };
    capAlong(V3(x0, yE, z0), V3(xm0, yR, zm0)); capAlong(V3(x1, yE, z0), V3(xm1, yR, zm0)); capAlong(V3(x0, yE, z1), V3(xm0, yR, zm1)); capAlong(V3(x1, yE, z1), V3(xm1, yR, zm1));
    if (!deckInset) { if (xm1 - xm0 > 0.1) capAlong(V3(xm0, yR, zm0), V3(xm1, yR, zm0)); else if (zm1 - zm0 > 0.1) capAlong(V3(xm0, yR, zm0), V3(xm0, yR, zm1)); }
    return { yR, xm0, xm1, zm0, zm1 };
  }

  wing(WN); wing(WS);
  link(WN.z1, T.z0, 'N'); link(T.z1, WS.z0, 'S');

  // ================================================================ TALL BLOCK ROOF: hip with a flat deck, skylights, radio mast
  const deck = hip(T.x0 - 0.05, T.x1 + 0.05, T.z0 - 0.05, T.z1 + 0.05, EAVE, 25 * Math.PI / 180, { deckInset: 8.1 });
  B.box('deck', deck.xm0 - 0.05, deck.yR - 0.25, deck.zm0 - 0.05, deck.xm1 + 0.05, deck.yR + 0.02, deck.zm1 + 0.05);
  for (const z of [-12, -4, 6, 14]) B.box('mech', deck.xm0 + 0.6, deck.yR, z - 1.2, deck.xm1 - 0.6, deck.yR + 0.55, z + 1.2);   // skylights / hatches
  {
    const mx = (deck.xm0 + deck.xm1) / 2, mz = ZC + 6.4, y0 = deck.yR;
    const leg = (dx, dz) => B.add('iron', new THREE.CylinderGeometry(0.035, 0.05, 6.4, 5), M(mx + dx, y0 + 3.2, mz + dz), { uv: false });
    for (const [dx, dz] of [[-0.4, -0.4], [0.4, -0.4], [0.4, 0.4], [-0.4, 0.4]]) leg(dx, dz);
    for (let k = 0; k < 5; k++) { const y = y0 + 0.6 + k * 1.2; B.add('iron', new THREE.BoxGeometry(0.85, 0.035, 0.035), M(mx, y, mz - 0.4), { uv: false }); B.add('iron', new THREE.BoxGeometry(0.85, 0.035, 0.035), M(mx, y, mz + 0.4), { uv: false }); B.add('iron', new THREE.BoxGeometry(0.035, 0.035, 0.85), M(mx - 0.4, y, mz), { uv: false }); B.add('iron', new THREE.BoxGeometry(0.035, 0.035, 0.85), M(mx + 0.4, y, mz), { uv: false }); }
    for (const [y, w] of [[y0 + 6.2, 2.4], [y0 + 5.4, 1.8], [y0 + 4.5, 2.6], [y0 + 3.4, 1.6]]) { B.add('iron', new THREE.BoxGeometry(w, 0.04, 0.04), M(mx, y, mz), { uv: false }); B.add('iron', new THREE.BoxGeometry(0.04, 0.04, w), M(mx, y, mz), { uv: false }); }
    B.add('iron', new THREE.CylinderGeometry(0.025, 0.025, 3.0, 4), M(mx, y0 + 7.9, mz), { uv: false });
    for (const [x, z, h] of [[mx - 0.6, ZC - 8, 3.2], [mx + 0.5, ZC - 3, 2.4], [mx, ZC + 15, 2.0]]) B.add('iron', new THREE.CylinderGeometry(0.03, 0.04, h, 4), M(x, y0 + h / 2, z), { uv: false });
  }

  // ================================================================ EAST SECTION (lower, flat roof) along the service road
  {
    const F = frame('E', E.x1, E.z0), L = E.z1 - E.z0, foot = footOf(F, L), h = [];
    for (let s = 2.3; s < L - 1.5; s += 3.6) { opening(h, F, 'ge', s, Z(1.1), Z(3.9), 1.5); opening(h, F, 'ge', s, Z(4.7), Z(7.2), 1.5); }
    wallOpen('wall', F, 0, L, foot, E.par, 0, SLAB, h);
    fbox('stone', F, -0.1, L + 0.1, foot, Z(0.6), -0.1, 0.1);
    fbox('trim', F, -0.12, L + 0.12, E.top - 0.45, E.top - 0.05, -0.2, 0.1);
    fbox('trim', F, -0.1, L + 0.1, E.par - 0.08, E.par + 0.04, -0.12, 0.3);
    B.box('wall', E.x0, foot, E.z0, E.x1 - SLAB, E.top, E.z1);
    B.box('flat', E.x0, E.top - 0.05, E.z0, E.x1 - 0.3, E.top + 0.02, E.z1);
    for (const z of [-14, -2, 9, 19]) B.box('mech', E.x0 + 3 + (z % 3), E.top, z, E.x0 + 5.2 + (z % 3), E.top + 1.1, z + 1.6);
  }

  // ================================================================ THE STEPS (Free Speech Movement steps): porch, upper flight, landing, middle
  // flight, the brick terrace, lower flight onto the plaza. The real ones drop ~3.1 m (10 + 3 + 4 risers); the map's terrain rises
  // as a ramp to 36.5 m at the porch, so the treads are fitted above it: 8 + 3 + 8 risers, the foot where the OSM steps begin.
  const lampMats = [], agMats = [], bushMats = [];
  {
    const zr = (h) => [ZC - h, ZC + h];
    const [zU0, zU1] = zr(ST.upHalf), [zM0, zM1] = zr(ST.midHalf), [zL0, zL1] = zr(ST.loHalf), [z10, z11] = zr(ST.l1Half);
    const loRise = Math.min(0.19, Math.max(0.12, (ST.l2 - groundAt(ST.footX, ZC)) / ST.lo));
    const base = Math.min(groundAt(ST.footX, ZC), groundAt(ST.footX, zL0), groundAt(ST.footX, zL1), groundAt(-8, zL0), groundAt(-8, zL1)) - 0.6;
    const flight = (x, y, n, rise, tread, z0, z1, key = 'step') => { for (let k = 1; k <= n; k++) { B.box(key, x - tread, base, z0, x, y - k * rise, z1); x -= tread; } return x; };
    B.box('step', ST.porch, base, zU0, T.x0, G, zU1);                                                 // porch
    const xA = flight(ST.porch, G, ST.up, ST.upRise, ST.tread, zU0, zU1);                            // upper flight
    B.box('brick', ST.l1X, base, z10, xA, ST.l1, z11);                                               // landing
    B.box('brick', xA, base, z10, T.x0, ST.l1, zU0); B.box('brick', xA, base, zU1, T.x0, ST.l1, z11);   // beside the upper flight
    const xB = flight(ST.l1X, ST.l1, ST.mid, ST.midRise, ST.tread, zM0, zM1);                         // middle flight
    for (const [za, zb] of [[z10, zM0], [zM1, z11]]) B.box('stone', xB, base, za, ST.l1X, ST.l1 - 0.02, zb);   // landing walls beside it
    B.box('brick', ST.l2X, base, zL0, xB, ST.l2, zL1);                                               // the terrace
    flight(ST.l2X, ST.l2, ST.lo, loRise, ST.loTread, zL0, zL1);                                      // lower flight
    // granite bands across the brick (as on the real terrace)
    for (const x of [ST.l2X + 3.0, ST.l2X + 6.0, ST.l2X + 9.0]) B.box('step', x - 0.2, ST.l2 - 0.05, zL0, x + 0.2, ST.l2 + 0.025, zL1);
    B.box('step', ST.l2X - 0.01, ST.l2 - 0.05, zL0, ST.l2X + 0.4, ST.l2 + 0.025, zL1);
    // cheek walls of the upper flight, pedestals with lamps at the foot
    // a sloped wall: box whose top runs from yt0 at x0 to yt1 at x1
    const wedge = (key, x0, x1, z0, z1, yb, yt0, yt1) => {
      const g = new THREE.BoxGeometry(1, 1, 1), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const u = p.getX(i) + 0.5, v = p.getY(i) + 0.5, w = p.getZ(i) + 0.5, yt = yt0 + (yt1 - yt0) * u;
        p.setXYZ(i, x0 + (x1 - x0) * u, yb + (yt - yb) * v, z0 + (z1 - z0) * w);
      }
      g.computeVertexNormals(); B.add(key, g, null, { uvScale: 1 / 3 });
    };
    for (const [za, zb] of [[zU0 - 0.55, zU0], [zU1, zU1 + 0.55]]) {
      wedge('step', xA + 0.1, ST.porch, za, zb, ST.l1 - 0.1, ST.l1 + 0.55, G + 0.45);
      B.box('step', ST.porch, ST.l1 - 0.1, za, T.x0 - 0.05, G + 0.45, zb);
      B.box('step', xA - 0.8, ST.l1 - 0.1, za - 0.15, xA + 0.1, ST.l1 + 0.8, zb + 0.15);                // lamp pedestal
      B.box('trim', xA - 0.86, ST.l1 + 0.8, za - 0.21, xA + 0.16, ST.l1 + 0.9, zb + 0.21);
      lampMats.push(M(xA - 0.35, ST.l1 + 0.9, (za + zb) / 2));
    }
    // planters beside the upper flight (agaves) and on the terrace (shrubs)
    for (const sg of [-1, 1]) {
      const pl = (x0, x1, c0, c1, y, agave) => {
        const z0 = Math.min(ZC + sg * c0, ZC + sg * c1), z1 = Math.max(ZC + sg * c0, ZC + sg * c1);
        B.box('step', x0, y - 0.1, z0, x1, y + 0.6, z1); B.box('soil', x0 + 0.15, y + 0.6, z0 + 0.15, x1 - 0.15, y + 0.62, z1 - 0.15);
        const n = Math.max(1, Math.round((x1 - x0) / 1.3));
        for (let k = 0; k < n; k++) {
          const ax = x0 + (x1 - x0) * (k + 0.5) / n, az = (z0 + z1) / 2 + (R() - 0.5) * (z1 - z0 - 0.8);
          if (agave) for (let j = 0; j < 11; j++) agMats.push(M(ax + (R() - 0.5) * 0.5, y + 0.62, az + (R() - 0.5) * 0.5, R() * 6, 1, 0.9 + R() * 0.4, 1, (R() - 0.5) * 1.5, (R() - 0.5) * 1.5));
          else bushMats.push(M(ax, y + 0.95, az, R() * 3, 0.75, 0.55, 0.85));
        }
      };
      pl(ST.l1X + 0.25, ST.l1X + 2.6, ST.midHalf + 0.4, ST.l1Half - 0.45, ST.l1, true);
    }
    // side walls of the terraces down to the lawns
    for (const [za, zb] of [[zL0 - 0.35, zL0], [zL1, zL1 + 0.35]]) B.box('stone', ST.footX, base, za, xB, ST.l2 + 0.2, zb);
    for (const [za, zb] of [[z10 - 0.35, z10], [z11, z11 + 0.35]]) B.box('stone', xB, base, za, T.x0 - 0.2, ST.l1 + 0.2, zb);
    for (const [za, zb] of [[zL0 - 0.35, z10 - 0.35], [z11 + 0.35, zL1 + 0.35]]) B.box('stone', xB - 0.35, base, za, xB, ST.l2 + 0.35, zb);   // kerb of the lawn beds
  }
  // clipped hedges along the foot of the west front either side of the portico
  for (const sg of [-1, 1]) {
    const c0 = ST.upHalf + 0.6, c1 = HALF - 0.3;
    for (let c = c0; c < c1 - 0.1; c += 1.6) {
      const cm = c + 0.8, cz = ZC + sg * cm, gy = cm < ST.l1Half ? ST.l1 : Math.max(groundAt(2.3, cz), groundAt(1.6, cz));
      bushMats.push(M(2.35, gy + 0.45, cz, 0, 0.85, 0.75, 0.95));
    }
  }
  // a strip of plaza brick between the foot of the steps and grounds2's plaza paving (draped on the terrain + slab, world x >= -123)
  {
    const g = [], wx0 = -123.0, step = 0.5;
    const wzA = toWorld(ST.footX, ZC - ST.loHalf - 0.35)[1], wzB = toWorld(ST.footX, ZC + ST.loHalf + 0.35)[1];
    for (let wz = Math.ceil(wzA / step) * step; wz < wzB - 1e-6; wz += step) {
      const fx = ST.footX + 0.15, footW = (z) => { const lz = (z - O[1] + fx * Math.sin(TH)) / Math.cos(TH); return O[0] + fx * Math.cos(TH) + lz * Math.sin(TH); };
      const xa = wx0, xb0 = footW(wz), xb1 = footW(wz + step);
      if (Math.min(xb0, xb1) <= xa + 0.05) continue;
      const n = Math.max(1, Math.ceil((Math.max(xb0, xb1) - xa) / step));
      for (let i = 0; i < n; i++) {
        const p = (wx, wz2) => [wx, ctx.sampleGround(wx, wz2) + slabLift(wx, wz2) + 0.025, wz2];   // on top of the plaza slabs (lib/slab.js)
        const a0 = xa + ((xb0 - xa) * i) / n, a1 = xa + ((xb0 - xa) * (i + 1)) / n, b0 = xa + ((xb1 - xa) * i) / n, b1 = xa + ((xb1 - xa) * (i + 1)) / n;
        const A = p(a0, wz), Bq = p(a1, wz), C = p(b1, wz + step), D = p(b0, wz + step);
        g.push(...A, ...C, ...Bq, ...A, ...D, ...C);
      }
    }
    if (g.length) {
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(g, 3));
      const uv = []; for (let i = 0; i < g.length; i += 3) uv.push(g[i] / 1.6, g[i + 2] / 1.6); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, mats.brickW); m.name = 'sproul_apron'; m.receiveShadow = true; root.add(m);
    }
  }

  // ================================================================ assemble
  const allMats = { ...mats, plaque: mPlaque, flood: mFlood };
  let tris = B.build(allMats, bldg);
  const inst = (geo, mat, list, name) => { if (!list.length) return null; const im = instanced(geo, mat, list, name); bldg.add(im); tris += (geo.index ? geo.index.count : geo.attributes.position.count) / 3 * list.length; return im; };
  inst(ionicColumn(CAP - 1.36, 1.34), carved, ioCols, 'sproul_columns');
  inst(new THREE.CylinderGeometry(0.016, 0.016, 0.8, 3, 1, true).translate(0, 0.4, 0), mats.iron, balcRails, 'sproul_balcony_bars');
  inst(new THREE.ConeGeometry(0.1, 1.1, 4).translate(0, 0.55, 0), mats.hedge, agMats, 'sproul_agave');
  inst(new THREE.BoxGeometry(1.6, 1, 1.5), mats.hedge, bushMats, 'sproul_hedge');
  const lp = lampPost(3.6);
  inst(lp.post, mLampIron, lampMats, 'sproul_lamp_posts');
  const lg = inst(lp.glass, mLampGlass, lampMats, 'sproul_lamp_glass'); if (lg) lg.castShadow = false;
  bldg.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; if (m.name.startsWith('doe_')) m.name = 'sproul_' + m.name.slice(4); } });

  // ---- dusk / night: warm uplight on the columns, the steps lamps, lit windows (emissive)
  if (NIGHT || DUSK) {
    const k = NIGHT ? 1 : 0.5;
    for (const c of [-4.5, 4.5]) {
      const sp = new THREE.SpotLight(0xffdcaa, 140 * k, 30, 0.75, 0.8, 1.4);
      sp.position.set(-2.0, G + 0.4, ZC + c); sp.target.position.set(1.8, G + 11, ZC + c); bldg.add(sp, sp.target);
    }
    for (const m of lampMats) { const pl = new THREE.PointLight(0xffc477, 14 * k, 16, 1.6); const p = new THREE.Vector3().setFromMatrixPosition(m); pl.position.set(p.x, p.y + 3.4, p.z); bldg.add(pl); }
    mFlood.emissiveIntensity = NIGHT ? 2.0 : 1.0;
  }
  root.userData.triangles = Math.round(tris);
  window.__sproulTris = Math.round(tris);
  window.__sproulLit = [litN, winN];
  console.log('[sproul] triangles ~', Math.round(tris), 'build ms', Math.round(performance.now() - t0));
  zbias(root, { sproul_trim: 1, sproul_plaque: 2, sproul_flat: 1 });
  return root;
}

// ------------------------------------------------------------------ Ionic column (base, smooth shaft with entasis, scrolled capital); origin at the bottom centre, volute axis along z
function ionicColumn(H = 11.6, D = 1.5) {
  const R = D / 2, parts = [], capH = 0.9, baseH = 0.5, shaftH = H - capH - baseH;
  parts.push(lathe([[0, 0], [R * 1.3, 0], [R * 1.3, 0.12], [R * 1.22, 0.16], [R * 1.12, 0.22], [R * 1.02, 0.26], [R * 1.06, 0.32], [R * 1.12, 0.38], [R * 1.08, 0.44], [R, baseH], [0, baseH]], 24));
  const prof = [[R, baseH]];
  for (let j = 1; j <= 8; j++) { const t = j / 8; prof.push([R * (1 - 0.13 * t) + 0.02 * Math.sin(Math.PI * t), baseH + shaftH * t]); }
  prof.push([0, baseH + shaftH]);
  parts.push(lathe(prof, 24));
  const y = baseH + shaftH, rt = R * 0.87;
  parts.push(new THREE.TorusGeometry(rt * 1.03, 0.05, 4, 24).rotateX(Math.PI / 2).translate(0, y + 0.04, 0));             // astragal
  parts.push(lathe([[0, y], [rt * 1.02, y], [rt * 1.15, y + 0.12], [rt * 1.32, y + 0.26], [rt * 1.4, y + 0.34], [0, y + 0.34]], 24));   // echinus
  const sy = y + 0.48, sx = R * 1.32;
  parts.push(new THREE.BoxGeometry(sx * 2, 0.3, D * 0.82).translate(0, sy, 0));                                            // cushion between the volutes
  for (const sg of [-1, 1]) {
    parts.push(new THREE.CylinderGeometry(0.3, 0.3, D * 0.88, 14).rotateX(Math.PI / 2).translate(sg * sx, sy - 0.03, 0));
    for (const fz of [-1, 1]) {
      parts.push(new THREE.TorusGeometry(0.2, 0.035, 4, 10).translate(sg * sx, sy - 0.03, fz * (D * 0.44 + 0.01)));
      parts.push(new THREE.TorusGeometry(0.1, 0.035, 4, 8).translate(sg * sx, sy - 0.03, fz * (D * 0.44 + 0.01)));
    }
  }
  parts.push(new THREE.BoxGeometry(sx * 2 + 0.6, 0.14, D * 1.02).translate(0, H - 0.07, 0));                                 // abacus
  return mergeGeometries(parts.map(clean), false);
}
