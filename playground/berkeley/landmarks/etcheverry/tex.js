// Canvas textures for Etcheverry Hall (no photo textures).
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';
// memoised per distinct argument list; callers get clones that share the drawn canvas (see lib/texmemo.js)
export const brickTex = memoTex(brickTex_raw);
export const concreteTex = memoTex(concreteTex_raw);
export const latticeTex = memoTex(latticeTex_raw);
export const windowTex = memoTex(windowTex_raw);
export const timberTex = memoTex(timberTex_raw);
export const nameTex = memoTex(nameTex_raw);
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

// large-format grey-brown brick in running bond; one tile = 3.2 m x 3.2 m (8 courses of 0.4 m x 0.4 m... see below)
// courses are 0.4 m long x 0.13 m high (jumbo format); tile 1.6 m wide x 1.04 m high (8 courses)
function brickTex_raw() {
  return canvasTex(512, 332, (g, w, h) => {
    g.fillStyle = '#c6bdb6'; g.fillRect(0, 0, w, h);               // light mortar
    const R = rng(64), bw = w / 4, bh = h / 8;
    for (let r = 0; r < 8; r++) for (let c = -1; c < 4; c++) {
      const x = c * bw + (r & 1 ? bw / 2 : 0), l = 46 + R() * 9, s = 5 + R() * 5, hue = 12 + R() * 14;
      g.fillStyle = `hsl(${hue},${s}%,${l}%)`; g.fillRect(x + 2, r * bh + 2, bw - 4, bh - 4);
      if (R() < 0.18) { g.fillStyle = 'rgba(40,30,28,0.14)'; g.fillRect(x + 2, r * bh + 2, bw - 4, bh - 4); }
    }
  });
}

// board-marked cast concrete / precast, warm light grey; 1 tile = 2 m
function concreteTex_raw() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#c3b8a6'; g.fillRect(0, 0, w, h);
    const R = rng(12);
    for (let i = 0; i < 1600; i++) { const v = 150 + R() * 70 | 0; g.fillStyle = `rgba(${v},${v - 6},${v - 18},0.16)`; g.fillRect(R() * w, R() * h, 1 + R() * 3, 1 + R() * 3); }
    for (let y = 0; y < h; y += 32) { g.fillStyle = 'rgba(90,80,66,0.10)'; g.fillRect(0, y, w, 1.5); }
    const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, 'rgba(255,255,255,0.05)'); grd.addColorStop(1, 'rgba(60,50,40,0.08)');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
  });
}

// the window boxes' timber/precast sun-screen: a square lattice of 0.09 m bars with 0.09 m openings (alpha cut-out), 1 tile = 0.36 m... the
// whole lattice panel (1.5 x 1.5 m) uses repeat 8; dark interior shows through the gaps
function latticeTex_raw() {
  return canvasTex(64, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#9a8f82';
    g.fillRect(0, 0, w, 18); g.fillRect(0, 0, 18, h);
    g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(0, 0, w, 3); g.fillRect(0, 0, 3, h);
  });
}

// window: two-light casement, glass with sky reflection; lit = warm laboratory interior with a fluorescent ceiling
function windowTex_raw({ lit = false, seed = 1 } = {}) {
  return canvasTex(128, 256, (g, w, h) => {
    const R = rng(seed + 7);
    if (!lit) {
      const grd = g.createLinearGradient(0, 0, w, h); grd.addColorStop(0, '#5e7f8a'); grd.addColorStop(0.45, '#3d5560'); grd.addColorStop(1, '#27363d');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(190,215,230,0.18)'; g.beginPath(); g.moveTo(0, h * 0.55); g.lineTo(w, h * 0.1); g.lineTo(w, h * 0.3); g.lineTo(0, h * 0.8); g.fill();
      for (let i = 0; i < 6; i++) { g.fillStyle = `rgba(20,30,36,${0.12 + R() * 0.2})`; g.fillRect(R() * w, R() * h * 0.9, 12 + R() * 40, 18 + R() * 40); }   // blinds, shelves
    } else {
      g.fillStyle = '#2a2014'; g.fillRect(0, 0, w, h);
      const wall = g.createLinearGradient(0, 0, 0, h); wall.addColorStop(0, '#fff3cf'); wall.addColorStop(0.5, '#f4cf87'); wall.addColorStop(1, '#a8723a');
      g.fillStyle = wall; g.fillRect(6, 6, w - 12, h - 12);
      g.fillStyle = 'rgba(255,255,240,0.95)'; g.fillRect(14, 14, w - 28, 14);                        // light fitting
      for (let i = 0; i < 5; i++) { g.fillStyle = `rgba(60,40,20,${0.25 + R() * 0.3})`; g.fillRect(8 + R() * 70, 60 + R() * 150, 18 + R() * 40, 20 + R() * 50); }
    }
    g.strokeStyle = '#6b6258'; g.lineWidth = 5; g.strokeRect(2, 2, w - 4, h - 4);                  // frame
    g.lineWidth = 4; g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke();             // mullion between the two lights
    g.beginPath(); g.moveTo(0, h * 0.22); g.lineTo(w, h * 0.22); g.stroke();                          // transom
  }, { repeat: false });
}

// weathered timber (redwood boards, long grain along u): 1 tile = 1 m
function timberTex_raw() {
  return canvasTex(256, 64, (g, w, h) => {
    const R = rng(31);
    g.fillStyle = '#9a8672'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 160; i++) { const v = 120 + R() * 70 | 0; g.fillStyle = `rgba(${v + 25},${v + 8},${v - 12},0.35)`; g.fillRect(R() * w, R() * h, 20 + R() * 120, 1); }
    for (let i = 0; i < 25; i++) { g.fillStyle = 'rgba(60,45,32,0.35)'; g.fillRect(R() * w, R() * h, 3 + R() * 6, 1 + R()); }
    g.fillStyle = 'rgba(40,30,22,0.25)'; g.fillRect(0, h - 3, w, 3);
  });
}

// the engraved name on the south brick panel
function nameTex_raw() {
  return canvasTex(1024, 96, (g, w, h) => {
    g.fillStyle = 'rgba(0,0,0,0)'; g.clearRect(0, 0, w, h);
    g.font = '600 62px "Trajan Pro","Times New Roman",Georgia,serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = 'rgba(240,232,220,0.9)'; g.fillText('ETCHEVERRY  HALL', w / 2 + 1.5, h / 2 + 2);
    g.fillStyle = '#4d433c'; g.fillText('ETCHEVERRY  HALL', w / 2, h / 2);
  }, { repeat: false });
}

// pergola / canopy roof deck: dark gravel membrane for the building roof
function roofTex_raw() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#6f6a65'; g.fillRect(0, 0, w, h);
    const R = rng(77);
    for (let i = 0; i < 2500; i++) { const v = 90 + R() * 90 | 0; g.fillStyle = `rgba(${v},${v - 4},${v - 8},0.5)`; g.fillRect(R() * w, R() * h, 1 + R() * 2, 1 + R() * 2); }
  });
}

// louvre panel for penthouses
function louvreTex_raw() {
  return canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = '#4a5252'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 8) { g.fillStyle = '#8b9696'; g.fillRect(0, y, w, 4); g.fillStyle = '#20262a'; g.fillRect(0, y + 4, w, 4); }
  });
}
