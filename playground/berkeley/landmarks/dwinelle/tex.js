// Canvas textures for Dwinelle Hall (procedural): facade tiles (4 bays x 2 floors of steel-sash windows in stucco/concrete),
// plain stucco, glass doors. Window geometry is in metres so that one tile repeats every 4 bays / 2 storeys.
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';
// memoised per distinct argument list; callers get clones that share the drawn canvas (see lib/texmemo.js)
export const facadeTex = memoTex(facadeTex_raw);
export const stuccoTex = memoTex(stuccoTex_raw);
export const doorTex = memoTex(doorTex_raw);

function canvasTex(w, h, draw, { srgb = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.needsUpdate = true; return t;
}

// kinds: office = 3.0 m bays, 3.35 m storeys, narrow 3-light windows (the 1950 office block);
//        class = 4.2 m bays, 4.2 m storeys, wide windows with a transom (classroom wings, as in the plaza facade photo)
export const KINDS = {
  office: { bay: 3.0, floor: 3.35, ww: 1.5, wh: 1.85, sill: 0.95, cols: 3, rows: 3 },
  class: { bay: 4.2, floor: 4.2, ww: 2.05, wh: 2.35, sill: 0.95, cols: 3, rows: 4 },
};

function facadeTex_raw(kind, { lit = false, seed = 5 } = {}) {
  const K = KINDS[kind], PXM = kind === 'office' ? 70 : 52;               // pixels per metre
  const W = Math.round(4 * K.bay * PXM), H = Math.round(2 * K.floor * PXM);
  return canvasTex(W, H, (g) => {
    const R = rng(seed + (lit ? 100 : 0));
    if (lit) { g.fillStyle = '#000'; g.fillRect(0, 0, W, H); }
    else {
      g.fillStyle = '#f3efe4'; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 2600; i++) { const v = 205 + R() * 50 | 0; g.fillStyle = `rgba(${v},${v - 3},${v - 10},0.16)`; g.fillRect(R() * W, R() * H, 1 + R() * 3, 1 + R() * 3); }
      for (let i = 0; i < 9; i++) { const x = R() * W; g.fillStyle = 'rgba(70,60,50,0.035)'; g.fillRect(x, 0, 2 + R() * 6, H); }   // faint rain streaks
    }
    const ww = K.ww * PXM, wh = K.wh * PXM;
    for (let f = 0; f < 2; f++) for (let b = 0; b < 4; b++) {
      const cx = (b + 0.5) * K.bay * PXM, yb = H - (f * K.floor + K.sill) * PXM, x0 = cx - ww / 2, y0 = yb - wh;
      if (lit) {
        if (R() < 0.5) {
          g.fillStyle = R() < 0.25 ? '#ffe9b0' : R() < 0.5 ? '#ffd78a' : '#f6c872';
          g.fillRect(x0 + 4, y0 + 4, ww - 8, wh - 8);
          g.fillStyle = 'rgba(0,0,0,0.55)';                                  // mullions stay dark
          const cw = (ww - 8) / K.cols; for (let c = 1; c < K.cols; c++) g.fillRect(x0 + 4 + c * cw - 1.5, y0 + 4, 3, wh - 8);
          for (let r = 1; r < K.rows; r++) g.fillRect(x0 + 4, y0 + 4 + r * (wh - 8) / K.rows - 1.5, ww - 8, 3);
        }
        continue;
      }
      // recessed reveal (shadow on top and left), sill, head
      g.fillStyle = 'rgba(60,52,44,0.38)'; g.fillRect(x0 - 5, y0 - 8, ww + 10, wh + 8);
      g.fillStyle = '#e9e3d5'; g.fillRect(x0 - 9, yb + 1, ww + 18, 8);       // projecting sill
      g.fillStyle = 'rgba(70,60,50,0.4)'; g.fillRect(x0 - 9, yb + 9, ww + 18, 3);
      g.fillStyle = '#e8e2d3'; g.fillRect(x0 - 8, y0 - 14, ww + 16, 7);       // head
      // sash frame (painted steel, off-white) and glass
      g.fillStyle = '#f7f5ee'; g.fillRect(x0, y0, ww, wh);
      const gl = g.createLinearGradient(0, y0, 0, y0 + wh); gl.addColorStop(0, '#6f8798'); gl.addColorStop(0.55, '#8ea3b1'); gl.addColorStop(1, '#4f6272');
      const fw = 4, cw = (ww - 2 * fw) / K.cols, rh = (wh - 2 * fw) / K.rows;
      for (let c = 0; c < K.cols; c++) for (let r = 0; r < K.rows; r++) {
        g.fillStyle = gl; g.fillRect(x0 + fw + c * cw + 1.5, y0 + fw + r * rh + 1.5, cw - 3, rh - 3);
        if (R() < 0.18) { g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(x0 + fw + c * cw + 1.5, y0 + fw + r * rh + 1.5, cw - 3, rh - 3); }
      }
      if (R() < 0.35) { g.fillStyle = 'rgba(235,230,215,0.8)'; g.fillRect(x0 + fw, y0 + fw, ww - 2 * fw, wh * (0.25 + R() * 0.5)); }      // a blind half drawn
    }
  });
}

function stuccoTex_raw(seed = 3) {
  return canvasTex(256, 256, (g, w, h) => {
    const R = rng(seed); g.fillStyle = '#f1ede2'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2200; i++) { const v = 200 + R() * 55 | 0; g.fillStyle = `rgba(${v},${v - 2},${v - 8},0.2)`; g.fillRect(R() * w, R() * h, 1 + R() * 2.5, 1 + R() * 2.5); }
  });
}

// entrance bay: dark recess, bronze-framed glass doors with a transom (day / lit)
function doorTex_raw({ lit = false } = {}) {
  return canvasTex(256, 384, (g, w, h) => {
    g.fillStyle = lit ? '#1b150b' : '#1d2226'; g.fillRect(0, 0, w, h);
    const tr = h * 0.22;
    for (let i = 0; i < 2; i++) for (let k = 0; k < 2; k++) {
      const x0 = 14 + k * (w - 28) / 2, ww = (w - 28) / 2 - 6, y0 = tr + 10, hh = h - tr - 24;
      g.fillStyle = lit ? '#ffd88a' : '#33464f'; g.fillRect(x0 + 5, y0 + 5, ww - 10, hh - 10);
      g.fillStyle = lit ? '#5a3c10' : '#2a2a28'; g.fillRect(x0 + ww / 2 - 1.5, y0 + 5, 3, hh - 10);
      g.fillStyle = lit ? '#7d5a1c' : '#7f6a4a'; g.fillRect(x0 + ww - 12, y0 + hh * 0.5, 4, 26);
    }
    g.fillStyle = lit ? '#ffcf78' : '#3c5058'; g.fillRect(14, 10, w - 28, tr - 14);
    g.fillStyle = lit ? '#5a3c10' : '#2a2a28'; for (let k = 1; k < 4; k++) g.fillRect(14 + k * (w - 28) / 4 - 1.5, 10, 3, tr - 14);
  });
}
