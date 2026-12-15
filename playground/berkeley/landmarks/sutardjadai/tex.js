// Canvas textures for Sutardja Dai Hall (procedural, no photos): the striated tan rainscreen panels, grey louvre panels,
// the window / louvre strips of the lab floors, the aluminium curtain wall, the storefront, and the grey standing-seam roof.
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';

export const panelTex = memoTex(panelTex_raw);
export const louvreTex = memoTex(louvreTex_raw);
export const stripTex = memoTex(stripTex_raw);
export const curtainTex = memoTex(curtainTex_raw);
export const storeTex = memoTex(storeTex_raw);
export const roofTex = memoTex(roofTex_raw);
export const ribbonTex = memoTex(ribbonTex_raw);
export const paverTex = memoTex(paverTex_raw);

function canvasTex(w, h, draw, { srgb = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.needsUpdate = true; return t;
}
const rgb = (c, k = 0) => `rgb(${Math.round(c[0] + k)},${Math.round(c[1] + k)},${Math.round(c[2] + k)})`;

// the rainscreen: thin horizontal courses of warm tan / brown terracotta-like boards with streaky grain, 4 m x 4 m tile
// (panel joints every 2 m across and every 1.39 m down, i.e. three per 4.17 m floor)
function panelTex_raw({ seed = 7, base = [152, 118, 92] } = {}) {
  return canvasTex(1024, 1024, (g, w, h) => {
    const R = rng(seed), px = w / 4;
    g.fillStyle = rgb(base); g.fillRect(0, 0, w, h);
    let y = 0;
    while (y < h) {                                                        // courses 6-30 cm high, each its own tone
      const ch = (0.06 + R() * 0.24) * px, k = (R() - 0.5) * 20 + (R() < 0.12 ? -10 : 0);
      for (let x0 = 0; x0 < w; x0 += px * 2) {
        const kk = k + (R() - 0.5) * 5;
        g.fillStyle = rgb([base[0] + kk, base[1] + kk * 0.9, base[2] + kk * 0.8]); g.fillRect(x0, y, px * 2, ch);
      }
      g.fillStyle = 'rgba(70,50,36,0.10)'; g.fillRect(0, y, w, 1.2);
      y += ch;
    }
    for (let i = 0; i < 2600; i++) {                                       // grain streaks along the courses
      const a = 0.03 + R() * 0.05, v = R() < 0.5 ? '90,64,46' : '226,200,172';
      g.fillStyle = `rgba(${v},${a})`; g.fillRect(R() * w, R() * h, 8 + R() * 70, 1 + R() * 1.5);
    }
    g.fillStyle = 'rgba(60,44,32,0.55)';
    for (let k = 0; k < 2; k++) g.fillRect(k * 2 * px - 1.5, 0, 3, h);    // vertical joints
    for (let k = 0; k < 3; k++) g.fillRect(0, k * h / 3 - 1.5, w, 3);    // horizontal joints
  });
}

// grey-beige horizontal louvre blades (the panels between the windows, the plant screens)
function louvreTex_raw({ base = [168, 164, 154], pitch = 10 } = {}) {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = rgb(base); g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += pitch) {
      const gr = g.createLinearGradient(0, y, 0, y + pitch);
      gr.addColorStop(0, rgb(base, 22)); gr.addColorStop(0.55, rgb(base, -4)); gr.addColorStop(0.8, rgb(base, -40)); gr.addColorStop(1, rgb(base, -55));
      g.fillStyle = gr; g.fillRect(0, y, w, pitch);
    }
  });
}

// one bay of one lab floor (1.9 m x 4.17 m): louvre panel below, window above (two lights, a transom and an open hopper),
// a thin metal sill and a sunshade blade over the window. lit: the night glow (the louvre stays dark)
function stripTex_raw({ lit = false, seed = 3 } = {}) {
  return canvasTex(256, 560, (g, w, h) => {
    const R = rng(seed);
    const yWin = h * 0.40;                                                 // window from 40% up to 96%
    if (lit) { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); }
    else {
      const base = [160, 156, 147];
      g.fillStyle = rgb(base); g.fillRect(0, h - yWin, w, yWin);
      for (let y = h - yWin; y < h; y += 9) { g.fillStyle = rgb(base, -38); g.fillRect(0, y + 6, w, 3); g.fillStyle = rgb(base, 18); g.fillRect(0, y, w, 2); }
    }
    const top = h * 0.04, bot = h - yWin - 6;
    if (lit) {
      const gr = g.createLinearGradient(0, top, 0, bot); gr.addColorStop(0, '#ffe2a8'); gr.addColorStop(1, '#f4c27a');
      g.fillStyle = gr; g.fillRect(0, top, w, bot - top);
      g.fillStyle = 'rgba(60,40,20,0.45)'; g.fillRect(w * (0.2 + R() * 0.4), bot - 70, 40, 70);
    } else {
      const gr = g.createLinearGradient(0, top, w, bot); gr.addColorStop(0, '#3e5462'); gr.addColorStop(0.5, '#56707e'); gr.addColorStop(1, '#2e3c46');
      g.fillStyle = gr; g.fillRect(0, top, w, bot - top);
      g.fillStyle = 'rgba(210,230,240,0.16)'; g.beginPath(); g.moveTo(0, bot); g.lineTo(w * 0.6, top); g.lineTo(w * 0.85, top); g.lineTo(w * 0.25, bot); g.fill();
    }
    g.fillStyle = lit ? '#2a2620' : '#8d9091';                             // frames
    g.fillRect(0, top - 4, w, 8); g.fillRect(0, bot - 4, w, 8); g.fillRect(0, top, 8, bot - top); g.fillRect(w - 8, top, 8, bot - top);
    g.fillRect(w / 2 - 4, top, 8, bot - top); g.fillRect(0, top + (bot - top) * 0.3 - 3, w, 6);
    if (!lit) { g.fillStyle = 'rgba(20,24,28,0.5)'; g.fillRect(w / 2 + 6, top + 2, w / 2 - 12, 14); }   // hopper shadow
    g.fillStyle = lit ? '#1a1814' : '#b9bab6'; g.fillRect(0, bot, w, 6);    // sill
  });
}

