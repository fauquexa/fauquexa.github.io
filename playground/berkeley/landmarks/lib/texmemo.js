// Memoised canvas textures (perf group C). Every landmark module builds a day, a dusk and a night variant, and most of
// their canvas textures look the same in all three. memoTex(fn) draws a texture once per distinct argument list and hands
// every caller a clone: the clone shares the drawn canvas (one GPU upload), but has its own repeat / offset / wrap, so a
// caller that sets those on its texture cannot disturb another. Textures that differ by phase take the phase as an
// argument (`lit`, `night`), so they are keyed by it and each is drawn once.
// Rules: arguments must be plain data (a function argument bypasses the memo); results may be a Texture, an array or a
// plain object of those, or a promise of them.
import * as THREE from 'three';
void THREE;
// Texture.clone() bumps source.version, which would re-upload an already uploaded canvas: put it back
const cloneTex = (t) => { const sv = t.source.version; const c = t.clone(); t.source.version = sv; return c; };
const dup = (v) => {
  if (!v) return v;
  if (v.isTexture) return cloneTex(v);
  if (Array.isArray(v)) return v.map(dup);
  if (Object.getPrototypeOf(v) === Object.prototype) { const o = {}; for (const k in v) o[k] = dup(v[k]); return o; }
  return v;
};
// shared = true: the cache is keyed by the function's source text, so copies of the same function in different modules (the
// grounds* tex.js files are copies of each other) draw one canvas between them. Only for files that really are copies.
const SHARED = new Map();
const NOMEMO = /[?&]nomemo=1/.test((globalThis.location && location.search) || '');   // berkeley.html?nomemo=1: the old behaviour, for A/B timing
export const cloneTexture = cloneTex;
export function memoTex(fn, shared = false) {
  let cache = new Map();
  if (shared) { const k = fn.toString(); cache = SHARED.get(k) || SHARED.set(k, cache).get(k); }
  return (...args) => {
    if (NOMEMO || globalThis.__NOMEMO || args.some((a) => typeof a === 'function')) return fn(...args);   // ?nomemo=1 times the old behaviour
    const key = JSON.stringify(args);
    let e = cache.get(key);
    if (e === undefined) cache.set(key, e = fn(...args));
    return e && typeof e.then === 'function' ? e.then(dup) : dup(e);
  };
}
