// Davis Hall (UC Berkeley Civil and Environmental Engineering, 1968, Skidmore, Owings & Merrill, San Francisco) - hand-built
// landmark model, pass 2. Ground truth and sources: opus/NOTES.md, opus/refs/INDEX.md.
// A long block of vertically fluted ("corduroy") board-formed concrete, 62.7 x 31.3 m, between Sutardja Dai Hall (which abuts its
// north wall) and the Grimes (Bechtel) Center terrace (against its south wall). Each end is three solid fluted towers - a wide
// one at each corner with a louvered plant top, a narrower plain one in the middle - separated by narrow recessed glazed slots.
// West: the entrance under a thick dark canopy in the southern slot, on a terrace at the level of SDH's west deck (57.4) held by
// a rubble-stone retaining wall with a pipe rail, reached by a two-flight stair from the lower path. South front: six tall
// round-arched windows of the two-storey structures lab, two storeys of blank fluting, two rows of ribbon windows under a red
// tile eave. Roof: two red tile gable bars with a flat roof between them (terraces with picnic tables and umbrellas, white tents,
// plant), two penthouses on the north bar.
// The flutes are real geometry (V ribs 0.2 m apart, 5 cm proud, broken by the recessed storey joints); windows have reveals,
// frames, mullions and sills.
import * as THREE from 'three';
import { Batcher, M, instanced } from '../doe/lib.js';
import { envGradient, envNight, rng } from '../doe/tex.js?v=2';
import { flutedTex, flutedNormal, ribbonTex, archTex, louverTex, lettersTex, doorTex, stoneTex } from './tex.js?v=2';
import { splitTrees } from '../trees/model.js';
import { zbias } from '../trees/zbias.js';

// ------------------------------------------------------------------ plan: local frame u (ENE, along the long walls), v (SSE)
// origin = OSM way 24024351's north-west node; the other corners: SW (0.46, 31.36), SE (62.85, 31.29), NE (62.61, 0.23)
const O = [-74.65, -278.22], U = [0.9628, -0.2702], V = [0.2702, 0.9628];
const ROT = Math.atan2(-U[1], U[0]);              // group rotation: local +x -> U, local +z -> V
const l2w = (u, v) => [O[0] + u * U[0] + v * V[0], O[1] + u * U[1] + v * V[1]];
const L = 62.7, W = 31.3;
const rect = (u0, v0, u1, v1) => [l2w(u0, v0), l2w(u0, v1), l2w(u1, v1), l2w(u1, v0)];

// ------------------------------------------------------------------ heights (absolute y)
const ENTRY_V = 18.5;
const FF = 56.9;                    // ground floor = the Grimes plaza (PLAZA_Y) the south arcade stands on
// the decks (SDH's module) along the west and east sides: 57.4 at SDH (v = -0.6) falling to the Grimes plaza (56.9) at v ~ 25
const deckY = (v) => 57.4 - 0.5 * Math.min(1, Math.max(0, (v + 0.6) / 25.6));
const TER = deckY(ENTRY_V);         // the west entrance doors
const BASE = 51.4;                  // walls run down into the terrain
const EAVE = 77.6, RIDGE = 80.2, FLAT = 77.25;
const TOWER = 80.6, TOWER_MID = 80.3;
const JOINT = 4.0;                  // storey joints of the fluting every 4 m from FF
const BAY0 = 4.0, BAY1 = L - 4.0, NB = 8, BW = (BAY1 - BAY0) / NB;      // the long walls between the end towers: 8 bays
const RIB = [[69.5, 71.6], [74.2, 76.2]];         // two rows of ribbon windows (5th and 6th floors)
const RIB_BAYS = [[1, 2, 3, 4, 5], [0, 1, 2, 3, 4, 5, 6, 7]];
const RIB_W = 5.6;
const ARCH = { bays: [1, 2, 3, 4, 5, 6], w: 5.8, y0: 57.05, spring: 58.8 };
const TW_D = 4.0, SLOT_BACK = 1.5;
const TOWERS = [[0, 10.0, TOWER, true], [10.8, 17.6, TOWER_MID, false], [19.4, W, TOWER, true]];
const SLOTS = [[10.0, 10.8], [17.6, 19.4]];
const ENTRY = { v0: 17.6, v1: 19.4 };
// west terrace and stair (local): wall face at u = -7 (SDH's deck edge), stair through the wall south of the entrance
const TW = -7.0, TV0 = -0.6, TV1 = 24.9;          // the stone wall's face (the deck's west edge), from SDH to the Grimes landing

export const footprint = rect(-0.9, -0.25, L + 0.9, W + 0.3);
export const carveLayers = ['zone', 'props'];
export const carveAboveY = 52.8;
export const carveRegions = [
  // the old block's south face stood 0.3-0.7 m south of the real wall (on the Grimes side of the line)
  { poly: rect(-1.5, W - 0.2, L + 1.5, W + 1.0), aboveY: 52.8, layers: ['zone'] },
];

