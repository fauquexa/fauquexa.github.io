// Sutardja Dai Hall (CITRIS, 2009; SmithGroup with Johnson Fain) - hand-built landmark model.
// From photos (opus/refs/INDEX.md), the Google z20/z21 aerials and OSM way 24024350 (building:levels 7); ground truth in opus/NOTES.md.
// Plan: a 55 x 30 m lab bar along Davis Hall (south) and a 29 m wide north wing up to Hearst Avenue, both on the OSM grid, which is
// turned 15.5 degrees from the map axes. Local frame: origin at the OSM south-west corner, U along the south wall (ENE), V towards
// Davis (SSE), y absolute. The ground falls ~8 m from Hearst (north) to the west and south (floor 1 at grade there).
// Facade: striated tan rainscreen panels; recessed vertical strips of windows over grey louvre panels on the lab floors; a two-storey
// aluminium curtain wall under the eave on the long sides; a west "tower" end with an arcade over the storefront, a balcony and a
// glass corner; monopitch standing-seam roofs with deep eaves and raking gable ends (high side north on the bar, east on the wing);
// a plant well in the bar roof (air handlers, ducts, two big fans) and a louvred penthouse on the wing; the level-2 deck along
// the west face; the A. Richard Newton Bridge from Cory lands in the glass bay at the south-east corner (the bridge is Cory's).
import * as THREE from 'three';
import { Batcher, M, planarPoly } from '../doe/lib.js';
import { envGradient, envNight, rng } from '../doe/tex.js?v=2';
import { panelTex, louvreTex, stripTex, curtainTex, storeTex, roofTex, ribbonTex, paverTex } from './tex.js?v=2';
import { splitTrees } from '../trees/model.js';

// ------------------------------------------------------------------ frame
const E0 = [-74.65, -278.22], UD = [0.96377, -0.26674], VD = [0.26674, 0.96377], TH = Math.atan2(0.26674, 0.96377);
const W = (U, V) => [E0[0] + UD[0] * U + VD[0] * V, E0[1] + UD[1] * U + VD[1] * V];

// outline (local U, V), listed so that (-dV, dU) of each edge points outward
const OUT = [[0, 0], [55.5, 0], [55.5, -7.2], [59.4, -7.2], [59.4, -26.3], [58, -26.3], [58, -30], [57.9, -34], [57.6, -50.7], [54.9, -58.55],
  [44.88, -56.89], [44.77, -56.0], [35.38, -56.63], [35.18, -54.95], [29.26, -55.42], [29.1, -30], [25.8, -30], [0, -30]];
function offsetPoly(poly, d) {
  const n = poly.length, out = [];
  const nrm = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); return [-dz / l, dx / l]; };
  for (let i = 0; i < n; i++) {
    const a = nrm(poly[(i + n - 1) % n], poly[i]), b = nrm(poly[i], poly[(i + 1) % n]), k = d / (1 + a[0] * b[0] + a[1] * b[1]);
    out.push([poly[i][0] + k * (a[0] + b[0]), poly[i][1] + k * (a[1] + b[1])]);
  }
  return out;
}
const toW = (p) => p.map(([U, V]) => W(U, V));
// carve: the outline + 1 m, but only 0.2 m past the south wall, which Davis Hall shares
export const footprint = toW(offsetPoly(OUT, 1.0).map(([U, V]) => [U, Math.min(V, 0.2)]));
export const carveLayers = ['zone', 'props'];
export const carveAboveY = 50.0;
// ------------------------------------------------------------------ the level-3 platform (OSM level 3 = SDH floor 2 = Cory's west door level)
// West: the deck along the west face (storefront under it), the bridge north to the Blum plaza, a stair west to the lower walk,
// and the deck carried on south along Davis Hall's west end to the Grimes plaza's north-west landing (grimes DECK_EDGES "front"),
// three steps down to the plaza (grimes PLAZA_Y = 56.9).
// East ("back"): the deck behind SDH and along Davis Hall's east end (OSM footway 44075198, level 3), the ramp to Cory's west door
// (OSM 44075204), three steps down to a landing beside the Grimes plaza's north-east bump (DECK_EDGES "back"), and the steps up
// to Hearst Avenue and the Cory Hall bus stop (OSM steps 1377317325 and 44075184 with the footway between).
const DY = 57.4, GT = 56.9;                                                // deck level (SDH floor 2); the Grimes plaza (grimes PLAZA_Y)
const RISE = 0.165, TREAD = 0.31, LANDING = 1.5, PERFL = 14;
const nSteps = (h) => Math.max(1, Math.round(h / RISE));
const stairRun = (n) => n * TREAD + Math.max(0, Math.ceil(n / PERFL) - 1) * LANDING;
const DECKS = [                                                            // [U0, U1, V0, V1], top y
  { r: [-6.6, 0.45, -30.6, 24.0], y: DY },                                 // west deck, on along Davis's west end
  { r: [-7.0, -6.6, -0.6, 24.0], y: DY },                                  // ...widened onto Davis's rubble retaining wall (davis u -7)
  { r: [-6.6, -3.0, -40.4, -30.6], y: DY },                                // bridge north (OSM 262173801)
  { r: [55.5, 67.0, -7.2, 0.0], y: DY },                                   // back deck under the Newton bridge
  { r: [59.4, 67.0, -17.4, -7.2], y: DY },                                 // back deck along SDH's east face
  { r: [63.3, 67.0, 0.0, 30.1], y: DY },                                   // back deck along Davis's east end
  { r: [63.0, 67.0, 30.1 + stairRun(nSteps(DY - GT)), 39.0], y: GT },      // landing beside the Grimes plaza's NE bump
];
const STAIRS = [                                                           // top edge: across [a0, a1] at s0 along axis, going dir
  { axis: 'V', a0: -5.25, a1: 0.24, s0: 24.05, dir: 1, yTop: DY, yBot: GT },              // west: down to the Grimes NW landing
  { axis: 'V', a0: 63.3, a1: 67.0, s0: 30.1, dir: 1, yTop: DY, yBot: GT },                // east: down to the landing
  { axis: 'V', a0: -6.6, a1: -3.0, s0: -40.4, dir: -1, yTop: DY, yBot: 'ground' },        // bridge end, down to the walk
  { axis: 'U', a0: -21.0, a1: -17.6, s0: -6.6, dir: -1, yTop: DY, yBot: 'ground' },       // west deck, down to the lower walk
  { axis: 'V', a0: 62.4, a1: 65.4, s0: -32.3, dir: 1, yTop: 'ground', yBot: DY, run: 14.9, site: true },   // up towards Hearst
  { axis: 'V', a0: 62.4, a1: 65.4, s0: -55.6, dir: 1, yTop: 'ground', yBot: 'groundEnd', run: 19.6, site: true },   // to Hearst / bus stop
];
const TERR = [];
const RAMPS = [{ r: [67.0, 72.2, -16.1, -12.9], axis: 'U' }];             // to Cory's west door (deck level -> ground)
const rectP = ([U0, U1, V0, V1], m = 0) => [[U0 - m, V0 - m], [U1 + m, V0 - m], [U1 + m, V1 + m], [U0 - m, V1 + m]];
const stairRect = (st, run) => { const e = st.s0 + st.dir * run, b0 = Math.min(st.s0, e), b1 = Math.max(st.s0, e); return st.axis === 'V' ? [st.a0, st.a1, b0, b1] : [b0, b1, st.a0, st.a1]; };
const STAIR_RECTS = STAIRS.map((st) => stairRect(st, st.run || stairRun(nSteps(typeof st.yBot === 'number' ? st.yTop - st.yBot : 5.0))));
const PLAT = [...DECKS.map((d) => d.r), ...TERR.map((d) => d.r), ...STAIR_RECTS, ...RAMPS.map((d) => d.r), [62.4, 65.4, -36.0, -32.3]];
export const carveRegions = [
  { poly: footprint, aboveY: 50.0, layers: ['site'] },
  { poly: toW(offsetPoly(OUT, 2.6).map(([U, V]) => [U, Math.min(V, 0.2)])), aboveY: 80.0, layers: ['zone'] },   // old block top band
  ...DECKS.map((d) => ({ poly: toW(rectP(d.r, 0.2)), aboveY: d.y - 1.2, layers: ['zone', 'props', 'site'] })),
  ...TERR.map((d) => ({ poly: toW(rectP(d.r, 0.1)), aboveY: 52.0, layers: ['props', 'site'] })),
  ...STAIR_RECTS.map((r, i) => ({ poly: toW(rectP(r, 0.2)), aboveY: STAIRS[i].site ? 56.6 : 52.0, layers: ['props', 'site'] })),
  ...RAMPS.map((d) => ({ poly: toW(rectP(d.r, 0.1)), aboveY: 56.0, layers: ['props', 'site'] })),
  { poly: toW(rectP([62.4, 65.4, -36.0, -32.3], 0.2)), aboveY: 59.5, layers: ['props', 'site'] },
];

