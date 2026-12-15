// California Memorial Stadium (1923, John Galen Howard; seismic renovation and new press box 2010-2012) - hand-built landmark.
// See opus/NOTES.md for the ground truth (OSM way 24025053, the pitch, the press box part, aerial imagery, 30 Commons photos).
// * the bowl: 56 rows of seats on concrete steps from the padded field wall (1.5 m) to the rim, between a superellipse round the
//   field (140 x 79 m) and the oval rim (236 x 178 m, OSM); gold benches, orange chairbacks in the west lower bowl, the big
//   blue-grey "C" on the east side, navy terraces in the south-end wedge, vomitory portals, the north tunnel at field level;
// * the field: FieldTurf with the 2024 markings (gold end zones with "California", the midfield "Cal", navy border, team
//   panels), the turf apron to the wall, goal posts;
// * outside: the 1923 coliseum wall (rusticated base, arcade of round arches, cornice, attic) where the ground falls away
//   (north and west), the north and south gate towers ("CALIFORNIA MEMORIAL STADIUM"), a low parapet where the stands are
//   dug into the hill (east, under Tightwad Hill);
// * the 2012 press box over the west rim (two glazed levels, white roof canopy, LED ribbon), the north video board, light
//   poles on the east rim and a light rack on the press box roof (lit at dusk and night).
// Frame: u along the field (north end -> south end), v across (west -> east), origin at the field centre; the model group is
// rotated so local x = v, local z = u; y is absolute.
import * as THREE from 'three';
import { Batcher, M } from '../doe/lib.js';
import { envGradient, envNight } from '../doe/tex.js?v=2';
import { seatTex, letterCTex, fieldTex, FIELD_EXT, padTex, facadeTex, BAY, rusticTex, towerTex, pressGlassTex, screenTex, ribbonTex } from './tex.js?v=1';
import { splitTrees } from '../trees/model.js';
import { zbias } from '../trees/zbias.js';

// ------------------------------------------------------------------ frame (OSM pitch way 109191425: centre and axis)
const C0 = [620.3, 116.7], UX = [0.66703, 0.74503], VX = [0.74503, -0.66703], RY = Math.atan2(UX[0], UX[1]);
const toW = (u, v) => [C0[0] + u * UX[0] + v * VX[0], C0[1] + u * UX[1] + v * VX[1]];
const toF = (x, z) => { const dx = x - C0[0], dz = z - C0[1]; return [dx * UX[0] + dz * UX[1], dx * VX[0] + dz * VX[1]]; };

