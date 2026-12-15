// Wheeler Hall (UC Berkeley, John Galen Howard, 1917) - hand-built landmark, pass 2 (opus). See opus/NOTES.md.
// The building is a hollow square of four wings round a court (the court floor is the roof of Wheeler Auditorium):
// * SOUTH front (towards Sather Gate / the plaza): a rusticated arcade of nine arched doors on a brick landing and a broad
//   flight of steps; above it a giant Ionic colonnade of six free columns in front of a recessed two-storey wall (seven bays),
//   between two pavilions (tall arched window, paired fluted pilasters, iron balcony on consoles, raised attic block) and two
//   plain end blocks; entablature, modillion cornice and a low attic with small windows and six urns over the columns.
// * the WEST, NORTH and EAST wings: three storeys of windows over a rusticated ground storey, the same cornice, and a red
//   clay-tile hip roof (with dormers) running round the outside of the ring; flat roofs inside it; projecting corner blocks with
//   paired pilasters; a door on the north side (OSM entrance node).
// * the court: yellow stucco walls with two rows of windows, stair towers with tile hips in its north corners.
// Local frame: x = u east along the south front, z = v towards the south (the front faces +z), y = absolute height.
// Origin = SW corner of the south front (OSM way 1410826203), rotated 16.0 deg like the campus grid.
import * as THREE from 'three';
import { Batcher, M, clean, planarPoly, lathe, instanced, lampPost } from '../doe/lib.js';
import { envGradient, envNight, rng } from '../doe/tex.js?v=2';
import { ashlarTex, sashTex, archWindowTex, doorTex, swagTex, brickTex, dentilTex, railTex, fluteTex, surroundTex, cartoucheTex } from './tex.js?v=3';
import { splitTrees } from '../trees/model.js';
import { zbias } from '../trees/zbias.js';

// ------------------------------------------------------------------ frame
const P0 = [-140.85, 118.79];
const TH = 16.0 * Math.PI / 180;
const UX = [Math.cos(TH), -Math.sin(TH)], VZ = [Math.sin(TH), Math.cos(TH)];
export const toWorld = (u, v) => [P0[0] + UX[0] * u + VZ[0] * v, P0[1] + UX[1] * u + VZ[1] * v];

// ------------------------------------------------------------------ plan (OSM, local u/v; clockwise seen from above with z down)
const FW = 64.1;
const FE = -1.0;                                            // the end blocks stand 1 m behind the pavilions and the colonnade (photos w02, w06)
const P = [[0, FE], [FW, FE], [FW, -14.1], [59.7, -14.1], [59.7, -46.2], [62.0, -46.2], [62.0, -56.2], [-1.3, -56.2], [-1.3, -45.2], [3.0, -45.2], [3.0, -11.8], [0, -11.8]];
const P_OSM = P.map(([u, v]) => [u, v === FE ? 0 : v]);
// south front: seven colonnade bays of 4.16 m (urn spacing on the aerial) between the inner pilasters of two 8.4 m pavilions
const CX = FW / 2, BAY = 4.16;
const PIW = CX - 3.5 * BAY, PIE = CX + 3.5 * BAY;           // inner pilasters of the pavilions = the ends of the colonnade
const PCW = PIW - 3.8, PCE = PIE + 3.8;                     // pavilion centres (arched windows; OSM entrances at u 14.6, 50.8)
const PEW = PCW - 4.2, PEE = PCE + 4.2;                     // pavilion outer edges; the end blocks lie beyond them
const PQW = PIW + 0.4, PQE = PIE - 0.4;                     // the recessed colonnade wall runs between these
const COLS = [1, 2, 3, 4, 5, 6].map((k) => PIW + k * BAY);  // six free columns
// heights (absolute). Ground floor / landing at F; proportions from the frontal photos, total height from the old block (58 m)
const FOOT = 34.5, F = 40.0;
const CB = F + 5.5;                                         // top of the rusticated arcade storey (stylobate, string course)
const PT = CB + 0.85;                                       // top of the column pedestals
const CT = F + 13.6;                                        // top of the capitals = foot of the entablature
const MC = F + 15.5;                                        // top of the main cornice
const CKY = 0.6, CKX = 0.7, FR = MC - 1.4 * CKY;            // cornice profile scale; FR = foot of the cornice (top of the frieze)
const AT = MC + 1.25;                                       // colonnade attic top
const PA = MC + 2.4;                                        // pavilion attic top
const YE = MC + 0.05, RUNR = 4.9, YD = YE + 2.5;            // tile hip: eave height, horizontal run, deck height
const SD = 56.9;                                            // lower roof deck behind the colonnade attic
const CD = -3.0;                                            // face of the recessed colonnade wall
const WT = 0.7;                                             // wall thickness
const COURT = [17.3, 46.8, -43.6, -13.0], CR = 49.0;        // court (u0, u1, v0, v1) and the top of its roof (auditorium)

// footprint for the old-geometry carve: the building plus the landing and steps in front
const FPL = [[-2.4, -57.5], [66.5, -57.5], [66.5, 0.2], [66.5, 11.2], [-2.4, 11.2]];
export const footprint = FPL.map(([u, v]) => toWorld(u, v));
export const carveLayers = ['zone', 'props'];
export const carveAboveY = 34.0;
export const carveRegions = [{ poly: [[-2.4, 0.1], [66.2, 0.1], [66.2, 11.2], [-2.4, 11.2]].map(([u, v]) => toWorld(u, v)), aboveY: 37.0, layers: ['site'] }];

function offsetPoly(poly, d) {                      // outward offset (d > 0) of an orthogonal polygon (clockwise as above), mitred
  const n = poly.length, out = [];
  const nrm = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); return [-dz / l, dx / l]; };
  for (let i = 0; i < n; i++) {
    const a = nrm(poly[(i + n - 1) % n], poly[i]), b = nrm(poly[i], poly[(i + 1) % n]), k = d / (1 + a[0] * b[0] + a[1] * b[1]);
    out.push([poly[i][0] + k * (a[0] + b[0]), poly[i][1] + k * (a[1] + b[1])]);
  }
  return out;
}

// ------------------------------------------------------------------ trees: hide the old trees whose crowns cut the walls or the steps
const inPoly = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const segDist = (p, x, z) => { let m = 1e9; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); m = Math.min(m, Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz)); } return m; };
const PW = offsetPoly(P_OSM, 0.9).map(([u, v]) => toWorld(u, v));                                 // walls + cornice
const STEPS_W = [[3.6, 0], [53.0, 0], [53.0, 10.8], [3.6, 10.8]].map(([u, v]) => toWorld(u, v));
function clipping(treesRoot, margin = 0.5) {
  const xs = PW.map((p) => p[0]), zs = PW.map((p) => p[1]);
  const box = [Math.min(...xs) - 24, Math.max(...xs) + 24, Math.min(...zs) - 24, Math.max(...zs) + 24];
  const { trees } = splitTrees(treesRoot, box), bad = [];
  for (const t of trees) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const { mesh, id } of t.parts) { const s = mesh.comps.get(id); x0 = Math.min(x0, s.mn[0]); x1 = Math.max(x1, s.mx[0]); z0 = Math.min(z0, s.mn[2]); z1 = Math.max(z1, s.mx[2]); }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, r = Math.max(x1 - x0, z1 - z0) / 2 * 0.92;
    if (!isFinite(r) || cx < box[0] || cx > box[1] || cz < box[2] || cz > box[3]) continue;
    if (inPoly(PW, cx, cz) || segDist(PW, cx, cz) < r + margin || inPoly(PW, t.x, t.z) || segDist(PW, t.x, t.z) < 1.2 || inPoly(STEPS_W, t.x, t.z)) bad.push(t);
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
  window.__wheelerTrees = { before: first.length, after };
  console.log('[wheeler] trees clipping before', first.length, 'after', after);
  return first.length;
}

