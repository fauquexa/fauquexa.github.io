// Generic road vehicles for the traffic: no make, no model, only the type. x forward, y up, z right, y = 0 is the road, x = 0 the
// middle between the axles. Geometry only (material solid() of airprops.js). Painted faces carry aTint = 1 and white, so the
// instance colour tints them; everything else keeps its own colour. Only glass is near-black blue.
import * as THREE from 'three';
import { Acc } from './airprops.js?v=c1226r';

const C = (h) => new THREE.Color(h).toArray();
const GLASS = C(0x111a22), TYRE = C(0x141414), RIM = C(0xa9adb1), HUB = C(0x4a4b4d), DARK = C(0x222324), BLACK = C(0x191919), SEAL = C(0x2e2e30), UNDER = C(0x0e0e0e),
  GREY = C(0x8b8f92), STEEL = C(0x9a9fa4), LGREY = C(0xc9cbca), WHITE = C(0xe4e4e0), PLATE = C(0xf0f0ec), LAMP = [1, .93, .75], TAIL = [.62, .035, .025], AMBER = C(0xe08a10),
  SKIN = C(0xb98a6a), JACKET = C(0x2a2c31), JEANS = C(0x2b3a52), HELMET = C(0xd6d6d2), ALU = C(0x777b80), RUSTY = C(0x5a4438), BEIGE = C(0xb9ad92), RED = C(0xa8201a);
const PAINTED = [1, 1, 1];   // marker: takes the instance colour

// ------------------------------------------------------------------ faces
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
// a triangle wound so that it faces `out`; flat slivers are left away
function tri(A, a, b, c, col, out, glow = 0) {
  const n = cross(sub(b, a), sub(c, a)); if (dot(n, n) < 1e-10) return;
  const t = col === PAINTED ? 1 : 0; if (dot(n, out) >= 0) A.tri(a, b, c, col, t, glow); else A.tri(a, c, b, col, t, glow);
}
const quad = (A, a, b, c, d, col, out, glow) => { tri(A, a, b, c, col, out, glow); tri(A, a, c, d, col, out, glow); };
const UP = [0, 1, 0], DN = [0, -1, 0], FW = [1, 0, 0], BK = [-1, 0, 0], side = (s) => [0, 0, s];
// a hexahedron: bottom rectangle and top rectangle may differ; skip = letters of faces left out (t b f r l s: top bottom front rear left(-z) right(+z))
function hexa(A, y0, x0, x1, z0, z1, y1, X0, X1, Z0, Z1, col, skip = 'b', glow = 0) {
  const a = [x0, y0, z0], b = [x1, y0, z0], c = [x1, y0, z1], d = [x0, y0, z1], e = [X0, y1, Z0], f = [X1, y1, Z0], g = [X1, y1, Z1], h = [X0, y1, Z1];
  if (!skip.includes('t')) quad(A, e, f, g, h, col, UP, glow);
  if (!skip.includes('b')) quad(A, a, b, c, d, col, DN, glow);
  if (!skip.includes('f')) quad(A, b, c, g, f, col, FW, glow);
  if (!skip.includes('r')) quad(A, a, d, h, e, col, BK, glow);
  if (!skip.includes('l')) quad(A, a, b, f, e, col, side(-1), glow);
  if (!skip.includes('s')) quad(A, d, c, g, h, col, side(1), glow);
}
const box = (A, x0, x1, y0, y1, z0, z1, col, skip = '', glow = 0) => hexa(A, y0, x0, x1, z0, z1, y1, x0, x1, z0, z1, col, skip, glow);
const both = (f) => { f(1); f(-1); };
// a side view outline [[x, y], ...] (convex, in order) drawn across from -hw to hw; edgeCol(i) colours the band over edge i (null: left out)
function prism(A, pts, hw, col, edgeCol = () => col, capCol = col) {
  const n = pts.length, cx = pts.reduce((s, p) => s + p[0], 0) / n, cy = pts.reduce((s, p) => s + p[1], 0) / n, h = typeof hw === 'number' ? () => hw : hw;
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n], c = edgeCol(i); if (!c) continue;
    let nx = q[1] - p[1], ny = p[0] - q[0]; if (nx * ((p[0] + q[0]) / 2 - cx) + ny * ((p[1] + q[1]) / 2 - cy) < 0) { nx = -nx; ny = -ny; }
    quad(A, [p[0], p[1], -h(p)], [q[0], q[1], -h(q)], [q[0], q[1], h(q)], [p[0], p[1], h(p)], c, [nx, ny, 0]);
  }
  if (capCol) for (const s of [-1, 1]) for (let i = 1; i < n - 1; i++) tri(A, [pts[0][0], pts[0][1], s * h(pts[0])], [pts[i][0], pts[i][1], s * h(pts[i])], [pts[i + 1][0], pts[i + 1][1], s * h(pts[i + 1])], capCol, side(s));
}
// a road wheel at (x, z) on side s: tyre of n sides with a flat piece on the road, rim disc a little inside the sidewall
function wheel(A, x, z, r, wd, s, rim = RIM, rk = .66, n = 12, y = r, hub = true, back = true) {
  const R = r / Math.cos(Math.PI / n), P = (i, rr, dz) => { const a = -Math.PI / 2 + Math.PI / n + (i / n) * Math.PI * 2; return [x + Math.cos(a) * rr, y + Math.sin(a) * rr, z + s * dz]; };
  const o = wd / 2, ri = R * rk;
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + ((i + 1) / n) * Math.PI * 2;
    quad(A, P(i, R, -o), P(i + 1, R, -o), P(i + 1, R, o), P(i, R, o), TYRE, [Math.cos(a), Math.sin(a), 0]);
    quad(A, P(i, R, o), P(i + 1, R, o), P(i + 1, ri, o), P(i, ri, o), TYRE, side(s));
  }
  for (let i = 1; i < n - 1; i++) { tri(A, P(0, ri, o - .012), P(i, ri, o - .012), P(i + 1, ri, o - .012), rim, side(s)); if (back) tri(A, P(0, R, -o), P(i, R, -o), P(i + 1, R, -o), UNDER, side(-s)); }
  if (hub) { const h = ri * .3, q = (dx, dy) => [x + dx, y + dy, z + s * (o - .006)]; quad(A, q(h, 0), q(0, h), q(-h, 0), q(0, -h), HUB, side(s)); }
}
// normals: smooth over edges flatter than the crease angle, hard over sharper ones
function finish(A, crease = 38) {
  const g = A.geo(), p = g.attributes.position.array, n = p.length / 3, F = [], map = new Map(), key = (i) => `${Math.round(p[i * 3] * 500)},${Math.round(p[i * 3 + 1] * 500)},${Math.round(p[i * 3 + 2] * 500)}`, lim = Math.cos(crease * Math.PI / 180);
  for (let t = 0; t < n / 3; t++) {
    const v = (k) => [p[t * 9 + k * 3], p[t * 9 + k * 3 + 1], p[t * 9 + k * 3 + 2]], c = cross(sub(v(1), v(0)), sub(v(2), v(0))), l = Math.hypot(...c) || 1;
    F.push({ u: [c[0] / l, c[1] / l, c[2] / l], w: c });
    for (let k = 0; k < 3; k++) { const q = key(t * 3 + k); if (!map.has(q)) map.set(q, []); map.get(q).push(t); }
  }
  const nor = g.attributes.normal.array;
  for (let i = 0; i < n; i++) {
    const f = F[Math.floor(i / 3)], s = [0, 0, 0];
    for (const t of map.get(key(i))) { const h = F[t]; if (dot(h.u, f.u) > lim) { s[0] += h.w[0]; s[1] += h.w[1]; s[2] += h.w[2]; } }
    const l = Math.hypot(...s) || 1; nor[i * 3] = s[0] / l; nor[i * 3 + 1] = s[1] / l; nor[i * 3 + 2] = s[2] / l;
  }
  return g;
}
const lerp = (pts, x) => { if (x <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [a, b] = [pts[i - 1], pts[i]]; return a[1] + (b[1] - a[1]) * ((x - a[0]) / (b[0] - a[0] || 1)); } return pts[pts.length - 1][1]; };

