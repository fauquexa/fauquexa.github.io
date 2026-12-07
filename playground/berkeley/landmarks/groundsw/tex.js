// Canvas textures for the central-campus grounds (no photo textures).
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';
// memoised per distinct argument list; callers get clones that share the drawn canvas (see lib/texmemo.js)
export const brickPaverTex = memoTex(brickPaverTex_raw, true);
export const dgTex = memoTex(dgTex_raw, true);
export const mulchTex = memoTex(mulchTex_raw, true);
export const litterTex = memoTex(litterTex_raw, true);
export const paverTex = memoTex(paverTex_raw, true);
export const asphaltTex = memoTex(asphaltTex_raw, true);
export const plazaTex = memoTex(plazaTex_raw, true);
export const settTex = memoTex(settTex_raw, true);
export const lawnTex = memoTex(lawnTex_raw, true);
export const trackTex = memoTex(trackTex_raw, true);
export const courtTex = memoTex(courtTex_raw, true);
export const turfTex = memoTex(turfTex_raw, true);
export const whiteTex = memoTex(whiteTex_raw, true);
export const chainTex = memoTex(chainTex_raw, true);

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function toTex(c, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}
const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));

// red clay brick pavers, running bond (bricks 0.2 x 0.1 m); 512 px = 1.6 m -> repeat 1/1.6
function brickPaverTex_raw(seed = 5) {
  const S = 512, c = canvas(S, S), g = c.getContext('2d'), R = rng(seed), px = S / 1.6;
  const bw = 0.2 * px, bh = 0.1 * px;
  g.fillStyle = '#8f8478'; g.fillRect(0, 0, S, S);                 // sand joints
  for (let r = 0; r * bh < S; r++) for (let k = -1; k * bw < S; k++) {
    const x = k * bw + (r % 2) * bw / 2, y = r * bh, t = R();
    const base = t < 0.15 ? [128, 66, 52] : t < 0.3 ? [168, 92, 70] : [150, 80, 62];
    const j = (R() - 0.5) * 24;
    g.fillStyle = `rgb(${clamp(base[0] + j)},${clamp(base[1] + j * 0.7)},${clamp(base[2] + j * 0.6)})`;
    g.fillRect(x + 1.2, y + 1.2, bw - 2.4, bh - 2.4);
  }
  for (let i = 0; i < 9000; i++) { const v = (R() - 0.5) * 40; g.fillStyle = `rgba(${v > 0 ? '255,240,220' : '20,10,0'},${Math.abs(v) / 400})`; g.fillRect(R() * S, R() * S, 2, 2); }
  return toTex(c);
}
// decomposed granite / compacted fines (tan, speckled); 512 px = 2 m
function dgTex_raw(seed = 7) {
  const S = 512, c = canvas(S, S), g = c.getContext('2d'), R = rng(seed);
  g.fillStyle = 'rgb(178,156,124)'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 30000; i++) { const k = (R() - 0.5) * 60, s = 0.8 + R() * 2.4; g.fillStyle = `rgb(${clamp(178 + k)},${clamp(156 + k)},${clamp(124 + k * 0.9)})`; g.fillRect(R() * S, R() * S, s, s); }
  return toTex(c);
}
// shredded bark mulch (planting beds); 512 px = 2 m
function mulchTex_raw(seed = 9) {
  const S = 512, c = canvas(S, S), g = c.getContext('2d'), R = rng(seed);
  g.fillStyle = 'rgb(84,60,42)'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 16000; i++) {
    const k = (R() - 0.5) * 70, s = 1 + R() * 4;
    g.fillStyle = `rgb(${clamp(96 + k)},${clamp(68 + k * 0.8)},${clamp(46 + k * 0.6)})`;
    g.save(); g.translate(R() * S, R() * S); g.rotate(R() * 6.28); g.fillRect(-s * 1.8, -s * 0.4, s * 3.6, s * 0.8); g.restore();
  }
  // a few low plants
  for (let i = 0; i < 60; i++) { const x = R() * S, y = R() * S, r = 6 + R() * 16; g.fillStyle = `rgba(${60 + R() * 30},${90 + R() * 40},${50 + R() * 20},0.55)`; g.beginPath(); g.arc(x, y, r, 0, 6.28); g.fill(); }
  return toTex(c);
}
// woodland floor under the groves: leaf litter, needles, patches of ivy; 512 px = 3 m
function litterTex_raw(seed = 13) {
  const S = 512, c = canvas(S, S), g = c.getContext('2d'), R = rng(seed);
  g.fillStyle = 'rgb(92,80,58)'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 90; i++) { const x = R() * S, y = R() * S, r = 20 + R() * 60; g.fillStyle = `rgba(${52 + R() * 20},${74 + R() * 26},${40 + R() * 14},0.55)`; g.beginPath(); g.arc(x, y, r, 0, 6.28); g.fill(); }
  for (let i = 0; i < 14000; i++) {
    const k = (R() - 0.5) * 60, s = 1 + R() * 3.5, t = R();
    g.fillStyle = t < 0.3 ? `rgb(${clamp(60 + k)},${clamp(86 + k)},${clamp(46 + k * 0.5)})` : `rgb(${clamp(118 + k)},${clamp(96 + k * 0.8)},${clamp(64 + k * 0.6)})`;
    g.save(); g.translate(R() * S, R() * S); g.rotate(R() * 6.28); g.fillRect(-s * 1.5, -s * 0.5, s * 3, s); g.restore();
  }
  return toTex(c);
}
// grey concrete paver blocks (0.3 x 0.3 m, stack bond); 512 px = 1.8 m
function paverTex_raw(seed = 3) {
  const S = 512, c = canvas(S, S), g = c.getContext('2d'), R = rng(seed), px = S / 1.8, b = 0.3 * px;
  g.fillStyle = '#9b968c'; g.fillRect(0, 0, S, S);
  for (let r = 0; r * b < S; r++) for (let k = 0; k * b < S; k++) {
    const j = (R() - 0.5) * 18; g.fillStyle = `rgb(${clamp(196 + j)},${clamp(190 + j)},${clamp(178 + j)})`; g.fillRect(k * b + 1.5, r * b + 1.5, b - 3, b - 3);
  }
  for (let i = 0; i < 12000; i++) { const v = (R() - 0.5) * 40; g.fillStyle = `rgba(${v > 0 ? '255,255,250' : '30,30,30'},${Math.abs(v) / 380})`; g.fillRect(R() * S, R() * S, 2, 2); }
  return toTex(c);
}
// weathered campus asphalt (bleached light grey with aggregate, faint patches); 512 px = 4 m
function asphaltTex_raw(seed = 21) {
  const S = 512, c = canvas(S, S), g = c.getContext('2d'), R = rng(seed);
  g.fillStyle = 'rgb(142,141,136)'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 40; i++) { const x = R() * S, y = R() * S, r = 30 + R() * 90, k = (R() - 0.5) * 18; g.fillStyle = `rgba(${clamp(142 + k)},${clamp(141 + k)},${clamp(136 + k)},0.35)`; g.beginPath(); g.arc(x, y, r, 0, 6.28); g.fill(); }
  for (let i = 0; i < 52000; i++) { const k = (R() - 0.5) * 70, s = 0.7 + R() * 1.8; g.fillStyle = `rgb(${clamp(142 + k)},${clamp(141 + k)},${clamp(137 + k)})`; g.fillRect(R() * S, R() * S, s, s); }
  // a few dark crack-seal lines
  g.strokeStyle = 'rgba(40,40,40,0.45)'; g.lineWidth = 2;
  for (let i = 0; i < 4; i++) { g.beginPath(); let x = R() * S, y = R() * S; g.moveTo(x, y); for (let k = 0; k < 8; k++) { x += (R() - 0.5) * 70; y += (R() - 0.3) * 40; g.lineTo(x, y); } g.stroke(); }
  return toTex(c);
}

