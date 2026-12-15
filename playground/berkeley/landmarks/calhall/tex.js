// Canvas textures for California Hall (opus pass): pale grey Raymond granite ashlar in alternating courses, dark grey-green
// casements with transoms, oak doors under a diamond-lattice transom, the roundel frieze, dentils, carved hood panels, Spanish
// tile, verdigris copper, the skylight glazing, copper cresting and the penthouse louvers. All memoised (see ../lib/texmemo.js).
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';
export const graniteTex = memoTex(graniteTex_raw);
export const trimTex = memoTex(trimTex_raw);
export const friezeTex = memoTex(friezeTex_raw);
export const dentilTex = memoTex(dentilTex_raw);
export const casementTex = memoTex(casementTex_raw);
export const doorTex = memoTex(doorTex_raw);
export const nameplateTex = memoTex(nameplateTex_raw);
export const tileTex = memoTex(tileTex_raw);
export const glazingTex = memoTex(glazingTex_raw);
export const copperTex = memoTex(copperTex_raw);
export const crestTex = memoTex(crestTex_raw);
export const louverTex = memoTex(louverTex_raw);
export const carvedTex = memoTex(carvedTex_raw);

function canvasTex(w, h, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; t.needsUpdate = true; return t;
}

// pale grey granite ashlar: courses alternate 0.62 m and 0.38 m (one tile = 2 m high, 2 pairs), blocks 1.0 to 1.8 m long; 1 tile = 4 m wide
function graniteTex_raw() {
  return canvasTex(1024, 512, (g, w, h) => {
    const R = rng(1905); g.fillStyle = '#8e8c84'; g.fillRect(0, 0, w, h);
    const ppm = h / 2, courses = [0.62, 0.38, 0.62, 0.38];
    let y = 0;
    for (const ch0 of courses) {
      const ch = ch0 * ppm; let x = -R() * 200;
      while (x < w) {
        const bw = (1.0 + R() * 0.8) * ppm * (ch0 < 0.5 ? 0.8 : 1), l = 85 + R() * 5;
        g.fillStyle = `hsl(${40 + R() * 14},${3 + R() * 4}%,${l}%)`;
        g.fillRect(x + 1.5, y + 1.5, bw - 3, ch - 3);
        for (let i = 0; i < 180; i++) { g.fillStyle = R() < 0.5 ? 'rgba(255,255,255,0.09)' : 'rgba(60,55,45,0.09)'; g.fillRect(x + 3 + R() * (bw - 6), y + 3 + R() * (ch - 6), 1 + R() * 3, 1 + R() * 2); }
        for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(30,30,30,0.3)'; g.fillRect(x + 3 + R() * (bw - 6), y + 3 + R() * (ch - 6), 1, 1); }
        x += bw;
      }
      y += ch;
    }
  });
}

// dressed stone for trim and steps: smooth, slightly warmer than the ashlar; 512 px = 2 m
function trimTex_raw() {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(33); g.fillStyle = '#d9d4c6'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2200; i++) { g.fillStyle = R() < 0.5 ? `rgba(255,255,255,${0.02 + R() * 0.03})` : `rgba(70,60,45,${0.015 + R() * 0.02})`; g.fillRect(R() * w, R() * h, 1 + R() * 4, 1 + R() * 3); }
  });
}

// frieze: a row of roundels (paterae) on a plain band; one tile = 1.12 m wide (the modillion pitch) x 0.62 m high
function friezeTex_raw() {
  return canvasTex(256, 168, (g, w, h) => {
    g.fillStyle = '#d3cfc3'; g.fillRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2, r = 38;
    g.fillStyle = '#8f8a7c'; g.beginPath(); g.arc(cx, cy + 3, r + 4, 0, 7); g.fill();
    g.fillStyle = '#c9c4b6'; g.beginPath(); g.arc(cx, cy, r - 3, 0, 7); g.fill();
    g.strokeStyle = '#8a8476'; g.lineWidth = 5; g.beginPath(); g.arc(cx, cy, r - 13, 0, 7); g.stroke();
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; g.fillStyle = '#9a9486'; g.beginPath(); g.ellipse(cx + Math.cos(a) * 14, cy + Math.sin(a) * 14, 6, 3, a, 0, 7); g.fill(); }
    g.fillStyle = '#77715f'; g.beginPath(); g.arc(cx, cy, 6, 0, 7); g.fill();
  }, {});
}

