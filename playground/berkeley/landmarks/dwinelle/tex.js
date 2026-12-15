// Canvas textures for Dwinelle Hall (procedural, pass 2): smooth-trowelled stucco, the windows (painted steel sash of the
// 1952 building, the white-framed windows of the 1998 office floors, the tall plaza windows), the glass entrance doors,
// the balcony lattice railing and a small bronze name plate. All memoised (../lib/texmemo.js): drawn once, shared by the
// day, dusk and night builds. Glass textures take `lit` (the night emissive map) and `v` (a variant: which panes are lit).
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';
export const stuccoTex = memoTex(stuccoTex_raw);
export const winTex = memoTex(winTex_raw);
export const doorTex = memoTex(doorTex_raw);
export const latticeTex = memoTex(latticeTex_raw);
export const plateTex = memoTex(plateTex_raw);
export const surTex = memoTex(surTex_raw);

function canvasTex(w, h, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; t.needsUpdate = true; return t;
}

// near-white trowelled stucco, tinted by the material colour (cream, rust, taupe); one tile = 4 m
function stuccoTex_raw(seed = 3) {
  return canvasTex(256, 256, (g, w, h) => {
    const R = rng(seed); g.fillStyle = '#f4f2ee'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { const v = 215 + R() * 40 | 0; g.fillStyle = `rgba(${v},${v - 1},${v - 4},0.22)`; g.fillRect(R() * w, R() * h, 1 + R() * 3, 1 + R() * 2); }
    for (let i = 0; i < 6; i++) {                                           // faint vertical weathering
      const x = R() * w, gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, 'rgba(90,85,75,0)'); gr.addColorStop(0.6, `rgba(90,85,75,${0.025 + R() * 0.03})`); gr.addColorStop(1, 'rgba(90,85,75,0)');
      g.fillStyle = gr; g.fillRect(x, 0, 2 + R() * 5, h);
    }
  });
}

// a window, UV 0..1 over the glass. kind: 'office' (1952 steel sash: 2 x 3 lights, a hopper at the bottom),
// 'new' (1998 floors: white frame, 2 casements under a transom), 'class' (classroom: 2 x 4 lights), 'tall' (plaza ground
// floor and the stair glass: 3 x 5 lights), 'big' (the north wing's east end: 3 x 6). frame = sash colour.
const KIND = { office: [2, 3, 0], new: [2, 2, 0.3], class: [2, 4, 0], tall: [3, 5, 0], big: [3, 6, 0] };
function winTex_raw(kind = 'office', { lit = false, v = 0, frame = '#f2f0ea' } = {}) {
  const [cols, rows, tr] = KIND[kind];
  const W = 128, H = kind === 'big' || kind === 'tall' ? 256 : 192;
  return canvasTex(W, H, (g, w, h) => {
    const R = rng(11 + v * 31 + cols * 7 + rows * 3);
    if (lit) {
      g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
      const on = v === 0 ? 0.85 : v === 1 ? 0.0 : 0.55;                     // variant 1 = an unlit room
      if (R() < on || v === 0) {
        const gr = g.createLinearGradient(0, 0, 0, h);
        const warm = v === 2 ? ['#fff3d2', '#e9c98d'] : ['#ffe6a6', '#f0b964'];
        gr.addColorStop(0, warm[0]); gr.addColorStop(1, warm[1]); g.fillStyle = gr; g.fillRect(0, 0, w, h);
        if (R() < 0.5) { g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(0, 0, w, h * (0.15 + R() * 0.35)); }   // a blind half drawn
      }
    } else {
      const gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, '#9fb4c3'); gr.addColorStop(0.45, '#64798a'); gr.addColorStop(1, '#3f4d57');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(215,228,236,0.14)'; g.beginPath(); g.moveTo(0, h * 0.3); g.lineTo(w, h * 0.05); g.lineTo(w, h * 0.32); g.lineTo(0, h * 0.62); g.fill();
      if (R() < 0.6) { g.fillStyle = `rgba(236,232,220,${0.55 + R() * 0.3})`; g.fillRect(4, 4, w - 8, h * (0.12 + R() * 0.4)); }   // blinds
    }
    g.fillStyle = lit ? 'rgba(0,0,0,0.75)' : frame;
    const f = 7, m = 4;
    g.fillRect(0, 0, w, f); g.fillRect(0, h - f, w, f); g.fillRect(0, 0, f, h); g.fillRect(w - f, 0, f, h);
    for (let i = 1; i < cols; i++) g.fillRect(i * w / cols - m, 0, 2 * m, h);
    const y0 = tr * h;
    if (tr) g.fillRect(0, y0 - m, w, 2 * m);
    for (let j = 1; j < rows; j++) g.fillRect(0, y0 + j * (h - y0) / rows - m * 0.6, w, m * 1.2);
  }, { repeat: false });
}

