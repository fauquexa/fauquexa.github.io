// Doe Memorial Library (UC Berkeley, John Galen Howard, 1911/1917) — opus model.
// Building frame ("local"): x = u along the north facade towards the east, z = v towards the south (into the building),
// y = absolute world height. Origin = NW corner of the north wing (OSM way 1539315575), rotated 16.28° like the campus grid.
import * as THREE from 'three';
import { Batcher, M, clean, boxUV, planarPoly, corinthianColumn, corinthianCapital, ionicColumn, baluster, lampPost, bench, instanced, lathe } from './lib.js';
import { inscriptionTex, greekKeyTex, reliefTex, sillBandTex, crestingTex, interiorAtlas, envGradient, envNight, plazaTex, rng } from './tex.js?v=2';
import { zbias } from '../trees/zbias.js';

// ------------------------------------------------------------------ frame
const P0 = [-191.6, -42.3];                       // NW corner (world x, z)
const TH = Math.atan2(0.2803, 0.9596);            // 16.28°: local x -> world (cos, -sin)
const UX = [Math.cos(TH), -Math.sin(TH)], VZ = [Math.sin(TH), Math.cos(TH)];
export const toWorld = (u, v) => [P0[0] + UX[0] * u + VZ[0] * v, P0[1] + UX[1] * u + VZ[1] * v];

// ------------------------------------------------------------------ dimensions (m) — see NOTES.md for the sources
const WING_L = 69.2, WING_D = 20.5, C = WING_L / 2;          // north wing (reading room) 69.2 x 20.5
const MB = { u0: 3.5, u1: 65.7, v0: 20.5, v1: 80.2 };          // main body (stacks, loan hall) behind it
const PL = 40.75;                                             // north terrace / ground-floor level
const CB = PL + 5.3;                                          // top of podium = column base level
const COLH = 9.77, CT = CB + COLH;                            // giant Corinthian order
const FRZ = CT + 1.85;                                        // top of architrave+frieze = cornice base
const CORH = 1.40, EAVE = FRZ + CORH;                         // cornice top
const PITCH = 25 * Math.PI / 180;
const WIN = { w: 2.8, y0: CB + 2.65, y1: CB + 8.48 };        // reading-room windows
const PWIN = { w: 2.4, y0: PL + 1.33, y1: PL + 4.15 };       // podium windows
const BAY = 4.73, PAIR = 2.36;
// north facade: column offsets from the centre (measured on ref01/ref03, scaled to the OSM length)
const COLS = [4.73, 7.09, 11.84, 16.55, 21.27, 25.95, 30.68, 33.0];
const WIDE = [9.465, 14.195, 18.91, 23.61, 28.315];          // centres of the wide (window) bays
const FOOT = 33.0;                                            // foundation bottom (below every terrain point around)

// footprint (local) -> world polygon; covers the building and the north terrace with its stairs
const FP_LOCAL = [[-4.5, -29.5], [71.5, -29.5], [71.5, 20.6], [66.1, 20.6], [66.1, 80.7], [3.0, 80.7], [3.0, 20.6], [-4.5, 20.6], [-4.5, -1.5], [-12.5, -1.5], [-12.5, -7.0], [-4.5, -7.0]];
export const footprint = FP_LOCAL.map(([u, v]) => toWorld(u, v));
export const carveLayers = ['zone', 'props', 'site'];
export const carveAboveY = 38.2;
// leftovers of the old Doe roof (3 granite / copper triangles) that stand under the new roof near its west end
export const carveRegions = [{ poly: [[-191, -26], [-181, -26], [-181, -18], [-191, -18]], aboveY: 50.0, layers: ['zone'] }];

// ------------------------------------------------------------------ facade frames (facade coords: s along, y up, t inward)
const RY = { N: 0, S: Math.PI, W: Math.PI / 2, E: -Math.PI / 2 };
function frame(side, ox, oz) { return new THREE.Matrix4().makeRotationY(RY[side]).setPosition(ox, 0, oz); }
const mul = (F, L) => new THREE.Matrix4().multiplyMatrices(F, L);

