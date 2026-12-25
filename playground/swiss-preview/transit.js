// Swiss trams, Aargau Verkehr trains and regional buses as cheap instanced shapes. x forward, y up, z right, y = 0 on the rail or
// road, x = 0 at the middle of the module. Same form and material as trains.js: VEHICLES[id] = { len, pivot, near(), far() }.
// Every module of an articulated vehicle carries its half of the bellows, so the modules meet with no gap.
import * as THREE from 'three';
import { Acc } from './airprops.js?v=c1226z';

const C = (h) => new THREE.Color(h).toArray();
const WHITE = C(0xe8e8e3), LGREY = C(0xcfd2d2), SILVER = C(0xaeb3b7), GREY = C(0x777c80), GREYD = C(0x4d5156), ANTH = C(0x363a40), DARK = C(0x1a1c1f), BLACK = C(0x202125),
  GLASS = C(0x111a22), TYRE = C(0x121212), LAMP = [1, .94, .78], TAIL = [.75, .04, .02], AMBER = C(0xffa018), ORANGE = C(0xe97a12);

// ------------------------------------------------------------------ small parts
const box = (A, x0, x1, y0, y1, z0, z1, col, glow = 0) => A.box(x0, x1, y0, y1, z0, z1, col, 0, glow);
function cap(A, x0, x1, y0, y1, z0, z1, col, cx = 0, cz = 0) {
  const a = [x0, y0, z0], b = [x1, y0, z0], c = [x1, y0, z1], d = [x0, y0, z1], e = [x0 + cx, y1, z0 + cz], f = [x1 - cx, y1, z0 + cz], g = [x1 - cx, y1, z1 - cz], h = [x0 + cx, y1, z1 - cz];
  A.quad(a, b, f, e, col); A.quad(b, c, g, f, col); A.quad(c, d, h, g, col); A.quad(d, a, e, h, col); A.quad(e, f, g, h, col);
}
function beam(A, p, q, t, col) {   // a flat crossed bar from p to q
  const h = t / 2;
  A.quad([p[0], p[1] - h, p[2]], [q[0], q[1] - h, q[2]], [q[0], q[1] + h, q[2]], [p[0], p[1] + h, p[2]], col);
  A.quad([p[0], p[1], p[2] - h], [q[0], q[1], q[2] - h], [q[0], q[1], q[2] + h], [p[0], p[1], p[2] + h], col);
}
// the far shapes' boxes: only the two flanks and the top
function slab(A, x0, x1, y0, y1, hw, col, top = true) {
  for (const s of [1, -1]) A.quad([x0, y0, s * hw], [x1, y0, s * hw], [x1, y1, s * hw], [x0, y1, s * hw], col);
  if (top) A.quad([x0, y1, -hw], [x1, y1, -hw], [x1, y1, hw], [x0, y1, hw], col);
}
// an octagonal disc on a side wall (s = +-1) at distance z from the middle
function disc(A, x, y, z, r, s, col, n = 8) {
  for (let i = 0; i < n; i++) { const a = (i + .5) / n * Math.PI * 2, b = (i + 1.5) / n * Math.PI * 2; A.tri([x, y, s * z], [x + Math.cos(a) * r, y + Math.sin(a) * r, s * z], [x + Math.cos(b) * r, y + Math.sin(b) * r, s * z], col); }
}
function wheel(A, x, r, z, s, w = .28) {   // tread and outer face; z = outer face
  for (let i = 0; i < 8; i++) { const a = (i + .5) / 8 * Math.PI * 2, b = (i + 1.5) / 8 * Math.PI * 2, P = (t, d) => [x + Math.cos(t) * r, r + Math.sin(t) * r, s * (z - d)]; A.quad(P(a, 0), P(b, 0), P(b, w), P(a, w), TYRE); }
  disc(A, x, r, z, r, s, TYRE); disc(A, x, r, z + .006, r * .55, s, SILVER);
}
// faces that meet at less than 35 degrees are shaded as one smooth surface
function finish(A) {
  const g = A.geo(), p = g.attributes.position.array, nr = g.attributes.normal.array, at = new Map(), face = nr.slice(), key = (i) => Math.round(p[i] * 500) + ',' + Math.round(p[i + 1] * 500) + ',' + Math.round(p[i + 2] * 500);
  for (let i = 0; i < p.length; i += 3) { const k = key(i); if (!at.has(k)) at.set(k, []); at.get(k).push(i); }
  for (const list of at.values()) for (const i of list) {
    let x = 0, y = 0, z = 0; const seen = [];
    for (const j of list) { const d = face[i] * face[j] + face[i + 1] * face[j + 1] + face[i + 2] * face[j + 2]; if (Math.abs(d) < .82) continue; const s = Math.sign(d), a = face[j] * s, b = face[j + 1] * s, c = face[j + 2] * s; if (seen.some((q) => q[0] * a + q[1] * b + q[2] * c > .999)) continue; seen.push([a, b, c]); x += a; y += b; z += c; }
    const l = Math.hypot(x, y, z); if (l > 0) { nr[i] = x / l; nr[i + 1] = y / l; nr[i + 2] = z / l; }
  }
  return g;
}
const uniq = (l, lo, hi) => [...new Set(l.filter((v) => v >= lo - 1e-6 && v <= hi + 1e-6).map((v) => Math.round(v * 1000) / 1000))].sort((a, b) => a - b);