// ------------------------------------------------------------------ levels and the bowl
const FY = 74.1;                  // field (terrain 73.9 - 74.3 across the arena)
const YW = 75.6;                  // walkway behind the padded field wall
const RIM = 95.0;                 // top row (terrain on the east rim 93.8 - 94.6)
const N = 56, RISE = (RIM - YW) / N, F0 = 0.04;
const IN = { a: 70.5, b: 39.5, p: 4.0 }, OUT = { a: 118, b: 89, p: 2.3 };
const lerp = (a, b, f) => a + (b - a) * f;
const shp = (f) => ({ a: lerp(IN.a, OUT.a, f), b: lerp(IN.b, OUT.b, f), p: lerp(IN.p, OUT.p, f) });
function pt(t, f) {                                   // a point of the row curve at fraction f (0 = field wall, 1 = rim)
  const s = shp(f), c = Math.cos(t), si = Math.sin(t), e = 2 / s.p;
  return [s.a * Math.sign(c) * Math.abs(c) ** e, s.b * Math.sign(si) * Math.abs(si) ** e];
}
function fOf(u, v) {                                  // inverse: which row curve passes through (u, v)
  let lo = -1.5, hi = 2.5;
  for (let i = 0; i < 26; i++) { const m = (lo + hi) / 2, s = shp(Math.max(-0.4, m)), q = Math.abs(u / s.a) ** s.p + Math.abs(v / s.b) ** s.p; if (q > 1) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
const fk = (k) => F0 + (1 - F0) * k / N;            // front edge of row k
const yk = (k) => YW + (k + 1) * RISE;              // tread height of row k
const seatY = (f) => YW + Math.max(0, (f - F0) / (1 - F0)) * N * RISE;   // smooth line through the step noses
// parameter values: 21 per quadrant, equal arc length along the middle row curve
const NQ = 21, TS = (() => {
  const n = 600, acc = [0]; let prev = pt(0, 0.5);
  for (let i = 1; i <= n; i++) { const q = pt((i / n) * Math.PI / 2, 0.5); acc.push(acc[i - 1] + Math.hypot(q[0] - prev[0], q[1] - prev[1])); prev = q; }
  const q0 = [];
  for (let k = 0; k < NQ; k++) { const target = acc[n] * k / NQ; let i = 0; while (acc[i + 1] < target) i++; q0.push(((i + (target - acc[i]) / (acc[i + 1] - acc[i])) / n) * Math.PI / 2); }
  return q0;
})();
const TSEG = (() => {                                              // 4 * NQ parameter values round the bowl, symmetric about both axes
  const q0 = TS.slice(0, NQ), out = [];
  for (let k = 0; k < NQ; k++) out.push(q0[k]);                    // 0 .. pi/2
  for (let k = 0; k < NQ; k++) out.push(Math.PI - (k === 0 ? Math.PI / 2 : q0[NQ - k]));   // pi/2 .. pi
  for (let k = 0; k < NQ; k++) out.push(Math.PI + q0[k]);          // pi .. 3pi/2
  for (let k = 0; k < NQ; k++) out.push(2 * Math.PI - (k === 0 ? Math.PI / 2 : q0[NQ - k]));   // 3pi/2 .. 2pi
  return out;
})();
const NS = TSEG.length;
const tAt = (j) => TSEG[((j % NS) + NS) % NS] + (j >= NS ? 2 * Math.PI : 0);

// what each step carries
const TUNR = 12;                                                   // rows cut away over the north tunnel
const C_BOX = [-12.5, 12.5, 52, 75];                               // the "C" in the east stands (u0, u1, v0, v1)
function kindAt(u, v, k, f, tun) {
  if (tun && k < TUNR) return null;                                 // the north tunnel
  if (u > 0 && Math.abs(v) < 6 + 3 * f) return 'navy';             // the south-end wedge: dark terraces in the middle,
  if (u > 0 && Math.abs(v) < 12 + 13 * f) return 'bare';           // bare concrete ramps either side (no seats)
  if (v < 0 && Math.abs(u) < 58 && k >= 12) return 'orange';       // west side under and in front of the press box: orange chairbacks
  return 'gold';
}
// vomitory portals: [parameter (deg), first row]
const PORTALS = [[180 - 14, 34], [180, 34], [180 + 14, 34], [180 - 34, 30], [180 + 34, 30], [270 - 20, 20], [270 + 20, 20], [270, 20], [90 - 22, 46], [90 + 22, 46], [33, 26], [327, 26]];
// press box (OSM building:part 621412774): front edge over the seats at v = -63.5, back on the rim, u -56 .. 60
const PB = { fF: (63.5 - IN.b) / (OUT.b - IN.b), u0: -57, u1: 60, y0: RIM + 0.6 };

// ------------------------------------------------------------------ carving: the generated bowl, its towers and press box, the old scoreboard
const oval = (da, db, n = 72) => { const o = []; for (let i = 0; i < n; i++) { const t = (i / n) * 2 * Math.PI, s = { a: OUT.a + da, b: OUT.b + db, p: OUT.p }, c = Math.cos(t), si = Math.sin(t), e = 2 / s.p; o.push(toW(s.a * Math.sign(c) * Math.abs(c) ** e, s.b * Math.sign(si) * Math.abs(si) ** e)); } return o; };
export const footprint = oval(3, 3);
export const carveLayers = ['zone', 'props', 'site'];
export const carveAboveY = 60;
export const carveRegions = [
  { poly: oval(8, 8), aboveY: 70, layers: ['zone', 'props'] },                              // the old outer wall and towers stand proud of the OSM rim
  { poly: [[-146, -16], [-146, 16], [-112, 16], [-112, -16]].map(([u, v]) => toW(u, v)), aboveY: 70, layers: ['zone', 'props'] },   // old north scoreboard
];

// ------------------------------------------------------------------ trees standing in the bowl, on the rim or against the wall
function inOval(u, v, d) { return Math.abs(u / (OUT.a + d)) ** OUT.p + Math.abs(v / (OUT.b + d)) ** OUT.p < 1; }
function clipping(treesRoot) {
  const w = oval(30, 30), xs = w.map((p) => p[0]), zs = w.map((p) => p[1]);
  const box = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const { trees } = splitTrees(treesRoot, box), bad = [];
  for (const t of trees) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const { mesh, id } of t.parts) { const s = mesh.comps.get(id); x0 = Math.min(x0, s.mn[0]); x1 = Math.max(x1, s.mx[0]); z0 = Math.min(z0, s.mn[2]); z1 = Math.max(z1, s.mx[2]); }
    const r = Math.max(x1 - x0, z1 - z0) / 2 * 0.9, [u, v] = toF(t.x, t.z), [cu, cv] = toF((x0 + x1) / 2, (z0 + z1) / 2);
    const nearBoard = u < -110 && u > -150 && Math.abs(v) < 14 + r;
    if (inOval(u, v, 5) || inOval(cu, cv, 3 + r) || nearBoard) bad.push(t);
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
  window.__stadiumTrees = { before: first.length, after };
  console.log('[stadium] trees clipping before', first.length, 'after', after);
  return first.length;
}

// ------------------------------------------------------------------ the terrain under the stands and the field
// The 5 m terrain grid follows the hillside under the east stands and rises into the steps in places. Once (the edit is
// idempotent), every terrain vertex inside the rim is lowered to just under the step noses (the field: under the turf), and
// the terrain's BVH is refitted. Nothing outside the rim moves.
function lowerTerrain(ctx) {
  const root = ctx.terrain || window.__terrain; if (!root) return -1;
  const ring = oval(2, 2), xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
  const bx = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)], BB = new THREE.Box3();
  let total = 0;
  root.updateMatrixWorld(true);
  root.traverse((mesh) => {                            // every terrain mesh that reaches the stadium (the campus grid; not the Berkeley Lab tile)
    if (!mesh.isMesh || !mesh.geometry.attributes.position) return;
    const g = mesh.geometry;
    if (g.userData.stadiumLowered !== undefined) { total += g.userData.stadiumLowered; return; }
    if (!g.boundingBox) g.computeBoundingBox();
    BB.copy(g.boundingBox).applyMatrix4(mesh.matrixWorld);
    if (BB.max.x < bx[0] || BB.min.x > bx[1] || BB.max.z < bx[2] || BB.min.z > bx[3]) return;
    const pa = g.attributes.position, mw = mesh.matrixWorld, inv = mw.clone().invert(), v3 = new THREE.Vector3();
    let n = 0;
    for (let i = 0; i < pa.count; i++) {
      v3.fromBufferAttribute(pa, i).applyMatrix4(mw);
      const [u, v] = toF(v3.x, v3.z);
      if (Math.abs(u) > OUT.a + 2 || Math.abs(v) > OUT.b + 2 || !inOval(u, v, 0.8)) continue;
      const f = fOf(u, v);
      let ymax;
      if (f < F0 || (u < 0 && Math.abs(v) < 8 && f < fk(TUNR) + 0.03)) ymax = FY - 0.25;
      else ymax = Math.min(seatY(f) - RISE - 0.35, RIM - 0.5);
      if (v3.y > ymax) { v3.y = ymax; v3.applyMatrix4(inv); pa.setXYZ(i, v3.x, v3.y, v3.z); n++; }
    }
    if (n) {
      pa.needsUpdate = true; g.computeBoundingBox(); g.computeBoundingSphere();
      if (g.boundsTree) { if (g.boundsTree.refit) g.boundsTree.refit(); else { g.boundsTree = undefined; if (g.computeBoundsTree) g.computeBoundsTree(); } }
    }
    g.userData.stadiumLowered = n; total += n;
  });
  return total;
}

