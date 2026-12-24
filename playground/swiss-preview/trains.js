// Swiss trains as cheap instanced shapes: SBB, BLS, SOB, Thurbo, freight and metre gauge. x forward, y up, z right, y = 0 at the
// top of the rail, x = 0 at the middle of the vehicle. Geometry only (material solid() of airprops.js), body paint is in the mesh
// itself (no strips laid on top, so nothing can z-fight). VEHICLES[id] = { len, pivot, near(), far(), tail? }; tail() is near() with
// red lamps, for a cab end that stands last in a train and turned round (optional: without it that end shows white lamps).
import * as THREE from 'three';
import { Acc } from './airprops.js?v=c1226d';

const C = (h) => new THREE.Color(h).toArray();
const RED = C(0xc50f1c), DRED = C(0x8c0d16), WHITE = C(0xe8e8e3), LGREY = C(0xd2d4d2), SILVER = C(0xaeb3b7), ANTH = C(0x363a40), DARK = C(0x1a1c1f), BAND = C(0x22262b),
  GLASS = C(0x111a22), ROOF = C(0x777c80), ROOFD = C(0x4d5156), TYRE = C(0x121212), BLUE = C(0x1d3a7a), NAVY = C(0x17275a), LIME = C(0x8fc31f), COPPER = C(0xb06c3c), COPPERD = C(0x7a4a2a),
  YELLOW = C(0xf2c200), PURPLE = C(0x7b3f98), TEAL = C(0x0f8a78), RUST = C(0x6e3b28), TIMBER = C(0x7a5434), WOOD = C(0xc89a62), STONE = C(0x8d877c), LAMP = [1, .94, .78], TAIL = [.75, .04, .02];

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
// bogie at x (std gauge; g = half gauge, r = wheel radius), axles at x + each of ax
function bogie(A, x, ax, g, r, x0 = null, x1 = null) {
  const wide = g + .2;
  for (const a of ax) for (const s of [-1, 1]) drum(A, x + a, r, s * g, r, .07, 8, TYRE, 'z', ANTH);
  const lo = x0 ?? x + Math.min(...ax) - r * .7, hi = x1 ?? x + Math.max(...ax) + r * .7;
  for (const s of [-1, 1]) box(A, lo, hi, r * .85, r * 1.5, s * wide - .07, s * wide + .07, DARK);
  box(A, (lo + hi) / 2 - .3, (lo + hi) / 2 + .3, r * .9, r * 2.3, -g + .12, g - .12, DARK);
}
function panto(A, x, roofY, top = 5.5, back = 1) {   // raised pantograph
  for (const s of [-1, 1]) box(A, x - .55, x + .55, roofY - .06, roofY + .14, s * .42 - .06, s * .42 + .06, ANTH);
  const knee = [x - back * .8, (roofY + top) / 2, 0]; beam(A, [x + back * .2, roofY + .1, 0], knee, .11, DARK); beam(A, knee, [x, top - .06, 0], .09, DARK);
  box(A, x - .2, x + .2, top - .08, top - .02, -.8, .8, DARK); for (const s of [-1, 1]) beam(A, [x, top - .05, s * .8], [x, top - .22, s * 1], .05, DARK);
}
const roofBox = (A, x0, x1, y, h, w, col = SILVER) => box(A, x0, x1, y - .13, y + h, -w, w, col);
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
  for (const [d, w] of doors) { xs.push(d - w / 2, d + w / 2); if (!o.coarse && o.dw) xs.push(d - w / 2 + .17, d + w / 2 - .17); }
  xs = [...new Set(xs.filter((x) => x >= x0 - 1e-6 && x <= x1 + 1e-6).map((x) => Math.round(x * 1000) / 1000))].sort((a, b) => a - b);
  const uOf = (x) => (x > xnF + 1e-3 ? [(x - xnF) / o.noseF.L, o.noseF] : x < xnR - 1e-3 ? [(xnR - x) / o.noseR.L, o.noseR] : [0, x >= xnF - 1e-3 ? o.noseF : x <= xnR + 1e-3 ? o.noseR : null]);
  const lerp = (p, u) => { let i = 0; while (i < p.length - 2 && u > p[i + 1][0]) i++; const a = p[i], b = p[i + 1], k = Math.max(0, Math.min(1, (u - a[0]) / (b[0] - a[0] || 1))); return [1, 2, 3].map((j) => a[j] + (b[j] - a[j]) * k); };
  const at = (x, y, s) => { const [u, n] = uOf(x); if (!n || u <= 0) return [x, y, s * zOf(y)]; const [top, bot, w] = lerp(n.p, u); return [x, bot + ((y - yb) / (H - yb)) * (top - bot), s * zOf(y) * w]; };
  const rowAt = (y) => { for (const r of rows) if (y < r[0]) return r[1]; return rows[rows.length - 1][1]; };
  const colour = (x, y, cap) => {
    const [u, n] = uOf(x);
    if (n && (u > 0 || cap)) { const low = o.coarse && !cap && y < yb + (H - yb) * .6; const c = n.paint?.(cap ? 1 : low ? .93 : o.coarse && y < H - .01 ? .02 : u, y); if (c) return c; }
    const r = rowAt(y);
    if (!(n && u > 0)) for (const [d, w, col] of doors) if (Math.abs(x - d) < w / 2 && y > (o.floor ?? yb) && y < o.dt) return o.dw && !o.coarse && Math.abs(x - d) < w / 2 - .17 && ((y > o.dw[0] && y < o.dw[1]) || (o.dw2 && y > o.dw2[0] && y < o.dw2[1])) ? GLASS : col;
    if (r.g) { if (n && u > 0) return r.f; for (const [a, b] of win) if (x > a && x < b) return r.g; return r.f; }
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
  for (let k = 0; k < lv.length - 1; k++) {
    const ya = lv[k], yc = lv[k + 1], ym = (ya + yc) / 2;
    for (const s of [-1, 1]) strip((x) => colour(x, ym), (a, b, col) => A.quad(at(a, ya, s), at(b, ya, s), at(b, yc, s), at(a, yc, s), col));
    for (const x of [x0, x1]) A.quad(at(x, ya, -1), at(x, ya, 1), at(x, yc, 1), at(x, yc, -1), colour(x === x1 ? x - .001 : x + .001, ym, true));
  }
  strip((x) => colour(x, H - .001), (a, b, col) => A.quad(at(a, H, -1), at(b, H, -1), at(b, H, 1), at(a, H, 1), col));
  strip(() => DARK, (a, b, col) => A.quad(at(a, yb, -1), at(b, yb, -1), at(b, yb, 1), at(a, yb, 1), col));
  return { at, zOf, xnF, xnR };
}
// lamps on a nose face that ends at x: two low ones and (front) one high on the nose
function noseLamps(A, B, n, len, o, tail) {
  const col = tail ? TAIL : LAMP, p = n.p[n.p.length - 1], top = p[1], bot = p[2], w = p[3] * o.w / 2, x = o.x1, y = bot + (top - bot) * (n.ly ?? .5);
  for (const s of [-1, 1]) box(A, x - .04, x + .035, y - .09, y + .09, s * w * .6 - .15, s * w * .6 + .15, col, 1);
  if (!tail && n.hi != null) { const q = B.at(B.xnF + n.hi * n.L, o.H, 1); box(A, q[0] - .11, q[0] + .11, q[1] - .03, q[1] + .09, -.17, .17, col, 1); }
}
const coupler = (A, x0, x1) => box(A, x0, x1, .85, 1.1, -.16, .16, DARK);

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
    if (e === 'gang' || e === 'jac' || e === 'flat') { const a = s > 0 ? x1 : -hl + .01, b = s > 0 ? hl - .01 : x0; box(A, a - (s > 0 ? .02 : 0), b + (s < 0 ? .02 : 0), d.yb + .35, d.yr - (e === 'jac' ? 0 : .35), -hw * (e === 'jac' ? .9 : .6), hw * (e === 'jac' ? .9 : .6), e === 'jac' ? ANTH : DARK); }
    else if (!far) coupler(A, s > 0 ? x1 - .05 : -hl, s > 0 ? hl : x0 + .05);
  }
  if (!far) {
    const u0 = bx[1] + .2, u1 = bx[0] - .2; if (u1 - u0 > 1.5 && d.under !== 0) box(A, u0 + .3, u1 - .3, Math.max(.28, d.yb - .42), d.yb + .08, -hw + .3, hw - .3, DARK);
    for (const [a, b, h, w, c] of d.roof?.(x0, x1) || []) roofBox(A, a, b, d.H, h, w, c);
    if (d.panto != null && !(tail && d.noTailPanto)) panto(A, d.panto, d.H + .05, 5.5);
    if (o.noseF) noseLamps(A, B, o.noseF, d.len, o, tail);
    d.extra?.(A, B, x0, x1, hw);
  } else { for (const [a, b, h, w, c] of (d.roof?.(x0, x1) || []).slice(0, o.noseF ? 0 : 1)) roofBox(A, a, b, d.H, h, w, c); if (d.panto != null) { A.quad([d.panto + .2, d.H, -.1], [d.panto + .2, d.H, .1], [d.panto - .1, 5.45, .1], [d.panto - .1, 5.45, -.1], DARK); if (!(o.noseF && d.H > 4.5)) box(A, d.panto - .1, d.panto + .1, 5.4, 5.5, -.8, .8, DARK); else A.quad([d.panto - .1, 5.46, -.8], [d.panto - .1, 5.46, .8], [d.panto + .1, 5.46, .8], [d.panto + .1, 5.46, -.8], DARK); } }
  return A.geo();
}
const V = {};
const add = (id, len, pivot, make, cab) => { V[id] = { len, pivot, near: () => make(false, false), far: () => make(true, false) }; if (cab) V[id].tail = () => make(false, true); };
const passenger = (id, d, pivot, cab = d.ends.includes('nose')) => add(id, d.len, pivot, (far, tail) => car(d, far, tail), cab);
const W = (frame, glass = GLASS) => ({ g: glass, f: frame });
// single deck rows: skirt, lower panel, window band, upper panel, roof
const single = (yb, skirt, low, sill, top, band, up, yr, roof, H) => [[skirt[0], skirt[1]], [sill, low], [top, band], [yr + (H - yr) * .5, up], [H + 1, roof]];
const dd = (skirt, low, band, mid, upper, yr, roof, sk = .95) => [[sk, skirt], [1.35, low], [2.2, band], [2.95, mid], [3.75, band], [yr + .12, upper], [9, roof]];

