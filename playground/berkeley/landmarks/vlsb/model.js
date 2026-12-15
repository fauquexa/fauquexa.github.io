// Valley Life Sciences Building (VLSB, the 1930 Life Sciences Building), UC Berkeley: George W. Kelham, reinforced concrete,
// "Neo-Babylonian" Art Deco. Rebuilt from photos and aerials (opus pass 2; refs, ground truth and view matching in opus/NOTES.md).
// * a 107 x 73 m block: four ranges round a "figure eight" of courts, split by a central north-south spine. The long north and
//   south fronts are 15 bays of two-storey steel windows between fluted piers, a frieze ("THE LIFE SCIENCES"), a dentil cornice,
//   an attic of square windows, a key-pattern band, the cornice and a cresting of palmette merlons; the three centre bays are
//   diamond-lattice screens over the main doors (stairs on both fronts);
// * four corner pavilions, a little higher, each with a three-bay loggia of fluted columns in antis, a discipline's name and a
//   pair of griffins (PSYCHOLOGY, BACTERIOLOGY, ZOOLOGY, BOTANY are the ones in the photos);
// * at the east end the lower Chan Shun Auditorium wing: curved walls either side of a portico with two columns, the winged sun
//   disc and a lattice door; behind it the east range's attic of round-headed windows. A plainer lower wing at the west end, with
//   the bridge to Weill Hall;
// * inside: the 1990s infill of the west court (lower roofs, plant), the spine, the open east court with ochre walls, two pink
//   plant screens, and the glass-roofed atrium with the UCMP T. rex cast (seen through its glazed east wall and from above).
// Frame: u along the south front (east-north-east), v south, y absolute. Origin = the OSM north-west corner (-441.2, 45.1).
import * as THREE from 'three';
import { envGradient, envNight } from '../doe/tex.js?v=2';
import * as T from './tex.js?v=4';
import { buildRex, buildPteranodon, spiralStair } from './rex.js?v=6';
import { splitTrees } from '../trees/model.js';

const P0 = [-441.2, 45.1], TH = Math.atan2(0.2803, 0.9596), CS = Math.cos(TH), SN = Math.sin(TH);
const toW = (u, v) => [P0[0] + CS * u + SN * v, P0[1] - SN * u + CS * v];
// OSM relation 94099 (outer way 24024678), in the frame above
const OUT = [[0.2, 15.3], [0, 0], [9.9, 0], [45.6, -0.3], [54.5, -0.4], [95.8, -1.0], [107.1, -1.1], [107.3, 14.7], [125.6, 15.3], [125.9, 22.2], [128.4, 28.3], [128.4, 31.2], [129.9, 31.3], [130, 35.7], [129.8, 40.2], [128.5, 40.2], [128.5, 44.4], [126.3, 49.2], [126.2, 57.1], [107.6, 57.6], [107.9, 73], [95.1, 72.9], [59.9, 72.7], [53, 72.7], [48.6, 72.7], [11.1, 73], [0.7, 73.1], [0.6, 57.7], [-17.6, 57.8], [-17.6, 45], [-17.7, 41.9], [-18.2, 15.5]];
const HOLE = [[61.1, 25.6], [60.9, 40.9], [73.5, 41.1], [73.4, 52.4], [86.6, 52.4], [86.8, 13.0], [74.9, 13.0], [74.7, 25.8]];   // the open court (inner way 32225280)
const wp = (pts) => pts.map(([u, v]) => toW(u, v));
export const footprint = wp(OUT);
export const carveLayers = ['zone', 'props'];
export const carveAboveY = 20.8;
export const carveRegions = [
  { poly: wp([[-21, -4], [133, -4], [133, 77], [-21, 77]]), aboveY: 20.8, layers: ['zone', 'props'] },   // the old block overhangs the true outline
  { poly: wp([[34, 73], [72, 73], [72, 96], [34, 96]]), aboveY: 22.0, layers: ['site', 'props'] },        // south stair
  { poly: wp([[42, -12], [66, -12], [66, 0], [42, 0]]), aboveY: 22.3, layers: ['site', 'props'] },         // north stair
  { poly: wp([[0, -5], [108, -5], [108, 0], [0, 0]]), aboveY: 21.6, layers: ['zone', 'site', 'props'] },   // old terraces and plinth along the north front
  { poly: wp([[0, 72.9], [108, 72.9], [108, 77], [0, 77]]), aboveY: 21.6, layers: ['zone', 'site'] },      // ... and the south front
  { poly: wp([[129, 27], [138, 27], [138, 45], [129, 45]]), aboveY: 23.5, layers: ['site', 'props'] },    // east portico stair
  { poly: wp(HOLE), aboveY: 20.0, layers: ['zone', 'site', 'props'] },                                      // the open court
  { poly: wp(OUT), aboveY: 15.0, layers: ['zone'] },                                                          // old wall triangles reaching below 20.8 (centroids ~19.7)
  { poly: wp([[128, 15], [152, 15], [152, 57], [128, 57]]), aboveY: 21.0, layers: ['zone', 'props'] },       // the old map's colonnade and granite walls at the east end
  { poly: wp([[107, 8], [152, 8], [152, 63], [107, 63]]), aboveY: 15.0, layers: ['zone'] },                    // ... and its low granite walls on the lawns round the east wing
  { poly: wp([[0, -12], [108, -12], [108, 0], [0, 0]]), aboveY: 18.0, layers: ['zone'] },                    // old entrance blocks along the north front
  { poly: wp([[0, 72.9], [108, 72.9], [108, 80], [0, 80]]), aboveY: 18.0, layers: ['zone'] },
  { poly: wp([[-26, 28], [-17, 28], [-17, 46], [-26, 46]]), aboveY: 20.0, layers: ['site', 'props'] },
  { poly: wp([[-25, 14], [-16.5, 14], [-16.5, 36], [-25, 36]]), aboveY: 21.0, layers: ['zone', 'props'] },
  { poly: wp([[-26, 50], [4, 50], [4, 70], [-26, 70]]), aboveY: 21.3, layers: ['site'] },
  { poly: wp([[-26, 4], [4, 4], [4, 22], [-26, 22]]), aboveY: 21.3, layers: ['site'] },
  { poly: wp([[-26.4, -6], [-14, -6], [-14, 80], [-26.4, 80]]), aboveY: 15.5, layers: ['zone', 'props'] },   // old wall triangles of the pre-existing block (stops short of Weill Hall)
  { poly: wp([[-26.4, 8], [-12, 8], [-12, 64], [-26.4, 64]]), aboveY: 20.9, layers: ['site'] },
];

// ------------------------------------------------------------------ trees: hide the old trees that clip the building or its stairs
const area2 = (p) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0);
const TREE_POLY = (() => { const p = wp([[-18.8, 14.8], [-0.6, 14.6], [-0.6, -1.6], [108.2, -1.8], [108.2, 14.6], [126.3, 14.6], [131.5, 30.5], [135.5, 31], [135.5, 41], [131, 41], [127, 57.9], [108.4, 58], [108.6, 73.8], [-0.2, 73.9], [-0.2, 58.5], [-18.4, 58.6]]); return area2(p) < 0 ? p : p.reverse(); })();
const STAIR_POLYS = [wp([[46, -7.5], [62, -7.5], [62, 0], [46, 0]]), wp([[46, 72], [62, 72], [62, 80], [46, 80]])];
const inPoly = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const segDist = (p, x, z) => { let m = 1e9; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); m = Math.min(m, Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz)); } return m; };
function clipping(treesRoot, margin = 0.5) {
  const xs = TREE_POLY.map((p) => p[0]), zs = TREE_POLY.map((p) => p[1]);
  const box = [Math.min(...xs) - 20, Math.max(...xs) + 20, Math.min(...zs) - 20, Math.max(...zs) + 20];
  const { trees } = splitTrees(treesRoot, box), bad = [];
  for (const t of trees) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, y1 = -1e9;
    for (const { mesh, id } of t.parts) { const s = mesh.comps.get(id); x0 = Math.min(x0, s.mn[0]); x1 = Math.max(x1, s.mx[0]); z0 = Math.min(z0, s.mn[2]); z1 = Math.max(z1, s.mx[2]); y1 = Math.max(y1, s.mx[1]); }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, r = Math.max(x1 - x0, z1 - z0) / 2 * 0.9;
    if (!isFinite(r) || cx < box[0] || cx > box[1] || cz < box[2] || cz > box[3]) continue;
    const hit = inPoly(TREE_POLY, cx, cz) || segDist(TREE_POLY, cx, cz) < r + margin || inPoly(TREE_POLY, t.x, t.z) || segDist(TREE_POLY, t.x, t.z) < 1.2
      || STAIR_POLYS.some((p) => inPoly(p, t.x, t.z) || segDist(p, t.x, t.z) < 0.8);
    if (hit) bad.push(t);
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
  window.__vlsbTrees = { before: first.length, after };
  console.log('[vlsb] trees clipping before', first.length, 'after', after);
  return first.length;
}

