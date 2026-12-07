// Canvas textures for the Hearst Memorial Mining Building model (no photo textures).
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';
// memoised per distinct argument list; callers get clones that share the drawn canvas (see lib/texmemo.js)
export const sashTex = memoTex(sashTex_raw);
export const fanTex = memoTex(fanTex_raw);
export const doorTex = memoTex(doorTex_raw);
export const inscriptionTex = memoTex(inscriptionTex_raw);
export const roundelTex = memoTex(roundelTex_raw);
export const keyBandTex = memoTex(keyBandTex_raw);
export const panelTex = memoTex(panelTex_raw);
export const atticTex = memoTex(atticTex_raw);
export const ropeTex = memoTex(ropeTex_raw);
export const metalPanelTex = memoTex(metalPanelTex_raw);
export const curtainTex = memoTex(curtainTex_raw);
export const skylightTex = memoTex(skylightTex_raw);
export const hallWallTex = memoTex(hallWallTex_raw);
export const ashlarTex = memoTex(ashlarTex_raw);

function canvasTex(w, h, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; t.needsUpdate = true; return t;
}

// dark-brown wood sash window (2 columns x 3 rows, short top light), UV 0..1 over the whole opening.
// lit = warm night version (emissive map). The glass is a faint interior with a blind.
function sashTex_raw(cols = 2, rows = 3, { lit = false, seed = 3, arch = false } = {}) {
  return canvasTex(256, 384, (g, w, h) => {
    const R = rng(seed);
    const grd = g.createLinearGradient(0, 0, 0, h);
    if (lit) { grd.addColorStop(0, '#ffe7b4'); grd.addColorStop(1, '#e0a45c'); }
    else { grd.addColorStop(0, '#8d9aa2'); grd.addColorStop(0.5, '#5a6870'); grd.addColorStop(1, '#3a464c'); }
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    if (!lit) {
      g.fillStyle = 'rgba(200,215,228,0.16)'; g.beginPath(); g.moveTo(0, h * 0.2); g.lineTo(w, 0); g.lineTo(w, h * 0.3); g.lineTo(0, h * 0.5); g.fill();
      g.fillStyle = `rgba(236,232,214,${0.8 + R() * 0.15})`; g.fillRect(0, h * 0.26, w, h * (0.1 + R() * 0.55));   // roller blind (white, ref09)
    } else { g.fillStyle = 'rgba(90,55,20,0.35)'; g.fillRect(0, h * 0.6, w, h * 0.4); }
    g.fillStyle = lit ? '#3c2616' : '#4a2c22';
    const f = 14;
    g.fillRect(0, 0, w, f); g.fillRect(0, h - f, w, f); g.fillRect(0, 0, f, h); g.fillRect(w - f, 0, f, h);
    for (let i = 1; i < cols; i++) g.fillRect(i * w / cols - 5, 0, 10, h);
    const ys = [h * 0.26, h * 0.27 + 8];
    g.fillRect(0, ys[0] - 5, w, 10);                           // transom rail
    for (let j = 1; j < rows; j++) { const y = h * 0.26 + (h * 0.74) * j / rows; g.fillRect(0, y - 3, w, 6); }
    g.fillRect(w / 2 - 3, 0, 6, ys[0]);
  }, { repeat: false });
}