// ------------------------------------------------------------------ one module
// d: len, w, H, yb, yr (where the roof starts to round in), c (how much narrower at the top), ends: [front, rear] each 'nose' | 'jac' | 'flat'
//    rows: [[top y, colour | { g: glass, f: frame }]], win(a, b) -> [[x0, x1, pane pitch, post]], doors(a, b) -> [[x, width, colour]], twoSided (doors on both sides),
//    floor, dt (door top), dg: [y0, y1] door glass, noseF / noseR: see nose(), wheels(a, b) -> [x], r, skirtWheels, roof(a, b) -> [[x0, x1, height, half width, colour]]
const GAP = .28;   // half the bellows between two modules
function module_(d, far) {
  const A = new Acc(), hl = d.len / 2, hw = d.w / 2, [ef, er] = d.ends, { yb, H, yr } = d, ch = d.c ?? .18;
  const Wat = (y) => (y <= yr ? hw : hw - ch * (y - yr) / (H - yr));
  const nF = ef === 'nose' ? d.noseF : null, nR = er === 'nose' ? d.noseR : null;
  const cut = (e, n) => (e === 'nose' ? n.L : e === 'jac' ? GAP : 0);
  const x0 = -hl + cut(er, nR), x1 = hl - cut(ef, nF);
  const rows = far ? d.far || farRows(d.rows) : d.rows;
  const rowAt = (y) => { for (const r of rows) if (y < r[0]) return r[1]; return rows[rows.length - 1][1]; };
  const doors = far ? [] : d.doors?.(x0, x1) || [];
  const win = [];
  for (const [a, b, pitch, post = .12] of d.win?.(x0, x1) || []) {
    if (far || !pitch) { win.push([a, b]); continue; }
    const n = Math.max(1, Math.round((b - a + post) / pitch)), p = (b - a + post) / n; for (let i = 0; i < n; i++) win.push([a + i * p, a + i * p + p - post]);
  }
  const floor = d.floor ?? yb, dg = d.dg || [floor + .15, d.dt - .12];
  // side walls: cells of one colour, joined along x
  for (const s of [1, -1]) {
    const sd = s > 0 || d.twoSided ? doors : [];
    const xs = [x0, x1], lv = [yb, yr, H, ...rows.map((r) => r[0])];
    for (const [a, b] of win) xs.push(a, b);
    for (const [x, w] of sd) { xs.push(x - w / 2, x + w / 2, x - w / 2 + .09, x + w / 2 - .09); if (w > 1) xs.push(x - .035, x + .035); lv.push(floor, d.dt, ...dg); }
    const X = uniq(xs, x0, x1), Y = uniq(lv, yb, H);
    const colour = (x, y) => {
      for (const [c, w, col] of sd) { const q = Math.abs(x - c); if (q < w / 2 && y > floor && y < d.dt) return q > w / 2 - .09 ? d.seam || DARK : y > dg[0] && y < dg[1] ? (w > 1 && q < .035 ? col : GLASS) : col; }
      const r = rowAt(y);
      if (!r.g) return r;
      for (const [a, b] of win) if (x > a && x < b) return r.g;
      return r.f;
    };
    for (let k = 0; k < Y.length - 1; k++) {
      const ya = Y[k], yc = Y[k + 1], ym = (ya + yc) / 2; let start = X[0], col = colour((X[0] + X[1]) / 2, ym);
      for (let i = 1; i < X.length; i++) {
        const next = i < X.length - 1 ? colour((X[i] + X[i + 1]) / 2, ym) : null;
        if (next === col) continue;
        A.quad([start, ya, s * Wat(ya)], [X[i], ya, s * Wat(ya)], [X[i], yc, s * Wat(yc)], [start, yc, s * Wat(yc)], col);
        start = X[i]; col = next;
      }
    }
  }
  // roof and floor
  const top = d.top || rowAt(H - .001);
  A.quad([x0, H, -Wat(H)], [x1, H, -Wat(H)], [x1, H, Wat(H)], [x0, H, Wat(H)], top.f || top);
  if (!far) A.quad([x0, yb, -hw], [x1, yb, -hw], [x1, yb, hw], [x0, yb, hw], DARK);
  // ends
  for (const [e, s, n] of [[ef, 1, nF], [er, -1, nR]]) {
    const xe = s > 0 ? x1 : x0;
    if (e === 'nose') nose(A, d, n, xe, s, far, Wat);
    else {
      const lv = uniq([yb, yr, H, ...rows.map((r) => r[0])], yb, H);
      for (let k = 0; k < lv.length - 1; k++) { const a = lv[k], b = lv[k + 1]; if (e === 'jac' && far) break; const r = e === 'jac' ? DARK : rowAt((a + b) / 2); A.quad([xe, a, -Wat(a)], [xe, a, Wat(a)], [xe, b, Wat(b)], [xe, b, -Wat(b)], r.f || r); }
      if (e === 'jac') {   // half of the bellows, with folds
        const a = s > 0 ? x1 : -hl, b = s > 0 ? hl : x0, k = hw - .07, lo = yb + .08, hi = H - (d.bel ?? .12);
        if (far) slab(A, a, b, lo, hi, k, d.bellows || ANTH); else box(A, a, b, lo, hi, -k, k, d.bellows || ANTH);
        if (!far) for (const z of [-1, 1]) { const m = (a + b) / 2; A.quad([m - .035, lo + .05, z * (k + .008)], [m + .035, lo + .05, z * (k + .008)], [m + .035, hi - .05, z * (k + .008)], [m - .035, hi - .05, z * (k + .008)], GREY); }
      }
    }
  }
  // running gear
  const r = d.r ?? .32;
  for (const x of d.wheels?.(x0, x1) || []) {
    if (far) { slab(A, x - r * 1.6, x + r * 1.6, 0, yb + .02, hw - .2, DARK, false); continue; }
    for (const s of [1, -1]) {
      if (d.road) { disc(A, x, r, hw + .006, r * 1.17, s, DARK); wheel(A, x, r, hw + .02, s, .34); }
      else {   // a low-floor tram: the wheels show below the skirt, in a flat dark recess
        A.quad([x - .95, yb, s * (hw + .006)], [x + .95, yb, s * (hw + .006)], [x + .8, yb + .16, s * (hw + .006)], [x - .8, yb + .16, s * (hw + .006)], DARK);
        for (const o of [-.6, .6]) wheel(A, x + o, r, hw - .18, s, .12);
        box(A, x - .85, x + .85, r * .55, r * 1.25, s * (hw - .36), s * (hw - .2), ANTH);
      }
    }
    if (!d.road) box(A, x - .6, x + .6, .2, yb, -hw + .45, hw - .45, DARK);
  }
  const roof = d.roof?.(x0, x1) || [];
  for (const [a, b, h, w, col] of far ? roof.slice(0, 1) : roof) { if (far) slab(A, a, b, H - .02, H + h, w, col || GREY); else { cap(A, a, b, H - .02, H + h, -w, w, col || GREY, .15, .1); A.quad([a + .35, H + h + .006, -w * .6], [b - .35, H + h + .006, -w * .6], [b - .35, H + h + .006, w * .6], [a + .35, H + h + .006, w * .6], GREYD); } }
  if (d.panto != null) {
    const x = d.panto, y = H + .1, t = 5.5;
    if (far) beam(A, [x, H, 0], [x, t, 0], .12, DARK);
    else { box(A, x - .5, x + .5, H - .02, y, -.45, .45, ANTH); beam(A, [x + .3, y, 0], [x - .65, (y + t) / 2, 0], .09, DARK); beam(A, [x - .65, (y + t) / 2, 0], [x, t - .05, 0], .07, DARK); box(A, x - .06, x + .06, t - .07, t - .02, -.75, .75, DARK); }
  }
  if (d.poles != null) {   // trolley poles, up to the wires
    const x = d.poles; if (!far) box(A, x - .55, x + .45, H - .02, H + (d.ph ?? .5), -.6, .6, GREYD);
    for (const z of [-.3, .3]) beam(A, [x, H + (d.ph ?? .5) - .05, z], [x - 3.6, 5.6, z], far ? .09 : .065, DARK);
  }
  if (!far) d.extra?.(A, x0, x1, hw);
  return finish(A);
}
// the far shape keeps paint below the windows, the glazing and the roof
function farRows(rows) {
  const g = rows.findIndex((r) => r[1].g); if (g < 0) return rows;
  let h = g; while (h + 1 < rows.length && rows[h + 1][1].g) h++;
  const low = rows[Math.max(0, g - 1)], upTo = rows[g - 1] ? rows[g - 1][0] : 0;
  return [[upTo, low[1]], [rows[h][0], rows[g][1].g], rows[rows.length - 1]];
}
// ------------------------------------------------------------------ cab ends
// n: L, lv: [[y, reach (m beyond the body end), width factor]] from yb to H, bow (how far the corners lie back), cols (z fractions 0..1),
//    front(y, z fraction) -> colour, side(y, u 0 body .. 1 corner) -> colour, su (u stations), lamp: [y, z fraction], far: colour list per band
function nose(A, d, n, xe, s, far, Wat) {
  const hw = d.w / 2, bow = n.bow ?? .18;
  const lv = far ? [n.lv[0], n.lv[Math.floor(n.lv.length / 2) - 1], n.lv[n.lv.length - 1]] : n.lv;
  const cols = far ? [-1, 1] : (() => { const h = n.cols || [.5, .86]; return [-1, ...h.slice().reverse().map((v) => -v), 0, ...h, 1]; })();
  const at = ([y, p, k], zf) => [xe + s * Math.max(0, p - bow * zf ** 4), y, zf * Wat(y) * k];
  const su = far ? [0, 1] : n.su || [0, .45, 1];
  const q = (a, b, c, e, col) => A.quad(a, b, c, e, col, 0, col === AMBER ? .7 : 0);
  for (let i = 0; i < lv.length - 1; i++) {
    const a = lv[i], b = lv[i + 1], ym = (a[0] + b[0]) / 2;
    for (let j = 0; j < cols.length - 1; j++) q(at(a, cols[j]), at(a, cols[j + 1]), at(b, cols[j + 1]), at(b, cols[j]), n.front(ym, far ? .2 : Math.abs(cols[j] + cols[j + 1]) / 2, far ? 0 : s * (cols[j] + cols[j + 1]) / 2));
    for (const z of [-1, 1]) {
      const P = (l, u) => { const c = at(l, z); return [xe + (c[0] - xe) * u, l[0], z * Wat(l[0]) + (c[2] - z * Wat(l[0])) * u]; };
      for (let j = 0; j < su.length - 1; j++) q(P(a, su[j]), P(a, su[j + 1]), P(b, su[j + 1]), P(b, su[j]), n.side(ym, (su[j] + su[j + 1]) / 2));
    }
  }
  for (const [l, col] of far ? [[lv[lv.length - 1], n.top || d.top || GREY]] : [[lv[0], DARK], [lv[lv.length - 1], n.top || d.top || GREY]]) {
    for (let j = 0; j < cols.length - 1; j++) { const a = at(l, cols[j]), b = at(l, cols[j + 1]); A.quad([xe, l[0], cols[j] * Wat(l[0])], a, b, [xe, l[0], cols[j + 1] * Wat(l[0])], col); }
  }
  if (far) return;
  // lamps sit just proud of the face at their height
  const face = (y, zf) => { let i = 0; while (i < n.lv.length - 2 && y > n.lv[i + 1][0]) i++; const a = n.lv[i], b = n.lv[i + 1], t = (y - a[0]) / (b[0] - a[0] || 1); return at([y, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], zf); };
  for (const [y, zf, col = s > 0 ? LAMP : TAIL, w = .13, h = .12] of n.lamps || []) for (const z of zf ? [-1, 1] : [1]) { const p = face(y, z * zf); box(A, p[0] - .05, p[0] + .03, y - h / 2, y + h / 2, p[2] - w, p[2] + w, col, col === LAMP || col === TAIL ? 1 : 0); }
  n.extra?.(A, face, s, hw);
}
// windscreen wiper on the face
const wiper = (y0, y1) => (A, face, s) => { const a = face(y0, .1), b = face(y1, .45); beam(A, [a[0] + s * .03, a[1], a[2]], [b[0] + s * .03, b[1], b[2]], .035, DARK); };
// mirrors on arms, in front of the cab
function mirrors(A, x, y, hw, col = DARK, s = 1, sides = [1, -1]) {
  for (const z of sides) { beam(A, [x - s * .25, y + .35, z * (hw - .1)], [x + s * .25, y + .25, z * (hw + .22)], .06, col); box(A, x + s * .18, x + s * .3, y - .15, y + .3, z * (hw + .22) - .09, z * (hw + .22) + .09, col); }
}