// ---- IC 2000 double deck
const IC = { w: 2.78, H: 4.6, yb: .55, yr: 3.85, f: .6, sill: 1.35, rows: dd(ANTH, LGREY, W(BAND), LGREY, LGREY, 3.85, ANTH, 1.0), floor: .55, dt: 2.75, dw: [1.55, 2.4], bg: 3.3, under: 1 };
const icDoors = (x0, x1) => [[x0 + 4.9, 1.4, RED], [x1 - 4.9, 1.4, RED]];
passenger('ic2000', { ...IC, len: 26.8, ends: ['gang', 'gang'], doors: icDoors, win: (a, b) => [[a + 1, a + 3.7, 1.4], [a + 6.3, b - 6.3, 1.9], [b - 3.7, b - 1, 1.4]], roof: (a, b) => [[a + 2, a + 5.5, .1, .7, ROOFD], [b - 5.5, b - 2, .1, .7, ROOFD]] }, 19.7);
passenger('ic2000bt', { ...IC, len: 27.0, ends: ['nose', 'gang'], coup: .65, bn: 3.9, doors: (a) => [[a + 4.9, 1.4, RED], [a + 19.5, 1.4, RED]], win: (a) => [[a + 6.3, a + 18.2, 1.9], [a + 20.7, a + 23, 1.4]],
  nose: { L: 2.6, p: [[0, 4.6, .55, 1], [.3, 4.5, .57, .98], [.65, 3.85, .65, .93], [.85, 2.7, .72, .88], [1, 1.95, .8, .8]], cuts: [.15, .5, .93], ly: .55, paint: (u, y) => (y < 1.0 ? ANTH : u > .25 && u < .82 && y > 3.0 ? GLASS : RED) },
  roof: (a) => [[a + 3, a + 6.5, .1, .7, ROOFD]] }, 19.7, false);
