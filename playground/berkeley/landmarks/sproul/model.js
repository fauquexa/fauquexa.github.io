// Sproul Hall (UC Berkeley, Arthur Brown Jr., 1941) — hand-built model.
// Building frame ("local"): the building follows the campus grid rotated 8.7 degrees: local x = east-ish (the long axis of the
// wings, towards Sproul Plaza = -x), local z = south-ish (along the main block), y = absolute world height.
// Origin = the front of the portico (OSM way 24025028, see opus/NOTES.md). Porch floor G = 36.70.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { Batcher, M, clean, planarPoly, lathe, lampPost, instanced } from '../doe/lib.js';
import { envGradient, envNight, rng } from '../doe/tex.js?v=2';
import { plaqueTex, officeAtlas, ashlarTex } from './tex.js?v=2';
import { zbias } from '../trees/zbias.js';

// ------------------------------------------------------------------ frame
const TH = 8.7 * Math.PI / 180, O = [-100.4, 275.0];
export const toWorld = (x, z) => [O[0] + x * Math.cos(TH) + z * Math.sin(TH), O[1] - x * Math.sin(TH) + z * Math.cos(TH)];

// OSM way 24025028 (the real outline, world metres)
export const footprint = [[-100.0, 275.2], [-98.9, 282.9], [-96.1, 282.5], [-95.5, 286.9], [-93.6, 300.0], [-92.5, 299.9], [-92.3, 302.4], [-101.9, 303.9], [-100.0, 316.9], [-81.6, 314.0], [-61.9, 310.7], [-64.6, 297.6], [-66.1, 297.9], [-66.4, 295.4], [-63.5, 294.8], [-71.6, 244.6], [-74.5, 245.0], [-74.9, 242.9], [-72.9, 242.5], [-75.1, 228.8], [-94.9, 231.8], [-95.2, 231.8], [-114.0, 234.7], [-111.6, 249.2], [-101.2, 247.5], [-99.0, 263.2], [-98.3, 267.6], [-100.9, 268.0]];
export const carveLayers = ['zone', 'props'];
export const carveAboveY = 34.4;
const quad = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => toWorld(x, z));
export const carveRegions = [
  { poly: quad(-24.5, -24.0, 0.5, 25.0), aboveY: 33.7, layers: ['site', 'props'] },
  { poly: quad(-9.0, -10.0, 3.3, 11.0), aboveY: 34.6, layers: ['zone', 'props'] },
  { poly: quad(-10.5, -45.5, 35.5, -25.0), aboveY: 34.6, layers: ['zone', 'props'] },      // the old block is a few metres off the OSM outline: clear a margin round each wing
  { poly: quad(-1.5, -29.0, 36.5, 30.0), aboveY: 34.6, layers: ['zone', 'props'] },
  { poly: quad(-9.0, 26.0, 35.5, 45.0), aboveY: 34.6, layers: ['zone', 'props'] },       // the old block's own colonnade stands in front of the OSM outline     // old steps/paths in front of the porch
];

// ------------------------------------------------------------------ dimensions (m), heights relative to the porch floor G
const G = 36.7, FOOT = G - 3.6;
const Z = (h) => G + h;
const ROW = [{ y0: 0.95, y1: 3.6, k: 'w1' }, { y0: 5.0, y1: 7.4, k: 'w2' }, { y0: 8.8, y1: 10.3, k: 'w3' }];
const CB = Z(11.9), CT = Z(12.9), AT = Z(14.0);      // cornice base / top, attic top
const COR = 0.714;                                   // cornice scale relative to the Doe profile (height 1.0)
// wings: N x -7.3..32.0 z -41.9..-27.2 ; main block x 3.2..33.2 z -27.2..28.3 ; S x -5.9..32.7 z 28.3..41.5
const WN = { x0: -7.3, x1: 32.0, z0: -41.9, z1: -27.2 };
const WS = { x0: -5.9, x1: 32.7, z0: 28.3, z1: 41.5 };
const BAR = { x0: 3.2, x1: 33.2, z0: -27.2, z1: 28.3 };
const PZC = 0.55, PW = 15.3;                         // portico centre and width (z)

const RY = { N: 0, S: Math.PI, W: Math.PI / 2, E: -Math.PI / 2 };
const frame = (side, ox, oz) => new THREE.Matrix4().makeRotationY(RY[side]).setPosition(ox, 0, oz);
const mul = (F, L) => new THREE.Matrix4().multiplyMatrices(F, L);

