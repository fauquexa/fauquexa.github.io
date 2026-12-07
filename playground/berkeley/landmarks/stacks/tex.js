// Canvas textures for the Gardner Stacks roof garden (procedural; no photos).
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';
// memoised per distinct argument list; callers get clones that share the drawn canvas (see lib/texmemo.js)
export const pavingTex = memoTex(pavingTex_raw);
export const panelTex = memoTex(panelTex_raw);
export const gratingTex = memoTex(gratingTex_raw);
export const frostedTex = memoTex(frostedTex_raw);

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const tex = (c, srgb = true) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
function speckle(g, w, h, n, R, cols) { for (let i = 0; i < n; i++) { g.fillStyle = cols[(R() * cols.length) | 0]; g.fillRect(R() * w, R() * h, 1 + R() * 1.5, 1 + R() * 1.5); } }

// roof paving: light concrete squares framed by red-brown brick bands (stack bond), one tile = PAVE_M metres
export const PAVE_M = 3.6;
function pavingTex_raw() {
  const N = 512, c = canvas(N, N), g = c.getContext('2d'), R = rng(77), px = N / PAVE_M, band = Math.round(0.55 * px);
  g.fillStyle = '#d8d2c9'; g.fillRect(0, 0, N, N);
  speckle(g, N, N, 9000, R, ['#cbc4ba', '#e2ddd5', '#c6bfb4', '#ddd6cc']);
  // score joints in the concrete (each square split in four)
  g.strokeStyle = 'rgba(110,100,90,0.35)'; g.lineWidth = 1.5;
  for (const p of [band + (N - band) / 2]) { g.beginPath(); g.moveTo(p, band); g.lineTo(p, N); g.moveTo(band, p); g.lineTo(N, p); g.stroke(); }
  // brick bands along the top and left edges of the tile
  const brick = (x, y, w, h) => { g.fillStyle = ['#8e4334', '#9a4b3a', '#84402f', '#a0503d'][(R() * 4) | 0]; g.fillRect(x + 1, y + 1, w - 2, h - 2); };
  g.fillStyle = '#6d5a4e'; g.fillRect(0, 0, N, band); g.fillRect(0, 0, band, N);
  const bl = Math.round(0.2 * px), bw = band / 2;          // 200 x 100 mm pavers, two courses across the band
  for (let x = 0; x < N; x += bl) for (let r = 0; r < 2; r++) brick(x, r * bw, bl, bw);
  for (let y = band; y < N; y += bl) for (let r = 0; r < 2; r++) brick(r * bw, y, bw, bl);
  return tex(c);
}

// precast concrete wall panels: warm white with fine aggregate, vertical joints every 1.5 m, a horizontal joint every 3 m
export const PANEL_M = 3.0;
function panelTex_raw() {
  const N = 512, c = canvas(N, N), g = c.getContext('2d'), R = rng(91), px = N / PANEL_M;
  g.fillStyle = '#ece6df'; g.fillRect(0, 0, N, N);
  speckle(g, N, N, 14000, R, ['#e2dbd2', '#f4efe9', '#dcd3c9', '#e8ded6', '#d6cdc4']);
  g.fillStyle = 'rgba(90,80,72,0.55)';
  for (const x of [0, 1.5 * px]) g.fillRect(x, 0, 2, N);
  g.fillRect(0, 0, N, 2);
  return tex(c);
}

// steel grating (vents, drains)
function gratingTex_raw() {
  const N = 128, c = canvas(N, N), g = c.getContext('2d');
  g.fillStyle = '#1f2221'; g.fillRect(0, 0, N, N);
  g.fillStyle = '#7d8380';
  for (let i = 0; i < N; i += 16) { g.fillRect(i, 0, 4, N); g.fillRect(0, i, N, 3); }
  return tex(c);
}

// frosted clerestory glass with a faint leaf pattern (the drum of the round skylight)
function frostedTex_raw() {
  const N = 256, c = canvas(N, N), g = c.getContext('2d'), R = rng(5);
  g.fillStyle = '#a9c4bd'; g.fillRect(0, 0, N, N);
  g.strokeStyle = 'rgba(235,245,240,0.35)'; g.lineWidth = 2;
  for (let i = 0; i < 26; i++) { const x = R() * N, y = R() * N, a = R() * 6.28, l = 20 + R() * 40; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a + 0.6) * l * 0.6, y + Math.sin(a + 0.6) * l * 0.6, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  return tex(c);
}
