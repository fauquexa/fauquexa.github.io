// Dwinelle Hall, UC Berkeley (Ernest Weihe, Edward Frick, Lawrence Kruse; 1949-52, enlarged 1996-98). OSM relation 18934: a big irregular
// reinforced-concrete complex on a slope: a 7-storey office ring (wings A-G round the Ishi Court courtyard) on the old campus axis, a
// classroom block aligned with the city grid (plaza facade with three entrances and a balcony, low lecture-hall block behind it, a cross
// wing to the east, a long south wing). Cream stucco walls with rows of steel-sash windows, hipped terracotta-tile roofs with wide eaves,
// flat gravel roofs over the courtyard arms. Frames: each wing is a rectangle in its own rotated frame (F). Sources and rounds: opus/NOTES.md.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { clean, boxUV } from '../doe/lib.js';
import { envGradient, envNight, rng } from '../doe/tex.js?v=2';
import { splitTrees } from '../trees/model.js';
import { facadeTex, stuccoTex, doorTex, KINDS } from './tex.js?v=2';
import { zbias } from '../trees/zbias.js';

// ------------------------------------------------------------------ plan
const OUT = [[-210.05, 118.41], [-237.27, 126.32], [-237.81, 124.65], [-238.27, 123.21], [-236.86, 122.63], [-242.69, 102.49], [-235.63, 99.98], [-239.92, 86.23], [-271.56, 96.13], [-301.97, 105.65], [-285.71, 159.68], [-278.75, 157.34], [-273.41, 155.53], [-273.63, 154.99], [-260.9, 151.31], [-255.97, 172.98], [-252.12, 189.88], [-256.78, 190.87], [-256.25, 195.49], [-260.43, 196.26], [-257.99, 211.17], [-191.91, 200.29], [-193.1, 192.95], [-194.32, 185.5], [-198.82, 186.28], [-199.6, 181.55], [-216.04, 184.28], [-217.85, 176.68], [-220.87, 162.96], [-221.77, 158.89], [-222.45, 155.8], [-225.19, 143.15], [-209.25, 138.56], [-210.4, 134.1], [-208.27, 133.43], [-206.04, 132.71], [-208.09, 125.38]];
const FR = { R: [[-301.97, 105.65], -17.4], X: [[-237.27, 126.32], -16.8], C: [[-225.19, 143.15], -12.5], S: [[-191.91, 200.29], -9.4] };
const fw = (f, u, v) => { const [[ox, oz], th] = FR[f], t = th * Math.PI / 180, c = Math.cos(t), s = Math.sin(t); return [ox + u * c - v * s, oz + u * s + v * c]; };
const fl = (f, x, z) => { const [[ox, oz], th] = FR[f], t = th * Math.PI / 180, c = Math.cos(t), s = Math.sin(t), dx = x - ox, dz = z - oz; return [dx * c + dz * s, -dx * s + dz * c]; };

// wing definitions. rect = wall rectangle in its frame [u0,u1,v0,v1]; kind picks the window tile; N = storeys of windows; fr0 = a floor line;
// roof: hip (ridge, run to the ridge = half the depth + eave), hipflat (hip to a flat gravel top, `run` m wide ring), flat (parapet)
const MASSES = [
  { id: 'N1', f: 'R', rect: [0, 65.1, 0, 14.5], kind: 'office', tone: 'ring', N: 7, roof: { t: 'hip' } },
  { id: 'W1', f: 'R', rect: [0, 13.4, 14.5, 56.4], roofRect: [0, 13.4, 6.7, 56.4], kind: 'office', tone: 'ring', N: 7, roof: { t: 'hip', openV0: true } },
  { id: 'E1', f: 'R', rect: [43.6, 57.3, 14.5, 43], kind: 'office', tone: 'ring', N: 6, roof: { t: 'flat' } },
  { id: 'S1', f: 'R', rect: [13.4, 57.3, 43, 56.2], kind: 'office', tone: 'ring', N: 6, roof: { t: 'flat' } },
  { id: 'X', f: 'X', rect: [-0.3, 28.4, 0, 19.8], kind: 'office', tone: 'cream', N: 6, roof: { t: 'hip' } },
  { id: 'Cw', f: 'C', rect: [-36.5, -18, 0, 42.1], kind: 'class', tone: 'cream', N: 2, roof: { t: 'hipflat', run: 3.2, rise: 0.9 } },
  { id: 'Ce', f: 'C', rect: [-18.5, 0, 0, 42.1], kind: 'class', tone: 'cream', N: 3, roof: { t: 'hip' } },
  { id: 'Sa', f: 'S', rect: [-62.5, -4.5, -19.9, 0], kind: 'class', tone: 'cream', N: 2, roof: { t: 'hipflat', run: 6.5, rise: 2.2 } },
  { id: 'Sb', f: 'S', rect: [-67, -62.5, -15.2, 0], kind: 'class', tone: 'cream', N: 2, roof: { t: 'hipflat', run: 2.1, rise: 0.7 } },
  { id: 'Sc', f: 'S', rect: [-4.5, 0, -15, 0], kind: 'class', tone: 'cream', N: 2, roof: { t: 'hipflat', run: 2.2, rise: 0.7 } },
];
const INNER = [[-277.41, 142.64], [-285.59, 113.91], [-256.36, 105.51], [-247.98, 133.75]];     // Ishi Court (OSM inner way)
MASSES.forEach((m, i) => { m.idx = i; m.corners = [[m.rect[0], m.rect[2]], [m.rect[1], m.rect[2]], [m.rect[1], m.rect[3]], [m.rect[0], m.rect[3]]].map(([u, v]) => fw(m.f, u, v)); });
const inRect = (m, x, z, pad = 0, r = m.rect) => { const [u, v] = fl(m.f, x, z); return u > r[0] - pad && u < r[1] + pad && v > r[2] - pad && v < r[3] + pad; };
const inPoly = (poly, x, z) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, zi] = poly[i], [xj, zj] = poly[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };

export const footprint = OUT;
export const carveLayers = ['zone', 'props', 'site'];
export const carveAboveY = 20.0;
function offsetPoly(poly, d) {                                     // grow a polygon by d metres (per-vertex bisector, mitre limited)
  let a = 0; for (let i = 0; i < poly.length; i++) { const [x0, z0] = poly[i], [x1, z1] = poly[(i + 1) % poly.length]; a += x0 * z1 - x1 * z0; }
  const sg = a > 0 ? 1 : -1, n = poly.length;
  return poly.map(([x, z], i) => {
    const [px, pz] = poly[(i + n - 1) % n], [qx, qz] = poly[(i + 1) % n];
    const e1 = [x - px, z - pz], e2 = [qx - x, qz - z], l1 = Math.hypot(...e1) || 1, l2 = Math.hypot(...e2) || 1;
    const n1 = [sg * e1[1] / l1, -sg * e1[0] / l1], n2 = [sg * e2[1] / l2, -sg * e2[0] / l2];
    let bx = n1[0] + n2[0], bz = n1[1] + n2[1]; const bl = Math.hypot(bx, bz) || 1; bx /= bl; bz /= bl;
    const k = Math.min(1 / Math.max(0.5, bx * n1[0] + bz * n1[1]), 2);
    return [x + bx * d * k, z + bz * d * k];
  });
}
// the old generic block's walls and trim sit a little outside the OSM outline: clear that margin in the zone layer too
export const carveRegions = [{ poly: offsetPoly(OUT, 2.6), aboveY: 20.0, layers: ['zone'] }];

// ------------------------------------------------------------------ trees: any tree with a vertex inside a wing (+0.9 m) or its entrance works is removed whole
const TREE_TOP = 56;
const EXTRA = [['C', [0, 4.8, 1.0, 41.0]], ['X', [28.4, 31.0, 3.5, 12.0]], ['X', [28.4, 31.0, 11.5, 19.0]]];
function clips(x, y, z) {
  if (y > TREE_TOP) return false;
  for (const m of MASSES) if (inRect(m, x, z, 0.9, m.roofRect || m.rect)) return true;
  for (const [f, r] of EXTRA) { const [u, v] = fl(f, x, z); if (u > r[0] && u < r[1] && v > r[2] && v < r[3] && y < 40) return true; }
  return false;
}
// the triangles of one tree piece, listed once per mesh (scanning every triangle of the tree layer for each piece took
// up to 0.45 s at load)
const trisOf = (e, id) => { if (!e._byComp) { const m = new Map(), c = e.comp; for (let k = 0; k < c.length; k++) { const r = c[k]; if (r < 0) continue; let a = m.get(r); if (!a) m.set(r, a = []); a.push(k); } e._byComp = m; } return e._byComp.get(id) || []; };
function treeCheck(root) {
  const { meshes, trees } = splitTrees(root, [-330, -170, 60, 230]);
  const v = new THREE.Vector3(), bad = [];
  for (const t of trees) {
    let hit = false;
    for (const { mesh, id } of t.parts) {
      const { m, idx, comp } = mesh, pos = m.geometry.attributes.position;
      for (const k of trisOf(mesh, id)) {
        if (hit) break;
        const L = []; let cx = 0, cy = 0, cz = 0;
        for (let j = 0; j < 3; j++) { v.fromBufferAttribute(pos, idx[3 * k + j]).applyMatrix4(m.matrixWorld); L.push([v.x, v.y, v.z]); cx += v.x / 3; cy += v.y / 3; cz += v.z / 3; }
        L.push([cx, cy, cz]); for (let j = 0; j < 3; j++) L.push([(L[j][0] + L[(j + 1) % 3][0]) / 2, (L[j][1] + L[(j + 1) % 3][1]) / 2, (L[j][2] + L[(j + 1) % 3][2]) / 2]);
        for (const [x, y, z] of L) if (clips(x, y, z)) { hit = true; break; }
      }
      if (hit) break;
    }
    if (hit) bad.push(t);
  }
  return { meshes, bad, n: trees.length };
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
  window.__dwinelleTrees = { before: a.bad.length, after: b.bad.length, examined: a.n, at: a.bad.map((t) => [+t.x.toFixed(1), +t.z.toFixed(1)]) };
  console.log('[dwinelle] trees examined ' + a.n + '; clipping the building: before ' + a.bad.length + ', removed, after ' + b.bad.length + ' at ' + JSON.stringify(window.__dwinelleTrees.at));
  return a.bad.length;
}