const V = {};
function add(id, d, pivot) { V[id] = { len: d.len, pivot: pivot ?? d.len * .66, near: () => module_(d, false), far: () => module_(d, true) }; }
const W = (f, g = GLASS) => ({ g, f });

// ------------------------------------------------------------------ trams
// a low-floor tram: cab module (nose at +x), middle modules, and for one-way cars a rear module with its own face
// p: w, H, yb, yr, rows, door colour; nose face; twoSided
const tramBase = (p) => ({ w: p.w, H: p.H, yb: p.yb ?? .3, yr: p.yr ?? 3.0, c: p.c ?? .22, rows: p.rows, floor: p.floor ?? .36, dt: p.dt ?? 2.62, dg: p.dg || [.6, 2.45], twoSided: p.twoSided, top: p.top, bellows: p.bellows, r: .31, seam: p.seam });
const roofRun = (col, h = .22, w = .75, in0 = .5, in1 = .5) => (a, b) => [[a + in0, b - in1, h, w, col]];
function tram(id, p, parts) {
  const base = tramBase(p);
  for (const [k, o] of Object.entries(parts)) add(`${id}_${k}`, { ...base, ...o }, o.pivot);
}

// -- VBZ Zurich: blue below, white stripe, black window band, white above
const ZB = C(0x1f7dc4), ZB2 = C(0x1c5796);
{   // Flexity (Be 6/8, 2.40 m)
  const rows = [[1.45, ZB], [1.6, WHITE], [2.88, W(BLACK)], [3.55, WHITE]];
  const face = { L: 1.5, bow: .28, lv: [[.3, 1.05, .8], [.55, 1.38, .86], [1.05, 1.5, .9], [1.3, 1.46, .9], [1.42, 1.42, .9], [2.75, .82, .86], [3.0, .66, .85], [3.45, .42, .8], [3.55, .12, .78]],
    front: (y, z) => (y < 1.3 ? ZB : y < 1.42 ? WHITE : y < 2.75 ? (z < .84 ? GLASS : WHITE) : y < 3.0 ? WHITE : y < 3.45 ? (z < .84 ? (z < .4 && y > 3.05 ? AMBER : BLACK) : WHITE) : WHITE),
    side: (y, u) => (y < 1.42 ? ZB : y < 1.6 ? (u > .5 ? ZB : WHITE) : y < 2.75 ? (u > .2 ? GLASS : BLACK) : WHITE), top: WHITE,
    lamps: [[1.12, .62, WHITE, .26, .2], [1.12, .68, undefined, .13, .1]], extra: (A, f, s, hw) => { wiper(1.55, 2.35)(A, f, s); const c = f(1.12, 0); box(A, c[0] - .03, c[0] + .02, 1.02, 1.24, -.14, .14, WHITE); } };
  const tail = { ...face, front: (y, z) => (y < 1.3 ? ZB : y < 1.42 ? WHITE : y < 1.8 ? ZB : y < 2.75 ? (z < .7 ? GLASS : WHITE) : y < 3.45 && y > 3.0 && z < .4 ? BLACK : WHITE), lamps: [[1.12, .65, TAIL, .16, .1]], extra: null };
  tram('flexz', { w: 2.4, H: 3.55, rows, top: WHITE }, {
    c: { len: 7.0, ends: ['nose', 'jac'], noseF: face, doors: (a) => [[a + 4.0, 1.3, WHITE]], win: (a, b) => [[a + .2, a + 3.2, 1.6], [a + 4.8, b - .05]], wheels: (a) => [a + 1.6], roof: roofRun(LGREY, .2, .85, .3, .6), panto: -1.9 },
    m: { len: 6.2, ends: ['jac', 'jac'], doors: () => [[0, 1.3, WHITE]], win: (a, b) => [[a + .2, -.85, 1.6], [.85, b - .2, 1.6]], wheels: () => [-1.7], roof: roofRun(LGREY, .25, .85), pivot: 5 },
    s: { len: 5.2, ends: ['jac', 'jac'], win: (a, b) => [[a + .2, b - .2, 1.6]], wheels: () => [0], roof: roofRun(GREY, .18, .7), pivot: 4.4 },
    r: { len: 7.0, ends: ['jac', 'nose'], noseR: tail, doors: (a) => [[a + 1.5, 1.3, WHITE]], win: (a, b) => [[a + .2, a + .7], [a + 2.3, b - .25, 1.7]], wheels: (a, b) => [b - 1.6], roof: roofRun(LGREY, .2, .85, .6, .3) },
  });
}
{   // Cobra (Be 5/6, 2.40 m): a rounded, forward-bulging cab, very low floor, a high white roof fairing
  const rows = [[1.12, ZB], [1.26, WHITE], [2.78, W(BLACK)], [3.0, WHITE], [3.18, ZB], [3.6, WHITE]];
  const face = { L: 1.9, bow: .55, lv: [[.28, 1.15, .72], [.55, 1.65, .8], [1.0, 1.9, .84], [1.3, 1.85, .85], [1.75, 1.6, .85], [2.55, 1.05, .82], [2.95, .65, .8], [3.4, .3, .74], [3.6, 0, .72]],
    front: (y, z) => (y < .55 ? ZB : y < 1.0 ? (z < .5 && y > .7 ? ZB : WHITE) : y < 1.3 ? BLACK : y < 2.55 ? (z < .86 ? GLASS : BLACK) : y < 2.95 ? (z < .5 ? AMBER : BLACK) : ZB),
    side: (y, u) => (y < 1.0 ? ZB : y < 1.3 ? (u > .4 ? BLACK : WHITE) : y < 2.95 ? (u > .75 ? BLACK : GLASS) : ZB), top: ZB,
    lamps: [[1.15, .62, undefined, .18, .1]], extra: wiper(1.45, 2.25) };
  const tail = { ...face, L: 1.3, bow: .3, lv: [[.28, .8, .82], [.55, 1.15, .86], [1.0, 1.3, .9], [1.3, 1.28, .9], [1.75, 1.15, .9], [2.55, .85, .86], [2.95, .65, .84], [3.4, .35, .8], [3.6, 0, .72]],
    front: (y, z) => (y < 1.3 ? ZB : y < 1.75 ? WHITE : y < 2.55 ? (z < .7 ? GLASS : WHITE) : WHITE), side: (y) => (y < 1.25 ? ZB : y < 2.8 && y > 1.38 ? BLACK : WHITE), lamps: [[1.0, .65, TAIL, .14, .1]], extra: null };
  tram('cobra', { w: 2.4, H: 3.6, rows, yb: .28, floor: .34, top: WHITE }, {
    c: { len: 8.4, ends: ['nose', 'jac'], noseF: face, doors: (a) => [[a + 1.6, 1.3, WHITE], [b0(a, 5.0), .85, WHITE]], win: (a, b) => [[a + .15, a + .8], [a + 2.45, a + 4.4], [b - .6, b - .1]], wheels: (a) => [a + 3.1], roof: roofRun(WHITE, .18, .85, .2, .4), panto: -2.6 },
    m: { len: 9.6, ends: ['jac', 'jac'], doors: () => [[0, 1.3, WHITE]], win: (a, b) => [[a + .2, -.85, 1.5], [.85, b - .2, 1.5]], wheels: (a, b) => [a + 1.6, b - 1.6], roof: roofRun(WHITE, .2, .85) },
    r: { len: 8.4, ends: ['jac', 'nose'], noseR: tail, doors: (a, b) => [[b - 1.8, 1.3, WHITE]], win: (a, b) => [[a + .15, b - 2.65, 1.6], [b - .95, b - .1]], wheels: (a, b) => [b - 2.7], roof: roofRun(WHITE, .18, .85, .4, .2) },
  });
}
function b0(a, k) { return a + k; }

