// California Hall, UC Berkeley (John Galen Howard, 1905). Steel frame in concrete, walls of pale Raymond granite lined with brick, two storeys over a
// raised granite base, a low Spanish-tile hip roof carrying a copper-and-glass skylight deck with a ring of finials, a modillion/dentil cornice over a
// frieze of roundels, windows with cornice hoods on the ground floor, and the one main entrance in the middle of the long WEST front, up a flight of
// granite steps with iron rails. OSM way 24024512: a 62.9 x 22.7 m rectangle, grid-rotated 16.9 deg.
// Frame: local x = u runs along the west front (towards the south-south-east), z = v points WEST (out of the front), y absolute.
// Origin = the front door (OSM steps way 1362759266 starts there). Sources and rounds: opus/NOTES.md.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { clean, boxUV, instanced, lampPost, lathe } from '../doe/lib.js';
import { rng, envGradient, envNight } from '../doe/tex.js?v=2';
import { removeTreesAt } from '../trees/model.js';
import { graniteTex, trimTex, friezeTex, dentilTex, sashTex, doorTex, nameplateTex, tileTex, skylightTex } from './tex.js?v=2';
import { zbias } from '../trees/zbias.js';

// ------------------------------------------------------------------ frame
const P0 = [-234.97, 21.87], TH = -73.1125235772232 * Math.PI / 180, CS = Math.cos(TH), SN = Math.sin(TH);
const toW = (u, v) => [P0[0] + CS * u + SN * v, P0[1] - SN * u + CS * v];

// ------------------------------------------------------------------ plan
const U0 = -30.5, U1 = 32.4, V0 = -22.67, L = U1 - U0, D = -V0;
const OUT = [[U0, 0], [U1, 0], [U1, V0], [U0, V0]];       // edges: 0 west front, 1 south-ish end, 2 rear (east), 3 north-ish end
// heights above the first floor level F1
const H = { PL: 0.2, S1: 5.0, FR: 8.9, FR1: 9.6, CO: 10.5, RISE: 2.3, SKY: 1.15 };
const OV = 0.9, INS = 6.9;                                  // cornice overhang, roof inset (plateau)
export const footprint = [[U0 - 1.2, 1.2], [U1 + 1.2, 1.2], [U1 + 1.2, V0 - 1.2], [U0 - 1.2, V0 - 1.2]].map(([u, v]) => toW(u, v));
export const carveLayers = ['zone', 'props'];
export const carveAboveY = 30.9;     // the old block's foundation (ground_y 32.2, terrain 31 to 32.8 round it) goes too
// the old steps at the door stand on the 'site' layer; clear them (and any old props) where the new flight goes
export const carveRegions = [{ poly: [[-6.4, -0.4], [6.4, -0.4], [6.4, 7.0], [-6.4, 7.0]].map(([u, v]) => toW(u, v)), aboveY: 32.35, layers: ['zone', 'site', 'props'] },
  { poly: [[-5.0, V0 + 0.4], [5.0, V0 + 0.4], [5.0, V0 - 7.0], [-5.0, V0 - 7.0]].map(([u, v]) => toW(u, v)), aboveY: 32.35, layers: ['zone', 'props'] }];

// trunk bases (world x, z) of the trees that clipped the old building or reach the new walls; found by opus/probe (see NOTES.md)
export const KILL = [];
export function clearTrees(treesRoot) { return removeTreesAt(treesRoot, KILL); }

