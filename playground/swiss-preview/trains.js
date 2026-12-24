// Swiss trains as cheap instanced shapes: SBB, BLS, SOB, Thurbo, freight and metre gauge. x forward, y up, z right, y = 0 at the
// top of the rail, x = 0 at the middle of the vehicle. Geometry only (material solid() of airprops.js), body paint is in the mesh
// itself (no strips laid on top, so nothing can z-fight). VEHICLES[id] = { len, pivot, near(), far(), tail? }; tail() is near() with
// red lamps, for a cab end that stands last in a train and turned round (optional: without it that end shows white lamps).
import * as THREE from 'three';
import { Acc } from './airprops.js?v=c1226i';

const C = (h) => new THREE.Color(h).toArray();
const RED = C(0xc50f1c), DRED = C(0x8c0d16), WHITE = C(0xe8e8e3), LGREY = C(0xd2d4d2), SILVER = C(0xaeb3b7), ANTH = C(0x363a40), DARK = C(0x1a1c1f), BAND = C(0x27272a),
  GLASS = C(0x111a22), ROOF = C(0x777c80), ROOFD = C(0x4d5156), TYRE = C(0x121212), BLUE = C(0x1d3a7a), NAVY = C(0x17275a), LIME = C(0x8fc31f), COPPER = C(0xb06c3c), COPPERD = C(0x7a4a2a), RUST0 = C(0x7a3a26),
  YELLOW = C(0xf2c200), PURPLE = C(0x7b3f98), TEAL = C(0x0f8a78), RUST = C(0x6e3b28), TIMBER = C(0x7a5434), WOOD = C(0xc89a62), STONE = C(0x8d877c), LAMP = [1, .94, .78], TAIL = [.75, .04, .02],
  G1 = C(0x2c2c2e), G2 = C(0x3a3a3b), G3 = C(0x47474a), G4 = C(0x555556), ALU = C(0x8f9396), AMBER = C(0xffa018), GREEN = C(0x9be03a);

// ------------------------------------------------------------------ small parts
const box = (A, x0, x1, y0, y1, z0, z1, col, glow = 0) => A.box(x0, x1, y0, y1, z0, z1, col, 0, glow);
function beam(A, p, q, t, col) {   // a square bar from p to q
  const d = new THREE.Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]).normalize(), u = new THREE.Vector3(0, 0, 1).cross(d); if (u.lengthSq() < 1e-4) u.set(1, 0, 0); u.normalize().multiplyScalar(t / 2); const v = d.clone().cross(u).normalize().multiplyScalar(t / 2);
  const K = [[1, 1], [-1, 1], [-1, -1], [1, -1]], at = (o, [a, b]) => [o[0] + u.x * a + v.x * b, o[1] + u.y * a + v.y * b, o[2] + u.z * a + v.z * b];
  for (let i = 0; i < 4; i++) A.quad(at(p, K[i]), at(p, K[(i + 1) % 4]), at(q, K[(i + 1) % 4]), at(q, K[i]), col);
  A.quad(at(p, K[0]), at(p, K[1]), at(p, K[2]), at(p, K[3]), col); A.quad(at(q, K[0]), at(q, K[1]), at(q, K[2]), at(q, K[3]), col);
}
// a drum along the x axis ('x') or along z ('z'): n sides, closed
function drum(A, cx, cy, cz, r, half, n, col, axis = 'x', end = col, turn = Math.PI / n) {
  const P = (i, s) => { const a = turn + (i / n) * Math.PI * 2, c = Math.cos(a) * r, d = Math.sin(a) * r; return axis === 'x' ? [cx + s * half, cy + d, cz + c] : [cx + c, cy + d, cz + s * half]; };
  for (let i = 0; i < n; i++) { A.quad(P(i, -1), P(i + 1, -1), P(i + 1, 1), P(i, 1), col); for (const s of [-1, 1]) A.tri(axis === 'x' ? [cx + s * half, cy, cz] : [cx, cy, cz + s * half], P(i, s), P(i + 1, s), end); }
}
// flat pieces: on a side wall (s = +-1, z = half width there) and on an end face (normal along x)
const side = (A, x0, x1, y0, y1, z, s, col, glow = 0) => A.quad([x0, y0, s * z], [x1, y0, s * z], [x1, y1, s * z], [x0, y1, s * z], col, 0, glow);
const end = (A, x, y0, y1, z0, z1, col, glow = 0) => A.quad([x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0], col, 0, glow);
// a box without its underside, its sides sloped in by cx (ends) and cz (flanks) towards the top
function cap(A, x0, x1, y0, y1, z0, z1, col, cx = 0, cz = 0, top = col) {
  const a = [x0, y0, z0], b = [x1, y0, z0], c = [x1, y0, z1], d = [x0, y0, z1], e = [x0 + cx, y1, z0 + cz], f = [x1 - cx, y1, z0 + cz], g = [x1 - cx, y1, z1 - cz], h = [x0 + cx, y1, z1 - cz];
  A.quad(a, b, f, e, col); A.quad(b, c, g, f, col); A.quad(c, d, h, g, col); A.quad(d, a, e, h, col); A.quad(e, f, g, h, top);
}
// one wheel seen from outside: tread and outer face only
function wheel(A, x, y, z, r, s) {
  const P = (i, d) => { const a = (i + .5) / 8 * Math.PI * 2; return [x + Math.cos(a) * r, y + Math.sin(a) * r, z + d * s * .065]; };
  for (let i = 0; i < 8; i++) { A.quad(P(i, -1), P(i + 1, -1), P(i + 1, 1), P(i, 1), TYRE); A.tri([x, y, z + s * .066], P(i, 1), P(i + 1, 1), ANTH); }
}
// bogie at x (std gauge; g = half gauge, r = wheel radius), axles at x + each of ax: frame, axle boxes, springs, damper
function bogie(A, x, ax, g, r, x0 = null, x1 = null) {
  const lo = x0 ?? x + Math.min(...ax) - r * .7, hi = x1 ?? x + Math.max(...ax) + r * .7, mx = (lo + hi) / 2;
  for (const s of [-1, 1]) {
    const Z = s * (g + .2), o = s * (g + .275);
    for (const a of ax) { wheel(A, x + a, r, s * g, r, s); cap(A, x + a - .17, x + a + .17, r * .72, r * 1.34, Math.min(Z, o + s * .03), Math.max(Z, o + s * .03), G4); }
    cap(A, lo, hi, r * 1.3, r * 1.72, Z - .07, Z + .07, G2, .1);
    for (const d of [-.27, .27]) cap(A, mx + d - .11, mx + d + .11, r * .8, r * 1.32, Z - .09 + s * .03, Z + .09 + s * .03, ALU);
    A.quad([mx + .45, r * .75, o + s * .04], [mx + .53, r * .75, o + s * .04], [mx + .85, r * 1.55, o + s * .04], [mx + .77, r * 1.55, o + s * .04], G4);
    side(A, mx - .5, mx + .5, r * .62, r * .82, Math.abs(Z), s, G1);
  }
  box(A, mx - .3, mx + .3, r * .9, r * 2.3, -g + .12, g - .12, DARK);
}
function panto(A, x, roofY, top = 5.5, back = 1) {   // raised pantograph on its insulators
  for (const s of [-1, 1]) { cap(A, x - .55, x + .55, roofY - .02, roofY + .1, s * .42 - .05, s * .42 + .05, ANTH); for (const d of [-.45, .45]) cap(A, x + d - .05, x + d + .05, roofY - .08, roofY + .02, s * .42 - .05, s * .42 + .05, RUST0); }
  const knee = [x - back * .8, (roofY + top) / 2, 0]; beam(A, [x + back * .2, roofY + .1, 0], knee, .09, DARK); beam(A, knee, [x, top - .06, 0], .07, DARK);
  for (const d of [-.13, .13]) box(A, x + d - .035, x + d + .035, top - .07, top - .025, -.8, .8, DARK); for (const s of [-1, 1]) beam(A, [x, top - .05, s * .8], [x, top - .22, s * 1], .04, DARK);
}
// roof equipment: a housing with sloped ends and flanks, with louvres on top
function roofBox(A, x0, x1, y, h, w, col = SILVER, lou = true) {
  cap(A, x0, x1, y - .13, y + h, -w, w, col, Math.min(.22, (x1 - x0) / 5), .12);
  if (lou) { const n = Math.min(4, Math.floor((x1 - x0) / .8)), d = (x1 - x0 - .6) / Math.max(1, n); for (let i = 0; i < n; i++) { const a = x0 + .3 + i * d; A.quad([a + .08, y + h + .008, -w * .62], [a + d - .08, y + h + .008, -w * .62], [a + d - .08, y + h + .008, w * .62], [a + .08, y + h + .008, w * .62], G3); } }
}
function cross(A, x, y, z) { for (const s of [-1, 1]) { const Z = s * (z + .014); box(A, x - .3, x + .3, y - .3, y + .3, Z - .006, Z + .006, RED); box(A, x - .2, x + .2, y - .065, y + .065, s * (z + .032) - .004, s * (z + .032) + .004, WHITE); box(A, x - .065, x + .065, y - .2, y + .2, s * (z + .044) - .004, s * (z + .044) + .004, WHITE); } }
function logo(A, x, y, z, col) { for (const s of [-1, 1]) for (let i = 0; i < 3; i++) box(A, x + i * .72, x + i * .72 + .55, y, y + .24, s * (z + .014) - .006, s * (z + .014) + .006, col); }

