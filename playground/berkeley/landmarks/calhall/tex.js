// Canvas textures for California Hall: cream Raymond granite ashlar, sage-green sashes, entrance doors, frieze with roundels, name plate.
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';
// memoised per distinct argument list; callers get clones that share the drawn canvas (see lib/texmemo.js)
export const graniteTex = memoTex(graniteTex_raw);
export const trimTex = memoTex(trimTex_raw);
export const friezeTex = memoTex(friezeTex_raw);
export const dentilTex = memoTex(dentilTex_raw);
export const sashTex = memoTex(sashTex_raw);
export const doorTex = memoTex(doorTex_raw);
export const nameplateTex = memoTex(nameplateTex_raw);
export const tileTex = memoTex(tileTex_raw);
export const skylightTex = memoTex(skylightTex_raw);

function canvasTex(w, h, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; t.needsUpdate = true; return t;
}

// pale warm-grey granite in ashlar courses 0.62 m high, blocks 1.1 to 1.9 m long; 1024 px = 2.48 m (4 courses)
function graniteTex_raw() {
  return canvasTex(1024, 1024, (g, w, h) => {
    const R = rng(1905); g.fillStyle = '#b9b2a2'; g.fillRect(0, 0, w, h);
    const ch = h / 4;
    for (let r = 0; r < 4; r++) {
      let x = -R() * 300; const y = r * ch;
      while (x < w) {
        const bw = 450 + R() * 330, k = R(), l = 80 + k * 4;
        g.fillStyle = `hsl(${40 + R() * 8},${6 + R() * 6}%,${l - 6 + R() * 5}%)`;
        g.fillRect(x + 2, y + 2, bw - 4, ch - 4);
        for (let i = 0; i < 260; i++) { g.fillStyle = R() < 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(60,50,35,0.10)'; g.fillRect(x + 4 + R() * (bw - 8), y + 4 + R() * (ch - 8), 1 + R() * 3, 1 + R() * 2); }
        for (let i = 0; i < 30; i++) { g.fillStyle = 'rgba(40,40,40,0.35)'; g.fillRect(x + 4 + R() * (bw - 8), y + 4 + R() * (ch - 8), 1, 1); }
        x += bw;
      }
    }
  });
}

// dressed stone for trim: smooth, slightly warmer; 512 px = 2 m
function trimTex_raw() {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(33); g.fillStyle = '#d8d1bf'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2200; i++) { g.fillStyle = R() < 0.5 ? `rgba(255,255,255,${0.02 + R() * 0.03})` : `rgba(70,55,35,${0.015 + R() * 0.02})`; g.fillRect(R() * w, R() * h, 1 + R() * 4, 1 + R() * 3); }
  });
}

// frieze band under the cornice: plain stone with a row of roundels (paterae); 1 tile = 1.1 m wide, 0.75 m high
function friezeTex_raw() {
  return canvasTex(256, 176, (g, w, h) => {
    g.fillStyle = '#d4cdba'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#c3bba6'; g.fillRect(0, 0, w, 14); g.fillRect(0, h - 10, w, 10);
    g.strokeStyle = '#a89f89'; g.lineWidth = 3;
    g.beginPath(); g.arc(w / 2, h / 2 + 2, 30, 0, 7); g.stroke();
    g.fillStyle = '#b9b09a'; g.beginPath(); g.arc(w / 2, h / 2 + 2, 22, 0, 7); g.fill();
    g.fillStyle = '#d9d2bf'; g.beginPath(); g.arc(w / 2, h / 2 + 2, 9, 0, 7); g.fill();
  }, {});
}

// dentil band: alternating blocks and gaps; 1 tile = 0.6 m
function dentilTex_raw() {
  return canvasTex(128, 64, (g, w, h) => {
    g.fillStyle = '#a39c8b'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#d6cfbc'; for (let i = 0; i < 4; i++) g.fillRect(i * 32 + 4, 6, 18, h - 12);
  }, {});
}

// double-hung sash window in a sage-green frame. cols x rows lights; lit = warm emissive
function sashTex_raw({ lit = false, seed = 3, cols = 2, rows = 3, aspect = 1.9 } = {}) {
  return canvasTex(256, Math.round(256 * aspect), (g, w, h) => {
    const R = rng(seed);
    const grd = g.createLinearGradient(0, 0, 0, h);
    if (lit) { grd.addColorStop(0, '#ffeab8'); grd.addColorStop(1, '#e8ac62'); }
    else { grd.addColorStop(0, '#74889a'); grd.addColorStop(0.5, '#3a4854'); grd.addColorStop(1, '#262f36'); }
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    if (!lit) {
      g.fillStyle = 'rgba(200,220,235,0.2)'; g.beginPath(); g.moveTo(0, h * 0.2); g.lineTo(w, 0); g.lineTo(w, h * 0.3); g.lineTo(0, h * 0.55); g.fill();
      const blind = R() < 0.55 ? 0.1 + R() * 0.5 : 0;
      if (blind) { g.fillStyle = 'rgba(214,208,192,0.8)'; g.fillRect(0, 0, w, h * blind); g.fillStyle = 'rgba(120,112,100,0.5)'; for (let y = 0; y < h * blind; y += 7) g.fillRect(0, y, w, 1.5); }
    } else { g.fillStyle = 'rgba(90,55,20,0.3)'; g.fillRect(0, h * 0.7, w, h * 0.3); }
    g.fillStyle = lit ? '#58604a' : '#7b8a74';
    const f = 13;
    g.fillRect(0, 0, f, h); g.fillRect(w - f, 0, f, h); g.fillRect(0, 0, w, f); g.fillRect(0, h - 18, w, 18);
    for (let i = 1; i < cols; i++) g.fillRect(i * w / cols - 4, 0, 8, h);
    g.fillRect(0, h * 0.5 - 7, w, 14);                                    // meeting rail of the double-hung sash
    for (let j = 1; j < rows; j++) { if (j * 2 === rows) continue; g.fillRect(0, j * h / rows - 2.5, w, 5); }
  }, { repeat: false });
}