// dentil band: blocks and gaps, 0.15 m pitch; one tile = 0.6 m
function dentilTex_raw() {
  return canvasTex(128, 64, (g, w, h) => {
    g.fillStyle = '#8d887a'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#d8d3c5'; for (let i = 0; i < 4; i++) g.fillRect(i * 32 + 3, 0, 21, h - 4);
    g.fillStyle = '#bdb7a8'; for (let i = 0; i < 4; i++) g.fillRect(i * 32 + 3, h - 12, 21, 8);
  }, {});
}

// casement window with a transom: dark grey-green frames, cols x rows panes below the transom bar; lit = warm emissive.
// aspect = height / width of the opening
function casementTex_raw({ lit = false, seed = 3, cols = 2, rows = 2, aspect = 1.9, tr = 0.27 } = {}) {
  return canvasTex(256, Math.round(256 * aspect), (g, w, h) => {
    const R = rng(seed);
    const grd = g.createLinearGradient(0, 0, 0, h);
    if (lit) { grd.addColorStop(0, '#ffe7b0'); grd.addColorStop(1, '#e9a95c'); }
    else { grd.addColorStop(0, '#5f6d76'); grd.addColorStop(0.45, '#2f3a42'); grd.addColorStop(1, '#1f262c'); }
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    if (!lit) {
      g.fillStyle = 'rgba(205,220,232,0.16)'; g.beginPath(); g.moveTo(0, h * 0.25); g.lineTo(w, 0); g.lineTo(w, h * 0.32); g.lineTo(0, h * 0.6); g.fill();
      const blind = R() < 0.5 ? 0.15 + R() * 0.5 : 0;
      if (blind) { g.fillStyle = 'rgba(205,200,186,0.8)'; g.fillRect(0, 0, w, h * blind); g.fillStyle = 'rgba(110,104,92,0.5)'; for (let y = 0; y < h * blind; y += 7) g.fillRect(0, y, w, 1.5); }
    } else { g.fillStyle = 'rgba(90,55,20,0.28)'; g.fillRect(0, h * 0.72, w, h * 0.28); if (R() < 0.5) { g.fillStyle = 'rgba(70,45,20,0.35)'; g.fillRect(w * 0.1, h * 0.55, w * 0.3, h * 0.2); } }
    g.fillStyle = lit ? '#3e463e' : '#4f5a52';
    const f = 16, th = h * tr;
    g.fillRect(0, 0, f, h); g.fillRect(w - f, 0, f, h); g.fillRect(0, 0, w, f); g.fillRect(0, h - 20, w, 20);
    g.fillRect(0, th - 7, w, 14);                                            // transom bar
    for (let i = 1; i < cols; i++) g.fillRect(i * w / cols - 6, th, 12, h - th);   // meeting stiles of the casements
    for (let i = 1; i < cols; i++) g.fillRect(i * w / cols - 3, 0, 6, th);
    for (let j = 1; j < rows; j++) g.fillRect(0, th + j * (h - th) / rows - 4, w, 8);
  }, { repeat: false });
}

