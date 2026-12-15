// South Hall, UC Berkeley (David Farquharson / Farquharson & Kenitzer, 1872-73; the oldest building on the campus). Pass 2 (opus),
// rebuilt from photos (opus/refs, opus/NOTES.md). Second Empire: a rock-faced granite basement, two storeys of red brick with tall
// round-headed windows in moulded cast-iron surrounds on panelled sill pedestals, fluted cast-iron pilasters at the corners and
// at the wings, a bracketed cornice; a slate mansard with polychrome bands: the taller central one with 8 arched dormers on each
// long side, a pale metal top and iron cresting; lower mansards on the two end wings with oeil-de-boeuf windows. Each wing front
// has an exterior chimney breast rising into a big stack; each end wall has four brick piers rising into four stacks, with the
// cast-iron relief panels (native fruits and grains) in the upper storey. East front: the glazed entrance porch with segmental
// arches, a balcony with urns, and the stair whose two flights descend left and right. West: a small porch at the ground door.
// Frame: local x = u runs NORTH along the long axis (campus grid, 16.2 deg), z = v points EAST (out of the front), y absolute.
// Origin = middle of the east front line (OSM way 24024509).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { clean, boxUV, instanced, lampPost, lathe } from '../doe/lib.js';
import { rng, envGradient, envNight } from '../doe/tex.js?v=2';
import { brickTex, graniteTex, slateTex, metalTex, crestTex, sashTex, doorTex, panelTex, reliefTex, pilasterTex, friezeTex, stoneTex, nameplateTex } from './tex.js?v=4';
import { splitTrees } from '../trees/model.js';
import { zbias } from '../trees/zbias.js';

// ------------------------------------------------------------------ frame
const P0 = [-54.82, 77.265], TH = 106.185 * Math.PI / 180, CS = Math.cos(TH), SN = Math.sin(TH);
const toW = (u, v) => [P0[0] + CS * u + SN * v, P0[1] - SN * u + CS * v];

// ------------------------------------------------------------------ plan (m). OSM: 45.3 x 16.24 m; the rear centre bay projects 1.16 m.
// The wings (u beyond +-11.67) project 0.5 m from the central block on the east front (photos c07, c02).
const W = 22.67, PI = 11.67, D = 16.22, UR = 12.4, DR = 17.4, J = 0.5;
const OUT = [[-W, 0], [-PI, 0], [-PI, -J], [PI, -J], [PI, 0], [W, 0], [W, -D], [UR, -D], [UR, -DR], [-UR, -DR], [-UR, -D], [-W, -D]];
// heights above Gc (the lawn in front of the porch); measured on the frontal panorama c02 (window pitch 2.98 m as the scale) and c06
const H = { B: 2.65, S1: 3.95, T1: 7.65, F1: 2.5, SC: 8.55, S2: 9.65, T2: 12.9, AR: 13.85, FR: 14.4, CR: 15.0, MC: 18.0, MP: 17.4 };
export const footprint = [[-W - 0.4, 0.8], [W + 0.4, 0.8], [W + 0.4, -DR - 0.5], [-W - 0.4, -DR - 0.5]].map(([u, v]) => toW(u, v));
export const carveLayers = ['zone', 'props'];
// the porch and stair stand on old paths/steps: clear the old 'site' layer right at the front, and at the west porch
export const carveRegions = [
  { poly: [[-10.0, -0.5], [10.0, -0.5], [10.0, 7.0], [-10.0, 7.0]].map(([u, v]) => toW(u, v)), aboveY: 41.6, layers: ['site', 'props'] },
  // the old block's east porch reaches down to y 38.8 and out to v 2.2: clear it from the bottom
  { poly: [[-4.0, -0.5], [4.0, -0.5], [4.0, 3.0], [-4.0, 3.0]].map(([u, v]) => toW(u, v)), aboveY: 37.5, layers: ['zone'] },
  // the old block's lowest pieces (areaways, plinth, steps) sit below the footprint's carve height and poke out as slivers
  { poly: [[-W - 1.5, 3.5], [W + 1.5, 3.5], [W + 1.5, -D - 1.4], [-W - 1.5, -D - 1.4]].map(([u, v]) => toW(u, v)), aboveY: 40.5, layers: ['zone'] },
  // old cornice / roof slivers just outside the end walls
  { poly: [[W + 0.3, 1.0], [W + 1.5, 1.0], [W + 1.5, -D - 1.0], [W + 0.3, -D - 1.0]].map(([u, v]) => toW(u, v)), aboveY: 50.0, layers: ['zone'] },
  { poly: [[-W - 1.5, 1.0], [-W - 0.3, 1.0], [-W - 0.3, -D - 1.0], [-W - 1.5, -D - 1.0]].map(([u, v]) => toW(u, v)), aboveY: 50.0, layers: ['zone'] },
  // the old campus block's west porch and its stair (outside the footprint, against the rear bay)
  { poly: [[-11.5, -16.9], [11.5, -16.9], [11.5, -24.5], [-11.5, -24.5]].map(([u, v]) => toW(u, v)), aboveY: 37.5, layers: ['zone', 'props', 'site'] },
];

// ------------------------------------------------------------------ trees: hide the old trees whose crowns cut the walls
const inPoly = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const segDist = (p, x, z) => { let m = 1e9; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); m = Math.min(m, Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz)); } return m; };
const PW = [[-W - 0.9, 0.9], [W + 0.9, 0.9], [W + 0.9, -DR - 0.9], [-W - 0.9, -DR - 0.9]].map(([u, v]) => toW(u, v));   // walls + cornice
const STAIR_W = [[-6.6, 0], [6.6, 0], [6.6, 4.4], [-6.6, 4.4]].map(([u, v]) => toW(u, v));
function clipping(treesRoot, margin = 0.4) {
  const xs = PW.map((p) => p[0]), zs = PW.map((p) => p[1]);
  const box = [Math.min(...xs) - 24, Math.max(...xs) + 24, Math.min(...zs) - 24, Math.max(...zs) + 24];
  const { trees } = splitTrees(treesRoot, box), bad = [];
  for (const t of trees) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, y1 = -1e9;
    for (const { mesh, id } of t.parts) { const s = mesh.comps.get(id); x0 = Math.min(x0, s.mn[0]); x1 = Math.max(x1, s.mx[0]); z0 = Math.min(z0, s.mn[2]); z1 = Math.max(z1, s.mx[2]); y1 = Math.max(y1, s.mx[1]); }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, r = Math.max(x1 - x0, z1 - z0) / 2 * 0.92;
    if (!isFinite(r) || cx < box[0] || cx > box[1] || cz < box[2] || cz > box[3]) continue;
    if (inPoly(PW, cx, cz) || segDist(PW, cx, cz) < r + margin || inPoly(PW, t.x, t.z) || segDist(PW, t.x, t.z) < 1.2 || inPoly(STAIR_W, t.x, t.z)) bad.push(t);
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
  window.__southhallTrees = { before: first.length, after };
  console.log('[south hall] trees clipping before', first.length, 'after', after);
  return first.length;
}

