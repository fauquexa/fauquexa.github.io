// Chalet detail kit (buildings agent, 2026-12-17): the Blender parts in data/kit/chalet (SCRATCH/swiss/kit/
// CHALET_CONTRACT.md, STYLE.md) placed by rule on the buildings that buildings2.js generates. Near tier only:
//   - per building, buildings2.emit2() keeps a compact source record (walls, balconies, eave edges, chimneys...);
//   - around the camera the placement rule turns sources into instances (window frames on the painted openings,
//     balconies, rafter ends, purlins, verge / eave boards, gutters, snow guards, chimneys, dormers, doors, plinths);
//   - one instanced draw per (part, LOD) for the whole map, rebuilt incrementally through window.sched after the camera
//     has moved > 20 m (never on rotation), double-buffered and swapped in one frame;
//   - the parts are shaded by the buildings2 fragment shader itself (#define KIT): same variant colours, reliefLight,
//     terrain shadow, analytic eave / balcony shadows, haze and grade. Kits ship geometry, UVs and AO only.
// Hand-over with the painted facade and the old generated parts (no pop): both sides decide per building with the same
// stochastic test, kitOn(anchor, cull) (anchor = the building's snapped centroid), so in the last 15 % of a part's cull
// distance whole buildings switch at random distances and the kit and the old parts never draw both or neither.
// ?ckit=0 = kit off (A/B: window.__ab.ckit). ?fascia=1 = the fascia / ridge caps that roofEdges() never emitted.
import * as THREE from 'three';
import { CURV_VERT } from './shaders.js?v=c1227f';

const Q = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search);
export const KIT_ON = Q.get('ckit') !== '0';
export const INSP = { fix: Q.get('kitfix') !== '0' };   // [insp] kit inspector fixes (?kitfix=0 = before; the audit flips it per mode)
export const FASCIA = Q.get('fascia') === '1';
// [art] art-review A/B flags (REVIEW_FABLE_KITS 5-6), not merged as default: ?art=wood,relief,eaves,plinth,gwatt
// (or ?art=all). wood: sun-burnt darker / desaturated timber; relief: log course relief; eaves: 1.2-1.8 m roof overhang
// added to the roof (walls unchanged); plinth: 30-50 cm base course; gwatt: Fable's log_corner at the outer corners of
// the timber storeys (the 30 cm fascia / verge boards are Fable's new default parts, no flag)
export const ART = new Set((Q.get('art') || '').split(',').filter(Boolean));
if (ART.has('all')) for (const k of ['wood', 'relief', 'eaves', 'plinth', 'gwatt']) ART.add(k);
const FAB_OFF = typeof location !== 'undefined' && new URLSearchParams(location.search).get('fab') === '0';   // [fab]
const FB_OLD = typeof location !== 'undefined' && new URLSearchParams(location.search).get('fb') === 'old';   // [bldg]
export const GSTAT = { open: 0, door: 0, corner: 0 };   // [ground] kit openings / doors / log corners dropped (chaletKit.gstat)
export const plinthH = (seed) => (ART.has('plinth') ? 0.30 + 0.2 * hb(seed, 13) : 0.28 + 0.3 * hb(seed, 13));
const MARGIN = 40, MOVE = 20;
// [ckit v5] ?ckitro=1: kit meshes before the buildings (early-z test; not -1: perf.js / bench.js read -1 as the sky)
const KIT_RO = Q.get('ckitro') === '1' ? -0.5 : 0,   // measured: -0.5 (kit first) was 0.1-0.2 ms slower at house2m: default 0
      KIT_RO_A = 0.5;   // alpha-tested cards after the opaque buildings
// LOD bands per geometry key [LOD0 to, LOD1 to, cull] (m). Tighter than kit.json (80 / 250 / 1200, cull 300-700): the
// whole circle around the camera is drawn (no per-instance frustum test), and beyond ~200 m the painted facade and the old
// generated parts read the same at a few pixels per part. Balustrades and shutters leave LOD0 early (vertex-heavy).
const BAND = {
  railW: [22, 70, 150], railF: [22, 70, 150], railFf: [22, 70, 150], railG: [22, 70, 150], railGc: [22, 70, 150], railI: [22, 70, 150], railIc: [22, 70, 150],
  slabW: [40, 80, 150], slabWc: [40, 80, 150], slabC: [40, 80, 150], slabCc: [40, 80, 150],
  post: [25, 70, 70], bracket: [25, 70, 70],
  rafter: [40, 120, 120], purlin: [40, 120, 120], strut: [40, 120, 120], corbel: [40, 120, 120],
  gable: [60, 120, 220], gablec: [60, 120, 220], eaveb: [60, 120, 220], gutter: [50, 100, 150], snow: [50, 100, 150],
  winT: [40, 90, 160], winM: [40, 90, 160], shC: [22, 100, 100], shH: [22, 100, 100], shO: [22, 100, 100],
  chim: [60, 150, 300], dorm: [60, 150, 300], garage: [50, 120, 120], barn: [50, 120, 120], door: [50, 120, 120], doorC: [50, 120, 120],
  plinth: [40, 120, 120], band: [40, 120, 120],
  gwatt: [20, 70, 70],                                                         // [art] notched log ends (?art=gwatt)
};
// [ckit v5] test knob: ?ckband=0.8 scales every band and cull (both sides read BAND / CULL)
{ const sc = +(Q.get('ckband') || 1); if (sc !== 1) for (const k in BAND) BAND[k] = BAND[k].map((x) => Math.round(x * sc)); }
// hand-over distances used by buildings2.js (painted frames / shutters; old parts by part code) = the culls above
const ROOFK = new Set(['chim', 'dorm', 'snow']);
export const CULL = { win: BAND.winT[2], shut: BAND.shC[2], balc: BAND.slabW[2], snow: BAND.snow[2], fascia: BAND.eaveb[2], chim: BAND.chim[2], dorm: BAND.dorm[2] };
// shared by the buildings2 materials (walls, old parts) and the kit material: placement centre (x, z), margin, on
export const kitU = { uKitP: { value: new THREE.Vector4(0, 0, 0, 0) } };   // placement centre x, z, y; w = kit on

// ---- GLSL shared by both sides (needs uCamPos) ----
export const KIT_GLSL = /* glsl */`
uniform vec4 uKitP;
// share of the kit for a building anchor a (world): 0 outside the placement radius of this part, fades out over the
// last 15 % of its cull distance
// [ckit] Alain 2026-12-21 'houses spawn in and out' (Mirage dive into Grindelwald): the test used the horizontal distance to
// the placement centre only, while rebuild() keeps a part only within its cull distance in 3D (and the camera was 300 m up
// when it placed): balconies, chimneys and fascias were taken off the painted buildings with no kit part in their place
// until the next swap. Now the same 3D test as rebuild() (the anchor is never nearer than the building's box).
float kitF(vec3 a, float cull) {
  if (uKitP.w < 0.5) return 0.0;
  return step(length(a - vec3(uKitP.x, uKitP.z, uKitP.y)), cull) * (1.0 - smoothstep(cull * 0.85, cull, length(a - uCamPos)));
}
float kitHash(vec3 a) { vec3 q = fract(vec3(a.xzx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
bool kitOn(vec3 a, float cull) { return kitF(a, cull) > kitHash(a); }
`;
// collapse a vertex (whole triangles go: every vertex of an instance / part carries the same anchor)
export const KIT_GONE = 'gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return;';

// ---- float32 emulation of the shader's hashes (the window layout must land on the painted openings) ----
const f = Math.fround;
const fr = (x) => f(x - Math.floor(x));
const C3333 = f(33.33), C1031 = f(0.1031);
export function hs2(px, py) {
  px = f(px); py = f(py);
  let qx = fr(f(px * C1031)), qy = fr(f(py * C1031)), qz = qx;
  const d = f(f(f(qx * f(qy + C3333)) + f(qy * f(qz + C3333))) + f(qz * f(qx + C3333)));
  qx = f(qx + d); qy = f(qy + d); qz = f(qz + d);
  return fr(f(f(qx + qy) * qz));
}
// per-building hash, sin-free so JS reproduces it (GLSL: hb(seed, k) in buildings2.js)
export const hb = (s, k) => hs2(f(f(s * 61) + k), k);
export const snapA = (x) => Math.round(x * 4) / 4;   // anchors on a 0.25 m grid: exact in float32 after the chunk offset