// ------------------------------------------------------------------ the lower body: cross-sections along x
// Distances d are metres behind the nose. o: L, W, wb, fo (front overhang), r, g (ground clearance), top [[d, y]] (bonnet, waist, boot),
// taper [nose, tail] (how much narrower), lean [nose, tail] (the end face leans back at the top), clad (height of unpainted sills and arches)
function lower(A, o) {
  const hw = o.W / 2, xf = o.wb / 2 + o.fo, X = (d) => xf - d, axles = o.axles || [o.fo, o.fo + o.wb], R = o.r + (o.gap ?? .045), [kn, kt] = o.taper || [.13, .09], [ln, lt] = o.lean || [.09, .05];
  const wAt = (d) => hw * (1 - kn * Math.max(0, 1 - d / .75) ** 2 - kt * Math.max(0, 1 - (o.L - d) / .7) ** 2);
  const bAt = (d) => { let b = o.g + .1 * Math.max(0, 1 - d / .4) + .14 * Math.max(0, 1 - (o.L - d) / .5); for (const a of axles) { const k = Math.abs(d - a); if (k <= R + .001) b = Math.max(b, o.r + Math.sqrt(Math.max(0, R * R - k * k))); } return Math.min(b, lerp(o.top, d) - .1); };
  let ds = [0, .14, o.L - .14, o.L, ...o.top.map((p) => p[0])];
  for (const a of axles) for (const k of [-R - .012, -R * .86, -R * .42, R * .42, R * .86, R + .012]) ds.push(a + k);
  ds = ds.filter((d) => d >= 0 && d <= o.L).sort((a, b) => a - b);
  ds = ds.filter((d, i) => i === 0 || d - ds[i - 1] > .007);
  const inArch = (d) => axles.some((a) => Math.abs(d - a) < R + .02);
  const section = (d) => {
    const t = lerp(o.top, d), b = bAt(d), w = wAt(d), end = d < 1e-6 ? 1 : d > o.L - 1e-6 ? -1 : 0;
    const y1 = Math.min(Math.max(b + .06, o.clad ?? b + .1), t - .09), y2 = Math.max(y1 + .02, t - .15);
    const P = [[b, w - .045], [y1, w], [y2, w - .004], [t, w - .065], [t + (o.crown ?? .035), 0]];
    const back = end > 0 ? [ln * .35, 0, ln * .3, ln, ln + .03] : end < 0 ? [lt * .5, 0, 0, lt, lt + .02] : [0, 0, 0, 0, 0];
    return { d, P: P.map(([y, z], i) => [X(d) - end * back[i], y, z]) };
  };
  const S = ds.map(section), m = (p, s) => [p[0], p[1], p[2] * s];
  const skin = { 1: [], '-1': [] }, keep = (d, a, b, c, e, out) => { for (const end of [1, -1]) if ((end > 0 ? d : o.L - d) < .3) skin[end].push({ p: [a, b, c], out }, { p: [a, c, e], out }); };
  for (let i = 0; i + 1 < S.length; i++) {
    const a = S[i].P, b = S[i + 1].P, dm = (S[i].d + S[i + 1].d) / 2;
    for (const s of [-1, 1]) {
      for (let k = 0; k < 3; k++) quad(A, m(a[k], s), m(b[k], s), m(b[k + 1], s), m(a[k + 1], s), k === 0 && (o.clad || (o.archTrim && inArch(dm))) ? (o.cladCol || DARK) : PAINTED, [0, k === 2 ? 1 : 0, s]);
      quad(A, m(a[3], s), m(b[3], s), b[4], a[4], PAINTED, UP);
      for (let k = 0; k < 3; k++) keep(dm, m(a[k], s), m(b[k], s), m(b[k + 1], s), m(a[k + 1], s), [0, 0, s]);
    }
    quad(A, m(a[0], 1), m(b[0], 1), m(b[0], -1), m(a[0], -1), UNDER, DN);
  }
  for (const [s, out] of [[S[0], FW], [S[S.length - 1], BK]]) {   // nose and tail faces
    const P = s.P;
    for (let k = 0; k < 4; k++) { quad(A, m(P[k], 1), m(P[k + 1], 1), m(P[k + 1], -1), m(P[k], -1), k === 0 ? DARK : PAINTED, out); keep(s.d, m(P[k], 1), m(P[k + 1], 1), m(P[k + 1], -1), m(P[k], -1), out); }
  }
  // behind the wheels: the dark of the arches
  for (const a of axles) both((s) => { const z = s * (hw - .3), P = (k, y) => [X(a) + k, y, z]; const rr = R * 1.01; const pts = [P(-rr, o.g), P(-rr, o.r + rr * .4), P(-rr * .45, o.r + rr * .92), P(rr * .45, o.r + rr * .92), P(rr, o.r + rr * .4), P(rr, o.g)]; for (let i = 1; i < 5; i++) tri(A, pts[0], pts[i], pts[i + 1], UNDER, side(s)); });
  const za = hw - .2; quad(A, [X(axles[axles.length - 1]), .02, -za], [X(axles[0]), .02, -za], [X(axles[0]), .02, za], [X(axles[axles.length - 1]), .02, za], UNDER, UP);   // the shadow gap, well inside the body
  return { hw, X, xf, wF: wAt(0), wR: wAt(o.L), wAt, axles, skin };
}
// the part of a flat polygon where f(p) >= 0
function clip(P, f) {
  const Q = [];
  for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], u = f(a), v = f(b); if (u >= 0) Q.push(a); if ((u >= 0) !== (v >= 0)) { const k = u / (u - v); Q.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]); } }
  return Q;
}
// paint a piece of the skin of one end: between heights y0, y1 and z0..z1, no further than reach behind the foremost (rearmost) point
function patch(A, B, end, y0, y1, z0, z1, col, glow = 0, lift = .008, reach = .3) {
  const T = B.skin[end], xe = end * Math.max(...T.flatMap((t) => t.p.map((p) => end * p[0])));
  for (const t of T) {
    let P = t.p;
    for (const f of [(p) => p[1] - y0, (p) => y1 - p[1], (p) => p[2] - z0, (p) => z1 - p[2], (p) => reach - end * (xe - p[0])]) { P = clip(P, f); if (P.length < 3) break; }
    if (P.length < 3) continue;
    let n = cross(sub(t.p[1], t.p[0]), sub(t.p[2], t.p[0])); const l = Math.hypot(...n); if (l < 1e-9) continue; if (dot(n, t.out) < 0) n = n.map((v) => -v);
    const Q = P.map((p) => [p[0] + n[0] / l * lift, p[1] + n[1] / l * lift, p[2] + n[2] / l * lift]);
    for (let i = 1; i < Q.length - 1; i++) tri(A, Q[0], Q[i], Q[i + 1], col, t.out, glow);
  }
}
// lamps, grille, number plates. l: { head: [y0, y1, inner, outer], grille: [y0, y1, halfWidth], tail: [...], plateF, plateR }
function trim(A, B, o, l) {
  // nothing higher than the edge of the bonnet or the boot
  const tn = o.top[0][1] - .012, tt = o.top[o.top.length - 1][1] - .012, h1 = Math.min(l.head[1], tn), h0 = h1 - (l.head[1] - l.head[0]), t1 = Math.min(l.tail[1], tt), t0 = t1 - (l.tail[1] - l.tail[0]), [, , hi, ho] = l.head, [, , ti, to] = l.tail;
  for (const [end, y0, y1, inner, outer] of [[1, h0, h1, hi, ho], [-1, t0, t1, ti, to]]) {
    const col = end > 0 ? LAMP : TAIL, w = end > 0 ? B.wF : B.wR, z1 = outer > w - .14 ? 9 : outer, reach = (end > 0 ? .17 : .13) + (end > 0 ? o.lean?.[0] ?? .09 : o.lean?.[1] ?? .05);
    both((s) => {
      const lo = s > 0 ? inner : -z1, hi2 = s > 0 ? z1 : -inner;
      patch(A, B, end, y0, y1, lo, hi2, col, 1, .009, reach);
      if (end < 0) patch(A, B, end, y0 - .03, y0, lo, hi2, SEAL, 0, .007, reach);   // a dark lower edge, so red lamps show on red paint
    });
  }
  if (l.grille) { const g1 = Math.min(l.grille[1], tn - .02), g0 = g1 - (l.grille[1] - l.grille[0]); patch(A, B, 1, g0, g1, -l.grille[2], l.grille[2], l.grille[3] || BLACK); }
  if (l.intake !== 0) patch(A, B, 1, o.g + .14, o.g + .25, -B.wF * .7, B.wF * .7, BLACK);
  const pf = Math.min(l.plateF ?? (h0 - .13), h0 - .12), pr = l.plateR ?? (t0 - .18);
  patch(A, B, 1, pf, pf + .11, -.26, .26, PLATE, 0, .016); patch(A, B, -1, pr, pr + .11 + (l.sq ? .05 : 0), -.26, .26, PLATE, 0, .016);
}
// thin dark door gaps on the flank at distances d, from y0 to y1
function seams(A, B, o, ds, low, y1) { const R = o.r + (o.gap ?? .045) + .012; for (const d of ds) both((s) => { const x = B.X(d), z = s * (B.wAt(d) + .004); let y0 = low; for (const a of B.axles) { const k = Math.abs(d - a); if (k < R) y0 = Math.max(y0, o.r + Math.sqrt(R * R - k * k) + .02); } quad(A, [x - .007, y0, z], [x + .007, y0, z], [x + .007, y1, z * .999], [x - .007, y1, z * .999], SEAL, side(s)); }); }

