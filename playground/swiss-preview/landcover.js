// Per-tile land-cover class raster for the stylised ground. Everything is data: LWB agricultural parcels (geodienste.ch,
// prebuilt per 1 km tile by tools/fields_build.py), swisstopo base vector tiles (buildings, landuse, roads, scrub,
// wetland) and the swisstopo relief vector tiles (scree). Rasterised without antialiasing into an RGBA8 DataTexture:
//   R class id (C below)   G per-parcel seed   B per-parcel row angle (0..255 = 0..pi)   A 255
// terrain.js samples it with NEAREST filtering in the tile's mercator uv (row 0 = north edge).
import { lv95ToWgs, mercX, mercY } from './geo.js?v=c1227c';
import { decodeMVT } from './mvt.js';
import { MAP, HAS, covered, coverReady, mapFetch } from './datahost.js?v=c1227c';

export const C = {
  NONE: 0, HAY: 1, HAY_EXT: 2, PASTURE: 3, ALP: 4, MAIZE: 5, CEREAL: 6, POTATO: 7, BEET: 8, ARABLE: 9, VEG: 10,
  ORCHARD: 11, VINE: 12, FALLOW: 13, LITTER: 14, HEDGE: 15, OTHER: 16,
  SCRUB: 21, WET: 22, PARK: 23, GARDEN: 24, SCREE: 25, SEALED: 26,
  BUILDING: 30, ROAD: 31, TRACK: 32, PATH: 33, RAIL: 34,
};
// Grassland patchwork (look-lock agent): every LWB parcel gets one uniform state from its seed, shared by the terrain
// shader (GLSL copy in terrain.js) and the 3D grass (meadowlife.js), so blades and ground carry the same colour.
// state: 0 mown, 1 regrowth, 2 tall/flowering, 3 pasture, 4 alpine pasture, 5 lawn, 6 natural meadow, 7 wet/litter
export const PARCEL_COL = [   // linear albedo
  [0.21, 0.22, 0.075], [0.15, 0.20, 0.055], [0.105, 0.145, 0.055], [0.16, 0.19, 0.06],   // ref: sunlit meadow sRGB ~120/128/70
  [0.14, 0.17, 0.06], [0.12, 0.185, 0.05], [0.125, 0.165, 0.055], [0.16, 0.16, 0.075],
];
export const PARCEL_H = [0.35, 0.8, 2.0, 0.7, 0.5, 0.45, 1.1, 1.8];   // relative blade height
export const st8 = (s) => { const v = (s / 255) * 7.13 + 0.17; return v - Math.floor(v); };
export function parcelState(c, s, alt) {
  const u = st8(s);
  switch (c) {
    case C.HAY: return u < 0.34 ? (alt > 1600 ? 1 : 0) : u < 0.66 ? 1 : 2;   // no fresh-mown pale parcels on alpine slopes (valley1500)
    case C.ORCHARD: case C.OTHER: return u < 0.5 ? 1 : 2;
    case C.HAY_EXT: case C.FALLOW: return 2;
    case C.PASTURE: return 3;
    case C.ALP: return 4;
    case C.PARK: case C.GARDEN: return 5;
    case C.LITTER: case C.WET: return 7;
    default: return alt > 1800 ? 4 : 6;
  }
}
// value jitter per parcel (+-8 %), same as the shader
export const parcelJit = (s) => { const v = (s / 255) * 13.7; return 0.92 + 0.16 * (v - Math.floor(v)); };
const FIELDS = MAP + 'fields/';
const RELIEF = (z, x, y) => `https://vectortiles${(x + y) % 5}.geo.admin.ch/tiles/ch.swisstopo.relief.vt/v1.0.0/${z}/${x}/${y}.pbf`;
const BLOCK = 1000;   // swisstopo 1 km tiles, as written by tools/fields_build.py

