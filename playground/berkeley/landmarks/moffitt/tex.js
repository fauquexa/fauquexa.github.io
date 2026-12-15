// Canvas textures for Moffitt Library (procedural only, no photo textures). Memoised (lib/texmemo.js): drawn once per argument list.
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';

export const concreteTex = memoTex(concreteTex_raw);
export const ribbonTex = memoTex(ribbonTex_raw);
export const doorTex = memoTex(doorTex_raw);
export const cafeDoorTex = memoTex(cafeDoorTex_raw);
export const letterTex = memoTex(letterTex_raw);
export const cafeSignTex = memoTex(cafeSignTex_raw);
export const roofTex = memoTex(roofTex_raw);
export const skylightTex = memoTex(skylightTex_raw);
export const corrugTex = memoTex(corrugTex_raw);
export const boardTex = memoTex(boardTex_raw);
export const railTex = memoTex(railTex_raw);

function canvasTex(w, h, draw, { srgb = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
const speckle = (g, w, h, R, n, a) => { for (let i = 0; i < n; i++) { const v = (R() - 0.5) * 2; g.fillStyle = v > 0 ? `rgba(255,255,250,${v * a})` : `rgba(40,40,38,${-v * a})`; g.fillRect(R() * w, R() * h, 1 + R() * 2, 1 + R() * 2); } };

// Cast-in-place / precast concrete, one tile = 4 m square. kind 0: smooth precast (bands, rails, fascia) with faint pour marks;
// kind 1: board-formed (the stair towers): vertical boards 15 cm wide; kind 2: plywood-formed walls with tie holes on a 0.6 m grid.
function concreteTex_raw(kind = 0, seed = 5) {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(seed + kind * 17), px = w / 4;                 // px per metre
    g.fillStyle = '#bdbab2'; g.fillRect(0, 0, w, h);
    speckle(g, w, h, R, 9000, 0.10);
    for (let i = 0; i < 14; i++) {                                // weather streaks running down
      const x = R() * w, grd = g.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, 'rgba(70,68,62,0.10)'); grd.addColorStop(0.5 + R() * 0.4, 'rgba(70,68,62,0.03)'); grd.addColorStop(1, 'rgba(70,68,62,0)');
      g.fillStyle = grd; g.fillRect(x, 0, 3 + R() * 14, h * (0.4 + R() * 0.6));
    }
    if (kind === 1) {
      for (let x = 0; x < w; x += 0.15 * px) { g.fillStyle = `rgba(${R() < 0.5 ? '255,255,250' : '60,58,54'},${0.04 + R() * 0.06})`; g.fillRect(x, 0, 0.15 * px, h); g.fillStyle = 'rgba(70,66,60,0.16)'; g.fillRect(x, 0, 1, h); }
      for (let y = 0; y < h; y += 1.2 * px) { g.fillStyle = 'rgba(70,66,60,0.18)'; g.fillRect(0, y, w, 1.5); }
    } else if (kind === 2) {
      for (let x = 0; x < w; x += 1.2 * px) { g.fillStyle = 'rgba(80,76,70,0.2)'; g.fillRect(x, 0, 1.5, h); }
      for (let y = 0; y < h; y += 2.4 * px) { g.fillStyle = 'rgba(80,76,70,0.2)'; g.fillRect(0, y, w, 1.5); }
      for (let x = 0.3 * px; x < w; x += 0.6 * px) for (let y = 0.3 * px; y < h; y += 0.6 * px) { g.fillStyle = 'rgba(60,58,54,0.45)'; g.beginPath(); g.arc(x, y, 2.2, 0, 7); g.fill(); }
    } else {
      for (let i = 0; i < 6; i++) { g.fillStyle = `rgba(90,86,80,${0.03 + R() * 0.04})`; g.fillRect(0, R() * h, w, 2 + R() * 4); }
    }
  });
}

