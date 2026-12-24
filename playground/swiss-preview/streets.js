// Streets, railways, bridges and tunnel mouths wherever the terrain is fine enough, on the surface that also shaped the ground
// (roadline.js). Squares of 400 m, one draw call each; asphalt, markings, ballast and rails are painted by the shader.
// Where the detailed road tiles of roads.js exist (around Grindelwald) nothing is drawn here.
import * as THREE from 'three';
import { U as SU, CURV_VERT, ATMOS, SHADOW, RELIEF } from './shaders.js?v=c1226i';
import { E0, N0 } from './geo.js?v=c1226i';
import { HAS, covered } from './datahost.js?v=c1226i';
import { near, level, HIT, lanes, netsFor, net, index, cellOf, ownBridge } from './roadline.js?v=c1226i';
const C = 400, FAR = 3200, LIFT = { 0: .02, 1: .018, 2: .01, 5: .006, 3: 0, 8: .035, 9: .035, 11: .035, 10: .03 };

/** the older detailed streets of roads.js lie 5 cm above the shaped ground, not 12 */
const LN = {};
export const sunk = (x, z) => (covered(Math.floor((x + E0) / 1000), Math.floor((N0 - z) / 1000), HAS.roads) ? -0.07 : 0);

function material() {
  return new THREE.ShaderMaterial({
    uniforms: { ...SU, uFar: { value: FAR } }, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
${CURV_VERT}
attribute vec4 aR; attribute vec2 aK;   // aR: metres along, metres across, half width, lift; aK: kind (20 concrete, 21 black), 1 = on a road
varying vec3 vW, vN; varying vec3 vR; flat varying vec2 vK;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; vN = normal; vR = aR.xyz; vK = aK;
  gl_Position = projectionMatrix * eyeOf(curved(wp));
  float d = length(cameraPosition - wp.xyz), pull = aK.x > 19.0 ? 0.0 : (min(7.0, 0.0035 * d) + aR.w * 0.02 * d) * smoothstep(20.0, 120.0, d);   // nearer in depth only: far away the ground is coarser than the street
  gl_Position.z += projectionMatrix[3][2] * (d / max(1.0, d - pull) - 1.0);
}`,
    fragmentShader: /* glsl */`
uniform vec3 uCamPos; uniform float uFar;
varying vec3 vW, vN; varying vec3 vR; flat varying vec2 vK;
${ATMOS}
${SHADOW}
${RELIEF}
float h21(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
// how much of the pixel a line covers: |x| < h, pixel size w
float bar(float x, float h, float w) { return clamp((h - abs(x)) / w + 0.5, 0.0, 1.0) * min(1.0, 2.0 * h / w); }
float dash(float s, float on, float per, float w) { float k = abs(fract(s / per) * per - on * 0.5), a = clamp((on * 0.5 - k) / w + 0.5, 0.0, 1.0); return mix(a, on / per, smoothstep(per * 0.3, per, w)); }
void main() {
  float d = length(vW - uCamPos); if (smoothstep(uFar * 0.8, uFar, d) > h21(gl_FragCoord.xy)) discard;
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
  float s = vR.x, t = vR.y, hw = vR.z, k = vK.x, wt = max(fwidth(t), 1e-4), ws = max(fwidth(s), 1e-4), px = max(wt, ws), near = 1.0 - smoothstep(0.02, 0.12, px);
  vec3 c; float blot = vn(vW.xz * 0.11) * 0.6 + vn(vW.xz * 0.53) * 0.4;
  if (k > 20.5) c = vec3(0.004);
  else if (k > 19.5) c = vec3(0.30, 0.295, 0.28) * (0.8 + 0.3 * blot);
  else if (k > 7.5) {
    float tw = (k < 8.5 ? hw > 3.5 : hw > 2.5) ? 1.0 : 0.0, x = tw > 0.5 ? abs(t) - (k > 9.5 && k < 10.5 ? 1.55 : 1.9) : t, g = k < 8.5 ? 0.75 : 0.53;
    float rail = bar(abs(x) - g, 0.04, wt), steel = 0.24;
    if (vK.y > 0.5 || (k > 9.5 && k < 10.5)) { if (vK.y > 0.5 && rail < 0.3) discard; c = mix(vec3(0.075, 0.075, 0.078) * (0.85 + 0.3 * blot), vec3(steel) * 0.7, rail); }
    else {
      float grain = mix(0.5, h21(floor(vW.xz * 22.0)), near), sl = dash(s, 0.26, 0.6, ws) * step(abs(x), g + 0.55);
      c = vec3(0.155, 0.14, 0.125) * (0.6 + 0.8 * grain) * (0.8 + 0.4 * blot); c = mix(c, vec3(0.2, 0.19, 0.175) * (0.85 + 0.3 * grain), sl * 0.75); c = mix(c, vec3(steel, steel * 0.97, steel * 0.93), rail);
    }
  } else {
    float grain = mix(0.5, h21(floor(vW.xz * 45.0)), near), lane = k > 2.5 && k < 4.0 ? 0.0 : 1.0;
    c = vec3(0.082, 0.083, 0.087) * (0.85 + 0.3 * grain) * (0.82 + 0.36 * blot);
    float edge = hw - abs(t); c = mix(c, vec3(0.1, 0.092, 0.075), 0.6 * (1.0 - smoothstep(0.0, 0.35 + 0.3 * vn(vW.xz * 1.7), edge)));
    float lc = k < 0.5 ? abs(abs(t) - 1.85) - 0.0 : abs(abs(t) - hw * 0.5), tr = exp(-pow((abs(lc) - 0.78) * 3.2, 2.0)); c *= 1.0 - 0.13 * tr * (k < 0.5 ? step(abs(t), 3.8) : lane);
    float seam = bar(vn(vec2(s * 0.13, floor(s / 90.0) * 7.0)) * 0.5 - 0.25 + t - 0.15, 0.02, wt) * near; c *= 1.0 - 0.45 * seam;
    // the edge is broken, not cut: the outer hand's breadth and the slope beyond it are gravel, earth and grass
    float rag = edge - 0.16 * vn(vW.xz * 4.0) - 0.07 * vn(vW.xz * 17.0) * near; if (k < 7.0) { vec3 vg = mix(vec3(0.15, 0.135, 0.11) * (0.55 + 0.9 * grain), vec3(0.07, 0.095, 0.03), smoothstep(0.35, 0.65, vn(vW.xz * 2.3))); c = mix(vg, c, smoothstep(-0.015 - px, 0.015 + px, rag)); }
    float m = 0.0, wear = 0.75 + 0.25 * vn(vW.xz * 6.0);
    // guide lines between the lanes: none with one lane, in the middle with two or four, beside it with three
    float nl = floor(vK.y + 0.5), lw = k < 0.5 ? 3.75 : 2.0 * hw / max(nl, 1.0), g0 = nl < 1.5 ? 99.0 : mod(nl, 2.0) > 0.5 ? abs(t) - lw * 0.5 : nl > 3.5 ? min(abs(t), abs(abs(t) - lw)) : t;
    if (k < 0.5) m = max(bar(abs(t) - min(hw - 0.3, 1.875 * nl), 0.1, wt), hw > 6.0 ? bar(abs(t) - 0.4, 0.1, wt) : bar(g0, 0.075, wt) * dash(s, 6.0, 18.0, ws));
    else if (k < 1.5) m = max(bar(edge - 0.35, 0.075, wt) * step(4.4, hw), bar(g0, 0.075, wt) * dash(s, 6.0, 12.0, ws));
    else if (k < 2.5) m = bar(g0, 0.06, wt) * dash(s, 3.0, 9.0, ws);
    else if (k > 4.5) m = bar(edge - 0.35, 0.075, wt);
    c = mix(c, vec3(0.62, 0.62, 0.59), m * wear * 0.9); c = mix(c, c * 1.5 + 0.055, smoothstep(120.0, 700.0, d));   // seen flat and from afar asphalt is pale grey, and streets read as a net
  }
  float sh = terrainShadow(vW, vec3(0.0, 1.0, 0.0));
  gl_FragColor = vec4(aerial(c * reliefLight(n, sh, 1.0) * PHOTO_GAIN, vW, uCamPos), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
}

class Mesh3 {
  constructor() { this.P = []; this.N = []; this.R = []; this.K = []; this.I = []; this.n = 0; }
  v(x, y, z, nx, ny, nz, s, t, hw, lift, kind, on) { this.P.push(x, y, z); this.N.push(nx, ny, nz); this.R.push(s, t, hw, lift); this.K.push(kind, on); return this.n++; }
  quad(a, b, c, d, n, kind = 20) { const i = this.n; for (const p of [a, b, c, d]) this.v(p[0], p[1], p[2], n[0], n[1], n[2], 0, 0, 1, 0, kind, 0); this.I.push(i, i + 1, i + 2, i, i + 2, i + 3); }
  // box standing at x, z: along (ux, uz) half a, across half b
  post(x, z, ux, uz, a, b, y0, y1, kind) { const q = [[-a, -b], [a, -b], [a, b], [-a, b]].map(([p, r]) => [x + ux * p - uz * r, z + uz * p + ux * r]); for (let i = 0; i < 4; i++) { const p = q[i], r = q[(i + 1) % 4], nx = r[1] - p[1], nz = p[0] - r[0], l = Math.hypot(nx, nz) || 1; this.quad([p[0], y0, p[1]], [r[0], y0, r[1]], [r[0], y1, r[1]], [p[0], y1, p[1]], [nx / l, 0, nz / l], kind); } this.quad(...q.map((p) => [p[0], y1, p[1]]), [0, 1, 0], kind); }
}

export class Streets {
  constructor(scene, terrain) { this.terrain = terrain; this.group = new THREE.Group(); this.group.name = 'streets'; scene.add(this.group); this.mat = material(); this.chunks = new Map(); this.nets = []; this.key = ''; this.t = 0; this.job = []; this.stats = { chunks: 0, tris: 0, ms: 0 }; index().then((T) => { this.T = T; }).catch(() => {}); }
  setVisible(v) { this.group.visible = v; }
  /** road surface under x, z next to height y, or null */
  height(x, z, y) { const h = this.nets.length ? level(near(this.nets, x, z), y, 0.3) : null; return h == null ? h : h + sunk(x, z); }
  /** the right-hand lane of the nearest street within reach (14 m past its edge), driving as near to yaw as possible: { x, y, z, yaw, d } or null */
  lane(x, z, yaw = 0) {
    if (!this.nets.length) return null; let b = null; const c = near(this.nets, x, z); for (let q = 0; q < c; q++) { const h = HIT[q]; if (h.kind > 7 || h.f & 1 || (b && h.d - h.hw > b.d - b.hw)) continue; b = { ...h }; } if (!b) return null;
    const { X, Z, one, L } = b.net, i = b.i, l = Math.hypot(X[i + 1] - X[i], Z[i + 1] - Z[i]) || 1; let ux = (X[i + 1] - X[i]) / l, uz = (Z[i + 1] - Z[i]) / l; if (!one[L[i]] && -Math.sin(yaw) * ux - Math.cos(yaw) * uz < 0) { ux = -ux; uz = -uz; }
    const o = lanes(b.kind, one[L[i]], b.hw, b.net.Q[i], {}).r; return { x: X[i] + (X[i + 1] - X[i]) * b.t - uz * o, z: Z[i] + (Z[i + 1] - Z[i]) * b.t + ux * o, y: b.y, yaw: Math.atan2(-ux, -uz), d: b.d, hw: b.hw };
  }
  /** is there a street or railway on the ground here? (grass, props) */
  on(x, z, m = 0.4) { if (!this.nets.length) return false; const c = near(this.nets, x, z); for (let q = 0; q < c; q++) { const h = HIT[q]; if (h.f === 0 && h.d < h.hw + m && !(h.over > 1)) return true; } return false; }
  fine(x, z) { const c = this.chunks.get(`${Math.floor(x / C)},${Math.floor(z / C)}`); return !!c?.ok; }
  _nets(c) {
    const K = new Set(); for (const dx of [-FAR, 0, FAR]) for (const dz of [-FAR, 0, FAR]) for (const k of this.T[cellOf(c.x + dx, c.z + dz)] || []) K.add(k); const L = [], key = []; for (const k of K) { const n = net(k); if (n.net) { L.push(n.net); key.push(k); } }
    const s = key.join(); if (s !== this.key) { this.key = s; this.nets = L; for (const n of L) if (!n.runs) this._runs(n); } this.all = L.length === K.size;
  }
  _runs(n) {   // pieces of lines per square
    n.runs = new Map(); for (let l = 0; l < n.n; l++) { let k0 = null, a = n.S[l]; const e = n.S[l + 1] - 1; for (let i = n.S[l]; i <= e; i++) { const k = i < e ? `${Math.floor((n.X[i] + n.X[i + 1]) / 2 / C)},${Math.floor((n.Z[i] + n.Z[i + 1]) / 2 / C)}` : null; if (k !== k0) { if (k0) { const q = n.runs.get(k0) || []; q.push(l, a, i); n.runs.set(k0, q); } a = i; k0 = k; } } }
  }
  _build(ch) {
    const M = new Mesh3(), [cx, cz] = ch.c, ox = (cx + .5) * C, oz = (cz + .5) * C, runs = []; for (const n of this.nets) { const q = n.runs.get(ch.k); if (q) for (let i = 0; i < q.length; i += 3) runs.push([n, q[i], q[i + 1], q[i + 2]]); }
    const ord = { 3: 0, 5: 1, 2: 2, 1: 3, 0: 4 }; runs.sort((a, b) => (ord[a[0].kind[a[1]]] ?? 5) - (ord[b[0].kind[b[1]]] ?? 5));
    for (const [n, l, a, b] of runs) this._ribbon(M, n, l, a, b, ox, oz);
    if (!M.n) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(M.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(M.N, 3)); g.setAttribute('aR', new THREE.Float32BufferAttribute(M.R, 4)); g.setAttribute('aK', new THREE.Float32BufferAttribute(M.K, 2)); g.setIndex(M.I); g.computeBoundingSphere(); g.boundingSphere.radius += 10;
    const m = new THREE.Mesh(g, this.mat); m.position.set(ox, 0, oz); m.updateMatrix(); m.matrixAutoUpdate = false; m.tris = M.I.length / 3; return m;
  }
  _ribbon(M, n, l, a, b, ox, oz) {
    const { X, Y, Z, F, S } = n, kind = n.kind[l], hw = n.hw[l], lift = LIFT[kind] ?? 0, rail = kind > 7, s0 = S[l], s1 = S[l + 1] - 1; let run = 0; if (!n.D) { n.D = new Float32Array(X.length); for (let q = 0; q < n.n; q++) for (let i = n.S[q] + 1; i < n.S[q + 1]; i++) n.D[i] = n.D[i - 1] + Math.hypot(X[i] - X[i - 1], Z[i] - Z[i - 1]); }
    const dir = (i) => { const p = Math.max(s0, i - 1), q = Math.min(s1, i + 1), dx = X[q] - X[p], dz = Z[q] - Z[p], L = Math.hypot(dx, dz) || 1; return [dx / L, dz / L, (Y[q] - Y[p]) / L]; };
    let prev = null, side = 0, pierAt = 0; const old = covered(Math.floor((X[a] + E0) / 1000), Math.floor((N0 - Z[a]) / 1000), HAS.roads);
    for (let i = a; i < b; i++) {
      const f = F[i], len = Math.hypot(X[i + 1] - X[i], Z[i + 1] - Z[i]);
      if (f & 1 || old || (f === 2 && ownBridge(X[i] + E0, N0 - Z[i]))) { if (f & 1 && i > s0 && !(F[i - 1] & 1) && !old) this._portal(M, n, i, dir(i), hw, 1, ox, oz); prev = null; continue; }
      if (i > s0 && F[i - 1] & 1) this._portal(M, n, i, dir(i), hw, -1, ox, oz);
      const k = Math.max(1, Math.ceil(len / 8)), d0 = dir(i), d1 = dir(i + 1), tight = d0[0] * d1[0] + d0[1] * d1[1];
      for (let j = prev ? 1 : 0; j <= k; j++) {
        const t = j / k, x = X[i] + (X[i + 1] - X[i]) * t, z = Z[i] + (Z[i + 1] - Z[i]) * t, yr = Y[i] + (Y[i + 1] - Y[i]) * t; let dx = d0[0] + (d1[0] - d0[0]) * t, dz = d0[1] + (d1[1] - d0[1]) * t; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L; const s = n.D[i] + len * t, rx = -dz, rz = dx, sl = d0[2] + (d1[2] - d0[2]) * t;
        let on = rail ? 0 : lanes(kind, n.one[l], hw, n.Q[i], LN).n; const ys = [-hw, 0, hw].map((o) => { const c = near(this.nets, x + rx * o, z + rz * o); if (rail) for (let q = 0; q < c; q++) if (HIT[q].kind < 8 && !(HIT[q].f & 1) && HIT[q].d < HIT[q].hw + 0.4 && Math.abs(HIT[q].y - yr) < 1.5) on = 1; return (level(c, yr) ?? yr) + lift; });
        const nl = Math.hypot(sl, 1), row = [], put = (o, y, nx, ny, nz, q = kind) => row.push(M.v(x + rx * o - ox, y, z + rz * o - oz, nx, ny, nz, s, o, hw, lift, q, on)), up = [-dx * sl / nl, 1 / nl, -dz * sl / nl];
        put(-hw - .3, ys[0] - .32, ...up); put(-hw, ys[0], ...up); put(0, ys[1], ...up); put(hw, ys[2], ...up); put(hw + .3, ys[2] - .32, ...up);
        const cur = { row, x, z, y: ys, rx, rz, f, s, dx, dz };
        if (prev) { for (let q = 0; q < 4; q++) { const e = prev.row[q], g = prev.row[q + 1], h = row[q], w = row[q + 1]; M.I.push(e, g, h, g, w, h); } if (f === 2) this._deck(M, prev, cur, hw, rail, ox, oz, n, l); }
        prev = cur;
      }
    }
  }
  _deck(M, p, q, hw, rail, ox, oz) {   // sides, underside, parapets, and piers where it is high
    const w = hw + .32, P = (r, o, y) => [r.x + r.rx * o - ox, y, r.z + r.rz * o - oz];
    for (const [s, j] of [[-1, 0], [1, 2]]) {
      const o = s * w, i = s * (w - .24), N = [s * p.rx, 0, s * p.rz], I = [-N[0], 0, -N[2]], h = rail ? .35 : .85, a = p.y[j], b = q.y[j];
      M.quad(P(p, o, a - 1.05), P(q, o, b - 1.05), P(q, o, b + h), P(p, o, a + h), N); M.quad(P(p, i, a - .1), P(q, i, b - .1), P(q, i, b + h), P(p, i, a + h), I); M.quad(P(p, o, a + h), P(q, o, b + h), P(q, i, b + h), P(p, i, a + h), [0, 1, 0]);
    }
    M.quad(P(p, -w, p.y[0] - 1.05), P(q, -w, q.y[0] - 1.05), P(q, w, q.y[2] - 1.05), P(p, w, p.y[2] - 1.05), [0, -1, 0]);
    if (Math.floor(p.s / 28) !== Math.floor(q.s / 28)) { const g = this.terrain.heightAt(q.x, q.z), up = g == null ? 0 : q.y[1] - g, every = up > 32 ? 3 : up > 15 ? 2 : 1;   // the higher the bridge, the wider its spans
      if (up > 5 && Math.floor(q.s / 28) % every === 0 && !this._roadBelow(q)) M.post(q.x - ox, q.z - oz, q.dx, q.dz, .5 + every * .25, Math.min(hw * .75, 2.6 + every * .6), g - 4, q.y[1] - 1, 20); }
  }
  _roadBelow(q) { const c = near(this.nets, q.x, q.z); for (let i = 0; i < c; i++) if (!(HIT[i].f & 1) && HIT[i].y < q.y[1] - 3 && HIT[i].d < HIT[i].hw + 1.5) return true; return false; }
  _portal(M, n, i, d, hw, way, ox, oz) {   // way 1: the tunnel starts here, -1: it ends here
    const x = n.X[i] - ox, z = n.Z[i] - oz, y = n.Y[i], ux = d[0], uz = d[1], h = n.kind[n.L[i]] > 7 ? 5.8 : 5.2, w = hw + .5, W = w + .9, T = 1.1, P = (a, o, e) => [x + ux * way * a - uz * o, e, z + uz * way * a + ux * o], F = [-ux * way, 0, -uz * way];
    M.quad(P(.5, -w, y - .2), P(.5, w, y - .2), P(.5, w, y + h), P(.5, -w, y + h), F, 21);
    for (const s of [-1, 1]) { M.quad(P(-.3, s * w, y - 1), P(-.3, s * W, y - 1), P(-.3, s * W, y + h + T), P(-.3, s * w, y + h + T), F); M.quad(P(-.3, s * w, y - .5), P(.5, s * w, y - .5), P(.5, s * w, y + h), P(-.3, s * w, y + h), [uz * s, 0, -ux * s]); M.quad(P(-.3, s * W, y - 1), P(8, s * W, y - 1), P(8, s * W, y + h + T), P(-.3, s * W, y + h + T), [-uz * s, 0, ux * s]); }
    M.quad(P(-.3, -w, y + h), P(-.3, w, y + h), P(-.3, w, y + h + T), P(-.3, -w, y + h + T), F); M.quad(P(-.3, -w, y + h), P(-.3, w, y + h), P(.5, w, y + h), P(.5, -w, y + h), [0, -1, 0]); M.quad(P(-.3, -W, y + h + T), P(-.3, W, y + h + T), P(8, W, y + h + T), P(8, -W, y + h + T), [0, 1, 0]);
  }
  update(camera) {
    if (!this.T || !this.group.visible) return; const c = camera.position, now = performance.now();
    if (now - this.t > 350) {
      this.t = now; this._nets(c); const x0 = Math.floor((c.x - FAR) / C), x1 = Math.floor((c.x + FAR) / C), z0 = Math.floor((c.z - FAR) / C), z1 = Math.floor((c.z + FAR) / C), lv = {}; this.job = []; let tris = 0;
      for (const [k, q] of this.chunks) { const d = Math.hypot((q.c[0] + .5) * C - c.x, (q.c[1] + .5) * C - c.z); if (d > FAR + C * 1.6) { if (q.m) { this.group.remove(q.m); q.m.geometry.dispose(); } this.chunks.delete(k); } }
      if (this.all) for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
        const x = (i + .5) * C, z = (j + .5) * C, d = Math.hypot(x - c.x, z - c.z); if (d > FAR + C) continue; const k = `${i},${j}`; let q = this.chunks.get(k); if (!q) this.chunks.set(k, q = { k, c: [i, j], m: null, done: false, ok: false });
        lv.z = 0; this.terrain.heightAt(x, z, lv); q.ok = lv.z >= 14; if (q.ok && !q.done) this.job.push([d, q]); if (q.m) { q.m.visible = q.ok; tris += q.m.tris; }
      }
      this.job.sort((a, b) => a[0] - b[0]); this.stats.chunks = this.group.children.length; this.stats.tris = tris;
    }
    const t0 = performance.now(); while (this.job.length && performance.now() - t0 < 1.5) { const q = this.job.shift()[1]; q.m = this._build(q); q.done = true; if (q.m) this.group.add(q.m); this.stats.ms = Math.max(this.stats.ms, performance.now() - t0); }
  }
}
