// Canvas textures for Evans Hall (no photo textures).
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';
// memoised per distinct argument list; callers get clones that share the drawn canvas (see lib/texmemo.js)
export const concreteTex = memoTex(concreteTex_raw);
export const windowTex = memoTex(windowTex_raw);
export const panelTex = memoTex(panelTex_raw);
export const roofTex = memoTex(roofTex_raw);
export const louvreTex = memoTex(louvreTex_raw);

function canvasTex(w, h, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

// board-formed cast concrete, weathered grey with rust-stain streaks; 1 tile = 2 m
function concreteTex_raw(base = '#a9a69e', seed = 21) {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    const R = rng(seed);
    for (let i = 0; i < 1800; i++) { const v = 120 + R() * 80 | 0; g.fillStyle = `rgba(${v},${v - 2},${v - 8},0.16)`; g.fillRect(R() * w, R() * h, 1 + R() * 3, 1 + R() * 3); }
    for (let y = 0; y < h; y += 21) { g.fillStyle = 'rgba(60,58,52,0.12)'; g.fillRect(0, y, w, 1.5); }    // form-board joints
    for (let i = 0; i < 10; i++) { const x = R() * w; const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, 'rgba(90,70,50,0.0)'); grd.addColorStop(0.3, 'rgba(90,70,50,0.16)'); grd.addColorStop(1, 'rgba(90,70,50,0)'); g.fillStyle = grd; g.fillRect(x, 0, 2 + R() * 4, h); }
  });
}

// ribbon window: three lights between slim mullions; 1 tile = one window (about 6 m x 2.2 m), stretched per instance
function windowTex_raw({ lit = false, seed = 1, n = 3 } = {}) {
  return canvasTex(128 * n, 128, (g, w, h) => {
    const R = rng(seed + 11);
    for (let i = 0; i < n; i++) {
      const x0 = i * w / n;
      if (!lit || R() < 0.35) {
        const grd = g.createLinearGradient(x0, 0, x0 + w / n, h); grd.addColorStop(0, '#5f7f88'); grd.addColorStop(0.5, '#3b5560'); grd.addColorStop(1, '#25343b');
        g.fillStyle = grd; g.fillRect(x0, 0, w / n, h);
        g.fillStyle = 'rgba(190,215,230,0.16)'; g.beginPath(); g.moveTo(x0, h * 0.6); g.lineTo(x0 + w / n, h * 0.1); g.lineTo(x0 + w / n, h * 0.35); g.lineTo(x0, h * 0.85); g.fill();
        if (R() < 0.15) { g.fillStyle = 'rgba(200,190,170,0.3)'; g.fillRect(x0, 0, w / n, h * (0.2 + R() * 0.5)); }   // half-drawn blind
      } else {
        const wall = g.createLinearGradient(0, 0, 0, h); wall.addColorStop(0, '#fff3cf'); wall.addColorStop(1, '#d9a45a');
        g.fillStyle = wall; g.fillRect(x0, 0, w / n, h);
        g.fillStyle = 'rgba(70,45,20,0.35)'; g.fillRect(x0 + R() * 60, h * 0.5 + R() * 30, 30 + R() * 30, 40);
      }
    }
    g.fillStyle = '#4b4a46';
    for (let i = 0; i <= n; i++) g.fillRect(Math.min(w - 5, Math.max(0, i * w / n - 2.5)), 0, 5, h);
    g.fillRect(0, 0, w, 5); g.fillRect(0, h - 5, w, 5);
  }, { repeat: false });
}

// blue-green painted precast panel (the later repaint); 1 tile = 2 m
function panelTex_raw() {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#5d8480'; g.fillRect(0, 0, w, h);
    const R = rng(5);
    for (let i = 0; i < 600; i++) { const v = 80 + R() * 70 | 0; g.fillStyle = `rgba(${v - 20},${v + 20},${v + 10},0.14)`; g.fillRect(R() * w, R() * h, 2, 2); }
    g.fillStyle = 'rgba(30,50,48,0.18)'; g.fillRect(0, h - 3, w, 3);
  });
}

function roofTex_raw() {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#85827b'; g.fillRect(0, 0, w, h);
    const R = rng(8);
    for (let i = 0; i < 1500; i++) { const v = 100 + R() * 90 | 0; g.fillStyle = `rgba(${v},${v},${v - 6},0.5)`; g.fillRect(R() * w, R() * h, 1.5, 1.5); }
  });
}

function louvreTex_raw() {
  return canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = '#2d3030'; g.fillRect(0, 0, w, h);
    for (let y = 2; y < h; y += 8) { g.fillStyle = '#8d9490'; g.fillRect(0, y, w, 4); }
  });
}