// pair of oak doors under a diamond-lattice transom; the transom is `tr` of the height. 256 x 512
function doorTex_raw({ lit = false, tr = 0.32, name = false } = {}) {
  return canvasTex(256, 512, (g, w, h) => {
    g.fillStyle = '#3a3a33'; g.fillRect(0, 0, w, h);
    const T = h * tr, nb = name ? 34 : 0;
    g.fillStyle = lit ? '#f4c886' : '#55636a'; g.fillRect(10, 10, w - 20, T - 16 - nb);
    g.strokeStyle = '#4b4f47'; g.lineWidth = 9;
    for (let i = -6; i < 14; i++) { g.beginPath(); g.moveTo(10 + i * 36, 10); g.lineTo(10 + i * 36 + 120, T - nb); g.stroke(); g.beginPath(); g.moveTo(10 + i * 36 + 120, 10); g.lineTo(10 + i * 36, T - nb); g.stroke(); }
    g.fillStyle = '#4b4f47'; g.fillRect(0, T - 8 - nb, w, 12);
    if (name) { g.fillStyle = '#c9c3b2'; g.fillRect(14, T - nb + 2, w - 28, nb - 8); g.fillStyle = '#4c473d'; g.font = '600 17px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('CALIFORNIA  HALL', w / 2, T - nb / 2 - 1); }
    for (const x0 of [10, w / 2 + 2]) {
      const ww = w / 2 - 12;
      g.fillStyle = '#8b5a2b'; g.fillRect(x0, T + 4, ww, h - T - 8);
      g.fillStyle = '#734920'; g.fillRect(x0 + 14, T + 20, ww - 28, (h - T) * 0.42); g.fillRect(x0 + 14, T + (h - T) * 0.52, ww - 28, (h - T) * 0.4);
      g.fillStyle = lit ? '#e7b871' : '#3d4144'; g.fillRect(x0 + 22, T + 30, ww - 44, (h - T) * 0.3);
      g.fillStyle = '#a5703a'; g.fillRect(x0 + 14, T + 20, ww - 28, 3);
      g.fillStyle = '#c9a046'; g.fillRect(x0 + (x0 < w / 2 ? ww - 14 : 8), h * 0.66, 5, 18);
    }
  }, { repeat: false });
}

// "CALIFORNIA HALL" incised in the frieze of the west frontispiece; 512 x 64
function nameplateTex_raw() {
  return canvasTex(512, 64, (g, w, h) => {
    g.fillStyle = '#d3cebf'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#a6a090'; g.lineWidth = 3; g.strokeRect(4, 4, w - 8, h - 8);
    g.fillStyle = '#66604f'; g.font = '600 36px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('CALIFORNIA  HALL', w / 2, h / 2 + 2);
  }, { repeat: false });
}

// carved panel (garland between rosettes) for the frieze of the window hoods; 256 x 64
function carvedTex_raw() {
  return canvasTex(256, 64, (g, w, h) => {
    g.fillStyle = '#cfc9b9'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#9f998a'; g.lineWidth = 6;
    g.beginPath(); g.moveTo(30, 18); g.quadraticCurveTo(w / 2, 70, w - 30, 18); g.stroke();
    g.strokeStyle = '#b5af9f'; g.lineWidth = 3; g.beginPath(); g.moveTo(30, 24); g.quadraticCurveTo(w / 2, 62, w - 30, 24); g.stroke();
    for (const x of [24, w / 2, w - 24]) { g.fillStyle = '#a7a191'; g.beginPath(); g.arc(x, x === w / 2 ? 42 : 20, 11, 0, 7); g.fill(); g.fillStyle = '#ddd8ca'; g.beginPath(); g.arc(x, x === w / 2 ? 42 : 20, 5, 0, 7); g.fill(); }
  }, { repeat: false });
}

// Spanish clay tile in 0.36 m courses; 512 px = 3 m
function tileTex_raw() {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(1906); const cols = 14, rows = 9, cw = w / cols, rh = h / rows;
    g.fillStyle = '#5a2418'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x = c * cw, y = r * rh, k0 = R();
      const base = [170 + k0 * 30, 66 + k0 * 20, 44 + k0 * 12];
      const grd = g.createLinearGradient(x, 0, x + cw, 0);
      const f = (k) => `rgb(${base[0] * k | 0},${base[1] * k | 0},${base[2] * k | 0})`;
      grd.addColorStop(0, f(0.55)); grd.addColorStop(0.35, f(1.08)); grd.addColorStop(0.65, f(0.95)); grd.addColorStop(1, f(0.55));
      g.fillStyle = grd; g.fillRect(x + 2, y, cw - 4, rh + 6);
      g.fillStyle = 'rgba(40,12,6,0.5)'; g.fillRect(x + 2, y + rh - 4, cw - 4, 5);
    }
  });
}

