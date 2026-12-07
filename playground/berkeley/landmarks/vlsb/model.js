// Valley Life Sciences Building (VLSB), UC Berkeley: George W. Kelham, 1930, reinforced concrete, Art Deco / Egyptian-Greek Moderne;
// the Life Sciences Addition (1990s) fills the middle with the glass-roofed atrium that holds the UCMP Tyrannosaurus rex cast and
// the Pteranodon. Hand-built "opus" model. Sources, rounds and what still differs: opus/NOTES.md.
// Frame: the campus grid (16.28 deg); u east along the south facade, v south, y = absolute height. Origin = NW corner (-441.2, 45.1).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { clean, boxUV, instanced, lampPost, bench, M } from '../doe/lib.js';
import { rng, envGradient, envNight } from '../doe/tex.js?v=2';
import * as T from './tex.js?v=2';
import { buildRex, buildPteranodon, spiralStair } from './rex.js';
import { zbias } from '../trees/zbias.js';

const P0 = [-441.2, 45.1], TH = Math.atan2(0.2803, 0.9596), CS = Math.cos(TH), SN = Math.sin(TH);
const toW = (u, v) => [P0[0] + CS * u + SN * v, P0[1] - SN * u + CS * v];
// OSM relation 94099 (outer 24024678), in the frame above
const OUT = [[0.2, 15.3], [0, 0], [9.9, 0], [45.6, -0.3], [54.5, -0.4], [95.8, -1.0], [107.1, -1.1], [107.3, 14.7], [125.6, 15.3], [125.9, 22.2], [128.4, 28.3], [128.4, 31.2], [129.9, 31.3], [130, 35.7], [129.8, 40.2], [128.5, 40.2], [128.5, 44.4], [126.3, 49.2], [126.2, 57.1], [107.6, 57.6], [107.9, 73], [95.1, 72.9], [59.9, 72.7], [53, 72.7], [48.6, 72.7], [11.1, 73], [0.7, 73.1], [0.6, 57.7], [-17.6, 57.8], [-17.6, 45], [-17.7, 41.9], [-18.2, 15.5]];
const HOLE = [[61.1, 25.6], [60.9, 40.9], [73.5, 41.2], [73.4, 52.2], [86.2, 52.4], [86.8, 13.1], [74.9, 12.8], [74.6, 25.9]];   // inner ring 32225280
export const footprint = OUT.map(([u, v]) => toW(u, v));
export const carveLayers = ['zone', 'props'];
export const carveAboveY = 20.8;
// the old map's paths and stairs under the new entrances, steps and the paved apron (site layer), above the local ground
const wp = (pts) => pts.map(([u, v]) => toW(u, v));
export const carveRegions = [
  { poly: wp([[-21, -4], [133, -4], [133, 77], [-21, 77]]), aboveY: 20.8, layers: ['zone', 'props'] },   // the old generic block overhangs the true outline
  { poly: wp([[34, 73], [72, 73], [72, 96], [34, 96]]), aboveY: 22.0, layers: ['site', 'props'] },
  { poly: wp([[42, -9], [66, -9], [66, 0], [42, 0]]), aboveY: 22.3, layers: ['site', 'props'] },
  { poly: wp([[-26, 28], [-17, 28], [-17, 46], [-26, 46]]), aboveY: 20.0, layers: ['site', 'props'] },
  { poly: wp([[-25, 14], [-16.5, 14], [-16.5, 36], [-25, 36]]), aboveY: 21.0, layers: ['zone', 'props'] },
  { poly: wp([[-26, 50], [4, 50], [4, 70], [-26, 70]]), aboveY: 21.3, layers: ['site'] },
  { poly: wp([[-26, 4], [4, 4], [4, 22], [-26, 22]]), aboveY: 21.3, layers: ['site'] },
  { poly: wp([[-28.8, -6], [-14, -6], [-14, 80], [-28.8, 80]]), aboveY: 15.5, layers: ['zone', 'props'] },   // old wall triangles (centroid ~19.7) of the pre-existing block
  { poly: wp([[-30, 8], [-12, 8], [-12, 64], [-30, 64]]), aboveY: 20.9, layers: ['site'] },
  { poly: wp([[-28.5, 14], [-16.5, 14], [-16.5, 36], [-28.5, 36]]), aboveY: 22.4, layers: ['zone', 'props'] },
  { poly: wp([[-28.5, 36], [-16.5, 36], [-16.5, 54], [-28.5, 54]]), aboveY: 21.6, layers: ['zone', 'props'] },
];

// -------------------------------------------------------------------------- the (u,v) -> ground helper and geometry collector
class Geo {
  constructor() { this.parts = new Map(); }
  add(key, g, m = null, uv = false) { const c = clean(g.clone ? g.clone() : g); if (m) c.applyMatrix4(m); if (uv) boxUV(c, 1); if (!this.parts.has(key)) this.parts.set(key, []); this.parts.get(key).push(c); }
  build(mats, group) {
    let tris = 0;
    for (const [k, list] of this.parts) {
      if (!mats[k]) { console.warn('vlsb: no material', k); continue; }
      const g = mergeGeometries(list, false); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mats[k]); m.name = 'vlsb_' + k; m.castShadow = !mats[k].transparent; m.receiveShadow = true;
      group.add(m); tris += g.attributes.position.count / 3;
    }
    return tris;
  }
}