{   // Tram 2000 (Be 4/6, 2.20 m): two high-floor halves, square cab, blue below and white above, blue roof edge
  const rows = [[.62, ZB2], [1.6, ZB2], [1.75, WHITE], [2.72, W(WHITE)], [2.98, WHITE], [3.12, ZB2], [3.3, GREY]];
  const face = { L: .7, bow: .12, cols: [.08, .42, .9], lv: [[.62, .5, .9], [1.0, .68, .94], [1.6, .7, .95], [1.75, .68, .95], [2.72, .4, .94], [2.98, .34, .93], [3.12, .28, .92], [3.3, 0, .85]],
    front: (y, z) => (y < 1.6 ? ZB2 : y < 1.75 ? WHITE : y < 2.72 ? (z > .08 && z < .9 ? GLASS : z <= .08 ? ANTH : WHITE) : y < 2.98 ? WHITE : ZB2),
    side: (y, u) => (y < 1.6 ? ZB2 : y < 1.75 ? WHITE : y < 2.72 ? (u > .3 ? GLASS : WHITE) : y < 2.98 ? WHITE : ZB2), lamps: [[1.05, 0, undefined, .14, .2], [1.35, .72, ORANGE, .07, .08]],
    extra: (A, f, s, hw) => { wiper(1.85, 2.5)(A, f, s); const p = f(3.0, 0); box(A, p[0] - s * .35 - .14, p[0] - s * .35 + .14, 3.05, 3.5, -.55, .55, DARK); box(A, p[0] - s * .2 - .02, p[0] - s * .2 + .02, 3.15, 3.42, -.45, .45, AMBER, .7); box(A, Math.min(p[0], p[0] - s * .1), Math.max(p[0] + s * .65, p[0]), .55, .75, -.35, .35, ANTH); } };
  const d = { w: 2.2, H: 3.3, yb: .62, yr: 3.0, c: .14, floor: .9, dt: 2.75, dg: [1.3, 2.6], r: .33 };
  tram('t2k', { ...d, rows }, {
    a: { ...d, len: 11.0, ends: ['nose', 'jac'], noseF: face, doors: (a) => [[a + 2.6, 1.25, WHITE], [a + 7.6, 1.25, WHITE]], win: (a, b) => [[a + .1, a + 1.8, 1.2], [a + 3.4, a + 6.8, 1.15], [a + 8.4, b - .15, 1.3]], wheels: (a, b) => [a + 2.2, b - .4], roof: roofRun(GREYD, .16, .65, .4, 1.6), panto: 0, pivot: 7.8 },
    b: { ...d, len: 10.4, ends: ['jac', 'nose'], noseR: { ...face, front: (y, z) => (y < 1.6 ? ZB2 : y < 1.75 ? WHITE : y < 2.72 ? (z < .8 ? GLASS : WHITE) : y < 2.98 ? WHITE : ZB2), lamps: [[1.15, .65, TAIL, .1, .1]], extra: null },
      doors: (a) => [[a + 2.6, 1.25, WHITE], [a + 7.2, 1.25, WHITE]], win: (a, b) => [[a + .15, a + 1.8, 1.2], [a + 3.4, a + 6.4, 1.15], [a + 8.0, b - .1, 1.2]], wheels: (a, b) => [b - 2.0], roof: roofRun(GREYD, .16, .65, .8, .4), pivot: 7.0 },
  });
  for (const k of ['a', 'b']) V[`t2k_${k}`].pivot = k === 'a' ? 7.8 : 7.0;
}

// -- two-way and one-way trams of the Combino / Flexity / Tango / Tramlink family: cab, middle with a door, short bogie module, rear
function family(id, p, share) {
  const o = { w: p.w, H: p.H, rows: p.rows, top: p.top, twoSided: p.twoSided, dg: p.dg };
  const door = p.door, [lc, lm, ls] = p.len;
  const parts = {
    c: { len: lc, ends: ['nose', 'jac'], noseF: p.face, doors: (a) => [[a + lc * .5, 1.3, door]], win: (a, b) => [[a + .2, a + lc * .5 - .8, 1.5], [a + lc * .5 + .8, b - .05]], wheels: (a) => [a + 1.55], roof: roofRun(p.roof, .22, .82, .3, .5), panto: p.panto && p.tail ? 2.2 : null },
    m: { len: lm, ends: ['jac', 'jac'], doors: () => [[0, 1.3, door]], win: (a, b) => [[a + .15, -.8, 1.5], [.8, b - .15, 1.5]], roof: roofRun(p.roof, .26, .82), pivot: lm * .8 },
    s: { len: ls, ends: ['jac', 'jac'], win: (a, b) => [[a + .25, b - .25, 1.7]], wheels: () => [0], roof: roofRun(GREY, .18, .72), panto: p.panto && !p.tail ? 0 : null, pivot: ls * .7 },
  };
  if (share) { delete parts.m; delete parts.s; }
  if (p.tail) parts.r = { len: lc, ends: ['jac', 'nose'], noseR: p.tail, doors: (a) => [[a + 1.6, 1.3, door]], win: (a, b) => [[a + .2, a + .8], [a + 2.4, b - .2, 1.5]], wheels: (a, b) => [b - 1.55], roof: roofRun(p.roof, .22, .82, .5, .3) };
  tram(id, o, parts);
}
// BVB Basel Combino (2.30 m): green, a white line under the black band, a white smile under the windscreen
const BG = C(0x12804a), BGD = C(0x0d6a3d);
const combinoFace = (col, line, smile) => ({ L: 1.45, bow: .35, cols: [.45, .8], lv: [[.3, .95, .84], [.55, 1.3, .9], [1.05, 1.45, .93], [1.2, 1.45, .93], [1.35, 1.42, .93], [2.75, .78, .86], [2.95, .68, .84], [3.3, .45, .8], [3.45, .1, .76]],
  front: (y, z) => (y < 1.05 ? (y > .6 && z < .4 ? BLACK : col) : y < 1.2 ? (smile && z < .5 ? line : col) : y < 1.35 ? (smile ? (z > .4 ? line : GLASS) : col) : y < 2.75 ? (z < .82 ? GLASS : BLACK) : y < 2.95 ? BLACK : y < 3.3 ? (z < .5 ? AMBER : BLACK) : col),
  side: (y, u) => (y < 1.2 ? col : y < 1.35 ? (u > .6 ? (smile ? BLACK : col) : line) : y < 2.95 ? (u > .25 ? GLASS : BLACK) : col), top: col,
  lamps: [[.98, .66, undefined, .12, .13], [.98, .82, TAIL, .07, .08]], extra: (A, f, s, hw) => { wiper(1.5, 2.3)(A, f, s); const p = f(2.8, 1); mirrors(A, p[0] + s * .25, 2.35, hw, DARK, s); } });