// ------------------------------------------------------------------ the cabin: screens, roof and side windows
// c: ws (d of the windscreen foot), rf, rr (d of the roof's front and rear corner), rw (d of the rear window foot), yf, ym, yr (roof heights
// at front, middle, rear), beltF, beltR (waist height there), ib, it (how far inside the flank the foot and the roof edge stand),
// pillars [[d, width, col]], glassTo (d: side glass only ahead of this, painted behind), noRear, roofCol, post (side pillar colour)
function cabin(A, B, o, c) {
  const hw = B.hw, X = B.X, yb = (d) => lerp([[c.ws, c.beltF], [c.rw, c.beltR]], d), zb = (d) => Math.min(hw - (c.ib ?? .075), B.wAt(d) - .03), zt = hw - (c.it ?? .22), roof = c.roofCol || PAINTED;
  const F0 = [X(c.ws), c.beltF, zb(c.ws)], F1 = [X(c.rf), c.yf, zt], R1 = [X(c.rr), c.yr, zt], R0 = [X(c.rw), c.beltR, zb(c.rw)], dm = (c.rf + c.rr) / 2, M = [X(dm), c.ym, zt + .012], m = (p, s) => [p[0], p[1], p[2] * s];
  // windscreen and rear window between painted posts
  const screen = (P0, P1, post, out, glass) => {
    const g0 = [P0[0], P0[1] + .012, P0[2] - post], g1 = [P1[0], P1[1] - .018, P1[2] - post * .8];
    quad(A, m(g0, -1), m(g0, 1), m(g1, 1), m(g1, -1), glass, out);
    for (const s of [-1, 1]) quad(A, m(P0, s), m(g0, s), m(g1, s), m(P1, s), c.postF || PAINTED, out);
    quad(A, m(P0, -1), m(P0, 1), m(g0, 1), m(g0, -1), BLACK, out); quad(A, m(g1, -1), m(g1, 1), m(P1, 1), m(P1, -1), roof, out);
  };
  screen(F1 && F0, F1, .07, [1, 1, 0], GLASS);
  screen(R0, R1, c.cpost ?? .1, [-1, .6, 0], c.noRear ? PAINTED : GLASS);
  // roof: two bays, crowned across
  for (const [p, q] of [[F1, M], [M, R1]]) for (const s of [-1, 1]) {
    const pm = [p[0], p[1] + .035, 0], qm = [q[0], q[1] + .035, 0], pi = [p[0], p[1] + .027, p[2] * .65], qi = [q[0], q[1] + .027, q[2] * .65];
    quad(A, m(p, s), m(q, s), m(qi, s), m(pi, s), roof, [0, 1, s * .3]); quad(A, m(pi, s), m(qi, s), qm, pm, roof, UP);
  }
  for (const [p, out] of [[F1, [1, .5, 0]], [R1, [-1, .5, 0]]]) { const e = [[p[0], p[1], -p[2]], [p[0], p[1] + .027, -p[2] * .65], [p[0], p[1] + .035, 0], [p[0], p[1] + .027, p[2] * .65], [p[0], p[1], p[2]]]; for (let i = 1; i < 4; i++) tri(A, e[0], e[i], e[i + 1], roof, out); }
  // sides: a frame round the glass, the glass cut by the pillars
  const topY = (d) => lerp([[c.rf, c.yf], [dm, c.ym], [c.rr, c.yr]], d), z = (d, y) => { const k = Math.max(0, Math.min(1, (y - yb(d)) / (topY(d) - yb(d) || 1))); return zb(d) + (zt - zb(d)) * k; };
  const a = c.apost ?? .09, cp = c.cpost ?? .1, gt = c.gTop ?? .065, lo = .03;
  const bf = [c.ws + a * 1.3, yb(c.ws + a * 1.3) + lo], tf = [c.rf + .05, c.yf - gt], tr = [c.rr - cp * .6, c.yr - gt], br = [c.rw - cp * 1.6, yb(c.rw - cp * 1.6) + lo], tm = [dm, c.ym - gt];
  const P = (p, s, d = 0) => [X(p[0]), p[1], s * (z(p[0], p[1]) + d)];
  const n = c.glassTo ?? 1e9, pil = c.pillars || [];
  for (const s of [-1, 1]) {
    const out = [0, .35, s];
    // frame: below, front post, above (two bays), rear post
    quad(A, m(F0, s), m(R0, s), P(br, s), P(bf, s), c.sill || PAINTED, out);
    quad(A, m(F0, s), P(bf, s), P(tf, s), m(F1, s), c.postF || PAINTED, out);
    quad(A, m(F1, s), P(tf, s), P(tm, s), m(M, s), roof, out); quad(A, m(M, s), P(tm, s), P(tr, s), m(R1, s), roof, out);
    quad(A, m(R1, s), P(tr, s), P(br, s), m(R0, s), c.postR || PAINTED, out);
    // panes: cuts along d
    const cuts = [];
    for (const [d, w, col] of pil) cuts.push([d - w / 2, col || BLACK], [d + w / 2, null]);
    if (n < c.rw) cuts.push([n, PAINTED]);
    cuts.sort((p, q) => p[0] - q[0]);
    const bot = (d) => Math.max(bf[0], Math.min(br[0], d)), top = (d) => Math.max(tf[0], Math.min(tr[0], d));
    const at = (d, upper) => (upper ? [top(d), topY(top(d)) - gt] : [bot(d), yb(bot(d)) + lo]);
    let from = 0, col = GLASS;
    for (const [d, next] of [...cuts, [99, null]]) {
      const x0 = from, x1 = d; from = d;
      for (const [u, v] of x0 < dm && x1 > dm ? [[x0, dm], [dm, x1]] : [[x0, x1]]) quad(A, P(at(u, 0), s), P(at(v, 0), s), P(at(v, 1), s), P(at(u, 1), s), col, out);
      col = next || (d >= n ? PAINTED : GLASS);
    }
  }
  return { zt, zb, F0, F1, R1 };
}
function mirrors(A, B, d, y, col = PAINTED, big = 1) { both((s) => { const x = B.X(d), w = B.wAt(d); hexa(A, y - .02 * big, x - .09, x + .06, s * (w - .02), s * (w + .15 * big), y + .11 * big, x - .08, x + .03, s * (w - .02), s * (w + .14 * big), col, ''); }); }

