// Canvas textures for South Hall (no photo textures): brick, rock-faced granite, slate, cast-iron cresting, sashes, panels.
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';
// memoised per distinct argument list; callers get clones that share the drawn canvas (see lib/texmemo.js)
export const brickTex = memoTex(brickTex_raw);
export const graniteTex = memoTex(graniteTex_raw);
export const slateTex = memoTex(slateTex_raw);
export const crestTex = memoTex(crestTex_raw);
export const sashTex = memoTex(sashTex_raw);
export const doorTex = memoTex(doorTex_raw);
export const panelTex = memoTex(panelTex_raw);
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

// common red-brown brick in running bond with grey-tan mortar; 1024 px = 2 m (course 0.075 m, brick 0.23 m)
function brickTex_raw() {
  return canvasTex(1024, 1024, (g, w, h) => {
    const R = rng(1873);
    g.fillStyle = '#9d8f80'; g.fillRect(0, 0, w, h);
    const ch = 1024 / 26.67, bw = 1024 * 0.23 / 2;            // course pitch ~38 px, brick ~118 px
    for (let r = 0, y = 0; y < h; r++, y += ch) {
      const off = (r % 2) * bw / 2;
      for (let x = -bw; x < w + bw; x += bw + 3) {
        const k = R(), hue = 5 + R() * 9, sat = 26 + R() * 14, lit = 27 + k * 15;
        g.fillStyle = `hsl(${hue},${sat}%,${lit}%)`;
        g.fillRect(x + off, y + 2, bw, ch - 3.5);
        if (R() < 0.12) { g.fillStyle = 'rgba(20,8,4,0.28)'; g.fillRect(x + off, y + 2, bw, ch - 3.5); }   // darker burnt headers
      }
    }
    const grd = g.createLinearGradient(0, 0, w, h); grd.addColorStop(0, 'rgba(255,200,170,0.06)'); grd.addColorStop(1, 'rgba(0,0,0,0.08)');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
  });
}

// rock-faced blue-grey granite ashlar of the basement; 1024 px = 4 m, courses 0.5 m
function graniteTex_raw() {
  return canvasTex(1024, 1024, (g, w, h) => {
    const R = rng(77); g.fillStyle = '#2f3234'; g.fillRect(0, 0, w, h);
    const ch = 128;
    for (let r = 0; r < 8; r++) {
      let x = -R() * 150; const y = r * ch;
      while (x < w) {
        const bw = 150 + R() * 190, k = R(), lit = 40 + k * 20;
        g.fillStyle = `hsl(${205 + R() * 20},${6 + R() * 8}%,${lit}%)`;
        g.beginPath(); g.moveTo(x + 4, y + 5);
        for (let i = 1; i <= 8; i++) g.lineTo(x + 4 + (bw - 8) * i / 8, y + 3 + R() * 7);
        for (let i = 7; i >= 0; i--) g.lineTo(x + 4 + (bw - 8) * i / 8, y + ch - 3 - R() * 7);
        g.closePath(); g.fill();
        for (let i = 0; i < 90; i++) { g.fillStyle = R() < 0.5 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.18)'; g.fillRect(x + 6 + R() * (bw - 12), y + 6 + R() * (ch - 12), 2 + R() * 6, 2 + R() * 4); }
        x += bw;
      }
    }
  });
}

// grey-blue slate of the mansard in 0.3 m courses with lighter/greenish patches; 512 px = 2 m
function slateTex_raw() {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(5); g.fillStyle = '#5b6672'; g.fillRect(0, 0, w, h);
    const ch = 512 * 0.3 / 2, cw = 512 * 0.2 / 2;
    for (let r = 0, y = 0; y < h + ch; r++, y += ch) for (let x = -cw; x < w + cw; x += cw) {
      const xx = x + (r % 2) * cw / 2, k = R();
      g.fillStyle = k < 0.08 ? `hsl(${195 + R() * 25},10%,${40 + R() * 6}%)` : k < 0.11 ? `hsl(${18 + R() * 12},25%,${40 + R() * 6}%)` : `hsl(${215 + R() * 12},12%,${35 + R() * 13}%)`;
      g.fillRect(xx + 1, y + 1, cw - 2, ch - 2);
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(xx, y + ch - 3, cw, 3);
    }
  });
}

