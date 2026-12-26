// Cars and trains on the real roads and railways (axes with heights: swissTLM3D, swisstopo). Nothing is simulated: where a vehicle
// is follows from the clock alone, so there is no state to keep, everybody sees the same traffic, and only the vehicles near the
// camera are worked out at all. On the ground they follow the terrain as drawn, on bridges the measured height; in tunnels they are away.
import * as THREE from 'three';
import { solid, Acc } from './airprops.js?v=c1227a';
import { U as SU, CURV_VERT, ATMOS } from './shaders.js?v=c1227a';
import { sunk } from './streets.js?v=c1227a';
import { index, net, cellOf, lanes } from './roadline.js?v=c1227a';
import { E0, N0 } from './geo.js?v=c1227a';
import { VEHICLES as RAILCARS, TRAINS as MAIN } from './trains.js?v=c1227a';
import { VEHICLES as TOWN, TRAMS, RAIL, BUSES } from './transit.js?v=c1227a';
import { CARS, FAR, PAINTS } from './carpack.js?v=c1227a';
const rgb = (h) => new THREE.Color(h).toArray(), hash = (n) => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };
const PLAIN = new THREE.Color(1, 1, 1), _c = new THREE.Color(), VEHICLES = { ...RAILCARS, ...TOWN }, TRAINS = [...MAIN, ...RAIL];
// weighted choice: a list with running sums, u = 0..1
const table = (list, w) => { let n = 0; const c = list.map((x) => (n += w(x))); return (u) => { u *= n; let a = 0, b = c.length - 1; while (a < b) { const m = (a + b) >> 1; if (c[m] > u) b = m; else a = m + 1; } return list[a]; }; };
const PAINT = {}; for (const k in PAINTS) PAINT[k] = table(PAINTS[k].map((q) => ({ c: new THREE.Color().fromArray(q), w: q[3] })), (q) => q.w);
const lorry = (o) => o.far === 'farLorry', LORRIES = table(CARS.filter(lorry), (o) => o.weight), ROAD = table(CARS.filter((o) => !lorry(o) && o.id !== 'tractor'), (o) => o.weight), LANE = table(CARS.filter((o) => !lorry(o)), (o) => o.weight * (o.id === 'tractor' ? 5 : 1));
// kind: reach in metres, distance between vehicles, speed m/s
const KIND = { 0: [3600, 110, 33], 1: [3400, 120, 17], 2: [2800, 150, 14], 3: [2300, 210, 9.5], 5: [2200, 260, 15], 8: [6500, 5500, 33], 9: [5000, 6000, 17], 10: [2200, 1300, 9], 11: [4000, 3500, 5.5] };
const MAX = 260, MANY = 1600;   // per shape; distant cars are one simple shape and may be many