// ---- kit material codes (per vertex) ----
const MCODE = { wood: 0, plaster: 1, trim: 2, stone: 3, paint: 4, shutter: 5, frame: 6, glass: 7, slate: 8, roof: 9, galv: 10, iron: 11, conc: 12, flora: 13 };

// geometry keys: components (GLB node, part spec, cap = start/end cap of a tiled run, h offset, dropped materials)
const KEYS = {
  slabW: [{ node: 'balc_slab_wood.seg' }], slabWc: [{ node: 'balc_slab_wood.cap', cap: true }],
  slabC: [{ node: 'balc_slab_conc.seg' }], slabCc: [{ node: 'balc_slab_conc.cap', cap: true }],
  railW: [{ node: 'balc_rail_wood.seg' }], railF: [{ node: 'balc_rail_flower.seg', drop: 'flora' }],
  railFf: [{ node: 'balc_rail_flower.seg', only: 'flora' }],                   // [ckit v5] geranium cards: own alpha-tested material
  railG: [{ node: 'balc_rail_glass.seg' }], railGc: [{ node: 'balc_rail_glass.cap', cap: true }],
  railI: [{ node: 'balc_rail_glass.seg', drop: 'glass' }], railIc: [{ node: 'balc_rail_glass.cap', cap: true, drop: 'glass' }],
  post: [{ node: 'balc_post.body' }], bracket: [{ node: 'balc_bracket.body' }],
  rafter: [{ node: 'rafter.body' }], purlin: [{ node: 'purlin.body' }], strut: [{ node: 'eave_bracket_strut.body' }], corbel: [{ node: 'eave_bracket_corbel.body' }],
  gable: [{ node: 'gable_board.seg' }], gablec: [{ node: 'gable_board.cap', cap: true }], eaveb: [{ node: 'eave_board.seg' }],
  gutter: [{ node: 'gutter.seg' }], snow: [{ node: 'snow_guard.seg' }],
  winT: [{ node: 'win_frame.lining' }, { node: 'win_frame.sash' }, { node: 'win_frame.sill' }],
  winM: [{ node: 'win_frame.sash' }, { node: 'win_surround.surround' }, { node: 'win_surround.sill' }],
  shC: [{ node: 'shutter_closed.body' }], shH: [{ node: 'shutter_half.body' }], shO: [{ node: 'shutter_open.body' }],
  chim: [{ node: 'chimney.body' }], dorm: [{ node: 'dormer.body' }],
  garage: [{ node: 'garage_door.body' }], barn: [{ node: 'barn_door.body' }],
  door: [{ node: 'door_entry.body' }], doorC: [{ node: 'door_entry.body' }, { node: 'canopy.body', hOff: 2.55 }],
  plinth: [{ node: 'plinth.seg' }], band: [{ node: 'storey_band.seg' }],
  gwatt: [{ node: 'log_corner.body' }],                                        // [art] Gwaett (Fable, 0.44 m module)
};
const partOf = (node) => node.split('.')[0];

// ---- GLB reader: node name -> [{ pos, nor, uv, ao, idx, mat }] ----
async function readGLB(url) {
  const buf = await (await fetch(url)).arrayBuffer(), dv = new DataView(buf);
  const jl = dv.getUint32(12, true), J = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl)));
  const bin = 20 + jl + 8;
  const acc = (i) => {
    const A = J.accessors[i], V = J.bufferViews[A.bufferView], off = bin + (V.byteOffset || 0) + (A.byteOffset || 0);
    const nc = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[A.type], sz = { 5126: 4, 5125: 4, 5123: 2, 5121: 1 }[A.componentType], step = V.byteStride || sz * nc;
    const out = new Float32Array(A.count * nc);
    for (let k = 0; k < A.count; k++) for (let c = 0; c < nc; c++) {
      const o = off + k * step + c * sz;
      let v = A.componentType === 5126 ? dv.getFloat32(o, true) : A.componentType === 5125 ? dv.getUint32(o, true) : A.componentType === 5123 ? dv.getUint16(o, true) : dv.getUint8(o);
      if (A.normalized) v /= A.componentType === 5123 ? 65535 : 255;
      out[k * nc + c] = v;
    }
    return { a: out, nc };
  };
  const res = new Map();
  for (const n of J.nodes) {
    if (n.mesh == null) continue;
    res.set(n.name, J.meshes[n.mesh].primitives.map((pr) => {
      const P = acc(pr.attributes.POSITION).a, N = acc(pr.attributes.NORMAL).a;
      const T = pr.attributes.TEXCOORD_0 != null ? acc(pr.attributes.TEXCOORD_0).a : new Float32Array(P.length / 3 * 2);
      const Cc = pr.attributes.COLOR_0 != null ? acc(pr.attributes.COLOR_0) : null;
      const ao = new Float32Array(P.length / 3); for (let k = 0; k < ao.length; k++) ao[k] = Cc ? Cc.a[Cc.nc * k] : 1;
      const idx = pr.indices != null ? acc(pr.indices).a : Float32Array.from({ length: P.length / 3 }, (_, i) => i);
      return { pos: P, nor: N, uv: T, ao, idx, mat: pr.material != null ? J.materials[pr.material].name : 'wood' };
    }));
  }
  return res;
}

// deformation coefficient per vertex and axis: x' = x + (P - D) * c (P - D per instance in iK)
function coef(x, sp, cap) {
  if (!sp) return 0;
  const m = sp.mode;
  if (m === 'tile') return cap ? 0 : Math.max(x - (sp.lo || 0), 0) / (sp.L - (sp.lo || 0));
  if (m === 'scale') return x / sp.default;
  if (m === 'slice') { const t = Math.min(1, Math.max(0, (x - sp.lo) / (sp.hi - sp.lo))); return sp.origin === 'centre' ? t - 0.5 : t; }
  return 0;
}
let EL = new Set(); EL.base = 1;
function buildGeom(spec, glb, comps, cullK, lod) {
  const P = [], N = [], T = [], Cc = [], M = [], I = [];
  let base = 0;
  for (const cp of comps) {
    const prims = glb.get(cp.node); if (!prims) continue;
    const sp = spec.parts[partOf(cp.node)] || {}, cull = cullK, hOff = cp.hOff || 0;
    for (const pr of prims) {
      if ((cp.drop && pr.mat === cp.drop) || (cp.only && pr.mat !== cp.only)) continue;
      const nv = pr.pos.length / 3;
      for (let k = 0; k < nv; k++) {
        const a = pr.pos[3 * k], h = pr.pos[3 * k + 1], d = pr.pos[3 * k + 2];   // glTF X = a, Y = h, Z = d
        P.push(a, h + hOff, d); N.push(pr.nor[3 * k], pr.nor[3 * k + 1], pr.nor[3 * k + 2]); T.push(pr.uv[2 * k], pr.uv[2 * k + 1]);
        Cc.push(coef(a, sp.a, cp.cap), hOff ? 0 : coef(h, sp.h, false), coef(d, sp.d, false));
        M.push(MCODE[pr.mat] ?? 0, pr.ao[k] / (EL.has(partOf(cp.node)) ? EL.base : 1), cull);   // [ckit v5] edgeLight
      }
      for (let k = 0; k < pr.idx.length; k++) I.push(pr.idx[k] + base);
      base += nv;
    }
  }
  if (!I.length) return null;
  return { P: new Float32Array(P), N: new Float32Array(N), T: new Float32Array(T), C: new Float32Array(Cc), M: new Float32Array(M), I: base > 65535 ? new Uint32Array(I) : new Uint16Array(I), tris: I.length / 3 };
}

