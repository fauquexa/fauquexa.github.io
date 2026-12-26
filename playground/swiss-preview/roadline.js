// The roads and railways of swisstopo's 3D model as one smooth surface. The same formula shapes the ground (tilebuild.js, in the
// terrain workers), the drawn streets (streets.js), the traffic (traffic.js) and the wheels of a car: none can disagree with another.
// No three.js and no DOM. Lines: data/traffic/<E>-<N>.bin (tools: tlmstreets.py), heights already smoothed and equal where lines meet.
import { E0, N0 } from './geo.js?v=c1227f';
const DIR = new URL('./data/traffic/', import.meta.url).href, G = 40, REACH = 14;
let INDEX = null; const NETS = new Map();
export const index = () => (INDEX ||= fetch(DIR + 'index.json?v=c1227f').then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then((j) => j.touch).catch((e) => { INDEX = null; throw e; }));
/** bridges that are landmarks with a model of their own (landmarks/index.js): no generic deck or piers there. LV95 E, N, radius */
const OWN = [[2807272, 1126018, 130], [2647233, 1127417, 350], [2579285, 1186075, 260], [2600763, 1199533, 290], [2771156, 1172410, 100], [2772959, 1187667, 160], [2784294, 1195504, 280]];
export const ownBridge = (E, N) => OWN.some((o) => Math.hypot(E - o[0], N - o[1]) < o[2]);
export const cellOf = (x, z) => `${Math.floor((x + E0) / 1e4)}-${Math.floor((N0 - z) / 1e4)}`;

