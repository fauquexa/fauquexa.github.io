// Stephens Hall, UC Berkeley (John Galen Howard, 1923): cream-stucco Collegiate Gothic block of several wings, round corner turrets
// on the north tower, a barrel-vaulted passage (with steps) through the middle block, an octagonal stair bay on the west, a lower
// east annex and oriels. Plan from OSM way 24025424 (rectilinear in a frame turned 16.6 deg off the campus grid), heights from OSM
// building:levels + the map manifest (19.4 m), details from the Commons photograph (opus/refs/r01.jpg). See opus/NOTES.md.
// Frame: local x = u (bearing 73.4 deg, ENE), z = v (bearing 163.4 deg, SSE), y absolute; origin = OSM node (3.41, 75.36).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { clean, boxUV, instanced } from '../doe/lib.js';
import { rng, envGradient, envNight } from '../doe/tex.js?v=2';
import { removeTreesAt } from '../trees/model.js';
import { casementTex, doorTex, nameTex, louvreTex } from './tex.js?v=2';
import { zbias } from '../trees/zbias.js';

const P0 = [3.41, 75.36], TH = 16.6 * Math.PI / 180, CT = Math.cos(TH), ST = Math.sin(TH);
const toW = (u, v) => [P0[0] + u * CT + v * ST, P0[1] - u * ST + v * CT];

// ------------------------------------------------------------------ plan: OSM outline in (u, v)
const OUT = [[0, 0], [13.24, 0], [13.22, -8.05], [22.85, -8.04], [22.86, -4.69], [27.95, -4.68], [27.92, -18.79], [39.88, -18.77], [39.93, 0.34], [31.92, 0.32], [31.94, 8.38], [16.15, 8.31],
  [16.17, 12.71], [13.9, 12.71], [13.99, 25.48], [16.55, 25.47], [16.59, 30.63], [22.14, 30.61], [22.25, 38.62], [16.02, 38.61], [16.03, 44.3], [11.49, 44.29], [11.48, 38.44], [0, 38.43],
  [-0.1, 6.9], [-3.14, 6.89], [-4.04, 5.9], [-4.04, 3.05], [-2.89, 1.57], [0.01, 1.59]];
const offsetPoly = (pts, d) => {                                   // outward offset of a polygon with positive (u,v) area (miter)
  const n = pts.length, out = [];
  for (let i = 0; i < n; i++) {
    const a = pts[(i + n - 1) % n], b = pts[i], c = pts[(i + 1) % n];
    const e1 = [b[0] - a[0], b[1] - a[1]], e2 = [c[0] - b[0], c[1] - b[1]], l1 = Math.hypot(...e1), l2 = Math.hypot(...e2);
    const n1 = [e1[1] / l1, -e1[0] / l1], n2 = [e2[1] / l2, -e2[0] / l2];
    let m = [n1[0] + n2[0], n1[1] + n2[1]]; const ml = Math.hypot(...m); m = [m[0] / ml, m[1] / ml];
    const k = d / Math.max(0.5, m[0] * n1[0] + m[1] * n1[1]);
    out.push([b[0] + m[0] * k, b[1] + m[1] * k]);
  }
  return out;
};
export const footprint = offsetPoly(OUT, 0.3).map(([u, v]) => toW(u, v));
export const carveLayers = ['zone', 'props', 'site'];
export const carveAboveY = 38.0;
const ANNEX = [[13.9, 8.2], [22.6, 8.2], [22.6, 30.7], [13.9, 30.7]];       // the lower east annex stands outside the OSM outline
export const carveRegions = [{ poly: ANNEX.map(([u, v]) => toW(u, v)), aboveY: 38.0, layers: ['zone', 'props', 'site'] }];

// ------------------------------------------------------------------ levels (absolute y). Ground: 40.6 S, 41 W, 44.5 N, 46.4 NE
const FL = [41.3, 45.7, 50.1, 54.5];            // floor levels L1..L4 (storey 4.4 m)
const YW = 58.6, YB = 59.7, YC = 59.2, YQ = 49.8, PAR = 0.75;
// non-overlapping blocks tiling the outline + the annex: [u0, u1, v0, v1, roof, name]
const BLOCKS = [
  [0, 13.24, 0, 8.31, YW, 'A1'], [0, 13.9, 8.31, 30.63, YW, 'A2'], [13.9, 16.17, 8.31, 12.71, YW, 'AE1'], [13.9, 16.55, 25.47, 30.63, YW, 'AE2'],
  [0, 22.25, 30.63, 38.5, YW, 'S'], [11.49, 16.03, 38.5, 44.3, YW + 0.6, 'ST'],
  [13.24, 22.85, -8.05, 8.31, YB, 'B'], [22.85, 31.94, -4.68, 8.31, YW, 'E'], [27.93, 31.94, -18.78, -4.68, YC, 'C1'], [31.94, 39.9, -18.78, 0.33, YC, 'C2'],
  [16.17, 22.25, 8.31, 12.71, YQ, 'Q1'], [13.9, 22.25, 12.71, 25.47, YQ, 'Q2'], [16.55, 22.25, 25.47, 30.63, YQ, 'Q3'],
];
const BAY = [[0, 6.9], [-3.14, 6.89], [-4.04, 5.9], [-4.04, 3.05], [-2.89, 1.57], [0, 1.59]];   // octagonal stair bay on the west face (OSM)
// the old generic block has trim, pilasters and a roof tower reaching up to 2.3 m beyond the OSM outline (centroids outside the polygon survive the carve):
// clear zone + props in a 2.6 m margin round every block (rects, so there is no self-overlap of an offset polygon)
{ const m = 2.6, rp = (u0, u1, v0, v1) => [[u0 - m, v0 - m], [u1 + m, v0 - m], [u1 + m, v1 + m], [u0 - m, v1 + m]].map(([u, v]) => toW(u, v));
  for (const b of BLOCKS) carveRegions.push({ poly: rp(b[0], b[1], b[2], b[3]), aboveY: 36, layers: ['zone', 'props'] });
  carveRegions.push({ poly: rp(-4.04, 0, 1.57, 6.9), aboveY: 36, layers: ['zone', 'props'] }); }
