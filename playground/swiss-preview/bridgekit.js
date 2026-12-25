// Bridge kit (roads agent): builds bridge parts from the placement records written by tools/roads_tile.py (s-file
// 'bridges': [{a: archetype, p: [parts]}]). The parts and their parameters are the asset spec in BRIDGES.md; today
// every part is a placeholder mesh made here, later the Blender glTF parts replace PARTS[k] one by one (same params).
//
//   build(arch, params) -> { geo, fine }   BufferGeometry in the road tile's local frame (x east, y height, z = -north),
//                                           with the road material's attributes (aPal 44 concrete / 45 steel / 46 galvanised,
//                                           aU = height above the ground, for the weathering in roads.js). fine = railings,
//                                           masts and screens (drawn near only).
// Part coordinates: tile-local metres, z = absolute height.
import * as THREE from 'three';

const CONC = 44, STEEL = 45, GALV = 46, STONE = 47;

class Acc {
  constructor() { this.p = []; this.pal = []; this.u = []; this.ao = []; }
  v(x, y, z, pal, g, ao = 1) { this.p.push(x, z, -y); this.pal.push(this.stone && pal === CONC ? STONE : pal); this.u.push(Math.max(0, Math.min(600, z - g))); this.ao.push(ao); }
  // quad a-b-c-d ([x, y, z]); g = ground height for the weathering (number)
  quad(a, b, c, d, pal, g) {
    for (const q of [a, b, c, a, c, d]) this.v(q[0], q[1], q[2], pal, g);
  }
  geometry() {
    const g = new THREE.BufferGeometry();   // [memory] aExt and aPhoto are zero on bridges: roads.js gives them as constants. Over Zurich the bridges have 11 million corners
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('aPal', new THREE.Float32BufferAttribute(this.pal, 1));
    g.setAttribute('aU', new THREE.Float32BufferAttribute(this.u, 1));
    g.setAttribute('aAO', new THREE.Float32BufferAttribute(this.ao, 1));
    g.computeBoundingSphere(); for (const k in g.attributes) g.attributes[k].onUpload(function () { this.array = null; });
    return g;
  }
}

// unit tangents and lateral vectors along a polyline (mitred inside; along e0 / e1 at the ends when given, scaled so the
// perpendicular offset stays the requested width)
function frames(pts, e0, e1) {
  const n = pts.length, T = [], L = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(i - 1, 0)], b = pts[Math.min(i + 1, n - 1)];
    let tx = b[0] - a[0], ty = b[1] - a[1]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
    T.push([tx, ty]);
    let lx = -ty, ly = tx, s = 1;
    if (i > 0 && i < n - 1) {   // mitre: average of the two segment normals
      const p = pts[i - 1], c = pts[i], q = pts[i + 1];
      let ax = c[0] - p[0], ay = c[1] - p[1], bx = q[0] - c[0], by = q[1] - c[1];
      const la = Math.hypot(ax, ay) || 1, lb = Math.hypot(bx, by) || 1; ax /= la; ay /= la; bx /= lb; by /= lb;
      lx = -(ay + by) / 2; ly = (ax + bx) / 2; const m = Math.hypot(lx, ly) || 1; lx /= m; ly /= m;
      s = 1 / Math.max(0.5, lx * -ay + ly * ax);
    }
    const e = i === 0 ? e0 : i === n - 1 ? e1 : null;
    if (e) {   // skewed end: lateral along e, signed like the normal
      const d = e[0] * -ty + e[1] * tx;
      if (Math.abs(d) > 0.2) { lx = e[0] / d; ly = e[1] / d; s = 1; }
    }
    L.push([lx * s, ly * s]);
  }
  return { T, L };
}