class Net {   // one file: points X Y Z F (F: what follows the point: 0 on the ground, 1 tunnel, 2 bridge, 3 the first metres of a tunnel, still cut open so that the hillside starts behind its mouth), line l from S[l] to S[l + 1]
  // [perf] a file took 60 ms in one go: on the page it is read in steps of 3 ms inside the shared budget (scheduler.js), in a worker at once
  async read(key, buf) {
    const S0 = typeof window !== 'undefined' ? window.sched : null; let t0 = performance.now(); const due = () => S0 && !S0.off && performance.now() - t0 > 3 && !document.hidden, rest = async () => { await S0.gate(3); t0 = performance.now(); };
    this.key = key; const v = new DataView(buf), n = v.getUint32(0, true), [ce, cn] = key.split('-').map(Number), X = [], Y = [], Z = [], F = [], Q8 = [], S = [0], kind = [], one = [], hw = []; let p = 4;
    for (let l = 0; l < n; l++) {
      if ((l & 7) === 7 && due()) await rest();
      const a = v.getUint8(p + 1), m = v.getUint16(p + 2, true); kind.push(v.getUint8(p)); one.push(a & 1); hw.push((a >> 1) / 10);
      let e = v.getInt32(p + 4, true), q = v.getInt32(p + 8, true), h = v.getInt32(p + 12, true); p += 16; const f = new Uint8Array(buf, p, m).map((v) => v & 3), qq = new Uint8Array(buf, p, m).map((v) => v >> 2), x = new Float64Array(m), y = new Float64Array(m), z = new Float64Array(m); p += m;
      for (let j = 0; j < m; j++) { if (j) { e += v.getInt16(p, true); q += v.getInt16(p + 2, true); h += v.getInt16(p + 4, true); p += 6; } x[j] = ce * 1e4 + e / 10 - E0; z[j] = -(cn * 1e4 + q / 10 - N0); y[j] = h / 20; }
      const L = (j) => Math.max(0.05, Math.hypot(x[j + 1] - x[j], z[j + 1] - z[j])), T = (A, j) => { if (!m || m < 3) return (A[m - 1] - A[0]) / L(0); if (j === 0) return (A[1] - A[0]) / L(0); if (j === m - 1) return (A[m - 1] - A[m - 2]) / L(m - 2); const h0 = L(j - 1), h1 = L(j); return ((A[j] - A[j - 1]) / h0 * h1 + (A[j + 1] - A[j]) / h1 * h0) / (h0 + h1); };
      for (let j = 0; j + 1 < m; j++) {   // a smooth curve through the points
        const l1 = L(j), tx0 = T(x, j), tx1 = T(x, j + 1), tz0 = T(z, j), tz1 = T(z, j + 1), ty0 = T(y, j), ty1 = T(y, j + 1), dx = (x[j + 1] - x[j]) / l1, dz = (z[j + 1] - z[j]) / l1, dy = (y[j + 1] - y[j]) / l1;
        const corner = tx0 * dx + tz0 * dz < 0.9 || tx1 * dx + tz1 * dz < 0.9, bend = Math.hypot(tx0 - dx, tz0 - dz) + Math.hypot(tx1 - dx, tz1 - dz) + 2 * (Math.abs(ty0 - dy) + Math.abs(ty1 - dy)), k = corner ? Math.ceil(l1 / 8) : Math.min(24, Math.max(1, Math.ceil(l1 / 40), Math.ceil(Math.sqrt(bend * l1 * 2.2))));
        const Q = Array.from({ length: k }, (_, i) => i / k), a = f[j] === 1 && j > 0 && f[j - 1] !== 1 ? Math.min(0.5, 5 / l1) : 0, b = f[j] === 1 && j + 2 < m && f[j + 1] !== 1 ? 1 - Math.min(0.5, 5 / l1) : 1; if (a) Q.push(a); if (b < 1) Q.push(b); Q.sort((p, q) => p - q);
        for (const t of Q) { const t2 = t * t, t3 = t2 * t, a0 = 2 * t3 - 3 * t2 + 1, a1 = t3 - 2 * t2 + t, a2 = 3 * t2 - 2 * t3, a3 = t3 - t2, H = (A, u, w) => (corner ? A[j] + (A[j + 1] - A[j]) * t : a0 * A[j] + a1 * l1 * u + a2 * A[j + 1] + a3 * l1 * w); X.push(H(x, tx0, tx1)); Y.push(H(y, ty0, ty1)); Z.push(H(z, tz0, tz1)); F.push(f[j] === 1 && (t < a || t >= b) ? 3 : f[j]); Q8.push(qq[j]); }
      }
      X.push(x[m - 1]); Y.push(y[m - 1]); Z.push(z[m - 1]); F.push(0); Q8.push(m > 1 ? qq[m - 2] : 0); S.push(X.length);
    }
    if (due()) await rest();
    this.X = Float64Array.from(X); this.Y = Float32Array.from(Y); this.Z = Float64Array.from(Z); this.F = Uint8Array.from(F); this.Q = Uint8Array.from(Q8); this.S = Uint32Array.from(S); this.kind = Uint8Array.from(kind); this.one = Uint8Array.from(one); this.hw = Float32Array.from(hw); this.n = n;
    this.L = new Uint32Array(X.length); for (let l = 0; l < n; l++) this.L.fill(l, S[l], S[l + 1]);
    // which pieces are within reach of a 40 m square
    const cnt = new Map(), each = async (cb) => { for (let l = 0; l < n; l++) { if ((l & 7) === 7 && due()) await rest(); const r = this.hw[l] + REACH; for (let i = S[l]; i + 1 < S[l + 1]; i++) { const x0 = Math.floor((Math.min(X[i], X[i + 1]) - r) / G), x1 = Math.floor((Math.max(X[i], X[i + 1]) + r) / G), z0 = Math.floor((Math.min(Z[i], Z[i + 1]) - r) / G), z1 = Math.floor((Math.max(Z[i], Z[i + 1]) + r) / G); for (let a = x0; a <= x1; a++) for (let b = z0; b <= z1; b++) cb(a * 65536 + b, i); } } };
    await each((k) => cnt.set(k, (cnt.get(k) || 0) + 1)); let o = 0; this.grid = new Map(); for (const [k, c] of cnt) { this.grid.set(k, [o, o]); o += c; } this.list = new Uint32Array(o); await each((k, i) => { const g = this.grid.get(k); this.list[g[1]++] = i; });
    return this;
  }
}
/** lanes of a piece from its code q (tools: lanes.py). Two directions or two tracks: r = middle of a lane from the axis. One direction: n lanes, r = the
 *  right-most, s = the one beside it. half = half a lane */