// cast-iron roof cresting (alpha cut-out), 3 m x 0.9 m: base rail, lattice of diamonds with discs, finials
function crestTex_raw() {
  return canvasTex(1024, 300, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.strokeStyle = '#1c1f22'; g.fillStyle = '#1c1f22'; g.lineWidth = 16; g.lineCap = 'round';
    g.fillRect(0, h - 36, w, 22); g.fillRect(0, h - 94, w, 14); g.fillRect(0, 104, w, 12);
    const P = 128;
    for (let x = 0; x < w; x += P) {
      g.lineWidth = 13;
      g.beginPath(); g.moveTo(x, h - 90); g.lineTo(x + P / 2, 110); g.lineTo(x + P, h - 90); g.stroke();            // diamond halves
      g.beginPath(); g.moveTo(x, 110); g.lineTo(x + P / 2, h - 88); g.lineTo(x + P, 110); g.stroke();
      g.beginPath(); g.arc(x + P / 2, (h + 20) / 2 - 38, 22, 0, 7); g.lineWidth = 11; g.stroke();                     // roundel at the crossing
      g.beginPath(); g.arc(x + P / 2, 112, 8, 0, 7); g.fill();
      g.beginPath(); g.moveTo(x + P / 2, 108); g.lineTo(x + P / 2, 34); g.lineWidth = 10; g.stroke();                 // spike
      g.beginPath(); g.moveTo(x + P / 2, 14); g.lineTo(x + P / 2 - 12, 46); g.lineTo(x + P / 2 + 12, 46); g.closePath(); g.fill();
      g.beginPath(); g.arc(x, h - 60, 10, 0, 7); g.fill();
    }
  }, {});
}

// arched double-hung window with a round-headed transom: UV 0..1 over the opening's bounding box
// frames: dark bronze; day glass reflects sky with blinds; lit = warm interior
function sashTex_raw({ lit = false, seed = 3, cols = 2, aspect = 2.6, flat = false } = {}) {
  return canvasTex(256, Math.round(256 * aspect), (g, w, h) => {
    const R = rng(seed), arch = flat ? 0 : w * 0.5;
    const grd = g.createLinearGradient(0, 0, 0, h);
    if (lit) { grd.addColorStop(0, '#ffeab8'); grd.addColorStop(1, '#e0a45a'); }
    else { grd.addColorStop(0, '#6e8095'); grd.addColorStop(0.5, '#33414c'); grd.addColorStop(1, '#232b31'); }
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    if (!lit) {
      g.fillStyle = 'rgba(200,220,235,0.2)'; g.beginPath(); g.moveTo(0, h * 0.2); g.lineTo(w, 0); g.lineTo(w, h * 0.3); g.lineTo(0, h * 0.55); g.fill();
      const blind = R() < 0.6 ? 0.1 + R() * 0.55 : 0;                      // venetian blinds half drawn
      if (blind) { g.fillStyle = 'rgba(214,208,192,0.78)'; g.fillRect(0, arch, w, (h - arch) * blind); g.fillStyle = 'rgba(120,112,100,0.5)'; for (let y = arch; y < arch + (h - arch) * blind; y += 7) g.fillRect(0, y, w, 1.5); }
    } else { g.fillStyle = 'rgba(90,55,20,0.35)'; g.fillRect(0, h * 0.62, w, h * 0.38); }
    g.fillStyle = lit ? '#3a2a18' : '#3e342c';
    const f = 11;
    g.fillRect(0, 0, f, h); g.fillRect(w - f, 0, f, h); g.fillRect(0, h - 14, w, 14);
    if (!flat) { g.lineWidth = f; g.strokeStyle = g.fillStyle; g.beginPath(); g.arc(w / 2, arch, arch - f / 2, Math.PI, 0); g.stroke(); g.fillRect(0, arch - 4, w, 8); }   // fanlight and transom bar
    else g.fillRect(0, 0, w, f);
    for (let i = 1; i < cols; i++) g.fillRect(i * w / cols - 3, arch, 6, h - arch);
    const body = h - arch, rows = 4;
    for (let j = 1; j < rows; j++) g.fillRect(0, arch + j * body / rows - (j === 2 ? 5 : 2.5), w, j === 2 ? 10 : 5);
    if (!flat) g.fillRect(w / 2 - 3, 0, 6, arch);                          // mullion in the fanlight
  }, { repeat: false });
}