// Sproul-Plaza style scored concrete (warm light grey, 3 m saw-cut grid, sparse stains); 512 px = 3 m
function plazaTex_raw(seed = 31) {
  const S = 512, c = canvas(S, S), g = c.getContext('2d'), R = rng(seed);
  g.fillStyle = 'rgb(190,184,172)'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 26000; i++) { const k = (R() - 0.5) * 46, s = 0.8 + R() * 2; g.fillStyle = `rgb(${clamp(190 + k)},${clamp(184 + k)},${clamp(172 + k)})`; g.fillRect(R() * S, R() * S, s, s); }
  for (let i = 0; i < 18; i++) { const x = R() * S, y = R() * S, r = 20 + R() * 60; g.fillStyle = `rgba(120,110,95,${0.03 + R() * 0.05})`; g.beginPath(); g.arc(x, y, r, 0, 6.28); g.fill(); }
  g.strokeStyle = 'rgba(70,66,58,0.55)'; g.lineWidth = 2; g.strokeRect(1, 1, S - 2, S - 2);
  return toTex(c);
}
// granite-sett style dark grey cobble band; 512 px = 1.6 m
function settTex_raw(seed = 33) {
  const S = 512, c = canvas(S, S), g = c.getContext('2d'), R = rng(seed), b = S / 10;
  g.fillStyle = '#6f6c66'; g.fillRect(0, 0, S, S);
  for (let r = 0; r < 10; r++) for (let k = -1; k < 10; k++) { const j = (R() - 0.5) * 30, x = k * b + (r % 2) * b / 2; g.fillStyle = `rgb(${clamp(138 + j)},${clamp(134 + j)},${clamp(128 + j)})`; g.fillRect(x + 1.5, r * b + 1.5, b - 3, b - 3); }
  return toTex(c);
}
// short mown lawn (draped lawn polygons); 512 px = 3 m
function lawnTex_raw(seed = 35) {
  const S = 512, c = canvas(S, S), g = c.getContext('2d'), R = rng(seed);
  g.fillStyle = 'rgb(84,122,52)'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 40; i++) { const x = R() * S, y = R() * S, r = 30 + R() * 80, k = (R() - 0.5) * 24; g.fillStyle = `rgba(${clamp(84 + k)},${clamp(122 + k)},${clamp(52 + k * 0.5)},0.35)`; g.beginPath(); g.arc(x, y, r, 0, 6.28); g.fill(); }
  for (let i = 0; i < 30000; i++) { const k = (R() - 0.5) * 50; g.fillStyle = `rgb(${clamp(84 + k)},${clamp(124 + k)},${clamp(52 + k * 0.6)})`; g.fillRect(R() * S, R() * S, 1.3, 2.4); }
  return toTex(c);
}