// fan-lattice grille of the arch tympanum: dark wood radial and concentric tracery, glazed; lit = glow behind
function fanTex_raw({ lit = false } = {}) {
  return canvasTex(512, 320, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = lit ? 'rgba(255,226,160,0.55)' : 'rgba(70,88,98,0.30)'; g.fillRect(0, 0, w, h);
    const cx = w / 2, cy = h * 0.98, wood = lit ? '#2d1a10' : '#3a2018';
    g.strokeStyle = wood; g.lineWidth = 9;
    for (let a = 0; a <= 12; a++) { const t = Math.PI * a / 12; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx - Math.cos(t) * w * 0.75, cy - Math.sin(t) * w * 0.75); g.stroke(); }
    g.lineWidth = 7;
    for (const r of [0.15, 0.3, 0.45]) { g.beginPath(); g.arc(cx, cy, r * w, Math.PI, 0); g.stroke(); }
    g.lineWidth = 3; g.strokeStyle = lit ? '#a2602c' : '#6b3e2c';
    for (let a = 0; a < 12; a++) for (const r of [0.225, 0.375]) { const t = Math.PI * (a + 0.5) / 12; g.beginPath(); g.arc(cx + Math.cos(t) * r * w, cy - Math.sin(t) * r * w, 12, 0, 7); g.stroke(); }
    g.fillStyle = wood; g.fillRect(0, h - 20, w, 20); g.fillRect(0, 0, 14, h); g.fillRect(w - 14, 0, 14, h);
  }, { repeat: false });
}

// double door of oak with glazed upper lights; lit = interior glow through the glass
function doorTex_raw({ lit = false } = {}) {
  return canvasTex(256, 512, (g, w, h) => {
    g.fillStyle = '#5a3820'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 4) { g.fillStyle = `rgba(30,15,5,${0.06 + (y * 7 % 11) / 150})`; g.fillRect(0, y, w, 2); }
    for (const x0 of [10, w / 2 + 6]) {
      const x1 = x0 + w / 2 - 16;
      g.clearRect(x0 + 8, 24, x1 - x0 - 16, h * 0.5);
      g.fillStyle = lit ? 'rgba(255,212,138,0.5)' : 'rgba(60,74,82,0.28)'; g.fillRect(x0 + 8, 24, x1 - x0 - 16, h * 0.5);
      g.strokeStyle = '#2f1c10'; g.lineWidth = 6;
      for (let k = 1; k < 3; k++) { g.beginPath(); g.moveTo(x0 + 8, 24 + k * h * 0.5 / 3); g.lineTo(x1 - 8, 24 + k * h * 0.5 / 3); g.stroke(); }
      g.strokeRect(x0 + 8, 24, x1 - x0 - 16, h * 0.5);
      g.strokeStyle = '#7b5232'; g.lineWidth = 5;
      g.strokeRect(x0 + 10, h * 0.58, x1 - x0 - 20, h * 0.18); g.strokeRect(x0 + 10, h * 0.79, x1 - x0 - 20, h * 0.18);
    }
    g.fillStyle = '#2a170c'; g.fillRect(w / 2 - 4, 0, 8, h);
  }, { repeat: false });
}

// "HEARST MEMORIAL MINING BUILDING" cut into the frieze, stone colour
function inscriptionTex_raw() {
  return canvasTex(2048, 96, (g, w, h) => {
    g.fillStyle = '#dedcd6'; g.fillRect(0, 0, w, h);
    g.font = '600 64px Georgia, "Times New Roman", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (g.letterSpacing !== undefined) g.letterSpacing = '16px';
    const t = 'HEARST MEMORIAL MINING BUILDING';
    g.fillStyle = 'rgba(255,255,255,0.7)'; g.fillText(t, w / 2 + 2, h / 2 + 3);
    g.fillStyle = '#6a655b'; g.fillText(t, w / 2, h / 2);
  }, { repeat: false });
}

