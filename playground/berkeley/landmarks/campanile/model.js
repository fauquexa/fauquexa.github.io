// Sather Tower (the Campanile), UC Berkeley — John Galen Howard, 1913-1915. opus model.
// Tower frame ("local"): u along the north face towards the east, v towards the south, h = height above the terrace.
// Origin = tower centre (OSM way 24024507), rotated 15.2 deg like the OSM outline. See NOTES.md for sources and measurements.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { M, clean, boxUV, lathe, baluster, lampPost, bench, instanced } from '../doe/lib.js';
import { rng, envGradient, envNight } from '../doe/tex.js?v=2';
import { ashlarTex, ASHLAR_W, ASHLAR_H, plainStoneTex, marbleTex, herringboneTex, HERRING_TILE, clockTex, CLOCK_SIZE, glowTex, plaqueTex } from './tex.js?v=2';
import { zbias } from '../trees/zbias.js';

// ------------------------------------------------------------------ frame
const C0 = [-1.03, 0.0];
const TH = 15.2 * Math.PI / 180;
const UX = [Math.cos(TH), -Math.sin(TH)], VZ = [Math.sin(TH), Math.cos(TH)];
export const toWorld = (u, v) => [C0[0] + UX[0] * u + VZ[0] * v, C0[1] + UX[1] * u + VZ[1] * v];

// carve region: terrace (+ walls), west stair, south stairs
const FP_LOCAL = [[-18.6, -18.6], [-13.4, -18.6], [-13.4, -20.6], [12.0, -20.6], [12.0, -18.6], [18.9, -18.6], [18.9, 18.0], [13.2, 18.0], [6.4, 21.0], [-5.4, 21.0], [-11.4, 18.8], [-18.6, 18.8], [-18.6, 5.1], [-24.2, 5.1], [-24.2, -4.4], [-18.6, -4.4]];
export const footprint = FP_LOCAL.map(([u, v]) => toWorld(u, v));
export const carveLayers = ['zone', 'props', 'site'];
export const carveAboveY = 44.0;

// ------------------------------------------------------------------ dimensions (m above the terrace) — NOTES.md
const W0 = 5.15, WT = 4.65, H_TAPER = 53.95;          // shaft half-width at the base and where the taper ends (33'9" -> 30'6")
const SW0 = 2.0, SWT = 1.65, REC = 0.06;              // corner strips and the recess of the central panel
const W = (h) => W0 + (WT - W0) * Math.min(Math.max(h, 0), H_TAPER) / H_TAPER;
const SWf = (h) => SW0 + (SWT - SW0) * Math.min(Math.max(h, 0), H_TAPER) / H_TAPER;
const H_BASE = 0.95, H_FIELD = 53.2;
const B = 4.6, WALL = 1.1, PIER = 1.54, PO = 0.4;   // PO: parapet set forward onto the cornice (ref01 shows it whole from below)               // belfry wall plane (half-width), wall thickness, corner pier
const SILL = 56.6, IMPOST = 61.3, AR = 0.77, ARC_TOP = 62.5, CORN = 65.0;
const OPEN_C = [-2.02, 0, 2.02], COL_C = [-1.01, 1.01], ARC_HALF = 3.06;
const CLOCK_H = 50.65;
const SLITS = [3.3, 10.5, 17.7, 24.9, 32.1, 39.3, 46.5];
const PYR0 = 69.9, PYR1 = 81.3, FINIAL = 85.8;     // from ref01 (camera ~45 m from the west face, see NOTES)
const DOOR = { s0: -0.85, s1: 1.25, h: 3.3 };          // north face (s = -u there): door centred on u = -0.2 (OSM footway)
const TERR = [[-17.8, -17.4], [-13.2, -17.4], [-13.2, -20.2], [11.8, -20.2], [11.8, -17.4], [17.6, -17.4], [17.6, 16.8], [12.4, 16.8], [12.4, 12.6], [-12.1, 12.6], [-12.1, 17.7], [-17.8, 17.7], [-17.8, 4.1], [-16.0, 4.1], [-16.0, -3.6], [-17.8, -3.6]];

const SIDES = [[1, 0], [0, 1], [-1, 0], [0, -1]];       // outward normals (u, v): E, S, W, N
const UP = new THREE.Vector3(0, 1, 0);
function faceMat(k, R) {
  const [nu, nv] = SIDES[k], n = new THREE.Vector3(nu, 0, nv), t = new THREE.Vector3(nv, 0, -nu);
  return new THREE.Matrix4().makeBasis(t, UP, n).setPosition(n.x * R, 0, n.z * R);
}
const mul = (A, Bm) => new THREE.Matrix4().multiplyMatrices(A, Bm);
const sq = (r) => [[r, -r], [r, r], [-r, r], [-r, -r]];
const oct = (r, c) => [[r, -r + c], [r, r - c], [r - c, r], [-r + c, r], [-r, r - c], [-r, -r + c], [-r + c, -r], [r - c, -r]];

// ------------------------------------------------------------------ geometry collector (per material key)
class Geo {
  constructor() { this.parts = new Map(); this.raw = new Map(); }
  add(key, geo, m = null, uv = true) {
    const g = clean(geo.clone());
    if (m) g.applyMatrix4(m);
    if (uv) boxUV(g, 1);
    if (!this.parts.has(key)) this.parts.set(key, []);
    this.parts.get(key).push(g); return this;
  }
  quad(key, a, b, c, d, hint) {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const flip = n[0] * hint[0] + n[1] * hint[1] + n[2] * hint[2] < 0;
    if (!this.raw.has(key)) this.raw.set(key, []);
    const L = this.raw.get(key);
    for (const p of flip ? [a, c, b, a, d, c] : [a, b, c, a, c, d]) L.push(p[0], p[1], p[2]);
  }
  build(mats, group, prefix) {
    let tris = 0;
    for (const [k, pos] of this.raw) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.computeVertexNormals(); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); boxUV(g, 1);
      if (!this.parts.has(k)) this.parts.set(k, []);
      this.parts.get(k).push(g);
    }
    for (const [k, list] of this.parts) {
      if (!mats[k]) { console.warn('no material', k); continue; }
      const g = mergeGeometries(list, false); g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, mats[k]); mesh.name = prefix + k; group.add(mesh);
      tris += g.attributes.position.count / 3;
    }
    return tris;
  }
}

// the current time on the Campanile's own clock: Pacific time, whatever the visitor's time zone
const BERKELEY_CLOCK = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' });
function berkeleyTime() {
  const p = BERKELEY_CLOCK.formatToParts(new Date()), get = (t) => +(p.find((x) => x.type === t) || { value: 0 }).value;
  return [get('hour'), get('minute'), get('second')];
}

// the live map loads its trees after the landmarks, then calls this with the trees layer
const TREE_POLY = [[-16.8, -16.2], [16.6, -16.2], [16.6, 15.6], [-16.8, 15.6]];
export function clearTrees(treesRoot) { return removeTrees({ children: [treesRoot] }, TREE_POLY.map(([u, v]) => toWorld(u, v))); }

// remove whole trees (connected components of the merged tree meshes) whose centre lies inside poly (world x,z)
function removeTrees(scene, poly) {
  const known = new Set([window.__site, window.__props, ...(window.__zones || [])]);
  const inPoly = (x, z) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, zi] = poly[i], [xj, zj] = poly[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };
  let xs = poly.map((p) => p[0]), zs = poly.map((p) => p[1]);
  const bb = [Math.min(...xs) - 15, Math.max(...xs) + 15, Math.min(...zs) - 15, Math.max(...zs) + 15];
  let removed = 0;
  for (const ch of scene.children) {
    if (known.has(ch)) continue;
    let trees = false; ch.traverse((m) => { if (m.isMesh && /foliage|bark|trunk/.test((m.material && m.material.name) || '')) trees = true; });
    if (!trees) continue;
    ch.updateMatrixWorld(true);
    ch.traverse((m) => {
      if (!m.isMesh || !m.geometry.index) return;
      const pos = m.geometry.attributes.position, idx = m.geometry.index.array, mw = m.matrixWorld, v = new THREE.Vector3();
      const W2 = (i) => v.fromBufferAttribute(pos, i).applyMatrix4(mw);
      const parent = new Int32Array(pos.count); for (let i = 0; i < parent.length; i++) parent[i] = i;
      const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
      const near = [];
      for (let t = 0; t < idx.length; t += 3) {
        const p = W2(idx[t]); if (p.x < bb[0] || p.x > bb[1] || p.z < bb[2] || p.z > bb[3]) continue;
        near.push(t);
        const a = find(idx[t]), b = find(idx[t + 1]), c = find(idx[t + 2]); parent[b] = a; parent[find(c)] = a;
      }
      if (!near.length) return;
      const acc = new Map();
      for (const t of near) for (let k = 0; k < 3; k++) { const r = find(idx[t + k]), p = W2(idx[t + k]); const s = acc.get(r) || [0, 0, 0]; s[0] += p.x; s[1] += p.z; s[2]++; acc.set(r, s); }
      const kill = new Set(); for (const [r, s] of acc) if (inPoly(s[0] / s[2], s[1] / s[2])) kill.add(r);
      if (!kill.size) return;
      const keep = [];
      for (let t = 0; t < idx.length; t += 3) { if (kill.has(find(idx[t]))) { removed++; continue; } keep.push(idx[t], idx[t + 1], idx[t + 2]); }
      m.geometry.setIndex(keep);
    });
  }
  return removed;
}