// ------------------------------------------------------------------ trees: remove the old trees that clip the building, terrace, stair
const inPoly = (p, x, z) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const segDist = (p, x, z) => { let m = 1e9; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); m = Math.min(m, Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz)); } return m; };
const SOLIDS = [rect(0, 0, L, W), rect(TW - 0.3, TV0, TW + 0.3, TV1)];
function clipping(treesRoot, margin = 0.5) {
  const xs = SOLIDS.flat().map((p) => p[0]), zs = SOLIDS.flat().map((p) => p[1]);
  const box = [Math.min(...xs) - 20, Math.max(...xs) + 20, Math.min(...zs) - 20, Math.max(...zs) + 20];
  const { meshes, trees } = splitTrees(treesRoot, box), bad = [];
  for (const t of trees) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const { mesh, id } of t.parts) { const s = mesh.comps.get(id); x0 = Math.min(x0, s.mn[0]); x1 = Math.max(x1, s.mx[0]); z0 = Math.min(z0, s.mn[2]); z1 = Math.max(z1, s.mx[2]); }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, r = Math.max(x1 - x0, z1 - z0) / 2 * 0.92;
    if (!isFinite(r) || cx < box[0] || cx > box[1] || cz < box[2] || cz > box[3]) continue;
    if (SOLIDS.some((S) => inPoly(S, cx, cz) || segDist(S, cx, cz) < r + margin || inPoly(S, t.x, t.z) || segDist(S, t.x, t.z) < 1.2)) bad.push(t);
  }
  return { meshes, bad };
}
export function clearTrees(treesRoot) {
  const first = clipping(treesRoot), dead = new Map();
  for (const t of first.bad) for (const { mesh, id } of t.parts) { let s = dead.get(mesh); if (!s) dead.set(mesh, s = new Set()); s.add(id); }
  for (const [e, ids] of dead) {
    const keep = []; let changed = false;
    for (let t = 0; t < e.idx.length; t += 3) { if (ids.has(e.comp[t / 3])) { changed = true; continue; } keep.push(e.idx[t], e.idx[t + 1], e.idx[t + 2]); }
    if (changed) { e.m.geometry.setIndex(keep); if (e.m.geometry.boundsTree) e.m.geometry.boundsTree = undefined; }
  }
  const after = clipping(treesRoot).bad.length;
  if (typeof window !== 'undefined') window.__davisTrees = { before: first.bad.length, after };
  console.log('[davis] trees clipping before', first.bad.length, 'after', after);
  return first.bad.length;
}

