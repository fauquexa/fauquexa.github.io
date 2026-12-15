// Canvas textures for Cory Hall (procedural). Precast panel concrete, steel sash windows (lit + unlit), doors.
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';
// memoised per distinct argument list; callers get clones that share the drawn canvas (see lib/texmemo.js)
export const panelTex = memoTex(panelTex_raw);
export const sashTex = memoTex(sashTex_raw);
export const ribbonTex = memoTex(ribbonTex_raw);
export const doorTex = memoTex(doorTex_raw);
export const medallionTex = memoTex(medallionTex_raw);
export const lettersTex = memoTex(lettersTex_raw);
export const roofTex = memoTex(roofTex_raw);
export const gridSashTex = memoTex(gridSashTex_raw);

function canvasTex(w, h, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; t.needsUpdate = true; return t;
}

// pale warm-grey precast / cast-in-place concrete, 4 m x 4 m tile: panel joints every 2 m across, every 1.333 m down
function panelTex_raw({ seed = 3, dark = 0, joints = true, base = [212, 206, 192] } = {}) {
  return canvasTex(1024, 1024, (g, w, h) => {
    const R = rng(seed), px = w / 4;
    g.fillStyle = `rgb(${Math.round(base[0] - dark)},${Math.round(base[1] - dark)},${Math.round(base[2] - dark)})`; g.fillRect(0, 0, w, h);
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

// steel sash window as in the photos: thin dark-brown muntins on a square-ish grid, a row of open hopper sashes (darker band),
// cols x rows lights. UV 0..1 over the opening.
function gridSashTex_raw(cols = 4, rows = 12, { lit = false, seed = 21, hopper = -1 } = {}) {
  const W = 256, H = Math.max(128, Math.min(1024, Math.round(256 * rows / cols / 32) * 32));
  return canvasTex(W, H, (g, w, h) => {
    const R = rng(seed + cols * 31 + rows * 7);
    const grd = g.createLinearGradient(0, 0, w * 0.3, h);
    if (lit) { grd.addColorStop(0, '#ffe6b0'); grd.addColorStop(1, '#e09f55'); }
    else { grd.addColorStop(0, '#8da0ae'); grd.addColorStop(0.45, '#3a4750'); grd.addColorStop(1, '#1a2127'); }
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    const cw = w / cols, rh = h / rows;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {             // per-light variation: blinds, reflections
      const r = R();
      if (!lit && r < 0.22) { g.fillStyle = `rgba(210,206,192,${0.35 + R() * 0.35})`; g.fillRect(i * cw, j * rh, cw, rh); }
      else if (!lit && r < 0.4) { g.fillStyle = 'rgba(170,195,215,0.22)'; g.fillRect(i * cw, j * rh, cw, rh); }
      else if (lit && r < 0.3) { g.fillStyle = 'rgba(120,70,25,0.35)'; g.fillRect(i * cw, j * rh, cw, rh); }
    }
    if (hopper >= 0) { g.fillStyle = lit ? 'rgba(90,50,15,0.45)' : 'rgba(10,14,18,0.55)'; g.fillRect(0, hopper * rh, w, rh * 2); }
    g.fillStyle = lit ? '#4a3418' : '#3d2f24';
    const fw = 7, mw = 3.2;
    g.fillRect(0, 0, w, fw); g.fillRect(0, h - fw, w, fw); g.fillRect(0, 0, fw, h); g.fillRect(w - fw, 0, fw, h);
    for (let i = 1; i < cols; i++) g.fillRect(i * cw - mw / 2, 0, mw, h);
    for (let j = 1; j < rows; j++) g.fillRect(0, j * rh - mw / 2, w, mw);
    if (hopper >= 0) { g.fillRect(0, hopper * rh - 3, w, 6); g.fillRect(0, (hopper + 2) * rh - 3, w, 6); }
  }, { repeat: false });
}

// the bronze roundel on the arched pediments: a ring with a stylised chip / circuit motif, verdigris
function medallionTex_raw() {
  return canvasTex(256, 256, (g, w) => {
    const c = w / 2;
    g.fillStyle = '#c9c5b6'; g.fillRect(0, 0, w, w);
    g.fillStyle = '#5f8a74'; g.beginPath(); g.arc(c, c, c - 4, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#9fb9a2'; g.beginPath(); g.arc(c, c, c - 16, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#3f6452'; g.lineWidth = 7;
    g.beginPath(); g.arc(c, c, c - 34, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#4b735f'; g.fillRect(c - 34, c - 34, 68, 68);                      // the die
    g.fillStyle = '#b7cbb5'; g.fillRect(c - 24, c - 24, 48, 48);
    g.strokeStyle = '#4b735f'; g.lineWidth = 6;
    for (let k = -2; k <= 2; k++) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {   // pins out to the ring
      const o = k * 13; g.beginPath();
      if (dx) { g.moveTo(c + dx * 34, c + o); g.lineTo(c + dx * (c - 36), c + o); } else { g.moveTo(c + o, c + dy * 34); g.lineTo(c + o, c + dy * (c - 36)); }
      g.stroke();
    }
  }, { repeat: false });
}

// incised "CORY HALL" letters (alpha)
function lettersTex_raw(text = 'CORY HALL') {
  return canvasTex(512, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.font = '600 44px "Times New Roman", Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = 'rgba(40,36,30,0.92)';
    const t = text.split('').join(String.fromCharCode(8202));
    g.fillText(t, w / 2, h / 2 + 2);
  }, { repeat: false });
}

// white single-ply roof membrane with seams and some grime; 8 m tile
function roofTex_raw() {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(77);
    g.fillStyle = '#e4e2dc'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1600; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '120,115,100' : '255,255,250'},${0.03 + R() * 0.05})`; g.fillRect(R() * w, R() * h, 2 + R() * 8, 2 + R() * 8); }
    g.fillStyle = 'rgba(150,145,130,0.35)';
    for (let k = 0; k < 4; k++) g.fillRect(0, k * h / 4, w, 2);
    for (let i = 0; i < 10; i++) { g.fillStyle = `rgba(110,104,90,${0.04 + R() * 0.06})`; g.beginPath(); g.ellipse(R() * w, R() * h, 10 + R() * 40, 6 + R() * 20, R() * 3, 0, Math.PI * 2); g.fill(); }
  });
}
