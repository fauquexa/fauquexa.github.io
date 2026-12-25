// Parked aircraft for aprons and airfields: four simple models (airliner, business jet, two light aircraft), each drawn in one
// go however many there are. x = nose, y = up, z = right wing; the colour of the instance is the airline's (fin, engines, stripe).
import * as THREE from 'three';
const rgb = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const WHITE = rgb(0xe9eae7), GREY = rgb(0xb4b8ba), DARK = rgb(0x24272a), GLASS = rgb(0x18212a), TYRE = rgb(0x151618), ONE = [1, 1, 1];
/** a tube along x: sections [x, y, r, (height factor)]; paint(x, a) gives [colour, tinted] (a: 0 = right, PI/2 = up) */
function tube(A, S, n, z0, paint) {
  const P = (s, k) => { const a = k / n * 2 * Math.PI; return [s[0], s[1] + Math.sin(a) * s[2] * (s[3] || 1), z0 + Math.cos(a) * s[2]]; };
  for (let i = 0; i + 1 < S.length; i++) for (let k = 0; k < n; k++) { const [c, t] = paint((S[i][0] + S[i + 1][0]) / 2, (k + 0.5) / n * 2 * Math.PI); A.quad(P(S[i], k), P(S[i], k + 1), P(S[i + 1], k + 1), P(S[i + 1], k), c, t); }
}
const disc = (A, x, y, z, r, c, n = 10) => { for (let k = 0; k < n; k++) { const p = (q) => [x, y + Math.sin(q / n * 6.2832) * r, z + Math.cos(q / n * 6.2832) * r]; A.tri([x, y, z], p(k + 1), p(k), c); A.tri([x, y, z], p(k), p(k + 1), c); } };
/** a cockpit window on a tube: four corners [x, degrees from the side towards the top], lying just on the skin, both sides */
function pane(A, S, n, q, off = 0.02) {
  const at = (x, d) => { let i = 0; while (i < S.length - 2 && S[i + 1][0] > x) i++; const t = (S[i][0] - x) / (S[i][0] - S[i + 1][0]), y = S[i][1] + (S[i + 1][1] - S[i][1]) * t, r = S[i][2] + (S[i + 1][2] - S[i][2]) * t, st = 2 * Math.PI / n, a = d * Math.PI / 180, k = Math.floor(a / st), u = a / st - k, m = (f) => (1 - u) * f(k * st) + u * f((k + 1) * st), sl = (S[i + 1][2] - S[i][2]) / (S[i][0] - S[i + 1][0]);
    return [x + off * sl, y + (r + off) * m(Math.sin), (r + off) * m(Math.cos)]; };
  const N = 5, P = (u, v) => { const l = (k) => (q[0][k] * (1 - u) + q[1][k] * u) * (1 - v) + (q[3][k] * (1 - u) + q[2][k] * u) * v; return at(l(0), l(1)); }, mir = (p) => [p[0], p[1], -p[2]];
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const a = P(i / N, j / N), b = P((i + 1) / N, j / N), c = P((i + 1) / N, (j + 1) / N), d = P(i / N, (j + 1) / N); A.quad(a, b, c, d, GLASS); A.quad(mir(d), mir(c), mir(b), mir(a), GLASS); A.quad(d, c, b, a, GLASS); A.quad(mir(a), mir(b), mir(c), mir(d), GLASS); }
}
/** a wing or fin between two ribs [xFront, xBack, y, z, thickness]; up: the direction of its thickness */
function blade(A, a, b, c, t, up = [0, 1, 0], edge) {
  const rib = ([f, r, y, z, d]) => { const m = f + (r - f) * 0.35; return [[f, y, z], [m, y + up[1] * d / 2, z + up[2] * d / 2], [r, y, z], [m, y - up[1] * d / 2, z - up[2] * d / 2]]; }, p = rib(a), q = rib(b);
  const flip = up[1] ? b[3] < a[3] : false, Q = (u, v, w, x, col, tt) => (flip ? A.quad(x, w, v, u, col, tt) : A.quad(u, v, w, x, col, tt));
  Q(p[0], p[1], q[1], q[0], edge || c, edge ? 0 : t); Q(p[1], p[2], q[2], q[1], c, t); Q(p[2], p[3], q[3], q[2], c, t); Q(p[3], p[0], q[0], q[3], edge || c, edge ? 0 : t); Q(q[0], q[1], q[2], q[3], c, t);
}
const wheel = (A, x, z, r, w) => { for (const e of [-1, 1]) A.box(x - r, x + r, r * 0.4, r * 1.6, z - w, z + w, TYRE); A.box(x - r * 0.62, x + r * 0.62, 0, 2 * r, z - w, z + w, TYRE); };
/** edges softer than about 45 degrees are shaded round */
function smooth(g) {
  const p = g.attributes.position, n = g.attributes.normal, m = new Map(), key = (i) => `${Math.round(p.getX(i) * 200)},${Math.round(p.getY(i) * 200)},${Math.round(p.getZ(i) * 200)}`;
  for (let i = 0; i < p.count; i++) { const k = key(i); let l = m.get(k); if (!l) m.set(k, (l = [])); l.push(i); }
  const o = new Float32Array(p.count * 3); for (const l of m.values()) for (const i of l) { let x = 0, y = 0, z = 0; for (const j of l) { const d = n.getX(i) * n.getX(j) + n.getY(i) * n.getY(j) + n.getZ(i) * n.getZ(j); if (d > 0.68) { x += n.getX(j); y += n.getY(j); z += n.getZ(j); } } const q = Math.hypot(x, y, z) || 1; o.set([x / q, y / q, z / q], i * 3); }
  g.setAttribute('normal', new THREE.BufferAttribute(o, 3)); return g;
}
function windows(A, x0, x1, step, y, z, w, h) { for (let x = x0; x > x1; x -= step) { A.quad([x, y, z], [x - w, y, z], [x - w, y + h, z], [x, y + h, z], GLASS); A.quad([x - w, y, -z], [x, y, -z], [x, y + h, -z], [x - w, y + h, -z], GLASS); A.quad([x - w, y, z], [x, y, z], [x, y + h, z], [x - w, y + h, z], GLASS); A.quad([x, y, -z], [x - w, y, -z], [x - w, y + h, -z], [x, y + h, -z], GLASS); } }
function airliner(A) {   // 37 m long, 34 m span
  const S = [[18.82, 3.5, 0.03], [18.76, 3.5, 0.26], [18.5, 3.53, 0.56], [18.1, 3.6, 0.81], [17.6, 3.7, 1.05], [16.7, 3.85, 1.4], [15.6, 3.98, 1.72], [14, 4.08, 1.93], [12, 4.1, 1.98], [2, 4.1, 1.98], [-8, 4.1, 1.98], [-11, 4.25, 1.76], [-14, 4.6, 1.25], [-17, 4.98, 0.62], [-18.6, 5.15, 0.2]];
  tube(A, S, 18, 0,
    (x, a) => (x < -13 && Math.sin(a) > -0.3 ? [ONE, 1] : Math.sin(a) < -0.75 ? [GREY, 0] : [WHITE, 0]));
  for (const q of [[[17.3, 87.6], [16.6, 88], [16.35, 53], [17.05, 46]], [[17.0, 42.5], [16.28, 49.5], [15.8, 44], [16.3, 28.5]], [[16.2, 26.5], [15.7, 41.5], [15.2, 36.5], [15.35, 20.5]]]) pane(A, S, 18, q);
  windows(A, 12.2, -11, 0.95, 4.35, 2.0, 0.36, 0.46);
  for (const s of [-1, 1]) {
    for (const [x, w] of [[13.8, 0.85], [-12.2, 0.7]]) A.box(x - w, x, 3.35, 5.15, s * (x > 0 ? 1.95 : 1.56), s * (x > 0 ? 1.96 : 1.57), GREY);
    blade(A, [4.6, -3.2, 2.75, s * 1.6, 1.0], [-0.6, -3.6, 3.15, s * 6, 0.55], GREY, 0); blade(A, [-0.6, -3.6, 3.15, s * 6, 0.55], [-6.4, -7.9, 4.1, s * 16.6, 0.2], GREY, 0); blade(A, [-6.6, -7.9, 4.1, s * 16.6, 0.16], [-8, -8.7, 6.2, s * 17.1, 0.08], ONE, 1, [0, 0, 1]);
    tube(A, [[4.7, 1.75, 0.9], [4.3, 1.75, 1.06], [2.6, 1.75, 1.1], [0.6, 1.8, 0.8]], 14, s * 5.75, () => [ONE, 1]); tube(A, [[0.6, 1.8, 0.5], [-0.6, 1.8, 0.32]], 8, s * 5.75, () => [DARK, 0]); disc(A, 4.5, 1.75, s * 5.75, 0.95, DARK, 14); disc(A, 0.62, 1.8, s * 5.75, 0.78, DARK, 12); A.box(-1, 3, 2.6, 3.1, s * 5.75 - 0.14, s * 5.75 + 0.14, GREY);
    blade(A, [-13.6, -17.2, 5.0, s * 0.7, 0.4], [-17, -18.6, 5.6, s * 6.2, 0.14], GREY, 0); for (const x of [-1.6, -2.6]) wheel(A, x, s * 3.7, 0.56, 0.22); A.box(-2.2, -1.95, 0.6, 2.8, s * 3.55 - 0.12, s * 3.55 + 0.12, GREY);
  }
  blade(A, [-11.6, -17.4, 5.7, 0, 0.5], [-16.7, -18.9, 11.7, 0, 0.18], ONE, 1, [0, 0, 1]); for (const z of [-0.25, 0.25]) wheel(A, 13.2, z, 0.38, 0.12); A.box(13.05, 13.3, 0.4, 2.4, -0.1, 0.1, GREY);
}
function bizjet(A) {   // 16 m long, 17 m span
  const S = [[8.1, 1.64, 0.02], [8.05, 1.64, 0.14], [7.6, 1.68, 0.38], [6.6, 1.8, 0.68], [5.6, 1.95, 0.9], [4.4, 2.0, 0.97], [-2.5, 2.0, 0.97], [-5, 2.2, 0.7], [-7.6, 2.5, 0.2]];
  tube(A, S, 14, 0, (x, a) => (Math.sin(a) < -0.45 ? [ONE, 1] : [WHITE, 0]));
  for (const q of [[[6.65, 87], [5.95, 87.5], [5.75, 57], [6.4, 47]], [[6.35, 43], [5.68, 52.5], [5.05, 41], [5.35, 20]]]) pane(A, S, 14, q);
  windows(A, 3.4, -2.2, 1.05, 2.12, 0.985, 0.44, 0.34);
  for (const s of [-1, 1]) { blade(A, [1.6, -1.9, 1.25, s * 0.7, 0.42], [-1.3, -2.3, 1.75, s * 8.2, 0.12], GREY, 0); blade(A, [-1.4, -2.3, 1.75, s * 8.2, 0.1], [-2, -2.5, 2.7, s * 8.5, 0.05], ONE, 1, [0, 0, 1]);
    tube(A, [[-2.2, 2.5, 0.42], [-2.6, 2.5, 0.52], [-4, 2.5, 0.52], [-5.2, 2.5, 0.36]], 12, s * 1.65, () => [WHITE, 0]); disc(A, -2.35, 2.5, s * 1.65, 0.45, DARK, 12); disc(A, -5.18, 2.5, s * 1.65, 0.35, DARK); A.box(-4.2, -2.9, 2.4, 2.6, Math.min(s * 0.6, s * 1.3), Math.max(s * 0.6, s * 1.3), GREY);
    blade(A, [-7.3, -8.6, 5.1, 0, 0.16], [-8.3, -9, 5.15, s * 3.2, 0.07], WHITE, 0); wheel(A, -0.9, s * 1.6, 0.3, 0.12); A.box(-0.98, -0.82, 0.3, 1.3, s * 1.6 - 0.06, s * 1.6 + 0.06, GREY); }
  blade(A, [-4.6, -7.5, 2.7, 0, 0.3], [-7.2, -8.7, 5.1, 0, 0.14], ONE, 1, [0, 0, 1]); wheel(A, 5.4, 0, 0.24, 0.12); A.box(5.33, 5.47, 0.3, 1.2, -0.05, 0.05, GREY);
}
function light(A, high) {   // 8 m long, 11 m span: high wing with struts, or low wing
  tube(A, [[3.0, 1.32, 0.14], [2.85, 1.32, 0.42], [1.75, 1.38, 0.52], [1.2, 1.5, 0.56, 1.05], [0.75, 1.62, 0.57, 1.2], [-0.9, 1.6, 0.55, 1.2], [-1.8, 1.45, 0.4, 1.1], [-4.6, 1.42, 0.12, 1.3]], 12, 0, (x, a) => (x < 1.5 && x > -1.4 && Math.sin(a) > 0.28 && (Math.sin(a) < 0.97 || !high) ? [GLASS, 0] : Math.abs(Math.sin(a) + 0.25) < 0.3 ? [ONE, 1] : [WHITE, 0]));
  const y = high ? 2.3 : 1.02; for (const s of [-1, 1]) { blade(A, [0.95, -0.6, y, s * (high ? 0 : 0.35), 0.2], [0.85, -0.45, y + (high ? 0.1 : 0.42), s * 5.4, 0.12], WHITE, 0); if (high) { A.quad([0.35, 1.05, s * 0.5], [0.2, 1.05, s * 0.5], [0.2, 2.3, s * 2.7], [0.35, 2.3, s * 2.7], GREY); A.quad([0.2, 1.05, s * 0.5], [0.35, 1.05, s * 0.5], [0.35, 2.3, s * 2.7], [0.2, 2.3, s * 2.7], GREY); }
    blade(A, [-3.6, -4.5, 1.5, 0, 0.12], [-3.85, -4.55, 1.52, s * 1.7, 0.06], WHITE, 0); wheel(A, -0.35, s * 1.15, 0.2, 0.08); A.box(-0.42, -0.28, 0.3, 1.0, s * (high ? 0.85 : 1.15) - 0.05, s * (high ? 0.85 : 1.15) + 0.05, WHITE); }
  blade(A, [-3.1, -4.6, 1.6, 0, 0.14], [-4.2, -4.9, 2.85, 0, 0.07], ONE, 1, [0, 0, 1]); wheel(A, 2.1, 0, 0.18, 0.07); A.box(2.05, 2.15, 0.25, 1.0, -0.04, 0.04, GREY); A.box(3.02, 3.06, 0.42, 2.24, -0.07, 0.07, DARK);
}
/** len, half span and the paints of each kind */
export function parkedKit(Acc) {
  const mk = (f, ...a) => { const A = new Acc(); f(A, ...a); return smooth(A.geo()); };
  return { airliner: { geo: mk(airliner), l: 19, w: 17.5, cols: [0xc8141e, 0xc8141e, 0xc8141e, 0x1d3f8f, 0xd8621a, 0x15608a, 0x2b2f36, 0xe0a81a] }, bizjet: { geo: mk(bizjet), l: 9, w: 9, cols: [0x26344e, 0x7a1a24, 0x8c9094, 0x1c5a4a, 0xb08a3a] }, high: { geo: mk(light, true), l: 4.6, w: 5.6, cols: [0xb3201f, 0x1f4f9a, 0x2c7a48, 0xd8901a] }, low: { geo: mk(light, false), l: 4.6, w: 5.6, cols: [0x1f4f9a, 0xb3201f, 0x3a3f46, 0xe0b81a] } };
}