const faceRear = (col, f) => ({ ...f, front: (y, z) => (y < 1.35 ? col : y < 1.75 ? col : y < 2.75 ? (z < .7 ? GLASS : BLACK) : col), side: (y, u) => (y < 1.35 ? col : y < 2.95 ? BLACK : col), lamps: [[1.0, .66, TAIL, .12, .12]], extra: null });
family('comb', { w: 2.3, H: 3.45, len: [7.6, 6.0, 4.8], door: BGD, roof: BG, top: BG, panto: true, rows: [[1.22, BG], [1.34, WHITE], [2.95, W(BLACK)], [3.45, BG]], face: combinoFace(BG, WHITE, true), tail: faceRear(BG, combinoFace(BG, WHITE, true)) });
// Bern Combino: red, white line, black band, red roof edge; one-way too
const BR = C(0xd2141f), BRD = C(0xa80f18);
family('bcomb', { w: 2.3, H: 3.45, len: [7.6, 6.0, 4.8], door: BRD, roof: LGREY, top: BR, panto: true, rows: [[1.22, BR], [1.34, WHITE], [2.95, W(BLACK)], [3.45, BR]], face: combinoFace(BR, BLACK, false), tail: faceRear(BR, combinoFace(BR, BLACK, false)) });

// Stadler Tramlink (Limmattalbahn, run by Aargau Verkehr: white, navy round the windows and along the roof; Bern: red)
const NAVY = C(0x1d2a5c);
const linkFace = (col, edge, chin) => ({ L: 1.5, bow: .3, cols: [.5, .84], lv: [[.3, 1.15, .82], [.55, 1.42, .9], [1.0, 1.5, .93], [1.15, 1.49, .93], [1.45, 1.4, .92], [2.9, .74, .86], [3.05, .66, .84], [3.4, .46, .8], [3.55, .1, .74]],
  front: (y, z) => (y < .55 ? chin : y < 1.15 ? (y > 1.0 && z < .5 ? chin : col) : y < 1.45 ? (z < .5 && col !== WHITE ? BLACK : col) : y < 2.9 ? (z < .84 ? GLASS : BLACK) : y < 3.05 ? BLACK : y < 3.4 ? (z < .5 ? AMBER : BLACK) : BLACK),
  side: (y, u) => (y < 1.45 ? col : y < 2.9 ? (u > .2 ? GLASS : edge) : y < 3.05 ? edge : col),
  lamps: [[1.08, .66, undefined, .18, .08], [1.08, .84, TAIL, .08, .08]], extra: wiper(1.55, 2.4) });
family('ltb', { w: 2.65, H: 3.55, len: [7.6, 6.2, 5.0], door: LGREY, roof: LGREY, top: NAVY, panto: true, twoSided: true, rows: [[1.3, WHITE], [1.45, WHITE], [2.95, W(NAVY)], [3.2, WHITE], [3.55, NAVY]], face: linkFace(WHITE, NAVY, LGREY) });
family('blink', { w: 2.4, H: 3.55, len: [7.2, 6.3, 4.8], door: BRD, roof: GREY, top: BR, panto: true, rows: [[1.3, BR], [1.4, BRD], [2.95, W(BLACK)], [3.55, BR]], face: linkFace(BR, BLACK, BR), tail: faceRear(BR, linkFace(BR, BLACK, BR)) }, true);

// Stadler Tango: BLT yellow with a red band, TPG Geneva white with blue and orange; two-way
const tangoFace = (col, band, low) => ({ L: 1.7, bow: .42, cols: [.35, .7, .9], lv: [[.3, 1.05, .76], [.55, 1.45, .84], [.95, 1.68, .9], [1.15, 1.68, .91], [1.3, 1.65, .91], [1.6, 1.55, .9], [2.75, 1.0, .86], [3.0, .8, .84], [3.4, .5, .8], [3.6, .05, .74]],
  front: (y, z) => (y < 1.15 ? low : y < 1.3 ? band : y < 1.6 ? (z < .35 ? GLASS : low) : y < 2.75 ? (z < .9 ? GLASS : col) : y < 3.0 ? (z < .7 ? BLACK : col) : y < 3.4 ? (z < .35 ? AMBER : z < .7 ? BLACK : col) : col),
  side: (y, u) => (y < 1.15 ? col : y < 1.3 ? band : y < 2.95 ? (y > 1.6 - u * .3 && u > .2 ? GLASS : col) : col), lamps: [[1.42, .72, undefined, .2, .08], [1.42, .88, TAIL, .05, .07]], extra: wiper(1.65, 2.4) });
const TY = C(0xf6c700), TR = C(0xd5181f);
family('tango', { w: 2.3, H: 3.6, len: [8.2, 7.9, 4.9], door: TY, roof: TY, top: TY, panto: true, twoSided: true, rows: [[1.15, TY], [1.3, TR], [1.45, TY], [2.75, W(BLACK)], [3.6, TY]], face: tangoFace(TY, TR, TY) });
const GO = C(0xee6a10), GB = C(0x14337a);
family('gtango', { w: 2.3, H: 3.6, len: [8.2, 7.9, 4.9], door: WHITE, roof: WHITE, top: WHITE, panto: true, twoSided: true, rows: [[1.45, GO], [2.75, W(BLACK)], [3.05, GO], [3.6, WHITE]], face: tangoFace(WHITE, WHITE, WHITE) });
{   // the cab is white in front of a slanting edge
  const near = V.gtango_c.near; V.gtango_c.near = () => { const g = near(), p = g.attributes.position.array, c = g.attributes.color.array;
    for (let i = 0; i < p.length; i += 9) { const x = (p[i] + p[i + 3] + p[i + 6]) / 3, y = (p[i + 1] + p[i + 4] + p[i + 7]) / 3; if (x > .9 + (3.05 - y) * .5 && Math.abs(c[i] - GO[0]) < .01 && Math.abs(c[i + 1] - GO[1]) < .01) for (let v = 0; v < 9; v += 3) c.set(WHITE, i + v); } return g; };
}

