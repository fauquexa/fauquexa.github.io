// Campbell Hall (UC Berkeley Astronomy and Physics, STUDIOS Architecture, opened 2015) - hand-built landmark. See opus/NOTES.md.
// Masses, from the aerial photo, the contractor's photos and the 2008 UCOP design slides (refs in opus/refs/, INDEX.md):
// * a six-storey bar along the north edge (28.8 x 10 m) under a red clay-tile GABLE roof, ridge east-west, gable ends on the west
//   (at the north-west corner) and east faces; its ground floor is a colonnade (the "breezeway") with the main entrance and the
//   name "CAMPBELL HALL" over it;
// * south of it a five-storey flat-roofed block; on its roof a louvered mechanical enclosure along the east, a sixth-floor room
//   block in the middle, and the observation deck along the south with the rooftop observatory (one white dome, the 17-inch
//   PlaneWave CDK17 on its white fork mount) at the south-west;
// * on the west a glass stair tower against the gable end, then the cantilevered glass-and-louver wing over a recessed ground floor.
// Local frame: origin at the north-west OSM node, x = u along the north wall (east-north-east), z = v (south-south-east), y absolute.
import * as THREE from 'three';
import { Batcher, M, planarPoly } from '../doe/lib.js';
import { envGradient, envNight, rng } from '../doe/tex.js?v=2';
import { panelTex, winTex, curtainTex, finsTex, mechTex, frameTex, signTex, doorTex, domeTex, paverTex } from './tex.js?v=5';
import { splitTrees } from '../trees/model.js';
import { zbias } from '../trees/zbias.js';

// ------------------------------------------------------------------ plan (world metres from the OSM nodes, ll2xz), way 24024499
const OUTER_RAW = [[45.72, -114.93], [48.66, -105.37], [44.91, -104.23], [50.91, -84.64], [55.25, -85.95], [56.95, -80.39], [73.21, -85.31], [83.88, -88.54], [73.23, -123.25], [63.0, -120.15]];
const area2 = (p) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0);
const orient = (p, neg) => ((area2(p) < 0) === neg ? p : [...p].reverse());
const PW = orient(OUTER_RAW, true);
const O = [64.0, -104.0];
const P = PW.map(([x, z]) => [x - O[0], z - O[1]]);
function offsetPoly(poly, d) {                         // along the outward normal (-dz, dx) of each edge, mitred
  const n = poly.length, out = [];
  const nrm = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); return [-dz / l, dx / l]; };
  for (let i = 0; i < n; i++) {
    const a = nrm(poly[(i + n - 1) % n], poly[i]), b = nrm(poly[i], poly[(i + 1) % n]), k = d / (1 + a[0] * b[0] + a[1] * b[1]);
    out.push([poly[i][0] + k * (a[0] + b[0]), poly[i][1] + k * (a[1] + b[1])]);
  }
  return out;
}
const toW0 = (poly) => poly.map(([x, z]) => [x + O[0], z + O[1]]);
export const footprint = toW0(offsetPoly(P, 2.0));   // grown 2 m: the old block had window boxes and louvers standing proud of its OSM outline
export const carveLayers = ['zone', 'props'];
export const carveAboveY = 54.3;                       // the old block sits on terrain at 52 to 54.5 m

// ------------------------------------------------------------------ trees: remove the old trees that clip the building (unchanged since pass 1)
const inPoly = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const segDist = (p, x, z) => { let m = 1e9; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); m = Math.min(m, Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz)); } return m; };
function clipping(treesRoot, margin = 0.6) {
  const box = [Math.min(...PW.map((p) => p[0])) - 22, Math.max(...PW.map((p) => p[0])) + 22, Math.min(...PW.map((p) => p[1])) - 22, Math.max(...PW.map((p) => p[1])) + 22];
  const { trees } = splitTrees(treesRoot, box), bad = [];
  for (const t of trees) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const { mesh, id } of t.parts) { const s = mesh.comps.get(id); x0 = Math.min(x0, s.mn[0]); x1 = Math.max(x1, s.mx[0]); z0 = Math.min(z0, s.mn[2]); z1 = Math.max(z1, s.mx[2]); }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, r = Math.max(x1 - x0, z1 - z0) / 2 * 0.92;
    if (!isFinite(r) || cx < box[0] || cx > box[1] || cz < box[2] || cz > box[3]) continue;
    if (inPoly(PW, cx, cz) || segDist(PW, cx, cz) < r + margin || inPoly(PW, t.x, t.z) || segDist(PW, t.x, t.z) < 1.2) bad.push(t);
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
  window.__campbellTrees = { before: first.length, after };
  console.log('[campbell] trees clipping before', first.length, 'after', after);
  return first.length;
}

// the old block's perimeter piers, window boxes and glass slivers reach down below the carve height (their centres sit at 53 m) and
// out past the OSM outline at the south-west corner: a second, wider region clears them (zone only, from just above the old basement)
function hull(pts) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (const q of [...p].reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  lo.pop(); up.pop(); return lo.concat(up);
}
const HULL = (() => {
  let h = orient(hull(P), true);
  for (let again = true; again;) {                       // drop nearly collinear vertices
    again = false;
    for (let i = 0; i < h.length; i++) {
      const a = h[(i + h.length - 1) % h.length], b = h[i], c = h[(i + 1) % h.length];
      const u = [b[0] - a[0], b[1] - a[1]], v = [c[0] - b[0], c[1] - b[1]];
      if (Math.abs(u[0] * v[1] - u[1] * v[0]) / (Math.hypot(...u) * Math.hypot(...v)) < 0.06) { h = h.filter((_, k) => k !== i); again = true; break; }
    }
  }
  return h;
})();
export const carveRegions = [
  { poly: footprint, aboveY: 54.3, layers: ['site'] },
  { poly: toW0(offsetPoly(HULL, 4.0)), aboveY: 48.5, layers: ['zone'] },
];

// ------------------------------------------------------------------ local frame and the masses (metres, local u/v)
const A0 = [45.72, -114.93];                           // north-west OSM node = local origin
const UX = [0.9565, -0.2894], VZ = [0.2894, 0.9565];   // u along the north wall, v towards the south
const RY = Math.atan2(0.2894, 0.9565);
const toWorld = (u, v) => [A0[0] + u * UX[0] + v * VZ[0], A0[1] + u * UX[1] + v * VZ[1]];
const UE = 28.8, VS = 36.29;                           // east wall, south wall (the OSM nodes within 8 cm)
const BD = 10.0;                                       // depth of the gabled bar (west gable end = OSM edge, 10.0 m)
const UWG = -3.87, VW0 = 10.0, VW1 = 30.47;            // the louver wing: west face (OSM), its north and south ends
const USW = 0.74;                                      // west wall of the block south of the wing (OSM)
const TW = [-3.87, 0.0, 10.0, 13.4];                   // glass stair tower u0,u1,v0,v1 (OSM node C: flush with the louver wing's face)
const UMECH = 21.3;                                    // the mechanical enclosure on the roof runs from here to the east wall
const VDECK = 27.0;                                    // sixth-floor rooms north of this line, the observation deck south of it
const U6W = 1.6;                                       // west wall of the sixth-floor rooms (set back behind the louver wing)
const DOME = [4.6, 32.3];                              // observatory dome centre (aerial; 2008 plan: south-west corner of the deck)

// heights (absolute): ground floor 5.0 m (the colonnade), then 3.85 m storeys
const F0 = 53.9, H1 = 5.0, FH = 3.85;
const LV = [F0, F0 + H1, F0 + H1 + FH, F0 + H1 + 2 * FH, F0 + H1 + 3 * FH, F0 + H1 + 4 * FH, F0 + H1 + 5 * FH];   // floors 1..6, then the top of 6
const L6 = LV[5], L7 = LV[6];                          // sixth floor level (the five-storey block's roof), top of the sixth floor
const EV = L7 + 0.25, PITCH = 35 * Math.PI / 180, OVH = 0.55;
const RIDGE = EV + (BD / 2 + OVH) * Math.tan(PITCH);
const PAR = L6 + 1.0;                                  // parapet top of the five-storey block
const WT = 0.35;                                       // wall thickness

