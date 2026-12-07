// Canvas textures for the Valley Life Sciences Building model (no photo textures).
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';
// memoised per distinct argument list; callers get clones that share the drawn canvas (see lib/texmemo.js)
export const fluteTex = memoTex(fluteTex_raw);
export const capitalTex = memoTex(capitalTex_raw);
export const windowTex = memoTex(windowTex_raw);
export const smallWindowTex = memoTex(smallWindowTex_raw);
export const latticeTex = memoTex(latticeTex_raw);
export const friezeTex = memoTex(friezeTex_raw);
export const plateTex = memoTex(plateTex_raw);
export const dentilTex = memoTex(dentilTex_raw);
export const spandrelTex = memoTex(spandrelTex_raw);
export const reliefTex = memoTex(reliefTex_raw);
export const floorTex = memoTex(floorTex_raw);
export const woodPanelTex = memoTex(woodPanelTex_raw);
export const gridGlassTex = memoTex(gridGlassTex_raw);
export const apronTex = memoTex(apronTex_raw);
export const concreteTex = memoTex(concreteTex_raw);

function canvasTex(w, h, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; t.needsUpdate = true; return t;
}
const WALL = '#dcd8cb', WALL_D = '#a9a597', WALL_L = '#efece2';

// vertical fluting on the pier fronts (UV 0..1 across one pier, 7 flutes)
function fluteTex_raw() {
  return canvasTex(256, 16, (g, w, h) => {
    g.fillStyle = WALL; g.fillRect(0, 0, w, h);
    const n = 7, m = 22, fw = (w - 2 * m) / n;
    for (let i = 0; i < n; i++) {
      const x0 = m + i * fw, grd = g.createLinearGradient(x0, 0, x0 + fw, 0);
      grd.addColorStop(0, 'rgba(60,55,45,0.55)'); grd.addColorStop(0.35, 'rgba(60,55,45,0.12)'); grd.addColorStop(0.8, 'rgba(255,255,255,0.18)'); grd.addColorStop(1, 'rgba(255,255,255,0.3)');
      g.fillStyle = grd; g.fillRect(x0, 0, fw, h);
    }
    g.fillStyle = 'rgba(70,65,55,0.35)'; g.fillRect(0, 0, 6, h); g.fillRect(w - 6, 0, 6, h);
  }, { repeat: false });
}

// pier capital: palmette (anthemion) between two volutes (UV 0..1 over the capital front)
function capitalTex_raw() {
  return canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = WALL_L; g.fillRect(0, 0, w, h);
    g.fillStyle = WALL_D; g.fillRect(0, h - 14, w, 14); g.fillRect(0, 0, w, 8);
    g.strokeStyle = '#8f8b7d'; g.lineWidth = 5;
    for (const s of [-1, 1]) { g.beginPath(); for (let a = 0; a < 9; a += 0.2) { const r = 3 + a * 3.6; g.lineTo(w / 2 + s * (w * 0.36 + r * Math.cos(a) * 0.55 * s * s) , h * 0.48 + r * Math.sin(a) * 0.55); } g.stroke(); }
    g.fillStyle = '#9a9588';
    for (let k = -4; k <= 4; k++) { g.save(); g.translate(w / 2, h - 18); g.rotate(k * 0.3); g.beginPath(); g.ellipse(0, -34, 8, 36 - Math.abs(k) * 2.2, 0, 0, 7); g.fill(); g.restore(); }
  }, { repeat: false });
}

