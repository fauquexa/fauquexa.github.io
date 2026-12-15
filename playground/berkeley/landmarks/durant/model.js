// Durant Hall (former Boalt Hall of Law), UC Berkeley. John Galen Howard, 1911, granite Beaux-Arts. Rebuilt from photos (opus pass 2):
// a tall plinth with basement lights, the principal storey with segmental-pedimented aedicules in the middle three bays of the long
// faces, the upper storey of single - pair - pair - pair - single windows between pilaster strips (three pairs on the short faces),
// architrave, Greek-key frieze, modillion cornice, red-tile hips up to a copper curb round a flat top with a large glazed skylight.
// Main entrance on the SOUTH end: a tall doorway through the plinth (leaves + transom) under a console cornice, a flared stair and two
// Chinese guardian lions on carved pedestals. Basement door on the west (plaza level), service door on the north.
// Frame: local x = along the south face (east-ish), z = out of the south face (south-ish), y absolute. Origin = middle of the south face
// (OSM way 24025026, rotated 15.5 deg like the campus grid). Heights are measured from the water table (WT, top of the plinth).
// Sources, measurements and view matching: opus/NOTES.md, opus/refs/INDEX.md.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { clean, boxUV } from '../doe/lib.js';
import { envGradient, envNight, rng } from '../doe/tex.js?v=2';
import { splitTrees } from '../trees/model.js';
import { ashlarTex, stoneTex, greekKeyTex, sashTex, grilleTex, doorTex, transomTex } from './tex.js?v=3';

// ------------------------------------------------------------------ plan (OSM way 24025026: a 20.8 x 25.4 m rectangle)
const P0 = [-210.03, 103.67], P5 = [-190.01, 98.13], P4 = [-196.86, 73.70];     // SW, SE, NE corners
const S0 = [(P0[0] + P5[0]) / 2, (P0[1] + P5[1]) / 2];
const W = Math.hypot(P5[0] - P0[0], P5[1] - P0[1]), D = Math.hypot(P4[0] - P5[0], P4[1] - P5[1]);
const TH = Math.atan2(P0[1] - P5[1], P5[0] - P0[0]), C = Math.cos(TH), S = Math.sin(TH);
const toW = (x, z) => [S0[0] + x * C + z * S, S0[1] - x * S + z * C];
const toL = (X, Z) => { const dx = X - S0[0], dz = Z - S0[1]; return [dx * C - dz * S, dx * S + dz * C]; };
const T = 0.5;                                                 // wall thickness
const H = {                                                    // metres above the water table WT (photo r01 at 47.7 px/m, r03)
  WT_UP: 3.3, THR: -2.55, RISERS: 5,                            // WT above the ground at the foot of the south stair; south door sill
  LO0: 0.15, LO1: 2.45, SB0: 4.5, SB1: 4.75, UP0: 4.9, UP1: 8.0, // lower windows; string course; upper windows
  ARC0: 8.1, FR0: 8.5, FR1: 9.15, MOD0: 9.45, COR0: 9.95, COR1: 10.3, EAVE: 10.6,   // architrave, frieze, modillions, corona, cyma
  RISE: 4.1, TOPX: 5.65, TOPZ: 6.9, CURB: 0.42,                // roof: hips rise to a flat top 11.3 x 13.8 m (aerial), copper curb
  DOOR1: 2.1, DCOR0: 3.28,                                    // south doorway head, its cornice
};
const WT_EST = 35.58;                                         // map ground at the stair foot 32.28 + WT_UP (tree check only)

export const footprint = [[-W / 2 - 0.35, 0.35], [W / 2 + 0.35, 0.35], [W / 2 + 0.35, -D - 0.35], [-W / 2 - 0.35, -D - 0.35]].map(([x, z]) => toW(x, z));
export const carveLayers = ['zone', 'props', 'site'];
export const carveAboveY = 29.0;
export const carveRegions = [
  { poly: [[-W / 2 - 4.8, 4.8], [W / 2 + 4.8, 4.8], [W / 2 + 4.8, -D - 4.8], [-W / 2 - 4.8, -D - 4.8]].map(([x, z]) => toW(x, z)), aboveY: 29.0, layers: ['zone'] },   // old generic block incl. its proud trim (its triangles sit on the outline)
  { poly: [[-6.3, 0.35], [6.3, 0.35], [6.3, 3.9], [-6.3, 3.9]].map(([x, z]) => toW(x, z)), aboveY: 32.9, layers: ['props', 'site'] },                 // main stoop, lions, beds
  { poly: [[-W / 2 - 0.35, -D / 2 - 6.55], [-W / 2 - 3.2, -D / 2 - 6.55], [-W / 2 - 3.2, -D / 2 - 2.95], [-W / 2 - 0.35, -D / 2 - 2.95]].map(([x, z]) => toW(x, z)), aboveY: 30.9, layers: ['props', 'site'] },   // west basement door stoop
  { poly: [[-1.8, -D - 0.35], [1.8, -D - 0.35], [1.8, -D - 3.0], [-1.8, -D - 3.0]].map(([x, z]) => toW(x, z)), aboveY: 33.0, layers: ['props', 'site'] },   // north door stoop
];

