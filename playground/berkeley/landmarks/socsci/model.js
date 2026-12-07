// Social Sciences Building (Barrows Hall until 2020; UC Berkeley, 1964) — hand-built landmark model.
// Frame ("local"): the slab follows the campus grid rotated 9.1 degrees: local x = u runs east along the long axis,
// local z = v runs south across it (north face at v = 0, south face at v = W), y = absolute height.
// Origin = NW corner of the slab (OSM relation 11307389, see opus/NOTES.md). Ground-floor level G = 39.4.
import * as THREE from 'three';
import { Batcher, M, instanced } from '../doe/lib.js';
import { envGradient, envNight, rng } from '../doe/tex.js?v=2';
import { concreteTex, redPanelTex, paneTex } from './tex.js?v=2';
import { splitTrees } from '../trees/model.js';
import { zbias } from '../trees/zbias.js';

// ------------------------------------------------------------------ frame
const O = [-58.6, 216.8], PHI = 9.1 * Math.PI / 180;
const UX = [Math.cos(PHI), -Math.sin(PHI)], VZ = [Math.sin(PHI), Math.cos(PHI)];
export const toWorld = (u, v) => [O[0] + UX[0] * u + VZ[0] * v, O[1] + UX[1] * u + VZ[1] * v];
export const toLocal = (x, z) => { const dx = x - O[0], dz = z - O[1]; return [dx * UX[0] + dz * UX[1], dx * VZ[0] + dz * VZ[1]]; };

// OSM outline (four outer ways, one ring), world metres
export const RING = [[2.6, 206.9], [11.1, 205.5], [25.1, 203.2], [30.5, 202.4], [34.5, 227.1], [29.0, 228.1], [15.6, 230.4], [-54.8, 241.2], [-58.6, 216.8], [-46.9, 214.9], [-44.1, 214.4], [-44.6, 210.7], [-47.0, 196.3], [-30.9, 193.9], [-28.2, 193.4], [-27.1, 200.5], [-32.7, 201.4], [-30.9, 212.3], [-21.1, 210.7], [-11.0, 209.1], [-12.9, 197.8], [-18.8, 198.8], [-19.9, 191.9], [-17.4, 191.5], [-0.3, 188.8]];
export const L = 90.25, W = 24.7;                   // slab (u 0..L, v 0..W)
const G = 39.4, FH = 3.1, NF = 9;                   // ground floor level, floor height, 9 window floors (ground + 8)
const Y9 = G + NF * FH, Y10 = Y9 + FH;              // loggia floor / its top (under the roof slab)
const YR0 = Y10 + 0.6, YR1 = YR0 + 0.7;             // roof slab bottom / top
const YPH = YR1 + 2.7;                              // penthouse top  (= 73.8, the manifest's 73.7)
const BAY = L / 13, MOD = BAY / 2;                  // 13 bays of 6.94 m, two window modules each
const UW = 2 * BAY, UE = 9.5 * BAY;                 // pale central zone u UW..UE; dark blind-ish ends outside
const OH_S = 1.5, OH_E = 2.1;                       // roof overhang on the long sides / at the ends
const RECESS = 1.3;                                 // loggia set-back
// low parts (OSM ways 826537150 and 826537152), world pts -> local at module load
export const WING_A = [[-11.0, 209.1], [-12.9, 197.8], [-18.8, 198.8], [-19.9, 191.9], [-17.4, 191.5], [-0.3, 188.8], [2.6, 206.9]].map((p) => toLocal(...p));
export const WING_B = [[-44.1, 214.4], [-44.6, 210.7], [-47.0, 196.3], [-30.9, 193.9], [-28.2, 193.4], [-27.1, 200.5], [-32.7, 201.4], [-30.9, 212.3]].map((p) => toLocal(...p));
for (const w of [WING_A, WING_B]) { w[0][1] = 0; w[w.length - 1][1] = 0; }       // the two ends sit on the slab's north face
export const WING_A_H = 2 * FH + 0.5, WING_B_H = 4.3;                            // roof heights above G (A: two storeys, B: one tall storey)
export const CAN = { u0: 29.6, u1: 40.6, d: 6.6, h: 3.7 };                       // entrance canopy between the wings