export async function build(THREE_, ctx) {
  const t0 = performance.now();
  const T = ctx.time || 'day', NIGHT = T === 'night', DUSK = T === 'dusk';
  const root = new THREE.Group(); root.name = 'sproul_opus';
  const bldg = new THREE.Group(); bldg.position.set(O[0], 0, O[1]); bldg.rotation.y = TH; root.add(bldg);
  const B = new Batcher();
  const R = rng(1941);
  const groundAt = (x, z) => { const [wx, wz] = toWorld(x, z); return ctx.sampleGround(wx, wz); };

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const tp = (name) => ctx.texPair(name);
  const granite = tp('light_concrete'), stoneT = tp('path_light'), tile = tp('terracotta_tile'), conc = tp('light_concrete'), gravel = tp('flat_gravel_roof');
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const ash = ashlarTex();
  const LIFT = NIGHT ? 0 : DUSK ? 0.12 : 0.26;
  const emis = { emissive: 0x4a4740, emissiveIntensity: LIFT };
  const mats = {
    wall: std({ map: ash, color: 0xffffff, roughness: 0.9, ...emis }),
    stone: std({ map: ash, color: 0xfffffa, roughness: 0.82, ...emis }),
    trim: std({ map: ash, color: 0xfffffa, roughness: 0.8, ...emis }),
    step: std({ map: conc.albedo, normalMap: conc.normal, color: 0xeceae6, roughness: 0.9, ...emis }),
    tile: std({ map: tile.albedo, normalMap: tile.normal, color: 0xe9c0a8, roughness: 0.82 }),
    deck: std({ map: gravel.albedo, color: 0xbab5ab, roughness: 0.95 }),
    copper: std({ color: 0x7e9a8c, metalness: 0.3, roughness: 0.6, envMap: env, envMapIntensity: 0.35 }),
    iron: std({ color: 0x1f2326, metalness: 0.6, roughness: 0.5, envMap: env, envMapIntensity: 0.4 }),
    door: std({ color: 0x2b2a27, metalness: 0.5, roughness: 0.55, envMap: env }),
    hedge: std({ color: 0x2d4a28, roughness: 1 }),
    dark: std({ color: 0x25221e, roughness: 0.9 }),
  };
  for (const [k, t] of Object.entries({ wall: 1 / 4, stone: 1 / 4, trim: 1 / 4, step: 1 / 3, tile: 1 / 3.4, deck: 1 / 6 }))
    for (const map of ['map', 'normalMap']) if (mats[k][map]) mats[k][map].repeat.set(t, t);
  const carved = mats.stone.clone(); carved.side = THREE.DoubleSide;
  const mFrame = std({ color: 0x3b4041, metalness: 0.55, roughness: 0.45, envMap: env });
  const mGlass = std({ color: 0x4d5f68, metalness: 0.45, roughness: 0.12, envMap: env, envMapIntensity: 1.1, emissive: NIGHT || DUSK ? 0xffcf96 : 0xffffff, emissiveMap: officeAtlas(), emissiveIntensity: NIGHT ? 1.45 : DUSK ? 1.1 : 0.05 });
  const mPlaque = std({ map: plaqueTex(), roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mLampGlass = std({ color: 0xf2e6c0, emissive: 0xffcf7a, emissiveIntensity: NIGHT ? 3.2 : DUSK ? 1.6 : 0.12, roughness: 0.3 });
  const mIron = std({ color: 0x4d7d68, metalness: 0.45, roughness: 0.5, envMap: env, envMapIntensity: 0.4 });

  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const fbox = (key, F, s0, s1, y0, y1, t0, t1) => B.add(key, new THREE.BoxGeometry(Math.abs(s1 - s0), Math.abs(y1 - y0), Math.abs(t1 - t0)), mul(F, M((s0 + s1) / 2, (y0 + y1) / 2, (t0 + t1) / 2)), { uvScale: 1 });
  const upPoly = (pts, ud, vd, sc = 1) => {
    const n = new THREE.Vector3().subVectors(pts[1], pts[0]).cross(new THREE.Vector3().subVectors(pts[2], pts[0]));
    return planarPoly(n.y >= 0 ? pts : [...pts].reverse(), ud, vd, sc);
  };
  // wall slab with rectangular openings (strips between the y-breaks)
  function wallOpen(key, F, s0, s1, y0, y1, t0, t1, holes) {
    const ys = [...new Set([y0, y1, ...holes.flatMap((h) => [h[2], h[3]])])].filter((y) => y >= y0 - 1e-6 && y <= y1 + 1e-6).sort((a, b) => a - b);
    for (let i = 0; i < ys.length - 1; i++) {
      const ya = ys[i], yb = ys[i + 1], ym = (ya + yb) / 2;
      if (yb - ya < 1e-4) continue;
      const cut = holes.filter((h) => h[2] < ym && h[3] > ym).sort((a, b) => a[0] - b[0]);
      let s = s0;
      for (const h of cut) { if (h[0] > s + 1e-3) fbox(key, F, s, h[0], ya, yb, t0, t1); s = Math.max(s, h[1]); }
      if (s1 > s + 1e-3) fbox(key, F, s, s1, ya, yb, t0, t1);
    }
  }

  // ---------------------------------------------------------------- window kinds (instanced): frame, stone surround, lit glass
  const KINDS = {
    w1: { w: 1.75, h: ROW[0].y1 - ROW[0].y0, cols: 2, rows: 4 },
    w2: { w: 1.75, h: ROW[1].y1 - ROW[1].y0, cols: 2, rows: 4 },
    w3: { w: 1.75, h: ROW[2].y1 - ROW[2].y0, cols: 2, rows: 3 },
    p2: { w: 2.3, h: 2.4, cols: 3, rows: 4 },
    p3: { w: 2.3, h: 1.5, cols: 3, rows: 3 },
    dr: { w: 2.3, h: 3.55, cols: 2, rows: 4, door: true },
    at: { w: 1.45, h: 0.55, cols: 2, rows: 1 },
    bs: { w: 1.3, h: 0.7, cols: 2, rows: 2 },
  };
  const boxG = (w, h, d, x, y, z) => clean(new THREE.BoxGeometry(w, h, d).translate(x, y, z));
  for (const k of Object.values(KINDS)) {
    const { w, h, cols, rows } = k, fw = 0.09, mw = 0.045, parts = [], sur = [];
    // frame: origin bottom-centre, depth axis t (+ inward), glass plane at t = 0
    parts.push(boxG(w, fw, 0.14, 0, fw / 2, 0), boxG(w, fw, 0.14, 0, h - fw / 2, 0), boxG(fw, h, 0.14, -w / 2 + fw / 2, h / 2, 0), boxG(fw, h, 0.14, w / 2 - fw / 2, h / 2, 0));
    for (let i = 1; i < cols; i++) parts.push(boxG(mw, h, 0.1, -w / 2 + (w * i) / cols, h / 2, 0));
    for (let j = 1; j < rows; j++) parts.push(boxG(w, mw, 0.1, 0, (h * j) / rows, 0));
    if (k.door) parts.push(boxG(w, 0.12, 0.16, 0, h * 0.72, 0), boxG(w, 0.2, 0.16, 0, 0.1, 0));
    k.frame = mergeGeometries(parts, false);
    // surround (stone), sits in the wall plane, t < 0 is outward; the recess is t = 0.45 so the surround is at t in -0.5..0.45 relative to the glass
    sur.push(boxG(w + 0.46, 0.14, 0.66, 0, -0.07, -0.30), boxG(w + 0.3, 0.18, 0.5, 0, h + 0.09 + 0.03, -0.22));
    if (!k.door) sur.push(boxG(0.12, h, 0.34, -w / 2 - 0.05, h / 2, -0.35), boxG(0.12, h, 0.34, w / 2 + 0.05, h / 2, -0.35)); // jamb returns
    k.sur = mergeGeometries(sur, false);
    k.glass = [];
    for (let v = 0; v < 3; v++) {
      const g = new THREE.PlaneGeometry(w - 0.06, h - 0.06); g.rotateY(Math.PI);
      const cell = (v * 3 + (k.h > 2 ? 1 : 0)) % 8, cu = cell % 4, cv = (cell / 4) | 0, uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (cu + 0.05 + 0.9 * (1 - uv.getX(i))) / 4, (cv + 0.05 + 0.9 * uv.getY(i)) / 2);
      g.translate(0, h / 2, 0.03); k.glass.push(clean(g));
    }
    k.m = { frame: [], sur: [], glass: [[], [], []] };
  }
  const T_WIN = 0.45;                                  // glass plane depth inside the wall face
  function addWin(kind, F, s, y0, { t = T_WIN, surround = true } = {}) {
    const k = KINDS[kind], m = mul(F, M(s, y0, t));
    k.m.frame.push(m); if (surround) k.m.sur.push(mul(F, M(s, y0, T_WIN)));
    k.m.glass[(R() * 3) | 0].push(m);
  }

  // ---------------------------------------------------------------- cornice (profile extruded along s), modillions, dentils
  const corniceShape = (() => {
    const p = [[0, 0], [0.07, 0], [0.07, 0.08], [0.17, 0.12], [0.17, 0.32], [0.25, 0.36], [0.25, 0.68], [0.95, 0.68], [0.95, 1.0], [1.0, 1.03], [1.0, 1.08], [1.05, 1.1], [1.12, 1.22], [1.16, 1.32], [1.16, 1.4], [-1.4, 1.4], [-1.4, 0]].map(([a, b]) => [a * COR, b * COR]);
    const s = new THREE.Shape(); s.moveTo(p[0][0], p[0][1]); for (const q of p.slice(1)) s.lineTo(q[0], q[1]); s.closePath(); return s;
  })();
  const CORNICE_GEO = new THREE.ExtrudeGeometry(corniceShape, { depth: 1, bevelEnabled: false });
  const PROF = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0));
  const modTiles = [], dentTiles = [];
  function cornice(F, s0, s1, y, tf, { slope = 0, mods = true } = {}) {
    const L = s1 - s0;
    const g = CORNICE_GEO.clone().applyMatrix4(new THREE.Matrix4().makeScale(1, 1, L)).applyMatrix4(PROF);
    const Lm = new THREE.Matrix4().makeTranslation(s0, y, tf);
    if (slope) Lm.multiply(new THREE.Matrix4().makeRotationZ(slope));
    B.add('trim', g, mul(F, Lm), { uvScale: 1 / 1.5 });
    if (!mods) return;
    const n = Math.floor(L / 0.56);
    for (let i = 0; i < n; i++) {
      const s = (i + 0.5) * (L / n);
      const loc = (ds, dy, dt) => mul(F, Lm.clone().multiply(M(s + ds, dy, dt)));
      modTiles.push(loc(0, 0.38, -0.41));
      dentTiles.push(loc(-0.1, 0.157, -0.143), loc(0.1, 0.157, -0.143));
    }
  }

  // ---------------------------------------------------------------- one facade of a wing / the main block
  const balcRails = [];                               // instanced railing bars
  function balcony(F, s0, s1, y, depth = 1.05) {
    fbox('stone', F, s0, s1, y - 0.28, y, -depth, 0.15);
    fbox('trim', F, s0 - 0.06, s1 + 0.06, y - 0.06, y + 0.07, -depth - 0.06, -depth + 0.1);
    for (let s = s0 + 0.5; s < s1 - 0.4; s += 1.1) B.add('stone', new THREE.BoxGeometry(0.22, 0.32, depth * 0.8), mul(F, M(s, y - 0.44, -depth * 0.45)), { uvScale: 1 });  // consoles
    fbox('iron', F, s0, s1, y + 0.95, y + 1.03, -depth, -depth + 0.06);
    fbox('iron', F, s0, s1, y + 0.1, y + 0.16, -depth, -depth + 0.05);
    for (const [a, b] of [[s0, s0 + 0.05], [s1 - 0.05, s1]]) fbox('iron', F, a, b, y, y + 1.03, -depth, -depth + 0.06);
    // returns
    fbox('iron', F, s0, s0 + 0.05, y + 0.95, y + 1.03, -depth, 0.1); fbox('iron', F, s1 - 0.05, s1, y + 0.95, y + 1.03, -depth, 0.1);
    const n = Math.max(2, Math.round((s1 - s0) / 0.16));
    for (let i = 1; i < n; i++) balcRails.push(mul(F, M(s0 + ((s1 - s0) * i) / n, y + 0.1, -depth + 0.03)));
  }
  const faces = [];
  function face(side, ox, oz, L, n, cfg = {}) {
    const F = frame(side, ox, oz), sp = L / n, holes = [], e0 = cfg.e0 ?? 0, e1 = cfg.e1 ?? 0;
    const topY = cfg.noCorn ? CT : CB;
    for (let i = 0; i < n; i++) {
      const sc = (i + 0.5) * sp;
      ROW.forEach((r, ri) => {
        if (cfg.skip && cfg.skip(i, ri)) return;
        if (cfg.door === i && ri === 0) {
          holes.push([sc - 1.15, sc + 1.15, Z(0), Z(3.55)]); addWin('dr', F, sc, Z(0), { surround: false }); return;
        }
        holes.push([sc - KINDS[r.k].w / 2, sc + KINDS[r.k].w / 2, Z(r.y0), Z(r.y1)]); addWin(r.k, F, sc, Z(r.y0));
      });
      if (cfg.basement && groundAt(...face.toLocalXZ(F, sc, -0.5)) < G - 0.9) { holes.push([sc - 0.65, sc + 0.65, G - 1.55, G - 0.85]); addWin('bs', F, sc, G - 1.55, { surround: false }); }
    }
    wallOpen('wall', F, 0, L, FOOT, CB, 0, 0.8, holes);
    // courses: base, belts, string under the cornice
    fbox('trim', F, -0.08, L + 0.08, Z(0.72), Z(0.95), -0.13, 0.1);
    fbox('trim', F, -0.06, L + 0.06, Z(0.3) - 3.3, Z(0.72), -0.06, 0.1);
    fbox('trim', F, -0.06, L + 0.06, Z(4.05), Z(4.35), -0.1, 0.1);
    fbox('trim', F, -0.04, L + 0.04, Z(7.9), Z(8.1), -0.07, 0.1);
    fbox('trim', F, -0.06, L + 0.06, CB - 0.34, CB, -0.1, 0.1);
    if (cfg.balcony) { const [a, b] = cfg.balcony; balcony(F, a * sp + 0.35, b * sp - 0.35, Z(4.35)); }
    if (cfg.cornice !== false) cornice(F, -e0, L + e1, CB, 0);
    if (cfg.attic) {
      const ah = [];
      for (let i = 0; i < n; i++) { const sc = (i + 0.5) * sp; ah.push([sc - 0.725, sc + 0.725, Z(13.25), Z(13.8)]); addWin('at', F, sc, Z(13.25), { t: 0.9, surround: false }); }
      wallOpen('wall', F, 0, L, CT, AT, 0.55, 1.3, ah);
      fbox('trim', F, -0.04, L + 0.04, AT - 0.03, AT + 0.2, 0.42, 1.5);
      fbox('trim', F, -0.04, L + 0.04, CT + 0.0, CT + 0.1, 0.5, 0.62);
    }
    faces.push({ F, L, side });
    return F;
  }
  // facade coords (s, t) -> building-local (x, z), for ground probing
  face.toLocalXZ = (F, s, t) => { const p = new THREE.Vector3(s, 0, t).applyMatrix4(F); return [p.x, p.z]; };

  // ================================================================ NORTH WING
  face('N', WN.x0, WN.z0, WN.x1 - WN.x0, 11, { e0: 0.83, e1: 0.83, door: 5, basement: true });
  face('W', WN.x0, WN.z1, WN.z1 - WN.z0, 4, { e0: 0.83, e1: 0.83, balcony: [1, 3], basement: true });
  face('E', WN.x1, WN.z0, WN.z1 - WN.z0, 4, { e0: 0.83, e1: 0.83 });
  face('S', BAR.x0, WN.z1, BAR.x0 - WN.x0, 3, { e0: 0, e1: 0.83, basement: true });
  // ================================================================ SOUTH WING
  face('S', WS.x1, WS.z1, WS.x1 - WS.x0, 11, { e0: 0.83, e1: 0.83, door: 5, basement: true });
  face('W', WS.x0, WS.z1, WS.z1 - WS.z0, 4, { e0: 0.83, e1: 0.83, balcony: [1, 3], basement: true });
  face('E', WS.x1, WS.z0, WS.z1 - WS.z0, 4, { e0: 0.83, e1: 0.83 });
  face('N', WS.x0, BAR.z1, BAR.x0 - WS.x0, 3, { e0: 0.83, e1: 0, basement: true });
  // ================================================================ MAIN BLOCK (west front either side of the portico, east face)
  const pz0 = PZC - PW / 2, pz1 = PZC + PW / 2;         // portico z range
  face('W', BAR.x0, pz0, pz0 - BAR.z0, 6, { e0: 0, e1: 0, attic: true, basement: true });       // north part: s = 0 at the portico, runs north
  face('W', BAR.x0, BAR.z1, BAR.z1 - pz1, 6, { e0: 0, e1: 0, attic: true, basement: true });    // south part: s = 0 at the wing, runs north to the portico
  face('E', BAR.x1, BAR.z0 + 1.5, BAR.z1 - BAR.z0 - 1.5, 15, { e0: 0.83, e1: 0.83, attic: true });
  // solid cores behind the facade slabs
  B.box('wall', WN.x0 + 1.0, FOOT, WN.z0 + 1.0, WN.x1 - 1.0, CT, WN.z1 - 0.9);
  B.box('wall', BAR.x0 + 0.5, FOOT, WN.z1 - 1.0, BAR.x1 - 1.0, CT, BAR.z0 + 0.8);
  B.box('wall', BAR.x0 + 1.0, FOOT, BAR.z0 + 0.5, BAR.x1 - 1.0, AT - 0.2, BAR.z1 - 0.5);
  B.box('wall', WS.x0 + 1.0, FOOT, WS.z0 + 0.9, WS.x1 - 1.0, CT, WS.z1 - 1.0);
  B.box('wall', BAR.x0 + 0.5, FOOT, BAR.z1 - 0.8, BAR.x1 - 1.0, CT, WS.z0 + 1.0);
  B.box('wall', BAR.x1 - 1.3, FOOT, BAR.z0 - 0.8, BAR.x1, CT - 0.2, BAR.z0 + 1.5);                // north end of the main block east of the wing
  // north/south end walls of the main block attic above the wings' roofs
  B.box('wall', BAR.x0 + 0.55, CT - 0.1, BAR.z0 - 0.2, BAR.x1 - 0.55, AT, BAR.z0 + 0.8);
  B.box('wall', BAR.x0 + 0.55, CT - 0.1, BAR.z1 - 0.8, BAR.x1 - 0.55, AT, BAR.z1 + 0.2);

  // ================================================================ PORTICO (four giant Ionic columns, pediment, three doors)
  let plaqueGeo = null; const ioCols = [];
  {
    const FP = frame('W', BAR.x0, pz1);                 // s from the south end (z = pz1) towards the north, t inward (+x)
    const sc0 = PW / 2, colS = [sc0 - 6.15, sc0 - 2.05, sc0 + 2.05, sc0 + 6.15], bayS = [sc0 - 4.1, sc0, sc0 + 4.1];
    const holes = [];
    bayS.forEach((sc, i) => {
      holes.push([sc - 1.15, sc + 1.15, Z(0), Z(3.55)]); addWin('dr', FP, sc, Z(0), { surround: false });
      holes.push([sc - 1.15, sc + 1.15, Z(5.0), Z(7.4)]); addWin('p2', FP, sc, Z(5.0));
      holes.push([sc - 1.15, sc + 1.15, Z(8.8), Z(10.3)]); addWin('p3', FP, sc, Z(8.8));
      balcony(FP, sc - 1.55, sc + 1.55, Z(4.35), 0.85);
      // door surround: stone architrave + cornice slab
      fbox('stone', FP, sc - 1.45, sc - 1.15, Z(0), Z(3.9), -0.12, 0.3); fbox('stone', FP, sc + 1.15, sc + 1.45, Z(0), Z(3.9), -0.12, 0.3);
      if (i !== 1) { fbox('stone', FP, sc - 1.5, sc + 1.5, Z(3.6), Z(3.9), -0.18, 0.3); fbox('trim', FP, sc - 1.6, sc + 1.6, Z(3.9), Z(4.05), -0.3, 0.2); }
    });
    wallOpen('wall', FP, 0, PW, FOOT, CB, 0, 0.8, holes);
    fbox('trim', FP, -0.06, PW + 0.06, Z(0.72), Z(0.95), -0.13, 0.1);
    fbox('trim', FP, -0.06, PW + 0.06, Z(4.05), Z(4.35), -0.1, 0.1);
    fbox('trim', FP, -0.04, PW + 0.04, Z(7.9), Z(8.1), -0.07, 0.1);
    // porch floor, plinths and piers (antae)
    fbox('step', FP, -0.7, PW + 0.7, G - 3.6, G, -3.0, 0.0);
    fbox('stone', FP, -0.55, 0.45, Z(0), Z(11.0), -2.9, 0.0); fbox('stone', FP, PW - 0.45, PW + 0.55, Z(0), Z(11.0), -2.9, 0.0);
    fbox('stone', FP, -0.55, 0.45, Z(0), Z(1.2), -3.0, -2.9);
    for (const [a, b] of [[-0.55, 0.45], [PW - 0.45, PW + 0.55]]) { fbox('trim', FP, a - 0.08, b + 0.08, Z(10.5), Z(11.0), -3.0, 0.1); fbox('trim', FP, a - 0.06, b + 0.06, Z(1.1), Z(1.3), -3.0, 0.1); }
    for (const s of colS) {
      B.add('stone', new THREE.BoxGeometry(2.1, 1.25, 2.1), mul(FP, M(s, Z(0.625), -1.6)), { uvScale: 1 });         // plinth
      B.add('trim', new THREE.BoxGeometry(2.26, 0.16, 2.26), mul(FP, M(s, Z(1.2), -1.6)), { uvScale: 1 });
      ioCols.push(mul(FP, M(s, Z(1.28), -1.6)));
    }
    // entablature: architrave (3 fasciae), frieze, cornice; the order is 11.0 m above the floor
    fbox('stone', FP, -0.65, PW + 0.65, Z(11.0), Z(11.45), -3.0, 0.4);
    fbox('stone', FP, -0.62, PW + 0.62, Z(11.45), Z(11.7), -3.05, 0.4);
    fbox('stone', FP, -0.55, PW + 0.55, Z(11.7), CB, -3.12, 0.4);
    cornice(FP, -0.75, PW + 0.75, CB, -3.12);
    // pediment: tympanum + raking cornices + tiled gable behind
    const PED = 20 * Math.PI / 180, half = PW / 2 + 0.75, rise = half * Math.tan(PED);
    const sc = PW / 2, tri = new THREE.Shape();
    tri.moveTo(sc - half + 0.5, CT); tri.lineTo(sc + half - 0.5, CT); tri.lineTo(sc, CT + rise - 0.55); tri.closePath();
    B.add('wall', new THREE.ExtrudeGeometry(tri, { depth: 0.9, bevelEnabled: false }).translate(0, 0, -2.75), FP, { uvScale: 1 });
    const rl = half / Math.cos(PED);
    cornice(FP, sc - half, sc - half + rl, CT - 1.0 * COR * 0.55 - 0.0, -3.12, { slope: PED, mods: false });
    cornice(FP, sc, sc + rl, CT - 1.0 * COR * 0.55 + half * Math.tan(PED), -3.12, { slope: -PED, mods: false });
    const ye = CT - 0.15, yr = CT + rise + 0.2;
    for (const sg of [-1, 1]) {
      const sE = sc + sg * (half + 0.2);
      B.add('tile', upPoly([V3(sE, ye, -3.0), V3(sE, ye, 1.6), V3(sc, yr, 1.6), V3(sc, yr, -3.0)].map((p) => p.applyMatrix4(FP)), V3(0, 0, 1), V3(1, 0, 0), 1), null, { uv: false });
    }
    B.add('stone', new THREE.BoxGeometry(0.5, 0.35, 3.2), mul(FP, M(sc, yr + 0.04, -1.4)), { uvScale: 1 });         // ridge cap
    // plaque over the middle door
    const pl = new THREE.PlaneGeometry(1.35, 0.42); pl.rotateY(Math.PI); pl.translate(sc, Z(3.86), -0.14);
    plaqueGeo = clean(pl.applyMatrix4(FP));
  }

  // ================================================================ GRAND STEPS (upper flight, terrace, lower flight) with cheek walls and planters
  const RISE = 0.16, TREAD = 0.5, ZU = [-12.8, 13.9], ZL = [-19.5, 20.5], YPL = G - 13 * RISE - 7 * RISE;   // plaza level at the foot
  {
    B.box('step', -0.7, FOOT, ZU[0], BAR.x0, G, ZU[1]);                                      // top landing along the facade
    let x = -0.7;
    for (let k = 0; k < 13; k++) { const top = G - (k + 1) * RISE; B.box('step', x - TREAD, YPL - 0.3, ZU[0], x, top, ZU[1]); x -= TREAD; }
    const terTop = G - 13 * RISE, x1 = x;                                                     // terrace between the flights
    B.box('step', x1 - 10.5, YPL - 0.3, ZL[0], x1, terTop, ZL[1]);
    x = x1 - 10.5;
    for (let k = 0; k < 7; k++) { const top = terTop - (k + 1) * RISE; B.box('step', x - TREAD, YPL - 0.3, ZL[0], x, top, ZL[1]); x -= TREAD; }
    // cheek walls following the steps (0.55 m thick, 0.8 m above the tread) and end piers with caps
    for (const [zA, zB] of [[ZU[0] - 0.55, ZU[0]], [ZU[1], ZU[1] + 0.55]]) {
      let xx = -0.7;
      for (let k = 0; k < 13; k++) { const top = G - (k + 1) * RISE; B.box('stone', xx - TREAD, YPL - 0.3, zA, xx, top + 0.78, zB); xx -= TREAD; }
      B.box('stone', -1.4, G, zA - 0.2, 0.9, G + 1.35, zB + 0.2); B.box('trim', -1.5, G + 1.35, zA - 0.3, 1.0, G + 1.5, zB + 0.3);
      B.box('stone', xx - 10.5, YPL - 0.3, zA, xx, terTop + 0.55, zB);
    }
    for (const [zA, zB] of [[ZL[0] - 0.4, ZL[0]], [ZL[1], ZL[1] + 0.4]]) {
      let xx = x1 - 10.5;
      for (let k = 0; k < 7; k++) { const top = terTop - (k + 1) * RISE; B.box('stone', xx - TREAD, YPL - 0.3, zA, xx, top + 0.55, zB); xx -= TREAD; }
    }
    // planters flanking the upper flight (concrete boxes with shrubs)
    for (const [zA, zB] of [[ZU[0] - 3.2, ZU[0] - 0.55], [ZU[1] + 0.55, ZU[1] + 3.2]]) {
      B.box('step', -9.5, G - 3.0, zA, -1.5, G - 0.9, zB);
      B.box('hedge', -9.3, G - 0.9, zA + 0.15, -1.7, G - 0.3, zB - 0.15);
    }
  }
  // hedges along the foot of the front wall either side of the portico
  B.box('hedge', 1.3, FOOT + 3, BAR.z0 + 0.3, BAR.x0 - 0.05, G - 0.45, pz0 - 0.2);
  B.box('hedge', 1.3, FOOT + 3, pz1 + 0.2, BAR.x0 - 0.05, G - 0.45, BAR.z1 - 0.3);

  // ================================================================ north and south entrance portals with steps (OSM entrances)
  function portal(F, sc) {
    for (const sg of [-1, 1]) {
      fbox('stone', F, sc + sg * 1.55 - 0.28, sc + sg * 1.55 + 0.28, Z(0), Z(4.0), -0.28, 0.2);
      fbox('stone', F, sc + sg * 1.55 - 0.34, sc + sg * 1.55 + 0.34, Z(3.7), Z(4.0), -0.38, 0.2);
    }
    fbox('stone', F, sc - 1.9, sc + 1.9, Z(3.7), Z(4.05), -0.42, 0.3);
    fbox('trim', F, sc - 2.05, sc + 2.05, Z(4.05), Z(4.3), -0.6, 0.3);
    const p = new THREE.Vector3(sc, 0, -4.2).applyMatrix4(F), gy = groundAt(p.x, p.z), drop = Math.max(0.4, G - gy), n = Math.max(2, Math.round(drop / 0.17)), r = drop / n;
    fbox('step', F, sc - 2.3, sc + 2.3, G - 3, G, -1.5, 0.1);
    for (let k = 0; k < n; k++) fbox('step', F, sc - 2.3, sc + 2.3, G - 3, G - (k + 1) * r, -1.5 - (k + 1) * 0.36, 0.1);
    for (const sg of [-1, 1]) {
      const a = sc + sg * 2.3, b = sc + sg * 2.8;
      fbox('stone', F, Math.min(a, b), Math.max(a, b), G - 3, G + 0.85, -1.9, 0.1);
      for (let k = 1; k < n; k++) fbox('stone', F, Math.min(a, b), Math.max(a, b), G - 3, G - k * r + 0.8, -1.5 - (k + 1) * 0.36, -1.5 - k * 0.36);
    }
  }
  portal(faces[0].F, faces[0].L / 22 * 11); portal(faces[4].F, faces[4].L / 22 * 11);

  // ================================================================ ROOFS
  function hip(x0, x1, z0, z1, yE, pitch, { deckInset = 0 } = {}) {
    const hh = (z1 - z0) / 2, wh = (x1 - x0) / 2, run = deckInset > 0 ? deckInset : Math.min(hh, wh), tn = Math.tan(pitch), yR = yE + run * tn;
    const xm0 = x0 + run, xm1 = x1 - run, zm0 = z0 + run, zm1 = z1 - run;
    const P = [
      [[V3(x0, yE, z1), V3(x1, yE, z1), V3(xm1, yR, zm1), V3(xm0, yR, zm1)], V3(1, 0, 0)],   // south
      [[V3(x1, yE, z0), V3(x0, yE, z0), V3(xm0, yR, zm0), V3(xm1, yR, zm0)], V3(1, 0, 0)],   // north
      [[V3(x0, yE, z0), V3(x0, yE, z1), V3(xm0, yR, zm1), V3(xm0, yR, zm0)], V3(0, 0, 1)],   // west
      [[V3(x1, yE, z1), V3(x1, yE, z0), V3(xm1, yR, zm0), V3(xm1, yR, zm1)], V3(0, 0, 1)],   // east
    ];
    for (const [q, ud] of P) {
      const pts = q.filter((p, i) => p.distanceTo(q[(i + q.length - 1) % q.length]) > 1e-4);
      const n = new THREE.Vector3().subVectors(pts[1], pts[0]).cross(new THREE.Vector3().subVectors(pts[2], pts[0])).normalize();
      const vd = new THREE.Vector3().crossVectors(n, ud).normalize();
      B.add('tile', upPoly(pts, ud, vd, 1), null, { uv: false });
    }
    return yR;
  }
  hip(WN.x0, WN.x1, WN.z0, WN.z1, CT - 0.02, 12 * Math.PI / 180);
  hip(WS.x0, WS.x1, WS.z0, WS.z1, CT - 0.02, 12 * Math.PI / 180);
  const barPitch = 24 * Math.PI / 180, inset = 7.9;
  const bx0 = BAR.x0 + 0.55, bx1 = BAR.x1 - 0.55, bz0 = BAR.z0 + 0.1, bz1 = BAR.z1 - 0.1;
  const yDeck = hip(bx0, bx1, bz0, bz1, AT - 0.05, barPitch, { deckInset: inset });
  B.box('deck', bx0 + inset, yDeck - 0.3, bz0 + inset, bx1 - inset, yDeck, bz1 - inset);
  B.box('copper', (bx0 + bx1) / 2 - 0.35, yDeck, bz0 + inset + 3, (bx0 + bx1) / 2 + 0.35, yDeck + 0.55, bz1 - inset - 3);       // long ridge vent
  B.box('wall', 14.5, yDeck, 13.0, 17.5, yDeck + 1.6, 16.0); B.box('trim', 14.4, yDeck + 1.6, 12.9, 17.6, yDeck + 1.75, 16.1);   // penthouse
  B.box('wall', 20.0, yDeck, -13.0, 22.5, yDeck + 1.3, -10.5); B.box('trim', 19.9, yDeck + 1.3, -13.1, 22.6, yDeck + 1.42, -10.4);
  // radio mast on the roof (seen in every front photo)
  const mx = 13.0, mz = -4.0;
  for (const [dx, dz] of [[-0.35, -0.35], [0.35, -0.35], [0.35, 0.35], [-0.35, 0.35]]) B.add('iron', new THREE.CylinderGeometry(0.03, 0.04, 5.2, 5), M(mx + dx, yDeck + 2.6, mz + dz), { uv: false });
  for (let k = 0; k < 4; k++) { const y = yDeck + 0.7 + k * 1.2; B.add('iron', new THREE.BoxGeometry(0.8, 0.03, 0.03), M(mx, y, mz - 0.35), { uv: false }); B.add('iron', new THREE.BoxGeometry(0.03, 0.03, 0.8), M(mx + 0.35, y, mz), { uv: false }); }
  for (const [y, w] of [[yDeck + 5.0, 1.8], [yDeck + 4.4, 1.3], [yDeck + 3.8, 2.0]]) B.add('iron', new THREE.BoxGeometry(w, 0.03, 0.03), M(mx, y, mz), { uv: false });

  // ================================================================ lamps and shrubs
  const lampMats = [], bushMats = [], agMats = [];
  for (const [x, z, y] of [[-0.6, ZU[0] - 0.2, G + 1.5], [-0.6, ZU[1] + 0.2, G + 1.5], [-0.3, -8.4, G], [-0.3, 9.5, G]]) {
    if (y > G + 1) B.box('stone', x - 0.4, G + 1.5, z - 0.4, x + 0.4, G + 1.64, z + 0.4);
    lampMats.push(M(x, y + (y > G + 1 ? 0.14 : 0), z));
  }
  for (const [x, z] of [[-6.2, ZU[0] - 1.9], [-4.4, ZU[0] - 1.9], [-2.6, ZU[0] - 1.9], [-6.2, ZU[1] + 1.9], [-4.4, ZU[1] + 1.9], [-2.6, ZU[1] + 1.9]]) bushMats.push(M(x, G - 0.6, z, R() * 3, 1.0, 0.7, 1.0));
  for (const [x, z] of [[-8.3, ZU[0] - 1.9], [-8.3, ZU[1] + 1.9], [-7.4, ZU[0] - 1.9], [-7.4, ZU[1] + 1.9]]) for (let k = 0; k < 9; k++) agMats.push(M(x + (R() - 0.5) * 0.7, G - 0.4, z + (R() - 0.5) * 0.7, R() * 6, 1, 1, 1, (R() - 0.5) * 1.4, (R() - 0.5) * 1.4));

  // ================================================================ assemble
  let tris = B.build({ ...mats }, bldg);
  const addMesh = (g, mat, name) => { const m = new THREE.Mesh(g, mat); m.name = name; m.castShadow = false; m.userData.noShadow = true; bldg.add(m); tris += g.attributes.position.count / 3; return m; };
  if (plaqueGeo) addMesh(plaqueGeo, mPlaque, 'sproul_plaque');
  const inst = (geo, mat, list, name) => { if (!list.length) return null; const im = instanced(geo, mat, list, name); bldg.add(im); tris += (geo.index ? geo.index.count : geo.attributes.position.count) / 3 * list.length; return im; };
  for (const [name, k] of Object.entries(KINDS)) {
    inst(k.frame, mFrame, k.m.frame, 'sproul_frame_' + name);
    inst(k.sur, mats.stone, k.m.sur, 'sproul_surround_' + name);
    k.m.glass.forEach((l, v) => inst(k.glass[v], mGlass, l, `sproul_glass_${name}_${v}`));
  }
  inst(ionicColumn(9.72, 1.55), carved, ioCols, 'sproul_columns');
  inst(new THREE.BoxGeometry(0.14, 0.2, 0.44), mats.trim, modTiles, 'sproul_modillions');
  inst(new THREE.BoxGeometry(0.1, 0.12, 0.085), mats.trim, dentTiles, 'sproul_dentils');
  inst(new THREE.BoxGeometry(0.028, 0.86, 0.028), mats.iron, balcRails, 'sproul_balcony_bars');
  inst(new THREE.SphereGeometry(1, 9, 6), mats.hedge, bushMats, 'sproul_shrubs');
  inst(new THREE.ConeGeometry(0.12, 1.3, 5).translate(0, 0.65, 0), mats.hedge, agMats, 'sproul_agave');
  const lp = lampPost(4.0);
  inst(lp.post, mIron, lampMats, 'sproul_lamp_posts');
  const lg = inst(lp.glass, mLampGlass, lampMats, 'sproul_lamp_glass'); if (lg) lg.castShadow = false;

  // ---- night: warm uplight on the columns, lamps
  if (NIGHT || DUSK) {
    const k = NIGHT ? 1 : 0.5;
    for (const s of [-6.15, -2.05, 2.05, 6.15]) {
      const sp = new THREE.SpotLight(0xffd9a0, 90 * k, 26, 0.7, 0.9, 1.5);
      sp.position.set(-1.2, G + 0.5, PZC + s); sp.target.position.set(1.6, G + 10.5, PZC + s); bldg.add(sp, sp.target);
    }
    for (const [x, z] of [[-4, -8], [-4, 9], [-12, -14], [-12, 15]]) { const pl = new THREE.PointLight(0xffc477, 9 * k, 12, 1.6); pl.position.set(x, G - 0.5, z); bldg.add(pl); }
    for (const m of lampMats) { const pl = new THREE.PointLight(0xffc477, 12 * k, 14, 1.6); const p = new THREE.Vector3().setFromMatrixPosition(m); pl.position.set(p.x, p.y + 4.2, p.z); bldg.add(pl); }
  }
  root.userData.triangles = Math.round(tris);
  window.__sproulTris = Math.round(tris);
  console.log('[sproul] triangles ~', Math.round(tris), 'build ms', Math.round(performance.now() - t0));
  // z-fighting: details lying exactly in the plane of the surface behind them are drawn over it (see ../trees/zbias.js)
  zbias(root, { sproul_surround_w1: 1, sproul_surround_w2: 1, sproul_surround_w3: 1 });
  return root;
}