// sweep axis-aligned profile boxes [w0, w1, h0, h1] (lateral, height from the polyline) along pts with closed ends
function sweepBoxes(A, pts, boxes, pal, gAt, e0, e1) {
  const { L } = frames(pts, e0, e1), n = pts.length;
  const at = (i, w, h) => [pts[i][0] + L[i][0] * w, pts[i][1] + L[i][1] * w, pts[i][2] + h];
  for (const [w0, w1, h0, h1] of boxes) {
    const C = [[w0, h0], [w1, h0], [w1, h1], [w0, h1]];
    for (let i = 0; i < n - 1; i++) {
      const g = gAt(i);
      for (let k = 0; k < 4; k++) {
        const a = C[k], b = C[(k + 1) % 4];
        A.quad(at(i, a[0], a[1]), at(i + 1, a[0], a[1]), at(i + 1, b[0], b[1]), at(i, b[0], b[1]), pal, g);
      }
    }
    for (const i of [0, n - 1]) A.quad(at(i, w0, h0), at(i, w1, h0), at(i, w1, h1), at(i, w0, h1), pal, gAt(i));
  }
}

// vertical band of width w centred on the polyline pts ([x, y]), bottom z0[i], top z1[i]; both faces, top, ends
function band(A, pts, z0, z1, w, pal, g) {
  const n = pts.length, { L } = frames(pts.map((p) => [p[0], p[1], 0]), null, null);
  const at = (i, s, z) => [pts[i][0] + L[i][0] * s * w / 2, pts[i][1] + L[i][1] * s * w / 2, z];
  for (let i = 0; i < n - 1; i++) {
    const gg = Math.min(g[i], g[i + 1]);
    for (const s of [1, -1]) A.quad(at(i, s, z0[i]), at(i + 1, s, z0[i + 1]), at(i + 1, s, z1[i + 1]), at(i, s, z1[i]), pal, gg);
    A.quad(at(i, 1, z1[i]), at(i + 1, 1, z1[i + 1]), at(i + 1, -1, z1[i + 1]), at(i, -1, z1[i]), pal, gg);
  }
  for (const i of [0, n - 1]) A.quad(at(i, 1, z0[i]), at(i, -1, z0[i]), at(i, -1, z1[i]), at(i, 1, z1[i]), pal, g[i]);
}
// rectangular tube a -> b ([x, y, z]), w across, h tall
function bar(A, a, b, w, h, pal, g) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
  const sx = l > 1e-3 ? -dy / l * w / 2 : w / 2, sy = l > 1e-3 ? dx / l * w / 2 : 0;
  const c = (p, s, t) => [p[0] + sx * s, p[1] + sy * s, p[2] + t * h / 2];
  const K = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (let k = 0; k < 4; k++) { const p = K[k], q = K[(k + 1) % 4]; A.quad(c(a, p[0], p[1]), c(b, p[0], p[1]), c(b, q[0], q[1]), c(a, q[0], q[1]), pal, g); }
}
// upright box: centre (cx, cy), half sizes hx (along ax) / hy, from z0 to z1, with a top
function post(A, cx, cy, ax, hx, hy, z0, z1, pal, g) {
  const ux = ax[0], uy = ax[1], vx = -uy, vy = ux;
  const c = (s, t, z) => [cx + ux * hx * s + vx * hy * t, cy + uy * hx * s + vy * hy * t, z];
  const K = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (let k = 0; k < 4; k++) { const p = K[k], q = K[(k + 1) % 4]; A.quad(c(p[0], p[1], z0), c(q[0], q[1], z0), c(q[0], q[1], z1), c(p[0], p[1], z1), pal, g); }
  A.quad(c(-1, -1, z1), c(1, -1, z1), c(1, 1, z1), c(-1, 1, z1), pal, g);
}
const unit = (v) => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };

// ---- the parts (BRIDGES.md). Each takes its record and the two accumulators (coarse, fine).
export const PARTS = {
  // deck segment: running-surface centreline pts [x, y, z]; hw = half width to the inner face of the edge beams;
  // d = soffit below the running surface; eb / bt = edge beam width / top above the running surface; e0 / e1 = end edges
  deck(r, A) {
    const { hw, d, eb, bt } = r, g = (i) => r.pts[i][2] - d - 6;
    const boxes = r.style === 'steel'
      ? [[-hw, hw, -d, -d + 0.05], [hw - eb, hw, -d, bt], [-hw, -hw + eb, -d, bt]]                       // deck plate + walkway edges
      : [[-(hw + eb - 0.12), hw + eb - 0.12, -d, -0.05],                                                  // slab
         [hw, hw + eb, -0.05, bt], [-(hw + eb), -hw, -0.05, bt],                                          // edge beams
         [hw + eb - 0.12, hw + eb, -d - 0.12, -0.05], [-(hw + eb), -(hw + eb - 0.12), -d - 0.12, -0.05]];  // fascia + drip nose
    sweepBoxes(A, r.pts, boxes, r.style === 'steel' ? STEEL : CONC, g, r.e0 || null, r.e1 || null);
  },
  // railing: foot line pts [x, y, z], height h. Posts every ~1.6 m, top, middle and foot rails.
  railing(r, A, F) {
    const P = r.pts, h = r.h || 1.0, out = [];
    for (let i = 0; i < P.length - 1; i++) {
      const a = P[i], b = P[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.round(l / 1.6));
      for (let j = 0; j < k; j++) { const f = j / k; out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f, unit([b[0] - a[0], b[1] - a[1]])]); }
    }
    const L = P[P.length - 1], l2 = P[P.length - 2] || P[0]; out.push([L[0], L[1], L[2], unit([L[0] - l2[0], L[1] - l2[1]])]);
    for (const [x, y, z, ax] of out) post(F, x, y, ax, 0.035, 0.035, z, z + h - 0.03, GALV, z - 8);
    for (const [f, w] of [[1.0, 0.07], [0.55, 0.04], [0.14, 0.04]])
      for (let i = 0; i < P.length - 1; i++)
        bar(F, [P[i][0], P[i][1], P[i][2] + h * f - w / 2], [P[i + 1][0], P[i + 1][1], P[i + 1][2] + h * f - w / 2], w, w, GALV, P[i][2] - 8);
  },
  // touch-protection screen over electrified tracks: foot line pts, height h
  screen(r, A) {
    const P = r.pts; band(A, P, P.map((p) => p[2]), P.map((p) => p[2] + r.h), 0.12, GALV, P.map((p) => p[2] - 8));
  },
  // abutment: face from a to b ([x, y]), seat heights za / zb (= soffit), ground ga / gb; out = face normal into the
  // opening; t = thickness behind the face. Foundation 0.8 m below the ground.
  abut(r, A) {
    const o = unit(r.out), t = r.t || 1.0, c = (p) => [p[0] - o[0] * t / 2, p[1] - o[1] * t / 2];
    band(A, [c(r.a), c(r.b)], [r.ga - 0.8, r.gb - 0.8], [r.za, r.zb], t, CONC, [r.ga, r.gb]);
  },
  // wing wall: centre line pts [x, y], top heights, ground g, thickness t
  wing(r, A) { band(A, r.pts, r.g.map((g) => g - 0.8), r.top, r.t || 0.45, CONC, r.g); },
  // retaining wall along a road: same record as a wing wall (centre line, top = the ground behind it, road level g)
  wall(r, A) { band(A, r.pts, r.g.map((g) => g - 0.8), r.top, r.t || 0.45, CONC, r.g); },
  // steel plate girder: top-flange centre line pts [x, y, z], depth d
  girder(r, A) {
    const P = r.pts, d = r.d, g = (i) => P[i][2] - d - 6;
    sweepBoxes(A, P, [[-0.11, 0.11, -d, 0], [-0.25, 0.25, -d - 0.05, -d], [-0.2, 0.2, -0.05, 0]], STEEL, g, null, null);
  },
  // masonry arches: axis pts [x, y, z of the fill's top], half width hw, ground g per point, openings sp [[s0, s1]] in metres
  // along the axis; what lies between them is solid pier
  arch(r, A) {
    const P = r.pts, n = P.length, S = [0]; for (let i = 1; i < n; i++) S.push(S[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    const { L } = frames(P, null, null), at = (s) => { let i = 0; while (i < n - 2 && S[i + 1] < s) i++; const f = Math.max(0, Math.min(1, (s - S[i]) / Math.max(1e-6, S[i + 1] - S[i]))), m = (a, b) => a + (b - a) * f; return { x: m(P[i][0], P[i + 1][0]), y: m(P[i][1], P[i + 1][1]), z: m(P[i][2], P[i + 1][2]), lx: m(L[i][0], L[i + 1][0]), ly: m(L[i][1], L[i + 1][1]), g: m(r.g[i], r.g[i + 1]) }; };
    const Q = [], add = (s, b) => { const q = at(s); q.b = b(q); Q.push(q); }, solid = (a, b) => { const k = Math.max(1, Math.ceil((b - a) / 4)); for (let i = 0; i <= k; i++) add(a + (b - a) * i / k, (q) => Math.min(q.g, q.z) - 1); }; let s = 0;
    for (const [a, b] of r.sp) {
      solid(s, a); let low = 1e9; for (let i = 0; i <= 8; i++) low = Math.min(low, at(a + (b - a) * i / 8).z); const mid = at((a + b) / 2), crown = low - Math.max(0.35, (b - a) * 0.03), rise = Math.min((b - a) / 2, Math.max(0.6, (crown - mid.g) * 0.86)), k = Math.max(10, Math.min(28, Math.round(b - a)));
      for (let i = 0; i <= k; i++) { const u = -Math.cos(Math.PI * i / k); add(a + (b - a) * (u + 1) / 2, () => crown - rise + rise * Math.sqrt(Math.max(0, 1 - u * u))); } s = b;
    }
    solid(s, S[n - 1]); const hw = r.hw, p = (q, w, z) => [q.x + q.lx * w, q.y + q.ly * w, z];
    for (let i = 0; i < Q.length - 1; i++) { const a = Q[i], b = Q[i + 1], g = Math.min(a.g, b.g); if (Math.hypot(b.x - a.x, b.y - a.y) > 1e-3) for (const w of [hw, -hw]) A.quad(p(a, w, a.b), p(b, w, b.b), p(b, w, b.z), p(a, w, a.z), CONC, g); A.quad(p(a, -hw, a.b), p(a, hw, a.b), p(b, hw, b.b), p(b, -hw, b.b), CONC, g); }
  },
  // pier: centre c, bridge axis ax, half width across w, thickness t along the axis, ground g, top z1 (+ a cap)
  pier(r, A) {
    const ax = unit(r.ax);
    post(A, r.c[0], r.c[1], ax, r.t / 2, r.w, r.g - 1.0, r.z1 - 0.4, CONC, r.g);
    post(A, r.c[0], r.c[1], ax, r.t / 2 + 0.15, r.w + 0.2, r.z1 - 0.4, r.z1, CONC, r.g);
  },
  // catenary mast: c, ground g, top z1, track axis ax
  mast(r, A, F) { post(F, r.c[0], r.c[1], unit(r.ax), 0.08, 0.1, r.g - 0.5, r.z1, GALV, r.g); },
  // portal cross beam a -> b
  beam(r, A, F) { bar(F, r.a, r.b, r.w || 0.18, r.h || 0.32, GALV, r.a[2] - 8); },
};

// ---- Blender kit (data/kit/bridges, SCRATCH/swiss/kit/KIT_CONTRACT.md): module meshes deformed onto the records.
// The placeholders above stay as the fallback for any part or file the kit lacks.
const KIT = { spec: null, lod: [null, null, null], ready: false };
const FINE = new Set(['railing', 'screen', 'mast', 'beam', 'cantilever', 'bearing']);
// minimal GLB reader (no Draco, no sparse): node name -> [{ pos (a, s, h) non-indexed, ao, pal }]
async function readGLB(url, mats) {
  const buf = await (await fetch(url)).arrayBuffer(), dv = new DataView(buf);
  const jl = dv.getUint32(12, true), J = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl)));
  const bin = 20 + jl + 8;
  const acc = (i) => {
    const A = J.accessors[i], V = J.bufferViews[A.bufferView], off = bin + (V.byteOffset || 0) + (A.byteOffset || 0);
    const nc = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[A.type], st = V.byteStride || 0, out = new Float32Array(A.count * nc);
    const sz = { 5126: 4, 5125: 4, 5123: 2, 5121: 1 }[A.componentType], step = st || sz * nc;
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
    const list = [];
    for (const pr of J.meshes[n.mesh].primitives) {
      const P = acc(pr.attributes.POSITION), C = pr.attributes.COLOR_0 != null ? acc(pr.attributes.COLOR_0) : null;
      const I = pr.indices != null ? acc(pr.indices).a : Float32Array.from({ length: P.a.length / 3 }, (_, i) => i);
      const pos = new Float32Array(I.length * 3), ao = new Float32Array(I.length);
      for (let k = 0; k < I.length; k++) {
        const v = I[k];
        pos[3 * k] = P.a[3 * v]; pos[3 * k + 1] = -P.a[3 * v + 2]; pos[3 * k + 2] = P.a[3 * v + 1];   // glTF (X, Y, Z) -> (a, s, h) = (X, -Z, Y)
        ao[k] = C ? C.a[C.nc * v] : 1;
      }
      const mn = pr.material != null ? J.materials[pr.material].name : 'conc';
      list.push({ pos, ao, pal: (mats[mn] && mats[mn].pal) || CONC });
    }
    res.set(n.name, list);
  }
  return res;
}
export function loadKit(base) {
  return fetch(base + 'kit.json').then((r) => { if (!r.ok) throw new Error('no kit'); return r.json(); }).then(async (spec) => {
    KIT.spec = spec;
    const files = spec.files.combined;
    for (let n = 0; n < 3; n++) KIT.lod[n] = await readGLB(base + files.replace('{n}', n), spec.materials);
    KIT.ready = true;
    return true;
  });
}
export const kitReady = () => KIT.ready;