// ------------------------------------------------------------------ the body: a cross-section drawn out along x, with noses
// o: x0, x1 (body ends), w (width), yb, H, yr (roof starts), f (half width of the flat roof top), tuck (inward below sill)
// rows: [[top y, colour | { g: glass, f: frame }]], win: [[xa, xb, pitch, post]], doors: [[x, width, colour]], floor, dt (door top), dw: [y0, y1] door window
// noseF / noseR: { L, p: [[u, top, bot, w]], paint(u, y) }
function loft(A, o) {
  const { x0, x1, yb, H, yr } = o, rows = o.coarse ? o.rows.filter((r, i) => i === o.rows.length - 1 || r[1] !== o.rows[i + 1][1]) : o.rows, hw = o.w / 2, f = o.f ?? hw * .42, sill = o.sill ?? yb + .9, tuck = o.tuck ?? .06;
  const zOf = (y) => { if (y <= yr) return hw - tuck * Math.max(0, Math.min(1, (sill - y) / (sill - yb))); const s = Math.min(1, (y - yr) / (H - yr)); return f + (hw - f) * Math.sqrt(1 - s * s); };
  let lv = [yb, yr, H, ...rows.map((r) => r[0])]; if (!o.coarse) lv.push(sill, ...[.5, .81, .96].map((s) => yr + (H - yr) * s), ...(o.lv || []));
  lv = [...new Set(lv.filter((y) => y >= yb - 1e-6 && y <= H + 1e-6).map((y) => Math.round(y * 1000) / 1000))].sort((a, b) => a - b);
  const nose = [o.noseR, o.noseF], xnF = o.noseF ? x1 - o.noseF.L : x1, xnR = o.noseR ? x0 + o.noseR.L : x0;
  let xs = [x0, x1, xnF, xnR];
  if (o.noseF) for (const u of o.coarse ? [0, 1] : [...o.noseF.p.map((p) => p[0]), ...(o.noseF.cuts || [])]) xs.push(xnF + u * o.noseF.L);
  if (o.noseR) for (const u of o.coarse ? [0, 1] : [...o.noseR.p.map((p) => p[0]), ...(o.noseR.cuts || [])]) xs.push(xnR - u * o.noseR.L);
  const win = [];   // glazed stretches
  for (const [a, b, pitch, post = .22] of o.win || []) {
    if (o.coarse || !pitch) { win.push([a, b]); continue; }
    const n = Math.max(1, Math.round((b - a + post) / pitch)), p = (b - a + post) / n; for (let i = 0; i < n; i++) win.push([a + i * p, a + i * p + p - post]);
  }
  for (const [a, b] of win) xs.push(a, b);
  const doors = o.coarse && o.noFarDoors ? [] : o.doors || [];
  // openings cut into the straight walls: windows (glass 3 cm behind a thin frame) and doors (a leaf 4.5 cm back in a dark seam)
  const holes = [], floor = Math.max(yb, o.floor ?? yb), inStraight = (a, b) => a >= xnR - 1e-3 && b <= xnF + 1e-3;
  if (!o.coarse) {
    for (const [d, w, col] of doors) if (o.dt && inStraight(d - w / 2, d + w / 2)) holes.push({ a: d - w / 2, b: d + w / 2, y0: floor, y1: o.dt, door: col });
    let lo = yb; if (!o.flush) for (const [top, c] of rows) { const hi = Math.min(top, H); if (c.g) { const m = o.wm ?? .075; for (const [a, b] of win) if (inStraight(a, b) && !doors.some(([d, w]) => a < d + w / 2 + .05 && b > d - w / 2 - .05)) holes.push({ a, b, y0: lo + m, y1: hi - m }); } lo = top; }
    for (const h of o.cabwin || []) holes.push({ ...h });
    for (const h of holes) { xs.push(h.a, h.b); lv.push(h.y0, h.y1); }
    lv = [...new Set(lv.filter((y) => y >= yb - 1e-6 && y <= H + 1e-6).map((y) => Math.round(y * 1000) / 1000))].sort((a, b) => a - b);
  }
  const holeAt = (x, y) => holes.some((h) => x > h.a && x < h.b && y > h.y0 && y < h.y1);
  for (const [d, w] of doors) { xs.push(d - w / 2, d + w / 2); if (!o.coarse && o.dw) xs.push(d - w / 2 + .17, d + w / 2 - .17); }
  xs = [...new Set(xs.filter((x) => x >= x0 - 1e-6 && x <= x1 + 1e-6).map((x) => Math.round(x * 1000) / 1000))].sort((a, b) => a - b);
  const uOf = (x) => (x > xnF + 1e-3 ? [(x - xnF) / o.noseF.L, o.noseF] : x < xnR - 1e-3 ? [(xnR - x) / o.noseR.L, o.noseR] : [0, x >= xnF - 1e-3 ? o.noseF : x <= xnR + 1e-3 ? o.noseR : null]);
  const lerp = (p, u) => { let i = 0; while (i < p.length - 2 && u > p[i + 1][0]) i++; const a = p[i], b = p[i + 1], k = Math.max(0, Math.min(1, (u - a[0]) / (b[0] - a[0] || 1))); return [1, 2, 3].map((j) => a[j] + (b[j] - a[j]) * k); };
  const at = (x, y, s) => { const [u, n] = uOf(x); if (!n || u <= 0) return [x, y, s * zOf(y)]; const [top, bot, w] = lerp(n.p, u); return [x, bot + ((y - yb) / (H - yb)) * (top - bot), s * zOf(y) * w]; };
  const rowAt = (y) => { for (const r of rows) if (y < r[0]) return r[1]; return rows[rows.length - 1][1]; };
  const colour = (x, y, cap) => {
    const [u, n] = uOf(x);
    if (!cap && holes.length && holeAt(x, y)) return null;
    if (n && (u > 0 || cap)) { const low = o.coarse && !cap && y < yb + (H - yb) * .6; const c = n.paint?.(cap ? 1 : low ? .93 : o.coarse && y < H - .01 ? .02 : u, y); if (c) return c; }
    const r = rowAt(y);
    if (!(n && u > 0)) for (const [d, w, col] of doors) if (Math.abs(x - d) < w / 2 && y > (o.floor ?? yb) && y < o.dt) return o.dw && !o.coarse && Math.abs(x - d) < w / 2 - .17 && ((y > o.dw[0] && y < o.dw[1]) || (o.dw2 && y > o.dw2[0] && y < o.dw2[1])) ? GLASS : col;
    if (r.g) { if (n && u > 0) return r.f; if (o.coarse || o.flush) for (const [a, b] of win) if (x > a && x < b) return r.g; return r.f; }
    return r;
  };
  // cells of one colour in the straight stretch become one quad; the noses keep every station
  const strip = (cfn, emit) => {
    let start = null, col = null;
    for (let i = 0; i < xs.length - 1; i++) {
      const xm = (xs[i] + xs[i + 1]) / 2, c = cfn(xm); if (start == null) { start = xs[i]; col = c; }
      const nx = i + 2 < xs.length ? (xs[i + 1] + xs[i + 2]) / 2 : null;
      if (nx == null || xm > xnF || xm < xnR || nx > xnF || nx < xnR || cfn(nx) !== col) { emit(start, xs[i + 1], col); start = null; }
    }
  };
  // walls: in the straight stretch, runs of one colour are joined sideways, and upwards where the wall is one plane
  const planeOf = (ya, yc) => (yc <= sill + 1e-3 ? 0 : ya >= sill - 1e-3 && yc <= yr + 1e-3 ? 1 : 2 + ya);
  for (const s of [-1, 1]) {
    let open = [];
    const flush = (q) => A.quad(at(q.a, q.y0, s), at(q.b, q.y0, s), at(q.b, q.y1, s), at(q.a, q.y1, s), q.col);
    for (let k = 0; k < lv.length - 1; k++) {
      const ya = lv[k], yc = lv[k + 1], pl = planeOf(ya, yc), next = [];
      strip((x) => colour(x, (ya + yc) / 2), (a, b, col) => {
        if (col == null) return;
        if (a < xnR - 1e-3 || b > xnF + 1e-3) { flush({ a, b, y0: ya, y1: yc, col }); return; }
        const i = open.findIndex((q) => q.a === a && q.b === b && q.col === col && q.pl === pl && Math.abs(q.y1 - ya) < 1e-6);
        if (i >= 0) { const q = open.splice(i, 1)[0]; q.y1 = yc; next.push(q); } else next.push({ a, b, y0: ya, y1: yc, col, pl });
      });
      open.forEach(flush); open = next;
    }
    open.forEach(flush);
  }
  for (let k = 0; k < lv.length - 1; k++) { const ya = lv[k], yc = lv[k + 1]; for (const x of [x0, x1]) A.quad(at(x, ya, -1), at(x, ya, 1), at(x, yc, 1), at(x, yc, -1), colour(x === x1 ? x - .001 : x + .001, (ya + yc) / 2, true)); }
  // the openings themselves
  const inw = (x, y, s, d) => [x, y, s * (zOf(y) - d)];
  for (const h of holes) {
    const depth = h.door ? .045 : .032, rev = h.door ? DARK : ALU, ys = [h.y0, ...[sill, yr, yr + (H - yr) * .5].filter((y) => y > h.y0 + .04 && y < h.y1 - .04), h.y1], leaf = h.door || GLASS;
    const m = h.door ? 0 : .038, ia = h.a + m, ib = h.b - m, iy = ys.map((y, i) => (i === 0 ? y + m : i === ys.length - 1 ? y - m : y)), last = ys.length - 1;
    for (const s of [-1, 1]) {
      for (let i = 0; i < last; i++) {
        const p = ys[i], q = ys[i + 1], u = iy[i], v = iy[i + 1];
        A.quad(inw(ia, u, s, depth), inw(ib, u, s, depth), inw(ib, v, s, depth), inw(ia, v, s, depth), leaf);
        A.quad(inw(h.a, p, s, 0), inw(ia, u, s, depth), inw(ia, v, s, depth), inw(h.a, q, s, 0), rev);
        A.quad(inw(h.b, p, s, 0), inw(ib, u, s, depth), inw(ib, v, s, depth), inw(h.b, q, s, 0), rev);
      }
      for (const [y, v] of [[ys[0], iy[0]], [ys[last], iy[last]]]) A.quad(inw(h.a, y, s, 0), inw(h.b, y, s, 0), inw(ib, v, s, depth), inw(ia, v, s, depth), rev);
      if (!h.door) continue;
      const d = (h.a + h.b) / 2, w = h.b - h.a, on = (a, b, p, q, e, col) => A.quad(inw(a, p, s, depth - e), inw(b, p, s, depth - e), inw(b, q, s, depth - e), inw(a, q, s, depth - e), col);
      for (const [p, q] of [o.dw, o.dw2].filter(Boolean)) { const a = h.a + .17, b = h.b - .17, m = Math.min(q, h.y1 - .08); on(a - .04, b + .04, p - .04, m + .04, .006, DARK); on(a, b, p, m, .012, GLASS); }
      if (w > 1.1) on(d - .016, d + .016, h.y0, h.y1, .016, DARK);
      for (const k of w > 1.1 ? [-.1, .07] : [.25]) on(d + k, d + k + .03, h.y0 + .65, h.y0 + 1.15, .03, ALU);
      const y = h.y0 - .09, z = zOf(y) - .05; box(A, h.a + .05, h.b - .05, y - .03, y + .02, s > 0 ? z - .12 : -z - .1, s > 0 ? z + .1 : -z + .12, G3);
    }
  }
  strip((x) => colour(x, H - .001), (a, b, col) => A.quad(at(a, H, -1), at(b, H, -1), at(b, H, 1), at(a, H, 1), col));
  strip(() => DARK, (a, b, col) => A.quad(at(a, yb, -1), at(b, yb, -1), at(b, yb, 1), at(a, yb, 1), col));
  return { at, zOf, xnF, xnR, rows };
}
// lamps on a nose face that ends at x: two low ones and (front) one high on the nose
function noseLamps(A, B, n, len, o, tail) {
  const col = tail ? TAIL : LAMP, p = n.p[n.p.length - 1], top = p[1], bot = p[2], w = p[3] * o.w / 2, x = o.x1, y = bot + (top - bot) * (n.ly ?? .5);
  for (const s of [-1, 1]) box(A, x - .04, x + .035, y - .09, y + .09, s * w * .6 - .15, s * w * .6 + .15, col, 1);
  if (!tail && n.hi != null) { const q = B.at(B.xnF + n.hi * n.L, o.H, 1); box(A, q[0] - .11, q[0] + .11, q[1] - .03, q[1] + .09, -.17, .17, col, 1); }
}
function coupler(A, x0, x1) { const front = x0 + x1 > 0; box(A, x0, x1, .88, 1.05, -.09, .09, G2); box(A, front ? x1 - .14 : x0, front ? x1 : x0 + .14, .82, 1.14, -.19, .19, G3); }
// snow plough under a nose that ends at x (s = which way it looks)
function plough(A, x, s, w, top = .72) {   // two blades from the point back and out, hung from the body above
  const k = w * .74, t = Math.min(top + .04, .66), lo = .3;
  for (const z of [-1, 1]) A.quad([x - s * .22, lo, 0], [x - s * .55, lo, z * k], [x - s * .66, t, z * k], [x - s * .34, t, 0], G2);
}

// n.scr = [[u0, u1, half width, colour, frame]]: a pane hugging the nose between the profile stations u0 and u1
function screens(A, B, n, o, s) {
  const nx = s > 0 ? B.xnF : B.xnR, hw = o.w / 2, f = o.f ?? hw * .42, { H, yr } = o;
  const levels = [.5, .81, .96].map((k) => yr + (H - yr) * k), zl = [0, f, ...levels.map((y) => B.zOf(y))];
  const sec = (z) => { const a = Math.abs(z); if (a <= f) return H; return yr + (H - yr) * Math.sqrt(Math.max(0, 1 - ((a - f) / (hw - f)) ** 2)); };
  for (const [u0, u1, hz, col = GLASS, frame = DARK] of n.scr) {
    const patch = (ua, ub, zz, c, e) => {
      const us = [ua, ...[...n.p.map((p) => p[0]), ...(n.cuts || [])].filter((u) => u > ua && u < ub).sort((a, b) => a - b), ub];
      const half = [...new Set([...zl.filter((z) => z < zz), zz])].sort((a, b) => a - b), zs = [...half.slice(1).reverse().map((z) => -z), ...half];
      const P = (u, z) => { const p = B.at(nx + s * u * n.L, sec(z), z < 0 ? -1 : 1); return [p[0] + s * e, p[1] + e, p[2]]; };
      for (let i = 0; i < us.length - 1; i++) for (let j = 0; j < zs.length - 1; j++) A.quad(P(us[i], zs[j]), P(us[i], zs[j + 1]), P(us[i + 1], zs[j + 1]), P(us[i + 1], zs[j]), c);
    };
    if (frame) patch(Math.max(0, u0 - .025), Math.min(1, u1 + .02), Math.min(hw - .03, hz + .07), frame, .012);
    patch(u0, u1, Math.min(hw - .05, hz), col, .024);
  }
  const [u0, u1] = n.scr[n.scr.length - 1], up = (u, z) => { const p = B.at(nx + s * u * n.L, H, z); return [p[0] + s * .04, p[1] + .04, p[2]]; };
  for (const z of [-1, 1]) beam(A, up(u1 - .03, z * .55), up(u1 - (u1 - u0) * .55, z * .1), .03, G4);   // wipers
  const a = u0 - .11, b = u0 - .035;   // destination display above the glass
  if (a > .02) A.quad(up(a, -.6), up(a, .6), up(b, .6), up(b, -.6), o.sign || AMBER, 0, .7);
}
function cabTrim(A, B, n, o, s) {   // s = +1 nose at the front, -1 at the rear
  n.face?.(A, B, { ...o, noseF: n }, s);
  if (n.scr) return screens(A, B, n, o, s);
  const nx = s > 0 ? B.xnF : B.xnR, X = (u) => nx + s * u * n.L, { H, yb } = o;
  let u0 = 9, u1 = -9, y0 = 9;
  for (let u = .02; u <= 1; u += .02) for (let y = yb + .1; y < H; y += .1) if (n.paint?.(u, y) === GLASS) { u0 = Math.min(u0, u); u1 = Math.max(u1, u); y0 = Math.min(y0, y); }
  if (u1 < u0) return;
  u0 -= .015; u1 = Math.min(.995, u1 + .015); y0 -= .06;
  const P = (u, y, z) => { const p = B.at(X(u), y, z); return [p[0], p[1] + .012, p[2] * 1.008 + z * .008]; };
  const us = [u0, ...n.p.map((p) => p[0]), ...(n.cuts || [])].filter((u) => u >= u0 && u <= u1).concat(u1).sort((a, b) => a - b);
  const line = (a, b, w = .045) => beam(A, a, b, w, DARK);
  for (const u of [u0, u1]) { line(P(u, H, -1), P(u, H, 1), .07); for (const z of [-1, 1]) line(P(u, Math.max(y0, yb), z), P(u, H, z)); }
  for (const z of [-1, 1]) for (let i = 0; i < us.length - 1; i++) if (us[i + 1] - us[i] > .01) line(P(us[i], H, z), P(us[i + 1], H, z));
  const up = (u, z) => { const p = B.at(X(u), H, z); return [p[0], p[1] + .045, p[2]]; };
  for (const z of [-1, 1]) beam(A, up(u1 - .02, z * .5), up(u1 - (u1 - u0) * .55, z * .12), .028, G4);
  // destination display above the glass
  const a = Math.max(0, u0 - .12), b = Math.max(.02, u0 - .035);
  if (b > a + .02) { A.quad(up(a, -.85), up(a, .85), up(b, .85), up(b, -.85), DARK); const m = a + (b - a) * .3, q = a + (b - a) * .72, up2 = (u, z) => { const p = up(u, z); p[1] += .012; return p; }; A.quad(up2(m, -.55), up2(m, .55), up2(q, .55), up2(q, -.55), o.sign || AMBER, 0, .7); }
}

