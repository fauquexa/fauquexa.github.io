// Streaming terrain: swisstopo quantized-mesh (EPSG:4326 TMS) + SWISSIMAGE (WMTS 3857) + swisstopo vector-tile masks
// (water / forest / glacier, roads painted on the imagery). A screen-space-error quadtree picks tiles every frame.
import * as THREE from 'three';
import { wgsToLV95, E0, N0, mercX, mercY } from './geo.js';
import { decodeMVT } from './mvt.js';
import { U, CURV_VERT, ATMOS, SHADOW } from './shaders.js';

const TERRAIN = 'https://3d.geo.admin.ch/ch.swisstopo.terrain.3d/v1/20250101/';
const TVER = '?v=1.43646.0';
const WMTS = (z, x, y) => `https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/${z}/${x}/${y}.jpeg`;
const MVT = (z, x, y) => `https://vectortiles${(x + y) % 5}.geo.admin.ch/tiles/ch.swisstopo.base.vt/v1.0.0/${z}/${x}/${y}.pbf`;

export const PILOT = { lon0: 7.543, lat0: 46.409, lon1: 8.198, lat1: 46.771 };
const OUTER = { lon0: 6.9, lat0: 46.05, lon1: 8.95, lat1: 47.25 };
const ROOT_Z = 9;

