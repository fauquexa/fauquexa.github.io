// Canvas textures for Haviland Hall (procedural only, no photo textures). All memoised (lib/texmemo.js): drawn once per argument list.
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';

export const stoneTex = memoTex(stoneTex_raw);
export const winTex = memoTex(winTex_raw);
export const doorTex = memoTex(doorTex_raw);
export const railTex = memoTex(railTex_raw);
export const panelTex = memoTex(panelTex_raw);
export const bandTex = memoTex(bandTex_raw);
export const nameTex = memoTex(nameTex_raw);
export const skyTex = memoTex(skyTex_raw);
export const grilleTex = memoTex(grilleTex_raw);

function canvasTex(w, h, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
const speckle = (g, w, h, R, n, a) => { for (let i = 0; i < n; i++) { const v = (R() - 0.5) * 2; g.fillStyle = v > 0 ? `rgba(255,253,245,${v * a})` : `rgba(90,80,64,${-v * a})`; g.fillRect(R() * w, R() * h, 1 + R() * 2, 1 + R() * 2); } };

// Cream cement plaster / cast stone. One tile = 2 x 2 m. rust = the rusticated basement: a deep joint every 0.5 m (v), staggered
// vertical joints every 1 m.
function stoneTex_raw(rust = false, seed = 3) {
  return canvasTex(256, 256, (g, w, h) => {
    const R = rng(seed);
    g.fillStyle = '#efe9da'; g.fillRect(0, 0, w, h);
    speckle(g, w, h, R, 4200, 0.08);
    for (let i = 0; i < 12; i++) {
      const x = R() * w, grd = g.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, 'rgba(110,98,78,0)'); grd.addColorStop(0.3 + R() * 0.4, 'rgba(110,98,78,0.06)'); grd.addColorStop(1, 'rgba(110,98,78,0)');
      g.fillStyle = grd; g.fillRect(x, 0, 2 + R() * 7, h);
    }
    if (rust) {
      for (let r = 0; r < 4; r++) {
        const y = r * h / 4; g.fillStyle = 'rgba(80,70,56,0.45)'; g.fillRect(0, y, w, 4); g.fillStyle = 'rgba(255,255,250,0.35)'; g.fillRect(0, y + 4, w, 2);
        for (let k = 0; k < 2; k++) { const x = (k + (r % 2) * 0.5) * w / 2; g.fillStyle = 'rgba(80,70,56,0.35)'; g.fillRect(x, y, 3, h / 4); }
      }
    } else {
      g.strokeStyle = 'rgba(120,108,88,0.10)'; g.lineWidth = 1;
      for (let r = 0; r < 4; r++) { g.beginPath(); g.moveTo(0, r * h / 4 + 0.5); g.lineTo(w, r * h / 4 + 0.5); g.stroke(); }
    }
  });
}

// Window atlas: n windows side by side (one tile in u each), a white-painted double-hung sash window, six over six
// (photos: three lites across, two rows per sash). lit = the emissive map (warm rooms, some dark). Some sashes pulled down.
function winTex_raw({ n = 4, lit = false, seed = 1, rows = 2 } = {}) {
  const tw = 128, th = 224;
  return canvasTex(tw * n, th, (g, w, h) => {
    const R = rng(seed + (lit ? 101 : 0));
    for (let i = 0; i < n; i++) {
      const x0 = i * tw;
      if (!lit) {
        const grd = g.createLinearGradient(x0, 0, x0 + tw * 0.6, h); grd.addColorStop(0, '#6d7f88'); grd.addColorStop(0.5, '#3a4850'); grd.addColorStop(1, '#20282d');
        g.fillStyle = grd; g.fillRect(x0, 0, tw, h);
        g.fillStyle = 'rgba(215,228,238,0.14)'; g.beginPath(); g.moveTo(x0, h * 0.7); g.lineTo(x0 + tw, h * 0.12); g.lineTo(x0 + tw, h * 0.3); g.lineTo(x0, h * 0.9); g.fill();
        if (R() < 0.55) { g.fillStyle = `rgba(226,218,200,${0.6 + R() * 0.3})`; g.fillRect(x0, 0, tw, h * (0.15 + R() * 0.45)); }   // blinds
        if (R() < 0.25) { g.fillStyle = 'rgba(160,150,130,0.5)'; g.fillRect(x0 + 8, 6, tw - 16, h * 0.4); }
      } else {
        g.fillStyle = '#000'; g.fillRect(x0, 0, tw, h);
        if (R() < 0.7) {
          const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, R() < 0.35 ? '#eef3ff' : '#fff0cc'); grd.addColorStop(1, '#d8a25c');
          g.fillStyle = grd; g.fillRect(x0, 0, tw, h);
          if (R() < 0.4) { g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(x0, 0, tw, h * (0.2 + R() * 0.4)); }
        }
      }
      g.fillStyle = lit ? '#000' : '#ece8de';                                  // sash bars: frame, meeting rail, muntins
      g.fillRect(x0, 0, tw, 8); g.fillRect(x0, h - 9, tw, 9); g.fillRect(x0, 0, 8, h); g.fillRect(x0 + tw - 8, 0, 8, h);
      g.fillRect(x0, h / 2 - 5, tw, 10);
      for (let k = 1; k < 3; k++) g.fillRect(x0 + k * tw / 3 - 2, 0, 4, h);
      for (let s = 0; s < 2; s++) for (let k = 1; k < rows; k++) g.fillRect(x0, s * h / 2 + k * h / 2 / rows - 2, tw, 4);
    }
  }, { repeat: false });
}