// ------------------------------------------------------------------ build
export async function build(THREE_, ctx) {
  const T = ctx.time || 'day', NIGHT = T === 'night', DUSK = T === 'dusk';
  const tick = async () => { if (ctx.tick) await ctx.tick(); };
  const t0 = performance.now();
  const root = new THREE.Group(); root.name = 'campbell';
  const bldg = new THREE.Group(); bldg.position.set(A0[0], 0, A0[1]); bldg.rotation.y = RY; root.add(bldg);
  const B = new Batcher(), R = rng(2015);
  const gAt = (u, v) => { const [x, z] = toWorld(u, v); return ctx.sampleGround(x, z); };
  const mul = (a, b) => new THREE.Matrix4().multiplyMatrices(a, b);

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const pavT = ctx.texPair('plaza_paver'), tileT = ctx.texPair('terracotta_tile');
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const LIFT = NIGHT ? 0 : DUSK ? 0.08 : 0.3;
  const WARM = 0x55493a;                                // warm emissive lift: keeps the ivory precast from reading green under the sky light
  const tiled = (t, ru, rv, ou = 0, ov = 0) => { t.repeat.set(ru, rv); t.offset.set(ou, ov); return t; };
  const rep = (t, r) => { const c = t.clone(); c.wrapS = c.wrapT = THREE.RepeatWrapping; c.repeat.set(r, r); c.needsUpdate = true; return c; };
  const offY = -((LV[1] / FH) % 1);                     // panel joints on the floor lines
  const mats = {
    wall: std({ map: tiled(panelTex({ seed: 4 }), 1 / 3.2, 1 / FH, 0, offY), color: 0xfff1df, roughness: 0.9, emissive: WARM, emissiveIntensity: LIFT }),
    base: std({ map: tiled(panelTex({ seed: 6, base: true }), 1 / 3.2, 1 / 2.5), color: 0xf4e6d6, roughness: 0.92, emissive: WARM, emissiveIntensity: LIFT * 0.8 }),
    trim: std({ color: 0xf1e6d4, roughness: 0.86, emissive: WARM, emissiveIntensity: LIFT }),
    sur: std({ map: frameTex(1.3, 2.0, 0.13), alphaTest: 0.5, roughness: 0.88, emissive: WARM, emissiveIntensity: LIFT }),
    sur6: std({ map: frameTex(2.1, 1.45, 0.13), alphaTest: 0.5, roughness: 0.88, emissive: WARM, emissiveIntensity: LIFT }),
    attic: std({ color: 0x9d9a94, roughness: 0.7, metalness: 0.15, emissive: WARM, emissiveIntensity: LIFT * 0.5 }),
    hood: std({ color: 0x9a9ea0, roughness: 0.45, metalness: 0.55, envMap: env, envMapIntensity: 0.5 }),
    alum: std({ color: 0xb9bdbd, roughness: 0.35, metalness: 0.7, envMap: env, envMapIntensity: 0.6 }),
    bronze: std({ color: 0x7b7266, roughness: 0.5, metalness: 0.45, envMap: env, envMapIntensity: 0.3 }),
    fins: std({ map: finsTex({ n: 3 }), transparent: true, alphaTest: 0.04, side: THREE.DoubleSide, color: 0xfff0dc, roughness: 0.55, metalness: 0.2, emissive: 0x6a5e50, emissiveIntensity: NIGHT ? 0 : 0.45 }),
    mech: std({ map: tiled(mechTex({ light: true, seed: 6 }), 1 / 1.6, 1 / 1.2), color: 0xb4b6b4, side: THREE.DoubleSide, roughness: 0.55, metalness: 0.35, emissive: 0x3a3a38, emissiveIntensity: NIGHT ? 0 : 0.3 }),
    vent: std({ map: tiled(mechTex({ light: true }), 1 / 1.6, 1 / 1.2), side: THREE.DoubleSide, roughness: 0.45, metalness: 0.4, envMap: env, envMapIntensity: 0.4 }),
    sign: std({ map: signTex(), alphaTest: 0.4, roughness: 0.5, metalness: 0.5 }),
    soffit: std({ color: 0x8e8981, roughness: 0.9 }),
    dark: std({ color: 0x1b1916, roughness: 0.95 }),
    deck: std({ map: tiled(paverTex(), 1 / 1.2, 1 / 1.2), color: 0xffffff, roughness: 0.9, emissive: WARM, emissiveIntensity: LIFT * 0.5 }),
    roof: std({ color: 0xb9b6ae, roughness: 0.95 }),
    step: std({ color: 0xc2bdb2, roughness: 0.92, emissive: WARM, emissiveIntensity: LIFT * 0.6 }),
    concrete: std({ color: 0xa9a59c, roughness: 0.95 }),
    tile: std({ map: rep(tileT.albedo, 1 / 2.4), normalMap: rep(tileT.normal, 1 / 2.4), color: 0xe6c2b2, roughness: 0.82, side: THREE.DoubleSide }),
    tileEdge: std({ color: 0x8a3b28, roughness: 0.8 }),
    rail: std({ color: 0xa8c0c4, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.28, envMap: env, envMapIntensity: 0.6, depthWrite: false }),
    dome: std({ map: domeTex(), side: THREE.DoubleSide, color: 0xf2f3f1, roughness: 0.38, metalness: 0.3, envMap: env, envMapIntensity: 0.5, emissive: 0x4a4a46, emissiveIntensity: NIGHT ? 0.16 : LIFT * 0.6 }),
    domeIn: std({ color: 0xc4c7c6, roughness: 0.6, metalness: 0.2, side: THREE.BackSide, emissive: 0x5a1c16, emissiveIntensity: NIGHT ? 0.9 : 0 }),   // red observing lights at night
    blade: std({ color: 0xd2d4d2, roughness: 0.55, metalness: 0.15, emissive: WARM, emissiveIntensity: LIFT * 0.6 }),
    lamp: std({ color: 0xdedad0, roughness: 0.6, emissive: 0xffd9a0, emissiveIntensity: NIGHT ? 1.4 : DUSK ? 0.7 : 0 }),
    white: std({ color: 0xe8eae8, roughness: 0.45, metalness: 0.1 }),
    scope: std({ color: 0x131416, roughness: 0.45, metalness: 0.4 }),
    blue: std({ color: 0x1f5fc0, roughness: 0.4, metalness: 0.3 }),
    picnic: std({ color: 0x2f5fa8, roughness: 0.6 }),
    metal: std({ color: 0x5f6466, roughness: 0.5, metalness: 0.5 }),
    plant: std({ color: 0x55703f, roughness: 1.0 }),
  };
  const glassCache = new Map(), EI = NIGHT ? 1.5 : DUSK ? 1.15 : 0.03;
  function glassKey(kind, lit) {
    const key = kind + (lit ? '_on' : '_off');
    if (!glassCache.has(key)) {
      let day, on;
      if (kind === 'win') { day = winTex(1, 1); on = winTex(1, 1, { lit: true, seed: 8 }); }
      else if (kind === 'win3') { day = winTex(3, 1, { seed: 3, transomAt: 0 }); on = winTex(3, 1, { lit: true, seed: 4, transomAt: 0 }); }
      else if (kind === 'base') { day = winTex(2, 1, { seed: 6, transomAt: 0 }); on = winTex(2, 1, { lit: true, seed: 2, transomAt: 0 }); }
      else if (kind === 'cur') { day = curtainTex(); on = curtainTex({ lit: true, seed: 9 }); }
      else if (kind === 'curP') { day = curtainTex({ pale: true, seed: 11 }); on = curtainTex({ lit: true, seed: 12 }); }
      else { day = doorTex(); on = doorTex({ lit: true }); }
      glassCache.set(key, std({ map: day, color: 0xffffff, metalness: 0.2, roughness: 0.18, envMap: env, envMapIntensity: kind === 'door' ? 0.2 : 0.45, emissive: lit ? 0xffffff : 0x000000, emissiveMap: on, emissiveIntensity: lit ? EI * (kind === 'door' ? 0.6 : 1) : 0 }));
    }
    mats[key] = glassCache.get(key); return key;
  }
  const glassK = (kind, p = 0.5) => glassKey(kind, R() < p);

  // ---------------------------------------------------------------- geometry helpers (in the local u/y/v frame)
  const box = (key, u0, u1, y0, y1, v0, v1) => { if (u1 - u0 > 1e-4 && y1 - y0 > 1e-4 && v1 - v0 > 1e-4) B.add(key, new THREE.BoxGeometry(u1 - u0, y1 - y0, v1 - v0), M((u0 + u1) / 2, (y0 + y1) / 2, (v0 + v1) / 2)); };
  // a face frame: x along the face (s), y up, z = outward normal (t). a -> b in local (u, v), outward = (-dv, du)
  const faceM = (a, b) => { const du = b[0] - a[0], dv = b[1] - a[1], L = Math.hypot(du, dv), d = [du / L, dv / L]; return { Fm: new THREE.Matrix4().makeBasis(new THREE.Vector3(d[0], 0, d[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-d[1], 0, d[0])).setPosition(a[0], 0, a[1]), L, a, d, n: [-d[1], d[0]] }; };
  const fp = (f, s, t) => [f.a[0] + f.d[0] * s + f.n[0] * t, f.a[1] + f.d[1] * s + f.n[1] * t];    // face (s, t) -> local (u, v)
  const fbox = (key, f, s0, s1, y0, y1, t0, t1) => { if (s1 - s0 > 1e-4 && y1 - y0 > 1e-4 && t1 - t0 > 1e-4) B.add(key, new THREE.BoxGeometry(s1 - s0, y1 - y0, t1 - t0), mul(f.Fm, M((s0 + s1) / 2, (y0 + y1) / 2, (t0 + t1) / 2))); };
  const fplane = (key, f, s0, s1, y0, y1, t, opts = { uv: false }) => B.add(key, new THREE.PlaneGeometry(s1 - s0, y1 - y0).translate((s0 + s1) / 2, (y0 + y1) / 2, t), f.Fm, opts);
  function wallOpen(key, f, s0, s1, y0, y1, t0, t1, holes) {   // a wall slab with rectangular holes [s0, s1, y0, y1]
    const hs = holes.filter((h) => h[3] > y0 && h[2] < y1 && h[1] > s0 && h[0] < s1);
    const ys = [...new Set([y0, y1, ...hs.flatMap((h) => [h[2], h[3]])])].filter((y) => y >= y0 - 1e-6 && y <= y1 + 1e-6).sort((a, b) => a - b);
    for (let i = 0; i < ys.length - 1; i++) {
      const ya = ys[i], yb = ys[i + 1], ym = (ya + yb) / 2;
      const cut = hs.filter((h) => h[2] < ym && h[3] > ym).sort((a, b) => a[0] - b[0]);
      let s = s0;
      for (const h of cut) { if (h[0] > s + 1e-3) fbox(key, f, s, h[0], ya, yb, t0, t1); s = Math.max(s, h[1]); }
      if (s1 > s + 1e-3) fbox(key, f, s, s1, ya, yb, t0, t1);
    }
  }
  let nWin = 0;
  // punched window: glass set back in the wall, the precast surround (alpha frame) on the face, a sill and the dark sunshade hood
  function punched(f, holes, c, y0, w, h, { kind = 'win', hood = true, sur = 'sur', lit = 0.5 } = {}) {
    holes.push([c - w / 2, c + w / 2, y0, y0 + h]);
    fplane(glassK(kind, lit), f, c - w / 2, c + w / 2, y0, y0 + h, -0.22);
    const b = 0.13; fplane(sur, f, c - w / 2 - b, c + w / 2 + b, y0 - b, y0 + h + b, 0.012);
    fbox('trim', f, c - w / 2 - 0.16, c + w / 2 + 0.16, y0 - 0.17, y0 - 0.07, -0.05, 0.09);
    if (hood) B.add('hood', new THREE.BoxGeometry(w + 0.12, 0.03, 0.42), mul(f.Fm, M(c, y0 + h + 0.2, 0.2, 0, 1, 1, 1, 0.42)));
    if (kind === 'win' && R() < 0.22) B.add(glassK('win', lit), new THREE.PlaneGeometry(w - 0.08, h * 0.58).translate(0, -h * 0.29, 0), mul(f.Fm, M(c, y0 + h * 0.62, -0.1, 0, 1, 1, 1, -0.45)), { uv: false });   // an open awning sash
    nWin++;
  }
  const gmin = (f, s0, s1, t = 0.6) => { let m = 1e9; for (let k = 0; k <= 10; k++) { const p = fp(f, s0 + (s1 - s0) * k / 10, t); m = Math.min(m, gAt(p[0], p[1])); } return m; };
  const gmax = (f, s0, s1, t = 0.8) => { let m = -1e9; for (let k = 0; k <= 4; k++) { const p = fp(f, s0 + (s1 - s0) * k / 4, t); m = Math.max(m, gAt(p[0], p[1])); } return m; };
  const bays = (L, n, m = 0) => Array.from({ length: n }, (_, k) => m + (k + 0.5) * (L - 2 * m) / n);

  // a precast face of the building: base band (ground floor), punched windows on the upper floors, cornice at the sixth floor
  function precastFace(f, { from = 1, to = 4, cols, base = 'windows', baseCols, top = null, s0 = 0, s1 = f.L, skip = () => false, extra = [], baseSkip = () => false } = {}) {
    const holes = [...extra], yb = Math.min(F0 - 0.6, gmin(f, s0, s1) - 0.6);
    for (let r = from; r <= to; r++) for (const c of cols) if (!skip(r, c)) punched(f, holes, c, LV[r] + 0.85, 1.3, 2.0);
    if (base === 'windows') for (const c of (baseCols || cols).filter((c) => !baseSkip(c))) {                       // ground-floor windows in the taupe band, above the local ground
      const g = gmax(f, c - 1, c + 1), y0 = Math.max(F0 + 1.1, g + 0.7), y1 = LV[1] - 1.1;
      if (y1 - y0 > 0.9) { holes.push([c - 1.0, c + 1.0, y0, y1]); fplane(glassK('base', 0.45), f, c - 1.0, c + 1.0, y0, y1, -0.2); fbox('trim', f, c - 1.08, c + 1.08, y0 - 0.1, y0, -0.05, 0.06); nWin++; }
    }
    wallOpen('base', f, s0, s1, yb, LV[1], -WT, 0, holes);
    wallOpen('wall', f, s0, s1, LV[1], top ?? LV[5], -WT, 0, holes);
    fbox('trim', f, s0 - 0.02, s1 + 0.02, LV[1] - 0.32, LV[1] + 0.04, -0.05, 0.16);                 // cream ledge over the taupe base
    fbox('trim', f, s0 - 0.04, s1 + 0.04, LV[5] - 0.42, LV[5] + 0.06, -0.05, 0.24);                 // cornice band at the sixth floor
    return holes;
  }
  const lights = [];
  const info = (window.__campbellInfo = {});

  // ================================================================ the gabled bar (north)
  const N = faceM([UE, 0], [0, 0]);                                         // north face, s from the east end
  {
    const cols = bays(UE, 9);                                               // nine 3.2 m bays (photo willis_104)
    const holes = [];
    for (let r = 1; r <= 4; r++) for (const c of cols) punched(N, holes, c, LV[r] + 0.85, 1.3, 2.0);
    wallOpen('wall', N, 0, UE, LV[1], LV[5], -WT, 0, holes);
    fbox('trim', N, -0.04, UE + 0.04, LV[1] - 0.32, LV[1] + 0.04, -0.05, 0.16);
    fbox('trim', N, -0.04, UE + 0.04, LV[5] - 0.42, LV[5] + 0.06, -0.05, 0.24);
    // sixth floor: a recessed grey attic band with three-light windows between cream pilasters, right under the tile eave
    const ah = [];
    for (const c of cols) { ah.push([c - 1.05, c + 1.05, L6 + 1.15, L6 + 2.6]); fplane(glassK('win3', 0.5), N, c - 1.05, c + 1.05, L6 + 1.15, L6 + 2.6, -0.42); fplane('sur6', N, c - 1.18, c + 1.18, L6 + 1.02, L6 + 2.73, -0.188); nWin++; }
    wallOpen('attic', N, 0, UE, L6 + 0.06, EV + 0.5, -0.55, -0.2, ah);
    box('soffit', -0.3, UE + 0.3, EV - 0.06, EV - 0.02, -OVH, 0.2);
    for (let k = 0; k <= 9; k++) { const s = k * UE / 9; fbox('trim', N, Math.max(0, s - 0.13), Math.min(UE, s + 0.13), L6 + 0.06, EV - 0.1, -0.2, 0.02); }
    // ground floor: the colonnade ("breezeway") with the main entrance, square taupe piers, glazing set 2.8 m back
    const RC = 2.9, yS = F0 + 3.7, pier = 0.95;
    for (let k = 0; k <= 9; k++) { const s = k * UE / 9, a = Math.max(0, s - pier / 2), b = Math.min(UE, s + pier / 2); fbox('base', N, a, b, Math.min(F0 - 0.6, gmin(N, a, b) - 0.6), yS, -1.25, 0); }
    fbox('base', N, -0.02, UE + 0.02, yS, LV[1] - 0.3, -0.6, 0);                                            // the band over the piers
    fbox('soffit', N, 0, UE, yS - 0.02, yS + 0.3, -RC, -0.5);
    const yb = Math.min(F0 - 0.6, gmin(N, 0, UE) - 0.6);
    fbox('step', N, 0, UE, yb, F0, -RC, 0);                                                                  // colonnade floor, down into the ground
    const DOOR = 3;                                                                                          // entrance bay: fourth from the east (s runs from the east end; u = 17.6, photos willis_104/105)
    const sd = cols[DOOR];
    for (const [k, c] of cols.entries()) {
      if (k === DOOR) continue;
      fplane(glassK('cur', 0.55), N, c - 1.15, c + 1.15, F0 + 0.1, yS - 0.15, -RC);                       // storefront glazing in the recess
    }
    fplane(glassKey('door', R() < 0.85), N, sd - 1.1, sd + 1.1, F0, F0 + 2.9, -RC + 0.02);
    fbox('bronze', N, sd - 1.18, sd - 1.1, F0, F0 + 2.95, -RC - 0.05, -RC + 0.1); fbox('bronze', N, sd + 1.1, sd + 1.18, F0, F0 + 2.95, -RC - 0.05, -RC + 0.1); fbox('bronze', N, sd - 1.18, sd + 1.18, F0 + 2.9, F0 + 2.98, -RC - 0.05, -RC + 0.1);
    fplane(glassK('cur', 0.6), N, sd - 1.1, sd + 1.1, F0 + 2.98, yS - 0.1, -RC + 0.01);                    // transom over the doors
    fbox('dark', N, 0, UE, F0, yS, -RC - 0.6, -RC - 0.05);
    fplane('sign', N, sd - 2.4, sd + 2.4, yS + 0.3, yS + 0.86, 0.015);                                       // CAMPBELL HALL over the entrance
    // no steps (photos dac_north_colonnade/_entrance_doors): the paving runs flat into the colonnade. East of the door bay a paved
    // apron meets the sidewalk; west of it, where the north road falls away, a board-formed concrete planter wall stands in front
    // of the piers (photo willis_104)
    const gD = gAt(...fp(N, sd, 1.2)), SA = UE - 8.0, TO = 3.4;
    {
      const pos = [], idx = [], n = 12;
      for (let i = 0; i <= n; i++) {
        const s = SA * i / n, g = gAt(...fp(N, s, TO));
        pos.push(s, F0 + 0.012, 0, s, Math.min(F0 + 0.012, g + 0.04), TO);
        if (i < n) { const a = 2 * i; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
      g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(pos.length / 3 * 2).fill(0.5), 2)); g.computeVertexNormals();
      if (g.attributes.normal.getY(0) < 0) { g.setIndex(idx.map((_, k) => idx[k - (k % 3) + [0, 2, 1][k % 3]])); g.computeVertexNormals(); }
      B.add('step', g, N.Fm, { uv: false });
      const yw = Math.min(F0 - 0.6, gmin(N, SA, UE, 1.9) - 0.6);
      fbox('concrete', N, SA, UE + 0.02, yw, F0 + 0.9, 1.55, 1.85);                                               // planter wall
      fbox('concrete', N, UE - 0.25, UE + 0.02, yw, F0 + 0.9, 0, 1.55);                                         // its west return
      fbox('concrete', N, SA, SA + 0.3, Math.min(F0 - 0.6, gmin(N, SA, SA + 0.3, 1.0) - 0.6), F0 + 0.9, 0, 1.55);   // and its east return (photo dac_north_colonnade)
      fbox('plant', N, SA, UE - 0.25, yw, F0 + 0.45, 0, 1.55);                                                  // planting behind it
      for (let k = 0; k < 4; k++) { const s = SA + 1.0 + k * (UE - SA - 2.0) / 3; B.add('plant', new THREE.IcosahedronGeometry(0.55 + R() * 0.2, 0).scale(1.2, 0.7, 1), mul(N.Fm, M(s, F0 + 0.7, 0.75)), { uv: false }); }
    }
    const nSteps = 0;
    const dp = toWorld(...fp(N, sd, 0));
    info.door = [dp[0], dp[1], -VZ[0], -VZ[1], F0];
    info.doorSteps = nSteps; info.doorGround = +gD.toFixed(2);
    lights.push([...fp(N, sd, -1.4), yS - 0.3]);
  }
  // the two gable ends (west at the north-west corner, east on the east street): three bays, the sixth-floor windows in the gable wall
  for (const [a, b, west] of [[[0, 0], [0, BD], true], [[UE, BD], [UE, 0], false]]) {
    const f = faceM(a, b), cols = bays(BD, 3, 0.35);
    const holes = [];
    for (let r = 1; r <= 5; r++) for (const c of cols) punched(f, holes, c, LV[r] + (r === 5 ? 0.9 : 0.85), 1.3, r === 5 ? 1.9 : 2.0);
    // ground floor: the colonnade comes out at the north corner; two windows in the taupe base
    const yb = Math.min(F0 - 0.6, gmin(f, 0, f.L) - 0.6);
    holes.push(west ? [0.9, 2.8, yb - 1, F0 + 3.7] : [f.L - 2.8, f.L - 0.9, yb - 1, F0 + 3.7]);
    for (const c of west ? [5.0, 8.1] : [1.9, 5.0]) { const y0 = Math.max(F0 + 1.1, gmax(f, c - 1, c + 1) + 0.7); if (LV[1] - 1.1 - y0 > 0.9) { holes.push([c - 1.0, c + 1.0, y0, LV[1] - 1.1]); fplane(glassK('base', 0.45), f, c - 1.0, c + 1.0, y0, LV[1] - 1.1, -0.2); } }
    wallOpen('base', f, 0, f.L, yb, LV[1], -WT, 0, holes);
    wallOpen('wall', f, 0, f.L, LV[1], EV, -WT, 0, holes);
    fbox('trim', f, -0.04, f.L + 0.04, LV[1] - 0.32, LV[1] + 0.04, -0.05, 0.16);
    fbox('trim', f, -0.04, f.L + 0.04, LV[5] - 0.42, LV[5] + 0.06, -0.05, 0.24);
    // gable triangle
    const sh = new THREE.Shape([new THREE.Vector2(-OVH * 0.4, EV), new THREE.Vector2(f.L + OVH * 0.4, EV), new THREE.Vector2(f.L / 2, RIDGE - 0.12)]);
    B.add('wall', new THREE.ExtrudeGeometry(sh, { depth: WT, bevelEnabled: false }), mul(f.Fm, M(0, 0, -WT)));
  }
  {                                                                         // the bar's south wall above the five-storey roof (attic windows over the plant)
    const f = faceM([0, BD], [UE, BD]), h = [];
    for (const c of [UMECH + 2.0, UMECH + 5.2]) { h.push([c - 0.9, c + 0.9, L6 + 1.1, L6 + 2.6]); fplane(glassK('win3', 0.5), f, c - 0.9, c + 0.9, L6 + 1.1, L6 + 2.6, -0.2); }
    wallOpen('wall', f, -0.02, UE + 0.02, L6 + 0.1, EV + 0.36, -WT, 0, h);
  }
  // dark core of the building (behind every window) and its floors
  box('dark', 0.3, UE - 0.3, F0, L7, 3.1, BD + 0.2);
  box('dark', 1.15, UE - 0.3, F0, L6 + 0.1, BD, VS - 0.3);
  box('dark', 0.3, UE - 0.3, LV[1] - 0.3, L6 + 0.06, 0.3, 3.2);
  box('dark', 0.3, UE - 0.3, L6 + 0.06, L7, 0.75, 3.2);

  // ================================================================ the tile gable roof (ridge east-west)
  {
    const u0 = -0.35, u1 = UE + 0.35, vN = -OVH, vS = BD + OVH, vR = BD / 2, V = (u, y, v) => new THREE.Vector3(u, y, v);
    const ex = new THREE.Vector3(1, 0, 0);
    B.add('tile', planarPoly([V(u0, EV, vN), V(u1, EV, vN), V(u1, RIDGE, vR), V(u0, RIDGE, vR)], ex, new THREE.Vector3(0, Math.sin(PITCH), Math.cos(PITCH)), 1), null, { uv: false });
    B.add('tile', planarPoly([V(u1, EV, vS), V(u0, EV, vS), V(u0, RIDGE, vR), V(u1, RIDGE, vR)], ex, new THREE.Vector3(0, Math.sin(PITCH), -Math.cos(PITCH)), 1), null, { uv: false });
    box('tileEdge', u0, u1, RIDGE - 0.05, RIDGE + 0.16, vR - 0.16, vR + 0.16);                                     // ridge tiles
    for (const [v, sg] of [[vN, -1], [vS, 1]]) box('tileEdge', u0 - 0.02, u1 + 0.02, EV - 0.2, EV + 0.06, v - (sg < 0 ? 0.12 : 0), v + (sg > 0 ? 0.12 : 0));   // eave: the thick tile edge
    box('trim', -0.05, UE + 0.05, EV - 0.5, EV - 0.2, vN + 0.2, -0.0);                                             // fascia under the north eave
    for (const u of [u0, u1]) for (const sg of [-1, 1]) {                                                          // rake tiles along both gables
      const v0 = sg < 0 ? vN : vS, len = Math.hypot(vR - v0, RIDGE - EV);
      B.add('tileEdge', new THREE.BoxGeometry(0.16, 0.2, len), M(u, (EV + RIDGE) / 2 + 0.02, (v0 + vR) / 2, 0, 1, 1, 1, sg * PITCH));
    }
    box('soffit', -0.3, UE + 0.3, EV - 0.06, EV - 0.02, BD - 0.1, vS);                                             // south eave soffit over the sixth-floor roof
  }
  await tick();

  // ================================================================ the five-storey block (east, south and the west end south of the wing)
  const E = faceM([UE, VS], [UE, BD]);                                       // east face, s from the south end
  {
    const L = E.L, js = L - 2.0;                                              // the junction strip next to the bar: 2 m of dark glazing, recessed
    const cols = bays(js, 8, 0.1);
    precastFace(E, { cols, s0: 0, s1: js, top: PAR });
    // the junction strip: glazing per floor and grey spandrels, set 0.5 m back, up to the top of the sixth floor
    const f2 = faceM([UE - 0.5, BD + 2.0], [UE - 0.5, BD]);
    for (let r = 0; r <= 5; r++) { const y0 = r === 0 ? F0 + 0.3 : LV[r] + 0.6, y1 = (r === 5 ? L7 : LV[r + 1]) - 0.5; fplane(glassK('cur', 0.5), f2, 0.1, 1.9, y0, y1, 0); if (r) fbox('attic', f2, 0, 2.0, LV[r] - 0.5, LV[r] + 0.6, -0.1, 0.02); }
    fbox('attic', f2, 0, 2.0, L7 - 0.5, L7 + 0.2, -0.1, 0.02);
    for (const s of [0, 2.0]) fbox('wall', E, js + (s ? 1.9 : 0), js + (s ? 2.0 : 0.1), Math.min(F0 - 0.6, gmin(E, js, L) - 0.6), L7 + 0.2, -0.5, 0);
    fbox('wall', E, js, L, Math.min(F0 - 0.6, gmin(E, js, L) - 0.6), F0 + 0.3, -0.5, 0);
  }
  const S = faceM([USW, VS], [UE, VS]);                                      // south face, s from the west end
  let bridge = null;
  {
    const cols = bays(S.L, 9, 0.1);
    // the open-air bridge to LeConte Hall at level 2 (May 2015): from the bay of the south face closest to LeConte's north wall
    const O2 = [14.57, -94.56], VZv = [0.2807, 0.9598], UXv = [0.9598, -0.2807];      // the physics module's frame (LeConte north wall: v = 34, u 40..68.6)
    let best = null;
    for (const [k, c] of cols.entries()) {
      if (k < 4) continue;
      const [pu, pv] = fp(S, c, 0), [px, pz] = toWorld(pu, pv), [nx, nz] = [VZ[0], VZ[1]];
      const tB = (34.0 - ((px - O2[0]) * VZv[0] + (pz - O2[1]) * VZv[1])) / (nx * VZv[0] + nz * VZv[1]);
      const uL = (px + nx * tB - O2[0]) * UXv[0] + (pz + nz * tB - O2[1]) * UXv[1];
      if (tB < 2 || tB > 16 || uL < 41 || uL > 67) continue;
      const sc = Math.abs(c - 23.5); if (!best || sc < best.sc) best = { k, c, tB, sc };
    }
    bridge = best;
    // secondary (south) entrance at the OSM entrance node (73.21, -85.31): glass door in the base at the local ground, a canopy
    const sdS = 17.7 - USW, g = gAt(...fp(S, sdS, 1.0)), sill = Math.min(g + 0.15, LV[1] - 3.4);
    const extra = [[sdS - 1.2, sdS + 1.2, sill, sill + 2.95]];
    if (bridge) extra.push([bridge.c - 1.3, bridge.c + 1.3, LV[1] + 0.02, LV[1] + 3.0]);
    precastFace(S, { cols, top: LV[5], extra, baseSkip: (c) => Math.abs(c - sdS) < 1.9, skip: (r, c) => bridge && r === 1 && Math.abs(c - bridge.c) < 0.01 });
    fbox('dark', S, sdS - 1.2, sdS + 1.2, sill, sill + 2.9, -0.6, -0.36);
    fplane(glassKey('door', R() < 0.8), S, sdS - 1.1, sdS + 1.1, sill, sill + 2.8, -0.3);
    fbox('bronze', S, sdS - 1.3, sdS + 1.3, sill + 2.8, sill + 2.95, -0.32, 0.02);
    fbox('trim', S, sdS - 1.6, sdS + 1.6, sill + 3.1, sill + 3.3, 0, 1.6);
    fbox('step', S, sdS - 1.6, sdS + 1.6, g - 0.5, sill, 0, 1.6);
    info.southDoor = { sill: +sill.toFixed(2), ground: +g.toFixed(2) };
    if (bridge) {
      const { c, tB } = bridge, yd = LV[1];
      fplane(glassKey('door', R() < 0.8), S, c - 1.3, c + 1.3, yd, yd + 3.0, -0.25);
      fbox('bronze', S, c - 1.38, c - 1.3, yd, yd + 3.0, -0.3, 0.0); fbox('bronze', S, c + 1.3, c + 1.38, yd, yd + 3.0, -0.3, 0.0);
      const Fb = mul(S.Fm, M(c, 0, 0));
      const bb = (key, x0, x1, y0, y1, t0, t1) => B.add(key, new THREE.BoxGeometry(x1 - x0, y1 - y0, t1 - t0), mul(Fb, M((x0 + x1) / 2, (y0 + y1) / 2, (t0 + t1) / 2)));
      bb('trim', -1.6, 1.6, yd - 0.4, yd, 0, tB);                                                           // deck slab
      bb('metal', -1.6, -1.45, yd - 0.7, yd - 0.4, 0, tB); bb('metal', 1.45, 1.6, yd - 0.7, yd - 0.4, 0, tB);
      for (const sx of [-1, 1]) {
        bb('alum', sx * 1.52 - 0.03, sx * 1.52 + 0.03, yd + 1.05, yd + 1.11, 0, tB);
        B.add('rail', new THREE.PlaneGeometry(tB, 0.95).rotateY(Math.PI / 2).translate(sx * 1.52, yd + 0.55, tB / 2), Fb, { uv: false });
        const np = Math.max(1, Math.round(tB / 1.6));
        for (let k = 0; k <= np; k++) { const t = Math.min(tB - 0.06, k * tB / np); bb('alum', sx * 1.52 - 0.03, sx * 1.52 + 0.03, yd, yd + 1.1, t, t + 0.06); }
        const [cu, cv] = fp(S, c + sx * 1.4, tB * 0.5);
        bb('metal', sx * 1.4 - 0.12, sx * 1.4 + 0.12, gAt(cu, cv) - 0.5, yd - 0.7, tB * 0.5 - 0.12, tB * 0.5 + 0.12);
      }
      info.bridge = +tB.toFixed(1);
    }
  }
  {                                                                           // the short west wall south of the wing, and the wing's south end
    const f = faceM([USW, VW1], [USW, VS]);
    precastFace(f, { cols: bays(f.L, 2, 0.4), top: LV[5], baseCols: [f.L / 2] });
    const g = faceM([UWG, VW1], [USW, VW1]);
    precastFace(g, { cols: [g.L / 2 + 0.2], top: LV[5], base: 'none' });
  }
  // parapets of the five-storey block (east and south: precast; the deck edges get a glass rail on a low precast curb)
  fbox('trim', E, -0.05, E.L - 2.0, PAR, PAR + 0.1, -WT - 0.05, 0.05);
  {
    const deckRail = (f, s0, s1) => {
      fbox('wall', f, s0, s1, LV[5], L6 + 1.05, -WT, 0); fbox('trim', f, s0, s1, L6 + 1.05, L6 + 1.12, -WT - 0.03, 0.03);
      fbox('alum', f, s0, s1, L6 + 1.42, L6 + 1.47, -0.2, -0.14);
      for (let s = s0; s <= s1 + 1e-3; s += Math.max(1.4, (s1 - s0) / Math.round((s1 - s0) / 1.6))) fbox('alum', f, Math.min(s, s1 - 0.05), Math.min(s, s1 - 0.05) + 0.05, L6 + 1.12, L6 + 1.45, -0.2, -0.15);
      for (let s = s0 + 2.0; s < s1 - 1.0; s += 4.0) fbox('lamp', f, s - 0.12, s + 0.12, L6 + 0.36, L6 + 0.46, -WT - 0.02, -WT + 0.01);
    };
    deckRail(S, 0, UMECH - USW - 0.3);
    fbox('wall', S, UMECH - USW - 0.3, S.L, LV[5], PAR, -WT, 0);
    deckRail(faceM([USW, VW1], [USW, VS]), 0, VS - VW1);
    deckRail(faceM([UWG, VW1], [USW, VW1]), 0, USW - UWG);
    deckRail(faceM([UWG + 0.95, VW0 + 3.4], [UWG + 0.95, VW1]), 0.8, VW1 - VW0 - 3.4 - 0.8);
  }
  await tick();

  // ================================================================ the glass-and-louver wing (west) and the stair tower
  {
    const W = faceM([UWG, VW0 + 3.4], [UWG, VW1]);                          // west face of the wing, s from the north end (v = 13.4)
    const L = W.L, RCs = 3.3, BK = 0.95;                                    // ground floor recessed 3.3 m; backing wall 0.95 m behind the fins
    const pierN = [0, 0.8], pierS = [L - 0.8, L];
    // recessed, dark-glazed ground floor under the cantilever, and its soffit
    for (const c of bays(L - 1.6, 5).map((c) => c + 0.8)) fplane(glassK('cur', 0.45), W, c - 1.45, c + 1.45, F0 + 0.1, LV[1] - 0.6, -RCs);
    fbox('dark', W, 0.8, L - 0.8, F0, LV[1] - 0.45, -RCs - 0.6, -RCs - 0.02);
    fbox('soffit', W, 0, L, LV[1] - 0.6, LV[1], -RCs, 0);
    fbox('step', W, 0, L, Math.min(F0 - 0.6, gmin(W, 0, L) - 0.6), F0, -RCs, 0);
    for (let k = 1; k <= 4; k++) { const c = 0.8 + k * (L - 1.6) / 5; fbox('bronze', W, c - 0.1, c + 0.1, F0, LV[1] - 0.6, -RCs, -RCs + 0.2); }
    // upper floors: dark glass bands and pale spandrels behind the fins (the dark bands of photo willis_107)
    for (let r = 1; r <= 4; r++) {
      fplane(glassK('cur', 0.5), W, 0.8, L - 0.8, LV[r] + 0.62, LV[r + 1] - 0.62, -BK - 0.15);
      fbox('wall', W, 0.8, L - 0.8, LV[r] - 0.62, LV[r] + 0.62, -BK - 0.4, -BK);
    }
    fbox('wall', W, 0.8, L - 0.8, LV[5] - 0.62, LV[5], -BK - 0.4, -BK);
    fbox('dark', W, 0.8, L - 0.8, LV[1], LV[5], -BK - 1.2, -BK - 0.3);
    // the cream frame: end piers and the top beam
    for (const [a, b] of [pierN, pierS]) fbox('wall', W, a, b, Math.min(F0 - 0.6, gmin(W, a, b) - 0.6), PAR, -1.3, 0);
    fbox('wall', W, 0, 0.8, PAR, L7 - 0.2, -1.3, 0);                                                    // the north pier rises past the parapet (photo)
    // the louver screen: bronze-taupe fins on slender posts, floors 2 to 5, with a balcony cut out near the south end on floor 5
    const BAL = [L - 4.4, L - 0.8];
    const fin = (s0, s1, y0, y1) => { const g = new THREE.PlaneGeometry(s1 - s0, y1 - y0).translate((s0 + s1) / 2, (y0 + y1) / 2, -0.02), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (s1 - s0), uv.getY(i) * (y1 - y0) / 1.2); B.add('fins', g, W.Fm, { uv: false }); };
    fin(0.8, L - 0.8, LV[1] - 0.2, LV[4]); fin(0.8, BAL[0], LV[4], PAR - 0.1); fin(BAL[0], L - 0.8, LV[4] + FH - 0.1, PAR - 0.1);
    for (let s = 0.8; s <= L - 0.79; s += (L - 1.6) / 6) fbox('bronze', W, s - 0.04, s + 0.04, LV[1] - 0.25, PAR - 0.05, -0.12, -0.04);
    fbox('bronze', W, 0.8, L - 0.8, PAR - 0.12, PAR, -0.2, 0.0); fbox('bronze', W, 0.8, L - 0.8, LV[1] - 0.3, LV[1] - 0.18, -0.2, 0.0);
    // the balcony (photo willis_107: a projecting slab with a steel rail at the south end of the louver wall)
    fbox('trim', W, BAL[0], BAL[1], LV[4] - 0.25, LV[4], -BK, 0.45);
    fbox('alum', W, BAL[0], BAL[1], LV[4] + 1.05, LV[4] + 1.1, 0.38, 0.45);
    for (let k = 0; k <= 4; k++) fbox('alum', W, BAL[0] + k * (BAL[1] - BAL[0] - 0.05) / 4, BAL[0] + k * (BAL[1] - BAL[0] - 0.05) / 4 + 0.05, LV[4], LV[4] + 1.1, 0.38, 0.45);
    for (let k = 1; k <= 4; k++) fbox('alum', W, BAL[0], BAL[1], LV[4] + k * 0.22, LV[4] + k * 0.22 + 0.025, 0.4, 0.43);
    fplane(glassK('cur', 0.6), W, BAL[0] + 0.1, BAL[1] - 0.1, LV[4] + 0.05, LV[5] - 0.4, -BK - 0.1);
    // plaza in front of the louver wing: two blue picnic tables (photo)
    for (const sc of [L * 0.4, L * 0.62]) {
      const tt = -RCs + 1.6, [pu, pv] = fp(W, sc, tt), gy = Math.max(gAt(pu, pv), F0 - 0.2), Fp = mul(W.Fm, M(sc, 0, tt));
      const pb = (key, x0, x1, y0, y1, t0, t1) => B.add(key, new THREE.BoxGeometry(x1 - x0, y1 - y0, t1 - t0), mul(Fp, M((x0 + x1) / 2, (y0 + y1) / 2, (t0 + t1) / 2)));
      pb('picnic', -0.9, 0.9, gy + 0.72, gy + 0.78, -0.4, 0.4); pb('picnic', -0.9, 0.9, gy + 0.42, gy + 0.46, -1.05, -0.6); pb('picnic', -0.9, 0.9, gy + 0.42, gy + 0.46, 0.6, 1.05);
      for (const q of [-0.7, 0.7]) pb('metal', q - 0.04, q + 0.04, gy, gy + 0.72, -0.35, 0.35);
    }
    // roof of the wing: part of the deck; the north part of the wing between the tower and the wall
    box('dark', UWG + 0.3, 0.3, LV[1], L6, VW0 + 3.7, VW1 - 0.3);
  }
  {
    // the glass stair tower against the gable end: glazed west and north faces, stacked sunshade blades, a louvered cap at the eave
    const [u0, u1, v0, v1] = TW, yt = EV + 0.35, Wt = faceM([u0, v0], [u0, v1]), Nt = faceM([u1, v0], [u0, v0]);
    for (let r = 0; r <= 5; r++) {
      const ya = r === 0 ? F0 + 0.1 : LV[r] + 0.1, yz = (r === 5 ? L7 : LV[r + 1]) - 0.1;
      fplane(glassK('curP', 0.6), Wt, 0.15, Wt.L - 0.15, ya, yz, 0);
      fplane(glassK('curP', 0.6), Nt, 0.1, Nt.L - 0.1, ya, yz, 0);
      // stacked aluminium sunshade blades, three per storey (photos willis_107, wiki_2015), deep on the west face, shallow on the north
      if (r >= 1) for (const k of [0, 1, 2]) { const yy = LV[r] + k * FH / 3; fbox('blade', Wt, -0.12, Wt.L + 0.12, yy - 0.05, yy + 0.04, 0, 0.95); fbox('blade', Nt, 0, Nt.L + 0.12, yy - 0.05, yy + 0.04, 0, 0.45); }
      fbox('blade', Nt, Nt.L / 2 - 0.04, Nt.L / 2 + 0.04, ya, yz, 0, 0.08);
    }
    fbox('blade', Wt, 0.0, 0.15, F0, L7, -0.15, 0.06); fbox('blade', Wt, Wt.L - 0.15, Wt.L, F0, L7, -0.15, 0.06);
    fbox('blade', Wt, Wt.L / 2 - 0.05, Wt.L / 2 + 0.05, F0, L7, -0.05, 0.08);
    box('dark', u0 + 0.3, u1, F0, L7, v0 + 0.3, v1);
    // louvered cap (photo willis_107): vents on the two exposed faces
    const cap = (f) => { const g = new THREE.PlaneGeometry(f.L, yt - L7).translate(f.L / 2, (L7 + yt) / 2, 0.01), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * f.L / 1.6, uv.getY(i) * (yt - L7) / 1.2); B.add('vent', g, f.Fm, { uv: false }); };
    cap(Wt); cap(Nt);
    box('dark', u0 + 0.1, u1, L7, yt - 0.1, v0 + 0.1, v1);
    box('trim', u0 - 0.1, u1, yt, yt + 0.15, v0 - 0.1, v1);
    box('wall', u0, u0 + 0.12, F0 - 0.6, F0 + 0.1, v0, v1);
  }
  await tick();

  // ================================================================ the roof of the five-storey block: decks, sixth-floor rooms, mechanical enclosure
  box('deck', UWG + 0.95, UMECH, L6, L6 + 0.12, VW0 + 3.4, VW1);           // the wing's roof terrace
  box('deck', USW + 0.3, UMECH, L6, L6 + 0.12, VDECK, VS - 0.3);           // observation deck
  box('deck', 0, U6W + 0.05, L6, L6 + 0.12, BD, VW0 + 3.4);                // between the tower and the sixth-floor rooms
  box('dark', 0, 1.15, F0, L6, BD, VW0 + 3.4);
  box('roof', UMECH, UE - 0.3, L6, L6 + 0.08, BD, VS - 0.3);               // membrane roof inside the mechanical screen
  {
    // sixth-floor rooms (seminar room, lounge, the observatory's control room): cream walls, a strip of windows, the lounge opening on the deck
    const u0 = U6W, u1 = UMECH, v0 = BD, v1 = VDECK;
    const Ws = faceM([u0, v0], [u0, v1]), Ss = faceM([u0, v1], [u1, v1]);
    const hw = []; for (const c of bays(Ws.L - 3.4, 4).map((c) => c + 3.4)) { hw.push([c - 0.9, c + 0.9, L6 + 0.9, L6 + 2.9]); fplane(glassK('win3', 0.5), Ws, c - 0.9, c + 0.9, L6 + 0.9, L6 + 2.9, -0.2); }
    wallOpen('wall', Ws, 0, Ws.L, L6, L7, -WT, 0, hw);
    const hs = [[1.0, 12.0, L6 + 0.12, L7 - 0.5], [13.0, Ss.L - 1.0, L6 + 0.9, L7 - 0.9]];
    for (const h of hs) for (const c of bays(h[1] - h[0], Math.round((h[1] - h[0]) / 1.8)).map((c) => c + h[0])) { const w = (h[1] - h[0]) / Math.round((h[1] - h[0]) / 1.8); fplane(glassK('cur', 0.6), Ss, c - w / 2 + 0.04, c + w / 2 - 0.04, h[2], h[3], -0.2); }
    for (let s = 1.0; s <= 12.0 + 1e-3; s += 11 / 6) fbox('bronze', Ss, s - 0.05, s + 0.05, L6 + 0.12, L7 - 0.5, -0.25, -0.1);
    wallOpen('wall', Ss, 0, Ss.L, L6, L7, -WT, 0, hs);
    box('dark', u0 + 0.3, u1 - 0.3, L6, L7, v0, v1 - 0.3);
    // flat roof with a deep overhang over the lounge (the soffit seen at top left of the 2015 roof-deck photo)
    box('trim', u0 - 0.3, u1, L7, L7 + 0.45, v0, v1 + 1.6);
    box('roof', u0, u1 - 0.2, L7 + 0.45, L7 + 0.5, v0 + 0.3, v1 + 1.3);
    box('soffit', u0 - 0.3, u1, L7 - 0.02, L7, v1, v1 + 1.6);
    box('wall', u1 - 11.0, u1 - 3.0, L7 + 0.45, L7 + 2.6, v0 + 2.0, v0 + 8.0);                          // elevator overrun / penthouse (aerial)
    box('trim', u1 - 11.2, u1 - 2.8, L7 + 2.6, L7 + 2.75, v0 + 1.8, v0 + 8.2);
    for (const [cu, cv, w, d, h] of [[7.0, 13.5, 1.6, 1.2, 1.0], [9.0, 13.5, 1.6, 1.2, 1.0], [6.0, 20.5, 2.4, 1.4, 0.8]]) box('metal', cu - w / 2, cu + w / 2, L7 + 0.5, L7 + 0.5 + h, cv - d / 2, cv + d / 2);
  }
  {
    // the mechanical enclosure: a silver-grey louver screen 3.8 m tall, just inside the parapets round the rooftop plant, along the east wall (photos willis_101, _102)
    const u0 = UMECH, u1 = UE - 0.5, v0 = BD + 2.0, v1 = VS - 0.5, yt = L6 + 3.8;
    const scr = (a, b) => { const f = faceM(a, b), g = new THREE.PlaneGeometry(f.L, yt - L6).translate(f.L / 2, (L6 + yt) / 2, 0), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * f.L / 1.6, uv.getY(i) * (yt - L6) / 1.2); B.add('mech', g, f.Fm, { uv: false }); fbox('metal', f, 0, f.L, yt - 0.08, yt, -0.1, 0.02); };
    scr([u1, v1], [u1, v0]); scr([u0, v1], [u1, v1]); scr([u0, v0], [u0, v1]); scr([u1, v0], [u0, v0]);
    for (const [cv, h] of [[15.5, 2.4], [20.5, 2.4], [25.5, 2.2], [31.0, 1.8]]) box('metal', u0 + 1.0, u1 - 1.0, L6 + 0.1, L6 + h, cv - 1.8, cv + 1.8);
    box('dark', u0 + 1.4, u1 - 1.4, L6 + 2.4, L6 + 2.5, 14.0, 23.0);
  }
  await tick();

  // ================================================================ the rooftop observatory: one white dome with an up-and-over shutter, the CDK17 inside
  {
    const [du, dv] = DOME, y0 = L6 + 0.12, r = 2.05, hD = 0.9, plinth = 0.3;
    const AZ = -Math.PI / 2;                                                  // slit open to the west (it faces the camera in the 2015 roof photo)
    const m = M(du, y0, dv, AZ);                                              // local -z of m = slit direction? (rotation so +z' faces the slit)
    const dm = (key, g, mm) => B.add(key, g, mul(m, mm), { uv: false });
    // the raised paver platform round the dome, with a stainless kick edge (photo uas_dome_night), from the parapets to 2.3 m past the dome
    {
      const pu0 = USW + 0.35, pu1 = du + r + 2.3, pv0 = Math.max(VDECK + 1.7, dv - r - 2.3), pv1 = VS - 0.35;
      box('deck', pu0, pu1, y0, y0 + plinth, pv0, pv1);
      box('alum', pu1 - 0.01, pu1 + 0.02, y0 + 0.02, y0 + plinth + 0.01, pv0 - 0.02, pv1); box('alum', pu0, pu1 + 0.02, y0 + 0.02, y0 + plinth + 0.01, pv0 - 0.02, pv0 + 0.01);
    }
    const yb = plinth, SW = 0.5, G = 24;                                     // slit half-width (m); G aluminium gores round the dome
    const OPEN = NIGHT || DUSK;                                               // shutter closed by day (photo astro_rooftop_dome), open at dusk and night
    // the hemisphere in slices across the slit (x = constant): point (x, rho sin th, rho cos th), th = 0 at the front horizon (+z', the
    // slit side), th = pi at the back. The slit (|x| < SW, z > -0.25 r) is left out exactly, so its edges are straight and clean.
    const shell = (rr, parts, { pad = 0 } = {}) => {
      const pos = [], uv = [], idx = [], z0 = -0.25 * rr;
      const thc = (x) => Math.acos(Math.max(-1, Math.min(1, z0 / Math.sqrt(Math.max(1e-6, rr * rr - x * x)))));
      const grid = (xs, thr, nt, back) => {
        const base = pos.length / 3;
        for (const x of xs) {
          const rho = Math.sqrt(Math.max(0, rr * rr - x * x)), [ta, tb] = thr(x);
          for (let j = 0; j <= nt; j++) {
            const th = ta + (tb - ta) * j / nt, y = rho * Math.sin(th), z = rho * Math.cos(th);
            let lon = Math.atan2(x, z); if (back && lon < 0) lon += Math.PI * 2;
            pos.push(x, y, z); uv.push(lon * G / (Math.PI * 2), y / rr);
          }
        }
        for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < nt; j++) {
          const a = base + i * (nt + 1) + j, b2 = a + nt + 1;
          idx.push(a, b2, b2 + 1, a, b2 + 1, a + 1);
        }
      };
      const arcX = (x0, x1, n) => Array.from({ length: n + 1 }, (_, i) => rr * Math.sin(Math.asin(x0 / rr) + (Math.asin(x1 / rr) - Math.asin(x0 / rr)) * i / n));
      const lin = (x0, x1, n) => Array.from({ length: n + 1 }, (_, i) => x0 + (x1 - x0) * i / n);
      if (parts.includes('sides')) { grid(arcX(-rr, -SW, 8), () => [0, Math.PI], 14, false); grid(arcX(SW, rr, 8), () => [0, Math.PI], 14, false); }
      if (parts.includes('back')) grid(lin(-SW, SW, 4), (x) => [thc(x), Math.PI], 6, true);
      if (parts.includes('shutter')) grid(lin(-SW - pad, SW + pad, 2), (x) => OPEN ? [thc(Math.min(Math.abs(x), SW)) + 0.02, Math.min(Math.PI - 0.15, thc(0) + 1.25)] : [0.02, thc(Math.min(Math.abs(x), SW)) + 0.04], 10, true);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
      const nrm = pos.map((v, i) => v / rr); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); return g;
    };
    const drum = (rr, key, seg) => { const g = new THREE.CylinderGeometry(rr, rr, hD, seg, 1, true), u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * G * 0.75, u.getY(i)); dm(key, g, M(0, yb + hD / 2, 0)); };
    drum(r, 'dome', 32); drum(r - 0.03, 'domeIn', 20);
    dm('dome', shell(r, ['sides', 'back']), M(0, yb + hD, 0));
    dm('domeIn', shell(r - 0.03, ['sides', 'back']), M(0, yb + hD, 0));
    dm('dome', shell(r + 0.06, ['shutter'], { pad: 0.08 }), M(0, yb + hD, 0));          // the up-and-over shutter: over the slit by day, slid back at night
    for (const sx of [-1, 1]) {                                               // shutter rails along both edges of the slit, horizon to the back
      const Rr = Math.sqrt(r * r - (SW + 0.1) * (SW + 0.1)) + 0.04;
      dm('alum', new THREE.TorusGeometry(Rr, 0.05, 4, 24, Math.PI * 0.8).rotateY(-Math.PI / 2).translate(sx * (SW + 0.1), 0, 0), M(0, yb + hD, 0));
    }
    dm('alum', new THREE.TorusGeometry(r + 0.02, 0.05, 4, 32).rotateX(Math.PI / 2), M(0, yb + hD, 0));        // base ring of the dome
    dm('dark', new THREE.PlaneGeometry(1.0, hD - 0.1), M(0, yb + hD / 2, r + 0.012));                        // drum door (dark seam)
    dm('alum', new THREE.PlaneGeometry(1.1, hD), M(0, yb + hD / 2, r + 0.006));
    // a dark interior floor
    dm('dark', new THREE.CircleGeometry(r - 0.04, 20).rotateX(-Math.PI / 2), M(0, yb + 0.02, 0));
    // pier and Mathis MI-750 fork mount (white), the PlaneWave CDK17 (black open truss, blue accents), aimed out of the slit
    dm('white', new THREE.CylinderGeometry(0.2, 0.26, 0.5, 12), M(0, yb + 0.25, 0));
    dm('white', new THREE.CylinderGeometry(0.36, 0.36, 0.16, 16), M(0, yb + 0.58, 0));
    dm('white', new THREE.BoxGeometry(1.0, 0.22, 0.55), M(0, yb + 0.76, 0));
    const ax = yb + 1.62, ARM = 0.46;
    for (const sx of [-1, 1]) dm('white', new THREE.BoxGeometry(0.22, 0.95, 0.5), M(sx * (ARM + 0.03), yb + 1.3, 0));
    for (const sx of [-1, 1]) dm('scope', new THREE.CylinderGeometry(0.2, 0.2, 0.12, 14).rotateZ(Math.PI / 2), M(sx * (ARM + 0.08), ax, 0));
    const EL = 0.75;                                                          // elevation of the tube (rad above the horizon), pointing +z' (out of the slit)
    const tm = mul(M(0, ax, 0), new THREE.Matrix4().makeRotationX(Math.PI / 2 - EL));   // tube axis = +y of tm
    const tp = (key, g, mm) => dm(key, g, mul(tm, mm));
    tp('scope', new THREE.CylinderGeometry(0.33, 0.33, 0.42, 16), M(0, -0.32, 0));                     // mirror cell
    tp('scope', new THREE.BoxGeometry(0.74, 0.2, 0.2), M(0, 0, 0));                                     // altitude bearing block
    tp('blue', new THREE.TorusGeometry(0.31, 0.03, 5, 16).rotateX(Math.PI / 2), M(0, 0.0, 0));
    tp('scope', new THREE.TorusGeometry(0.3, 0.045, 5, 16).rotateX(Math.PI / 2), M(0, 1.25, 0));      // upper cage ring
    tp('scope', new THREE.CylinderGeometry(0.3, 0.3, 0.22, 16, 1, true), M(0, 1.36, 0));
    tp('blue', new THREE.TorusGeometry(0.31, 0.025, 5, 16).rotateX(Math.PI / 2), M(0, 1.47, 0));
    for (let k = 0; k < 8; k++) {                                             // eight truss rods (Serrurier pairs)
      const a0 = (Math.floor(k / 2) * Math.PI / 2) + (k % 2 ? 0.32 : -0.32), a1 = Math.floor(k / 2) * Math.PI / 2;
      const p0 = new THREE.Vector3(Math.cos(a0) * 0.3, -0.1, Math.sin(a0) * 0.3), p1 = new THREE.Vector3(Math.cos(a1) * 0.29, 1.25, Math.sin(a1) * 0.29);
      const d = p1.clone().sub(p0), len = d.length(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
      tp('scope', new THREE.CylinderGeometry(0.018, 0.018, len, 5), new THREE.Matrix4().compose(p0.clone().add(p1).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)));
    }
    tp('scope', new THREE.CylinderGeometry(0.11, 0.11, 0.24, 10), M(0, 1.25, 0));                      // secondary mirror holder
    info.dome = [...toWorld(du, dv), y0 + hD];
    info.domeAz = AZ;
  }
  await tick();

  // ================================================================ assemble
  const tris = B.build(mats, bldg);
  if (NIGHT || DUSK) for (const [u, v, y] of lights.slice(0, 2)) { const pl = new THREE.PointLight(0xffd29a, NIGHT ? 12 : 6, 16, 1.6); pl.position.set(u, y, v); bldg.add(pl); }
  root.userData.triangles = Math.round(tris);
  window.__campbellTris = Math.round(tris);
  window.__campbellMs = Math.round(performance.now() - t0);
  console.log('[campbell] triangles ~', Math.round(tris), 'windows', nWin, 'bridge', info.bridge, 'door steps', info.doorSteps, 'build ms', Math.round(performance.now() - t0));
  zbias(root, { doe_trim: 1, doe_alum: 2, doe_bronze: 2, doe_sur: 2, doe_sur6: 2, doe_sign: 3, doe_deck: 1 });
  return root;
}
