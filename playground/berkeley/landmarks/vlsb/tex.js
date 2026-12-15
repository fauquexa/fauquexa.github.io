// Canvas textures for the Valley Life Sciences Building model (no photo textures).
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';
// memoised per distinct argument list; callers get clones that share the drawn canvas (see lib/texmemo.js)
export const fluteTex = memoTex(fluteTex_raw);
export const capitalTex = memoTex(capitalTex_raw);
export const windowTex = memoTex(windowTex_raw);
export const smallWindowTex = memoTex(smallWindowTex_raw);
export const latticeTex = memoTex(latticeTex_raw);
export const friezeTex = memoTex(friezeTex_raw);
export const plateTex = memoTex(plateTex_raw);
export const dentilTex = memoTex(dentilTex_raw);
export const spandrelTex = memoTex(spandrelTex_raw);
export const reliefTex = memoTex(reliefTex_raw);
export const floorTex = memoTex(floorTex_raw);
export const woodPanelTex = memoTex(woodPanelTex_raw);
export const gridGlassTex = memoTex(gridGlassTex_raw);
export const apronTex = memoTex(apronTex_raw);
export const concreteTex = memoTex(concreteTex_raw);

function canvasTex(w, h, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; t.needsUpdate = true; return t;
}
const WALL = '#dcd8cb', WALL_D = '#a9a597', WALL_L = '#efece2';

// vertical fluting on the pier fronts (UV 0..1 across one pier, 7 flutes)
function fluteTex_raw() {
  return canvasTex(256, 16, (g, w, h) => {
    g.fillStyle = WALL; g.fillRect(0, 0, w, h);
    const n = 7, m = 22, fw = (w - 2 * m) / n;
    for (let i = 0; i < n; i++) {
      const x0 = m + i * fw, grd = g.createLinearGradient(x0, 0, x0 + fw, 0);
      grd.addColorStop(0, 'rgba(60,55,45,0.55)'); grd.addColorStop(0.35, 'rgba(60,55,45,0.12)'); grd.addColorStop(0.8, 'rgba(255,255,255,0.18)'); grd.addColorStop(1, 'rgba(255,255,255,0.3)');
      g.fillStyle = grd; g.fillRect(x0, 0, fw, h);
    }
    g.fillStyle = 'rgba(70,65,55,0.35)'; g.fillRect(0, 0, 6, h); g.fillRect(w - 6, 0, 6, h);
  }, { repeat: false });
}

// pier capital: palmette (anthemion) between two volutes (UV 0..1 over the capital front)
function capitalTex_raw() {
  return canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = WALL_L; g.fillRect(0, 0, w, h);
    g.fillStyle = WALL_D; g.fillRect(0, h - 14, w, 14); g.fillRect(0, 0, w, 8);
    g.strokeStyle = '#8f8b7d'; g.lineWidth = 5;
    for (const s of [-1, 1]) { g.beginPath(); for (let a = 0; a < 9; a += 0.2) { const r = 3 + a * 3.6; g.lineTo(w / 2 + s * (w * 0.36 + r * Math.cos(a) * 0.55 * s * s) , h * 0.48 + r * Math.sin(a) * 0.55); } g.stroke(); }
    g.fillStyle = '#9a9588';
    for (let k = -4; k <= 4; k++) { g.save(); g.translate(w / 2, h - 18); g.rotate(k * 0.3); g.beginPath(); g.ellipse(0, -34, 8, 36 - Math.abs(k) * 2.2, 0, 0, 7); g.fill(); g.restore(); }
  }, { repeat: false });
}

// tall steel window: 4 columns of lights with a heavy centre mullion, 16 rows (UV 0..1 over the opening)
function windowTex_raw({ lit = false, seed = 3 } = {}) {
  return canvasTex(256, 1024, (g, w, h) => {
    const R = rng(seed);
    if (lit) {
      g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
      for (const [y0, y1] of [[0.02, 0.3], [0.36, 0.64], [0.7, 0.98]]) { if (R() < 0.25) continue; const grd = g.createLinearGradient(0, y0 * h, 0, y1 * h); grd.addColorStop(0, '#ffe7b0'); grd.addColorStop(1, '#d99a55'); g.fillStyle = grd; g.fillRect(8, y0 * h, w - 16, (y1 - y0) * h); }
    } else {
      const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, '#46525a'); grd.addColorStop(0.5, '#222a30'); grd.addColorStop(1, '#161b1f');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(180,200,215,0.10)'; g.beginPath(); g.moveTo(0, h * 0.1); g.lineTo(w, 0); g.lineTo(w, h * 0.35); g.lineTo(0, h * 0.5); g.fill();
      for (const y of [0.31, 0.65]) { g.fillStyle = 'rgba(120,110,95,0.22)'; g.fillRect(0, y * h - 6, w, 12); }      // floor slabs seen through the glass
    }
    g.fillStyle = lit ? '#000' : '#3d4144';
    const rows = 16, cols = 4;
    for (let j = 1; j < rows; j++) g.fillRect(0, j * h / rows - 2, w, 4);
    for (let i = 1; i < cols; i++) g.fillRect(i * w / cols - (i === 2 ? 5 : 2), 0, i === 2 ? 10 : 4, h);
    g.fillRect(0, 0, 8, h); g.fillRect(w - 8, 0, 8, h); g.fillRect(0, 0, w, 8); g.fillRect(0, h - 8, w, 8);
  }, { repeat: false });
}

