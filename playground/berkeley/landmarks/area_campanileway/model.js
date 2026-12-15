// Campanile Way, UC Berkeley: the ground between the Campanile's west stair and the west end of Doe Library - the forecourt
// lawns and paths below the stair, South Hall Road, the brick-grid esplanade in front of the Bancroft Library (octagonal
// lawn panel, two round tree planters, granite balustrades and the brick steps down), the lower plaza with its juniper
// island, and Campanile Way itself between Doe and Wheeler: asphalt lined with round planter islands, pollarded planes,
// redwoods along Doe, lawns and beds along Wheeler, black lamp posts with Cal banners.
// opus area module. Frame ("uv"): the Campanile tower frame (u east along the tower axis, v south, rotated 15.2 deg), origin
// at the tower centre: Campanile Way is the tower's west axis, so the whole layout is laid out in it. Sources: ESRI aerial
// (z20), OSM (South Hall Road 6336139, Campanile Way 279331060/430889530/1087093782, steps 430889524, lawns 2240380xx),
// Commons photos "UC-Berkeley-0xx campanile way ..." (scratch refs/INDEX.md).
// The old ground inside AREA is removed: site + props layers by carveRegions, the grounds module's surfaces and the
// streets module's benches by triangle (cutOtherGround), the old trees by clearTrees.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { M, clean, boxUV, lampPost, baluster, instanced } from '../doe/lib.js';
import { rng, envGradient, envNight } from '../doe/tex.js?v=2';
import { mulchTex, asphaltTex } from '../grounds/tex.js?v=2';
import { roadMaterials } from '../lib/slab.js?v=3';
import { splitTrees } from '../trees/model.js?v=1';
import { gridPlazaTex, brickBandTex, ivyTex, bannerTex, PLAZA_PERIOD } from './tex.js?v=1';
import { roundTree, conifer, pollard, shrub } from './trees.js?v=1';

// ------------------------------------------------------------------ frame (same as the Campanile and esplanade models)
const C0 = [-1.03, 0.0], TH = 15.2 * Math.PI / 180, CS = Math.cos(TH), SN = Math.sin(TH);
const toW = (u, v) => [C0[0] + CS * u + SN * v, C0[1] - SN * u + CS * v];
const toUV = (x, z) => { const dx = x - C0[0], dz = z - C0[1]; return [dx * CS - dz * SN, dx * SN + dz * CS]; };
const worldPoly = (p) => p.map(([u, v]) => toW(u, v));

// ------------------------------------------------------------------ the area (uv). East: the Campanile footprint (west stair
// u -24.2); north: the esplanade's edge (v -18.65), the Bancroft and Doe south faces; south: the diagonal walk to Sather
// Gate, South Hall, Wheeler; west: world x -181 (area_westcampus owns the Way west of x -180, 1 m overlap).
const AREA = [
  [-18.6, -18.65], [-18.6, -4.45], [-24.25, -4.45], [-24.25, 5.15], [-18.6, 5.15], [-18.6, 12.0], [-36.5, 30.0], [-44.0, 38.0],
  [-72.4, 38.0], [-88.6, 38.0], [-104.5, 31.0], [-104.6, 21.0], [-168.2, 21.6], [-192.4, 21.6], [-182.7, -14.0], [-168.6, -14.0], [-168.0, -11.3], [-105.8, -12.4], [-105.8, -15.4], [-94.6, -15.6],
  [-94.6, -17.6], [-61.6, -18.2], [-61.6, -18.65],
];
export const carveRegions = [{ poly: worldPoly(AREA), aboveY: -50, layers: ['site', 'props'] }];

function inPoly(x, z, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}
const AREA_W = worldPoly(AREA);
const AREA_BOX = (() => { let b = [1e9, -1e9, 1e9, -1e9]; for (const [x, z] of AREA_W) b = [Math.min(b[0], x), Math.max(b[1], x), Math.min(b[2], z), Math.max(b[3], z)]; return b; })();
const inArea = (x, z) => x > AREA_BOX[0] && x < AREA_BOX[1] && z > AREA_BOX[2] && z < AREA_BOX[3] && inPoly(x, z, AREA_W);

// ------------------------------------------------------------------ old trees: every tree whose main trunk stands in AREA
export function clearTrees(treesRoot) {
  const { trees } = splitTrees(treesRoot, [AREA_BOX[0] - 2, AREA_BOX[1] + 2, AREA_BOX[2] - 2, AREA_BOX[3] + 2]);
  const dead = new Map(); let n = 0;
  for (const t of trees) {
    if (!inArea(t.orphan ? t.x : t.x, t.z)) continue;
    n++; for (const { mesh, id } of t.parts) { let s = dead.get(mesh); if (!s) dead.set(mesh, s = new Set()); s.add(id); }
  }
  for (const [e, ids] of dead) {
    const keep = []; let changed = false;
    for (let t = 0; t < e.idx.length; t += 3) { if (ids.has(e.comp[t / 3])) { changed = true; continue; } keep.push(e.idx[t], e.idx[t + 1], e.idx[t + 2]); }
    if (changed) { e.m.geometry.setIndex(keep); if (e.m.geometry.boundsTree) e.m.geometry.boundsTree = undefined; }
  }
  return n;
}