// ------------------------------------------------------------------ triangle soup with UVs (local frame: [x = v, y, z = u])
class Soup {
  constructor() { this.p = []; this.t = []; }
  tri(a, b, c, ua, ub, uc) { this.p.push(...a, ...b, ...c); this.t.push(...ua, ...ub, ...uc); }
  quad(a, b, c, d, ua, ub, uc, ud, want) {           // a b c d round the quad; want: the side the face should look to
    if (want) {
      const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
      if (nx * want[0] + ny * want[1] + nz * want[2] < 0) { [b, d] = [d, b]; [ub, ud] = [ud, ub]; }
    }
    this.tri(a, b, c, ua, ub, uc); this.tri(a, c, d, ua, uc, ud);
  }
  get n() { return this.p.length / 9; }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.t, 2));
    g.computeVertexNormals(); return g;
  }
}
const L = (u, v, y) => [v, y, u];

// ================================================================== build
export async function build(THREE_, ctx) {
  const T = ctx.time || 'day', NIGHT = T === 'night', DUSK = T === 'dusk', LIT = NIGHT || DUSK;
  const tick = async () => { if (ctx.tick) await ctx.tick(); };
  const t0 = performance.now();
  const lowered = lowerTerrain(ctx);
  const root = new THREE.Group(); root.name = 'stadium';
  const G = new THREE.Group(); G.position.set(C0[0], 0, C0[1]); G.rotation.y = RY; root.add(G);
  const B = new Batcher(), S = {}, soup = (k) => S[k] || (S[k] = new Soup());
  const gnd = (u, v) => { const [x, z] = toW(u, v); return ctx.sampleGround(x, z); };

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const WARM = 0x4a4234, LIFT = NIGHT ? 0 : DUSK ? 0.06 : 0.22;
  const FLOOD = NIGHT ? 1 : DUSK ? 0.55 : 0;           // the stadium lights
  const seatMat = (kind) => { const t = seatTex(kind); return std({ map: t, roughness: 0.85, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.05 * LIFT / 0.22 + FLOOD * 0.16 }); };
  const fT = fieldTex(), faT = facadeTex(false), faL = facadeTex(true), twT = towerTex(false), twL = towerTex(true);
  const pgT = pressGlassTex(false), pgL = pressGlassTex(true), ruT = rusticTex();
  const mats = {
    gold: seatMat('gold'), orange: seatMat('orange'), navy: seatMat('navy'), bare: seatMat('bare'),
    letterC: std({ map: letterCTex(), alphaTest: 0.5, roughness: 0.85, emissive: 0xffffff, emissiveMap: letterCTex(), emissiveIntensity: FLOOD * 0.16, polygonOffset: true, polygonOffsetUnits: -4 }),
    field: std({ map: fT, roughness: 0.92, emissive: 0xffffff, emissiveMap: fT, emissiveIntensity: FLOOD * 0.5 }),
    pad: std({ map: padTex(), roughness: 0.8, emissive: 0xffffff, emissiveMap: padTex(), emissiveIntensity: FLOOD * 0.3 }),
    conc: std({ color: 0xd2ccbe, roughness: 0.93, emissive: WARM, emissiveIntensity: LIFT + FLOOD * 0.25 }),
    dark: std({ color: 0x15171b, roughness: 0.95 }),
    facade: std({ map: faT, roughness: 0.9, emissive: LIT ? 0xffffff : WARM, emissiveMap: LIT ? faL : null, emissiveIntensity: LIT ? (NIGHT ? 0.9 : 0.4) : LIFT }),
    rustic: std({ map: ruT, roughness: 0.9, emissive: WARM, emissiveIntensity: LIFT }),
    tower: std({ map: twT, roughness: 0.9, emissive: LIT ? 0xffffff : WARM, emissiveMap: LIT ? twL : null, emissiveIntensity: LIT ? (NIGHT ? 0.9 : 0.4) : LIFT }),
    pglass: std({ map: pgT, roughness: 0.25, metalness: 0.3, envMap: env, envMapIntensity: 0.6, emissive: LIT ? 0xffdcae : 0x000000, emissiveMap: LIT ? pgL : null, emissiveIntensity: LIT ? (NIGHT ? 0.75 : 0.3) : 0 }),
    white: std({ color: 0xeef0ee, roughness: 0.6, emissive: WARM, emissiveIntensity: LIFT * 0.8 + FLOOD * 0.12 }),
    steel: std({ color: 0x6d7276, roughness: 0.5, metalness: 0.5, envMap: env, envMapIntensity: 0.4 }),
    screen: std({ map: screenTex(), roughness: 0.4, emissive: 0xffffff, emissiveMap: screenTex(), emissiveIntensity: NIGHT ? 1.1 : DUSK ? 0.9 : 0.7 }),
    ribbon: std({ map: ribbonTex(), roughness: 0.4, emissive: 0xffffff, emissiveMap: ribbonTex(), emissiveIntensity: NIGHT ? 1.1 : DUSK ? 0.9 : 0.7 }),
    lamp: std({ color: LIT ? 0xffffff : 0xc9ccce, roughness: 0.3, metalness: 0.2, emissive: 0xfff4dc, emissiveIntensity: NIGHT ? 3.2 : DUSK ? 1.8 : 0 }),
    goal: std({ color: 0xf2c418, roughness: 0.5, metalness: 0.2, emissive: 0xf2c418, emissiveIntensity: FLOOD * 0.3 }),
  };
  fT.anisotropy = 16;
  const info = window.__stadiumInfo = { lowered, segments: NS };

  // ---------------------------------------------------------------- 1. the bowl: field wall, walkway, rows of seats
  const radialWant = (t, f) => { const a = pt(t, f), b = pt(t, f + 0.02); return L(-(b[0] - a[0]), -(b[1] - a[1]), 0); };   // toward the field
  const cDecal = soup('letterC');
  const tunnelSeg = new Set();
  for (let j = 0; j < NS; j++) {
    const ta = tAt(j), tb = tAt(j + 1), tm = (ta + tb) / 2, ua = j / 3, ub = (j + 1) / 3;
    const [mu, mv] = pt(tm, 0.1);
    if (mu < 0 && Math.abs(mv) < 5.5) tunnelSeg.add(j);
    // padded field wall and the walkway behind it
    if (!tunnelSeg.has(j)) {
      const a = pt(ta, 0), b = pt(tb, 0), len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      soup('pad').quad(L(a[0], a[1], FY - 0.3), L(b[0], b[1], FY - 0.3), L(b[0], b[1], YW + 0.08), L(a[0], a[1], YW + 0.08), [0, 0], [len / 12, 0], [len / 12, 1], [0, 1], radialWant(tm, 0));
      const c = pt(tb, F0), d = pt(ta, F0);
      soup('conc').quad(L(a[0], a[1], YW + 0.08), L(b[0], b[1], YW + 0.08), L(c[0], c[1], YW + 0.08), L(d[0], d[1], YW + 0.08), [0, 0], [1, 0], [1, 1], [0, 1], [0, 1, 0]);
    }
    for (let k = 0; k < N; k++) {
      const f0 = fk(k), f1 = fk(k + 1), [cu, cv] = pt(tm, (f0 + f1) / 2), kind = kindAt(cu, cv, k, f0, tunnelSeg.has(j));
      if (!kind) continue;
      const s = soup(kind), y0 = yk(k - 1), y1 = yk(k);
      const A = pt(ta, f0), Bq = pt(tb, f0), Cq = pt(tb, f1), D = pt(ta, f1);
      s.quad(L(A[0], A[1], y0), L(Bq[0], Bq[1], y0), L(Bq[0], Bq[1], y1), L(A[0], A[1], y1), [ua, 0.72], [ub, 0.72], [ub, 1], [ua, 1], radialWant(tm, f0));   // riser
      s.quad(L(A[0], A[1], y1), L(Bq[0], Bq[1], y1), L(Cq[0], Cq[1], y1), L(D[0], D[1], y1), [ua, 0], [ub, 0], [ub, 0.72], [ua, 0.72], [0, 1, 0]);         // tread
      if (cu > C_BOX[0] - 4 && cu < C_BOX[1] + 4 && cv > C_BOX[2] - 3 && cv < C_BOX[3] + 3) {      // the "C", projected from above
        const cuv = (p) => [(p[0] - C_BOX[0]) / (C_BOX[1] - C_BOX[0]), (p[1] - C_BOX[2]) / (C_BOX[3] - C_BOX[2])];
        cDecal.quad(L(A[0], A[1], y0), L(Bq[0], Bq[1], y0), L(Bq[0], Bq[1], y1), L(A[0], A[1], y1), cuv(A), cuv(Bq), cuv(Bq), cuv(A), radialWant(tm, f0));
        cDecal.quad(L(A[0], A[1], y1), L(Bq[0], Bq[1], y1), L(Cq[0], Cq[1], y1), L(D[0], D[1], y1), cuv(A), cuv(Bq), cuv(Cq), cuv(D), [0, 1, 0]);
      }
    }
  }
  await tick();

  // ---------------------------------------------------------------- 2. the north tunnel: floor, side walls, the dark mouth
  {
    const js = [...tunnelSeg].sort((a, b) => a - b), jl = js[0], jr = js[js.length - 1] + 1, fT_ = fk(TUNR);
    const c = soup('conc');
    for (let j = jl; j < jr; j++) {
      const a0 = pt(tAt(j), 0), b0 = pt(tAt(j + 1), 0), a1 = pt(tAt(j), fT_), b1 = pt(tAt(j + 1), fT_);
      c.quad(L(a0[0], a0[1], FY + 0.03), L(b0[0], b0[1], FY + 0.03), L(b1[0], b1[1], FY + 0.03), L(a1[0], a1[1], FY + 0.03), [0, 0], [1, 0], [1, 1], [0, 1], [0, 1, 0]);
      soup('dark').quad(L(a1[0], a1[1], FY), L(b1[0], b1[1], FY), L(b1[0], b1[1], yk(TUNR - 1)), L(a1[0], a1[1], yk(TUNR - 1)), [0, 0], [1, 0], [1, 1], [0, 1], radialWant((tAt(j) + tAt(j + 1)) / 2, fT_));
    }
    for (const [j, side] of [[jl, 1], [jr, -1]]) {                  // side walls, facing into the notch
      const t = tAt(j), tn = tAt(j + side), want = (() => { const a = pt(t, 0.1), b = pt(tn, 0.1); return L(b[0] - a[0], b[1] - a[1], 0); })();
      let prevF = 0, prevY = YW + 0.08;
      for (let k = -1; k < TUNR; k++) {
        const f0 = k < 0 ? 0 : fk(k), f1 = k < 0 ? F0 : fk(k + 1), yTop = k < 0 ? YW + 0.08 : yk(k), a = pt(t, f0), b = pt(t, f1);
        c.quad(L(a[0], a[1], FY), L(b[0], b[1], FY), L(b[0], b[1], yTop), L(a[0], a[1], yTop), [f0 * 10, 0], [f1 * 10, 0], [f1 * 10, 1], [f0 * 10, 1], want);
        prevF = f1; prevY = yTop;
      }
      void prevF; void prevY;
    }
    info.tunnelWidth = Math.hypot(...[0, 1].map((i) => pt(tAt(jl), 0)[i] - pt(tAt(jr), 0)[i]));
  }

  // ---------------------------------------------------------------- 3. vomitory portals: concrete frames over five rows, dark openings
  for (const [deg, k0] of PORTALS) {
    const t = deg * Math.PI / 180, fa = fk(k0), fb = fk(k0 + 5), a = pt(t, fa), b = pt(t, fb);
    const du = b[0] - a[0], dv = b[1] - a[1], len = Math.hypot(du, dv), ry = Math.atan2(dv, du), nu = du / len, nv = dv / len;
    const yb = yk(k0 - 1), yt = yk(k0 + 5) + 0.25, w = 4.6, h = yt - yb, Lg = len + 0.6;
    const at = (s, o) => [a[0] + nu * s - nv * o, a[1] + nv * s + nu * o];      // s along the portal, o across it
    for (const o of [-(w / 2 - 0.3), w / 2 - 0.3]) { const p = at(Lg / 2 - 0.3, o); B.add('conc', new THREE.BoxGeometry(0.6, h + 0.3, Lg), M(p[1], yb + (h + 0.3) / 2, p[0], ry), { uv: false }); }
    { const p = at(Lg / 2 - 0.3, 0); B.add('conc', new THREE.BoxGeometry(w, 0.5, Lg), M(p[1], yt - 0.25 + 0.3, p[0], ry), { uv: false }); }
    { const p = at(Lg / 2 + 0.3, 0); B.add('dark', new THREE.BoxGeometry(w - 1.2, h - 0.2, Lg - 0.6), M(p[1], yb + (h - 0.2) / 2, p[0], ry), { uv: false }); }
    { const p = at(-0.3, 0); B.add('conc', new THREE.BoxGeometry(w + 0.4, 1.0, 0.25), M(p[1], yb + 0.5 - 0.0, p[0], ry), { uv: false }); }   // rail wall at the front edge
  }
  await tick();

  // ---------------------------------------------------------------- 4. the field and the apron (one textured fan over the arena)
  {
    const s = soup('field'), uvF = (u, v) => [(v + FIELD_EXT[1]) / (2 * FIELD_EXT[1]), 1 - (u + FIELD_EXT[0]) / (2 * FIELD_EXT[0])];
    for (let j = 0; j < NS; j++) {
      const a = pt(tAt(j), 0), b = pt(tAt(j + 1), 0);
      s.tri(L(0, 0, FY), L(a[0], a[1], FY), L(b[0], b[1], FY), uvF(0, 0), uvF(a[0], a[1]), uvF(b[0], b[1]));
    }
    // fix winding: the fan must face up
    const p = s.p; for (let i = 0; i < p.length; i += 9) {
      const e1 = [p[i + 3] - p[i], p[i + 5] - p[i + 2]], e2 = [p[i + 6] - p[i], p[i + 8] - p[i + 2]];
      if (e1[1] * e2[0] - e1[0] * e2[1] < 0) { for (let k = 0; k < 3; k++) { const tmp = p[i + 3 + k]; p[i + 3 + k] = p[i + 6 + k]; p[i + 6 + k] = tmp; } const q = s.t, o = (i / 9) * 6; for (let k = 0; k < 2; k++) { const tmp = q[o + 2 + k]; q[o + 2 + k] = q[o + 4 + k]; q[o + 4 + k] = tmp; } }
    }
    // goal posts (yellow gooseneck posts behind each end line)
    for (const sd of [-1, 1]) {
      const ue = sd * 54.86;
      B.add('goal', new THREE.CylinderGeometry(0.17, 0.2, 3.05, 8), M(0, FY + 1.52, ue + sd * 1.8), { uv: false });
      B.add('goal', new THREE.CylinderGeometry(0.12, 0.12, 1.8, 6).rotateX(Math.PI / 2), M(0, FY + 3.05, ue + sd * 0.9), { uv: false });
      B.add('goal', new THREE.CylinderGeometry(0.1, 0.1, 5.64, 6).rotateZ(Math.PI / 2), M(0, FY + 3.05, ue), { uv: false });
      for (const vs of [-2.82, 2.82]) B.add('goal', new THREE.CylinderGeometry(0.06, 0.08, 9.1, 6), M(vs, FY + 3.05 + 4.55, ue), { uv: false });
    }
  }

  // ---------------------------------------------------------------- 5. the rim: coliseum wall, parapet, the east rim walk
  const wallInfo = { bays: 0 };
  {
    let arc = 0;
    const segs = [];
    for (let j = 0; j < NS; j++) {
      const ta = tAt(j), tb = tAt(j + 1), a = pt(ta, 1), b = pt(tb, 1), len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const ga = gnd(a[0], a[1]), gb = gnd(b[0], b[1]);
      segs.push({ j, ta, tb, a, b, len, ga, gb, arc, wall: Math.min(ga, gb) < RIM - 1.8 });
      arc += len;
    }
    const scale = Math.round(arc / BAY[0]) / arc;                                       // a whole number of bays round the oval
    for (const sg of segs) {
      const { a, b, ga, gb, ta, tb } = sg, tm = (ta + tb) / 2, out = radialWant(tm, 1).map((x) => -x);
      const ua = sg.arc * scale, ub = (sg.arc + sg.len) * scale;
      const inA = pt(ta, 1 - 0.7 / (OUT.b - IN.b)), inB = pt(tb, 1 - 0.7 / (OUT.b - IN.b));   // inner face of the parapet, 0.7 m in
      const top = sg.wall ? RIM + 1.2 : RIM + 0.55;
      soup('conc').quad(L(inA[0], inA[1], RIM - 0.1), L(inB[0], inB[1], RIM - 0.1), L(inB[0], inB[1], top), L(inA[0], inA[1], top), [0, 0], [1, 0], [1, 1], [0, 1], out.map((x) => -x));
      soup('conc').quad(L(inA[0], inA[1], top), L(inB[0], inB[1], top), L(b[0], b[1], top), L(a[0], a[1], top), [0, 0], [1, 0], [1, 1], [0, 1], [0, 1, 0]);
      if (sg.wall) {
        const yTop = RIM + 1.2, vb = (y) => (y - (yTop - BAY[1])) / BAY[1];
        const ya = ga - 0.6, yb = gb - 0.6;
        soup('facade').quad(L(a[0], a[1], ya), L(b[0], b[1], yb), L(b[0], b[1], yTop), L(a[0], a[1], yTop), [ua, vb(ya)], [ub, vb(yb)], [ub, 1], [ua, 1], out);
        // cornice ledge (0.45 m proud) under the attic
        const o = 0.45 / Math.max(1e-3, Math.hypot(out[0], out[2])), ao = [a[0] + out[2] * o, a[1] + out[0] * o], bo = [b[0] + out[2] * o, b[1] + out[0] * o], yc = yTop - 4.15;
        const r = soup('rustic');
        r.quad(L(a[0], a[1], yc + 0.55), L(b[0], b[1], yc + 0.55), L(bo[0], bo[1], yc + 0.55), L(ao[0], ao[1], yc + 0.55), [ua, 0], [ub, 0], [ub, 0.1], [ua, 0.1], [0, 1, 0]);
        r.quad(L(ao[0], ao[1], yc), L(bo[0], bo[1], yc), L(bo[0], bo[1], yc + 0.55), L(ao[0], ao[1], yc + 0.55), [ua, 0], [ub, 0], [ub, 0.14], [ua, 0.14], out);
        r.quad(L(a[0], a[1], yc), L(b[0], b[1], yc), L(bo[0], bo[1], yc), L(ao[0], ao[1], yc), [ua, 0], [ub, 0], [ub, 0.1], [ua, 0.1], [0, -1, 0]);
        wallInfo.bays += sg.len * scale;
      } else {
        // dug into the hill: a concrete skirt down to the ground and a 4 m walk round the rim, sloping into the terrain
        const w = 4.0 / Math.max(1e-3, Math.hypot(out[0], out[2])), ao = [a[0] + out[2] * w, a[1] + out[0] * w], bo = [b[0] + out[2] * w, b[1] + out[0] * w];
        const c = soup('conc');
        c.quad(L(a[0], a[1], RIM - 0.02), L(b[0], b[1], RIM - 0.02), L(bo[0], bo[1], RIM - 0.02), L(ao[0], ao[1], RIM - 0.02), [0, 0], [1, 0], [1, 1], [0, 1], [0, 1, 0]);
        const gao = gnd(ao[0], ao[1]) - 0.3, gbo = gnd(bo[0], bo[1]) - 0.3;
        c.quad(L(ao[0], ao[1], Math.min(gao, RIM - 0.3)), L(bo[0], bo[1], Math.min(gbo, RIM - 0.3)), L(bo[0], bo[1], RIM - 0.02), L(ao[0], ao[1], RIM - 0.02), [0, 0], [1, 0], [1, 1], [0, 1], out);
      }
    }
    info.wallBays = Math.round(wallInfo.bays);
    info.rimLen = Math.round(arc);
  }
  await tick();

  // ---------------------------------------------------------------- 6. gate towers (north: over the tunnel; south: on the upper plaza)
  const towers = [];
  for (const [t, name] of [[Math.PI, 'north'], [0, 'south']]) {
    const p = pt(t, 1), sgn = Math.sign(p[0]), uFace = p[0] + sgn * 2.2, ground = gnd(uFace + sgn * 1.5, 0);
    const top = name === 'north' ? RIM + 7.5 : RIM + 7.5, h = top - (ground - 0.6), depth = 9;
    const uc = uFace - sgn * depth / 2;
    B.add('rustic', new THREE.BoxGeometry(15, h, depth), M(0, ground - 0.6 + h / 2, uc), { uvScale: 0.25 });
    B.add('rustic', new THREE.BoxGeometry(15.8, 0.7, depth + 0.8), M(0, top + 0.1, uc), { uvScale: 0.25 });   // capping cornice
    const s = soup('tower'), uf = uFace + sgn * 0.03, g0 = ground - 0.6;
    const vT = name === 'north' ? (y) => (y - g0) / (top - g0) : (y) => 1 - (top - y) / 30;    // north: the whole design (tunnel at the ground); south: its upper part
    const l = sgn < 0 ? 1 : 0, r = 1 - l;                                    // seen from outside: east is on the left at the north end
    s.quad(L(uf, -7.5, g0), L(uf, 7.5, g0), L(uf, 7.5, top), L(uf, -7.5, top), [l, vT(g0)], [r, vT(g0)], [r, 1], [l, 1], L(sgn, 0, 0));
    for (const vs of [-4.6, 4.6]) B.add('white', new THREE.CylinderGeometry(0.09, 0.13, 11, 6), M(vs, top + 5.5, uFace - sgn * 0.6), { uv: false });   // flagpoles
    towers.push({ name, ground: +ground.toFixed(1), top });
  }
  info.towers = towers;

  // ---------------------------------------------------------------- 7. the press box (2012) over the west rim
  {
    const segs = [];
    for (let j = 0; j < NS; j++) {
      const ta = tAt(j), tb = tAt(j + 1); if (Math.sin((ta + tb) / 2) > -0.2) continue;
      const fa = pt(ta, PB.fF), fb = pt(tb, PB.fF);
      if (fa[0] < PB.u0 || fb[0] < PB.u0 || fa[0] > PB.u1 || fb[0] > PB.u1) continue;
      segs.push(j);
    }
    const y0 = PB.y0, yM = y0 + 5.0, yU = y0 + 5.3, yR = y0 + 10.2, yT = y0 + 11.1;
    const fC = PB.fF - 0.05, fU = PB.fF + 0.04, fBk = 1.0;
    let arc = 0;
    const w = soup('white'), gl = soup('pglass'), rb = soup('ribbon');
    for (const j of segs) {
      const ta = tAt(j), tb = tAt(j + 1), tm = (ta + tb) / 2, fw = radialWant(tm, PB.fF), bw = fw.map((x) => -x);
      const P = (t, f) => pt(t, f), len = Math.hypot(P(tb, PB.fF)[0] - P(ta, PB.fF)[0], P(tb, PB.fF)[1] - P(ta, PB.fF)[1]), ua = arc / 6, ub = (arc + len) / 6;
      const Q = (t, f, y) => { const p = P(t, f); return L(p[0], p[1], y); };
      gl.quad(Q(ta, PB.fF, y0), Q(tb, PB.fF, y0), Q(tb, PB.fF, yM), Q(ta, PB.fF, yM), [ua, 0], [ub, 0], [ub, 1], [ua, 1], fw);                 // lower glass (club / suites)
      w.quad(Q(ta, PB.fF, yM), Q(tb, PB.fF, yM), Q(tb, PB.fF, yU), Q(ta, PB.fF, yU), [0, 0], [1, 0], [1, 1], [0, 1], fw);                      // slab edge
      w.quad(Q(ta, PB.fF, yU), Q(tb, PB.fF, yU), Q(tb, fU, yU), Q(ta, fU, yU), [0, 0], [1, 0], [1, 1], [0, 1], [0, 1, 0]);                       // balcony
      gl.quad(Q(ta, fU, yU), Q(tb, fU, yU), Q(tb, fU, yR), Q(ta, fU, yR), [ua, 0], [ub, 0], [ub, 0.93], [ua, 0.93], fw);                         // upper glass (press level)
      w.quad(Q(ta, fC, yR), Q(tb, fC, yR), Q(tb, fC, yT), Q(ta, fC, yT), [0, 0], [1, 0], [1, 1], [0, 1], fw);                                  // roof fascia
      w.quad(Q(ta, fC, yT), Q(tb, fC, yT), Q(tb, fBk + 0.01, yT), Q(ta, fBk + 0.01, yT), [0, 0], [1, 0], [1, 1], [0, 1], [0, 1, 0]);             // roof
      w.quad(Q(ta, fC, yR), Q(tb, fC, yR), Q(tb, fU, yR), Q(ta, fU, yR), [0, 0], [1, 0], [1, 1], [0, 1], [0, -1, 0]);                            // canopy soffit
      w.quad(Q(ta, PB.fF, y0), Q(tb, PB.fF, y0), Q(tb, fBk, y0), Q(ta, fBk, y0), [0, 0], [1, 0], [1, 1], [0, 1], [0, -1, 0]);                    // underside
      rb.quad(Q(ta, PB.fF - 0.002, y0 - 1.1), Q(tb, PB.fF - 0.002, y0 - 1.1), Q(tb, PB.fF - 0.002, y0), Q(ta, PB.fF - 0.002, y0), [ua * 0.6, 0], [ub * 0.6, 0], [ub * 0.6, 1], [ua * 0.6, 1], fw);   // LED ribbon
      w.quad(Q(ta, PB.fF, y0 - 1.1), Q(tb, PB.fF, y0 - 1.1), Q(tb, PB.fF + 0.01, y0 - 1.1), Q(ta, PB.fF + 0.01, y0 - 1.1), [0, 0], [1, 0], [1, 1], [0, 1], [0, -1, 0]);
      gl.quad(Q(ta, fBk, RIM + 1.2), Q(tb, fBk, RIM + 1.2), Q(tb, fBk, yR), Q(ta, fBk, yR), [ua, 0], [ub, 0], [ub, 2], [ua, 2], bw);           // west concourse glass
      w.quad(Q(ta, fBk, yR), Q(tb, fBk, yR), Q(tb, fBk + 0.01, yT), Q(ta, fBk + 0.01, yT), [0, 0], [1, 0], [1, 1], [0, 1], bw);
      arc += len;
    }
    // end walls and the steel under the front edge
    for (const [j, side] of [[segs[0], -1], [segs[segs.length - 1] + 1, 1]]) {
      const t = tAt(j), a = pt(t, fC), b = pt(t, fBk), tn = tAt(j + side), want = (() => { const p = pt(t, 0.7), q = pt(tn, 0.7); return L(q[0] - p[0], q[1] - p[1], 0).map((x) => -x); })();
      w.quad(L(a[0], a[1], y0 - 1.1), L(b[0], b[1], y0 - 1.1), L(b[0], b[1], yT), L(a[0], a[1], yT), [0, 0], [1, 0], [1, 1], [0, 1], want);
    }
    const ySeat = seatY(PB.fF);
    for (let i = 0; i < segs.length; i += 3) {
      const p = pt(tAt(segs[i]), PB.fF + 0.015);
      B.add('steel', new THREE.BoxGeometry(0.55, y0 - 1.1 - ySeat, 0.55), M(p[1], (y0 - 1.1 + ySeat) / 2, p[0]), { uv: false });
    }
    // light rack on the roof front, lamps under the soffit
    for (let i = 0; i < segs.length; i++) {
      for (const fr of [0.25, 0.75]) {
        const t = lerp(tAt(segs[i]), tAt(segs[i] + 1), fr), p = pt(t, fC + 0.012), q = pt(t, fC + 0.05), ry = Math.atan2(q[1] - p[1], q[0] - p[0]);
        B.add('steel', new THREE.BoxGeometry(2.2, 1.6, 0.35), M(p[1], yT + 1.1, p[0], ry, 1, 1, 1, -0.5), { uv: false });
        B.add('lamp', new THREE.BoxGeometry(1.9, 1.3, 0.1), M(p[1] - (q[1] - p[1]) * 0.0, yT + 1.1, p[0], ry, 1, 1, 1, -0.5).multiply(M(0, 0, -0.2)), { uv: false });
      }
    }
    info.pressbox = { segs: segs.length, len: Math.round(arc) };
  }
  await tick();

  // ---------------------------------------------------------------- 8. north video board, behind the north tower, facing the field
  {
    const uB = -OUT.a + 1.0, yb = RIM + 8.4, W = 15, H = 8.2;
    B.add('steel', new THREE.BoxGeometry(W + 1.2, H + 1.2, 1.4), M(0, yb + H / 2, uB - 0.75), { uv: false });
    const s = soup('screen'), uf = uB + 0.02;
    s.quad(L(uf, -W / 2, yb), L(uf, W / 2, yb), L(uf, W / 2, yb + H), L(uf, -W / 2, yb + H), [0, 0], [1, 0], [1, 1], [0, 1], L(1, 0, 0));
    for (const vs of [-5, 5]) B.add('steel', new THREE.BoxGeometry(0.8, 1.2, 0.8), M(vs, yb - 0.4, uB - 1.0), { uv: false });   // on the tower roof
  }

  // ---------------------------------------------------------------- 9. light poles on the east rim (and the lights themselves)
  const poleTops = [];
  for (const deg of [24, 44, 64, 82, 98, 116, 136, 156]) {
    const t = deg * Math.PI / 180, p = pt(t, 1), q = pt(t, 1.06), d = Math.hypot(q[0] - p[0], q[1] - p[1]), o = [p[0] + (q[0] - p[0]) / d * 3.0, p[1] + (q[1] - p[1]) / d * 3.0];
    const g = gnd(o[0], o[1]), top = RIM + 22, ry = Math.atan2(-o[1], -o[0]);
    B.add('steel', new THREE.CylinderGeometry(0.28, 0.42, top - g + 0.5, 8), M(o[1], (top + g - 0.5) / 2, o[0]), { uv: false });
    B.add('steel', new THREE.BoxGeometry(2.2, 8.5, 0.7), M(o[1], top - 1.5, o[0], ry, 1, 1, 1, 0.12), { uv: false });
    for (let r = 0; r < 6; r++) for (const sx of [-0.5, 0.5]) B.add('lamp', new THREE.CylinderGeometry(0.5, 0.5, 0.2, 10).rotateX(Math.PI / 2), M(o[1], top - 1.5, o[0], ry, 1, 1, 1, 0.12).multiply(M(sx, 2.9 - r * 1.15, 0.42)), { uv: false });
    poleTops.push([o[0], o[1], top]);
  }
  info.poles = poleTops.length;
  if (LIT) {                                             // two floodlight placeholders (the map's light pool uses them when near)
    for (const [u, v, y] of [poleTops[3], [0, -OUT.b + 30, PB.y0 + 10.5]]) {
      const sp = new THREE.SpotLight(0xfff2dc, NIGHT ? 7 : 3.5, 300, 0.75, 0.6, 0);
      sp.position.set(v, y, u); sp.target.position.set(0, FY, 0); G.add(sp, sp.target);
    }
  }
  await tick();

  // ================================================================ assemble
  let tris = B.build(mats, G);
  for (const [k, s] of Object.entries(S)) {
    if (!s.n) continue;
    const mesh = new THREE.Mesh(s.geometry(), mats[k] || mats.conc); mesh.name = 'stadium_' + k; G.add(mesh); tris += s.n;
  }
  G.traverse((m) => { if (m.isMesh && m.name.startsWith('doe_')) m.name = 'stadium_' + m.name.slice(4); });
  zbias(root, { stadium_pad: 1, stadium_ribbon: 2, stadium_tower: 2, stadium_screen: 2 });
  let calls = 0; G.traverse((m) => { if (m.isMesh) calls++; });
  root.userData.triangles = Math.round(tris);
  Object.assign(info, { tris: Math.round(tris), calls, ms: Math.round(performance.now() - t0) });
  console.log('[stadium]', T, 'triangles', Math.round(tris), 'draw calls', calls, 'terrain vertices lowered', lowered, 'build ms', info.ms);
  return root;
}