// ------------------------------------------------------------------ heights (absolute; see NOTES.md)
const L1 = 53.4, L2 = 57.4, FH = 4.17, LV = (k) => L2 + (k - 2) * FH;      // floor k (k >= 2): 57.4, 61.57, 65.73, 69.9, 74.07, 78.23
const EAVE = 82.4, HIGH = 89.4, RISE_N = 5.0;
const yBar = (V) => EAVE + (-V / 30) * (HIGH - EAVE);                     // bar roof: monopitch, high side north (V = -30)
const yN = (U) => EAVE + (U - 29.1) / 28.9 * RISE_N;                     // north block roof: monopitch, high side east
const MID = 74.9, BRIDGE_DECK = 69.9;                                    // middle roof parapet; Cory's Newton bridge deck

// ------------------------------------------------------------------ trees: hide old trees that clip the building or the deck
const inPoly = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const segDist = (p, x, z) => { let m = 1e9; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); m = Math.min(m, Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz)); } return m; };
const SOLIDW = toW(offsetPoly(OUT, 0.3)), EAVEW = toW(offsetPoly(OUT, 1.6)), PLATW = PLAT.map((r) => toW(rectP(r, 0.3)));
function clipping(treesRoot, margin = 0.4) {
  const xs = SOLIDW.map((p) => p[0]), zs = SOLIDW.map((p) => p[1]);
  const box = [Math.min(...xs) - 22, Math.max(...xs) + 22, Math.min(...zs) - 22, Math.max(...zs) + 22];
  const { meshes, trees } = splitTrees(treesRoot, box), bad = [];
  for (const t of trees) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, y1 = -1e9;
    for (const { mesh, id } of t.parts) { const s = mesh.comps.get(id); x0 = Math.min(x0, s.mn[0]); x1 = Math.max(x1, s.mx[0]); z0 = Math.min(z0, s.mn[2]); z1 = Math.max(z1, s.mx[2]); y1 = Math.max(y1, s.mx[1]); }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, r = Math.max(x1 - x0, z1 - z0) / 2 * 0.9;
    if (!isFinite(r) || cx < box[0] || cx > box[1] || cz < box[2] || cz > box[3]) continue;
    const hit = inPoly(SOLIDW, cx, cz) || segDist(SOLIDW, cx, cz) < r + margin || (y1 > EAVE - 1 && segDist(EAVEW, cx, cz) < r + margin)
      || PLATW.some((P) => inPoly(P, t.x, t.z) || (y1 > L2 && (inPoly(P, cx, cz) || segDist(P, cx, cz) < r * 0.6))) || inPoly(SOLIDW, t.x, t.z);
    if (hit) bad.push(t);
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
  window.__sdhTrees = { before: first.bad.length, after, at: first.bad.map((t) => [+t.x.toFixed(1), +t.z.toFixed(1)]) };
  return first.bad.length;
}

