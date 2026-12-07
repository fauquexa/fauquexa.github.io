// Canvas textures for Hearst Gymnasium (procedural).
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';
// memoised per distinct argument list; callers get clones that share the drawn canvas (see lib/texmemo.js)
export const stuccoTex = memoTex(stuccoTex_raw);
export const gridGlassTex = memoTex(gridGlassTex_raw);
export const meanderTex = memoTex(meanderTex_raw);
export const doorTexH = memoTex(doorTexH_raw);
export const litGlassTex = memoTex(litGlassTex_raw);
export const skylightTex = memoTex(skylightTex_raw);
export const swagFriezeTex = memoTex(swagFriezeTex_raw);
function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.needsUpdate = true; return t;
}
// warm grey-beige cement plaster, 5 m x 5 m per tile, faint scoring lines every 1.25 m, weathering streaks
function stuccoTex_raw() {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(3); g.fillStyle = '#e9e0cc'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '90,80,64' : '255,250,240'},${0.03 + R() * 0.05})`; g.fillRect(R() * w, R() * h, 1 + R() * 3, 1 + R() * 3); }
    for (let i = 0; i < 40; i++) { const x = R() * w; g.fillStyle = `rgba(70,62,50,${0.01 + R() * 0.015})`; g.fillRect(x, 0, 3 + R() * 8, h); }
  });
}
// leaded steel casement wall: cols x rows lights, UV 0..1 over the opening; lit = warm emissive version
function gridGlassTex_raw(cols = 4, rows = 9, { lit = false } = {}) {
  return canvasTex(256, 512, (g, w, h) => {
    const R = rng(11 + cols * 7 + rows + (lit ? 5 : 0));
    g.fillStyle = lit ? '#000' : '#1c2a2c'; g.fillRect(0, 0, w, h);
    const cw = w / cols, ch = h / rows;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      if (lit) { const on = R() < 0.8; g.fillStyle = on ? `rgb(${230 + R() * 20},${170 + R() * 30},${90 + R() * 30})` : '#000'; }
      else { const l = 30 + R() * 7; g.fillStyle = `hsl(${190 + R() * 8},${10 + R() * 6}%,${l}%)`; }
      g.fillRect(c * cw + 3, r * ch + 3, cw - 6, ch - 6);
    }
    if (!lit) { g.strokeStyle = '#6d7f6f'; g.lineWidth = 5; for (let c = 0; c <= cols; c++) { g.beginPath(); g.moveTo(c * cw, 0); g.lineTo(c * cw, h); g.stroke(); } for (let r = 0; r <= rows; r++) { g.beginPath(); g.moveTo(0, r * ch); g.lineTo(w, r * ch); g.stroke(); } }
  }, false);
}
// Greek-key (meander) frieze in dark bronze
function meanderTex_raw() {
  return canvasTex(512, 64, (g, w, h) => {
    g.fillStyle = '#3f574d'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#8aa595'; g.lineWidth = 5; const s = 32;
    for (let x = 0; x < w; x += s) { g.beginPath(); g.moveTo(x + 4, h - 10); g.lineTo(x + 4, 10); g.lineTo(x + s - 6, 10); g.lineTo(x + s - 6, h - 22); g.lineTo(x + 12, h - 22); g.lineTo(x + 12, 22); g.stroke(); }
    g.fillStyle = '#26352f'; g.fillRect(0, 0, w, 4); g.fillRect(0, h - 4, w, 4);
  }, false);
}
// door: three-light glazed bronze door with transom
function doorTexH_raw({ lit = false } = {}) {
  return canvasTex(256, 384, (g, w, h) => {
    g.fillStyle = lit ? '#000' : '#1d2528'; g.fillRect(0, 0, w, h);
    const rows = 5, cols = 3, cw = w / cols, ch = h / rows, R = rng(lit ? 4 : 9);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { g.fillStyle = lit ? (R() < 0.9 ? '#e8b86a' : '#000') : `hsl(190,12%,${28 + R() * 14}%)`; g.fillRect(c * cw + 4, r * ch + 4, cw - 8, ch - 8); }
    if (!lit) { g.fillStyle = '#4a5a50'; g.fillRect(0, ch * 1.9, w, 6); g.fillRect(w / 2 - 3, ch * 1.9, 6, h); }
  }, false);
}

// ---- v2 additions ----
// night glass: the interior shows as lit panes (gym ceiling lamps: bright at the top, dimmer lower, a few dark panes), mullion lines black.
// tint 0 = warm tungsten, 1 = cool fluorescent. UV 0..1 over the opening.
function litGlassTex_raw(cols, rows, tint = 0, seed = 1) {
  return canvasTex(256, 512, (g, w, h) => {
    const R = rng(100 + seed * 13 + cols * 7 + rows);
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    const cw = w / cols, ch = h / rows;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      if (R() < 0.04) continue;
      const k = (0.55 + 0.45 * (1 - r / rows) + (R() - 0.5) * 0.12) * (tint ? 0.62 : 1);        // light falls off downwards
      const cr = tint ? 205 : 255, cg = tint ? 228 : 200, cb = tint ? 255 : 120;
      g.fillStyle = `rgb(${Math.round(cr * k)},${Math.round(cg * k)},${Math.round(cb * k)})`; g.fillRect(c * cw + 3, r * ch + 3, cw - 6, ch - 6);
    }
    g.fillStyle = '#000'; for (let c = 0; c <= cols; c += 2) g.fillRect(c * cw - 3, 0, 6, h);
  }, false);
}
// glazing bars on blue-grey glass, for roof skylights (1 tile = 1.2 m x 1.2 m)
function skylightTex_raw() {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#7fa3b0'; g.fillRect(0, 0, w, h);
    const R = rng(21); for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(255,255,255,${0.03 + R() * 0.06})`; g.fillRect(R() * w, R() * h, 6 + R() * 20, 2 + R() * 6); }
    g.strokeStyle = '#d7dcd8'; g.lineWidth = 5; g.strokeRect(0, 0, w, h);
    g.lineWidth = 2; g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke();
  });
}
// sculpted frieze (swags between rosettes, relief in shadow tones on stucco), tile = 3.2 m x 0.6 m
function swagFriezeTex_raw() {
  return canvasTex(512, 96, (g, w, h) => {
    g.fillStyle = '#e4d9c1'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(80,70,55,0.18)'; g.fillRect(0, 0, w, 4); g.fillRect(0, h - 4, w, 4);
    const n = 4, pw = w / n;
    for (let i = 0; i < n; i++) {
      const x0 = i * pw + pw / 2;
      // rosette
      g.fillStyle = 'rgba(70,60,45,0.35)'; g.beginPath(); g.arc(x0, 34, 15, 0, 7); g.fill();
      g.fillStyle = '#efe6d2'; for (let p = 0; p < 8; p++) { const a = p * Math.PI / 4; g.beginPath(); g.arc(x0 + Math.cos(a) * 8, 34 + Math.sin(a) * 8, 5, 0, 7); g.fill(); }
      g.fillStyle = 'rgba(70,60,45,0.45)'; g.beginPath(); g.arc(x0, 34, 4, 0, 7); g.fill();
      // swag to the next rosette
      g.strokeStyle = 'rgba(70,60,45,0.5)'; g.lineWidth = 9; g.beginPath(); g.moveTo(x0 + 15, 30); g.quadraticCurveTo(x0 + pw / 2, 96, x0 + pw - 15, 30); g.stroke();
      g.strokeStyle = '#f0e8d6'; g.lineWidth = 4; g.beginPath(); g.moveTo(x0 + 15, 28); g.quadraticCurveTo(x0 + pw / 2, 92, x0 + pw - 15, 28); g.stroke();
    }
  });
}
