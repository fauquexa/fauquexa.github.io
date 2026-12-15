// Canvas textures for Durant Hall (procedural, no photos): granite ashlar, Greek-key frieze, sashes, doors.
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';
// memoised per distinct argument list; callers get clones that share the drawn canvas (see lib/texmemo.js)
export const ashlarTex = memoTex(ashlarTex_raw);
export const stoneTex = memoTex(stoneTex_raw);
export const greekKeyTex = memoTex(greekKeyTex_raw);
export const sashTex = memoTex(sashTex_raw);
export const grilleTex = memoTex(grilleTex_raw);
export const doorTex = memoTex(doorTex_raw);
export const transomTex = memoTex(transomTex_raw);

function canvasTex(w, h, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; t.needsUpdate = true; return t;
}

// pale grey granite ashlar (Raymond granite look): 4 m x 4 m tile, 7 courses (0.57 m), long blocks, fine joints
function ashlarTex_raw(seed = 11) {
  return canvasTex(1024, 1024, (g, w, h) => {
    const R = rng(seed), px = w / 4, rows = 7, rh = h / rows;
    g.fillStyle = '#dededa'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < rows; r++) {
      const y = r * rh; let x = -R() * 1.6 * px;
      while (x < w) {
        const bw = (1.1 + R() * 0.9) * px, l = 82 + R() * 6, hue = 45 + R() * 10;
        g.fillStyle = `hsl(${hue},${2 + R() * 3}%,${l}%)`; g.fillRect(x, y, bw, rh);
        for (let k = 0; k < 90; k++) { g.fillStyle = `rgba(${R() < 0.5 ? '60,58,54' : '255,255,252'},${0.05 + R() * 0.09})`; g.fillRect(x + R() * bw, y + R() * rh, 1 + R() * 2.5, 1 + R() * 2); }
        g.fillStyle = 'rgba(88,85,78,0.62)'; g.fillRect(x, y, 2.5, rh);
        x += bw;
      }
      g.fillStyle = 'rgba(88,85,78,0.62)'; g.fillRect(0, y, w, 2.5);
    }
    const grd = g.createLinearGradient(0, 0, w, h); grd.addColorStop(0, 'rgba(255,255,255,0.04)'); grd.addColorStop(1, 'rgba(0,0,0,0.05)');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
  });
}

// plain smooth stone for mouldings, columns and the lions
function stoneTex_raw() {
  return canvasTex(256, 256, (g, w, h) => {
    const R = rng(3); g.fillStyle = '#d6d4cd'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 900; k++) { g.fillStyle = `rgba(${R() < 0.5 ? '70,66,60' : '255,255,250'},${0.04 + R() * 0.08})`; g.fillRect(R() * w, R() * h, 1 + R() * 2, 1 + R() * 2); }
  });
}

// Greek-key (meander) frieze: one period = 0.9 m wide x 0.5 m tall, u along the wall
function greekKeyTex_raw() {
  return canvasTex(360, 200, (g, w, h) => {
    g.fillStyle = '#d3d1c9'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#8d8a80'; g.lineWidth = 9; g.lineJoin = 'miter'; g.lineCap = 'butt';
    const m = 28, a = 24;                                       // margin, cell
    for (let rep = 0; rep < 2; rep++) {
      const x0 = rep * 180;
      g.beginPath();
      g.moveTo(x0, h - m); g.lineTo(x0 + 3 * a, h - m); g.lineTo(x0 + 3 * a, m); g.lineTo(x0 + a, m); g.lineTo(x0 + a, h - m - 2 * a);
      g.lineTo(x0 + 2 * a, h - m - 2 * a); g.lineTo(x0 + 2 * a, h - m - 1 * a - 2); g.stroke();
      g.beginPath(); g.moveTo(x0 + 3 * a, h - m); g.lineTo(x0 + 180, h - m); g.stroke();
    }
    g.fillStyle = 'rgba(70,66,60,0.25)'; g.fillRect(0, 0, w, 6); g.fillRect(0, h - 6, w, 6);
  });
}