// ------------------------------------------------------------------ passenger cars from one description
function car(o) {
  return () => {
    const A = new Acc(), B = lower(A, o), c = o.cab, zw = B.hw - (o.tw ?? .11);
    for (const d of B.axles) both((s) => wheel(A, B.X(d), s * zw, o.r, o.tw ? o.tw * 1.9 : .21, s, o.rim || RIM, o.rk || .7, 12, o.r, true, false));
    if (c) { cabin(A, B, o, c); mirrors(A, B, c.ws + .1, c.beltF + .02, o.mirror || PAINTED); }
    trim(A, B, o, o.lamps);
    if (o.seams) seams(A, B, o, o.seams, o.clad || o.g + .08, (c ? Math.min(c.beltF, c.beltR) : .9) - .04);
    o.extra?.(A, B, o);
    return finish(A);
  };
}
// each: L, W, H, wb, fo = front overhang, r = wheel radius, g = clearance, top = bonnet and waist line, cab = see cabin()
const CAR = {
  city: { L: 3.6, W: 1.65, wb: 2.42, fo: .6, r: .29, g: .17, top: [[0, .72], [.14, .87], [.64, 1.0], [3.47, 1.06], [3.6, 1.0]], lean: [.1, .03], taper: [.14, .06],
    cab: { ws: .64, rf: 1.34, rr: 3.28, rw: 3.57, yf: 1.53, ym: 1.575, yr: 1.52, beltF: 1.0, beltR: 1.07, it: .2, pillars: [[2.05, .09], [3.0, .1, PAINTED]] },
    lamps: { head: [.7, .83, .36, .72], tail: [.86, 1.12, .54, .76], grille: [.57, .65, .28], plateR: .7 }, seams: [.9, 2.05] },
  hatchS: { L: 4.05, W: 1.75, wb: 2.55, fo: .8, r: .31, g: .17, top: [[0, .66], [.25, .8], [1.05, .93], [3.9, 1.03], [4.05, .95]],
    cab: { ws: 1.05, rf: 1.93, rr: 3.45, rw: 3.98, yf: 1.42, ym: 1.45, yr: 1.38, beltF: .93, beltR: 1.04, pillars: [[2.45, .09], [3.32, .08, PAINTED]] },
    lamps: { head: [.66, .75, .36, .76], tail: [.82, .96, .42, .8], grille: [.57, .68, .34], plateR: .66 }, seams: [1.25, 2.45, 3.3] },
  hatchC: { L: 4.3, W: 1.8, wb: 2.65, fo: .86, r: .32, g: .17, top: [[0, .66], [.3, .8], [1.22, .95], [4.14, 1.05], [4.3, .96]],
    cab: { ws: 1.22, rf: 2.12, rr: 3.55, rw: 4.2, yf: 1.43, ym: 1.465, yr: 1.4, beltF: .95, beltR: 1.06, cpost: .3, pillars: [[2.68, .09]] },
    lamps: { head: [.66, .74, .34, .8], tail: [.84, .98, .34, .82], grille: [.67, .72, .34], plateR: .68 }, seams: [1.45, 2.68, 3.55] },
  evbox: { L: 4.26, W: 1.81, wb: 2.77, fo: .77, r: .345, g: .17, top: [[0, .7], [.22, .86], [.92, 1.0], [4.12, 1.09], [4.26, 1.0]], lean: [.14, .05], rk: .72,
    cab: { ws: .92, rf: 1.95, rr: 3.55, rw: 4.18, yf: 1.54, ym: 1.575, yr: 1.51, beltF: 1.0, beltR: 1.11, apost: .11, postF: BLACK, roofCol: BLACK, pillars: [[2.55, .09], [3.5, .14]] },
    lamps: { head: [.72, .79, .3, .82], tail: [.9, 1.03, .1, .82], plateF: .5, plateR: .7 }, seams: [1.35, 2.55, 3.45] },
  saloon: { L: 4.7, W: 1.83, wb: 2.83, fo: .9, r: .33, g: .16, top: [[0, .64], [.3, .77], [1.38, .94], [3.9, 1.03], [4.12, 1.09], [4.62, 1.07], [4.7, .98]], lean: [.08, .03],
    cab: { ws: 1.38, rf: 2.33, rr: 3.3, rw: 4.14, yf: 1.405, ym: 1.44, yr: 1.38, beltF: .94, beltR: 1.07, cpost: .13, pillars: [[2.82, .09]] },
    lamps: { head: [.64, .72, .34, .82], tail: [.84, .97, .34, .84], grille: [.55, .72, .3], plateR: .7 }, seams: [1.62, 2.82, 3.8] },
  saloonL: { L: 5.02, W: 1.9, wb: 2.98, fo: .92, r: .35, g: .16, top: [[0, .66], [.3, .8], [1.58, .97], [4.15, 1.05], [4.37, 1.11], [4.93, 1.08], [5.02, .98]], lean: [.08, .03], rk: .7,
    cab: { ws: 1.58, rf: 2.55, rr: 3.55, rw: 4.4, yf: 1.425, ym: 1.465, yr: 1.4, beltF: .97, beltR: 1.09, cpost: .15, pillars: [[3.05, .09]] },
    lamps: { head: [.66, .74, .38, .86], tail: [.87, .99, .3, .88], grille: [.56, .75, .34], plateR: .72 }, seams: [1.82, 3.05, 4.08] },
  evfast: { L: 4.72, W: 1.87, wb: 2.88, fo: .86, r: .34, g: .16, top: [[0, .62], [.35, .76], [1.2, .92], [3.9, 1.05], [4.45, 1.12], [4.66, 1.09], [4.72, .98]], lean: [.14, .03], rk: .72,
    cab: { ws: 1.2, rf: 2.22, rr: 3.05, rw: 4.34, yf: 1.41, ym: 1.45, yr: 1.4, beltF: .92, beltR: 1.1, cpost: .16, it: .25, roofCol: GLASS, postF: BLACK, sill: BLACK, pillars: [[2.72, .09]] },
    lamps: { head: [.62, .69, .46, .84], tail: [.9, 1.0, .46, .86], intake: 1, plateF: .42, plateR: .74 }, seams: [1.5, 2.72, 3.75] },
  estate: { L: 4.72, W: 1.83, wb: 2.71, fo: .92, r: .33, g: .16, top: [[0, .65], [.3, .79], [1.33, .95], [4.58, 1.06], [4.72, .96]], lean: [.08, .04],
    cab: { ws: 1.33, rf: 2.22, rr: 4.18, rw: 4.66, yf: 1.43, ym: 1.47, yr: 1.42, beltF: .95, beltR: 1.07, pillars: [[2.74, .09], [3.76, .08]] },
    lamps: { head: [.66, .74, .36, .82], tail: [.86, 1.02, .42, .84], grille: [.57, .72, .32], plateR: .7 }, seams: [1.55, 2.74, 3.68],
    extra: (A, B) => both((s) => box(A, B.X(4.0), B.X(2.4), 1.475, 1.505, s * .56, s * .6, DARK, 'b')) },
  suvS: { L: 4.2, W: 1.8, wb: 2.6, fo: .84, r: .34, g: .2, top: [[0, .78], [.25, .92], [1.15, 1.06], [4.05, 1.14], [4.2, 1.05]], clad: .42, archTrim: 1,
    cab: { ws: 1.15, rf: 2.0, rr: 3.55, rw: 4.1, yf: 1.57, ym: 1.6, yr: 1.52, beltF: 1.06, beltR: 1.17, cpost: .24, pillars: [[2.55, .09]] },
    lamps: { head: [.79, .87, .4, .8], tail: [.95, 1.1, .46, .82], grille: [.66, .82, .34], plateR: .76 }, seams: [1.38, 2.55, 3.38],
    extra: (A, B) => both((s) => box(A, B.X(3.45), B.X(2.2), 1.6, 1.635, s * .57, s * .61, STEEL, 'b')) },
  suvM: { L: 4.55, W: 1.86, wb: 2.69, fo: .9, r: .36, g: .21, top: [[0, .83], [.22, .97], [1.22, 1.1], [4.42, 1.17], [4.55, 1.08]], clad: .44, archTrim: 1, lean: [.07, .05],
    cab: { ws: 1.22, rf: 2.1, rr: 3.98, rw: 4.48, yf: 1.64, ym: 1.67, yr: 1.61, beltF: 1.1, beltR: 1.19, it: .2, pillars: [[2.66, .1], [3.62, .09]] },
    lamps: { head: [.84, .93, .38, .84], tail: [1.0, 1.14, .46, .86], grille: [.68, .89, .36], plateR: .8 }, seams: [1.45, 2.66, 3.55],
    extra: (A, B) => both((s) => box(A, B.X(3.85), B.X(2.25), 1.68, 1.72, s * .6, s * .65, STEEL, 'b')) },
  suvL: { L: 4.95, W: 1.99, wb: 2.98, fo: .92, r: .39, g: .23, top: [[0, .9], [.25, 1.06], [1.45, 1.18], [4.82, 1.24], [4.95, 1.14]], clad: .46, archTrim: 1, lean: [.07, .06], rk: .7,
    cab: { ws: 1.45, rf: 2.32, rr: 4.35, rw: 4.88, yf: 1.73, ym: 1.76, yr: 1.69, beltF: 1.18, beltR: 1.27, it: .21, pillars: [[2.95, .11], [4.02, .1]] },
    lamps: { head: [.9, .99, .42, .9], tail: [1.07, 1.2, .4, .92], grille: [.72, .98, .42], plateR: .86 }, seams: [1.7, 2.95, 3.9],
    extra: (A, B) => both((s) => box(A, B.X(4.2), B.X(2.5), 1.775, 1.815, s * .64, s * .7, STEEL, 'b')) },
  offroad: { L: 4.62, W: 1.93, wb: 2.85, fo: .82, r: .4, g: .27, top: [[0, 1.0], [.1, 1.09], [1.3, 1.17], [4.54, 1.19], [4.62, 1.15]], clad: .52, archTrim: 1, taper: [.04, .02], lean: [.02, .0], crown: .012, mirror: BLACK,
    cab: { ws: 1.32, rf: 1.56, rr: 4.48, rw: 4.56, yf: 1.86, ym: 1.89, yr: 1.86, beltF: 1.17, beltR: 1.19, ib: .06, it: .13, apost: .06, cpost: .09, pillars: [[2.45, .12], [3.45, .11, PAINTED]] },
    lamps: { head: [.84, .99, .56, .8], tail: [.66, .92, .72, .86], grille: [.76, 1.0, .44], plateF: .6, plateR: .72 }, seams: [1.38, 2.45, 3.42],
    extra: (A, B) => {   // the spare on the back door, the steps below the doors
      both((s) => patch(A, B, -1, .925, .99, s * .72, s * .86, AMBER, 1, .01));
      const x = B.X(4.62); drumX(A, x - .13, x + .0, 1.06, .02, .39, 12, BLACK, RIM);
      both((s) => box(A, B.X(3.1), B.X(1.45), .34, .39, s * .84, s * 1.0, DARK));
    } },
  alpine: { L: 3.41, W: 1.65, wb: 2.16, fo: .62, r: .3, g: .25, tw: .09, top: [[0, .82], [.1, .9], [.86, .96], [3.34, 1.0], [3.41, .96]], clad: .45, taper: [.04, .03], lean: [.03, .01], crown: .012, mirror: BLACK, rim: LGREY,
    cab: { ws: .9, rf: 1.22, rr: 3.2, rw: 3.36, yf: 1.54, ym: 1.565, yr: 1.54, beltF: .96, beltR: 1.0, ib: .05, it: .12, apost: .055, cpost: .08, postF: PAINTED, pillars: [[2.12, .1, PAINTED]] },
    lamps: { head: [.68, .81, .48, .68], tail: [.66, 1.0, .62, .75], grille: [.66, .82, .42], intake: 0, plateF: .5, plateR: .68 }, seams: [1.0, 2.1],
    extra: (A, B) => { both((s) => box(A, B.X(3.0), B.X(1.3), 1.585, 1.62, s * .52, s * .56, DARK)); patch(A, B, 1, .42, .56, -B.wF, B.wF, DARK, 0, .03); patch(A, B, -1, .46, .58, -B.wR, B.wR, DARK, 0, .02); } },
  coupe: { L: 4.6, W: 1.86, wb: 2.82, fo: .87, r: .34, g: .14, top: [[0, .6], [.35, .73], [1.65, .92], [3.9, .99], [4.15, 1.04], [4.53, 1.03], [4.6, .93]], lean: [.14, .04], rk: .72,
    cab: { ws: 1.65, rf: 2.58, rr: 3.08, rw: 4.12, yf: 1.355, ym: 1.385, yr: 1.34, beltF: .92, beltR: 1.02, it: .27, cpost: .14, pillars: [[3.18, .07]] },
    lamps: { head: [.58, .65, .44, .84], tail: [.82, .91, .4, .86], grille: [.45, .66, .28], plateF: .34, plateR: .66 }, seams: [1.8, 3.25] },
  roadster: { L: 3.92, W: 1.74, wb: 2.31, fo: .8, r: .31, g: .13, top: [[0, .55], [.3, .68], [1.0, .8], [1.62, .86], [3.0, .86], [3.3, .93], [3.82, .9], [3.92, .8]], lean: [.12, .04], crown: .02, rk: .72,
    lamps: { head: [.53, .6, .38, .74], tail: [.66, .76, .34, .76], grille: [.34, .48, .3], intake: 0, plateF: .3, plateR: .48 }, seams: [1.7, 2.85],
    extra: (A, B) => {
      const X = B.X, zz = .62;
      quad(A, [X(1.72), .9, -zz], [X(2.95), .9, -zz], [X(2.95), .9, zz], [X(1.72), .9, zz], BLACK, UP);   // the open cockpit
      // windscreen in its frame
      const lo = [X(1.62), .87], hi = [X(2.08), 1.22];
      quad(A, [lo[0], lo[1], -.7], [lo[0], lo[1], .7], [hi[0], hi[1], .6], [hi[0], hi[1], -.6], GLASS, [1, 1, 0]);
      quad(A, [hi[0], hi[1], -.6], [hi[0], hi[1], .6], [hi[0] - .06, hi[1] + .04, .6], [hi[0] - .06, hi[1] + .04, -.6], BLACK, [1, 1, 0]);
      both((s) => quad(A, [lo[0], lo[1], s * .7], [lo[0] - .1, lo[1], s * .71], [hi[0] - .08, hi[1] + .02, s * .6], [hi[0], hi[1], s * .6], BLACK, side(s)));
      both((s) => { hexa(A, .88, X(2.98), X(2.78), s * .14, s * .56, 1.14, X(3.04), X(2.92), s * .18, s * .52, DARK); hexa(A, .9, X(3.3), X(2.98), s * .18, s * .5, 1.04, X(3.18), X(3.04), s * .24, s * .44, PAINTED); });
      // the driver, on the left: back, broad shoulders, neck and head low behind the screen
      hexa(A, .86, X(2.84), X(2.5), -.52, -.16, 1.02, X(2.86), X(2.58), -.6, -.08, RED);
      hexa(A, 1.02, X(2.86), X(2.58), -.6, -.08, 1.11, X(2.82), X(2.64), -.5, -.18, RED);
      box(A, X(2.76), X(2.68), 1.1, 1.14, -.38, -.3, SKIN, 'tb');
      ball(A, X(2.72), 1.215, -.34, .105, SKIN, HUB);
      both((s) => { const z = -.34 + s * .2; quad(A, [X(2.66), 1.06, z - .05], [X(2.2), .98, z - .05], [X(2.2), .98, z + .05], [X(2.66), 1.06, z + .05], RED, UP); });
      mirrors(A, B, 1.78, .9);
    } },
  mpv: { L: 4.45, W: 1.83, wb: 2.76, fo: .9, r: .33, g: .17, top: [[0, .7], [.25, .86], [.95, 1.0], [4.3, 1.09], [4.45, 1.0]],
    cab: { ws: .95, rf: 2.05, rr: 3.95, rw: 4.39, yf: 1.61, ym: 1.65, yr: 1.57, beltF: 1.0, beltR: 1.11, it: .2, apost: .12, pillars: [[1.72, .1, PAINTED], [2.66, .09], [3.6, .08]] },
    lamps: { head: [.72, .82, .36, .82], tail: [.92, 1.1, .5, .84], grille: [.6, .76, .32], plateR: .72 }, seams: [1.35, 2.66, 3.55],
    extra: (A, B) => both((s) => box(A, B.X(3.8), B.X(2.2), 1.665, 1.7, s * .58, s * .62, STEEL, 'b')) },
  retro: { L: 4.6, W: 1.71, wb: 2.67, fo: .8, r: .31, g: .18, top: [[0, .77], [.08, .83], [1.33, .91], [3.55, .95], [3.75, 1.0], [4.56, .98], [4.6, .94]], taper: [.06, .05], lean: [.04, .02], crown: .012, mirror: BLACK, clad: .42, rk: .62,
    cab: { ws: 1.33, rf: 2.08, rr: 3.15, rw: 3.72, yf: 1.39, ym: 1.415, yr: 1.38, beltF: .91, beltR: .99, ib: .06, it: .17, apost: .07, cpost: .12, sill: BLACK, pillars: [[2.6, .09]] },
    lamps: { head: [.63, .75, .42, .76], tail: [.68, .86, .4, .78], grille: [.63, .76, .36], intake: 0, plateF: .46, plateR: .68 }, seams: [2.6, 3.45],
    extra: (A, B) => { patch(A, B, 1, .48, .57, -B.wF - .02, B.wF + .02, DARK, 0, .025); patch(A, B, -1, .52, .62, -B.wR - .02, B.wR + .02, DARK, 0, .025); } },
  camper: { L: 4.9, W: 1.9, wb: 3.0, fo: .88, r: .34, g: .2, top: [[0, .8], [.18, .98], [.72, 1.1], [4.82, 1.16], [4.9, 1.1]], lean: [.1, .02], taper: [.1, .04],
    cab: { ws: .72, rf: 1.65, rr: 4.76, rw: 4.86, yf: 1.86, ym: 1.89, yr: 1.86, beltF: 1.1, beltR: 1.16, ib: .045, it: .13, apost: .1, cpost: .1, pillars: [[1.95, .11], [3.1, .1, PAINTED], [4.05, .1, PAINTED]] },
    lamps: { head: [.8, .93, .42, .86], tail: [.86, 1.36, .76, .92], grille: [.74, .89, .4], plateF: .56, plateR: .8 }, seams: [1.0, 2.05, 3.15],
    extra: (A, B) => box(A, B.X(4.6), B.X(1.9), 1.915, 1.975, -.7, .7, LGREY, 'b') },   // the folded pop-up roof
};
// the leading edge of the bonnet as high as on the real thing
for (const o of Object.values(CAR)) o.top[0] = [0, Math.min(o.top[0][1] + .06, o.top[1][1] - .035)];
// a drum along x (spare wheel)
function drumX(A, x0, x1, y, z, r, n, col, cap) {
  const P = (i, x, k = 1) => { const a = (i / n) * Math.PI * 2; return [x, y + Math.sin(a) * r * k, z + Math.cos(a) * r * k]; };
  for (let i = 0; i < n; i++) { const a = ((i + .5) / n) * Math.PI * 2; quad(A, P(i, x0), P(i + 1, x0), P(i + 1, x1), P(i, x1), col, [0, Math.sin(a), Math.cos(a)]); }
  for (let i = 1; i < n - 1; i++) { tri(A, P(0, x0), P(i, x0), P(i + 1, x0), col, BK); tri(A, P(0, x0 - .006, .55), P(i, x0 - .006, .55), P(i + 1, x0 - .006, .55), cap, BK); }
}
// a small round head or helmet: two rings and two poles
function ball(A, x, y, z, r, col, top = col) {
  const n = 6, ring = (k, h) => Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * 6.2832) * r * k, y + h * r, z + Math.sin((i / n) * 6.2832) * r * k]), a = ring(.86, -.5), b = ring(.86, .45);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, o = [a[i][0] + a[j][0] - 2 * x, 0, a[i][2] + a[j][2] - 2 * z]; quad(A, a[i], a[j], b[j], b[i], col, o); tri(A, b[i], b[j], [x, y + r, z], top, [o[0], 1, o[2]]); tri(A, a[i], a[j], [x, y - r * .9, z], col, [o[0], -1, o[2]]); }
}

