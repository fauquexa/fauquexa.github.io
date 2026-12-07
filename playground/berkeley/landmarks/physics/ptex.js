// Canvas-generated textures for the physics buildings (no photo textures). Campus PBR images are only used as a
// base layer that is drawn into a canvas and overlaid with joints / grooves.
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex, cloneTexture } from '../lib/texmemo.js?v=1';
// memoised per distinct argument list; callers get clones that share the drawn canvas (see lib/texmemo.js)
export const grooveNormal = memoTex(grooveNormal_raw);
export const anthemionTex = memoTex(anthemionTex_raw);
export const capitalTex = memoTex(capitalTex_raw);
export const pilasterPanelTex = memoTex(pilasterPanelTex_raw);
export const eggDartTex = memoTex(eggDartTex_raw);
export const letteringTex = memoTex(letteringTex_raw);
export const campusSignTex = memoTex(campusSignTex_raw);
export const oakDoorTex = memoTex(oakDoorTex_raw);
export const grilleTex = memoTex(grilleTex_raw);
export const officeAtlas = memoTex(officeAtlas_raw);
export const brickGridTex = memoTex(brickGridTex_raw);
export const bandPathTex = memoTex(bandPathTex_raw);
export const shaftTex = memoTex(shaftTex_raw);
export const cofferTex = memoTex(cofferTex_raw);
export const ringRailTex = memoTex(ringRailTex_raw);

export function canvasTex(w, h, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
const loadImg = (url) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = url; });

