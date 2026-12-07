// Durant Hall (former Boalt Hall of Law), UC Berkeley. John Galen Howard, 1911. Granite ashlar box on a plinth: basement + two tall
// storeys, Greek-key frieze, dentil cornice, low hipped red-tile roof with a copper-edged flat top and a skylight. Main entrance on the
// SOUTH end (door with scroll brackets, five granite risers, two Chinese stone lions), service doors west and north.
// Frame: local x = along the south face (east-ish), z = out of the south face (south-ish), y absolute. Origin = middle of the south face
// (OSM way 24025026, rotated 15.5 deg like the campus grid). Sources, rounds and numbers: opus/NOTES.md.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { clean, boxUV } from '../doe/lib.js';
import { envGradient, envNight, rng } from '../doe/tex.js?v=2';
import { splitTrees } from '../trees/model.js';
import { ashlarTex, stoneTex, greekKeyTex, sashTex, grilleTex, doorTex, transomTex } from './tex.js?v=2';

// ------------------------------------------------------------------ plan (OSM way 24025026: a 20.8 x 25.4 m rectangle)
const P0 = [-210.03, 103.67], P5 = [-190.01, 98.13], P4 = [-196.86, 73.70];     // SW, SE, NE corners
const S0 = [(P0[0] + P5[0]) / 2, (P0[1] + P5[1]) / 2];
const W = Math.hypot(P5[0] - P0[0], P5[1] - P0[1]), D = Math.hypot(P4[0] - P5[0], P4[1] - P5[1]);
const TH = Math.atan2(P0[1] - P5[1], P5[0] - P0[0]), C = Math.cos(TH), S = Math.sin(TH);
const toW = (x, z) => [S0[0] + x * C + z * S, S0[1] - x * S + z * C];
const toL = (X, Z) => { const dx = X - S0[0], dz = Z - S0[1]; return [dx * C - dz * S, dx * S + dz * C]; };
const T = 0.5;                                                 // wall thickness
const H = { WT: 1.7, FF0: 1.75, FF1: 4.3, S2: 6.35, S2T: 9.35, WALL: 11.7, EAVE: 11.9, TOP: 14.25 };   // Y(h) = F0 + h - DROP (the plinth is lowered 0.8 m against the door landing); the doorway uses Yd   // heights above the door landing F0
const F0_EST = 33.15, TOP_EST = F0_EST + 15.2;

export const footprint = [[-W / 2 - 0.35, 0.35], [W / 2 + 0.35, 0.35], [W / 2 + 0.35, -D - 0.35], [-W / 2 - 0.35, -D - 0.35]].map(([x, z]) => toW(x, z));
export const carveLayers = ['zone', 'props', 'site'];
export const carveAboveY = 29.0;
export const carveRegions = [
  { poly: [[-W / 2 - 4.8, 4.8], [W / 2 + 4.8, 4.8], [W / 2 + 4.8, -D - 4.8], [-W / 2 - 4.8, -D - 4.8]].map(([x, z]) => toW(x, z)), aboveY: 29.0, layers: ['zone'] },   // old generic block incl. its proud trim (its triangles sit on the outline)
  { poly: [[-6.3, 0.35], [6.3, 0.35], [6.3, 3.9], [-6.3, 3.9]].map(([x, z]) => toW(x, z)), aboveY: 32.9, layers: ['props', 'site'] },                 // main stoop, lions, beds
  { poly: [[-W / 2 - 0.35, -D / 2 - 1.8], [-W / 2 - 3.4, -D / 2 - 1.8], [-W / 2 - 3.4, -D / 2 + 1.8], [-W / 2 - 0.35, -D / 2 + 1.8]].map(([x, z]) => toW(x, z)), aboveY: 31.7, layers: ['props', 'site'] },   // west door stoop
  { poly: [[-1.8, -D - 0.35], [1.8, -D - 0.35], [1.8, -D - 3.0], [-1.8, -D - 3.0]].map(([x, z]) => toW(x, z)), aboveY: 33.0, layers: ['props', 'site'] },   // north door stoop
];

