// Gardner (Main) Stacks, UC Berkeley (Esherick Homsey Dodge and Davis, 1994): the part that stands above ground between
// Doe Library's north wing, the Bancroft Library and Memorial Glade - a one-storey precast block whose roof is a garden
// terrace (paved plaza with the round glass skylight, lawn, hedges, a hipped glass skylight, vents, lamps and benches),
// edged by balustrades and reached by a switch-back stair from Doe's terrace walk (west), a stair from the glade path and
// University Drive (north-east corner) and a ramp along Bancroft's north wall. Also the ground around it that belongs to
// it: the walk from Doe's terrace to the west stair with its planter, the shrub bank, the grass bank down to the road.
// Frame: the Doe frame (campus grid, 16.28 deg): u east along Doe's north facade, v south, y = absolute height.
// Sources (OSM ways, aerial, photos) and rounds: opus/NOTES.md.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { M, clean, Batcher, lampPost, bench, instanced, lathe } from '../doe/lib.js';
import { rng, envGradient, envNight } from '../doe/tex.js?v=2';
import { pavingTex, PAVE_M, panelTex, PANEL_M, gratingTex, frostedTex } from './tex.js?v=2';
import { zbias } from '../trees/zbias.js';

// ------------------------------------------------------------------ frame
const P0 = [-191.6, -42.3], TH = Math.atan2(0.2803, 0.9596), CS = Math.cos(TH), SN = Math.sin(TH);
const toW = (u, v) => [P0[0] + CS * u + SN * v, P0[1] - SN * u + CS * v];

// ------------------------------------------------------------------ levels and plan (m)
const DECK = 45.3;           // roof garden = Bancroft "level 2" (east entrance, end of the ramp); ref02 horizon gives 45.2 +- 0.4
const PL = 40.75;            // Doe's north terrace / the walk to the west stair (Doe model)
const LAND = PL + 9 * 0.1625; // landing of the west switch-back stair (9 risers below it, 19 above it)
// roof deck outline (OSM rel. 21101300 "Main Stacks" outer ways, the west stair cut out of its NW corner)
const DECKP = [[69.45, 6.9], [71.1, 6.9], [71.1, 4.1], [81.6, 4.1], [81.6, 2.9], [85.6, 2.9], [85.6, -6.3], [82.9, -6.3], [82.9, -19.6], [107.4, -19.6],
  [107.4, -21.8], [112.1, -21.8], [112.1, -19.8], [114.8, -19.8], [114.8, 17.6], [69.45, 17.6]];
// small court at deck level between Doe's wing, the Bancroft link and the ramp's top (lamps, link exit door)
const COURT = [[69.45, 17.6], [76.0, 17.6], [76.0, 22.6], [66.1, 22.6], [66.1, 20.6], [69.45, 20.6]];
// lawn on the roof (OSM way 1011972763)
const LAWN = [[111.3, -16.2], [97.9, -16.2], [98.0, -6.6], [91.1, -6.6], [91.2, 4.2], [97.7, 4.2], [97.7, 10.8], [111.4, 10.8]];
// the walk at Doe's terrace level from the plaza to the foot of the west stair (OSM 109190448 / 1011972748)
const WALK = [[69.2, -6.3], [82.9, -6.3], [82.9, -2.4], [81.0, -2.4], [81.0, 4.1], [71.1, 4.1], [71.1, 6.9], [69.2, 6.9]];
const DRUM = { u: 90.6, v: -12.8, r: 4.05 };                                   // round skylight (OSM 1011972762)
const PAV = { u0: 86.9, u1: 94.4, v0: 6.7, v1: 13.7 };                         // hipped glass skylight (OSM building=roof 263159512)
const VENTS = [[77.8, 84.6, 14.2, 17.25], [102.8, 108.8, 14.0, 17.1]];        // ventilation shafts (OSM 1110681858/9, 1110681860)

const worldPoly = (P) => P.map(([u, v]) => toW(u, v));
// carving: the old map's raised lawn box, its glass boxes, old props and the old paths and stairs under the new pieces
const FOOT = [[69.2, -23.2], [115.6, -23.2], [115.6, -15.9], [119.4, -15.9], [119.4, 17.6], [76.0, 17.6], [76.0, 19.95], [69.2, 19.95]];
export const footprint = worldPoly(FOOT);
export const carveLayers = ['zone', 'props'];
export const carveAboveY = 40.0;
export const carveRegions = [
  { poly: worldPoly(DECKP), aboveY: 40.0, layers: ['site'] },
  { poly: worldPoly(WALK), aboveY: 39.8, layers: ['site'] },
  { poly: worldPoly([[114.8, -23.6], [119.6, -23.6], [119.6, 17.6], [114.8, 17.6]]), aboveY: 42.4, layers: ['site', 'zone', 'props'] },
  { poly: worldPoly([[76.0, 17.6], [119.3, 17.6], [119.3, 19.95], [76.0, 19.95]]), aboveY: 41.0, layers: ['site'] },
  { poly: worldPoly(COURT), aboveY: 40.0, layers: ['site', 'zone', 'props'] },
];
// old trees standing on the new roof, stairs or bank
const TREE_CLEAR = [[82.5, -20.5], [115.2, -20.5], [115.2, -16], [119.2, -16], [119.2, 17.6], [82.5, 17.6]];