// tall steel window: 4 columns of lights with a heavy centre mullion, 16 rows (UV 0..1 over the opening)
function windowTex_raw({ lit = false, seed = 3 } = {}) {
  return canvasTex(256, 1024, (g, w, h) => {
    const R = rng(seed);
    if (lit) {
      g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
      for (const [y0, y1] of [[0.02, 0.3], [0.36, 0.64], [0.7, 0.98]]) { if (R() < 0.25) continue; const grd = g.createLinearGradient(0, y0 * h, 0, y1 * h); grd.addColorStop(0, '#ffe7b0'); grd.addColorStop(1, '#d99a55'); g.fillStyle = grd; g.fillRect(8, y0 * h, w - 16, (y1 - y0) * h); }
    } else {
      const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, '#46525a'); grd.addColorStop(0.5, '#222a30'); grd.addColorStop(1, '#161b1f');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(180,200,215,0.10)'; g.beginPath(); g.moveTo(0, h * 0.1); g.lineTo(w, 0); g.lineTo(w, h * 0.35); g.lineTo(0, h * 0.5); g.fill();
      for (const y of [0.31, 0.65]) { g.fillStyle = 'rgba(120,110,95,0.22)'; g.fillRect(0, y * h - 6, w, 12); }      // floor slabs seen through the glass
    }
    g.fillStyle = lit ? '#000' : '#3d4144';
    const rows = 16, cols = 4;
    for (let j = 1; j < rows; j++) g.fillRect(0, j * h / rows - 2, w, 4);
    for (let i = 1; i < cols; i++) g.fillRect(i * w / cols - (i === 2 ? 5 : 2), 0, i === 2 ? 10 : 4, h);
    g.fillRect(0, 0, 8, h); g.fillRect(w - 8, 0, 8, h); g.fillRect(0, 0, w, 8); g.fillRect(0, h - 8, w, 8);
  }, { repeat: false });
}

// small attic / generic window: 2 columns x 3 rows
function smallWindowTex_raw({ lit = false, seed = 5, cols = 2, rows = 3 } = {}) {
  return canvasTex(128, 192, (g, w, h) => {
    const R = rng(seed);
    if (lit) { const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, '#ffe3aa'); grd.addColorStop(1, '#d6944d'); g.fillStyle = grd; g.fillRect(0, 0, w, h); }
    else { const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, '#56636b'); grd.addColorStop(1, '#1a2025'); g.fillStyle = grd; g.fillRect(0, 0, w, h); g.fillStyle = `rgba(225,222,210,${0.25 + R() * 0.3})`; g.fillRect(0, 0, w, h * (0.1 + R() * 0.25)); }
    g.fillStyle = lit ? '#3a2a18' : '#3d4144';
    for (let j = 1; j < rows; j++) g.fillRect(0, j * h / rows - 2, w, 4);
    for (let i = 1; i < cols; i++) g.fillRect(i * w / cols - 2, 0, 4, h);
    g.fillRect(0, 0, 6, h); g.fillRect(w - 6, 0, 6, h); g.fillRect(0, 0, w, 6); g.fillRect(0, h - 6, w, 6);
  }, { repeat: false });
}

// diamond lattice grille (the three centre bays and the Chan Shun doorway): tileable, 128 px = 1 m diagonal cell
function latticeTex_raw() {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#12161a'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#4b5053'; g.lineWidth = 7;
    for (const s of [-1, 1]) for (let k = -2; k <= 2; k++) { g.beginPath(); g.moveTo(k * w / 2 * 1, s > 0 ? 0 : h); g.lineTo(k * w / 2 + w * s, s > 0 ? h : 0); g.stroke(); }
    g.strokeStyle = '#8b9093'; g.lineWidth = 2;
    for (const s of [-1, 1]) for (let k = -2; k <= 2; k++) { g.beginPath(); g.moveTo(k * w / 2 - 2, s > 0 ? 0 : h); g.lineTo(k * w / 2 + w * s - 2, s > 0 ? h : 0); g.stroke(); }
  });
}

// frieze tile (2.0 m x 2.2 m): carved band with a rosette in a sunk panel and small square ornaments
function friezeTex_raw() {
  return canvasTex(256, 282, (g, w, h) => {
    g.fillStyle = WALL; g.fillRect(0, 0, w, h);
    g.fillStyle = WALL_D; g.fillRect(0, 0, w, 6); g.fillRect(0, h - 6, w, 6);
    g.strokeStyle = '#a19d8f'; g.lineWidth = 3; g.strokeRect(20, 70, w - 40, h - 140);
    g.fillStyle = '#bdb9ab'; g.beginPath(); g.arc(w / 2, h / 2, 34, 0, 7); g.fill();
    g.fillStyle = '#8e8a7c'; for (let a = 0; a < 8; a++) { g.beginPath(); g.arc(w / 2 + 22 * Math.cos(a * 0.785), h / 2 + 22 * Math.sin(a * 0.785), 9, 0, 7); g.fill(); }
    g.fillStyle = '#d6d2c4'; g.beginPath(); g.arc(w / 2, h / 2, 10, 0, 7); g.fill();
    g.fillStyle = '#9d998b'; g.fillRect(0, 0, 14, 14); g.fillRect(w - 14, 0, 14, 14);
  });
}

