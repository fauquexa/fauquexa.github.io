// Canvas textures for Stephens Hall (no photo textures): steel casement sashes, doors, the nameplate over the passage.
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';
// memoised per distinct argument list; callers get clones that share the drawn canvas (see lib/texmemo.js)
export const casementTex = memoTex(casementTex_raw);
export const doorTex = memoTex(doorTex_raw);
export const nameTex = memoTex(nameTex_raw);
export const louvreTex = memoTex(louvreTex_raw);
export const stuccoTex = memoTex(stuccoTex_raw);
export const gothicTex = memoTex(gothicTex_raw);

function canvasTex(w, h, draw, { srgb = true, repeat = false } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; t.needsUpdate = true; return t;
}

// A group of `cols` steel casements, UV 0..1 over the opening. Sage-grey painted frames (as in the photographs), 3 lights wide
// per casement and 4-5 high, a transom bar at 0.72 of the height. lit = warm interior at night.
function casementTex_raw({ cols = 2, lit = false, seed = 1 } = {}) {
  const W = 128 * cols, H = 256;
  return canvasTex(W, H, (g, w, h) => {
    const R = rng(seed * 7 + cols);
    const grd = g.createLinearGradient(0, 0, 0, h);
    if (lit) { grd.addColorStop(0, '#ffe9b4'); grd.addColorStop(1, '#e3a85a'); }
    else { grd.addColorStop(0, '#7f93a1'); grd.addColorStop(0.55, '#3b4953'); grd.addColorStop(1, '#262f35'); }
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    if (!lit) {
      g.fillStyle = 'rgba(205,222,235,0.18)'; g.beginPath(); g.moveTo(0, h * 0.15); g.lineTo(w, 0); g.lineTo(w, h * 0.32); g.lineTo(0, h * 0.58); g.fill();
      for (let c = 0; c < cols; c++) {                                                  // venetian blinds half drawn in some sashes
        const blind = R() < 0.5 ? 0.12 + R() * 0.5 : 0;
        if (blind) { g.fillStyle = 'rgba(218,212,196,0.8)'; g.fillRect(c * w / cols, 0, w / cols, h * blind); g.fillStyle = 'rgba(120,112,100,0.45)'; for (let y = 0; y < h * blind; y += 6) g.fillRect(c * w / cols, y, w / cols, 1.5); }
      }
    } else { g.fillStyle = 'rgba(95,58,22,0.35)'; g.fillRect(0, h * 0.64, w, h * 0.36); }
    const fr = lit ? '#4a3b2a' : '#8c9a8d', dk = lit ? '#2e2216' : '#5f6c61';
    const sw = w / cols, f = 7;
    g.fillStyle = fr;
    g.fillRect(0, 0, w, f); g.fillRect(0, h - f, w, f);                                // head and sill rails
    for (let c = 0; c <= cols; c++) g.fillRect(Math.min(c * sw, w - f), 0, f, h);        // jambs and mullions
    g.fillRect(0, h * 0.28 - 4, w, 8);                                                   // transom bar
    g.fillStyle = dk;
    for (let c = 0; c < cols; c++) {                                                     // astragals: 3 lights wide, 3 over 4 high
      const x0 = c * sw;
      for (let i = 1; i < 3; i++) g.fillRect(x0 + i * sw / 3 - 1.5, 0, 3, h);
      for (let j = 1; j < 3; j++) g.fillRect(x0, h * 0.28 * j / 3 - 1.5, sw, 3);
      for (let j = 1; j < 4; j++) g.fillRect(x0, h * 0.28 + (h * 0.72) * j / 4 - 1.5, sw, 3);
    }
  });
}

// pair of glazed doors with a transom, dark green-grey painted wood
function doorTex_raw({ lit = false } = {}) {
  return canvasTex(256, 384, (g, w, h) => {
    g.fillStyle = '#3d4a44'; g.fillRect(0, 0, w, h);
    const gl = g.createLinearGradient(0, 0, 0, h * 0.5);
    if (lit) { gl.addColorStop(0, '#ffe9b4'); gl.addColorStop(1, '#e3a85a'); } else { gl.addColorStop(0, '#8fa1ad'); gl.addColorStop(1, '#2f3b43'); }
    g.fillStyle = gl; g.fillRect(14, 14, w - 28, h * 0.2 - 14);                           // transom light
    for (const x0 of [10, w / 2 + 4]) {
      g.fillStyle = '#566a60'; g.fillRect(x0, h * 0.24, w / 2 - 14, h * 0.74);
      g.fillStyle = '#34423b'; g.fillRect(x0 + 8, h * 0.62, w / 2 - 30, h * 0.32);      // kick panel
      g.fillStyle = gl; g.fillRect(x0 + 10, h * 0.28, w / 2 - 34, h * 0.31);             // glazed upper part
      g.fillStyle = '#2c3832'; g.fillRect(x0 + 10, h * 0.28 + h * 0.155 - 1.5, w / 2 - 34, 3);
      g.fillStyle = '#c8a24a'; g.fillRect(x0 + (x0 < w / 2 ? w / 2 - 26 : 8), h * 0.62, 5, 18);
    }
    g.fillStyle = '#2c3832'; g.fillRect(w / 2 - 2, 0, 4, h);
  });
}