export async function build(THREE_, ctx) {
  const T = ctx.time || 'day', NIGHT = T === 'night', DUSK = T === 'dusk';
  const root = new THREE.Group(); root.name = 'doe_opus';
  const bldg = new THREE.Group(); bldg.position.set(P0[0], 0, P0[1]); bldg.rotation.y = TH; root.add(bldg);
  const B = new Batcher();
  const R = rng(42);
  const groundAt = (u, v) => { const [x, z] = toWorld(u, v); return ctx.sampleGround(x, z); };

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const tp = (name, rep) => { const t = ctx.texPair(name); for (const k of ['albedo', 'normal']) t[k].repeat.set(rep, rep); return t; };
  const granite = tp('campanile_granite', 1), stoneT = tp('path_light', 1), tile = tp('terracotta_tile', 1), copT = tp('copper_patina', 1), gravel = tp('flat_gravel_roof', 1), pav = tp('plaza_paver', 1), grass = tp('terrain_game_grass', 1);
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const LIFT = NIGHT ? 0 : DUSK ? 0.12 : 0.3;            // bounce-light lift: the lab sun leaves the north facade in shade
  const mats = {
    wall: std({ map: granite.albedo, normalMap: granite.normal, normalScale: new THREE.Vector2(0.5, 0.5), color: 0xffffff, roughness: 0.82, emissive: 0x4a463e, emissiveIntensity: LIFT }),
    stone: std({ map: stoneT.albedo, normalMap: stoneT.normal, normalScale: new THREE.Vector2(0.4, 0.4), color: 0xfbf8f2, roughness: 0.78, emissive: 0x4a463e, emissiveIntensity: LIFT }),
    trim: std({ map: stoneT.albedo, color: 0xf0ece4, roughness: 0.8, emissive: 0x4a463e, emissiveIntensity: LIFT }),
    bronze: std({ color: 0x5e4c2f, metalness: 0.75, roughness: 0.42, envMap: env }),
    door: std({ color: 0x3b3122, metalness: 0.7, roughness: 0.5, envMap: env }),
    glass: std({ color: 0x1d262c, metalness: 0.55, roughness: 0.1, envMap: env, envMapIntensity: 0.9, emissive: NIGHT || DUSK ? 0xffcf96 : 0xffffff, emissiveMap: interiorAtlas(), emissiveIntensity: NIGHT ? 1.5 : DUSK ? 1.15 : 0.05 }),
    copper: std({ map: copT.albedo, normalMap: copT.normal, color: 0x86a597, metalness: 0.3, roughness: 0.6, envMap: env, envMapIntensity: 0.35 }),
    tile: std({ map: tile.albedo, normalMap: tile.normal, color: 0xf0d8cc, roughness: 0.85 }),
    deck: std({ map: gravel.albedo, normalMap: gravel.normal, color: 0xbfbab0, roughness: 0.95 }),
    plaza: std({ map: plazaTex(), roughness: 0.9 }),
    paver: std({ map: pav.albedo, normalMap: pav.normal, color: 0xe9c9bf, roughness: 0.9 }),
    skyglass: std({ color: NIGHT || DUSK ? 0x2e3538 : 0x4d5d62, metalness: 0.6, roughness: 0.18, envMap: env, envMapIntensity: NIGHT || DUSK ? 0.25 : 0.7, emissive: 0xffc070, emissiveIntensity: NIGHT ? 0.45 : DUSK ? 0.4 : 0 }),
    frame: std({ color: 0x6f7472, metalness: 0.7, roughness: 0.35, envMap: env }),
    hedge: std({ color: 0x2c4524, roughness: 1 }),
    lawn: std({ map: grass.albedo, normalMap: grass.normal, color: 0xf2fae6, roughness: 1 }),
    dark: std({ color: 0x24211d, roughness: 0.9 }),
  };
  for (const [k, t] of Object.entries({ wall: 1 / 4.4, stone: 1 / 2.5, trim: 1 / 2.5, tile: 1 / 3.4, copper: 1 / 2, deck: 1 / 6, plaza: 1 / BAY, paver: 1 / 3, lawn: 1 / 4 }))
    for (const map of ['map', 'normalMap']) if (mats[k][map]) mats[k][map].repeat.set(t, t);
  const carved = mats.stone.clone(); carved.side = THREE.DoubleSide;
  const decal = (map, extra = {}) => std({ map, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, ...extra });
  const mInscr = decal(inscriptionTex()), mKey = decal(greekKeyTex()), mRelief = decal(reliefTex()), mSill = decal(sillBandTex());
  const mCrest = std({ map: crestingTex(), color: 0xd8efe6, alphaTest: 0.45, side: THREE.DoubleSide, metalness: 0.3, roughness: 0.55, envMap: env, envMapIntensity: 0.5 });
  const mLampGlass = std({ color: 0xf2e6c0, emissive: 0xffcf7a, emissiveIntensity: NIGHT ? 3.2 : DUSK ? 1.6 : 0.12, roughness: 0.3 });
  const mIron = std({ color: 0x4d7d68, metalness: 0.45, roughness: 0.5, envMap: env, envMapIntensity: 0.4 });

  // decal planes are collected per material (UVs set explicitly)
  const decals = { inscr: [], key: [], relief: [], sill: [] };
  const plane = (list, F, s0, s1, y0, y1, t, uRep = 1) => {
    const g = new THREE.PlaneGeometry(s1 - s0, y1 - y0); g.rotateY(Math.PI);       // facing -t (outwards)
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * uRep);
    g.translate((s0 + s1) / 2, (y0 + y1) / 2, t); g.applyMatrix4(F); list.push(clean(g));
  };

  // polygon facing up (auto-orients the winding)
  const upPoly = (pts, ud, vd, sc = 1) => {
    const n = new THREE.Vector3().subVectors(pts[1], pts[0]).cross(new THREE.Vector3().subVectors(pts[2], pts[0]));
    return planarPoly(n.y >= 0 ? pts : [...pts].reverse(), ud, vd, sc);
  };
  // generic helpers in facade coords
  const fbox = (key, F, s0, s1, y0, y1, t0, t1) => B.add(key, new THREE.BoxGeometry(s1 - s0, y1 - y0, t1 - t0), mul(F, M((s0 + s1) / 2, (y0 + y1) / 2, (t0 + t1) / 2)), { uvScale: 1 });
  // wall slab with rectangular openings: strips between the y-breaks
  function wallOpen(key, F, s0, s1, y0, y1, t0, t1, holes) {
    const ys = [...new Set([y0, y1, ...holes.flatMap((h) => [h[2], h[3]])])].filter((y) => y >= y0 && y <= y1).sort((a, b) => a - b);
    for (let i = 0; i < ys.length - 1; i++) {
      const ya = ys[i], yb = ys[i + 1], ym = (ya + yb) / 2;
      const cut = holes.filter((h) => h[2] < ym && h[3] > ym).sort((a, b) => a[0] - b[0]);
      let s = s0;
      for (const h of cut) { if (h[0] > s + 1e-3) fbox(key, F, s, h[0], ya, yb, t0, t1); s = Math.max(s, h[1]); }
      if (s1 > s + 1e-3) fbox(key, F, s, s1, ya, yb, t0, t1);
    }
  }
  // window: bronze frame grid + glass (atlas cell) recessed at depth t
  function windowUnit(F, s0, s1, y0, y1, t, cols, rows, { transomAt = null } = {}) {
    const w = s1 - s0, h = y1 - y0, fw = 0.1, mw = 0.06;
    fbox('bronze', F, s0, s1, y0, y0 + fw, t - 0.08, t + 0.04); fbox('bronze', F, s0, s1, y1 - fw, y1, t - 0.08, t + 0.04);
    fbox('bronze', F, s0, s0 + fw, y0, y1, t - 0.08, t + 0.04); fbox('bronze', F, s1 - fw, s1, y0, y1, t - 0.08, t + 0.04);
    for (let i = 1; i < cols; i++) { const s = s0 + (w * i) / cols; fbox('bronze', F, s - mw / 2, s + mw / 2, y0, y1, t - 0.06, t + 0.02); }
    const rowYs = transomAt ? transomAt : Array.from({ length: rows - 1 }, (_, i) => y0 + (h * (i + 1)) / rows);
    for (const y of rowYs) fbox('bronze', F, s0, s1, y - mw / 2, y + mw / 2, t - 0.06, t + 0.02);
    const g = new THREE.PlaneGeometry(w, h); g.rotateY(Math.PI);
    const cell = (R() * 8) | 0, cu = cell % 4, cv = (cell / 4) | 0, uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (cu + 0.05 + 0.9 * (1 - uv.getX(i))) / 4, (cv + 0.05 + 0.9 * uv.getY(i)) / 2);
    g.translate((s0 + s1) / 2, (y0 + y1) / 2, t + 0.03);
    B.add('glass', g, F, { uv: false });
  }
  // cornice (extruded profile) along s in [s0, s1], base y at FRZ, front face of the frieze at tf
  const corniceShape = (() => {
    const p = [[0, 0], [0.07, 0], [0.07, 0.08], [0.17, 0.12], [0.17, 0.32], [0.25, 0.36], [0.25, 0.68], [0.95, 0.68], [0.95, 1.0], [1.0, 1.03], [1.0, 1.08], [1.05, 1.1], [1.12, 1.22], [1.16, 1.32], [1.16, CORH], [-1.4, CORH], [-1.4, 0]];
    const s = new THREE.Shape(); s.moveTo(p[0][0], p[0][1]); for (const q of p.slice(1)) s.lineTo(q[0], q[1]); s.closePath(); return s;
  })();
  const CORNICE_GEO = new THREE.ExtrudeGeometry(corniceShape, { depth: 1, bevelEnabled: false });
  // profile X = outward, Y = up, Z = along -> facade (s = Z, y = Y, t = -X)
  const PROF = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0));
  const modTiles = [], dentTiles = [], crestTiles = [];
  function cornice(F, s0, s1, y, tf, { crest = true, slope = 0 } = {}) {
    const L = s1 - s0;
    const g = CORNICE_GEO.clone().applyMatrix4(new THREE.Matrix4().makeScale(1, 1, L)).applyMatrix4(PROF);
    const Lm = new THREE.Matrix4().makeTranslation(s0, y, tf);
    if (slope) Lm.multiply(new THREE.Matrix4().makeRotationZ(slope));
    B.add('trim', g, mul(F, Lm), { uvScale: 1 / 1.5 });
    const n = Math.floor(L / 0.56);
    for (let i = 0; i < n; i++) {
      const s = (i + 0.5) * (L / n);
      const loc = (ds, dy, dt) => mul(F, Lm.clone().multiply(M(s + ds, dy, dt)));
      modTiles.push(loc(0, 0.53, -0.58));
      dentTiles.push(loc(-0.14, 0.22, -0.2), loc(0.14, 0.22, -0.2));
    }
    if (crest) {
      const cg = new THREE.PlaneGeometry(L, 0.55); cg.rotateY(Math.PI);
      const uv = cg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, (1 - uv.getX(i)) * L / 1.1);
      cg.translate(L / 2, CORH + 0.27, -1.0);
      crestTiles.push(clean(cg.applyMatrix4(mul(F, Lm))));
    }
  }

  const colMats = [];   // Corinthian columns (building-local matrices)
  const pilCaps = [];   // pilaster capitals
  const ionicMats = [];

  // ================================================================ NORTH WING
  const FN = frame('N', 0, 0);
  // ---- podium (ground floor) with windows and the entrance
  const pHoles = [];
  for (const o of WIDE) for (const sg of [-1, 1]) pHoles.push([C + sg * o - PWIN.w / 2, C + sg * o + PWIN.w / 2, PWIN.y0, PWIN.y1]);
  pHoles.push([C - 1.64, C + 1.64, PL, PL + 4.05]);                                   // entrance door
  for (const sg of [-1, 1]) pHoles.push([C + sg * 3.15 - 0.45, C + sg * 3.15 + 0.45, PL + 0.3, PL + 4.0]);
  wallOpen('wall', FN, 0, WING_L, FOOT, CB - 0.4, 0, 0.6, pHoles);
  for (const h of pHoles) {
    if (h[1] - h[0] > 3) continue;
    const narrow = h[1] - h[0] < 1.2;
    windowUnit(FN, h[0], h[1], h[2], h[3], 0.4, narrow ? 1 : 2, narrow ? 3 : 2, { transomAt: narrow ? null : [h[3] - 0.75] });
    fbox('wall', FN, h[0], h[1], h[2] - 0.08, h[2], -0.05, 0.4);                       // sill
  }
  fbox('trim', FN, -0.06, WING_L + 0.06, PL - 0.3, PL + 0.5, -0.07, 0.6);              // base course
  fbox('trim', FN, -0.2, WING_L + 0.2, CB - 0.4, CB, -0.22, 0.6);                      // podium string course
  fbox('trim', FN, -0.1, WING_L + 0.1, CB - 0.55, CB - 0.4, -0.1, 0.6);
  // entrance: bronze doors, transom grille, carved surround with consoles and copper canopy
  fbox('door', FN, C - 1.64, C + 1.64, PL, PL + 3.3, 0.45, 0.6);
  fbox('bronze', FN, C - 1.64, C + 1.64, PL + 3.3, PL + 4.05, 0.42, 0.6);
  for (const sg of [-1, 1]) {
    fbox('stone', FN, C + sg * 2.0 - 0.36, C + sg * 2.0 + 0.36, PL, CB + 1.9, -0.18, 0.6);     // jamb pilasters
    fbox('stone', FN, C + sg * 2.0 - 0.3, C + sg * 2.0 + 0.3, CB + 0.6, CB + 1.85, -0.5, -0.18); // consoles
  }
  fbox('stone', FN, C - 1.64, C + 1.64, PL + 4.05, CB + 1.9, 0.1, 0.6);                // panel above the door
  fbox('copper', FN, C - 2.75, C + 2.75, CB + 1.9, CB + 2.35, -0.75, 1.5);             // copper canopy
  // ---- upper wall (reading room) with the big windows
  const uHoles = [];
  for (const o of WIDE) for (const sg of [-1, 1]) uHoles.push([C + sg * o - WIN.w / 2, C + sg * o + WIN.w / 2, WIN.y0, WIN.y1]);
  uHoles.push([C - 3.85, C + 3.85, WIN.y0, WIN.y1]);
  wallOpen('wall', FN, 1.5, WING_L - 1.5, CB, CT, 1.5, 2.1, uHoles);
  for (const h of uHoles) {
    const wide = h[1] - h[0] > 4;
    windowUnit(FN, h[0], h[1], h[2], h[3], 1.95, wide ? 6 : 3, 3);
    fbox('stone', FN, h[0] - 0.12, h[1] + 0.12, h[2] - 0.14, h[2], 1.32, 1.95);       // sill
    fbox('stone', FN, h[0] - 0.2, h[0], h[2], h[3] + 0.2, 1.42, 1.5); fbox('stone', FN, h[1], h[1] + 0.2, h[2], h[3] + 0.2, 1.42, 1.5); // architrave surround
    fbox('stone', FN, h[0] - 0.2, h[1] + 0.2, h[3], h[3] + 0.2, 1.42, 1.5);
    plane(decals.sill, FN, h[0], h[1], CB + 1.85, CB + 2.3, 1.48, (h[1] - h[0]) / 3.6);
  }
  plane(decals.key, FN, 1.5, WING_L - 1.5, CB + 8.83, CB + 9.63, 1.47, (WING_L - 3) / 6.4);
  for (const sg of [-1, 1]) for (const o of [5.91, 31.84]) plane(decals.relief, FN, C + sg * o - 0.3, C + sg * o + 0.3, CB + 3.0, CB + 7.9, 1.47);
  for (const sg of [-1, 1]) ionicMats.push(mul(FN, M(C + sg * 2.03, WIN.y0, 1.15)));
  fbox('stone', FN, C - 3.85, C + 3.85, WIN.y1 - 0.02, WIN.y1 + 0.18, 1.0, 1.95);         // lintel over the Ionic pair
  for (const o of COLS) for (const sg of [-1, 1]) colMats.push(mul(FN, M(C + sg * o, CB, 0.85)));
  // ---- entablature, inscription, cornice
  fbox('stone', FN, 0.3, WING_L - 0.3, CT, FRZ, 0.3, 2.1);
  fbox('stone', FN, 0.3, WING_L - 0.3, CT, CT + 0.12, 0.24, 0.3);
  plane(decals.inscr, FN, C - 7.1, C + 7.1, CT + 0.15, FRZ - 0.1, 0.22);
  fbox('stone', FN, C - 7.25, C + 7.25, CT + 0.08, FRZ - 0.02, 0.24, 0.3);
  cornice(FN, -0.85, WING_L + 0.85, FRZ, 0.3);

  // ================================================================ WING ENDS (pedimented, giant arched window)
  const RIDGE_V = 10.4, RIDGE_Y = EAVE + (RIDGE_V + 0.85) * Math.tan(PITCH);
  for (const side of ['W', 'E']) {
    // facade frame: s runs from the south end (v = WING_D) to the north corner (v = 0) for W, the other way for E
    const F = side === 'W' ? frame('W', 0, WING_D) : frame('E', WING_L, 0);
    const sOfV = (v) => (side === 'W' ? WING_D - v : v);
    const sc = sOfV(RIDGE_V), L = WING_D;
    const holes = [[sc - 1.6, sc + 1.6, PL + 1.33, PL + 4.15], [sc - 6.4 - 0.9, sc - 6.4 + 0.9, PL + 1.33, PL + 4.15], [sc + 6.4 - 0.9, sc + 6.4 + 0.9, PL + 1.33, PL + 4.15]];
    wallOpen('wall', F, 0, L, FOOT, CB - 0.4, 0, 0.6, holes);
    for (const h of holes) { windowUnit(F, h[0], h[1], h[2], h[3], 0.4, 2, 2, { transomAt: [h[3] - 0.75] }); fbox('wall', F, h[0], h[1], h[2] - 0.08, h[2], -0.05, 0.4); }
    fbox('trim', F, -0.06, L, PL - 0.3, PL + 0.5, -0.07, 0.6);
    fbox('trim', F, -0.2, L, CB - 0.4, CB, -0.22, 0.6);
    fbox('trim', F, -0.1, L, CB - 0.55, CB - 0.4, -0.1, 0.6);
    // upper wall with the arched opening (extruded shape with a hole)
    const ri = 3.3, ro = 4.15, spring = FRZ - 0.05 - ro, sill = CB + 0.9;
    const s0 = side === 'W' ? 0 : 1.5, s1 = side === 'W' ? L - 1.5 : L;
    const sh = new THREE.Shape(); sh.moveTo(s0, CB); sh.lineTo(s1, CB); sh.lineTo(s1, FRZ); sh.lineTo(s0, FRZ); sh.closePath();
    const hole = new THREE.Path(); hole.moveTo(sc - ri, sill); hole.lineTo(sc + ri, sill); hole.lineTo(sc + ri, spring); hole.absarc(sc, spring, ri, 0, Math.PI, false); hole.lineTo(sc - ri, sill);
    sh.holes.push(hole);
    const wg = new THREE.ExtrudeGeometry(sh, { depth: 0.6, bevelEnabled: false, curveSegments: 24 }).translate(0, 0, 1.5);
    B.add('wall', wg, F);
    // archivolt (projecting moulded ring) with rosettes and a keystone
    const ring = new THREE.Shape(); ring.absarc(0, 0, ro, 0, Math.PI, false); ring.lineTo(-ri, 0); ring.absarc(0, 0, ri, Math.PI, 0, true); ring.closePath();
    B.add('stone', new THREE.ExtrudeGeometry(ring, { depth: 0.35, bevelEnabled: false, curveSegments: 28 }), mul(F, M(sc, spring, 1.15)), { uvScale: 0.5 });
    for (const sg of [-1, 1]) fbox('stone', F, sc + sg * (ri + ro) / 2 - (ro - ri) / 2, sc + sg * (ri + ro) / 2 + (ro - ri) / 2, sill - 0.2, spring, 1.15, 1.5);
    fbox('stone', F, sc - 0.45, sc + 0.45, spring + ri - 0.1, spring + ro + 0.15, 1.0, 1.5);
    for (let k = 1; k < 9; k++) { const a = (k / 9) * Math.PI; if (k === 4.5) continue; decals.rosette = decals.rosette || []; decals.rosette.push(mul(F, M(sc + Math.cos(a) * (ri + ro) / 2, spring + Math.sin(a) * (ri + ro) / 2, 1.12))); }
    // arched window: grid with radial muntins in the lunette
    windowUnit(F, sc - ri, sc + ri, sill, spring, 1.95, 4, 5);
    const lun = new THREE.CircleGeometry(ri, 24, 0, Math.PI); lun.rotateY(Math.PI);
    const luv = lun.attributes.uv; for (let i = 0; i < luv.count; i++) luv.setXY(i, 0.05 + 0.2 * luv.getX(i), 0.6 + 0.35 * luv.getY(i));
    B.add('glass', lun.translate(sc, spring, 1.98), F, { uv: false });
    for (let k = 1; k < 4; k++) { const a = (k / 4) * Math.PI; B.add('bronze', new THREE.BoxGeometry(ri, 0.06, 0.08).translate(ri / 2, 0, 0).rotateZ(a), mul(F, M(sc, spring, 1.92))); }
    B.add('bronze', new THREE.TorusGeometry(ri - 0.05, 0.06, 4, 24, Math.PI), mul(F, M(sc, spring, 1.92)));
    B.add('bronze', new THREE.TorusGeometry(ri * 0.55, 0.04, 4, 18, Math.PI), mul(F, M(sc, spring, 1.92)));
    // balcony under the arch
    fbox('stone', F, sc - ri - 0.3, sc + ri + 0.3, CB, CB + 0.15, -0.3, 1.6);
    fbox('stone', F, sc - ri - 0.3, sc + ri + 0.3, CB + 0.85, CB + 0.98, -0.25, 0.1);
    decals.balEnd = decals.balEnd || []; for (let s = sc - ri; s <= sc + ri + 1e-3; s += 0.3) decals.balEnd.push(mul(F, M(s, CB + 0.15, -0.08, 0, 1, 0.7 / 0.62, 1)));
    // columns in pairs, relief panels, greek key
    for (const o of [-7.4, -5.1, 5.1, 7.4]) colMats.push(mul(F, M(sc + o, CB, 0.85)));
    for (const o of [-6.25, 6.25]) plane(decals.relief, F, sc + o - 0.3, sc + o + 0.3, CB + 3.0, CB + 7.9, 1.47);
    plane(decals.key, F, s0, sc - ro - 0.1, CB + 8.83, CB + 9.63, 1.47, (sc - ro - s0) / 6.4);
    plane(decals.key, F, sc + ro + 0.1, s1, CB + 8.83, CB + 9.63, 1.47, (s1 - sc - ro) / 6.4);
    // entablature (interrupted by the archivolt), cornice, pediment
    const e0 = side === 'W' ? 0 : 0.3, e1 = side === 'W' ? L - 0.3 : L;
    fbox('stone', F, e0, sc - ro, CT, FRZ, 0.3, 1.5); fbox('stone', F, sc + ro, e1, CT, FRZ, 0.3, 1.5);
    cornice(F, side === 'W' ? -0.4 : -0.85, side === 'W' ? L + 0.85 : L + 0.4, FRZ, 0.3, { crest: false });
    // tympanum
    const half = (L - 0.3) / 2 + 0.85, base0 = sc - half, base1 = sc + half;
    const tri = new THREE.Shape(); tri.moveTo(sc - half + 0.6, EAVE); tri.lineTo(sc + half - 0.6, EAVE); tri.lineTo(sc, RIDGE_Y - 0.5); tri.closePath();
    B.add('wall', new THREE.ExtrudeGeometry(tri, { depth: 1.2, bevelEnabled: false }).translate(0, 0, 0.45), F, { uvScale: 1 });
    // raking cornices (same profile, rotated to the roof pitch)
    const rl = half / Math.cos(PITCH);
    cornice(F, base0, base0 + rl, EAVE - CORH * 0.55, 0.3, { slope: PITCH, crest: true });
    cornice(F, sc, sc + rl, EAVE - CORH * 0.55 + half * Math.tan(PITCH), 0.3, { slope: -PITCH, crest: true });
    // acroteria (apex and corners)
    decals.acro = decals.acro || [];
    decals.acro.push(mul(F, M(sc, RIDGE_Y + 0.5, -0.4, 0, 1.3, 1.3, 1.3)), mul(F, M(base0 + 0.2, EAVE + 0.3, -0.4)), mul(F, M(base1 - 0.2, EAVE + 0.3, -0.4)));
  }

  // ---- north-wing roof: gable with copper ridge, three skylight monitors per slope, pine-cone finial
  {
    const ev = -0.85, sv = WING_D + 0.85, ue0 = -1.25, ue1 = WING_L + 1.25;
    const V3 = (u, y, v) => new THREE.Vector3(u, y, v);
    const N1 = [V3(ue0, EAVE, ev), V3(ue1, EAVE, ev), V3(ue1, RIDGE_Y, RIDGE_V), V3(ue0, RIDGE_Y, RIDGE_V)];
    const slopeN = new THREE.Vector3(0, Math.sin(PITCH), Math.cos(PITCH));
    B.add('tile', upPoly([N1[0], N1[3], N1[2], N1[1]], new THREE.Vector3(1, 0, 0), slopeN, 1), null, { uv: false });
    const S1 = [V3(ue0, EAVE, sv), V3(ue1, EAVE, sv), V3(ue1, RIDGE_Y, RIDGE_V), V3(ue0, RIDGE_Y, RIDGE_V)];
    B.add('tile', upPoly([S1[0], S1[1], S1[2], S1[3]], new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, Math.sin(PITCH), -Math.cos(PITCH)), 1), null, { uv: false });
    B.add('copper', new THREE.BoxGeometry(ue1 - ue0, 0.28, 0.5), M(C, RIDGE_Y + 0.06, RIDGE_V), { uvScale: 0.5 });
    // underside soffit of the overhang closes the gaps
    B.box('stone', ue0, EAVE - 0.05, ev, ue1, EAVE, sv);
    // skylight monitors (glass panels with copper curbs & bars) on both slopes
    for (const [cu, len] of [[C - 17.6, 14.0], [C, 9.5], [C + 17.6, 14.0]]) for (const sg of [-1, 1]) {
      const d0 = 7.4, d1 = 11.9, dm = (d0 + d1) / 2, slopeLen = d1 - d0, lift = 0.55;
      const ve = sg < 0 ? ev : sv, mid = new THREE.Vector3(cu, EAVE + dm * Math.sin(PITCH) + lift / 2, ve - sg * dm * Math.cos(PITCH));
      const rot = sg < 0 ? -PITCH : PITCH;
      const Mm = M(mid.x, mid.y, mid.z, 0, 1, 1, 1, rot);
      B.add('copper', new THREE.BoxGeometry(len + 0.4, lift, slopeLen + 0.3), Mm, { uvScale: 0.5 });
      const gpl = new THREE.PlaneGeometry(len, slopeLen).rotateX(-Math.PI / 2);
      B.add('skyglass', gpl, mul(Mm, M(0, lift / 2 + 0.06, 0)), { uv: false });
      const nb = Math.round(len / 1.15);
      for (let i = 0; i <= nb; i++) B.add('copper', new THREE.BoxGeometry(0.09, 0.1, slopeLen + 0.1), mul(Mm, M(-len / 2 + (len * i) / nb, lift / 2 + 0.05, 0)), { uvScale: 0.5 });
      B.add('copper', new THREE.BoxGeometry(len + 0.5, 0.16, 0.3), mul(Mm, M(0, lift / 2 + 0.06, -sg * (slopeLen / 2 + 0.1) * -1)), { uvScale: 0.5 });
    }
    decals.finial = [M(C, RIDGE_Y + 0.15, RIDGE_V)];
  }
  // back (south) face of the north wing where it is not covered by the main body + the wing's solid core
  for (const [a, b] of [[0, MB.u0], [MB.u1, WING_L]]) fbox('wall', frame('S', WING_L, WING_D), WING_L - b, WING_L - a, FOOT, FRZ, 0, 0.6);
  B.box('wall', 2.15, FOOT, 2.15, WING_L - 2.15, FRZ, WING_D - 0.3);

  // ================================================================ MAIN BODY (stacks / loan hall) — giant pilaster order
  function pilasterFacade(F, L, { skipWindows = false } = {}) {
    const n = Math.max(1, Math.round((L - 3.2) / BAY)), corner = (L - n * BAY) / 2;
    const bounds = Array.from({ length: n + 1 }, (_, i) => corner + i * BAY);
    const centers = bounds.slice(0, -1).map((b) => b + BAY / 2);
    const pH = skipWindows ? [] : centers.map((c) => [c - PWIN.w / 2, c + PWIN.w / 2, PWIN.y0, PWIN.y1]);
    wallOpen('wall', F, 0, L, FOOT, CB - 0.4, 0, 0.6, pH);
    for (const h of pH) { windowUnit(F, h[0], h[1], h[2], h[3], 0.4, 2, 2, { transomAt: [h[3] - 0.75] }); fbox('wall', F, h[0], h[1], h[2] - 0.08, h[2], -0.05, 0.4); }
    fbox('trim', F, -0.06, L + 0.06, PL - 0.3, PL + 0.5, -0.07, 0.6);
    fbox('trim', F, -0.2, L + 0.2, CB - 0.4, CB, -0.22, 0.6);
    fbox('trim', F, -0.1, L + 0.1, CB - 0.55, CB - 0.4, -0.1, 0.6);
    const uH = skipWindows ? [] : centers.map((c) => [c - 2.5 / 2, c + 2.5 / 2, WIN.y0, WIN.y1]);
    wallOpen('wall', F, 0, L, CB, CT, 0.6, 1.2, uH);
    for (const h of uH) {
      windowUnit(F, h[0], h[1], h[2], h[3], 1.05, 3, 3);
      fbox('stone', F, h[0] - 0.12, h[1] + 0.12, h[2] - 0.14, h[2], 0.45, 1.05);
      plane(decals.sill, F, h[0], h[1], CB + 1.85, CB + 2.3, 0.58, (h[1] - h[0]) / 3.6);
    }
    for (const b of bounds) {                                    // fluted-looking pilasters with capitals
      fbox('stone', F, b - 0.55, b + 0.55, CB, CB + 0.55, 0.12, 0.6);
      fbox('stone', F, b - 0.48, b + 0.48, CB + 0.55, CT - 1.2, 0.25, 0.6);
      for (const d of [-0.3, -0.1, 0.1, 0.3]) fbox('trim', F, b + d - 0.04, b + d + 0.04, CB + 0.7, CT - 1.35, 0.22, 0.25);
      pilCaps.push(mul(F, M(b, CT - 1.22, 0.55, 0, 0.92, 1, 0.42)));
    }
    plane(decals.key, F, 0, L, CB + 8.83, CB + 9.63, 0.58, L / 6.4);
    fbox('stone', F, -0.15, L + 0.15, CT, FRZ, 0.15, 1.3);
    cornice(F, -1.0, L + 1.0, FRZ, 0.15);
  }
  pilasterFacade(frame('W', MB.u0, MB.v1), MB.v1 - MB.v0);
  pilasterFacade(frame('S', MB.u1, MB.v1), MB.u1 - MB.u0);
  pilasterFacade(frame('E', MB.u1, MB.v0), MB.v1 - MB.v0);   // east: windows above Bancroft's low link (Campanile photo c21) and in the light wells
  B.box('wall', MB.u0 + 1.25, FOOT, MB.v0 - 0.2, MB.u1 - 1.25, FRZ, MB.v1 - 1.25);
  // main-body roof: tiled hip band around a flat deck, with the big copper hipped lantern over the centre
  {
    const out = 1.0, deckIn = 17.5, deckY = EAVE + deckIn * Math.tan(18 * Math.PI / 180);
    const e = { u0: MB.u0 - out, u1: MB.u1 + out, v0: MB.v0 + 0.3, v1: MB.v1 + out };
    const d = { u0: e.u0 + deckIn, u1: e.u1 - deckIn, v0: e.v0 + deckIn, v1: e.v1 - deckIn };
    const V3 = (u, y, v) => new THREE.Vector3(u, y, v);
    const quads = [
      [[V3(e.u0, EAVE, e.v1), V3(e.u1, EAVE, e.v1), V3(d.u1, deckY, d.v1), V3(d.u0, deckY, d.v1)], new THREE.Vector3(1, 0, 0)],   // south
      [[V3(e.u1, EAVE, e.v0), V3(e.u0, EAVE, e.v0), V3(d.u0, deckY, d.v0), V3(d.u1, deckY, d.v0)], new THREE.Vector3(1, 0, 0)],   // north
      [[V3(e.u0, EAVE, e.v0), V3(e.u0, EAVE, e.v1), V3(d.u0, deckY, d.v1), V3(d.u0, deckY, d.v0)], new THREE.Vector3(0, 0, 1)],   // west
      [[V3(e.u1, EAVE, e.v1), V3(e.u1, EAVE, e.v0), V3(d.u1, deckY, d.v0), V3(d.u1, deckY, d.v1)], new THREE.Vector3(0, 0, 1)],   // east
    ];
    for (const [q, ud] of quads) {
      const n = new THREE.Vector3().subVectors(q[1], q[0]).cross(new THREE.Vector3().subVectors(q[3], q[0])).normalize();
      const vd = new THREE.Vector3().crossVectors(n, ud).normalize();
      B.add('tile', upPoly(q, ud, vd, 1), null, { uv: false });
    }
    B.box('deck', d.u0, deckY - 0.6, d.v0, d.u1, deckY, d.v1);
    B.box('stone', e.u0, EAVE - 0.05, e.v0, e.u1, EAVE, e.v1);
    // central copper lantern (Doe Core skylight)
    const lc = { u: C, v: (MB.v0 + MB.v1) / 2 + 2, h: 9.0 };
    B.box('wall', lc.u - lc.h, deckY, lc.v - lc.h, lc.u + lc.h, deckY + 1.0, lc.v + lc.h);
    const lp = 17 * Math.PI / 180, ly = deckY + 1.0, top = ly + (lc.h - 1.2) * Math.tan(lp);
    const L4 = [[lc.u - lc.h - 0.4, lc.v - lc.h - 0.4], [lc.u + lc.h + 0.4, lc.v - lc.h - 0.4], [lc.u + lc.h + 0.4, lc.v + lc.h + 0.4], [lc.u - lc.h - 0.4, lc.v + lc.h + 0.4]];
    const I4 = [[lc.u - 1.2, lc.v - 1.2], [lc.u + 1.2, lc.v - 1.2], [lc.u + 1.2, lc.v + 1.2], [lc.u - 1.2, lc.v + 1.2]];
    for (let k = 0; k < 4; k++) {
      const a = L4[k], b = L4[(k + 1) % 4], c = I4[(k + 1) % 4], dd = I4[k];
      const q = [V3(a[0], ly, a[1]), V3(b[0], ly, b[1]), V3(c[0], top, c[1]), V3(dd[0], top, dd[1])];
      const ud = new THREE.Vector3().subVectors(q[1], q[0]).normalize();
      const n = new THREE.Vector3().subVectors(q[1], q[0]).cross(new THREE.Vector3().subVectors(q[3], q[0])).normalize();
      B.add('copper', upPoly(q, ud, new THREE.Vector3().crossVectors(n, ud).normalize(), 0.5), null, { uv: false });
    }
    B.box('copper', lc.u - 1.25, top - 0.05, lc.v - 1.25, lc.u + 1.25, top + 0.6, lc.v + 1.25);
    decals.finial.push(M(lc.u, top + 0.6, lc.v, 0, 0.8, 0.8, 0.8));
    // roof vents / stair housings seen in the 2009 dusk photo
    for (const [u, v] of [[C - 15, MB.v0 + 13], [C + 2, MB.v0 + 11], [C + 18, MB.v1 - 14]]) B.box('wall', u - 1.6, EAVE, v - 1.6, u + 1.6, deckY + 1.2, v + 1.6);
  }

  // ================================================================ NORTH TERRACE — layout after OSM (Doe terrace ways):
  // upper plaza at PL (v 0..-11.3), skylight band one flight lower (v -11.3..-19.4) with the four Gardner Stacks skylight
  // pavilions, curved entrance stairs: apron -> 4 steps -> landing -> 5 steps -> lower plaza with curved bench wall (v -28).
  const TV = -11.3, BANDV = -19.4, rise = 0.145;   // (was 0.155: the lower terrace levels are 4 cm higher so they do not z-fight with the terrain, which lies at the old level)
  const MID = PL - 4 * rise, LOW = MID - 5 * 0.16;
  const MIDT = MID + 0.03;   // top of the skylight band, the 4th step and the landing: 3 cm over the terrain GLB under the east end of the band (its surface lay within 1 cm of the old MID top, z-fighting from the plaza)
  const lawnY = Math.min(groundAt(C, -31), LOW - 0.35);
  const AHW = 6.65, SC = 3.1;                          // apron half-width (u 27.95..41.25); centre of the stair arcs (v)
  const V3 = (u, y, v) => new THREE.Vector3(u, y, v);
  // annular sector around (C, cv) clipped to |u-C|<hw; inner edge = arc rIn or the straight line v = vLine
  function sector(key, rIn, rOut, hwIn, hwOut, y0, y1, { vLine = null, cv = SC } = {}) {
    const pts = [], seg = 24;
    const aO = Math.asin(Math.min(1, hwOut / rOut));
    for (let i = 0; i <= seg; i++) { const a = -aO + (2 * aO * i) / seg; pts.push([C + Math.sin(a) * rOut, -(cv - Math.cos(a) * rOut)]); }
    if (vLine !== null) { pts.push([C + hwIn, -vLine]); pts.push([C - hwIn, -vLine]); }
    else {
      const aI = Math.asin(Math.min(1, hwIn / rIn));
      for (let i = seg; i >= 0; i--) { const a = -aI + (2 * aI * i) / seg; pts.push([C + Math.sin(a) * rIn, -(cv - Math.cos(a) * rIn)]); }
    }
    const sh = new THREE.Shape(); sh.moveTo(...pts[0]); for (const q of pts.slice(1)) sh.lineTo(...q); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: y1 - y0, bevelEnabled: false, curveSegments: 4 });
    g.rotateX(-Math.PI / 2).translate(0, y0, 0);
    B.add(key, g, null, { uvScale: 0.5 });
  }
  // upper plaza (brick basket weave) and its retaining wall
  B.box('wall', 0, FOOT + 2, TV, WING_L, PL - 0.05, 0);
  B.box('plaza', 0, PL - 0.05, TV, WING_L, PL, 0);
  B.box('trim', 0, PL - 0.05, TV - 0.12, C - AHW, PL + 0.08, TV + 0.25); B.box('trim', C + AHW, PL - 0.05, TV - 0.12, WING_L, PL + 0.08, TV + 0.25);
  B.box('stone', C - AHW, PL - 0.05, TV, C + AHW, PL + 0.005, -0.2);           // concrete entrance apron
  // low juniper strip along the podium base (ref12), interrupted by the entrance
  B.box('hedge', 0.4, PL, -1.0, C - AHW, PL + 0.5, -0.05); B.box('hedge', C + AHW, PL, -1.0, WING_L - 0.4, PL + 0.5, -0.05);
  sector('stone', 0, 20.0, AHW, AHW, FOOT + 2, PL + 0.005, { vLine: TV });
  // skylight band (one flight down) and its north retaining wall
  B.box('wall', 0, FOOT + 2, BANDV, WING_L, MID - 0.05, TV);
  B.box('paver', 0, MID - 0.05, BANDV, WING_L, MIDT, TV);
  B.box('trim', 0, MID - 0.05, BANDV - 0.15, C - 10.9, MID + 0.1, BANDV + 0.2); B.box('trim', C + 10.9, MID - 0.05, BANDV - 0.15, WING_L, MID + 0.1, BANDV + 0.2);
  // cheek walls of the apron
  for (const sg of [-1, 1]) { const x = C + sg * AHW; B.box('trim', Math.min(x, x + sg * 0.35), MID - 0.05, -16.0, Math.max(x, x + sg * 0.35), PL + 0.1, TV); }
  // upper flight: 4 curved steps
  for (let k = 0; k < 4; k++) sector('stone', 20.0 + k * 0.6, 20.6 + k * 0.6, AHW + k * 0.35, AHW + (k + 1) * 0.35, FOOT + 2, k === 3 ? MIDT : PL - (k + 1) * rise);
  // landing (brick, fan) then 5 lower steps
  sector('wall', 22.4, 24.7, AHW + 1.4, 9.6, FOOT + 2, MIDT - 0.07);
  sector('plaza', 22.4, 24.7, AHW + 1.4, 9.6, MIDT - 0.07, MIDT);
  for (let k = 0; k < 5; k++) sector('stone', 24.7 + k * 0.42, 25.12 + k * 0.42, 9.6 + k * 0.28, 9.6 + (k + 1) * 0.28, FOOT + 2, MID - (k + 1) * 0.16 + (k === 4 ? 0.012 : 0));   // last tread 1.2 cm over the lower plaza (was exactly level: stone and brick fought)
  // lower plaza with the curved stone bench-wall at its north edge
  const LPV = -26.8, benchC = -15.9, benchR = 12.0;
  B.box('wall', C - 11.0, FOOT + 2, LPV, C + 11.0, LOW - 0.05, BANDV);
  B.box('plaza', C - 11.0, LOW - 0.05, LPV, C + 11.0, LOW, BANDV);
  sector('plaza', 0, benchR - 0.55, 5.2, 5.2, lawnY - 0.4, LOW, { vLine: LPV, cv: benchC });
  sector('stone', benchR - 0.55, benchR, 5.2, 5.6, lawnY - 0.6, LOW + 0.45, { cv: benchC });
  // planted lower terraces either side of the stair, closed by balustraded walls (foreground of ref03)
  const balRuns = [];                                 // [x0, x1, z, y] runs of balustrade (along u)
  for (const sg of [-1, 1]) {
    const a = C + sg * 11.0, b = C + sg * 12.6, x0 = Math.min(a, b), x1 = Math.max(a, b);
    B.box('wall', x0, FOOT + 2, LPV, x1, LOW - 0.25, BANDV);
    B.box('lawn', x0, LOW - 0.25, LPV + 0.3, x1, LOW - 0.15, BANDV);
    const w0 = Math.min(C + sg * 5.6, C + sg * 12.6), w1 = Math.max(C + sg * 5.6, C + sg * 12.6);
    B.box('wall', w0, lawnY - 0.6, LPV - 0.35, w1, LOW + 0.1, LPV + 0.3);
    B.box('trim', w0 - 0.05, LOW - 0.3, LPV - 0.42, w1 + 0.05, LOW - 0.12, LPV + 0.37);
    const r0 = Math.min(C + sg * 6.9, C + sg * 12.2), r1 = Math.max(C + sg * 6.9, C + sg * 12.2);
    balRuns.push([r0, r1, LPV - 0.02, LOW + 0.1]);
    B.box('wall', Math.min(b, b - sg * 0.5), lawnY - 0.6, LPV - 0.35, Math.max(b, b - sg * 0.5), LOW + 1.1, BANDV);   // end pier
  }
  // lawn berm: the glade meets the lower terrace walls ~0.3 m below the lower plaza (ref03); heightfield that dives
  // under the lab terrain wherever it would sit below it
  {
    const yTop = LOW - 0.3, du = 1.5, dv = 1.0, us = [], vs = [];
    for (let u = -8; u <= 77.01; u += du) us.push(u);
    for (let v = -19.6; v >= -44.01; v -= dv) vs.push(v);
    const inside = (u, v) => v > LPV - 0.1 && Math.abs(u - C) < 12.9;
    const H = vs.map((v) => us.map((u) => {
      const f = yTop - 0.3 * Math.max(0, -28.8 - v) - 0.3 * Math.max(0, Math.abs(u - C) - 14), g = groundAt(u, v);
      return { y: f > g + 0.03 ? f : g - 0.06, up: f > g + 0.03 && !inside(u, v) };   // a berm less than 3 cm over the terrain would z-fight with it: it dives under instead
    }));
    const pos = [];
    for (let j = 0; j < vs.length - 1; j++) for (let i = 0; i < us.length - 1; i++) {
      const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
      if (!q.some(([a, b]) => H[b][a].up)) continue;
      const P = q.map(([a, b]) => [us[a], H[b][a].y, vs[b]]);
      for (const tri of [[0, 2, 1], [0, 3, 2]]) for (const k of tri) pos.push(...P[k]);
    }
    if (pos.length) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
      // make sure the faces point up
      const n = g.attributes.normal; if (n.getY(0) < 0) { for (let i = 0; i < pos.length; i += 9) for (let c = 0; c < 3; c++) { const tmp = pos[i + 3 + c]; pos[i + 3 + c] = pos[i + 6 + c]; pos[i + 6 + c] = tmp; } g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); }
      B.add('lawn', g, null);
    }
  }
  // the four Gardner Stacks skylight pavilions ("Builders of Berkeley" walls) with hipped glass roofs
  const SKY = [C - 30.3, C - 15.5, C + 15.5, C + 30.3], skyW = 7.0, sv0 = -13.1, sv1 = BANDV - 0.1, skyTop = PL + 1.25;
  const benchMats = [];
  for (const su of SKY) {
    const u0 = su - skyW / 2, u1 = su + skyW / 2, inner = Math.abs(su - C) < 20, toStair = Math.sign(C - su);
    const base = inner ? LOW - 0.3 : lawnY - 0.6;
    B.box('wall', u0, base, sv1, u1, skyTop, sv0);
    B.box('trim', u0 - 0.06, MID - 0.02, sv1 - 0.06, u1 + 0.06, MID + 0.35, sv0 + 0.06);
    B.box('trim', u0 - 0.15, skyTop - 0.08, sv1 - 0.15, u1 + 0.15, skyTop + 0.18, sv0 + 0.15);
    if (inner) {                                       // dark lettered "Builders of Berkeley" plaque facing the stair
      const fx = toStair > 0 ? u1 : u0;
      B.box('trim', Math.min(fx, fx + toStair * 0.03), MID + 0.55, sv1 + 1.2, Math.max(fx, fx + toStair * 0.03), skyTop - 0.35, sv0 - 0.9);
    }
    const ap = skyTop + 0.18, hw = skyW / 2 - 0.1, cv = (sv0 + sv1) / 2, hd = (sv0 - sv1) / 2 - 0.1, rise2 = 1.15;
    const rl = Math.max(0, hw - hd), ry = ap + rise2;
    const c0 = V3(u0 + 0.1, ap, sv1 + 0.1), c1 = V3(u1 - 0.1, ap, sv1 + 0.1), c2 = V3(u1 - 0.1, ap, sv0 - 0.1), c3 = V3(u0 + 0.1, ap, sv0 - 0.1);
    const rA = V3(su - rl, ry, cv), rB = V3(su + rl, ry, cv);
    const faces = [[c0, c1, rB, rA], [c1, c2, rB], [c2, c3, rA, rB], [c3, c0, rA]];
    for (const f of faces) B.add('skyglass', upPoly(f, V3(1, 0, 0), V3(0, 0, 1), 1), null, { uv: false });
    const bar = (p, q, s = 0.07) => { const m2 = p.clone().add(q).multiplyScalar(0.5), g = new THREE.BoxGeometry(s, s, p.distanceTo(q)); g.lookAt(new THREE.Vector3().subVectors(q, p)); B.add('frame', g.translate(m2.x, m2.y + 0.02, m2.z), null); };
    for (const [p, q] of [[c0, rA], [c1, rB], [c2, rB], [c3, rA], [rA, rB]]) bar(p, q, 0.09);
    for (const f of faces) for (let t = 0.25; t < 0.95; t += 0.25) {          // horizontal glazing bars
      const last = f[f.length - 1];
      bar(f[0].clone().lerp(last, t), f[1].clone().lerp(f[2], t), 0.05);
    }
    // L-shaped concrete seat wall: along the foot of the plaza wall and down the stair side of the skylight
    B.box('stone', u0 - 0.6, MID, -12.05, u1 + 0.6, MID + 0.45, TV);
    const lx = toStair > 0 ? u1 + 0.9 : u0 - 0.9;
    B.box('stone', lx - 0.25, MID, -18.4, lx + 0.25, MID + 0.45, -12.05);
  }
  // balustrades on the band's north wall between the pavilions (ref10, ref12)
  for (const sg of [-1, 1]) { const a = C + sg * (30.3 - skyW / 2 - 0.3), b = C + sg * (15.5 + skyW / 2 + 0.3); balRuns.push([Math.min(a, b), Math.max(a, b), BANDV + 0.05, MID + 0.1]); }
  // balustrade along the plaza edge (between the pavilion and the stair in ref03) — the whole length
  balRuns.push([0.3, C - AHW - 0.7, TV + 0.25, PL + 0.08], [C + AHW + 0.7, WING_L - 0.3, TV + 0.25, PL + 0.08]);
  // west stair (up to 31 steps) running down beside the NW corner of the wing
  {
    const yb = groundAt(-11.5, -4.5), n = Math.max(3, Math.min(31, Math.round((PL - yb) / 0.15))), r = (PL - yb) / n, tr = 11.5 / n;
    for (let k = 0; k < n; k++) {
      const x1 = -k * tr, x0 = x1 - tr, y = PL - (k + 1) * r;
      B.box('stone', x0, y - 1.5, -5.7, x1, y, -3.3);
      for (const [z0, z1] of [[-6.05, -5.7], [-3.3, -2.95]]) B.box('wall', x0, y - 1.5, z0, x1, y + 0.75, z1);
    }
    B.box('wall', -0.3, FOOT + 2, -11.3, 0, PL + 0.08, -6.05); B.box('wall', -0.3, FOOT + 2, -2.95, 0, PL + 0.08, 0);
  }

  // ---- balustrades (instanced balusters + rails + dies)
  const balMats = [];
  for (const [x0, x1, z, y] of balRuns) {
    const L = x1 - x0; if (L < 0.6) continue;
    B.box('trim', x0, y - 0.02, z - 0.28, x1, y + 0.18, z + 0.28);
    B.box('trim', x0, y + 0.82, z - 0.3, x1, y + 0.98, z + 0.3);
    const dies = Math.max(1, Math.round(L / 4.0));
    for (let i = 0; i <= dies; i++) { const x = x0 + (L * i) / dies; B.box('trim', x - 0.28, y, z - 0.3, x + 0.28, y + 1.02, z + 0.3); }
    for (let i = 0; i < dies; i++) {
      const a = x0 + (L * i) / dies + 0.35, b = x0 + (L * (i + 1)) / dies - 0.35, nb = Math.max(1, Math.round((b - a) / 0.3));
      for (let j = 0; j <= nb; j++) balMats.push(M(a + ((b - a) * j) / nb, y + 0.18, z));
    }
  }
  // end-face balconies use the same balusters
  for (const m of decals.balEnd || []) balMats.push(m);

  // ---- lamps (positions from OSM street_lamp nodes) and benches
  const lampAt = [];                                   // [u, v, y, pedestal height, post height]
  for (const [u, v] of [[1.5, -1.8], [1.6, -5.4], [22.2, -2.0], [29.0, -2.1], [40.3, -2.4], [47.2, -2.3], [67.9, -2.6], [67.7, -5.9]]) lampAt.push([u, v, PL, 0.75, 4.3]);
  for (const sg of [-1, 1]) lampAt.push([C + sg * AHW, TV + 0.3, PL + 0.08, 0.95, 4.3]);       // stair head
  for (const sg of [-1, 1]) lampAt.push([C + sg * 5.75, LPV - 0.05, LOW, 1.05, 4.3]);          // stair foot (tall)
  const lampMats = [], lampMats6 = [];
  for (const [u, v, y, ph, H] of lampAt) {
    if (ph) { const w = ph > 1 ? 0.62 : 0.45; B.box('trim', u - w, y - (ph > 1 ? LOW - lawnY + 0.6 : 0), v - w, u + w, y + ph, v + w); B.box('trim', u - w - 0.07, y + ph, v - w - 0.07, u + w + 0.07, y + ph + 0.12, v + w + 0.07); }
    (ph ? lampMats6 : lampMats).push(M(u, y + (ph ? ph + 0.12 : 0), v));
  }
  for (const u of [7.1, 11.9, 16.1, 25.6, 43.9, 53.3, 57.7, 62.4]) benchMats.push(M(u, PL, -2.2));
  // columnar evergreens by the door, shrubs on the planted terraces and round the band
  const conMats = [], bushMats = [];
  for (const [u, sc] of [[C + 5.9, 1.0], [C - 5.8, 0.7]]) conMats.push(M(u, PL, -0.7, 0, sc, sc, sc));
  for (const sg of [-1, 1]) for (let o = 13.6; o < 24.5; o += 1.7) bushMats.push(M(C + sg * o + R() * 0.4, LOW - 0.3, -21.0 - R() * 4.5, R() * 3, 0.8 + R() * 0.4, 0.45 + R() * 0.25, 0.8 + R() * 0.3));
  for (const [a, b] of [[-0.5, 10.5], [58.7, 69.7]]) for (let u = a; u < b; u += 2.0) bushMats.push(M(u + R() * 0.5, groundAt(u, -20.4) + 0.1, -20.4 - R() * 0.5, R() * 3, 1.4 + R() * 0.4, 0.7 + R() * 0.2, 1.1));

  // ================================================================ assemble
  let tris = B.build({ ...mats }, bldg);
  const { mergeGeometries } = await import('three/addons/BufferGeometryUtils.js');
  for (const [k, mat] of [['inscr', mInscr], ['key', mKey], ['relief', mRelief], ['sill', mSill]]) {
    if (!decals[k].length) continue;
    const g = mergeGeometries(decals[k], false); const m = new THREE.Mesh(g, mat); m.name = 'doe_' + k; m.castShadow = false; m.userData.noShadow = true; bldg.add(m);
    tris += g.attributes.position.count / 3;
  }
  if (crestTiles.length) { const g = mergeGeometries(crestTiles, false); const m = new THREE.Mesh(g, mCrest); m.name = 'doe_cresting'; m.castShadow = false; m.userData.noShadow = true; bldg.add(m); tris += g.attributes.position.count / 3; }
  const inst = (geo, mat, list, name) => { if (!list.length) return; const im = instanced(geo, mat, list, name); bldg.add(im); tris += (geo.index ? geo.index.count : geo.attributes.position.count) / 3 * list.length; return im; };
  inst(corinthianColumn(COLH, 1.13), carved, colMats, 'doe_columns');
  inst(corinthianCapital(0.5, 1.22), carved, pilCaps, 'doe_pilaster_caps');
  inst(ionicColumn(WIN.y1 - WIN.y0, 0.74), carved, ionicMats, 'doe_ionic');
  inst(new THREE.BoxGeometry(0.2, 0.28, 0.62), mats.trim, modTiles, 'doe_modillions');
  inst(new THREE.BoxGeometry(0.13, 0.17, 0.12), mats.trim, dentTiles, 'doe_dentils');
  inst(baluster(0.64), carved, balMats, 'doe_balusters');
  inst(new THREE.SphereGeometry(0.16, 8, 6).scale(1, 1, 0.5), carved, decals.rosette || [], 'doe_rosettes');
  // acroteria: palmette blocks
  const acro = new THREE.BoxGeometry(0.6, 0.6, 0.4);
  inst(acro, mats.copper, decals.acro || [], 'doe_acroteria');
  // pine-cone finials (copper)
  const cone = lathe([[0, 0], [0.18, 0], [0.18, 0.12], [0.08, 0.2], [0.26, 0.38], [0.3, 0.6], [0.24, 0.85], [0.12, 1.05], [0, 1.2]], 14);
  inst(cone, mats.copper, decals.finial || [], 'doe_finials');
  const lp = lampPost(4.0), lp6 = lampPost(4.3);
  inst(lp.post, mIron, lampMats, 'doe_lamp_posts');
  const lampGlass = inst(lp.glass, mLampGlass, lampMats, 'doe_lamp_glass'); if (lampGlass) lampGlass.castShadow = false;
  inst(lp6.post, mIron, lampMats6, 'doe_lamp_posts_tall');
  const lampGlass6 = inst(lp6.glass, mLampGlass, lampMats6, 'doe_lamp_glass_tall'); if (lampGlass6) lampGlass6.castShadow = false;
  inst(bench(), mats.stone, benchMats, 'doe_benches');
  inst(new THREE.CapsuleGeometry(0.55, 2.4, 4, 10).translate(0, 1.75, 0), mats.hedge, conMats, 'doe_cypress');
  inst(new THREE.SphereGeometry(1, 10, 6), mats.hedge, bushMats, 'doe_junipers');

  // ---- night lighting: a few real lights for the terrace and the colonnade, the rest is emissive
  if (NIGHT || DUSK) {
    const k = NIGHT ? 1 : 0.5;
    for (const [u, v, y, ph, H] of lampAt.filter((_, i) => i % 2 === 0 || i >= 8)) {
      const pl = new THREE.PointLight(0xffc477, 14 * k, 16, 1.6); pl.position.set(u, y + ph + H + 0.2, v); bldg.add(pl);
    }
    for (const o of [-24, -8, 8, 24]) {                                   // facade wash (warm uplights at the podium)
      const sp = new THREE.SpotLight(0xffd9a0, 110 * k, 30, 0.95, 1.0, 1.5);
      sp.position.set(C + o, PL + 0.4, -5.5); sp.target.position.set(C + o, CT, 1.5); bldg.add(sp, sp.target);
    }
  }
  root.userData.triangles = Math.round(tris);
  window.__doeTris = Math.round(tris);
  console.log('[doe opus] triangles ~', Math.round(tris));
  // surfaces exactly in the plane of another one: the front one is drawn over the back one (see trees/zbias.js, opus/NOTES.md)
  zbias(root, { doe_wall: 1, doe_junipers: 1, doe_tile: 1, doe_stone: 2, doe_plaza: 3, doe_paver: 4, doe_lawn: 4, doe_trim: 5, doe_sill: 6, doe_key: 6, doe_inscr: 7, doe_skyglass: 6 });
  return root;
}
