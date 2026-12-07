// Canvas-generated textures for the Doe model (no photo textures).
import * as THREE from 'three';
import { memoTex } from '../lib/texmemo.js?v=1';
// memoised per distinct argument list; callers get clones that share the drawn canvas (see lib/texmemo.js)
export const inscriptionTex = memoTex(inscriptionTex_raw);
export const greekKeyTex = memoTex(greekKeyTex_raw);
export const reliefTex = memoTex(reliefTex_raw);
export const sillBandTex = memoTex(sillBandTex_raw);
export const crestingTex = memoTex(crestingTex_raw);
export const interiorAtlas = memoTex(interiorAtlas_raw);
export const envGradient = memoTex(envGradient_raw);
export const envNight = memoTex(envNight_raw);
export const plazaTex = memoTex(plazaTex_raw);
export const roofTileTex = memoTex(roofTileTex_raw);

function canvasTex(w, h, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
// small deterministic PRNG so every load looks the same
export function rng(seed = 1) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// "THE UNIVERSITY LIBRARY" engraved in the frieze panel, with the two carved cartouches at its ends
function inscriptionTex_raw() {
  return canvasTex(2048, 192, (g, w, h) => {
    g.fillStyle = '#d9d6cf'; g.fillRect(0, 0, w, h);
    const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, 'rgba(255,255,255,0.10)'); grd.addColorStop(1, 'rgba(0,0,0,0.10)');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    // cartouches (acanthus scroll blocks) at both ends
    for (const x0 of [0, w - 270]) {
      g.fillStyle = '#cbc7bf'; g.fillRect(x0 + 14, 18, 242, h - 36);
      g.strokeStyle = '#8f8a80'; g.lineWidth = 5; g.strokeRect(x0 + 14, 18, 242, h - 36);
      g.lineWidth = 7; g.strokeStyle = '#9b958a';
      for (const s of [-1, 1]) { g.beginPath(); for (let a = 0; a < 9.5; a += 0.2) { const r = 6 + a * 5.2; g.lineTo(x0 + 135 + s * (30 + r * Math.cos(a) * 0.9), h / 2 + r * Math.sin(a) * 0.55); } g.stroke(); }
      g.fillStyle = '#8c867b'; g.beginPath(); g.ellipse(x0 + 135, h / 2, 22, 34, 0, 0, Math.PI * 2); g.fill();
    }
    g.font = '600 118px "Trajan Pro", "Times New Roman", Georgia, serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const txt = 'THE  UNIVERSITY  LIBRARY'; const cx = w / 2, cy = h / 2 + 6;
    g.save(); g.translate(cx, cy); g.scale(1.04, 1);
    g.fillStyle = 'rgba(255,255,255,0.55)'; g.fillText(txt, 2, 3);
    g.fillStyle = '#5d584f'; g.fillText(txt, 0, 0);
    g.restore();
  }, { repeat: false });
}

// Greek-key (meander) band with rosettes, carved into the wall between the capitals
function greekKeyTex_raw() {
  return canvasTex(512, 64, (g, w, h) => {
    g.fillStyle = '#dedbd4'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#a19c92'; g.lineWidth = 5; g.lineCap = 'square';
    const u = 16; // one meander unit = 4u wide
    for (let x = 0; x < w; x += 4 * u) {
      g.beginPath();
      g.moveTo(x, h - 12); g.lineTo(x, 12); g.lineTo(x + 3 * u, 12); g.lineTo(x + 3 * u, h - 26); g.lineTo(x + u, h - 26); g.lineTo(x + u, 26);
      g.moveTo(x, h - 12); g.lineTo(x + 4 * u, h - 12);
      g.stroke();
    }
    g.strokeStyle = '#b8b3a9'; g.lineWidth = 2; g.strokeRect(1, 3, w - 2, h - 6);
  });
}

