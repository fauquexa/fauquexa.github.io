// Skinned low-poly figures for the Bernese-dog-and-old-man ambient scene (bernese.js): the dog, the old man and the
// "petter" passers-by. Everything is one SkinnedMesh per figure (one draw call each) with a small bone rig; poses are
// plain numbers that bernese.js interpolates, so nothing ever snaps. No textures: vertex colours + MeshStandardMaterial,
// so it lights correctly in day, dusk and night like the rest of the map.
import * as THREE from 'three';

export const lin = (hex) => {
  const f = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  return [f((hex >> 16) & 255), f((hex >> 8) & 255), f(hex & 255)];
};
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const sm = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// ---------------------------------------------------------------- skinned geometry builder
class SB {
  constructor() { this.P = []; this.N = []; this.C = []; this.I = []; this.W = []; this.S = []; this.X = []; }
  get count() { return this.P.length / 3; }
  vert(x, y, z, nx, ny, nz, col, bw, slot) {
    const l = Math.hypot(nx, ny, nz) || 1;
    this.P.push(x, y, z); this.N.push(nx / l, ny / l, nz / l);
    let w = typeof bw === 'function' ? bw(x, y, z) : bw;
    if (typeof w === 'number') w = [w, 1, 0, 0];
    this.I.push(w[0], w[2] || 0, 0, 0); this.W.push(w[1], w[3] || 0, 0, 0);
    const s = typeof slot === 'function' ? slot(x, y, z, nx / l, ny / l, nz / l) : (slot === undefined ? -1 : slot);
    this.S.push(s);
    const c = s >= 0 ? [0, 0, 0] : (typeof col === 'function' ? col(x, y, z, nx / l, ny / l, nz / l) : col);
    this.C.push(c[0], c[1], c[2]);
  }
  ellipsoid(c, r, nu, nv, o) {
    const base = this.count, rz = o.rz || 0, cr = Math.cos(rz), sr = Math.sin(rz);
    const put = (dx, dy, dz, nx, ny, nz) => this.vert(c[0] + dx * cr - dy * sr, c[1] + dx * sr + dy * cr, c[2] + dz, nx * cr - ny * sr, nx * sr + ny * cr, nz, o.col, o.bw, o.slot);
    put(0, r[1], 0, 0, 1 / r[1], 0);
    for (let j = 1; j < nv; j++) {
      const ph = Math.PI * j / nv, sp = Math.sin(ph), cp = Math.cos(ph);
      for (let i = 0; i < nu; i++) {
        const th = 2 * Math.PI * i / nu, dx = sp * Math.cos(th), dz = sp * Math.sin(th);
        put(r[0] * dx, r[1] * cp, r[2] * dz, dx / r[0], cp / r[1], dz / r[2]);
      }
    }
    put(0, -r[1], 0, 0, -1 / r[1], 0);
    const ring = (j, i) => base + 1 + (j - 1) * nu + (i % nu), bot = base + 1 + (nv - 1) * nu;
    for (let i = 0; i < nu; i++) this.X.push(base, ring(1, i + 1), ring(1, i), bot, ring(nv - 1, i), ring(nv - 1, i + 1));
    for (let j = 1; j < nv - 1; j++) for (let i = 0; i < nu; i++) {
      const a = ring(j, i), b = ring(j, i + 1), cc = ring(j + 1, i + 1), d = ring(j + 1, i);
      this.X.push(a, b, cc, a, cc, d);
    }
  }
  // pts: ring centres; rad: [rx, ry] per ring in the (U, V) frame; ends are closed with a fan
  tube(pts, rad, ns, o) {
    const n = pts.length, base = this.count;
    const fr = [];
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      const T = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
      const U = norm(cross(Math.abs(T[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0], T)), V = cross(T, U);
      fr.push([T, U, V]);
    }
    for (let i = 0; i < n; i++) {
      const [, U, V] = fr[i], [rx, ry] = rad[i], p = pts[i];
      for (let j = 0; j < ns; j++) {
        const a = 2 * Math.PI * j / ns, c = Math.cos(a), s = Math.sin(a);
        this.vert(p[0] + (U[0] * c * rx + V[0] * s * ry), p[1] + (U[1] * c * rx + V[1] * s * ry), p[2] + (U[2] * c * rx + V[2] * s * ry),
          U[0] * c / rx + V[0] * s / ry, U[1] * c / rx + V[1] * s / ry, U[2] * c / rx + V[2] * s / ry, o.col, o.bw, o.slot);
      }
    }
    const cs = this.count, T0 = fr[0][0], T1 = fr[n - 1][0];
    this.vert(pts[0][0], pts[0][1], pts[0][2], -T0[0], -T0[1], -T0[2], o.col, o.bw, o.slot);
    this.vert(pts[n - 1][0], pts[n - 1][1], pts[n - 1][2], T1[0], T1[1], T1[2], o.col, o.bw, o.slot);
    const ring = (i, j) => base + i * ns + (j % ns);
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < ns; j++) {
      const a = ring(i, j), b = ring(i, j + 1), c = ring(i + 1, j + 1), d = ring(i + 1, j);
      this.X.push(a, b, c, a, c, d);
    }
    for (let j = 0; j < ns; j++) this.X.push(cs, ring(0, j + 1), ring(0, j), cs + 1, ring(n - 1, j), ring(n - 1, j + 1));
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.I, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.W, 4));
    g.setIndex(this.X);
    g.userData.slot = Int8Array.from(this.S);
    return g;
  }
}
// bone blend along an axis (0 x, 1 y, 2 z): weight 0 at `a`, 1 at `b`
const bl = (b0, b1, axis, a, b) => (x, y, z) => { const t = clamp01(((axis === 0 ? x : axis === 1 ? y : z) - a) / (b - a)); return [b0, 1 - t, b1, t]; };

