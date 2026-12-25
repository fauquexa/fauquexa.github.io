// swissBUILDINGS3D (3D Tiles b3dm, Draco) streamed by 1 km chunks around the camera, merged per chunk.
// Every building is styled by rules over its data (see RULES.md in the notes): footprint, height, eave line, roof pitch,
// neighbour density, the swisstopo object type, the SWISSIMAGE colour under its roof, and (optional) GWR attributes.
// Geometry tweaks: floors dropped, walls inset under the roof edge (eave overhang). Facades are procedural in the shader.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/GLTFLoader.js';
import { DRACOLoader } from './vendor/DRACOLoader.js';
import { wgsToLV95, ecefToGeo, E0, N0, localToLV95, lv95ToWgs, mercX, mercY } from './geo.js?v=c1226s';
import { HIDE } from './landmarks/index.js?v=c1226s';
import { U, CURV_VERT, ATMOS, SHADOW } from './shaders.js?v=c1226s';

const BASE = 'https://3d.geo.admin.ch/ch.swisstopo.swissbuildings3d.3d/v1/';
const WMTS = (z, x, y) => `https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/${z}/${x}/${y}.jpeg`;
const KEEP_N = 9000, KEEP_R = 6500;   // [load] built houses stay to 6.5 km while there are fewer than this many
const CHUNK = 1000, RADIUS = +(new URLSearchParams(location.search).get('bldr') || 2400), BLD_PAR = +(new URLSearchParams(location.search).get('bldpar') || ((navigator.hardwareConcurrency || 4) >= 12 ? 6 : 4));   // [load] chunks loading at once (3 built buildings before their terrain had refined: sunk walls, hitches)
// roof photo zoom by chunk distance: z19 0.2 m/px, z18 0.4, z17 0.8
const zoomFor = (d) => (d < 900 ? 19 : d < 2400 ? 18 : 17);

// style classes (shader reads cls = floor(code / 4))
export const CLS = { CHALET: 0, HOTEL: 1, TOWN: 2, BARN: 3, CHURCH: 4, INDUSTRIAL: 5 };
// eave overhang (m) per class, and storey height used for the classifier's storey count
const OVERHANG = [1.1, 0.8, 0.45, 0.8, 0.4, 0.25];

const VERT = /* glsl */`
${CURV_VERT}
attribute vec4 aB;     // ground y, eave height above ground (this wall), code = cls*4 + gable*2 + door, seed
attribute vec2 aU;     // distance along the wall from its start, wall length
varying vec3 vW, vN;
varying vec4 vB;
varying vec2 vU, vUv;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz; vN = normal; vB = aB; vU = aU; vUv = uv;
  gl_Position = projectionMatrix * eyeOf(curved(wp));
}`;

