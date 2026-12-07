// Canvas textures for Gilman Hall (procedural, no photos).
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';
// memoised per distinct argument list; callers get clones that share the drawn canvas (see lib/texmemo.js)
export const stoneTex = memoTex(stoneTex_raw);
export const sashTex = memoTex(sashTex_raw);
export const doorTex = memoTex(doorTex_raw);
export const door2Tex = memoTex(door2Tex_raw);
export const reliefTex = memoTex(reliefTex_raw);
export const bandTex = memoTex(bandTex_raw);
export const concreteTex = memoTex(concreteTex_raw);

function canvasTex(w, h, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; t.needsUpdate = true; return t;
}

// Cast stone (concrete scored and tinted like granite), 4 m x 4 m tile. Upper walls: smooth, faint weathering streaks and
// shallow scoring every `course` m. rust = true: the rusticated basement, deep grooves every course and staggered joints.
function stoneTex_raw({ course = 0.62, rust = false, seed = 7 } = {}) {
  return canvasTex(1024, 1024, (g, w, h) => {
    const R = rng(seed), px = w / 4, rows = Math.round(4 / course), rh = h / rows;
    g.fillStyle = rust ? '#c9c0ac' : '#d3cab6'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < rows; r++) {
      const y = r * rh, bw = (rust ? 1.2 + R() * 0.7 : 2.0 + R() * 1.0) * px, off = R() * bw;
      for (let x = -off; x < w; x += bw) {
        const l = (rust ? 75 : 79) + R() * 6, s = 12 + R() * 8, hue = 36 + R() * 8;
        g.fillStyle = `hsl(${hue},${s}%,${l}%)`; g.fillRect(x, y, bw, rh);
        for (let k = 0; k < 50; k++) { g.fillStyle = `rgba(${R() < 0.5 ? '90,80,64' : '255,252,240'},${0.04 + R() * 0.07})`; g.fillRect(x + R() * bw, y + R() * rh, 1 + R() * 3, 1 + R() * 3); }
        g.fillStyle = rust ? 'rgba(80,70,56,0.6)' : 'rgba(110,100,84,0.35)'; g.fillRect(x, y, rust ? 3 : 2, rh);
      }
      g.fillStyle = rust ? 'rgba(66,58,46,0.8)' : 'rgba(110,100,84,0.4)';
      g.fillRect(0, y, w, rust ? 8 : 2);
      if (rust) { g.fillStyle = 'rgba(255,252,240,0.3)'; g.fillRect(0, y + 9, w, 2); }
    }
    if (!rust) for (let k = 0; k < 14; k++) {                           // rain streaks
      const x = R() * w, y = R() * h * 0.6, len = 80 + R() * 260;
      const gr = g.createLinearGradient(0, y, 0, y + len); gr.addColorStop(0, 'rgba(90,78,60,0.0)'); gr.addColorStop(0.3, 'rgba(90,78,60,0.10)'); gr.addColorStop(1, 'rgba(90,78,60,0)');
      g.fillStyle = gr; g.fillRect(x, y, 6 + R() * 10, len);
    }
  });
}

// double-hung sash window, UV 0..1 over the opening. cols x rows lights, meeting rail in the middle. lit = warm night version
function sashTex_raw(cols = 2, rows = 6, { lit = false, seed = 5, frame = '#e9e4d6', grille = false } = {}) {
  return canvasTex(256, 384, (g, w, h) => {
    const R = rng(seed + cols * 13 + rows);
    const grd = g.createLinearGradient(0, 0, 0, h);
    if (lit) { grd.addColorStop(0, '#ffe7b4'); grd.addColorStop(1, '#e0a45a'); }
    else { grd.addColorStop(0, '#74838e'); grd.addColorStop(0.5, '#323d45'); grd.addColorStop(1, '#1a2025'); }
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    if (!lit) { g.fillStyle = 'rgba(190,210,225,0.16)'; g.beginPath(); g.moveTo(0, h * 0.2); g.lineTo(w, 0); g.lineTo(w, h * 0.3); g.lineTo(0, h * 0.5); g.fill();
      if (R() < 0.6) { g.fillStyle = `rgba(228,224,210,${0.3 + R() * 0.35})`; g.fillRect(0, 0, w, h * (0.05 + R() * 0.3)); } }   // blind half drawn
    else { g.fillStyle = 'rgba(90,55,20,0.35)'; g.fillRect(0, h * 0.55, w, h * 0.45); }
    g.fillStyle = lit ? '#4a3418' : frame;
    const f = 11, bw = 4;
    g.fillRect(0, 0, w, f); g.fillRect(0, h - f, w, f); g.fillRect(0, 0, f, h); g.fillRect(w - f, 0, f, h);
    for (let i = 1; i < cols; i++) g.fillRect(i * w / cols - bw / 2, 0, bw, h);
    for (let j = 1; j < rows; j++) g.fillRect(0, j * h / rows - (j === rows / 2 ? 5 : bw / 2), w, j === rows / 2 ? 10 : bw);
    if (grille) { g.strokeStyle = 'rgba(20,20,20,0.6)'; g.lineWidth = 2; for (let x = 0; x < w; x += 12) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + h * 0.5, h); g.stroke(); g.beginPath(); g.moveTo(x, 0); g.lineTo(x - h * 0.5, h); g.stroke(); } }
  }, { repeat: false });
}

