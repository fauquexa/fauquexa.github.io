// Canvas textures for the Hearst Memorial Mining Building model (procedural only, no photo textures). See opus/NOTES.md.
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';
// memoised per distinct argument list; callers get clones that share the drawn canvas (see lib/texmemo.js)
export const stoneTex = memoTex(stoneTex_raw);
export const sashTex = memoTex(sashTex_raw);
export const archWinTex = memoTex(archWinTex_raw);
export const pairWinTex = memoTex(pairWinTex_raw);
export const fanTex = memoTex(fanTex_raw);
export const doorTex = memoTex(doorTex_raw);
export const inscriptionTex = memoTex(inscriptionTex_raw);
export const roundelTex = memoTex(roundelTex_raw);
export const keyBandTex = memoTex(keyBandTex_raw);
export const garlandTex = memoTex(garlandTex_raw);
export const atticTex = memoTex(atticTex_raw);
export const stackTex = memoTex(stackTex_raw);
export const louverTex = memoTex(louverTex_raw);
export const metalPanelTex = memoTex(metalPanelTex_raw);
export const curtainTex = memoTex(curtainTex_raw);
export const skylightTex = memoTex(skylightTex_raw);
export const seamTex = memoTex(seamTex_raw);
export const consoleTex = memoTex(consoleTex_raw);

function canvasTex(w, h, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  else t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = 8; t.needsUpdate = true; return t;
}

// Sierra white granite, smooth ashlar: courses 0.6 m, blocks 1.5 m, hairline joints, faint tone changes.
// 512 px = 6 m wide x 2.4 m high (4 blocks, 4 courses) -> repeat (1/6, 1/2.4) on metre UVs.
function stoneTex_raw({ seed = 33, tone = 0 } = {}) {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(seed), bw = w / 4, bh = h / 4;
    g.fillStyle = '#eceae4'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 4; r++) for (let c = -1; c < 5; c++) {
      const x = c * bw + (r % 2) * bw / 2, v = (R() - 0.5) * 9 + tone;
      g.fillStyle = `rgb(${236 + v | 0},${234 + v | 0},${228 + v | 0})`; g.fillRect(x, r * bh, bw, bh);
      for (let k = 0; k < 50; k++) { g.fillStyle = `rgba(${R() > 0.5 ? '255,255,255' : '140,136,126'},0.06)`; g.fillRect(x + R() * bw, r * bh + R() * bh, 1 + R() * 4, 1 + R() * 2); }
    }
    g.fillStyle = 'rgba(160,156,146,0.55)';
    for (let r = 0; r < 4; r++) { g.fillRect(0, r * bh, w, 2); for (let c = -1; c < 5; c++) g.fillRect(c * bw + (r % 2) * bw / 2, r * bh, 2, bh); }
  });
}

// dark-brown wood window, cols x rows lights with a short top light, UV 0..1 over the opening; lit = warm night version
function sashTex_raw(cols = 2, rows = 3, { lit = false, seed = 3 } = {}) {
  return canvasTex(128, 256, (g, w, h) => {
    const R = rng(seed);
    const grd = g.createLinearGradient(0, 0, 0, h);
    if (lit) { grd.addColorStop(0, '#ffe2a8'); grd.addColorStop(1, '#e09a52'); }
    else { grd.addColorStop(0, '#7e8c94'); grd.addColorStop(0.55, '#4b575e'); grd.addColorStop(1, '#323c42'); }
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    if (!lit) {
      g.fillStyle = 'rgba(205,220,232,0.18)'; g.beginPath(); g.moveTo(0, h * 0.25); g.lineTo(w, 0); g.lineTo(w, h * 0.3); g.lineTo(0, h * 0.55); g.fill();
      if (R() < 0.7) { g.fillStyle = `rgba(232,228,212,${0.75 + R() * 0.2})`; g.fillRect(0, h * 0.22, w, h * (0.08 + R() * 0.5)); }   // white blinds (refs)
    } else { g.fillStyle = 'rgba(110,60,20,0.3)'; g.fillRect(0, h * 0.62, w, h * 0.38); }
    g.fillStyle = lit ? '#3a2414' : '#46291c';
    const f = 9;
    g.fillRect(0, 0, w, f); g.fillRect(0, h - f, w, f); g.fillRect(0, 0, f, h); g.fillRect(w - f, 0, f, h);
    for (let i = 1; i < cols; i++) g.fillRect(i * w / cols - 4, 0, 8, h);
    g.fillRect(0, h * 0.22 - 5, w, 10);
    for (let j = 1; j < rows; j++) { const y = h * 0.22 + (h * 0.78) * j / rows; g.fillRect(0, y - 3, w, 6); }
  }, { repeat: false });
}