// carve: the ring pushed out by the roof overhang
function offsetRing(pts, d) {
  let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }
  const s = a > 0 ? 1 : -1, n = pts.length, out = [];
  const nrm = (p, q) => { const dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz) || 1; return [s * dz / l, -s * dx / l]; };
  for (let i = 0; i < n; i++) {
    const A = nrm(pts[(i + n - 1) % n], pts[i]), B = nrm(pts[i], pts[(i + 1) % n]);
    const k = 1 + A[0] * B[0] + A[1] * B[1];
    out.push([pts[i][0] + d * (A[0] + B[0]) / k, pts[i][1] + d * (A[1] + B[1]) / k]);
  }
  return out;
}
export const footprint = offsetRing(RING, 2.0);
export const carveLayers = ['zone', 'props'];
export const carveAboveY = 37.4;

// point test against every solid of the building, in world coordinates (used by the scripted tree-clip check, opus/probe)
function inPoly(pt, poly) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, zi] = poly[i], [xj, zj] = poly[j]; if ((zi > pt[1]) !== (zj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - zi)) / (zj - zi) + xi) c = !c; } return c; }
export function isSolid(x, y, z, m = 0) {
  const [u, v] = toLocal(x, z);
  if (u > -OH_E - m && u < L + OH_E + m && v > -OH_S - m && v < W + OH_S + m && y > YR0 - m && y < YPH + 2.6 + m) return true;     // roof slab, penthouse, plant
  if (u > -m && u < L + m && v > -m && v < W + m && y < Y10 + m) return true;                                                      // core and loggia
  if (inPoly([u, v], WING_A) && y < G + WING_A_H + 0.5 + m) return true;
  if (inPoly([u, v], WING_B) && y < G + WING_B_H + 0.5 + m) return true;
  if (u > CAN.u0 - m && u < CAN.u1 + m && v > -CAN.d - m && v < m && y > G + CAN.h - m && y < G + CAN.h + 0.4 + m) return true;     // canopy slab
  for (const cu of [CAN.u0 + 0.5, (CAN.u0 + CAN.u1) / 2 - 1.8, (CAN.u0 + CAN.u1) / 2 + 1.8, CAN.u1 - 0.5]) if (Math.abs(u - cu) < 0.2 + m && Math.abs(v + CAN.d - 0.45) < 0.25 + m && y < G + CAN.h + m) return true;
  return false;
}

