// Canvas textures for the Bancroft Library / Doe Annex (no photo textures).
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';
// memoised per distinct argument list; callers get clones that share the drawn canvas (see lib/texmemo.js)
export const sashTex = memoTex(sashTex_raw);
export const corrugatedTex = memoTex(corrugatedTex_raw);
export const louvreTex = memoTex(louvreTex_raw);
export const frizeTex = memoTex(frizeTex_raw);

function canvasTex(w, h, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; t.needsUpdate = true; return t;
}

// steel/wood sash window, white frames: cols x rows panes, dark glass with a faint interior (blinds, ceiling light band).
// UV 0..1 over the whole opening. `lit` gives the warm night version (used as emissive map).
function sashTex_raw(cols = 3, rows = 4, { lit = false, seed = 3 } = {}) {
  return canvasTex(256, 384, (g, w, h) => {
    const R = rng(seed);
    const grd = g.createLinearGradient(0, 0, 0, h);
    if (lit) { grd.addColorStop(0, '#ffe2a8'); grd.addColorStop(1, '#d89a52'); }
    else { grd.addColorStop(0, '#5d6a72'); grd.addColorStop(0.45, '#2a3238'); grd.addColorStop(1, '#1b2024'); }
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    if (!lit) {                                       // sky reflection streak + blind at the top
      g.fillStyle = 'rgba(190,210,225,0.18)'; g.beginPath(); g.moveTo(0, h * 0.15); g.lineTo(w, 0); g.lineTo(w, h * 0.25); g.lineTo(0, h * 0.45); g.fill();
      g.fillStyle = `rgba(225,222,210,${0.35 + R() * 0.3})`; g.fillRect(0, 0, w, h * (0.08 + R() * 0.25));
    } else { g.fillStyle = 'rgba(80,50,20,0.35)'; g.fillRect(0, h * 0.55, w, h * 0.45); }
    g.fillStyle = lit ? '#3a2a18' : '#eeece6';
    const f = 12;                                     // outer frame
    g.fillRect(0, 0, w, f); g.fillRect(0, h - f, w, f); g.fillRect(0, 0, f, h); g.fillRect(w - f, 0, f, h);
    for (let i = 1; i < cols; i++) g.fillRect(i * w / cols - 3, 0, 6, h);
    for (let j = 1; j < rows; j++) g.fillRect(0, j * h / rows - (j === rows / 2 ? 5 : 3), w, j === rows / 2 ? 10 : 6);
  }, { repeat: false });
}

// grey corrugated metal cladding of the rooftop penthouses (vertical ribs, a horizontal joint every 1.2 m); 512 px = 4 m
function corrugatedTex_raw() {
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#9ea3a6'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 8) { const grd = g.createLinearGradient(x, 0, x + 8, 0); grd.addColorStop(0, 'rgba(255,255,255,0.16)'); grd.addColorStop(0.5, 'rgba(0,0,0,0.10)'); grd.addColorStop(1, 'rgba(255,255,255,0.10)'); g.fillStyle = grd; g.fillRect(x, 0, 8, h); }
    g.fillStyle = 'rgba(60,64,68,0.5)'; for (let y = 0; y < h; y += 154) g.fillRect(0, y, w, 2);
  });
}
// louvred vent panel for the penthouses
function louvreTex_raw() {
  return canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = '#7d8286'; g.fillRect(0, 0, w, h);
    for (let y = 6; y < h - 6; y += 9) { g.fillStyle = '#3d4246'; g.fillRect(6, y, w - 12, 4); g.fillStyle = '#b7bcbf'; g.fillRect(6, y + 4, w - 12, 2); }
    g.strokeStyle = '#5c6165'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6);
  }, { repeat: false });
}
// incised lettering on the frieze over the east entrance ("THE BANCROFT LIBRARY"), stone colour
function frizeTex_raw(text = 'THE BANCROFT LIBRARY') {
  return canvasTex(1024, 128, (g, w, h) => {
    g.fillStyle = '#f2efe8'; g.fillRect(0, 0, w, h);
    g.font = '600 62px Georgia, "Times New Roman", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (g.letterSpacing !== undefined) g.letterSpacing = '8px';
    g.fillStyle = 'rgba(255,255,255,0.8)'; g.fillText(text, w / 2 + 2, h / 2 + 3);
    g.fillStyle = '#5b554c'; g.fillText(text, w / 2, h / 2);
  }, { repeat: false });
}