class Geo {
  constructor() { this.parts = new Map(); }
  add(key, g, m = null, uv = false) { const c = clean(g); if (m) c.applyMatrix4(m); if (uv) boxUV(c, 1); if (!this.parts.has(key)) this.parts.set(key, []); this.parts.get(key).push(c); }
  box(key, u0, y0, v0, u1, y1, v1) { this.add(key, new THREE.BoxGeometry(Math.abs(u1 - u0), Math.abs(y1 - y0), Math.abs(v1 - v0)), new THREE.Matrix4().makeTranslation((u0 + u1) / 2, (y0 + y1) / 2, (v0 + v1) / 2), true); }
  build(mats, group) {
    let tris = 0;
    for (const [k, list] of this.parts) {
      if (!mats[k]) { console.warn('calhall: no material', k); continue; }
      const g = mergeGeometries(list, false); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mats[k]); m.name = 'calhall_' + k; m.castShadow = !/^glass|^frieze|^dentil|^name|^door/.test(k); m.receiveShadow = true;
      if (!m.castShadow) m.userData.noShadow = true;
      group.add(m); tris += g.attributes.position.count / 3;
    }
    return tris;
  }
}
const V2 = (a, b) => new THREE.Vector2(a, b);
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
const quadGeo = (a, b, c, d, uvs) => {                  // a,b,c,d: [x,y,z] counter-clockwise from outside; uvs: 4 [u,v]
  const g = new THREE.BufferGeometry(), ix = [0, 1, 2, 0, 2, 3], pts = [a, b, c, d];
  g.setAttribute('position', new THREE.Float32BufferAttribute(ix.flatMap((i) => pts[i]), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(ix.flatMap((i) => uvs[i]), 2)); g.computeVertexNormals(); return g;
};
const T4 = new THREE.Matrix4();
const mT = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);