export function clearTrees(treesRoot) {
  const poly = worldPoly(TREE_CLEAR), xs = poly.map((p) => p[0]), zs = poly.map((p) => p[1]);
  const inPoly = (x, z) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, zi] = poly[i], [xj, zj] = poly[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };
  const bb = [Math.min(...xs) - 12, Math.max(...xs) + 12, Math.min(...zs) - 12, Math.max(...zs) + 12];
  let removed = 0;
  treesRoot.updateMatrixWorld(true);
  treesRoot.traverse((m) => {
    if (!m.isMesh || !m.geometry.index) return;
    const pos = m.geometry.attributes.position, idx = m.geometry.index.array, mw = m.matrixWorld, v = new THREE.Vector3();
    const W = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(mw); W[3 * i] = v.x; W[3 * i + 1] = v.y; W[3 * i + 2] = v.z; }
    const parent = new Int32Array(pos.count); for (let i = 0; i < parent.length; i++) parent[i] = i;
    const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
    const near = [];
    for (let t = 0; t < idx.length; t += 3) {
      const x = W[3 * idx[t]], z = W[3 * idx[t] + 2]; if (x < bb[0] || x > bb[1] || z < bb[2] || z > bb[3]) continue;
      near.push(t); const a = find(idx[t]); parent[find(idx[t + 1])] = a; parent[find(idx[t + 2])] = a;
    }
    if (!near.length) return;
    const acc = new Map();                                         // component -> [sx, sz, n, minY]
    for (const t of near) for (let k = 0; k < 3; k++) { const i = idx[t + k], r = find(i); const a = acc.get(r) || [0, 0, 0, 1e9]; a[0] += W[3 * i]; a[1] += W[3 * i + 2]; a[2]++; a[3] = Math.min(a[3], W[3 * i + 1]); acc.set(r, a); }
    const kill = new Set(); for (const [r, a] of acc) if (inPoly(a[0] / a[2], a[1] / a[2])) kill.add(r);
    if (!kill.size) return;
    const keep = []; for (let t = 0; t < idx.length; t += 3) { if (kill.has(find(idx[t]))) { removed++; continue; } keep.push(idx[t], idx[t + 1], idx[t + 2]); }
    m.geometry.setIndex(keep);
  });
  return removed;
}

const inPolyUV = (P, u, v) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [ui, vi] = P[i], [uj, vj] = P[j]; if ((vi > v) !== (vj > v) && u < ((uj - ui) * (v - vi)) / (vj - vi) + ui) c = !c; } return c; };