// engraved plate: text centred, stone background, dark letters with a light drop edge
function plateTex_raw(text, { w = 2048, h = 160, font = '600 104px "Trajan Pro","Times New Roman",Georgia,serif', ornaments = true, bg = '#dcd8cb' } = {}) {
  return canvasTex(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    if (ornaments) { g.fillStyle = '#8f8b7d'; g.fillRect(14, h / 2 - 9, 18, 18); g.fillRect(w - 32, h / 2 - 9, 18, 18); }
    g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
    const y = h / 2 + 6;
    g.fillStyle = 'rgba(255,255,255,0.7)'; g.fillText(text, w / 2 + 2, y + 3);
    g.fillStyle = '#6a6559'; g.fillText(text, w / 2, y);
  }, { repeat: false });
}

// dentil course under the main cornice (tile 0.5 m wide)
function dentilTex_raw() {
  return canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = WALL_D; g.fillRect(0, 0, w, h);
    g.fillStyle = WALL_L; g.fillRect(0, 0, w, 16);
    g.fillStyle = '#d5d1c3'; g.fillRect(6, 18, 34, 28);
    g.fillStyle = '#85816f'; g.fillRect(40, 18, 18, 28);
    g.fillStyle = '#c9c5b6'; for (let i = 0; i < 4; i++) g.fillRect(2 + i * 16, 50, 11, 12);
  });
}

// spandrel panel under a window bay (4 m x 2 m): sunk panel with a roundel (variant 0..3: fish, shell, crab, bird) and leaf strips
function spandrelTex_raw(variant = 0) {
  return canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = WALL; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#a7a395'; g.lineWidth = 3; g.strokeRect(10, 8, w - 20, h - 16);
    g.fillStyle = '#c6c2b4'; g.fillRect(12, 10, w - 24, 8);
    for (const x0 of [34, w - 50]) { g.fillStyle = '#b3af a1'.replace(' ', ''); for (let k = 0; k < 4; k++) { g.beginPath(); g.ellipse(x0 + 8, 36 + k * 20, 9, 7, 0, 0, 7); g.fill(); } g.fillStyle = '#8f8b7d'; g.fillRect(x0 + 6, 28, 3, 70); }
    const cx = w / 2, cy = h / 2 + 4;
    g.fillStyle = '#b8b4a6'; g.beginPath(); g.arc(cx, cy, 34, 0, 7); g.fill();
    g.strokeStyle = '#8c8878'; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, 34, 0, 7); g.stroke(); g.beginPath(); g.arc(cx, cy, 27, 0, 7); g.stroke();
    g.fillStyle = '#827e70'; g.strokeStyle = '#827e70'; g.lineWidth = 3;
    if (variant === 0) { g.beginPath(); g.ellipse(cx, cy, 18, 9, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(cx + 16, cy); g.lineTo(cx + 26, cy - 9); g.lineTo(cx + 26, cy + 9); g.fill(); }
    else if (variant === 1) { g.beginPath(); for (let a = 0; a < 12; a += 0.2) g.lineTo(cx + Math.cos(a) * a * 2, cy + Math.sin(a) * a * 2); g.stroke(); }
    else if (variant === 2) { g.beginPath(); g.ellipse(cx, cy + 3, 14, 9, 0, 0, 7); g.fill(); for (const s of [-1, 1]) { g.beginPath(); g.moveTo(cx + s * 12, cy - 2); g.lineTo(cx + s * 22, cy - 14); g.stroke(); g.beginPath(); g.moveTo(cx + s * 12, cy + 6); g.lineTo(cx + s * 22, cy + 14); g.stroke(); } }
    else { g.beginPath(); g.ellipse(cx, cy, 11, 7, -0.4, 0, 7); g.fill(); g.beginPath(); g.moveTo(cx - 8, cy); g.lineTo(cx - 26, cy - 12); g.lineTo(cx - 12, cy + 4); g.fill(); g.beginPath(); g.moveTo(cx + 8, cy - 2); g.lineTo(cx + 24, cy - 12); g.lineTo(cx + 12, cy + 6); g.fill(); }
  }, { repeat: false });
}

