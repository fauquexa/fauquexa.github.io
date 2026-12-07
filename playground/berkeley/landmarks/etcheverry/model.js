// Etcheverry Hall, UC Berkeley (1964; engineering laboratories, Hearst Avenue / Ridge Road). Hand-built "opus" model.
// Frame: local x east, z SOUTH (rotated 9.3155 deg about y so z runs along the building), origin (-128, -403). Sources: opus/NOTES.md.
//   OSM way 24024292 (5 levels), ref01 (Commons "Etcheverry Hall.jpg", SE oblique), ref02 (straight-on facade), ESRI aerial.
// Structure: cast concrete frame (7 bays of 10.54 m on the long faces), grey-brown brick infill, projecting precast "window boxes"
// with a lattice sun-screen over a two-light casement; the end bays have cantilevered balconies with timber rails; a timber and
// green-steel pergola walk runs along the east face at the entry level.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { clean, boxUV, instanced, lampPost } from '../doe/lib.js';
import { rng, envGradient, envNight } from '../doe/tex.js?v=2';
import { brickTex, concreteTex, latticeTex, windowTex, timberTex, nameTex, roofTex, louvreTex } from './tex.js?v=2';
import { zbias } from '../trees/zbias.js';

// ------------------------------------------------------------------ frame
const TH = 9.3155 * Math.PI / 180, P0 = [-128, -403], CS = Math.cos(TH), SN = Math.sin(TH);
const toW = (x, z) => [P0[0] + CS * x + SN * z, P0[1] - SN * x + CS * z];
const OUT = [[-6.42, -34.39], [-14.41, -34.49], [-14.38, 39.49], [-7.08, 39.47], [-7.11, 40.89], [7.08, 40.88], [7.12, 39.37], [13.42, 39.29], [13.44, -34.38], [6.55, -34.39], [6.53, -36.73], [-6.44, -36.73]];
// the old map's block is a little larger / offset from the OSM outline, so carve a rectangle 1.5 m wider than the real footprint
export const footprint = [[-15.9, -38.4], [14.9, -38.4], [14.9, 42.4], [-15.9, 42.4]].map(([x, z]) => toW(x, z));
export const carveLayers = ['zone', 'props'];
export const carveAboveY = 45.0;
// the east entry terrace and pergola walk: old paths, steps and the little brick stair tower at the south end
export const carveRegions = [{ poly: [[14.9, -47.0], [28.8, -47.0], [28.8, 39.0], [14.9, 39.0]].map(([x, z]) => toW(x, z)), aboveY: 55.5, layers: ['zone', 'props', 'site'] }];

// ------------------------------------------------------------------ dimensions (m)
const XW = -14.4, XE = 13.4, ZN = -34.4, ZS = 39.4, LEN = ZS - ZN, WID = XE - XW;
const NB = 7, BAY = LEN / NB;                       // seven 10.54 m bays on the long faces
const SH = 5.2;                                     // storey height
const FL = [53.6, 58.8, 64.0, 69.2, 74.4, 79.6];    // floor levels; 79.6 = roof deck. 58.8 = entry level (east side, pergola)
const ROOF = FL[5], PAR = 0.9;
const BEAMH = 1.0, PIER = 0.8, PD = 0.45;           // spandrel beam height, pier width, depth of the frame in front of the brick
const OFFS = [2.3, 5.8, 8.15];                      // window-box centres from the pier line, in each bay
const WB = { w: 2.0, h: 3.65, y: 0.55 };            // window box
const BD = 3.2;                                     // balcony depth (slab edge to recessed back wall)

