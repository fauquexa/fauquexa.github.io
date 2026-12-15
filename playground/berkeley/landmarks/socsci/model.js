// Social Sciences Building (Barrows Hall until 2020; UC Berkeley, 1964, Aleck L. Wilson & Associates; seismic retrofit with
// new end shear walls and floor-line collector beams by Murakami/Nelson and Degenkolb, 2000s) - hand-built landmark, pass 2 (opus).
// See opus/NOTES.md for the ground truth and opus/refs/INDEX.md for the photos. The building, from the photos:
// * an eight-storey slab, 90.25 x 24.7 m, on the campus grid rotated 9.1 deg, plus a ninth-floor open loggia under a big flat
//   roof slab on slender cream posts (13 bays of 6.94 m); the loggia's back wall is coral red, some bays glazed, some with a
//   panel of small square holes; above each of the nine middle bays on both long sides the roof slab is cut open over the
//   balcony and the red wall rises into the opening;
// * the long faces: a cream concrete grid in the middle eight bays (pilasters on the bay lines, a projecting band at every floor
//   line, two windows a bay), and at both ends the taupe panelled "C" shear walls (west 2 bays, east 3 bays) with deep punched
//   windows; the end faces are shear wall too;
// * at the EAST end the passage (Alain's "little tunnel"): a 6.3 m wide, 3.85 m high drive-through under the building from the
//   north plaza to the south (OSM way 506668431, covered=yes), lobby glazing in blue mullions on its west side, a plain wall on
//   the east, red-brick edging, blue fascia bands over the openings; the east-block doors open beside it on both faces;
// * two low cream wings on the north face with the main entrance court between them, reached up six steps under the
//   "SOCIAL SCIENCES" canopy; at the west end the ground falls to Barrow Lane: a stair up to the north-west door and a ramp
//   down along the west face behind a concrete retaining wall; a red-walled penthouse on the roof.
// Local frame: origin at the slab's north-west corner (OSM), x = u east along the north face, z = v south, y absolute.
import * as THREE from 'three';
import { Batcher, M, instanced } from '../doe/lib.js';
import { envGradient, envNight, rng } from '../doe/tex.js?v=2';
import { stuccoTex, panelTex, winTex, tallTex, lobbyTex, doorTex, perfTex, railTex, signTex, brickTex } from './tex.js?v=3';
import { splitTrees } from '../trees/model.js';
import { zbias } from '../trees/zbias.js';

// ------------------------------------------------------------------ frame
const O = [-58.6, 216.8], PHI = 9.1 * Math.PI / 180;
const UX = [Math.cos(PHI), -Math.sin(PHI)], VZ = [Math.sin(PHI), Math.cos(PHI)];
export const toWorld = (u, v) => [O[0] + UX[0] * u + VZ[0] * v, O[1] + UX[1] * u + VZ[1] * v];
export const toLocal = (x, z) => { const dx = x - O[0], dz = z - O[1]; return [dx * UX[0] + dz * UX[1], dx * VZ[0] + dz * VZ[1]]; };

// OSM outline (relation 11307389: four outer ways, one ring), world metres
export const RING = [[2.6, 206.9], [11.1, 205.5], [25.1, 203.2], [30.5, 202.4], [34.5, 227.1], [29.0, 228.1], [15.6, 230.4], [-54.8, 241.2], [-58.6, 216.8], [-46.9, 214.9], [-44.1, 214.4], [-44.6, 210.7], [-47.0, 196.3], [-30.9, 193.9], [-28.2, 193.4], [-27.1, 200.5], [-32.7, 201.4], [-30.9, 212.3], [-21.1, 210.7], [-11.0, 209.1], [-12.9, 197.8], [-18.8, 198.8], [-19.9, 191.9], [-17.4, 191.5], [-0.3, 188.8]];
export const L = 90.25, W = 24.7;                    // the slab (u 0..L, v 0..W)
const BAY = L / 13;                                  // 13 bays of 6.94 m (loggia posts; the grid's pilasters)
const UW = 2 * BAY, UE = 10 * BAY;                   // cream grid between the west (2 bays) and east (3 bays) shear-wall blocks
// heights: ground floor 4.2 m, floors 2-8 at 3.35 m, the loggia (ninth) floor 3.7 m to the roof soffit
const G = 39.45, H1 = 4.2, FH = 3.35;
const LV = (k) => (k <= 1 ? G : G + H1 + (k - 2) * FH);   // floor k level (1 = ground)
const Y9 = LV(9), YS = Y9 + 3.7, RT = YS + 0.85;           // loggia floor, roof soffit, roof top
const PH0 = RT, PH1 = RT + 2.2;                             // penthouse
const OH_L = 2.0, OH_E = 3.0;                               // roof overhang: long sides / ends
const LD = 1.9;                                             // loggia depth (red wall set back from the faces)
// the east passage (OSM covered service way 506668431 at u 84.8; photos sv_N_tunnel_*, sv_S_tunnel_*, sv_tunnel_in_*)
export const TUN = { u0: 82.6, u1: 88.9, h: 3.85 };
const TH = G + TUN.h;
// end-block window columns (photo crop1: 4 in the west block, 6 in the east block, about 3.1 m apart)
const COLS_W = [2.2, 5.3, 8.4, 11.5], COLS_E = [72.55, 75.65, 78.75, 81.85, 84.95, 88.05];
// low wings on the north face (OSM ways 826537152 west, 826537150 east), squared to the local grid
const WING_B = [[14.7, 28.06, -18.4, 0], [28.06, 33.7, -18.4, -11.1]];
const WING_A = [[48.2, 62.0, -18.45, 0], [42.15, 48.2, -18.45, -11.5]];
const WING_H = 5.5;                                        // parapet top above G
const CANOPY = [[30.97, 44.68, -23.3, -18.4], [33.7, 42.15, -18.4, -9.4]];   // OSM building=roof way 1034706054
const STEPS = { u0: 35.0, u1: 40.6, v0: -24.4 };          // six steps down to the walk (OSM 1034706056 at u 37.7)
const DOORS = { n: 78.8, s: 79.3, nw: 11.85, court: [35.6, 40.4] };