// the far shape keeps only: paint below each window row, the glazing, and the roof
function farRows(rows) {
  const out = []; let last = -1;
  rows.forEach((r, i) => { if (!r[1].g) return; if (i && i - 1 > last) out.push(rows[i - 1]); out.push([r[0], r[1].g]); last = i; });
  if (last >= 0 && last + 2 < rows.length) out.push(rows[last + 1]);
  return [...out, rows[rows.length - 1]];
}
// ------------------------------------------------------------------ passenger vehicles
// d: len, w, H, yb, yr, f, rows, win(b) doors(b) [functions of body ends], ends ['nose'|'gang'|'jac'] as [front, rear], nose, gear
function car(d, far, tail) {
  const A = new Acc(), hl = d.len / 2, [ef, er] = d.ends, cut = (e) => (e === 'nose' ? (d.coup ?? .35) : e === 'jac' ? .22 : e === 'flat' ? .45 : .42), x0 = -hl + cut(er), x1 = hl - cut(ef);
  const o = { ...d, x0, x1, coarse: far, noseF: ef === 'nose' ? d.nose : null, noseR: er === 'nose' ? d.nose : null, win: d.win?.(x0, x1), doors: d.doors?.(x0, x1) };
  if (far) { o.rows = farRows(d.far || d.rows); o.noFarDoors = true; o.dw = null; }
  const B = loft(A, o), g = d.g ?? .72, r = d.r ?? .46, hw = d.w / 2, bx = [];
  for (const [e, s] of [[ef, 1], [er, -1]]) {
    if (e === 'jac') {   // half of the shared bogie under the joint
      const x = s * (hl - 1.25); bx.push(s * (hl - 2.4));
      if (far) box(A, Math.min(x - .6, s * hl), Math.max(x + .6, s * hl), 0, d.yb + .05, -g - .2, g + .2, DARK); else bogie(A, x, [0], g, r, Math.min(x - .55, s * hl), Math.max(x + .55, s * hl));
    } else {
      const x = s * (hl - (e === 'nose' ? (d.bn ?? 3.6) : (d.bg ?? 3.3))); bx.push(s * (Math.abs(x) - 2));
      if (d.noBogie?.[s > 0 ? 0 : 1]) { bx[bx.length - 1] = s * (hl - 1); continue; }
      if (far) { if (!(o.noseF && d.H > 4.5)) box(A, x - 1.6, x + 1.6, 0, d.yb + .05, -g - .2, g + .2, DARK); else if (s > 0) box(A, -hl + 2, hl - 2, 0, d.yb + .05, -g - .2, g + .2, DARK); } else bogie(A, x, [-(d.ab ?? 1.25), d.ab ?? 1.25], g, r);
    }
    if (e === 'gang' || e === 'jac' || e === 'flat') {
      const a = s > 0 ? x1 : -hl + .01, b = s > 0 ? hl - .01 : x0, k = hw * (e === 'jac' ? .9 : .6), top = d.yr - (e === 'jac' ? 0 : .35);
      box(A, a - (s > 0 ? .02 : 0), b + (s < 0 ? .02 : 0), d.yb + .35, top, -k, k, e === 'jac' ? ANTH : DARK);
      if (!far) { const n = e === 'jac' ? 3 : 2, step = (b - a) / (n + 1); for (let i = 1; i <= n; i++) for (const z of [-1, 1]) side(A, a + step * i - .035, a + step * i + .035, d.yb + .38, top - .05, k + .012, z, G4); }
    } else if (!far) { coupler(A, s > 0 ? x1 - .05 : -hl, s > 0 ? hl : x0 + .05); if (d.plough !== 0) { const p = d.nose.p[d.nose.p.length - 1]; plough(A, s > 0 ? x1 : x0, s, hw * Math.min(.86, p[3] + .12), p[2]); } }
  }
  if (!far) {
    // underfloor equipment in several greys, air tanks, and (low-floor units) a skirt down between the bogies
    const u0 = bx[1] + .15, u1 = bx[0] - .15, yl = Math.max(.3, d.yb - .42);
    if (u1 - u0 > 1.5 && d.under !== 0) {
      const L = u1 - u0, parts = L > 8 ? [[0, .17, G2, .2], [.2, .34, G1, .3], [.37, .66, G3, .24], [.7, .8, G1, .34], [.83, 1, G2, .22]] : [[0, .3, G2, .22], [.36, .7, G3, .28], [.76, 1, G1, .25]];
      for (const [p, q, c, in_] of parts) cap(A, u0 + L * p, u0 + L * q, yl, d.yb + .06, -hw + in_, hw - in_, c);
      box(A, u0, u1, d.yb - .1, d.yb + .04, -hw + .5, hw - .5, DARK);
    }
    // gutter at the roof edge, a sill line, and the cable duct on the roof
    const a = B.xnR + .05, b = B.xnF - .05;
    for (const s of [-1, 1]) { side(A, a, b, d.yr - .025, d.yr + .02, hw + .007, s, G4); side(A, a, b, d.yb, d.yb + .07, B.zOf(d.yb + .04) + .007, s, G1); }
    cap(A, a + 1.2, b - 1.2, d.H - .02, d.H + .045, -.2, -.08, G4);
    for (const [a, b, h, w, c] of d.roof?.(x0, x1) || []) roofBox(A, a, b, d.H, h, w, c);
    if (d.panto != null && !(tail && d.noTailPanto)) panto(A, d.panto, d.H + .05, 5.5);
    if (o.noseF) { noseLamps(A, B, o.noseF, d.len, o, tail); cabTrim(A, B, o.noseF, o, 1); }
    if (o.noseR) cabTrim(A, B, o.noseR, o, -1);
    d.extra?.(A, B, x0, x1, hw);
  } else { for (const [a, b, h, w, c] of (d.roof?.(x0, x1) || []).slice(0, o.noseF ? 0 : 1)) box(A, a, b, d.H - .13, d.H + h, -w, w, c || SILVER); if (d.panto != null) { A.quad([d.panto + .2, d.H, -.1], [d.panto + .2, d.H, .1], [d.panto - .1, 5.45, .1], [d.panto - .1, 5.45, -.1], DARK); if (!(o.noseF && d.H > 4.5)) box(A, d.panto - .1, d.panto + .1, 5.4, 5.5, -.8, .8, DARK); else A.quad([d.panto - .1, 5.46, -.8], [d.panto - .1, 5.46, .8], [d.panto + .1, 5.46, .8], [d.panto + .1, 5.46, -.8], DARK); } }
  return finish(A);
}
// flat faces stay flat; faces that meet at less than 35 degrees (roof edge, noses, tanks) are shaded as one smooth surface
function finish(A) {
  const g = A.geo(), p = g.attributes.position.array, nr = g.attributes.normal.array, at = new Map(), face = nr.slice(), key = (i) => ((Math.round(p[i] * 500) + 8000) * 16000 + Math.round(p[i + 1] * 500) + 8000) * 16000 + Math.round(p[i + 2] * 500) + 8000;
  for (let i = 0; i < p.length; i += 3) { const k = key(i); if (!at.has(k)) at.set(k, []); at.get(k).push(i); }
  for (const list of at.values()) for (const i of list) {
    let x = 0, y = 0, z = 0; const seen = [];
    for (const j of list) { const d = face[i] * face[j] + face[i + 1] * face[j + 1] + face[i + 2] * face[j + 2]; if (Math.abs(d) < .82) continue; const s = Math.sign(d), a = face[j] * s, b = face[j + 1] * s, c = face[j + 2] * s; if (seen.some((q) => q[0] * a + q[1] * b + q[2] * c > .999)) continue; seen.push([a, b, c]); x += a; y += b; z += c; }
    const l = Math.hypot(x, y, z); if (l > 0) { nr[i] = x / l; nr[i + 1] = y / l; nr[i + 2] = z / l; }
  }
  return g;
}
const V = {};
const add = (id, len, pivot, make, cab) => { V[id] = { len, pivot, near: () => make(false, false), far: () => make(true, false) }; if (cab) V[id].tail = () => make(false, true); };
const buffers = (A, x) => { for (const z of [-.87, .87]) { drum(A, x + .17, 1.07, z, .07, .17, 6, G3); drum(A, x + .36, 1.07, z, .2, .025, 8, G1, 'x', G4); } };
const passenger = (id, d, pivot, cab = d.ends.includes('nose')) => add(id, d.len, pivot, (far, tail) => car(d, far, tail), cab);
const W = (frame, glass = GLASS) => ({ g: glass, f: frame });
// single deck rows: skirt, lower panel, window band, upper panel, roof
const single = (yb, skirt, low, sill, top, band, up, yr, roof, H) => [[skirt[0], skirt[1]], [sill, low], [top, band], [yr + (H - yr) * .5, up], [H + 1, roof]];
const dd = (skirt, low, band, mid, upper, yr, roof, sk = .95) => [[sk, skirt], [1.35, low], [2.2, band], [2.95, mid], [3.75, band], [yr + .12, upper], [9, roof]];

// ---- IC 2000 double deck
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const IC = { w: 2.78, H: 4.6, yb: .55, yr: 3.85, f: .85, sill: 1.35, rows: dd(ANTH, WHITE, W(WHITE), WHITE, WHITE, 3.85, ANTH, 1.0), far: dd(ANTH, WHITE, W(WHITE, mix(WHITE, GLASS, .7)), WHITE, WHITE, 3.85, ANTH, 1.0), floor: .55, dt: 2.75, dw: [1.55, 2.4], bg: 3.3, under: 1 };
const icDoors = (x0, x1) => [[x0 + 4.9, 1.4, RED], [x1 - 4.9, 1.4, RED]];
passenger('ic2000', { ...IC, len: 26.8, ends: ['gang', 'gang'], doors: icDoors, win: (a, b) => [[a + 1, a + 3.7, 1.4], [a + 6.3, b - 6.3, 1.9], [b - 3.7, b - 1, 1.4]], roof: (a, b) => [[a + 2, a + 5.5, .1, .7, ROOFD], [b - 5.5, b - 2, .1, .7, ROOFD]] }, 19.7);
passenger('ic2000bt', { ...IC, extra: (A, B, a, b) => buffers(A, b), len: 27.0, ends: ['nose', 'gang'], coup: .65, bn: 3.9, doors: (a) => [[a + 4.9, 1.4, RED], [a + 19.5, 1.4, RED]], win: (a) => [[a + 6.3, a + 18.2, 1.9], [a + 20.7, a + 23, 1.4]],
  nose: { L: 2.2, p: [[0, 4.6, .55, 1], [.25, 4.52, .57, .99], [.5, 4.18, .62, .97], [.72, 3.5, .68, .94], [.93, 2.6, .75, .89], [1, 2.35, .8, .86]], cuts: [.14, .38, .84], ly: .5, hi: .2,
    scr: [[.53, .92, 1.08]], face: (A, B, o, s) => quarter(A, B, o.noseF, o, s, -.2, .3, 2.45, 3.2), paint: (u, y) => (y < 1.0 ? ANTH : u < .36 && y > 3.9 ? ANTH : u > .66 ? RED : u > .34 && y > 3.9 ? RED : null) },
  roof: (a) => [[a + 3, a + 6.5, .1, .7, ROOFD]] }, 19.7, false);
// ---- EW IV
const EW = { w: 2.82, H: 4.05, yb: .95, yr: 3.35, f: .85, sill: 1.95, rows: single(.95, [1.22, ANTH], WHITE, 1.95, 2.95, W(BAND), WHITE, 3.35, ROOF, 4.05), floor: .98, dt: 3.0, dw: [2.0, 2.8], under: 1 };
const ewDoors = (a, b) => [[a + 1.15, 1.0, RED], [b - 1.15, 1.0, RED]];
passenger('ew4', { ...EW, len: 26.4, ends: ['gang', 'gang'], doors: ewDoors, win: (a, b) => [[a + 2.6, b - 2.6, 1.95]], roof: (a, b) => [[a + 3, a + 7, .12, .8], [b - 7, b - 3, .12, .8]], extra: (A, B, a, b, hw) => { logo(A, a + 3, 1.48, hw, RED); } }, 19);
passenger('ew4bt', { ...EW, extra: (A, B, a, b) => buffers(A, b), len: 26.4, ends: ['nose', 'gang'], coup: .6, bn: 3.8, doors: (a, b) => [[a + 1.15, 1.0, RED], [b - 4.2, 1.0, RED]], win: (a, b) => [[a + 2.6, b - 5.6, 1.95]],
  nose: { L: 1.9, p: [[0, 4.05, .95, 1], [.3, 3.98, .95, .99], [.55, 3.72, .96, .96], [.75, 3.25, .97, .93], [.95, 2.45, 1.0, .9], [1, 2.3, 1.0, .88]], cuts: [.15, .42, .65, .85], ly: .5, hi: .2,
    scr: [[.52, .94, 1.08]], face: (A, B, o, s) => quarter(A, B, o.noseF, o, s, -.15, .32, 2.35, 3.0), paint: (u, y) => (y < 1.22 ? ANTH : u < .36 && y > 3.45 ? ANTH : u > .66 ? RED : u > .34 && y > 3.45 ? RED : null) },
  roof: (a) => [[a + 3, a + 7, .12, .8]] }, 19, false);
// ---- panorama coach: glass up into the roof
passenger('pano', { ...EW, len: 26.4, H: 4.2, yr: 3.25, f: .5, ends: ['gang', 'gang'], rows: [[1.22, ANTH], [1.85, WHITE], [3.92, W(BAND)], [9, BAND]], far: [[1.22, ANTH], [1.85, WHITE], [3.92, W(BAND)], [9, BAND]], wm: .05, doors: ewDoors, win: (a, b) => [[a + 2.6, b - 2.6, 1.8, .14]],
  extra: (A, B, a, b, hw) => { for (const s of [-1, 1]) for (const [p, q] of [[a + .05, a + .62], [a + 1.68, a + 2.35], [b - 2.35, b - 1.68], [b - .62, b - .05]]) { side(A, p, q, 1.86, 2.95, hw + .01, s, RED); side(A, p, q, 2.95, 3.07, hw + .01, s, YELLOW); } } }, 19);
