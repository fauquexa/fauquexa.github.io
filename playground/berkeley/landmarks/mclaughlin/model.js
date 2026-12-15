// McLaughlin Hall (UC Berkeley College of Engineering, 1931, George Kelham) and the O'Brien Breezeway - hand-built landmark model.
// Built from photos and the Google / ESRI aerials (opus/refs/INDEX.md, opus/NOTES.md). Plan: OSM way 24025435, a 47.3 x 20.5 m
// rectangle turned 16.5 degrees off east-west; the breezeway is OSM way 109190447.
// Cream cast-stone ashlar on all sides, fluted corner pilasters, tall steel sash windows over two floors, a red-tile hipped roof with
// a flat deck in the middle. The east end is a taller pavilion: the temple front with two fluted columns in antis carrying an
// entablature cut with ENGINEERING, a pedimented centre window above, a low gable with a roundel, and a stepped attic block behind.
// The ground falls 7 m from the Mining Circle side (east, the entrance floor "level 2" at the top of the steps) to the Glade (west),
// where a basement floor and a door at grade come out.
// O'Brien Breezeway: the two-storey glazed link along the north side of the east end to O'Brien Hall.
import * as THREE from 'three';
import { Batcher, M, corinthianColumn } from '../doe/lib.js';
import { envGradient, envNight, rng } from '../doe/tex.js?v=2';
import { ashlarTex, sashTex, doorTex, inscriptionTex, roundelTex, curtainTex, roofDeckTex } from './tex.js?v=2';
import { splitTrees } from '../trees/model.js';
import { zbias } from '../trees/zbias.js';

// ------------------------------------------------------------------ plan: local frame at the north-west corner, x along the long side
// (east-north-east), z across (south-south-east), y absolute
const NW = [-133.7, -199.12];
const LEN = 47.27, DEP = 20.51;
const CO = 45.32 / LEN, SI = 13.45 / LEN;          // cos, sin of the 16.5 degree turn
const toW = (x, z) => [NW[0] + x * CO + z * SI, NW[1] - x * SI + z * CO];
const RECT = [[0, 0], [LEN, 0], [LEN, DEP], [0, DEP]];
const BRZ = { x0: 36.38, x1: 41.4, z0: -25.4, z1: 0 };          // the breezeway (local), up to O'Brien Hall's south wall
const PAVX = 33.27, PAVZ = 6.0;                                  // the east pavilion: x PAVX..LEN, z PAVZ..DEP
const off = (poly, d) => { const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length, cz = poly.reduce((s, p) => s + p[1], 0) / poly.length; return poly.map(([x, z]) => [x + Math.sign(x - cx) * d, z + Math.sign(z - cz) * d]); };
const W = (poly) => poly.map(([x, z]) => toW(x, z).map((v) => +v.toFixed(2)));
const BRZP = [[BRZ.x0, BRZ.z0], [BRZ.x1, BRZ.z0], [BRZ.x1, BRZ.z1], [BRZ.x0, BRZ.z1]];

export const footprint = W(off(RECT, 1.7));                     // the old block stood about 1 m outside the OSM outline
export const carveLayers = ['zone', 'props'];
export const carveAboveY = 42.5;
export const carveRegions = [
  { poly: W(RECT), aboveY: 42.5, layers: ['site'] },                                                // old paths under the building
  { poly: W([[LEN, 4.0], [LEN + 5.5, 4.0], [LEN + 5.5, DEP + 1.2], [LEN, DEP + 1.2]]), aboveY: 50.3, layers: ['zone', 'props'] },   // the old block's portico
  { poly: W([[LEN + 0.3, 8.0], [LEN + 6.0, 8.0], [LEN + 6.0, 18.5], [LEN + 0.3, 18.5]]), aboveY: 50.45, layers: ['site'] },   // the old portico steps
  { poly: W([[BRZ.x0 - 0.2, BRZ.z0 + 0.1], [BRZ.x1 + 0.3, BRZ.z0 + 0.1], [BRZ.x1 + 0.3, 0], [BRZ.x0 - 0.2, 0]]), aboveY: 49.0, layers: ['zone', 'props'] },
];

// ------------------------------------------------------------------ heights (absolute; see opus/NOTES.md)
const F2 = 51.8;                     // entrance floor at the top of the east steps ("level 2")
const EAVE = 65.3;                  // main cornice top
const PAVTOP = 67.9, APEX = 69.8, ATTIC = 70.9;
const ROOF0 = 65.5, PITCH = 0.33, RUN = 6.0, FLAT = ROOF0 + PITCH * RUN;     // tile slopes rise 2.4 m to the flat deck
const T_A = [47.3, 49.6];            // level 1 (basement) windows, where the ground is low enough
const T_T = [52.5, 60.0];            // the tall windows of levels 2-3
const T_4 = [61.5, 63.4];            // level 4
const T_4P = [62.0, 63.6];           // level 4 on the pavilion
const WT = 0.5;                      // wall thickness in front of the dark core
const PIL = 1.8, PILP = 0.34;        // corner pilaster width, projection

// ------------------------------------------------------------------ trees: hide the old trees that clip the building
const inPoly = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const segDist = (p, x, z) => { let m = 1e9; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); m = Math.min(m, Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz)); } return m; };
const SOLIDS = [W(off(RECT, 0.6)), W(BRZP), W([[LEN, 4.3], [LEN + 6.0, 4.3], [LEN + 6.0, 15.2], [LEN, 15.2]])];   // walls (cornice) and the east steps
function clipping(treesRoot, margin = 0.4) {
  const all = SOLIDS.flat(), box = [Math.min(...all.map((p) => p[0])) - 20, Math.max(...all.map((p) => p[0])) + 20, Math.min(...all.map((p) => p[1])) - 20, Math.max(...all.map((p) => p[1])) + 20];
  const { meshes, trees } = splitTrees(treesRoot, box), bad = [];
  for (const t of trees) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const { mesh, id } of t.parts) { const s = mesh.comps.get(id); x0 = Math.min(x0, s.mn[0]); x1 = Math.max(x1, s.mx[0]); z0 = Math.min(z0, s.mn[2]); z1 = Math.max(z1, s.mx[2]); }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, r = Math.max(x1 - x0, z1 - z0) / 2 * 0.9;
    if (!isFinite(r) || cx < box[0] || cx > box[1] || cz < box[2] || cz > box[3]) continue;
    if (SOLIDS.some((p) => inPoly(p, cx, cz) || inPoly(p, t.x, t.z) || segDist(p, cx, cz) < r + margin || segDist(p, t.x, t.z) < 1.2)) bad.push(t);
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
  if (typeof window !== 'undefined') window.__mclTrees = { before: first.bad.length, after, at: first.bad.map((t) => [+t.x.toFixed(1), +t.z.toFixed(1)]) };
  console.log('[mclaughlin] trees clipping before', first.bad.length, 'after', after);
  return first.bad.length;
}