// ------------------------------------------------------------------ geometry helpers
class Geo {
  constructor() { this.parts = new Map(); }
  add(key, g, m = null, uv = false) { const c = clean(g); if (m) c.applyMatrix4(m); if (uv) boxUV(c, 1); if (!this.parts.has(key)) this.parts.set(key, []); this.parts.get(key).push(c); }
  box(key, u0, y0, v0, u1, y1, v1) { this.add(key, new THREE.BoxGeometry(Math.abs(u1 - u0), Math.abs(y1 - y0), Math.abs(v1 - v0)), new THREE.Matrix4().makeTranslation((u0 + u1) / 2, (y0 + y1) / 2, (v0 + v1) / 2), true); }
  build(mats, group) {
    let tris = 0;
    for (const [k, list] of this.parts) {
      if (!mats[k]) { console.warn('south hall: no material', k); continue; }
      const g = mergeGeometries(list, false); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mats[k]); m.name = 'southhall_' + k; m.castShadow = !k.startsWith('glass') && k !== 'crest'; m.receiveShadow = true;
      group.add(m); tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
    }
    return tris;
  }
}
const V2 = (a, b) => new THREE.Vector2(a, b);
function archPts(s0, s1, y0, y1, n = 7) {               // round-headed opening outline (semicircular head)
  const r = (s1 - s0) / 2, c = (s0 + s1) / 2, ys = y1 - r, p = [[s0, y0], [s1, y0], [s1, ys]];
  for (let k = 1; k < n; k++) { const a = Math.PI * k / n; p.push([c + r * Math.cos(a), ys + r * Math.sin(a)]); }
  p.push([s0, ys]); return p;
}
function segPts(s0, s1, y0, y1, rise, n = 7) {          // segmental-headed opening: y1 = top of the springing, rise = arch height
  const half = (s1 - s0) / 2, c = (s0 + s1) / 2, R = (half * half + rise * rise) / (2 * rise), yc = y1 + rise - R, a0 = Math.asin(half / R);
  const p = [[s0, y0], [s1, y0], [s1, y1]];
  for (let k = 1; k < n; k++) { const a = a0 - 2 * a0 * k / n; p.push([c + R * Math.sin(a), yc + R * Math.cos(a)]); }
  p.push([s0, y1]); return p;
}
const rectPts = (s0, s1, y0, y1) => [[s0, y0], [s1, y0], [s1, y1], [s0, y1]];
const shapeOf = (pts, holes = []) => { const s = new THREE.Shape(pts.map(([a, b]) => V2(a, b))); for (const h of holes) s.holes.push(new THREE.Path(h.map(([a, b]) => V2(a, b)))); return s; };
function revealGeo(pts, depth) {                       // the sides of a recessed opening: quads from z=0 back to z=-depth
  const pos = [], uv = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const q = [[a[0], a[1], 0], [b[0], b[1], 0], [b[0], b[1], -depth], [a[0], a[1], 0], [b[0], b[1], -depth], [a[0], a[1], -depth]];
    for (const p of q) { pos.push(...p); uv.push(p[0] + p[2], p[1]); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g;
}
function bboxUV(g, s0, s1, y0, y1) {
  const p = g.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[i * 2] = (p.getX(i) - s0) / (s1 - s0); uv[i * 2 + 1] = (p.getY(i) - y0) / (y1 - y0); }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g;
}
function quadGeo(a, b, c, d, uvs) {                     // a,b,c,d counter-clockwise seen from the front; uvs: 4 [u,v]
  const g = new THREE.BufferGeometry(), ix = [0, 1, 2, 0, 2, 3], pts = [a, b, c, d];
  g.setAttribute('position', new THREE.Float32BufferAttribute(ix.flatMap((i) => pts[i]), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(ix.flatMap((i) => uvs[i]), 2)); g.computeVertexNormals(); return g;
}
const triGeo = (a, b, c, uv = [[0, 0], [1, 0], [0.5, 1]]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv.flat(), 2)); g.computeVertexNormals(); return g; };