// aluminium curtain wall module, 2 m x 4.17 m: silver mullions, a spandrel band at the floor line, blue-green glass, a row of open sashes
function curtainTex_raw({ lit = false, seed = 5 } = {}) {
  return canvasTex(256, 512, (g, w, h) => {
    const R = rng(seed);
    if (lit) {
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#ffe7b6'); gr.addColorStop(1, '#f2c47e');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(40,30,20,0.5)'; g.fillRect(R() * w * 0.6, h * 0.62, 60, h * 0.3);
    } else {
      const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#5f7f8c'); gr.addColorStop(0.5, '#7c9ba6'); gr.addColorStop(1, '#486470');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(225,238,244,0.18)'; g.beginPath(); g.moveTo(0, h * 0.9); g.lineTo(w * 0.7, 0); g.lineTo(w, 0); g.lineTo(w * 0.2, h); g.fill();
    }
    const fr = lit ? '#2b2822' : '#c3c7c8';
    g.fillStyle = lit ? '#191714' : '#9fa4a6'; g.fillRect(0, h * 0.9, w, h * 0.1);          // spandrel at the floor line
    g.fillStyle = fr;
    g.fillRect(0, 0, 9, h); g.fillRect(w - 9, 0, 9, h); g.fillRect(w / 2 - 3, 0, 6, h * 0.9);
    for (const f of [0.0, 0.3, 0.62, 0.9]) g.fillRect(0, h * f - 4, w, 8);
    if (!lit) { g.fillStyle = 'rgba(30,36,40,0.55)'; g.fillRect(w / 2 + 4, h * 0.3 + 4, w / 2 - 12, 12); }
  });
}

// storefront: tall glass with slim dark frames, 3 m x 4 m
function storeTex_raw({ lit = false } = {}) {
  return canvasTex(256, 340, (g, w, h) => {
    if (lit) { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#fff0c8'); gr.addColorStop(1, '#f0c888'); g.fillStyle = gr; }
    else { const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#34444c'); gr.addColorStop(1, '#52656e'); g.fillStyle = gr; }
    g.fillRect(0, 0, w, h);
    if (!lit) { g.fillStyle = 'rgba(220,235,240,0.14)'; g.fillRect(w * 0.15, 0, w * 0.2, h); }
    g.fillStyle = lit ? '#2a2620' : '#585d60';
    g.fillRect(0, 0, 7, h); g.fillRect(w - 7, 0, 7, h); g.fillRect(w / 2 - 3, 0, 6, h); g.fillRect(0, 0, w, 8); g.fillRect(0, h * 0.76, w, 7); g.fillRect(0, h - 8, w, 8);
  });
}

// ribbon windows (gable ends, top floors): narrow lights in a dark frame band, 3 m x 2 m
function ribbonTex_raw({ lit = false } = {}) {
  return canvasTex(256, 170, (g, w, h) => {
    g.fillStyle = lit ? '#f6d08e' : '#41535c'; g.fillRect(0, 0, w, h);
    if (!lit) { g.fillStyle = 'rgba(220,235,240,0.15)'; g.fillRect(0, 0, w, h * 0.3); }
    g.fillStyle = lit ? '#2a2620' : '#8e9394';
    for (let x = 0; x < w; x += w / 4) g.fillRect(x, 0, 6, h);
    g.fillRect(0, 0, w, 7); g.fillRect(0, h - 7, w, 7); g.fillRect(0, h * 0.35, w, 5);
  });
}

// grey standing-seam metal roof, 4 m x 4 m (seams every 0.5 m along the slope)
function roofTex_raw({ base = [150, 152, 150] } = {}) {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(11);
    g.fillStyle = rgb(base); g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '90,92,90' : '210,212,210'},${0.03 + R() * 0.05})`; g.fillRect(R() * w, R() * h, 2 + R() * 6, 2 + R() * 30); }
    for (let x = 0; x < w; x += w / 8) { g.fillStyle = rgb(base, 30); g.fillRect(x, 0, 3, h); g.fillStyle = rgb(base, -35); g.fillRect(x + 3, 0, 2, h); }
  });
}

// light grey concrete pavers on the decks and stairs, 2.4 m x 2.4 m tile (0.6 m squares, a darker band every 2.4 m)
function paverTex_raw() {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(21), q = w / 4;
    g.fillStyle = 'rgb(196,192,184)'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const k = (R() - 0.5) * 12; g.fillStyle = `rgb(${196 + k},${192 + k},${184 + k})`; g.fillRect(i * q + 2, j * q + 2, q - 4, q - 4); }
    for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '120,116,108' : '240,236,228'},${0.05 + R() * 0.08})`; g.fillRect(R() * w, R() * h, 1 + R() * 3, 1 + R() * 3); }
    g.fillStyle = 'rgba(90,86,80,0.55)'; for (let i = 0; i <= 4; i++) { g.fillRect(i * q - 1.5, 0, 3, h); g.fillRect(0, i * q - 1.5, w, 3); }
  });
}