// vertical carved relief panel (garland of fruit and leaves) in the narrow bays
function reliefTex_raw() {
  return canvasTex(128, 1024, (g, w, h) => {
    g.fillStyle = '#cfcbc3'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#9a958b'; g.lineWidth = 6; g.strokeRect(6, 6, w - 12, h - 12);
    const R = rng(7);
    for (let y = 60; y < h - 40; y += 26) {
      const s = Math.sin(y * 0.045) * 18;
      g.fillStyle = `rgba(110,104,94,${0.55 + R() * 0.3})`;
      g.beginPath(); g.ellipse(w / 2 + s, y, 20 + R() * 8, 12 + R() * 5, R() * 3, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(235,232,226,0.8)'; g.beginPath(); g.ellipse(w / 2 + s - 5, y - 4, 8, 5, 0, 0, Math.PI * 2); g.fill();
    }
    // rosette on top
    g.fillStyle = '#8f897f'; g.beginPath(); g.arc(w / 2, 34, 22, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#d7d3cb'; for (let a = 0; a < 8; a++) { g.beginPath(); g.arc(w / 2 + 12 * Math.cos(a * 0.785), 34 + 12 * Math.sin(a * 0.785), 6, 0, Math.PI * 2); g.fill(); }
  });
}

// decorative band under the windows (small sunk panels with discs)
function sillBandTex_raw() {
  return canvasTex(256, 32, (g, w, h) => {
    g.fillStyle = '#d8d5ce'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#9c978d'; g.lineWidth = 3;
    for (let x = 4; x < w; x += 64) { g.strokeRect(x, 6, 56, h - 12); g.fillStyle = '#a7a297'; g.beginPath(); g.arc(x + 28, h / 2, 6, 0, 7); g.fill(); }
  });
}

// copper anthemion cresting (alpha cut-out), verdigris green
function crestingTex_raw() {
  return canvasTex(256, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const col = '#4f8f78', dark = '#2f5f4e';
    g.fillStyle = col;
    g.fillRect(0, h - 22, w, 22);                                   // base band
    for (let i = 0; i < 2; i++) {
      const cx = w / 4 + i * w / 2;
      // palmette: fan of petals
      for (let k = -3; k <= 3; k++) {
        const a = k * 0.32 - Math.PI / 2;
        g.save(); g.translate(cx, h - 26); g.rotate(a + Math.PI / 2);
        g.beginPath(); g.ellipse(0, -38, 9 - Math.abs(k), 34 - Math.abs(k) * 4, 0, 0, Math.PI * 2); g.fill(); g.restore();
      }
      // scrolls between palmettes
      g.strokeStyle = col; g.lineWidth = 7;
      const sx = cx + w / 4;
      for (const s of [-1, 1]) { g.beginPath(); for (let a = 0; a < 7; a += 0.25) { const r = 4 + a * 3.4; g.lineTo(sx + s * (r * Math.cos(a)) * 0.9, h - 40 - r * Math.sin(a) * 0.8); } g.stroke(); }
    }
    g.fillStyle = dark; g.fillRect(0, h - 8, w, 8);
  }, { srgb: true });
}

// interior atlas for the windows: reading rooms with bookshelves, lamps, ceilings (4x2 cells)
function interiorAtlas_raw() {
  return canvasTex(1024, 512, (g, w, h) => {
    const R = rng(11);
    for (let cy = 0; cy < 2; cy++) for (let cx = 0; cx < 4; cx++) {
      const x0 = cx * 256, y0 = cy * 256;
      const wall = g.createLinearGradient(0, y0, 0, y0 + 256);
      wall.addColorStop(0, '#d9a85e'); wall.addColorStop(0.4, '#f2c98a'); wall.addColorStop(1, '#8a5a2c');
      g.fillStyle = wall; g.fillRect(x0, y0, 256, 256);
      // coffered ceiling glow
      g.fillStyle = 'rgba(255,236,190,0.55)'; g.fillRect(x0, y0, 256, 40);
      for (let k = 0; k < 4; k++) { g.fillStyle = 'rgba(255,250,225,0.9)'; g.beginPath(); g.ellipse(x0 + 32 + k * 64, y0 + 22, 14, 7, 0, 0, 7); g.fill(); }
      // bookshelves
      const rows = 4 + (R() * 3 | 0);
      for (let r = 0; r < rows; r++) {
        const yy = y0 + 70 + r * (150 / rows);
        g.fillStyle = '#3b2814'; g.fillRect(x0, yy + 150 / rows - 5, 256, 5);
        for (let x = x0; x < x0 + 256;) {
          const bw = 3 + R() * 6; const hue = [20, 35, 0, 200, 120, 45][R() * 6 | 0];
          g.fillStyle = `hsl(${hue},${20 + R() * 30}%,${22 + R() * 26}%)`;
          g.fillRect(x, yy + 4 + R() * 6, bw, 150 / rows - 10); x += bw + 0.5;
        }
      }
      // reading lamps (green shades) and table
      if (cx % 2 === 0) {
        g.fillStyle = '#3e2a16'; g.fillRect(x0, y0 + 222, 256, 34);
        for (let k = 0; k < 3; k++) { g.fillStyle = 'rgba(255,240,170,0.95)'; g.beginPath(); g.ellipse(x0 + 45 + k * 80, y0 + 214, 18, 8, 0, 0, 7); g.fill(); g.fillStyle = '#1f5a3a'; g.fillRect(x0 + 30 + k * 80, y0 + 200, 30, 10); }
      }
    }
  });
}

// soft sky/ground gradient used as a reflection map for glass and metal
function envGradient_raw() {
  const t = canvasTex(256, 128, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, '#5f8fc4'); grd.addColorStop(0.42, '#b9d2ea'); grd.addColorStop(0.5, '#c9c6bb'); grd.addColorStop(0.56, '#6f7a5a'); grd.addColorStop(1, '#2d3326');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    // a few tree/building silhouettes on the horizon
    const R = rng(3); g.fillStyle = 'rgba(60,80,55,0.85)';
    for (let x = 0; x < w; x += 6) { const hh = 4 + R() * 12; g.fillRect(x, h * 0.5 - hh, 6, hh); }
  }, { repeat: false });
  t.mapping = THREE.EquirectangularReflectionMapping;
  return t;
}
function envNight_raw() {
  const t = canvasTex(256, 128, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, '#05070d'); grd.addColorStop(0.48, '#1c2436'); grd.addColorStop(0.52, '#3a3326'); grd.addColorStop(1, '#0a0a08');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
  }, { repeat: false });
  t.mapping = THREE.EquirectangularReflectionMapping;
  return t;
}

