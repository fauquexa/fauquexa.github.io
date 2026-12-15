// Canvas textures for O'Brien Hall (1959 stucco box) and Hesse Hall (1924 concrete lab). Procedural only.
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';

export const stuccoTex = memoTex(stuccoTex_raw);
export const concreteTex = memoTex(concreteTex_raw);
export const obWinTex = memoTex(obWinTex_raw);
export const woodDoorTex = memoTex(woodDoorTex_raw);
export const sashTex = memoTex(sashTex_raw);
export const lettersTex = memoTex(lettersTex_raw);
export const gravelTex = memoTex(gravelTex_raw);
export const membraneTex = memoTex(membraneTex_raw);
export const ringTex = memoTex(ringTex_raw);

function canvasTex(w, h, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; t.needsUpdate = true; return t;
}
const rgb = (c, d = 0) => `rgb(${Math.round(c[0] + d)},${Math.round(c[1] + d)},${Math.round(c[2] + d)})`;

// sprayed stucco, 4 m tile: fine speckle, soft cloudy patches, faint rain streaks under the coping
function stuccoTex_raw({ seed = 3, base = [128, 120, 110] } = {}) {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(seed);
    g.fillStyle = rgb(base); g.fillRect(0, 0, w, h);
    for (let i = 0; i < 40; i++) {
      const x = R() * w, y = R() * h, r = 30 + R() * 90, d = (R() - 0.5) * 16;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `rgba(${d > 0 ? '255,250,240' : '40,36,30'},${Math.abs(d) / 120})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '50,45,38' : '235,230,220'},${0.05 + R() * 0.08})`; g.fillRect(R() * w, R() * h, 1 + R() * 1.6, 1 + R() * 1.6); }
    for (let i = 0; i < 18; i++) {
      const x = R() * w, L = 40 + R() * 160, y = R() * h; const gr = g.createLinearGradient(0, y, 0, y + L);
      gr.addColorStop(0, 'rgba(60,54,46,0)'); gr.addColorStop(0.4, `rgba(60,54,46,${0.05 + R() * 0.06})`); gr.addColorStop(1, 'rgba(60,54,46,0)');
      g.fillStyle = gr; g.fillRect(x, y, 2 + R() * 4, L);
    }
  });
}

// cast concrete, 2 m tile. rust = block height (m) of horizontal rustication joints (pilaster strips, door surrounds); 0 = plain
// board-formed wall with faint form lines
function concreteTex_raw({ seed = 5, base = [196, 199, 191], rust = 0, alt = false } = {}) {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(seed), pxm = w / 2;
    g.fillStyle = rgb(base); g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) {
      const x = R() * w, y = R() * h, r = 30 + R() * 80, d = (R() - 0.5) * 14;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `rgba(${d > 0 ? '255,255,250' : '60,62,55'},${Math.abs(d) / 110})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '80,82,74' : '250,250,244'},${0.03 + R() * 0.05})`; g.fillRect(R() * w, R() * h, 1 + R() * 2, 1 + R() * 2); }
    if (!rust) {
      g.fillStyle = 'rgba(90,92,84,0.10)';
      for (let k = 0; k < 13; k++) g.fillRect(0, k * h / 13, w, 1.5);
    } else {
      const bh = rust * pxm, n = Math.round(h / bh), bhh = h / n;
      for (let k = 0; k < n; k++) {
        const y = k * bhh;
        g.fillStyle = 'rgba(60,62,56,0.8)'; g.fillRect(0, y, w, 7);
        g.fillStyle = 'rgba(255,255,250,0.45)'; g.fillRect(0, y + 7, w, 3);
        g.fillStyle = 'rgba(70,72,64,0.12)'; g.fillRect(0, y + bhh * 0.6, w, bhh * 0.4);
        if (alt) {                                          // Gibbs surround: alternating long and short blocks
          const x = (k % 2 ? 0.62 : 0.38) * w;
          g.fillStyle = 'rgba(70,72,64,0.5)'; g.fillRect(x - 2, y, 4, bhh);
        }
      }
    }
  });
}