// ------------------------------------------------------------------ vans, pick-up and lorries
// a cab seen from the side (x0 rear .. x1 nose): lofted with the screen leaning back, side windows, lamps, bumper
function cabOver(A, o) {
  const { x0, x1, y0, ym, y1, hw, lean = .18, col = PAINTED, bonnet = 0 } = o, top = hw - .07, xs = x1 - .05, xn = x1 + bonnet;
  hexa(A, y0, x0, x1, -hw, hw, ym, x0, xs, -hw, hw, col, 'bt');                                   // lower cab
  hexa(A, ym, x0, xs, -hw, hw, y1 - .12, x0, x1 - lean, -top, top, col, 'bt');                  // window storey
  hexa(A, y1 - .12, x0, x1 - lean, -top, top, y1, x0 + .1, x1 - lean - .18, -top + .1, top - .1, col, 'b'); // roof
  const at = (y) => xs + (x1 - lean - xs) * ((y - ym) / (y1 - .12 - ym)), zAt = (y) => hw + (top - hw) * ((y - ym) / (y1 - .12 - ym));
  const g0 = ym + .08, g1 = y1 - .24;
  quad(A, [at(g0) + .01, g0, -zAt(g0) + .08], [at(g0) + .01, g0, zAt(g0) - .08], [at(g1) + .01, g1, zAt(g1) - .08], [at(g1) + .01, g1, -zAt(g1) + .08], GLASS, [1, .3, 0]);
  both((s) => {
    const d0 = o.door ?? .95;
    quad(A, [at(g0) - d0, g0, s * (zAt(g0) + .006)], [at(g0) - .09, g0, s * (zAt(g0) + .006)], [at(g1) - .1, g1, s * (zAt(g1) + .006)], [at(g1) - d0, g1, s * (zAt(g1) + .006)], GLASS, side(s));
    quad(A, [at(g0) - d0 - .09, y0 + .12, s * (hw + .005)], [at(g0) - d0 - .07, y0 + .12, s * (hw + .005)], [at(g0) - d0 - .07, ym, s * (hw + .005)], [at(g0) - d0 - .09, ym, s * (hw + .005)], SEAL, side(s));
    const m = o.mir ?? .14, mx = at(g0) - .02;
    box(A, mx - .05, mx + .03, ym + .02, ym + (o.mh ?? .34), s * (hw + m - .05), s * (hw + m + .07), BLACK);
    box(A, mx - .03, mx - .005, ym + .05, ym + .09, s * (hw - .02), s * (hw + m - .05), BLACK, 'ls');
    const ly = o.ly ?? y0 + .2;
    quad(A, [xn + .006, ly, s * (hw - .42)], [xn + .006, ly, s * (hw - .08)], [xn - .002, ly + .15, s * (hw - .08)], [xn - .002, ly + .15, s * (hw - .42)], LAMP, FW, 1);
  });
  if (bonnet) hexa(A, y0, x1 - .05, xn, -hw + .02, hw - .02, ym, x1 - .06, xn - .1, -hw + .08, hw - .08, col, 'b');
  box(A, xn - .06, xn + .05, y0 - .04, y0 + (o.bh ?? .18), -hw - .005, hw + .005, o.bumper || DARK);
  quad(A, [xn + .06, y0, -.26], [xn + .06, y0, .26], [xn + .06, y0 + .11, .26], [xn + .06, y0 + .11, -.26], PLATE, FW);
  if (o.grille !== 0 && !bonnet) quad(A, [x1 - .012, (o.ly ?? y0 + .2) + .18, -hw * .6], [x1 - .012, (o.ly ?? y0 + .2) + .18, hw * .6], [xs + .006, ym - .06, hw * .6], [xs + .006, ym - .06, -hw * .6], BLACK, FW);
}
const rearLights = (A, x, y, w, h = .14, ww = .24) => both((s) => { quad(A, [x, y, s * (w - ww)], [x, y, s * w], [x, y + h, s * w], [x, y + h, s * (w - ww)], TAIL, BK, 1); });
const rearPlate = (A, x, y) => quad(A, [x, y, -.26], [x, y, .26], [x, y + .16, .26], [x, y + .16, -.26], PLATE, BK);
const guard = (A, x, z, r, s, col = DARK, w = .3) => {   // a mudguard over a lorry wheel
  const P = (a, rr, dz) => [x + Math.cos(a) * rr, r + Math.sin(a) * rr, z + s * dz], R = r * 1.14;
  for (let i = 0; i < 4; i++) { const a = .3 + i * .635, b = a + .635; quad(A, P(a, R, -w / 2), P(b, R, -w / 2), P(b, R, w / 2 + .02), P(a, R, w / 2 + .02), col, [Math.cos((a + b) / 2), Math.sin((a + b) / 2), 0]); }
};
function axle(A, x, z, r, wd, rim = RIM) { both((s) => wheel(A, x, s * z, r, wd, s, rim, .6)); box(A, x - .07, x + .07, r - .07, r + .07, -z, z, DARK, 'ls'); }