// ---- Zurich double deck push-pull (DPZ)
const DPZ = { w: 2.78, H: 4.6, yb: .6, yr: 3.85, f: .85, sill: 1.35, rows: [[.98, NAVY], [1.35, BLUE], [2.2, W(BLUE)], [2.95, WHITE], [3.75, W(BLUE)], [3.97, BLUE], [9, ROOFD]], far: dd(NAVY, BLUE, W(BLUE, mix(BLUE, GLASS, .6)), WHITE, BLUE, 3.85, ROOFD, .98), floor: .6, dt: 2.75, dw: [1.5, 2.4] };
passenger('dpz', { ...DPZ, len: 26.8, ends: ['gang', 'gang'], doors: (a, b) => [[a + 4.7, 1.4, RED], [b - 4.7, 1.4, RED]], win: (a, b) => [[a + 1, a + 3.4, 1.3], [a + 6.1, b - 6.1, 1.9], [b - 3.4, b - 1, 1.3]], roof: (a, b) => [[a + 2, a + 5.5, .1, .7, ROOFD], [b - 5.5, b - 2, .1, .7, ROOFD]] }, 19.5);
passenger('dpzbt', { ...DPZ, extra: (A, B, a, b) => buffers(A, b), len: 26.8, ends: ['nose', 'gang'], coup: .65, bn: 3.9, doors: (a) => [[a + 4.7, 1.4, RED], [a + 19.3, 1.4, RED]], win: (a) => [[a + 6.1, a + 18, 1.9], [a + 20.5, a + 22.8, 1.3]],
  nose: { L: 1.9, p: [[0, 4.6, .6, 1], [.3, 4.55, .6, .99], [.58, 4.25, .65, .97], [.76, 3.75, .68, .95], [1, 2.45, .8, .89]], cuts: [.15, .45, .68, .9], ly: .4, sign: GREEN, scr: [[.74, .98, 1.05]],
    face: (A, B, o, s) => quarter(A, B, o.noseF, o, s, -.1, .4, 2.35, 3.0), paint: (u, y) => (y < .98 ? NAVY : u > .55 ? RED : u > .3 && y > 3.9 ? RED : null) } }, 19.5, false);
// ---- Domino (RBDe 560 and driving trailer)
const DOM = { extra: (A, B, a, b) => buffers(A, b), w: 2.9, H: 4.0, yb: .95, yr: 3.35, f: .6, sill: 1.95, rows: [[1.25, ANTH], [1.95, WHITE], [2.95, W(BAND)], [3.2, WHITE], [3.35, RED], [3.675, ROOF], [9, ROOF]], floor: .98, dt: 3.0, dw: [2.0, 2.8], coup: .55, bn: 3.9,
  nose: { L: .9, p: [[0, 4.0, .95, 1], [.5, 3.92, .95, .98], [1, 3.6, 1.0, .94]], cuts: [], ly: .2,
    face: (A, B, o, s) => { const n = o.noseF || o.noseR; tip(A, B, n, o, s, 2.3, 3.98, -1.22, 1.22, DARK, .012); for (const z of [-1, 1]) tip(A, B, n, o, s, 2.42, 3.6, z * .08, z * 1.12, GLASS, .024); tip(A, B, n, o, s, 1.4, 1.75, -1.25, 1.25, DARK, .012); tip(A, B, n, o, s, 2.3, 3.7, -.07, .07, RED, .03); quarter(A, B, n, o, s, -.55, .15, 2.15, 2.9); },
    paint: (u, y) => (y < 1.25 ? ANTH : u > .62 ? RED : null) } };
const domDoors = (a, b) => [[a + 5, 1.3, RED], [b - 5, 1.3, RED]], domWin = (a, b) => [[a + 1.2, a + 3.8, 1.4], [a + 6.3, b - 6.3, 1.8], [b - 3.8, b - 2.2, 1.6]];
passenger('rbde', { ...DOM, len: 25, ends: ['nose', 'gang'], doors: domDoors, win: domWin, panto: -5.5, roof: (a) => [[a + 1.5, a + 4.5, .14, .75], [-2.5, 3.5, .12, .8, ROOFD]] }, 17.6);
passenger('abt', { ...DOM, len: 25, ends: ['nose', 'gang'], doors: domDoors, win: domWin, roof: (a) => [[a + 2, a + 5, .12, .75]] }, 17.6);

// ---- multiple units: an end car (nose at +x) and a middle car
function unit(id, d, [le, pe], [lm, pm], o = {}) {
  passenger(id + '_e', { ...d, ...o.e, panto: -le / 2 + 4.6, noTailPanto: true, len: le, ends: ['nose', o.joint || 'gang'], doors: o.de, win: o.we }, pe);
  passenger(id + '_m', { ...d, ...o.m, len: lm, ends: [o.joint || 'gang', o.joint || 'gang'], doors: o.dm, win: o.wm, nose: null }, pm, false);
}
const ac = (n) => (a, b) => Array.from({ length: n }, (_, i) => { const c = a + ((b - a) * (i + .5)) / n; return [c - 1.5, c + 1.5, .12, .8]; });
// Giruno: long pointed red-tipped nose, low floor, Jacobs bogies
unit('giruno', { w: 2.9, H: 4.26, yb: .5, yr: 3.55, f: .9, sill: 1.95, rows: [[1.02, ANTH], [1.95, WHITE], [2.95, W(BAND)], [3.4, WHITE], [3.55, RED], [3.905, ROOF], [9, ROOF]], floor: .6, dt: 3.0, dw: [1.5, 2.75], coup: .15, bn: 6.2, lv: [1.55, 2.45, 3.3],
  nose: { L: 6.6, p: [[0, 4.26, .5, 1], [.18, 4.22, .5, .99], [.36, 3.92, .5, .96], [.55, 3.25, .52, .9], [.72, 2.6, .55, .81], [.86, 2.12, .6, .67], [.95, 1.82, .66, .52], [1, 1.55, .78, .36]], cuts: [.28, .64], ly: .72, hi: .66,
    scr: [[.34, .68, .9]], face: (A, B, o, s) => quarter(A, B, o.noseF, o, s, .16, .34, 2.65, 3.15),
    paint: (u, y) => (y < 1.02 ? (u > .7 ? WHITE : ANTH) : u > .84 && y < 2.3 ? WHITE : u > .72 ? RED : u > .26 && y > 3.4 ? RED : u > .05 ? WHITE : null) } },
  [22.25, 17.5], [17.5, 17.5], { joint: 'jac', e: { roof: (a) => [[a + 2, a + 6, .12, .8], [a + 8, a + 11, .12, .8]] }, m: { roof: ac(2) },
    de: (a) => [[a + 6, 1.2, RED]], we: (a) => [[a + 1, a + 4.6, 1.8], [a + 7.4, a + 13.6, 1.8]], dm: (a, b) => [[b - 2.6, 1.2, RED]], wm: (a, b) => [[a + .9, b - 4, 1.8]] });
// ICN: bulbous nose with red face, tilting stock with strong tumblehome
const flank = (xs, y0, y1, col) => (A, hw) => { for (const s of [-1, 1]) for (const [a, b] of xs) side(A, a, b, y0, y1, hw + .009, s, col); };
unit('icn', { w: 2.83, H: 3.95, yb: .85, yr: 3.0, f: .8, sill: 1.9, tuck: .17, rows: [[1.2, ANTH], [1.9, WHITE], [2.8, W(BAND)], [2.94, WHITE], [3.0, RED], [3.475, LGREY], [9, LGREY]], floor: .9, dt: 2.95, dw: [1.95, 2.7], coup: .25, bn: 5.2, bg: 3.6, lv: [1.5, 2.35, 3.25],
  nose: { L: 5.2, p: [[0, 3.95, .85, 1], [.25, 3.9, .82, .98], [.48, 3.68, .78, .94], [.68, 3.22, .76, .87], [.84, 2.65, .78, .77], [.94, 2.15, .85, .64], [1, 1.75, .98, .48]], cuts: [.36, .76], ly: .72, hi: .8,
    scr: [[.38, .8, .82]], face: (A, B, o, s) => quarter(A, B, o.noseF, o, s, .2, .4, 2.25, 2.8),
    paint: (u, y) => (y < 1.2 ? (u > .8 ? DARK : ANTH) : u > .88 && y < 1.85 ? WHITE : u > .5 && y > 1.8 ? RED : u > .2 && y > 2.95 ? RED : u > .02 ? WHITE : null) } },
  [27.65, 19], [26.7, 19], { e: { roof: (a) => [[a + 2, a + 7, .12, .7], [a + 10, a + 15, .1, .7]], extra: (A, B, a, b, hw) => { flank([[a + 1.95, a + 2.7]], 1.95, 2.75, RED)(A, hw); cross(A, B.xnF - 4, 1.55, hw - .04); } }, m: { roof: ac(2), extra: (A, B, a, b, hw) => flank([[a + 1.95, a + 2.7]], 1.95, 2.75, RED)(A, hw) },
    de: (a) => [[a + 1.4, 1.0, WHITE], [a + 14.5, 1.0, WHITE]], we: (a) => [[a + 2.8, a + 13.2, 1.7], [a + 16, a + 21, 1.7]], dm: (a, b) => [[a + 1.4, 1.0, WHITE], [b - 1.4, 1.0, WHITE]], wm: (a, b) => [[a + 2.8, b - 2.8, 1.7]] });
// Twindexx FV-Dosto: black face in a red frame
const TW = { w: 2.8, H: 4.59, yb: .5, yr: 3.85, f: .95, sill: 1.35, rows: dd(DARK, WHITE, W(BAND), WHITE, WHITE, 3.85, ROOF, 1.02), floor: .55, dt: 2.85, dw: [1.45, 2.6], lv: [4.2] };
unit('tw', { ...TW, coup: .2, bn: 5.0, nose: { L: 4.4, p: [[0, 4.59, .5, 1], [.25, 4.5, .5, .99], [.5, 4.0, .5, .96], [.72, 3.15, .52, .91], [.88, 2.35, .58, .82], [1, 1.7, .75, .66]], cuts: [.12, .38, .8, .94], ly: .62, hi: .74,
  scr: [[.36, .99, .88, BAND, null], [.42, .86, .76]],
  face: (A, B, o, s) => { const n = o.noseF || o.noseR; tip(A, B, n, o, s, 1.45, 4.59, -.72, .72, BAND); tip(A, B, n, o, s, 1.28, 1.45, -.84, .84, LGREY, .02); for (const z of [-1, 1]) tip(A, B, n, o, s, 1.28, 4.59, z * .72, z * .84, LGREY, .016); quarter(A, B, n, o, s, .16, .36, 2.3, 3.1); },
  paint: (u, y) => (y < 1.02 ? DARK : u > .4 && y > 1.2 ? RED : u > .22 && y > 2.0 && y < 3.75 ? DARK : u > .02 ? WHITE : null) } },
  [27.0, 19], [24.43, 19], { e: { roof: (a) => [[a + 2, a + 6, .06, .7, ROOFD], [a + 9, a + 14, .06, .7, ROOFD]], extra: (A, B, a, b, hw) => cross(A, B.xnF - 6.5, 2.6, hw) }, m: { roof: (a, b) => [[a + 3, b - 3, .07, .7, ROOFD]] },
    de: (a) => [[a + 4.6, 1.35, RED], [a + 17, 1.35, RED]], we: (a) => [[a + 1, a + 3.4, 1.3], [a + 6, a + 15.7, 1.9], [a + 18.4, a + 21, 1.4]], dm: (a, b) => [[a + 4.4, 1.35, RED], [b - 4.4, 1.35, RED]], wm: (a, b) => [[a + 1, a + 3.2, 1.3], [a + 5.8, b - 5.8, 1.9], [b - 3.2, b - 1, 1.3]] });
// Astoro (ETR 610): silver-white, red sweeping nose
const AST = { w: 2.83, H: 4.1, yb: .85, yr: 3.15, f: .85, sill: 1.95, tuck: .14, rows: [[1.25, ANTH], [1.95, WHITE], [2.85, W(BAND)], [3.05, WHITE], [3.17, RED], [3.625, LGREY], [9, LGREY]], floor: .9, dt: 3.0, dw: [2.0, 2.75], lv: [1.55, 2.4, 3.4], bg: 3.6 };
unit('ast', { ...AST, coup: .15, bn: 6.0, nose: { L: 6.4, p: [[0, 4.1, .85, 1], [.2, 4.05, .83, .98], [.4, 3.75, .8, .94], [.58, 3.15, .76, .88], [.74, 2.45, .72, .79], [.88, 2.0, .75, .66], [.96, 1.72, .82, .5], [1, 1.5, .92, .34]], cuts: [.3, .66], ly: .7, hi: .68,
  scr: [[.33, .68, .78]], face: (A, B, o, s) => quarter(A, B, o.noseF, o, s, .14, .34, 2.25, 2.9),
  paint: (u, y) => (y < 1.25 ? (u > .82 ? WHITE : ANTH) : u > .94 && y < 1.9 ? WHITE : u > .82 && y > 1.55 ? RED : u > .45 && y > 2.5 ? RED : u > .24 && y > 3.6 ? ANTH : u > .12 && y > 3.05 ? RED : u > .02 ? WHITE : null) } },
  [28.2, 19], [26.2, 19], { e: { roof: (a) => [[a + 2, a + 7, .1, .7], [a + 10, a + 15, .1, .7]], extra: (A, B, a, b, hw) => cross(A, B.xnF - 3, 1.55, hw - .03) }, m: { roof: ac(2) },
    de: (a) => [[a + 1.3, .95, RED]], we: (a) => [[a + 2.6, a + 19.6, 1.75]], dm: (a, b) => [[a + 1.3, .95, RED], [b - 1.3, .95, RED]], wm: (a, b) => [[a + 2.6, b - 2.6, 1.75]] });