// O'Brien steel window: two tall lights, white frame, the bottom fifth opened as hopper vents (dark band, white arms)
function obWinTex_raw({ lit = false, seed = 7, lights = 2 } = {}) {
  return canvasTex(256, 320, (g, w, h) => {
    const R = rng(seed + lights * 17);
    const grd = g.createLinearGradient(0, 0, w * 0.4, h);
    if (lit) { grd.addColorStop(0, '#fff0c4'); grd.addColorStop(1, '#e8b56c'); }
    else { grd.addColorStop(0, '#9fb3a8'); grd.addColorStop(0.5, '#5d746c'); grd.addColorStop(1, '#33433f'); }
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    const cw = w / lights;
    for (let i = 0; i < lights; i++) {
      const r = R();
      if (!lit && r < 0.35) { g.fillStyle = `rgba(215,214,200,${0.3 + R() * 0.4})`; g.fillRect(i * cw, 0, cw, h * (0.2 + R() * 0.5)); }
      if (lit && r < 0.3) { g.fillStyle = 'rgba(110,70,30,0.35)'; g.fillRect(i * cw, 0, cw, h * 0.8); }
    }
    if (!lit) { g.fillStyle = 'rgba(225,240,235,0.18)'; g.beginPath(); g.moveTo(0, h * 0.3); g.lineTo(w, h * 0.05); g.lineTo(w, h * 0.25); g.lineTo(0, h * 0.5); g.fill(); }
    const hv = h * 0.8;                                      // hopper vents
    g.fillStyle = lit ? 'rgba(80,45,15,0.5)' : 'rgba(18,24,22,0.7)'; g.fillRect(0, hv, w, h - hv);
    g.fillStyle = lit ? '#e9dcc0' : '#e6e6e0';
    const fw = 10;
    g.fillRect(0, 0, w, fw); g.fillRect(0, h - fw, w, fw); g.fillRect(0, 0, fw, h); g.fillRect(w - fw, 0, fw, h);
    for (let i = 1; i < lights; i++) g.fillRect(i * cw - 4, 0, 8, h);
    g.fillRect(0, hv - 4, w, 8);
    g.strokeStyle = lit ? '#e9dcc0' : '#f0f0ea'; g.lineWidth = 4;   // the vents' scissor arms
    for (let i = 0; i < lights; i++) for (let k = 0; k < 3; k++) { const x = i * cw + cw * (0.2 + k * 0.3); g.beginPath(); g.moveTo(x, hv + 6); g.lineTo(x + 14, h - fw); g.lineTo(x + 28, hv + 6); g.stroke(); }
  }, { repeat: false });
}

// Hesse's wooden double doors: 2 leaves x 3 x rows raised panels, dark stained wood. UV 0..1 over the opening.
function woodDoorTex_raw({ rows = 7, cols = 3, lit = false } = {}) {
  return canvasTex(256, 384, (g, w, h) => {
    g.fillStyle = '#5a3c26'; g.fillRect(0, 0, w, h);
    const lw = w / 2, m = 8;
    for (let l = 0; l < 2; l++) {
      const x0 = l * lw + m, cw = (lw - 2 * m) / cols, rh = (h - 2 * m) / rows;
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const x = x0 + i * cw + 3, y = m + j * rh + 3, pw = cw - 6, ph = rh - 6;
        const glassy = j < 2 || (j === 3);
        g.fillStyle = glassy ? (lit ? '#f4c47a' : '#3a4448') : '#6b4a30'; g.fillRect(x, y, pw, ph);
        g.fillStyle = 'rgba(30,18,10,0.55)'; g.fillRect(x, y + ph - 3, pw, 3); g.fillRect(x + pw - 3, y, 3, ph);
        g.fillStyle = 'rgba(200,160,120,0.25)'; g.fillRect(x, y, pw, 2); g.fillRect(x, y, 2, ph);
      }
    }
    g.fillStyle = '#2e1e12'; g.fillRect(w / 2 - 3, 0, 6, h);
    g.fillStyle = '#b9a27a'; g.fillRect(w / 2 - 14, h * 0.52, 5, 34); g.fillRect(w / 2 + 9, h * 0.52, 5, 34);
  }, { repeat: false });
}

