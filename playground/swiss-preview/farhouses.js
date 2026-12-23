// Far houses: every building of the area as simple instanced bodies (box + flat / gable / hip roof, 14 triangles),
// baked by tools/farhouses.js into data/farhouses.bin (gzip). They stand wherever a 1 km chunk has no detailed houses yet,
// so towns read as towns out to ~16 km and nothing is empty while the detailed ones load. Colours follow the same rules.
import * as THREE from 'three';
import { E0, N0 } from './geo.js?v=c1224h';
import { LANDMARKS } from './landmarks/index.js?v=c1224h';
import { U, CURV_VERT, ATMOS, SHADOW, RELIEF } from './shaders.js?v=c1224h';

const Q = new URLSearchParams(location.search), FAR = +(Q.get('fhd') || 16000);
const VERT = /* glsl */`
${CURV_VERT}
attribute vec4 aP, aS, aT, aR, aC;     // position + chunk | length, width, direction, eave | rise, form + inset, timber from, - | colours
uniform sampler2D uOn; uniform float uK; uniform vec2 uCell;
varying vec3 vW, vN, vA, vB2; varying vec2 vH;
vec3 lin3(vec3 c) { return pow(c, vec3(2.2)); }
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  float ci = aP.w; if (texelFetch(uOn, ivec2(int(mod(ci, 64.0)), int(ci / 64.0)), 0).r < 0.5) return;
  vec2 c = aP.xy / 14.0 - 2300.0 + uCell; float y0 = aP.z / 12.0 - 450.128 - 1.2911e-5 * c.x + 2.2474e-5 * c.y;   // stored with the old height offset of geo.js (about -50 m), undone here
  vec2 q = aS.xy / 255.0; float hl = q.x * q.x * 80.0, hw = q.y * q.y * 80.0, d = distance(vec3(c.x, y0, c.y), uCamPos);
  if (d > ${FAR.toFixed(1)} || (hl + hw) * uK < 0.9 * d) return;                      // under about a pixel
  float e = aS.w / 255.0, r = aT.x / 255.0; e = e * e * 80.0; r = r * r * 40.0;
  float form = floor(aT.y / 64.0), ins = min((aT.y - form * 64.0) / 40.0, 0.3 * hw), th = aS.z * ${(Math.PI / 256).toFixed(8)};
  float f = position.z, lv = position.y; vec3 p, n; vec2 s = vec2(position.x, uv.x);     // s: -1 / +1 along and across
  if (f < 3.5) { p = vec3(s.x * (hl - ins), lv < 0.5 ? -4.0 : e + (form > 0.5 ? r * ins / hw : 0.0), s.y * (hw - ins)); n = f < 1.5 ? vec3(f < 0.5 ? 1.0 : -1.0, 0, 0) : vec3(0, 0, f < 2.5 ? 1.0 : -1.0); }
  else { float rl = form > 1.5 ? max(hl - hw, 0.0) : f > 5.5 ? hl - ins : hl;
    p = lv < 1.5 ? vec3(s.x * (form > 1.5 || f < 5.5 ? hl : hl - ins), e, s.y * hw) : vec3(s.x * rl, e + r, 0.0);
    n = f < 5.5 ? normalize(vec3(0.0, hw, (f < 4.5 ? 1.0 : -1.0) * r)) : form > 1.5 ? normalize(vec3((f < 6.5 ? 1.0 : -1.0) * r, hw, 0.0)) : vec3(f < 6.5 ? 1.0 : -1.0, 0, 0); }
  float cs = cos(th), sn = sin(th); p.y -= 0.1;
  vec4 wp = vec4(c.x + p.x * cs - p.z * sn, y0 + p.y, c.y + p.x * sn + p.z * cs, 1.0);
  vN = vec3(n.x * cs - n.z * sn, n.y, n.x * sn + n.z * cs); vW = wp.xyz; vH = vec2(p.y, aT.z * 0.25);
  if (n.y > 0.3) { vA = lin3(aR.rgb); vB2 = vA; }
  else { vA = lin3(vec3(aR.a, aC.xy)); float hi = floor(aC.z * 255.0 + 0.5), lo = floor(aC.w * 255.0 + 0.5); vB2 = lin3(vec3(floor(hi / 8.0) * 8.0, mod(hi, 8.0) * 32.0 + floor(lo / 32.0) * 4.0, mod(lo, 32.0) * 8.0) / 255.0); }
  gl_Position = projectionMatrix * eyeOf(curved(wp));
}`;
const FRAG = /* glsl */`
uniform vec3 uCamPos;
varying vec3 vW, vN, vA, vB2; varying vec2 vH;
${ATMOS}
${SHADOW}
${RELIEF}
void main() {
  vec3 n = normalize(vN), alb = vA; float ao = 1.0;
  if (n.y > 0.3) alb = mix(alb, vec3(dot(alb, vec3(0.2126, 0.7152, 0.0722))) * vec3(1.06, 0.98, 0.92), 0.35) * 0.8;      // same far toning as the detailed houses
  else {
    alb = mix(vA, vB2, step(vH.y, vH.x)); float lw = dot(alb, vec3(0.2126, 0.7152, 0.0722));
    alb = mix(alb, vec3(lw) * vec3(1.0, 0.97, 0.92), 0.25) * mix(1.0, 0.8, smoothstep(0.15, 0.45, lw)) * 0.86;           // windows, shutters: averaged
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

export class FarHouses {
  constructor(scene) {
    this.group = new THREE.Group(); this.group.name = 'farhouses'; scene.add(this.group); this.cells = []; this.keys = new Map(); this.drawn = 0;
    fetch(new URL('./data/farhouses.bin', import.meta.url)).then((r) => { if (!r.ok) throw new Error(r.status); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); }).then((b) => this.build(b)).catch((e) => console.warn('far houses', e));
  }
  build(buf) {
    const hl = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))), D = new Uint8Array(buf, 4 + hl), N = h.n, R = h.rec;
    const nc = h.chunks.length, tex = this.on = new THREE.DataTexture(new Uint8Array(64 * Math.ceil(nc / 64)).fill(255), 64, Math.ceil(nc / 64), THREE.RedFormat); tex.unpackAlignment = 1; tex.needsUpdate = true; h.chunks.forEach((k, i) => this.keys.set(k, i));
    const v = [], add = (f, ...q) => { for (const [s, t, l] of q) v.push([s, l, f, t]); }, quad = (f, a, b, c, d) => add(f, a, b, c, a, c, d);       // [along, across, level]
    quad(0, [1, 1, 0], [1, -1, 0], [1, -1, 1], [1, 1, 1]); quad(1, [-1, -1, 0], [-1, 1, 0], [-1, 1, 1], [-1, -1, 1]);
    quad(2, [-1, 1, 0], [1, 1, 0], [1, 1, 1], [-1, 1, 1]); quad(3, [1, -1, 0], [-1, -1, 0], [-1, -1, 1], [1, -1, 1]);
    quad(4, [-1, 1, 1], [1, 1, 1], [1, 0, 2], [-1, 0, 2]); quad(5, [1, -1, 1], [-1, -1, 1], [-1, 0, 2], [1, 0, 2]);
    add(6, [1, 1, 1], [1, -1, 1], [1, 0, 2]); add(7, [-1, -1, 1], [-1, 1, 1], [-1, 0, 2]);
    const pos = new THREE.Float32BufferAttribute(v.flatMap((q) => q.slice(0, 3)), 3), uv = new THREE.Float32BufferAttribute(v.flatMap((q) => [q[3], 0]), 2);
    this.uK = { value: 800 };
    const mat = (o) => new THREE.ShaderMaterial({ uniforms: { ...U, uOn: { value: tex }, uK: this.uK, uCell: { value: o } }, vertexShader: VERT, fragmentShader: FRAG });
    for (const c of h.cells) {
      const g = new THREE.InstancedBufferGeometry(), take = (b0, k) => { const o = new Uint8Array(c.n * k); for (let b = 0; b < k; b++) { const s = (b0 + b) * N + c.s; for (let i = 0; i < c.n; i++) o[i * k + b] = D[s + i]; } return o; };
      g.setAttribute('position', pos); g.setAttribute('uv', uv); g.instanceCount = c.n;
      g.setAttribute('aP', new THREE.InstancedBufferAttribute(new Uint16Array(take(0, 8).buffer), 4));
      g.setAttribute('aS', new THREE.InstancedBufferAttribute(take(8, 4), 4)); g.setAttribute('aT', new THREE.InstancedBufferAttribute(take(12, 4), 4));
      g.setAttribute('aR', new THREE.InstancedBufferAttribute(take(16, 4), 4, true)); g.setAttribute('aC', new THREE.InstancedBufferAttribute(take(20, 4), 4, true));
      const x = c.o[0] - E0, z = -(c.o[1] - N0), r = h.cell / 2 + 60;
      { const P = g.attributes.aP.array, S = g.attributes.aS.array; for (const l of LANDMARKS) for (const [E, N_] of l.at) { const lx = E - E0 - x, lz = -(N_ - N0) - z; if (Math.abs(lx) > r || Math.abs(lz) > r) continue; for (let i = 0; i < c.n; i++) if (Math.hypot(P[4 * i] / 14 - 2300 - lx, P[4 * i + 1] / 14 - 2300 - lz) < 9) S[4 * i] = S[4 * i + 1] = 0; } }   // landmarks stand there g.boundingBox = new THREE.Box3(new THREE.Vector3(x - r, c.y0 - 100, z - r), new THREE.Vector3(x + r, c.y1 + 56, z + r)); g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere());
      for (const k of ['aP', 'aS', 'aT', 'aR', 'aC']) g.attributes[k].onUpload(function () { this.array = null; });
      const m = new THREE.Mesh(g, mat(new THREE.Vector2(x, z))); m.matrixAutoUpdate = false; m.visible = false; this.group.add(m); this.cells.push({ m, x, z, n: c.n });
    }
    this.n = N;
  }
  // buildings: the detailed layer; a chunk's simple houses go the moment its detailed mesh is there, and come back with it
  update(camera, H, buildings) {
    if (!this.on) return; this.uK.value = H * 0.5 * camera.projectionMatrix.elements[5]; const p = camera.position; let ch = false; this.drawn = 0;
    for (const c of this.cells) { const d = Math.hypot(Math.max(0, Math.abs(c.x - p.x) - 2000), Math.max(0, Math.abs(c.z - p.z) - 2000)); c.m.visible = d < FAR; if (c.m.visible) this.drawn += c.n; }
    const A = this.on.image.data, near = buildings && buildings.group.visible !== false ? buildings.chunks : null;
    if (near) for (const [k, c] of near) { const i = this.keys.get(k); if (i === undefined) continue; const w = c.mesh && c.mesh.parent ? 0 : 255; if (A[i] !== w) { A[i] = w; ch = true; } }
    if (ch) this.on.needsUpdate = true;
  }
}