// KISS family: SBB (Zurich S-Bahn paint) and BLS MUTZ
function kiss(id, skirt, body, door, face, roof, line, edge) {
  const rows = [[1.05, skirt], [1.35, body], [2.2, W(body)], [2.38, body], [2.5, line], [2.95, body], [3.75, W(body)], [3.82, body], [3.94, edge], [9, roof]];
  const pane = mix(body, GLASS, .65), far = [[1.05, skirt], [1.35, body], [2.2, W(body, pane)], [2.95, body], [3.75, W(body, pane)], [3.94, edge], [9, roof]];
  const d = { w: 2.8, H: 4.59, yb: .55, yr: 3.82, f: .95, sill: 1.35, rows, far, floor: .55, dt: 2.8, dw: [1.45, 2.6], coup: .5, bn: 4.6, lv: [4.15],
    nose: { L: 3.6, p: [[0, 4.59, .55, 1], [.25, 4.5, .55, .99], [.5, 4.08, .58, .96], [.72, 3.3, .62, .92], [.9, 2.4, .7, .86], [1, 1.95, .82, .78]], cuts: [.12, .38, .62, .82], ly: .5, hi: .2,
      scr: [[.36, .88, .9]], face: (A, B, o, s) => quarter(A, B, o.noseF, o, s, .02, .36, 2.3, 3.15),
      paint: door === RED ? (u, y) => (y < 1.05 ? skirt : u > .93 && y < 1.9 ? body : u > .66 ? face : u > .28 && y > 2.9 ? face : u > .02 ? body : null)
        : (u, y) => (y < 1.05 ? skirt : u > .72 && y > 1.3 && y < 3.0 ? face : u > .02 ? body : null) } };
  const over = door === RED ? flank : () => () => {};   // SBB: the red field of a door runs on up to the roof
  unit(id, d, [25.9, 18], [24.4, 18.5], { e: { roof: (a) => [[a + 2, a + 7, .08, .7, ROOFD]], extra: (A, B, a, b, hw) => { over([[a + 4.3, a + 5.7], [a + 16.5, a + 17.9]], 2.8, 3.8, RED)(A, hw); if (door === RED) cross(A, B.xnF - 2.4, 2.6, hw); } },
    m: { roof: (a, b) => [[a + 4, b - 4, .08, .7, ROOFD]], extra: (A, B, a, b, hw) => over([[a + 3.9, a + 5.3], [b - 5.3, b - 3.9]], 2.8, 3.8, RED)(A, hw) },
    de: (a) => [[a + 5, 1.4, door], [a + 17.2, 1.4, door]], we: (a) => [[a + 1, a + 3.6, 1.4], [a + 6.5, a + 15.7, 1.9], [a + 18.8, a + 21, 1.3]], dm: (a, b) => [[a + 4.6, 1.4, door], [b - 4.6, 1.4, door]], wm: (a, b) => [[a + 1, a + 3.4, 1.3], [a + 6, b - 6, 1.9], [b - 3.4, b - 1, 1.3]] });
}
kiss('kiss', NAVY, WHITE, RED, RED, ROOF, NAVY, WHITE);
kiss('mutz', ANTH, SILVER, LIME, LIME, ROOFD, SILVER, LIME);
// FLIRT family: SBB, BLS MIKA, SOB Traverso
function flirt(id, c, [le, lm]) {
  const d = { w: 2.88, H: 4.2, yb: .6, yr: 3.45, f: .9, sill: 1.6, rows: [[1.05, c.skirt], [1.48, c.body], [1.6, c.frame || c.body], [2.85, W(BAND)], [2.97, c.frame || c.body], [3.45, c.body], [3.6, c.stripe], [3.825, ROOF], [9, ROOF]], floor: .65, dt: 2.95, dw: [1.3, 2.65], coup: .55, bn: 4.0, lv: [2.2, 3.15],
    nose: { L: 3.5, p: [[0, 4.2, .6, 1], [.25, 4.08, .62, .98], [.5, 3.65, .65, .95], [.72, 3.0, .72, .91], [.9, 2.25, .82, .86], [1, 1.95, .95, .78]], cuts: [.12, .38, .62, .82], ly: .55, hi: .3,
      scr: [[.4, .86, .92]], face: (A, B, o, s) => quarter(A, B, o.noseF || o.noseR, o, s, -.05, .3, 2.0, 2.75), paint: (u, y) => (y < 1.05 ? (u > .85 ? DARK : c.skirt) : u > c.lip && y < (c.top ?? 9) ? c.face : u > .3 && y > 3.3 ? c.edge : u > .02 ? c.body : null) } };
  unit(id, d, [le, le - 3.2], [lm, lm], { joint: 'jac', e: { roof: (a) => [[a + 2, a + 6, .2, .85, SILVER], [a + 8, a + 12, .14, .8, ROOFD]] }, m: { roof: (a, b) => [[a + 1.5, a + 6, .18, .85, ROOFD], [a + 8, b - 1.5, .1, .8, SILVER]] },
    de: (a) => [[a + (le - 4) * .52, 1.35, c.door]], we: (a) => [[a + .9, a + (le - 4) * .52 - 1.1, 1.7], [a + (le - 4) * .52 + 1.1, a + le - 6, 1.7]], dm: (a) => [[a + lm * .5, 1.35, c.door]], wm: (a, b) => [[a + .9, a + lm * .5 - 1.1, 1.7], [a + lm * .5 + 1.1, b - .9, 1.7]] });
}
flirt('flirt', { skirt: ANTH, body: WHITE, stripe: RED, door: RED, face: RED, edge: RED, lip: .72 }, [21.2, 15.85]);
flirt('mika', { skirt: ANTH, body: SILVER, stripe: LIME, door: LIME, face: LIME, edge: SILVER, lip: .7, top: 2.5 }, [20.5, 16]);
flirt('trav', { skirt: DARK, body: COPPER, stripe: COPPER, frame: RED, door: SILVER, face: COPPER, edge: COPPER, lip: .9 }, [21, 18]);
// BLS Loetschberger (RABe 535): wide, green doors and roof edge
unit('b535', { w: 3.02, H: 4.15, yb: .65, yr: 3.4, f: .9, sill: 1.65, rows: [[1.05, ANTH], [1.65, SILVER], [2.85, W(BAND)], [3.15, SILVER], [3.62, LIME], [9, ROOF]], floor: .7, dt: 3.0, dw: [1.3, 2.65], coup: .45, bn: 3.6, bg: 2.6, ab: 1.1, lv: [2.3],
  nose: { L: 1.9, p: [[0, 4.15, .65, 1], [.35, 4.05, .65, .98], [.65, 3.65, .7, .95], [.88, 2.8, .8, .91], [1, 2.25, .9, .86]], cuts: [.18, .5], ly: .5, hi: .2, scr: [[.45, .95, .98]],
    face: (A, B, o, s) => quarter(A, B, o.noseF, o, s, -.1, .35, 2.0, 2.75), paint: (u, y) => (y < 1.05 ? ANTH : u > .82 ? LIME : u > .02 && y > 3.15 ? LIME : u > .02 ? SILVER : null) } },
  [18.6, 14], [12.75, 8.8], { joint: 'gang', e: { roof: (a) => [[a + 1.5, a + 5, .16, .9], [a + 7, a + 11, .1, .8, ROOFD]] }, m: { bg: 2.3, ab: .9, roof: (a) => [[a + 2, a + 9, .12, .85, ROOFD]] },
    de: (a) => [[a + 7.5, 1.35, LIME]], we: (a) => [[a + 1, a + 6.4, 1.8], [a + 8.6, a + 14, 1.8]], dm: () => [[0, 1.35, LIME]], wm: (a, b) => [[a + .8, -1.1, 1.7], [1.1, b - .8, 1.7]] });
// Thurbo GTW 2/6: two end cars resting on a short power module
const GTW = { w: 3.0, H: 3.85, yb: .62, yr: 3.15, f: .95, sill: 1.55, rows: [[1.05, ANTH], [1.55, WHITE], [2.75, W(BAND)], [3.15, WHITE], [3.55, WHITE], [9, ROOF]], floor: .65, dt: 2.9, dw: [1.3, 2.6], lv: [2.2] };
passenger('gtw_e', { ...GTW, len: 17.4, ends: ['nose', 'flat'], coup: .45, bn: 3.0, ab: .9, noBogie: [false, true],
  nose: { L: 3.2, p: [[0, 3.85, .62, 1], [.3, 3.72, .65, .97], [.55, 3.4, .68, .92], [.75, 2.85, .72, .86], [.9, 2.3, .8, .77], [1, 1.95, .92, .66]], cuts: [.15, .42, .65], ly: .5, hi: .2,
    scr: [[.34, .97, .92]], face: (A, B, o, s) => { const n = o.noseF; tip(A, B, n, o, s, 1.4, 1.85, -.85, .85, BAND); quarter(A, B, n, o, s, -.2, .34, 1.75, 2.75); }, paint: (u, y) => (y < 1.05 ? ANTH : u > .02 ? WHITE : null) },
  doors: (a) => [[a + 3.4, 1.35, RED], [a + 10.4, 1.35, LIME]], win: (a) => [[a + .5, a + 2.3, 1.8], [a + 4.6, a + 9.2, 1.6], [a + 11.6, a + 13, 1.4]], roof: (a) => [[a + 1.5, a + 5, .18, .9, SILVER], [a + 6.5, a + 10, .1, .8, ROOFD]] }, 13);
add('gtw_p', 4.8, 2.0, (far) => {
  const A = new Acc(); loft(A, { x0: -2.15, x1: 2.15, w: 2.92, H: 3.95, yb: .7, yr: 3.45, f: .9, sill: 1.6, coarse: far, rows: far ? [[3.45, SILVER], [9, ROOF]] : [[1.15, ANTH], [2.0, SILVER], [3.0, ANTH], [3.45, SILVER], [9, ROOF]] });
  if (!far) for (const s of [-1, 1]) { box(A, s > 0 ? 2.05 : -2.95, s > 0 ? 2.95 : -2.05, .72, 3.62, -1.3, 1.3, DARK); for (let i = 0; i < 4; i++) { const x = s * (2.2 + i * .13); box(A, x - .035, x + .035, .7, 3.66, -1.34, 1.34, G3); } }   // bellows right up to the end cars, which rest on it
  if (far) { box(A, -1.2, 1.2, 0, .75, -.95, .95, DARK); box(A, -2.9, 2.9, .72, 3.62, -1.3, 1.3, DARK); } else { bogie(A, 0, [-.95, .95], .72, .43); for (const z of [-1, 1]) for (let i = 0; i < 4; i++) box(A, -1.5 + i * .8, -1.1 + i * .8, 2.15, 2.85, z * 1.46 - .02, z * 1.46 + .02, SILVER); }
  if (!far) panto(A, .3, 3.95); return finish(A);
});

