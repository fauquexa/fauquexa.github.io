// Builds one terrain tile completely (download, mesh, normals, colour hint, water / forest mask, relief, land-cover
// classes, height lookup grid) from plain data to plain typed arrays. No three.js and no DOM, so it runs in tileworker.js;
// terrain.js also calls it directly where workers are missing. The main thread only uploads the result.
import { wgsToLV95, lv95ToWgs, E0, N0, mercX, mercY } from './geo.js?v=c1226y';
import { decodeMVT } from './mvt.js';
import { MAP, HAS, covered, coverReady, mapFetch } from './datahost.js?v=c1226y';
import { netsFor, refine, shape } from './roadline.js?v=c1226y';
import { pack, bc7, bc5x2, rg2 } from './texpack.js?v=17';
import { buildLandcover } from './landcover.js?v=18';

const TERRAIN = 'https://3d.geo.admin.ch/ch.swisstopo.terrain.3d/v1/20250101/';
const TVER = '?v=1.43646.0';
const WMTS = (z, x, y) => `https://wmts.geo.admin.ch/1.0.0/ch.swisstopo.swissimage/default/current/3857/${z}/${x}/${y}.jpeg`;
const MVT = (z, x, y) => `https://vectortiles${(x + y) % 5}.geo.admin.ch/tiles/ch.swisstopo.base.vt/v1.0.0/${z}/${x}/${y}.pbf`;
const REL_M = 1.6;   // relief canvas metres per pixel (2 m source)
const mvtCache = new Map(), mvtPending = new Map();
// R channel of terrain.js noiseTex(): the ground swells use the shader's value noise
let _nz = null;
function noise() {
  if (_nz) return _nz; const N = 256, d = _nz = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) { let h = Math.imul(i ^ 0x9E3779B9, 0x85EBCA6B); h ^= h >>> 13; h = Math.imul(h, 0xC2B2AE35); h ^= h >>> 16; d[4 * i] = h & 255; }
  return d;
}

// ---------- quantized-mesh decoding ----------
function zz(a) { let v = 0; for (let i = 0; i < a.length; i++) { const d = a[i]; v += (d >> 1) ^ -(d & 1); a[i] = v; } return a; }
function hwm(idx) { let h = 0; for (let i = 0; i < idx.length; i++) { const c = idx[i]; idx[i] = h - c; if (c === 0) h++; } return idx; }
function octDecode(x, y, out) {
  let fx = x / 255 * 2 - 1, fy = y / 255 * 2 - 1, fz = 1 - Math.abs(fx) - Math.abs(fy);
  if (fz < 0) { const ox = fx; fx = (1 - Math.abs(fy)) * Math.sign(ox || 1); fy = (1 - Math.abs(ox)) * Math.sign(fy || 1); }
  const l = Math.hypot(fx, fy, fz); out[0] = fx / l; out[1] = fy / l; out[2] = fz / l; return out;
}
export function decodeQM(buf) {
  const dv = new DataView(buf); let p = 88;
  const minH = dv.getFloat32(24, true), maxH = dv.getFloat32(28, true);
  const n = dv.getUint32(p, true); p += 4;
  const uvh = new Uint16Array(buf.slice(p, p + 6 * n)); p += 6 * n;
  const u = zz(new Int32Array(uvh.subarray(0, n))), v = zz(new Int32Array(uvh.subarray(n, 2 * n))), hq = zz(new Int32Array(uvh.subarray(2 * n)));
  const big = n > 65536, isz = big ? 4 : 2;
  if (p % isz) p += isz - (p % isz);
  const tc = dv.getUint32(p, true); p += 4;
  const idx = hwm(big ? new Uint32Array(buf.slice(p, p + tc * 12)) : new Uint16Array(buf.slice(p, p + tc * 6))); p += tc * 3 * isz;
  const edges = [];
  for (let e = 0; e < 4; e++) {
    const c = dv.getUint32(p, true); p += 4;
    edges.push(big ? new Uint32Array(buf.slice(p, p + c * 4)) : new Uint16Array(buf.slice(p, p + c * 2))); p += c * isz;
  }
  let normals = null;
  while (p < buf.byteLength) {
    const id = dv.getUint8(p), len = dv.getUint32(p + 1, true); p += 5;
    if (id === 1) normals = new Uint8Array(buf.slice(p, p + len));
    p += len;
  }
  return { n, u, v, hq, minH, maxH, idx, edges, normals };
}