// ---- kit vertex shader (fragment: buildings2 FRAG with #define KIT) ----
export const KIT_VERT = /* glsl */`
${CURV_VERT}
${KIT_GLSL}
attribute vec3 aPos, aNor, aC, aM; attribute vec2 aUV;
attribute vec4 i0, i1, i2, iK, iB, iR, iS, iA;
varying vec3 vW, vN; varying vec4 vB, vR; varying vec3 vU; varying float vO; varying vec2 vX;
varying vec4 vS; varying vec3 vWall;
void main() {
  if (!kitOn(vec3(iA.x, iB.z, iA.y), aM.z)) { ${KIT_GONE} }
  float msk = iK.w;                                   // shutters of a window group: 1 = drop a < 0, 2 = drop a > 0
  if ((msk > 0.5 && msk < 1.5 && aPos.x < -0.005) || (msk > 1.5 && aPos.x > 0.005)) { ${KIT_GONE} }
  vec3 p = aPos + iK.xyz * aC;
  vec3 X = i0.xyz, Y = i1.xyz, Z = i2.xyz, O = vec3(i0.w, i1.w, i2.w);
  vec3 wl = O + X * p.x + Y * p.y + Z * p.z;
  vec4 wp = modelMatrix * vec4(wl, 1.0);
  vW = wp.xyz;
  vN = normalize(X * aNor.x + Y * aNor.y + Z * aNor.z);
  vB = vec4(iB.z, 0.0, iB.x * 4.0, iB.y);             // ground y, -, code (variant row * 4), floors + seed
  vR = iR; vU = vec3(aUV, aM.x); vO = aM.y;
  vX = vec2(dot(cross(X, Y), Z) < 0.0 ? -1.0 : 1.0, iB.w);
  vS = iS; vWall = vec3(Z.x, Z.z, dot(wl.xz - O.xz, Z.xz));
  gl_Position = projectionMatrix * eyeOf(curved(wp));
}`;

// ---- textures: detail maps packed (A: wood, plaster, stone, slate; B: paint, galv), flora mask as is ----
async function loadTex(base) {
  const get = async (n) => {
    const r = await fetch(base + 'tex/' + n + '.png'); if (!r.ok) throw new Error('kit tex ' + n);
    const bm = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    const cv = new OffscreenCanvas(bm.width, bm.height), g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(bm, 0, 0); bm.close(); return g.getImageData(0, 0, cv.width, cv.height);
  };
  const [w, pl, st, sl, pa, ga, fl] = await Promise.all(['wood_detail', 'plaster_detail', 'stone_detail', 'slate_detail', 'paint_detail', 'galv_detail', 'flora_mask'].map(get));
  const S = 256, pack = (chs) => {
    const d = new Uint8Array(S * S * 4);
    for (let i = 0; i < S * S; i++) for (let c = 0; c < 4; c++) { const im = chs[c]; d[4 * i + c] = im ? im.data[4 * ((Math.floor(i / S) % im.height) * im.width + (i % S) % im.width)] : 255; }
    return d;
  };
  const tex = (data) => {
    const t = new THREE.DataTexture(data, S, S, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
  };
  const flora = new Uint8Array(fl.data.buffer.slice(0));
  return { A: tex(pack([w, pl, st, sl])), B: tex(pack([pa, ga, null, null])), F: tex(fl.width === S ? flora : pack([fl, fl, fl, fl])) };
}

// =====================================================================================================================
// placement (CHALET_CONTRACT.md "Records and parameters -> parts and placement"; Python twin: render_chalet_sheet.py)
// =====================================================================================================================
const ST = 32;
let DL = Infinity;                // [ckit v5] end of the current scheduler slice: the generators yield when it has passed
const GWATT = ART.has('gwatt');   // [art] 11 cm boards -> 27.5 cm                    // floats per instance: i0 i1 i2 (basis + origin), iK, iB, iR, iS, iA
const CHALET_FAM = new Set([0, 1, 5, 10]);
const WOODTRIM = (t) => t !== 4 && t !== 6 && t !== 8 && t !== 9;
const GUTTER_T = new Set([3, 4, 6, 7, 11]);
const tOf = (n) => [n[1], -n[0]];             // part a axis (to the right seen from outside) from the outward normal (xz)

class Placer {
  constructor(spec, S, ox, oz) {
    this.spec = spec; this.S = S; this.ox = ox; this.oz = oz; this.out = new Map(); this.tris = 0;
    this.Bc = [S.row, S.sw, S.minY, 0]; this.Rc = S.roof; this.A = [S.ax + ox, S.az + oz, 0, 0];
  }
  basis(t, n, tilt, roll) {
    if (roll) { const c = Math.cos(roll), s = Math.sin(roll); return [[c * t[0], s, c * t[1]], [-s * t[0], c, -s * t[1]], [n[0], 0, n[1]]]; }
    if (tilt) { const c = Math.cos(tilt), s = Math.sin(tilt); return [[t[0], 0, t[1]], [s * n[0], c, s * n[1]], [c * n[0], -s, c * n[1]]]; }
    return [[t[0], 0, t[1]], [0, 1, 0], [n[0], 0, n[1]]];
  }
  // P - D per axis (a, h, d) for a part spec and parameters
  K(part, prm, dA) {
    const sp = this.spec.parts[part], g = (ax) => { const s = sp[ax]; if (!s || (s.mode !== 'slice' && s.mode !== 'scale')) return 0; const v = prm && prm[s.param]; return v == null ? 0 : v - s.default; };
    return [dA ?? g('a'), g('h'), g('d')];
  }
  put(key, O, B, K, mask, flags, shade) {
    let a = this.out.get(key); if (!a) this.out.set(key, a = []);
    const [X, Y, Z] = B, x = O[0] + this.ox, z = O[2] + this.oz;
    a.push(X[0], X[1], X[2], x, Y[0], Y[1], Y[2], O[1], Z[0], Z[1], Z[2], z, K[0], K[1], K[2], mask || 0,
      this.Bc[0], this.Bc[1], this.Bc[2], flags || 0, this.Rc[0], this.Rc[1], this.Rc[2], this.Rc[3],
      shade ? shade[0] : 0, shade ? shade[1] : 0, shade ? shade[2] : 0, shade ? shade[3] : 0, this.A[0], this.A[1], 0, 0);
  }
  // one part at O ([x, y, z] chunk-local), frame (t, n)
  single(key, part, O, n, prm, o = {}) {
    this.put(key, O, this.basis(tOf(n), n, o.tilt, o.roll), this.K(part, prm), o.mask, o.flags, o.shade);
  }
  // tiled run of length S from O along t (with tilt or roll); caps per spec or o.caps
  run(key, capKey, part, O, n, S, prm, o = {}) {
    const sp = this.spec.parts[part], ta = sp.a; if (S < 0.3) return;
    let nn = Math.max(1, Math.round(S / ta.L)), l = S / nn;
    if (l > ta.max) nn++; else if (l < ta.min && nn > 1) nn--;
    l = S / nn;
    const B = this.basis(tOf(n), n, o.tilt, o.roll), X = B[0], K = this.K(part, prm, l - ta.L);
    for (let i = 0; i < nn; i++) this.put(key, [O[0] + X[0] * i * l, O[1] + X[1] * i * l, O[2] + X[2] * i * l], B, K, 0, o.flags, o.shade);
    const caps = o.caps || sp.cap || {};
    if (capKey) {
      const Kc = this.K(part, prm, 0);
      if (caps.start) this.put(capKey, O, B, Kc, 0, o.flags, o.shade);
      if (caps.end) this.put(capKey, [O[0] + X[0] * S, O[1] + X[1] * S, O[2] + X[2] * S], [[-X[0], -X[1], -X[2]], B[1], B[2]], Kc, 0, o.flags, o.shade);
    }
  }
}

// the facade fragment shader's window layout (buildings2.js FRAG, facade branch), wall by wall: same bays, groups, fill,
// tiny / attic / stair windows, door and garage exclusions and the same hashes, so the frames land on the painted glass
function facadeOpenings(S, W) {
  const v = S.v, F = S.F, typ = S.typ, res = [];
  if (typ === 2 || typ === 12) return res;
  const SH = f(v.SH), sill = f(v.sill), shutP = f(v.shut), maxG = f(v.maxG || F.maxG), seed = S.seed, floorsN = S.floorsN;
  const L = W.L, top = W.top, eave = W.eave, gable = W.gable ? 1 : 0;
  const grid = F.grid > 0.5, shop = v.shop > 0.5;
  if (typ === 8 && L < 9 && top > 14) return res;                       // church tower: belfry, no windows
  const ww = f(f(v.ww) * f(0.9 + 0.2 * hb(seed, 41))), wh = f(f(v.wh) * f(0.92 + 0.16 * hb(seed, 43)));
  const wid = Math.floor(f(f(L * 7) + f(top * 3)));
  const bay = f(f(v.bay || F.bay) * (gable || grid ? 1 : f(1.35)));
  const nB = Math.max(1, Math.floor(f(L / bay))), bw = f(L / nB);
  const doorU = L * (0.28 + 0.44 * hb(seed, 23));
  const garW = typ === 9 ? 4.0 : 2.5, gU = doorU < L * 0.5 ? L - garW * 0.5 - 0.7 : garW * 0.5 + 0.7;
  const gAt = (u) => (W.g ? f(W.g[0] + (W.g[1] - W.g[0]) * Math.min(1, Math.max(0, u / L))) : -9);   // [ground] = the shader's mix()
  const hasGar = W.door && L > 7 && hb(seed, 29) < f(F.garage) && (!W.g || gAt(gU) < 0.15);
  const stairCi = FB_OLD && grid && !gable && L > 12 ?   // [bldg] c30: no half-storey stair column
    Math.floor(f(hb(seed, 5) * nB)) : -1;
  const hasShB = hb(seed, 9.9) < shutP;
  const mul = 0.12;
  const rowOK = (rw, attic) => {
    if (typ === 9 || (typ === 8 && rw > 0)) return false;   // halls: plain bands of glass painted by the shader, no house windows
    return floorsN < 0.5 || rw < Math.max(floorsN, Math.floor(eave / SH) - (FB_OLD || FAB_OFF ? 1 : 0)) || attic;   // [fab] = the shader
  };
  const okTop = (tp, gc, gw) => {
    const ee = Math.max(Math.abs(2 * (gc - gw * 0.5) / L - 1), Math.abs(2 * (gc + gw * 0.5) / L - 1));
    return gable ? tp <= eave + (top - eave) * (1 - ee) - 0.45 : tp <= eave - 0.35;
  };
  const blocked = (rw, u0, u1) => (W.door && rw === 0 && u1 > doorU - 1.2 && u0 < doorU + 1.2) || (hasGar && rw === 0 && u1 > gU - garW * 0.5 - 0.4 && u0 < gU + garW * 0.5 + 0.4);
  for (let rw = 0; rw * SH < top; rw++) {
    const attic = !!gable && rw * SH + sill > eave - 0.2;
    for (let ci = 0; ci < nB; ci++) {
      const hkx = f(f(ci + f(wid * f(0.37))) + f(seed * 53)), hky = f(f(rw * f(3.1)) + gable * 17);
      const h1 = hs2(hkx, hky), h2 = hs2(f(hkx + f(7.7)), f(hky + f(7.7))), h3 = hs2(f(hkx + f(3.3)), f(hky + f(3.3)));
      let fill = f(gable ? F.fillG : F.fillE); if (rw === 0 && !grid) fill = f(fill * f(0.6));
      let nG = grid ? 1 : 1 + Math.floor(f(h2 * maxG)), sww = ww, swh = wh, ssill = sill;
      if (attic) { sww *= 0.75; swh *= 0.72; nG = Math.min(nG, 2); ssill = sill + 0.15; }
      const tiny = !grid && h1 > fill && h1 < f(fill + f(F.tiny));
      if (tiny) { nG = 1; sww = 0.42; swh = 0.55; ssill = 1.35; }
      if (shop && rw === 0 && L > 5) continue;                          // shop windows: painted only
      const stair = ci === stairCi;
      if (stair) { if (rw > 0) continue; sww = 0.6; swh = 1.0; }
      if (!(h1 < fill || tiny || stair)) continue;
      const gw = nG * sww + (nG - 1) * mul; if (gw > bw - 0.2) continue;
      const gx = (bw - gw) * (grid ? 0.5 : 0.15 + 0.7 * h3), gc = ci * bw + gx + gw * 0.5;
      // stair windows sit half a storey up (fyy = mod(h + SH / 2, SH)): one per storey slot
      const slots = stair ? [] : [[rw, rw * SH + ssill]];
      if (stair) for (let j = 1; j * SH - SH * 0.5 + ssill + swh < top; j++) { const yb = j * SH - SH * 0.5 + ssill; slots.push([Math.floor((yb + swh * 0.5) / SH), yb]); }
      for (const [r, yb] of slots) {
        if (!rowOK(r, attic) || !okTop(r * SH + ssill + swh, gc, gw)) continue;
        const sh = hasShB && !tiny && !stair;
        for (let wi = 0; wi < nG; wi++) {
          const u = ci * bw + gx + wi * (sww + mul) + sww * 0.5;
          if (blocked(r, u - sww * 0.5, u + sww * 0.5)) continue;
          let yw = yb;                                                               // [ground] below local ground + 0.3 m:
          const gWn = Math.max(gAt(u - sww * 0.5), gAt(u + sww * 0.5)), gC = FB_OLD ? 0.3 : 0.5;   // [bldg] highest ground under the width
          if (W.g && yb < gWn + gC) {                                                // [bldg] lifted up to 0.6 m (= the shader), else dropped
            const d = gWn + gC - yb;
            if (FB_OLD || d > Math.min(0.6, SH - ssill - swh - 0.1)) { GSTAT.open++; continue; }
            yw = yb + d; GSTAT.lift = (GSTAT.lift || 0) + 1;
          }
          let st = 1;
          if (sh) st = hs2(f(f(hkx + f(wi * f(1.7))) + 5), f(f(hky + f(wi * f(1.7))) + 5));
          res.push({ u, y: yw, w: sww, h: swh, r, sh, st, wi, nG });
        }
      }
    }
  }
  return res;
}

// point (u, y) inside the wall's triangles (u from the plane start, y above ground)
// [insp] the plane offset of the wall piece under (u, y) (W.toff), null where there is no wall
function wallOff(W, u, y) {
  const T = W.tris;
  for (let i = 0, j = 0; i < T.length; i += 6, j++) {
    const x0 = T[i], y0 = T[i + 1], x1 = T[i + 2], y1 = T[i + 3], x2 = T[i + 4], y2 = T[i + 5];
    const d = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2); if (Math.abs(d) < 1e-9) continue;
    const l0 = ((y1 - y2) * (u - x2) + (x2 - x1) * (y - y2)) / d, l1 = ((y2 - y0) * (u - x2) + (x0 - x2) * (y - y2)) / d;
    if (l0 > -0.01 && l1 > -0.01 && 1 - l0 - l1 > -0.01) return W.toff ? W.toff[j] : 0;
  }
  return null;
}
function inWall(W, u, y) {
  const T = W.tris;
  for (let i = 0; i < T.length; i += 6) {
    const x0 = T[i], y0 = T[i + 1], x1 = T[i + 2], y1 = T[i + 3], x2 = T[i + 4], y2 = T[i + 5];
    const d = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2); if (Math.abs(d) < 1e-9) continue;
    const l0 = ((y1 - y2) * (u - x2) + (x2 - x1) * (y - y2)) / d, l1 = ((y2 - y0) * (u - x2) + (x0 - x2) * (y - y2)) / d;
    if (l0 > -0.01 && l1 > -0.01 && 1 - l0 - l1 > -0.01) return true;
  }
  return false;
}

