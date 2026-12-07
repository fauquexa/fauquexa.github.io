// Evans Hall, UC Berkeley (Gardner Dailey, 1971; mathematics / statistics / economics). Hand-built "opus" model.
// World frame (x east, y up, z south). Plan = OSM relation 6411209 (outer way 235954263, inner way 430890042), building:levels 11.
// The plan is a stepped ("sawtooth") rectangle about 40 x 57 m, long axis rotated 16.8 deg from north: long window runs
// alternate with 1.6 m blue-green fins. Eleven levels of cast concrete frame with ribbon windows, a heavier two-level podium,
// an open light-well courtyard, rooftop plant and the south elevator core. Sources and notes: opus/NOTES.md.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { clean, boxUV, instanced, lampPost } from '../doe/lib.js';
import { rng, envGradient, envNight } from '../doe/tex.js?v=2';
import { concreteTex, windowTex, panelTex, roofTex, louvreTex } from './tex.js?v=2';
import { splitTrees } from '../trees/model.js';
import { zbias } from '../trees/zbias.js';

// ------------------------------------------------------------------ plan (world m, from the OSM relation)
const OUT = [[-15.91, -152.43], [-17.56, -157.88], [-19.11, -157.41], [-21.1, -163.97], [-19.55, -164.43], [-21.19, -169.82], [-22.73, -169.36], [-24.75, -175.99], [-23.2, -176.45], [-24.77, -181.65], [-26.32, -181.2], [-27.15, -184.14], [-28.32, -187.81], [-26.78, -188.27], [-28.23, -193.08], [-25.4, -193.94], [-25.87, -195.47], [-19.08, -197.5], [-18.61, -195.96], [-13.26, -197.56], [-13.73, -199.1], [-7.11, -201.08], [-6.64, -199.54], [-1.45, -201.09], [-1.92, -202.63], [4.75, -204.63], [5.21, -203.09], [8.45, -204.06], [9.91, -199.25], [11.46, -199.72], [13.47, -193.1], [11.92, -192.63], [12.72, -190.0], [13.5, -187.43], [15.04, -187.9], [17.06, -181.26], [15.51, -180.8], [17.14, -175.41], [18.69, -175.88], [20.68, -169.31], [19.13, -168.86], [20.0, -165.99], [20.78, -163.41], [22.33, -163.87], [24.24, -157.56], [22.7, -157.09], [24.1, -152.47], [20.85, -151.5], [21.32, -149.96], [14.66, -147.97], [14.19, -149.51], [9.01, -147.96], [9.47, -146.42], [2.85, -144.44], [2.38, -145.98], [-2.97, -144.38], [-2.5, -142.84], [-9.29, -140.8], [-9.75, -142.34], [-12.59, -141.49], [-14.0, -146.11], [-15.54, -145.66], [-15.99, -147.41], [-16.78, -150.0], [-17.45, -151.96]];
const IN = [[-11.87, -179.83], [1.23, -183.83], [5.62, -169.62], [-7.47, -165.62]];

