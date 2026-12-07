// Canvas textures for landmarks/roads (no photo textures).
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';
// memoised per distinct argument list; callers get clones that share the drawn canvas (see lib/texmemo.js)
export const lawnTex = memoTex(lawnTex_raw);
export const paintTex = memoTex(paintTex_raw);

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function toTex(c, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}
const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));

// mown grass of the medians and roundabout islands (same colour family as the grounds' lawns); 512 px = 3 m
function lawnTex_raw(seed = 41) {
  const S = 512, c = canvas(S, S), g = c.getContext('2d'), R = rng(seed);
  g.fillStyle = 'rgb(84,122,52)'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 40; i++) { const x = R() * S, y = R() * S, r = 30 + R() * 80, k = (R() - 0.5) * 24; g.fillStyle = `rgba(${clamp(84 + k)},${clamp(122 + k)},${clamp(52 + k * 0.5)},0.35)`; g.beginPath(); g.arc(x, y, r, 0, 6.28); g.fill(); }
  for (let i = 0; i < 30000; i++) { const k = (R() - 0.5) * 50; g.fillStyle = `rgb(${clamp(84 + k)},${clamp(124 + k)},${clamp(52 + k * 0.6)})`; g.fillRect(R() * S, R() * S, 1.3, 2.4); }
  return toTex(c);
}

// road paint: worn thermoplastic, a little speckle so large crosswalks do not read as flat plastic; 256 px = 1 m
function paintTex_raw(seed = 7) {
  const S = 256, c = canvas(S, S), g = c.getContext('2d'), R = rng(seed);
  g.fillStyle = 'rgb(236,236,230)'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 2500; i++) { const k = R(); g.fillStyle = k < 0.5 ? 'rgba(150,150,150,0.25)' : 'rgba(255,255,255,0.3)'; g.fillRect(R() * S, R() * S, 1 + R() * 2, 1 + R() * 2); }
  return toTex(c);
}