// ---------- LWB parcel blocks ----------
const blocks = new Map();
function loadBlock(E, N) {
  const k = `${E / 1000}_${N / 1000}`;
  const had = blocks.get(k); if (had !== undefined) { blocks.delete(k); blocks.set(k, had); return had; }   // last used = last in the map
  const p = coverReady.then(() => covered(E / 1000, N / 1000, HAS.fields) ? mapFetch(FIELDS + k + '.bin').then((r) => r.arrayBuffer()).then((b) => parseBlock(b, E, N)) : null).catch(() => null);
  blocks.set(k, p); if (blocks.size > 40) blocks.delete(blocks.keys().next().value); return p;   // [memory] without a limit every helper kept every block of a flight
}
// -> { polys: [{ cls, seed, ang, rings: [Float64Array mercator x,y,...], bb: [x0,y0,x1,y1] }], trees: Float64Array mercator }
function parseBlock(buf, E, N) {
  const dv = new DataView(buf); let p = 4;
  const np = dv.getUint32(p, true), nt = dv.getUint32(p + 4, true); p += 8;
  const polys = [];
  const toM = (dx, dy, out, i) => { const g = lv95ToWgs(E + dx / 10, N + dy / 10); out[i] = mercX(g.lon); out[i + 1] = mercY(g.lat); };
  for (let i = 0; i < np; i++) {
    const cls = dv.getUint8(p), seed = dv.getUint8(p + 1), nr = dv.getUint16(p + 2, true); p += 4;
    const rings = []; let x0 = 9, y0 = 9, x1 = -9, y1 = -9;
    for (let r = 0; r < nr; r++) {
      const n = dv.getUint16(p, true); p += 2;
      const a = new Float64Array(2 * n);
      for (let j = 0; j < n; j++) { toM(dv.getUint16(p, true), dv.getUint16(p + 2, true), a, 2 * j); p += 4; }
      for (let j = 0; j < a.length; j += 2) { x0 = Math.min(x0, a[j]); x1 = Math.max(x1, a[j]); y0 = Math.min(y0, a[j + 1]); y1 = Math.max(y1, a[j + 1]); }
      rings.push(a);
    }
    // row direction: the parcel's principal (long) axis from the second moments of its outline (length-weighted edge
    // midpoints); the longest single edge picked short diagonal sides on irregular parcels (contour-like stripes)
    let ang = 0; { const o = rings[0]; let sw = 0, mx = 0, my = 0, sxx = 0, syy = 0, sxy = 0; const P = [];
      for (let j = 0; j < o.length; j += 2) { const k = (j + 2) % o.length, w = Math.hypot(o[k] - o[j], o[k + 1] - o[j + 1]); P.push([(o[k] + o[j]) / 2, (o[k + 1] + o[j + 1]) / 2, w]); sw += w; mx += w * (o[k] + o[j]) / 2; my += w * (o[k + 1] + o[j + 1]) / 2; }
      mx /= sw || 1; my /= sw || 1;
      for (const [x, y, w] of P) { sxx += w * (x - mx) * (x - mx); syy += w * (y - my) * (y - my); sxy += w * (x - mx) * (y - my); }
      ang = 0.5 * Math.atan2(2 * sxy, sxx - syy); }
    ang = ((ang % Math.PI) + Math.PI) % Math.PI;
    polys.push({ cls, seed, ang: Math.round(ang / Math.PI * 255), rings, bb: [x0, y0, x1, y1] });
  }
  const trees = new Float64Array(2 * nt);
  for (let i = 0; i < nt; i++) { toM(dv.getUint16(p, true), dv.getUint16(p + 2, true), trees, 2 * i); p += 4; }
  return { polys, trees };
}

// ---------- relief (scree) vector tiles ----------
const reliefCache = new Map();
function getRelief(z, x, y) {
  const k = `${z}/${x}/${y}`;
  if (reliefCache.has(k)) return reliefCache.get(k);
  const p = fetch(RELIEF(z, x, y)).then((r) => r.ok ? r.arrayBuffer() : null).then((b) => b ? decodeMVT(b, new Set(['scree'])) : {}).catch(() => ({}));
  reliefCache.set(k, p);
  if (reliefCache.size > 80) reliefCache.delete(reliefCache.keys().next().value);
  return p;
}