// ---------- shapes: x forward, y up
const GLASS = rgb(0x14181c), TYRE = rgb(0x101010), DARK = rgb(0x1b1c1e), WHITE = rgb(0xe4e4e0), RED = rgb(0xc0141c), GREY = rgb(0x8b8f92), LAMP = [1, .93, .75], TAIL = [.7, .05, .03];
const under = (A, l, w) => A.quad([-l, .03, -w], [-l, .03, w], [l, .03, w], [l, .03, -w], [.025, .026, .028]);   // the dark gap below the body
const lamps = (A, x0, x1, y, w) => { for (const s of [-1, 1]) { A.box(x1, x1 + .03, y, y + .16, s * w - .17, s * w + .17, LAMP, 0, 1); A.box(x0 - .03, x0, y, y + .14, s * w - .15, s * w + .15, TAIL, 0, 1); } };
function wagon(l, w, h, o) {   // body colours: [lower, band, roof]
  const A = new Acc(), n = Math.round(l / 1.9), hl = l / 2; under(A, hl, w * .9); for (const x of [-hl + 3, hl - 3]) for (const d of [-1.2, 1.2]) for (const s of [-1, 1]) A.box(x + d - .42, x + d + .42, .12, .96, s * .72 - .07, s * .72 + .07, TYRE);
  A.box(-hl + 1.2, hl - 1.2, .55, .95, -w * .8, w * .8, DARK); A.box(-hl, hl, .95, 1.95, -w, w, o.low); A.box(-hl + .02, hl - .02, 1.95, 2.85, -w + .03, w - .03, GLASS); A.box(-hl, hl, 2.85, h - .3, -w, w, o.top || o.low); A.box(-hl + .1, hl - .1, h - .3, h, -w * .78, w * .78, GREY);
  for (let i = 0; i <= n; i++) { const x = -hl + (l * i) / n; A.box(Math.max(-hl, x - .16), Math.min(hl, x + .16), 1.95, 2.85, -w, w, o.post || o.low); } for (const x of [-hl + 1.6, hl - 1.6]) A.box(x - .65, x + .65, 1, 2.9, -w - .012, w + .012, o.door);
  if (o.stripe) A.box(-hl - .005, hl + .005, 1.62, 1.8, -w - .006, w + .006, o.stripe);
  if (o.cab) { for (const s of [-1, 1]) { A.box(s > 0 ? hl : -hl - .04, s > 0 ? hl + .04 : -hl, 1.95, 2.95, -w * .82, w * .82, GLASS); } lamps(A, -hl - .04, hl + .04, 1.25, w * .66); A.box(-.8, .8, h, h + .08, -.6, .6, DARK); A.box(-.06, .06, h, h + 1.05, -.05, .05, DARK); A.box(-.1, .1, h + 1.02, h + 1.08, -.85, .85, DARK); }
  return A.geo();
}
const SHAPE = {
  nloco: () => wagon(17.2, 1.33, 3.85, { low: RED, stripe: WHITE, door: rgb(0xa01018), cab: 1 }) };
// whole trains (trains.js): length, where the middle of each vehicle is behind the front, and where in the country they run
for (const t of [...TRAINS, ...TRAMS, ...BUSES]) { let x = 0; t.mid = t.cars.map(([k]) => { const l = VEHICLES[k].len, m = x + l / 2; x += l; return m; }); t.len = x; }
const TAIL_RUN = 500, FAR_TRAIN = 480;   // trains follow each other round a line of L + TAIL_RUN metres; beyond FAR_TRAIN the simple shapes

class Line {
  constructor(N, l) {   // line l of a file, its points shared with the streets
    const a = N.S[l], b = N.S[l + 1], x = N.X.subarray(a, b), z = N.Z.subarray(a, b), n = b - a; Object.assign(this, { kind: N.kind[l], one: N.one[l], hw: N.hw[l], n, x, y: N.Y.subarray(a, b), z, f: N.F.subarray(a, b), q: N.Q.subarray(a, b), id: (N.key.split('-')[0] - 200) * 7919 + (N.key.split('-')[1] - 100) * 10473 + l * 31 }); const s = this.s = new Float32Array(n); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (let i = 0; i < n; i++) { if (i) s[i] = s[i - 1] + Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1]); x0 = Math.min(x0, x[i]); x1 = Math.max(x1, x[i]); z0 = Math.min(z0, z[i]); z1 = Math.max(z1, z[i]); }
    // where the lanes are at every point: the right-hand one, the one beside it (its share 0..1 where it begins or ends), half the width
    const r = this.r = new Float32Array(n), e = this.e = new Float32Array(n), g = this.g = new Float32Array(n), w = this.w = new Float32Array(n), u = {}; for (let i = 0; i < n; i++) for (const j of [Math.max(0, i - 1), Math.min(n - 2, i)]) { lanes(this.kind, this.one, this.hw, this.q[Math.max(0, j)], u); r[i] += u.r / 2; e[i] += u.s / 2; g[i] += u.n > 1 ? .5 : 0; w[i] += u.half / 2; }
    this.L = s[n - 1]; this.box = [x0, z0, x1, z1]; this.m = Math.max(2, Math.ceil(this.L / (this.kind > 7 ? 10 : 16)) + 1); this.dy = null;
  }
  at(d, o, raw) {   // place at distance d: o = [x, y, z, flag, segment, lanes]
    const s = this.s; let a = 0, b = this.n - 1; d = Math.max(0, Math.min(this.L, d)); while (b - a > 1) { const m = (a + b) >> 1; if (s[m] <= d) a = m; else b = m; }
    const k = (d - s[a]) / (s[b] - s[a] || 1); o[0] = this.x[a] + (this.x[b] - this.x[a]) * k; o[1] = this.y[a] + (this.y[b] - this.y[a]) * k; o[2] = this.z[a] + (this.z[b] - this.z[a]) * k; o[3] = this.f[a]; o[5] = this.r[a] + (this.r[b] - this.r[a]) * k; o[6] = this.e[a] + (this.e[b] - this.e[a]) * k; o[7] = this.g[a] + (this.g[b] - this.g[a]) * k; o[8] = Math.min(this.w[a], this.w[b]);
    o[4] = a; if (this.dy && !raw) { const u = (d / this.L) * (this.m - 1), i = Math.min(this.m - 2, Math.floor(u)); o[1] += this.dy[i] + (this.dy[i + 1] - this.dy[i]) * (u - i); } return o;
  }
}

