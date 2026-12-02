// Geometry helpers and reusable architectural parts for the Doe model.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Euler();
export function M(x = 0, y = 0, z = 0, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) {
  _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
}

// keep only position/normal/uv, non-indexed
export function clean(g) {
  let n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k);
  if (!n.attributes.normal) n.computeVertexNormals();
  if (!n.attributes.uv) n.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n.attributes.position.count * 2), 2));
  n.morphAttributes = {};
  return n;
}
// planar "box" UVs in metres from world (building-local) positions, chosen per triangle by its face normal
export function boxUV(g, scale = 1) {
  const p = g.attributes.position, uv = g.attributes.uv, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    n.subVectors(c, b).cross(a.clone().sub(b)).normalize();
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    for (let k = 0; k < 3; k++) {
      const x = p.getX(i + k), y = p.getY(i + k), z = p.getZ(i + k);
      if (ay >= ax && ay >= az) uv.setXY(i + k, x * scale, z * scale);
      else if (ax >= az) uv.setXY(i + k, z * scale, y * scale);
      else uv.setXY(i + k, x * scale, y * scale);
    }
  }
  uv.needsUpdate = true; return g;
}

// collects geometry per material key, merges at the end
export class Batcher {
  constructor() { this.parts = new Map(); }
  add(key, geo, matrix = null, { uv = true, uvScale = 1 } = {}) {
    let g = clean(geo.clone());
    if (matrix) g.applyMatrix4(matrix);
    if (uv) boxUV(g, uvScale);
    if (!this.parts.has(key)) this.parts.set(key, []);
    this.parts.get(key).push(g);
    return this;
  }
  box(key, x0, y0, z0, x1, y1, z1, opts) {            // axis-aligned box from min/max corners (building-local)
    const g = new THREE.BoxGeometry(Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0));
    return this.add(key, g, M((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), opts);
  }
  build(mats, group) {
    let tris = 0;
    for (const [k, list] of this.parts) {
      if (!mats[k]) { console.warn('no material', k); continue; }
      const g = mergeGeometries(list, false); g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, mats[k]); mesh.name = 'doe_' + k; group.add(mesh);
      tris += g.attributes.position.count / 3;
    }
    return tris;
  }
}

// polygon on a plane with UVs along two given directions (for roofs, triangles, trapezoids). pts: array of Vector3 (convex, CCW seen from outside)
export function planarPoly(pts, uDir, vDir, scale = 1) {
  const pos = [], uv = [];
  for (let i = 1; i < pts.length - 1; i++) for (const p of [pts[0], pts[i], pts[i + 1]]) { pos.push(p.x, p.y, p.z); uv.push(p.dot(uDir) * scale, p.dot(vDir) * scale); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals(); return g;
}

// profile (array of [r, y]) -> lathe
export function lathe(profile, seg = 24) { return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0001), y)), seg); }

// ---------------------------------------------------------------- Corinthian column (base, fluted shaft, capital)
// total height H, lower diameter D. Origin at the bottom centre of the square plinth.
export function corinthianColumn(H = 9.77, D = 1.13, { flutes = 24, plinth = true } = {}) {
  const parts = [], R = D / 2;
  const plinthH = 0.3, baseH = 0.35, capH = 1.22, shaftH = H - plinthH - baseH - capH;
  if (plinth) parts.push(new THREE.BoxGeometry(D * 1.32, plinthH, D * 1.32).translate(0, plinthH / 2, 0));
  // attic base: lower torus, scotia, upper torus
  const b0 = plinthH;
  parts.push(lathe([[0, b0], [R * 1.28, b0], [R * 1.3, b0 + 0.05], [R * 1.26, b0 + 0.11], [R * 1.13, b0 + 0.14], [R * 1.07, b0 + 0.17], [R * 1.07, b0 + 0.2], [R * 1.14, b0 + 0.23], [R * 1.15, b0 + 0.27], [R * 1.08, b0 + 0.31], [R * 1.02, b0 + 0.33], [R, b0 + baseH], [0, b0 + baseH]], 32));
  // fluted shaft with entasis
  const y0 = plinthH + baseH, F = flutes, S = 6, N = F * S, rings = 10, Rt = R * 0.86, fd = R * 0.075;
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= rings; j++) {
    const t = j / rings, y = y0 + t * shaftH;
    const rr = t < 0.33 ? R : R - (R - Rt) * Math.pow((t - 0.33) / 0.67, 1.3);
    const endFade = Math.min(1, t / 0.04, (1 - t) / 0.04);              // flutes end in rounded stops
    for (let i = 0; i <= N; i++) {
      const phi = (i / N) * Math.PI * 2, f = (i % S) / S;
      const fl = f < 0.12 ? 0 : Math.sin(Math.PI * (f - 0.12) / 0.88);
      const r = rr - fd * fl * Math.max(0, endFade) * (rr / R);
      pos.push(Math.sin(phi) * r, y, Math.cos(phi) * r); uv.push(i / N * 3, t * 8);
    }
  }
  for (let j = 0; j < rings; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + N + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const shaft = new THREE.BufferGeometry();
  shaft.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); shaft.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  shaft.setIndex(idx); shaft.computeVertexNormals(); parts.push(shaft);
  parts.push(corinthianCapital(Rt, capH).translate(0, y0 + shaftH, 0));
  return mergeGeometries(parts.map(clean), false);
}