// ---------- material ----------
const TERRAIN_VERT = /* glsl */`
${CURV_VERT}
attribute vec2 uvM;
varying vec2 vUv, vUvM;
varying vec3 vW, vN;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz; vN = normal; vUv = uv; vUvM = uvM;
  gl_Position = projectionMatrix * viewMatrix * curved(wp);
}`;
const TERRAIN_FRAG = /* glsl */`
uniform sampler2D map, mask;
uniform float hasMask, uSnowLine, uTime, uReflPass, uWaterLevel;
uniform vec2 uLakes;
uniform vec3 uCamPos;
varying vec2 vUv, vUvM;
varying vec3 vW, vN;
${ATMOS}
${SHADOW}
/*REFL*/
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
void main() {
  if (uReflPass > 0.5 && vW.y < uWaterLevel - 2.0) discard;
  vec3 n = normalize(vN);
  vec3 img = texture2D(map, vUv).rgb;
  vec4 m = hasMask > 0.5 ? texture2D(mask, vUvM) : vec4(0.0);
  float slope = n.y;                     // 1 = flat
  float h = vW.y;
  // --- de-shadow the orthophoto: its baked sun conflicts with ours ---
  float lum = dot(img, vec3(0.299, 0.587, 0.114));
  float lift = 0.055 / (lum + 0.055);    // strong for dark (shadowed) pixels
  vec3 alb = img * (1.0 + 1.6 * lift * smoothstep(1400.0, 2400.0, h));
  alb = mix(alb, alb * vec3(1.03, 1.0, 0.97), 0.5);
  // --- steep faces: the orthophoto smears into vertical streaks, so swap in triplanar rock tinted by the photo ---
  float cliff = 1.0 - smoothstep(0.42, 0.72, slope);
  if (cliff > 0.0) {
    vec3 w = abs(n); w /= (w.x + w.y + w.z);
    vec3 P = vW * 0.045;
    float camD = length(vW - uCamPos);
    float nearF = 1.0 - smoothstep(2500.0, 9000.0, camD);     // fade fine detail with distance (no moire)
    float st = (sin(vW.y * 0.16 + vnoise(vW.xz * 0.01) * 5.0) * 0.5 + 0.5) * nearF;   // limestone strata, ~40 m
    float rx = 0.6 * vnoise(P.zy) + 0.4 * nearF * vnoise(P.zy * 3.7);
    float rz = 0.6 * vnoise(P.xy) + 0.4 * nearF * vnoise(P.xy * 3.7);
    float ry = 0.6 * vnoise(P.xz) + 0.4 * nearF * vnoise(P.xz * 3.7);
    float r = rx * w.x + rz * w.z + ry * w.y + 0.2 * (1.0 - nearF);
    vec3 tint = texture2D(map, vUv, 4.5).rgb;
    float tl = dot(tint, vec3(0.333));
    vec3 rockBase = mix(vec3(0.27, 0.28, 0.30), tint / max(tl, 0.05) * 0.27, 0.35);
    vec3 rockCol = rockBase * (0.6 + 0.8 * r) * (0.9 + 0.18 * st);
    alb = mix(alb, rockCol, cliff * 0.9);
  }
  // --- snow & glacier ---
  float nz = vnoise(vW.xz * 0.004) * 1.4 + vnoise(vW.xz * 0.016) * 0.6 - 1.0;
  float brk = vnoise(vW.xz * 0.06) + 0.5 * vnoise(vW.xz * 0.21) - 0.75;
  float steep = smoothstep(0.55, 0.8, slope + nz * 0.08 + brk * 0.3);
  float snowAlt = smoothstep(uSnowLine - 150.0, uSnowLine + 250.0, h + nz * 220.0);
  float bright = smoothstep(0.38, 0.62, lum) * smoothstep(0.35, 0.6, slope);
  float snow = clamp(snowAlt * steep + bright * snowAlt * 0.8, 0.0, 1.0);
  float glacier = m.b * (1.0 - cliff);
  vec3 snowCol = vec3(0.93, 0.95, 0.99);
  float micro = vnoise(vW.xz * 0.05);
  vec3 iceCol = mix(vec3(0.70, 0.79, 0.86), snowCol, smoothstep(2900.0, 3300.0, h));
  alb = mix(alb, iceCol * (0.88 + 0.12 * micro), glacier * 0.55);
  alb = mix(alb, snowCol * (0.93 + 0.07 * micro), snow);
  // --- light ---
  float sh = terrainShadow(vW, n);
  float ndl = max(dot(n, uSunDir), 0.0);
  vec3 amb = uAmbient * (0.62 + 0.38 * n.y);
  vec3 col = alb * (uSunCol * ndl * sh + amb);
  // snow sparkle / sheen
  vec3 V = normalize(uCamPos - vW);
  float spec = pow(max(dot(reflect(-uSunDir, n), V), 0.0), 24.0);
  col += uSunCol * spec * sh * 0.12 * (snow + glacier * 0.5);
  // --- water (lakes): vector-tile mask, or the known lake levels ---
  float water = max(m.r, step(min(abs(h - uLakes.x), abs(h - uLakes.y)), 0.9) * step(0.9995, slope) * (1.0 - hasMask));
  if (water > 0.5 && uReflPass < 0.5) {
    vec2 q = vW.xz * 0.05 + vec2(uTime * 0.3, uTime * 0.2);
    vec3 wn = normalize(vec3((vnoise(q) - 0.5) * 0.08, 1.0, (vnoise(q + 17.0) - 0.5) * 0.08));
    vec3 R = reflect(-V, wn);
    float fres = 0.03 + 0.97 * pow(1.0 - max(dot(V, wn), 0.0), 5.0);
    vec3 deep = vec3(0.03, 0.12, 0.14) * (uAmbient + uSunCol * 0.2);
    vec3 refl = reflSample(R);
    col = mix(deep, refl, clamp(fres + 0.25, 0.0, 1.0));
    col += uSunCol * pow(max(dot(R, uSunDir), 0.0), 300.0) * 3.0 * sh;
  }
  col = aerial(col, vW, uCamPos);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

let reflTexUniform = { value: null }, reflMatUniform = { value: new THREE.Matrix4() }, reflOn = { value: 0 };
const REFL = /* glsl */`
uniform sampler2D uRefl; uniform mat4 uReflMat; uniform float uReflOn;
vec3 reflSample(vec3 R) {
  vec3 sky = skyColor(R);
  if (uReflOn < 0.5) return sky;
  vec4 c = uReflMat * vec4(vW + vec3(R.x, 0.0, R.z) * 4.0, 1.0);
  vec2 uv = c.xy / c.w * 0.5 + 0.5;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return sky;
  vec4 r = texture2D(uRefl, uv);
  return mix(sky, r.rgb, r.a);
}`;

export function makeTerrainMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...U, map: { value: null }, mask: { value: null }, hasMask: { value: 0 }, uRefl: reflTexUniform, uReflMat: reflMatUniform, uReflOn: reflOn },
    vertexShader: TERRAIN_VERT,
    fragmentShader: TERRAIN_FRAG.replace('/*REFL*/', REFL), side: THREE.DoubleSide,
  });
}
export const reflection = { tex: reflTexUniform, mat: reflMatUniform, on: reflOn };

// height-only material for the shadow heightmap pass (no curvature, writes world y)
export const heightMat = new THREE.ShaderMaterial({
  vertexShader: `varying float vY; void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vY = wp.y; gl_Position = projectionMatrix * viewMatrix * wp; }`,
  fragmentShader: `varying float vY; void main(){ gl_FragColor = vec4(vY, 0.0, 0.0, 1.0); }`,
  side: THREE.DoubleSide,
});

// ---------- quantized-mesh decoding ----------
function zz(a) { let v = 0; for (let i = 0; i < a.length; i++) { const d = a[i]; v += (d >> 1) ^ -(d & 1); a[i] = v; } return a; }
function hwm(idx) { let h = 0; for (let i = 0; i < idx.length; i++) { const c = idx[i]; idx[i] = h - c; if (c === 0) h++; } return idx; }
function octDecode(x, y, out) {
  let fx = x / 255 * 2 - 1, fy = y / 255 * 2 - 1, fz = 1 - Math.abs(fx) - Math.abs(fy);
  if (fz < 0) { const ox = fx; fx = (1 - Math.abs(fy)) * Math.sign(ox || 1); fy = (1 - Math.abs(ox)) * Math.sign(fy || 1); }
  const l = Math.hypot(fx, fy, fz); out[0] = fx / l; out[1] = fy / l; out[2] = fz / l; return out;
}
export function decodeQM(buf) {
  const dv = new DataView(buf); let p = 88;
  const minH = dv.getFloat32(24, true), maxH = dv.getFloat32(28, true);
  const n = dv.getUint32(p, true); p += 4;
  const uvh = new Uint16Array(buf.slice(p, p + 6 * n)); p += 6 * n;
  const u = zz(new Int32Array(uvh.subarray(0, n))), v = zz(new Int32Array(uvh.subarray(n, 2 * n))), hq = zz(new Int32Array(uvh.subarray(2 * n)));
  const big = n > 65536, isz = big ? 4 : 2;
  if (p % isz) p += isz - (p % isz);
  const tc = dv.getUint32(p, true); p += 4;
  const idx = hwm(big ? new Uint32Array(buf.slice(p, p + tc * 12)) : new Uint16Array(buf.slice(p, p + tc * 6))); p += tc * 3 * isz;
  const edges = [];
  for (let e = 0; e < 4; e++) {
    const c = dv.getUint32(p, true); p += 4;
    edges.push(big ? new Uint32Array(buf.slice(p, p + c * 4)) : new Uint16Array(buf.slice(p, p + c * 2))); p += c * isz;
  }
  let normals = null;
  while (p < buf.byteLength) {
    const id = dv.getUint8(p), len = dv.getUint32(p + 1, true); p += 5;
    if (id === 1) normals = new Uint8Array(buf.slice(p, p + len));
    p += len;
  }
  return { n, u, v, hq, minH, maxH, idx, edges, normals };
}

// ---------- tiles ----------
class Node {
  constructor(z, x, y, parent) {
    this.z = z; this.x = x; this.y = y; this.parent = parent;
    this.d = 180 / 2 ** z; this.lon0 = -180 + x * this.d; this.lat0 = -90 + y * this.d;
    this.key = `${z}/${x}/${y}`;
    this.state = 0; this.children = null; this.leaf = false; this.mesh = null; this.used = 0;
    this.minH = parent ? parent.minH : -100; this.maxH = parent ? parent.maxH : 4800;
    this.inPilot = !(this.lon0 > PILOT.lon1 || this.lon0 + this.d < PILOT.lon0 || this.lat0 > PILOT.lat1 || this.lat0 + this.d < PILOT.lat0);
    // local-frame xz box from the corners and edge midpoints
    const o = {}; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const a of [0, 0.5, 1]) for (const b of [0, 0.5, 1]) {
      wgsToLV95(this.lon0 + a * this.d, this.lat0 + b * this.d, o);
      const lx = o.E - E0, lz = -(o.N - N0);
      x0 = Math.min(x0, lx); x1 = Math.max(x1, lx); z0 = Math.min(z0, lz); z1 = Math.max(z1, lz);
    }
    this.box = new THREE.Box3(new THREE.Vector3(x0, this.minH, z0), new THREE.Vector3(x1, this.maxH, z1));
    this.size = x1 - x0;
  }
  setH(a, b) { this.minH = a; this.maxH = b; this.box.min.y = a; this.box.max.y = b; }
}

const geCache = (z) => 19.27 * 2 ** (12 - z);
export const LAKE_LEVELS = [557.8, 563.7];

export class Terrain {
  constructor(scene, opts = {}) {
    this.scene = scene;
    this.group = new THREE.Group(); scene.add(this.group);
    this.nodes = new Map(); this.roots = [];
    this.inflight = 0; this.maxInflight = 8; this.queue = new Map();
    this.maxSSE = opts.maxSSE || 3.0;
    this.drawn = []; this.hmCover = []; this.frame = 0; this.version = 0;
    this.mvtCache = new Map(); this.mvtPending = new Map();
    this.stats = { tiles: 0, loaded: 0, req: 0, img: 0, mvt: 0 };
    this.onTileReady = null;
    const d = 180 / 2 ** ROOT_Z;
    for (let x = Math.floor((OUTER.lon0 + 180) / d); x <= Math.floor((OUTER.lon1 + 180) / d); x++)
      for (let y = Math.floor((OUTER.lat0 + 90) / d); y <= Math.floor((OUTER.lat1 + 90) / d); y++) {
        const n = new Node(ROOT_Z, x, y, null); this.nodes.set(n.key, n); this.roots.push(n);
      }
    this.frustum = new THREE.Frustum(); this._m = new THREE.Matrix4(); this._v = new THREE.Vector3(); this._b = new THREE.Box3();
  }

  maxZ(n) { return n.inPilot ? 17 : 12; }

  update(camera, viewH) {
    this.frame++;
    camera.updateMatrixWorld();
    this._m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this._m);
    this.K = viewH / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    this.cam = camera.position;
    for (const m of this.drawn) m.visible = false;
    this.drawn = []; this.hmCover = [];
    for (const r of this.roots) this.visit(r);
    for (const m of this.drawn) m.visible = true;
    this.pump();
    if (this.frame % 120 === 0) this.evict();
    this.stats.tiles = this.drawn.length;
  }

  dist(n) {
    // curvature: far boxes sit lower than their nominal heights
    const b = this._b.copy(n.box), c = this.cam;
    const dx = Math.max(b.min.x - c.x, 0, c.x - b.max.x), dz = Math.max(b.min.z - c.z, 0, c.z - b.max.z);
    const drop = (dx * dx + dz * dz) / 12742000;
    b.min.y -= drop; b.max.y -= drop;
    return { d: Math.max(b.distanceToPoint(c), 1), b };
  }

  visit(n) {
    n.used = this.frame;
    const { d, b } = this.dist(n);
    if (!this.frustum.intersectsBox(b)) { if (n.state === 2) this.hmCover.push(n.mesh); else if (!n.parent) this.request(n, 0.01); return; }
    const sse = geCache(n.z) * this.K / d;
    if (sse > this.maxSSE && n.z < this.maxZ(n) && !n.leaf) {
      if (!n.children) n.children = [0, 1, 2, 3].map((i) => {
        const c = new Node(n.z + 1, 2 * n.x + (i & 1), 2 * n.y + (i >> 1), n); this.nodes.set(c.key, c); return c;
      });
      let ready = true;
      for (const c of n.children) {
        if (c.state === 2) continue;
        if (!this.frustum.intersectsBox(this.dist(c).b)) continue;
        ready = false; this.request(c, sse);
      }
      if (ready) { for (const c of n.children) this.visit(c); return; }
    }
    if (n.state === 2) { this.drawn.push(n.mesh); return; }
    this.request(n, sse + 1);
    if (n.children && n.children.every((c) => c.state === 2)) for (const c of n.children) this.visit(c);
  }

  request(n, prio) {
    if (n.state !== 0) return;
    const q = this.queue.get(n);
    if (q === undefined || q < prio) this.queue.set(n, prio);
  }

  pump() {
    if (this.inflight >= this.maxInflight || !this.queue.size) { this.queue.clear(); return; }
    const list = [...this.queue.entries()].sort((a, b) => b[1] - a[1]);
    this.queue.clear();
    for (const [n] of list) {
      if (this.inflight >= this.maxInflight) break;
      if (n.state !== 0) continue;
      n.state = 1; this.inflight++;
      this.load(n).then(() => { n.state = 2; this.version++; this.onTileReady?.(n); })
        .catch((e) => { n.state = 3; if (n.parent) n.parent.leaf = true; if (!/404|403/.test(String(e))) console.warn('tile', n.key, e); })
        .finally(() => { this.inflight--; });
    }
  }

  evict() {
    const old = this.frame - 600;
    for (const n of this.nodes.values()) {
      if (n.z > ROOT_Z && n.state === 2 && n.used < old) {
        this.group.remove(n.mesh); n.mesh.geometry.dispose();
        n.mesh.material.uniforms.map.value?.dispose(); n.mesh.material.uniforms.mask.value?.dispose(); n.mesh.material.dispose();
        n.mesh = null; n.state = 0; n.trees?.dispose?.(); n.trees = null;
      }
    }
  }

  async fetchBuf(url) {
    this.stats.req++;
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${r.status} ${url}`);
    return r.arrayBuffer();
  }

  async load(n) {
    const tPromise = this.fetchBuf(`${TERRAIN}${n.key}.terrain${TVER}`);
    // imagery mercator window = the tile's lon/lat box
    const mx0 = mercX(n.lon0), mx1 = mercX(n.lon0 + n.d), my0 = mercY(n.lat0 + n.d), my1 = mercY(n.lat0);
    const Z = Math.min(18, n.z + 2);
    const W = Math.round(128 * 2 ** (Z - n.z)), H = Math.round(W * (my1 - my0) / (mx1 - mx0));
    const imgPromise = this.composite(Z, mx0, mx1, my0, my1, W, H, n);
    const maskPromise = n.z >= 11 ? this.mask(n, mx0, mx1, my0, my1) : Promise.resolve(null);
    const buf = await tPromise;
    const qm = decodeQM(buf);
    n.setH(qm.minH - 60, qm.maxH - 40);   // ellipsoidal -> roughly orthometric bounds (refined below)
    const geo = this.buildGeometry(n, qm, mx0, mx1, my0, my1);
    const [canvas, mask] = await Promise.all([imgPromise, maskPromise]);
    if (mask?.roads?.length) this.paintRoads(canvas, mask.roads, n.size);
    const mat = makeTerrainMaterial();
    const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
    mat.uniforms.map.value = tex;
    if (mask) {
      const mt = new THREE.CanvasTexture(mask.canvas); mt.colorSpace = THREE.NoColorSpace;
      mat.uniforms.mask.value = mt; mat.uniforms.hasMask.value = 1;
      n.maskCanvas = mask.canvas;
      n.hasWater = mask.wcount > 3 && LAKE_LEVELS.some((L) => n.minH < L + 4);
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(n.cx, 0, n.cz); mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    mesh.visible = false; mesh.frustumCulled = false; mesh.userData.node = n;
    n.mesh = mesh; n.qm = { u: qm.u, v: qm.v, idx: qm.idx, pos: geo.attributes.position.array, n: qm.n };
    this.group.add(mesh);
    this.stats.loaded++;
  }

  buildGeometry(n, qm, mx0, mx1, my0, my1) {
    const N = qm.n, o = {}, nn = [0, 0, 0];
    // edge vertices get a skirt copy
    const skirtIdx = []; for (const e of qm.edges) skirtIdx.push(...e);
    const total = N + skirtIdx.length;
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2), uvm = new Float32Array(total * 2);
    // tile centre in local coords
    wgsToLV95(n.lon0 + n.d / 2, n.lat0 + n.d / 2, o);
    n.cx = o.E - E0; n.cz = -(o.N - N0);
    const dH = (qm.maxH - qm.minH) / 32767;
    let ymin = 1e9, ymax = -1e9;
    const lat0r = n.lat0 * Math.PI / 180, dr = n.d * Math.PI / 180, lon0r = n.lon0 * Math.PI / 180;
    for (let i = 0; i < N; i++) {
      const fu = qm.u[i] / 32767, fv = qm.v[i] / 32767;
      const lon = n.lon0 + fu * n.d, lat = n.lat0 + fv * n.d;
      wgsToLV95(lon, lat, o);
      const y = qm.minH + qm.hq[i] * dH + o.dh;
      pos[3 * i] = o.E - E0 - n.cx; pos[3 * i + 1] = y; pos[3 * i + 2] = -(o.N - N0) - n.cz;
      ymin = Math.min(ymin, y); ymax = Math.max(ymax, y);
      uv[2 * i] = (mercX(lon) - mx0) / (mx1 - mx0); uv[2 * i + 1] = 1 - (mercY(lat) - my0) / (my1 - my0);
      uvm[2 * i] = uv[2 * i]; uvm[2 * i + 1] = uv[2 * i + 1];
      if (qm.normals) {
        octDecode(qm.normals[2 * i], qm.normals[2 * i + 1], nn);
        const la = lat0r + fv * dr, lo = lon0r + fu * dr, sla = Math.sin(la), cla = Math.cos(la), slo = Math.sin(lo), clo = Math.cos(lo);
        const e = -slo * nn[0] + clo * nn[1];
        const no = -sla * clo * nn[0] - sla * slo * nn[1] + cla * nn[2];
        const up = cla * clo * nn[0] + cla * slo * nn[1] + sla * nn[2];
        nor[3 * i] = e; nor[3 * i + 1] = up; nor[3 * i + 2] = -no;
      } else nor[3 * i + 1] = 1;
    }
    n.setH(ymin, ymax);
    const skirt = Math.max(8, n.size * 0.015);
    for (let k = 0; k < skirtIdx.length; k++) {
      const s = skirtIdx[k], t = N + k;
      pos[3 * t] = pos[3 * s]; pos[3 * t + 1] = pos[3 * s + 1] - skirt; pos[3 * t + 2] = pos[3 * s + 2];
      nor[3 * t] = nor[3 * s]; nor[3 * t + 1] = nor[3 * s + 1]; nor[3 * t + 2] = nor[3 * s + 2];
      uv[2 * t] = uv[2 * s]; uv[2 * t + 1] = uv[2 * s + 1]; uvm[2 * t] = uvm[2 * s]; uvm[2 * t + 1] = uvm[2 * s + 1];
    }
    // skirt triangles: walk each edge sorted along the edge
    const idx = Array.from(qm.idx);
    let base = N;
    qm.edges.forEach((e, ei) => {
      const ord = Array.from(e.keys()).sort((a, b) => (ei === 0 || ei === 2) ? qm.v[e[a]] - qm.v[e[b]] : qm.u[e[a]] - qm.u[e[b]]);
      for (let k = 0; k + 1 < ord.length; k++) {
        const a = e[ord[k]], b = e[ord[k + 1]], as = base + ord[k], bs = base + ord[k + 1];
        idx.push(a, as, b, b, as, bs);
      }
      base += e.length;
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('uvM', new THREE.BufferAttribute(uvm, 2));
    g.setIndex(total > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
    return g;
  }

  async composite(Z, mx0, mx1, my0, my1, W, H, n) {
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    g.fillStyle = '#6f7a62'; g.fillRect(0, 0, W, H);
    const s = 2 ** Z, px0 = mx0 * s, px1 = mx1 * s, py0 = my0 * s, py1 = my1 * s;
    const sx = W / (px1 - px0), sy = H / (py1 - py0);
    const jobs = [];
    for (let tx = Math.floor(px0); tx < px1; tx++) for (let ty = Math.floor(py0); ty < py1; ty++) {
      jobs.push(fetch(WMTS(Z, tx, ty)).then((r) => r.ok ? r.blob() : null).then((b) => b && createImageBitmap(b)).then((bm) => {
        if (!bm) return; this.stats.img++;
        g.drawImage(bm, (tx - px0) * sx - 0.3, (ty - py0) * sy - 0.3, sx + 0.6, sy + 0.6); bm.close();
      }).catch(() => {}));
    }
    await Promise.all(jobs);
    return cv;
  }

  getMVT(z, x, y) {
    const k = `${z}/${x}/${y}`;
    if (this.mvtCache.has(k)) return Promise.resolve(this.mvtCache.get(k));
    if (this.mvtPending.has(k)) return this.mvtPending.get(k);
    const p = fetch(MVT(z, x, y)).then((r) => r.ok ? r.arrayBuffer() : null).then((b) => {
      const d = b ? decodeMVT(b, new Set(['water', 'landcover', 'transportation'])) : {};
      this.stats.mvt++;
      this.mvtCache.set(k, d); this.mvtPending.delete(k);
      if (this.mvtCache.size > 160) this.mvtCache.delete(this.mvtCache.keys().next().value);
      return d;
    }).catch(() => ({}));
    this.mvtPending.set(k, p); return p;
  }

  // mask canvas: R water, G forest, B glacier. Roads returned as polylines in mask-uv space.
  async mask(n, mx0, mx1, my0, my1) {
    const Zm = Math.min(14, n.z + 1);
    const s = 2 ** Zm, W = 256, H = Math.round(256 * (my1 - my0) / (mx1 - mx0));
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'lighter';
    const roads = [];
    const jobs = [];
    for (let tx = Math.floor(mx0 * s); tx < mx1 * s; tx++) for (let ty = Math.floor(my0 * s); ty < my1 * s; ty++) jobs.push(this.getMVT(Zm, tx, ty).then((d) => ({ d, tx, ty })));
    const tiles = await Promise.all(jobs);
    const fx = W / ((mx1 - mx0) * s), fy = H / ((my1 - my0) * s);
    const path = (f, tx, ty) => {
      g.beginPath();
      const k = 1 / f.extent;
      for (const r of f.rings) {
        for (let i = 0; i < r.length; i += 2) {
          const X = (tx + r[i] * k - mx0 * s) * fx, Y = (ty + r[i + 1] * k - my0 * s) * fy;
          if (i === 0) g.moveTo(X, Y); else g.lineTo(X, Y);
        }
      }
    };
    for (const { d, tx, ty } of tiles) {
      for (const f of d.water || []) if (f.type === 3) { path(f, tx, ty); g.fillStyle = '#ff0000'; g.fill('evenodd'); }
      for (const f of d.landcover || []) if (f.type === 3) {
        const c = f.props.class;
        if (c === 'forest' || c === 'wood') { path(f, tx, ty); g.fillStyle = '#00ff00'; g.fill('evenodd'); }
        else if (c === 'glacier' || c === 'ice') { path(f, tx, ty); g.fillStyle = '#0000ff'; g.fill('evenodd'); }
      }
      if (n.z >= 13) for (const f of d.transportation || []) if (f.type === 2) {
        const c = f.props.class;
        const w = { motorway: 13, trunk: 10, primary: 8, secondary: 7, tertiary: 6, minor: 4.5, service: 3.2, track: 2.6, rail: 3, transit: 3 }[c];
        if (!w || f.props.brunnel === 'tunnel') continue;
        const k = 1 / f.extent;
        for (const r of f.rings) {
          const pts = [];
          for (let i = 0; i < r.length; i += 2) pts.push((tx + r[i] * k - mx0 * s) / ((mx1 - mx0) * s), (ty + r[i + 1] * k - my0 * s) / ((my1 - my0) * s));
          roads.push({ pts, w, rail: c === 'rail' || c === 'transit' });
        }
      }
    }
    // per-class names, logged once for tuning
    if (!Terrain._logged && tiles.length) {
      Terrain._logged = true;
      const cl = new Set(); for (const { d } of tiles) { for (const f of d.landcover || []) cl.add('lc:' + f.props.class); for (const f of d.transportation || []) cl.add('tr:' + f.props.class); for (const f of d.water || []) cl.add('w:' + f.props.class); }
      console.log('mvt classes', [...cl].join(' '));
    }
    const red = g.getImageData(0, 0, W, H).data; let wcount = 0;
    for (let i = 0; i < red.length; i += 64) if (red[i] > 128) wcount++;
    return { canvas: cv, roads, wcount };
  }

  paintRoads(cv, roads, metres) {
    const g = cv.getContext('2d'), W = cv.width, H = cv.height;
    // metres per canvas pixel: tile width in metres / W
    const mpp = metres / W;
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const pass of [0, 1]) for (const r of roads) {
      g.beginPath();
      for (let i = 0; i < r.pts.length; i += 2) { const X = r.pts[i] * W, Y = r.pts[i + 1] * H; if (i === 0) g.moveTo(X, Y); else g.lineTo(X, Y); }
      const wpx = r.w / mpp;
      if (r.rail) { if (pass) { g.strokeStyle = 'rgba(70,62,55,0.55)'; g.lineWidth = Math.max(1, wpx * 0.6); g.stroke(); } continue; }
      if (pass === 0) { g.strokeStyle = 'rgba(40,40,38,0.35)'; g.lineWidth = wpx + 2; }
      else { g.strokeStyle = 'rgba(112,112,110,0.78)'; g.lineWidth = Math.max(1, wpx); }
      g.stroke();
    }
  }

  // ground height (orthometric) under local x,z from the finest loaded tile, or null
  heightAt(x, z) {
    let best = null;
    for (const m of this.drawn) {
      const n = m.userData.node;
      if (x < n.box.min.x || x > n.box.max.x || z < n.box.min.z || z > n.box.max.z) continue;
      if (best && best.z >= n.z) continue;
      best = n;
    }
    if (!best) return null;
    return triHeight(best, x - best.cx, z - best.cz);
  }
}

// brute-force point-in-triangle over the tile (fine for a few calls per frame)
export function triHeight(n, x, z) {
  const P = n.qm.pos, I = n.qm.idx;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const x0 = P[a], z0 = P[a + 2], x1 = P[b], z1 = P[b + 2], x2 = P[c], z2 = P[c + 2];
    const det = (z1 - z2) * (x0 - x2) + (x2 - x1) * (z0 - z2);
    if (det === 0) continue;
    const l0 = ((z1 - z2) * (x - x2) + (x2 - x1) * (z - z2)) / det;
    const l1 = ((z2 - z0) * (x - x2) + (x0 - x2) * (z - z2)) / det;
    const l2 = 1 - l0 - l1;
    if (l0 >= -1e-6 && l1 >= -1e-6 && l2 >= -1e-6) return l0 * P[a + 1] + l1 * P[b + 1] + l2 * P[c + 1];
  }
  return null;
}