export async function build(THREE_, ctx) {
  const t0 = performance.now();
  const T = ctx.time || 'day', NIGHT = T === 'night', DUSK = T === 'dusk';
  const root = new THREE.Group(); root.name = 'southhall'; root.position.set(P0[0], 0, P0[1]); root.rotation.y = TH;
  const R = rng(1873), G = new Geo();
  const gnd = (u, v) => ctx.sampleGround(...toW(u, v));
  let Gc = gnd(0, 4.5); if (!(Gc > 30 && Gc < 60)) Gc = 42.5;
  const Y = (h) => Gc + h;
  let low = 1e9; for (const [u, v] of OUT) low = Math.min(low, gnd(u, v), gnd(u * 0.97, v * 0.97 + (v < -1 ? -0.4 : 0.4)));
  for (const [u, v] of [[0, 2], [0, 5], [-8, 3], [8, 3], [0, -DR - 1.5], [15, -D - 1], [-15, -D - 1], [-W - 1, -8], [W + 1, -8]]) low = Math.min(low, gnd(u, v));
  const baseY = low - 0.6;
  const gRear = Math.min(gnd(0, -DR - 1.5), gnd(-1.5, -DR - 2.5), gnd(1.5, -DR - 2.5));

  // ---------------------------------------------------------------- materials (toon-ish: a warm emissive lift by day, as Doe/Wheeler)
  const env = NIGHT ? envNight() : envGradient();
  const LIFT = NIGHT ? 0 : DUSK ? 0.08 : 0.3, EM = 0x4a3c30;
  const rep = (t, sx, sy = sx) => { t.repeat.set(sx, sy); return t; };
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.9, emissive: EM, emissiveIntensity: LIFT, ...o });
  const sashMat = (o) => new THREE.MeshStandardMaterial({ roughness: 0.22, metalness: 0.25, envMap: env, envMapIntensity: 0.7, ...o });
  const litMat = (map, emap) => sashMat({ map, emissive: 0xffffff, emissiveMap: emap, emissiveIntensity: NIGHT ? 0.95 : DUSK ? 0.65 : 0 });
  const lampE = NIGHT ? 3.2 : DUSK ? 1.6 : 0.1;
  const mats = {
    brick: std({ map: rep(brickTex(), 0.5), roughness: 0.92, side: THREE.DoubleSide }),
    granite: std({ map: rep(graniteTex(), 0.25), roughness: 0.95, side: THREE.DoubleSide, emissiveIntensity: LIFT * 0.8 }),
    stone: std({ map: rep(stoneTex(), 0.5), roughness: 0.88, side: THREE.DoubleSide, emissiveIntensity: LIFT * 0.6 }),
    trimD: std({ map: rep(stoneTex(), 0.5), color: 0xb8b0a4, roughness: 0.9, emissiveIntensity: LIFT * 0.4 }),
    porch: std({ map: rep(stoneTex(), 0.5), color: 0xc9c6c0, roughness: 0.88, side: THREE.DoubleSide, emissiveIntensity: LIFT * 0.6 }),
    pil: std({ map: rep(pilasterTex(), 1, 1), roughness: 0.85 }),
    frieze: std({ map: rep(friezeTex(), 1 / 0.75, 1 / 0.8), roughness: 0.88 }),
    panel: std({ map: panelTex(), roughness: 0.9 }),
    relief: std({ map: reliefTex(), roughness: 0.9 }),
    slate: std({ map: rep(slateTex(), 0.5), roughness: 0.72, metalness: 0.05, side: THREE.DoubleSide, emissiveIntensity: LIFT * 0.9 }),
    metal: std({ map: rep(metalTex(), 1 / 1.8), color: 0xbcbdb8, emissiveIntensity: LIFT * 0.3, roughness: 0.6, metalness: 0.25, envMap: env, envMapIntensity: 0.5, side: THREE.DoubleSide }),
    crest: new THREE.MeshStandardMaterial({ map: crestTex(), alphaTest: 0.5, side: THREE.DoubleSide, color: 0x2a2e31, roughness: 0.5, metalness: 0.5 }),
    copper: std({ color: 0x8a5a3c, roughness: 0.8, emissiveIntensity: LIFT * 0.5 }),
    iron: new THREE.MeshStandardMaterial({ color: 0x2b302d, roughness: 0.5, metalness: 0.5, envMap: env, envMapIntensity: 0.4 }),
    door: std({ map: doorTex({ red: true }), roughness: 0.55, emissiveIntensity: NIGHT ? 0 : LIFT * 0.5 }),
    doorB: std({ map: doorTex({ red: false }), roughness: 0.55, emissiveIntensity: NIGHT ? 0 : LIFT * 0.5 }),
    name: std({ map: nameplateTex(), roughness: 0.6 }),
    plant: std({ color: 0x3f5a2c, roughness: 1, emissive: 0x1d2a12, emissiveIntensity: LIFT }),
    lampGlass: new THREE.MeshStandardMaterial({ color: 0xf2e6c0, emissive: 0xffcf7a, emissiveIntensity: lampE, roughness: 0.3 }),
    glass: sashMat({ map: sashTex({ seed: 3 }) }), glassLit: litMat(sashTex({ seed: 5 }), sashTex({ seed: 5, lit: true })),
    glassF: sashMat({ map: sashTex({ seed: 8, flat: true, aspect: 1.3 }) }), glassFLit: litMat(sashTex({ seed: 9, flat: true, aspect: 1.3 }), sashTex({ seed: 9, lit: true, flat: true, aspect: 1.3 })),
    glassD: sashMat({ map: sashTex({ seed: 12, aspect: 2.2 }) }), glassDLit: litMat(sashTex({ seed: 13, aspect: 2.2 }), sashTex({ seed: 13, lit: true, aspect: 2.2 })),
    glassP: sashMat({ map: sashTex({ seed: 15, aspect: 1.0, cols: 3, flat: true }) }),
  };
  mats.crest.map.repeat.set(1 / 1.6, 1);

  // ---------------------------------------------------------------- faces of the outline
  const segs = OUT.map((a, i) => { const b = OUT[(i + 1) % OUT.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const F = new THREE.Matrix4().makeBasis(new THREE.Vector3(t[0], 0, t[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-t[1], 0, t[0])).setPosition(a[0], 0, a[1]);
    return { i, a, b, L, t, F, sOf: (c) => (Math.abs(t[0]) > 0.5 ? (c - a[0]) * t[0] : (c - a[1]) * t[1]) }; });
  const FM = (sg, s, y, z) => new THREE.Matrix4().multiplyMatrices(sg.F, new THREE.Matrix4().makeTranslation(s, y, z));
  const boxF = (sg, key, s, y, z, w, h, d) => G.add(key, new THREE.BoxGeometry(w, h, d), FM(sg, s, y, z), true);
  const bandF = (sg, s0, s1, y0, y1, pr, key = 'stone') => boxF(sg, key, (s0 + s1) / 2, (y0 + y1) / 2, pr / 2, s1 - s0, y1 - y0, pr);
  const wins = [];

  // one arched storey window: moulded surround (round head), ear bosses at the springing, a scrolled keystone, a sill on two consoles,
  // a sunk panel pedestal below; crown = a little pediment crest (wing windows)
  function archWindow(sg, s, y0, y1, w, ped, crown) {
    const m = 0.2, s0 = s - w / 2, s1 = s + w / 2;
    const outer = archPts(s0 - m, s1 + m, y0, y1 + m), inner = archPts(s0, s1, y0, y1);
    G.add('stone', new THREE.ExtrudeGeometry(shapeOf(outer, [inner]), { depth: 0.13, bevelEnabled: false, curveSegments: 1 }), sg.F);
    const ys = y1 - w / 2;
    for (const sd of [-1, 1]) {
      boxF(sg, 'stone', s + sd * (w / 2 + m + 0.02), ys, 0.17, 0.24, 0.24, 0.12);                          // ear boss
      boxF(sg, 'stone', s + sd * (w / 2 + m * 0.5), y0 - 0.32, 0.16, 0.2, 0.42, 0.22);                    // sill consoles
    }
    boxF(sg, 'stone', s, y1 + m * 0.7, 0.13, 0.26, 0.42, 0.22);                                              // keystone
    boxF(sg, 'stone', s, y1 + m + 0.18, 0.15, 0.5, 0.14, 0.2);
    if (crown) { const sh = new THREE.Shape([V2(-0.55, 0), V2(0.55, 0), V2(0, 0.42)]); G.add('stone', new THREE.ExtrudeGeometry(sh, { depth: 0.16, bevelEnabled: false }), FM(sg, s, y1 + m + 0.25, 0.02)); }
    boxF(sg, 'stone', s, y0 - 0.06, 0.12, w + 2 * m + 0.2, 0.12, 0.24);                                    // sill
    if (ped != null && y0 - 0.14 - ped > 0.3) {                                                               // panelled pedestal
      const ph = y0 - 0.12 - ped, pw = w + 2 * m;
      boxF(sg, 'stone', s, ped + ph / 2, 0.05, pw, ph, 0.1);
      G.add('panel', new THREE.PlaneGeometry(pw - 0.2, ph - 0.12), FM(sg, s, ped + ph / 2, 0.105));
    }
  }

  // per face: wall with holes (brick above the water table, granite below), windows, basement openings, bands, pilasters, piers
  const PAVW = [2.3, 8.1], BREAST = [3.4, 6.5];          // wing front: window columns and the chimney breast, measured from the outer corner
  const CEN = [3.85, 6.83, 9.8], PAIR = 0.84;             // central block window columns (+-u)
  const ENDB = [0, -2.97, 2.97, -5.94, 5.94], ENDP = [-1.485, 1.485, -4.455, 4.455];   // end walls: bay centres / pier centres from mid-depth
  const yB = Y(H.B);
  segs.forEach((sg) => {
    const i = sg.i, isPav = [0, 4, 6, 10].includes(i), isEnd = i === 5 || i === 11, isCen = i === 2 || i === 8, rear = i >= 6 && i <= 10;
    const arch = [], bsmt = [], reliefs = [];
    const at = (c) => sg.sOf(c);
    if (isPav) {
      const outerU = Math.abs(sg.a[0]) > Math.abs(sg.b[0]) ? sg.a[0] : sg.b[0], dir = -Math.sign(outerU);
      for (const d of PAVW) { const s = at(outerU + dir * d); arch.push({ s, fl: 1, crown: false }, { s, fl: 2, crown: true }); bsmt.push({ s }); }
    }
    if (isCen) {
      for (const c of CEN) for (const sd of [-1, 1]) { const s = at(sd * c); arch.push({ s, fl: 1 }, { s, fl: 2 }); bsmt.push({ s, door: !rear && c === 6.83 }); }
      for (const sd of [-1, 1]) { arch.push({ s: at(sd * PAIR), fl: 2, w: 1.0, pair: true }); if (rear) arch.push({ s: at(sd * PAIR), fl: 1, w: 1.0, pair: true }); }
      if (!rear) arch.push({ s: at(0), fl: 1, door: true });
    }
    if (isEnd) {
      const mid = -D / 2;
      for (const c of ENDB) { const s = at(mid + c); arch.push({ s, fl: 1, w: 1.15 }); reliefs.push(s); bsmt.push({ s }); }
    }
    const bh = [], gl = [];
    for (const a of arch) {
      const w = a.w || 1.25;
      if (a.door) {
        const pts = archPts(a.s - 0.95, a.s + 0.95, Y(H.F1), Y(H.F1) + 3.55); bh.push(pts);
        G.add('brick', revealGeo(pts, 0.55), sg.F);
        G.add('door', bboxUV(new THREE.ShapeGeometry(shapeOf(pts)), a.s - 0.95, a.s + 0.95, Y(H.F1), Y(H.F1) + 3.55), FM(sg, 0, 0, -0.55));
        continue;
      }
      const y0 = Y(a.fl === 1 ? H.S1 : H.S2), y1 = Y(a.fl === 1 ? H.T1 : H.T2);
      const pts = archPts(a.s - w / 2, a.s + w / 2, y0, y1); bh.push(pts);
      G.add('brick', revealGeo(pts, 0.32), sg.F);
      archWindow(sg, a.s, y0, y1, w, a.pair ? null : Y(a.fl === 1 ? H.B + 0.1 : H.SC + 0.42), a.crown);
      const gg = bboxUV(new THREE.ShapeGeometry(shapeOf(pts)), a.s - w / 2, a.s + w / 2, y0, y1);
      gg.applyMatrix4(FM(sg, 0, 0, -0.3));
      wins.push(1); G.add(R() < 0.45 ? 'glassLit' : 'glass', gg);
    }
    if (isCen) for (const fl of rear ? [1, 2] : [2]) {                      // the window pair shares one ped band
      const y0 = Y(fl === 1 ? H.S1 : H.S2), ped = Y(fl === 1 ? H.B + 0.1 : H.SC + 0.42), ph = y0 - 0.12 - ped;
      boxF(sg, 'stone', at(0), ped + ph / 2, 0.05, 2 * PAIR + 1.5, ph, 0.1);
    }
    // the relief panels of the upper storey on the end walls, and the small frieze panels above them
    for (const s of reliefs) {
      const y0 = Y(H.S2 + 0.1), y1 = Y(H.T2 - 0.1);
      boxF(sg, 'stone', s, (y0 + y1) / 2, 0.06, 1.55, y1 - y0 + 0.3, 0.12);
      G.add('relief', new THREE.PlaneGeometry(1.3, y1 - y0), FM(sg, s, (y0 + y1) / 2, 0.125));
    }
    // basement openings in the granite (segmental-headed windows, doors), smooth stone surrounds
    for (const b of bsmt) {
      const [pu, pv] = [sg.a[0] + sg.t[0] * b.s, sg.a[1] + sg.t[1] * b.s];
      const g0 = gnd(pu - sg.t[1] * 0.8, pv + sg.t[0] * 0.8), w = b.w || (b.door ? 1.15 : 1.1);
      const sill = b.door ? g0 + 0.02 : Math.max(g0 + 0.4, yB - 2.1), top = b.door ? Math.min(g0 + 2.3, yB - 0.12) : yB - 0.22;
      if (top - sill < 0.6) continue;
      const pts = rectPts(b.s - w / 2, b.s + w / 2, sill, top); gl.push(pts);
      G.add('granite', revealGeo(pts, 0.42), sg.F);
      const gg = bboxUV(new THREE.ShapeGeometry(shapeOf(pts)), b.s - w / 2, b.s + w / 2, sill, top); gg.applyMatrix4(FM(sg, 0, 0, -0.42));
      G.add(b.door ? 'doorB' : (R() < 0.35 ? 'glassFLit' : 'glassF'), gg);
      boxF(sg, 'stone', b.s, top + 0.12, 0.08, w + 0.5, 0.24, 0.16);
      for (const sd of [-1, 1]) boxF(sg, 'stone', b.s + sd * (w / 2 + 0.1), (sill + top) / 2, 0.06, 0.2, top - sill, 0.12);
      if (!b.door) boxF(sg, 'stone', b.s, sill - 0.05, 0.1, w + 0.35, 0.1, 0.2);
    }
    const wallTop = Y(H.AR);
    G.add('brick', new THREE.ShapeGeometry(shapeOf(rectPts(0, sg.L, yB, wallTop), bh)), sg.F);
    G.add('granite', new THREE.ShapeGeometry(shapeOf(rectPts(0, sg.L, baseY, yB), gl)), sg.F);
    // water table, string course, the cornice (bed moulding, frieze with panels, paired brackets, crown)
    // long faces run past the corners and cover them; ends and returns stop at the corners. Each kind of face is set 2.2 cm
    // higher than the last so that no two band tops are coplanar where they overlap (z-fighting)
    const long = [0, 2, 4, 6, 8, 10].includes(i), ext = long ? 0.3 : 0, e2 = long ? 0.6 : 0, e1 = long ? 0.2 : 0;
    const dz = [0, 3, 1, 3, 0, 2, 0, 3, 1, 3, 0, 2][i] * 0.022, Yb = (h) => Y(h) + dz;
    bandF(sg, -ext, sg.L + ext, Yb(H.B - 0.1), Yb(H.B + 0.1), 0.16);
    bandF(sg, -ext, sg.L + ext, Yb(H.SC), Yb(H.SC + 0.42), 0.15);                     // the band between the storeys (cast-iron spandrels)
    bandF(sg, -ext, sg.L + ext, Yb(H.S2 - 0.3), Yb(H.S2 - 0.18), 0.13);
    bandF(sg, -ext, sg.L + ext, Yb(H.AR - 0.05), Yb(H.AR + 0.15), 0.2);
    { const fg = new THREE.PlaneGeometry(sg.L + 2 * ext, H.FR - H.AR - 0.15), uv = fg.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * (sg.L + 2 * ext) + 0.35, uv.getY(k) * 0.8);
      G.add('frieze', fg, FM(sg, sg.L / 2, Y((H.AR + 0.15 + H.FR) / 2), 0.04)); }
    bandF(sg, -ext - e1, sg.L + ext + e1, Yb(H.FR), Yb(H.FR + 0.2), 0.45);
    bandF(sg, -ext - e2, sg.L + ext + e2, Yb(H.FR + 0.2), Yb(H.CR), 0.85);
    G.add('stone', quadGeo([sg.L + ext + e2, Yb(H.CR), 0.85], [-ext - e2, Yb(H.CR), 0.85], [-ext - e2, Yb(H.CR + 0.08), 0.6], [sg.L + ext + e2, Yb(H.CR + 0.08), 0.6], [[0, 0], [1, 0], [1, 1], [0, 1]]), sg.F);
    for (let s = 0.4; s <= sg.L - 0.2; s += 0.9) boxF(sg, 'stone', s, Y(H.AR + 0.38), 0.25, 0.28, 0.6, 0.46);   // paired brackets (one block)
    // fluted cast-iron pilasters: building corners and the wing / central block divisions (front and rear), end-wall corners
    const pil = (s0, s1) => {
      const w = s1 - s0, h = H.AR - H.B - 0.1, g = new THREE.BoxGeometry(w, h, 0.18);
      const uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setY(k, uv.getY(k) * h);
      G.add('pil', g, FM(sg, (s0 + s1) / 2, Y(H.B + 0.1 + h / 2), 0.09));
      for (const yy of [H.SC + 0.15, H.AR - 0.2]) boxF(sg, 'stone', (s0 + s1) / 2, Y(yy), 0.2, w + 0.16, 0.36, 0.24);
    };
    if (isPav) { const outerFirst = Math.abs(sg.a[0]) > Math.abs(sg.b[0]); if (outerFirst) { pil(0, 0.9); pil(sg.L - 1.1, sg.L - 0.2); } else { pil(0.2, 1.1); pil(sg.L - 0.9, sg.L); } }
    if (isEnd) { pil(0, 0.9); pil(sg.L - 0.9, sg.L); }
    if (isCen && !rear) { pil(0, 0.45); pil(sg.L - 0.45, sg.L); }
    // chimney breasts on the wing faces (brick, projecting 0.25 m, stone bands) and the brick piers of the end walls
    if (isPav) {
      const outerU = Math.abs(sg.a[0]) > Math.abs(sg.b[0]) ? sg.a[0] : sg.b[0], dir = -Math.sign(outerU);
      const s0 = at(outerU + dir * BREAST[0]), s1 = at(outerU + dir * BREAST[1]), lo = Math.min(s0, s1), hi = Math.max(s0, s1);
      boxF(sg, 'brick', (lo + hi) / 2, (yB + Y(H.AR)) / 2, 0.125, hi - lo, Y(H.AR) - yB, 0.25);
      for (const yy of [H.B, H.SC + 0.15]) boxF(sg, 'stone', (lo + hi) / 2, Y(yy), 0.28, hi - lo + 0.12, 0.3, 0.12);
      sg.breast = [lo, hi];
    }
    if (isEnd) {
      const mid = -D / 2; sg.piers = [];
      for (const c of ENDP) { const s = at(mid + c); boxF(sg, 'brick', s, (yB + Y(H.AR)) / 2, 0.1, 0.95, Y(H.AR) - yB, 0.2); boxF(sg, 'stone', s, Y(H.SC + 0.15), 0.22, 1.07, 0.3, 0.1); sg.piers.push(s); }
    }
    // ivy beds hugging the east and west walls (photos: ivy under the windows), not in front of doors and the stair
    if ((i === 0 || i === 4 || i === 2) && !rear) {
      const spans = i === 2 ? [[0.3, at(-7.6)], [at(-6.0), at(-2.9)], [at(2.9), at(6.0)], [at(7.6), sg.L - 0.3]] : [[0.3, sg.L - 0.3]];
      for (const [a, b] of spans) boxF(sg, 'plant', (a + b) / 2, Gc + 0.05, 0.9, b - a, 0.5, 1.6);
    }
  });

  // ---------------------------------------------------------------- roofs: slate mansards, metal tops, cresting, dormers, oculi, stacks
  const yb = Y(H.CR);
  const slopeQ = (A, B, C, Dd, L, S) => G.add('slate', quadGeo(A, B, C, Dd, [[0, 0], [L, 0], [L, S], [0, S]]));
  // central mansard: base u +-PI, v -J .. -DR at the cornice top, rising H.MC - H.CR with an inset of 1.0 m; low metal hip on top
  // the long slopes are set back 1.0 m at the top, the ends only 0.55 m (c02: the end hips are nearly upright; drone: the curb spans +-11.5)
  const cI = 1.0, cIe = 0.55, cY = Y(H.MC), cb = { u0: -PI, u1: PI, v0: -DR, v1: -J }, ct = { u0: -PI + cIe, u1: PI - cIe, v0: -DR + cI, v1: -J - cI };
  const cS = Math.hypot(H.MC - H.CR, cI);
  slopeQ([cb.u1, yb, cb.v1], [cb.u0, yb, cb.v1], [ct.u0, cY, ct.v1], [ct.u1, cY, ct.v1], cb.u1 - cb.u0, cS);   // east
  slopeQ([cb.u0, yb, cb.v0], [cb.u1, yb, cb.v0], [ct.u1, cY, ct.v0], [ct.u0, cY, ct.v0], cb.u1 - cb.u0, cS);   // west
  slopeQ([cb.u1, yb, cb.v0], [cb.u1, yb, cb.v1], [ct.u1, cY, ct.v1], [ct.u1, cY, ct.v0], cb.v1 - cb.v0, Math.hypot(H.MC - H.CR, cIe));   // north end
  slopeQ([cb.u0, yb, cb.v1], [cb.u0, yb, cb.v0], [ct.u0, cY, ct.v0], [ct.u0, cY, ct.v1], cb.v1 - cb.v0, Math.hypot(H.MC - H.CR, cIe));   // south end
  G.box('stone', ct.u0 - 0.12, cY - 0.05, ct.v0 - 0.12, ct.u1 + 0.12, cY + 0.12, ct.v1 + 0.12);              // curb moulding
  // weathered copper flashing along the foot of the mansards (the rust-brown line on the cornice in the drone photos)
  const fl = [[-PI, PI, -J - 0.02, -J + 0.5], [-UR, UR, -DR - 0.5, -DR + 0.02]];
  for (const sd of [-1, 1]) { const [a0, a1] = sd > 0 ? [PI, W + 0.3] : [-W - 0.3, -PI], [r0, r1] = sd > 0 ? [UR, W + 0.3] : [-W - 0.3, -UR];
    fl.push([a0, a1, 0.05, 0.55], [r0, r1, -D - 0.55, -D - 0.05], [Math.min(sd * (W + 0.05), sd * (W + 0.55)), Math.max(sd * (W + 0.05), sd * (W + 0.55)), -D, 0]); }
  for (const [u0, u1, v0, v1] of fl) G.box('copper', u0, yb + 0.12, v0, u1, yb + 0.17, v1);
  const hip = (r, y, rise, key = 'metal') => {                     // low hip roof over rect r at height y
    const hw = (r.v1 - r.v0) / 2, vc = (r.v0 + r.v1) / 2, ru0 = Math.min(r.u0 + hw, 0), ru1 = Math.max(r.u1 - hw, 0), yr = y + rise;
    const q = (a, b, c, d) => G.add(key, quadGeo(a, b, c, d, [a, b, c, d].map((p) => [p[0], p[2]])));
    q([r.u1, y, r.v1], [r.u0, y, r.v1], [ru0, yr, vc], [ru1, yr, vc]);
    q([r.u0, y, r.v0], [r.u1, y, r.v0], [ru1, yr, vc], [ru0, yr, vc]);
    G.add(key, triGeo([r.u1, y, r.v0], [r.u1, y, r.v1], [ru1, yr, vc], [[r.v0, 0], [r.v1, 0], [vc, 2]]));
    G.add(key, triGeo([r.u0, y, r.v1], [r.u0, y, r.v0], [ru0, yr, vc], [[r.v1, 0], [r.v0, 0], [vc, 2]]));
  };
  hip({ u0: ct.u0 + 0.05, u1: ct.u1 - 0.05, v0: ct.v0 + 0.05, v1: ct.v1 - 0.05 }, cY + 0.12, 1.25);
  const cresting = (u0, u1, v0, v1, y, h, sides) => {
    const ys = y + h / 2, mk = (len, m) => { const g = new THREE.PlaneGeometry(len, h); const uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setX(k, uv.getX(k) * len); G.add('crest', g, m); };
    if (sides.includes('E')) mk(u1 - u0, new THREE.Matrix4().makeTranslation((u0 + u1) / 2, ys, v1));
    if (sides.includes('W')) mk(u1 - u0, new THREE.Matrix4().makeTranslation((u0 + u1) / 2, ys, v0));
    if (sides.includes('N')) mk(v1 - v0, new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(u1, ys, (v0 + v1) / 2));
    if (sides.includes('S')) mk(v1 - v0, new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(u0, ys, (v0 + v1) / 2));
  };
  cresting(ct.u0, ct.u1, ct.v0, ct.v1, cY + 0.12, 1.0, 'ENWS');
  for (const [u, v] of [[ct.u0, ct.v0], [ct.u0, ct.v1], [ct.u1, ct.v0], [ct.u1, ct.v1]]) { G.box('iron', u - 0.07, cY, v - 0.07, u + 0.07, cY + 1.45, v + 0.07); G.add('iron', new THREE.SphereGeometry(0.11, 6, 4), new THREE.Matrix4().makeTranslation(u, cY + 1.5, v)); }

  // wing mansards: u PI..W (both ends), v 0..-D, rising H.MP - H.CR with an inset of 0.75 on the east, west and end sides
  const pI = 0.75, pY = Y(H.MP), pS = Math.hypot(H.MP - H.CR, pI);
  const wings = [];
  for (const sd of [-1, 1]) {
    const ui = sd * PI, uo = sd * W, ut = uo - sd * pI, v1 = 0, v0 = -D, t1 = v1 - pI, t0 = v0 + pI;
    const [ua, ub] = sd > 0 ? [ui, uo] : [uo, ui], [ta, tb] = sd > 0 ? [ui, ut] : [ut, ui];
    slopeQ([ub, yb, v1], [ua, yb, v1], [ta, pY, t1], [tb, pY, t1], ub - ua, pS);
    slopeQ([ua, yb, v0], [ub, yb, v0], [tb, pY, t0], [ta, pY, t0], ub - ua, pS);
    if (sd > 0) slopeQ([uo, yb, v0], [uo, yb, v1], [ut, pY, t1], [ut, pY, t0], D, pS);
    else slopeQ([uo, yb, v1], [uo, yb, v0], [ut, pY, t0], [ut, pY, t1], D, pS);
    // the side against the central mansard: a slate face closing the gap above the cornice
    G.add('slate', quadGeo([ui, yb, v0], [ui, yb, v1], [ui, pY, t1], [ui, pY, t0], [[0, 0], [D, 0], [D, 1.5], [0, 1.5]]));
    G.box('stone', Math.min(ta, tb) - 0.1, pY - 0.05, t0 - 0.1, Math.max(ta, tb) + 0.1, pY + 0.1, t1 + 0.1);
    hip({ u0: Math.min(ta, tb) + 0.05, u1: Math.max(ta, tb) - 0.05, v0: t0 + 0.05, v1: t1 - 0.05 }, pY + 0.1, 0.7);
    const cu0 = Math.min(ta, tb), cu1 = Math.max(ta, tb);
    cresting(cu0, cu1, t0, t1, pY + 0.1, 0.8, sd > 0 ? 'ENW' : 'ESW');
    wings.push({ sd, ut, t0, t1 });
  }

  // arched dormers on the central mansard (8 a side in groups 3 + 2 + 3): face with a round-headed window, scrolled side consoles,
  // a round hood with a crest, slate cheeks and a slate top back to the slope
  const DORM = [-8.73, -6.83, -4.93, -PAIR, PAIR, 4.93, 6.83, 8.73];
  // (drone close-up: round-headed windows nearly the height of the mansard under pointed, scrolled hoods with a finial; groups
  // joined by pilaster strips; the hood peaks sit just under the cresting)
  function pointedPts(s0, s1, ys, n = 5) {               // equilateral pointed arch from (s0, ys) over to (s1, ys)
    const w = s1 - s0, p = [];
    for (let k = 0; k <= n; k++) { const a = Math.PI - (Math.PI / 3) * k / n; p.push([s1 + w * Math.cos(a), ys + w * Math.sin(a)]); }
    for (let k = n - 1; k >= 0; k--) { const a = (Math.PI / 3) * k / n; p.push([s0 + w * Math.cos(a), ys + w * Math.sin(a)]); }
    return p;
  }
  function dormer(u, dir) {
    const vWall = dir > 0 ? -J : -DR, vFace = vWall + dir * 0.1, y0 = yb + 0.05, w = 0.84, m = 0.22;
    const winY0 = y0 + 0.32, winY1 = yb + 2.25, ys = winY1 - w / 2;                 // window: round head, top 2.25 above the cornice
    const F = new THREE.Matrix4().makeTranslation(u, 0, vFace).multiply(new THREE.Matrix4().makeRotationY(dir > 0 ? 0 : Math.PI));
    const place = (g, key, extra = null) => G.add(key, g, extra ? F.clone().multiply(extra) : F.clone());
    const hole = archPts(-w / 2, w / 2, winY0, winY1);
    const hw = w / 2 + m, plate = [[-hw, y0], [hw, y0], ...pointedPts(-hw, hw, ys).slice(0, 6).reverse().map(([x, y]) => [x, y]).reverse()];
    const plateP = [[-hw, y0], [hw, y0], ...pointedPts(-hw, hw, ys).reverse()];
    void plate;
    place(new THREE.ExtrudeGeometry(shapeOf(plateP, [hole]), { depth: 0.22, bevelEnabled: false, curveSegments: 1 }), 'stone', new THREE.Matrix4().makeTranslation(0, 0, -0.1));
    place(bboxUV(new THREE.ShapeGeometry(shapeOf(hole)), -w / 2, w / 2, winY0, winY1), R() < 0.4 ? 'glassDLit' : 'glassD', new THREE.Matrix4().makeTranslation(0, 0, -0.16));
    // hood: a pointed ring standing proud of the face, scrolls at its feet, a finial on the peak
    const ho = hw + 0.12, hi2 = w / 2 + 0.06;
    const hoodO = pointedPts(-ho, ho, ys - 0.05), hoodI = pointedPts(-hi2, hi2, ys - 0.05);
    const ring = [...hoodO, ...hoodI.slice().reverse()];
    place(new THREE.ExtrudeGeometry(shapeOf(ring), { depth: 0.16, bevelEnabled: false, curveSegments: 1 }), 'stone', new THREE.Matrix4().makeTranslation(0, 0, 0.1));
    const peak = ys - 0.05 + 2 * ho * Math.sin(Math.PI / 3);
    place(new THREE.BoxGeometry(0.14, 0.34, 0.14), 'stone', new THREE.Matrix4().makeTranslation(0, peak + 0.12, 0.2));
    for (const sd of [-1, 1]) {
      place(new THREE.BoxGeometry(0.22, 0.3, 0.3), 'stone', new THREE.Matrix4().makeTranslation(sd * ho, ys - 0.1, 0.16));                     // scroll
      place(new THREE.BoxGeometry(0.17, ys - y0 - 0.2, 0.3), 'stone', new THREE.Matrix4().makeTranslation(sd * (hw - 0.02), (y0 + ys - 0.2) / 2, 0.08));   // pilaster strip
    }
    place(new THREE.BoxGeometry(w + 2 * m + 0.4, 0.12, 0.4), 'stone', new THREE.Matrix4().makeTranslation(0, y0 + 0.26, 0.12));
    // cheeks and a pitched top from the face back to the slope
    const back = (h) => (h - H.CR) / (H.MC - H.CR) * cI;                // inset of the slope at height h above Gc
    const yt = ys + 0.2, vTop = vWall - dir * (back(peak - Gc) + 0.1), vF = vFace - dir * 0.1;
    for (const sd of [-1, 1]) { const x = u + sd * hw;
      G.add('slate', triGeo([x, y0, vF], [x, yt, vF], [x, yt, vTop]));
      G.add('slate', triGeo([x, y0, vF], [x, yt, vTop], [x, yt, vF]));
      // the two roof planes of the dormer top, from the eave (yt) to the ridge at the peak
      const A = [u + sd * hw, yt, vF], B = [u, peak, vF], C = [u, peak, vTop], Dd = [u + sd * hw, yt, vTop];
      G.add('slate', quadGeo(A, B, C, Dd, [[0, 0], [1, 0], [1, 1], [0, 1]])); G.add('slate', quadGeo(Dd, C, B, A, [[0, 0], [1, 0], [1, 1], [0, 1]]));
    }
  }
  for (const u of DORM) { dormer(u, 1); dormer(u, -1); }

  // oeil-de-boeuf windows on the wing mansards: above the wing windows (east and west), between the stacks on the end slopes
  function oculus(u, v, rotY, yc) {
    const mm = new THREE.Matrix4().makeTranslation(u, yc, v).multiply(new THREE.Matrix4().makeRotationY(rotY));
    G.add('stone', new THREE.TorusGeometry(0.42, 0.13, 6, 14), mm.clone());
    G.add('stone', new THREE.BoxGeometry(1.25, 0.2, 0.5).translate(0, -0.6, -0.1), mm.clone());
    G.add('stone', new THREE.BoxGeometry(0.3, 0.34, 0.24).translate(0, 0.58, 0.02), mm.clone());
    G.add('glassF', new THREE.CircleGeometry(0.38, 12).translate(0, 0, -0.04), mm.clone());
    G.add('slate', new THREE.BoxGeometry(1.2, 1.15, 0.7).translate(0, -0.05, -0.42), mm.clone());
  }
  const ocY = yb + 0.95, ocIn = (0.95 / (H.MP - H.CR)) * pI;
  for (const { sd } of wings) {
    for (const d of PAVW) { const u = sd * (W - d); oculus(u, 0 - ocIn + 0.1, 0, ocY); oculus(u, -D + ocIn - 0.1, Math.PI, ocY); }
    for (const c of [0, -2.97, 2.97]) oculus(sd * (W - ocIn + 0.1), -D / 2 + c, sd > 0 ? Math.PI / 2 : -Math.PI / 2, ocY);
  }

  // stacks: the wing-front stacks rise from the chimney breasts; four on each end wall from the piers; six on the central top
  function stack(u0, u1, v0, v1, yTop, opts = {}) {
    G.box('brick', u0, yb - 0.2, v0, u1, yTop, v1);
    G.box('stone', u0 - 0.12, yTop - 0.45, v0 - 0.12, u1 + 0.12, yTop - 0.3, v1 + 0.12);
    G.box('stone', u0 - 0.16, yTop - 0.02, v0 - 0.16, u1 + 0.16, yTop + 0.22, v1 + 0.16);
    G.box('brick', u0 + 0.08, yTop + 0.22, v0 + 0.08, u1 - 0.08, yTop + 0.45, v1 - 0.08);
    if (opts.band) G.box('stone', u0 - 0.1, opts.band, v0 - 0.1, u1 + 0.1, opts.band + 0.25, v1 + 0.1);
  }
  for (const sd of [-1, 1]) for (const [vw, dir] of [[0, 1], [-D, -1]]) {
    const uc = sd * (W - (BREAST[0] + BREAST[1]) / 2), hw = (BREAST[1] - BREAST[0]) / 2, vf = vw + dir * 0.25, vb = vw - dir * 1.4;
    stack(uc - hw, uc + hw, Math.min(vf, vb), Math.max(vf, vb), Y(18.1), { band: Y(16.5) });
    // the front face: vertical recessed panels and a carved arched crest at the top
    for (let k = 0; k < 5; k++) { const uu = uc - hw + 0.45 + k * (2 * hw - 0.9) / 4; G.box('granite', uu - 0.07, Y(15.4), vf - dir * 0.04, uu + 0.07, Y(16.5), vf + dir * 0.005); }
    const crestG = new THREE.ExtrudeGeometry(shapeOf(archPts(-0.55, 0.55, 0, 0.75), [archPts(-0.3, 0.3, 0.12, 0.55)]), { depth: 0.12, bevelEnabled: false, curveSegments: 1 });
    G.add('stone', crestG, new THREE.Matrix4().makeTranslation(uc, Y(17.1), vf).multiply(new THREE.Matrix4().makeRotationY(dir > 0 ? 0 : Math.PI)));
  }
  for (const sd of [-1, 1]) for (const c of ENDP) { const v = -D / 2 + c, uo = sd * (W + 0.2), ui = sd * (W - 0.85); stack(Math.min(uo, ui), Math.max(uo, ui), v - 0.5, v + 0.5, Y(19.1), { band: Y(16.9) }); }
  // four tall stacks on the central top, two pairs one behind the other (drone close-up; c02 shows the front pair at u +-5.4)
  for (const [u, v, top] of [[-6.0, -6.5, 20.3], [-4.2, -13.0, 20.3], [6.0, -6.5, 20.3], [4.2, -13.0, 20.3]]) stack(u - 0.6, u + 0.6, v - 0.5, v + 0.5, Y(top));

  // ---------------------------------------------------------------- east entrance: platform, the two flights, the glazed porch, balcony
  const PU = 2.7, PF = 3.9, FL0 = 1.9, PY = Y(H.F1), NR = 13, rise = H.F1 / NR, tread = 0.25;
  const stoneBox = (u0, y0, v0, u1, y1, v1) => G.box('porch', u0, y0, v0, u1, y1, v1);
  stoneBox(-PU, baseY, -J, PU, PY - 0.12, PF);                                       // solid platform under the landing
  stoneBox(-PU - 0.1, PY - 0.14, -J, PU + 0.1, PY, PF + 0.1);                         // landing slab with nosing
  for (let k = -1; k <= 1; k++) G.add('panel', new THREE.PlaneGeometry(1.45, Math.max(0.5, PY - 0.7 - Gc - 0.4)), new THREE.Matrix4().makeTranslation(k * 1.75, (PY - 0.6 + Gc + 0.4) / 2, PF + 0.02));
  for (const u of [-2.6, -0.875, 0.875, 2.6]) stoneBox(u - 0.13, baseY, PF - 0.05, u + 0.13, PY - 0.14, PF + 0.1);
  stoneBox(-PU - 0.08, baseY, PF - 0.05, PU + 0.08, Gc + 0.32, PF + 0.12);
  for (const sd of [-1, 1]) {
    for (let k = 0; k < NR; k++) {                                                  // flights: descending outward, parallel to the wall
      const uA = sd * (PU + k * tread), uB = sd * (PU + (k + 1) * tread), top = PY - (k + 1) * rise;
      stoneBox(Math.min(uA, uB), baseY, FL0, Math.max(uA, uB), top, PF - 0.25);
    }
    const run = (NR - 1) * tread, uEnd = sd * (PU + NR * tread);
    // the outer cheek wall (front, with the balustrade on it) and the inner wall against the facade
    for (const [v0, v1, hh] of [[PF - 0.25, PF + 0.05, 0.3], [FL0 - 0.25, FL0, 0.25]]) {
      const pts = [V2(PU, baseY), V2(PU + NR * tread + 0.1, baseY), V2(PU + NR * tread + 0.1, Y(rise) + hh), V2(PU, PY + hh)];
      const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: v1 - v0, bevelEnabled: false });
      G.add('porch', g, new THREE.Matrix4().makeBasis(new THREE.Vector3(sd, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, sd)).multiply(new THREE.Matrix4().makeTranslation(0, 0, sd > 0 ? v0 : -v1)), true);
    }
    G.add('panel', new THREE.PlaneGeometry(run * 0.8, 0.6).rotateZ(-sd * Math.atan2(H.F1, run)), new THREE.Matrix4().makeTranslation(sd * (PU + run / 2 + 0.1), (PY + Gc) / 2 - 0.5, PF + 0.06));
    void uEnd;
  }
  // balusters: platform front, up the flights (instanced), and the balcony on the porch
  const balu = lathe([[0, 0], [0.065, 0], [0.045, 0.08], [0.085, 0.28], [0.045, 0.5], [0.07, 0.6], [0, 0.6]].map(([r, y]) => [r, y * 0.72 / 0.6]), 4);
  const baluMats = [];
  const vB = PF - 0.1;
  for (let u = -PU + 0.32; u <= PU - 0.3; u += 0.27) baluMats.push(new THREE.Matrix4().makeTranslation(u, PY, vB));
  G.box('porch', -PU - 0.05, PY + 0.72, vB - 0.12, PU + 0.05, PY + 0.86, vB + 0.12);
  for (const sd of [-1, 1]) {
    const run = NR * tread, ang = Math.atan2(H.F1, run), nB = 13;
    for (let k = 0; k <= nB; k++) {
      const t = (k + 0.5) / (nB + 1), u = sd * (PU + 0.3 + t * (run - 0.6)), y = PY - (Math.abs(u) - PU) * H.F1 / run + 0.25;
      baluMats.push(new THREE.Matrix4().makeTranslation(u, y, vB));
    }
    const len = Math.hypot(run - 0.4, H.F1 * (run - 0.4) / run), mid = [sd * (PU + run / 2), (PY + Y(0)) / 2 + 0.25];
    for (const dy of [0, 0.78]) G.add('porch', new THREE.BoxGeometry(len, 0.13, 0.24), new THREE.Matrix4().makeTranslation(mid[0], mid[1] + dy + 0.05, vB).multiply(new THREE.Matrix4().makeRotationZ(sd > 0 ? -ang : ang)), true);
    // newels with urns at the head and the foot of the flight
    for (const [uu, yy] of [[sd * (PU + 0.05), PY], [sd * (PU + run + 0.05), Y(0.0)]]) {
      stoneBox(uu - 0.25, yy - 0.1, vB - 0.25, uu + 0.25, yy + 1.05, vB + 0.25);
      stoneBox(uu - 0.31, yy + 1.05, vB - 0.31, uu + 0.31, yy + 1.15, vB + 0.31);
      G.add('porch', lathe([[0, 0], [0.18, 0], [0.16, 0.1], [0.28, 0.27], [0.3, 0.38], [0.19, 0.52], [0.11, 0.6], [0.15, 0.68], [0, 0.7]], 8), new THREE.Matrix4().makeTranslation(uu, yy + 1.15, vB), true);
    }
  }
  // porch: four square piers, segmental arch to the front, glazed arched side openings, entablature, balcony with urns
  const PZ = 2.4, PW2 = 2.55, PT = Y(7.8), PE = Y(8.55);
  const front = new THREE.Matrix4().makeTranslation(-PW2, 0, PZ);
  const frontShape = shapeOf(rectPts(0, 2 * PW2, PY, PT), [segPts(1.0, 2 * PW2 - 1.0, PY, Y(6.85), 0.55, 8)]);
  G.add('porch', new THREE.ExtrudeGeometry(frontShape, { depth: 0.9, bevelEnabled: false, curveSegments: 1 }), front.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, -0.9)), true);
  for (const sd of [-1, 1]) {
    const side = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, -sd), new THREE.Vector3(0, 1, 0), new THREE.Vector3(sd, 0, 0)).setPosition(sd * PW2, 0, sd > 0 ? PZ : -J);
    const L = PZ + J, op = archPts(0.55, L - 0.95, PY + 0.9, Y(6.4), 8);
    const ps = shapeOf(rectPts(0, L, PY, PT), [sd > 0 ? op : op.map(([x, y]) => [L - x, y]).reverse()]);
    G.add('porch', new THREE.ExtrudeGeometry(ps, { depth: 0.45, bevelEnabled: false, curveSegments: 1 }), side.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, -0.45)), true);
    const opm = sd > 0 ? op : op.map(([x, y]) => [L - x, y]).reverse();
    const xs = opm.map((p) => p[0]); const gg = bboxUV(new THREE.ShapeGeometry(shapeOf(opm)), Math.min(...xs), Math.max(...xs), PY + 0.9, Y(6.4));
    G.add('glassP', gg, side.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, -0.22)));
    // pier faces: sunk panels and capitals
    G.add('panel', new THREE.PlaneGeometry(0.62, 2.4), new THREE.Matrix4().makeTranslation(sd * (PW2 - 0.52), PY + 1.7, PZ + 0.01));
    G.box('porch', sd * (PW2 - 0.52) - 0.5, Y(6.85), PZ - 0.05, sd * (PW2 - 0.52) + 0.5, Y(7.2), PZ + 0.14);
    G.box('porch', sd * (PW2 - 0.52) - 0.5, PY, PZ - 0.05, sd * (PW2 - 0.52) + 0.5, PY + 0.45, PZ + 0.12);
  }
  stoneBox(-PW2 - 0.15, PT, -J, PW2 + 0.15, PE, PZ + 0.2);                                   // entablature
  stoneBox(-PW2 - 0.3, PE - 0.12, -J, PW2 + 0.3, PE + 0.05, PZ + 0.38);                     // balcony slab / cornice
  G.add('frieze', new THREE.PlaneGeometry(2 * PW2 + 0.2, 0.6), new THREE.Matrix4().makeTranslation(0, (PT + PE) / 2 - 0.05, PZ + 0.21));
  const by = PE + 0.05;
  for (let u = -PW2 + 0.15; u <= PW2 - 0.1; u += 0.26) baluMats.push(new THREE.Matrix4().makeTranslation(u, by + 0.08, PZ + 0.18).multiply(new THREE.Matrix4().makeScale(0.85, 0.85, 0.85)));
  for (const sd of [-1, 1]) for (let v = -0.2; v < PZ; v += 0.26) baluMats.push(new THREE.Matrix4().makeTranslation(sd * (PW2 + 0.1), by + 0.08, v).multiply(new THREE.Matrix4().makeScale(0.85, 0.85, 0.85)));
  stoneBox(-PW2 - 0.25, by + 0.68, PZ + 0.06, PW2 + 0.25, by + 0.8, PZ + 0.32);
  for (const sd of [-1, 1]) {
    stoneBox(sd * (PW2 + 0.1) - 0.12, by + 0.68, -J, sd * (PW2 + 0.1) + 0.12, by + 0.8, PZ + 0.3);
    for (const v of [-0.3, PZ + 0.18]) { stoneBox(sd * (PW2 + 0.1) - 0.2, by, v - 0.2, sd * (PW2 + 0.1) + 0.2, by + 0.85, v + 0.2);
      G.add('porch', lathe([[0, 0], [0.15, 0], [0.13, 0.1], [0.22, 0.24], [0.24, 0.34], [0.15, 0.46], [0.09, 0.52], [0.12, 0.58], [0, 0.6]], 8), new THREE.Matrix4().makeTranslation(sd * (PW2 + 0.1), by + 0.85, v), true); }
  }
  for (const u of [-0.75, 0, 0.75]) { stoneBox(u - 0.14, by, PZ + 0.04, u + 0.14, by + 0.78, PZ + 0.32); }
  G.add('name', new THREE.PlaneGeometry(1.2, 0.3), new THREE.Matrix4().makeTranslation(0, Y(H.F1 + 3.75), -J + 0.03));
  G.box('porch', -PW2 + 0.05, PY - 0.02, -J, PW2 - 0.05, PY + 0.02, PZ);                 // porch floor

  // ---------------------------------------------------------------- west porch (wood painted grey, NRHP): ground-floor arched porch at the
  // door in the rear centre bay (OSM entrance, level 0) with a balustraded balcony on top (Google z21: ~4 x 2.7 m with a balustrade)
  {
    const g0 = gRear, pw = 2.0, v1 = -DR, v0 = -DR - 2.7, fl = g0 + 0.45, top = Y(7.8), ent = Y(8.55), uc = -0.4;
    const Fw = new THREE.Matrix4().makeTranslation(uc, 0, 0).multiply(new THREE.Matrix4().makeRotationY(Math.PI));   // local +z = west
    const P = (g, key, m = null) => G.add(key, g, m ? Fw.clone().multiply(m) : Fw.clone());
    const B = (u0, y0, w0, u1, y1, w1) => P(new THREE.BoxGeometry(u1 - u0, y1 - y0, w1 - w0), 'porch', new THREE.Matrix4().makeTranslation((u0 + u1) / 2, (y0 + y1) / 2, (w0 + w1) / 2));
    const z0 = -v1, z1 = -v0;                                                           // local depth: wall at z0, front at z1
    B(-pw - 0.1, baseY, z0, pw + 0.1, fl, z1 + 0.1);                                    // floor platform
    for (let k = 1; k <= 3; k++) B(-1.0, baseY, z1 + 0.1 + (k - 1) * 0.3, 1.0, fl - k * 0.15, z1 + 0.1 + k * 0.3);   // three steps
    const fs = shapeOf(rectPts(-pw, pw, fl, top), [segPts(-pw + 0.85, pw - 0.85, fl, Y(6.6), 0.45, 8)]);
    P(new THREE.ExtrudeGeometry(fs, { depth: 0.7, bevelEnabled: false, curveSegments: 1 }), 'porch', new THREE.Matrix4().makeTranslation(0, 0, z1 - 0.7));
    for (const sd of [-1, 1]) {
      const sideShape = shapeOf(rectPts(0, z1 - z0 - 0.7, fl, top), [archPts(0.35, z1 - z0 - 1.0, fl + 0.9, Y(6.2), 7)]);
      P(new THREE.ExtrudeGeometry(sideShape, { depth: 0.35, bevelEnabled: false, curveSegments: 1 }), 'porch',
        new THREE.Matrix4().makeTranslation(sd > 0 ? pw : -pw + 0.35, 0, z0).multiply(new THREE.Matrix4().makeRotationY(-Math.PI / 2)));
      P(new THREE.PlaneGeometry(0.55, 2.4), 'panel', new THREE.Matrix4().makeTranslation(sd * (pw - 0.45), fl + 1.6, z1 + 0.01));
    }
    B(-pw - 0.15, top, z0, pw + 0.15, ent, z1 + 0.15);
    B(-pw - 0.3, ent - 0.1, z0, pw + 0.3, ent + 0.06, z1 + 0.32);
    P(new THREE.PlaneGeometry(2 * pw + 0.2, 0.55), 'frieze', new THREE.Matrix4().makeTranslation(0, (top + ent) / 2 - 0.05, z1 + 0.16));
    const by = ent + 0.06, wm = (x, y, z) => Fw.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z).multiply(new THREE.Matrix4().makeScale(0.85, 0.85, 0.85)));
    for (let u = -pw + 0.2; u <= pw - 0.15; u += 0.26) baluMats.push(wm(u, by, z1 + 0.15));
    for (const sd of [-1, 1]) for (let z = z0 + 0.25; z < z1; z += 0.26) baluMats.push(wm(sd * (pw + 0.1), by, z));
    B(-pw - 0.2, by + 0.66, z1 + 0.03, pw + 0.2, by + 0.78, z1 + 0.27);
    for (const sd of [-1, 1]) { B(sd * (pw + 0.1) - 0.12, by + 0.66, z0, sd * (pw + 0.1) + 0.12, by + 0.78, z1 + 0.25); B(sd * (pw + 0.1) - 0.2, by, z1 - 0.05, sd * (pw + 0.1) + 0.2, by + 0.85, z1 + 0.33); }
    P(bboxUV(new THREE.ShapeGeometry(shapeOf(archPts(-0.75, 0.75, fl, fl + 2.9))), -0.75, 0.75, fl, fl + 2.9), 'doorB', new THREE.Matrix4().makeTranslation(0, 0, z0 + 0.02));
  }

  // ---------------------------------------------------------------- assemble
  let tris = G.build(mats, root);
  if (baluMats.length) { const im = instanced(balu, mats.porch, baluMats, 'southhall_balusters'); im.castShadow = true; im.receiveShadow = true; root.add(im); tris += baluMats.length * (balu.index ? balu.index.count : balu.attributes.position.count) / 3; }
  const lp = lampPost(3.0), lm = [-1, 1].map((sd) => new THREE.Matrix4().makeTranslation(sd * 5.5, Gc, PF + 0.55));
  root.add(instanced(lp.post, mats.iron, lm, 'southhall_lamp_posts')); root.add(instanced(lp.glass, mats.lampGlass, lm, 'southhall_lamp_glass'));
  const gm = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), mats.lampGlass); gm.position.set(0, Y(6.0), 0.9); root.add(gm);
  if (NIGHT || DUSK) {
    for (const sd of [-1, 1]) { const pl = new THREE.PointLight(0xffc477, NIGHT ? 9 : 4, 11, 1.6); pl.position.set(sd * 5.5, Gc + 3.1, PF + 0.55); root.add(pl); }
    const pl = new THREE.PointLight(0xffe2b0, NIGHT ? 8 : 4, 9, 1.6); pl.position.set(0, Y(5.4), 1.2); root.add(pl);
    // the east front is floodlit from the lawn at night (photo flickr_night_front): one wide warm spot
    const sp = new THREE.SpotLight(0xffc98a, NIGHT ? 70 : 25, 60, 1.05, 0.6, 1.2); sp.position.set(0, Gc + 0.6, 16); sp.target.position.set(0, Y(9), -1); root.add(sp); root.add(sp.target);
  }
  root.updateMatrixWorld(true);
  const ms = Math.round(performance.now() - t0);
  window.__southhallInfo = { tris: Math.round(tris), Gc, baseY, gRear, ms, windows: wins.length };
  console.log('[south hall] triangles ~', Math.round(tris), 'windows', wins.length, 'Gc', Gc.toFixed(2), 'rear', gRear.toFixed(2), 'baseY', baseY.toFixed(2), 'ms', ms);
  zbias(root, { southhall_panel: 1, southhall_relief: 1, southhall_frieze: 1, southhall_name: 1 });
  return root;
}