// ------------------------------------------------------------------ the other modules' ground inside AREA
// The grounds module draws walks, plazas, beds, stairs and walls over the whole central campus (its geometry is shared by its
// day, dusk and night models, so one cut serves all three); the streets module puts benches here (instanced, per model).
const CUT = /^(grounds_|benches_)/, done = new WeakSet();
const v3 = new THREE.Vector3(), m4 = new THREE.Matrix4(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
function cutMesh(m) {
  if (done.has(m.isInstancedMesh ? m : m.geometry)) return 0;
  done.add(m.isInstancedMesh ? m : m.geometry);
  m.updateMatrixWorld(true);
  if (m.isInstancedMesh) {
    let n = 0;
    for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, m4); v3.setFromMatrixPosition(m4).applyMatrix4(m.matrixWorld); if (inArea(v3.x, v3.z)) { m.setMatrixAt(i, ZERO); n++; } }
    if (n) { m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); }
    return n;
  }
  const g = m.geometry, pos = g.attributes.position; if (!pos) return 0;
  if (!g.boundingBox) g.computeBoundingBox();
  const bb = g.boundingBox.clone().applyMatrix4(m.matrixWorld);
  if (bb.max.x < AREA_BOX[0] || bb.min.x > AREA_BOX[1] || bb.max.z < AREA_BOX[2] || bb.min.z > AREA_BOX[3]) return 0;
  const idx = g.index ? g.index.array : null, n = idx ? idx.length / 3 : pos.count / 3, mw = m.matrixWorld.elements;
  const X = (k) => mw[0] * pos.getX(k) + mw[4] * pos.getY(k) + mw[8] * pos.getZ(k) + mw[12], Z = (k) => mw[2] * pos.getX(k) + mw[6] * pos.getY(k) + mw[10] * pos.getZ(k) + mw[14];
  const keep = []; let cut = 0;
  for (let t = 0; t < n; t++) {
    const a = idx ? idx[3 * t] : 3 * t, b = idx ? idx[3 * t + 1] : 3 * t + 1, c = idx ? idx[3 * t + 2] : 3 * t + 2;
    if (inArea((X(a) + X(b) + X(c)) / 3, (Z(a) + Z(b) + Z(c)) / 3)) { cut++; continue; }
    keep.push(a, b, c);
  }
  if (cut) { g.setIndex(keep); g.computeBoundingSphere(); if (g.boundsTree) g.boundsTree = undefined; }
  return cut;
}
function cutOtherGround(scene, mine) {
  let n = 0;
  for (const ch of scene.children) {
    if (ch === mine || ch.userData.areaCampanileway) continue;
    if (!/^(grounds_opus|streets)$/.test(ch.name)) continue;
    ch.traverse((m) => { if ((m.isMesh || m.isInstancedMesh) && CUT.test(m.name)) n += cutMesh(m); });
  }
  return n;
}
let watcher = null;
function watchScene(scene) {   // the streets module's dusk and night models are built later, each with its own benches
  if (watcher) return;
  let k = 0;
  watcher = setInterval(() => { try { cutOtherGround(scene, null); } catch (e) { /* keep watching */ } if (++k > 600) clearInterval(watcher); }, 2000);
}

// ------------------------------------------------------------------ layout (uv metres)
// forecourt below the Campanile's west stair: three lawns and two parallel walks to South Hall Road (OSM 24026044,
// 224038026; photos 026, 032), the walk along the terrace foot (24026040), the two diagonal walks to Sather Gate
const ROAD_W = -51.3, ROAD_E = -45.0, WALK_E = -42.3;                  // South Hall Road kerbs, east sidewalk outer edge
const PATHS_FC = [
  { pts: [[-24.3, -2.6], [-42.4, -2.6]], w: 2.8 },
  { pts: [[-24.3, 4.2], [-42.4, 4.2]], w: 2.8 },
  { pts: [[-25.7, -18.7], [-25.7, -4.2]], w: 2.4 },                    // continues the esplanade's lower path
  { pts: [[-24.9, 5.0], [-24.9, 18.4]], w: 2.2 },
  { pts: [[-42.4, 3.2], [-38.7, 8.7], [-31.9, 17.0], [-27.6, 22.0]], w: 2.2 },
  { pts: [[-25.0, 5.2], [-25.7, 6.3], [-31.9, 17.0], [-37.8, 26.5], [-41.6, 32.4], [-43.6, 37.9]], w: 2.2 },
];
// the esplanade (brick grid): from the plaza steps to South Hall Road's west kerb
const PLAZA = { u0: -70.2, u1: ROAD_W, v0: -13.6, v1: 16.6 };
const AXV = 1.5;                                                       // the plaza axis (lawn panel centre, aerial + OSM steps)
const LAWN_OCT = { u0: -65.8, u1: -53.8, h: 4.0, ch: 1.5 };              // elongated octagon: u extent, half-height, corner chamfer
const PLANTERS = [[-58.0, AXV - 12.0], [-58.0, AXV + 12.0]], PLANTER_R = 2.5;
const STEPS_W = { vA: AXV - 9.6, vB: AXV + 9.6, u0: -70.2, u1: -72.6 }; // brick steps down to the lower plaza (OSM 430889524)
const BALUS = [[AXV - 15.1, AXV - 9.6], [AXV + 9.6, AXV + 15.1]];
// lower plaza and Campanile Way
const ISLAND = { u: -83.2, v: AXV - 0.2, a: 6.2, b: 3.9 };               // oval juniper island (photos 029, 034; aerial)
const WAY_N = -3.2, WAY_S = 10.4;                                        // carriageway edges between Doe and Wheeler
const ISLANDS_N = [-112, -125, -138, -151, -163], ISLANDS_S = [-108, -121, -134, -147, -160];
const ISL_R = 1.35;

