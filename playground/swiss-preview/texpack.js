// [memory] Tile textures in the block formats the graphics chip samples directly: 1 byte per pixel instead of 4. Encoded in the
// tile workers, so the page neither holds nor uploads the full pictures.
//   BC7 (mode 6 only: one colour line of 16 steps per 4 x 4 block): the smooth colour hint and the water / forest mask
//   BC5 (two channels, each its own line of 8 steps per block): the relief, whose normal needs both directions exactly
// im = { width, height, data RGBA8, mips: [the same, all levels] } as tilebuild.js mips() makes them
function block(s, w, h, bx, by, B) { for (let j = 0, o = 0; j < 4; j++) { const y = Math.min(h - 1, by + j) * w; for (let i = 0; i < 4; i++, o += 4) { const k = 4 * (y + Math.min(w - 1, bx + i)); B[o] = s[k]; B[o + 1] = s[k + 1]; B[o + 2] = s[k + 2]; B[o + 3] = s[k + 3]; } } }
const B = new Uint8Array(64), IX = new Uint8Array(16);
export function bc7(s, w, h) {
  const W = (w + 3) >> 2, H = (h + 3) >> 2, out = new Uint32Array(W * H * 4); let q = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++, q += 4) {
    block(s, w, h, x * 4, y * 4, B);
    let r = 0, g = 0, b = 0; for (let i = 0; i < 64; i += 4) { r += B[i]; g += B[i + 1]; b += B[i + 2]; } r /= 16; g /= 16; b /= 16;
    let rr = 0, rg = 0, rb = 0, gg = 0, gb = 0, bb = 0; for (let i = 0; i < 64; i += 4) { const p = B[i] - r, u = B[i + 1] - g, v = B[i + 2] - b; rr += p * p; rg += p * u; rb += p * v; gg += u * u; gb += u * v; bb += v * v; }
    let r0 = r, g0 = g, b0 = b, r1 = r, g1 = g, b1 = b;
    if (rr + gg + bb > 4) {
      let p, u, v; if (rr >= gg && rr >= bb) { p = rr; u = rg; v = rb; } else if (gg >= bb) { p = rg; u = gg; v = gb; } else { p = rb; u = gb; v = bb; }
      for (let k = 0; k < 2; k++) { const P = rr * p + rg * u + rb * v, U = rg * p + gg * u + gb * v, V = rb * p + gb * u + bb * v, l = 1 / (Math.hypot(P, U, V) || 1); p = P * l; u = U * l; v = V * l; }
      let lo = 1e9, hi = -1e9; for (let i = 0; i < 64; i += 4) { const t = (B[i] - r) * p + (B[i + 1] - g) * u + (B[i + 2] - b) * v; if (t < lo) lo = t; if (t > hi) hi = t; }
      r0 = r + p * lo; g0 = g + u * lo; b0 = b + v * lo; r1 = r + p * hi; g1 = g + u * hi; b1 = b + v * hi;
    }
    const c = (v) => (v <= 0 ? 0 : v >= 254 ? 127 : (v / 2 + 0.25) | 0);
    let a0 = c(r0), a1 = c(g0), a2 = c(b0), e0 = c(r1), e1 = c(g1), e2 = c(b1);
    const d0 = 2 * (e0 - a0), d1 = 2 * (e1 - a1), d2 = 2 * (e2 - a2), dd = d0 * d0 + d1 * d1 + d2 * d2, f = dd ? 15 / dd : 0, o0 = 2 * a0 + 1, o1 = 2 * a1 + 1, o2 = 2 * a2 + 1;
    for (let i = 0; i < 16; i++) { const t = ((B[4 * i] - o0) * d0 + (B[4 * i + 1] - o1) * d1 + (B[4 * i + 2] - o2) * d2) * f + 0.5; IX[i] = t <= 0 ? 0 : t >= 15 ? 15 : t; }
    if (IX[0] > 7) { let t = a0; a0 = e0; e0 = t; t = a1; a1 = e1; e1 = t; t = a2; a2 = e2; e2 = t; for (let i = 0; i < 16; i++) IX[i] = 15 - IX[i]; }
    out[q] = 64 | a0 << 7 | e0 << 14 | a1 << 21 | (e1 & 15) << 28;
    out[q + 1] = e1 >> 4 | a2 << 3 | e2 << 10 | 127 << 17 | 127 << 24 | 1 << 31;
    out[q + 2] = 1 | IX[0] << 1 | IX[1] << 4 | IX[2] << 8 | IX[3] << 12 | IX[4] << 16 | IX[5] << 20 | IX[6] << 24 | IX[7] << 28;
    out[q + 3] = IX[8] | IX[9] << 4 | IX[10] << 8 | IX[11] << 12 | IX[12] << 16 | IX[13] << 20 | IX[14] << 24 | IX[15] << 28;
  }
  return new Uint8Array(out.buffer);
}
function bc4(c, out, q) {   // channel c of the block B
  let lo = 255, hi = 0; for (let i = c; i < 64; i += 4) { const v = B[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
  out[q] = hi; out[q + 1] = lo; if (hi === lo) return; const f = 7 / (hi - lo); let a = 0, b = 0;
  for (let i = 0; i < 8; i++) { const k = ((hi - B[4 * i + c]) * f + 0.5) | 0; a |= (k === 0 ? 0 : k === 7 ? 1 : k + 1) << (3 * i); }
  for (let i = 0; i < 8; i++) { const k = ((hi - B[4 * i + 32 + c]) * f + 0.5) | 0; b |= (k === 0 ? 0 : k === 7 ? 1 : k + 1) << (3 * i); }
  out[q + 2] = a; out[q + 3] = a >> 8; out[q + 4] = a >> 16; out[q + 5] = b; out[q + 6] = b >> 8; out[q + 7] = b >> 16;
}
/** two layers: r, g (the normal) and b, a (curvature, coverage) */
export function bc5x2(s, w, h) {
  const W = (w + 3) >> 2, H = (h + 3) >> 2, L = W * H * 16, out = new Uint8Array(2 * L); let q = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++, q += 16) { block(s, w, h, x * 4, y * 4, B); bc4(0, out, q); bc4(1, out, q + 8); bc4(2, out, L + q); bc4(3, out, L + q + 8); }
  return out;
}
export function pack(im, enc) { im.mips = im.mips.map((m) => ({ width: m.width, height: m.height, data: enc(m.data, m.width, m.height) })); im.data = null; im.bc = 1; return im; }
/** without the block formats: the same two layers as plain bytes, level 0 (the graphics chip makes the rest) */
export function rg2(im) { const s = im.data, n = im.width * im.height, d = new Uint8Array(4 * n); for (let i = 0; i < n; i++) { d[2 * i] = s[4 * i]; d[2 * i + 1] = s[4 * i + 1]; d[2 * (n + i)] = s[4 * i + 2]; d[2 * (n + i) + 1] = s[4 * i + 3]; } return { width: im.width, height: im.height, data: d }; }
