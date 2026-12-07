// Canvas textures for the Sproul Hall model (procedural, no photos).
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';
// memoised per distinct argument list; callers get clones that share the drawn canvas (see lib/texmemo.js)
export const plaqueTex = memoTex(plaqueTex_raw);
export const officeAtlas = memoTex(officeAtlas_raw);
export const ashlarTex = memoTex(ashlarTex_raw);

function canvasTex(w, h, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

// "SPROUL HALL / ADMINISTRATION" plaque over the middle door
function plaqueTex_raw() {
  return canvasTex(512, 160, (g, w, h) => {
    g.fillStyle = '#c9c7c0'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#8d8a82'; g.lineWidth = 5; g.strokeRect(6, 6, w - 12, h - 12);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '600 66px "Trajan Pro", "Times New Roman", Georgia, serif';
    g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillText('SPROUL HALL', w / 2 + 2, h * 0.4 + 2);
    g.fillStyle = '#3f3c36'; g.fillText('SPROUL HALL', w / 2, h * 0.4);
    g.font = '500 28px "Times New Roman", Georgia, serif';
    g.fillStyle = '#4d4a43'; g.fillText('ADMINISTRATION', w / 2, h * 0.78);
  }, { repeat: false });
}

// lit office interiors for the windows: warm ceilings with light panels, partitions, desks, cabinets (4 x 2 cells)
function officeAtlas_raw() {
  return canvasTex(1024, 512, (g) => {
    const R = rng(23);
    for (let cy = 0; cy < 2; cy++) for (let cx = 0; cx < 4; cx++) {
      const x0 = cx * 256, y0 = cy * 256;
      const wall = g.createLinearGradient(0, y0, 0, y0 + 256);
      wall.addColorStop(0, '#f4e2b4'); wall.addColorStop(0.55, '#ead7a8'); wall.addColorStop(1, '#a98a58');
      g.fillStyle = wall; g.fillRect(x0, y0, 256, 256);
      // ceiling and its lights
      g.fillStyle = 'rgba(255,248,215,0.85)'; g.fillRect(x0, y0, 256, 46);
      for (let k = 0; k < 3; k++) { g.fillStyle = '#fffbe8'; g.fillRect(x0 + 24 + k * 78, y0 + 12, 50, 14); }
      // back wall shelving or filing cabinets
      if (cx % 2 === 0) {
        g.fillStyle = '#7c6a4c'; g.fillRect(x0 + 8, y0 + 96, 240, 100);
        for (let i = 0; i < 6; i++) { g.fillStyle = `hsl(${30 + R() * 20},25%,${35 + R() * 15}%)`; g.fillRect(x0 + 12 + i * 39, y0 + 102, 34, 44); g.fillRect(x0 + 12 + i * 39, y0 + 150, 34, 40); }
      } else {
        g.fillStyle = '#c9b78a'; g.fillRect(x0 + 40 + R() * 20, y0 + 70, 70, 120);       // door / partition
        g.fillStyle = '#9ac0c8'; g.fillRect(x0 + 140, y0 + 72, 90, 70);                  // inner window
      }
      // desk and monitor
      g.fillStyle = '#4a3a26'; g.fillRect(x0, y0 + 196, 256, 60);
      for (let k = 0; k < 2; k++) { g.fillStyle = '#1e2428'; g.fillRect(x0 + 30 + k * 120 + R() * 20, y0 + 164, 44, 32); g.fillStyle = '#d2e8ff'; g.fillRect(x0 + 34 + k * 120, y0 + 168, 36, 24); }
      g.fillStyle = 'rgba(255,230,160,0.35)'; g.fillRect(x0, y0 + 46, 256, 10);
    }
  });
}

// pale granite ashlar with fine joints (1 tile = 4 m x 4 m: four courses of 1 m, staggered); returns { map, bump }
function ashlarTex_raw() {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(77);
    g.fillStyle = '#dcdad4'; g.fillRect(0, 0, w, h);
    const rows = 4, rh = h / rows;
    for (let r = 0; r < rows; r++) {
      const bw = w / 2, off = (r % 2) * bw / 2;
      for (let c = -1; c < 3; c++) {
        const x = c * bw + off, l = 84 + R() * 10;
        g.fillStyle = `hsl(${40 + R() * 8},${5 + R() * 4}%,${l}%)`; g.fillRect(x + 1, r * rh + 1, bw - 2, rh - 2);
      }
    }
    // speckle
    for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '90,86,78' : '255,255,250'},${0.03 + R() * 0.06})`; g.fillRect(R() * w, R() * h, 1 + R() * 2, 1 + R() * 2); }
    g.strokeStyle = 'rgba(110,106,98,0.55)'; g.lineWidth = 1.6;
    for (let r = 0; r < rows; r++) { const bw = w / 2, off = (r % 2) * bw / 2; g.beginPath(); g.moveTo(0, r * rh); g.lineTo(w, r * rh); g.stroke(); for (let c = -1; c < 3; c++) { const x = c * bw + off; g.beginPath(); g.moveTo(x, r * rh); g.lineTo(x, (r + 1) * rh); g.stroke(); } }
  });
}