// ---- EW IV
const EW = { w: 2.82, H: 4.05, yb: .95, yr: 3.35, f: .55, sill: 1.95, rows: single(.95, [1.22, ANTH], LGREY, 1.95, 2.95, W(BAND), LGREY, 3.35, ROOF, 4.05), floor: .98, dt: 3.0, dw: [2.0, 2.8], under: 1 };
const ewDoors = (a, b) => [[a + 1.15, 1.0, RED], [b - 1.15, 1.0, RED]];
passenger('ew4', { ...EW, len: 26.4, ends: ['gang', 'gang'], doors: ewDoors, win: (a, b) => [[a + 2.6, b - 2.6, 1.95]], roof: (a, b) => [[a + 3, a + 7, .12, .8], [b - 7, b - 3, .12, .8]], extra: (A, B, a, b, hw) => { logo(A, a + 3, 1.48, hw, RED); } }, 19);
passenger('ew4bt', { ...EW, len: 26.4, ends: ['nose', 'gang'], coup: .6, bn: 3.8, doors: (a, b) => [[a + 1.15, 1.0, RED], [b - 4.2, 1.0, RED]], win: (a, b) => [[a + 2.6, b - 5.6, 1.95]],
  nose: { L: 2.0, p: [[0, 4.05, .95, 1], [.3, 4.0, .95, .99], [.7, 3.6, .97, .95], [1, 2.7, 1.0, .88]], cuts: [.5, .88], ly: .2, hi: .6, paint: (u, y) => (y < 1.22 ? ANTH : u > .2 && y > 2.5 && y < 3.75 && u < 1.01 ? (y > 2.5 ? GLASS : RED) : RED) },
  roof: (a) => [[a + 3, a + 7, .12, .8]] }, 19, false);
// ---- panorama coach: glass up into the roof
passenger('pano', { ...EW, len: 26.4, H: 4.2, yr: 3.25, f: .5, ends: ['gang', 'gang'], rows: [[1.22, ANTH], [1.85, LGREY], [3.92, W(LGREY)], [9, ROOF]], far: [[1.22, ANTH], [1.85, LGREY], [3.92, GLASS], [9, ROOF]], doors: ewDoors, win: (a, b) => [[a + 2.4, b - 2.4, 1.8, .14]] }, 19);
// ---- Zurich double deck push-pull (DPZ)
const DPZ = { w: 2.78, H: 4.6, yb: .6, yr: 3.85, f: .6, sill: 1.35, rows: dd(NAVY, WHITE, W(BAND), WHITE, BLUE, 3.85, ROOFD, .98), floor: .6, dt: 2.75, dw: [1.5, 2.4] };
passenger('dpz', { ...DPZ, len: 26.8, ends: ['gang', 'gang'], doors: (a, b) => [[a + 4.7, 1.4, RED], [b - 4.7, 1.4, RED]], win: (a, b) => [[a + 1, a + 3.4, 1.3], [a + 6.1, b - 6.1, 1.9], [b - 3.4, b - 1, 1.3]], roof: (a, b) => [[a + 2, a + 5.5, .1, .7, ROOFD], [b - 5.5, b - 2, .1, .7, ROOFD]] }, 19.5);
passenger('dpzbt', { ...DPZ, len: 26.8, ends: ['nose', 'gang'], coup: .65, bn: 3.9, doors: (a) => [[a + 4.7, 1.4, RED], [a + 19.3, 1.4, RED]], win: (a) => [[a + 6.1, a + 18, 1.9], [a + 20.5, a + 22.8, 1.3]],
  nose: { L: 2.1, p: [[0, 4.6, .6, 1], [.35, 4.45, .6, .98], [.75, 3.7, .68, .93], [1, 2.3, .8, .84]], cuts: [.18, .55, .9], ly: .4, paint: (u, y) => (y < .98 ? NAVY : u > .25 && u < .92 && y > 2.95 && y < 4.2 ? GLASS : RED) } }, 19.5, false);
// ---- Domino (RBDe 560 and driving trailer)
const DOM = { w: 2.9, H: 4.0, yb: .95, yr: 3.35, f: .6, sill: 1.95, rows: single(.95, [1.25, ANTH], WHITE, 1.95, 2.95, W(BAND), WHITE, 3.35, ROOF, 4.0), floor: .98, dt: 3.0, dw: [2.0, 2.8], coup: .55, bn: 3.9,
  nose: { L: 1.3, p: [[0, 4.0, .95, 1], [.45, 3.92, .95, .97], [.8, 3.5, .97, .93], [1, 3.05, 1.0, .9]], cuts: [.2], ly: .2, hi: .55, paint: (u, y) => (u > .45 && y > 2.2 && y < 3.75 ? GLASS : u > .02 ? RED : null) } };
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
unit('giruno', { w: 2.9, H: 4.26, yb: .5, yr: 3.55, f: .6, sill: 1.95, rows: single(.5, [1.02, ANTH], WHITE, 1.95, 2.95, W(BAND), WHITE, 3.55, ROOF, 4.26), floor: .6, dt: 3.0, dw: [1.5, 2.75], coup: .15, bn: 6.2, lv: [1.55, 2.45, 3.3],
  nose: { L: 6.6, p: [[0, 4.26, .5, 1], [.18, 4.22, .5, .99], [.36, 3.92, .5, .96], [.55, 3.25, .52, .9], [.72, 2.6, .55, .81], [.86, 2.12, .6, .67], [.95, 1.82, .66, .52], [1, 1.55, .78, .36]], cuts: [.28, .64], ly: .72, hi: .66,
    paint: (u, y) => (y < 1.02 ? (u > .7 ? WHITE : ANTH) : u > .84 ? RED : u > .28 && u < .66 && y > 3.3 ? GLASS : y > 3.55 && y < 4.05 ? RED : u > .64 && y > 3.3 ? RED : u > .05 ? WHITE : null) } },
  [22.25, 17.5], [17.5, 17.5], { joint: 'jac', e: { roof: (a) => [[a + 2, a + 6, .12, .8], [a + 8, a + 11, .12, .8]] }, m: { roof: ac(2) },
    de: (a) => [[a + 6, 1.2, RED]], we: (a) => [[a + 1, a + 4.6, 1.8], [a + 7.4, a + 13.6, 1.8]], dm: (a, b) => [[b - 2.6, 1.2, RED]], wm: (a, b) => [[a + .9, b - 4, 1.8]] });