// the soft dark patch under a vehicle: unit square 0 .. 1 under its length and width
function shade() {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, -1, 0, 1, 1, 0, 1, 1, 0, -1], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const m = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ uniforms: { ...SU }, vertexShader: /* glsl */`
${CURV_VERT}
varying vec2 q; varying vec3 vW; varying vec2 sz; void main() { q = position.xz; sz = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[2].xyz)); vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0); vW = wp.xyz; gl_Position = projectionMatrix * eyeOf(curved(wp)); }`, fragmentShader: /* glsl */`
uniform vec3 uCamPos; varying vec2 q; varying vec3 vW; varying vec2 sz;
${ATMOS}
void main() { vec2 e = (1.0 - abs(q)) * sz; float d = smoothstep(0.0, 0.62, e.x) * smoothstep(0.0, 0.62, e.y) * 0.72 * (1.0 - smoothstep(180.0, 340.0, distance(vW, uCamPos))); if (d < 0.01) discard; gl_FragColor = vec4(0.012, 0.014, 0.018, d); }`, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), 256);
  m.frustumCulled = false; m.count = 0; m.name = 'vehicle shadows'; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); return m;
}

export class Traffic {
  constructor(scene, terrain) {
    this.terrain = terrain; this.group = new THREE.Group(); this.group.name = 'traffic'; scene.add(this.group); this.cells = new Map(); this.near = []; this.tick = 0; this.q = []; this.count = 0; this.mat = solid(); this.M = {}; this.group.add(this.dark = shade());
    for (const k in SHAPE) { this._mesh(k, SHAPE[k], MAX); }
    index().then((T) => { this.T = T; }).catch(() => {});
  }
  _mesh(k, make, max) { const m = this.M[k] = new THREE.InstancedMesh(make(), this.mat, max); m.frustumCulled = false; m.count = 0; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.setColorAt(0, PLAIN); m.instanceColor.setUsage(THREE.DynamicDrawUsage); this.group.add(m); return k; }   // made when first seen
  setVisible(v) { this.group.visible = v; }
  // the ground, the rails and the bridges as drawn against the measured height, point by point along a line, a few at a time; done again now and then,
  // since all that gets finer as one comes closer. false: not finished yet
  _ground(l, c) {
    const J = l.job ||= { i: 0, d: l.dy ? l.dy.slice() : new Float32Array(l.m), h: null, d0: l.d }, o = this._g ||= [], b = l.box, rail = l.kind > 7, R = window.roads; J.h ||= this.terrain.sampler(b[0] - 5, b[1] - 5, b[2] + 5, b[3] + 5);
    for (let n = 0; J.i < l.m && n < 40; J.i++) {
      l.at((l.L * J.i) / (l.m - 1), o, 1); if (l.dy && Math.hypot(o[0] - c.x, o[2] - c.z) > 2600) continue; n++; const a = o[4], ux = l.x[a + 1] - l.x[a], uz = l.z[a + 1] - l.z[a], q = Math.hypot(ux, uz) || 1;
      const t = (rail ? !(o[3] & 1) : o[3] === 2) && R?.drawnAt ? R.drawnAt(o[0], o[2], ux / q, uz / q, o[1], rail) : null; if (t != null) { J.d[J.i] = t - o[1]; continue; }
      const g = o[3] || window.streets?.fine(o[0], o[2]) ? null : J.h(o[0], o[2]); J.d[J.i] = g == null ? (o[3] ? 0 : sunk(o[0], o[2])) : (() => { const m = Math.max(1.5, Math.hypot(o[0] - c.x, o[2] - c.z) * .012); return Math.max(-Math.min(6, m), Math.min(12, m, g - o[1])); })();   // near the camera the surveyed height counts: ground that is still coarse lifted lorries into the air
    }
    if (J.i < l.m) return false;
    if (rail) { const n = l.m, a = J.d, b = new Float32Array(n); for (const s of [1, -1]) { for (let i = 0; i < n; i++) b[i] = s * Math.max(s * a[Math.max(0, i - 1)], s * a[i], s * a[Math.min(n - 1, i + 1)]); for (let i = 0; i < n; i++) a[i] = s * Math.min(s * b[Math.max(0, i - 1)], s * b[i], s * b[Math.min(n - 1, i + 1)]); } }   // a dip or bump shorter than a carriage at a bridge end
    if (!l.dy || J.d.some((v, i) => Math.abs(v - l.dy[i]) > .05)) l.ver = (l.ver || 0) + 1;   // for whoever builds on it (catenary.js)
    l.dy = J.d; l.d0 = J.d0; l.job = null; l.t = performance.now(); return true;
  }
  update(camera) {
    if (!this.T || !this.group.visible) return; const c = camera.position, now = window.__trafficT ?? Date.now() / 1000;
    if (this.tick++ % 20 === 0) {
      const K = new Set(); for (const dx of [-3000, 0, 3000]) for (const dz of [-3000, 0, 3000]) for (const k of this.T[cellOf(c.x + dx, c.z + dz)] || []) K.add(k); const C = this.cells; this.cells = new Map();
      for (const k of K) { const q = net(k).net; if (!q) continue; if (!q.lines) { q.lines = []; q.len = 0; for (let l = 0; l < q.n; l++) { const L = new Line(q, l); L.net = q; if (L.kind < 8) q.len += L.L; if (L.L > (L.kind === 3 ? 250 : L.kind < 8 ? 80 : 600)) q.lines.push(L); } } this.cells.set(k, q); }
      const high = Math.max(0, c.y - (this.gy ?? c.y)); this.near = []; for (const q of this.cells.values()) for (const l of q.lines) { const b = l.box, d = Math.hypot(Math.max(b[0] - c.x, 0, c.x - b[2]), Math.max(b[1] - c.z, 0, c.z - b[3])); if (Math.hypot(d, high) < KIND[l.kind][0]) { l.d = d; this.near.push(l); } }
      this.near.sort((a, b) => a.d - b.d); if (this.near.length > 900) this.near.length = 900; this.gy = this.terrain.heightAt(c.x, c.z) ?? this.gy;
      const t = performance.now(); this.q = this.near.filter((l) => !l.dy || t - l.t > (l.d < 600 ? 5000 : 25000) || l.d < l.d0 * .5 - 40).slice(0, 120);
    }
    const t0 = performance.now(); while (this.q.length && performance.now() - t0 < 0.35) if (this._ground(this.q[0], c)) this.q.shift();
    const M = this.M; for (const k in M) M[k].count = 0; this.count = 0; { const m = window.__mirage?.(); this.me = m?.car && m.on ? m.pos : null; } camera.getWorldDirection(this.dir ||= new THREE.Vector3());
    this.B = []; const step = now - (this.now0 ?? now); this.now0 = now; this.dt = step > 0 && step < 1 ? step : 0; if (step < 0 || step > 5) for (const l of this.near) l.wait = null;
    for (const l of this.near) if (l.dy && l.kind > 7) this._trains(l, c, now);   // first: road traffic gives way to what runs on rails
    for (const l of this.near) if (l.dy && l.kind < 8) this._cars(l, c, now);
    { const D = this.dark, o = D.instanceMatrix.array; let n = 0; for (const k in M) { const m = M[k], a = m.instanceMatrix.array; if (!m.count) continue; const g = m.geometry; g.boundingBox || g.computeBoundingBox(); const b = g.boundingBox, hx = (b.max.x - b.min.x) / 2 + .28, hz = Math.min(1.45, (b.max.z - b.min.z) / 2) + .28, mx = (b.max.x + b.min.x) / 2;
      for (let j = 0, i = 0; j < m.count && n < 256; j++, i += 16) { const dx = a[i + 12] - camera.position.x, dy = a[i + 13] - camera.position.y, dz = a[i + 14] - camera.position.z; if (dx * dx + dy * dy + dz * dz > 115600) continue; const t = n++ * 16; for (let c = 0; c < 3; c++) { o[t + c] = a[i + c] * hx; o[t + 4 + c] = a[i + 4 + c]; o[t + 8 + c] = a[i + 8 + c] * hz; o[t + 12 + c] = a[i + 12 + c] + a[i + c] * mx + a[i + 4 + c] * .05; } o[t + 15] = 1; } }
      D.count = n; D.visible = n > 0; if (n) { D.instanceMatrix.clearUpdateRanges(); D.instanceMatrix.addUpdateRange(0, n * 16); D.instanceMatrix.needsUpdate = true; } }
    for (const k in M) { const m = M[k]; m.visible = m.count > 0; if (!m.count) continue; m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, m.count * 16); m.instanceMatrix.needsUpdate = true; m.instanceColor.clearUpdateRanges(); m.instanceColor.addUpdateRange(0, m.count * 3); m.instanceColor.needsUpdate = true; }
  }
  // one vehicle with its axles at d - w and d + w; way: 1 along the line, -1 against it; lane: 0 the axis, 1 the lane on its right, 2 the one beside that, -1 the track on its left
  _put(shape, l, d, way, lane, w, reach, c, tint, grow, rail = 0, rail2 = 0, rail3 = 0) {
    const a = l.at(d - way * w, this._a ||= []), x0 = a[0], y0 = a[1], z0 = a[2], f0 = a[3], b = l.at(d + way * w, this._b ||= []); if (f0 & 1 || b[3] & 1) return;
    const off = (lane === 1 ? (a[5] + b[5]) / 2 : lane === 2 ? (a[6] + b[6]) / 2 : lane === -1 ? -(a[5] + b[5]) / 2 : 0) + (rail ? 0 : this.side || 0), half = Math.min(a[8], b[8]); if (lane === 2) { grow = Math.min(grow, ((a[7] + b[7]) / 2 - .5) * 2); if (grow <= 0) return; }
    let fx = b[0] - x0, fy = b[1] - y0, fz = b[2] - z0; const n = Math.hypot(fx, fy, fz) || 1; fx /= n; fy /= n; fz /= n; const h = Math.hypot(fx, fz) || 1, rx = -fz / h, rz = fx / h, x = (x0 + b[0]) / 2 + rx * off, y = (y0 + b[1]) / 2, z = (z0 + b[2]) / 2 + rz * off;
    if (rail) { if ((x - c.x) ** 2 + (z - c.z) ** 2 < 360000) this.B.push([x, y, z, rail * fx / h, rail * fz / h, rail2, rail3]); }
    const P = this.me; if (P && Math.abs(x - P.x) < 5 && Math.abs(z - P.z) < 5 && Math.abs(y - P.y) < 3) return; const dx = x - c.x, dy = y - c.y, dz = z - c.z, D = Math.hypot(dx, dy, dz); if (D > reach || (D > 60 && dx * this.dir.x + dy * this.dir.y + dz * this.dir.z < D * 0.2)) return;
    const car = shape.near && shape, far = car && D > 260; if (car) { const o = car; shape = far ? '-' + o.far : '+' + o.id; if (!this.M[shape]) this._mesh(shape, far ? FAR[o.far] : o.near, far ? MANY : MAX); } const m = this.M[shape]; if (m.count >= (far ? MANY : MAX)) return;
    const e = Math.min(1, grow, (reach - D) / (reach * .08)) * (car ? Math.max(1, Math.min(2.1, .55 + D / 900, half / (car.width / 2 + .04))) : 1), i = m.count++, A = m.instanceMatrix.array, o = i * 16, ux = -fx * fy / h, uy = h, uz = -fz * fy / h;   // far away a little larger, or they would flicker between pixels, but never wider than the lane
    A[o] = fx * e; A[o + 1] = fy * e; A[o + 2] = fz * e; A[o + 3] = 0; A[o + 4] = ux * e; A[o + 5] = uy * e; A[o + 6] = uz * e; A[o + 7] = 0; A[o + 8] = rx * e; A[o + 9] = 0; A[o + 10] = rz * e; A[o + 11] = 0; A[o + 12] = x; A[o + 13] = y + .02; A[o + 14] = z; A[o + 15] = 1; if (!car) m.setColorAt(i, PLAIN); else { const pc = PAINT[car.paint](tint * 1009 % 1).c; m.setColorAt(i, D > 350 ? _c.copy(pc).lerp(PLAIN, Math.min(.45, (D - 350) / 1600)) : pc); } this.count++;
  }
  _cars(l, c, now) {
    const [reach, gap, v0] = KIND[l.kind], L = l.L, wide = l.kind === 0;   // streams: direction, lane (1 the right-hand one, 2 the one beside it), speed
    const streams = !l.one ? [[1, 1, 1], [-1, 1, 1]] : l.kind < 3 ? [[1, 1, wide ? .78 : .92], [1, 2, 1.08]] : [[1, 1, 1]];
    for (let k = 0; k < streams.length; k++) { const [way, o, sp] = streams[k], N = Math.max(hash(l.id + k) < L / gap ? 1 : 0, Math.floor(L / gap)), v = v0 * sp * (.92 + .16 * hash(l.id + k * 3));
      const each = (i, r, d) => { const s = way > 0 ? d : L - d, big = r * 7.13 % 1, T = l.kind < 3 && big < (wide && !k ? .2 : wide ? 0 : .06), B = l.kind > 0 && l.kind < 4 && big > .975, grow = Math.min(d, L - d) / 14;
        if (B && this._bus(l, s, way, o, reach, c, r, grow)) return; const V = (T ? LORRIES : (l.kind === 3 || l.kind === 5) && l.net.len < 9000 ? LANE : ROAD)(r * 313.7 % 1); this._put(V, l, s, way, o, V.axle, reach, c, r, grow); };
      const give = l.d < 450 && this.B.length && this._rails(l), Q = give ? [] : null; if (!give) l.wait = null;
      for (let i = 0; i < N; i++) { const r = hash(l.id * .37 + i * 5.3 + k * 77), run = (i + r * .75) * L / N + now * v, d = run % L; if (give) Q.push([i, r, d, Math.floor(run / L)]); else each(i, r, d); }
      if (give) this._queue(l, Q, k, way, o, v, each); }
  }
  /** does this road come near rails that are in use? asked anew every two seconds */
  _rails(l) {
    if (l.rt && Math.abs(this.now0 - l.rt) < 2) return l.rail; l.rt = this.now0; const b = l.box; return (l.rail = this.B.some((r) => r[0] > b[0] - 70 && r[0] < b[2] + 70 && r[2] > b[1] - 70 && r[2] < b[3] + 70));
  }
  /** is a tram or train in the way of a vehicle at s, or about to be? */
  _way(l, s, way, lane) {
    const o = this._w ||= [], q = this._w2 ||= [];
    for (let e = 0; e < 5; e++) {
      const d = s + way * [0, 2.6, 5.5, 8.5, 11.5][e]; if (d < 0 || d > l.L) break; l.at(d, o); if (o[3] & 1) return false; const i = o[4], ux = way * (l.x[i + 1] - l.x[i]), uz = way * (l.z[i + 1] - l.z[i]), n = Math.hypot(ux, uz) || 1, off = lane === 2 ? o[6] : o[5], x = o[0] - uz / n * off, z = o[2] + ux / n * off;
      for (const b of this.B) { const dx = x - b[0], dz = z - b[2]; if (dx * dx + dz * dz > 6400 || Math.abs(o[1] - b[1]) > 3.2) continue; const a = dx * b[3] + dz * b[4], c = Math.abs(dx * b[4] - dz * b[3]), same = (ux * b[3] + uz * b[4]) / n; if (same < -.94) { const left = -((b[0] - x) * -uz + (b[2] - z) * ux) / n; if (Math.abs(a) < b[5] + 14 && c < 2.6 && left > -.5) this.need = Math.max(this.need, 2.6 - left); continue; }   // one coming towards us on the track to the left: keep to the right
        if (c < (!e ? -1 : Math.abs(same) > .94 ? 1.9 : 2.7) && a > -b[5] - 1.5 && a < b[5] + 1.5 + (Math.abs(same) > .9 ? 0 : b[6] * 2.4)) return true; }
    }
    return false;
  }
  /** near rails vehicles are no longer a matter of the clock alone: they wait for the tram, those behind wait too, and make up for it afterwards */
  _queue(l, Q, k, way, lane, v, each) {
    const W = l.wait ||= new Map(), dt = this.dt; Q.sort((a, b) => b[2] - a[2]); let front = 1e9;
    for (const [i, r, d0, turn] of Q) {
      const key = k * 4096 + i; let w = W.get(key); if (!w || w.turn !== turn) { W.set(key, w = { lag: 0, u: v, turn }); while (w.lag < 90 && this._way(l, way > 0 ? d0 - w.lag : l.L - d0 + w.lag, way, lane)) w.lag += 3; }
      this.need = 0; let d = d0 - w.lag; const stop = d > 0 && (this._way(l, way > 0 ? d : l.L - d, way, lane) || d > front - 9); w.side = (w.side || 0) + Math.max(-1.6 * dt, Math.min(2.6 * dt, Math.min(1.7, this.need) - (w.side || 0))); w.u = stop ? Math.max(0, w.u - 9 * dt) : Math.min(v * (w.lag > .5 ? 1.18 : 1), w.u + 2.6 * dt); w.lag = Math.max(0, w.lag + (v - w.u) * dt); d = d0 - w.lag; if (d > front - 6.5) { w.lag += d - front + 6.5; d = front - 6.5; } if (d < 1) continue; front = d; this.side = w.side; each(i, r, d); this.side = 0;
    }
  }
  /** a bus of the operator that serves this place; false: none does */
  _bus(l, s, way, lane, reach, c, r, grow) {
    if (!l.buses) { const o = l.at(l.L / 2, []), e = (o[0] + E0) / 1000, n = (N0 - o[2]) / 1000, F = BUSES.filter((b) => b.area?.some((a) => e > a[0] && e < a[2] && n > a[1] && n < a[3])); l.buses = F.length ? F : BUSES.filter((b) => !b.area); l.pick = table(l.buses, (b) => b.weight); }
    if (!l.buses.length) return false; const b = l.pick(r * 577.3 % 1), o = l.at(s, this._o ||= []), D = Math.hypot(o[0] - c.x, o[1] - c.y, o[2] - c.z); if (D > reach) return true;
    for (let j = 0; j < b.cars.length; j++) { const id = b.cars[j][0], q = s + way * (b.len / 2 - b.mid[j]); if (q > 4 && q < l.L - 4) this._put(this._car(id, false, D > 260), l, q, way, lane, VEHICLES[id].pivot / 2, reach, c, .5, grow); } return true;
  }
  /** the trains that may run on a line: right gauge, short enough, and most of the line lies where they really go */
  _fleet(l, S) {
    const tram = l.kind === 10, g = l.kind === 9 ? 'metre' : 'standard', P = []; for (let i = 0; i < 9; i++) { const o = l.at((l.L * (i + .5)) / 9, []); P.push([(o[0] + E0) / 1000, (N0 - o[2]) / 1000]); }
    const fit = (tram ? [...TRAMS, ...RAIL] : TRAINS).filter((t) => (tram || t.gauge === g) && t.len * 1.6 < S), here = (t) => !t.area || P.filter(([e, n]) => t.area.some((b) => e > b[0] && e < b[2] && n > b[1] && n < b[3])).length >= 6;
    let F = fit.filter(here); if (!F.length) F = fit.filter((t) => tram ? !t.gauge : t.id === 'mgb' || t.use === 'regional').slice(0, 1); const W = []; for (const t of F) for (let i = 0; i < t.weight; i++) W.push(t); return W;
  }
  _car(id, back, far) {   // the instances of one vehicle, made when it is first seen
    const V = VEHICLES[id], k = id + (far ? '~' : back && V.tail ? '!' : ''); if (!this.M[k]) { const m = this.M[k] = new THREE.InstancedMesh(far ? V.far() : back && V.tail ? V.tail() : V.near(), this.mat, MAX); m.frustumCulled = false; m.count = 0; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.setColorAt(0, PLAIN); m.instanceColor.setUsage(THREE.DynamicDrawUsage); this.group.add(m); } return k;
  }
  /** train i (k: direction on two tracks) of a line now: { t, way, front }, front = metres along the line from where it sets out in its direction */
  _train(l, i, k, now, S, R, v) {
    const F = l.fleet, r = hash(l.id + i * 9.1 + k * 3.3);
    if (l.one) { const u = (i + r * .4) * S + now * v; return { t: F[Math.floor(hash(l.id * .7 + i * 3.7 + k * 5.1 + Math.floor(u / R) % 997) * F.length)], way: k ? -1 : 1, front: u % R }; }   // two tracks: through trains, on the left as in Switzerland; every round another train
    const t = F[Math.floor(hash(l.id * .7 + i * 3.7) * F.length)], run = S - t.len, T = run / v + 40, u = (now + r * 2 * T) % (2 * T), a = u % T, e = Math.min(1, a / (T - 40)), q = e * e * (3 - 2 * e) * .35 + e * .65, b = u < T;   // one track: to and fro with a stop, each on its own stretch
    return { t, way: b ? 1 : -1, front: b ? i * S + t.len + q * run : l.L - ((i + 1) * S - t.len - q * run) };
  }
  _trains(l, c, now) {
    if (l.kind > 9) return this._trams(l, c, now);
    const [reach, gap, v] = KIND[l.kind], two = l.one, R = two ? l.L + TAIL_RUN : l.L, N = Math.max(1, Math.round(R / gap)), S = R / N; const F = l.fleet ||= this._fleet(l, S); if (!F.length) return;
    for (let i = 0; i < N; i++) for (let k = 0; k < (two ? 2 : 1); k++) {
      const { t, way, front } = this._train(l, i, k, now, S, R, v);
      for (let j = 0; j < t.cars.length; j++) {
        const d = front - t.mid[j]; if (d < 12 || d > l.L - 12) continue; const [id, f] = t.cars[j], s = way > 0 ? d : l.L - d, o = l.at(s, this._o ||= []), D = Math.hypot(o[0] - c.x, o[1] - c.y, o[2] - c.z); if (D > reach) continue;
        this._put(this._car(id, f < 0, D > FAR_TRAIN), l, s, way * f, two ? -f : 0, VEHICLES[id].pivot / 2, reach, c, .5, 1, f, VEHICLES[id].len / 2, v);
      }
    }
  }
  _trams(l, c, now) {   // trams on the right-hand track like all street traffic; rack railways: to and fro with a stop, each on its own stretch
    const [reach, gap, v] = KIND[l.kind], L = l.L, tram = l.kind === 10, two = l.one || tram, len0 = tram ? 45 : 36.4, N = Math.max(1, Math.round(L / gap)), S = L / N; if (S < len0 * 1.6) return;
    const F = tram ? l.fleet ||= this._fleet(l, S) : null; if (F && !F.length) return;
    for (let i = 0; i < N; i++) for (let k = 0; k < (two ? 2 : 1); k++) {
      const r = hash(l.id + i * 9.1 + k * 3.3), t = F ? F[Math.floor(hash(l.id * .7 + i * 3.7 + k * 5.1) * F.length)] : null, len = t ? t.len : len0, n = t ? t.cars.length : 2; let head, way = 1;
      if (two) { head = ((i + r) * S + now * v) % (L + len); way = k ? -1 : 1; }
      else { const run = S - len, T = run / v + 40, u = (now + r * 2 * T) % (2 * T), a = u % T, e = Math.min(1, a / (T - 40)), q = e * e * (3 - 2 * e) * .35 + e * .65; head = i * S + len + (u < T ? q : 1 - q) * run; }
      for (let j = 0; j < n; j++) {
        const d = head - (t ? t.mid[j] : (j + .5) * 18.2); if (d < 5 || d > L - 5) continue; const s = two && way < 0 ? L - d : d; if (!t) { this._put('nloco', l, s, way, 0, 6, reach, c, .5, 1, 1, 9, v); continue; }
        const [id, f] = t.cars[j], o = l.at(s, this._o ||= []), D = Math.hypot(o[0] - c.x, o[1] - c.y, o[2] - c.z); if (D > reach) continue; this._put(this._car(id, f < 0, D > FAR_TRAIN), l, s, way * f, f, Math.max(1.2, VEHICLES[id].pivot / 2), reach, c, .5, 1, f, VEHICLES[id].len / 2, v);
      }
    }
  }
}