export function lanes(kind, one, hw, q, o) {
  if (kind > 7) { o.n = 2; o.r = q ? .9 + q / 10 : kind === 10 ? 1.55 : 1.9; o.s = -o.r; o.half = 1.9; return o; }
  if (!one) { const r = q && q < 16 ? .9 + q / 10 : kind ? (hw - (hw > 4.4 ? .35 : 0)) / 2 : hw / 2; o.n = 2; o.r = r; o.s = -r; o.half = Math.min(r, 1.9); return o; }
  const n = q > 15 ? ((q - 16) >> 3) + 1 : kind < 3 ? 2 : 1, w = q > 15 ? 2.8 + ((q - 16) & 7) * .2 : kind ? Math.min(3.6, hw) : 3.7; o.n = n; o.r = (n - 1) / 2 * w; o.s = n > 1 ? o.r - w : 0; o.half = w / 2; return o;
}
export function net(key) {
  let n = NETS.get(key); if (!n) { n = { net: null, p: null }; n.p = fetch(`${DIR}${key}.bin?v=c1227f`).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then((b) => new Net().read(key, b)).then((N) => (n.net = N)).catch((e) => { NETS.delete(key); throw e; }); NETS.set(key, n); }
  n.t = performance.now(); if (NETS.size > 60) for (const [k, q] of NETS) if (q.net && performance.now() - q.t > 60000) NETS.delete(k); return n;
}
/** all files with a line in or near a box (local x, z) */
export async function netsFor(x0, z0, x1, z1) {
  const T = await index(), K = new Set(); for (let e = Math.floor((x0 + E0) / 1e4); e <= Math.floor((x1 + E0) / 1e4); e++) for (let n = Math.floor((N0 - z1) / 1e4); n <= Math.floor((N0 - z0) / 1e4); n++) for (const k of T[`${e}-${n}`] || []) K.add(k);
  return Promise.all([...K].map((k) => net(k).p));
}

// ---------- queries. near(): for every line within reach the closest place, in HIT[0 .. count - 1]
export const HIT = Array.from({ length: 64 }, () => ({ d: 0, y: 0, f: 0, hw: 0, kind: 0, over: 0, net: null, i: 0, t: 0 }));
export function near(nets, x, z) {
  let c = 0; const k = Math.floor(x / G) * 65536 + Math.floor(z / G);
  for (const N of nets) {
    const g = N.grid.get(k); if (!g) continue; const { X, Z, L, list } = N; let line = -1, h = null;
    for (let q = g[0]; q < g[1]; q++) {
      const i = list[q], dx = X[i + 1] - X[i], dz = Z[i + 1] - Z[i], l2 = dx * dx + dz * dz || 1e-9, u = ((x - X[i]) * dx + (z - Z[i]) * dz) / l2, t = u < 0 ? 0 : u > 1 ? 1 : u, ex = x - X[i] - dx * t, ez = z - Z[i] - dz * t, d = ex * ex + ez * ez;
      if (L[i] !== line) { if (c >= HIT.length) return c; h = HIT[c++]; line = L[i]; h.d = 1e9; h.net = N; }
      if (d < h.d) { h.d = d; h.i = i; h.t = t; h.over = (u < 0 && i === N.S[line]) || (u > 1 && i + 2 === N.S[line + 1]) ? Math.abs(u - t) * Math.sqrt(l2) : 0; }
    }
  }
  for (let q = 0; q < c; q++) { const h = HIT[q], N = h.net, l = N.L[h.i]; h.d = Math.sqrt(h.d); h.y = N.Y[h.i] + (N.Y[h.i + 1] - N.Y[h.i]) * h.t; h.f = N.F[h.i]; h.hw = N.hw[l]; h.kind = N.kind[l]; }
  return c;
}
const weight = (h, R) => { const w = 1 - h.d / R; return w <= 0 ? 0 : (w * w + 1e-4) * (h.over ? Math.max(0.01, 1 - h.over / 2) : 1); };
/** height of the road surface at x, z on the level next to yref (null: none there). c: count of near() */
export function level(c, yref, grow = 1.2) { let s = 0, w = 0; for (let q = 0; q < c; q++) { const h = HIT[q]; if (h.f & 1 || Math.abs(h.y - yref) > 2.5) continue; const k = weight(h, h.hw + grow); s += k * h.y; w += k; } return w ? s / w : null; }
/** the ground at x, z, height y, cut and filled for the roads */
export function carve(nets, x, z, y) {
  const c = near(nets, x, z); if (!c) return y; let s = 0, w = 0, hi = 1e9, lo = -1e9, cap = 1e9, best = 1e9, by = 0;
  for (let q = 0; q < c; q++) { const h = HIT[q]; if (h.f === 1) continue; if (h.f === 2) { if (h.d < h.hw + 1.5) cap = Math.min(cap, h.y - 0.5); continue; }
    const R = h.hw + 0.9, k = weight(h, R); if (k) { s += k * h.y; w += k; continue; } const o = h.d - R, a = h.y - 0.12; if (o > REACH - 1) continue; hi = Math.min(hi, a + 0.7 * o); lo = Math.max(lo, a - 0.7 * o); if (o < best) { best = o; by = a; } }
  if (w) y = s / w - 0.12; else if (hi < 1e9) y = lo > hi ? by : Math.max(lo, Math.min(hi, y)); return Math.min(y, cap);
}