// ------------------------------------------------------------------ geometry buckets (one merged mesh per material)
class GB {
  constructor() { this.b = new Map(); }
  get(k) { let o = this.b.get(k); if (!o) this.b.set(k, o = { p: [], n: [], t: [] }); return o; }
  tri(k, a, b, c, ta, tb, tc) {
    const o = this.get(k), e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0]; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    o.p.push(...a, ...b, ...c); o.n.push(nx, ny, nz, nx, ny, nz, nx, ny, nz); o.t.push(...ta, ...tb, ...tc);
  }
  quad(k, a, b, c, d, uv = [0, 0, 1, 1]) {   // a b c d counter-clockwise seen from the front; uv rect [u0 v0 u1 v1] or 4 pairs
    const q = uv.length === 4 ? [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]] : uv;
    this.tri(k, a, b, c, q[0], q[1], q[2]); this.tri(k, a, c, d, q[0], q[2], q[3]);
  }
  addGeo(k, g, m) {   // a three.js geometry (non-indexed after this), transformed by m
    const n = (g.index ? g.toNonIndexed() : g).clone(); if (m) n.applyMatrix4(m); if (!n.attributes.normal) n.computeVertexNormals();
    const o = this.get(k), P = n.attributes.position, N = n.attributes.normal, U = n.attributes.uv;
    for (let i = 0; i < P.count; i++) { o.p.push(P.getX(i), P.getY(i), P.getZ(i)); o.n.push(N.getX(i), N.getY(i), N.getZ(i)); o.t.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0); }
  }
  build(mats, group) {
    let tris = 0;
    for (const [k, o] of this.b) {
      if (!mats[k]) { console.warn('[vlsb] no material', k); continue; }
      if (!o.p.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(o.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(o.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(o.t, 2));
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mats[k]); m.name = 'vlsb_' + k; m.castShadow = !mats[k].transparent && !mats[k].alphaTest; m.receiveShadow = true;
      group.add(m); tris += o.p.length / 9;
    }
    return tris;
  }
}

// facade frames: o = origin (u, v), t = along the face (to the viewer's right), n = outward normal; P(s, y, d)
const FR = (o, t, n) => ({ o, t, n });
const P = (f, s, y, d) => [f.o[0] + f.t[0] * s + f.n[0] * d, y, f.o[1] + f.t[1] * s + f.n[1] * d];
const W0 = FR([0, 0], [1, 0], [0, 1]);   // world-aligned: s = u, d = v

