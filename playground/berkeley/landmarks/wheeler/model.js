// Wheeler Hall (UC Berkeley, John Galen Howard, 1917) — hand-built landmark model.
// Building frame ("local"): x = u east along the south front, z = v towards the south (the front faces +z), y = absolute height.
// Origin = SW corner of the south front (OSM way 1410826203, node 7), rotated 16.0 deg like the campus grid.
import * as THREE from 'three';
import { Batcher, M, clean, planarPoly, lathe, instanced, lampPost } from '../doe/lib.js';
import { envGradient, envNight, interiorAtlas, rng } from '../doe/tex.js?v=2';
import { ashlarTex, sashTex, archWindowTex, doorTex, swagTex, brickTex, dentilTex } from './tex.js?v=2';
import { zbias } from '../trees/zbias.js';

// ------------------------------------------------------------------ frame
const P0 = [-140.9, 118.8];
const TH = 16.0 * Math.PI / 180;
const UX = [Math.cos(TH), -Math.sin(TH)], VZ = [Math.sin(TH), Math.cos(TH)];
export const toWorld = (u, v) => [P0[0] + UX[0] * u + VZ[0] * v, P0[1] + UX[1] * u + VZ[1] * v];

// ------------------------------------------------------------------ dimensions (m), see opus/NOTES.md
const FW = 64.1;                                   // south front length
const NB = 9, BAY = FW / NB;                       // nine arcade bays (7.12 m): 2 pavilions + 7 colonnade bays
const F = 39.95;                                   // arcade floor / brick landing
const CB = F + 5.6;                                // top of the rusticated base (stylobate)
const PLH = 0.7;                                   // column plinth height
const CT = CB + 7.4;                               // top of the columns (under the architrave)
const ARCH = CT + 1.6;                             // top of architrave + frieze
const AT0 = ARCH + 0.95;                           // main cornice top = foot of the attic
const AT1 = AT0 + 2.3;                             // top of the attic wall
const TOP = AT1 + 0.6;                             // top of the attic cornice (~58.2, the OSM/manifest height)
const FOOT = 34.8;                                 // foundation bottom (below all terrain around)
const WT = 0.9;                                    // wall thickness
const ATIN = 1.4;                                  // attic set-back

// outline (local u, v); orthogonal, clockwise as seen from above with z down: outward normal of an edge d=(dx,dz) is (-dz, dx)
const P = [[0, 0], [FW, 0], [FW, -14.1], [59.7, -14.1], [59.7, -46.2], [62.0, -46.2], [62.0, -56.2], [-1.3, -56.2], [-1.3, -45.2], [3.0, -45.2], [3.0, -11.8], [0, -11.8]];
// footprint for the old-geometry carve: the building plus the stair strip in front
const FPL = [[-2.4, -57.5], [66.5, -57.5], [66.5, 0.2], [66.5, 10.8], [-2.4, 10.8]];
export const footprint = FPL.map(([u, v]) => toWorld(u, v));
export const carveLayers = ['zone', 'props'];
export const carveAboveY = 34.0;
export const carveRegions = [{ poly: [[-2.4, 0.1], [66.2, 0.1], [66.2, 10.8], [-2.4, 10.8]].map(([u, v]) => toWorld(u, v)), aboveY: 37.0, layers: ['site'] }];

function offsetPoly(poly, d) {                      // inward offset of an orthogonal polygon (clockwise as above)
  const n = poly.length, out = [];
  const nrm = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz); return [-dz / l, dx / l]; };
  for (let i = 0; i < n; i++) {
    const a = nrm(poly[(i + n - 1) % n], poly[i]), b = nrm(poly[i], poly[(i + 1) % n]);
    out.push([poly[i][0] - d * (a[0] + b[0]), poly[i][1] - d * (a[1] + b[1])]);
  }
  return out;
}

