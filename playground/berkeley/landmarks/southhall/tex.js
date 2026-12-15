// Canvas textures for South Hall (procedural only, no photo textures). Pass 2 (opus): colours sampled from the reference photos
// (opus/refs): red-brown common brick with pale mortar, warm grey-beige painted cast iron / stone trim, rock-faced grey granite,
// blue-grey slate with lighter bands, pale standing-seam metal on the roof tops, black cast-iron cresting.
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';
export const brickTex = memoTex(brickTex_raw);
export const graniteTex = memoTex(graniteTex_raw);
export const slateTex = memoTex(slateTex_raw);
export const metalTex = memoTex(metalTex_raw);
export const crestTex = memoTex(crestTex_raw);
export const sashTex = memoTex(sashTex_raw);
export const doorTex = memoTex(doorTex_raw);
export const panelTex = memoTex(panelTex_raw);
export const reliefTex = memoTex(reliefTex_raw);
export const pilasterTex = memoTex(pilasterTex_raw);
export const friezeTex = memoTex(friezeTex_raw);
export const stoneTex = memoTex(stoneTex_raw);
export const nameplateTex = memoTex(nameplateTex_raw);

function canvasTex(w, h, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; t.needsUpdate = true; return t;
}

// red-brown common brick in running bond, pale grey mortar; 1024 px = 2 m (course 0.075 m, brick 0.215 m)
function brickTex_raw() {
  return canvasTex(1024, 1024, (g, w, h) => {
    const R = rng(1873);
    g.fillStyle = '#b9aea2'; g.fillRect(0, 0, w, h);
    const ch = 1024 / 26.67, bw = 1024 * 0.215 / 2;
    for (let r = 0, y = 0; y < h - 1; r++, y += ch) {
      const off = (r % 2) * bw / 2;
      for (let x = -bw; x < w + bw; x += bw + 4) {
        const k = R(), hue = 3 + R() * 12, sat = 26 + R() * 12, lit = 39 + k * 13;
        g.fillStyle = `hsl(${hue},${sat}%,${lit}%)`;
        g.fillRect(x + off, y + 3, bw, ch - 5);
        if (R() < 0.1) { g.fillStyle = 'rgba(30,10,5,0.3)'; g.fillRect(x + off, y + 3, bw, ch - 5); }
        if (R() < 0.08) { g.fillStyle = 'rgba(255,215,190,0.14)'; g.fillRect(x + off, y + 3, bw, ch - 5); }
      }
    }
  });
}

// rock-faced grey granite ashlar of the basement, drafted margins; 1024 px = 4 m, courses 0.5 m
function graniteTex_raw() {
  return canvasTex(1024, 1024, (g, w, h) => {
    const R = rng(77); g.fillStyle = '#4a4b4a'; g.fillRect(0, 0, w, h);
    const ch = 128;
    for (let r = 0; r < 8; r++) {
      let x = -R() * 160; const y = r * ch;
      while (x < w) {
        const bw = 170 + R() * 200, lit = 40 + R() * 12;
        g.fillStyle = `hsl(${30 + R() * 25},${3 + R() * 4}%,${lit}%)`;
        g.fillRect(x + 4, y + 4, bw - 8, ch - 8);
        g.fillStyle = `hsl(35,4%,${lit + 6}%)`;                                  // drafted margin
        g.fillRect(x + 4, y + 4, bw - 8, 7); g.fillRect(x + 4, y + 4, 7, ch - 8);
        for (let i = 0; i < 130; i++) {                                          // rock face: bumps lit from above
          const px = x + 14 + R() * (bw - 28), py = y + 14 + R() * (ch - 28), s = 4 + R() * 12;
          g.fillStyle = 'rgba(255,255,250,0.13)'; g.fillRect(px, py, s, s * 0.5);
          g.fillStyle = 'rgba(0,0,0,0.16)'; g.fillRect(px, py + s * 0.5, s, s * 0.45);
        }
        x += bw;
      }
    }
  });
}