// the front door: mahogany double doors with raised panels under a glazed 4-light transom with the name carved on the bar.
// UV 0..1 over the whole opening (2.1 m wide x 3.55 m tall: doors 2.4, transom 1.15).
function doorTex_raw({ lit = false } = {}) {
  return canvasTex(256, 420, (g, w, h) => {
    const th = h * 0.32;                                     // transom height
    g.fillStyle = lit ? '#2a1c0c' : '#2b1a10'; g.fillRect(0, 0, w, h);
    const fg = g.createLinearGradient(0, 0, 0, th);
    if (lit) { fg.addColorStop(0, '#ffe7b4'); fg.addColorStop(1, '#e0a45a'); } else { fg.addColorStop(0, '#7d8f9c'); fg.addColorStop(1, '#2a343b'); }
    g.fillStyle = fg; g.fillRect(8, 8, w - 16, th - 22);
    g.fillStyle = lit ? '#3a2810' : '#4a2d18';
    for (let i = 1; i < 4; i++) g.fillRect(i * w / 4 - 3, 8, 6, th - 22);
    g.fillRect(0, th - 16, w, 16);
    g.fillStyle = 'rgba(200,170,120,0.55)'; g.font = '11px serif'; g.textAlign = 'center'; g.fillText('G I L M A N   H A L L', w / 2, th - 4);
    const y0 = th + 2, ph = h - y0;
    for (const x of [6, w / 2 + 2]) {
      const pw = w / 2 - 8;
      g.fillStyle = '#7a4a26'; g.fillRect(x, y0, pw, ph - 4);
      g.fillStyle = '#6a3d1e'; g.fillRect(x + 8, y0 + 10, pw - 16, ph * 0.38); g.fillRect(x + 8, y0 + ph * 0.45, pw - 16, ph * 0.46);
      g.strokeStyle = 'rgba(190,140,90,0.55)'; g.lineWidth = 2; g.strokeRect(x + 14, y0 + 16, pw - 28, ph * 0.38 - 12); g.strokeRect(x + 14, y0 + ph * 0.45 + 6, pw - 28, ph * 0.46 - 12);
    }
    g.fillStyle = '#3a2210'; g.fillRect(w / 2 - 2, y0, 4, ph);
    g.fillStyle = '#c9b070'; g.fillRect(w / 2 - 9, y0 + ph * 0.5, 4, 14); g.fillRect(w / 2 + 5, y0 + ph * 0.5, 4, 14);
  }, { repeat: false });
}

// south-end basement door: glazed double door, UV over 1.6 m x 2.45 m
function door2Tex_raw({ lit = false } = {}) {
  return canvasTex(256, 384, (g, w, h) => {
    g.fillStyle = '#26303a'; g.fillRect(0, 0, w, h);
    for (const x of [8, w / 2 + 3]) {
      const pw = w / 2 - 11;
      const gr = g.createLinearGradient(0, 0, 0, h);
      if (lit) { gr.addColorStop(0, '#ffe7b4'); gr.addColorStop(1, '#e0a45a'); } else { gr.addColorStop(0, '#7d8f9c'); gr.addColorStop(1, '#2a343b'); }
      g.fillStyle = gr; g.fillRect(x + 8, 10, pw - 16, h * 0.7);
      g.fillStyle = '#3c4852'; g.fillRect(x + 8, h * 0.37, pw - 16, 5);
      g.fillStyle = '#3c4852'; g.fillRect(x, h * 0.8, pw, h * 0.2 - 6);
    }
  }, { repeat: false });
}

// relief panel under the second-floor windows: a palmette (anthemion) band on a recessed field. 1 m x 1 m per palmette
function reliefTex_raw() {
  return canvasTex(512, 128, (g, w, h) => {
    g.fillStyle = '#cdc4b0'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(100,90,72,0.5)'; g.lineWidth = 2; g.strokeRect(3, 3, w - 6, h - 6);
    const dark = 'rgba(110,100,80,0.62)', lite = 'rgba(255,252,240,0.4)';
    for (let i = 0; i < 4; i++) {
      const cx = w * (i + 0.5) / 4, base = h * 0.82;
      for (let k = -3; k <= 3; k++) {
        const a = k * 0.4, r = 22 + (k === 0 ? 8 : 0), px = cx + Math.sin(a) * r, py = base - Math.cos(a) * r;
        g.fillStyle = dark; g.beginPath(); g.ellipse(px, py, 5.5, 15, a, 0, 7); g.fill();
        g.fillStyle = lite; g.beginPath(); g.ellipse(px - 1.5, py - 1, 1.6, 12, a, 0, 7); g.fill();
      }
      g.fillStyle = dark; g.beginPath(); g.arc(cx, base + 2, 8, 0, 7); g.fill();
      for (const sg of [-1, 1]) { g.strokeStyle = dark; g.lineWidth = 3; g.beginPath(); g.arc(cx + sg * 40, base - 6, 11, 0, 5.2); g.stroke(); }
    }
  }, { repeat: false });
}

// carved doorway surround: egg-and-dart / guilloche band, 1 m x 0.25 m
function bandTex_raw() {
  return canvasTex(256, 64, (g, w, h) => {
    g.fillStyle = '#cfc6b2'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(90,80,62,0.7)';
    for (let x = 0; x < w; x += 32) { g.beginPath(); g.ellipse(x + 16, h / 2, 9, 20, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(255,252,240,0.45)'; g.beginPath(); g.ellipse(x + 14, h / 2 - 2, 3, 15, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(90,80,62,0.7)'; }
  });
}

// concrete steps / stoop, 2 m x 2 m
function concreteTex_raw() {
  return canvasTex(256, 256, (g, w, h) => {
    const R = rng(77); g.fillStyle = '#b9b5ab'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 900; k++) { g.fillStyle = `rgba(${R() < 0.5 ? '80,76,68' : '240,236,226'},${0.05 + R() * 0.09})`; g.fillRect(R() * w, R() * h, 1 + R() * 3, 1 + R() * 3); }
  });
}
