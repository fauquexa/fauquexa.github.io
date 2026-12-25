// The canopy shell as plain numbers: runs in its own worker (forest.js), or on the page where that is not possible.
export function shell(d) {
  const { G, C, cell, ground, can, cov } = d; const S = d.size;
  const covAt = (x, z) => {     // bilinear coverage 0..1
    const fx = Math.min(Math.max(x / S * C - 0.5, 0), C - 1.0001), fz = Math.min(Math.max(z / S * C - 0.5, 0), C - 1.0001);
    const i = Math.floor(fx), j = Math.floor(fz), a = fx - i, b = fz - j, k = j * C + i;
    return ((cov[k] * (1 - a) + cov[k + 1] * a) * (1 - b) + (cov[k + C] * (1 - a) + cov[k + C + 1] * a) * b) / 255;
  };
  const NV = G * G;
  const forest = new Uint8Array(NV);
  let any = false;
  const pos = new Float32Array(NV * 2);
  let ymin = 1e9, ymax = -1e9;
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const v = j * G + i, x = i * cell, z = j * cell;
    // forest vertex if any coverage within half a cell
    let c = 0; const e = cell * 0.4; for (const [dx, dz] of [[0, 0], [-e, 0], [e, 0], [0, -e], [0, e]]) c = Math.max(c, covAt(x + dx, z + dz));
    const f = c > 0.22 && can[v] > 8 && can[v] < 255 && ground[v] < 2330;   // higher up the survey took crevasses for trees
    forest[v] = f; any ||= f;
    const top = f ? ground[v] + can[v] * 0.25 * (0.75 + 0.25 * Math.min(1, c * 1.6)) : ground[v] - 2.5;
    pos[2 * v] = top; pos[2 * v + 1] = ground[v];
    ymin = Math.min(ymin, ground[v]); ymax = Math.max(ymax, top);
  }
  if (!any) return null;
  const nor = new Int16Array(NV * 2);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const v = j * G + i;
    const hl = pos[2 * (j * G + Math.max(i - 1, 0))], hr = pos[2 * (j * G + Math.min(i + 1, G - 1))];
    const hu = pos[2 * (Math.max(j - 1, 0) * G + i)], hd = pos[2 * (Math.min(j + 1, G - 1) * G + i)];
    const nx = -(hr - hl) / (2 * cell), nz = -(hd - hu) / (2 * cell), l = Math.hypot(nx, 1, nz);
    nor[2 * v] = Math.round(nx / l * 32767); nor[2 * v + 1] = Math.round(nz / l * 32767);
  }
  // two index LODs (stride 1 and 2): only quads that touch a forest vertex
  const quads = (st) => {
    const idx = [];
    for (let j = 0; j + st < G; j += st) for (let i = 0; i + st < G; i += st) {
      const a = j * G + i, b = a + st, c = a + st * G, e = c + st;
      if (!(forest[a] || forest[b] || forest[c] || forest[e])) continue;
      if (can[a] === 255 || can[b] === 255 || can[c] === 255 || can[e] === 255) continue;
      // no canopy on rock walls: the envelope of one 15 m cell hung down the whole cliff as green curtains (Lauterbrunnen, Creux du Van)
      const lo = Math.min(ground[a], ground[b], ground[c], ground[e]), hi = Math.max(ground[a], ground[b], ground[c], ground[e]);
      if (hi - lo > 1.75 * st * cell) continue;
      idx.push(a, c, b, b, c, e);
    }
    return idx;
  };
  return { pos, nor, i1: new Uint16Array(quads(1)), i2: new Uint16Array(quads(2)), ymin, ymax, G, cell, S };
}
/** a 4 x 4 km block: file -> shell and its two textures */
export function block(buf) {
  const dv = new DataView(buf);
  const Ek = dv.getUint16(4, true), Nk = dv.getUint16(6, true), G = dv.getUint16(8, true), C = dv.getUint16(10, true), cell = dv.getFloat32(12, true), gmin = dv.getInt32(16, true);
  let o = 20;
  const gdel = new Int16Array(buf.slice(o, o + 2 * G * G)); o += 2 * G * G;
  const can = new Uint8Array(buf, o, G * G); o += G * G;
  const cov = new Uint8Array(buf, o, C * C); o += C * C;
  const con = new Uint8Array(buf, o, 64 * 64); o += 64 * 64;
  const rgb = new Uint8Array(buf, o, 64 * 64 * 3);
  const ground = new Float32Array(G * G);
  for (let j = 0; j < G; j++) { let acc = 0; for (let i = 0; i < G; i++) { acc += gdel[j * G + i]; ground[j * G + i] = (acc + gmin) / 10; } }
  const tex = new Uint8Array(C * C * 4), ctex = new Uint8Array(64 * 64 * 4);
  for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) { const q = (j * C + i) * 4; tex[q] = cov[j * C + i]; tex[q + 1] = con[(j >> 1) * 64 + (i >> 1)]; tex[q + 3] = 255; }
  for (let q = 0; q < 4096; q++) { ctex[4 * q] = rgb[3 * q]; ctex[4 * q + 1] = rgb[3 * q + 1]; ctex[4 * q + 2] = rgb[3 * q + 2]; ctex[4 * q + 3] = 255; }
  return { Ek, Nk, C, tex, ctex, s: shell({ G, C, cell, ground, can, cov, size: 4000 }) };
}
if (typeof document === 'undefined') self.onmessage = (e) => {
  const { id, buf, d } = e.data;
  try { const o = d ? shell(d) : block(buf), s = d ? o : o.s; self.postMessage({ id, o }, [...(d ? [] : [o.tex.buffer, o.ctex.buffer]), ...(s ? [s.pos.buffer, s.nor.buffer, s.i1.buffer, s.i2.buffer] : [])]); } catch (err) { self.postMessage({ id, err: String(err) }); }
};