// blue-grey slate in 0.2 m courses, with bands of paler grey-green slates (polychrome mansard); 512 px = 2 m
function slateTex_raw() {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(5); g.fillStyle = '#3c434b'; g.fillRect(0, 0, w, h);
    const ch = 512 * 0.2 / 2, cw = 512 * 0.22 / 2;
    for (let r = 0, y = 0; y < h; r++, y += ch) {
      const band = (r % 5) === 1 || (r % 5) === 2;
      for (let x = -cw; x < w + cw; x += cw) {
        const xx = x + (r % 2) * cw / 2;
        g.fillStyle = band ? `hsl(${70 + R() * 40},${4 + R() * 5}%,${60 + R() * 7}%)` : (R() < 0.025 ? `hsl(${20 + R() * 15},${25 + R() * 15}%,${45 + R() * 8}%)` : `hsl(${205 + R() * 20},${8 + R() * 6}%,${50 + R() * 10}%)`);
        g.fillRect(xx + 1, y + 1, cw - 2, ch - 2);
        if (band) { g.fillStyle = 'rgba(0,0,0,0.16)'; g.beginPath(); g.arc(xx + cw / 2, y + ch - 2, cw / 2 - 1, 0, Math.PI); g.fill(); }
        g.fillStyle = 'rgba(0,0,0,0.33)'; g.fillRect(xx, y + ch - 3, cw, 3);
      }
    }
  });
}

// pale standing-seam metal roof, seams 0.45 m; 256 px = 1.8 m
function metalTex_raw() {
  return canvasTex(256, 256, (g, w, h) => {
    const R = rng(9); g.fillStyle = '#c9cbc8'; g.fillRect(0, 0, w, h);
    const p = 256 / 4;
    for (let i = 0; i < 4; i++) {
      g.fillStyle = `rgba(${R() < 0.5 ? '255,255,255' : '0,0,0'},${0.03 + R() * 0.04})`; g.fillRect(i * p, 0, p, h);
      g.fillStyle = 'rgba(80,82,80,0.55)'; g.fillRect(i * p, 0, 3, h); g.fillStyle = 'rgba(255,255,255,0.45)'; g.fillRect(i * p + 3, 0, 2, h);
    }
    for (let i = 0; i < 80; i++) { g.fillStyle = `rgba(90,80,60,${R() * 0.06})`; g.fillRect(R() * w, R() * h, 2 + R() * 30, 2 + R() * 10); }
  });
}

// cast-iron roof cresting (alpha cut-out), 1 tile = 1.6 m wide x 1 m tall: rails, rings in a diamond lattice, spear finials
function crestTex_raw() {
  return canvasTex(512, 320, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.strokeStyle = '#151718'; g.fillStyle = '#151718'; g.lineCap = 'round';
    g.fillRect(0, h - 28, w, 22); g.fillRect(0, h - 122, w, 12); g.fillRect(0, 116, w, 12);
    const P = 128;
    for (let x = 0; x < w; x += P) {
      g.lineWidth = 13;
      g.beginPath(); g.moveTo(x, h - 116); g.lineTo(x + P / 2, 124); g.lineTo(x + P, h - 116); g.stroke();
      g.beginPath(); g.moveTo(x, 124); g.lineTo(x + P / 2, h - 116); g.lineTo(x + P, 124); g.stroke();
      g.lineWidth = 12; g.beginPath(); g.arc(x + P / 2, (h - 116 + 124) / 2 + 2, 26, 0, 7); g.stroke();
      g.beginPath(); g.arc(x, (h - 116 + 124) / 2 + 2, 17, 0, 7); g.stroke();
      g.lineWidth = 10; for (const xx of [x, x + P / 2]) { g.beginPath(); g.moveTo(xx, h - 10); g.lineTo(xx, xx === x ? 40 : 78); g.stroke(); }
      for (const [xx, top] of [[x, 10], [x + P / 2, 50]]) { g.beginPath(); g.moveTo(xx, top); g.lineTo(xx - 11, top + 30); g.lineTo(xx, top + 22); g.lineTo(xx + 11, top + 30); g.closePath(); g.fill(); }
      g.beginPath(); g.arc(x + P / 2, h - 60, 9, 0, 7); g.fill();
      g.beginPath(); g.arc(x + P / 4, h - 60, 6, 0, 7); g.fill(); g.beginPath(); g.arc(x + 3 * P / 4, h - 60, 6, 0, 7); g.fill();
    }
  }, {});
}