// ------------------------------------------------------------------ build
export async function build(THREE_, ctx) {
  const T = ctx.time || 'day', NIGHT = T === 'night', DUSK = T === 'dusk';
  const root = new THREE.Group(); root.name = 'davis';
  const bldg = new THREE.Group(); bldg.position.set(O[0], 0, O[1]); bldg.rotation.y = ROT; root.add(bldg);
  const B = new Batcher(), R = rng(1968);
  const mul = (A, Bm) => new THREE.Matrix4().multiplyMatrices(A, Bm);
  const gAt = (u, v) => { const [x, z] = l2w(u, v); return ctx.sampleGround(x, z); };

  // ---------------------------------------------------------------- materials
  const env = NIGHT ? envNight() : envGradient();
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const LIFT = NIGHT ? 0 : DUSK ? 0.1 : 0.28;
  const conc = (seed, base, ribs, o = {}) => {
    const map = flutedTex({ seed, base, ribs, joint: ribs });
    const m = { map, roughness: 0.9, emissive: 0x47453f, emissiveIntensity: LIFT, ...o };
    if (ribs) { m.normalMap = flutedNormal(); m.normalScale = new THREE.Vector2(0.8, 0.8); }
    for (const t of [m.map, m.normalMap].filter(Boolean)) { t.repeat.set(1 / 2, 1 / 4); t.offset.set(0, -((FF / 4) % 1)); }
    return std(m);
  };
  const tileT = ctx.texPair('terracotta_tile'), pavT = ctx.texPair('plaza_paver');
  for (const t of [tileT.albedo, tileT.normal]) t.repeat.set(1 / 2.2, 1 / 2.2);
  for (const t of [pavT.albedo, pavT.normal]) t.repeat.set(1 / 1.5, 1 / 1.5);
  const stone = stoneTex(); stone.repeat.set(1 / 3, 1 / 3);
  const mats = {
    wall: conc(3, [224, 223, 217], false),         // flutes are geometry on the long walls and towers
    tower: conc(7, [180, 180, 176], false),
    wallT: conc(3, [224, 223, 217], true),         // textured flutes on small parts (penthouses, slot cheeks)
    towerT: conc(7, [180, 180, 176], true),
    plain: std({ color: 0xc9c7c0, roughness: 0.92, emissive: 0x47453f, emissiveIntensity: LIFT }),
    sill: std({ color: 0xdcdad3, roughness: 0.85, emissive: 0x47453f, emissiveIntensity: LIFT }),
    soffit: std({ color: 0x8f8d88, roughness: 0.95 }),
    tile: std({ map: tileT.albedo, normalMap: tileT.normal, color: 0xe7b9a8, roughness: 0.75, emissive: 0x3a2018, emissiveIntensity: LIFT * 0.6 }),
    tileEdge: std({ color: 0x9c4a34, roughness: 0.8, emissive: 0x2a120c, emissiveIntensity: LIFT }),
    membrane: std({ color: 0xd2d0ca, roughness: 0.95, emissive: 0x47453f, emissiveIntensity: LIFT }),
    pavers: std({ map: pavT.albedo, normalMap: pavT.normal, color: 0xb0aba3, roughness: 0.95, emissive: 0x2a2826, emissiveIntensity: LIFT }),
    canvas: std({ color: 0xf2f1ec, roughness: 0.85, emissive: 0x505050, emissiveIntensity: LIFT, side: THREE.DoubleSide }),
    louver: std({ color: 0xaebdc7, roughness: 0.55, metalness: 0.3, emissive: 0x303a40, emissiveIntensity: LIFT }),
    louverT: std({ map: louverTex(), roughness: 0.6, metalness: 0.2 }),
    frame: std({ color: 0x2c2e30, roughness: 0.5, metalness: 0.5, envMap: env, envMapIntensity: 0.3 }),
    metal: std({ color: 0x8b9093, roughness: 0.5, metalness: 0.5, envMap: env, envMapIntensity: 0.4 }),
    steel: std({ color: 0x5d6266, roughness: 0.45, metalness: 0.6, envMap: env, envMapIntensity: 0.4 }),
    dark: std({ color: 0x26272a, roughness: 0.6, metalness: 0.3 }),
    stone: std({ map: stone, roughness: 0.95, emissive: 0x2a2420, emissiveIntensity: LIFT }),
    coping: std({ color: 0xb9b6ae, roughness: 0.9, emissive: 0x47453f, emissiveIntensity: LIFT }),
    step: std({ color: 0xa9a7a0, roughness: 0.92, emissive: 0x47453f, emissiveIntensity: LIFT }),
    soil: std({ color: 0x4a3c2e, roughness: 1 }),
    shrub: std({ color: 0x3f5a2c, roughness: 0.95, emissive: 0x18240f, emissiveIntensity: LIFT, flatShading: true }),
    umbrella: std({ color: 0x1f2d4a, roughness: 0.8, side: THREE.DoubleSide }),
    table: std({ color: 0x9a9894, roughness: 0.7, metalness: 0.4 }),
    plant: std({ color: 0xbfc2c0, roughness: 0.6, metalness: 0.35, emissive: 0x303030, emissiveIntensity: LIFT }),
    letters: std({ map: lettersTex('DAVIS HALL'), transparent: true, alphaTest: 0.3, roughness: 0.6, metalness: 0.4, depthWrite: false }),
    downlight: std({ color: 0xfff6e0, emissive: 0xffe7b8, emissiveIntensity: NIGHT ? 2.0 : DUSK ? 1.2 : 0.1 }),
  };
  const EI = NIGHT ? 1.4 : DUSK ? 1.05 : 0.0;
  const glassCache = new Map();
  function glass(kind, lit) {
    const key = 'g_' + kind + (lit ? '_on' : '_off');
    if (!glassCache.has(key)) {
      const day = kind === 'arch' ? archTex() : kind === 'door' ? doorTex() : ribbonTex(1);
      const on = kind === 'arch' ? archTex({ lit: true }) : kind === 'door' ? doorTex({ lit: true }) : ribbonTex(1, { lit: true, seed: 9 });
      if (kind === 'slot') for (const t of [day, on]) t.repeat.set(1, 6);
      if (kind === 'rib') for (const t of [day, on]) t.repeat.set(6, 1);
      glassCache.set(key, std({ map: day, metalness: 0.2, roughness: 0.2, envMap: env, envMapIntensity: 0.35, emissive: lit ? 0xffffff : 0x000000, emissiveMap: on, emissiveIntensity: lit ? EI : 0 }));
    }
    mats[key] = glassCache.get(key); return key;
  }
  const litP = NIGHT ? 0.6 : DUSK ? 0.5 : 0;
  const info = { windows: 0, ribs: 0 };

  // ---------------------------------------------------------------- frames: (s along the face as seen from outside, y, t outward)
  const FR = {
    W: (u) => M(u, 0, 0, -Math.PI / 2),     // s = v
    E: (u) => M(u, 0, W, Math.PI / 2),      // s = W - v
    N: (v) => M(L, 0, v, Math.PI),          // s = L - u
    S: (v) => M(0, 0, v, 0),                // s = u
  };
  const box = (key, u0, y0, v0, u1, y1, v1) => B.box(key, Math.min(u0, u1), Math.min(y0, y1), Math.min(v0, v1), Math.max(u0, u1), Math.max(y0, y1), Math.max(v0, v1));
  const ebox = (key, Fm, s0, s1, y0, y1, t0, t1) => { if (s1 - s0 < 1e-3 || y1 - y0 < 1e-3 || t1 - t0 < 1e-3) return; B.add(key, new THREE.BoxGeometry(s1 - s0, y1 - y0, t1 - t0), mul(Fm, M((s0 + s1) / 2, (y0 + y1) / 2, (t0 + t1) / 2))); };
  function slab(key, Fm, s0, s1, y0, y1, depth, holes) {
    const sh = new THREE.Shape(); sh.moveTo(s0, y0); sh.lineTo(s1, y0); sh.lineTo(s1, y1); sh.lineTo(s0, y1); sh.closePath();
    for (const h of holes) sh.holes.push(h.path);
    const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false, curveSegments: 14 });
    g.translate(0, 0, -depth);
    B.add(key, g, Fm);
  }
  const rectHole = (s0, s1, y0, y1) => { const p = new THREE.Path(); p.moveTo(s0, y0); p.lineTo(s0, y1); p.lineTo(s1, y1); p.lineTo(s1, y0); p.closePath(); return { path: p, s0, s1, y0, y1, kind: 'rect' }; };
  const archHole = (s0, s1, y0, ys) => {
    const r = (s1 - s0) / 2, c = (s0 + s1) / 2, p = new THREE.Path();
    p.moveTo(s0, y0); p.lineTo(s0, ys); p.absarc(c, ys, r, Math.PI, 0, true); p.lineTo(s1, y0); p.closePath();
    return { path: p, s0, s1, y0, y1: ys + r, ys, r, c, kind: 'arch' };
  };
  const archTop = (h, s) => h.ys + Math.sqrt(Math.max(0, h.r * h.r - (s - h.c) ** 2));
  function pane(key, Fm, h, back) {
    let g;
    if (h.kind === 'arch') {
      const sh = new THREE.Shape();
      sh.moveTo(h.s0, h.y0); sh.lineTo(h.s1, h.y0); sh.lineTo(h.s1, h.ys); sh.absarc(h.c, h.ys, h.r, 0, Math.PI, false); sh.closePath();
      g = new THREE.ShapeGeometry(sh, 14);
    } else { g = new THREE.PlaneGeometry(h.s1 - h.s0, h.y1 - h.y0); g.translate((h.s0 + h.s1) / 2, (h.y0 + h.y1) / 2, 0); }
    const p = g.attributes.position, uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) { uv[2 * i] = (p.getX(i) - h.s0) / (h.s1 - h.s0); uv[2 * i + 1] = (p.getY(i) - h.y0) / (h.y1 - h.y0); }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.translate(0, 0, -back);
    B.add(key, g, Fm, { uv: false });
  }
  // the flutes: V ribs (pitch P, D proud of the face t = 0) between s0..s1, y0..y1, broken at holes and at the storey joints
  const P = 0.2, D = 0.05;
  function flutes(key, Fm, s0, s1, y0, y1, holes = []) {
    const pos = [], n = Math.floor((s1 - s0) / P + 1e-6), off = s0 + ((s1 - s0) - n * P) / 2;
    const joints = []; for (let y = FF + JOINT; y < y1; y += JOINT) if (y > y0) joints.push(y);
    const quad = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (let i = 0; i < n; i++) {
      const sa = off + i * P, sc = sa + P / 2, sb = sa + P;
      // free y intervals: [y0, y1] minus the holes this rib crosses, minus the joints
      let cuts = [];
      for (const h of holes) {
        if (sb <= h.s0 + 1e-3 || sa >= h.s1 - 1e-3) continue;
        const top = h.kind === 'arch' ? Math.max(archTop(h, Math.min(Math.max(sa, h.s0), h.s1)), archTop(h, Math.min(Math.max(sb, h.s0), h.s1)), (sa < h.c && sb > h.c) ? h.y1 : 0) : h.y1;
        cuts.push([h.y0 - (h.sill || 0), top + (h.head || 0)]);
      }
      for (const j of joints) cuts.push([j - 0.03, j + 0.03]);
      cuts.sort((a, b) => a[0] - b[0]);
      let y = y0;
      const runs = [];
      for (const [c0, c1] of cuts) { if (c0 > y) runs.push([y, Math.min(c0, y1)]); y = Math.max(y, c1); if (y >= y1) break; }
      if (y < y1) runs.push([y, y1]);
      for (const [ya, yb] of runs) {
        if (yb - ya < 0.05) continue;
        quad([sa, ya, 0], [sc, ya, D], [sc, yb, D], [sa, yb, 0]);
        quad([sc, ya, D], [sb, ya, 0], [sb, yb, 0], [sc, yb, D]);
        info.ribs++;
      }
    }
    if (!pos.length) return;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    B.add(key, g, Fm);
  }

  // ---------------------------------------------------------------- the south front: arches below, ribbons above
  {
    const Fm = FR.S(W), arches = [], ribs = [];
    for (const b of ARCH.bays) { const c = BAY0 + (b + 0.5) * BW; arches.push(archHole(c - ARCH.w / 2, c + ARCH.w / 2, ARCH.y0, ARCH.spring)); }
    RIB.forEach(([y0, y1], k) => { for (const b of RIB_BAYS[k]) { const c = BAY0 + (b + 0.5) * BW; const h = rectHole(c - RIB_W / 2, c + RIB_W / 2, y0, y1); h.sill = 0.18; ribs.push(h); } });
    const BAND = 62.3;
    slab('wall', Fm, BAY0, BAY1, BASE, BAND, 1.0, arches);                   // the lab storey: deep arch reveals
    slab('wall', Fm, BAY0, BAY1, BAND, EAVE, 0.55, ribs);
    flutes('wall', Fm, BAY0, BAY1, FF - 0.3, BAND - 0.05, arches);
    flutes('wall', Fm, BAY0, BAY1, BAND + 0.3, EAVE - 0.35, ribs);
    ebox('sill', Fm, BAY0, BAY1, BAND - 0.05, BAND + 0.3, -0.05, 0.12);    // string course over the arches
    ebox('sill', Fm, BAY0, BAY1, EAVE - 0.35, EAVE, -0.05, 0.1);            // the band under the eave
    arches.forEach((h, ai) => {
      pane(glass('arch', R() < litP), Fm, h, 0.92); info.windows++;
      if (ai === 0 || ai === 3) {                                          // glass doors onto the Grimes plaza in two of the arches
        const c = h.c; pane(glass('door', NIGHT || DUSK), Fm, { kind: 'rect', s0: c - 1.25, s1: c + 1.25, y0: h.y0, y1: h.y0 + 2.7 }, 0.88);
        ebox('frame', Fm, c - 1.35, c + 1.35, h.y0 + 2.7, h.y0 + 2.85, -0.9, -0.8);
        for (const ss of [c - 1.35, c + 1.25]) ebox('frame', Fm, ss, ss + 0.1, h.y0, h.y0 + 2.85, -0.9, -0.8);
      }
      // mullions and transoms (dark bronze), clipped to the arch
      for (const f of [0.25, 0.5, 0.75]) { const s = h.s0 + f * (h.s1 - h.s0); ebox('frame', Fm, s - 0.06, s + 0.06, h.y0, archTop(h, s), -0.95, -0.82); }
      for (const y of [h.y0 + 1.95, h.ys]) ebox('frame', Fm, h.s0, h.s1, y - 0.06, y + 0.06, -0.95, -0.82);
      ebox('frame', Fm, h.s0, h.s1, h.y0, h.y0 + 0.12, -0.95, -0.8);
      ebox('sill', Fm, h.s0, h.s1, h.y0 - 0.05, h.y0, -0.82, 0.08);          // the sill across the reveal
    });
    for (const h of ribs) {
      pane(glass('rib', R() < litP), Fm, h, 0.36); info.windows++;
      ebox('frame', Fm, h.s0, h.s1, h.y1 - 0.1, h.y1, -0.38, -0.3); ebox('frame', Fm, h.s0, h.s1, h.y0, h.y0 + 0.1, -0.38, -0.3);
      for (let k = 0; k <= 6; k++) { const s = h.s0 + k * (h.s1 - h.s0) / 6; ebox('frame', Fm, s - 0.045, s + 0.045, h.y0, h.y1, -0.38, -0.3); }
      ebox('sill', Fm, h.s0 - 0.1, h.s1 + 0.1, h.y0 - 0.18, h.y0, -0.55, 0.14);   // precast sill, proud of the flutes
    }
  }
  // the north wall: Sutardja Dai Hall stands against it; only the stretch east of SDH (s 0..7.2) is seen
  {
    const Fm = FR.N(0), nh = RIB.map(([y0, y1]) => { const h = rectHole(4.6, 6.9, y0, y1); h.sill = 0.18; return h; });
    slab('wall', Fm, L - BAY1, L - BAY0, BASE, EAVE, 0.55, nh);
    flutes('wall', Fm, L - BAY1, L - BAY1 + 3.4, FF - 0.3, EAVE - 0.35, nh);
    for (const h of nh) {
      pane(glass('rib', R() < litP), Fm, h, 0.36);
      ebox('sill', Fm, h.s0 - 0.1, h.s1 + 0.1, h.y0 - 0.18, h.y0, -0.55, 0.14);
      for (let k = 0; k <= 2; k++) { const s = h.s0 + k * (h.s1 - h.s0) / 2; ebox('frame', Fm, s - 0.045, s + 0.045, h.y0, h.y1, -0.38, -0.3); }
    }
    ebox('sill', Fm, L - BAY1, L - BAY1 + 3.4, EAVE - 0.35, EAVE, -0.05, 0.1);
  }

  // ---------------------------------------------------------------- end towers and slots (west at u = 0, east mirrored)
  for (const end of ['W', 'E']) {
    const U0 = end === 'W' ? 0 : L - TW_D, U1 = end === 'W' ? TW_D : L;
    const back = end === 'W' ? SLOT_BACK : L - SLOT_BACK;
    const outF = end === 'W' ? FR.W(0) : FR.E(L), sOf = (v) => (end === 'W' ? v : W - v);
    TOWERS.forEach(([v0, v1, top, louvered], ti) => {
      box('tower', U0, BASE, v0, U1, top, v1);
      // flutes on the end face, the slot cheeks / outer sides (towers' sides along u), and above the eave on the inner face
      const sA = Math.min(sOf(v0), sOf(v1)), sB = Math.max(sOf(v0), sOf(v1));
      flutes('tower', outF, sA, sB, 52.0, top - 0.3);                                                    // down to the ground under the decks
      if (ti === 0) flutes('tower', FR.N(0), L - U1, L - U0, EAVE - 0.2, top - 0.3);                     // north side above SDH's eave? (SDH is taller: only from the eave)
      if (ti === 2) flutes('tower', FR.S(W), U0, U1, FF - 0.3, top - 0.3);                               // south side: the corner pier of the south front
      if (ti > 0) flutes('tower', FR.N(v0), L - U1, L - U0, FF, top - 0.3);                              // cheek facing the slot north of it
      if (ti < 2) flutes('tower', FR.S(v1), U0, U1, FF, top - 0.3);                                      // cheek facing the slot south of it
      const inner = end === 'W' ? FR.E(U1) : FR.W(U0);                                                  // the face over the roof
      flutes('tower', inner, Math.min(end === 'W' ? W - v1 : v0, end === 'W' ? W - v0 : v1), Math.max(end === 'W' ? W - v1 : v0, end === 'W' ? W - v0 : v1), EAVE + 0.1, top - 0.3);
      // coping
      box('coping', U0 - 0.06, top - 0.3, v0 - 0.06, U1 + 0.06, top, v1 + 0.06);
      if (louvered) {                                                   // plant shaft: louver blades in a rim
        const k = 0.35;
        box('coping', U0, top, v0, U1, top + 0.4, v0 + k); box('coping', U0, top, v1 - k, U1, top + 0.4, v1);
        box('coping', U0, top, v0 + k, U0 + k, top + 0.4, v1 - k); box('coping', U1 - k, top, v0 + k, U1, top + 0.4, v1 - k);
        box('dark', U0 + k, top - 0.05, v0 + k, U1 - k, top + 0.01, v1 - k);
        for (let v = v0 + k + 0.15; v < v1 - k - 0.1; v += 0.32) B.add('louver', new THREE.BoxGeometry(U1 - U0 - 2 * k, 0.03, 0.34), M((U0 + U1) / 2, top + 0.2, v, 0, 1, 1, 1, Math.PI / 4));
      }
    });
    for (const [v0, v1] of SLOTS) {
      // glazed back of the slot with mullions, floor edges every storey, the cap at the eave
      const Fm = end === 'W' ? FR.W(back) : FR.E(back);
      const s0 = sOf(v0) < sOf(v1) ? sOf(v0) : sOf(v1), s1 = Math.max(sOf(v0), sOf(v1));
      const isEntry = end === 'W' && v0 === ENTRY.v0;
      const doorY = isEntry ? TER : null;
      if (doorY) {
        pane(glass('slot', R() < litP + 0.3), Fm, { kind: 'rect', s0, s1, y0: FF, y1: doorY - 0.4 }, 0);
        pane(glass('door', NIGHT || DUSK), Fm, { kind: 'rect', s0, s1, y0: doorY, y1: doorY + 3.0 }, 0);
        pane(glass('slot', R() < litP + 0.3), Fm, { kind: 'rect', s0, s1, y0: doorY + 3.4, y1: EAVE }, 0);
        ebox('frame', Fm, s0, s1, doorY - 0.4, doorY, 0, 0.1); ebox('frame', Fm, s0, s1, doorY + 3.0, doorY + 3.4, 0, 0.1);
      } else if (end === 'W') {
        // the west north slot rises from the terrace
        pane(glass('slot', R() < litP + 0.3), Fm, { kind: 'rect', s0, s1, y0: deckY(v0), y1: EAVE }, 0);
      } else {
        // east: doors at the ground floor to the walk, glazing above
        pane(glass('slot', R() < litP + 0.3), Fm, { kind: 'rect', s0, s1, y0: FF + 3.0, y1: EAVE }, 0);
        pane(glass('door', NIGHT || DUSK), Fm, { kind: 'rect', s0, s1, y0: FF, y1: FF + 2.9 }, 0);
        ebox('frame', Fm, s0, s1, FF + 2.9, FF + 3.0, 0, 0.1);
      }
      box('plain', U0 === 0 ? 0 : back, deckY((v0 + v1) / 2) - 0.45, v0, U0 === 0 ? back : L, deckY((v0 + v1) / 2), v1);   // slot floor at deck level
      ebox('frame', Fm, (s0 + s1) / 2 - 0.04, (s0 + s1) / 2 + 0.04, FF, EAVE, 0, 0.08);
      for (let y = FF + JOINT; y < EAVE - 1; y += JOINT) box('sill', end === 'W' ? back - 0.25 : back, y - 0.3, v0, end === 'W' ? back : back + 0.25, y, v1);
      box('soffit', U0, EAVE, v0, U1, EAVE + 0.3, v1);
      box('plain', U0, BASE, v0, U1, FF, v1);
    }
    // letters on the middle tower's outer face, beside the entrance slot
    const lg = new THREE.PlaneGeometry(3.4, 0.42);
    const ly = end === 'W' ? TER + 2.2 : FF + 2.9;
    if (end === 'W') { lg.rotateY(-Math.PI / 2); B.add('letters', lg, M(-D - 0.03, ly, 15.6), { uv: false }); }
    else { lg.rotateY(Math.PI / 2); B.add('letters', lg, M(L + D + 0.03, ly, 15.6), { uv: false }); }
  }

  // ---------------------------------------------------------------- west: entrance canopy, terrace, stone retaining wall, stair
  {
    const v0 = ENTRY.v0 - 1.2, v1 = ENTRY.v1 + 2.2, yc = TER + 3.6, UO = -2.8;
    box('dark', UO, yc, v0, SLOT_BACK, yc + 0.65, v1);                            // canopy: deep dark steel fascia box
    box('soffit', UO + 0.08, yc - 0.02, v0 + 0.08, SLOT_BACK, yc, v1 - 0.08);
    for (const vv of [v0 + 0.9, (v0 + v1) / 2, v1 - 0.9]) for (const uu of [UO + 0.8, -0.6]) B.add('downlight', new THREE.CylinderGeometry(0.12, 0.12, 0.03, 10), M(uu, yc - 0.035, vv), { uv: false });
    if (NIGHT || DUSK) { const pl = new THREE.PointLight(0xffd8a0, NIGHT ? 12 : 6, 12, 1.8); pl.position.set(-1.2, yc - 0.8, (ENTRY.v0 + ENTRY.v1) / 2); bldg.add(pl); }
    // the rubble-stone retaining wall under the west deck's edge (DAC photo). The deck itself (SDH's module) runs on it from SDH's
    // west deck (57.4, v = -0.6) to the Grimes plaza's north-west landing (56.9, v ~ 25) whose west stair is the photo's stair.
    const wallRun = (ua, va, ub, vb) => {
      const len = Math.hypot(ub - ua, vb - va), ang = Math.atan2(-(vb - va), ub - ua), n = Math.max(1, Math.ceil(len / 2.5));
      for (let k = 0; k < n; k++) {
        const t0 = k / n, t1 = (k + 1) / n, um = ua + (ub - ua) * (t0 + t1) / 2, vm = va + (vb - va) * (t0 + t1) / 2, g0 = gAt(um, vm) - 0.4, top = deckY(vm) - 0.3;
        B.add('stone', new THREE.BoxGeometry(len / n + 0.01, top - g0, 0.6), mul(M(um, 0, vm, ang), M(0, (top + g0) / 2, 0)), { uvScale: 1 });
      }
    };
    wallRun(TW, TV0, TW, TV1);
  }
  // east: doors in the slots open to the walk / plaza (the plaza and its decks are SDH's); a short canopy over the south slot
  {
    const v0 = ENTRY.v0 - 0.6, v1 = ENTRY.v1 + 0.6;
    box('dark', L - SLOT_BACK, FF + 3.1, v0, L + 1.6, FF + 3.5, v1);
    
  }

  // ---------------------------------------------------------------- roofs: two red tile gable bars and the flat roof between
  function gableBar(u0, u1, v0, v1, ovN, ovS) {
    const vm = (v0 + v1) / 2, a = v0 - ovN, b = v1 + ovS, k = (RIDGE - EAVE) / (vm - v0);
    const yA = EAVE - ovN * k, yB = EAVE - ovS * k;
    const pos = [], Pp = (u, y, v) => pos.push(u, y, v);
    Pp(u0, yA, a); Pp(u0, RIDGE, vm); Pp(u1, RIDGE, vm); Pp(u0, yA, a); Pp(u1, RIDGE, vm); Pp(u1, yA, a);
    Pp(u0, RIDGE, vm); Pp(u0, yB, b); Pp(u1, yB, b); Pp(u0, RIDGE, vm); Pp(u1, yB, b); Pp(u1, RIDGE, vm);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    B.add('tile', g, null, { uvScale: 1 });
    const gw = new THREE.Shape(); gw.moveTo(v0, EAVE); gw.lineTo(v1, EAVE); gw.lineTo(vm, RIDGE - 0.15); gw.closePath();
    for (const uu of [u0 + 0.3, u1 - 0.3]) { const gg = new THREE.ShapeGeometry(gw); gg.rotateY(-Math.PI / 2); gg.translate(uu, 0, 0); B.add('plain', gg); }
    // ridge cap (half-round tiles), the barrel-tile eave ends along the outer eaves, the gutters
    B.add('tileEdge', new THREE.CylinderGeometry(0.16, 0.16, u1 - u0, 8, 1, false, 0, Math.PI), M((u0 + u1) / 2, RIDGE + 0.02, vm, 0, 1, 1, 1, 0, Math.PI / 2), { uv: false });
    for (const [ve, ye, side] of [[a, yA, -1], [b, yB, 1]]) {
      if ((side < 0 ? ovN : ovS) <= 0 && side < 0) continue;
      B.add('tileEdge', new THREE.CylinderGeometry(0.13, 0.13, u1 - u0, 8), M((u0 + u1) / 2, ye + 0.05, ve, 0, 1, 1, 1, 0, Math.PI / 2), { uv: false });
      box('tileEdge', u0, ye - 0.3, ve - 0.07, u1, ye - 0.02, ve + 0.07);
      box('metal', u0, ye - 0.42, ve + side * 0.05, u1, ye - 0.26, ve + side * 0.22);   // gutter
    }
  }
  const RU0 = TW_D - 0.5, RU1 = L - TW_D + 0.5;
  gableBar(RU0, RU1, 0.0, 10.4, 0.0, 0.0);
  gableBar(RU0, RU1, 18.0, W, 0.0, 0.45);
  box('wall', RU0, EAVE - 0.6, 0, RU1, EAVE, 0.4);
  box('membrane', TW_D - 0.3, EAVE - 1.2, 10.4, L - TW_D + 0.3, FLAT, 18.0);
  box('plain', RU0, FLAT, 10.3, RU1, EAVE, 10.45); box('plain', RU0, FLAT, 17.95, RU1, EAVE, 18.1);
  // features on the flat roof (aerial): terraces (pavers) with picnic tables under umbrellas, white tents, plant
  const s = (u) => u * 1.072 + 0.86;            // aerial roof u to the plan
  const terr = [[s(8.5), s(16)], [s(33), s(42.3)]];
  for (const [u0, u1] of terr) {
    box('pavers', u0, FLAT, 10.6, u1, FLAT + 0.1, 17.8);
    for (const [ua, ub] of [[u0, u1]]) { box('steel', ua, FLAT + 1.0, 10.6, ub, FLAT + 1.05, 10.65); box('steel', ua, FLAT + 1.0, 17.75, ub, FLAT + 1.05, 17.8); }
  }
  for (const [u0, u1, hgt] of [[s(1.6), s(8.5), 0.45], [s(19.5), s(32.8), 0.25], [s(44.6), s(52.2), 0.45]]) box('membrane', u0, FLAT, 10.6, u1, FLAT + hgt, 17.8);
  for (const [u0, u1] of [[s(16), s(19.3)], [s(42.1), s(44.6)]]) {                // white tents: peaked fabric roof on six posts
    const um = (u0 + u1) / 2, ya = FLAT + 2.4, yb = FLAT + 3.3;
    const sh = new THREE.BufferGeometry(), p = [];
    const q = (A, Bq, C, Dq) => p.push(...A, ...Bq, ...C, ...A, ...C, ...Dq);
    q([u0, ya, 10.9], [um, yb, 10.9], [um, yb, 17.5], [u0, ya, 17.5]); q([um, yb, 10.9], [u1, ya, 10.9], [u1, ya, 17.5], [um, yb, 17.5]);
    p.push(u0, ya, 10.9, u1, ya, 10.9, um, yb, 10.9, u1, ya, 17.5, u0, ya, 17.5, um, yb, 17.5);
    sh.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); sh.computeVertexNormals(); B.add('canvas', sh);
    for (const uu of [u0 + 0.05, u1 - 0.05]) for (const vv of [11.0, 14.2, 17.4]) box('metal', uu - 0.04, FLAT, vv - 0.04, uu + 0.04, ya, vv + 0.04);
  }
  // plant on the flat roof: an air handler with louvered sides and a duct into the roof, exhaust fans
  box('plant', s(29), FLAT, 13.2, s(31.5), FLAT + 1.8, 16.6);
  B.add('louverT', new THREE.PlaneGeometry(3.0, 1.4), M((s(29) + s(31.5)) / 2, FLAT + 0.9, 16.62), { uvScale: 0.5 });
  B.add('plant', new THREE.CylinderGeometry(0.35, 0.35, 3.4, 10), M(s(30.2), FLAT + 2.05, 14.9, 0, 1, 1, 1, Math.PI / 2, 0), { uv: false });
  for (const [u, v] of [[s(5), 12.2], [s(5), 16.0], [s(48), 12.2], [s(48), 16.0], [s(24), 12.0]]) {
    B.add('plant', new THREE.CylinderGeometry(0.45, 0.55, 0.7, 12), M(u, FLAT + 0.8, v), { uv: false });
    B.add('dark', new THREE.CylinderGeometry(0.4, 0.4, 0.06, 12), M(u, FLAT + 1.17, v), { uv: false });
  }
  // picnic tables (top, two benches, legs) under umbrellas (pole, octagonal canopy)
  const umbrellas = [[12, 15.5], [14.5, 15.5], [36.5, 11.9], [41, 11.9], [38.5, 14.2], [36.5, 16.5], [40.5, 16.5]].map(([u, v]) => [s(u), v]);
  const umM = [], tbM = [];
  for (const [u, v] of umbrellas) { umM.push(M(u, FLAT + 2.25, v)); tbM.push(M(u, FLAT + 0.1, v, R() * 0.4)); }
  const tableG = (() => {
    const parts = [], add = (g, m) => { g.applyMatrix4(m); parts.push(g); };
    add(new THREE.BoxGeometry(1.8, 0.05, 0.8), M(0, 0.72, 0)); add(new THREE.BoxGeometry(1.8, 0.04, 0.3), M(0, 0.44, 0.65)); add(new THREE.BoxGeometry(1.8, 0.04, 0.3), M(0, 0.44, -0.65));
    for (const x of [-0.75, 0.75]) add(new THREE.BoxGeometry(0.06, 0.72, 1.5), M(x, 0.36, 0));
    add(new THREE.CylinderGeometry(0.025, 0.025, 2.2, 6), M(0, 1.1, 0));
    return mergeG(parts);
  })();
  function mergeG(parts) {
    const pos = [], nor = [];
    for (const g of parts) { const n = g.index ? g.toNonIndexed() : g; pos.push(...n.attributes.position.array); nor.push(...n.attributes.normal.array); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return g;
  }
  // penthouses on the north bar (aerial: flat white roofs, plant on the eastern one): fluted walls, a door, louvers
  for (const [u0, u1] of [[s(15.2), s(25)], [s(27.5), s(37.4)]]) {
    box('wallT', u0, EAVE - 0.5, 0.35, u1, RIDGE + 0.5, 6.0);
    box('coping', u0 - 0.1, RIDGE + 0.5, 0.25, u1 + 0.1, RIDGE + 0.75, 6.1);
    box('membrane', u0, RIDGE + 0.75, 0.35, u1, RIDGE + 0.8, 6.0);
    box('dark', u0 + 1.0, RIDGE - 1.6, 6.0, u0 + 2.0, RIDGE + 0.3, 6.06);                 // door to the roof
    B.add('louverT', new THREE.PlaneGeometry(2.4, 1.2), M(u1 - 1.8, RIDGE - 0.4, 6.02), { uvScale: 0.5 });
  }
  box('plant', s(29), RIDGE + 0.8, 1.4, s(31.5), RIDGE + 1.9, 3.0);
  B.add('louverT', new THREE.PlaneGeometry(2.6, 1.0), M((s(29) + s(31.5)) / 2, RIDGE + 1.35, 3.02), { uvScale: 0.5 });
  box('plant', s(32.5), RIDGE + 0.8, 2.0, s(34), RIDGE + 1.4, 3.4);
  for (const [u, v] of [[s(19), 3.2], [s(21.5), 3.2]]) B.add('plant', new THREE.CylinderGeometry(0.3, 0.3, 0.6, 10), M(u, RIDGE + 1.1, v), { uv: false });

  // ---------------------------------------------------------------- assemble
  let tris = B.build(mats, bldg);
  const umG = new THREE.ConeGeometry(1.35, 0.5, 8, 1, true);
  bldg.add(instanced(umG, mats.umbrella, umM, 'davis_umbrellas')); bldg.add(instanced(tableG, mats.table, tbM, 'davis_tables'));
  tris += (umG.index.count / 3) * umM.length + (tableG.attributes.position.count / 3) * tbM.length + 2 * 300;
  root.userData.triangles = Math.round(tris);
  if (typeof window !== 'undefined') { window.__davisTris = Math.round(tris); window.__davisInfo = info; window.__dctx = ctx; }
  console.log('[davis] triangles ~', Math.round(tris), 'windows', info.windows, 'rib runs', info.ribs);
  zbias(root, { doe_letters: 3, doe_louverT: 1, doe_tileEdge: 1, doe_pavers: 1, doe_soffit: 1, doe_sill: 1, doe_frame: 1, doe_downlight: 2 });
  return root;
}