export async function build(THREE_, ctx) {
  const T = ctx.time || 'day', NIGHT = T === 'night', DUSK = T === 'dusk';
  const root = new THREE.Group(); root.name = 'socsci';
  const bldg = new THREE.Group(); bldg.position.set(O[0], 0, O[1]); bldg.rotation.y = PHI; root.add(bldg);
  const B = new Batcher(), R = rng(1964);
  const gAt = (u, v) => { const [x, z] = toWorld(u, v); return ctx.sampleGround(x, z); };

  // ---------------------------------------------------------------- seat: lowest ground around the perimeter
  let gmin = 1e9;
  const ringL = RING.map((p) => toLocal(...p));
  for (let i = 0; i < ringL.length; i++) {
    const a = ringL[i], b = ringL[(i + 1) % ringL.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.5));
    for (let k = 0; k <= n; k++) gmin = Math.min(gmin, gAt(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n));
  }
  const FOOT = gmin - 0.7;

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const LIFT = NIGHT ? 0 : DUSK ? 0.08 : 0.22;
  const tp = (n) => ctx.texPair(n);
  const mkC = (map, o = {}) => { map.repeat.set(0.25, 0.25); return std({ map, roughness: 0.92, emissive: 0x3a3a36, emissiveIntensity: LIFT, ...o }); };
  const gravel = tp('flat_gravel_roof');
  const redT = redPanelTex(); redT.repeat.set(0.25, 0.25);
  const mats = {
    pale: mkC(concreteTex({ base: [187, 190, 180], seed: 3 })),
    dark: mkC(concreteTex({ base: [104, 104, 100], seed: 9, stain: 1 })),
    band: mkC(concreteTex({ base: [200, 202, 192], seed: 5, rows: 2 })),
    slab: mkC(concreteTex({ base: [176, 178, 168], seed: 7, rows: 1 })),
    red: std({ map: redT, roughness: 0.9, emissive: 0x30140e, emissiveIntensity: LIFT }),
    gravel: std({ map: gravel.albedo, normalMap: gravel.normal, color: 0xd2d0c8, roughness: 0.95 }),
    metal: std({ color: 0x8a8d8c, metalness: 0.5, roughness: 0.5, envMap: env, envMapIntensity: 0.3 }),
    louver: std({ color: 0x2a2d2c, metalness: 0.3, roughness: 0.6 }),
    frame: std({ color: 0x4a4e4c, metalness: 0.4, roughness: 0.5 }),
    paving: std({ color: 0xb4b0a6, roughness: 0.95 }),
  };
  for (const m of [gravel.albedo, gravel.normal]) m.repeat.set(1 / 6, 1 / 6);
  const EI = NIGHT ? 1.6 : DUSK ? 1.2 : 0.0;
  const glassMat = (lit, cols) => {
    const day = paneTex({ lit: false, seed: 1, cols });
    const o = { map: day, metalness: 0.45, roughness: 0.2, envMap: env, envMapIntensity: NIGHT ? 0.2 : 0.7 };
    if (!lit) return std(o);
    return std({ ...o, emissive: 0xffffff, emissiveMap: paneTex({ lit: true, seed: 4, cols }), emissiveIntensity: EI });
  };
  const winGeo = new THREE.PlaneGeometry(1, 1);
  const win = { off: [], on: [] }, door = [];
  const litP = 0.5;
  // window of size w x h facing outward at angle th, centre (x, y, z)
  const addWin = (x, y, z, th, w, h) => { (R() < litP ? win.on : win.off).push(M(x, y, z, th, w, h, 1)); };
  const box = (key, x0, x1, y0, y1, z0, z1, o) => B.box(key, x0, y0, z0, x1, y1, z1, o);

  // ================================================================ the slab
  const wingSkip = (u, k) => (u > 14.7 - 0.5 && u < 28.1 + 0.5 && k < 1) || (u > 48.2 - 0.5 && u < 62.0 + 0.5 && k < 2) || (u > CAN.u0 - 0.2 && u < CAN.u1 + 0.2 && k < 1);
  // core in three tones: dark end blocks and the pale central bays (foundation up to the loggia floor)
  box('dark', 0, UW, FOOT, Y9, 0, W);
  box('pale', UW, UE, FOOT, Y9, 0, W);
  box('dark', UE, L, FOOT, Y9, 0, W);

  // central bays: pale grid proud of the wall (spandrel, head, piers), windows recessed behind it
  const DEP = 0.28, PDEP = 0.36;
  for (const side of [0, 1]) {
    const z0 = side ? W : 0, sg = side ? 1 : -1, th = side ? 0 : Math.PI;
    const zz = (d0, d1) => side ? [W + d0, W + d1] : [-d1, -d0];
    for (let k = 0; k < NF; k++) {
      const y0 = G + k * FH, top = k === NF - 1 ? Y9 - 0.35 : y0 + FH;
      const [a, b] = zz(0, DEP);
      box('band', UW, UE, y0, y0 + 0.95, a, b);                       // spandrel
      box('band', UW, UE, y0 + 2.55, top, a, b);                      // head
    }
    for (let k = 0; k <= 13; k++) {
      const u = k * BAY; if (u < UW - 0.01 || u > UE + 0.01) continue;
      const [a, b] = zz(0, PDEP);
      box('band', Math.max(UW, u - 0.3), Math.min(UE, u + 0.3), G, Y9 - 0.35, a, b);
    }
    for (let m = 0; m < 26; m++) {                                      // windows: two per bay
      const u = (m + 0.5) * MOD; if (u < UW || u > UE) continue;
      for (let k = 0; k < NF; k++) {
        if (!side && wingSkip(u, k)) continue;
        addWin(u, G + k * FH + 1.75, z0 + sg * 0.03, th, 1.5, 1.6);
      }
    }
    for (let k = 0; k < 13; k++) {                                      // mullions at bay centres
      const u = (k + 0.5) * BAY; if (u < UW || u > UE) continue;
      const [a, b] = zz(0, 0.2);
      for (let f = 0; f < NF; f++) { if (!side && wingSkip(u, f)) continue; box('band', u - 0.1, u + 0.1, G + f * FH + 0.95, G + f * FH + 2.55, a, b); }
    }
    for (let m = 0; m < 26; m++) {                                      // dark end blocks: single punched windows, a light sill under each
      const u = (m + 0.5) * MOD; if (u >= UW && u <= UE) continue;
      if (u < 1.2 || u > L - 1.2) continue;
      for (let k = 0; k < NF; k++) {
        if (!side && wingSkip(u, k)) continue;
        addWin(u, G + k * FH + 1.7, z0 + sg * 0.03, th, 1.15, 1.4);
        const [a, b] = zz(0, 0.18); box('band', u - 0.75, u + 0.75, G + k * FH + 0.92, G + k * FH + 1.0, a, b);
      }
    }
  }
  for (const side of [0, 1]) {                                          // end walls: dark, eight columns of windows
    const x0 = side ? L : 0, sg = side ? 1 : -1, th = side ? Math.PI / 2 : -Math.PI / 2;
    for (let c = 0; c < 8; c++) {
      const v = (c + 0.5) * W / 8;
      for (let k = 0; k < NF; k++) addWin(x0 + sg * 0.03, G + k * FH + 1.7, v, th, 1.2, 1.4);
    }
  }
  // loggia-floor edge beam all round, then the recessed red top floor with pale columns at the bay lines
  const BEAM = 0.42, BY0 = Y9 - 0.35;
  box('band', -BEAM, L + BEAM, BY0, Y9, -BEAM, 0); box('band', -BEAM, L + BEAM, BY0, Y9, W, W + BEAM);
  box('band', -BEAM, 0, BY0, Y9, 0, W); box('band', L, L + BEAM, BY0, Y9, 0, W);
  box('red', RECESS, L - RECESS, Y9, Y10, RECESS, RECESS + 0.4); box('red', RECESS, L - RECESS, Y9, Y10, W - RECESS - 0.4, W - RECESS);
  box('red', RECESS, RECESS + 0.4, Y9, Y10, RECESS + 0.4, W - RECESS - 0.4); box('red', L - RECESS - 0.4, L - RECESS, Y9, Y10, RECESS + 0.4, W - RECESS - 0.4);
  for (let k = 0; k <= 13; k++) {                                       // columns on both long sides
    const u = Math.min(L - 0.25, Math.max(0.25, k * BAY));
    box('band', u - 0.25, u + 0.25, Y9, Y10, 0.04, 0.54); box('band', u - 0.25, u + 0.25, Y9, Y10, W - 0.54, W - 0.04);
  }
  for (const k of [1, 2, 3, 4, 5, 6, 7]) for (const x of [0.04, L - 0.54]) box('band', x, x + 0.5, Y9, Y10, k * W / 8 - 0.25, k * W / 8 + 0.25);
  for (let k = 0; k < 13; k++) {                                        // dark openings in the red wall (outer faces of the north and south walls)
    if (![2, 3, 4, 5, 6, 7, 10, 11].includes(k)) continue;
    const u = (k + 0.5) * BAY;
    win.off.push(M(u, Y9 + 1.7, RECESS - 0.03, Math.PI, 3.6, 1.9, 1)); win.off.push(M(u, Y9 + 1.7, W - RECESS + 0.03, 0, 3.6, 1.9, 1));
  }
  // roof slab, its gravel top, penthouse and plant
  box('slab', -OH_E, L + OH_E, YR0, YR1 - 0.12, -OH_S, W + OH_S);
  box('gravel', -OH_E + 0.3, L + OH_E - 0.3, YR1 - 0.12, YR1, -OH_S + 0.3, W + OH_S - 0.3);
  const PH = { u0: 12, u1: 79, v0: 3.8, v1: 20.9 };
  box('red', PH.u0, PH.u1, YR1, YPH, PH.v0, PH.v1);
  box('gravel', PH.u0 - 0.2, PH.u1 + 0.2, YPH, YPH + 0.14, PH.v0 - 0.2, PH.v1 + 0.2);
  box('red', 72.5, 77.5, YPH + 0.14, YPH + 2.4, 8.5, 13.5);               // stair / lift overrun
  box('gravel', 72.3, 77.7, YPH + 2.4, YPH + 2.52, 8.3, 13.7);
  for (const [u, v, w, d, h] of [[20, 9, 3, 2, 1.4], [30, 14, 2, 2, 1.8], [42, 8, 4, 2.2, 1.2], [55, 15, 3, 1.5, 1.5], [64, 10, 2.5, 2.5, 1.7], [48, 13, 1.6, 1.6, 2.4]]) box('metal', u - w / 2, u + w / 2, YPH + 0.14, YPH + 0.14 + h, v - d / 2, v + d / 2);
  for (const [u, v, w, d, h] of [[4, 5, 3, 3, 1.1], [86, 18, 2.6, 2.6, 1.3], [8, 20, 2, 2, 1.5], [82, 6, 3.4, 2, 1.2]]) box('metal', u - w / 2, u + w / 2, YR1, YR1 + h, v - d / 2, v + d / 2);
  for (let k = 0; k < 11; k++) {                                          // louvres in the penthouse walls
    const u = PH.u0 + 3 + k * 5.7;
    box('louver', u, u + 2.6, YR1 + 0.6, YR1 + 2.1, PH.v0 - 0.05, PH.v0); box('louver', u, u + 2.6, YR1 + 0.6, YR1 + 2.1, PH.v1, PH.v1 + 0.05);
  }

  // ================================================================ the low wings
  const wallQuad = (key, a, b, y0, y1, outward) => {
    const g = new THREE.BufferGeometry();
    const P = [[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]];
    const tri = outward ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    g.setAttribute('position', new THREE.Float32BufferAttribute(tri.flatMap((i) => P[i]), 3));
    g.computeVertexNormals(); B.add(key, g, null);
  };
  const inside = (pt, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, zi] = poly[i], [xj, zj] = poly[j]; if ((zi > pt[1]) !== (zj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - zi)) / (zj - zi) + xi) c = !c; } return c; };
  function addWing(poly, hAbove, floors) {
    const H = G + hAbove, n = poly.length;
    const shape = new THREE.Shape(poly.map(([u, v]) => new THREE.Vector2(u, -v)));
    const rg = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2); rg.translate(0, H, 0);
    B.add('gravel', rg, null);
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      if (Math.abs(a[1]) < 0.4 && Math.abs(b[1]) < 0.4) continue;        // the edge on the slab's north face
      const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
      let nx = -dz / len, nz = dx / len;                                 // candidate outward normal (matches the quad winding)
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const out = !inside([mid[0] + nx * 0.05, mid[1] + nz * 0.05], poly);
      if (!out) { nx = -nx; nz = -nz; }
      wallQuad('pale', a, b, FOOT, H + 0.35, out);
      B.add('band', new THREE.BoxGeometry(1, 0.1, 0.5), M(mid[0] - nx * 0.18, H + 0.4 + (i % 3) * 0.004, mid[1] - nz * 0.18, Math.atan2(-dz, dx), len, 1, 1));
      if (len < 2.8) continue;
      const cnt = Math.floor(len / 3.3), th = Math.atan2(nx, nz);
      for (let c = 0; c < cnt; c++) {
        const t = (c + 0.5) / cnt, x = a[0] + dx * t, z = a[1] + dz * t;
        for (let k = 0; k < floors; k++) addWin(x + nx * 0.03, G + k * FH + (floors === 1 ? 2.1 : 1.75), z + nz * 0.03, th, 1.5, 1.5);
      }
    }
  }
  addWing(WING_A, WING_A_H, 2);
  addWing(WING_B, WING_B_H, 1);

  // ================================================================ entrance between the wings
  {
    let gm = -1e9; for (let u = CAN.u0 - 1; u <= CAN.u1 + 1; u += 1) for (let v = -CAN.d - 0.6; v <= 0; v += 1) gm = Math.max(gm, gAt(u, v));
    const LT = gm + 0.2;                                                  // landing top, flush with the paving
    box('paving', CAN.u0 - 0.8, CAN.u1 + 0.8, FOOT, LT, -CAN.d - 0.6, 0);
    const cy = G + CAN.h;
    box('slab', CAN.u0, CAN.u1, cy, cy + 0.38, -CAN.d, 0);
    for (const u of [CAN.u0 + 0.5, (CAN.u0 + CAN.u1) / 2 - 1.8, (CAN.u0 + CAN.u1) / 2 + 1.8, CAN.u1 - 0.5]) box('band', u - 0.2, u + 0.2, LT, cy, -CAN.d + 0.25, -CAN.d + 0.65);
    for (const u of [31.9, 35.1, 38.3]) {                                  // three pairs of glazed doors
      door.push(M(u, LT + 1.3, -0.03, Math.PI, 2.6, 2.6, 1));
      box('frame', u - 1.4, u - 1.3, LT, LT + 2.7, -0.2, 0); box('frame', u + 1.3, u + 1.4, LT, LT + 2.7, -0.2, 0); box('frame', u - 1.4, u + 1.4, LT + 2.6, LT + 2.75, -0.2, 0);
    }
  }

  // ================================================================ assemble
  let tris = B.build(mats, bldg);
  for (const m of bldg.children) { m.castShadow = true; m.receiveShadow = true; }
  const inst = (geo, mat, list, name) => { if (!list.length) return null; const im = instanced(geo, mat, list, name); im.castShadow = false; bldg.add(im); tris += 2 * list.length; return im; };
  inst(winGeo, glassMat(false, 1), win.off, 'socsci_glass');
  inst(winGeo, glassMat(true, 1), win.on, 'socsci_glass_lit');
  inst(winGeo, glassMat(true, 2), door, 'socsci_doors');
  if (NIGHT || DUSK) {
    const k = NIGHT ? 1 : 0.5;
    const pl = new THREE.PointLight(0xffd29a, 14 * k, 18, 1.6); pl.position.set((CAN.u0 + CAN.u1) / 2, G + CAN.h - 0.4, -CAN.d / 2); bldg.add(pl);
  }
  root.userData.triangles = Math.round(tris);
  window.__socsciTris = Math.round(tris);
  console.log('[socsci] triangles ~', Math.round(tris), 'FOOT', FOOT.toFixed(2));
  // z-fighting: details lying exactly in the plane of the surface behind them are drawn over it (see ../trees/zbias.js)
  zbias(root, { socsci_glass: 1, socsci_glass_lit: 1 });
  return root;
}