// ------------------------------------------------------------------ carving (unchanged from pass 1)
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
// 1. the old zone model's ground-floor walls and the clipped hedges along both long faces are tall triangles from y 32.9 whose
//    centroids sit under carveAboveY or just outside the footprint (they stood in the passage and in front of the south door):
//    clear the zone layer 4 m round the building down to y 34
// 2. the passage, to the ends of its own paving: clear the old site features in it too
export const carveRegions = [
  { poly: offsetRing(RING, 4.0), aboveY: 34.0, layers: ['zone'] },
  { poly: [[82.2, -1.1], [89.4, -1.1], [89.4, W + 1.1], [82.2, W + 1.1]].map(([u, v]) => toWorld(u, v)), aboveY: 39.0, layers: ['zone', 'props', 'site'] },
];

// ------------------------------------------------------------------ solids (world coordinates), for the scripted tree-clip check
const inR = (u, v, r, m) => u > r[0] - m && u < r[1] + m && v > r[2] - m && v < r[3] + m;
export function isSolid(x, y, z, m = 0) {
  const [u, v] = toLocal(x, z);
  if (y > YS - m && y < RT + m && u > -OH_E - m && u < L + OH_E + m && v > -OH_L - m && v < W + OH_L + m) return true;   // roof slab
  if (y > RT - m && y < PH1 + 2.6 + m && u > 12 - m && u < 79.7 + m && v > 6 - m && v < 19 + m) return true;            // penthouse, overrun
  if (y < YS + m && u > -0.2 - m && u < L + 0.2 + m && v > -0.2 - m && v < W + 0.2 + m) return true;                  // the slab
  for (const r of [...WING_A, ...WING_B]) if (y < G + WING_H + m && inR(u, v, r, m)) return true;
  for (const r of CANOPY) if (y < G + 6.6 + m && y > G + 5.9 - m && inR(u, v, r, m)) return true;
  if (y < G + 1.1 + m && ((u > -2.3 - m && u < 0 && v > -4.9 - m && v < 17.6 + m) || (u > -1 - m && u < 11.9 + m && v > -4.9 - m && v < 0))) return true;   // west ramp, NW stair
  return false;
}