export async function build(THREE_, ctx) {
  const T = ctx.time || 'day', NIGHT = T === 'night', DUSK = T === 'dusk';
  const t0 = performance.now();
  const root = new THREE.Group(); root.name = 'stacks_opus';
  root.position.set(P0[0], 0, P0[1]); root.rotation.y = TH;
  const R = rng(1994), B = new Batcher();
  const gnd = (u, v) => ctx.sampleGround(...toW(u, v));

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const tp = (name, color, o = {}) => { const t = ctx.texPair(name); return std({ map: t.albedo, normalMap: t.normal, normalScale: new THREE.Vector2(0.5, 0.5), color, roughness: 0.85, ...o }); };
  const LIFT = NIGHT ? 0 : DUSK ? 0.08 : 0.18;               // the north walls face away from the lab sun
  const mats = {
    panel: std({ map: panelTex(), roughness: 0.88, emissive: 0x4a463e, emissiveIntensity: LIFT }),
    trim: tp('path_light', 0xf4f1ea, { emissive: 0x4a463e, emissiveIntensity: LIFT }),
    pave: std({ map: pavingTex(), roughness: 0.9 }),
    stone: tp('light_concrete', 0xe6e1d8, { roughness: 0.9 }),
    lawn: tp('terrain_game_grass', 0xeaf5dc, { roughness: 1 }),
    hedge: std({ color: 0x2e4a26, roughness: 1 }),
    shrub: std({ color: 0x3d5a2c, roughness: 1 }),
    soil: std({ color: 0x4a3b2c, roughness: 1 }),
    glass: std({ color: NIGHT || DUSK ? 0x2e3538 : 0x5d7378, metalness: 0.6, roughness: 0.15, envMap: env, envMapIntensity: NIGHT || DUSK ? 0.3 : 0.8,
      emissive: 0xffd9a0, emissiveIntensity: NIGHT ? 0.35 : DUSK ? 0.2 : 0 }),
    frosted: std({ map: frostedTex(), roughness: 0.4, metalness: 0.1, envMap: env, envMapIntensity: 0.4, emissive: 0xfff0d0, emissiveIntensity: NIGHT ? 0.9 : DUSK ? 0.5 : 0.05 }),
    frame: std({ color: 0x8b908d, metalness: 0.7, roughness: 0.35, envMap: env }),
    rail: std({ color: 0x9c9f9c, metalness: 0.75, roughness: 0.35, envMap: env }),
    grate: std({ map: gratingTex(), roughness: 0.6, metalness: 0.5 }),
    door: std({ color: 0x5d6261, metalness: 0.5, roughness: 0.5, envMap: env }),
    iron: std({ color: 0x3f5f52, metalness: 0.45, roughness: 0.5, envMap: env, envMapIntensity: 0.4 }),
    lampGlass: std({ color: 0xf2e6c0, emissive: 0xffcf7a, emissiveIntensity: NIGHT ? 3.2 : DUSK ? 1.6 : 0.12, roughness: 0.3 }),
  };
  const UVS = { panel: 1 / PANEL_M, pave: 1 / PAVE_M, trim: 1 / 2, stone: 1 / 2, lawn: 1 / 4 };
  const add = (key, g, m = null) => B.add(key, g, m, { uvScale: UVS[key] || 1 });
  const box = (key, u0, y0, v0, u1, y1, v1) => B.box(key, Math.min(u0, u1), Math.min(y0, y1), Math.min(v0, v1), Math.max(u0, u1), Math.max(y0, y1), Math.max(v0, v1), { uvScale: UVS[key] || 1 });
  // a box along the segment a->b (plan), width w centred on the segment, from y0 to y1
  const segBox = (key, a, b, w, y0, y1, ext = 0) => {
    const du = b[0] - a[0], dv = b[1] - a[1], L = Math.hypot(du, dv) + 2 * ext;
    add(key, new THREE.BoxGeometry(L, y1 - y0, w), M((a[0] + b[0]) / 2, (y0 + y1) / 2, (a[1] + b[1]) / 2, -Math.atan2(dv, du)));
  };
  // flat polygon (plan points [u, v]) facing up at height y
  const flat = (key, P, y) => { const s = new THREE.Shape(P.map(([u, v]) => new THREE.Vector2(u, -v))); add(key, new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2).translate(0, y, 0)); };
  // solid prism of a plan polygon between y0 and y1
  const prism = (key, P, y0, y1) => { const s = new THREE.Shape(P.map(([u, v]) => new THREE.Vector2(u, -v))); add(key, new THREE.ExtrudeGeometry(s, { depth: y1 - y0, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y0, 0)); };
  const lowest = (P) => Math.min(...P.map(([u, v]) => gnd(u, v)));

  // ---------------------------------------------------------------- the structure: precast walls round the roof deck
  const inward = (P, a, b) => {                                      // unit normal of edge a->b pointing into polygon P
    const du = b[0] - a[0], dv = b[1] - a[1], L = Math.hypot(du, dv); let n = [-dv / L, du / L];
    const m = [(a[0] + b[0]) / 2 + n[0] * 0.05, (a[1] + b[1]) / 2 + n[1] * 0.05];
    if (!inPolyUV(P, m[0], m[1])) n = [-n[0], -n[1]];
    return n;
  };
  const WT = 0.35;                                                   // wall thickness
  const balRuns = [], railRuns = [], piers = [];
  // top: 'bal' balustrade, 'rail' metal railing, 'none'
  const deckEdges = [];
  for (let i = 0; i < DECKP.length; i++) deckEdges.push([DECKP[i], DECKP[(i + 1) % DECKP.length]]);
  const edgeTop = (a, b) => {
    const k = (p, q) => a[0] === p[0] && a[1] === p[1] && b[0] === q[0] && b[1] === q[1];
    if (k([85.6, -6.3], [82.9, -6.3])) return 'open';                // head of the west stair
    if (k([69.45, 17.6], [69.45, 6.9])) return 'none';               // against Doe's wing end
    if (k([114.8, 17.6], [69.45, 17.6])) return 'rail';              // above the ramp
    if (k([114.8, -19.8], [114.8, 17.6])) return 'east';             // NE stair head + hedge
    return 'bal';
  };
  for (const [a, b] of deckEdges) {
    const top = edgeTop(a, b); if (top === 'open') continue;
    const n = inward(DECKP, a, b), off = (d) => [[a[0] + n[0] * d, a[1] + n[1] * d], [b[0] + n[0] * d, b[1] + n[1] * d]];
    const yb = Math.min(gnd(a[0] - n[0] * 0.5, a[1] - n[1] * 0.5), gnd(b[0] - n[0] * 0.5, b[1] - n[1] * 0.5), gnd((a[0] + b[0]) / 2 - n[0] * 0.5, (a[1] + b[1]) / 2 - n[1] * 0.5)) - 0.6;
    const [c0, c1] = off(WT / 2);
    segBox('panel', c0, c1, WT, yb, DECK + 0.05, WT / 2);
    // thin projecting band just under the deck line and a coping on the wall head
    const [o0, o1] = off(0.02);
    segBox('trim', o0, o1, 0.12, DECK - 0.42, DECK - 0.2, 0.06);
    if (top === 'bal') { const [r0, r1] = off(0.24); balRuns.push([r0, r1]); }
    if (top === 'rail') { const [r0, r1] = off(0.15); railRuns.push([r0, r1, DECK, DECK, false]); segBox('trim', c0, c1, WT + 0.1, DECK, DECK + 0.15); }
    if (top === 'none') segBox('trim', c0, c1, WT + 0.1, DECK, DECK + 0.15);
    if (top === 'east') {                                            // NE corner: balustrade to the stair head, pier, then a curb under the hedge
      const [r0] = off(0.24); balRuns.push([[r0[0], -19.8 + 0.24], [r0[0], -18.75]]);
      const [q0, q1] = off(WT / 2);
      piers.push([q0[0], -18.75 + 0.3]);
      segBox('trim', [q0[0], -16.1], [q1[0], q1[1]], WT + 0.1, DECK, DECK + 0.2);
    }
  }
  // deck slab: paving over the whole outline (lawn, beds and hedges sit on it)
  flat('pave', DECKP, DECK);
  prism('panel', COURT, lowest(COURT) - 0.5, DECK - 0.02); flat('pave', COURT, DECK);

  // ---------------------------------------------------------------- roof garden
  flat('lawn', LAWN, DECK + 0.035);
  box('trim', 97.75, DECK, -16.35, 111.45, DECK + 0.06, -16.15);                       // concrete edge of the lawn (north)
  // hedges (OSM 263159514, 263159515): along the east edge, along the south strip, and behind the west-strip balustrade
  box('hedge', 113.6, DECK, -16.1, 114.55, DECK + 1.55, 13.6);
  box('hedge', 94.4, DECK, 12.65, 114.55, DECK + 1.45, 13.6);
  box('hedge', 78.1, DECK, 12.65, 86.9, DECK + 1.3, 13.6);
  box('hedge', 71.6, DECK, 4.55, 81.2, DECK + 0.95, 5.25);
  // planting bed beside the west stair (shrubs above the inner balustrade in the photos)
  box('trim', 85.95, DECK, -6.3, 89.1, DECK + 0.35, 4.0); box('soil', 86.15, DECK + 0.35, -6.1, 88.9, DECK + 0.36, 3.8);
  const shrubs = [];
  for (let v = -5.4; v < 3.4; v += 1.3) shrubs.push(M(86.9 + R() * 1.3, DECK + 0.35, v + R() * 0.4, R() * 3, 0.7 + R() * 0.3, 0.55 + R() * 0.25, 0.7 + R() * 0.3));

  // round skylight: 16-sided precast drum, cap band, frosted clerestory with steel frames, low glass cone with ribs
  {
    const { u, v, r } = DRUM, S = 16, rot = Math.PI / S;
    const cyl = (key, r0, r1, y0, y1, open = false) => add(key, new THREE.CylinderGeometry(r1, r0, y1 - y0, S, 1, open).rotateY(rot).translate(u, (y0 + y1) / 2, v));
    cyl('panel', r, r, DECK - 0.1, DECK + 1.7);
    cyl('trim', r + 0.12, r + 0.12, DECK + 1.7, DECK + 2.0);
    cyl('frosted', r - 0.05, r - 0.05, DECK + 2.0, DECK + 2.62, true);
    cyl('frame', r + 0.02, r + 0.02, DECK + 2.62, DECK + 2.74);
    cyl('glass', r + 0.05, 0.45, DECK + 2.74, DECK + 4.05, true);
    cyl('frame', 0.5, 0.42, DECK + 4.0, DECK + 4.2);
    const up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();
    for (let i = 0; i < S; i++) {
      const a = (i / S) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      add('frame', new THREE.BoxGeometry(0.07, 0.62, 0.07), M(u + ca * r, DECK + 2.31, v + sa * r));                  // clerestory mullion
      const p0 = new THREE.Vector3(u + ca * (r + 0.05), DECK + 2.76, v + sa * (r + 0.05)), p1 = new THREE.Vector3(u + ca * 0.45, DECK + 4.07, v + sa * 0.45);
      const d = p1.clone().sub(p0), L = d.length(); q.setFromUnitVectors(up, d.normalize());
      add('frame', new THREE.BoxGeometry(0.07, L, 0.07), new THREE.Matrix4().compose(p0.clone().add(p1).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)));
    }
    cyl('frame', r * 0.55 + 0.21, r * 0.55 + 0.2, DECK + 3.4, DECK + 3.46, true);               // ring bar half-way up the cone
    // two grilles and two small vents in the drum wall (photo of the skylight's north-east side)
    for (const a of [0.9, 4.0]) { const ca = Math.cos(a), sa = Math.sin(a); add('grate', new THREE.BoxGeometry(1.4, 1.2, 0.06), M(u + ca * (r * 0.93 + 0.03), DECK + 0.85, v + sa * (r * 0.93 + 0.03), -a + Math.PI / 2)); }
  }
  // hipped glass skylight on a low precast curb (the stacks' second rooflight, next to Bancroft)
  {
    const { u0, u1, v0, v1 } = PAV, yc = DECK + 0.85, cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
    box('panel', u0, DECK - 0.05, v0, u1, yc, v1); box('trim', u0 - 0.1, yc, v0 - 0.1, u1 + 0.1, yc + 0.14, v1 + 0.1);
    const ap = yc + 0.14, hu = (u1 - u0) / 2 - 0.1, hv = (v1 - v0) / 2 - 0.1, rl = Math.max(0, hu - hv), ry = ap + 1.3;
    const V = (a, y, b) => new THREE.Vector3(a, y, b);
    const c = [V(u0 + 0.1, ap, v0 + 0.1), V(u1 - 0.1, ap, v0 + 0.1), V(u1 - 0.1, ap, v1 - 0.1), V(u0 + 0.1, ap, v1 - 0.1)], rA = V(cu - rl, ry, cv), rB = V(cu + rl, ry, cv);
    const tri = (pts) => { const g = new THREE.BufferGeometry(), p = []; for (let i = 1; i < pts.length - 1; i++) for (const q of [pts[0], pts[i], pts[i + 1]]) p.push(q.x, q.y, q.z); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); if (g.attributes.normal.getY(0) < 0) { g.index = null; const a = g.attributes.position.array; for (let i = 0; i < a.length; i += 9) for (let k = 0; k < 3; k++) { const t = a[i + 3 + k]; a[i + 3 + k] = a[i + 6 + k]; a[i + 6 + k] = t; } g.computeVertexNormals(); } return g; };
    for (const f of [[c[0], c[1], rB, rA], [c[1], c[2], rB], [c[2], c[3], rA, rB], [c[3], c[0], rA]]) add('glass', tri(f));
    const bar = (p, q2, s = 0.07) => { const m = p.clone().add(q2).multiplyScalar(0.5), g = new THREE.BoxGeometry(s, s, p.distanceTo(q2)); g.lookAt(q2.clone().sub(p)); add('frame', g.translate(m.x, m.y + 0.02, m.z)); };
    for (const [p, q2] of [[c[0], rA], [c[1], rB], [c[2], rB], [c[3], rA], [rA, rB]]) bar(p, q2, 0.09);
    for (const f of [[c[0], c[1], rB, rA], [c[1], c[2], rB], [c[2], c[3], rA, rB], [c[3], c[0], rA]])       // horizontal glazing bars
      for (let t = 0.25; t < 0.95; t += 0.25) { const last = f[f.length - 1]; bar(f[0].clone().lerp(last, t), f[1].clone().lerp(f[2], t), 0.05); }
  }
  // ventilation shafts: low precast boxes with steel grating tops
  for (const [u0, u1, v0, v1] of VENTS) { box('panel', u0, DECK - 0.05, v0, u1, DECK + 1.0, v1); box('trim', u0 - 0.08, DECK + 1.0, v0 - 0.08, u1 + 0.08, DECK + 1.12, v1 + 0.08); box('grate', u0 + 0.25, DECK + 1.121, v0 + 0.25, u1 - 0.25, DECK + 1.13, v1 - 0.25); }

  // ---------------------------------------------------------------- west switch-back stair down to Doe's terrace walk
  const steps = (key, u0, u1, v0, v1, y0, y1) => box(key, u0, y0, v0, u1, y1, v1);
  {
    const base = Math.min(gnd(82, -3), gnd(84, 1)) - 0.4;
    // lower flight (u 81.3-82.9): 9 risers from the walk (v -2.4) up south to the landing (v 1.1)
    const r1 = (LAND - PL) / 9, t1 = 3.5 / 8;
    for (let k = 0; k < 8; k++) steps('stone', 81.3, 82.9, -2.4 + k * t1, -2.4 + (k + 1) * t1, base, PL + (k + 1) * r1);
    steps('stone', 81.3, 85.6, 1.1, 2.9, base, LAND);                                         // landing
    // upper flight (u 83.3-85.6): 19 risers from the landing (v 1.1) up north to the deck (v -6.3)
    const r2 = (DECK - LAND) / 19, t2 = 7.4 / 18;
    for (let k = 0; k < 18; k++) steps('stone', 83.3, 85.6, 1.1 - (k + 1) * t2, 1.1 - k * t2, base, LAND + (k + 1) * r2);
    // walls with sloping copings: west of the upper flight (v -6.3..-2.4), between the flights, west of the lower flight
    for (let k = 0; k < 18; k++) {
      const va = 1.1 - (k + 1) * t2, vb = 1.1 - k * t2, y = LAND + (k + 1) * r2 + 0.95;
      box('panel', 82.9, base, va, 83.3, y, vb); box('trim', 82.85, y, va, 83.35, y + 0.08, vb);
    }
    for (let k = 0; k < 8; k++) { const va = -2.4 + k * t1, y = PL + (k + 1) * r1 + 0.9; box('panel', 80.95, base, va, 81.3, y, va + t1); box('trim', 80.9, y, va, 81.35, y + 0.08, va + t1); }
    box('panel', 80.95, base, 1.1, 81.3, LAND + 0.95, 2.9); box('trim', 80.9, LAND + 0.95, 1.1, 81.35, LAND + 1.03, 2.9);
    // handrail along the inner (east) wall of the upper flight
    railRuns.push([[85.45, -6.3], [85.45, 1.1], DECK + 0.0, LAND, true]);
  }
  // the walk from Doe's terrace to the stair foot, with the stone-edged planter against the stacks' west-strip wall
  prism('stone', WALK, lowest(WALK) - 0.4, PL);
  {
    const [a0, a1, b0, b1] = [71.3, 78.8, -2.4, 3.75];
    box('trim', a0, PL, b0, a1, PL + 0.48, b0 + 0.35); box('trim', a0, PL, b0, a0 + 0.35, PL + 0.48, b1); box('trim', a1 - 0.35, PL, b0, a1, PL + 0.48, b1);
    box('soil', a0 + 0.35, PL, b0 + 0.35, a1 - 0.35, PL + 0.4, b1);
    for (let u = a0 + 0.9; u < a1 - 0.6; u += 1.4) shrubs.push(M(u + R() * 0.3, PL + 0.4, -1.3 + R() * 3.6, R() * 3, 0.8 + R() * 0.3, 0.6 + R() * 0.3, 0.8 + R() * 0.3));
    box('door', 79.6, PL + 0.85, 3.78, 80.4, PL + 1.5, 4.1);                                  // book deposit on the wall
  }
  // emergency exits (OSM entrance=emergency): double door in the notch by Doe's wing end, single door in the north bump
  box('door', 71.05, PL, 4.85, 71.12, PL + 2.25, 6.35);
  { const y = gnd(107, -20.6); box('door', 107.33, y, -21.25, 107.41, y + 2.15, -20.2); box('trim', 107.3, y + 2.15, -21.4, 107.45, y + 2.35, -20.05); }

  // ---------------------------------------------------------------- north-east stair: deck -> landing -> University Drive, landing -> glade path
  {
    const LL = DECK - 4 * 0.16, base = gnd(117, -17.5) - 0.6;
    for (let k = 0; k < 3; k++) steps('stone', 114.8 + k * 0.4, 114.8 + (k + 1) * 0.4, -18.6, -16.2, base, DECK - (k + 1) * 0.16);
    steps('stone', 116.0, 117.8, -19.2, -15.8, base, LL);                                       // landing
    const gE = gnd(120.0, -17.4), nE = Math.max(2, Math.round((LL - gE) / 0.16)), rE = (LL - gE) / nE, tE = 0.29;
    for (let k = 0; k < nE - 1; k++) steps('stone', 117.8 + k * tE, 117.8 + (k + 1) * tE, -18.6, -16.2, Math.min(base, gE - 0.4), LL - (k + 1) * rE);
    const gN = gnd(117, -23.2), nN = Math.max(2, Math.round((LL - gN) / 0.16)), rN = (LL - gN) / nN, tN = 0.34;
    for (let k = 0; k < nN - 1; k++) steps('stone', 116.2, 117.8, -19.2 - (k + 1) * tN, -19.2 - k * tN, Math.min(base, gN - 0.4), LL - (k + 1) * rN);
    // low concrete cheeks and steel handrails
    const eEnd = 117.8 + (nE - 1) * tE, nEnd = -19.2 - (nN - 1) * tN;
    for (const v of [-18.6, -16.2]) {
      railRuns.push([[114.8, v], [116.0, v], DECK, LL, true]);
      railRuns.push([[117.8, v], [eEnd, v], LL, gE, true]);
    }
    for (const u of [116.2, 117.8]) railRuns.push([[u, -19.2], [u, nEnd], LL, gN, true]);
    railRuns.push([[116.0, -15.8], [117.8, -15.8], LL, LL, true]);
  }

  // ---------------------------------------------------------------- ramp along Bancroft's north wall (OSM 319201292) and its path to the road
  {
    const yE = gnd(109.5, 18.8) + 0.06, g0 = Math.min(gnd(76, 18.8), gnd(109, 18.8)) - 0.5;
    const s = new THREE.Shape([new THREE.Vector2(76.0, g0), new THREE.Vector2(109.5, g0), new THREE.Vector2(109.5, yE), new THREE.Vector2(76.0, DECK)]);
    add('stone', new THREE.ExtrudeGeometry(s, { depth: 2.33, bevelEnabled: false }).translate(0, 0, 17.62));
    railRuns.push([[76.0, 19.8], [109.5, 19.8], DECK, yE, true]);
    // path from the ramp foot to the University Drive sidewalk, following the ground
    const pts = []; for (let u = 109.5; u <= 119.31; u += 1.6) pts.push([Math.min(u, 119.3), gnd(Math.min(u, 119.3), 18.8) + 0.06]);
    pts[0][1] = yE;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ua, ya] = pts[i], [ub, yb2] = pts[i + 1];
      const sh = new THREE.Shape([new THREE.Vector2(ua, Math.min(ya, yb2) - 0.4), new THREE.Vector2(ub, Math.min(ya, yb2) - 0.4), new THREE.Vector2(ub, yb2), new THREE.Vector2(ua, ya)]);
      add('stone', new THREE.ExtrudeGeometry(sh, { depth: 2.33, bevelEnabled: false }).translate(0, 0, 17.62));
    }
  }
  // grass bank from the hedge down to the University Drive sidewalk (only where it is above the lab ground)
  {
    const us = [], vs = [], u0 = 114.8, u1 = 119.3; for (let u = u0; u <= u1 + 1e-6; u += 0.75) us.push(u); for (let v = -15.8; v <= 17.6 + 1e-6; v += 1.4) vs.push(Math.min(v, 17.6));
    if (vs[vs.length - 1] < 17.6) vs.push(17.6);
    const H = vs.map((v) => { const gEnd = gnd(u1, v) + 0.03; return us.map((u) => { const t = (u - u0) / (u1 - u0), f = DECK - 0.03 + (gEnd - DECK + 0.03) * Math.sin(t * Math.PI / 2), g = gnd(u, v); return Math.max(f, g + 0.03); }); });
    const pos = [];
    for (let j = 0; j < vs.length - 1; j++) for (let i = 0; i < us.length - 1; i++) {
      const P = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, b]) => [us[a], H[b][a], vs[b]]);
      for (const k of [0, 2, 1, 0, 3, 2]) pos.push(...P[k]);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    if (g.attributes.normal.getY(0) < 0) { const a = g.attributes.position.array; for (let i = 0; i < a.length; i += 9) for (let k = 0; k < 3; k++) { const t = a[i + 3 + k]; a[i + 3 + k] = a[i + 6 + k]; a[i + 6 + k] = t; } g.computeVertexNormals(); }
    add('lawn', g);
  }

  // ---------------------------------------------------------------- shrubs on the ground: the bank between Doe's terrace and the stacks, the foot of the north wall
  for (let k = 0; k < 34; k++) {
    const u = 69.8 + R() * 12.4, v = -7.2 - R() * 12.6; if (Math.hypot(u - 77.1, v + 15.8) < 1.4) continue;
    shrubs.push(M(u, gnd(u, v) - 0.1, v, R() * 3, 0.9 + R() * 0.7, 0.6 + R() * 0.5, 0.9 + R() * 0.7));
  }
  for (let u = 83.6; u < 107; u += 1.7 + R() * 0.6) { const v = -20.6 - R() * 0.6; shrubs.push(M(u, gnd(u, v) - 0.1, v, R() * 3, 0.8 + R() * 0.4, 0.55 + R() * 0.3, 0.7 + R() * 0.2)); }

  // ---------------------------------------------------------------- balustrades (precast, like Doe's terrace: plinth, rail, dies, vase balusters)
  const balMats = [];
  for (const [a, b] of balRuns) {
    const du = b[0] - a[0], dv = b[1] - a[1], L = Math.hypot(du, dv); if (L < 0.5) continue;
    const ry = -Math.atan2(dv, du), y = DECK;
    segBox('trim', a, b, 0.36, y, y + 0.2, 0.05);
    segBox('trim', a, b, 0.42, y + 0.86, y + 1.02, 0.08);
    const dies = Math.max(1, Math.round(L / 3.6));
    for (let i = 0; i <= dies; i++) { const t = i / dies, p = [a[0] + du * t, a[1] + dv * t]; add('trim', new THREE.BoxGeometry(0.46, 1.06, 0.46), M(p[0], y + 0.53, p[1], ry)); }
    for (let i = 0; i < dies; i++) {
      const s0 = (L * i) / dies + 0.38, s1 = (L * (i + 1)) / dies - 0.38, nb = Math.max(1, Math.round((s1 - s0) / 0.29));
      for (let j = 0; j <= nb; j++) { const t = (s0 + ((s1 - s0) * j) / nb) / L; balMats.push(M(a[0] + du * t, y + 0.2, a[1] + dv * t, ry)); }
    }
  }
  for (const [u, v] of piers) { box('trim', u - 0.3, DECK, v - 0.3, u + 0.3, DECK + 1.25, v + 0.3); box('trim', u - 0.36, DECK + 1.25, v - 0.36, u + 0.36, DECK + 1.37, v + 0.36); }
  // steel railings and handrails: [a, b, yA, yB, handrailOnly]
  const tube = (p, q, r = 0.025) => { const d = q.clone().sub(p), L = d.length(); const g = new THREE.CylinderGeometry(r, r, L, 6, 1, true); const m = new THREE.Matrix4().compose(p.clone().add(q).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1)); add('rail', g, m); };
  for (const [a, b, yA, yB, hand] of railRuns) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 1.6)), h = hand ? 0.9 : 1.05;
    const P = (t, dy) => new THREE.Vector3(a[0] + (b[0] - a[0]) * t, yA + (yB - yA) * t + dy, a[1] + (b[1] - a[1]) * t);
    tube(P(0, h), P(1, h), 0.03); if (!hand) tube(P(0, 0.5), P(1, 0.5), 0.02);
    for (let i = 0; i <= n; i++) tube(P(i / n, 0), P(i / n, h), 0.025);
  }

  // ---------------------------------------------------------------- lamps (OSM street_lamp nodes) and benches
  const lampAt = [[89.4, -6.0, DECK], [98.4, -15.6, DECK], [110.9, -8.7, DECK], [110.9, 6.2, DECK], [95.2, 6.3, DECK], [81.5, 6.6, DECK], [85.1, 16.6, DECK], [102.1, 16.6, DECK],
    [75.0, 22.0, DECK], [66.7, 21.6, DECK], [77.1, -15.8, null], [118.4, 1.2, null], [118.6, 16.4, null]];
  const lampMats = lampAt.map(([u, v, y]) => M(u, y ?? gnd(u, v) - 0.05, v));
  const benchMats = [M(98.0, DECK, -9.5, 0), M(101.5, DECK, -18.75, 0), M(109.7, DECK, -20.9, 0)];

  // ---------------------------------------------------------------- assemble
  let tris = B.build(mats, root);
  const inst = (geo, mat, list, name, shadow = true) => { if (!list.length) return null; const im = instanced(geo, mat, list, name); im.castShadow = shadow; im.receiveShadow = true; root.add(im); tris += (geo.index ? geo.index.count : geo.attributes.position.count) / 3 * list.length; return im; };
  const bal = clean(lathe([[0, 0], [0.08, 0], [0.08, 0.06], [0.06, 0.09], [0.1, 0.22], [0.1, 0.3], [0.055, 0.44], [0.045, 0.52], [0.07, 0.56], [0.075, 0.66], [0, 0.66]], 8));
  inst(bal, mats.trim, balMats, 'stacks_balusters');
  inst(new THREE.SphereGeometry(1, 9, 6).translate(0, 0.6, 0), mats.shrub, shrubs, 'stacks_shrubs');
  const lp = lampPost(4.0);
  inst(lp.post, mats.iron, lampMats, 'stacks_lamp_posts');
  inst(lp.glass, mats.lampGlass, lampMats, 'stacks_lamp_glass', false);
  inst(bench(), mats.stone, benchMats, 'stacks_benches');
  root.traverse((o) => { if (o.isMesh && !o.isInstancedMesh) { o.castShadow = !/glass|frosted/.test(o.name); o.receiveShadow = true; } });
  if (NIGHT || DUSK) {
    const k = NIGHT ? 1 : 0.5;
    for (const [u, v, y] of lampAt.filter((_, i) => i % 2 === 0)) { const pl = new THREE.PointLight(0xffc477, 12 * k, 14, 1.6); pl.position.set(u, (y ?? gnd(u, v)) + 4.3, v); root.add(pl); }
    const glow = new THREE.PointLight(0xfff0d0, 10 * k, 9, 1.5); glow.position.set(DRUM.u, DECK + 3.2, DRUM.v); root.add(glow);
  }
  root.updateMatrixWorld(true);
  const ms = performance.now() - t0;
  window.__stacksInfo = { tris: Math.round(tris), ms: Math.round(ms) };
  console.log('[stacks] triangles ~', Math.round(tris), 'build ms', Math.round(ms));
  // surfaces exactly in the plane of another one: the front one is drawn over the back one (see trees/zbias.js, opus/NOTES.md)
  zbias(root, { doe_stone: 1, doe_panel: 1, doe_glass: 1, doe_pave: 2, doe_soil: 1, doe_trim: 3, doe_grate: 4, doe_lawn: 2 });
  return root;
}
