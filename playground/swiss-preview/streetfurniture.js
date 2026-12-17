// Stylised street furniture for the roads layer, one InstancedMesh per kind (UC Berkeley map style: low-poly, flat colours).
// Placement comes from tools/roads_tile.py (OSM tags + rules); this module only owns the shapes and the instancing.
// Model frame: +x = the way the sign / signal face looks (toward the traffic it addresses), y up.
import * as THREE from 'three';
import { U, CURV_VERT, ATMOS, SHADOW } from './shaders.js';
import { carGeometries } from '../berkeley/landmarks/streets/vehicles.js';

export const KIND = { SIGNAL: 1, STOP: 2, GIVEWAY: 3, LAMP: 4, BUSSTOP: 5, SHELTER: 6, GUIDEPOST: 7, LEVELX: 8, CAR: 9, BENCH: 10, BOLLARD: 11 };

// ---------------------------------------------------------------- tiny geometry accumulator (colour + tint flag per vertex)
class Acc {
  constructor() { this.p = []; this.c = []; this.t = []; }
  tri(a, b, c, col, tint = 0) { this.p.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) { this.c.push(...col); this.t.push(tint); } }
  quad(a, b, c, d, col, tint) { this.tri(a, b, c, col, tint); this.tri(a, c, d, col, tint); }
  // axis-aligned box (x0..x1, y0..y1, z0..z1), all 6 faces wound outward
  box(x0, x1, y0, y1, z0, z1, col, { bottom = false, tint = 0 } = {}) {
    const v = (x, y, z) => [x, y, z];
    this.quad(v(x1, y0, z0), v(x1, y1, z0), v(x1, y1, z1), v(x1, y0, z1), col, tint);   // +x
    this.quad(v(x0, y0, z1), v(x0, y1, z1), v(x0, y1, z0), v(x0, y0, z0), col, tint);   // -x
    this.quad(v(x0, y0, z0), v(x0, y1, z0), v(x1, y1, z0), v(x1, y0, z0), col, tint);   // -z
    this.quad(v(x1, y0, z1), v(x1, y1, z1), v(x0, y1, z1), v(x0, y0, z1), col, tint);   // +z
    this.quad(v(x0, y1, z0), v(x0, y1, z1), v(x1, y1, z1), v(x1, y1, z0), col, tint);   // top
    if (bottom) this.quad(v(x0, y0, z0), v(x1, y0, z0), v(x1, y0, z1), v(x0, y0, z1), col, tint);
  }
  // vertical pole of square section
  pole(x, z, r, y0, y1, col) { this.box(x - r, x + r, y0, y1, z - r, z + r, col); }
  // flat polygon in the plane x = x0 facing +x (pts are [z, y])
  plate(x0, pts, col) {
    for (let i = 1; i < pts.length - 1; i++) this.tri([x0, pts[0][1], pts[0][0]], [x0, pts[i][1], pts[i][0]], [x0, pts[i + 1][1], pts[i + 1][0]], col);
  }
  plateBack(x0, pts, col) {
    for (let i = 1; i < pts.length - 1; i++) this.tri([x0, pts[0][1], pts[0][0]], [x0, pts[i + 1][1], pts[i + 1][0]], [x0, pts[i][1], pts[i][0]], col);
  }
  merge(g, col, tint) {   // append a three geometry (non-indexed or indexed)
    const ng = g.index ? g.toNonIndexed() : g, p = ng.attributes.position.array, c = ng.attributes.color?.array;
    for (let i = 0; i < p.length / 3; i++) {
      this.p.push(p[3 * i], p[3 * i + 1], p[3 * i + 2]);
      if (c) { this.c.push(c[3 * i], c[3 * i + 1], c[3 * i + 2]); this.t.push(0); } else { this.c.push(...col); this.t.push(tint); }
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c.map((v) => Math.pow(v, 2.2)), 3));   // sRGB -> linear
    g.setAttribute('aTint', new THREE.Float32BufferAttribute(this.t, 1));
    g.computeVertexNormals(); g.computeBoundingSphere();
    return g;
  }
}

const GREY = [0.55, 0.56, 0.57], DARK = [0.16, 0.17, 0.18], WHITE = [0.93, 0.93, 0.91], RED = [0.78, 0.08, 0.07], AMBER = [1.0, 0.62, 0.05],
  GREEN = [0.10, 0.85, 0.35], YELLOW = [0.98, 0.80, 0.10], GLASS = [0.55, 0.66, 0.72], WOOD = [0.52, 0.36, 0.22], LAMPGLOW = [1.0, 0.93, 0.72];
