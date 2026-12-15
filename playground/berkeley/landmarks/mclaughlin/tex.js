// Canvas textures for McLaughlin Hall (procedural): cream cast-stone ashlar, steel sash windows (lit + unlit), bronze doors,
// the ENGINEERING inscription, the gable roundel, the breezeway's curtain wall.
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';
export const ashlarTex = memoTex(ashlarTex_raw);
export const sashTex = memoTex(sashTex_raw);
export const doorTex = memoTex(doorTex_raw);
export const inscriptionTex = memoTex(inscriptionTex_raw);
export const roundelTex = memoTex(roundelTex_raw);
export const curtainTex = memoTex(curtainTex_raw);
export const roofDeckTex = memoTex(roofDeckTex_raw);

function canvasTex(w, h, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; t.needsUpdate = true; return t;
}

// pale cream cast stone in large ashlar blocks (photos: courses about 0.62 m, blocks 1.2-1.9 m, running bond, fine joints);
// a 4 m x 4 m tile (1024 px)
function ashlarTex_raw({ seed = 3, base = [221, 216, 203], joints = true } = {}) {
  return canvasTex(1024, 1024, (g, w, h) => {
    const R = rng(seed), px = w / 4;
    g.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`; g.fillRect(0, 0, w, h);
    const rows = Math.round(4 / 0.625), rh = h / rows;
    for (let j = 0; j < rows; j++) {                                       // block by block, each a slightly different tone
      let x = -R() * 1.6 * px;
      while (x < w) {
        const bw = (1.2 + R() * 0.7) * px, d = (R() - 0.5) * 10;
        g.fillStyle = `rgba(${d > 0 ? '255,252,240' : '120,110,90'},${Math.abs(d) / 80})`;
        g.fillRect(x, j * rh, bw, rh);
        if (joints) { g.fillStyle = 'rgba(120,112,96,0.55)'; g.fillRect(x - 1, j * rh, 2, rh); if (x + bw > w) { g.fillRect(x + bw - w - 1, j * rh, 2, rh); } }
        x += bw;
      }
      if (joints) { g.fillStyle = 'rgba(120,112,96,0.6)'; g.fillRect(0, j * rh - 1, w, 2); g.fillStyle = 'rgba(255,252,240,0.35)'; g.fillRect(0, j * rh + 1, w, 1.5); }
    }
    for (let i = 0; i < 3800; i++) {                                       // pores and mottling
      const a = 0.02 + R() * 0.05, v = R() < 0.55 ? '80,72,58' : '255,250,236';
      g.fillStyle = `rgba(${v},${a})`; g.fillRect(R() * w, R() * h, 1 + R() * 3, 1 + R() * 3);
    }
    for (let i = 0; i < 18; i++) {                                         // weathering streaks
      const x = R() * w, y = R() * h, L = 80 + R() * 260, gr = g.createLinearGradient(0, y, 0, y + L);
      gr.addColorStop(0, 'rgba(100,92,76,0)'); gr.addColorStop(0.5, `rgba(100,92,76,${0.04 + R() * 0.06})`); gr.addColorStop(1, 'rgba(100,92,76,0)');
      g.fillStyle = gr; g.fillRect(x, y, 3 + R() * 6, L);
    }
  });
}

// steel sash window (dark brown muntins, as in the photos). cols x rows lights; transom (fraction from the top) is a heavier bar,
// dark (fraction from the top) a dark spandrel band where a floor passes behind the glass. UV 0..1 over the opening.
function sashTex_raw(cols = 4, rows = 10, { lit = false, seed = 21, transom = -1, band = -1 } = {}) {
  const W = 256, H = Math.max(128, Math.min(1024, Math.round(256 * rows / cols / 32) * 32));
  return canvasTex(W, H, (g, w, h) => {
    const R = rng(seed + cols * 31 + rows * 7);
    const grd = g.createLinearGradient(0, 0, w * 0.3, h);
    if (lit) { grd.addColorStop(0, '#ffe6b0'); grd.addColorStop(1, '#e3a259'); }
    else { grd.addColorStop(0, '#8b9ba6'); grd.addColorStop(0.45, '#39444c'); grd.addColorStop(1, '#1b2126'); }
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    const cw = w / cols, rh = h / rows;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const r = R();
      if (!lit && r < 0.1) { g.fillStyle = `rgba(215,210,196,${0.12 + R() * 0.2})`; g.fillRect(i * cw, j * rh, cw, rh); }
      else if (!lit && r < 0.22) { g.fillStyle = 'rgba(170,195,215,0.1)'; g.fillRect(i * cw, j * rh, cw, rh); }
      else if (lit && r < 0.3) { g.fillStyle = 'rgba(120,70,25,0.35)'; g.fillRect(i * cw, j * rh, cw, rh); }
    }
    if (band >= 0) { g.fillStyle = lit ? 'rgba(70,40,12,0.7)' : 'rgba(12,14,16,0.75)'; g.fillRect(0, band * h - rh * 0.5, w, rh); }
    g.fillStyle = lit ? '#4a3418' : '#3b2d22';
    const fw = 8, mw = 3.4;
    g.fillRect(0, 0, w, fw); g.fillRect(0, h - fw, w, fw); g.fillRect(0, 0, fw, h); g.fillRect(w - fw, 0, fw, h);
    for (let i = 1; i < cols; i++) g.fillRect(i * cw - mw / 2, 0, mw, h);
    for (let j = 1; j < rows; j++) g.fillRect(0, j * rh - mw / 2, w, mw);
    if (transom >= 0) g.fillRect(0, transom * h - 5, w, 10);
  }, { repeat: false });
}

// bronze double doors with panels, a glazed transom above; UV 0..1 over the opening
function doorTex_raw({ lit = false } = {}) {
  return canvasTex(256, 384, (g, w, h) => {
    const tr = h * 0.3;
    const gr = g.createLinearGradient(0, 0, 0, tr);
    if (lit) { gr.addColorStop(0, '#ffe3a8'); gr.addColorStop(1, '#eab060'); } else { gr.addColorStop(0, '#6c7c86'); gr.addColorStop(1, '#262d33'); }
    g.fillStyle = gr; g.fillRect(0, 0, w, tr);
    g.fillStyle = '#3a2a1c'; for (let i = 1; i < 4; i++) g.fillRect(i * w / 4 - 2, 0, 4, tr);
    g.fillStyle = '#4a3522'; g.fillRect(0, tr, w, h - tr);
    const dg = g.createLinearGradient(0, tr, 0, h); dg.addColorStop(0, lit ? '#ffd890' : '#56636c'); dg.addColorStop(1, lit ? '#d89a50' : '#20272c');
    for (const x0 of [0.08, 0.54]) {                                       // glazed upper leaves, solid bronze kick panels
      g.fillStyle = dg; g.fillRect(w * x0, tr + 14, w * 0.38, (h - tr) * 0.58);
      g.fillStyle = '#6b4c2e'; g.fillRect(w * x0, tr + 14 + (h - tr) * 0.62, w * 0.38, (h - tr) * 0.28);
    }
    g.fillStyle = '#2a1e14'; g.fillRect(0, tr - 6, w, 12); g.fillRect(w / 2 - 3, tr, 6, h - tr); g.fillRect(0, 0, 6, h); g.fillRect(w - 6, 0, 6, h);
  }, { repeat: false });
}

// incised letters on the entablature (alpha), cut a shade darker than the stone
function inscriptionTex_raw(text = 'ENGINEERING') {
  return canvasTex(1024, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const t = text.split('').join(String.fromCharCode(8202, 8202));
    let fs = 118; g.font = `500 ${fs}px "Times New Roman", Georgia, serif`;
    const tw = g.measureText(t).width; if (tw > w * 0.96) { fs = Math.floor(fs * w * 0.96 / tw); g.font = `500 ${fs}px "Times New Roman", Georgia, serif`; }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (g.measureText(t).width < w * 0.9) { const sp = String.fromCharCode(8202).repeat(5); const t2 = text.split('').join(sp); if (g.measureText(t2).width <= w * 0.96) { g.fillStyle = 'rgba(255,255,250,0.55)'; g.fillText(t2, w / 2 + 1, h / 2 + 4); g.fillStyle = 'rgba(70,64,54,0.92)'; g.fillText(t2, w / 2, h / 2 + 2); return; } }
    g.fillStyle = 'rgba(255,255,250,0.55)'; g.fillText(t, w / 2 + 1, h / 2 + 4);
    g.fillStyle = 'rgba(70,64,54,0.9)'; g.fillText(t, w / 2, h / 2 + 2);
  }, { repeat: false });
}

// the gable roundel: a carved stone disc with a rayed sun / seal motif
function roundelTex_raw() {
  return canvasTex(256, 256, (g, w) => {
    const c = w / 2;
    g.fillStyle = '#d6d1c2'; g.fillRect(0, 0, w, w);
    g.strokeStyle = 'rgba(90,82,68,0.85)'; g.lineWidth = 6;
    g.beginPath(); g.arc(c, c, c - 6, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 3; g.beginPath(); g.arc(c, c, c - 22, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 3;
    for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2; g.beginPath(); g.moveTo(c + Math.cos(a) * 30, c + Math.sin(a) * 30); g.lineTo(c + Math.cos(a) * (c - 28), c + Math.sin(a) * (c - 28)); g.stroke(); }
    g.fillStyle = '#c8c2b1'; g.beginPath(); g.arc(c, c, 34, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(90,82,68,0.85)'; g.beginPath(); g.arc(c, c, 34, 0, Math.PI * 2); g.stroke();
  }, { repeat: false });
}

// the breezeway's glass curtain wall: one bay (about 1.5 m wide, one storey) of clear glass in dark grey aluminium mullions
function curtainTex_raw({ lit = false, bare = false } = {}) {
  return canvasTex(128, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w * 0.4, h);
    if (lit) { gr.addColorStop(0, '#fff0c8'); gr.addColorStop(1, '#e8b468'); } else { gr.addColorStop(0, '#9fb1bb'); gr.addColorStop(0.5, '#4a5961'); gr.addColorStop(1, '#2b343a'); }
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    if (!lit) { g.fillStyle = 'rgba(220,232,240,0.18)'; g.beginPath(); g.moveTo(0, h * 0.3); g.lineTo(w, h * 0.1); g.lineTo(w, h * 0.25); g.lineTo(0, h * 0.45); g.fill(); }
    else { g.fillStyle = 'rgba(255,252,235,0.6)'; g.fillRect(w * 0.15, h * 0.04, w * 0.7, 6); }
    if (bare) { g.fillStyle = lit ? 'rgba(255,248,220,0.5)' : 'rgba(40,46,50,0.35)'; g.fillRect(0, h * 0.62, w, 4); return; }   // interior mezzanine edge seen through
    g.fillStyle = '#3c4246';
    g.fillRect(0, 0, 6, h); g.fillRect(w - 6, 0, 6, h); g.fillRect(0, 0, w, 7); g.fillRect(0, h - 7, w, 7); g.fillRect(0, h * 0.72 - 3, w, 6);
  }, { repeat: false });
}

// flat roof: grey-buff membrane with grime, 8 m tile
function roofDeckTex_raw() {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(41);
    g.fillStyle = '#c9c2b2'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '110,100,86' : '250,246,236'},${0.03 + R() * 0.06})`; g.fillRect(R() * w, R() * h, 2 + R() * 8, 2 + R() * 8); }
    g.fillStyle = 'rgba(140,132,116,0.35)'; for (let k = 0; k < 4; k++) g.fillRect(0, k * h / 4, w, 2);
    for (let i = 0; i < 12; i++) { g.fillStyle = `rgba(100,92,78,${0.05 + R() * 0.07})`; g.beginPath(); g.ellipse(R() * w, R() * h, 10 + R() * 40, 6 + R() * 18, R() * 3, 0, Math.PI * 2); g.fill(); }
  });
}