// ICN: bulbous nose with red face, tilting stock with strong tumblehome
unit('icn', { w: 2.83, H: 3.95, yb: .85, yr: 3.0, f: .5, sill: 1.9, tuck: .17, rows: single(.85, [1.2, ANTH], WHITE, 1.9, 2.8, W(BAND), WHITE, 3.0, LGREY, 3.95), floor: .9, dt: 2.95, dw: [1.95, 2.7], coup: .25, bn: 5.2, bg: 3.6, lv: [1.5, 2.35, 3.25],
  nose: { L: 5.2, p: [[0, 3.95, .85, 1], [.25, 3.9, .82, .98], [.48, 3.68, .78, .94], [.68, 3.22, .76, .87], [.84, 2.65, .78, .77], [.94, 2.15, .85, .64], [1, 1.75, .98, .48]], cuts: [.36, .76], ly: .72, hi: .8,
    paint: (u, y) => (y < 1.2 ? (u > .8 ? DARK : ANTH) : u > .34 && u < .8 && y > 3.0 ? GLASS : u > .55 && y > 1.9 ? RED : y > 3.25 && u > .2 ? RED : u > .02 ? WHITE : null) } },
  [27.65, 19], [26.7, 19], { e: { roof: (a) => [[a + 2, a + 7, .12, .7], [a + 10, a + 15, .1, .7]], extra: (A, B, a, b, hw) => { for (const s of [-1, 1]) box(A, B.xnF - 1.1, B.xnF - .45, 1.55, 2.85, s * (hw - .012) - .03, s * (hw - .012) + .03, TEAL); cross(A, B.xnF - 4, 1.55, hw - .04); } }, m: { roof: ac(2) },
    de: (a) => [[a + 1.4, 1.0, LGREY], [a + 14.5, 1.0, LGREY]], we: (a) => [[a + 2.8, a + 13.2, 1.7], [a + 16, a + 21, 1.7]], dm: (a, b) => [[a + 1.4, 1.0, LGREY], [b - 1.4, 1.0, LGREY]], wm: (a, b) => [[a + 2.8, b - 2.8, 1.7]] });
// Twindexx FV-Dosto: black face in a red frame
const TW = { w: 2.8, H: 4.59, yb: .5, yr: 3.85, f: .7, sill: 1.35, rows: dd(DARK, WHITE, W(BAND), WHITE, WHITE, 3.85, ROOF, 1.02), floor: .55, dt: 2.85, dw: [1.45, 2.6], lv: [4.2] };
unit('tw', { ...TW, coup: .2, bn: 5.0, nose: { L: 4.4, p: [[0, 4.59, .5, 1], [.25, 4.5, .5, .99], [.5, 4.0, .5, .96], [.72, 3.15, .52, .91], [.88, 2.35, .58, .82], [1, 1.7, .75, .66]], cuts: [.12, .38, .8, .94], ly: .62, hi: .74,
  paint: (u, y) => (y < 1.02 ? DARK : u > .3 && y > 3.95 ? (u > .34 && u < .94 ? GLASS : RED) : u > .9 ? (y < 2.2 ? RED : GLASS) : u > .42 && y > 1.35 ? RED : u > .2 && y > 2.2 && y < 3.75 ? DARK : u > .02 ? WHITE : null) } },
  [27.0, 19], [24.43, 19], { e: { roof: (a) => [[a + 2, a + 6, .06, .7, ROOFD], [a + 9, a + 14, .06, .7, ROOFD]], extra: (A, B, a, b, hw) => cross(A, B.xnF - 6.5, 2.6, hw) }, m: { roof: (a, b) => [[a + 3, b - 3, .07, .7, ROOFD]] },
    de: (a) => [[a + 4.6, 1.35, RED], [a + 17, 1.35, RED]], we: (a) => [[a + 1, a + 3.4, 1.3], [a + 6, a + 15.7, 1.9], [a + 18.4, a + 21, 1.4]], dm: (a, b) => [[a + 4.4, 1.35, RED], [b - 4.4, 1.35, RED]], wm: (a, b) => [[a + 1, a + 3.2, 1.3], [a + 5.8, b - 5.8, 1.9], [b - 3.2, b - 1, 1.3]] });
// Astoro (ETR 610): silver-white, red sweeping nose
const AST = { w: 2.83, H: 4.1, yb: .85, yr: 3.15, f: .5, sill: 1.95, tuck: .14, rows: single(.85, [1.25, ANTH], WHITE, 1.95, 2.85, W(BAND), WHITE, 3.15, LGREY, 4.1), floor: .9, dt: 3.0, dw: [2.0, 2.75], lv: [1.55, 2.4, 3.4], bg: 3.6 };
unit('ast', { ...AST, coup: .15, bn: 6.0, nose: { L: 6.4, p: [[0, 4.1, .85, 1], [.2, 4.05, .83, .98], [.4, 3.75, .8, .94], [.58, 3.15, .76, .88], [.74, 2.45, .72, .79], [.88, 2.0, .75, .66], [.96, 1.72, .82, .5], [1, 1.5, .92, .34]], cuts: [.3, .66], ly: .7, hi: .68,
  paint: (u, y) => (y < 1.25 ? (u > .82 ? WHITE : ANTH) : u > .3 && u < .66 && y > 3.15 ? GLASS : u > .8 && y > 1.55 ? RED : u > .45 && y > 2.4 ? RED : u > .15 && y > 3.15 && y < 3.7 ? RED : u > .02 ? WHITE : null) } },
  [28.2, 19], [26.2, 19], { e: { roof: (a) => [[a + 2, a + 7, .1, .7], [a + 10, a + 15, .1, .7]], extra: (A, B, a, b, hw) => cross(A, B.xnF - 3, 1.55, hw - .03) }, m: { roof: ac(2) },
    de: (a) => [[a + 1.3, .95, RED]], we: (a) => [[a + 2.6, a + 19.6, 1.75]], dm: (a, b) => [[a + 1.3, .95, RED], [b - 1.3, .95, RED]], wm: (a, b) => [[a + 2.6, b - 2.6, 1.75]] });