// ------------------------------------------------------------------ geometry helpers
// polygon (uv, any winding) -> triangles subdivided to maxEdge, draped on y(u, v); returns non-indexed (u, y, v) + uv in metres
function drape(poly, yFn, maxEdge = 1.5, holes = []) {
  const contour = poly.map(([u, v]) => new THREE.Vector2(u, v));
  if (THREE.ShapeUtils.isClockWise(contour)) contour.reverse();
  const hs = holes.map((h) => { const c = h.map(([u, v]) => new THREE.Vector2(u, v)); if (!THREE.ShapeUtils.isClockWise(c)) c.reverse(); return c; });
  const all = contour.concat(...hs);
  const tris = THREE.ShapeUtils.triangulateShape(contour, hs);
  const pos = [], uv = [];
  const emit = (a, b, c, d = 0) => {
    const L = [Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(b[0] - c[0], b[1] - c[1]), Math.hypot(c[0] - a[0], c[1] - a[1])], m = Math.max(...L);
    if (m > maxEdge && d < 14) {
      if (m === L[0]) { const q = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; emit(a, q, c, d + 1); emit(q, b, c, d + 1); }
      else if (m === L[1]) { const q = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2]; emit(a, b, q, d + 1); emit(a, q, c, d + 1); }
      else { const q = [(c[0] + a[0]) / 2, (c[1] + a[1]) / 2]; emit(a, b, q, d + 1); emit(q, b, c, d + 1); }
      return;
    }
    for (const p of [a, c, b]) { pos.push(p[0], yFn(p[0], p[1]), p[1]); uv.push(p[0], -p[1]); }
  };
  for (const [i, j, k] of tris) emit([all[i].x, all[i].y], [all[j].x, all[j].y], [all[k].x, all[k].y]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals(); return g;
}
// closed / open polyline -> vertical face from yTop(u, v) down to yBot(u, v), sampled every `step` m
function skirt(poly, yTop, yBot, { closed = true, step = 1.0 } = {}) {
  const pos = [], uv = [], n = poly.length, segs = closed ? n : n - 1;
  let s0 = 0;
  for (let i = 0; i < segs; i++) {
    const a = poly[i], b = poly[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.ceil(L / step));
    for (let j = 0; j < k; j++) {
      const p = [a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k], q = [a[0] + (b[0] - a[0]) * (j + 1) / k, a[1] + (b[1] - a[1]) * (j + 1) / k];
      const l0 = s0 + L * j / k, l1 = s0 + L * (j + 1) / k, tp = yTop(p[0], p[1]), tq = yTop(q[0], q[1]), bp = yBot(p[0], p[1]), bq = yBot(q[0], q[1]);
      const P = [[p[0], tp, p[1]], [q[0], tq, q[1]], [q[0], bq, q[1]], [p[0], bp, p[1]]], U = [[l0, tp], [l1, tq], [l1, bq], [l0, bp]];
      for (const t of [0, 1, 2, 0, 2, 3]) { pos.push(...P[t]); uv.push(...U[t]); }
    }
    s0 += L;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals(); return g;
}
// polyline -> strip polygon of width w (miter joins)
function strip(pts, w) {
  const L = [], R = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let dx = b[0] - a[0], dz = b[1] - a[1]; const l = Math.hypot(dx, dz); dx /= l; dz /= l;
    const nx = -dz, nz = dx; let k = 1;
    if (i > 0 && i < pts.length - 1) { const d1 = [p[0] - a[0], p[1] - a[1]], l1 = Math.hypot(...d1); k = 1 / Math.max(0.5, (-d1[1] / l1) * nx + (d1[0] / l1) * nz); }
    L.push([p[0] + nx * w / 2 * k, p[1] + nz * w / 2 * k]); R.push([p[0] - nx * w / 2 * k, p[1] - nz * w / 2 * k]);
  }
  return [...L, ...R.reverse()];
}
const rect = (u0, v0, u1, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
const ellipse = (cu, cv, a, b, n = 28) => Array.from({ length: n }, (_, i) => [cu + a * Math.cos(i / n * 6.2832), cv + b * Math.sin(i / n * 6.2832)]);
const octagon = (u0, u1, vc, h, ch) => [[u0 + ch, vc - h], [u1 - ch, vc - h], [u1, vc - h + ch], [u1, vc + h - ch], [u1 - ch, vc + h], [u0 + ch, vc + h], [u0, vc + h - ch], [u0, vc - h + ch]];
function offsetPoly(poly, d) {   // convex-ish polygon outward offset (miter), for borders
  const n = poly.length, cw = THREE.ShapeUtils.isClockWise(poly.map(([u, v]) => new THREE.Vector2(u, v))) ? -1 : 1;
  return poly.map((p, i) => {
    const a = poly[(i + n - 1) % n], b = poly[(i + 1) % n];
    const n1 = [(p[1] - a[1]), -(p[0] - a[0])], n2 = [(b[1] - p[1]), -(b[0] - p[0])], l1 = Math.hypot(...n1), l2 = Math.hypot(...n2);
    const m = [n1[0] / l1 + n2[0] / l2, n1[1] / l1 + n2[1] / l2], lm = Math.hypot(...m), k = d / Math.max(0.4, (m[0] * n1[0] / l1 + m[1] * n1[1] / l1) / lm) / lm;
    return [p[0] + cw * m[0] * k, p[1] + cw * m[1] * k];
  });
}

class Geo {   // geometry per material key, merged at the end
  constructor() { this.parts = new Map(); }
  add(key, g, m = null, uv = false) { const c = clean(g); if (m) c.applyMatrix4(m); if (uv) boxUV(c, 1); if (!this.parts.has(key)) this.parts.set(key, []); this.parts.get(key).push(c); return this; }
  box(key, u0, y0, v0, u1, y1, v1, rot = 0, cu = 0, cv = 0) {
    const g = new THREE.BoxGeometry(Math.abs(u1 - u0), Math.abs(y1 - y0), Math.abs(v1 - v0));
    return this.add(key, g, rot ? M(cu, (y0 + y1) / 2, cv, rot) : M((u0 + u1) / 2, (y0 + y1) / 2, (v0 + v1) / 2), true);
  }
  build(mats, group, prefix) {
    let tris = 0;
    for (const [k, list] of this.parts) {
      if (!mats[k]) { console.warn('[area_campanileway] no material', k); continue; }
      const g = mergeGeometries(list, false); g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, mats[k]); mesh.name = prefix + k; mesh.receiveShadow = true;
      mesh.castShadow = /^(wall|stone|bal|stepBrick|kerbRing|iron|bin)/.test(k);
      if (!mesh.castShadow) mesh.userData.noShadow = true;
      group.add(mesh); tris += g.attributes.position.count / 3;
    }
    return tris;
  }
}