// Corinthian capital of height h sitting on a shaft of top radius r (origin at the capital bottom)
export function corinthianCapital(r, h) {
  const parts = [];
  parts.push(new THREE.TorusGeometry(r * 1.02, 0.035, 6, 32).rotateX(Math.PI / 2).translate(0, 0.03, 0));     // astragal
  const bellH = h * 0.86;
  parts.push(lathe([[0, 0], [r * 0.98, 0], [r * 0.98, 0.05], [r * 1.0, bellH * 0.5], [r * 1.12, bellH * 0.85], [r * 1.25, bellH], [0, bellH]], 24));
  // two rows of 8 acanthus leaves + caulicoli
  const leaf = (w, lh, curl) => {
    const g = new THREE.PlaneGeometry(w, lh, 4, 6), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), t = (y + lh / 2) / lh, xn = (2 * x) / w;
      const z = curl * t * t * t + 0.05 * w * (1 - xn * xn) + 0.03 * Math.cos(xn * 9) * t;
      p.setXYZ(i, x * (1 - 0.45 * t * t), y - curl * 0.35 * Math.pow(t, 4) + lh / 2, z);
    }
    g.computeVertexNormals(); return g;
  };
  for (let row = 0; row < 2; row++) {
    const lw = r * 0.9, lh = row ? h * 0.62 : h * 0.4, off = row ? Math.PI / 8 : 0;
    for (let k = 0; k < 8; k++) {
      const a = off + (k * Math.PI) / 4;
      const g = leaf(lw, lh, row ? 0.2 : 0.14);
      g.translate(0, 0, r * (row ? 0.98 : 1.02)).rotateY(a).translate(0, row ? h * 0.12 : 0.02, 0);
      parts.push(g);
    }
  }
  // corner volutes (helices under the abacus horns)
  const abH = h * 0.14, a = r * 1.5;
  for (let k = 0; k < 4; k++) {
    const ang = Math.PI / 4 + k * Math.PI / 2;
    const v = new THREE.TorusGeometry(0.075, 0.035, 6, 12, Math.PI * 1.6);
    v.rotateY(ang + Math.PI / 2).translate(Math.sin(ang) * a * 0.92, bellH - 0.08, Math.cos(ang) * a * 0.92);
    parts.push(v);
    const stalk = new THREE.CylinderGeometry(0.035, 0.05, h * 0.5, 6);
    stalk.rotateZ(0.5).rotateY(ang + Math.PI / 2).translate(Math.sin(ang) * r * 1.05, bellH * 0.62, Math.cos(ang) * r * 1.05);
    parts.push(stalk);
    // fleuron on each face of the abacus
    const fa = k * Math.PI / 2;
    parts.push(new THREE.SphereGeometry(0.07, 8, 6).scale(1, 1.2, 0.6).translate(Math.sin(fa) * a * 0.8, bellH + abH * 0.5, Math.cos(fa) * a * 0.8));
  }
  // abacus with concave sides
  const s = new THREE.Shape(), A = a * 0.96, cut = 0.07;
  const pts = [[A, A - cut], [A - cut, A], [-A + cut, A], [-A, A - cut], [-A, -A + cut], [-A + cut, -A], [A - cut, -A], [A, -A + cut]];
  s.moveTo(...pts[0]);
  for (let i = 0; i < 8; i++) {
    const p = pts[(i + 1) % 8];
    if (i % 2 === 0) s.lineTo(...p);
    else { const q = pts[i]; const mx = (q[0] + p[0]) / 2, my = (q[1] + p[1]) / 2, k = 0.82; s.quadraticCurveTo(mx * k, my * k, p[0], p[1]); }
  }
  const ab = new THREE.ExtrudeGeometry(s, { depth: abH, bevelEnabled: false, curveSegments: 6 });
  ab.rotateX(-Math.PI / 2).translate(0, bellH, 0);
  parts.push(ab);
  return mergeGeometries(parts.map(clean), false);
}