// KISS family: SBB (Zurich S-Bahn paint) and BLS MUTZ
function kiss(id, skirt, body, door, face, lip, roof, edge = face) {
  const d = { w: 2.8, H: 4.59, yb: .55, yr: 3.82, f: .65, sill: 1.35, rows: dd(skirt, body, W(BAND), body, body, 3.82, roof, 1.05), floor: .55, dt: 2.8, dw: [1.45, 2.6], coup: .5, bn: 4.6, lv: [4.15],
    nose: { L: 3.9, p: [[0, 4.59, .55, 1], [.25, 4.48, .55, .99], [.5, 4.0, .58, .96], [.72, 3.2, .62, .92], [.9, 2.3, .7, .85], [1, 1.75, .82, .74]], cuts: [.12, .38, .62, .82], ly: .62, hi: .66,
      paint: (u, y) => (y < 1.05 ? skirt : u > .35 && u < .85 && y > 2.95 ? GLASS : u > .82 && y > 1.35 ? face : u > .5 && y > 2.2 ? edge : u > .12 && y > 3.75 ? edge : u > .9 ? lip : u > .02 ? body : null) } };
  unit(id, d, [25.9, 18], [24.4, 18.5], { e: { roof: (a) => [[a + 2, a + 7, .08, .7, ROOFD]], extra: (A, B, a, b, hw) => { if (door === RED) cross(A, B.xnF - 2.4, 2.6, hw); } }, m: { roof: (a, b) => [[a + 4, b - 4, .08, .7, ROOFD]] },
    de: (a) => [[a + 5, 1.4, door], [a + 17.2, 1.4, door]], we: (a) => [[a + 1, a + 3.6, 1.4], [a + 6.5, a + 15.7, 1.9], [a + 18.8, a + 21, 1.3]], dm: (a, b) => [[a + 4.6, 1.4, door], [b - 4.6, 1.4, door]], wm: (a, b) => [[a + 1, a + 3.4, 1.3], [a + 6, b - 6, 1.9], [b - 3.4, b - 1, 1.3]] });
}
kiss('kiss', NAVY, WHITE, RED, RED, WHITE, ROOF);
kiss('mutz', ANTH, SILVER, LIME, LIME, LIME, ROOFD, BAND);
// FLIRT family: SBB, BLS MIKA, SOB Traverso
function flirt(id, c, [le, lm]) {
  const d = { w: 2.88, H: 4.2, yb: .6, yr: 3.45, f: .65, sill: 1.6, rows: [[1.05, c.skirt], [1.6, c.body], [2.85, W(BAND)], [3.45, c.body], [3.82, c.stripe], [9, ROOF]], floor: .65, dt: 2.95, dw: [1.3, 2.65], coup: .55, bn: 4.0, lv: [2.2, 3.15],
    nose: { L: 3.7, p: [[0, 4.2, .6, 1], [.25, 4.08, .62, .98], [.5, 3.65, .65, .95], [.72, 3.0, .72, .91], [.9, 2.25, .82, .84], [1, 1.8, .95, .74]], cuts: [.12, .38, .62, .82], ly: .55, hi: .58,
      paint: (u, y) => (y < 1.05 ? (u > .85 ? DARK : c.skirt) : u > .3 && u < .92 && y > 2.2 ? (y > 3.82 && u < .45 ? c.stripe : GLASS) : u > .72 ? c.face : u > .3 && y > 1.6 ? c.side : u > .02 ? c.body : null) } };
  unit(id, d, [le, le - 3.2], [lm, lm], { joint: 'jac', e: { roof: (a) => [[a + 2, a + 6, .2, .85, SILVER], [a + 8, a + 12, .14, .8, ROOFD]] }, m: { roof: (a, b) => [[a + 1.5, a + 6, .18, .85, ROOFD], [a + 8, b - 1.5, .1, .8, SILVER]] },
    de: (a) => [[a + (le - 4) * .52, 1.35, c.door]], we: (a) => [[a + .9, a + (le - 4) * .52 - 1.1, 1.7], [a + (le - 4) * .52 + 1.1, a + le - 6, 1.7]], dm: (a) => [[a + lm * .5, 1.35, c.door]], wm: (a, b) => [[a + .9, a + lm * .5 - 1.1, 1.7], [a + lm * .5 + 1.1, b - .9, 1.7]] });
}
flirt('flirt', { skirt: ANTH, body: WHITE, stripe: RED, door: RED, face: RED, side: RED }, [21.2, 15.85]);
flirt('mika', { skirt: ANTH, body: SILVER, stripe: SILVER, door: LIME, face: LIME, side: SILVER }, [20.5, 16]);
flirt('trav', { skirt: DARK, body: COPPER, stripe: COPPERD, door: COPPERD, face: COPPER, side: COPPER }, [21, 18]);
// BLS Loetschberger (RABe 535): wide, green doors and roof edge
unit('b535', { w: 3.02, H: 4.15, yb: .65, yr: 3.4, f: .7, sill: 1.65, rows: [[1.05, ANTH], [1.65, SILVER], [2.85, W(BAND)], [3.15, SILVER], [3.62, LIME], [9, ROOF]], floor: .7, dt: 3.0, dw: [1.3, 2.65], coup: .45, bn: 3.6, bg: 2.6, ab: 1.1, lv: [2.3],
  nose: { L: 2.9, p: [[0, 4.15, .65, 1], [.3, 4.02, .65, .98], [.6, 3.5, .7, .94], [.85, 2.65, .78, .88], [1, 1.9, .9, .8]], cuts: [.15, .45, .72, .93], ly: .5, hi: .55, paint: (u, y) => (y < 1.05 ? ANTH : u > .3 && u < .9 && y > 2.3 ? GLASS : u > .6 ? LIME : u > .02 ? SILVER : null) } },
  [18.6, 14], [12.75, 8.8], { joint: 'gang', e: { roof: (a) => [[a + 1.5, a + 5, .16, .9], [a + 7, a + 11, .1, .8, ROOFD]] }, m: { bg: 2.3, ab: .9, roof: (a) => [[a + 2, a + 9, .12, .85, ROOFD]] },
    de: (a) => [[a + 7.5, 1.35, LIME]], we: (a) => [[a + 1, a + 6.4, 1.8], [a + 8.6, a + 14, 1.8]], dm: () => [[0, 1.35, LIME]], wm: (a, b) => [[a + .8, -1.1, 1.7], [1.1, b - .8, 1.7]] });