const octagon = (r, cz, cy) => Array.from({ length: 8 }, (_, i) => { const a = Math.PI / 8 + i * Math.PI / 4; return [cz + r * Math.cos(a), cy + r * Math.sin(a)]; });

function signal() {
  const A = new Acc();
  A.pole(0, 0, 0.06, 0, 3.4, GREY);
  A.box(-0.16, 0.12, 2.2, 3.15, -0.17, 0.17, DARK);
  [[RED, 2.98], [AMBER, 2.68], [GREEN, 2.38]].forEach(([c, y]) => A.plate(0.125, octagon(0.11, 0, y), c));
  A.box(-0.04, 0.04, 2.15, 2.25, -0.22, 0.22, DARK);   // little backplate strip
  return A.geometry();
}
function stopSign() {
  const A = new Acc();
  A.pole(0, 0, 0.035, 0, 2.3, GREY);
  A.plate(0.045, octagon(0.42, 0, 2.05), WHITE); A.plate(0.05, octagon(0.38, 0, 2.05), RED);
  A.plate(0.055, [[-0.24, 1.99], [0.24, 1.99], [0.24, 2.11], [-0.24, 2.11]], WHITE);   // "STOP" as a white bar
  A.plateBack(0.04, octagon(0.42, 0, 2.05), GREY);
  return A.geometry();
}
function giveWay() {
  const A = new Acc();
  A.pole(0, 0, 0.035, 0, 2.2, GREY);
  const tri = (r, cy) => [[0, cy - r], [r * 0.866, cy + r * 0.5], [-r * 0.866, cy + r * 0.5]];
  A.plate(0.045, tri(0.52, 2.0), RED); A.plate(0.05, tri(0.36, 2.03), WHITE);
  A.plateBack(0.04, tri(0.52, 2.0), GREY);
  return A.geometry();
}
function lamp() {
  const A = new Acc(), c = [0.30, 0.33, 0.33];
  A.pole(0, 0, 0.07, 0, 6.0, c);
  A.box(0, 1.3, 5.9, 6.0, -0.04, 0.04, c);
  A.box(1.0, 1.6, 5.82, 5.98, -0.17, 0.17, c);
  A.quad([1.0, 5.815, -0.15], [1.6, 5.815, -0.15], [1.6, 5.815, 0.15], [1.0, 5.815, 0.15], LAMPGLOW);
  return A.geometry();
}
function busStop() {
  const A = new Acc();
  A.pole(0, 0, 0.04, 0, 2.6, GREY);
  // Swiss / PostAuto stop: plain yellow plate (the stop name is added per stop by setStops), timetable box below.
  // No ground marking: Swiss bus stops are not painted on the road.
  A.box(-0.03, 0.03, 2.05, 2.55, -0.28, 0.28, YELLOW);
  A.box(-0.035, 0.035, 2.12, 2.30, -0.10, 0.10, [0.08, 0.08, 0.09]);    // simple dark emblem (generic, no logo artwork)
  A.box(-0.03, 0.03, 1.55, 1.95, -0.22, 0.22, WHITE);                 // timetable
  return A.geometry();
}
function shelter() {
  const A = new Acc();
  for (const z of [-1.5, 1.5]) for (const x of [-0.7, 0.7]) A.pole(x, z, 0.04, 0, 2.3, DARK);
  A.box(-0.85, 0.85, 2.3, 2.42, -1.65, 1.65, [0.36, 0.38, 0.40]);
  A.box(-0.72, -0.68, 0.15, 2.3, -1.5, 1.5, GLASS);                    // back glass
  A.box(-0.7, 0.6, 0.15, 2.3, -1.52, -1.48, GLASS);                    // side
  A.box(-0.55, -0.2, 0.42, 0.48, -1.2, 1.2, WOOD);                     // bench
  return A.geometry();
}
function guidepost(variant) {
  // Swiss hiking signpost: silver pole, yellow arrow plates pointing in 2-4 directions
  const A = new Acc();
  A.pole(0, 0, 0.04, 0, 2.5, [0.70, 0.71, 0.72]);
  const n = 2 + (variant % 3);
  for (let k = 0; k < n; k++) {
    const y = 2.35 - k * 0.17, ang = (k * 2.39 + variant * 0.7) % (2 * Math.PI), c = Math.cos(ang), s = Math.sin(ang);
    // arrow plate 0.46 long, 0.13 tall, pointing along ang (in the xz plane), attached at the pole, both faces
    const L = 0.46, x1 = c * L, z1 = s * L, nx = -s * 0.02, nz = c * 0.02;
    A.quad([nx, y - 0.065, nz], [x1 + nx, y - 0.065, z1 + nz], [x1 + nx, y + 0.065, z1 + nz], [nx, y + 0.065, nz], YELLOW);
    A.quad([-nx, y + 0.065, -nz], [x1 - nx, y + 0.065, z1 - nz], [x1 - nx, y - 0.065, z1 - nz], [-nx, y - 0.065, -nz], YELLOW);
  }
  if (variant & 4) A.box(-0.03, 0.03, 1.7, 1.86, -0.12, 0.12, WHITE);   // location plate
  return A.geometry();
}
function levelCrossing() {
  const A = new Acc();
  A.pole(0, 0, 0.05, 0, 2.6, GREY);
  for (const s of [1, -1]) {
    const a = s * Math.PI / 4, c = Math.cos(a), sn = Math.sin(a), L = 0.6, h = 0.06;
    const P = (u, v) => [0.07, 2.25 + u * sn + v * c, u * c - v * sn];
    A.quad(P(-L, -h), P(-L, h), P(L, h), P(L, -h), WHITE);
    A.quad(P(-L * 0.5, -h * 0.6), P(-L * 0.5, h * 0.6), P(L * 0.5, h * 0.6), P(L * 0.5, -h * 0.6), RED);
  }
  return A.geometry();
}
function bench(back) {
  const A = new Acc();
  A.box(-0.25, 0.25, 0.41, 0.46, -0.9, 0.9, WOOD);
  if (back) A.box(-0.28, -0.24, 0.46, 0.86, -0.87, 0.87, WOOD);
  for (const z of [-0.8, 0.8]) A.box(-0.22, 0.22, 0, 0.41, z - 0.03, z + 0.03, DARK);
  return A.geometry();
}
function bollard() { const A = new Acc(); A.box(-0.08, 0.08, 0, 0.9, -0.08, 0.08, [0.45, 0.46, 0.47]); A.box(-0.085, 0.085, 0.7, 0.78, -0.085, 0.085, WHITE); return A.geometry(); }
function car(type) {
  const g = carGeometries(type), A = new Acc();
  A.merge(g.body, [1, 1, 1], 1); A.merge(g.dark, DARK, 0);
  return A.geometry();
}
const CAR_TYPES = ['hatch', 'sedan', 'suv', 'van', 'hatch'];
// Swiss car-park colours: lots of grey, black, white and silver, a few colours
export const CAR_COLOURS = [0xe9e9e6, 0x1c1d20, 0x6e7276, 0xb4b8bb, 0xe9e9e6, 0x2a2c30, 0x8d9296, 0x1f3555, 0x7c1b1b, 0xc8ccd0, 0x3b4a3a, 0x4a5c74, 0xd8d3c4, 0x101114, 0x9aa0a4, 0x1d4f8a];

