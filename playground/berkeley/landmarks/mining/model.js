// Hearst Memorial Mining Building, UC Berkeley (John Galen Howard, 1907; Beaux-Arts with Mission-style tile roofs; seismic retrofit and
// rear additions 1998-2002) - opus model. Sources and rounds: opus/NOTES.md.
// Frame: campus grid (16.28 deg) like the Doe/Bancroft models: u east along the south front, v south (the building faces south-south-east
// onto Hearst Mining Circle), y absolute height. Origin (u 0, v 0) = NW corner of the main block = OSM way 24024353 vertex (14.2, -281.0).
// Main block u 0..55, v 0..57.6 (OSM way: the eaves; the pavilion's porch and stair stand just outside it); modern rear addition u 8.8..48.7, v -10.7..0.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { clean, boxUV, instanced, lampPost, planarPoly, M } from '../doe/lib.js';
import { rng, envGradient, envNight, plazaTex } from '../doe/tex.js?v=2';
import { ashlarTex, sashTex, fanTex, doorTex, inscriptionTex, roundelTex, keyBandTex, panelTex, atticTex, ropeTex, metalPanelTex, curtainTex, skylightTex, hallWallTex } from './tex.js?v=2';
import { zbias } from '../trees/zbias.js';

const TH = Math.atan2(0.2803, 0.9596), CS = Math.cos(TH), SN = Math.sin(TH), P0 = [14.2, -281.0];
const toW = (u, v) => [P0[0] + CS * u + SN * v, P0[1] - SN * u + CS * v];

// ---------------------------------------------------------------- plan (m, building frame)
const W = 55.0, VW = 57.6, VP = 58.3;               // block width, wing front wall, pavilion front wall (projects 0.7)
const PU0 = 16.5, PU1 = 38.5, PC = 27.5, SC = 29.6;            // central pavilion (three arches) and the axis
const NA = { u0: 8.8, u1: 48.7, v0: -10.7 };        // rear addition (OSM)
export const footprint = [[-2.5, -13], [W + 2.5, -13], [W + 2.5, 74], [-2.5, 74]].map(([u, v]) => toW(u, v));
export const carveLayers = ['zone', 'props'];
export const carveAboveY = 51.0;
// the old site layer has a stair/terrace at the front: only the area of the forecourt and stair is replaced (see round notes)
export const carveRegions = [{ poly: [[15.5, 58.8], [43.5, 58.8], [43.5, 71.5], [15.5, 71.5]].map(([u, v]) => toW(u, v)), aboveY: 54.6, layers: ['site', 'props'] }];

class Geo {
  constructor() { this.parts = new Map(); }
  add(key, g, m = null, uv = false) { const c = clean(g); if (m) c.applyMatrix4(m); if (uv) boxUV(c, 1); if (!this.parts.has(key)) this.parts.set(key, []); this.parts.get(key).push(c); }
  build(mats, group) {
    let tris = 0;
    for (const [k, list] of this.parts) {
      if (!mats[k]) { console.warn('mining: no material', k); continue; }
      const g = mergeGeometries(list, false); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mats[k]); m.name = 'mining_' + k; m.castShadow = !/glass|lit/.test(k); m.receiveShadow = true;
      group.add(m); tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
    }
    return tris;
  }
}

const V3 = THREE.Vector3;
// frame of a facade: origin (u, v) = its left end seen from outside, outward normal (nu, nv); x along it, y up, z outward
function frame(u, v, nu, nv) {
  const Z = new V3(nu, 0, nv), Y = new V3(0, 1, 0), X = new V3().crossVectors(Y, Z);
  return new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(u, 0, v);
}
// side profile [(a, y)...] (a = along a "depth" axis) extruded along the frame's x (thickness t, starting at x0); a maps to +z
function profileZ(pts, x0, t) {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([a, y]) => new THREE.Vector2(a, y))), { depth: t, bevelEnabled: false });
  g.applyMatrix4(new THREE.Matrix4().makeBasis(new V3(0, 0, 1), new V3(0, 1, 0), new V3(-1, 0, 0)));
  return g.translate(x0 + t, 0, 0);
}
function archPath(cx, y0, ySpring, r, n = 16) {
  const p = [[cx - r, y0], [cx - r, ySpring]];
  for (let i = 1; i < n; i++) { const a = Math.PI - Math.PI * i / n; p.push([cx + r * Math.cos(a), ySpring + r * Math.sin(a)]); }
  p.push([cx + r, ySpring], [cx + r, y0]);
  return p;
}
function wallGeo(L, yb, yt, holes) {
  const sh = new THREE.Shape([new THREE.Vector2(0, yb), new THREE.Vector2(L, yb), new THREE.Vector2(L, yt), new THREE.Vector2(0, yt)]);
  for (const h of holes) sh.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  return new THREE.ShapeGeometry(sh);
}
const rectHole = (s, y0, y1, w) => [[s - w / 2, y0], [s - w / 2, y1], [s + w / 2, y1], [s + w / 2, y0]];

