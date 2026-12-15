// Canvas textures for Davis Hall (procedural): vertically fluted ("corduroy") board-formed concrete, ribbon windows,
// arched lab windows, louver grille, the "DAVIS HALL" letters. All memoised (lib/texmemo.js).
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';

export const flutedTex = memoTex(flutedTex_raw);
export const ribbonTex = memoTex(ribbonTex_raw);
export const archTex = memoTex(archTex_raw);
export const louverTex = memoTex(louverTex_raw);
export const lettersTex = memoTex(lettersTex_raw);
export const doorTex = memoTex(doorTex_raw);
export const flutedNormal = memoTex(flutedNormal_raw);
export const stoneTex = memoTex(stoneTex_raw);

// rubble (Berkeley basalt) retaining wall, 3 m x 3 m tile: irregular dark brown-grey stones in dark mortar
function stoneTex_raw() {
  return canvasTex(768, 768, (g, w, h) => {
    const R = rng(77);
    g.fillStyle = '#2f2a26'; g.fillRect(0, 0, w, h);
    for (let row = 0, y = 0; y < h; row++) {
      const rh = 34 + R() * 30; let x = -R() * 40;
      while (x < w) {
        const sw = 40 + R() * 70, c = 60 + R() * 45, r = c + 8 + R() * 10, b = c - 6 - R() * 6;
        g.fillStyle = `rgb(${r | 0},${(c + 2) | 0},${b | 0})`;
        g.beginPath(); const p = 4 + R() * 3;
        g.moveTo(x + p, y + p * R()); g.lineTo(x + sw - p, y + p * R()); g.lineTo(x + sw - p * R(), y + rh - p); g.lineTo(x + p * R(), y + rh - p * R()); g.closePath(); g.fill();
        g.fillStyle = 'rgba(255,240,220,0.10)'; g.fillRect(x + p, y + p, sw - 2 * p, 3);
        x += sw;
      }
      y += rh;
    }
  });
}