function inPoly(x, z, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}
const solidAt = (x, z) => inPoly(x, z, OUT) && !inPoly(x, z, IN);
function distToPoly(x, z, poly) {
  let d = 1e9;
  for (let i = 0; i < poly.length; i++) {
    const [ax, az] = poly[i], [bx, bz] = poly[(i + 1) % poly.length], dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    d = Math.min(d, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return d;
}
// outward offset of the outer outline (vertex normals from the two adjacent edges), used for the carve polygon
function offsetPoly(poly, d) {
  const n = poly.length, out = [];
  for (let i = 0; i < n; i++) {
    const p = poly[(i + n - 1) % n], q = poly[i], r = poly[(i + 1) % n];
    const n1 = [r[1] - q[1], -(r[0] - q[0])], n2 = [q[1] - p[1], -(q[0] - p[0])];
    const l1 = Math.hypot(...n1), l2 = Math.hypot(...n2);
    let nx = n1[0] / l1 + n2[0] / l2, nz = n1[1] / l1 + n2[1] / l2; const l = Math.hypot(nx, nz); nx /= l; nz /= l;
    out.push([q[0] + nx * d, q[1] + nz * d]);
  }
  return out;
}
// carve polygon: convex hull of the outline pushed out 6 m (the old generic block is larger than the OSM outline, and its big
// triangles are only removed when their centroid is inside the polygon)
function hullOf(pts) {
  const P = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]), cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = []; for (const p of P) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  const up = []; for (const p of P.slice().reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
const HULL = hullOf(OUT);
const FOOT = (() => { const a = offsetPoly(HULL, 6); return a.every((p) => !inPoly(p[0], p[1], OUT)) ? a : offsetPoly(HULL.slice().reverse(), 6); })();

export const footprint = FOOT;
export const carveLayers = ['zone', 'props', 'site'];
export const carveAboveY = 44.0;                          // refined after the first renders (see NOTES)

// ------------------------------------------------------------------ dimensions (m)
const FH = 3.7, NL = 11;                                   // storey height, levels
const PAR = 0.9;                                           // parapet
const BEAM = 1.05, PROJ = 0.35;                            // spandrel beam height, projection
let YG0 = 0;                                               // west ground floor level, set in build

export const KILL_MARGIN = 0.4;
const treeClip = (t) => {                                   // crown or trunk reaches the walls
  const d = distToPoly(t.cx, t.cz, OUT);
  const inside = inPoly(t.cx, t.cz, OUT);
  return inside || d < t.r + KILL_MARGIN;
};
function analyseTrees(treesRoot) {
  const { trees } = splitTrees(treesRoot, [-70, 60, -230, -115]);
  const res = [];
  for (const t of trees) {
    let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
    for (const { mesh, id } of t.parts) { const s = mesh.comps.get(id); for (let c = 0; c < 3; c++) { mn[c] = Math.min(mn[c], s.mn[c]); mx[c] = Math.max(mx[c], s.mx[c]); } }
    if (mn[0] > 1e8) continue;
    const cx = (mn[0] + mx[0]) / 2, cz = (mn[2] + mx[2]) / 2, r = Math.max(mx[0] - mn[0], mx[2] - mn[2]) / 2;
    const tr = { t, cx, cz, r, trunk: [t.x, t.z] };
    tr.clip = treeClip(tr) || distToPoly(t.x, t.z, OUT) < 0.9;
    res.push(tr);
  }
  return res;
}
export function clearTrees(treesRoot) {
  const before = analyseTrees(treesRoot), kill = before.filter((t) => t.clip);
  const dead = new Map();
  for (const k of kill) for (const { mesh, id } of k.t.parts) { let s = dead.get(mesh); if (!s) dead.set(mesh, s = new Set()); s.add(id); }
  for (const [e, ids] of dead) {
    const keep = []; let changed = false;
    for (let t = 0; t < e.idx.length; t += 3) { if (ids.has(e.comp[t / 3])) { changed = true; continue; } keep.push(e.idx[t], e.idx[t + 1], e.idx[t + 2]); }
    if (changed) { e.m.geometry.setIndex(keep); if (e.m.geometry.boundsTree) e.m.geometry.boundsTree = undefined; }
  }
  const after = analyseTrees(treesRoot).filter((t) => t.clip).length;
  window.__evansTrees = { examined: before.length, clippingBefore: kill.length, clippingAfter: after, killed: kill.map((k) => [+k.trunk[0].toFixed(1), +k.trunk[1].toFixed(1), +k.r.toFixed(1)]) };
  console.log('[evans] tree clips before', kill.length, 'after', after, JSON.stringify(window.__evansTrees.killed));
  return kill.length;
}

export async function build(THREE_, ctx) {
  const t0 = performance.now();
  const T = ctx.time || 'day', NIGHT = T === 'night', DUSK = T === 'dusk';
  const root = new THREE.Group(); root.name = 'evans_opus';
  const R = rng(1971);
  const gnd = (x, z) => ctx.sampleGround(x, z);

  // ---------------------------------------------------------------- edges
  function edgesOf(poly) {
    const es = [];
    for (let i = 0; i < poly.length; i++) {
      const A = poly[i], B = poly[(i + 1) % poly.length], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
      const t = [(B[0] - A[0]) / L, (B[1] - A[1]) / L]; let n = [t[1], -t[0]];
      const mx = (A[0] + B[0]) / 2, mz = (A[1] + B[1]) / 2;
      if (solidAt(mx + n[0] * 0.3, mz + n[1] * 0.3)) n = [-n[0], -n[1]];
      // keep the edge frame (t, up, n) right-handed (boxes and quads would be inside-out otherwise): run the edge the other way
      if (n[0] * -t[1] + n[1] * t[0] < 0) es.push({ A: B, B: A, L, t: [-t[0], -t[1]], n, mx, mz });
      else es.push({ A, B, L, t, n, mx, mz });
    }
    return es;
  }
  const EO = edgesOf(OUT), EI = edgesOf(IN);
  const ALL = EO.concat(EI);
  // ground along an edge (min / max over a few samples at the foot of the wall and 1.2 m out)
  for (const e of ALL) {
    let mn = 1e9, mx = -1e9;
    for (const f of [0, 0.25, 0.5, 0.75, 1]) for (const o of [0.2, 1.2]) {
      const g = gnd(e.A[0] + (e.B[0] - e.A[0]) * f + e.n[0] * o, e.A[1] + (e.B[1] - e.A[1]) * f + e.n[1] * o);
      mn = Math.min(mn, g); mx = Math.max(mx, g);
    }
    e.gmin = mn; e.gmax = mx; e.run = e.L > 3.5;
  }
  // ground floor level: the lowest ground round the outer walls (west side), rounded to 5 cm
  let gLow = 1e9, gHigh = -1e9;
  for (const e of EO) { gLow = Math.min(gLow, e.gmin); gHigh = Math.max(gHigh, e.gmax); }
  const YG = Math.round((gLow + 0.15) * 20) / 20; YG0 = YG;
  const FL = []; for (let k = 0; k <= NL; k++) FL.push(YG + k * FH);
  const ROOF = FL[NL];
  const YB = gLow - 1.0;                                                 // underside of everything: well below the lowest ground

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const rep = (t, sx, sy) => { t.repeat.set(sx, sy); return t; };
  const conc = rep(concreteTex('#c6c0b0', 21), 1 / 2, 1 / 2), concD = rep(concreteTex('#8d887c', 33), 1 / 2, 1 / 2), panel = rep(panelTex(), 1 / 2, 1 / 2);
  const roofT = rep(roofTex(), 1 / 3, 1 / 3), lou = louvreTex();
  const glassM = (lit) => {
    const m = new THREE.MeshStandardMaterial({ map: windowTex({ lit: false, seed: lit ? 5 : 3, n: 2 }), roughness: 0.25, metalness: 0.2, envMap: env, envMapIntensity: 0.35 });
    if (lit) { m.emissive = new THREE.Color(0xffffff); m.emissiveMap = windowTex({ lit: true, seed: 9, n: 2 }); m.emissiveIntensity = NIGHT ? 1.5 : DUSK ? 0.7 : 0.0; }
    return m;
  };
  const mats = {
    conc: new THREE.MeshStandardMaterial({ map: conc, roughness: 0.9 }),
    concD: new THREE.MeshStandardMaterial({ map: concD, roughness: 0.92 }),
    pent: new THREE.MeshStandardMaterial({ map: conc, color: 0xc4cbbd, roughness: 0.9 }),
    frameC: new THREE.MeshStandardMaterial({ map: concD, color: 0xcfc9b8, roughness: 0.9 }),
    accent: new THREE.MeshStandardMaterial({ color: 0xc4573a, roughness: 0.7 }),
    roof: new THREE.MeshStandardMaterial({ map: roofT, roughness: 0.95 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x24211f, roughness: 0.95 }),
    metal: new THREE.MeshStandardMaterial({ color: 0x9aa0a0, roughness: 0.5, metalness: 0.5, envMap: env, envMapIntensity: 0.6 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x3c4343, roughness: 0.5, metalness: 0.5, envMap: env, envMapIntensity: 0.5 }),
    louvre: new THREE.MeshStandardMaterial({ map: lou, roughness: 0.5, metalness: 0.4 }),
    paving: new THREE.MeshStandardMaterial({ map: rep(concreteTex('#bdb8ad', 44), 1 / 2, 1 / 2), roughness: 0.9 }),
    glass: glassM(false), glassLit: glassM(true),
    doorGlass: new THREE.MeshStandardMaterial({ color: 0x3d5660, roughness: 0.15, metalness: 0.4, envMap: env, envMapIntensity: 0.9, emissive: 0xffd89a, emissiveIntensity: NIGHT ? 0.9 : DUSK ? 0.4 : 0 }),
    lampGlass: new THREE.MeshStandardMaterial({ color: 0xf2e6c0, emissive: 0xffcf7a, emissiveIntensity: NIGHT ? 3 : DUSK ? 1.5 : 0.1 }),
    iron: new THREE.MeshStandardMaterial({ color: 0x3f5f52, metalness: 0.45, roughness: 0.5, envMap: env }),
    plant: new THREE.MeshStandardMaterial({ color: 0x55703a, roughness: 0.95 }),
  };

  // ---------------------------------------------------------------- batcher
  const parts = new Map();
  const add = (key, g, m = null, uvScale = 1) => { const c = clean(g.clone ? g.clone() : g); if (m) c.applyMatrix4(m); if (uvScale) boxUV(c, uvScale); if (!parts.has(key)) parts.set(key, []); parts.get(key).push(c); };
  const box = (key, x0, y0, z0, x1, y1, z1, m = null) => add(key, new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), m);
  // edge frame: s along the edge from A, y up, d outward
  const frameOf = (e) => new THREE.Matrix4().makeBasis(new THREE.Vector3(e.t[0], 0, e.t[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(e.n[0], 0, e.n[1])).setPosition(e.A[0], 0, e.A[1]);
  const boxE = (key, e, s0, y0, d0, s1, y1, d1) => box(key, s0, y0, d0, s1, y1, d1, e.F);
  for (const e of ALL) e.F = frameOf(e);
  const mkM = (e, s, y, d, sx, sy) => new THREE.Matrix4().multiplyMatrices(e.F, new THREE.Matrix4().makeTranslation(s, y, d).multiply(new THREE.Matrix4().makeScale(sx, sy, 1)));
  const glassI = { glass: [], glassLit: [] }, doorI = [];
  const litP = () => (NIGHT ? 0.55 : DUSK ? 0.35 : 0.2);

  // ---------------------------------------------------------------- walls: one vertical quad per edge, bottom below the ground
  function wall(e, y0, y1, key) {
    const [ax, az] = e.A, [bx, bz] = e.B;
    const pos = [ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y0, az, bx, y1, bz, ax, y1, az];
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(12), 2)); g.computeVertexNormals();
    // make sure the face looks along n
    const nz = g.attributes.normal; if (nz.getX(0) * e.n[0] + nz.getZ(0) * e.n[1] < 0) { const p = g.attributes.position; for (const [a, b] of [[1, 2], [4, 5]]) { const t = [p.getX(a), p.getY(a), p.getZ(a)]; p.setXYZ(a, p.getX(b), p.getY(b), p.getZ(b)); p.setXYZ(b, ...t); } g.computeVertexNormals(); }
    add(key, g, null, 1 / 1);
  }
  for (const e of ALL) {
    e.yb = Math.min(e.gmin - 0.6, YB + 0.6);
    wall(e, Math.min(e.gmin - 0.8, e.yb), ROOF, 'conc');
    // the old ground may rise above the foot of the wall: nothing to do; the wall simply runs into it
  }

  // ---------------------------------------------------------------- roof slab (with the courtyard hole) and the courtyard floor
  {
    const sh = new THREE.Shape(OUT.map(([x, z]) => new THREE.Vector2(x, -z)));
    sh.holes.push(new THREE.Path(IN.map(([x, z]) => new THREE.Vector2(x, -z))));
    const g = new THREE.ShapeGeometry(sh); g.rotateX(-Math.PI / 2); g.translate(0, ROOF + 0.02, 0); add('roof', g, null, 1);
    const cg = new THREE.ShapeGeometry(new THREE.Shape(IN.map(([x, z]) => new THREE.Vector2(x, -z)))); cg.rotateX(-Math.PI / 2);
    add('paving', cg.clone().translate(0, FL[2] + 0.02, 0), null, 1);
  }
  // inner courtyard walls above the floor only matter; the wall quads of IN already run from below to ROOF

  // ---------------------------------------------------------------- facades
  const wb = (e, k) => FL[k] + 0.85, wt = (e, k) => FL[k + 1] - BEAM;
  for (const e of ALL) {
    if (!e.run) continue;
    const inner = EI.includes(e);
    const L = e.L;
    // podium: heavier base on the outer faces, up to the underside of level 2
    if (!inner) boxE('concD', e, -0.05, e.gmin - 0.8, 0, L + 0.05, FL[2], PROJ);
    // end piers (full height) so the fins read as a frame
    for (const s of [0, L - 0.5]) boxE('conc', e, s, FL[2], 0, s + 0.5, ROOF, PROJ);
    // spandrel beams
    for (let k = 1; k <= NL; k++) {
      const yt = FL[k], yb = yt - BEAM;
      if (yt < e.gmin + 0.2) continue;
      if (k >= 2 || inner) boxE('conc', e, 0.5, Math.max(yb, FL[2]), 0, L - 0.5, yt, PROJ - 0.05);
    }
    // punched window pairs (two small lights in a deep concrete frame), one per bay per floor: floors 2..10
    for (let k = 2; k < NL; k++) {
      const y0 = FL[k] + 0.95, y1 = y0 + 1.35, ww = Math.min(3.0, L - 2.4), nW = L > 6.2 ? 2 : 1;
      if (y0 < e.gmax + 0.1 && !inner) continue;
      if (inner && y0 < FL[2] + 0.3) continue;
      for (let q = 0; q < nW; q++) {
        const s0 = nW === 1 ? L / 2 : L * (q + 0.5) / nW;
        const g = (R() < litP()) ? 'glassLit' : 'glass';
        glassI[g].push(mkM(e, s0, (y0 + y1) / 2, 0.04, ww, y1 - y0));
        boxE('frameC', e, s0 - ww / 2 - 0.16, y0 - 0.16, 0, s0 + ww / 2 + 0.16, y0, 0.2);                       // sill
        boxE('frameC', e, s0 - ww / 2 - 0.16, y1, 0, s0 + ww / 2 + 0.16, y1 + 0.16, 0.2);                       // head
        boxE('frameC', e, s0 - ww / 2 - 0.16, y0, 0, s0 - ww / 2, y1, 0.2); boxE('frameC', e, s0 + ww / 2, y0, 0, s0 + ww / 2 + 0.16, y1, 0.2);
      }
    }
    // top floor: deep cornice band and parapet upstand
    boxE('conc', e, -0.05, ROOF, -0.35, L + 0.05, ROOF + PAR, 0);
    boxE('frameC', e, -0.1, ROOF + PAR, -0.45, L + 0.1, ROOF + PAR + 0.1, 0.12);
  }
  // fins (steps): parapet cap and a darker foot
  for (const e of ALL) if (!e.run) { boxE('conc', e, -0.05, ROOF, -0.35, e.L + 0.05, ROOF + PAR, 0); boxE('frameC', e, -0.1, ROOF + PAR, -0.45, e.L + 0.1, ROOF + PAR + 0.1, 0.12); }
  for (const e of EO) if (!e.run) boxE('accent', e, e.L / 2 - 0.45, ROOF + PAR + 0.1, -0.5, e.L / 2 + 0.45, ROOF + PAR + 0.75, 0.1);
  // horizontal podium cornice at level 2 on fins too
  for (const e of EO) if (!e.run) boxE('concD', e, -0.05, e.gmin - 0.8, 0, e.L + 0.05, FL[2], 0.2);

  // ---------------------------------------------------------------- entrances
  const nearestRun = (x, z, nx, nz) => {
    let best = null, bd = 1e9;
    for (const e of EO) { if (!e.run) continue; if (e.n[0] * nx + e.n[1] * nz < 0.6) continue; const d = Math.hypot(e.mx - x, e.mz - z); if (d < bd) { bd = d; best = e; } }
    return best;
  };
  const lamps = [], lights = [];
  function entrance(e, sill, kind, label) {
    const s = e.L / 2, w = 3.6, dh = 3.3, dd = PROJ + 0.05;
    // recess is faked by a dark door reveal: glazed doors with steel frame, deep canopy above
    box('dark', s - w / 2 - 0.15, sill, dd - 0.02, s + w / 2 + 0.15, sill + dh + 0.1, dd + 0.03, e.F);
    doorI.push(mkM(e, s, sill + dh / 2 + 0.05, dd + 0.06, w, dh));
    for (let i = 0; i <= 4; i++) boxE('steel', e, s - w / 2 + i * w / 4 - 0.04, sill, dd + 0.06, s - w / 2 + i * w / 4 + 0.04, sill + dh, dd + 0.16);
    boxE('steel', e, s - w / 2, sill + 2.3, dd + 0.06, s + w / 2, sill + 2.38, dd + 0.16);
    boxE('conc', e, s - w / 2 - 1.0, sill + dh + 0.15, 0, s + w / 2 + 1.0, sill + dh + 0.55, 2.4);          // canopy
    boxE('accent', e, s - w / 2 - 1.0, sill + dh + 0.55 + 0.02, 2.4 - 0.12, s + w / 2 + 1.0, sill + dh + 0.55 + 0.35, 2.4);
    for (const sx of [-1, 1]) boxE('steel', e, s + sx * (w / 2 + 0.7) - 0.06, sill, 2.25, s + sx * (w / 2 + 0.7) + 0.06, sill + dh + 0.15, 2.37);   // slim posts
    // landing and stair/ramp to the ground
    const gOut = Math.min(gnd(e.A[0] + e.t[0] * s + e.n[0] * 3, e.A[1] + e.t[1] * s + e.n[1] * 3), gnd(e.A[0] + e.t[0] * s + e.n[0] * 6, e.A[1] + e.t[1] * s + e.n[1] * 6));
    if (kind === 'auto') { const k = Math.max(0, Math.min(3, Math.round((gOut - YG) / FH))); sill = Math.max(FL[k], gOut + 0.04); }
    const rise = sill - gOut;
    boxE('paving', e, s - w / 2 - 1.0, Math.min(gOut, sill) - 0.6, 0, s + w / 2 + 1.0, sill - 0.02, 3.2);       // landing slab
    if (kind === 'ramp') {
      // accessible ramp running along the wall, 1:14, down towards the lower ground; kerb and steel rail on the open side
      const pt = (ss) => gnd(e.A[0] + e.t[0] * ss + e.n[0] * 1.6, e.A[1] + e.t[1] * ss + e.n[1] * 1.6);
      const dir = pt(s - 14) < pt(s + 14) ? -1 : 1, Lr = Math.min(26, 14 * Math.max(0.5, sill - pt(s + dir * 14)));
      const s0 = s + dir * (w / 2 + 1.0), s1 = s0 + dir * Lr, y1 = sill - Lr / 14, yb = Math.min(y1, sill) - 1.2;
      const sh = new THREE.Shape([new THREE.Vector2(s0, sill - 0.02), new THREE.Vector2(s1, y1 - 0.02), new THREE.Vector2(s1, yb), new THREE.Vector2(s0, yb)]);
      const g = new THREE.ExtrudeGeometry(sh, { depth: 2.0, bevelEnabled: false }); g.translate(0, 0, 0.5);
      add('paving', g, e.F);
      const rl = (yy0, yy1, d0, d1, key) => { const sh2 = new THREE.Shape([new THREE.Vector2(s0, sill + yy0), new THREE.Vector2(s1, y1 + yy0), new THREE.Vector2(s1, y1 + yy1), new THREE.Vector2(s0, sill + yy1)]); const gg = new THREE.ExtrudeGeometry(sh2, { depth: d1 - d0, bevelEnabled: false }); gg.translate(0, 0, d0); add(key, gg, e.F); };
      rl(-0.02, 0.35, 2.4, 2.6, 'conc'); rl(0.9, 1.0, 2.42, 2.52, 'steel');
      for (let i = 0; i <= 6; i++) { const ss = s0 + (s1 - s0) * i / 6, yy = sill + (y1 - sill) * i / 6; boxE('steel', e, ss - 0.03, yy, 2.45, ss + 0.03, yy + 1.0, 2.5); }
      e.steps = 0; e.ramp = Lr;
      return { label, sill, rise, ramp: Lr, gOut };
    }
    if (rise > 0.25) {
      const n = Math.ceil(rise / 0.17), rh = rise / n, tr = 0.32;
      for (let i = 0; i < n; i++) boxE('paving', e, s - w / 2 - 1.0, gOut - 0.6, 3.2 + i * tr, s + w / 2 + 1.0, sill - 0.02 - (i + 1) * rh, 3.2 + (i + 1) * tr);
      for (const sx of [-1, 1]) { boxE('conc', e, s + sx * (w / 2 + 1.0) - 0.12, gOut - 0.6, 0.0, s + sx * (w / 2 + 1.0) + 0.12, sill + 0.9, 3.2 + n * tr); }
      e.steps = n;
    }
    lamps.push([e.A[0] + e.t[0] * (s + w / 2 + 2.1) + e.n[0] * 2.2, sill, e.A[1] + e.t[1] * (s + w / 2 + 2.1) + e.n[1] * 2.2]);
    lights.push([e.A[0] + e.t[0] * s + e.n[0] * 1.6, sill + 2.6, e.A[1] + e.t[1] * s + e.n[1] * 1.6]);
    return { label, sill, rise, steps: e.steps || 0, gOut };
  }
  const ent = [];
  const eW1 = nearestRun(-24, -172, -0.95, 0.3), eW2 = nearestRun(-28, -187, -0.95, 0.3), eE = nearestRun(18, -178, 0.95, -0.3), eN = nearestRun(-6, -201, -0.3, -1.0);
  window.__evansEdges = { eW1: eW1 && [eW1.mx, eW1.mz], eW2: eW2 && [eW2.mx, eW2.mz], eE: eE && [eE.mx, eE.mz], eN: eN && [eN.mx, eN.mz] };
  const sillOf = (e, lvl) => FL[lvl];
  if (eW1) ent.push(entrance(eW1, FL[0], 'stair', 'west stair entrance'));
  if (eW2) ent.push(entrance(eW2, FL[1], 'ramp', 'west ramp entrance'));
  if (eE) ent.push(entrance(eE, FL[2], 'auto', 'east entrance (level one)'));
  if (eN) ent.push(entrance(eN, FL[2], 'auto', 'north entrance (level one)'));

  // ---------------------------------------------------------------- roof: parapet already on edges; plant and cores in the building frame
  const TH = Math.atan2(1.65, 5.45), ex = [Math.cos(TH), -Math.sin(TH)], ev = [Math.sin(TH), Math.cos(TH)];
  const CX = -2.6, CZ = -173;
  const Wm = (u, v) => [CX + ex[0] * u + ev[0] * v, CZ + ex[1] * u + ev[1] * v];
  const rotM = new THREE.Matrix4().makeBasis(new THREE.Vector3(ex[0], 0, ex[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(ev[0], 0, ev[1])).setPosition(CX, 0, CZ);
  const bx = (key, u0, v0, u1, v1, h0, h1) => box(key, u0, h0, v0, u1, h1, v1, rotM);
  const PHs = [[-14, 14, 22, 5.0], [-12, 8, 14, 3.4], [2, 14, 8, 3.0], [-8, 4, -2, 3.2]];
  const penthouse = (u0, v0, u1, v1, h) => {
    bx('pent', u0, v0, u1, v1, ROOF, ROOF + h); bx('pent', u0 - 0.15, v0 - 0.15, u1 + 0.15, v1 + 0.15, ROOF + h, ROOF + h + 0.2);
    for (let v = v0 + 1.8; v < v1 - 1.2; v += 4.2) for (const [uu, rr] of [[u1 + 0.03, Math.PI / 2], [u0 - 0.03, -Math.PI / 2]]) {
      const [wx, wz] = Wm(uu, v); add('louvre', new THREE.PlaneGeometry(2.4, Math.min(2.0, h - 0.8)), new THREE.Matrix4().makeRotationY(rr + TH).setPosition(wx, ROOF + h / 2, wz), 0);
    }
  };
  // plant, laid out like the aerial: south elevator core, big plant room west of the court, smaller blocks north and east
  const roofBoxes = [[-13, 14, 13, 26, 6.4], [-12, -26, 4, -15, 4.6], [6, -24, 15, -15, 3.2], [8, 4, 16, 11, 2.8], [-15, 2, -9, 12, 3.0], [-4, -13, 4, -6, 3.0]];
  // (u, v) are measured from the building centre; keep only the boxes whose corners lie on the roof
  for (const [u0, v0, u1, v1, h] of roofBoxes) {
    const cs = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(([u, v]) => Wm(u, v));
    if (cs.every(([x, z]) => solidAt(x, z))) penthouse(u0, v0, u1, v1, h);
  }
  // courtyard skylight pavilion on the court floor
  {
    const cu = [-1.8, -174.7]; box('conc', cu[0] - 2.2, FL[2], cu[1] - 2.2, cu[0] + 2.2, FL[2] + 1.4, cu[1] + 2.2, rotM.clone());
  }

  // ---------------------------------------------------------------- assemble
  let tris = 0;
  for (const [k, list] of parts) {
    if (!mats[k]) { console.warn('evans: no material', k); continue; }
    const g = mergeGeometries(list, false); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mats[k]); m.name = 'evans_' + k; m.castShadow = true; m.receiveShadow = true; root.add(m);
    tris += g.attributes.position.count / 3;
  }
  const quad = new THREE.PlaneGeometry(1, 1);
  for (const k of ['glass', 'glassLit']) if (glassI[k].length) { const im = instanced(quad, mats[k], glassI[k], 'evans_' + k); im.receiveShadow = true; root.add(im); tris += 2 * glassI[k].length; }
  if (doorI.length) { root.add(instanced(quad, mats.doorGlass, doorI, 'evans_doors')); tris += 2 * doorI.length; }
  if (lamps.length) {
    const lp = lampPost(3.4), lm = lamps.map(([x, y, z]) => new THREE.Matrix4().makeTranslation(x, y, z));
    root.add(instanced(lp.post, mats.iron, lm, 'evans_lamp_posts')); root.add(instanced(lp.glass, mats.lampGlass, lm, 'evans_lamp_glass'));
    tris += (lp.post.attributes.position.count + lp.glass.attributes.position.count) / 3 * lm.length;
  }
  if (NIGHT || DUSK) for (const [i, l] of lights.slice(0, 3).entries()) { const pl = new THREE.PointLight(0xffe2b0, NIGHT ? 9 : 4, 15, 1.6); pl.position.set(...l); root.add(pl); }
  root.updateMatrixWorld(true);
  const ms = Math.round(performance.now() - t0);
  window.__evansInfo = { tris: Math.round(tris), ms, YG, gLow, gHigh, ent, FL0: FL[0], ROOF };
  console.log('[evans opus] triangles ~', Math.round(tris), 'ms', ms, 'YG', YG.toFixed(2), 'gLow', gLow.toFixed(2), 'gHigh', gHigh.toFixed(2), JSON.stringify(ent));
  // z-fighting: details lying exactly in the plane of the surface behind them are drawn over it (see ../trees/zbias.js)
  zbias(root, { evans_frameC: 1, evans_concD: 1, evans_louvre: 1 });
  return root;
}