// round-headed window of the side wings (refs fl_2786186480, fl_24296525779): 4 x 3 lights under a fan of 6 radial lights.
// UV 0..1 over the bounding box of the opening (half-disc on top: aspect w : h given by the caller's geometry)
function archWinTex_raw({ lit = false, seed = 5, big = false, aspect = 1.4 } = {}) {
  return canvasTex(256, Math.round(256 * aspect), (g, w, h) => {
    const R = rng(seed);
    const grd = g.createLinearGradient(0, 0, 0, h);
    if (lit) { grd.addColorStop(0, '#ffe2a8'); grd.addColorStop(1, '#de9850'); } else { grd.addColorStop(0, '#76848c'); grd.addColorStop(1, '#2f383d'); }
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    if (!lit) { g.fillStyle = 'rgba(205,220,232,0.16)'; g.beginPath(); g.moveTo(0, h * 0.4); g.lineTo(w, h * 0.1); g.lineTo(w, h * 0.4); g.lineTo(0, h * 0.7); g.fill(); }
    if (!lit && R() < 0.5) { g.fillStyle = 'rgba(230,226,210,0.6)'; g.fillRect(0, h * 0.55, w, h * 0.15); }
    const r = w / 2, cy = r;                                  // the arch's centre (spring line) at y = r from the top
    g.strokeStyle = lit ? '#3a2414' : '#4a2c1e'; g.fillStyle = g.strokeStyle;
    g.lineWidth = 12; g.beginPath(); g.arc(r, cy, r - 6, Math.PI, 0); g.stroke();
    g.fillRect(0, cy, 8, h); g.fillRect(w - 8, cy, 8, h); g.fillRect(0, h - 10, w, 10);
    g.lineWidth = 7; g.fillRect(0, cy - 4, w, 8);
    for (let k = 1; k < 6; k++) { const a = Math.PI + Math.PI * k / 6; g.beginPath(); g.moveTo(r, cy); g.lineTo(r + Math.cos(a) * r, cy + Math.sin(a) * r); g.stroke(); }
    g.beginPath(); g.arc(r, cy, r * 0.35, Math.PI, 0); g.stroke();
    const n = big ? 6 : 3;
    for (let k = 1; k < 4; k++) g.fillRect(k * w / 4 - 3, cy, 6, h - cy);
    for (let k = 1; k < n; k++) g.fillRect(0, cy + (h - cy) * k / n - 3, w, 6);
    // outside the arch: transparent (alpha-tested)
    g.globalCompositeOperation = 'destination-out';
    g.beginPath(); g.rect(0, 0, w, cy); g.moveTo(w, cy); g.arc(r, cy, r, 0, Math.PI, true); g.closePath(); g.fill('evenodd');
    g.globalCompositeOperation = 'source-over';
  }, { repeat: false });
}

// paired upper windows of the side wings: two 2 x 3 casements either side of a stone colonnette (the colonnette is geometry)
function pairWinTex_raw({ lit = false, seed = 7 } = {}) {
  return canvasTex(128, 256, (g, w, h) => {
    const R = rng(seed);
    const grd = g.createLinearGradient(0, 0, 0, h);
    if (lit) { grd.addColorStop(0, '#ffe2a8'); grd.addColorStop(1, '#de9850'); } else { grd.addColorStop(0, '#7b8990'); grd.addColorStop(1, '#313a40'); }
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    if (!lit && R() < 0.6) { g.fillStyle = 'rgba(232,228,212,0.8)'; g.fillRect(0, 0, w, h * (0.15 + R() * 0.4)); }
    g.fillStyle = lit ? '#3a2414' : '#46291c';
    g.fillRect(0, 0, w, 8); g.fillRect(0, h - 8, w, 8); g.fillRect(0, 0, 8, h); g.fillRect(w - 8, 0, 8, h);
    g.fillRect(w / 2 - 4, 0, 8, h);
    for (let j = 1; j < 3; j++) g.fillRect(0, h * j / 3 - 3, w, 6);
  }, { repeat: false });
}

