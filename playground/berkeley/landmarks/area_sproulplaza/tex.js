// Canvas textures for the Sproul Plaza area (procedural only).
import * as THREE from 'three';
import { memoTex } from '../lib/texmemo.js';
import { rng } from '../doe/tex.js?v=2';

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const done = (c, srgb = true, repeat = true) => {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; return t;
};

// cast-iron tree grate, 1 texture = one grate (radial slots round a round opening)
export const grateTex = memoTex(() => {
  const c = canvas(256, 256), g = c.getContext('2d');
  g.fillStyle = '#2c2a27'; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#151412'; g.lineWidth = 3;
  for (let r = 50; r < 128; r += 14) { g.beginPath(); g.arc(128, 128, r, 0, Math.PI * 2); g.stroke(); }
  for (let a = 0; a < 48; a++) { const t = a / 48 * Math.PI * 2; g.beginPath(); g.moveTo(128 + Math.cos(t) * 48, 128 + Math.sin(t) * 48); g.lineTo(128 + Math.cos(t) * 180, 128 + Math.sin(t) * 180); g.stroke(); }
  g.fillStyle = '#4a3d30'; g.beginPath(); g.arc(128, 128, 40, 0, Math.PI * 2); g.fill();     // soil round the trunk
  g.strokeStyle = '#3d3a35'; g.lineWidth = 8; g.strokeRect(4, 4, 248, 248);                  // frame
  return done(c, true, false);
});

// bulletin kiosk: layers of flyers on a board (u wraps once round the kiosk)
export const flyerTex = memoTex((seed) => {
  const c = canvas(512, 256), g = c.getContext('2d'), R = rng(seed);
  g.fillStyle = '#b89a6e'; g.fillRect(0, 0, 512, 256);
  const cols = ['#f4f1e6', '#f7e65a', '#f29bb6', '#8fd0f0', '#f6a04a', '#ffffff', '#b8e08a', '#e8e0d0', '#f0f0f0', '#ff6a5a'];
  for (let i = 0; i < 260; i++) {
    const w = 18 + R() * 46, h = 24 + R() * 52, x = R() * 512 - 10, y = 20 + R() * 200;
    g.save(); g.translate(x, y); g.rotate((R() - 0.5) * 0.25);
    g.fillStyle = cols[Math.floor(R() * cols.length)]; g.fillRect(-w / 2, -h / 2, w, h);
    g.fillStyle = 'rgba(20,20,20,0.75)';
    for (let k = 0; k < 4; k++) g.fillRect(-w / 2 + 3, -h / 2 + 4 + k * (h / 5), (w - 6) * (0.4 + R() * 0.6), Math.max(1.5, h / 14));
    g.restore();
  }
  g.fillStyle = '#20302a'; g.fillRect(0, 0, 512, 14); g.fillRect(0, 242, 512, 14);
  return done(c);
});

// a club-table banner / A-frame sign face: colour field and block lettering
export const bannerTex = memoTex((seed) => {
  const c = canvas(256, 128), g = c.getContext('2d'), R = rng(seed + 7);
  const bg = ['#1d3d7a', '#fdb515', '#ffffff', '#8a1b2b', '#2b6e3f', '#ececec', '#5a2b82'][seed % 7];
  g.fillStyle = bg; g.fillRect(0, 0, 256, 128);
  const fg = bg === '#ffffff' || bg === '#ececec' || bg === '#fdb515' ? '#1d2a4a' : '#ffffff';
  g.fillStyle = fg;
  for (let line = 0; line < 2; line++) {
    let x = 16; const y = 26 + line * 48, h = line ? 22 : 30;
    while (x < 240) { const w = 8 + R() * 18; if (x + w > 240) break; g.fillRect(x, y, w, h); x += w + 4 + (R() < 0.2 ? 10 : 0); }
  }
  return done(c);
});