// ------------------------------------------------------------------ geometry helpers
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
class Batch {
  constructor() { this.parts = new Map(); }
  push(key, g) { if (!this.parts.has(key)) this.parts.set(key, []); this.parts.get(key).push(g); }
  build(mats, group, flags = {}) {
    let tris = 0;
    for (const [k, list] of this.parts) {
      if ((new URLSearchParams(location.search).get('hide') || '').split(',').includes(k)) continue;
      if (!mats[k]) { console.warn('dwinelle: no material', k); continue; }
      const g = mergeGeometries(list, false); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mats[k]); m.name = 'dwinelle_' + k; m.castShadow = !(flags.noShadow || /glass|door|curtain/.test(k)); m.receiveShadow = true;
      group.add(m); tris += g.attributes.position.count / 3;
    }
    return tris;
  }
}
function quad(a, b, c, d, uv) {                           // a,b,c,d counter-clockwise seen from the front
  const g = new THREE.BufferGeometry(), ix = [0, 1, 2, 0, 2, 3], p = [a, b, c, d];
  g.setAttribute('position', new THREE.Float32BufferAttribute(ix.flatMap((i) => p[i]), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(ix.flatMap((i) => uv[i]), 2)); g.computeVertexNormals(); return g;
}
const nrm = (a, b, c) => V3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(V3(c[0] - a[0], c[1] - a[1], c[2] - a[2]));
// quad with winding fixed so that it faces `up` (+1) or down; uv by (along edge a-b, along slope) in metres
function sloped(a, b, c, d, scale = 1 / 1.6) {
  let p = [a, b, c, d];
  if (nrm(a, b, c).y < 0) p = [d, c, b, a];
  const e = V3(p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]).normalize(), n = nrm(p[0], p[1], p[2]).normalize(), sd = n.clone().cross(e).normalize();
  const uv = p.map((q) => { const r = V3(q[0] - p[0][0], q[1] - p[0][1], q[2] - p[0][2]); return [r.dot(e) * scale, r.dot(sd) * scale]; });
  return quad(p[0], p[1], p[2], p[3], uv);
}
function rbox(f, u0, u1, y0, y1, v0, v1) {                // box in frame f (axis-aligned there), world geometry
  const [cx, cz] = fw(f, (u0 + u1) / 2, (v0 + v1) / 2), th = FR[f][1] * Math.PI / 180;
  const g = new THREE.BoxGeometry(Math.abs(u1 - u0), Math.abs(y1 - y0), Math.abs(v1 - v0));
  g.rotateY(-th); g.translate(cx, (y0 + y1) / 2, cz); const c = clean(g); boxUV(c, 1 / 1.6); return c;
}

