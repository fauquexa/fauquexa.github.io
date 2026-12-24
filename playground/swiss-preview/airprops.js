// The things that stand on an airfield: ground lights, signs, windsock, and parked vehicles. Everything follows from the
// outlines in data/airfields.json: runway designators from the field's ref, lengths from its thresholds. Taxiway letters are
// not in our data, so no sign carries one. Vehicles park only where there is no tarmac, no building and no road.
import * as THREE from 'three';
import { U as SU, CURV_VERT, ATMOS, SHADOW, RELIEF } from './shaders.js?v=c1226g';
import { carGeometries } from '../berkeley/landmarks/streets/vehicles.js';
import { roadsAt } from './meadowlife.js?v=c1226g';
import { fieldMap } from './airgrass.js?v=c1226g';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z), UP = V3(0, 1, 0), rgb = (h) => new THREE.Color(h).toArray();
const NIGHT = 'float night = 1.0 - smoothstep(0.03, 0.30, uSunDir.y);';

// ------------------------------------------------------------------ materials
export function solid(tex) {
  return new THREE.ShaderMaterial({
    uniforms: { ...SU, uTex: { value: tex || null } }, side: THREE.DoubleSide, vertexColors: true,
    vertexShader: /* glsl */`
${CURV_VERT}
attribute float aTint, aGlow;
varying vec3 vCol, vW, vN; varying float vGlow; varying vec2 vUv;
void main() {
  mat4 M = modelMatrix;
#ifdef USE_INSTANCING
  M = M * instanceMatrix;
#endif
  vec4 wp = M * vec4(position, 1.0); vW = wp.xyz; vN = normalize(mat3(M) * normal); vUv = uv;
  vCol = color;
#ifdef USE_INSTANCING_COLOR
  vCol = mix(color, instanceColor * color.r, aTint);
#endif
  vGlow = aGlow;
  gl_Position = projectionMatrix * eyeOf(curved(wp));
}`,
    fragmentShader: /* glsl */`
uniform vec3 uCamPos; uniform sampler2D uTex;
varying vec3 vCol, vW, vN; varying float vGlow; varying vec2 vUv;
${ATMOS}
${SHADOW}
${RELIEF}
void main() {
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
  float sh = terrainShadow(vW, vec3(0.0, 1.0, 0.0));
  ${NIGHT}
  vec3 base = vCol;
  ${tex ? 'vec4 t = texture2D(uTex, vUv); base = mix(vCol, t.rgb, step(0.0, vUv.x));' : ''}
  vec3 col = base * reliefLight(n, sh, 0.8 + 0.2 * n.y) * PHOTO_GAIN;
  // glazing (the near-black blue of the windows) mirrors the sky above and the land below; paint has a faint gloss
  { vec3 V = normalize(uCamPos - vW), R = reflect(-V, n); float mx = max(base.r, max(base.g, base.b)), gl = step(mx, 0.03) * step(base.r * 1.4, base.b), F = 0.07 + 0.6 * pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 3.0);
    vec3 env = mix(vec3(0.05, 0.065, 0.035) * reliefLight(vec3(0.0, 1.0, 0.0), 1.0, 1.0), mix(uHorizon, mix(uZenith, uHorizon, 0.45), sqrt(max(R.y, 0.0))), smoothstep(-0.04, 0.1, R.y));
    col = mix(col, env, gl * F); col += sheen(n, V, 0.45, 0.35 * (1.0 - gl), sh); }
  col += base * night * ${tex ? '0.13 * step(0.0, vUv.x)' : '2.2 * vGlow'};
  gl_FragColor = vec4(aerial(col, vW, uCamPos), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
}
function wire() {   // two strands; never thinner than about a pixel, gone before they would sparkle
  return new THREE.ShaderMaterial({
    uniforms: { ...SU }, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
${CURV_VERT}
attribute float aSide; uniform float uPxK;
varying vec3 vW;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0); float d = length(wp.xyz - uCamPos);
  wp.y += aSide * max(0.008, 0.55 * uPxK * d) * (1.0 - smoothstep(140.0, 230.0, d)); vW = wp.xyz;
  gl_Position = projectionMatrix * eyeOf(curved(wp));
}`,
    fragmentShader: /* glsl */`
uniform vec3 uCamPos;
varying vec3 vW;
${ATMOS}
${SHADOW}
${RELIEF}
void main() {
  gl_FragColor = vec4(aerial(vec3(0.09, 0.085, 0.075) * reliefLight(vec3(0.0, 1.0, 0.0), terrainShadow(vW, vec3(0.0, 1.0, 0.0)), 0.9) * PHOTO_GAIN, vW, uCamPos), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
}
function halo() {   // a soft glow around each lamp from dusk on; nothing by day
  return new THREE.ShaderMaterial({
    uniforms: { ...SU }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true,
    vertexShader: /* glsl */`
${CURV_VERT}
uniform vec3 uSunDir; uniform float uPxK;
varying vec3 vCol; varying float vA;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0); float d = length(wp.xyz - uCamPos);
  ${NIGHT}
  vCol = color; vA = night * 0.75 * (1.0 - smoothstep(2500.0, 6000.0, d));
  gl_PointSize = clamp(1.2 / (uPxK * max(d, 1.0)), 3.0, 24.0);
  gl_Position = vA > 0.001 ? projectionMatrix * eyeOf(curved(wp)) : vec4(0.0, 0.0, -2.0, 1.0);
}`,
    fragmentShader: /* glsl */`
varying vec3 vCol; varying float vA;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0, a = max(0.0, 1.0 - r); gl_FragColor = vec4(vCol, a * a * vA);
  #include <colorspace_fragment>
}`,
  });
}
function shade() {   // soft contact shadow under a vehicle
  return new THREE.ShaderMaterial({
    uniforms: { ...SU }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -40,
    vertexShader: /* glsl */`