// tangent-space normal map of the flutes (same 2 m x 4 m tile, 20 ribs) with the recessed storey joint
function flutedNormal_raw() {
  return canvasTex(512, 1024, (g, w, h) => {
    const img = g.createImageData(w, h), d = img.data, n = 20, p = w / n;
    for (let x = 0; x < w; x++) {
      const ph = (x % p) / p, nx = Math.sin(ph * Math.PI * 2) * 0.55;
      for (let y = 0; y < h; y++) {
        let ny = 0; if (y >= h - 10 && y < h - 7) ny = 0.7; else if (y >= h - 4) ny = -0.7;
        const nz = Math.sqrt(Math.max(0.05, 1 - nx * nx - ny * ny)), i = (y * w + x) * 4;
        d[i] = 128 + nx * 127; d[i + 1] = 128 + ny * 127; d[i + 2] = 128 + nz * 127; d[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  }, { srgb: false });
}

function canvasTex(w, h, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; t.needsUpdate = true; return t;
}

// fluted concrete, one tile = 2 m wide x 4 m tall (one storey): vertical ribs at 0.125 m (16 per tile), a recessed
// horizontal panel joint at the bottom of each storey, tie holes, rain streaks. base = sunlit colour.
function flutedTex_raw({ seed = 3, base = [214, 212, 205], joint = true, ribs = true } = {}) {
  return canvasTex(512, 1024, (g, w, h) => {
    const R = rng(seed);
    g.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`; g.fillRect(0, 0, w, h);
    const n = 20, p = w / n;
    for (let i = 0; ribs && i < n; i++) {                            // each flute: light crest, shaded groove
      const x = i * p, gr = g.createLinearGradient(x, 0, x + p, 0);
      gr.addColorStop(0, 'rgba(50,48,44,0.38)'); gr.addColorStop(0.2, 'rgba(255,255,250,0.16)'); gr.addColorStop(0.55, 'rgba(255,255,250,0.22)');
      gr.addColorStop(0.85, 'rgba(50,48,44,0.18)'); gr.addColorStop(1, 'rgba(30,28,26,0.5)');
      g.fillStyle = gr; g.fillRect(x, 0, p, h);
    }
    for (let i = 0; i < 2600; i++) {                                 // mottling
      const a = 0.02 + R() * 0.05, v = R() < 0.55 ? '70,66,58' : '250,248,240';
      g.fillStyle = `rgba(${v},${a})`; g.fillRect(R() * w, R() * h, 1 + R() * 3, 1 + R() * 5);
    }
    for (let i = 0; i < 18; i++) {                                   // streaks
      const x = R() * w, y = R() * h, L = 80 + R() * 300, gr = g.createLinearGradient(0, y, 0, y + L);
      gr.addColorStop(0, 'rgba(80,76,66,0)'); gr.addColorStop(0.5, `rgba(80,76,66,${0.05 + R() * 0.07})`); gr.addColorStop(1, 'rgba(80,76,66,0)');
      g.fillStyle = gr; g.fillRect(x, y, 3 + R() * 6, L);
    }
    if (joint) {
      g.fillStyle = 'rgba(55,52,46,0.75)'; g.fillRect(0, h - 7, w, 7);
      g.fillStyle = 'rgba(255,253,245,0.35)'; g.fillRect(0, h - 10, w, 3);
      g.fillStyle = 'rgba(40,38,34,0.45)';                          // tie holes
      for (const fy of [0.25, 0.75]) for (const fx of [0.25, 0.75]) { g.beginPath(); g.arc(fx * w, fy * h, 3.5, 0, 7); g.fill(); }
    }
  });
}

// ribbon window, UV 0..1 over the opening: cols lights in dark anodised frames
function ribbonTex_raw(cols = 6, { lit = false, seed = 5 } = {}) {
  return canvasTex(512, 160, (g, w, h) => {
    const R = rng(seed + cols * 7);
    const grd = g.createLinearGradient(0, 0, 0, h);
    if (lit) { grd.addColorStop(0, '#ffe7b4'); grd.addColorStop(1, '#e8ae62'); }
    else { grd.addColorStop(0, '#7d8e98'); grd.addColorStop(0.45, '#33404a'); grd.addColorStop(1, '#1a2127'); }
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    const cw = w / cols;
    for (let i = 0; i < cols; i++) {
      if (lit) { if (R() < 0.3) { g.fillStyle = 'rgba(70,40,15,0.55)'; g.fillRect(i * cw, 0, cw, h); } g.fillStyle = 'rgba(255,250,225,0.6)'; g.fillRect(i * cw + 6, 4, cw - 12, 6); }
      else {
        g.fillStyle = 'rgba(200,215,225,0.16)'; g.beginPath(); g.moveTo(i * cw, h * 0.6); g.lineTo(i * cw + cw * 0.7, 0); g.lineTo(i * cw + cw, 0); g.lineTo(i * cw + cw * 0.2, h); g.lineTo(i * cw, h); g.fill();
        if (R() < 0.45) { g.fillStyle = `rgba(225,222,212,${0.35 + R() * 0.3})`; g.fillRect(i * cw, 0, cw, h * (0.15 + R() * 0.5)); }   // blinds
      }
    }
    g.fillStyle = lit ? '#3c2a16' : '#2a2c2e';
    for (let i = 0; i <= cols; i++) g.fillRect(Math.min(w - 8, Math.max(0, i * cw - 4)), 0, 8, h);
    g.fillRect(0, 0, w, 9); g.fillRect(0, h - 11, w, 11);
  });
}

// arched lab window (UV 0..1 over the opening's bounding box; the arch is cut by the geometry): mullions, two transoms
function archTex_raw({ lit = false } = {}) {
  return canvasTex(256, 512, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    if (lit) { grd.addColorStop(0, '#ffe0a8'); grd.addColorStop(1, '#d99a52'); }
    else { grd.addColorStop(0, '#8696a0'); grd.addColorStop(0.5, '#3a4650'); grd.addColorStop(1, '#1e252b'); }
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    if (!lit) { g.fillStyle = 'rgba(205,220,230,0.14)'; g.beginPath(); g.moveTo(0, h * 0.55); g.lineTo(w, h * 0.2); g.lineTo(w, h * 0.32); g.lineTo(0, h * 0.7); g.fill(); }
    g.fillStyle = lit ? '#3a2814' : '#2b2d2f';
    for (const f of [0, 0.25, 0.5, 0.75, 1]) g.fillRect(Math.min(w - 6, Math.max(0, f * w - 3)), 0, 6, h);
    for (const f of [0.34, 0.62, 1]) g.fillRect(0, f * h - 5, w, 6);
  });
}

// louver grille (seen from above / the side): light blue-grey blades with dark gaps
function louverTex_raw() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#2f3438'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 16; i++) { const y = i * h / 16, gr = g.createLinearGradient(0, y, 0, y + h / 16);
      gr.addColorStop(0, '#dfe8ee'); gr.addColorStop(0.6, '#a9b9c4'); gr.addColorStop(1, '#5d6a73'); g.fillStyle = gr; g.fillRect(0, y + 1, w, h / 16 - 4); }
  });
}

// dark bronze letters on transparent
function lettersTex_raw(text) {
  return canvasTex(1024, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.fillStyle = '#2a2622';
    g.font = 'bold 92px "Times New Roman", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text.split('').join(String.fromCharCode(8202)), w / 2, h / 2 + 4);
  }, { repeat: false });
}

// glass entrance doors (UV 0..1): two leaves and side lights in dark frames
function doorTex_raw({ lit = false } = {}) {
  return canvasTex(256, 256, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    if (lit) { grd.addColorStop(0, '#fff0c8'); grd.addColorStop(1, '#e8b56e'); } else { grd.addColorStop(0, '#5d6c75'); grd.addColorStop(1, '#1b2126'); }
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    g.fillStyle = '#222426';
    for (const f of [0, 0.25, 0.5, 0.75, 1]) g.fillRect(Math.min(w - 10, Math.max(0, f * w - 5)), 0, 10, h);
    g.fillRect(0, 0, w, 10); g.fillRect(0, h * 0.78, w, 8);
    g.fillStyle = '#8d9396'; g.fillRect(w * 0.44, h * 0.42, 6, h * 0.16); g.fillRect(w * 0.54, h * 0.42, 6, h * 0.16);
  });
}
