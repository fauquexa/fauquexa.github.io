// California Hall, UC Berkeley (John Galen Howard, 1905), opus pass. Pale grey Raymond granite ashlar over a steel frame, two tall
// storeys on a raised base, no orders: ground-floor casements under carved hoods on consoles, plain upper windows, an architrave,
// a frieze of roundels, dentils, modillions and a deep corona; a Spanish-tile hip roof rising to a long hipped copper-and-glass
// skylight with a scrolled copper cresting and a ring of finials; a louvered copper penthouse on the east slope.
// Entrances: the main door in the middle of the WEST front (frontispiece with "CALIFORNIA HALL", three narrow lights above),
// reached by a broad flight of steps that wraps round three sides; at grade on the EAST (centre, a tall panel with a four-light
// window over the door) and in the middle of the SOUTH end (three narrow lights over the door); the north end has a window there.
// OSM way 24024512: 62.9 x 22.7 m, grid-rotated 16.9 deg. Frame: u along the west front (towards the south-south-east), v WEST
// (out of the front), y absolute; origin = the OSM node on the west wall. Ground truth and photo matching: opus/NOTES.md.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { clean, boxUV, instanced, lampPost, lathe } from '../doe/lib.js';
import { rng, envGradient, envNight } from '../doe/tex.js?v=2';
import { removeTreesAt } from '../trees/model.js';
import { graniteTex, trimTex, friezeTex, dentilTex, casementTex, doorTex, nameplateTex, tileTex, glazingTex, copperTex, crestTex, louverTex, carvedTex } from './tex.js?v=4';
import { zbias } from '../trees/zbias.js';

// ------------------------------------------------------------------ frame
const P0 = [-234.97, 21.87], TH = -73.1125235772232 * Math.PI / 180, CS = Math.cos(TH), SN = Math.sin(TH);
const toW = (u, v) => [P0[0] + CS * u + SN * v, P0[1] - SN * u + CS * v];

// ------------------------------------------------------------------ plan
const U0 = -30.5, U1 = 32.4, V0 = -22.67, UC = (U0 + U1) / 2;
const OUT = [[U0, 0], [U1, 0], [U1, V0], [U0, V0]];       // edges: 0 west front, 1 south end, 2 east (rear), 3 north end
// heights above F1 (the west door threshold = the first floor)
const CT = 11.9;                                           // top of the cornice: the tiles start here
const OV = 0.85, EAVE = 0.78;                               // corona projection; tile eave line off the wall
const INSET = 7.8;                                          // skylight curb inset from the corona edge, in plan (aerial)
const RISE = 3.3;                                           // tile roof rise from the eave to the curb (photo matching)
const BAY = 5.04, B1 = 7.2;                                 // window pitch on the long fronts; first window off the centre door
const LONG_BAYS = [1, -1].flatMap((s) => [0, 1, 2, 3, 4].map((k) => UC + s * (B1 + k * BAY))).sort((a, b) => a - b);
const END_OFF = 5.67;                                       // end windows at +-5.67 m from the middle of the end
const LW = { w: 1.9, y0: 0.95, y1: 4.5 }, UW = { w: 1.66, y0: 7.05, y1: 9.25 }, NW = { w: 0.75, y0: 7.25, y1: 9.25, pitch: 1.55 };
export const footprint = [[U0 - 1.2, 1.2], [U1 + 1.2, 1.2], [U1 + 1.2, V0 - 1.2], [U0 - 1.2, V0 - 1.2]].map(([u, v]) => toW(u, v));
export const carveLayers = ['zone', 'props'];
export const carveAboveY = 30.9;     // the old block's foundation (ground_y 32.2, terrain 31 to 32.8 round it) goes too
// the old steps at the west door stand on the 'site' layer: clear them (and any old props) where the new flight goes; and the
// old stoop at the east door
export const carveRegions = [{ poly: [[-6.4, -0.4], [6.4, -0.4], [6.4, 7.0], [-6.4, 7.0]].map(([u, v]) => toW(u, v)), aboveY: 32.35, layers: ['zone', 'site', 'props'] },
  { poly: [[-5.0, V0 + 0.4], [5.0, V0 + 0.4], [5.0, V0 - 7.0], [-5.0, V0 - 7.0]].map(([u, v]) => toW(u, v)), aboveY: 28.5, layers: ['zone', 'props'] },
  { poly: [[-5.0, V0 + 0.4], [5.0, V0 + 0.4], [5.0, V0 - 7.0], [-5.0, V0 - 7.0]].map(([u, v]) => toW(u, v)), aboveY: 32.85, layers: ['site'] }];

// trunk bases (world x, z) of old trees that reach the new walls or roof (found by opus/probe, see NOTES.md)
export const KILL = [];
export function clearTrees(treesRoot) { return removeTreesAt(treesRoot, KILL); }