// Bombardier Cityrunner / Flexity Outlook of Geneva and the Basel Flexity
const TN = C(0x14204f);
const runnerFace = (col, band, low) => ({ L: 1.4, bow: .3, cols: [.45, .84], lv: [[.3, .9, .86], [.55, 1.25, .92], [1.0, 1.4, .93], [1.2, 1.4, .93], [1.4, 1.35, .92], [2.75, .7, .86], [2.95, .6, .84], [3.35, .42, .8], [3.5, .1, .76]],
  front: (y, z) => (y < 1.0 ? low : y < 1.2 ? band : y < 1.4 ? col : y < 2.75 ? (z < .84 ? GLASS : BLACK) : y < 2.95 ? BLACK : y < 3.35 ? (z < .5 ? AMBER : BLACK) : col),
  side: (y, u) => (y < 1.0 ? low : y < 1.2 ? band : y < 1.4 ? col : y < 2.95 ? (u > .25 ? GLASS : BLACK) : col), lamps: [[.9, .64, undefined, .16, .1], [.9, .84, TAIL, .06, .08]], extra: wiper(1.5, 2.3) });
family('crun', { w: 2.3, H: 3.5, len: [7.6, 6.0, 4.8], door: WHITE, roof: WHITE, top: WHITE, panto: true, rows: [[1.0, TN], [1.45, WHITE], [2.95, W(TN)], [3.5, WHITE]], face: runnerFace(WHITE, WHITE, TN), tail: faceRear(WHITE, runnerFace(WHITE, WHITE, TN)) });
family('bflex', { w: 2.3, H: 3.5, len: [7.6, 6.0, 4.8], door: BGD, roof: BG, top: BG, panto: true, rows: [[1.4, BG], [2.95, W(BLACK)], [3.5, BG]], face: runnerFace(BG, BG, BG), tail: faceRear(BG, runnerFace(BG, BG, BG)) }, true);

// ------------------------------------------------------------------ Aargau Verkehr, metre gauge
const AB = C(0x17224f), RS = C(0xc4ccd2), RD = C(0xc8171e);
{   // Stadler Saphir I (ABe 4/12, three cars, 60.7 m, 2.65 m): silver with a navy cab end carrying large white strokes
  const rows = [[.95, AB], [1.9, RS], [2.9, W(BLACK)], [3.3, RS], [3.75, GREY]];
  const face = { L: 2.2, bow: .3, cols: [.45, .78], lv: [[.85, 1.75, .88], [1.15, 1.9, .9], [1.55, 1.9, .9], [1.75, 1.85, .9], [2.95, 1.05, .86], [3.45, .65, .82], [3.75, .1, .74]],
    front: (y, z) => (y < 1.15 ? AB : y < 1.55 ? (z < .78 ? BLACK : RS) : y < 1.75 ? RS : y < 2.95 ? (z < .78 ? GLASS : RS) : y < 3.45 ? (z < .45 ? AMBER : z < .78 ? BLACK : RS) : RS),
    side: (y, u) => (y < 1.15 ? AB : y < 3.0 ? (u > .55 ? RS : y > 1.9 ? GLASS : AB) : RS), lamps: [[1.35, .6, undefined, .2, .07]], extra: wiper(1.85, 2.6) };
  const d = { w: 2.65, H: 3.75, yb: .45, yr: 3.3, c: .25, floor: .55, dt: 2.9, dg: [.9, 2.7], twoSided: true, r: .38, rows, top: GREY };
  add('saphir_e', { ...d, len: 22.0, ends: ['nose', 'jac'], noseF: face,
    doors: (a) => [[a + 7.0, 1.4, AB], [a + 13.6, 1.4, RS]], win: (a, b) => [[a + .3, a + 6.1, 1.5], [a + 7.9, a + 12.7, 1.6], [a + 14.5, b - .1, 1.6]], wheels: (a, b) => [a + 2.6, b - .9], roof: (a, b) => [[a + 1.5, a + 5, .18, .9, LGREY], [a + 8, b - 2, .22, .95, GREY]], panto: -4,
    extra: (A, a, b, hw) => {
      for (const s of [1, -1]) {
        const q = (x0, x1, x2, x3, y0, y1, e, col) => A.quad([x0, y0, s * (hw + e)], [x1, y0, s * (hw + e)], [x2, y1, s * (hw + e)], [x3, y1, s * (hw + e)], col);
        q(b - 6.0, b, b, b - 5.4, .95, 3.3, .006, AB); q(b - 3.4, b - .2, b - .2, b - 3.4, 1.9, 2.9, .009, BLACK);
        let x = b - 5.3; for (const [w, k] of [[.3, 1], [.3, -1], [.3, 1], [.3, -1], [.55, 1]]) { const t = k > 0 ? .55 : -.55, o = k > 0 ? 0 : .55; q(x + o, x + o + w, x + o + t + w, x + o + t, 1.05, 2.85, .013, WHITE); x += w + .62; }
      }
      box(A, b + 1.9, b + 2.2, .7, .95, -.2, .2, ANTH);
    } }, 16);
  add('saphir_m', { ...d, len: 16.7, ends: ['jac', 'jac'], doors: (a, b) => [[a + 4.2, 1.4, RS], [b - 4.2, 1.4, RS]], win: (a, b) => [[a + .2, a + 3.3, 1.5], [a + 5.1, b - 5.1, 1.6], [b - 3.3, b - .2, 1.5]], wheels: (a, b) => [a + 2.2, b - 2.2], roof: (a, b) => [[a + 2, b - 2, .2, .9, LGREY]] }, 12);
}
{   // Stadler Diamant (BDWM ABe 4/8, three cars, 37.5 m): white, black windows, red doors
  const rows = [[.8, ANTH], [1.0, C(0x5b1f3a)], [1.75, WHITE], [2.85, W(BLACK)], [3.3, WHITE], [3.7, LGREY]];
  const face = { L: 1.9, bow: .3, cols: [.45, .82], lv: [[.6, 1.45, .86], [1.0, 1.85, .9], [1.55, 1.9, .9], [1.75, 1.82, .9], [2.9, 1.0, .86], [3.4, .6, .82], [3.7, .1, .74]],
    front: (y, z) => (y < 1.0 ? ANTH : y < 1.55 ? (z < .45 ? BLACK : WHITE) : y < 1.75 ? BLACK : y < 2.9 ? (z < .82 ? GLASS : BLACK) : y < 3.4 ? (z < .45 ? AMBER : BLACK) : WHITE),
    side: (y, u) => (y < 1.0 ? ANTH : y < 1.75 ? WHITE : y < 2.9 ? (u > .3 ? GLASS : BLACK) : WHITE), lamps: [[1.3, .64, undefined, .18, .08]], extra: wiper(1.85, 2.6) };
  const d = { w: 2.65, H: 3.7, yb: .45, yr: 3.3, c: .25, floor: .55, dt: 2.85, dg: [.9, 2.65], twoSided: true, r: .38, rows, top: LGREY };
  add('diamant_e', { ...d, len: 14.5, ends: ['nose', 'jac'], noseF: face, doors: (a) => [[a + 4.8, 1.4, RD]], win: (a, b) => [[a + .3, a + 3.8, 1.5], [a + 5.8, b - .15, 1.5]], wheels: (a) => [a + 2.0], roof: (a, b) => [[a + 1.5, a + 4.5, .2, .9, LGREY], [a + 6, b - 1, .22, .95, GREY]], panto: -1,
    extra: (A, a, b) => box(A, b + 1.6, b + 1.9, .65, .9, -.2, .2, ANTH) }, 10);
  add('diamant_m', { ...d, len: 8.5, ends: ['jac', 'jac'], doors: () => [[0, 1.4, RD]], win: (a, b) => [[a + .2, -.9, 1.5], [.9, b - .2, 1.5]], wheels: (a, b) => [a + 1.4, b - 1.4], roof: (a, b) => [[a + 1.2, b - 1.2, .18, .85, GREY]] }, 6);
}

