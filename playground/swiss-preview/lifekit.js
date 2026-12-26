// The pen of the everyday scenes (life.js, lifescenes.js): everything is put together anew every frame from three shapes, a block, a
// drum and a ball, each one instanced mesh. So any person, animal or thing can move in any way, and all of them are three draw calls.
// Local axes: x left, y up, z ahead; metres.
import * as THREE from 'three';
import { U as SU, ATMOS, SHADOW, RELIEF } from './shaders.js?v=c1227f';

const lin = new Map(), _c = new THREE.Color();
/** colour number -> linear r, g, b */
export const col = (h) => { let c = lin.get(h); if (!c) { _c.set(h); lin.set(h, c = [_c.r, _c.g, _c.b]); } return c; };
export const rnd = (seed) => { let a = (seed * 2654435761) >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const { sin, cos, abs, min, max, hypot, PI, sqrt, floor, atan2 } = Math, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), mix = (a, b, t) => a + (b - a) * t;
export const ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
/** 0 .. 1 .. 0 between a and d, up until b, down from c */
export const bump = (t, a, b, c, d) => ease((t - a) / (b - a)) * (1 - ease((t - c) / (d - c)));

const MAX = [7000, 2200, 1500, 500];   // blocks, drums, balls, soft shadows
export function shapes() {
  const box = new THREE.BoxGeometry(1, 1, 1); box.translate(0, .5, 0);
  const cyl = new THREE.CylinderGeometry(.5, .5, 1, 10, 1); cyl.translate(0, .5, 0);
  const ball = new THREE.IcosahedronGeometry(.5, 1); const flat = new THREE.PlaneGeometry(2, 2); flat.rotateX(-PI / 2);
  return [box, cyl, ball, flat].map((g) => { const o = new THREE.InstancedBufferGeometry(); o.setAttribute('position', g.attributes.position); o.setAttribute('normal', g.attributes.normal); if (g.index) o.setIndex(g.index); return o; });
}
const VERT = (dark) => /* glsl */`
uniform vec3 uCamPos, uOff; attribute vec4 a0, a1, a2; attribute vec2 iT; ${dark ? '' : 'attribute vec3 iC;'}
varying vec3 vW, vC, vN, vO; varying vec2 q; varying float vK;
void main() {
  vK = ${dark ? '0.0' : 'floor(iT.x * 0.5)'}; vec2 T = vec2(iT.x - 2.0 * vK, iT.y); vec3 p = position; p.xz *= mix(vec2(1.0), T, ${dark ? '0.0' : 'clamp(p.y, 0.0, 1.0)'}); vec4 h = vec4(p, 1.0); vec3 r = vec3(dot(a0, h), dot(a1, h), dot(a2, h)) + uOff;
  vW = r + uCamPos; vec3 e = r; e.y -= dot(e.xz, e.xz) * (1.0 / 12742000.0); gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * e, 1.0); q = position.xz;
  ${dark ? 'vC = vec3(iT.x); vN = vec3(0.0);' : `vec3 n = normal; n.y += dot(abs(n.xz), 1.0 - T) * 0.5 * step(abs(n.y), 0.99); vec3 l = vec3(a0.x * a0.x + a1.x * a1.x + a2.x * a2.x, a0.y * a0.y + a1.y * a1.y + a2.y * a2.y, a0.z * a0.z + a1.z * a1.z + a2.z * a2.z);
  n /= max(l, vec3(1e-9)); vO = position * sqrt(l); vN = normalize(vec3(dot(a0.xyz, n), dot(a1.xyz, n), dot(a2.xyz, n))); vC = iC;`}
}`;
export const material = (dark) => new THREE.ShaderMaterial({ uniforms: { ...SU, uOff: { value: new THREE.Vector3() } }, vertexShader: VERT(dark), fragmentShader: /* glsl */`
uniform vec3 uCamPos; varying vec3 vW, vC, vN, vO; varying vec2 q; varying float vK;
float h31(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
/** surface of the blocks: 1 leaves, 2 hay and straw, 3 boards, 4 rough stones, 5 pickets (gaps) */
float gap = 0.0;   // set by skin(), cut out at the very end: Direct3D refuses texture reads after a discard
vec3 skin(vec3 c, vec3 w) {
  vec3 o = vO + 40.0, m = vec3(1.0); float k = floor(vK + 0.5), f = max(w.x, max(w.y, w.z)), near = 1.0 - smoothstep(0.03, 0.12, f);
  if (k > 4.5) { float s = o.z * 7.0; gap = f < 0.09 && fract(s) > 0.62 ? 1.0 : 0.0; m = vec3(0.86 + 0.24 * h31(vec3(floor(s), 3.0, 5.0))); }
  else if (k > 3.5) { float r = floor(o.y * 5.0), u = o.z * 2.6 + o.x * 2.6 + 0.5 * mod(r, 2.0); vec2 e = abs(vec2(fract(u), fract(o.y * 5.0)) - 0.5); float j = max(smoothstep(0.42, 0.48, e.x), smoothstep(0.38, 0.46, e.y)); m = vec3(mix(1.0, (0.78 + 0.4 * h31(vec3(floor(u), r, 2.0))) * (1.0 - 0.45 * j), near)); }
  else if (k > 2.5) m = vec3(mix(1.0, 0.82 + 0.26 * h31(floor(vec3(o.x * 0.7, o.y * 7.0, 1.0))) + 0.1 * h31(floor(vec3(o.x * 3.0, o.y * 60.0, o.z * 3.0))), near));
  else if (k > 1.5) m = vec3(mix(1.0, 0.62 + 0.45 * h31(floor(vec3(o.x * 34.0 + o.z * 9.0, o.y * 26.0, o.z * 5.0 - o.x * 2.0))) + 0.3 * h31(floor(vec3(o.x * 7.0, o.y * 21.0, o.z * 19.0))), near));
  else if (k > 0.5) m = vec3(mix(1.0, (0.62 + 0.5 * h31(floor(o * 27.0)) + 0.26 * h31(floor(o * 11.0) + 3.0)) * (0.84 + 0.32 * h31(floor(o * 3.1) + 7.0)), near) * (0.5 + 0.34 * smoothstep(0.0, 0.8, vO.y)));
  return c * m;
}
${ATMOS}
${SHADOW}
${RELIEF}
void main() {
  ${dark ? 'float d = 1.0 - dot(q, q); if (d <= 0.0) discard; gl_FragColor = vec4(0.012, 0.014, 0.018, d * vC.x);' : `vec3 w = fwidth(vO), n = normalize(vN), c = skin(vC, w); gl_FragColor = vec4(aerial(c * reliefLight(n, terrainShadow(vW, vec3(0.0, 1.0, 0.0)), 0.78 + 0.22 * n.y) * PHOTO_GAIN, vW, uCamPos), 1.0);`}
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  ${dark ? '' : 'if (gap > 0.5) discard;'}
}`, ...(dark ? { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 } : { side: THREE.DoubleSide }) });