// ------------------------------------------------------------------ locomotives
function loco(o, far, tail) {
  const A = new Acc(), hl = o.len / 2, x1 = hl - o.coup, x0 = o.single ? -hl + .45 : -x1, hw = o.w / 2, nose = o.nose;
  const cabwin = []; for (const s of o.single ? [1] : [-1, 1]) if (o.cab) { const [from, w, y0, y1] = o.cab, m = s * (x1 - from); cabwin.push({ a: m - w / 2, b: m + w / 2, y0, y1 }); }
  const B = loft(A, { x0, x1, w: o.w, H: o.H, yb: o.yb, yr: o.yr, f: o.f, sill: o.sill, tuck: .03, rows: o.rows, lv: o.lv, coarse: far, noseF: nose, noseR: o.single ? null : nose, cabwin });
  if (far && o.bogies.length > 2) box(A, o.bogies[0] - 2, o.bogies[2] + 2, 0, o.yb + .05, -.95, .95, DARK); else for (const x of o.bogies) if (far) box(A, x - 2.2, x + 2.2, 0, o.yb + .05, -.95, .95, DARK); else bogie(A, x, o.ax, .72, .6);
  if (far) for (const [a, b, h, w, c] of o.roof.slice(0, 1)) box(A, a, b, o.H - .13, o.H + h, -w, w, c || SILVER);
  if (far) { const x = o.pantoX; A.quad([x + .2, o.H, -.1], [x + .2, o.H, .1], [x - .1, 5.45, .1], [x - .1, 5.45, -.1], DARK); box(A, x - .1, x + .1, 5.4, 5.5, -.8, .8, DARK); return finish(A); }
  for (const [p, q, c, in_] of [[-1, -.45, G2, .35], [-.36, .3, G3, .28], [.4, 1, G1, .4]]) cap(A, o.tank * p, o.tank * q, .42, o.yb + .06, -hw + in_, hw - in_, c);
  for (const [a, b, h, w, c] of o.roof) roofBox(A, a, b, o.H, h, w, c);
  panto(A, o.pantoX, o.H + o.ph, 5.5); if (!o.single) panto(A, -o.pantoX, o.H + o.ph - .1, o.H + .55, -1);
  // roof busbar on insulators, gutters, frame edge
  box(A, -o.pantoX + .8, o.pantoX - .8, o.H + .34, o.H + .38, -.05, .05, RUST0); for (let i = -2; i <= 2; i++) cap(A, i * 1.3 - .05, i * 1.3 + .05, o.H, o.H + .35, -.06, .06, RUST0);
  for (const s of [-1, 1]) { side(A, B.xnR + .05, B.xnF - .05, o.yr - .03, o.yr + .02, hw + .007, s, G4); side(A, B.xnR + .05, B.xnF - .05, o.yb, o.yb + .09, hw - .02, s, G1); }
  for (const s of [-1, 1]) {
    if (o.single && s < 0) { box(A, -hl + .01, x0 + .02, o.yb + .3, o.H - .6, -hw * .6, hw * .6, DARK); continue; }
    coupler(A, s > 0 ? x1 - .1 : -hl, s > 0 ? hl : -x1 + .1);
    box(A, s * x1 - .12, s * x1 + .1, .9, 1.22, -hw * .8, hw * .8, o.beam || DARK);
    for (const z of [-.87, .87]) { drum(A, s * (x1 + .17), 1.07, z, .07, .17, 6, G3); drum(A, s * (x1 + .36), 1.07, z, .2, .025, 8, G1, 'x', G4); }
    plough(A, s * x1, s, hw * .9, .94);
    const p = nose.p[nose.p.length - 1], w = p[3] * hw, y = o.lampY, red = s < 0 || tail, col = red ? TAIL : LAMP;
    for (const z of [-w * .66, w * .66]) { end(A, s * (x1 + .012), y - .05, y + .23, z - .2, z + .2, DARK); box(A, s * x1 - .03, s * x1 + .045, y + .02, y + .16, z - .11, z + .11, col, 1); }
    if (!red) box(A, x1 - .05, x1 + .045, p[1] - .2, p[1] - .06, -.14, .14, col, 1);
    if (o.face) { const [f0, f1] = o.face; end(A, s * (x1 + .008), f0 - .07, f1 + .07, -w * .9, w * .9, DARK); if (o.onepane) end(A, s * (x1 + .018), f0, f1, -w * .84, w * .84, GLASS); for (const z of [-1, 1]) { if (!o.onepane) end(A, s * (x1 + .018), f0, f1, z * w * .84, z * .1, GLASS); beam(A, [s * (x1 + .045), f0 + .05, z * .3], [s * (x1 + .045), f0 + .5, z * .62], .025, G4); } }
    else cabTrim(A, B, nose, o, s);
    // cab door with its window, handrails and steps
    const dx = s * (x1 - o.door), y0 = o.yb + .08, y1 = o.yr - .15;
    for (const z of [-1, 1]) {
      const Z = hw + .008;
      for (const k of [-.33, .33]) side(A, dx + k - .018, dx + k + .018, y0, y1, Z, z, DARK);
      side(A, dx - .33, dx + .33, y1 - .03, y1, Z, z, DARK); side(A, dx - .2, dx + .2, y1 - .7, y1 - .12, Z + .004, z, GLASS);
      for (const k of [-.43, .43]) box(A, dx + k - .02, dx + k + .02, y0 + .2, y1 - .5, z > 0 ? hw + .01 : -hw - .05, z > 0 ? hw + .05 : -hw - .01, ALU);
      for (const [sy, c] of [[.55, G3], [.88, G3]]) box(A, dx - .28, dx + .28, sy, sy + .05, z > 0 ? hw - .25 : -hw + .02, z > 0 ? hw - .02 : -hw + .25, c);
    }
  }
  o.extra?.(A, hw, x1, B); return finish(A);
}
// a small dark window on both flanks of the cab: from u0 to u1 along the nose (negative: in the straight wall)
function quarter(A, B, n, o, s, u0, u1, y0, y1) {
  const nx = s > 0 ? B.xnF : B.xnR;
  for (const z of [-1, 1]) { const P = (u, y) => { const p = B.at(nx + s * u * n.L, y, z); return [p[0], p[1], p[2] + z * .014]; }; A.quad(P(u0, y0), P(u1, y0), P(u1, y1), P(u0, y1), GLASS); }
}
// a panel on the upright tip of a nose (heights in the same section terms as the paint)
function tip(A, B, n, o, s, y0, y1, z0, z1, col, e = .014) {
  const x = s > 0 ? B.xnF + n.L : B.xnR - n.L, P = (y, z) => { const p = B.at(x, y, z < 0 ? -1 : 1), w = n.p[n.p.length - 1][3]; return [x + s * e, p[1], z]; };
  A.quad(P(y0, z0), P(y0, z1), P(y1, z1), P(y1, z0), col);
}
const addLoco = (id, o) => add(id, o.len, o.pivot, (far, tail) => loco(o, far, tail));
const sides = (A, hw, x0, x1, y0, y1, col) => { for (const s of [-1, 1]) box(A, x0, x1, y0, y1, s * (hw + .012) - .008, s * (hw + .012) + .008, col); };
addLoco('re460', { door: 4.1, cab: [3.25, .55, 2.45, 3.05], len: 18.5, pivot: 11, coup: .62, w: 2.95, H: 4.0, yb: 1.12, yr: 3.45, f: .95, sill: 1.6, rows: [[1.38, ANTH], [2.0, RED], [2.9, RED], [3.45, RED], [9, ROOF]], lv: [2.35, 3.15], bogies: [-5.5, 5.5], ax: [-1.4, 1.4], tank: 2.6, lampY: 1.42, pantoX: 5.3, ph: .2,
  nose: { L: 2.1, p: [[0, 4.0, 1.12, 1], [.25, 3.95, 1.12, .99], [.45, 3.74, 1.12, .97], [.6, 3.35, 1.12, .95], [.9, 2.35, 1.12, .9], [1, 2.15, 1.15, .86]], cuts: [.36, .52, .75], hi: .42,
    scr: [[.52, .9, 1.12]], face: (A, B, o, s) => quarter(A, B, o.noseF, o, s, -.12, .34, 2.55, 3.2), paint: (u, y) => (y < 1.38 ? ANTH : u < .47 && y > 3.55 ? ANTH : RED) },
  roof: [[-3.6, 3.6, .22, .8, SILVER], [3.8, 6, .12, .75, ROOFD], [-6, -3.8, .12, .75, ROOFD]],
  extra: (A, hw, x1) => {   // ribbed side walls, the big white emblem near one end, SBB CFF FFS near the other
    for (let y = 2.02; y < 3.36; y += .17) for (const z of [-1, 1]) side(A, -5.0, 5.0, y, y + .055, hw + .014, z, DRED);
    for (const z of [-1, 1]) {   // the emblem: two arrow heads and the cross between them, cut by the ribs
      const X = z > 0 ? 2.6 : -2.6, q = (a, b, c, d) => A.quad(...[a, b, c, d].map(([x, y]) => [X + x, y, z * (hw + .03)]), WHITE);
      for (const k of [-1, 1]) { q([k * 1.05, 2.68], [k * .5, 3.28], [k * .5, 3.02], [k * .82, 2.68]); q([k * 1.05, 2.68], [k * .82, 2.68], [k * .5, 2.34], [k * .5, 2.08]); }
      q([-.13, 2.2], [.13, 2.2], [.13, 3.16], [-.13, 3.16]); q([-.38, 2.55], [.38, 2.55], [.38, 2.81], [-.38, 2.81]);
    }
    for (let i = 0; i < 3; i++) logo(A, -3.6 + i * 2.3 * .9, 1.72, hw + .02, WHITE);
    for (const s of [-1, 1]) box(A, s * x1 - .02, s * x1 + .035, 1.72, 1.86, -.2, .2, WHITE, .2); } });
addLoco('re450', { single: true, door: 3.0, cab: [2.25, .5, 2.4, 3.05], sign: GREEN, len: 18.4, pivot: 10.2, coup: .6, w: 2.95, H: 4.0, yb: 1.12, yr: 3.5, f: .95, sill: 1.6, rows: [[1.38, DARK], [2.0, BLUE], [2.9, BLUE], [3.5, BLUE], [9, ROOF]], lv: [2.4], bogies: [-5.1, 5.1], ax: [-1.3, 1.3], tank: 2.4, lampY: 1.45, pantoX: 3.5, ph: .15,
  nose: { L: 1.6, p: [[0, 4.0, 1.12, 1], [.35, 3.97, 1.12, .99], [.65, 3.76, 1.12, .97], [.8, 3.4, 1.12, .95], [1, 2.35, 1.12, .91]], cuts: [.18, .5, .9], scr: [[.77, .99, 1.1]],
    face: (A, B, o, s) => quarter(A, B, o.noseF, o, s, -.25, .4, 2.45, 3.15), paint: (u, y) => (y < 1.38 ? DARK : RED) },
  roof: [[-5, 2, .18, .8, SILVER]], extra: (A, hw) => { for (let y = 2.1; y < 3.2; y += .18) sides(A, hw, -5.6, 3.6, y, y + .055, NAVY); cross(A, -2.4, 1.85, hw); logo(A, -1.8, 1.73, hw, WHITE); for (let x = -5.2; x < 3; x += 1.35) sides(A, hw, x, x + .9, 3.2, 3.34, G2); } });
const boxy = (H, roofC, body, skirt) => ({ w: 2.95, H, yb: 1.15, yr: H - .42, f: .9, sill: 1.6, rows: [[1.4, skirt], [2.55, body], [3.2, body], [H - .15, body], [9, roofC]], lv: [2.55, 3.2], lampY: 1.5, ph: .15, door: 1.25,
  nose: { L: .9, p: [[0, H, 1.15, 1], [.4, H - .03, 1.15, .98], [1, H - .42, 1.15, .9]], cuts: [], paint: (u, y) => (y < 1.4 ? skirt : y > 3.2 && y < H - .15 ? body : body) }, face: [2.55, 3.3] });
const rails = (A, hw, x1) => { for (const s of [-1, 1]) for (const z of [-1, 1]) box(A, s * x1 + s * .03 - .02, s * x1 + s * .03 + .02, 1.35, 2.35, z * hw * .86 - .02, z * hw * .86 + .02, ALU); };
const slats = (x0, x1, n, col) => (A, hw) => { for (let i = 0; i < n; i++) { const x = x0 + ((x1 - x0) * i) / n; sides(A, hw, x, x + ((x1 - x0) / n) * .7, 2.75, 3.3, col); } };
const cabGlass = (A, hw, x1) => { for (const s of [-1, 1]) { const m = s * (x1 - 2.2); sides(A, hw, m - .36, m + .36, 2.5, 3.24, DARK); sides(A, hw + .008, m - .3, m + .3, 2.56, 3.18, GLASS); } };
const re44 = (xs) => (A, hw, x1) => {
  for (const s of [-1, 1]) {
    for (const x of xs) { side(A, x - .42, x + .42, 2.55, 3.2, hw + .006, s, ALU); side(A, x - .36, x + .36, 2.6, 3.15, hw + .012, s, GLASS); side(A, x - .55, x + .55, 3.36, 3.5, hw + .008, s, ANTH); }
    sides(A, hw, -x1 + 1.0, x1 - 1.0, 1.66, 1.73, WHITE);
    end(A, s * (x1 + .016), 1.66, 1.73, -hw * .9, hw * .9, WHITE); end(A, s * (x1 + .022), 2.0, 2.4, -.2, .2, WHITE); end(A, s * (x1 + .028), 2.03, 2.37, -.17, .17, RED);
    end(A, s * (x1 + .034), 2.16, 2.24, -.12, .12, WHITE); end(A, s * (x1 + .034), 2.08, 2.32, -.04, .04, WHITE);
  }
  for (let i = 0; i < 3; i++) logo(A, -3.3 + i * 2.5, 2.05, hw, SILVER);
  rails(A, hw, x1);
};
addLoco('re420', { ...boxy(3.95, ROOF, RED, G4), len: 15.5, pivot: 7.9, coup: .5, bogies: [-3.95, 3.95], ax: [-1.4, 1.4], tank: 1.7, pantoX: 3.9, roof: [[-2.6, 2.6, .25, .85, SILVER]],
  extra: (A, hw, x1) => { re44([-2.6, 0, 2.6])(A, hw, x1); cabGlass(A, hw, x1); } });
addLoco('re620', { ...boxy(3.95, ROOF, RED, G4), len: 19.31, pivot: 12.2, coup: .5, bogies: [-6.1, 0, 6.1], ax: [-1.1, 1.1], tank: 3.4, pantoX: 5.6, roof: [[-4, -1, .25, .85, SILVER], [1, 4, .25, .85, SILVER]],
  extra: (A, hw, x1) => { re44([-4.6, -1.6, 1.6, 4.6])(A, hw, x1); cabGlass(A, hw, x1); } });
const RGREY = C(0x6f7478);
addLoco('re485', { door: 2.6, len: 18.9, pivot: 10.4, coup: .6, w: 2.95, H: 3.95, yb: 1.2, yr: 3.45, f: .95, sill: 1.6, rows: [[1.45, ANTH], [2.9, RGREY], [3.45, RGREY], [9, ROOFD]], lv: [2.4], bogies: [-5.2, 5.2], ax: [-1.3, 1.3], tank: 2.6, lampY: 1.55, pantoX: 5.2, ph: .2,
  nose: { L: 1.9, p: [[0, 3.95, 1.2, 1], [.35, 3.9, 1.2, .97], [.7, 3.45, 1.2, .93], [1, 2.45, 1.2, .9]], cuts: [.18, .52, .85], scr: [[.56, .96, 1.05, GLASS, BLUE]],
    face: (A, B, o, s) => { const n = o.noseF; quarter(A, B, n, o, s, -.1, .32, 2.45, 3.1); tip(A, B, n, o, s, 2.9, 3.95, -1.22, 1.22, BLUE, .01); }, paint: (u, y) => (y < 1.45 ? ANTH : LIME) },
  roof: [[-3.5, 3.5, .2, .8, ANTH]], extra: (A, hw, x1) => { for (const s of [-1, 1]) sides(A, hw, s * (x1 - 2.6) - .75, s * (x1 - 2.6) + .75, 1.45, 3.4, LIME); sides(A, hw, -.2, 1.3, 1.9, 2.55, LIME); logo(A, -2.3, 2.0, hw + .01, BLUE); logo(A, -2.3, 2.3, hw + .01, BLUE); } });