const PC = 25.4, PW = 3.0, PR = 1.5, PH = 3.5;       // passage axis u, opening width, radius, opening height above its own floor
const YN = 43.75, YS = 40.95, VN = -4.68, VS = 8.31, VST = 2.4;   // passage floor at the north / south portals; the stair runs v 2.4..8.31

export const KILL = [[6.5, 71.5], [43.5, 48.5], [11.5, 69.5], [42.5, 72.5]];                                // trunk bases (x, z) of the old trees that clip the building (opus/check.js)
export function clearTrees(treesRoot) { return removeTreesAt(treesRoot, KILL, 0.7); }

class Geo {
  constructor(scale) { this.parts = new Map(); this.scale = scale || {}; }
  add(key, geo, m, o = {}) {
    const g = clean(o.keep ? geo : geo.clone());
    if (m) g.applyMatrix4(m);
    if (o.uv !== false) boxUV(g, this.scale[key] ?? 1);
    if (!this.parts.has(key)) this.parts.set(key, []);
    this.parts.get(key).push(g); return this;
  }
}
const MT = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
const archPts = (s0, s1, y0, y1, n = 14) => { const r = (s1 - s0) / 2, c = (s0 + s1) / 2, ys = y1 - r, p = [[s0, y0], [s1, y0], [s1, ys]]; for (let k = 1; k < n; k++) { const a = Math.PI * k / n; p.push([c + r * Math.cos(a), ys + r * Math.sin(a)]); } p.push([s0, ys]); return p; };
const shapeOf = (pts, holes = []) => { const s = new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b))); for (const h of holes) s.holes.push(new THREE.Path(h.map(([a, b]) => new THREE.Vector2(a, b)))); return s; };
function flatPoly(ptsUV, y) {                                      // horizontal polygon facing up
  const v2 = ptsUV.map(([u, v]) => new THREE.Vector2(u, v)), tri = THREE.ShapeUtils.triangulateShape(v2, []), pos = [];
  for (const t of tri) { const a = ptsUV[t[0]], b = ptsUV[t[1]], c = ptsUV[t[2]]; const cr = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); const o = cr > 0 ? [0, 2, 1] : [0, 1, 2]; for (const k of o) pos.push(ptsUV[t[k]][0], y, ptsUV[t[k]][1]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
}

export async function build(THREE_, ctx) {
  const t0 = performance.now();
  window.__stephensCtx = ctx;
  const T = ctx.time || 'day', NIGHT = T === 'night', DUSK = T === 'dusk';
  const root = new THREE.Group(); root.name = 'stephens'; root.position.set(P0[0], 0, P0[1]); root.rotation.y = TH;
  const R = rng(1923);
  const ground = (u, v) => ctx.sampleGround(...toW(u, v));

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const tp = (name, s, color, o = {}) => { const t = ctx.texPair(name); for (const k of [t.albedo, t.normal]) { k.repeat.set(s, s); k.wrapS = k.wrapT = THREE.RepeatWrapping; } return new THREE.MeshStandardMaterial({ map: t.albedo, normalMap: t.normal, color, roughness: 0.92, ...o }); };
  const sash = (o) => new THREE.MeshStandardMaterial({ roughness: 0.25, metalness: 0.2, envMap: env, envMapIntensity: 0.7, ...o });
  const E_WIN = NIGHT ? 1.3 : DUSK ? 0.75 : 0, lampE = NIGHT ? 3.2 : DUSK ? 1.6 : 0.1;
  const mats = {
    stucco: tp('cream_stucco', 1, 0xfffadc, { side: THREE.DoubleSide }),
    trim: tp('cream_stucco', 1, 0xfffcec),
    base: tp('light_concrete', 1, 0xf2ecde),
    roof: tp('flat_gravel_roof', 1, 0xdfdcd4, { side: THREE.DoubleSide }),
    iron: new THREE.MeshStandardMaterial({ color: 0x2b3430, roughness: 0.5, metalness: 0.5, envMap: env, envMapIntensity: 0.4 }),
    pipe: new THREE.MeshStandardMaterial({ color: 0xb5aa88, roughness: 0.7, metalness: 0.2 }),
    louvre: new THREE.MeshStandardMaterial({ map: louvreTex(), roughness: 0.8 }),
    name: new THREE.MeshStandardMaterial({ map: nameTex(), roughness: 0.7 }),
    door: new THREE.MeshStandardMaterial({ map: doorTex(), emissive: 0xffffff, emissiveMap: doorTex({ lit: true }), emissiveIntensity: NIGHT ? 1.0 : DUSK ? 0.5 : 0, roughness: 0.6 }),
    lamp: new THREE.MeshStandardMaterial({ color: 0xf2e6c0, emissive: 0xffcf7a, emissiveIntensity: lampE, roughness: 0.3 }),
    tunnel: new THREE.MeshStandardMaterial({ color: 0x8a7f66, roughness: 0.95, side: THREE.DoubleSide }),
    tfloor: tp('light_concrete', 1, 0xb8b2a4),
  };
  const G = new Geo({ stucco: 1 / 3, trim: 1 / 3, base: 1 / 3, roof: 1 / 3, tunnel: 1 / 3, tfloor: 1 / 2, louvre: 1 / 2 });
  const winMats = {};
  const winMat = (cols, lit) => (winMats[cols + (lit ? 'L' : 'D')] ||= (lit
    ? sash({ map: casementTex({ cols, seed: 5 }), emissive: 0xffffff, emissiveMap: casementTex({ cols, lit: true }), emissiveIntensity: E_WIN })
    : sash({ map: casementTex({ cols, seed: 3 }) })));
  const wins = { '1D': [], '1L': [], '2D': [], '2L': [], '3D': [], '3L': [] };
  const doors = [];

  // ---------------------------------------------------------------- faces: every exposed wall, with its own frame (s along, y up, z out)
  const faces = [];
  function mkFace(P, Q, n, roof, key, flatBottom) {
    const t = [n[1], -n[0]], sP = P[0] * t[0] + P[1] * t[1], sQ = Q[0] * t[0] + Q[1] * t[1];
    const O = sP <= sQ ? P : Q, L = Math.abs(sQ - sP);
    if (L < 0.3) return null;
    const F = new THREE.Matrix4().makeBasis(new THREE.Vector3(t[0], 0, t[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(n[0], 0, n[1])).setPosition(O[0], 0, O[1]);
    const f = { key, n, t, O, L, roof, F, flat: flatBottom, ex: [], tall: roof > YW + 0.1 };
    f.pt = (s, z = 0) => [O[0] + t[0] * s + n[0] * z, O[1] + t[1] * s + n[1] * z];
    f.M = (s, y, z = 0) => new THREE.Matrix4().multiplyMatrices(F, MT(s, y, z));
    f.sOf = (c) => (Math.abs(t[0]) > 0.5 ? (c - O[0]) * t[0] : (c - O[1]) * t[1]);   // s from the coordinate along the face (u for N/S faces, v for E/W)
    const nn = Math.max(1, Math.ceil(L)), raw = [];
    for (let k = 0; k <= nn; k++) { const p = f.pt(L * k / nn, 0.35); raw.push(flatBottom ? flatBottom : ground(p[0], p[1])); }
    f.gs = raw.map((_, k) => L * k / nn);
    f.g = raw.map((_, k) => (flatBottom ? flatBottom : (raw[Math.max(0, k - 1)] + raw[k] * 2 + raw[Math.min(nn, k + 1)]) / 4));
    f.gAt = (s) => { const x = Math.min(nn - 1e-6, Math.max(0, s / L * nn)), i = Math.floor(x), a = x - i; return f.g[i] * (1 - a) + f.g[i + 1] * a; };
    faces.push(f); return f;
  }
  const near = (a, b) => Math.abs(a - b) < 0.2;
  for (const X of BLOCKS) {                                        // rect edges minus what neighbours cover; covered stretches become step walls where X is taller
    const [u0, u1, v0, v1, roof, name] = X;
    const sides = [['N', [0, -1], v0, u0, u1, 'v'], ['S', [0, 1], v1, u0, u1, 'v'], ['W', [-1, 0], u0, v0, v1, 'u'], ['E', [1, 0], u1, v0, v1, 'u']];
    for (const [sd, n, c, a, b, ax] of sides) {
      const cover = [];
      for (const Y of BLOCKS) {
        if (Y === X) continue;
        let ok, ya, yb;
        if (ax === 'v') { ok = near(n[1] < 0 ? Y[3] : Y[2], c); ya = Y[0]; yb = Y[1]; } else { ok = near(n[0] < 0 ? Y[1] : Y[0], c); ya = Y[2]; yb = Y[3]; }
        const lo = Math.max(a, ya), hi = Math.min(b, yb);
        if (ok && hi - lo > 0.1) cover.push([lo, hi, Y[4]]);
      }
      cover.sort((p, q) => p[0] - q[0]);
      let cur = a; const segs = [];
      for (const [lo, hi, yr] of cover) { if (lo > cur + 0.05) segs.push([cur, lo, null]); segs.push([Math.max(lo, cur), hi, yr]); cur = Math.max(cur, hi); }
      if (cur < b - 0.05) segs.push([cur, b, null]);
      for (const [lo, hi, yr] of segs) {
        if (yr !== null && !(roof > yr + 0.05)) continue;
        const P = ax === 'v' ? [lo, c] : [c, lo], Q = ax === 'v' ? [hi, c] : [c, hi];
        mkFace(P, Q, n, roof, name + '.' + sd + (yr === null ? '' : '*'), yr === null ? 0 : yr);
      }
    }
  }
  for (let i = 0; i < BAY.length - 1; i++) {                       // the west bay: polygon edges (outward normal = (ev, -eu) for this orientation)
    const a = BAY[i], b = BAY[i + 1], e = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...e);
    mkFace(a, b, [e[1] / l, -e[0] / l], YW, 'bay.' + i, 0);
  }
  const byKey = (k) => faces.find((f) => f.key === k);

  // ---------------------------------------------------------------- openings and features per face (coordinates are along-face u or v)
  const portal = (f, floorY) => { const sc = f.sOf(PC); const o = { arch: true, sc, s0: sc - PR - 0.45, s1: sc + PR + 0.45, spring: floorY + PH - PR, floorY, fMin: 0, fMax: 1 }; f.ex.push(o); return o; };
  const pN = byKey('E.N') && portal(byKey('E.N'), YN), pS = byKey('E.S') && portal(byKey('E.S'), YS);
  const DOORS = [['bay.0', -1.6, 1.5, 2.55], ['A2.W', 26.5, 1.3, 2.3]];
  for (const [k, c, w, h] of DOORS) { const f = byKey(k); if (!f) continue; const sc = f.sOf(c); f.ex.push({ door: true, sc, w, h, s0: sc - w / 2 - 0.35, s1: sc + w / 2 + 0.35, fMin: 0, fMax: 0 }); }
  // oriels: [face, coordinate along it, width, first floor, last floor]
  const ORIELS = [['A2.W', 15.5, 3.4, 2, 3], ['A2.W', 31 - 9, 3.4, 2, 3], ['S.W', 35, 3.4, 2, 3], ['A1.N', 6.6, 3.8, 2, 3], ['C2.S', 36.0, 5.2, 2, 3], ['B.N', 18.0, 3.4, 1, 2],
    ['S.S', 5.5, 3.0, 1, 3], ['C2.E', -9, 3.6, 2, 3]];
  for (const [k, c, w, fa, fb] of ORIELS) {
    const f = byKey(k); if (!f) continue; const sc = f.sOf(c);
    if (sc - w / 2 < 0.9 || sc + w / 2 > f.L - 0.9) continue;
    f.ex.push({ oriel: true, sc, w, fa, fb, s0: sc - w / 2 - 0.25, s1: sc + w / 2 + 0.25, fMin: fa, fMax: fb });
  }

  // ---------------------------------------------------------------- wall surface of a face, with the arched notches for portals
  function wallGeo(f) {
    const top = f.roof + PAR, pts = [], nn = f.gs.length - 1;
    const bot = (s) => (f.flat ? f.flat : f.gAt(s) - 0.5);
    let k = 0;
    const pushBot = (s1) => { while (k <= nn && f.gs[k] < s1 - 1e-6) { pts.push([f.gs[k], bot(f.gs[k])]); k++; } };
    for (const o of f.ex.filter((e) => e.arch).sort((a, b) => a.s0 - b.s0)) {
      const sa = o.sc - PR, sb = o.sc + PR;
      pushBot(sa); pts.push([sa, bot(sa)], [sa, o.spring]);
      for (let j = 1; j < 14; j++) { const a = Math.PI - Math.PI * j / 14; pts.push([o.sc + PR * Math.cos(a), o.spring + PR * Math.sin(a)]); }
      pts.push([sb, o.spring], [sb, bot(sb)]);
      while (k <= nn && f.gs[k] <= sb + 1e-6) k++;
    }
    pushBot(f.L - 1e-3); pts.push([f.L, bot(f.L)], [f.L, top], [0, top]);
    for (let i = pts.length - 1; i > 0; i--) if (Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) < 1e-4) pts.splice(i, 1);
    if (Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 1e-4) pts.pop();
    const tri = THREE.ShapeUtils.triangulateShape(pts.map(([s, y]) => new THREE.Vector2(s, y)), []), pos = [];
    { let pa = 0, ta = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; pa += a[0] * b[1] - b[0] * a[1]; } for (const [a, b, c] of tri) ta += Math.abs((pts[b][0] - pts[a][0]) * (pts[c][1] - pts[a][1]) - (pts[b][1] - pts[a][1]) * (pts[c][0] - pts[a][0])); f.dbg = [Math.abs(pa).toFixed(1), ta.toFixed(1), pts.length, tri.length]; }
    for (const [a, b, c] of tri) for (const i of [a, b, c]) { const p = f.pt(pts[i][0]); pos.push(p[0], pts[i][1], p[1]); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const A = new THREE.Vector3().fromArray(pos, 0), B = new THREE.Vector3().fromArray(pos, 3), C = new THREE.Vector3().fromArray(pos, 6);
    const nrm = B.sub(A).cross(C.sub(A));
    if (nrm.x * f.n[0] + nrm.z * f.n[1] < 0) { const p = g.attributes.position.array; for (let i = 0; i < p.length; i += 9) for (let q = 0; q < 3; q++) { const t = p[i + 3 + q]; p[i + 3 + q] = p[i + 6 + q]; p[i + 6 + q] = t; } }
    g.computeVertexNormals(); return g;
  }
  const box = (key, f, s, y, z, w, h, d) => G.add(key, new THREE.BoxGeometry(w, h, d), f.M(s, y, z));
  const free = (f, pad, test) => {                                 // stretches of the face clear of the selected openings
    const bad = f.ex.filter(test).map((e) => [e.s0 - pad, e.s1 + pad]).sort((a, b) => a[0] - b[0]);
    let cur = 0; const out = [];
    for (const [a, b] of bad) { if (a > cur + 0.05) out.push([cur, a]); cur = Math.max(cur, b); }
    if (cur < f.L - 0.05) out.push([cur, f.L]); return out;
  };

  // ---------------------------------------------------------------- window: surround, sill and glazing (instanced)
  const lit = () => (NIGHT ? R() < 0.42 : DUSK ? R() < 0.25 : R() < 0.3);
  const WINF = [{ sill: 1.25, h: 1.75 }, { sill: 1.0, h: 2.2 }, { sill: 1.0, h: 2.2 }, { sill: 0.95, h: 2.35 }];
  let nWin = 0;
  function window_(f, s, fi, w, h, sill, zo = 0) {
    const y0 = FL[fi] + sill, cols = Math.min(3, Math.max(1, Math.round(w / 1.0)));
    wins[cols + (lit() ? 'L' : 'D')].push(f.M(s, y0 + h / 2, zo + 0.03).scale(new THREE.Vector3(w, h, 1)));
    const fw = 0.14, d = 0.1;
    box('trim', f, s - w / 2 - fw / 2, y0 + h / 2, zo + d / 2 + 0.01, fw, h + 2 * fw, d); box('trim', f, s + w / 2 + fw / 2, y0 + h / 2, zo + d / 2 + 0.01, fw, h + 2 * fw, d);
    box('trim', f, s, y0 + h + fw / 2, zo + d / 2 + 0.01, w + 2 * fw + 0.04, fw, d);
    box('trim', f, s, y0 - 0.07, zo + 0.09, w + 2 * fw + 0.3, 0.13, 0.17);
    nWin++;
  }

  // ---------------------------------------------------------------- stone arch surround (portals, doors)
  function ring(f, sc, w, y0, y1, depth, bw) {
    const eg = new THREE.ExtrudeGeometry(shapeOf(archPts(sc - w / 2 - bw, sc + w / 2 + bw, y0 - 0.6, y1 + bw), [archPts(sc - w / 2, sc + w / 2, y0 - 0.4, y1)]), { depth, bevelEnabled: false });
    G.add('trim', eg, f.M(0, 0, 0.0));
    box('trim', f, sc, y1 + bw * 0.9, depth * 0.7, 0.42, 0.5, depth * 1.4);                                                    // keystone
    const ys = y1 - w / 2;
    for (const sd of [-1, 1]) box('trim', f, sc + sd * (w / 2 + bw / 2), ys, depth * 0.7, bw + 0.14, 0.26, depth * 1.4);        // imposts
  }
  // brick-coloured stoop in front of a door: landing + risers down to the ground, handrails
  function stoop(f, sc, fy, w) {
    const top = fy - 0.04, dep = 1.7, pr = f.pt(sc, dep + 1.0), g = ground(pr[0], pr[1]);
    const n = Math.max(1, Math.round((top - g) / 0.17)), rise = (top - g) / n, tread = 0.33;
    box('base', f, sc, (g - 0.4 + top) / 2, dep / 2, w + 0.9, top - g + 0.4, dep);
    for (let i = 0; i < n; i++) { const ti = top - (i + 1) * rise; box('base', f, sc, (g - 0.4 + ti) / 2, dep + tread * i + tread / 2, w + 0.9, ti - g + 0.4, tread); }
    if (n >= 2) for (const sd of [-1, 1]) {
      const s = sc + sd * (w / 2 + 0.38), len = n * tread;
      box('iron', f, s, top + 0.5, dep + 0.1, 0.05, 1.0, 0.05); box('iron', f, s, top - n * rise + 0.5, dep + len, 0.05, 1.0, 0.05);
      const dy = n * rise, ln = Math.hypot(len, dy), ang = Math.atan2(dy, len);
      const m = f.M(s, top + 0.95 - dy / 2, dep + len / 2).multiply(new THREE.Matrix4().makeRotationX(ang));
      G.add('iron', new THREE.BoxGeometry(0.05, 0.05, ln), m);
    }
    return { n, g };
  }

  const lampLights = [];
  for (const f of faces) for (const o of f.ex) {
    if (o.arch) {
      const y1 = o.floorY + PH;
      ring(f, o.sc, PW, o.floorY, y1, 0.22, 0.42);
      const yb = y1 + 0.42 + 0.72;
      box('trim', f, o.sc, yb, 0.06, 4.1, 0.72, 0.12);
      G.add('name', new THREE.PlaneGeometry(3.7, 0.46), f.M(o.sc, yb, 0.135), { uv: false });
      for (const sd of [-1, 1]) {                                  // wall lanterns on the piers either side of the portal
        const s = o.sc + sd * (PR + 0.45 + 0.42); if (s < 0.4 || s > f.L - 0.4) continue;
        const y = o.floorY + 2.3;
        box('iron', f, s, y + 0.05, 0.14, 0.06, 0.55, 0.06); box('iron', f, s, y + 0.34, 0.2, 0.05, 0.04, 0.3);
        G.add('lamp', new THREE.CylinderGeometry(0.12, 0.09, 0.36, 8), f.M(s, y - 0.12, 0.34));
      }
      const p = f.pt(o.sc, 1.2); lampLights.push([p[0], o.floorY + 3.0, p[1], 8]);
    }
    if (o.door) {
      const sc = o.sc, w = o.w, h = o.h, g = f.gAt(sc), fy = Math.max(FL[0] + 0.05, g + 0.08);
      ring(f, sc, w, fy, fy + h, 0.16, 0.34);
      const dg = new THREE.ShapeGeometry(shapeOf(archPts(sc - w / 2, sc + w / 2, fy, fy + h)));   // arch-headed leaf, UV over its bounding box
      { const p = dg.attributes.position, uv = dg.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - (sc - w / 2)) / w, (p.getY(i) - fy) / h); }
      G.add('door', dg, f.M(0, 0, 0.05), { uv: false });
      stoop(f, sc, fy, w);
      G.add('lamp', new THREE.SphereGeometry(0.16, 10, 8), f.M(sc, fy + h + 0.85, 0.34)); box('iron', f, sc, fy + h + 0.7, 0.2, 0.05, 0.25, 0.05);
      const p = f.pt(sc, 1.2); lampLights.push([p[0], fy + h + 0.6, p[1], 6]);
    }
    if (o.oriel) {                                                  // projecting bay: corbelled box carrying its own windows
      const { sc, w, fa, fb } = o, dep = 0.95, yb = FL[fa] + 0.55, yt = FL[fb] + 3.55;
      box('stucco', f, sc, (yb + yt) / 2, dep / 2, w, yt - yb, dep);
      for (let k = 0; k < 3; k++) box('trim', f, sc, yb - 0.1 - k * 0.2, dep / 2 - 0.1 * k, w - 0.3 * k, 0.2, dep - 0.2 * k);
      box('trim', f, sc, yt + 0.12, dep / 2 + 0.06, w + 0.24, 0.24, dep + 0.12);
      for (let fi = fa; fi <= fb; fi++) window_(f, sc, fi, w - 0.8, WINF[fi].h - 0.1, WINF[fi].sill + 0.1, dep);
      o.dep = dep;
    }
  }

  // ---------------------------------------------------------------- generic dressing per face
  function dress(f) {
    const L = f.L, top = f.roof + PAR, ops = f.ex.filter((e) => e.arch);
    const nb = Math.max(1, Math.round(L / 1.5));
    if (!f.flat) for (let k = 0; k < nb; k++) {                    // plinth following the ground
      const a = L * k / nb, b = L * (k + 1) / nb, sc = (a + b) / 2;
      if (f.ex.some((e) => (e.arch || e.door) && sc > e.s0 && sc < e.s1)) continue;
      const g = f.gAt(sc), topB = g + 0.6;
      box('base', f, sc, (g - 0.55 + topB) / 2, 0.035, b - a + 0.01, topB - (g - 0.55), 0.07);
    }
    for (const [a, b] of free(f, 0.0, () => false)) {              // cornice, coping
      const w = b - a, sc = (a + b) / 2;
      box('trim', f, sc, f.roof - 0.40, 0.1, w, 0.44, 0.2); box('trim', f, sc, f.roof - 0.1, 0.06, w, 0.2, 0.12); box('trim', f, sc, top + 0.07, 0.07, w, 0.14, 0.16);
    }
    for (const [a, b] of free(f, 0.55, (e) => e.arch)) {           // string courses at the floor lines
      const w = b - a, sc = (a + b) / 2;
      for (let i = 1; i < FL.length; i++) if (FL[i] > (f.flat || 0) + 0.3 && FL[i] < f.roof - 3) box('trim', f, sc, FL[i] - 0.1, 0.045, w, 0.3, 0.09);
    }
    // windows: bays at an even pitch, groups of 2-3 casements
    const margin = f.tall ? 1.7 : 1.35, pitch = f.key[0] === 'Q' ? 3.1 : 3.4, usable = L - 2 * margin;
    if (usable > 0.9) {
      const nb2 = Math.max(1, Math.round(usable / pitch)), p = usable / nb2;
      for (let b = 0; b < nb2; b++) {
        const sc = margin + p * (b + 0.5);
        for (let fi = 0; fi < FL.length; fi++) {
          if (FL[fi] + 3.4 > f.roof - 0.2) continue;
          if (f.flat && FL[fi] < f.flat - 0.1) continue;
          let w = Math.max(1.0, Math.min(p - 1.5, fi === 0 ? 1.9 : 2.1));
          if (L < 6) w = Math.min(w, 1.1);
          if (b % 3 === 1 && p > 3.6 && fi > 0) w = Math.min(p - 1.3, 3.1);
          if (f.ex.some((e) => sc + w / 2 + 0.3 > e.s0 && sc - w / 2 - 0.3 < e.s1 && fi >= e.fMin && fi <= e.fMax)) continue;
          const wf = WINF[fi];
          if (!f.flat && FL[fi] + wf.sill < f.gAt(sc) + 0.3) continue;
          window_(f, sc, fi, w, wf.h, wf.sill);
        }
      }
    }
    if (L > 6 && !f.flat) { const g = f.gAt(0.45); G.add('pipe', new THREE.CylinderGeometry(0.05, 0.05, f.roof - g - 0.6, 6), f.M(0.45, (g + f.roof - 0.6) / 2, 0.12)); }
  }
  for (const f of faces) { G.add('stucco', wallGeo(f), null, { keep: true }); dress(f); }

  // ---------------------------------------------------------------- roofs
  for (const [u0, u1, v0, v1, y] of BLOCKS) G.add('roof', new THREE.PlaneGeometry(u1 - u0, v1 - v0).rotateX(-Math.PI / 2), MT((u0 + u1) / 2, y, (v0 + v1) / 2));
  G.add('roof', flatPoly(BAY.map(([u, v]) => [u, v]), YW), null, { keep: true });
  const RB = [[6.5, 19, 3.4, 3.4, 2.4, YW], [3, 12, 0.9, 0.9, 1.3, YW], [10.5, 26, 0.9, 0.9, 1.3, YW], [8, 34.3, 3.2, 2.6, 2.2, YW], [17.5, -1, 2.6, 2.2, 1.7, YB], [18, 3.5, 0.9, 0.9, 1.2, YB],
    [35.5, -9.5, 4.2, 3.2, 2.6, YC], [30, -13, 1.2, 1.2, 1.5, YC], [27.4, 3, 2.0, 2.0, 0.8, YW], [18.5, 19, 2.0, 2.0, 0.9, YQ]];
  for (const [u, v, w, d, h, y] of RB) G.add('louvre', new THREE.BoxGeometry(w, h, d), MT(u, y + h / 2, v));
  for (const [u, v, w, d, h, y] of RB) G.add('trim', new THREE.BoxGeometry(w + 0.2, 0.14, d + 0.2), MT(u, y + h + 0.07, v));

  // ---------------------------------------------------------------- tower turrets (north corners of block B) and buttresses (block C)
  const seat = (u, v) => ground(u, v) - 0.6;
  for (const [u, v] of [[13.24, -8.05], [22.85, -8.04]]) {
    const y0 = seat(u, v), top = YB + PAR - 0.05;
    G.add('stucco', new THREE.CylinderGeometry(1.25, 1.3, top - y0, 20), MT(u, (y0 + top) / 2, v));
    for (const fy of [FL[1], FL[2], FL[3]]) G.add('trim', new THREE.CylinderGeometry(1.38, 1.38, 0.28, 20), MT(u, fy - 0.1, v));
    G.add('trim', new THREE.CylinderGeometry(1.45, 1.4, 0.3, 20), MT(u, top - 0.15, v));
    G.add('trim', new THREE.CylinderGeometry(1.2, 1.4, 0.16, 20), MT(u, top + 0.08, v));
  }
  for (const [u, v] of [[27.93, -18.78], [39.9, -18.78], [39.9, 0.33]]) {
    const y0 = seat(u, v), top = YC + PAR + 0.5;
    G.add('stucco', new THREE.BoxGeometry(1.5, top - y0, 1.5), MT(u, (y0 + top) / 2, v));
    G.add('trim', new THREE.BoxGeometry(1.75, 0.3, 1.75), MT(u, top + 0.15, v));
    for (const fy of [FL[1], FL[2], FL[3]]) G.add('trim', new THREE.BoxGeometry(1.64, 0.26, 1.64), MT(u, fy - 0.1, v));
  }

  // ---------------------------------------------------------------- the passage: vaulted tunnel and stair
  const yf = (v) => (v <= VST ? YN : YN + (YS - YN) * (v - VST) / (VS - VST));
  const ringAt = (v) => {
    const y = yf(v), sp = y + PH - PR, p = [[PC - PR, y - 0.3, v], [PC - PR, sp, v]];
    for (let j = 1; j < 14; j++) { const a = Math.PI - Math.PI * j / 14; p.push([PC + PR * Math.cos(a), sp + PR * Math.sin(a), v]); }
    p.push([PC + PR, sp, v], [PC + PR, y - 0.3, v]); return p;
  };
  { const st = [VN, VST, VS].map(ringAt), pos = [];
    for (let s = 0; s < st.length - 1; s++) for (let i = 0; i < st[s].length - 1; i++) { const a = st[s][i], b = st[s][i + 1], c = st[s + 1][i + 1], d = st[s + 1][i]; for (const q of [a, b, c, a, c, d]) pos.push(...q); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); G.add('tunnel', g, null, { keep: true }); }
  G.add('tfloor', new THREE.BoxGeometry(PW + 0.2, 0.7, VST - VN + 0.02), MT(PC, YN - 0.35, (VN + VST) / 2));
  const NSTEP = 16, tr = (VS - VST) / NSTEP, rs = (YN - YS) / NSTEP;
  for (let i = 0; i < NSTEP; i++) { const top = YN - rs * (i + 1), v0 = VST + i * tr; G.add('tfloor', new THREE.BoxGeometry(PW + 0.2, top - (YS - 0.6), tr + 0.01), MT(PC, (top + YS - 0.6) / 2, v0 + tr / 2)); }
  for (const [v, y] of [[-1.2, YN], [5.2, yf(5.2)]]) { G.add('lamp', new THREE.SphereGeometry(0.2, 10, 8), MT(PC, y + 3.05, v)); G.add('iron', new THREE.CylinderGeometry(0.02, 0.02, 0.4, 5), MT(PC, y + 3.4, v)); }
  for (const sd of [-1, 1]) G.add('iron', new THREE.BoxGeometry(0.05, 0.05, VS - VST), (() => { const m = MT(PC + sd * (PR - 0.05), (YN + YS) / 2 + 0.95, (VS + VST) / 2); return m.multiply(new THREE.Matrix4().makeRotationX(-Math.atan2(YN - YS, VS - VST))); })());

  // ---------------------------------------------------------------- assemble
  let tris = 0;
  for (const [k, list] of G.parts) {
    const g = mergeGeometries(list, false); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mats[k]); m.name = 'stephens_' + k; m.castShadow = true; m.receiveShadow = true; root.add(m); tris += g.attributes.position.count / 3;
  }
  const plane = new THREE.PlaneGeometry(1, 1);
  for (const k of Object.keys(wins)) if (wins[k].length) { const im = instanced(plane, winMat(+k[0], k[1] === 'L'), wins[k], 'stephens_glass' + k); im.castShadow = false; im.receiveShadow = false; root.add(im); tris += wins[k].length * 2; }
  if (NIGHT || DUSK) for (const [u, y, v, I] of lampLights.slice(0, 4)) { const pl = new THREE.PointLight(0xffc477, NIGHT ? I : I * 0.5, 12, 1.6); pl.position.set(u, y, v); root.add(pl); }
  root.updateMatrixWorld(true);
  const ms = Math.round(performance.now() - t0);
  root.userData.triangles = Math.round(tris);
  window.__stephens = { tris: Math.round(tris), ms, windows: nWin, faces: faces.map((f) => [f.key, +f.L.toFixed(1), Math.round(f.roof * 10) / 10, f.flat, f.dbg, f.g.map((x) => +x.toFixed(1)).join(',')]), OUT, BLOCKS, toW, FL };
  console.log('[stephens] triangles ~', Math.round(tris), 'windows', nWin, 'faces', faces.length, 'ms', ms);
  if (new URLSearchParams(location.search).get('dbg')) root.traverse((m) => { if (m.isMesh && !m.isInstancedMesh) { m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox; console.log('[stephens bbox] ' + m.name + ' ' + [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z].map((x) => x.toFixed(1)).join(',')); const p = m.geometry.attributes.position; const bad = []; for (let i = 0; i < p.count; i += 3) { const y = Math.max(p.getY(i), p.getY(i + 1), p.getY(i + 2)); if (y > 61 || Math.min(p.getY(i), p.getY(i + 1), p.getY(i + 2)) < 30) bad.push([p.getX(i), p.getY(i), p.getZ(i), p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)].map((x) => x.toFixed(1)).join(',')); } if (bad.length) console.log('[stephens bad] ' + m.name + ' n=' + bad.length + ' ' + bad.slice(0, 4).join(' / ')); } });
  if (new URLSearchParams(location.search).get('dbg')) console.log('[stephens faces] ' + window.__stephens.faces.map((x) => x.join(' | ')).join(' ## '));
  // z-fighting: details lying exactly in the plane of the surface behind them are drawn over it (see ../trees/zbias.js)
  zbias(root, { stephens_base: 1, stephens_trim: 2, stephens_glass1D: 1, stephens_glass1L: 1, stephens_glass2D: 1, stephens_glass2L: 1, stephens_glass3D: 1, stephens_glass3L: 1 });
  return root;
}