// ------------------------------------------------------------------ buses (2.55 m; doors on the right only)
// p: low (below the windows), skirt, stripe, frame, up (above the windows), roof, door, chin (front below the screen), brow (round the sign)
function busSet(id, p, kinds, o = {}) {
  const sk = p.sk ?? .62, rows = [[sk, p.skirt ?? p.low], [1.12, p.low], [1.22, p.stripe ?? p.low], [1.3, p.line ?? p.stripe ?? p.low], [2.55, W(p.frame ?? BLACK)], [2.85, p.up ?? p.low], [2.93, p.edge ?? p.up ?? p.low], [3.1, p.roof ?? p.low]];
  const face = { L: .5, bow: .12, cols: [.55, .9], lv: [[.35, .26, .9], [.62, .42, .95], [1.12, .5, .95], [1.3, .48, .95], [2.55, .32, .94], [2.9, .24, .93], [3.1, 0, .88]],
    front: (y, z) => (y < .62 ? p.bumper ?? ANTH : y < 1.12 ? p.chin ?? p.low : y < 1.3 ? (z < .9 ? p.line ?? BLACK : p.low) : y < 2.55 ? (z < .9 ? GLASS : p.brow ?? BLACK) : y < 2.9 ? (z < .55 ? AMBER : p.brow ?? BLACK) : p.up ?? p.low),
    side: (y, u) => (y < sk ? p.skirt ?? p.low : y < 1.12 ? p.low : y < 1.3 ? p.line ?? p.stripe ?? p.low : y < 2.55 ? (u > .4 ? GLASS : BLACK) : p.up ?? p.low),
    lamps: [[.82, .68, undefined, .17, .1], [.82, .88, AMBER, .06, .09]],
    extra: (A, f, s, hw) => { wiper(1.4, 2.2)(A, f, s); const q = f(2.3, 1); mirrors(A, q[0], 2.15, hw, DARK, s); } };
  const rear = { L: .22, bow: .08, cols: [.55, .9], lv: [[.35, .14, .92], [.62, .2, .96], [1.3, .22, .96], [1.55, .22, .96], [2.55, .16, .94], [2.9, .12, .93], [3.1, 0, .9]],
    front: (y, z) => (y < .62 ? p.bumper ?? ANTH : y < 1.55 ? p.low : y < 2.55 ? (z < .9 ? GLASS : p.low) : p.up ?? p.low), side: (y) => (y < .62 ? p.skirt ?? p.low : y < 1.3 ? p.low : y < 2.55 ? p.frame ?? BLACK : p.up ?? p.low), lamps: [[.95, .8, TAIL, .08, .25]] };
  const d = { w: 2.55, H: 3.1, yb: .35, yr: 2.85, c: .2, floor: .35, dt: 2.6, dg: [.55, 2.45], road: true, r: .48, rows, top: p.roof ?? p.low, seam: ANTH };
  const trolley = o.trolley, unit = (a, b) => [a, b, trolley ? .34 : .26, .85, p.box ?? p.roof ?? p.low];
  const K = {
    s: () => ({ ...d, len: 12, ends: ['nose', 'nose'], noseF: face, noseR: rear, doors: (a, b) => (o.three ? [[b - .65, 1.2, p.door], [-.2, 1.25, p.door], [a + 1.1, 1.2, p.door]] : [[b - .65, 1.2, p.door], [-.6, 1.25, p.door]]),
      win: (a, b) => [[a + .2, b - .05, 1.55, .1]], wheels: () => [3.3, -2.6], roof: () => [unit(-3.6, 1.8), [2.2, 4.4, .2, .75, p.box ?? LGREY]], pivot: 5.9 }),
    f: () => ({ ...d, len: 11.0, ends: ['nose', 'jac'], noseF: face, doors: (a, b) => [[b - .65, 1.2, p.door], [-.9, 1.25, p.door]], win: (a, b) => [[a + .15, b - .05, 1.55, .1]], wheels: () => [2.8, -3.0],
      roof: () => [unit(-4.2, 1.2), [1.8, 4.0, .2, .75, p.box ?? LGREY]], pivot: 5.8 }),
    r: () => ({ ...d, len: 7.2, ends: ['jac', 'nose'], noseR: rear, doors: () => [[.5, 1.25, p.door]], win: (a, b) => [[a + .1, b - .1, 1.45, .1]], wheels: () => [-.5], roof: () => [unit(-2.6, 2.0)], poles: trolley ? -1.0 : null, ph: .55, pivot: 3.6 }),
    m: () => ({ ...d, len: 6.8, ends: ['jac', 'jac'], doors: () => [[.4, 1.25, p.door]], win: (a, b) => [[a + .15, b - .15, 1.5, .1]], wheels: () => [-1.1], roof: () => [unit(-2.2, 2.2)], pivot: 4.5 }),
  };
  const mark = p.mark && ((A, a, b, hw) => { for (const sd of [1, -1]) { const q = (pts, e, col) => A.quad(...pts.map(([x, y]) => [x, y, sd * (hw + e)]), col);
    q([[-2.1, .42], [-.7, .42], [-1.2, 1.12], [-2.6, 1.12]], .008, WHITE); q([[-1.95, .65], [-1.5, .58], [-1.35, .7], [-1.8, .78]], .012, p.mark); q([[-1.45, .65], [-1.15, .92], [-1.35, .95], [-1.55, .75]], .012, p.mark); } });
  for (const k of kinds) { const q = K[k](); if (mark && (k === 's' || k === 'f')) q.extra = mark; if (p.more?.[k]) q.extra = p.more[k]; if (p.noses) { if (q.noseF) q.noseF = p.noses(q.noseF); } add(`${id}_${k}`, q, q.pivot); }
}
const PY = C(0xfdc400), BY = C(0xf7c800), BRED = C(0xcf1322), VB = C(0x1c62b0), TB = C(0x1a3f8f);
busSet('post', { low: PY, door: PY, skirt: C(0xd9a900), line: BRED, roof: WHITE, up: BLACK, box: LGREY, mark: C(0xd9a900) }, ['s', 'f', 'r']);
busSet('vbz', { low: WHITE, skirt: VB, sk: .9, bumper: VB, up: WHITE, edge: VB, roof: WHITE, door: WHITE }, ['f', 'r'], { trolley: true });
busSet('bern', { low: BR, door: BR, roof: BR, box: LGREY }, ['f', 'm', 'r'], { trolley: true, three: true });
busSet('bvb', { low: BG, stripe: WHITE, door: BG }, ['s', 'f', 'r'], { three: true });
busSet('blt', { low: BY, stripe: BRED, skirt: ANTH, door: BY }, ['s', 'f', 'r']);
busSet('tpg', { low: WHITE, door: WHITE, box: LGREY }, ['f'], { trolley: true });
busSet('tpg', { low: GO, door: GO, roof: GO, skirt: GO, box: LGREY }, ['r'], { trolley: true });
busSet('tl', { low: WHITE, door: WHITE, box: LGREY, noses: (n) => ({ ...n, front: (y, z, zs) => (zs < -.2 && y > .35 && y < 1.12 ? TB : y > 2.85 ? TB : n.front(y, z)) }) }, ['f', 'm', 'r'], { trolley: true });
busSet('vbl', { low: WHITE, skirt: VB, sk: .9, bumper: VB, door: WHITE }, ['f', 'm', 'r'], { trolley: true });
busSet('white', { low: WHITE, skirt: ANTH, stripe: LGREY, door: WHITE }, ['s']);
busSet('vbsg', { low: BRED, skirt: WHITE, sk: .9, bumper: WHITE, chin: BRED, door: WHITE, up: BLACK, roof: WHITE, box: LGREY }, ['f', 'r'], { trolley: true });
busSet('winti', { low: WHITE, skirt: BRED, sk: .8, bumper: BRED, chin: BRED, up: BRED, roof: WHITE, door: BRED }, ['f', 'r'], { trolley: true });
busSet('rvbw', { low: WHITE, door: WHITE, up: BRED, roof: BRED, box: BRED }, ['f', 'r']);
// Fribourg: white with a red rear end and red dots; in front red on the driver's side
const dots = (from) => (A, a, b, hw) => { for (const s of [1, -1]) { const q = (x0, x1, y0, y1, e, col) => A.quad([x0, y0, s * (hw + e)], [x1, y0, s * (hw + e)], [x1, y1, s * (hw + e)], [x0, y1, s * (hw + e)], col); q(a, a + 1.6, .62, 1.3, .007, BRED); for (const x of from) disc(A, x, .95, hw + .008, .24, s, BRED); } };
busSet('tpf', { low: WHITE, door: WHITE, more: { s: dots([-4.0, .9, 1.7]) }, noses: (n) => ({ ...n, front: (y, z, zs) => (zs < 0 && y > .35 && y < 1.12 ? BRED : n.front(y, z)) }) }, ['s']);
const SY = C(0xe9d565), LG = C(0x7ab51d), TL = C(0x1f3fae);
busSet('sti', { low: SY, door: SY, skirt: ANTH, sk: .8, chin: ANTH, up: SY, roof: SY }, ['s']);
busSet('tpl', { low: WHITE, skirt: TL, sk: .9, stripe: WHITE, line: LG, bumper: TL, door: WHITE, box: LGREY }, ['f', 'r']);

