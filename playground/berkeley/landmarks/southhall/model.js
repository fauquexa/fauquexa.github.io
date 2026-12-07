// South Hall, UC Berkeley (David Farquharson, 1873; oldest building on the campus). Second Empire: rock-faced granite basement,
// two storeys of red brick with arched windows in cast-stone surrounds, bracketed cornice, slate mansard with arched dormers,
// cast-iron cresting, a two-storey entrance porch with balcony and a bifurcated stone stair on the east front.
// Frame: local x = u runs NORTH along the long axis (campus grid, 16.2 deg), z = v points EAST (out of the front), y absolute.
// Origin = middle of the east front line (OSM way 24024509). Sources and rounds: opus/NOTES.md.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { clean, boxUV, instanced, lampPost, lathe } from '../doe/lib.js';
import { rng, envGradient, envNight } from '../doe/tex.js?v=2';
import { brickTex, graniteTex, slateTex, crestTex, sashTex, doorTex, panelTex, stoneTex, nameplateTex } from './tex.js?v=2';
import { zbias } from '../trees/zbias.js';

// ------------------------------------------------------------------ frame
const P0 = [-54.82, 77.265], TH = 106.185 * Math.PI / 180, CS = Math.cos(TH), SN = Math.sin(TH);
const toW = (u, v) => [P0[0] + CS * u + SN * v, P0[1] - SN * u + CS * v];

// ------------------------------------------------------------------ plan (m). OSM: 16.24 m deep, 45.3 m long; the rear centre bay projects 1.16 m
const W = 22.67, UP = 11.2, UR = 12.4, D = 16.24, DR = 17.4, J = 1.2;
const OUT = [[-W, 0], [-UP, 0], [-UP, -J], [UP, -J], [UP, 0], [W, 0], [W, -D], [UR, -D], [UR, -DR], [-UR, -DR], [-UR, -D], [-W, -D]];
// heights above the ground on the east front (Gc)
const H = { B: 2.2, P: 3.1, S1: 3.5, T1: 7.1, SC: 7.8, S2: 8.85, T2: 12.1, WT: 12.75, CR: 14.2 };
export const footprint = [[-W - 0.4, 0.8], [W + 0.4, 0.8], [W + 0.4, -DR - 0.5], [-W - 0.4, -DR - 0.5]].map(([u, v]) => toW(u, v));
export const carveLayers = ['zone', 'props'];
// the porch and stair stand on old paths/steps: clear the old 'site' layer right at the front
export const carveRegions = [{ poly: [[-10.0, -0.5], [10.0, -0.5], [10.0, 7.0], [-10.0, 7.0]].map(([u, v]) => toW(u, v)), aboveY: 41.6, layers: ['site', 'props'] }];

class Geo {
  constructor() { this.parts = new Map(); }
  add(key, g, m = null, uv = false) { const c = clean(g); if (m) c.applyMatrix4(m); if (uv) boxUV(c, 1); if (!this.parts.has(key)) this.parts.set(key, []); this.parts.get(key).push(c); }
  box(key, u0, y0, v0, u1, y1, v1) { this.add(key, new THREE.BoxGeometry(Math.abs(u1 - u0), Math.abs(y1 - y0), Math.abs(v1 - v0)), new THREE.Matrix4().makeTranslation((u0 + u1) / 2, (y0 + y1) / 2, (v0 + v1) / 2), true); }
  build(mats, group) {
    let tris = 0;
    for (const [k, list] of this.parts) {
      if (!mats[k]) { console.warn('south hall: no material', k); continue; }
      const g = mergeGeometries(list, false); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mats[k]); m.name = 'southhall_' + k; m.castShadow = !k.startsWith('glass'); m.receiveShadow = true;
      group.add(m); tris += g.attributes.position.count / 3;
    }
    return tris;
  }
}
const V2 = (a, b) => new THREE.Vector2(a, b);
// round-headed opening outline, s0..s1 wide, y0..y1 tall (semicircular head)
function archPts(s0, s1, y0, y1, n = 10) {
  const r = (s1 - s0) / 2, c = (s0 + s1) / 2, ys = y1 - r, p = [[s0, y0], [s1, y0], [s1, ys]];
  for (let k = 1; k < n; k++) { const a = Math.PI * k / n; p.push([c + r * Math.cos(a), ys + r * Math.sin(a)]); }
  p.push([s0, ys]); return p;
}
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
function bboxUV(g, s0, s1, y0, y1) {
  const p = g.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[i * 2] = (p.getX(i) - s0) / (s1 - s0); uv[i * 2 + 1] = (p.getY(i) - y0) / (y1 - y0); }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g;
}
const quadGeo = (a, b, c, d, uvs) => {                  // a,b,c,d: [x,y,z] counter-clockwise from outside; uvs: 4 [u,v]
  const g = new THREE.BufferGeometry(), ix = [0, 1, 2, 0, 2, 3], pts = [a, b, c, d];
  g.setAttribute('position', new THREE.Float32BufferAttribute(ix.flatMap((i) => pts[i]), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(ix.flatMap((i) => uvs[i]), 2)); g.computeVertexNormals(); return g;
};
const triGeo = (a, b, c) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 1], 2)); g.computeVertexNormals(); return g; };