export async function build(THREE_, ctx) {
  const t0 = performance.now();
  const T = ctx.time || 'day', NIGHT = T === 'night', DUSK = T === 'dusk';
  const root = new THREE.Group(); root.name = 'mining_opus';
  root.position.set(P0[0], 0, P0[1]); root.rotation.y = TH;
  const R = rng(1907), G = new Geo();
  const gnd = (u, v) => ctx.sampleGround(...toW(u, v));

  // ---------------------------------------------------------------- levels (ground sampled; fairly flat, 54.5-56 m)
  const gF = Math.max(gnd(PC, 66.5), gnd(PC - 4, 66.5), gnd(PC + 4, 66.5));          // forecourt / foot of the stair
  const RISE = 0.17, NST = 9, PF = gF + RISE * NST;                                   // porch floor (the stair has 9 risers, ref01/08)
  const gRoad = Math.min(gnd(PC, 73.5), gnd(PC - 6, 73.5), gnd(PC + 6, 73.5));
  const baseY = (u0, v0, u1, v1) => { let m = 1e9; for (let i = 0; i <= 4; i++) { const t = i / 4; m = Math.min(m, gnd(u0 + (u1 - u0) * t, v0 + (v1 - v0) * t)); } return m - 1.2; };
  const h = (y) => PF + y;

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const tp = (name, s, color, o = {}) => { const t = ctx.texPair(name); for (const k of [t.albedo, t.normal]) { k.repeat.set(s, s); k.wrapS = k.wrapT = THREE.RepeatWrapping; } return new THREE.MeshStandardMaterial({ map: t.albedo, normalMap: t.normal, color, roughness: 0.85, ...o }); };
  const tx = (tex, rx, ry, o = {}) => { tex.repeat.set(rx, ry); return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, ...o }); };
  const glowK = NIGHT ? 1.25 : DUSK ? 0.75 : 0.0;
  const lit = (map, k = glowK) => ({ emissive: 0xffffff, emissiveMap: map, emissiveIntensity: k });
  const brick = plazaTex(); brick.repeat.set(1 / 6.4, 1 / 6.4);
  const sashDark = [sashTex(2, 3, { seed: 3 }), sashTex(2, 3, { seed: 8 })], sashLit = sashTex(2, 3, { lit: true });
  const fanD = fanTex(), fanL = fanTex({ lit: true }), doorD = doorTex(), doorL = doorTex({ lit: true });
  const skyD = skylightTex(), skyL = skylightTex({ lit: true });
  skyD.repeat.set(1 / 2, 1 / 2); skyL.repeat.set(1 / 2, 1 / 2);
  const ctnD = curtainTex(), ctnL = curtainTex({ lit: true });
  const glassM = (map, litmap, k = 0.6) => new THREE.MeshStandardMaterial({ map, roughness: 0.25, metalness: 0.2, envMap: env, envMapIntensity: k, ...(litmap ? lit(litmap) : {}) });
  const copper = new THREE.MeshStandardMaterial({ color: 0x5f9c88, roughness: 0.55, metalness: 0.4, envMap: env, envMapIntensity: 0.5 });
  const mats = {
    stone: tx(ashlarTex(), 1 / 4.8, 1 / 2.2, { roughness: 0.78 }),
    stoneLight: tx(ashlarTex(), 1 / 4.8, 1 / 2.2, { roughness: 0.72, color: 0xfaf8f4 }),
    reveal: tp('beaux_arts_granite', 1 / 2, 0xbdbbb6),
    roof: tp('terracotta_tile', 1 / 2.2, 0xd8b6a6, { roughness: 0.75, side: THREE.DoubleSide }),
    gravel: tp('flat_gravel_roof', 1 / 4, 0xb9b6ae, { side: THREE.DoubleSide }),
    wood: new THREE.MeshStandardMaterial({ color: 0x4a2a1c, roughness: 0.6 }),
    woodLight: new THREE.MeshStandardMaterial({ color: 0x6a432b, roughness: 0.55 }),
    copper,
    attic: tx(atticTex(), 1 / 1.1, 1 / 1.4),
    inscr: tx(inscriptionTex(), 1, 1),
    roundel: tx(roundelTex(), 1, 1),
    key: tx(keyBandTex(), 1, 1 / 4),
    panel: tx(panelTex(), 1, 1),
    rope: tx(ropeTex(), 1 / 3, 1),
    court: new THREE.MeshStandardMaterial({ map: brick, roughness: 0.9, color: 0xb39080 }),
    metalW: tx(metalPanelTex(), 1 / 4, 1 / 4, { roughness: 0.45, metalness: 0.5, envMap: env, envMapIntensity: 0.6 }),
    iron: new THREE.MeshStandardMaterial({ color: 0x3f5f52, metalness: 0.45, roughness: 0.5, envMap: env, envMapIntensity: 0.4 }),
    rail: new THREE.MeshStandardMaterial({ color: 0x6a706e, roughness: 0.4, metalness: 0.7, envMap: env }),
    plant: new THREE.MeshStandardMaterial({ color: 0x55703a, roughness: 0.95 }),
    lampGlass: new THREE.MeshStandardMaterial({ color: 0xf2e6c0, emissive: 0xffcf7a, emissiveIntensity: NIGHT ? 3.2 : DUSK ? 1.6 : 0.12, roughness: 0.3 }),
    hallWall: tx(hallWallTex(), 1 / 12, 1 / 12, { side: THREE.BackSide, ...lit(null, 0) }),
    hallFloor: new THREE.MeshStandardMaterial({ color: 0x9a8a78, roughness: 0.8, side: THREE.DoubleSide }),
    hallGlow: new THREE.MeshBasicMaterial({ color: NIGHT ? 0xffe0a0 : DUSK ? 0xf0c888 : 0xcfa56a, side: THREE.DoubleSide }),
    globe: new THREE.MeshStandardMaterial({ color: 0xfff1cc, emissive: 0xffd890, emissiveIntensity: NIGHT ? 3 : DUSK ? 2 : 0.8 }),
    fan: Object.assign(glassM(fanD, fanL), { transparent: true, depthWrite: false }), door: Object.assign(glassM(doorD, doorL, 0.3), { transparent: true, alphaTest: 0.02 }),
    glass: glassM(sashDark[0], null), glass2: glassM(sashDark[1], null), glassLit: glassM(sashDark[0], sashLit),
    ctn: glassM(ctnD, ctnL), sky: glassM(skyD, skyL, 0.7),
  };
  mats.stone.map.anisotropy = 8;
  const hallMap = mats.hallWall.map; hallMap.repeat.set(1 / 12, 1 / 12);
  if (NIGHT || DUSK) { mats.hallWall.emissive = new THREE.Color(0xffffff); mats.hallWall.emissiveMap = hallMap; mats.hallWall.emissiveIntensity = NIGHT ? 0.8 : 0.45; }
  else { mats.hallWall.emissive = new THREE.Color(0x884422); mats.hallWall.emissiveIntensity = 0.12; mats.hallWall.emissiveMap = hallMap; }

  const winGlass = { glass: [], glass2: [], glassLit: [] };
  const quad = new THREE.PlaneGeometry(1, 1);
  const pushWin = (F, s, yc, z, w, hh, key) => winGlass[key].push(new THREE.Matrix4().multiplyMatrices(F, new THREE.Matrix4().makeTranslation(s, yc, z).multiply(new THREE.Matrix4().makeScale(w, hh, 1))));
  const decals = [];                                  // [matKey, F, s, yc, z, w, h]
  const lampsAt = [];

  // ---------------------------------------------------------------- generic window (wing / side walls): reveal, glass with sash bars, stone architrave and sill
  function window(F, s, y0, y1, w, { arch = false, surround = true, litProb = 0.4 } = {}) {
    const hh = y1 - y0, yc = (y0 + y1) / 2, dp = 0.32;
    G.add('reveal', new THREE.PlaneGeometry(dp, hh).rotateY(Math.PI / 2).translate(s - w / 2, yc, -dp / 2), F);
    G.add('reveal', new THREE.PlaneGeometry(dp, hh).rotateY(-Math.PI / 2).translate(s + w / 2, yc, -dp / 2), F);
    G.add('reveal', new THREE.PlaneGeometry(w, dp).rotateX(Math.PI / 2).translate(s, y1, -dp / 2), F);
    G.add('reveal', new THREE.PlaneGeometry(w, dp).rotateX(-Math.PI / 2).translate(s, y0, -dp / 2), F);
    pushWin(F, s, yc, -dp, w, hh, (NIGHT || DUSK) && R() < litProb ? 'glassLit' : (R() < 0.5 ? 'glass' : 'glass2'));
    if (surround) {
      for (const sx of [s - w / 2 - 0.15, s + w / 2 + 0.15]) G.add('stoneLight', new THREE.BoxGeometry(0.3, hh + 0.5, 0.1).translate(sx, yc + 0.1, 0.05), F, true);
      G.add('stoneLight', new THREE.BoxGeometry(w + 0.8, 0.3, 0.16).translate(s, y1 + 0.15, 0.08), F, true);
      G.add('stoneLight', new THREE.BoxGeometry(w + 0.7, 0.14, 0.26).translate(s, y0 - 0.07, 0.13), F, true);        // sill
    }
  }

  // ---------------------------------------------------------------- walls of the main block
  // rows: [y0, y1, w, kind]; pitch/n: bays centred on the wall; skip(kind, i) -> bool; gf rows are dropped where the ground is too high
  function wall(F, L, ybot, ytop, rows, { n, pitch, s0 = null, groundAt = null, skip = null, extra = [], string = true }) {
    const holes = [];
    const pos = [];
    for (const [kind, y0, y1, w] of rows) for (let i = 0; i < n; i++) {
      const s = (s0 ?? L / 2) + (i - (n - 1) / 2) * pitch;
      if (skip && skip(kind, i, s)) continue;
      if (groundAt && kind === 'base' && groundAt(s) > y0 - 0.2) continue;
      holes.push(rectHole(s, y0, y1, w)); pos.push([kind, s, y0, y1, w]);
    }
    for (const e of extra) holes.push(e);
    G.add('stone', wallGeo(L, ybot, ytop, holes), F, true);
    for (const [kind, s, y0, y1, w] of pos) {
      window(F, s, y0, y1, w, { litProb: kind === 'base' ? 0.25 : 0.42 });
      if (kind === 'up') decals.push(['panel', F, s, y1 + 0.55, 0.045, 1.9, 0.62]);
    }
    if (string) G.add('stoneLight', new THREE.BoxGeometry(L + 0.3, 0.28, 0.14).translate(L / 2, h(4.65), 0.07), F, true);           // string course between the two storeys
    return pos;
  }
  const BASEH = 0.0;   // plinth top = porch floor
  const wingRows = [['base', h(-1.55), h(-0.55), 0.95], ['lo', h(1.15), h(3.85), 1.3], ['up', h(5.6), h(7.75), 1.3]];
  const EW = h(11.4);                                 // eave height of the wings
  // plinth (rusticated base) on every side; the wall faces start 0.2 m behind it
  function plinth(u0, v0, u1, v1, y0, y1) {
    G.add('stone', new THREE.BoxGeometry(u1 - u0 + 0.5, y1 - y0, v1 - v0 + 0.5).translate((u0 + u1) / 2, (y0 + y1) / 2, (v0 + v1) / 2), null, true);
  }
  const nWing = 4, pWing = 3.9;
  // --- front: west wing, east wing (face VW)
  for (const [u0, u1] of [[0, PU0], [PU1, W]]) {
    const F = frame(u0, VW, 0, 1), L = u1 - u0, yb = baseY(u0, VW, u1, VW);
    wall(F, L, yb, EW, wingRows, { n: nWing, pitch: pWing, s0: L / 2 });
    G.add('stoneLight', new THREE.BoxGeometry(L, 0.3, 0.7).translate(L / 2, h(0.15), 0.35), F, true);                      // water table
  }
  // --- east and west flanks (faces u = W and u = 0), rear (v = 0)
  const FE = frame(W, VW, 1, 0), FWt = frame(0, 0, -1, 0), FRr = frame(W, 0, 0, -1);
  const sideN = 14, sideP = 3.9;
  const gE = (s) => gnd(W, VW - s) - 0.0, gW = (s) => gnd(0, s);
  wall(FE, VW, baseY(W, 0, W, VW), EW, wingRows, { n: sideN, pitch: sideP, groundAt: gE, skip: (k, i) => false });
  wall(FWt, VW, baseY(0, 0, 0, VW), EW, wingRows, { n: sideN, pitch: sideP, groundAt: gW });
  wall(FRr, W, baseY(0, 0, W, 0), EW, wingRows, { n: 12, pitch: 3.9, skip: (k, i, s) => s > W - NA.u0 - 0.5 && s < W - NA.u1 + 0.5 + (NA.u1 - NA.u0) - (NA.u1 - NA.u0) ? false : false, groundAt: () => -1e9 });
  for (const F of [FE, FWt, FRr]) G.add('stoneLight', new THREE.BoxGeometry(VW + 0.3, 0.3, 0.7).translate(VW / 2, h(0.15), 0.35), F, true);

  // ---------------------------------------------------------------- central pavilion: three arches, porches, roundels, frieze, attic, eave brackets
  const FP = frame(PU0, VP, 0, 1), PL = PU1 - PU0;
  const ARCH = [4.4, 11.0, 17.6], AR = 2.3, ASP = h(7.0), AW = 2 * AR;
  const FR0 = h(10.0), FR1 = h(10.9);                  // inscription band
  {
    const yb = baseY(PU0, VP, PU1, VP);
    const holes = ARCH.map((s) => archPath(s, h(0.0), ASP, AR));
    G.add('stone', wallGeo(PL, yb, h(10.95), holes), FP, true);
    // projecting plinth block (bold base) all along the pavilion, top at porch floor + 0.3 below the doors
    G.add('stone', new THREE.BoxGeometry(PL + 0.8, h(0) - yb, 0.4).translate(PL / 2, (h(0) + yb) / 2, 0.2), FP, true);
    G.add('stoneLight', new THREE.BoxGeometry(PL + 0.9, 0.35, 0.6).translate(PL / 2, h(0.17), 0.3), FP, true);
    // corner strips
    for (const s of [0.5, PL - 0.5]) G.add('stoneLight', new THREE.BoxGeometry(0.5, h(10.9) - h(0), 0.12).translate(s, (h(10.9) + h(0)) / 2, 0.06), FP, true);
    for (const s of ARCH) {
      // arch recess: intrados (half cylinder) and a back wall 0.75 m inside with the door, glazed doors and the fan-lattice tympanum
      const rec = 0.75, back = [];
      G.add('reveal', new THREE.CylinderGeometry(AR, AR, rec, 20, 1, true, 0, Math.PI).rotateX(Math.PI / 2).rotateY(Math.PI).translate(s, ASP, -rec / 2), FP);   // vault of the recess
      for (const sx of [s - AR, s + AR]) G.add('reveal', new THREE.PlaneGeometry(rec, ASP - h(0)).rotateY(sx < s ? Math.PI / 2 : -Math.PI / 2).translate(sx, (ASP + h(0)) / 2, -rec / 2), FP);
      // door (lower leaf area) and tympanum glass, set back
      const dy1 = h(4.5);
      G.add('wood', new THREE.BoxGeometry(AW, dy1 - h(0), 0.2).translate(s, (dy1 + h(0)) / 2, -rec - 0.1), FP);
      decals.push(['door', FP, s, (dy1 + h(0)) / 2, -rec + 0.002, AW - 0.2, dy1 - h(0) - 0.2]);
      const fy0 = dy1, fy1 = ASP + AR;                // tympanum: rectangle + semicircle, textured as one quad (fan tex) clipped by the wall opening
      decals.push(['fan', FP, s, (fy0 + fy1) / 2, -rec + 0.002, AW, fy1 - fy0]);
      // wood mullion rim around the glass
      G.add('wood', new THREE.BoxGeometry(AW + 0.1, 0.18, 0.22).translate(s, dy1, -rec + 0.01), FP);
      // archivolt: moulded ring around the opening
      const ring = new THREE.RingGeometry(AR, AR + 0.5, 24, 1, 0, Math.PI).translate(0, 0, 0.0);
      G.add('stoneLight', new THREE.ExtrudeGeometry(new THREE.Shape([...Array.from({ length: 25 }, (_, i) => [Math.cos(Math.PI * i / 24) * (AR + 0.55), Math.sin(Math.PI * i / 24) * (AR + 0.55)]), ...Array.from({ length: 25 }, (_, i) => [Math.cos(Math.PI * (24 - i) / 24) * AR, Math.sin(Math.PI * (24 - i) / 24) * AR])].map(([x, y]) => new THREE.Vector2(x, y))), { depth: 0.12, bevelEnabled: false }).translate(s, ASP, 0), FP, true);
      for (const sx of [s - AR - 0.275, s + AR + 0.275]) G.add('stoneLight', new THREE.BoxGeometry(0.55, ASP - h(0.3), 0.12).translate(sx, (ASP + h(0.3)) / 2, 0.06), FP, true);
      // carved key band down the inner sides of the jambs
      for (const sx of [s - AR + 0.05, s + AR - 0.05]) decals.push(['key', FP, sx, (ASP + h(0.3)) / 2 - 0.5, 0.135, 0.5, ASP - h(0.3) - 1.0]);
      G.add('stoneLight', new THREE.BoxGeometry(0.55, 0.9, 0.22).translate(s, ASP + AR + 0.25, 0.11), FP, true);          // keystone
      // porch: entablature box on two free columns (and two engaged behind), cornice, a flat top that carries the tympanum sill
      const ph = h(4.4), pw = AW - 0.6, pz = 1.75;
      for (const sx of [s - AR + 0.75, s + AR - 0.75]) {
        G.add('stoneLight', new THREE.CylinderGeometry(0.31, 0.34, ph - h(0.3), 16).translate(sx, (ph + h(0.3)) / 2, pz - 0.35), FP, true);
        G.add('stoneLight', new THREE.BoxGeometry(0.85, 0.28, 0.85).translate(sx, ph - 0.1, pz - 0.35), FP, true);                            // capital abacus
        G.add('stoneLight', new THREE.CylinderGeometry(0.38, 0.38, 0.22, 16).translate(sx, ph - 0.3, pz - 0.35), FP, true);                  // echinus
        G.add('stoneLight', new THREE.BoxGeometry(0.9, 0.3, 0.9).translate(sx, h(0.45), pz - 0.35), FP, true);                              // plinth
        G.add('stoneLight', new THREE.CylinderGeometry(0.22, 0.25, ph - h(0.3), 12).translate(sx, (ph + h(0.3)) / 2, 0.3), FP, true);       // engaged column at the back
      }
      G.add('stoneLight', new THREE.BoxGeometry(pw + 0.9, 0.7, pz + 0.3).translate(s, ph + 0.35, (pz - 0.3) / 2), FP, true);               // entablature
      G.add('stoneLight', new THREE.BoxGeometry(pw + 1.2, 0.18, pz + 0.65).translate(s, ph + 0.79, (pz - 0.3) / 2 + 0.2), FP, true);       // cornice
      G.add('stoneLight', new THREE.BoxGeometry(pw + 1.0, 0.18, pz + 0.55).translate(s, ph + 0.97, (pz - 0.3) / 2 + 0.2), FP, true);       // balcony slab
      for (let i = 0; i < 14; i++) G.add('stoneLight', new THREE.BoxGeometry(0.14, 0.2, 0.12).translate(s - (pw + 0.9) / 2 + 0.2 + i * (pw + 0.5) / 13, ph + 0.6, pz + 0.02), FP, true);   // dentils
      // porch ceiling lamp
      lampsAt.push([s, ph - 0.6, 0.9]);
    }
    // roundels on the end piers and small ones in the piers between arches (ref01/ref08)
    for (const s of [1.05, PL - 1.05]) decals.push(['roundel', FP, s, h(5.9), 0.06, 1.75, 1.75]);
    for (const s of [7.7, 14.3]) decals.push(['roundel', FP, s, h(8.1), 0.05, 0.85, 0.85]);
    // inscription band, rope/leaf moulding and the consoles with carved blocks
    decals.push(['inscr', FP, PL / 2, (FR0 + FR1) / 2, 0.07, PL - 0.8, 0.9]);
    G.add('stoneLight', new THREE.BoxGeometry(PL + 0.7, 0.28, 0.2).translate(PL / 2, FR1 + 0.14, 0.1), FP, true);
    decals.push(['rope', FP, PL / 2, FR1 + 0.42, 0.26, PL + 0.6, 0.34]);
    G.add('stoneLight', new THREE.BoxGeometry(PL + 1.0, 0.18, 0.55).translate(PL / 2, FR1 + 0.7, 0.28), FP, true);
    for (const s of [1.05, 7.7, 14.3, 20.95]) G.add('stoneLight', new THREE.BoxGeometry(0.5, 0.6, 0.4).translate(s, FR1 + 0.85, 0.2), FP, true);
    // attic zone: recessed panelled wall with small windows, set back 0.9 m, up to the eave
    const AZ0 = FR1 + 0.8, AZ1 = h(12.6), az = -0.9;
    G.add('attic', new THREE.PlaneGeometry(PL + 0.4, AZ1 - AZ0).translate(PL / 2, (AZ0 + AZ1) / 2, az), FP);
    G.add('stone', new THREE.BoxGeometry(PL + 0.4, AZ1 - AZ0, 0.9).translate(PL / 2, (AZ0 + AZ1) / 2, az / 2 - 0.2), FP, true);
    for (const s of [4.4, 11.0, 17.6]) { decals.push(['attic', FP, s, (AZ0 + AZ1) / 2, az + 0.01, 0.01, 0.01]); pushWin(FP, s, (AZ0 + AZ1) / 2 - 0.05, az + 0.02, 0.9, 0.7, 'glass2'); }
    // big timber brackets under the eave, one every 2.75 m, and the carved consoles under them
    const prof = [[az, h(12.55)], [2.05, h(12.55)], [2.05, h(12.2)], [1.2, h(11.95)], [0.4, h(11.4)], [az, h(11.0)]];
    for (let s = 0.55; s < PL; s += 2.75) {
      G.add('wood', profileZ(prof, s - 0.18, 0.36), FP);
      G.add('stoneLight', new THREE.BoxGeometry(0.46, 0.55, 0.3).translate(s, h(10.95) + 0.28, 0.1), FP, true);
    }
    // eave: fascia and soffit
    G.add('wood', new THREE.BoxGeometry(PL + 3.6, 0.45, 0.2).translate(PL / 2, h(12.45), 2.1), FP);
    G.add('wood', new THREE.PlaneGeometry(PL + 3.6, 3.0).rotateX(Math.PI / 2).translate(PL / 2, h(12.2), az + 1.5), FP);
  }
  // copper downpipes at the pavilion corners and wing ends; steel railing round the basement areaways of the wings
  for (const [F, s] of [[FP, -0.15], [FP, PL + 0.15], [frame(0, VW, 0, 1), 0.2], [frame(PU1, VW, 0, 1), 15.8], [frame(PU1, VW, 0, 1), 0.2], [frame(0, VW, 0, 1), PU0 - 0.2]]) G.add('copper', new THREE.CylinderGeometry(0.06, 0.06, h(11.2) - gF, 8).translate(s, (h(11.2) + gF) / 2, 0.1), F);
  for (const [u0, u1] of [[0.5, PU0 - 0.3], [PU1 + 0.3, W - 0.5]]) {
    for (let u = u0; u <= u1 + 0.01; u += 1.2) G.add('rail', new THREE.BoxGeometry(0.04, 1.0, 0.04).translate(u, gF + 0.5, VW + 1.1));
    for (const y of [0.45, 1.0]) G.add('rail', new THREE.BoxGeometry(u1 - u0, 0.04, 0.04).translate((u0 + u1) / 2, gF + y, VW + 1.1));
  }
  // ---- stair, podium, cheek walls, forecourt, brick steps down to the road
  {
    const FZ = frame(0, 0, 0, 1);                       // plain axes
    const podZ = VP + 2.55, SW = 7.8, su0 = SC - SW / 2, su1 = SC + SW / 2, TR = 0.42;
    const yb = gF - 1.2;
    G.add('stone', new THREE.BoxGeometry(PL + 0.8, PF - yb, podZ - VP + 0.1).translate(PC, (PF + yb) / 2, (VP + podZ) / 2 - 0.05), null, true);                    // podium
    G.add('stoneLight', new THREE.BoxGeometry(PL + 1.0, 0.3, podZ - VP + 0.3).translate(PC, PF - 0.15, (VP + podZ) / 2 + 0.1), null, true);                        // podium edge slab
    for (let k = 0; k < NST; k++) {                                                                                                                              // stair
      const top = PF - (k + 1) * RISE, z0 = podZ + k * TR;
      G.add('stoneLight', new THREE.BoxGeometry(SW, top - yb, TR + 0.02).translate(SC, (top + yb) / 2, z0 + TR / 2), null, true);
    }
    const zEnd = podZ + NST * TR;
    // cheek walls (stepped top following the flight) with a pedestal on the podium
    for (const [x0, x1] of [[su0 - 0.9, su0], [su1, su1 + 0.9]]) {
      const pts = [[VP, yb], [zEnd, yb], [zEnd, gF + 0.55], [podZ, PF + 0.55 - 0.0], [podZ - 0.3, PF + 1.05], [VP, PF + 1.05]].map(([z, y]) => [z, y]);
      G.add('stone', profileZ(pts, x0, 0.9), null, true);
      G.add('stoneLight', profileZ([[podZ - 0.4, PF + 1.05], [podZ - 0.4, PF + 1.25], [zEnd + 0.1, gF + 0.75], [zEnd + 0.1, gF + 0.55]].map(([z, y]) => [z, y]), x0 - 0.05, 1.0), null, true);   // capping
    }
    for (const lu of [PU0 + 0.9, PU1 - 0.9]) lampsAt.push([lu, PF, podZ - 0.45]);
    // window wells beside the stair in the podium front (basement lights)
    for (const sx of [PU0 + 1.7, PU1 - 1.7]) {
      const F2 = frame(0, 0, 0, 1);
      window(frame(sx - 0.0, podZ + 0.05, 0, 1), 0, PF - 1.5, PF - 0.4, 0.9, { litProb: 0.6 });
    }
    // brick forecourt and the brick steps down to Mining Circle
    const fb = gF - 0.7, fz1 = zEnd + 3.6, bu0 = SC - 9.5, bu1 = SC + 9.5;
    const nB = Math.max(2, Math.min(5, Math.round((gF - gRoad) / 0.14)));
    G.add('court', new THREE.BoxGeometry(bu1 - bu0, 0.7, fz1 - zEnd + 0.4).translate((bu0 + bu1) / 2, gF - 0.35 + 0.02, (zEnd - 0.4 + fz1) / 2), null, true);
    for (let k = 0; k < nB; k++) { const top = gF - (k + 1) * (gF - gRoad) / nB, z0 = fz1 + k * 0.5; G.add('court', new THREE.BoxGeometry(bu1 - bu0, top - fb + 0.7, 0.52).translate((bu0 + bu1) / 2, (top + fb - 0.7) / 2, z0 + 0.25), null, true); }
    // stone kerbs/low walls round the forecourt sides
    for (const [x0] of [[bu0 - 0.25], [bu1]]) G.add('stoneLight', new THREE.BoxGeometry(0.25, 0.4, fz1 - zEnd + 0.5).translate(x0 + 0.125, gF + 0.2, (zEnd + fz1) / 2 + 0.25), null, true);
    lampsAt.push([bu0 - 0.4, gF, fz1 - 1], [bu1 + 0.4, gF, fz1 - 1]);
    // hedges beside the stair (the planted strips in front of the wings)
    for (const [u0, u1] of [[1.5, PU0 - 1.8], [PU1 + 1.8, W - 1.5]]) G.add('plant', new THREE.BoxGeometry(u1 - u0, 0.9, 1.3).translate((u0 + u1) / 2, gF + 0.1, VW + 2.6), null, true);
  }

  // ---------------------------------------------------------------- roofs
  const slopeQuad = (a, b, c, d, key = 'roof') => {
    const A = new V3(...a), B = new V3(...b), C = new V3(...c), D = new V3(...d);
    const uDir = B.clone().sub(A).normalize(), vDir = C.clone().sub(B).normalize();
    G.add(key, planarPoly([A, B, C, D], uDir, vDir, 1));
  };
  // main ring: eaves at EW on all sides, hipped inward at ~22 deg to a flat deck at h(14.2)
  const E0 = { u0: -1.5, u1: W + 1.5, v0: -1.5, v1: VW + 1.7 }, RUN = 7.0, RT = h(14.2);
  const I0 = { u0: E0.u0 + RUN, u1: E0.u1 - RUN, v0: E0.v0 + RUN, v1: E0.v1 - RUN };
  {
    const o = [[E0.u0, E0.v0], [E0.u1, E0.v0], [E0.u1, E0.v1], [E0.u0, E0.v1]], i = [[I0.u0, I0.v0], [I0.u1, I0.v0], [I0.u1, I0.v1], [I0.u0, I0.v1]];
    const pos = [], uv = [], slope = Math.hypot(RUN, RT - EW);
    for (let k = 0; k < 4; k++) {
      const a = o[k], b = o[(k + 1) % 4], c = i[(k + 1) % 4], d = i[k], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const P = [[a[0], EW, a[1]], [b[0], EW, b[1]], [c[0], RT, c[1]], [d[0], RT, d[1]]];
      const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, sx = (p) => (p[0] - a[0]) * dx + (p[2] - a[1]) * dz;
      const Uv = P.map((p, q) => [sx(p), q < 2 ? 0 : slope]);
      for (const q of [0, 2, 1, 0, 3, 2]) { pos.push(...P[q]); uv.push(...Uv[q]); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
    G.add('roof', g);
    G.add('gravel', new THREE.PlaneGeometry(I0.u1 - I0.u0, I0.v1 - I0.v0).rotateX(-Math.PI / 2).translate((I0.u0 + I0.u1) / 2, RT - 0.04, (I0.v0 + I0.v1) / 2));
    // eave course (rolled tiles), fascia and soffit, brackets under the wing eaves
    for (let k = 0; k < 4; k++) {
      const a = o[k], b = o[(k + 1) % 4], L = Math.hypot(b[0] - a[0], b[1] - a[1]), ang = -Math.atan2(b[1] - a[1], b[0] - a[0]);
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      G.add('roof', new THREE.CylinderGeometry(0.12, 0.12, L, 8, 1, true).rotateZ(Math.PI / 2).rotateY(ang).translate(mx, EW + 0.1, mz));
      G.add('wood', new THREE.BoxGeometry(L, 0.34, 0.14).rotateY(ang).translate(mx, EW - 0.15, mz));
    }
    // soffit under the eaves (flat dark underside from the wall out to the eave)
    G.add('wood', new THREE.BoxGeometry(E0.u1 - E0.u0, 0.1, E0.v1 - E0.v0).translate((E0.u0 + E0.u1) / 2, EW - 0.35, (E0.v0 + E0.v1) / 2));
    // wing brackets (front, sides, rear)
    const bp = [[0, h(11.3)], [1.55, h(11.3)], [1.55, h(11.1)], [0.9, h(10.9)], [0.2, h(10.4)], [0, h(10.2)]];
    for (const [F, L, off, n, p] of [[frame(0, VW, 0, 1), PU0, 0, 4, 3.9], [frame(PU1, VW, 0, 1), W - PU1, 0, 4, 3.9], [FE, VW, 0, 14, 3.9], [FWt, VW, 0, 14, 3.9], [FRr, W, 0, 12, 3.9]]) {
      for (let i = 0; i < n; i++) { const s = L / 2 + (i - (n - 1) / 2) * p; G.add('wood', profileZ(bp, s - 0.14, 0.28), F); G.add('stoneLight', new THREE.BoxGeometry(0.4, 0.55, 0.28).translate(s, h(9.75), 0.1), F, true); }
    }
  }
  // barrel-tile cover ribs running up the ring slopes (every 0.36 m), stopping at the hips; hip caps
  {
    const o = [[E0.u0, E0.v0], [E0.u1, E0.v0], [E0.u1, E0.v1], [E0.u0, E0.v1]], up = new V3(0, 1, 0), q = new THREE.Quaternion(), rib = new THREE.BoxGeometry(0.11, 0.09, 1);
    const pitch = Math.atan2(RT - EW, RUN);
    for (let k = 0; k < 4; k++) {
      const a = o[k], b = o[(k + 1) % 4], L = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, ix = -dz, iz = dx;
      const dir = new V3(ix * Math.cos(pitch), Math.sin(pitch), iz * Math.cos(pitch));
      const m0 = new THREE.Matrix4().lookAt(new V3(0, 0, 0), dir, up);
      for (let t = 0.3; t < L - 0.2; t += 0.36) {
        const hz = Math.min(t, L - t, RUN) - 0.1; if (hz < 0.3) continue;
        const len = hz / Math.cos(pitch), c = new V3(a[0] + dx * t + ix * hz / 2, EW + hz * Math.tan(pitch) / 2 + 0.05, a[1] + dz * t + iz * hz / 2);
        G.add('roof', rib, new THREE.Matrix4().compose(c, new THREE.Quaternion().setFromRotationMatrix(m0), new V3(1, 1, len)));
      }
    }
    const cr = [[E0.u0, E0.v0, I0.u0, I0.v0], [E0.u1, E0.v0, I0.u1, I0.v0], [E0.u1, E0.v1, I0.u1, I0.v1], [E0.u0, E0.v1, I0.u0, I0.v1]];
    for (const [ua, va, ub, vb] of cr) {      // hip caps
      const A = new V3(ua, EW + 0.08, va), B = new V3(ub, RT + 0.08, vb), L = A.distanceTo(B);
      const m = new THREE.Matrix4().lookAt(A, B, up).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2)); m.setPosition(A.clone().lerp(B, 0.5));
      G.add('roof', new THREE.CylinderGeometry(0.15, 0.15, L, 8, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), m);
    }
  }
  // central block roof: lower tier, riser, upper tier, skylight (3 bays), back slope; gable end walls with raking cornices
  const RU0 = PU0 - 0.9, RU1 = PU1 + 0.9;
  const prof = [[VP + 2.1, h(12.5)], [55.4, h(14.1)], [55.4, h(14.5)], [41.0, h(17.0)], [24.0, h(14.7)]];
  for (let i = 0; i < prof.length - 1; i++) {
    if (i === 1) continue;
    const [v0, y0] = prof[i], [v1, y1] = prof[i + 1];
    slopeQuad([RU0, y0, v0], [RU1, y0, v0], [RU1, y1, v1], [RU0, y1, v1]);
  }
  G.add('wood', new THREE.BoxGeometry(RU1 - RU0, 0.55, 0.2).translate((RU0 + RU1) / 2, h(14.3), 55.4));                             // riser between the tiers
  G.add('roof', new THREE.CylinderGeometry(0.13, 0.13, RU1 - RU0, 8, 1, true).rotateZ(Math.PI / 2).translate((RU0 + RU1) / 2, h(12.62), VP + 2.1));
  G.add('roof', new THREE.CylinderGeometry(0.13, 0.13, RU1 - RU0, 8, 1, true).rotateZ(Math.PI / 2).translate((RU0 + RU1) / 2, h(14.15), 55.4));
  // gable walls (u = PU0 - 0.5 .. + 0.9 and the east twin): stone above the wing roofs, top follows the tiers
  for (const x0 of [PU0 - 0.5, PU1 - 0.4]) {
    const top = [[VP + 2.0, h(13.6)], [VP + 0.3, h(13.6)], [VP + 0.3, h(15.6)], [56.5, h(15.6)], [55.4, h(15.2)], [41.0, h(17.7)], [24.0, h(15.3)], [24.0, h(11.0)], [VP + 2.0, h(11.0)]];
    G.add('stone', profileZ([[VP + 2.0, h(11.0)], [VP + 2.0, h(13.1)], [VP + 0.3, h(13.1)], [VP + 0.3, h(15.6)], [56.5, h(15.6)], [55.4, h(15.2)], [41.0, h(17.7)], [24.0, h(15.3)], [24.0, h(11.0)]], x0, 0.9), null, true);
    // pier cap at the front end, raking cornice along the top
    G.add('stoneLight', new THREE.BoxGeometry(1.25, 0.3, 1.5).translate(x0 + 0.45, h(15.75), VP + 1.05), null, true);
    G.add('stoneLight', new THREE.BoxGeometry(1.1, 1.2, 1.2).translate(x0 + 0.45, h(14.9), VP + 1.05), null, true);
    const rake = [[56.5, 15.6], [55.4, 15.2], [41.0, 17.7], [24.0, 15.3]];
    for (let i = 0; i < rake.length - 1; i++) {
      const [va, ya] = rake[i], [vb, yb] = rake[i + 1], L = Math.hypot(vb - va, yb - ya), ang = Math.atan2(yb - ya, vb - va);
      G.add('stoneLight', new THREE.BoxGeometry(1.25, 0.28, L).rotateX(-ang).translate(x0 + 0.45, h((ya + yb) / 2) + 0.15, (va + vb) / 2), null, true);
    }
  }
  // skylight: raised glass slab over the upper tier (copper frame, three bays), see ref01
  {
    const a = [50.8, 16.35], b = [43.6, 16.35 + (50.8 - 43.6) * (17.0 - 14.5) / (55.4 - 41.0)], sk = 0.35;
    const lerpY = (v) => 14.5 + (55.4 - v) * (17.0 - 14.5) / (55.4 - 41.0);
    const va = 51.5, vb = 43.4, ya = h(lerpY(va)) + sk, yb2 = h(lerpY(vb)) + sk, ua = PU0 + 0.3, ub = PU1 - 0.3, bays = 3, bw = (ub - ua) / bays;
    const A = new V3(ua, ya, va), B = new V3(ub, ya, va), C = new V3(ub, yb2, vb), D = new V3(ua, yb2, vb);
    G.add('sky', planarPoly([A, B, C, D], new V3(1, 0, 0), C.clone().sub(B).normalize(), 1));
    const slopeLen = Math.hypot(va - vb, yb2 - ya), ang = Math.atan2(yb2 - ya, vb - va);
    for (let i = 0; i <= bays; i++) G.add('copper', new THREE.BoxGeometry(0.16, 0.2, slopeLen).rotateX(-ang).translate(ua + i * bw, (ya + yb2) / 2 + 0.05, (va + vb) / 2));
    for (const [vv, yy] of [[va, ya], [vb, yb2]]) G.add('copper', new THREE.BoxGeometry(ub - ua + 0.3, 0.45, 0.3).translate((ua + ub) / 2, yy - 0.1, vv));
    G.add('copper', new THREE.BoxGeometry(ub - ua, 0.12, 0.12).translate((ua + ub) / 2, (ya + yb2) / 2 + 0.2, (va + vb) / 2));
    for (const x0 of [ua - 0.15, ub - 0.15]) G.add('copper', new THREE.BoxGeometry(0.3, 0.5, slopeLen).rotateX(-ang).translate(x0 + 0.15, (ya + yb2) / 2 - 0.05, (va + vb) / 2));
  }
  // long glazed spine over the hall to the north (gabled glass with copper ribs), hipped at its north end
  {
    const su0 = PC - 2.9, su1 = PC + 2.9, vA = 3.5, vB = 24.2, eaveY = RT - 0.1, ridY = RT + 1.9;
    const mk = (p) => new V3(...p);
    G.add('sky', planarPoly([mk([su0, eaveY, vA + 2.8]), mk([su0, eaveY, vB]), mk([PC, ridY, vB]), mk([PC, ridY, vA + 2.8])], new V3(0, 0, 1), new V3(1, 0.7, 0).normalize(), 1));
    G.add('sky', planarPoly([mk([su1, eaveY, vB]), mk([su1, eaveY, vA + 2.8]), mk([PC, ridY, vA + 2.8]), mk([PC, ridY, vB])], new V3(0, 0, 1), new V3(-1, 0.7, 0).normalize(), 1));
    G.add('sky', planarPoly([mk([su0, eaveY, vA + 2.8]), mk([PC, ridY, vA + 2.8]), mk([PC, ridY, vA + 0.3]), mk([su0 + 1.0, eaveY, vA + 0.3])], new V3(0, 0, 1), new V3(1, 0.7, 0).normalize(), 1));
    const rl = vB - vA - 2.8;
    G.add('copper', new THREE.BoxGeometry(0.2, 0.2, rl + 0.4).translate(PC, ridY + 0.05, (vA + 2.8 + vB) / 2));
    for (const x of [su0, su1]) G.add('copper', new THREE.BoxGeometry(0.3, 0.5, vB - vA - 2.8).translate(x, eaveY + 0.1, (vA + 2.8 + vB) / 2));
    for (let v = vA + 4.3; v < vB; v += 1.5) for (const [x0, x1] of [[su0, PC], [PC, su1]]) G.add('copper', new THREE.BoxGeometry(x1 - x0, 0.08, 0.08).rotateZ(x0 < PC ? 0.5 : -0.5).translate((x0 + x1) / 2, (eaveY + ridY) / 2 + 0.06, v));
    G.add('copper', new THREE.BoxGeometry(su1 - su0 + 0.3, 0.45, 0.3).translate(PC, eaveY, vB));
    // end gable wall (north end of the spine) and the hip
    G.add('stone', new THREE.BoxGeometry(su1 - su0, 1.1, 0.4).translate(PC, eaveY + 0.35, vB + 0.2), null, true);
  }
  // castellated grey penthouses (fume-hood plant) on the deck, like the "Lego" boxes behind the pavilion in ref01
  {
    const bx = [];
    for (let k = 0; k < 6; k++) { bx.push([I0.u0 + 1.3 + (k % 2) * 1.1, 8 + k * 7.0, 5.2, 4.6]); bx.push([I0.u1 - 6.8 - (k % 2) * 1.1, 8 + k * 7.0 + 2, 5.2, 4.6]); }
    for (const [u0, v0, du, dv] of bx) {
      if (v0 > 49 || (u0 + du > PU0 - 0.5 && u0 < PU1 + 0.5 && v0 + dv > 22)) continue;
      const hh = 2.4 + (v0 * 7 % 3) * 0.25;
      G.add('stoneLight', new THREE.BoxGeometry(du, hh, dv).translate(u0 + du / 2, RT + hh / 2 - 0.05, v0 + dv / 2), null, true);
      for (let m = 0; m < 3; m++) for (const vz of [v0 + 0.15, v0 + dv - 0.15]) G.add('stoneLight', new THREE.BoxGeometry(du / 5, 0.5, 0.3).translate(u0 + du * (0.2 + 0.3 * m) + 0.1, RT + hh + 0.15, vz), null, true);
      G.add('stoneLight', new THREE.BoxGeometry(du + 0.2, 0.18, dv + 0.2).translate(u0 + du / 2, RT + hh + 0.0, v0 + dv / 2), null, true);
    }
    G.add('rail', new THREE.CylinderGeometry(0.5, 0.5, 2.5, 10).translate(I0.u0 + 1.2, RT + 1.2, 6.5));            // vent stack
  }
  // wing roofs: small ridge caps on the ring hips
  // ---------------------------------------------------------------- rear additions (2001): metal-clad volume with curtain walls
  {
    const topY = h(10.0), by = baseY(NA.u0, NA.v0, NA.u1, 0) , dep = -NA.v0;
    G.add('metalW', new THREE.BoxGeometry(NA.u1 - NA.u0, topY - by, dep).translate((NA.u0 + NA.u1) / 2, (topY + by) / 2, NA.v0 + dep / 2), null, true);
    G.add('stoneLight', new THREE.BoxGeometry(NA.u1 - NA.u0 + 0.3, 0.3, dep + 0.3).translate((NA.u0 + NA.u1) / 2, topY + 0.15, NA.v0 + dep / 2), null, true);
    G.add('gravel', new THREE.PlaneGeometry(NA.u1 - NA.u0 - 0.4, dep - 0.4).rotateX(-Math.PI / 2).translate((NA.u0 + NA.u1) / 2, topY + 0.34, NA.v0 + dep / 2));
    // curtain-wall panes on the three exposed faces
    const cw = [[frame(NA.u0, NA.v0, 0, -1), NA.u1 - NA.u0], [frame(NA.u1, NA.v0 + dep, 1, 0), dep], [frame(NA.u0, NA.v0, -1, 0), dep]];
    cw[0][0] = frame(NA.u1, NA.v0, 0, -1); cw[2][0] = frame(NA.u0, NA.v0, -1, 0);
    cw[1][0] = frame(NA.u1, 0, 1, 0);
    const gy0 = h(0.8), gy1 = h(8.8);
    [[cw[0][0], cw[0][1], 2.0, cw[0][1] - 2.0], [cw[1][0], dep, 0.8, dep * 0.55], [cw[2][0], dep, 0.8 + dep * 0.4, dep - 0.8 - dep * 0.4]].forEach(([F, L, s0, ww]) => {
      const gm = new THREE.PlaneGeometry(ww, gy1 - gy0).translate(s0 + ww / 2, (gy0 + gy1) / 2, 0.08);
      const g2 = clean(gm); g2.applyMatrix4(F); const uvA = g2.attributes.uv; for (let i = 0; i < uvA.count; i++) uvA.setXY(i, uvA.getX(i) * ww / 1.5, uvA.getY(i) * (gy1 - gy0) / 1.5);
      if (!G.parts.has('ctn')) G.parts.set('ctn', []); G.parts.get('ctn').push(g2);
      for (let s = s0; s <= s0 + ww + 0.01; s += 1.5) G.add('rail', new THREE.BoxGeometry(0.05, gy1 - gy0, 0.14).translate(s, (gy0 + gy1) / 2, 0.14), F);
      for (const y of [gy0, h(4.8), gy1]) G.add('rail', new THREE.BoxGeometry(ww, 0.06, 0.14).translate(s0 + ww / 2, y, 0.14), F);
    });
  }

  // ---------------------------------------------------------------- Memorial Hall interior seen through the arches (brick walls, galleries, hanging globe, dome light)
  {
    const hu0 = PU0 + 0.3, hu1 = PU1 - 0.3, hv0 = 30, hv1 = VP - 0.75, hy0 = PF - 0.05, hy1 = h(10.2);
    const box = new THREE.BoxGeometry(hu1 - hu0, hy1 - hy0, hv1 - hv0); box.translate((hu0 + hu1) / 2, (hy0 + hy1) / 2, (hv0 + hv1) / 2);
    const m = new THREE.Mesh(box, mats.hallWall); m.name = 'mining_hall_walls';
    const uvA = box.attributes.uv; // box faces: use planar mapping by position
    const p = box.attributes.position; for (let i = 0; i < p.count; i++) uvA.setXY(i, (Math.abs(box.attributes.normal.getX(i)) > 0.5 ? p.getZ(i) : p.getX(i)) * 1.0, p.getY(i));
    root.add(m);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(hu1 - hu0, hv1 - hv0).rotateX(-Math.PI / 2).translate((hu0 + hu1) / 2, hy0 + 0.02, (hv0 + hv1) / 2), mats.hallFloor); root.add(fl);
    const gl = new THREE.Mesh(new THREE.SphereGeometry(0.75, 16, 12), mats.globe); gl.position.set(PC, h(5.5), VP - 7); root.add(gl);
    const ch = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 4.5, 4), mats.iron); ch.position.set(PC, h(8.0), VP - 7); root.add(ch);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(6.2, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshBasicMaterial({ color: NIGHT ? 0x2a3550 : 0xcfe3f2, side: THREE.BackSide }));
    dome.scale.y = 0.5; dome.position.set(PC, hy1 - 0.3, 44); root.add(dome);                                                   // skylit dome of Memorial Hall
    const rimR = new THREE.Mesh(new THREE.TorusGeometry(6.2, 0.15, 6, 32).rotateX(Math.PI / 2), mats.iron); rimR.position.set(PC, hy1 - 0.3, 44); root.add(rimR);
    for (const gy of [PF + 4.3, PF + 8.2]) { const gal = new THREE.Mesh(new THREE.BoxGeometry(hu1 - hu0 - 0.1, 0.12, 2.0), mats.rail); gal.position.set(PC, gy, hv0 + 1.1); root.add(gal); }   // back galleries
    if (NIGHT || DUSK) { const pl = new THREE.PointLight(0xffd9a0, NIGHT ? 18 : 8, 22, 1.5); pl.position.set(PC, h(5.5), VP - 5); root.add(pl); }
  }

  // ---------------------------------------------------------------- assemble
  let tris = G.build(mats, root);
  for (const k of Object.keys(winGlass)) if (winGlass[k].length) { const im = instanced(quad, mats[k], winGlass[k], 'mining_' + k); im.receiveShadow = true; root.add(im); tris += 2 * winGlass[k].length; }
  // decals (textured planes with their own UVs)
  {
    const dg = new Map();
    for (const [key, F, s, yc, z, w, hh] of decals) {
      if (key === 'attic') continue;
      if (!dg.has(key)) dg.set(key, []);
      dg.get(key).push(new THREE.Matrix4().multiplyMatrices(F, new THREE.Matrix4().makeTranslation(s, yc, z).multiply(new THREE.Matrix4().makeScale(w, hh, 1))));
    }
    for (const [key, ms] of dg) {
      const mat = key === 'fan' ? mats.fan : key === 'door' ? mats.door : mats[key];
      const im = instanced(quad, mat, ms, 'mining_decal_' + key); im.receiveShadow = true; root.add(im); tris += 2 * ms.length;
    }
  }
  if (lampsAt.length) {
    const lp = lampPost(3.6), lm = lampsAt.filter((l) => l[1] >= PF - 0.5 || true).map(([u, y, v]) => new THREE.Matrix4().makeTranslation(u, y, v));
    const posts = lampsAt.map(([u, y, v]) => new THREE.Matrix4().makeTranslation(u, y, v));
    const lampPosts = posts.slice(lampsAt.findIndex((l) => l[0] === lampsAt[0][0]));
    // posts only for the cheek-wall and forecourt lamps; the porch ones are pendant lanterns
    const post = lampsAt.filter((l) => l[1] >= PF - 0.01 && l[1] <= PF + 0.01 || Math.abs(l[1] - gF) < 0.01).map((l) => new THREE.Matrix4().makeTranslation(l[0], l[1], l[2]));
    if (post.length) {
      const ip = instanced(lp.post, mats.iron, post, 'mining_lamp_posts'); ip.castShadow = true; root.add(ip);
      root.add(instanced(lp.glass, mats.lampGlass, post, 'mining_lamp_glass'));
      tris += (lp.post.attributes.position.count + lp.glass.attributes.position.count) / 3 * post.length;
      if (NIGHT || DUSK) for (const mm of post) { const pl = new THREE.PointLight(0xffc477, NIGHT ? 9 : 4, 12, 1.6); pl.position.setFromMatrixPosition(mm); pl.position.y += 3.6; root.add(pl); }
    }
    const pend = lampsAt.filter((l) => l[1] > PF && l[1] < PF + 4.5 && l[2] < VP + 2).map(([u, y, v]) => new THREE.Matrix4().makeTranslation(u, y, v));
    if (pend.length) { root.add(instanced(new THREE.SphereGeometry(0.22, 10, 8), mats.lampGlass, pend, 'mining_porch_lamps')); if (NIGHT || DUSK) for (const mm of pend) { const pl = new THREE.PointLight(0xffd9a0, NIGHT ? 5 : 2, 9, 1.8); pl.position.setFromMatrixPosition(mm); root.add(pl); } }
  }
  root.updateMatrixWorld(true);
  const ms = Math.round(performance.now() - t0);
  window.__miningInfo = { tris: Math.round(tris), PF, gF, gRoad, ms };
  console.log('[mining opus] triangles ~', Math.round(tris), 'PF', PF.toFixed(2), 'gF', gF.toFixed(2), 'gRoad', gRoad.toFixed(2), 'ms', ms);
  // z-fighting: details lying exactly in the plane of the surface behind them are drawn over it (see ../trees/zbias.js)
  zbias(root, { mining_metalW: 1 });
  return root;
}
