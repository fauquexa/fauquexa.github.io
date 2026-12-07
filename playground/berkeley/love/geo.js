// Tiny geometry baker for the love scene: primitives are transformed, painted (one colour per vertex, or per triangle
// for flat-shaded animals) and merged into ONE BufferGeometry per rigid piece, so a whole figure is a dozen draw calls.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const _c = new THREE.Color(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _n = new THREE.Vector3();

export class Bake {
  constructor(q = 0.3) { this.list = []; this.q = q; }   // q: detail factor for spheres and cylinders
  // geo: any three geometry. col: hex, or (x, y, z, nx, ny, nz) => hex (position/normal after the transform, in this
  // piece's space). t: { p: [x,y,z], r: [rx,ry,rz], s: [sx,sy,sz] }. flat: colour per triangle (at its centre).
  add(geo, col, t = {}, flat = false) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.deleteAttribute('uv');
    _p.set(...(t.p || [0, 0, 0])); _e.set(...(t.r || [0, 0, 0])); _q.setFromEuler(_e); _s.set(...(t.s || [1, 1, 1]));
    _m.compose(_p, _q, _s); if (t.pre) _m.premultiply(t.pre); g.applyMatrix4(_m);
    const pos = g.attributes.position, nor = g.attributes.normal, n = pos.count, colors = new Float32Array(n * 3);
    if (typeof col === 'number') {
      _c.set(col);
      for (let i = 0; i < n; i++) { colors[3 * i] = _c.r; colors[3 * i + 1] = _c.g; colors[3 * i + 2] = _c.b; }
    } else if (flat) {
      for (let i = 0; i < n; i += 3) {
        _a.fromBufferAttribute(pos, i); _b.fromBufferAttribute(pos, i + 1); _d.fromBufferAttribute(pos, i + 2);
        const cx = (_a.x + _b.x + _d.x) / 3, cy = (_a.y + _b.y + _d.y) / 3, cz = (_a.z + _b.z + _d.z) / 3;
        _n.fromBufferAttribute(nor, i);
        _c.set(col(cx, cy, cz, _n.x, _n.y, _n.z));
        for (let k = 0; k < 3; k++) { colors[3 * (i + k)] = _c.r; colors[3 * (i + k) + 1] = _c.g; colors[3 * (i + k) + 2] = _c.b; }
      }
    } else {
      for (let i = 0; i < n; i++) {
        _a.fromBufferAttribute(pos, i); _n.fromBufferAttribute(nor, i);
        _c.set(col(_a.x, _a.y, _a.z, _n.x, _n.y, _n.z));
        colors[3 * i] = _c.r; colors[3 * i + 1] = _c.g; colors[3 * i + 2] = _c.b;
      }
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.userData.noOl = !!t.noOl;
    this.list.push(g);
    return this;
  }
  sph(sx, sy, sz, col, p, seg = 10, o = {}) {   // ellipsoid
    const g = new THREE.SphereGeometry(1, Math.max(6, Math.round(seg * this.q)), Math.max(3, Math.round((seg - 3) * this.q)), o.phi0 || 0, o.phi || Math.PI * 2, o.th0 || 0, o.th || Math.PI);
    return this.add(g, col, { p, s: [sx, sy, sz], r: o.r }, o.flat);
  }
  cyl(r0, r1, y0, y1, col, p = [0, 0, 0], seg = 8, o = {}) {   // cylinder from y0 to y1 (r0 at the top, r1 at the bottom)
    const g = new THREE.CylinderGeometry(r0, r1, y1 - y0, Math.max(6, Math.round(seg * Math.max(this.q, 0.6))), 1, o.cap ? false : true);   // open-ended: caps are hidden inside joints
    return this.add(g, col, { p: [p[0], p[1] + (y0 + y1) / 2, p[2]], s: o.s, r: o.r }, o.flat);
  }
  box(w, h, d, col, p, r, flat) { return this.add(new THREE.BoxGeometry(w, h, d), col, { p, r }, flat); }
  parts() { return this.list; }
}

// outline normals: averaged per position, so the hull of a flat-shaded mesh stays closed
export function addOutlineNormals(g) {
  const P = g.attributes.position, Nn = g.attributes.normal, acc = new Map(), key = (i) => Math.round(P.getX(i) * 2e4) + ',' + Math.round(P.getY(i) * 2e4) + ',' + Math.round(P.getZ(i) * 2e4);
  for (let i = 0; i < P.count; i++) { const k = key(i); let a = acc.get(k); if (!a) acc.set(k, a = [0, 0, 0]); a[0] += Nn.getX(i); a[1] += Nn.getY(i); a[2] += Nn.getZ(i); }
  const on = new Float32Array(P.count * 3);
  for (let i = 0; i < P.count; i++) { const a = acc.get(key(i)), l = Math.hypot(a[0], a[1], a[2]) || 1; on[3 * i] = a[0] / l; on[3 * i + 1] = a[1] / l; on[3 * i + 2] = a[2] / l; }
  g.setAttribute('onormal', new THREE.BufferAttribute(on, 3));
  return g;
}

// One skinned mesh (+ one outline mesh) per figure: pieces are baked per bone, merged, skinned rigidly (weight 1).
export class Rig {
  constructor(root) { this.root = root; this.bones = []; this.pieces = []; }
  mk() { const b = new THREE.Bone(); this.bones.push(b); return b; }   // a joint; parent it with .add()
  bone(parent, x = 0, y = 0, z = 0) { const b = new THREE.Bone(); b.position.set(x, y, z); (parent || this.root).add(b); this.bones.push(b); return b; }
  add(bake, bone, allNoOl = false) { this.pieces.push({ bake, bone, allNoOl }); }
  finish(mat) {
    this.root.updateMatrixWorld(true);                      // root must still be identity here
    const idx = new Map(this.bones.map((b, i) => [b, i])), full = [], outl = [];
    for (const { bake, bone, allNoOl } of this.pieces) {
      for (const g of bake.parts()) {
        g.applyMatrix4(bone.matrixWorld);
        const n = g.attributes.position.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), bi = idx.get(bone);
        for (let i = 0; i < n; i++) { si[4 * i] = bi; sw[4 * i] = 1; }
        g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
        full.push(g); if (!allNoOl && !g.userData.noOl) outl.push(g);
      }
    }
    const gf = mergeGeometries(full, false), go = addOutlineNormals(mergeGeometries(outl.map((g) => g.clone()), false));
    addOutlineNormals(gf);
    this.tris = gf.attributes.position.count / 3 + go.attributes.position.count / 3;
    const skel = new THREE.Skeleton(this.bones);
    const mk = (geo, m) => { const s = new THREE.SkinnedMesh(geo, m); s.frustumCulled = false; this.root.add(s); s.bind(skel, new THREE.Matrix4()); return s; };
    this.mesh = mk(gf, mat); this.outline = mk(go, mat.userData.outline);
    this.mesh.receiveShadow = true;
    for (const { bake } of this.pieces) bake.list.forEach((g) => g.dispose());
    this.pieces = [];
  }
}

export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const angWrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
// deterministic hash noise (the cats' fluffy fur needs the same value for the same position)
export function hash3(x, y, z) { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