// brick pavers in running bond (for the Sather Gate apron), 1 texture = 1.6 m
export const brickTex = memoTex(() => {
  const c = canvas(512, 512), g = c.getContext('2d'), R = rng(5);
  g.fillStyle = '#8d8173'; g.fillRect(0, 0, 512, 512);
  const bw = 64, bh = 32;
  for (let j = 0; j < 16; j++) for (let i = -1; i < 9; i++) {
    const x = i * bw + (j % 2 ? bw / 2 : 0), y = j * bh, v = R();
    const r = 150 + v * 40, gg = 72 + v * 22, b = 58 + v * 18;
    g.fillStyle = `rgb(${r | 0},${gg | 0},${b | 0})`; g.fillRect(x + 2, y + 2, bw - 4, bh - 4);
  }
  return done(c);
});

// the Golden Bear's patinated gilt (streaky bronze-gold)
export const giltTex = memoTex(() => {
  const c = canvas(128, 128), g = c.getContext('2d'), R = rng(3);
  g.fillStyle = '#b08a3a'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 400; i++) { g.fillStyle = R() < 0.5 ? 'rgba(90,70,30,0.25)' : 'rgba(230,200,120,0.25)'; g.fillRect(R() * 128, R() * 128, 2 + R() * 6, 1 + R() * 3); }
  return done(c);
});

// Sather Gate grilles (alpha-tested): verdigris bars with scrolls; 1 texture = 2.4 m
function grillePattern(g, W, H, k) {
  g.strokeStyle = '#4f8a78'; g.lineCap = 'round';
  g.lineWidth = 5 * k; g.strokeRect(3 * k, 3 * k, W - 6 * k, H - 6 * k);
  g.lineWidth = 4 * k;
  for (let x = 16 * k; x < W; x += 21 * k) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
  g.lineWidth = 3 * k;
  for (const y of [H * 0.18, H * 0.5, H * 0.82]) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  g.lineWidth = 2.5 * k;
  for (let x = 26 * k; x < W; x += 42 * k) for (const y of [H * 0.34, H * 0.66]) {
    g.beginPath(); g.arc(x - 6 * k, y, 9 * k, 0, Math.PI * 1.6); g.stroke();
    g.beginPath(); g.arc(x + 6 * k, y, 9 * k, Math.PI, Math.PI * 2.6); g.stroke();
  }
}
export const grilleTex = memoTex(() => {
  const c = canvas(256, 256), g = c.getContext('2d');
  grillePattern(g, 256, 256, 1);
  return done(c);
});
// the central arch's spandrels: grille outside the elliptical opening (plane: u across the 5.8 m span, v from the springing
// line up 1.8 m; the opening is the ellipse centred on the bottom middle, radii 2.62 m x 1.62 m)
export const archGrilleTex = memoTex(() => {
  const c = canvas(512, 160), g = c.getContext('2d');
  grillePattern(g, 512, 160, 0.9);
  g.globalCompositeOperation = 'destination-out';
  g.beginPath(); g.ellipse(256, 160, 512 * 2.62 / 5.8, 160 * 1.66 / 1.8, 0, 0, Math.PI * 2); g.fill();
  g.globalCompositeOperation = 'source-over';
  const t = done(c, true, false); return t;
});

// Lower Sproul: red brick in herringbone, crossed by light concrete bands every 4.8 m (1 texture = 4.8 m)
export const bandBrickTex = memoTex(() => {
  const c = canvas(1024, 1024), g = c.getContext('2d'), R = rng(9);
  g.fillStyle = '#7d7064'; g.fillRect(0, 0, 1024, 1024);
  const L = 42, W = 21;                       // brick 20 x 10 cm at 1024 px = 4.8 m
  for (let j = -2; j < 1024 / W + 2; j++) for (let i = -2; i < 1024 / L + 2; i++) {
    const v = R(), col = `rgb(${(150 + v * 45) | 0},${(70 + v * 28) | 0},${(55 + v * 20) | 0})`;
    g.fillStyle = col;
    const x = i * L + (j % 2) * W, y = j * W;
    if ((i + j) % 2) g.fillRect(x + 1.5, y + 1.5, L - 3, W - 3); else g.fillRect(x + 1.5, y + 1.5, W - 3, L - 3);
  }
  g.fillStyle = '#b9b3a8'; g.fillRect(0, 0, 1024, 52); g.fillRect(0, 0, 52, 1024);   // 25 cm concrete bands on two sides of the tile
  g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, 52, 1024, 2); g.fillRect(52, 0, 2, 1024);
  return done(c);
});