// base image (campus albedo) tiled into a canvas of `metres` x `metres`, then `over(g, w, h, pxPerM)` draws on top
// `key` (any string that names this texture) memoises it: build() runs once per phase with the same closure `over`
const OVL = new Map();
export async function overlayTex(baseUrl, metresW, metresH, px, over, opts = {}) {
  if (!opts.key) return overlayRaw(baseUrl, metresW, metresH, px, over, opts);
  let p = OVL.get(opts.key);
  if (!p) OVL.set(opts.key, p = overlayRaw(baseUrl, metresW, metresH, px, over, opts));
  return cloneTexture(await p);
}
async function overlayRaw(baseUrl, metresW, metresH, px, over, { tint = null } = {}) {
  const img = await loadImg(baseUrl);
  const w = Math.round(metresW * px), h = Math.round(metresH * px);
  return canvasTex(w, h, (g) => {
    if (img) { const tile = 2.5 * px; for (let y = 0; y < h; y += tile) for (let x = 0; x < w; x += tile) g.drawImage(img, x, y, tile, tile); }
    else { g.fillStyle = '#cfc8bb'; g.fillRect(0, 0, w, h); }
    if (tint) { g.globalCompositeOperation = 'multiply'; g.fillStyle = tint; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over'; }
    over(g, w, h, px);
  });
}
// normal map with horizontal grooves (rustication) and optional vertical joints; flat = (128,128,255)
function grooveNormal_raw(metresW, metresH, px, rows, cols = null, gw = 0.035) {
  return canvasTex(Math.round(metresW * px), Math.round(metresH * px), (g, w, h) => {
    g.fillStyle = 'rgb(128,128,255)'; g.fillRect(0, 0, w, h);
    const gp = Math.max(2, gw * px);
    for (const y of rows) {           // groove: upper lip faces down, lower lip faces up
      const yy = y * px;
      g.fillStyle = 'rgb(128,70,215)'; g.fillRect(0, yy - gp / 2, w, gp / 2);
      g.fillStyle = 'rgb(128,186,215)'; g.fillRect(0, yy, w, gp / 2);
    }
    if (cols) for (const [x, y0, y1] of cols) {
      const xx = x * px;
      g.fillStyle = 'rgb(70,128,215)'; g.fillRect(xx - gp / 2, y0 * px, gp / 2, (y1 - y0) * px);
      g.fillStyle = 'rgb(186,128,215)'; g.fillRect(xx, y0 * px, gp / 2, (y1 - y0) * px);
    }
  }, { srgb: false });
}

// anthemion (honeysuckle) spandrel panel of Physics South, one palmette pair per 0.62 m
function anthemionTex_raw() {
  return canvasTex(512, 128, (g, w, h) => {
    g.fillStyle = '#cbc4b6'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(0, 0, w, 6); g.fillRect(0, h - 8, w, 8);
    g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(0, 6, w, 3); g.fillRect(0, h - 11, w, 3);
    const n = 4, cw = w / n;
    for (let i = 0; i < n; i++) {
      const cx = cw * (i + 0.5), by = h - 22;
      for (const [sh, col] of [[2, 'rgba(70,62,52,0.55)'], [0, '#ddd7cb']]) {        // shadow pass, then the relief
        g.fillStyle = col;
        for (let k = -4; k <= 4; k++) {
          const a = k * 0.27;
          g.save(); g.translate(cx + sh, by + sh); g.rotate(a);
          g.beginPath(); g.ellipse(0, -36, 7 - Math.abs(k) * 0.6, 34 - Math.abs(k) * 3.2, 0, 0, Math.PI * 2); g.fill(); g.restore();
        }
        g.beginPath(); g.ellipse(cx + sh, by + 4 + sh, 12, 7, 0, 0, Math.PI * 2); g.fill();
      }
      g.strokeStyle = 'rgba(80,72,60,0.6)'; g.lineWidth = 4;                          // scrolls linking the palmettes
      for (const s of [-1, 1]) { g.beginPath(); for (let a = 0; a < 6.5; a += 0.25) { const r = 3 + a * 2.6; g.lineTo(cx + s * (cw / 2 - 4 - r * Math.cos(a) * 0.9), by - 4 - r * Math.sin(a) * 0.8); } g.stroke(); }
    }
  });
}
// stylized capital face (leaf band + volutes) for the pilasters
function capitalTex_raw() {
  return canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = '#d6cfc2'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(60,52,44,0.35)'; g.fillRect(0, 26, w, 4); g.fillRect(0, h - 18, w, 5);
    g.fillStyle = '#e6e0d5'; g.fillRect(0, 0, w, 24);                         // abacus
    for (let i = 0; i < 7; i++) {                                              // leaf band
      const x = 18 + i * (w - 36) / 6;
      g.fillStyle = 'rgba(70,60,50,0.45)'; g.beginPath(); g.ellipse(x + 2, 78, 13, 30, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#e2dccf'; g.beginPath(); g.ellipse(x, 76, 11, 28, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = 'rgba(80,70,58,0.5)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, 52); g.lineTo(x, 100); g.stroke();
    }
    for (const x of [22, w - 22]) {                                            // volutes
      g.strokeStyle = 'rgba(70,60,50,0.7)'; g.lineWidth = 5; g.beginPath();
      for (let a = 0; a < 12; a += 0.2) { const r = 2 + a * 1.5; g.lineTo(x + r * Math.cos(a), 46 + r * Math.sin(a)); } g.stroke();
    }
  });
}
// sunk panel on the pilaster shafts (shading only, multiplies the stucco)
function pilasterPanelTex_raw() {
  return canvasTex(64, 256, (g, w, h) => {
    g.fillStyle = '#d9d2c5'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#cbc3b5'; g.fillRect(10, 10, w - 20, h - 20);
    g.fillStyle = 'rgba(40,34,28,0.35)'; g.fillRect(10, 10, w - 20, 3); g.fillRect(10, 10, 3, h - 20);
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(10, h - 13, w - 20, 3); g.fillRect(w - 13, 10, 3, h - 20);
  });
}
// egg-and-dart / bead band for the cornice ovolo
function eggDartTex_raw() {
  return canvasTex(256, 32, (g, w, h) => {
    g.fillStyle = '#d3ccbf'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 32) {
      g.fillStyle = 'rgba(60,52,44,0.55)'; g.beginPath(); g.ellipse(x + 16, 15, 11, 12, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#e4ded2'; g.beginPath(); g.ellipse(x + 16, 14, 8, 10, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(60,52,44,0.6)'; g.fillRect(x + 30, 4, 3, 22);
    }
    g.fillStyle = 'rgba(60,52,44,0.3)'; g.fillRect(0, h - 4, w, 4);
  });
}
// incised lettering on a stucco/stone panel; opts.light = white letters on dark glass
function letteringTex_raw(text, { w = 1024, h = 128, bg = '#d2cbbd', fg = '#5c554b', font = '600 78px "Times New Roman", Georgia, serif', spacing = 10, light = false } = {}) {
  return canvasTex(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
    if ('letterSpacing' in g) g.letterSpacing = spacing + 'px';
    if (!light) { g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillText(text, w / 2 + 2, h / 2 + 3); }
    g.fillStyle = fg; g.fillText(text, w / 2, h / 2);
  }, { repeat: false });
}
// campus wayfinding sign: Berkeley blue panel with gold rule and white name
function campusSignTex_raw(name, sub) {
  return canvasTex(512, 256, (g, w, h) => {
    g.fillStyle = '#002676'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#FDB515'; g.fillRect(0, 54, w, 6);
    g.fillStyle = '#ffffff'; g.font = '600 30px "Helvetica Neue", Arial, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText('Berkeley', 24, 30);
    g.font = '700 60px "Helvetica Neue", Arial, sans-serif'; g.fillText(name, 24, 120);
    g.font = '400 30px "Helvetica Neue", Arial, sans-serif'; g.fillStyle = '#dfe6f5'; g.fillText(sub, 24, 190);
  }, { repeat: false });
}
// paneled oak doors (2 leaves) for the Physics South entrances
function oakDoorTex_raw() {
  return canvasTex(256, 512, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, w, 0); grd.addColorStop(0, '#a77a3a'); grd.addColorStop(0.5, '#c39552'); grd.addColorStop(1, '#a1743a');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    const R = rng(4);
    for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(90,55,20,${0.05 + R() * 0.08})`; g.fillRect(R() * w, 0, 1 + R() * 2, h); }
    for (const x0 of [0, w / 2]) {
      const panel = (y0, y1) => {
        g.fillStyle = 'rgba(60,35,10,0.45)'; g.fillRect(x0 + 18, y0, w / 2 - 36, 5); g.fillRect(x0 + 18, y0, 5, y1 - y0);
        g.fillStyle = 'rgba(255,230,180,0.35)'; g.fillRect(x0 + 18, y1 - 5, w / 2 - 36, 5); g.fillRect(x0 + w / 2 - 23, y0, 5, y1 - y0);
      };
      panel(24, 120); panel(150, 380); panel(410, 490);
    }
    g.fillStyle = 'rgba(40,25,8,0.8)'; g.fillRect(w / 2 - 2, 0, 4, h);
    g.fillStyle = '#c9b27a'; g.fillRect(w / 2 - 16, 300, 8, 40); g.fillRect(w / 2 + 8, 300, 8, 40);
  });
}
// concrete grille of square blocks with round holes (transoms of the Physics North west entrance)
function grilleTex_raw() {
  return canvasTex(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const n = 4, c = w / n;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      g.fillStyle = '#d8d6cf'; g.fillRect(i * c + 3, j * c + 3, c - 6, c - 6);
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(i * c + 3, j * c + c - 8, c - 6, 5);
      g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(i * c + c / 2, j * c + c / 2, c * 0.27, 0, Math.PI * 2); g.fill();
      g.globalCompositeOperation = 'source-over';
    }
  }, { repeat: true });
}
// interior atlas for lab/office windows (4 x 2 cells; the last two are unlit rooms)
function officeAtlas_raw() {
  return canvasTex(1024, 512, (g) => {
    const R = rng(23);
    for (let cy = 0; cy < 2; cy++) for (let cx = 0; cx < 4; cx++) {
      const x0 = cx * 256, y0 = cy * 256, lit = !(cy === 1 && cx >= 2);
      const warm = cx % 2 === 0;
      const wall = g.createLinearGradient(0, y0, 0, y0 + 256);
      if (lit) { wall.addColorStop(0, warm ? '#f5e7c9' : '#e8eef2'); wall.addColorStop(0.55, warm ? '#e3cc9c' : '#cfd9df'); wall.addColorStop(1, warm ? '#8d7350' : '#6d7880'); }
      else { wall.addColorStop(0, '#1c2228'); wall.addColorStop(1, '#0b0e11'); }
      g.fillStyle = wall; g.fillRect(x0, y0, 256, 256);
      if (lit) {
        g.fillStyle = 'rgba(255,255,255,0.95)';                                  // ceiling light panels
        for (let k = 0; k < 3; k++) g.fillRect(x0 + 20 + k * 80, y0 + 14, 56, 12);
        g.fillStyle = warm ? 'rgba(255,250,230,0.5)' : 'rgba(235,245,255,0.5)'; g.fillRect(x0, y0, 256, 40);
      }
      // shelves / cabinets / equipment silhouettes
      for (let k = 0; k < 5; k++) {
        const bx = x0 + R() * 220, bw = 18 + R() * 50, bh = 40 + R() * 110, by = y0 + 256 - bh - 30;
        g.fillStyle = lit ? `rgba(${60 + R() * 60},${60 + R() * 60},${70 + R() * 60},0.85)` : 'rgba(0,0,0,0.6)'; g.fillRect(bx, by, bw, bh);
      }
      g.fillStyle = lit ? 'rgba(40,40,46,0.9)' : 'rgba(0,0,0,0.8)'; g.fillRect(x0, y0 + 196, 256, 12);   // bench / desk line
      if (lit && R() > 0.3) { g.fillStyle = '#fff'; g.fillRect(x0 + 140 + R() * 40, y0 + 90, 70, 50); g.strokeStyle = '#888'; g.strokeRect(x0 + 140, y0 + 90, 70, 50); }
      if (lit) for (let k = 0; k < 2; k++) { g.fillStyle = 'rgba(30,60,90,0.9)'; g.fillRect(x0 + 30 + k * 90, y0 + 170, 34, 24); }   // monitors
    }
  });
}
// brick paving in a grid of light concrete bands (plaza west of Physics North); one tile = 3 m
function brickGridTex_raw() {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(31);
    g.fillStyle = '#8f5545'; g.fillRect(0, 0, w, h);
    const bh = 14, bw = 30;
    for (let y = 0, r = 0; y < h; y += bh, r++) for (let x = (r % 2) * bw / 2 - bw; x < w; x += bw) {
      const l = 36 + R() * 12; g.fillStyle = `hsl(${8 + R() * 10},${32 + R() * 14}%,${l}%)`; g.fillRect(x + 1, y + 1, bw - 2, bh - 2);
    }
    g.fillStyle = '#c9c4b8'; g.fillRect(0, 0, w, 26); g.fillRect(0, 0, 26, h);
    g.fillStyle = 'rgba(0,0,0,0.15)'; g.fillRect(0, 26, w, 2); g.fillRect(26, 0, 2, h);
  });
}
// concrete path with brick bands (between the buildings, ref12); one tile = 4 m across the path
function bandPathTex_raw() {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(17);
    g.fillStyle = '#a9a7a2'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(${R() > 0.5 ? 255 : 0},${R() > 0.5 ? 255 : 0},${R() > 0.5 ? 255 : 0},0.04)`; g.fillRect(R() * w, R() * h, 2, 2); }
    g.fillStyle = 'rgba(60,60,60,0.35)'; for (let y = 0; y < h; y += 64) g.fillRect(0, y, w, 2);   // saw cuts
    for (const x of [0, w - 30]) { for (let y = 0; y < h; y += 16) { g.fillStyle = `hsl(10,${35 + R() * 10}%,${36 + R() * 8}%)`; g.fillRect(x + 1, y + 1, 28, 14); } }
  });
}