// ------------------------------------------------------------------ freight wagons
function wagonBase(A, len, far, deck = 1.2, col = ANTH) {
  const hl = len / 2;
  box(A, -hl + .5, hl - .5, deck - .25, deck, -1.3, 1.3, col);
  for (const s of [-1, 1]) {
    const x = s * (hl - 2.1); if (far) box(A, x - 1.4, x + 1.4, 0, deck - .2, -.95, .95, DARK); else bogie(A, x, [-.9, .9], .72, .46);
    if (!far) { coupler(A, s > 0 ? hl - .55 : -hl, s > 0 ? hl : -hl + .55); for (const z of [-.87, .87]) { drum(A, s * (hl - .34), 1.05, z, .07, .2, 6, G3); drum(A, s * (hl - .12), 1.05, z, .19, .025, 8, G1, 'x', G4); } box(A, s * (hl - .62) - .1, s * (hl - .62) + .1, deck - .3, deck - .02, -1.3, 1.3, col); }
  }
}
const wagon = (id, len, make) => add(id, len, len - 4.2, (far) => { const A = new Acc(); make(A, far, len / 2); return finish(A); });
const shade = (c, k) => c.map((v) => v * k);
// a container or swap body: corrugated sides as alternating shades
function container(A, x0, x1, y0, y1, col, far, hw = 1.22, n) {
  if (far) return box(A, x0, x1, y0, y1, -hw, hw, col);
  n = n || Math.round((x1 - x0) / .55); const d = (x1 - x0) / n, lo = shade(col, .78), hi = shade(col, 1.08);
  for (let i = 0; i < n; i++) { const a = x0 + i * d, c = i % 2 ? lo : col; for (const s of [-1, 1]) A.quad([a, y0, s * hw], [a + d, y0, s * hw], [a + d, y1, s * hw], [a, y1, s * hw], c); }
  for (const s of [-1, 1]) { for (const x of [x0, x1 - .12]) side(A, x, x + .12, y0, y1, hw + .006, s, shade(col, .62)); side(A, x0, x1, y0, y0 + .12, hw + .012, s, shade(col, .62)); side(A, x0, x1, y1 - .09, y1, hw + .012, s, shade(col, .62)); }
  for (const x of [x0 - .006, x1 + .006]) for (const z of [-.75, -.3, .3, .75]) end(A, x, y0 + .08, y1 - .08, z - .025, z + .025, ALU);
  A.quad([x0, y1, -hw], [x1, y1, -hw], [x1, y1, hw], [x0, y1, hw], hi); A.quad([x0, y0, -hw], [x1, y0, -hw], [x1, y0, hw], [x0, y0, hw], DARK);
  for (const x of [x0, x1]) A.quad([x, y0, -hw], [x, y0, hw], [x, y1, hw], [x, y1, -hw], shade(col, .9));
}
wagon('w_cont', 19.74, (A, far) => { wagonBase(A, 19.74, far); container(A, -9.1, 3.1, 1.22, 3.81, C(0x1f4f8f), far); container(A, 3.3, 9.35, 1.22, 3.81, C(0xa8441c), far); });
wagon('w_post', 19.74, (A, far) => { wagonBase(A, 19.74, far); for (const [a, b] of [[-9.2, -1.75], [-1.45, 6]]) { container(A, a, b, 1.22, 3.9, YELLOW, far, 1.25, 8); if (!far) for (const s of [-1, 1]) box(A, a + .5, a + 2.5, 2.9, 3.35, s * 1.262 - .006, s * 1.262 + .006, DARK); } });
wagon('w_flat', 19.74, (A, far) => { wagonBase(A, 19.74, far); for (const s of [-1, 1]) box(A, -9.2, 9.2, 1.0, 1.32, s * 1.2 - .1, s * 1.2 + .1, DRED); if (!far) for (let x = -9; x <= 9.1; x += 3) box(A, x - .12, x + .12, 1.18, 1.3, -1.3, 1.3, DRED); });
// lorry semi-trailer in a pocket wagon
function trailer(id, tarp) {
  wagon(id, 17.1, (A, far) => {
    for (const s of [-1, 1]) { box(A, -8.05, 8.05, .85, 1.2, s * 1.33 - .1, s * 1.33 + .1, BLUE); const x = s * 6.45; if (far) box(A, x - 1.4, x + 1.4, 0, .9, -.95, .95, DARK); else { bogie(A, x, [-.9, .9], .72, .42); coupler(A, s > 0 ? 8 : -8.55, s > 0 ? 8.55 : -8); } box(A, s * 6.45 - 1.6, s * 6.45 + 1.6, .93, 1.12, -1.24, 1.24, ANTH); }
    box(A, 3.6, 8, 1.1, 1.3, -.9, .9, ANTH);
    loft(A, { x0: -7.6, x1: 6, w: 2.5, H: 3.95, yb: 1.18, yr: 3.75, f: 1.05, sill: 1.5, tuck: 0, coarse: true, rows: [[1.42, DARK], [9, tarp]] });
    box(A, -4.9, -1.9, .5, 1.34, -.95, .95, DARK);
    if (!far) for (const s of [-1, 1]) { for (let x = -7; x < 5.9; x += 1.1) side(A, x, x + .05, 1.45, 3.7, 1.258, s, DARK); side(A, -7.6, 6, 3.62, 3.74, 1.262, s, ALU); side(A, -7.6, 6, 1.42, 1.56, 1.264, s, G3); }
    if (!far) for (const x of [-4.6, -3.4, -2.2]) for (const s of [-1, 1]) drum(A, x, .88, s * 1.0, .5, .17, 8, TYRE, 'z', ANTH);
  });
}
trailer('w_trailer', C(0xc7cbcf));
function tank(id, col) {
  wagon(id, 16.4, (A, far) => {
    wagonBase(A, 16.4, far, 1.15, DARK); const n = far ? 8 : 12;
    drum(A, 0, 2.65, 0, 1.45, 6.9, n, col, 'x', col, 0);
    if (far) return;
    for (const s of [-1, 1]) { drum(A, s * 7.05, 2.65, 0, 1.18, .16, n, shade(col, .85), 'x', shade(col, .9), 0); for (const x of [s * 4.6]) box(A, x - .25, x + .25, 1.1, 1.5, -1.1, 1.1, DARK); }
    drum(A, 0, 2.65, 0, 1.47, .22, n, C(0xd8791c), 'x', C(0xd8791c), 0);
    box(A, -.5, .5, 4.0, 4.28, -.45, .45, DARK); box(A, -1.4, 1.4, 4.04, 4.14, -.7, .7, ANTH);
    for (const s of [-1, 1]) { for (const x of [-.45, .45]) box(A, x - .03, x + .03, 1.2, 4.1, s * 1.5 - .03, s * 1.5 + .03, ANTH); for (let y = 1.5; y < 4; y += .4) box(A, -.45, .45, y, y + .04, s * 1.5 - .02, s * 1.5 + .02, ANTH); }
  });
}
tank('w_tank', C(0x8d9296));
function heap(A, x0, x1, y0, y1, hw, col) {   // a ridge of gravel
  const n = 5, P = (i, s) => [x0 + ((x1 - x0) * i) / n, y0, s * hw], T = (i) => [x0 + ((x1 - x0) * Math.max(.4, Math.min(n - .4, i))) / n, y0 + (y1 - y0) * (i <= 0 || i >= n ? 0 : i % 2 ? 1 : .72), (i % 2 ? .12 : -.14)];
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) A.quad(P(i, s), P(i + 1, s), T(i + 1), T(i), shade(col, i % 2 ? 1 : .86));
}
function hopper(id, col, load) {
  wagon(id, 14.0, (A, far) => {
    wagonBase(A, 14.0, far, 1.2, DARK);
    for (const s of [-1, 1]) {
      A.quad([-6.3, 3.2, s * 1.5], [6.3, 3.2, s * 1.5], [6.3, 2.2, s * 1.5], [-6.3, 2.2, s * 1.5], col);
      A.quad([-6.3, 2.2, s * 1.5], [6.3, 2.2, s * 1.5], [4.7, 1.15, s * .95], [-4.7, 1.15, s * .95], shade(col, .85));
      A.quad([s * 6.3, 3.2, -1.5], [s * 6.3, 3.2, 1.5], [s * 6.3, 2.2, 1.5], [s * 6.3, 2.2, -1.5], col);
      A.quad([s * 6.3, 2.2, -1.5], [s * 6.3, 2.2, 1.5], [s * 4.7, 1.15, .95], [s * 4.7, 1.15, -.95], shade(col, .8));
      if (!far) box(A, -6.36, 6.36, 3.14, 3.26, s * 1.5 - .06, s * 1.5 + .06, ANTH); if (!far) box(A, s * 6.3 - .06, s * 6.3 + .06, 3.14, 3.26, -1.5, 1.5, ANTH);
      if (!far) for (let x = -4.5; x <= 4.6; x += 1.8) box(A, x - .07, x + .07, 2.2, 3.15, s * 1.52 - .04, s * 1.52 + .04, shade(col, .7));
    }
    A.quad([-6.3, 2.85, -1.47], [6.3, 2.85, -1.47], [6.3, 2.85, 1.47], [-6.3, 2.85, 1.47], load ? shade(STONE, .8) : shade(col, .45));
    if (load) for (const [a, b] of [[-6, -.1], [.1, 6]]) heap(A, a, b, 2.86, 3.85, 1.4, STONE);
  });
}
hopper('w_gravel', C(0x8a3a24), true); hopper('w_empty', C(0x6a6e72), false);
wagon('w_timber', 19.9, (A, far) => {
  wagonBase(A, 19.9, far, 1.25, RUST);
  for (const x of [-9.2, -4.9, -4.3, -.3, .3, 4.3, 4.9, 9.2]) if (!far || Math.abs(x) > 9) for (const s of [-1, 1]) box(A, x - .08, x + .08, 1.2, 3.75, s * 1.38 - .08, s * 1.38 + .08, DARK);
  for (const [a, b] of [[-9, -5.1], [-4.1, -.5], [.5, 4.1], [5.1, 9]]) {
    if (far) { box(A, a, b, 1.25, 3.3, -1.25, 1.25, TIMBER); continue; }
    let i = 0; for (const [y, zs] of [[1.6, [-.9, -.3, .3, .9]], [2.15, [-.6, 0, .6]], [2.7, [-.9, -.3, .3, .9]], [3.22, [-.3, .3]]]) for (const z of zs) { const j = (i++ * 7) % 5 * .05; drum(A, (a + b) / 2 + j - .1, y, z, .31, (b - a) / 2 - .12, 6, shade(TIMBER, .85 + j), 'x', WOOD, 0); }
  }
});
wagon('w_autos', 27.0, (A, far) => {   // two-deck car carrier
  wagonBase(A, 27, far, 1.05, C(0x3f5668)); const F = C(0x6d8496);
  for (const s of [-1, 1]) {
    if (!far) for (let x = -12.6; x <= 12.7; x += 4.2) { box(A, x - .09, x + .09, 1.0, 3.0, s * 1.35 - .05, s * 1.35 + .05, F); }
    box(A, -12.9, 12.9, 2.78, 2.98, s * 1.35 - .08, s * 1.35 + .08, F);
    if (!far) box(A, -12.9, 12.9, 1.28, 1.36, s * 1.35 - .04, s * 1.35 + .04, F);
  }
  A.quad([-12.9, 2.88, -1.32], [12.9, 2.88, -1.32], [12.9, 2.88, 1.32], [-12.9, 2.88, 1.32], ANTH);
  const cols = [0xd9d9d6, 0x23242a, 0x9a1a20, 0x8d9296, 0x1f3f70, 0xe4e4e0, 0x54585c, 0xb8bcc0].map(C);
  let i = 0; if (far) box(A, -11.7, 11.7, 1.36, 1.9, -.88, .88, cols[3]);
  for (const [y, xs] of [...(far ? [] : [[1.08, [-9.6, -3.2, 3.2, 9.6]]]), [2.9, [-9.6, -3.2, 9.6]]]) for (const x of xs) {
    const c = cols[(i++ * 3) % cols.length];
    box(A, x - 2.15, x + 2.15, y + .28, y + .85, -.88, .88, c);
    if (far) continue;
    box(A, x - 1.15, x + .85, y + .85, y + 1.3, -.8, .8, GLASS); box(A, x - 1.0, x + .55, y + 1.3, y + 1.36, -.76, .76, c);
    for (const w of [-1.35, 1.35]) box(A, x + w - .32, x + w + .32, y, y + .58, -.92, .92, TYRE);
  }
});
wagon('w_slide', 23.2, (A, far) => {   // covered sliding-wall wagon
  wagonBase(A, 23.2, far, 1.2, ANTH);
  const body = C(0xa7adb2), win = [];
  loft(A, { x0: -11, x1: 11, w: 2.9, H: 4.25, yb: 1.2, yr: 3.45, f: .5, sill: 1.5, tuck: 0, coarse: far, rows: [[1.45, ANTH], [3.45, body], [9, SILVER]] });
  for (const s of [-1, 1]) side(A, 3.4, 9.8, 2.2, 3.15, 1.49, s, BLUE);
  if (!far) for (const s of [-1, 1]) for (let x = -10.9; x <= 11; x += 2.18) box(A, x - .06, x + .06, 1.45, 3.45, s * 1.465 - .02, s * 1.465 + .02, C(0x6f767c));
});