// ---------- terrain mesh: triangles near roads are halved until the ground can follow them (each edge decides for itself, so neighbours fit)
const enc = (n, o) => { const s = Math.abs(n[0]) + Math.abs(n[1]) + Math.abs(n[2]) || 1; let x = n[0] / s, y = n[1] / s; if (n[2] < 0) { const a = x; x = (1 - Math.abs(y)) * (a < 0 ? -1 : 1); y = (1 - Math.abs(a)) * (y < 0 ? -1 : 1); } o.push(Math.round((x * 0.5 + 0.5) * 255), Math.round((y * 0.5 + 0.5) * 255)); };
const dec = (x, y) => { let a = x / 127.5 - 1, b = y / 127.5 - 1; const c = 1 - Math.abs(a) - Math.abs(b); if (c < 0) { const t = a; a = (1 - Math.abs(b)) * (t < 0 ? -1 : 1); b = (1 - Math.abs(t)) * (b < 0 ? -1 : 1); } return [a, b, c]; };
export function refine(qm, corners, nets, T) {   // corners: local x, z of (u, v) = 00 10 01 11
  const u = Array.from(qm.u), v = Array.from(qm.v), h = Array.from(qm.hq), N = qm.normals ? Array.from(qm.normals) : null, E = qm.edges.map((e) => Array.from(e)), M = 32767, X = [], Z = [];
  const put = (i) => { const a = u[i] / M, b = v[i] / M, [p, q, r, s] = corners; X[i] = (p[0] * (1 - a) + q[0] * a) * (1 - b) + (r[0] * (1 - a) + s[0] * a) * b; Z[i] = (p[1] * (1 - a) + q[1] * a) * (1 - b) + (r[1] * (1 - a) + s[1] * a) * b; }; for (let i = 0; i < u.length; i++) put(i);
  let I = Array.from(qm.idx); const cut = (a, b) => { const l = Math.hypot(X[a] - X[b], Z[a] - Z[b]); if (l <= T) return false; const n = Math.max(1, Math.ceil(l / 10)); for (let i = 0; i <= n; i++) { const t = i / n, c = near(nets, X[a] + (X[b] - X[a]) * t, Z[a] + (Z[b] - Z[a]) * t); for (let q = 0; q < c; q++) { const e = HIT[q]; if (e.f !== 1 && l > T + Math.max(0, e.d - e.hw - 2) * 0.8 && e.d < e.hw + 11) return true; } } return false; };
  const done = new Map();
  for (let it = 0; it < 9; it++) {
    const O = []; let any = false; const mid = (a, b) => { const k = a < b ? a * 1048576 + b : b * 1048576 + a; let m = done.get(k); if (m === undefined) { if (cut(a, b)) { m = u.length; u.push((u[a] + u[b]) / 2); v.push((v[a] + v[b]) / 2); h.push((h[a] + h[b]) / 2); put(m); if (N) { const p = dec(N[2 * a], N[2 * a + 1]), q = dec(N[2 * b], N[2 * b + 1]); const lp = Math.hypot(...p), lq = Math.hypot(...q); enc([p[0] / lp + q[0] / lq, p[1] / lp + q[1] / lq, p[2] / lp + q[2] / lq], N); }
      if (u[a] === 0 && u[b] === 0) E[0].push(m); if (v[a] === 0 && v[b] === 0) E[1].push(m); if (u[a] === M && u[b] === M) E[2].push(m); if (v[a] === M && v[b] === M) E[3].push(m); } else m = -1; done.set(k, m); } return m; };
    for (let t = 0; t < I.length; t += 3) {
      let a = I[t], b = I[t + 1], c = I[t + 2], p = mid(a, b), q = mid(b, c), r = mid(c, a); const k = (p >= 0) + (q >= 0) + (r >= 0); if (!k) { O.push(a, b, c); continue; } any = true;
      if (k === 3) { O.push(a, p, r, p, b, q, r, q, c, p, q, r); continue; }
      while (k === 1 ? p < 0 : r >= 0) { [a, b, c] = [b, c, a]; [p, q, r] = [q, r, p]; }
      if (k === 1) O.push(a, p, c, p, b, c); else O.push(p, b, q, a, p, q, a, q, c);
    }
    I = O; if (!any || u.length > 60000) break;
  }
  const big = u.length > 65535; return { ...qm, n: u.length, u, v, hq: h, idx: big ? new Uint32Array(I) : new Uint16Array(I), edges: E.map((e) => (big ? new Uint32Array(e) : new Uint16Array(e))), normals: N && new Uint8Array(N) };
}
/** heights and normals of a built tile, position local to cx, cz; nv vertices, then the skirt copies */
export function shape(geo, qm, cx, cz, nets, skirt) {
  const P = geo.position, N = geo.normal, nv = qm.n, I = qm.idx, ch = new Uint8Array(nv); let any = 0;
  for (let i = 0; i < nv; i++) { const y = carve(nets, P[3 * i] + cx, P[3 * i + 2] + cz, P[3 * i + 1]); if (Math.abs(y - P[3 * i + 1]) > 0.01) { P[3 * i + 1] = y; ch[i] = 1; any++; } }
  if (!any) return 0; const A = new Float32Array(nv * 3), nb = new Uint8Array(nv);
  for (let t = 0; t < I.length; t += 3) { const a = I[t], b = I[t + 1], c = I[t + 2]; if (!(ch[a] || ch[b] || ch[c])) continue; nb[a] = nb[b] = nb[c] = 1; }
  for (let t = 0; t < I.length; t += 3) { const a = I[t], b = I[t + 1], c = I[t + 2]; if (!(nb[a] || nb[b] || nb[c])) continue; const ax = P[3 * b] - P[3 * a], ay = P[3 * b + 1] - P[3 * a + 1], az = P[3 * b + 2] - P[3 * a + 2], bx = P[3 * c] - P[3 * a], by = P[3 * c + 1] - P[3 * a + 1], bz = P[3 * c + 2] - P[3 * a + 2]; let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx; if (y < 0) { x = -x; y = -y; z = -z; } for (const i of [a, b, c]) { A[3 * i] += x; A[3 * i + 1] += y; A[3 * i + 2] += z; } }
  for (let i = 0; i < nv; i++) if (ch[i]) { const l = Math.hypot(A[3 * i], A[3 * i + 1], A[3 * i + 2]) || 1; for (let k = 0; k < 3; k++) N[3 * i + k] = A[3 * i + k] / l; }
  let t = nv; for (const e of qm.edges) for (const s of e) { P[3 * t + 1] = P[3 * s + 1] - skirt; for (let k = 0; k < 3; k++) N[3 * t + k] = N[3 * s + k]; t++; }
  return any;
}