// fluted column shaft, u = angle around the shaft (0 = towards the wall, 0.5 = facing out), v = height.
// Bakes the cylinder's form shading and the flute grooves so the engaged columns read even in flat shade (ref01).
function shaftTex_raw(flutes = 20) {
  return canvasTex(1024, 8, (g, w, h) => {
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w, phi = u * Math.PI * 2;
      const form = 0.6 + 0.4 * Math.pow(Math.max(0, -Math.cos(phi)), 0.6);               // brightest facing out
      const f = (u * flutes) % 1;
      const groove = f < 0.14 ? 1.04 : 0.8 + 0.16 * Math.sin(Math.PI * (f - 0.14) / 0.86) - 0.1 * Math.cos(Math.PI * (f - 0.14) / 0.86);
      const k = Math.max(0, Math.min(1.08, form * groove));
      g.fillStyle = `rgb(${Math.round(236 * k)},${Math.round(231 * k)},${Math.round(221 * k)})`;
      g.fillRect(x, 0, 1, h);
    }
  });
}
// Birge Hall eave soffit coffer: cream panel with a chain of interlocking circles (photo of the north eave at night)
function cofferTex_raw() {
  return canvasTex(512, 256, (g, w, h) => {
    g.fillStyle = '#d8cba8'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(60,50,35,0.35)'; g.fillRect(0, 0, w, 10); g.fillRect(0, h - 10, w, 10); g.fillRect(0, 0, 10, h); g.fillRect(w - 10, 0, 10, h);
    g.strokeStyle = 'rgba(95,78,48,0.75)'; g.lineWidth = 9;
    const r = h * 0.27;
    for (let i = 0; i < 4; i++) { const cx = w * (0.17 + i * 0.22); g.beginPath(); g.arc(cx, h / 2, r, 0, Math.PI * 2); g.stroke(); }
    g.lineWidth = 5; g.strokeStyle = 'rgba(95,78,48,0.5)';
    for (let i = 0; i < 3; i++) { const cx = w * (0.28 + i * 0.22); g.beginPath(); g.arc(cx, h / 2, r * 0.45, 0, Math.PI * 2); g.stroke(); }
  }, { repeat: true });
}
// Birge west balcony railing: dark iron bars with a band of oval rings (alpha cut-out), 2 m per repeat, 1 m tall
function ringRailTex_raw() {
  return canvasTex(512, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#26292a';
    g.fillRect(0, 0, w, 14); g.fillRect(0, h * 0.62, w, 8); g.fillRect(0, h - 18, w, 10);
    for (let x = 0; x < w; x += w / 4) g.fillRect(x, 0, 8, h - 8);
    g.strokeStyle = '#26292a'; g.lineWidth = 7;
    for (let i = 0; i < 8; i++) { g.beginPath(); g.ellipse(w / 16 + i * w / 8, h * 0.8, w / 16 - 6, h * 0.085, 0, 0, Math.PI * 2); g.stroke(); }
    for (let x = w / 32; x < w; x += w / 16) g.fillRect(x, 14, 4, h * 0.62 - 14);
  }, { repeat: true });
}