export class Pen {
  constructor(scene, MX = MAX) {
    this.tex = 0; this.group = new THREE.Group(); this.group.name = 'life'; scene?.add(this.group); this.O = [0, 0, 0]; const M = [material(false), material(true)];
    this.L = shapes().map((g, i) => {
      const n = MX[i], S = i === 3 ? 14 : 17, a = new Float32Array(n * S), b = new THREE.InstancedInterleavedBuffer(a, S); b.setUsage(THREE.DynamicDrawUsage);
      for (let k = 0; k < 3; k++) g.setAttribute('a' + k, new THREE.InterleavedBufferAttribute(b, 4, k * 4)); g.setAttribute('iT', new THREE.InterleavedBufferAttribute(b, 2, 12)); if (i < 3) g.setAttribute('iC', new THREE.InterleavedBufferAttribute(b, 3, 14)); g.instanceCount = 0;
      const m = new THREE.Mesh(g, i === 3 ? M[1] : M[0]); m.frustumCulled = false; m.visible = false; m.renderOrder = i === 3 ? 1 : 0; this.group.add(m); return { a, b, g, m, S, n: 0, max: n };
    }); this.mats = M;
    this.m = new Float64Array(12); this.st = Array.from({ length: 24 }, () => new Float64Array(12)); this.d = 0; this.lod = 0;
  }
  /** a new picture: the origin near the camera keeps the numbers small */
  begin(c) { this.O[0] = Math.round(c.x); this.O[1] = Math.round(c.y); this.O[2] = Math.round(c.z); for (const l of this.L) l.n = 0; for (const m of this.mats) m.uniforms.uOff.value.set(this.O[0] - c.x, this.O[1] - c.y, this.O[2] - c.z); }
  end() { for (const l of this.L) { l.g.instanceCount = l.n; l.m.visible = l.n > 0; if (l.n) { l.b.clearUpdateRanges(); l.b.addUpdateRange(0, l.n * l.S); l.b.needsUpdate = true; } } }
  // ---------- where the pen is
  /** world place (local metres of the game), turned by yaw (0: ahead = +z) */
  base(x, y, z, yaw = 0, s = 1) { const m = this.m, c = cos(yaw) * s, k = sin(yaw) * s; this.d = 0; m[0] = c; m[1] = 0; m[2] = k; m[3] = x - this.O[0]; m[4] = 0; m[5] = s; m[6] = 0; m[7] = y - this.O[1]; m[8] = -k; m[9] = 0; m[10] = c; m[11] = z - this.O[2]; return this; }
  push() { this.st[this.d++].set(this.m); return this; }
  pop() { this.m.set(this.st[--this.d]); return this; }
  move(x, y, z) { const m = this.m; for (let i = 0; i < 12; i += 4) m[i + 3] += m[i] * x + m[i + 1] * y + m[i + 2] * z; return this; }
  size(s) { const m = this.m; for (let i = 0; i < 12; i += 4) { m[i] *= s; m[i + 1] *= s; m[i + 2] *= s; } return this; }
  _r(i, j, a) { const m = this.m, c = cos(a), s = sin(a); for (let r = 0; r < 12; r += 4) { const u = m[r + i], v = m[r + j]; m[r + i] = u * c + v * s; m[r + j] = v * c - u * s; } return this; }
  /** nod: forward and down */ rx(a) { return this._r(1, 2, a); }
  /** turn to the left */ ry(a) { return this._r(2, 0, a); }
  /** tilt to the right-hand side */ rz(a) { return this._r(0, 1, a); }
  // ---------- shapes: x, z the middle, y the lower side
  _put(l, x, y, z, w, h, d, c, tx, tz) { if (l.n >= l.max) return this; const a = l.a, m = this.m; let o = l.n++ * l.S; for (let i = 0; i < 12; i += 4) { a[o++] = m[i] * w; a[o++] = m[i + 1] * h; a[o++] = m[i + 2] * d; a[o++] = m[i] * x + m[i + 1] * y + m[i + 2] * z + m[i + 3]; } a[o++] = tx + (c ? this.tex * 2 : 0); a[o++] = tz; if (c) { a[o++] = c[0]; a[o++] = c[1]; a[o] = c[2]; } return this; }
  box(x, y, z, w, h, d, c, tx = 1, tz = tx) { return this._put(this.L[0], x, y, z, w, h, d, col(c), tx, tz); }
  drum(x, y, z, r, h, c, t = 1, r2 = r) { return this._put(this.L[1], x, y, z, r * 2, h, r2 * 2, col(c), t, t); }
  ball(x, y, z, rx, c, ry = rx, rz = rx) { return this._put(this.L[2], x, y, z, rx * 2, ry * 2, rz * 2, col(c), 1, 1); }
  /** soft dark patch on the ground */
  dark(x, z, rx, rz = rx, k = .62) { return this._put(this.L[3], x, .035, z, rx, 1, rz, null, k, 0); }
  /** a stick from a to b, thickness w (and w2 across); round: a drum */
  seg(ax, ay, az, bx, by, bz, w, c, w2 = w, round = false, t = 1) {
    const l = this.L[round ? 1 : 0]; if (l.n >= l.max) return this; let dx = bx - ax, dy = by - ay, dz = bz - az; const n = hypot(dx, dy, dz) || 1e-6; dx /= n; dy /= n; dz /= n;
    let ux, uy, uz; const h = hypot(dx, dz); if (h > 1e-3) { ux = dz / h; uy = 0; uz = -dx / h; } else { ux = 1; uy = 0; uz = 0; } const vx = uy * dz - uz * dy, vy = uz * dx - ux * dz, vz = ux * dy - uy * dx, a = l.a, m = this.m, k = col(c); let o = l.n++ * l.S;
    for (let i = 0; i < 12; i += 4) { const p = m[i], q = m[i + 1], r = m[i + 2]; a[o++] = (p * ux + q * uy + r * uz) * w; a[o++] = (p * dx + q * dy + r * dz) * n; a[o++] = (p * vx + q * vy + r * vz) * w2; a[o++] = p * ax + q * ay + r * az + m[i + 3]; } a[o++] = t + this.tex * 2; a[o++] = t; a[o++] = k[0]; a[o++] = k[1]; a[o] = k[2]; return this;
  }
  rod(ax, ay, az, bx, by, bz, w, c, t = 1) { return this.seg(ax, ay, az, bx, by, bz, w, c, w, true, t); }
  /** hanging line between two points */
  cord(ax, ay, az, bx, by, bz, sag, w, c, n = 5) { let x = ax, y = ay, z = az; for (let i = 1; i <= n; i++) { const t = i / n, X = mix(ax, bx, t), Y = mix(ay, by, t) - sag * 4 * t * (1 - t), Z = mix(az, bz, t); this.seg(x, y, z, X, Y, Z, w, c); x = X; y = Y; z = Z; } return this; }
  /** wheel standing in the y-z plane */
  wheel(x, y, z, r, w, c = 0x15161a, hub = 0x8b8f92, a = 0) { this.push().move(x, y, z).rz(PI / 2); this.drum(0, -w / 2, 0, r, w, c); if (!this.lod) { this.drum(0, -w / 2 - .01, 0, r * .55, w + .02, hub); } this.pop(); return this; }
  spokes(x, y, z, r, a, c = 0x1b1c1e) { this.push().move(x, y, z).rx(a); const n = this.lod ? 6 : 12; for (let i = 0; i < n; i++) { const p = i / n * 2 * PI, q = (i + 1) / n * 2 * PI; this.seg(0, cos(p) * r, sin(p) * r, 0, cos(q) * r, sin(q) * r, .035, c); } if (!this.lod) for (let i = 0; i < 4; i++) { const p = i / 4 * PI; this.seg(0, cos(p) * r, sin(p) * r, 0, -cos(p) * r, -sin(p) * r, .008, 0xa9adb0); } this.pop(); return this; }