// ------------------------------------------------------------------ build
export async function build(THREE_, ctx) {
  const T = ctx.time || 'day', NIGHT = T === 'night', DUSK = T === 'dusk';
  const root = new THREE.Group(); root.name = 'sutardjadai';
  const bl = new THREE.Group(); bl.position.set(E0[0], 0, E0[1]); bl.rotation.y = TH; root.add(bl);
  const B = new Batcher(), R = rng(2009);
  const gL = (U, V) => ctx.sampleGround(...W(U, V));

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const LIFT = NIGHT ? 0 : DUSK ? 0.1 : 0.28;
  const tex = (t, ru, rv = ru) => { t.repeat.set(ru, rv); return t; };
  const mats = {
    panel: std({ map: tex(panelTex(), 1 / 4), roughness: 0.9, emissive: 0x3a2c22, emissiveIntensity: LIFT }),
    louvre: std({ map: tex(louvreTex(), 1 / 1.2), roughness: 0.6, metalness: 0.2, emissive: 0x3a3a36, emissiveIntensity: LIFT }),
    roof: std({ map: tex(roofTex(), 1 / 4), roughness: 0.55, metalness: 0.35, envMap: env, envMapIntensity: 0.35, side: THREE.DoubleSide, emissive: 0x3a3c3c, emissiveIntensity: LIFT }),
    fascia: std({ color: 0xc9cbc8, roughness: 0.45, metalness: 0.4, envMap: env, envMapIntensity: 0.4, side: THREE.DoubleSide, emissive: 0x404040, emissiveIntensity: LIFT }),
    soffit: std({ color: 0xd4d0c6, roughness: 0.8, side: THREE.DoubleSide, emissive: 0x444038, emissiveIntensity: LIFT }),
    flat: std({ color: 0xb4b2ac, roughness: 0.95, emissive: 0x3a3a38, emissiveIntensity: LIFT }),
    green: std({ color: 0x5b5243, roughness: 1.0, emissive: 0x2a2620, emissiveIntensity: LIFT }),
    conc: std({ color: 0xc8c4ba, roughness: 0.92, emissive: 0x444038, emissiveIntensity: LIFT }),
    paver: std({ map: tex(paverTex(), 1 / 2.4), roughness: 0.9, emissive: 0x444038, emissiveIntensity: LIFT }),
    frame: std({ color: 0x8d9192, roughness: 0.45, metalness: 0.5, envMap: env, envMapIntensity: 0.4 }),
    alum: std({ color: 0xb8bcbd, roughness: 0.35, metalness: 0.6, envMap: env, envMapIntensity: 0.5, emissive: 0x3a3a3a, emissiveIntensity: LIFT * 0.6 }),
    steel: std({ color: 0x6f7376, roughness: 0.5, metalness: 0.55, envMap: env, envMapIntensity: 0.4 }),
    plant: std({ color: 0xc2c4c2, roughness: 0.5, metalness: 0.4, envMap: env, envMapIntensity: 0.3, emissive: 0x3a3a3a, emissiveIntensity: LIFT }),
    fan: std({ color: 0x3b3e40, roughness: 0.6, metalness: 0.4 }),
    dark: std({ color: 0x1c1b19, roughness: 0.95 }),
    door: std({ color: 0x5a5f61, roughness: 0.6, metalness: 0.4 }),
    railglass: std({ color: 0xcfe0e6, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.35, envMap: env, envMapIntensity: 0.6, depthWrite: false }),
  };
  const EI = NIGHT ? 1.4 : DUSK ? 1.0 : 0.0;
  const gmat = (name, mk, lit) => {
    const key = name + (lit ? '_on' : '_off');
    if (!mats[key]) mats[key] = std({ map: mk(false), color: 0xffffff, metalness: 0.2, roughness: 0.22, envMap: env, envMapIntensity: 0.4,
      emissive: lit && EI > 0 ? 0xffffff : 0x000000, emissiveMap: lit && EI > 0 ? mk(true) : null, emissiveIntensity: lit ? EI : 0 });
    return key;
  };
  const PLIT = NIGHT ? 0.55 : DUSK ? 0.4 : 0;
  const K = {
    strip: () => gmat('strip', (lit) => stripTex({ lit, seed: lit ? 9 : 3 }), R() < PLIT),
    band: () => gmat('band', (lit) => curtainTex({ lit }), R() < PLIT),
    store: () => gmat('store', (lit) => storeTex({ lit }), R() < (NIGHT || DUSK ? 0.85 : 0)),
    rib: () => gmat('rib', (lit) => ribbonTex({ lit }), R() < PLIT),
  };

  // ---------------------------------------------------------------- edge frames (s along, y up, t outward) in the local frame
  const frame = (a, b) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), d = [dx / L, dz / L], n = [-d[1], d[0]];
    const Fm = new THREE.Matrix4().makeBasis(new THREE.Vector3(d[0], 0, d[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(n[0], 0, n[1])).setPosition(a[0], 0, a[1]);
    const at = (s, t = 0) => [a[0] + d[0] * s + n[0] * t, a[1] + d[1] * s + n[1] * t];
    let gmin = 1e9, gmax = -1e9;
    for (let k = 0; k <= 8; k++) { const g = gL(...at(L * k / 8, 0.6)); gmin = Math.min(gmin, g); gmax = Math.max(gmax, g); }
    return { a, b, L, d, n, Fm, at, gmin, gmax, holes: [] };
  };
  const mul = (A, Bm) => new THREE.Matrix4().multiplyMatrices(A, Bm);
  const ebox = (key, F, s0, s1, y0, y1, t0, t1) => { if (s1 - s0 < 1e-3 || y1 - y0 < 1e-3 || t1 - t0 < 1e-3) return; B.add(key, new THREE.BoxGeometry(s1 - s0, y1 - y0, t1 - t0), mul(F.Fm, M((s0 + s1) / 2, (y0 + y1) / 2, (t0 + t1) / 2)), { uvScale: 1 }); };
  function plane(key, F, s0, s1, y0, y1, t, ru = 1, rv = 1) {    // a textured plane facing outward, the texture tiled ru x rv times
    const g = new THREE.PlaneGeometry(s1 - s0, y1 - y0).translate((s0 + s1) / 2, (y0 + y1) / 2, t);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * ru, uv.getY(i) * rv);
    B.add(key, g, F.Fm, { uv: false });
  }
  function wallOpen(key, F, s0, s1, y0, y1, t0, t1, holes) {
    const ys = [...new Set([y0, y1, ...holes.flatMap((h) => [h[2], h[3]])])].filter((y) => y >= y0 - 1e-6 && y <= y1 + 1e-6).sort((p, q) => p - q);
    for (let i = 0; i < ys.length - 1; i++) {
      const ya = ys[i], yb = ys[i + 1], ym = (ya + yb) / 2;
      const cut = holes.filter((h) => h[2] < ym && h[3] > ym).sort((p, q) => p[0] - q[0]);
      let s = s0;
      for (const h of cut) { if (h[0] > s + 1e-3) ebox(key, F, s, h[0], ya, yb, t0, t1); s = Math.max(s, h[1]); }
      if (s1 > s + 1e-3) ebox(key, F, s, s1, ya, yb, t0, t1);
    }
  }
  function trapTop(key, F, s0, s1, yb, ya0, ya1, t0, t1) {       // wall piece from yb up to a sloped top (ya0 at s0, ya1 at s1)
    if (Math.max(ya0, ya1) - yb < 0.02) return;
    const sh = new THREE.Shape([new THREE.Vector2(s0, yb), new THREE.Vector2(s1, yb), new THREE.Vector2(s1, Math.max(ya1, yb + 0.01)), new THREE.Vector2(s0, Math.max(ya0, yb + 0.01))]);
    B.add(key, new THREE.ExtrudeGeometry(sh, { depth: t1 - t0, bevelEnabled: false }).translate(0, 0, t0), F.Fm, { uvScale: 1 });
  }
  const WT = 0.5, REC = 0.32;
  // window programs: each adds a hole and what fills it
  function strips(F, centres, k0, k1, w = 1.9) {                   // window-over-louvre strips, floors k0..k1 (inclusive)
    for (const c of centres) {
      F.holes.push([c - w / 2, c + w / 2, LV(k0) + 0.1, LV(k1 + 1) - 0.1]);
      for (let k = k0; k <= k1; k++) {
        plane(K.strip(), F, c - w / 2, c + w / 2, LV(k) + (k === k0 ? 0.1 : 0), LV(k + 1) - (k === k1 ? 0.1 : 0), -REC, 1, (FH - (k === k0 ? 0.1 : 0) - (k === k1 ? 0.1 : 0)) / FH);
        const yw0 = LV(k) + 0.40 * FH + 0.03, yw1 = LV(k) + 0.96 * FH, s0 = c - w / 2, s1 = c + w / 2, t0 = -REC, t1 = -REC + 0.07;
        ebox('frame', F, s0, s0 + 0.07, yw0, yw1, t0, t1); ebox('frame', F, s1 - 0.07, s1, yw0, yw1, t0, t1);       // jambs
        ebox('frame', F, s0, s1, yw1 - 0.07, yw1, t0, t1); ebox('frame', F, c - 0.035, c + 0.035, yw0, yw1, t0, t1);   // head, mullion
        ebox('frame', F, s0, s1, yw0 + (yw1 - yw0) * 0.7 - 0.03, yw0 + (yw1 - yw0) * 0.7 + 0.03, t0, t1);            // transom
        ebox('alum', F, s0 - 0.02, s1 + 0.02, yw0 - 0.06, yw0 + 0.01, t0, -0.02);                                   // sill
        for (let y = LV(k) + (k === k0 ? 0.2 : 0.1); y < yw0 - 0.12; y += 0.16) ebox('louvre', F, s0 + 0.02, s1 - 0.02, y, y + 0.035, t0, t0 + 0.13);   // blades
      }
      ebox('alum', F, c - w / 2 - 0.05, c + w / 2 + 0.05, LV(k1 + 1) - 0.14, LV(k1 + 1) - 0.06, -0.05, 0.4);   // sunshade blade at the head
    }
  }
  function band(F, s0, s1, y0, y1, posts = 6, rec = REC + 0.1) {  // curtain wall between posts
    F.holes.push([s0, s1, y0, y1]);
    const n = Math.max(1, Math.round((s1 - s0) / posts)), w = (s1 - s0) / n;
    for (let i = 0; i < n; i++) {
      const a = s0 + i * w, b = a + w;
      for (let y = y0; y < y1 - 0.05; y += FH) {
        const yt = Math.min(y + FH, y1); plane(K.band(), F, a, b, y, yt, -rec, w / 2, (yt - y) / FH);
        ebox('alum', F, a, b, yt - 0.08, yt, -rec, -rec + 0.12);                                                    // transom at the slab
        ebox('alum', F, a, b, y + (yt - y) * 0.3 - 0.03, y + (yt - y) * 0.3 + 0.03, -rec, -rec + 0.08);
        for (let m = 1; m < Math.round(w / 1.0); m++) { const q = a + w * m / Math.round(w / 1.0); ebox('alum', F, q - 0.03, q + 0.03, y, yt, -rec, -rec + 0.09); }
      }
      if (i > 0) ebox('alum', F, a - 0.16, a + 0.16, y0, y1, -rec, 0.12);
    }
  }
  function store(F, s0, s1, y0, y1, rec = 1.0) {
    F.holes.push([s0, s1, y0, y1]);
    const n = Math.max(1, Math.round((s1 - s0) / 3));
    for (let i = 0; i < n; i++) plane(K.store(), F, s0 + (s1 - s0) * i / n, s0 + (s1 - s0) * (i + 1) / n, y0, y1, -rec, 1, 1);
    ebox('dark', F, s0, s1, y1 - 0.02, y1, -rec, 0.0);              // soffit of the recess
    if (rec > WT) { ebox('panel', F, s0 - 0.01, s0 + 0.01, y0, y1, -rec, -WT); ebox('panel', F, s1 - 0.01, s1 + 0.01, y0, y1, -rec, -WT); }
  }
  function ribbon(F, s0, s1, y0, y1) { F.holes.push([s0, s1, y0, y1]); const n = Math.max(1, Math.round((s1 - s0) / 3)); for (let i = 0; i < n; i++) plane(K.rib(), F, s0 + (s1 - s0) * i / n, s0 + (s1 - s0) * (i + 1) / n, y0, y1, -REC, 1, 1); }
  function punched(F, c, y0, y1, w = 0.9) { F.holes.push([c - w / 2, c + w / 2, y0, y1]); plane(K.rib(), F, c - w / 2, c + w / 2, y0, y1, -REC, 0.4, 0.6); }
  const wall = (F, top, s0 = 0, s1 = F.L) => wallOpen('panel', F, s0, s1, F.gmin - 0.6, top, -WT, 0, F.holes);
  const range = (a, b, step) => { const r = []; for (let x = a; x <= b + 1e-6; x += step) r.push(x); return r; };

  // ---------------------------------------------------------------- the level-3 platform (see DECKS / STAIRS / RAMPS above)
  function buildPlatform() {
    const bxA = (k, along, l0, l1, y0, y1, c0, c1) => (along === 'U' ? B.box(k, l0, y0, c0, l1, y1, c1) : B.box(k, c0, y0, l0, c1, y1, l1));
    // a guard rail along an axis-aligned edge: slab-edge fascia, glass infill, posts, a steel top rail. out = +1/-1 on the fixed axis
    function railLine(along, l0, l1, c, out, y, { fascia = true, h = 1.07 } = {}) {
      const C = (d0, d1) => [Math.min(c + out * d0, c + out * d1), Math.max(c + out * d0, c + out * d1)];
      if (fascia) bxA('fascia', along, l0, l1, y - 0.55, y + 0.05, ...C(0.0, 0.05));
      bxA('railglass', along, l0, l1, y + 0.08, y + h - 0.1, ...C(-0.13, -0.11));
      bxA('steel', along, l0, l1, y + h - 0.06, y + h, ...C(-0.16, -0.08));
      bxA('steel', along, l0, l1, y + 0.02, y + 0.08, ...C(-0.15, -0.09));
      const n = Math.max(1, Math.round((l1 - l0) / 1.5));
      for (let i = 0; i <= n; i++) { const q = l0 + (l1 - l0) * i / n; bxA('steel', along, q - 0.03, q + 0.03, y, y + h, ...C(-0.15, -0.09)); }
    }
    // a sloped tube from (s0, y0) to (s1, y1) along an axis at the across coordinate c
    function tube(along, s0, y0, s1, y1, c, r = 0.025) {
      const run = s1 - s0, dy = y1 - y0, L = Math.hypot(run, dy), a = Math.atan2(dy, Math.abs(run));
      const g = new THREE.BoxGeometry(L, r * 2, r * 2), sg = Math.sign(run) || 1;
      const ry = along === 'U' ? (sg > 0 ? 0 : Math.PI) : (sg > 0 ? -Math.PI / 2 : Math.PI / 2);
      const mx = (s0 + s1) / 2, my = (y0 + y1) / 2;
      B.add('steel', g, along === 'U' ? M(mx, my, c, ry, 1, 1, 1, 0, a) : M(c, my, mx, ry, 1, 1, 1, 0, a), { uvScale: 1 });
    }
    function slab([U0, U1, V0, V1], y, toGround = false) {
      let y0 = y - 0.5;
      if (toGround) { let g = 1e9; for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) g = Math.min(g, gL(U0 + (U1 - U0) * i / 4, V0 + (V1 - V0) * j / 4)); y0 = Math.min(y0, g - 0.3); }
      B.box('conc', U0, y0, V0, U1, y - 0.05, V1);
      B.box('paver', U0, y - 0.05, V0, U1, y, V1);
    }
    const col = (U, V, y) => { const g = gL(U, V); if (y - 0.5 - g < 0.6) return; B.add('conc', new THREE.CylinderGeometry(0.26, 0.26, 1, 14), M(U, (g - 0.4 + y - 0.5) / 2, V, 0, 1, y - 0.5 - g + 0.4, 1)); B.box('conc', U - 0.45, y - 0.75, V - 0.45, U + 0.45, y - 0.5, V + 0.45); };
    for (const d of DECKS) slab(d.r, d.y);
    for (const d of TERR) slab(d.r, d.y, true);
    // stairs: n risers of <= 16.5 cm, 31 cm treads, a 1.5 m landing every 14 (or evenly spread treads where OSM gives the run)
    const info = [];
    for (const st of STAIRS) {
      const A = st.axis, d = st.dir, mid = (st.a0 + st.a1) / 2, other = A === 'V' ? 'U' : 'V';
      const P = (s) => (A === 'V' ? [mid, s] : [s, mid]);
      const gAt = (s) => gL(...P(s));
      const yTop = st.yTop === 'ground' ? gAt(st.s0) : st.yTop;
      let yBot, n, run;
      if (st.run) { run = st.run; yBot = st.yBot === 'groundEnd' ? gAt(st.s0 + d * run) : st.yBot; n = nSteps(Math.abs(yTop - yBot)); }
      else if (st.yBot === 'ground') { yBot = gAt(st.s0 + d * 4); for (let k = 0; k < 5; k++) { n = nSteps(yTop - yBot); run = stairRun(n); yBot = gAt(st.s0 + d * (run + 0.4)); } n = nSteps(yTop - yBot); run = stairRun(n); }
      else { yBot = st.yBot; n = nSteps(yTop - yBot); run = stairRun(n); }
      const rise = (yTop - yBot) / n, tr = st.run ? run / n : TREAD;
      let base = Math.min(yTop, yBot) - 0.4;
      for (let k = 0; k <= 8; k++) base = Math.min(base, gAt(st.s0 + d * run * k / 8) - 0.4);
      let s = st.s0; const pts = [[s, yTop]];
      for (let i = 1; i <= n; i++) {
        const len = tr + (!st.run && i % PERFL === 0 && i < n ? LANDING : 0), yT = yTop - rise * i;
        const s1 = s + d * len, l0 = Math.min(s, s1), l1 = Math.max(s, s1);
        bxA('conc', A, l0, l1, base, yT - 0.04, st.a0, st.a1);
        bxA('paver', A, l0, l1, yT - 0.04, yT, st.a0, st.a1);
        bxA('fascia', A, d > 0 ? l0 : l1 - 0.04, d > 0 ? l0 + 0.04 : l1, yT - 0.05, yT - 0.01, st.a0 + 0.02, st.a1 - 0.02);   // nosing strip
        pts.push([s + d * tr * 0.5, yT]);
        if (len > tr) pts.push([s1 - d * tr * 0.5, yT]);
        s = s1;
      }
      // handrails: both sides (and the middle of the wide stairs), on posts
      const across = [st.a0 + 0.12, st.a1 - 0.12]; if (st.a1 - st.a0 > 5) across.push(mid);
      for (const c of across) {
        for (let k = 0; k < pts.length - 1; k++) tube(A, pts[k][0], pts[k][1] + 0.9, pts[k + 1][0], pts[k + 1][1] + 0.9, c);
        for (let k = 0; k < pts.length; k += 3) { const [q, y] = pts[k]; bxA('steel', A, q - 0.03, q + 0.03, y, y + 0.9, c - 0.03, c + 0.03); }
      }
      info.push([st.s0, +yTop.toFixed(2), +yBot.toFixed(2), n, +run.toFixed(2)]);
    }
    // the ramp to Cory's west door
    for (const rp of RAMPS) {
      const [U0, U1, V0, V1] = rp.r, yA = DY, yB = gL(U1 + 0.3, (V0 + V1) / 2) + 0.03, run = U1 - U0, a = Math.atan2(yB - yA, run), L = Math.hypot(run, yB - yA);
      B.add('paver', new THREE.BoxGeometry(L, 0.3, V1 - V0), M((U0 + U1) / 2, (yA + yB) / 2 - 0.15, (V0 + V1) / 2, 0, 1, 1, 1, 0, a), { uvScale: 1 });
      const g = Math.min(gL(U0, V0), gL(U0, V1));
      if (Math.min(yA, yB) - 0.3 > g) B.box('conc', U0, g - 0.3, V0, U1, Math.min(yA, yB) - 0.28, V1);
      for (const c of [V0 + 0.1, V1 - 0.1]) tube('U', U0, yA + 0.9, U1, yB + 0.9, c);
    }
    // guard rails on the open deck edges
    railLine('V', -30.6, -21.0, -6.6, -1, DY); railLine('V', -17.6, -0.6, -6.6, -1, DY); railLine('V', -0.6, 24.0, -7.0, -1, DY); railLine('U', -7.0, -6.6, -0.6, -1, DY);   // west deck, west edge (stair gap; on Davis's wall south of V -0.6)
    railLine('U', -7.0, -5.25, 24.0, 1, DY);                                                    // west deck, beside the steps
    railLine('U', -3.0, 0.45, -30.6, -1, DY);                                                   // west deck, north edge
    railLine('V', -40.4, -30.6, -6.6, -1, DY); railLine('V', -40.4, -30.6, -3.0, 1, DY);        // bridge north
    railLine('V', -12.9, 30.1, 67.0, 1, DY);                                                    // back deck, east edge (ramp gap)
    railLine('V', DECKS.find((d) => d.y === GT).r[2], 39.0, 67.0, 1, GT); railLine('U', 63.6, 67.0, 39.0, 1, GT);   // the low landing
    railLine('U', 59.4, 62.4, -17.4, -1, DY, { fascia: false }); railLine('U', 65.4, 67.0, -17.4, -1, DY, { fascia: false });
    // columns under the elevated decks
    for (const V of [-27, -21.5, -15, -9, -3]) col(-6.0, V, DY);                               // (south of V -0.6 the deck rests on Davis's wall)
    for (const V of [-33.5, -38.5]) col(-4.8, V, DY);
    for (const V of [-10, -4, 2, 8, 14, 20, 26]) col(66.4, V, DY);
    for (const V of [33, 38.3]) col(66.4, V, GT);
    for (const U of [56.4, 60.2]) col(U, -3.6, DY);
    window.__sdhStairs = info;
  }

  // ---------------------------------------------------------------- the bar: south face (towards Davis Hall)
  const P = (i) => OUT[i];
  {
    const F = frame(P(0), P(1));                                       // U 0 -> 55.5
    strips(F, range(3.0, 53.0, 3.3).filter((c) => c > 10.5), 2, 5);
    for (const c of [3.2, 7.2]) for (let k = 2; k <= 5; k++) punched(F, c, LV(k) + 1.6, LV(k) + 3.0);
    band(F, 10.0, 54.8, LV(6) + 0.1, EAVE - 0.4, 6.2);
    ribbon(F, 1.2, 9.0, LV(7) + 0.8, EAVE - 0.6);
    for (let k = 6; k <= 6; k++) for (const c of [3.2, 7.2]) punched(F, c, LV(k) + 1.2, LV(k) + 3.2, 1.2);
    wall(F, EAVE);
  }
  // east end: the glass bay where the Newton bridge lands (U = 55.5), the notch, the east gable (U = 59.4)
  {
    const F = frame(P(1), P(2));                                       // V 0 -> -7.2, facing east
    band(F, 0.4, 6.8, L2, EAVE - 0.3, 3.4, 0.6);
    F.holes.push([4.3, 6.3, BRIDGE_DECK, BRIDGE_DECK + 2.6]);
    plane('door', F, 4.3, 6.3, BRIDGE_DECK, BRIDGE_DECK + 2.6, -0.2);
    wall(F, EAVE); trapTop('panel', F, 0, F.L, EAVE, yBar(0), yBar(-7.2), -WT, 0);
    const G2 = frame(P(2), P(3));                                      // the notch, facing south
    strips(G2, [1.95], 2, 5, 1.6); wall(G2, EAVE); trapTop('panel', G2, 0, G2.L, EAVE, yBar(-7.2), yBar(-7.2), -WT, 0);
    const F3 = frame(P(3), P(4));                                      // V -7.2 -> -26.3
    strips(F3, [2.6, 5.9, 9.2, 12.5, 15.8], 2, 5);
    F3.holes.push([6.95, 8.15, L2, L2 + 2.7]); plane('door', F3, 6.95, 8.15, L2, L2 + 2.7, -0.25); ebox('fascia', F3, 6.4, 8.7, L2 + 2.9, L2 + 3.15, 0, 1.6);   // east door (OSM 44075204)
    band(F3, 1.0, 18.2, LV(6) + 0.1, EAVE - 0.4, 6);
    ribbon(F3, 4.0, 15.0, EAVE + 0.5, EAVE + 2.3);
    wall(F3, EAVE); trapTop('panel', F3, 0, F3.L, EAVE, yBar(-7.2), yBar(-26.3), -WT, 0);
    const F4 = frame(P(4), P(5)); wall(F4, yBar(-26.3)); trapTop('panel', F4, 0, F4.L, EAVE, yBar(-26.3), yBar(-26.3), -WT, 0);
    const F5 = frame(P(5), P(6)); wall(F5, EAVE); trapTop('panel', F5, 0, F5.L, EAVE, yBar(-26.3), yBar(-30), -WT, 0);
  }
  // north face of the bar (U 25.8 -> 0), the glass slot at the inner corner (entrance), the west tower bay at U 0..9
  {
    const F = frame(P(16), P(17));                                      // s = 25.8 - U
    store(F, 9.6, 24.6, L1 + 0.2, L2 - 0.5, 0.9);
    strips(F, [1.9, 5.2, 8.5, 11.8, 15.1], 2, 5);
    strips(F, [19.3, 22.8], 2, 6, 1.6);
    band(F, 0.3, 16.6, LV(6) + 0.1, EAVE, 4.1);
    F.holes.push([0.3, 16.6, EAVE + 0.25, HIGH - 0.7]); plane('louvre', F, 0.3, 16.6, EAVE + 0.25, HIGH - 0.7, -REC, 14, 4);
    ribbon(F, 17.6, 24.8, LV(7) + 0.7, LV(7) + 3.0);
    wall(F, HIGH);
    // canopy over the storefront (thick fascia band on a round column)
    ebox('fascia', F, 11.5, 24.4, L2 - 0.15, L2 + 0.75, 0, 3.4);
    ebox('soffit', F, 11.6, 24.3, L2 - 0.2, L2 - 0.15, 0, 3.3);
    B.add('alum', new THREE.CylinderGeometry(0.16, 0.16, 1, 12), mul(F.Fm, M(12.6, (gL(...F.at(12.6, 3.0)) + L2) / 2 - 0.2, 3.0, 0, 1, L2 - gL(...F.at(12.6, 3.0)) + 0.4, 1)));
    const S = frame(P(15), P(16));                                      // glass slot U 29.1 -> 25.8, facing north
    band(S, 0.1, S.L - 0.1, L2, HIGH - 1.1, 3.3, 0.5);
    S.holes.push([0.9, 2.5, L2, L2 + 2.6]); plane('door', S, 0.9, 2.5, L2, L2 + 2.6, -0.35);
    wall(S, HIGH);
    ebox('fascia', S, -0.3, S.L + 0.3, L2 + 2.9, L2 + 3.2, 0, 2.2);   // entrance canopy
  }
  // west face: storefront under the deck, arcade on the deck, three lab floors, balcony + glass corner, ribbon window, gable
  {
    const F = frame(P(17), P(0));                                       // V -30 -> 0, s = V + 30
    store(F, 0.6, 29.4, L1 + 0.1, L2 - 0.5, 1.2);
    // arcade: square piers at the face, glass 2.8 m back
    F.holes.push([0.8, 29.2, L2, LV(3) - 0.2]);
    ebox('dark', F, 0.8, 29.2, LV(3) - 0.22, LV(3) - 0.2, -2.8, 0);
    ebox('panel', F, 0.8, 0.82, L2, LV(3) - 0.2, -2.8, -WT); ebox('panel', F, 29.18, 29.2, L2, LV(3) - 0.2, -2.8, -WT);
    for (let i = 0; i < 9; i++) { const a = 0.8 + i * 3.175, b = a + 3.175; plane(K.store(), F, a, b, L2, LV(3) - 0.2, -2.8, 1, 1); }
    for (let i = 1; i < 9; i++) { const c = 0.8 + i * 3.175; ebox('panel', F, c - 0.55, c + 0.55, L2, LV(3) - 0.2, -1.1, 0); }
    strips(F, [12.6, 15.9, 19.2], 3, 6);
    band(F, 24.4, 29.6, LV(3) - 0.1, EAVE - 0.3, 2.6, 0.6);
    strips(F, [22.5], 3, 6, 1.5);
    for (let k = 3; k <= 5; k++) punched(F, 8.6, LV(k) + 1.5, LV(k) + 2.7, 0.95);
    // the glass corner on floor 7 (north third), set back behind a rail
    band(F, 0.3, 9.7, LV(7) + 0.02, EAVE + 0.1, 3.2, 1.6);
    ebox('dark', F, 0.3, 9.7, LV(7) - 0.05, LV(7) + 0.02, -1.6, 0); ebox('soffit', F, 0.3, 9.7, EAVE + 0.1, EAVE + 0.12, -1.6, 0);
    ebox('panel', F, 0.3, 0.35, LV(7), EAVE + 0.1, -1.6, -WT); ebox('panel', F, 9.65, 9.7, LV(7), EAVE + 0.1, -1.6, -WT);
    ebox('railglass', F, 0.3, 9.7, LV(7) + 0.02, LV(7) + 1.1, -0.05, -0.03); ebox('steel', F, 0.3, 9.7, LV(7) + 1.05, LV(7) + 1.12, -0.1, 0);
    trapTop('panel', F, 0, 9.7, EAVE + 0.1, yBar(-30), yBar(-20.3), -WT, 0);
    ribbon(F, 12.2, 20.4, LV(7) + 0.5, EAVE - 0.4);
    F.holes.push([11.0, 12.0, LV(6) + 0.2, yBar(-19) - 1.0]);         // tall louvre slot beside the ribbon
    plane('louvre', F, 11.0, 12.0, LV(6) + 0.2, yBar(-19) - 1.0, -0.2, 1, 6);
    wall(F, EAVE);
    trapTop('panel', F, 9.7, F.L, EAVE, yBar(-20.3), yBar(0), -WT, 0);
    // balcony on floor 6
    ebox('conc', F, 3.0, 8.6, LV(6) - 0.35, LV(6) + 0.05, 0, 2.1);
    ebox('railglass', F, 3.0, 8.6, LV(6) + 0.05, LV(6) + 1.1, 2.0, 2.02); ebox('steel', F, 3.0, 8.6, LV(6) + 1.05, LV(6) + 1.12, 1.95, 2.1);
  }
  buildPlatform();

  // ---------------------------------------------------------------- the north wing
  {
    // west face (V -55.42 -> -30): glass stair tower at the north corner, strips; the middle part stops at the low roof
    const F = frame(P(14), P(15)), sMid = F.L - 12;                    // s where V = -42
    band(F, 0.5, 3.9, F.gmin + 0.2, EAVE - 0.6, 3.4, -0.7);            // stair tower glass stands 0.7 m proud
    ebox('alum', F, 0.4, 4.0, EAVE - 0.6, EAVE - 0.2, -0.2, 0.85); ebox('alum', F, 0.4, 0.55, F.gmin, EAVE - 0.6, 0, 0.85); ebox('alum', F, 3.85, 4.0, F.gmin, EAVE - 0.6, 0, 0.85);
    strips(F, [7.6, 10.9], 3, 6);
    strips(F, [16.0, 19.3, 22.6], 2, 5);
    ribbon(F, 6.2, 12.4, LV(7) + 0.6, EAVE - 0.6);
    wallOpen('panel', F, 0, F.L, F.gmin - 0.6, MID, -WT, 0, F.holes);
    wallOpen('panel', F, 0, sMid, MID, EAVE, -WT, 0, F.holes);
  }
  {
    // north (Hearst) face: tall, nearly blank panels, a big service door, a few small windows; the roof line rises to the east
    for (let i = 9; i <= 13; i++) {
      const F = frame(P(i), P(i + 1)), ua = P(i)[0], ub = P(i + 1)[0];
      if (i === 9) { F.holes.push([3.0, 7.6, F.gmin, F.gmin + 5.6]); plane('door', F, 3.0, 7.6, F.gmin, F.gmin + 5.6, -0.25); ebox('steel', F, 2.8, 7.8, F.gmin + 5.6, F.gmin + 5.9, -0.3, 0.15); }
      if (i === 11) for (const c of [2.5, 5.0, 7.5]) punched(F, c, LV(6) + 1.2, LV(6) + 2.6, 1.1);
      if (i === 9) for (const c of [1.6]) for (let k = 4; k <= 6; k++) punched(F, c, LV(k) + 1.3, LV(k) + 2.6, 1.0);
      wall(F, EAVE); trapTop('panel', F, 0, F.L, EAVE, yN(ua), yN(ub), -WT, 0);
    }
    const C = frame(P(8), P(9));                                       // NE chamfer
    for (let k = 3; k <= 6; k++) punched(C, C.L / 2, LV(k) + 1.3, LV(k) + 2.7, 1.0);
    wall(C, EAVE); trapTop('panel', C, 0, C.L, EAVE, yN(P(8)[0]), yN(P(9)[0]), -WT, 0);
    // east face (V -34 -> -50.7) and the short piece by the bar
    const F = frame(P(7), P(8)), sN = (-42 - -34) / (P(8)[1] - P(7)[1]) * F.L;   // s where V = -42
    strips(F, [1.6, 4.9], 2, 5); strips(F, [10.2, 13.5], 3, 6);
    band(F, 0.3, sN - 0.3, LV(6) + 0.1, EAVE - 0.4, 3.8);
    ribbon(F, 9.0, 15.5, LV(7) + 0.6, EAVE - 0.4);
    wall(F, EAVE); trapTop('panel', F, sN, F.L, EAVE, yN(P(7)[0]), yN(P(8)[0]), -WT, 0);
    const F6 = frame(P(6), P(7)); strips(F6, [2.0], 2, 5); wall(F6, EAVE);
  }
  {
    // walls over the middle (green) roof: the north block's south wall, the east strip's west wall, the bar's north wall
    const S = frame([29.1, -42], [52, -42]);                           // facing south
    for (const c of [3, 7, 11, 15, 19]) punched(S, c, LV(6) + 1.0, LV(6) + 3.0, 1.4);
    ribbon(S, 2.0, 20.0, LV(7) + 0.6, EAVE - 0.6);
    wallOpen('panel', S, 0, S.L, MID - 0.6, EAVE, -WT, 0, S.holes); trapTop('panel', S, 0, S.L, EAVE, yN(29.1), yN(52), -WT, 0);
    const Wst = frame([52, -42], [52, -30]); band(Wst, 0.6, 11.4, LV(6) + 0.1, EAVE - 0.4, 5.6); wallOpen('panel', Wst, 0, Wst.L, MID - 0.6, EAVE, -WT, 0, Wst.holes);
    const N = frame([52, -30], [29.1, -30]); band(N, 0.4, N.L - 0.4, LV(6) + 0.1, EAVE, 4.6); N.holes.push([0.4, N.L - 0.4, EAVE + 0.25, HIGH - 0.7]); plane('louvre', N, 0.4, N.L - 0.4, EAVE + 0.25, HIGH - 0.7, -REC, 19, 4); wallOpen('panel', N, 0, N.L, MID - 0.6, HIGH, -WT, 0, N.holes);
    // the low roof: membrane with pale walkway pads, a parapet cap
    B.box('green', 29.1, LV(6) - 0.4, -42, 52, MID - 0.55, -30);
    for (const u of [36.5, 44.0]) B.box('flat', u - 0.6, MID - 0.55, -41.6, u + 0.6, MID - 0.5, -30.4);
    B.box('alum', 28.9, MID - 0.05, -42, 29.6, MID + 0.08, -30);
    B.box('flat', 52, EAVE - 0.4, -42, 58, EAVE - 0.05, -30);             // east strip roof
    B.box('alum', 57.8, EAVE - 0.1, -42, 58.25, EAVE + 0.25, -30);
  }

  // ---------------------------------------------------------------- cores (dark, so no gap ever shows daylight through the shell)
  const gminAll = 52.0;                                                 // 3 m in from the walls: behind every recess
  B.box('dark', 3.0, gminAll, -27.0, 52.5, EAVE - 0.1, -3.0);
  B.box('dark', 32.1, gminAll, -52.5, 55.0, MID - 0.6, -30.0);
  B.box('dark', 32.1, MID - 0.6, -52.5, 55.0, EAVE - 0.1, -44.5);

  // ---------------------------------------------------------------- roofs
  const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
  function quad(key, pts) { B.add(key, planarPoly(pts, new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), 1), null, { uvScale: 1 }); }
  // a sloped slab between four (U, V) corners, its top at yf(U, V), th thick: top, soffit and edge faces
  function slopeSlab(cs, yf, th = 0.4, edges = [true, true, true, true]) {
    const top = cs.map(([u, v]) => v3(u, yf(u, v), v)), bot = cs.map(([u, v]) => v3(u, yf(u, v) - th, v));
    quad('roof', top); quad('soffit', bot);
    for (let i = 0; i < cs.length; i++) if (edges[i]) { const j = (i + 1) % cs.length; quad('fascia', [top[i], top[j], bot[j], bot[i]]); }
  }
  const OV = 1.5;
  const yb = (u, v) => yBar(v) + 0.25;
  slopeSlab([[-OV, -30 - OV], [59.4 + OV, -30 - OV], [59.4 + OV, -24], [-OV, -24]], yb, 0.45, [true, true, false, true]);
  slopeSlab([[-OV, -6], [59.4 + OV, -6], [59.4 + OV, OV], [-OV, OV]], yb, 0.45, [false, true, true, true]);
  slopeSlab([[-OV, -24], [9, -24], [9, -6], [-OV, -6]], yb, 0.45, [false, false, false, true]);
  slopeSlab([[50, -24], [59.4 + OV, -24], [59.4 + OV, -6], [50, -6]], yb, 0.45, [false, true, false, false]);
  // plant well: deck, inner walls, air handlers, duct runs, two big fans
  const WELL = EAVE + 0.4;
  B.box('flat', 9, WELL - 0.3, -24, 50, WELL, -6);
  {
    const Fn = frame([50, -24], [9, -24]); trapTop('panel', Fn, 0, Fn.L, WELL - 0.3, yb(0, -24), yb(0, -24), 0, 0.3);   // north wall faces into the well
    const Fs = frame([9, -6], [50, -6]); trapTop('panel', Fs, 0, Fs.L, WELL - 0.3, yb(0, -6), yb(0, -6), 0, 0.3);
    const Fw = frame([9, -6], [9, -24]); trapTop('panel', Fw, 0, Fw.L, WELL - 0.3, yb(0, -6), yb(0, -24), 0, 0.3);
    const Fe = frame([50, -24], [50, -6]); trapTop('panel', Fe, 0, Fe.L, WELL - 0.3, yb(0, -24), yb(0, -6), 0, 0.3);
  }
  B.box('plant', 11, WELL, -21.5, 25, WELL + 3.0, -16.2); B.box('plant', 11, WELL, -14.6, 25, WELL + 3.0, -9.4);
  B.box('louvre', 11.2, WELL + 0.4, -16.2, 24.8, WELL + 2.6, -14.6);
  B.box('plant', 25, WELL + 1.0, -14.0, 38, WELL + 2.4, -12.4); B.box('plant', 30, WELL + 1.0, -21.0, 31.6, WELL + 2.4, -14.0);
  B.box('plant', 36, WELL, -21.5, 41, WELL + 2.6, -17.0);
  for (const [u, v] of [[44.0, -12.5], [44.0, -19.5]]) {
    B.box('plant', u - 2.6, WELL, v - 2.6, u + 2.6, WELL + 1.8, v + 2.6);
    B.add('fan', new THREE.CylinderGeometry(2.2, 2.2, 0.3, 24), M(u, WELL + 1.9, v));
    B.add('alum', new THREE.CylinderGeometry(0.35, 0.35, 0.5, 10), M(u, WELL + 2.1, v));
  }
  // north block: monopitch (high side east), clipped over the chamfer
  {
    const vn = (u) => -55.42 + (u - 29.26) * (-3.13 / 25.64) - 1.2;
    const yr = (u) => yN(u) + 0.25;
    slopeSlab([[27.9, -42], [27.9, vn(27.9)], [55.2, vn(55.2)], [59.0, -50.6], [59.0, -42]], (u) => yr(u), 0.45, [true, true, true, true, false]);
    // louvred penthouse with two exhaust fans and stacks (aerial, Hearst photo)
    B.box('louvre', 37.5, yN(37.5) - 0.3, -54.0, 48.5, 88.8, -46.5);
    B.box('alum', 37.3, 88.8, -54.2, 48.7, 89.05, -46.3);
    for (const u of [40.5, 45.5]) { B.add('fan', new THREE.CylinderGeometry(1.6, 1.6, 0.4, 20), M(u, 89.2, -50.2)); }
    for (const [u, v] of [[39, -45.0], [41, -45.0]]) B.add('alum', new THREE.CylinderGeometry(0.45, 0.45, 3.0, 12), M(u, yN(u) + 1.2, v));
  }

  // ---------------------------------------------------------------- assemble
  const tris = B.build(mats, bl);
  bl.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; if (o.material === mats.railglass) { o.castShadow = false; o.userData.noShadow = true; } } });
  window.__sdhInfo = { tris, meshes: bl.children.length };
  return root;
}