// small Ionic column (plain shaft) used in the central window of the north facade
export function ionicColumn(H = 5.9, D = 0.74) {
  const R = D / 2, parts = [];
  parts.push(lathe([[0, 0], [R * 1.35, 0], [R * 1.35, 0.1], [R * 1.25, 0.16], [R * 1.1, 0.2], [R * 1.18, 0.26], [R, 0.32], [R, 0.32]], 24));
  const capH = 0.42, shaftH = H - 0.32 - capH;
  parts.push(lathe([[R, 0.32], [R * 0.98, 0.32 + shaftH * 0.4], [R * 0.86, 0.32 + shaftH], [0, 0.32 + shaftH]], 24));
  const y = 0.32 + shaftH;
  parts.push(lathe([[0, y], [R * 0.9, y], [R * 0.95, y + 0.05], [R * 1.2, y + 0.18], [R * 1.1, y + 0.26], [0, y + 0.26]], 24));
  for (const sx of [-1, 1]) {                                            // volutes (scroll ends seen from the front)
    const v = new THREE.CylinderGeometry(0.14, 0.14, D * 0.95, 14).rotateX(Math.PI / 2).translate(sx * R * 1.15, y + 0.2, 0);
    parts.push(v);
    parts.push(new THREE.TorusGeometry(0.1, 0.04, 6, 14).translate(sx * R * 1.15, y + 0.2, D * 0.48));
  }
  parts.push(new THREE.BoxGeometry(D * 1.55, 0.1, D * 1.1).translate(0, y + 0.37, 0));
  return mergeGeometries(parts.map(clean), false);
}

// vase baluster, height h (origin bottom)
export function baluster(h = 0.62) {
  return lathe([[0, 0], [0.085, 0], [0.085, 0.06], [0.06, 0.08], [0.07, 0.12], [0.11, 0.22], [0.105, 0.3], [0.06, 0.42], [0.045, 0.48], [0.065, 0.52], [0.06, 0.56], [0.08, 0.57], [0.08, h], [0, h]].map(([r, y]) => [r, y * h / 0.62]), 12);
}

// lamp post (cast iron, verdigris green) — returns { post, glass } geometries, origin at the ground
export function lampPost(H = 4.2) {
  const post = lathe([[0, 0], [0.24, 0], [0.24, 0.08], [0.2, 0.14], [0.2, 0.3], [0.15, 0.38], [0.13, 0.6], [0.1, 0.7], [0.085, 0.8], [0.075, H - 0.9], [0.1, H - 0.86], [0.1, H - 0.8], [0.07, H - 0.76], [0.07, H - 0.62], [0.13, H - 0.58], [0.16, H - 0.54], [0, H - 0.54]], 16);
  const cap = lathe([[0, H + 0.02], [0.19, H + 0.02], [0.2, H + 0.06], [0.12, H + 0.16], [0.05, H + 0.24], [0.03, H + 0.34], [0.05, H + 0.38], [0, H + 0.42]], 16);
  const glass = lathe([[0, H - 0.54], [0.1, H - 0.54], [0.17, H - 0.4], [0.2, H - 0.2], [0.18, H - 0.02], [0.14, H + 0.02], [0, H + 0.02]], 16);
  return { post: mergeGeometries([clean(post), clean(cap)], false), glass: clean(glass) };
}

// stone bench (slab on two blocks), origin at ground centre, long axis x
export function bench() {
  return mergeGeometries([
    clean(new THREE.BoxGeometry(2.1, 0.13, 0.55).translate(0, 0.43, 0)),
    clean(new THREE.BoxGeometry(0.32, 0.37, 0.42).translate(-0.7, 0.185, 0)),
    clean(new THREE.BoxGeometry(0.32, 0.37, 0.42).translate(0.7, 0.185, 0)),
  ], false);
}

// set the matrices of an InstancedMesh from a list
export function instanced(geo, mat, matrices, name) {
  const im = new THREE.InstancedMesh(geo, mat, matrices.length);
  matrices.forEach((m, i) => im.setMatrixAt(i, m));
  im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.name = name || 'doe_inst';
  return im;
}