// ------------------------------------------------------------------ build
export async function build(THREE_, ctx) {
  const T = ctx.time || 'day', NIGHT = T === 'night', DUSK = T === 'dusk';
  const t0 = performance.now();
  const root = new THREE.Group(); root.name = 'socsci';
  const bldg = new THREE.Group(); bldg.position.set(O[0], 0, O[1]); bldg.rotation.y = PHI; root.add(bldg);
  const B = new Batcher(), R = rng(1964);
  const gAt = (u, v) => { const [x, z] = toWorld(u, v); return ctx.sampleGround(x, z); };
  const gMin = (u0, u1, v0, v1, n = 6) => { let m = 1e9; for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) m = Math.min(m, gAt(u0 + (u1 - u0) * i / n, v0 + (v1 - v0) * j / n)); return m; };
  const info = (window.__socsciInfo = {});

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const LIFT = NIGHT ? 0 : DUSK ? 0.08 : 0.28;
  const WARM = 0x4d473c;
  const rep = (t, ru, rv = ru, ou = 0, ov = 0) => { t.repeat.set(ru, rv); t.offset.set(ou, ov); return t; };
  const frac = (x) => x - Math.floor(x);
  const panelOff = -frac(LV(2) / FH);
  const mats = {
    cream: std({ map: rep(stuccoTex({ seed: 3, base: [236, 233, 220] }), 0.25), roughness: 0.9, emissive: WARM, emissiveIntensity: LIFT }),
    pil: std({ map: rep(stuccoTex({ seed: 4, base: [244, 242, 234] }), 0.25), roughness: 0.88, emissive: WARM, emissiveIntensity: LIFT }),
    taupe: std({ map: rep(panelTex({ seed: 5 }), 1 / 3.1, 1 / FH, -frac(0.65 / 3.1), panelOff), roughness: 0.93, emissive: WARM, emissiveIntensity: LIFT * 0.9 }),
    wing: std({ map: rep(stuccoTex({ seed: 6, base: [228, 220, 196] }), 0.25), roughness: 0.9, emissive: WARM, emissiveIntensity: LIFT }),
    post: std({ map: rep(stuccoTex({ seed: 7, base: [236, 232, 218] }), 0.25), roughness: 0.88, emissive: WARM, emissiveIntensity: LIFT }),
    red: std({ map: rep(perfTex({ holes: false }), 1 / BAY, 1 / 3.7, 0, -frac(Y9 / 3.7)), roughness: 0.85, emissive: 0x3a120c, emissiveIntensity: LIFT }),
    redP: std({ map: rep(perfTex({ holes: true }), 1 / BAY, 1 / 3.7, 0, -frac(Y9 / 3.7)), roughness: 0.85, emissive: 0x3a120c, emissiveIntensity: LIFT }),
    slab: std({ color: 0xe2e8ea, roughness: 0.75, emissive: WARM, emissiveIntensity: LIFT * 0.6 }),
    soffit: std({ color: 0x8aa3ba, roughness: 0.85, emissive: 0x6c8296, emissiveIntensity: NIGHT ? 0.05 : DUSK ? 0.3 : 0.75 }),
    roof: std({ color: 0xc8c8c2, roughness: 0.95 }),
    blue: std({ color: 0x2a62b5, roughness: 0.45, metalness: 0.25, envMap: env, envMapIntensity: 0.4 }),
    navy: std({ color: 0x2b3850, roughness: 0.7, emissive: 0x1c2638, emissiveIntensity: NIGHT ? 0 : 0.5 }),
    concrete: std({ color: 0xaaa9a3, roughness: 0.95, emissive: 0x3c3c3a, emissiveIntensity: LIFT * 0.5 }),
    paving: std({ color: 0xaaa59b, roughness: 0.95 }),
    brick: std({ map: rep(brickTex(), 1, 1), roughness: 0.95 }),
    ceil: std({ color: 0xcac5b9, roughness: 0.95, emissive: 0xb8b0a0, emissiveIntensity: NIGHT ? 0.25 : DUSK ? 0.35 : 0.7 }),
    twall: std({ map: rep(stuccoTex({ seed: 8, base: [170, 162, 138] }), 0.25), roughness: 0.95, emissive: 0x6a6250, emissiveIntensity: NIGHT ? 0.1 : DUSK ? 0.25 : 0.55 }),
    rail: std({ map: rep(railTex(), 0.5, 1 / 1.1, 0, -frac(Y9 / 1.1)), transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.4 }),
    pipe: std({ color: 0x9aa0a2, roughness: 0.4, metalness: 0.6, envMap: env, envMapIntensity: 0.4 }),
    metal: std({ color: 0x8a8e8e, roughness: 0.5, metalness: 0.45, envMap: env, envMapIntensity: 0.3 }),
    sign: std({ map: signTex(), transparent: true, alphaTest: 0.4, roughness: 0.5, metalness: 0.5 }),
    lobby: std({ map: rep(lobbyTex({ lit: false }), 1 / 3.0, 1 / 3.4), metalness: 0.3, roughness: 0.2, envMap: env, envMapIntensity: 0.5, emissive: 0xffffff, emissiveMap: rep(lobbyTex({ lit: true }), 1 / 3.0, 1 / 3.4), emissiveIntensity: NIGHT ? 0.9 : DUSK ? 0.6 : 0 }),
    lamp: std({ color: 0xf2efe4, roughness: 0.5, emissive: 0xffe0a8, emissiveIntensity: NIGHT ? 1.6 : DUSK ? 0.9 : 0.7 }),
  };
  const EI = NIGHT ? 1.5 : DUSK ? 1.1 : 0.0;
  const glass = (day, on, lit) => std({ map: day, metalness: 0.3, roughness: 0.18, envMap: env, envMapIntensity: NIGHT ? 0.2 : 0.55, emissive: lit ? 0xffffff : 0x000000, emissiveMap: lit ? on : null, emissiveIntensity: lit ? EI : 0 });

  // ---------------------------------------------------------------- geometry helpers (local u / y / v)
  const box = (key, u0, u1, y0, y1, v0, v1) => { if (u1 - u0 > 1e-4 && y1 - y0 > 1e-4 && v1 - v0 > 1e-4) B.box(key, u0, y0, v0, u1, y1, v1); };
  // a face: s runs along it (u on the long faces, v on the ends), t is the outward distance from the face line
  const FACES = {
    N: { th: Math.PI, P: (s, t) => [s, -t] }, S: { th: 0, P: (s, t) => [s, W + t] },
    Wf: { th: -Math.PI / 2, P: (s, t) => [-t, s] }, E: { th: Math.PI / 2, P: (s, t) => [L + t, s] },
  };
  const fbox = (key, f, s0, s1, y0, y1, t0, t1) => { const a = f.P(s0, t0), b = f.P(s1, t1); box(key, Math.min(a[0], b[0]), Math.max(a[0], b[0]), y0, y1, Math.min(a[1], b[1]), Math.max(a[1], b[1])); };
  const fM = (f, s, y, t, w, h) => { const p = f.P(s, t); return M(p[0], y, p[1], f.th, w, h, 1); };
  const fplane = (key, f, s0, s1, y0, y1, t, uv = true) => B.add(key, new THREE.PlaneGeometry(1, 1), fM(f, (s0 + s1) / 2, (y0 + y1) / 2, t, s1 - s0, y1 - y0), { uv });
  function wallOpen(key, f, s0, s1, y0, y1, t0, t1, holes) {     // a wall slab with rectangular holes [s0, s1, y0, y1]
    const hs = holes.filter((h) => h[3] > y0 && h[2] < y1 && h[1] > s0 && h[0] < s1);
    const ys = [...new Set([y0, y1, ...hs.flatMap((h) => [h[2], h[3]])])].filter((y) => y >= y0 - 1e-6 && y <= y1 + 1e-6).sort((a, b) => a - b);
    for (let i = 0; i < ys.length - 1; i++) {
      const ya = ys[i], yb = ys[i + 1], ym = (ya + yb) / 2;
      const cut = hs.filter((h) => h[2] < ym && h[3] > ym).sort((a, b) => a[0] - b[0]);
      let s = s0;
      for (const h of cut) { if (h[0] > s + 1e-3) fbox(key, f, s, h[0], ya, yb, t0, t1); s = Math.max(s, h[1]); }
      if (s1 > s + 1e-3) fbox(key, f, s, s1, ya, yb, t0, t1);
    }
  }
  const win = { off: [], on: [] }, tall = { off: [], on: [] }, doors = [];
  const addWin = (list, f, s, y0, w, h, t, p = 0.5) => { (R() < p ? list.on : list.off).push(fM(f, s, y0 + h / 2, t, w, h)); };
  let nWin = 0;
  const faceGround = (f, s0, s1) => { let m = 1e9; for (let k = 0; k <= 8; k++) { const p = f.P(s0 + (s1 - s0) * k / 8, 0.6); m = Math.min(m, gAt(p[0], p[1])); } return m; };

  // ================================================================ the long faces (N and S)
  const WINGS = [...WING_A, ...WING_B];
  const behindWing = (u, y) => WINGS.some((r) => r[3] === 0 && u > r[0] - 0.8 && u < r[1] + 0.8) && y < G + WING_H + 0.4;
  for (const side of ['N', 'S']) {
    const f = FACES[side], north = side === 'N';
    const foot = Math.min(G - 0.6, faceGround(f, -0.5, L + 0.5) - 0.6);
    // ---- the cream grid (u UW..UE): infill wall with the windows, pilasters on the bay lines, a band at every floor line
    {
      const holes = [];
      for (let b = 2; b < 10; b++) for (const fr of [0.27, 0.73]) {
        const s = (b + fr) * BAY;
        for (let k = 2; k <= 8; k++) {
          const y0 = LV(k) + 1.0, h = 1.75, w = 1.45;
          if (north && behindWing(s, y0)) continue;
          holes.push([s - w / 2, s + w / 2, y0, y0 + h]); addWin(win, f, s, y0, w, h, -0.43); nWin++;
        }
        // ground floor: tall windows on the south face and in the entrance court; the court doors
        const inCourt = s > 28.3 && s < 47.9;
        if (!north || inCourt || s > 62.4) {
          if (north && DOORS.court.some((d) => Math.abs(s - d) < 1.6)) continue;
          const y0 = G + 0.45, h = 3.1, w = 1.5;
          holes.push([s - w / 2, s + w / 2, y0, y0 + h]); addWin(tall, f, s, y0, w, h, -0.43, 0.55); nWin++;
        }
      }
      if (north) for (const d of DOORS.court) {                                     // main doors in the court (photos flickr_ets_entrance, sv_N_entrance_steps)
        holes.push([d - 1.3, d + 1.3, G, G + 2.95]); doors.push(fM(f, d, G + 1.45, -0.35, 2.5, 2.9));
        fbox('blue', f, d - 1.38, d - 1.28, G, G + 3.0, -0.45, -0.3); fbox('blue', f, d + 1.28, d + 1.38, G, G + 3.0, -0.45, -0.3);
      }
      wallOpen('cream', f, UW, UE, foot, Y9, -0.55, -0.3, holes);
      for (let b = 2; b <= 10; b++) {                                                // pilasters
        const s = b * BAY, y0 = north && behindWing(s, G) ? G + WING_H - 0.2 : foot;
        fbox('pil', f, s - 0.36, s + 0.36, y0, Y9 - 0.45, -0.3, 0.0);
      }
      for (let k = 2; k <= 8; k++) {                                                 // floor-line bands (the retrofit's collector beams)
        const y = LV(k);
        if (north) {
          let s = UW;
          for (const r of WINGS.filter((r) => r[3] === 0 && y < G + WING_H + 0.4).sort((a, b) => a[0] - b[0])) { if (r[0] > s) fbox('pil', f, s, r[0], y - 0.12, y + 0.4, -0.3, -0.06); s = Math.max(s, r[1]); }
          if (UE > s) fbox('pil', f, s, UE, y - 0.12, y + 0.4, -0.3, -0.06);
        } else fbox('pil', f, UW, UE, y - 0.12, y + 0.4, -0.3, -0.06);
      }
      if (north) {                                                                   // small blue canopy over the court doors
        fbox('blue', f, DOORS.court[0] - 2.2, DOORS.court[1] + 2.2, G + 3.25, G + 3.55, -0.3, 1.6);
        fbox('navy', f, DOORS.court[0] - 2.15, DOORS.court[1] + 2.15, G + 3.22, G + 3.25, -0.3, 1.55);
      }
    }
    // ---- the shear-wall blocks at both ends (taupe panels, deep punched windows)
    for (const [s0, s1, cols] of [[-0.15, UW, COLS_W], [UE, L + 0.15, COLS_E]]) {
      const east = s0 > 40, holes = [];
      for (const s of cols) for (let k = 2; k <= 8; k++) { const y0 = LV(k) + 0.95, w = 1.4, h = 1.6; holes.push([s - w / 2, s + w / 2, y0, y0 + h]); addWin(win, f, s, y0, w, h, -0.48); nWin++; }
      const gf = east ? (north ? 'eN' : 'eS') : (north ? 'wN' : 'wS');
      if (east) holes.push([TUN.u0, TUN.u1, foot - 1, TH]);                         // the passage
      if (gf === 'eN') {                                                             // north: the door beside the passage, a small window
        holes.push([DOORS.n - 1.2, DOORS.n + 1.2, G, G + 2.75]); doors.push(fM(f, DOORS.n, G + 1.375, -0.3, 2.4, 2.75));
        holes.push([72.5, 73.9, G + 1.0, G + 2.3]); addWin(win, f, 73.2, G + 1.0, 1.4, 1.3, -0.3);
      }
      if (gf === 'eS') holes.push([UE, TUN.u0, foot - 1, TH]);                      // south: the ground floor stands back under a soffit
      if (gf === 'wN') { holes.push([DOORS.nw - 1.2, DOORS.nw + 1.2, G, G + 2.75]); doors.push(fM(f, DOORS.nw, G + 1.375, -0.3, 2.4, 2.75)); }
      if (gf === 'wS') holes.push([6.5, 7.9, G + 1.0, G + 2.4]), addWin(win, f, 7.2, G + 1.0, 1.4, 1.4, -0.3);
      wallOpen('taupe', f, s0, s1, foot, Y9 - 0.45, -0.5, 0.15, holes);
      if (gf === 'eS') {
        const fs = FACES.S;
        const hs = [[DOORS.s - 1.05, DOORS.s + 1.05, G, G + 2.7], [71.0, 75.5, G + 0.5, G + 3.2]];
        wallOpen('taupe', fs, UE, TUN.u0, Math.min(G - 0.6, faceGround(fs, UE, TUN.u0) - 0.6), TH, -1.55, -1.2, hs);
        doors.push(fM(fs, DOORS.s, G + 1.35, -1.25, 2.1, 2.7));
        B.add('lobby', new THREE.PlaneGeometry(1, 1), fM(fs, 73.25, G + 1.85, -1.24, 4.5, 2.7));
        fbox('soffit', fs, UE, TUN.u0, TH - 0.04, TH, -1.55, 0.15);
        fbox('blue', fs, UE - 0.02, TUN.u1 + 0.02, TH - 0.05, TH + 0.4, 0.15, 0.4);   // blue fascia along the soffit edge and over the passage
      }
      if (gf === 'eN') { fbox('blue', f, 74.4, TUN.u1, TH - 0.02, TH + 0.36, 0.15, 0.85); fbox('navy', f, 74.45, TUN.u1, TH - 0.05, TH - 0.02, 0.15, 0.8); }
      if (gf === 'wN') { fbox('blue', f, 7.0, UW - 0.1, TH - 0.02, TH + 0.36, 0.15, 1.3); fbox('navy', f, 7.05, UW - 0.1, TH - 0.05, TH - 0.02, 0.15, 1.25); }
    }
    // ---- top of the walls: the band carrying the loggia floor, all along
    fbox('pil', f, -0.15, L + 0.15, Y9 - 0.45, Y9 + 0.05, -0.5, 0.17);
  }

  // ================================================================ the end faces (W and E): shear walls, a single / pair / single window rhythm
  for (const side of ['Wf', 'E']) {
    const f = FACES[side], east = side === 'E', holes = [];
    const foot = Math.min(G - 0.6, faceGround(f, -0.5, W + 0.5) - 0.6);
    const cols = [[6.2, east ? 5 : 2], [10.6, east ? 3 : 2], [14.1, east ? 3 : 2], [18.5, east ? 5 : 2]];   // photos flickr_f7 (east), sv_W_end_SW (west)
    for (const [s, from] of cols) for (let k = from; k <= 8; k++) { const y0 = LV(k) + 0.95, w = 1.4, h = 1.6; holes.push([s - w / 2, s + w / 2, y0, y0 + h]); addWin(win, f, s, y0, w, h, -0.48); nWin++; }
    wallOpen('taupe', f, -0.15, W + 0.15, foot, Y9 - 0.45, -0.5, 0.15, holes);
    fbox('pil', f, -0.15, W + 0.15, Y9 - 0.45, Y9 + 0.05, -0.5, 0.17);
    fbox('concrete', f, -0.15, W + 0.15, foot, Math.max(foot + 0.1, G - 0.05), 0.15, 0.3);   // plinth where the ground falls away
  }

  // ================================================================ the east passage
  {
    // the floor follows the terrain point by point (the ground rises ~0.4 m to the east at the south mouth, so one height per
    // cross-section would leave a ledge the walker cannot step onto); each vertex takes the highest ground within 0.45 m, + 5 cm,
    // so no lump of terrain pokes through between vertices
    const flMemo = new Map();
    const fl = (u, v) => { const k = u.toFixed(2) + ',' + v.toFixed(2); if (!flMemo.has(k)) { let m = gAt(u, v); for (const [du, dv] of [[0.45, 0], [-0.45, 0], [0, 0.45], [0, -0.45]]) m = Math.max(m, gAt(u + du, v + dv)); flMemo.set(k, m + 0.05); } return flMemo.get(k); };
    const ribbon = (key, u0, u1, v0, v1, lift = 0) => {
      const n = Math.max(2, Math.ceil((v1 - v0) / 0.6)), nu = Math.max(1, Math.ceil((u1 - u0) / 0.8)), pos = [], idx = [];
      for (let i = 0; i <= n; i++) {
        const v = v0 + (v1 - v0) * i / n;
        for (let k = 0; k <= nu; k++) { const u = u0 + (u1 - u0) * k / nu; pos.push(u, fl(u, v) + lift, v); }
        if (i < n) for (let k = 0; k < nu; k++) { const a = i * (nu + 1) + k, b = a + nu + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(pos.flatMap((p, k) => k % 3 === 1 ? [] : [p / 2]), 2)); g.setIndex(idx); g.computeVertexNormals();
      B.add(key, g.toNonIndexed());
    };
    ribbon('paving', TUN.u0, TUN.u1, -1.2, W + 1.2);
    ribbon('brick', TUN.u0, TUN.u0 + 0.45, -1.2, W + 1.2, 0.012); ribbon('brick', TUN.u1 - 0.45, TUN.u1, -1.2, W + 1.2, 0.012);
    for (const vm of [0.2, W - 0.2]) ribbon('brick', TUN.u0 + 0.45, TUN.u1 - 0.45, vm - 0.25, vm + 0.25, 0.012);
    const gLo = gMin(TUN.u0, TUN.u1, 0, W, 4) - 0.6;
    box('ceil', TUN.u0, TUN.u1, TH, TH + 0.25, -0.15, W + 0.15);                   // ceiling (the second floor's slab)
    box('twall', TUN.u1, L - 0.5, gLo, TH, 0.5, W - 0.5);                           // east wall (solid: the corner piers)
    // west wall: lobby glazing in blue mullions on a low curb, plain wall at the two ends
    box('twall', TUN.u0 - 0.35, TUN.u0, gLo, TH, 0.5, 2.4); box('twall', TUN.u0 - 0.35, TUN.u0, gLo, TH, W - 2.4, W - 0.5);
    box('twall', TUN.u0 - 0.35, TUN.u0, gLo, G + 0.3, 2.4, W - 2.4); box('twall', TUN.u0 - 0.35, TUN.u0, TH - 0.5, TH, 2.4, W - 2.4);
    B.add('lobby', new THREE.PlaneGeometry(1, 1), M(TUN.u0 - 0.12, (G + 0.3 + TH - 0.5) / 2, W / 2, Math.PI / 2, W - 4.8, TH - 0.5 - G - 0.3, 1));
    box('concrete', TUN.u0, TUN.u0 + 0.12, gLo, G + 0.3, 2.4, W - 2.4);
    // mouths: the dark beam under the slab edge
    for (const [v0, v1] of [[-0.15, 0.5], [W - 0.5, W + 0.15]]) box('navy', TUN.u0, TUN.u1, TH - 0.02, TH + 0.45, v0, v1);
    // ceiling lights (lit at dusk and night)
    for (let v = 3; v < W - 2; v += 4.5) for (const u of [TUN.u0 + 1.9, TUN.u1 - 1.9]) box('lamp', u - 0.3, u + 0.3, TH - 0.03, TH, v - 0.3, v + 0.3);
    info.tunnel = { u0: TUN.u0, u1: TUN.u1, clear: +(TUN.u1 - TUN.u0).toFixed(2), height: TUN.h, floor: [+fl(85.75, 0).toFixed(2), +fl(85.75, W / 2).toFixed(2), +fl(85.75, W).toFixed(2)], north: toWorld(85.75, -1).map((x) => +x.toFixed(2)), south: toWorld(85.75, W + 1).map((x) => +x.toFixed(2)) };
  }

  // ================================================================ the loggia (ninth floor), the roof slab with its bay openings, the penthouse
  {
    box('paving', 0.0, L, Y9, Y9 + 0.03, 0.0, W);                                  // balcony floor
    const redK = (side, b) => (side === 'N' ? [1, 5, 6, 7, 11] : [2, 4, 8, 9, 12]).includes(b) ? 'redP' : 'red';
    // the red wall, set back LD from every face, rising into the roof openings over bays 2..10
    for (const side of ['N', 'S']) {
      const f = FACES[side];
      for (let b = 0; b < 13; b++) {
        const s0 = Math.max(LD, b * BAY), s1 = Math.min(L - LD, (b + 1) * BAY), open = b >= 2 && b <= 10;
        const holes = [];
        if (redK(side, b) === 'red' && b > 0 && b < 12) { const c = (b + 0.5) * BAY; holes.push([c - 1.35, c + 1.35, Y9 + 0.15, Y9 + 2.55]); addWin(win, f, c, Y9 + 0.15, 2.7, 2.4, -LD - 0.08, 0.6); }
        wallOpen(redK(side, b), f, s0, s1, Y9, open ? RT - 0.02 : YS, -LD - 0.3, -LD, holes);
      }
      for (let b = 0; b <= 13; b++) { const s = Math.min(L - 0.4, Math.max(0.4, b * BAY)); fbox('post', f, s - 0.38, s + 0.38, Y9, YS, -0.76, 0.0); }   // posts
      for (let b = 0; b < 13; b++) fplane('rail', f, b * BAY + 0.38, (b + 1) * BAY - 0.38, Y9, Y9 + 1.1, -0.12);
    }
    for (const side of ['Wf', 'E']) {
      const f = FACES[side];
      wallOpen('red', f, LD, W - LD, Y9, YS, -LD - 0.3, -LD, [[W / 2 - 1.3, W / 2 + 1.3, Y9 + 0.15, Y9 + 2.55]]);
      addWin(win, f, W / 2, Y9 + 0.15, 2.6, 2.4, -LD - 0.08, 0.6);
      for (const s of [W / 3, 2 * W / 3]) fbox('post', f, s - 0.38, s + 0.38, Y9, YS, -0.76, 0.0);
      for (let k = 0; k < 3; k++) fplane('rail', f, k * W / 3 + 0.38, (k + 1) * W / 3 - 0.38, Y9, Y9 + 1.1, -0.12);
    }
    box('soffit', LD + 0.3, L - LD - 0.3, YS - 0.3, YS, LD + 0.3, W - LD - 0.3);     // (the inside, never seen: closes the red box)
    // roof slab: solid centre and edges, a row of openings over bays 2..10 on each long side (aerial_google_z20)
    const slab = (u0, u1, v0, v1, edge = true) => {
      box('slab', u0, u1, YS + 0.02, RT, v0, v1);
      box('soffit', u0, u1, YS, YS + 0.02, v0, v1);
      if (edge) box('roof', u0 + 0.05, u1 - 0.05, RT, RT + 0.02, v0 + 0.05, v1 - 0.05);
    };
    const OV0 = -0.7, OV1 = LD + 0.3;                                                // opening across the balcony and the slab edge
    slab(-OH_E, L + OH_E, OV1, W - OV1);
    slab(-OH_E, L + OH_E, -OH_L, OV0); slab(-OH_E, L + OH_E, W - OV0, W + OH_L);
    for (const [v0, v1] of [[OV0, OV1], [W - OV1, W - OV0]]) {
      let u = -OH_E;
      for (let b = 2; b <= 10; b++) {
        const a = b * BAY + 0.95, c = (b + 1) * BAY - 0.95;
        slab(u, a - 0.5, v0, v1); u = c + 0.5;
        // the opening's sides flare outwards (white), as in the photos: two sloped faces over a soffit strip
        for (const [x0, x1] of [[a, a - 0.5], [c, c + 0.5]]) {
          const g = new THREE.BufferGeometry(), y0 = YS + 0.02, y1 = RT;
          box('soffit', Math.min(x0, x1), Math.max(x0, x1), YS, YS + 0.02, v0, v1);
          const P = [[x0, y0, v0], [x0, y0, v1], [x1, y1, v1], [x1, y1, v0]];
          const tri = x1 > x0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
          g.setAttribute('position', new THREE.Float32BufferAttribute(tri.flatMap((i) => P[i]), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(12).fill(0), 2)); g.computeVertexNormals();
          B.add('slab', g, null, { uv: false });
        }
      }
      slab(u, L + OH_E, v0, v1);
    }
    box('slab', -OH_E - 0.05, L + OH_E + 0.05, RT - 0.3, RT + 0.06, -OH_L - 0.05, -OH_L + 0.12);   // the white fascia lip
    box('slab', -OH_E - 0.05, L + OH_E + 0.05, RT - 0.3, RT + 0.06, W + OH_L - 0.12, W + OH_L + 0.05);
    box('slab', -OH_E - 0.05, -OH_E + 0.12, RT - 0.3, RT + 0.06, -OH_L, W + OH_L); box('slab', L + OH_E - 0.12, L + OH_E + 0.05, RT - 0.3, RT + 0.06, -OH_L, W + OH_L);
    // penthouse (red walls, from the Campanile photos and the aerial), stair and lift overrun at its east end, plant
    box('red', 12.2, 79.5, PH0, PH1, 6.8, 17.9);   // u 12.2..79.5 measured on crop1 (frontal view from the north)
    box('roof', 12.05, 79.65, PH1, PH1 + 0.15, 6.65, 18.05);
    box('red', 74.0, 79.5, PH1 + 0.15, PH1 + 2.5, 8.2, 13.6); box('roof', 73.85, 79.65, PH1 + 2.5, PH1 + 2.62, 8.05, 13.75);
    for (const [u, v, w, d, h] of [[20, 10, 3, 2.2, 1.4], [27, 14.5, 2.2, 2.2, 1.8], [36, 9.5, 4, 2.4, 1.2], [47, 14, 3, 1.6, 1.5], [56, 10, 2.6, 2.6, 1.7], [64, 13.5, 1.8, 1.8, 2.2]]) box('metal', u - w / 2, u + w / 2, PH1 + 0.15, PH1 + 0.15 + h, v - d / 2, v + d / 2);
    for (const [u, v, w, d, h] of [[6, 6, 2.6, 2.6, 1.1], [84, 18, 2.6, 2.2, 1.2], [8, 19, 2, 2, 1.3], [84, 7, 3, 2, 1.1]]) box('metal', u - w / 2, u + w / 2, RT, RT + h, v - d / 2, v + d / 2);
  }

  // ================================================================ the low wings and the entrance court
  {
    const edges = [   // [axis 'u'|'v', coord, from, to, outward sign]
      ['u', 14.7, -18.4, 0, -1], ['v', -18.4, 14.7, 33.7, -1], ['u', 33.7, -18.4, -11.1, 1], ['v', -11.1, 28.06, 33.7, 1], ['u', 28.06, -11.1, 0, 1],
      ['u', 62.0, -18.45, 0, 1], ['v', -18.45, 42.15, 62.0, -1], ['u', 42.15, -18.45, -11.5, -1], ['v', -11.5, 42.15, 48.2, 1], ['u', 48.2, -11.5, 0, -1],
    ];
    const top = G + WING_H;
    for (const r of WINGS) {                                                       // roof deck and the inside mass
      box('roof', r[0], r[1], top - 0.45, top - 0.43, r[2], r[3]);
    }
    for (const [ax, c, a, b, sg] of edges) {
      const f = ax === 'u' ? { th: sg > 0 ? Math.PI / 2 : -Math.PI / 2, P: (s, t) => [c + sg * t, s] } : { th: sg > 0 ? 0 : Math.PI, P: (s, t) => [s, c + sg * t] };
      const foot = Math.min(G - 0.6, faceGround(f, a, b) - 0.6);
      const n = Math.max(1, Math.round((b - a) / 3.45)), holes = [];
      const underCanopy = (s) => CANOPY.some((r) => (ax === 'u' ? (s > r[2] && s < r[3] && c >= r[0] - 0.1 && c <= r[1] + 0.1) : (s > r[0] && s < r[1] && c >= r[2] - 0.1 && c <= r[3] + 0.1)));
      for (let k = 0; k < n; k++) {
        const s = a + (b - a) * (k + 0.5) / n;
        if (b - a < 2.5) continue;
        holes.push([s - 0.85, s + 0.85, G + 0.6, G + 4.6]); addWin(tall, f, s, G + 0.6, 1.7, 4.0, -0.2, underCanopy(s) ? 0.8 : 0.45); nWin++;
      }
      wallOpen('wing', f, a, b, foot, top, -0.35, 0, holes);
      for (let k = 0; k <= n; k++) { const s = Math.min(b - 0.3, Math.max(a + 0.3, a + (b - a) * k / n)); fbox('wing', f, s - 0.3, s + 0.3, foot, top - 0.25, 0, 0.22); }   // pilasters
      fbox('post', f, a - 0.05, b + 0.05, top - 0.25, top + 0.12, -0.45, 0.3);                                   // coping band
      fbox('concrete', f, a, b, foot, G + 0.12, 0, 0.3);                                                          // plinth
    }
    // court paving and the landing under the canopy, out to the steps
    const pave = (u0, u1, v0, v1) => box('paving', u0, u1, Math.min(G - 0.4, gMin(u0, u1, v0, v1, 3) - 0.4), G + 0.06, v0, v1);
    pave(28.06, 48.2, -11.5, -0.3); pave(33.7, 42.15, -18.4, -11.1); pave(30.97, 44.68, -23.3, -18.4); pave(30.97, 44.68, STEPS.v0, -23.3);
    // the canopy: slab with a navy soffit on the wings and two front columns; "SOCIAL SCIENCES" on the beam between them
    // (sv_N_entrance_wide: the roof stands higher than the wings and reaches out sideways past two columns 6 m apart)
    const CY0 = G + 6.0, CY1 = G + 6.45;
    for (const r of CANOPY) { box('soffit', r[0], r[1], CY0, CY1, r[2], r[3]); box('roof', r[0] + 0.1, r[1] - 0.1, CY1, CY1 + 0.02, r[2] + 0.1, r[3] - 0.1); }
    box('blue', 30.92, 44.73, CY1 - 0.22, CY1 + 0.08, -23.36, -23.2); box('blue', 30.92, 31.08, CY1 - 0.22, CY1 + 0.08, -23.36, -18.4); box('blue', 44.57, 44.73, CY1 - 0.22, CY1 + 0.08, -23.36, -18.4);
    for (const u of [34.85, 40.75]) { box('post', u - 0.45, u + 0.45, G, CY0, -23.25, -22.35); box('lamp', u - 0.15, u + 0.15, G + 2.7, G + 3.0, -22.37, -22.25); }
    box('post', 35.3, 40.3, G + 4.55, G + 5.35, -23.25, -22.7);
    B.add('sign', new THREE.PlaneGeometry(1, 1), M(37.8, G + 4.95, -23.27, Math.PI, 4.9, 0.44, 1), { uv: false });
    // the six steps down to the walk, with planter walls either side (photos sv_N_entrance_*, dac_barrowsbuilding)
    const gB = gAt(37.8, STEPS.v0 - 2.6), n = Math.max(2, Math.round((G - gB) / 0.17)), rise = (G - gB) / n;
    for (let i = 0; i < n; i++) { const y = G - rise * (i + 1), v1 = STEPS.v0 - 0.33 * i; box('concrete', STEPS.u0, STEPS.u1, Math.min(y - 0.4, gB - 0.4), y + 0.001, v1 - 0.33, v1); }
    for (const [u0, u1] of [[30.97, STEPS.u0], [STEPS.u1, 44.68]]) {
      const v1 = STEPS.v0 - 0.33 * n;
      box('concrete', u0, u1, Math.min(gB, G) - 0.5, G + 0.55, v1, STEPS.v0);
      box('plant', u0 + 0.25, u1 - 0.25, G + 0.4, G + 0.62, v1 + 0.25, STEPS.v0 - 0.25);
      for (const uu of [u0 - 0.05, u1 - 0.0]) { void uu; }
    }
    for (const u of [STEPS.u0 + 0.15, STEPS.u1 - 0.15]) {                             // handrails
      const v1 = STEPS.v0 - 0.33 * n;
      B.add('pipe', new THREE.BoxGeometry(0.05, 0.05, Math.hypot(0.33 * n, G - gB)), M(u, (G + gB) / 2 + 0.9, (STEPS.v0 + v1) / 2, 0, 1, 1, 1, -Math.atan2(G - gB, 0.33 * n)));
      box('pipe', u - 0.025, u + 0.025, gB, gB + 0.92, v1 - 0.05, v1); box('pipe', u - 0.025, u + 0.025, G, G + 0.92, STEPS.v0 - 0.05, STEPS.v0);
    }
    info.steps = { n, rise: +rise.toFixed(3), top: G, bottom: +gB.toFixed(2) };
  }

  // ================================================================ the west end: Barrow Lane is ~3 m lower: north-west stair, ramp, retaining wall
  {
    const lane = gAt(-1.5, -3.6);
    // walk along the north face at the ground-floor level, from the stair head to the corner, and the ramp down the west face
    box('concrete', -2.3, DOORS.nw + 1.5, Math.min(lane, gMin(-2.3, 9.6, -2.3, 0, 3)) - 0.5, G + 0.0, -2.3, 0);
    box('paving', -2.25, DOORS.nw + 1.45, G, G + 0.02, -2.25, -0.05);
    const RV1 = 17.4, gEnd = gAt(-1.2, RV1 + 0.6), nR = 12;
    for (let i = 0; i < nR; i++) {                                                  // ramp: sloped segments
      const va = (RV1 * i) / nR, vb = (RV1 * (i + 1)) / nR, ya = G + (gEnd - G) * i / nR, yb = G + (gEnd - G) * (i + 1) / nR;
      const len = Math.hypot(vb - va, yb - ya);
      B.add('concrete', new THREE.BoxGeometry(2.3, 0.4, len + 0.02), M(-1.15, (ya + yb) / 2 - 0.2, (va + vb) / 2, 0, 1, 1, 1, Math.atan2(ya - yb, vb - va)));
      box('concrete', -2.3, -1.95, Math.min(gAt(-2.5, va), gAt(-2.5, vb)) - 0.5, Math.max(ya, yb) + 1.0, va, vb);   // retaining wall / parapet
    }
    box('concrete', -2.3, -1.95, lane - 0.5, G + 1.0, -2.3, 0);
    for (const [u0, u1, v0, v1] of [[-2.2, -2.05, -2.3, RV1]]) { void u0; void u1; void v0; void v1; }
    box('pipe', -2.18, -2.07, G + 1.0, G + 1.06, -2.3, 0.0);
    B.add('pipe', new THREE.BoxGeometry(0.06, 0.06, Math.hypot(RV1, G - gEnd)), M(-2.12, (G + gEnd) / 2 + 1.03, RV1 / 2, 0, 1, 1, 1, Math.atan2(G - gEnd, RV1)));
    // the stair up from the lane along the north side (OSM 1032757261): two flights and a landing
    const nS = Math.max(4, Math.round((G - lane) / 0.172)), rS = (G - lane) / nS, half = Math.ceil(nS / 2), tr = 0.32;
    let u = 9.6, y = G;
    box('concrete', u - 1.6, u, Math.min(lane - 0.5, gMin(u - 1.6, u, -4.9, -2.3, 2) - 0.5), G, -4.9, -2.3);   // top landing
    u -= 1.6;
    for (let i = 0; i < nS; i++) {
      if (i === half) { box('concrete', u - 1.4, u, Math.min(lane, gMin(u - 1.4, u, -4.9, -2.3, 2)) - 0.5, y, -4.9, -2.3); u -= 1.4; }
      y -= rS; box('concrete', u - tr, u, Math.min(lane, gMin(u - tr, u, -4.9, -2.3, 1)) - 0.5, y, -4.9, -2.3); u -= tr;
    }
    box('concrete', u - 0.3, 9.6, Math.min(lane, gMin(u, 9.6, -5.2, -4.9, 2)) - 0.5, G + 0.55, -5.2, -4.9);   // low wall on the outer side
    info.nwStair = { n: nS, rise: +rS.toFixed(3), lane: +lane.toFixed(2), foot: +u.toFixed(2) };
  }

  // ================================================================ assemble
  mats.plant = std({ color: 0x5c7442, roughness: 1 });
  let tris = B.build(mats, bldg);
  for (const m of bldg.children) { m.castShadow = true; m.receiveShadow = true; }
  const plane = new THREE.PlaneGeometry(1, 1);
  const inst = (mat, list, name) => { if (!list.length) return; const im = instanced(plane, mat, list, name); im.castShadow = false; bldg.add(im); tris += 2 * list.length; };
  inst(glass(winTex({ lit: false, seed: 1 }), null, false), win.off, 'socsci_glass');
  inst(glass(winTex({ lit: false, seed: 2, blinds: true }), winTex({ lit: true, seed: 4 }), true), win.on, 'socsci_glass_lit');
  inst(glass(tallTex({ lit: false }), null, false), tall.off, 'socsci_tall');
  inst(glass(tallTex({ lit: false, seed: 9 }), tallTex({ lit: true }), true), tall.on, 'socsci_tall_lit');
  inst(glass(doorTex({ lit: false }), doorTex({ lit: true }), true), doors, 'socsci_doors');
  if (NIGHT || DUSK) {
    const k = NIGHT ? 1 : 0.5;
    const pl = new THREE.PointLight(0xffd8a6, 16 * k, 16, 1.6); pl.position.set((TUN.u0 + TUN.u1) / 2, TH - 0.6, W / 2); bldg.add(pl);
    const pc = new THREE.PointLight(0xffd29a, 12 * k, 16, 1.6); pc.position.set(37.8, G + 4.4, -16); bldg.add(pc);
  }
  root.userData.triangles = Math.round(tris);
  Object.assign(info, { triangles: Math.round(tris), windows: nWin, ms: Math.round(performance.now() - t0), G, Y9: +Y9.toFixed(2), YS: +YS.toFixed(2), RT: +RT.toFixed(2) });
  console.log('[socsci] triangles ~', Math.round(tris), 'build', info.ms, 'ms');
  zbias(root, { socsci_glass: 1, socsci_glass_lit: 1, socsci_tall: 1, socsci_tall_lit: 1, socsci_doors: 1 });
  return root;
}

// ------------------------------------------------------------------ trees: removed whole when they clip the building
export const KILL = [[32.5, 204.5], [33.5, 213.5], [34.5, 219.5], [35.5, 229.5], [-30.5, 240.5]];   // trunk bases of the trees whose crowns reach the walls or roof (opus/probe check); baked-GLB z frame (app.js scales z by BAKED_Z on import)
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