// skylight glazing: pale greenish glass in panes between thin copper bars; one tile = 1.2 m across x 1.6 m up the slope
function glazingTex_raw({ lit = false } = {}) {
  return canvasTex(256, 256, (g, w, h) => {
    const R = rng(77);
    const grd = g.createLinearGradient(0, 0, w, h);
    if (lit) { grd.addColorStop(0, '#f3d79c'); grd.addColorStop(1, '#d9b072'); }
    else { grd.addColorStop(0, '#c4d4d0'); grd.addColorStop(0.5, '#93aaa7'); grd.addColorStop(1, '#7d9592'); }
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(255,255,255,${R() * 0.07})`; g.fillRect(R() * w, R() * h, 3, 2); }
    g.fillStyle = '#4f7f6c'; g.fillRect(0, 0, 14, h); g.fillRect(w / 2 - 5, 0, 10, h); g.fillRect(0, 0, w, 6); g.fillRect(0, h / 2 - 3, w, 6);
  });
}

// verdigris copper; 256 px = 2 m
function copperTex_raw() {
  return canvasTex(256, 256, (g, w, h) => {
    const R = rng(88); g.fillStyle = '#76a691'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { const k = R(); g.fillStyle = k < 0.4 ? 'rgba(170,215,195,0.18)' : k < 0.8 ? 'rgba(60,95,80,0.16)' : 'rgba(90,70,45,0.12)'; g.fillRect(R() * w, R() * h, 2 + R() * 7, 1 + R() * 4); }
  });
}

// copper cresting: scrolls and small upright leaves along the skylight curb, alpha; one tile = 1.2 m x 0.4 m
function crestTex_raw() {
  return canvasTex(256, 96, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = '#6f9e88'; g.fillStyle = '#6f9e88'; g.lineWidth = 9;
    g.fillRect(0, h - 14, w, 14);
    for (const x0 of [0, w / 2]) {
      g.beginPath(); g.arc(x0 + w / 4 - 30, h - 34, 20, Math.PI * 0.1, Math.PI * 1.6); g.stroke();
      g.beginPath(); g.arc(x0 + w / 4 + 30, h - 34, 20, Math.PI * 1.4, Math.PI * 2.9); g.stroke();
      g.beginPath(); g.moveTo(x0 + w / 4, h - 14); g.quadraticCurveTo(x0 + w / 4 - 14, h - 50, x0 + w / 4, h - 88); g.quadraticCurveTo(x0 + w / 4 + 14, h - 50, x0 + w / 4, h - 14); g.fill();
    }
  }, { repeat: true });
}

// penthouse louvers: dark copper slats in panels between flat stiles; one tile = 1.5 m wide x 1.4 m
function louverTex_raw() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#3d4a44'; g.fillRect(0, 0, w, h);
    for (let y = 18; y < h - 14; y += 14) { g.fillStyle = '#62756b'; g.fillRect(28, y, w - 56, 6); g.fillStyle = '#222a27'; g.fillRect(28, y + 6, w - 56, 6); }
    g.fillStyle = '#6d8a7c'; g.fillRect(0, 0, 26, h); g.fillRect(w - 26, 0, 26, h); g.fillRect(0, 0, w, 14); g.fillRect(0, h - 12, w, 12);
  });
}