// Ribbon glazing: one tile = 6 m wide (four 1.5 m lights) x one storey band of glass (v 0 = sill, 1 = head). Dark bronze mullions,
// a transom at 2.3 m of a 3.6 m band; inside the library: fluorescent ceiling strips, stacks and study tables. lit = emissive.
function ribbonTex_raw(lit = false, seed = 1) {
  const W = 512, H = 320;
  return canvasTex(W, H, (g) => {
    const R = rng(seed + (lit ? 50 : 0));
    if (!lit) {
      const grd = g.createLinearGradient(0, 0, W * 0.4, H); grd.addColorStop(0, '#5d6d76'); grd.addColorStop(0.55, '#2d383f'); grd.addColorStop(1, '#1b2226');
      g.fillStyle = grd; g.fillRect(0, 0, W, H);
      g.fillStyle = 'rgba(220,232,240,0.10)'; g.beginPath(); g.moveTo(0, H * 0.75); g.lineTo(W, H * 0.05); g.lineTo(W, H * 0.3); g.lineTo(0, H); g.fill();
      for (let k = 0; k < 4; k++) { g.fillStyle = 'rgba(230,236,240,0.20)'; g.fillRect(k * W / 4 + 10, H * 0.12, W / 4 - 20, 3); }   // ceiling lights seen through
      g.fillStyle = 'rgba(15,18,20,0.35)'; for (let x = 0; x < W; x += 22 + R() * 30) g.fillRect(x, H * 0.55, 10 + R() * 12, H * 0.45);   // shelves, furniture
    } else {
      g.fillStyle = '#0a0b0c'; g.fillRect(0, 0, W, H);
      const on = R() < 0.85;
      if (on) {
        const grd = g.createLinearGradient(0, 0, 0, H); grd.addColorStop(0, '#fff3d6'); grd.addColorStop(0.35, '#e8d4aa'); grd.addColorStop(1, '#9c8358');
        g.fillStyle = grd; g.fillRect(0, 0, W, H);
        for (let k = 0; k < 8; k++) { g.fillStyle = '#ffffff'; g.fillRect(k * W / 8 + 8, H * 0.08, W / 8 - 16, 5); }
        g.fillStyle = 'rgba(40,30,20,0.55)'; for (let x = 0; x < W; x += 20 + R() * 34) g.fillRect(x, H * 0.5 + R() * 20, 8 + R() * 16, H * 0.5);
      }
    }
    g.fillStyle = '#26221d';                                       // frames: mullions, transom, sill, head
    for (let k = 0; k <= 4; k++) g.fillRect(k * W / 4 - (k ? 4 : 0), 0, k === 0 || k === 4 ? 4 : 8, H);
    g.fillRect(0, H * (1 - 2.3 / 3.6) - 3, W, 6); g.fillRect(0, 0, W, 6); g.fillRect(0, H - 6, W, 6);
  });
}

