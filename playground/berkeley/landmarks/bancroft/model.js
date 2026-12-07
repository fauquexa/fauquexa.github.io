// The Bancroft Library / Doe Annex, UC Berkeley (Arthur Brown Jr., 1949-50; seismic renovation and rooftop penthouses 2008)
// opus model. Frame: the Doe opus frame (campus grid, 16.28 deg): u east along Doe's north facade, v south, y = absolute height.
// Origin = Doe's NW corner (-191.6, -42.3). The annex stands east of Doe's main body, joined to it by a low two-storey link;
// the Gardner Stacks roof garden (landmarks/stacks) lies against its north face. Sources and rounds: opus/NOTES.md.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { clean, boxUV, instanced, lampPost } from '../doe/lib.js';
import { rng, envGradient, envNight, plazaTex } from '../doe/tex.js?v=2';
import { sashTex, corrugatedTex, louvreTex, frizeTex } from './tex.js?v=2';
import { zbias } from '../trees/zbias.js';

// ------------------------------------------------------------------ frame
const P0 = [-191.6, -42.3], TH = Math.atan2(0.2803, 0.9596), CS = Math.cos(TH), SN = Math.sin(TH);
const toW = (u, v) => [P0[0] + CS * u + SN * v, P0[1] - SN * u + CS * v];

// ------------------------------------------------------------------ dimensions (m)
// main block, wall faces: OSM way 24024508 (north face v 20.0, east u 110.3, south v 75.0) and the orthophoto (hip-roof edges,
// the attic ledge on the west side at u 76.2-77.7): 34.1 x 55 m. (r1 had it 4.5 m too far north, over the stacks' roof deck.)
const B = { u0: 76.2, u1: 110.3, v0: 20.0, v1: 75.0 };
// two-storey link to Doe's main body (OSM: north face v 22.6; Doe-side light wells u 65.5-68.9 x v 29.6-43.8 and 52.2-65.5);
// flat roof below Doe's upper windows (Campanile photo); its south end is an open brick court with a gate on Campanile Way
const LINK = { u0: 68.9, u1: B.u0, v0: 22.6, v1: 70.0, top: 48.2 };   // coping stays under Doe's upper-window sills (48.56)
const LINK_FILL = [[22.6, 29.6], [43.8, 52.2], [65.5, 70.0]];   // where the link reaches Doe's wall; between them the light wells
const DOE_E = 65.8;                                              // Doe main-body east wall (its pilasters reach 66.1)
const COURT = { u0: 66.1, u1: B.u0, v0: 70.0, v1: 76.9 };
const EN = { v: (B.v0 + B.v1) / 2, floor: 45.25 };               // east entrance, centre bay (OSM entrance node u 110.3 v 47.0, level 2)
const E = 59.4;                    // top of the attic cornice = roof eave (ref03 ray: 10.9 m above the 48.56 m eye at 74.8 m)
const ATT = { y0: 56.75, y1: 58.55, w: 0.95 };
const UP = { y0: 50.9, y1: 53.9, w: 1.6 }, LO = { y0: 46.5, y1: 49.5, w: 1.6 }, GF = { y0: 42.9, y1: 45.0, w: 1.3 };
const ROOF_D = 6.8, PITCH = 26 * Math.PI / 180, RTOP = E + ROOF_D * Math.tan(PITCH);   // hip ring depth from the orthophoto
const PENT = [{ u0: 86.5, u1: 96, v0: 33, v1: 60, top: 66.0 }, { u0: 96, u1: 100.2, v0: 37, v1: 56, top: 65.4 }];

export const footprint = [[66.1, B.v0 - 0.4], [B.u1 + 1.0, B.v0 - 0.4], [B.u1 + 1.0, B.v1 + 1.0], [COURT.u1, B.v1 + 1.0], [COURT.u1, COURT.v1 + 0.5], [66.1, COURT.v1 + 0.5]].map(([u, v]) => toW(u, v));
export const carveLayers = ['zone', 'props'];
export const carveAboveY = 40.0;
// the old map's annex is a world-aligned box (x -123..-64, z -54..13) that sticks out of the real, rotated footprint: remove its
// remainder too (east of Doe opus's footprint so Doe's own old geometry is not touched); old paths/stairs under the new east
// entrance, its ramp and the south court
export const carveRegions = [
  { poly: [[-90.0, -58.0], [-74.0, -58.0], [-74.0, -50.0], [-90.0, -50.0]], aboveY: 46.0, layers: ['zone'] },   // 3 old granite triangles left under the new north-east roof edge
  { poly: [[-123.0, -54.0], [-64.0, -54.0], [-64.0, 13.0], [-106.6, 13.0], [-123.0, -43.2]], aboveY: 41.2, layers: ['zone', 'props'] },
  { poly: [[B.u1, 41.5], [117.4, 41.5], [117.4, 53.5], [112.6, 53.5], [112.6, 76.0], [B.u1, 76.0]].map(([u, v]) => toW(u, v)), aboveY: 43.0, layers: ['site', 'props'] },
  { poly: [[COURT.u0, COURT.v0], [COURT.u1, COURT.v0], [COURT.u1, COURT.v1 + 0.5], [COURT.u0, COURT.v1 + 0.5]].map(([u, v]) => toW(u, v)), aboveY: 39.8, layers: ['site'] },
];

