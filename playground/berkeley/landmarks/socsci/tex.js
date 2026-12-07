// Canvas textures for the Social Sciences Building (procedural, no photos).
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';
// memoised per distinct argument list; callers get clones that share the drawn canvas (see lib/texmemo.js)
export const concreteTex = memoTex(concreteTex_raw);
export const redPanelTex = memoTex(redPanelTex_raw);
export const paneTex = memoTex(paneTex_raw);

function canvasTex(w, h, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; t.needsUpdate = true; return t;
}

// board-formed / precast concrete, 4 m x 4 m per tile: faint horizontal pour lines, speckle, a few stains.
// base = [r,g,b]; rows = pour lines per tile
function concreteTex_raw({ base = [186, 188, 178], seed = 3, rows = 8, stain = 0.5 } = {}) {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(seed);
    g.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 2600; k++) {
      const v = R() < 0.5 ? 255 : 0; g.fillStyle = `rgba(${v},${v},${v},${0.02 + R() * 0.05})`;
      g.fillRect(R() * w, R() * h, 1 + R() * 3, 1 + R() * 3);
    }
    for (let r = 0; r < rows; r++) {
      const y = r * h / rows; g.fillStyle = 'rgba(40,40,36,0.13)'; g.fillRect(0, y, w, 2);
      g.fillStyle = 'rgba(255,255,250,0.07)'; g.fillRect(0, y + 2, w, 2);
    }
    for (let k = 0; k < 14 * stain; k++) {                         // rain streaks
      const x = R() * w, y0 = R() * h * 0.6, l = 40 + R() * 160;
      const gr = g.createLinearGradient(0, y0, 0, y0 + l); gr.addColorStop(0, 'rgba(60,58,50,0.0)'); gr.addColorStop(0.3, 'rgba(60,58,50,0.10)'); gr.addColorStop(1, 'rgba(60,58,50,0)');
      g.fillStyle = gr; g.fillRect(x, y0, 3 + R() * 7, l);
    }
  });
}

// painted red-brown panel (the top-floor recess and the penthouse): flat colour, faint vertical joints
function redPanelTex_raw() {
  return canvasTex(256, 256, (g, w, h) => {
    const R = rng(21);
    g.fillStyle = '#8c4333'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 900; k++) { g.fillStyle = `rgba(${R() < 0.5 ? '255,220,200' : '40,10,5'},${0.03 + R() * 0.05})`; g.fillRect(R() * w, R() * h, 1 + R() * 3, 1 + R() * 3); }
    g.fillStyle = 'rgba(40,12,8,0.25)'; for (let x = 0; x < w; x += 64) g.fillRect(x, 0, 2, h);
  });
}

// one window, UV 0..1 over the glass: sky reflection, a thin frame, a mullion; lit = warm interior (emissive map)
function paneTex_raw({ lit = false, seed = 1, cols = 2 } = {}) {
  return canvasTex(128, 128, (g, w, h) => {
    const R = rng(seed + cols * 7);
    if (lit) {
      const warm = [[255, 214, 140], [255, 232, 176], [226, 238, 255], [255, 200, 120]][R() * 4 | 0];
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, `rgb(${warm[0]},${warm[1]},${warm[2]})`); gr.addColorStop(1, `rgb(${warm[0] * 0.7 | 0},${warm[1] * 0.65 | 0},${warm[2] * 0.55 | 0})`);
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      if (R() < 0.6) { g.fillStyle = 'rgba(60,40,20,0.55)'; g.fillRect(R() * w * 0.5, h * 0.55, w * (0.2 + R() * 0.3), h * 0.45); }   // desk / shelf
      g.fillStyle = '#000'; g.fillRect(0, 0, w, 5); g.fillRect(0, h - 5, w, 5); g.fillRect(0, 0, 5, h); g.fillRect(w - 5, 0, 5, h);
      for (let c = 1; c < cols; c++) g.fillRect(w * c / cols - 2, 0, 4, h);
    } else {
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#6f8796'); gr.addColorStop(0.5, '#34444f'); gr.addColorStop(1, '#1c2830');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(255,255,255,0.10)'; g.beginPath(); g.moveTo(0, h); g.lineTo(w * 0.5, 0); g.lineTo(w * 0.75, 0); g.lineTo(w * 0.25, h); g.fill();
      if (R() < 0.35) { g.fillStyle = 'rgba(230,225,205,0.35)'; g.fillRect(0, 0, w, h * (0.15 + R() * 0.3)); }          // blind
      g.fillStyle = '#c9cbc4'; g.fillRect(0, 0, w, 5); g.fillRect(0, h - 5, w, 5); g.fillRect(0, 0, 5, h); g.fillRect(w - 5, 0, 5, h);
      for (let c = 1; c < cols; c++) g.fillRect(w * c / cols - 2, 0, 4, h);
    }
  }, { repeat: false });
}