export async function build(THREE_, ctx) {
  const T = ctx.time || 'day', NIGHT = T === 'night', DUSK = T === 'dusk';
  const root = new THREE.Group(); root.name = 'wheeler';
  const bldg = new THREE.Group(); bldg.position.set(P0[0], 0, P0[1]); bldg.rotation.y = TH; root.add(bldg);
  const B = new Batcher();
  const R = rng(1917);
  const groundAt = (u, v) => { const [x, z] = toWorld(u, v); return ctx.sampleGround(x, z); };
  const { mergeGeometries } = await import('three/addons/BufferGeometryUtils.js');

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const tp = (name) => ctx.texPair(name);
  const tile = tp('terracotta_tile'), copT = tp('copper_patina'), stuc = tp('cream_stucco');
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const LIFT = NIGHT ? 0 : DUSK ? 0.1 : 0.38;
  const EM = 0x4a463e;
  const ash = ashlarTex({ course: 0.5 }), rustT = ashlarTex({ course: 0.62, rust: true, seed: 12 });
  const mk = (map, rep, o = {}) => { map.repeat.set(rep, rep); return std({ map, roughness: 0.85, emissive: EM, emissiveIntensity: LIFT, ...o }); };
  const brick = brickTex(); brick.repeat.set(1 / 4, 1 / 4);
  const fl = fluteTex();
  const mats = {
    wall: mk(ash, 1 / 4),
    rust: mk(rustT, 1 / 4),
    trim: std({ color: 0xe4e0d5, roughness: 0.8, emissive: EM, emissiveIntensity: LIFT }),
    stone: std({ color: 0xd8d4c8, roughness: 0.82, emissive: EM, emissiveIntensity: LIFT }),
    step: std({ color: 0xcdc9be, roughness: 0.9, emissive: EM, emissiveIntensity: LIFT * 0.8 }),
    pil: std({ map: fl, roughness: 0.82, emissive: EM, emissiveIntensity: LIFT }),
    brick: std({ map: brick, roughness: 0.92 }),
    iron: std({ color: 0x26312d, metalness: 0.5, roughness: 0.5, envMap: env, envMapIntensity: 0.3 }),
    rail: std({ map: railTex(), alphaTest: 0.5, side: THREE.DoubleSide, color: 0xffffff, roughness: 0.5, metalness: 0.4 }),
    tile: std({ map: tile.albedo, normalMap: tile.normal, color: 0xf6d2c0, roughness: 0.85 }),
    deck: std({ color: 0xd9d8d2, roughness: 0.95, emissive: EM, emissiveIntensity: LIFT * 0.5 }),
    court: std({ color: 0xd6d4cc, roughness: 0.95, emissive: EM, emissiveIntensity: LIFT * 0.4 }),
    copper: std({ map: copT.albedo, normalMap: copT.normal, color: 0x9cc0ad, metalness: 0.3, roughness: 0.6, envMap: env, envMapIntensity: 0.3 }),
    stucco: std({ map: stuc.albedo, normalMap: stuc.normal, color: 0xf2d27c, roughness: 0.9, emissive: 0x4a3c14, emissiveIntensity: LIFT * 0.7 }),
    skyglass: std({ color: NIGHT || DUSK ? 0x2e3538 : 0x5d6d72, metalness: 0.6, roughness: 0.2, envMap: env, envMapIntensity: NIGHT || DUSK ? 0.25 : 0.7, emissive: 0xffc070, emissiveIntensity: NIGHT ? 0.35 : DUSK ? 0.3 : 0 }),
    dark: std({ color: 0x1d1a17, roughness: 0.95 }),
    mech: std({ color: 0xb4b2ab, roughness: 0.7, metalness: 0.2 }),
  };
  for (const k of ['tile', 'copper']) for (const m of ['map', 'normalMap']) mats[k][m].repeat.set(k === 'tile' ? 1 / 3.2 : 1 / 2, k === 'tile' ? 1 / 3.2 : 1 / 2);
  for (const m of ['map', 'normalMap']) mats.stucco[m].repeat.set(1 / 3, 1 / 3);
  const carved = mats.stone.clone();
  const decal = (map, extra = {}) => std({ map, roughness: 0.85, transparent: false, emissive: EM, emissiveIntensity: LIFT, ...extra });
  mats.sur = decal(surroundTex(), { alphaTest: 0.5 });
  mats.swag = decal(swagTex());
  mats.cart = decal(cartoucheTex());
  const dentT = dentilTex(); mats.dent = decal(dentT);

  // glass kinds: day map + warm "lit" emissive map; each kind exists lit and unlit
  const glassCache = new Map();
  const EI = NIGHT ? 1.5 : DUSK ? 1.1 : 0.03;
  function glassKey(kind, lit) {
    const key = kind + (lit ? '_on' : '_off');
    if (!glassCache.has(key)) {
      let day, on;
      if (kind === 'sash') { day = sashTex(3, 6); on = sashTex(3, 6, { lit: true, seed: 8 }); }
      else if (kind === 'sash4') { day = sashTex(3, 4, { seed: 9 }); on = sashTex(3, 4, { lit: true, seed: 10 }); }
      else if (kind === 'small') { day = sashTex(2, 2, { seed: 14 }); on = sashTex(2, 2, { lit: true, seed: 15 }); }
      else if (kind === 'arch') { day = archWindowTex(); on = archWindowTex({ lit: true }); }
      else { day = doorTex(); on = doorTex({ lit: true }); }
      glassCache.set(key, std({ map: day, color: 0xffffff, metalness: 0.2, roughness: 0.2, envMap: env, envMapIntensity: kind === 'door' ? 0.12 : 0.55, emissive: lit ? 0xffffff : 0x000000, emissiveMap: on, emissiveIntensity: lit ? EI * (kind === 'door' ? 0.6 : 1) : 0 }));
    }
    mats[key] = glassCache.get(key); return key;
  }
  const glassK = (kind, p = 0.6) => glassKey(kind, R() < p);

  // ---------------------------------------------------------------- geometry helpers
  const mul = (A, Bm) => new THREE.Matrix4().multiplyMatrices(A, Bm);
  const I4 = new THREE.Matrix4();
  // box in an edge frame: s along the edge, y up, t outward
  const ebox = (key, Fm, s0, s1, y0, y1, t0, t1, o) => { if (s1 - s0 < 1e-3 || y1 - y0 < 1e-3 || t1 - t0 < 1e-3) return; B.add(key, new THREE.BoxGeometry(s1 - s0, y1 - y0, t1 - t0), mul(Fm, M((s0 + s1) / 2, (y0 + y1) / 2, (t0 + t1) / 2)), o); };
  const lbox = (key, u0, u1, y0, y1, v0, v1, o) => ebox(key, I4, Math.min(u0, u1), Math.max(u0, u1), y0, y1, Math.min(v0, v1), Math.max(v0, v1), o);
  // wall slab s0..s1 x y0..y1 with rectangular holes [sa, sb, ya, yb]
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
  const quad = (key, Fm, s0, s1, y0, y1, t) => B.add(key, new THREE.PlaneGeometry(s1 - s0, y1 - y0).translate((s0 + s1) / 2, (y0 + y1) / 2, t), Fm, { uv: false });
  const upPoly = (pts, ud, vd, sc = 1) => {
    const n = new THREE.Vector3().subVectors(pts[1], pts[0]).cross(new THREE.Vector3().subVectors(pts[2], pts[0]));
    return planarPoly(n.y >= 0 ? pts : [...pts].reverse(), ud, vd, sc);
  };
  const facePoly = (pts, outward, ud, vd, sc = 1) => {        // vertical / any polygon facing `outward`
    const n = new THREE.Vector3().subVectors(pts[1], pts[0]).cross(new THREE.Vector3().subVectors(pts[2], pts[0]));
    return planarPoly(n.dot(outward) >= 0 ? pts : [...pts].reverse(), ud, vd, sc);
  };
  // a window in an opening: glass recessed, stone surround (alpha decal), sill; optional cornice hood
  function windowUnit(Fm, s0, s1, y0, y1, kind, { hood = false, sur = true, sill = true, depth = 0.32, p = 0.6 } = {}) {
    quad(glassK(kind, p), Fm, s0, s1, y0, y1, -depth);
    if (sur) quad('sur', Fm, s0 - 0.24, s1 + 0.24, y0 - 0.05, y1 + 0.24, 0.03);
    if (sill) ebox('trim', Fm, s0 - 0.3, s1 + 0.3, y0 - 0.16, y0, -0.05, 0.2);
    if (hood) { ebox('trim', Fm, s0 - 0.36, s1 + 0.36, y1 + 0.24, y1 + 0.42, -0.05, 0.24); ebox('trim', Fm, s0 - 0.3, s1 + 0.3, y1 + 0.42, y1 + 0.5, -0.05, 0.16); }
  }
  // fluted pilaster with an Ionic-ish capital and a base, s = centre, standing on y0, capital top at y1
  const PILW = 0.78, PILD = 0.34;
  function pilaster(Fm, s, y0, y1, w = PILW, d = PILD) {
    ebox('trim', Fm, s - w / 2 - 0.08, s + w / 2 + 0.08, y0, y0 + 0.32, -0.05, d + 0.08);                     // base
    B.add('pil', new THREE.BoxGeometry(w, y1 - y0 - 0.95, d), mul(Fm, M(s, (y0 + 0.32 + y1 - 0.63) / 2, d / 2)), { uv: false });
    ebox('trim', Fm, s - w / 2 - 0.04, s + w / 2 + 0.04, y1 - 0.63, y1 - 0.5, -0.05, d + 0.04);                // astragal
    ebox('trim', Fm, s - w / 2 - 0.12, s + w / 2 + 0.12, y1 - 0.5, y1 - 0.14, -0.05, d + 0.1);                // echinus band
    volutes.push(mul(Fm, M(s - w / 2 - 0.02, y1 - 0.33, d + 0.06)), mul(Fm, M(s + w / 2 + 0.02, y1 - 0.33, d + 0.06)));
    ebox('trim', Fm, s - w / 2 - 0.2, s + w / 2 + 0.2, y1 - 0.14, y1, -0.05, d + 0.16);                       // abacus
  }
  const volutes = [], modTiles = [], vouss = [], keys = [], colMats = [], urnMats = [], dorm = [];

  // cornice profile (Doe-like, scaled), extruded along an edge
  const CP = [[0, 0], [0.07, 0], [0.07, 0.08], [0.17, 0.12], [0.17, 0.32], [0.25, 0.36], [0.25, 0.68], [0.95, 0.68], [0.95, 1.0], [1.0, 1.03], [1.0, 1.08], [1.05, 1.1], [1.12, 1.22], [1.16, 1.32], [1.16, 1.4], [-1.4, 1.4], [-1.4, 0]];
  const cshape = (() => { const s = new THREE.Shape(); s.moveTo(CP[0][0], CP[0][1]); for (const q of CP.slice(1)) s.lineTo(q[0], q[1]); s.closePath(); return s; })();
  const CGEO = new THREE.ExtrudeGeometry(cshape, { depth: 1, bevelEnabled: false });
  const CBASIS = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0));
  const dentils = [];
  function cornice(Fm, s0, s1, y, t, kx, ky, { mods = true, dent = true } = {}) {
    const L = s1 - s0;
    const g = CGEO.clone().applyMatrix4(new THREE.Matrix4().makeScale(kx, ky, L));
    B.add('trim', g, mul(Fm, mul(new THREE.Matrix4().makeTranslation(s1, y, t), CBASIS)), { uvScale: 1 / 1.5 });
    if (mods) { const n = Math.floor(L / 0.62); for (let i = 0; i < n; i++) modTiles.push(mul(Fm, M(s0 + (i + 0.5) * (L / n), y + 0.53 * ky, t + 0.6 * kx, 0, 1, ky / 0.68, kx / 0.7))); }
    if (dent) dentils.push({ Fm, s0, s1, y: y + 0.13 * ky, h: 0.17 * ky, t: t + 0.17 * kx + 0.012 });
  }

  // ---------------------------------------------------------------- edge frames
  const edges = P.map((a, i) => {
    const b = P[(i + 1) % P.length], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), d = [dx / L, dz / L], n = [-d[1], d[0]];
    const Fm = new THREE.Matrix4().makeBasis(new THREE.Vector3(d[0], 0, d[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(n[0], 0, n[1])).setPosition(a[0], 0, a[1]);
    return { a, b, L, d, n, Fm };
  });
  edges.forEach((e, i) => {
    const pv = edges[(i + P.length - 1) % P.length], nx = edges[(i + 1) % P.length];
    e.convexStart = (pv.d[0] * e.d[1] - pv.d[1] * e.d[0]) < 0;
    e.convexEnd = (e.d[0] * nx.d[1] - e.d[1] * nx.d[0]) < 0;
  });
  const gAt = (e, s, t = 1.0) => groundAt(e.a[0] + e.d[0] * s + e.n[0] * t, e.a[1] + e.d[1] * s + e.n[1] * t);

  // ================================================================ SIDE, REAR AND RETURN ELEVATIONS (every edge but the south front)
  // window columns per edge (s positions) and pilaster pairs; window bays ~4.3-4.5 m (dormers on the aerial)
  const evenCols = (L, n, m) => Array.from({ length: n }, (_, k) => n === 1 ? L / 2 : m + (L - 2 * m) * k / (n - 1));
  const PLAN = {
    1: { cols: [4.4, 8.8], pil: true },                       // SE block, east face (13.1 m)
    2: { cols: [2.2] },                                       // return north of the SE block
    3: { cols: evenCols(32.1, 7, 2.55) },                     // east wall
    4: { cols: [] },
    5: { cols: [5.0], pil: true },                            // NE block, east face (photo: pilaster pair, one window column, pilaster pair)
    6: { cols: Array.from({ length: 14 }, (_, k) => 62.0 - (2.3 + 4.33 * k) - 1.3 + 1.3), pil: true, door: 62.0 - 49.9 }, // north face (s from the NE corner)
    7: { cols: [5.5], pil: true },                            // NW block, west face
    8: { cols: [2.15] },
    9: { cols: evenCols(33.4, 7, 3.2) },                      // west wall
    10: { cols: [] },
    11: { cols: [5.4], pil: true },                           // SW block, west face (10.8 m)
  };
  const RW = { gnd: [F + 1.0, F + 3.9], f2: [CB + 0.55, CB + 3.45], f3: [CB + 4.6, CB + 7.0] };
  edges.forEach((e, i) => {
    const { Fm, L } = e;
    if (i === 0) return;
    ebox('dark', Fm, 0.8, L - 0.8, FOOT + 1, FR, -WT - 0.9, -WT - 0.4);                                     // interior backing behind the glass
    const pl = PLAN[i], wW = i === 2 || i === 8 ? 1.3 : 1.55;
    const low = [], up = [], wins = [];
    for (const c of pl.cols) {
      const isDoor = pl.door && Math.abs(c - pl.door) < 1.0;
      const g = gAt(e, c);
      if (isDoor) { low.push([c - 1.05, c + 1.05, F, F + 3.4]); e.door = c; }
      else if (g < RW.gnd[0] - 0.15) { const y0 = Math.max(RW.gnd[0], g + 0.5); low.push([c - wW / 2, c + wW / 2, y0, RW.gnd[1]]); wins.push([c, y0, RW.gnd[1], 'sash4', false]); }
      if (g < F - 1.5) { low.push([c - 0.6, c + 0.6, F - 1.3, F - 0.45]); wins.push([c, F - 1.3, F - 0.45, 'small', false, 1.2]); }
      up.push([c - wW / 2, c + wW / 2, RW.f2[0], RW.f2[1]], [c - wW / 2, c + wW / 2, RW.f3[0], RW.f3[1]]);
      wins.push([c, RW.f2[0], RW.f2[1], 'sash', true], [c, RW.f3[0], RW.f3[1], 'sash4', false]);
    }
    wallOpen('rust', Fm, 0, L, FOOT, CB, -WT, 0, low);
    wallOpen('wall', Fm, 0, L, CB, FR, -WT, 0, up);
    for (const [c, y0, y1, kind, hood, w] of wins) windowUnit(Fm, c - (w || wW) / 2, c + (w || wW) / 2, y0, y1, kind, { hood });
    // bands: water table at the floor, string course over the rusticated storey, architrave band at the capitals' height
    const sx0 = e.convexStart ? -0.12 : 0, sx1 = L + (e.convexEnd ? 0.12 : 0);
    ebox('trim', Fm, sx0, sx1, F - 0.25, F + 0.3, -0.05, 0.12);
    ebox('trim', Fm, sx0 - 0.1, sx1 + 0.1, CB - 0.45, CB, -0.05, 0.26);
    ebox('trim', Fm, sx0, sx1, CT, CT + 0.55, -0.05, 0.1);
    // pilaster pairs at the corners of the corner blocks and of the north front
    if (pl.pil) for (const s of [0.62, 1.52, L - 1.52, L - 0.62]) pilaster(Fm, s, CB, CT);
    // the north door: dark leaves under a transom, a cornice hood, and steps down to the walk if the ground is lower
    if (e.door !== undefined) {
      const c = e.door;
      quad(glassK('door', 0.9), Fm, c - 1.05, c + 1.05, F, F + 3.4, -0.45);
      ebox('trim', Fm, c - 1.45, c + 1.45, F + 3.4, F + 3.9, -0.05, 0.35);
      for (const sg of [-1, 1]) ebox('trim', Fm, c + sg * 1.25 - 0.2, c + sg * 1.25 + 0.2, F, F + 3.4, -0.05, 0.12);
      const g = gAt(e, c, 1.5), n = Math.max(0, Math.round((F - g) / 0.16));
      ebox('step', Fm, c - 1.8, c + 1.8, FOOT, F, 0, 1.4);
      for (let k = 0; k < n; k++) ebox('step', Fm, c - 1.8 - 0.2 * (k + 1), c + 1.8 + 0.2 * (k + 1), FOOT, F - (k + 1) * (F - g) / n, 1.4 + k * 0.34, 1.4 + (k + 1) * 0.34);
    }
  });
  // main cornice on every edge (front included), modillions, dentils
  edges.forEach((e, i) => {
    const s0 = e.convexStart ? -0.82 : 0.0, s1 = e.L + (e.convexEnd ? 0.82 : 0.0);
    if (i === 0) { cornice(e.Fm, s0, PEW, FR, 0.0, CKX, CKY); cornice(e.Fm, PEE, s1, FR, 0.0, CKX, CKY); }
    else cornice(e.Fm, s0, s1, FR, 0.0, CKX, CKY);
  });
  const frameOf = (a, d) => new THREE.Matrix4().makeBasis(new THREE.Vector3(d[0], 0, d[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-d[1], 0, d[0])).setPosition(a[0], 0, a[1]);
  const RETW = frameOf([PEW, FE], [0, 1]), RETE = frameOf([PEE, 0], [0, -1]);     // the pavilions' side faces (west, east)
  cornice(I4, PEW - 0.82, PEE + 0.82, FR, 0.0, CKX, CKY);
  cornice(RETW, 0, -FE + 0.82, FR, 0.0, CKX, CKY, { dent: true }); cornice(RETE, -0.82, -FE, FR, 0.0, CKX, CKY);

  // ================================================================ SOUTH FRONT
  const F0 = I4;
  const OW = 2.5, SPR = F + 3.35, AR_ = OW / 2;                               // arcade: opening, springing, radius
  const arcC = [PCW, ...Array.from({ length: 7 }, (_, k) => PIW + BAY * (k + 0.5)), PCE];
  const eW = [2.9, 6.7, FW - 6.7, FW - 2.9];                                  // end-block window columns
  {
    // rusticated arcade wall, one extrusion with nine arches and the end blocks' ground-floor windows
    const sh = new THREE.Shape(); sh.moveTo(PEW, F); sh.lineTo(PEE, F); sh.lineTo(PEE, CB); sh.lineTo(PEW, CB); sh.closePath();
    for (const c of arcC) { const h = new THREE.Path(); h.moveTo(c - AR_, F); h.lineTo(c - AR_, SPR); h.absarc(c, SPR, AR_, Math.PI, 0, true); h.lineTo(c + AR_, F); h.closePath(); sh.holes.push(h); }
    B.add('rust', new THREE.ExtrudeGeometry(sh, { depth: 1.2, bevelEnabled: false, curveSegments: 12 }).translate(0, 0, -1.2), null, { uvScale: 1 });
    ebox('rust', F0, PEW, PEE, FOOT, F, -1.2, 0);
    const FEm = M(0, 0, FE);
    for (const [s0, s1] of [[0, PEW], [PEE, FW]]) wallOpen('rust', FEm, s0, s1, FOOT, CB, -WT, 0, eW.filter((c) => c > s0 && c < s1).map((c) => [c - 0.78, c + 0.78, F + 1.0, F + 3.7]));
    for (const [u0, sg] of [[PEW, 1], [PEE, -1]]) { lbox('rust', u0, u0 + sg * 0.7, FOOT, CB, FE, -0.3); lbox('wall', u0, u0 + sg * 0.7, CB, FR, FE, -0.69); }
    // doors with fanlights 1 m inside the arch, dark vestibule ceiling, thresholds
    const doorShape = new THREE.Shape(); doorShape.moveTo(-AR_, 0); doorShape.lineTo(AR_, 0); doorShape.lineTo(AR_, SPR - F); doorShape.absarc(0, SPR - F, AR_, 0, Math.PI, false); doorShape.lineTo(-AR_, 0);
    const doorGeo = new THREE.ShapeGeometry(doorShape, 12); { const p = doorGeo.attributes.position, uv = doorGeo.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + AR_) / OW, p.getY(i) / (SPR - F + AR_)); }
    for (const c of arcC) {
      B.add(glassK('door', 0.85), doorGeo, M(c, F, -1.1), { uv: false });
      ebox('step', F0, c - AR_, c + AR_, F - 0.05, F + 0.04, -1.2, 0);
      const NV = 9, big = c === PCW || c === PCE;
      for (let j = 0; j < NV; j++) {
        const a = Math.PI * (j + 0.5) / NV; if (j === (NV - 1) / 2) continue;
        const mid = AR_ + 0.45;
        vouss.push(M(c + Math.cos(a) * mid, SPR + Math.sin(a) * mid, 0.03, 0, 1, 1, 1, 0, a - Math.PI / 2));
      }
      keys.push(M(c, SPR + AR_ + 0.42, 0.06, 0, big ? 1.25 : 1, big ? 1.2 : 1, big ? 1.8 : 1));
    }
    for (const c of eW) windowUnit(FEm, c - 0.78, c + 0.78, F + 1.0, F + 3.7, 'sash4', { sur: false, depth: 0.35 });
    for (const [Fm, s0, s1] of [[F0, PEW - 0.12, PEE + 0.12], [FEm, -0.12, PEW], [FEm, PEE, FW + 0.12], [RETW, 0, -FE], [RETE, 0, -FE]]) {
      ebox('trim', Fm, s0, s1, F - 0.25, F + 0.3, -0.05, 0.12);                                   // water table
      ebox('trim', Fm, s0, s1, CB - 0.5, CB - 0.12, -0.05, 0.3);                                  // string course
      ebox('trim', Fm, s0 - 0.04, s1 + 0.04, CB - 0.12, CB, -0.05, 0.38);
    }
  }
  // stylobate / string course over the arcade, the loggia floor
  ebox('stone', F0, PQW, PQE, CB - 0.5, CB - 0.02, CD - 0.2, -1.1);
  // ---- end blocks (plain ashlar, two window columns, three storeys)
  const FEm = M(0, 0, FE);
  for (const [s0, s1, cs] of [[0, PEW, eW.slice(0, 2)], [PEE, FW, eW.slice(2)]]) {
    const holes = cs.flatMap((c) => [[c - 0.78, c + 0.78, RW.f2[0], RW.f2[1]], [c - 0.78, c + 0.78, RW.f3[0], RW.f3[1]]]);
    wallOpen('wall', FEm, s0, s1, CB, FR, -WT, 0, holes);
    for (const c of cs) { windowUnit(FEm, c - 0.78, c + 0.78, RW.f2[0], RW.f2[1], 'sash', { hood: true }); windowUnit(FEm, c - 0.78, c + 0.78, RW.f3[0], RW.f3[1], 'sash4'); }
    ebox('trim', FEm, s0 - (s0 === 0 ? 0.04 : 0), s1 + (s1 === FW ? 0.04 : 0), CT, CT + 0.55, -0.05, 0.1);
    lbox('dark', s0 + 0.6, s1 - 0.6, FOOT + 1, FR, FE - WT - 0.9, FE - WT - 0.4);
  }
  // ---- pavilions: tall arched window over a balcony, paired fluted pilasters, swag panel, raised attic block
  const AWR = 1.5, AWS = CB + 5.45;                                                   // arched window: radius, springing
  const pavWall = (() => {
    const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(PQW - PEW, 0); sh.lineTo(PQW - PEW, FR - CB); sh.lineTo(0, FR - CB); sh.closePath();
    const c = PCW - PEW, h = new THREE.Path();
    h.moveTo(c - AWR, 0.12); h.lineTo(c - AWR, AWS - CB); h.absarc(c, AWS - CB, AWR, Math.PI, 0, true); h.lineTo(c + AWR, 0.12); h.closePath(); sh.holes.push(h);
    return new THREE.ExtrudeGeometry(sh, { depth: WT, bevelEnabled: false, curveSegments: 14 }).translate(0, 0, -WT);
  })();
  const archGlass = (() => {
    const sh = new THREE.Shape(); sh.moveTo(-AWR, 0.12); sh.lineTo(AWR, 0.12); sh.lineTo(AWR, AWS - CB); sh.absarc(0, AWS - CB, AWR, 0, Math.PI, false); sh.lineTo(-AWR, 0.12);
    const g = new THREE.ShapeGeometry(sh, 14), p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + AWR) / (2 * AWR), 1 - (p.getY(i) - 0.12) / (AWS - CB + AWR - 0.12));
    return g;
  })();
  { const uv = archGlass.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i)); }
  const archBand = (rin, rout, hj) => {
    const s = new THREE.Shape(); s.moveTo(rin, -hj); s.lineTo(rout, -hj); s.lineTo(rout, 0); s.absarc(0, 0, rout, 0, Math.PI, false);
    s.lineTo(-rin, -hj); s.lineTo(-rin, 0); s.absarc(0, 0, rin, Math.PI, 0, true); s.closePath();
    return new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: false, curveSegments: 14 });
  };
  const railQuads = [];
  for (const [pi, c] of [PCW, PCE].entries()) {
    const x0 = c - 4.2;                                                                // = PEW / PCE - 4.2
    // wall with the arched window (the window is centred on c: the extrusion's hole sits at (PQW-PEW)/2 - 0.4 = 4.2 - ... )
    B.add('wall', pavWall, M(x0 + (pi === 0 ? 0 : 0), CB, 0));
    B.add(glassK('arch', 0.7), archGlass, M(c, CB, -0.45), { uv: false });
    B.add('trim', archBand(AWR, AWR + 0.32, AWS - CB - 0.2), M(c, AWS, 0.0));
    ebox('trim', F0, c - AWR - 0.32, c - AWR, CB + 0.2, AWS, 0, 0.16); ebox('trim', F0, c + AWR, c + AWR + 0.32, CB + 0.2, AWS, 0, 0.16);
    keys.push(M(c, AWS + AWR + 0.2, 0.12, 0, 0.9, 0.9, 1.4));
    ebox('trim', F0, c - AWR, c + AWR, CB + 2.7, CB + 2.95, -0.45, 0.05);               // transom with a small cornice over the balcony door
    ebox('trim', F0, c - AWR - 0.1, c + AWR + 0.1, CB + 2.95, CB + 3.12, -0.45, 0.12);
    // paired fluted pilasters
    for (const off of [-3.8, -2.8, 2.8, 3.8]) pilaster(F0, c + off, CB, CT);
    // swag panel between the inner pilasters of each pair, under the architrave
    quad('swag', F0, c - 2.3, c + 2.3, CT + 0.03, CT + 0.55, 0.12);
    quad('swag', F0, c - 1.9, c + 1.9, AWS + AWR + 0.55, CT - 0.15, 0.02);
    // balcony: slab on two big consoles, iron railing
    const BW = 3.3;                                                                     // the balcony spans the pavilion between the outer pilasters
    ebox('trim', F0, c - BW, c + BW, CB - 0.12, CB + 0.14, 0.3, 1.35);
    ebox('trim', F0, c - BW - 0.07, c + BW + 0.07, CB + 0.14, CB + 0.22, 1.2, 1.42);
    for (const sg of [-1, 1]) {
      ebox('stone', F0, c + sg * 2.5 - 0.26, c + sg * 2.5 + 0.26, CB - 1.25, CB - 0.12, 0, 1.15);
      ebox('stone', F0, c + sg * 2.5 - 0.22, c + sg * 2.5 + 0.22, CB - 2.2, CB - 1.25, 0, 0.6);
    }
    railQuads.push([F0, c - BW + 0.05, c + BW - 0.05, CB + 0.22, 1.0, 1.32, 'x'], [F0, 0.4, 1.32, CB + 0.22, 1.0, c - BW + 0.05, 'z'], [F0, 0.4, 1.32, CB + 0.22, 1.0, c + BW - 0.05, 'z']);
    // attic block over the pavilion: one window, cornice cap
    const a0 = pi === 0 ? PEW : PQE, a1 = pi === 0 ? PQW : PEE;
    wallOpen('wall', F0, a0, a1, MC - 0.3, PA, -0.85, -0.45, [[c - 0.7, c + 0.7, MC + 0.55, MC + 1.6]]);
    lbox('wall', a0, a1, MC - 0.3, PA, FE - RUNR - 0.15, -0.85);
    windowUnit(F0, c - 0.7, c + 0.7, MC + 0.55, MC + 1.6, 'small', { sur: false, depth: 0.7, sill: true });
    ebox('trim', F0, a0 - 0.06, a1 + 0.06, MC - 0.05, MC + 0.25, -0.95, -0.35);
    lbox('trim', a0 - 0.22, a1 + 0.22, PA, PA + 0.18, FE - RUNR - 0.35, -0.25);
    lbox('trim', a0 - 0.3, a1 + 0.3, PA + 0.18, PA + 0.3, FE - RUNR - 0.43, -0.17);
  }
  // ---- colonnade: recessed wall with two rows of windows per bay, carved panels, loggia ceiling, returns
  {
    const holes = [];
    for (let k = 0; k < 7; k++) { const c = PIW + BAY * (k + 0.5); holes.push([c - 0.88, c + 0.88, CB + 0.05, CB + 3.15], [c - 0.82, c + 0.82, CB + 4.7, CB + 6.85]); }
    const Fr = M(0, 0, CD);
    wallOpen('wall', Fr, PQW, PQE, CB, CT, -WT, 0, holes);
    for (const h of holes) {
      const lowRow = h[2] < CB + 1;
      windowUnit(Fr, h[0], h[1], h[2], h[3], lowRow ? 'sash' : 'sash4', { hood: false, sill: !lowRow, sur: true });
      if (!lowRow) {                                                                   // carved panel and consoles under the upper windows
        quad('cart', Fr, h[0] - 0.05, h[1] + 0.05, h[2] - 1.2, h[2] - 0.32, 0.06);
        ebox('trim', Fr, h[0] - 0.3, h[1] + 0.3, h[2] - 0.32, h[2] - 0.16, -0.05, 0.3);
        for (const sg of [h[0] - 0.12, h[1] + 0.12]) ebox('trim', Fr, sg - 0.12, sg + 0.12, h[2] - 1.25, h[2] - 0.32, -0.05, 0.22);
      }
    }
    lbox('dark', PQW + 0.4, PQE - 0.4, CB, CT, CD - WT - 0.9, CD - WT - 0.4);
    lbox('stone', PQW, PQE, CT - 0.2, CT, CD, -0.3);                                    // loggia ceiling
    lbox('wall', PQW - WT, PQW, CB, FR, CD, -WT + 0.0);
    lbox('wall', PQE, PQE + WT, CB, FR, CD, -WT + 0.0);
  }
  // entablature over the whole front (architrave band + frieze); the cornice was laid with the other edges
  lbox('wall', PQW, PQE, CT, FR, CD, -WT);
  lbox('wall', PQW, PQE, CT, FR, -WT, -0.02);
  ebox('trim', F0, PEW - 0.02, PEE + 0.02, CT, CT + 0.55, -0.1, 0.08);
  ebox('trim', F0, PEW - 0.02, PEE + 0.02, CT + 0.55, CT + 0.62, -0.1, 0.12);
  // columns on pedestals, iron railing between the pedestals
  for (const x of COLS) {
    colMats.push(M(x, PT, -0.75));
    ebox('stone', F0, x - 0.72, x + 0.72, CB, PT - 0.12, -1.47, -0.03);
    ebox('trim', F0, x - 0.78, x + 0.78, PT - 0.12, PT, -1.53, 0.03);
  }
  {
    const xs = [PQW, ...COLS.flatMap((x) => [x - 0.72, x + 0.72]), PQE];
    for (let k = 0; k < xs.length; k += 2) railQuads.push([F0, xs[k], xs[k + 1], CB, 1.0, -0.6, 'x']);
  }
  // ---- colonnade attic: low wall with a small window over every bay, coping; dies and urns over the columns
  {
    const holes = [];
    for (let k = 0; k < 7; k++) { const c = PIW + BAY * (k + 0.5); holes.push([c - 0.55, c + 0.55, MC + 0.28, MC + 0.95]); }
    wallOpen('wall', F0, PQW, PQE, MC - 0.3, AT, -1.1, -0.6, holes);
    for (const h of holes) quad(glassK('small', 0.5), F0, h[0], h[1], h[2], h[3], -0.85);
    lbox('dark', PQW, PQE, MC - 0.3, AT, -1.6, -1.4);
    lbox('trim', PQW, PQE, AT, AT + 0.18, -1.2, -0.48);
    for (const x of COLS) {
      ebox('trim', F0, x - 0.45, x + 0.45, MC, MC + 0.7, -1.0, -0.1);
      ebox('trim', F0, x - 0.52, x + 0.52, MC + 0.7, MC + 0.8, -1.06, -0.04);
      urnMats.push(M(x, MC + 0.8, -0.55));
    }
    lbox('deck', PQW, PQE, SD - 0.3, SD, -13.0, -1.1);
    for (const u of [PQW, PQE]) lbox('wall', u - 0.15, u + 0.15, SD - 0.4, YD, -13.0, FE - RUNR);
  }

  // ================================================================ LANDING AND STEPS (south front)
  // brick landing in front of the arcade (stone bands at the pavilions), then 14 granite steps (OSM step_count) down to the plaza,
  // granite cheek blocks at both ends. Where the plaza rises (east) the lowest treads run into the ground.
  const LU0 = 5.0, LU1 = 51.6, LAND = 4.4, NST = 14, RISE = 0.136, TREAD = 0.443;
  ebox('stone', F0, LU0 - 1.2, LU1 + 1.2, FOOT, F - 0.06, FE, LAND);
  for (const [a, b] of [[LU0, PEW], [PEE, LU1]]) lbox('brick', a, b, F - 0.06, F, FE, 0);
  for (const [a, b] of [[LU0, PIW - 1.4], [PIW + 0.2, PIE - 0.2], [PIE + 1.4, LU1]]) lbox('brick', a, b, F - 0.06, F, 0, LAND - 0.3);
  for (const [a, b] of [[PIW - 1.4, PIW + 0.2], [PIE - 0.2, PIE + 1.4]]) lbox('step', a, b, F - 0.06, F - 0.005, 0, LAND - 0.3);
  lbox('step', LU0, LU1, F - 0.06, F - 0.005, LAND - 0.3, LAND);
  for (let i = 0; i < NST; i++) {
    const y = F - (i + 1) * RISE, t0 = LAND + i * TREAD;
    lbox('step', LU0, LU1, FOOT, y, t0, t0 + TREAD + 0.02);
    lbox('trim', LU0, LU1, y - 0.03, y + 0.005, t0 + TREAD - 0.03, t0 + TREAD + 0.03);
  }
  const FLIGHT = LAND + NST * TREAD;
  {
    const sh = new THREE.Shape(); sh.moveTo(FE, FOOT); sh.lineTo(FE, F + 0.45); sh.lineTo(LAND, F + 0.45); sh.lineTo(FLIGHT, F - NST * RISE + 0.35); sh.lineTo(FLIGHT, FOOT); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: 1.2, bevelEnabled: false });
    const basis = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0));
    for (const u1 of [LU0, LU1 + 1.2]) B.add('stone', g, mul(new THREE.Matrix4().makeTranslation(u1, 0, 0), basis), { uvScale: 1 });
  }

  // ================================================================ ROOF: tile hip ring (outside), flat decks (inside), dormers, court
  const OUT = offsetPoly(P, 0.3), IN = offsetPoly(P, -RUNR);
  const V = (u, y, v) => new THREE.Vector3(u, y, v);
  const ex = new THREE.Vector3(1, 0, 0), ez = new THREE.Vector3(0, 0, 1);
  function clipU(poly, umin, umax) {                    // Sutherland-Hodgman against umin <= u <= umax
    let out = poly;
    for (const [lim, sg] of [[umin, 1], [umax, -1]]) {
      const inp = out; out = [];
      for (let i = 0; i < inp.length; i++) {
        const a = inp[i], b = inp[(i + 1) % inp.length], ina = sg * (a.x - lim) >= 0, inb = sg * (b.x - lim) >= 0;
        if (ina) out.push(a);
        if (ina !== inb) out.push(a.clone().lerp(b, (lim - a.x) / (b.x - a.x)));
      }
    }
    return out;
  }
  for (let i = 0; i < P.length; i++) {
    const j = (i + 1) % P.length, e = edges[i];
    const q = [V(OUT[i][0], YE, OUT[i][1]), V(OUT[j][0], YE, OUT[j][1]), V(IN[j][0], YD, IN[j][1]), V(IN[i][0], YD, IN[i][1])];
    const ud = new THREE.Vector3(e.d[0], 0, e.d[1]), vd = new THREE.Vector3(-e.n[0], 0, -e.n[1]);
    const parts = i === 0 ? [clipU(q, -5, PEW), clipU(q, PEE, 70)] : [q];
    for (const pp of parts) {
      const pts = pp.filter((p, k) => p.distanceTo(pp[(k + 1) % pp.length]) > 1e-4);
      if (pts.length >= 3) B.add('tile', upPoly(pts, ud, vd, 1), null, { uv: false });
    }
    // copper gutter along the eave
    const a = OUT[i], b = OUT[j];
    const segs = i === 0 ? [[a[0], PEW], [PEE, b[0]]] : [[a[0], b[0]]];
    for (const [s0, s1] of segs) {
      if (e.d[1] === 0) lbox('copper', s0, s1, YE - 0.02, YE + 0.2, a[1] - 0.12, a[1] + 0.12, { uvScale: 0.5 });
      else lbox('copper', a[0] - 0.12, a[0] + 0.12, YE - 0.02, YE + 0.2, a[1], b[1], { uvScale: 0.5 });
    }
  }
  // the tile ends against the pavilion attics: stone gable triangles under the cut slope
  for (const [u, sg] of [[PEW, 1], [PEE, -1]]) {
    const pts = [V(u, YE, FE + 0.3), V(u, YD, FE - RUNR), V(u, YE, FE - RUNR)];
    B.add('wall', facePoly(pts, new THREE.Vector3(sg, 0, 0), ez, new THREE.Vector3(0, 1, 0), 0.25), null, { uv: false });
  }
  // flat decks inside the ring (orthogonal pieces round the court and the lower deck behind the colonnade attic)
  // IN (inward offset by RUNR): (4.9,-4.9) (59.2,-4.9) (59.2,-9.2) (54.8,-9.2) (54.8,-51.1) (57.1,-51.1) (57.1,-51.3) (3.6,-51.3) (3.6,-50.1) (7.9,-50.1) (7.9,-6.9) (4.9,-6.9)
  const [Iu0, Iu1, Iv0] = [IN[9][0], IN[3][0], IN[0][1]];
  for (const [u0, u1, v0, v1] of [[Iu0, Iu1, IN[7][1], COURT[2]], [IN[4][0], IN[5][0], IN[6][1], IN[5][1]], [IN[7][0], Iu0, IN[7][1], IN[8][1]], [Iu0, COURT[0], COURT[2], Iv0], [COURT[0], PQW, COURT[3], Iv0],
    [IN[11][0], Iu0, IN[11][1], Iv0], [COURT[1], Iu1, COURT[2], Iv0], [PQE, COURT[1], COURT[3], Iv0], [Iu1, IN[1][0], IN[2][1], Iv0]]) lbox('deck', u0, u1, YD - 0.3, YD, v0, v1);
  // rooftop: two skylights and a fan unit on the east wing (aerial)
  lbox('mech', 48.5, 53.0, YD, YD + 0.5, -41.0, -37.4); lbox('skyglass', 48.7, 52.8, YD + 0.5, YD + 0.62, -40.8, -37.6);
  lbox('mech', 41.8, 46.0, YD, YD + 0.4, -48.2, -45.4); lbox('skyglass', 42.0, 45.8, YD + 0.4, YD + 0.5, -48.0, -45.6);
  lbox('mech', 50.0, 53.0, YD, YD + 1.1, -27.8, -23.6);
  // dormers in the tile slopes over the window bays of the side and rear wings and of the corner blocks
  const kS = 2.5 / (RUNR + 0.3);
  for (const [i, pl] of Object.entries(PLAN)) {
    const e = edges[i]; if (!pl.cols.length || i === '2' || i === '8') continue;
    for (const c of pl.cols) { const tf = -1.25, ys = YE + (0.3 - tf) * kS; dorm.push(mul(e.Fm, M(c, ys - 0.15, tf))); }
  }
  {
    const g = [];
    g.push(clean(new THREE.BoxGeometry(1.5, 1.35, 2.6).translate(0, 0.675, -1.3)));
    const r = [V(-0.92, 1.35, 0.14), V(0.92, 1.35, 0.14), V(0, 1.9, -0.45), V(0, 1.9, -2.6), V(-0.92, 1.35, -2.6), V(0.92, 1.35, -2.6)];
    const tg = [upPoly([r[0], r[1], r[2]], ex, ez), upPoly([r[0], r[2], r[3], r[4]], ex, ez), upPoly([r[1], r[5], r[3], r[2]], ex, ez)].map(clean);
    const glass = clean(new THREE.PlaneGeometry(0.95, 0.85).translate(0, 0.72, 0.01));
    const frame = clean(new THREE.BoxGeometry(1.62, 0.12, 0.2).translate(0, 1.36, 0.02));
    for (const m of dorm) {
      B.add('wall', g[0], m); for (const t of tg) B.add('tile', t, m, { uv: false });
      B.add(glassK('small', 0.45), glass, m, { uv: false }); B.add('trim', frame, m);
    }
  }
  // court: yellow stucco walls with two rows of windows, the auditorium roof (with corner skylights), two stair towers with tile hips
  {
    const [u0, u1, v0, v1] = COURT;
    const walls = [   // [frame origin, dir, length, top]; t outward = into the court
      [[u0, v0], [1, 0], u1 - u0, YD + 0.45], [[u1, v1], [-1, 0], u1 - u0, SD + 0.4], [[u0, v1], [0, -1], v1 - v0, YD + 0.45], [[u1, v0], [0, 1], v1 - v0, YD + 0.45]];
    for (const [o, d, L, top] of walls) {
      const n = [-d[1], d[0]];   // points into the court for these directions
      const Fm = new THREE.Matrix4().makeBasis(new THREE.Vector3(d[0], 0, d[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(n[0], 0, n[1])).setPosition(o[0], 0, o[1]);
      const nw = Math.max(1, Math.round((L - 3) / 3.6)), cs = evenCols(L, nw, 2.4), holes = [];
      for (const c of cs) for (const [y0, y1] of [[CR + 1.2, CR + 3.3], [CR + 5.0, CR + 7.0]]) if (y1 < top - 0.8) holes.push([c - 0.6, c + 0.6, y0, y1]);
      wallOpen('stucco', Fm, 0, L, CR - 0.3, top, -0.5, 0, holes);
      for (const h of holes) { quad(glassK('sash4', 0.55), Fm, h[0], h[1], h[2], h[3], -0.25); ebox('trim', Fm, h[0] - 0.08, h[1] + 0.08, h[2] - 0.1, h[2], -0.05, 0.1); }
      ebox('dark', Fm, 0.5, L - 0.5, CR, top - 0.5, -1.4, -1.0);
      ebox('deck', Fm, -0.1, L + 0.1, top, top + 0.1, -0.6, 0.08);
    }
    lbox('court', u0, u1, CR - 0.4, CR, v0, v1);
    for (const [a, b, c] of [[[u0, v1], [u0 + 5, v1], [u0, v1 - 5]], [[u1, v1], [u1, v1 - 5], [u1 - 5, v1]]]) {
      B.add('skyglass', upPoly([V(a[0], CR + 0.08, a[1]), V(b[0], CR + 0.08, b[1]), V(c[0], CR + 0.08, c[1])], ex, ez), null, { uv: false });
    }
    for (const [a0, a1] of [[u0, u0 + 4.0], [u1 - 4.0, u1]]) {
      const b0 = v0, b1 = v0 + 7.0, top = YD + 1.1, rp = top + 1.4;
      lbox('stucco', a0, a1, CR, top, b0, b1);
      const cxn = (a0 + a1) / 2, o = 0.3;
      const c = [V(a0 - o, top, b0 - o), V(a1 + o, top, b0 - o), V(a1 + o, top, b1 + o), V(a0 - o, top, b1 + o)], r0 = V(cxn, rp, b0 + 2.0), r1 = V(cxn, rp, b1 - 2.0);
      B.add('tile', upPoly([c[0], c[1], r0], ex, ez), null, { uv: false }); B.add('tile', upPoly([c[1], c[2], r1, r0], ex, ez), null, { uv: false });
      B.add('tile', upPoly([c[2], c[3], r1], ex, ez), null, { uv: false }); B.add('tile', upPoly([c[3], c[0], r0, r1], ex, ez), null, { uv: false });
    }
  }

  // ================================================================ assemble
  let tris = B.build(mats, bldg);
  // dentil band (decal strips) under every cornice
  {
    const dl = [];
    for (const d of dentils) { const L = d.s1 - d.s0, g = new THREE.PlaneGeometry(L, d.h * 1.6); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * L / 0.5); g.translate((d.s0 + d.s1) / 2, d.y + d.h * 0.8, d.t); g.applyMatrix4(d.Fm); dl.push(clean(g)); }
    const g = mergeGeometries(dl, false), m = new THREE.Mesh(g, mats.dent); m.name = 'wheeler_dentils'; m.castShadow = false; m.userData.noShadow = true; bldg.add(m); tris += g.attributes.position.count / 3;
  }
  // railings: alpha quads
  {
    const rl = [];
    for (const [Fm, a, b, y, h, t, ax] of railQuads) {
      const L = b - a, g = new THREE.PlaneGeometry(L, h); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * L / 2);
      if (ax === 'x') g.translate((a + b) / 2, y + h / 2, t); else g.rotateY(Math.PI / 2).translate(t, y + h / 2, (a + b) / 2);
      g.applyMatrix4(Fm); rl.push(clean(g));
      // top rail as a solid bar
      const bar = new THREE.BoxGeometry(ax === 'x' ? L : 0.07, 0.07, ax === 'x' ? 0.07 : L);
      bar.translate(ax === 'x' ? (a + b) / 2 : t, y + h, ax === 'x' ? t : (a + b) / 2); B.add('iron', bar);
    }
    const g = mergeGeometries(rl, false), m = new THREE.Mesh(g, mats.rail); m.name = 'wheeler_rail'; bldg.add(m); tris += g.attributes.position.count / 3;
  }
  { const B2 = B.parts.get('iron'); if (B2) { const g = mergeGeometries(B2, false); const m = new THREE.Mesh(g, mats.iron); m.name = 'wheeler_iron'; bldg.add(m); tris += g.attributes.position.count / 3; } }
  const inst = (geo, mat, list, name) => { if (!list.length) return null; const im = instanced(geo, mat, list, name); bldg.add(im); tris += (geo.index ? geo.index.count : geo.attributes.position.count) / 3 * list.length; return im; };
  inst(ionicColumn(CT - PT, 1.0), carved, colMats, 'wheeler_columns');
  inst(urnGeo().scale(1.1, 1.05, 1.1), carved, urnMats, 'wheeler_urns');
  inst(new THREE.BoxGeometry(0.5, 0.95, 0.12), carved, vouss, 'wheeler_voussoirs');
  inst(keystoneGeo(), carved, keys, 'wheeler_keystones');
  inst(new THREE.CylinderGeometry(0.17, 0.17, 0.3, 10).rotateX(Math.PI / 2), mats.trim, volutes, 'wheeler_volutes');
  inst(new THREE.BoxGeometry(0.2, 0.3, 0.62), mats.trim, modTiles, 'wheeler_modillions');
  // a pair of cast-iron lamp posts at the foot of the steps (photos)
  {
    const lp = lampPost(4.0), lampMats = [];
    for (const u of [LU0 + 1.5, LU1 - 1.5]) lampMats.push(M(u, Math.min(groundAt(u, FLIGHT + 0.9), F - NST * RISE + 0.3), FLIGHT + 0.9));
    inst(lp.post, mats.iron, lampMats, 'wheeler_lamp_posts');
    const mg = std({ color: 0xf2e6c0, emissive: 0xffcf7a, emissiveIntensity: NIGHT ? 3.2 : DUSK ? 1.6 : 0.12, roughness: 0.3 });
    const lg = inst(lp.glass, mg, lampMats, 'wheeler_lamp_glass'); if (lg) lg.castShadow = false;
    if (NIGHT || DUSK) for (const m of lampMats) { const pl = new THREE.PointLight(0xffc477, NIGHT ? 12 : 6, 14, 1.6); pl.position.set(m.elements[12], m.elements[13] + 4.2, m.elements[14]); bldg.add(pl); }
  }
  if (NIGHT || DUSK) {                                                                // two flood lights wash the colonnade
    const k = NIGHT ? 1 : 0.5;
    for (const c of [CX - 8, CX + 8]) {
      const sp = new THREE.SpotLight(0xffdcaa, 160 * k, 40, 0.85, 0.9, 1.4);
      sp.position.set(c, F + 0.3, 7.5); sp.target.position.set(c, CT - 1, -2); bldg.add(sp, sp.target);
    }
  }
  root.userData.triangles = Math.round(tris);
  window.__wheelerTris = Math.round(tris);
  console.log('[wheeler] triangles ~', Math.round(tris));
  zbias(root, { doe_sur: 2, doe_swag: 2, doe_cart: 2, wheeler_dentils: 1, wheeler_voussoirs: 1, doe_brick: 1, doe_step: 1 });
  return root;

  // ---- local geometry factories (hoisted) ------------------------------------------------------------------------
  function ionicColumn(H, D) {                                                  // fluted Ionic column, origin at the bottom centre
    const parts = [], Rr = D / 2, baseH = 0.42, capH = 0.62, shaftH = H - baseH - capH;
    parts.push(lathe([[0, 0], [Rr * 1.32, 0], [Rr * 1.32, 0.1], [Rr * 1.22, 0.16], [Rr * 1.1, 0.24], [Rr * 1.15, 0.3], [Rr * 1.08, 0.36], [Rr, baseH], [0, baseH]], 20));
    const F_ = 20, S = 2, N = F_ * S, rings = 4, Rt = Rr * 0.86, fd = Rr * 0.08, pos = [], uvs = [], idx = [];
    for (let j = 0; j <= rings; j++) {
      const t = j / rings, y = baseH + t * shaftH, rr = t < 0.33 ? Rr : Rr - (Rr - Rt) * Math.pow((t - 0.33) / 0.67, 1.2), ef = j === 0 || j === rings ? 0.3 : 1;
      for (let i = 0; i <= N; i++) { const phi = (i / N) * Math.PI * 2, r = rr - fd * (i % S === 1 ? 1 : 0) * ef; pos.push(Math.sin(phi) * r, y, Math.cos(phi) * r); uvs.push(i / N * 3, t * 6); }
    }
    for (let j = 0; j < rings; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + N + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    const shaft = new THREE.BufferGeometry(); shaft.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); shaft.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); shaft.setIndex(idx); shaft.computeVertexNormals(); parts.push(shaft);
    const y = baseH + shaftH;
    parts.push(lathe([[Rt, y], [Rt * 1.06, y + 0.06], [Rt * 1.2, y + 0.2], [Rt * 1.12, y + 0.3], [0, y + 0.3]], 16));                 // echinus
    parts.push(new THREE.BoxGeometry(D * 1.25, 0.2, D * 0.95).translate(0, y + 0.36, 0));                                          // bolster
    parts.push(new THREE.BoxGeometry(D * 1.55, 0.12, D * 1.3).translate(0, y + capH - 0.06, 0));                                   // abacus
    for (const sx of [-1, 1]) parts.push(new THREE.CylinderGeometry(0.2, 0.2, D * 0.98, 12).rotateX(Math.PI / 2).translate(sx * D * 0.62, y + 0.3, 0));   // volutes
    return mergeGeometries(parts.map(clean), false);
  }
  function urnGeo() {                                                           // the carved urns over the columns (simplified), ~1.6 m
    return lathe([[0, 0], [0.4, 0], [0.4, 0.1], [0.3, 0.16], [0.18, 0.3], [0.2, 0.4], [0.42, 0.62], [0.52, 0.9], [0.54, 1.1], [0.46, 1.3], [0.3, 1.4], [0.42, 1.46], [0.42, 1.54], [0.26, 1.62], [0.16, 1.8], [0.1, 2.0], [0, 2.1]], 12);
  }
  function keystoneGeo() {                                                      // keystone: tapered block with a scroll face
    const s = new THREE.Shape(); s.moveTo(-0.26, -0.5); s.lineTo(0.26, -0.5); s.lineTo(0.36, 0.5); s.lineTo(-0.36, 0.5); s.closePath();
    return clean(new THREE.ExtrudeGeometry(s, { depth: 0.22, bevelEnabled: false }).translate(0, 0, -0.08));
  }
}