class Geo {
  constructor() { this.parts = new Map(); }
  add(key, g, m = null, uv = false) { const c = clean(g); if (m) c.applyMatrix4(m); if (uv) boxUV(c, 1); if (!this.parts.has(key)) this.parts.set(key, []); this.parts.get(key).push(c); }
  build(mats, group) {
    let tris = 0;
    for (const [k, list] of this.parts) {
      const g = mergeGeometries(list, false); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mats[k]); m.name = 'bancroft_' + k; m.castShadow = k !== 'glass' && k !== 'glassLit'; m.receiveShadow = true;
      group.add(m); tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
    }
    return tris;
  }
}
// extrude a side profile [(v, y)...] across u from uA to uB (uB > uA); right-handed so faces stay outward
function profileU(pts, uA, uB) {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([v, y]) => new THREE.Vector2(v, y))), { depth: uB - uA, bevelEnabled: false });
  g.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0)));
  return g.translate(uB, 0, 0);
}

export async function build(THREE_, ctx) {
  const t0 = performance.now();
  const T = ctx.time || 'day', NIGHT = T === 'night', DUSK = T === 'dusk';
  const root = new THREE.Group(); root.name = 'bancroft_opus';
  root.position.set(P0[0], 0, P0[1]); root.rotation.y = TH;
  const R = rng(1949), G = new Geo();
  const gnd = (u, v) => ctx.sampleGround(...toW(u, v));
  const base = Math.min(gnd(B.u0, B.v0), gnd(B.u1, B.v0), gnd(B.u1, B.v1), gnd(B.u0, B.v1), gnd(LINK.u0, LINK.v1)) - 1.0;
  const lampsAt = [];

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const tp = (name, s, color, o = {}) => { const t = ctx.texPair(name); for (const k of [t.albedo, t.normal]) { k.repeat.set(s, s); k.wrapS = k.wrapT = THREE.RepeatWrapping; } return new THREE.MeshStandardMaterial({ map: t.albedo, normalMap: t.normal, color, roughness: 0.85, ...o }); };
  const corr = corrugatedTex(); corr.repeat.set(0.25, 0.25);
  const brick = plazaTex(); brick.repeat.set(1 / 6.4, 1 / 6.4);
  const glassMat = (lit) => new THREE.MeshStandardMaterial({ map: sashTex(3, 4, { seed: lit ? 5 : 3 }), roughness: 0.25, metalness: 0.2, envMap: env, envMapIntensity: 0.6,
    emissive: lit ? 0xffffff : 0x000000, emissiveMap: lit ? sashTex(3, 4, { lit: true }) : null, emissiveIntensity: lit ? (NIGHT ? 1.3 : DUSK ? 0.7 : 0.0) : 0 });
  const mats = {
    wall: tp('path_light', 1 / 4, 0xffffff),
    trim: tp('path_light', 1 / 2, 0xfbfaf6, { roughness: 0.75 }),
    reveal: tp('path_light', 1 / 2, 0xd9d8d3),
    roof: tp('terracotta_tile', 1 / 2.5, 0xcdb2a6, { roughness: 0.8 }),
    flat: tp('flat_gravel_roof', 1 / 4, 0xc0bdb6),
    metal: new THREE.MeshStandardMaterial({ map: corr, color: 0xd5d9dc, roughness: 0.45, metalness: 0.55, envMap: env, envMapIntensity: 0.7 }),
    louvre: new THREE.MeshStandardMaterial({ map: louvreTex(), roughness: 0.5, metalness: 0.5, envMap: env, envMapIntensity: 0.5 }),
    link: tp('path_light', 1 / 4, 0xe9e6de),
    step: tp('path_light', 1 / 2, 0xf3f1ec),
    plant: new THREE.MeshStandardMaterial({ color: 0x5d7a3c, roughness: 0.95 }),
    court: new THREE.MeshStandardMaterial({ map: brick, roughness: 0.9 }),
    frieze: new THREE.MeshStandardMaterial({ map: frizeTex(), roughness: 0.8 }),
    door: new THREE.MeshStandardMaterial({ color: 0x4a3b2c, roughness: 0.45, metalness: 0.45, envMap: env, envMapIntensity: 0.4 }),
    rail: new THREE.MeshStandardMaterial({ color: 0x5b605f, roughness: 0.4, metalness: 0.7, envMap: env }),
    iron: new THREE.MeshStandardMaterial({ color: 0x3f5f52, metalness: 0.45, roughness: 0.5, envMap: env, envMapIntensity: 0.4 }),
    lampGlass: new THREE.MeshStandardMaterial({ color: 0xf2e6c0, emissive: 0xffcf7a, emissiveIntensity: NIGHT ? 3.2 : DUSK ? 1.6 : 0.12, roughness: 0.3 }),
    sash: new THREE.MeshStandardMaterial({ color: 0xeeece6, roughness: 0.55 }),
    glass: glassMat(false), glassLit: glassMat(true),
  };

  // ---------------------------------------------------------------- facades
  // A facade runs p0 -> p1 counter-clockwise in plan; its local frame has its origin at p1, x towards p0, y up, z outward.
  function facadeFrame(p0, p1) {
    const d = new THREE.Vector3(p1[0] - p0[0], 0, p1[1] - p0[1]).normalize(), X = d.clone().negate(), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3().crossVectors(X, Y);
    return new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(p1[0], 0, p1[1]);
  }
  const win = [];                                     // [frame, s, y0, y1, w, kind]
  // rows: [{y0, y1, w, n, pitch, kind, gf}] - n windows at `pitch`, centred on the face (the end bays stay blank, ref02)
  // skip(kind, i) leaves a window out; extraHoles [s, y0, y1, w] (doors) also interrupt the bands
  function facade(p0, p1, { rows = [], yb, yt, bands = [], corners = true, skip = null, extraHoles = [] }) {
    const L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), F = facadeFrame(p0, p1);
    const at = (s) => { const t = 1 - s / L; return [p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t]; };   // facade s -> plan (u, v)
    const holes = [...extraHoles];
    for (const row of rows) {
      for (let i = 0; i < row.n; i++) {
        const s = L / 2 + (i - (row.n - 1) / 2) * row.pitch;
        if (skip && skip(row.kind, i)) continue;
        if (row.gf) { const [u, v] = at(s); if (gnd(u, v) > row.y0 + 0.25) continue; }
        holes.push([s, row.y0, row.y1, row.w]); win.push([F, s, row.y0, row.y1, row.w, row.kind]);
      }
    }
    const shape = new THREE.Shape([new THREE.Vector2(0, yb), new THREE.Vector2(L, yb), new THREE.Vector2(L, yt), new THREE.Vector2(0, yt)]);
    for (const [s, y0, y1, w] of holes) shape.holes.push(new THREE.Path([new THREE.Vector2(s - w / 2, y0), new THREE.Vector2(s - w / 2, y1), new THREE.Vector2(s + w / 2, y1), new THREE.Vector2(s + w / 2, y0)]));
    G.add('wall', new THREE.ShapeGeometry(shape), F);
    // bands [y0, y1, projection]: they run past both ends by their projection so the corners close; doors cut them
    for (const [y0, y1, pr] of bands) {
      if (y0 < yb - 0.01) continue;
      let segs = [[-pr, L + pr]];
      for (const [s, h0, h1, w] of extraHoles) if (h0 < y1 && h1 > y0) segs = segs.flatMap(([a, b]) => [[a, Math.min(b, s - w / 2 - 0.45)], [Math.max(a, s + w / 2 + 0.45), b]]).filter(([a, b]) => b - a > 0.05);
      for (const [a, b] of segs) G.add('trim', new THREE.BoxGeometry(b - a, y1 - y0, pr).translate((a + b) / 2, (y0 + y1) / 2, pr / 2), F, true);
    }
    // flat corner quoin strips (the corners read as slightly proud strips in ref02)
    if (corners) for (const s of [0.3, L - 0.3]) G.add('trim', new THREE.BoxGeometry(0.6, 55.45 - Math.max(yb, 42.6), 0.08).translate(s, (55.45 + Math.max(yb, 42.6)) / 2, 0.04), F, true);
    // channelled rustication in the blank end bays of the two main storeys (ref02: horizontal joints every ~0.6 m)
    const r0 = rows.find((r) => r.kind === 'lo');
    if (corners && r0 && r0.n > 1) {
      const e = L / 2 - (r0.n - 1) / 2 * r0.pitch - r0.w / 2 - 0.45;
      if (e > 1.2) for (let y = 46.5; y < 55.3; y += 0.6) for (const s0 of [0.6, L - e]) G.add('trim', new THREE.BoxGeometry(e - 0.6, 0.05, 0.03).translate(s0 + (e - 0.6) / 2, y, 0.015), F, true);
    }
    return F;
  }
  const yb = base, BODY = 56.3, AT = 1.5;                       // body cornice top; attic set back 1.5 m on every side (ref02 corners)
  const bodyBands = [[42.3, 42.6, 0.12], [45.6, 45.9, 0.14], [55.45, 55.7, 0.2], [55.7, 55.95, 0.36], [55.95, BODY, 0.55]];
  const atticBands = [[58.75, 58.95, 0.18], [58.95, 59.15, 0.36], [59.15, E, 0.55]];
  const body = (n, pitch) => [{ ...GF, n, pitch, gf: true, kind: 'gf' }, { ...LO, n, pitch, kind: 'lo' }, { ...UP, n, pitch, kind: 'up' }];
  const att = (n, pitch) => [{ ...ATT, n, pitch, kind: 'attic' }];
  const ring = (o) => [[B.u0 + o, B.v0 + o], [B.u1 - o, B.v0 + o], [B.u1 - o, B.v1 - o], [B.u0 + o, B.v1 - o]];
  const [N0, N1, S1, S0] = ring(0), [a0, a1, a2, a3] = ring(AT);
  const EAST_L = B.v1 - B.v0, DOOR = { w: 2.4, y0: EN.floor, y1: EN.floor + 3.85 };   // c04: door + transom 3.9 m, surround to ~50.5
  // north: 10 bays (ref02); no ground-floor windows - the stacks' ramp and roof deck run along it
  facade(N0, N1, { rows: body(10, 2.86), yb, yt: BODY, bands: bodyBands, skip: (k) => k === 'gf' });
  // east: 17 bays (ref03, Commons photos of the entrance): the main door in the centre bay of the lower storey
  // c04: the east lower-storey windows are taller (3.7 m) and wider than on the other faces
  const eastRows = [{ ...GF, n: 17, pitch: 2.89, gf: true, kind: 'gf' }, { y0: 45.95, y1: 49.65, w: 1.7, n: 17, pitch: 2.89, kind: 'lo' }, { ...UP, w: 1.7, n: 17, pitch: 2.89, kind: 'up' }];
  const FE = facade(N1, S1, { rows: eastRows, yb, yt: BODY, bands: bodyBands, skip: (k, i) => i === 8 && (k === 'gf' || k === 'lo'),
    extraHoles: [[EAST_L / 2, DOOR.y0, DOOR.y1, DOOR.w]] });
  facade(S1, S0, { rows: body(10, 2.86), yb, yt: BODY, bands: bodyBands });               // south (Campanile Way)
  // west: the link covers it up to LINK.top; upper windows above it (Campanile photo, ref02 north return)
  facade(S0, N0, { rows: [{ ...UP, n: 17, pitch: 2.89, kind: 'up' }], yb, yt: BODY, bands: bodyBands });
  facade(a0, a1, { rows: att(15, 1.907), yb: BODY - 0.1, yt: E, bands: atticBands, corners: false });   // attic: 3 small windows per 2 bays
  facade(a1, a2, { rows: att(25, 1.927), yb: BODY - 0.1, yt: E, bands: atticBands, corners: false });
  facade(a2, a3, { rows: att(15, 1.907), yb: BODY - 0.1, yt: E, bands: atticBands, corners: false });
  facade(a3, a0, { rows: att(25, 1.927), yb: BODY - 0.1, yt: E, bands: atticBands, corners: false });
  // low parapet on the body cornice in front of the attic, and the gravel ledge behind it
  {
    const pts = ring(-0.25), h = 0.75;
    for (let k = 0; k < 4; k++) { const a = pts[k], b = pts[(k + 1) % 4], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      G.add('trim', new THREE.BoxGeometry(L + 0.3, h, 0.3).rotateY(-Math.atan2(b[1] - a[1], b[0] - a[0])).translate((a[0] + b[0]) / 2, BODY + h / 2, (a[1] + b[1]) / 2), null, true); }
    G.add('flat', new THREE.PlaneGeometry(B.u1 - B.u0, B.v1 - B.v0).rotateX(-Math.PI / 2).translate((B.u0 + B.u1) / 2, BODY + 0.07, (B.v0 + B.v1) / 2));
  }

  // ---------------------------------------------------------------- link to Doe: two storeys, flat roof, plain plaster with windows
  const cy = Math.max(gnd(COURT.u0 + 2, COURT.v1 - 1), gnd(COURT.u1 - 2, COURT.v1 - 1), gnd(COURT.u0 + 2, COURT.v0 + 1), gnd(COURT.u1 - 2, COURT.v0 + 1)) + 0.05;   // court level (flat, at its highest ground)
  {
    const L = LINK, lb = base - 0.5, h = L.top - lb;
    const blocks = [[L.u0, L.u1, L.v0, L.v1], ...LINK_FILL.map(([a, b]) => [DOE_E, L.u0 + 0.01, a, b])];
    for (const [u0, u1, v0, v1] of blocks) {
      G.add('link', new THREE.BoxGeometry(u1 - u0, h, v1 - v0).translate((u0 + u1) / 2, lb + h / 2, (v0 + v1) / 2), null, true);
      G.add('trim', new THREE.BoxGeometry(u1 - u0 + (u1 === L.u1 ? 0.1 : 0.2), 0.45, v1 - v0 + 0.2).translate((u0 + u1) / 2 + (u1 === L.u1 ? -0.05 : 0), L.top + 0.12, (v0 + v1) / 2), null, true);   // coping
      G.add('flat', new THREE.PlaneGeometry(u1 - u0 - 0.5, v1 - v0 - 0.5).rotateX(-Math.PI / 2).translate((u0 + u1) / 2, L.top + 0.42, (v0 + v1) / 2));
    }
    G.add('metal', new THREE.BoxGeometry(2.2, 1.3, 3.0).translate(72.5, L.top + 1.0, 36), null, true);     // roof hatch / fan housings (orthophoto)
    G.add('metal', new THREE.BoxGeometry(1.6, 1.0, 2.0).translate(72.0, L.top + 0.85, 58), null, true);
    const FW = facadeFrame([L.u0, L.v1], [L.u0, L.v0]);            // west face, into the light wells (s = v - v0)
    for (const [a, b] of [[29.6, 43.8], [52.2, 65.5]]) for (let v = a + 1.7; v < b - 1.0; v += 2.9) for (const [y0, y1] of [[42.0, 44.0], [45.9, 47.7]]) win.push([FW, v - L.v0, y0, y1, 1.2, 'link']);
    const FS = facadeFrame([L.u1, L.v1], [L.u0, L.v1]);            // south face on the court (s = u - u0)
    for (const u of [73.1, 75.1]) for (const [y0, y1] of [[cy + 1.0, cy + 3.0], [45.9, 47.7]]) win.push([FS, u - L.u0, y0, y1, 1.2, 'link']);
    win.push([FS, 70.8 - L.u0, cy, cy + 2.6, 1.8, 'ldoor']);
    win.push([FS, 70.8 - L.u0, 45.9, 47.7, 1.2, 'link']);
    const FN = facadeFrame([L.u0, L.v0], [L.u1, L.v0]);            // north face above the stacks' deck court (s = u1 - u)
    for (const u of [69.9, 73.6]) win.push([FN, L.u1 - u, 45.9, 47.7, 1.2, 'link']);
    win.push([FN, L.u1 - 71.5, 45.3, 47.6, 1.6, 'ldoor']);         // level-2 exit onto the deck (OSM node 10161144285)
  }
  // ---------------------------------------------------------------- brick court at the link's south end; wall and gate on Campanile Way
  {
    const C = COURT, cb = cy - 2.0, wy = cy + 2.4;
    G.add('court', new THREE.BoxGeometry(C.u1 - C.u0, cy - cb, C.v1 - C.v0).translate((C.u0 + C.u1) / 2, (cy + cb) / 2, (C.v0 + C.v1) / 2), null, true);
    for (const [u0, u1] of [[C.u0, 69.6], [72.0, C.u1]]) {
      G.add('wall', new THREE.BoxGeometry(u1 - u0, wy - cb, 0.4).translate((u0 + u1) / 2, (wy + cb) / 2, C.v1 - 0.2), null, true);
      G.add('trim', new THREE.BoxGeometry(u1 - u0 + 0.1, 0.18, 0.55).translate((u0 + u1) / 2, wy + 0.09, C.v1 - 0.2), null, true);
    }
    for (const u of [69.85, 71.75]) G.add('trim', new THREE.BoxGeometry(0.5, 3.0 + cy - cb, 0.6).translate(u, (cy + 3.0 + cb) / 2, C.v1 - 0.2), null, true);   // gate piers
    G.add('trim', new THREE.BoxGeometry(2.6, 0.45, 0.6).translate(70.8, cy + 3.2, C.v1 - 0.2), null, true);                                                    // lintel
    for (let u = 70.2; u < 71.45; u += 0.13) G.add('rail', new THREE.BoxGeometry(0.03, 2.3, 0.03).translate(u, cy + 1.15, C.v1 - 0.2));                         // iron gate
    G.add('rail', new THREE.BoxGeometry(1.4, 0.06, 0.05).translate(70.8, cy + 2.2, C.v1 - 0.2));
    G.add('rail', new THREE.BoxGeometry(1.4, 0.06, 0.05).translate(70.8, cy + 0.15, C.v1 - 0.2));
  }

  // ---------------------------------------------------------------- east entrance: stone surround with the lettered frieze, landing, steps, ramp
  {
    const F = FE, s = EAST_L / 2, { w, y0, y1 } = DOOR;
    G.add('reveal', new THREE.PlaneGeometry(0.5, y1 - y0).rotateY(Math.PI / 2).translate(s - w / 2, (y0 + y1) / 2, -0.25), F);
    G.add('reveal', new THREE.PlaneGeometry(0.5, y1 - y0).rotateY(-Math.PI / 2).translate(s + w / 2, (y0 + y1) / 2, -0.25), F);
    G.add('reveal', new THREE.PlaneGeometry(w, 0.5).rotateX(Math.PI / 2).translate(s, y1, -0.25), F);
    // bronze double door with glazed leaves and a transom
    G.add('door', new THREE.BoxGeometry(w, y1 - y0, 0.08).translate(s, (y0 + y1) / 2, -0.48), F);
    win.push([F, s - 0.55, y0 + 0.25, y0 + 2.35, 0.8, 'pane'], [F, s + 0.55, y0 + 0.25, y0 + 2.35, 0.8, 'pane'], [F, s, y0 + 2.55, y1 - 0.12, w - 0.3, 'pane']);
    for (const sx of [s - w / 2 - 0.2, s + w / 2 + 0.2]) G.add('trim', new THREE.BoxGeometry(0.4, y1 - y0 + 0.4, 0.14).translate(sx, (y0 + y1 + 0.4) / 2, 0.07), F, true);   // architrave
    G.add('trim', new THREE.BoxGeometry(w + 0.8, 0.2, 0.14).translate(s, y1 + 0.1, 0.07), F, true);
    G.add('frieze', new THREE.PlaneGeometry(w + 1.4, 0.36).translate(s, y1 + 0.47, 0.08), F);                  // THE BANCROFT LIBRARY
    G.add('trim', new THREE.BoxGeometry(w + 1.6, 0.62, 0.06).translate(s, y1 + 0.47, 0.03), F, true);
    G.add('trim', new THREE.BoxGeometry(w + 1.9, 0.14, 0.32).translate(s, y1 + 0.85, 0.16), F, true);    // cornice
    G.add('trim', new THREE.BoxGeometry(w + 2.1, 0.12, 0.42).translate(s, y1 + 0.98, 0.21), F, true);
    // landing in front of the door, steps down east to University Drive (OSM 1033736261), cheek walls with lamps
    const u0 = B.u1, ul = B.u1 + 1.8, v0 = EN.v - 4.2, v1 = EN.v + 4.2, sb = Math.min(gnd(116.5, EN.v), gnd(112, v1)) - 0.6;
    G.add('step', new THREE.BoxGeometry(ul - u0, EN.floor - sb, v1 - v0).translate((u0 + ul) / 2, (EN.floor + sb) / 2, (v0 + v1) / 2), null, true);
    const gS = gnd(116.8, EN.v) + 0.03, nS = Math.max(2, Math.round((EN.floor - gS) / 0.16)), rS = (EN.floor - gS) / nS, tS = 0.42;
    for (let k = 0; k < nS - 1; k++) { const a = ul + k * tS, top = EN.floor - (k + 1) * rS; G.add('step', new THREE.BoxGeometry(tS, top - sb, 6.0).translate(a + tS / 2, (top + sb) / 2, EN.v), null, true); }
    const sEnd = ul + (nS - 1) * tS;
    for (const vv of [EN.v - 3.25, EN.v + 3.25]) {
      const pr = [[ul - 0.1, sb], [sEnd + 0.3, sb], [sEnd + 0.3, gS + 0.6], [ul + 0.4, EN.floor + 0.6], [ul - 0.1, EN.floor + 0.6]];
      const gv = new THREE.ExtrudeGeometry(new THREE.Shape(pr.map(([x, y]) => new THREE.Vector2(x, y))), { depth: 0.5, bevelEnabled: false }).translate(0, 0, vv - 0.25);
      G.add('step', gv, null, true);
      lampsAt.push([ul + 0.15, EN.floor + 0.6, vv]);
    }
    G.add('court', new THREE.BoxGeometry(119.4 - sEnd, 0.5, 11.0).translate((sEnd + 119.4) / 2, gS - 0.24, EN.v), null, true);   // brick forecourt to the sidewalk (c04)
    // raised planter along the facade north of the entrance (c04/c03), shrubs on top
    const pv0 = B.v0 + 1.2, pv1 = v0 - 0.3, pt = EN.floor - 0.35, pb = Math.min(gnd(112.5, pv0), gnd(112.5, pv1)) - 0.5;
    G.add('step', new THREE.BoxGeometry(2.4, pt - pb, pv1 - pv0).translate(B.u1 + 1.2, (pt + pb) / 2, (pv0 + pv1) / 2), null, true);
    G.add('plant', new THREE.BoxGeometry(2.0, 0.45, pv1 - pv0 - 0.4).translate(B.u1 + 1.2, pt + 0.2, (pv0 + pv1) / 2), null, true);
    // ramp along the facade from the landing south to the SE corner (OSM 1033736260), low wall and steel rail
    const rv0 = v1, rv1 = B.v1 + 0.3, rE = gnd(111.4, rv1 + 0.3) + 0.04, rb = Math.min(gnd(111.4, rv1), gnd(111.4, rv0), rE) - 0.6;
    G.add('step', profileU([[rv0, rb], [rv1, rb], [rv1, rE], [rv0, EN.floor]], B.u1 + 0.02, B.u1 + 1.72), null, true);
    G.add('trim', profileU([[v0 - 0.3, rb], [rv1, rb], [rv1, rE + 0.75], [rv0, EN.floor + 0.75], [v0 - 0.3, EN.floor + 0.75]], B.u1 + 1.72, B.u1 + 2.02), null, true);
    G.add('trim', profileU([[v0 - 0.3, rb], [v0, rb], [v0, EN.floor + 0.75], [v0 - 0.3, EN.floor + 0.75]], B.u1 + 0.02, B.u1 + 1.72), null, true);   // north end of the landing
    const p0 = new THREE.Vector3(B.u1 + 1.87, EN.floor + 1.05, rv0), p1 = new THREE.Vector3(B.u1 + 1.87, rE + 1.05, rv1), d = p1.clone().sub(p0);
    G.add('rail', new THREE.CylinderGeometry(0.03, 0.03, d.length(), 6, 1, true), new THREE.Matrix4().compose(p0.clone().add(p1).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()), new THREE.Vector3(1, 1, 1)));
    for (let t = 0; t <= 1.001; t += 1 / 8) { const p = p0.clone().lerp(p1, t); G.add('rail', new THREE.CylinderGeometry(0.025, 0.025, 0.3, 6, 1, true).translate(p.x, p.y - 0.15, p.z)); }
  }

  // window openings: reveals, sash, sill; architraves and cornices over the two main storeys; flush units in the link
  const winLists = { glass: [], glassLit: [] };
  const pushGlass = (F, s, yc, z, w, h, lit) => winLists[lit ? 'glassLit' : 'glass'].push(new THREE.Matrix4().multiplyMatrices(F, new THREE.Matrix4().makeTranslation(s, yc, z).multiply(new THREE.Matrix4().makeScale(w, h, 1))));
  for (const [F, s, y0, y1, w, kind] of win) {
    const h = y1 - y0, yc = (y0 + y1) / 2;
    if (kind === 'pane') { pushGlass(F, s, yc, -0.43, w, h, NIGHT || DUSK); continue; }
    if (kind === 'link' || kind === 'ldoor') {
      if (kind === 'ldoor') G.add('door', new THREE.BoxGeometry(w, h, 0.08).translate(s, yc, 0.04), F);
      else { pushGlass(F, s, yc, 0.03, w, h, R() < 0.35); G.add('sash', new THREE.BoxGeometry(0.06, h, 0.05).translate(s, yc, 0.06), F); }
      for (const sx of [s - w / 2 - 0.07, s + w / 2 + 0.07]) G.add('trim', new THREE.BoxGeometry(0.14, h + 0.14, 0.1).translate(sx, yc + 0.07, 0.05), F, true);
      G.add('trim', new THREE.BoxGeometry(w + 0.28, 0.14, 0.1).translate(s, y1 + 0.07, 0.05), F, true);
      if (kind === 'link') G.add('trim', new THREE.BoxGeometry(w + 0.24, 0.08, 0.18).translate(s, y0 - 0.04, 0.09), F, true);
      continue;
    }
    const dp = 0.34;
    G.add('reveal', new THREE.PlaneGeometry(dp, h).rotateY(Math.PI / 2).translate(s - w / 2, yc, -dp / 2), F);
    G.add('reveal', new THREE.PlaneGeometry(dp, h).rotateY(-Math.PI / 2).translate(s + w / 2, yc, -dp / 2), F);
    G.add('reveal', new THREE.PlaneGeometry(w, dp).rotateX(Math.PI / 2).translate(s, y1, -dp / 2), F);
    G.add('reveal', new THREE.PlaneGeometry(w, dp).rotateX(-Math.PI / 2).translate(s, y0, -dp / 2), F);
    pushGlass(F, s, yc, -dp, w, h, R() < (kind === 'attic' ? 0.25 : 0.42));
    G.add('trim', new THREE.BoxGeometry(w + 0.24, 0.09, 0.2).translate(s, y0 - 0.045, 0.1), F, true);       // sill
    // white steel sash bars in front of the glass (3 x 4 lights, a heavier meeting rail; attic 2 x 2)
    const [nc, nr] = kind === 'attic' ? [2, 2] : kind === 'gf' ? [2, 3] : [3, 4], zb = -dp + 0.035;
    for (let i = 1; i < nc; i++) G.add('sash', new THREE.BoxGeometry(0.05, h, 0.05).translate(s - w / 2 + w * i / nc, yc, zb), F);
    for (let j = 1; j < nr; j++) G.add('sash', new THREE.BoxGeometry(w, j === nr / 2 ? 0.09 : 0.05, 0.05).translate(s, y0 + h * j / nr, zb), F);
    for (const sx of [s - w / 2 + 0.04, s + w / 2 - 0.04]) G.add('sash', new THREE.BoxGeometry(0.08, h, 0.07).translate(sx, yc, zb), F);
    for (const sy of [y0 + 0.04, y1 - 0.04]) G.add('sash', new THREE.BoxGeometry(w, 0.08, 0.07).translate(s, sy, zb), F);
    if (kind === 'lo' || kind === 'up') {
      for (const sx of [s - w / 2 - 0.07, s + w / 2 + 0.07]) G.add('trim', new THREE.BoxGeometry(0.14, h + 0.14, 0.06).translate(sx, yc + 0.07, 0.03), F, true);
      G.add('trim', new THREE.BoxGeometry(w + 0.28, 0.14, 0.06).translate(s, y1 + 0.07, 0.03), F, true);
      if (kind === 'lo') G.add('trim', new THREE.BoxGeometry(w + 0.6, 0.16, 0.22).translate(s, y1 + 0.42, 0.11), F, true);   // little cornice over the lower tier
    }
  }

  // ---------------------------------------------------------------- hip roof ring (terracotta) round a flat centre, hip caps
  {
    const o = 0.6, U0 = B.u0 + 1.5 - o, U1 = B.u1 - 1.5 + o, V0 = B.v0 + 1.5 - o, V1 = B.v1 - 1.5 + o, D = ROOF_D + o, I = [U0 + D, U1 - D, V0 + D, V1 - D];
    const rtop = E + D * Math.tan(PITCH);
    const outer = [[U0, V0], [U1, V0], [U1, V1], [U0, V1]], inner = [[I[0], I[2]], [I[1], I[2]], [I[1], I[3]], [I[0], I[3]]];
    const pos = [], uv = [], slope = D / Math.cos(PITCH);
    for (let k = 0; k < 4; k++) {
      const a = outer[k], b = outer[(k + 1) % 4], c = inner[(k + 1) % 4], d = inner[k], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const P = [[a[0], E, a[1]], [b[0], E, b[1]], [c[0], rtop, c[1]], [d[0], rtop, d[1]]];
      const dirx = (b[0] - a[0]) / L, dirz = (b[1] - a[1]) / L, sx = (p) => (p[0] - a[0]) * dirx + (p[2] - a[1]) * dirz;
      const Uv = P.map((p, i) => [sx(p), i < 2 ? 0 : slope]);
      for (const i of [0, 2, 1, 0, 3, 2]) { pos.push(...P[i]); uv.push(...Uv[i]); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
    G.add('roof', g);
    G.add('flat', new THREE.PlaneGeometry(I[1] - I[0], I[3] - I[2]).rotateX(-Math.PI / 2).translate((I[0] + I[1]) / 2, rtop - 0.05, (I[2] + I[3]) / 2));
    G.add('trim', new THREE.BoxGeometry(U1 - U0, 0.12, V1 - V0).translate((U0 + U1) / 2, E - 0.06, (V0 + V1) / 2), null, true);    // soffit
    // barrel-tile ribs (cover tiles) running up each slope, every 0.3 m, stopping at the hips
    const rib = new THREE.CylinderGeometry(0.085, 0.085, 1, 5, 1, true), up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();
    for (let k = 0; k < 4; k++) {
      const a = outer[k], b = outer[(k + 1) % 4], L = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, ix = -dz, iz = dx;   // inward normal
      const dir = new THREE.Vector3(ix * Math.cos(PITCH), Math.sin(PITCH), iz * Math.cos(PITCH)); q.setFromUnitVectors(up, dir);
      for (let t = 0.2; t < L - 0.1; t += 0.3) {
        const hz = Math.min(t, L - t, D) - 0.05; if (hz < 0.2) continue;
        const len = hz / Math.cos(PITCH), c = new THREE.Vector3(a[0] + dx * t + ix * hz / 2, E + hz * Math.tan(PITCH) / 2 + 0.03, a[1] + dz * t + iz * hz / 2);
        G.add('roof', rib, new THREE.Matrix4().compose(c, q, new THREE.Vector3(1, len, 1)));
      }
      G.add('roof', new THREE.CylinderGeometry(0.1, 0.1, L, 6, 1, true).rotateZ(Math.PI / 2), new THREE.Matrix4().makeRotationY(-Math.atan2(dz, dx)).setPosition((a[0] + b[0]) / 2, E + 0.06, (a[1] + b[1]) / 2));   // eave course
    }
    for (let k = 0; k < 4; k++) {                                     // hip caps (rounded ridge tiles)
      const a = new THREE.Vector3(outer[k][0], E + 0.05, outer[k][1]), b = new THREE.Vector3(inner[k][0], rtop + 0.05, inner[k][1]), L = a.distanceTo(b);
      const cap = new THREE.CylinderGeometry(0.13, 0.13, L, 8, 1, false, 0, Math.PI).rotateZ(Math.PI / 2);
      const m = new THREE.Matrix4().lookAt(a, b, new THREE.Vector3(0, 1, 0)).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2));
      m.setPosition(a.clone().lerp(b, 0.5)); G.add('roof', cap, m);
    }
    for (const [ia, ib] of [[0, 1], [1, 2], [2, 3], [3, 0]]) {        // parapet curb round the flat centre
      const a = inner[ia], b = inner[ib], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      G.add('trim', new THREE.BoxGeometry(L + 0.3, 0.3, 0.3).rotateY(-Math.atan2(b[1] - a[1], b[0] - a[0])).translate((a[0] + b[0]) / 2, rtop + 0.1, (a[1] + b[1]) / 2), null, true);
    }
  }
  // ---------------------------------------------------------------- 2008 penthouses: grey ribbed metal boxes with louvres
  for (const p of PENT) {
    const h = p.top - RTOP + 0.6;
    G.add('metal', new THREE.BoxGeometry(p.u1 - p.u0, h, p.v1 - p.v0).translate((p.u0 + p.u1) / 2, p.top - h / 2, (p.v0 + p.v1) / 2), null, true);
    G.add('trim', new THREE.BoxGeometry(p.u1 - p.u0 + 0.2, 0.18, p.v1 - p.v0 + 0.2).translate((p.u0 + p.u1) / 2, p.top + 0.05, (p.v0 + p.v1) / 2), null, true);
    for (let v = p.v0 + 4; v < p.v1 - 3; v += 9) for (const [uu, ry] of [[p.u1 + 0.02, Math.PI / 2], [p.u0 - 0.02, -Math.PI / 2]]) G.add('louvre', new THREE.PlaneGeometry(2.6, 1.3).rotateY(ry).translate(uu, p.top - 1.4, v));
    for (const [vv, ry] of [[p.v0 - 0.02, Math.PI], [p.v1 + 0.02, 0]]) G.add('louvre', new THREE.PlaneGeometry(2.6, 1.3).rotateY(ry).translate((p.u0 + p.u1) / 2, p.top - 1.4, vv));
  }

  // ---------------------------------------------------------------- assemble
  let tris = G.build(mats, root);
  const quad = new THREE.PlaneGeometry(1, 1);
  for (const k of ['glass', 'glassLit']) if (winLists[k].length) { const im = instanced(quad, mats[k], winLists[k], 'bancroft_' + k); im.receiveShadow = true; root.add(im); tris += 2 * winLists[k].length; }
  if (lampsAt.length) {
    const lp = lampPost(3.4), lm = lampsAt.map(([u, y, v]) => new THREE.Matrix4().makeTranslation(u, y, v));
    const ip = instanced(lp.post, mats.iron, lm, 'bancroft_lamp_posts'); ip.castShadow = true; root.add(ip);
    root.add(instanced(lp.glass, mats.lampGlass, lm, 'bancroft_lamp_glass'));
    tris += (lp.post.attributes.position.count / 3 + lp.glass.attributes.position.count / 3) * lm.length;
    if (NIGHT || DUSK) for (const [u, y, v] of lampsAt) { const pl = new THREE.PointLight(0xffc477, NIGHT ? 10 : 5, 12, 1.6); pl.position.set(u + 0.4, y + 3.4, v); root.add(pl); }
  }
  if (NIGHT || DUSK) { const pl = new THREE.PointLight(0xffe2b0, NIGHT ? 8 : 4, 10, 1.6); pl.position.set(B.u1 + 1.5, EN.floor + 3.0, EN.v); root.add(pl); }   // the lit doorway
  root.updateMatrixWorld(true);
  const ms = Math.round(performance.now() - t0);
  window.__bancroftInfo = { tris: Math.round(tris), windows: win.length, base, ms, court: cy };
  console.log('[bancroft opus] triangles ~', Math.round(tris), 'windows', win.length, 'base', base.toFixed(2), 'ms', ms);
  // surfaces exactly in the plane of another one: the front one is drawn over the back one (see trees/zbias.js, opus/NOTES.md)
  zbias(root, { bancroft_glass: 1, bancroft_glassLit: 1, bancroft_trim: 3, bancroft_step: 1, bancroft_metal: 1, bancroft_louvre: 2, bancroft_court: 1, bancroft_wall: 2 });
  return root;
}