// ------------------------------------------------------------------ export
export const VEHICLES = V;
// boxes [E0, N0, E1, N1] in LV95 km
const R = { zurich: [2676, 1241, 2690, 1256], glatt: [2683, 1250, 2692, 1258], limmat: [2668, 1249, 2682, 1253], basel: [2606, 1262, 2617, 1272], blt: [2598, 1251, 2622, 1270], bern: [2595, 1196, 2606, 1204], geneva: [2489, 1111, 2507, 1122] };
const T = (id, name, op, area, v, weight, cars, more) => ({ id, name, op, area, v, weight, cars, ...more });
const w = (id, list) => list.split(' ').map((k) => [`${id}_${k.replace('-', '')}`, k[0] === '-' ? -1 : 1]);
export const TRAMS = [
  T('cobra', 'VBZ Cobra Be 5/6', 'VBZ', [R.zurich, R.glatt], 6, 3, w('cobra', 'c m m r')),
  T('flexz', 'VBZ Flexity Be 6/8', 'VBZ', [R.zurich], 6, 3, w('flexz', 'c m s m s m r')),
  T('t2000', 'VBZ Tram 2000, two cars', 'VBZ', [R.zurich], 6, 3, w('t2k', 'a b a b')),
  T('ltb', 'Limmattalbahn Tramlink', 'AVA', [R.limmat], 8, 6, w('ltb', 'c m m s m m -c')),
  T('combino', 'BVB Combino', 'BVB', [R.basel], 6, 2, w('comb', 'c m s m s m r')),
  T('bflex', 'BVB Flexity', 'BVB', [R.basel], 6, 3, [['bflex_c', 1], ...w('comb', 'm s m s m'), ['bflex_r', 1]]),
  T('tango', 'BLT Tango', 'BLT', [R.blt], 8, 3, w('tango', 'c m s m m -c')),
  T('bcombino', 'Bernmobil Combino', 'BERNMOBIL', [R.bern], 6, 3, w('bcomb', 'c m s m s m r')),
  T('btramlink', 'Bernmobil Tramlink', 'BERNMOBIL', [R.bern], 6, 2, [['blink_c', 1], ...w('bcomb', 'm s m s m'), ['blink_r', 1]]),
  T('cityrunner', 'TPG Cityrunner', 'TPG', [R.geneva], 6, 3, w('crun', 'c m s m s m r')),
  T('gtango', 'TPG Tango', 'TPG', [R.geneva], 6, 2, w('gtango', 'c m s m m -c')),
];
// round the lines Schoeftland - Aarau - Menziken and Wohlen - Bremgarten - Dietikon only
export const RAIL = [
  T('saphir', 'Aargau Verkehr Saphir ABe 4/12', 'AVA', [[2643, 1240, 2649, 1250], [2646, 1232, 2657, 1242], [2654, 1231, 2658, 1233]], 18, 4, w('saphir', 'e m -e'), { gauge: 'metre', use: 'regional' }),
  T('diamant', 'Aargau Verkehr Diamant ABe 4/8', 'AVA', [[2660, 1242, 2668, 1250], [2667, 1244, 2674, 1252]], 18, 4, w('diamant', 'e m -e'), { gauge: 'metre', use: 'regional' }),
];
const B = (id, name, op, area, weight, set, list) => ({ id, name, op, area, v: 11, weight, cars: w(set, list) });
export const BUSES = [
  B('post', 'PostAuto 12 m', 'PostAuto', null, 5, 'post', 's'), B('post18', 'PostAuto articulated', 'PostAuto', null, 1, 'post', 'f r'),
  B('vbz', 'VBZ trolleybus', 'VBZ', [R.zurich], 6, 'vbz', 'f r'),
  B('bern', 'Bernmobil trolleybus', 'BERNMOBIL', [R.bern], 4, 'bern', 'f r'), B('bern24', 'Bernmobil double-articulated', 'BERNMOBIL', [R.bern], 2, 'bern', 'f m r'),
  B('bvb', 'BVB 12 m', 'BVB', [R.basel], 2, 'bvb', 's'), B('bvb18', 'BVB articulated', 'BVB', [R.basel], 4, 'bvb', 'f r'),
  B('blt', 'BLT 12 m', 'BLT', [[2606, 1254, 2625, 1264]], 3, 'blt', 's'), B('blt18', 'BLT articulated', 'BLT', [[2606, 1254, 2625, 1264]], 2, 'blt', 'f r'),
  B('tpg', 'TPG trolleybus', 'TPG', [R.geneva], 6, 'tpg', 'f r'),
  B('tl', 'TL Lausanne double-articulated trolleybus', 'TL', [[2530, 1150, 2545, 1158]], 5, 'tl', 'f m r'),
  B('vbl', 'VBL Lucerne double-articulated trolleybus', 'VBL', [[2662, 1207, 2672, 1216]], 5, 'vbl', 'f m r'),
  B('winti', 'Stadtbus Winterthur trolleybus', 'SBW', [[2692, 1256, 2702, 1267]], 5, 'winti', 'f r'),
  B('vbsg', 'VBSG St. Gallen trolleybus', 'VBSG', [[2739, 1250, 2752, 1258]], 4, 'vbsg', 'f r'),
  B('vzo', 'VZO / VBG suburban (ZVV)', 'ZVV', [[2684, 1230, 2712, 1262]], 4, 'white', 's'),
  B('rvbw', 'RVBW Baden articulated', 'RVBW', [[2660, 1255, 2670, 1262]], 4, 'rvbw', 'f r'),
  B('aarau', 'Busbetrieb Aarau', 'BBA', [[2642, 1245, 2652, 1253]], 4, 'white', 's'),
  B('olten', 'BOGG Olten / BGU', 'BOGG', [[2630, 1240, 2640, 1248], [2592, 1224, 2612, 1232]], 3, 'white', 's'),
  B('sti', 'STI Thun', 'STI', [[2608, 1174, 2620, 1184]], 4, 'sti', 's'),
  B('grindel', 'Grindelwald Bus', 'GB', [[2640, 1161, 2650, 1167]], 4, 'white', 's'),
  B('tpf', 'TPF Fribourg', 'TPF', [[2574, 1180, 2582, 1188]], 4, 'tpf', 's'),
  B('tpl', 'TPL Lugano articulated', 'TPL', [[2712, 1092, 2722, 1102]], 4, 'tpl', 'f r'),
  B('engadin', 'Engadin Bus', 'EB', [[2778, 1143, 2795, 1158]], 4, 'white', 's'),
];