const FRAG = /* glsl */`
uniform vec3 uCamPos; uniform float uReflPass, uWaterLevel;
uniform sampler2D map;
varying vec3 vW, vN;
varying vec4 vB;
varying vec2 vU, vUv;
${ATMOS}
${SHADOW}
float hs(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
float hs2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 lin(vec3 c) { return c * c; }
// box-filtered coverage of [a, b] for a sample of half-width w
float box(float x, float a, float b, float w) { return clamp((min(x + w, b) - max(x - w, a)) / (2.0 * w), 0.0, 1.0); }

const vec3 PL_CHALET[3] = vec3[3](vec3(0.93, 0.92, 0.87), vec3(0.90, 0.87, 0.79), vec3(0.86, 0.85, 0.82));
const vec3 PL_HOTEL[4] = vec3[4](vec3(0.94, 0.90, 0.78), vec3(0.95, 0.94, 0.90), vec3(0.91, 0.85, 0.72), vec3(0.89, 0.87, 0.82));
const vec3 PL_TOWN[6] = vec3[6](vec3(0.93, 0.87, 0.68), vec3(0.91, 0.80, 0.72), vec3(0.84, 0.83, 0.79), vec3(0.95, 0.93, 0.88), vec3(0.88, 0.83, 0.71), vec3(0.86, 0.88, 0.84));
const vec3 SHUT[5] = vec3[5](vec3(0.62, 0.15, 0.11), vec3(0.20, 0.37, 0.22), vec3(0.36, 0.22, 0.12), vec3(0.78, 0.56, 0.18), vec3(0.42, 0.45, 0.43));

void main() {
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  float seed = vB.w, code = vB.z + 0.01;
  int cls = int(floor(code / 4.0));
  float gable = mod(floor(code / 2.0), 2.0), door = mod(floor(code), 2.0);
  float h = vW.y - vB.x;
  float dist = length(vW - uCamPos);
  float px = dist * 0.0011;                          // ~metres per pixel at 1080p, 50 deg fov
  float k = 1.0 - smoothstep(0.16, 0.5, px);         // facade detail weight: crossfades to average colours with distance
  vec3 alb; float ao = 1.0, glass = 0.0, roofPhoto = 0.0;

  if (n.y > 0.3) {
    // ---- roof: the SWISSIMAGE photo projected straight down onto the LOD2 roof faces ----
    vec3 img = texture2D(map, vUv).rgb;
    float lum = dot(img, vec3(0.299, 0.587, 0.114));
    alb = img * (0.92 + 0.9 * (0.04 / (lum + 0.04)));          // lift the photo's baked shadows a little
    roofPhoto = 1.0;
    float sl = sqrt(max(1.0 - n.y * n.y, 0.0));
    if (sl > 0.12) {                                           // faint tile courses, only very close
      vec2 d = n.xz / sl;
      float r = dot(vW.xz, d) / n.y / 0.36;
      float kk = 1.0 - smoothstep(0.06, 0.16, px);
      alb *= 1.0 - kk * 0.14 * smoothstep(0.6, 1.0, fract(r));
    }
  } else if (n.y < -0.3) {
    alb = lin(vec3(0.24, 0.17, 0.11));                         // roof underside (overhang soffit), dark wood
    ao = 0.55;
  } else {
    // ---- facade ----
    float u = vU.x, L = vU.y, eave = vB.y;
    float s1 = hs(seed * 3.1), s2 = hs(seed * 5.3), s3 = hs(seed * 7.7), s4 = hs(seed * 9.9);
    // per-class parameters
    float SH = 2.75, ww = 0.85, wh = 1.05, sp = 1.45, sill = 0.95, baseH = 1e4, shutP = 0.85;
    vec3 plaster = PL_CHALET[int(s1 * 2.99)];
    vec3 wood = mix(vec3(0.19, 0.12, 0.075), vec3(0.40, 0.26, 0.15), s2 * s2 * s2);
    bool pairs = false, balcG = false, balcL = false;
    if (cls == 0) { baseH = SH * (s3 < 0.45 ? 0.55 : s3 < 0.9 ? 1.0 : 2.0); if (s4 < 0.08) baseH = 1e4; pairs = true; balcG = true; balcL = s1 > 0.5; }
    else if (cls == 1) { SH = 3.0; ww = 1.05; wh = 1.45; sp = 2.6; sill = 0.85; plaster = PL_HOTEL[int(s1 * 3.99)]; shutP = 0.35;
                         if (s3 < 0.5) { baseH = SH; balcG = true; } balcL = true; }
    else if (cls == 2) { SH = 3.25; ww = 1.1; wh = 1.6; sp = 2.8; sill = 0.85; plaster = PL_TOWN[int(s1 * 5.99)]; shutP = 0.5; }
    else if (cls == 3) { baseH = 0.8; plaster = vec3(0.56, 0.54, 0.50); sp = 0.0; }
    else if (cls == 4) { SH = 9.0; ww = 1.3; wh = 4.0; sp = 4.5; sill = 2.4; plaster = vec3(0.95, 0.94, 0.91); shutP = 0.0; }
    else { SH = 9.0; ww = 2.6; wh = 1.0; sp = 3.0; sill = 3.0; plaster = mix(vec3(0.74, 0.74, 0.72), vec3(0.80, 0.76, 0.68), s1); shutP = 0.0; }
    bool isWood = h > baseH;
    vec3 wall = lin((isWood ? wood : plaster * 0.93));
    if (isWood) wall *= 1.0 - k * 0.16 * (1.0 - smoothstep(0.0, 0.2, fract(h / 0.2)));          // log courses
    else if (cls == 5) wall *= 1.0 - k * 0.08 * (1.0 - smoothstep(0.0, 0.25, fract(u / 0.6)));  // panel ribs
    vec3 col = wall;
    float row = floor(h / SH), fy = h - row * SH;
    // windows: centred columns on each wall, rows below the eave (gables: central ones only)
    if (sp > 0.0 && h > 0.0) {
      float nW = L > sp + 0.6 ? floor((L - 0.6) / sp) : (L > 1.8 ? 1.0 : 0.0);
      float off = (L - nW * sp) * 0.5, x = u - off, ci = floor(x / sp);
      float fx = x - (ci + 0.5) * sp;
      float colOK = step(0.0, ci) * step(ci, nW - 1.0);
      if (pairs && mod(ci, 3.0) == 2.0 && nW > 2.0) colOK = 0.0;                  // chalet windows in pairs
      float top = row * SH + sill + wh;
      float rowOK = gable > 0.5 ? step(top, eave + SH * 1.2) * step(abs(x - (ci + 0.5) * sp + off - L * 0.5) + (top > eave ? 0.0 : -1e3), L * 0.22 + 0.01)
                                : step(top, eave - 0.35);
      if (cls == 4 || cls == 5) rowOK *= step(row, 0.0);
      if (door > 0.5 && row == 0.0 && abs(u - L * 0.5) < 1.4) rowOK = 0.0;
      float on = colOK * rowOK;
      float w = px * 0.6 + 0.01;
      float area = (ww * wh) / (sp * SH);
      float cg = on * mix(area, box(fx, -ww * 0.5, ww * 0.5, w) * box(fy, sill, sill + wh, w), k);
      float cf = on * mix(area * 0.35, box(fx, -ww * 0.5 - 0.09, ww * 0.5 + 0.09, w) * box(fy, sill - 0.09, sill + wh + 0.09, w), k);
      float hasSh = step(s4, shutP) * (cls == 0 && !isWood ? 1.0 : 1.0);
      float cs = on * hasSh * mix(area * 0.9, box(abs(fx), ww * 0.5 + 0.1, ww * 0.5 + 0.1 + ww * 0.48, w) * box(fy, sill - 0.05, sill + wh + 0.05, w), k);
      vec3 shut = lin(SHUT[int(hs(seed * 13.1) * 4.99)]);
      vec3 frame = lin(isWood ? vec3(0.88, 0.86, 0.80) : vec3(0.93, 0.92, 0.88));
      col = mix(col, shut, cs);
      col = mix(col, frame, cf);
      glass = cg;
      col = mix(col, lin(vec3(0.10, 0.12, 0.14)), cg);
    }
    // door: one per building, centred on its main ground-touching wall
    if (door > 0.5 && cls != 5) {
      float w = px * 0.6 + 0.01;
      float cd = mix(1.9 / (SH * max(L, 1.0)), box(u - L * 0.5, -0.55, 0.55, w) * box(h, -1.0, 2.1, w), k) * step(h, 2.3);
      col = mix(col, lin(cls == 2 ? vec3(0.22, 0.20, 0.18) : vec3(0.30, 0.18, 0.10)), cd);
    }
    // balconies: chalet gable fronts on every timber storey, hotel long sides
    bool balc = (balcG && gable > 0.5) || (balcL && gable < 0.5 && L > 9.0);
    if (balc && row >= 1.0 && row * SH + 1.0 < eave + (gable > 0.5 ? SH : 0.0)) {
      float w = px * 0.6 + 0.01;
      float m = gable > 0.5 ? L * 0.06 : 0.4;
      float inU = box(u, m, L - m, w);
      float cr = inU * mix(1.05 / SH, box(fy, 0.0, 1.05, w), k);
      vec3 rail = lin(cls == 1 && s2 > 0.6 ? vec3(0.90, 0.89, 0.86) : wood * 1.25 + 0.03);
      rail *= 1.0 - k * 0.18 * step(0.75, fract(u / 0.16));                           // balusters
      col = mix(col * (1.0 - 0.45 * k * box(fy, SH - 0.45, SH, w) * inU), rail, cr);   // shadow under the balcony above
      float flowers = step(0.3, s3 + s1 * 0.4) * (cls == 1 ? 0.6 : 1.0);
      float fl = hs2(floor(vec2(u / 0.22, row * 7.0 + floor(fy / 0.12))));
      vec3 bloom = lin(mix(vec3(0.80, 0.10, 0.12), vec3(0.88, 0.32, 0.55), step(0.6, fl)));
      bloom = mix(bloom, lin(vec3(0.22, 0.38, 0.15)), step(0.82, fl));
      float cfl = flowers * inU * mix(0.2 / SH, box(fy, 0.92, 1.25, w) * step(0.12, fl), k);
      col = mix(col, bloom, cfl);
    }
    // eave shadow under the overhang, and contact darkening at the base
    if (gable < 0.5) col *= 1.0 - 0.5 * smoothstep(eave - 1.1, eave - 0.1, h);
    ao = mix(0.5, 1.0, smoothstep(0.0, 1.6, h));
    alb = col * (0.94 + 0.12 * hs(seed * 17.3));
  }
  // ---- light ----
  float sh = terrainShadow(vW, vec3(0.0, 1.0, 0.0));
  float ndl = max(dot(n, uSunDir), 0.0);
  // the photo already carries the roof's light and shade, so our sun only shades it partly
  ndl = mix(ndl, 0.5 * max(uSunDir.y, 0.0) + 0.25, roofPhoto * 0.45);
  vec3 col = alb * (uSunCol * ndl * sh * (0.6 + 0.4 * ao) + uAmbient * (0.65 + 0.35 * n.y) * ao);
  if (glass > 0.0) {
    vec3 V = normalize(uCamPos - vW);
    float fr = 0.06 + 0.5 * pow(1.0 - max(dot(V, n), 0.0), 4.0);
    col += glass * fr * skyColor(reflect(-V, n)) * 0.5;
  }
  col = aerial(col, vW, uCamPos);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;


export class Buildings {
  constructor(scene, renderer) {
    this.group = new THREE.Group(); scene.add(this.group);
    this.chunks = new Map(); this.loading = 0; this.count = 0; this.frame = 0;
    this.stats = { cls: [0, 0, 0, 0, 0, 0], img: 0, outward: 0, planes: 0 };
    const draco = new DRACOLoader(); draco.setDecoderPath(new URL('./vendor/draco/', import.meta.url).href); draco.setWorkerLimit(3);
    this.loader = new GLTFLoader(); this.loader.setDRACOLoader(draco);
    // every building tile of Switzerland (442 000) as one bit per tile; the chunks are made around the camera only
    this.ready = fetch(new URL('./data/bldg_ch.bin', import.meta.url)).then((r) => { if (!r.ok) throw new Error('index ' + r.status); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); }).then((b) => {
      const n = new DataView(b).getUint32(0, true); this.sets = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))).map((s) => ({ ...s, bits: new Uint8Array(b, 4 + n + s.o, s.n) })); this.made = new Set(); this.indexed = true;
    });
  }

  /** the 1 km chunks within r of a place (LV95); chunks without buildings are remembered as empty */
  chunksAround(E, N, r) {
    const o = {}, k0 = Math.floor((E - r) / CHUNK), k1 = Math.floor((E + r) / CHUNK), l0 = Math.floor((N - r) / CHUNK), l1 = Math.floor((N + r) / CHUNK);
    for (let k = k0; k <= k1; k++) for (let l = l0; l <= l1; l++) {
      const key = `${k}_${l}`; if (this.made.has(key)) continue; this.made.add(key); const urls = [];
      const q = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([a, b]) => lv95ToWgs((k + a) * CHUNK, (l + b) * CHUNK)), lo = q.map((p) => p.lon), la = q.map((p) => p.lat), lo0 = Math.min(...lo), lo1 = Math.max(...lo), la0 = Math.min(...la), la1 = Math.max(...la);
      for (const s of this.sets) {
        const x0 = Math.max(s.x0, Math.floor((lo0 - s.lon0) / s.dlon) - 1), x1 = Math.min(s.x0 + s.w - 1, Math.floor((lo1 - s.lon0) / s.dlon) + 1), y0 = Math.max(s.y0, Math.floor((la0 - s.lat0) / s.dlat) - 1), y1 = Math.min(s.y0 + s.h - 1, Math.floor((la1 - s.lat0) / s.dlat) + 1);
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          const b = (y - s.y0) * s.w + x - s.x0; if (!(s.bits[b >> 3] & (1 << (b & 7)))) continue;
          wgsToLV95(s.lon0 + (x + 0.5) * s.dlon, s.lat0 + (y + 0.5) * s.dlat, o); if (Math.floor(o.E / CHUNK) === k && Math.floor(o.N / CHUNK) === l) urls.push(`${BASE}${s.path}${x}/${y}.b3dm`);
        }
      }
      if (urls.length) this.chunks.set(key, { key, E: (k + 0.5) * CHUNK, N: (l + 0.5) * CHUNK, urls, state: 0, mesh: null });
    }
  }

  update(camera, agl) {
    if (!this.indexed) return;
    // [load] the chunk scan ran once per 20 frames with 2 loads in flight: chunks finish in ~0.1 s but a new pair only
    // started every ~0.35-0.7 s (41 chunks of the preview took ~14 s). While chunks are waiting and a slot is free, scan
    // every 3 frames; otherwise every 20 as before.
    ++this.frame;
    const lv = localToLV95(camera.position.x, camera.position.z);
    this.camLV = lv;   // [load] every frame (Buildings2 sorts a chunk's buildings by it while generating)
    // [load] a finished chunk sets kick: the next one starts at once (the 20-frame scan left a free slot idle ~0.3 s)
    if (this.frame % 20 && !(this.kick && this.loading < BLD_PAR)) return;
    this.kick = false;
    { const m = this._mk; if (!m || Math.hypot(m.E - lv.E, m.N - lv.N) > 700) { this._mk = { E: lv.E, N: lv.N }; this.chunksAround(lv.E, lv.N, RADIUS + 2300); for (const [k, c] of this.chunks) if (c.state === 0 && Math.hypot(c.E - lv.E, c.N - lv.N) > 12000) { this.chunks.delete(k); this.made.delete(k); } } }
    // [load] where the camera will be in ~2 s (fast flight: the chunks ahead before the ones it is leaving)
    const tn = performance.now(), pv = this._pv;
    let ahead = lv;
    if (pv && tn - pv.t > 50) {
      const k = Math.min(6000 / (tn - pv.t), 120);   // [load] 6 s: a jet covers the whole radius in 9 s
      let dE = (lv.E - pv.E) * k, dN = (lv.N - pv.N) * k; const l = Math.hypot(dE, dN); if (l > 2200) { dE *= 2200 / l; dN *= 2200 / l; }
      ahead = { E: lv.E + dE, N: lv.N + dN };
    }
    const eye = window.terrain?.eyeMiss > 0 ? null : this.eye;   /* its ground first: without it the houses would be built twice */ if (eye) { if (!eye.done) { eye.done = 1; this.chunksAround(eye.E, eye.N, 1200); } }   // cinema mode: the next place
    if (!pv || tn - pv.t > 250) this._pv = { E: lv.E, N: lv.N, t: tn };
    const far = agl > 9000;
    let near = 0; const want = [];   // [load] circling over a place must not throw its houses away and fetch them again: KEEP_R
    for (const c of this.chunks.values()) {
      const d = Math.hypot(c.E - lv.E, c.N - lv.N), da = Math.min(d, Math.hypot(c.E - ahead.E, c.N - ahead.N), eye ? Math.hypot(c.E - eye.E, c.N - eye.N) + 1100 : 1e9);
      if (c.state === 1 && c.job && (da > RADIUS * 1.5 || far)) this.giveUp(c);   /* [memory] still being built and already left behind */
      else if (c.state === 2 && (da > (this.count < KEEP_N ? KEEP_R : RADIUS * 1.5) || far)) { c.job?.drop(); this.group.remove(c.mesh); c.mesh.geometry.dispose(); c.mesh.material.dispose(); c.tex?.dispose(); c.tex = null; this.count -= c.n; c.mesh = null; c.state = 0; }
      else if (c.state === 0 && da < RADIUS && !far) { want.push([Math.min(d, Math.hypot(c.E - ahead.E, c.N - ahead.N) + 150, eye ? Math.hypot(c.E - eye.E, c.N - eye.N) + 1100 : 1e9), c]); if (d < 1100) near++; }
    }
    this.near = near; this.pending = want.length;   // for window.settled(): houses in range that are not loaded yet
    want.sort((a, b) => a[0] - b[0]);
    let started = 0;
    // [load] after a jump the ground first (at most 3 s): houses built without it were all built a second time
    if (!this._lastC || Math.hypot(lv.E - this._lastC.E, lv.N - this._lastC.N) > 1500) this._jump = tn; this._lastC = { E: lv.E, N: lv.N };
    if (tn - (this._jump ?? -1e9) < 3000 && (window.terrain?.nearPending > 0 || tn - this._jump < 250)) { this.wantN = want.length; return; }
    for (const [, c] of want) { if (this.loading >= BLD_PAR) break; this.loadChunk(c); started++; }
    this.wantN = want.length - started;
    // sharper roof photos for chunks the camera has come close to
    if (!want.length && !this.upgrading) {
      let best = null, bd = 1e9;
      for (const c of this.chunks.values()) {
        if (c.state !== 2 || !c.atlas) continue;
        const d = Math.hypot(c.E - lv.E, c.N - lv.N);
        if (zoomFor(d) > c.atlas.Zwant && d < bd) { bd = d; best = c; }
      }
      if (best) {
        this.upgrading = true;
        const c = best, g = c.mesh.geometry;
        this.roofAtlas(g.attributes.position.array, g.attributes.normal.array, c.ranges, c, zoomFor(bd)).then((r) => {
          if (c.mesh && c.mesh.geometry === g) {
            g.attributes.uv.array.set(r.uv); g.attributes.uv.needsUpdate = true;
            c.tex?.dispose(); c.tex = r.tex; c.mesh.material.uniforms.map.value = r.tex;
          } else r.tex.dispose();
        }).catch((e) => console.warn('roof atlas', e)).finally(() => { this.upgrading = false; });
      }
    }
  }

  giveUp(c) { c.job.drop(); this.dropPartials?.(c); if (c.mesh) { this.group.remove(c.mesh); c.mesh.geometry.dispose(); c.mesh.material.dispose(); this.count -= c.n; c.mesh = null; } c.state = 0; }
  async loadChunk(c) {
    c.state = 1; this.loading++;
    const blds = [];
    let i = 0;
    const worker = async () => { while (i < c.urls.length) { const u = c.urls[i++]; try { blds.push(...await this.loadTile(u, c)); } catch (e) { /* missing tile */ } } };
    await Promise.all([worker(), worker(), worker(), worker(), worker(), worker()]);
    if (!blds.length) { this.loading--; c.state = 3; return; }
    try { await this.style(blds, c); } catch (e) { console.warn('bldg style', e); }
    let nv = 0; for (const b of blds) nv += b.pos.length / 3;
    c.ranges = [];
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), ab = new Float32Array(nv * 4), au = new Float32Array(nv * 2);
    let vo = 0;
    c.list = [];
    for (const b of blds) {
      const n = b.pos.length / 3;
      pos.set(b.pos, vo * 3); nor.set(b.nor, vo * 3); ab.set(b.ab, vo * 4); au.set(b.au, vo * 2);
      c.ranges.push(vo, n);
      c.list.push({ cls: b.cls, x: b.cx + c.E - E0, z: b.cz - (c.N - N0), y: b.minY, H: b.height, A: b.area, n60: b.n60, obj: b.obj });
      vo += n;
    }
    const d = this.camLV ? Math.hypot(c.E - this.camLV.E, c.N - this.camLV.N) : 3000;
    try { const r = await this.roofAtlas(pos, nor, c.ranges, c, zoomFor(d)); c.tex = r.tex; uv.set(r.uv); } catch (e) { console.warn('roof atlas', e); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('aB', new THREE.BufferAttribute(ab, 4)); g.setAttribute('aU', new THREE.BufferAttribute(au, 2));
    g.computeBoundingSphere();
    const mat = new THREE.ShaderMaterial({ uniforms: { ...U, map: { value: c.tex } }, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide });
    const m = new THREE.Mesh(g, mat);
    m.position.set(c.E - E0, 0, -(c.N - N0)); m.updateMatrix(); m.matrixAutoUpdate = false;
    c.mesh = m; c.n = blds.length; this.count += blds.length; c.state = 2; this.group.add(m);
    this.loading--;
  }

  // one b3dm tile -> buildings: { pos (non-indexed, chunk-local), tn (face normals), attrs }
  async loadTile(url, c) {
    const r = await fetch(url); if (!r.ok) return [];
    const buf = await r.arrayBuffer(), dv = new DataView(buf);
    const ftj = dv.getUint32(12, true), ftb = dv.getUint32(16, true), btj = dv.getUint32(20, true), btb = dv.getUint32(24, true);
    const ft = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 28, ftj)));
    let bt = {};
    try { if (btj) bt = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 28 + ftj + ftb, btj))); } catch (e) { /* no batch table */ }
    const rtc = ft.RTC_CENTER || [0, 0, 0];
    const glb = buf.slice(28 + ftj + ftb + btj + btb);
    const gltf = await this.loader.parseAsync(glb, '');
    gltf.scene.updateMatrixWorld(true);
    const g = {}, lv = {}, v = new THREE.Vector3(), nn = new THREE.Vector3();
    ecefToGeo(rtc[0], rtc[1], rtc[2], g);
    const la = g.lat * Math.PI / 180, lo = g.lon * Math.PI / 180, sla = Math.sin(la), cla = Math.cos(la), slo = Math.sin(lo), clo = Math.cos(lo);
    const cx = c.E - E0, cz = -(c.N - N0);
    const byBatch = new Map();
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return;
      const geo = o.geometry, P = geo.attributes.position, Nm = geo.attributes.normal, B = geo.attributes._batchid, n = P.count;
      const nmat = new THREE.Matrix3().getNormalMatrix(o.matrixWorld);
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld);
        const X = v.x + rtc[0], Y = -v.z + rtc[1], Z = v.y + rtc[2];
        ecefToGeo(X, Y, Z, g); wgsToLV95(g.lon, g.lat, lv);
        pos[3 * i] = lv.E - E0 - cx; pos[3 * i + 1] = g.h; pos[3 * i + 2] = -(lv.N - N0) - cz;
        if (Nm) {
          nn.fromBufferAttribute(Nm, i).applyMatrix3(nmat);
          const ex = nn.x, ey = -nn.z, ez = nn.y;
          nor[3 * i] = -slo * ex + clo * ey; nor[3 * i + 1] = cla * clo * ex + cla * slo * ey + sla * ez; nor[3 * i + 2] = -(-sla * clo * ex - sla * slo * ey + cla * ez);
        }
      }
      const idx = geo.index ? geo.index.array : null, nt = (idx ? idx.length : n) / 3;
      for (let t = 0; t < nt; t++) {
        const a = idx ? idx[3 * t] : 3 * t, b = idx ? idx[3 * t + 1] : 3 * t + 1, d = idx ? idx[3 * t + 2] : 3 * t + 2;
        const bid = B ? Math.round(B.getX(a)) : 0;
        let rec = byBatch.get(bid);
        if (!rec) { rec = { p: [], tn: [], bid }; byBatch.set(bid, rec); }
        // face normal from the triangle, oriented like the stored vertex normals
        const ax = pos[3 * a], ay = pos[3 * a + 1], az = pos[3 * a + 2];
        const ux = pos[3 * b] - ax, uy = pos[3 * b + 1] - ay, uz = pos[3 * b + 2] - az, wx = pos[3 * d] - ax, wy = pos[3 * d + 1] - ay, wz = pos[3 * d + 2] - az;
        let fx = uy * wz - uz * wy, fy = uz * wx - ux * wz, fz = ux * wy - uy * wx;
        const fl = Math.hypot(fx, fy, fz); if (fl < 1e-6) continue;
        fx /= fl; fy /= fl; fz /= fl;
        if (Nm) { const sx = nor[3 * a] + nor[3 * b] + nor[3 * d], sy = nor[3 * a + 1] + nor[3 * b + 1] + nor[3 * d + 1], sz = nor[3 * a + 2] + nor[3 * b + 2] + nor[3 * d + 2]; if (fx * sx + fy * sy + fz * sz < 0) { fx = -fx; fy = -fy; fz = -fz; } }
        for (const q of [a, b, d]) rec.p.push(pos[3 * q], pos[3 * q + 1], pos[3 * q + 2]);
        rec.tn.push(fx, fy, fz);
      }
      geo.dispose();
    });
    const col = (k, i) => (bt[k] && bt[k][i] != null ? bt[k][i] : null);
    const out = [];
    for (const rec of byBatch.values()) {
      const i = rec.bid; if (HIDE.size && HIDE.has(url.slice(BASE.length) + '|' + i)) continue;   // a landmark stands here
      out.push({ pos: Float32Array.from(rec.p), tn: Float32Array.from(rec.tn), obj: col('OBJEKTART', i) || '', egid: col('EGID', i), gh: +col('GESAMTHOEHE', i) || 0, url, bid: i });
    }
    return out;
  }

  // ---------- rules ----------
  async style(blds, c) {
    // pass 1: basic measures
    for (const b of blds) measure(b);
    // neighbour density (within 60 m) from a 30 m grid
    const grid = new Map(), G = 30;
    for (const b of blds) { const k = `${Math.floor(b.cx / G)}_${Math.floor(b.cz / G)}`; (grid.get(k) || grid.set(k, []).get(k)).push(b); }
    for (const b of blds) {
      let n = 0, area = 0; const gx = Math.floor(b.cx / G), gz = Math.floor(b.cz / G);
      for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (const o of grid.get(`${gx + i}_${gz + j}`) || []) {
        if (o !== b && Math.hypot(o.cx - b.cx, o.cz - b.cz) < 60) { n++; area += o.area; }
      }
      b.n60 = n; b.nArea = n ? area / n : 0;
    }
    for (const b of blds) {
      b.seed = hash01(b.egid || (b.cx * 7.13 + b.cz * 3.71));
      b.cls = classify(b);
      this.stats.cls[b.cls]++;
      inset(b, Math.min(OVERHANG[b.cls], 0.1 * Math.sqrt(b.area)), this.stats);
      emit(b);
    }
  }

  // Roof atlas: for every building, the SWISSIMAGE pixels over its roof bounding box (WMTS zoom Z, 0.2/0.4/0.8 m per px),
  // packed into one texture per chunk. Roof vertices get the atlas uv of the photo pixel straight above them.
  async roofAtlas(P, N, ranges, c, Zwant) {
    let Z = Zwant, rects, W;
    const px = new Float32Array(P.length / 3 * 2), uv = new Float32Array(P.length / 3 * 2);
    for (; Z >= 16; Z--) {
      const s = 2 ** Z * 256;
      rects = [];
      for (let bi = 0; bi < ranges.length; bi += 2) {
        const v0 = ranges[bi], v1 = v0 + ranges[bi + 1];
        let x0 = 1e18, y0 = 1e18, x1 = -1e18, y1 = -1e18, any = false;
        for (let v = v0; v < v1; v++) {
          if (N[3 * v + 1] <= 0.3) continue;
          const w = lv95ToWgs(P[3 * v] + c.E, c.N - P[3 * v + 2]);
          const X = mercX(w.lon) * s, Y = mercY(w.lat) * s;
          px[2 * v] = X; px[2 * v + 1] = Y; any = true;
          x0 = Math.min(x0, X); y0 = Math.min(y0, Y); x1 = Math.max(x1, X); y1 = Math.max(y1, Y);
        }
        if (any) rects.push({ v0, v1, sx: Math.floor(x0) - 2, sy: Math.floor(y0) - 2, w: Math.ceil(x1) - Math.floor(x0) + 4, h: Math.ceil(y1) - Math.floor(y0) + 4 });
      }
      rects.sort((p, q) => q.h - p.h);
      let area = 0; for (const r of rects) area += r.w * r.h;
      for (W = 256; W < 2048 && W * W < area * 1.25; W *= 2);
      // shelf packing
      let x = 0, y = 0, sh = 0, fit = true;
      for (const r of rects) {
        if (r.w > W) { fit = false; break; }
        if (x + r.w > W) { x = 0; y += sh; sh = 0; }
        r.dx = x; r.dy = y; x += r.w; sh = Math.max(sh, r.h);
      }
      if (y + sh <= W && fit) break;
    }
    const cv = document.createElement('canvas'); cv.width = W; cv.height = W;
    const g = cv.getContext('2d'); g.fillStyle = '#4a4440'; g.fillRect(0, 0, W, W);
    // fetch every WMTS tile touched by a roof rectangle
    const tiles = new Map();
    for (const r of rects) for (let tx = Math.floor(r.sx / 256); tx <= Math.floor((r.sx + r.w - 1) / 256); tx++) for (let ty = Math.floor(r.sy / 256); ty <= Math.floor((r.sy + r.h - 1) / 256); ty++) tiles.set(`${tx}/${ty}`, null);
    const keys = [...tiles.keys()];
    let i = 0;
    const worker = async () => {
      while (i < keys.length) {
        const k = keys[i++], [tx, ty] = k.split('/');
        try { const r = await fetch(WMTS(Z, tx, ty)); if (r.ok) { tiles.set(k, await createImageBitmap(await r.blob())); this.stats.img++; } } catch (e) { /* no imagery */ }
      }
    };
    await Promise.all([worker(), worker(), worker(), worker(), worker(), worker(), worker(), worker()]);
    for (const r of rects) {
      for (let tx = Math.floor(r.sx / 256); tx <= Math.floor((r.sx + r.w - 1) / 256); tx++) for (let ty = Math.floor(r.sy / 256); ty <= Math.floor((r.sy + r.h - 1) / 256); ty++) {
        const bm = tiles.get(`${tx}/${ty}`); if (!bm) continue;
        const ax = Math.max(r.sx, tx * 256), ay = Math.max(r.sy, ty * 256), bx = Math.min(r.sx + r.w, tx * 256 + 256), by = Math.min(r.sy + r.h, ty * 256 + 256);
        if (bx <= ax || by <= ay) continue;
        g.drawImage(bm, ax - tx * 256, ay - ty * 256, bx - ax, by - ay, r.dx + ax - r.sx, r.dy + ay - r.sy, bx - ax, by - ay);
      }
      for (let v = r.v0; v < r.v1; v++) {
        if (N[3 * v + 1] <= 0.3) continue;
        uv[2 * v] = (r.dx + px[2 * v] - r.sx) / W; uv[2 * v + 1] = (r.dy + px[2 * v + 1] - r.sy) / W;
      }
    }
    for (const bm of tiles.values()) bm?.close();
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false; tex.anisotropy = 4;
    tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
    c.atlas = { Z, Zwant, W, tiles: keys.length };
    return { tex, uv };
  }

  // test hook: the building of a class nearest to LV95 (E, N)
  pick(cls, E, N, minA = 0, maxA = 1e9, minN = 0) {
    let best = null, bd = 1e9;
    const x = E - E0, z = -(N - N0);
    for (const c of this.chunks.values()) for (const b of c.list || []) {
      if ((cls >= 0 && b.cls !== cls) || b.A < minA || b.A > maxA || b.n60 < minN) continue;
      const d = Math.hypot(b.x - x, b.z - z); if (d < bd) { bd = d; best = b; }
    }
    return best && { E: best.x + E0, N: N0 - best.z, y: best.y, H: best.H, A: Math.round(best.A), cls: best.cls, n60: best.n60, obj: best.obj, d: Math.round(bd) };
  }
}

export function hash01(x) { const s = Math.sin(x * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); }

// footprint area (roof projected), centroid, ground/ridge, wall planes, eave line
export function measure(b) {
  const P = b.pos, T = b.tn, nt = T.length / 3;
  let minY = 1e9, maxY = -1e9, area = 0, cx = 0, cz = 0, flatA = 0;
  for (let i = 1; i < P.length; i += 3) { minY = Math.min(minY, P[i]); maxY = Math.max(maxY, P[i]); }
  // drop floor triangles
  const keep = [];
  for (let t = 0; t < nt; t++) {
    const a = 9 * t, ny = T[3 * t + 1];
    if (ny < -0.9 && Math.max(P[a + 1], P[a + 4], P[a + 7]) < minY + 0.6) continue;
    keep.push(t);
    if (ny > 0.3) {
      const ar = Math.abs((P[a + 3] - P[a]) * (P[a + 8] - P[a + 2]) - (P[a + 6] - P[a]) * (P[a + 5] - P[a + 2])) / 2;
      area += ar; cx += ar * (P[a] + P[a + 3] + P[a + 6]) / 3; cz += ar * (P[a + 2] + P[a + 5] + P[a + 8]) / 3;
      if (ny > 0.97) flatA += ar;
    }
  }
  if (keep.length !== nt) {
    const p2 = new Float32Array(keep.length * 9), t2 = new Float32Array(keep.length * 3);
    keep.forEach((t, j) => { p2.set(P.subarray(9 * t, 9 * t + 9), 9 * j); t2.set(T.subarray(3 * t, 3 * t + 3), 3 * j); });
    b.pos = p2; b.tn = t2;
  }
  if (area > 0) { cx /= area; cz /= area; }
  else { for (let i = 0; i < b.pos.length; i += 3) { cx += b.pos[i]; cz += b.pos[i + 2]; } cx /= b.pos.length / 3; cz /= b.pos.length / 3; area = 20; }
  Object.assign(b, { minY, maxY, area, cx, cz, flat: flatA / Math.max(area, 1), height: maxY - minY });
  planes(b);
  let eave = 0;
  for (const pl of b.planes) if (pl.L > 3) eave = Math.max(eave, pl.cornerTop - minY);
  b.eaveH = eave || b.height;
}

// group wall triangles into planes; per plane: tangent, extent along it, top at its corners (= eave), gable flag
function planes(b) {
  const P = b.pos, T = b.tn, nt = T.length / 3, map = new Map();
  b.tplane = new Int32Array(nt).fill(-1);
  b.planes = [];
  for (let t = 0; t < nt; t++) {
    const ny = T[3 * t + 1]; if (Math.abs(ny) > 0.3) continue;
    const nx = T[3 * t], nz = T[3 * t + 2], l = Math.hypot(nx, nz) || 1;
    const ang = Math.round(Math.atan2(nz, nx) * 180 / Math.PI / 2), dd = Math.round((P[9 * t] * nx + P[9 * t + 2] * nz) / l / 0.3);
    const key = `${ang}_${dd}`;
    let id = map.get(key);
    if (id === undefined) { id = b.planes.length; map.set(key, id); b.planes.push({ nx: nx / l, nz: nz / l, tris: [] }); }
    b.planes[id].tris.push(t); b.tplane[t] = id;
  }
  for (const pl of b.planes) planeExtent(b, pl);
}
export function planeExtent(b, pl) {
  const P = b.pos, tx = -pl.nz, tz = pl.nx;
  let u0 = 1e9, u1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const t of pl.tris) for (let k = 0; k < 3; k++) {
    const a = 9 * t + 3 * k, u = P[a] * tx + P[a + 2] * tz;
    u0 = Math.min(u0, u); u1 = Math.max(u1, u); y0 = Math.min(y0, P[a + 1]); y1 = Math.max(y1, P[a + 1]);
  }
  let ct = -1e9;
  for (const t of pl.tris) for (let k = 0; k < 3; k++) {
    const a = 9 * t + 3 * k, u = P[a] * tx + P[a + 2] * tz;
    if (u - u0 < 0.35 || u1 - u < 0.35) ct = Math.max(ct, P[a + 1]);
  }
  Object.assign(pl, { u0, L: u1 - u0, y0, y1, cornerTop: ct, gable: y1 - ct > 1.0 });
}

// classification rules (inputs: object type, footprint, eave/ridge heights, pitch, density, altitude, optional GWR)
export function classify(b) {
  const o = b.obj, A = b.area, E = b.eaveH, H = b.height, s = b.seed;
  const g = b.gwr;                                         // optional { gklas, gastw, gbauj } from the federal register
  if (g && g.gklas) {
    const k = g.gklas;
    if (k === 1272) return CLS.CHURCH;
    if (k === 1211 || k === 1212) return A > 250 || E > 9 ? CLS.HOTEL : CLS.CHALET;
    if (k === 1271) return CLS.BARN;
    if (k === 1251 || k === 1252) return CLS.INDUSTRIAL;
  }
  if (/Sakral|Kirch|Kapelle/i.test(o)) return CLS.CHURCH;
  if (/Offenes|Flugdach/i.test(o)) return CLS.BARN;
  if (/Lagertank|Silo|Kuehlturm|Treibhaus/i.test(o)) return CLS.INDUSTRIAL;
  if (H > 20 && A < 110) return CLS.CHURCH;                                 // slender tower
  if ((A > 900 || (b.flat > 0.7 && A > 500)) && E < 12) return CLS.INDUSTRIAL;
  const alpine = b.minY > 900;                                              // above ~900 m even big houses are chalet-built
  const urban = !alpine && b.n60 >= 12 && b.nArea > 160;                    // dense, large-footprint lowland fabric = town
  if (A < 45) return CLS.BARN;                                              // sheds, garages, huts
  if (!urban && A < 170 && b.n60 <= 3 && E < 7) return s < 0.7 ? CLS.BARN : CLS.CHALET;   // isolated small = hay barn
  if (E > 12.5 || (A > 600 && E > 8) || (!alpine && (E > 11 || A > 380))) return urban ? CLS.TOWN : CLS.HOTEL;
  if (urban && A > 130) return CLS.TOWN;
  return CLS.CHALET;
}

// eave overhang: move ground-standing walls inward under the roof edge, then lift their tops onto the roof surface
function inset(b, d, stats) {
  if (d < 0.1 || b.flat > 0.7 || !b.planes.length) return;
  const P = b.pos, T = b.tn, nt = T.length / 3;
  const roofs = []; for (let t = 0; t < nt; t++) if (T[3 * t + 1] > 0.3) roofs.push(t);
  if (!roofs.length) return;
  const roofAt = (x, z) => {
    let best = -Infinity;
    for (const t of roofs) {
      const a = 9 * t, x0 = P[a], z0 = P[a + 2], x1 = P[a + 3], z1 = P[a + 5], x2 = P[a + 6], z2 = P[a + 8];
      const det = (z1 - z2) * (x0 - x2) + (x2 - x1) * (z0 - z2); if (Math.abs(det) < 1e-9) continue;
      const l0 = ((z1 - z2) * (x - x2) + (x2 - x1) * (z - z2)) / det, l1 = ((z2 - z0) * (x - x2) + (x0 - x2) * (z - z2)) / det, l2 = 1 - l0 - l1;
      const e = -0.03; if (l0 < e || l1 < e || l2 < e) continue;
      best = Math.max(best, l0 * P[a + 1] + l1 * P[a + 4] + l2 * P[a + 7]);
    }
    return best;
  };
  // outward orientation: majority vote of plane normals against the centroid
  let agree = 0;
  for (const pl of b.planes) {
    const t = pl.tris[0], a = 9 * t;
    if ((P[a] - b.cx) * pl.nx + (P[a + 2] - b.cz) * pl.nz > 0) agree++;
  }
  const flip = agree < b.planes.length / 2 ? -1 : 1;
  stats.planes += b.planes.length; stats.outward += flip > 0 ? b.planes.length : 0;
  // qualifying planes: reach the roof edge at the top and do not stand on a lower roof
  const ok = b.planes.map((pl) => {
    let onRoof = false;
    for (const t of pl.tris) for (let k = 0; k < 3; k++) {
      const a = 9 * t + 3 * k;
      if (P[a + 1] < pl.y0 + 0.05 && P[a + 1] > b.minY + 1.5 && Math.abs(roofAt(P[a], P[a + 2]) - P[a + 1]) < 0.4) onRoof = true;
    }
    return !onRoof;
  });
  // per welded corner (xz, 5 cm): inward normals of the planes meeting there -> mitred offset
  const key = (x, z) => `${Math.round(x * 20)}_${Math.round(z * 20)}`;
  const acc = new Map();
  b.planes.forEach((pl, id) => {
    if (!ok[id]) return;
    const mx = -pl.nx * flip, mz = -pl.nz * flip;
    for (const t of pl.tris) for (let k = 0; k < 3; k++) {
      const a = 9 * t + 3 * k, kk = key(P[a], P[a + 2]);
      let e = acc.get(kk); if (!e) { e = []; acc.set(kk, e); }
      if (!e.some((q) => q[2] === id)) e.push([mx, mz, id]);
    }
  });
  const off = new Map();
  for (const [kk, e] of acc) {
    let ox, oz;
    if (e.length === 1) { ox = e[0][0] * d; oz = e[0][1] * d; }
    else {
      // the two most different normals
      let i0 = 0, i1 = 1, best = 2;
      for (let i = 0; i < e.length; i++) for (let j = i + 1; j < e.length; j++) { const c = e[i][0] * e[j][0] + e[i][1] * e[j][1]; if (c < best) { best = c; i0 = i; i1 = j; } }
      const sx = e[i0][0] + e[i1][0], sz = e[i0][1] + e[i1][1], dp = sx * e[i0][0] + sz * e[i0][1];
      if (dp < 0.25) continue;
      ox = sx * d / dp; oz = sz * d / dp;
    }
    off.set(kk, [ox, oz]);
  }
  for (let t = 0; t < nt; t++) {
    const id = b.tplane[t]; if (id < 0 || !ok[id]) continue;
    for (let k = 0; k < 3; k++) {
      const a = 9 * t + 3 * k, o = off.get(key(P[a], P[a + 2])); if (!o) continue;
      const x = P[a], z = P[a + 2], y = P[a + 1];
      const top = y > b.minY + 0.5 && Math.abs(roofAt(x, z) - y) < 0.35;
      P[a] = x + o[0]; P[a + 2] = z + o[1];
      if (top) { const r = roofAt(P[a], P[a + 2]); if (r > -Infinity && r - y < 3) P[a + 1] = r; }
    }
  }
  for (const pl of b.planes) planeExtent(b, pl);
}

// per-vertex attributes: normals (flat), aB = (ground, eave of this wall, code, seed), aU = (u along wall, wall length)
function emit(b) {
  const P = b.pos, T = b.tn, nt = T.length / 3, nv = nt * 3;
  const nor = new Float32Array(nv * 3), ab = new Float32Array(nv * 4), au = new Float32Array(nv * 2);
  // door wall: the longest plane that reaches the ground
  let doorId = -1, bestL = 0;
  b.planes.forEach((pl, id) => { if (pl.y0 < b.minY + 1.0 && pl.L > bestL && pl.L > 2.5) { bestL = pl.L; doorId = id; } });
  for (let t = 0; t < nt; t++) {
    const id = b.tplane[t], pl = id >= 0 ? b.planes[id] : null;
    const code = b.cls * 4 + (pl && pl.gable ? 2 : 0) + (id === doorId && id >= 0 ? 1 : 0);
    const eave = pl ? (pl.gable ? pl.cornerTop : pl.y1) - b.minY : b.eaveH;
    for (let k = 0; k < 3; k++) {
      const v = 3 * t + k;
      nor[3 * v] = T[3 * t]; nor[3 * v + 1] = T[3 * t + 1]; nor[3 * v + 2] = T[3 * t + 2];
      ab[4 * v] = b.minY; ab[4 * v + 1] = eave; ab[4 * v + 2] = code; ab[4 * v + 3] = b.seed;
      if (pl) { au[2 * v] = P[3 * v] * -pl.nz + P[3 * v + 2] * pl.nx - pl.u0; au[2 * v + 1] = pl.L; }
    }
  }
  b.nor = nor; b.ab = ab; b.au = au;
  b.planes = null; b.tplane = null; b.tn = null;
}
