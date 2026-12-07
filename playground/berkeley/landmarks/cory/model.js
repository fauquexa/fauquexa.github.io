// Cory Hall (UC Berkeley EECS, 1950, fifth floor added 1985) - hand-built landmark model.
// Plan from OSM relation 18935 (outer way 24024291, inner courtyard way 431329575). Local frame: origin O, x east, z south, y absolute.
// Facade: precast-panel concrete piers and spandrels, recessed steel-sash windows, bracketed fifth floor of recessed ribbon glazing under
// a cantilevered roof slab with a green copper gutter (Wikimedia Commons "Cory Hall Berkeley.jpg"). See opus/NOTES.md.
import * as THREE from 'three';
import { Batcher, M, instanced } from '../doe/lib.js';
import { envGradient, envNight, rng } from '../doe/tex.js?v=2';
import { panelTex, sashTex, ribbonTex, doorTex } from './tex.js?v=2';
import { splitTrees } from '../trees/model.js';
import { zbias } from '../trees/zbias.js';

// ------------------------------------------------------------------ plan (world metres from the OSM nodes)
// The OSM nodes below were converted with ll2xz (110574 m per degree of latitude). The baked campus used to be 0.68% longer in z;
// it is now brought onto the same scale as it loads (../../bakedscale.js), so no correction is needed here any more.
const KZ = 1;
const O = [20.0, -337.3];
const OUTER_RAW = [[-4.20, -296.77], [-5.11, -299.03], [-5.94, -302.12], [-8.85, -311.25], [-18.12, -343.54], [-19.42, -352.40], [-1.21, -355.25], [30.57, -360.64], [49.92, -363.92], [51.55, -354.50], [61.02, -322.32], [62.69, -316.92], [56.42, -314.98], [2.72, -298.70]];
const HOLE_RAW = [[29.34, -340.51], [33.53, -326.27], [14.57, -320.75], [10.37, -334.99]];
const area2 = (p) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0);
const orient = (p, neg) => ((area2(p) < 0) === neg ? p : [...p].reverse());
// outer: shoelace < 0 (building on the left of travel on a z-down screen, outward normal (-dz, dx)); hole: > 0 (normal points into the courtyard)
const sz = (p) => p.map(([x, z]) => [x, z * KZ]);
const PW = orient(sz(OUTER_RAW), true), HW = orient(sz(HOLE_RAW), false);
const P = PW.map(([x, z]) => [x - O[0], z - O[1]]),
  PS = orient(sz(OUTER_RAW.filter((p) => p[0] !== -5.11 && p[0] !== -5.94)), true).map(([x, z]) => [x - O[0], z - O[1]]),   // without the two short jog edges at the SW corner: it can be offset inwards by 2.4 m without folding
  H = HW.map(([x, z]) => [x - O[0], z - O[1]]);

function offsetPoly(poly, d) {                     // along the outward normal (-dz, dx) of each edge, mitred
  const n = poly.length, out = [];
  const nrm = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); return [-dz / l, dx / l]; };
  for (let i = 0; i < n; i++) {
    const a = nrm(poly[(i + n - 1) % n], poly[i]), b = nrm(poly[i], poly[(i + 1) % n]), k = d / (1 + a[0] * b[0] + a[1] * b[1]);
    out.push([poly[i][0] + k * (a[0] + b[0]), poly[i][1] + k * (a[1] + b[1])]);
  }
  return out;
}
const toW = (poly) => poly.map(([x, z]) => [x + O[0], z + O[1]]);
export const footprint = toW(offsetPoly(P, 0.7));
export const carveLayers = ['zone', 'props'];
export const carveAboveY = 50.0;
export const carveRegions = [{ poly: footprint, aboveY: 50.0, layers: ['site'] }];   // old paths and terraces under the building