// ---------- rasteriser (even-odd scanline fill, pixel centres, no antialiasing) ----------
class Raster {
  constructor(W, H) { this.W = W; this.H = H; this.d = new Uint8Array(W * H * 4); this.xs = new Float64Array(4096); }
  // rings: arrays of pixel coords [x,y,...]
  fill(rings, r, g, b) {
    const { W, H, d } = this;
    let y0 = Infinity, y1 = -Infinity;
    for (const R of rings) for (let i = 1; i < R.length; i += 2) { if (R[i] < y0) y0 = R[i]; if (R[i] > y1) y1 = R[i]; }
    const ya = Math.max(0, Math.ceil(y0 - 0.5)), yb = Math.min(H - 1, Math.floor(y1 - 0.5));
    let xs = this.xs;
    for (let y = ya; y <= yb; y++) {
      const yc = y + 0.5; let n = 0;
      for (const R of rings) {
        const L = R.length;
        for (let i = 0; i < L; i += 2) {
          const j = (i + 2) % L, ay = R[i + 1], by = R[j + 1];
          if ((ay <= yc) !== (by <= yc)) {
            if (n >= xs.length) { const t = new Float64Array(xs.length * 2); t.set(xs); xs = this.xs = t; }
            xs[n++] = R[i] + (yc - ay) / (by - ay) * (R[j] - R[i]);
          }
        }
      }
      if (n < 2) continue;
      const s = xs.subarray(0, n).sort();
      for (let k = 0; k + 1 < n; k += 2) {
        const xa = Math.max(0, Math.ceil(s[k] - 0.5)), xb = Math.min(W - 1, Math.floor(s[k + 1] - 0.5));
        for (let x = xa, o = (y * W + xa) * 4; x <= xb; x++, o += 4) { d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 255; }
      }
    }
  }
  // thick polyline: one quad per segment plus a square-ish joint (w in pixels, x/y scales may differ)
  line(pts, wx, wy, r, g, b) {
    for (let i = 0; i + 3 < pts.length; i += 2) {
      const ax = pts[i], ay = pts[i + 1], bx = pts[i + 2], by = pts[i + 3];
      let dx = bx - ax, dy = by - ay; const L = Math.hypot(dx / wx, dy / wy) || 1;
      const nx = -dy / wy / L * wx * 0.5, ny = dx / wx / L * wy * 0.5;   // half-width normal in pixels
      this.fill([[ax + nx, ay + ny, bx + nx, by + ny, bx - nx, by - ny, ax - nx, ay - ny]], r, g, b);
    }
    for (let i = 0; i < pts.length; i += 2) {
      const x = pts[i], y = pts[i + 1], hx = wx * 0.5, hy = wy * 0.5;
      this.fill([[x - hx * 0.7, y - hy, x + hx * 0.7, y - hy, x + hx, y - hy * 0.7, x + hx, y + hy * 0.7, x + hx * 0.7, y + hy, x - hx * 0.7, y + hy, x - hx, y + hy * 0.7, x - hx, y - hy * 0.7]], r, g, b);
    }
  }
}

const ROADW = { motorway: 14, trunk: 11, primary: 8.5, secondary: 7, tertiary: 6, minor: 4.5, service: 3.5, track: 2.8, path: 1.4, footway: 1.6, rail: 4.2, transit: 3.5 };
const LANDUSE = { residential: C.GARDEN, park: C.PARK, recreation: C.PARK, pitch: C.PARK, sports: C.PARK, cemetery: C.PARK, school: C.GARDEN, college: C.GARDEN,
  camp_site: C.PARK, caravan_site: C.SEALED, parking: C.SEALED, zoo: C.PARK, swimming_pool: C.SEALED, industrial: C.SEALED, commercial: C.SEALED };
const URB = !(typeof self !== 'undefined' && new URLSearchParams(self.location.search).get('urb') === '0');
const hash8 = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return (h ^ (h >>> 16)) & 255; };

/**
 * Build the class raster for one terrain tile.
 * win = { mx0, mx1, my0, my1 } mercator window; lv = { E0, E1, N0, N1 } LV95 bbox; mvt = [{ d, tx, ty, s }] decoded base tiles
 * (s = 2^zoom), maxH = tile max height. Returns { data, W, H, trees }; runs in the tile worker (tilebuild.js), terrain.js makes the texture.
 */