// ------------------------------------------------------------------ trees: removed whole when they clip the building
export const KILL = [[32.5, 204.5], [33.5, 213.5], [34.5, 219.5], [35.5, 229.5], [-30.5, 240.5]];   // trunk bases of the trees whose crowns reach the walls or roof (opus/probe check)
const TREE_BOX = [-80, 60, 170, 265];
export function clearTrees(treesRoot) {
  if (!KILL.length) return 0;
  const { trees } = splitTrees(treesRoot, TREE_BOX);
  const dead = new Map(); let n = 0;
  for (const t of trees) {
    if (t.orphan || !KILL.some((p) => Math.hypot(p[0] - t.x, p[1] - t.z) < 0.7)) continue;
    n++; for (const { mesh, id } of t.parts) { let s = dead.get(mesh); if (!s) dead.set(mesh, s = new Set()); s.add(id); }
  }
  for (const [e, ids] of dead) {
    const keep = []; let changed = false;
    for (let t = 0; t < e.idx.length; t += 3) { if (ids.has(e.comp[t / 3])) { changed = true; continue; } keep.push(e.idx[t], e.idx[t + 1], e.idx[t + 2]); }
    if (changed) { e.m.geometry.setIndex(keep); if (e.m.geometry.boundsTree) e.m.geometry.boundsTree = undefined; }
  }
  return n;
}
