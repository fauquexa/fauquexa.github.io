// Canvas textures for Wheeler Hall (procedural, no photos).
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';
// memoised per distinct argument list; callers get clones that share the drawn canvas (see lib/texmemo.js)
export const ashlarTex = memoTex(ashlarTex_raw);
export const sashTex = memoTex(sashTex_raw);
export const archWindowTex = memoTex(archWindowTex_raw);
export const doorTex = memoTex(doorTex_raw);
export const swagTex = memoTex(swagTex_raw);
export const dentilTex = memoTex(dentilTex_raw);
export const brickTex = memoTex(brickTex_raw);
export const railTex = memoTex(railTex_raw);
export const fluteTex = memoTex(fluteTex_raw);
export const surroundTex = memoTex(surroundTex_raw);
export const cartoucheTex = memoTex(cartoucheTex_raw);

function canvasTex(w, h, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; t.needsUpdate = true; return t;
}

// pale grey-white granite ashlar: 4 m x 4 m per tile, courses of `course` m, staggered joints.
// rust = true: deeper horizontal grooves (rusticated base), joints every course.
function ashlarTex_raw({ course = 0.5, rust = false, seed = 7 } = {}) {
  return canvasTex(1024, 1024, (g, w, h) => {
    const R = rng(seed), px = w / 4, rows = Math.round(4 / course), rh = h / rows;
    g.fillStyle = '#dcd8cd'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < rows; r++) {
      const y = r * rh, bw = (1.1 + R() * 0.5) * px, off = R() * bw;
      for (let x = -off; x < w; x += bw) {
        const l = 80 + R() * 6, s = 5 + R() * 5, hue = 38 + R() * 10;
        g.fillStyle = `hsl(${hue},${s}%,${l}%)`; g.fillRect(x, y, bw, rh);
        // speckle
        for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(${R() < 0.5 ? '70,66,60' : '255,255,250'},${0.05 + R() * 0.08})`; g.fillRect(x + R() * bw, y + R() * rh, 1 + R() * 2, 1 + R() * 2); }
        g.fillStyle = 'rgba(95,90,80,0.55)'; g.fillRect(x, y, 2, rh);                 // vertical joint
      }
      g.fillStyle = rust ? 'rgba(70,66,58,0.78)' : 'rgba(95,90,80,0.55)';
      g.fillRect(0, y, w, rust ? 7 : 2);
      if (rust) { g.fillStyle = 'rgba(255,255,250,0.35)'; g.fillRect(0, y + 8, w, 2); }
    }
  });
}

// sash window, UV 0..1 over the opening. cols x rows lights, meeting rail in the middle. lit = warm night version (emissive map)
function sashTex_raw(cols = 3, rows = 6, { lit = false, arch = false, seed = 5, bars = 0.7 } = {}) {
  return canvasTex(256, 384, (g, w, h) => {
    const R = rng(seed + cols * 13 + rows);
    const grd = g.createLinearGradient(0, 0, 0, h);
    if (lit) { grd.addColorStop(0, '#ffe7b4'); grd.addColorStop(1, '#e0a45a'); }
    else { grd.addColorStop(0, '#6a7a86'); grd.addColorStop(0.5, '#2c363e'); grd.addColorStop(1, '#171d22'); }
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    if (!lit) { g.fillStyle = 'rgba(190,210,225,0.16)'; g.beginPath(); g.moveTo(0, h * 0.2); g.lineTo(w, 0); g.lineTo(w, h * 0.3); g.lineTo(0, h * 0.5); g.fill();
      g.fillStyle = `rgba(228,224,210,${0.3 + R() * 0.35})`; g.fillRect(0, 0, w, h * (0.05 + R() * 0.3)); }
    else { g.fillStyle = 'rgba(90,55,20,0.35)'; g.fillRect(0, h * 0.55, w, h * 0.45); if (R() < 0.5) { g.fillStyle = 'rgba(255,250,225,0.8)'; g.fillRect(w * 0.1, h * 0.04, w * 0.8, h * 0.05); } }
    g.fillStyle = lit ? '#4a3418' : '#f1efe8';
    const f = 11, bw = bars * 5;
    g.fillRect(0, 0, w, f); g.fillRect(0, h - f, w, f); g.fillRect(0, 0, f, h); g.fillRect(w - f, 0, f, h);
    for (let i = 1; i < cols; i++) g.fillRect(i * w / cols - bw / 2, 0, bw, h);
    for (let j = 1; j < rows; j++) g.fillRect(0, j * h / rows - (j === rows / 2 ? 5 : bw / 2), w, j === rows / 2 ? 10 : bw);
    if (arch) { g.fillRect(0, h * 0.22, w, 8); }
  }, { repeat: false });
}

// tall arched pavilion window: semicircular fanlight with radiating bars, below 3 x 8 lights with a transom
function archWindowTex_raw({ lit = false } = {}) {
  return canvasTex(256, 640, (g, w, h) => {
    const R = rng(21);
    const grd = g.createLinearGradient(0, 0, 0, h);
    if (lit) { grd.addColorStop(0, '#ffe2a8'); grd.addColorStop(1, '#d99a50'); } else { grd.addColorStop(0, '#6e808c'); grd.addColorStop(0.5, '#2a343b'); grd.addColorStop(1, '#161b20'); }
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    if (!lit) { g.fillStyle = 'rgba(200,215,228,0.16)'; g.beginPath(); g.moveTo(0, h * 0.1); g.lineTo(w, 0); g.lineTo(w, h * 0.25); g.lineTo(0, h * 0.42); g.fill(); }
    g.fillStyle = lit ? '#4a3418' : '#f1efe8';
    const f = 10, ar = w / 2, rows = 9, y0 = ar;
    g.fillRect(0, y0, f, h - y0); g.fillRect(w - f, y0, f, h - y0); g.fillRect(0, h - f, w, f);
    for (let i = 1; i < 3; i++) g.fillRect(i * w / 3 - 2, y0, 4, h - y0);
    for (let j = 1; j < rows; j++) g.fillRect(0, y0 + j * (h - y0) / rows - 2, w, j === 3 ? 8 : 4);
    g.lineWidth = f; g.strokeStyle = g.fillStyle; g.beginPath(); g.arc(ar, ar, ar - f / 2, Math.PI, 0); g.stroke();
    g.lineWidth = 4;
    for (let k = 0; k <= 8; k++) { const a = Math.PI + (k / 8) * Math.PI; g.beginPath(); g.moveTo(ar, ar); g.lineTo(ar + Math.cos(a) * ar, ar + Math.sin(a) * ar); g.stroke(); }
    g.beginPath(); g.arc(ar, ar, ar * 0.5, Math.PI, 0); g.stroke();
    g.fillRect(0, ar - 4, w, 8);
  }, { repeat: false });
}

// double doors under an arched fanlight (golden-tan painted wood + glazed fanlight). UV 0..1 over the full arch opening (w 3.3 x h 4.7)
function doorTex_raw({ lit = false } = {}) {
  return canvasTex(256, 384, (g, w, h) => {
    const ar = w / 2, dy = ar;                           // fanlight occupies the top semicircle
    g.fillStyle = lit ? '#2a1c0c' : '#1c1814'; g.fillRect(0, 0, w, h);
    // fanlight glass
    const fg = g.createLinearGradient(0, 0, 0, dy * 1.2);
    if (lit) { fg.addColorStop(0, '#ffe7b4'); fg.addColorStop(1, '#e0a45a'); } else { fg.addColorStop(0, '#6e808c'); fg.addColorStop(1, '#222a30'); }
    g.fillStyle = fg; g.fillRect(0, 0, w, dy * 1.2);
    g.strokeStyle = lit ? '#4a3418' : '#d9d3c0'; g.lineWidth = 4;
    for (let k = 0; k <= 7; k++) { const a = Math.PI + (k / 7) * Math.PI; g.beginPath(); g.moveTo(ar, dy * 1.2); g.lineTo(ar + Math.cos(a) * ar * 1.2, dy * 1.2 + Math.sin(a) * ar * 1.2); g.stroke(); }
    g.beginPath(); g.arc(ar, dy * 1.2, ar * 0.55, Math.PI, 0); g.stroke();
    // doors
    const y0 = dy * 1.2 + 6;
    g.fillStyle = '#d4b062'; g.fillRect(4, y0, w - 8, h - y0);
    for (const x of [8, w / 2 + 3]) {
      const pw = w / 2 - 11;
      g.fillStyle = '#b08d45'; g.fillRect(x, y0 + 4, pw, h - y0 - 8);
      g.fillStyle = '#e3c577'; g.fillRect(x + 6, y0 + 12, pw - 12, (h - y0) * 0.32);                    // glazed panel
      g.fillStyle = lit ? '#ffd98a' : '#2d3840'; g.fillRect(x + 12, y0 + 18, pw - 24, (h - y0) * 0.32 - 12);
      g.fillStyle = '#c6a355'; g.fillRect(x + 6, y0 + (h - y0) * 0.44, pw - 12, (h - y0) * 0.45);      // lower panel
      g.fillStyle = 'rgba(70,50,20,0.5)'; g.strokeStyle = 'rgba(70,50,20,0.7)'; g.lineWidth = 2; g.strokeRect(x + 12, y0 + (h - y0) * 0.5, pw - 24, (h - y0) * 0.33);
    }
    g.fillStyle = '#6e5320'; g.fillRect(w / 2 - 2, y0, 4, h - y0);
  }, { repeat: false });
}

// garland / swag relief between the pilaster pairs of the pavilions (light stone, shaded relief). 4 x 1 m tile
function swagTex_raw() {
  return canvasTex(512, 128, (g, w, h) => {
    g.fillStyle = '#d6d1c4'; g.fillRect(0, 0, w, h);
    const R = rng(33);
    g.strokeStyle = 'rgba(90,84,72,0.7)'; g.lineWidth = 3;
    for (let i = 0; i < 3; i++) {                                            // three swags hanging from rosettes
      const x0 = w * (i / 3) + 24, x1 = w * ((i + 1) / 3) - 24;
      for (let k = 0; k < 40; k++) {
        const t = k / 39, x = x0 + (x1 - x0) * t, y = 30 + Math.sin(t * Math.PI) * 56 + R() * 3;
        g.fillStyle = `rgba(${90 + R() * 40},${86 + R() * 30},${74 + R() * 30},0.85)`; g.beginPath(); g.ellipse(x, y, 7, 11, (t - 0.5) * 1.2, 0, 7); g.fill();
      }
      g.fillStyle = '#a9a394'; g.beginPath(); g.arc(x0 - 8, 28, 12, 0, 7); g.fill(); g.beginPath(); g.arc(x1 + 8, 28, 12, 0, 7); g.fill();
      g.strokeStyle = 'rgba(250,248,240,0.5)'; g.beginPath(); g.arc(x0 - 8, 28, 12, 0, 7); g.stroke();
    }
  }, { repeat: false });
}

// "UNIVERSITY OF CALIFORNIA" is not on Wheeler; the frieze is plain. A subtle Greek-key / egg-and-dart band for the cornice soffit
function dentilTex_raw() {
  return canvasTex(256, 64, (g, w, h) => {
    g.fillStyle = '#d8d3c6'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(80,74,62,0.75)';
    for (let x = 0; x < w; x += 32) { g.fillRect(x + 2, 8, 12, 48); g.fillStyle = 'rgba(255,255,248,0.5)'; g.fillRect(x + 14, 8, 2, 48); g.fillStyle = 'rgba(80,74,62,0.75)'; }
  });
}

// brick landing (dark red pavers, running bond) 4 x 4 m
function brickTex_raw() {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(51); g.fillStyle = '#7a4a3c'; g.fillRect(0, 0, w, h);
    const bh = 14, bw = 36;
    for (let r = 0, y = 0; y < h; r++, y += bh) for (let x = -(r % 2) * bw / 2; x < w; x += bw) {
      g.fillStyle = `hsl(${8 + R() * 8},${34 + R() * 12}%,${34 + R() * 12}%)`; g.fillRect(x + 1, y + 1, bw - 2, bh - 2);
    }
  });
}

// cast-iron railing (alpha): 2 m x 1 m per tile, square balusters every 0.125 m, top and bottom rails, a ring band
function railTex_raw() {
  return canvasTex(256, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.fillStyle = '#1f2a26';
    g.fillRect(0, 0, w, 9); g.fillRect(0, h - 10, w, 10); g.fillRect(0, h * 0.78, w, 5);
    for (let x = 4; x < w; x += 16) g.fillRect(x, 0, 5, h);
    g.strokeStyle = '#1f2a26'; g.lineWidth = 3;
    for (let x = 12; x < w; x += 32) { g.beginPath(); g.arc(x, h * 0.86, 6, 0, 7); g.stroke(); }
  });
}
// fluted pilaster face: 5 flutes with shaded hollows, fillets between (UV 0..1 across the face, stretched over the height)
function fluteTex_raw() {
  return canvasTex(128, 64, (g, w, h) => {
    g.fillStyle = '#dcd8cd'; g.fillRect(0, 0, w, h);
    const n = 5, m = w * 0.08, fw = (w - 2 * m) / n;
    for (let i = 0; i < n; i++) {
      const x = m + i * fw, gr = g.createLinearGradient(x + 2, 0, x + fw - 2, 0);
      gr.addColorStop(0, '#8e887b'); gr.addColorStop(0.35, '#b5afa2'); gr.addColorStop(0.8, '#e4e0d6'); gr.addColorStop(1, '#f1eee6');
      g.fillStyle = gr; g.fillRect(x + 2, 0, fw - 4, h);
    }
  }, { repeat: false });
}
// stone window surround (architrave with a fascia line and an ear at the top corners), alpha: the opening itself is clear
function surroundTex_raw() {
  return canvasTex(128, 192, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const b = 18;
    g.fillStyle = '#e2ded3'; g.fillRect(0, 0, w, h);
    g.clearRect(b, b, w - 2 * b, h - 2 * b);
    g.strokeStyle = 'rgba(110,104,92,0.8)'; g.lineWidth = 2; g.strokeRect(b - 6, b - 6, w - 2 * b + 12, h - 2 * b + 12);
    g.strokeStyle = 'rgba(255,255,250,0.6)'; g.strokeRect(3, 3, w - 6, h - 6);
    g.fillStyle = 'rgba(80,74,64,0.55)'; g.fillRect(b, b, w - 2 * b, 3); g.fillRect(b, b, 3, h - 2 * b);
  }, { repeat: false });
}
// carved panel under the third-floor windows of the colonnade (a cartouche with a garland), 2 x 1 m
function cartoucheTex_raw() {
  return canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = '#d9d5ca'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(105,98,86,0.75)'; g.lineWidth = 3; g.strokeRect(10, 14, w - 20, h - 28);
    const R = rng(77);
    for (let k = 0; k < 46; k++) { const t = k / 45, x = 34 + (w - 68) * t, y = 44 + Math.sin(t * Math.PI) * 38; g.fillStyle = `rgba(${95 + R() * 30},${90 + R() * 25},${78 + R() * 25},0.85)`; g.beginPath(); g.ellipse(x, y, 6, 9, (t - 0.5), 0, 7); g.fill(); }
    g.fillStyle = '#9f998b'; for (const x of [30, w - 30]) { g.beginPath(); g.arc(x, 40, 9, 0, 7); g.fill(); }
    g.fillStyle = 'rgba(255,255,248,0.35)'; g.fillRect(10, 14, w - 20, 3);
  }, { repeat: false });
}