class Geo {
  constructor() { this.parts = new Map(); }
  add(key, g, m = null, uv = false) { const c = clean(g); if (m) c.applyMatrix4(m); if (uv) boxUV(c, 1); if (!this.parts.has(key)) this.parts.set(key, []); this.parts.get(key).push(c); }
  box(key, u0, y0, v0, u1, y1, v1) { this.add(key, new THREE.BoxGeometry(Math.abs(u1 - u0), Math.abs(y1 - y0), Math.abs(v1 - v0)), new THREE.Matrix4().makeTranslation((u0 + u1) / 2, (y0 + y1) / 2, (v0 + v1) / 2), true); }
  build(mats, group) {
    let tris = 0;
    for (const [k, list] of this.parts) {
      if (!mats[k]) { console.warn('calhall: no material', k); continue; }
      const g = mergeGeometries(list, false); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mats[k]); m.name = 'calhall_' + k; m.castShadow = !/^glass|^frieze|^dentil|^name|^door|^carved|^crest/.test(k); m.receiveShadow = true;
      if (!m.castShadow) m.userData.noShadow = true;
      group.add(m); tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
    }
    return tris;
  }
}
const V2 = (a, b) => new THREE.Vector2(a, b);
const rectPts = (s0, s1, y0, y1) => [[s0, y0], [s1, y0], [s1, y1], [s0, y1]];
const shapeOf = (pts, holes = []) => { const s = new THREE.Shape(pts.map(([a, b]) => V2(a, b))); for (const h of holes) s.holes.push(new THREE.Path(h.map(([a, b]) => V2(a, b)))); return s; };
function revealGeo(pts, depth) {                       // the sides of a recessed opening: quads from z=0 back to z=-depth
  const pos = [], uv = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const q = [[a[0], a[1], 0], [b[0], b[1], 0], [b[0], b[1], -depth], [a[0], a[1], 0], [b[0], b[1], -depth], [a[0], a[1], -depth]];
    for (const p of q) { pos.push(...p); uv.push(p[0] + p[2], p[1]); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g;
}
const quadGeo = (a, b, c, d, uvs) => {                  // a,b,c,d: [x,y,z] counter-clockwise from outside; uvs: 4 [u,v]
  const g = new THREE.BufferGeometry(), ix = [0, 1, 2, 0, 2, 3], pts = [a, b, c, d];
  g.setAttribute('position', new THREE.Float32BufferAttribute(ix.flatMap((i) => pts[i]), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(ix.flatMap((i) => uvs[i]), 2)); g.computeVertexNormals(); return g;
};
const triGeo = (a, b, c, uvs) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs.flat(), 2)); g.computeVertexNormals(); return g;
};
const mT = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
// a moulded surround open at the bottom (door frames): inner opening s0..s1 from y0 up to y1, border m wide
const uFrame = (s0, s1, y0, y1, m) => new THREE.Shape([V2(s0 - m, y0), V2(s0, y0), V2(s0, y1), V2(s1, y1), V2(s1, y0), V2(s1 + m, y0), V2(s1 + m, y1 + m), V2(s0 - m, y1 + m)]);