export async function build(THREE_, ctx) {
  const t0 = performance.now();
  const T = ctx.time || 'day', NIGHT = T === 'night', DUSK = T === 'dusk';
  const root = new THREE.Group(); root.name = 'southhall'; root.position.set(P0[0], 0, P0[1]); root.rotation.y = TH;
  const R = rng(1873), G = new Geo();
  const gnd = (u, v) => ctx.sampleGround(...toW(u, v));
  let Gc = gnd(0, 4.5); if (!(Gc > 30 && Gc < 60)) Gc = 42.5;
  const Y = (h) => Gc + h;
  let low = 1e9; for (const [u, v] of OUT) low = Math.min(low, gnd(u, v), gnd(u * 0.9, v - Math.sign(v || 1) * 0.3));
  for (const [u, v] of [[0, 2], [0, 5], [-8, 3], [8, 3], [0, -DR - 1.5], [15, -DR - 1], [-15, -DR - 1]]) low = Math.min(low, gnd(u, v));
  const baseY = low - 0.6;

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const tx = (t, rep) => { t.repeat.set(rep, rep); return t; };
  const tp = (name, s, color, o = {}) => { const t = ctx.texPair(name); for (const k of [t.albedo, t.normal]) { k.repeat.set(s, s); k.wrapS = k.wrapT = THREE.RepeatWrapping; } return new THREE.MeshStandardMaterial({ map: t.albedo, normalMap: t.normal, color, roughness: 0.9, ...o }); };
  const stone = tx(stoneTex(), 0.5);
  const crest = crestTex();
  const sashMat = (o) => new THREE.MeshStandardMaterial({ roughness: 0.22, metalness: 0.25, envMap: env, envMapIntensity: 0.7, ...o });
  const litMat = (map, emap, flat) => sashMat({ map, emissive: 0xffffff, emissiveMap: emap, emissiveIntensity: NIGHT ? 1.3 : DUSK ? 0.75 : 0 });
  const lampE = NIGHT ? 3.2 : DUSK ? 1.6 : 0.1;
  const mats = {
    brick: new THREE.MeshStandardMaterial({ map: tx(brickTex(), 0.5), roughness: 0.92, side: THREE.DoubleSide }),
    granite: new THREE.MeshStandardMaterial({ map: tx(graniteTex(), 0.33), roughness: 0.95, side: THREE.DoubleSide }),
    stone: new THREE.MeshStandardMaterial({ map: stone, roughness: 0.9, side: THREE.DoubleSide }),
    panel: new THREE.MeshStandardMaterial({ map: panelTex(), roughness: 0.9 }),
    slate: new THREE.MeshStandardMaterial({ map: tx(slateTex(), 0.5), roughness: 0.7, metalness: 0.05, side: THREE.DoubleSide }),
    deck: tp('flat_gravel_roof', 0.25, 0xe2dfd8, { side: THREE.DoubleSide }),
    crest: new THREE.MeshStandardMaterial({ map: crest, alphaTest: 0.5, side: THREE.DoubleSide, color: 0x2a2e31, roughness: 0.5, metalness: 0.5 }),
    copper: new THREE.MeshStandardMaterial({ color: 0xa8643a, roughness: 0.5, metalness: 0.6, envMap: env, envMapIntensity: 0.4 }),
    iron: new THREE.MeshStandardMaterial({ color: 0x2f3b35, roughness: 0.5, metalness: 0.5, envMap: env, envMapIntensity: 0.4 }),
    door: new THREE.MeshStandardMaterial({ map: doorTex(), roughness: 0.55 }),
    name: new THREE.MeshStandardMaterial({ map: nameplateTex(), roughness: 0.6 }),
    plant: new THREE.MeshStandardMaterial({ color: 0x4d6e35, roughness: 1 }),
    lampGlass: new THREE.MeshStandardMaterial({ color: 0xf2e6c0, emissive: 0xffcf7a, emissiveIntensity: lampE, roughness: 0.3 }),
    glass: sashMat({ map: sashTex({ seed: 3 }) }), glassLit: litMat(sashTex({ seed: 5 }), sashTex({ lit: true })),
    glassF: sashMat({ map: sashTex({ seed: 8, flat: true, aspect: 1.1 }) }), glassFLit: litMat(sashTex({ seed: 9, flat: true, aspect: 1.1 }), sashTex({ lit: true, flat: true, aspect: 1.1 })),
    glassD: sashMat({ map: sashTex({ seed: 12, aspect: 1.5, cols: 1 }) }), glassDLit: litMat(sashTex({ seed: 13, aspect: 1.5, cols: 1 }), sashTex({ lit: true, aspect: 1.5, cols: 1 })),
  };
  for (const k of ['crest']) mats[k].map.wrapS = THREE.RepeatWrapping;

  // ---------------------------------------------------------------- facades
  const wins = [];   // { F, s0, s1, y0, y1, kind }
  const segs = OUT.map((a, i) => { const b = OUT[(i + 1) % OUT.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const F = new THREE.Matrix4().makeBasis(new THREE.Vector3(t[0], 0, t[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-t[1], 0, t[0])).setPosition(a[0], 0, a[1]);
    return { a, b, L, t, F, sOf: (u, v) => (u - a[0]) * t[0] + (v - a[1]) * t[1] }; });
  const WIN = { w: 1.45, m: 0.34 };
  const bandAll = (sg, y0, y1, pr, key = 'stone') => G.add(key, new THREE.BoxGeometry(sg.L + 2 * pr, y1 - y0, pr), new THREE.Matrix4().multiplyMatrices(sg.F, new THREE.Matrix4().makeTranslation(sg.L / 2, (y0 + y1) / 2, pr / 2)), true);
  const boxF = (sg, key, s, y, z, w, h, d) => G.add(key, new THREE.BoxGeometry(w, h, d), new THREE.Matrix4().multiplyMatrices(sg.F, new THREE.Matrix4().makeTranslation(s, y, z)), true);

  // one arched window with its architrave, sill and ornaments. kind F1/F2 (storey windows)
  function archWindow(sg, s, y0, y1, w, panelBase) {
    const m = WIN.m, s0 = s - w / 2, s1 = s + w / 2;
    wins.push({ sg, s0, s1, y0, y1, kind: 'A' });
    const outer = archPts(s0 - m, s1 + m, y0 - 0.1, y1 + m * 1.05), inner = archPts(s0, s1, y0, y1);
    const eg = new THREE.ExtrudeGeometry(shapeOf(outer, [inner]), { depth: 0.14, bevelEnabled: false }); G.add('stone', eg, sg.F);
    const ys = y1 - w / 2;
    for (const sd of [-1, 1]) {
      boxF(sg, 'stone', s + sd * (w / 2 + m * 0.55), ys, 0.1, 0.28, 0.3, 0.2);          // knuckle at the springing
      boxF(sg, 'stone', s + sd * (w / 2 + m * 0.55), y0 - 0.14, 0.1, 0.32, 0.4, 0.2);   // block at the sill ends
    }
    boxF(sg, 'stone', s, y1 + m * 0.75, 0.11, 0.34, 0.5, 0.22);                           // keystone
    boxF(sg, 'stone', s, y0 - 0.2, 0.12, w + 2 * m + 0.3, 0.12, 0.24);                    // sill
    if (panelBase != null) {                                                                // sunk sill panel
      const ph = y0 - 0.26 - panelBase, pw = w + 2 * m - 0.1;
      if (ph > 0.3) { boxF(sg, 'stone', s, panelBase + ph / 2, 0.04, pw, ph, 0.08);
        G.add('panel', new THREE.PlaneGeometry(pw - 0.14, ph - 0.1), new THREE.Matrix4().multiplyMatrices(sg.F, new THREE.Matrix4().makeTranslation(s, panelBase + ph / 2, 0.09)));
        for (const sd of [-1, 1]) boxF(sg, 'stone', s + sd * (pw / 2 - 0.08), panelBase + ph / 2, 0.1, 0.16, ph, 0.12); }
    }
  }
  const sing = [3.9, 6.75, 9.6];
  const spec = {
    0: { pav: true }, 4: { pav: true }, 6: { pav: true }, 10: { pav: true },
    2: { cen: true, porch: true }, 8: { cen: true },
    5: { end: true }, 11: { end: true },
  };
  const DOORB = new Set([2]);                       // basement doors flank the stair on the east front
  segs.forEach((sg, i) => {
    const sp = spec[i], holes = [], gh = [];
    const coordOf = (c) => (Math.abs(sg.t[0]) > 0.5 ? sg.sOf(c, sg.a[1]) : sg.sOf(sg.a[0], c));
    const arch = [], bsmt = [];
    if (sp) {
      let list = [];
      if (sp.pav) list = [13.8, 19.1, -13.8, -19.1].filter((u) => u > Math.min(sg.a[0], sg.b[0]) && u < Math.max(sg.a[0], sg.b[0]));
      if (sp.cen) list = [...sing, ...sing.map((x) => -x)];
      if (sp.end) list = [-2.7, -8.12, -13.5];
      for (const c of list) {
        const s = coordOf(c);
        for (const fl of [1, 2]) arch.push({ s, y0: Y(fl === 1 ? H.S1 : H.S2), y1: Y(fl === 1 ? H.T1 : H.T2), w: WIN.w, pb: fl === 1 ? Y(H.B + 0.3) : Y(H.SC + 0.27) });
        bsmt.push({ s, w: 1.25, y0: 0, y1: 1.55 });
      }
      if (sp.cen) { for (const u of [0.85, -0.85]) arch.push({ s: coordOf(u), y0: Y(H.S2), y1: Y(H.T2), w: 1.2, pb: Y(H.SC + 0.27), pair: true }); }
      if (sp.porch) { arch.push({ s: coordOf(0), y0: Y(H.P), y1: Y(6.7), w: 1.9, door: true }); }
      if (sp.cen && DOORB.has(i)) for (const u of [-8.2, 8.2]) bsmt.push({ s: coordOf(u), w: 1.5, y0: 0, y1: 2.1, door: true });
      if (sp.cen) bsmt.push(...[-10.2, 10.2].map((u) => ({ s: coordOf(u), w: 1.25, y0: 0, y1: 1.55 })));
    }
    // brick wall with the window openings; basement granite with its openings
    const bh = [], gl = [];
    for (const a of arch) {
      const pts = archPts(a.s - a.w / 2, a.s + a.w / 2, a.y0, a.y1); bh.push(pts);
      G.add('brick', revealGeo(pts, a.door ? 0.5 : 0.32), sg.F);
      if (a.door) {
        G.add('door', bboxUV(new THREE.ShapeGeometry(shapeOf(pts)), a.s - a.w / 2, a.s + a.w / 2, a.y0, a.y1), new THREE.Matrix4().multiplyMatrices(sg.F, new THREE.Matrix4().makeTranslation(0, 0, -0.5)));
        continue;
      }
      archWindow(sg, a.s, a.y0, a.y1, a.w, a.pair ? null : a.pb);
      if (a.pair) { /* pair windows share a narrow stone mullion */ }
      const gg = bboxUV(new THREE.ShapeGeometry(shapeOf(pts)), a.s - a.w / 2, a.s + a.w / 2, a.y0, a.y1);
      gg.applyMatrix4(new THREE.Matrix4().multiplyMatrices(sg.F, new THREE.Matrix4().makeTranslation(0, 0, -0.32)));
      const lit = R() < 0.42;
      G.add(lit ? 'glassLit' : 'glass', gg);
    }
    const yB = Y(H.B);
    for (const b of bsmt) {
      const [pu, pv] = [sg.a[0] + sg.t[0] * b.s, sg.a[1] + sg.t[1] * b.s]; const g0 = gnd(pu + sg.t[1] * 0.0, pv) ;
      const sill = b.door ? g0 : g0 + 0.5, top = b.door ? g0 + 2.1 : g0 + 1.95;
      if (top > yB - 0.15) continue;
      const pts = rectPts(b.s - b.w / 2, b.s + b.w / 2, sill, top); gl.push(pts);
      G.add('granite', revealGeo(pts, 0.4), sg.F);
      const gg = bboxUV(new THREE.ShapeGeometry(shapeOf(pts)), b.s - b.w / 2, b.s + b.w / 2, sill, top);
      gg.applyMatrix4(new THREE.Matrix4().multiplyMatrices(sg.F, new THREE.Matrix4().makeTranslation(0, 0, -0.4)));
      G.add(b.door ? 'door' : (R() < 0.35 ? 'glassFLit' : 'glassF'), b.door ? bboxUV(new THREE.ShapeGeometry(shapeOf(pts)), b.s - b.w / 2, b.s + b.w / 2, sill, top) : gg, b.door ? new THREE.Matrix4().multiplyMatrices(sg.F, new THREE.Matrix4().makeTranslation(0, 0, -0.4)) : null);
      // stone lintel and sill over/under the basement opening
      boxF(sg, 'stone', b.s, top + 0.14, 0.12, b.w + 0.7, 0.28, 0.2);
      if (!b.door) boxF(sg, 'stone', b.s, sill - 0.06, 0.1, b.w + 0.4, 0.12, 0.2);
    }
    const wallG = new THREE.ShapeGeometry(shapeOf(rectPts(0, sg.L, yB, Y(H.WT)), bh));
    G.add('brick', wallG, sg.F);
    G.add('granite', new THREE.ShapeGeometry(shapeOf(rectPts(0, sg.L, baseY, yB), gl)), sg.F);
    // plinth cap, string course, cornice (frieze, brackets, crown) on every face
    bandAll(sg, Y(H.B), Y(H.B + 0.28), 0.14);
    bandAll(sg, Y(H.SC), Y(H.SC + 0.22), 0.13);
    bandAll(sg, Y(H.WT - 0.3), Y(H.WT), 0.2);                                       // lower moulding
    bandAll(sg, Y(H.WT), Y(H.WT + 0.78), 0.06);                                      // frieze
    bandAll(sg, Y(H.WT + 0.78), Y(H.WT + 0.98), 0.62);                               // ogee under the crown
    bandAll(sg, Y(H.WT + 0.98), Y(H.CR), 0.92);                                      // crown of the cornice
    for (let s = -0.2; s <= sg.L + 0.2; s += 0.78) boxF(sg, 'stone', s, Y(H.WT + 0.45), 0.31, 0.2, 0.78, 0.56);   // paired-look brackets
    // quoin / pilaster strips on the pavilion fronts and at the outer corners
    const strip = (s0, s1) => { boxF(sg, 'stone', (s0 + s1) / 2, Y((H.B + H.WT) / 2 + 0.15), 0.06, s1 - s0, H.WT - H.B - 0.4, 0.12); };
    if (sp && sp.pav) { const us = [11.7, 12.6, 20.8, 21.7]; for (const sgn of [1, -1]) { const q = [us[0] * sgn, us[1] * sgn, us[2] * sgn, us[3] * sgn].map((u) => coordOf(u)); for (let k = 0; k < 4; k += 2) { const lo = Math.min(q[k], q[k + 1]), hi = Math.max(q[k], q[k + 1]); if (lo > -0.1 && hi < sg.L + 0.1) strip(lo, hi); } } }
    if (sp && sp.end) { strip(0.1, 1.0); strip(sg.L - 1.0, sg.L - 0.1); }
    if (sp && sp.pav && (i === 6 || i === 10)) { /* rear pavilion faces: strips by the same rule */ }
  });

  // ---------------------------------------------------------------- roofs: slate mansard, deck, cresting, dormers, chimneys
  const yb = Y(H.CR), ov = 0.45;
  function mansard(x0, x1, z0, z1, h, ins, noInner = 0) {         // rect (u0,u1 x v0,v1) at y=yb, rising by h, inset ins
    const t = [x0 + (noInner === -1 ? 0 : ins), x1 - (noInner === 1 ? 0 : ins), z0 + ins, z1 - ins], y1 = yb + h, S = Math.hypot(h, ins);
    const q = (a, b, c, d, L) => G.add('slate', quadGeo(a, b, c, d, [[0, 0], [L, 0], [L, S], [0, S]]));
    q([x1, yb, z1], [x0, yb, z1], [t[0], y1, t[3]], [t[1], y1, t[3]], x1 - x0);                 // east slope (faces +v)
    q([x0, yb, z0], [x1, yb, z0], [t[1], y1, t[2]], [t[0], y1, t[2]], x1 - x0);                 // west slope
    q([x1, yb, z0], [x1, yb, z1], [t[1], y1, t[3]], [t[1], y1, t[2]], z1 - z0);                 // north slope
    q([x0, yb, z1], [x0, yb, z0], [t[0], y1, t[2]], [t[0], y1, t[3]], z1 - z0);                 // south slope
    G.add('deck', new THREE.PlaneGeometry(t[1] - t[0], t[3] - t[2]).rotateX(-Math.PI / 2).translate((t[0] + t[1]) / 2, y1, (t[2] + t[3]) / 2), null, true);
    return { u0: t[0], u1: t[1], v0: t[2], v1: t[3], y: y1 };
  }
  // cast-iron cresting along deck edges (rect), height h
  const cresting = (r, h, sides = 'ENWS') => {
    const ys = r.y + h / 2 - 0.05, mk = (len, m) => { const g = new THREE.PlaneGeometry(len, h); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * len / 3.0); G.add('crest', g, m); };
    if (sides.includes('E')) mk(r.u1 - r.u0, new THREE.Matrix4().makeTranslation((r.u0 + r.u1) / 2, ys, r.v1));
    if (sides.includes('W')) mk(r.u1 - r.u0, new THREE.Matrix4().makeTranslation((r.u0 + r.u1) / 2, ys, r.v0));
    if (sides.includes('N')) mk(r.v1 - r.v0, new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(r.u1, ys, (r.v0 + r.v1) / 2));
    if (sides.includes('S')) mk(r.v1 - r.v0, new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(r.u0, ys, (r.v0 + r.v1) / 2));
  };
  const CUm = UP + 0.6;                                                  // central roof ends, u
  const cen = mansard(-CUm, CUm, -DR - ov, -J + ov, 2.6, 1.35);
  cresting(cen, 0.9);
  const pavN = mansard(CUm - 0.3, W + ov, -D - ov, 0 + ov, 1.9, 1.0, -1);
  const pavS = mansard(-W - ov, -CUm + 0.3, -D - ov, 0 + ov, 1.9, 1.0, 1);
  cresting(pavN, 0.6, 'ENW'); cresting(pavS, 0.6, 'ESW');

  // arched dormers: face plate with an arched opening, stone frame, gabled hood, slate cheeks. dir +1 east slope, -1 west slope
  function dormer(u, dir) {
    const vFace = dir > 0 ? -J + ov - 0.3 : -DR - ov + 0.3, y0 = yb + 0.3, y1 = yb + 2.45, w = 1.0, m = 0.3;
    const sgn = dir, F = new THREE.Matrix4().makeRotationY(dir > 0 ? 0 : Math.PI);
    const place = (g, key = 'stone', extra = null) => { const mm = new THREE.Matrix4().makeTranslation(u, 0, vFace).multiply(F); G.add(key, g, extra ? mm.multiply(extra) : mm); };
    const hole = archPts(-w / 2, w / 2, y0 + 0.55, y1 - 0.15), plate = rectPts(-(w / 2 + m), w / 2 + m, y0, y1);
    // frame ring: plate with the arched opening, 0.3 deep
    place(new THREE.ExtrudeGeometry(shapeOf(plate, [hole]), { depth: 0.3, bevelEnabled: false }), 'stone', new THREE.Matrix4().makeTranslation(0, 0, -0.15));
    place(revealGeo(hole, 0.3), 'stone', new THREE.Matrix4().makeTranslation(0, 0, -0.15));
    const gg = bboxUV(new THREE.ShapeGeometry(shapeOf(hole)), -w / 2, w / 2, y0 + 0.55, y1 - 0.15);
    place(gg, R() < 0.35 ? 'glassDLit' : 'glassD', new THREE.Matrix4().makeTranslation(0, 0, -0.22));
    place(new THREE.BoxGeometry(0.34, 0.5, 0.26).translate(0, y1 - 0.2, 0.0 + 0.14), 'stone');   // keystone
    // gable hood
    const hood = new THREE.Shape([V2(-(w / 2 + m + 0.12), 0), V2(w / 2 + m + 0.12, 0), V2(0, 0.62)]);
    place(new THREE.ExtrudeGeometry(hood, { depth: 0.32, bevelEnabled: false }), 'stone', new THREE.Matrix4().makeTranslation(0, y1, -0.14));
    place(new THREE.SphereGeometry(0.09, 6, 4).translate(0, y1 + 0.66, 0.0), 'stone');
    // slate cheeks, from the plate back to the slope
    const vTop = dir > 0 ? cen.v1 : cen.v0;
    for (const sd of [-1, 1]) { const x = sd * (w / 2 + m);
      const A = [u + x, y0, vFace - dir * 0.15], B = [u + x, y1, vFace - dir * 0.15], C = [u + x, y1, vTop + (dir > 0 ? 0 : 0)];
      G.add('slate', triGeo(A, B, C)); G.add('slate', triGeo(A, C, B)); }
  }
  for (const u of [-8.5, -6.6, -4.8, -0.85, 0.85, 4.8, 6.6, 8.5]) { dormer(u, 1); dormer(u, -1); }
  // round dormers (oculi) on the pavilion roofs
  function oculus(u, v, dir, axis = 'v') {
    const rot = axis === 'v' ? (dir > 0 ? 0 : Math.PI) : (dir > 0 ? Math.PI / 2 : -Math.PI / 2);
    const mm = new THREE.Matrix4().makeTranslation(u, yb + 0.95, v).multiply(new THREE.Matrix4().makeRotationY(rot));
    G.add('stone', new THREE.TorusGeometry(0.52, 0.13, 6, 16), mm.clone());
    G.add('stone', new THREE.BoxGeometry(1.5, 0.28, 0.5).translate(0, -0.95 + 0.14, 0), mm.clone());
    G.add('glassF', new THREE.CircleGeometry(0.48, 14).translate(0, 0, -0.02), mm.clone(), false);
    G.add('stone', new THREE.BoxGeometry(0.22, 0.22, 0.2).translate(0, 0.66, 0.0), mm.clone());
    for (const sd of [-1, 1]) G.add('slate', triGeo([sd * 0.7, -0.65, -0.3], [sd * 0.7, 0.62, -0.3], [sd * 0.7, 0.62, -0.9]), mm.clone());
  }
  for (const u of [-19.1, -13.8, 13.8, 19.1]) { oculus(u, 0.45 - 0.28, 1); oculus(u, -D - ov + 0.28, -1); }
  oculus(W + ov - 0.28, -D / 2, 1, 'u'); oculus(-W - ov + 0.28, -D / 2, -1, 'u');
  // chimneys: tall stacks in the blank pavilion bays, small ones on the central deck
  function stack(u0, u1, v0, v1, yTop, big) {
    G.box('brick', u0, yb - 0.1, v0, u1, yTop, v1);
    G.box('stone', u0 - 0.2, yTop - 0.02, v0 - 0.2, u1 + 0.2, yTop + 0.32, v1 + 0.2);
    if (big) {
      G.box('stone', u0 - 0.15, yb + 2.35, v0 - 0.15, u1 + 0.15, yb + 2.65, v1 + 0.15);   // corbel course
      for (let k = 0; k < 5; k++) { const uc = u0 + 0.5 + k * (u1 - u0 - 1.0) / 4; G.box('stone', uc - 0.2, yTop + 0.3, v0 - 0.2, uc + 0.2, yTop + 0.7, v0 + 0.2); G.box('stone', uc - 0.2, yTop + 0.3, v1 - 0.2, uc + 0.2, yTop + 0.7, v1 + 0.2); }
      for (let k = 0; k < 6; k++) { const uc = u0 + 0.45 + k * (u1 - u0 - 0.9) / 5; G.box('granite', uc - 0.07, yb + 0.5, v1 + 0.0, uc + 0.07, yb + 2.1, v1 + 0.04); }   // vertical flues
      G.box('stone', (u0 + u1) / 2 - 0.7, yb + 0.5, v1 - 0.0, (u0 + u1) / 2 + 0.7, yb + 1.6, v1 + 0.06);
    }
  }
  for (const sg of [1, -1]) stack(sg * 16.5 - 1.7, sg * 16.5 + 1.7, -2.5, 0.05, yb + 4.5, true);
  for (const sg of [1, -1]) for (const v of [-6.0, -12.8]) stack(sg * 5.3 - 0.55, sg * 5.3 + 0.55, v - 0.55, v + 0.55, cen.y + 1.7, false);

  // ---------------------------------------------------------------- entrance porch, platform and the two flights of the stair
  const PU = 2.8, VF = 1.7, PY = Y(H.P);
  const stoneBox = (u0, y0, v0, u1, y1, v1) => G.box('stone', u0, y0, v0, u1, y1, v1);
  stoneBox(-PU, baseY, -J, PU, PY - 0.12, 3.75);                                            // solid base of the platform
  stoneBox(-PU - 0.12, PY - 0.14, -J, PU + 0.12, PY, 3.87);                                 // landing slab with its nosing
  for (let k = -1; k <= 1; k++) G.add('panel', new THREE.PlaneGeometry(1.5, 2.2), new THREE.Matrix4().makeTranslation(k * 1.75, PY - 1.4, 3.77));
  for (const u of [-2.65, -0.875, 0.875, 2.65]) stoneBox(u - 0.14, baseY, 3.7, u + 0.14, PY - 0.14, 3.86);          // pilasters between the sunk panels
  stoneBox(-PU - 0.1, baseY, 3.7, PU + 0.1, Gc + 0.35, 3.9); stoneBox(-PU - 0.1, PY - 0.5, 3.7, PU + 0.1, PY - 0.14, 3.9);   // plinth and cap
  for (const sd of [-1, 1]) {                                                                // flights
    const N = 16, rise = H.P / N, tread = 0.25, w0 = 1.9, w1 = 3.75;
    for (let k = 0; k < N; k++) {
      const uA = sd * (PU + k * tread), uB = sd * (PU + (k + 1) * tread), top = PY - (k + 1) * rise;
      stoneBox(Math.min(uA, uB), baseY, w0, Math.max(uA, uB), top, w1);
    }
    // cheek walls (sloping), outer = front side with the balustrade, inner = plain
    const slope = (u) => PY - ((Math.abs(u) - PU) / (N * tread)) * H.P;
    for (const [v0, v1, hh] of [[w1 - 0.28, w1, 0.5], [w0, w0 + 0.22, 0.4]]) {
      const pts = [V2(PU, baseY), V2(PU + N * tread + 0.05, baseY), V2(PU + N * tread + 0.05, slope(sd * (PU + N * tread)) + hh), V2(PU, PY + hh)];
      const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: v1 - v0, bevelEnabled: false });
      G.add('stone', g, new THREE.Matrix4().makeBasis(new THREE.Vector3(sd, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, sd)).setPosition(0, 0, 0).multiply(new THREE.Matrix4().makeTranslation(0, 0, sd > 0 ? v0 : -v1)), true);
    }
  }
  // balustrades: turned balusters along the front of the platform and up the flights (instanced)
  const balu = lathe([[0, 0], [0.07, 0], [0.07, 0.05], [0.05, 0.08], [0.09, 0.28], [0.05, 0.52], [0.07, 0.58], [0.075, 0.62], [0, 0.62]].map(([r, y]) => [r, y * 0.75 / 0.62]), 6);
  const baluMats = [], railBoxes = [];
  const vF = 3.6;
  for (let u = -PU + 0.3; u <= PU - 0.25; u += 0.3) baluMats.push(new THREE.Matrix4().makeTranslation(u, PY, vF));
  G.box('stone', -PU - 0.05, PY + 0.72, vF - 0.1, PU + 0.05, PY + 0.88, vF + 0.1);
  G.box('stone', -PU - 0.05, PY, vF - 0.1, PU + 0.05, PY + 0.1, vF + 0.1);
  for (const sd of [-1, 1]) {
    const N = 16, tread = 0.25, rise = H.P / N, ang = Math.atan2(rise, tread);
    const nB = 14;
    for (let k = 0; k <= nB; k++) {
      const t = (k + 0.5) / (nB + 1), u = sd * (PU + 0.25 + t * (N * tread - 0.5)), y = PY - t * (N * tread - 0.5) * rise / tread - rise * 1.1 + 0.02;
      baluMats.push(new THREE.Matrix4().makeTranslation(u, y + 0.25, vF));
    }
    // sloping hand rail and base rail
    for (const dy of [0.12 + 0.25, 0.75 + 0.25 + 0.05]) {
      const len = Math.hypot(N * tread, H.P - rise * 1.1), mid = [sd * (PU + N * tread / 2 + 0.1), PY - (H.P - rise * 1.1) / 2 - rise * 0.1 + dy - 0.05];
      G.add('stone', new THREE.BoxGeometry(len, 0.14, 0.24), new THREE.Matrix4().makeTranslation(mid[0], mid[1], vF).multiply(new THREE.Matrix4().makeRotationZ(sd > 0 ? -ang : ang)), true);
    }
    // newels with urns: at the top (platform corner) and the foot
    for (const [uu, yy] of [[sd * (PU + 0.05), PY], [sd * (PU + N * tread + 0.12), Y(0.0)]]) {
      stoneBox(uu - 0.25, yy - 0.1, vF - 0.25, uu + 0.25, yy + 1.1, vF + 0.25);
      stoneBox(uu - 0.31, yy + 1.1, vF - 0.31, uu + 0.31, yy + 1.2, vF + 0.31);
      G.add('stone', lathe([[0, 0], [0.2, 0], [0.18, 0.1], [0.3, 0.28], [0.32, 0.4], [0.2, 0.55], [0.12, 0.62], [0.16, 0.7], [0, 0.7]], 10), new THREE.Matrix4().makeTranslation(uu, yy + 1.2, vF), true);
    }
  }
  // porch: block with an arched front opening and side openings, entablature, balcony
  const front = new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)).setPosition(-PU, 0, VF);
  const pf = shapeOf(rectPts(0, 2 * PU, PY, Y(8.05)), [archPts(1.15, 2 * PU - 1.15, PY, Y(7.9), 14)]);
  G.add('stone', new THREE.ExtrudeGeometry(pf, { depth: 1.15, bevelEnabled: false }), new THREE.Matrix4().multiplyMatrices(front, new THREE.Matrix4().makeTranslation(0, 0, -1.15)), true);
  for (const sd of [-1, 1]) {
    const side = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, sd < 0 ? 1 : -1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(sd, 0, 0)).setPosition(sd * PU, 0, sd < 0 ? -J : VF);
    // side wall with an arched opening, v -0.85..0.35
    const ps = shapeOf(rectPts(0, VF + J, PY, Y(8.05)), [archPts(sd < 0 ? 0.35 : VF + J - 1.55, sd < 0 ? 1.55 : VF + J - 0.35, PY, Y(6.3), 12)]);
    G.add('stone', new THREE.ExtrudeGeometry(ps, { depth: 0.5, bevelEnabled: false }), new THREE.Matrix4().multiplyMatrices(side, new THREE.Matrix4().makeTranslation(0, 0, sd < 0 ? 0 : -0.5)), true);
    // pier face panels
    G.add('panel', new THREE.PlaneGeometry(0.85, 2.6), new THREE.Matrix4().makeTranslation(sd * 2.12, PY + 1.6, VF + 0.01));
    G.box('stone', sd * 2.12 - 0.55, Y(6.6), VF - 0.0, sd * 2.12 + 0.55, Y(7.0), VF + 0.2);            // capital block
    G.box('stone', sd * 2.12 - 0.55, PY, VF, sd * 2.12 + 0.55, PY + 0.4, VF + 0.18);                   // plinth
  }
  stoneBox(-PU - 0.3, Y(8.05), -J, PU + 0.3, Y(8.5), VF + 0.4);                                           // entablature/balcony slab
  stoneBox(-PU - 0.4, Y(8.5), VF + 0.25, PU + 0.4, Y(8.62), VF + 0.45);
  const by = Y(8.5);
  for (let u = -PU + 0.1; u <= PU - 0.05; u += 0.28) baluMats.push(new THREE.Matrix4().makeTranslation(u, by + 0.1, VF + 0.35));
  for (const sd of [-1, 1]) for (let v = -0.6; v < VF + 0.2; v += 0.28) baluMats.push(new THREE.Matrix4().makeTranslation(sd * (PU + 0.2), by + 0.1, v));
  stoneBox(-PU - 0.45, by + 0.82, VF + 0.2, PU + 0.45, by + 0.97, VF + 0.5);
  for (const sd of [-1, 1]) { stoneBox(sd * (PU + 0.1) - 0.1, by + 0.82, -J, sd * (PU + 0.3) + 0.1, by + 0.97, VF + 0.5);
    for (const v of [-0.7, VF + 0.35]) { stoneBox(sd * (PU + 0.2) - 0.2, by + 0.1, v - 0.2, sd * (PU + 0.2) + 0.2, by + 0.95, v + 0.2);
      G.add('stone', lathe([[0, 0], [0.16, 0], [0.14, 0.1], [0.24, 0.26], [0.26, 0.36], [0.16, 0.5], [0.1, 0.56], [0.13, 0.62], [0, 0.62]], 10), new THREE.Matrix4().makeTranslation(sd * (PU + 0.2), by + 0.95, v), true); } }
  // doorway: nameplate, lantern inside the porch
  G.add('name', new THREE.PlaneGeometry(1.1, 0.28), new THREE.Matrix4().makeTranslation(0, Y(6.95), -J + 0.02));
  const globe = new THREE.SphereGeometry(0.22, 10, 8);

  // ---------------------------------------------------------------- downpipes, hedge, lamps
  for (const u of [-12.0, 12.0]) G.add('copper', new THREE.CylinderGeometry(0.06, 0.06, H.WT - 0.2, 6).translate(u, 0, 0), new THREE.Matrix4().makeTranslation(0, Y(H.WT / 2 - 0.1 + 0.0), 0.1));
  const hedge = (u0, u1) => G.add('plant', new THREE.BoxGeometry(u1 - u0, 0.55, 0.9), new THREE.Matrix4().makeTranslation((u0 + u1) / 2, Gc + 0.1, 0.55));
  hedge(-W + 0.3, -9.5); hedge(9.5, W - 0.3);

  // ---------------------------------------------------------------- assemble
  let tris = G.build(mats, root);
  const bm = baluMats; if (bm.length) { const im = instanced(balu, mats.stone, bm, 'southhall_balusters'); im.castShadow = true; im.receiveShadow = true; root.add(im); tris += bm.length * (balu.index ? balu.index.count : balu.attributes.position.count) / 3; }
  const lp = lampPost(3.0), lm = [-1, 1].map((sd) => new THREE.Matrix4().makeTranslation(sd * 7.4, Gc, 4.2));
  root.add(instanced(lp.post, mats.iron, lm, 'southhall_lamp_posts')); root.add(instanced(lp.glass, mats.lampGlass, lm, 'southhall_lamp_glass'));
  const gm = new THREE.Mesh(globe, mats.lampGlass); gm.position.set(0, Y(6.9), 0.4); root.add(gm);
  if (NIGHT || DUSK) {
    for (const sd of [-1, 1]) { const pl = new THREE.PointLight(0xffc477, NIGHT ? 9 : 4, 11, 1.6); pl.position.set(sd * 7.4, Gc + 3.1, 4.2); root.add(pl); }
    const pl = new THREE.PointLight(0xffe2b0, NIGHT ? 8 : 4, 9, 1.6); pl.position.set(0, Y(5.2), 0.8); root.add(pl);
  }
  root.updateMatrixWorld(true);
  const ms = Math.round(performance.now() - t0);
  window.__southhallInfo = { tris: Math.round(tris), Gc, baseY, ms, windows: wins.length };
  console.log('[south hall] triangles ~', Math.round(tris), 'windows', wins.length, 'Gc', Gc.toFixed(2), 'baseY', baseY.toFixed(2), 'ms', ms);
  // z-fighting: details lying exactly in the plane of the surface behind them are drawn over it (see ../trees/zbias.js)
  zbias(root, { southhall_panel: 1 });
  return root;
}