// tall arched double-hung window (UV 0..1 over the opening's bounding box): dark brown frames, 2 x 2 sashes of 2 lights,
// a semicircular fanlight; day glass reflects the sky (some blinds drawn), lit = warm interior
function sashTex_raw({ lit = false, seed = 3, cols = 2, aspect = 2.8, flat = false } = {}) {
  return canvasTex(256, Math.round(256 * aspect), (g, w, h) => {
    const R = rng(seed), arch = flat ? 0 : w * 0.5;
    const grd = g.createLinearGradient(0, 0, 0, h);
    if (lit) { grd.addColorStop(0, '#ffe9b5'); grd.addColorStop(1, '#e6a95e'); }
    else { grd.addColorStop(0, '#9fb0c0'); grd.addColorStop(0.45, '#56636d'); grd.addColorStop(1, '#353d44'); }
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    if (!lit) {
      g.fillStyle = 'rgba(215,228,240,0.18)'; g.beginPath(); g.moveTo(0, h * 0.25); g.lineTo(w, h * 0.05); g.lineTo(w, h * 0.32); g.lineTo(0, h * 0.55); g.fill();
      const blind = R() < 0.8 ? 0.2 + R() * 0.55 : 0;
      if (blind) { g.fillStyle = 'rgba(222,216,200,0.85)'; g.fillRect(0, arch, w, (h - arch) * blind); g.fillStyle = 'rgba(120,112,100,0.45)'; for (let y = arch; y < arch + (h - arch) * blind; y += 7) g.fillRect(0, y, w, 1.5); }
    } else { g.fillStyle = 'rgba(110,70,30,0.3)'; g.fillRect(0, h * 0.66, w, h * 0.34); if (R() < 0.5) { g.fillStyle = 'rgba(255,248,225,0.7)'; g.fillRect(0, arch, w, (h - arch) * (0.2 + R() * 0.3)); } }
    g.fillStyle = lit ? '#3a2818' : '#3a2f27';
    const f = 13;
    g.fillRect(0, 0, f, h); g.fillRect(w - f, 0, f, h); g.fillRect(0, h - 16, w, 16);
    if (!flat) { g.lineWidth = f; g.strokeStyle = g.fillStyle; g.beginPath(); g.arc(w / 2, arch, arch - f / 2, Math.PI, 0); g.stroke(); g.fillRect(0, arch - 5, w, 10); g.fillRect(w / 2 - 3, 0, 6, arch); }
    else g.fillRect(0, 0, w, f);
    for (let i = 1; i < cols; i++) g.fillRect(i * w / cols - 4, arch, 8, h - arch);
    const body = h - arch;
    g.fillRect(0, arch + body * 0.5 - 6, w, 12);                                  // meeting rail
    for (const t of [0.25, 0.75]) g.fillRect(0, arch + body * t - 2.5, w, 5);     // glazing bars
  }, { repeat: false });
}

// double door with arched fanlight (porch), dark red-brown wood; UV over the opening's bounding box
function doorTex_raw({ red = true } = {}) {
  return canvasTex(256, 448, (g, w, h) => {
    g.fillStyle = '#2a221d'; g.fillRect(0, 0, w, h);
    const arch = w / 2;
    const gl = g.createLinearGradient(0, 0, 0, arch); gl.addColorStop(0, '#8c9cab'); gl.addColorStop(1, '#3d4852');
    g.fillStyle = gl; g.beginPath(); g.moveTo(10, arch); g.arc(w / 2, arch, arch - 10, Math.PI, 0); g.closePath(); g.fill();
    g.strokeStyle = '#2b1f18'; g.lineWidth = 7; for (const a of [0.2, 0.4, 0.6, 0.8]) { g.beginPath(); g.moveTo(w / 2, arch); g.lineTo(w / 2 + Math.cos(Math.PI * (1 - a)) * (arch - 8), arch - Math.sin(Math.PI * (1 - a)) * (arch - 8)); g.stroke(); }
    g.fillStyle = '#2b1f18'; g.fillRect(0, arch - 6, w, 12);
    for (const x0 of [8, w / 2 + 3]) {
      g.fillStyle = red ? '#8a3424' : '#4b3a2c'; g.fillRect(x0, arch + 8, w / 2 - 11, h - arch - 8);
      g.fillStyle = red ? '#6a2418' : '#3a2c20'; g.fillRect(x0 + 10, arch + 18, w / 2 - 31, (h - arch) * 0.45); g.fillRect(x0 + 10, arch + (h - arch) * 0.56, w / 2 - 31, (h - arch) * 0.38);
      g.fillStyle = '#9fb0b8'; g.fillRect(x0 + 18, arch + 26, w / 2 - 47, (h - arch) * 0.4);
      g.fillStyle = '#d2a33a'; g.fillRect(x0 + (x0 < w / 2 ? w / 2 - 22 : 6), h * 0.7, 5, 14);
    }
  }, { repeat: false });
}

// sunk panel with a moulded edge (sill panels, stair walls), 1 tile = 1 panel
function panelTex_raw() {
  return canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = '#b5ab99'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#9c9180'; g.fillRect(14, 12, w - 28, h - 24);
    g.strokeStyle = '#ded5c4'; g.lineWidth = 4; g.strokeRect(11, 9, w - 22, h - 18);
    g.strokeStyle = '#857a69'; g.lineWidth = 3; g.strokeRect(20, 18, w - 40, h - 36);
    const R = rng(4); for (let i = 0; i < 300; i++) { g.fillStyle = R() < 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)'; g.fillRect(R() * w, R() * h, 2, 2); }
  }, {});
}