function van() {   // high-roof delivery van, 5.95 m
  const A = new Acc(), o = { L: 5.95, W: 2.02, wb: 3.66, fo: 1.0, r: .35, g: .28, top: [[0, .9], [.18, 1.08], [.95, 1.27], [5.89, 1.27], [5.95, 1.22]], taper: [.12, .02], lean: [.12, .0], clad: .5, archTrim: 1, crown: 0, gap: .06 };
  const B = lower(A, o); for (const d of B.axles) both((s) => wheel(A, B.X(d), s * (B.hw - .13), o.r, .23, s, LGREY, .62));
  cabin(A, B, o, { ws: .95, rf: 1.62, rr: 1.95, rw: 1.95, yf: 2.14, ym: 2.17, yr: 2.17, beltF: 1.27, beltR: 1.27, ib: .03, it: .1, apost: .08, noRear: 1, cpost: .03 });
  // the load space: one tall body behind the cab
  const x0 = B.X(5.94), x1 = B.X(1.95), x2 = B.X(1.55);
  hexa(A, 1.27, x0, x1, -.99, .99, 2.45, x0, x1, -.95, .95, PAINTED, 'bt');
  hexa(A, 2.45, x0, x1, -.95, .95, 2.62, x0 + .12, x1 - .06, -.82, .82, PAINTED, 'b');
  prism(A, [[x1, 2.17], [x2, 2.17], [x1, 2.45]], .91, PAINTED, (i) => (i === 0 ? null : PAINTED));
  both((s) => { for (const d of [2.1, 3.55]) { const x = B.X(d); quad(A, [x - .008, .52, s * 1.015], [x + .008, .52, s * 1.015], [x + .008, 2.3, s * .965], [x - .008, 2.3, s * .965], SEAL, side(s)); } quad(A, [B.X(5.1), 1.32, s * 1.0], [B.X(3.6), 1.32, s * 1.0], [B.X(3.6), 1.36, s * 1.0], [B.X(5.1), 1.36, s * 1.0], SEAL, side(s)); });
  quad(A, [x0 - .006, .6, -.008], [x0 - .006, .6, .008], [x0 - .006, 2.4, .008], [x0 - .006, 2.4, -.008], SEAL, BK);
  rearLights(A, x0 - .01, .72, .96, .66, .13); rearPlate(A, x0 - .012, .78);
  box(A, x0 - .1, x0 + .06, .4, .55, -.95, .95, DARK);
  mirrors(A, B, 1.08, 1.3, BLACK, 1.45);
  trim(A, B, o, { head: [.86, .99, .48, .88], tail: [.6, .66, .7, .9], grille: [.66, .9, .42], plateF: .56, plateR: .62, intake: 1 });
  return finish(A);
}
function pickup() {   // craftsman's tipper on a van chassis, single cab, 5.6 m
  const A = new Acc(), a = 1.7;
  axle(A, a, .86, .36, .24, LGREY); both((s) => wheel(A, -a, s * .82, .36, .34, s, LGREY, .6)); box(A, -a - .07, -a + .07, .29, .43, -.82, .82, DARK, 'ls');
  cabOver(A, { x0: .75, x1: 2.34, bonnet: .42, y0: .5, ym: 1.36, y1: 2.14, hw: .99, lean: .45, ly: .9, door: .85, mir: .17 });
  quad(A, [2.766, .72, -.5], [2.766, .72, .5], [2.69, 1.12, .48], [2.69, 1.12, -.48], BLACK, FW);
  both((s) => { guard(A, a, s * .88, .36, s, DARK, .28); guard(A, -a, s * .82, .36, s, DARK, .34); });
  box(A, -2.6, .75, .52, .72, -.45, .45, DARK); box(A, .3, .75, .36, .72, -.9, .9, DARK);
  // the tipper bed: floor and three low sides, headboard with a rack
  box(A, -2.85, .66, .82, .92, -1.04, 1.04, ALU);
  both((s) => { box(A, -2.85, .66, .92, 1.32, s * .99, s * 1.05, PAINTED); box(A, -2.85, .66, 1.32, 1.36, s * .98, s * 1.06, STEEL, 'b'); box(A, -1.1, -1.04, .92, 1.33, s * 1.035, s * 1.065, STEEL); });
  box(A, -2.85, -2.79, .92, 1.3, -.99, .99, PAINTED, 'b'); box(A, .6, .66, .92, 1.5, -.99, .99, STEEL, 'b');
  both((s) => box(A, .6, .66, 1.5, 2.2, s * .86, s * .92, STEEL)); box(A, .6, .66, 2.14, 2.2, -.92, .92, STEEL);
  rearLights(A, -2.86, .56, .98, .14, .28); rearPlate(A, -2.87, .54); box(A, -2.85, -2.75, .54, .72, -.3, .3, DARK, 'f');
  return finish(A);
}
function boxLorry() {   // 7.5 t box lorry, 7.2 m
  const A = new Acc(), a = 2.1;
  axle(A, a, .98, .41, .27); both((s) => wheel(A, -a, s * .93, .41, .46, s, RIM, .6)); box(A, -a - .09, -a + .09, .32, .5, -.93, .93, DARK, 'ls');
  cabOver(A, { x0: 1.6, x1: 3.45, y0: .62, ym: 1.56, y1: 2.6, hw: 1.12, lean: .14, ly: .76, door: .9, mir: .17, mh: .55 });
  both((s) => { guard(A, a, s * 1.0, .41, s); guard(A, -a, s * .93, .41, s, DARK, .46); box(A, -1.2, 1.0, .46, .7, s * .8, s * 1.02, DARK); });
  box(A, -3.6, 1.75, .66, .92, -.45, .45, DARK);
  prism(A, [[1.65, 2.58], [2.95, 2.6], [1.65, 3.2]], .98, PAINTED, (i) => (i === 0 ? null : PAINTED));   // wind deflector
  box(A, -3.75, 1.45, .98, 1.1, -1.23, 1.23, ALU); box(A, -3.75, 1.45, 1.1, 3.35, -1.24, 1.24, WHITE, 'b');
  both((s) => { for (const y of [1.12, 3.29]) quad(A, [-3.75, y, s * 1.246], [1.45, y, s * 1.246], [1.45, y + .05, s * 1.246], [-3.75, y + .05, s * 1.246], STEEL, side(s)); });
  quad(A, [-3.756, 1.15, -.01], [-3.756, 1.15, .01], [-3.756, 3.28, .01], [-3.756, 3.28, -.01], SEAL, BK);
  box(A, -3.72, -3.64, .5, .66, -1.15, 1.15, DARK); rearLights(A, -3.73, .52, 1.12, .12, .3); rearPlate(A, -3.732, .68);
  return finish(A);
}
function tipper() {   // three-axle tipper, 8.4 m
  const A = new Acc(), r = .53;
  axle(A, 2.55, 1.06, r, .32); for (const x of [-1.85, -3.2]) { both((s) => wheel(A, x, s * .98, r, .48, s, RIM, .58)); box(A, x - .1, x + .1, r - .1, r + .1, -.98, .98, DARK, 'ls'); both((s) => guard(A, x, s * .98, r, s, DARK, .48)); }
  both((s) => guard(A, 2.55, s * 1.07, r, s));
  cabOver(A, { x0: 1.95, x1: 4.15, y0: .9, ym: 1.95, y1: 3.1, hw: 1.24, lean: .13, ly: 1.02, door: 1.0, mir: .18, mh: .6, bh: .3 });
  box(A, -4.1, 2.2, .86, 1.2, -.48, .48, DARK); both((s) => box(A, -.55, 1.55, .55, 1.0, s * .72, s * 1.15, DARK)); box(A, 1.55, 1.9, 1.2, 2.7, -.3, .3, DARK);
  // the skip: sides leaning out, open above, the load floor inside
  const y0 = 1.4, y1 = 2.55, x0 = -4.25, x1 = 1.5, lo = 1.19, hi = 1.235;
  box(A, -3.9, 1.1, 1.2, y0, -.6, .6, DARK, 'b');
  both((s) => {
    quad(A, [x0, y0, s * lo], [x1, y0, s * lo], [x1, y1, s * hi], [x0 - .1, y1, s * hi], PAINTED, side(s));
    quad(A, [x0, y0 + .08, s * (lo - .09)], [x1, y0 + .08, s * (lo - .09)], [x1, y1, s * (hi - .09)], [x0 - .1, y1, s * (hi - .09)], RUSTY, side(-s));
    quad(A, [x0 - .1, y1, s * hi], [x1, y1, s * hi], [x1, y1, s * (hi - .09)], [x0 - .1, y1, s * (hi - .09)], STEEL, UP);
    for (const x of [-2.4, -.5]) box(A, x - .05, x + .05, y0, y1 - .02, s * lo, s * (hi + .025), PAINTED, 'b');
  });
  quad(A, [x0, y0 + .08, -lo], [x1, y0 + .08, -lo], [x1, y0 + .08, lo], [x0, y0 + .08, lo], RUSTY, UP);
  quad(A, [x0, y0, -lo], [x1, y0, -lo], [x1, y0, lo], [x0, y0, lo], DARK, DN);
  quad(A, [x1, y0, -lo], [x1, y0, lo], [x1, y1 + .25, hi], [x1, y1 + .25, -hi], PAINTED, FW);
  quad(A, [x1 - .06, y0, -lo], [x1 - .06, y0, lo], [x1 - .06, y1 + .25, hi], [x1 - .06, y1 + .25, -hi], RUSTY, BK);
  quad(A, [x0, y0, -lo], [x0, y0, lo], [x0 - .1, y1, hi], [x0 - .1, y1, -hi], PAINTED, BK);
  quad(A, [x0 + .08, y0, -lo], [x0 + .08, y0, lo], [x0 - .02, y1, hi - .09], [x0 - .02, y1, -hi + .09], RUSTY, FW);
  box(A, -4.2, -4.08, .62, .9, -1.15, 1.15, DARK); rearLights(A, -4.21, .68, 1.12, .13, .3); rearPlate(A, -4.212, .66);
  return finish(A);
}
function semi() {   // tractor unit with a short (city) semi-trailer, 13.8 m in one piece
  const A = new Acc(), r = .52;
  axle(A, 5.2, 1.05, r, .32); both((s) => wheel(A, 1.7, s * .97, r, .5, s, RIM, .58)); box(A, 1.6, 1.8, r - .1, r + .1, -.97, .97, DARK, 'ls');
  for (const x of [-2.34, -3.66, -4.98]) { axle(A, x, 1.06, r, .4); both((s) => guard(A, x, s * 1.06, r, s, DARK, .4)); }
  both((s) => { guard(A, 5.2, s * 1.06, r, s); guard(A, 1.7, s * .97, r, s, DARK, .5); });
  cabOver(A, { x0: 4.3, x1: 6.6, y0: .72, ym: 2.0, y1: 3.65, hw: 1.24, lean: .14, ly: .84, door: 1.0, mir: .18, mh: .65, bh: .42, bumper: PAINTED });
  quad(A, [4.29, 2.2, -.9], [4.29, 2.2, .9], [4.29, 3.0, .9], [4.29, 3.0, -.9], DARK, BK);
  box(A, .9, 4.35, .72, 1.05, -.48, .48, DARK); both((s) => box(A, 2.55, 3.85, .5, 1.05, s * .75, s * 1.18, ALU)); box(A, 1.2, 2.3, 1.05, 1.18, -.55, .55, DARK, 'b');
  // the trailer: curtain body on its frame
  box(A, -6.9, 3.95, 1.18, 1.34, -1.26, 1.26, DARK); box(A, -6.9, 3.95, 1.34, 3.95, -1.25, 1.25, LGREY, 'b');
  both((s) => {
    for (let x = -5.9; x < 3.5; x += 1.6) quad(A, [x, 1.36, s * 1.256], [x + .045, 1.36, s * 1.256], [x + .045, 3.8, s * 1.256], [x, 3.8, s * 1.256], GREY, side(s));
    quad(A, [-6.9, 3.8, s * 1.258], [3.95, 3.8, s * 1.258], [3.95, 3.95, s * 1.258], [-6.9, 3.95, s * 1.258], WHITE, side(s));
    box(A, -1.5, .4, .52, .66, s * 1.13, s * 1.18, STEEL); box(A, .5, .64, .1, 1.2, s * .8, s * .94, DARK);
  });
  quad(A, [-6.906, 1.4, -.012], [-6.906, 1.4, .012], [-6.906, 3.85, .012], [-6.906, 3.85, -.012], SEAL, BK);
  box(A, -6.86, -6.74, .55, .72, -1.18, 1.18, DARK); both((s) => box(A, -6.84, -6.76, .72, 1.18, s * .7, s * .8, DARK));
  rearLights(A, -6.87, .57, 1.14, .13, .34); rearPlate(A, -6.872, .74);
  return finish(A).translate(-.77, 0, 0);   // x = 0 midway between the front axle and the trailer's axles
}