// ---- sports surfaces (west grounds)
// running track: rubberised, warm tan like the Edwards Stadium track in the aerial; 512 px = 4 m
function trackTex_raw(seed = 41) {
  const S = 512, c = canvas(S, S), g = c.getContext('2d'), R = rng(seed);
  g.fillStyle = 'rgb(190,150,100)'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 36000; i++) { const k = (R() - 0.5) * 38, s = 0.8 + R() * 1.6; g.fillStyle = `rgb(${clamp(190 + k)},${clamp(150 + k * 0.8)},${clamp(100 + k * 0.6)})`; g.fillRect(R() * S, R() * S, s, s); }
  return toTex(c);
}
// acrylic hard court, blue or green; 512 px = 4 m
function courtTex_raw(rgb, seed = 43) {
  const S = 512, c = canvas(S, S), g = c.getContext('2d'), R = rng(seed);
  g.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 30000; i++) { const k = (R() - 0.5) * 22, s = 0.8 + R() * 1.4; g.fillStyle = `rgb(${clamp(rgb[0] + k)},${clamp(rgb[1] + k)},${clamp(rgb[2] + k)})`; g.fillRect(R() * S, R() * S, s, s); }
  return toTex(c);
}
// mown sports turf with alternating mowing stripes; 512 px = 5 m (stripes 1.25 m)
function turfTex_raw(seed = 47) {
  const S = 512, c = canvas(S, S), g = c.getContext('2d'), R = rng(seed);
  for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? 'rgb(74,118,52)' : 'rgb(84,128,58)'; g.fillRect(0, i * S / 4, S, S / 4); }
  for (let i = 0; i < 30000; i++) { const k = (R() - 0.5) * 36; g.fillStyle = `rgba(${clamp(80 + k)},${clamp(124 + k)},${clamp(56 + k * 0.5)},0.7)`; g.fillRect(R() * S, R() * S, 1.3, 2.2); }
  return toTex(c);
}
function whiteTex_raw() { const c = canvas(8, 8), g = c.getContext('2d'); g.fillStyle = 'rgb(236,236,230)'; g.fillRect(0, 0, 8, 8); return toTex(c); }
// chain-link fence panel (diamond mesh on transparent ground); 128 px = 0.5 m
function chainTex_raw() {
  const S = 128, c = canvas(S, S), g = c.getContext('2d');
  g.clearRect(0, 0, S, S); g.strokeStyle = 'rgba(120,124,126,0.95)'; g.lineWidth = 2.2;
  for (let k = -2; k <= 4; k++) { g.beginPath(); g.moveTo(k * S / 2, 0); g.lineTo(k * S / 2 + S, S); g.stroke(); g.beginPath(); g.moveTo(k * S / 2 + S, 0); g.lineTo(k * S / 2, S); g.stroke(); }
  const t = toTex(c, true); return t;
}