// [insp] the whole placement of one building at once (kit inspector audit, ?kitdbg=1)
export function placeNow(spec, S, ox, oz) { const keep = DL; DL = Infinity; try { const g = place(spec, S, ox, oz); let r; while (!(r = g.next()).done); return r.value; } finally { DL = keep; } }
function* place(spec, S, ox, oz) {   // generator: yields per wall (big hotels have 100+ walls)
  const P = new Placer(spec, S, ox, oz), v = S.v, typ = S.typ, minY = S.minY;
  const SH = v.SH, baseH = S.woodFrom > 0 ? S.woodFrom : v.base * SH;
  const idiomF = S.idiom === 1 ? 1 : 0, barn = typ === 2 || typ === 12;
  const flags = (trim, depth) => idiomF + (trim ? 2 : 0) + 4 * depth;
  const balcByWall = new Map(); for (const B of S.balc) (balcByWall.get(B.wall) || balcByWall.set(B.wall, []).get(B.wall)).push(B);
  // analytic shadow inputs for a wall-mounted part at (u, y): overhang, roof edge height, the balcony slab above
  const shade = (W, u, y) => {
    const e2 = Math.abs(2 * u / Math.max(W.L, 0.1) - 1), topU = W.gable ? W.eave + Math.max(W.top - W.eave, 0) * (1 - e2) : W.top;
    let sy = 0, sd = 0;
    for (const B of balcByWall.get(W.id) || []) if (B.yr > y + 0.3 && (!sy || B.yr < sy - minY) && u > B.ua - 0.2 && u < B.ub + 0.2) { sy = B.y; sd = B.D; }
    return [W.ovS, minY + topU, sy, sd];
  };
  const Wp = (W, u) => [W.n0[0] * W.off + W.ts[0] * (W.u0 + u), W.n0[1] * W.off + W.ts[1] * (W.u0 + u)];
  const kitPlH = Math.abs(S.plinthTop) > 0 ? Math.abs(S.plinthTop) : plinthH(S.seed);   // [art] plinth flag
  let nOp = 0; const corners = new Set();
  for (const W of S.walls) {
    const n = W.n;
    // windows + shutters on the painted openings
    for (const o of facadeOpenings(S, W)) {
      if (performance.now() > DL) yield;                                         // [ckit v5] step deadline (big hotel walls)
      // [insp] the frame's whole width (lining 0.14 m each side + 0.06 m margin) must lie on the wall: 0.45 w let wide
      // windows hang up to ~0.3 m past a wall end or across a gap between two pieces of the same plane
      const hw = INSP.fix ? o.w * 0.5 + 0.2 : o.w * 0.45, yb0 = INSP.fix ? o.y - 0.08 : o.y + 0.03, yt0 = INSP.fix ? o.y + o.h + 0.08 : o.y + o.h - 0.03;
      if (!inWall(W, o.u - hw, yb0) || !inWall(W, o.u + hw, yb0) || !inWall(W, o.u - hw, yt0) || !inWall(W, o.u + hw, yt0) || (INSP.fix && !inWall(W, o.u, yb0))) continue;
      // [insp] all four corners on one wall piece (same offset within 5 cm); the frame goes onto that piece
      let dOff = 0;
      if (INSP.fix) { const c = [[o.u - hw, yb0], [o.u + hw, yb0], [o.u - hw, yt0], [o.u + hw, yt0], [o.u, o.y + o.h * 0.5]].map(([uu, yy]) => wallOff(W, uu, yy)); if (c.some((x) => x == null || Math.abs(x - c[4]) > 0.05)) continue; dOff = c[4]; }
      const p0 = Wp(W, o.u), p = [p0[0] + W.n0[0] * dOff, p0[1] + W.n0[1] * dOff], O = [p[0], minY + o.y, p[1]], prm = { w: o.w, wh: o.h }, sh = shade(W, o.u, o.y);
      P.single(o.y >= baseH - 0.05 ? 'winT' : 'winM', 'win_frame', O, n, prm, { shade: sh, flags: flags(false, 3) });
      if (o.sh) {
        if (INSP.fix && o.st >= 0.14 && !(inWall(W, o.u - o.w * 1.12, o.y + o.h * 0.5) && inWall(W, o.u + o.w * 1.12, o.y + o.h * 0.5))) continue;   // [insp] open shutters off the wall end
        const st = o.st < 0.07 ? 'shC' : o.st < 0.14 ? 'shH' : 'shO';
        let mask = 0;
        if (st !== 'shC' && o.nG > 1) {
          if (o.wi > 0 && o.wi < o.nG - 1) continue;
          // window 0 keeps its low-u side; a runs along -flip * u
          const lowA = W.flip > 0 ? 1 : 2;   // 1 = drop a < 0 (keep a > 0)
          mask = o.wi === 0 ? lowA : 3 - lowA;
        }
        P.single(st, st === 'shC' ? 'shutter_closed' : st === 'shH' ? 'shutter_half' : 'shutter_open', O, n, prm, { mask, shade: sh, flags: flags(false, 3) });
      }
    }
    yield;
    if (!W.ground) continue;
    // doors: entrance (+ canopy on chalet-family houses), garage, barn doors
    const spans = [];
    if (W.door) {
      const L = W.L, doorU = L * (0.28 + 0.44 * hb(S.seed, 23));
      if (barn) {
        const garageShed = v.ww > 1.9, dW = garageShed ? 2.4 : 2.7, dH = garageShed ? 2.1 : 2.8;
        const us = [doorU]; if (L > 11 && hb(S.seed, 31) < 0.5) us.push(L * 0.8);
        for (const u of us) {
          if (!inWall(W, u, 1.0)) continue;
          const p = Wp(W, u);
          P.single(garageShed ? 'garage' : 'barn', garageShed ? 'garage_door' : 'barn_door', [p[0], minY, p[1]], n, { w: dW, H: dH }, { shade: shade(W, u, 0), flags: flags(false, 3) });
          spans.push([u - dW * 0.5 - 0.1, u + dW * 0.5 + 0.1]);
        }
      } else {
        const gD = W.g ? W.g[0] + (W.g[1] - W.g[0]) * Math.min(1, Math.max(0, doorU / L)) : -9;   // [ground] door only at floor level
        const gMax = FB_OLD ? 0.15 : 0.9;                                          // [bldg] c34: door on the local ground, up to 0.9 m up
        if (gD >= gMax) GSTAT.door++;
        if (inWall(W, doorU, 1.0) && gD < gMax) {
          const p = Wp(W, doorU), fam = CHALET_FAM.has(typ);
          P.single(fam ? 'doorC' : 'door', 'door_entry', [p[0], minY + (FB_OLD ? 0 : Math.max(0, gD)), p[1]], n, null, { shade: shade(W, doorU, 0), flags: flags(false, 3) });
          spans.push([doorU - 0.62, doorU + 0.62]);
        }
        const garW = typ === 9 ? 4.0 : 2.5, garH = typ === 9 ? 3.8 : 2.15, gU = doorU < L * 0.5 ? L - garW * 0.5 - 0.7 : garW * 0.5 + 0.7;
        const gG = W.g ? W.g[0] + (W.g[1] - W.g[0]) * Math.min(1, Math.max(0, gU / L)) : -9;
        if (L > 7 && hb(S.seed, 29) < S.F.garage && inWall(W, gU, 1.0) && gG < 0.15) {
          const p = Wp(W, gU);
          P.single('garage', 'garage_door', [p[0], minY, p[1]], n, { w: garW, H: garH }, { shade: shade(W, gU, 0), flags: flags(false, 3) });
          spans.push([gU - garW * 0.5 - 0.1, gU + garW * 0.5 + 0.1]);
        }
      }
    }
    // plinth (granite base course) on ground-standing walls, cut around the doors
    if (!(barn && baseH < 0.5)) {
      spans.sort((a, b) => a[0] - b[0]);
      let u = 0; const segs = [];
      for (const [a, b] of spans) { if (a > u) segs.push([u, a]); u = Math.max(u, b); }
      if (u < W.L) segs.push([u, W.L]);
      for (const [a, b] of segs) {
        if (b - a < 0.5) continue;
        // runs go along a = -flip * u: start at the high-u end when flip > 0
        const s0 = W.flip > 0 ? b : a, p = Wp(W, s0);
        P.run('plinth', null, 'plinth', [p[0], minY, p[1]], n, b - a, { T: kitPlH }, { flags: flags(false, 3) });
      }
    }
    // [art] ?art=gwatt: Fable's log_corner at the convex corners of the timber storeys (one per corner, from the wall
    // whose a axis runs into the wall from that corner; mirrored at the other end), tiled up in 0.44 m modules from the
    // first full course above the plaster / plinth to the eave of the lower of the two walls
    if (GWATT && !barn && CHALET_FAM.has(typ) && W.L > 2.5) {
      for (const u of [0, W.L]) {
        const p = Wp(W, u), key = Math.round(p[0] * 5) + '_' + Math.round(p[1] * 5);
        if (corners.has(key)) continue;
        const into = (u === 0 ? 1 : -1) * (W.flip > 0 ? -1 : 1);                  // +1: a runs into the wall from here
        const ad = tOf(n), aIn = [ad[0] * into, ad[1] * into];                     // horizontal direction into this wall
        // the other wall at this corner: convex when its outward normal points past the corner (along -aIn)
        const W2 = S.walls.find((w) => w !== W && Math.abs(w.n[0] * n[0] + w.n[1] * n[1]) < 0.3 && [0, w.L].some((u2) => { const q = Wp(w, u2); return Math.abs(q[0] - p[0]) + Math.abs(q[1] - p[1]) < 0.3; }));
        if (!W2 || W2.n[0] * aIn[0] + W2.n[1] * aIn[1] > -0.7) continue;
        corners.add(key);
        const gC = W.g ? (u === 0 ? W.g[0] : W.g[1]) + 0.3 : 0;                    // [ground] not into the uphill terrain
        if (gC > Math.max(baseH, kitPlH)) GSTAT.corner++;
        const yTop = Math.min(W.gable ? W.eave : W.top, W2.gable ? W2.eave : W2.top) - 0.1, y0 = Math.ceil(Math.max(baseH, kitPlH, gC) / 0.22) * 0.22;
        if (yTop - y0 < 0.6) continue;
        const nn = Math.max(1, Math.round((yTop - y0) / 0.44)), l = (yTop - y0) / nn;
        const B = into > 0 ? P.basis(ad, n) : (() => { const b = P.basis(ad, n); return [b[0].map((x) => -x), b[1], b[2]]; })();
        for (let i = 0; i < nn; i++) P.put('gwatt', [p[0], minY + y0 + i * l, p[1]], B, [0, l - 0.44, 0], 0, flags(false, 3), null);
      }
    }
    // storey bands on the masonry storeys of the big alpine (idiom 1) buildings
    if (S.idiom === 1) for (let k = 1; k * SH < baseH - 0.1; k++) {
      const y = k * SH + 0.08; if (!inWall(W, W.L * 0.5, y)) continue;
      // [bldg] fab_G1 / G3: the band ran the full plane length L; where the wall is narrower at that height (stepped or
      // L-shaped LOD2 planes, walls cut by the ground fix) it stood metres out in the air past the corner. Only where the wall is
      let ua = 0, ub = W.L;
      if (!FB_OLD) { const st = 0.25, um = W.L * 0.5; ua = um; ub = um;
        while (ua - st >= 0 && inWall(W, ua - st, y - 0.05) && inWall(W, ua - st, y + 0.2)) ua -= st;
        while (ub + st <= W.L && inWall(W, ub + st, y - 0.05) && inWall(W, ub + st, y + 0.2)) ub += st;
        if (ua < st) ua = 0; if (ub > W.L - st) ub = W.L; if (ub - ua < 1.0) continue; }
      const p = Wp(W, W.flip > 0 ? ub : ua);
      P.run('band', null, 'storey_band', [p[0], minY + y, p[1]], n, ub - ua, null, { flags: flags(false, 3) });
    }
  }
  // balconies (the loop and depth of buildings2 balconies())
  let nY = 0;
  for (const B of S.balc) {
    if (performance.now() > DL) yield;                                         // [ckit v5]
    const W = S.walls.find((w) => w.id === B.wall); if (!W) continue;
    const n = W.n, t = tOf(n), rail = v.rail, conc = rail === 3, woodRail = rail === 0 || rail === 1;
    const sh = shade(W, (B.ua + B.ub) * 0.5, B.yr + 0.5), fl = flags(rail === 1, 3);
    // the run goes along a = -flip * u: it starts at the high-u end when flip > 0
    const S_ = B.ub - B.ua, p0 = Wp(W, W.flip > 0 ? B.ub : B.ua);
    const O = [p0[0], B.y, p0[1]], front = [p0[0] + n[0] * B.D, B.y, p0[1] + n[1] * B.D];
    P.run(conc ? 'slabC' : 'slabW', conc ? 'slabCc' : 'slabWc', conc ? 'balc_slab_conc' : 'balc_slab_wood', O, n, S_, { D: B.D }, { shade: sh, flags: fl });
    const flowers = woodRail && rail === 0 && hb(S.seed, 7.7 + B.s) < v.flowers;
    const rk = conc ? 'railG' : rail === 2 ? 'railI' : flowers ? 'railF' : 'railW', rp = conc || rail === 2 ? 'balc_rail_glass' : flowers ? 'balc_rail_flower' : 'balc_rail_wood';
    const rck = conc ? 'railGc' : rail === 2 ? 'railIc' : null;
    P.run(rk, rck, rp, front, n, S_, null, { shade: sh, flags: fl, caps: woodRail ? { start: false, end: false } : undefined });
    if (rk === 'railF') P.run('railFf', null, rp, front, n, S_, null, { shade: sh, flags: fl, caps: { start: false, end: false } });
    // side returns: from the wall out along n (left), from the front back along -n (right)
    const e = [p0[0] + t[0] * S_, p0[1] + t[1] * S_];
    for (const [rk2, rck2] of rk === 'railF' ? [[rk, rck], ['railFf', null]] : [[rk, rck]]) {
      P.run(rk2, rck2, rp, O, [-t[0], -t[1]], B.D, null, { shade: sh, flags: fl, caps: { start: false, end: false } });
      P.run(rk2, rck2, rp, [e[0] + n[0] * B.D, B.y, e[1] + n[1] * B.D], t, B.D, null, { shade: sh, flags: fl, caps: { start: false, end: false } });
    }
    if (woodRail) {
      for (const u of [0.06, S_ - 0.06]) P.single('post', 'balc_post', [front[0] + t[0] * u, B.y, front[2] + t[1] * u], n, null, { shade: sh, flags: fl });
      const nb = Math.max(2, Math.round(S_ / 2.2) + 1);
      for (let k = 0; k < nb; k++) { const u = 0.3 + (S_ - 0.6) * k / (nb - 1); P.single('bracket', 'balc_bracket', [p0[0] + t[0] * u, B.y, p0[1] + t[1] * u], n, { R: B.D - 0.2 }, { shade: sh, flags: fl }); }
    }
  }
  // eaves: rafter ends, purlin heads with knee braces / consoles
  const fam = CHALET_FAM.has(typ), gdeco = v.gdeco;
  for (const R of S.rafters) {
    if (performance.now() > DL) yield;                                         // [ckit v5]
    // every 0.9 m on the soffit stripes of the shader: world xz . e = 0.063 (mod 0.9)
    const W = S.walls.find((w) => w.id === R.wall); if (!W) continue;
    const k = W.ts[0] * R.e[0] + W.ts[1] * R.e[1]; if (Math.abs(k) < 0.5) continue;
    // [insp] R.ua / R.ub: the stretch of the wall where buildings2 kitEaves() found a real eave (R.n: its local outward normal)
    const q0 = Wp(W, 0), s0 = (q0[0] + ox) * R.e[0] + (q0[1] + oz) * R.e[1], ua = Math.max(0.25, R.ua ?? 0), ub = Math.min(W.L - 0.25, R.ub ?? W.L), Rn = R.n || W.n;
    if (ub <= ua) continue;
    const sa = s0 + k * (k > 0 ? ua : ub), sb = s0 + k * (k > 0 ? ub : ua);
    for (let j = Math.ceil((sa - 0.063) / 0.9); j <= Math.floor((sb - 0.063) / 0.9); j++) {
      const u = (0.063 + 0.9 * j - s0) / k, p = Wp(W, u);
      P.single('rafter', 'rafter', [p[0], R.y, p[1]], Rn, { ov: R.ov / Math.cos(R.pitch) + 0.05 }, { tilt: R.pitch, flags: flags(false, 0) });
    }
  }
  for (const R of S.purlins) {
    const W = S.walls.find((w) => w.id === R.wall); if (!W) continue;
    const Rn = R.n || W.n;                                                        // [insp] local outward normal
    for (const [u, y, kind] of R.list) {
      const p = Wp(W, u), O = [p[0], y, p[1]];
      P.single('purlin', 'purlin', O, Rn, { ov: R.ov }, { flags: flags(false, 0) });
      if (fam && kind > 0) {
        const corb = kind === 2 || gdeco === 1;
        P.single(corb ? 'corbel' : 'strut', corb ? 'eave_bracket_corbel' : 'eave_bracket_strut', O, Rn, { R: corb ? Math.min(0.9, 0.6 * R.ov) : Math.min(0.95, 0.65 * R.ov) }, { flags: flags(false, 0) });
      }
    }
  }
  // roof edges (deduped roof): verge boards, eave boards, gutters, snow guards
  const woodT = WOODTRIM(typ), gutter = GUTTER_T.has(typ) || (typ === 0 && hb(S.seed, 3.3) < 0.5);
  for (const E of S.edges) {
    if (performance.now() > DL) yield;                                         // [ckit v5]
    const n = E.n, t = tOf(n);
    if (E.kind === 'rake') {
      const lo = E.A[1] <= E.C[1] ? E.A : E.C, hi = lo === E.A ? E.C : E.A;
      const len = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]), left = (hi[0] - lo[0]) * t[0] + (hi[2] - lo[2]) * t[1] > 0;
      const p = Math.atan2(hi[1] - lo[1], Math.hypot(hi[0] - lo[0], hi[2] - lo[2]));
      const key = woodT ? 'gable' : 'eaveb', part = woodT ? 'gable_board' : 'eave_board';
      P.run(key, woodT ? 'gablec' : null, part, left ? lo : hi, n, len, null, { roll: left ? p : -p, flags: flags(!woodT, 0) });
    } else {
      const L = Math.hypot(E.C[0] - E.A[0], E.C[2] - E.A[2]), fwd = (E.C[0] - E.A[0]) * t[0] + (E.C[2] - E.A[2]) * t[1] > 0;
      const O = fwd ? E.A : E.C;
      P.run('eaveb', null, 'eave_board', O, n, L, null, { flags: flags(!woodT, 0) });
      if (gutter) P.run('gutter', null, 'gutter', O, n, L, null, { flags: flags(false, 0) });
      if (E.snow && L > 2) {
        const c = Math.cos(E.pitch), s = Math.sin(E.pitch), up = Math.min(0.9, E.depth * 0.3);
        const So = [O[0] + t[0] * 0.3 - n[0] * up * c, O[1] + up * s, O[2] + t[1] * 0.3 - n[1] * up * c];
        P.run('snow', null, 'snow_guard', So, n, L - 0.6, null, { tilt: E.pitch, flags: flags(false, 0) });
      }
    }
  }
  // chimneys and small dormers on the roof (roof frame: d = horizontal down the slope)
  for (const c of S.chim) P.single('chim', 'chimney', [c.x, c.y, c.z], c.d, { s: c.s, H: c.H }, { flags: flags(false, 0) });
  for (const d of S.dorm) P.single('dorm', 'dormer', [d.x, d.y, d.z], d.d, { w: d.w, hf: d.hf }, { flags: flags(false, 0) });
  const out = new Map();
  for (const [k, a] of P.out) { if (performance.now() > DL) yield; out.set(k, Float32Array.from(a)); }
  return out;
}

