// Canvas textures for Cory Hall (procedural). Precast panel concrete, steel sash windows (lit + unlit), doors.
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';
// memoised per distinct argument list; callers get clones that share the drawn canvas (see lib/texmemo.js)
export const panelTex = memoTex(panelTex_raw);
export const sashTex = memoTex(sashTex_raw);
export const ribbonTex = memoTex(ribbonTex_raw);
export const doorTex = memoTex(doorTex_raw);

function canvasTex(w, h, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; t.needsUpdate = true; return t;
}

// pale warm-grey precast / cast-in-place concrete, 4 m x 4 m tile: panel joints every 2 m across, every 1.333 m down
function panelTex_raw({ seed = 3, dark = 0, joints = true } = {}) {
  return canvasTex(1024, 1024, (g, w, h) => {
    const R = rng(seed), px = w / 4;
    g.fillStyle = `rgb(${Math.round(212 - dark)},${Math.round(206 - dark)},${Math.round(192 - dark)})`; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4200; i++) {                                       // mottling and pores
      const a = 0.025 + R() * 0.06, v = R() < 0.55 ? '70,64,52' : '250,246,232';
      g.fillStyle = `rgba(${v},${a})`; g.fillRect(R() * w, R() * h, 1 + R() * 3.5, 1 + R() * 3.5);
    }
    for (let i = 0; i < 26; i++) {                                         // rain streaks
      const x = R() * w, y = R() * h, L = 60 + R() * 220; const gr = g.createLinearGradient(0, y, 0, y + L);
      gr.addColorStop(0, 'rgba(90,82,66,0)'); gr.addColorStop(0.5, `rgba(90,82,66,${0.05 + R() * 0.07})`); gr.addColorStop(1, 'rgba(90,82,66,0)');
      g.fillStyle = gr; g.fillRect(x, y, 2 + R() * 5, L);
    }
    if (joints) {
      g.fillStyle = 'rgba(72,66,54,0.62)';
      for (let k = 0; k < 2; k++) g.fillRect(k * 2 * px - 1.5, 0, 3, h);
      for (let k = 0; k < 3; k++) { const y = k * h / 3; g.fillRect(0, y - 1.5, w, 3); }
      g.fillStyle = 'rgba(255,252,240,0.28)';
      for (let k = 0; k < 2; k++) g.fillRect(k * 2 * px + 1.5, 0, 1.5, h);
      for (let k = 0; k < 3; k++) { const y = k * h / 3; g.fillRect(0, y + 1.5, w, 1.5); }
    }
  });
}

// steel sash window, UV 0..1 over the opening. cols x rows lights, a heavier transom at transomAt (fraction from the top)
function sashTex_raw(cols = 3, rows = 9, { lit = false, seed = 5, transomAt = 0.66, frame = '#40372d', fw = 9 } = {}) {
  return canvasTex(256, 384, (g, w, h) => {
    const R = rng(seed + cols * 13 + rows * 7);
    const grd = g.createLinearGradient(0, 0, 0, h);
    if (lit) { grd.addColorStop(0, '#ffe9b8'); grd.addColorStop(1, '#e2a85e'); }
    else { grd.addColorStop(0, '#74858f'); grd.addColorStop(0.5, '#2c363e'); grd.addColorStop(1, '#161c21'); }
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    if (!lit) { g.fillStyle = 'rgba(190,210,225,0.16)'; g.beginPath(); g.moveTo(0, h * 0.2); g.lineTo(w, 0); g.lineTo(w, h * 0.3); g.lineTo(0, h * 0.5); g.fill();
      g.fillStyle = `rgba(222,218,204,${0.25 + R() * 0.3})`; g.fillRect(0, 0, w, h * (0.04 + R() * 0.25)); }
    else { g.fillStyle = 'rgba(90,55,20,0.3)'; g.fillRect(0, h * 0.6, w, h * 0.4); if (R() < 0.5) { g.fillStyle = 'rgba(255,250,225,0.75)'; g.fillRect(w * 0.1, h * 0.05, w * 0.8, h * 0.05); } }
    g.fillStyle = lit ? '#4a3418' : frame;
    g.fillRect(0, 0, w, fw); g.fillRect(0, h - fw, w, fw); g.fillRect(0, 0, fw, h); g.fillRect(w - fw, 0, fw, h);
    for (let i = 1; i < cols; i++) g.fillRect(i * w / cols - 2.5, 0, 5, h);
    for (let j = 1; j < rows; j++) g.fillRect(0, j * h / rows - 2.5, w, 5);
    if (transomAt) g.fillRect(0, h * transomAt - 5, w, 10);
  }, { repeat: false });
}

// ribbon glazing of the fifth floor: one bay wide, two rows of tall lights, dark bronze mullions
function ribbonTex_raw({ lit = false, seed = 9 } = {}) {
  return canvasTex(512, 256, (g, w, h) => {
    const R = rng(seed);
    const grd = g.createLinearGradient(0, 0, 0, h);
    if (lit) { grd.addColorStop(0, '#fff0c8'); grd.addColorStop(1, '#e8b468'); } else { grd.addColorStop(0, '#6f8190'); grd.addColorStop(0.55, '#2b353d'); grd.addColorStop(1, '#161c22'); }
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    if (!lit) { g.fillStyle = 'rgba(200,215,228,0.16)'; g.beginPath(); g.moveTo(0, h * 0.2); g.lineTo(w, 0); g.lineTo(w, h * 0.4); g.lineTo(0, h * 0.7); g.fill(); }
    else { g.fillStyle = 'rgba(255,252,235,0.55)'; for (let i = 0; i < 6; i++) g.fillRect(R() * w, h * 0.08, 28 + R() * 60, 7); }   // ceiling light panels
    g.fillStyle = lit ? '#4a3418' : '#3b332a';
    g.fillRect(0, 0, w, 8); g.fillRect(0, h - 8, w, 8); g.fillRect(0, 0, 8, h); g.fillRect(w - 8, 0, 8, h);
    for (let i = 1; i < 6; i++) g.fillRect(i * w / 6 - 2.5, 0, 5, h);
    g.fillRect(0, h * 0.62 - 3, w, 6);
  }, { repeat: false });
}

// aluminium-framed glass double doors with a transom; UV 0..1 over the opening (about 2.6 x 3.0 m)
function doorTex_raw({ lit = false } = {}) {
  return canvasTex(256, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    if (lit) { gr.addColorStop(0, '#ffeab8'); gr.addColorStop(1, '#f0b86a'); } else { gr.addColorStop(0, '#5f7280'); gr.addColorStop(1, '#1d2429'); }
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = lit ? '#5a4220' : '#8a8e90';
    g.fillRect(0, 0, w, 7); g.fillRect(0, 0, 7, h); g.fillRect(w - 7, 0, 7, h); g.fillRect(0, h * 0.24 - 3, w, 6); g.fillRect(w / 2 - 4, h * 0.24, 8, h * 0.76);
    for (const x of [w * 0.25, w * 0.75]) { g.fillRect(x - w * 0.19, h * 0.24, 6, h * 0.76); g.fillRect(x + w * 0.19 - 6, h * 0.24, 6, h * 0.76); g.fillRect(x - w * 0.19, h - 28, w * 0.38, 28); }
    g.fillRect(w / 2 - 22, h * 0.55, 6, 36); g.fillRect(w / 2 + 16, h * 0.55, 6, 36);
  }, { repeat: false });
}