export async function build(THREE_, ctx) {
  const t0 = performance.now();
  const T = ctx.time || 'day', NIGHT = T === 'night', DUSK = T === 'dusk';
  const root = new THREE.Group(); root.name = 'calhall'; root.position.set(P0[0], 0, P0[1]); root.rotation.y = TH;
  const R = rng(1905), G = new Geo();
  const gnd = (u, v) => ctx.sampleGround(...toW(u, v));
  // the lawn level in front of the stair; the entrance floor stands 10 risers above it
  let Gc = (gnd(-5, 5.5) + gnd(5, 5.5) + gnd(-8, 4) + gnd(8, 4)) / 4; if (!(Gc > 30 && Gc < 36)) Gc = 32.1;
  const RISERS = 10, RISE = 0.165, TREAD = 0.3;
  const F1 = Gc + RISERS * RISE, Y = (h) => F1 + h;
  let low = 1e9; const perim = [];
  for (let u = U0; u <= U1; u += 2.5) perim.push([u, 0.4], [u, V0 - 0.4]); for (let v = V0; v <= 0; v += 2.5) perim.push([U0 - 0.4, v], [U1 + 0.4, v]);
  for (const [u, v] of perim) low = Math.min(low, gnd(u, v));
  const baseY = low - 0.5;

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const rep = (t, r) => { t.repeat.set(r, r); return t; };
  const sashMat = (o) => new THREE.MeshStandardMaterial({ roughness: 0.22, metalness: 0.25, envMap: env, envMapIntensity: 0.7, ...o });
  const litMat = (map, emap) => sashMat({ map, emissive: 0xffffff, emissiveMap: emap, emissiveIntensity: NIGHT ? 1.3 : DUSK ? 0.75 : 0 });
  const lampE = NIGHT ? 3.2 : DUSK ? 1.6 : 0.1;
  const frz = friezeTex(), dnt = dentilTex(); dnt.repeat.set(1 / 0.6, 1);
  const SW = { L: { cols: 2, rows: 4, aspect: 1.85 }, U: { cols: 2, rows: 3, aspect: 1.62 }, N: { cols: 1, rows: 4, aspect: 2.9 } };
  const mats = {
    granite: new THREE.MeshStandardMaterial({ map: rep(graniteTex(), 1 / 2.48), roughness: 0.93, side: THREE.DoubleSide }),
    trim: new THREE.MeshStandardMaterial({ map: rep(trimTex(), 0.5), roughness: 0.88, side: THREE.DoubleSide }),
    frieze: new THREE.MeshStandardMaterial({ map: frz, roughness: 0.9 }),
    dentil: new THREE.MeshStandardMaterial({ map: dnt, roughness: 0.9 }),
    tile: new THREE.MeshStandardMaterial({ map: rep(tileTex(), 1 / 3), roughness: 0.75, side: THREE.DoubleSide }),
    copper: new THREE.MeshStandardMaterial({ color: 0x6fa08a, roughness: 0.5, metalness: 0.45, envMap: env, envMapIntensity: 0.4, side: THREE.DoubleSide }),
    sky: new THREE.MeshStandardMaterial({ map: rep(skylightTex(), 1 / 1.6), roughness: 0.3, metalness: 0.15, envMap: env, envMapIntensity: 0.8, side: THREE.DoubleSide, emissive: 0xffd9a0, emissiveIntensity: NIGHT ? 0.35 : 0 }),
    iron: new THREE.MeshStandardMaterial({ color: 0x23282a, roughness: 0.5, metalness: 0.5, envMap: env, envMapIntensity: 0.4 }),
    vent: new THREE.MeshStandardMaterial({ color: 0x25282a, roughness: 0.7, metalness: 0.4 }),
    name: new THREE.MeshStandardMaterial({ map: nameplateTex(), roughness: 0.7 }),
    door: new THREE.MeshStandardMaterial({ map: doorTex(), roughness: 0.55 }),
    doorLit: litMat(doorTex({ lit: true }), doorTex({ lit: true })),
    lampGlass: new THREE.MeshStandardMaterial({ color: 0xf2e6c0, emissive: 0xffcf7a, emissiveIntensity: lampE, roughness: 0.3 }),
  };
  for (const k of ['L', 'U', 'N']) {
    const o = SW[k];
    mats['glass' + k] = sashMat({ map: sashTex({ ...o, seed: 3 + k.charCodeAt(0) }) });
    mats['glass' + k + 'Lit'] = litMat(sashTex({ ...o, seed: 5 + k.charCodeAt(0) }), sashTex({ ...o, lit: true }));
  }
  mats.doorLit.map = mats.doorLit.emissiveMap;

  // ---------------------------------------------------------------- walls from the four edges
  const segs = OUT.map((a, i) => { const b = OUT[(i + 1) % OUT.length], Ln = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / Ln, (b[1] - a[1]) / Ln];
    const F = new THREE.Matrix4().makeBasis(new THREE.Vector3(t[0], 0, t[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-t[1], 0, t[0])).setPosition(a[0], 0, a[1]);
    return { i, a, b, L: Ln, t, F, long: i % 2 === 0, S: (u, v) => (u - a[0]) * t[0] + (v - a[1]) * t[1] }; });
  const FM = (sg, s, y, z) => new THREE.Matrix4().multiplyMatrices(sg.F, mT(s, y, z));
  const boxF = (sg, key, s, y, z0, w, h, z1) => G.add(key, new THREE.BoxGeometry(w, h, z1 - z0), FM(sg, s, y, (z0 + z1) / 2), true);   // from z0 to z1 off the wall plane
  const bandAll = (sg, y0, y1, pr, key = 'trim') => { const ex = sg.long ? pr : 0; G.add(key, new THREE.BoxGeometry(sg.L + 2 * ex, y1 - y0, pr - 0.01), FM(sg, sg.L / 2, (y0 + y1) / 2, (pr + 0.01) / 2), true); };

  const DOORS = 1.9;                                        // clear width of the entrance doors
  const bays = {
    0: [-27.2, -22.2, -17.2, -12.2, -7.2, 7.2, 12.6, 18.0, 23.4, 28.8],
    2: [-27.2, -22.2, -17.2, -12.2, -7.2, 0, 7.2, 12.6, 18.0, 23.4, 28.8],
  };
  const endBays = [2.83, 8.5, 14.17, 19.83];
  let nWin = 0, nLit = 0;
  const lowerWin = (sg, s, hood) => win(sg, s, Y(1.15), Y(3.95), 1.5, 'L', hood);
  const upperWin = (sg, s) => win(sg, s, Y(6.35), Y(8.4), 1.2, 'U', false);
  const holesOf = new Map(segs.map((sg) => [sg.i, []]));
  function win(sg, s, y0, y1, w, kind, hood) {
    const s0 = s - w / 2, s1 = s + w / 2, pts = rectPts(s0, s1, y0, y1); holesOf.get(sg.i).push(pts);
    G.add('granite', revealGeo(pts, 0.28), sg.F);
    const lit = R() < 0.42; nWin++; if (lit) nLit++;
    G.add('glass' + kind + (lit ? 'Lit' : ''), new THREE.PlaneGeometry(w, y1 - y0), FM(sg, s, (y0 + y1) / 2, -0.28));
    // architrave ring, sill, and for the ground floor the cornice hood on two consoles
    const m = 0.15, ring = shapeOf(rectPts(s0 - m, s1 + m, y0 - 0.14, y1 + m), [pts]);
    G.add('trim', new THREE.ExtrudeGeometry(ring, { depth: 0.07, bevelEnabled: false }), mT(0, 0, 0.02).multiply(new THREE.Matrix4().identity()).premultiply(sg.F), true);
    boxF(sg, 'trim', s, y0 - 0.07, 0.01, w + 0.5, 0.14, 0.2);
    if (hood) {
      boxF(sg, 'trim', s, y1 + 0.38, 0.01, w + 0.62, 0.46, 0.24);                      // frieze block of the hood
      boxF(sg, 'trim', s, y1 + 0.67, 0.01, w + 0.96, 0.12, 0.38);                      // its cornice
      for (const sd of [-1, 1]) boxF(sg, 'trim', s + sd * (w / 2 + 0.27), y1 - 0.12, 0.01, 0.2, 0.62, 0.2);   // consoles
      G.add('frieze', new THREE.PlaneGeometry(w + 0.2, 0.3), FM(sg, s, y1 + 0.38, 0.275));
    }
  }
  // basement vents: small iron grilles low on the base under the ground-floor windows
  const vent = (sg, s) => { const g0 = Math.min(gnd(...[sg.a[0] + sg.t[0] * s, sg.a[1] + sg.t[1] * s])), y = Math.max(g0 + 0.25, F1 - 1.2); if (y + 0.34 < F1 - 0.4) G.add('vent', new THREE.PlaneGeometry(0.95, 0.34), FM(sg, s, y + 0.17, 0.03)); };

  segs.forEach((sg) => {
    const list = sg.i === 0 ? bays[0].map((u) => sg.S(u, 0)) : sg.i === 2 ? bays[2].map((u) => sg.S(u, V0)) : endBays;
    const hood = sg.i !== 2;
    for (const s of list) {
      if (sg.i === 2 && Math.abs(s - sg.S(0, V0)) < 0.01) {                                // the rear door in place of the middle ground-floor window
        upperWin(sg, s);
        const dp = rectPts(s - 0.8, s + 0.8, Y(0), Y(3.0)); holesOf.get(2).push(dp); G.add('granite', revealGeo(dp, 0.45), sg.F);
        G.add(NIGHT || DUSK ? 'doorLit' : 'door', new THREE.PlaneGeometry(1.6, 3.0), FM(sg, s, Y(1.5), -0.45));
        for (const sd of [-1, 1]) boxF(sg, 'trim', s + sd * 1.0, Y(1.6), 0.01, 0.4, 3.2, 0.26);
        boxF(sg, 'trim', s, Y(3.2), 0.01, 2.8, 0.4, 0.3); boxF(sg, 'trim', s, Y(3.5), 0.01, 3.2, 0.16, 0.42);
        continue;
      }
      lowerWin(sg, s, hood); upperWin(sg, s); vent(sg, s);
    }
    if (sg.i === 0) {                                                    // the entrance bay
      const s = sg.S(0, 0);
      for (const du of [-1.35, 0, 1.35]) { win(sg, s + du, Y(6.2), Y(8.4), 0.75, 'N', false); }
      boxF(sg, 'trim', s, Y(6.06), 0.01, 4.5, 0.14, 0.2);                // continuous sill under the three narrow lights
      const dpts = rectPts(s - DOORS / 2, s + DOORS / 2, Y(0), Y(3.5)); holesOf.get(0).push(dpts);
      G.add('granite', revealGeo(dpts, 0.55), sg.F);
      const lit = NIGHT || DUSK;
      G.add(lit ? 'doorLit' : 'door', new THREE.PlaneGeometry(DOORS, 3.5), FM(sg, s, Y(1.75), -0.55));
      // surround: jambs, lintel with the name, frieze and cornice
      for (const sd of [-1, 1]) { boxF(sg, 'trim', s + sd * (DOORS / 2 + 0.38), Y(2.0), 0.01, 0.76, 4.0, 0.34); boxF(sg, 'trim', s + sd * (DOORS / 2 + 0.38), Y(0.1), 0.01, 0.9, 0.2, 0.42); }
      boxF(sg, 'trim', s, Y(3.75), 0.01, DOORS + 1.52, 0.5, 0.34);
      G.add('name', new THREE.PlaneGeometry(2.0, 0.25), FM(sg, s, Y(3.75), 0.375));
      boxF(sg, 'trim', s, Y(4.2), 0.01, DOORS + 1.72, 0.4, 0.4);
      boxF(sg, 'trim', s, Y(4.5), 0.01, DOORS + 2.1, 0.2, 0.52);
      boxF(sg, 'trim', s, Y(4.67), 0.01, DOORS + 1.9, 0.14, 0.44);
      for (const sd of [-1, 1]) for (const dy of [0.45, 1.15]) G.add('frieze', new THREE.CircleGeometry(0.16, 10), FM(sg, s + sd * (DOORS / 2 + 0.38), Y(2.6 + dy), 0.375));   // roundels on the jambs
    }
    // wall plane with its openings; granite base below the first floor line
    const wallG = new THREE.ShapeGeometry(shapeOf(rectPts(0, sg.L, baseY, Y(H.CO)), holesOf.get(sg.i)));
    G.add('granite', wallG, sg.F);
    // plinth, string course, frieze, architrave, dentils and cornice on every face
    bandAll(sg, baseY, Y(-0.35), 0.12, 'granite');
    bandAll(sg, Y(-0.35), Y(-0.1), 0.2, 'trim');
    bandAll(sg, Y(H.S1 - 0.1), Y(H.S1 + 0.1), 0.1);
    bandAll(sg, Y(H.FR - 0.25), Y(H.FR), 0.1);                                 // architrave under the frieze
    G.add('frieze', (() => { const g = new THREE.PlaneGeometry(sg.L, H.FR1 - H.FR); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * sg.L / 1.1); return g; })(), FM(sg, sg.L / 2, Y((H.FR + H.FR1) / 2), 0.04));
    bandAll(sg, Y(H.FR1), Y(H.FR1 + 0.1), 0.18);                               // cap of the frieze
    { const ex = sg.long ? 0.28 : 0; G.add('dentil', new THREE.BoxGeometry(sg.L + 2 * ex, 0.24, 0.27), FM(sg, sg.L / 2, Y(H.FR1 + 0.22), 0.14), true); }
    bandAll(sg, Y(H.FR1 + 0.34), Y(H.FR1 + 0.6), 0.55);                       // ogee under the corona
    bandAll(sg, Y(H.FR1 + 0.6), Y(H.CO), OV);                                  // corona
    for (let s = 0.9; s < sg.L - 0.5; s += 1.15) boxF(sg, 'trim', s, Y(H.FR1 + 0.46), 0.02, 0.22, 0.24, 0.5);       // modillion blocks
  });

  // ---------------------------------------------------------------- roof: tile hip, copper curb, skylight, finials
  const yE = Y(H.CO), yP = yE + H.RISE;
  const ro = { u0: U0 - OV, u1: U1 + OV, v0: V0 - OV, v1: OV };
  const pl = { u0: ro.u0 + INS, u1: ro.u1 - INS, v0: ro.v0 + INS, v1: ro.v1 - INS };
  const S1 = Math.hypot(H.RISE, INS);
  const q = (a, b, c, d, Lm, key = 'tile', S = S1) => G.add(key, quadGeo(a, b, c, d, [[0, 0], [Lm, 0], [Lm, S], [0, S]]));
  q([ro.u1, yE, ro.v1], [ro.u0, yE, ro.v1], [pl.u0, yP, pl.v1], [pl.u1, yP, pl.v1], ro.u1 - ro.u0);       // west slope (faces +v)
  q([ro.u0, yE, ro.v0], [ro.u1, yE, ro.v0], [pl.u1, yP, pl.v0], [pl.u0, yP, pl.v0], ro.u1 - ro.u0);       // east slope
  q([ro.u1, yE, ro.v0], [ro.u1, yE, ro.v1], [pl.u1, yP, pl.v1], [pl.u1, yP, pl.v0], ro.v1 - ro.v0);       // south end
  q([ro.u0, yE, ro.v1], [ro.u0, yE, ro.v0], [pl.u0, yP, pl.v0], [pl.u0, yP, pl.v1], ro.v1 - ro.v0);       // north end
  // hip ridges: green copper rolls along the four diagonals
  for (const [a, b] of [[[ro.u0, ro.v1], [pl.u0, pl.v1]], [[ro.u1, ro.v1], [pl.u1, pl.v1]], [[ro.u0, ro.v0], [pl.u0, pl.v0]], [[ro.u1, ro.v0], [pl.u1, pl.v0]]]) {
    const dx = b[0] - a[0], dz = b[1] - a[1], dy = H.RISE, len = Math.hypot(dx, dy, dz);
    const mid = new THREE.Vector3((a[0] + b[0]) / 2, yE + dy / 2 + 0.05, (a[1] + b[1]) / 2), dir = new THREE.Vector3(dx, dy, dz).normalize();
    const qn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    G.add('copper', new THREE.BoxGeometry(0.24, 0.14, len), new THREE.Matrix4().compose(mid, qn, new THREE.Vector3(1, 1, 1)), true);
  }
  // curb round the plateau, the flat deck, and the skylight hip
  const CH = 0.5;
  const ring = (r, y0, y1, th, key = 'copper', out = 0) => {
    G.box(key, r.u0 - out, y0, r.v1 + out, r.u1 + out, y1, r.v1 + out - th); G.box(key, r.u0 - out, y0, r.v0 - out + th, r.u1 + out, y1, r.v0 - out);
    G.box(key, r.u1 + out - th, y0, r.v0 - out + th, r.u1 + out, y1, r.v1 + out - th); G.box(key, r.u0 - out, y0, r.v0 - out + th, r.u0 - out + th, y1, r.v1 + out - th);
  };
  ring(pl, yP - 0.1, yP + CH, 0.3, 'copper', 0.05);
  ring(pl, yP + CH, yP + CH + 0.08, 0.42, 'copper', 0.1);                    // coping
  G.add('copper', new THREE.PlaneGeometry(pl.u1 - pl.u0, pl.v1 - pl.v0).rotateX(-Math.PI / 2).translate((pl.u0 + pl.u1) / 2, yP + 0.2, (pl.v0 + pl.v1) / 2), null, true);
  const sb = { u0: pl.u0 + 0.7, u1: pl.u1 - 0.7, v0: pl.v0 + 0.7, v1: pl.v1 - 0.7 }, ST = 2.1, SH = H.SKY, st = { u0: sb.u0 + ST, u1: sb.u1 - ST, v0: sb.v0 + ST, v1: sb.v1 - ST }, yb = yP + 0.2, yt = yb + SH;
  ring(sb, yb, yb + 0.22, 0.3, 'copper');
  const Ss = Math.hypot(SH, ST), qs = (a, b, c, d, Lm) => G.add('sky', quadGeo(a, b, c, d, [[0, 0], [Lm, 0], [Lm, Ss], [0, Ss]]));
  qs([sb.u1, yb, sb.v1], [sb.u0, yb, sb.v1], [st.u0, yt, st.v1], [st.u1, yt, st.v1], sb.u1 - sb.u0);
  qs([sb.u0, yb, sb.v0], [sb.u1, yb, sb.v0], [st.u1, yt, st.v0], [st.u0, yt, st.v0], sb.u1 - sb.u0);
  qs([sb.u1, yb, sb.v0], [sb.u1, yb, sb.v1], [st.u1, yt, st.v1], [st.u1, yt, st.v0], sb.v1 - sb.v0);
  qs([sb.u0, yb, sb.v1], [sb.u0, yb, sb.v0], [st.u0, yt, st.v0], [st.u0, yt, st.v1], sb.v1 - sb.v0);
  G.add('sky', quadGeo([st.u0, yt, st.v1], [st.u1, yt, st.v1], [st.u1, yt, st.v0], [st.u0, yt, st.v0], [[0, 0], [st.u1 - st.u0, 0], [st.u1 - st.u0, st.v1 - st.v0], [0, st.v1 - st.v0]]));
  // glazing bars: copper ribs up the long slopes every 1.7 m, and along the ridge
  const ang = Math.atan2(SH, ST);
  for (let u = sb.u0 + 1.0; u < sb.u1 - 0.5; u += 1.7) for (const sd of [1, -1]) {
    const vm = sd > 0 ? (sb.v1 + st.v1) / 2 : (sb.v0 + st.v0) / 2;
    G.add('copper', new THREE.BoxGeometry(0.07, 0.07, Ss + 0.06), new THREE.Matrix4().makeTranslation(u, (yb + yt) / 2 + 0.04, vm).multiply(new THREE.Matrix4().makeRotationX(sd > 0 ? ang : -ang)), true);
  }
  G.box('copper', st.u0 - 0.05, yt, st.v0 - 0.05, st.u1 + 0.05, yt + 0.1, st.v0 + 0.1); G.box('copper', st.u0 - 0.05, yt, st.v1 - 0.1, st.u1 + 0.05, yt + 0.1, st.v1 + 0.05);
  // finials on the curb: a ring of small ones, bigger at the corners and at the middle of the long sides
  const fin = lathe([[0, 0], [0.09, 0], [0.09, 0.12], [0.05, 0.16], [0.11, 0.3], [0.11, 0.38], [0.04, 0.5], [0.05, 0.58], [0.02, 0.66], [0, 0.7]], 8);
  const bigFin = lathe([[0, 0], [0.16, 0], [0.16, 0.2], [0.09, 0.26], [0.2, 0.5], [0.2, 0.66], [0.07, 0.9], [0.08, 1.05], [0.03, 1.2], [0, 1.35]], 10);
  const finM = [], bigM = [], yc = yP + CH + 0.08;
  const edge = (a, b, n) => { for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; finM.push(mT(a[0] + (b[0] - a[0]) * t, yc, a[1] + (b[1] - a[1]) * t)); } };
  const c0 = pl.u0 - 0.1 + 0.2, c1 = pl.u1 + 0.1 - 0.2, d0 = pl.v0 - 0.1 + 0.2, d1 = pl.v1 + 0.1 - 0.2;
  edge([c0, d1], [c1, d1], 22); edge([c0, d0], [c1, d0], 22); edge([c0, d0], [c0, d1], 4); edge([c1, d0], [c1, d1], 4);
  for (const [u, v] of [[c0, d0], [c0, d1], [c1, d0], [c1, d1], [(c0 + c1) / 2, d1], [(c0 + c1) / 2, d0]]) bigM.push(mT(u, yc, v));

  // ---------------------------------------------------------------- entrance stairs: landing, risers, granite cheek walls, iron rails
  // frame of one stair: a = across (u), d = out from the wall; sgn +1 on the west front, -1 on the rear
  function stairAt(uc, vw, sgn, N, rise, Wd, LAND) {
    const SM = new THREE.Matrix4().makeTranslation(uc, 0, vw).multiply(sgn > 0 ? new THREE.Matrix4() : new THREE.Matrix4().makeRotationY(Math.PI));
    const A = (key, a0, y0, d0, a1, y1, d1) => G.add(key, new THREE.BoxGeometry(a1 - a0, y1 - y0, d1 - d0), SM.clone().multiply(mT((a0 + a1) / 2, (y0 + y1) / 2, (d0 + d1) / 2)), true);
    const ground = (a, d) => gnd(uc + sgn * a, vw + sgn * d);
    const NT = N - 1;                                                                                    // N risers, N-1 treads: the last riser drops to the ground
    const lowS = Math.min(ground(0, 2), ground(-1.2, LAND + NT * TREAD / 2), ground(1.2, LAND + NT * TREAD / 2), ground(0, LAND + NT * TREAD + 0.3), ground(-1.2, 1), ground(1.2, 1)) - 0.5;
    const vEnd = LAND + NT * TREAD, ck = 0.35;
    A('trim', -Wd + ck, lowS, 0.0, Wd - ck, F1, LAND);                                                 // landing block
    for (let k = 1; k <= NT; k++) A('trim', -Wd + ck, lowS, LAND + (k - 1) * TREAD, Wd - ck, F1 - k * rise, LAND + k * TREAD);
    const top = (d) => (d <= LAND ? F1 : F1 - (d - LAND) / TREAD * rise), hh = 0.55;
    const pts = [V2(0, lowS), V2(-(vEnd + 0.05), lowS), V2(-(vEnd + 0.05), top(vEnd) - rise + hh * 0.4), V2(-LAND, F1 + hh), V2(-0.02, F1 + hh)];
    for (const [a0, a1] of [[-Wd, -Wd + ck], [Wd - ck, Wd]]) {
      const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: a1 - a0, bevelEnabled: false });
      G.add('granite', g, SM.clone().multiply(new THREE.Matrix4().set(0, 0, 1, a0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 0, 1)), true);
    }
    const ang2 = Math.atan2(rise, TREAD), rl = Math.hypot(NT * TREAD, NT * rise), hr = 1.0;
    for (const sd of [-1, 1]) {
      const a = sd * (Wd - ck / 2);
      G.add('iron', new THREE.BoxGeometry(0.06, 0.06, LAND - 0.2), SM.clone().multiply(mT(a, F1 + hr, (LAND + 0.2) / 2)));
      G.add('iron', new THREE.BoxGeometry(0.06, 0.06, rl), SM.clone().multiply(mT(a, F1 + hr - NT * rise / 2, LAND + NT * TREAD / 2)).multiply(new THREE.Matrix4().makeRotationX(ang2)));
      for (const d of [0.35, 1.1, LAND, LAND + NT * TREAD * 0.33, LAND + NT * TREAD * 0.66, vEnd - 0.1]) {
        const yTop = top(d) + hr, yBase = top(d) + 0.54;
        G.add('iron', new THREE.CylinderGeometry(0.03, 0.03, yTop - yBase, 6), SM.clone().multiply(mT(a, (yTop + yBase) / 2, d)));
      }
    }
  }
  stairAt(0, 0, 1, RISERS, RISE, 1.75, 2.0);
  // rear door: the old base map already carried a stoop at the middle of the east face (u about 1) up to the same floor level
  const Gr = (gnd(0, V0 - 3.5) + gnd(-1.2, V0 - 3.0) + gnd(1.2, V0 - 3.0)) / 3, NR = Math.max(3, Math.round((F1 - Gr) / 0.17)), RR = (F1 - Gr) / NR;
  stairAt(0, V0, -1, NR, RR, 1.35, 1.5);
  // bronze-dark entry lamps either side of the stair, as in the photographs
  const lp = lampPost(3.3), lampAt = [[-4.0, 1.6], [4.0, 1.6]], lampMs = lampAt.map(([u, v]) => mT(u, gnd(u, v), v));

  // ---------------------------------------------------------------- assemble
  let tris = G.build(mats, root);
  const addI = (geo, mat, ms, name) => { const im = instanced(geo, mat, ms, name); im.castShadow = true; im.receiveShadow = true; root.add(im); tris += ms.length * (geo.index ? geo.index.count : geo.attributes.position.count) / 3; };
  addI(fin, mats.copper, finM, 'calhall_finials'); addI(bigFin, mats.copper, bigM, 'calhall_finials_big');
  addI(lp.post, mats.iron, lampMs, 'calhall_lamp_posts'); addI(lp.glass, mats.lampGlass, lampMs, 'calhall_lamp_glass');
  if (NIGHT || DUSK) {
    for (const [u, v] of lampAt) { const pl2 = new THREE.PointLight(0xffc477, NIGHT ? 8 : 4, 11, 1.6); pl2.position.set(u, gnd(u, v) + 3.4, v); root.add(pl2); }
    const sp = new THREE.PointLight(0xffe2b0, NIGHT ? 7 : 3.5, 9, 1.6); sp.position.set(0, F1 + 3.2, 2.0); root.add(sp);
  }
  root.updateMatrixWorld(true);
  const ms = Math.round(performance.now() - t0);
  root.userData.triangles = Math.round(tris);
  window.__calhallInfo = { tris: Math.round(tris), Gc, F1, baseY, ms, windows: nWin, lit: nLit };
  console.log('[calhall] triangles ~', Math.round(tris), 'windows', nWin, 'Gc', Gc.toFixed(2), 'F1', F1.toFixed(2), 'baseY', baseY.toFixed(2), 'ms', ms);
  // z-fighting: details lying exactly in the plane of the surface behind them are drawn over it (see ../trees/zbias.js)
  zbias(root, { calhall_trim: 1 });
  return root;
}