// =====================================================================================================================
// manager: sources per chunk, cached placements, one InstancedBufferGeometry per (key, LOD), sliced rebuild + swap
// =====================================================================================================================
export class ChaletKit {
  constructor(scene, makeKitMaterial) {
    this.group = new THREE.Group(); this.group.name = 'chaletkit'; scene.add(this.group);
    this.gstat = GSTAT;
    this.chunks = new Map(); this.cache = new Map(); this.meshes = new Map(); this.ready = false; this.enabled = KIT_ON;
    this.P = null; this.job = null; this.dirty = false; this.stats = { inst: 0, tris: 0, builds: 0, placeMs: 0, fillMs: 0, swaps: 0, bldgs: 0, draws: 0 };
    if (!KIT_ON) return;
    const base = new URL('./data/kit/chalet/', import.meta.url).href;
    (async () => {
      const spec = await (await fetch(base + 'kit.json')).json();
      const [glbs, tex] = await Promise.all([Promise.all([0, 1, 2].map((n) => readGLB(base + spec.files.combined.replace('{n}', n)))), loadTex(base)]);
      this.spec = spec; this.geo = [];
      if (spec.edgeLight) { EL = new Set(spec.edgeLight.parts || []); EL.base = spec.edgeLight.base || 1; }
      for (let lod = 0; lod < 3; lod++) {
        const m = new Map();
        for (const [k, comps] of Object.entries(KEYS)) {
          if (k === 'gwatt' && !ART.has('gwatt')) continue;
          const g = buildGeom(spec, glbs[lod], comps, BAND[k][2], lod); if (!g) continue;
          const bg = new THREE.InstancedBufferGeometry();
          bg.setAttribute('aPos', new THREE.BufferAttribute(g.P, 3)); bg.setAttribute('aNor', new THREE.BufferAttribute(g.N, 3));
          bg.setAttribute('aUV', new THREE.BufferAttribute(g.T, 2)); bg.setAttribute('aC', new THREE.BufferAttribute(g.C, 3)); bg.setAttribute('aM', new THREE.BufferAttribute(g.M, 3));
          bg.setIndex(new THREE.BufferAttribute(g.I, 1));
          m.set(k, { g: bg, tris: g.tris });
        }
        this.geo.push(m);
      }
      // LOD bands and cull per key (its first part)
      this.band = {};
      for (const k of Object.keys(KEYS)) this.band[k] = BAND[k];
      this.maxCull = Math.max(...Object.values(this.band).map((b) => b[2]));
      // [ckit v5] two programs: the parts without discard (a discard anywhere in the program costs the whole frame its
      // early / hierarchical z on this GPU: house2m measured +2 ms for the kit, ~0 per family), and the geranium cards
      this.mat = makeKitMaterial(tex, false); this.matA = makeKitMaterial(tex, true);
      // [ckit v5][perf] one empty mesh exists from the start, so perf.js prewarm (renderer.compile on the scene, main and
      // lake-mirror pass) compiles the kit program before anything is drawn; all keys share this one material
      for (const mk of ['winT|0', 'railFf|0']) if (this.geo[0].has(mk.split('|')[0])) this.mesh(mk, 1);
      this.ready = true; this.dirty = true;
    })().catch((e) => { console.warn('chalet kit', e); this.enabled = false; });
  }
  addChunk(key, ox, oz, list) {
    if (!KIT_ON) return;
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;                                // [ckit v5] chunk box: far chunks skipped whole
    for (const S of list) { x0 = Math.min(x0, S.bb[0]); z0 = Math.min(z0, S.bb[1]); x1 = Math.max(x1, S.bb[2]); z1 = Math.max(z1, S.bb[3]); }
    this.chunks.set(key, { ox, oz, list, bb: [x0 + ox - 3, z0 + oz - 3, x1 + ox + 3, z1 + oz + 3] }); this.dirty = true;
  }
  dropChunk(key) { if (this.chunks.delete(key)) { for (const k of [...this.cache.keys()]) if (k.chunk === key) this.cache.delete(k); this.dirty = true; } }
  busy() { return this.enabled && (!this.ready || !!this.job || this.dirty || (this.lastCam && this.P && Math.hypot(this.lastCam.x - this.P.x, this.lastCam.z - this.P.z) >= MOVE)); }
  setVisible(on) { this.group.visible = on; kitU.uKitP.value.w = on && this.P ? 1 : 0; }
  update(camera) {
    if (!this.ready || !this.enabled) return;
    const p = camera.position; this.lastCam = { x: p.x, z: p.z };
    // [ckit] camera speed (m/s, smoothed): how far it can be from the placement centre by the next swap (rebuild drift)
    const tn = performance.now();
    if (this._sp) { const dt = (tn - this._sp.t) / 1000; if (dt > 0.05) { const v = Math.hypot(p.x - this._sp.x, p.y - this._sp.y, p.z - this._sp.z) / dt; this.speed = (this.speed || 0) * 0.7 + v * 0.3; this._sp = { x: p.x, y: p.y, z: p.z, t: tn }; } }
    else this._sp = { x: p.x, y: p.y, z: p.z, t: tn };
    if (this.job) return;
    if (!this.dirty && this.P && Math.hypot(p.x - this.P.x, p.z - this.P.z) < MOVE && Math.abs(p.y - this.P.y) < MOVE * 2) return;
    this.dirty = false;
    const P = { x: p.x, y: p.y, z: p.z }, it = this.rebuild(P), tj = performance.now();
    this.job = it; let cpu = 0, calls = 0;
    const step = () => {
      const t0 = performance.now(), lim = window.sched?.turning ? 0.8 : 2.5;
      DL = t0 + lim;
      calls++;
      const fin = () => { const dt = performance.now() - t0; cpu += dt; this.stats.stepMax = Math.max(this.stats.stepMax || 0, Math.round(dt * 10) / 10); if (!this.job) Object.assign(this.stats, { jobWall: Math.round(performance.now() - tj), jobCpu: Math.round(cpu), jobCalls: calls }); };
      try {
        while (performance.now() - t0 < lim) {
          const a = performance.now(), r = it.next(), d = performance.now() - a, pm = this.phaseMax || (this.phaseMax = {});   // [ckit v5] longest single step per phase
          if (!(pm[this.phase] >= d)) pm[this.phase] = Math.round(d * 10) / 10;
          if (r.done) { this.job = null; fin(); return false; }
          if (r.value === 'frame') break;
        }
      } catch (e) { console.warn('ckit rebuild', e); this.job = null; return false; }
      fin(); return true;
    };
    if (window.sched) window.sched.add(step, 1, { name: 'ckit' }); else while (step());
  }
  // the instanced mesh of one (key, LOD) with room for n instances
  mesh(mk, n, map = this.meshes) {
    let m = map.get(mk);
    if (!m || m.userData.cap < n) {
      if (m) { this.group.remove(m); m.geometry.dispose(); }
      const [k, lod] = mk.split('|'), base = this.geo[+lod].get(k), cap = Math.ceil(n * 1.4) + 16;
      const g = new THREE.InstancedBufferGeometry();
      for (const nm of ['aPos', 'aNor', 'aUV', 'aC', 'aM']) g.setAttribute(nm, base.g.getAttribute(nm));
      g.setIndex(base.g.index);
      const ib = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * ST), ST, 1); ib.setUsage(THREE.DynamicDrawUsage);
      ['i0', 'i1', 'i2', 'iK', 'iB', 'iR', 'iS', 'iA'].forEach((nm, j) => g.setAttribute(nm, new THREE.InterleavedBufferAttribute(ib, 4, j * 4)));
      const alpha = k === 'railFf';
      m = new THREE.Mesh(g, alpha ? this.matA : this.mat); m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = alpha ? KIT_RO_A : KIT_RO; m.userData = { cap, ib, tris: base.tris, key: k, lod: +lod };
      g.instanceCount = 0;
      this.group.add(m); map.set(mk, m);
    }
    return m;
  }
  // closest horizontal distance from (x, z) to a building box (world), and 3D distance with the camera height
  *rebuild(P) {
    const R = this.maxCull + MARGIN, near = [], live = new Set(this.chunks.keys());
    // [ckit] the camera may be this far from P when the swap shows (speed x the last job's wall time): the wall-facing cut
    // below must keep every part the camera can see from there (fast flight: all of them)
    const drift = Math.max(MOVE, (this.speed || 0) * ((this.stats.jobWall || 800) / 1000 + 0.6));
    this.phase = 'near';
    let nn = 0;
    for (const [ck, c] of this.chunks) for (const S of (Math.hypot(Math.max(c.bb[0] - P.x, 0, P.x - c.bb[2]), Math.max(c.bb[1] - P.z, 0, P.z - c.bb[3])) < R ? c.list : [])) {
      if (++nn % 50 === 0 && performance.now() > DL) yield;                                               // [ckit v5] was one 90 ms step
      const x0 = S.bb[0] + c.ox - 3, z0 = S.bb[1] + c.oz - 3, x1 = S.bb[2] + c.ox + 3, z1 = S.bb[3] + c.oz + 3;
      const dh = Math.hypot(Math.max(x0 - P.x, 0, P.x - x1), Math.max(z0 - P.z, 0, P.z - z1));
      const d3 = Math.hypot(dh, Math.max(0, S.minY - P.y, P.y - S.maxY)); if (d3 < R) near.push([S, c, ck, dh, d3]);   // real distance: from high up nothing is placed
    }
    if (!near.length && !this.stats.inst) { this.P = P; kitU.uKitP.value.set(P.x, P.z, P.y, this.group.visible ? 1 : 0); this.live = live; this.cache.clear(); this.stats.bldgs = 0; return; }   // nothing to show and nothing shown
    yield;
    // placements (cached per building)
    this.phase = 'place';
    for (const [S, c, ck] of near) {
      let e = this.cache.get(S);
      if (!e) {
        const t0 = performance.now();
        let inst; try { inst = yield* place(this.spec, S, c.ox, c.oz); } catch (err) { console.warn('ckit place', err); inst = new Map(); }
        e = { chunk: ck, inst, lod: {} };
        S.chunk = ck; this.cache.set(S, e); this.stats.placeMs += performance.now() - t0; this.stats.builds++;
        yield;
      }
    }
    // LOD per building and key (10 % hysteresis), instance counts
    const t0 = performance.now(), cnt = new Map(), pick = [];
    let work = 0;
    this.phase = 'lod';
    for (const [S, , , dh, d3] of near) {
      if (work > 600 && performance.now() > DL) { work = 0; yield; }                                      // [ckit v5] yield by instances, not buildings
      const e = this.cache.get(S); if (!e) continue;
      for (const [k, a] of e.inst) {
        const [d0, d1, cull] = this.band[k];
        if (dh >= cull + MARGIN || d3 >= cull) { e.lod[k] = -1; continue; }
        const prev = e.lod[k] ?? -1;
        let lod = d3 < d0 ? 0 : d3 < d1 ? 1 : 2;
        if (prev >= 0 && Math.abs(prev - lod) === 1) { const b = Math.min(prev, lod) === 0 ? d0 : d1; if (Math.abs(d3 - b) < b * 0.1) lod = prev; }   // 10 % hysteresis
        if (!this.geo[lod].has(k)) { e.lod[k] = -1; continue; }
        e.lod[k] = lod; const mk = k + '|' + lod;
        // parts on walls that face away from the placement centre (beyond 15 m): behind their own building, skipped
        // (position only, never view direction; d axis = the wall's outward normal)
        let b = a;
        work += a.length / ST;
        if (d3 > 15 && !ROOFK.has(k)) {
          // [ckit v5] tolerance shrinks with distance: the camera moves at most MOVE before the next rebuild
          const keep = [], tol = -Math.min(drift > MOVE * 1.5 ? 1.01 : 0.35, (drift + 5) / d3);
          for (let o = 0; o < a.length; o += ST) { const vx = P.x - a[o + 3], vz = P.z - a[o + 11], l = Math.hypot(vx, vz) || 1, zl = Math.hypot(a[o + 8], a[o + 10]) || 1; if ((a[o + 8] * vx + a[o + 10] * vz) / (l * zl) > tol) keep.push(o); }
          if (keep.length < a.length / ST) { b = new Float32Array(keep.length * ST); keep.forEach((o, j) => b.set(a.subarray(o, o + ST), j * ST)); }
        }
        if (!b.length) continue;
        cnt.set(mk, (cnt.get(mk) || 0) + b.length / ST); pick.push([mk, b]);
      }
    }
    // [ckit v5] fill the hidden back meshes directly (double buffer), in slices; then wait ~0.5 s so perf.js' idle warm-up
    // uploads the new instance buffers of the hidden meshes; the swap itself only flips visibility (was up to 7 ms)
    this.phase = 'fill';
    const back = this.back || (this.back = new Map()), stage = new Map();
    for (const [mk, n] of cnt) { const m = this.mesh(mk, n, back); m.visible = false; stage.set(mk, { m, o: 0, n }); yield; }
    let i = 0;
    for (const [mk, a] of pick) { const s = stage.get(mk); s.m.userData.ib.array.set(a, s.o); s.o += a.length; i += a.length; if (i > 60000) { i = 0; yield; } }
    for (const s of stage.values()) { const ib = s.m.userData.ib; ib.clearUpdateRanges(); ib.addUpdateRange(0, s.o); ib.needsUpdate = true; s.m.geometry.instanceCount = s.n; }
    this.stats.fillMs += performance.now() - t0;
    for (let w = 0; w < 30; w++) yield 'frame';                               // 30 real frames (the step ends on 'frame')
    // swap (one frame): back <-> front, placement centre
    this.phase = 'swap';
    let inst = 0, tris = 0, draws = 0;
    for (const [mk, m] of this.meshes) { m.visible = false; if (!stage.has(mk)) m.geometry.instanceCount = 0; }
    for (const [mk, s] of stage) {
      const m = s.m, old = this.meshes.get(mk);
      this.meshes.set(mk, m); if (old) back.set(mk, old); else back.delete(mk);
      m.visible = s.n > 0; inst += s.n; tris += s.n * m.userData.tris; draws++;
    }
    this.P = P; kitU.uKitP.value.set(P.x, P.z, P.y, this.group.visible ? 1 : 0); this.live = live;   // live: chunks this swap covers (Buildings2 uKitHas)
    Object.assign(this.stats, { inst, tris, draws, bldgs: near.length, swaps: this.stats.swaps + 1 });
    // evict placements far from the camera
    for (const [S, e] of this.cache) {
      const c = this.chunks.get(e.chunk); if (!c) { this.cache.delete(S); continue; }
      const cx = (S.bb[0] + S.bb[2]) * 0.5 + c.ox, cz = (S.bb[1] + S.bb[3]) * 0.5 + c.oz;
      if (Math.hypot(cx - P.x, cz - P.z) > R + 400) this.cache.delete(S);
    }
  }
}
