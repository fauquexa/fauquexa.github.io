// Canvas textures for the Sproul Hall model (procedural, no photos).
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';
// memoised per distinct argument list; callers get clones that share the drawn canvas (see lib/texmemo.js)
export const plaqueTex = memoTex(plaqueTex_raw);
export const ashlarTex = memoTex(ashlarTex_raw);
export const winTex = memoTex(winTex_raw);
export const leadTex = memoTex(leadTex_raw);

function canvasTex(w, h, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

// the small "SPROUL HALL" plaque over the middle door of the portico
function plaqueTex_raw() {
  return canvasTex(512, 96, (g, w, h) => {
    g.fillStyle = '#d6d3cb'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#9a968c'; g.lineWidth = 4; g.strokeRect(5, 5, w - 10, h - 10);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '600 54px "Trajan Pro", "Times New Roman", Georgia, serif';
    g.fillStyle = '#4a463e'; g.fillText('SPROUL  HALL', w / 2, h / 2 + 2);
  }, { repeat: false });
}

// pale grey granite ashlar with fine joints (1 tile = 4 m x 4 m: four courses of 1 m, staggered)
function ashlarTex_raw() {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(77);
    g.fillStyle = '#dddcd7'; g.fillRect(0, 0, w, h);
    const rows = 4, rh = h / rows;
    for (let r = 0; r < rows; r++) {
      const bw = w / 2, off = (r % 2) * bw / 2;
      for (let c = -1; c < 3; c++) {
        const x = c * bw + off, l = 85 + R() * 6;
        g.fillStyle = `hsl(${45 + R() * 10},${3 + R() * 3}%,${l}%)`; g.fillRect(x + 1, r * rh + 1, bw - 2, rh - 2);
      }
    }
    for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '90,88,82' : '255,255,250'},${0.025 + R() * 0.05})`; g.fillRect(R() * w, R() * h, 1 + R() * 2, 1 + R() * 2); }
    g.strokeStyle = 'rgba(120,117,110,0.42)'; g.lineWidth = 1.4;
    for (let r = 0; r < rows; r++) { const bw = w / 2, off = (r % 2) * bw / 2; g.beginPath(); g.moveTo(0, r * rh); g.lineTo(w, r * rh); g.stroke(); for (let c = -1; c < 3; c++) { const x = c * bw + off; g.beginPath(); g.moveTo(x, r * rh); g.lineTo(x, (r + 1) * rh); g.stroke(); } }
  });
}

// steel multi-pane window, 4 variants side by side (u = 0..0.25, 0.25..0.5, ...). Day: dark glass with a sky sheen and light
// grey steel bars. lit: the emissive map, warm offices in variants 0-2 (variant 3 dark).
// cols x rows panes, an optional transom bar at `transom` (fraction from the top), `door`: two leaves with kick panels.
function winTex_raw({ cols = 3, rows = 4, transom = 0, lit = false, door = false, seed = 3 } = {}) {
  return canvasTex(1024, 512, (g) => {
    const R = rng(seed + (lit ? 100 : 0));
    for (let v = 0; v < 4; v++) {
      const x0 = v * 256, W = 256, H = 512;
      if (lit) {
        const on = v < 3;
        const grd = g.createLinearGradient(0, 0, 0, H);
        if (on) { grd.addColorStop(0, '#fff1c8'); grd.addColorStop(0.4, '#f6d999'); grd.addColorStop(1, '#a8834e'); }
        else { grd.addColorStop(0, '#2a2a2c'); grd.addColorStop(1, '#141416'); }
        g.fillStyle = grd; g.fillRect(x0, 0, W, H);
        if (on) {
          g.fillStyle = 'rgba(255,252,235,0.9)'; for (let k = 0; k < 2; k++) g.fillRect(x0 + 30 + k * 120, 18, 80, 12);   // ceiling lights
          g.fillStyle = `rgba(90,70,40,${0.35 + R() * 0.3})`; g.fillRect(x0 + 10 + R() * 60, H * 0.45, 70 + R() * 60, H * 0.55);  // shelving / partition
          g.fillStyle = 'rgba(60,45,25,0.6)'; g.fillRect(x0, H * 0.78, W, H * 0.22);
          if (v === 1) { g.fillStyle = 'rgba(40,30,20,0.35)'; g.fillRect(x0, 0, W * 0.5, H); }     // a half-drawn blind
        }
      } else {
        const grd = g.createLinearGradient(0, 0, 0, H);
        const l0 = 30 + v * 4;
        grd.addColorStop(0, `hsl(205,18%,${l0 + 22}%)`); grd.addColorStop(0.45, `hsl(208,14%,${l0}%)`); grd.addColorStop(1, `hsl(210,10%,${l0 - 12}%)`);
        g.fillStyle = grd; g.fillRect(x0, 0, W, H);
        g.fillStyle = 'rgba(255,255,255,0.06)'; g.beginPath(); g.moveTo(x0 + W * 0.2, 0); g.lineTo(x0 + W * 0.55, 0); g.lineTo(x0 + W * 0.15, H); g.lineTo(x0, H); g.closePath(); g.fill();
      }
      // frame and bars (steel painted light grey; dark on the emissive map so the bars read at night)
      g.fillStyle = lit ? '#1a1714' : '#c9cdc6';
      const fr = 14, bar = 6;
      g.fillRect(x0, 0, W, fr); g.fillRect(x0, H - fr, W, fr); g.fillRect(x0, 0, fr, H); g.fillRect(x0 + W - fr, 0, fr, H);
      if (door) {
        g.fillRect(x0 + W / 2 - 5, 0, 10, H);
        g.fillRect(x0, H * 0.3, W, 10);                                               // transom
        g.fillStyle = lit ? '#120f0c' : '#59605c'; g.fillRect(x0 + fr, H * 0.82, W - 2 * fr, H * 0.18 - fr);   // kick panels
        g.fillStyle = lit ? '#1a1714' : '#c9cdc6';
        for (let j = 1; j < 3; j++) g.fillRect(x0, H * 0.3 + (H * 0.52) * j / 3, W, bar);
      } else {
        for (let i = 1; i < cols; i++) g.fillRect(x0 + (W * i) / cols - bar / 2, 0, bar, H);
        for (let j = 1; j < rows; j++) g.fillRect(x0, (H * j) / rows - bar / 2, W, bar);
        if (transom) g.fillRect(x0, H * transom - 6, W, 12);
      }
    }
  }, { repeat: false });
}

// lead-coated pediment roof: pale grey with standing seams (1 tile = 2 m)
function leadTex_raw() {
  return canvasTex(256, 256, (g, w, h) => {
    const R = rng(5);
    g.fillStyle = '#b9bab6'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '80,82,84' : '240,240,236'},${0.04 + R() * 0.05})`; g.fillRect(R() * w, R() * h, 2 + R() * 3, 2 + R() * 3); }
    g.fillStyle = 'rgba(70,72,74,0.5)'; for (let k = 0; k < 4; k++) g.fillRect(k * 64, 0, 3, h);
    g.fillStyle = 'rgba(255,255,255,0.35)'; for (let k = 0; k < 4; k++) g.fillRect(k * 64 + 3, 0, 2, h);
  });
}
