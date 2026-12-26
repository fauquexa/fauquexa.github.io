// Far houses: every building of the area as simple instanced bodies (box + flat / gable / hip roof, 14 triangles),
// baked by tools/farhouses.js into data/farhouses.bin (gzip). They stand wherever a 1 km chunk has no detailed houses yet,
// so towns read as towns out to ~16 km and nothing is empty while the detailed ones load. Colours follow the same rules.
import * as THREE from 'three';
import { E0, N0 } from './geo.js?v=c1227f';
import { MAP, coverReady, mapFetch } from './datahost.js?v=c1227f';
import { LANDMARKS } from './landmarks/index.js?v=c1227f';
import { U, CURV_VERT, ATMOS, SHADOW, RELIEF } from './shaders.js?v=c1227f';

const Q = new URLSearchParams(location.search), FAR = +(Q.get('fhd') || 16000);
const VERT = /* glsl */`
${CURV_VERT}
attribute vec4 aP, aS, aT, aR, aC;     // position + chunk | length, width, direction, eave | rise, form + inset, timber from, - | colours
uniform sampler2D uOn; uniform float uK, uBase, uOld; uniform vec2 uCell;
varying vec3 vW, vN, vA, vB2; varying vec2 vH; varying vec3 vF;
vec3 lin3(vec3 c) { return pow(c, vec3(2.2)); }
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  float ci = aP.w + uBase; if (texelFetch(uOn, ivec2(int(mod(ci, 64.0)), int(ci / 64.0)), 0).r < 0.5) return;
  vec2 c = aP.xy / 14.0 - 2300.0 + uCell; float y0 = aP.z / 12.0 - 500.0 + uOld * (49.872 - 1.2911e-5 * c.x + 2.2474e-5 * c.y);   // farhouses.bin was stored with the old height offset of geo.js (about -50 m), undone here; data/far has true heights
  vec2 q = aS.xy / 255.0; float hl = q.x * q.x * 80.0, hw = q.y * q.y * 80.0, d = distance(vec3(c.x, y0, c.y), uCamPos);
  if (d > ${FAR.toFixed(1)} || (hl + hw) * uK < 0.9 * d) return;                      // under about a pixel
  float e = aS.w / 255.0, r = aT.x / 255.0; e = e * e * 80.0; r = r * r * 40.0;
  float form = floor(aT.y / 64.0), ins = min((aT.y - form * 64.0) / 40.0, 0.3 * hw), th = aS.z * ${(Math.PI / 256).toFixed(8)};
  float f = position.z, lv = position.y; vec3 p, n; vec2 s = vec2(position.x, uv.x);     // s: -1 / +1 along and across
  if (f < 3.5) { p = vec3(s.x * (hl - ins), lv < 0.5 ? -4.0 : e + (form > 0.5 ? r * ins / hw : 0.0), s.y * (hw - ins)); n = f < 1.5 ? vec3(f < 0.5 ? 1.0 : -1.0, 0, 0) : vec3(0, 0, f < 2.5 ? 1.0 : -1.0); }
  else { float rl = form > 1.5 ? max(hl - hw, 0.0) : f > 5.5 ? hl - ins : hl;
    p = lv < 1.5 ? vec3(s.x * (form > 1.5 || f < 5.5 ? hl : hl - ins), e, s.y * hw) : vec3(s.x * rl, e + r, 0.0);
    n = f < 5.5 ? normalize(vec3(0.0, hw, (f < 4.5 ? 1.0 : -1.0) * r)) : form > 1.5 ? normalize(vec3((f < 6.5 ? 1.0 : -1.0) * r, hw, 0.0)) : vec3(f < 6.5 ? 1.0 : -1.0, 0, 0); }
  vF = f > 3.5 ? vec3(0.0) : vec3(f < 1.5 ? s.y * (hw - ins) : s.x * (hl - ins), f < 1.5 ? hw - ins : hl - ins, min(hl, hw) > 12.0 && e < 9.0 ? 0.0 : e);   // along the wall, half its length, eave (0: a hall)
  float cs = cos(th), sn = sin(th); p.y -= 0.1;
  vec4 wp = vec4(c.x + p.x * cs - p.z * sn, y0 + p.y, c.y + p.x * sn + p.z * cs, 1.0);
  vN = vec3(n.x * cs - n.z * sn, n.y, n.x * sn + n.z * cs); vW = wp.xyz; vH = vec2(p.y, aT.z * 0.25);
  if (n.y > 0.3) { vA = lin3(aR.rgb); vB2 = vA; }
  else { vA = lin3(vec3(aR.a, aC.xy)); float hi = floor(aC.z * 255.0 + 0.5), lo = floor(aC.w * 255.0 + 0.5); vB2 = lin3(vec3(floor(hi / 8.0) * 8.0, mod(hi, 8.0) * 32.0 + floor(lo / 32.0) * 4.0, mod(lo, 32.0) * 8.0) / 255.0); }
  gl_Position = projectionMatrix * eyeOf(curved(wp));
}`;
const FRAG = /* glsl */`
uniform vec3 uCamPos;
varying vec3 vW, vN, vA, vB2; varying vec2 vH; varying vec3 vF;
float bx(float x, float a, float b, float w) { return clamp((min(x + w, b) - max(x - w, a)) / (2.0 * w), 0.0, 1.0); }
${ATMOS}
${SHADOW}
${RELIEF}
void main() {
  vec3 n = normalize(vN), alb = vA; float ao = 1.0;
  if (n.y > 0.3) alb = mix(alb, vec3(dot(alb, vec3(0.2126, 0.7152, 0.0722))) * vec3(1.06, 0.98, 0.92), 0.35) * 0.8;      // same far toning as the detailed houses
  else {
    alb = mix(vA, vB2, step(vH.y, vH.x)); float lw = dot(alb, vec3(0.2126, 0.7152, 0.0722));
    alb = mix(alb, vec3(lw) * vec3(1.0, 0.97, 0.92), 0.25) * mix(1.0, 0.8, smoothstep(0.15, 0.45, lw)) * 0.86;           // windows, shutters: averaged
    float px = length(vW - uCamPos) * 0.0011;
    if (px < 1.8 && vF.y > 2.0 && vH.x < vF.z - 0.3 && vH.x > 0.3) {   // windows as an even grid while they are more than about a pixel, then their average
      float n = max(1.0, floor(vF.y / 1.5)), bw = 2.0 * vF.y / n, x = mod(vF.x + vF.y, bw), fl = max(1.0, floor(vF.z / 2.8)), sh = vF.z / fl, y = mod(vH.x, sh), w = px * 0.6 + 0.01;
      alb *= mix(1.16 * (1.0 - 0.72 * bx(x, bw * 0.5 - 0.6, bw * 0.5 + 0.6, w) * bx(y, 0.9, 2.2, w)), 1.0, smoothstep(0.9, 1.8, px)); }
    ao = mix(0.55, 1.0, smoothstep(0.0, 1.8, vH.x)) * 0.92;
  }
  float sh = 1.0;
  if (uLightRC.w > 0.5) sh = textureLod(uLightC, vec2((vW.x - uLightRC.x) / uLightRC.z + 0.5, 0.5 - (vW.z - uLightRC.y) / uLightRC.z), 0.0).r * cloudShade(vW);
  vec3 col = alb * reliefLight(n, sh, ao);
  if (n.y < 0.3) col += alb * vec3(0.05, 0.075, 0.03) * (1.0 - smoothstep(2.0, 12.0, vH.x)) * ao;
  gl_FragColor = vec4(aerial(col, vW, uCamPos), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const CELL = 4000, LOAD = FAR + 4000;
const unzip = (f) => mapFetch(new URL(f, import.meta.url).href).then((r) => { if (!r.ok) throw new Error(r.status + ' ' + f); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); });
const parse = (b) => { const n = new DataView(b).getUint32(0, true); return [JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), new Uint8Array(b, 4 + n)]; };
export class FarHouses {
  constructor(scene) {
    this.group = new THREE.Group(); this.group.name = 'farhouses'; scene.add(this.group); this.cells = []; this.keys = new Map(); this.drawn = 0; this.n = 0; this.base = 0;
    this.far = new Map(); this.inflight = 0; this.t = 0;      // the rest of the country: one file per 4 km cell, loaded on approach
    this.on = new THREE.DataTexture(new Uint8Array(64 * 1024).fill(255), 64, 1024, THREE.RedFormat); this.on.unpackAlignment = 1; this.on.needsUpdate = true;   // one entry per 1 km chunk
    const v = [], add = (f, ...q) => { for (const [s, t, l] of q) v.push([s, l, f, t]); }, quad = (f, a, b, c, d) => add(f, a, b, c, a, c, d);       // [along, across, level]
    quad(0, [1, 1, 0], [1, -1, 0], [1, -1, 1], [1, 1, 1]); quad(1, [-1, -1, 0], [-1, 1, 0], [-1, 1, 1], [-1, -1, 1]);
    quad(2, [-1, 1, 0], [1, 1, 0], [1, 1, 1], [-1, 1, 1]); quad(3, [1, -1, 0], [-1, -1, 0], [-1, -1, 1], [1, -1, 1]);
    quad(4, [-1, 1, 1], [1, 1, 1], [1, 0, 2], [-1, 0, 2]); quad(5, [1, -1, 1], [-1, -1, 1], [-1, 0, 2], [1, 0, 2]);
    add(6, [1, 1, 1], [1, -1, 1], [1, 0, 2]); add(7, [-1, -1, 1], [-1, 1, 1], [-1, 0, 2]);
    this.pos = new THREE.Float32BufferAttribute(v.flatMap((q) => q.slice(0, 3)), 3); this.uv = new THREE.Float32BufferAttribute(v.flatMap((q) => [q[3], 0]), 2); this.uK = { value: 800 };
    unzip('./data/farhouses.bin').then((b) => { const [h, D] = parse(b), base = this.chunkBase(h.chunks); for (const c of h.cells) this.addCell(c, D, h.n, base, 1); this.homeKeys = new Set(h.chunks); this.home = true; }).catch((e) => { console.warn('far houses', e); this.homeKeys = new Set(); this.home = true; });
    coverReady.then(() => mapFetch(MAP + 'far/index.json')).then((r) => (r.ok ? r.json() : [])).then((l) => { for (const k of l) { const [x, y] = k.split('_').map(Number); this.far.set(k, { k, x: (x + 0.5) * CELL - E0, z: -((y + 0.5) * CELL - N0), state: 0 }); } }).catch((e) => console.warn('far houses index', e));
  }
  // chunk keys -> entries of the on/off texture
  chunkBase(keys) { const b = this.base; this.base += keys.length; if (this.base > 65536) throw new Error('chunk table full'); keys.forEach((k, i) => { if (!this.homeKeys?.has(k)) this.keys.set(k, b + i); }); return b; }
  addCell(c, D, N, base, old = 0) {
    const g = new THREE.InstancedBufferGeometry(), take = (b0, k) => { const o = new Uint8Array(c.n * k); for (let b = 0; b < k; b++) { const s = (b0 + b) * N + c.s; for (let i = 0; i < c.n; i++) o[i * k + b] = D[s + i]; } return o; };
    g.setAttribute('position', this.pos); g.setAttribute('uv', this.uv); g.instanceCount = c.n;
    g.setAttribute('aP', new THREE.InstancedBufferAttribute(new Uint16Array(take(0, 8).buffer), 4));
    g.setAttribute('aS', new THREE.InstancedBufferAttribute(take(8, 4), 4)); g.setAttribute('aT', new THREE.InstancedBufferAttribute(take(12, 4), 4));
    g.setAttribute('aR', new THREE.InstancedBufferAttribute(take(16, 4), 4, true)); g.setAttribute('aC', new THREE.InstancedBufferAttribute(take(20, 4), 4, true));
    const x = c.o[0] - E0, z = -(c.o[1] - N0), r = CELL / 2 + 60, P = g.attributes.aP.array, S = g.attributes.aS.array;
    for (const l of LANDMARKS) for (const [E, N_] of l.at) { const lx = E - E0 - x, lz = -(N_ - N0) - z; if (Math.abs(lx) > r || Math.abs(lz) > r) continue; for (let i = 0; i < c.n; i++) if (Math.hypot(P[4 * i] / 14 - 2300 - lx, P[4 * i + 1] / 14 - 2300 - lz) < 9) S[4 * i] = S[4 * i + 1] = 0; }   // landmarks stand there
    g.boundingBox = new THREE.Box3(new THREE.Vector3(x - r, c.y0 - 100, z - r), new THREE.Vector3(x + r, c.y1 + 56, z + r)); g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
    for (const k of ['aP', 'aS', 'aT', 'aR', 'aC']) g.attributes[k].onUpload(function () { this.array = null; });
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...U, uOn: { value: this.on }, uK: this.uK, uCell: { value: new THREE.Vector2(x, z) }, uBase: { value: base }, uOld: { value: old } }, vertexShader: VERT, fragmentShader: FRAG }));
    m.matrixAutoUpdate = false; m.visible = false; this.group.add(m); const q = { m, x, z, n: c.n }; this.cells.push(q); this.n += c.n; return q;
  }
  // cells within LOAD of the camera or of the place it reaches in half a minute; nearest first, one new cell per frame
  stream(p) {
    const now = performance.now(), v = this.v ||= new THREE.Vector3(), q = this.pp ||= p.clone(), dt = (now - this.t) / 1000;
    if (dt > 0.5) { v.subVectors(p, q).divideScalar(Math.max(dt, 0.1)); if (dt > 5 || v.length() > 2000) v.set(0, 0, 0); q.copy(p); this.t = now; this.scan = true; }
    const r = this.ready?.shift(); if (r) { try { const [h, D] = parse(r.b); h.s = 0; r.c.q = this.addCell(h, D, h.n, r.c.base ??= this.chunkBase(h.chunks)); r.c.state = 2;
      if (h.chunks.some((k) => this.homeKeys.has(k))) { const G = r.c.q.m.geometry.attributes, P = G.aP.array, S = G.aS.array; for (let i = 0; i < h.n; i++) if (this.homeKeys.has(h.chunks[P[4 * i + 3]])) S[4 * i] = S[4 * i + 1] = 0; } } /* those are in farhouses.bin already */ catch (e) { console.warn('far houses', r.c.k, e); r.c.state = 3; } }
    if (!this.scan || !this.home) return; this.scan = false; const l = Math.min(30, 9000 / Math.max(1, Math.hypot(v.x, v.z))), ax = p.x + v.x * l, az = p.z + v.z * l, want = [];
    for (const c of this.far.values()) { const d = Math.hypot(c.x - p.x, c.z - p.z), e = Math.hypot(c.x - ax, c.z - az);
      if (c.state === 0 && Math.min(d, e) < LOAD) want.push([Math.min(d, e + 1500), c]);
      else if (c.state === 2 && d > LOAD * 2.5) { this.group.remove(c.q.m); c.q.m.geometry.dispose(); c.q.m.material.dispose(); this.cells.splice(this.cells.indexOf(c.q), 1); this.n -= c.q.n; c.q = null; c.state = 0; } }
    want.sort((a, b) => a[0] - b[0]);
    for (const [, c] of want) { if (this.inflight >= 6) break; c.state = 1; this.inflight++; unzip(`${MAP}far/${c.k}.bin`).then((b) => (this.ready ||= []).push({ c, b })).catch(() => { c.state = 0; }).finally(() => { this.inflight--; this.scan = true; }); }
  }
  // buildings: the detailed layer; a chunk's simple houses go the moment its detailed mesh is there, and come back with it
  update(camera, H, buildings) {
    this.stream(camera.position); this.uK.value = H * 0.5 * camera.projectionMatrix.elements[5]; const p = camera.position; let ch = false; this.drawn = 0;
    for (const c of this.cells) { const d = Math.hypot(Math.max(0, Math.abs(c.x - p.x) - 2000), Math.max(0, Math.abs(c.z - p.z) - 2000)); c.m.visible = d < FAR; if (c.m.visible) this.drawn += c.n; }
    const A = this.on.image.data, near = buildings && buildings.group.visible !== false ? buildings.chunks : null;
    if (near) for (const [k, c] of near) { const i = this.keys.get(k); if (i === undefined) continue; const w = c.mesh && c.mesh.parent ? 0 : 255; if (A[i] !== w) { A[i] = w; ch = true; } }
    if (ch) this.on.needsUpdate = true;
  }
}