function buildArrays(n, qm, mx0, mx1, my0, my1) {
  const N = qm.n, o = {}, nn = [0, 0, 0];
  // edge vertices get a skirt copy
  const skirtIdx = []; for (const e of qm.edges) skirtIdx.push(...e);
  const total = N + skirtIdx.length;
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), uv = new Float32Array(total * 2);
  // tile centre in local coords
  wgsToLV95(n.lon0 + n.d / 2, n.lat0 + n.d / 2, o);
  n.cx = o.E - E0; n.cz = -(o.N - N0);
  const dH = (qm.maxH - qm.minH) / 32767;
  let ymin = 1e9, ymax = -1e9;
  const lat0r = n.lat0 * Math.PI / 180, dr = n.d * Math.PI / 180, lon0r = n.lon0 * Math.PI / 180;
  for (let i = 0; i < N; i++) {
    const fu = qm.u[i] / 32767, fv = qm.v[i] / 32767;
    const lon = n.lon0 + fu * n.d, lat = n.lat0 + fv * n.d;
    wgsToLV95(lon, lat, o);
    const y = qm.minH + qm.hq[i] * dH;
    pos[3 * i] = o.E - E0 - n.cx; pos[3 * i + 1] = y; pos[3 * i + 2] = -(o.N - N0) - n.cz;
    ymin = Math.min(ymin, y); ymax = Math.max(ymax, y);
    uv[2 * i] = (mercX(lon) - mx0) / (mx1 - mx0); uv[2 * i + 1] = 1 - (mercY(lat) - my0) / (my1 - my0);
    if (qm.normals) {
      octDecode(qm.normals[2 * i], qm.normals[2 * i + 1], nn);
      const la = lat0r + fv * dr, lo = lon0r + fu * dr, sla = Math.sin(la), cla = Math.cos(la), slo = Math.sin(lo), clo = Math.cos(lo);
      const e = -slo * nn[0] + clo * nn[1];
      const no = -sla * clo * nn[0] - sla * slo * nn[1] + cla * nn[2];
      const up = cla * clo * nn[0] + cla * slo * nn[1] + sla * nn[2];
      nor[3 * i] = e; nor[3 * i + 1] = up; nor[3 * i + 2] = -no;
    } else nor[3 * i + 1] = 1;
  }
  n.minH = ymin; n.maxH = ymax; n.box.min.y = ymin; n.box.max.y = ymax;
  const skirt = Math.max(8, n.size * 0.015);
  for (let k = 0; k < skirtIdx.length; k++) {
    const s = skirtIdx[k], t = N + k;
    pos[3 * t] = pos[3 * s]; pos[3 * t + 1] = pos[3 * s + 1] - skirt; pos[3 * t + 2] = pos[3 * s + 2];
    nor[3 * t] = nor[3 * s]; nor[3 * t + 1] = nor[3 * s + 1]; nor[3 * t + 2] = nor[3 * s + 2];
    uv[2 * t] = uv[2 * s]; uv[2 * t + 1] = uv[2 * s + 1];
  }
  // skirt triangles: walk each edge sorted along the edge
  const idx = Array.from(qm.idx);
  let base = N;
  qm.edges.forEach((e, ei) => {
    const ord = Array.from(e.keys()).sort((a, b) => (ei === 0 || ei === 2) ? qm.v[e[a]] - qm.v[e[b]] : qm.u[e[a]] - qm.u[e[b]]);
    for (let k = 0; k + 1 < ord.length; k++) {
      const a = e[ord[k]], b = e[ord[k + 1]], as = base + ord[k], bs = base + ord[k + 1];
      if (ei === 0 || ei === 3) idx.push(a, b, as, b, bs, as); else idx.push(a, as, b, b, as, bs);   // west, south, east, north: every edge faces outwards
    }
    base += e.length;
  });
  // per-vertex curvature (normal change along edges, dimensionless): < 0 gullies, > 0 ridges. Snow and rock shading use it.
  const curv = new Float32Array(total), cnt = new Uint16Array(N), I = qm.idx;
  if (qm.normals) for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = I[t + e], b = I[t + (e + 1) % 3];
    const dx = pos[3 * b] - pos[3 * a], dy = pos[3 * b + 1] - pos[3 * a + 1], dz = pos[3 * b + 2] - pos[3 * a + 2];
    const L = Math.sqrt(dx * dx + dy * dy + dz * dz); if (!L) continue;
    const k = ((nor[3 * b] - nor[3 * a]) * dx + (nor[3 * b + 1] - nor[3 * a + 1]) * dy + (nor[3 * b + 2] - nor[3 * a + 2]) * dz) / L;
    curv[a] += k; curv[b] += k; cnt[a]++; cnt[b]++;
  }
  for (let i = 0; i < N; i++) if (cnt[i]) curv[i] /= cnt[i];
  for (let k = 0; k < skirtIdx.length; k++) curv[N + k] = curv[skirtIdx[k]];
  return { position: pos, normal: nor, uv, curv, index: total > 65535 ? new Uint32Array(idx) : new Uint16Array(idx) };
}

