// Canvas textures for Evans Hall (procedural only, no photo textures). All memoised (lib/texmemo.js): drawn once per argument list.
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';

export const paintTex = memoTex(paintTex_raw);
export const boardTex = memoTex(boardTex_raw);
export const winTex = memoTex(winTex_raw);
export const curtainTex = memoTex(curtainTex_raw);
export const soffitTex = memoTex(soffitTex_raw);
export const roofTex = memoTex(roofTex_raw);
export const skyTex = memoTex(skyTex_raw);
export const louvreTex = memoTex(louvreTex_raw);
export const grilleTex = memoTex(grilleTex_raw);

function canvasTex(w, h, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
const speckle = (g, w, h, R, n, rgb, a) => { for (let i = 0; i < n; i++) { const v = (R() - 0.5) * 2; g.fillStyle = `rgba(${v > 0 ? rgb[0] : 40},${v > 0 ? rgb[1] : 38},${v > 0 ? rgb[2] : 34},${Math.abs(v) * a})`; g.fillRect(R() * w, R() * h, 1 + R() * 2.5, 1 + R() * 2.5); } };

// Painted cast concrete (the tower). storey = true: one tile is 2 m wide and one storey high, v = 0 on the floor line, with the
// slab joint there and a fine reveal line at sill height; otherwise one tile = 2 m square, plain with faint vertical streaks (piers).
function paintTex_raw(storey = true, seed = 3) {
  return canvasTex(256, storey ? 512 : 256, (g, w, h) => {
    const R = rng(seed);
    g.fillStyle = '#e6e8e6'; g.fillRect(0, 0, w, h);
    speckle(g, w, h, R, 2600, [255, 253, 246], 0.06);
    for (let i = 0; i < 14; i++) {                                               // faint weather streaks
      const x = R() * w, grd = g.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, 'rgba(70,76,76,0)'); grd.addColorStop(0.4 + R() * 0.3, 'rgba(70,76,76,0.05)'); grd.addColorStop(1, 'rgba(70,76,76,0)');
      g.fillStyle = grd; g.fillRect(x, 0, 1 + R() * 3, h);
    }
    if (storey) {                                                                // canvas y = 0 is the top of the tile (v = 1)
      g.fillStyle = 'rgba(62,68,68,0.30)'; g.fillRect(0, h - 3, w, 3);            // slab joint on the floor line
      g.fillStyle = 'rgba(255,255,250,0.35)'; g.fillRect(0, h - 6, w, 2);
      const ys = h * (1 - 0.86 / 4.05); g.fillStyle = 'rgba(62,68,68,0.16)'; g.fillRect(0, ys, w, 2);   // reveal just under the sills
    }
  });
}

// Board-formed, unpainted grey concrete (the podium, the arcade's walls, the terrace walls); one tile = 2.4 m.
function boardTex_raw(seed = 7) {
  return canvasTex(256, 256, (g, w, h) => {
    const R = rng(seed);
    g.fillStyle = '#cfd2d0'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) { const v = (R() - 0.5) * 14; g.fillStyle = `rgba(${v > 0 ? '255,255,250' : '60,58,54'},${Math.abs(v) / 90})`; g.fillRect(0, y, w, 16); g.fillStyle = 'rgba(60,58,54,0.13)'; g.fillRect(0, y, w, 1); }
    speckle(g, w, h, R, 2200, [250, 248, 240], 0.08);
    g.fillStyle = 'rgba(50,48,44,0.25)'; for (const x of [0, 128]) for (const y of [40, 168]) { g.beginPath(); g.arc(x + 64, y, 2.2, 0, 7); g.fill(); }   // form-tie holes
    g.fillStyle = 'rgba(60,58,54,0.18)'; g.fillRect(0, 0, 2, h); g.fillRect(128, 0, 2, h);
  });
}

// A window atlas: `n` windows side by side (each is one tile in u), every one with a dark bronze frame and `panes` lights.
// lit = true draws the emissive map (warm rooms, some dark), else the daytime glass.
function winTex_raw({ n = 4, panes = 2, lit = false, seed = 1, wide = false } = {}) {
  const tw = wide ? 256 : 128, th = 96;
  return canvasTex(tw * n, th, (g, w, h) => {
    const R = rng(seed + (lit ? 101 : 0));
    for (let i = 0; i < n; i++) {
      const x0 = i * tw;
      if (!lit) {
        const grd = g.createLinearGradient(x0, 0, x0 + tw * 0.6, h); grd.addColorStop(0, '#6f8790'); grd.addColorStop(0.55, '#3c4f58'); grd.addColorStop(1, '#27343a');
        g.fillStyle = grd; g.fillRect(x0, 0, tw, h);
        g.fillStyle = 'rgba(210,225,235,0.14)'; g.beginPath(); g.moveTo(x0, h * 0.75); g.lineTo(x0 + tw, h * 0.05); g.lineTo(x0 + tw, h * 0.3); g.lineTo(x0, h); g.fill();
        for (let p = 0; p < panes; p++) if (R() < 0.45) {                       // blinds part-drawn, pale
          const px = x0 + p * tw / panes; g.fillStyle = `rgba(214,206,186,${0.55 + R() * 0.3})`; g.fillRect(px, 0, tw / panes, h * (0.25 + R() * 0.6));
          g.fillStyle = 'rgba(120,112,96,0.25)'; for (let y = 4; y < h * 0.8; y += 5) g.fillRect(px, y, tw / panes, 1);
        }
      } else {
        g.fillStyle = '#000'; g.fillRect(x0, 0, tw, h);
        for (let p = 0; p < panes; p++) {
          const px = x0 + p * tw / panes, on = R() < 0.62;
          if (!on) continue;
          const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, R() < 0.3 ? '#e8f0ff' : '#fff1cf'); grd.addColorStop(1, '#d7a35e');
          g.fillStyle = grd; g.fillRect(px, 0, tw / panes, h);
          if (R() < 0.4) { g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(px, 0, tw / panes, h * (0.2 + R() * 0.5)); }   // a blind
        }
      }
      g.fillStyle = lit ? '#000' : '#2c2622';                                     // dark bronze anodised frame and mullions
      g.fillRect(x0, 0, tw, 5); g.fillRect(x0, h - 6, tw, 6); g.fillRect(x0, 0, 5, h); g.fillRect(x0 + tw - 5, 0, 5, h);
      for (let p = 1; p < panes; p++) g.fillRect(x0 + p * tw / panes - 2, 0, 4, h);
      g.fillRect(x0, h * 0.72, tw, 3);                                            // transom of the lower hopper lights
    }
  }, { repeat: false });
}