// Thurbo GTW 2/6: two end cars resting on a short power module
const GTW = { w: 3.0, H: 3.85, yb: .62, yr: 3.15, f: .7, sill: 1.55, rows: [[1.05, ANTH], [1.55, WHITE], [2.75, W(BAND)], [3.15, WHITE], [3.55, WHITE], [9, ROOF]], floor: .65, dt: 2.9, dw: [1.3, 2.6], lv: [2.2] };
passenger('gtw_e', { ...GTW, len: 17.4, ends: ['nose', 'flat'], coup: .45, bn: 3.0, ab: .9, noBogie: [false, true],
  nose: { L: 3.4, p: [[0, 3.85, .62, 1], [.3, 3.7, .65, .97], [.55, 3.35, .68, .92], [.75, 2.8, .72, .85], [.9, 2.2, .8, .74], [1, 1.7, .92, .58]], cuts: [.15, .42, .65], ly: .55, hi: .5, paint: (u, y) => (y < 1.05 ? ANTH : u > .25 && u < .88 && y > 2.15 ? GLASS : u > .02 ? WHITE : null) },
  doors: (a) => [[a + 3.4, 1.35, PURPLE], [a + 10.4, 1.35, YELLOW]], win: (a) => [[a + .5, a + 2.3, 1.8], [a + 4.6, a + 9.2, 1.6], [a + 11.6, a + 13, 1.4]], roof: (a) => [[a + 1.5, a + 5, .18, .9, SILVER], [a + 6.5, a + 10, .1, .8, ROOFD]] }, 13);
add('gtw_p', 4.8, 2.0, (far) => {
  const A = new Acc(); loft(A, { x0: -2.15, x1: 2.15, w: 2.92, H: 3.95, yb: .7, yr: 3.45, f: .9, sill: 1.6, coarse: far, rows: far ? [[3.45, SILVER], [9, ROOF]] : [[1.15, ANTH], [2.0, SILVER], [3.0, ANTH], [3.45, SILVER], [9, ROOF]] });
  if (!far) for (const s of [-1, 1]) box(A, s * 2.15 - .25, s * 2.15 + .25, 1.0, 3.4, -.9, .9, DARK);
  if (far) box(A, -1.2, 1.2, 0, .75, -.95, .95, DARK); else { bogie(A, 0, [-.95, .95], .72, .43); for (const z of [-1, 1]) for (let i = 0; i < 4; i++) box(A, -1.5 + i * .8, -1.1 + i * .8, 2.15, 2.85, z * 1.46 - .02, z * 1.46 + .02, SILVER); }
  if (!far) panto(A, .3, 3.95); return A.geo();
});

// ------------------------------------------------------------------ locomotives
function loco(o, far, tail) {
  const A = new Acc(), hl = o.len / 2, x1 = hl - o.coup, x0 = o.single ? -hl + .45 : -x1, hw = o.w / 2, nose = o.nose, B = loft(A, { x0, x1, w: o.w, H: o.H, yb: o.yb, yr: o.yr, f: o.f, sill: o.sill, tuck: .03, rows: o.rows, lv: o.lv, coarse: far, noseF: nose, noseR: o.single ? null : nose });
  if (far && o.bogies.length > 2) box(A, o.bogies[0] - 2, o.bogies[2] + 2, 0, o.yb + .05, -.95, .95, DARK); else for (const x of o.bogies) if (far) box(A, x - 2.2, x + 2.2, 0, o.yb + .05, -.95, .95, DARK); else bogie(A, x, o.ax, .72, .6);
  if (!far) box(A, -o.tank, o.tank, .45, o.yb + .06, -hw + .35, hw - .35, DARK);
  for (const [a, b, h, w, c] of far ? o.roof.slice(0, 1) : o.roof) roofBox(A, a, b, o.H, h, w, c);
  if (far) { const x = o.pantoX; A.quad([x + .2, o.H, -.1], [x + .2, o.H, .1], [x - .1, 5.45, .1], [x - .1, 5.45, -.1], DARK); box(A, x - .1, x + .1, 5.4, 5.5, -.8, .8, DARK); return A.geo(); }
  panto(A, o.pantoX, o.H + o.ph, 5.5); if (!o.single) panto(A, -o.pantoX, o.H + o.ph - .1, o.H + .55, -1);
  for (const s of [-1, 1]) {
    if (o.single && s < 0) { box(A, -hl + .01, x0 + .02, o.yb + .3, o.H - .6, -hw * .6, hw * .6, DARK); continue; }
    coupler(A, s > 0 ? x1 - .1 : -hl, s > 0 ? hl : -x1 + .1);
    box(A, s * x1 - .12, s * x1 + .1, .9, 1.22, -hw * .8, hw * .8, o.beam || DARK); for (const z of [-.87, .87]) box(A, s > 0 ? x1 : -x1 - .38, s > 0 ? x1 + .38 : -x1, .96, 1.18, z - .13, z + .13, DARK);
    const p = nose.p[nose.p.length - 1], w = p[3] * hw, y = o.lampY, red = s < 0 || tail, col = red ? TAIL : LAMP;
    for (const z of [-w * .66, w * .66]) box(A, s * x1 - .05, s * x1 + .045, y, y + .18, z - .15, z + .15, col, 1);
    if (!red) box(A, x1 - .05, x1 + .045, p[1] - .2, p[1] - .06, -.16, .16, col, 1);
    if (o.face) box(A, s * x1 - .02, s * x1 + .022, o.face[0], o.face[1], -w * .86, -.08, GLASS), box(A, s * x1 - .02, s * x1 + .022, o.face[0], o.face[1], .08, w * .86, GLASS);
  }
  o.extra?.(A, hw, x1, B); return A.geo();
}
const addLoco = (id, o) => add(id, o.len, o.pivot, (far, tail) => loco(o, far, tail));
const sides = (A, hw, x0, x1, y0, y1, col) => { for (const s of [-1, 1]) box(A, x0, x1, y0, y1, s * (hw + .012) - .008, s * (hw + .012) + .008, col); };
addLoco('re460', { len: 18.5, pivot: 11, coup: .62, w: 2.95, H: 4.0, yb: 1.12, yr: 3.45, f: .7, sill: 1.6, rows: [[1.38, ANTH], [2.0, RED], [2.9, RED], [3.45, RED], [9, ROOF]], lv: [2.35, 3.15], bogies: [-5.5, 5.5], ax: [-1.4, 1.4], tank: 2.6, lampY: 1.42, pantoX: 5.3, ph: .2,
  nose: { L: 2.9, p: [[0, 4.0, 1.12, 1], [.28, 3.94, 1.12, .98], [.52, 3.6, 1.12, .95], [.76, 2.85, 1.12, .9], [.92, 2.25, 1.12, .84], [1, 1.95, 1.15, .76]], cuts: [.14, .4, .64, .85], paint: (u, y) => (y < 1.38 ? ANTH : u > .4 && u < .9 && y > 2.35 ? GLASS : u > .14 && u < .4 && y > 2.35 && y < 3.15 ? GLASS : RED) },
  roof: [[-3.6, 3.6, .22, .8, SILVER], [3.8, 6, .12, .75, ROOFD], [-6, -3.8, .12, .75, ROOFD]],
  extra: (A, hw) => { sides(A, hw, -5.4, 5.4, 3.0, 3.35, DRED); for (let x = -5; x < 5; x += 1.25) sides(A, hw + .012, x, x + .7, 3.05, 3.3, ANTH); logo(A, -1.1, 2.15, hw + .0, WHITE); cross(A, -2.0, 2.27, hw); } });