// The west door: tall dark-stained oak, a gridded transom of small lites over a pair of round-headed glazed leaves (photos 000/001).
function doorTex_raw(lit = false) {
  return canvasTex(160, 384, (g, w, h) => {
    g.fillStyle = lit ? '#000' : '#5a3518'; g.fillRect(0, 0, w, h);
    const glassC = lit ? '#ffdca0' : '#22282b';
    const grid = (x0, y0, x1, y1, nx, ny) => {
      g.fillStyle = glassC; g.fillRect(x0, y0, x1 - x0, y1 - y0);
      g.fillStyle = lit ? '#000' : '#6b4120';
      for (let i = 1; i < nx; i++) g.fillRect(x0 + (x1 - x0) * i / nx - 2, y0, 4, y1 - y0);
      for (let j = 1; j < ny; j++) g.fillRect(x0, y0 + (y1 - y0) * j / ny - 2, x1 - x0, 4);
    };
    grid(12, 10, w - 12, h * 0.5, 4, 5);                                         // the transom
    g.fillStyle = lit ? '#000' : '#4a2a12'; g.fillRect(0, h * 0.5, w, 14);
    g.save(); g.beginPath(); g.moveTo(14, h - 70); g.lineTo(14, h * 0.62); g.arc(w / 2, h * 0.62, w / 2 - 14, Math.PI, 0); g.lineTo(w - 14, h - 70); g.closePath(); g.clip();
    grid(14, h * 0.5, w - 14, h - 70, 4, 4); g.restore();
    g.fillStyle = lit ? '#000' : '#3b210d'; g.fillRect(w / 2 - 3, h * 0.55, 6, h * 0.45);
    if (!lit) { g.fillStyle = '#b89a60'; g.fillRect(w / 2 - 12, h * 0.78, 5, 18); g.fillRect(w / 2 + 7, h * 0.78, 5, 18); }
  }, { repeat: false });
}

// Railings (alpha). kind 'balcony': the portico's cast-iron balcony front (scrolls, a roundel in the middle; one tile = the whole
// front); 'hand': a plain pipe handrail on posts (one tile = 1.5 m).
function railTex_raw(kind = 'balcony') {
  if (kind === 'hand') return canvasTex(192, 96, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.fillStyle = '#2b2d2c'; g.fillRect(0, 0, w, 7); g.fillRect(0, h * 0.5, w, 4); g.fillRect(0, 0, 7, h);
  });
  return canvasTex(512, 96, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = '#3b4a44'; g.fillStyle = '#3b4a44'; g.lineWidth = 5;
    g.fillRect(0, 0, w, 9); g.fillRect(0, h - 9, w, 9); g.fillRect(0, 0, 8, h); g.fillRect(w - 8, 0, 8, h);
    const cx = w / 2, cy = h / 2;
    g.lineWidth = 6; g.beginPath(); g.arc(cx, cy, 30, 0, 6.283); g.stroke(); g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, 18, 0, 6.283); g.stroke();
    g.lineWidth = 4;
    for (let k = 0; k < 6; k++) {                                                // scrolls either side
      for (const sg of [-1, 1]) {
        const x = cx + sg * (52 + k * 34);
        g.beginPath(); g.arc(x, cy - 12, 13, 0, 6.283); g.stroke(); g.beginPath(); g.arc(x + sg * 14, cy + 14, 13, 0, 6.283); g.stroke();
        g.beginPath(); g.moveTo(x - 17, 9); g.lineTo(x - 17, h - 9); g.stroke();
      }
    }
  }, { repeat: false });
}