// laurel-wreath roundel (disc with a leaf ring and a central boss)
function roundelTex_raw() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#dcdad4'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#c9c6be'; g.beginPath(); g.arc(128, 128, 126, 0, 7); g.fill();
    const R = rng(5);
    for (let i = 0; i < 40; i++) {
      const a = i / 40 * Math.PI * 2, r = 96;
      g.save(); g.translate(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); g.rotate(a + Math.PI / 2);
      g.fillStyle = `rgba(110,104,92,${0.7 + R() * 0.2})`; g.beginPath(); g.ellipse(0, 0, 9, 20, 0, 0, 7); g.fill();
      g.fillStyle = 'rgba(245,243,238,0.7)'; g.beginPath(); g.ellipse(-3, -2, 3, 11, 0, 0, 7); g.fill(); g.restore();
    }
    g.strokeStyle = '#8e897e'; g.lineWidth = 6; g.beginPath(); g.arc(128, 128, 120, 0, 7); g.stroke(); g.beginPath(); g.arc(128, 128, 66, 0, 7); g.stroke();
    const gr = g.createRadialGradient(110, 108, 4, 128, 128, 64); gr.addColorStop(0, '#f1efe9'); gr.addColorStop(1, '#bdb9ad');
    g.fillStyle = gr; g.beginPath(); g.arc(128, 128, 62, 0, 7); g.fill();
  }, { repeat: false });
}

// carved key / guilloche border running down the arch sides (vertical strip: 64 px = 0.5 m wide)
function keyBandTex_raw() {
  return canvasTex(64, 512, (g, w, h) => {
    g.fillStyle = '#9d9a92'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#d9d6cf'; g.lineWidth = 4;
    for (let y = 0; y < h; y += 32) { g.strokeRect(10, y + 5, 44, 22); g.beginPath(); g.arc(32, y + 16, 7, 0, 7); g.stroke(); }
    g.strokeStyle = '#6f6c64'; g.lineWidth = 3; g.strokeRect(2, 0, w - 4, h);
  });
}

// ornamental panel over the upper windows: sunk panel with scrolls and a central disc
function panelTex_raw() {
  return canvasTex(256, 64, (g, w, h) => {
    g.fillStyle = '#d6d4ce'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#8d8a82'; g.lineWidth = 3; g.strokeRect(4, 4, w - 8, h - 8);
    g.fillStyle = '#c4c1b9'; g.fillRect(8, 8, w - 16, h - 16);
    g.strokeStyle = '#7b786f'; g.lineWidth = 4;
    for (const s of [-1, 1]) for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(w / 2 + s * (46 + k * 36), h / 2, 11, 0.4, 5.9); g.stroke(); }
    g.fillStyle = '#e5e3dc'; g.beginPath(); g.arc(w / 2, h / 2, 13, 0, 7); g.fill(); g.stroke();
  }, { repeat: false });
}

// dark grey-green panelled attic wall under the eave (tile: 1 m x 1.3 m)
function atticTex_raw() {
  return canvasTex(128, 160, (g, w, h) => {
    g.fillStyle = '#9d9d96'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#6c6e68'; g.lineWidth = 5; g.strokeRect(8, 10, w - 16, h - 20);
    g.fillStyle = '#a9a9a2'; g.fillRect(14, 16, w - 28, h - 32);
  });
}

// rope / leaf moulding band
function ropeTex_raw() {
  return canvasTex(256, 32, (g, w, h) => {
    g.fillStyle = '#d3d0c8'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#8f8c83'; g.lineWidth = 4;
    for (let x = -8; x < w; x += 16) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 12, 2); g.stroke(); }
    g.strokeStyle = '#a5a299'; g.strokeRect(0, 0, w, h);
  });
}

// brushed grey metal panels with joints (rear additions); 512 px = 4 m, panels 1.2 x 2 m
function metalPanelTex_raw() {
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#a2a8ab'; g.fillRect(0, 0, w, h);
    const R = rng(9);
    for (let x = 0; x < w; x += 150) for (let y = 0; y < h; y += 256) { g.fillStyle = `rgba(${R() > 0.5 ? '255,255,255' : '0,0,0'},${0.03 + R() * 0.05})`; g.fillRect(x, y, 150, 256); }
    g.fillStyle = 'rgba(40,44,48,0.65)'; for (let x = 0; x < w; x += 150) g.fillRect(x, 0, 3, h); for (let y = 0; y < h; y += 256) g.fillRect(0, y, w, 3);
  });
}