export async function build(THREE_, ctx) {
  const t0 = performance.now();
  const T = ctx.time || 'day', NIGHT = T === 'night', DUSK = T === 'dusk';
  const root = new THREE.Group(); root.name = 'calhall'; root.position.set(P0[0], 0, P0[1]); root.rotation.y = TH;
  const R = rng(1905), G = new Geo();
  const gnd = (u, v) => ctx.sampleGround(...toW(u, v));
  const avg = (pts) => { const a = pts.map(([u, v]) => gnd(u, v)).filter((y) => y > 20 && y < 50); return a.length ? a.reduce((s, y) => s + y, 0) / a.length : 32.5; };
  // the level round the building: the east and south doors open at grade; the first floor stands 1.9 m above them (photos)
  const Ge = avg([[UC - 1.5, V0 - 1.5], [UC + 1.5, V0 - 1.5], [UC, V0 - 2.5]]);
  const Gs = avg([[U1 + 1.5, -10.0], [U1 + 1.5, -12.7], [U1 + 2.5, -11.3]]);
  const Gn = avg([[U0 - 1.5, -10.0], [U0 - 1.5, -12.7], [U0 - 2.5, -11.3]]);
  const Gw = avg([[UC - 4, 6.0], [UC + 4, 6.0], [UC, 6.5], [UC - 6.0, 3.5], [UC + 6.0, 3.5]]);
  const F1 = Ge + 1.9, Y = (h) => F1 + h;
  let low = 1e9;
  for (let u = U0; u <= U1; u += 2.5) low = Math.min(low, gnd(u, 0.4), gnd(u, V0 - 0.4));
  for (let v = V0; v <= 0; v += 2.5) low = Math.min(low, gnd(U0 - 0.4, v), gnd(U1 + 0.4, v));
  const baseY = low - 0.5;

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const rep = (t, rx, ry = rx) => { t.repeat.set(rx, ry); return t; };
  const glassMat = (o) => new THREE.MeshStandardMaterial({ roughness: 0.25, metalness: 0.2, envMap: env, envMapIntensity: 0.6, ...o });
  const litMat = (map, emap) => glassMat({ map, emissive: 0xffffff, emissiveMap: emap, emissiveIntensity: NIGHT ? 1.3 : DUSK ? 0.75 : 0 });
  const lampE = NIGHT ? 3.2 : DUSK ? 1.6 : 0.1;
  const frz = friezeTex(), dnt = dentilTex(); dnt.repeat.set(1 / 0.6, 1);
  const crest = crestTex(); crest.repeat.set(1 / 1.2, 1);
  const copper = (o = {}) => new THREE.MeshStandardMaterial({ map: rep(copperTex(), 0.5), roughness: 0.55, metalness: 0.35, envMap: env, envMapIntensity: 0.35, ...o });
  const mats = {
    granite: new THREE.MeshStandardMaterial({ map: rep(graniteTex(), 1 / 4, 1 / 2), roughness: 0.92, side: THREE.DoubleSide }),
    trim: new THREE.MeshStandardMaterial({ map: rep(trimTex(), 0.5), roughness: 0.88, side: THREE.DoubleSide }),
    step: new THREE.MeshStandardMaterial({ map: rep(trimTex(), 0.5), color: 0xf2efe8, roughness: 0.9 }),
    frieze: new THREE.MeshStandardMaterial({ map: frz, roughness: 0.9 }),
    dentil: new THREE.MeshStandardMaterial({ map: dnt, roughness: 0.9 }),
    carved: new THREE.MeshStandardMaterial({ map: carvedTex(), roughness: 0.9 }),
    tile: new THREE.MeshStandardMaterial({ map: rep(tileTex(), 1 / 3), roughness: 0.75, side: THREE.DoubleSide }),
    tileCap: new THREE.MeshStandardMaterial({ color: 0x9a4a32, roughness: 0.8 }),
    copper: copper({ side: THREE.DoubleSide }),
    crest: copper({ map: crest, alphaTest: 0.5, side: THREE.DoubleSide }),
    louver: new THREE.MeshStandardMaterial({ map: rep(louverTex(), 1 / 1.5, 1 / 1.4), roughness: 0.6, metalness: 0.3 }),
    sky: glassMat({ map: rep(glazingTex(), 1 / 1.2, 1 / 1.6), side: THREE.DoubleSide, ...(NIGHT || DUSK ? { emissive: 0xffffff, emissiveMap: rep(glazingTex({ lit: true }), 1 / 1.2, 1 / 1.6), emissiveIntensity: NIGHT ? 0.2 : 0.08 } : {}) }),
    iron: new THREE.MeshStandardMaterial({ color: 0x23282a, roughness: 0.5, metalness: 0.5, envMap: env, envMapIntensity: 0.4 }),
    name: new THREE.MeshStandardMaterial({ map: nameplateTex(), roughness: 0.8 }),
    door: new THREE.MeshStandardMaterial({ map: doorTex(), roughness: 0.55 }),
    doorLit: litMat(doorTex({ lit: true }), doorTex({ lit: true })),
    doorN: new THREE.MeshStandardMaterial({ map: doorTex({ name: true, tr: 0.36 }), roughness: 0.55 }),
    doorNLit: litMat(doorTex({ lit: true, name: true, tr: 0.36 }), doorTex({ lit: true, name: true, tr: 0.36 })),
    lampGlass: new THREE.MeshStandardMaterial({ color: 0xf2e6c0, emissive: 0xffcf7a, emissiveIntensity: lampE, roughness: 0.3 }),
    flag: new THREE.MeshStandardMaterial({ color: 0xe9ecef, roughness: 0.4, metalness: 0.4 }),
  };
  mats.doorLit.map = mats.doorLit.emissiveMap; mats.doorNLit.map = mats.doorNLit.emissiveMap;
  const SASH = { L: { cols: 2, rows: 2, aspect: (LW.y1 - LW.y0) / LW.w, tr: 0.24 }, U: { cols: 2, rows: 2, aspect: (UW.y1 - UW.y0) / UW.w, tr: 0.3 },
    N: { cols: 1, rows: 2, aspect: (NW.y1 - NW.y0) / NW.w, tr: 0.25 }, E: { cols: 4, rows: 3, aspect: 2.9 / 3.3, tr: 0.25 } };
  for (const k of Object.keys(SASH)) {
    const o = SASH[k];
    mats['glass' + k] = glassMat({ map: casementTex({ ...o, seed: 3 + k.charCodeAt(0) }) });
    mats['glass' + k + 'Lit'] = litMat(casementTex({ ...o, seed: 5 + k.charCodeAt(0) }), casementTex({ ...o, lit: true }));
  }

  // ---------------------------------------------------------------- walls from the four edges
  const segs = OUT.map((a, i) => { const b = OUT[(i + 1) % OUT.length], Ln = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / Ln, (b[1] - a[1]) / Ln];
    const F = new THREE.Matrix4().makeBasis(new THREE.Vector3(t[0], 0, t[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-t[1], 0, t[0])).setPosition(a[0], 0, a[1]);
    return { i, a, b, L: Ln, t, n: [-t[1], t[0]], F, long: i % 2 === 0, S: (u, v) => (u - a[0]) * t[0] + (v - a[1]) * t[1], P: (s, d = 0) => [a[0] + t[0] * s - t[1] * d, a[1] + t[1] * s + t[0] * d] }; });
  const FM = (sg, s, y, z) => new THREE.Matrix4().multiplyMatrices(sg.F, mT(s, y, z));
  const boxF = (sg, key, s, y, z0, w, h, z1) => G.add(key, new THREE.BoxGeometry(w, h, z1 - z0), FM(sg, s, y, (z0 + z1) / 2), true);   // from z0 to z1 off the wall plane
  // a band along the whole face (returned round the corners on the long faces), optionally broken by gaps [[s0, s1], ...]
  const band = (sg, y0, y1, pr, key = 'trim', gaps = []) => {
    const ex = sg.long ? pr : 0; let s = -ex; const end = sg.L + ex;
    const cuts = [...gaps].sort((a, b) => a[0] - b[0]);
    for (const [g0, g1] of [...cuts, [end, end]]) { if (g0 > s + 0.01) G.add(key, new THREE.BoxGeometry(g0 - s, y1 - y0, pr - 0.01), FM(sg, (s + g0) / 2, (y0 + y1) / 2, (pr + 0.01) / 2), true); s = Math.max(s, g1); }
  };
  const holesOf = new Map(segs.map((sg) => [sg.i, []]));
  const gapsOf = new Map(segs.map((sg) => [sg.i, []]));
  let nWin = 0, nLit = 0;
  function win(sg, s, spec, kind, { hood = false, ring = true, sill = true } = {}) {
    const y0 = Y(spec.y0), y1 = Y(spec.y1), w = spec.w, s0 = s - w / 2, s1 = s + w / 2, pts = rectPts(s0, s1, y0, y1); holesOf.get(sg.i).push(pts);
    G.add('granite', revealGeo(pts, 0.3), sg.F);
    const lit = R() < 0.42; nWin++; if (lit) nLit++;
    G.add('glass' + kind + (lit ? 'Lit' : ''), new THREE.PlaneGeometry(w, y1 - y0), FM(sg, s, (y0 + y1) / 2, -0.3));
    if (ring) { const m = 0.16, rg = shapeOf(rectPts(s0 - m, s1 + m, y0 - (sill ? 0.02 : m), y1 + m), [pts]); G.add('trim', new THREE.ExtrudeGeometry(rg, { depth: 0.07, bevelEnabled: false }), new THREE.Matrix4().multiplyMatrices(sg.F, mT(0, 0, 0.01)), true); }
    if (sill) boxF(sg, 'trim', s, y0 - 0.08, 0.01, w + 0.56, 0.16, 0.17);
    if (hood) {                                                               // carved frieze between two consoles, under a cornice slab
      const hy = Y(LW.y1);
      for (const sd of [-1, 1]) boxF(sg, 'trim', s + sd * (w / 2 + 0.2), hy + 0.5, 0.01, 0.24, 0.85, 0.3);
      boxF(sg, 'trim', s, hy + 0.55, 0.01, w + 0.3, 0.62, 0.14);
      G.add('carved', new THREE.PlaneGeometry(w - 0.05, 0.5), FM(sg, s, hy + 0.55, 0.155));
      boxF(sg, 'trim', s, hy + 0.98, 0.01, w + 0.95, 0.12, 0.36);
      boxF(sg, 'trim', s, hy + 1.13, 0.01, w + 1.1, 0.18, 0.44);
      boxF(sg, 'trim', s, hy + 1.25, 0.01, w + 0.98, 0.06, 0.38);
    }
  }
  // a door opening with its reveal and leaves; returns nothing. thr = threshold height (absolute)
  function doorAt(sg, s, w, thr, top, mat, depth = 0.55) {
    const dp = rectPts(s - w / 2, s + w / 2, thr, top); holesOf.get(sg.i).push(dp);
    G.add('granite', revealGeo(dp, depth), sg.F);
    G.add(mat + (NIGHT || DUSK ? 'Lit' : ''), new THREE.PlaneGeometry(w, top - thr), FM(sg, s, (thr + top) / 2, -depth));
    G.add('step', new THREE.BoxGeometry(w - 0.02, 0.08, depth - 0.02), FM(sg, s, thr - 0.02, -depth / 2), true);   // sill in the reveal, 2 cm proud
  }
  // steps from a door threshold down to the ground in front of it, if the ground is lower
  function stoop(sg, s, w, thr) {
    const [gx, gz] = sg.P(s, 1.2), g0 = gnd(gx, gz), d = thr - g0;
    if (d < 0.08) return;
    const n = Math.max(1, Math.round(d / 0.16)), rr = d / n, lowS = g0 - 0.4;
    for (let k = 0; k < n; k++) boxF(sg, 'step', s, (lowS + thr - k * rr) / 2, 0, w + 0.5, thr - k * rr - lowS, 0.45 + k * 0.32);
  }
  const doorThr = {};
  segs.forEach((sg) => {
    const mid = sg.L / 2;
    if (sg.long) {
      const list = LONG_BAYS.map((u) => sg.S(u, sg.i === 0 ? 0 : V0));
      for (const s of list) { win(sg, s, LW, 'L', { hood: true }); win(sg, s, UW, 'U'); }
    } else {
      for (const s of [mid - END_OFF, mid + END_OFF]) { win(sg, s, LW, 'L', { hood: true }); win(sg, s, UW, 'U'); }
    }
    const s = sg.long ? sg.S(UC, sg.i === 0 ? 0 : V0) : mid;
    if (sg.i === 0 || !sg.long) {
      // three narrow lights on one sill over the door
      for (const k of [-1, 0, 1]) win(sg, s + k * NW.pitch, NW, 'N', { sill: false });
      boxF(sg, 'trim', s, Y(NW.y0) - 0.09, 0.01, 2 * NW.pitch + NW.w + 0.7, 0.18, 0.2);
    }
    if (sg.i === 0) {
      // the main door: frontispiece of two broad piers with consoles carrying a cornice over a frieze with the name
      const DW = 2.16, top = Y(4.5);
      doorAt(sg, s, DW, Y(0), top, 'doorN', 0.6); doorThr[0] = Y(0);
      const ring = uFrame(s - DW / 2, s + DW / 2, Y(0), top, 0.32);
      G.add('trim', new THREE.ExtrudeGeometry(ring, { depth: 0.12, bevelEnabled: false }), new THREE.Matrix4().multiplyMatrices(sg.F, mT(0, 0, 0.01)), true);
      for (const sd of [-1, 1]) {
        const pc = s + sd * (DW / 2 + 0.32 + 0.66);
        boxF(sg, 'trim', pc, Y(2.6), 0.01, 1.2, 5.2, 0.22);                        // pier
        boxF(sg, 'trim', pc, Y(0.3), 0.01, 1.34, 0.6, 0.3);                        // its base
        boxF(sg, 'trim', pc + sd * 0.2, Y(5.0), 0.01, 0.42, 1.1, 0.5);             // console
      }
      boxF(sg, 'trim', s, Y(5.06), 0.01, DW + 1.0, 0.56, 0.3);                     // frieze block
      G.add('name', new THREE.PlaneGeometry(2.3, 0.34), FM(sg, s, Y(5.06), 0.315));
      boxF(sg, 'trim', s, Y(5.62), 0.01, DW + 4.0, 0.14, 0.58);
      boxF(sg, 'trim', s, Y(5.8), 0.01, DW + 4.3, 0.24, 0.66);
      boxF(sg, 'trim', s, Y(5.96), 0.01, DW + 4.1, 0.08, 0.6);
      gapsOf.get(0).push([s - DW / 2 - 2.0, s + DW / 2 + 2.0]);
    } else if (sg.i === 2) {
      // east door at grade, in a tall moulded panel with a four-light window over a shelf cornice
      // (heights from the frontal photo, scaled by the 1.12 m modillion pitch: door 4.67 m, frieze 5.35-6.1, shelf to 6.6, window 7.0-9.9)
      const thr = gnd(...sg.P(s, 1.0)) + 0.05, DW = 2.16, top = thr + 4.67; doorThr[2] = thr;   // at the sidewalk
      doorAt(sg, s, DW, thr, top, 'doorN', 0.45);
      G.add('trim', new THREE.ExtrudeGeometry(uFrame(s - DW / 2, s + DW / 2, thr, top, 0.5), { depth: 0.12, bevelEnabled: false }), new THREE.Matrix4().multiplyMatrices(sg.F, mT(0, 0, 0.01)), true);
      G.add('trim', new THREE.ExtrudeGeometry(uFrame(s - DW / 2 - 0.36, s + DW / 2 + 0.36, thr, top + 0.36, 0.12), { depth: 0.18, bevelEnabled: false }), new THREE.Matrix4().multiplyMatrices(sg.F, mT(0, 0, 0.01)), true);
      boxF(sg, 'trim', s, thr + 5.72, 0.01, 3.3, 0.76, 0.12);                     // triglyph and rosette frieze
      { const fg = new THREE.PlaneGeometry(3.0, 0.62), fu = fg.attributes.uv; for (let i = 0; i < fu.count; i++) fu.setX(i, fu.getX(i) * 3.0 / 1.0); G.add('frieze', fg, FM(sg, s, thr + 5.72, 0.155)); }
      for (const k of [-1.5, -0.5, 0.5, 1.5]) boxF(sg, 'trim', s + k, thr + 5.72, 0.13, 0.16, 0.7, 0.2);   // triglyphs
      boxF(sg, 'trim', s, thr + 6.2, 0.01, 4.3, 0.2, 0.42); boxF(sg, 'trim', s, thr + 6.42, 0.01, 4.6, 0.24, 0.52);
      win(sg, s, { w: 3.3, y0: thr + 7.0 - F1, y1: thr + 9.9 - F1 }, 'E', { sill: false });
      // the panel: a raised moulded border from the ground to under the architrave
      const P0s = s - 2.7, P1s = s + 2.7, py1 = thr + 10.9;
      const pring = uFrame(P0s + 0.25, P1s - 0.25, baseY, py1 - 0.25, 0.25);
      G.add('trim', new THREE.ExtrudeGeometry(pring, { depth: 0.06, bevelEnabled: false }), new THREE.Matrix4().multiplyMatrices(sg.F, mT(0, 0, 0.005)), true);
      gapsOf.get(2).push([P0s, P1s]);
      stoop(sg, s, DW, thr);
    } else if (sg.i === 3) {
      win(sg, s, LW, 'L', { hood: true });                                       // north end: a window under the three lights (photo)
    } else {
      // south end door at grade (the accessible entrance), with a simple moulded surround and a cornice
      const thr = gnd(...sg.P(s, 1.0)) + 0.05, DW = 1.9, top = thr + 4.1; doorThr[sg.i] = thr;
      doorAt(sg, s, DW, thr, top, 'door', 0.45);
      const ring = uFrame(s - DW / 2, s + DW / 2, thr, top, 0.34);
      G.add('trim', new THREE.ExtrudeGeometry(ring, { depth: 0.13, bevelEnabled: false }), new THREE.Matrix4().multiplyMatrices(sg.F, mT(0, 0, 0.01)), true);
      boxF(sg, 'trim', s, top + 0.6, 0.01, DW + 1.0, 0.5, 0.14);
      boxF(sg, 'trim', s, top + 0.95, 0.01, DW + 1.7, 0.2, 0.45);
      gapsOf.get(sg.i).push([s - DW / 2 - 0.4, s + DW / 2 + 0.4]);
      stoop(sg, s, DW, thr);
    }
    // wall plane with its openings, from the footing to under the corona
    G.add('granite', new THREE.ShapeGeometry(shapeOf(rectPts(0, sg.L, baseY, Y(CT - 0.6)), holesOf.get(sg.i))), sg.F);
    // plinth and water table (broken at the doors), then the entablature on every face
    band(sg, baseY, Y(0.45), 0.1, 'granite', gapsOf.get(sg.i));
    band(sg, Y(0.45), Y(0.72), 0.2, 'trim', gapsOf.get(sg.i));
    band(sg, Y(CT - 2.3), Y(CT - 2.18), 0.06); band(sg, Y(CT - 2.18), Y(CT - 2.08), 0.09); band(sg, Y(CT - 2.08), Y(CT - 2.03), 0.13);
    G.add('frieze', (() => { const g = new THREE.PlaneGeometry(sg.L, 0.73); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * sg.L / 1.12); return g; })(), FM(sg, sg.L / 2, Y(CT - 1.665), 0.04));
    band(sg, Y(CT - 1.3), Y(CT - 1.2), 0.14);
    { const ex = sg.long ? 0.24 : 0; G.add('dentil', new THREE.BoxGeometry(sg.L + 2 * ex, 0.22, 0.24), FM(sg, sg.L / 2, Y(CT - 1.09), 0.12), true); }
    band(sg, Y(CT - 0.95), Y(CT - 0.85), 0.3);
    band(sg, Y(CT - 0.62), Y(CT - 0.42), OV);                                   // corona
    band(sg, Y(CT - 0.42), Y(CT), EAVE);                                       // gutter band under the tiles
    for (let k = 0, n = Math.round(sg.L / 1.12); k <= n; k++) { const s2 = k * sg.L / n; boxF(sg, 'trim', s2, Y(CT - 0.735), 0.28, 0.22, 0.23, 0.72); }   // modillions
  });

  // ---------------------------------------------------------------- roof: tile hip up to the skylight curb
  const yE = Y(CT), yC = yE + RISE;
  const ro = { u0: U0 - EAVE, u1: U1 + EAVE, v0: V0 - EAVE, v1: EAVE };
  const cu = { u0: U0 - OV + INSET, u1: U1 + OV - INSET, v0: V0 - OV + INSET, v1: OV - INSET };
  const run = (ro.v1 - cu.v1), S1 = Math.hypot(RISE, run);
  const q = (a, b, c, d, Lm, key = 'tile', S = S1) => G.add(key, quadGeo(a, b, c, d, [[0, 0], [Lm, 0], [Lm, S], [0, S]]));
  q([ro.u1, yE, ro.v1], [ro.u0, yE, ro.v1], [cu.u0, yC, cu.v1], [cu.u1, yC, cu.v1], ro.u1 - ro.u0);       // west slope (faces +v)
  q([ro.u0, yE, ro.v0], [ro.u1, yE, ro.v0], [cu.u1, yC, cu.v0], [cu.u0, yC, cu.v0], ro.u1 - ro.u0);       // east slope
  q([ro.u1, yE, ro.v0], [ro.u1, yE, ro.v1], [cu.u1, yC, cu.v1], [cu.u1, yC, cu.v0], ro.v1 - ro.v0);       // south hip end
  q([ro.u0, yE, ro.v1], [ro.u0, yE, ro.v0], [cu.u0, yC, cu.v0], [cu.u0, yC, cu.v1], ro.v1 - ro.v0);       // north hip end
  // hip caps: rolls of tile along the four diagonals
  for (const [a, b] of [[[ro.u0, ro.v1], [cu.u0, cu.v1]], [[ro.u1, ro.v1], [cu.u1, cu.v1]], [[ro.u0, ro.v0], [cu.u0, cu.v0]], [[ro.u1, ro.v0], [cu.u1, cu.v0]]]) {
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, RISE, dz);
    const mid = new THREE.Vector3((a[0] + b[0]) / 2, yE + RISE / 2 + 0.07, (a[1] + b[1]) / 2), dir = new THREE.Vector3(dx, RISE, dz).normalize();
    const qn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    G.add('tileCap', new THREE.CylinderGeometry(0.14, 0.14, len, 6, 1, true).rotateX(Math.PI / 2), new THREE.Matrix4().compose(mid, qn, new THREE.Vector3(1, 1, 1)));
  }
  // the skylight: a low copper curb on the tiles; steep glazing (copper ribs) up to an upper ring that carries the scrolled cresting
  // and the finials; on top a low glass ridge roof. Plan from the rectified aerial, heights from the solved photo c09.
  const CH = 0.45, yCt = yC + CH, GIN = 3.0, GRISE = 1.8;
  const ringBox = (r, y0, y1, th, key = 'copper', out = 0) => {
    G.box(key, r.u0 - out, y0, r.v1 + out, r.u1 + out, y1, r.v1 + out - th); G.box(key, r.u0 - out, y0, r.v0 - out + th, r.u1 + out, y1, r.v0 - out);
    G.box(key, r.u1 + out - th, y0, r.v0 - out + th, r.u1 + out, y1, r.v1 + out - th); G.box(key, r.u0 - out, y0, r.v0 - out + th, r.u0 - out + th, y1, r.v1 + out - th);
  };
  ringBox(cu, yC - 0.5, yCt, 0.3, 'copper', 0.0);
  ringBox(cu, yCt, yCt + 0.07, 0.42, 'copper', 0.06);
  const lb = { u0: cu.u0 + 0.25, u1: cu.u1 - 0.25, v0: cu.v0 + 0.25, v1: cu.v1 - 0.25 }, yb = yCt + 0.05;
  const up = { u0: lb.u0 + GIN, u1: lb.u1 - GIN, v0: lb.v0 + GIN, v1: lb.v1 - GIN }, yU = yb + GRISE;
  const Sg = Math.hypot(GRISE, GIN);
  const slope = (a0, a1, b0, b1, Lb, Lt) => G.add('sky', quadGeo(a0, a1, b1, b0, [[0, 0], [Lb, 0], [Lb - GIN, Sg], [GIN, Sg]]));
  slope([lb.u1, yb, lb.v1], [lb.u0, yb, lb.v1], [up.u1, yU, up.v1], [up.u0, yU, up.v1], lb.u1 - lb.u0);   // west
  slope([lb.u0, yb, lb.v0], [lb.u1, yb, lb.v0], [up.u0, yU, up.v0], [up.u1, yU, up.v0], lb.u1 - lb.u0);   // east
  slope([lb.u1, yb, lb.v0], [lb.u1, yb, lb.v1], [up.u1, yU, up.v0], [up.u1, yU, up.v1], lb.v1 - lb.v0);   // south end
  slope([lb.u0, yb, lb.v1], [lb.u0, yb, lb.v0], [up.u0, yU, up.v1], [up.u0, yU, up.v0], lb.v1 - lb.v0);   // north end
  const rib = (a, b, w = 0.12, h = 0.12) => { const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = d.length(); const qn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.normalize());
    G.add('copper', new THREE.BoxGeometry(w, h, len), new THREE.Matrix4().compose(new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + h / 2, (a[2] + b[2]) / 2), qn, new THREE.Vector3(1, 1, 1)), true); };
  for (const [a, b] of [[[lb.u0, lb.v0], [up.u0, up.v0]], [[lb.u0, lb.v1], [up.u0, up.v1]], [[lb.u1, lb.v0], [up.u1, up.v0]], [[lb.u1, lb.v1], [up.u1, up.v1]]]) rib([a[0], yb, a[1]], [b[0], yU, b[1]], 0.2, 0.16);
  const nR = Math.round((up.u1 - up.u0) / 3.6);
  for (let k = 0; k <= nR; k++) { const u = up.u0 + k * (up.u1 - up.u0) / nR; rib([u, yb, lb.v1], [u, yU, up.v1], 0.22, 0.2); rib([u, yb, lb.v0], [u, yU, up.v0], 0.22, 0.2); }
  // upper ring: a copper entablature band carrying the cresting
  ringBox(up, yU - 0.05, yU + 0.32, 0.3, 'copper', 0.12);
  const yRt = yU + 0.32;
  // top: a low glass ridge roof inside the ring
  const tp = { u0: up.u0 + 0.2, u1: up.u1 - 0.2, v0: up.v0 + 0.2, v1: up.v1 - 0.2 }, vm = (tp.v0 + tp.v1) / 2, yRg = yRt + 0.55, Sr = Math.hypot(0.55, (tp.v1 - tp.v0) / 2);
  G.add('sky', quadGeo([tp.u1, yRt, tp.v1], [tp.u0, yRt, tp.v1], [tp.u0, yRg, vm], [tp.u1, yRg, vm], [[0, 0], [tp.u1 - tp.u0, 0], [tp.u1 - tp.u0, Sr], [0, Sr]]));
  G.add('sky', quadGeo([tp.u0, yRt, tp.v0], [tp.u1, yRt, tp.v0], [tp.u1, yRg, vm], [tp.u0, yRg, vm], [[0, 0], [tp.u1 - tp.u0, 0], [tp.u1 - tp.u0, Sr], [0, Sr]]));
  G.add('copper', triGeo([tp.u0, yRt, tp.v1], [tp.u0, yRg, vm], [tp.u0, yRt, tp.v0], [[0, 0], [0.5, 0.3], [1, 0]]));
  G.add('copper', triGeo([tp.u1, yRt, tp.v0], [tp.u1, yRg, vm], [tp.u1, yRt, tp.v1], [[0, 0], [0.5, 0.3], [1, 0]]));
  rib([tp.u0, yRg, vm], [tp.u1, yRg, vm], 0.2, 0.12);
  const crestEdge = (a, b) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]); const g = new THREE.PlaneGeometry(L, 0.42); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * L); G.add('crest', g, new THREE.Matrix4().makeRotationY(-Math.atan2(b[1] - a[1], b[0] - a[0])).premultiply(mT((a[0] + b[0]) / 2, yRt + 0.2, (a[1] + b[1]) / 2))); };
  const cc = { u0: up.u0 - 0.05, u1: up.u1 + 0.05, v0: up.v0 - 0.05, v1: up.v1 + 0.05 };
  crestEdge([cc.u0, cc.v1], [cc.u1, cc.v1]); crestEdge([cc.u0, cc.v0], [cc.u1, cc.v0]); crestEdge([cc.u0, cc.v0], [cc.u0, cc.v1]); crestEdge([cc.u1, cc.v0], [cc.u1, cc.v1]);
  // ventilator spire on the ridge at the middle
  G.box('copper', UC - 0.45, yRg, vm - 0.45, UC + 0.45, yRg + 0.6, vm + 0.45);
  G.add('copper', new THREE.ConeGeometry(0.4, 1.6, 6).translate(UC, yRg + 1.4, vm));
  // penthouse: louvered copper box on the east slope at the middle, against the curb
  const ph = { u0: UC - 3.9, u1: UC + 3.9, v0: cu.v0 - 2.9, v1: cu.v0 + 0.2 }, phT = yCt + 0.35;
  const phTile = (v) => yE + RISE * (v - ro.v0) / (cu.v0 - ro.v0);   // tile height at v on the east slope
  const yPhB = Math.min(phTile(ph.v0), yC) - 0.2;
  G.box('louver', ph.u0, yPhB, ph.v0, ph.u1, phT, ph.v1);
  G.box('copper', ph.u0 - 0.15, phT, ph.v0 - 0.15, ph.u1 + 0.15, phT + 0.18, ph.v1 + 0.05);
  for (const du of [-2.0, 2.0]) { G.box('louver', UC + du - 0.55, phT + 0.18, ph.v0 + 0.6, UC + du + 0.55, phT + 0.62, ph.v0 + 1.6); G.box('copper', UC + du - 0.65, phT + 0.62, ph.v0 + 0.5, UC + du + 0.65, phT + 0.7, ph.v0 + 1.7); }
  // finials: small ones along the cresting, urns at the four corners and 18 m either side of the middle
  const fin = lathe([[0, 0], [0.12, 0], [0.12, 0.1], [0.06, 0.16], [0.16, 0.36], [0.16, 0.5], [0.07, 0.66], [0.09, 0.76], [0.04, 0.9], [0, 0.98]], 8);
  const bigFin = lathe([[0, 0], [0.3, 0], [0.3, 0.25], [0.18, 0.32], [0.18, 0.5], [0.34, 0.75], [0.36, 1.05], [0.2, 1.35], [0.24, 1.5], [0.12, 1.75], [0.1, 1.95], [0, 2.1]], 10);
  const finM = [], bigM = [], yf = yRt;
  const edge = (a, b, n) => { for (let k = 1; k < n; k++) { const t = k / n; finM.push(mT(a[0] + (b[0] - a[0]) * t, yf, a[1] + (b[1] - a[1]) * t)); } };
  const nl = Math.round((cc.u1 - cc.u0) / 1.0), ne = Math.max(2, Math.round((cc.v1 - cc.v0) / 1.0));
  edge([cc.u0, cc.v1], [cc.u1, cc.v1], nl); edge([cc.u0, cc.v0], [cc.u1, cc.v0], nl); edge([cc.u0, cc.v0], [cc.u0, cc.v1], ne); edge([cc.u1, cc.v0], [cc.u1, cc.v1], ne);
  for (const [u, v] of [[UC - 18, cc.v0], [UC - 18, cc.v1], [UC + 18, cc.v0], [UC + 18, cc.v1]]) bigM.push(mT(u, yf, v));
  for (const [u, v] of [[cc.u0, cc.v0], [cc.u0, cc.v1], [cc.u1, cc.v0], [cc.u1, cc.v1]]) bigM.push(mT(u, yf, v));

  // ---------------------------------------------------------------- west steps: a landing at the door and steps down on three sides
  // (current aerial imagery: about 10.6 m along the front, 5.2 m out, the steps wrapping round the north, west and south sides)
  const Gst = Gw, NST = Math.max(3, Math.round((F1 - Gst) / 0.165)), RST = (F1 - Gst) / NST, TRD = 0.32, SW2 = 5.3, SD = 5.2;
  const LANDD = SD - NST * TRD, LANDW = SW2 - NST * TRD;
  let lowS = 1e9; for (const [du, dv] of [[-SW2, SD], [SW2, SD], [0, SD], [-SW2, 1], [SW2, 1]]) lowS = Math.min(lowS, gnd(UC + du, dv));
  lowS -= 0.5;
  for (let k = 0; k < NST; k++) { const hw = LANDW + k * TRD, d = LANDD + k * TRD; G.box('step', UC - hw, lowS, 0.0, UC + hw, F1 - k * RST, d); }
  // lamp posts either side of the entrance, in the planting in front of the wall
  const lp = lampPost(3.6), lampAt = [[UC - 8.4, 1.3], [UC + 8.4, 1.3]], lampMs = lampAt.map(([u, v]) => mT(u, gnd(u, v) - 0.05, v));
  // the flagpole in front of the entrance
  const fgY = gnd(UC + 0.4, 9.5);
  G.add('flag', new THREE.CylinderGeometry(0.06, 0.13, 21, 10), mT(UC + 0.4, fgY + 10.5, 9.5));
  G.add('flag', new THREE.SphereGeometry(0.16, 10, 6), mT(UC + 0.4, fgY + 21.1, 9.5));
  G.add('trim', new THREE.CylinderGeometry(0.45, 0.55, 0.5, 12), mT(UC + 0.4, fgY + 0.15, 9.5), true);

  // ---------------------------------------------------------------- assemble
  let tris = G.build(mats, root);
  const addI = (geo, mat, ms, name) => { const im = instanced(geo, mat, ms, name); im.castShadow = true; im.receiveShadow = true; root.add(im); tris += ms.length * (geo.index ? geo.index.count : geo.attributes.position.count) / 3; };
  addI(fin, mats.copper, finM, 'calhall_finials'); addI(bigFin, mats.copper, bigM, 'calhall_finials_big');
  addI(lp.post, mats.iron, lampMs, 'calhall_lamp_posts'); addI(lp.glass, mats.lampGlass, lampMs, 'calhall_lamp_glass');
  if (NIGHT || DUSK) {
    for (const [u, v] of lampAt) { const pl2 = new THREE.PointLight(0xffc477, NIGHT ? 8 : 4, 11, 1.6); pl2.position.set(u, gnd(u, v) + 3.6, v); root.add(pl2); }
    const sp = new THREE.PointLight(0xffe2b0, NIGHT ? 7 : 3.5, 9, 1.6); sp.position.set(UC, F1 + 3.6, 2.2); root.add(sp);
    const se = new THREE.PointLight(0xffe2b0, NIGHT ? 5 : 2.5, 8, 1.6); se.position.set(UC, doorThr[2] + 3.4, V0 - 1.6); root.add(se);
  }
  root.updateMatrixWorld(true);
  const ms = Math.round(performance.now() - t0);
  root.userData.triangles = Math.round(tris);
  window.__calhallInfo = { tris: Math.round(tris), F1, Ge, Gs, Gn, Gw, baseY, ms, windows: nWin, lit: nLit, steps: NST, doorThr };
  console.log('[calhall] triangles ~', Math.round(tris), 'windows', nWin, 'F1', F1.toFixed(2), 'Ge', Ge.toFixed(2), 'Gs', Gs.toFixed(2), 'Gn', Gn.toFixed(2), 'Gw', Gw.toFixed(2), 'steps', NST, 'baseY', baseY.toFixed(2), 'doors', JSON.stringify(doorThr), 'ms', ms);
  zbias(root, { calhall_trim: 1, calhall_carved: 2, calhall_name: 2, calhall_frieze: 1 });
  return root;
}
