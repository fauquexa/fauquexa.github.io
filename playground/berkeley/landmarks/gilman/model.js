// Gilman Hall, UC Berkeley (John Galen Howard, 1916-17; chemistry building where plutonium was identified; National Historic Chemical
// Landmark / Berkeley Landmark 151). Three storeys over a rusticated basement, cast stone (built in concrete instead of the planned
// granite), a nine-bay west front with eight engaged Ionic columns between two gabled end pavilions, a central portal, bracketed
// cornice, red mission-tile hip roof with nine dormers a side around a flat deck.
// Frame: local x = u runs SOUTH along the long axis (campus grid, 15.8 deg off north), z = v points WEST (out of the front), y absolute.
// Origin = middle of the west front line (OSM way 24025037). Sources and rounds: opus/NOTES.md.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { M, clean, boxUV, Batcher, lathe, instanced } from '../doe/lib.js';
import { rng, envGradient, envNight } from '../doe/tex.js?v=2';
import { splitTrees } from '../trees/model.js';
import { stoneTex, sashTex, doorTex, door2Tex, reliefTex, bandTex, concreteTex } from './tex.js?v=2';

// ------------------------------------------------------------------ frame
const P0 = [122.91, -60.43], TH = -74.2459 * Math.PI / 180, CS = Math.cos(TH), SN = Math.sin(TH);
const toW = (u, v) => [P0[0] + CS * u + SN * v, P0[1] - SN * u + CS * v];

// ------------------------------------------------------------------ plan (m). OSM: a 53.8 m x 18.3 m rectangle (north end u -28.25, south end u 25.6, back wall v -18.35)
const U0 = -28.25, U1 = 25.6, V0 = -18.35, C = (U0 + U1) / 2;     // C: the door bay
const PW = 10.0, NB = 9, BAYW = (U1 - U0 - 2 * PW) / NB;              // end pavilions 10 m, nine bays of 3.74 m
const COLU = Array.from({ length: 8 }, (_, k) => U0 + PW + BAYW * (k + 1));
const BAYC = Array.from({ length: NB }, (_, j) => U0 + PW + BAYW * (j + 0.5));
// heights (absolute y; the lab ground at the front door is 52.4 and the first floor is 2.6 m above it)
const Y = { BOT: 0, B: 54.55, F1: 55.0, W1a: 55.95, W1b: 58.55, W2a: 60.2, W2b: 62.8, CAP0: 63.1, CAP1: 63.9, ARC1: 64.6, FR1: 65.4, BED1: 65.6, COR1: 66.0, E: 66.2, DECK: 69.6 };
const RUN = 6.2;                                                         // horizontal run of the tile slope

const OUT = [[U0, V0], [U1, V0], [U1, 0], [U0, 0]];
// carve: the old generic block (zone + props) over the whole plan, a little proud of the walls. The east wall is shared with the old Giauque block
// (the old block's wall is on the same line), so only 0.12 m is taken there.
export const footprint = [[U0 - 0.7, V0 - 0.12], [U1 + 0.7, V0 - 0.12], [U1 + 0.7, 1.8], [U0 - 0.7, 1.8]].map(([u, v]) => toW(u, v));
export const carveLayers = ['zone', 'props'];
export const carveAboveY = 49.0;
export const carveRegions = [
  { poly: [[C - 10.5, 0.6], [C + 10.5, 0.6], [C + 10.5, 6.5], [C - 10.5, 6.5]].map(([u, v]) => toW(u, v)), aboveY: 49.0, layers: ['zone', 'props'] },       // front stoop
  { poly: [[U1 + 0.6, -17.5], [U1 + 7.5, -17.5], [U1 + 7.5, -3.0], [U1 + 0.6, -3.0]].map(([u, v]) => toW(u, v)), aboveY: 49.0, layers: ['zone', 'props'] },   // south-end door
];