addLoco('re450', { single: true, len: 18.4, pivot: 10.2, coup: .6, w: 2.95, H: 4.0, yb: 1.12, yr: 3.5, f: .75, sill: 1.6, rows: [[1.38, DARK], [2.0, BLUE], [2.9, BLUE], [3.5, BLUE], [9, ROOF]], lv: [2.4], bogies: [-5.1, 5.1], ax: [-1.3, 1.3], tank: 2.4, lampY: 1.45, pantoX: 3.5, ph: .15,
  nose: { L: 1.7, p: [[0, 4.0, 1.12, 1], [.4, 3.95, 1.12, .98], [.75, 3.55, 1.12, .94], [1, 2.75, 1.12, .9]], cuts: [.2, .6, .9], paint: (u, y) => (y < 1.38 ? DARK : u > .55 && y > 2.4 && y < 3.75 ? GLASS : RED) },
  roof: [[-5, 2, .18, .8, SILVER]], extra: (A, hw) => { for (const y of [2.55, 2.8, 3.05]) sides(A, hw, -5.5, 4, y, y + .1, WHITE); logo(A, -1, 1.75, hw, WHITE); } });
const boxy = (H, roofC, body, skirt) => ({ w: 2.95, H, yb: 1.15, yr: H - .42, f: .9, sill: 1.6, rows: [[1.4, skirt], [2.55, body], [3.2, body], [H - .15, body], [9, roofC]], lv: [2.55, 3.2], lampY: 1.5, ph: .15,
  nose: { L: .9, p: [[0, H, 1.15, 1], [.4, H - .03, 1.15, .98], [1, H - .42, 1.15, .9]], cuts: [], paint: (u, y) => (y < 1.4 ? skirt : y > 3.2 && y < H - .15 ? body : body) }, face: [2.55, 3.3] });
const slats = (x0, x1, n, col) => (A, hw) => { for (let i = 0; i < n; i++) { const x = x0 + ((x1 - x0) * i) / n; sides(A, hw, x, x + ((x1 - x0) / n) * .7, 2.75, 3.3, col); } };
const cabGlass = (A, hw, x1) => { for (const s of [-1, 1]) sides(A, hw, s * (x1 - 1.9) - .5, s * (x1 - 1.9) + .5, 2.55, 3.25, GLASS); };
addLoco('re420', { ...boxy(3.95, ROOF, RED, ANTH), len: 15.5, pivot: 7.9, coup: .5, bogies: [-3.95, 3.95], ax: [-1.4, 1.4], tank: 1.7, pantoX: 3.9, roof: [[-2.6, 2.6, .25, .85, SILVER]],
  extra: (A, hw, x1) => { slats(-4, 4, 6, DRED)(A, hw); cabGlass(A, hw, x1); logo(A, -1, 1.85, hw, WHITE); } });
addLoco('re620', { ...boxy(3.95, ROOF, RED, ANTH), len: 19.31, pivot: 12.2, coup: .5, bogies: [-6.1, 0, 6.1], ax: [-1.1, 1.1], tank: 3.4, pantoX: 5.6, roof: [[-4, -1, .25, .85, SILVER], [1, 4, .25, .85, SILVER]],
  extra: (A, hw, x1) => { slats(-6, 6, 9, DRED)(A, hw); cabGlass(A, hw, x1); logo(A, -1, 1.85, hw, WHITE); } });
addLoco('re485', { len: 18.9, pivot: 10.4, coup: .6, w: 2.95, H: 3.95, yb: 1.2, yr: 3.45, f: .85, sill: 1.6, rows: [[1.45, ANTH], [2.0, LIME], [2.9, SILVER], [3.45, SILVER], [9, ROOFD]], lv: [2.4], bogies: [-5.2, 5.2], ax: [-1.3, 1.3], tank: 2.6, lampY: 1.55, pantoX: 5.2, ph: .2, beam: RED,
  nose: { L: 1.9, p: [[0, 3.95, 1.2, 1], [.35, 3.9, 1.2, .97], [.7, 3.45, 1.2, .93], [1, 2.45, 1.2, .9]], cuts: [.18, .52, .85], paint: (u, y) => (y < 1.45 ? ANTH : u > .5 && u < .97 && y > 2.4 && y < 3.75 ? GLASS : u > .05 && y < 2.0 ? SILVER : SILVER) },
  roof: [[-3.5, 3.5, .2, .8, ANTH]], extra: (A, hw, x1) => { cabGlass(A, hw, x1); for (const s of [-1, 1]) sides(A, hw, s * (x1 - 3.4) - .75, s * (x1 - 3.4) + .75, 1.45, 3.4, LIME); logo(A, -1.2, 2.3, hw, BLUE); } });