// wooden sash (transoms, Hesse's tall windows): cols x rows lights, white or brown muntins
function sashTex_raw({ cols = 8, rows = 3, lit = false, seed = 11, frame = '#e8e6dc' } = {}) {
  const W = 256, H = Math.max(96, Math.min(512, Math.round(256 * rows / cols / 32) * 32));
  return canvasTex(W, H, (g, w, h) => {
    const R = rng(seed + cols * 7 + rows * 3);
    const grd = g.createLinearGradient(0, 0, w * 0.3, h);
    if (lit) { grd.addColorStop(0, '#ffe7b4'); grd.addColorStop(1, '#e3a45c'); }
    else { grd.addColorStop(0, '#93a3ab'); grd.addColorStop(0.5, '#3b474e'); grd.addColorStop(1, '#1d2428'); }
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    const cw = w / cols, rh = h / rows;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const r = R();
      if (!lit && r < 0.2) { g.fillStyle = `rgba(205,200,186,${0.3 + R() * 0.3})`; g.fillRect(i * cw, j * rh, cw, rh); }
      else if (lit && r < 0.25) { g.fillStyle = 'rgba(110,60,20,0.35)'; g.fillRect(i * cw, j * rh, cw, rh); }
    }
    g.fillStyle = lit ? '#5a4020' : frame;
    const fw = 9, mw = 4;
    g.fillRect(0, 0, w, fw); g.fillRect(0, h - fw, w, fw); g.fillRect(0, 0, fw, h); g.fillRect(w - fw, 0, fw, h);
    for (let i = 1; i < cols; i++) g.fillRect(i * cw - mw / 2, 0, mw, h);
    for (let j = 1; j < rows; j++) g.fillRect(0, j * rh - mw / 2, w, mw);
  }, { repeat: false });
}

// applied letters (alpha): bronze sans for Hesse, dark sans for O'Brien's small sign
function lettersTex_raw(text = 'HESSE HALL', color = 'rgba(38,34,28,0.95)') {
  return canvasTex(512, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.font = '700 42px Arial, Helvetica, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = color; g.fillText(text.split('').join(String.fromCharCode(8202)), w / 2, h / 2 + 2);
  }, { repeat: false });
}

// dark grey roofing gravel, 4 m tile
function gravelTex_raw(base = '#6d6a66', lo = 70) {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(41);
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 16000; i++) { const v = lo + R() * 110; g.fillStyle = `rgba(${v},${v - 4},${v - 8},0.55)`; g.fillRect(R() * w, R() * h, 1 + R() * 2.5, 1 + R() * 2.5); }
    for (let i = 0; i < 8; i++) { g.fillStyle = `rgba(40,38,34,${0.05 + R() * 0.06})`; g.beginPath(); g.ellipse(R() * w, R() * h, 20 + R() * 60, 10 + R() * 30, R() * 3, 0, Math.PI * 2); g.fill(); }
  });
}

// pale single-ply membrane with seams, 8 m tile
function membraneTex_raw({ base = [222, 220, 214] } = {}) {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(77);
    g.fillStyle = rgb(base); g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '120,115,100' : '255,255,250'},${0.03 + R() * 0.05})`; g.fillRect(R() * w, R() * h, 2 + R() * 8, 2 + R() * 8); }
    g.fillStyle = 'rgba(150,145,130,0.35)';
    for (let k = 0; k < 4; k++) g.fillRect(0, k * h / 4, w, 2);
    for (let i = 0; i < 12; i++) { g.fillStyle = `rgba(110,104,90,${0.04 + R() * 0.06})`; g.beginPath(); g.ellipse(R() * w, R() * h, 10 + R() * 40, 6 + R() * 20, R() * 3, 0, Math.PI * 2); g.fill(); }
  });
}

// the courtyard's paved disc: concentric bands of dark and pale exposed-aggregate concrete, with radial joints
function ringTex_raw() {
  return canvasTex(512, 512, (g, w) => {
    const c = w / 2, R = rng(5);
    g.clearRect(0, 0, w, w);
    const bands = ['#d2c3a2', '#8f7b62', '#d8c9a8', '#94806a', '#d4c5a4', '#8c785f', '#dccdac'];
    for (let i = 0; i < bands.length; i++) { g.fillStyle = bands[i]; g.beginPath(); g.arc(c, c, c - 2 - i * (c - 2) / bands.length, 0, Math.PI * 2); g.fill(); }
    for (let i = 0; i < 6000; i++) { const a = R() * Math.PI * 2, r = R() * (c - 4); g.fillStyle = `rgba(${R() < 0.5 ? '40,36,30' : '250,245,230'},0.12)`; g.fillRect(c + Math.cos(a) * r, c + Math.sin(a) * r, 2, 2); }
    g.strokeStyle = 'rgba(50,45,38,0.5)'; g.lineWidth = 2;
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; g.beginPath(); g.moveTo(c + Math.cos(a) * 30, c + Math.sin(a) * 30); g.lineTo(c + Math.cos(a) * (c - 3), c + Math.sin(a) * (c - 3)); g.stroke(); }
  }, { repeat: false });
}