  // ---------- people
  /** L: looks (person()); P: { hip: [y, z], lean, turn, feet: [[x, y, z] left, right], hands: [left, right], look: [turn, nod], sit } — all in metres of a 1.75 m person */
  human(L, P = {}) {
    const s = L.h / 1.75; this.push().size(s); const far = this.lod, [hy, hz] = P.hip || [.88, 0], lean = P.lean || 0, tw = P.turn || 0, F = P.feet || REST.feet, ca = cos(lean), sa = sin(lean), ct = cos(tw), st = sin(tw);
    if (!P.air) this.dark(0, hz * .5, .42, .36);
    // legs: hip -> knee -> ankle
    for (let i = 0; i < 2; i++) { const e = i ? -1 : 1, f = F[i], k = this._bend(e * .095, hy, hz, f[0], f[1] + .08, f[2], .43, .42, 1, P.kneeOut ? e * P.kneeOut : 0), up = L.short ? L.leg : L.leg, lo = L.short || L.skirt ? L.skin : L.leg;
      this.seg(e * .095, hy, hz, k[0], k[1], k[2], .165, up, .18); this.seg(k[0], k[1], k[2], f[0], f[1] + .06, f[2], .13, lo, .14); this.push().move(f[0], f[1], f[2]); if (P.toe) this.rx(P.toe[i]); this.box(0, 0, .045, .115, .09, .27, L.shoe); this.pop(); }
    // body
    this.push().move(0, hy, hz).ry(tw).rx(lean); this.box(0, -.09, 0, .36, .17, .22, L.leg); if (L.skirt) this.box(0, -.42, 0, .5, .46, .4, L.leg, .72); this.box(0, .05, 0, .36, .5, .22, L.top, 1.14, 1); if (L.vest) { this.box(0, .08, 0, .4, .46, .24, 0xff6a10, 1.1, 1); this.box(0, .2, 0, .425, .05, .25, 0xe9ecdf); }
    if (L.apron) this.box(0, -.32, .13, .34, .74, .02, L.apron); if (L.pack) { this.box(0, .06, -.2, .33, .46, .19, L.bag); if (!far) for (const e of [-1, 1]) this.box(e * .13, .1, .115, .05, .42, .012, L.bag); }
    if (L.sash && !far) { this.box(0, .13, .118, .42, .07, .012, 0xff7a1a); for (const e of [-1, 1]) this.seg(e * .15, .54, .12, 0, .18, .122, .06, 0xff7a1a, .012); }
    // head
    const lk = P.look || [0, 0]; this.push().move(0, .56, 0).ry(lk[0]).rx(-lean * .75 + lk[1]); this.box(0, -.03, 0, .12, .11, .12, L.skin); this.box(0, .07, .01, .215, .26, .23, L.skin);
    if (!far) { for (const e of [-1, 1]) { this.box(e * .052, .195, .127, .027, .034, .006, 0x1d1712); this.box(e * .052, .238, .126, .05, .012, .006, L.hair); } this.box(0, .15, .135, .035, .05, .03, L.skin); this.box(0, .115, .127, .07, .012, .004, 0x9a4a3c); if (L.beard) this.box(0, .05, .07, .2, .1, .13, L.hair); }
    if (L.hat === 'none' || !L.hat) { if (!L.bald) this.box(0, .285, -.01, .245, .075, .26, L.hair, .85); } else if (L.hat === 'straw') { this.drum(0, .27, 0, .27, .025, 0xd9bd72); this.drum(0, .29, 0, .135, .11, 0xd9bd72, .85); this.drum(0, .292, 0, .139, .03, 0x5a2a20); } else if (L.hat === 'helmet') { this.ball(0, .28, -.01, .155, L.cap, .115, .175); } else if (L.hat === 'hard') { this.ball(0, .27, 0, .16, 0xf2b90c, .12, .17); this.box(0, .26, .14, .22, .02, .1, 0xf2b90c); } else if (L.hat === 'wool') { this.box(0, .24, -.005, .25, .15, .265, L.cap, .8); this.ball(0, .41, 0, .045, 0xf0ece0); } else if (L.hat === 'chef') { this.drum(0, .28, 0, .125, .2, 0xf3f1ea, 1.15); } else { this.box(0, .275, -.005, .245, .085, .26, L.cap, .88); this.box(0, .272, .165, .2, .02, .12, L.cap); }
    if (!L.bald) { this.box(0, L.long ? .02 : .1, -.115, .238, L.long ? .3 : .2, .05, L.hair); if (L.long) for (const e of [-1, 1]) this.box(e * .117, .06, -.04, .025, .24, .15, L.hair); if (L.bun) this.ball(0, .27, -.17, .07, L.hair); if (L.tail) this.seg(0, .24, -.13, 0, .02, -.2, .06, L.hair); }
    this.pop(); this.pop();
    // arms, from the shoulder of the bent body to where the hands are
    const H = P.hands || REST.hands; for (let i = 0; i < 2; i++) { const e = i ? -1 : 1, x0 = e * .235, y0 = .5, sy = hy + y0 * ca, sz0 = y0 * sa, sx = x0 * ct + sz0 * st, sz = hz + sz0 * ct - x0 * st, h = H[i], k = this._bend(sx, sy, sz, h[0], h[1], h[2], .29, .27, -1, e * .35);
      this.seg(sx, sy, sz, k[0], k[1], k[2], .11, L.top, .12); this.seg(k[0], k[1], k[2], k[3], k[4], k[5], .085, L.sleeve ? L.top : L.skin, .09); this.ball(k[3], k[4], k[5], .05, L.glove || L.skin); }
    return this.pop();
  }
  /** joint between a and b for two bones; dir 1: bends ahead (knee), -1: back (elbow); out: sideways. [joint, end] */
  _bend(ax, ay, az, bx, by, bz, l1, l2, dir, out) {
    let dx = bx - ax, dy = by - ay, dz = bz - az, d = hypot(dx, dy, dz) || 1e-6; const R = (l1 + l2) * .998, r = min(d, R); dx /= d; dy /= d; dz /= d; const u = (l1 * l1 - l2 * l2 + r * r) / (2 * r), h = sqrt(max(0, l1 * l1 - u * u));
    let px = out, py = dir < 0 ? -.35 : .15, pz = dir; const k = px * dx + py * dy + pz * dz; px -= k * dx; py -= k * dy; pz -= k * dz; const n = hypot(px, py, pz) || 1, o = this._o ||= []; o[0] = ax + dx * u + px / n * h; o[1] = ay + dy * u + py / n * h; o[2] = az + dz * u + pz / n * h; o[3] = ax + dx * r; o[4] = ay + dy * r; o[5] = az + dz * r; return o;
  }