// ------------------------------------------------------------------ Ionic column (smooth shaft with entasis, scrolled capital); origin at the bottom centre, volute axis along z
function ionicColumn(H = 9.7, D = 1.55) {
  const R = D / 2, parts = [], capH = 0.95, baseH = 0.45, shaftH = H - capH - baseH;
  parts.push(lathe([[0, 0], [R * 1.26, 0], [R * 1.28, 0.05], [R * 1.22, 0.12], [R * 1.1, 0.16], [R * 1.0, 0.2], [R * 1.05, 0.25], [R * 1.12, 0.3], [R * 1.1, 0.36], [R * 1.0, 0.41], [R, baseH], [0, baseH]], 32));
  const prof = [[R, baseH]];
  for (let j = 1; j <= 8; j++) { const t = j / 8; prof.push([R * (1 - 0.14 * t) + 0.02 * Math.sin(Math.PI * t), baseH + shaftH * t]); }
  prof.push([0, baseH + shaftH]);
  parts.push(lathe(prof, 32));
  const y = baseH + shaftH, rt = R * 0.86;
  parts.push(new THREE.TorusGeometry(rt * 1.03, 0.045, 6, 32).rotateX(Math.PI / 2).translate(0, y + 0.04, 0));              // astragal
  parts.push(lathe([[0, y], [rt * 1.02, y], [rt * 1.15, y + 0.12], [rt * 1.32, y + 0.26], [rt * 1.4, y + 0.34], [0, y + 0.34]], 28));   // echinus
  const sy = y + 0.5, sx = R * 1.34;
  parts.push(new THREE.BoxGeometry(sx * 2, 0.3, D * 0.84).translate(0, sy, 0));                                            // cushion between the volutes
  for (const sg of [-1, 1]) {
    parts.push(new THREE.CylinderGeometry(0.3, 0.3, D * 0.9, 18).rotateX(Math.PI / 2).translate(sg * sx, sy - 0.02, 0));
    for (const fz of [-1, 1]) {
      parts.push(new THREE.TorusGeometry(0.2, 0.03, 5, 16).translate(sg * sx, sy - 0.02, fz * (D * 0.45 + 0.01)));
      parts.push(new THREE.TorusGeometry(0.1, 0.03, 5, 12).translate(sg * sx, sy - 0.02, fz * (D * 0.45 + 0.01)));
    }
  }
  parts.push(new THREE.BoxGeometry(sx * 2 + 0.6, 0.12, D * 0.95).translate(0, y + capH - 0.06, 0));                         // abacus
  return mergeGeometries(parts.map(clean), false);
}