// stone relief panels for pavilions (winged disc / griffin-like block), 1:1
function reliefTex_raw() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = WALL_L; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#8f8b7d'; g.lineWidth = 6; g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = '#9a9689';
    g.beginPath(); g.ellipse(w / 2, h * 0.55, 46, 62, 0, 0, 7); g.fill();                  // body
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(w / 2 + s * 30, h * 0.45); g.quadraticCurveTo(w / 2 + s * 100, h * 0.1, w / 2 + s * 110, h * 0.5); g.quadraticCurveTo(w / 2 + s * 80, h * 0.5, w / 2 + s * 40, h * 0.62); g.fill(); }
    g.beginPath(); g.arc(w / 2, h * 0.3, 22, 0, 7); g.fill();
    g.fillStyle = '#d4d0c2'; g.beginPath(); g.arc(w / 2 - 8, h * 0.28, 4, 0, 7); g.fill();
  }, { repeat: false });
}

// interior: diagonal cream floor tiles (4 m repeat), warm wood wall panel, white curved stair
function floorTex_raw() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#e0d9c8'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#b9b09a'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w, h / 2); g.lineTo(w / 2, h); g.lineTo(0, h / 2); g.closePath(); g.stroke();
    g.beginPath(); g.moveTo(0, 0); g.lineTo(w, h); g.moveTo(w, 0); g.lineTo(0, h); g.stroke();
  });
}
function woodPanelTex_raw() {
  return canvasTex(256, 256, (g, w, h) => {
    const R = rng(9);
    for (let y = 0; y < h; y += 64) { const grd = g.createLinearGradient(0, y, 0, y + 64); grd.addColorStop(0, '#b98d5e'); grd.addColorStop(1, '#9c7348'); g.fillStyle = grd; g.fillRect(0, y, w, 62); g.fillStyle = '#6d4e2e'; g.fillRect(0, y + 62, w, 2); }
    for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(80,50,20,${0.08 + R() * 0.1})`; g.fillRect(R() * w, R() * h, 2 + R() * 30, 1); }
  });
}
// glass roof / glazed wall: white mullion grid over transparent blue (used with transparent materials), 1 cell = 1 repeat
function gridGlassTex_raw(cell = 1) {
  return canvasTex(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(170,205,225,0.28)'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(245,247,248,1)'; g.fillRect(0, 0, w, 7); g.fillRect(0, 0, 7, h);
    g.fillStyle = 'rgba(255,255,255,0.18)'; g.beginPath(); g.moveTo(20, h); g.lineTo(w - 10, 20); g.lineTo(w - 10, 50); g.lineTo(50, h); g.fill();
  });
}
// pale stone bench / apron concrete
function apronTex_raw() {
  return canvasTex(256, 256, (g, w, h) => {
    const R = rng(21);
    g.fillStyle = '#c9c4b8'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 500; k++) { g.fillStyle = `rgba(${R() < 0.5 ? '90,86,76' : '240,236,226'},${0.04 + R() * 0.07})`; g.fillRect(R() * w, R() * h, 2 + R() * 6, 2 + R() * 6); }
    g.strokeStyle = 'rgba(80,76,66,0.5)'; g.lineWidth = 2; g.strokeRect(0, 0, w, h);
  });
}

// cream cast-in-place concrete (the real walls are smooth, lightly board-marked): 512 px = 4 m
function concreteTex_raw(tint = '#e4e0d3') {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(77);
    g.fillStyle = tint; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 2200; k++) { g.fillStyle = `rgba(${R() < 0.5 ? '120,114,100' : '255,252,244'},${0.03 + R() * 0.05})`; g.fillRect(R() * w, R() * h, 1 + R() * 5, 1 + R() * 3); }
    for (let y = 0; y < h; y += 64) { g.fillStyle = 'rgba(110,104,90,0.10)'; g.fillRect(0, y, w, 2); g.fillStyle = 'rgba(255,255,250,0.10)'; g.fillRect(0, y + 2, w, 1); }
    g.fillStyle = 'rgba(100,95,82,0.10)'; g.fillRect(0, 0, 2, h);
    for (let k = 0; k < 6; k++) { const x = R() * w, grd = g.createLinearGradient(x, 0, x + 14, 0); grd.addColorStop(0, 'rgba(90,84,70,0)'); grd.addColorStop(0.5, 'rgba(90,84,70,0.06)'); grd.addColorStop(1, 'rgba(90,84,70,0)'); g.fillStyle = grd; g.fillRect(x, 0, 14, h); }
  });
}