// ---------- ground swells and smooth wall normals (see terrain.js, [ground]) ----------
function swellNoise(x, z) {
  const d = noise();
  const vn = (px, py) => {
    const ix = Math.floor(px), iy = Math.floor(py); let fx = px - ix, fy = py - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const T = (a, b) => d[4 * ((b & 255) * 256 + (a & 255))] / 255;
    return (T(ix, iy) * (1 - fx) + T(ix + 1, iy) * fx) * (1 - fy) + (T(ix, iy + 1) * (1 - fx) + T(ix + 1, iy + 1) * fx) * fy;
  };
  return (vn((-0.28 * x - 0.96 * z) / 22 + 0.13, (0.96 * x - 0.28 * z) / 22 + 0.13) - 0.5) * 0.7 + (vn((0.8 * x - 0.6 * z) / 6 + 0.57, (0.6 * x + 0.8 * z) / 6 + 0.57) - 0.5) * 0.2;
}
function smoothWallNormals(geo, nv) {
  const N = geo.normal, I = geo.index;
  for (let it = 0; it < 4; it++) {   // 4 passes (2 left the sliver bands, proven with uGTog 15)
    const acc = new Float32Array(nv * 3), cnt = new Float32Array(nv);
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t], b = I[t + 1], c = I[t + 2]; if (a >= nv || b >= nv || c >= nv) continue;
      for (const [p, q] of [[a, b], [b, c], [c, a]]) { for (let k = 0; k < 3; k++) { acc[3 * p + k] += N[3 * q + k]; acc[3 * q + k] += N[3 * p + k]; } cnt[p]++; cnt[q]++; }
    }
    for (let i = 0; i < nv; i++) {
      const ny = N[3 * i + 1]; if (ny > 0.88 || !cnt[i]) continue;
      const w = 0.85 * Math.min(1, (0.88 - ny) / 0.15);
      let x = N[3 * i] * (1 - w) + acc[3 * i] / cnt[i] * w, y = ny * (1 - w) + acc[3 * i + 1] / cnt[i] * w, z = N[3 * i + 2] * (1 - w) + acc[3 * i + 2] / cnt[i] * w;
      const l = Math.hypot(x, y, z) || 1; N[3 * i] = x / l; N[3 * i + 1] = y / l; N[3 * i + 2] = z / l;
    }
  }
}
function groundSwell(n, geo, nv, lcr, mask, amp) {
  if (!(amp > 0)) return;
  const P = geo.position, N = geo.normal, UV = geo.uv; if (!N || !UV) return;
  const L = lcr && lcr.data, LW = lcr ? lcr.W : 0, LH = lcr ? lcr.H : 0;
  let R = null, MW = 0, MH = 0;
  if (mask && mask.wcount > 0) { MW = mask.W; MH = mask.H; R = mask.data; }
  const bad = (u, v) => { if (!L) return 0; const x = Math.min(LW - 1, Math.max(0, Math.floor(u * LW))), y = Math.min(LH - 1, Math.max(0, Math.floor((1 - v) * LH))); return L[4 * (y * LW + x)] >= 26 ? 1 : 0; };
  const wet = (u, v) => { if (!R) return 0; const x0 = Math.floor(u * MW), y0 = Math.floor((1 - v) * MH); let w = 0;
    for (let dy = -3; dy <= 3; dy += 3) for (let dx = -3; dx <= 3; dx += 3) { const x = Math.min(MW - 1, Math.max(0, x0 + dx)), y = Math.min(MH - 1, Math.max(0, y0 + dy)); w = Math.max(w, R[4 * (y * MW + x)]); }
    return w > 30 ? 1 : 0; };
  const ou = 4 / Math.max(n.size, 1), ov = 4 / Math.max(n.box.max.z - n.box.min.z, 1);
  const ss = (a, b, t) => { t = Math.min(1, Math.max(0, (t - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let i = 0; i < nv; i++) {
    let k = ss(0.55, 0.75, N[3 * i + 1]); if (k <= 0) continue;
    const u = UV[2 * i], v = UV[2 * i + 1];
    if (bad(u, v)) continue;
    k *= 1 - 0.25 * (bad(u + ou, v) + bad(u - ou, v) + bad(u, v + ov) + bad(u, v - ov));
    if (k <= 0 || wet(u, v)) continue;
    P[3 * i + 1] += k * amp * swellNoise(P[3 * i] + n.cx, P[3 * i + 2] + n.cz);
  }
}

// ---------- images ----------
async function composite(Z, mx0, mx1, my0, my1, W, H, st) {
  const cv = new OffscreenCanvas(W, H);
  const g = cv.getContext('2d', { willReadFrequently: true });   // [perf-mem] CPU canvas (see CV2D)
  g.fillStyle = '#6f7a62'; g.fillRect(0, 0, W, H);
  const s = 2 ** Z, px0 = mx0 * s, px1 = mx1 * s, py0 = my0 * s, py1 = my1 * s;
  const sx = W / (px1 - px0), sy = H / (py1 - py0);
  const jobs = [];
  for (let tx = Math.floor(px0); tx < px1; tx++) for (let ty = Math.floor(py0); ty < py1; ty++) {
    jobs.push(fetch(WMTS(Z, tx, ty)).then((r) => r.ok ? r.blob() : null).then((b) => b && createImageBitmap(b)).then((bm) => {
      if (!bm) return; st.img++;
      g.drawImage(bm, (tx - px0) * sx - 0.3, (ty - py0) * sy - 0.3, sx + 0.6, sy + 0.6); bm.close();
    }).catch(() => {}));
  }
  await Promise.all(jobs);
  return g;
}
function getMVT(z, x, y) {
  const k = `${z}/${x}/${y}`;
  if (mvtCache.has(k)) return Promise.resolve(mvtCache.get(k));
  if (mvtPending.has(k)) return mvtPending.get(k);
  const p = fetch(MVT(z, x, y)).then((r) => r.ok ? r.arrayBuffer() : null).then((b) => {
    const d = b ? decodeMVT(b, new Set(['water', 'landcover', 'transportation', 'building'])) : {};
    mvtCache.set(k, d); mvtPending.delete(k);
    if (mvtCache.size > 48) mvtCache.delete(mvtCache.keys().next().value);
    return d;
  }).catch(() => ({}));
  mvtPending.set(k, p); return p;
}
// mask: R water, G forest, B glacier
async function maskOf(n, mx0, mx1, my0, my1) {
  const Zm = Math.min(14, n.z + 1);
  const s = 2 ** Zm, W = 256, H = 4 * Math.max(1, Math.round(64 * (my1 - my0) / (mx1 - mx0)));   // [memory] whole 4 x 4 blocks
  const cv = new OffscreenCanvas(W, H);
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = 'lighter';
  const jobs = [];
  for (let tx = Math.floor(mx0 * s); tx < mx1 * s; tx++) for (let ty = Math.floor(my0 * s); ty < my1 * s; ty++) jobs.push(getMVT(Zm, tx, ty).then((d) => ({ d, tx, ty })));
  const tiles = await Promise.all(jobs);
  const fx = W / ((mx1 - mx0) * s), fy = H / ((my1 - my0) * s);
  const path = (f, tx, ty) => {
    g.beginPath();
    const k = 1 / f.extent;
    for (const r of f.rings) {
      for (let i = 0; i < r.length; i += 2) {
        const X = (tx + r[i] * k - mx0 * s) * fx, Y = (ty + r[i + 1] * k - my0 * s) * fy;
        if (i === 0) g.moveTo(X, Y); else g.lineTo(X, Y);
      }
    }
  };
  for (const { d, tx, ty } of tiles) {
    for (const f of d.water || []) if (f.type === 3) { path(f, tx, ty); g.fillStyle = '#ff0000'; g.fill('evenodd'); }
    for (const f of d.landcover || []) if (f.type === 3) {
      const c = f.props.class;
      if (c === 'forest' || c === 'wood') { path(f, tx, ty); g.fillStyle = '#00ff00'; g.fill('evenodd'); }
      else if (c === 'glacier' || c === 'ice') { path(f, tx, ty); g.fillStyle = '#0000ff'; g.fill('evenodd'); }
    }
  }
  const red = g.getImageData(0, 0, W, H).data; let wcount = 0;
  for (let i = 0; i < red.length; i += 64) if (red[i] > 128) wcount++;
  return { data: red, W, H, wcount, tiles: tiles.map((t) => ({ ...t, s })) };
}
// ---------- per-pixel relief (tools/relief_build.py: swissALTI3D 2 m normal + curvature per 1 km tile) ----------
// warped from the km PNGs into the tile's own mercator uv; alpha marks covered pixels, elsewhere the mesh normal stays
const RELIEF_URL = MAP + 'relief/';
const reliefImgs = new Map();
// [load] relief pyramid (tools/relief_pyramid.py): level 0 = 2 m (500 px per km), l1 = 4 m (250 px), l2 = 8 m (125 px).
// A tile reads the coarsest level whose texels are no larger than ~1.25x its own canvas pixels: far tiles used to pull the
// 2 m maps for whole mountainsides (97 MB at startup, queued in front of buildings, roads and fields). ?relpyr=0 = 2 m only
const REL_LV = ['', 'l1/', 'l2/'], REL_LV_M = [2, 4, 8];
// a tile is one grey WebP, S wide and 3 S high: normal x, normal z, curvature one above the other (colour WebP would halve their
// resolution; about 2.6 times smaller than the PNGs)
let planeCv = null;
async function planes(b) {
  const im = await createImageBitmap(b, { colorSpaceConversion: 'none' }), S = im.width; planeCv ||= new OffscreenCanvas(S, 3 * S); if (planeCv.width !== S) { planeCv.width = S; planeCv.height = 3 * S; }
  const g = planeCv.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); im.close(); const s = g.getImageData(0, 0, S, 3 * S).data, o = new ImageData(S, S), d = o.data, n = 4 * S * S;
  for (let i = 0; i < n; i += 4) { d[i] = s[i]; d[i + 1] = s[i + n]; d[i + 2] = s[i + 2 * n]; d[i + 3] = 255; }
  return createImageBitmap(o, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
}
function reliefImg(k, lv = 0) {
  const key = lv + ':' + k;
  if (!reliefImgs.has(key)) {
    if (reliefImgs.size > 48) reliefImgs.delete(reliefImgs.keys().next().value);   // (no close(): a tile may still be drawing it)
    reliefImgs.set(key, mapFetch(`${RELIEF_URL}${REL_LV[lv]}${k}.webp`).then((r) => (r.ok ? r.blob() : null)).then((b) => b && planes(b)).catch(() => null));
  } else { const p = reliefImgs.get(key); reliefImgs.delete(key); reliefImgs.set(key, p); }   // LRU: recently used stays
  return reliefImgs.get(key);
}
async function reliefCanvas(n, mx0, mx1, my0, my1) {
  const steep = (n.maxH - n.minH) / Math.max(n.size, 1) > 0.25;
  if (n.z < 12 || (n.z === 12 && !steep)) return null;
  await coverReady;
  const Ea = n.box.min.x + E0, Eb = n.box.max.x + E0, Na = N0 - n.box.max.z, Nb = N0 - n.box.min.z, keys = [];
  for (let e = Math.floor(Ea / 1000); e <= Math.floor(Eb / 1000); e++) for (let k = Math.floor(Na / 1000); k <= Math.floor(Nb / 1000); k++) if (covered(e, k, HAS.relief)) keys.push([e, k]);
  if (!keys.length) return null;
  // [perf] the source is a 2 m grid: never finer than ~0.8 m per pixel (a z17 tile is ~105 m wide: 512 px was 0.2 m/px, 16x
  // the pixels of 128 px for the same bilinear image; z15-17 relief was ~600 MB of GPU memory at village150)
  // [load] z12-13 steep tiles were 1024 px (1.6-3.3 m/px), but the quadtree only draws them where a screen pixel covers
  // >= ~5 m (z13) / ~10 m (z12) of ground (steep relief splits them sooner): 512 px is still finer than the screen there
  const W0 = n.z >= 14 || steep ? 512 : 256, fitW = 2 ** Math.round(Math.log2(Math.max(64, (n.box.max.x - n.box.min.x) / REL_M)));   // [perf-mem] REL_M m per px (?relm=)
  const W = Math.min(W0, fitW), H = 4 * Math.max(1, Math.round(W * (my1 - my0) / (mx1 - mx0) / 4));
  const cv = new OffscreenCanvas(W, H);
  const g = cv.getContext('2d', { willReadFrequently: true });   // [perf-mem] CPU canvas (see CV2D)
  const px = (E, N) => { const w = lv95ToWgs(E, N); return [(mercX(w.lon) - mx0) / (mx1 - mx0) * W, (mercY(w.lat) - my0) / (my1 - my0) * H]; };
  const mpp = (n.box.max.x - n.box.min.x) / W;   // this canvas's metres per pixel
  const lv = mpp >= REL_LV_M[2] * 0.8 ? 2 : mpp >= REL_LV_M[1] * 0.8 ? 1 : 0;
  const imgs = await Promise.all(keys.map(([e, k]) => reliefImg(`${e}-${k}`, lv)));
  let any = false;
  keys.forEach(([e, k], i) => {
    const im = imgs[i]; if (!im) return; any = true;
    const nw = px(e * 1000, k * 1000 + 1000), ne = px(e * 1000 + 1000, k * 1000 + 1000), sw = px(e * 1000, k * 1000);
    const S = im.width;
    g.setTransform((ne[0] - nw[0]) / S, (ne[1] - nw[1]) / S, (sw[0] - nw[0]) / S, (sw[1] - nw[1]) / S, nw[0], nw[1]);
    g.drawImage(im, 0, 0);
  });
  return any ? cv : null;
}

// canvas pixels with the south row first, as a flipped canvas texture would be uploaded
function flipped(g, x, y, W, H) {
  const s = g.getImageData(x, y, W, H).data, d = new Uint8Array(s.length), r = W * 4;
  for (let j = 0; j < H; j++) d.set(s.subarray(j * r, j * r + r), (H - 1 - j) * r);
  return { width: W, height: H, data: d };
}
// mip chain by 2x2 averages (linear light for colours), so that the main thread only copies: generateMipmap cost several ms per tile
const LIN = new Float32Array(256), GAM = new Uint8Array(4096);
for (let i = 0; i < 256; i++) { const c = i / 255; LIN[i] = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }
for (let i = 0; i < 4096; i++) { const c = i / 4095; GAM[i] = Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)); }
function mips(im, srgb) {
  const out = [im]; let { width: w, height: h, data: s } = im;
  while (w > 1 || h > 1) {
    const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), d = new Uint8Array(W * H * 4), fx = w / W, fy = h / H;
    for (let j = 0; j < H; j++) { const j0 = Math.floor(j * fy) * w, j1 = Math.min(h - 1, Math.floor((j + 1) * fy - 1e-6)) * w;
      for (let i = 0; i < W; i++) { const i0 = Math.floor(i * fx), i1 = Math.min(w - 1, Math.floor((i + 1) * fx - 1e-6)), a = 4 * (j0 + i0), b = 4 * (j0 + i1), c = 4 * (j1 + i0), e = 4 * (j1 + i1), o = 4 * (j * W + i);
        for (let k = 0; k < 3; k++) d[o + k] = srgb ? GAM[(LIN[s[a + k]] + LIN[s[b + k]] + LIN[s[c + k]] + LIN[s[e + k]]) * 1023.75 | 0] : (s[a + k] + s[b + k] + s[c + k] + s[e + k] + 2) >> 2;
        d[o + 3] = (s[a + 3] + s[b + 3] + s[c + 3] + s[e + 3] + 2) >> 2; } }
    out.push({ width: W, height: H, data: d }); w = W; h = H; s = d;
  }
  im.mips = out; return im;
}
// uniform grid over the tile's triangles (cell -> triangle offsets) for height lookups
const GN = 24;
function triGrid(P, I, nT, nV) {
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (let i = 0; i < nV; i++) { const x = P[3 * i], z = P[3 * i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  const sx = GN / Math.max(x1 - x0, 1e-3), sz = GN / Math.max(z1 - z0, 1e-3), start = new Uint32Array(GN * GN + 1), cl = (v) => (v < 0 ? 0 : v >= GN ? GN - 1 : v | 0);
  let list = null;
  for (const pass of [0, 1]) {
    for (let t = 0; t < nT; t++) {
      const a = 3 * I[3 * t], b = 3 * I[3 * t + 1], c = 3 * I[3 * t + 2];
      const i0 = cl((Math.min(P[a], P[b], P[c]) - x0) * sx - 0.01), i1 = cl((Math.max(P[a], P[b], P[c]) - x0) * sx + 0.01), j0 = cl((Math.min(P[a + 2], P[b + 2], P[c + 2]) - z0) * sz - 0.01), j1 = cl((Math.max(P[a + 2], P[b + 2], P[c + 2]) - z0) * sz + 0.01);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * GN + i; if (pass) list[--start[k]] = t; else start[k]++; }
    }
    if (!pass) { let s = 0; for (let k = 0; k <= GN * GN; k++) { s += start[k] || 0; start[k] = s; } list = new Uint32Array(s); }
  }
  return { x0, z0, sx, sz, N: GN, start, list };
}

// job: { key, z, lon0, lat0, d, size, box: { min: {x, z}, max: {x, z} }, amp, swell, wallN, hintHalf }
export async function buildTile(n) {
  const st = { img: 0 };
  const tP = fetch(`${TERRAIN}${n.key}.terrain${TVER}`).then((r) => { if (!r.ok) throw new Error(`${r.status} ${n.key}`); return r.arrayBuffer(); });
  const mx0 = mercX(n.lon0), mx1 = mercX(n.lon0 + n.d), my0 = mercY(n.lat0 + n.d), my1 = mercY(n.lat0);
  // SWISSIMAGE only as a colour hint: never finer than z14, blurred to ~30 m in the shader, so it never reads as a photo.
  // Where a texel is under 10 m, half the width gives the same blur (uHintBias) at a quarter of the bytes
  const Z = Math.min(14, n.z + 2), W00 = Math.max(32, Math.min(512, Math.round(128 * 2 ** (Z - n.z))));
  const W = n.hintHalf && n.size / W00 < 10 ? W00 / 2 : W00, H = 4 * Math.max(1, Math.round(W * (my1 - my0) / (mx1 - mx0) / 4)), PAD = 8, dx = (mx1 - mx0) / W, dy = (my1 - my0) / H;
  const iP = composite(Z, mx0 - PAD * dx, mx1 + PAD * dx, my0 - PAD * dy, my1 + PAD * dy, W + 2 * PAD, H + 2 * PAD, st);   // PAD: the mip blur matches across tile edges
  const mP = n.z >= 11 ? maskOf(n, mx0, mx1, my0, my1) : Promise.resolve(null);
  iP.catch(() => {}); mP.catch(() => {});
  // [streets] the ground follows the smooth surface of roads and railways (roadline.js): finer triangles there, then cut and filled
  let qm = decodeQM(await tP), nets = null; const b = n.box;
  if (n.z >= 14 && n.streets) { nets = await netsFor(b.min.x - 40, b.min.z - 40, b.max.x + 40, b.max.z + 40).catch(() => null); if (nets?.length) { const o = {}, c = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([p, q]) => { wgsToLV95(n.lon0 + p * n.d, n.lat0 + q * n.d, o); return [o.E - E0, N0 - o.N]; }); qm = refine(qm, c, nets, [16, 9, 5.5, 3.6][Math.min(3, n.z - 14)]); } }
  const geo = buildArrays(n, qm, mx0, mx1, my0, my1);
  const lP = mP.then((mk) => {
    if (!mk) return null; const e = [], nn = [];
    for (const [x, z] of [[n.box.min.x, n.box.min.z], [n.box.max.x, n.box.max.z]]) { e.push(x + E0); nn.push(N0 - z); }
    return buildLandcover(n, { mx0, mx1, my0, my1 }, { E0: Math.min(...e), E1: Math.max(...e), N0: Math.min(...nn), N1: Math.max(...nn) }, mk.tiles, {}).catch((err) => { console.warn('landcover', n.key, err); return null; });
  });
  const [g, mask, lcr, rel] = await Promise.all([iP, mP, lP, reliefCanvas(n, mx0, mx1, my0, my1).catch((e) => { console.warn('relief', n.key, e); return null; })]);
  if (n.z >= 13 && n.swell) groundSwell(n, geo, qm.n, lcr, mask, n.amp);
  if (nets?.length && shape(geo, qm, n.cx, n.cz, nets, Math.max(8, n.size * 0.015))) { let a = 1e9, c = -1e9; for (let i = 0; i < qm.n; i++) { const y = geo.position[3 * i + 1]; if (y < a) a = y; if (y > c) c = y; } n.minH = a; n.maxH = c; }
  const c = geo.normal.length / 3, ny0 = new Float32Array(c); for (let i = 0; i < c; i++) ny0[i] = geo.normal[3 * i + 1];
  if (n.wallN && (n.maxH - n.minH) / Math.max(n.size, 1) > 0.25) smoothWallNormals(geo, qm.n);
  const out = { ...geo, ny0, minH: n.minH, maxH: n.maxH, cx: n.cx, cz: n.cz, n: qm.n, nT: qm.idx.length / 3, u: Uint16Array.from(qm.u), v: Uint16Array.from(qm.v), idx: qm.idx,
    grid: triGrid(geo.position, qm.idx, qm.idx.length / 3, qm.n), W, H, PAD, map: mips(flipped(g, 0, 0, W + 2 * PAD, H + 2 * PAD), true), img: st.img };
  if (rel) out.relief = mips(flipped(rel.getContext('2d'), 0, 0, rel.width, rel.height), false);
  if (mask) {
    const d = mask.data, m = new Uint8Array(d.length), fm = new Uint8Array(mask.W * mask.H), r = mask.W * 4;
    for (let j = 0; j < mask.H; j++) m.set(d.subarray(j * r, j * r + r), (mask.H - 1 - j) * r);
    for (let i = 0; i < fm.length; i++) fm[i] = d[4 * i + 1] > 128 ? 1 : d[4 * i] > 128 ? 2 : 0;
    out.mask = mips({ width: mask.W, height: mask.H, data: m }, false); out.maskCls = { width: mask.W, height: mask.H, data: fm }; out.wcount = mask.wcount;   // maskCls (fields.js): 1 forest, 2 water, north row first
  }
  if (n.z >= 15) out.hintPx = { width: W, height: H, data: g.getImageData(PAD, PAD, W, H).data };   // unpadded, north row first (fields.js)
  if (lcr) out.lc = packLC(lcr);   // { W, H, trees, rv, re }: class raster as runs
  if (n.bc) { pack(out.map, bc7); if (out.mask) pack(out.mask, bc7); if (out.relief) pack(out.relief, bc5x2); } else if (out.relief) out.relief = rg2(out.relief);
  return out;
}
// [memory] the class raster (1.5 MB per tile, 800 MB in flight) as runs of equal texels: lossless, about 1/40, 0.3 ms to unpack
export function packLC(L) {
  const a = new Uint32Array(L.data.buffer, L.data.byteOffset, L.data.length >> 2), n = a.length; let r = n ? 1 : 0;
  for (let i = 1; i < n; i++) if (a[i] !== a[i - 1]) r++;
  const rv = new Uint32Array(r), re = new Uint32Array(r); let k = 0;
  for (let i = 1; i <= n; i++) if (i === n || a[i] !== a[i - 1]) { rv[k] = a[i - 1]; re[k++] = i; }
  return { W: L.W, H: L.H, trees: L.trees, rv, re };
}
export function unpackLC(L) {
  const a = new Uint32Array(L.W * L.H), v = L.rv, e = L.re; for (let k = 0, s = 0; k < e.length; k++) { a.fill(v[k], s, e[k]); s = e[k]; }
  return new Uint8Array(a.buffer);
}
export function buffersOf(o) {
  const s = new Set(), add = (a) => { if (a && a.buffer) s.add(a.buffer); };
  for (const k of ['position', 'normal', 'uv', 'curv', 'ny0', 'index', 'u', 'v', 'idx', 'aMorph']) add(o[k]);
  add(o.grid.start); add(o.grid.list); for (const k of ['map', 'relief', 'mask', 'maskCls', 'hintPx', 'lc']) { add(o[k]?.data); for (const m of o[k]?.mips || []) add(m.data); }
  add(o.lc?.rv); add(o.lc?.re);
  return [...s];
}
// height of the tile's mesh at tile-local x, z: point in triangle over the tile's lookup grid
export function triHeight(n, x, z) {
  const P = n.qm.pos, I = n.qm.idx, G = n.qm.grid, i = Math.floor((x - G.x0) * G.sx), j = Math.floor((z - G.z0) * G.sz);
  if (i < -1 || j < -1 || i > G.N || j > G.N) return null;
  const k = Math.min(G.N - 1, Math.max(0, j)) * G.N + Math.min(G.N - 1, Math.max(0, i));
  for (let q = G.start[k]; q < G.start[k + 1]; q++) {
    const t = 3 * G.list[q], a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const x0 = P[a], z0 = P[a + 2], x1 = P[b], z1 = P[b + 2], x2 = P[c], z2 = P[c + 2];
    const det = (z1 - z2) * (x0 - x2) + (x2 - x1) * (z0 - z2);
    if (det === 0) continue;
    const l0 = ((z1 - z2) * (x - x2) + (x2 - x1) * (z - z2)) / det, l1 = ((z2 - z0) * (x - x2) + (x0 - x2) * (z - z2)) / det, l2 = 1 - l0 - l1;
    if (l0 >= -1e-6 && l1 >= -1e-6 && l2 >= -1e-6) return l0 * P[a + 1] + l1 * P[b + 1] + l2 * P[c + 1];
  }
  return null;
}

/** height of the parent's surface minus the tile's own at every vertex (the skirt keeps hanging below); up: { pos, idx, grid, cx, cz } */
export function morphOf(o, up, size) {
  const P = o.position, N = P.length / 3, A = new Float32Array(N), Q = { qm: up }, ox = o.cx - up.cx, oz = o.cz - up.cz, sk = Math.max(8, size * 0.015);
  for (let i = 0; i < N; i++) { const y = triHeight(Q, P[3 * i] + ox, P[3 * i + 2] + oz); if (y != null) A[i] = Math.max(-120, Math.min(120, y - P[3 * i + 1] - (i >= o.n ? sk : 0))); }
  return A;
}