  // ---------- animals. q: walking phase (null: stands), graze 0 .. 1 head down
  beast(A, { q = null, graze = 0, look = 0, tail = 0, lie = 0, rear = 0, s = 1 } = {}) {
    this.push().size(A.s * s); const { l, w, h, leg, c, c2 = c } = A, far = this.lod, hip = lie ? leg * .22 : leg; this.dark(0, 0, w * .9, l * .72); if (rear) this.move(0, 0, -l * .4).rx(-rear).move(0, 0, l * .4);
    for (let i = 0; i < 4; i++) { const e = i & 1 ? 1 : -1, z = i < 2 ? l * .4 : -l * .4; if (lie) { this.seg(e * w * .42, hip * .7, z, e * w * .55, .04, z + (i < 2 ? .3 : .22) * l, A.lw, A.cl || c2); continue; } const a = q === null ? 0 : sin(q + (i === 1 || i === 2 ? PI : 0)) * .45, up = q === null ? 0 : max(0, cos(q + (i === 1 || i === 2 ? PI : 0))) * leg * .16, kz = z + sin(a) * leg * .4, fy = up, fz = z + sin(a) * leg * .9, bk = i < 2 ? 0 : -leg * .1;
      this.seg(e * w * .33, hip + h * .25, z, e * w * .33, leg * .52 + up * .5, kz + bk, A.lw * 1.5, c, A.lw * (i < 2 ? 1.6 : 2.2)); this.seg(e * w * .33, leg * .54 + up * .5, kz + bk, e * w * .33, fy, fz, A.lw, A.cl || c2); if (A.hoof && !far) this.box(e * w * .33, fy, fz, A.lw * 1.25, leg * .08, A.lw * 1.5, A.hoof); }
    this.box(0, hip + h * .32, 0, w, h * .68, l, c, .74, .95); this.box(0, hip, 0, w * .86, h * .34, l * .9, c); this.box(0, hip - h * .06, 0, w * .84, h * .2, l * .8, c2); if (A.spots) for (let i = 0; i < 5; i++) { const z = (i - 2) * l * .19; this.box((i & 1 ? 1 : -1) * w * .3, hip + h * (.3 + .13 * (i % 3)), z, w * .52, h * .42, l * .17, A.spots, .8); } if (A.hump) this.box(0, hip + h * .8, l * .3, w * .6, h * .3, l * .3, c, .7);
    if (A.rump) this.box(0, hip + h * .28, -l * .49, w * .62, h * .5, .03, A.rump); if (A.udder) this.box(0, hip - h * .2, -l * .22, w * .5, h * .25, l * .18, 0xd9a596); if (A.stripe) this.box(0, hip + h * .9, 0, w * .3, h * .12, l * .95, A.stripe);
    // neck and head
    const na = mix(A.neck, A.down ?? 2.1, graze), nl = A.nl, ny = hip + h * .74, nz = l * .44, hx = sin(look) * nl * .4, ey = ny + cos(na) * nl, ez = nz + sin(na) * nl; this.seg(0, ny - h * .12, nz - .04 * l, hx, ey, ez, A.nw, c, A.nw * 1.35, false, .8);
    this.push().move(hx, ey, ez).ry(look).rx(mix(A.nod || 0, 1.0, graze)); const H = A.head; this.box(0, -H[1] * .45, H[2] * .12, H[0], H[1], H[2] * .62, A.ch || c, .9); this.box(0, -H[1] * .42, H[2] * .6, H[0] * .62, H[1] * .62, H[2] * .55, A.snout || c, .85); this.box(0, -H[1] * .3, H[2] * .875, H[0] * .4, H[1] * .3, .02, A.nose || 0x1a1614);
    if (A.mask) for (const e of [-1, 1]) this.box(e * H[0] * .27, -H[1] * .2, H[2] * .3, H[0] * .2, H[1] * .78, H[2] * .64, A.mask); for (const e of [-1, 1]) { this.box(e * H[0] * .47, H[1] * .12, H[2] * .3, .02, H[1] * .2, H[1] * .2, 0x14100e); const E = A.ear; if (E) { this.push().move(e * H[0] * .38, H[1] * .45, -H[2] * .02).rz(-e * E[2]); this.box(0, 0, 0, E[0], E[1], E[0] * .4, A.cEar || c, .35); this.pop(); } }
    if (A.horn === 'cow') for (const e of [-1, 1]) { this.seg(e * H[0] * .4, H[1] * .45, 0, e * H[0] * .95, H[1] * .62, .02, .045, 0xe9dfc4); this.seg(e * H[0] * .95, H[1] * .62, .02, e * H[0] * 1.0, H[1] * 1.05, .06, .03, 0xd6c9a8); }
    if (A.horn === 'stag') for (const e of [-1, 1]) { this.seg(e * .05, H[1] * .4, 0, e * .22, H[1] * .4 + .34, -.1, .035, 0x7a5a38); this.seg(e * .22, H[1] * .4 + .34, -.1, e * .26, H[1] * .4 + .66, .04, .028, 0x8a6a44); this.seg(e * .1, H[1] * .4 + .1, -.03, e * .15, H[1] * .4 + .24, .14, .022, 0x8a6a44); this.seg(e * .2, H[1] * .4 + .3, -.08, e * .3, H[1] * .4 + .42, .14, .022, 0x8a6a44); this.seg(e * .25, H[1] * .4 + .55, 0, e * .38, H[1] * .4 + .7, -.06, .02, 0x8a6a44); }
    if (A.horn === 'roe') for (const e of [-1, 1]) { this.seg(e * .04, H[1] * .4, 0, e * .07, H[1] * .4 + .2, -.01, .02, 0x6a4a2c); this.seg(e * .06, H[1] * .4 + .11, 0, e * .07, H[1] * .4 + .17, .07, .014, 0x6a4a2c); }
    if (A.horn === 'ibex') for (const e of [-1, 1]) { let y = H[1] * .4, z = 0; for (let i = 0; i < 6; i++) { const a = i * .33 - .1, y2 = y + cos(a) * .14, z2 = z - sin(a) * .14; this.seg(e * (.045 + i * .022), y, z, e * (.067 + i * .022), y2, z2, .055 - i * .005, 0x5b4c3a, .075 - i * .006); y = y2; z = z2; } }
    if (A.horn === 'hook') for (const e of [-1, 1]) { this.seg(e * .04, H[1] * .4, 0, e * .055, H[1] * .4 + .17, .0, .02, 0x15120f); this.seg(e * .055, H[1] * .4 + .17, 0, e * .055, H[1] * .4 + .15, -.07, .017, 0x15120f); }
    if (A.horn === 'goat') for (const e of [-1, 1]) this.seg(e * .05, H[1] * .4, 0, e * .1, H[1] * .4 + .2, -.16, .03, 0x6b5a44); if (A.beard) this.box(0, -H[1] * .85, H[2] * .55, .05, .16, .04, A.beard); if (A.mane) this.box(0, H[1] * .3, -H[2] * .1, .06, H[1] * .5, H[2] * .5, A.mane); this.pop();
    if (A.mane) this.seg(0, ny + h * .1, nz - .12 * l, hx, ey + .05, ez - .09, .07, A.mane, .12); if (A.bell) { this.box(0, mix(ny - .1, ey, .35) - .22, mix(nz, ez, .42) + .02, .15, .19, .12, A.bell, .75); }
    const T = A.tail; if (T) { this.push().move(0, hip + h * .84, -l * .48).rx(T[2] + PI).rz(sin(tail) * .35); this.box(0, 0, 0, T[0], T[1], T[0], A.ct || c, T[3] || 1); if (T[4]) this.box(0, T[1] * .92, 0, T[0] * .9, T[1] * .22, T[0] * .9, T[4], .6); this.pop(); }
    return this.pop();
  }
  /** a sitting cat; lick 0 .. 1: washes a paw */
  sitcat(A, { look = 0, nod = 0, lick = 0, tail = 0, s = 1 } = {}) {
    this.push().size(A.s * s); const c = A.c, c2 = A.c2 ?? c, cl = A.cl ?? c2; this.dark(0, 0, .11, .17, .8); this.ball(0, .1, -.09, .095, c, .1, .11); this.seg(0, .09, -.06, 0, .29, .05, .105, c, .15, false, .85); this.box(0, .13, .085, .07, .13, .03, c2, .8);
    for (const e of [-1, 1]) { this.ball(e * .065, .06, -.03, .045, c, .06, .075); this.box(e * .06, 0, .06, .036, .025, .07, cl); if (e > 0 && lick > .05) { this.seg(.045, .2, .08, .045, mix(.02, .27, lick), .1 + lick * .07, .032, c); this.box(.045, mix(0, .27, lick), .12 + lick * .05, .036, .035, .04, cl); } else { this.seg(e * .04, .2, .075, e * .04, .02, .1, .032, c); this.box(e * .04, 0, .11, .036, .025, .055, cl); } }
    const w = sin(tail) * .05; this.seg(.02, .03, -.18, .16, .03, -.12, .036, A.ct ?? c); this.seg(.16, .03, -.12, .17 + w, .035 + abs(w) * .4, .06, .034, A.tip ?? A.ct ?? c);
    this.push().move(0, .32, .07).ry(look).rx(nod + lick * .5); this.box(0, -.045, .03, .125, .11, .11, A.ch ?? c, .86); this.box(0, -.04, .09, .07, .05, .045, A.snout ?? c2, .85); this.box(0, -.008, .115, .02, .014, .01, 0xb87a72); for (const e of [-1, 1]) { this.box(e * .034, .012, .081, .024, .024, .012, A.eye ?? 0x9cb040); if (!this.lod) this.box(e * .034, .012, .088, .009, .024, .008, 0x0c0a08); this.box(e * .042, .058, .02, .046, .06, .022, A.cEar ?? c, .3); } this.pop(); return this.pop();
  }
  /** birds. q: walking phase; fly: wing beat phase; swim; peck 0 .. 1 */
  bird(B, { q = null, fly = null, swim = 0, peck = 0, look = 0, s = 1 } = {}) {
    this.push().size(B.s * s); const L = swim || fly !== null ? 0 : B.leg, l = B.l, w = B.w || l * .5, h = B.h || l * .45; if (fly === null && !swim) this.dark(0, 0, w * .8, l * .7, .5);
    if (L) for (const e of [-1, 1]) { const a = q === null ? 0 : sin(q + (e > 0 ? PI : 0)) * L * .4; this.seg(e * w * .22, L, 0, e * w * .22, .01, a, L > .3 ? .022 : .014, B.legs); this.box(e * w * .22, 0, a + .03, .05, .012, .09, B.legs); }
    this.push().move(0, L + (swim ? -h * .25 : 0), 0); if (swim) { this.ball(0, h * .42, 0, w * .56, B.c, h * .62, l * .56); this.seg(0, h * .5, -l * .35, 0, h * .85, -l * .72, w * .6, B.ct || B.c, h * .4, false, .4); } else this.box(0, 0, 0, w, h, l, B.c, .8, .9); if (!swim) this.box(0, h * .35, -l * .62, w * .55, h * .45, l * .35, B.ct || B.c, .7);
    if (fly !== null) { const a = sin(fly) * .75; for (const e of [-1, 1]) { this.push().move(e * w * .4, h * .85, 0).rz(-e * a); this.box(e * B.span * .25, 0, 0, B.span * .5, .02, l * .55, B.cw || B.c); this.move(e * B.span * .5, 0, 0).rz(e * a * .6); this.box(e * B.span * .22, 0, -.03 * l, B.span * .46, .018, l * .42, B.tip || B.cw || B.c); this.pop(); } }
    else for (const e of [-1, 1]) this.box(e * w * (swim ? .42 : .46), h * (swim ? .4 : .28), -l * .1, w * (swim ? .3 : .12), h * .6, l * .8, B.cw || B.c, .7);
    const n = B.nl, a = mix(B.neck, 2.2, peck), y = h * .75, z = l * .42, ey = y + cos(a) * n, ez = z + sin(a) * n; if (B.curve && peck < .2) { this.seg(0, y - .05, z, 0, y + n * .45, z + n * .42, B.nw, B.cn || B.c); this.seg(0, y + n * .45, z + n * .42, 0, ey, z + n * .22, B.nw * .9, B.cn || B.c); this.push().move(0, ey, z + n * .22); } else { this.seg(0, y - h * .2, z - .03, 0, ey, ez, B.nw, B.cn || B.c); this.push().move(0, ey, ez); }
    this.ry(look).rx(peck * .9); const r = B.hr; this.ball(0, 0, 0, r, B.ch || B.c, r, r * 1.15); this.seg(0, -r * .1, r * .9, 0, -r * .3, r * .9 + B.bill, r * .55, B.cb, r * .4, false, .4); if (!this.lod) for (const e of [-1, 1]) this.ball(e * r * .85, r * .2, r * .45, r * .18, 0x0c0a08); if (B.comb) this.box(0, r * .7, 0, r * .3, r * .8, r * 1.4, B.comb); this.pop(); this.pop(); return this.pop();
  }
}
const REST = { feet: [[.1, 0, 0], [-.1, 0, 0]], hands: [[.29, .84, .03], [-.29, .84, .03]] };