// the cast-iron relief panels of the end walls (native fruits and grains, sand-painted): a sunk panel with a tall sheaf
function reliefTex_raw() {
  return canvasTex(128, 320, (g, w, h) => {
    g.fillStyle = '#a89d8a'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#7a705f'; g.fillRect(10, 10, w - 20, h - 20);
    g.strokeStyle = '#c9bfae'; g.lineWidth = 3; g.strokeRect(7, 7, w - 14, h - 14);
    g.strokeStyle = '#6f6555'; g.lineWidth = 2; g.strokeRect(14, 14, w - 28, h - 28);
    const cx = w / 2;
    g.strokeStyle = '#bdb3a1'; g.lineWidth = 4;                                     // stalk and leaves, lit edge
    g.beginPath(); g.moveTo(cx, h - 34); g.lineTo(cx, 60); g.stroke();
    for (let k = 0; k < 7; k++) { const y = h - 60 - k * 30, s = k % 2 ? 1 : -1; g.beginPath(); g.moveTo(cx, y); g.quadraticCurveTo(cx + s * 26, y - 6, cx + s * 34, y - 30); g.stroke(); }
    g.fillStyle = '#c4baa8'; for (let k = 0; k < 9; k++) { g.beginPath(); g.ellipse(cx + (k % 3 - 1) * 12, 40 + Math.floor(k / 3) * 16, 6, 9, 0, 0, 7); g.fill(); }
    g.strokeStyle = 'rgba(60,52,40,0.5)'; g.lineWidth = 2; g.beginPath(); g.moveTo(cx + 3, h - 34); g.lineTo(cx + 3, 60); g.stroke();
    g.fillStyle = '#d6cdbd'; g.fillRect(cx - 18, h - 40, 36, 10);
  }, { repeat: false });
}

// fluted cast-iron pilaster (painted stone colour): two fluted strips in a frame; 1 tile = the pilaster width x 1 m
function pilasterTex_raw() {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#b3a895'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#6f6656'; g.fillRect(9, 0, w - 18, h);
    for (const x0 of [14, w / 2 + 3]) {
      g.fillStyle = '#b8ad9a'; g.fillRect(x0, 0, w / 2 - 17, h);
      for (let k = 0; k < 3; k++) { const x = x0 + 5 + k * ((w / 2 - 28) / 2); g.fillStyle = '#5f5748'; g.fillRect(x, 0, 6, h); g.fillStyle = '#d6ccba'; g.fillRect(x + 6, 0, 2, h); }
    }
    g.fillStyle = '#cbc0ad'; g.fillRect(0, 0, 5, h); g.fillRect(w - 5, 0, 5, h);
  });
}

// frieze under the cornice: small sunk panels between the bracket pairs; 1 tile = 0.75 m x 0.75 m
function friezeTex_raw() {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#b0a592'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#857a67'; g.fillRect(30, 34, w - 60, h - 64);
    g.strokeStyle = '#ddd4c4'; g.lineWidth = 3; g.strokeRect(27, 31, w - 54, h - 58);
    g.fillStyle = '#d2c8b6'; g.fillRect(w / 2 - 8, h / 2 - 6, 16, 12);
    g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(0, h - 10, w, 10);
  });
}

// weathered painted trim (warm grey-beige), 512 px = 2 m
function stoneTex_raw() {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(21); g.fillStyle = '#d2cabb'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { const k = R(); g.fillStyle = k < 0.5 ? `rgba(255,255,255,${0.012 + R() * 0.02})` : `rgba(60,45,25,${0.015 + R() * 0.025})`; g.fillRect(R() * w, R() * h, 1 + R() * 5, 1 + R() * 3); }
    g.strokeStyle = 'rgba(90,75,55,0.12)'; g.lineWidth = 1.5; for (let y = 0; y < h; y += 128) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  });
}

// "SOUTH HALL / A.D. 1873" over the porch doors
function nameplateTex_raw() {
  return canvasTex(256, 64, (g, w, h) => {
    g.fillStyle = '#1b1714'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#d9c58b'; g.font = '600 24px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('SOUTH HALL', w / 2, 22); g.font = '14px Georgia, serif'; g.fillText('A.D. 1873', w / 2, 47);
  }, { repeat: false });
}