// ------------------------------------------------------------------ metre gauge
const M = { g: .5, r: .39, ab: .9, bg: 2.6 };
function metreUnit(id, c, le, lm) {
  const d = { ...M, w: 2.65, H: 3.85, yb: .65, yr: 3.15, f: .85, sill: 1.6, rows: [[c.sk, c.skirt], [1.6, c.low], [2.8, c.band], [3.15, c.up], [3.5, c.up], [9, ROOF]], floor: .7, dt: 2.9, dw: [1.4, 2.6], coup: .4, bn: 3.0, lv: [2.2],
    nose: { L: 2.6, p: [[0, 3.85, .65, 1], [.3, 3.72, .65, .97], [.6, 3.3, .68, .93], [.85, 2.55, .75, .86], [1, 2.05, .85, .77]], cuts: [.15, .45, .72, .93], ly: .45, hi: .2,
      scr: [[.34, .94, .88]], face: (A, B, o, s) => quarter(A, B, o.noseF, o, s, -.2, .34, 1.85, 2.75), paint: (u, y) => (y < c.sk ? c.skirt : u > .7 && y > 1.5 && y < 2.9 ? c.face : u > .3 && y > 3.15 ? WHITE : u > .02 && (y < 1.6 || y > 2.8) ? c.low : null) } };
  passenger(id + '_e', { ...d, len: le, ends: ['nose', 'gang'], panto: -le / 2 + 4, noTailPanto: true, doors: (a) => [[a + le * .42, 1.25, c.door]], win: (a) => [[a + .7, a + le * .42 - 1, 1.6], [a + le * .42 + 1, a + le - 4.4, 1.6]], roof: (a) => [[a + 1.5, a + 5, .15, .75, SILVER]], extra: c.mark }, le - 6.2);
  if (lm) passenger(id + '_m', { ...d, nose: null, len: lm, ends: ['gang', 'gang'], doors: () => [[0, 1.25, c.door]], win: (a, b) => [[a + .7, -1, 1.6], [1, b - .7, 1.6]], roof: (a, b) => [[b - 5, b - 1, .15, .75, ROOFD]] }, lm - 5.2, false);
}
metreUnit('zb', { sk: 1.05, skirt: ANTH, low: WHITE, band: W(RED), up: WHITE, door: SILVER, face: RED, mark: (A, B, a, b, hw) => {
  const x = B.xnF - 2.05, y = 1.12;
  for (const s of [-1, 1]) {
    A.quad([x - .25, 1.07, s * (hw + .008)], [B.xnF - .02, 1.07, s * (hw + .008)], [B.xnF - .02, 1.6, s * (hw + .008)], [x + .05, 1.6, s * (hw + .008)], RED);
    const bar = (p, q, r, t) => side(A, x + s * p + (s < 0 ? 1.1 : 0), x + s * r + (s < 0 ? 1.1 : 0), y + q, y + t, hw + .018, s, WHITE);
    bar(.2, .3, .52, .38); bar(.2, .06, .52, .14); A.quad([x + (s > 0 ? .2 : .9), y + .14, s * (hw + .018)], [x + (s > 0 ? .32 : .78), y + .14, s * (hw + .018)], [x + (s > 0 ? .52 : .58), y + .3, s * (hw + .018)], [x + (s > 0 ? .4 : .7), y + .3, s * (hw + .018)], WHITE);
    bar(.62, .06, .7, .46); bar(.7, .06, .92, .14); bar(.7, .26, .92, .34); bar(.86, .14, .94, .26);
  }
} }, 17, 14);
metreUnit('komet', { sk: 1.0, skirt: ANTH, low: WHITE, band: W(RED), up: RED, door: RED, face: RED }, 18.5, 0);
passenger('bob', { ...M, w: 2.65, H: 3.8, yb: .9, yr: 3.15, f: .55, sill: 1.85, rows: [[1.1, ANTH], [1.72, BLUE], [1.85, WHITE], [2.8, W(YELLOW)], [3.15, YELLOW], [3.42, BLUE], [9, ROOF]], far: [[1.1, ANTH], [1.85, BLUE], [2.8, W(YELLOW)], [3.15, YELLOW], [9, ROOF]], plough: 1, floor: .95, dt: 2.95, dw: [1.9, 2.7], len: 17.8, ends: ['nose', 'gang'], coup: .45, bn: 3.1,
  nose: { L: .9, p: [[0, 3.8, .9, 1], [.55, 3.72, .9, .96], [1, 3.25, .92, .9]], cuts: [.25], ly: .2, hi: .5, paint: (u, y) => (y < 1.1 ? ANTH : y < 1.85 ? BLUE : YELLOW) },
  doors: (a) => [[a + 1.2, 1.0, SILVER], [a + 12.6, 1.0, SILVER]], win: (a) => [[a + 2.4, a + 11.4, 1.5], [a + 13.8, a + 15.2, 1.4]], panto: -2.5, noTailPanto: true, roof: (a) => [[a + 8, a + 11, .14, .7, SILVER]], extra: (A, B, a, b, hw) => {
    for (const [p, q] of [[a + 2, a + 11.7], [a + 13.5, b - .3]]) for (const s of [-1, 1]) for (const y of [1.2, 1.34]) side(A, p, q, y, y + .07, B.zOf(y) + .012, s, WHITE);
    const n = hw * .9, x = b + .008, on = (e, y0, y1, z0, z1, c, g) => end(A, x + e, y0, y1, z0, z1, c, g);
    for (const z of [-1, 1]) { on(0, 1.98, 3.02, z * .34, z * n * .93, DARK); on(.01, 2.05, 2.95, z * .39, z * n * .88, GLASS); beam(A, [x + .03, 2.08, z * .5], [x + .03, 2.6, z * .9], .025, G3); }
    on(0, 1.15, 3.05, -.3, .3, DARK); on(.01, 1.17, 3.02, -.27, .27, SILVER); on(.02, 2.15, 2.9, -.18, .18, GLASS); on(.01, 1.72, 1.85, -n, n, WHITE);
    on(.015, 3.07, 3.25, -.5, .5, DARK); on(.025, 3.11, 3.21, -.35, .35, AMBER, .7);
  } }, 11.6);
// RhB: Ge 4/4 III with its coaches
addLoco('rhb_ge', { door: 1.45, len: 16.0, pivot: 8.4, coup: .5, w: 2.65, H: 3.85, yb: 1.0, yr: 3.4, f: .7, sill: 1.5, rows: [[1.25, ANTH], [2.5, RED], [3.15, RED], [3.6, RED], [9, ROOF]], lv: [2.4, 3.15], bogies: [-4.2, 4.2], ax: [-1.0, 1.0], tank: 2.0, lampY: 1.35, pantoX: 4.0, ph: .15,
  nose: { L: 1.0, p: [[0, 3.85, 1.0, 1], [.5, 3.8, 1.0, .97], [1, 3.35, 1.0, .9]], cuts: [], paint: (u, y) => (y < 1.25 ? ANTH : RED) }, face: [2.4, 3.15], roof: [[-2.6, 2.6, .22, .75, SILVER]],
  onepane: true, extra: (A, hw) => { for (let x = -5; x < 5; x += 1.25) sides(A, hw, x, x + .85, 3.42, 3.55, ANTH); logo(A, -2.4, 2.2, hw, WHITE); logo(A, .4, 2.2, hw, WHITE); } });
passenger('rhb_c', { ...M, w: 2.65, H: 3.7, yb: .95, yr: 3.1, f: .55, sill: 1.85, rows: [[1.15, ANTH], [1.62, RED], [1.74, WHITE], [1.85, RED], [2.75, W(BAND)], [3.1, RED], [3.4, RED], [9, ROOF]], floor: .95, dt: 2.85, dw: [1.9, 2.65], len: 18.5, ends: ['gang', 'gang'], bg: 2.7, doors: (a, b) => [[a + 1, .9, LGREY], [b - 1, .9, LGREY]], win: (a, b) => [[a + 2.2, b - 2.2, 1.55]] }, 13, false);

// ------------------------------------------------------------------ export
export const VEHICLES = V;

// boxes [E0, N0, E1, N1] in LV95 km
const R = { geneva: [2485, 1108, 2545, 1155], leman: [2525, 1138, 2565, 1165], west: [2535, 1145, 2610, 1210], jura: [2545, 1200, 2600, 1255], aare: [2585, 1195, 2650, 1248], basel: [2595, 1245, 2645, 1272], zurich: [2645, 1225, 2715, 1270], east: [2695, 1245, 2765, 1280], rhein: [2720, 1185, 2765, 1260], walen: [2685, 1195, 2765, 1232], luzern: [2645, 1200, 2695, 1230], gotthardN: [2675, 1150, 2700, 1215], ticino: [2680, 1075, 2730, 1155], valais: [2555, 1100, 2660, 1135], loetsch: [2600, 1125, 2645, 1180], oberland: [2595, 1160, 2640, 1185], bern: [2575, 1170, 2635, 1225] };
const MAIN = [R.geneva, R.leman, R.west, R.aare, R.zurich, R.east], GOTTHARD = [R.basel, R.aare, R.luzern, R.zurich, R.gotthardN, R.ticino];
const rep = (n, id) => Array.from({ length: n }, () => [id, 1]), mid = (ids) => ids.map((id) => [id, 1]);
const unitOf = (id, mids) => [[id + '_e', 1], ...rep(mids, id + '_m'), [id + '_e', -1]];
const T = (id, name, op, v, weight, use, area, cars, gauge = 'standard') => ({ id, name, gauge, op, area, v, weight, use, cars });
const W3 = (list) => list.split(' ').map((s) => ['w_' + s, 1]);
export const TRAINS = [
  T('ic2000', 'IC 2000 with Re 460', 'SBB', 44, 5, 'long', MAIN.concat([R.basel, R.walen, R.oberland, R.loetsch]), [['re460', 1], ...rep(7, 'ic2000'), ['ic2000bt', -1]]),
  T('ew4', 'EW IV with Re 460', 'SBB', 39, 4, 'long', [R.aare, R.basel, R.zurich, R.luzern, R.walen, R.rhein, R.bern, R.oberland], [['re460', 1], ...rep(8, 'ew4'), ['ew4bt', -1]]),
  T('eurocity', 'Eurocity with panorama coach', 'SBB', 36, 1, 'long', [R.basel, R.aare, R.zurich, R.walen, R.rhein, R.bern, R.oberland], [['re460', 1], ...rep(3, 'ew4'), ['pano', 1], ...rep(3, 'ew4')]),
  T('giruno', 'Giruno RABe 501', 'SBB', 50, 3, 'long', GOTTHARD.concat([R.walen, R.rhein]), [['giruno_e', 1], ...mid(Array(9).fill('giruno_m')), ['giruno_e', -1]]),
  T('icn', 'ICN RABDe 500', 'SBB', 46, 4, 'long', [R.leman, R.west, R.jura, R.aare, R.basel, R.zurich, R.east], unitOf('icn', 5)),
  T('icn2', 'ICN double set', 'SBB', 46, 2, 'long', [R.leman, R.west, R.jura, R.aare, R.zurich, R.east], unitOf('icn', 5).concat(unitOf('icn', 5))),
  T('twindexx', 'FV-Dosto RABe 502', 'SBB', 44, 4, 'long', MAIN.concat([R.basel, R.walen, R.oberland]), unitOf('tw', 6)),
  T('astoro', 'Astoro RABe 503', 'SBB', 42, 2, 'long', [R.geneva, R.leman, R.valais, R.bern, R.loetsch, R.aare, R.basel], unitOf('ast', 5)),
  T('kiss', 'S-Bahn Zurich KISS RABe 511', 'SBB', 36, 4, 'regional', [R.zurich], unitOf('kiss', 4)),
  T('dpz', 'S-Bahn Zurich Re 450 DPZ', 'SBB', 33, 3, 'regional', [R.zurich], [['re450', 1], ['dpz', 1], ['dpz', 1], ['dpzbt', -1]]),
  T('flirt', 'FLIRT RABe 523', 'SBB', 33, 4, 'regional', [R.geneva, R.leman, R.valais, R.ticino, R.luzern, R.basel, R.aare], unitOf('flirt', 2)),
  T('domino', 'Domino RBDe 560', 'SBB', 30, 2, 'regional', [R.jura, R.west, R.valais, R.rhein, R.walen], [['rbde', 1], ['abt', -1]]),
  T('mutz', 'BLS MUTZ RABe 515', 'BLS', 36, 3, 'regional', [R.bern], unitOf('mutz', 2)),
  T('mika', 'BLS MIKA RABe 528', 'BLS', 33, 3, 'regional', [R.bern, R.oberland, [2560, 1195, 2600, 1215], [2615, 1195, 2668, 1218]], unitOf('mika', 4)),
  T('b535', 'BLS Lötschberger RABe 535', 'BLS', 31, 2, 'regional', [[2590, 1170, 2635, 1232]], unitOf('b535', 2)),
  T('traverso', 'SOB Traverso RABe 526', 'SOB', 34, 3, 'long', [R.luzern, [2680, 1205, 2750, 1262], R.gotthardN, R.ticino, R.aare], unitOf('trav', 6)),
  T('gtw', 'Thurbo GTW', 'THURBO', 28, 3, 'regional', [R.east, [2670, 1260, 2730, 1295]], [['gtw_e', 1], ['gtw_p', 1], ['gtw_e', -1]]),
  T('containers', 'Container train, Re 10/10', 'CARGO', 25, 5, 'freight', null, [['re620', 1], ['re420', 1], ...W3('cont cont cont flat post cont post cont flat cont cont cont post cont flat cont cont')]),
  T('intermodal', 'Lorry semi-trailers, BLS Cargo Re 485', 'CARGO', 27, 4, 'freight', [R.basel, R.aare, R.bern, R.oberland, R.loetsch, R.valais, R.gotthardN, R.ticino], [['re485', 1], ['re485', 1], ...W3('trailer trailer trailer trailer flat trailer trailer trailer trailer cont trailer trailer flat trailer trailer trailer trailer trailer trailer')]),
  T('tanks', 'Tank wagons', 'CARGO', 24, 3, 'freight', [R.basel, R.aare, R.west, R.geneva, R.leman, R.zurich], [['re420', 1], ...W3('tank tank tank tank tank tank tank tank tank tank tank tank tank tank tank tank tank')]),
  T('gravel', 'Gravel hoppers', 'CARGO', 21, 3, 'freight', [R.leman, R.west, R.bern, R.aare, R.zurich, R.east], [['re420', 1], ...W3('gravel gravel gravel gravel gravel empty gravel gravel gravel gravel empty empty gravel gravel gravel gravel')]),
  T('timber', 'Timber train', 'CARGO', 22, 2, 'freight', [R.west, R.jura, R.aare, R.zurich, R.east, R.walen, R.rhein, R.luzern], [['re420', 1], ...W3('timber timber timber flat timber timber timber timber flat timber timber')]),
  T('cars', 'New cars on double-deck carriers', 'CARGO', 24, 2, 'freight', [R.basel, R.aare, R.zurich, R.west, R.leman], [['re420', 1], ...W3('autos autos autos autos autos autos autos autos autos autos')]),
  T('covered', 'Sliding-wall wagons and hoppers', 'CARGO', 25, 3, 'freight', null, [['re620', 1], ...W3('slide slide slide cont slide empty slide slide post slide slide flat slide slide')]),
  T('zb', 'Zentralbahn ADLER', 'ZB', 22, 3, 'regional', [[2625, 1168, 2670, 1212], [2664, 1182, 2682, 1205]], [['zb_e', 1], ...mid(['zb_m', 'zb_m', 'zb_m', 'zb_m', 'zb_m']), ['zb_e', -1]], 'metre'),
  T('rhb', 'Rhaetian Railway Ge 4/4 III', 'RHB', 19, 4, 'long', [[2690, 1160, 2765, 1200], [2750, 1135, 2835, 1200], [2775, 1120, 2815, 1165]], [['rhb_ge', 1], ...rep(8, 'rhb_c')], 'metre'),
  T('mgb', 'Matterhorn Gotthard Bahn Komet', 'MGB', 18, 3, 'regional', [[2620, 1093, 2645, 1135], [2640, 1125, 2712, 1175]], [['komet_e', 1], ['komet_e', -1]], 'metre'),
  T('bob', 'Berner Oberland-Bahn', 'BOB', 16, 2, 'regional', [[2630, 1158, 2648, 1173]], [['bob', 1], ['bob', -1]], 'metre'),
];