// brick plaza (pinkish-red pavers in a basket-weave) with light stone bands; 1 tile = 4.73 m (one bay)
function plazaTex_raw() {
  return canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = '#b98276'; g.fillRect(0, 0, w, h);
    const R = rng(5), cell = 32;
    for (let y = 0; y < h; y += cell) for (let x = 0; x < w; x += cell) {
      const horiz = ((x / cell + y / cell) & 1) === 0;
      for (let k = 0; k < 2; k++) {
        const l = 52 + R() * 12, s = 28 + R() * 14, hue = 6 + R() * 10;
        g.fillStyle = `hsl(${hue},${s}%,${l}%)`;
        if (horiz) g.fillRect(x + 1, y + 1 + k * 16, cell - 2, 14); else g.fillRect(x + 1 + k * 16, y + 1, 14, cell - 2);
      }
    }
    g.fillStyle = '#d6d2c8'; g.fillRect(0, 0, w, 34); g.fillRect(0, 0, 34, h);
    g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(0, 34, w, 3); g.fillRect(34, 0, 3, h);
  });
}

// terracotta barrel-tile roof (1 tile = 3 m square), procedurally shaded
function roofTileTex_raw() {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(9); const cols = 12, rows = 8, cw = w / cols, rh = h / rows;
    g.fillStyle = '#6e2f1c'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x = c * cw, y = r * rh;
      const base = [168 + R() * 40, 72 + R() * 30, 44 + R() * 20];
      const grd = g.createLinearGradient(x, 0, x + cw, 0);
      const f = (k) => `rgb(${base[0] * k | 0},${base[1] * k | 0},${base[2] * k | 0})`;
      grd.addColorStop(0, f(0.55)); grd.addColorStop(0.35, f(1.08)); grd.addColorStop(0.6, f(0.95)); grd.addColorStop(1, f(0.5));
      g.fillStyle = grd; g.fillRect(x + 2, y, cw - 4, rh + 6);
      g.fillStyle = 'rgba(40,15,8,0.55)'; g.fillRect(x + 2, y + rh - 4, cw - 4, 5);
    }
  });
}