// ------------------------------------------------------------------ heights (absolute)
const LV = [58.0, 62.6, 67.2, 71.8, 76.4];         // floors 1..5 (first floor = the south and east entrance level)
const WTOP = 76.3, LEDGE = 76.7;                   // top of the facade wall, top of the fifth-floor ledge
const SLAB0 = 81.4, SLAB1 = 83.0, LIP = 83.3;      // roof slab, copper gutter top
const WT = 0.8, REC = 1.4;                         // wall thickness (dark core behind), depth of the fifth-floor recess
const ROWS = [[LV[0] + 0.9, LV[0] + 4.0, 'tall'], [LV[1] + 0.9, LV[1] + 4.0, 'tall'], [LV[2] + 0.9, LV[2] + 4.0, 'tall'], [LV[3] + 1.0, LV[3] + 3.7, 'med']];
const DOORS = [                                    // world x, z, floor index
  { x: 45.0, z: -313.4, fl: 0, name: 'south' },    // south front, on the terrace beside the Soda Hall lane
  { x: 62.0, z: -321.8, fl: 0, name: 'east' },     // east end (the accessible level-one entrance)
  { x: 41.0, z: -365.1, fl: 2, name: 'north' },    // north front on Hearst Avenue, third floor
];

// ------------------------------------------------------------------ trees: remove the old trees that clip the building
const inPoly = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const segDist = (p, x, z) => { let m = 1e9; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); m = Math.min(m, Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz)); } return m; };
function clipping(treesRoot, margin = 0.5) {
  const box = [Math.min(...PW.map((p) => p[0])) - 22, Math.max(...PW.map((p) => p[0])) + 22, Math.min(...PW.map((p) => p[1])) - 22, Math.max(...PW.map((p) => p[1])) + 22];
  const { meshes, trees } = splitTrees(treesRoot, box), bad = [];
  for (const t of trees) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const { mesh, id } of t.parts) { const s = mesh.comps.get(id); x0 = Math.min(x0, s.mn[0]); x1 = Math.max(x1, s.mx[0]); z0 = Math.min(z0, s.mn[2]); z1 = Math.max(z1, s.mx[2]); }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, r = Math.max(x1 - x0, z1 - z0) / 2 * 0.92;
    if (!isFinite(r) || cx < box[0] || cx > box[1] || cz < box[2] || cz > box[3]) continue;
    const solid = (x, z) => inPoly(PW, x, z) && !inPoly(HW, x, z);
    const near = Math.min(segDist(PW, cx, cz), segDist(HW, cx, cz));
    if (solid(cx, cz) || near < r + margin || solid(t.x, t.z) || Math.min(segDist(PW, t.x, t.z), segDist(HW, t.x, t.z)) < 1.2) bad.push(t);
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
  window.__coryTrees = { before: first.bad.length, after };
  console.log('[cory] trees clipping before', first.bad.length, 'after', after);
  return first.bad.length;
}