// ------------------------------------------------------------------ freight wagons
function wagonBase(A, len, far, deck = 1.2, col = ANTH) {
  const hl = len / 2;
  box(A, -hl + .5, hl - .5, deck - .25, deck, -1.3, 1.3, col);
  for (const s of [-1, 1]) {
    const x = s * (hl - 2.1); if (far) box(A, x - 1.4, x + 1.4, 0, deck - .2, -.95, .95, DARK); else bogie(A, x, [-.9, .9], .72, .46);
    if (!far) { coupler(A, s > 0 ? hl - .55 : -hl, s > 0 ? hl : -hl + .55); for (const z of [-.87, .87]) box(A, s > 0 ? hl - .5 : -hl + .12, s > 0 ? hl - .12 : -hl + .5, .96, 1.15, z - .14, z + .14, DARK); }
  }
}
const wagon = (id, len, make) => add(id, len, len - 4.2, (far) => { const A = new Acc(); make(A, far, len / 2); return A.geo(); });
const shade = (c, k) => c.map((v) => v * k);
// a container or swap body: corrugated sides as alternating shades
function container(A, x0, x1, y0, y1, col, far, hw = 1.22, n) {
  if (far) return box(A, x0, x1, y0, y1, -hw, hw, col);
  n = n || Math.round((x1 - x0) / .55); const d = (x1 - x0) / n, lo = shade(col, .78), hi = shade(col, 1.08);
  for (let i = 0; i < n; i++) { const a = x0 + i * d, c = i % 2 ? lo : col; for (const s of [-1, 1]) A.quad([a, y0, s * hw], [a + d, y0, s * hw], [a + d, y1, s * hw], [a, y1, s * hw], c); }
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
  loft(A, { x0: -11, x1: 11, w: 2.9, H: 4.25, yb: 1.2, yr: 3.45, f: .5, sill: 1.5, tuck: 0, coarse: far, rows: [[1.45, ANTH], [2.1, body], [2.5, C(0x1f4f8f)], [3.45, body], [9, C(0x8a9094)]] });
  if (!far) for (const s of [-1, 1]) for (let x = -10.9; x <= 11; x += 2.18) box(A, x - .06, x + .06, 1.45, 3.45, s * 1.465 - .02, s * 1.465 + .02, C(0x6f767c));
});

// ------------------------------------------------------------------ metre gauge
const M = { g: .5, r: .39, ab: .9, bg: 2.6 };
function metreUnit(id, c, le, lm) {
  const d = { ...M, w: 2.65, H: 3.85, yb: .65, yr: 3.15, f: .6, sill: 1.6, rows: [[c.sk, c.skirt], [1.6, c.low], [2.8, c.band], [3.15, c.up], [3.5, c.up], [9, ROOF]], floor: .7, dt: 2.9, dw: [1.4, 2.6], coup: .4, bn: 3.0, lv: [2.2],
    nose: { L: 2.6, p: [[0, 3.85, .65, 1], [.3, 3.7, .65, .97], [.6, 3.25, .68, .93], [.85, 2.45, .75, .86], [1, 1.75, .85, .76]], cuts: [.15, .45, .72, .93], ly: .55, hi: .55, paint: (u, y) => (y < c.sk ? c.skirt : u > .3 && u < .9 && y > 2.2 ? GLASS : u > .6 ? c.face : u > .02 ? c.low : null) } };
  passenger(id + '_e', { ...d, len: le, ends: ['nose', 'gang'], panto: -le / 2 + 4, noTailPanto: true, doors: (a) => [[a + le * .42, 1.25, c.door]], win: (a) => [[a + .7, a + le * .42 - 1, 1.6], [a + le * .42 + 1, a + le - 4.4, 1.6]], roof: (a) => [[a + 1.5, a + 5, .15, .75, SILVER]] }, le - 6.2);
  if (lm) passenger(id + '_m', { ...d, nose: null, len: lm, ends: ['gang', 'gang'], doors: () => [[0, 1.25, c.door]], win: (a, b) => [[a + .7, -1, 1.6], [1, b - .7, 1.6]], roof: (a, b) => [[b - 5, b - 1, .15, .75, ROOFD]] }, lm - 5.2, false);
}
metreUnit('zb', { sk: 1.05, skirt: ANTH, low: WHITE, band: W(RED), up: WHITE, door: LGREY, face: DARK }, 17, 14);
metreUnit('komet', { sk: 1.0, skirt: ANTH, low: WHITE, band: W(RED), up: RED, door: RED, face: RED }, 18.5, 0);
passenger('bob', { ...M, w: 2.65, H: 3.8, yb: .9, yr: 3.15, f: .55, sill: 1.85, rows: [[1.1, ANTH], [1.85, BLUE], [2.8, W(YELLOW)], [3.15, YELLOW], [3.48, YELLOW], [9, ROOF]], floor: .95, dt: 2.95, dw: [1.9, 2.7], len: 17.8, ends: ['nose', 'gang'], coup: .45, bn: 3.1,
  nose: { L: .9, p: [[0, 3.8, .9, 1], [.55, 3.72, .9, .96], [1, 3.25, .92, .9]], cuts: [.25], ly: .2, hi: .5, paint: (u, y) => (y < 1.1 ? ANTH : u > .4 && y > 2.05 && y < 3.4 ? GLASS : y < 1.85 ? BLUE : YELLOW) },
  doors: (a) => [[a + 1.2, 1.0, BLUE], [a + 12.6, 1.0, BLUE]], win: (a) => [[a + 2.4, a + 11.4, 1.5], [a + 13.8, a + 15.2, 1.4]], panto: -2.5, noTailPanto: true, roof: (a) => [[a + 8, a + 11, .14, .7, SILVER]] }, 11.6);
// RhB: Ge 4/4 III with its coaches
addLoco('rhb_ge', { len: 16.0, pivot: 8.4, coup: .5, w: 2.65, H: 3.85, yb: 1.0, yr: 3.4, f: .7, sill: 1.5, rows: [[1.25, ANTH], [2.5, RED], [3.15, RED], [3.6, RED], [9, ROOF]], lv: [2.4, 3.15], bogies: [-4.2, 4.2], ax: [-1.0, 1.0], tank: 2.0, lampY: 1.35, pantoX: 4.0, ph: .15,
  nose: { L: 1.0, p: [[0, 3.85, 1.0, 1], [.5, 3.8, 1.0, .97], [1, 3.35, 1.0, .9]], cuts: [], paint: (u, y) => (y < 1.25 ? ANTH : RED) }, face: [2.4, 3.15], roof: [[-2.6, 2.6, .22, .75, SILVER]],
  extra: (A, hw) => { slats(-4, 4, 6, DRED)(A, hw); logo(A, -1.1, 1.65, hw, WHITE); } });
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