// glass entrance doors (pair) under a transom, UV 0..1 over the opening
function doorTex_raw({ lit = false, leaves = 2 } = {}) {
  return canvasTex(256, 384, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    if (lit) { gr.addColorStop(0, '#ffefc4'); gr.addColorStop(1, '#f2bf72'); } else { gr.addColorStop(0, '#8fa5b4'); gr.addColorStop(0.5, '#566874'); gr.addColorStop(1, '#3a464f'); }
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = lit ? '#3a2c18' : '#b9bcbc';                              // clear-anodised aluminium (DAC photos)
    const tr = h * 0.3, f = 9;
    g.fillRect(0, 0, w, f); g.fillRect(0, 0, f, h); g.fillRect(w - f, 0, f, h); g.fillRect(0, tr - 5, w, 10);
    for (let k = 1; k < leaves; k++) g.fillRect(k * w / leaves - 6, tr, 12, h);
    for (let k = 0; k < leaves; k++) {
      const x0 = k * w / leaves;
      g.fillRect(x0 + 6, h - 34, w / leaves - 12, 28);                      // kick plate
      g.fillRect(x0 + (k % 2 ? 22 : w / leaves - 30), h * 0.55, 8, 46);      // pull
    }
    g.fillRect(w / 2 - 3, 0, 6, tr);
  }, { repeat: false });
}

// balcony railing of the plaza facade: thin steel rails with a repeating lattice (diamonds between verticals); alpha-tested
function latticeTex_raw() {
  return canvasTex(256, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = '#e9e9e4'; g.fillStyle = '#e9e9e4'; g.lineWidth = 3;
    g.fillRect(0, 0, w, 6); g.fillRect(0, h - 5, w, 5);
    for (let x = 0; x <= w; x += 64) g.fillRect(x - 2, 0, 4, h);
    g.lineWidth = 2;
    for (let x = 0; x < w; x += 64) {
      g.beginPath(); g.moveTo(x, h / 2); g.lineTo(x + 32, 8); g.lineTo(x + 64, h / 2); g.lineTo(x + 32, h - 7); g.closePath(); g.stroke();
      g.beginPath(); g.moveTo(x + 16, 8); g.lineTo(x + 16, h - 7); g.moveTo(x + 48, 8); g.lineTo(x + 48, h - 7); g.stroke();
    }
  }, { repeat: true });
}

// a small bronze-letter name beside the doors ("DWINELLE HALL"), on transparent ground
function plateTex_raw(text = 'DWINELLE HALL') {
  return canvasTex(256, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#5a4a36'; g.font = 'bold 26px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2);
  }, { repeat: false });
}

// the flat surround of a window: a white band round a transparent opening (alpha-tested), UV 0..1 over the surround
function surTex_raw() {
  return canvasTex(64, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    g.clearRect(5, 5, w - 10, h - 8);
    g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(0, h - 3, w, 3);
  }, { repeat: false });
}