export async function build(THREE_, ctx) {
  const t0 = performance.now();
  const TM = ctx.time || 'day', NIGHT = TM === 'night', DUSK = TM === 'dusk';
  const root = new THREE.Group(); root.name = 'vlsb_opus'; root.position.set(P0[0], 0, P0[1]); root.rotation.y = TH;
  const R_ = rng(1930), G = new Geo(), inst = {};
  const gnd = (u, v) => ctx.sampleGround(...toW(u, v));
  const addI = (k, m) => (inst[k] = inst[k] || []).push(m);
  const V3 = THREE.Vector3, M4 = THREE.Matrix4;
  const lampsAt = [], lights = [];

  // ---------------------------------------------------------------- levels
  const G_S = (gnd(50, 84) + gnd(56, 84)) / 2;
  const FL = +(G_S + 2.6).toFixed(2);             // main entrance floor (south facade)
  const Rf = FL + 22.0;                             // top of the main crown
  const FW = +(gnd(-24, 36) + 1.5).toFixed(2);       // Chan Shun wing floor: its own, lower level (steps up from the west path)
  const WT = FW + 11.6;                             // Chan Shun wing cornice top
  const gmin = (a, b, n = 12) => { let m = 1e9; for (let i = 0; i <= n; i++) { const t = i / n; m = Math.min(m, gnd(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)); } return m; };

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const tp = (name, s, color, o = {}) => { const t = ctx.texPair(name); for (const k of [t.albedo, t.normal]) { k.repeat.set(s, s); k.wrapS = k.wrapT = THREE.RepeatWrapping; } return new THREE.MeshStandardMaterial({ map: t.albedo, normalMap: t.normal, color, roughness: 0.88, ...o }); };
  const rep = (t, a, b) => { t.repeat.set(a, b); return t; };
  const flat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, ...o });
  const lit = (tex, e = NIGHT ? 1.25 : DUSK ? 0.7 : 0) => ({ emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: e });
  const tallDark = T.windowTex({ seed: 3 }), tallLit = T.windowTex({ lit: true, seed: 4 });
  const smDark = T.smallWindowTex({ seed: 5 }), smLit = T.smallWindowTex({ lit: true });
  const glassM = (map, emap, on) => new THREE.MeshStandardMaterial({ map, roughness: 0.22, metalness: 0.25, envMap: env, envMapIntensity: 0.55, ...(on ? { emissive: 0xffffff, emissiveMap: emap, emissiveIntensity: NIGHT ? 1.3 : DUSK ? 0.7 : 0 } : {}) });
  const glassRoofTex = T.gridGlassTex(); glassRoofTex.repeat.set(1 / 1.3, 1 / 1.3);
  const roofSlopeTex = T.gridGlassTex(); roofSlopeTex.repeat.set(1 / 1.3, 1 / 1.6);
  const latt = rep(T.latticeTex(), 2.3, 9.0);
  const plate = (txt, w = 2048, h = 160, o = {}) => new THREE.MeshStandardMaterial({ map: T.plateTex(txt, { w, h, ...o }), roughness: 0.8 });
  const mats = {
    wall: new THREE.MeshStandardMaterial({ map: rep(T.concreteTex(), 1 / 4, 1 / 4), roughness: 0.92 }),
    trim: new THREE.MeshStandardMaterial({ map: rep(T.concreteTex('#ebe8dc'), 1 / 4, 1 / 4), roughness: 0.88 }),
    plain: flat(0xd9d5c8), plainD: flat(0xdcd8cb, { side: THREE.DoubleSide }), reveal: flat(0xbdb9ab),
    courtWall: new THREE.MeshStandardMaterial({ map: rep(T.concreteTex('#e0c47c'), 1 / 4, 1 / 4), roughness: 0.92 }),
    flute: new THREE.MeshStandardMaterial({ map: T.fluteTex(), roughness: 0.9 }),
    cap: new THREE.MeshStandardMaterial({ map: T.capitalTex(), roughness: 0.9 }),
    frieze: new THREE.MeshStandardMaterial({ map: rep(T.friezeTex(), 0.5, 1), roughness: 0.9 }),
    dent: new THREE.MeshStandardMaterial({ map: rep(T.dentilTex(), 2, 2), roughness: 0.9 }),
    tall: glassM(tallDark, tallLit, false), tallLit: glassM(tallDark, tallLit, true),
    sm: glassM(smDark, smLit, false), smLit: glassM(smDark, smLit, true),
    lattice: new THREE.MeshStandardMaterial({ map: latt, roughness: 0.5, metalness: 0.4, envMap: env, envMapIntensity: 0.3 }),
    lobby: new THREE.MeshStandardMaterial({ color: 0xb89c6c, emissive: 0xffd48a, emissiveIntensity: NIGHT ? 1.2 : DUSK ? 0.6 : 0.04, roughness: 0.8 }),
    door: new THREE.MeshStandardMaterial({ color: 0x2c2b29, roughness: 0.45, metalness: 0.5, envMap: env, envMapIntensity: 0.4 }),
    black: new THREE.MeshStandardMaterial({ color: 0x1d1e20, roughness: 0.4, metalness: 0.5, envMap: env, envMapIntensity: 0.5 }),
    rail: new THREE.MeshStandardMaterial({ color: 0x7a5445, roughness: 0.45, metalness: 0.6, envMap: env, envMapIntensity: 0.4 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xb9bcbd, roughness: 0.3, metalness: 0.85, envMap: env, envMapIntensity: 0.8 }),
    step: tp('light_concrete', 1 / 3, 0xcfcabd), apron: new THREE.MeshStandardMaterial({ map: rep(T.apronTex(), 1 / 4, 1 / 4), roughness: 0.9 }),
    roof: tp('flat_gravel_roof', 1 / 4, 0xb7b4ac), metal: flat(0xa7acae, { metalness: 0.5, roughness: 0.5, envMap: env }),
    louvre: flat(0x4a4f52, { metalness: 0.3, roughness: 0.6 }),
    court: tp('plaza_paver', 1 / 4, 0xd9d4c6),
    pl_life: plate('THE LIFE SCIENCES', 2048, 160, { ornaments: true }), pl_zoo: plate('ZOOLOGY', 512, 128, { font: '600 84px Georgia,serif', ornaments: false }),
    pl_bot: plate('BOTANY', 512, 128, { font: '600 84px Georgia,serif', ornaments: false }), pl_bac: plate('BACTERIOLOGY', 1024, 128, { font: '600 84px Georgia,serif', ornaments: false }),
    pl_psy: plate('PSYCHOLOGY', 1024, 128, { font: '600 84px Georgia,serif', ornaments: false }), pl_chan: plate('CHAN SHUN AUDITORIUM', 1024, 96, { font: '600 50px Georgia,serif', ornaments: false }),
    pl_sign: new THREE.MeshStandardMaterial({ map: T.plateTex('VALLEY\nLIFE SCIENCES\nBUILDING'.replace(/\n/g, '  '), { w: 1024, h: 128, font: '600 48px Georgia,serif', ornaments: false, bg: '#26272a' }), roughness: 0.5 }),
    relief: new THREE.MeshStandardMaterial({ map: T.reliefTex(), roughness: 0.9 }),
    lampGlass: new THREE.MeshStandardMaterial({ color: 0xf2e6c0, emissive: 0xffcf7a, emissiveIntensity: NIGHT ? 3.2 : DUSK ? 1.6 : 0.12, roughness: 0.3 }),
    iron: new THREE.MeshStandardMaterial({ color: 0x2b2f2d, metalness: 0.5, roughness: 0.5, envMap: env, envMapIntensity: 0.4 }),
    // atrium
    floorI: new THREE.MeshStandardMaterial({ map: rep(T.floorTex(), 1 / 3, 1 / 3), roughness: 0.35, metalness: 0.05, envMap: env, envMapIntensity: 0.25 }),
    wood: new THREE.MeshStandardMaterial({ map: rep(T.woodPanelTex(), 1 / 3, 1 / 2), roughness: 0.6, emissive: 0x6a4a28, emissiveIntensity: NIGHT ? 0.5 : 0.18 }),
    white: new THREE.MeshStandardMaterial({ color: 0xf4f2ec, roughness: 0.6, emissive: 0xfff2d8, emissiveIntensity: NIGHT ? 0.32 : DUSK ? 0.15 : 0.1 }),
    ceilLight: new THREE.MeshStandardMaterial({ color: 0xfff6dd, emissive: 0xfff0c8, emissiveIntensity: NIGHT ? 3 : 1.2 }),
    bone: new THREE.MeshStandardMaterial({ color: 0xb48a58, roughness: 0.75, emissive: 0x3a2412, emissiveIntensity: NIGHT ? 0.55 : 0.22 }),
    tooth: new THREE.MeshStandardMaterial({ color: 0xe6d7b5, roughness: 0.5 }), dark: flat(0x1b1511),
    plinthM: new THREE.MeshStandardMaterial({ color: 0xc9a98a, roughness: 0.9 }),
    membrane: new THREE.MeshStandardMaterial({ color: 0x6b5238, roughness: 0.8, side: THREE.DoubleSide }),
    glassRoof: new THREE.MeshStandardMaterial({ map: roofSlopeTex, transparent: true, opacity: 1, roughness: 0.1, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false, envMap: env, envMapIntensity: 0.5 }),
    glassWall: new THREE.MeshStandardMaterial({ map: glassRoofTex, transparent: true, opacity: 1, roughness: 0.1, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false, envMap: env, envMapIntensity: 0.5 }),
    frameW: flat(0xf2f3f4, { roughness: 0.4 }),
  };
  mats.glassRoof.map.colorSpace = THREE.SRGBColorSpace;
  const SP = [0, 1, 2, 3].map((i) => new THREE.MeshStandardMaterial({ map: T.spandrelTex(i), roughness: 0.9 }));

  // ---------------------------------------------------------------- faces
  // A face runs a -> b (clockwise in plan, outward normal = left of travel); local frame: origin at b, x (= s) toward a, y up, z outward
  function mkFace(a, b) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), X = new V3(a[0] - b[0], 0, a[1] - b[1]).normalize(), Y = new V3(0, 1, 0), Z = new V3().crossVectors(X, Y);
    const F = new M4().makeBasis(X, Y, Z).setPosition(b[0], 0, b[1]);
    return { a, b, L, F, plan: (s, z = 0) => [b[0] + X.x * s + Z.x * z, b[1] + X.z * s + Z.z * z], yb: gmin(a, b) - 0.9 };
  }
  const FX = (f, x, y, z, sx = 1, sy = 1, sz = 1) => new M4().multiplyMatrices(f.F, new M4().makeTranslation(x, y, z).multiply(new M4().makeScale(sx, sy, sz)));
  const fbox = (f, key, s0, s1, y0, y1, z0, z1, uv = true) => G.add(key, new THREE.BoxGeometry(Math.abs(s1 - s0), y1 - y0, z1 - z0), FX(f, (s0 + s1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), uv);
  const fquad = (f, key, s0, s1, y0, y1, z, ur = 1, vr = 1, rot = 0) => {            // quad with its own UVs (0..ur, 0..vr)
    const g = new THREE.PlaneGeometry(s1 - s0, y1 - y0); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * ur, uv.getY(i) * vr);
    G.add(key, g, FX(f, (s0 + s1) / 2, (y0 + y1) / 2, z));
  };
  // wall with rectangular holes [s0, s1, y0, y1]
  function wallFace(f, yt, holes = [], yb = f.yb) {
    const sh = new THREE.Shape([new THREE.Vector2(0, yb), new THREE.Vector2(f.L, yb), new THREE.Vector2(f.L, yt), new THREE.Vector2(0, yt)]);
    for (const [s0, s1, y0, y1] of holes) sh.holes.push(new THREE.Path([new THREE.Vector2(s0, y0), new THREE.Vector2(s0, y1), new THREE.Vector2(s1, y1), new THREE.Vector2(s1, y0)]));
    G.add('wall', new THREE.ShapeGeometry(sh), f.F);
  }
  function reveals(f, s0, s1, y0, y1, d) {
    G.add('reveal', new THREE.PlaneGeometry(d, y1 - y0).rotateY(Math.PI / 2), FX(f, s0, (y0 + y1) / 2, -d / 2));
    G.add('reveal', new THREE.PlaneGeometry(d, y1 - y0).rotateY(-Math.PI / 2), FX(f, s1, (y0 + y1) / 2, -d / 2));
    G.add('reveal', new THREE.PlaneGeometry(s1 - s0, d).rotateX(Math.PI / 2), FX(f, (s0 + s1) / 2, y1, -d / 2));
    G.add('reveal', new THREE.PlaneGeometry(s1 - s0, d).rotateX(-Math.PI / 2), FX(f, (s0 + s1) / 2, y0, -d / 2));
  }
  const glazing = (f, key, s, y0, y1, w, z) => addI(key, FX(f, s, (y0 + y1) / 2, z, w, y1 - y0, 1));
  const pick = (a, b) => (R_() < 0.45 ? b : a);
  const palm = [];                                    // palmette cresting positions [matrix]
  const crest = (f, s, y, w = 1) => palm.push(FX(f, s, y, 0.28, w, w, w));
  // crown: attic cornice + parapet, dentil bed, cresting at the given s positions
  function crown(f, yTop, crestAt, withDentil = true) {
    fbox(f, 'trim', -0.25, f.L + 0.25, yTop - 1.0, yTop - 0.7, 0, 0.35);
    if (withDentil) fbox(f, 'dent', -0.3, f.L + 0.3, yTop - 0.7, yTop - 0.4, 0, 0.5);
    fbox(f, 'trim', -0.4, f.L + 0.4, yTop - 0.4, yTop + 0.05, 0, 0.62);
    fbox(f, 'trim', 0, f.L, yTop + 0.05, yTop + 0.42, 0.1, 0.4);
    for (const s of crestAt) crest(f, s, yTop + 0.42);
  }
  // entablature on the piered facades: frieze, dentil cornice, slab
  function entablature(f, y0) {
    fquad(f, 'frieze', 0, f.L, y0, y0 + 2.2, 0.03, f.L / 2.0, 1);
    fbox(f, 'trim', -0.2, f.L + 0.2, y0 + 2.2, y0 + 2.55, 0, 0.2);
    fbox(f, 'dent', -0.3, f.L + 0.3, y0 + 2.55, y0 + 3.05, 0, 0.45);
    fbox(f, 'trim', -0.45, f.L + 0.45, y0 + 3.05, y0 + 3.6, 0, 0.66);
  }

  // ---- the two long piered facades (south = main entrance, north = creek side)
  function mainFace(a, b, { n, label = true, stairsDepth = 1, name }) {
    const f = mkFace(a, b), p = f.L / n, c0 = (n - 1) / 2, PW = 1.7, ww = p - PW, yW0 = FL + 2.0, yW1 = FL + 12.9, yE = FL + 13.5, ATT0 = FL + 17.9, ATT1 = FL + 20.3;
    const isLat = (i) => Math.abs(i - c0) <= 1;
    const holes = [];
    for (let i = 0; i < n; i++) {
      const s = p * (i + 0.5);
      holes.push([s - ww / 2, s + ww / 2, isLat(i) ? FL : yW0, yW1]);
      holes.push([s - 0.95, s + 0.95, ATT0, ATT1]);
    }
    wallFace(f, Rf - 0.3, holes);
    const doorH = 3.5;
    for (let i = 0; i < n; i++) {
      const s = p * (i + 0.5), g = gnd(...f.plan(s, 1.0));
      // tall window or lattice bay
      if (isLat(i)) {
        reveals(f, s - ww / 2, s + ww / 2, FL, yW1, 0.5);
        addI('lattice', FX(f, s, (FL + doorH + yW1) / 2, -0.25, ww, yW1 - FL - doorH, 1));
        G.add('door', new THREE.BoxGeometry(ww, yW1 - FL - doorH, 0.05).translate(0, 0, 0), FX(f, s, (FL + doorH + yW1) / 2, -0.55));
        // doors and the lit lobby behind them
        const dz = -1.6;
        G.add('lobby', new THREE.PlaneGeometry(ww, doorH), FX(f, s, FL + doorH / 2, dz - 1.6));
        G.add('lobby', new THREE.PlaneGeometry(2.0, doorH).rotateY(Math.PI / 2), FX(f, s - ww / 2, FL + doorH / 2, dz));
        G.add('lobby', new THREE.PlaneGeometry(2.0, doorH).rotateY(-Math.PI / 2), FX(f, s + ww / 2, FL + doorH / 2, dz));
        G.add('lobby', new THREE.PlaneGeometry(ww, 3.2).rotateX(Math.PI / 2), FX(f, s, FL + doorH, dz));
        G.add('floorI', new THREE.PlaneGeometry(ww, 3.2).rotateX(-Math.PI / 2), FX(f, s, FL + 0.02, dz));
        for (const sx of [-1, 0, 1]) G.add('door', new THREE.BoxGeometry(0.07, doorH - 0.4, 0.07), FX(f, s + sx * ww / 3, FL + (doorH - 0.4) / 2, -0.45));
        G.add('door', new THREE.BoxGeometry(ww, 0.08, 0.07), FX(f, s, FL + doorH - 0.45, -0.45)); G.add('door', new THREE.BoxGeometry(ww, 0.08, 0.07), FX(f, s, FL + 1.1, -0.45));
        // canopy over the door
        G.add('black', new THREE.BoxGeometry(ww + 0.4, 0.34, 1.5), FX(f, s, FL + doorH + 0.25, 0.75));
        if (i === c0) G.add('pl_sign', new THREE.PlaneGeometry(ww - 0.2, 0.62), FX(f, s, FL + doorH + 0.26, 1.52));
      } else {
        reveals(f, s - ww / 2, s + ww / 2, yW0, yW1, 0.42);
        glazing(f, pick('tall', 'tallLit'), s, yW0, yW1, ww, -0.42);
        addI('sp' + (i % 4), FX(f, s, (FL + 0.05 + yW0) / 2 + 0.0, 0.03, ww + 0.9, yW0 - FL - 0.05, 1));
        // basement window
        if (g < FL - 1.2) glazing(f, 'sm', s, Math.max(g + 0.35, FL - 2.0), Math.max(g + 0.35, FL - 2.0) + 1.1, 1.1, 0.03);
      }
      // attic window with a stone surround
      reveals(f, s - 0.95, s + 0.95, ATT0, ATT1, 0.3);
      glazing(f, pick('sm', 'smLit'), s, ATT0, ATT1, 1.9, -0.3);
      for (const sx of [-1, 1]) fbox(f, 'trim', s + sx * 1.15 - 0.12, s + sx * 1.15 + 0.12, ATT0 - 0.1, ATT1 + 0.35, 0, 0.14);
      fbox(f, 'trim', s - 1.27, s + 1.27, ATT1 + 0.1, ATT1 + 0.35, 0, 0.17); fbox(f, 'trim', s - 1.15, s + 1.15, ATT0 - 0.18, ATT0 - 0.04, 0, 0.18);
    }
    // piers with capitals (flutes on the front)
    const nP = n + 1;
    for (let i = 0; i < nP; i++) {
      const s = p * i, w = i === 0 || i === n ? PW / 2 : PW, off = i === 0 ? w / 2 : i === n ? -w / 2 : 0, yBase = FL - 0.1;
      addI('pier', FX(f, s + off, (yBase + yW1) / 2 + 0.0, 0.22, w, yW1 - yBase, 0.44));
      addI('pierF', FX(f, s + off, (yBase + yW1) / 2, 0.445, w - 0.06, yW1 - yBase, 1));
      addI('capB', FX(f, s + off, yW1 + 0.3, 0.3, w + 0.22, 0.6, 0.6));
      addI('capF', FX(f, s + off, yW1 + 0.3, 0.61, w + 0.18, 0.58, 1));
      crest(f, s, Rf + 0.42);
    }
    fbox(f, 'trim', -0.1, f.L + 0.1, FL - 0.25, FL + 0.08, 0, 0.3);    // water table
    fbox(f, 'trim', -0.05, f.L + 0.05, yW1 + 0.6, yE + 0.0, 0, 0.12);
    entablature(f, yE);
    fbox(f, 'dent', -0.1, f.L + 0.1, ATT1 + 0.55, ATT1 + 0.85, 0, 0.1);   // mini dentils under the crown
    crown(f, Rf, []);
    if (label) {                                                          // THE LIFE SCIENCES
      G.add('pl_life', new THREE.PlaneGeometry(14.2, 1.1), FX(f, f.L / 2, yE + 1.1, 0.045));
      for (const sx of [-1, 1]) fbox(f, 'trim', f.L / 2 + sx * 7.6 - 0.12, f.L / 2 + sx * 7.6 + 0.12, yE + 0.85, yE + 1.35, 0, 0.1);
    }
    // stairs: landing, steps, cheek walls, rails (outside the central three door bays)
    const sC = f.L / 2, wS = 3 * p - PW + 0.2;
    stairs(f, sC, wS, stairsDepth, name);
    return f;
  }

  // flight of steps in front of a face, centred on s = sc, width w: landing 2.4 m then steps at 0.4 m treads
  function stairs(f, sc, w, big, name) {
    const landD = 2.6, T_ = 0.4;
    let gOut = gnd(...f.plan(sc, landD + 5)), n = 8, sb = 0;
    for (let it = 0; it < 4; it++) { n = Math.max(2, Math.round((FL - gOut) / 0.17)); gOut = gnd(...f.plan(sc, landD + n * T_ + 0.8)); }
    const r = (FL - gOut) / n; n = Math.max(2, Math.round((FL - gOut) / 0.17)); const rr = (FL - gOut) / n;
    sb = Math.min(gmin(f.plan(sc - w / 2, 0.5), f.plan(sc - w / 2, landD + n * T_)), gOut) - 0.6;
    for (let k = 0; k <= n; k++) {
      const top = FL - k * rr, z1 = landD + (k) * T_;
      fbox(f, 'step', sc - w / 2, sc + w / 2, sb, top, 0.2, z1 + (k === 0 ? 0 : 0), true);
    }
    const zEnd = landD + n * T_;
    // cheek walls, stepped down with the flight
    for (const sd of [-1, 1]) {
      const sx0 = sd < 0 ? sc - w / 2 - 1.3 : sc + w / 2, sx1 = sd < 0 ? sc - w / 2 : sc + w / 2 + 1.3;
      const pr = [[0.2, sb], [zEnd + 0.3, sb], [zEnd + 0.3, gOut + 0.95], [landD + 0.8, FL + 0.95], [0.2, FL + 0.95]];
      const sh = new THREE.Shape(pr.map(([z, y]) => new THREE.Vector2(z, y)));
      const eg = new THREE.ExtrudeGeometry(sh, { depth: sx1 - sx0, bevelEnabled: false });       // x = z (outward), y = y, extruded along +z (-> s)
      const mm = new M4().makeBasis(new V3(0, 0, 1), new V3(0, 1, 0), new V3(-1, 0, 0)).setPosition(sx1, 0, 0);
      G.add('step', eg, new M4().multiplyMatrices(f.F, mm), true);
      // coping
    }
    // handrails: two centre rails dividing the flight into three lanes, outer rails on the cheek walls
    const rail = (s) => {
      const p0 = new V3(s, FL + 1.0, landD), p1 = new V3(s, gOut + 1.0, zEnd), d = p1.clone().sub(p0);
      const q = new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d.clone().normalize());
      G.add('rail', new THREE.CylinderGeometry(0.03, 0.03, d.length(), 6), new M4().multiplyMatrices(f.F, new M4().compose(p0.clone().add(p1).multiplyScalar(0.5), q, new V3(1, 1, 1))));
      for (let t = 0; t <= 1.001; t += 1 / 6) { const pp = p0.clone().lerp(p1, t); G.add('rail', new THREE.CylinderGeometry(0.022, 0.022, 1.0, 5), FX(f, pp.x, pp.y - 0.5, pp.z)); }
    };
    for (const s of [sc - w / 6 - 0.15, sc + w / 6 + 0.15]) { rail(s); addI('bollard', FX(f, s, gOut + 0.5, zEnd + 0.1, 0.34, 1, 0.34)); }
    lampsAt.push([...f.plan(sc - w / 2 - 3.2, zEnd + 3.5), gOut]);
    lampsAt.push([...f.plan(sc + w / 2 + 3.2, zEnd + 3.5), gOut]);
    // paved apron: half-ellipse of concrete at the foot of the steps
    if (big) {
      const rx = 15.5, rz = 8.0, y = gOut + 0.04, sh = new THREE.Shape();
      sh.moveTo(sc - rx, 0); for (let a = 0; a <= Math.PI + 0.001; a += Math.PI / 32) sh.lineTo(sc - rx * Math.cos(a), -Math.sin(a) * rz); sh.lineTo(sc - rx, 0);
      const gg = new THREE.ExtrudeGeometry(sh, { depth: 0.6, bevelEnabled: false }).rotateX(-Math.PI / 2);   // shape y -> -z (so negative y = outward), depth -> up
      gg.translate(0, -0.56, zEnd - 0.4);
      G.add('apron', gg, new M4().multiplyMatrices(f.F, new M4().makeTranslation(0, y, 0)), true);
      for (const sd of [-1, 1]) {                                                           // concrete benches on the apron's ends
        fbox(f, 'step', sc + sd * 11 - 1.4, sc + sd * 11 + 1.4, y, y + 0.5, zEnd + 1.2, zEnd + 2.0);
        fbox(f, 'step', sc + sd * 8.3 - 1.0, sc + sd * 8.3 + 1.0, y, y + 0.45, zEnd + 3.8, zEnd + 4.6);
      }
    }
  }

  // ---- pavilions (blank corner blocks with name plates), generic punched faces, the Chan Shun wing
  function pavFace(a, b, { plateKey, top = Rf + 1.0, windows = true, relief = true, stub = 0 }) {
    const f = mkFace(a, b), L = f.L, holes = [];
    const wins = [];
    if (windows && L > 6) for (let k = 0; k < (L > 12 ? 3 : 2); k++) { const s = L * (k + 0.5) / (L > 12 ? 3 : 2); wins.push(s); holes.push([s - 0.8, s + 0.8, FL + 2.4, FL + 11.8]); }
    wallFace(f, top - 0.3, holes);
    for (const s of wins) { reveals(f, s - 0.8, s + 0.8, FL + 2.4, FL + 11.8, 0.4); glazing(f, 'tall', s, FL + 2.4, FL + 11.8, 1.6, -0.4); fbox(f, 'trim', s - 1.0, s - 0.8, FL + 2.3, FL + 12.0, 0, 0.1); fbox(f, 'trim', s + 0.8, s + 1.0, FL + 2.3, FL + 12.0, 0, 0.1); }
    fbox(f, 'trim', -0.05, L + 0.05, FL - 0.25, FL + 0.1, 0, 0.3);
    fbox(f, 'trim', 0, L, FL + 12.3, FL + 12.7, 0, 0.35);
    // two corner pilasters
    for (const s of [0.45, L - 0.45]) fbox(f, 'trim', s - 0.45, s + 0.45, FL + 0.1, top - 0.5, 0, 0.2);
    // name plate high on the wall, relief panels (griffins) at the ends
    if (plateKey) { const pw = Math.min(L - 3, plateKey === 'pl_bac' ? 8 : 5.5); G.add(plateKey, new THREE.PlaneGeometry(pw, pw * (plateKey === 'pl_bac' ? 0.125 : 0.25)), FX(f, L / 2, FL + 14.7, 0.02)); }
    if (relief && L > 6) for (const s of [2.3, L - 2.3]) G.add('relief', new THREE.PlaneGeometry(1.5, 1.5), FX(f, s, FL + 16.3, 0.03));
    fbox(f, 'trim', -0.3, L + 0.3, top - 1.3, top - 0.9, 0, 0.45); fbox(f, 'dent', -0.3, L + 0.3, top - 0.9, top - 0.6, 0, 0.45); fbox(f, 'trim', -0.4, L + 0.4, top - 0.6, top, 0, 0.62);
    for (let s = 1.2; s < L - 0.5; s += 2.2) crest(f, s, top, 0.9);
    return f;
  }
  // generic punched-window face (east wing, side returns)
  function genFace(a, b, { top = Rf, fl = FL, rows = [FL + 1.6, FL + 6.7, FL + 11.8, FL + 16.9], pitch = 3.6, wh = 2.9, ww = 1.9 } = {}) {
    const f = mkFace(a, b), L = f.L, holes = [];
    const n = Math.max(0, Math.floor((L - 1.6) / pitch)), s0 = L / 2 - (n - 1) / 2 * pitch;
    for (const y0 of rows) for (let i = 0; i < n; i++) { const s = s0 + i * pitch, y1 = Math.min(y0 + wh, top - 1.5); if (y1 - y0 < 1.2) continue; if (gnd(...f.plan(s, 1)) > y0 + 0.3) continue; holes.push([s - ww / 2, s + ww / 2, y0, y1]); reveals(f, s - ww / 2, s + ww / 2, y0, y1, 0.3); glazing(f, pick('sm', 'smLit'), s, y0, y1, ww, -0.3); fbox(f, 'trim', s - ww / 2 - 0.1, s + ww / 2 + 0.1, y0 - 0.14, y0, 0, 0.18); }
    wallFace(f, top - 0.3, holes);
    fbox(f, 'trim', -0.05, L + 0.05, fl - 0.25, fl + 0.1, 0, 0.3);
    crown(f, top, L > 8 ? Array.from({ length: Math.floor(L / 4) + 1 }, (_, i) => i * (L / Math.floor(L / 4))) : []);
    return f;
  }

  // ---------------------------------------------------------------- the main faces
  const south = mainFace([95.1, 72.9], [11.1, 73.0], { n: 21, stairsDepth: 1, name: 'S' });
  const north = mainFace([9.9, 0.0], [95.8, -1.0], { n: 21, label: true, stairsDepth: 0, name: 'N' });
  // pavilions
  pavFace([0.2, 15.3], [0, 0], { plateKey: 'pl_zoo' });
  pavFace([0, 0], [9.9, 0], { plateKey: null, relief: false });
  pavFace([95.8, -1.0], [107.1, -1.1], { plateKey: 'pl_psy' });
  pavFace([107.1, -1.1], [107.3, 14.7], { plateKey: 'pl_psy' });
  pavFace([107.6, 57.6], [107.9, 73], { plateKey: 'pl_bac' });
  pavFace([107.9, 73], [95.1, 72.9], { plateKey: 'pl_bac' });
  pavFace([11.1, 73], [0.7, 73.1], { plateKey: null, relief: false });
  pavFace([0.7, 73.1], [0.6, 57.7], { plateKey: 'pl_bot' });
  // east wing
  const EW = [[107.3, 14.7], [125.6, 15.3], [125.9, 22.2], [128.4, 28.3], [128.4, 31.2], [129.9, 31.3], [130, 35.7], [129.8, 40.2], [128.5, 40.2], [128.5, 44.4], [126.3, 49.2], [126.2, 57.1], [107.6, 57.6]];
  for (let i = 0; i < EW.length - 1; i++) genFace(EW[i], EW[i + 1]);
  // west wing: Chan Shun Auditorium
  const wing = [[-17.6, 57.8], [-18.2, 15.5]];
  {
    const f = mkFace(wing[0], wing[1]), L = f.L, sP = L / 2, holes = [];
    const wy0 = FW + 2.3, wy1 = FW + 9.9;
    const ws = []; for (const c of [4.6, 9.8, 15.0]) { ws.push(c, L - c); }
    // portico bay is centred at sP; windows either side
    const wsel = ws.filter((s) => Math.abs(s - sP) > 8);
    const centres = []; for (let k = 0; k < 3; k++) { centres.push(3.6 + k * 4.7, L - 3.6 - k * 4.7); }
    for (const s of centres) holes.push([s - 1.5, s + 1.5, wy0, wy1]);
    wallFace(f, WT - 0.3, holes);
    for (const s of centres) {
      reveals(f, s - 1.5, s + 1.5, wy0, wy1, 0.4); glazing(f, pick('tall', 'tallLit'), s, wy0, wy1, 3.0, -0.4);
      fbox(f, 'trim', s - 1.7, s - 1.5, wy0 - 0.1, wy1 + 0.3, 0, 0.1); fbox(f, 'trim', s + 1.5, s + 1.7, wy0 - 0.1, wy1 + 0.3, 0, 0.1); fbox(f, 'trim', s - 1.7, s + 1.7, wy1 + 0.1, wy1 + 0.35, 0, 0.14);
      fbox(f, 'trim', s - 2.0, s - 1.8, FW + 0.2, WT - 1.5, 0, 0.12); fbox(f, 'trim', s + 1.8, s + 2.0, FW + 0.2, WT - 1.5, 0, 0.12);
      G.add('relief', new THREE.PlaneGeometry(1.0, 1.0), FX(f, s, FW + 1.1, 0.03));
    }
    fbox(f, 'trim', -0.05, L + 0.05, FW - 0.25, FW + 0.1, 0, 0.3);
    // portico: projecting block 11 m wide with two fluted columns in antis, lattice doorway, pediment, steps
    const pw = 11.2, pd = 2.9, s0 = sP - pw / 2, s1 = sP + pw / 2, PT = WT + 2.6;
    fbox(f, 'wall', s0, s0 + 2.6, f.yb, PT, 0, pd); fbox(f, 'wall', s1 - 2.6, s1, f.yb, PT, 0, pd);
    for (const sd of [-1, 1]) { fbox(f, 'trim', sP + sd * 4.3 - 1.3, sP + sd * 4.3 + 1.3, FW - 0.4, FW + 0.2, 0.3, pd + 0.25); }
    fbox(f, 'trim', s0 + 2.6, s1 - 2.6, FW + 8.6, PT, 0, pd);                           // lintel block with the name
    G.add('pl_chan', new THREE.PlaneGeometry(5.0, 0.5), FX(f, sP, FW + 9.05, pd + 0.02));
    for (const sd of [-1, 1]) {
      const cs = sP + sd * 2.45; G.add('trim', new THREE.CylinderGeometry(0.62, 0.66, 8.3, 14), FX(f, cs, FW + 4.15 + 0.1, pd - 0.55)); addI('capB', FX(f, cs, FW + 8.6, pd - 0.55, 1.5, 0.4, 1.5));
      G.add('trim', new THREE.CylinderGeometry(0.78, 0.78, 0.35, 14), FX(f, cs, FW + 0.18, pd - 0.55));
      for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; G.add('reveal', new THREE.BoxGeometry(0.06, 7.6, 0.06), FX(f, cs + Math.cos(a) * 0.64, FW + 4.2, pd - 0.55 + Math.sin(a) * 0.64)); }
    }
    addI('lattice', FX(f, sP, FW + 6.0, 0.4, 3.7, 5.6, 1));
    G.add('lobby', new THREE.PlaneGeometry(3.7, 3.2), FX(f, sP, FW + 1.6, -1.2)); G.add('door', new THREE.BoxGeometry(3.7, 3.2, 0.08), FX(f, sP, FW + 1.6, 0.2));
    glazing(f, NIGHT ? 'tallLit' : 'tall', sP, FW + 0.1, FW + 3.1, 3.4, 0.28);
    fbox(f, 'trim', s0 - 0.4, s1 + 0.4, PT, PT + 0.45, -0.1, pd + 0.5);
    // pediment (low triangle) with the winged disc relief
    const tri = new THREE.Shape([new THREE.Vector2(-pw / 2 - 0.3, 0), new THREE.Vector2(pw / 2 + 0.3, 0), new THREE.Vector2(0, 1.2)]);
    G.add('trim', new THREE.ExtrudeGeometry(tri, { depth: pd + 0.3, bevelEnabled: false }), new M4().multiplyMatrices(f.F, new M4().makeTranslation(sP, PT + 0.45, -0.1)));
    G.add('relief', new THREE.PlaneGeometry(2.4, 1.0), FX(f, sP, PT + 0.75, pd + 0.4));
    // steps (13 risers) and rails
    { const gO = gnd(...f.plan(sP, pd + 6)); const nS = Math.max(3, Math.round((FW - gO) / 0.17)), rS = (FW - gO) / nS, sb = gO - 0.5;
      for (let k = 0; k <= nS; k++) fbox(f, 'step', sP - 2.8, sP + 2.8, sb, FW - k * rS, 0.2, pd + 0.3 + k * 0.38);
      fbox(f, 'step', sP - 4.0, sP - 2.8, sb, FW + 0.9, 0.2, pd + 0.3 + nS * 0.38 * 0.5); fbox(f, 'step', sP + 2.8, sP + 4.0, sb, FW + 0.9, 0.2, pd + 0.3 + nS * 0.38 * 0.5);
      for (const sd of [-1, 1]) G.add('rail', new THREE.CylinderGeometry(0.03, 0.03, Math.hypot(nS * 0.38, FW - gO), 6), FX(f, sP + sd * 0.9, (FW + gO) / 2 + 1.0, pd + 0.3 + nS * 0.19).multiply(new M4().makeRotationX(Math.atan2(nS * 0.38, FW - gO))));
    }
    crown(f, WT, Array.from({ length: 9 }, (_, i) => 2 + i * (L - 4) / 8).filter((s) => Math.abs(s - sP) > pw / 2 + 0.5));
    // the arched-window storey of the main block rises behind the wing roof
    const fb = mkFace([0.1, 57.7], [0.1, 15.4]);
    {
      const Lb = fb.L, hh = []; const n = 13, pit = Lb / n;
      wallFace(fb, Rf - 0.3, [], WT - 0.6);
      for (let i = 0; i < n; i++) {
        const s = pit * (i + 0.5), y0 = WT + 1.6, y1 = Rf - 3.5, w = 1.5;
        G.add('reveal', new THREE.PlaneGeometry(w, y1 - y0 + 0.2), FX(fb, s, (y0 + y1) / 2, 0.02));
        const hh = y1 - y0 - w / 2, sh = new THREE.Shape(); sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(w / 2, hh); sh.absarc(0, hh, w / 2, 0, Math.PI, false); sh.lineTo(-w / 2, 0);
        const ag = new THREE.ShapeGeometry(sh), au = ag.attributes.uv, ap = ag.attributes.position; for (let q = 0; q < au.count; q++) au.setXY(q, ap.getX(q) / w + 0.5, ap.getY(q) / (hh + w / 2));
        G.add('sm', ag, FX(fb, s, y0, 0.04));
        fbox(fb, 'trim', s - w / 2 - 0.15, s - w / 2, y0 - 0.1, y1 - 0.2, 0, 0.12); fbox(fb, 'trim', s + w / 2, s + w / 2 + 0.15, y0 - 0.1, y1 - 0.2, 0, 0.12);
      }
      crown(fb, Rf, Array.from({ length: 14 }, (_, i) => i * Lb / 13), true);
    }
    // wing north / south returns, roof
    genFace([-18.2, 15.5], [0.2, 15.3], { top: WT, fl: FW, rows: [FW + 1.8, FW + 6.4], wh: 3.2 });
    genFace([0.6, 57.7], [-17.6, 57.8], { top: WT, fl: FW, rows: [FW + 1.8, FW + 6.4], wh: 3.2 });
  }

  // ---------------------------------------------------------------- courtyard (the hole): walls, floor
  const holeCCW = (() => { let a = 0; for (let i = 0; i < HOLE.length; i++) { const [x0, y0] = HOLE[i], [x1, y1] = HOLE[(i + 1) % HOLE.length]; a += x0 * y1 - x1 * y0; } return a; })();
  const HW = holeCCW < 0 ? HOLE : HOLE.slice().reverse();
  const CF = FL - 0.25;
  for (let i = 0; i < HW.length; i++) {
    const a = HW[i], b = HW[(i + 1) % HW.length];
    const f = mkFace(a, b), L = f.L;
    if (L < 1) continue;
    const isAtr = (a[0] < 75 && b[0] < 75 && Math.max(a[1], b[1]) < 42 && Math.min(a[1], b[1]) > 25) && !(Math.abs(a[0] - b[0]) < 1.5 && a[0] > 70);   // the atrium notch walls (the east side is open)
    const holes = [], wins = [];
    if (!isAtr && L > 4) { const pitch = 3.4, n = Math.floor((L - 1) / pitch), s0 = L / 2 - (n - 1) / 2 * pitch; for (let k = 0; k < n; k++) for (const y0 of [FL + 1.3, FL + 6.5, FL + 11.7, FL + 16.9]) { holes.push([s0 + k * pitch - 0.8, s0 + k * pitch + 0.8, y0, y0 + 2.8]); wins.push([s0 + k * pitch, y0]); } }
    G.add(isAtr ? 'plain' : 'courtWall', new THREE.ShapeGeometry((() => { const sh = new THREE.Shape([new THREE.Vector2(0, CF), new THREE.Vector2(L, CF), new THREE.Vector2(L, Rf), new THREE.Vector2(0, Rf)]); for (const [s0, s1, y0, y1] of holes) sh.holes.push(new THREE.Path([new THREE.Vector2(s0, y0), new THREE.Vector2(s0, y1), new THREE.Vector2(s1, y1), new THREE.Vector2(s1, y0)])); return sh; })()), f.F);
    for (const [s, y0] of wins) { glazing(f, pick('sm', 'smLit'), s, y0, y0 + 2.8, 1.6, -0.15); }
    for (const [s, y0] of wins) fbox(f, 'trim', s - 0.95, s + 0.95, y0 - 0.12, y0, 0, 0.12, true);
  }
  {
    const sh = new THREE.Shape(HW.map(([u, v]) => new THREE.Vector2(u, -v)));
    G.add('court', new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2).translate(0, CF, 0));
    // planters, benches in the court
    for (const [u, v, w, d] of [[79, 20, 3.6, 1.0], [80, 46, 3.6, 1.0]]) { G.add('step', new THREE.BoxGeometry(w, 0.5, d), new M4().makeTranslation(u, CF + 0.25, v)); G.add('plain', new THREE.BoxGeometry(w - 0.3, 0.9, d - 0.3).translate(0, 0.45, 0), new M4().makeTranslation(u, CF + 0.5, v)); }
  }

  // ---------------------------------------------------------------- roofs
  {
    const mk = (pts, y, holeRing) => {
      const sh = new THREE.Shape(pts.map(([u, v]) => new THREE.Vector2(u, -v)));
      if (holeRing) sh.holes.push(new THREE.Path(holeRing.map(([u, v]) => new THREE.Vector2(u, -v))));
      return new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2).translate(0, y, 0);
    };
    const MAINP = [[0, 0], [9.9, 0], [95.8, -1.0], [107.1, -1.1], [107.3, 14.7], ...EW.slice(1), [107.9, 73], [95.1, 72.9], [11.1, 73], [0.7, 73.1], [0.6, 57.7], [0.1, 57.7], [0.1, 15.4], [0.2, 15.3]];
    G.add('roof', mk(MAINP, Rf - 0.35, HW.slice().reverse()));
    G.add('roof', mk([[0.1, 15.4], [-18.2, 15.5], [-17.6, 57.8], [0.6, 57.75], [0.1, 57.7]], WT - 0.35));
    // rooftop mechanical penthouses (louvred boxes behind the crown) and exhaust stacks
    const box = (u0, u1, v0, v1, h, y = Rf - 0.35) => {
      G.add('plain', new THREE.BoxGeometry(u1 - u0, h, v1 - v0).translate((u0 + u1) / 2, y + h / 2, (v0 + v1) / 2), null, true);
      G.add('trim', new THREE.BoxGeometry(u1 - u0 + 0.3, 0.3, v1 - v0 + 0.3).translate((u0 + u1) / 2, y + h + 0.1, (v0 + v1) / 2), null, true);
      for (let u = u0 + 1.5; u < u1 - 2.5; u += 3.2) for (const [vv, ry] of [[v0 - 0.02, Math.PI], [v1 + 0.02, 0]]) G.add('louvre', new THREE.PlaneGeometry(2.6, Math.min(h - 0.9, 2.2)).rotateY(ry), new M4().makeTranslation(u + 1.3, y + h / 2, vv));
    };
    box(44, 66, 56, 66.5, 4.0); box(30, 46, 6, 18, 3.0); box(104, 122, 22, 44, 3.4); box(14, 30, 42, 56, 3.2); box(20, 34, 62, 70, 2.6); box(88, 100, 44, 56, 2.8); box(8, 20, 20, 32, 2.5); box(62, 78, 2.5, 8.5, 2.6);
    for (const [u, v, h] of [[3, 9, 3.4], [7, 5, 3.4], [4, 66, 3.2], [8, 68, 3.2], [100, 4, 2.6], [102, 68, 2.6]]) G.add('metal', new THREE.CylinderGeometry(0.95, 1.05, h, 14), new M4().makeTranslation(u, Rf - 0.35 + h / 2, v), true);
    G.add('metal', new THREE.CylinderGeometry(1.15, 0.95, 0.5, 14), new M4().makeTranslation(3, Rf + 3.3, 9)); G.add('metal', new THREE.CylinderGeometry(1.15, 0.95, 0.5, 14), new M4().makeTranslation(7, Rf + 3.3, 5));
  }

  // ---------------------------------------------------------------- atrium (the notch in the courtyard's west side): glass roof, glazed east wall, interior
  const AT = { u0: 61.3, u1: 74.2, v0: 25.9, v1: 40.8 }, AC = [67.3, 33.35], AF = CF + 0.05;
  {
    const { u0, u1, v0, v1 } = AT, W = v1 - v0, vm = (v0 + v1) / 2, ridge = Rf + 4.6, eave = Rf - 0.5;
    // floor, lining of the three walls (wood to 3.2 m, white above), gallery slabs with the round void, rings of railing
    G.add('floorI', new THREE.PlaneGeometry(u1 - u0, v1 - v0).rotateX(-Math.PI / 2), new M4().makeTranslation((u0 + u1) / 2, AF, vm));
    const lining = (ax, c, a0, a1, ry) => {            // lining plane along an axis
      G.add('wood', new THREE.PlaneGeometry(a1 - a0, 3.2).rotateY(ry), ax === 'v' ? new M4().makeTranslation((a0 + a1) / 2, AF + 1.6, c) : new M4().makeTranslation(c, AF + 1.6, (a0 + a1) / 2));
      G.add('white', new THREE.PlaneGeometry(a1 - a0, Rf - AF - 3.2).rotateY(ry), ax === 'v' ? new M4().makeTranslation((a0 + a1) / 2, (AF + 3.2 + Rf) / 2, c) : new M4().makeTranslation(c, (AF + 3.2 + Rf) / 2, (a0 + a1) / 2));
    };
    lining('v', v0 + 0.06, u0, u1, 0); lining('v', v1 - 0.06, u0, u1, Math.PI); lining('u', u0 + 0.06, v0, v1, Math.PI / 2);
    // glass-fronted rooms and doors on the west lining (as in the photos): lit panes at each gallery level
    for (let lv = 0; lv < 4; lv++) for (let v = v0 + 1.2; v < v1 - 1.5; v += 2.6) addI(lv % 2 ? 'smLit' : 'sm', new M4().makeTranslation(u0 + 0.1, AF + lv * 4.7 + 1.7, v).multiply(new M4().makeRotationY(Math.PI / 2)).multiply(new M4().makeScale(2.1, 2.4, 1)));
    for (let lv = 1; lv < 4; lv++) {                                                  // gallery slabs: floor with a round void r=5.0
      const y = AF + lv * 4.7, sh = new THREE.Shape([new THREE.Vector2(u0, -v0), new THREE.Vector2(u1, -v0), new THREE.Vector2(u1, -v1), new THREE.Vector2(u0, -v1)]);
      const hole = new THREE.Path(); hole.absarc(AC[0], -AC[1], 5.0, 0, Math.PI * 2, false); sh.holes.push(hole);
      G.add('white', new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2).translate(0, y, 0));
      G.add('white', new THREE.CylinderGeometry(5.0, 5.0, 0.7, 40, 1, true).translate(AC[0], y - 0.35, AC[1]));
      G.add('white', new THREE.RingGeometry(4.98, 5.0, 40).rotateX(Math.PI / 2).translate(AC[0], y - 0.7, AC[1]));
      const tube = new THREE.TorusGeometry(5.0, 0.03, 4, 40).rotateX(Math.PI / 2); G.add('steel', tube, new M4().makeTranslation(AC[0], y + 1.05, AC[1])); G.add('steel', tube, new M4().makeTranslation(AC[0], y + 0.55, AC[1]));
      for (let k = 0; k < 40; k += 2) { const a = k / 40 * Math.PI * 2; G.add('steel', new THREE.CylinderGeometry(0.016, 0.016, 1.05, 4), new M4().makeTranslation(AC[0] + 5.0 * Math.cos(a), y + 0.52, AC[1] + 5.0 * Math.sin(a))); }
      G.add('wood', new THREE.PlaneGeometry(u1 - u0, 0.8).rotateY(Math.PI / 2), new M4().makeTranslation(u0 + 0.07, y + 0.4, vm).multiply(new M4().makeScale(1, 1, 1)));
    }
    // spiral stair: first flight up the west side (S -> W -> N), second flight over the east side
    const s1 = spiralStair(4.2, 1.4, Math.PI / 2, Math.PI * 1.5, AF, AF + 4.7, 0.5, 36), s2 = spiralStair(4.2, 1.4, -Math.PI / 2, Math.PI / 2, AF + 4.7, AF + 9.4, 0.5, 36);
    const sm = new M4().makeTranslation(AC[0], 0, AC[1]);
    G.add('white', s1.white, sm); G.add('steel', s1.steel, sm); G.add('white', s2.white, sm); G.add('steel', s2.steel, sm);
    // ceiling downlights on the gallery undersides
    for (const [dy, du, dv] of [[4.7, 3, -3.4], [4.7, 3, 3.4], [4.7, -3.5, 5.5], [9.4, 6, 0], [9.4, -5.5, 3]]) G.add('ceilLight', new THREE.CylinderGeometry(0.2, 0.2, 0.04, 10), new M4().makeTranslation(AC[0] + du, AF + dy - 0.72, AC[1] + dv));
    // glazed east wall (6 x 9 lights) in a concrete frame, flanked by small window pairs; gable end above
    const gw = 8.4, gy0 = AF + 0.2, gy1 = AF + 12.8;
    const fe = mkFace([u1, v0], [u1, v1]);   // faces east, normal +u
    {
      const f = fe, Lf = f.L, s0 = (Lf - gw) / 2, holes = [[s0, s0 + gw, gy0, gy1]];
      for (const sd of [-1, 1]) for (const [y0] of [[AF + 4.4], [AF + 9.0]]) for (const dx of [0, 1.9]) holes.push([Lf / 2 + sd * (gw / 2 + 1.5 + dx) - 0.8, Lf / 2 + sd * (gw / 2 + 1.5 + dx) + 0.8, y0, y0 + 1.5]);
      wallFace(f, Rf - 0.3, holes, AF);
      G.add('glassWall', new THREE.PlaneGeometry(gw, gy1 - gy0).applyMatrix4(new M4().makeScale(1, 1, 1)), FX(f, Lf / 2, (gy0 + gy1) / 2, -0.05));
      const g = G.parts.get('glassWall'); // grid texture repeat is per 1.3 m; the plane's uv is 0..1, so set uv explicitly below
      const last = g[g.length - 1], uv = last.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * gw, uv.getY(i) * (gy1 - gy0));
      for (const sd of [-1, 1]) for (const [y0] of [[AF + 4.4], [AF + 9.0]]) for (const dx of [0, 1.9]) glazing(f, 'sm', Lf / 2 + sd * (gw / 2 + 1.5 + dx), y0, y0 + 1.5, 1.6, -0.1);
      fbox(f, 'trim', s0 - 0.3, s0 + gw + 0.3, gy1, gy1 + 0.25, 0, 0.15); fbox(f, 'trim', s0 - 0.3, s0, gy0, gy1, 0, 0.15); fbox(f, 'trim', s0 + gw, s0 + gw + 0.3, gy0, gy1, 0, 0.15);
      for (let k = 1; k < 6; k++) fbox(f, 'frameW', s0 + k * gw / 6 - 0.03, s0 + k * gw / 6 + 0.03, gy0, gy1, 0.02, 0.1, false);
      for (let k = 1; k < 9; k++) fbox(f, 'frameW', s0, s0 + gw, gy0 + k * (gy1 - gy0) / 9 - 0.03, gy0 + k * (gy1 - gy0) / 9 + 0.03, 0.02, 0.1, false);
      // round columns of the terrace on both sides (as in the photo)
      for (const sd of [-1, 1]) for (const dc of [0, 1.9]) G.add('plain', new THREE.CylinderGeometry(0.4, 0.4, 2.8, 10), FX(f, Lf / 2 + sd * (gw / 2 + 1.5 + dc), Rf - 1.6, 0.6));
    }
    // glass gable roof: ridge along u, slopes to v0 / v1; gable ends (east glass, west wall); mullions
    const slope = (v, vr) => { const g = new THREE.BufferGeometry(); const P = [[u0, eave, v], [u1, eave, v], [u1, ridge, vr], [u0, ridge, vr]]; const uvs = [[0, 0], [(u1 - u0), 0], [(u1 - u0), 1], [0, 1]];
      const idx = v < vr ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]; const pos = [], uv = []; for (const i of idx) { pos.push(...P[i]); uv.push(uvs[i][0], uvs[i][1] * Math.hypot(ridge - eave, Math.abs(vr - v))); }
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g; };
    G.add('glassRoof', slope(v0, vm)); G.add('glassRoof', slope(v1, vm));
    const gab = new THREE.Shape([new THREE.Vector2(v0, eave), new THREE.Vector2(v1, eave), new THREE.Vector2(vm, ridge)]);
    const ge = new THREE.ShapeGeometry(gab), ue = ge.attributes.uv; for (let i = 0; i < ue.count; i++) ue.setXY(i, (ue.getX(i) - v0) / 1.0, (ue.getY(i) - eave) / 1.0);
    G.add('glassWall', ge.clone().rotateY(-Math.PI / 2).translate(u1, 0, 0)); G.add('plainD', new THREE.ShapeGeometry(gab).rotateY(-Math.PI / 2), new M4().makeTranslation(u0, 0, 0));
    for (let u = u0; u <= u1 + 0.01; u += (u1 - u0) / 10) for (const v of [v0, v1]) { const a = new V3(u, eave, v), b = new V3(u, ridge, vm), d = b.clone().sub(a); G.add('frameW', new THREE.BoxGeometry(0.07, d.length(), 0.07), new M4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d.normalize()), new V3(1, 1, 1))); }
    for (const v of [v0, v1]) G.add('frameW', new THREE.BoxGeometry(u1 - u0, 0.12, 0.12), new M4().makeTranslation((u0 + u1) / 2, eave, v));
    G.add('frameW', new THREE.BoxGeometry(u1 - u0, 0.14, 0.14), new M4().makeTranslation((u0 + u1) / 2, ridge, vm));
    for (const t of [0.25, 0.5, 0.75]) for (const v of [v0, v1]) G.add('frameW', new THREE.BoxGeometry(u1 - u0, 0.06, 0.06), new M4().makeTranslation((u0 + u1) / 2, eave + (ridge - eave) * t, v + (vm - v) * t));
    for (let k = 1; k < 5; k++) { const y = eave + (ridge - eave) * k / 5, hw = (v1 - v0) / 2 * (1 - k / 5); G.add('frameW', new THREE.BoxGeometry(0.06, 0.06, hw * 2), new M4().makeTranslation(u1, y, vm)); }
    // T. rex on its plinth near the glass wall, Pteranodon hanging in the void
    const rex = buildRex(), rM = new M4().makeTranslation(70.7, AF + 0.5, 33.3).multiply(new M4().makeRotationY(Math.PI / 2 * -1).multiply(new M4().makeScale(0.96, 0.96, 0.96)));
    for (const [k, g] of Object.entries(rex)) G.add(k === 'steel' ? 'iron' : k, g, rM);
    G.add('plinthM', new THREE.BoxGeometry(4.4, 0.5, 11.8), new M4().makeTranslation(70.7, AF + 0.25, 33.2), true);
    const pt = buildPteranodon(), pM = new M4().makeTranslation(68.2, AF + 13.2, 33.3).multiply(new M4().makeRotationY(-0.5)).multiply(new M4().makeRotationZ(0.08)).multiply(new M4().makeRotationX(0.18));
    for (const [k, g] of Object.entries(pt)) G.add(k === 'tooth' ? 'bone' : k, g, pM);
    for (const du of [-0.9, 0.9]) G.add('steel', new THREE.CylinderGeometry(0.008, 0.008, 4.2, 3), new M4().makeTranslation(68.2 + du, AF + 15.3, 33.3));
    lights.push([67.5, AF + 3.4, 33.3, 0xffcf8a, NIGHT ? 40 : DUSK ? 18 : 0, 20], [67.5, AF + 8.5, 33.3, 0xffcf8a, NIGHT ? 32 : DUSK ? 14 : 0, 20], [70.5, AF + 2.4, 28.5, 0xffd9a0, NIGHT ? 22 : DUSK ? 10 : 0, 14], [70.5, AF + 2.4, 38.5, 0xffd9a0, NIGHT ? 22 : DUSK ? 10 : 0, 14]);
  }

  // ---------------------------------------------------------------- palmette cresting, tall-window reveals etc. (instanced geometry)
  const palmGeo = (() => {
    const s = new THREE.Shape(); s.moveTo(-0.22, 0); s.lineTo(-0.28, 0.12);
    for (let k = -3; k <= 3; k++) { const a = k * 0.36, r = 0.5 - Math.abs(k) * 0.035; s.lineTo(Math.sin(a - 0.14) * 0.14 + Math.sin(a) * 0.26, 0.12 + Math.cos(a - 0.14) * 0.14 + Math.cos(a) * 0.26); s.lineTo(Math.sin(a) * r * 0.9, 0.12 + Math.cos(a) * r); s.lineTo(Math.sin(a + 0.14) * 0.14 + Math.sin(a) * 0.26, 0.12 + Math.cos(a + 0.14) * 0.14 + Math.cos(a) * 0.26); }
    s.lineTo(0.28, 0.12); s.lineTo(0.22, 0); s.lineTo(-0.22, 0);
    return new THREE.ExtrudeGeometry(s, { depth: 0.22, bevelEnabled: false }).translate(0, 0, -0.11);
  })();

  // ---------------------------------------------------------------- assemble
  let tris = G.build(mats, root);
  const quad = new THREE.PlaneGeometry(1, 1), unit = new THREE.BoxGeometry(1, 1, 1), cyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
  const instSpec = { tall: [quad, mats.tall], tallLit: [quad, mats.tallLit], sm: [quad, mats.sm], smLit: [quad, mats.smLit], lattice: [quad, mats.lattice],
    sp0: [quad, SP[0]], sp1: [quad, SP[1]], sp2: [quad, SP[2]], sp3: [quad, SP[3]], pier: [unit, mats.plain], pierF: [quad, mats.flute], capB: [unit, mats.trim], capF: [quad, mats.cap], bollard: [cyl, mats.steel] };
  for (const [k, list] of Object.entries(inst)) {
    if (!instSpec[k]) { console.warn('vlsb inst', k); continue; }
    const im = instanced(instSpec[k][0], instSpec[k][1], list, 'vlsb_' + k); im.receiveShadow = true; im.castShadow = !/tall|sm|lattice|sp\d/.test(k); root.add(im);
    tris += list.length * instSpec[k][0].index.count / 3;
  }
  if (palm.length) { root.add(instanced(palmGeo, mats.trim, palm, 'vlsb_palmettes')); tris += palm.length * palmGeo.attributes.position.count / 3; }
  if (lampsAt.length) {
    const lp = lampPost(3.8), lm = lampsAt.map(([x, z, y]) => new M4().makeTranslation(x, y, z));
    // lamps are given in plan coordinates (u, v)
    const ip = instanced(lp.post, mats.iron, lm, 'vlsb_lamp_posts'); ip.castShadow = true; root.add(ip); root.add(instanced(lp.glass, mats.lampGlass, lm, 'vlsb_lamp_glass'));
    tris += (lp.post.attributes.position.count + lp.glass.attributes.position.count) / 3 * lm.length;
    if (NIGHT || DUSK) for (const [x, z, y] of lampsAt.slice(0, 4)) { const pl = new THREE.PointLight(0xffc477, NIGHT ? 9 : 4, 12, 1.6); pl.position.set(x, y + 3.9, z); root.add(pl); }
  }
  lights.push([53.1, FL + 2.0, 74.5, 0xffe2b0, NIGHT ? 9 : DUSK ? 4 : 0, 11], [54.0, FL + 2.0, -1.8, 0xffe2b0, NIGHT ? 9 : DUSK ? 4 : 0, 11]);
  for (const [x, y, z, c, i, d] of lights) if (i > 0) { const pl = new THREE.PointLight(c, i, d, 1.6); pl.position.set(x, y, z); root.add(pl); }
  root.updateMatrixWorld(true);
  const ms = Math.round(performance.now() - t0);
  window.__vlsbInfo = { tris: Math.round(tris), FL, Rf, G_S, ms };
  document.body.dataset.vlsb = JSON.stringify(window.__vlsbInfo);
  console.log('[vlsb opus] triangles ~', Math.round(tris), 'FL', FL, 'ms', ms);
  // z-fighting: details lying exactly in the plane of the surface behind them are drawn over it (see ../trees/zbias.js)
  zbias(root, { vlsb_reveal: 1, vlsb_capF: 1, vlsb_pierF: 1, vlsb_louvre: 1, vlsb_frieze: 1, vlsb_relief: 1 });
  return root;
}