// ------------------------------------------------------------------ build
export async function build(THREE_, ctx) {
  const T = ctx.time || 'day', NIGHT = T === 'night', DUSK = T === 'dusk';
  const root = new THREE.Group(); root.name = 'cory';
  const bldg = new THREE.Group(); bldg.position.set(O[0], 0, O[1]); root.add(bldg);
  const B = new Batcher(), R = rng(1950);
  const gAt = (x, z) => ctx.sampleGround(x + O[0], z + O[1]);
  const mul = (A, Bm) => new THREE.Matrix4().multiplyMatrices(A, Bm);

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const gravel = ctx.texPair('flat_gravel_roof'), copT = ctx.texPair('copper_patina');
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const LIFT = NIGHT ? 0 : DUSK ? 0.1 : 0.3;
  const mk = (map, rep, o = {}) => { map.repeat.set(rep, rep); return std({ map, roughness: 0.88, emissive: 0x4a463e, emissiveIntensity: LIFT, ...o }); };
  const mats = {
    wall: mk(panelTex({ seed: 3 }), 1 / 4),
    base: mk(panelTex({ seed: 8, dark: 22, joints: false }), 1 / 4),
    trim: std({ color: 0xcdc7b6, roughness: 0.86, emissive: 0x4a463e, emissiveIntensity: LIFT }),
    step: std({ color: 0xbdb8aa, roughness: 0.92, emissive: 0x4a463e, emissiveIntensity: LIFT }),
    frame: std({ color: 0x3b332a, roughness: 0.55, metalness: 0.3, envMap: env, envMapIntensity: 0.3 }),
    alum: std({ color: 0x9a9fa1, roughness: 0.4, metalness: 0.6, envMap: env, envMapIntensity: 0.5 }),
    dark: std({ color: 0x1b1916, roughness: 0.95 }),
    deck: std({ map: gravel.albedo, normalMap: gravel.normal, color: 0xc8c3b8, roughness: 0.95 }),
    copper: std({ map: copT.albedo, normalMap: copT.normal, color: 0x7fae98, metalness: 0.3, roughness: 0.55, envMap: env, envMapIntensity: 0.35 }),
    metal: std({ color: 0x8b9092, roughness: 0.5, metalness: 0.5 }),
  };
  for (const m of ['map', 'normalMap']) { if (mats.deck[m]) mats.deck[m].repeat.set(1 / 6, 1 / 6); if (mats.copper[m]) mats.copper[m].repeat.set(1 / 2, 1 / 2); }
  const glassCache = new Map(), EI = NIGHT ? 1.5 : DUSK ? 1.15 : 0.03;
  function glassKey(kind, lit) {
    const key = kind + (lit ? '_on' : '_off');
    if (!glassCache.has(key)) {
      let day, on;
      if (kind === 'tall') { day = sashTex(3, 9); on = sashTex(3, 9, { lit: true, seed: 8 }); }
      else if (kind === 'med') { day = sashTex(3, 6, { seed: 11, transomAt: 0.5 }); on = sashTex(3, 6, { lit: true, seed: 12, transomAt: 0.5 }); }
      else if (kind === 'low') { day = sashTex(2, 3, { seed: 14, transomAt: 0 }); on = sashTex(2, 3, { lit: true, seed: 15, transomAt: 0 }); }
      else if (kind === 'rib') { day = ribbonTex(); on = ribbonTex({ lit: true }); }
      else { day = doorTex(); on = doorTex({ lit: true }); }
      glassCache.set(key, std({ map: day, color: 0xffffff, metalness: 0.2, roughness: 0.18, envMap: env, envMapIntensity: kind === 'door' ? 0.2 : kind === 'rib' ? 0.12 : 0.45, emissive: lit ? 0xffffff : 0x000000, emissiveMap: on, emissiveIntensity: lit ? EI * (kind === 'door' ? 0.6 : 1) : 0 }));
    }
    mats[key] = glassCache.get(key); return key;
  }
  const glassK = (kind, p = 0.55) => glassKey(kind, R() < p);

  // ---------------------------------------------------------------- geometry helpers
  const ebox = (key, Fm, s0, s1, y0, y1, t0, t1) => B.add(key, new THREE.BoxGeometry(Math.abs(s1 - s0), Math.abs(y1 - y0), Math.abs(t1 - t0)), mul(Fm, M((s0 + s1) / 2, (y0 + y1) / 2, (t0 + t1) / 2)));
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
  const v2 = (poly) => poly.map(([x, z]) => new THREE.Vector2(x, -z));
  function ring(key, A, Bp, y0, y1) {                  // flat ring between two contours (the larger is the outside)
    const [big, small] = Math.abs(area2(A)) >= Math.abs(area2(Bp)) ? [A, Bp] : [Bp, A];
    const sh = new THREE.Shape(v2(big)); sh.holes.push(new THREE.Path(v2(small)));
    B.add(key, new THREE.ExtrudeGeometry(sh, { depth: y1 - y0, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y0, 0));
  }
  function slab(key, Ap, Hp, y0, y1) {                 // building outline minus courtyard
    const sh = new THREE.Shape(v2(Ap)); sh.holes.push(new THREE.Path(v2(Hp)));
    B.add(key, new THREE.ExtrudeGeometry(sh, { depth: y1 - y0, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y0, 0));
  }
  function windowUnit(Fm, s0, s1, y0, y1, t, kind, p) {
    const fw = 0.07;
    ebox('frame', Fm, s0, s1, y0, y0 + fw, t - 0.07, t + 0.09); ebox('frame', Fm, s0, s1, y1 - fw, y1, t - 0.07, t + 0.09);
    ebox('frame', Fm, s0, s0 + fw, y0, y1, t - 0.07, t + 0.09); ebox('frame', Fm, s1 - fw, s1, y0, y1, t - 0.07, t + 0.09);
    B.add(glassK(kind, p), new THREE.PlaneGeometry(s1 - s0, y1 - y0).translate((s0 + s1) / 2, (y0 + y1) / 2, t), Fm, { uv: false });
  }

  // ---------------------------------------------------------------- edges
  const mkEdges = (poly, hole) => poly.map((a, i) => {
    const b = poly[(i + 1) % poly.length], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), d = [dx / L, dz / L], n = [-d[1], d[0]];
    const Fm = new THREE.Matrix4().makeBasis(new THREE.Vector3(d[0], 0, d[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(n[0], 0, n[1])).setPosition(a[0], 0, a[1]);
    return { a, b, L, d, n, Fm, hole, doors: [] };
  });
  const edges = [...mkEdges(P, false), ...mkEdges(H, true)];
  const layout = (L) => { const m = 1.2, nb = Math.round((L - 2 * m) / 4.0); return (L < 5.4 || nb < 1) ? { nb: 0, m, w: 0 } : { nb, m, w: (L - 2 * m) / nb }; };
  for (const dr of DOORS) {                            // doors: nearest outer edge, snapped to the bay centre
    const px = dr.x - O[0], pz = dr.z - O[1];
    let best = null;
    for (const e of edges) { if (e.hole) continue; const s = (px - e.a[0]) * e.d[0] + (pz - e.a[1]) * e.d[1], t = (px - e.a[0]) * e.n[0] + (pz - e.a[1]) * e.n[1]; if (s < 0 || s > e.L) continue; if (!best || Math.abs(t) < Math.abs(best.t)) best = { e, s, t }; }
    if (!best) { console.warn('[cory] door not on an edge', dr.name); continue; }
    const lay = layout(best.e.L); let s = best.s;
    if (lay.nb) { const k = Math.max(0, Math.min(lay.nb - 1, Math.round((s - lay.m) / lay.w - 0.5))); s = lay.m + (k + 0.5) * lay.w; } else s = best.e.L / 2;
    best.e.doors.push({ s, fl: dr.fl, name: dr.name });
  }

  let nWin = 0, nSkip = 0;
  const lights = [];
  for (const e of edges) {
    const { Fm, L } = e, lay = layout(L);
    let gmin = 1e9;                                    // ground along the outside face: the base runs down below it
    for (let k = 0; k <= 12; k++) { const s = L * k / 12; gmin = Math.min(gmin, gAt(e.a[0] + e.d[0] * s + e.n[0] * 0.6, e.a[1] + e.d[1] * s + e.n[1] * 0.6)); }
    const yb = Math.min(LV[0] - 0.6, gmin - 0.7);
    const gOut = (s0, s1) => Math.max(...[s0, (s0 + s1) / 2, s1].map((s) => gAt(e.a[0] + e.d[0] * s + e.n[0] * 0.8, e.a[1] + e.d[1] * s + e.n[1] * 0.8)));
    const lowHoles = [], upHoles = [], wins = [];
    if (lay.nb) for (let k = 0; k < lay.nb; k++) {
      const c = lay.m + (k + 0.5) * lay.w, hw = lay.w / 2 - 0.85;
      const door = e.doors.find((d) => Math.abs(d.s - c) < 0.01);
      ROWS.forEach(([y0, y1, kind], r) => {
        if (door && r === door.fl) return;
        if (gOut(c - hw, c + hw) > y0 - 0.2) { nSkip++; return; }
        upHoles.push([c - hw, c + hw, y0, y1]); wins.push([c - hw, c + hw, y0, y1, kind]);
      });
      if (!door && gOut(c - 0.8, c + 0.8) < 56.2) { lowHoles.push([c - 0.8, c + 0.8, 56.4, 57.6]); wins.push([c - 0.8, c + 0.8, 56.4, 57.6, 'low']); }
    }
    for (const d of e.doors) {                          // the entrance opening, centred in its bay
      const hw = Math.min(1.3, (lay.nb ? lay.w : L) / 2 - 0.3), fl = LV[d.fl];
      const g0 = gOut(d.s, d.s), sill = Math.max(fl, g0 + 0.12);
      upHoles.push([d.s - hw, d.s + hw, sill, sill + 3.0]);
      d.sill = sill; d.hw = hw;
    }
    wallOpen('base', Fm, 0, L, yb, LV[0], -WT, 0, lowHoles);
    wallOpen('wall', Fm, 0, L, LV[0], WTOP, -WT, 0, upHoles);
    for (const w of wins) { windowUnit(Fm, w[0], w[1], w[2], w[3], -0.42, w[4]); nWin++; ebox('trim', Fm, w[0] - 0.06, w[1] + 0.06, w[2] - 0.1, w[2], -0.1, 0.1); }

    // entrance: glass doors, aluminium frame, canopy, landing and steps down to the ground
    for (const d of e.doors) {
      const { hw, sill } = d, s0 = d.s - hw, s1 = d.s + hw;
      B.add(glassKey('door', R() < 0.7), new THREE.PlaneGeometry(s1 - s0, 3.0).translate(d.s, sill + 1.5, -0.45), Fm, { uv: false });
      ebox('alum', Fm, s0 - 0.07, s0, sill, sill + 3.0, -0.55, 0.0); ebox('alum', Fm, s1, s1 + 0.07, sill, sill + 3.0, -0.55, 0.0); ebox('alum', Fm, s0 - 0.07, s1 + 0.07, sill + 3.0, sill + 3.08, -0.55, 0.0);
      const cw = hw + 0.9, top = sill - 0.05, DEP = 2.6;
      ebox('trim', Fm, d.s - cw, d.s + cw, sill + 3.3, sill + 3.62, 0.0, DEP);                              // flat concrete canopy
      ebox('trim', Fm, d.s - cw, d.s + cw, sill + 3.62, sill + 3.8, DEP - 0.18, DEP);                      // upturned front edge
      for (const sx of [-1, 1]) ebox('trim', Fm, d.s + sx * (cw - 0.3) - 0.14, d.s + sx * (cw - 0.3) + 0.14, top, sill + 3.3, DEP - 0.4, DEP - 0.12);   // posts
      const gl = (t, ds = 0) => gAt(e.a[0] + e.d[0] * (d.s + ds) + e.n[0] * t, e.a[1] + e.d[1] * (d.s + ds) + e.n[1] * t);
      const gBase = Math.min(gl(DEP), gl(DEP, -hw), gl(DEP, hw)) - 0.5;
      if (top > gl(0.9) + 0.03) ebox('step', Fm, d.s - cw, d.s + cw, gBase, top, 0.0, DEP);                 // landing
      const rise = 0.17, tread = 0.32; d.steps = 0;
      for (let i = 1; i <= 24; i++) {
        const t0 = DEP + (i - 1) * tread, t1 = DEP + i * tread, tm = (t0 + t1) / 2, ty = top - i * rise;
        const g = Math.max(gl(tm), gl(tm, -cw + 0.3), gl(tm, cw - 0.3));
        if (ty <= g + 0.05) break;
        ebox('step', Fm, d.s - cw, d.s + cw, Math.min(gl(tm, -cw), gl(tm, cw), g) - 0.5, ty, t0, t1);
        d.steps = i;
      }
      lights.push([e.a[0] + e.d[0] * d.s + e.n[0] * 1.2, sill + 3.1, e.a[1] + e.d[1] * d.s + e.n[1] * 1.2]);
      console.log('[cory] door', d.name, 'sill', sill.toFixed(2), 'steps', d.steps, 'ground', gl(0.9).toFixed(2));
    }

    // fifth floor: bracket blocks on the pier lines, recessed ribbon glazing between them
    const blocks = [];
    if (lay.nb) { blocks.push([0, lay.m + 0.75]); for (let k = 1; k < lay.nb; k++) blocks.push([lay.m + k * lay.w - 0.75, lay.m + k * lay.w + 0.75]); blocks.push([L - lay.m - 0.75, L]); }
    else blocks.push([0, L]);
    for (const [s0, s1] of blocks) {
      ebox('wall', Fm, s0, s1, LEDGE, SLAB0 + 0.2, -REC - 0.1, 0);
      if (s1 - s0 < 3.5 && s0 > 0.1 && s1 < L - 0.1) ebox('trim', Fm, s0, s1, LEDGE + 3.1, LEDGE + 3.5, 0.0, 0.2);   // the stepped bracket nose
    }
    if (lay.nb) for (let k = 0; k < lay.nb; k++) {
      const s0 = lay.m + k * lay.w + 0.75, s1 = lay.m + (k + 1) * lay.w - 0.75;
      windowUnit(Fm, s0, s1, LEDGE + 0.2, SLAB0 - 0.1, -REC + 0.25, 'rib', 0.5); nWin++;
    }
  }

  // ---------------------------------------------------------------- rings, slab, core
  ring('trim', P, offsetPoly(PS, -REC - 0.1), WTOP, LEDGE); ring('trim', H, offsetPoly(H, -REC - 0.1), WTOP, LEDGE);
  ring('trim', offsetPoly(P, 0.14), P, LV[1] - 0.3, LV[1] + 0.2); ring('trim', offsetPoly(H, 0.14), H, LV[1] - 0.3, LV[1] + 0.2);   // string courses
  ring('trim', offsetPoly(P, 0.14), P, LV[3] - 0.2, LV[3] + 0.3); ring('trim', offsetPoly(H, 0.14), H, LV[3] - 0.2, LV[3] + 0.3);
  slab('trim', offsetPoly(P, 0.12), offsetPoly(H, 0.12), SLAB0, SLAB1);
  slab('deck', offsetPoly(P, -0.3), offsetPoly(H, -0.3), SLAB1 - 0.02, SLAB1 + 0.07);
  ring('copper', offsetPoly(P, 0.12), offsetPoly(P, -0.1), SLAB1 - 0.05, LIP); ring('copper', offsetPoly(H, 0.12), offsetPoly(H, -0.1), SLAB1 - 0.05, LIP);
  slab('dark', offsetPoly(PS, -WT + 0.05), offsetPoly(H, -WT + 0.05), 52.0, WTOP + 0.05);
  slab('dark', offsetPoly(PS, -REC + 0.05), offsetPoly(H, -REC + 0.05), WTOP + 0.05, SLAB0 + 0.1);

  // roof plant: penthouses and lab exhaust stacks on the deck
  const inner = offsetPoly(P, -4.0), holeKeep = offsetPoly(H, 2.5);
  const okRoof = (px, pz) => inPoly(inner, px, pz) && !inPoly(holeKeep, px, pz);
  for (const [x, z, w, d, h] of [[-6, -342, 5, 7, 3.4], [16, -355, 6, 4, 2.6], [44, -353, 4, 4, 3.6], [20, -308, 8, 3.5, 2.2], [49, -324, 5, 4, 2.8], [-9, -324, 4, 4, 3.0], [38, -314, 3, 3, 2.0], [4, -310, 3, 3, 2.4]]) {
    const px = x - O[0], pz = z - O[1]; if (!okRoof(px, pz)) continue;
    B.add('wall', new THREE.BoxGeometry(w, h, d), M(px, SLAB1 + 0.07 + h / 2, pz));
    B.add('trim', new THREE.BoxGeometry(w + 0.3, 0.2, d + 0.3), M(px, SLAB1 + 0.07 + h + 0.1, pz));
  }
  const stackM = [];
  for (const [x, z] of [[12, -347], [14, -349.5], [16.5, -348], [26, -314], [29, -315], [53, -337], [-1, -332], [-3, -335]]) {
    const px = x - O[0], pz = z - O[1]; if (okRoof(px, pz)) stackM.push(M(px, SLAB1 + 0.07 + 1.4, pz));
  }

  // ---------------------------------------------------------------- assemble
  let tris = B.build(mats, bldg);
  const fan = new THREE.CylinderGeometry(0.55, 0.62, 2.8, 12);
  if (stackM.length) { const im = instanced(fan, mats.metal, stackM, 'cory_stacks'); bldg.add(im); tris += fan.index.count / 3 * stackM.length; }
  if (NIGHT || DUSK) for (const [x, y, z] of lights.slice(0, 3)) { const pl = new THREE.PointLight(0xffd29a, NIGHT ? 14 : 7, 14, 1.6); pl.position.set(x, y, z); bldg.add(pl); }
  root.userData.triangles = Math.round(tris);
  window.__coryTris = Math.round(tris);
  console.log('[cory] triangles ~', Math.round(tris), 'windows', nWin, 'skipped (buried)', nSkip);
  // z-fighting: details lying exactly in the plane of the surface behind them are drawn over it (see ../trees/zbias.js)
  zbias(root, { doe_trim: 1, doe_alum: 2 });
  return root;
}