${CURV_VERT}
varying vec2 vUv;
void main() { vUv = uv; vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * eyeOf(curved(wp)); }`,
    fragmentShader: /* glsl */`
varying vec2 vUv;
void main() { vec2 q = abs(vUv - 0.5) * 2.0; gl_FragColor = vec4(0.0, 0.0, 0.0, 0.5 * (1.0 - smoothstep(0.55, 1.0, q.x)) * (1.0 - smoothstep(0.5, 1.0, q.y))); }`,
  });
}

// ------------------------------------------------------------------ geometry
export class Acc {
  constructor() { this.p = []; this.c = []; this.t = []; this.g = []; this.u = []; }
  tri(a, b, c, col, tint = 0, glow = 0, uv) { this.p.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) { this.c.push(...col); this.t.push(tint); this.g.push(glow); this.u.push(...(uv ? uv[i] : [-1, -1])); } }
  quad(a, b, c, d, col, tint, glow, uv) { this.tri(a, b, c, col, tint, glow, uv && [uv[0], uv[1], uv[2]]); this.tri(a, c, d, col, tint, glow, uv && [uv[0], uv[2], uv[3]]); }
  box(x0, x1, y0, y1, z0, z1, col, tint, glow) {
    const q = (a, b, c, d) => this.quad(a, b, c, d, col, tint, glow);
    q([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]);
    q([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]); q([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
    q([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]); q([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
  }
  geo() {
    const g = new THREE.BufferGeometry(), f = (a, n) => new THREE.Float32BufferAttribute(a, n);
    g.setAttribute('position', f(this.p, 3)); g.setAttribute('color', f(this.c, 3)); g.setAttribute('aTint', f(this.t, 1)); g.setAttribute('aGlow', f(this.g, 1)); g.setAttribute('uv', f(this.u, 2));
    g.computeVertexNormals(); g.computeBoundingSphere(); return g;
  }
}
const DARK = rgb(0x26282a), STEEL = rgb(0x8d9194), GLASS = rgb(0x1c2630), WHITE = rgb(0xe8e8e4), TYRE = rgb(0x17181a);
function lampGeo() {   // base, stem, housing and a lens in the instance's colour
  const A = new Acc();
  A.box(-0.09, 0.09, 0, 0.05, -0.09, 0.09, STEEL); A.box(-0.022, 0.022, 0.05, 0.27, -0.022, 0.022, rgb(0xd8a81c));
  A.box(-0.08, 0.08, 0.27, 0.32, -0.08, 0.08, DARK);
  A.box(-0.055, 0.055, 0.32, 0.41, -0.055, 0.055, WHITE, 1, 1);
  return A.geo();
}
export function car(type) {
  const g = carGeometries(type), A = new Acc();
  for (const [geo, tint] of [[g.body, 1], [g.dark, 0]]) { const p = geo.attributes.position.array, c = geo.attributes.color?.array; for (let i = 0; i < p.length; i += 9) A.tri(p.slice(i, i + 3), p.slice(i + 3, i + 6), p.slice(i + 6, i + 9), c ? [c[i], c[i + 1], c[i + 2]] : [1, 1, 1], tint); }
  return A.geo();
}
const wheels = (A, xs, hw, r) => { for (const x of xs) for (const s of [-1, 1]) A.box(x - r, x + r, 0, 2 * r, s * hw - 0.18, s * hw + 0.18, TYRE); };
function fuelTruck() {   // x = front
  const A = new Acc(), body = rgb(0x5c6650);
  wheels(A, [2.4, -1.3, -2.5], 1.05, 0.5); A.box(-3.4, 3.4, 0.6, 0.95, -1.0, 1.0, DARK);
  A.box(1.7, 3.4, 0.95, 2.5, -1.15, 1.15, body); A.box(3.38, 3.42, 1.7, 2.3, -1.0, 1.0, GLASS); A.box(2.3, 3.2, 1.7, 2.3, -1.17, 1.17, GLASS);
  const n = 10; for (let i = 0; i < n; i++) { const a = i / n * 6.2832, b = (i + 1) / n * 6.2832, P = (x, t) => [x, 1.85 + Math.sin(t) * 0.85, Math.cos(t) * 1.12]; A.quad(P(-3.3, a), P(1.4, a), P(1.4, b), P(-3.3, b), rgb(0xb9bcb8)); A.tri([-3.3, 1.85, 0], P(-3.3, a), P(-3.3, b), STEEL); A.tri([1.4, 1.85, 0], P(1.4, b), P(1.4, a), STEEL); }
  return A.geo();
}
function fireTruck() {
  const A = new Acc(), red = rgb(0xa81c14);
  wheels(A, [2.6, -1.2, -2.7], 1.1, 0.6); A.box(-3.9, 3.9, 0.7, 1.15, -1.2, 1.2, red);
  A.box(1.9, 3.9, 1.15, 3.0, -1.22, 1.22, red); A.box(3.88, 3.93, 2.0, 2.75, -1.08, 1.08, GLASS); A.box(2.4, 3.6, 2.0, 2.7, -1.24, 1.24, GLASS);
  A.box(-3.9, 1.7, 1.15, 2.8, -1.22, 1.22, red); A.box(-3.91, 1.71, 1.55, 1.75, -1.23, 1.23, WHITE);
  A.box(-3.4, 1.2, 2.8, 2.98, -0.45, 0.45, STEEL); A.box(2.3, 2.7, 3.0, 3.18, -0.8, 0.8, rgb(0x2448a0));
  return A.geo();
}
function tug() {
  const A = new Acc(), y = rgb(0xc8920e);
  wheels(A, [1.0, -1.0], 0.85, 0.42); A.box(-1.8, 1.8, 0.35, 1.05, -0.8, 0.8, y); A.box(-1.6, -0.3, 1.05, 1.9, -0.75, 0.75, GLASS); A.box(-1.65, -0.25, 1.9, 2.0, -0.8, 0.8, y); A.box(1.8, 2.3, 0.45, 0.6, -0.1, 0.1, DARK);
  return A.geo();
}


// ------------------------------------------------------------------ signs: one painted sheet per field
function signSheet(list) {
  const W = 256, H = 96, c = document.createElement('canvas'); c.width = W * 2; c.height = H * Math.ceil(list.length / 2); const g = c.getContext('2d');
  const uv = list.map((s, i) => {
    const x = (i % 2) * W, y = Math.floor(i / 2) * H, [bg, fg] = { hold: ['#b4141a', '#fff'], dir: ['#f0c016', '#111'], dist: ['#101113', '#fff'] }[s.kind];
    g.fillStyle = bg; g.fillRect(x, y, W, H); g.strokeStyle = s.kind === 'dir' ? '#111' : '#fff'; g.lineWidth = 6; g.strokeRect(x + 8, y + 8, W - 16, H - 16);
    g.fillStyle = fg; g.font = '700 58px "Arial Narrow", Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s.text, x + W / 2, y + H / 2 + 3, W - 30);
    const u0 = x / c.width, u1 = (x + W) / c.width, v0 = 1 - (y + H) / c.height, v1 = 1 - y / c.height; return [u0, u1, v0, v1];
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; return { tex: t, uv };
}

export class AirProps {
  constructor(airfields) {
    this.af = airfields; this.solid = solid(); this.wire = wire(); this.halo = halo(); this.shade = shade();
    this.lamp = lampGeo(); this.cars = ['hatch', 'sedan', 'suv', 'van'].map(car); this.follow = car('suv'); this.fuel = fuelTruck(); this.fire = fireTruck(); this.tug = tug();
    this.blob = new THREE.PlaneGeometry(1, 1); this.blob.rotateX(-Math.PI / 2);
  }
  put(f, geo, mat, list) {   // list: [x, z, yaw, lift, colour, scale]
    if (!list.length) return null;
    const im = new THREE.InstancedMesh(geo, mat, list.length), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), one = V3(1, 1, 1), col = new THREE.Color();
    list.forEach((e, i) => { M.compose(V3(e[0], this.af.lay(f, e[0], e[1], 0) + e[3], e[1]), Q.setFromAxisAngle(UP, e[2]), e[5] || one); im.setMatrixAt(i, M); if (e[4] !== undefined) im.setColorAt(i, col.set(e[4])); });
    im.userData.items = list; im.computeBoundingSphere(); f.grp.add(im); f.props.push(im); return im;
  }
  build(f) {
    f.props = []; f.propLod = -1;
    const map = fieldMap(f), lights = [], L = f.L, hw = f.hw, d = f.dir;
    const at = (s, w) => { const p = f.at(s, w, 0); return [p.x, p.z]; };
    const lamp = (x, z, c) => lights.push([x, z, 0, -0.02, c]);
    const WHITE_L = 0xfff0cc, GREEN = 0x1fd66a, RED = 0xe8261c, BLUE = 0x1c46e0;
    const n = Math.max(2, Math.round(L / 60));
    for (let i = 0; i <= n; i++) for (const e of [-1, 1]) lamp(...at(L * i / n, e * (hw + 1.2)), WHITE_L);
    for (const [s, o] of [[0, -1], [L, 1]]) {   // ends: green towards the approach, red towards the runway
      for (let i = 0; i < 8; i++) { const w = -hw + 1 + i * (2 * hw - 2) / 7; lamp(...at(s + o * 6, w), GREEN); lamp(...at(s + o * 5.4, w), RED); }
      for (let r = 1; r <= 5; r++) for (let i = -2; i <= 2; i++) { const [x, z] = at(s + o * (6 + r * 30), i * 1.6); if (map.dist(x, z) > 3) lamp(x, z, WHITE_L); }   // approach lights, where there is room
    }
    // taxiways: blue on both edges; holding and direction signs where one reaches the runway
    const holds = [], refs = String(f.ref || '').split('/');
    for (const t of f.taxi) {
      let run = 8;
      for (let i = 0; i + 1 < t.p.length; i++) {
        const [x0, z0] = t.p[i], [x1, z1] = t.p[i + 1], l = Math.hypot(x1 - x0, z1 - z0); if (l < 0.05) continue;
        const ux = (x1 - x0) / l, uz = (z1 - z0) / l;
        for (; run < l; run += 30) for (const e of [-1, 1]) {
          const x = x0 + ux * run - uz * e * (t.w / 2 + 0.9), z = z0 + uz * run + ux * e * (t.w / 2 + 0.9), [s, w] = f.sw(x, z);
          if (map.dist(x, z) > 0 && !(s > -5 && s < L + 5 && Math.abs(w) < hw + 4)) lamp(x, z, BLUE);
        }
        run -= l;
        const [s0, w0] = f.sw(x0, z0), [s1, w1] = f.sw(x1, z1), H = hw + 32;
        if (refs.length === 2 && (Math.abs(w0) - H) * (Math.abs(w1) - H) < 0) {
          const k = (H - Math.abs(w0)) / (Math.abs(w1) - Math.abs(w0)), s = s0 + (s1 - s0) * k, side = Math.sign(Math.abs(w0) > H ? w0 : w1);
          if (s > -30 && s < L + 30 && !holds.some((h) => Math.abs(h.s - s) < 60 && h.side === side)) holds.push({ s, side, x: x0 + (x1 - x0) * k, z: z0 + (z1 - z0) * k, ux, uz, hw: t.w / 2 });
        }
      }
    }
    this.put(f, this.lamp, this.solid, lights);
    { const P = [], C = [], col = new THREE.Color(); for (const e of lights) { P.push(e[0], 0, e[1]); col.set(e[4]); C.push(col.r, col.g, col.b); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
      const pts = new THREE.Points(g, this.halo); pts.frustumCulled = false; f.grp.add(pts); f.halos = pts; }
    this.signs(f, map, holds, refs);
    this.windsock(f, map);
    f.parked = false;
  }
  signs(f, map, holds, refs) {
    const list = [], add = (kind, text, x, z, fx, fz, w) => list.push({ kind, text, x, z, fx, fz, w });   // f*: the way the face looks
    for (const h of holds) {
      // the aircraft comes towards the runway: its heading, and the two sides of it
      const p = f.at(h.s, 0, 0), hx0 = p.x - h.x, hz0 = p.z - h.z, sg = Math.sign(h.ux * hx0 + h.uz * hz0) || 1, hx = h.ux * sg, hz = h.uz * sg, lx = hz, lz = -hx;
      const a = f.at(0, 0, 0), aLeft = (a.x - h.x) * lx + (a.z - h.z) * lz > 0, l = aLeft ? refs[0] : refs[1], r = aLeft ? refs[1] : refs[0];
      const off = h.hw + 3.5;
      add('hold', `${l}-${r}`, h.x + lx * off, h.z + lz * off, -hx, -hz, 1.9);
      add('dir', `\u2190${l}   ${r}\u2192`, h.x - lx * off, h.z - lz * off, -hx, -hz, 2.1);
    }
    // distance boards: metres of runway left, every 300 m, on one side
    for (let s = 300; s < f.L - 250; s += 300) {
      const p = f.at(s, f.hw + 14, 0); if (map.dist(p.x, p.z) < 4) continue;
      const rem = (v) => String(Math.round(v / 100) * 100);
      add('dist', rem(f.L - s), p.x, p.z, -f.dir.x, -f.dir.z, 1.3); add('dist', rem(s), p.x + f.dir.x * 0.08, p.z + f.dir.z * 0.08, f.dir.x, f.dir.z, 1.3);
    }
    if (!list.length) return;
    const { tex, uv } = signSheet(list), A = new Acc(), ys = [];
    list.forEach((s, i) => {
      const rx = s.fz, rz = -s.fx, h = s.w / 2, v0 = A.p.length / 3, [u0, u1, q0, q1] = uv[i];   // r: the viewer's right
      const P = (a, y, o = 0) => [s.x + rx * a + s.fx * o, y, s.z + rz * a + s.fz * o];
      A.quad(P(-h, 0.3, 0.03), P(h, 0.3, 0.03), P(h, 0.3 + s.w * 0.375, 0.03), P(-h, 0.3 + s.w * 0.375, 0.03), WHITE, 0, 0, [[u0, q0], [u1, q0], [u1, q1], [u0, q1]]);
      if (s.kind !== 'dist') A.quad(P(h, 0.3, -0.03), P(-h, 0.3, -0.03), P(-h, 0.3 + s.w * 0.375, -0.03), P(h, 0.3 + s.w * 0.375, -0.03), DARK);
      for (const a of [-h * 0.7, h * 0.7]) A.quad(P(a - 0.04, 0), P(a + 0.04, 0), P(a + 0.04, 0.3), P(a - 0.04, 0.3), STEEL);
      ys.push([v0, A.p.length / 3, s.x, s.z]);
    });
    const g = A.geo(), o = new THREE.Mesh(g, solid(tex)); o.frustumCulled = false; f.grp.add(o);
    f.signMesh = { o, ys, base: Float32Array.from(g.attributes.position.array) };
  }
  windsock(f, map) {
    let p = null; for (const [s, w] of [[260, f.hw + 45], [260, -f.hw - 45], [f.L - 260, f.hw + 45], [f.L - 260, -f.hw - 45]]) { const q = f.at(s, w, 0); if (map.dist(q.x, q.z) > 14) { p = q; break; } }
    if (!p) return;
    const A = new Acc(), orange = rgb(0xe8610e);
    A.box(-0.06, 0.06, 0, 5.5, -0.06, 0.06, STEEL); A.box(-0.6, 0.6, 0, 0.04, -0.6, 0.6, WHITE);
    const n = 8, ring = (i) => { const x = 0.15 + i * 0.55, r = 0.45 - i * 0.055, y = 5.35 - i * i * 0.045; return Array.from({ length: n }, (_, k) => [x, y + Math.cos(k / n * 6.2832) * r, Math.sin(k / n * 6.2832) * r]); };
    for (let i = 0; i < 5; i++) { const a = ring(i), b = ring(i + 1); for (let k = 0; k < n; k++) A.quad(a[k], b[k], b[(k + 1) % n], a[(k + 1) % n], i % 2 ? WHITE : orange); }
    this.put(f, A.geo(), this.solid, [[p.x, p.z, -Math.atan2(f.dir.z, f.dir.x), 0]]);
  }
  /** cars beside the buildings of the field and ground vehicles at the edge of the aprons, once the buildings are there */
  park(f, cam) {
    if (Math.hypot(cam.x - f.mid[0], cam.z - f.mid[1]) > 2500) return;
    const B = window.buildings, marks = window.__marks, map = fieldMap(f);
    if (this.af.terrain.viewPending > 0 || !B?.footprints || B.pending !== 0 || !marks) return;
    if (marks.busy) return;
    f.parked = true;
    const { x0, z0, W, H, data } = map, occ = new OffscreenCanvas(W, H), g = occ.getContext('2d', { willReadFrequently: true }), centres = [];
    g.scale(0.5, 0.5); g.translate(-x0, -z0); g.lineWidth = 4; g.lineJoin = 'round';
    const halls = [];
    for (const c of B.footprints()) { const t = c.tris; for (let i = 0; i + 5 < t.length; i += 6) { const x = t[i] + c.ox, z = t[i + 1] + c.oz; if (x < x0 || z < z0 || x > x0 + W * 2 || z > z0 + H * 2) continue;
      g.beginPath(); g.moveTo(x, z); g.lineTo(t[i + 2] + c.ox, t[i + 3] + c.oz); g.lineTo(t[i + 4] + c.ox, t[i + 5] + c.oz); g.closePath(); g.fill(); g.stroke(); centres.push([x, z]); } }
    for (const l of marks.list) if (/flugplatz|pilatus/.test(l.id)) for (const q of l.at || []) { const p = f.localOf(q); if (p[0] > x0 && p[1] > z0 && p[0] < x0 + W * 2 && p[1] < z0 + H * 2) halls.push(p); }
    const px = g.getImageData(0, 0, W, H).data, road = roadsAt(), probe = V3(0, 0, 0), taken = [];
    const hallNear = (x, z) => halls.some((h) => Math.abs(h[0] - x) < 60 && Math.abs(h[1] - z) < 60);
    const open = (x, z) => { const i = Math.floor((x - x0) / 2), j = Math.floor((z - z0) / 2); if (i < 0 || j < 0 || i >= W || j >= H || px[(j * W + i) * 4 + 3] > 60 || road?.(x, z)) return false; if (!hallNear(x, z)) return true; probe.set(x, this.af.lay(f, x, z, 1.2), z); return !marks.hit(probe, 2.5); };
    const free = (x, z, clear) => { const i = Math.floor((x - x0) / 2), j = Math.floor((z - z0) / 2); if (i < 0 || j < 0 || i >= W || j >= H) return false;
      if (px[(j * W + i) * 4 + 3] > 60 || map.dist(x, z) < clear || road?.(x, z)) return false;
      const [s, w] = f.sw(x, z); if (s > -250 && s < f.L + 250 && Math.abs(w) < f.hw + 75) return false;   // nothing parks in the strip around the runway
      probe.set(x, this.af.lay(f, x, z, 1.2), z); return !marks.hit(probe, 2.5); };
    let q = Math.round(f.L) % 2147483647; const rnd = () => { q = (q * 16807) % 2147483647; return q / 2147483647; };
    const yaw = -Math.atan2(f.dir.z, f.dir.x), ux = f.dir.x, uz = f.dir.z, cars = [[], [], [], []], blobs = [];
    const COLS = [0xd9d9d5, 0x1c1d20, 0x60656a, 0xa4a8ab, 0x2a2c30, 0x84898d, 0x22364f, 0x6e1d1d, 0x3b4a3a, 0xc9c5b8];
    // candidate spots around the buildings, near tarmac first (hangars, tower), well apart from each other
    const cand = [];
    const beside = (c, offs, bonus) => { for (const [a, b] of offs) { const x = c[0] + ux * a - uz * b, z = c[1] + uz * a + ux * b, dd = map.dist(x, z); if (dd > 14 && dd < 125) cand.push([x, z, dd + rnd() * 30 - bonus]); } };
    for (const c of halls) beside(c, [[0, 22], [0, -22], [24, 0], [-24, 0], [0, 34], [0, -34], [36, 0], [-36, 0]], 500);   // the airfield's own halls and tower first
    for (let i = 0; i < centres.length; i += Math.max(1, Math.floor(centres.length / 160))) beside(centres[i], [[0, 16], [0, -16], [18, 0], [-18, 0]], 0);
    cand.sort((a, b) => a[2] - b[2]);
    let lots = 0;
    for (const [cx, cz] of cand) {
      if (lots >= 6) break;
      if (taken.some((t) => Math.hypot(t[0] - cx, t[1] - cz) < 45)) continue;
      const count = 5 + Math.floor(rnd() * 8), half = count * 1.4;
      let ok = true; for (let a = -half - 1; ok && a <= half + 1; a += 2) for (let b = -3.5; b <= 3.5; b += 1.75) if (!free(cx + ux * a - uz * b, cz + uz * a + ux * b, 9)) { ok = false; break; }
      if (!ok) continue;
      taken.push([cx, cz]); lots++;
      // gravel under the row: the grass map says "tarmac edge" there, so nothing grows through the cars
      for (let a = -half - 1; a <= half + 1; a++) for (let b = -3.5; b <= 3.5; b++) { const i = Math.floor((cx + ux * a - uz * b - x0) / 2), j = Math.floor((cz + uz * a + ux * b - z0) / 2); if (i >= 0 && j >= 0 && i < W && j < H) { const k = (j * W + i) * 4; data[k] = Math.min(data[k], 1); data[k + 1] = data[k + 2] = data[k + 3] = 0; } }
      for (let n = 0; n < count; n++) {
        if (rnd() < 0.22) continue;
        const a = -half + 1.4 + n * 2.8 + (rnd() - 0.5) * 0.3, b = (rnd() - 0.5) * 0.5, x = cx + ux * a - uz * b, z = cz + uz * a + ux * b, t = Math.floor(rnd() * 4), turn = yaw + Math.PI / 2 + (rnd() < 0.3 ? Math.PI : 0) + (rnd() - 0.5) * 0.08;
        cars[t].push([x, z, turn, 0.03, COLS[Math.floor(rnd() * COLS.length)]]); blobs.push([x, z, turn, 0.1, undefined, V3(5.4, 1, 2.6)]);
      }
    }
    // ground vehicles: just off the tarmac, beside aprons and halls, never on it
    const spots = [];
    for (const poly of [...f.apron, ...f.conc]) for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 12) continue;
      const nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l; for (const s of [-1, 1]) spots.push([(a[0] + b[0]) / 2 + nx * s * 9, (a[1] + b[1]) / 2 + nz * s * 9, -Math.atan2(b[1] - a[1], b[0] - a[0]), rnd()]); }
    spots.sort((a, b) => a[3] - b[3]);
    const kinds = [[this.fuel, 7, 2.6, 0xffffff], [this.tug, 4, 2, 0xffffff], [this.follow, 4.8, 2.3, 0xd9a400], [this.fire, 8, 2.8, 0xffffff], [this.tug, 4, 2, 0xffffff]];
    let k = 0;
    for (const [x, z, a] of spots) {
      if (k >= kinds.length) break;
      const [geo, len, wid, col] = kinds[k], ax = Math.cos(a), az = -Math.sin(a);
      if (taken.some((t) => Math.hypot(t[0] - x, t[1] - z) < 16) || ![-len / 2, 0, len / 2].every((o) => free(x + ax * o, z + az * o, 4))) continue;
      taken.push([x, z]); k++;
      this.put(f, geo, this.solid, [[x, z, a, 0.03, col]]); blobs.push([x, z, a, 0.1, undefined, V3(len + 0.8, 1, wid + 0.6)]);
    }
    cars.forEach((list, i) => this.put(f, this.cars[i], this.solid, list));
    this.put(f, this.blob, this.shade, blobs);
    // no paint on roads and paths: the sheet knows them as "unmown and cut at once", which no parcel is
    if (road) for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const o = (j * W + i) * 4; if (map.data[o] < 254 && road(x0 + i * 2 + 1, z0 + j * 2 + 1)) map.data[o + 1] = map.data[o + 2] = 255; }
    map.tex.needsUpdate = true;
    this.border(f, map, open, (x, z) => { for (let a = -12; a <= 12; a += 4) for (let b = -12; b <= 12; b += 4) { const i = Math.floor((x + a - x0) / 2), j = Math.floor((z + b - z0) / 2); if (i >= 0 && j >= 0 && i < W && j < H && px[(j * W + i) * 4 + 3] > 60) return false; } return true; });
    this.af.grass.stand(f, map, open); f.standLod = -1;
    f.propLod = -1;
  }
  /** what breaks the skyline: a wire fence 72 m out from the tarmac with tall grass at its foot, bales and bushes beyond it */
  border(f, map, open, apart) {
    const hash = (a, b) => { let h = Math.imul((a | 0) ^ 0x5bd1e995, 374761393) ^ Math.imul((b | 0) + 7, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
    const C = 5, LV = 72, nx = Math.floor(map.W * 2 / C), nz = Math.floor(map.H * 2 / C), blocks = new Map(), block = (x, z) => { const k = Math.floor(x / 150) + ',' + Math.floor(z / 150); let b = blocks.get(k); if (!b) blocks.set(k, (b = { posts: [], grass: [], wire: [] })); return b; };
    // never in the funnel off the runway ends
    const funnel = (x, z, side) => { const [s, w] = f.sw(x, z); return (s < 0 || s > f.L) && Math.abs(w) < f.hw + side; };
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x = map.x0 + i * C, z = map.z0 + j * C, v = [map.dist(x, z), map.dist(x + C, z), map.dist(x + C, z + C), map.dist(x, z + C)];
      if (Math.min(...v) > LV || Math.max(...v) <= LV) continue;
      const q = [[x, z], [x + C, z], [x + C, z + C], [x, z + C]], cut = [];
      for (let k = 0; k < 4; k++) { const a = v[k], b = v[(k + 1) % 4]; if ((a > LV) !== (b > LV)) { const t = (LV - a) / (b - a), p = q[k], r = q[(k + 1) % 4]; cut.push([p[0] + (r[0] - p[0]) * t, p[1] + (r[1] - p[1]) * t]); } }
      if (cut.length < 2) continue;
      const [a, b] = cut, l = Math.hypot(b[0] - a[0], b[1] - a[1]), mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      if (l < 0.8 || funnel(mx, mz, 60) || !open(a[0], a[1]) || !open(b[0], b[1]) || !open(mx, mz)) continue;
      const B = block(mx, mz), yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]);
      B.posts.push([a[0], a[1], yaw, 0, 0x6e5a42]); B.wire.push([a, b]);
      for (let t = 0; t < l; t += 0.75) {   // tall grass nobody mows
        const h = hash(i * 31 + Math.round(t * 4), j), off = (hash(j, i + Math.round(t * 9)) - 0.5) * 2.6, gx = a[0] + (b[0] - a[0]) * t / l - (b[1] - a[1]) / l * off, gz = a[1] + (b[1] - a[1]) * t / l + (b[0] - a[0]) / l * off;
        if (hash(Math.floor(gx / 7), Math.floor(gz / 7)) < 0.18 || !open(gx, gz)) continue;
        const s = 0.8 + h * 0.7; B.grass.push([gx, gz, h * 40, -0.02, h > 0.62 ? 0x8f8550 : h > 0.3 ? 0x566a2c : 0x6a7434, V3(s, 0.45 + 0.35 * hash(i + 3, j + Math.round(t * 5)), s)]);
      }
    }
    const post = new Acc(); post.box(-0.06, 0.06, 0, 1.25, -0.06, 0.06, [1, 1, 1], 1); const postGeo = post.geo();
    f.wires = [];
    for (const B of blocks.values()) {
      this.put(f, postGeo, this.solid, B.posts);
      this.put(f, this.af.grass.clump, this.af.grass.clumpMat, B.grass);
      if (!B.wire.length) continue;
      const P = [], S = [], base = [];
      for (const [a, b] of B.wire) for (const y of [0.65, 1.12]) for (const [p, s] of [[a, -1], [b, -1], [b, 1], [a, -1], [b, 1], [a, 1]]) { P.push(p[0], 0, p[1]); S.push(s); base.push(y); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aSide', new THREE.Float32BufferAttribute(S, 1));
      const o = new THREE.Mesh(g, this.wire); o.frustumCulled = false; f.grp.add(o); f.wires.push({ o, base, x: B.wire[0][0][0], z: B.wire[0][0][1] });
    }
    // between the runway and the taxiway: a shallow drain nobody mows, never nearer than 30 m to the runway
    const DV = 37;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x = map.x0 + i * C, z = map.z0 + j * C, v = [map.dist(x, z), map.dist(x + C, z), map.dist(x + C, z + C), map.dist(x, z + C)];
      if (Math.min(...v) > DV || Math.max(...v) <= DV) continue;
      for (let t = 0; t < C; t += 0.85) {
        const h = hash(i * 17 + Math.round(t * 5), j * 3), gx = x + t + (hash(j, Math.round(t * 7) + i) - 0.5) * 1.6, gz = z + C / 2 + (h - 0.5) * 3;
        const [s, w] = f.sw(gx, gz);
        if (s < 0 || s > f.L || Math.abs(w) < f.hw + 31 || Math.abs(map.dist(gx, gz) - DV) > 2.2 || hash(Math.floor(s / 45), Math.sign(w) + 3) < 0.35 || !open(gx, gz)) continue;
        const k = 0.8 + h * 0.6; block(gx, gz).grass.push([gx, gz, h * 40, -0.03, h > 0.6 ? 0x8a7e48 : h > 0.3 ? 0x4c6228 : 0x5f7030, V3(k, 0.4 + 0.25 * hash(i, Math.round(t * 3) + j), k)]);
      }
    }
    // bales in groups outside the fence (the shrubs there grow with the meadow, meadowlife.js)
    const bales = [];
    for (let i = 0; i * 38 < map.W * 2; i++) for (let j = 0; j * 38 < map.H * 2; j++) {
      const x = map.x0 + (i + hash(i, j)) * 38, z = map.z0 + (j + hash(j, i)) * 38, d = map.dist(x, z), k = hash(i + 101, j + 53);
      if (d < 80 || d > 122 || funnel(x, z, 130) || !open(x, z)) continue;
      const ux = f.dir.x, uz = f.dir.z;
      if (k < 0.16) { const n = 4 + Math.floor(hash(j, i + 9) * 8), wrap = hash(i, j + 77) < 0.3; for (let m = 0; m < n; m++) { const a = (m % 4) * 3.4 + hash(m, i) * 1.5, b = Math.floor(m / 4) * 3.2 + hash(m, j) * 1.5, bx = x + ux * a - uz * b, bz = z + uz * a + ux * b; if (map.dist(bx, bz) > 77 && open(bx, bz)) bales.push([bx, bz, hash(m, i + j) * 6.3, 0, wrap ? 0xd9ddd6 : 0xc2a25a]); } }
    }
    const bale = new THREE.CylinderGeometry(0.68, 0.68, 1.25, 12).toNonIndexed(); bale.rotateZ(Math.PI / 2); bale.translate(0, 0.66, 0);
    const B = new Acc(); { const p = bale.attributes.position.array, n = bale.attributes.normal.array; for (let i = 0; i < p.length; i += 9) { const v = Math.abs(n[i]) > 0.9 ? 0.7 : 1; B.tri([p[i], p[i + 1], p[i + 2]], [p[i + 3], p[i + 4], p[i + 5]], [p[i + 6], p[i + 7], p[i + 8]], [v, v, v], 1); } }
    this.put(f, B.geo(), this.solid, bales);
  }
  /** once a second: heights follow the ground as it gets finer */
  settle(f, cam) {
    if (!f.props) return;
    if (!f.parked) this.park(f, cam);
    for (const w of f.wires || []) w.o.visible = Math.hypot(cam.x - w.x, cam.z - w.z) < 420;
    for (const im of f.props) if (im.boundingSphere) im.visible = Math.hypot(cam.x - im.boundingSphere.center.x, cam.z - im.boundingSphere.center.z) < 2600 + im.boundingSphere.radius && (im.material !== this.af.grass.clumpMat || !f.high && Math.hypot(cam.x - im.boundingSphere.center.x, cam.z - im.boundingSphere.center.z) < 450 + im.boundingSphere.radius);
    if (f.propLod === f.lod) return; f.propLod = f.lod;
    for (const w of f.wires || []) { const a = w.o.geometry.attributes.position; for (let i = 0; i < a.count; i += 3) for (let k = i; k < i + 3; k++) a.setY(k, this.af.lay(f, a.getX(k), a.getZ(k), 0) + w.base[k]); a.needsUpdate = true; }
    const M = new THREE.Matrix4();
    for (const im of f.props) { im.userData.items.forEach((e, i) => { im.getMatrixAt(i, M); M.elements[13] = this.af.lay(f, e[0], e[1], 0) + e[3]; im.setMatrixAt(i, M); }); im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); }
    if (f.halos) { const a = f.halos.geometry.attributes.position; for (let i = 0; i < a.count; i++) a.setY(i, this.af.lay(f, a.getX(i), a.getZ(i), 0) + 0.38); a.needsUpdate = true; }
    const S = f.signMesh; if (S) { const a = S.o.geometry.attributes.position; for (const [v0, v1, x, z] of S.ys) { const y = this.af.lay(f, x, z, 0); for (let i = v0; i < v1; i++) a.setY(i, S.base[3 * i + 1] + y); } a.needsUpdate = true; }
  }
}