// ------------------------------------------------------------------ trees: the ones that clip the building are found by script and removed whole
const OBST = [   // local boxes [x0, x1, z0, z1, y above WT_EST]; a tree vertex inside any of them = clipping
  [-W / 2 - 0.3, W / 2 + 0.3, -D - 0.3, 0.3, 10.8], [-W / 2 - 1.2, W / 2 + 1.2, -D - 1.2, 1.2, 15.0],
  [-9.9, 9.9, 0, 3.7, 0.5], [-W / 2 - 3.0, -W / 2, -D / 2 - 6.65, -D / 2 - 2.85, -1.0], [-1.9, 1.9, -D - 2.6, -D, -1.0],
];
// the triangles of one tree piece, listed once per mesh (scanning every triangle of the tree layer for each piece took
// up to 0.45 s at load)
const trisOf = (e, id) => { if (!e._byComp) { const m = new Map(), c = e.comp; for (let k = 0; k < c.length; k++) { const r = c[k]; if (r < 0) continue; let a = m.get(r); if (!a) m.set(r, a = []); a.push(k); } e._byComp = m; } return e._byComp.get(id) || []; };
function treeCheck(root) {
  const { meshes, trees } = splitTrees(root, [-250, -150, 50, 135]);
  const v = new THREE.Vector3(), bad = [];
  for (const t of trees) {
    let hit = false;
    for (const { mesh, id } of t.parts) {
      const { m, idx, comp } = mesh, pos = m.geometry.attributes.position;
      for (const k of trisOf(mesh, id)) {
        if (hit) break;
        let cx = 0, cy = 0, cz = 0; const L = [];
        for (let j = 0; j < 3; j++) { v.fromBufferAttribute(pos, idx[3 * k + j]).applyMatrix4(m.matrixWorld); const [lx, lz] = toL(v.x, v.z); L.push([lx, v.y, lz]); cx += lx / 3; cy += v.y / 3; cz += lz / 3; }
        L.push([cx, cy, cz]); for (let j = 0; j < 3; j++) L.push([(L[j][0] + L[(j + 1) % 3][0]) / 2, (L[j][1] + L[(j + 1) % 3][1]) / 2, (L[j][2] + L[(j + 1) % 3][2]) / 2]);
        for (const [lx, y, lz] of L) for (const b of OBST) if (lx > b[0] && lx < b[1] && lz > b[2] && lz < b[3] && y < WT_EST + b[4]) { hit = true; break; }
      }
      if (hit) break;
    }
    if (hit) bad.push(t);
  }
  let near = 1e9; for (const t of trees) { const [lx, lz] = toL(t.x, t.z); near = Math.min(near, Math.hypot(Math.max(Math.abs(lx) - W / 2, 0), Math.max(-D - lz, lz, 0))); }
  const list = trees.map((t) => toL(t.x, t.z).map((v) => +v.toFixed(0))).sort((a, b) => Math.hypot(a[0], a[1] + D / 2) - Math.hypot(b[0], b[1] + D / 2)).slice(0, 5);
  return { meshes, bad, n: trees.length, near, list };
}
function removeTrees(bad) {
  const dead = new Map();
  for (const t of bad) for (const { mesh, id } of t.parts) { let s = dead.get(mesh); if (!s) dead.set(mesh, s = new Set()); s.add(id); }
  for (const [e, ids] of dead) {
    const keep = []; let changed = false;
    for (let t = 0; t < e.idx.length; t += 3) { if (ids.has(e.comp[t / 3])) { changed = true; continue; } keep.push(e.idx[t], e.idx[t + 1], e.idx[t + 2]); }
    if (changed) { e.m.geometry.setIndex(keep); if (e.m.geometry.boundsTree) e.m.geometry.boundsTree = undefined; }
  }
}
export function clearTrees(treesRoot) {
  const a = treeCheck(treesRoot); removeTrees(a.bad);
  const b = treeCheck(treesRoot);
  window.__durantTrees = { before: a.bad.length, after: b.bad.length, at: a.bad.map((t) => [+t.x.toFixed(1), +t.z.toFixed(1)]) };
  console.log('[durant] trees examined ' + a.n + ', nearest trunk to the walls ' + a.near.toFixed(1) + ' m (nearest local x,z ' + JSON.stringify(a.list) + '); clipping the building: before ' + a.bad.length + ', removed, after ' + b.bad.length + ' at ' + JSON.stringify(window.__durantTrees.at));
  return a.bad.length;
}