export async function build(THREE_, ctx) {
  const t0 = performance.now();
  const TM = ctx.time || 'day', NIGHT = TM === 'night', DUSK = TM === 'dusk';
  const root = new THREE.Group(); root.name = 'vlsb_opus'; root.position.set(P0[0], 0, P0[1]); root.rotation.y = TH;
  const gb = new GB();
  const gnd = (u, v) => ctx.sampleGround(...toW(u, v));
  const gmin = (f, s0, s1, d = 1.2) => { let m = 1e9; for (let s = s0; s <= s1 + 0.01; s += Math.max(1, (s1 - s0) / 24)) { const p = P(f, Math.min(s, s1), 0, d); m = Math.min(m, gnd(p[0], p[2])); } return m; };

  // ---------------------------------------------------------------- box / quad helpers in a facade frame
  const SC = 0.25;   // world-tiled textures: 4 m per repeat
  // keys: {all, front (+n), back, left (-t side), right (+t side), top, bottom}; uvF: front uv rect or null (tiled); skip: {back, bottom, ...}
  function fbox(f, s0, s1, y0, y1, d0, d1, keys, uvF = null, skip = { bottom: true }) {
    if (typeof keys === 'string') keys = { all: keys };
    const K = (n) => keys[n] || keys.all;
    const p = (s, y, d) => P(f, s, y, d);
    if (!skip.front && K('front')) gb.quad(K('front'), p(s0, y0, d1), p(s1, y0, d1), p(s1, y1, d1), p(s0, y1, d1), uvF || [s0 * SC, y0 * SC, s1 * SC, y1 * SC]);
    if (!skip.back && K('back')) gb.quad(K('back'), p(s1, y0, d0), p(s0, y0, d0), p(s0, y1, d0), p(s1, y1, d0), [-s1 * SC, y0 * SC, -s0 * SC, y1 * SC]);
    if (!skip.left && K('left')) gb.quad(K('left'), p(s0, y0, d0), p(s0, y0, d1), p(s0, y1, d1), p(s0, y1, d0), [d0 * SC, y0 * SC, d1 * SC, y1 * SC]);
    if (!skip.right && K('right')) gb.quad(K('right'), p(s1, y0, d1), p(s1, y0, d0), p(s1, y1, d0), p(s1, y1, d1), [-d1 * SC, y0 * SC, -d0 * SC, y1 * SC]);
    if (!skip.top && K('top')) gb.quad(K('top'), p(s0, y1, d1), p(s1, y1, d1), p(s1, y1, d0), p(s0, y1, d0), [s0 * SC, d1 * SC, s1 * SC, d0 * SC]);
    if (!skip.bottom && K('bottom')) gb.quad(K('bottom'), p(s0, y0, d0), p(s1, y0, d0), p(s1, y0, d1), p(s0, y0, d1), [s0 * SC, d0 * SC, s1 * SC, d1 * SC]);
  }
  const fquad = (k, f, s0, s1, y0, y1, d, uv) => gb.quad(k, P(f, s0, y0, d), P(f, s1, y0, d), P(f, s1, y1, d), P(f, s0, y1, d), uv || [s0 * SC, y0 * SC, s1 * SC, y1 * SC]);
  const box = (u0, u1, y0, y1, v0, v1, keys, skip) => fbox(W0, u0, u1, y0, y1, v0, v1, keys, null, skip);
  const cyl = (k, u, v, y0, y1, r, seg = 12, uvRep = 1) => { const g = new THREE.CylinderGeometry(r, r, y1 - y0, seg, 1, true); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * uvRep); gb.addGeo(k, g, new THREE.Matrix4().makeTranslation(u, (y0 + y1) / 2, v)); };
  const poly = (k, pts, y, down = false) => {   // horizontal polygon (u, v) at height y, world-tiled UV
    const c = THREE.ShapeUtils.triangulateShape(pts.map(([u, v]) => new THREE.Vector2(u, v)), []);
    for (const [a, b, d] of c) { const A = [pts[a][0], y, pts[a][1]], B = [pts[b][0], y, pts[b][1]], D = [pts[d][0], y, pts[d][1]], uv = (q) => [q[0] * SC, q[2] * SC];
      const n = (B[2] - A[2]) * (D[0] - A[0]) - (B[0] - A[0]) * (D[2] - A[2]);   // >0: counter-clockwise seen from above
      if ((n > 0) !== down) gb.tri(k, A, B, D, uv(A), uv(B), uv(D)); else gb.tri(k, A, D, B, uv(A), uv(D), uv(B)); }
  };

  // ---------------------------------------------------------------- levels (G = grade at the wall foot on the long fronts)
  const G = 22.4, Y = (h) => G + h;
  const FLOOR = Y(1.5);                                 // main floor at the doors
  const H = { pl: 1.6, wb: 3.5, wt: 13.8, cap: 14.25, frz: 15.6, dent: 16.6, awb: 17.1, awt: 19.1, att: 19.6, band: 20.3, fret: 21.2, cor: 21.9, deck: 21.4, par: 22.25, mer: 23.1 };
  const PH = { top: 23.6, sb: 22.1, cor: 24.3, mer: 24.9 };   // pavilions
  const U0 = 0.4, U1 = 107.4, V0 = -0.55, V1 = 72.9, LL = U1 - U0, LE = V1 - V0;
  const PW = 18.5, PD = 15.9, EP = 3.0, NB = 15, B = (LL - 2 * PW - 2 * EP) / NB, PJ = 0.4, PIER = 1.75;
  const IN = 0.6;                                       // the cores stand this far behind the facade planes
  const FS = FR([U0, V1], [1, 0], [0, 1]), FN = FR([U1, V0], [-1, 0], [0, -1]), FE = FR([U1, V1], [0, -1], [1, 0]), FWf = FR([U0, V0], [0, 1], [-1, 0]);

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const EI = NIGHT ? 1.25 : DUSK ? 0.6 : 0;
  const rep = (t, a, b) => { t.repeat.set(a, b); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.9, ...o });
  const glass = (map, emap, extra = {}) => std({ map, roughness: 0.25, metalness: 0.2, envMap: env, envMapIntensity: 0.6, ...(emap && EI ? { emissive: 0xffffff, emissiveMap: emap, emissiveIntensity: EI } : {}), ...extra });
  const tp = (name, color) => { const t = ctx.texPair(name); for (const k of [t.albedo, t.normal]) { k.repeat.set(1, 1); k.wrapS = k.wrapT = THREE.RepeatWrapping; } return std({ map: t.albedo, normalMap: t.normal, color }); };
  const lit = (o) => (EI ? { emissive: 0xffd49a, emissiveIntensity: EI * 0.9, ...o } : o);
  const mats = {
    wall: std({ map: T.concreteTex('#e6e2d6') }),
    flute: std({ map: T.fluteTex() }), cap: std({ map: T.capitalTex() }),
    frieze: std({ map: T.bayFriezeTex() }), dentil: std({ map: rep(T.dentilTex(), 1, 1) }), fret: std({ map: T.fretTex() }), meander: std({ map: T.meanderTex() }),
    roundel: std({ map: T.roundelAtlasTex() }),
    merlon: std({ map: T.merlonTex(), alphaTest: 0.5, side: THREE.DoubleSide }), stepb: std({ map: T.stepBracketTex() }),
    griffin: std({ map: T.griffinTex(), alphaTest: 0.5 }), wingdisc: std({ map: T.wingDiscTex(), alphaTest: 0.5 }),
    wframe: std({ map: T.winFrameTex(), alphaTest: 0.5 }),
    tallA: glass(T.tallWinTex(false, 3), T.tallWinTex(true, 3)), tallB: glass(T.tallWinTex(false, 7), T.tallWinTex(true, 7)),
    attic: glass(T.smallWindowTex({ seed: 5, cols: 3, rows: 3 }), T.smallWindowTex({ lit: true, seed: 6, cols: 3, rows: 3 })),
    lattice: std({ map: T.latticeTex(false), roughness: 0.5, metalness: 0.4, envMap: env, envMapIntensity: 0.3, ...(EI ? { emissive: 0xffffff, emissiveMap: T.latticeTex(true), emissiveIntensity: EI * 0.8 } : {}) }),
    door: glass(T.doorTex(false), T.doorTex(true)),
    basewin: std({ color: 0x2a2f33, roughness: 0.4 }), slit: std({ color: 0x30363a, roughness: 0.4 }),
    bronze: std({ color: 0x3a3632, roughness: 0.45, metalness: 0.6, envMap: env }),
    court: std({ map: rep(T.courtWallTex(false), 4 / 6.4, 4 / 7.4), ...(EI ? { emissive: 0xffffff, emissiveMap: rep(T.courtWallTex(true), 4 / 6.4, 4 / 7.4), emissiveIntensity: EI } : {}) }),
    pale: std({ map: rep(T.paleWallTex(false), 4 / 6.4, 4 / 7.4), ...(EI ? { emissive: 0xffffff, emissiveMap: rep(T.paleWallTex(true), 4 / 6.4, 4 / 7.4), emissiveIntensity: EI } : {}) }),
    arch: std({ map: T.archWinTex(false), ...(EI ? { emissive: 0xffffff, emissiveMap: T.archWinTex(true), emissiveIntensity: EI } : {}) }),
    louvre: std({ map: T.louvreTex(), metalness: 0.3 }), screen: std({ map: T.screenTex() }),
    roof: tp('flat_gravel_roof', 0xb9b5ac), mroof: std({ color: 0xd9dbd8, roughness: 0.7 }), mech: std({ color: 0xd0d0cb, roughness: 0.6 }),
    steel: std({ color: 0xb4b8ba, roughness: 0.35, metalness: 0.8, envMap: env }), fan: std({ color: 0x3a3d40, roughness: 0.6 }),
    step: tp('light_concrete', 0xd2cdc1), pavers: tp('light_concrete', 0xa9a69e), soil: std({ color: 0x5f6b3a }),
    plate: std({ map: T.plateTex('THE  LIFE  SCIENCES', { w: 2048, h: 140, ornaments: true, bg: '#e2ded1' }) }),
    plateCS: std({ map: T.plateTex('CHAN SHUN AUDITORIUM', { w: 1024, h: 110, ornaments: false, bg: '#e2ded1', font: '600 60px "Trajan Pro","Times New Roman",Georgia,serif' }) }),
    sky: std({ map: rep(T.gridGlassTex(), 1, 1), transparent: true, opacity: 0.9, roughness: 0.15, metalness: 0.3, envMap: env, depthWrite: false, side: THREE.DoubleSide }),
    agl: std({ map: rep(T.gridGlassTex(), 1, 1), transparent: true, opacity: 0.55, roughness: 0.1, metalness: 0.2, envMap: env, envMapIntensity: 0.8, depthWrite: false, side: THREE.DoubleSide }),
    afloor: std({ map: T.floorTex(), roughness: 0.5, ...(EI ? { emissive: 0xffe2b0, emissiveIntensity: EI * 0.25 } : {}) }),
    aint: std({ color: 0xe9e2d2, ...(EI ? { emissive: 0xffdca0, emissiveIntensity: EI * 0.55 } : { emissive: 0x332a1c, emissiveIntensity: 0.6 }) }),
    white: std({ color: 0xf0eee8, roughness: 0.6 }),
  };
  const names = {};
  const nameMat = (txt) => names[txt] || (mats['n_' + txt] = names[txt] = std({ map: T.plateTex(txt, { w: 1024, h: 110, ornaments: false, bg: '#e2ded1', font: '600 78px "Trajan Pro","Times New Roman",Georgia,serif' }) }), names[txt]);

  // ---------------------------------------------------------------- shared facade strips
  // the upper zone over [s0, s1] of a front: frieze (or plain), dentils, attic wall (windows supplied by caller), key band, cornice, parapet, merlons
  function upperZone(f, s0, s1, { frieze = true, atticWall = true, merlons = true, mer0 = 0 } = {}) {
    fbox(f, s0, s1, Y(H.wt), Y(H.cap), -IN, -0.05, 'wall');
    if (frieze) fbox(f, s0, s1, Y(H.cap), Y(H.frz), -IN, 0.05, { all: 'wall', front: 'frieze' }, [(s0 - mer0) / B, 0, (s1 - mer0) / B, 1]);
    fbox(f, s0, s1, Y(H.frz), Y(H.dent), -IN, 0.42, { all: 'wall', front: 'dentil', bottom: 'wall' }, [s0 * 2, 0, s1 * 2, 1], {});
    if (atticWall) fbox(f, s0, s1, Y(H.dent), Y(H.att), -IN, 0, 'wall');
    fbox(f, s0, s1, Y(H.att), Y(H.band), -IN, 0.08, 'wall');
    fbox(f, s0, s1, Y(H.band), Y(H.fret), -IN, 0.14, { all: 'wall', front: 'fret' }, [s0 / (B / 2), 0, s1 / (B / 2), 1]);
    fbox(f, s0, s1, Y(H.fret), Y(H.cor), -IN, 0.5, { all: 'wall', bottom: 'wall' }, null, {});
    fbox(f, s0, s1, Y(H.deck), Y(H.par), -IN - 0.35, 0.3, 'wall', null, { bottom: true });
    if (merlons) for (let s = mer0 + B / 4; s < s1 - 0.2; s += B / 2) if (s > s0 + 0.2) fquad('merlon', f, s - 0.34, s + 0.34, Y(H.par) - 0.05, Y(H.mer), 0.12, [0, 0, 1, 1]);
  }
  // plinth with the wave band, from below the ground to the floor line
  function plinth(f, s0, s1, d1 = 0.35, sk = {}) {
    const y0 = gmin(f, s0, s1) - 0.6;
    fbox(f, s0, s1, y0, Y(H.pl), -IN, d1, 'wall', null, { back: true, bottom: true, ...sk });
    fbox(f, s0, s1, Y(1.38), Y(1.62), d1 - 0.05, d1 + 0.04, { all: 'wall', front: 'meander' }, [s0 / 2, 0, s1 / 2, 1], { back: true, bottom: true, ...sk });
  }

  // ---------------------------------------------------------------- the long fronts (north and south)
  let roundelN = 0;
  function longFront(f, { north }) {
    const sA = PW, sB = LL - PW, sb0 = PW + EP, cz = LL / 2 - 1.5 * B - 0.4, cz1 = LL / 2 + 1.5 * B + 0.4;
    plinth(f, sA, cz); plinth(f, cz1, sB);
    // end piers (plain) between the pavilions and the first and last bays
    for (const [a, b] of [[sA, sb0 - PIER / 2], [sB - EP + PIER / 2, sB]]) fbox(f, a, b, Y(H.pl), Y(H.wt), -IN, 0.3, 'wall', null, { bottom: true, back: true });
    for (let k = 0; k <= NB; k++) {   // piers with fluted fronts and capitals
      const c = sb0 + k * B, a = Math.max(c - PIER / 2, sb0 - PIER / 2), b = c + PIER / 2;
      fbox(f, a, b, Y(1.45), Y(H.wt), -IN, 0.3, { all: 'wall', front: 'flute' }, [0, 0, 1, 1], { bottom: true, back: true });
      fbox(f, a - 0.05, b + 0.05, Y(H.wt), Y(H.cap), -IN, 0.38, { all: 'wall', front: 'cap' }, [0, 0, 1, 1], { bottom: true, back: true });
    }
    const gwin = gmin(f, sA, sB, 0.8);
    for (let i = 0; i < NB; i++) {
      const w0 = sb0 + i * B + PIER / 2, w1 = sb0 + (i + 1) * B - PIER / 2, c = (w0 + w1) / 2, door = i >= 6 && i <= 8;
      // basement window
      const gl = gmin(f, w0, w1, 0.8);
      if (gl < Y(0.9)) fquad('basewin', f, c - 0.55, c + 0.55, Math.max(Y(0.25), gl + 0.05), Y(1.2), 0.36, [0, 0, 1, 1]);
      if (door) {
        fquad('door', f, w0, w1, FLOOR, Y(4.6), -0.45, [0, 0, 1, 1]);
        fquad('lattice', f, w0, w1, Y(4.6), Y(H.wt), -0.45, [0, 0, (w1 - w0) / 1.0, (H.wt - 4.6) / 1.25]);
        fbox(f, w0 - 0.1, w1 + 0.1, Y(4.75), Y(5.1), -0.45, 1.0, 'bronze', null, {});   // metal canopy over the door
        fbox(f, w0, w1, gwin - 0.3, FLOOR, -IN, -0.45, { all: 'step' }, null, { bottom: true });   // door sill / threshold
      } else {
        fbox(f, w0, w1, Y(H.pl), Y(H.wb), -IN, 0, { all: 'wall', front: 'roundel' }, [((roundelN++) % 6) / 6, 0, (((roundelN - 1) % 6) + 1) / 6, 1], { bottom: true, back: true });
        fquad((i % 2) ? 'tallA' : 'tallB', f, w0, w1, Y(H.wb), Y(H.wt), -0.45, (i % 4 < 2) ? [0, 0, 1, 1] : [1, 0, 0, 1]);
      }
      // attic window with its eared surround
      const a0 = c - 1.0, a1 = c + 1.0;
      fquad('attic', f, a0, a1, Y(H.awb), Y(H.awt), -0.25, (i % 2) ? [0, 0, 1, 1] : [1, 0, 0, 1]);
      fquad('wframe', f, a0 - 0.28, a1 + 0.28, Y(H.awb) - 0.3, Y(H.awt) + 0.28, 0.07, [0, 0, 1, 1]);
      fbox(f, a0, a1, Y(H.awb) - 0.12, Y(H.awb), -0.25, 0.05, 'wall', null, { back: true, bottom: true });   // sill
      // attic wall between the windows (the attic window reveals are its sides)
      const n0 = i === 0 ? sA : c - B / 2, n1 = i === NB - 1 ? sB : c + B / 2;
      fbox(f, n0, a0, Y(H.awb), Y(H.awt), -IN, 0, 'wall', null, { back: true, bottom: true });
      fbox(f, a1, n1, Y(H.awb), Y(H.awt), -IN, 0, 'wall', null, { back: true, bottom: true });
    }
    upperZone(f, sA, sB, { atticWall: false, mer0: sb0 });
    fbox(f, sA, sB, Y(H.dent), Y(H.awb), -IN, 0, 'wall', null, { back: true, bottom: true });
    fbox(f, sA, sB, Y(H.awt), Y(H.att), -IN, 0, 'wall', null, { back: true, bottom: true });
    // the inscription over the three centre bays
    const i0 = sb0 + 6 * B - 0.6, i1 = sb0 + 9 * B + 0.6;
    fquad('plate', f, i0, i1, Y(H.cap) + 0.2, Y(H.frz) - 0.2, 0.07, [0, 0, 1, 1]);
    // pavilions at both ends
    pavilionFace(f, 0, PW, true, north ? null : null, LL);
    pavilionFace(f, LL - PW, LL, false, north ? 'PSYCHOLOGY' : 'BACTERIOLOGY', LL);
  }

  // ---------------------------------------------------------------- pavilion faces (long and end faces)
  // [s0, s1] along f; cornerFirst: the outer corner is at s0 (else at s1). The face stands PJ proud of the main plane.
  function pavilionFace(f, s0, s1, cornerFirst, name, Lf) {
    const w = s1 - s0, cp = w > 17 ? 3.5 : 3.0, ip = w > 17 ? 4.0 : 3.5, lw = w - cp - ip;
    const e0 = cornerFirst ? s0 - PJ : s0, e1 = cornerFirst ? s1 : s1 + PJ;     // the outer corner wraps round the projection
    const l0 = cornerFirst ? s0 + cp : s0 + ip, l1 = l0 + lw;                    // loggia
    const DB = -1.8;
    const cs = cornerFirst ? { left: true } : { right: true };   // the corner-side end faces would lie in the other face's plane
    plinth(f, cornerFirst ? e0 - 0.35 : e0, cornerFirst ? e1 : e1 + 0.35, PJ + 0.35, cs);
    // piers either side of the loggia, rising to the top band
    for (const [a, b] of [[e0, l0], [l1, e1]]) {
      fbox(f, a, b, Y(H.pl), Y(PH.top), DB, PJ, 'wall', null, { back: true, bottom: true, ...((cornerFirst ? a === e0 : b === e1) ? cs : {}) });
      const c = (a + b) / 2 + (a === e0 && cornerFirst ? PJ / 2 : 0) - (b === e1 && !cornerFirst ? PJ / 2 : 0);
      fquad('slit', f, c - 0.18, c + 0.18, Y(4.2), Y(12.6), PJ + 0.01, [0, 0, 1, 1]);
    }
    // loggia: back wall with three lattice windows, two fluted columns in antis
    const ant = 0.8, cw = 1.0, ow = (lw - 2 * ant - 2 * cw) / 3;
    fbox(f, l0, l1, Y(H.pl), Y(H.wt), DB, -1.6, 'wall', null, { back: true, bottom: true });
    fbox(f, l0, l1, Y(1.3), Y(H.pl), -1.6, PJ + 0.2, { all: 'wall', top: 'step' }, null, { back: true, bottom: true });
    for (const a of [l0, l1 - ant]) fbox(f, a, a + ant, Y(H.pl), Y(H.wt), -1.6, PJ - 0.05, { all: 'wall', front: 'flute' }, [0, 0, 1, 1], { back: true, bottom: true });
    for (let k = 0; k < 3; k++) { const a = l0 + ant + k * (ow + cw); fquad('lattice', f, a, a + ow, Y(2.2), Y(H.wt) - 0.1, -1.58, [a / 1.2, 0, (a + ow) / 1.2, (H.wt - 2.3) / 1.2]); }
    for (let k = 1; k <= 2; k++) {
      const c = l0 + ant + k * ow + (k - 0.5) * cw, p = P(f, c, 0, -0.55);
      cyl('flute', p[0], p[2], Y(H.pl), Y(13.3), cw / 2, 16, 4);
      box(p[0] - 0.62, p[0] + 0.62, Y(13.3), Y(H.wt), p[2] - 0.62, p[2] + 0.62, { all: 'cap', top: 'wall' });
      box(p[0] - 0.6, p[0] + 0.6, Y(H.pl), Y(H.pl + 0.35), p[2] - 0.6, p[2] + 0.6, 'wall');
    }
    // entablature over the loggia and the attic: name, griffins, stepped brackets, cornice, merlons
    fbox(f, l0, l1, Y(H.wt), Y(H.cap), DB, PJ, 'wall', null, { back: true });
    fbox(f, l0, l1, Y(H.cap), Y(H.frz), DB, PJ + 0.04, { all: 'wall', front: 'frieze' }, [0, 0, lw / B, 1], { back: true, bottom: true });
    fbox(f, cornerFirst ? e0 - 0.4 : e0, cornerFirst ? e1 : e1 + 0.4, Y(H.frz), Y(H.dent), DB, PJ + 0.4, { all: 'wall', front: 'dentil' }, [e0 * 2, 0, e1 * 2, 1], { back: true, ...cs });
    fbox(f, l0, l1, Y(H.dent), Y(PH.top), DB, PJ, 'wall', null, { back: true, bottom: true });
    if (name) { nameMat(name); const nw = Math.min(lw - 1.2, 0.62 * name.length + 1.0); fquad('n_' + name, f, (l0 + l1) / 2 - nw / 2, (l0 + l1) / 2 + nw / 2, Y(19.0), Y(20.1), PJ + 0.02, [0, 0, 1, 1]); }
    for (const c of [l0 + 0.4, l1 - 0.4]) fquad('griffin', f, c - 0.85, c + 0.85, Y(16.75), Y(18.45), PJ + 0.03, c < (l0 + l1) / 2 ? [1, 0, 0, 1] : [0, 0, 1, 1]);
    fquad('stepb', f, e0, e1, Y(PH.sb), Y(PH.top), PJ + 0.02, [e0 / 1.5, 0, e1 / 1.5, 1]);
    fbox(f, e0 - (cornerFirst ? 0.38 : 0), e1 + (cornerFirst ? 0 : 0.38), Y(PH.top), Y(PH.cor), DB, PJ + 0.38, 'wall', null, { back: true, ...cs });
    for (let s = e0 + 0.6; s < e1 - 0.3; s += 1.5) fbox(f, s, s + 0.55, Y(PH.cor), Y(PH.mer), PJ - 0.2, PJ + 0.25, 'wall', null, { bottom: true });
    void Lf;
  }

  // ---------------------------------------------------------------- the end fronts (east and west): pavilions + attic over the wing
  function endFront(f, wingTop, nameA, nameB) {
    const sA = PD, sB = LE - PD;
    fbox(f, sA, sB, wingTop - 1.0, Y(H.wt), -IN, 0, 'wall', null, { back: true, bottom: true });
    upperZone(f, sA, sB, { frieze: true, atticWall: false, mer0: sA });
    const n = 16, wN = (sB - sA) / n;
    fquad('arch', f, sA, sB, Y(H.dent), Y(H.att), 0.01, [0, 0, n, 1]);
    fbox(f, sA, sB, Y(H.dent), Y(H.att), -IN, 0, 'wall', null, { back: true, bottom: true, front: true });
    void wN;
    pavilionFace(f, 0, PD, true, nameA, LE);
    pavilionFace(f, LE - PD, LE, false, nameB, LE);
  }

  // ---------------------------------------------------------------- cores: ranges, pavilions, spine, infills
  const CF = Y(1.0);                                    // court floor slab underside
  const CT = Y(1.55);                                   // court floor
  // (the range cores stop short of the pavilion loggias; the pavilion cores stand behind the loggias' back walls)
  box(15.3, 92.5, CF, Y(H.deck), V0 + IN, 13.0, { all: 'wall', top: 'roof', front: 'court' }, { bottom: true, left: true, right: true });   // north range
  box(15.3, 92.5, CF, Y(H.deck), 52.4, V1 - IN, { all: 'wall', top: 'roof', back: 'court' }, { bottom: true, left: true, right: true });    // south range
  box(86.8, U1 - IN, CF, Y(H.deck), 12.6, 60.3, { all: 'wall', top: 'roof', left: 'court' }, { bottom: true, front: true, back: true });   // east range
  box(U0 + IN, 22.0, CF, Y(H.deck), 12.6, 60.3, { all: 'wall', top: 'roof', right: 'court' }, { bottom: true, front: true, back: true });  // west range
  for (const [west, north] of [[1, 1], [0, 1], [1, 0], [0, 0]]) {
    const a = west ? U0 + 1.85 : U1 - PW - 2.0, b = west ? U0 + PW + 2.0 : U1 - 1.85;
    const c = north ? V0 + 1.85 : V1 - PD - 2.0, d = north ? V0 + PD + 2.0 : V1 - 1.85; const v0 = north ? V0 - PJ : 0;
    box(a, b, Y(H.deck - 1), Y(PH.top), c, d, { all: 'wall', top: 'mroof' }, { bottom: true });
    // plant on the pavilion roofs: a low housing and the two steel stacks seen from the ground
    box(a + 2.5, b - 3.5, Y(PH.top), Y(PH.top + 1.6), c + 2.5, d - 3.0, { all: 'mech', top: 'mroof' });
    for (const k of [0, 1]) { const su = a + 3.0 + k * 2.2, sv = (c + d) / 2 + (v0 === V0 - PJ ? 3.5 : -3.5); cyl('steel', su, sv, Y(PH.top), Y(PH.top + 2.6), 0.42, 12); box(su - 0.5, su + 0.5, Y(PH.top + 2.6), Y(PH.top + 2.75), sv - 0.5, sv + 0.5, 'steel'); }
  }
  // the spine (1990s): pale walls with square windows, louvred plant at its top; the atrium between its two halves
  const SP = Y(24.6);
  for (const [a, b] of [[V0 + 3.0, V0 + 12.0], [V1 - 12.0, V1 - 3.0]]) {   // the louvred penthouses seen over both main doors
    const c = LL / 2 + U0;
    box(c - 6.2, c + 6.2, Y(H.deck), Y(26.0), a, b, { all: 'wall', top: 'roof' });
    for (const [v, sg] of [[a, -1], [b, 1]]) fquad('louvre', FR([sg > 0 ? c - 5.6 : c + 5.6, v + sg * 0.02], [sg > 0 ? 1 : -1, 0], [0, sg]), 0, 11.2, Y(23.4), Y(25.3), 0, [0, 0, 11.2, 1.9]);
    box(c - 6.35, c + 6.35, Y(26.0) - 0.05, Y(26.3), a - 0.15, b + 0.15, 'wall');
  }
  box(48.0, 61.0, CF, SP, 13.0, 26.0, { all: 'pale', top: 'roof', front: 'aint' }, { bottom: true });
  box(48.0, 61.0, CF, SP, 41.0, 52.4, { all: 'pale', top: 'roof', back: 'aint' }, { bottom: true });
  for (const [v, sgn] of [[13.0, -1], [52.4, 1]]) fquad('louvre', FR([sgn > 0 ? 48.6 : 60.4, v + sgn * 0.02], [sgn > 0 ? 1 : -1, 0], [0, sgn]), 0, 11.8, Y(22.4), Y(24.2), 0, [0, 0, 11.8, 1.8]);
  box(48.0, 61.0, SP - 0.3, SP + 0.6, 12.6, 13.0, 'wall'); box(48.0, 61.0, SP - 0.3, SP + 0.6, 52.4, 52.8, 'wall');
  // atrium (u 48.6-60.6, v 26-41): solid west wall, glazed east wall to the court, hipped glass roof
  box(48.0, 48.6, CF, SP, 26.0, 41.0, { all: 'pale', right: 'aint', top: 'roof' }, { bottom: true });
  for (const [a, b] of [[26.0, 29.5], [37.0, 41.0]]) { box(60.6, 61.0, CF, SP - 2.8, a, b, { all: 'pale', left: 'aint', top: 'roof' }, { bottom: true }); box(59.9, 60.4, SP - 2.8, SP, a, b, { all: 'pale', top: 'roof' }); box(59.9, 61.0, SP - 2.95, SP - 2.8, a, b, { all: 'pale', top: 'roof' }); }
  box(60.6, 61.0, Y(16.0), SP - 3.0, 29.5, 37.0, { all: 'pale', left: 'aint', top: 'roof' });
  fquad('agl', FR([61.02, 37.0], [0, -1], [1, 0]), 0, 7.5, CT, Y(16.0), 0, [0, CT / 1.5, 7.5 / 1.5, Y(16) / 1.5]);
  // c_ext4: a square grid of white mullions, six bays across (1.25 m), rows of ~1.3 m
  for (let k = 0; k <= 6; k++) { const v = 29.5 + k * 1.25; box(60.95, 61.12, CT, Y(16.0), v - 0.06, v + 0.06, 'white'); }
  for (let k = 0; k <= 8; k++) { const y = Y(5.6) + k * (Y(16.0) - Y(5.6)) / 8; box(60.95, 61.12, y - 0.07, y + 0.07, 29.5, 37.0, 'white'); }
  box(48.6, 60.6, CF, CT, 26.0, 41.0, { all: 'aint', top: 'afloor' });
  box(48.6, 50.5, SP - 0.4, SP, 26.0, 41.0, { all: 'aint', top: 'roof' }); box(50.5, 59.9, SP - 0.4, SP, 26.0, 29.7, { all: 'aint', top: 'roof' }); box(50.5, 59.9, SP - 0.4, SP, 36.8, 41.0, { all: 'aint', top: 'roof' });
  {   // the glass house on the spine roof over the atrium: vertical glazing, gable facing the court (photo c_ext4)
    const u0 = 50.5, u1 = 61.05, v0 = 29.7, v1 = 36.8, y0 = SP - 3.0, y1 = SP + 1.2, yr = SP + 4.6, vm = (v0 + v1) / 2;
    const g = (p) => [(p[0] + p[2]) / 1.2, p[1] / 1.2];
    const T3 = (a, b, c) => gb.tri('sky', a, b, c, g(a), g(b), g(c));
    const Q = (a, b, c, d) => { T3(a, b, c); T3(a, c, d); };
    Q([u1, y0, v1], [u1, y0, v0], [u1, y1, v0], [u1, y1, v1]); T3([u1, y1, v1], [u1, y1, v0], [u1, yr, vm]);   // east face + gable
    Q([u0, y1, v0], [u0, y1, v1], [u0, yr - 0.01, vm], [u0, yr, vm]); T3([u0, y1, v0], [u0, y1, v1], [u0, yr, vm]);
    Q([u0, y1, v1], [u1, y1, v1], [u1, yr, vm], [u0, yr, vm]); Q([u1, y1, v0], [u0, y1, v0], [u0, yr, vm], [u1, yr, vm]);
    Q([u0, SP, v1], [u1, SP, v1], [u1, y1, v1], [u0, y1, v1]); Q([u1, SP, v0], [u0, SP, v0], [u0, y1, v0], [u1, y1, v0]);
    const bar = (p, q) => { const gg = new THREE.CylinderGeometry(0.06, 0.06, 1, 5), dv = new THREE.Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]), L = dv.length(); gb.addGeo('white', gg, new THREE.Matrix4().compose(new THREE.Vector3((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dv.normalize()), new THREE.Vector3(1, L, 1))); };
    for (let k = 0; k <= 6; k++) { const v = v0 + (v1 - v0) * k / 6, yt = y1 + (yr - y1) * (1 - Math.abs(v - vm) / ((v1 - v0) / 2)); bar([u1 + 0.02, y0, v], [u1 + 0.02, yt, v]); }
    for (const y of [y0 + 1.4, y0 + 2.8, y1]) bar([u1 + 0.02, y, v0], [u1 + 0.02, y, v1]);
    bar([u1 + 0.02, y1, v0], [u1 + 0.02, yr, vm]); bar([u1 + 0.02, y1, v1], [u1 + 0.02, yr, vm]); bar([u0, yr, vm], [u1, yr, vm]);
    // top storey of the spine's court face: a recessed loggia with two round columns either side of the glass house
    // (c_ext4) the loggias are open to the sky behind, under a lintel level with the glass house's eaves; the outer parts of the
    // face rise a little higher
    for (const [a, b] of [[26.6, 29.6], [36.9, 39.9]]) {
      fquad('slit', FR([60.75, b], [0, -1], [1, 0]), 0, b - a, y0 + 0.2, SP + 0.4, 0, [0, 0, 1, 1]);
      for (const v of [a + 0.55, b - 0.55]) cyl('white', 60.65, v, y0 + 0.2, SP + 0.4, 0.38, 12);
      box(60.2, 61.0, SP + 0.4, y1, a, b, { all: 'pale', top: 'roof' }, { bottom: false });
    }
    for (const [a, b] of [[13.0, 26.0], [41.0, 52.4]]) box(60.4, 61.0, SP, y1 + 0.35, a, b, { all: 'pale', top: 'roof' }, { bottom: true });
    for (const [a, b] of [[26.0, 26.6], [39.9, 41.0]]) box(60.4, 61.0, SP - 2.8, y1 + 0.35, a, b, { all: 'pale', top: 'roof' }, { bottom: true });
  }
  // galleries along the atrium's west side, with glass balustrades, and the white spiral stair
  for (const y of [Y(6.5), Y(11.5), Y(16.5)]) {
    box(48.6, 51.6, y - 0.35, y, 26.6, 40.4, { all: 'white', top: 'afloor' });
    box(51.55, 51.65, y, y + 1.05, 26.6, 40.4, 'agl');
    box(51.5, 51.7, y + 1.0, y + 1.08, 26.6, 40.4, 'steel');
  }
  { const s = spiralStair(2.0, 1.2, Math.PI * 0.5, Math.PI * 1.9, CT, Y(6.5), 0.45, 32), m = new THREE.Matrix4().makeTranslation(53.8, 0, 38.2); gb.addGeo('white', s.white, m); gb.addGeo('steel', s.steel, m); }
  // the T. rex cast on its plinth (head north, broadside to the glass) and the Pteranodon flying over it
  // (rex.js: ~12 m long, hips 3.7 m; head to the south at v ~38, its right side and turned head towards the court glass, so from
  // the court it reads as in the photos: head on the left, tail on the right)
  { const rex = buildRex(), m = new THREE.Matrix4().makeTranslation(57.3, CT + 0.4, 32.8).multiply(new THREE.Matrix4().makeRotationY(-Math.PI / 2));
    for (const [k, g] of Object.entries(rex)) gb.addGeo({ steel: 'bronze', tooth: 'rexTooth', joint: 'boneDark', dark: 'boneHole' }[k] || 'bone', g, m);
    box(55.3, 59.3, CT, CT + 0.4, 29.0, 36.8, { all: 'plinth' });
    const pt = buildPteranodon(), pm = new THREE.Matrix4().makeTranslation(55.0, Y(13.5), 33.0).multiply(new THREE.Matrix4().makeRotationY(-0.6)).multiply(new THREE.Matrix4().makeRotationZ(0.08));
    for (const [k, g] of Object.entries(pt)) gb.addGeo(k === 'membrane' ? 'membrane' : k === 'tooth' ? 'white' : 'bone', g, pm);
  }
  mats.bone = std({ color: 0xb38858, roughness: 0.75, ...(EI ? { emissive: 0x2a1c10, emissiveIntensity: 1 } : {}) });
  mats.boneDark = std({ color: 0x6b4c31, roughness: 0.8, ...(EI ? { emissive: 0x1c120a, emissiveIntensity: 1 } : {}) });
  mats.boneHole = std({ color: 0x3a2717, roughness: 0.9 });
  mats.rexTooth = std({ color: 0xe0cfa8, roughness: 0.6 });
  mats.plinth = std({ color: 0xc9b089, roughness: 0.8 });
  mats.membrane = std({ color: 0x9c8466, roughness: 0.8, side: THREE.DoubleSide });
  // low glazed vestibule into the court in front of the atrium
  box(61.1, 64.4, CT, Y(5.6), 29.8, 36.7, { all: 'agl' }, { bottom: true });
  for (const [u, v] of [[64.4, 29.8], [64.4, 36.7], [64.4, 33.25]]) box(u - 0.08, u + 0.08, CT, Y(5.6), v - 0.08, v + 0.08, 'white');
  box(61.0, 64.5, Y(5.6), Y(5.85), 29.7, 36.8, 'white');
  // the infill blocks either side of the atrium (ochre to the court) with their pink louvred plant screens
  box(61.0, 74.8, CF, Y(16.5), 13.0, 25.7, { all: 'court', top: 'roof' }, { bottom: true, back: true });
  box(61.0, 73.5, CF, Y(16.5), 41.0, 52.4, { all: 'court', top: 'roof' }, { bottom: true, front: true });
  for (const [a, b, c, d] of [[62.5, 73.3, 14.5, 24.2], [62.5, 72.0, 42.5, 51.0]]) box(a, b, Y(16.5), Y(19.2), c, d, { all: 'screen', top: 'roof' });
  // the filled-in west court: lower roof, plant, a skylight
  box(22.0, 48.0, CF, Y(17.0), 13.0, 52.4, { all: 'court', top: 'roof' }, { bottom: true });
  box(26.0, 35.5, Y(17.0), Y(20.4), 15.0, 23.5, { all: 'mech', top: 'mroof' });
  box(28.0, 44.0, Y(17.0), Y(19.8), 43.5, 50.5, { all: 'mech', top: 'mroof' });
  box(30.0, 46.0, Y(17.0), Y(17.9), 31.0, 33.0, { all: 'white', top: 'sky' });
  box(38.5, 46.5, Y(17.0), Y(20.0), 16.0, 26.0, { all: 'pale', top: 'roof' });
  // plant on the west range roof: cooling towers, a long penthouse
  box(4.0, 12.0, Y(H.deck), Y(H.deck + 3.2), 17.0, 25.0, { all: 'mech', top: 'fan' });
  for (const [u, v] of [[6, 19], [10, 19], [6, 23], [10, 23]]) cyl('fan', u, v, Y(H.deck + 3.2), Y(H.deck + 3.5), 1.5, 14);
  box(13.0, 20.5, Y(H.deck), Y(H.deck + 3.0), 19.0, 44.0, { all: 'mech', top: 'mroof' });
  box(88.5, 92.0, Y(H.deck), Y(H.deck + 1.2), 16.0, 18.5, 'mech'); box(91.0, 95.0, Y(H.deck), Y(H.deck + 1.2), 47.0, 50.0, 'mech');
  // the court: paving, three round planters
  poly('pavers', HOLE.map(([u, v]) => [u, v]), CT);
  for (const [u, v] of [[80.5, 20.0], [80.0, 33.0], [80.5, 45.5]]) { cyl('wall', u, v, CT, CT + 0.5, 1.7, 18); poly('soil', Array.from({ length: 14 }, (_, i) => [u + 1.6 * Math.cos(i / 14 * 6.283), v + 1.6 * Math.sin(i / 14 * 6.283)]), CT + 0.45); }

  // ---------------------------------------------------------------- the four fronts
  longFront(FS, { north: false });
  longFront(FN, { north: true });
  const EW_TOP = Y(14.4);   // east wing cornice top (photo c_ext2: 11 m over the portico floor)
  endFront(FE, EW_TOP, 'ZOOLOGY', 'BOTANY');
  endFront(FWf, Y(13.0), null, null);

  // ---------------------------------------------------------------- the east wing (Chan Shun Auditorium)
  {
    const fg = gnd(131.5, 35.75), PF = +(fg + 0.16 * Math.max(3, Math.round((Y(4.0) - fg) / 0.16))).toFixed(2);   // portico floor
    const cr = (a, b, c, n) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return [a[0] * (1 - t) * (1 - t) + 2 * b[0] * t * (1 - t) + c[0] * t * t, a[1] * (1 - t) * (1 - t) + 2 * b[1] * t * (1 - t) + c[1] * t * t]; });
    const north = [[U1, 15.35], [125.6, 15.35], ...cr([125.7, 19.5], [126.0, 28.6], [128.5, 31.2], 8)];
    const south = [...cr([128.5, 40.3], [126.0, 42.9], [126.2, 52.0], 8), [126.2, 57.1], [U1, 57.1]];
    const path = [...north, ...south];
    const WT = EW_TOP - 0.6, wb = Y(5.5), wt = Y(12.0);
    // walls segment by segment; tall windows placed by arc length on each half (two on each curved wall by the portico)
    const wingCtr = [117, 36];
    const half = (pts, winS) => {
      let S = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
        const nA = [-t[1], t[0]], mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const fwd = (mid[0] - wingCtr[0]) * nA[0] + (mid[1] - wingCtr[1]) * nA[1] > 0;
        const F2 = fwd ? FR(a, t, nA) : FR(b, [-t[0], -t[1]], [t[1], -t[0]]);
        const loc = (Sw) => (fwd ? Sw - S : L - (Sw - S));
        const y0 = Math.min(gnd(...[P(F2, 0, 0, 1)[0], P(F2, 0, 0, 1)[2]]), gnd(...[P(F2, L, 0, 1)[0], P(F2, L, 0, 1)[2]])) - 0.6;
        fbox(F2, 0, L, y0, WT, -0.6, 0, { all: 'wall' }, null, { back: true, bottom: true });
        fbox(F2, -0.03, L + 0.03, y0, Y(3.0), 0, 0.3, 'wall', null, { back: true, bottom: true });
        fbox(F2, -0.03, L + 0.03, Y(2.85), Y(3.1), 0.28, 0.36, { all: 'wall', front: 'meander' }, [0, 0, L / 2, 1], { back: true, bottom: true });
        fbox(F2, -0.03, L + 0.03, Y(12.1), Y(13.2), 0, 0.08, { all: 'wall', front: 'frieze' }, [0, 0, L / B, 1], { back: true, bottom: true });
        fbox(F2, -0.05, L + 0.05, Y(13.2), EW_TOP - 0.2, 0, 0.42, { all: 'wall', front: 'dentil', bottom: 'wall' }, [0, 0, L * 2, 1], { back: true });
        fbox(F2, -0.05, L + 0.05, EW_TOP - 0.2, EW_TOP + 0.15, -0.3, 0.2, 'wall', null, { back: true, bottom: true });
        for (const Sw of winS) if (Sw >= S && Sw < S + L) {
          const c = loc(Sw), s0 = c - 0.85, s1 = c + 0.85, rv = Math.round(Sw * 7) % 6;
          fquad('tallA', F2, s0, s1, wb, wt, 0.02, [0, 0, 1, 1]);
          fquad('roundel', F2, s0 - 0.45, s1 + 0.45, Y(4.0), Y(5.5), 0.02, [rv / 6, 0, (rv + 1) / 6, 1]);
          for (const s of [s0 - 0.5, s1 + 0.05]) fbox(F2, s, s + 0.45, Y(3.0), Y(12.1), 0, 0.16, { all: 'wall', front: 'flute' }, [0, 0, 1, 1], { back: true, bottom: true });
        }
        S += L;
      }
      return S;
    };
    const lenN = north.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - north[i][0], p[1] - north[i][1]), 0);
    const lenS = south.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - south[i][0], p[1] - south[i][1]), 0);
    half(north, [4.5, 9.3, 14.1, lenN - 8.6, lenN - 4.4]);
    half(south, [4.4, 8.6, lenS - 14.1, lenS - 9.3, lenS - 4.5]);
    poly('roof', path.map(([u, v]) => [u - 0.0, v]), WT);
    // skylights on the auditorium roof (two bands of barrel lights, aerial)
    for (const v0 of [17.0, 50.0]) for (let k = 0; k < 4; k++) { const u = 110.0 + k * 3.6; box(u, u + 2.6, WT, WT + 0.7, v0, v0 + 5.0, { all: 'white', top: 'sky' }); }
    // portico (c_ext2, 29 px/m at the facade): 11.5 m wide, two 2.65 m antae, a 6.2 m opening with two fluted columns (1.2 m) in antis,
    // lattice over a 4 m glass door, entablature with the name plate and the winged disc, top 13.1 m over the floor
    const AT = Y(17.1), EB = AT - 4.0, VA = 30.0, VB = 41.5, VC = 35.75;
    for (const [v0, v1] of [[VA, 32.65], [38.85, VB]]) fbox(W0, 127.2, 130.0, gnd(130, (v0 + v1) / 2) - 0.6, EB, v0, v1, { all: 'wall', right: 'wall' });
    box(127.2, 130.15, EB, AT - 0.45, VA - 0.05, VB + 0.05, { all: 'wall', bottom: 'wall' }, {});
    box(127.1, 130.55, AT - 0.45, AT + 0.1, VA - 0.2, VB + 0.2, 'wall', {});
    const FP = FR([130.16, VB], [0, -1], [1, 0]);
    fquad('wingdisc', FP, VB - VC - 3.35, VB - VC + 3.35, AT - 2.6, AT - 0.86, 0.0, [0, 0, 1, 1]);
    fquad('plateCS', FP, VB - VC - 3.1, VB - VC + 3.1, AT - 3.75, AT - 2.9, 0.0, [0, 0, 1, 1]);
    const FD = FR([128.62, VC + 1.85], [0, -1], [1, 0]);
    fquad('lattice', FD, 0, 3.7, PF + 4.0, EB, 0, [0, 0, 3.7 / 1.0, (EB - PF - 4.0) / 1.25]);
    fquad('door', FD, 0, 3.7, PF, PF + 4.0, 0, [0, 0, 1, 1]);
    for (const v of [33.3, 38.2]) { cyl('flute', 129.4, v, PF, EB - 0.5, 0.6, 16, 4); box(128.75, 130.05, EB - 0.5, EB, v - 0.65, v + 0.65, 'cap'); }
    box(127.2, 130.0, PF - 0.3, PF, 32.65, 38.85, { all: 'wall', top: 'step' });
    // stair: seven risers between the antae's forward base blocks, the last two across the full width
    const nR = Math.round((PF - fg) / 0.16), rh = (PF - fg) / Math.max(1, nR), nU = Math.max(1, nR - 2), uC = 130.0 + nU * 0.34;
    for (let i = 0; i < nR; i++) { const w = i >= nU; box(130.0 + i * 0.34, 130.0 + (i + 1) * 0.34 + 0.02, fg - 0.5, PF - i * rh, w ? VA - 0.3 : 32.65, w ? VB + 0.3 : 38.85, { all: 'step' }, { bottom: true, left: i > 0 }); }
    for (const [v0, v1] of [[VA - 0.3, 32.65], [38.85, VB + 0.3]]) box(130.0, uC, fg - 0.5, PF + 0.15, v0, v1, { all: 'wall' }, { bottom: true });
    for (const v of [34.6, 36.9]) { const g = new THREE.CylinderGeometry(0.03, 0.03, 1, 5), a = new THREE.Vector3(130.2, PF + 0.95, v), b = new THREE.Vector3(130.0 + nR * 0.34, fg + 0.95, v), d = b.clone().sub(a); gb.addGeo('bronze', g, new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()), new THREE.Vector3(1, d.length(), 1))); }
    window.__vlsbPortico = { fg, PF, nR };
  }

  // ---------------------------------------------------------------- the west wing (lower, to Weill Hall)
  {
    const WT = Y(13.0);
    const fw = FR([-17.9, 15.4], [0, 1], [-1, 0]), L = 57.7 - 15.4;
    const y0 = gmin(fw, 0, L) - 0.6;
    fbox(fw, 0, L, y0, WT, -0.6, 0, 'wall', null, { back: true, bottom: true });
    fbox(fw, -0.3, L + 0.3, y0, Y(2.0), 0, 0.3, 'wall', null, { back: true, bottom: true });
    fbox(fw, -0.3, L + 0.3, Y(1.9), Y(2.1), 0.28, 0.36, { all: 'wall', front: 'meander' }, [0, 0, L / 2, 1], { back: true, bottom: true });
    for (let k = 0; k < 9; k++) { const c = 2.8 + k * (L - 5.6) / 8; if (Math.abs(c - (43.9 - 15.4)) < 2.2) { fquad('door', fw, c - 1.2, c + 1.2, Y(1.5), Y(4.4), 0.02, [0, 0, 1, 1]); continue; }
      fquad('tallB', fw, c - 0.85, c + 0.85, Y(3.8), Y(10.6), 0.02, [0, 0, 1, 1]); fquad('roundel', fw, c - 1.2, c + 1.2, Y(2.1), Y(3.7), 0.02, [(k % 6) / 6, 0, (k % 6 + 1) / 6, 1]);
      for (const s0 of [c - 1.4, c + 0.95]) fbox(fw, s0, s0 + 0.45, Y(2.0), Y(10.9), 0, 0.16, { all: 'wall', front: 'flute' }, [0, 0, 1, 1], { back: true, bottom: true }); }
    fbox(fw, -0.3, L + 0.3, Y(10.9), Y(12.2), 0, 0.08, { all: 'wall', front: 'frieze' }, [0, 0, L / B, 1], { back: true, bottom: true });
    fbox(fw, -0.35, L + 0.35, Y(12.2), WT + 0.4, 0, 0.42, { all: 'wall', front: 'dentil' }, [0, 0, L * 2, 1], { back: true });
    for (const [v, sg] of [[15.4, -1], [57.7, 1]]) { const fs = FR(sg > 0 ? [-17.9, v] : [U0, v], [sg > 0 ? 1 : -1, 0], [0, sg]); const l = U0 + 17.9; fbox(fs, 0, l, gmin(fs, 0, l) - 0.6, WT, -0.6, 0, 'wall', null, { back: true, bottom: true });
      for (let k = 0; k < 4; k++) { const c = 2.6 + k * 4.3; fquad('tallB', fs, c - 0.8, c + 0.8, Y(3.8), Y(10.6), 0.02, [0, 0, 1, 1]); }
      fbox(fs, 0, l, Y(12.2), WT + 0.4, 0, 0.42, { all: 'wall', front: 'dentil' }, [0, 0, l * 2, 1], { back: true }); }
    box(-17.9, U0, WT - 0.4, WT, 15.4, 57.7, { all: 'wall', top: 'roof' }, { bottom: true });
    box(-1.5, U0, WT, WT + 0.8, 16.0, 57.0, { all: 'white', top: 'sky' });                     // skylight slot along the range
    box(-16.5, -6.0, WT, WT + 2.4, 16.5, 25.0, { all: 'mech', top: 'mroof' }); box(-16.5, -6.0, WT, WT + 2.4, 47.5, 56.5, { all: 'mech', top: 'mroof' });
    // bridge to Weill Hall (second floor)
    box(-27.2, -17.9, Y(5.2), Y(9.3), 42.0, 45.8, { all: 'pale', top: 'roof', bottom: 'wall' }, {});
    for (const [v, sg] of [[42.0, -1], [45.8, 1]]) fquad('tallA', FR(sg > 0 ? [-27.2, v + 0.02] : [-17.9, v - 0.02], [sg > 0 ? 1 : -1, 0], [0, sg]), 0.5, 8.8, Y(6.0), Y(8.6), 0, [0, 0, 3, 0.35]);
  }

  // ---------------------------------------------------------------- the main stairs (north and south) to the three lattice doors
  function mainStair(f) {
    const c = LL / 2, w0 = c - 1.5 * B - 0.4, w1 = c + 1.5 * B + 0.4;
    const fg = gmin(f, c - 6, c + 6, 6.5), land = 2.2;
    const nR = Math.max(3, Math.round((FLOOR - fg) / 0.16)), rh = (FLOOR - fg) / nR, tr = 0.34;
    fbox(f, w0, w1, fg - 0.6, FLOOR, -0.45, land, { all: 'step', front: 'wall' }, null, { back: true, bottom: true });
    const s0 = c - 6.1, s1 = c + 6.1;
    for (let i = 0; i < nR - 1; i++) fbox(f, s0, s1, fg - 0.6, FLOOR - (i + 1) * rh, land + i * tr, land + (i + 1) * tr, { all: 'step' }, null, { back: true, bottom: true, left: true, right: true });
    const end = land + (nR - 1) * tr;
    for (const [a, b] of [[w0 - 1.9, s0], [s1, w1 + 1.9]]) {   // stepped cheek blocks
      fbox(f, a, b, fg - 0.6, FLOOR + 0.55, -0.4, land + 0.6, 'wall', null, { back: true, bottom: true });
      fbox(f, a + 0.3, b - 0.3, fg - 0.6, FLOOR - 0.1 - rh * (nR / 2), land + 0.6, end - 0.6, 'wall', null, { back: true, bottom: true });
      fbox(f, a + 0.5, b - 0.5, fg - 0.6, fg + 0.45, end - 0.6, end + 0.4, 'wall', null, { back: true, bottom: true });
    }
    for (const s of [c - 2.1, c + 2.1]) {   // two handrails splitting the flight
      const a = new THREE.Vector3(...P(f, s, FLOOR + 0.9, land - 0.2)), b = new THREE.Vector3(...P(f, s, fg + 0.9, end + 0.2)), d = b.clone().sub(a);
      gb.addGeo('bronze', new THREE.CylinderGeometry(0.03, 0.03, 1, 5), new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()), new THREE.Vector3(1, d.length(), 1)));
      for (const t of [0, 0.5, 1]) { const p = a.clone().lerp(b, t); cyl('bronze', p.x, p.z, p.y - 0.9, p.y, 0.025, 5); }
    }
    return { fg, nR };
  }
  const stN = mainStair(FN), stS = mainStair(FS);

  // ---------------------------------------------------------------- lights (dusk/night): the atrium and the two main doors
  if (EI) {
    const add = (u, y, v, c, i, d) => { const l = new THREE.PointLight(c, i, d, 2); l.position.set(u, y, v); root.add(l); };
    add(54.5, Y(9), 33.5, 0xffd7a0, NIGHT ? 40 : 18, 30);
    for (const f of [FN, FS]) { const p = P(f, LL / 2, Y(5.5), 3.0); add(p[0], p[1], p[2], 0xffcf8c, NIGHT ? 26 : 10, 18); }
  }

  const tris = gb.build(mats, root);
  window.__vlsbInfo = { triangles: Math.round(tris), ms: Math.round(performance.now() - t0), meshes: root.children.length, G, stairs: { N: stN, S: stS }, portico: window.__vlsbPortico };
  window.__vlsbCtx = ctx;
  console.log('[vlsb opus] triangles', Math.round(tris), 'meshes', root.children.length, 'ms', Math.round(performance.now() - t0));
  return root;
}