// ---------- looks of people
const TOP = [0xf3f1ea, 0x2d5fa0, 0xc7352b, 0x3e5a47, 0xe5b21e, 0x23262d, 0x9db7cf, 0x7a3550, 0xd97b3a, 0x5d8a5a, 0x8e9499, 0xe8d3b0, 0x44709b, 0xb9485f, 0x6fb0a2], LEG = [0x2c3f60, 0x23242a, 0x6b6147, 0x4b4f57, 0x34496b, 0x8d8468, 0x5b4636], SKIN = [0xe6bd9c, 0xe0b08c, 0xd9a37c, 0xe9c4a6, 0xefcbb0, 0xb97f56, 0x7a4b30, 0xc99468, 0xe4b795], HAIR = [0x2a1a12, 0x5a3820, 0x8a5e34, 0xc99a4c, 0x141210, 0x3a2718, 0x6d3a20, 0xb98b4a], CAP = [0xc7352b, 0x2d5fa0, 0x2c6b4c, 0x23262d, 0xe8e2d0, 0xe5b21e];
const of = (a, r) => a[floor(r() * a.length)];
/** a person by chance; o overrides: child, old, long, hat … */
export function person(r, o = {}) {
  const w = o.long ?? r() < .5, c = o.child, L = { h: c ? 1.02 + r() * .22 : (w ? 1.6 : 1.7) + r() * .16, top: of(TOP, r), leg: of(LEG, r), skin: of(SKIN, r), hair: o.old ? 0xc9c6c0 : of(HAIR, r), shoe: of([0x23201e, 0x5a4636, 0xe6e4de, 0x3a4652], r), cap: of(CAP, r), bag: of([0x2c6b4c, 0x6a3d22, 0x23262d, 0xc7352b, 0x2d5fa0], r), long: w, short: r() < .3, sleeve: r() < .5, beard: !w && !c && r() < .28, bald: !w && !c && r() < .12, bun: w && !c && r() < .3, tail: w && r() < .35, hat: null, skirt: w && r() < .22 };
  if (L.bald && c) L.bald = false; Object.assign(L, o); if (L.vest || L.hat === 'hard') { L.skirt = false; if (L.leg === 0xe0661c || L.hat === 'hard') L.short = false; } if (L.skirt) L.short = false; return L;
}
export const kid = (r, o = {}) => person(r, { child: 1, h: 1.0 + r() * .3, bald: false, beard: false, ...o });
/** walking: q phase (2 pi = two steps), k stride 0 .. 1.6 (1 walk, 1.5 run) */
export function gait(q, k = 1, hands) {
  const a = .3 * k, run = k > 1.25, F = [0, PI].map((d, i) => { const p = q + d, s = sin(p), up = max(0, cos(p)); return [(i ? -1 : 1) * .09, up * (run ? .3 : .13) * min(1, k), s * a + (run && cos(p) > 0 ? -.05 : 0)]; }), y = .88 - .035 * k * (1 - abs(cos(q))) + (run ? .03 * abs(cos(q)) : 0), sw = .24 * k;
  return { hip: [y, 0], lean: run ? .16 : .03, feet: F, toe: [0, PI].map((d) => clamp(-sin(q + d) * .35, 0, .4)), hands: hands || (run ? [[.25, 1.12, .2 - sin(q) * .2], [-.25, 1.12, .2 + sin(q) * .2]] : [[.28, .86, .04 - sin(q) * sw], [-.28, .86, .04 + sin(q) * sw]]) };
}
/** speed (m/s) -> phase after t seconds */
export const steps = (dist, k = 1, h = 1.75) => dist / (.6 * k * h / 1.75) * PI / 1;
/** sitting on something of height y (of the scene), hands h */
export const sit = (y = .45, hands, o = {}) => ({ hip: [y + .1, 0], lean: o.lean || 0, feet: o.feet || [[.11, 0, .42], [-.11, 0, .42]], hands: hands || [[.17, y + .2, .34], [-.17, y + .2, .34]], look: o.look, air: o.air });
export const kneel = (hands, o = {}) => ({ hip: [.5, -.05], lean: o.lean ?? .55, feet: [[.12, 0, .22], [-.12, .02, -.38]], toe: [0, 1.2], hands: hands || [[.12, .25, .5], [-.12, .25, .5]], look: o.look });