// ------------------------------------------------------------------ motorcycle and farm tractor
// a bar with a square section between two side view points
function bar(A, p, q, t, z0, z1, col) {
  const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l * t / 2, ny = dx / l * t / 2;
  prism3(A, [[p[0] + nx, p[1] + ny], [q[0] + nx, q[1] + ny], [q[0] - nx, q[1] - ny], [p[0] - nx, p[1] - ny]], z0, z1, col);
}
function prism3(A, pts, z0, z1, col) { const B = { tri: (a, b, c, k, t, g) => A.tri([a[0], a[1], a[2] + (z0 + z1) / 2], [b[0], b[1], b[2] + (z0 + z1) / 2], [c[0], c[1], c[2] + (z0 + z1) / 2], k, t, g) }; prism(B, pts, Math.abs(z1 - z0) / 2, col); }
function moto() {
  const A = new Acc(), r = .31;
  for (const x of [.72, -.72]) { wheel(A, x, 0, r, x > 0 ? .11 : .17, 1, HUB, .62, 12, r, false); wheel(A, x, 0, r, x > 0 ? .10 : .16, -1, HUB, .62, 12, r, false); }
  both((s) => bar(A, [.72, r], [.45, .98], .05, s * .07, s * .11, ALU));
  bar(A, [-.72, r], [-.12, .42], .08, -.1, .1, DARK);
  prism(A, [[-.18, .28], [.3, .26], [.4, .55], [.12, .66], [-.18, .6]], .14, DARK);                       // engine
  bar(A, [.05, .3], [-.85, .42], .07, .1, .17, STEEL);                                                    // exhaust
  prism(A, [[-.12, .66], [.34, .7], [.42, .9], [.16, .98], [-.1, .84]], (p) => (p[1] > .88 ? .11 : .17), PAINTED);   // tank
  prism(A, [[-.75, .76], [-.1, .72], [-.1, .82], [-.68, .86]], .12, BLACK);                               // seat
  prism(A, [[-.98, .8], [-.62, .76], [-.66, .9], [-.92, .9]], .1, PAINTED);                                // tail
  bar(A, [.5, .72], [.95, .6], .04, -.08, .08, BLACK);                                                    // front mudguard
  hexa(A, .84, .44, .6, -.1, .1, 1.04, .42, .54, -.09, .09, PAINTED, '');                                 // headlamp shell
  quad(A, [.603, .87, -.07], [.603, .87, .07], [.545, 1.01, .065], [.545, 1.01, -.065], LAMP, [1, .4, 0], 1);
  box(A, .36, .4, 1.04, 1.08, -.36, .36, DARK);                                                           // handlebar
  quad(A, [-.99, .8, -.07], [-.99, .8, .07], [-.93, .89, .07], [-.93, .89, -.07], TAIL, [-1, .5, 0], 1);
  quad(A, [-1.02, .6, -.09], [-1.02, .6, .09], [-.98, .74, .09], [-.98, .74, -.09], PLATE, BK);
  // rider
  both((s) => {
    bar(A, [-.42, .9], [.08, .8], .15, s * .09, s * .23, JEANS); bar(A, [.08, .8], [.2, .42], .12, s * .14, s * .25, JEANS); box(A, .12, .34, .34, .43, s * .14, s * .25, BLACK);
    bar(A, [-.1, 1.34], [.15, 1.16], .1, s * .2, s * .3, JACKET); bar(A, [.15, 1.16], [.38, 1.07], .08, s * .24, s * .32, JACKET);
  });
  prism(A, [[-.5, .88], [-.24, .88], [.06, 1.36], [-.16, 1.44]], (p) => (p[1] > 1.1 ? .23 : .16), JACKET);
  ball(A, .02, 1.56, 0, .15, HELMET);
  quad(A, [.16, 1.53, -.08], [.16, 1.53, .08], [.14, 1.62, .07], [.14, 1.62, -.07], GLASS, [1, .2, 0]);
  return finish(A, 45);
}
function tractor() {   // about 4.4 m, 2.3 m wide, big wheels behind
  const A = new Acc(), rr = .84, rf = .55, xr = -1.2, xf = 1.2;
  both((s) => {
    wheel(A, xr, s * .9, rr, .5, s, RED, .56, 14); wheel(A, xf, s * .82, rf, .36, s, RED, .56, 12);
    const P = (a, z) => [xr + Math.cos(a) * .99, rr + Math.sin(a) * .99, s * z];
    for (let i = 0; i < 5; i++) { const a = .25 + i * .5, b = a + .5, o = [Math.cos((a + b) / 2), Math.sin((a + b) / 2), 0]; quad(A, P(a, .62), P(b, .62), P(b, 1.16), P(a, 1.16), PAINTED, o); quad(A, P(a, .62), P(b, .62), [xr, rr + .2, s * .62], [xr, rr + .2, s * .62], PAINTED, side(s)); }
  });
  box(A, xr - .12, xr + .12, rr - .12, rr + .12, -.9, .9, DARK, 'ls'); box(A, xf - .08, xf + .08, rf - .08, rf + .08, -.82, .82, DARK, 'ls');
  box(A, -1.55, 1.75, .55, 1.05, -.36, .36, DARK);
  hexa(A, 1.05, .15, 1.95, -.46, .46, 1.68, .15, 1.88, -.4, .4, PAINTED, 'b');                          // bonnet
  quad(A, [1.956, 1.1, -.36], [1.956, 1.1, .36], [1.895, 1.55, .34], [1.895, 1.55, -.34], BLACK, FW);
  both((s) => quad(A, [1.945, 1.48, s * .14], [1.945, 1.48, s * .34], [1.915, 1.62, s * .33], [1.915, 1.62, s * .14], LAMP, FW, 1));
  box(A, 1.75, 2.15, .6, .92, -.4, .4, DARK);                                                            // front weight
  box(A, .42, .52, 1.6, 2.55, .42, .52, DARK, 'b');                                                      // exhaust
  // cab: glass all round between thin posts, roof overhanging
  hexa(A, 1.05, -1.6, .2, -.62, .62, 1.45, -1.6, .2, -.66, .66, PAINTED, 't');
  hexa(A, 1.45, -1.6, .2, -.66, .66, 2.62, -1.48, .06, -.62, .62, GLASS, 'tb');
  both((s) => { for (const [x, X] of [[.2, .06], [-.55, -.56], [-1.6, -1.48]]) quad(A, [x - .035, 1.45, s * .668], [x + .035, 1.45, s * .668], [X + .035, 2.62, s * .628], [X - .035, 2.62, s * .628], DARK, side(s)); });
  hexa(A, 2.62, -1.58, .18, -.72, .72, 2.8, -1.45, .02, -.62, .62, LGREY, '');
  both((s) => { box(A, .1, .18, 1.95, 2.3, s * .88, s * .98, BLACK); box(A, .12, .15, 2.12, 2.16, s * .66, s * .88, BLACK, 'ls'); box(A, -.95, -.35, .55, .62, s * .5, s * .72, DARK); });
  rearLights(A, -2.17, 1.42, 1.05, .12, .2); rearPlate(A, -1.61, 1.14);
  both((s) => box(A, -2.16, -1.95, 1.4, 1.56, s * .84, s * 1.06, DARK, 'r'));
  return finish(A);
}