// fanlight of the great arches: bronze tracery of radial bars, concentric rings and a ring of circles (refs ref08, 7438219904),
// as a half-disc over a short rectangle; UV 0..1 over its bounding box (alpha outside the arch)
function fanTex_raw({ lit = false, aspect = 0.556 } = {}) {
  return canvasTex(512, Math.round(512 * aspect), (g, w, h) => {
    const r = w / 2, cy = r;                                       // spring line r below the top
    g.fillStyle = lit ? '#f7cf86' : '#3b4a52'; g.fillRect(0, 0, w, h);
    if (!lit) { const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, 'rgba(190,210,220,0.35)'); gr.addColorStop(1, 'rgba(20,30,35,0.2)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }
    const br = lit ? '#4a2c12' : '#5d3a22';
    g.strokeStyle = br; g.fillStyle = br;
    g.lineWidth = 14; g.beginPath(); g.arc(r, cy, r - 7, Math.PI, 0); g.stroke();
    g.lineWidth = 8;
    for (let a = 1; a < 16; a++) { const t = Math.PI + Math.PI * a / 16; g.beginPath(); g.moveTo(r + Math.cos(t) * r * 0.3, cy + Math.sin(t) * r * 0.3); g.lineTo(r + Math.cos(t) * r, cy + Math.sin(t) * r); g.stroke(); }
    for (const k of [0.3, 0.62]) { g.lineWidth = 10; g.beginPath(); g.arc(r, cy, r * k, Math.PI, 0); g.stroke(); }
    g.lineWidth = 4;
    for (let a = 0; a < 12; a++) { const t = Math.PI + Math.PI * (a + 0.5) / 12; g.beginPath(); g.arc(r + Math.cos(t) * r * 0.8, cy + Math.sin(t) * r * 0.8, r * 0.075, 0, 7); g.stroke(); }
    g.fillRect(0, cy - 6, w, 12); g.fillRect(0, h - 14, w, 14);
    for (let k = 1; k < 6; k++) g.fillRect(k * w / 6 - 4, cy, 8, h - cy);
    g.globalCompositeOperation = 'destination-out';
    g.beginPath(); g.rect(0, 0, w, cy); g.moveTo(w, cy); g.arc(r, cy, r, 0, Math.PI, true); g.closePath(); g.fill('evenodd');
    g.globalCompositeOperation = 'source-over';
  }, { repeat: false });
}

// the entrance behind each porch: carved oak double door in the middle, tall glazed side lights (ref07 night, ref02)
function doorTex_raw({ lit = false } = {}) {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = lit ? '#f3c47c' : '#38464c'; g.fillRect(0, 0, w, h);
    g.fillStyle = lit ? '#2a1a0e' : '#3c2416';
    g.fillRect(0, 0, w, 8); g.fillRect(0, 0, 8, h); g.fillRect(w - 8, 0, 8, h);
    for (const x of [w * 0.28, w * 0.72]) g.fillRect(x - 6, 0, 12, h);
    for (const x0 of [8, w * 0.72 + 6]) for (let k = 1; k < 4; k++) g.fillRect(x0, h * k / 4 - 3, w * 0.28 - 14, 6);
    // the oak door (w 0.28..0.72)
    g.fillStyle = '#6b4426'; g.fillRect(w * 0.28 + 6, 8, w * 0.44 - 12, h - 8);
    for (let y = 8; y < h; y += 3) { g.fillStyle = `rgba(40,20,8,${0.05 + (y * 7 % 11) / 140})`; g.fillRect(w * 0.28 + 6, y, w * 0.44 - 12, 1); }
    g.strokeStyle = '#4a2c16'; g.lineWidth = 4;
    for (const x0 of [w * 0.28 + 12, w * 0.5 + 4]) for (const [y0, hh] of [[16, 0.26], [0.3, 0.3], [0.64, 0.3]]) { const yy = y0 > 1 ? y0 : h * y0; g.strokeRect(x0, yy, w * 0.22 - 16, h * hh - 6); }
    g.fillStyle = '#2a170c'; g.fillRect(w / 2 - 2, 8, 4, h);
  }, { repeat: false });
}