const VERT = /* glsl */`
${CURV_VERT}
attribute float aTint;
varying vec3 vW, vN, vC;
void main() {
  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vW = wp.xyz; vN = normalize(mat3(modelMatrix * instanceMatrix) * normal);
  vC = mix(color, instanceColor, aTint);
  gl_Position = projectionMatrix * viewMatrix * curved(wp);
}`;
const FRAG = /* glsl */`
uniform vec3 uCamPos;
varying vec3 vW, vN, vC;
${ATMOS}
${SHADOW}
void main() {
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
  float sh = terrainShadow(vW, vec3(0.0, 1.0, 0.0));
  float lit = max(dot(n, uSunDir), 0.0) * 0.8 + 0.2;
  vec3 col = vC * (uSunCol * lit * sh * 0.85 + uAmbient * (0.75 + 0.25 * n.y));
  col = aerial(col, vW, uCamPos);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class StreetFurniture {
  constructor(scene) {
    this.group = new THREE.Group(); this.group.name = 'streetFurniture'; scene.add(this.group);
    this.mat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: VERT, fragmentShader: FRAG, vertexColors: true, side: THREE.DoubleSide });
    this.models = new Map();   // key -> geometry
    this.meshes = new Map();   // key -> InstancedMesh
    this.count = 0;
  }
  key(kind, variant) {
    if (kind === KIND.CAR) return `car${CAR_TYPES[variant & 7] || 'hatch'}`;
    if (kind === KIND.GUIDEPOST) return `gp${variant & 7}`;
    if (kind === KIND.BENCH) return `bench${variant & 1}`;
    return `k${kind}`;
  }
  geometry(key, kind, variant) {
    let g = this.models.get(key);
    if (g) return g;
    switch (kind) {
      case KIND.SIGNAL: g = signal(); break;
      case KIND.STOP: g = stopSign(); break;
      case KIND.GIVEWAY: g = giveWay(); break;
      case KIND.LAMP: g = lamp(); break;
      case KIND.BUSSTOP: g = busStop(); break;
      case KIND.SHELTER: g = shelter(); break;
      case KIND.GUIDEPOST: g = guidepost(variant & 7); break;
      case KIND.LEVELX: g = levelCrossing(); break;
      case KIND.CAR: g = car(CAR_TYPES[variant & 7] || 'hatch'); break;
      case KIND.BENCH: g = bench(variant & 1); break;
      case KIND.BOLLARD: g = bollard(); break;
      default: return null;
    }
    this.models.set(key, g); return g;
  }
  // stop name boards on the bus-stop signs: [{ x, y, z, yaw, name }] (world/local coords); one small canvas each, both faces
  setStops(stops) {
    if (this.stopGroup) { for (const m of this.stopGroup.children) { m.material.map.dispose(); m.material.dispose(); } this.group.remove(this.stopGroup); }
    this.stopGroup = new THREE.Group(); this.group.add(this.stopGroup);
    const geo = this.stopGeo || (this.stopGeo = new THREE.PlaneGeometry(0.54, 0.11));
    for (const st of stops) {
      if (!st.name) continue;
      const cv = document.createElement('canvas'); cv.width = 512; cv.height = 104;
      const g = cv.getContext('2d'); g.fillStyle = '#f2c21b'; g.fillRect(0, 0, 512, 104);
      g.fillStyle = '#111'; let fs = 64; g.font = `bold ${fs}px Arial, Helvetica, sans-serif`;
      while (g.measureText(st.name).width > 490 && fs > 24) { fs -= 4; g.font = `bold ${fs}px Arial, Helvetica, sans-serif`; }
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(st.name, 256, 54);
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      const mat = new THREE.MeshBasicMaterial({ map: tex, color: 0xd8d8d8 });
      for (const side of [1, -1]) {
        const m = new THREE.Mesh(geo, mat);
        const lx = 0.036 * side, c = Math.cos(st.yaw), sn = Math.sin(st.yaw);
        m.position.set(st.x + lx * c, st.y + 2.42, st.z - lx * sn);
        m.rotation.y = st.yaw + (side > 0 ? Math.PI / 2 : -Math.PI / 2);
        this.stopGroup.add(m);
      }
    }
  }
  // items: iterable of { kind, variant, x, y, z, yaw } in world (local) coordinates: x east, y up, z south
  set(items) {
    const by = new Map();
    for (const it of items) {
      const k = this.key(it.kind, it.variant);
      if (!by.has(k)) by.set(k, []);
      by.get(k).push(it);
    }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
    for (const [k, mesh] of this.meshes) if (!by.has(k)) mesh.count = 0;
    this.count = 0;
    for (const [k, list] of by) {
      const first = list[0], geo = this.geometry(k, first.kind, first.variant);
      if (!geo) continue;
      let mesh = this.meshes.get(k);
      if (!mesh || mesh.instanceMatrix.count < list.length) {
        if (mesh) { this.group.remove(mesh); mesh.dispose(); }
        const cap = Math.max(64, Math.ceil(list.length * 1.5));
        mesh = new THREE.InstancedMesh(geo, this.mat, cap);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3);
        mesh.frustumCulled = false; this.meshes.set(k, mesh); this.group.add(mesh);
      }
      list.forEach((it, i) => {
        q.setFromAxisAngle(up, it.yaw); p.set(it.x, it.y, it.z);
        m4.compose(p, q, s); mesh.setMatrixAt(i, m4);
        if (it.kind === KIND.CAR) { col.setHex(CAR_COLOURS[(it.variant >> 3) & 15]); mesh.setColorAt(i, col); }
      });
      mesh.count = list.length; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      this.count += list.length;
    }
  }
}