// double door with arched fanlight (porch), dark red-brown wood
function doorTex_raw() {
  return canvasTex(256, 384, (g, w, h) => {
    g.fillStyle = '#26211e'; g.fillRect(0, 0, w, h);
    const arch = w / 2; g.fillStyle = '#7f78782a'; g.fillRect(0, 0, w, arch);
    const gl = g.createLinearGradient(0, 0, 0, arch); gl.addColorStop(0, '#8a9aa8'); gl.addColorStop(1, '#3d4852');
    g.fillStyle = gl; g.beginPath(); g.moveTo(10, arch); g.arc(w / 2, arch, arch - 10, Math.PI, 0); g.closePath(); g.fill();
    g.strokeStyle = '#2b1f18'; g.lineWidth = 7; for (const a of [0.25, 0.5, 0.75]) { g.beginPath(); g.moveTo(w / 2, arch); g.lineTo(w / 2 + Math.cos(Math.PI * (1 - a)) * (arch - 8), arch - Math.sin(Math.PI * (1 - a)) * (arch - 8)); g.stroke(); }
    for (const x0 of [8, w / 2 + 3]) {
      g.fillStyle = '#7a2d22'; g.fillRect(x0, arch + 6, w / 2 - 11, h - arch - 6);
      g.fillStyle = '#5c1f17'; g.fillRect(x0 + 10, arch + 16, w / 2 - 31, (h - arch) * 0.42); g.fillRect(x0 + 10, arch + (h - arch) * 0.52, w / 2 - 31, (h - arch) * 0.4);
      g.fillStyle = '#9fb0b8'; g.fillRect(x0 + 18, arch + 24, w / 2 - 47, (h - arch) * 0.38);
      g.fillStyle = '#d2a33a'; g.fillRect(x0 + (x0 < w / 2 ? w / 2 - 22 : 6), h * 0.68, 5, 14);
    }
  }, { repeat: false });
}

// stone sill panel / basement panel / stair-wall panel: sunk rectangle with a moulded edge, 1 tile = 1 panel
function panelTex_raw() {
  return canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = '#d0c4ab'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#bcb097'; g.fillRect(14, 12, w - 28, h - 24);
    g.strokeStyle = '#d2c7b1'; g.lineWidth = 4; g.strokeRect(11, 9, w - 22, h - 18);
    g.strokeStyle = '#8c806b'; g.lineWidth = 3; g.strokeRect(20, 18, w - 40, h - 36);
    const R = rng(4); for (let i = 0; i < 300; i++) { g.fillStyle = R() < 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)'; g.fillRect(R() * w, R() * h, 2, 2); }
  }, {});
}

// the weathered painted cast stone trim (warm grey-tan), 512 px = 2 m
function stoneTex_raw() {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(21); g.fillStyle = '#d9c9b6'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { const k = R(); g.fillStyle = k < 0.5 ? `rgba(255,255,255,${0.012 + R() * 0.02})` : `rgba(60,45,25,${0.012 + R() * 0.02})`; g.fillRect(R() * w, R() * h, 1 + R() * 5, 1 + R() * 3); }
    g.strokeStyle = 'rgba(90,75,55,0.18)'; g.lineWidth = 1.5; for (let y = 0; y < h; y += 128) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  });
}

// "SOUTH HALL / A.D. 1873" lettering above the porch doors
function nameplateTex_raw() {
  return canvasTex(256, 64, (g, w, h) => {
    g.fillStyle = '#16120f'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#d9c58b'; g.font = '600 24px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('SOUTH HALL', w / 2, 22); g.font = '14px Georgia, serif'; g.fillText('A.D. 1873', w / 2, 47);
  }, { repeat: false });
}