export async function buildLandcover(n, win, lv, mvt, opts) {
  const { mx0, mx1, my0, my1 } = win;
  const W = n.z >= 16 ? 512 : n.z >= 15 ? 256 : 512, H = Math.max(16, Math.round(W * (my1 - my0) / (mx1 - mx0)));
  const sx = W / (mx1 - mx0), sy = H / (my1 - my0);
  const R = new Raster(W, H);
  const mpp = n.size / W;   // metres per pixel (x)
  const mppy = (n.box.max.z - n.box.min.z) / H;
  // jobs: LWB blocks + relief tiles (scree only exists in the mountains)
  const bj = [];
  if (n.z >= 13) for (let E = Math.floor(lv.E0 / BLOCK) * BLOCK; E < lv.E1; E += BLOCK) for (let N = Math.floor(lv.N0 / BLOCK) * BLOCK; N < lv.N1; N += BLOCK) bj.push(loadBlock(E, N));
  const rj = [];
  if (n.maxH > 1500 && n.z >= 12) {
    const Zr = Math.min(14, n.z + 1), s = 2 ** Zr;
    for (let tx = Math.floor(mx0 * s); tx < mx1 * s; tx++) for (let ty = Math.floor(my0 * s); ty < my1 * s; ty++) rj.push(getRelief(Zr, tx, ty).then((d) => ({ d, tx, ty, s })));
  }
  const [bl, rl] = await Promise.all([Promise.all(bj), Promise.all(rj)]);

  const ringPx = (f, tx, ty, s) => f.rings.map((r) => {
    const k = 1 / f.extent, a = new Float64Array(r.length);
    for (let i = 0; i < r.length; i += 2) { a[i] = ((tx + r[i] * k) / s - mx0) * sx; a[i + 1] = ((ty + r[i + 1] * k) / s - my0) * sy; }
    return a;
  });
  // MVT polygon rings in the right winding are outer/inner already; even-odd fill handles holes. Group by feature.
  const paintPolys = (layer, pick) => {
    for (const { d, tx, ty, s } of mvt) for (const f of d[layer] || []) {
      if (f.type !== 3) continue;
      const v = pick(f); if (v == null) continue;
      R.fill(ringPx(f, tx, ty, s), v, hash8(tx * 977 + f.rings[0][0], ty * 131 + f.rings[0][1]), 0);
    }
  };
  // 1. settlement landuse (gardens) and scree
  paintPolys('landuse', (f) => LANDUSE[f.props.class] === C.GARDEN ? C.GARDEN : null);
  for (const { d, tx, ty, s } of rl) for (const f of d.scree || []) if (f.type === 3) R.fill(ringPx(f, tx, ty, s), C.SCREE, 0, Math.min(255, (f.props.weight || 1) * 17));
  // 2. wetland / scrub from the base map
  paintPolys('landcover', (f) => f.props.class === 'wetland' ? C.WET : (f.props.subclass === 'scrub' || f.props.subclass === 'woody_plant') ? C.SCRUB : null);
  // 3. agricultural parcels
  const trees = [];
  for (const b of bl) if (b) {
    for (const P of b.polys) {
      if (P.bb[2] < mx0 || P.bb[0] > mx1 || P.bb[3] < my0 || P.bb[1] > my1) continue;
      R.fill(P.rings.map((r) => { const a = new Float64Array(r.length); for (let i = 0; i < r.length; i += 2) { a[i] = (r[i] - mx0) * sx; a[i + 1] = (r[i + 1] - my0) * sy; } return a; }), P.cls, P.seed, P.ang);
    }
    for (let i = 0; i < b.trees.length; i += 2) if (b.trees[i] >= mx0 && b.trees[i] < mx1 && b.trees[i + 1] >= my0 && b.trees[i + 1] < my1) trees.push(b.trees[i], b.trees[i + 1]);
  }
  // 4. parks, pitches, parking, platforms
  paintPolys('landuse', (f) => { const c = LANDUSE[f.props.class]; return c && c !== C.GARDEN ? c : null; });
  paintPolys('landcover', (f) => f.props.class === 'grass' ? C.PARK : null);
  paintPolys('construct', (f) => f.props.class === 'platform' ? C.SEALED : null);
  // 4b. town ground: where buildings cover more than 40 % of the area within about 25 m and more than 27 % within 80 m, the space between them is paved
  if (n.z >= 13 && URB) {
    const B = new Raster(W, H); let any = 0;
    for (const { d, tx, ty, s } of mvt) for (const f of d.building || []) if (f.type === 3 && f.props.class !== 'underground') { B.fill(ringPx(f, tx, ty, s), 1, 0, 0); any++; }
    if (any > 20) {
      const rx = Math.max(1, Math.round(25 / mpp)), ry = Math.max(1, Math.round(25 / mppy)), S = new Int32Array((W + 1) * (H + 1));
      for (let y = 0, o = 0; y < H; y++) { let q = 0; for (let x = 0; x < W; x++, o += 4) { q += B.d[o]; S[(y + 1) * (W + 1) + x + 1] = S[y * (W + 1) + x + 1] + q; } }
      const cov = (x, y, a, b) => { const x0 = Math.max(0, x - a), x1 = Math.min(W, x + a + 1), y0 = Math.max(0, y - b), y1 = Math.min(H, y + b + 1), p = y0 * (W + 1), q = y1 * (W + 1); return (S[q + x1] - S[p + x1] - S[q + x0] + S[p + x0]) / ((x1 - x0) * (y1 - y0)); };
      for (let y = 0, o = 0; y < H; y++) {
        for (let x = 0; x < W; x++, o += 4) { const c = R.d[o]; if (c !== C.NONE && c !== C.GARDEN) continue; 
          if (cov(x, y, rx, ry) > 0.4 && cov(x, y, Math.round(rx * 3.2), Math.round(ry * 3.2)) > 0.27) { R.d[o] = C.SEALED; R.d[o + 1] = 0; R.d[o + 2] = 0; R.d[o + 3] = 255; } } }
    }
  }
  // 5. roads, tracks, paths, rail (tunnels and bridges skipped); widths in metres
  if (n.z >= 13) {
    const order = (c) => c === 'path' || c === 'footway' ? 0 : c === 'track' ? 1 : c === 'rail' || c === 'transit' ? 2 : 3;
    const lines = [];
    for (const { d, tx, ty, s } of mvt) for (const f of d.transportation || []) {
      if (f.type !== 2 || f.props.brunnel === 'tunnel' || f.props.brunnel === 'bridge') continue;   // bridges are built (streets.js, landmarks): nothing painted on the ground under them
      const c = f.props.class, w = ROADW[c]; if (!w) continue;
      lines.push({ f, tx, ty, s, c, w, o: order(c) });
    }
    lines.sort((a, b) => a.o - b.o);
    for (const { f, tx, ty, s, c, w } of lines) {
      const cls = c === 'path' || c === 'footway' ? C.PATH : c === 'track' ? C.TRACK : c === 'rail' || c === 'transit' ? C.RAIL : C.ROAD;
      const ww = Math.max(w / mpp, 1.0), wh = Math.max(w / mppy, 1.0);
      if (cls === C.PATH && ww < 0.6) continue;
      for (const r of ringPx(f, tx, ty, s)) R.line(r, ww, wh, cls, 0, 0);
    }
    // 6. building footprints, grown by ~0.8 m so no roof photo or yard edge peeks out under the walls
    for (const { d, tx, ty, s } of mvt) for (const f of (opts?.bld && d.building) || []) {
      if (f.type !== 3 || f.props.class === 'underground') continue;
      const rings = ringPx(f, tx, ty, s);
      R.fill(rings, C.BUILDING, 0, 0);
      for (const r of rings) R.line(r, Math.max(1, 1.0 / mpp), Math.max(1, 1.0 / mppy), C.BUILDING, 0, 0);   // ~0.5 m each side
    }
  }
  // 7. islands between the lanes, edges of squares, the ground beside tram stops: grass enclosed by streets and houses in a town is paved
  if (n.z >= 14 && URB) {
    const S = new Int32Array((W + 1) * (H + 1)), d = R.d; for (let y = 0, o = 0; y < H; y++) { let q = 0; for (let x = 0; x < W; x++, o += 4) { const c = d[o]; if (c === C.ROAD || c === C.BUILDING || c === C.SEALED || c === C.RAIL) q++; S[(y + 1) * (W + 1) + x + 1] = S[y * (W + 1) + x + 1] + q; } }
    const share = (x, y, m) => { const a = Math.max(1, Math.round(m / mpp)), b = Math.max(1, Math.round(m / mppy)), x0 = Math.max(0, x - a), x1 = Math.min(W, x + a + 1), y0 = Math.max(0, y - b), y1 = Math.min(H, y + b + 1), p = y0 * (W + 1), q = y1 * (W + 1); return (S[q + x1] - S[p + x1] - S[q + x0] + S[p + x0]) / ((x1 - x0) * (y1 - y0)); };
    for (let y = 0, o = 0; y < H; y++) for (let x = 0; x < W; x++, o += 4) { const c = d[o]; if (c !== C.NONE && c !== C.GARDEN) continue; if (c === C.NONE && n.maxH > 900 && share(x, y, 36) > 0.1) { d[o] = C.GARDEN; d[o + 1] = hash8(x >> 4, y >> 4); d[o + 3] = 255; continue; }   // mountain villages: lawns between the houses, not the rubble of the heights
      const k = share(x, y, 13); if (k > 0.42 && share(x, y, 75) > 0.36) { d[o] = C.SEALED; d[o + 1] = 0; d[o + 2] = 0; d[o + 3] = 255; } }
  }
  return { trees, W, H, data: R.d };
}