// Ground-floor curtain wall: black frames, tall lights, a transom at door height; one tile = 6 m x 4 m (stretched per piece).
function curtainTex_raw({ lit = false, seed = 4 } = {}) {
  return canvasTex(384, 256, (g, w, h) => {
    const R = rng(seed);
    if (!lit) {
      const grd = g.createLinearGradient(0, 0, w * 0.3, h); grd.addColorStop(0, '#53656c'); grd.addColorStop(1, '#202a2f');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 6; i++) { g.fillStyle = `rgba(200,200,190,${0.05 + R() * 0.1})`; g.fillRect(R() * w, h * 0.35, 20 + R() * 60, h * 0.65); }   // lobby interior
      g.fillStyle = 'rgba(220,230,240,0.10)'; g.beginPath(); g.moveTo(0, h * 0.6); g.lineTo(w, 0); g.lineTo(w, h * 0.2); g.lineTo(0, h * 0.85); g.fill();
    } else {
      const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, '#fff3d8'); grd.addColorStop(1, '#e2b06a');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
    }
    g.fillStyle = lit ? '#000' : '#141414';
    for (let x = 0; x <= w; x += w / 6) g.fillRect(Math.min(w - 6, x), 0, 6, h);
    g.fillRect(0, 0, w, 7); g.fillRect(0, h - 8, w, 8); g.fillRect(0, h * 0.27, w, 8);
  }, { repeat: false });
}

// Arcade soffit: pale painted concrete with square recessed downlights; one tile = 3.2 m. lit = the emissive map.
function soffitTex_raw(lit = false) {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = lit ? '#000' : '#dcd6c8'; g.fillRect(0, 0, w, h);
    if (!lit) { g.fillStyle = 'rgba(80,76,68,0.15)'; g.fillRect(0, 0, w, 2); g.fillRect(0, 0, 2, h); }
    g.fillStyle = lit ? '#ffe2a8' : '#5b5853'; g.fillRect(56, 56, 16, 16);
    if (!lit) { g.fillStyle = '#e9e6dc'; g.fillRect(59, 59, 10, 10); }
  });
}

// White single-ply roof membrane with seams and grime; one tile = 4 m.
function roofTex_raw() {
  return canvasTex(256, 256, (g, w, h) => {
    const R = rng(12);
    g.fillStyle = '#e4e3dc'; g.fillRect(0, 0, w, h);
    speckle(g, w, h, R, 3000, [255, 255, 255], 0.10);
    for (let i = 0; i < 6; i++) { g.fillStyle = `rgba(120,112,96,${0.04 + R() * 0.05})`; g.beginPath(); g.ellipse(R() * w, R() * h, 20 + R() * 40, 10 + R() * 30, R() * 3, 0, 7); g.fill(); }
    g.fillStyle = 'rgba(120,116,104,0.22)'; for (let y = 0; y < h; y += 64) g.fillRect(0, y, w, 2);
  });
}

// The ring of square skylights round the light well: dark glass squares between white curbs; one tile = 1.6 m.
function skyTex_raw() {
  return canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = '#e8e7e1'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#1d2226'; g.fillRect(8, 8, 48, 48);
    g.fillStyle = 'rgba(150,170,185,0.25)'; g.fillRect(10, 10, 20, 44);
  });
}

// Louvred plant screens (roof plant, the basement's ventilation shafts); one tile = 1.2 m.
function louvreTex_raw(dark = false) {
  return canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = dark ? '#2a2c2c' : '#3c3f3f'; g.fillRect(0, 0, w, h);
    for (let y = 2; y < h; y += 8) { g.fillStyle = dark ? '#8a8d88' : '#b1b3ad'; g.fillRect(0, y, w, 4); g.fillStyle = 'rgba(255,255,255,0.2)'; g.fillRect(0, y, w, 1); }
    g.fillStyle = dark ? '#7c7e79' : '#a5a7a1'; g.fillRect(0, 0, 3, h);
  });
}

// Bar grating over the ventilation shafts; one tile = 1 m.
function grilleTex_raw() {
  return canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = '#26292a'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#9c9e98'; for (let x = 0; x < w; x += 4) g.fillRect(x, 0, 2, h);
    g.fillStyle = '#8a8c86'; g.fillRect(0, 0, w, 3); g.fillRect(0, 32, w, 3);
  });
}