// The main entrance doors: a pair of dark bronze doors with glass and push bars. lit = emissive (the lobby behind).
function doorTex_raw(lit = false) {
  return canvasTex(256, 256, (g, W, H) => {
    g.fillStyle = lit ? '#e9cf97' : '#1c2226'; g.fillRect(0, 0, W, H);
    if (!lit) { g.fillStyle = 'rgba(200,215,225,0.12)'; g.beginPath(); g.moveTo(0, H * 0.6); g.lineTo(W, 0); g.lineTo(W, H * 0.25); g.lineTo(0, H * 0.85); g.fill(); }
    g.fillStyle = lit ? '#000' : '#2b2520';
    g.fillRect(0, 0, W, 14); g.fillRect(0, H - 22, W, 22); g.fillRect(0, 0, 14, H); g.fillRect(W - 14, 0, 14, H); g.fillRect(W / 2 - 7, 0, 14, H);
    g.fillRect(0, H * 0.22, W, 10);                                // transom
    g.fillStyle = lit ? '#000' : '#8a8378'; g.fillRect(30, H * 0.6, W / 2 - 50, 6); g.fillRect(W / 2 + 20, H * 0.6, W / 2 - 50, 6);
  });
}
// FSM Cafe doors: glass in warm wood frames (photo: orange-brown fir frames, mid rail).
function cafeDoorTex_raw(lit = false) {
  return canvasTex(256, 256, (g, W, H) => {
    g.fillStyle = lit ? '#f2d6a0' : '#273036'; g.fillRect(0, 0, W, H);
    if (!lit) { g.fillStyle = 'rgba(210,222,230,0.14)'; g.fillRect(0, H * 0.3, W, H * 0.12); }
    g.fillStyle = lit ? '#000' : '#a5582c';
    for (const x of [0, W / 4, W / 2, 3 * W / 4]) g.fillRect(x, 0, 12, H);
    g.fillRect(W - 12, 0, 12, H); g.fillRect(0, 0, W, 12); g.fillRect(0, H - 26, W, 26); g.fillRect(0, H * 0.62, W, 12); g.fillRect(0, H * 0.2, W, 9);
  });
}
// "JAMES K. MOFFITT UNDERGRADUATE LIBRARY": bronze letters on the concrete lintel (transparent background).
function letterTex_raw() {
  return canvasTex(2048, 96, (g, W, H) => {
    g.clearRect(0, 0, W, H);
    g.font = 'bold 58px Georgia, "Times New Roman", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const s = 'JAMES  K.  MOFFITT  UNDERGRADUATE  LIBRARY';
    g.fillStyle = 'rgba(20,16,10,0.5)'; g.fillText(s, W / 2 + 2, H / 2 + 3);
    g.fillStyle = '#5e4a2c'; g.fillText(s, W / 2, H / 2);
  });
}
// The Free Speech Movement Cafe pylon: name in raised letters at the top, cork bulletin board with flyers below.
function cafeSignTex_raw() {
  return canvasTex(256, 512, (g, W, H) => {
    const R = rng(64);
    g.fillStyle = '#bcb8b0'; g.fillRect(0, 0, W, H); speckle(g, W, H, R, 3000, 0.1);
    g.fillStyle = 'rgba(80,76,70,0.25)'; for (let y = 0; y < H; y += H / 6) g.fillRect(0, y, W, 2);
    g.font = 'bold 40px Georgia, serif'; g.fillStyle = '#5a5650'; g.textAlign = 'left';
    ['Free', 'Speech', 'Movement', 'Cafe'].forEach((s, i) => g.fillText(s, 22, 52 + i * 40));
    g.fillStyle = '#6b4a2e'; g.fillRect(24, 220, W - 48, 250);
    for (let i = 0; i < 26; i++) { g.fillStyle = ['#f4f1e6', '#f6e27a', '#e9eef2', '#f2c9c0', '#ffffff'][i % 5]; g.save(); g.translate(40 + R() * (W - 90), 236 + R() * 210); g.rotate((R() - 0.5) * 0.3); g.fillRect(0, 0, 22 + R() * 18, 28 + R() * 16); g.restore(); }
  });
}
// White roof membrane, one tile = 8 m: seams and dirt.
function roofTex_raw() {
  return canvasTex(256, 256, (g, W, H) => {
    const R = rng(21); g.fillStyle = '#e9e9e4'; g.fillRect(0, 0, W, H); speckle(g, W, H, R, 2500, 0.08);
    g.fillStyle = 'rgba(120,118,110,0.18)'; for (let x = 0; x < W; x += W / 4) g.fillRect(x, 0, 2, H);
    for (let i = 0; i < 6; i++) { g.fillStyle = 'rgba(110,100,80,0.08)'; g.beginPath(); g.arc(R() * W, R() * H, 6 + R() * 18, 0, 7); g.fill(); }
  });
}
// The west skylight: glazing bars on a 1.5 x 2.5 m grid, pale glass. lit = emissive.
function skylightTex_raw(lit = false) {
  return canvasTex(256, 256, (g, W, H) => {
    g.fillStyle = lit ? '#d9c39a' : '#9fb0ae'; g.fillRect(0, 0, W, H);
    if (!lit) { const grd = g.createLinearGradient(0, 0, W, H); grd.addColorStop(0, 'rgba(255,255,255,0.25)'); grd.addColorStop(1, 'rgba(40,50,50,0.2)'); g.fillStyle = grd; g.fillRect(0, 0, W, H); }
    g.fillStyle = lit ? '#000' : '#5c625f'; for (let x = 0; x < W; x += W / 2) g.fillRect(x, 0, 6, H); g.fillRect(0, 0, W, 6);
  });
}
// Corrugated metal (loading-dock canopy), one tile = 2 m.
function corrugTex_raw() {
  return canvasTex(128, 64, (g, W, H) => {
    for (let x = 0; x < W; x++) { const v = 150 + 40 * Math.sin(x / W * Math.PI * 2 * 13); g.fillStyle = `rgb(${v},${v + 2},${v + 4})`; g.fillRect(x, 0, 1, H); }
  });
}
// Weathered wood (the newspaper pergola), one tile = 1 m.
function boardTex_raw() {
  return canvasTex(64, 256, (g, W, H) => {
    const R = rng(8); g.fillStyle = '#8c5a34'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '60,34,18' : '180,120,80'},0.25)`; g.fillRect(R() * W, 0, 1 + R() * 2, H); }
  });
}
// Metal picket rail, one tile = 1.5 m (alpha).
function railTex_raw() {
  return canvasTex(128, 128, (g, W, H) => {
    g.clearRect(0, 0, W, H); g.fillStyle = '#4c5452';
    g.fillRect(0, 0, W, 9); g.fillRect(0, H - 9, W, 9);
    for (let x = 4; x < W; x += W / 10) g.fillRect(x, 0, 4, H);
  });
}
