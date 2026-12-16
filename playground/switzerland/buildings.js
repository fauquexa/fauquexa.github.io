// swissBUILDINGS3D (3D Tiles b3dm, Draco) streamed by 1 km chunks around the camera, recoloured, merged per chunk.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/GLTFLoader.js';
import { DRACOLoader } from './vendor/DRACOLoader.js';
import { wgsToLV95, ecefToGeo, E0, N0, localToLV95 } from './geo.js';
import { U, CURV_VERT, ATMOS, SHADOW } from './shaders.js';

const BASE = 'https://3d.geo.admin.ch/ch.swisstopo.swissbuildings3d.3d/v1/';
const CHUNK = 1000, RADIUS = 4500;

const VERT = /* glsl */`
${CURV_VERT}
attribute vec3 color;
varying vec3 vW, vN, vC;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz; vN = normal; vC = color;
  gl_Position = projectionMatrix * viewMatrix * curved(wp);
}`;
const FRAG = /* glsl */`
uniform vec3 uCamPos; uniform float uReflPass, uWaterLevel;
varying vec3 vW, vN, vC;
${ATMOS}
${SHADOW}
void main() {
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  float sh = terrainShadow(vW, vec3(0.0, 1.0, 0.0));
  float ndl = max(dot(n, uSunDir), 0.0);
  vec3 col = vC * (uSunCol * ndl * sh + uAmbient * (0.65 + 0.35 * n.y));
  col = aerial(col, vW, uCamPos);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const ROOFS = [[0.30, 0.25, 0.22], [0.24, 0.22, 0.22], [0.42, 0.28, 0.22], [0.36, 0.34, 0.33], [0.48, 0.30, 0.24], [0.20, 0.18, 0.17]];
const WALLS = [[0.86, 0.83, 0.76], [0.80, 0.76, 0.68], [0.46, 0.32, 0.22], [0.55, 0.40, 0.28], [0.90, 0.88, 0.84], [0.72, 0.66, 0.58]];
const srgb = (c) => c.map((v) => Math.pow(v, 2.2));

export class Buildings {
  constructor(scene, renderer) {
    this.group = new THREE.Group(); scene.add(this.group);
    this.mat = new THREE.ShaderMaterial({ uniforms: U, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide });
    this.chunks = new Map(); this.loading = 0; this.count = 0; this.frame = 0;
    const draco = new DRACOLoader(); draco.setDecoderPath(new URL('./vendor/draco/', import.meta.url).href); draco.setWorkerLimit(3);
    this.loader = new GLTFLoader(); this.loader.setDRACOLoader(draco);
    this.ready = fetch(new URL('./data/bldg_index.json', import.meta.url)).then((r) => r.json()).then((ix) => this.index(ix));
  }

  index(ix) {
    const o = {};
    for (const key in ix) {
      const s = ix[key], bits = Uint8Array.from(atob(s.bits), (c) => c.charCodeAt(0));
      for (let j = 0; j < s.h; j++) for (let i = 0; i < s.w; i++) {
        const b = j * s.w + i;
        if (!(bits[b >> 3] & (1 << (b & 7)))) continue;
        const x = s.x0 + i, y = s.y0 + j;
        const lon = s.lon0 + (x + 0.5) * s.dlon, lat = s.lat0 + (y + 0.5) * s.dlat;
        wgsToLV95(lon, lat, o);
        const ck = `${Math.floor(o.E / CHUNK)}_${Math.floor(o.N / CHUNK)}`;
        let c = this.chunks.get(ck);
        if (!c) { c = { key: ck, E: (Math.floor(o.E / CHUNK) + 0.5) * CHUNK, N: (Math.floor(o.N / CHUNK) + 0.5) * CHUNK, urls: [], state: 0, mesh: null }; this.chunks.set(ck, c); }
        c.urls.push(`${BASE}${s.path}${x}/${y}.b3dm`);
      }
    }
    this.indexed = true;
  }

  update(camera, agl) {
    if (!this.indexed || ++this.frame % 20) return;
    const lv = localToLV95(camera.position.x, camera.position.z);
    const far = agl > 9000;
    const want = [];
    for (const c of this.chunks.values()) {
      const d = Math.hypot(c.E - lv.E, c.N - lv.N);
      if (c.state === 2 && (d > RADIUS * 1.5 || far)) { this.group.remove(c.mesh); c.mesh.geometry.dispose(); this.count -= c.n; c.mesh = null; c.state = 0; }
      else if (c.state === 0 && d < RADIUS && !far) want.push([d, c]);
    }
    want.sort((a, b) => a[0] - b[0]);
    for (const [, c] of want) { if (this.loading >= 2) break; this.loadChunk(c); }
  }

  async loadChunk(c) {
    c.state = 1; this.loading++;
    const parts = [];
    let i = 0;
    const worker = async () => { while (i < c.urls.length) { const u = c.urls[i++]; try { parts.push(...await this.loadTile(u, c)); } catch (e) { /* missing tile */ } } };
    await Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]);
    this.loading--;
    if (!parts.length) { c.state = 3; return; }
    let nv = 0, ni = 0; for (const p of parts) { nv += p.pos.length / 3; ni += p.idx.length; }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), col = new Float32Array(nv * 3), idx = new Uint32Array(ni);
    let vo = 0, io = 0;
    for (const p of parts) {
      pos.set(p.pos, vo * 3); nor.set(p.nor, vo * 3); col.set(p.col, vo * 3);
      for (let k = 0; k < p.idx.length; k++) idx[io + k] = p.idx[k] + vo;
      vo += p.pos.length / 3; io += p.idx.length;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, this.mat);
    m.position.set(c.E - E0, 0, -(c.N - N0)); m.updateMatrix(); m.matrixAutoUpdate = false;
    c.mesh = m; c.n = parts.length; this.count += parts.length; c.state = 2; this.group.add(m);
  }

  async loadTile(url, c) {
    const r = await fetch(url); if (!r.ok) return [];
    const buf = await r.arrayBuffer(), dv = new DataView(buf);
    const ftj = dv.getUint32(12, true), ftb = dv.getUint32(16, true), btj = dv.getUint32(20, true), btb = dv.getUint32(24, true);
    const ft = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 28, ftj)));
    const rtc = ft.RTC_CENTER || [0, 0, 0];
    const glb = buf.slice(28 + ftj + ftb + btj + btb);
    const gltf = await this.loader.parseAsync(glb, '');
    gltf.scene.updateMatrixWorld(true);
    const out = [], g = {}, lv = {}, v = new THREE.Vector3(), nn = new THREE.Vector3();
    // ENU rotation at the tile (for normals)
    ecefToGeo(rtc[0], rtc[1], rtc[2], g);
    const la = g.lat * Math.PI / 180, lo = g.lon * Math.PI / 180, sla = Math.sin(la), cla = Math.cos(la), slo = Math.sin(lo), clo = Math.cos(lo);
    const cx = c.E - E0, cz = -(c.N - N0);
    let bi = 0;
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      const geo = o.geometry, P = geo.attributes.position, Nm = geo.attributes.normal, n = P.count;
      const h = (url.length * 31 + bi++ * 7919 + n) % 997;
      const roof = srgb(ROOFS[h % ROOFS.length]), wall = srgb(WALLS[(h >> 3) % WALLS.length]);
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
      const nmat = new THREE.Matrix3().getNormalMatrix(o.matrixWorld);
      for (let i = 0; i < n; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld);
        // glTF y-up -> 3D Tiles z-up, then RTC
        const X = v.x + rtc[0], Y = -v.z + rtc[1], Z = v.y + rtc[2];
        ecefToGeo(X, Y, Z, g); wgsToLV95(g.lon, g.lat, lv);
        pos[3 * i] = lv.E - E0 - cx; pos[3 * i + 1] = g.h + lv.dh; pos[3 * i + 2] = -(lv.N - N0) - cz;
        if (Nm) {
          nn.fromBufferAttribute(Nm, i).applyMatrix3(nmat);
          const ex = nn.x, ey = -nn.z, ez = nn.y;
          const e = -slo * ex + clo * ey, no = -sla * clo * ex - sla * slo * ey + cla * ez, up = cla * clo * ex + cla * slo * ey + sla * ez;
          nor[3 * i] = e; nor[3 * i + 1] = up; nor[3 * i + 2] = -no;
        } else nor[3 * i + 1] = 1;
        const c3 = nor[3 * i + 1] > 0.3 ? roof : wall;
        col[3 * i] = c3[0]; col[3 * i + 1] = c3[1]; col[3 * i + 2] = c3[2];
      }
      const idx = geo.index ? geo.index.array : Uint32Array.from({ length: n }, (_, k) => k);
      out.push({ pos, nor, col, idx });
      geo.dispose();
    });
    return out;
  }
}
