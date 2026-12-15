// The woodland floor mask of the Strawberry Creek corridor (data.js MASK, 1 m cells): shared by this module and by the creek
// module, which uses it to put the same litter and ivy on its own ravine ground.
import { MASK } from './data.js?v=1';

let MK = null;
function mask() {
  if (MK) return MK;
  const b = Uint8Array.from(atob(MASK.rle), (c) => c.charCodeAt(0)), a = new Uint8Array(MASK.w * MASK.h);
  let o = 0; for (let k = 0; k < b.length; k += 2) { a.fill(b[k], o, o + b[k + 1]); o += b[k + 1]; }
  return (MK = a);
}
function cellAt(x, z) {
  const j = Math.floor(x - MASK.x0), i = Math.floor(z - MASK.z0);
  return i < 0 || j < 0 || i >= MASK.h || j >= MASK.w ? 0 : mask()[i * MASK.w + j];
}
// floor type of the cell at (x, z): 0 none, 1 broadleaf litter + ivy, 2 redwood duff, 3 eucalyptus litter
export const typeAt = (x, z) => cellAt(x, z) & 3;
// true on or next to a walk or road (woodland floor, but no shrubs)
export const walkAt = (x, z) => (cellAt(x, z) & 4) !== 0;
// bilinear weights of the three floor types at a point (cell centres at +0.5); out = [litter, duff, euc]
export function weights(x, z, out = [0, 0, 0]) {
  out[0] = out[1] = out[2] = 0;
  const fx = x - MASK.x0 - 0.5, fz = z - MASK.z0 - 0.5, j = Math.floor(fx), i = Math.floor(fz), s = fx - j, t = fz - i;
  const add = (di, dj, w) => { const v = typeAt(MASK.x0 + j + dj + 0.5, MASK.z0 + i + di + 0.5); if (v) out[v - 1] += w; };
  add(0, 0, (1 - s) * (1 - t)); add(0, 1, s * (1 - t)); add(1, 0, (1 - s) * t); add(1, 1, s * t);
  return out;
}
export const MASK_BOX = [MASK.x0, MASK.z0, MASK.x0 + MASK.w, MASK.z0 + MASK.h];