export async function build(THREE_, ctx) {
  const t0 = performance.now();
  const T = ctx.time || 'day', NIGHT = T === 'night', DUSK = T === 'dusk';
  const root = new THREE.Group(); root.name = 'etcheverry_opus';
  root.position.set(P0[0], 0, P0[1]); root.rotation.y = TH;
  const R = rng(1964);
  const gnd = (x, z) => ctx.sampleGround(...toW(x, z));
  let ymin = 1e9;
  for (let x = XW; x <= XE; x += 4.6) for (let z = ZN; z <= ZS; z += 6) ymin = Math.min(ymin, gnd(x, z));
  const YB = ymin - 1.2;

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const rep = (t, sx, sy) => { t.repeat.set(sx, sy); return t; };
  const brick = brickTex(), conc = concreteTex(), tim = timberTex(), roofT = roofTex();
  rep(brick, 1 / 1.6, 1 / 1.04); rep(conc, 1 / 2, 1 / 2); rep(tim, 1, 1 / 0.25); rep(roofT, 1 / 3, 1 / 3);
  const glassM = (lit) => {
    const m = new THREE.MeshStandardMaterial({ map: windowTex({ lit: false, seed: lit ? 5 : 3 }), roughness: 0.2, metalness: 0.3, envMap: env, envMapIntensity: 0.7 });
    if (lit) { m.emissive = new THREE.Color(0xffffff); m.emissiveMap = windowTex({ lit: true, seed: 9 }); m.emissiveIntensity = NIGHT ? 1.4 : DUSK ? 0.7 : 0.0; }
    return m;
  };
  const lat = latticeTex(); lat.repeat.set(1.6 / 0.14, 1.1 / 0.14);
  const mats = {
    brick: new THREE.MeshStandardMaterial({ map: brick, roughness: 0.92 }),
    conc: new THREE.MeshStandardMaterial({ map: conc, roughness: 0.88 }),
    concDark: new THREE.MeshStandardMaterial({ map: conc, color: 0x9a8c7e, roughness: 0.9 }),
    frame: new THREE.MeshStandardMaterial({ map: conc, color: 0x8a6c58, roughness: 0.8 }),       // brown precast window-box frames
    timber: new THREE.MeshStandardMaterial({ map: tim, roughness: 0.85 }),
    teal: new THREE.MeshStandardMaterial({ color: 0x4d7a70, roughness: 0.45, metalness: 0.5, envMap: env, envMapIntensity: 0.5 }),
    slate: new THREE.MeshStandardMaterial({ color: 0x546e66, roughness: 0.6, metalness: 0.2 }),
    roof: new THREE.MeshStandardMaterial({ map: roofT, roughness: 0.95 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x241f1c, roughness: 0.95 }),
    metal: new THREE.MeshStandardMaterial({ color: 0xaab0b0, roughness: 0.5, metalness: 0.5, envMap: env, envMapIntensity: 0.6 }),
    louvre: new THREE.MeshStandardMaterial({ map: rep(louvreTex(), 1, 1), roughness: 0.5, metalness: 0.4 }),
    paving: new THREE.MeshStandardMaterial({ map: rep(conc, 1 / 2, 1 / 2), color: 0xd8cfc2, roughness: 0.9 }),
    lattice: new THREE.MeshStandardMaterial({ map: lat, alphaTest: 0.5, side: THREE.DoubleSide, color: 0xb5aa9d, roughness: 0.8 }),
    glass: glassM(false), glassLit: glassM(true),
    name: new THREE.MeshStandardMaterial({ map: nameTex(), transparent: true, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 }),
    lampGlass: new THREE.MeshStandardMaterial({ color: 0xf2e6c0, emissive: 0xffcf7a, emissiveIntensity: NIGHT ? 3 : DUSK ? 1.5 : 0.1 }),
    iron: new THREE.MeshStandardMaterial({ color: 0x3f5f52, metalness: 0.45, roughness: 0.5, envMap: env }),
    plant: new THREE.MeshStandardMaterial({ color: 0x4e6c36, roughness: 0.95 }),
    glow: new THREE.MeshStandardMaterial({ color: 0xfff2cf, emissive: 0xffe2a0, emissiveIntensity: NIGHT ? 2.4 : DUSK ? 1.0 : 0.0 }),
  };
  mats.brick.map.colorSpace = THREE.SRGBColorSpace;

  // ---------------------------------------------------------------- batcher
  const parts = new Map();
  const add = (key, g, m = null, uvScale = 1) => { const c = clean(g.clone ? g.clone() : g); if (m) c.applyMatrix4(m); if (uvScale) boxUV(c, uvScale); if (!parts.has(key)) parts.set(key, []); parts.get(key).push(c); };
  const addRaw = (key, g, m = null) => add(key, g, m, 0);
  const box = (key, x0, y0, z0, x1, y1, z1, m = null) => add(key, new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0)).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), m);
  const I4 = new THREE.Matrix4();
  // face frame: s along the face, y up, z outward; origin at P
  const frame = (X, Z, P) => new THREE.Matrix4().makeBasis(new THREE.Vector3(...X), new THREE.Vector3(0, 1, 0), new THREE.Vector3(...Z)).setPosition(P[0], 0, P[1]);
  const FE = frame([0, 0, -1], [1, 0, 0], [XE, ZS]);     // east: s runs north from the SE corner
  const FW = frame([0, 0, 1], [-1, 0, 0], [XW, ZN]);     // west: s runs south from the NW corner
  const FS = frame([1, 0, 0], [0, 0, 1], [XW, ZS]);      // south end: s runs east from the SW corner
  const FN = frame([-1, 0, 0], [0, 0, -1], [XE, ZN]);    // north end: s runs west from the NE corner
  const boxF = (key, F, s0, y0, z0, s1, y1, z1) => box(key, s0, y0, z0, s1, y1, z1, F);

  // window instances
  const boxes = [], glassI = { glass: [], glassLit: [] }, latI = [], backI = [];
  const lit = () => R() < (NIGHT ? 0.6 : DUSK ? 0.35 : 0.2);
  const mkM = (F, s, y, z, sx = 1, sy = 1) => new THREE.Matrix4().multiplyMatrices(F, new THREE.Matrix4().makeTranslation(s, y, z).multiply(new THREE.Matrix4().makeScale(sx, sy, 1)));
  function windowBox(F, s, y0) {
    boxes.push(new THREE.Matrix4().multiplyMatrices(F, new THREE.Matrix4().makeTranslation(s, y0, 0)));
    glassI[lit() ? 'glassLit' : 'glass'].push(mkM(F, s, y0 + 0.45 + 0.95, -0.27, 1.5, 1.9));
    latI.push(mkM(F, s, y0 + 2.35 + 0.55, -0.04, 1.6, 1.1));
    backI.push(mkM(F, s, y0 + 1.82, -0.42, 1.62, 3.25));
  }

  // ---------------------------------------------------------------- core mass (inset behind the brick)
  const core = (x0, x1, z0, z1) => box('concDark', x0, YB, z0, x1, ROOF, z1);
  core(XW + 0.7, XE - 0.7, ZN + BD, ZS - BD);                        // main block, stops at the balcony back walls at the two ends
  core(4.2, XE - 0.7, ZS - BD, ZS - 0.7);                              // south brick bay
  core(XW + 0.7, -5.2, ZN + 0.7, ZN + BD);                             // north brick bay

  // ---------------------------------------------------------------- long faces
  function longFace(F, kmin, yStart, mirror) {
    const L = LEN;
    // plinth: concrete below the first brick storey
    boxF('conc', F, 0, YB, -0.6, L, yStart, 0);
    boxF('conc', F, 0, yStart - 0.25, -0.6, L, yStart + 0.05, 0.22);
    const top = ROOF;
    // brick infill, full height
    boxF('brick', F, 0, yStart, -0.62, L, top, -PD);
    // piers
    for (let k = 0; k <= NB; k++) {
      const c = Math.max(PIER / 2 + 0.05, Math.min(L - PIER / 2 - 0.05, k * BAY));
      boxF('conc', F, c - PIER / 2, yStart, -PD, c + PIER / 2, top + PAR, 0);
    }
    // spandrel beams: one under each floor above the first storey, one at the roof, plus a parapet
    for (let k = kmin + 1; k <= 5; k++) {
      boxF('conc', F, 0, FL[k] - BEAMH, -PD, L, FL[k], 0.04);
    }
    boxF('conc', F, 0, ROOF, -PD, L, ROOF + PAR, 0.04);                       // parapet upstand
    boxF('conc', F, -0.05, ROOF + PAR, -0.1, L + 0.05, ROOF + PAR + 0.12, 0.14);  // coping
    // window boxes
    const east = F === FE;
    for (let k = kmin; k <= 4; k++) for (let b = 0; b < NB; b++) {
      if (east && k === 1 && (b === 3 || b === 0)) continue;                      // entry bay and the south bay (glazed lobby / lettered brick) have no boxes
      for (const o of OFFS) windowBox(F, b * BAY + o, FL[k] + WB.y);
    }
    if (east) {                                                                    // glazed entrance lobby under the pergola, bay 3
      const s0 = 3 * BAY + 1.2, s1 = 4 * BAY - 1.2, y0 = FL[1] + 0.1, y1 = FL[1] + 3.9, n = 6, pw = (s1 - s0) / n;
      boxF('conc', F, s0 - 0.5, y0 - 0.1, -0.7, s1 + 0.5, y1 + 0.3, -0.45 + 0.02);
      for (let i = 0; i < n; i++) glassI[lit() ? 'glassLit' : 'glass'].push(mkM(F, s0 + pw * (i + 0.5), (y0 + y1) / 2, -0.3, pw - 0.06, y1 - y0));
      for (let i = 0; i <= n; i++) boxF('metal', F, s0 + pw * i - 0.04, y0, -0.34, s0 + pw * i + 0.04, y1, -0.22);
      boxF('metal', F, s0, y0 + 2.5, -0.34, s1, y0 + 2.58, -0.22);                   // transom rail
      boxF('metal', F, s0, y0 - 0.05, -0.34, s1, y0 + 0.1, -0.2);
      boxF('conc', F, s0 - 0.6, y1 + 0.3, -PD, s1 + 0.6, y1 + 0.55, 0.9);             // little concrete canopy over the doors
      boxF('conc', F, s0 - 0.6, y0 - 0.1, 0, s1 + 0.6, y0, 1.6);                      // threshold slab
    }
    return F;
  }
  longFace(FE, 1, FL[1], false);
  longFace(FW, 0, FL[0], true);

  // ---------------------------------------------------------------- end faces: brick bay (east third at the south, 180-degree rotation at the north) + balconies
  function endFace(F, proj, northEnd) {
    const L = WID, B = 18.6;                                    // balcony zone s 0..18.6; brick bay s 18.6..27.8
    const yStart = FL[1];
    // brick bay
    boxF('conc', F, B - 0.2, YB, -0.6, L, yStart, 0);
    boxF('brick', F, B, yStart, -0.62, L, ROOF, -PD);
    for (const c of [B + PIER / 2 - 0.3, L - PIER / 2 - 0.05]) boxF('conc', F, c - PIER / 2, yStart, -PD, c + PIER / 2, ROOF + PAR, 0);
    for (let k = 2; k <= 5; k++) boxF('conc', F, B, FL[k] - BEAMH, -PD, L, FL[k], 0.04);
    boxF('conc', F, B, ROOF, -PD, L, ROOF + PAR, 0.04);
    boxF('conc', F, B - 0.05, ROOF + PAR, -0.1, L + 0.05, ROOF + PAR + 0.12, 0.14);
    for (let k = 2; k <= 4; k++) windowBox(F, (B + L) / 2 + 0.2, FL[k] + WB.y);
    add('name', new THREE.PlaneGeometry(5.6, 0.52), new THREE.Matrix4().multiplyMatrices(F, new THREE.Matrix4().makeTranslation((B + L) / 2 + 0.2, FL[1] + 2.4, -PD + 0.01)), 0);
    parts.get('name')[parts.get('name').length - 1].attributes.uv; // (plane UVs are kept)
    // balcony zone: recessed back wall, columns, cantilever slabs with timber rails, roof-terrace pergola
    const zb = -BD;
    boxF('conc', F, 0, YB, zb - 0.3, B, ROOF, zb);
    boxF('conc', F, 0, ROOF, zb - 0.3, B, ROOF + 1.0, zb + 0.1);
    for (const c of [0.45, 9.3, 18.6 - 0.45]) boxF('conc', F, c - 0.45, YB, -0.9, c + 0.45, ROOF + PAR, 0);   // main columns at the face line
    for (let k = 1; k <= 5; k++) {
      const y = FL[k];
      boxF('conc', F, 0, y - 0.5, zb, B, y, proj);                                           // slab
      for (const c of [0.45, 4.9, 9.3, 13.9, 18.15]) {                                       // cantilever beams under the slab (stepped bracket)
        boxF('conc', F, c - 0.3, y - 1.25, zb, c + 0.3, y - 0.5, proj - 0.3);
        boxF('conc', F, c - 0.3, y - 0.95, proj - 0.3, c + 0.3, y - 0.5, proj);
      }
      boxF('timber', F, 0, y + 0.1, proj - 0.35, B, y + 0.6, proj);                          // fascia/rail: stout timber board
      boxF('timber', F, 0, y + 0.6, proj - 0.3, B, y + 0.76, proj - 0.1);
      for (let c = 1.2; c < B; c += 1.9) boxF('conc', F, c - 0.08, y, proj - 0.3, c + 0.08, y + 0.6, proj - 0.1);   // posts
      if (k <= 4) for (const sx of [1.85, 8.5, 10.1, 16.75]) {                                  // glazed doors / windows beside the columns
        glassI[lit() ? 'glassLit' : 'glass'].push(mkM(F, sx, y + 2.1, zb + 0.02, 1.35, 3.8));
        boxF('metal', F, sx - 0.69, y + 0.2, zb, sx - 0.65, y + 4.0, zb + 0.06);
        boxF('metal', F, sx + 0.65, y + 0.2, zb, sx + 0.69, y + 4.0, zb + 0.06);
      }
    }
    // roof-terrace pergola: timber beams on posts above the top balcony (ref01)
    const yt = ROOF + 2.5;
    for (const c of [0.45, 9.3, 18.15]) for (const zz of [proj - 0.4, zb + 0.6]) boxF('timber', F, c - 0.15, ROOF, zz - 0.15, c + 0.15, yt, zz + 0.15);
    for (const zz of [proj - 0.4, zb + 0.6]) boxF('timber', F, -0.2, yt, zz - 0.25, B + 0.2, yt + 0.4, zz + 0.25);
    for (let c = 0.2; c < B; c += 1.3) boxF('timber', F, c - 0.1, yt + 0.4, zb + 0.3, c + 0.1, yt + 0.62, proj);
    // the end bays of the long faces continue the balcony slabs' return? no: the flank piers are the long-face corner piers
    return F;
  }
  endFace(FS, 1.5, false);
  endFace(FN, 2.3, true);

  // ---------------------------------------------------------------- roof: membrane, penthouses, plant
  box('roof', XW + 0.5, ROOF, ZN + 0.5, XE - 0.5, ROOF + 0.03, ZS - 0.5);
  const PH = [[3.0, 13.0, -36, -22, 4.0], [3.0, 12.0, -10, 6, 3.6], [3.0, 12.0, 15, 32, 3.8]];
  for (const [x0, x1, z0, z1, h] of PH) {
    box('conc', x0, ROOF, z0, x1, ROOF + h, z1);
    box('conc', x0 - 0.15, ROOF + h, z0 - 0.15, x1 + 0.15, ROOF + h + 0.2, z1 + 0.15);
    for (let z = z0 + 2; z < z1 - 1.5; z += 4.2) { add('louvre', new THREE.PlaneGeometry(2.6, 2.0), M2(x1 + 0.02, ROOF + h * 0.5, z, Math.PI / 2), 0); add('louvre', new THREE.PlaneGeometry(2.6, 2.0), M2(x0 - 0.02, ROOF + h * 0.5, z, -Math.PI / 2), 0); }
    box('metal', x0 + 1.5, ROOF + h + 0.2, z0 + 1.2, x0 + 3.5, ROOF + h + 1.4, z0 + 3.4);                // fan housings
    box('metal', x1 - 3.5, ROOF + h + 0.2, z1 - 3.2, x1 - 1.5, ROOF + h + 1.1, z1 - 1.2);
    add('metal', new THREE.CylinderGeometry(0.35, 0.35, 2.6, 10), new THREE.Matrix4().makeTranslation((x0 + x1) / 2, ROOF + h + 1.5, (z0 + z1) / 2));
  }
  for (const [x, z] of [[-9, -20], [-9, 0], [-9, 22]]) { box('metal', x - 1.2, ROOF, z - 0.9, x + 1.2, ROOF + 1.1, z + 0.9); box('conc', x - 0.7, ROOF + 1.1, z - 0.5, x + 0.7, ROOF + 1.6, z + 0.5); }
  function M2(x, y, z, ry) { return new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z); }

  // ---------------------------------------------------------------- east entry terrace, pergola walk, pylon, steps
  const TX0 = XE, TX1 = 26.4, TZ0 = -45, TZ1 = 36.5, DECK = FL[1];
  const cell = 3.0, fills = [];
  for (let x = TX0; x < TX1 - 0.01; x += cell) for (let z = TZ0; z < TZ1 - 0.01; z += cell) {
    const x1 = Math.min(TX1, x + cell), z1 = Math.min(TZ1, z + cell);
    const g = Math.min(gnd(x, z), gnd(x1, z), gnd(x, z1), gnd(x1, z1)) - 0.4;
    if (g < DECK - 0.1) box('conc', x, g, z, x1, DECK - 0.05, z1);
  }
  box('paving', TX0, DECK - 0.06, TZ0, TX1, DECK + 0.02, TZ1);
  // pergola
  const PY = DECK + 4.4;
  const pzs = []; for (let z = TZ0 + 1.5; z <= TZ1 - 1.0; z += 4.55) pzs.push(z);
  for (const z of pzs) { box('teal', 25.4, DECK, z - 0.14, 25.68, PY, z + 0.14); }
  box('teal', 25.2, PY, TZ0 + 0.8, 25.9, PY + 0.45, pzs[pzs.length - 1] + 0.5);
  box('timber', TX0 + 0.5, PY - 0.35, TZ0 + 0.8, TX0 + 0.85, PY + 0.2, pzs[pzs.length - 1] + 0.5);    // ledger on the wall
  for (let z = TZ0 + 1.0; z < pzs[pzs.length - 1] + 0.3; z += 1.1) {
    box('timber', TX0 + 0.5, PY + 0.2, z - 0.09, 27.2, PY + 0.65, z + 0.09);                          // rafters
  }
  for (let x = TX0 + 1; x < 27.2; x += 1.5) box('timber', x, PY + 0.65, TZ0 + 0.8, x + 0.12, PY + 0.8, pzs[pzs.length - 1] + 0.5);   // slats
  // slate-clad pylons at the south end (ref01)
  for (const [px, pz] of [[25.4, TZ1 - 0.8], [25.4, TZ0 + 1.2]]) box('slate', px - 0.55, DECK, pz - 0.55, px + 0.55, PY + 0.3, pz + 0.55);
  // planter wall and bench-height kerb along the south edge, lamps under the pergola
  const lampsAt = [];
  for (let z = TZ0 + 4; z < TZ1; z += 9.1) lampsAt.push([XE + 2.2, DECK, z]);

  // ---------------------------------------------------------------- assemble
  let tris = 0;
  for (const [k, list] of parts) {
    if (!mats[k]) { console.warn('etcheverry: no material', k); continue; }
    const g = mergeGeometries(list, false); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mats[k]); m.name = 'etch_' + k; m.castShadow = k !== 'name'; m.receiveShadow = true; root.add(m);
    tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
  }
  // window box shells (instanced)
  {
    const w = WB.w, h = WB.h, t = 0.2, d = 0.6, z0 = -PD - 0.02;
    const pieces = [[t, h, d, -(w - t) / 2, h / 2], [t, h, d, (w - t) / 2, h / 2], [w - 2 * t, t, d, 0, t / 2], [w - 2 * t, t, d, 0, h - t / 2]];
    const gs = pieces.map(([sx, sy, sz, cx, cy]) => clean(new THREE.BoxGeometry(sx, sy, sz).translate(cx, cy, z0 + d / 2 + 0.05)));
    const g = mergeGeometries(gs, false); boxUV(g, 1);
    const im = instanced(g, mats.frame, boxes, 'etch_boxes'); im.castShadow = true; im.receiveShadow = true; root.add(im); tris += 48 * boxes.length / 3 * 0.25 * 3;
  }
  const quad = new THREE.PlaneGeometry(1, 1);
  const backM = new THREE.MeshStandardMaterial({ color: 0x2b2622, roughness: 1 });
  root.add(instanced(quad, backM, backI, 'etch_back'));
  root.add(instanced(quad, mats.lattice, latI, 'etch_lattice'));
  for (const k of ['glass', 'glassLit']) if (glassI[k].length) { const im = instanced(quad, mats[k], glassI[k], 'etch_' + k); im.receiveShadow = true; root.add(im); tris += 2 * glassI[k].length; }
  tris += 2 * (backI.length + latI.length);
  if (NIGHT || DUSK) { const lobbyZ = ZS - 3.5 * BAY; const pl = new THREE.PointLight(0xffe2b0, NIGHT ? 9 : 4, 16, 1.6); pl.position.set(XE + 1.6, FL[1] + 2.4, lobbyZ); root.add(pl); }
  if (lampsAt.length) {
    const lp = lampPost(3.4), lm = lampsAt.map(([x, y, z]) => new THREE.Matrix4().makeTranslation(x, y, z));
    root.add(instanced(lp.post, mats.iron, lm, 'etch_lamp_posts')); root.add(instanced(lp.glass, mats.lampGlass, lm, 'etch_lamp_glass'));
    tris += (lp.post.attributes.position.count + lp.glass.attributes.position.count) / 3 * lm.length;
    if (NIGHT || DUSK) for (let i = 0; i < lampsAt.length; i += 2) { const [x, y, z] = lampsAt[i]; const pl = new THREE.PointLight(0xffc477, NIGHT ? 9 : 4, 14, 1.6); pl.position.set(x, y + 3.6, z); root.add(pl); }
  }
  root.updateMatrixWorld(true);
  const ms = Math.round(performance.now() - t0);
  window.__etchInfo = { tris: Math.round(tris), boxes: boxes.length, ymin, ms };
  console.log('[etcheverry opus] triangles ~', Math.round(tris), 'window boxes', boxes.length, 'ymin', ymin.toFixed(2), 'ms', ms);
  // z-fighting: details lying exactly in the plane of the surface behind them are drawn over it (see ../trees/zbias.js)
  zbias(root, { etch_back: 1, etch_glass: 1, etch_glassLit: 1, etch_louvre: 1 });
  return root;
}