// ------------------------------------------------------------------ geometry helpers
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
class Batch {
  constructor() { this.parts = new Map(); }
  push(key, g) { if (!this.parts.has(key)) this.parts.set(key, []); this.parts.get(key).push(g); }
  build(mats, group, name, flags = {}) {
    let tris = 0;
    const skip = (new URLSearchParams(location.search).get('skip') || '').split(',');
    for (const [k, list] of this.parts) {
      if (skip.includes(k)) continue;
      if (!mats[k]) { console.warn('durant: no material', k); continue; }
      const g = mergeGeometries(list, false); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mats[k]); m.name = 'durant_' + k; m.castShadow = !(flags.noShadow || /glass|grille|transom|door/.test(k)); m.receiveShadow = true;
      group.add(m); tris += g.attributes.position.count / 3;
    }
    return tris;
  }
}
// a quad given as 4 [x,y,z] points counter-clockwise seen from outside, uv 4 pairs
function quad(a, b, c, d, uv) {
  const g = new THREE.BufferGeometry(), ix = [0, 1, 2, 0, 2, 3], p = [a, b, c, d];
  g.setAttribute('position', new THREE.Float32BufferAttribute(ix.flatMap((i) => p[i]), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(ix.flatMap((i) => uv[i]), 2)); g.computeVertexNormals(); return g;
}
const rectRingGeo = (y0, y1, pOut, pIn) => {            // horizontal ring around the body: outer rect expanded by pOut, hole expanded by pIn (negative = inside the wall)
  const sh = new THREE.Shape([[-W / 2 - pOut, D + pOut], [W / 2 + pOut, D + pOut], [W / 2 + pOut, -pOut], [-W / 2 - pOut, -pOut]].map(([x, y]) => new THREE.Vector2(x, y)));
  sh.holes.push(new THREE.Path([[-W / 2 - pIn, D + pIn], [-W / 2 - pIn, -pIn], [W / 2 + pIn, -pIn], [W / 2 + pIn, D + pIn]].map(([x, y]) => new THREE.Vector2(x, y))));
  return new THREE.ExtrudeGeometry(sh, { depth: y1 - y0, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y0, 0);   // shape y = -z
};
function lionGeo() {                                      // seated Chinese guardian lion, origin at the base centre, facing +z, about 1.7 m tall
  const P = [];
  const sph = (r, x, y, z, sx = 1, sy = 1, sz = 1, d = 1) => { const g = new THREE.IcosahedronGeometry(r, d); g.scale(sx, sy, sz); g.translate(x, y, z); P.push(g); };
  P.push(new THREE.BoxGeometry(0.9, 0.12, 1.05).translate(0, 0.06, 0));                       // integral base slab
  sph(0.42, 0, 0.5, -0.2, 0.95, 0.9, 1.05); sph(0.33, 0, 0.88, 0.0, 0.95, 1.2, 0.85);          // haunches, upright chest
  sph(0.5, 0, 1.32, 0.0, 1.0, 0.95, 0.75); sph(0.34, 0, 1.36, 0.2, 1.0, 0.95, 0.95);           // curly mane, head
  P.push(new THREE.BoxGeometry(0.34, 0.24, 0.22).translate(0, 1.28, 0.48));                       // muzzle
  sph(0.09, 0, 1.03, 0.36, 1.3, 1, 1, 0);                                                           // collar bell
  for (const sx of [-1, 1]) {
    sph(0.1, sx * 0.17, 1.47, 0.43, 1, 1, 0.6, 0);                                                 // bulging eyes
    sph(0.22, sx * 0.3, 0.3, 0.05, 0.8, 1, 1.4); sph(0.12, sx * 0.24, 0.17, 0.4, 1, 0.7, 1.3, 0); // hind legs, paws
    P.push(new THREE.CylinderGeometry(0.1, 0.12, 0.72, 8).translate(sx * 0.21, 0.48, 0.33));
  }
  sph(0.18, -0.24, 0.2, 0.52);                                                                     // the ball (or cub) under one forepaw
  sph(0.16, 0, 0.75, -0.6, 1, 1.4, 0.8);                                                           // curled tail
  return mergeGeometries(P.map(clean), false);
}


// ------------------------------------------------------------------ build
export async function build(THREE_, ctx) {
  const t0 = performance.now();
  const TM = ctx.time || 'day', NIGHT = TM === 'night', DUSK = TM === 'dusk';
  const root = new THREE.Group(); root.name = 'durant'; root.position.set(S0[0], 0, S0[1]); root.rotation.y = TH;
  const R = rng(1911), B = new Batch();
  const gnd = (x, z) => ctx.sampleGround(...toW(x, z));
  let gS = gnd(0, 3.4); if (!(gS > 25 && gS < 45)) gS = WT_EST - H.WT_UP;
  const WT = gS + H.WT_UP, Y = (h) => WT + h, THR = WT + H.THR;          // Y(h): h above the water table; THR: south door sill
  console.log('[durant] water table ' + WT.toFixed(2) + ', south door sill ' + THR.toFixed(2) + ' (tree check estimate ' + WT_EST + ')');

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const rep = (t, s) => { t.repeat.set(s, s); return t; };
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const tp = (name, s, color, o = {}) => { const t = ctx.texPair(name); for (const k of [t.albedo, t.normal]) { k.repeat.set(s, s); k.wrapS = k.wrapT = THREE.RepeatWrapping; } return std({ map: t.albedo, normalMap: t.normal, color, roughness: 0.85, ...o }); };
  const lift = NIGHT ? 0x000000 : DUSK ? 0x121210 : 0x262624;
  const keyT = greekKeyTex(); keyT.repeat.set(1, 1);
  const lampE = NIGHT ? 3.2 : DUSK ? 1.6 : 0.1;
  const sashM = (o) => std({ roughness: 0.22, metalness: 0.25, envMap: env, envMapIntensity: 0.7, ...o });
  const litE = NIGHT ? 1.3 : DUSK ? 0.75 : 0;
  const litM = (dark, lit) => sashM({ map: dark, emissive: 0xffffff, emissiveMap: lit, emissiveIntensity: litE });
  const mats = {
    stone: std({ map: rep(ashlarTex(), 0.25), roughness: 0.82, emissive: lift }),
    trim: std({ map: rep(stoneTex(), 0.5), roughness: 0.78, color: 0xf4f3ef, emissive: lift }),
    key: std({ map: keyT, roughness: 0.8, emissive: lift }),
    step: std({ map: rep(stoneTex(), 0.5), roughness: 0.9, color: 0xe6e5e0, emissive: lift }),
    lion: std({ map: rep(stoneTex(), 0.8), roughness: 0.9, color: 0xf2f1ec, emissive: lift }),
    tile: tp('terracotta_tile', 0.4, 0xfff0ea, { roughness: 0.7 }),
    copper: tp('copper_patina', 0.5, 0x8aa596, { metalness: 0.3, roughness: 0.55, envMap: env, envMapIntensity: 0.4 }),
    flat: std({ color: 0x8b8d8a, roughness: 0.9 }),
    skyglass: std({ color: 0x9fb2b8, roughness: 0.2, metalness: 0.4, envMap: env, envMapIntensity: 1.0, emissive: 0xffd9a0, emissiveIntensity: NIGHT ? 0.5 : DUSK ? 0.2 : 0 }),
    interior: std({ color: 0x3f3a33, roughness: 0.95, emissive: 0xffc77a, emissiveIntensity: NIGHT ? 0.1 : 0 }),
    iron: std({ color: 0x2c312e, roughness: 0.5, metalness: 0.5, envMap: env, envMapIntensity: 0.4 }),
    mulch: std({ color: 0x4a3a2a, roughness: 1 }),
    plant: std({ color: 0x4d6e35, roughness: 1 }), plant2: std({ color: 0x6f8a4a, roughness: 1 }),
    curb: std({ map: rep(stoneTex(), 0.5), color: 0xcfcdc6, roughness: 0.9 }),
    glass: sashM({ map: sashTex({ seed: 3 }) }), glassLit: litM(sashTex({ seed: 4 }), sashTex({ lit: true })),
    grille: sashM({ map: grilleTex() }), grilleLit: litM(grilleTex(), grilleTex({ lit: true })),
    door: litM(doorTex(), doorTex({ lit: true })), transom: litM(transomTex(), transomTex({ lit: true })),
  };
  mats.key.map.wrapS = mats.key.map.wrapT = THREE.RepeatWrapping;

  // ---------------------------------------------------------------- faces: s along the face (left to right seen from outside), y up, z out
  const mkFace = (name, n, start, L, s0, s1) => {
    const t = [n[1], -n[0]];
    const F = new THREE.Matrix4().makeBasis(V3(t[0], 0, t[1]), V3(0, 1, 0), V3(n[0], 0, n[1])).setPosition(start[0], 0, start[1]);
    return { name, n, t, start, L, s0, s1, F, holes: [], gmin: 1e9 };
  };
  const faces = {
    S: mkFace('S', [0, 1], [-W / 2, 0], W, 0, W), E: mkFace('E', [1, 0], [W / 2, 0], D, T, D - T),
    N: mkFace('N', [0, -1], [W / 2, -D], W, 0, W), W: mkFace('W', [-1, 0], [-W / 2, -D], D, T, D - T),
  };
  const faceXZ = (f, s, off = 0) => [f.start[0] + f.t[0] * s + f.n[0] * off, f.start[1] + f.t[1] * s + f.n[1] * off];
  const gAt = (f, s, off = 0.3) => gnd(...faceXZ(f, s, off));
  for (const f of Object.values(faces)) for (let s = 0; s <= f.L + 1e-6; s += 1.2) f.gmin = Math.min(f.gmin, gAt(f, Math.min(s, f.L), 0.3), gAt(f, Math.min(s, f.L), 0.05));
  const addF = (f, mat, geo) => { const g = clean(geo); boxUV(g, 1); g.applyMatrix4(f.F); B.push(mat, g); };
  const boxF = (f, mat, sa, sb, ya, yb, za, zb) => addF(f, mat, new THREE.BoxGeometry(Math.abs(sb - sa), Math.abs(yb - ya), Math.abs(zb - za)).translate((sa + sb) / 2, (ya + yb) / 2, (za + zb) / 2));
  const hole = (f, sa, sb, ya, yb) => f.holes.push([sa, ya, sb, yb]);
  const pane = (f, mat, sa, sb, ya, yb, z = -0.3) => { const g = new THREE.PlaneGeometry(sb - sa, yb - ya).translate((sa + sb) / 2, (ya + yb) / 2, z); g.applyMatrix4(f.F); B.push(mat, clean(g)); };
  const litPick = () => (NIGHT || DUSK) && R() < 0.45;
  const frame = (f, sa, sb, ya, yb, w, p) => {                                            // architrave round an opening (jambs + head)
    boxF(f, 'trim', sa - w, sa, ya, yb + w, 0, p); boxF(f, 'trim', sb, sb + w, ya, yb + w, 0, p); boxF(f, 'trim', sa, sb, yb, yb + w, 0, p);
  };

  // upper storey: pair (two lights, colonnette between) or single, sill on the string course
  const upper = (f, c, pair) => {
    const y0 = Y(H.UP0), y1 = Y(H.UP1);
    const ops = pair ? [[c - 1.65, c - 0.25], [c + 0.25, c + 1.65]] : [[c - 0.82, c + 0.82]];
    for (const [a, b] of ops) { hole(f, a, b, y0, y1); pane(f, litPick() ? 'glassLit' : 'glass', a, b, y0, y1); }
    const a = ops[0][0], b = ops[ops.length - 1][1];
    frame(f, a, b, y0, y1, 0.16, 0.08);
    if (pair) {                                                                          // colonnette with base and capital, in front of the mullion pier
      addF(f, 'trim', new THREE.CylinderGeometry(0.17, 0.19, y1 - y0 - 0.5, 10).translate(c, (y0 + y1) / 2 - 0.02, 0.06));
      boxF(f, 'trim', c - 0.25, c + 0.25, y0, y0 + 0.22, -0.1, 0.28); boxF(f, 'trim', c - 0.28, c + 0.28, y1 - 0.28, y1, -0.1, 0.3);
    }
  };
  // lower storey windows of the long faces: plain with a cornice head (ends) or an aedicule with plaque and segmental pediment (middle)
  const lower = (f, c, ped) => {
    const hw = ped ? 0.85 : 0.82, y0 = Y(H.LO0), y1 = Y(H.LO1);
    hole(f, c - hw, c + hw, y0, y1); pane(f, litPick() ? 'glassLit' : 'glass', c - hw, c + hw, y0, y1);
    frame(f, c - hw, c + hw, y0, y1, 0.2, 0.14);
    boxF(f, 'trim', c - hw - 0.3, c + hw + 0.3, y0 - 0.16, y0, 0, 0.16);                                  // sill
    if (!ped) { boxF(f, 'trim', c - hw - 0.34, c + hw + 0.34, y1 + 0.2, y1 + 0.42, 0, 0.2); return; }
    const pw = hw + 0.62, yp = y1 + 0.2;
    boxF(f, 'trim', c - pw + 0.12, c - hw - 0.2, y0, yp + 0.62, 0, 0.07); boxF(f, 'trim', c + hw + 0.2, c + pw - 0.12, y0, yp + 0.62, 0, 0.07);   // outer strips
    boxF(f, 'trim', c - hw - 0.2, c + hw + 0.2, yp, yp + 0.62, 0, 0.07);                                    // frieze with the plaque
    boxF(f, 'trim', c - 0.65, c + 0.65, yp + 0.18, yp + 0.44, 0, 0.11);
    boxF(f, 'trim', c - pw, c + pw, yp + 0.62, yp + 0.78, 0, 0.24);                                         // cornice
    const sh = new THREE.Shape(), rr = pw - 0.05, rise = 0.72; sh.moveTo(-rr, 0);
    for (let i = 0; i <= 16; i++) { const a = Math.PI * (1 - i / 16); sh.lineTo(Math.cos(a) * rr, Math.sin(a) * rise); }
    sh.lineTo(rr - 0.3, 0);
    for (let i = 16; i >= 0; i--) { const a = Math.PI * (1 - i / 16); sh.lineTo(Math.cos(a) * (rr - 0.3), Math.sin(a) * (rise - 0.2)); }
    addF(f, 'trim', new THREE.ExtrudeGeometry(sh, { depth: 0.32, bevelEnabled: false }).translate(c, yp + 0.78, 0));   // segmental arch moulding
    const tym = new THREE.Shape(); tym.moveTo(-(rr - 0.3), 0);
    for (let i = 0; i <= 12; i++) { const a = Math.PI * (1 - i / 12); tym.lineTo(Math.cos(a) * (rr - 0.3), Math.sin(a) * (rise - 0.2)); }
    addF(f, 'trim', new THREE.ExtrudeGeometry(tym, { depth: 0.1, bevelEnabled: false }).translate(c, yp + 0.78, 0));   // tympanum
  };
  const basementLight = (f, c, hw = 0.65) => {
    const g = Math.max(gAt(f, c - hw, 0.3), gAt(f, c + hw, 0.3)), y0 = g + 0.35, y1 = Math.min(y0 + 1.0, Y(-0.55));
    if (y1 - y0 < 0.45) return;
    hole(f, c - hw, c + hw, y0, y1); pane(f, litPick() ? 'grilleLit' : 'grille', c - hw, c + hw, y0, y1, -0.32);
    frame(f, c - hw, c + hw, y0, y1, 0.12, 0.06); boxF(f, 'trim', c - hw - 0.15, c + hw + 0.15, y0 - 0.1, y0, 0, 0.1);
  };
  const stoop = (f, sc, hw, zl, steps, flare, topY, riser, tread = 0.34) => {             // landing + flared treads, boxes sunk into the ground
    const gb = Math.min(...[0, zl, zl + steps * tread].flatMap((z) => [-hw - flare * steps, 0, hw + flare * steps].map((ds) => gAt(f, sc + ds, z + 0.05)))) - 0.4;
    boxF(f, 'step', sc - hw, sc + hw, gb, topY, 0, zl);
    for (let j = 1; j <= steps; j++) { const w = hw + flare * j; boxF(f, 'step', sc - w, sc + w, gb, topY - riser * j, zl + tread * (j - 1), zl + tread * j); }
    return zl + tread * steps;
  };

  // --- long faces (E, W): five bays at 4.75 m about the middle; piers between the bays in the upper storey
  for (const key of ['E', 'W']) {
    const f = faces[key], m = f.L / 2, cs = [m - 9.6, m - 4.75, m, m + 4.75, m + 9.6];
    cs.forEach((c, k) => {
      const pair = k >= 1 && k <= 3;
      upper(f, c, pair); lower(f, c, pair);
      if (!(key === 'W' && k === 1)) basementLight(f, c, pair ? 0.75 : 0.6);
    });
    for (const p of [m - 7.1, m - 2.375, m + 2.375, m + 7.1]) {                              // pilaster strips with capitals
      boxF(f, 'trim', p - 0.5, p + 0.5, Y(H.SB1), Y(H.ARC0), 0, 0.07);
      boxF(f, 'trim', p - 0.62, p + 0.62, Y(H.ARC0) - 0.32, Y(H.ARC0), 0, 0.17);
    }
  }
  // --- short faces (S, N): three pairs at 4.8 m; lower storey blank but for the doors
  for (const key of ['S', 'N']) { const f = faces[key]; for (const d of [-4.8, 0, 4.8]) upper(f, f.L / 2 + d, true); }

  // --- main entrance, south face: tall doorway through the plinth (leaves + transom), architrave, consoles, cornice; flared stair, lions
  {
    const f = faces.S, c = W / 2, top = Y(H.DOOR1);
    hole(f, c - 1.2, c + 1.2, THR, top);
    pane(f, 'door', c - 1.2, c + 1.2, THR, THR + 2.44, -0.32);
    pane(f, 'transom', c - 1.2, c + 1.2, THR + 2.58, top, -0.32);
    boxF(f, 'iron', c - 1.2, c + 1.2, THR + 2.44, THR + 2.58, -0.36, -0.28);
    frame(f, c - 1.2, c + 1.2, THR, top, 0.4, 0.15);                                            // architrave
    boxF(f, 'trim', c - 1.78, c - 1.6, THR, top + 0.4, 0, 0.08); boxF(f, 'trim', c + 1.6, c + 1.78, THR, top + 0.4, 0, 0.08);
    boxF(f, 'trim', c - 1.78, c + 1.78, top + 0.4, Y(H.DCOR0), 0, 0.1);                          // frieze with rosettes
    boxF(f, 'trim', c - 2.3, c + 2.3, Y(H.DCOR0), Y(H.DCOR0) + 0.25, 0, 0.42);                   // cornice: bed + corona + cyma
    boxF(f, 'trim', c - 2.5, c + 2.5, Y(H.DCOR0) + 0.25, Y(H.DCOR0) + 0.6, 0, 0.6);
    boxF(f, 'trim', c - 2.45, c + 2.45, Y(H.DCOR0) + 0.6, Y(H.DCOR0) + 0.8, 0, 0.5);
    for (const sx of [-1, 1]) {
      const px = c + sx * 1.98;
      boxF(f, 'trim', px - 0.19, px + 0.19, Y(1.25), Y(H.DCOR0), 0, 0.26);                       // console: tall scroll bracket
      boxF(f, 'trim', px - 0.22, px + 0.22, Y(H.DCOR0) - 0.5, Y(H.DCOR0), 0, 0.42);
      addF(f, 'trim', new THREE.CylinderGeometry(0.19, 0.19, 0.38, 12).rotateZ(Math.PI / 2).translate(px, Y(1.3), 0.2));
      addF(f, 'trim', new THREE.CylinderGeometry(0.13, 0.13, 0.06, 10).rotateX(Math.PI / 2).translate(c + sx * 1.3, top + 0.82, 0.12));   // rosettes
    }
    stoop(f, c, 2.6, 1.3, H.RISERS, 0.32, THR, (THR - gS) / H.RISERS);
    const lg = lionGeo(); lg.scale(0.95, 0.95, 0.95);
    for (const sx of [-1, 1]) {
      const px = c + sx * 5.2, pz = 1.05, gb = Math.min(gAt(f, px - 0.85, pz - 0.7), gAt(f, px + 0.85, pz + 0.7), gAt(f, px, pz)) - 0.3, base = Math.max(gAt(f, px - 0.85, pz + 0.7), gAt(f, px + 0.85, pz + 0.7)) + 0.12;
      boxF(f, 'lion', px - 0.92, px + 0.92, gb, base + 0.12, pz - 0.78, pz + 0.78);              // foot slab
      boxF(f, 'lion', px - 0.82, px + 0.82, base + 0.12, base + 0.66, pz - 0.68, pz + 0.68);     // carved drum
      boxF(f, 'lion', px - 0.92, px + 0.92, base + 0.66, base + 0.8, pz - 0.78, pz + 0.78);
      boxF(f, 'lion', px - 0.66, px + 0.66, base + 0.8, base + 1.2, pz - 0.55, pz + 0.55);       // upper plinth
      const g = lg.clone(); if (sx > 0) g.scale(-1, 1, 1); g.translate(px, base + 1.2, pz - 0.05);
      const gg = clean(g); gg.applyMatrix4(f.F); B.push('lion', gg);
    }
    // planting beds with curbs each side of the stair (iris and low shrubs)
    for (const sx of [-1, 1]) {
      const a = c + sx * 4.3, b = c + sx * (W / 2 - 0.3), s0 = Math.min(a, b), s1 = Math.max(a, b), z1 = 2.4;
      const top = Math.max(...[0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => gAt(f, s0 + (s1 - s0) * i / 2, 0.2 + (z1 - 0.2) * j / 2)))) + 0.12;
      const gb = Math.min(...[0, 1].flatMap((i) => [0, 1].map((j) => gAt(f, s0 + (s1 - s0) * i, 0.2 + (z1 - 0.2) * j)))) - 0.3;
      boxF(f, 'curb', s0 - 0.15, s1 + 0.15, gb, top + 0.04, z1, z1 + 0.15);
      boxF(f, 'curb', sx > 0 ? s1 : s0 - 0.15, sx > 0 ? s1 + 0.15 : s0, gb, top + 0.04, 0.25, z1);
      boxF(f, 'mulch', s0, s1, gb, top, 0.25, z1);
      for (let i = 0; i < 11; i++) {
        const sx2 = s0 + 0.4 + R() * (s1 - s0 - 0.8), sz2 = 0.5 + R() * 1.6, r = 0.25 + R() * 0.3;
        if (Math.abs(sx2 - (c + sx * 5.2)) < 1.1 && sz2 < 1.9) continue;
        addF(f, R() < 0.5 ? 'plant' : 'plant2', new THREE.IcosahedronGeometry(r, 1).scale(1, 0.9 + R() * 0.5, 1).translate(sx2, top + r * 0.6, sz2));
      }
    }
  }
  // --- west face: basement door at the plaza level under the second bay from the north; north face: service door in the middle
  for (const [f, c] of [[faces.W, faces.W.L / 2 - 4.75], [faces.N, faces.N.L / 2]]) {
    const g = Math.max(gAt(f, c - 1, 1.2), gAt(f, c + 1, 1.2)), yd = g + 0.32, h = Math.min(2.5, Y(-0.4) - yd);
    hole(f, c - 0.8, c + 0.8, yd, yd + h); pane(f, 'door', c - 0.8, c + 0.8, yd, yd + h, -0.3);
    frame(f, c - 0.8, c + 0.8, yd, yd + h, 0.22, 0.1);
    boxF(f, 'trim', c - 1.15, c + 1.15, yd + h + 0.22, yd + h + 0.4, 0, 0.3);
    stoop(f, c, 1.1, 1.2, 2, 0.15, yd, 0.16);
  }

  // ---------------------------------------------------------------- walls with openings, water table, string course, entablature
  for (const f of Object.values(faces)) {
    const yb = f.gmin - 0.7, yt = Y(H.ARC0) + 0.05;
    const sh = new THREE.Shape([[f.s0, yb], [f.s1, yb], [f.s1, yt], [f.s0, yt]].map(([a, b]) => new THREE.Vector2(a, b)));
    for (const [sa, ya, sb, yb2] of f.holes) sh.holes.push(new THREE.Path([[sa, ya], [sa, yb2], [sb, yb2], [sb, ya]].map(([a, b]) => new THREE.Vector2(a, b))));
    addF(f, 'stone', new THREE.ExtrudeGeometry(sh, { depth: T, bevelEnabled: false }).translate(0, 0, -T));
    const ends = f.name === 'S' || f.name === 'N', a = ends ? -0.18 : 0.18, b = ends ? f.L + 0.18 : f.L - 0.18;
    const brk = f.name === 'S' ? [W / 2 - 2.0, W / 2 + 2.0] : null;                         // the water table stops at the doorway
    for (const [p, q] of brk ? [[a, brk[0]], [brk[1], b]] : [[a, b]]) {
      boxF(f, 'trim', p, q, Y(-0.38), Y(-0.1), 0, 0.12); boxF(f, 'trim', p, q, Y(-0.1), Y(0), 0, 0.18);
    }
    boxF(f, 'trim', a, b, Y(H.SB0), Y(H.SB1), 0, 0.14);                                       // string course = upper sill band
    const yk0 = Y(H.FR0), yk1 = Y(H.FR1), per = 0.9, ka = ends ? -0.13 : 0.13, kb = ends ? f.L + 0.13 : f.L - 0.13;
    const kg = quad([ka, yk0, 0.13], [kb, yk0, 0.13], [kb, yk1, 0.13], [ka, yk1, 0.13], [[ka / per, 0], [kb / per, 0], [kb / per, 1], [ka / per, 1]]);
    kg.applyMatrix4(f.F); B.push('key', kg);
    // modillions under the corona
    const L2 = f.L + (ends ? 1.2 : -1.2), n = Math.round(L2 / 0.84), s0 = ends ? -0.6 : 0.6, ds = L2 / n;
    const mod = new THREE.BoxGeometry(0.24, Y(H.COR0) - Y(H.MOD0), 0.5);
    for (let i = 0; i < n; i++) addF(f, 'trim', mod.clone().translate(s0 + (i + 0.5) * ds, (Y(H.MOD0) + Y(H.COR0)) / 2, 0.38 + 0.25));
  }
  // entablature rings (continuous round the body)
  { const add = (g) => { const c = clean(g); boxUV(c, 1); B.push('trim', c); };
    add(rectRingGeo(Y(H.ARC0), Y(H.FR0), 0.14, -0.1));                 // architrave
    add(rectRingGeo(Y(H.FR0), Y(H.FR1), 0.12, -0.1));                  // frieze body (Greek key quad in front)
    add(rectRingGeo(Y(H.FR1), Y(H.FR1) + 0.15, 0.28, -0.1));            // bed mould
    add(rectRingGeo(Y(H.FR1) + 0.15, Y(H.MOD0), 0.38, -0.1));          // egg-and-dart band
    add(rectRingGeo(Y(H.MOD0), Y(H.COR0), 0.38, -0.1));                // soffit backing behind the modillions
    add(rectRingGeo(Y(H.COR0), Y(H.COR1), 0.88, -0.1));                 // corona
    add(rectRingGeo(Y(H.COR1), Y(H.EAVE), 0.93, -0.1)); }              // cymatium
  // inner block so nothing is seen through the windows
  { const x0 = -W / 2 + T - 0.05, x1 = W / 2 - T + 0.05, z0 = -D + T - 0.05, z1 = -T + 0.05, y0 = Math.min(...Object.values(faces).map((f) => f.gmin)) - 0.3, y1 = Y(H.EAVE);
    B.push('interior', clean(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2))); }

  // ---------------------------------------------------------------- roof: red-tile hips up to a copper curb round a flat top with a big skylight
  {
    const o = 0.93, ye = Y(H.EAVE), yt = Y(H.EAVE) + H.RISE, zc = -D / 2;
    const xo = W / 2 + o, zS = o, zN = -D - o, xi = H.TOPX, zSi = zc + H.TOPZ, zNi = zc - H.TOPZ;
    const Lx = Math.hypot(xo - xi, yt - ye), Lz = Math.hypot(zS - zSi, yt - ye);
    const q = (a, b, c, d, u) => B.push('tile', quad(a, b, c, d, u));
    q([-xo, ye, zS], [xo, ye, zS], [xi, yt, zSi], [-xi, yt, zSi], [[0, 0], [2 * xo, 0], [xo + xi, Lz], [xo - xi, Lz]]);
    q([xo, ye, zN], [-xo, ye, zN], [-xi, yt, zNi], [xi, yt, zNi], [[0, 0], [2 * xo, 0], [xo + xi, Lz], [xo - xi, Lz]]);
    q([xo, ye, zS], [xo, ye, zN], [xi, yt, zNi], [xi, yt, zSi], [[0, 0], [zS - zN, 0], [(zS - zN) / 2 + H.TOPZ, Lx], [(zS - zN) / 2 - H.TOPZ, Lx]]);
    q([-xo, ye, zN], [-xo, ye, zS], [-xi, yt, zSi], [-xi, yt, zNi], [[0, 0], [zS - zN, 0], [(zS - zN) / 2 + H.TOPZ, Lx], [(zS - zN) / 2 - H.TOPZ, Lx]]);
    const roll = (a, b, r, key) => { const d = V3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = d.length(), g = new THREE.CylinderGeometry(r, r, len, 8); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), d.normalize())); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); const c = clean(g); boxUV(c, 1); B.push(key, c); };
    const ec = [[-xo, ye, zS], [xo, ye, zS], [xo, ye, zN], [-xo, ye, zN]], tc = [[-xi, yt, zSi], [xi, yt, zSi], [xi, yt, zNi], [-xi, yt, zNi]];
    for (let i = 0; i < 4; i++) roll(ec[i], tc[i], 0.12, 'tile');                                // hip rolls
    // copper curb (vertical band + roll + cresting) round the flat top
    const cy0 = yt - 0.1, cy1 = yt + H.CURB, ring = (y0, y1, hx, hz, th, key) => {
      const sh = new THREE.Shape([[-hx, -zc + hz], [hx, -zc + hz], [hx, -zc - hz], [-hx, -zc - hz]].map(([x, y]) => new THREE.Vector2(x, y)));
      sh.holes.push(new THREE.Path([[-hx + th, -zc + hz - th], [-hx + th, -zc - hz + th], [hx - th, -zc - hz + th], [hx - th, -zc + hz - th]].map(([x, y]) => new THREE.Vector2(x, y))));
      const g = new THREE.ExtrudeGeometry(sh, { depth: y1 - y0, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y0, 0); const c = clean(g); boxUV(c, 1); B.push(key, c);
    };
    ring(cy0, cy1, xi + 0.12, H.TOPZ + 0.12, 0.25, 'copper');
    ring(cy1, cy1 + 0.12, xi + 0.2, H.TOPZ + 0.2, 0.35, 'copper');
    const cr = [[-xi - 0.12, cy1 + 0.18, zSi + 0.12], [xi + 0.12, cy1 + 0.18, zSi + 0.12], [xi + 0.12, cy1 + 0.18, zNi - 0.12], [-xi - 0.12, cy1 + 0.18, zNi - 0.12]];
    for (let i = 0; i < 4; i++) roll(cr[i], cr[(i + 1) % 4], 0.1, 'copper');
    for (let i = 0; i < 4; i++) {                                                                // cresting (photo r01): small copper antefixes on the curb
      const [p, q] = [cr[i], cr[(i + 1) % 4]], len = Math.hypot(q[0] - p[0], q[2] - p[2]), n = Math.round(len / 0.55);
      for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; boxF({ F: new THREE.Matrix4() }, 'copper', p[0] + (q[0] - p[0]) * t - 0.1, p[0] + (q[0] - p[0]) * t + 0.1, cy1 + 0.2, cy1 + 0.36, p[2] + (q[2] - p[2]) * t - 0.1, p[2] + (q[2] - p[2]) * t + 0.1); }
    }
    B.push('flat', quad([-xi, yt + 0.15, zSi], [xi, yt + 0.15, zSi], [xi, yt + 0.15, zNi], [-xi, yt + 0.15, zNi], [[0, 0], [1, 0], [1, 1], [0, 1]]));
    // skylight: low glazed gable over the north three quarters of the flat top, ridge north-south, copper glazing bars
    const sw = xi - 1.2, s1 = zNi + 0.9, s2 = zSi - 3.2, sy = yt + 0.4, ry = sy + 1.1;
    const gl = (a, b, c, d) => B.push('skyglass', quad(a, b, c, d, [[0, 0], [1, 0], [1, 1], [0, 1]]));
    gl([sw, sy, s2], [sw, sy, s1], [0, ry, s1], [0, ry, s2]); gl([-sw, sy, s1], [-sw, sy, s2], [0, ry, s2], [0, ry, s1]);
    gl([-sw, sy, s2], [sw, sy, s2], [0, ry, s2], [0, ry, s2 + 1e-3]); gl([sw, sy, s1], [-sw, sy, s1], [0, ry, s1], [0, ry, s1 - 1e-3]);
    boxF({ F: new THREE.Matrix4() }, 'copper', -sw - 0.15, sw + 0.15, yt + 0.1, sy, s1 - 0.15, s2 + 0.15);
    roll([0, ry, s1], [0, ry, s2], 0.08, 'copper');
    for (let i = 0; i <= 8; i++) { const z = s1 + (s2 - s1) * i / 8; roll([-sw, sy, z], [0, ry, z], 0.04, 'copper'); roll([sw, sy, z], [0, ry, z], 0.04, 'copper'); }
    // roof plant on the south part of the flat top
    for (const [x, z, a, b, h] of [[-2.2, zSi - 1.4, 1.6, 1.2, 0.9], [1.6, zSi - 1.5, 2.2, 1.3, 1.1], [3.9, zSi - 1.2, 0.8, 0.8, 0.6]]) boxF({ F: new THREE.Matrix4() }, 'flat', x - a / 2, x + a / 2, yt + 0.15, yt + 0.15 + h, z - b / 2, z + b / 2);
  }

  // ---------------------------------------------------------------- lights (dusk/night): the entrance lantern
  const lights = [];
  if (NIGHT || DUSK) {
    const k = NIGHT ? 1 : 0.5, pl = new THREE.PointLight(0xffc477, 10 * k, 12, 1.6); pl.position.set(0, THR + 3.2, 1.0); lights.push(pl);
    const sp = new THREE.SpotLight(0xffd9a0, 60 * k, 24, 0.7, 1.0, 1.5); sp.position.set(5.5, gS + 0.3, 6.0); sp.target.position.set(2, Y(5), 0); lights.push(sp, sp.target);
  }
  const tris = B.build(mats, root, 'durant');
  for (const l of lights) root.add(l);
  root.userData.triangles = Math.round(tris); root.userData.F0 = THR;
  window.__durantTris = Math.round(tris);
  console.log('[durant] triangles ~' + Math.round(tris) + ', build ' + (performance.now() - t0).toFixed(0) + ' ms');
  return root;
}