// double-hung sash window, UV 0..1 over the opening: upper and lower sash with a meeting rail, one large pane each
function sashTex_raw({ lit = false, seed = 5 } = {}) {
  return canvasTex(256, 384, (g, w, h) => {
    const R = rng(seed);
    const grd = g.createLinearGradient(0, 0, 0, h);
    if (lit) { grd.addColorStop(0, '#ffe7b4'); grd.addColorStop(1, '#e0a45a'); }
    else { grd.addColorStop(0, '#76858f'); grd.addColorStop(0.5, '#2f3a42'); grd.addColorStop(1, '#161c21'); }
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    if (!lit) { g.fillStyle = 'rgba(190,210,225,0.18)'; g.beginPath(); g.moveTo(0, h * 0.18); g.lineTo(w, 0); g.lineTo(w, h * 0.3); g.lineTo(0, h * 0.5); g.fill();
      g.fillStyle = `rgba(226,224,214,${0.25 + R() * 0.3})`; g.fillRect(0, 0, w, h * (0.04 + R() * 0.3)); }
    else { g.fillStyle = 'rgba(90,55,20,0.35)'; g.fillRect(0, h * 0.55, w, h * 0.45); }
    g.fillStyle = lit ? '#3e2e18' : '#3a3e3b';                 // dark bronze-painted frame
    const f = 12;
    g.fillRect(0, 0, w, f); g.fillRect(0, h - f, w, f); g.fillRect(0, 0, f, h); g.fillRect(w - f, 0, f, h);
    g.fillRect(0, h * 0.47 - 7, w, 14);                         // meeting rail
  }, { repeat: false });
}

// small basement window with an iron grille
function grilleTex_raw({ lit = false } = {}) {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = lit ? '#e8b26a' : '#14181b'; g.fillRect(0, 0, w, h);
    g.fillStyle = lit ? '#4a3418' : '#6f7770';
    g.fillRect(0, 0, w, 8); g.fillRect(0, h - 8, w, 8); g.fillRect(0, 0, 8, h); g.fillRect(w - 8, 0, 8, h);
    for (let i = 1; i < 5; i++) g.fillRect(i * w / 5 - 2.5, 0, 5, h);
    g.fillRect(0, h / 2 - 2.5, w, 5);
  }, { repeat: false });
}

// entrance leaves (UV 0..1 over 2.5 m x 2.6 m): dark stained wood, studded border, two glazed lights each
function doorTex_raw({ lit = false } = {}) {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#2d1c14'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#3d281c'; g.fillRect(8, 8, w / 2 - 12, h - 16); g.fillRect(w / 2 + 4, 8, w / 2 - 12, h - 16);
    const gl = lit ? '#f0c27a' : '#222c33';
    g.fillStyle = gl; g.fillRect(28, 26, w / 2 - 52, h * 0.5); g.fillRect(w / 2 + 24, 26, w / 2 - 52, h * 0.5);
    g.fillStyle = '#b08a4a';
    for (let i = 0; i < 12; i++) for (const x of [16, w / 2 - 12, w / 2 + 12, w - 16]) { g.beginPath(); g.arc(x, 14 + i * 20, 3, 0, 7); g.fill(); }
    g.fillStyle = '#c9a45e'; g.fillRect(w / 2 - 2, 0, 4, h);
  }, { repeat: false });
}

// transom over the doors: four tall lights (UV 0..1)
function transomTex_raw({ lit = false } = {}) {
  return canvasTex(256, 192, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    if (lit) { grd.addColorStop(0, '#ffe3a8'); grd.addColorStop(1, '#e3a860'); } else { grd.addColorStop(0, '#5c6c78'); grd.addColorStop(1, '#1b2227'); }
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    g.fillStyle = lit ? '#4a3418' : '#4a3a2e';
    g.fillRect(0, 0, w, 8); g.fillRect(0, h - 8, w, 8); g.fillRect(0, 0, 8, h); g.fillRect(w - 8, 0, 8, h);
    for (let i = 1; i < 4; i++) g.fillRect(i * w / 4 - 3, 0, 6, h);
  }, { repeat: false });
}
