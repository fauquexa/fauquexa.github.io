// Conifer forest: instanced trees on near terrain tiles, placed from the swisstopo vector-map forest mask.
// Each tree set is a child of its terrain tile, so it shows and hides with the tile's LOD.
import * as THREE from 'three';
import { U, CURV_VERT, ATMOS, SHADOW } from './shaders.js';

const VERT = /* glsl */`
${CURV_VERT}
varying vec3 vW, vN, vC;
void main() {
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vW = wp.xyz; vN = normalize(mat3(modelMatrix * instanceMatrix) * normal);
  vC = instanceColor * (0.55 + 0.45 * position.y);   // darker at the base
  gl_Position = projectionMatrix * viewMatrix * curved(wp);
}`;
const FRAG = /* glsl */`
uniform vec3 uCamPos;
varying vec3 vW, vN, vC;
${ATMOS}
${SHADOW}
void main() {
  vec3 n = normalize(vN);
  float sh = terrainShadow(vW, vec3(0.0, 1.0, 0.0));
  float wrap = max(dot(n, uSunDir) * 0.6 + 0.4, 0.0);
  vec3 col = vC * (uSunCol * wrap * sh * 0.9 + uAmbient * 0.8);
  col = aerial(col, vW, uCamPos);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function coneGeometry() {
  // two stacked cones read as a spruce from the air
  const a = new THREE.ConeGeometry(0.30, 0.62, 7, 1, true); a.translate(0, 0.31 + 0.1, 0);
  const b = new THREE.ConeGeometry(0.22, 0.5, 7, 1, true); b.translate(0, 0.5 + 0.25, 0);
  const g = new THREE.BufferGeometry();
  const merge = (gs) => {
    let n = 0; for (const x of gs) n += x.attributes.position.count;
    const p = new Float32Array(n * 3), no = new Float32Array(n * 3), idx = []; let o = 0;
    for (const x of gs) { p.set(x.attributes.position.array, o * 3); no.set(x.attributes.normal.array, o * 3); for (const i of x.index.array) idx.push(i + o); o += x.attributes.position.count; }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(no, 3)); g.setIndex(idx);
  };
  merge([a, b]);
  return g;
}

export class Forest {
  constructor(scene, terrain) {
    this.terrain = terrain; this.group = new THREE.Group(); scene.add(this.group);
    this.geo = coneGeometry();
    this.mat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: VERT, fragmentShader: FRAG });
    this.busy = false; this.enabled = true; this.total = 0;
  }

  update() {
    if (!this.enabled) return;
    let built = 0; this.busy = false;
    for (const m of this.terrain.drawn) {
      const n = m.userData.node;
      if (n.z < 15 || n.trees !== undefined && n.trees !== null || !n.maskCanvas) continue;
      if (built >= 2) { this.busy = true; break; }
      this.build(n); built++;
    }
  }

  build(n) {
    const cv = n.maskCanvas, W = cv.width, H = cv.height;
    const px = cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
    const pos = n.qm.pos, idx = n.qm.idx;
    // bucket grid over the tile's local xz for fast height lookups
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < n.qm.n; i++) { const x = pos[3 * i], z = pos[3 * i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    const G = 24, gx = G / (x1 - x0 + 1e-3), gz = G / (z1 - z0 + 1e-3), cells = Array.from({ length: G * G }, () => []);
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
      const i0 = Math.max(0, Math.floor((Math.min(pos[a], pos[b], pos[c]) - x0) * gx)), i1 = Math.min(G - 1, Math.floor((Math.max(pos[a], pos[b], pos[c]) - x0) * gx));
      const j0 = Math.max(0, Math.floor((Math.min(pos[a + 2], pos[b + 2], pos[c + 2]) - z0) * gz)), j1 = Math.min(G - 1, Math.floor((Math.max(pos[a + 2], pos[b + 2], pos[c + 2]) - z0) * gz));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) cells[j * G + i].push(t);
    }
    const hAt = (x, z) => {
      const i = Math.min(G - 1, Math.max(0, Math.floor((x - x0) * gx))), j = Math.min(G - 1, Math.max(0, Math.floor((z - z0) * gz)));
      for (const t of cells[j * G + i]) {
        const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
        const ax = pos[a], az = pos[a + 2], bx = pos[b], bz = pos[b + 2], cx = pos[c], cz = pos[c + 2];
        const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (det === 0) continue;
        const l0 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det, l1 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det, l2 = 1 - l0 - l1;
        if (l0 >= -1e-4 && l1 >= -1e-4 && l2 >= -1e-4) {
          // reject steep ground (cliffs carry no trees)
          const ux = bx - ax, uy = pos[b + 1] - pos[a + 1], uz = bz - az, vx = cx - ax, vy = pos[c + 1] - pos[a + 1], vz = cz - az;
          const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
          if (Math.abs(ny) / Math.hypot(nx, ny, nz) < 0.72) return null;
          return l0 * pos[a + 1] + l1 * pos[b + 1] + l2 * pos[c + 1];
        }
      }
      return null;
    };
    // uv (mask) -> local xz: use the tile's vertex uv/pos relation (affine fit on the corners is enough at this size)
    const uvA = n.mesh.geometry.attributes.uvM.array;
    let iu0 = 0, iu1 = 0, iv0 = 0, iv1 = 0;
    for (let i = 0; i < n.qm.n; i++) { if (uvA[2 * i] < uvA[2 * iu0]) iu0 = i; if (uvA[2 * i] > uvA[2 * iu1]) iu1 = i; if (uvA[2 * i + 1] < uvA[2 * iv0 + 1]) iv0 = i; if (uvA[2 * i + 1] > uvA[2 * iv1 + 1]) iv1 = i; }
    const sx = (pos[3 * iu1] - pos[3 * iu0]) / (uvA[2 * iu1] - uvA[2 * iu0] || 1), ox = pos[3 * iu0] - uvA[2 * iu0] * sx;
    const sz = (pos[3 * iv1 + 2] - pos[3 * iv0 + 2]) / (uvA[2 * iv1 + 1] - uvA[2 * iv0 + 1] || 1), oz = pos[3 * iv0 + 2] - uvA[2 * iv0 + 1] * sz;
    const spacing = 8.5, mats = [], cols = [];
    let seed = (n.x * 73856093) ^ (n.y * 19349663); const rnd = () => { seed = (seed * 1664525 + 1013904223) | 0; return ((seed >>> 0) / 4294967296); };
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), col = new THREE.Color();
    for (let z = z0; z < z1; z += spacing) for (let x = x0; x < x1; x += spacing) {
      const jx = x + (rnd() - 0.5) * spacing, jz = z + (rnd() - 0.5) * spacing;
      const u = (jx - ox) / sx, v = (jz - oz) / sz;
      if (u < 0 || u > 1 || v < 0 || v > 1) continue;
      const pi = (Math.min(H - 1, Math.floor((1 - v) * H)) * W + Math.min(W - 1, Math.floor(u * W))) * 4;
      if (px[pi + 1] < 128 || px[pi] > 128) continue;          // forest, not water
      const y = hAt(jx, jz); if (y == null || y > 2150) continue;  // treeline
      const ht = 16 + rnd() * 18 - Math.max(0, y - 1700) * 0.02;
      p.set(jx, y - 1.5, jz); s.set(ht * (0.85 + rnd() * 0.3), ht, ht * (0.85 + rnd() * 0.3)); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6.28);
      mats.push(m4.compose(p, q, s).clone());
      const k = rnd();
      col.setRGB(0.045 + k * 0.03, 0.085 + k * 0.04, 0.05 + k * 0.02); cols.push(col.clone());
    }
    if (!mats.length) { n.trees = false; return; }
    const im = new THREE.InstancedMesh(this.geo, this.mat, mats.length);
    mats.forEach((m, i) => { im.setMatrixAt(i, m); im.setColorAt(i, cols[i]); });
    im.frustumCulled = false;
    n.mesh.add(im); n.trees = { dispose: () => { im.dispose(); this.total -= mats.length; } };
    this.total += mats.length;
  }
}