// ---------- animals (metres)
export const A = {
  cow: { s: 1, l: 1.75, w: .62, h: .78, leg: .72, lw: .11, c: 0x8a5a3a, c2: 0xb99a7c, cl: 0x6e4a30, neck: 1.15, nl: .55, nw: .3, head: [.27, .3, .5], ch: 0x7a4e32, snout: 0xd8c4ae, nose: 0x2a2220, ear: [.12, .2, 1.45], horn: 'cow', tail: [.05, .85, .12, .8, 0x4a3020], hoof: 0x2a2420, udder: 1, bell: 0xb8923c, down: 2.35 },
  roe: { s: 1, l: .8, w: .25, h: .3, leg: .5, lw: .035, c: 0xa5673a, c2: 0xb98556, neck: .45, nl: .38, nw: .11, head: [.11, .13, .24], snout: 0x8a5a36, ear: [.07, .17, .6], tail: [.05, .05, .3], rump: 0xf0e6d6, hoof: 0x1a1614, down: 2.4 },
  stag: { s: 1, l: 1.35, w: .42, h: .52, leg: .78, lw: .06, c: 0x8a5532, c2: 0x9a6a44, neck: .6, nl: .6, nw: .22, head: [.17, .19, .4], snout: 0x6e4528, ear: [.08, .2, 1.0], horn: 'stag', tail: [.07, .14, .3], rump: 0xd9b98c, hoof: 0x1a1614, down: 2.35 },
  fox: { s: 1, l: .55, w: .18, h: .19, leg: .22, lw: .035, c: 0xc4622a, c2: 0xe8ddcc, cl: 0x2a1a14, neck: .95, nl: .14, nw: .12, head: [.14, .13, .2], snout: 0xe6d8c4, ear: [.06, .1, .2], cEar: 0x2a1a14, tail: [.11, .42, .95, 1.1, 0xf2ece0], down: 2.0 },
  badger: { s: 1, l: .62, w: .3, h: .24, leg: .13, lw: .06, c: 0x7a7872, c2: 0x26221f, cl: 0x1d1a18, neck: 1.4, nl: .12, nw: .16, head: [.15, .14, .26], ch: 0xeae6dc, snout: 0xeae6dc, mask: 0x1d1a18, ear: [.04, .04, .4], tail: [.07, .14, .7], down: 1.9 },
  boar: { s: 1, l: 1.05, w: .38, h: .5, leg: .32, lw: .07, c: 0x3e342c, c2: 0x342b25, neck: 1.45, nl: .2, nw: .3, head: [.22, .27, .46], snout: 0x3a302a, ear: [.09, .14, .3], tail: [.03, .24, .4], hump: 1, stripe: 0x231c18, down: 1.95 },
  dog: { s: 1, l: .55, w: .19, h: .22, leg: .3, lw: .045, c: 0xb98a52, neck: .65, nl: .2, nw: .12, head: [.15, .15, .2], ear: [.07, .12, 2.5], tail: [.05, .28, 2.2], down: 2.2 },
  cat: { s: 1.1, l: .34, w: .12, h: .13, leg: .15, lw: .032, c: 0x8d8478, neck: .8, nl: .08, nw: .085, head: [.12, .11, .11], ear: [.05, .06, .12], tail: [.035, .28, 2.75, 1], nose: 0xb87a72, down: 2.2 },
  bear: { s: 1, l: 1.4, w: .62, h: .62, leg: .48, lw: .17, c: 0x7a5536, c2: 0x63432a, cl: 0x3e2a1e, neck: 1.2, nl: .3, nw: .42, head: [.34, .33, .38], ch: 0x8a6442, snout: 0xa98560, ear: [.12, .1, .35], cEar: 0x3e2a1c, tail: [.09, .1, .8], hump: 1, down: 2.0 },
  horse: { s: 1, l: 1.5, w: .46, h: .6, leg: .88, lw: .085, c: 0x6a3f24, c2: 0x5a341e, cl: 0x2a1c14, neck: .75, nl: .72, nw: .24, head: [.2, .24, .52], ear: [.06, .13, .15], tail: [.12, .72, .1, .8], ct: 0x1f1612, mane: 0x1f1612, hoof: 0x1a1614, nod: .55, down: 2.35 },
  sheep: { s: 1, l: .88, w: .42, h: .44, leg: .36, lw: .055, c: 0xe9e3d4, c2: 0xddd5c4, cl: 0x2a2422, neck: .9, nl: .2, nw: .2, head: [.14, .17, .28], ch: 0x2a2422, snout: 0x2a2422, ear: [.05, .13, 1.7], cEar: 0x2a2422, tail: [.07, .18, .1], down: 2.25 },
  goat: { s: 1, l: .82, w: .27, h: .36, leg: .44, lw: .045, c: 0xf0ece2, c2: 0xe4dfd2, neck: .6, nl: .3, nw: .13, head: [.13, .15, .26], ear: [.05, .13, 1.7], horn: 'goat', beard: 0xd9d2c2, tail: [.05, .12, 2.4], hoof: 0x2a2420, down: 2.3 },
  ibex: { s: 1, l: 1.15, w: .42, h: .48, leg: .5, lw: .075, c: 0x7c6650, c2: 0x5e4a38, cl: 0x3c2e24, neck: .75, nl: .34, nw: .22, head: [.17, .19, .32], ear: [.05, .12, 1.4], horn: 'ibex', beard: 0x3c2e24, tail: [.05, .12, 1.2], hoof: 0x1a1614, down: 2.3 },
  chamois: { s: 1, l: .95, w: .29, h: .36, leg: .5, lw: .05, c: 0x9a6f45, c2: 0x7a5636, cl: 0x2c2018, neck: .55, nl: .34, nw: .13, head: [.13, .15, .26], ch: 0xe0cba4, snout: 0xe0cba4, mask: 0x3a281c, ear: [.05, .13, .45], horn: 'hook', stripe: 0x3a281c, tail: [.04, .08, .8], hoof: 0x1a1614, down: 2.3 },
  marmot: { s: 1, l: .4, w: .19, h: .17, leg: .09, lw: .04, c: 0x8c6d48, c2: 0xb98f5c, neck: 1.0, nl: .09, nw: .13, head: [.12, .12, .15], snout: 0xcbb89a, ear: [.03, .03, .4], tail: [.06, .16, .9], ct: 0x3c2c20, down: 1.9 },
  hare: { s: 1, l: .4, w: .15, h: .17, leg: .13, lw: .035, c: 0x9a7a55, c2: 0xcdb89a, neck: .6, nl: .1, nw: .09, head: [.09, .1, .13], ear: [.045, .15, .12], tail: [.05, .05, .9], ct: 0xefe8da, down: 2.0 },
  squirrel: { s: 1, l: .2, w: .08, h: .09, leg: .06, lw: .02, c: 0x9a4520, c2: 0xefe6d6, neck: .6, nl: .05, nw: .05, head: [.06, .06, .08], ear: [.02, .045, .15], tail: [.07, .22, 2.8, 1.3], down: 2.0 },
  hedgehog: { s: 1, l: .22, w: .15, h: .11, leg: .03, lw: .02, c: 0x6a5642, c2: 0xcbb592, neck: 1.5, nl: .03, nw: .07, head: [.07, .06, .11], ch: 0xcbb592, snout: 0xcbb592, ear: [.02, .02, .5], down: 1.9 },
  pig: { s: 1, l: 1.1, w: .42, h: .46, leg: .28, lw: .08, c: 0xe0a896, c2: 0xd69c8a, neck: 1.35, nl: .16, nw: .3, head: [.24, .25, .32], snout: 0xe6b4a2, nose: 0xc98a7a, ear: [.1, .14, 1.0], tail: [.03, .14, 1.8], down: 2.0 },
};
export const B = {
  duck: { s: 1, l: .32, w: .18, h: .14, leg: .07, legs: 0xe07a1c, c: 0x9a9288, cw: 0x7d766e, ct: 0x2a2826, neck: .5, nl: .13, nw: .06, cn: 0x3a2a22, ch: 0x1f5a3c, cb: 0xd9b62c, hr: .05, bill: .055, span: .42 },
  hen: { s: 1, l: .32, w: .18, h: .14, leg: .07, legs: 0xe07a1c, c: 0x8a6c4c, neck: .5, nl: .12, nw: .055, cb: 0xb98a3c, hr: .046, bill: .05, span: .42 },
  duckling: { s: .45, l: .28, w: .2, h: .18, leg: .05, legs: 0x4a3a2a, c: 0xb8964a, cw: 0x5e4a30, ch: 0x8a6c38, neck: .5, nl: .1, nw: .07, cb: 0x4a3a2a, hr: .07, bill: .04, span: .2 },
  swan: { s: 1, l: .8, w: .38, h: .32, leg: .16, legs: 0x26221f, c: 0xf6f5f0, neck: .1, nl: .68, nw: .08, curve: 1, cb: 0xe2691c, hr: .075, bill: .12, span: 1.15 },
  heron: { s: 1, l: .5, w: .2, h: .2, leg: .5, legs: 0x8a7a4a, c: 0x8d9aa5, cw: 0x7a8894, tip: 0x2c3036, neck: .15, nl: .46, nw: .045, curve: 1, cn: 0xe4e6e6, ch: 0xe4e6e6, cb: 0xe0a52c, hr: .05, bill: .15, span: .92 },
  stork: { s: 1, l: .55, w: .24, h: .24, leg: .55, legs: 0xd2371f, c: 0xf3f1ea, cw: 0x1d1c1e, tip: 0x1d1c1e, neck: .45, nl: .42, nw: .06, cb: 0xd2371f, hr: .06, bill: .2, span: 1.05 },
  chicken: { s: 1, l: .3, w: .19, h: .19, leg: .14, legs: 0xe0a52c, c: 0xa5562c, ct: 0x3a2018, neck: .45, nl: .13, nw: .07, cb: 0xe0a52c, hr: .045, bill: .035, comb: 0xd2261c, span: .3 },
  crow: { s: 1, l: .3, w: .14, h: .13, leg: .1, legs: 0x17171a, c: 0x17171a, neck: .6, nl: .08, nw: .07, cb: 0x26262a, hr: .045, bill: .055, span: .46 },
  gull: { s: 1, l: .3, w: .14, h: .12, leg: .1, legs: 0xb5301e, c: 0xf3f3ef, cw: 0xa9b2ba, tip: 0x2a2c30, neck: .7, nl: .08, nw: .06, cb: 0xb5301e, hr: .045, bill: .045, span: .5 },
  kite: { s: 1, l: .5, w: .16, h: .14, leg: .08, legs: 0xd9b62c, c: 0x8a4a26, cw: 0x7a4426, tip: 0x26201c, ct: 0xb5602c, neck: 1.1, nl: .1, nw: .09, ch: 0xc9c2b4, cb: 0xd9b62c, hr: .05, bill: .04, span: .82 },
};
export { clamp, mix };