// Attic panel between the third-floor windows: a carved garland / cartouche in low relief (photos: a swag under a scroll). One tile = the panel.
function panelTex_raw() {
  return canvasTex(192, 128, (g, w, h) => {
    g.fillStyle = '#e9e3d4'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(150,138,116,0.9)'; g.lineWidth = 5; g.strokeRect(8, 8, w - 16, h - 16);
    g.strokeStyle = 'rgba(255,255,250,0.8)'; g.lineWidth = 2; g.strokeRect(12, 12, w - 24, h - 24);
    const sh = (f) => { g.strokeStyle = 'rgba(120,106,84,0.85)'; g.lineWidth = 7; f(); g.strokeStyle = 'rgba(250,247,238,0.95)'; g.lineWidth = 3; g.save(); g.translate(-2, -2); f(); g.restore(); };
    sh(() => { g.beginPath(); g.moveTo(30, 44); g.quadraticCurveTo(w / 2, 108, w - 30, 44); g.stroke(); });                       // the swag
    sh(() => { g.beginPath(); g.arc(w / 2, 52, 22, 0, 6.283); g.stroke(); });                                                    // cartouche
    sh(() => { g.beginPath(); g.arc(44, 40, 12, 0, 6.283); g.stroke(); g.beginPath(); g.arc(w - 44, 40, 12, 0, 6.283); g.stroke(); });
    sh(() => { g.beginPath(); g.moveTo(30, 44); g.lineTo(26, 90); g.moveTo(w - 30, 44); g.lineTo(w - 26, 90); g.stroke(); });
  }, { repeat: false });
}

// The incised ornament strips that frame the centre section from the basement to the cornice: a stack of square guilloche
// medallions in a frame. One tile = 1 m wide x 2 m high.
function bandTex_raw() {
  return canvasTex(96, 96, (g, w, h) => {
    g.fillStyle = '#e4ded1'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(120,108,90,0.8)'; g.lineWidth = 3;
    g.strokeRect(6, 2, w - 12, h - 4);
    for (let k = 0; k < 3; k++) { const y = (k + 0.5) * h / 3; g.beginPath(); g.arc(w / 2, y, 11, 0, 6.283); g.stroke(); g.beginPath(); g.moveTo(14, y - 14); g.lineTo(w - 14, y + 14); g.moveTo(w - 14, y - 14); g.lineTo(14, y + 14); g.stroke(); }
    g.fillStyle = 'rgba(255,255,250,0.45)'; g.fillRect(0, 0, 3, h);
  });
}

// "HAVILAND HALL" cut in the lintel over the west door.
function nameTex_raw() {
  return canvasTex(512, 64, (g, w, h) => {
    g.fillStyle = '#e6dfcf'; g.fillRect(0, 0, w, h);
    g.font = 'bold 40px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = 'rgba(255,255,250,0.9)'; g.fillText('HAVILAND  HALL', w / 2 + 1, h / 2 + 2);
    g.fillStyle = '#6f6656'; g.fillText('HAVILAND  HALL', w / 2, h / 2);
  }, { repeat: false });
}

// The reading-room skylight: wired glass in a steel grid. One tile = 2 x 2 m. lit: glowing from the room below.
function skyTex_raw(lit = false) {
  return canvasTex(128, 128, (g, w, h) => {
    if (lit) { g.fillStyle = '#ffe2a8'; g.fillRect(0, 0, w, h); }
    else { const grd = g.createLinearGradient(0, 0, w, h); grd.addColorStop(0, '#c9d6d8'); grd.addColorStop(1, '#93a6aa'); g.fillStyle = grd; g.fillRect(0, 0, w, h); }
    g.fillStyle = lit ? '#000' : '#5f6b6c';
    for (let k = 0; k < 4; k++) { g.fillRect(k * w / 4, 0, 4, h); }
    g.fillRect(0, 0, w, 3); g.fillRect(0, h / 2, w, 2);
  });
}

// Basement window grilles (alpha): square iron bars.
function grilleTex_raw() {
  return canvasTex(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.fillStyle = '#2a2b29';
    for (let k = 0; k <= 6; k++) g.fillRect(k * (w - 6) / 6, 0, 6, h);
    g.fillRect(0, 0, w, 6); g.fillRect(0, h - 6, w, 6); g.fillRect(0, h / 2 - 3, w, 6);
  });
}