// small attic / generic window: 2 columns x 3 rows
function smallWindowTex_raw({ lit = false, seed = 5, cols = 2, rows = 3 } = {}) {
  return canvasTex(128, 192, (g, w, h) => {
    const R = rng(seed);
    if (lit) { const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, '#ffe3aa'); grd.addColorStop(1, '#d6944d'); g.fillStyle = grd; g.fillRect(0, 0, w, h); }
    else { const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, '#56636b'); grd.addColorStop(1, '#1a2025'); g.fillStyle = grd; g.fillRect(0, 0, w, h); g.fillStyle = `rgba(225,222,210,${0.25 + R() * 0.3})`; g.fillRect(0, 0, w, h * (0.1 + R() * 0.25)); }
    g.fillStyle = lit ? '#3a2a18' : '#3d4144';
    for (let j = 1; j < rows; j++) g.fillRect(0, j * h / rows - 2, w, 4);
    for (let i = 1; i < cols; i++) g.fillRect(i * w / cols - 2, 0, 4, h);
    g.fillRect(0, 0, 6, h); g.fillRect(w - 6, 0, 6, h); g.fillRect(0, 0, w, 6); g.fillRect(0, h - 6, w, 6);
  }, { repeat: false });
}

// diamond lattice grille (the three centre bays and the Chan Shun doorway): tileable, 128 px = 1 m diagonal cell
function latticeTex_raw(lit = false) {
  return canvasTex(128, 128, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, w, h); grd.addColorStop(0, lit ? '#ffd9a0' : '#20272c'); grd.addColorStop(1, lit ? '#e8b878' : '#11161a'); g.fillStyle = grd; g.fillRect(0, 0, w, h);
    const line = (x0, y0, x1, y1, c, lw) => { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
    for (const [dx, dy] of [[0, 0], [w, 0], [-w, 0], [0, h], [0, -h]]) {
      line(dx, dy, w + dx, h + dy, lit ? '#000' : '#55595b', 13); line(w + dx, dy, dx, h + dy, lit ? '#000' : '#55595b', 13);
      if (!lit) { line(dx + 3, dy, w + dx + 3, h + dy, '#7d8183', 3); line(w + dx - 3, dy, dx - 3, h + dy, '#7d8183', 3); }
    }
    g.strokeStyle = '#3d4143'; g.lineWidth = 3; g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke();
  });
}
// frieze tile (2.0 m x 2.2 m): carved band with a rosette in a sunk panel and small square ornaments
function friezeTex_raw() {
  return canvasTex(256, 282, (g, w, h) => {
    g.fillStyle = WALL; g.fillRect(0, 0, w, h);
    g.fillStyle = WALL_D; g.fillRect(0, 0, w, 6); g.fillRect(0, h - 6, w, 6);
    g.strokeStyle = '#a19d8f'; g.lineWidth = 3; g.strokeRect(20, 70, w - 40, h - 140);
    g.fillStyle = '#bdb9ab'; g.beginPath(); g.arc(w / 2, h / 2, 34, 0, 7); g.fill();
    g.fillStyle = '#8e8a7c'; for (let a = 0; a < 8; a++) { g.beginPath(); g.arc(w / 2 + 22 * Math.cos(a * 0.785), h / 2 + 22 * Math.sin(a * 0.785), 9, 0, 7); g.fill(); }
    g.fillStyle = '#d6d2c4'; g.beginPath(); g.arc(w / 2, h / 2, 10, 0, 7); g.fill();
    g.fillStyle = '#9d998b'; g.fillRect(0, 0, 14, 14); g.fillRect(w - 14, 0, 14, 14);
  });
}

// engraved plate: text centred, stone background, dark letters with a light drop edge
function plateTex_raw(text, { w = 2048, h = 160, font = '600 104px "Trajan Pro","Times New Roman",Georgia,serif', ornaments = true, bg = '#dcd8cb' } = {}) {
  return canvasTex(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    if (ornaments) { g.fillStyle = '#8f8b7d'; g.fillRect(14, h / 2 - 9, 18, 18); g.fillRect(w - 32, h / 2 - 9, 18, 18); }
    g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
    const y = h / 2 + 6;
    g.fillStyle = 'rgba(255,255,255,0.7)'; g.fillText(text, w / 2 + 2, y + 3);
    g.fillStyle = '#6a6559'; g.fillText(text, w / 2, y);
  }, { repeat: false });
}

