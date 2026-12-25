// Bakes data/farhouses.bin: every building of the area as 1..6 simple bodies (box + flat / gable / hip roof, 24 bytes each).
// Input: the swissBUILDINGS3D tiles on a local server (?src=), types and colours from the game's own rules (buildings2.js).
import { GLTFLoader } from 'three/addons/GLTFLoader.js';
import { DRACOLoader } from '../vendor/DRACOLoader.js';
import { Buildings2, generate, roofTone, VARIANTS, ROOF_DEF, MAT } from '../buildings2.js?v=c1226v';
import { measure } from '../buildings.js?v=c1226v';
import { wgsToLV95, E0, N0 } from '../geo.js?v=c1226v';
export const REC = 24, CELL = 4000;
const sq = (v, m) => Math.max(0, Math.min(255, Math.round(Math.sqrt(Math.max(0, v) / m) * 255)));

// roof height raster in the building's own axes
function raster(b) {
  let sx = 0, sy = 0; for (const p of b.planes || []) { const a = 4 * Math.atan2(p.nz, p.nx), w = p.L * (p.y1 - p.y0); sx += w * Math.cos(a); sy += w * Math.sin(a); }
  const th = Math.atan2(sy, sx) / 4, c = Math.cos(th), s = Math.sin(th), P = b.pos, T = b.tn, R = [];
  let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
  for (let t = 0; t < T.length / 3; t++) { if (T[3 * t + 1] <= 0.3) continue; const q = []; for (let k = 0; k < 3; k++) { const x = P[9 * t + 3 * k], y = P[9 * t + 3 * k + 1], z = P[9 * t + 3 * k + 2], u = x * c + z * s, v = -x * s + z * c; q.push(u, v, y); u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); } R.push(q); }
  if (!R.length || u1 - u0 > 600 || v1 - v0 > 600) return null;
  const g = Math.max(0.3, Math.min(1.5, Math.sqrt(b.area) / 26)), nu = Math.max(1, Math.ceil((u1 - u0) / g)), nv = Math.max(1, Math.ceil((v1 - v0) / g)), H = new Float32Array(nu * nv).fill(-1e9);
  for (const [a0, b0, y0, a1, b1, y1, a2, b2, y2] of R) {
    const det = (b1 - b2) * (a0 - a2) + (a2 - a1) * (b0 - b2); if (Math.abs(det) < 1e-6) continue;
    const i0 = Math.max(0, Math.floor((Math.min(a0, a1, a2) - u0) / g - 0.5)), i1 = Math.min(nu - 1, Math.ceil((Math.max(a0, a1, a2) - u0) / g)), j0 = Math.max(0, Math.floor((Math.min(b0, b1, b2) - v0) / g - 0.5)), j1 = Math.min(nv - 1, Math.ceil((Math.max(b0, b1, b2) - v0) / g));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const u = u0 + (i + 0.5) * g, v = v0 + (j + 0.5) * g, l0 = ((b1 - b2) * (u - a2) + (a2 - a1) * (v - b2)) / det, l1 = ((b2 - b0) * (u - a2) + (a0 - a2) * (v - b2)) / det, l2 = 1 - l0 - l1;
      if (l0 < -1e-3 || l1 < -1e-3 || l2 < -1e-3) continue; const y = l0 * y0 + l1 * y1 + l2 * y2; if (y > H[j * nu + i]) H[j * nu + i] = y; }
  }
  return { th, c, s, u0, v0, g, nu, nv, H };
}
function stats(G, r) {   // tight box of the filled cells
  let i0 = 1e9, i1 = -1, j0 = 1e9, j1 = -1, n = 0, m = 0, q = 0;
  for (let j = r[2]; j <= r[3]; j++) for (let i = r[0]; i <= r[1]; i++) { const h = G.H[j * G.nu + i]; if (h < -1e8) continue; n++; m += h; q += h * h; if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j; }
  return { n, box: [i0, i1, j0, j1], A: n ? (i1 - i0 + 1) * (j1 - j0 + 1) : 0, sse: n ? Math.max(0, q - m * m / n) : 0, mean: n ? m / n : 0 };
}
function model(G, r) {   // best roof over the box: height = e + k * phi
  const [i0, i1, j0, j1] = r, hu = (i1 - i0 + 1) / 2, hv = (j1 - j0 + 1) / 2, cu = i0 + hu, cv = j0 + hv, mn = Math.min(hu, hv);
  const S = [0, 1, 2, 3].map(() => [0, 0, 0]); let n = 0, y1 = 0, y2 = 0; const off = G.H[j0 * G.nu + i0] > -1e8 ? G.H[j0 * G.nu + i0] : 0;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { let h = G.H[j * G.nu + i]; if (h < -1e8) continue; h -= off; const a = hu - Math.abs(i + 0.5 - cu), b = hv - Math.abs(j + 0.5 - cv); n++; y1 += h; y2 += h * h;
    const ph = [0, b / hv, a / hu, Math.min(a, b) / mn]; for (let k = 1; k < 4; k++) { S[k][0] += ph[k]; S[k][1] += ph[k] * ph[k]; S[k][2] += ph[k] * h; } }
  let best = { f: 0, e: y1 / n, k: 0, sse: y2 - y1 * y1 / n };
  for (let f = 1; f < 4; f++) { const [p1, p2, ph] = S[f], d = n * p2 - p1 * p1; if (d < 1e-6) continue; const k = (n * ph - p1 * y1) / d; if (k < 0.5) continue; const e = (y1 - k * p1) / n, sse = y2 - e * y1 - k * ph; if (sse < best.sse * 0.9) best = { f, e, k, sse }; }
  best.e += off; best.rms = Math.sqrt(Math.max(0, best.sse) / n); best.n = n; return best;
}
function split(G, r, out, depth) {
  const s = stats(G, r); if (!s.n) return; const b = s.box, a = s.n * G.g * G.g, m = model(G, b);
  if (depth < 3 && a > 60 && out.length < 6) {
    const cost = (x) => x.A + 0; let best = null; const total = s.A, sse0 = m.sse;
    const test = (p, q, w) => { const A = stats(G, p), B = stats(G, q); if (A.n * G.g * G.g < 12 || B.n * G.g * G.g < 12) return; const save = 1 - (cost(A) + cost(B)) / total, sv = m.rms > 1.6 ? (1 - (A.sse + B.sse) / Math.max(1e-6, sse0)) * 0.5 : 0, k = Math.max(save, sv); if (!best || k > best.k) best = { k, p, q }; };
    const su = Math.max(1, Math.round((b[1] - b[0]) / 24)), sv = Math.max(1, Math.round((b[3] - b[2]) / 24));
    for (let i = b[0] + 1; i <= b[1]; i += su) test([b[0], i - 1, b[2], b[3]], [i, b[1], b[2], b[3]]);
    for (let j = b[2] + 1; j <= b[3]; j += sv) test([b[0], b[1], b[2], j - 1], [b[0], b[1], j, b[3]]);
    if (best && best.k > 0.13) { split(G, best.p, out, depth + 1); split(G, best.q, out, depth + 1); return; }
  }
  out.push({ box: b, m, fill: s.n / s.A });
}
export function bodies(b) {
  const G = raster(b); if (!G) return []; const L = []; split(G, [0, G.nu - 1, 0, G.nv - 1], L, 0);
  return L.map(({ box, m, fill }) => {
    let l = (box[1] - box[0] + 1) * G.g, w = (box[3] - box[2] + 1) * G.g, th = G.th, f = m.f; const u = G.u0 + (box[0] + box[1] + 1) / 2 * G.g, v = G.v0 + (box[2] + box[3] + 1) / 2 * G.g;
    if (fill < 0.8) { const k = Math.sqrt(Math.max(0.55, fill)); l *= k; w *= k; }                     // odd plans keep their area
    if (f === 2 || (f === 3 && w > l)) { [l, w] = [w, l]; th += Math.PI / 2; }                          // ridge along the first axis
    return { x: u * G.c - v * G.s, z: u * G.s + v * G.c, l, w, th, e: m.e, k: m.k, f: f === 0 ? 0 : f === 3 ? 2 : 1, rms: m.rms };
  });
}
const rgb = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
export async function chunkBodies(c, inst, src, S, hints) {
    const raw = []; let i = 0;
    const w = async () => { while (i < c.urls.length) { const u = c.urls[i++], m = u.match(/(sb\d_\d)\/\d+\/(\d+)\/(\d+)\.b3dm/); try { raw.push(...await inst.loadTile(`${src}${m[1]}_${m[2]}_${m[3]}.b3dm`, c)); } catch (e) { S.missing++; } } };
    await Promise.all([w(), w(), w(), w()]);
    const bl = raw.filter((b) => b.pos.length && !/unsichtbar|Unterirdisch|Mauer|Im Bau/.test(b.obj)); S.skipped += raw.length - bl.length;
    for (const b of bl) measure(b); const A = await inst.attrsFor(`${Math.floor(c.E / 1000)}-${Math.floor(c.N / 1000)}`); if (A) inst.join(bl, A, c);
    const good = bl.filter((b) => b.pos.length), B = good.map((b) => bodies(b));
    try { generate(good, inst.stats2); } catch (e) { S.genErr++; if (S.genErr < 4) console.error(c.key, e); }
    const rec = [];
    good.forEach((b, j) => {
      if (b.type === undefined || !VARIANTS[b.type]?.[b.variant]) return; const V = VARIANTS[b.type][b.variant], r = b.rec, h = hints && hints[`${c.key}_${Math.round(b.cx * 2)}_${Math.round(b.cz * 2)}`], hs = r || (h && { col: h.slice(0, 3), mat: h[3] }), roof = roofTone(hs ? hs.mat : ROOF_DEF[b.type][0], hs ? hs.col : ROOF_DEF[b.type][1], b.seed).map((q) => Math.min(255, Math.round(q)));
      const wf = b.idiom === 1 ? b.woodFrom : V.base * V.SH, tall = Math.max(b.height, 1); S.blds++;
      for (const o of B[j]) { if (o.l * o.w < 6) continue; rec.push({ o, base: b.minY, roof, lo: rgb(V.plaster), up: rgb(V.wood), wf: Math.min(63, Math.max(0, wf)), ins: Math.min(1.5, b.ovE || 0) }); S.bodies++; S.forms[o.f]++; S.rms[Math.min(4, Math.floor(o.rms * 2))]++; }
      b.pos = b.tn = null;
    });
    return rec;
}
function records(cs, res, n) {
  const buf = new Uint8Array(n * REC), dv = new DataView(buf.buffer); let p = 0; const u16 = (v) => Math.max(0, Math.min(65535, Math.round(v)));
  cs.forEach((c, k) => { for (const { o, base, roof, lo, up, wf, ins } of res[k]) {
    const cx = c.E - c.cell.o[0], cz = -(c.N - c.cell.o[1]), a = p * REC; p++;
    dv.setUint16(a, u16((o.x + cx + 2300) * 14), true); dv.setUint16(a + 2, u16((o.z + cz + 2300) * 14), true); dv.setUint16(a + 4, u16((base + 500) * 12), true); dv.setUint16(a + 6, c.idx, true);
    buf[a + 8] = sq(o.l, 160); buf[a + 9] = sq(o.w, 160); buf[a + 10] = Math.round(((o.th / Math.PI) % 1 + 1) % 1 * 256) & 255; buf[a + 11] = sq(o.e - base, 80);
    buf[a + 12] = sq(o.k, 40); buf[a + 13] = o.f * 64 + Math.min(63, Math.round(ins * 40)); buf[a + 14] = Math.min(255, Math.round(wf * 4)); buf[a + 15] = 0;
    buf.set(roof, a + 16); buf.set(lo, a + 19); buf[a + 22] = (up[0] & 0xf8) | (up[1] >> 5); buf[a + 23] = ((up[1] & 0x1c) << 3) | (up[2] >> 3); } });
  const col = new Uint8Array(buf.length); for (let b = 0; b < REC; b++) for (let i = 0; i < n; i++) col[b * n + i] = buf[i * REC + b];      // byte columns pack better
  return col;
}
// ?cells=list.json: one small file per 4 km cell (data/far/<x>_<y>.bin) for all of Switzerland; ?part=i/n shares the list among pages
async function runCells(st, Q, inst, src) {
  const b = await new Response((await fetch(new URL('../data/bldg_ch.bin', import.meta.url))).body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), h = new DataView(b).getUint32(0, true);
  inst.sets = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, h))).map((q) => ({ ...q, bits: new Uint8Array(b, 4 + h + q.o, q.n) })); inst.made = new Set();
  const [pi, pn] = (Q.get('part') || '0/1').split('/').map(Number), list = (await (await fetch(Q.get('cells') + '?' + Date.now())).json()).filter((_, i) => i % pn === pi), t0 = performance.now(), S = window.FS = { blds: 0, bodies: 0, skipped: 0, forms: [0, 0, 0], rms: [0, 0, 0, 0, 0], missing: 0, genErr: 0, cells: 0, bytes: 0, none: [] };
  let next = 0; const lane = async () => { while (next < list.length) { const [cx, cy] = list[next++]; inst.chunks = new Map();
    const mine = new Map(), keep = inst.chunks; inst.chunks = mine; inst.chunksAround((cx + 0.5) * CELL, (cy + 0.5) * CELL, CELL / 2 - 10); inst.chunks = keep;
    const cs = [...mine.values()].filter((c) => Math.floor(c.E / CELL) === cx && Math.floor(c.N / CELL) === cy), res = []; for (const c of cs) res.push(await chunkBodies(c, inst, src, S, null));
    const chunks = []; let n = 0, y0 = 1e9, y1 = -1e9; const cell = { o: [(cx + 0.5) * CELL, (cy + 0.5) * CELL] };
    cs.forEach((c, k) => { c.cell = cell; if (!res[k].length) return; c.idx = chunks.length; chunks.push(c.key); n += res[k].length; for (const r of res[k]) { y0 = Math.min(y0, r.base); y1 = Math.max(y1, r.base + 60); } });
    if (!n) { S.none.push(`${cx}_${cy}`); S.cells++; continue; }
    const col = records(cs, res, n), head = new TextEncoder().encode(JSON.stringify({ n, o: cell.o, y0: Math.round(y0), y1: Math.round(y1), chunks })), all = new Uint8Array(4 + head.length + col.length); new DataView(all.buffer).setUint32(0, head.length, true); all.set(head, 4); all.set(col, 4 + head.length);
    const gz = await new Response(new Blob([all]).stream().pipeThrough(new CompressionStream('gzip'))).blob(); await fetch(`http://127.0.0.1:8776/${cx}_${cy}.bin`, { method: 'POST', body: gz });
    S.cells++; S.bytes += gz.size; st(`cell ${S.cells}/${list.length} ${S.blds} houses ${S.bytes >> 10} kB ${Math.round((performance.now() - t0) / 1000)} s`); } };
  if (Q.get('loop')) { await Promise.all([lane(), lane(), lane()]); st(`waiting for tiles, ${S.cells} cells ${S.blds} houses ${S.missing} missing ${S.genErr} errors`); setTimeout(() => location.reload(), 45000); return; }   // ?loop=1: goes on as the download does
  await Promise.all([lane(), lane(), lane()]); st('FINISHED ' + JSON.stringify({ ...S, none: S.none.length, sec: Math.round((performance.now() - t0) / 1000) }));
}
export async function run(st, Q) {
  const src = Q.get('src') || 'http://127.0.0.1:8769/', only = Q.get('only'), inst = Object.create(Buildings2.prototype), d = new DRACOLoader(); d.setDecoderPath(new URL('../vendor/draco/', import.meta.url).href); d.setWorkerLimit(6);
  inst.loader = new GLTFLoader(); inst.loader.setDRACOLoader(d); inst.initGen(); inst.kit = null; inst.chunks = new Map();
  if (Q.get('cells')) return runCells(st, Q, inst, src);
  Buildings2.prototype.index.call(inst, await (await fetch(new URL('../data/bldg_index.json', import.meta.url))).json());
  const hints = Q.get('hints') ? await (await fetch(src + 'hints.json')).json() : null;
  let cs = [...inst.chunks.values()]; if (only) { const [e, n, r] = only.split(',').map(Number); cs = cs.filter((c) => Math.hypot(c.E - e, c.N - n) < r); }
  cs.sort((a, b) => (Math.floor(a.N / CELL) - Math.floor(b.N / CELL)) || (Math.floor(a.E / CELL) - Math.floor(b.E / CELL)) || a.N - b.N || a.E - b.E);
  const res = new Array(cs.length), S = { blds: 0, bodies: 0, skipped: 0, forms: [0, 0, 0], rms: [0, 0, 0, 0, 0], missing: 0, genErr: 0 }; let next = 0, done = 0; const t0 = performance.now();
  const one = async (k) => { res[k] = await chunkBodies(cs[k], inst, src, S, hints); done++; };
  const lane = async () => { while (next < cs.length) { await one(next++); if (done % 5 === 0) st(`chunk ${done}/${cs.length} ${S.blds} houses ${S.bodies} bodies ${Math.round((performance.now() - t0) / 1000)} s`); } };
  await Promise.all([lane(), lane(), lane(), lane()]);
  let n = 0; const chunks = [], cells = []; cs.forEach((c, k) => { const m = res[k].length; if (!m) return; const id = `${Math.floor(c.E / CELL)}_${Math.floor(c.N / CELL)}`; let q = cells[cells.length - 1]; if (!q || q.id !== id) cells.push(q = { id, o: [(Math.floor(c.E / CELL) + 0.5) * CELL, (Math.floor(c.N / CELL) + 0.5) * CELL], s: n, n: 0, y0: 1e9, y1: -1e9 }); c.cell = q; c.idx = chunks.length; chunks.push(c.key); for (const r of res[k]) { q.y0 = Math.min(q.y0, r.base); q.y1 = Math.max(q.y1, r.o.e + r.o.k); } q.n += m; n += m; });
  const col = records(cs, res, n);
  const head = new TextEncoder().encode(JSON.stringify({ n, rec: REC, cell: CELL, E0, N0, chunks, cells })), all = new Uint8Array(4 + head.length + col.length); new DataView(all.buffer).setUint32(0, head.length, true); all.set(head, 4); all.set(col, 4 + head.length);
  const gz = await new Response(new Blob([all]).stream().pipeThrough(new CompressionStream('gzip'))).blob(); await fetch('http://127.0.0.1:8771/' + (Q.get('out') || 'farhouses.binz'), { method: 'POST', body: gz });
  st('FINISHED ' + JSON.stringify({ ...S, n, raw: all.length, gz: gz.size, sec: Math.round((performance.now() - t0) / 1000) }));
}