function makeRig(defs, geo, mat) {
  const bones = [], byName = {}, wp = {};
  for (const [name, parent, w] of defs) {
    const b = new THREE.Bone(); b.name = name; wp[name] = w;
    if (parent) { const pw = wp[parent]; b.position.set(w[0] - pw[0], w[1] - pw[1], w[2] - pw[2]); byName[parent].add(b); }
    else b.position.set(w[0], w[1], w[2]);
    bones.push(b); byName[name] = b;
  }
  const mesh = new THREE.SkinnedMesh(geo, mat);
  mesh.add(bones[0]); mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));
  mesh.frustumCulled = false;
  const rest = {}; for (const b of bones) rest[b.name] = b.position.clone();
  return { mesh, bones, B: byName, rest };
}
// toon look (matches the crowd): 3 flat light bands (the darkest is still bright enough to keep a face under a cap lit) + a dark outline hull
let _grad = null;
const gradient = () => {
  if (_grad) return _grad;
  _grad = new THREE.DataTexture(new Uint8Array([105, 175, 255]), 3, 1, THREE.RedFormat);
  _grad.minFilter = _grad.magFilter = THREE.NearestFilter; _grad.needsUpdate = true; return _grad;
};
const stdMat = () => new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradient(), emissive: 0x0c0a09 });
const outlineMat = (w) => {
  const m = new THREE.MeshBasicMaterial({ color: 0x15100e, side: THREE.BackSide });
  m.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position + normalize(normal) * ${w.toFixed(4)};`); };
  m.customProgramCacheKey = () => 'bernese-outline-' + w;
  return m;
};
function addOutline(rig, w) {
  const o = new THREE.SkinnedMesh(rig.mesh.geometry, outlineMat(w));
  o.bind(rig.mesh.skeleton, rig.mesh.bindMatrix); o.frustumCulled = false; rig.mesh.add(o); rig.outline = o;
}

// ================================================================ the dog (toon proportions: big, square, fluffy)
const BLACK = [0.05, 0.047, 0.055], RUST = [0.40, 0.11, 0.025], WHITE = [0.86, 0.84, 0.80], PINK = [0.85, 0.25, 0.30], DARK = [0.01, 0.01, 0.012];
const BELLY = [0.62, 0.50, 0.38];
const st = (a, x) => sm(a - 0.012, a + 0.012, x);      // near-hard edge: clean toon patches
// bones: indices fixed (the blend functions use them)
const DOG_BONES = [
  ['root', null, [0, 0, 0]], ['body', 'root', [0, 0.46, -0.02]], ['chest', 'body', [0, 0.46, 0.24]],
  ['neck', 'chest', [0, 0.56, 0.40]], ['head', 'neck', [0, 0.64, 0.52]],
  ['earL', 'head', [0.13, 0.75, 0.57]], ['earR', 'head', [-0.13, 0.75, 0.57]], ['tongue', 'head', [0, 0.56, 0.74]],
  ['tail1', 'body', [0, 0.46, -0.44]], ['tail2', 'tail1', [0, 0.40, -0.70]],
  ['flU', 'chest', [0.14, 0.50, 0.28]], ['flL', 'flU', [0.14, 0.26, 0.28]], ['frU', 'chest', [-0.14, 0.50, 0.28]], ['frL', 'frU', [-0.14, 0.26, 0.28]],
  ['hlU', 'body', [0.16, 0.50, -0.30]], ['hlL', 'hlU', [0.16, 0.26, -0.30]], ['hrU', 'body', [-0.16, 0.50, -0.30]], ['hrL', 'hrU', [-0.16, 0.26, -0.30]],
];
function dogCoat(part) {
  return (x, y, z, nx, ny, nz) => {
    let c = BLACK; const ax = Math.abs(x);
    if (part === 'torso') {
      if (ny < -0.2 && z > -0.4 && z < 0.12) c = BELLY;                                       // lighter belly
      if ((nz > 0.15 || ny < -0.25) && z > 0.12 && ax < 0.15) c = WHITE;                       // white chest bib (the Swiss cross)
      else if (z > 0.1 && z < 0.44 && Math.abs(nx) > 0.5 && y < 0.55 && ax > 0.12) c = RUST;   // rust on the chest sides
    } else if (part === 'neck') {
      if (nz > 0.25 && ax < 0.075) c = WHITE;
    } else if (part === 'leg') {
      if (y < 0.30 && y > 0.075) c = RUST;
      if (y <= 0.075) c = WHITE;                                                              // white feet
    } else if (part === 'skull') {
      if (ax < 0.03 && z > 0.6 && ny + nz * 0.6 > 0.15) c = WHITE;                            // blaze
      else if (ax > 0.085 && ny < 0.3 && z > 0.5) c = RUST;                                   // cheeks
    } else if (part === 'muzzle') {
      if (ax < 0.03 && ny > 0.3) c = WHITE;                                                   // blaze runs down the nose
      else if (ny < 0.35 && z > 0.7) c = WHITE;                                               // white muzzle
      else if (Math.abs(nx) > 0.6) c = RUST;
    } else if (part === 'tail') {
      if (z < -1.04) c = WHITE;                                                               // white tail tip
    }
    return c;
  };
}
// every triangle gets ONE palette colour (the majority of its vertices): clean toon patches, no gradient between black and rust
function flatPatches(geo, pal) {
  const ng = geo.toNonIndexed(), c = ng.getAttribute('color');
  const snap = (i) => { let b = 0, bd = 1e9; for (let k = 0; k < pal.length; k++) { const d = (pal[k][0] - c.getX(i)) ** 2 + (pal[k][1] - c.getY(i)) ** 2 + (pal[k][2] - c.getZ(i)) ** 2; if (d < bd) { bd = d; b = k; } } return b; };
  for (let t = 0; t < c.count; t += 3) {
    const a = snap(t), b = snap(t + 1), d = snap(t + 2), k = b === d ? b : a;
    for (let j = 0; j < 3; j++) c.setXYZ(t + j, pal[k][0], pal[k][1], pal[k][2]);
  }
  ng.userData.slot = geo.userData.slot; return ng;
}
export function buildDog() {
  const g = new SB();
  const TORSO = bl(1, 2, 2, -0.10, 0.22);
  const tz = [-0.46, -0.38, -0.20, 0.0, 0.20, 0.36, 0.46], try_ = [[0.10, 0.12], [0.20, 0.22], [0.26, 0.27], [0.27, 0.28], [0.27, 0.28], [0.25, 0.27], [0.17, 0.20]];
  const tcy = [0.46, 0.46, 0.46, 0.46, 0.46, 0.47, 0.50];
  g.tube(tz.map((z, i) => [0, tcy[i], z]), try_, 12, { bw: TORSO, col: dogCoat('torso') });
  g.ellipsoid([0, 0.48, 0.36], [0.22, 0.24, 0.2], 10, 6, { bw: 2, col: dogCoat('torso') });                // chest / neck ruff
  g.tube([[0, 0.56, 0.30], [0, 0.62, 0.44], [0, 0.66, 0.54]], [[0.2, 0.2], [0.17, 0.17], [0.15, 0.15]], 10, { bw: (x, y, z) => (z < 0.38 ? [2, 0.5, 3, 0.5] : 3), col: dogCoat('neck') });
  g.ellipsoid([0, 0.67, 0.60], [0.155, 0.155, 0.16], 10, 7, { bw: 4, col: dogCoat('skull') });             // big domed skull
  g.ellipsoid([0, 0.60, 0.75], [0.09, 0.075, 0.105], 8, 6, { bw: 4, col: dogCoat('muzzle') });
  g.ellipsoid([0, 0.625, 0.85], [0.04, 0.03, 0.028], 6, 4, { bw: 4, col: DARK });                           // nose
  for (const s of [1, -1]) {
    g.ellipsoid([s * 0.072, 0.70, 0.738], [0.02, 0.026, 0.014], 6, 4, { bw: 4, col: DARK });                // eyes
    g.ellipsoid([s * 0.072, 0.742, 0.722], [0.036, 0.02, 0.026], 6, 4, { bw: 4, col: RUST });               // rust spots above the eyes
    g.ellipsoid([s * 0.16, 0.64, 0.56], [0.026, 0.11, 0.095], 7, 5, { bw: s > 0 ? 5 : 6, col: BLACK, rz: s * 0.1 });   // floppy ears
  }
  g.ellipsoid([0.055, 0.535, 0.78], [0.05, 0.02, 0.11], 6, 4, { bw: 7, col: PINK });                       // tongue
  // bushy tail carried low
  const taz = [-0.42, -0.62, -0.86, -1.06, -1.2], tay = [0.46, 0.44, 0.37, 0.29, 0.25];
  g.tube(taz.map((z, i) => [0, tay[i], z]), [[0.05, 0.05], [0.09, 0.09], [0.115, 0.115], [0.085, 0.085], [0.025, 0.025]], 8, { bw: bl(8, 9, 2, -0.62, -0.86), col: dogCoat('tail') });
  // legs: [x, z, upper bone, lower bone, hind]
  const legs = [[0.14, 0.28, 10, 11, 0], [-0.14, 0.28, 12, 13, 0], [0.16, -0.30, 14, 15, 1], [-0.16, -0.30, 16, 17, 1]];
  for (const [x, z, bu, bk, hind] of legs) {
    const ys = [0.52, 0.38, 0.22, 0.10, 0.04, 0.0];
    const rr = hind ? [[0.15, 0.17], [0.12, 0.13], [0.085, 0.09], [0.075, 0.085], [0.09, 0.12], [0.075, 0.1]] : [[0.12, 0.13], [0.095, 0.1], [0.075, 0.08], [0.07, 0.078], [0.09, 0.12], [0.075, 0.1]];
    const zs = [0, 0, 0, 0.005, 0.035, 0.04];
    g.tube(ys.map((y, i) => [x, y, z + zs[i]]), rr, 8, { bw: bl(bu, bk, 1, 0.32, 0.20), col: dogCoat('leg') });
  }
  const geo = flatPatches(g.geometry(), [BLACK, RUST, WHITE, BELLY, PINK, DARK]);
  const rig = makeRig(DOG_BONES, geo, stdMat());
  rig.mesh.scale.setScalar(1.15);
  addOutline(rig, 0.014);
  rig.tris = 2 * geo.getAttribute('position').count / 3;
  return rig;
}

// pose vector: all the angles that move the dog
export const DK = ['rootY', 'pitch', 'roll', 'byaw', 'chestRx', 'neckRx', 'headRx', 'headRy', 'headRz', 't1Rx', 't1Ry', 't2Rx', 'earL', 'earR', 'tongue',
  'flU', 'flZ', 'flL', 'frU', 'frZ', 'frL', 'hlU', 'hlZ', 'hlL', 'hrU', 'hrZ', 'hrL', 'tail2Ry'];
export const DI = {}; DK.forEach((k, i) => { DI[k] = i; });
const dpose = (o) => { const v = new Float32Array(DK.length); for (const k in o) v[DI[k]] = o[k]; return v; };
const STAND = {
  neckRx: -0.25, headRx: 0.25, t1Rx: -0.1, t2Rx: 0.15, earL: 0.05, earR: 0.05, flZ: 0.03, frZ: 0.03, hlZ: 0.04, hrZ: 0.04, hlU: -0.08, hrU: -0.08, hlL: 0.14, hrL: 0.14,
};
export const DOG_POSES = [
  dpose(STAND),
  // sit: front up, hind legs folded under
  dpose({ ...STAND, rootY: -0.06, pitch: -0.45, chestRx: 0.1, neckRx: 0.0, headRx: 0.1, t1Rx: 0.5, t2Rx: 0.2, hlU: -1.05, hrU: -1.05, hlL: 1.5, hrL: 1.5, hlZ: 0.2, hrZ: 0.2, flU: 0.45, frU: 0.45, tongue: 0.6 }),
  // lying on its side
  dpose({ ...STAND, rootY: -0.19, roll: 1.42, pitch: -0.05, neckRx: 0.2, headRx: 0.05, headRz: -1.2, t1Rx: 0.5, t2Rx: 0.2, flU: -0.55, frU: -0.5, flL: 0.35, frL: 0.3, hlU: -0.45, hrU: -0.35, hlL: 0.6, hrL: 0.5, flZ: 0, frZ: 0, hlZ: 0, hrZ: 0, tongue: 1, earL: -0.3, earR: -0.3 }),
  // belly up, "dead bug": all four legs up and bent, head tilted back, tongue out
  dpose({ ...STAND, rootY: -0.13, roll: 3.0, pitch: 0.0, neckRx: 0.9, headRx: -0.3, headRz: -1.0, t1Rx: 0.5, t2Rx: 0.35, flU: -0.2, frU: -0.25, flL: -1.1, frL: -1.2, flZ: 0.12, frZ: 0.18, hlU: -0.35, hrU: -0.45, hlL: 0.95, hrL: 0.9, hlZ: 0.6, hrZ: 0.7, tongue: 1, earL: -0.5, earR: -0.5 }),
];
export function applyDog(rig, v) {
  const { B } = rig;
  B.root.position.y = v[DI.rootY];
  B.body.rotation.set(v[DI.pitch], v[DI.byaw], v[DI.roll], 'YXZ');
  B.chest.rotation.x = v[DI.chestRx];
  B.neck.rotation.x = v[DI.neckRx];
  B.head.rotation.set(v[DI.headRx], v[DI.headRy], v[DI.headRz], 'YXZ');
  B.tail1.rotation.set(v[DI.t1Rx], v[DI.t1Ry], 0); B.tail2.rotation.set(v[DI.t2Rx], v[DI.tail2Ry], 0);
  B.earL.rotation.z = v[DI.earL]; B.earR.rotation.z = -v[DI.earR];
  B.tongue.scale.setScalar(Math.max(0.001, v[DI.tongue]));
  const L = (u, l, k, side) => { B[u].rotation.set(v[DI[k + 'U']], 0, side * v[DI[k + 'Z']], 'ZXY'); B[l].rotation.x = v[DI[k + 'L']]; };
  L('flU', 'flL', 'fl', 1); L('frU', 'frL', 'fr', -1); L('hlU', 'hlL', 'hl', 1); L('hrU', 'hrL', 'hr', -1);
}

// ================================================================ people (the crowd's toon proportions: hip 0.62, shoulder 1.04, big head)
// slots: 0 shirt/jacket, 1 trousers, 2 skin, 3 hair, 4 shoes, 5 cap, 6 beard, 7 stick/wood, 8 eyes
const KS = 1.075;      // the crowd's model scale
const HUMAN_BONES = [
  ['root', null, [0, 0, 0]], ['hips', 'root', [0, 0.62, 0]], ['torso', 'hips', [0, 0.62, 0]], ['head', 'torso', [0, 1.12, 0]],
  ['shL', 'torso', [0.225, 1.04, 0]], ['elL', 'shL', [0.225, 0.80, 0]], ['shR', 'torso', [-0.225, 1.04, 0]], ['elR', 'shR', [-0.225, 0.80, 0]],
  ['thL', 'hips', [0.08, 0.62, 0]], ['knL', 'thL', [0.08, 0.34, 0]], ['thR', 'hips', [-0.08, 0.62, 0]], ['knR', 'thR', [-0.08, 0.34, 0]],
  ['stick', 'elR', [-0.225, 0.60, 0.0]],
];
export function buildHuman(old) {
  const g = new SB();
  for (const [x, th, kn] of [[0.08, 8, 9], [-0.08, 10, 11]]) {
    const ys = [0.62, 0.42, 0.24, 0.06];
    const rr = [[0.072, 0.09], [0.074, 0.076], [0.066, 0.068], [0.056, 0.058]];
    g.tube(ys.map((y) => [x, y, 0]), rr, 8, { bw: bl(th, kn, 1, 0.40, 0.28), slot: 1 });
    g.ellipsoid([x, 0.06, 0.04], [0.07, 0.06, 0.125], 8, 4, { bw: kn, slot: 4 });
  }
  const ty = [0.54, 0.78, 1.0, 1.1], trr = [[0.19, 0.125], [0.16, 0.11], [0.19, 0.125], [0.12, 0.09]];
  g.tube(ty.map((y) => [0, y, 0]), trr, 8, { bw: 2, slot: 0 });
  for (const [x, sh, el] of [[0.225, 4, 5], [-0.225, 6, 7]]) {
    const ys = [1.0, 0.9, 0.78, 0.64], rr = [[0.06, 0.06], [0.066, 0.066], [0.056, 0.056], [0.052, 0.052]];
    g.tube(ys.map((y) => [x, y, 0]), rr, 6, { bw: bl(sh, el, 1, 0.86, 0.74), slot: 0 });
    g.ellipsoid([x, 0.6, 0], [0.055, 0.058, 0.05], 6, 4, { bw: el, slot: 2 });
  }
  g.ellipsoid([0, 1.3, 0], [0.17, 0.185, 0.17], 10, 6, { bw: 3, slot: 2 });                       // big head
  for (const s of [-1, 1]) g.ellipsoid([0.07 * s, 1.31, 0.158], [0.024, 0.04, 0.014], 6, 3, { bw: 3, slot: 8 });   // eyes
  if (!old) {
    g.ellipsoid([0, 1.375, -0.02], [0.185, 0.17, 0.185], 8, 4, { bw: 3, slot: 3 });               // hair
    g.ellipsoid([0, 0.84, -0.185], [0.15, 0.2, 0.085], 8, 5, { bw: 2, slot: 9 });                 // student backpack
    g.ellipsoid([0, 0.74, -0.255], [0.1, 0.07, 0.04], 6, 3, { bw: 2, slot: 9 });                  // its front pocket
    for (const s of [-1, 1]) g.tube([[0.1 * s, 1.0, -0.1], [0.1 * s, 0.9, 0.12], [0.1 * s, 0.7, 0.12]], [[0.018, 0.018], [0.018, 0.018], [0.018, 0.018]], 4, { bw: 2, slot: 9 });   // straps
  } else {
    for (const s of [-1, 1]) g.ellipsoid([0.162 * s, 1.31, -0.03], [0.012, 0.042, 0.05], 6, 4, { bw: 3, slot: 3 });  // thin grey hair at the sides
    g.ellipsoid([0, 1.28, -0.14], [0.14, 0.11, 0.07], 7, 4, { bw: 3, slot: 3 });
    g.ellipsoid([0, 1.17, 0.095], [0.115, 0.09, 0.085], 8, 4, { bw: 3, slot: 6 });                  // white beard
    g.ellipsoid([0, 1.255, 0.158], [0.075, 0.02, 0.04], 6, 3, { bw: 3, slot: 6 });                  // moustache
    g.ellipsoid([0, 1.265, 0.172], [0.026, 0.034, 0.03], 5, 3, { bw: 3, slot: 2 });                 // nose
    g.ellipsoid([0, 1.46, -0.01], [0.19, 0.1, 0.195], 8, 4, { bw: 3, slot: 5 });                    // flat cap
    g.ellipsoid([0, 1.425, 0.15], [0.12, 0.012, 0.075], 8, 3, { bw: 3, slot: 5 });                  // peak (clear of the eyes)
    g.tube([[-0.225, 0.74, 0], [-0.225, 0.37, 0], [-0.225, 0.0, 0]], [[0.02, 0.02], [0.017, 0.017], [0.015, 0.015]], 5, { bw: 12, slot: 7 });   // walking stick
    g.ellipsoid([-0.225, 0.75, 0], [0.04, 0.026, 0.026], 6, 3, { bw: 12, slot: 7 });
  }
  const geo = g.geometry();
  const rig = makeRig(HUMAN_BONES, geo, stdMat());
  addOutline(rig, 0.02);
  rig.mesh.scale.setScalar(KS);
  rig.tris = 2 * geo.index.count / 3; rig.old = old;
  return rig;
}
// palette: [shirt, trousers, skin, hair, shoes, cap, beard, wood, eyes] as linear rgb
export function recolor(rig, pal) {
  const geo = rig.mesh.geometry, slot = geo.userData.slot, c = geo.getAttribute('color');
  for (let i = 0; i < slot.length; i++) if (slot[i] >= 0) { const p = pal[slot[i]]; c.setXYZ(i, p[0], p[1], p[2]); }
  c.needsUpdate = true;
}
const sat = (c, s) => { const l = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722; return [l + (c[0] - l) * s, l + (c[1] - l) * s, l + (c[2] - l) * s]; };
const g22 = (hex) => [Math.pow(((hex >> 16) & 255) / 255, 2.2), Math.pow(((hex >> 8) & 255) / 255, 2.2), Math.pow((hex & 255) / 255, 2.2)];
const EYE = [0.012, 0.011, 0.016];
export const OLD_PALETTE = [sat(g22(0x8a5a30), 1.2), sat(g22(0xcdb27a), 1.1), g22(0xf5d9c8), g22(0xdcdce2), g22(0x3a281c), g22(0x7d6e52), g22(0xf4f3ee), g22(0x8a5a2a), EYE];
// ---- the petter look: the crowd's own palettes (life.js SHIRTS/PANTS, people_toon.js skin and hair). Swap this ONE function to restyle them. ----
const SKIN = [0xffd6b8, 0xf2b48c, 0xd89468, 0xa96f4c, 0x7a4a30, 0x553320].map(g22);
const HAIR = [0x2a2230, 0x6b3d1e, 0xa35a24, 0xf2c84b, 0xb8b8c8, 0xd94a2b].map(g22);
const SHIRTS = [0x1d3557, 0xf1faee, 0xe63946, 0x2a9d8f, 0x264653, 0xe9c46a, 0x8d99ae, 0x003262, 0xfdb515, 0x6d597a];
const BAGS = [0x1d3557, 0x2a2a2e, 0xc0392b, 0x003262, 0xfdb515, 0x2e7d5b, 0x6d597a, 0x8d99ae, 0xe07a2f];
const PANTS = [0x2b3a55, 0x3a3a3c, 0x5a4a38, 0x1f2a44, 0x7a7466, 0x4d5a6e];
export function petterPalette(rnd) {
  const pick = (a) => a[Math.floor(rnd() * a.length) % a.length];
  return [sat(g22(pick(SHIRTS)), 1.2), sat(g22(pick(PANTS)), 1.1), pick(SKIN), pick(HAIR), [0.07, 0.07, 0.08], [0, 0, 0], [0, 0, 0], [0, 0, 0], EYE, sat(g22(pick(BAGS)), 1.2)];
}

// human pose (plain object, reused): angles in radians, rx positive = limb swings backward / torso leans forward
export const newHumanPose = () => ({ tp: 0, ty: 0, hp: 0, hy: 0, thL: 0, thR: 0, tzL: 0, tzR: 0, knL: 0, knR: 0, shL: 0, shR: 0, szL: 0, szR: 0, elL: 0, elR: 0, bob: 0, ox: 0 });
const L1 = 0.28, L2 = 0.34;
export function applyHuman(rig, p) {
  const { B } = rig;
  // hips are lowered so the straighter / longer leg still stands on the ground
  const hL = L1 * Math.cos(p.thL) + L2 * Math.cos(p.thL + p.knL), hR = L1 * Math.cos(p.thR) + L2 * Math.cos(p.thR + p.knR);
  B.hips.position.y = Math.max(hL, hR) + p.bob;
  B.torso.rotation.set(p.tp, p.ty, 0, 'YXZ');
  B.head.rotation.set(p.hp, p.hy, 0, 'YXZ');
  B.thL.rotation.set(p.thL, 0, p.tzL, 'ZXY'); B.thR.rotation.set(p.thR, 0, p.tzR, 'ZXY');
  B.knL.rotation.x = p.knL; B.knR.rotation.x = p.knR;
  B.shL.rotation.set(p.shL, 0, p.szL, 'ZXY'); B.shR.rotation.set(p.shR, 0, p.szR, 'ZXY');
  B.elL.rotation.x = p.elL; B.elR.rotation.x = p.elR;
  if (rig.old) B.stick.rotation.x = -(p.tp + p.shR + p.elR);        // the stick stays plumb whatever the arm does
}