export async function build(THREE_, ctx) {
  const T = ctx.time || 'day', NIGHT = T === 'night', DUSK = T === 'dusk', DARK = NIGHT || DUSK;
  const root = new THREE.Group(); root.name = 'campanile_opus';
  const groundAt = (u, v) => { const [x, z] = toWorld(u, v); return ctx.sampleGround(x, z); };
  // terrace level: median of the (carved) lab ground around the base
  // the lab terrain is not carved, so the terrace sits just above its highest point on the plateau (the edges are retaining walls)
  const gs = [];
  for (let u = -15; u <= 15; u += 1.5) for (let v = -15; v <= 11; v += 1.5) if (Math.max(Math.abs(u), Math.abs(v)) > 5.6) gs.push(groundAt(u, v));
  gs.sort((a, b) => a - b);
  const PL = +(gs[Math.floor(gs.length * 0.995)] + 0.08).toFixed(2);
  const tower = new THREE.Group(); tower.position.set(C0[0], PL, C0[1]); tower.rotation.y = TH; root.add(tower);
  const gAt = (u, v) => groundAt(u, v) - PL;            // lab ground relative to the terrace
  const G = new Geo(), R = rng(17);
  const treesRemoved = ctx.scene ? removeTrees(ctx.scene, [[-16.8, -16.2], [16.6, -16.2], [16.6, 15.6], [-16.8, 15.6]].map(([u, v]) => toWorld(u, v))) : 0;

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const rep = (t, sx, sy = sx) => { for (const k of ['map', 'normalMap']) if (t[k]) t[k].repeat.set(sx, sy); return t; };
  const LIFT = NIGHT ? 0 : DUSK ? 0.06 : 0.16;
  const ash = ashlarTex(); rep(ash, 1 / ASHLAR_W, 1 / ASHLAR_H);
  const pst = rep(plainStoneTex(), 1 / 4), mar = rep(marbleTex(), 1 / 4), hb = rep(herringboneTex(), 1 / HERRING_TILE);
  const tp = (name, s) => { const t = ctx.texPair(name); return rep({ map: t.albedo, normalMap: t.normal }, s); };
  const conT = tp('light_concrete', 1 / 3), brkT = tp('red_brick', 1 / 2.2), folT = tp('foliage_oak', 1 / 1.6), copT = tp('copper_patina', 1 / 1.5);
  const stoneCol = 0xffffff, liftCol = 0x4d4a44;
  const mats = {
    ashlar: std({ map: ash.map, normalMap: ash.normalMap, normalScale: new THREE.Vector2(0.9, 0.9), color: stoneCol, roughness: 0.78, emissive: NIGHT ? 0xfff0dc : liftCol, emissiveMap: NIGHT ? ash.map : null, emissiveIntensity: NIGHT ? 0.15 : LIFT }),   // night: evenly floodlit shaft (ref11), kept dim so it doesn't outshine the campus
    stone: std({ map: pst.map, normalMap: pst.normalMap, normalScale: new THREE.Vector2(0.5, 0.5), color: 0xfbf9f4, roughness: 0.76, emissive: NIGHT ? 0xffefd8 : liftCol, emissiveMap: NIGHT ? pst.map : null, emissiveIntensity: NIGHT ? 0.11 : LIFT }),
    marble: std({ map: mar.map, normalMap: mar.normalMap, normalScale: new THREE.Vector2(0.4, 0.4), color: 0xe2efe8, roughness: 0.55, envMap: env, envMapIntensity: 0.25, emissive: NIGHT ? 0xdfe8ff : liftCol, emissiveMap: NIGHT ? mar.map : null, emissiveIntensity: NIGHT ? 0.26 : LIFT }),
    bronze: std({ color: 0x3e3a2e, metalness: 0.75, roughness: 0.42, envMap: env, envMapIntensity: 0.8 }),
    shade: std({ map: pst.map, normalMap: pst.normalMap, color: 0xd9d6ce, roughness: 0.85, emissive: liftCol, emissiveIntensity: LIFT * 0.6 }),
    postBronze: std({ color: 0x5e4330, metalness: 0.65, roughness: 0.4, envMap: env, envMapIntensity: 0.7 }),
    hands: std({ color: 0x24251f, metalness: 0.6, roughness: 0.45, envMap: env, envMapIntensity: 0.5 }),
    verdigris: std({ color: 0x5d7c69, metalness: 0.35, roughness: 0.6, envMap: env, envMapIntensity: 0.4 }),
    copper: std({ map: copT.map, normalMap: copT.normalMap, color: 0xb9d6c8, metalness: 0.3, roughness: 0.55, envMap: env, envMapIntensity: 0.4 }),
    glassDark: std({ color: 0x15191c, metalness: 0.6, roughness: 0.15, envMap: env, envMapIntensity: 0.7, emissive: 0xffd9a0, emissiveIntensity: NIGHT ? 0.35 : DUSK ? 0.15 : 0 }),
    lantern: std({ color: 0xa9b6b8, metalness: 0.2, roughness: 0.15, envMap: env, emissive: 0xfff2d8, emissiveIntensity: NIGHT ? 4.0 : DUSK ? 2.0 : 0 }),
    interior: std({ color: 0x8d8377, roughness: 0.9, emissive: 0xffc77a, emissiveIntensity: NIGHT ? 0.18 : DUSK ? 0.1 : 0 }),
    ceil: std({ color: 0x6f665c, roughness: 0.9, emissive: 0xffc77a, emissiveIntensity: NIGHT ? 1.1 : DUSK ? 0.6 : 0 }),
    floor: std({ color: 0x9c5a3c, roughness: 0.8, emissive: 0xffb070, emissiveIntensity: NIGHT ? 0.25 : 0 }),
    bell: std({ color: 0x4d5a45, metalness: 0.7, roughness: 0.45, envMap: env, envMapIntensity: 0.6 }),
    steel: std({ color: 0x2f2d2a, metalness: 0.5, roughness: 0.6 }),
    brick: std({ map: hb.map, normalMap: hb.normalMap, normalScale: new THREE.Vector2(0.6, 0.6), color: 0xd2c2c2, roughness: 0.88 }),
    stepBrick: std({ map: brkT.map, normalMap: brkT.normalMap, color: 0xd9b0a4, roughness: 0.88 }),
    concrete: std({ map: conT.map, normalMap: conT.normalMap, color: 0xf3f0ea, roughness: 0.9 }),
    hedge: std({ map: folT.map, normalMap: folT.normalMap, color: 0x9bb88a, roughness: 1 }),
    soil: std({ color: 0x3b2f24, roughness: 1 }),
    iron: std({ color: 0x23282a, metalness: 0.55, roughness: 0.5, envMap: env, envMapIntensity: 0.5 }),
    canopyGlass: std({ color: 0x8fa3a8, metalness: 0.3, roughness: 0.1, transparent: true, opacity: 0.45, envMap: env, side: THREE.DoubleSide }),
  };
  mats.ashlar.map.offset.y = 0;  // courses start at the terrace (h = 0)
  const stoneDS = mats.stone.clone(); stoneDS.side = THREE.DoubleSide; mats.stoneDS = stoneDS;

  // ---------------------------------------------------------------- helpers
  const P = (k, s, h, t, Wf = W) => { const [nu, nv] = SIDES[k], r = Wf(h) + t; return [nu * r + nv * s, h, nv * r - nu * s]; };   // shaft surface point
  const hintN = (k) => [SIDES[k][0], 0, SIDES[k][1]], hintT = (k, sg = 1) => [sg * SIDES[k][1], 0, -sg * SIDES[k][0]];
  const fbox = (key, k, Rr, s0, s1, y0, y1, t0, t1) => G.add(key, new THREE.BoxGeometry(Math.abs(s1 - s0), Math.abs(y1 - y0), Math.abs(t1 - t0)), mul(faceMat(k, Rr), M((s0 + s1) / 2, (y0 + y1) / 2, (t0 + t1) / 2)));
  const box = (key, u0, y0, v0, u1, y1, v1) => G.add(key, new THREE.BoxGeometry(Math.abs(u1 - u0), Math.abs(y1 - y0), Math.abs(v1 - v0)), M((u0 + u1) / 2, (y0 + y1) / 2, (v0 + v1) / 2));
  function loft(key, A, yA, Bq, yB) {
    for (let i = 0; i < A.length; i++) {
      const j = (i + 1) % A.length;
      const a = [A[i][0], yA, A[i][1]], b = [A[j][0], yA, A[j][1]], c = [Bq[j][0], yB, Bq[j][1]], d = [Bq[i][0], yB, Bq[i][1]];
      const mx = (a[0] + b[0] + c[0] + d[0]) / 4, mz = (a[2] + b[2] + c[2] + d[2]) / 4, l = Math.hypot(mx, mz) || 1;
      const rA = Math.hypot((a[0] + b[0]) / 2, (a[2] + b[2]) / 2), rB = Math.hypot((c[0] + d[0]) / 2, (c[2] + d[2]) / 2);
      G.quad(key, a, b, c, d, [(mx / l) * (yB - yA), -(rB - rA), (mz / l) * (yB - yA)]);
    }
  }
  const sweep = (key, Rr, prof, ring = sq) => { for (let i = 0; i < prof.length - 1; i++) loft(key, ring(Rr + prof[i][0]), prof[i][1], ring(Rr + prof[i + 1][0]), prof[i + 1][1]); };
  // a straight horizontal run of a profile on one face (s0..s1), for interrupted mouldings
  function run(key, k, Rr, prof, s0, s1) {
    for (let i = 0; i < prof.length - 1; i++) {
      const [t0, h0] = prof[i], [t1, h1] = prof[i + 1], [nu, nv] = SIDES[k];
      const pt = (s, t, h) => [nu * (Rr + t) + nv * s, h, nv * (Rr + t) - nu * s];
      G.quad(key, pt(s0, t0, h0), pt(s1, t0, h0), pt(s1, t1, h1), pt(s0, t1, h1), [nu * (h1 - h0), -(t1 - t0), nv * (h1 - h0)]);
    }
    const tmax = Math.max(...prof.map((p) => p[0])), hmin = prof[0][1], hmax = prof[prof.length - 1][1];
    for (const [s, sg] of [[s0, -1], [s1, 1]]) {
      const [nu, nv] = SIDES[k], pt = (t, h) => [nu * (Rr + t) + nv * s, h, nv * (Rr + t) - nu * s];
      G.quad(key, pt(-0.1, hmin), pt(tmax, hmin), pt(tmax, hmax), pt(-0.1, hmax), hintT(k, sg));
    }
  }

  // ================================================================ SHAFT
  const BASE_PROF = [[0.12, -0.5], [0.12, 0.55], [0.08, 0.62], [0.08, 0.72], [0.03, 0.82], [0.0, 0.92], [-REC, 0.95]];
  for (let k = 0; k < 4; k++) {
    if (k === 3) { run('stone', 3, W0, BASE_PROF, -W0 - 0.12, DOOR.s0 - 0.32); run('stone', 3, W0, BASE_PROF, DOOR.s1 + 0.32, W0 + 0.12); }
    else run('stone', k, W0, BASE_PROF, -W0 - 0.12, W0 + 0.12);
  }
  for (let k = 0; k < 4; k++) {
    const hTop = H_TAPER, h0 = H_BASE;
    // corner strips
    for (const sg of [-1, 1]) {
      const sIn = (h) => sg * (W(h) - SWf(h)), sOut = (h) => sg * W(h);
      G.quad('ashlar', P(k, sOut(h0), h0, 0), P(k, sIn(h0), h0, 0), P(k, sIn(hTop), hTop, 0), P(k, sOut(hTop), hTop, 0), hintN(k));
      // return into the recess
      G.quad('ashlar', P(k, sIn(h0), h0, 0), P(k, sIn(h0), h0, -REC), P(k, sIn(H_FIELD), H_FIELD, -REC), P(k, sIn(H_FIELD), H_FIELD, 0), hintT(k, -sg));
    }
    // band above the panel (flush with the strips) and its soffit
    const fi = (h) => W(h) - SWf(h);
    G.quad('ashlar', P(k, -fi(H_FIELD), H_FIELD, 0), P(k, fi(H_FIELD), H_FIELD, 0), P(k, fi(hTop), hTop, 0), P(k, -fi(hTop), hTop, 0), hintN(k));
    G.quad('ashlar', P(k, -fi(H_FIELD), H_FIELD, 0), P(k, fi(H_FIELD), H_FIELD, 0), P(k, fi(H_FIELD), H_FIELD, -REC), P(k, -fi(H_FIELD), H_FIELD, -REC), [0, -1, 0]);
    // recessed panel with holes (slit windows, door)
    const holes = [];
    for (const [i, hc] of SLITS.entries()) if (!((k === 3 || k === 1) && i === 0)) holes.push([-0.13, 0.13, hc - 0.72, hc + 0.72, 0.28]);
    if (k === 3) holes.push([DOOR.s0, DOOR.s1, h0, DOOR.h, 0.62]);
    const ys = [...new Set([h0, H_FIELD, ...holes.flatMap((x) => [x[2], x[3]])])].sort((a, b) => a - b);
    for (let i = 0; i < ys.length - 1; i++) {
      const ya = ys[i], yb = ys[i + 1], ym = (ya + yb) / 2;
      const cut = holes.filter((x) => x[2] < ym && x[3] > ym).sort((a, b) => a[0] - b[0]);
      let segs = [], s = null;   // s = null means "the varying left panel edge"
      for (const x of cut) { segs.push([s, x[0]]); s = x[1]; }
      segs.push([s, null]);
      for (const [a, b] of segs) {
        const sa = (h) => (a === null ? -fi(h) : a), sb = (h) => (b === null ? fi(h) : b);
        G.quad('ashlar', P(k, sa(ya), ya, -REC), P(k, sb(ya), ya, -REC), P(k, sb(yb), yb, -REC), P(k, sa(yb), yb, -REC), hintN(k));
      }
    }
    for (const [s0, s1, y0, y1, d] of holes) {
      const t0 = -REC, t1 = -REC - d;
      G.quad('stone', P(k, s0, y0, t0), P(k, s0, y0, t1), P(k, s0, y1, t1), P(k, s0, y1, t0), hintT(k, 1));
      G.quad('stone', P(k, s1, y0, t0), P(k, s1, y0, t1), P(k, s1, y1, t1), P(k, s1, y1, t0), hintT(k, -1));
      G.quad('stone', P(k, s0, y1, t0), P(k, s1, y1, t0), P(k, s1, y1, t1), P(k, s0, y1, t1), [0, -1, 0]);
      if (y0 > 1) G.quad('stone', P(k, s0, y0, t0), P(k, s1, y0, t0), P(k, s1, y0, t1), P(k, s0, y0, t1), [0, 1, 0]);
      if (d < 0.5) G.quad('glassDark', P(k, s0, y0, t1), P(k, s1, y0, t1), P(k, s1, y1, t1), P(k, s0, y1, t1), hintN(k));
    }
  }
  // core cap below the belt course (hidden) and foundation plug
  box('stone', -W0, -3, -W0, W0, -0.5, W0);

  // ---------------------------------------------------------------- entrance (north face)
  {
    const k = 3, Wd = W(1.8), Fm = faceMat(k, Wd);
    const fb = (key, s0, s1, y0, y1, t0, t1) => G.add(key, new THREE.BoxGeometry(s1 - s0, y1 - y0, t1 - t0), mul(Fm, M((s0 + s1) / 2, (y0 + y1) / 2, (t0 + t1) / 2)));
    fb('stone', DOOR.s0 - 0.32, DOOR.s0, 0, DOOR.h + 0.32, -0.12, 0.1);              // architrave jambs and head
    fb('stone', DOOR.s1, DOOR.s1 + 0.32, 0, DOOR.h + 0.32, -0.12, 0.1);
    fb('stone', DOOR.s0 - 0.32, DOOR.s1 + 0.32, DOOR.h, DOOR.h + 0.32, -0.12, 0.1);
    fb('stone', DOOR.s0 - 0.5, DOOR.s1 + 0.5, DOOR.h + 0.32, DOOR.h + 0.42, -0.1, 0.2); // cornice
    fb('stone', DOOR.s0 - 0.58, DOOR.s1 + 0.58, DOOR.h + 0.42, DOOR.h + 0.6, -0.1, 0.3);
    fb('stone', DOOR.s0 - 0.2, DOOR.s1 + 0.2, DOOR.h + 0.6, DOOR.h + 1.3, -0.1, 0.02); // tablet over the door
    fb('stone', DOOR.s0 - 0.08, DOOR.s1 + 0.08, DOOR.h + 0.68, DOOR.h + 1.22, 0.02, 0.06);
    const dw = (DOOR.s1 - DOOR.s0) / 2, tD = -REC - 0.6;
    for (let i = 0; i < 2; i++) {                                                   // bronze double door with sunk panels
      const a = DOOR.s0 + i * dw;
      fb('bronze', a + 0.02, a + dw - 0.02, 0, 2.7, tD - 0.06, tD);
      for (const [y0, y1] of [[0.25, 1.25], [1.45, 2.5]]) fb('bronze', a + 0.16, a + dw - 0.16, y0, y1, tD, tD + 0.03);
      fb('bronze', a + dw - 0.14, a + dw - 0.1, 1.1, 1.5, tD, tD + 0.08);              // pulls
    }
    fb('bronze', DOOR.s0, DOOR.s1, 2.7, 2.8, tD - 0.06, tD + 0.02);                  // transom bar + grille
    fb('glassDark', DOOR.s0, DOOR.s1, 2.8, DOOR.h, tD - 0.08, tD - 0.06);
    for (let i = 1; i < 10; i++) { const s = DOOR.s0 + (i * (DOOR.s1 - DOOR.s0)) / 10; fb('bronze', s - 0.02, s + 0.02, 2.8, DOOR.h, tD - 0.06, tD); }
    fb('stone', DOOR.s0, DOOR.s1, -0.05, 0.03, tD, 0.1);                              // threshold
  }

  // ================================================================ BELT COURSE (disc frieze) and BELFRY
  sweep('stone', B, [[0.05, 53.95], [0.1, 53.97], [0.1, 54.05], [0.06, 54.1], [0.06, 54.62], [0.11, 54.65], [0.14, 54.7], [0.27, 54.82], [0.3, 54.86], [0.3, 55.06], [0.36, 55.1], [0.36, 55.42], [0, 55.45]]);
  sweep('stone', B, [[0, 56.3], [0.07, 56.33], [0.07, 56.42], [0.12, 56.5], [0.12, 56.6], [0, 56.6]]);
  sweep('stone', B, [[0, ARC_TOP], [0.06, 62.52], [0.06, 62.76], [0.13, 62.8], [0.13, 62.88], [0.05, 62.92], [0.05, 63.62], [0.12, 63.66], [0.12, 64.0], [0.5, 64.06], [0.53, 64.12], [0.53, 64.5], [0.58, 64.6], [0.63, 64.82], [0.63, 64.95], [0.58, CORN], [-0.45, CORN]]);
  box('stone', -B + 0.3, 53.0, -B + 0.3, B - 0.3, 55.45, B - 0.3);                 // floor structure (hidden)
  box('floor', -B + 0.2, 55.3, -B + 0.2, B - 0.2, 55.45, B - 0.2);                  // observation floor (tiles)
  box('ceil', -B + 0.4, 64.55, -B + 0.4, B - 0.4, 64.7, B - 0.4);                   // belfry ceiling (glows at night)
  box('stone', -B + 0.2, 64.7, -B + 0.2, B - 0.2, CORN, B - 0.2);
  // corner piers with raised panel frames
  for (const su of [-1, 1]) for (const sv of [-1, 1]) box('stone', su * (B - PIER), 55.45, sv * (B - PIER), su * B, ARC_TOP, sv * B);
  const balMats = [], colMats = [], ornMats = [], palMats = [], dentMats = [], discMats = [], barMats = [], beadMats = [];
  for (let k = 0; k < 4; k++) {
    const F = faceMat(k, B), fb = (key, s0, s1, y0, y1, t0, t1) => G.add(key, new THREE.BoxGeometry(s1 - s0, y1 - y0, t1 - t0), mul(F, M((s0 + s1) / 2, (y0 + y1) / 2, (t0 + t1) / 2)));
    for (const sg of [-1, 1]) {
      const a = sg > 0 ? ARC_HALF : -B, b = sg > 0 ? B : -ARC_HALF, i0 = a + 0.16, i1 = b - 0.16, y0 = 56.75, y1 = 62.25, w = 0.07;
      fb('stone', i0, i1, y0, y0 + w, 0, 0.035); fb('stone', i0, i1, y1 - w, y1, 0, 0.035);
      fb('stone', i0, i0 + w, y0, y1, 0, 0.035); fb('stone', i1 - w, i1, y0, y1, 0, 0.035);
    }
    // pedestal zone: dies under the responds and columns, recessed balustrades under the openings
    for (const sg of [-1, 1]) fb('stone', sg > 0 ? 2.79 : -ARC_HALF, sg > 0 ? ARC_HALF : -2.79, 55.45, 56.3, -WALL, 0);
    for (const c of COL_C) fb('stone', c - 0.24, c + 0.24, 55.45, 56.3, -WALL, 0);
    for (const c of OPEN_C) {
      fb('stone', c - AR, c + AR, 55.45, 55.56, -WALL, -0.02);
      fb('stone', c - AR, c + AR, 55.45, 56.3, -WALL, -0.45);
      fb('stone', c - AR, c + AR, 56.2, 56.3, -0.4, -0.03);
      for (let j = -2; j <= 2; j++) balMats.push(mul(F, M(c + j * 0.27, 55.56, -0.2)));
    }
    fb('stone', -ARC_HALF, ARC_HALF, 56.3, SILL, -WALL, 0);                           // sill under the arcade
    // responds and imposts
    for (const sg of [-1, 1]) {
      const a = sg > 0 ? 2.79 : -ARC_HALF, b = sg > 0 ? ARC_HALF : -2.79;
      fb('stone', a, b, SILL, IMPOST - 0.6, -WALL, 0); fb('stone', a - (sg > 0 ? 0.05 : 0), b + (sg > 0 ? 0 : 0.05), IMPOST - 0.6, IMPOST, -WALL - 0.02, 0.05);
    }
    for (const c of COL_C) { for (const t of [-0.3, -0.82]) colMats.push(mul(F, M(c, SILL, t, 0, 1, (IMPOST - 0.15 - SILL) / 4.25, 1))); fb('stone', c - 0.31, c + 0.31, IMPOST - 0.15, IMPOST, -WALL, 0.03); }
    // arch wall (extruded shape with the three semicircular heads)
    const sh = new THREE.Shape(); sh.moveTo(-ARC_HALF, IMPOST);
    const xs = [[-ARC_HALF, -2.79], ...OPEN_C.map((c) => [c - AR, c + AR])];
    let first = true;
    for (const c of OPEN_C) {
      sh.lineTo(c - AR, IMPOST);
      for (let i = 1; i <= 16; i++) { const a = Math.PI - (i / 16) * Math.PI; sh.lineTo(c + AR * Math.cos(a), IMPOST + AR * Math.sin(a)); }
    }
    sh.lineTo(ARC_HALF, IMPOST); sh.lineTo(ARC_HALF, ARC_TOP); sh.lineTo(-ARC_HALF, ARC_TOP); sh.closePath();
    const ex = new THREE.ExtrudeGeometry(sh, { depth: WALL, bevelEnabled: false, curveSegments: 4 }); ex.translate(0, 0, -WALL);
    G.add('stone', ex, F);
    for (const c of OPEN_C) {
      G.add('stone', new THREE.TorusGeometry(AR + 0.07, 0.055, 6, 20, Math.PI), mul(F, M(c, IMPOST, 0.0)));
      fb('stone', c - 0.09, c + 0.09, IMPOST + AR - 0.02, IMPOST + AR + 0.26, 0, 0.07);          // keystone
      // bronze grille (ref01, ref13): vertical bars cut by the arch, three horizontals
      for (let j = -8; j <= 8; j++) { const s = j * 0.088, top = IMPOST + Math.sqrt(AR * AR - s * s) - 0.02; barMats.push(mul(F, M(c + s, (SILL + top) / 2, -0.62, 0, 0.028, top - SILL, 0.028))); }
      for (const y of [57.7, 59.1, 60.5]) barMats.push(mul(F, M(c, y, -0.62, 0, 2 * AR, 0.035, 0.035)));
    }
    // inner wall above the arcade (seen from inside through the openings)
    fb('interior', -B + 0.4, B - 0.4, ARC_TOP, 64.55, -WALL - 0.01, -WALL + 0.2);
    // ornament: carved frieze (rosettes and palmettes), dentils, disc frieze of the belt course
    for (let i = 0; i < 11; i++) { const s = -4.1 + i * 0.82; ornMats.push(mul(F, M(s, 63.27, 0.07))); if (i < 10) palMats.push(mul(F, M(s + 0.41, 63.05, 0.07))); }
    for (let s = -B - 0.08; s <= B + 0.081; s += 0.22) dentMats.push(mul(F, M(s, 63.83, 0.18)));
    for (let i = 0; i < 13; i++) { const s = -4.08 + i * 0.68; discMats.push(mul(F, M(s, 54.36, 0.06))); if (i < 12) palMats.push(mul(F, M(s + 0.34, 54.2, 0.06, 0, 0.7, 0.75, 0.7))); }

    // ---- parapet with pierced fleur-de-lis panels (ref01)
    for (const [a, b] of [[-3.2, -2.775], [-1.325, -0.725], [0.725, 1.325], [2.775, 3.2]]) fb('stone', a, b, 65.2, 66.2, PO - 0.35, PO);
    fb('stone', -3.2, 3.2, 66.2, 66.42, PO - 0.42, PO + 0.06);
    fb('stone', -3.2, 3.2, 65.0, 65.2, PO - 0.4, PO + 0.04);
    for (const c of [-2.05, 0, 2.05]) {
      G.add('stone', new THREE.TorusGeometry(0.42, 0.05, 6, 22), mul(F, M(c, 65.7, PO - 0.17)));
      const fl = [];
      const S = (pts) => { const s = new THREE.Shape(); s.moveTo(...pts[0]); for (const p of pts.slice(1)) s.lineTo(...p); s.closePath(); fl.push(s); };
      S([[0, 0.3], [0.08, 0.12], [0.045, -0.03], [-0.045, -0.03], [-0.08, 0.12]]);
      for (const m of [1, -1]) S([[0.05 * m, 0.0], [0.2 * m, 0.17], [0.27 * m, 0.08], [0.2 * m, -0.04], [0.06 * m, -0.05]]);
      S([[-0.1, -0.08], [0.1, -0.08], [0.1, -0.03], [-0.1, -0.03]]); S([[-0.035, -0.08], [0.035, -0.08], [0.025, -0.28], [-0.025, -0.28]]);
      const fg = new THREE.ExtrudeGeometry(fl, { depth: 0.1, bevelEnabled: false }); fg.scale(1.25, 1.25, 1); fg.translate(c, 65.7, PO - 0.22);
      G.add('stone', fg, F);
    }
  }
  // corner pedestals and pinnacles (obelisks with bronze knob and copper flame)
  const pinMats = [];
  for (const su of [-1, 1]) for (const sv of [-1, 1]) {
    box('stone', su * (B - 1.4), CORN, sv * (B - 1.4), su * (B + PO + 0.05), 66.42, sv * (B + PO + 0.05));
    box('stone', su * (B - 1.47), 66.42, sv * (B - 1.47), su * (B + PO + 0.12), 66.64, sv * (B + PO + 0.12));
    pinMats.push(M(su * (B - 0.62 + PO / 2), 66.64, sv * (B - 0.62 + PO / 2)));
  }
  {
    const ob = new THREE.CylinderGeometry(0.27 * Math.SQRT2, 0.5 * Math.SQRT2, 2.3, 4, 1).rotateY(Math.PI / 4).translate(0, 0.25 + 1.15, 0);
    const pinStone = mergeGeometries([clean(new THREE.BoxGeometry(1.15, 0.25, 1.15).translate(0, 0.125, 0)), clean(ob), clean(new THREE.BoxGeometry(0.66, 0.12, 0.66).translate(0, 2.61, 0))]);
    for (const m of pinMats) G.add('stone', pinStone, m);
    for (const m of pinMats) {
      G.add('bronze', new THREE.SphereGeometry(0.24, 12, 8).translate(0, 2.9, 0), m);
      G.add('copper', lathe([[0, 3.0], [0.2, 3.08], [0.24, 3.2], [0.15, 3.4], [0.06, 3.55], [0, 3.62]], 10), m);
    }
  }

  // ================================================================ PYRAMID, COLLAR, LANTERN
  sweep('shade', 3.25, [[0, CORN], [0, 69.15], [0.08, 69.2], [0.08, 69.33], [0.2, 69.41], [0.25, 69.53], [0.25, 69.6]], (r) => oct(r, 0.7 * r / 3.3));
  loft('stone', oct(3.5, 0.74), 69.6, oct(2.95, 0.33), PYR0);
  loft('marble', oct(2.95, 0.33), PYR0, oct(0.4, 0.05), PYR1);
  loft('marble', oct(0.4, 0.05), PYR1, oct(0.01, 0.001), PYR1 + 0.002);
  for (let i = 0; i < 8; i++) {                                         // bead moulding on the eave
    const A = oct(3.35, 0.71)[i], Bq = oct(3.35, 0.71)[(i + 1) % 8], L = Math.hypot(Bq[0] - A[0], Bq[1] - A[1]), n = Math.max(1, Math.round(L / 0.2));
    for (let j = 0; j < n; j++) { const f = (j + 0.5) / n; beadMats.push(M(A[0] + (Bq[0] - A[0]) * f, 69.27, A[1] + (Bq[1] - A[1]) * f)); }
  }
  for (let k = 0; k < 4; k++) {                                         // raised border lines on the pyramid faces (ref01)
    const [nu, nv] = SIDES[k], tg = [nv, -nu];
    for (const sg of [-1, 1]) {
      const pb = [nu * 2.96 + tg[0] * sg * 2.2, PYR0 + 0.15, nv * 2.96 + tg[1] * sg * 2.2], pt = [nu * 0.41 + tg[0] * sg * 0.25, PYR1 - 0.15, nv * 0.41 + tg[1] * sg * 0.25];
      const a = new THREE.Vector3(...pb), b = new THREE.Vector3(...pt), dir = b.clone().sub(a), len = dir.length(); dir.normalize();
      const fn = new THREE.Vector3(nu * (PYR1 - PYR0), 2.95 - 0.4, nv * (PYR1 - PYR0)).normalize(), xa = new THREE.Vector3().crossVectors(fn, dir).normalize();
      const m = new THREE.Matrix4().makeBasis(xa, fn, dir).setPosition(a.clone().add(b).multiplyScalar(0.5).add(fn.clone().multiplyScalar(0.012)));
      G.add('marble', new THREE.BoxGeometry(0.07, 0.03, len), m);
    }
  }
  // collar and bronze lantern (ref01: dark lantern with pale panes, sitting almost on the apex)
  const LZ = PYR1 + 0.3;
  box('bronze', -0.6, PYR1 - 0.1, -0.6, 0.6, LZ, 0.6);
  G.add('bronze', lathe([[0, LZ], [0.32, LZ], [0.32, LZ + 0.06], [0.54, LZ + 0.26], [0.54, LZ + 0.32], [0, LZ + 0.32]], 4), M(0, 0, 0, Math.PI / 4));
  const L1 = LZ + 0.32, L2 = L1 + 1.3;
  for (const su of [-1, 1]) for (const sv of [-1, 1]) {
    box('bronze', su * 0.37, L1, sv * 0.37, su * 0.52, L2, sv * 0.52);
    G.add('bronze', new THREE.ConeGeometry(0.04, 0.45, 6).translate(0, 0.22, 0), M(su * 0.5, L2 + 0.16, sv * 0.5, 0, 1, 1, 1, sv * 0.22, -su * 0.22));
  }
  box('lantern', -0.42, L1, -0.42, 0.42, L2, 0.42);
  for (let k = 0; k < 4; k++) { fbox('bronze', k, 0.43, -0.05, 0.05, L1, L2, -0.01, 0.03); fbox('bronze', k, 0.43, -0.4, 0.4, L1 + 0.6, L1 + 0.68, -0.01, 0.03); }
  G.add('bronze', lathe([[0, L2], [0.62, L2], [0.65, L2 + 0.1], [0.58, L2 + 0.2], [0.3, L2 + 0.43], [0.09, L2 + 0.58], [0, L2 + 0.6]], 4), M(0, 0, 0, Math.PI / 4));
  G.add('bronze', lathe([[0.06, L2 + 0.56], [0.045, L2 + 1.0], [0.03, L2 + 1.6], [0.012, FINIAL - 0.3], [0.001, FINIAL]], 6));
  G.add('bronze', new THREE.SphereGeometry(0.09, 10, 6).translate(0, L2 + 0.73, 0));

  // ================================================================ BELLS (carillon, partly visible through the openings)
  {
    const bellG = lathe([[0, 1.0], [0.18, 1.0], [0.27, 0.97], [0.31, 0.88], [0.33, 0.6], [0.38, 0.32], [0.46, 0.12], [0.5, 0.03], [0.49, 0], [0.42, 0.02], [0.3, 0.3], [0.26, 0.7], [0.2, 0.92], [0, 0.94]], 20);
    const bells = [[0, 0, 2.1, 56.4], [-1.45, -1.2, 1.4, 57.3], [1.45, 1.2, 1.4, 57.3], [1.4, -1.35, 1.1, 57.7], [-1.4, 1.35, 1.1, 57.7], [0, 1.9, 0.9, 58.6], [0, -1.9, 0.9, 58.6], [1.9, 0, 0.8, 58.9], [-1.9, 0, 0.8, 58.9], [0.9, 0.9, 0.6, 60.6], [-0.9, -0.9, 0.6, 60.6], [0.9, -0.9, 0.55, 60.8], [-0.9, 0.9, 0.55, 60.8], [0, 0, 0.7, 61.4]];
    for (const [u, v, d, y] of bells) G.add('bell', bellG, M(u, y, v, R() * 6, d, d * 0.95, d));
    for (const su of [-1, 1]) for (const sv of [-1, 1]) box('steel', su * 2.5 - 0.09, 55.45, sv * 2.5 - 0.09, su * 2.5 + 0.09, 64.55, sv * 2.5 + 0.09);
    for (const y of [58.75, 60.4, 62.3]) for (const sv of [-1, 1]) { box('steel', -2.6, y, sv * 2.5 - 0.08, 2.6, y + 0.18, sv * 2.5 + 0.08); box('steel', sv * 2.5 - 0.08, y, -2.6, sv * 2.5 + 0.08, y + 0.18, 2.6); }
  }

  // ================================================================ CLOCKS (bronze numerals on the stone, bronze hands; ref01)
  const clockFaces = [], glowFaces = [];
  const liveHands = [];   // the hands show the real time in Berkeley and move with it
  const handShape = (pts) => { const s = new THREE.Shape(); s.moveTo(...pts[0]); for (const p of pts.slice(1)) s.lineTo(...p); s.closePath(); return s; };
  const minuteG = mergeGeometries([
    clean(new THREE.ExtrudeGeometry(handShape([[-0.07, -0.2], [0.07, -0.2], [0.035, 1.95], [0.11, 2.08], [0, 2.36], [-0.11, 2.08], [-0.035, 1.95]]), { depth: 0.05, bevelEnabled: false })),
    clean(new THREE.CylinderGeometry(0.16, 0.16, 0.05, 16).rotateX(Math.PI / 2).translate(0, -0.45, 0.025)),
    clean(new THREE.ExtrudeGeometry(handShape([[-0.04, -0.2], [0.04, -0.2], [0.04, -0.35], [-0.04, -0.35]]), { depth: 0.05, bevelEnabled: false }))]);
  const hourG = mergeGeometries([
    clean(new THREE.ExtrudeGeometry(handShape([[-0.08, -0.25], [0.08, -0.25], [0.05, 1.2], [0.17, 1.32], [0.12, 1.5], [0, 1.66], [-0.12, 1.5], [-0.17, 1.32], [-0.05, 1.2]]), { depth: 0.05, bevelEnabled: false })),
    clean(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 16).rotateX(Math.PI / 2).translate(0, -0.42, 0.025))]);
  const hub = new THREE.CylinderGeometry(0.2, 0.22, 0.14, 18).rotateX(Math.PI / 2);
  const alpha = Math.atan((W0 - WT) / H_TAPER);
  for (let k = 0; k < 4; k++) {
    const Fc = mul(faceMat(k, W(CLOCK_H) - REC), new THREE.Matrix4().makeRotationX(-alpha).setPosition(0, CLOCK_H, 0));
    clockFaces.push(clean(new THREE.PlaneGeometry(CLOCK_SIZE, CLOCK_SIZE).translate(0, 0, 0.012)).applyMatrix4(Fc));
    glowFaces.push(clean(new THREE.CircleGeometry(2.75, 40).translate(0, 0, 0.006)).applyMatrix4(Fc));
    for (const [geo, kind, dz] of [[hourG, 'h', 0.04], [minuteG, 'm', 0.1]]) {
      const hand = new THREE.Mesh(geo, mats.hands);
      hand.name = 'camp_clock_hand_' + kind; hand.matrixAutoUpdate = false; hand.castShadow = false; hand.userData.noShadow = true;
      hand.userData.clock = { Fc, kind, dz }; tower.add(hand); liveHands.push(hand);
    }
    G.add('hands', hub, mul(Fc, new THREE.Matrix4().makeTranslation(0, 0, 0.12)));
  }

  {
    const R = new THREE.Matrix4();
    const setHands = () => {
      const [h, m, sec] = berkeleyTime(), aM = ((m + sec / 60) / 60) * Math.PI * 2, aH = (((h % 12) + m / 60) / 12) * Math.PI * 2;
      for (const hand of liveHands) {
        const { Fc, kind, dz } = hand.userData.clock;
        hand.matrix.multiplyMatrices(Fc, R.makeRotationZ(-(kind === 'h' ? aH : aM)).setPosition(0, 0, dz));
        hand.matrixWorldNeedsUpdate = true;
      }
    };
    setHands(); setInterval(setHands, 5000);
  }

  // ================================================================ TERRACE, WALLS, STAIRS, PLANTERS (immediate surroundings)
  {
    const s = new THREE.Shape(TERR.map(([u, v]) => new THREE.Vector2(u, -v)));
    const g = new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2);
    G.add('brick', g);
    for (let i = 0; i < TERR.length; i++) {                               // terrace edges = retaining wall faces
      const [u0, v0] = TERR[i], [u1, v1] = TERR[(i + 1) % TERR.length], mu = (u0 + u1) / 2, mv = (v0 + v1) / 2;
      const nn = [v1 - v0, 0, -(u1 - u0)];                                 // outward for a CCW (u, -v) polygon -> check against the centroid
      const out = nn[0] * mu + nn[2] * mv > 0 ? nn : [-nn[0], 0, -nn[2]];
      G.quad('stone', [u0, 0, v0], [u1, 0, v1], [u1, -6, v1], [u0, -6, v0], out);
    }
    // light concrete bands in the brick paving (ref10): rings round the tower and the axes
    const band = (u0, v0, u1, v1) => box('concrete', u0, 0, v0, u1, 0.036, v1);
    for (const [r, w] of [[7.0, 0.3], [10.6, 0.4]]) { band(-r - w, -r - w, r + w, -r); band(-r - w, r, r + w, r + w); band(-r - w, -r, -r, r); band(r, -r, r + w, r); }
    band(-17.8, -0.12, -10.9, 0.18); band(10.9, -0.15, 17.6, 0.15);
    band(-12.1, 12.25, 12.4, 12.6); band(-16.0, -3.6, -15.6, 4.1);
    // John Galen Howard plaque (OSM 1562322752; ref10)
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.4).rotateX(-Math.PI / 2).rotateY(Math.PI), std({ map: plaqueTex(), roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 }));
    pl.position.set(0, 0.016, -14.95); pl.receiveShadow = true; pl.userData.noShadow = true; tower.add(pl);
    box('stone', -1.46, 0, -15.68, 1.46, 0.014, -14.22);
  }
  // balustraded terrace walls (OSM barrier=wall ways 235955411-418; ref01, ref06)
  const wallRuns = [
    [[-17.55, -3.6], [-17.55, -17.15], [-13.0, -17.15]], [[11.6, -17.15], [17.35, -17.15], [17.35, -4.6]],
    [[17.35, 4.1], [17.35, 16.55], [12.4, 16.55]], [[-17.55, 4.1], [-17.55, 17.45], [-12.1, 17.45]],
    [[-11.8, -3.6], [-16.0, -3.6]], [[-11.8, 4.1], [-16.0, 4.1]]];
  const balT = [], lampAt = [];
  for (const runPts of wallRuns) for (let i = 0; i < runPts.length - 1; i++) {
    const [u0, v0] = runPts[i], [u1, v1] = runPts[i + 1], L = Math.hypot(u1 - u0, v1 - v0), ang = Math.atan2(-(v1 - v0), u1 - u0);
    const at = (f, y, sx, sy, sz) => M(u0 + (u1 - u0) * f, y, v0 + (v1 - v0) * f, ang, sx, sy, sz);
    const ext = 0.28 / L;
    G.add('stone', new THREE.BoxGeometry(1, 1, 1), at(0.5, 0.15, L + 0.56, 0.3, 0.5));
    G.add('stone', new THREE.BoxGeometry(1, 1, 1), at(0.5, 0.965, L + 0.56, 0.17, 0.6));
    G.add('stone', new THREE.BoxGeometry(1, 1, 1), at(0.5, 0.86, L + 0.5, 0.05, 0.46));
    const np = Math.max(1, Math.round(L / 3.4));
    for (let p = 0; p <= np; p++) { const f = p / np; G.add('stone', new THREE.BoxGeometry(1, 1, 1), at(f, 0.54, 0.56, 1.08, 0.56)); }
    for (let p = 0; p < np; p++) {
      const a = (p + 0.12) / np, b = (p + 0.88) / np, nb = Math.max(2, Math.round(((b - a) * L) / 0.27));
      for (let j = 0; j <= nb; j++) balT.push(at(a + ((b - a) * j) / nb, 0.3, 1, 1, 1));
    }
    void ext;
  }
  // west stair: 22 brick steps down to Campanile Way (OSM 224038047, ref01/ref06/ref14)
  {
    const n = 22, uTop = -16.0, uBot = -23.2, drop = Math.max(1.2, -gAt(uBot - 0.3, 0.25)), rise = drop / n, tr = (uTop - uBot) / n;
    for (let i = 0; i < n; i++) box('stepBrick', uTop - (i + 1) * tr, -drop - 0.8, -3.375, uTop - i * tr, -(i + 1) * rise, 3.875);
    box('concrete', uBot - 1.2, -drop - 0.6, -3.6, uBot, -drop + 0.02, 4.1);                         // landing apron at the foot
    const hS = (u) => -Math.min(drop, Math.max(0, (uTop - u) / tr) * rise);
    for (const vc of [-3.6, 4.1]) {                                                                  // sloped cheek walls
      const a = -16.0, b = -21.4, p = (u, y, dv) => [u, y, vc + dv];
      for (const [d0, d1] of [[-0.225, 0.225]]) {
        G.quad('stone', p(a, hS(a) + 1.05, d0), p(b, hS(b) + 0.95, d0), p(b, -drop - 1, d0), p(a, -drop - 1, d0), [0, 0, -1]);
        G.quad('stone', p(a, hS(a) + 1.05, d1), p(b, hS(b) + 0.95, d1), p(b, -drop - 1, d1), p(a, -drop - 1, d1), [0, 0, 1]);
        G.quad('stone', p(a, hS(a) + 1.05, d0), p(b, hS(b) + 0.95, d0), p(b, hS(b) + 0.95, d1), p(a, hS(a) + 1.05, d1), [0, 1, 0]);
        G.quad('stone', p(b, hS(b) + 0.95, d0), p(b, hS(b) + 0.95, d1), p(b, -drop - 1, d1), p(b, -drop - 1, d0), [-1, 0, 0]);
      }
      // handrail (ref01): bronze pipe on posts, down past the cheek walls
      const vr = vc + (vc < 0 ? 0.45 : -0.45), r0 = new THREE.Vector3(-15.8, 0.95, vr), r1 = new THREE.Vector3(uBot + 0.2, -drop + 0.9, vr);
      const d = r1.clone().sub(r0), len = d.length();
      G.add('bronze', new THREE.CylinderGeometry(0.03, 0.03, len, 8).rotateZ(Math.PI / 2), M((r0.x + r1.x) / 2, (r0.y + r1.y) / 2, vr, 0, 1, 1, 1, 0, Math.atan2(d.y, d.x) - Math.PI));
      for (let f = 0; f <= 1.001; f += 0.25) { const pu = r0.x + d.x * f, py = r0.y + d.y * f; G.add('bronze', new THREE.CylinderGeometry(0.022, 0.022, 0.92, 6), M(pu, py - 0.46, vr)); }
    }
  }
  // south: two long stepped walks down to the lawn (OSM 1318022259, 1364196419), seat walls on the edge
  for (const uc of [-3.0, 4.1]) {
    const n = 11, v0 = 12.6, v1 = 20.6, drop = Math.max(0.6, -gAt(uc, v1 + 0.3)), rise = drop / n, tr = (v1 - v0) / n;
    for (let i = 0; i < n; i++) box('concrete', uc - 1.3, -drop - 0.6, v0 + i * tr, uc + 1.3, -(i + 1) * rise, v0 + (i + 1) * tr);
    for (const sg of [-1, 1]) {
      const uu = uc + sg * 1.45, p = (v, y, du) => [uu + du, y, v];
      for (const [du, hn] of [[-0.15, -1], [0.15, 1]]) G.quad('stone', p(v0, 0.35, du), p(v1, -drop + 0.3, du), p(v1, -drop - 1, du), p(v0, -1, du), [hn, 0, 0]);
      G.quad('stone', p(v0, 0.35, -0.15), p(v1, -drop + 0.3, -0.15), p(v1, -drop + 0.3, 0.15), p(v0, 0.35, 0.15), [0, 1, 0]);
      G.quad('stone', p(v1, -drop + 0.3, -0.15), p(v1, -drop + 0.3, 0.15), p(v1, -drop - 1, 0.15), p(v1, -drop - 1, -0.15), [0, 0, 1]);
    }
  }
  for (const [a, b] of [[-12.1, -4.45], [5.55, 12.4]]) { box('stone', a, 0, 12.15, b, 0.45, 12.6); box('stone', a - 0.03, 0.45, 12.1, b + 0.03, 0.52, 12.65); }
  // planters with clipped hedges along the base (ref01 west hedge, ref10 north planters, ref04 Lincoln wall)
  const planters = [[-6.7, -6.7, -5.27, 6.7], [5.27, -6.7, 6.7, 6.7], [-5.27, 5.27, 5.27, 6.7], [-5.27, -6.7, -3.25, -5.27], [2.85, -6.7, 5.27, -5.27]];
  for (const [u0, v0, u1, v1] of planters) {
    const cw = 0.22, hW = 0.45;
    const edges = [[u0, v0, u1, v0 + cw], [u0, v1 - cw, u1, v1], [u0, v0, u0 + cw, v1], [u1 - cw, v0, u1, v1]];
    for (const [a, b, c, d] of edges) {
      const isLincolnWall = v0 === 5.27 && b > 6 && a < 0 && c > 0;
      if (isLincolnWall) { box('stone', -3.2, 0, 6.45, 3.2, 1.08, 6.7 + 0.04); box('stone', -3.28, 1.08, 6.4, 3.28, 1.16, 6.78); continue; }
      if (Math.max(Math.abs(a), Math.abs(c)) < 5.3 && Math.max(Math.abs(b), Math.abs(d)) < 5.3) continue;  // against the tower
      box('concrete', a, 0, b, c, hW, d);
    }
    box('soil', u0 + cw, 0, v0 + cw, u1 - cw, 0.36, v1 - cw);
  }
  const hedgeBoxes = [[-6.48, -6.48, -5.32, 6.48, 1.0], [5.32, -6.48, 6.48, 6.48, 1.0], [-5.27, 5.32, -3.5, 6.42, 1.05], [3.5, 5.32, 5.27, 6.42, 1.05], [-5.27, -6.48, -3.47, -5.32, 0.95], [3.07, -6.48, 5.27, -5.32, 0.95]];
  for (const [a, b, c, d, h] of hedgeBoxes) {
    G.add('hedge', new THREE.BoxGeometry(c - a, h - 0.3, d - b, 1, 1, 1), M((a + c) / 2, 0.3 + (h - 0.3) / 2, (b + d) / 2));
    G.add('hedge', new THREE.CylinderGeometry(1, 1, 1, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2), M((a + c) / 2, h, (b + d) / 2, Math.abs(c - a) > Math.abs(d - b) ? Math.PI / 2 : 0, Math.min(c - a, d - b) / 2, 0.14, Math.max(c - a, d - b)));
  }
  // Lincoln bust (Gutzon Borglum, OSM node 12537597385) on its rough pedestal, south face
  box('stone', -0.3, 0, 5.38, 0.3, 3.05, 5.9);
  G.add('verdigris', new THREE.SphereGeometry(1, 14, 10), M(0, 3.12, 5.68, 0, 0.42, 0.2, 0.26));
  G.add('verdigris', new THREE.CylinderGeometry(0.11, 0.13, 0.25, 10), M(0, 3.3, 5.66));
  G.add('verdigris', new THREE.SphereGeometry(1, 14, 10), M(0, 3.58, 5.68, 0, 0.17, 0.24, 0.2));
  // entrance canopy (OSM building=roof 1562322753; bronze posts in ref10)
  for (const u of [-2.75, 2.25]) for (const v of [-5.65, -9.95]) G.add('postBronze', new THREE.CylinderGeometry(0.11, 0.12, 4.1, 14).translate(0, 2.05, 0), M(u, 0, v));
  for (const u of [-2.75, 2.25]) for (const v of [-5.65, -9.95]) G.add('postBronze', lathe([[0.2, 0], [0.2, 0.05], [0.15, 0.12], [0.13, 0.3], [0, 0.3]], 14), M(u, 0, v));
  box('bronze', -2.95, 4.1, -10.15, 2.45, 4.32, -9.85); box('bronze', -2.95, 4.1, -5.55, 2.45, 4.32, -5.2);
  box('bronze', -2.95, 4.1, -10.15, -2.65, 4.32, -5.2); box('bronze', 2.15, 4.1, -10.15, 2.45, 4.32, -5.2);
  for (const u of [-1.3, 0.0, 1.0]) box('bronze', u - 0.05, 4.14, -9.85, u + 0.05, 4.3, -5.55);
  box('canopyGlass', -2.65, 4.24, -9.85, 2.15, 4.27, -5.55);
  // benches: granite benches by the entrance (ref10) and the 1955 "Beneficiary to Benefactor" bench (OSM 14095444769)
  const benchMats = [M(-4.75, 0, -7.6), M(4.35, 0, -7.6), M(-8.6, 0, -9.3, Math.PI / 2), M(8.4, 0, -9.3, Math.PI / 2)];
  box('stone', -0.45, 0.4, 11.65, 2.05, 0.53, 12.25); box('stone', -0.3, 0, 11.75, 0.05, 0.4, 12.15); box('stone', 1.55, 0, 11.75, 1.9, 0.4, 12.15);
  box('stone', -0.45, 0.53, 12.2, 2.05, 1.08, 12.36);
  // trash can by the plaque (OSM 9555501367)
  G.add('iron', new THREE.CylinderGeometry(0.3, 0.28, 0.95, 14).translate(0, 0.475, 0), M(3.2, 0, -15.4));
  // twin-lantern lamp posts (ref06), at the corners of the entrance plaza and of the south walk
  for (const [u, v] of [[-7.6, -12.6], [7.1, -12.6], [-9.6, 10.3], [9.8, 10.3], [-16.6, -4.9]]) lampAt.push([u, v]);

  // ================================================================ ASSEMBLE
  let tris = G.build({ ...mats }, tower, 'camp_');
  const inst = (geo, mat, list, name, shadow = true) => { if (!list.length) return null; const im = instanced(geo, mat, list, name); im.castShadow = shadow; tower.add(im); tris += ((geo.index ? geo.index.count : geo.attributes.position.count) / 3) * list.length; return im; };
  const colGeo = lathe([[0.27, 0], [0.27, 0.08], [0.23, 0.12], [0.25, 0.18], [0.2, 0.24], [0.2, 0.27], [0.19, 2.2], [0.18, 3.8], [0.21, 3.82], [0.21, 3.86], [0.18, 3.88], [0.2, 4.0], [0.25, 4.12], [0.3, 4.2], [0.3, 4.25], [0, 4.25]], 16);
  inst(colGeo, mats.stone, colMats, 'camp_columns');
  inst(baluster(0.64), mats.stone, balMats, 'camp_belfry_balusters');
  inst(baluster(0.58), mats.stone, balT, 'camp_terrace_balusters');
  inst(new THREE.SphereGeometry(0.17, 10, 7).scale(1, 1, 0.45), mats.stone, ornMats, 'camp_rosettes');
  inst(new THREE.ConeGeometry(0.09, 0.34, 6).scale(1, 1, 0.5).translate(0, 0.17, 0), mats.stone, palMats, 'camp_palmettes');
  inst(new THREE.BoxGeometry(0.11, 0.26, 0.12), mats.stone, dentMats, 'camp_dentils');
  inst(lathe([[0, 0], [0.24, 0], [0.24, 0.03], [0.2, 0.05], [0.12, 0.07], [0.05, 0.075], [0, 0.08]], 16).rotateX(Math.PI / 2), mats.stone, discMats, 'camp_discs');
  inst(new THREE.BoxGeometry(1, 1, 1), std({ color: 0x8a867a, metalness: 0.5, roughness: 0.5, envMap: env, envMapIntensity: 0.8 }), barMats, 'camp_grilles');
  inst(new THREE.SphereGeometry(0.065, 8, 5), mats.stone, beadMats, 'camp_beads');
  inst(bench(), mats.stone, benchMats, 'camp_benches');
  // lamps
  const lp = lampPost(4.0), armG = new THREE.BoxGeometry(1.0, 0.08, 0.08).translate(0, 3.55, 0);
  const lampGlass = std({ color: 0xf2e6c0, emissive: 0xffd9a0, emissiveIntensity: NIGHT ? 3.0 : DUSK ? 1.5 : 0.1, roughness: 0.3 });
  const postM = [], glassM = [];
  for (const [u, v] of lampAt) { postM.push(M(u, 0, v)); for (const o of [-0.45, 0.45]) glassM.push(M(u + o, -0.35, v, 0, 0.85, 0.85, 0.85)); }
  inst(lp.post, mats.iron, postM, 'camp_lamp_posts'); inst(armG, mats.iron, postM, 'camp_lamp_arms');
  inst(lp.glass, lampGlass, glassM, 'camp_lamp_glass', false);
  // clock numerals and the night glow behind them
  const clockMesh = new THREE.Mesh(mergeGeometries(clockFaces), std({ map: clockTex({ night: false }), transparent: false, alphaTest: 0.45, metalness: 0.4, roughness: 0.5, envMap: env, envMapIntensity: 0.4, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  clockMesh.name = 'camp_clock_numerals'; clockMesh.castShadow = false; clockMesh.userData.noShadow = true; tower.add(clockMesh); tris += 8;
  if (NIGHT) {
    const gm = new THREE.MeshBasicMaterial({ map: glowTex(), color: new THREE.Color(1.0, 0.93, 0.78).multiplyScalar(0.3), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    const glow = new THREE.Mesh(mergeGeometries(glowFaces), gm); glow.name = 'camp_clock_glow'; glow.castShadow = false; glow.userData.noShadow = true; tower.add(glow); tris += glowFaces.length * 40;
  }

  // ---------------------------------------------------------------- night lighting
  if (DARK) {
    const k = NIGHT ? 1 : 0.45;
    const spot = (col, I, pos, tgt, ang, pen) => { const s = new THREE.SpotLight(col, I * k, 0, ang, pen, 2); s.position.set(...pos); s.target.position.set(...tgt); tower.add(s, s.target); };
    void spot;   // floodlighting is done with emissive stone (spot cones streaked the shaft)
    const bl = new THREE.PointLight(0xffc477, 70 * k, 16, 2); bl.position.set(0, 59.8, 0); tower.add(bl);    // lit belfry
    const tl = new THREE.PointLight(0xfff0d8, 12 * k, 8, 2); tl.position.set(0, PYR1 + 1.3, 0); tower.add(tl);    // lantern
    for (const [u, v] of lampAt.slice(0, 2)) { const pl = new THREE.PointLight(0xffc98a, 18 * k, 14, 1.8); pl.position.set(u, 3.9, v); tower.add(pl); }
  }

  root.userData.triangles = Math.round(tris);
  window.__campTris = Math.round(tris);
  console.log('[campanile opus] PL', PL, 'triangles ~', Math.round(tris), 'trees removed (tris)', treesRemoved);
  window.__campInfo = { PL, tris: Math.round(tris), treesRemoved };
  // surfaces exactly in the plane of another one: the front one is drawn over the back one (see trees/zbias.js, opus/NOTES.md)
  zbias(root, { camp_canopyGlass: 2, camp_stepBrick: 1, camp_stone: 1, camp_brick: 2, camp_concrete: 3, camp_numerals: 2, camp_clock_numerals: 2 });
  return root;
}