// dentil course under the main cornice (tile 0.5 m wide)
function dentilTex_raw() {
  return canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = WALL_D; g.fillRect(0, 0, w, h);
    g.fillStyle = WALL_L; g.fillRect(0, 0, w, 16);
    g.fillStyle = '#d5d1c3'; g.fillRect(6, 18, 34, 28);
    g.fillStyle = '#85816f'; g.fillRect(40, 18, 18, 28);
    g.fillStyle = '#c9c5b6'; for (let i = 0; i < 4; i++) g.fillRect(2 + i * 16, 50, 11, 12);
  });
}

// spandrel panel under a window bay (4 m x 2 m): sunk panel with a roundel (variant 0..3: fish, shell, crab, bird) and leaf strips
function spandrelTex_raw(variant = 0) {
  return canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = WALL; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#a7a395'; g.lineWidth = 3; g.strokeRect(10, 8, w - 20, h - 16);
    g.fillStyle = '#c6c2b4'; g.fillRect(12, 10, w - 24, 8);
    for (const x0 of [34, w - 50]) { g.fillStyle = '#b3af a1'.replace(' ', ''); for (let k = 0; k < 4; k++) { g.beginPath(); g.ellipse(x0 + 8, 36 + k * 20, 9, 7, 0, 0, 7); g.fill(); } g.fillStyle = '#8f8b7d'; g.fillRect(x0 + 6, 28, 3, 70); }
    const cx = w / 2, cy = h / 2 + 4;
    g.fillStyle = '#b8b4a6'; g.beginPath(); g.arc(cx, cy, 34, 0, 7); g.fill();
    g.strokeStyle = '#8c8878'; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, 34, 0, 7); g.stroke(); g.beginPath(); g.arc(cx, cy, 27, 0, 7); g.stroke();
    g.fillStyle = '#827e70'; g.strokeStyle = '#827e70'; g.lineWidth = 3;
    if (variant === 0) { g.beginPath(); g.ellipse(cx, cy, 18, 9, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(cx + 16, cy); g.lineTo(cx + 26, cy - 9); g.lineTo(cx + 26, cy + 9); g.fill(); }
    else if (variant === 1) { g.beginPath(); for (let a = 0; a < 12; a += 0.2) g.lineTo(cx + Math.cos(a) * a * 2, cy + Math.sin(a) * a * 2); g.stroke(); }
    else if (variant === 2) { g.beginPath(); g.ellipse(cx, cy + 3, 14, 9, 0, 0, 7); g.fill(); for (const s of [-1, 1]) { g.beginPath(); g.moveTo(cx + s * 12, cy - 2); g.lineTo(cx + s * 22, cy - 14); g.stroke(); g.beginPath(); g.moveTo(cx + s * 12, cy + 6); g.lineTo(cx + s * 22, cy + 14); g.stroke(); } }
    else { g.beginPath(); g.ellipse(cx, cy, 11, 7, -0.4, 0, 7); g.fill(); g.beginPath(); g.moveTo(cx - 8, cy); g.lineTo(cx - 26, cy - 12); g.lineTo(cx - 12, cy + 4); g.fill(); g.beginPath(); g.moveTo(cx + 8, cy - 2); g.lineTo(cx + 24, cy - 12); g.lineTo(cx + 12, cy + 6); g.fill(); }
  }, { repeat: false });
}

// stone relief panels for pavilions (winged disc / griffin-like block), 1:1
function reliefTex_raw() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = WALL_L; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#8f8b7d'; g.lineWidth = 6; g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = '#9a9689';
    g.beginPath(); g.ellipse(w / 2, h * 0.55, 46, 62, 0, 0, 7); g.fill();                  // body
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(w / 2 + s * 30, h * 0.45); g.quadraticCurveTo(w / 2 + s * 100, h * 0.1, w / 2 + s * 110, h * 0.5); g.quadraticCurveTo(w / 2 + s * 80, h * 0.5, w / 2 + s * 40, h * 0.62); g.fill(); }
    g.beginPath(); g.arc(w / 2, h * 0.3, 22, 0, 7); g.fill();
    g.fillStyle = '#d4d0c2'; g.beginPath(); g.arc(w / 2 - 8, h * 0.28, 4, 0, 7); g.fill();
  }, { repeat: false });
}