export async function build(THREE_, ctx) {
  const T = ctx.time || 'day', NIGHT = T === 'night', DUSK = T === 'dusk';
  const root = new THREE.Group(); root.name = 'wheeler';
  const bldg = new THREE.Group(); bldg.position.set(P0[0], 0, P0[1]); bldg.rotation.y = TH; root.add(bldg);
  const B = new Batcher();
  const R = rng(1917);
  const groundAt = (u, v) => { const [x, z] = toWorld(u, v); return ctx.sampleGround(x, z); };

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const tp = (name) => ctx.texPair(name);
  const tile = tp('terracotta_tile'), gravel = tp('flat_gravel_roof'), copT = tp('copper_patina');
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const LIFT = NIGHT ? 0 : DUSK ? 0.1 : 0.3;
  const ash = ashlarTex({ course: 0.5 }), rustT = ashlarTex({ course: 0.62, rust: true, seed: 12 });
  const mk = (map, rep, o = {}) => { map.repeat.set(rep, rep); return std({ map, roughness: 0.85, emissive: 0x4a463e, emissiveIntensity: LIFT, ...o }); };
  const brick = brickTex(); brick.repeat.set(1 / 4, 1 / 4);
  const mats = {
    wall: mk(ash, 1 / 4),
    rust: mk(rustT, 1 / 4),
    trim: std({ color: 0xe3dfd4, roughness: 0.8, emissive: 0x4a463e, emissiveIntensity: LIFT }),
    stone: std({ color: 0xd9d5c9, roughness: 0.82, emissive: 0x4a463e, emissiveIntensity: LIFT }),
    step: std({ color: 0xcfcbc0, roughness: 0.9, emissive: 0x4a463e, emissiveIntensity: LIFT }),
    brick: std({ map: brick, roughness: 0.92 }),
    frame: std({ color: 0xeeeae0, roughness: 0.6 }),
    iron: std({ color: 0x2a3a34, metalness: 0.6, roughness: 0.45, envMap: env, envMapIntensity: 0.4 }),
    door: std({ color: 0x2c2520, roughness: 0.7 }),
    tile: std({ map: tile.albedo, normalMap: tile.normal, color: 0xf2dacd, roughness: 0.85 }),
    deck: std({ map: gravel.albedo, normalMap: gravel.normal, color: 0xbfbab0, roughness: 0.95 }),
    copper: std({ map: copT.albedo, normalMap: copT.normal, color: 0x86a597, metalness: 0.3, roughness: 0.6, envMap: env, envMapIntensity: 0.35 }),
    skyglass: std({ color: NIGHT || DUSK ? 0x2e3538 : 0x4d5d62, metalness: 0.6, roughness: 0.18, envMap: env, envMapIntensity: NIGHT || DUSK ? 0.25 : 0.7, emissive: 0xffc070, emissiveIntensity: NIGHT ? 0.4 : DUSK ? 0.35 : 0 }),
    dark: std({ color: 0x1d1a17, roughness: 0.95 }),
    hedge: std({ color: 0x35542a, roughness: 1 }),
  };
  for (const k of ['tile', 'deck', 'copper']) for (const m of ['map', 'normalMap']) if (mats[k][m]) mats[k][m].repeat.set(k === 'tile' ? 1 / 3.2 : k === 'deck' ? 1 / 6 : 1 / 2, k === 'tile' ? 1 / 3.2 : k === 'deck' ? 1 / 6 : 1 / 2);
  const carved = mats.stone.clone(); carved.side = THREE.DoubleSide;

  // glass kinds: day map + warm "lit" emissive map; each kind exists lit and unlit
  const glassCache = new Map();
  const EI = NIGHT ? 1.5 : DUSK ? 1.15 : 0.03;
  function glassKey(kind, lit) {
    const key = kind + (lit ? '_on' : '_off');
    if (!glassCache.has(key)) {
      let day, on;
      if (kind === 'sash') { day = sashTex(3, 6); on = sashTex(3, 6, { lit: true, seed: 8 }); }
      else if (kind === 'sash2') { day = sashTex(2, 6, { seed: 9 }); on = sashTex(2, 6, { lit: true, seed: 10 }); }
      else if (kind === 'attic') { day = sashTex(2, 3, { seed: 14 }); on = sashTex(2, 3, { lit: true, seed: 15 }); }
      else if (kind === 'arch') { day = archWindowTex(); on = archWindowTex({ lit: true }); }
      else { day = doorTex(); on = doorTex({ lit: true }); }
      glassCache.set(key, std({ map: day, color: 0xffffff, metalness: 0.2, roughness: 0.18, envMap: env, envMapIntensity: kind === 'door' ? 0.15 : 0.6, emissive: lit ? 0xffffff : 0x000000, emissiveMap: on, emissiveIntensity: lit ? EI * (kind === 'door' ? 0.55 : 1) : 0 }));
    }
    mats[key] = glassCache.get(key); return key;
  }
  const litP = 0.62;
  const glassK = (kind) => glassKey(kind, R() < litP);

  const decalMat = (map, extra = {}) => std({ map, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, ...extra });
  const mSwag = decalMat(swagTex());
  const dentT = dentilTex(); dentT.repeat.set(1, 1);
  const decals = { swag: [], dent: [] };

  // ---------------------------------------------------------------- generic geometry helpers
  const mul = (A, Bm) => new THREE.Matrix4().multiplyMatrices(A, Bm);
  const ebox = (key, Fm, s0, s1, y0, y1, t0, t1) => B.add(key, new THREE.BoxGeometry(Math.abs(s1 - s0), Math.abs(y1 - y0), Math.abs(t1 - t0)), mul(Fm, M((s0 + s1) / 2, (y0 + y1) / 2, (t0 + t1) / 2)));
  function wallOpen(key, Fm, s0, s1, y0, y1, t0, t1, holes) {
    const ys = [...new Set([y0, y1, ...holes.flatMap((h) => [h[2], h[3]])])].filter((y) => y >= y0 - 1e-6 && y <= y1 + 1e-6).sort((a, b) => a - b);
    for (let i = 0; i < ys.length - 1; i++) {
      const ya = ys[i], yb = ys[i + 1], ym = (ya + yb) / 2;
      const cut = holes.filter((h) => h[2] < ym && h[3] > ym).sort((a, b) => a[0] - b[0]);
      let s = s0;
      for (const h of cut) { if (h[0] > s + 1e-3) ebox(key, Fm, s, h[0], ya, yb, t0, t1); s = Math.max(s, h[1]); }
      if (s1 > s + 1e-3) ebox(key, Fm, s, s1, ya, yb, t0, t1);
    }
  }
  const upPoly = (pts, ud, vd, sc = 1) => {
    const n = new THREE.Vector3().subVectors(pts[1], pts[0]).cross(new THREE.Vector3().subVectors(pts[2], pts[0]));
    return planarPoly(n.y >= 0 ? pts : [...pts].reverse(), ud, vd, sc);
  };
  // window: painted frame + glass (recessed), sill; Fm = edge frame, t = glass plane depth
  function windowUnit(Fm, s0, s1, y0, y1, t, kind, { surround = true } = {}) {
    const fw = 0.09;
    ebox('frame', Fm, s0, s1, y0, y0 + fw, t - 0.06, t + 0.1); ebox('frame', Fm, s0, s1, y1 - fw, y1, t - 0.06, t + 0.1);
    ebox('frame', Fm, s0, s0 + fw, y0, y1, t - 0.06, t + 0.1); ebox('frame', Fm, s1 - fw, s1, y0, y1, t - 0.06, t + 0.1);
    const g = new THREE.PlaneGeometry(s1 - s0, y1 - y0).translate((s0 + s1) / 2, (y0 + y1) / 2, t);
    B.add(glassK(kind), g, Fm, { uv: false });
    if (surround) {
      ebox('trim', Fm, s0 - 0.1, s1 + 0.1, y0 - 0.14, y0, t + 0.0, t + 0.3);                  // sill
      ebox('trim', Fm, s0 - 0.18, s1 + 0.18, y1, y1 + 0.2, t + 0.0, t + 0.16);                // lintel
    }
  }

  // cornice profile (Doe-like, scaled), extruded along an edge
  const CP = [[0, 0], [0.07, 0], [0.07, 0.08], [0.17, 0.12], [0.17, 0.32], [0.25, 0.36], [0.25, 0.68], [0.95, 0.68], [0.95, 1.0], [1.0, 1.03], [1.0, 1.08], [1.05, 1.1], [1.12, 1.22], [1.16, 1.32], [1.16, 1.4], [-1.4, 1.4], [-1.4, 0]];
  const cshape = (() => { const s = new THREE.Shape(); s.moveTo(CP[0][0], CP[0][1]); for (const q of CP.slice(1)) s.lineTo(q[0], q[1]); s.closePath(); return s; })();
  const CGEO = new THREE.ExtrudeGeometry(cshape, { depth: 1, bevelEnabled: false });
  const CBASIS = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0));
  const modTiles = [];
  // s0..s1 along the edge, y = base, t = reference plane (the wall face the profile starts at); kx/ky scale the profile
  function cornice(Fm, s0, s1, y, t, kx, ky, { mods = true } = {}) {
    const L = s1 - s0;
    const g = CGEO.clone().applyMatrix4(new THREE.Matrix4().makeScale(kx, ky, L));
    B.add('trim', g, mul(Fm, mul(new THREE.Matrix4().makeTranslation(s1, y, t), CBASIS)), { uvScale: 1 / 1.5 });
    if (mods) {
      const n = Math.floor(L / 0.62);
      for (let i = 0; i < n; i++) modTiles.push(mul(Fm, M(s0 + (i + 0.5) * (L / n), y + 0.53 * ky, t + 0.55 * kx, 0, 1, ky / 0.68, 1)));
    }
  }

  // ---------------------------------------------------------------- edge frames
  const edges = P.map((a, i) => {
    const b = P[(i + 1) % P.length], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), d = [dx / L, dz / L], n = [-d[1], d[0]];
    const Fm = new THREE.Matrix4().makeBasis(new THREE.Vector3(d[0], 0, d[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(n[0], 0, n[1])).setPosition(a[0], 0, a[1]);
    return { a, b, L, d, n, Fm };
  });
  edges.forEach((e, i) => {
    const pr = edges[(i + P.length - 1) % P.length] || null, nx = P[(i + 2) % P.length];
    const dPrev = (() => { const a = P[(i + P.length - 1) % P.length], b = P[i]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; })();
    const dNext = (() => { const a = P[(i + 1) % P.length], b = P[(i + 2) % P.length]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; })();
    e.convexStart = (dPrev[0] * e.d[1] - dPrev[1] * e.d[0]) < 0;         // turn direction at the start / end corner
    e.convexEnd = (e.d[0] * dNext[1] - e.d[1] * dNext[0]) < 0;
  });

  // ================================================================ SIDE AND REAR ELEVATIONS (every edge but the south front)
  const WROW = [[F + 0.9, F + 3.6, 'sash'], [CB + 0.75, CB + 3.65, 'sash'], [CB + 4.75, CB + 7.35, 'sash']];
  edges.forEach((e, i) => {
    const { Fm, L } = e;
    ebox('dark', Fm, 0.6, L - 0.6, FOOT, i === 0 ? CB : ARCH, -WT - 0.5, -WT);                                                 // interior backing behind the glass
    if (i === 0) return;
    const nb = Math.max(0, Math.round((L - 2.6) / 4.4)), w = nb ? (L - 2.6) / nb : 0;
    const centres = Array.from({ length: nb }, (_, k) => 1.3 + w * (k + 0.5));
    const lowHoles = [], upHoles = [];
    for (const c of centres) {
      const [x0, z0] = [P[i][0] + e.d[0] * c, P[i][1] + e.d[1] * c];
      const gnd = groundAt(x0 + e.n[0] * 0.5, z0 + e.n[1] * 0.5);
      if (gnd < F + 0.1) lowHoles.push([c - 0.8, c + 0.8, F + 0.9, F + 3.6]);
      if (gnd < F - 1.6) lowHoles.push([c - 0.55, c + 0.55, F - 2.9, F - 1.8]);                            // basement lights where the ground falls away
      upHoles.push([c - 0.8, c + 0.8, CB + 0.75, CB + 3.65], [c - 0.8, c + 0.8, CB + 4.75, CB + 7.35]);
    }
    wallOpen('rust', Fm, 0, L, FOOT, CB, -WT, 0, lowHoles);
    wallOpen('wall', Fm, 0, L, CB, ARCH, -WT, 0, upHoles);
    for (const h of lowHoles) windowUnit(Fm, h[0], h[1], h[2], h[3], -0.45, h[3] - h[2] > 2 ? 'sash' : 'sash2');
    for (const h of upHoles) windowUnit(Fm, h[0], h[1], h[2], h[3], -0.45, 'sash');
    // window surrounds on the upper floors: pilaster strips between bays read as ashlar piers; add a string course at each floor
    ebox('trim', Fm, -0.06, L + 0.06, CB - 0.55, CB, -0.05, 0.28);
    ebox('trim', Fm, -0.04, L + 0.04, F - 0.05, F + 0.3, -0.05, 0.12);
    ebox('trim', Fm, -0.04, L + 0.04, CB + 3.95, CB + 4.2, -0.05, 0.1);
    ebox('trim', Fm, -0.04, L + 0.04, CT + 0.0, CT + 0.7, -0.05, 0.14);                                    // architrave band
    ebox('wall', Fm, 0, L, CT + 0.7, ARCH, -WT, 0.0);
  });
  // cornices and the attic wall on every edge (front included); modillions on the main cornice
  edges.forEach((e, i) => {
    const s0 = e.convexStart ? -0.8 : 0.0, s1 = e.L + (e.convexEnd ? 0.8 : 0.0);
    cornice(e.Fm, s0, s1, ARCH, 0.0 + (i === 0 ? -0.12 : 0), 0.7, 0.68);
  });
  const PIN = offsetPoly(P, ATIN);
  {
    const shape = new THREE.Shape(PIN.map(([u, v]) => new THREE.Vector2(u, -v)));              // flip v so the extrusion keeps its orientation
    const g = new THREE.ExtrudeGeometry(shape, { depth: AT1 - AT0, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, AT0, 0);
    B.add('wall', g);
  }
  const attWin = [];
  edges.forEach((e, i) => {
    const Fa = mul(e.Fm, M(0, 0, -ATIN));
    const inL = e.L;
    const ia = e.convexStart ? ATIN : -ATIN, ib = inL - (e.convexEnd ? ATIN : -ATIN);
    const s0 = ia - (e.convexStart ? 0.45 : 0), s1 = ib + (e.convexEnd ? 0.45 : 0);
    cornice(Fa, s0 - 0.01, s1 + 0.01, AT1, 0.0, 0.42, 0.43, { mods: false });
    ebox('trim', e.Fm, ia, ib, AT0, AT0 + 0.2, -ATIN, -ATIN + 0.15);                                 // plinth course
    if (i === 0) { for (let k = 1; k <= 7; k++) attWin.push([i, BAY * (k + 0.5), k]); return; }
    const nb = Math.max(0, Math.round((e.L - 2.6) / 4.4)), w = nb ? (e.L - 2.6) / nb : 0;
    for (let k = 0; k < nb; k++) attWin.push([i, 1.3 + w * (k + 0.5), k]);
  });
  for (const [i, c] of attWin.map((a) => [a[0], a[1]])) {
    const Fm = edges[i].Fm, t = -ATIN;
    ebox('trim', Fm, c - 0.62, c + 0.62, AT0 + 0.45, AT0 + 1.7, t, t + 0.12);                         // surround
    const g = new THREE.PlaneGeometry(0.9, 1.1).translate(c, AT0 + 1.07, t + 0.15);
    B.add(glassK('attic'), g, Fm, { uv: false });
    ebox('trim', Fm, c - 0.7, c + 0.7, AT0 + 0.33, AT0 + 0.45, t, t + 0.25);
  }

  // ================================================================ SOUTH FRONT (the colonnade facade)
  const F0 = new THREE.Matrix4();                                                    // front frame = local frame (s = u, t = v)
  const cx = (k) => BAY * (k + 0.5);                                                 // centre of bay k
  // foundation + base course
  ebox('rust', F0, 0, FW, FOOT, F, -WT, 0);
  ebox('trim', F0, -0.05, FW + 0.05, F, F + 0.4, -WT, 0.1);
  // ---- arcade: nine arched bays, doors with fanlights, voussoirs, keystones
  const OW = 3.1, SPR = 3.3, ARR = OW / 2, BH = CB - F;
  {
    const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(BAY, 0); sh.lineTo(BAY, BH); sh.lineTo(0, BH); sh.closePath();
    const hole = new THREE.Path(); const c = BAY / 2;
    hole.moveTo(c - ARR, 0); hole.lineTo(c - ARR, SPR); hole.absarc(c, SPR, ARR, Math.PI, 0, true); hole.lineTo(c + ARR, 0); hole.closePath();
    sh.holes.push(hole);
    const bayGeo = new THREE.ExtrudeGeometry(sh, { depth: WT, bevelEnabled: false, curveSegments: 14 }).translate(0, 0, -WT);
    const doorShape = new THREE.Shape(); doorShape.moveTo(-ARR, 0); doorShape.lineTo(ARR, 0); doorShape.lineTo(ARR, SPR); doorShape.absarc(0, SPR, ARR, 0, Math.PI, false); doorShape.lineTo(-ARR, 0);
    const doorGeo = new THREE.ShapeGeometry(doorShape, 14); { const p = doorGeo.attributes.position, uv = doorGeo.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + ARR) / OW, p.getY(i) / (SPR + ARR)); }
    const vouss = [];
    for (let k = 0; k < NB; k++) {
      const x0 = k * BAY, c0 = x0 + BAY / 2;
      B.add('rust', bayGeo, M(x0, F, 0));
      B.add(glassK('door'), doorGeo, M(c0, F, -0.5), { uv: false });
      ebox('door', F0, c0 - ARR, c0 + ARR, F, F + 0.08, -0.6, -0.1);                                  // threshold
      // voussoirs (11 stones around the head) and keystone
      const NV = 11;
      for (let j = 0; j < NV; j++) {
        const a = Math.PI * (j + 0.5) / NV, mid = ARR + 0.31;
        if (j === (NV - 1) / 2) continue;
        vouss.push(M(c0 + Math.cos(a) * mid, F + SPR + Math.sin(a) * mid, 0.05, 0, 1, 1, 1, 0, a - Math.PI / 2));
      }
      B.add('trim', new THREE.BoxGeometry(0.62, 0.95, 0.26), M(c0, F + SPR + ARR + 0.4, 0.1));         // keystone
      ebox('trim', F0, c0 - ARR - 0.1, c0 - ARR + 0.02, F, F + SPR, -0.05, 0.08);                      // jamb returns
      ebox('trim', F0, c0 + ARR - 0.02, c0 + ARR + 0.1, F, F + SPR, -0.05, 0.08);
    }
    B.vouss = vouss;
  }
  // ---- stylobate: string course with brackets under the order, plinth blocks and the iron balustrade
  ebox('trim', F0, -0.15, FW + 0.15, CB - 0.95, CB - 0.55, -WT, 0.12);
  ebox('trim', F0, -0.15, FW + 0.15, CB - 0.55, CB, -WT, 0.32);
  ebox('stone', F0, -0.05, FW + 0.05, CB - 0.1, CB + 0.08, -2.4, 0.3);
  // ---- pavilions (bays 0 and 8) and the colonnade bays 1..7
  const colX = [2, 3, 4, 5, 6, 7].map((k) => BAY * k);
  const pavC = [cx(0), cx(8)];
  const PW_T = -0.1;                                                                   // pavilion wall face
  const CD = -2.3;                                                                     // recessed wall of the colonnade bays
  const barMats = [];
  const FL = ARCH - CT;
  // entablature block over the full width
  ebox('wall', F0, 0, FW, CT, CT + 0.75, CD, -0.05);
  ebox('trim', F0, -0.02, FW + 0.02, CT + 0.6, CT + 0.75, CD, 0.04);
  ebox('wall', F0, 0, FW, CT + 0.75, ARCH, CD, -0.12);
  ebox('trim', F0, -0.02, FW + 0.02, CT + 0.7, CT + 0.78, CD, 0.0);
  // recessed back wall of the colonnade bays with windows (7 bays)
  {
    const holes = [];
    for (let k = 1; k <= 7; k++) { const c = cx(k); holes.push([c - 0.85, c + 0.85, CB + 0.75, CB + 3.7], [c - 0.85, c + 0.85, CB + 4.45, CB + 7.1]); }
    wallOpen('wall', F0, BAY, 8 * BAY, CB, CT, CD - WT, CD, holes);
    for (const h of holes) {
      windowUnit(F0, h[0], h[1], h[2], h[3], CD - 0.4, 'sash');
      if (h[2] > CB + 4) {                                                             // panel + console sill under the upper windows
        ebox('trim', F0, h[0] - 0.2, h[1] + 0.2, h[2] - 0.5, h[2] - 0.14, CD, CD + 0.3);
        for (const sg of [h[0] - 0.05, h[1] - 0.15]) ebox('trim', F0, sg, sg + 0.2, h[2] - 0.75, h[2] - 0.2, CD, CD + 0.22);
      }
    }
    ebox('dark', F0, BAY + 0.5, 8 * BAY - 0.5, CB, CT, CD - WT - 0.5, CD - WT);
    ebox('trim', F0, BAY, 8 * BAY, CB + 3.9, CB + 4.1, CD, CD + 0.1);                  // floor string behind the order
    // ceiling of the loggia
    ebox('stone', F0, BAY, 8 * BAY, CT - 0.12, CT, CD, -0.1);
  }
  // pavilions: wall block with the tall arched window, balcony, pilaster pairs
  const archWinGeo = (() => {
    const wr = 1.5, sp = CB + 5.6;
    const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(BAY, 0); sh.lineTo(BAY, CT - CB); sh.lineTo(0, CT - CB); sh.closePath();
    const hole = new THREE.Path(), c = BAY / 2; hole.moveTo(c - wr, 0.9); hole.lineTo(c - wr, sp - CB); hole.absarc(c, sp - CB, wr, Math.PI, 0, true); hole.lineTo(c + wr, 0.9); hole.closePath();
    sh.holes.push(hole);
    return new THREE.ExtrudeGeometry(sh, { depth: 2.2, bevelEnabled: false, curveSegments: 16 }).translate(0, 0, CD);
  })();
  const archGlass = (() => {
    const wr = 1.5, sp = 5.6, sh = new THREE.Shape(); sh.moveTo(-wr, 0.9); sh.lineTo(wr, 0.9); sh.lineTo(wr, sp); sh.absarc(0, sp, wr, 0, Math.PI, false); sh.lineTo(-wr, 0.9);
    const g = new THREE.ShapeGeometry(sh, 16), p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + wr) / (2 * wr), (p.getY(i) - 0.9) / (sp + wr - 0.9));
    return g;
  })();
  const archBand = (c, ys, rin, rout, hj) => {
    const s = new THREE.Shape(); s.moveTo(c + rin, ys - hj); s.lineTo(c + rout, ys - hj); s.lineTo(c + rout, ys); s.absarc(c, ys, rout, 0, Math.PI, false);
    s.lineTo(c - rin, ys - hj); s.lineTo(c - rin, ys); s.absarc(c, ys, rin, Math.PI, 0, true); s.closePath();
    return new THREE.ExtrudeGeometry(s, { depth: 0.3, bevelEnabled: false, curveSegments: 16 });
  };
  const pilMats = [], pilCapMats = [], colMats = [], urnMats = [], balusterBars = [];
  for (const [pi, c] of pavC.entries()) {
    const x0 = c - BAY / 2;
    B.add('wall', archWinGeo, M(x0, CB, 0));
    // the window sits 1.1 m behind the wall face
    B.add(glassK('arch'), archGlass, M(c, CB, CD + 1.15), { uv: false });
    ebox('frame', F0, c - 1.5, c + 1.5, CB + 0.9, CB + 1.0, CD + 1.1, CD + 1.3);
    B.add('trim', archBand(c, CB + 5.6, 1.5, 1.95, 4.7), M(0, 0, 0.0));
    // pilaster pairs on both sides (four fluted pilasters per pavilion)
    for (const sg of [-1, 1]) for (const off of [2.16, 3.06]) { pilMats.push(M(c + sg * off, CB + 0.3, -0.1)); pilCapMats.push(M(c + sg * off, CT - 0.95, -0.1, 0)); }
    // swag in the frieze above the arch and between pilaster pairs
    decals.swag.push({ x0: c - 1.9, x1: c + 1.9, y0: CT + 0.62, y1: CT + 1.5, t: -0.115 });
    // balcony: slab on brackets with iron railing
    ebox('trim', F0, c - 2.0, c + 2.0, CB - 0.05, CB + 0.14, -0.1, 1.25);
    ebox('trim', F0, c - 2.05, c + 2.05, CB + 0.14, CB + 0.24, 1.15, 1.3);
    for (const sg of [-1, 1]) {
      B.add('stone', new THREE.BoxGeometry(0.34, 1.05, 0.9), M(c + sg * 1.4, CB - 0.65, 0.7, 0, 1, 1, 1, 0, 0));
      B.add('stone', new THREE.BoxGeometry(0.3, 0.5, 0.45), M(c + sg * 1.4, CB - 1.2, 0.95));
    }
    balusterBars.push({ x0: c - 1.95, x1: c + 1.95, t: 1.2, y: CB + 0.24, h: 0.95 });
    balusterBars.push({ x0: c - 1.95, x1: c - 1.95, t: 0.2, y: CB + 0.24, h: 0.95, side: [0.2, 1.2] });
    balusterBars.push({ x0: c + 1.95, x1: c + 1.95, t: 0.2, y: CB + 0.24, h: 0.95, side: [0.2, 1.2] });
    // pavilion piers + corner quoin strips
    ebox('trim', F0, x0 + (pi === 0 ? -0.04 : 0), x0 + BAY + (pi === 1 ? 0.04 : 0), CB, CB + 0.01, CD, 0);
  }
  // pavilion returns: solid walls between the pavilion and the first colonnade bay
  ebox('wall', F0, BAY - 0.2, BAY + 0.0, CB, CT, CD, PW_T); ebox('wall', F0, 8 * BAY, 8 * BAY + 0.2, CB, CT, CD, PW_T);
  // columns (6) on plinths, with iron balustrade between them
  for (const x of colX) {
    colMats.push(M(x, CB + PLH, -0.85));
    ebox('stone', F0, x - 1.15, x + 1.15, CB, CB + PLH, -1.9, 0.24);
    ebox('trim', F0, x - 1.2, x + 1.2, CB + PLH - 0.1, CB + PLH, -1.95, 0.28);
    // dies over the columns carry urns on the attic cornice
  }
  const railSpans = [[BAY * 1 + 0.4, colX[0] - 1.15], ...colX.slice(0, -1).map((x, i) => [x + 1.15, colX[i + 1] - 1.15]), [colX[5] + 1.15, BAY * 8 - 0.4]];
  for (const [a, b] of railSpans) balusterBars.push({ x0: a, x1: b, t: 0.1, y: CB + 0.08, h: 0.95 });
  // cornice returns at the column ends: dies/urns over columns, pavilion corners and the two pairs
  const urnX = [...colX, cx(0) - 2.6, cx(0) + 2.6, cx(8) - 2.6, cx(8) + 2.6];
  for (const x of urnX) {
    ebox('trim', F0, x - 0.5, x + 0.5, AT0, AT0 + 0.95, -0.95, 0.0);
    ebox('trim', F0, x - 0.56, x + 0.56, AT0 + 0.95, AT0 + 1.08, -1.0, 0.06);
    urnMats.push(M(x, AT0 + 1.08, -0.45));
  }
  // dentil band (decal) under the main cornice on every edge
  edges.forEach((e, i) => decals.dent.push({ Fm: e.Fm, L: e.L, s0: e.convexStart ? -0.7 : 0, s1: e.L + (e.convexEnd ? 0.7 : 0), y: ARCH + 0.12 * 0.68 / 0.68, t: i === 0 ? 0.17 * 0.7 - 0.12 + 0.01 : 0.17 * 0.7 + 0.01 }));

  // ---- balustrade bars (instanced), rails
  const bars = [];
  for (const b of balusterBars) {
    if (b.side) { const n = Math.round((b.side[1] - b.side[0]) / 0.16); for (let k = 0; k <= n; k++) bars.push(M(b.x0, b.y + b.h / 2 - 0.02, b.side[0] + (b.side[1] - b.side[0]) * k / n)); ebox('iron', F0, b.x0 - 0.03, b.x0 + 0.03, b.y + b.h - 0.05, b.y + b.h + 0.02, b.side[0], b.side[1]); ebox('iron', F0, b.x0 - 0.03, b.x0 + 0.03, b.y, b.y + 0.04, b.side[0], b.side[1]); continue; }
    const n = Math.round((b.x1 - b.x0) / 0.16);
    for (let k = 0; k <= n; k++) bars.push(M(b.x0 + (b.x1 - b.x0) * k / n, b.y + b.h / 2 - 0.02, b.t));
    ebox('iron', F0, b.x0, b.x1, b.y + b.h - 0.05, b.y + b.h + 0.03, b.t - 0.03, b.t + 0.03); ebox('iron', F0, b.x0, b.x1, b.y, b.y + 0.05, b.t - 0.03, b.t + 0.03);
  }

  // ================================================================ ENTRANCE STEPS (south front)
  // brick landing along the arcade, then a continuous flight down to the plaza; cheek walls at both ends
  const LAND = 4.3;
  ebox('brick', F0, 0, FW, F - 0.25, F, 0, LAND);
  ebox('stone', F0, 0, FW, F - 1.2, F - 0.25, 0.0, LAND + 0.05);
  // the lab ground south of the front is an uneven slope, so the flight is built in 2 m segments and a tread
  // is only emitted where the terrain lies below it (otherwise it would be buried)
  const RISE = 0.15, RUN = 0.8, NMAX = 9, SEG = 2.0, steps = [];
  for (let i = 0; i < NMAX; i++) {
    const y = F - 0.12 - (i + 1) * RISE, t0 = LAND + i * RUN;
    let run = null;
    for (let x = 0; x < FW - 1e-6; x += SEG) {
      const x1 = Math.min(FW, x + SEG), vis = groundAt((x + x1) / 2, t0 + RUN * 0.5) < y + 0.04;
      if (vis) { if (run) run[1] = x1; else run = [x, x1]; }
      else if (run) { steps.push([t0, t0 + RUN, y, run[0], run[1]]); run = null; }
    }
    if (run) steps.push([t0, t0 + RUN, y, run[0], run[1]]);
  }
  for (const [t0, t1, y, sa, sb] of steps) {
    ebox('step', F0, sa, sb, FOOT, y, t0, t1 + 0.02);
    ebox('trim', F0, sa, sb, y - 0.02, y + 0.03, t1 - 0.01, t1 + 0.04);
  }
  const NSTEP = NMAX, FLIGHT = NMAX * RUN;
  for (const [s0, s1] of [[-1.5, 0.0], [FW, FW + 1.5]]) {                                  // cheek walls stepping down with the flight
    ebox('wall', F0, s0, s1, FOOT, F + 0.55, -0.0, LAND + 0.04);
    for (let i = 0; i < 8; i++) { const y = F - 0.12 - (i + 1) * RISE, t0 = LAND + i * RUN; if (groundAt((s0 + s1) / 2, t0 + RUN) < y + 0.55) ebox('wall', F0, s0, s1, FOOT, y + 0.55, t0, t0 + RUN + 0.02); }
    ebox('trim', F0, s0 - 0.08, s1 + 0.08, F + 0.55, F + 0.65, 0.0, LAND + 0.1);
  }
  // west retaining wall running out from the steps (the ground falls away to the west)
  ebox('wall', F0, -3.2, -1.5, FOOT, F - 0.6, 0, LAND + FLIGHT);
  ebox('trim', F0, -3.3, -1.4, F - 0.6, F - 0.5, 0, LAND + FLIGHT + 0.1);

  // ================================================================ ROOF
  {
    const RIN = ATIN + 0.6, x0 = 3.0 + RIN, x1 = 59.7 - RIN, z0 = -56.2 + RIN, z1 = 0 - RIN, RUNR = 5.0, RISER = 2.6, YE = AT1 + 0.35, YR = YE + RISER;
    // flat deck inside the attic polygon
    {
      const shape = new THREE.Shape(PIN.map(([u, v]) => new THREE.Vector2(u, -v)));
      const g = new THREE.ExtrudeGeometry(shape, { depth: 0.2, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, YE - 0.2, 0);
      B.add('deck', g);
    }
    const V = (u, y, v) => new THREE.Vector3(u, y, v);
    const q = (a, b, c, d, ud, vd) => B.add('tile', upPoly([a, b, c, d], ud, vd, 1), null, { uv: false });
    const ex = new THREE.Vector3(1, 0, 0), ez = new THREE.Vector3(0, 0, 1);
    const sl = Math.hypot(RUNR, RISER);
    const sN = new THREE.Vector3(0, RISER / sl, RUNR / sl), sS = new THREE.Vector3(0, RISER / sl, -RUNR / sl);
    const sW = new THREE.Vector3(RUNR / sl, RISER / sl, 0), sE = new THREE.Vector3(-RUNR / sl, RISER / sl, 0);
    const a = [x0 + RUNR, z0 + RUNR], b = [x1 - RUNR, z1 - RUNR];
    q(V(x0, YE, z0), V(x1, YE, z0), V(b[0], YR, a[1]), V(a[0], YR, a[1]), ex, sN);          // north slope
    q(V(x0, YE, z1), V(x1, YE, z1), V(b[0], YR, b[1]), V(a[0], YR, b[1]), ex, sS);          // south slope
    q(V(x0, YE, z0), V(x0, YE, z1), V(a[0], YR, b[1]), V(a[0], YR, a[1]), ez, sW);          // west slope
    q(V(x1, YE, z0), V(x1, YE, z1), V(b[0], YR, b[1]), V(b[0], YR, a[1]), ez, sE);          // east slope
    B.add('deck', new THREE.BoxGeometry(b[0] - a[0], 0.2, b[1] - a[1]), M((a[0] + b[0]) / 2, YR + 0.1, (a[1] + b[1]) / 2), { uvScale: 1 });
    // hip ridges in copper
    for (const [p, r] of [[V(x0, YE, z0), V(a[0], YR, a[1])], [V(x1, YE, z0), V(b[0], YR, a[1])], [V(x0, YE, z1), V(a[0], YR, b[1])], [V(x1, YE, z1), V(b[0], YR, b[1])]]) {
      const mid = p.clone().add(r).multiplyScalar(0.5), len = p.distanceTo(r), dir = r.clone().sub(p).normalize();
      const q2 = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
      B.add('copper', new THREE.BoxGeometry(0.24, 0.2, len), new THREE.Matrix4().compose(mid.add(new THREE.Vector3(0, 0.08, 0)), q2, new THREE.Vector3(1, 1, 1)), { uvScale: 0.5 });
    }
    // dormers on the four slopes (small hipped-gable dormers, as in the aerial photo)
    const dorm = [];
    const nS = Math.floor((x1 - x0 - 4) / 5.6), nW = Math.floor((z1 - z0 - 4) / 5.6);
    for (let k = 0; k < nS; k++) { const u = x0 + 2.5 + ((x1 - x0 - 5) / (nS - 1 || 1)) * k; dorm.push([u, z1 - 1.6, 0]); dorm.push([u, z0 + 1.6, Math.PI]); }
    for (let k = 0; k < nW; k++) { const v = z0 + 2.5 + ((z1 - z0 - 5) / (nW - 1 || 1)) * k; dorm.push([x0 + 1.6, v, -Math.PI / 2]); dorm.push([x1 - 1.6, v, Math.PI / 2]); }
    for (const [u, v, ry] of dorm) {
      const yb = YE + 0.8, Md = M(u, 0, v, ry);                                                // dormer faces +z after the rotation
      B.add('wall', new THREE.BoxGeometry(1.5, 1.15, 1.7), mul(Md, M(0, yb + 0.57, 0)));
      const roof = [V(-0.95, yb + 1.15, 1.0), V(0.95, yb + 1.15, 1.0), V(0, yb + 1.9, 0.2), V(0, yb + 1.9, -0.7), V(-0.95, yb + 1.15, -0.9), V(0.95, yb + 1.15, -0.9)];
      B.add('tile', upPoly([roof[0], roof[1], roof[2]], ex, ez, 1), Md, { uv: false });
      B.add('tile', upPoly([roof[0], roof[2], roof[3], roof[4]], ex, ez, 1), Md, { uv: false });
      B.add('tile', upPoly([roof[1], roof[5], roof[3], roof[2]], ex, ez, 1), Md, { uv: false });
      const gl = new THREE.PlaneGeometry(0.95, 0.75).translate(0, yb + 0.6, 0.86);
      B.add(glassK('attic'), gl, Md, { uv: false });
    }
    // skylights on the flat deck
    for (const [u, v, w, d] of [[20, -26, 9, 14], [43, -26, 9, 14]]) {
      B.add('copper', new THREE.BoxGeometry(w + 0.6, 0.4, d + 0.6), M(u, YR + 0.4, v), { uvScale: 0.5 });
      B.add('skyglass', new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), M(u, YR + 0.63, v), { uv: false });
    }
    B.add('wall', new THREE.BoxGeometry(2.4, 2.2, 2.4), M(31.5, YR + 1.1, -41));
    B.add('trim', new THREE.BoxGeometry(2.8, 0.25, 2.8), M(31.5, YR + 2.3, -41));
  }

  // ================================================================ assemble
  let tris = B.build(mats, bldg);
  const { mergeGeometries } = await import('three/addons/BufferGeometryUtils.js');
  // decals: swags on the pavilion friezes
  {
    const list = [];
    for (const d of decals.swag) { const g = new THREE.PlaneGeometry(d.x1 - d.x0, d.y1 - d.y0); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * (d.x1 - d.x0) / 4); g.translate((d.x0 + d.x1) / 2, (d.y0 + d.y1) / 2, d.t); list.push(clean(g)); }
    if (list.length) { const g = mergeGeometries(list, false); const m = new THREE.Mesh(g, mSwag); m.name = 'wheeler_swag'; m.castShadow = false; m.userData.noShadow = true; bldg.add(m); tris += g.attributes.position.count / 3; }
    const dl = [];
    for (const d of decals.dent) { const L = d.s1 - d.s0; const g = new THREE.PlaneGeometry(L, 0.2); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * L / 0.5); g.translate((d.s0 + d.s1) / 2, d.y + 0.21, d.t); g.applyMatrix4(d.Fm); dl.push(clean(g)); }
    if (dl.length) { const g = mergeGeometries(dl, false); const m = new THREE.Mesh(g, decalMat(dentT)); m.name = 'wheeler_dentils'; m.castShadow = false; m.userData.noShadow = true; bldg.add(m); tris += g.attributes.position.count / 3; }
  }
  const inst = (geo, mat, list, name) => { if (!list.length) return; const im = instanced(geo, mat, list, name); bldg.add(im); tris += (geo.index ? geo.index.count : geo.attributes.position.count) / 3 * list.length; return im; };
  inst(new THREE.BoxGeometry(0.52, 0.6, 0.14), carved, B.vouss, 'wheeler_voussoirs');
  inst(ionicColumn(6.7, 1.45), carved, colMats, 'wheeler_columns');
  inst(flutedPilaster(0.82, 0.6, CT - 0.95 - (CB + 0.3)), carved, pilMats, 'wheeler_pilasters');
  inst(pilasterCap(0.82, 0.6), carved, pilCapMats, 'wheeler_pilaster_caps');
  inst(urnGeo().scale(1.3, 1.3, 1.3), carved, urnMats, 'wheeler_urns');
  inst(new THREE.BoxGeometry(0.03, 0.93, 0.03), mats.iron, bars, 'wheeler_rail_bars');
  inst(new THREE.BoxGeometry(0.2, 0.3, 0.66), mats.trim, modTiles, 'wheeler_modillions');
  inst(new THREE.SphereGeometry(1, 10, 6), mats.hedge, [], 'wheeler_hedge');
  // a pair of cast-iron lamp posts at the foot of the steps (as in the photos)
  {
    const lp = lampPost(4.0), lampMats = [];
    for (const u of [6.5, 57.5]) lampMats.push(M(u, groundAt(u, LAND + FLIGHT + 0.8) - 0.0, LAND + FLIGHT + 0.8));
    inst(lp.post, mats.iron, lampMats, 'wheeler_lamp_posts');
    const mg = std({ color: 0xf2e6c0, emissive: 0xffcf7a, emissiveIntensity: NIGHT ? 3.2 : DUSK ? 1.6 : 0.12, roughness: 0.3 });
    const lg = inst(lp.glass, mg, lampMats, 'wheeler_lamp_glass'); if (lg) lg.castShadow = false;
    if (NIGHT || DUSK) for (const m of lampMats) { const pl = new THREE.PointLight(0xffc477, (NIGHT ? 12 : 6), 14, 1.6); pl.position.set(m.elements[12], m.elements[13] + 4.2, m.elements[14]); bldg.add(pl); }
  }
  if (NIGHT || DUSK) {
    const k = NIGHT ? 1 : 0.5;
    for (const c of [8, 21, 35, 49, 58]) {
      const sp = new THREE.SpotLight(0xffd9a0, 100 * k, 30, 0.9, 1.0, 1.5);
      sp.position.set(c, F + 0.5, 5.5); sp.target.position.set(c, CT, -1); bldg.add(sp, sp.target);
    }
  }
  root.userData.triangles = Math.round(tris);
  window.__wheelerTris = Math.round(tris);
  console.log('[wheeler] triangles ~', Math.round(tris));
  // z-fighting: details lying exactly in the plane of the surface behind them are drawn over it (see ../trees/zbias.js)
  zbias(root, { doe_trim: 1, wheeler_voussoirs: 2, doe_attic_on: 1, doe_attic_off: 1, wheeler_pilaster_caps: 2 });   // caps share the voussoirs' material
  return root;

  // ---- local geometry factories (hoisted) ------------------------------------------------------------------------
  function ionicColumn(H, D) {                                                  // fluted Ionic column, origin at the bottom centre
    const parts = [], Rr = D / 2, baseH = 0.4, capH = 0.8, shaftH = H - baseH - capH;
    parts.push(lathe([[0, 0], [Rr * 1.3, 0], [Rr * 1.3, 0.08], [Rr * 1.2, 0.14], [Rr * 1.08, 0.2], [Rr * 1.12, 0.26], [Rr * 1.1, 0.33], [Rr, baseH], [0, baseH]], 32));
    const F_ = 24, S = 4, N = F_ * S, rings = 8, Rt = Rr * 0.88, fd = Rr * 0.065, pos = [], uvs = [], idx = [];
    for (let j = 0; j <= rings; j++) {
      const t = j / rings, y = baseH + t * shaftH, rr = t < 0.3 ? Rr : Rr - (Rr - Rt) * Math.pow((t - 0.3) / 0.7, 1.3), ef = Math.min(1, t / 0.04, (1 - t) / 0.04);
      for (let i = 0; i <= N; i++) { const phi = (i / N) * Math.PI * 2, f = (i % S) / S, fl = f < 0.15 ? 0 : Math.sin(Math.PI * (f - 0.15) / 0.85); const r = rr - fd * fl * Math.max(0, ef); pos.push(Math.sin(phi) * r, y, Math.cos(phi) * r); uvs.push(i / N * 3, t * 6); }
    }
    for (let j = 0; j < rings; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + N + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    const shaft = new THREE.BufferGeometry(); shaft.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); shaft.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); shaft.setIndex(idx); shaft.computeVertexNormals(); parts.push(shaft);
    const y = baseH + shaftH;
    parts.push(lathe([[Rt, y], [Rt * 1.04, y + 0.06], [Rt * 1.18, y + 0.2], [Rt * 1.12, y + 0.32], [0, y + 0.32]], 24));              // echinus
    parts.push(new THREE.TorusGeometry(Rt * 1.0, 0.03, 6, 24).rotateX(Math.PI / 2).translate(0, y + 0.02, 0));
    parts.push(new THREE.BoxGeometry(D * 1.25, 0.22, D * 0.95).translate(0, y + 0.43, 0));                                          // canal / bolster
    parts.push(new THREE.BoxGeometry(D * 1.7, 0.1, D * 1.25).translate(0, y + 0.69, 0));                                           // abacus
    for (const sx of [-1, 1]) {                                                                                                     // volutes
      parts.push(new THREE.CylinderGeometry(0.2, 0.2, D * 1.0, 14).rotateX(Math.PI / 2).translate(sx * D * 0.62, y + 0.42, 0));
      for (const sz of [-1, 1]) parts.push(new THREE.TorusGeometry(0.13, 0.035, 6, 14).translate(sx * D * 0.62, y + 0.42, sz * D * 0.5));
    }
    return mergeGeometries(parts.map(clean), false);
  }
  function flutedPilaster(w, dep, h) {                                          // origin: bottom of shaft, centred in x, wall at z = 0, front at +dep
    const s = new THREE.Shape(), n = 5, fw = (w * 0.82) / n, x0 = -w / 2;
    s.moveTo(x0, 0); s.lineTo(x0, -dep);
    let x = x0 + w * 0.09;
    s.lineTo(x, -dep);
    for (let k = 0; k < n; k++) { s.lineTo(x + fw * 0.12, -dep); s.lineTo(x + fw * 0.2, -dep + 0.06); s.lineTo(x + fw * 0.8, -dep + 0.06); s.lineTo(x + fw * 0.88, -dep); x += fw; }
    s.lineTo(x0 + w, -dep); s.lineTo(x0 + w, 0); s.closePath();
    return clean(new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false }).rotateX(-Math.PI / 2));
  }
  function pilasterCap(w, dep) {                                                 // Ionic pilaster capital (0.95 high), origin at the bottom of the capital
    const parts = [];
    parts.push(new THREE.BoxGeometry(w * 1.08, 0.5, dep * 1.02).translate(0, 0.25, dep / 2));
    parts.push(new THREE.BoxGeometry(w * 1.36, 0.14, dep * 1.18).translate(0, 0.7, dep / 2 + 0.03));
    parts.push(new THREE.BoxGeometry(w * 1.5, 0.1, dep * 1.3).translate(0, 0.82, dep / 2 + 0.05));
    for (const sx of [-1, 1]) { parts.push(new THREE.CylinderGeometry(0.16, 0.16, dep * 0.9, 12).rotateX(Math.PI / 2).translate(sx * w * 0.62, 0.52, dep / 2 + 0.1)); parts.push(new THREE.TorusGeometry(0.1, 0.03, 6, 12).translate(sx * w * 0.62, 0.52, dep + 0.05)); }
    return mergeGeometries(parts.map(clean), false);
  }
  function urnGeo() {
    return lathe([[0, 0], [0.34, 0], [0.34, 0.1], [0.24, 0.22], [0.2, 0.34], [0.38, 0.6], [0.44, 0.85], [0.4, 1.1], [0.3, 1.3], [0.36, 1.34], [0.2, 1.5], [0.1, 1.7], [0.04, 1.85], [0, 1.9]], 14);
  }
}