// ------------------------------------------------------------------ far shapes: under 40 triangles
function farShape(o) {
  return () => {
    const A = new Acc(), { l, w, lo, belt, cab, roof, H } = o, h = l / 2, z = w / 2;
    both((s) => quad(A, [-h * .72, 0, s * z * .9], [h * .72, 0, s * z * .9], [h * .72, lo, s * z * .9], [-h * .72, lo, s * z * .9], TYRE, side(s)));
    box(A, -h, h, lo, belt, -z, z, o.body || PAINTED, 'b');
    const [xr, xR, xF, xf] = cab;
    hexa(A, belt, xr, xf, -z * .94, z * .94, H - roof, xR, xF, -z * .8, z * .8, o.glass || GLASS, o.load ? 'btr' : 'bt');
    hexa(A, H - roof, xR, xF, -z * .8, z * .8, H, xR + .06, xF - .08, -z * .72, z * .72, PAINTED, o.load ? 'br' : 'b');
    if (o.load) box(A, ...o.load, -z, z, PAINTED, 'b');   // the windowless load space
    return finish(A, 30);
  };
}
export const FAR = {
  farSmall: farShape({ l: 4.3, w: 1.8, lo: .3, belt: .95, cab: [-1.9, -1.35, .15, 1.0], roof: .07, H: 1.45 }),
  farTall: farShape({ l: 4.65, w: 1.88, lo: .34, belt: 1.05, cab: [-2.28, -2.0, .2, 1.05], roof: .1, H: 1.68 }),
  farVan: farShape({ l: 5.8, w: 2.0, lo: .38, belt: 1.3, cab: [.9, .9, 1.6, 2.2], roof: .45, H: 2.55, load: [-2.9, .9, 1.3, 2.45] }),
  farLorry: () => { const A = new Acc(); both((s) => quad(A, [-3.6, 0, s * 1.1], [3.6, 0, s * 1.1], [3.6, .95, s * 1.1], [-3.6, .95, s * 1.1], TYRE, side(s)));
    box(A, 1.9, 4.0, .75, 2.1, -1.24, 1.24, PAINTED, 'br'); hexa(A, 2.1, 1.9, 4.0, -1.24, 1.24, 2.75, 1.9, 3.9, -1.18, 1.18, GLASS, 'btr'); box(A, 1.9, 3.9, 2.75, 3.1, -1.18, 1.18, PAINTED, 'br');
    box(A, -4.0, 1.6, .95, 3.4, -1.25, 1.25, LGREY, 'b'); return finish(A, 30); },
};

// ------------------------------------------------------------------ the list
// len, width, height in metres (width without mirrors), axle = half the wheelbase (for the semi: half the distance front axle - trailer)
const e = (id, name, weight, len, width, height, axleHalf, near, far, paint) => ({ id, name, weight, len, width, height, axle: axleHalf, near, far, paint });
const P = (id, name, weight, height, far, paint = 'car') => e(id, name, weight, CAR[id].L, CAR[id].W, height, CAR[id].wb / 2, car(CAR[id]), far, paint);
export const CARS = [
  P('city', 'city car', 5, 1.57, 'farSmall'),
  P('hatchS', 'small hatchback', 9, 1.49, 'farSmall'),
  P('hatchC', 'compact hatchback', 11, 1.50, 'farSmall'),
  P('evbox', 'electric hatchback', 4, 1.61, 'farSmall'),
  P('saloon', 'saloon', 6, 1.48, 'farSmall'),
  P('saloonL', 'large saloon', 2.5, 1.50, 'farSmall'),
  P('evfast', 'electric fastback', 4, 1.49, 'farSmall'),
  P('estate', 'estate', 13, 1.51, 'farTall'),
  P('suvS', 'small SUV', 11, 1.64, 'farTall'),
  P('suvM', 'mid-size SUV', 12, 1.72, 'farTall'),
  P('suvL', 'large SUV', 4, 1.82, 'farTall'),
  P('offroad', 'boxy off-roader', 1, 1.93, 'farTall', 'alpine'),
  P('alpine', 'old small 4x4', 1, 1.62, 'farTall', 'alpine'),
  P('coupe', 'coupe', 1.5, 1.42, 'farSmall'),
  P('roadster', 'roadster', .6, 1.32, 'farSmall'),
  P('mpv', 'small MPV', 3.5, 1.69, 'farTall'),
  P('retro', '1980s saloon', .8, 1.45, 'farSmall'),
  P('camper', 'microbus camper', 1.8, 1.98, 'farTall'),
  e('van', 'delivery van', 5, 5.95, 2.02, 2.62, 1.83, van, 'farVan', 'white'),
  e('pickup', 'tipper pick-up', 1.5, 5.6, 2.1, 2.2, 1.7, pickup, 'farVan', 'white'),
  e('boxlorry', 'box lorry 7.5 t', 1.8, 7.2, 2.48, 3.35, 2.1, boxLorry, 'farLorry', 'truck'),
  e('tipper', 'three-axle tipper', 1, 8.56, 2.48, 3.1, 2.55, tipper, 'farLorry', 'truck'),
  e('semi', 'articulated lorry', 2, 13.57, 2.52, 3.95, 4.43, semi, 'farLorry', 'truck'),
  e('moto', 'motorcycle', 1.8, 2.06, .72, 1.71, .72, moto, 'farSmall', 'moto'),
  e('tractor', 'farm tractor', .6, 4.35, 2.32, 2.8, 1.2, tractor, 'farVan', 'farm'),
];

// ------------------------------------------------------------------ paints: linear [r, g, b, weight]
const mix = (list) => list.map(([h, w]) => [...C(h), w]);
export const PAINTS = {
  // the Swiss street: greys, black, white and silver lead, then blue and red, a few others
  car: mix([[0x6e7276, 12], [0x4b4f54, 8], [0x9aa0a4, 6], [0x1c1d20, 12], [0x101114, 7], [0xe9e9e6, 15], [0xd9dbda, 4], [0xb4b8bb, 9], [0xc8ccd0, 4],
    [0x1f3555, 6], [0x1d4f8a, 4], [0x4a5c74, 3], [0x7c1b1b, 4], [0xb3201c, 3], [0x2f4a36, 1.2], [0x6d7a55, .6], [0xc85a14, .8], [0xd6a716, .7], [0xcfc4a8, 1], [0x5b4636, .7]]),
  white: mix([[0xe9e9e6, 62], [0xb4b8bb, 9], [0x6e7276, 8], [0x1c1d20, 6], [0x1f3555, 5], [0x7c1b1b, 4], [0xd6a716, 3], [0xc85a14, 3]]),
  truck: mix([[0xe9e9e6, 40], [0xb3201c, 14], [0x1d4f8a, 14], [0xc85a14, 9], [0xd6a716, 8], [0x2f4a36, 6], [0x6e7276, 6], [0x1c1d20, 3]]),
  alpine: mix([[0x2f4a36, 22], [0xe9e9e6, 20], [0xb3201c, 14], [0x1f3555, 10], [0x6e7276, 12], [0x1c1d20, 12], [0xcfc4a8, 6], [0x9aa0a4, 4]]),
  moto: mix([[0x101114, 35], [0xb3201c, 20], [0x1d4f8a, 14], [0x6e7276, 12], [0xe9e9e6, 8], [0x2f4a36, 5], [0xc85a14, 6]]),
  farm: mix([[0x3f7a2a, 40], [0xb3201c, 30], [0x1d4f8a, 18], [0x7a9a2a, 12]]),
};