// "HEARST MEMORIAL MINING BUILDING" incised in the frieze over the arches (ref08)
function inscriptionTex_raw() {
  return canvasTex(2048, 80, (g, w, h) => {
    g.fillStyle = '#e8e6e0'; g.fillRect(0, 0, w, h);
    g.font = '500 50px Georgia, "Times New Roman", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (g.letterSpacing !== undefined) g.letterSpacing = '22px';
    const t = 'HEARST MEMORIAL MINING BUILDING';
    g.fillStyle = 'rgba(255,255,255,0.8)'; g.fillText(t, w / 2 + 2, h / 2 + 2);
    g.fillStyle = '#857f72'; g.fillText(t, w / 2, h / 2);
  }, { repeat: false });
}

// wreath roundel on the pavilion piers (laurel ring round a plain disc)
function roundelTex_raw() {
  return canvasTex(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const R = rng(5);
    g.fillStyle = '#d9d6ce'; g.beginPath(); g.arc(128, 128, 126, 0, 7); g.fill();
    for (let i = 0; i < 44; i++) {
      const a = i / 44 * Math.PI * 2, r = 100;
      g.save(); g.translate(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); g.rotate(a + Math.PI / 2 + 0.5);
      g.fillStyle = `rgba(120,114,102,${0.75 + R() * 0.2})`; g.beginPath(); g.ellipse(0, 0, 10, 22, 0, 0, 7); g.fill();
      g.fillStyle = 'rgba(250,248,242,0.75)'; g.beginPath(); g.ellipse(-3, -3, 4, 12, 0, 0, 7); g.fill(); g.restore();
    }
    g.strokeStyle = '#9a958a'; g.lineWidth = 5; g.beginPath(); g.arc(128, 128, 76, 0, 7); g.stroke();
    const gr = g.createRadialGradient(108, 106, 6, 128, 128, 74); gr.addColorStop(0, '#f6f4ef'); gr.addColorStop(1, '#c9c5ba');
    g.fillStyle = gr; g.beginPath(); g.arc(128, 128, 72, 0, 7); g.fill();
  }, { repeat: false });
}

// carved fret band down the arch jambs (vertical strip, tile 0.45 m wide x 0.9 m)
function keyBandTex_raw() {
  return canvasTex(64, 128, (g, w, h) => {
    g.fillStyle = '#cfccc4'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#7e7a70'; g.lineWidth = 3;
    for (let y = 0; y < h; y += 64) {
      g.strokeRect(9, y + 6, 46, 52);
      g.beginPath(); g.arc(32, y + 32, 15, 0, 7); g.stroke();
      g.beginPath(); g.moveTo(32, y + 17); g.lineTo(32, y + 47); g.moveTo(17, y + 32); g.lineTo(47, y + 32); g.stroke();
    }
    g.strokeStyle = '#9e9a90'; g.lineWidth = 4; g.strokeRect(2, -2, w - 4, h + 4);
  });
}

// carved panel over the wing windows: framed swag/anthemion band with a central disc (ref08, ref09)
function garlandTex_raw() {
  return canvasTex(256, 64, (g, w, h) => {
    g.fillStyle = '#e4e1da'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#a19d93'; g.lineWidth = 4; g.strokeRect(3, 3, w - 6, h - 6);
    g.strokeStyle = '#86827a'; g.lineWidth = 4;
    for (const s of [-1, 1]) { for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(w / 2 + s * (40 + k * 30), h / 2 - 4, 13, 0.2, Math.PI - 0.2); g.stroke(); } }
    g.fillStyle = '#f2f0ea'; g.beginPath(); g.arc(w / 2, h / 2, 14, 0, 7); g.fill(); g.stroke();
  }, { repeat: false });
}

// recessed attic of the pavilion: sunk stone panels (tile 1.8 m x 2.2 m)
function atticTex_raw() {
  return canvasTex(128, 160, (g, w, h) => {
    g.fillStyle = '#dedbd3'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#c9c5bb'; g.fillRect(12, 22, w - 24, h - 44);
    g.strokeStyle = '#a8a398'; g.lineWidth = 3; g.strokeRect(12, 22, w - 24, h - 44);
    g.strokeStyle = '#f3f1ec'; g.lineWidth = 2; g.strokeRect(16, 26, w - 32, h - 52);
  });
}

