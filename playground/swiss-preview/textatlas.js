// Runtime sign faces for the street kit (STREET_CONTRACT v2, SIGN_LAYOUT.md): street names, direction arms (Wegweiser),
// advance signs, business arrows, Ortstafeln and bus stop plates.
// - The layout is a 1:1 port of tools/blender/signface.py (same RULES, same font file, glyph advances from the TTF's hmtx,
//   no kerning, no ligatures: glyphs are set one by one at the Python pen positions).
// - Per road tile: one canvas atlas built ONCE when the tile's sign list arrives (never per frame), mipmapped, and one
//   merged mesh of the deformed kit parts (posts + plates) whose face polygons are UV-mapped planar over attach.face.rect
//   into the tile atlas. Both are freed with the tile (dispose()).
import * as THREE from 'three';
import { axisMap } from './streetfurniture.js?v=c1226i';

// ------------------------------------------------------------------ colours + rules (signface.COL / RULES)
const COL = {
  blue: 0x1a67bb, green: 0x00975f, white: 0xffffff, black: 0x231f20, red: 0xee2c30, yellow: 0xfdd200,
  orange: 0xf39200, brown: 0x6d4129, navy: 0x1c2330, grey: 0x8d8f91, post: 0xfbc900,
  busblue: 0x0e4a95, busgrey: 0x8a8f93, pa: 0xf6bb00,
};
export const RULES = {
  font: { sxDirection: 0.95 },
  wegweiser: { cap: 0.20, H1: 1.786, pitch: 1.45, border: 0.107, tipOuter: 0.88, margin: 1.13, gapTip: 1.0, base1: 0.465, quant: 0.10, maxLines: 3,
    schemes: { blue: ['blue', 'white', 'white', 'white'], green: ['green', 'white', 'white', 'white'], white: ['white', 'black', 'black', 'black'], orange: ['orange', 'black', 'black', 'black'] } },
  advance: { cap: 0.14, margin: 0.6, stem: 0.55, head: [1.35, 1.0], textGap: 0.45, border: 0.107, corner: 0.25, pitch: 1.45, fieldPad: 0.30 },
  streetname: { cap: 0.085, H: 0.20, border: 0.007, inset: 0.002, margin: 0.40, sx: 0.95, corner: 0.012, classes: [0.6, 0.9, 1.2], sxMin: 0.80, H2: 0.32,
    schemes: { blue: ['blue', 'white', 'white'], brown: ['brown', 'white', 'white'], white: ['white', 'black', 'black'] } },
  business: { cap: 0.100, H: 0.22, border: 0.010, inset: 0.004, tip: 0.88, tipUse: 0.30, margin: 0.45, gapTip: 0.5, sx: 0.80, dot: 0.33, classes: [0.8, 1.1, 1.4], sxMin: 0.82,
    schemes: { white: ['white', 'navy', 'navy'], brown: ['brown', 'white', 'white'] } },
  ortstafel: { H: 0.60, cap1: 0.377, capMain: 0.30, capCanton: 0.15, yName: 0.56, yCanton: 0.10, margin: 0.40, rimMain: 0.010, rimMinor: 0.012, quant: 0.05, Lmin: 0.60, sx: 0.95, sxMin: 0.80 },
  busstop: { W: 0.64, H: 0.50, bands: [0.16, 0.16, 0.18], nameCap: 0.0375, nameTop: 0.16, smallCap: 0.024, opCap: 0.032, margin: 0.030, rule: 0.005 },
};

// ------------------------------------------------------------------ font: TTF metrics (hmtx + cmap 4) + a FontFace for drawing
export class SignFont {
  static async load(url) {
    const buf = await (await fetch(url)).arrayBuffer();
    const f = new SignFont(buf);
    const ff = new FontFace('SwissSignFont', buf); await ff.load(); document.fonts.add(ff);
    f.family = 'SwissSignFont';
    return f;
  }
  constructor(buf) {
    const dv = new DataView(buf), nt = dv.getUint16(4), T = {};
    for (let i = 0; i < nt; i++) { const o = 12 + 16 * i; T[String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3))] = dv.getUint32(o + 8); }
    this.upm = dv.getUint16(T.head + 18);
    this.capH = dv.getUint16(T['OS/2']) >= 2 ? dv.getInt16(T['OS/2'] + 88) : 0.7 * this.upm;
    const nh = dv.getUint16(T.hhea + 34); this.adv = []; let last = 0;
    const ng = dv.getUint16(T.maxp + 4);
    for (let g = 0; g < ng; g++) { if (g < nh) last = dv.getUint16(T.hmtx + 4 * g); this.adv.push(last); }
    // cmap: (3,1) format 4
    const cm = T.cmap, n = dv.getUint16(cm + 2); let sub = -1;
    for (let i = 0; i < n; i++) { const p = dv.getUint16(cm + 4 + 8 * i), e = dv.getUint16(cm + 6 + 8 * i), o = dv.getUint32(cm + 8 + 8 * i); if (p === 3 && e === 1 && dv.getUint16(cm + o) === 4) sub = cm + o; }
    this.map = new Map();
    if (sub >= 0) {
      const sc = dv.getUint16(sub + 6) / 2, ends = sub + 14, starts = ends + 2 * sc + 2, deltas = starts + 2 * sc, ros = deltas + 2 * sc;
      for (let s = 0; s < sc; s++) {
        const e = dv.getUint16(ends + 2 * s), st = dv.getUint16(starts + 2 * s), d = dv.getInt16(deltas + 2 * s), ro = dv.getUint16(ros + 2 * s);
        for (let c = st; c <= e && c !== 0xffff; c++) {
          let g;
          if (ro === 0) g = (c + d) & 0xffff;
          else { g = dv.getUint16(ros + 2 * s + ro + 2 * (c - st)); if (g) g = (g + d) & 0xffff; }
          if (g) this.map.set(c, g);
        }
      }
    }
  }
  glyph(ch) { return this.map.get(ch.codePointAt(0)) ?? this.map.get(63) ?? 0; }
  // signraster.Font.advance: metres for cap height `cap`
  advance(s, cap, sx = 1.0, track = 0.0) {
    const k = cap / this.capH; let a = 0;
    for (const ch of s) a += this.adv[this.glyph(ch)];
    return a * k * sx + track * cap * Math.max(0, [...s].length - 1);
  }
}