// ------------------------------------------------------------------ build
export async function build(THREE_, ctx) {
  const T = ctx.time || 'day', NIGHT = T === 'night', DUSK = T === 'dusk';
  const root = new THREE.Group(); root.name = 'mclaughlin';
  const bldg = new THREE.Group(); bldg.position.set(NW[0], 0, NW[1]); bldg.rotation.y = Math.atan2(SI, CO); root.add(bldg);
  const B = new Batcher(), R = rng(1931);
  const gL = (x, z) => ctx.sampleGround(...toW(x, z));
  const mul = (A, Bm) => new THREE.Matrix4().multiplyMatrices(A, Bm);

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const LIFT = NIGHT ? 0 : DUSK ? 0.08 : 0.26, WARM = 0x4a463e;
  const rep = (t, r) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(r, r); return t; };
  const tileT = ctx.texPair('terracotta_tile');
  const tileMap = rep(tileT.albedo.clone(), 1 / 2.2), tileNrm = rep(tileT.normal.clone(), 1 / 2.2);
  tileMap.needsUpdate = tileNrm.needsUpdate = true;
  const stone = (seed, base) => std({ map: rep(ashlarTex({ seed, base }), 1 / 4), color: 0xffffff, roughness: 0.85, emissive: WARM, emissiveIntensity: LIFT });
  const mats = {
    wall: stone(3, [222, 218, 205]),
    pil: stone(5, [226, 222, 210]),
    col: std({ color: 0xe2ddcf, roughness: 0.8, side: THREE.DoubleSide, emissive: WARM, emissiveIntensity: LIFT }),
    base: stone(8, [204, 199, 186]),
    trim: std({ color: 0xdcd7c8, roughness: 0.82, emissive: WARM, emissiveIntensity: LIFT }),
    flute: std({ color: 0xc9c3b2, roughness: 0.85, emissive: WARM, emissiveIntensity: LIFT * 0.8 }),
    step: std({ color: 0xc4bfb1, roughness: 0.92, emissive: WARM, emissiveIntensity: LIFT }),
    tile: std({ map: tileMap, normalMap: tileNrm, color: 0xf2b89c, roughness: 0.8, side: THREE.DoubleSide }),
    tileEdge: std({ color: 0xa4482e, roughness: 0.8 }),
    deck: std({ map: rep(roofDeckTex(), 1 / 8), color: 0xffffff, roughness: 0.95 }),
    dark: std({ color: 0x1b1916, roughness: 0.95 }),
    metal: std({ color: 0x8d9294, roughness: 0.5, metalness: 0.5, envMap: env, envMapIntensity: 0.4 }),
    sash: std({ color: 0x3a2c21, roughness: 0.55, metalness: 0.35, envMap: env, envMapIntensity: 0.2 }),
    roofRed: std({ color: 0x8c5141, roughness: 0.92 }),
    awning: std({ color: 0x2c2a28, roughness: 0.85, side: THREE.DoubleSide }),
    rail: std({ color: 0x2b2f2e, roughness: 0.5, metalness: 0.5 }),
    mull: std({ color: 0x3e4447, roughness: 0.5, metalness: 0.5, envMap: env, envMapIntensity: 0.3 }),
    stucco: std({ color: 0xd9d2c2, roughness: 0.92, emissive: WARM, emissiveIntensity: LIFT }),
    green: std({ color: 0x5d7f6a, roughness: 0.6, metalness: 0.3 }),
    letters: std({ map: inscriptionTex('ENGINEERING'), transparent: true, alphaTest: 0.3, roughness: 0.9, depthWrite: false }),
    roundel: std({ map: roundelTex(), roughness: 0.85, emissive: WARM, emissiveIntensity: LIFT }),
  };
  const glassCache = new Map(), EI = NIGHT ? 1.4 : DUSK ? 1.05 : 0.03;
  const GL = { tall: [4, 12, 0.5, 0.5], tallp: [4, 13, 0.42, 0.42], centre: [5, 8, -1, -1], a: [3, 4, -1, -1], f4: [4, 3, -1, -1], f4c: [4, 3, -1, -1] };
  function glassKey(kind, lit) {
    const key = 'g_' + kind + (lit ? '_on' : '_off');
    if (!glassCache.has(key)) {
      let day, on;
      if (kind === 'door') { day = doorTex(); on = doorTex({ lit: true }); }
      else if (kind === 'curtain') { day = curtainTex({ bare: true }); on = curtainTex({ lit: true, bare: true }); }
      else { const [c, r, tr, bd] = GL[kind]; day = sashTex(c, r, { seed: 3, transom: tr, band: bd }); on = sashTex(c, r, { lit: true, seed: 9, transom: tr, band: bd }); }
      glassCache.set(key, std({ map: day, color: 0xffffff, metalness: 0.2, roughness: 0.22, envMap: env, envMapIntensity: kind === 'door' ? 0.15 : 0.4, emissive: lit ? 0xffffff : 0x000000, emissiveMap: on, emissiveIntensity: lit ? EI * (kind === 'door' ? 0.6 : 1) : 0 }));
    }
    mats[key] = glassCache.get(key); return key;
  }
  const glassK = (kind, p = 0.5) => glassKey(kind, R() < p);

  // ---------------------------------------------------------------- helpers (face frame: s along the face, y up, t outward)
  const ebox = (key, Fm, s0, s1, y0, y1, t0, t1) => { if (s1 - s0 < 1e-3 || y1 - y0 < 1e-3 || t1 - t0 < 1e-3) return; B.add(key, new THREE.BoxGeometry(s1 - s0, y1 - y0, t1 - t0), mul(Fm, M((s0 + s1) / 2, (y0 + y1) / 2, (t0 + t1) / 2))); };
  const lbox = (key, x0, x1, y0, y1, z0, z1) => B.box(key, x0, y0, z0, x1, y1, z1);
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
  const glass = (Fm, s0, s1, y0, y1, t, key) => B.add(key, new THREE.PlaneGeometry(s1 - s0, y1 - y0).translate((s0 + s1) / 2, (y0 + y1) / 2, t), Fm, { uv: false });
  // steel sash frames in depth: outer frame, the main mullions, transom / spandrel bars, a stone sill with a drip
  const FR = { tall: [4, 0.5], tallp: [4, 0.42], centre: [5, -1], a: [3, -1], f4: [4, -1], f4c: [4, -1] };
  function frameWin(Fm, s0, s1, y0, y1, t, kind) {
    const [cols, tb] = FR[kind] || [3, -1], fw = 0.075, a = t - 0.03, b = t + 0.07;
    ebox('sash', Fm, s0, s1, y1 - fw, y1, a, b); ebox('sash', Fm, s0, s1, y0, y0 + fw, a, b);
    ebox('sash', Fm, s0, s0 + fw, y0, y1, a, b); ebox('sash', Fm, s1 - fw, s1, y0, y1, a, b);
    for (let k = 1; k < cols; k++) { const c = s0 + (s1 - s0) * k / cols; ebox('sash', Fm, c - 0.03, c + 0.03, y0, y1, a, t + 0.05); }
    if (tb > 0) { const yb = y1 - tb * (y1 - y0); ebox('sash', Fm, s0, s1, yb - 0.22, yb + 0.22, a, b + 0.01); }   // spandrel where a floor passes
    ebox('trim', Fm, s0 - 0.12, s1 + 0.12, y0 - 0.18, y0 - 0.02, t - 0.02, 0.12);          // sill, projecting past the face
    ebox('trim', Fm, s0 - 0.12, s1 + 0.12, y0 - 0.24, y0 - 0.18, 0.02, 0.09);              // its drip
  }
  function poly(key, pts, uDir, vDir) {             // planar polygon in building-local coordinates, normal turned up / out
    const P = pts.map((p) => new THREE.Vector3(...p));
    const n = new THREE.Vector3().subVectors(P[1], P[0]).cross(new THREE.Vector3().subVectors(P[2], P[0]));
    if (n.y < 0) P.reverse();
    const pos = [], uv = [];
    for (let i = 1; i < P.length - 1; i++) for (const p of [P[0], P[i], P[i + 1]]) { pos.push(p.x, p.y, p.z); uv.push(p.dot(uDir), p.dot(vDir)); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
    B.add(key, g, null, { uv: false });
  }
  const frame = (a, d, n) => new THREE.Matrix4().makeBasis(new THREE.Vector3(d[0], 0, d[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(n[0], 0, n[1])).setPosition(a[0], 0, a[1]);
  const FACES = {
    S: { a: [0, DEP], d: [1, 0], n: [0, 1], L: LEN },
    E: { a: [LEN, DEP], d: [0, -1], n: [1, 0], L: DEP },
    N: { a: [LEN, 0], d: [-1, 0], n: [0, -1], L: LEN },
    W: { a: [0, 0], d: [0, 1], n: [-1, 0], L: DEP },
  };
  for (const f of Object.values(FACES)) f.Fm = frame(f.a, f.d, f.n);
  const at = (f, s, t) => [f.a[0] + f.d[0] * s + f.n[0] * t, f.a[1] + f.d[1] * s + f.n[1] * t];
  const gF = (f, s, t = 0.6) => gL(...at(f, s, t));
  const gMin = (f, s0, s1, t = 0.6) => { let m = 1e9; for (let k = 0; k <= 4; k++) m = Math.min(m, gF(f, s0 + (s1 - s0) * k / 4, t)); return m; };
  const gMax = (f, s0, s1, t = 0.6) => { let m = -1e9; for (let k = 0; k <= 4; k++) m = Math.max(m, gF(f, s0 + (s1 - s0) * k / 4, t)); return m; };

  let nWin = 0;
  const lights = [], info = {};

  // a fluted pilaster from the ground to its capital: plinth, shaft with ridges, a capital block with a small fan
  function pilaster(f, s0, s1, top) {
    const Fm = f.Fm, yb = gMin(f, s0, s1) - 0.6, w = s1 - s0, pb = Math.max(gMax(f, s0, s1) + 0.75, yb + 1.2);
    ebox('base', Fm, s0 - 0.04, s1 + 0.04, yb, pb, 0, PILP + 0.1);
    ebox('pil', Fm, s0, s1, pb, top - 0.75, 0, PILP);
    const nf = Math.max(4, Math.round(w / 0.24)), fw = w / nf;
    for (let k = 0; k <= nf; k++) { const c = s0 + k * fw; ebox('flute', Fm, Math.max(s0, c - 0.035), Math.min(s1, c + 0.035), pb + 0.25, top - 0.95, PILP, PILP + 0.04); }
    ebox('pil', Fm, s0 - 0.06, s1 + 0.06, top - 0.75, top - 0.15, 0, PILP + 0.08);     // capital
    ebox('trim', Fm, s0 - 0.12, s1 + 0.12, top - 0.15, top, 0, PILP + 0.16);         // abacus
    ebox('flute', Fm, s0 + w * 0.3, s1 - w * 0.3, top - 0.62, top - 0.28, PILP + 0.08, PILP + 0.11);   // the fan ornament
  }
  // one run of wall between s0 and s1 with regular bays, rising to `top`
  function wallRun(f, s0, s1, top, bays, opt = {}) {
    const Fm = f.Fm, holes = [], wins = [];
    const yb = gMin(f, s0, s1) - 0.7;
    for (const b of bays) {
      const g = gMax(f, b.c - b.w / 2, b.c + b.w / 2, 0.9);
      const tiers = [];
      if (g < 43.9 && !b.door) tiers.push({ y: [44.3, 44.8], w: 0.9, k: 'a', vent: true });
      if (g < T_A[0] - 0.5 && !b.door) tiers.push({ y: T_A, w: b.ww, k: 'a' });
      if (!(b.skipBelow && T_T[0] < b.skipBelow)) tiers.push({ y: T_T, w: b.ww, k: opt.tallKind || 'tall' });
      tiers.push({ y: opt.t4 || T_4, w: b.w4 || b.ww * 0.95, k: 'f4' });
      for (const tr of tiers) {
        if (g > tr.y[0] - 0.4) continue;
        if (b.skipBelow && tr.y[0] < b.skipBelow) continue;
        holes.push([b.c - tr.w / 2, b.c + tr.w / 2, tr.y[0], tr.y[1]]); wins.push({ s0: b.c - tr.w / 2, s1: b.c + tr.w / 2, y0: tr.y[0], y1: tr.y[1], k: tr.k, vent: tr.vent });
      }
      if (b.door) holes.push([b.c - b.door.w / 2, b.c + b.door.w / 2, b.door.y0, b.door.y1]);
    }
    wallOpen('wall', Fm, s0, s1, yb, top, -WT, 0, holes);
    for (const w of wins) {
      if (w.vent) { ebox('dark', Fm, w.s0, w.s1, w.y0, w.y1, -0.2, -0.15); continue; }
      glass(Fm, w.s0, w.s1, w.y0, w.y1, -0.3, glassK(w.k, w.k === 'tall' ? 0.55 : 0.45)); nWin++;
      frameWin(Fm, w.s0, w.s1, w.y0, w.y1, -0.3, w.k);
    }
    // base course stepping with the ground, belt courses, cornice
    const nb = Math.max(1, Math.ceil((s1 - s0) / 4)), bw = (s1 - s0) / nb;
    for (let k = 0; k < nb; k++) {
      const a = s0 + k * bw, c = a + bw, top0 = Math.min(gMax(f, a, c) + 0.55, 47.9);
      ebox('base', Fm, a, c, yb, Math.max(top0, gMax(f, a, c) + 0.25), 0, 0.07);
    }
    if (opt.belt !== false) { ebox('trim', Fm, s0, s1, 51.5, 52.0, 0, 0.12); ebox('trim', Fm, s0, s1, 52.0, 52.08, 0, 0.17); }   // level-2 sill course
    ebox('trim', Fm, s0, s1, (opt.t4 || T_4)[0] - 0.75, (opt.t4 || T_4)[0] - 0.3, 0, 0.12);  // level-4 sill course
    ebox('trim', Fm, s0, s1, (opt.t4 || T_4)[0] - 0.3, (opt.t4 || T_4)[0] - 0.22, 0, 0.17);
    if (opt.cornice !== false) {
      ebox('trim', Fm, s0, s1, top - 1.1, top - 0.95, 0, 0.06);                             // astragal under the frieze
      ebox('trim', Fm, s0 - 0.1, s1 + 0.1, top - 0.55, top - 0.45, 0, 0.26);                // bed moulding
      ebox('trim', Fm, s0 - 0.45, s1 + 0.45, top - 0.45, top - 0.14, 0, 0.78);              // corona
      ebox('flute', Fm, s0 - 0.45, s1 + 0.45, top - 0.47, top - 0.45, 0.2, 0.76);           // its shadowed soffit line
      ebox('trim', Fm, s0 - 0.55, s1 + 0.55, top - 0.14, top, 0, 0.88);                     // cymatium
      const nd = Math.floor((s1 - s0) / 0.4);                                                   // dentils
      for (let k = 0; k < nd; k++) { const c = s0 + (k + 0.5) * (s1 - s0) / nd; ebox('trim', Fm, c - 0.11, c + 0.11, top - 0.75, top - 0.55, 0, 0.2); }
    }
    return yb;
  }
  const baysIn = (s0, s1, n, ww, extra = {}) => Array.from({ length: n }, (_, k) => ({ c: s0 + (k + 0.5) * (s1 - s0) / n, w: (s1 - s0) / n, ww, ...extra }));

  // six window columns at 4.7 m in the main block (r08 from the Campanile, the Google aerial's south wall), corners left plain
  const MAINB = [5.5, 10.2, 14.9, 19.6, 24.3, 29.0];
  // ---------------------------------------------------------------- south front (s = x): six bays, then the pavilion's side
  {
    const f = FACES.S;
    pilaster(f, 0, PIL, EAVE - 0.95);
    wallRun(f, 0, PAVX, EAVE, MAINB.map((c) => ({ c, w: 4.7, ww: 2.6 })));
    pilaster(f, PAVX, PAVX + PIL, EAVE - 0.95);
    pilaster(f, LEN - PIL, LEN, EAVE - 0.95);
    wallRun(f, PAVX, LEN, PAVTOP, baysIn(PAVX + PIL, LEN - PIL, 3, 1.85), { t4: T_4P, cornice: false });
  }
  // ---------------------------------------------------------------- west end (s = z from the north): four bays, the door at grade
  {
    const f = FACES.W;
    pilaster(f, 0, PIL, EAVE - 0.95); pilaster(f, DEP - PIL, DEP, EAVE - 0.95);
    const bays = baysIn(PIL, DEP - PIL, 4, 2.6);
    const bd = bays[2], gd = gF(f, bd.c, 1.5);
    bd.door = { w: 2.1, y0: gd + 0.5, y1: gd + 3.4 };
    wallRun(f, 0, DEP, EAVE, bays);
    glass(f.Fm, bd.c - 1.05, bd.c + 1.05, gd + 0.5, gd + 3.4, -0.3, glassKey('door', NIGHT || DUSK));
    ebox('trim', f.Fm, bd.c - 1.4, bd.c + 1.4, gd + 3.4, gd + 3.8, 0, 0.18);
    for (const sx of [-1, 1]) ebox('trim', f.Fm, bd.c + sx * 1.22 - 0.17, bd.c + sx * 1.22 + 0.17, gd + 0.5, gd + 3.4, 0, 0.12);
    for (let i = 0; i < 3; i++) ebox('step', f.Fm, bd.c - 1.6, bd.c + 1.6, gd - 0.5, gd + 0.5 - i * 0.167, 0, 0.35 * (i + 1));
    lights.push([...at(f, bd.c, 1.2), gd + 3.2]); info.westDoor = +gd.toFixed(2);
  }
  // ---------------------------------------------------------------- north side (s = LEN - x): the north bay strip, the breezeway, eight bays
  {
    const f = FACES.N, bz0 = LEN - BRZ.x1, bz1 = LEN - BRZ.x0;
    pilaster(f, 0, 1.4, EAVE - 0.95);
    const nb = [34.6, 38.9, 43.4].map((x) => ({ c: LEN - x, w: 4.0, ww: 2.4 }));
    for (const b of nb) if (b.c > bz0 - 1 && b.c < bz1 + 1) b.skipBelow = 61.0;   // behind the breezeway
    wallRun(f, 0, LEN - PAVX, EAVE, nb);
    wallRun(f, LEN - PAVX, LEN, EAVE, MAINB.map((x) => ({ c: LEN - x, w: 4.7, ww: 2.6 })));   // assumed like the south side
    pilaster(f, LEN - PIL, LEN, EAVE - 0.95);
  }
  // ---------------------------------------------------------------- east front: the north bay, then the temple-front pavilion
  {
    const f = FACES.E, Fm = f.Fm, PW = DEP - PAVZ;                    // pavilion s 0..PW, north bay s PW..DEP
    // north bay: one tall window, a level-4 window, the main cornice; a plain pier at the corner
    wallRun(f, PW, DEP, EAVE, [{ c: PW + 2.55, w: 4.0, ww: 2.5, w4: 1.6 }], { belt: true });
    pilaster(f, DEP - 1.4, DEP, EAVE - 0.95);
    // pavilion
    const P0 = 1.75, cS = [3.55, PW - 3.55], cC = PW / 2, colS = [cC - 1.95, cC + 1.95];
    const yb = gMin(f, 0, PW) - 0.7;
    const holes = [], wins = [];
    for (const c of cS) { holes.push([c - 0.95, c + 0.95, 52.0, 59.6]); wins.push([c - 0.95, c + 0.95, 52.0, 59.6, 'tallp']); }
    for (const c of cS) { holes.push([c - 0.8, c + 0.8, ...T_4P]); wins.push([c - 0.8, c + 0.8, ...T_4P, 'f4']); }
    holes.push([cC - 1.3, cC + 1.3, 55.5, 59.7]); wins.push([cC - 1.3, cC + 1.3, 55.5, 59.7, 'centre']);
    holes.push([cC - 1.0, cC + 1.0, T_4P[0], T_4P[1] + 0.4]); wins.push([cC - 1.0, cC + 1.0, T_4P[0], T_4P[1] + 0.4, 'f4c']);
    holes.push([cC - 1.1, cC + 1.1, F2, 54.5]);                                        // the entrance
    wallOpen('wall', Fm, 0, PW, yb, PAVTOP, -WT, 0, holes);
    for (const w of wins) { glass(Fm, w[0], w[1], w[2], w[3], -0.3, glassK(w[4], 0.6)); nWin++; frameWin(Fm, w[0], w[1], w[2], w[3], -0.3, w[4]); }
    for (const c of cS) {                                                              // window surrounds, cornice heads
      for (const sx of [-1, 1]) ebox('trim', Fm, c + sx * 0.95 - (sx > 0 ? 0 : 0.16), c + sx * 0.95 + (sx > 0 ? 0.16 : 0), 51.85, 59.7, 0, 0.07);
      for (const sx of [-1, 1]) ebox('trim', Fm, c + sx * 0.8 - (sx > 0 ? 0 : 0.18), c + sx * 0.8 + (sx > 0 ? 0.18 : 0), T_4P[0], T_4P[1] + 0.2, 0, 0.08);
      ebox('trim', Fm, c - 1.0, c + 1.0, T_4P[1] + 0.2, T_4P[1] + 0.45, 0, 0.16);
    }
    // the centre window above the entablature: frame, a little pediment
    for (const sx of [-1, 1]) ebox('trim', Fm, cC + sx * 1.0 - (sx > 0 ? 0 : 0.28), cC + sx * 1.0 + (sx > 0 ? 0.28 : 0), T_4P[0] - 0.1, T_4P[1] + 0.65, 0, 0.14);
    ebox('trim', Fm, cC - 1.45, cC + 1.45, T_4P[1] + 0.65, T_4P[1] + 0.9, 0, 0.26);
    {
      const sh = new THREE.Shape(); sh.moveTo(-1.5, 0); sh.lineTo(1.5, 0); sh.lineTo(0, 0.62); sh.lineTo(-1.5, 0);
      B.add('trim', new THREE.ExtrudeGeometry(sh, { depth: 0.26, bevelEnabled: false }), mul(Fm, M(cC, T_4P[1] + 0.9, 0)));
    }
    // corner pilasters of the pavilion (they wrap onto the south front's last pilaster) and the base
    pilaster(f, 0, P0, 65.2); pilaster(f, PW - P0, PW, 65.2);
    for (let k = 0; k < 4; k++) { const a = P0 + k * (PW - 2 * P0) / 4, c = a + (PW - 2 * P0) / 4; ebox('base', Fm, a, c, yb, Math.max(Math.min(gMax(f, a, c) + 0.55, F2 - 0.1), gMax(f, a, c) + 0.2), 0, 0.07); }
    ebox('trim', Fm, P0, PW - P0, 61.5, 61.85, 0, 0.1);                               // sill course at the entablature line
    // the entrance: bronze doors, a plaque band above
    glass(Fm, cC - 1.1, cC + 1.1, F2, 54.5, -0.35, glassKey('door', NIGHT || DUSK));
    ebox('trim', Fm, cC - 1.3, cC + 1.3, 54.5, 55.3, 0, 0.1);
    ebox('dark', Fm, cC - 0.75, cC + 0.75, 54.75, 55.05, 0.1, 0.12);
    // columns in antis: fluted shafts with Corinthian-like capitals, the entablature cut with ENGINEERING
    const colH = 60.3 - F2, col = corinthianColumn(colH, 0.92, { flutes: 20, plinth: true });
    for (const c of colS) B.add('col', col, mul(Fm, M(c, F2, 0.7)), { uvScale: 1 });
    ebox('pil', Fm, cC - 2.75, cC + 2.75, 60.3, 60.85, 0, 1.2);                      // architrave
    ebox('pil', Fm, cC - 2.75, cC + 2.75, 60.85, 61.5, 0, 1.25);                        // frieze
    ebox('trim', Fm, cC - 2.95, cC + 2.95, 61.5, 61.85, 0, 1.45);                     // cornice
    ebox('trim', Fm, cC - 2.75, cC + 2.75, 60.82, 60.88, 0, 1.25);
    B.add('letters', new THREE.PlaneGeometry(5.1, 0.64).translate(cC, 61.17, 1.27), Fm, { uv: false });
    // the landing and the steps down to the plaza
    const gl = (s, t) => gF(f, s, t);
    const LD = 2.6, cw = 3.0;
    const gBase = Math.min(gl(cC - cw, LD), gl(cC + cw, LD), gl(cC, 0.5)) - 0.5;
    ebox('step', Fm, cC - cw, cC + cw, gBase, F2, 0, LD);
    let nSteps = 0;
    for (let i = 1; i <= 20; i++) {
      const ta = LD + (i - 1) * 0.32, tb = ta + 0.32, ty = F2 - i * 0.163;
      const g = Math.max(gl(cC, (ta + tb) / 2), gl(cC - cw + 0.4, (ta + tb) / 2), gl(cC + cw - 0.4, (ta + tb) / 2));
      if (ty <= g + 0.04) break;
      ebox('step', Fm, cC - cw + 0.5, cC + cw - 0.5, Math.min(gl(cC - cw, tb), gl(cC + cw, tb)) - 0.5, ty, ta, tb); nSteps = i;
      ebox('trim', Fm, cC - cw + 0.5, cC + cw - 0.5, ty - 0.04, ty + 0.012, tb - 0.04, tb + 0.03);      // nosing
    }
    const RUNL = nSteps * 0.32, ang = Math.atan2(0.163, 0.32);
    ebox('trim', Fm, cC - cw + 0.5, cC + cw - 0.5, F2 - 0.04, F2 + 0.012, LD - 0.04, LD + 0.03);
    for (const sx of [-1, 1]) {                                                        // cheek walls stepping down with the flight, end pedestals
      const s0 = cC + sx * (cw - 0.25);
      ebox('base', Fm, s0 - 0.28, s0 + 0.28, gBase, F2 + 0.6, 0, LD);
      ebox('trim', Fm, s0 - 0.33, s0 + 0.33, F2 + 0.6, F2 + 0.72, 0, LD + 0.05);
      for (let i = 1; i <= nSteps; i++) { const ty = F2 - i * 0.163, ta = LD + (i - 1) * 0.32; ebox('base', Fm, s0 - 0.28, s0 + 0.28, gBase, ty + 0.6, ta, ta + 0.32); }
      const pt = LD + RUNL, gp = gl(s0, pt + 0.4);
      ebox('base', Fm, s0 - 0.36, s0 + 0.36, gp - 0.4, gp + 0.85, pt, pt + 0.75);
      ebox('trim', Fm, s0 - 0.42, s0 + 0.42, gp + 0.85, gp + 0.97, pt - 0.06, pt + 0.81);
    }
    for (const rs of [cC, cC - cw + 0.62, cC + cw - 0.62]) {                          // handrails: centre and both sides
      const len = Math.hypot(RUNL, nSteps * 0.163) + 0.3, tm = LD + RUNL / 2, ym = F2 - nSteps * 0.163 / 2 + 0.92;
      B.add('rail', new THREE.BoxGeometry(0.05, 0.05, len), mul(Fm, M(rs, ym, tm, 0, 1, 1, 1, ang, 0)));
      for (let k = 0; k <= 3; k++) { const tt = LD + 0.16 + k * (RUNL - 0.32) / 3, yy = F2 - (tt - LD) / 0.32 * 0.163; ebox('rail', Fm, rs - 0.025, rs + 0.025, yy - 0.1, yy + 0.92, tt - 0.025, tt + 0.025); }
    }
    info.eastSteps = nSteps; info.eastPlaza = +gl(cC, LD + nSteps * 0.32 + 0.5).toFixed(2);
    lights.push([...at(f, cC, 2.0), 56.5]);
    // above the pilasters: plain ashlar up to the parapet, the low gable with its raking cornice and the roundel
    {
      const sh = new THREE.Shape(); sh.moveTo(0, PAVTOP); sh.lineTo(PW, PAVTOP); sh.lineTo(PW / 2, APEX); sh.lineTo(0, PAVTOP);
      B.add('wall', new THREE.ExtrudeGeometry(sh, { depth: WT, bevelEnabled: false }), mul(Fm, M(0, 0, -WT)));
      const ang = Math.atan2(APEX - PAVTOP, PW / 2), len = Math.hypot(PW / 2, APEX - PAVTOP) + 0.3;
      for (const sx of [-1, 1]) {
        const cx = PW / 2 - sx * PW / 4, cy = (PAVTOP + APEX) / 2 + 0.12;
        B.add('trim', new THREE.BoxGeometry(len, 0.32, 0.5), mul(Fm, M(cx, cy, 0.0, 0, 1, 1, 1, 0, sx * ang)));
        B.add('trim', new THREE.BoxGeometry(len, 0.16, 0.36), mul(Fm, M(cx, cy - 0.22, 0.0, 0, 1, 1, 1, 0, sx * ang)));
      }
      B.add('roundel', new THREE.CylinderGeometry(0.85, 0.85, 0.14, 28).rotateX(Math.PI / 2), mul(Fm, M(PW / 2, 68.35, 0.07)), { uv: false });
      B.add('trim', new THREE.TorusGeometry(0.88, 0.07, 6, 28), mul(Fm, M(PW / 2, 68.35, 0.1)), { uv: false });
      ebox('trim', Fm, -0.2, 0.9, PAVTOP - 0.3, PAVTOP + 0.05, 0, 0.42);              // returns of the cornice at the corners
      ebox('trim', Fm, PW - 0.9, PW + 0.2, PAVTOP - 0.3, PAVTOP + 0.05, 0, 0.42);
    }
  }

  // ---------------------------------------------------------------- the pavilion tower above the roof, its parapet, the attic block
  lbox('wall', PAVX, LEN - 0.02, 64.5, PAVTOP, PAVZ, DEP - 0.02);
  lbox('deck', PAVX + 0.3, LEN - 0.3, PAVTOP, PAVTOP + 0.04, PAVZ + 0.3, DEP - 0.3);
  for (const [x0, x1, z0, z1] of [[PAVX - 0.2, LEN + 0.1, PAVZ - 0.2, PAVZ + 0.3], [PAVX - 0.2, PAVX + 0.3, PAVZ - 0.2, DEP + 0.2], [PAVX - 0.2, LEN + 0.15, DEP - 0.3, DEP + 0.25]]) lbox('trim', x0, x1, PAVTOP - 0.3, PAVTOP + 0.35, z0, z1);
  {
    // the attic: a hollow parapet ring (r01, r02: stepped shoulders at its corners; r08 from the Campanile: a red-brown membrane
    // roof sunk inside it), a vent hood, a fan box and a hatch on that roof (Google aerial)
    const ax0 = PAVX + 1.9, ax1 = LEN - 0.7, az0 = PAVZ + 1.4, az1 = DEP - 1.4, RT = 0.45, SH = 0.9, LOW = ATTIC - 0.4;
    const sides = [[ax0, ax1, az0, az0 + RT], [ax0, ax1, az1 - RT, az1], [ax0, ax0 + RT, az0, az1], [ax1 - RT, ax1, az0, az1]];
    for (const [x0, x1, z0, z1] of sides) {
      lbox('wall', x0, x1, PAVTOP - 0.2, LOW, z0, z1);
      const alongX = x1 - x0 > z1 - z0;
      const [r0, r1] = alongX ? [x0 + SH, x1 - SH] : [z0 + SH, z1 - SH];
      const bx = (k, a0, a1, y0, y1, grow) => alongX ? lbox(k, a0, a1, y0, y1, z0 - grow, z1 + grow) : lbox(k, x0 - grow, x1 + grow, y0, y1, a0, a1);
      bx('wall', r0, r1, LOW, ATTIC - 0.15, 0);                                       // raised middle of each side
      bx('trim', r0 - 0.08, r1 + 0.08, ATTIC - 0.15, ATTIC + 0.08, 0.1);              // its coping
      const e0 = alongX ? x0 : z0, e1 = alongX ? x1 : z1;
      bx('trim', e0 - 0.08, r0, LOW - 0.12, LOW + 0.08, 0.1); bx('trim', r1, e1 + 0.08, LOW - 0.12, LOW + 0.08, 0.1);   // lower shoulders
    }
    lbox('trim', ax0 - 0.14, ax1 + 0.14, PAVTOP - 0.2, PAVTOP + 0.25, az0 - 0.14, az1 + 0.14);   // plinth course of the attic
    const DK = PAVTOP + 0.7;
    lbox('roofRed', ax0 + RT, ax1 - RT, DK - 0.3, DK, az0 + RT, az1 - RT);
    const hx = ax0 + 1.4, hz = az0 + 1.5;
    B.add('green', new THREE.CylinderGeometry(0.62, 0.68, 1.1, 14), M(hx, DK + 0.55, hz), { uv: false });       // vent hood
    B.add('green', new THREE.ConeGeometry(0.85, 0.45, 14), M(hx, DK + 1.32, hz), { uv: false });
    B.add('dark', new THREE.CylinderGeometry(0.5, 0.5, 0.06, 14), M(hx + 1.4, DK + 0.75, hz), { uv: false });
    lbox('metal', hx + 0.8, hx + 2.0, DK, DK + 0.72, hz - 0.6, hz + 0.6);                                       // fan box
    lbox('metal', ax1 - 2.4, ax1 - 1.4, DK, DK + 0.5, az1 - 2.2, az1 - 1.2);                                    // roof hatch
    for (const k of [0, 1, 2]) B.add('metal', new THREE.CylinderGeometry(0.07, 0.07, 0.9, 6), M(ax0 + 4 + k * 0.5, DK + 0.45, az1 - 1.0), { uv: false });   // vent pipes
    for (let k = 0; k < 6; k++) lbox('metal', ax1 - RT - 0.06, ax1 - RT, DK + 0.25 + k * 0.32, DK + 0.29 + k * 0.32, az0 + 3.0, az0 + 3.5);   // ladder rungs
  }

  // ---------------------------------------------------------------- red-tile hipped roof round a flat deck
  {
    const ys = (d) => ROOF0 + PITCH * d, o = -0.45, X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
    poly('tile', [[o, ys(o), o], [LEN - o, ys(o), o], [LEN - RUN, FLAT, RUN], [RUN, FLAT, RUN]], X, Z);                  // north slope (whole length)
    poly('tile', [[LEN - o, ys(o), o], [LEN - o, ys(o), PAVZ], [LEN - RUN, FLAT, PAVZ]], Z, X);                         // east hip of the north strip
    poly('tile', [[o, ys(o), DEP - o], [RUN, FLAT, DEP - RUN], [PAVX, FLAT, DEP - RUN], [PAVX, ys(o), DEP - o]], X, Z);  // south slope
    poly('tile', [[o, ys(o), o], [RUN, FLAT, RUN], [RUN, FLAT, DEP - RUN], [o, ys(o), DEP - o]], Z, X);                  // west hip
    for (const [x0, x1, z0, z1] of [[o, LEN - o, o - 0.02, o + 0.1], [o, PAVX, DEP - o - 0.1, DEP - o + 0.02], [o - 0.02, o + 0.1, o, DEP - o], [LEN - o - 0.1, LEN - o + 0.02, o, PAVZ]])
      lbox('tileEdge', x0, x1, ys(o) - 0.16, ys(o) + 0.02, z0, z1);                    // eave fascia
    lbox('deck', RUN - 0.05, PAVX, FLAT - 0.3, FLAT + 0.02, RUN - 0.05, DEP - RUN + 0.05);
    for (const [x0, x1, z0, z1] of [[RUN - 0.1, PAVX, RUN - 0.1, RUN + 0.15], [RUN - 0.1, PAVX, DEP - RUN - 0.15, DEP - RUN + 0.1], [RUN - 0.1, RUN + 0.15, RUN - 0.1, DEP - RUN + 0.1]])
      lbox('trim', x0, x1, FLAT, FLAT + 0.28, z0, z1);                                 // curb round the deck
    lbox('metal', 7.2, 9.6, FLAT, FLAT + 1.5, 7.0, 10.6);                              // air handler with three fans (aerial)
    for (const [x, z] of [[8.4, 7.7], [8.4, 8.8], [8.4, 9.9]]) B.add('dark', new THREE.CylinderGeometry(0.42, 0.42, 0.12, 12), M(x, FLAT + 1.55, z), { uv: false });
    lbox('metal', 10.0, 11.4, FLAT, FLAT + 0.9, 7.2, 8.4);
  }
  // the dark core behind the glass
  lbox('dark', WT - 0.02, LEN - WT + 0.02, 43.0, EAVE - 0.3, WT - 0.02, DEP - WT + 0.02);

  // ---------------------------------------------------------------- O'Brien Breezeway: two glazed storeys along the east side
  {
    const { x0, x1, z0, z1 } = BRZ, fl = F2 - 0.2, L2 = 56.3, RF = 60.2;
    let gmin = 1e9, gmax = -1e9;
    for (let k = 0; k <= 6; k++) for (const x of [x0, x1]) { const g = gL(x, z0 + (z1 - z0) * k / 6); gmin = Math.min(gmin, g); gmax = Math.max(gmax, g); }
    info.breezewayGround = [+gmin.toFixed(2), +gmax.toFixed(2)];
    const ybz = gmin - 0.6;
    lbox('base', x0, x1, ybz, fl, z0, z1 - 0.05);                                       // podium / floor
    lbox('stucco', x0, x0 + 0.35, fl, RF, z0, z1 - 0.05);                               // party wall to the west (the yard building)
    lbox('mull', x0, x1, RF - 0.05, RF + 0.55, z0, z1 - 0.05);                          // roof slab and fascia
    lbox('deck', x0 + 0.3, x1 - 0.3, RF + 0.55, RF + 0.58, z0 + 0.3, z1 - 0.35);
    lbox('mull', x0 + 0.35, x1 - 0.1, L2 - 0.25, L2 + 0.25, z0, z1 - 0.05);             // level-2 slab edge
    lbox('dark', x0 + 0.35, x1 - 0.5, fl, RF - 0.05, z0 + 0.3, z1 - 0.4);               // interior
    // east face (r01): steel curtain wall, 2.55 m bays between deep posts, a thin mid mullion, transoms; the level-2 slab edge and
    // the roof fascia as dark bands; double doors with a dark awning towards the O'Brien end (the cafe)
    const Fe = frame([x1, z1], [0, -1], [1, 0]), Le = z1 - z0;
    const nb = Math.round(Le / 2.55), bw = Le / nb;
    const G1 = [fl, L2 - 0.28], G2 = [L2 + 0.28, RF - 0.05];
    for (const [ya, yb] of [G1, G2]) for (let k = 0; k < nb; k++) glass(Fe, k * bw, (k + 1) * bw, ya, yb, -0.18, glassKey('curtain', NIGHT || DUSK || R() < 0.35));
    for (let k = 0; k <= nb; k++) { const c = k * bw; ebox('mull', Fe, c - 0.08, c + 0.08, fl, RF, -0.22, 0.2); }          // posts
    for (let k = 0; k < nb; k++) { const c = (k + 0.5) * bw; ebox('mull', Fe, c - 0.03, c + 0.03, fl, RF, -0.2, -0.06); }  // mid mullions
    for (const y of [fl + 2.85, L2 + 0.28 + (G2[1] - G2[0]) / 3, L2 + 0.28 + 2 * (G2[1] - G2[0]) / 3]) ebox('mull', Fe, 0, Le, y - 0.035, y + 0.035, -0.2, -0.08);
    ebox('mull', Fe, 0, Le, fl - 0.02, fl + 0.08, -0.22, 0.05);                                                          // sill
    ebox('mull', Fe, -0.05, Le, L2 - 0.3, L2 + 0.3, -0.2, 0.12);                                                          // level-2 slab edge
    ebox('mull', Fe, -0.05, Le + 0.1, RF - 0.05, RF + 0.6, -0.2, 0.2);                                                    // roof fascia
    const dS = Le - 4.6;                                                                                                 // cafe doors and their awning
    glass(Fe, dS - 1.1, dS + 1.1, fl, fl + 2.5, -0.15, glassKey('door', NIGHT || DUSK));
    ebox('mull', Fe, dS - 1.2, dS + 1.2, fl + 2.5, fl + 2.62, -0.2, 0.02);
    for (const sx of [-1, 0, 1]) ebox('mull', Fe, dS + sx * 1.12 - 0.04, dS + sx * 1.12 + 0.04, fl, fl + 2.5, -0.2, 0.02);
    B.add('awning', new THREE.BoxGeometry(5.6, 0.12, 2.4), mul(Fe, M(dS + 0.4, fl + 3.05, 1.2, 0, 1, 1, 1, 0.12, 0)));
    ebox('awning', Fe, dS - 2.4, dS + 3.2, fl + 2.75, fl + 3.0, 2.3, 2.45);                                              // valance
    for (const sx of [-2.3, 3.1]) ebox('mull', Fe, dS + sx - 0.04, dS + sx + 0.04, fl, fl + 2.95, 2.3, 2.38);            // awning posts
    const Fn = frame([x1, z0], [-1, 0], [0, -1]);                                         // north end, against O'Brien: glass too
    glass(Fn, 0, x1 - x0 - 0.35, fl, L2 - 0.25, -0.1, glassKey('curtain', NIGHT || DUSK));
    // roof railing
    const rail = (ax, az, bx, bz) => {
      const L = Math.hypot(bx - ax, bz - az), n = Math.max(2, Math.round(L / 1.6));
      const Fr = frame([ax, az], [(bx - ax) / L, (bz - az) / L], [-(bz - az) / L, (bx - ax) / L]);
      ebox('mull', Fr, 0, L, RF + 1.55, RF + 1.62, -0.03, 0.03);
      ebox('mull', Fr, 0, L, RF + 0.95, RF + 0.99, -0.02, 0.02);
      for (let k = 0; k <= n; k++) ebox('mull', Fr, k * L / n - 0.03, k * L / n + 0.03, RF + 0.55, RF + 1.6, -0.03, 0.03);
    };
    rail(x1 - 0.15, z0 + 0.2, x1 - 0.15, z1 - 0.2); rail(x0 + 0.15, z0 + 0.2, x1 - 0.15, z0 + 0.2);
    lights.push([(x0 + x1) / 2 + 1.5, -6, 54.5]);
  }

  // ---------------------------------------------------------------- assemble
  let tris = B.build(mats, bldg);
  if (NIGHT || DUSK) for (const [x, z, y] of lights.slice(0, 3)) {
    const pl = new THREE.PointLight(0xffd29a, NIGHT ? 12 : 6, 13, 1.6);
    pl.position.set(x, y, z);
    bldg.add(pl);
  }
  root.userData.triangles = Math.round(tris);
  if (typeof window !== 'undefined') { window.__mclTris = Math.round(tris); window.__mclInfo = info; }
  console.log('[mclaughlin] triangles ~', Math.round(tris), 'windows', nWin, JSON.stringify(info));
  zbias(root, { doe_trim: 1, doe_flute: 2, doe_letters: 3, doe_roundel: 2, doe_tileEdge: 1 });
  return root;
}