// ------------------------------------------------------------------ build
export async function build(THREE_, ctx) {
  const t0 = performance.now();
  const TM = ctx.time || 'day', NIGHT = TM === 'night', DUSK = TM === 'dusk';
  const Q = new URLSearchParams(location.search);
  const B = new Batch(), R = rng(1952);
  const gnd = (x, z) => { const y = ctx.sampleGround(x, z); return Number.isFinite(y) ? y : 30; };

  // ---- levels
  let gp = 0; for (let v = 6; v <= 36; v += 6) gp += gnd(...fw('C', 6, v)); gp /= 6;
  const E0 = +(Q.get('e0') || (Math.round((gp + 1.9) * 10) / 10));          // door floor of the plaza facade
  const LV = { office: 25.3, class: E0 };
  console.log('[dwinelle] plaza ground ~' + gp.toFixed(2) + ', door floor E0 = ' + E0);
  for (const m of MASSES) {
    const K = KINDS[m.kind]; m.fr0 = LV[m.kind]; m.Hf = K.floor;
    if (m.id === 'X') m.fr0 = 25.3;
    m.wallTop = m.fr0 + m.N * K.floor + 0.9 + m.idx * 0.03;
    m.coverY = m.wallTop;
  }
  const coverAt = (x, z, except) => { let c = -1e9; for (const m of MASSES) if (m !== except && inRect(m, x, z, 0.0)) c = Math.max(c, m.coverY); return c; };

  // ---- materials
  const env = NIGHT ? envNight() : envGradient();
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const tp = (name, s, color, o = {}) => { const t = ctx.texPair(name); for (const k of [t.albedo, t.normal]) { k.repeat.set(s, s); k.wrapS = k.wrapT = THREE.RepeatWrapping; } return std({ map: t.albedo, normalMap: t.normal, color, roughness: 0.85, ...o }); };
  const lift = NIGHT ? 0x000000 : DUSK ? 0x14130f : 0x26241f;
  const litE = NIGHT ? 1.25 : DUSK ? 0.7 : 0;
  const stu = stuccoTex(); stu.repeat.set(0.5, 0.5);
  const TONES = { ring: 0xd9d1c1, cream: 0xf0e7d4, rust: 0xc98b6a };
  const mats = {}, cache = {};
  const winMat = (kind, tone) => { const k = 'win_' + kind + tone; if (!mats[k]) mats[k] = std({ map: (cache[kind] ||= facadeTex(kind)), color: TONES[tone], roughness: 0.62, metalness: 0.02, envMap: env, envMapIntensity: 0.35, emissive: 0xffffff, emissiveMap: (cache[kind + 'L'] ||= facadeTex(kind, { lit: true })), emissiveIntensity: litE }); return k; };
  const plainMat = (tone) => { const k = 'plain_' + tone; if (!mats[k]) mats[k] = std({ map: stu, color: TONES[tone], roughness: 0.9, emissive: lift }); return k; };
  Object.assign(mats, {
    trim: std({ map: stu, color: 0xf2ecde, roughness: 0.85, emissive: lift }),
    base: tp('light_concrete', 0.4, 0xc8c0b2, { roughness: 0.92, emissive: lift }),
    step: tp('light_concrete', 0.5, 0xd8d3c8, { roughness: 0.9, emissive: lift }),
    tile: tp('terracotta_tile', 0.45, 0xffffff, { roughness: 0.7 }),
    gravel: tp('flat_gravel_roof', 0.35, 0xcfc5b0, { roughness: 1 }),
    parapet: std({ map: stu, color: 0xe6dfcf, roughness: 0.9, emissive: lift }),
    mech: std({ color: 0xa9aca8, roughness: 0.6, metalness: 0.3 }),
    iron: std({ color: 0x2c312e, roughness: 0.5, metalness: 0.5, envMap: env, envMapIntensity: 0.4 }),
    skyglass: std({ color: 0x35515a, roughness: 0.15, metalness: 0.5, envMap: env, envMapIntensity: 0.9, emissive: 0xffd9a0, emissiveIntensity: NIGHT ? 0.5 : DUSK ? 0.2 : 0 }),
    curtain: std({ color: 0x47677a, roughness: 0.15, metalness: 0.55, envMap: env, envMapIntensity: 0.9, emissive: 0xffd08a, emissiveIntensity: NIGHT ? 0.45 : DUSK ? 0.2 : 0 }),
    door: std({ map: doorTex(), roughness: 0.25, metalness: 0.3, envMap: env, envMapIntensity: 0.6, emissive: 0xffffff, emissiveMap: doorTex({ lit: true }), emissiveIntensity: litE }),
  });

  // ---- edges of every wing, outward normal n, tangent t (so that the face is seen from outside with t pointing right)
  for (const m of MASSES) {
    const [u, v] = [V3(...[Math.cos(FR[m.f][1] * Math.PI / 180), 0, Math.sin(FR[m.f][1] * Math.PI / 180)]), V3(-Math.sin(FR[m.f][1] * Math.PI / 180), 0, Math.cos(FR[m.f][1] * Math.PI / 180))];
    const cs = m.corners, spec = [[0, 1, v.clone().negate()], [1, 2, u.clone()], [2, 3, v.clone()], [3, 0, u.clone().negate()]];
    m.edges = spec.map(([a, b, n], k) => {
      let P = cs[a], Qp = cs[b]; const t = [n.z, -n.x];
      if ((Qp[0] - P[0]) * t[0] + (Qp[1] - P[1]) * t[1] < 0) [P, Qp] = [Qp, P];
      return { m, k, P, t, n: [n.x, n.z], L: Math.hypot(Qp[0] - P[0], Qp[1] - P[1]), over: new Map() };
    });
  }
  const eP = (e, s, d = 0) => [e.P[0] + e.t[0] * s + e.n[0] * d, e.P[1] + e.t[1] * s + e.n[1] * d];
  const eg = (e, s, d) => gnd(...eP(e, s, d));
  const ebox = (key, e, s0, s1, y0, y1, d0, d1) => {                     // box in edge space (s along the wall, d outward)
    const g = new THREE.BoxGeometry(Math.abs(s1 - s0), Math.abs(y1 - y0), Math.abs(d1 - d0));
    const bas = new THREE.Matrix4().makeBasis(V3(e.t[0], 0, e.t[1]), V3(0, 1, 0), V3(e.n[0], 0, e.n[1]));
    const c = eP(e, (s0 + s1) / 2, (d0 + d1) / 2); bas.setPosition(c[0], (y0 + y1) / 2, c[1]); g.applyMatrix4(bas);
    const cg = clean(g); boxUV(cg, 1 / 1.6); B.push(key, cg);
  };


  // ---- entrances (door positions from OSM: footways/steps end at the doors; the plaza facade from the Commons photo)
  const edgeOf = (id, k) => MASSES.find((m) => m.id === id).edges[k];
  const bayOf = (e) => { const K = KINDS[e.m.kind], nb = Math.max(1, Math.round(e.L / K.bay)); return { nb, bw: e.L / nb }; };
  const sOf = (e, x, z) => (x - e.P[0]) * e.t[0] + (z - e.P[1]) * e.t[1];
  const ePlaza = edgeOf('Ce', 1), eX = edgeOf('X', 1), eN = edgeOf('N1', 0), eW = edgeOf('W1', 1);
  const doors = [];
  { const { bw } = bayOf(ePlaza); for (const i of [3, 4, 5]) { ePlaza.over.set(i, E0 + 0.1); doors.push({ e: ePlaza, s: (i + 0.5) * bw, w: 2.6, h: 3.5, yd: E0, big: true }); } }
  for (const [x, z] of [[-208.1, 125.4], [-208.3, 133.4]]) {
    const s = sOf(eX, x, z), { bw } = bayOf(eX), yd = Math.max(eg(eX, s, 0.5), eg(eX, s, 3)) + 0.55;
    eX.over.set(Math.floor(s / bw), yd + 2.9); doors.push({ e: eX, s, w: 1.7, h: 2.5, yd, steps: true });
  }
  { const s = sOf(eN, -271.6, 96.1), { bw } = bayOf(eN), yd = Math.max(eg(eN, s, 0.5), eg(eN, s, 3)) + 0.5;
    eN.over.set(Math.floor(s / bw), yd + 2.9); doors.push({ e: eN, s, w: 1.9, h: 2.5, yd, steps: true }); }
  { const s = eW.L * 0.5, { bw } = bayOf(eW), yd = eg(eW, s, 1.5) + 0.2;
    eW.over.set(Math.floor(s / bw), yd + 2.9); doors.push({ e: eW, s, w: 1.7, h: 2.5, yd, steps: true }); }

  // ---- walls, bay by bay
  const stats = { bays: 0, skipped: 0 };
  const doorSpec = [];                                                   // doors to place afterwards
  for (const m of MASSES) {
    const K = KINDS[m.kind], wkey = winMat(m.kind, m.tone);
    for (const e of m.edges) {
      const nb = Math.max(1, Math.round(e.L / K.bay)), bw = e.L / nb;
      // is this a courtyard-side wall? (outside point inside the Ishi Court) -> the 1998 rust-coloured addition
      const mid = eP(e, e.L / 2, 1.5), court = inPoly(INNER, mid[0], mid[1]) && (m.id === 'N1' || m.id === 'E1' || m.id === 'S1');
      const tone = court ? 'rust' : m.tone, wk = court ? winMat(m.kind, 'rust') : wkey, pk = plainMat(tone);
      for (let i = 0; i < nb; i++) {
        const s0 = i * bw, s1 = s0 + bw, c = (s0 + s1) / 2;
        // cover test
        let covered = 0, cov = -1e9;
        for (const f of [0.15, 0.5, 0.85]) { const p = eP(e, s0 + bw * f, 0.3), cv = coverAt(p[0], p[1], m); if (cv > -1e8) { covered++; cov = Math.max(cov, cv); } }
        if (covered === 3 && cov >= m.wallTop - 0.05) { stats.skipped++; continue; }
        let gmin = 1e9, gmax = -1e9;
        for (const f of [0, 0.25, 0.5, 0.75, 1]) for (const d of [0.0, 0.3]) { const g = eg(e, s0 + bw * f, d); gmin = Math.min(gmin, g); gmax = Math.max(gmax, g); }
        let yb = gmin - 0.6; if (covered === 3) yb = Math.max(yb, cov - 0.3);
        const ov = e.over.get(i);
        // first complete storey whose sill clears the ground
        let k0 = Math.ceil((Math.max(gmax, covered === 3 ? cov : -1e9) + 0.35 - m.fr0 - K.sill) / m.Hf - 1e-6);
        if (ov) while (m.fr0 + k0 * m.Hf < ov) k0++;
        let yS = m.fr0 + k0 * m.Hf, yW = m.fr0 + m.N * m.Hf;
        if (yS > yW - m.Hf * 0.5) yS = yW;
        const A = eP(e, s0, 0), Bp = eP(e, s1, 0);
        const P3 = (p, y) => [p[0], y, p[1]];
        const plain = (y0, y1) => { if (y1 - y0 < 0.02) return; B.push(pk, quad(P3(A, y0), P3(Bp, y0), P3(Bp, y1), P3(A, y1), [[s0 / 1.6, y0 / 1.6], [s1 / 1.6, y0 / 1.6], [s1 / 1.6, y1 / 1.6], [s0 / 1.6, y1 / 1.6]])); };
        // concrete base up to the first floor line (when there is some)
        if (yS - yb > 0.01) {
          B.push('base', quad(P3(A, yb), P3(Bp, yb), P3(Bp, yS), P3(A, yS), [[s0 / 1.6, yb / 1.6], [s1 / 1.6, yb / 1.6], [s1 / 1.6, yS / 1.6], [s0 / 1.6, yS / 1.6]]));
          if (yS - yb > 0.8) ebox('trim', e, s0, s1, yS - 0.2, yS + 0.04, 0, 0.1);                                 // water table
        }
        if (yW > yS + 0.5) {
          const v0 = (yS - m.fr0) / (2 * m.Hf), v1 = (yW - m.fr0) / (2 * m.Hf);
          B.push(wk, quad(P3(A, yS), P3(Bp, yS), P3(Bp, yW), P3(A, yW), [[i / 4, v0], [(i + 1) / 4, v0], [(i + 1) / 4, v1], [i / 4, v1]]));
        }
        plain(yW, m.wallTop);                                                                                       // frieze
        // cornice (extended at the ends so that it turns the corner)
        const ex0 = i === 0 ? 0.55 : 0, ex1 = i === nb - 1 ? 0.55 : 0;
        if (e.k === 0 || e.k === 2) ebox('trim', e, s0 - ex0, s1 + ex1, m.wallTop - 0.55, m.wallTop - 0.02 + (m.roof.t === 'flat' ? 0.05 : 0), 0, 0.55);
        else ebox('trim', e, s0, s1, m.wallTop - 0.55, m.wallTop - 0.02 + (m.roof.t === 'flat' ? 0.05 : 0), 0, 0.55);
        if (Q.get('dbg') && m.id === 'Ce' && e.k === 1) console.log('[dwinelle] Ce bay ' + i + ' gmin ' + gmin.toFixed(2) + ' gmax ' + gmax.toFixed(2) + ' yb ' + yb.toFixed(2) + ' yS ' + yS.toFixed(2) + ' yW ' + yW.toFixed(2) + ' cov ' + covered);
        stats.bays++;
      }
    }
  }
  console.log('[dwinelle] bays ' + stats.bays + ', skipped (inside another wing) ' + stats.skipped);

  // ---- roofs
  const slope = 0.36;
  for (const m of MASSES) {
    const rr = m.roofRect || m.rect, [u0, u1, v0, v1] = rr, o = 0.75, ye = m.wallTop - 0.04;
    const P = (a, b, y) => { const [x, z] = fw(m.f, a, b); return [x, y, z]; };
    if (m.roof.t === 'flat') {
      const yr = ye + 0.12;
      B.push('gravel', quad(P(u0, v0, yr), P(u1, v0, yr), P(u1, v1, yr), P(u0, v1, yr), [[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => [a * (u1 - u0) / 2.5, b * (v1 - v0) / 2.5])));
      for (const g of [rbox(m.f, u0 - 0.25, u1 + 0.25, yr - 0.1, yr + 0.55, v0 - 0.25, v0), rbox(m.f, u0 - 0.25, u1 + 0.25, yr - 0.1, yr + 0.55, v1, v1 + 0.25), rbox(m.f, u0 - 0.25, u0, yr - 0.1, yr + 0.55, v0, v1), rbox(m.f, u1, u1 + 0.25, yr - 0.1, yr + 0.55, v0, v1)]) B.push('parapet', g);
      m.roofTop = yr; continue;
    }
    const sw = Math.min(u1 - u0, v1 - v0), alongU = (u1 - u0) >= (v1 - v0);
    const eu0 = u0 - o, eu1 = u1 + o, ev0 = v0 - (m.roof.openV0 ? 0 : o), ev1 = v1 + o;
    const run = m.roof.t === 'hip' ? (sw / 2 + o) : m.roof.run, rise = m.roof.t === 'hip' ? slope * run : m.roof.rise;
    const iu0 = run, iu1 = run, iv0 = m.roof.openV0 ? 0 : run, iv1 = run;
    const tu0 = Math.min(eu0 + iu0, (eu0 + eu1) / 2), tu1 = Math.max(eu1 - iu1, (eu0 + eu1) / 2), tv0 = Math.min(ev0 + iv0, (ev0 + ev1) / 2), tv1 = Math.max(ev1 - iv1, (ev0 + ev1) / 2);
    void alongU;
    const yt = ye + rise;
    const face = (a, b) => B.push('tile', sloped(a, b[0], b[1], b[2]));
    // four faces: v0 side, u1 side, v1 side, u0 side
    if (!m.roof.openV0) face(P(eu0, ev0, ye), [P(eu1, ev0, ye), P(tu1, tv0, yt), P(tu0, tv0, yt)]);
    face(P(eu1, ev0, ye), [P(eu1, ev1, ye), P(tu1, tv1, yt), P(tu1, tv0, yt)]);
    face(P(eu1, ev1, ye), [P(eu0, ev1, ye), P(tu0, tv1, yt), P(tu1, tv1, yt)]);
    face(P(eu0, ev1, ye), [P(eu0, ev0, ye), P(tu0, tv0, yt), P(tu0, tv1, yt)]);
    if (m.roof.t === 'hipflat' && (tu1 - tu0 > 0.1) && (tv1 - tv0 > 0.1)) {
      B.push('gravel', sloped(P(tu0, tv0, yt), P(tu1, tv0, yt), P(tu1, tv1, yt), P(tu0, tv1, yt), 1 / 2.5));
    }
    // fascia under the eave
    for (const g of [rbox(m.f, eu0, eu1, ye - 0.22, ye + 0.02, ev0, ev0 + 0.12), rbox(m.f, eu0, eu1, ye - 0.22, ye + 0.02, ev1 - 0.12, ev1), rbox(m.f, eu0, eu0 + 0.12, ye - 0.22, ye + 0.02, ev0, ev1), rbox(m.f, eu1 - 0.12, eu1, ye - 0.22, ye + 0.02, ev0, ev1)]) B.push('trim', g);
    m.roofTop = yt; m.roofRun = { tu0, tu1, tv0, tv1, yt };
  }

  // ---- entrance works
  const eqd = (key, e, s0, s1, y0, y1, d, uv = [[0, 0], [1, 0], [1, 1], [0, 1]]) => {
    const a = eP(e, s0, d), b = eP(e, s1, d);
    B.push(key, quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], uv));
  };
  const stoop = (e, sc, hw, landD, topY, riser = 0.17, tread = 0.34) => {
    const gs = (d) => Math.min(eg(e, sc - hw, d), eg(e, sc, d), eg(e, sc + hw, d));
    let gb = gs(0); for (let d = 0; d <= landD + 6; d += 0.8) gb = Math.min(gb, gs(d));
    gb -= 0.4;
    ebox('step', e, sc - hw, sc + hw, gb, topY, 0.05, landD);
    let d = landD, n = 0;
    for (let j = 1; j <= 26; j++) {
      const y = topY - riser * j; if (y <= gs(d + tread) + 0.06) break;
      ebox('step', e, sc - hw, sc + hw, gb, y, d, d + tread); d += tread; n++;
      if (j % 8 === 0) { ebox('step', e, sc - hw, sc + hw, gb, y - 0.01, d, d + 1.8); d += 1.8; }
    }
    ebox('step', e, sc - hw - 0.25, sc - hw, gb, topY + 0.5, 0.05, d); ebox('step', e, sc + hw, sc + hw + 0.25, gb, topY + 0.5, 0.05, d);   // cheek walls
    return { d, n };
  };
  const stoopInfo = [];
  for (const dr of doors) {
    const { e, s, w, h, yd } = dr;
    eqd('door', e, s - w / 2, s + w / 2, yd, yd + h, 0.04);
    ebox('trim', e, s - w / 2 - 0.35, s - w / 2, yd, yd + h + 0.4, 0, 0.16); ebox('trim', e, s + w / 2, s + w / 2 + 0.35, yd, yd + h + 0.4, 0, 0.16);
    ebox('trim', e, s - w / 2 - 0.35, s + w / 2 + 0.35, yd + h, yd + h + 0.4, 0, 0.16);
    ebox('trim', e, s - w / 2 - 0.7, s + w / 2 + 0.7, yd + h + 0.4, yd + h + 0.58, 0, dr.big ? 0.9 : 0.7);          // canopy slab
    if (!dr.big) stoopInfo.push(stoop(e, s, w / 2 + 0.3, 1.5, yd - 0.04));
  }
  { // plaza facade: landing along the whole front, stair down to the plaza, balcony over the doors
    const e = ePlaza, L = e.L, ds = doors.filter((d) => d.big).map((d) => d.s), sc = L / 2;
    const r = stoop(e, sc, L / 2 - 1.2, 3.0, E0 - 0.04, 0.17, 0.36); stoopInfo.push(r);
    const yb = E0 + KINDS.class.floor;
    ebox('trim', e, 3, L - 3, yb - 0.32, yb - 0.02, 0, 1.3);                                                       // balcony slab
    ebox('trim', e, 3, L - 3, yb - 0.02, yb + 0.12, 1.15, 1.3); ebox('trim', e, 3, L - 3, yb + 0.95, yb + 1.05, 1.18, 1.26);
    ebox('iron', e, 3, L - 3, yb + 0.45, yb + 0.5, 1.2, 1.24);
    for (let s = 3.1; s < L - 3; s += 0.55) ebox('iron', e, s, s + 0.04, yb + 0.1, yb + 0.96, 1.2, 1.24);
    for (const s of [3, L - 3 - 0.2]) ebox('trim', e, s, s + 0.2, yb - 0.3, yb + 1.05, 1.1, 1.3);
    void ds;
  }
  { // stair tower: full-height glass strip on the east face of the courtyard arm
    const e = edgeOf('E1', 1), s0 = 18.2, y0 = 28.4, y1 = edgeOf('E1', 1).m.wallTop - 1.2;
    eqd('curtain', e, s0, s0 + 2.4, y0, y1, 0.06);
    for (let y = y0 - 0.1; y <= y1; y += 3.35) ebox('trim', e, s0 - 0.25, s0 + 2.65, y, y + 0.18, 0, 0.2);
    ebox('trim', e, s0 - 0.25, s0, y0 - 0.1, y1 + 0.2, 0, 0.2); ebox('trim', e, s0 + 2.4, s0 + 2.65, y0 - 0.1, y1 + 0.2, 0, 0.2);
  }
  // roof furniture: stair/lift penthouses and plant on the flat roofs, two skylights on the classroom roof
  for (const [id, u, v, hu, hv, h] of [['E1', 49, 22, 2.2, 2.4, 3.0], ['E1', 52, 33, 1.5, 1.5, 1.8], ['S1', 28, 49.6, 2.5, 1.8, 2.6], ['S1', 40, 49.6, 1.6, 1.4, 1.6], ['Cw', -27, 14, 1.8, 1.8, 2.2], ['Cw', -27, 27, 1.2, 1.2, 1.4], ['Cw', -24, 34, 1.4, 1.0, 1.6]]) {
    const m = MASSES.find((q) => q.id === id), y = (m.roof.t === 'flat' ? m.roofTop : m.roofRun.yt) + 0.02;
    B.push('parapet', rbox(m.f, u - hu, u + hu, y, y + h, v - hv, v + hv)); B.push('mech', rbox(m.f, u - hu * 0.6, u + hu * 0.6, y + h, y + h + 0.5, v - hv * 0.6, v + hv * 0.6));
  }
  { const m = MASSES.find((q) => q.id === 'Ce'), P = (u, v, y) => { const [x, z] = fw('C', u, v); return [x, y, z]; };
    for (const v of [13, 29]) {
      const yt = m.roofRun.yt, y0 = yt - 0.9, u0 = -9.25 - 1.7, u1 = -9.25 + 1.7, v0 = v - 2.2, v1 = v + 2.2, yr = yt + 0.9;
      const f = (a, b, c, d) => { let p = [a, b, c, d]; if (nrm(a, b, c).y < 0 && false) p = [d, c, b, a]; B.push('skyglass', sloped(...p)); };
      f(P(u0, v0, y0), P(u1, v0, y0), P(u1 - 0.9, v0 + 0.8, yr), P(u0 + 0.9, v0 + 0.8, yr)); f(P(u1, v1, y0), P(u0, v1, y0), P(u0 + 0.9, v1 - 0.8, yr), P(u1 - 0.9, v1 - 0.8, yr));
      f(P(u1, v0, y0), P(u1, v1, y0), P(u1 - 0.9, v1 - 0.8, yr), P(u1 - 0.9, v0 + 0.8, yr)); f(P(u0, v1, y0), P(u0, v0, y0), P(u0 + 0.9, v0 + 0.8, yr), P(u0 + 0.9, v1 - 0.8, yr));
      f(P(u0 + 0.9, v0 + 0.8, yr), P(u1 - 0.9, v0 + 0.8, yr), P(u1 - 0.9, v1 - 0.8, yr), P(u0 + 0.9, v1 - 0.8, yr));
    }
  }

  // ---- night lights (at most 4)
  const lights = [];
  if (NIGHT || DUSK) {
    const k = NIGHT ? 1 : 0.5, pe = ePlaza, p1 = eP(pe, pe.L / 2, 4.5);
    const mk = (x, y, z, I, d) => { const l = new THREE.PointLight(0xffc477, I * k, d, 1.6); l.position.set(x, y, z); lights.push(l); };
    mk(p1[0], E0 + 3, p1[1], 10, 16);
    const dn = doors[3], pn = eP(dn.e, dn.s, 2.2); mk(pn[0], dn.yd + 2.6, pn[1], 6, 9);
    const dN = doors[5], pN = eP(dN.e, dN.s, 2.2); mk(pN[0], dN.yd + 2.6, pN[1], 6, 9);
  }

  // ---- group
  const root = new THREE.Group(); root.name = 'dwinelle';
  const tris = B.build(mats, root);
  for (const l of lights) root.add(l);
  root.userData.triangles = Math.round(tris); root.userData.E0 = E0;
  window.__dwinelleTris = Math.round(tris); window.__dwinelleStoops = stoopInfo.map((q) => q.n);
  console.log('[dwinelle] triangles ~' + Math.round(tris) + ', build ' + (performance.now() - t0).toFixed(0) + ' ms');

  if (Q.get('ovl')) {                                   // dev check: overlap of my footprint + carve regions with every other module's
    const ids = ['doe', 'campanile', 'physics', 'esplanade', 'bancroft', 'stacks', 'southhall', 'wheeler', 'sproul', 'mining', 'etcheverry', 'vlsb', 'calhall', 'durant', 'stephens', 'gilman', 'hearstgym'];
    for (const id of ids) {
      try {
        const mod = await import('../' + id + '/model.js'); const polys = [];
        if (mod.footprint) polys.push(mod.footprint); for (const r of mod.carveRegions || []) polys.push(r.poly);
        let a = 0; for (let x = -312; x < -180; x += 0.25) for (let z = 80; z < 216; z += 0.25) if (inPoly(OUT, x, z) && polys.some((p) => inPoly(p, x, z))) a += 0.0625;
        console.log('[dwinelle] overlap with ' + id + ': ' + a.toFixed(2) + ' m2');
      } catch (err) { console.log('[dwinelle] overlap with ' + id + ': import failed ' + err.message); }
    }
  }
  // z-fighting: details lying exactly in the plane of the surface behind them are drawn over it (see ../trees/zbias.js)
  zbias(root, { dwinelle_iron: 1 });
  return root;
}
