// UC Berkeley physics complex — opus model.
//   Physics South  = Old LeConte Hall (John Galen Howard, 1923-24; NRHP 2004): 3 storeys over a half-basement, stucco over
//                    reinforced concrete, giant Ionic order, pedimented end pavilions, red-tile hipped roof, copper/glass skylight.
//   Physics North  = "New" LeConte / LeConte Annex (Miller & Warnecke, 1949-50): stripped classical, joined to the NW corner of
//                    Physics South by a 3-storey link wing (OSM way 24024500 is the outline of North + link + South).
//   Birge Hall     = Warnecke & Warnecke, 1964 (OSM way 24024501), free-standing west of Physics South, tied to both
//                    LeConte buildings by elevated 3-level steel-and-glass breezeways.
// Building frame ("local"): u along bearing 73.7 deg (ENE, the campus grid), v along 163.7 deg (SSE), y = absolute height.
// Origin = NW corner of Physics North (OSM node), see NOTES.md.
import * as THREE from 'three';
import { Batcher, M, clean, planarPoly, lathe, lampPost, instanced } from '../doe/lib.js';
import { envGradient, envNight, rng } from '../doe/tex.js?v=2';
import { zbias } from '../trees/zbias.js';

const O = [14.57, -94.56];
const UX = [0.9598, -0.2807], VZ = [0.2807, 0.9598];
const TH = Math.atan2(0.2807, 0.9598);
export const toWorld = (u, v) => [O[0] + UX[0] * u + VZ[0] * v, O[1] + UX[1] * u + VZ[1] * v];

// ------------------------------------------------------------------ plan (m, building frame) — from OSM, see NOTES.md
const PS = { u0: 40.0, u1: 68.6, v0: 34.0, v1: 92.8 };        // Physics South (old LeConte)
const PN = { u0: 0.0, u1: 25.6, v0: 0.0, v1: 57.0 };          // Physics North (1950)
const PX = { u0: 25.6, u1: 27.0, v0: 52.3, v1: 57.0 };        // small SE extension of Physics North
const LK = { u0: 25.6, u1: 40.0, v0: 34.0, v1: 52.3 };        // 3-storey link
const BG = { u0: -6.6, u1: 30.7, v0: 69.3, v1: 100.0 };       // Birge Hall
const BR1 = { u0: 18.6, u1: 23.4, v0: 57.0, v1: 69.3 };       // breezeway Physics North <-> Birge
const BR2 = { u0: 30.7, u1: 40.0, v0: 77.4, v1: 82.2 };       // breezeway Birge <-> Physics South (south end of its west front)

// ------------------------------------------------------------------ levels (absolute y)
const FOUND = 46.4;
// Physics South
const PAV = 8.0, REC = 0.6, NB = 9, BAY = (PS.v1 - PS.v0 - 2 * PAV) / NB;   // 9 bays of 4.756 m between the pavilions
const B0 = 50.4, F1 = 54.4, SB = 59.0, OT = SB + 10.1, ARC = OT + 0.7, EAVE = ARC + 0.95;   // basement, 1st floor, stylobate, order top, cornice
const RISE = 2.77, RIN = 4.8, DECK = EAVE + RISE + 1.2;                      // 30 deg slopes, then a 1.2 m upper wall to the deck
const DOORY = F1 + 1.45, DHEAD = 62.25;                                       // east entrances: door sill / head of the frame (c7)
// Physics North + link
const NG = 49.2, NFL = [49.2, 53.4, 57.6, 61.8], NTOP = 66.0, NEAVE = 66.6;
// Birge
// G at grade (walkway / plaza ~48.5), tall ground floor, floors 1-4 at 3.5 m, 5 = attic under the eave; B1/B2 below grade
const BG0 = 48.55, BFL = [48.55, 52.95, 56.45, 59.95, 63.45, 66.95], BSOF = 69.95, BEAVE = 70.35, BOV = 1.6;

// footprint: every building, the breezeways, steps and the paving that is rebuilt (kept off the Campanile plaza: x > 25)
const FP_LOCAL = [[-2.2, -3.5], [29.0, -3.5], [29.0, 31.2], [71.8, 31.2], [71.8, 96.6], [32.6, 96.6], [32.6, 101.8], [-11.6, 101.8], [-11.6, 67.0], [-2.2, 67.0]];
export const footprint = FP_LOCAL.map(([u, v]) => toWorld(u, v));
export const carveLayers = ['zone', 'props', 'site'];
export const carveAboveY = 47.6;

// ------------------------------------------------------------------ facade frames (s along, y up, t inward)
const RY = { N: 0, S: Math.PI, W: Math.PI / 2, E: -Math.PI / 2 };
const frame = (side, ou, ov) => new THREE.Matrix4().makeRotationY(RY[side]).setPosition(ou, 0, ov);
const mul = (A, B) => new THREE.Matrix4().multiplyMatrices(A, B);
const faces = (b) => ({            // the four facades of a box: frame + length
  N: [frame('N', b.u0, b.v0), b.u1 - b.u0], S: [frame('S', b.u1, b.v1), b.u1 - b.u0],
  W: [frame('W', b.u0, b.v1), b.v1 - b.v0], E: [frame('E', b.u1, b.v0), b.v1 - b.v0],
});