// ------------------------------------------------------------------ Face (signface.Face): ordered fills + text runs
class Face {
  constructor(W, H) { this.W = W; this.H = H; this.ops = []; this.meta = {}; }
  fill(paths, col) { this.ops.push({ t: 'fill', paths, col: typeof col === 'string' ? COL[col] : col }); }
  text(font, s, x, y, cap, col, sx = 1.0, align = 'l') { this.ops.push({ t: 'text', s, x, y, cap, col: COL[col], sx, align }); }
}
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
function rrect(x0, y0, x1, y1, r, n = 5) {
  if (r <= 0) return rect(x0, y0, x1, y1);
  const pts = [];
  for (const [cx, cy, a0] of [[x1 - r, y0 + r, -90], [x1 - r, y1 - r, 0], [x0 + r, y1 - r, 90], [x0 + r, y0 + r, 180]])
    for (let k = 0; k <= n; k++) { const a = (a0 + 90 * k / n) * Math.PI / 180; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
  return pts;
}
const ring = (outer, inner) => [outer, [...inner].reverse()];
function arrowOutline(L, H, tip, right = true) {
  const m = right ? 1 : -1, x0 = -L / 2, x1 = L / 2;
  const pts = [[x0, -H / 2], [x1 - tip, -H / 2], [x1, 0], [x1 - tip, H / 2], [x0, H / 2]].map(([x, y]) => [m * x, y]);
  return right ? pts : pts.reverse();
}
function disc(F, cx, cy, r, col, n = 40) { F.fill([Array.from({ length: n }, (_, k) => [cx + r * Math.cos(2 * Math.PI * k / n), cy + r * Math.sin(2 * Math.PI * k / n)])], col); }

const shieldWidth = (font, num, h) => Math.max(h * 1.1, font.advance(num, 0.58 * h) + 0.5 * h);
function shield(F, font, kind, num, x, yc, h) {
  const cap = 0.58 * h, w = shieldWidth(font, num, h), bg = kind === 'main' ? 'blue' : 'red';
  F.fill([rrect(x, yc - h / 2, x + w, yc + h / 2, 0.08 * h)], 'white');
  const b = 0.07 * h;
  F.fill([rrect(x + b, yc - h / 2 + b, x + w - b, yc + h / 2 - b, 0.05 * h)], bg);
  F.text(font, num, x + w / 2, yc - cap / 2, cap, 'white', 1.0, 'c');
  return w;
}
function trainPicto(F, x, yc, h, col) {
  const u = h / 10, X = (a) => x + a * u, Y = (b) => yc - h / 2 + b * u;
  F.fill([rrect(X(1.6), Y(1.4), X(8.4), Y(9.0), 1.2 * u)], col);
  const bg = col !== 'white' ? 'white' : 'blue';
  F.fill([rrect(X(2.6), Y(5.4), X(7.4), Y(8.0), 0.5 * u)], bg);
  F.fill([0.0, 4.4].map((dx) => Array.from({ length: 16 }, (_, k) => [X(2.8 + dx) + 0.7 * u * Math.cos(k * Math.PI / 8), Y(3.2) + 0.7 * u * Math.sin(k * Math.PI / 8)])), bg);
  F.fill([[[X(2.0), Y(0.2)], [X(3.4), Y(1.4)], [X(4.2), Y(1.4)], [X(2.8), Y(0.2)]], [[X(8.0), Y(0.2)], [X(6.6), Y(1.4)], [X(5.8), Y(1.4)], [X(7.2), Y(0.2)]]], col);
  return h;
}
function motorwayPicto(F, x, yc, h, field = 'green') {
  F.fill([rect(x, yc - h / 2, x + h, yc + h / 2)], 'white');
  const u = h / 10, X = (a) => x + a * u, Y = (b) => yc - h / 2 + b * u;
  F.fill([[[X(1.2), Y(0.8)], [X(3.9), Y(0.8)], [X(4.5), Y(5.6)], [X(3.9), Y(5.6)]],
    [[X(8.8), Y(0.8)], [X(6.1), Y(0.8)], [X(5.5), Y(5.6)], [X(6.1), Y(5.6)]],
    rect(X(1.0), Y(5.9), X(9.0), Y(6.8)),
    [[X(4.2), Y(6.8)], [X(4.7), Y(6.8)], [X(4.85), Y(9.3)], [X(4.55), Y(9.3)]],
    [[X(5.8), Y(6.8)], [X(5.3), Y(6.8)], [X(5.15), Y(9.3)], [X(5.45), Y(9.3)]]], field);
  return h;
}

// ------------------------------------------------------------------ families (signface.py, same order of ops)
export function wegweiser(font, scheme, lines, right = true, c = null, L = null, pictos = null) {
  const R = RULES.wegweiser; c = c || R.cap; const [fld, txt, bord, tipc] = R.schemes[scheme];
  lines = lines.slice(0, R.maxLines); if (!lines.length) lines = [''];
  const n = lines.length, H = (R.H1 + (n - 1) * R.pitch) * c, b = R.border * c, sx = RULES.font.sxDirection;
  const tw = Math.max(...lines.map((s) => font.advance(s, c, sx)));
  let pw = 0;
  for (const p of pictos || []) pw += (p === 'motorway' || p === 'train' ? c * 1.3 : shieldWidth(font, p[1], 1.25 * c)) + 0.4 * c;
  const hi = H / 2 - b, tipO = R.tipOuter * H;
  const need = b + R.margin * c + tw + pw + R.gapTip * c + hi + (tipO - hi - b);
  const Lp = L || Math.ceil(need / R.quant - 1e-6) * R.quant;
  const F = new Face(Lp, H), m = right ? 1 : -1;
  F.fill([arrowOutline(Lp, H, tipO, right)], bord);
  const xTipIn = Lp / 2 - (tipO - hi - b) - b, xTailIn = -Lp / 2 + b;
  const inner = [[xTailIn, -hi], [xTipIn - hi, -hi], [xTipIn, 0], [xTipIn - hi, hi], [xTailIn, hi]];
  F.fill([inner.map(([x, y]) => [m * x, y])], fld);
  if (tipc !== bord) F.fill([[[xTipIn, 0], [Lp / 2 - tipO, -H / 2], [Lp / 2, 0], [Lp / 2 - tipO, H / 2]].map(([x, y]) => [m * x, y])], tipc);
  const base = -H / 2 + R.base1 * c + (n - 1) * R.pitch * c, xTailTxt = xTailIn + R.margin * c;
  lines.forEach((s, i) => F.text(font, s, m * xTailTxt, base - i * R.pitch * c, c, txt, sx, right ? 'l' : 'r'));
  const w0 = font.advance(lines[0], c, sx) + 0.4 * c; let px = xTailTxt + w0;
  for (const p of pictos || []) {
    const yc = base + 0.5 * c; let w;
    if (p === 'motorway') { w = 1.3 * c; motorwayPicto(F, right ? m * px : -(px + w), yc, w, 'green'); }
    else if (p === 'train') { w = 1.3 * c; trainPicto(F, right ? m * px : -(px + w), yc, w, txt); }
    else { w = shieldWidth(font, p[1], 1.25 * c); shield(F, font, p[0], p[1], right ? m * px : -(px + w), yc, 1.25 * c); }
    px += w + 0.4 * c;
  }
  F.meta = { family: 'wegweiser', scheme, dir: right ? 'R' : 'L', lines, L: Lp, H, tip: tipO };
  return F;
}
function fitText(font, s, cap, width, sx0 = 1.0, sxMin = 0.8) {
  const w = font.advance(s, cap, sx0);
  if (w <= width) return [sx0, w];
  const sx = sx0 * width / w;
  return sx >= sxMin ? [sx, width] : [null, w];
}
export function splitName(s) {
  if (s.trim().includes(' ')) {
    let i = s.lastIndexOf(' ', Math.floor(s.length / 2) + 4 - 1);   // python rfind(' ', 0, n//2 + 4): last index < n//2 + 4
    i = i > 0 ? i : s.indexOf(' ');
    return [s.slice(0, i), s.slice(i + 1)];
  }
  const low = s.toLowerCase();
  for (const suf of ['strasse', 'weg', 'gasse', 'platz', 'rain', 'matte', 'acker']) {
    const k = low.lastIndexOf(suf);
    if (k > 2) return [s.slice(0, k) + '-', s.slice(k)];
  }
  const h = Math.floor(s.length / 2);
  return [s.slice(0, h) + '-', s.slice(h)];
}
export function streetname(font, scheme, name, L = null) {
  const R = RULES.streetname, c = R.cap, [fld, txt, line] = R.schemes[scheme];
  let lines = [name], H = R.H; const s0 = R.sx; let sx = s0;
  if (L == null) for (const Lc of R.classes) if (font.advance(name, c, s0) + 2 * R.margin * c + 2 * R.inset <= Lc) { L = Lc; break; }
  if (L == null) {
    L = R.classes[R.classes.length - 1];
    sx = fitText(font, name, c, L - 2 * R.margin * c - 2 * R.inset, s0, R.sxMin)[0];
    if (sx == null) {
      lines = splitName(name); H = R.H2;
      sx = Math.min(s0, Math.min(...lines.map((s) => fitText(font, s, c, L - 2 * R.margin * c, s0, 0.5)[0] || 0.5)));
    }
  } else sx = fitText(font, name, c, L - 2 * R.margin * c - 2 * R.inset, s0, 0.5)[0] || 0.5;
  const F = new Face(L, H);
  F.fill([rrect(-L / 2, -H / 2, L / 2, H / 2, R.corner)], fld);
  const o = R.inset, w = R.border;
  F.fill(ring(rrect(-L / 2 + o, -H / 2 + o, L / 2 - o, H / 2 - o, Math.max(0, R.corner - o)),
    rrect(-L / 2 + o + w, -H / 2 + o + w, L / 2 - o - w, H / 2 - o - w, Math.max(0, R.corner - o - w))), line);
  const pitch = 1.45 * c, y0 = -c / 2 + (lines.length - 1) * pitch / 2;
  lines.forEach((s, i) => F.text(font, s, 0, y0 - i * pitch, c, txt, sx, 'c'));
  F.meta = { family: 'streetname', scheme, L, H, sx, lines };
  return F;
}
export function business(font, scheme, text, right = true, dot = null, L = null) {
  const R = RULES.business, c = R.cap, H = R.H, [fld, txt, line] = R.schemes[scheme];
  const tip = R.tip * H, d = dot ? R.dot * H : 0, dz = dot ? d + 0.4 * c : 0;
  const avail = (Lc) => Lc - tip - 2 * R.margin * c - dz + Math.min(dz, R.tipUse * tip) - R.inset;
  const s0 = R.sx;
  if (L == null) for (const Lc of R.classes) if (font.advance(text, c, s0) <= avail(Lc)) { L = Lc; break; }
  if (L == null) L = R.classes[R.classes.length - 1];
  const sx = fitText(font, text, c, avail(L), s0, 0.5)[0] || 0.5;
  const F = new Face(L, H), m = right ? 1 : -1;
  F.fill([arrowOutline(L, H, tip, right)], fld);
  const o = R.inset, w = R.border, beta = Math.atan2(H / 2, tip);
  const inner = (off) => {
    const cx = L / 2 - tip - off * Math.tan(beta / 2);
    const pts = [[-L / 2 + off, -H / 2 + off], [cx, -H / 2 + off], [L / 2 - off / Math.sin(beta), 0], [cx, H / 2 - off], [-L / 2 + off, H / 2 - off]].map(([x, y]) => [m * x, y]);
    return right ? pts : pts.reverse();
  };
  F.fill([inner(o), [...inner(o + w)].reverse()], line);
  const xText = -L / 2 + R.inset + R.margin * c;
  if (right) {
    F.text(font, text, xText, -c / 2, c, txt, sx, 'l');
    if (dot) disc(F, xText + font.advance(text, c, sx) + 0.4 * c + d / 2, 0, d / 2, dot);
  } else {
    const xr = L / 2 - R.inset - R.margin * c;
    F.text(font, text, xr, -c / 2, c, txt, sx, 'r');
    if (dot) disc(F, xr - font.advance(text, c, sx) - 0.4 * c - d / 2, 0, d / 2, dot);
  }
  F.meta = { family: 'business', scheme, dir: right ? 'R' : 'L', L, H, sx };
  return F;
}
export function advanceSign(font, scheme, arms, c = null) {
  const R = RULES.advance; c = c || R.cap; const sx = RULES.font.sxDirection;
  const fld = scheme === 'blue' ? 'blue' : 'white', txt = scheme === 'blue' ? 'white' : 'black';
  const stem = R.stem * c, hw = R.head[0] * c, hl = R.head[1] * c, D = 2.6 * c, A = 2.2 * c;
  const blocks = [];
  for (const a of arms) {
    const ang = Math.round(a.angle / 45) * 45, t = ang * Math.PI / 180, ex = A * Math.sin(t), ey = A * Math.cos(t);
    const nl = a.lines.length, bh = c + (nl - 1) * R.pitch * c;
    const bw = Math.max(...a.lines.map((s) => font.advance(s, c, sx))) + (a.shield ? font.advance(a.shield[1], c * 0.72) + 0.9 * c : 0);
    const g = R.textGap * c + hl; let bx0, by0;
    if (Math.abs(ang) < 1) { bx0 = -bw / 2; by0 = ey + g; } else if (ang < 0) { bx0 = ex - g - bw; by0 = ey - bh / 2; } else { bx0 = ex + g; by0 = ey - bh / 2; }
    blocks.push([a, ang, ex, ey, bx0, by0, bw, bh]);
  }
  const xs = [0, ...blocks.map((b) => b[2]), ...blocks.map((b) => b[4]), ...blocks.map((b) => b[4] + b[6])];
  const ys = [-D, ...blocks.map((b) => b[3]), ...blocks.map((b) => b[5]), ...blocks.map((b) => b[5] + b[7])];
  const pad = R.margin * c + R.border * c;
  const x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, y0 = Math.min(...ys) - pad * 0.6, y1 = Math.max(...ys) + pad;
  const W = x1 - x0, H = y1 - y0, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, P = (x, y) => [x - cx, y - cy];
  const F = new Face(W, H);
  F.fill([rrect(-W / 2, -H / 2, W / 2, H / 2, R.corner * c)], scheme === 'blue' ? 'white' : 'black');
  const b = R.border * c;
  F.fill([rrect(-W / 2 + b, -H / 2 + b, W / 2 - b, H / 2 - b, Math.max(0, R.corner * c - b))], fld);
  F.fill([[P(-stem / 2, y0 + b), P(stem / 2, y0 + b), P(stem / 2, 0), P(-stem / 2, 0)]], txt);
  F.fill([Array.from({ length: 16 }, (_, k) => P(stem / 2 * Math.cos(k * Math.PI / 8), stem / 2 * Math.sin(k * Math.PI / 8)))], txt);
  for (const [a, ang, ex, ey, bx0, by0, bw, bh] of blocks) {
    const t = ang * Math.PI / 180, ux = Math.sin(t), uy = Math.cos(t), nx = -uy, ny = ux;
    const sx_ = ex - ux * hl * 0.2, sy_ = ey - uy * hl * 0.2;
    F.fill([[P(nx * stem / 2, ny * stem / 2), P(sx_ + nx * stem / 2, sy_ + ny * stem / 2), P(sx_ - nx * stem / 2, sy_ - ny * stem / 2), P(-nx * stem / 2, -ny * stem / 2)]], txt);
    F.fill([[P(ex + nx * hw / 2, ey + ny * hw / 2), P(ex + ux * hl, ey + uy * hl), P(ex - nx * hw / 2, ey - ny * hw / 2)]], txt);
    let tc = txt;
    if (a.field && a.field !== fld) {
      const fp = R.fieldPad * c;
      F.fill([rrect(...P(bx0 - fp, by0 - fp), ...P(bx0 + bw + fp, by0 + bh + fp), 0.15 * c)], a.field);
      tc = a.field === 'white' ? 'black' : 'white';
    }
    a.lines.forEach((s, i) => { const yb = by0 + bh - c - i * R.pitch * c; F.text(font, s, ...P(bx0, yb), c, tc, sx, 'l'); });
    if (a.shield) shield(F, font, a.shield[0], a.shield[1], P(bx0 + font.advance(a.lines[0], c, sx) + 0.3 * c, 0)[0], P(0, by0 + bh - c / 2)[1], 1.25 * c);
  }
  F.meta = { family: 'advance', scheme, W, H };
  return F;
}
export function ortstafel(font, kind, name, canton = null, end = false) {
  const R = RULES.ortstafel, H = R.H, main = kind === 'main';
  const [fld, txt] = main ? ['blue', 'white'] : ['white', 'black'];
  const rim = main ? R.rimMain : R.rimMinor;
  let lines = [name], c = (main && canton ? R.capMain : R.cap1) * H, sx = R.sx, w = font.advance(name, c, sx);
  const Lmax = 3.0;
  if (w + 2 * R.margin * c + 2 * rim > Lmax) {
    sx = Math.max(R.sxMin, sx * (Lmax - 2 * R.margin * c - 2 * rim) / w); w = font.advance(name, c, sx);
    if (w + 2 * R.margin * c + 2 * rim > Lmax && (name.trim().includes(' ') || name.includes('/'))) {
      lines = name.includes('/') ? [name.slice(0, name.indexOf('/')).trim(), name.slice(name.indexOf('/') + 1).trim()] : splitName(name);
      c = 0.22 * H; sx = R.sx; w = Math.max(...lines.map((l) => font.advance(l, c, sx)));
    }
  } else if (name.includes('/')) {
    lines = [name.slice(0, name.indexOf('/')).trim(), name.slice(name.indexOf('/') + 1).trim()]; c = 0.22 * H; w = Math.max(...lines.map((l) => font.advance(l, c, sx)));
  }
  const L = Math.max(R.Lmin, Math.ceil((w + 2 * R.margin * c + 2 * rim) / R.quant - 1e-6) * R.quant);
  const F = new Face(L, H);
  F.fill([rect(-L / 2, -H / 2, L / 2, H / 2)], main ? 'white' : txt);
  F.fill([rect(-L / 2 + rim, -H / 2 + rim, L / 2 - rim, H / 2 - rim)], fld);
  if (lines.length === 1) {
    const yc = (main && canton ? R.yName : 0.5) * H - H / 2;
    F.text(font, name, 0, yc - c / 2, c, txt, sx, 'c');
  } else {
    const [y1, y2] = main && canton ? [0.66, 0.36] : [0.58, 0.20];
    F.text(font, lines[0], 0, y1 * H - H / 2, c, txt, sx, 'c'); F.text(font, lines[1], 0, y2 * H - H / 2, c, txt, sx, 'c');
  }
  if (main && canton) F.text(font, canton, 0, R.yCanton * H - H / 2, R.capCanton * H, txt, R.sx, 'c');
  // [app] back face (4.28 / 4.30 end of town): the same face with the red diagonal bar (not in signface.py)
  if (end) { const t = 0.06 * H; F.fill([[[-L / 2 + rim, -H / 2 + rim + t], [-L / 2 + rim + t, -H / 2 + rim], [L / 2 - rim, H / 2 - rim - t], [L / 2 - rim - t, H / 2 - rim]]], 'red'); }
  F.meta = { family: 'ortstafel', kind, L, H, sx, lines };
  return F;
}
export function busstopPlate(font, variant, name, line = '', dest = '', operator = 'PostAuto') {
  const R = RULES.busstop, W = R.W, H = R.H, [hb, nb, lb] = R.bands, m = R.margin;
  const F = new Face(W, H);
  F.fill([rect(-W / 2, -H / 2, W / 2, H / 2)], 'pa');
  const yNb0 = H / 2 - hb - nb, yNb1 = H / 2 - hb;
  if (variant === 'blue') {
    F.fill([rect(-W / 2, yNb1, W / 2, H / 2)], 'white');
    F.fill([rect(-W / 2, H / 2 - 0.06, W / 2, H / 2)], 'busblue');
    F.text(font, operator !== 'PostAuto' ? operator : 'Bus', -W / 2 + m, yNb1 + 0.03, R.opCap, 'black', 1.0, 'l');
  } else {
    F.text(font, operator, W / 2 - m, H / 2 - hb / 2 - R.opCap / 2, R.opCap, 'black', 1.0, 'r');
    disc(F, -W / 2 + m + 0.03, H / 2 - hb / 2, 0.026, 'black'); disc(F, -W / 2 + m + 0.03, H / 2 - hb / 2, 0.018, 'pa');
  }
  F.fill([rect(-W / 2, yNb0, W / 2, yNb1)], 'white');
  const c = R.nameCap, sx = fitText(font, name, c, W - 2 * m, 1.0, 0.6)[0] || 0.6;
  F.text(font, name, -W / 2 + m, yNb1 - R.nameTop * nb - c, c, 'black', sx, 'l');
  const yMid = yNb0 - lb / 2;
  F.fill([rect(-W / 2, yMid - R.rule / 2, W / 2, yMid + R.rule / 2)], 'white');
  const sc = R.smallCap, yb = (yNb0 + yMid) / 2 - sc / 2; let x = -W / 2 + m;
  if (line) { F.text(font, line, x, yb, sc, 'black', 1.0, 'l'); x += font.advance(line, sc) + 0.8 * sc; }
  if (dest) F.text(font, dest, x, yb, sc, 'black', 1.0, 'l');
  F.meta = { family: 'busstop', variant };
  return F;
}
// face spec (from the s-file) -> Face
export function layoutFace(font, f) {
  switch (f.fam) {
    case 'wegweiser': return wegweiser(font, f.scheme || 'blue', f.lines || [], f.dir !== 'L', null, f.L || null, f.pictos || null);
    case 'streetname': return streetname(font, f.scheme || 'blue', f.name || '', f.L || null);
    case 'business': return business(font, f.scheme || 'white', f.name || '', f.dir !== 'L', f.dot ?? null, f.L || null);
    case 'advance': return advanceSign(font, f.scheme || 'blue', f.arms || []);
    case 'ortstafel': return ortstafel(font, f.kind || 'minor', f.name || '', f.canton || null, !!f.end);
    case 'busstop': return busstopPlate(font, f.variant || 'pa', f.name || '', f.line || '', f.dest || '', f.op || 'PostAuto');
    default: return null;
  }
}

// ------------------------------------------------------------------ raster: faces -> one canvas atlas (shelf packing)
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
function ppmFor(F) {   // px per metre: SIGN_LAYOUT 160 px/m, raised so the smallest text keeps >= ~22 px cap height (bus stop names)
  let cmin = 1;
  for (const o of F.ops) if (o.t === 'text') cmin = Math.min(cmin, o.cap);
  return Math.min(640, Math.max(160, 22 / cmin));
}
function paintFace(g, font, F, X0, Y0, ppm) {
  const X = (x) => X0 + (x + F.W / 2) * ppm, Y = (y) => Y0 + (F.H / 2 - y) * ppm;
  for (const o of F.ops) {
    g.fillStyle = hex(o.col);
    if (o.t === 'fill') {
      g.beginPath();
      for (const p of o.paths) { p.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.closePath(); }
      g.fill('nonzero');
    } else {   // signraster.Font.outline: glyph by glyph at the hmtx pen position (no kerning / ligatures)
      const k = o.cap / font.capH, W = font.advance(o.s, o.cap, o.sx), ox = o.align === 'c' ? -W / 2 : o.align === 'r' ? -W : 0;
      g.font = `${font.upm * k * ppm}px ${font.family}`;
      let pen = 0;
      for (const ch of o.s) {
        g.save(); g.translate(X(o.x + ox + pen), Y(o.y)); g.scale(o.sx, 1); g.fillText(ch, 0, 0); g.restore();
        pen += font.adv[font.glyph(ch)] * k * o.sx;
      }
    }
  }
}
export function buildAtlas(font, faces) {
  const PAD = 4, cells = []; let AW = 1024;
  const sized = faces.map((F, i) => { const ppm = ppmFor(F); return { F, i, ppm, w: Math.ceil(F.W * ppm) + 2 * PAD, h: Math.ceil(F.H * ppm) + 2 * PAD }; });
  for (const s of sized) AW = Math.max(AW, s.w);
  { let area = 0; for (const s of sized) area += s.w * s.h; while (AW < 8192 && area * 1.25 / AW > 8192) AW *= 2; }   // city squares: wider, never taller than the graphics card allows
  const order = [...sized].sort((a, b) => b.h - a.h);
  let x = 0, y = 0, rowH = 0;
  for (const s of order) { if (x + s.w > AW) { x = 0; y += rowH; rowH = 0; } s.x = x; s.y = y; x += s.w; rowH = Math.max(rowH, s.h); }
  let AH = 1; while (AH < y + rowH) AH *= 2;
  AW = 1 << Math.ceil(Math.log2(AW));
  const cv = document.createElement('canvas'); cv.width = AW; cv.height = AH;
  const g = cv.getContext('2d'); g.fontKerning = 'none'; g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  for (const s of sized) {
    // padding: the cell rectangle in the first fill's colour (the plate outline / rim), so filtering never pulls in other cells
    g.fillStyle = hex(s.F.ops[0]?.col ?? 0xffffff); g.fillRect(s.x, s.y, s.w, s.h);
    paintFace(g, font, s.F, s.x + PAD, s.y + PAD, s.ppm);
    // texel rect of the face (u right, v up as the texture is flipped on upload)
    cells[s.i] = { u0: (s.x + PAD) / AW, u1: (s.x + s.w - PAD) / AW, v0: 1 - (s.y + s.h - PAD) / AH, v1: 1 - (s.y + PAD) / AH };
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.anisotropy = 4;
  return { tex, cells, canvas: cv, bytes: AW * AH * 4 * 4 / 3 };
}

// ------------------------------------------------------------------ kit part deformation: streetfurniture.axisMap (STREET_CONTRACT)
// one placed part -> pushes into the accumulators. pl = { part, L?, H?, W?, Hf? (face height for advance), dy, df, ds, dyaw }, cell = atlas cell or null
const BUSPLATE = { s: [-0.69, -0.05], h: [2.25, 2.75], f: 0.0165 };   // [roads r6] 4 mm in front of the kit plate (+-0.0125)   // bus_stop plate (attach.name band -> 0.64 x 0.50 plate), both faces
export function addPart(A, K, pl, cell, M) {
  if (pl.part === '_busplate') {
    if (!cell) return false;
    for (const sg of [1, -1]) {
      const f = sg * BUSPLATE.f, quad = [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]];
      for (const [u, v] of sg > 0 ? quad : quad.map(([u, v]) => [u, v]).reverse()) {
        const s = BUSPLATE.s[0] + (BUSPLATE.s[1] - BUSPLATE.s[0]) * u, h = BUSPLATE.h[0] + (BUSPLATE.h[1] - BUSPLATE.h[0]) * v, z = -s;
        A.P.push(M.x + f * M.c + z * M.s, M.y + h, M.z - f * M.s + z * M.c);
        A.N.push(sg * M.c, 0, -sg * M.s); A.C.push(1, 1, 1); A.AO.push(1);
        const uu = sg > 0 ? u : 1 - u;
        A.UV.push(cell.u0 + (cell.u1 - cell.u0) * uu, cell.v0 + (cell.v1 - cell.v0) * v); A.F.push(1);
      }
    }
    return true;
  }
  const P = K.spec.parts[pl.part]; if (!P) return false;
  const nodes = [...K.G.keys()].filter((k) => k.startsWith(pl.part + '.')); if (!nodes.length) return false;
  const par = (ax) => (ax && ax.param ? pl[ax.param] : null);
  const ms = axisMap(P.s, par(P.s)), mh = axisMap(P.h, par(P.h)), mf = axisMap(P.f, par(P.f));
  const face = P.attach && P.attach.face;
  let mhF = mh;
  if (pl.part.startsWith('advance_') && face && pl.Hf) {   // [app] advance signs: the face height follows the layout too (bottom edge stays at 1.0 m)
    const k = pl.Hf / (face.rect[3] - face.rect[1]), h0 = face.rect[1]; mhF = (h) => (h > h0 ? h0 + (h - h0) * k : h);
  }
  let r = null;
  if (face) { const a = ms(face.rect[0]), b = ms(face.rect[2]); r = [Math.min(a, b), mhF(face.rect[1]), Math.max(a, b), mhF(face.rect[3])]; }
  const cy = Math.cos(pl.dyaw || 0), sy = Math.sin(pl.dyaw || 0);
  // [r7, Alain "the arrow in the village was way too large"] direction arms are modelled at the out-of-town size (cap 0.20 m,
  // 0.36 m plate); local / village signage (SSV 4.33 white, 4.31 local) uses ~0.14 m caps: the arm is drawn at 72 % about its
  // post clamp (height and length), the face texture follows unchanged
  const SC = pl.part.startsWith('wegweiser_') ? (pl.part.includes('_blue_') ? 0.85 : 0.72) : 1;
  for (const nn of nodes) for (const pr of K.G.get(nn)) {
    const cnt = pr.I ? pr.I.length : pr.P.length / 3, isFace = pr.mat === 'face', col = K.col[pr.mat] || [0.5, 0.5, 0.5];
    for (let k = 0; k < cnt; k++) {
      const v = pr.I ? pr.I[k] : k;
      const f = mf(pr.P[3 * v]) + (pl.df || 0), h = mhF(pr.P[3 * v + 1]), s = ms(-pr.P[3 * v + 2]) + (pl.ds || 0);
      const x = f, z = -s * SC;   // back to glTF axes
      const px = x * cy + z * sy, pz = -x * sy + z * cy;
      const nx0 = pr.N ? pr.N[3 * v] : 0, ny0 = pr.N ? pr.N[3 * v + 1] : 1, nz0 = pr.N ? pr.N[3 * v + 2] : 0;
      // item placement (yaw about y, then translate)
      A.P.push(M.x + px * M.c + pz * M.s, M.y + h * SC + (pl.dy || 0), M.z - px * M.s + pz * M.c);
      const nx = nx0 * cy + nz0 * sy, nz = -nx0 * sy + nz0 * cy;
      A.N.push(nx * M.c + nz * M.s, ny0, -nx * M.s + nz * M.c);
      A.C.push(...col); A.AO.push(pr.C ? pr.C.a[pr.C.nc * v] : 1);
      if (isFace && r && cell) {
        let u = (s - (pl.ds || 0) - r[0]) / (r[2] - r[0]), vv = (h - r[1]) / (r[3] - r[1]);
        const back = nx0 < 0;
        const c2 = back && cell.back ? cell.back : cell;
        if (back) u = 1 - u;
        u = Math.min(1, Math.max(0, u)); vv = Math.min(1, Math.max(0, vv));
        A.UV.push(c2.u0 + (c2.u1 - c2.u0) * u, c2.v0 + (c2.v1 - c2.v0) * vv); A.F.push(1);
      } else { A.UV.push(0, 0); A.F.push(isFace ? 2 : 0); }
    }
  }
  return true;
}
export function accGeometry(A) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(A.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(A.N, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(A.C, 3)); g.setAttribute('aAO', new THREE.Float32BufferAttribute(A.AO, 1));
  g.setAttribute('aUV', new THREE.Float32BufferAttribute(A.UV, 2)); g.setAttribute('aFace', new THREE.Float32BufferAttribute(A.F, 1));
  g.computeBoundingSphere();
  return g;
}

// ------------------------------------------------------------------ street-name colour per municipality (STREET_CONTRACT v2)
// h = hash32(bfs) / 2^32 (hash32 = FNV-1a over the decimal BFS number): < 0.6 blue, < 0.8 brown, else white;
// data/kit/street/name_styles.json {"styles": {"<bfs>": "blue|brown|white"}} wins (Alain edits it by hand)
export function hash32(str) { let h = 0x811c9dc5; for (const ch of String(str)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h >>> 0; }
export function nameScheme(bfs, styles) {
  const o = styles && styles[String(bfs)]; if (o) return o;
  const h = hash32(bfs) / 4294967296; return h < 0.6 ? 'blue' : h < 0.8 ? 'brown' : 'white';
}

// ------------------------------------------------------------------ per-tile build
// signs: s-file 'ts' list: { x, y, yaw, p: [ { part, dy, df?, ds?, dyaw?, H?, face?: {fam, ...} } ] } (tile-local metres, y north)
// The atlas is laid out and painted ONCE in the constructor; build(height) (re)makes only the merged geometry (heights
// change while the terrain refines), dispose() frees both.
export class TileSigns {
  constructor(font, K, signs, origin, material, styles) {
    this.K = K; this.origin = origin; this.faces = 0; this.PL = [];
    const faces = [];
    for (const it of signs) for (const p0 of it.p) {
      const p = { ...p0 }; let fi = -1, bi = -1;
      if (p.face) {
        const fc = { ...p.face };
        if (fc.fam === 'streetname' && !fc.scheme) { fc.scheme = nameScheme(fc.bfs, styles); p.part = 'streetname_' + fc.scheme; }
        const F = layoutFace(font, fc);
        if (F) {
          fi = faces.length; faces.push(F);
          if (fc.fam === 'ortstafel') { bi = faces.length; faces.push(layoutFace(font, { ...fc, end: true })); }
          if (F.meta.L && p.L == null) p.L = F.meta.L;
          if (F.meta.family === 'advance') { p.W = F.W; p.Hf = F.H; }
        }
      }
      this.PL.push([it, p, fi, bi]);
    }
    this.at = faces.length ? buildAtlas(font, faces) : null; this.faces = faces.length;
    this.mat = material(this.at ? this.at.tex : null); this.mesh = null; this.bytes = this.at ? this.at.bytes : 0;
  }
  build(height) {
    const A = { P: [], N: [], C: [], AO: [], UV: [], F: [] }, at = this.at, o = this.origin;
    for (const [it, p, fi, bi] of this.PL) {
      const wx = o.x + it.x, wz = o.z - it.y, y = height(wx, wz);
      const M = { x: wx, y: y ?? (it.z || 0), z: wz, c: Math.cos(it.yaw), s: Math.sin(it.yaw) };
      let cell = fi >= 0 ? at.cells[fi] : null;
      if (cell && bi >= 0) cell = { ...cell, back: at.cells[bi] };
      addPart(A, this.K, p, cell, M);
    }
    if (this.mesh) { this.mesh.geometry.dispose(); this.mesh.geometry = A.P.length ? accGeometry(A) : new THREE.BufferGeometry(); return this.mesh; }
    if (!A.P.length) return null;
    this.mesh = new THREE.Mesh(accGeometry(A), this.mat); this.mesh.renderOrder = 3; this.mesh.name = 'tileSigns';
    return this.mesh;
  }
  dispose() { if (this.mesh) { this.mesh.geometry.dispose(); this.mesh.removeFromParent(); } this.mat.dispose(); if (this.at) this.at.tex.dispose(); this.mesh = null; }
}