// the tall white ventilation stacks over the side wings: smooth stucco with sunk vertical panels and a slot (ref 23138909922)
// tile 1.5 m wide x 6 m high
function stackTex_raw() {
  return canvasTex(64, 256, (g, w, h) => {
    g.fillStyle = '#e8e6e0'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#d4d1c9'; g.fillRect(10, 20, w - 20, 56);
    g.strokeStyle = '#b9b5ab'; g.lineWidth = 2; g.strokeRect(10, 20, w - 20, 56);
    g.fillStyle = '#5b5a56'; g.fillRect(w / 2 - 3, 30, 6, 28);
    g.fillStyle = 'rgba(150,145,135,0.25)'; g.fillRect(0, h - 30, w, 30);
  });
}

// green-grey louvers of the octagonal cupolas (tile 1 m x 1 m)
function louverTex_raw() {
  return canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = '#3f5a4c'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 8) { g.fillStyle = '#6f8a7b'; g.fillRect(0, y, w, 3); g.fillStyle = '#263a30'; g.fillRect(0, y + 5, w, 3); }
    g.fillStyle = '#2d4237'; g.fillRect(0, 0, 4, h);
  });
}

// the 2001 additions: big flat aluminium panels with dark joints (ref05, ref10); 512 px = 6 m x 6 m, panels 1.5 x 1.2 m
function metalPanelTex_raw() {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(9), pw = w / 4, ph = h / 5;
    g.fillStyle = '#c3c7c9'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < 4; x++) for (let y = 0; y < 5; y++) { g.fillStyle = `rgba(${R() > 0.5 ? '255,255,255' : '60,64,68'},${0.03 + R() * 0.06})`; g.fillRect(x * pw, y * ph, pw, ph); }
    g.fillStyle = 'rgba(60,64,68,0.8)'; for (let x = 0; x < 4; x++) g.fillRect(x * pw, 0, 3, h); for (let y = 0; y < 5; y++) g.fillRect(0, y * ph, w, 3);
  });
}

// curtain wall glass (one cell 1.5 m x 1.5 m per UV unit): clear-grey glass, aluminium mullions; lit = interior glow
function curtainTex_raw({ lit = false } = {}) {
  return canvasTex(128, 128, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, h);
    if (lit) { gr.addColorStop(0, '#f5d79a'); gr.addColorStop(1, '#d9a45e'); } else { gr.addColorStop(0, '#7f9099'); gr.addColorStop(1, '#3a464d'); }
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    if (!lit) { g.fillStyle = 'rgba(220,232,240,0.2)'; g.beginPath(); g.moveTo(0, h); g.lineTo(w, 0); g.lineTo(w, h * 0.35); g.lineTo(0, h * 1.35); g.fill(); }
    g.fillStyle = '#aab0b3'; g.fillRect(0, 0, w, 6); g.fillRect(0, 0, 6, h);
  });
}

// skylight glazing over Memorial Hall: pale glass between copper-green bars (one UV unit = 1 m)
function skylightTex_raw({ lit = false } = {}) {
  return canvasTex(128, 128, (g, w, h) => {
    if (lit) { g.fillStyle = '#ffe6b0'; g.fillRect(0, 0, w, h); }
    else { const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#a9c0bf'); gr.addColorStop(1, '#6e8888'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }
    g.fillStyle = lit ? '#7a6a3a' : '#9cc6a8'; g.fillRect(0, 0, 14, h); g.fillRect(0, 0, w, 6);
  });
}

// standing-seam grey-green metal roof of the side wings' inner halves (ref01); 1 UV unit = 1 m
function seamTex_raw() {
  return canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = '#8b958f'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 32) { g.fillStyle = '#a9b2ac'; g.fillRect(x, 0, 3, h); g.fillStyle = '#6c7570'; g.fillRect(x + 3, 0, 2, h); }
  });
}

// carved console / atlas block under the brackets (front face), alpha outline
function consoleTex_raw() {
  return canvasTex(64, 96, (g, w, h) => {
    g.fillStyle = '#e6e3dc'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#b8b3a8'; g.beginPath(); g.ellipse(w / 2, h * 0.32, 14, 16, 0, 0, 7); g.fill();
    g.fillStyle = '#cfcac0'; g.fillRect(w / 2 - 16, h * 0.48, 32, h * 0.4);
    g.strokeStyle = '#9c978c'; g.lineWidth = 3; g.strokeRect(3, 3, w - 6, h - 6);
    g.beginPath(); g.arc(14, h - 16, 10, 0, 7); g.arc(w - 14, h - 16, 10, 0, 7); g.stroke();
  }, { repeat: false });
}