let PTEX = null;
export async function build(THREE_, ctx) {
  const T = ctx.time || 'day', NIGHT = T === 'night', DUSK = T === 'dusk', DARK = NIGHT || DUSK;
  const P = await (PTEX || (PTEX = import('./ptex.js?v=2')));   // one module instance for all three phases (was re-imported per build, so every canvas was redrawn)
  const root = new THREE.Group(); root.name = 'physics_opus';
  const bldg = new THREE.Group(); bldg.position.set(O[0], 0, O[1]); bldg.rotation.y = TH; root.add(bldg);
  const B = new Batcher();
  const R = rng(7);
  const gL = (u, v) => { const [x, z] = toWorld(u, v); return ctx.sampleGround(x, z); };
  const fpt = (F, s, t) => { const p = new THREE.Vector3(s, 0, t).applyMatrix4(F); return [p.x, p.z]; };
  const gF = (F, s, t = -1.2) => gL(...fpt(F, s, t));

  // ---------------------------------------------------------------- materials
  const TEX = './berkeley/textures/';
  const env = NIGHT ? envNight() : envGradient();
  const tpr = (name, r) => { const t = ctx.texPair(name); t.albedo.repeat.set(r, r); t.normal.repeat.set(r, r); return t; };
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const LIFT = NIGHT ? 0 : DUSK ? 0.08 : 0.22;                 // bounce light: the lab sun leaves the east fronts in shade
  // rusticated plinth: horizontal grooves every 0.55 m (canvas over the campus stucco albedo + matching normal map)
  const rows = [0.55, 1.1, 1.65, 2.2];
  const rustMap = await P.overlayTex(TEX + 'path_light_albedo.jpg', 2.2, 2.2, 160, (g, w, h, px) => {
    for (const y of rows) { g.fillStyle = 'rgba(60,52,44,0.45)'; g.fillRect(0, y * px - 4, w, 4); g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(0, y * px, w, 2); }
  }, { tint: '#efe6d6', key: 'rust' });
  const rustNorm = P.grooveNormal(2.2, 2.2, 160, rows);
  rustMap.repeat.set(1 / 2.2, 1 / 2.2); rustNorm.repeat.set(1 / 2.2, 1 / 2.2);
  // Physics North ashlar (scored concrete blocks 1.3 x 0.6 m, ref13)
  const ashMap = await P.overlayTex(TEX + 'path_light_albedo.jpg', 2.6, 2.4, 160, (g, w, h, px) => {
    g.strokeStyle = 'rgba(70,66,60,0.35)'; g.lineWidth = 2;
    for (let r = 0; r < 4; r++) { g.beginPath(); g.moveTo(0, r * 0.6 * px); g.lineTo(w, r * 0.6 * px); g.stroke(); for (let k = 0; k < 2; k++) { const x = ((k + (r % 2) * 0.5) * 1.3) * px; g.beginPath(); g.moveTo(x, r * 0.6 * px); g.lineTo(x, (r + 1) * 0.6 * px); g.stroke(); } }
  }, { tint: '#ecebe7', key: 'ash' });
  ashMap.repeat.set(1 / 2.6, 1 / 2.4);
  const A = (name, r) => tpr(name, r).albedo, N2 = (name, r) => ctx.texPair(name).normal;
  const pair = (name, r) => tpr(name, r);
  const pm = (name, r) => { const t = tpr(name, r); return { map: t.albedo, normalMap: t.normal }; };
  const lift = (o) => ({ emissive: 0x4a463e, emissiveIntensity: LIFT, ...o });
  const mats = {
    stucco: std(lift({ ...pm('path_light', 1 / 3), normalScale: new THREE.Vector2(0.35, 0.35), color: 0xe4dfd3, roughness: 0.9 })),
    trim: std(lift({ map: tpr('path_light', 1 / 2).albedo, color: 0xefe7d8, roughness: 0.85 })),
    rust: std(lift({ map: rustMap, normalMap: rustNorm, normalScale: new THREE.Vector2(1.2, 1.2), color: 0xffffff, roughness: 0.92 })),
    ashlar: std(lift({ map: ashMap, color: 0xffffff, roughness: 0.88 })),
    nltrim: std(lift({ map: tpr('path_light', 1 / 2).albedo, color: 0xeeeeeb, roughness: 0.85 })),
    bconc: std(lift({ ...pm('path_light', 1 / 3), normalScale: new THREE.Vector2(0.3, 0.3), color: 0xdcdcd8, roughness: 0.9 })),
    sash: std({ color: 0xb4adb0, roughness: 0.6 }),
    nlsash: std({ color: 0xd9d8d2, roughness: 0.55 }),
    bframe: std({ color: 0x3b3631, metalness: 0.6, roughness: 0.45, envMap: env }),
    alu: std({ color: 0xb9bcbf, metalness: 0.8, roughness: 0.32, envMap: env }),
    tile: std({ ...pm('terracotta_tile', 1 / 2.4), color: 0xf3ddd2, roughness: 0.82 }),
    copper: std({ ...pm('copper_patina', 1 / 2), color: 0x9cbbad, metalness: 0.3, roughness: 0.6, envMap: env, envMapIntensity: 0.4 }),
    skyglass: std({ color: DARK ? 0x39433f : 0x7f9a90, metalness: 0.4, roughness: 0.2, envMap: env, envMapIntensity: DARK ? 0.3 : 0.8, emissive: 0xffd9a0, emissiveIntensity: NIGHT ? 0.55 : DUSK ? 0.35 : 0, transparent: false }),
    deck: std({ ...pm('flat_gravel_roof', 1 / 6), color: 0xc9c7c2, roughness: 0.95 }),
    mech: std({ color: 0xc7c8c4, metalness: 0.35, roughness: 0.55, envMap: env, envMapIntensity: 0.4 }),
    mechdark: std({ color: 0x4a4d4f, metalness: 0.4, roughness: 0.6 }),
    dark: std({ color: 0x23211f, roughness: 0.9 }),
    oak: std({ map: P.oakDoorTex(), roughness: 0.55 }),
    iron: std({ color: 0x1c1e1d, metalness: 0.6, roughness: 0.5 }),
    steel: std({ color: 0x2e3133, metalness: 0.7, roughness: 0.4, envMap: env }),
    ceil: std({ color: 0xeeeeea, roughness: 0.6, emissive: 0xfff3dc, emissiveIntensity: NIGHT ? 1.6 : DUSK ? 1.0 : 0.15 }),
    brick: std({ ...pm('red_brick', 1 / 1.5), color: 0xe0c0b4, roughness: 0.9 }),
    conc: std({ ...pm('path_light', 1 / 2.5), color: 0xd8d4cc, roughness: 0.92 }),
    curb: std({ map: tpr('light_concrete', 1 / 3).albedo, color: 0xe2ded6, roughness: 0.9 }),
    asphalt: std({ ...pm('asphalt', 1 / 4), color: 0xb5b5b5, roughness: 0.95 }),
    brickgrid: std({ map: (() => { const t = P.brickGridTex(); t.repeat.set(1 / 3, 1 / 3); return t; })(), roughness: 0.9 }),
    bandpath: std({ map: (() => { const t = P.bandPathTex(); t.repeat.set(1 / 4, 1 / 4); return t; })(), roughness: 0.9 }),
    mulch: std({ color: 0x4a3626, roughness: 1 }),
    shrub: std({ color: 0x34502c, roughness: 1 }),
    shrub2: std({ color: 0x4d6a34, roughness: 1 }),
    wood: std({ color: 0x8a6a48, roughness: 0.75 }),
    rubble: std({ ...pm('sandstone', 1 / 1.2), color: 0xc9b9a2, roughness: 0.95 }),
  };
  const atlas = P.officeAtlas();
  const glassMat = (tint) => std({ color: tint, metalness: 0.5, roughness: 0.08, envMap: env, envMapIntensity: 0.85, emissive: DARK ? 0xffe4bd : 0xffffff, emissiveMap: atlas, emissiveIntensity: NIGHT ? 1.35 : DUSK ? 1.0 : 0.06 });
  mats.glass = glassMat(0x1f2629);
  mats.bglass = glassMat(0x232b2e);
  mats.brglass = std({ color: 0x2a3438, metalness: 0.5, roughness: 0.1, envMap: env, envMapIntensity: 0.9, emissive: 0xfff1d8, emissiveIntensity: NIGHT ? 0.12 : DUSK ? 0.08 : 0.0, transparent: true, opacity: DARK ? 0.55 : 0.82 });
  const carved = mats.stucco.clone(); carved.side = THREE.DoubleSide;

  // decal planes (explicit UVs) collected per texture
  const decalMat = (map, extra = {}) => std(lift({ map, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, ...extra }));
  const D = {
    anth: { mat: decalMat(P.anthemionTex(), { color: 0xe2ddd2 }), list: [] },
    cap: { mat: decalMat(P.capitalTex()), list: [] },
    pan: { mat: decalMat(P.pilasterPanelTex(), { color: 0xd9d3c7 }), list: [] },
    egg: { mat: decalMat(P.eggDartTex()), list: [] },
    insc: { mat: decalMat(P.letteringTex('LE  CONTE  HALL')), list: [] },
    grille: { mat: std(lift({ map: P.grilleTex(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85 })), list: [] },
    nlsign: { mat: std({ map: P.letteringTex('PHYSICS  NORTH', { bg: '#15191b', fg: '#eeeeee', light: true, font: '600 70px "Helvetica Neue", Arial, sans-serif', spacing: 6 }), roughness: 0.2, metalness: 0.3 }), list: [] },
    birge: { mat: std(lift({ map: P.letteringTex('BIRGE  HALL', { bg: '#dcdcd8', fg: '#3a3833', font: '700 84px "Helvetica Neue", Arial, sans-serif', spacing: 12 }), roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })), list: [] },
    coffer: { mat: std({ map: P.cofferTex(), roughness: 0.85, emissive: 0xffd9a0, emissiveMap: P.cofferTex(), emissiveIntensity: NIGHT ? 0.35 : DUSK ? 0.2 : 0.12, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), list: [] },
    ring: { mat: std({ map: P.ringRailTex(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.4 }), list: [] },
    signPS: { mat: std({ map: P.campusSignTex('Physics South', 'Department of Physics'), roughness: 0.5, emissive: 0xffffff, emissiveIntensity: NIGHT ? 0.25 : 0 }), list: [] },
    signPN: { mat: std({ map: P.campusSignTex('Physics North', 'Department of Physics'), roughness: 0.5, emissive: 0xffffff, emissiveIntensity: NIGHT ? 0.25 : 0 }), list: [] },
    signBG: { mat: std({ map: P.campusSignTex('Birge Hall', 'Physics · Astronomy'), roughness: 0.5, emissive: 0xffffff, emissiveIntensity: NIGHT ? 0.25 : 0 }), list: [] },
  };
  const plane = (key, F, s0, s1, y0, y1, t, uRep = 1, vRep = 1) => {
    const g = new THREE.PlaneGeometry(s1 - s0, y1 - y0); g.rotateY(Math.PI);           // facing -t (outwards)
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * uRep, uv.getY(i) * vRep);
    g.translate((s0 + s1) / 2, (y0 + y1) / 2, t); g.applyMatrix4(F); D[key].list.push(clean(g));
  };

  // ---------------------------------------------------------------- generic helpers
  const fbox = (key, F, s0, s1, y0, y1, t0, t1, opts) => B.add(key, new THREE.BoxGeometry(Math.max(1e-3, s1 - s0), Math.max(1e-3, y1 - y0), Math.max(1e-3, t1 - t0)), mul(F, M((s0 + s1) / 2, (y0 + y1) / 2, (t0 + t1) / 2)), opts);
  function wallOpen(key, F, s0, s1, y0, y1, t0, t1, holes) {
    const ys = [...new Set([y0, y1, ...holes.flatMap((h) => [h[2], h[3]])])].filter((y) => y >= y0 && y <= y1).sort((a, b) => a - b);
    for (let i = 0; i < ys.length - 1; i++) {
      const ya = ys[i], yb = ys[i + 1], ym = (ya + yb) / 2;
      const cut = holes.filter((h) => h[2] < ym && h[3] > ym && h[1] > s0 && h[0] < s1).sort((a, b) => a[0] - b[0]);
      let s = s0;
      for (const h of cut) { if (h[0] > s + 1e-3) fbox(key, F, s, h[0], ya, yb, t0, t1); s = Math.max(s, h[1]); }
      if (s1 > s + 1e-3) fbox(key, F, s, s1, ya, yb, t0, t1);
    }
  }
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const upPoly = (pts, ud, vd, sc = 1) => {
    const n = new THREE.Vector3().subVectors(pts[1], pts[0]).cross(new THREE.Vector3().subVectors(pts[2], pts[0]));
    return planarPoly(n.y >= 0 ? pts : [...pts].reverse(), ud, vd, sc);
  };
  // tiled hip ring: outer rectangle at y0 rising `rise` over `inset` (or a flat cap when top=true)
  function hipRoof(key, r, y0, inset, rise, { top = null, cap = 0 } = {}) {
    const o = [[r.u0, r.v0], [r.u1, r.v0], [r.u1, r.v1], [r.u0, r.v1]], i = [[r.u0 + inset, r.v0 + inset], [r.u1 - inset, r.v0 + inset], [r.u1 - inset, r.v1 - inset], [r.u0 + inset, r.v1 - inset]];
    for (let k = 0; k < 4; k++) {
      const a = o[k], b = o[(k + 1) % 4], c = i[(k + 1) % 4], d = i[k];
      const q = [V3(a[0], y0, a[1]), V3(b[0], y0, b[1]), V3(c[0], y0 + rise, c[1]), V3(d[0], y0 + rise, d[1])];
      const ud = new THREE.Vector3().subVectors(q[1], q[0]).normalize();
      const mid0 = q[0].clone().add(q[1]).multiplyScalar(0.5), mid1 = q[2].clone().add(q[3]).multiplyScalar(0.5);
      const vd = mid1.sub(mid0).normalize();
      B.add(key, upPoly(q, ud, vd, 1), null, { uv: false });
    }
    if (top) B.add(top, upPoly(i.map(([u, v]) => V3(u, y0 + rise, v)), V3(1, 0, 0), V3(0, 0, 1)), null, { uv: false });
    return i;
  }
  // a slab lying on a roof slope (facade frame F, slope rising inward from the eave at y0 with tangent `tn`)
  const onSlope = (key, F, s, w, along, h, y0, t, tn, dy = 0) => {
    const a = Math.atan(tn), y = y0 + t * tn + dy;
    B.add(key, new THREE.BoxGeometry(w, h, along), mul(F, M(s, y, t, 0, 1, 1, 1, -a)));
  };

  // ---------------------------------------------------------------- windows
  const glassList = { glass: [], bglass: [] };
  function glassPane(key, F, s0, s1, y0, y1, t) {
    const g = new THREE.PlaneGeometry(s1 - s0, y1 - y0); g.rotateY(Math.PI);
    const cell = (R() * 8) | 0, cu = cell % 4, cv = (cell / 4) | 0, uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (cu + 0.06 + 0.88 * uv.getX(i)) / 4, (cv + 0.06 + 0.88 * uv.getY(i)) / 2);
    g.translate((s0 + s1) / 2, (y0 + y1) / 2, t); g.applyMatrix4(F); glassList[key].push(clean(g));
  }
  // wood double-hung sash window, `cols` x `rows` lites per sash (Physics South: 6-over-6)
  function hung(F, s0, s1, y0, y1, t, { cols = 2, rows = 3, key = 'sash', gk = 'glass' } = {}) {
    const fw = 0.075, mw = 0.03, mid = (y0 + y1) / 2;
    fbox(key, F, s0, s1, y0, y0 + fw, t - 0.05, t + 0.05); fbox(key, F, s0, s1, y1 - fw, y1, t - 0.05, t + 0.05);
    fbox(key, F, s0, s0 + fw, y0, y1, t - 0.05, t + 0.05); fbox(key, F, s1 - fw, s1, y0, y1, t - 0.05, t + 0.05);
    fbox(key, F, s0, s1, mid - 0.045, mid + 0.045, t - 0.07, t + 0.03);                       // meeting rail
    for (let c = 1; c < cols; c++) { const s = s0 + (s1 - s0) * c / cols; fbox(key, F, s - mw / 2, s + mw / 2, y0, y1, t - 0.035, t + 0.02); }
    for (const [a, b] of [[y0, mid], [mid, y1]]) for (let r = 1; r < rows; r++) { const y = a + (b - a) * r / rows; fbox(key, F, s0, s1, y - mw / 2, y + mw / 2, t - 0.035, t + 0.02); }
    glassPane(gk, F, s0, s1, y0, y1, t + 0.02);
  }
  // steel/aluminium window: frame, `cols` mullions, transoms at given heights
  // flat: stiles, mullions and transoms as outward quads (head and sill stay boxes) - cheap for the many Birge windows
  const fquad = (key, F, s0, s1, y0, y1, t) => B.add(key, new THREE.PlaneGeometry(s1 - s0, y1 - y0).rotateY(Math.PI), mul(F, M((s0 + s1) / 2, (y0 + y1) / 2, t)));
  function steelWin(F, s0, s1, y0, y1, t, { cols = 1, trans = [], key = 'bframe', gk = 'bglass', fw = 0.06, flat = false } = {}) {
    fbox(key, F, s0, s1, y0, y0 + fw, t - 0.04, t + 0.04); fbox(key, F, s0, s1, y1 - fw, y1, t - 0.04, t + 0.04);
    const bar = flat ? (s0_, s1_, y0_, y1_) => fquad(key, F, s0_, s1_, y0_, y1_, t - 0.03) : (s0_, s1_, y0_, y1_, d) => fbox(key, F, s0_, s1_, y0_, y1_, t - d, t + d);
    bar(s0, s0 + fw, y0, y1, 0.04); bar(s1 - fw, s1, y0, y1, 0.04);
    for (let c = 1; c < cols; c++) { const s = s0 + (s1 - s0) * c / cols; flat ? bar(s - 0.025, s + 0.025, y0, y1) : fbox(key, F, s - 0.025, s + 0.025, y0, y1, t - 0.035, t + 0.03); }
    for (const y of trans) flat ? bar(s0, s1, y - 0.03, y + 0.03) : fbox(key, F, s0, s1, y - 0.03, y + 0.03, t - 0.035, t + 0.03);
    glassPane(gk, F, s0, s1, y0, y1, t + 0.02);
  }

  // ---------------------------------------------------------------- cornice profile (architrave above it is built separately)
  const corniceGeo = (() => {
    const p = [[0, 0], [0.1, 0], [0.1, 0.1], [0.18, 0.14], [0.18, 0.38], [0.26, 0.38], [0.26, 0.42], [0.36, 0.47], [0.42, 0.55], [0.9, 0.58], [0.9, 0.78], [0.94, 0.8], [1.02, 0.86], [1.05, 0.95], [-1.4, 0.95], [-1.4, 0]];
    const s = new THREE.Shape(); s.moveTo(...p[0]); for (const q of p.slice(1)) s.lineTo(...q); s.closePath();
    return new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false });
  })();
  const rakeGeo = (() => {
    const p = [[0, 0], [0.5, 0], [0.5, 0.25], [0.56, 0.28], [0.62, 0.36], [0.64, 0.45], [-0.6, 0.45], [-0.6, 0]];
    const s = new THREE.Shape(); s.moveTo(...p[0]); for (const q of p.slice(1)) s.lineTo(...q); s.closePath();
    return new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false });
  })();
  const PROF = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0));
  const dentils = [];
  function cornice(F, s0, s1, y, tf, { geo = corniceGeo, slope = 0, dent = true } = {}) {
    const L = s1 - s0;
    const g = geo.clone().applyMatrix4(new THREE.Matrix4().makeScale(1, 1, L)).applyMatrix4(PROF);
    const Lm = new THREE.Matrix4().makeTranslation(s0, y, tf);
    if (slope) Lm.multiply(new THREE.Matrix4().makeRotationZ(slope));
    B.add('trim', g, mul(F, Lm), { uvScale: 1 });
    if (dent) {
      const n = Math.floor(L / 0.3);
      for (let k = 0; k < n; k++) dentils.push(mul(F, Lm.clone().multiply(M((k + 0.5) * L / n, 0.25, -0.24))));
      const eg = new THREE.PlaneGeometry(L, 0.12); eg.rotateY(Math.PI); eg.rotateX(-0.6);
      const uv = eg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * L / 1.1);
      eg.translate(L / 2, 0.47, -0.37); D.egg.list.push(clean(eg.applyMatrix4(mul(F, Lm))));
    }
  }

  // ---------------------------------------------------------------- Ionic column (fluted, stylized volutes), origin at base centre
  function ionicCol(H, Dm) {
    const r = Dm / 2, parts = [], baseH = 0.5, capH = 0.62, shH = H - baseH - capH;
    parts.push(new THREE.BoxGeometry(Dm * 1.3, 0.16, Dm * 1.3).translate(0, 0.08, 0));
    parts.push(lathe([[0, 0.16], [r * 1.26, 0.16], [r * 1.27, 0.23], [r * 1.18, 0.29], [r * 1.07, 0.32], [r * 1.07, 0.35], [r * 1.14, 0.39], [r * 1.1, 0.45], [r, 0.48], [r, baseH], [0, baseH]], 24));
    const Fl = 20, S = 5, N = Fl * S, rings = 8, rt = r * 0.88, fd = r * 0.07, pos = [], uv = [], idx = [];
    for (let j = 0; j <= rings; j++) {
      const t = j / rings, y = baseH + t * shH, rr = r - (r - rt) * Math.max(0, (t - 0.3) / 0.7), fade = Math.min(1, t / 0.04, (1 - t) / 0.04);
      for (let i = 0; i <= N; i++) {
        const phi = i / N * Math.PI * 2, f = (i % S) / S, fl = f < 0.15 ? 0 : Math.sin(Math.PI * (f - 0.15) / 0.85);
        const rad = rr - fd * fl * Math.max(0, fade);
        pos.push(Math.sin(phi) * rad, y, Math.cos(phi) * rad); uv.push(i / N, t);
      }
    }
    for (let j = 0; j < rings; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + N + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }     // outward-facing winding
    const sh = new THREE.BufferGeometry(); sh.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); sh.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); sh.setIndex(idx); sh.computeVertexNormals(); parts.push(sh);
    const y = baseH + shH;
    parts.push(lathe([[0, y], [rt * 1.02, y], [rt * 1.08, y + 0.05], [rt * 1.2, y + 0.18], [rt * 1.12, y + 0.3], [0, y + 0.3]], 20));     // echinus
    parts.push(new THREE.BoxGeometry(Dm * 1.5, 0.22, Dm * 0.85).translate(0, y + 0.37, 0));                                          // volute bolster
    for (const sx of [-1, 1]) {
      parts.push(new THREE.CylinderGeometry(0.19, 0.19, Dm * 0.9, 14).rotateX(Math.PI / 2).translate(sx * Dm * 0.66, y + 0.27, 0));
      parts.push(new THREE.TorusGeometry(0.12, 0.035, 5, 14).translate(sx * Dm * 0.66, y + 0.27, -Dm * 0.46));
    }
    parts.push(new THREE.BoxGeometry(Dm * 1.42, 0.12, Dm * 1.3).translate(0, y + 0.56, 0));                                          // abacus
    const { mergeGeometries } = THREE_.BufferGeometryUtils || {};
    return parts.map(clean);
  }

  // ================================================================ PHYSICS SOUTH (old LeConte)
  const colMats = [];
  const psF = faces(PS);
  const bayC = (k) => PAV + BAY * (k + 0.5);           // bay centre along the long fronts (s from the facade origin)
  function pilaster(F, s, t, { y0 = SB, y1 = OT, w = 1.3, proj = 0.18 } = {}) {
    fbox('stucco', F, s - w / 2, s + w / 2, y0 + 0.6, y1 - 0.85, t - proj, t + 0.02);
    fbox('trim', F, s - w / 2 - 0.08, s + w / 2 + 0.08, y0, y0 + 0.6, t - proj - 0.08, t + 0.02);         // base
    fbox('trim', F, s - w / 2 - 0.1, s + w / 2 + 0.1, y1 - 0.85, y1, t - proj - 0.1, t + 0.02);            // capital block
    plane('cap', F, s - w / 2 - 0.1, s + w / 2 + 0.1, y1 - 0.85, y1, t - proj - 0.105);
    plane('pan', F, s - w / 2 + 0.12, s + w / 2 - 0.12, y0 + 0.75, y1 - 1.0, t - proj - 0.005);
  }
  // window groups: [[s0, s1], ...]
  const pairAt = (c) => [[c - 1.55, c - 0.19], [c + 0.19, c + 1.55]];
  const tripleAt = (c) => [[c - 2.03, c - 0.79], [c - 0.62, c + 0.62], [c + 0.79, c + 2.03]];
  const ROWS = { b: [B0 + 1.1, F1 - 0.55], f1: [F1 + 0.9, F1 + 3.7], f2: [SB + 0.75, SB + 4.1], f3: [SB + 5.75, SB + 9.1] };
  const doorLights = [];                                 // night lights at the entrances [u, y, v]
  // [a, b] minus the given spans
  const splitSpans = (a, b, spans) => { const out = []; let s = a; for (const [x0, x1] of [...spans].sort((p, q) => p[0] - q[0])) { if (x0 > s) out.push([s, Math.min(x0, b)]); s = Math.max(s, x1); } if (b > s) out.push([s, b]); return out; };

  // straight flight of granite steps (optional brick runner) with iron pipe railings and pickets.
  // dir 't': descends outward (towards -t) from t0; dir 's': descends towards +s from s0, between t0 and t1.
  function flight(F, { dir = 't', s0, s1, t0, t1, yTop, n, r, tr = 0.33, runner = null, rails = [] }) {
    const base = yTop - n * r - 0.4;
    for (let i = 0; i < n; i++) {
      const top = yTop - (i + 1) * r;
      const span = dir === 't' ? [t0 - (i + 1) * tr, t0 - i * tr] : [s0 + i * tr, s0 + (i + 1) * tr];
      const across = dir === 't' ? [s0, s1] : [t0, t1];
      const parts = runner ? [[across[0], runner[0], 'curb'], [runner[0], runner[1], 'brick'], [runner[1], across[1], 'curb']] : [[across[0], across[1], 'curb']];
      for (const [a, b, key] of parts) {
        if (dir === 't') fbox(key, F, a, b, base, top, span[0], span[1]); else fbox(key, F, span[0], span[1], base, top, a, b);
      }
    }
    const run = n * tr, rise = n * r, len = Math.hypot(run, rise), ang = Math.atan2(rise, run);
    for (const x of rails) {
      const at = (d) => dir === 't' ? [x, t0 - d] : [s0 + d, x];                       // (s, t) at distance d down the run
      const mid = at(run / 2);
      const g = new THREE.BoxGeometry(0.05, 0.05, len + 0.3);
      if (dir === 't') B.add('iron', g, mul(F, M(mid[0], yTop - rise / 2 + 0.92, mid[1], 0, 1, 1, 1, -ang)));
      else B.add('iron', g.rotateY(Math.PI / 2), mul(F, M(mid[0], yTop - rise / 2 + 0.92, mid[1], 0, 1, 1, 1, 0, -ang)));
      for (let d = 0.05; d < run; d += 0.14) {
        const [s, tt] = at(d), y0 = yTop - Math.ceil(d / tr) * r, y1 = yTop - d / run * rise + 0.92;
        fbox('iron', F, s - 0.012, s + 0.012, y0, y1, tt - 0.012, tt + 0.012);
      }
    }
  }  function psFront(side) {
    const [F, L] = psF[side];
    const long = side === 'E' || side === 'W';
    const segs = long ? [[0, PAV, 0], [PAV, L - PAV, REC], [L - PAV, L, 0]] : [[0, L, 0]];
    const linkCover = (s) => side === 'W' && s > (PS.v1 - LK.v1) - 0.2;          // part of the west front hidden by the link
    const groups = [];                                   // {seg t, centre, wins, door}
    if (long) {
      groups.push({ t: 0, c: PAV / 2, wins: tripleAt(PAV / 2), pav: true }, { t: 0, c: L - PAV / 2, wins: tripleAt(L - PAV / 2), pav: true });
      for (let k = 0; k < NB; k++) groups.push({ t: REC, c: bayC(k), wins: pairAt(bayC(k)), door: side === 'E' && (k === 0 || k === NB - 1) });
    } else {
      const sp = (L - 1.3) / 5;
      for (let k = 0; k < 5; k++) groups.push({ t: 0, c: 0.65 + sp * (k + 0.5), wins: pairAt(0.65 + sp * (k + 0.5)), basementDoor: side === 'S' && k === 2 });
    }
    for (const [s0, s1, t] of segs) {
      const holesP = [], holesU = [], wallU = [], panels = []; const doorSpans = [];
      for (const gp of groups.filter((g) => g.t === t && g.c > s0 && g.c < s1)) {
        if (linkCover(gp.c)) continue;
        const gnd = gF(F, gp.c);
        if (gp.door) {
          // the entrance rises through the plinth into the order: oak doors from DOORY, lettered band, tall transom (c6/c7)
          holesP.push([gp.c - 1.25, gp.c + 1.25, DOORY, SB - 0.5, 'door']);
          holesU.push([gp.c - 1.25, gp.c + 1.25, SB - 0.5, DHEAD, 'door']);
          for (const w of gp.wins) holesU.push([w[0], w[1], ...ROWS.f3]);
          wallU.push([gp.c - 1.25, gp.c + 1.25, SB, DHEAD], ...gp.wins.map((w) => [w[0], w[1], ...ROWS.f3]));
          doorSpans.push([gp.c - 1.25, gp.c + 1.25]);
        } else {
          for (const w of gp.wins) {
            if (gnd < ROWS.b[0] - 0.4) holesP.push([w[0], w[1], ...ROWS.b]);
            if (gnd < ROWS.f1[0] - 0.2) holesP.push([w[0], w[1], ...ROWS.f1]);
            holesU.push([w[0], w[1], ...ROWS.f2], [w[0], w[1], ...ROWS.f3]);
          }
          // the window pair + anthemion spandrel read as one recessed panel between the pilasters
          wallU.push([gp.wins[0][0], gp.wins[gp.wins.length - 1][1], ROWS.f2[0], ROWS.f3[1]]); panels.push(gp);
          if (gp.basementDoor) holesP.push([gp.c - 1.1, gp.c + 1.1, Math.max(B0, gnd), Math.max(B0, gnd) + 2.9]);
        }
      }
      if (side === 'W' && t === REC) holesP.push([PS.v1 - BR2.v1 + 1.0, PS.v1 - BR2.v0 - 1.0, Math.max(B0, gF(F, 12)), Math.max(B0, gF(F, 12)) + 2.8]);  // door below the Birge bridge
      wallOpen('rust', F, s0, s1, FOUND, SB - 0.5, t, t + 0.6, holesP);
      wallOpen('stucco', F, s0, s1, SB, OT, t, t + 0.6, wallU);
      for (const gp of panels) for (let i = 0; i + 1 < gp.wins.length; i++) fbox('stucco', F, gp.wins[i][1], gp.wins[i + 1][0], ROWS.f2[0], ROWS.f3[1], t + 0.12, t + 0.6);
      for (const [a, b] of splitSpans(s0 - (t ? 0 : 0.2), s1 + (t ? 0 : 0.2), doorSpans)) fbox('trim', F, a, b, SB - 0.5, SB, t - 0.22, t + 0.6);   // stylobate / plinth string course
      fbox('trim', F, s0 - (t ? 0 : 0.06), s1 + (t ? 0 : 0.06), F1 - 0.35, F1 - 0.15, t - 0.08, t + 0.6);   // first-floor sill course
      // reveals + windows
      for (const h of [...holesP, ...holesU]) {
        const w = h[1] - h[0];
        if (h[4] === 'door') continue;                                     // doors are dressed below
        if (w > 2.1 && h[3] - h[2] < 3.2) {                                // basement / bridge door: flush metal doors
          fbox('mechdark', F, h[0], h[1], h[2], h[3], t + 0.35, t + 0.45);
          continue;
        }
        hung(F, h[0] + 0.03, h[1] - 0.03, h[2], h[3], t + 0.32, { cols: 2, rows: w < 1.0 ? 2 : 3 });
        fbox('trim', F, h[0] - 0.06, h[1] + 0.06, h[2] - 0.12, h[2], t - 0.06, t + 0.35);               // sill
      }
      // spandrel anthemion panels between the 2nd and 3rd floor windows
      for (const gp of panels) {
        const a = gp.wins[0][0], b = gp.wins[gp.wins.length - 1][1];
        fbox('stucco', F, a, b, SB + 4.1, SB + 5.75, t + 0.12, t + 0.6);
        plane('anth', F, a, b, SB + 4.35, SB + 5.45, t + 0.115, (b - a) / 1.25);
        for (const w of gp.wins) fbox('trim', F, w[0] - 0.05, w[1] + 0.05, SB + 5.55, SB + 5.75, t + 0.02, t + 0.15);
      }
    }
    // pilasters / columns
    if (long) {
      for (const c of [0.65, PAV - 0.65, L - PAV + 0.65, L - 0.65]) pilaster(F, c, 0);
      for (let k = 1; k < NB; k++) {
        const s = PAV + BAY * k;
        if (linkCover(s)) continue;
        if (side === 'E') colMats.push(mul(F, M(s, SB, REC - 0.42)));      // three-quarter engaged, standing forward of the bay walls (ref01)
        else pilaster(F, s, REC);
      }
      // the recess returns at the pavilion edges get a narrow anta
      for (const s of [PAV + 0.3, L - PAV - 0.3]) if (!linkCover(s)) pilaster(F, s, REC, { w: 0.6, proj: 0.12 });
    } else {
      const sp = (L - 1.3) / 5;
      for (let k = 0; k <= 5; k++) pilaster(F, 0.65 + sp * k, 0);
    }
    // entablature: two-fascia architrave + cornice with dentils and egg-and-dart, continuous at the pavilion plane
    fbox('trim', F, -0.12, L + 0.12, OT, OT + 0.33, -0.1, 0.6);
    fbox('trim', F, -0.18, L + 0.18, OT + 0.33, ARC, -0.18, 0.6);
    if (long) fbox('stucco', F, PAV, L - PAV, OT - 0.3, OT, -0.02, REC);       // soffit over the recessed centre
    cornice(F, -1.1, L + 1.1, ARC, -0.18);
    // entrances (east front, c6/c7/ref01): a tall frame rising from the door sill (DOORY, ~2.4 m above the north
    // sidewalk) to a bracketed hood under the 2nd-floor spandrels: fluted jambs, oak double doors, bronze "LE CONTE HALL"
    // band, six-light transom. Steps: granite with a brick runner and iron railings; the north door has one straight
    // flight (15 risers), the south door a straight flight down to a landing, then a flight running south along the front.
    if (side === 'E') for (const k of [0, NB - 1]) {
      const c = bayC(k), t = REC, DL = DOORY + 3.9;
      for (const sg of [-1, 1]) {
        fbox('trim', F, c + sg * 1.25 - (sg > 0 ? 0 : 0.5), c + sg * 1.25 + (sg > 0 ? 0.5 : 0), DOORY - 0.05, DHEAD + 0.3, t - 0.4, t + 0.1);   // jamb bands
        fbox('trim', F, c + sg * 1.5 - 0.2, c + sg * 1.5 + 0.2, DHEAD - 0.35, DHEAD + 0.55, t - 0.72, t - 0.4);                                // consoles
        plane('pan', F, c + sg * 1.5 - 0.18, c + sg * 1.5 + 0.18, DOORY + 0.2, DHEAD - 0.45, t - 0.405, 1, 1);
      }
      fbox('trim', F, c - 2.0, c + 2.0, DHEAD + 0.3, DHEAD + 0.85, t - 0.8, t + 0.1);           // hood / cornice
      fbox('trim', F, c - 1.85, c + 1.85, DHEAD + 0.85, DHEAD + 0.97, t - 0.68, t + 0.1);
      fbox('trim', F, c - 1.25, c + 1.25, DHEAD - 0.3, DHEAD + 0.3, t - 0.05, t + 0.3);          // head
      fbox('trim', F, c - 1.25, c + 1.25, DL, DL + 0.55, t + 0.05, t + 0.3);                    // lettered band
      plane('insc', F, c - 1.15, c + 1.15, DL + 0.07, DL + 0.48, t + 0.045);
      glassPane('glass', F, c - 1.15, c + 1.15, DL + 0.55, DHEAD - 0.3, t + 0.3);                 // transom: oak bars, 2 x 3 lites
      for (let i = 0; i <= 3; i++) fbox('oak', F, c - 1.18 + i * 0.77, c - 1.12 + i * 0.77, DL + 0.55, DHEAD - 0.3, t + 0.22, t + 0.32);
      for (const y of [DL + 0.55, (DL + DHEAD) / 2 + 0.13, DHEAD - 0.36]) fbox('oak', F, c - 1.18, c + 1.18, y, y + 0.06, t + 0.22, t + 0.32);
      B.add('oak', new THREE.BoxGeometry(2.36, 3.9, 0.1), mul(F, M(c, DOORY + 1.95, t + 0.42)), { uv: false });
      fbox('curb', F, c - 1.25, c + 1.25, DOORY - 0.3, DOORY, -0.6, t + 0.42);                  // top landing in the door recess
      const gnd = gF(F, c, -3.5);
      if (k === 0) {
        const n = Math.max(2, Math.round((DOORY - gnd) / 0.157));
        flight(F, { s0: c - 2.9, s1: c + 2.9, t0: -0.6, yTop: DOORY, n, r: (DOORY - gnd) / n, runner: [c - 1.7, c + 1.7], rails: [c - 2.8, c + 2.8] });
      } else {
        const n1 = 16, r1 = 0.157, LY = DOORY - n1 * r1, tl = -0.6 - n1 * 0.33;
        flight(F, { s0: c - 2.9, s1: c + 2.9, t0: -0.6, yTop: DOORY, n: n1, r: r1, runner: [c - 1.7, c + 1.7], rails: [c - 2.8, c + 2.8] });
        fbox('curb', F, c - 2.9, c + 2.9, LY - 1.5, LY, tl - 2.2, tl);                         // landing
        const g2 = gF(F, c + 2.9 + 5, tl - 1.1), n2 = Math.max(2, Math.round((LY - g2) / 0.157));
        flight(F, { dir: 's', s0: c + 2.9, t0: tl - 2.2, t1: tl, yTop: LY, n: n2, r: (LY - g2) / n2, runner: [tl - 1.8, tl - 0.4], rails: [tl - 2.1, tl - 0.1] });
        fbox('iron', F, c - 2.9, c + 2.9, LY + 0.95, LY + 1.0, tl - 2.17, tl - 2.13);           // landing guard
        for (let i = 0; i <= 8; i++) fbox('iron', F, c - 2.9 + i * 0.725 - 0.015, c - 2.9 + i * 0.725 + 0.015, LY, LY + 0.97, tl - 2.17, tl - 2.13);
      }
      const [du, dv] = fpt(F, c, -0.9); doorLights.push([du, DHEAD - 0.4, dv]);
    }
    if (side === 'S') { const [du, dv] = fpt(F, L / 2, -1.2); doorLights.push([du, gF(F, L / 2) + 3.2, dv]); }
  }
  for (const s of ['E', 'W', 'N', 'S']) psFront(s);

  // pediments on the four pavilions (east and west fronts)
  for (const side of ['E', 'W']) {
    const [F, L] = psF[side];
    for (const c of [PAV / 2, L - PAV / 2]) {
      const hw = PAV / 2 + 0.05, apex = 2.25, rakeA = Math.atan2(apex, hw);
      // tympanum
      const sh = new THREE.Shape(); sh.moveTo(-hw, 0); sh.lineTo(hw, 0); sh.lineTo(0, apex); sh.closePath();
      const tg = new THREE.ExtrudeGeometry(sh, { depth: 0.6, bevelEnabled: false }); tg.translate(c, EAVE, 0);
      B.add('stucco', tg, F);
      // raking cornices
      const rl = Math.hypot(hw + 1.0, apex + 0.55);
      cornice(F, c - hw - 1.0, c - hw - 1.0 + rl, EAVE - 0.05, -0.1, { geo: rakeGeo, slope: rakeA, dent: false });
      const Fm = mul(F, new THREE.Matrix4().makeTranslation(2 * c, 0, 0).multiply(new THREE.Matrix4().makeScale(-1, 1, 1)));
      { const g = rakeGeo.clone().applyMatrix4(new THREE.Matrix4().makeScale(1, 1, rl)).applyMatrix4(PROF);
        const Lm = new THREE.Matrix4().makeTranslation(c - hw - 1.0, EAVE - 0.05, -0.1).multiply(new THREE.Matrix4().makeRotationZ(rakeA));
        const gg = g.applyMatrix4(mul(Fm, Lm)); const p = gg.attributes.position;   // mirrored: flip winding
        const idx = gg.index; if (idx) { for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i + 1); idx.setX(i + 1, idx.getX(i + 2)); idx.setX(i + 2, a); } }
        B.add('trim', gg, null, { uvScale: 1 }); void p; }
      // tile gable roof behind the pediment, running into the main slope
      for (const sg of [-1, 1]) {
        const a = mul(F, M(0, 0, 0));
        const pts = [[c + sg * (hw + 0.9), EAVE + 0.2, -0.9], [c, EAVE + apex + 0.6, -0.9], [c, EAVE + apex + 0.6, 6.0], [c + sg * (hw + 0.9), EAVE + 0.2, 6.0]].map(([s, y, t]) => V3(s, y, t).applyMatrix4(a));
        const ud = new THREE.Vector3().subVectors(pts[2], pts[1]).normalize(), vd = new THREE.Vector3().subVectors(pts[1], pts[0]).normalize();
        B.add('tile', upPoly(pts, ud, vd, 1), null, { uv: false });
      }
    }
  }

  // roof: 30 deg tiled hip ring, upper wall, deck, copper & glass skylight with a gabled clerestory
  const ROOFR = { u0: PS.u0 - 0.15, u1: PS.u1 + 0.15, v0: PS.v0 - 0.15, v1: PS.v1 + 0.15 };
  const inner = hipRoof('tile', ROOFR, EAVE, RIN, RISE);
  const IR = { u0: inner[0][0], v0: inner[0][1], u1: inner[2][0], v1: inner[2][1] };
  B.box('stucco', IR.u0, EAVE + RISE - 0.6, IR.v0, IR.u1, DECK, IR.v1);
  B.box('copper', IR.u0 - 0.12, DECK - 0.05, IR.v0 - 0.12, IR.u1 + 0.12, DECK + 0.12, IR.v1 + 0.12);
  B.box('deck', IR.u0 + 0.1, DECK + 0.12, IR.v0 + 0.1, IR.u1 - 0.1, DECK + 0.2, IR.v1 - 0.1);
  {
    const cu = (PS.u0 + PS.u1) / 2, cv = (PS.v0 + PS.v1) / 2 + 1.5, W = 10.5, Lg = 27, y0 = DECK + 0.65, tw = 3.6, tl = 17, rise = (W - tw) / 2 * 0.62;
    B.box('copper', cu - W / 2 - 0.2, DECK + 0.2, cv - Lg / 2 - 0.2, cu + W / 2 + 0.2, y0, cv + Lg / 2 + 0.2);
    const o = [[cu - W / 2, cv - Lg / 2], [cu + W / 2, cv - Lg / 2], [cu + W / 2, cv + Lg / 2], [cu - W / 2, cv + Lg / 2]];
    const i4 = [[cu - tw / 2, cv - tl / 2], [cu + tw / 2, cv - tl / 2], [cu + tw / 2, cv + tl / 2], [cu - tw / 2, cv + tl / 2]];
    const yt = y0 + rise;
    const bar = (p, q, s = 0.08) => { const m2 = p.clone().add(q).multiplyScalar(0.5), g = new THREE.BoxGeometry(s, s, p.distanceTo(q)); g.lookAt(new THREE.Vector3().subVectors(q, p)); B.add('copper', g.translate(m2.x, m2.y + 0.03, m2.z), null); };
    for (let k = 0; k < 4; k++) {
      const a = o[k], b = o[(k + 1) % 4], c = i4[(k + 1) % 4], d = i4[k];
      const q = [V3(a[0], y0, a[1]), V3(b[0], y0, b[1]), V3(c[0], yt, c[1]), V3(d[0], yt, d[1])];
      B.add('skyglass', upPoly(q, V3(1, 0, 0), V3(0, 0, 1), 1), null, { uv: false });
      bar(q[0], q[3], 0.12);
      const n = Math.round(q[0].distanceTo(q[1]) / 1.2);                       // glazing ribs
      for (let j = 1; j < n; j++) { const t = j / n; bar(q[0].clone().lerp(q[1], t), q[3].clone().lerp(q[2], t)); }
    }
    // clerestory: low glazed walls + copper gable
    const ch = 0.95, gy = yt + ch;
    for (const [a, b] of [[i4[0], i4[1]], [i4[1], i4[2]], [i4[2], i4[3]], [i4[3], i4[0]]]) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      B.add('skyglass', new THREE.BoxGeometry(Math.abs(b[0] - a[0]) || 0.06, ch, Math.abs(b[1] - a[1]) || 0.06), M((a[0] + b[0]) / 2, yt + ch / 2, (a[1] + b[1]) / 2), { uv: false });
      for (let j = 0; j <= Math.round(len / 1.0); j++) { const t = j / Math.round(len / 1.0); B.box('copper', a[0] + (b[0] - a[0]) * t - 0.05, yt, a[1] + (b[1] - a[1]) * t - 0.05, a[0] + (b[0] - a[0]) * t + 0.05, gy, a[1] + (b[1] - a[1]) * t + 0.05); }
    }
    for (const sg of [-1, 1]) {
      const pts = [V3(cu + sg * (tw / 2 + 0.25), gy, cv - tl / 2 - 0.25), V3(cu, gy + 1.0, cv - tl / 2 - 0.25), V3(cu, gy + 1.0, cv + tl / 2 + 0.25), V3(cu + sg * (tw / 2 + 0.25), gy, cv + tl / 2 + 0.25)];
      B.add('copper', upPoly(pts, V3(0, 0, 1), V3(1, 0, 0), 0.5), null, { uv: false });
    }
    for (const vv of [cv - tl / 2, cv + tl / 2]) {
      const sh = new THREE.Shape(); sh.moveTo(-tw / 2, 0); sh.lineTo(tw / 2, 0); sh.lineTo(0, 1.0); sh.closePath();
      B.add('copper', new THREE.ExtrudeGeometry(sh, { depth: 0.06, bevelEnabled: false }), M(cu, gy, vv - 0.03));
    }
    // rooftop mechanical (ref04/ref14): penthouse, air handlers, ducts
    B.box('mech', cu - 3.5, DECK + 0.2, IR.v0 + 2.0, cu + 1.0, DECK + 2.6, IR.v0 + 5.5);
    B.box('mech', IR.u0 + 1.5, DECK + 0.2, IR.v1 - 7, IR.u0 + 4.0, DECK + 1.9, IR.v1 - 3);
    B.box('mechdark', IR.u1 - 4.5, DECK + 0.2, IR.v1 - 6.5, IR.u1 - 1.5, DECK + 1.5, IR.v1 - 2.5);
    B.box('mech', IR.u1 - 3.5, DECK + 0.2, IR.v0 + 3, IR.u1 - 1.2, DECK + 1.4, IR.v0 + 6.5);
    B.add('mech', new THREE.CylinderGeometry(0.35, 0.35, 9, 10).rotateX(Math.PI / 2), M(IR.u0 + 2.8, DECK + 1.2, IR.v0 + 9.5));
    B.add('mech', new THREE.CylinderGeometry(0.3, 0.3, 6, 10).rotateZ(Math.PI / 2), M(cu + 4, DECK + 0.8, IR.v0 + 7.5));
    for (const [u, v] of [[IR.u0 + 1.2, IR.v0 + 14], [IR.u1 - 1.4, IR.v0 + 16], [IR.u0 + 1.2, IR.v1 - 12], [cu + 6.2, cv + 2]]) B.add('mech', new THREE.CylinderGeometry(0.18, 0.18, 1.6, 8), M(u, DECK + 1.0, v));
  }
  // roof openings: recessed decks ("voids" with French doors) on the east/north/south slopes, flat copper skylights on the west
  {
    const tn = RISE / RIN;
    for (const side of ['E', 'W', 'N', 'S']) {
      const [F, L] = psF[side];
      const Fr = mul(F, M(side === 'E' || side === 'N' ? 0 : 0, 0, -0.15));
      const list = side === 'E' || side === 'W' ? Array.from({ length: NB }, (_, k) => bayC(k)) : [6.0, L / 2, L - 6.0];
      for (const s of list) {
        if (side === 'W') {
          if (s > PS.v1 - LK.v1 - 1) continue;
          onSlope('copper', Fr, s, 1.75, 1.6, 0.16, EAVE, 2.0, tn, 0.05);
          onSlope('skyglass', Fr, s, 1.45, 1.3, 0.2, EAVE, 2.0, tn, 0.07);
        } else {
          onSlope('dark', Fr, s, 1.5, 1.4, 0.9, EAVE, 1.9, tn, -0.25);
          fbox('tile', Fr, s - 0.85, s - 0.75, EAVE + 1.0, EAVE + 1.75, 1.2, 2.6);
          fbox('tile', Fr, s + 0.75, s + 0.85, EAVE + 1.0, EAVE + 1.75, 1.2, 2.6);
          fbox('sash', Fr, s - 0.6, s + 0.6, EAVE + 1.05, EAVE + 1.95, 2.55, 2.6);
          glassPane('glass', Fr, s - 0.55, s + 0.55, EAVE + 1.1, EAVE + 1.9, 2.54);
        }
      }
    }
  }

  // ================================================================ PHYSICS NORTH (1950) + link + extension
  const pnF = faces(PN);
  const NBAY = 3.8;
  function nlFront(side, F, L, { entrance = false, cover = () => false, bays = null } = {}) {
    const nb = bays || Math.max(1, Math.round(L / NBAY)), bw = L / nb;
    const ent = entrance ? [Math.floor(nb / 2) - 1, Math.floor(nb / 2) + 1] : null;   // three central bays = entrance pavilion
    const holesG = [], holesU = [];
    for (let k = 0; k < nb; k++) {
      const c = bw * (k + 0.5);
      if (cover(c)) continue;
      const isEnt = ent && k >= ent[0] && k <= ent[1];
      const gnd = gF(F, c);
      if (isEnt) holesG.push([c - 1.05, c + 1.05, NG, NG + 5.6]);
      else if (gnd < NFL[0] + 1.6) holesG.push([c - 0.75, c + 0.75, NFL[0] + 1.1, NFL[0] + 3.0]);
      for (let f = 1; f < 4; f++) if (!(isEnt && f === 1)) holesU.push([c - 0.95, c + 0.95, NFL[f] + 0.9, NFL[f] + 3.55]);
    }
    const tEnt = entrance ? -0.35 : 0;
    // base and upper wall (entrance pavilion projects 0.35 m)
    const sEnt0 = ent ? bw * ent[0] : null, sEnt1 = ent ? bw * (ent[1] + 1) : null;
    const segs = ent ? [[0, sEnt0, 0], [sEnt0, sEnt1, tEnt], [sEnt1, L, 0]] : [[0, L, 0]];
    for (const [s0, s1, t] of segs) {
      wallOpen('ashlar', F, s0, s1, FOUND, NFL[1] - 0.2, t, t + 0.5, holesG.filter((h) => h[0] >= s0 - 1e-3 && h[1] <= s1 + 1e-3));
      wallOpen(t ? 'ashlar' : 'nltrim', F, s0, s1, NFL[1] + 0.2, NTOP, t + (t ? 0 : 0.15), t + 0.65, holesU.filter((h) => h[0] >= s0 - 1e-3 && h[1] <= s1 + 1e-3));
      fbox('nltrim', F, s0 - (t ? 0 : 0.12), s1 + (t ? 0 : 0.12), NFL[1] - 0.25, NFL[1] + 0.25, t - 0.14, t + 0.6);     // string course
      fbox('nltrim', F, s0 - 0.3, s1 + 0.3, NTOP, NEAVE, t - 0.38, t + 0.6);                                         // cornice band
      fbox('nltrim', F, s0 - 0.2, s1 + 0.2, NTOP - 0.25, NTOP, t - 0.2, t + 0.6);
      if (side !== 'W' || true) fbox('curb', F, s0, s1, FOUND, Math.min(NFL[0] + 0.25, gF(F, (s0 + s1) / 2) + 0.35), t - 0.1, t + 0.5);   // water table
    }
    // vertical pilaster strips between the window columns (upper floors) and recessed spandrels
    for (let k = 0; k <= nb; k++) {
      const s = bw * k, isEntEdge = ent && k > ent[0] && k <= ent[1];
      if (cover(s - 0.5) && cover(s + 0.5)) continue;
      if (!isEntEdge) fbox('nltrim', F, s - 0.38 + (k === 0 ? 0.38 : 0), s + 0.38 - (k === nb ? 0.38 : 0), NFL[1] + 0.25, NTOP - 0.25, -0.02, 0.6);
    }
    for (const h of holesU) {
      for (const f of [1, 2]) if (Math.abs(h[3] - (NFL[f] + 3.55)) < 1e-3) fbox('nltrim', F, h[0], h[1], h[3], NFL[f + 1] + 0.9, 0.3, 0.65);      // spandrel set back
      const t = h[0] > (sEnt0 ?? 1e9) - 1e-3 && h[1] < (sEnt1 ?? -1) + 1e-3 ? tEnt : 0;
      steelWin(F, h[0] + 0.02, h[1] - 0.02, h[2], h[3], (t ? t + 0.35 : 0.45), { cols: 2, trans: [h[2] + 0.9, h[2] + 1.8], key: 'nlsash', gk: 'glass' });
      fbox('nltrim', F, h[0] - 0.05, h[1] + 0.05, h[2] - 0.1, h[2], (t || 0.1) - 0.05, (t || 0.1) + 0.45);
    }
    for (const h of holesG) {
      if (h[3] - h[2] > 4) continue;
      steelWin(F, h[0] + 0.02, h[1] - 0.02, h[2], h[3], 0.35, { cols: 2, trans: [h[2] + 1.0], key: 'nlsash', gk: 'glass' });
    }
    // west entrance: 3 tall openings with concrete grilles, glass and aluminium doors, brick steps (ref13)
    if (entrance) {
      const t = tEnt;
      for (const h of holesG.filter((x) => x[3] - x[2] > 4)) {
        const c = (h[0] + h[1]) / 2, gy0 = NG + 3.9;
        const gg = new THREE.PlaneGeometry(2.0, 1.65); gg.rotateY(Math.PI);
        const uv = gg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 4, uv.getY(i) * 3.3);
        gg.translate(c, gy0 + 0.85, t + 0.18); D.grille.list.push(clean(gg.applyMatrix4(F)));
        fbox('dark', F, h[0], h[1], gy0, NG + 5.6, t + 0.45, t + 0.5);
        steelWin(F, h[0] + 0.05, h[1] - 0.05, NG, gy0, t + 0.3, { cols: 2, trans: [NG + 2.45], key: 'alu', gk: 'glass', fw: 0.07 });
        fbox('alu', F, h[0], h[1], gy0 - 0.06, gy0 + 0.06, t + 0.1, t + 0.3);
        if (Math.abs(c - L / 2) < 1) plane('nlsign', F, c - 0.75, c + 0.75, NG + 2.85, NG + 3.25, t + 0.26);
      }
      // brick steps across the pavilion
      const gnd = gF(F, L / 2, -2), n = Math.max(1, Math.round((NG - gnd) / 0.15)), r = (NG - gnd) / n;
      for (let i = 0; i < n + 1; i++) fbox('brick', F, sEnt0 - 0.6, sEnt1 + 0.6, FOUND + 1.5, NG - i * r, t - 0.4 - i * 0.36 - 0.4, t - 0.4 - i * 0.36);
      const [du, dv] = fpt(F, L / 2, -1.5); doorLights.push([du, NG + 5.0, dv]);
    }
  }
  nlFront('W', ...pnF.W, { entrance: true });
  nlFront('N', ...pnF.N, { bays: 6 });
  nlFront('S', ...pnF.S, { bays: 6, cover: (s) => s < PN.u1 - BR1.u0 + 0.3 && s > PN.u1 - BR1.u1 - 0.3 });
  nlFront('E', ...pnF.E, { cover: (s) => s > LK.v0 - 0.4 });
  // extension and link: same treatment, 3 storeys over the sloping yard, flat parapet roof
  { const f = faces(PX); nlFront('S', ...f.S, { bays: 1 }); nlFront('E', ...f.E, { bays: 1 }); }
  { const f = faces(LK); nlFront('N', ...f.N, { bays: 4 }); nlFront('S', ...f.S, { bays: 4, cover: (s) => s > LK.u1 - PX.u1 - 0.2 }); }
  B.box('deck', LK.u0, NEAVE - 0.6, LK.v0 + 0.3, LK.u1, NEAVE - 0.55, LK.v1 - 0.3);
  B.box('deck', PX.u0, NEAVE - 0.6, PX.v0, PX.u1, NEAVE - 0.55, PX.v1 - 0.3);
  // the link's south side carries a tiled slope (ref14), the rest of its roof is a flat deck
  { const yb = NEAVE, yt = NEAVE + 2.4, v0 = LK.v1 + 0.35, v1 = LK.v1 - 4.2;
    B.add('tile', upPoly([V3(LK.u1, yb, v0), V3(LK.u0, yb, v0), V3(LK.u0, yt, v1), V3(LK.u1, yt, v1)], V3(-1, 0, 0), V3(0, 0, -1), 1), null, { uv: false });
    B.box('bconc', LK.u0, NEAVE - 0.55, v1 - 0.2, LK.u1, yt + 0.1, v1); }
  // Physics North roof: tiled hip with a flat top (mechanical) and eyebrow vents (ref14, ref15)
  const eyebrows = [];
  {
    const r = { u0: PN.u0 - 0.4, u1: PN.u1 + 0.4, v0: PN.v0 - 0.4, v1: PN.v1 + 0.4 }, inset = 8.5, rise = 4.4;
    const ir = hipRoof('tile', r, NEAVE, inset, rise, { top: 'deck' });
    const yt = NEAVE + rise;
    B.box('mech', ir[0][0] + 2, yt, ir[0][1] + 8, ir[0][0] + 6, yt + 1.6, ir[0][1] + 12);
    B.box('mech', ir[2][0] - 5, yt, ir[2][1] - 10, ir[2][0] - 1.5, yt + 1.2, ir[2][1] - 6);
    B.add('mech', new THREE.CylinderGeometry(0.25, 0.25, 2.2, 8), M(ir[0][0] + 7, yt + 1.1, ir[0][1] + 20));
    const tn = rise / inset;
    for (const [side, list] of [['W', [8, 20, 37, 49]], ['E', [6, 14]], ['N', [8, 18]], ['S', [8]]]) {
      const [F] = faces(r)[side];
      for (const s of list) eyebrows.push(mul(F, M(s, NEAVE + 3.4 * tn + 0.05, 3.4, 0, 1, 1, 1, -Math.atan(tn))));
    }
  }

  // ================================================================ BIRGE HALL (1964)
  // Six storeys above the (flat) grade on every side: a tall ground floor (G) under a string course, floors 1-4, and the
  // 5th floor as an attic tucked under a deep bracketed eave with a coffered soffit (curved iron balconettes at its
  // windows). B1/B2 are fully below grade. West front: continuous balcony at floor 1 (ring railing) over a ground floor of
  // tall narrow windows; main doors in its north bay. North: the accessible entrance under breezeway BR1 (photos, ODAC).
  const bgF = faces(BG);
  const bracketMats = [], balcMats = [];
  function birgeFront(side, F, L, { cover = () => false, northDoor = null, west = false } = {}) {
    const nb = Math.round(L / 3.1), bw = L / nb, holesG = [], holesU = [], doors = [];
    const ext = side === 'N' || side === 'S' ? BOV : 0;               // N/S soffits and fascias run over the corners
    for (let k = 0; k < nb; k++) {
      const c = bw * (k + 0.5);
      const underBalc = west && k > 0;
      if (northDoor && c > northDoor[0] - 1.2 && c < northDoor[1] + 1.2) { /* door bay(s): see below */ }
      else if (west && k === nb - 1) doors.push([c - 1.3, c + 1.3, BG0, BG0 + 3.2, 'main']);
      else if (underBalc) holesG.push([c - 0.5, c + 0.5, BG0 + 0.35, BG0 + 3.75, 'tall']);
      else holesG.push([c - 1.1, c + 1.1, BG0 + 0.8, BG0 + 3.4]);
      for (let f = 1; f < 5; f++) {
        if (cover(c, f)) continue;
        if (underBalc && f === 1) holesU.push([c - 0.85, c + 0.85, BFL[1] + 0.05, BFL[1] + 2.8, 'french']);
        else holesU.push([c - 0.85, c + 0.85, BFL[f] + 0.8, BFL[f] + 2.8]);
      }
      holesU.push([c - 0.62, c + 0.62, BFL[5] + 0.75, BFL[5] + 2.7, 'attic']);
      balcMats.push(mul(F, M(c, BFL[5] + 0.75, -0.02)));
    }
    if (northDoor) doors.push([northDoor[0], northDoor[1], BG0, BG0 + 3.3, 'north']);
    wallOpen('bconc', F, 0, L, FOUND, BFL[1] - 0.25, 0, 0.45, [...holesG, ...doors]);
    wallOpen('bconc', F, 0, L, BFL[1] + 0.2, BSOF, 0, 0.45, holesU);
    fbox('bconc', F, -0.2, L + 0.2, BFL[1] - 0.25, BFL[1] + 0.2, -0.2, 0.45);                // string course over the ground floor
    fbox('curb', F, 0, L, FOUND, Math.min(BG0 + 0.25, gF(F, L / 2) + 0.3), -0.06, 0.4);       // base
    // shallow piers between the window columns (floors 1-4), brackets carrying the eave in the attic storey
    for (let k = 0; k <= nb; k++) {
      const s = k * bw, w0 = k === 0 ? 0 : s - 0.28, w1 = k === nb ? L : s + 0.28;
      fbox('bconc', F, w0, w1, BFL[1] + 0.2, BFL[5] + 0.35, -0.09, 0.05);
      bracketMats.push(mul(F, M(Math.min(L - 0.2, Math.max(0.2, s)), BFL[5] + 0.35, 0)));
    }
    // soffit, coffers between the brackets, fascia + copper gutter
    fbox('bconc', F, -ext, L + ext, BSOF, BSOF + 0.14, -BOV, 0.05);
    for (let k = 0; k < nb; k++) {
      const s0 = k * bw + 0.24, s1 = (k + 1) * bw - 0.24;
      const g = new THREE.PlaneGeometry(s1 - s0, BOV - 0.25); g.rotateX(Math.PI / 2);
      g.translate((s0 + s1) / 2, BSOF - 0.004, -(BOV - 0.25) / 2 - 0.05); D.coffer.list.push(clean(g.applyMatrix4(F)));
    }
    const fe = ext ? BOV : BOV - 0.36;
    fbox('bconc', F, -fe, L + fe, BSOF - 0.12, BEAVE, -BOV, -BOV + 0.36);
    fbox('copper', F, -fe, L + fe, BEAVE - 0.08, BEAVE + 0.14, -BOV - 0.1, -BOV + 0.12);
    // windows (dark bronze frames: two lites over a hopper band; ground floor wider, west ground floor tall and narrow)
    for (const h of holesU) {
      fbox('bconc', F, h[0] - 0.05, h[1] + 0.05, h[2] - 0.1, h[2], -0.05, 0.25);
      if (h[4] === 'french') steelWin(F, h[0] + 0.02, h[1] - 0.02, h[2], h[3], 0.3, { cols: 2, trans: [h[2] + 2.2], flat: true });
      else steelWin(F, h[0] + 0.02, h[1] - 0.02, h[2], h[3], 0.3, { cols: 2, trans: [h[2] + 0.5], flat: true });
    }
    for (const h of holesG) {
      fbox('bconc', F, h[0] - 0.05, h[1] + 0.05, h[2] - 0.1, h[2], -0.05, 0.25);
      if (h[4] === 'tall') steelWin(F, h[0] + 0.02, h[1] - 0.02, h[2], h[3], 0.3, { cols: 1, trans: [h[2] + 2.5], flat: true });
      else steelWin(F, h[0] + 0.02, h[1] - 0.02, h[2], h[3], 0.3, { cols: 2, trans: [h[2] + 0.55], flat: true });
    }
    for (const d of doors) {
      // glass doors with sidelights and a transom, black frames (north door photo); the west main doors in aluminium
      steelWin(F, d[0] + 0.03, d[1] - 0.03, d[2], d[3], 0.3, { cols: 4, trans: [d[2] + 2.45], key: d[4] === 'main' ? 'alu' : 'bframe', fw: 0.08 });
      fbox('curb', F, d[0], d[1], d[2] - 0.2, d[2] + 0.02, -0.6, 0.35);                         // flush threshold slab
      const [du, dv] = fpt(F, (d[0] + d[1]) / 2, -1.2); doorLights.push([du, d[3] + 0.3, dv]);
    }
    if (northDoor) plane('birge', F, northDoor[0] - 1.45, northDoor[0] - 0.25, BG0 + 2.55, BG0 + 2.8, -0.004);
    if (west) {
      // balcony at floor 1 from the second bay to the north end: slab, thick edge, ring railing (photo from the Campanile)
      const sb0 = bw;
      fbox('bconc', F, sb0, L, BFL[1] - 0.3, BFL[1] + 0.02, -1.9, 0.05);
      fbox('bconc', F, sb0, L, BFL[1] - 0.42, BFL[1] + 0.1, -2.0, -1.78);
      plane('ring', F, sb0 + 0.05, L - 0.05, BFL[1] + 0.1, BFL[1] + 1.05, -1.86, (L - sb0) / 2, 1);
      fbox('iron', F, sb0, L, BFL[1] + 1.03, BFL[1] + 1.09, -1.9, -1.82);
      fbox('iron', F, sb0, sb0 + 0.06, BFL[1] + 0.1, BFL[1] + 1.09, -1.9, -0.02);
      fbox('iron', F, sb0, sb0 + 0.06, BFL[1] + 1.03, BFL[1] + 1.09, -1.9, 0);
    }
  }
  const BR1s = [BR1.u0 - BG.u0, BR1.u1 - BG.u0];                                               // breezeway span on the north front (s)
  birgeFront('W', ...bgF.W, { west: true });
  birgeFront('S', ...bgF.S);
  birgeFront('N', ...bgF.N, { cover: (s, f) => f >= 1 && f <= 3 && s > BR1s[0] - 0.6 && s < BR1s[1] + 0.6, northDoor: [(BR1s[0] + BR1s[1]) / 2 - 1.4, (BR1s[0] + BR1s[1]) / 2 + 1.4] });
  birgeFront('E', ...bgF.E, { cover: (s, f) => f >= 1 && f <= 3 && s > BR2.v0 - BG.v0 - 0.6 && s < BR2.v1 - BG.v0 + 0.6 });
  // roof: tiled hip ring from the fascia, round a sunken mechanical well (ref15, aerial f5/f7); copper flashing line
  // along the slopes above the wall line (Campanile view)
  {
    const r = { u0: BG.u0 - BOV, u1: BG.u1 + BOV, v0: BG.v0 - BOV, v1: BG.v1 + BOV }, inset = 10.0, rise = 5.0, y0 = BEAVE + 0.06;
    const ir = hipRoof('tile', r, y0, inset, rise);
    { const ring = (d) => [[r.u0 + d, r.v0 + d], [r.u1 - d, r.v0 + d], [r.u1 - d, r.v1 - d], [r.u0 + d, r.v1 - d]], a = ring(1.75), b = ring(1.9), ya = y0 + rise * 1.75 / inset + 0.05, yb = y0 + rise * 1.9 / inset + 0.05;
      for (let k = 0; k < 4; k++) { const q = [V3(a[k][0], ya, a[k][1]), V3(a[(k + 1) % 4][0], ya, a[(k + 1) % 4][1]), V3(b[(k + 1) % 4][0], yb, b[(k + 1) % 4][1]), V3(b[k][0], yb, b[k][1])]; B.add('copper', upPoly(q, V3(1, 0, 0), V3(0, 0, 1), 1), null, { uv: false }); } }
    const W = { u0: ir[0][0], v0: ir[0][1], u1: ir[2][0], v1: ir[2][1] }, yt = y0 + rise, yd = BEAVE + 0.4;
    for (const [a, b, c, d] of [[W.u0, W.v0, W.u1, W.v0 + 0.3], [W.u0, W.v1 - 0.3, W.u1, W.v1], [W.u0, W.v0, W.u0 + 0.3, W.v1], [W.u1 - 0.3, W.v0, W.u1, W.v1]]) B.box('bconc', a, yd, b, c, yt + 0.15, d);
    for (const [a, b, c, d] of [[W.u0, W.v0, W.u1, W.v0 + 0.05], [W.u0, W.v1 - 0.05, W.u1, W.v1], [W.u0, W.v0, W.u0 + 0.05, W.v1], [W.u1 - 0.05, W.v0, W.u1, W.v1]]) B.box('iron', a, yt + 1.0, b, c, yt + 1.06, d);   // guard rail round the well
    B.box('deck', W.u0, yd - 0.05, W.v0, W.u1, yd, W.v1);
    // cooling tower with 8 fans, air handlers along the west edge, ducts (f5/f7)
    const cu = (W.u0 + W.u1) / 2, cv = (W.v0 + W.v1) / 2;
    B.box('mech', cu - 1.5, yd, cv - 4.5, cu + 2.5, yd + 2.4, cv + 1.5);
    B.box('mechdark', cu - 1.3, yd + 2.4, cv - 4.3, cu + 2.3, yd + 2.5, cv + 1.3);
    B.box('mech', W.u0 + 1, yd, W.v0 + 1, W.u0 + 6, yd + 3.0, W.v0 + 4);
    B.box('mech', W.u0 + 0.8, yd, W.v0 + 4.5, W.u0 + 3.5, yd + 3.2, W.v1 - 3);
    B.box('mech', W.u1 - 6, yd, W.v1 - 5, W.u1 - 1, yd + 2.0, W.v1 - 1);
    B.add('mech', new THREE.CylinderGeometry(0.4, 0.4, 7, 10).rotateZ(Math.PI / 2), M(cu - 6, yd + 1.2, cv + 3.5));
    for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) B.add('mechdark', new THREE.CylinderGeometry(0.6, 0.6, 0.15, 12), M(cu - 0.5 + i * 2, yd + 2.55, cv - 3.6 + j * 1.45));
    // glazed skylight box on the north slope (f3, f5, f7)
    { const tn = rise / inset, [F, L] = faces(r).N;
      onSlope('bconc', F, L * 0.6, 2.3, 2.5, 1.0, y0, 4.0, tn, -0.25);
      onSlope('skyglass', F, L * 0.6, 2.1, 2.3, 1.0, y0, 4.0, tn, -0.2); }
  }

  // ================================================================ BREEZEWAYS (3-level steel and glass, raised one floor)
  function breezeway(b, axis, y0, y1, floors) {
    const along = axis === 'v';                       // the bridge spans along v (BR1) or u (BR2)
    B.box('steel', b.u0, y0 - 0.5, b.v0, b.u1, y0, b.v1);                                   // underside / first floor slab
    B.box('steel', b.u0 - 0.1, y1, b.v0, b.u1 + 0.1, y1 + 0.45, b.v1);                       // roof fascia
    B.box('deck', b.u0, y1 + 0.45, b.v0, b.u1, y1 + 0.47, b.v1);
    const sides = along ? [['W', b.u0], ['E', b.u1]] : [['N', b.v0], ['S', b.v1]];
    for (const [side] of sides) {
      const [F, L] = faces(b)[side];
      const n = Math.round(L / 1.25);
      for (let i = 0; i <= n; i++) fbox('steel', F, L * i / n - 0.05, L * i / n + 0.05, y0, y1, -0.08, 0.06);
      for (const fy of floors) fbox('steel', F, 0, L, fy - 0.35, fy + 0.15, -0.1, 0.06);
      const g = new THREE.PlaneGeometry(L, y1 - y0); g.rotateY(Math.PI); g.translate(L / 2, (y0 + y1) / 2, 0); glassList.br.push(clean(g.applyMatrix4(F)));
    }
    for (const fy of floors.slice(1)) B.box('steel', b.u0 + 0.05, fy - 0.3, b.v0, b.u1 - 0.05, fy, b.v1);
    // floors + ceiling light panels inside, so the lit interior reads through the glass at night (ref12)
    const tops = [...floors.slice(1).map((f) => f - 0.3), y1];
    for (const [i, fy] of floors.entries()) {
      B.box('conc', b.u0 + 0.1, fy - 0.02, b.v0, b.u1 - 0.1, fy + 0.04, b.v1);
      const n = Math.max(2, Math.round((along ? b.v1 - b.v0 : b.u1 - b.u0) / 2.4));
      for (let k = 0; k < n; k++) {
        const f = (k + 0.5) / n, cu = along ? (b.u0 + b.u1) / 2 : b.u0 + (b.u1 - b.u0) * f, cv = along ? b.v0 + (b.v1 - b.v0) * f : (b.v0 + b.v1) / 2;
        B.box('ceil', cu - (along ? 0.9 : 0.3), tops[i] - 0.06, cv - (along ? 0.3 : 0.9), cu + (along ? 0.9 : 0.3), tops[i] - 0.01, cv + (along ? 0.3 : 0.9));
      }
    }
    // columns to the ground
    const cs = along ? [[b.u0 + 0.3, b.v0 + 2], [b.u1 - 0.3, b.v0 + 2], [b.u0 + 0.3, b.v1 - 2], [b.u1 - 0.3, b.v1 - 2]] : [[b.u0 + 2, b.v0 + 0.3], [b.u1 - 2, b.v0 + 0.3], [b.u0 + 2, b.v1 - 0.3], [b.u1 - 2, b.v1 - 0.3]];
    for (const [u, v] of cs) B.box('steel', u - 0.15, gL(u, v) - 0.5, v - 0.15, u + 0.15, y0 - 0.5, v + 0.15);
  }
  glassList.br = [];
  // wall-pack lights over the walkway between Physics North and Birge (ref12)
  for (const [u, v, dv] of [[6, PN.v1, 0.12], [15, PN.v1, 0.12], [3, BG.v0, -0.12], [12.5, BG.v0, -0.12]]) {
    const y = gL(u, v + dv * 20) + 4.2;
    B.box('steel', u - 0.22, y - 0.05, Math.min(v, v + dv * 2), u + 0.22, y + 0.25, Math.max(v, v + dv * 2));
    B.box('ceil', u - 0.18, y - 0.08, Math.min(v + dv * 0.3, v + dv * 1.9), u + 0.18, y - 0.05, Math.max(v + dv * 0.3, v + dv * 1.9));
    doorLights.push([u, y - 0.4, v + dv * 8]);
  }
  breezeway(BR1, 'v', 53.0, 65.2, [53.4, 57.6, 61.8]);
  breezeway(BR2, 'u', 53.9, 66.4, [54.4, 59.0, 63.4]);

  // ================================================================ GROUND: paving, steps, planters, racks, lamps, benches
  const inRect = (u, v, r, m = 0) => u > r.u0 - m && u < r.u1 + m && v > r.v0 - m && v < r.v1 + m;
  const inBldg = (u, v) => [PS, PN, PX, LK, BG].some((r) => inRect(u, v, r, -0.05));
  const inFP = (u, v) => { let c = false; for (let i = 0, j = FP_LOCAL.length - 1; i < FP_LOCAL.length; j = i++) { const [ui, vi] = FP_LOCAL[i], [uj, vj] = FP_LOCAL[j]; if ((vi > v) !== (vj > v) && u < ((uj - ui) * (v - vi)) / (vj - vi) + ui) c = !c; } return c; };
  const beds = [                                         // planting beds (mulch + shrubs), u/v rects
    { u0: 68.6, u1: 69.9, v0: 34.5, v1: 40.5 }, { u0: 68.6, u1: 69.9, v0: 52.0, v1: 76.5 }, { u0: 68.6, u1: 69.9, v0: 86.6, v1: 88.5 },
    { u0: 1.0, u1: 17.5, v0: 57.0, v1: 58.6 }, { u0: -5.0, u1: 17.0, v0: 67.9, v1: 69.3 },
    { u0: 32.0, u1: 39.0, v0: 56.0, v1: 74.5 }, { u0: 32.0, u1: 39.0, v0: 85.0, v1: 92.0 },
    { u0: 26.0, u1: 29.0, v0: 2.0, v1: 30.0 },
    { u0: -10.9, u1: -8.75, v0: 71.0, v1: 99.0 },                     // planter in front of Birge's west balcony (f6)
  ];
  const surfaceKey = (u, v) => {
    if (beds.some((r) => inRect(u, v, r))) return 'mulch';
    if (u < 0 && v < 57) return 'brickgrid';
    if (u < -8.7 && v > 67) return 'brickgrid';                      // concrete-and-brick grid plaza west of Birge (f6)
    if (v > 57 && v < 69.3 && u < 25.6) return 'bandpath';
    if (v > 31.2 && v < 34 && u > 29) return 'asphalt';
    return 'conc';
  };
  {
    const step = 1.0, cells = {};
    for (let u = -8.0; u < 71.8; u += step) for (let v = -3.5; v < 101.8; v += step) {
      const cu = u + step / 2, cv = v + step / 2;
      if (!inFP(cu, cv) || inBldg(cu, cv)) continue;
      const k = surfaceKey(cu, cv), dy = k === 'mulch' ? 0.045 : 0.04;
      const ys = [[u, v], [u + step, v], [u + step, v + step], [u, v + step]].map(([a, b]) => gL(a, b) + dy);
      (cells[k] = cells[k] || []).push(u, ys[0], v, u + step, ys[1], v, u + step, ys[2], v + step, u, ys[0], v, u + step, ys[2], v + step, u, ys[3], v + step);
    }
    for (const [k, pos] of Object.entries(cells)) {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
      const n = g.attributes.normal; if (n.getY(0) < 0) { const p = g.attributes.position; for (let i = 0; i < p.count; i += 3) { for (const c of [0, 1, 2]) { const a = p.getComponent(i + 1, c); p.setComponent(i + 1, c, p.getComponent(i + 2, c)); p.setComponent(i + 2, c, a); } } g.computeVertexNormals(); }
      B.add(k, g, null);
    }
    // bed curbs
    for (const r of beds) for (const [a, b, c, d] of [[r.u0, r.v0, r.u1, r.v0 + 0.15], [r.u0, r.v1 - 0.15, r.u1, r.v1], [r.u0, r.v0, r.u0 + 0.15, r.v1], [r.u1 - 0.15, r.v0, r.u1, r.v1]]) {
      const y = gL((a + c) / 2, (b + d) / 2); B.box('curb', a, y - 0.4, b, c, y + 0.14, d);
    }
  }
  // shrubs in the beds
  const shrubMats = [], shrubMats2 = [];
  for (const r of beds) {
    const n = Math.max(2, Math.round((r.u1 - r.u0) * (r.v1 - r.v0) / 3.5));
    for (let i = 0; i < n; i++) {
      const u = r.u0 + 0.5 + R() * (r.u1 - r.u0 - 1), v = r.v0 + 0.5 + R() * (r.v1 - r.v0 - 1), s = 0.45 + R() * 0.5;
      (R() > 0.5 ? shrubMats : shrubMats2).push(M(u, gL(u, v) + s * 0.5, v, R() * 6, s * (1 + R() * 0.4), s * (0.8 + R() * 0.4), s * (1 + R() * 0.4)));
    }
  }
  // east end of the walkway, under breezeway BR1 (walkway photos ref12/f12): a rubble-stone retaining wall with a planted
  // bed on top across the Physics North side, and a flight of concrete steps on the Birge side, next to Birge's north door
  {
    const uw = 23.0, yb = gL(27.0, 62.0) + 0.05;                    // wall face (u) / upper courtyard level
    const ya = gL(20.5, 63.8), n = Math.max(3, Math.round((yb - ya) / 0.16)), r = (yb - ya) / n, tr = 0.32;
    B.box('rubble', uw, FOUND + 2, 57.2, uw + 0.6, yb + 0.25, 62.0);                                        // wall + coping
    B.box('curb', uw - 0.05, yb + 0.25, 57.2, uw + 0.65, yb + 0.33, 62.0);
    B.box('mulch', uw + 0.6, FOUND + 2, 57.2, uw + 4.0, yb + 0.1, 62.0);
    for (let i = 0; i < 6; i++) shrubMats.push(M(uw + 1.2 + (i % 3) * 1.0, yb + 0.45, 57.8 + i * 0.75, i, 0.7, 0.55, 0.7));
    const u0 = uw + 0.6 - n * tr;
    for (let i = 0; i < n; i++) B.box('curb', u0 + i * tr, FOUND + 2, 62.0, u0 + (i + 1) * tr, ya + (i + 1) * r, 65.6);
    B.box('curb', uw + 0.6, FOUND + 2, 62.0, uw + 3.5, yb, 65.6);                                             // top landing
    B.box('rubble', u0, FOUND + 2, 65.6, uw + 3.5, yb + 0.1, 65.95);                                           // low side wall against Birge's yard
    for (const v of [62.15]) {                                                                                 // handrail on the wall side
      const len = Math.hypot(n * tr, n * r), ang = Math.atan2(n * r, n * tr);
      B.add('iron', new THREE.BoxGeometry(len, 0.05, 0.05), M(u0 + n * tr / 2, ya + n * r / 2 + 0.9, v, 0, 1, 1, 1, 0, ang));
      for (let i = 0; i <= n; i += 3) B.box('iron', u0 + i * tr - 0.02, ya + i * r, v - 0.02, u0 + i * tr + 0.02, ya + i * r + 0.9, v + 0.02);
    }
  }
  // serpentine bike racks along the gap path (ref12) and by the east front
  const rackGeo = (() => {
    const pts = []; for (let i = 0; i <= 48; i++) { const t = i / 48, x = t * 2.4, k = Math.floor(t * 3 + 1e-6) % 2; const ph = (t * 3) % 1; pts.push(new THREE.Vector3(x, 0.05 + 0.8 * Math.sin(Math.PI * ph) * (k === 0 ? 1 : 1), 0)); }
    const loops = []; for (let j = 0; j < 3; j++) { const c = new THREE.CatmullRomCurve3([V3(j * 0.8, 0, 0), V3(j * 0.8, 0.75, 0), V3(j * 0.8 + 0.1, 0.88, 0), V3(j * 0.8 + 0.3, 0.88, 0), V3(j * 0.8 + 0.4, 0.75, 0), V3(j * 0.8 + 0.4, 0.05, 0), V3(j * 0.8 + 0.5, 0, 0), V3(j * 0.8 + 0.8, 0, 0)]); loops.push(new THREE.TubeGeometry(c, 20, 0.03, 6, false)); }
    void pts; return loops.map(clean);
  })();
  const rackMats = [];
  for (const [u, v, rot] of [[2, 59.4, 0], [6, 59.4, 0], [10, 59.4, 0], [3, 67.0, 0], [8, 67.0, 0], [13, 67.0, 0], [70.6, 36.2, Math.PI / 2], [70.6, 76.8, Math.PI / 2], [-1.4, 20.0, Math.PI / 2]]) rackMats.push(M(u, gL(u, v) + 0.05, v, rot));
  // lamps (campus post-top lanterns), benches, campus signs
  const lampAt = [[-1.4, 14], [-1.4, 43], [2, 67.9], [13, 58.4], [70.9, 38], [70.9, 58], [70.9, 75], [70.9, 94], [45, 95.4], [60, 95.4], [5, 101], [20, 101], [35.5, 62], [35.5, 84], [10, -2.4]];
  const lampMats = lampAt.map(([u, v]) => M(u, gL(u, v), v));
  const benchMats = [];
  for (const [u, v, r] of [[70.9, 52, Math.PI / 2], [70.9, 66, Math.PI / 2], [-1.5, 8, Math.PI / 2], [-1.5, 50, Math.PI / 2], [35.5, 77, Math.PI / 2], [8, 101, 0], [15.5, 59.3, Math.PI], [-11.35, 78, Math.PI / 2], [-11.35, 91, Math.PI / 2]]) benchMats.push(M(u, gL(u, v), v, r));
  const signs = [['signPS', 70.6, 33.2, -Math.PI / 2], ['signPN', -1.6, 36.5, Math.PI / 2], ['signBG', -7.2, 79.5, Math.PI / 2]];
  for (const [k, u, v, r] of signs) {
    const y = gL(u, v);
    B.add('steel', new THREE.BoxGeometry(1.7, 1.15, 0.14), M(u, y + 0.72, v, r));
    B.add('curb', new THREE.BoxGeometry(1.9, 0.18, 0.4), M(u, y + 0.09, v, r));
    const g = new THREE.PlaneGeometry(1.6, 0.8); g.applyMatrix4(M(u, y + 0.85, v, r + Math.PI)); g.translate(0, 0, 0);
    const off = new THREE.Vector3(0, 0, -0.075).applyAxisAngle(new THREE.Vector3(0, 1, 0), r); g.translate(off.x, 0, off.z);
    D[k].list.push(clean(g));
  }

  // ================================================================ assemble
  let tris = B.build({ ...mats }, bldg);
  const { mergeGeometries } = await import('three/addons/BufferGeometryUtils.js');
  const addMerged = (list, mat, name, shadow = false) => {
    if (!list.length) return; const g = mergeGeometries(list, false); const m = new THREE.Mesh(g, mat); m.name = name;
    if (!shadow) { m.castShadow = false; m.userData.noShadow = true; }
    bldg.add(m); tris += g.attributes.position.count / 3; return m;
  };
  for (const [k, d] of Object.entries(D)) addMerged(d.list, d.mat, 'phys_' + k);
  addMerged(glassList.glass, mats.glass, 'phys_glass');
  addMerged(glassList.bglass, mats.bglass, 'phys_glass_birge');
  addMerged(glassList.br, mats.brglass, 'phys_bridge_glass');
  const inst = (geos, mat, list, name, shadow = true) => {
    if (!list.length) return; const geo = Array.isArray(geos) ? mergeGeometries(geos, false) : geos;
    const im = instanced(geo, mat, list, name); if (!shadow) { im.castShadow = false; im.userData.noShadow = true; }
    bldg.add(im); tris += (geo.index ? geo.index.count : geo.attributes.position.count) / 3 * list.length; return im;
  };
  { const parts = ionicCol(OT - SB, 1.0), shaft = parts.splice(2, 1)[0];
    inst(parts, carved, colMats, 'phys_ionic_columns');
    inst(shaft, std(lift({ map: P.shaftTex(), color: 0xffffff, roughness: 0.85, side: THREE.DoubleSide })), colMats, 'phys_ionic_shafts'); }
  inst(new THREE.BoxGeometry(0.14, 0.2, 0.12), mats.trim, dentils, 'phys_dentils', false);
  const eb = new THREE.CylinderGeometry(0.5, 0.5, 0.9, 10, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).scale(1, 0.75, 1);
  inst(eb, mats.mech, eyebrows, 'phys_eyebrow_vents');
  // Birge eave brackets (profile extruded along the facade) and curved iron balconettes at the attic windows
  { const p = [[0, 0], [-0.12, 0], [-0.32, 0.55], [-0.9, 1.75], [-1.42, 2.25], [-1.42, BSOF - BFL[5] - 0.35], [0, BSOF - BFL[5] - 0.35]];
    const sh = new THREE.Shape(); sh.moveTo(p[0][0], p[0][1]); for (const q of p.slice(1)) sh.lineTo(q[0], q[1]); sh.closePath();
    const bg = new THREE.ExtrudeGeometry(sh, { depth: 0.36, bevelEnabled: false }); bg.translate(0, 0, -0.18); bg.rotateY(-Math.PI / 2);   // profile in (t, y), thickness along s
    inst(bg, mats.bconc, bracketMats, 'birge_brackets');
    const cyl = new THREE.CylinderGeometry(0.64, 0.64, 0.95, 8, 1, true, Math.PI / 2, Math.PI); cyl.translate(0, 0.475, 0);
    const uv = cyl.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 1.0);
    inst(cyl, D.ring.mat, balcMats, 'birge_balconettes', false);
    const rail = new THREE.TorusGeometry(0.64, 0.025, 3, 8, Math.PI).rotateX(Math.PI / 2).rotateY(Math.PI); rail.translate(0, 0.95, 0);
    inst(rail, mats.iron, balcMats, 'birge_balconette_rails', false); }
  inst(new THREE.SphereGeometry(1, 8, 5), mats.shrub, shrubMats, 'phys_shrubs');
  inst(new THREE.SphereGeometry(1, 8, 5), mats.shrub2, shrubMats2, 'phys_shrubs2');
  inst(rackGeo, mats.alu, rackMats, 'phys_bike_racks');
  const lp = lampPost(4.0);
  const mLampGlass = std({ color: 0xf2e6c0, emissive: 0xffd28a, emissiveIntensity: NIGHT ? 3.0 : DUSK ? 1.5 : 0.1, roughness: 0.3 });
  inst(lp.post, std({ color: 0x23282a, metalness: 0.5, roughness: 0.5, envMap: env, envMapIntensity: 0.3 }), lampMats, 'phys_lamp_posts');
  inst(lp.glass, mLampGlass, lampMats, 'phys_lamp_glass', false);
  const benchGeo = [
    new THREE.BoxGeometry(1.9, 0.05, 0.12).translate(0, 0.45, -0.18), new THREE.BoxGeometry(1.9, 0.05, 0.12).translate(0, 0.45, -0.03), new THREE.BoxGeometry(1.9, 0.05, 0.12).translate(0, 0.45, 0.12),
    new THREE.BoxGeometry(1.9, 0.1, 0.04).applyMatrix4(M(0, 0.72, 0.24, 0, 1, 1, 1, 0.25)), new THREE.BoxGeometry(1.9, 0.1, 0.04).applyMatrix4(M(0, 0.86, 0.27, 0, 1, 1, 1, 0.25)),
  ].map(clean);
  const benchLegs = [-0.8, 0.8].flatMap((x) => [new THREE.BoxGeometry(0.06, 0.45, 0.5).translate(x, 0.22, 0), new THREE.BoxGeometry(0.06, 0.5, 0.06).translate(x, 0.65, 0.25)]).map(clean);
  inst(benchGeo, mats.wood, benchMats, 'phys_bench_slats');
  inst(benchLegs, mats.iron, benchMats, 'phys_bench_legs');

  // ---- night: a few real lights (lamps + entrances), the rest is emissive
  if (DARK) {
    const k = NIGHT ? 1 : 0.5;
    for (const [i, [u, v]] of lampAt.entries()) { if (i % 2) continue; const pl = new THREE.PointLight(0xffcf8a, 9 * k, 14, 1.7); pl.position.set(u, gL(u, v) + 4.0, v); bldg.add(pl); }
    for (const [u, y, v] of doorLights) { const pl = new THREE.PointLight(0xffe0b0, 7 * k, 10, 1.6); pl.position.set(u, y, v); bldg.add(pl); }
    for (const [b, y] of [[BR1, 59], [BR2, 60]]) { const pl = new THREE.PointLight(0xf4f0e6, 10 * k, 14, 1.5); pl.position.set((b.u0 + b.u1) / 2, y, (b.v0 + b.v1) / 2); bldg.add(pl); }
  }
  // exact count over everything actually in the group (instanced meshes x instance count)
  tris = 0;
  root.traverse((o) => { if (!o.isMesh) return; const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); });
  root.userData.triangles = Math.round(tris);
  window.__physTris = Math.round(tris);
  try { document.body.dataset.phystris = String(Math.round(tris)); } catch (e) { /* no DOM */ }
  console.log('[physics opus] triangles', Math.round(tris));
  // surfaces exactly in the plane of another one: the front one is drawn over the back one (see trees/zbias.js, opus/NOTES.md)
  zbias(root, { doe_stucco: 1, doe_ashlar: 1, doe_bconc: 1, doe_rust: 1, doe_tile: 1, doe_brick: 1, doe_deck: 2, doe_conc: 1, doe_mulch: 1, doe_asphalt: 1, phys_glass: 3, phys_bench_slats: 1, doe_curb: 2, doe_trim: 2, doe_nltrim: 2, doe_brickgrid: 2, doe_bandpath: 3, doe_steel: 3, doe_skyglass: 2, phys_pan: 3, phys_anth: 3, phys_cap: 3, birge_balconette_rails: 3 });
  return root;
}