// "STEPHENS HALL" cut into the stone band over the passage arch
function nameTex_raw() {
  return canvasTex(1024, 128, (g, w, h) => {
    g.fillStyle = '#cdbd97'; g.fillRect(0, 0, w, h);
    const R = rng(23); for (let i = 0; i < 2400; i++) { g.fillStyle = `rgba(${90 + R() * 60},${80 + R() * 50},60,0.05)`; g.fillRect(R() * w, R() * h, 3, 3); }
    g.font = '700 70px Georgia, "Times New Roman", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = 'rgba(255,248,225,0.75)'; g.fillText('STEPHENS HALL', w / 2 + 2, h / 2 + 4);
    g.fillStyle = '#6f6246'; g.fillText('STEPHENS HALL', w / 2, h / 2 + 2);
  });
}

// roof penthouse / louvre panel (mechanical boxes on the roofs)
function louvreTex_raw() {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#7d8479'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#5b6258'; for (let y = 6; y < h; y += 8) g.fillRect(0, y, w, 4);
  }, { repeat: true });
}

// Smooth cream cement stucco (repainted 2022-23): a 6 m tile of faint trowel mottling and soft rain streaks under the sills.
function stuccoTex_raw({ tone = 0 } = {}) {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(77 + tone);
    g.fillStyle = tone ? '#d9c59c' : '#e4d2a8'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { const r = 6 + R() * 30, x = R() * w, y = R() * h, a = 0.025 + R() * 0.03; g.fillStyle = R() < 0.5 ? `rgba(255,252,240,${a})` : `rgba(160,145,115,${a * 0.7})`; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
    for (let i = 0; i < 14; i++) { const x = R() * w, y = R() * h, l = 60 + R() * 200, sw = 3 + R() * 10; const gr = g.createLinearGradient(0, y, 0, y + l); gr.addColorStop(0, 'rgba(120,108,85,0.10)'); gr.addColorStop(1, 'rgba(120,108,85,0)'); g.fillStyle = gr; g.fillRect(x, y, sw, l); }
    for (let i = 0; i < 6000; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '90,80,60' : '255,255,245'},0.05)`; g.fillRect(R() * w, R() * h, 2, 2); }
  }, { repeat: true });
}

// Tudor-Gothic mullioned window of the tower oriels: `cols` lights by `tiers` tiers, each light with a four-centred head,
// painted steel glazing bars in small panes, sage frames. UV 0..1 over the opening.
function gothicTex_raw({ cols = 3, tiers = 3, lit = false } = {}) {
  const W = 96 * cols, H = 200 * tiers;
  return canvasTex(W, H, (g, w, h) => {
    g.fillStyle = '#e6dcc3'; g.fillRect(0, 0, w, h);                                    // stone mullions and transoms
    const lw = w / cols, th = h / tiers, m = 7;
    for (let t = 0; t < tiers; t++) for (let c = 0; c < cols; c++) {
      const x0 = c * lw + m, x1 = (c + 1) * lw - m, y0 = t * th + m, y1 = (t + 1) * th - m, r = (x1 - x0) / 2;
      const grd = g.createLinearGradient(0, y0, 0, y1);
      if (lit) { grd.addColorStop(0, '#ffe7ae'); grd.addColorStop(1, '#dc9e55'); } else { grd.addColorStop(0, '#8b9eab'); grd.addColorStop(0.5, '#3f4d57'); grd.addColorStop(1, '#2a333a'); }
      g.fillStyle = grd; g.beginPath(); g.moveTo(x0, y1); g.lineTo(x0, y0 + r * 0.55); g.quadraticCurveTo(x0, y0, x0 + r, y0); g.quadraticCurveTo(x1, y0, x1, y0 + r * 0.55); g.lineTo(x1, y1); g.closePath(); g.fill();
      g.strokeStyle = lit ? '#4a3b2a' : '#8c9a8d'; g.lineWidth = 2.5;                    // glazing bars: 3 panes across, 5 high
      for (let i = 1; i < 3; i++) { g.beginPath(); g.moveTo(x0 + (x1 - x0) * i / 3, y0 + r * 0.3); g.lineTo(x0 + (x1 - x0) * i / 3, y1); g.stroke(); }
      for (let j = 1; j < 5; j++) { const y = y0 + r * 0.5 + (y1 - y0 - r * 0.5) * j / 5; g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke(); }
      if (!lit) { g.fillStyle = 'rgba(210,225,236,0.16)'; g.fillRect(x0, y0 + (y1 - y0) * 0.1, x1 - x0, (y1 - y0) * 0.25); }
    }
  });
}