// trees found clipping the building by the scripted check (opus/probe/model.js): trunk bases of the trees removed
export const KILL = [[155.5, -38.5], [121.5, -93.5], [117.5, -92.5], [149.5, -34.5], [139.5, -31.5], [133.5, -28.5]];
export function clearTrees(treesRoot) {                   // same method as trees/model.js removeTreesAt, but over my own area (it reaches x = 160, outside that module's box)
  const { meshes, trees } = splitTrees(treesRoot, [100, 175, -110, -15]);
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

class Quad {
  static planar(pts, scale = 3.2) {              // 4 points [x,y,z] around the quad; UV = metres along the horizontal edge / up the slope
    const a = new THREE.Vector3(...pts[0]), b = new THREE.Vector3(...pts[1]), c = new THREE.Vector3(...pts[2]), d = new THREE.Vector3(...pts[3]);
    const e1 = new THREE.Vector3().subVectors(b, a); e1.y = 0; e1.normalize(); if (e1.lengthSq() < 0.5) e1.set(1, 0, 0);
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(d, a)).normalize();
    const e2 = new THREE.Vector3().crossVectors(n, e1).normalize();
    const g = new THREE.BufferGeometry(), ix = [0, 1, 2, 0, 2, 3], P = [a, b, c, d], pos = [], uv = [];
    for (const i of ix) { pos.push(P[i].x, P[i].y, P[i].z); uv.push(P[i].dot(e1) / scale, P[i].dot(e2) / scale); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
    return g;
  }
}

export async function build(THREE_, ctx) {
  const t0 = performance.now();
  const T = ctx.time || 'day', NIGHT = T === 'night', DUSK = T === 'dusk';
  const root = new THREE.Group(); root.name = 'gilman';
  const bldg = new THREE.Group(); bldg.name = 'gilman_bldg'; bldg.position.set(P0[0], 0, P0[1]); bldg.rotation.y = TH; root.add(bldg);
  const B = new Batcher();
  const R = rng(1917);
  const gnd = (u, v) => ctx.sampleGround(...toW(u, v));

  // ---------------------------------------------------------------- ground: seat the building
  let gmin = 1e9, gmax = -1e9;
  for (let u = U0 - 1; u <= U1 + 1; u += 1.5) for (const v of [0.6, -0.3, V0 + 0.3, V0 - 0.6]) { const g = gnd(u, v); gmin = Math.min(gmin, g); gmax = Math.max(gmax, g); }
  for (let v = V0; v <= 0; v += 1.5) for (const u of [U0 - 0.6, U1 + 0.6]) { const g = gnd(u, v); gmin = Math.min(gmin, g); gmax = Math.max(gmax, g); }
  if (!(gmin > 30 && gmin < 70)) gmin = 50.0;
  const YB = gmin - 0.5;                                              // bottom of every wall: half a metre under the lowest ground at the perimeter
  const g0 = gnd(C, 4.6);                                             // ground in front of the main door

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const tp = (name) => ctx.texPair(name);
  const tile = tp('terracotta_tile'), gravel = tp('flat_gravel_roof'), copT = tp('copper_patina');
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const LIFT = NIGHT ? 0 : DUSK ? 0.1 : 0.28;
  const mk = (map, rep, o = {}) => { map.repeat.set(rep, rep); return std({ map, roughness: 0.88, emissive: 0x4a463e, emissiveIntensity: LIFT, ...o }); };
  const conc = concreteTex(); conc.repeat.set(0.5, 0.5);
  const mats = {
    wall: mk(stoneTex({ course: 0.62 }), 1 / 4),
    rust: mk(stoneTex({ course: 0.62, rust: true, seed: 12 }), 1 / 4),
    trim: std({ color: 0xd8d0bc, roughness: 0.85, emissive: 0x4a463e, emissiveIntensity: LIFT }),
    stone: std({ color: 0xd2c9b5, roughness: 0.85, emissive: 0x4a463e, emissiveIntensity: LIFT }),
    step: std({ map: conc, color: 0xe2ded2, roughness: 0.92, emissive: 0x4a463e, emissiveIntensity: LIFT * 0.8 }),
    frame: std({ color: 0xeeeae0, roughness: 0.6 }),
    iron: std({ color: 0x232b27, metalness: 0.6, roughness: 0.45, envMap: env, envMapIntensity: 0.4 }),
    dark: std({ color: 0x1d1a17, roughness: 0.95 }),
    tile: std({ map: tile.albedo, normalMap: tile.normal, color: 0xc09c8c, roughness: 0.85, side: THREE.DoubleSide }),
    deck: std({ map: gravel.albedo, normalMap: gravel.normal, color: 0xb2ada3, roughness: 0.95 }),
    copper: std({ map: copT.albedo, normalMap: copT.normal, color: 0x86a597, metalness: 0.3, roughness: 0.6, envMap: env, envMapIntensity: 0.35 }),
    metal: std({ color: 0x9aa0a0, metalness: 0.5, roughness: 0.55, envMap: env, envMapIntensity: 0.3 }),
    unit: std({ color: 0xd9d4c6, roughness: 0.8 }),
  };
  for (const k of ['tile', 'deck', 'copper']) for (const m of ['map', 'normalMap']) if (mats[k][m]) mats[k][m].repeat.set(k === 'tile' ? 1 : k === 'deck' ? 1 / 6 : 1 / 2, k === 'tile' ? 1 : k === 'deck' ? 1 / 6 : 1 / 2);
  const decalMat = (map, extra = {}) => std({ map, roughness: 0.88, emissive: 0x4a463e, emissiveIntensity: LIFT, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, ...extra });
  mats.relief = decalMat(reliefTex());
  mats.band = decalMat(bandTex());

  const glassCache = new Map(), EI = NIGHT ? 1.5 : DUSK ? 1.15 : 0.03;
  function glassKey(kind, lit) {
    const key = 'g_' + kind + (lit ? '_on' : '_off');
    if (!glassCache.has(key)) {
      let day, on;
      if (kind === 'sash') { day = sashTex(2, 6); on = sashTex(2, 6, { lit: true, seed: 8 }); }
      else if (kind === 'bsmt') { day = sashTex(3, 4, { seed: 3, grille: true }); on = sashTex(3, 4, { lit: true, seed: 4, grille: true }); }
      else if (kind === 'dorm') { day = sashTex(3, 2, { seed: 14, frame: '#bcc7a4' }); on = sashTex(3, 2, { lit: true, seed: 15 }); }
      else if (kind === 'door') { day = doorTex(); on = doorTex({ lit: true }); }
      else { day = door2Tex(); on = door2Tex({ lit: true }); }
      glassCache.set(key, std({ map: day, color: 0xffffff, metalness: 0.2, roughness: 0.2, envMap: env, envMapIntensity: kind === 'door' ? 0.15 : 0.6, emissive: lit ? 0xffffff : 0x000000, emissiveMap: on, emissiveIntensity: lit ? EI * (kind === 'door' ? 0.6 : 1) : 0 }));
    }
    mats[key] = glassCache.get(key); return key;
  }
  const glassK = (kind, forceLit) => glassKey(kind, forceLit ?? (R() < 0.62));

  // ---------------------------------------------------------------- generic geometry helpers
  const mul = (A, Bm) => new THREE.Matrix4().multiplyMatrices(A, Bm);
  const frame = (oU, oV, th) => mul(new THREE.Matrix4().makeTranslation(oU, 0, oV), new THREE.Matrix4().makeRotationY(th));
  const F = { front: frame(0, 0, 0), rear: frame(U1, V0, Math.PI), north: frame(U0, V0, -Math.PI / 2), south: frame(U1, 0, Math.PI / 2) };
  const I4 = new THREE.Matrix4();
  const ebox = (key, Fm, s0, s1, y0, y1, t0, t1) => B.add(key, new THREE.BoxGeometry(Math.abs(s1 - s0), Math.abs(y1 - y0), Math.abs(t1 - t0)), mul(Fm, M((s0 + s1) / 2, (y0 + y1) / 2, (t0 + t1) / 2)));
  function wallOpen(key, Fm, s0, s1, y0, y1, t0, t1, holes) {            // a wall slab with rectangular openings, built from box strips
    const ys = [...new Set([y0, y1, ...holes.flatMap((h) => [h[2], h[3]])])].filter((y) => y >= y0 - 1e-6 && y <= y1 + 1e-6).sort((a, b) => a - b);
    for (let i = 0; i < ys.length - 1; i++) {
      const ya = ys[i], yb = ys[i + 1], ym = (ya + yb) / 2;
      if (yb - ya < 1e-3) continue;
      const cut = holes.filter((h) => h[2] < ym && h[3] > ym).sort((a, b) => a[0] - b[0]);
      let s = s0;
      for (const h of cut) { if (h[0] > s + 1e-3) ebox(key, Fm, s, h[0], ya, yb, t0, t1); s = Math.max(s, h[1]); }
      if (s1 > s + 1e-3) ebox(key, Fm, s, s1, ya, yb, t0, t1);
    }
  }
  // a window: painted frame + recessed glass, sill, lintel. `to` is the outer face of the wall it sits in
  function windowUnit(Fm, s0, s1, y0, y1, to, kind, { lit } = {}) {
    const tg = to - 0.3, fw = 0.08;
    ebox('frame', Fm, s0, s1, y0, y0 + fw, tg - 0.05, tg + 0.1); ebox('frame', Fm, s0, s1, y1 - fw, y1, tg - 0.05, tg + 0.1);
    ebox('frame', Fm, s0, s0 + fw, y0 + fw, y1 - fw, tg - 0.05, tg + 0.1); ebox('frame', Fm, s1 - fw, s1, y0 + fw, y1 - fw, tg - 0.05, tg + 0.1);
    B.add(glassK(kind, lit), new THREE.PlaneGeometry(s1 - s0, y1 - y0).translate((s0 + s1) / 2, (y0 + y1) / 2, tg), Fm, { uv: false });
    ebox('trim', Fm, s0 - 0.12, s1 + 0.12, y0 - 0.14, y0 + 0.02, to, to + 0.13);                // sill
    ebox('trim', Fm, s0 - 0.2, s1 + 0.2, y1, y1 + 0.2, to, to + 0.07);                         // lintel
  }
  // glass quads need uv 0..1 over the pane: PlaneGeometry already has them (uv:false keeps them)

  // ---------------------------------------------------------------- ring helper: a horizontal band round the whole building (no overlaps)
  function ring(key, y0, y1, out, tIn = -0.55) {
    const u0 = U0 - out, u1 = U1 + out, vF = out, vR = V0 - out;
    B.box(key, u0, y0, tIn, u1, y1, vF);                                                // front strip (v from -0.55 to the front edge)
    B.box(key, u0, y0, vR, u1, y1, V0 + 0.3);                                           // rear strip
    B.box(key, u0, y0, V0 + 0.3, U0 + 0.3, y1, tIn);                                    // north end strip
    B.box(key, U1 - 0.3, y0, V0 + 0.3, u1, y1, tIn);                                    // south end strip
  }
  const modil = [];

  // ================================================================ WEST FRONT
  const FR = F.front;
  {
    // rusticated basement: holes for the basement windows (those whose sill clears the ground)
    const bh = [], bw = [];
    const addBsmt = (s, w) => {
      if (Math.abs(s - C) < 5.3) return;                              // hidden by the stoop
      const g = gnd(s, 0.4);
      if (g < 52.75) { bh.push([s - w / 2, s + w / 2, 53.0, 54.3]); bw.push([s, w, 53.0, 54.3]); }
      if (g < 50.65) { bh.push([s - w / 2, s + w / 2, 50.9, 52.2]); bw.push([s, w, 50.9, 52.2]); }
    };
    const pavC = [U0 + PW / 2, U1 - PW / 2];
    for (const pc of pavC) for (const d of [-1.45, 0, 1.45]) addBsmt(pc + d, 1.05);
    for (const bc of BAYC) for (const d of [-0.78, 0.78]) addBsmt(bc + d, 1.05);
    wallOpen('rust', FR, U0, U1, YB, Y.B, -0.9, 0, bh);
    for (const [s, w, y0, y1] of bw) windowUnit(FR, s - w / 2, s + w / 2, y0, y1, 0, 'bsmt', { lit: R() < 0.4 });
    ebox('trim', FR, U0 - 0.12, U1 + 0.12, Y.B, Y.F1, -0.9, 0.12);                                  // belt course / stylobate
    // pavilions (flush with the front line) and the recessed colonnade wall
    for (const [a, b, pc] of [[U0, U0 + PW, pavC[0]], [U1 - PW, U1, pavC[1]]]) {
      const holes = [], units = [];
      for (const d of [-1.45, 0, 1.45]) for (const [y0, y1] of [[Y.W1a, Y.W1b], [Y.W2a, Y.W2b]]) { holes.push([pc + d - 0.57, pc + d + 0.57, y0, y1]); units.push([pc + d - 0.57, pc + d + 0.57, y0, y1]); }
      wallOpen('wall', FR, a, b, Y.F1, Y.CAP1, -0.9, 0, holes);
      for (const u of units) windowUnit(FR, u[0], u[1], u[2], u[3], 0, 'sash');
      // pilaster strips on the pavilion corners (flat, a plain pier)
      ebox('trim', FR, a, a + 0.35, Y.F1, Y.CAP1, -0.02, 0.1); ebox('trim', FR, b - 0.35, b, Y.F1, Y.CAP1, -0.02, 0.1);
    }
    {
      const holes = [], units = [];
      BAYC.forEach((bc, j) => {
        for (const d of [-0.78, 0.78]) for (const [y0, y1] of [[Y.W1a, Y.W1b], [Y.W2a, Y.W2b]]) {
          if (j === 4 && y0 === Y.W1a) continue;                       // the door bay
          holes.push([bc + d - 0.525, bc + d + 0.525, y0, y1]); units.push([bc + d - 0.525, bc + d + 0.525, y0, y1]);
        }
      });
      holes.push([C - 1.05, C + 1.05, Y.F1, Y.W1b]);                   // the doorway
      wallOpen('wall', FR, U0 + PW, U1 - PW, Y.F1, Y.CAP1, -1.1, -0.55, holes);
      for (const u of units) windowUnit(FR, u[0], u[1], u[2], u[3], -0.55, 'sash');
      // relief panels under the second-floor windows (palmette field), 3 cm proud of the wall
      for (const bc of BAYC) B.add('relief', new THREE.PlaneGeometry(BAYW - 1.5, 0.95).translate(bc, 59.35, -0.52), FR, { uv: false });
      // the door
      const tg = -0.85;
      B.add(glassKey('door', R() < 0.8), new THREE.PlaneGeometry(2.1, Y.W1b - Y.F1).translate(C, (Y.F1 + Y.W1b) / 2, tg), FR, { uv: false });
      ebox('dark', FR, C - 1.05, C + 1.05, Y.F1 - 0.02, Y.F1 + 0.02, -1.08, tg);
      // the portal: moulded jambs, lintel with a carved band, hood cornice, scroll consoles
      for (const sg of [-1, 1]) {
        ebox('trim', FR, C + sg * 1.05, C + sg * 1.55, Y.F1, 59.35, -0.55, 0.3);
        ebox('trim', FR, C + sg * 1.5, C + sg * 1.62, Y.F1, 58.9, -0.55, 0.36);
        ebox('trim', FR, C + sg * 1.62, C + sg * 1.9, Y.W1b - 0.2, 59.35, -0.55, 0.1);                  // console
      }
      ebox('trim', FR, C - 1.05, C + 1.05, Y.W1b, 59.35, -0.55, 0.3);
      B.add('band', new THREE.PlaneGeometry(2.1, 0.24).translate(C, 58.95, 0.32), FR, { uv: false });
      ebox('trim', FR, C - 1.95, C + 1.95, 59.35, 59.6, -0.55, 0.78);
      ebox('trim', FR, C - 1.8, C + 1.8, 59.6, 59.72, -0.55, 0.6);
      ebox('dark', FR, C - 1.05, C + 1.05, Y.W1b - 0.04, Y.W1b, -1.0, -0.6);                          // soffit shadow of the transom
    }
    // columns: eight engaged Ionic columns (instanced)
    const colMats = COLU.map((u) => M(u, Y.F1, -0.5));
    // entablature + cornice, all round
    ring('trim', Y.CAP1, Y.ARC1, 0.04);
    ring('stone', Y.ARC1, Y.FR1, 0.0);
    ring('trim', Y.FR1, Y.BED1, 0.25);
    ring('trim', Y.BED1, Y.COR1, 0.62);
    ring('stone', Y.COR1, Y.E, 0.5);
    // modillions under the corona, spacing 0.55 m
    const pushMod = (Fm, s0, s1, tOut) => { for (let s = s0 + 0.3; s < s1 - 0.2; s += 0.55) modil.push(mul(Fm, M(s, Y.FR1 + 0.1, tOut))); };
    pushMod(F.front, U0 - 0.5, U1 + 0.5, 0.42); pushMod(F.rear, -0.5, U1 - U0 + 0.5, 0.42);
    pushMod(F.north, 0.3, -V0 - 0.3, 0.42); pushMod(F.south, 0.3, -V0 - 0.3, 0.42);
    B.colMats = colMats;
  }

  // ================================================================ PORTAL STOOP (bifurcated: a central flight up to the door, side flights down)
  const stoop = [];
  {
    const Tt = g0 + 1.3, rise = (Y.F1 - Tt) / 7, bot = gmin - 0.6;          // terrace top, riser of the central flight
    const pu0 = C - 4.9, pu1 = C + 4.9, pv1 = 3.9;
    B.box('step', pu0, bot, 0.12, pu1, Tt, pv1);                              // terrace slab / podium
    B.add('dark', new THREE.PlaneGeometry(0.9, 0.5).translate(C, Tt - 0.55, pv1 + 0.02), null, { uv: false });   // vent grille in the terrace wall (as in the photo)
    B.box('step', pu0 - 0.1, Tt - 0.0, pv1 - 0.3, pu1 + 0.1, Tt + 0.1, pv1 + 0.12);               // coping of the terrace wall
    // central flight: landing at the door sill, six treads below it
    B.box('step', C - 1.85, bot, 0.12, C + 1.85, Y.F1 - 0.0, 0.72);
    for (let k = 1; k <= 6; k++) B.box('step', C - 1.85, Tt - 0.2, 0.72 + (6 - k) * 0.3, C + 1.85, Tt + k * rise, 0.72 + (7 - k) * 0.3);
    // cheek blocks beside the flight, stepping down toward the terrace
    for (const sg of [-1, 1]) {
      const sh = new THREE.Shape(); sh.moveTo(0.12, Tt); sh.lineTo(0.12, Y.F1 + 0.95); sh.lineTo(0.72, Y.F1 + 0.95); sh.lineTo(2.55, Tt + 0.95); sh.lineTo(2.55, Tt); sh.closePath();
      const g = new THREE.ExtrudeGeometry(sh, { depth: 0.5, bevelEnabled: false }).rotateY(-Math.PI / 2);   // profile x -> v (z), depth along u
      const sx = sg < 0 ? C - 2.35 : C + 1.85;
      B.add('step', g, M(sx + 0.5, 0, 0).multiply(new THREE.Matrix4()), { uv: true });
    }
    // side flights: six treads each, running away along the facade from the terrace ends to the ground
    const fz0 = 2.5, fz1 = pv1;
    for (const sg of [-1, 1]) {
      const uEnd = sg < 0 ? pu0 : pu1, ge = gnd(uEnd + sg * 2.2, 3.2), r2 = (Tt - ge) / 7;
      for (let j = 1; j <= 6; j++) {
        const ua = uEnd + sg * (j - 1) * 0.3, ub = uEnd + sg * j * 0.3, top = Tt - j * r2;
        B.box('step', Math.min(ua, ub), Math.min(top - 0.3, ge - 0.6), fz0, Math.max(ua, ub), top, fz1);
      }
      stoop.push({ sg, uEnd, ge, r2 });
    }
    // iron rails: pickets along the terrace front, sloped runs along the side flights
    const pk = [], post = [];
    const picket = (u, v, yb, yt) => pk.push(M(u, (yb + yt) / 2, v, 0, 1, yt - yb, 1));
    for (let u = pu0 + 0.1; u <= pu1 - 0.1 + 1e-6; u += 0.13) picket(u, pv1 - 0.08, Tt + 0.1, Tt + 1.0);
    B.box('iron', pu0, Tt + 1.0, pv1 - 0.1, pu1, Tt + 1.06, pv1 - 0.06); B.box('iron', pu0, Tt + 0.12, pv1 - 0.1, pu1, Tt + 0.17, pv1 - 0.06);
    for (const u of [pu0 + 0.05, C - 2.4, C + 2.4, pu1 - 0.05]) B.box('iron', u - 0.04, Tt + 0.1, pv1 - 0.12, u + 0.04, Tt + 1.12, pv1 - 0.04);
    for (const s of stoop) {
      const { sg, uEnd, ge, r2 } = s, L = 6 * 0.3;
      for (let k = 0; k <= 12; k++) {
        const t = k / 12, u = uEnd + sg * t * L, top = Tt - Math.round(t * 6 + 0.001) * r2 - (k % 2 ? 0 : 0);
        const yb = Tt - Math.ceil(t * 6 - 1e-6) * r2;
        picket(u, pv1 - 0.08, yb + 0.05, Tt - t * 6 * r2 + 1.0);
      }
      const ang = Math.atan2(6 * r2, L), len = Math.hypot(L, 6 * r2);
      B.add('iron', new THREE.BoxGeometry(len, 0.06, 0.05), M(uEnd + sg * L / 2, Tt + 1.03 - 3 * r2, pv1 - 0.08, 0, 1, 1, 1, 0, -sg * ang));
      B.box('iron', uEnd + sg * L - 0.04, ge - 0.05, pv1 - 0.12, uEnd + sg * L + 0.04, Tt - 6 * r2 + 1.12, pv1 - 0.04);
    }
    B.pk = pk;
  }

  // ================================================================ END WALLS, REAR WALL (and the south door)
  const SDOOR = { s: 10.6 };                                          // south-end door: OSM entrance at 10.6 m from the front (wheelchair: yes)
  function plainWall(Fm, s0, s1, sList, tag, groundOf, opts = {}) {
    const bh = [], bw = [], holes = [], units = [];
    for (const s of sList) {
      if (opts.hide && opts.hide(s)) continue;
      const g = groundOf(s), isDoor = tag === 'south' && Math.abs(s - SDOOR.s) < 0.01;
      if (!isDoor && g < 52.75) { bh.push([s - 0.55, s + 0.55, 53.0, 54.3]); bw.push([s, 1.1, 53.0, 54.3]); }
      if (g < 50.65) { bh.push([s - 0.55, s + 0.55, 50.9, 52.2]); bw.push([s, 1.1, 50.9, 52.2]); }
      for (const [y0, y1] of [[Y.W1a, Y.W1b], [Y.W2a, Y.W2b]]) { holes.push([s - 0.6, s + 0.6, y0, y1]); units.push([s - 0.6, s + 0.6, y0, y1]); }
    }
    if (tag === 'south') bh.push([SDOOR.s - 0.85, SDOOR.s + 0.85, 50.3, 52.9]);
    wallOpen('rust', Fm, s0, s1, YB, Y.B, -0.9, 0, bh);
    for (const [s, w, y0, y1] of bw) windowUnit(Fm, s - w / 2, s + w / 2, y0, y1, 0, 'bsmt', { lit: R() < 0.4 });
    wallOpen('wall', Fm, s0, s1, Y.F1, Y.CAP1, -0.9, 0, holes);
    for (const u of units) windowUnit(Fm, u[0], u[1], u[2], u[3], 0, 'sash');
    const bx = opts.belt || 0;
    ebox('trim', Fm, s0 - bx, s1 + bx, Y.B, Y.F1, -0.9, 0.12);
  }
  {
    const winN = [3.6, 7.1, 10.6, 14.1];                                // s measured from the front (south wall) or from the back (north wall)
    // north end wall: s = v - V0
    plainWall(F.north, 0.9, -V0 - 0.9, winN.map((x) => -V0 - x), 'north', (s) => gnd(U0 - 0.5, V0 + s));
    // south end wall: s = -v
    plainWall(F.south, 0.9, -V0 - 0.9, winN, 'south', (s) => gnd(U1 + 0.5, -s));
    // rear (east) wall: s = U1 - u. Giauque Hall (old block, roof ~60.8) stands against it between u -11 and 18.5
    const winR = []; for (let u = -25.8; u < 24; u += 3.6) winR.push(U1 - u);
    plainWall(F.rear, 0, U1 - U0, winR, 'rear', (s) => gnd(U1 - s, V0 - 0.5), { belt: 0.12, hide: (s) => { const u = U1 - s; return u > -11.2 && u < 18.7; } });
    // the belt course covers the corners of the front belt too (front belt spans U0-0.12..U1+0.12)
    // south door: glazed double door in a reveal, a flat concrete canopy, a landing and steps up to the path
    {
      const sy0 = Math.max(g0 - 2.0, 50.3), tgx = -0.3;
      const sg = gnd(U1 + 1.2, -SDOOR.s);
      const dy0 = sg + 0.12, dy1 = dy0 + 2.45;
      B.add(glassKey('door2', true), new THREE.PlaneGeometry(1.6, 2.45).translate(SDOOR.s, (dy0 + dy1) / 2, tgx), F.south, { uv: false });
      ebox('trim', F.south, SDOOR.s - 1.05, SDOOR.s - 0.85, dy0 - 0.1, dy1 + 0.3, 0, 0.1); ebox('trim', F.south, SDOOR.s + 0.85, SDOOR.s + 1.05, dy0 - 0.1, dy1 + 0.3, 0, 0.1);
      ebox('trim', F.south, SDOOR.s - 1.05, SDOOR.s + 1.05, dy1, dy1 + 0.3, 0, 0.1);
      ebox('step', F.south, SDOOR.s - 1.3, SDOOR.s + 1.3, dy1 + 0.45, dy1 + 0.62, 0.0, 1.5);          // canopy slab
      for (const x of [-1.15, 1.15]) ebox('iron', F.south, SDOOR.s + x - 0.03, SDOOR.s + x + 0.03, dy1 + 0.1, dy1 + 0.45, 0.2, 1.45);       // hangers
      ebox('step', F.south, SDOOR.s - 1.4, SDOOR.s + 1.4, Math.min(sg, dy0) - 0.6, dy0 - 0.02, 0, 1.4);  // threshold landing
      // two steps down to the ground (the real path is 5 steps and a ramp; the ground here is level)
      B.pk2 = { dy0, sg };
    }
  }

  // ================================================================ ROOF
  {
    const E = Y.E, D = Y.DECK, O = [U0 - 0.5, U1 + 0.5, V0 - 0.5, 0.5], I = [U0 - 0.5 + RUN, U1 + 0.5 - RUN, V0 - 0.5 + RUN, 0.5 - RUN];
    const add = (pts) => B.add('tile', Quad.planar(pts), null, { uv: false });
    add([[O[0], E, O[3]], [O[1], E, O[3]], [I[1], D, I[3]], [I[0], D, I[3]]]);                  // front
    add([[O[1], E, O[2]], [O[0], E, O[2]], [I[0], D, I[2]], [I[1], D, I[2]]]);                  // rear
    add([[O[0], E, O[2]], [O[0], E, O[3]], [I[0], D, I[3]], [I[0], D, I[2]]]);                  // north
    add([[O[1], E, O[3]], [O[1], E, O[2]], [I[1], D, I[2]], [I[1], D, I[3]]]);                  // south
    // flat deck with a low curb
    B.box('deck', I[0], D - 0.04, I[2], I[1], D, I[3]);
    for (const [a, b, c, d] of [[I[0], I[2], I[1], I[2] + 0.2], [I[0], I[3] - 0.2, I[1], I[3]], [I[0], I[2], I[0] + 0.2, I[3]], [I[1] - 0.2, I[2], I[1], I[3]]]) B.box('trim', a, D, b, c, D + 0.28, d);
    // hip ridges: clay hip caps
    for (const [p, q] of [[[O[0], O[3]], [I[0], I[3]]], [[O[1], O[3]], [I[1], I[3]]], [[O[0], O[2]], [I[0], I[2]]], [[O[1], O[2]], [I[1], I[2]]]]) {
      const dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz, D - E), ang = Math.atan2(dx, dz);
      const ph = Math.hypot(dx, dz);
      B.add('trim', new THREE.BoxGeometry(0.22, 0.16, len), M((p[0] + q[0]) / 2, (E + D) / 2 + 0.03, (p[1] + q[1]) / 2, ang, 1, 1, 1, -Math.atan2(D - E, ph)));
    }
    // pavilion gables: raking cornice, tympanum, tile planes running back under the main slope
    const gh = 2.1, hw = 5.5;
    for (const pc of [U0 + PW / 2, U1 - PW / 2]) {
      const sh = new THREE.Shape(); sh.moveTo(-hw, 0); sh.lineTo(hw, 0); sh.lineTo(0, gh); sh.closePath();
      B.add('wall', new THREE.ExtrudeGeometry(sh, { depth: 0.5, bevelEnabled: false }), M(pc, E, -0.55));
      const al = Math.atan2(gh, hw), Lr = Math.hypot(hw, gh) + 0.25;
      for (const sg of [-1, 1]) {
        const mx = pc + sg * hw / 2, my = E + gh / 2, nx = sg * Math.sin(al) * 0.2, ny = Math.cos(al) * 0.2;
        B.add('trim', new THREE.BoxGeometry(Lr, 0.4, 1.17), M(mx + nx, my + ny, 0.035, 0, 1, 1, 1, 0, -sg * al));
        const ap = E + gh + 0.4 / Math.cos(al) + 0.05, lo = E + 0.42 + 0.0;
        add(sg < 0 ? [[pc - hw + 0.2, lo, -0.55], [pc, ap, -0.55], [pc, ap, -5.0], [pc - hw + 0.2, lo, -5.0]] : [[pc, ap, -0.55], [pc + hw - 0.2, lo, -0.55], [pc + hw - 0.2, lo, -5.0], [pc, ap, -5.0]]);
      }
    }
  }

  // ---- dormers: nine a side on the front and rear slopes, over the bays
  {
    const k = (Y.DECK - Y.E) / RUN;
    for (const [Fm, sOf] of [[F.front, (u) => u], [F.rear, (u) => U1 - u]]) {
      for (const bc of BAYC) {
        const s = sOf(bc), tf = -1.75, ys = Y.E + (0.5 - tf) * k, y1 = ys + 1.35 + 0.14, w = 1.45 + 0.2, dep = 1.7;
        const lit = R() < 0.4;
        ebox('wall', Fm, s - 1.45 / 2, s + 1.45 / 2, ys - 0.35, ys + 1.35, tf - dep, tf);
        B.add(glassK('dorm', lit), new THREE.PlaneGeometry(1.05, 0.95).translate(s, ys + 0.45, tf + 0.03), Fm, { uv: false });
        ebox('frame', Fm, s - 0.58, s + 0.58, ys - 0.06, ys, tf, tf + 0.08); ebox('frame', Fm, s - 0.58, s + 0.58, ys + 0.93, ys + 1.0, tf, tf + 0.08);
        ebox('trim', Fm, s - w / 2, s + w / 2, ys + 1.35, y1, tf - dep, tf + 0.14);
        // tile roof: low pitch toward the front (2 planes meeting at a ridge over the middle)
        const tf2 = tf + 0.14, tb = tf - dep, tm = (tf2 + tb) / 2, rh = 0.5, sl = s - w / 2, sr = s + w / 2;
        for (const q of [[[sl, y1, tf2], [sr, y1, tf2], [sr, y1 + rh, tm], [sl, y1 + rh, tm]], [[sl, y1 + rh, tm], [sr, y1 + rh, tm], [sr, y1, tb], [sl, y1, tb]]]) {
          const P = q.map(([a, b, c]) => new THREE.Vector3(a, b, c).applyMatrix4(Fm));
          B.add('tile', Quad.planar(P.map((p) => [p.x, p.y, p.z])), null, { uv: false });
        }
        // gable end triangles (sides)
        for (const x of [sl, sr]) {
          const g = new THREE.BufferGeometry(), pts = [[x, y1, tf2], [x, y1, tb], [x, y1 + rh, tm]].map(([a, b, c]) => new THREE.Vector3(a, b, c).applyMatrix4(Fm));
          g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flatMap((p) => [p.x, p.y, p.z]), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2)); g.computeVertexNormals();
          B.add('wall', g, null, { uv: false });
        }
      }
    }
  }

  // ---- roof deck furniture: chimneys, a vent cupola, air-handling units, pipes (as on the aerial photos)
  {
    const D = Y.DECK, kk = (Y.DECK - Y.E) / RUN;
    const onSlope = (u, v) => Y.E + (0.5 - v) * kk;
    for (const u of [-17.6, 16.4]) { const y = onSlope(u, -3.4); B.box('stone', u - 0.55, y - 0.3, -3.9, u + 0.55, y + 2.9, -2.9); B.box('trim', u - 0.68, y + 2.9, -4.02, u + 0.68, y + 3.1, -2.78); }
    // cupola (copper pyramid roof on a box), roughly over the middle of the deck
    B.box('unit', -6.5, D, -11.3, -2.0, D + 2.2, -7.0); B.box('trim', -6.65, D + 2.2, -11.45, -1.85, D + 2.35, -6.85);
    B.add('copper', new THREE.ConeGeometry(3.3, 1.5, 4).rotateY(Math.PI / 4).scale(1.0, 1, 0.9), M(-4.25, D + 3.1, -9.15), { uv: true, uvScale: 0.5 });
    B.box('unit', 7.5, D, -11.8, 12.3, D + 1.7, -8.6); B.box('metal', 7.8, D + 1.7, -11.5, 12.0, D + 1.95, -8.9);
    B.box('unit', -16.5, D, -9.6, -12.6, D + 1.4, -7.7); B.box('unit', 15.5, D, -12.2, 18.5, D + 1.2, -10.2);
    for (const [x, z] of [[-9.2, -7.2], [-8.0, -8.0], [3.2, -6.6], [4.6, -7.1], [-0.2, -12.0], [20.5, -9.5], [-20.5, -9.9]]) B.add('metal', new THREE.CylinderGeometry(0.2, 0.2, 1.8, 8), M(x, D + 0.9, z));
    B.add('metal', new THREE.CylinderGeometry(0.32, 0.32, 9, 10).rotateZ(Math.PI / 2), M(-13.5, D + 0.75, -6.4));
  }

  // ---------------------------------------------------------------- build all batched geometry
  let tris = 0;
  const bm = {};
  for (const k of B.parts.keys()) bm[k] = mats[k];
  for (const [k, list] of B.parts) {
    if (!mats[k]) { console.warn('gilman: no material', k); continue; }
    const g = mergeGeometries(list, false); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mats[k]); m.name = 'gilman_' + k;
    m.castShadow = !k.startsWith('g_') && k !== 'relief' && k !== 'band'; m.userData.noShadow = !m.castShadow;
    m.receiveShadow = true; bldg.add(m); tris += g.attributes.position.count / 3;
  }

  // ---- instanced details
  const inst = (geo, mat, list, name) => {
    if (!list.length) return null;
    const im = instanced(geo, mat, list, name); bldg.add(im); im.castShadow = true; im.receiveShadow = true;
    tris += (geo.index ? geo.index.count : geo.attributes.position.count) / 3 * list.length; return im;
  };
  inst(ionicColumn(), mats.stone, B.colMats, 'gilman_columns');
  inst(new THREE.BoxGeometry(0.3, 0.2, 0.42), mats.trim, modil, 'gilman_modillions');
  inst(new THREE.BoxGeometry(0.022, 1, 0.022), mats.iron, B.pk, 'gilman_pickets');

  // ---------------------------------------------------------------- lights (night / dusk): door lamp, south door, two washes on the colonnade
  if (NIGHT || DUSK) {
    const k = NIGHT ? 1 : 0.5;
    const pl = new THREE.PointLight(0xffc477, 9 * k, 12, 1.6); pl.position.set(C, Y.F1 + 3.4, 1.6); bldg.add(pl);
    const ps = new THREE.PointLight(0xffc477, 6 * k, 9, 1.6); ps.position.set(U1 + 1.0, B.pk2.dy0 + 2.4, -SDOOR.s); bldg.add(ps);
    for (const c of [C - 12, C + 12]) {
      const sp = new THREE.SpotLight(0xffd9a0, 70 * k, 30, 0.8, 1.0, 1.5);
      sp.position.set(c, Y.F1 - 1.0, 8.5); sp.target.position.set(c, Y.W2a, -0.5); bldg.add(sp, sp.target);
    }
    // glowing lamp glass over the door
    const lg = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshStandardMaterial({ color: 0xf2e6c0, emissive: 0xffcf7a, emissiveIntensity: NIGHT ? 3 : 1.5 }));
    lg.position.set(C, Y.W1b - 0.25, -0.65); lg.castShadow = false; bldg.add(lg);
  }

  root.userData.triangles = Math.round(tris);
  window.__gilmanTris = Math.round(tris);
  console.log('[gilman] triangles ~', Math.round(tris), 'build ms', Math.round(performance.now() - t0));
  return root;

  // ---- Ionic column (engaged): square plinth, base mouldings, 24-flute shaft, echinus, volute bolster, abacus. origin: bottom centre
  function ionicColumn() {
    const D = 1.0, Rr = D / 2, baseH = 0.4, capH = 0.8, shaftH = 8.9 - baseH - capH, parts = [];
    parts.push(new THREE.BoxGeometry(D * 1.35, 0.14, D * 1.35).translate(0, 0.07, 0));
    parts.push(lathe([[0, 0.14], [Rr * 1.22, 0.14], [Rr * 1.22, 0.2], [Rr * 1.1, 0.28], [Rr * 1.14, 0.33], [Rr * 1.0, baseH], [0, baseH]], 24));
    const nF = 24, Rt = Rr * 0.9, fd = Rr * 0.07, N = nF * 3, rings = 6, pos = [], uv = [], idx = [];
    for (let j = 0; j <= rings; j++) {
      const t = j / rings, y = baseH + t * shaftH, rr = Rr - (Rr - Rt) * Math.max(0, (t - 0.3) / 0.7), ef = Math.min(1, t / 0.03, (1 - t) / 0.03);
      for (let i = 0; i <= N; i++) { const a = (i / N) * Math.PI * 2, f = (i % 3) / 3, fl = f < 0.2 ? 0 : Math.sin(Math.PI * (f - 0.2) / 0.8); const r = rr - fd * fl * Math.max(0, ef); pos.push(Math.sin(a) * r, y, Math.cos(a) * r); uv.push(i / N * 3, t * 6); }
    }
    for (let j = 0; j < rings; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + N + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    const sh = new THREE.BufferGeometry(); sh.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); sh.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); sh.setIndex(idx); sh.computeVertexNormals(); parts.push(sh);
    const y = baseH + shaftH;
    parts.push(lathe([[Rt, y], [Rt * 1.04, y + 0.06], [Rt * 1.2, y + 0.2], [Rt * 1.12, y + 0.32], [0, y + 0.32]], 20));
    parts.push(new THREE.BoxGeometry(D * 1.2, 0.2, D * 0.95).translate(0, y + 0.42, 0));
    parts.push(new THREE.BoxGeometry(D * 1.75, 0.1, D * 1.25).translate(0, y + 0.69, 0));
    for (const sx of [-1, 1]) {
      parts.push(new THREE.CylinderGeometry(0.19, 0.19, D * 0.95, 12).rotateX(Math.PI / 2).translate(sx * D * 0.62, y + 0.4, 0));
      for (const sz of [-1, 1]) parts.push(new THREE.TorusGeometry(0.12, 0.035, 6, 12).translate(sx * D * 0.62, y + 0.4, sz * D * 0.48));
    }
    const g = mergeGeometries(parts.map(clean), false); boxUV(g, 0.5); return g;
  }
}