// interior: diagonal cream floor tiles (4 m repeat), warm wood wall panel, white curved stair
function floorTex_raw() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#e0d9c8'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#b9b09a'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w, h / 2); g.lineTo(w / 2, h); g.lineTo(0, h / 2); g.closePath(); g.stroke();
    g.beginPath(); g.moveTo(0, 0); g.lineTo(w, h); g.moveTo(w, 0); g.lineTo(0, h); g.stroke();
  });
}
function woodPanelTex_raw() {
  return canvasTex(256, 256, (g, w, h) => {
    const R = rng(9);
    for (let y = 0; y < h; y += 64) { const grd = g.createLinearGradient(0, y, 0, y + 64); grd.addColorStop(0, '#b98d5e'); grd.addColorStop(1, '#9c7348'); g.fillStyle = grd; g.fillRect(0, y, w, 62); g.fillStyle = '#6d4e2e'; g.fillRect(0, y + 62, w, 2); }
    for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(80,50,20,${0.08 + R() * 0.1})`; g.fillRect(R() * w, R() * h, 2 + R() * 30, 1); }
  });
}
// glass roof / glazed wall: white mullion grid over transparent blue (used with transparent materials), 1 cell = 1 repeat
function gridGlassTex_raw(cell = 1) {
  return canvasTex(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(170,205,225,0.28)'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(245,247,248,1)'; g.fillRect(0, 0, w, 7); g.fillRect(0, 0, 7, h);
    g.fillStyle = 'rgba(255,255,255,0.18)'; g.beginPath(); g.moveTo(20, h); g.lineTo(w - 10, 20); g.lineTo(w - 10, 50); g.lineTo(50, h); g.fill();
  });
}
// pale stone bench / apron concrete
function apronTex_raw() {
  return canvasTex(256, 256, (g, w, h) => {
    const R = rng(21);
    g.fillStyle = '#c9c4b8'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 500; k++) { g.fillStyle = `rgba(${R() < 0.5 ? '90,86,76' : '240,236,226'},${0.04 + R() * 0.07})`; g.fillRect(R() * w, R() * h, 2 + R() * 6, 2 + R() * 6); }
    g.strokeStyle = 'rgba(80,76,66,0.5)'; g.lineWidth = 2; g.strokeRect(0, 0, w, h);
  });
}

// cream cast-in-place concrete (the real walls are smooth, lightly board-marked): 512 px = 4 m
function concreteTex_raw(tint = '#e4e0d3') {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(77);
    g.fillStyle = tint; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 2200; k++) { g.fillStyle = `rgba(${R() < 0.5 ? '120,114,100' : '255,252,244'},${0.03 + R() * 0.05})`; g.fillRect(R() * w, R() * h, 1 + R() * 5, 1 + R() * 3); }
    for (let y = 0; y < h; y += 64) { g.fillStyle = 'rgba(110,104,90,0.10)'; g.fillRect(0, y, w, 2); g.fillStyle = 'rgba(255,255,250,0.10)'; g.fillRect(0, y + 2, w, 1); }
    g.fillStyle = 'rgba(100,95,82,0.10)'; g.fillRect(0, 0, 2, h);
    for (let k = 0; k < 6; k++) { const x = R() * w, grd = g.createLinearGradient(x, 0, x + 14, 0); grd.addColorStop(0, 'rgba(90,84,70,0)'); grd.addColorStop(0.5, 'rgba(90,84,70,0.06)'); grd.addColorStop(1, 'rgba(90,84,70,0)'); g.fillStyle = grd; g.fillRect(x, 0, 14, h); }
  });
}

// ======================================================================== opus pass 2 (photo-matched facade parts)
export const bayFriezeTex = memoTex(bayFriezeTex_raw);
export const roundelTex = memoTex(roundelTex_raw);
export const meanderTex = memoTex(meanderTex_raw);
export const fretTex = memoTex(fretTex_raw);
export const merlonTex = memoTex(merlonTex_raw);
export const stepBracketTex = memoTex(stepBracketTex_raw);
export const griffinTex = memoTex(griffinTex_raw);
export const wingDiscTex = memoTex(wingDiscTex_raw);
export const courtWallTex = memoTex(courtWallTex_raw);
export const paleWallTex = memoTex(paleWallTex_raw);
export const archWinTex = memoTex(archWinTex_raw);
export const louvreTex = memoTex(louvreTex_raw);
export const screenTex = memoTex(screenTex_raw);
export const tallWinTex = memoTex(tallWinTex_raw);
export const doorTex = memoTex(doorTex_raw);
export const pilasterTex = memoTex(pilasterTex_raw);

const STONE = '#e2ded1', SHADE = '#b4ae9f', DEEP = '#8d887a', HI = '#f3f0e6';
// frieze over one bay (4.27 x 1.35 m): two rosettes in sunk squares between small square bosses
function bayFriezeTex_raw() {
  return canvasTex(512, 160, (g, w, h) => {
    g.fillStyle = STONE; g.fillRect(0, 0, w, h);
    g.fillStyle = SHADE; g.fillRect(0, 0, w, 5); g.fillRect(0, h - 8, w, 8);
    for (const cx of [w * 0.25, w * 0.75]) {
      g.fillStyle = '#cdc8ba'; g.fillRect(cx - 34, h / 2 - 34, 68, 68);
      g.strokeStyle = DEEP; g.lineWidth = 3; g.strokeRect(cx - 34, h / 2 - 34, 68, 68);
      g.fillStyle = SHADE; g.beginPath(); g.arc(cx, h / 2, 25, 0, 7); g.fill();
      g.fillStyle = DEEP; for (let a = 0; a < 8; a++) { g.beginPath(); g.ellipse(cx + 14 * Math.cos(a * 0.785), h / 2 + 14 * Math.sin(a * 0.785), 8, 4, a * 0.785, 0, 7); g.fill(); }
      g.fillStyle = HI; g.beginPath(); g.arc(cx, h / 2, 6, 0, 7); g.fill();
    }
    g.fillStyle = DEEP; for (const cx of [0, w * 0.5, w]) g.fillRect(cx - 9, h / 2 - 9, 18, 18);
  });
}
// panel under a tall window (bay-wide, 1.9 m): a carved roundel (animal of the life sciences) between two stacks of crescents
function roundelTex_raw(variant = 0) {
  return canvasTex(512, 224, (g, w, h) => {
    g.fillStyle = STONE; g.fillRect(0, 0, w, h);
    const cx = w / 2, cy = h * 0.52, r = 62;
    for (const x0 of [cx - 128, cx + 104]) {
      g.fillStyle = '#c6c1b2'; g.fillRect(x0, cy - 78, 24, 156);
      g.strokeStyle = DEEP; g.lineWidth = 3;
      for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(x0 + 12, cy - 70 + k * 32, 11, 0.15, Math.PI - 0.15); g.stroke(); }
    }
    g.fillStyle = '#cbc6b7'; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
    g.strokeStyle = DEEP; g.lineWidth = 4; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke(); g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, r - 9, 0, 7); g.stroke();
    g.fillStyle = '#8f8a7c'; g.strokeStyle = '#7d786b'; g.lineWidth = 5;
    const v = variant % 6;
    if (v === 0) { g.beginPath(); for (let a = 0; a < 14; a += 0.15) g.lineTo(cx + Math.cos(a) * a * 2.8, cy + Math.sin(a) * a * 2.8); g.stroke(); }       // snail shell
    else if (v === 1) { g.beginPath(); g.ellipse(cx, cy, 30, 15, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(cx + 26, cy); g.lineTo(cx + 44, cy - 15); g.lineTo(cx + 44, cy + 15); g.fill(); }   // fish
    else if (v === 2) { g.beginPath(); g.ellipse(cx, cy + 6, 24, 15, 0, 0, 7); g.fill(); for (const s of [-1, 1]) for (const dy of [-6, 4, 14]) { g.beginPath(); g.moveTo(cx + s * 18, cy + dy); g.lineTo(cx + s * 40, cy + dy - 12); g.stroke(); } }   // crab
    else if (v === 3) { g.beginPath(); g.ellipse(cx, cy, 16, 11, -0.4, 0, 7); g.fill(); g.beginPath(); g.moveTo(cx - 10, cy); g.lineTo(cx - 44, cy - 20); g.lineTo(cx - 16, cy + 8); g.fill(); g.beginPath(); g.moveTo(cx + 10, cy - 4); g.lineTo(cx + 40, cy - 22); g.lineTo(cx + 18, cy + 8); g.fill(); }   // bird
    else if (v === 4) { for (let k = 0; k < 7; k++) { g.save(); g.translate(cx, cy + 30); g.rotate(-1.2 + k * 0.4); g.beginPath(); g.ellipse(0, -30, 7, 26, 0, 0, 7); g.fill(); g.restore(); } }   // palmette / plant
    else { g.beginPath(); g.ellipse(cx, cy - 4, 22, 28, 0, 0, 7); g.fill(); g.fillStyle = STONE; g.beginPath(); g.arc(cx - 9, cy - 12, 5, 0, 7); g.arc(cx + 9, cy - 12, 5, 0, 7); g.fill(); }   // owl
  }, { repeat: false });
}
// base band: running wave (meander) on a darker string course (tile 2 m)
function meanderTex_raw() {
  return canvasTex(256, 48, (g, w, h) => {
    g.fillStyle = '#cfcabb'; g.fillRect(0, 0, w, h);
    g.strokeStyle = DEEP; g.lineWidth = 5; g.beginPath();
    for (let x = 0; x <= w; x += 4) g.lineTo(x, h / 2 + Math.sin(x / w * Math.PI * 8) * 11);
    g.stroke(); g.fillStyle = SHADE; g.fillRect(0, 0, w, 4); g.fillRect(0, h - 4, w, 4);
  });
}
// upper attic band: rows of small rectangular bosses and a key pattern (tile 2.13 m x 0.9 m)
function fretTex_raw() {
  return canvasTex(256, 108, (g, w, h) => {
    g.fillStyle = STONE; g.fillRect(0, 0, w, h);
    g.fillStyle = SHADE; g.fillRect(0, 0, w, 6); g.fillRect(0, h - 10, w, 10); g.fillRect(0, 46, w, 3);
    g.strokeStyle = DEEP; g.lineWidth = 4;
    for (let x = 0; x < w; x += 32) { g.beginPath(); g.moveTo(x + 4, 40); g.lineTo(x + 4, 14); g.lineTo(x + 24, 14); g.lineTo(x + 24, 32); g.lineTo(x + 12, 32); g.lineTo(x + 12, 24); g.stroke(); }
    g.fillStyle = '#a49f90'; for (let x = 8; x < w; x += 32) g.fillRect(x, 60, 16, 26);
  });
}
// cresting merlon: stylised palmette on a stepped block (alpha cut-out), one per half bay
function merlonTex_raw() {
  return canvasTex(128, 192, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = STONE; g.fillRect(16, h - 64, w - 32, 64); g.fillRect(28, h - 84, w - 56, 22);
    g.fillStyle = SHADE; g.fillRect(16, h - 64, w - 32, 6);
    for (let k = -3; k <= 3; k++) { g.save(); g.translate(w / 2, h - 82); g.rotate(k * 0.26); g.fillStyle = k % 2 ? '#d9d4c6' : STONE; g.beginPath(); g.ellipse(0, -46, 11, 46 - Math.abs(k) * 6, 0, 0, 7); g.fill(); g.restore(); }
    g.strokeStyle = '#9a9588'; g.lineWidth = 3; g.beginPath(); g.arc(w / 2, h - 84, 12, Math.PI, 0); g.stroke();
  }, { repeat: false });
}
// pavilion top band: stepped (ziggurat) brackets (tile 1.5 m)
function stepBracketTex_raw() {
  return canvasTex(192, 128, (g, w, h) => {
    g.fillStyle = STONE; g.fillRect(0, 0, w, h);
    g.fillStyle = '#c9c4b5'; g.fillRect(0, 0, w, 22);
    for (const [x0, ww] of [[46, 100]]) {
      g.fillStyle = SHADE; g.fillRect(x0, 22, ww, 30); g.fillRect(x0 + 14, 52, ww - 28, 26); g.fillRect(x0 + 30, 78, ww - 60, 24);
      g.fillStyle = DEEP; g.fillRect(x0, 50, ww, 3); g.fillRect(x0 + 14, 76, ww - 28, 3); g.fillRect(x0 + 30, 100, ww - 60, 3);
    }
  });
}
// seated griffin relief (alpha cut-out), as at the pavilion corners
function griffinTex_raw() {
  return canvasTex(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#d7d2c3';
    g.beginPath(); g.ellipse(128, 170, 52, 60, 0, 0, 7); g.fill();                 // body
    g.beginPath(); g.moveTo(96, 140); g.quadraticCurveTo(30, 40, 70, 20); g.quadraticCurveTo(110, 60, 150, 120); g.fill();   // wing
    g.beginPath(); g.arc(160, 86, 28, 0, 7); g.fill(); g.beginPath(); g.moveTo(182, 80); g.lineTo(214, 96); g.lineTo(184, 104); g.fill();  // head, beak
    g.fillRect(84, 214, 32, 40); g.fillRect(140, 214, 32, 40);
    g.strokeStyle = '#9b9688'; g.lineWidth = 4; for (let k = 0; k < 5; k++) { g.beginPath(); g.moveTo(70 + k * 12, 40 + k * 14); g.lineTo(110 + k * 8, 120); g.stroke(); }
    g.fillStyle = '#6f6a5e'; g.beginPath(); g.arc(166, 82, 4, 0, 7); g.fill();
    g.strokeStyle = '#a7a294'; g.lineWidth = 3; g.beginPath(); g.ellipse(128, 170, 52, 60, 0, 0, 7); g.stroke();
  }, { repeat: false });
}
// Egyptian winged sun disc (Chan Shun Auditorium portico), alpha
function wingDiscTex_raw() {
  return canvasTex(512, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#d5d0c1';
    for (const s of [-1, 1]) for (let k = 0; k < 6; k++) { g.beginPath(); g.moveTo(w / 2 + s * 30, 40 + k * 7); g.quadraticCurveTo(w / 2 + s * (130 + k * 10), 20 + k * 10, w / 2 + s * (230 - k * 22), 30 + k * 13); g.lineTo(w / 2 + s * (220 - k * 22), 44 + k * 13); g.quadraticCurveTo(w / 2 + s * 120, 40 + k * 10, w / 2 + s * 30, 60 + k * 7); g.fill(); }
    g.strokeStyle = '#9a9588'; g.lineWidth = 2; for (const s of [-1, 1]) for (let k = 0; k < 6; k++) { g.beginPath(); g.moveTo(w / 2 + s * 40, 46 + k * 7); g.quadraticCurveTo(w / 2 + s * 120, 34 + k * 10, w / 2 + s * (215 - k * 22), 40 + k * 13); g.stroke(); }
    g.fillStyle = '#c4bfb0'; g.beginPath(); g.arc(w / 2, 56, 24, 0, 7); g.fill(); g.strokeStyle = '#8d887a'; g.lineWidth = 3; g.stroke();
    for (const s of [-1, 1]) { g.fillStyle = '#c4bfb0'; g.beginPath(); g.ellipse(w / 2 + s * 30, 86, 8, 18, 0, 0, 7); g.fill(); }
  }, { repeat: false });
}
// court walls (ochre stucco) with four-light windows; tile = 2 x 2 bays of 3.2 m x 3.7 m storeys. lit: emissive variant
function courtWallTex_raw(lit = false, seed = 31) {
  return canvasTex(512, 592, (g, w, h) => {
    const R = rng(seed);
    if (lit) { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); } else { g.fillStyle = '#d8b56a'; g.fillRect(0, 0, w, h); for (let k = 0; k < 1200; k++) { g.fillStyle = `rgba(${R() < 0.5 ? '140,105,50' : '250,225,160'},0.08)`; g.fillRect(R() * w, R() * h, 3, 3); } }
    for (const [ox, oy] of [[0, 0], [256, 0], [0, 296], [256, 296]]) {
      const x0 = ox + 56, x1 = ox + 200, y0 = oy + 70, y1 = oy + 230;
      if (lit) { if (R() > 0.45) { g.fillStyle = R() < 0.5 ? '#ffd89a' : '#f2e6c8'; g.fillRect(x0, y0, x1 - x0, y1 - y0); } }
      else { const grd = g.createLinearGradient(0, y0, 0, y1); grd.addColorStop(0, '#59646b'); grd.addColorStop(1, '#262d32'); g.fillStyle = grd; g.fillRect(x0, y0, x1 - x0, y1 - y0); g.fillStyle = '#b48f45'; g.fillRect(x0 - 4, y1, x1 - x0 + 8, 8); }
      g.fillStyle = lit ? '#000' : '#e9e5da'; g.fillRect(x0, (y0 + y1) / 2 - 4, x1 - x0, 8); g.fillRect((x0 + x1) / 2 - 4, y0, 8, y1 - y0);
      g.fillRect(x0, y0, x1 - x0, 6); g.fillRect(x0, y1 - 6, x1 - x0, 6); g.fillRect(x0, y0, 6, y1 - y0); g.fillRect(x1 - 6, y0, 6, y1 - y0);
    }
  });
}
// pale 1990s concrete walls (spine, atrium block) with pairs of square four-light windows; tile = 2 x 2 bays of 3.2 x 3.7 m
function paleWallTex_raw(lit = false, seed = 41) {
  return canvasTex(512, 592, (g, w, h) => {
    const R = rng(seed);
    if (lit) { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); } else { g.fillStyle = '#d9d5ca'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(120,115,100,0.25)'; for (const y of [293, h - 3]) g.fillRect(0, y, w, 3); for (const x of [254, w - 2]) g.fillRect(x, 0, 2, h); }
    for (const [ox, oy] of [[0, 0], [256, 0], [0, 296], [256, 296]]) for (const x0 of [ox + 40, ox + 136]) {
      const y0 = oy + 96, s = 80;
      if (lit) { if (R() > 0.45) { g.fillStyle = '#ffe1a6'; g.fillRect(x0, y0, s, s); } continue; }
      g.fillStyle = '#2c343a'; g.fillRect(x0, y0, s, s); g.fillStyle = 'rgba(190,210,225,0.25)'; g.fillRect(x0, y0, s, s * 0.4);
      g.fillStyle = '#c9c5ba'; g.fillRect(x0, y0 + s / 2 - 3, s, 6); g.fillRect(x0 + s / 2 - 3, y0, 6, s);
    }
  });
}
// round-headed attic window in a wall panel (end faces over the wings), tile 2.6 m x 3.2 m
function archWinTex_raw(lit = false) {
  return canvasTex(128, 160, (g, w, h) => {
    if (lit) { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); } else { g.fillStyle = STONE; g.fillRect(0, 0, w, h); }
    const x0 = 44, x1 = 84, y0 = 26, y1 = 132, r = (x1 - x0) / 2;
    g.beginPath(); g.moveTo(x0, y1); g.lineTo(x0, y0 + r); g.arc((x0 + x1) / 2, y0 + r, r, Math.PI, 0); g.lineTo(x1, y1); g.closePath();
    g.fillStyle = lit ? '#ffd9a0' : '#283036'; g.fill();
    if (!lit) { g.strokeStyle = SHADE; g.lineWidth = 4; g.stroke(); g.fillStyle = '#5a6267'; g.fillRect(x0, 80, x1 - x0, 3); }
  });
}
// mechanical penthouse louvres (horizontal blades), tile 1 m
function louvreTex_raw() {
  return canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = '#6c6e6c'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 8) { g.fillStyle = '#c5c3bb'; g.fillRect(0, y, w, 4); g.fillStyle = '#8f8d86'; g.fillRect(0, y + 4, w, 1); }
  });
}
// salmon-pink louvred equipment screens on the 1990s infill roofs, tile 1 m
function screenTex_raw() {
  return canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = '#b5766a'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 8) { g.fillStyle = '#d9998a'; g.fillRect(x, 0, 5, h); }
    g.fillStyle = '#8e584e'; g.fillRect(0, 0, w, 3);
  });
}
// tall steel window of the giant order (2.5 x 10.3 m): 4 lights x 12 rows, two heavier transoms at the floors; lit variant
function tallWinTex_raw(lit = false, seed = 3) {
  return canvasTex(128, 512, (g, w, h) => {
    const R = rng(seed);
    if (lit) {
      g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
      for (const [y0, y1] of [[0.0, 0.33], [0.34, 0.66], [0.67, 1.0]]) { if (R() < 0.3) continue; g.fillStyle = R() < 0.5 ? '#ffe2a8' : '#f6d08e'; g.fillRect(0, y0 * h, w, (y1 - y0) * h); }
    } else {
      const grd = g.createLinearGradient(0, 0, w, h); grd.addColorStop(0, '#4f5b63'); grd.addColorStop(0.5, '#262e34'); grd.addColorStop(1, '#1b2126');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(200,215,225,0.10)'; g.beginPath(); g.moveTo(0, h * 0.2); g.lineTo(w, h * 0.05); g.lineTo(w, h * 0.3); g.lineTo(0, h * 0.45); g.fill();
    }
    g.fillStyle = lit ? '#000' : '#2f3335';
    for (let j = 1; j < 12; j++) g.fillRect(0, j * h / 12 - 1.5, w, 3);
    for (const y of [1 / 3, 2 / 3]) g.fillRect(0, y * h - 5, w, 10);
    for (let i = 1; i < 4; i++) g.fillRect(i * w / 4 - (i === 2 ? 3 : 1.5), 0, i === 2 ? 6 : 3, h);
    g.fillRect(0, 0, 5, h); g.fillRect(w - 5, 0, 5, h); g.fillRect(0, 0, w, 5); g.fillRect(0, h - 5, w, 5);
  }, { repeat: false });
}
// bronze-framed glass doors with a top light (2.5 x 3.0 m)
function doorTex_raw(lit = false) {
  return canvasTex(128, 160, (g, w, h) => {
    g.fillStyle = lit ? '#ffd690' : '#1f2427'; g.fillRect(0, 0, w, h);
    g.fillStyle = lit ? '#2a1d10' : '#3a3530';
    g.fillRect(0, 0, w, 6); g.fillRect(0, 0, 6, h); g.fillRect(w - 6, 0, 6, h); g.fillRect(0, 42, w, 6); g.fillRect(w / 2 - 3, 42, 6, h);
    for (const x of [w / 4, 3 * w / 4]) g.fillRect(x - 2, 48, 4, h);
    g.fillStyle = lit ? '#5a4020' : '#8c7a5c'; for (const x of [w / 2 - 12, w / 2 + 8]) g.fillRect(x, 96, 4, 20);
  }, { repeat: false });
}
// flat pilaster with a sunk panel (the wings' and pavilions' end faces), tile per pilaster
function pilasterTex_raw() {
  return canvasTex(64, 512, (g, w, h) => {
    g.fillStyle = STONE; g.fillRect(0, 0, w, h);
    g.fillStyle = '#cbc6b7'; g.fillRect(14, 30, w - 28, h - 60);
    g.fillStyle = SHADE; g.fillRect(14, 30, 3, h - 60); g.fillRect(14, 30, w - 28, 3);
    g.fillStyle = HI; g.fillRect(w - 17, 30, 3, h - 60);
  }, { repeat: false });
}
// six roundel variants side by side (uv.x = (variant + t) / 6)
export const roundelAtlasTex = memoTex(roundelAtlasTex_raw);
function roundelAtlasTex_raw() {
  return canvasTex(3072, 224, (g) => { for (let v = 0; v < 6; v++) g.drawImage(roundelTex_raw(v).image, v * 512, 0); }, { repeat: false });
}
// stone window surround with eared corners (alpha cut-out centre), for the attic windows
export const winFrameTex = memoTex(winFrameTex_raw);
function winFrameTex_raw() {
  return canvasTex(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#ebe7dc'; g.fillRect(0, 0, w, h);
    g.clearRect(16, 16, w - 32, h - 28);
    g.fillStyle = '#bdb8aa'; g.fillRect(16, h - 12, w - 32, 4); g.fillRect(14, 14, w - 28, 3);
    g.clearRect(0, 26, 6, h - 26); g.clearRect(w - 6, 26, 6, h - 26);
  }, { repeat: false });
}