export async function build(THREE_, ctx) {
  const t0 = performance.now();
  const T = ctx.time || 'day', NIGHT = T === 'night', DUSK = T === 'dusk', DARK = NIGHT || DUSK;
  const root = new THREE.Group(); root.name = 'area_campanileway'; root.userData.areaCampanileway = true;
  const grp = new THREE.Group(); grp.position.set(C0[0], 0, C0[1]); grp.rotation.y = TH; root.add(grp);
  let cut = 0;
  if (ctx.scene) { cut = cutOtherGround(ctx.scene, root); watchScene(ctx.scene); }
  const R = rng(41);

  // ---------------------------------------------------------------- terrain heights on a 1 m (u, v) grid (exact raycasts)
  const GU0 = -242, GU1 = -14, GV0 = -24, GV1 = 44, GS = 1.0, NU = Math.round((GU1 - GU0) / GS) + 1, NV = Math.round((GV1 - GV0) / GS) + 1;
  const HG = new Float32Array(NU * NV);
  {
    const meshes = []; if (ctx.terrain) ctx.terrain.traverse((m) => { if (m.isMesh) meshes.push(m); });
    const ray = new THREE.Raycaster(), o = new THREE.Vector3(), d = new THREE.Vector3(0, -1, 0); ray.firstHitOnly = true;
    for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
      const [x, z] = toW(GU0 + i * GS, GV0 + j * GS);
      let y = null;
      if (meshes.length) { ray.set(o.set(x, 400, z), d); const h = ray.intersectObjects(meshes, false)[0]; if (h) y = h.point.y; }
      HG[j * NU + i] = y === null ? ctx.sampleGround(x, z) : y;
    }
  }
  const H = (u, v) => {
    const fu = Math.min(NU - 1.001, Math.max(0, (u - GU0) / GS)), fv = Math.min(NV - 1.001, Math.max(0, (v - GV0) / GS)), i = Math.floor(fu), j = Math.floor(fv), a = fu - i, b = fv - j;
    return HG[j * NU + i] * (1 - a) * (1 - b) + HG[j * NU + i + 1] * a * (1 - b) + HG[(j + 1) * NU + i] * (1 - a) * b + HG[(j + 1) * NU + i + 1] * a * b;
  };
  const on = (lift) => (u, v) => H(u, v) + lift;
  // the esplanade is one level terrace (photos 026, 032: flat, the steps take the fall at its west edge): its floor is the
  // highest terrain under it, so it never sinks; the fall to the lower plaza is taken by the steps
  let PY = -1e9; for (let u = PLAZA.u0; u <= PLAZA.u1; u += 1) for (let v = PLAZA.v0; v <= PLAZA.v1; v += 1) PY = Math.max(PY, H(u, v));
  // (a gentle fall eastward to the road kerb is kept: the floor is a plane through the kerb height and the west edge)
  const yKerbE = H(PLAZA.u1, AXV) + 0.15;
  PY = Math.max(PY + 0.06, yKerbE);
  const plazaY = () => PY;
  const yLow = H(STEPS_W.u1 - 0.6, AXV) + 0.08;                          // lower plaza at the foot of the steps
  const nSteps = Math.max(2, Math.round((PY - yLow) / 0.15));

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const off = (u) => ({ polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: u });
  const tp = (name, s, color = 0xffffff, o = {}) => { const t = ctx.texPair(name); for (const k of [t.albedo, t.normal]) k.repeat.set(s, s); return std({ map: t.albedo, normalMap: t.normal, color, roughness: 0.92, ...o }); };
  const road = roadMaterials(ctx);
  const plazaT = gridPlazaTex(); plazaT.repeat.set(1 / PLAZA_PERIOD, 1 / PLAZA_PERIOD); plazaT.offset.set(-(LAWN_OCT.u0 - 0.32) / PLAZA_PERIOD, (AXV - LAWN_OCT.h - 0.32) / PLAZA_PERIOD);   // grid lines run along the lawn panel's sides
  const brickT = brickBandTex(); brickT.repeat.set(1 / 1.6, 1 / 1.6);
  const ivyT = ivyTex(); ivyT.repeat.set(0.5, 0.5);
  const mulchT = mulchTex(); mulchT.repeat.set(0.5, 0.5);
  const mats = {
    lawn: tp('grass_glade', 1 / 3, 0xb2c49a, { roughness: 1, ...off(-2) }),
    bed: std({ map: mulchT, roughness: 1, ...off(-3) }),
    ivy: std({ map: ivyT, roughness: 0.95, ...off(-3) }),
    road: road.road, paint: road.paint,
    walk: tp('asphalt', 1 / 5, 0xb4b5b7, { roughness: 0.95, ...off(-4) }),
    pave: std({ map: (() => { const t = asphaltTex(); t.repeat.set(0.25, 0.25); return t; })(), color: 0xcfcfcb, roughness: 0.95, ...off(-2) }),
    conc: tp('path_light', 1 / 2.5, 0xe4e0d8, off(-5)),
    plaza: std({ map: plazaT, roughness: 0.9, ...off(-5) }),
    brick: std({ map: brickT, roughness: 0.88, ...off(-6) }),
    kerb: road.kerb,
    side: tp('path_light', 1 / 1.2, 0xc8c4bc, { roughness: 0.9 }),
    stepBrick: std({ map: brickT.clone(), roughness: 0.88 }),
    stone: tp('beaux_arts_granite', 1 / 2, 0xe8e4dc, { roughness: 0.8 }),
    kerbRing: tp('light_concrete', 1 / 1.5, 0xdcd8d0),
    iron: std({ color: 0x202325, metalness: 0.55, roughness: 0.5, envMap: env, envMapIntensity: 0.5 }),
    banner: std({ map: bannerTex(), roughness: 0.8, side: THREE.DoubleSide }),
    bin: std({ color: 0x2f3a33, roughness: 0.6, metalness: 0.3 }),
    teak: std({ color: 0x9c8f7c, roughness: 0.85 }),
    lampGlass: std({ color: 0xf2e6c0, emissive: 0xffd9a0, emissiveIntensity: NIGHT ? 3.0 : DUSK ? 1.6 : 0.06, roughness: 0.3 }),
  };
  mats.stepBrick.map.repeat.set(1 / 1.6, 1 / 1.6);
  const G = new Geo();
  const area = AREA;

  // ================================================================ GROUND
  // base: lawn over the whole area (what is not paved or planted is turf: the forecourt, South Hall's and Wheeler's lawns)
  G.add('lawn', drape(area, on(0.04), 1.6));

  // --- forecourt walks (asphalt, slab 8 cm with side faces), the stair-foot landing, the sidewalk of South Hall Road
  const walkY = on(0.09), sideBot = on(-0.12);
  const fcPolys = [rect(-28.6, -4.45, -24.25, 5.15), ...PATHS_FC.map((p) => strip(p.pts, p.w))];
  for (const p of fcPolys) { G.add('walk', drape(p, walkY, 1.4)); G.add('side', skirt(p, walkY, sideBot)); }
  // South Hall Road: carriageway (the roads module's asphalt), east sidewalk (concrete, kerb 15 cm)
  const SHR = [[ROAD_W, -18.65], [ROAD_E, -18.65], [ROAD_E + 0.6, 38.0], [ROAD_W + 0.6, 38.0]];
  const roadY = on(0.06);
  G.add('road', drape(SHR, roadY, 1.4));
  const SW = [[ROAD_E, -18.65], [WALK_E, -18.65], [WALK_E + 0.6, 38.0], [ROAD_E + 0.6, 38.0]];
  const walkHi = on(0.17);
  G.add('conc', drape(SW, walkHi, 1.4)); G.add('kerb', skirt(SW, walkHi, sideBot));
  // the service lane along the south side of the esplanade to Campanile Way (OSM 30833167 / 570334345)
  const LANE = strip([[ROAD_W + 0.2, 21.4], [-64.8, 22.4], [-81.1, 23.2], [-92.0, 19.2], [-99.5, 9.0]], 5.0);
  G.add('road', drape(LANE, on(0.045), 1.4));                           // under the lower plaza where they meet

  // --- the esplanade: level brick-grid floor, octagonal lawn with a brick band, two round planters, north and south beds
  const PL = rect(PLAZA.u0, PLAZA.v0, PLAZA.u1, PLAZA.v1);
  G.add('plaza', drape(PL, plazaY, 2.0));
  G.add('side', skirt(PL, plazaY, sideBot));
  const OCT = octagon(LAWN_OCT.u0, LAWN_OCT.u1, AXV, LAWN_OCT.h, LAWN_OCT.ch), OCT_B = offsetPoly(OCT, 0.42);
  G.add('brick', drape(OCT_B, () => PY + 0.012, 2.0));
  G.add('lawn', drape(OCT, () => PY + 0.03, 1.5));
  // brick band round the plaza edge (west edge = top of the steps)
  for (const p of [rect(PLAZA.u0, PLAZA.v0, PLAZA.u0 + 0.9, PLAZA.v1), rect(PLAZA.u0, PLAZA.v0, PLAZA.u1, PLAZA.v0 + 0.45), rect(PLAZA.u0, PLAZA.v1 - 0.45, PLAZA.u1, PLAZA.v1)]) G.add('brick', drape(p, () => PY + 0.012, 2.0));
  // north bed along the Bancroft front (ivy, clipped shrubs) and the south bed by the lane
  const BED_N = [[-70.2, -13.6], [-51.3, -13.6], [-51.3, -18.65], [-61.6, -18.65], [-61.6, -18.2], [-70.2, -18.0]];
  G.add('ivy', drape(BED_N, on(0.07), 1.4)); G.add('kerbRing', skirt(BED_N.slice(0, 2), on(0.2), sideBot, { closed: false }));
  const BED_S = [[-70.2, 16.6], [-51.3, 16.6], [ROAD_W + 0.1, 18.9], [-64.8, 19.9], [-70.2, 20.4]];
  G.add('ivy', drape(BED_S, on(0.07), 1.4));
  // round planters: low concrete ring, ivy fill, a tree each (photo 029)
  for (const [pu, pv] of PLANTERS) {
    const ring = ellipse(pu, pv, PLANTER_R, PLANTER_R, 32);
    G.add('ivy', drape(ring, () => PY + 0.32, 1.2));
    G.add('kerbRing', skirt(ring, () => PY + 0.38, () => PY - 0.02));
    G.add('kerbRing', skirt(ellipse(pu, pv, PLANTER_R - 0.22, PLANTER_R - 0.22, 32), () => PY + 0.38, () => PY + 0.3));
    G.add('kerbRing', drape(ring, () => PY + 0.38, 3.0, [ellipse(pu, pv, PLANTER_R - 0.22, PLANTER_R - 0.22, 32)]));
  }

  // --- brick steps down to the lower plaza, granite balustrades on either side (photos 029, 032, 034)
  {
    const S = STEPS_W, n = nSteps, tr = (S.u0 - S.u1) / n, rise = (PY - yLow) / n;
    for (let i = 0; i < n; i++) {
      const uTop = S.u0 - tr * i, yt = PY - rise * (i + 1);
      G.box('stepBrick', uTop - tr, Math.min(yt, H(uTop - tr, AXV)) - 0.6, S.vA, uTop, yt, S.vB);
    }
    // landing apron at the foot
    // balustrades: plinth, balusters, rail, end pedestals with caps
    const balM = [];
    for (const [va, vb] of BALUS) {
      const uc = S.u0 - 0.15, y0 = Math.min(PY, H(uc, (va + vb) / 2) + 0.1);
      G.box('stone', uc - 0.28, y0 - 0.8, va, uc + 0.28, PY + 0.18, vb);
      G.box('stone', uc - 0.24, PY + 0.86, va, uc + 0.24, PY + 1.0, vb);
      for (const v of [va, vb]) { G.box('stone', uc - 0.36, y0 - 0.8, v - 0.36, uc + 0.36, PY + 1.08, v + 0.36); G.box('stone', uc - 0.42, PY + 1.08, v - 0.42, uc + 0.42, PY + 1.18, v + 0.42); }
      const nb = Math.floor((vb - va - 0.9) / 0.32);
      for (let k = 0; k < nb; k++) balM.push(M(uc, PY + 0.18, va + 0.45 + (k + 0.5) * (vb - va - 0.9) / nb));
      // the plaza is higher than the lower plaza here: the plinth's west face is the retaining wall
      G.box('stone', uc - 0.28, Math.min(H(uc - 0.3, va), H(uc - 0.3, vb)) - 0.4, va, uc - 0.2, PY + 0.18, vb);
    }
    // retaining wall along the west edge beyond the balustrades (to the beds)
    for (const [va, vb] of [[PLAZA.v0 - 4.4, BALUS[0][0] - 0.36], [BALUS[1][1] + 0.36, PLAZA.v1 + 3.8]]) G.box('stone', S.u0 - 0.4, Math.min(H(S.u0 - 0.4, va), H(S.u0 - 0.4, vb)) - 0.4, va, S.u0 + 0.05, PY + 0.45, vb);
    root.userData.balusters = balM;
    var BAL_MATS = balM;
  }

  // --- lower plaza (asphalt) with the juniper island; the Bancroft corner bed with the big trees
  const LOW = [[STEPS_W.u0 + 0.3, -13.6], [STEPS_W.u0 + 0.3, 16.6], [-76.0, 17.4], [-88.0, 16.0], [-98.0, 12.0], [-104.6, WAY_S], [-104.6, WAY_N], [-100.0, -6.2], [-94.6, -9.0], [-86.0, -9.5], [STEPS_W.u0 + 0.3, -9.5]];
  G.add('pave', drape(LOW, on(0.07), 1.4));
  const ISL = ellipse(ISLAND.u, ISLAND.v, ISLAND.a, ISLAND.b, 36);
  G.add('bed', drape(ISL, on(0.16), 1.2)); G.add('kerbRing', skirt(ISL, on(0.18), on(-0.05)));
  const BED_BC = [[STEPS_W.u1, -9.5], [-86.0, -9.5], [-94.6, -9.0], [-100.0, -6.2], [-104.6, WAY_N], [-105.8, -12.4], [-105.8, -15.4], [-94.6, -15.6], [-94.6, -17.6], [-70.2, -18.0], [-70.2, -13.6], [STEPS_W.u1, -13.6]];
  G.add('bed', drape(BED_BC, on(0.07), 1.4)); G.add('kerbRing', skirt(BED_BC.slice(0, 5), on(0.2), sideBot, { closed: false }));
  // the walk from the Bancroft's south door down through the bed (OSM 1364194329/333)
  { const p = rect(-95.8, -15.6, -91.8, -9.2); G.add('conc', drape(p, on(0.1), 1.2)); }

  // --- Campanile Way: carriageway, sidewalks, the Doe-side bed with the redwoods, Wheeler's lawn strip
  const xW = (v) => (-181.0 + 1.03 - SN * v) / CS;                    // u of the west boundary (world x -181) at v
  const WAY = [[-104.6, WAY_N], [-104.6, WAY_S], [-168.2, WAY_S + 0.4], [xW(WAY_S + 0.5), WAY_S + 0.5], [xW(WAY_N - 0.1), WAY_N - 0.1], [-168.0, WAY_N]];
  G.add('pave', drape(WAY, on(0.07), 1.6));
  // parking bay on the Doe side (cars park against the islands, photo 029)
  const SWN = [[-104.6, WAY_N], [-168.0, WAY_N], [-168.0, WAY_N - 2.0], [-104.6, WAY_N - 2.0]];
  G.add('conc', drape(SWN, walkHi, 1.4)); G.add('kerb', skirt(SWN, walkHi, sideBot));
  const SWS = [[-104.6, WAY_S], [-104.6, WAY_S + 2.0], [-168.2, WAY_S + 2.4], [-168.2, WAY_S + 0.4]];
  G.add('conc', drape(SWS, walkHi, 1.4)); G.add('kerb', skirt(SWS, walkHi, sideBot));
  const BED_DOE = [[-104.6, WAY_N - 2.0], [-168.0, WAY_N - 2.0], [-168.0, -11.3], [-105.8, -12.4]];
  G.add('bed', drape(BED_DOE, on(0.07), 1.6));
  const BED_WH = [[-104.6, 17.9], [-168.2, 18.6], [-168.2, 21.6], [-104.6, 21.0]];
  G.add('ivy', drape(BED_WH, on(0.07), 1.6));
  // west end: beds under the trees west of Doe, the walk along Durant
  G.add('bed', drape([[-168.6, -14.0], [xW(-14.0), -14.0], [xW(WAY_N - 0.1), WAY_N - 0.1], [-168.0, WAY_N]], on(0.07), 1.6));
  // round planter islands in the carriageway (photo 029, 035)
  for (const [list, v] of [[ISLANDS_N, WAY_N + 1.6], [ISLANDS_S, WAY_S - 1.6]]) for (const u of list) {
    const c = ellipse(u, v, ISL_R, ISL_R, 20);
    G.add('ivy', drape(c, on(0.2), 1.0)); G.add('kerbRing', skirt(c, on(0.22), on(-0.05)));
  }
  // paint: a crosswalk over the Way at the lower plaza, the centre line
  for (let k = 0; k < 8; k++) { const v = WAY_N + 0.6 + k * 1.6; G.add('paint', drape(rect(-102.4, v, -99.4, v + 0.7), on(0.09), 2)); }

  // ================================================================ FURNITURE
  // lamps: black cast-iron posts; banners on the Way (photo 034)
  const LAMPS = [
    [ROAD_E + 1.3, -12.0, 0], [ROAD_E + 1.4, 10.0, 0], [ROAD_E + 1.6, 31.0, 0],
    [PLAZA.u0 + 1.0, PLAZA.v0 + 1.0, 0, PY], [PLAZA.u0 + 1.0, PLAZA.v1 - 1.0, 0, PY], [PLAZA.u1 - 0.8, PLAZA.v0 + 1.0, 0, PY], [PLAZA.u1 - 0.8, PLAZA.v1 - 1.0, 0, PY],
    [-78.0, ISLAND.v + ISLAND.b + 1.2, 0], [-88.0, -9.0, 0],
    ...[-112, -132, -152, -172].map((u) => [u, WAY_N - 0.9, 1]), ...[-118, -138, -158].map((u) => [u, WAY_S + 1.1, 1]),
  ];
  const postM = [], glassM = [];
  for (const [u, v, banner, y0] of LAMPS) {
    const y = y0 !== undefined ? y0 : H(u, v) + 0.16;
    postM.push(M(u, y, v, 0, 1.05, 1.05, 1.05)); glassM.push(M(u, y, v, 0, 1.05, 1.05, 1.05));
    if (banner) {
      G.box('iron', u - 0.02, y + 3.35, v - 0.45, u + 0.02, y + 3.38, v + 0.45);
      for (const s of [-1, 1]) G.add('banner', new THREE.PlaneGeometry(0.42, 1.05), M(u, y + 2.75, v + s * 0.24, Math.PI / 2));
    }
  }
  // benches (teak slats on cast frames) along the esplanade beds, facing the lawn panel; bins
  const benchM = [];
  for (const u of [-66.5, -62.6, -53.6]) { benchM.push(M(u, PY, PLAZA.v0 + 1.1, Math.PI)); benchM.push(M(u, PY, PLAZA.v1 - 1.1, 0)); }
  for (const u of [-114.5, -127.5, -140.5, -153.5]) { const v = WAY_S + 3.3; benchM.push(M(u, H(u, v) + 0.04, v, 0)); }
  for (const [u, v, y] of [[PLAZA.u1 - 1.2, AXV - 6.0, PY], [PLAZA.u0 + 1.2, PLAZA.v0 + 2.4, PY], [-26.0, -5.0, null], [-106.0, WAY_N - 1.0, null], [-150.0, WAY_S + 1.2, null]]) {
    const yy = y === null ? H(u, v) + 0.16 : y;
    G.add('bin', new THREE.CylinderGeometry(0.3, 0.28, 0.95, 12), M(u, yy + 0.475, v)); G.add('bin', new THREE.CylinderGeometry(0.33, 0.33, 0.08, 12), M(u, yy + 0.96, v));
  }

  // ================================================================ ASSEMBLE STATIC GEOMETRY
  let tris = G.build(mats, grp, 'cw_');
  const inst = (geo, mat, list, name, shadow = true) => { if (!list.length) return null; const im = instanced(geo, mat, list, name); im.castShadow = shadow; im.receiveShadow = true; grp.add(im); tris += ((geo.index ? geo.index.count : geo.attributes.position.count) / 3) * list.length; return im; };
  inst(baluster(0.68), mats.stone, BAL_MATS, 'cw_balusters');
  { const lp = lampPost(3.9); inst(lp.post, mats.iron, postM, 'cw_lamp_posts'); inst(lp.glass, mats.lampGlass, glassM, 'cw_lamp_glass', false); }
  {
    const parts = [];
    for (let i = 0; i < 4; i++) parts.push(clean(new THREE.BoxGeometry(1.8, 0.035, 0.09).translate(0, 0.45, -0.2 + i * 0.105)));
    for (let i = 0; i < 3; i++) parts.push(clean(new THREE.BoxGeometry(1.8, 0.09, 0.03).rotateX(-0.18).translate(0, 0.6 + i * 0.13, 0.26 + i * 0.024)));
    for (const s of [-0.82, 0.82]) { parts.push(clean(new THREE.BoxGeometry(0.06, 0.45, 0.06).translate(s, 0.225, -0.2)), clean(new THREE.BoxGeometry(0.06, 0.88, 0.06).translate(s, 0.44, 0.26)), clean(new THREE.BoxGeometry(0.06, 0.05, 0.56).translate(s, 0.66, 0.0))); }
    inst(mergeGeometries(parts), mats.teak, benchM, 'cw_benches');
  }

  // ================================================================ TREES AND SHRUBS (instanced, the map's low-poly style)
  const fol = (name) => { const t = ctx.texPair(name); t.albedo.repeat.set(1, 1); return t.albedo; };
  const crownMat = std({ map: fol('foliage_oak'), color: 0xffffff, flatShading: true, roughness: 0.92 });
  const trunkMat = std({ map: fol('tree_trunk'), color: 0xd0c4b8, flatShading: true, roughness: 0.95 });
  const conMat = std({ map: fol('foliage_redwood'), color: 0xffffff, flatShading: true, roughness: 0.95 });
  const C = (hex) => new THREE.Color(hex);
  // [kind, u, v, H, R, colour]: kinds r = round broadleaf, c = conifer, p = pollarded plane (in a planter/island)
  const TREES = [
    // forecourt lawns (aerial canopies; photo 026: a bare-crowned tree on the south lawn by the road)
    ['r', -38.0, -14.5, 12, 4.6, 0x5f7f45], ['r', -30.5, -12.0, 8, 3.2, 0x6a8a4a], ['r', -40.0, 17.0, 9, 3.2, 0x86a062], ['r', -34.0, 27.5, 10, 4.0, 0x678a48],
    // the esplanade planters and its corners (the tall redwood by the Bancroft corner, photo 033)
    ['r', PLANTERS[0][0], PLANTERS[0][1], 8.5, 3.6, 0x55783f], ['r', PLANTERS[1][0], PLANTERS[1][1], 8.0, 3.4, 0x5d8044],
    ['c', -68.5, -15.6, 30, 2.6, 0x3e5a3a], ['r', -73.5, 21.5, 9, 3.8, 0x6b8a4a], ['r', -79.5, 28.0, 11, 4.6, 0x5c7c44],
    // big trees over the Bancroft corner bed (aerial: one dense canopy u -100..-78)
    ['r', -82.0, -11.0, 14, 5.0, 0x4f6f3c], ['r', -93.0, -10.6, 15, 5.0, 0x557540], ['c', -101.5, -8.0, 27, 3.4, 0x3a5638],
    // Doe side: the row of redwoods and cedars (photos 029, 033, 034)
    ['c', -111.0, -7.4, 31, 3.4, 0x3b5739], ['c', -121.5, -7.4, 36, 3.4, 0x40603c], ['c', -131.0, -7.4, 33, 3.4, 0x395437], ['r', -141.0, -7.6, 13, 4.0, 0x4f723f],
    ['r', -150.5, -7.6, 12, 4.0, 0x4c6e3c], ['c', -160.0, -7.4, 26, 3.4, 0x44623e],
    // Wheeler side: lawn trees
    ['r', -110.5, 15.2, 11, 3.6, 0x628545], ['r', -126.0, 15.4, 12, 3.8, 0x5a7c42], ['r', -142.0, 15.6, 10, 3.6, 0x6b8b4b], ['r', -157.5, 15.8, 12, 3.8, 0x5d7f44],
    // South Hall's north lawn
    ['r', -95.0, 27.0, 10, 4.2, 0x648647], ['c', -84.0, 33.5, 22, 3.4, 0x40603c],
    // west of Doe and along Durant (photo 035: a tall conifer on the lawn, round trees)
    ['c', -176.0, -8.0, 30, 3.4, 0x3b5739], ['r', -175.0, 15.8, 11, 3.8, 0x5e8046], ['r', -185.5, 16.0, 10, 3.6, 0x55783f],
  ];
  for (const u of ISLANDS_N) TREES.push(['p', u, WAY_N + 1.6, 7.5, 2.5, 0x7a9a55]);
  for (const u of ISLANDS_S) TREES.push(['p', u, WAY_S - 1.6, 7.0, 2.4, 0x7a9a55]);
  {
    const kinds = { r: [], c: [], p: [] };
    for (const [k, u, v, Hh, R0, col] of TREES) {
      const inPl = PLANTERS.some(([pu, pv]) => Math.hypot(pu - u, pv - v) < 0.1);
      const y = inPl ? PY + 0.3 : H(u, v) + (k === 'p' ? 0.2 : 0.04);
      kinds[k].push({ u, v, y, Hh, R0, col, s: R() });
    }
    const VAR = 3;
    const gens = {
      r: (i) => roundTree(i + 1, { H: 10, R0: 4.2, trunkH: 3.0, blobs: 7 }),
      c: (i) => conifer(i + 1, [{ H: 28, R0: 3.8, base: 5.5, tiers: 11, droop: 0.7 }, { H: 28, R0: 3.8, base: 4.0, tiers: 9, droop: 0.9 }, { H: 28, R0: 3.8, base: 3.2, tiers: 7, droop: 1.3 }][i]),
      p: (i) => pollard(i + 1, { H: 7.5, R0: 2.2 }),
    };
    for (const k of ['r', 'c', 'p']) for (let vi = 0; vi < VAR; vi++) {
      const list = kinds[k].filter((_, i) => i % VAR === vi); if (!list.length) continue;
      const g = gens[k](vi), ms = list.map((t) => { const sh = t.Hh / (k === 'r' ? 10 : k === 'c' ? 28 : 7.5), sr = t.R0 / (k === 'r' ? 4.2 : k === 'c' ? 3.8 : 2.5); return M(t.u, t.y, t.v, t.s * 6.28, sr, sh, sr); });
      const tr = inst(g.trunk, trunkMat, ms, `cw_tree_${k}${vi}_trunk`);
      const cr = inst(g.crown, k === 'c' ? conMat : crownMat, ms, `cw_tree_${k}${vi}_crown`);
      list.forEach((t, i) => { const c = C(t.col).lerp(C(0xffffff), k === 'c' ? 0.7 : 0.82); c.offsetHSL(0, 0, (R() - 0.5) * 0.04); cr.setColorAt(i, c); tr.setColorAt(i, C(0xffffff).offsetHSL(0, 0, (R() - 0.5) * 0.06)); });
      cr.instanceColor.needsUpdate = true; tr.instanceColor.needsUpdate = true;
    }
  }
  // shrubs: clipped evergreens along the building beds, junipers on the island, mounds in the planters' rims
  {
    const ev = [], jun = [];
    const scatter = (poly, step, fn) => { let b = [1e9, -1e9, 1e9, -1e9]; for (const [u, v] of poly) b = [Math.min(b[0], u), Math.max(b[1], u), Math.min(b[2], v), Math.max(b[3], v)]; for (let u = b[0]; u < b[1]; u += step) for (let v = b[2]; v < b[3]; v += step) { const pu = u + (R() - 0.5) * step * 0.7, pv = v + (R() - 0.5) * step * 0.7; if (inPoly(pu, pv, poly)) fn(pu, pv); } };
    scatter(offsetPoly(ISL, -0.8), 1.45, (u, v) => jun.push(M(u, H(u, v) + 0.14, v, R() * 6.28, 0.6 + R() * 0.35, 0.5 + R() * 0.25, 0.6 + R() * 0.35)));
    // along the building fronts: a row of clipped shrubs 1 m off the wall, gaps here and there
    const row = (a, b, step, h, w, yFn) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.floor(L / step); for (let i = 0; i <= n; i++) { if (R() < 0.12) continue; const t = i / Math.max(1, n), u = a[0] + (b[0] - a[0]) * t, v = a[1] + (b[1] - a[1]) * t; ev.push(M(u, yFn(u, v), v, R() * 6.28, w * (0.85 + R() * 0.3), h * (0.8 + R() * 0.4), w * (0.85 + R() * 0.3))); } };
    row([-70.0, -16.8], [-61.9, -17.0], 1.4, 0.9, 0.9, on(0.05));
    row([-94.0, -16.6], [-71.0, -16.9], 1.4, 0.9, 0.9, on(0.05));
    row([-106.5, -11.4], [-167.0, -10.4], 1.6, 1.0, 1.0, on(0.05));
    row([-106.0, 18.9], [-167.5, 19.6], 1.5, 0.8, 0.9, on(0.05));
    row([-70.0, 18.6], [-52.5, 18.0], 1.3, 0.7, 0.8, on(0.05));
    // north bed of the esplanade: low mounds
    scatter(BED_N, 1.6, (u, v) => { if (v < -14.4) ev.push(M(u, H(u, v) + 0.05, v, R() * 6.28, 0.8 + R() * 0.4, 0.5 + R() * 0.3, 0.8 + R() * 0.4)); });
    const ivyLike = std({ map: fol('foliage_oak'), color: 0xffffff, flatShading: true, roughness: 0.95 });
    const e = inst(shrub(3, 1), ivyLike, ev, 'cw_shrubs');
    const j = inst(shrub(7, 1), ivyLike, jun, 'cw_junipers');
    if (e) { for (let i = 0; i < ev.length; i++) e.setColorAt(i, C(0x4a6a3a).lerp(C(0xffffff), 0.75).offsetHSL(0, 0, (R() - 0.5) * 0.06)); e.instanceColor.needsUpdate = true; }
    if (j) { for (let i = 0; i < jun.length; i++) j.setColorAt(i, C(0x3d5e45).lerp(C(0xffffff), 0.7).offsetHSL(0, 0, (R() - 0.5) * 0.05)); j.instanceColor.needsUpdate = true; }
  }

  // ---------------------------------------------------------------- night lighting (the pool lights 4 of them)
  if (DARK) {
    const k = NIGHT ? 1 : 0.45;
    for (const [u, v, y] of [[-60.5, AXV, PY + 4.2], [-84.0, AXV, H(-84, AXV) + 4.2], [-125.0, 3.0, H(-125, 3) + 4.2], [-160.0, 3.0, H(-160, 3) + 4.2]]) {
      const pl = new THREE.PointLight(0xffc98a, 18 * k, 22, 1.8); pl.position.set(u, y, v); grp.add(pl);
    }
  }

  root.updateMatrixWorld(true);
  root.userData.triangles = Math.round(tris);
  window.__cwInfo = { tris: Math.round(tris), cut, PY: +PY.toFixed(2), yLow: +yLow.toFixed(2), nSteps, ms: Math.round(performance.now() - t0) };
  console.log('[area_campanileway]', JSON.stringify(window.__cwInfo));
  return root;
}