// curtain wall (grid of mullions, dark tinted glass with reflection), UV 1 = 1 cell of 1.5 x 1.5 m ... tile
function curtainTex_raw({ lit = false } = {}) {
  return canvasTex(128, 128, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, h);
    if (lit) { gr.addColorStop(0, '#f5d79a'); gr.addColorStop(1, '#d9a45e'); } else { gr.addColorStop(0, '#6d7e88'); gr.addColorStop(1, '#2b363d'); }
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    if (!lit) { g.fillStyle = 'rgba(210,225,235,0.18)'; g.beginPath(); g.moveTo(0, h); g.lineTo(w, 0); g.lineTo(w, h * 0.35); g.lineTo(0, h * 1.35); g.fill(); }
    g.fillStyle = '#9ea4a8'; g.fillRect(0, 0, w, 5); g.fillRect(0, 0, 5, h);
  });
}

// glass skylight panes with copper-green ribs: 256 px = 2 m
function skylightTex_raw({ lit = false } = {}) {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = lit ? '#ffe9b8' : '#8aa3a2'; g.fillRect(0, 0, w, h);
    if (!lit) { const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(20,50,50,0.25)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }
    g.fillStyle = lit ? '#8a6a3a' : '#4c7b6c'; g.fillRect(0, 0, 10, h); g.fillRect(w - 10, 0, 10, h); g.fillRect(0, 0, w, 6); g.fillRect(0, h / 2 - 3, w, 5);
  });
}

// interior of Memorial Hall: tan brick wall with arched windows and a steel-grey gallery rail (seen through the doors)
function hallWallTex_raw() {
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#c4934f'; g.fillRect(0, 0, w, h);
    const R = rng(21);
    for (let y = 0; y < h; y += 10) for (let x = (y / 10 % 2) * 16; x < w; x += 32) { g.fillStyle = `rgba(${R() > 0.5 ? '255,220,160' : '90,50,20'},${0.08 + R() * 0.10})`; g.fillRect(x, y, 30, 8); }
    for (const y of [h * 0.5 - 8, h * 0.9 - 8]) { g.fillStyle = '#72817c'; g.fillRect(0, y, w, 16); }   // gallery floors
    g.fillStyle = '#7e8c87';
    for (const y0 of [h * 0.5 - 70, h * 0.9 - 70]) for (let x = 6; x < w; x += 24) g.fillRect(x, y0, 6, 62);  // balusters
    g.fillStyle = '#5a3a20'; for (let x = 60; x < w; x += 150) { g.fillRect(x, h * 0.12, 50, 90); g.beginPath(); g.arc(x + 25, h * 0.12, 25, Math.PI, 0); g.fill(); }
  });
}

// pale grey granite ashlar: blocks 1.2 m x 0.55 m, hairline joints, faint tone changes; 512 px = 4.8 m x 2.2 m tile (u 4 blocks, v 4 courses)
function ashlarTex_raw({ tint = 0 } = {}) {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(33), bw = w / 4, bh = h / 4;
    g.fillStyle = '#e4e3df'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 4; r++) for (let c = -1; c < 5; c++) {
      const x = c * bw + (r % 2) * bw / 2, v = (R() - 0.5) * 14;
      g.fillStyle = `rgb(${228 + v | 0},${227 + v | 0},${222 + v | 0})`; g.fillRect(x, r * bh, bw, bh);
      for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(${R() > 0.5 ? '255,255,255' : '120,118,110'},0.07)`; g.fillRect(x + R() * bw, r * bh + R() * bh, 2 + R() * 6, 1 + R() * 2); }
    }
    g.fillStyle = 'rgba(150,148,140,0.75)';
    for (let r = 0; r < 4; r++) { g.fillRect(0, r * bh, w, 2); for (let c = -1; c < 5; c++) g.fillRect(c * bw + (r % 2) * bw / 2, r * bh, 2, bh); }
  });
}