// ------------------------------------------------------------------ trees: the ones that clip the building are found by script and removed whole
const OBST = [   // local boxes [x0, x1, z0, z1, yAboveF0], vertices of a tree inside any of them = clipping
  [-W / 2 - 0.3, W / 2 + 0.3, -D - 0.3, 0.3, 11.0], [-W / 2 - 1.1, W / 2 + 1.1, -D - 1.1, 1.1, 15.4],
  [-9.9, 9.9, 0, 3.7, 6.6], [-W / 2 - 3.0, -W / 2, -D / 2 - 1.9, -D / 2 + 1.9, 4.0], [-1.9, 1.9, -D - 2.6, -D, 4.0],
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
        for (const [lx, y, lz] of L) for (const b of OBST) if (lx > b[0] && lx < b[1] && lz > b[2] && lz < b[3] && y < F0_EST + b[4]) { hit = true; break; }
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
function lionGeo() {                                      // seated guardian lion, origin at the base centre, facing +z, about 1.75 m tall
  const P = [];
  const sph = (r, x, y, z, sx = 1, sy = 1, sz = 1) => { const g = new THREE.SphereGeometry(r, 10, 7); g.scale(sx, sy, sz); g.translate(x, y, z); P.push(g); };
  sph(0.5, 0, 0.55, -0.1, 0.8, 0.85, 1.0); sph(0.36, 0, 0.95, 0.22, 0.85, 1.25, 0.8);          // body, chest
  sph(0.3, 0, 1.38, 0.34); sph(0.44, 0, 1.3, 0.22, 1.0, 1.0, 0.65);                              // head, mane
  P.push(new THREE.BoxGeometry(0.3, 0.2, 0.22).translate(0, 1.28, 0.6));                          // muzzle
  for (const sx of [-1, 1]) {
    sph(0.09, sx * 0.2, 1.64, 0.3); sph(0.2, sx * 0.34, 0.24, -0.15, 0.8, 1, 1.2);               // ears, hind legs
    P.push(new THREE.CylinderGeometry(0.1, 0.11, 0.75, 8).translate(sx * 0.2, 0.4, 0.42)); sph(0.14, sx * 0.2, 0.08, 0.52, 1, 0.6, 1.4);   // forelegs, paws
  }
  sph(0.17, 0.3, 0.17, 0.7);                                                                     // ball under the right paw
  sph(0.12, 0, 0.8, -0.62); sph(0.1, 0, 0.98, -0.66);                                              // tail
  return mergeGeometries(P.map(clean), false);
}

// ------------------------------------------------------------------ build
export async function build(THREE_, ctx) {
  const t0 = performance.now();
  const TM = ctx.time || 'day', NIGHT = TM === 'night', DUSK = TM === 'dusk';
  const root = new THREE.Group(); root.name = 'durant'; root.position.set(S0[0], 0, S0[1]); root.rotation.y = TH;
  const R = rng(1911), B = new Batch(), Bd = new Batch();            // Bd = shadowless decals
  const gnd = (x, z) => ctx.sampleGround(...toW(x, z));
  let gF = gnd(0, 3.2); if (!(gF > 25 && gF < 45)) gF = 32.4;
  const F0 = gF + 0.75, Y = (h) => F0 + h - 0.8, Yd = (h) => F0 + h;
  console.log('[durant] door landing F0 = ' + F0.toFixed(2) + ' (estimate used by the tree check ' + F0_EST + ')');

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const rep = (t, s) => { t.repeat.set(s, s); return t; };
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const tp = (name, s, color, o = {}) => { const t = ctx.texPair(name); for (const k of [t.albedo, t.normal]) { k.repeat.set(s, s); k.wrapS = k.wrapT = THREE.RepeatWrapping; } return std({ map: t.albedo, normalMap: t.normal, color, roughness: 0.85, ...o }); };
  const lift = NIGHT ? 0x000000 : DUSK ? 0x14130f : 0x2e2c27;
  const stoneMap = rep(ashlarTex(), 0.25), plainMap = rep(stoneTex(), 0.5);
  const keyT = greekKeyTex(); keyT.repeat.set(1, 1);
  const lampE = NIGHT ? 3.2 : DUSK ? 1.6 : 0.1;
  const sashM = (o) => std({ roughness: 0.22, metalness: 0.25, envMap: env, envMapIntensity: 0.7, ...o });
  const litE = NIGHT ? 1.3 : DUSK ? 0.75 : 0;
  const litM = (dark, lit) => sashM({ map: dark, emissive: 0xffffff, emissiveMap: lit, emissiveIntensity: litE });
  const mats = {
    stone: std({ map: stoneMap, roughness: 0.82, emissive: lift }),
    trim: std({ map: plainMap, roughness: 0.78, color: 0xf3f1ea, emissive: lift }),
    key: std({ map: keyT, roughness: 0.8, emissive: lift }),
    step: std({ map: rep(stoneTex(), 0.5), roughness: 0.9, color: 0xe4e2db, emissive: lift }),
    lion: std({ map: rep(stoneTex(), 0.8), roughness: 0.9, color: 0xe9e7e0, emissive: lift }),
    tile: tp('terracotta_tile', 0.4, 0xffffff, { roughness: 0.7 }),
    copper: tp('copper_patina', 0.5, 0x7d968a, { metalness: 0.3, roughness: 0.55, envMap: env, envMapIntensity: 0.4 }),
    skyglass: std({ color: 0x35515a, roughness: 0.15, metalness: 0.5, envMap: env, envMapIntensity: 0.9, emissive: 0xffd9a0, emissiveIntensity: NIGHT ? 0.5 : DUSK ? 0.2 : 0 }),
    interior: std({ color: 0x3f3a33, roughness: 0.95, emissive: 0xffc77a, emissiveIntensity: NIGHT ? 0.1 : 0 }),
    iron: std({ color: 0x2c312e, roughness: 0.5, metalness: 0.5, envMap: env, envMapIntensity: 0.4 }),
    mulch: std({ color: 0x4a3a2a, roughness: 1 }),
    plant: std({ color: 0x4d6e35, roughness: 1 }), plant2: std({ color: 0x3a5a2c, roughness: 1 }),
    curb: std({ map: rep(stoneTex(), 0.5), color: 0xcfcdc6, roughness: 0.9 }),
    glass: sashM({ map: sashTex({ seed: 3 }) }), glassLit: litM(sashTex({ seed: 4 }), sashTex({ lit: true })),
    grille: sashM({ map: grilleTex() }), grilleLit: litM(grilleTex(), grilleTex({ lit: true })),
    door: litM(doorTex(), doorTex({ lit: true })), transom: litM(transomTex(), transomTex({ lit: true })),
    lampGlass: std({ color: 0xf2e6c0, emissive: 0xffcf7a, emissiveIntensity: lampE, roughness: 0.3 }),
  };
  mats.key.map.wrapS = mats.key.map.wrapT = THREE.RepeatWrapping;

  // ---------------------------------------------------------------- faces
  const mkFace = (name, n, start, L, s0, s1) => {
    const t = [n[1], -n[0]];
    const F = new THREE.Matrix4().makeBasis(V3(t[0], 0, t[1]), V3(0, 1, 0), V3(n[0], 0, n[1])).setPosition(start[0], 0, start[1]);
    return { name, n, t, start, L, s0, s1, F, holes: [], panes: [], gmin: 1e9 };
  };
  const faces = {
    S: mkFace('S', [0, 1], [-W / 2, 0], W, 0, W), E: mkFace('E', [1, 0], [W / 2, 0], D, T, D - T),
    N: mkFace('N', [0, -1], [W / 2, -D], W, 0, W), W: mkFace('W', [-1, 0], [-W / 2, -D], D, T, D - T),
  };
  const faceXZ = (f, s, off = 0) => [f.start[0] + f.t[0] * s + f.n[0] * off, f.start[1] + f.t[1] * s + f.n[1] * off];
  const gAt = (f, s, off = 0.3) => gnd(...faceXZ(f, s, off));
  for (const f of Object.values(faces)) for (let s = 0; s <= f.L + 1e-6; s += 1.2) f.gmin = Math.min(f.gmin, gAt(f, Math.min(s, f.L), 0.3), gAt(f, Math.min(s, f.L), 0.05));
  const addF = (f, mat, geo, bt = B) => { const g = clean(geo); boxUV(g, 1); g.applyMatrix4(f.F); bt.push(mat, g); };
  const boxF = (f, mat, sa, sb, ya, yb, za, zb, bt = B) => addF(f, mat, new THREE.BoxGeometry(Math.abs(sb - sa), Math.abs(yb - ya), Math.abs(zb - za)).translate((sa + sb) / 2, (ya + yb) / 2, (za + zb) / 2), bt);
  const hole = (f, sa, sb, ya, yb) => f.holes.push([sa, ya, sb, yb]);
  const pane = (f, mat, sa, sb, ya, yb, z = -0.28) => { const g = new THREE.PlaneGeometry(sb - sa, yb - ya).translate((sa + sb) / 2, (ya + yb) / 2, z); g.applyMatrix4(f.F); const c = clean(g); B.push(mat, c); };
  const litPick = () => (NIGHT || DUSK) && R() < 0.42;
  const sideTrim = (f, sa, sb, y0, y1, w, p) => { boxF(f, 'trim', sa - w, sa, y0, y1, 0, p); boxF(f, 'trim', sb, sb + w, y0, y1, 0, p); };

  // the 2nd-floor windows: pair (two openings, colonnette between) or single
  const secondFloor = (f, c, pair) => {
    const y0 = Y(H.S2), y1 = Y(H.S2T);
    const ops = pair ? [[c - 1.575, c - 0.225], [c + 0.225, c + 1.575]] : [[c - 0.7, c + 0.7]];
    const gl = pair ? c + 1.575 : c + 0.7, gr = gl - 0, gs = pair ? c - 1.575 : c - 0.7;
    for (const [a, b] of ops) { hole(f, a, b, y0, y1); pane(f, litPick() ? 'glassLit' : 'glass', a, b, y0, y1); }
    boxF(f, 'trim', gs - 0.2, gl + 0.2, y1, y1 + 0.24, 0, 0.14);                     // head
    sideTrim(f, gs, gl, y0, y1, 0.2, 0.1);                                              // jambs
    boxF(f, 'trim', gs - 0.3, gl + 0.3, y0 - 0.28, y0, 0, 0.16);                        // sill band
    if (pair) {                                                                          // colonnette in front of the mullion pier
      const g = new THREE.CylinderGeometry(0.15, 0.17, y1 - y0 - 0.5, 10).translate(c, (y0 + y1) / 2, 0.12); addF(f, 'trim', g);
      boxF(f, 'trim', c - 0.24, c + 0.24, y0, y0 + 0.2, 0, 0.3); boxF(f, 'trim', c - 0.26, c + 0.26, y1 - 0.3, y1, 0, 0.32);
    }
  };
  // first floor window of the long faces; pediment = segmental arch cap
  const firstFloor = (f, c, hw, ped) => {
    const y0 = Y(H.FF0), y1 = Y(H.FF1);
    hole(f, c - hw, c + hw, y0, y1); pane(f, litPick() ? 'glassLit' : 'glass', c - hw, c + hw, y0, y1);
    sideTrim(f, c - hw, c + hw, y0 - 0.05, y1 + 0.2, 0.22, 0.12);
    boxF(f, 'trim', c - hw - 0.22, c + hw + 0.22, y1, y1 + 0.22, 0, 0.14);
    boxF(f, 'trim', c - hw - 0.3, c + hw + 0.3, y0 - 0.22, y0 - 0.05, 0, 0.16);
    if (ped) {
      boxF(f, 'trim', c - hw - 0.1, c + hw + 0.1, y1 + 0.22, y1 + 0.62, 0, 0.1);                            // frieze plaque
      const rr = hw + 0.35, sh = new THREE.Shape(); sh.moveTo(-rr, 0); sh.lineTo(rr, 0);
      for (let i = 0; i <= 14; i++) { const a = Math.PI * i / 14; sh.lineTo(Math.cos(a) * rr, Math.sin(a) * 0.62); }
      const g = new THREE.ExtrudeGeometry(sh, { depth: 0.22, bevelEnabled: false }).translate(c, y1 + 0.62, 0); addF(f, 'trim', g);
      for (const sx of [-1, 1]) { const d = new THREE.CylinderGeometry(0.06, 0.06, 0.06, 8).rotateX(Math.PI / 2).translate(c + sx * (hw + 0.05), y1 + 0.42, 0.13); addF(f, 'trim', d); }
    }
  };
  const basementLight = (f, c) => {                                                       // small barred window in the plinth where the ground allows
    const g = gAt(f, c, 0.3), y0 = g + 0.4, y1 = y0 + 0.85;
    if (y1 > Y(H.WT) - 0.35) return;
    hole(f, c - 0.45, c + 0.45, y0, y1); pane(f, litPick() ? 'grilleLit' : 'grille', c - 0.45, c + 0.45, y0, y1, -0.3);
    boxF(f, 'trim', c - 0.65, c - 0.45, y0 - 0.1, y1 + 0.1, 0, 0.08); boxF(f, 'trim', c + 0.45, c + 0.65, y0 - 0.1, y1 + 0.1, 0, 0.08);
    boxF(f, 'trim', c - 0.65, c + 0.65, y1, y1 + 0.12, 0, 0.1); boxF(f, 'trim', c - 0.65, c + 0.65, y0 - 0.12, y0, 0, 0.1);
  };
  const stoop = (f, sc, hw, zl, steps, flare, topY, riser = 0.15, tread = 0.32) => {         // landing + `steps` flared treads, boxes sunk into the ground
    const gb = Math.min(...[0, zl, zl + steps * tread].flatMap((z) => [-hw - flare * steps, 0, hw + flare * steps].map((ds) => gAt(f, sc + ds, z + 0.05)))) - 0.4;
    boxF(f, 'step', sc - hw, sc + hw, gb, topY, 0, zl);
    for (let j = 1; j <= steps; j++) { const w = hw + flare * j; boxF(f, 'step', sc - w, sc + w, gb, topY - riser * j, zl + tread * (j - 1), zl + tread * j); }
    return zl + tread * steps;
  };

  // --- long faces (E, W): five bays, 2.7 | 5 | 5 | 5 | 5 | 2.7 m; first floor windows with pediments in the three middle bays
  for (const key of ['E', 'W']) {
    const f = faces[key], cs = [0, 1, 2, 3, 4].map((k) => f.L / 2 + (k - 2) * 5);
    cs.forEach((c, k) => {
      const pair = k >= 1 && k <= 3;
      secondFloor(f, c, pair); firstFloor(f, c, pair ? 0.85 : 0.7, pair);
      if (!(key === 'W' && k === 2)) basementLight(f, c);
      if (k < 4) boxF(f, 'trim', c + 2.5 - 0.6, c + 2.5 + 0.6, Y(9.55), Y(10.0), 0, 0.22);   // pier capital under the frieze
    });
  }
  // --- short faces (S, N): three pairs, 5 m pitch
  for (const key of ['S', 'N']) {
    const f = faces[key], cs = [-5, 0, 5].map((d) => f.L / 2 + d);
    cs.forEach((c) => secondFloor(f, c, true));
    for (const c of [f.L / 2 - 7.5, f.L / 2 - 2.5, f.L / 2 + 2.5, f.L / 2 + 7.5]) boxF(f, 'trim', c - 0.6, c + 0.6, Y(9.55), Y(10.0), 0, 0.22);
  }

  // --- main entrance, south face
  {
    const f = faces.S, c = W / 2, yl = F0;
    hole(f, c - 1.25, c + 1.25, yl, Yd(4.1));
    pane(f, 'door', c - 1.25, c + 1.25, yl, yl + 2.4, -0.3);
    pane(f, 'transom', c - 1.25, c + 1.25, yl + 2.52, Yd(4.1) - 0.04, -0.3);
    boxF(f, 'iron', c - 1.25, c + 1.25, yl + 2.4, yl + 2.52, -0.33, -0.27);
    boxF(f, 'trim', c - 1.7, c - 1.25, yl, Yd(4.1), 0, 0.16); boxF(f, 'trim', c + 1.25, c + 1.7, yl, Yd(4.1), 0, 0.16);   // jambs
    boxF(f, 'trim', c - 1.7, c + 1.7, Yd(4.1), Yd(4.5), 0, 0.16);                                                          // lintel
    boxF(f, 'trim', c - 1.55, c + 1.55, Yd(4.5), Yd(4.9), 0, 0.1);                                                        // frieze
    boxF(f, 'trim', c - 2.1, c + 2.1, Yd(4.9), Yd(5.15), 0, 0.55);                                                        // cornice slab
    for (const sx of [-1, 1]) {
      boxF(f, 'trim', c + sx * 1.85 - 0.15, c + sx * 1.85 + 0.15, Yd(3.5), Yd(4.9), 0, 0.36);                            // scroll bracket
      addF(f, 'trim', new THREE.CylinderGeometry(0.17, 0.17, 0.3, 12).rotateZ(Math.PI / 2).translate(c + sx * 1.85, Yd(3.5), 0.22));
      addF(f, 'trim', new THREE.CylinderGeometry(0.1, 0.1, 0.3, 10).rotateZ(Math.PI / 2).translate(c + sx * 1.85, Yd(4.6), 0.4));
      addF(f, 'trim', new THREE.CylinderGeometry(0.1, 0.1, 0.06, 10).rotateX(Math.PI / 2).translate(c + sx * 1.0, Yd(4.7), 0.13));   // rosette
    }
    const zEnd = stoop(f, c, 2.15, 1.5, 4, 0.36, F0);
    // lions on pedestals either side of the steps
    const lg = lionGeo(); lg.scale(0.95, 0.95, 0.95);
    for (const sx of [-1, 1]) {
      const px = c + sx * 5.1, pz = 1.1, gb = Math.min(gAt(f, px - 0.8, pz - 0.8), gAt(f, px + 0.8, pz + 0.8), gAt(f, px, pz)) - 0.3, base = Math.max(gAt(f, px - 0.8, pz + 0.8), gAt(f, px + 0.8, pz + 0.8)) + 0.05;
      boxF(f, 'step', px - 0.85, px + 0.85, gb, base + 0.45, pz - 0.85, pz + 0.85);
      boxF(f, 'step', px - 0.65, px + 0.65, base + 0.45, base + 0.75, pz - 0.65, pz + 0.65);
      const g = lg.clone(); if (sx > 0) g.scale(-1, 1, 1); g.translate(px, base + 0.75, pz - 0.05);
      const gg = clean(g); gg.applyMatrix4(f.F); B.push('lion', gg);
    }
    // planting beds with curbs each side of the stoop
    for (const sx of [-1, 1]) {
      const a = c + sx * 3.95, b = c + sx * (W / 2 - 0.3), s0 = Math.min(a, b), s1 = Math.max(a, b), z1 = 2.6;
      const top = Math.max(...[0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => gAt(f, s0 + (s1 - s0) * i / 2, 0.2 + (z1 - 0.2) * j / 2)))) + 0.14;
      const gb = Math.min(...[0, 1].flatMap((i) => [0, 1].map((j) => gAt(f, s0 + (s1 - s0) * i, 0.2 + (z1 - 0.2) * j)))) - 0.3;
      boxF(f, 'curb', s0 - 0.15, s1 + 0.15, gb, top + 0.04, z1, z1 + 0.15);
      boxF(f, 'curb', sx > 0 ? s1 : s0 - 0.15, sx > 0 ? s1 + 0.15 : s0, gb, top + 0.04, 0.25, z1);
      boxF(f, 'curb', sx > 0 ? s0 - 0.15 : s1, sx > 0 ? s0 : s1 + 0.15, gb, top + 0.04, 0.25, z1);
      boxF(f, 'mulch', s0, s1, gb, top, 0.25, z1);
      for (let i = 0; i < 9; i++) {
        const sx2 = s0 + 0.5 + R() * (s1 - s0 - 1), sz2 = 0.55 + R() * 1.5, r = 0.32 + R() * 0.34;
        if (Math.abs(sx2 - (c + sx * 5.1)) < 1.15 && sz2 < 1.9) continue;
        const g = new THREE.IcosahedronGeometry(r, 1).scale(1, 0.8 + R() * 0.3, 1).translate(sx2, top + r * 0.65, sz2); addF(f, R() < 0.5 ? 'plant' : 'plant2', g);
      }
    }
  }
  // --- west door (OSM footway ends at the middle of the west face) and north door (footway ends at the north face)
  {
    const f = faces.W, c = f.L / 2, gfr = gAt(f, c, 2.2), yd = gfr + 0.45;
    hole(f, c - 0.85, c + 0.85, yd, yd + 2.4); pane(f, 'door', c - 0.85, c + 0.85, yd, yd + 2.4, -0.3);
    boxF(f, 'trim', c - 1.1, c - 0.85, yd, yd + 2.65, 0, 0.12); boxF(f, 'trim', c + 0.85, c + 1.1, yd, yd + 2.65, 0, 0.12); boxF(f, 'trim', c - 1.1, c + 1.1, yd + 2.4, yd + 2.65, 0, 0.12);
    boxF(f, 'trim', c - 1.3, c + 1.3, yd + 2.65, yd + 2.85, 0, 0.35);
    stoop(f, c, 1.1, 1.4, 2, 0.2, yd);
    const g = ctx.sampleGround ? faces.N : null; void g;
    const n = faces.N, cn = n.L / 2, ynd = gAt(n, cn, 2.2) + 0.45;
    hole(n, cn - 0.85, cn + 0.85, ynd, ynd + 2.4); pane(n, 'door', cn - 0.85, cn + 0.85, ynd, ynd + 2.4, -0.3);
    boxF(n, 'trim', cn - 1.1, cn - 0.85, ynd, ynd + 2.65, 0, 0.12); boxF(n, 'trim', cn + 0.85, cn + 1.1, ynd, ynd + 2.65, 0, 0.12); boxF(n, 'trim', cn - 1.1, cn + 1.1, ynd + 2.4, ynd + 2.65, 0, 0.12);
    boxF(n, 'trim', cn - 1.3, cn + 1.3, ynd + 2.65, ynd + 2.85, 0, 0.35);
    stoop(n, cn, 1.1, 1.4, 2, 0.2, ynd);
  }

  // ---------------------------------------------------------------- walls with openings, string courses
  for (const f of Object.values(faces)) {
    const yb = f.gmin - 0.7, yt = Y(H.WALL);
    const sh = new THREE.Shape([[f.s0, yb], [f.s1, yb], [f.s1, yt], [f.s0, yt]].map(([a, b]) => new THREE.Vector2(a, b)));
    for (const [sa, ya, sb, yb2] of f.holes) sh.holes.push(new THREE.Path([[sa, ya], [sa, yb2], [sb, yb2], [sb, ya]].map(([a, b]) => new THREE.Vector2(a, b))));
    addF(f, 'stone', new THREE.ExtrudeGeometry(sh, { depth: T, bevelEnabled: false }).translate(0, 0, -T));
    // water table: moulded course, broken at the doors
    const brk = f.name === 'S' ? [W / 2 - 2.0, W / 2 + 2.0] : f.name === 'N' ? [f.L / 2 - 1.35, f.L / 2 + 1.35] : f.name === 'W' ? [f.L / 2 - 1.35, f.L / 2 + 1.35] : null;
    const ext = (f.name === 'S' || f.name === 'N') ? 0.12 : 0;
    const segs = brk ? [[-ext, brk[0]], [brk[1], f.L + ext]] : [[-ext, f.L + ext]];
    for (const [a, b] of segs) { boxF(f, 'trim', a, b, Y(H.WT - 0.28), Y(H.WT - 0.06), 0, 0.14); boxF(f, 'trim', a, b, Y(H.WT - 0.06), Y(H.WT), 0, 0.2); }
    // string course under the second-floor sills is the sill bands; frieze band with Greek key
    const a = (f.name === 'S' || f.name === 'N') ? -0.1 : 0, b = (f.name === 'S' || f.name === 'N') ? f.L + 0.1 : f.L;
    const y0 = Y(10.1), y1 = Y(10.6), per = 0.9;
    const kg = quad([a, y0, 0.1], [b, y0, 0.1], [b, y1, 0.1], [a, y1, 0.1], [[a / per, 0], [b / per, 0], [b / per, 1], [a / per, 1]]);
    kg.applyMatrix4(f.F); B.push('key', kg);
    const edge = new THREE.BoxGeometry(b - a, y1 - y0, 0.1).translate((a + b) / 2, (y0 + y1) / 2, 0.05); addF(f, 'trim', edge);   // body of the band behind the key face
    // dentils
    const n = Math.max(2, Math.round((f.name === 'S' || f.name === 'N' ? f.L + 0.6 : f.L - 0.6) / 0.72)), s0 = (f.name === 'S' || f.name === 'N') ? -0.3 : 0.3, ds = ((f.name === 'S' || f.name === 'N') ? f.L + 0.6 : f.L - 0.6) / n;
    const dent = new THREE.BoxGeometry(0.32, 0.42, 0.25);
    for (let i = 0; i < n; i++) { const g = dent.clone().translate(s0 + (i + 0.5) * ds, Y(11.06), 0.42); addF(f, 'trim', g); }
  }
  // cornice rings (continuous around the body), cymatium on top
  { const add = (g) => { const c = clean(g); boxUV(c, 1); B.push('trim', c); };
    add(rectRingGeo(Y(10.6), Y(10.85), 0.32, -0.1)); add(rectRingGeo(Y(10.85), Y(11.3), 0.3, -0.1));
    add(rectRingGeo(Y(11.3), Y(11.65), 0.85, -0.1)); add(rectRingGeo(Y(11.65), Y(H.EAVE), 0.72, -0.1)); }
  // inner block so nothing is seen through the windows
  { const x0 = -W / 2 + T - 0.05, x1 = W / 2 - T + 0.05, z0 = -D + T - 0.05, z1 = -T + 0.05, y0 = Math.min(...Object.values(faces).map((f) => f.gmin)) - 0.3, y1 = Y(H.EAVE);
    const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); B.push('interior', clean(g)); }

  // ---------------------------------------------------------------- roof: hip to a flat top, red clay tile, copper roll and skylight
  {
    const o = 0.66, Rn = 4.9, ye = Y(H.EAVE), yt = Y(H.TOP), L1 = Math.hypot(Rn, yt - ye);
    const xo = W / 2 + o, zS = o, zN = -D - o, xi = xo - Rn, zSi = zS - Rn, zNi = zN + Rn;
    const q = (a, b, c, d, u) => B.push('tile', quad(a, b, c, d, u));
    // south slope (normal up and +z), wound counter-clockwise from above
    q([-xo, ye, zS], [xo, ye, zS], [xi, yt, zSi], [-xi, yt, zSi], [[0, 0], [2 * xo, 0], [2 * xo - Rn, L1], [Rn, L1]]);
    q([xo, ye, zN], [-xo, ye, zN], [-xi, yt, zNi], [xi, yt, zNi], [[0, 0], [2 * xo, 0], [2 * xo - Rn, L1], [Rn, L1]]);
    q([xo, ye, zS], [xo, ye, zN], [xi, yt, zNi], [xi, yt, zSi], [[0, 0], [zS - zN, 0], [zS - zN - Rn, L1], [Rn, L1]]);
    q([-xo, ye, zN], [-xo, ye, zS], [-xi, yt, zSi], [-xi, yt, zNi], [[0, 0], [zS - zN, 0], [zS - zN - Rn, L1], [Rn, L1]]);
    B.push('copper', quad([-xi, yt, zSi], [xi, yt, zSi], [xi, yt, zNi], [-xi, yt, zNi], [[0, 0], [xi * 2, 0], [xi * 2, zSi - zNi], [0, zSi - zNi]]));
    const roll = (a, b, r, key) => { const d = V3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = d.length(), g = new THREE.CylinderGeometry(r, r, len, 8); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), d.normalize())); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); const c = clean(g); boxUV(c, 1); B.push(key, c); };
    const cr = [[-xi, yt + 0.02, zSi], [xi, yt + 0.02, zSi], [xi, yt + 0.02, zNi], [-xi, yt + 0.02, zNi]];
    for (let i = 0; i < 4; i++) roll(cr[i], cr[(i + 1) % 4], 0.15, 'copper');                         // rolled copper ridge around the flat top
    const ec = [[-xo, ye, zS], [xo, ye, zS], [xo, ye, zN], [-xo, ye, zN]], tc = [[-xi, yt, zSi], [xi, yt, zSi], [xi, yt, zNi], [-xi, yt, zNi]];
    for (let i = 0; i < 4; i++) roll(ec[i], tc[i], 0.09, 'tile');                                       // hip rolls
    // skylight: glazed pitched lantern along the long axis
    const sw = 2.2, sl = 6.4, sy = yt + 0.03, ry = sy + 1.05, zc = -D / 2;
    const gl = (a, b, c, d) => B.push('skyglass', quad(a, b, c, d, [[0, 0], [1, 0], [1, 1], [0, 1]]));
    gl([-sw, sy, zc + sl], [sw, sy, zc + sl], [0.3, ry, (zc + sl - 1.0)], [-0.3, ry, (zc + sl - 1.0)]);
    gl([sw, sy, zc - sl], [-sw, sy, zc - sl], [-0.3, ry, (zc - sl + 1.0)], [0.3, ry, (zc - sl + 1.0)]);
    gl([sw, sy, zc + sl], [sw, sy, zc - sl], [0.3, ry, (zc - sl + 1.0)], [0.3, ry, (zc + sl - 1.0)]);
    gl([-sw, sy, zc - sl], [-sw, sy, zc + sl], [-0.3, ry, (zc + sl - 1.0)], [-0.3, ry, (zc - sl + 1.0)]);
    const sk = [[-sw, sy, zc + sl], [sw, sy, zc + sl], [sw, sy, zc - sl], [-sw, sy, zc - sl]];
    for (let i = 0; i < 4; i++) roll(sk[i], sk[(i + 1) % 4], 0.09, 'copper');
    roll([0.3, ry, (zc + sl - 1.0)], [0.3, ry, (zc - sl + 1.0)], 0.07, 'copper'); roll([-0.3, ry, (zc + sl - 1.0)], [-0.3, ry, (zc - sl + 1.0)], 0.07, 'copper');
    for (let i = 1; i < 4; i++) { const z = zc - sl + i * 2 * sl / 4; roll([-sw, sy, z], [-0.3, ry, z], 0.045, 'copper'); roll([sw, sy, z], [0.3, ry, z], 0.045, 'copper'); }
  }

  // ---------------------------------------------------------------- lights (night)
  const lights = [];
  if (NIGHT || DUSK) {
    const k = NIGHT ? 1 : 0.5, f = faces.S;
    const [lx, lz] = [W / 2, 1.2], pl = new THREE.PointLight(0xffc477, 9 * k, 11, 1.6); pl.position.set(lx, Y(3.2), lz); lights.push(pl);
    const sp = new THREE.SpotLight(0xffd9a0, 70 * k, 24, 0.7, 1.0, 1.5); sp.position.set(W / 2 + 5.5, F0 - 0.2, 5.5); sp.target.position.set(W / 2 + 2, Y(7), 0); lights.push(sp, sp.target);
    void f;
  }
  const trisA = B.build(mats, root, 'durant');
  for (const l of lights) root.add(l);
  root.userData.triangles = Math.round(trisA);
  root.userData.F0 = F0;
  window.__durantTris = Math.round(trisA);
  console.log('[durant] triangles ~' + Math.round(trisA) + ', build ' + (performance.now() - t0).toFixed(0) + ' ms');
  return root;
}