// pair of tall wooden doors under a diamond-lattice transom; 256 x 384
function doorTex_raw({ lit = false } = {}) {
  return canvasTex(256, 384, (g, w, h) => {
    g.fillStyle = '#2a2018'; g.fillRect(0, 0, w, h);
    const tr = 96;                                                          // transom height
    g.fillStyle = lit ? '#f1c47e' : '#4a5a64'; g.fillRect(8, 8, w - 16, tr - 12);
    g.strokeStyle = '#26231d'; g.lineWidth = 5;
    for (let i = -6; i < 14; i++) { g.beginPath(); g.moveTo(8 + i * 24, 8); g.lineTo(8 + i * 24 + 96, tr - 4); g.stroke(); g.beginPath(); g.moveTo(8 + i * 24 + 96, 8); g.lineTo(8 + i * 24, tr - 4); g.stroke(); }
    g.fillStyle = '#26231d'; g.fillRect(0, tr - 4, w, 8);
    for (const x0 of [8, w / 2 + 3]) {
      g.fillStyle = '#8a4a22'; g.fillRect(x0, tr + 6, w / 2 - 11, h - tr - 6);
      g.fillStyle = '#6e3a1a'; g.fillRect(x0 + 12, tr + 18, w / 2 - 35, (h - tr) * 0.38); g.fillRect(x0 + 12, tr + (h - tr) * 0.46, w / 2 - 35, (h - tr) * 0.46);
      g.fillStyle = '#a05a2a'; g.fillRect(x0 + 15, tr + 21, w / 2 - 41, 3);
      g.fillStyle = '#d2a33a'; g.fillRect(x0 + (x0 < w / 2 ? w / 2 - 24 : 8), h * 0.62, 5, 16);
    }
  }, { repeat: false });
}

// "CALIFORNIA HALL" incised in the entrance architrave; 512 x 64
function nameplateTex_raw() {
  return canvasTex(512, 64, (g, w, h) => {
    g.fillStyle = '#cdc6b2'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#6f685a'; g.font = '600 38px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('CALIFORNIA  HALL', w / 2, h / 2 + 2);
  }, { repeat: false });
}

// spanish clay tile in 0.36 m courses; 512 px = 3 m (shared look with Doe, but own seed)
function tileTex_raw() {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(1906); const cols = 14, rows = 9, cw = w / cols, rh = h / rows;
    g.fillStyle = '#5a2418'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const x = c * cw, y = r * rh, k0 = R();
      const base = [176 + k0 * 34, 70 + k0 * 24, 46 + k0 * 14];
      const grd = g.createLinearGradient(x, 0, x + cw, 0);
      const f = (k) => `rgb(${base[0] * k | 0},${base[1] * k | 0},${base[2] * k | 0})`;
      grd.addColorStop(0, f(0.5)); grd.addColorStop(0.35, f(1.08)); grd.addColorStop(0.65, f(0.95)); grd.addColorStop(1, f(0.5));
      g.fillStyle = grd; g.fillRect(x + 2, y, cw - 4, rh + 6);
      g.fillStyle = 'rgba(40,12,6,0.55)'; g.fillRect(x + 2, y + rh - 4, cw - 4, 5);
    }
  });
}

// copper skylight: patinated green glazing with a lighter grid; 256 px = 1.6 m
function skylightTex_raw() {
  return canvasTex(256, 256, (g, w, h) => {
    const R = rng(77); g.fillStyle = '#7fb09e'; g.fillRect(0, 0, w, h);
    const grd = g.createLinearGradient(0, 0, w, h); grd.addColorStop(0, 'rgba(255,255,255,0.35)'); grd.addColorStop(1, 'rgba(30,60,60,0.25)'); g.fillStyle = grd; g.fillRect(0, 0, w, h);
    g.fillStyle = '#5d9b86'; g.fillRect(0, 0, w, 9); g.fillRect(0, 0, 9, h); g.fillRect(w / 2 - 3, 0, 6, h);
    for (let i = 0; i < 200; i++) { g.fillStyle = `rgba(255,255,255,${R() * 0.08})`; g.fillRect(R() * w, R() * h, 2, 2); }
  });
}