// polyline helper: arc length, point / lateral at arc a (extrapolated past the ends along the end tangents)
function track(pts, e0, e1, is3d) {
  const n = pts.length, S = [0];
  for (let i = 1; i < n; i++) S.push(S[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const { T, L } = frames(pts.map((p) => [p[0], p[1], is3d ? p[2] : 0]), e0, e1);
  const at = (a) => {
    let i = 0; while (i < n - 2 && S[i + 1] < a) i++;
    const seg = Math.max(S[i + 1] - S[i], 1e-6), f = (a - S[i]) / seg, fc = Math.max(0, Math.min(1, f));
    const p = pts[i], q = pts[i + 1];
    const x = p[0] + (q[0] - p[0]) * f, y = p[1] + (q[1] - p[1]) * f;
    const z = is3d ? p[2] + (q[2] - p[2]) * fc : 0;
    const lx = L[i][0] + (L[i + 1][0] - L[i][0]) * fc, ly = L[i][1] + (L[i + 1][1] - L[i][1]) * fc;
    return [x, y, z, lx, ly, i, fc];
  };
  return { S: S[n - 1], Sa: S, at };
}
function anchor(name, rec, get) {
  if (typeof name === 'number') return name;
  let neg = false, key = name, half = false;
  if (key[0] === '-') { neg = true; key = key.slice(1); }
  if (key.endsWith('/2')) { half = true; key = key.slice(0, -2); }
  let v = get(key); if (half) v /= 2;
  return neg ? -v : v;
}
function axis(x, spec, rec, get) {
  if (!spec || spec.mode === 'fixed' || spec.mode === 'tile' || spec.mode === 'single') return x;
  if (spec.mode === 'scale') return x * anchor(spec.anchor, rec, get) / spec.default;
  const A0 = anchor(spec.anchor[0], rec, get), A1 = anchor(spec.anchor[1], rec, get), [D0, D1] = spec.default;
  if (x <= spec.lo) return x + (A0 - D0);
  if (x >= spec.hi) return x + (A1 - D1);
  const lo = spec.lo + (A0 - D0), hi = spec.hi + (A1 - D1);
  return lo + (x - spec.lo) / (spec.hi - spec.lo) * (hi - lo);
}
const KIT_NAME = (r) => (r.k === 'deck' ? (r.style === 'steel' ? 'deck_steel' : 'deck_conc') : r.k);
// emit one record with kit part `name`; returns false when the kit cannot build it (placeholder then)
function kitPart(r, A, F, lod) {
  const name = KIT_NAME(r), sp = KIT.spec.parts[name], G = KIT.lod[lod];
  if (!sp || !G) return false;
  const seg = G.get(name + '.seg') || G.get(name + '.body'), cap = G.get(name + '.cap');
  if (!seg) return false;
  const out = FINE.has(name) ? F : A, minH = sp.minHeight || 0;
  if (sp.polyline === 'single') {
    const ax = unit(r.ax || [1, 0]), lx = -ax[1], ly = ax[0], gr = r.g;
    const get = (k) => r[k];
    for (const prim of seg) for (let v = 0; v < prim.ao.length; v++) {
      const a = axis(prim.pos[3 * v], sp.a, r, get), s_ = axis(prim.pos[3 * v + 1], sp.s, r, get), h = axis(prim.pos[3 * v + 2], sp.h, r, get);
      out.v(r.c[0] + ax[0] * a + lx * s_, r.c[1] + ax[1] * a + ly * s_, h, prim.pal, gr, prim.ao[v]);
    }
    return true;
  }
  const is3d = sp.polyline === '3d';
  const pts = r.pts || (r.a && r.b ? [r.a, r.b] : null);
  if (!pts || pts.length < 2) return false;
  const tk = track(pts, r.e0 || null, r.e1 || null, is3d), S = tk.S;
  if (S < 0.05) return false;
  // per-point parameters (wall top / ground), the abutment's lerped ends
  const lerpArr = (arr, a) => { const t = tk.at(Math.max(0, Math.min(S, a))); return arr[t[5]] + (arr[t[5] + 1] - arr[t[5]]) * t[6]; };
  const getter = (a) => (k) => {
    if (r.k === 'abut' && (k === 'g' || k === 'z')) { const f = Math.max(0, Math.min(1, a / S)); return k === 'g' ? r.ga + (r.gb - r.ga) * f : r.za + (r.zb - r.za) * f; }
    const v = r[k];
    if (Array.isArray(v)) { const x = lerpArr(v, a); if (k === 'top' && minH) return Math.max(x, lerpArr(r.g, a) + minH); return x; }
    return v;
  };
  const place = (prim, aMap) => {
    for (let v = 0; v < prim.ao.length; v++) {
      const a = aMap(prim.pos[3 * v]), get = getter(a);
      const s_ = axis(prim.pos[3 * v + 1], sp.s, r, get), h = axis(prim.pos[3 * v + 2], sp.h, r, get);
      const t = tk.at(a);
      const g = is3d ? t[2] - 8 : get('g');
      out.v(t[0] + t[3] * s_, t[1] + t[4] * s_, is3d ? t[2] + h : h, prim.pal, g, prim.ao[v]);
    }
  };
  const ta = sp.a || {};
  if (ta.mode === 'tile') {
    let n = Math.max(1, Math.round(S / ta.L)), l = S / n;
    if (l > ta.max) { n++; l = S / n; } else if (l < ta.min && n > 1) { n--; l = S / n; }
    const lo = ta.lo || 0;
    for (let i = 0; i < n; i++) for (const prim of seg) place(prim, (x) => i * l + (x <= lo ? x : lo + (x - lo) * (l - lo) / Math.max(ta.L - lo, 1e-6)));
  } else for (const prim of seg) place(prim, (x) => x);
  if (cap && sp.cap) {
    if (sp.cap.start) for (const prim of cap) place(prim, (x) => x);
    if (sp.cap.end) for (const prim of cap) place(prim, (x) => S - x);
  }
  return true;
}

// lod: 0 / 1 / 2 (kit LOD; ignored by the placeholders)
export function build(arch, params, lod = 1) {
  const A = new Acc(), F = new Acc();
  for (const r of params.p || []) {
    A.stone = r.m === 'stone';
    if (KIT.ready && kitPart(r, A, F, lod)) continue;
    const f = PARTS[r.k];
    if (f) f(r, A, F, arch);
  }
  return { geo: A.pal.length ? A.geometry() : null, fine: F.pal.length ? F.geometry() : null };
}
/** [perf] the same in steps, one part at a time: a square's bridges built in one go stopped the picture for up to 240 ms */
export function* buildSteps(arch, params, lod = 1) {
  const A = new Acc(), F = new Acc();
  for (const r of params.p || []) {
    A.stone = r.m === 'stone';
    if (!(KIT.ready && kitPart(r, A, F, lod))) { const f = PARTS[r.k]; if (f) f(r, A, F, arch); }
    yield;
  }
  const geo = A.pal.length ? A.geometry() : null; yield;
  return { geo, fine: F.pal.length ? F.geometry() : null };
}
