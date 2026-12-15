// Canvas textures for North Gate Hall and Blum Hall (procedural): redwood shingle walls, asphalt-shingle roofs, cedar panels,
// multi-pane wood windows (unlit and lit), aluminium curtain glass.
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';
export const shingleTex = memoTex(shingleTex_raw);
export const roofTex = memoTex(roofTex_raw);
export const cedarTex = memoTex(cedarTex_raw);
export const winTex = memoTex(winTex_raw);
export const curtainTex = memoTex(curtainTex_raw);
export const shingleNormal = memoTex(shingleNormal_raw);
export const brickPaveTex = memoTex(brickPaveTex_raw);
export const paverTex = memoTex(paverTex_raw);

function canvasTex(w, h, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; t.needsUpdate = true; return t;
}
const rgb = (c, d = 0) => `rgb(${Math.max(0, Math.min(255, Math.round(c[0] + d)))},${Math.max(0, Math.min(255, Math.round(c[1] + d * 0.8)))},${Math.max(0, Math.min(255, Math.round(c[2] + d * 0.6)))})`;

// weathered redwood shingles, 2 m x 2 m tile, courses of 0.2 m exposure, staggered butt joints
function shingleTex_raw({ seed = 1, base = [82, 56, 40], vary = 16 } = {}) {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(seed), course = h / 10;
    g.fillStyle = rgb(base); g.fillRect(0, 0, w, h);
    for (let r = 0; r < 10; r++) {
      let x = -R() * 20;
      while (x < w) {
        const sw = 14 + R() * 30, d = (R() - 0.5) * 2 * vary;
        g.fillStyle = rgb(base, d); g.fillRect(x, r * course, sw - 1.5, course);
        g.fillStyle = 'rgba(20,12,6,0.55)'; g.fillRect(x + sw - 2, r * course, 2, course);          // butt joint
        if (R() < 0.3) { g.fillStyle = 'rgba(255,235,210,0.06)'; g.fillRect(x + 2, r * course + 2, sw * 0.5, course - 6); }
        x += sw;
      }
      const gr = g.createLinearGradient(0, r * course, 0, (r + 1) * course);                     // shadow under each course
      gr.addColorStop(0, 'rgba(10,6,2,0.5)'); gr.addColorStop(0.18, 'rgba(10,6,2,0)'); gr.addColorStop(0.85, 'rgba(255,240,220,0)'); gr.addColorStop(1, 'rgba(255,240,220,0.07)');
      g.fillStyle = gr; g.fillRect(0, r * course, w, course);
    }
  });
}

// asphalt / composition shingle roof, 2 m tile, courses parallel to the eave (texture u along the eave)
function roofTex_raw({ seed = 2, base = [96, 74, 60], vary = 10 } = {}) {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(seed), course = h / 14;
    g.fillStyle = rgb(base); g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '30,22,16' : '200,180,160'},${0.05 + R() * 0.08})`; g.fillRect(R() * w, R() * h, 1 + R() * 2, 1 + R() * 2); }
    for (let r = 0; r < 14; r++) {
      const off = (r % 2) * 18;
      for (let x = -off; x < w; x += 36) { g.fillStyle = rgb(base, (R() - 0.5) * 2 * vary); g.fillRect(x + 1, r * course + 1, 34, course - 3); }
      g.fillStyle = 'rgba(20,14,10,0.45)'; g.fillRect(0, (r + 1) * course - 2.5, w, 2.5);
    }
  });
}

// FSC cedar rain-screen panels (Blum Hall's 2010 wing): 1.2 m x 2.4 m panels with open reveals, 4.8 m x 4.8 m tile
function cedarTex_raw({ seed = 4, base = [168, 104, 62] } = {}) {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(seed), pw = w / 4, ph = h / 2;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
      const d = (R() - 0.5) * 34;
      g.fillStyle = rgb(base, d); g.fillRect(i * pw, j * ph, pw, ph);
      for (let k = 0; k < 40; k++) {                                       // horizontal grain
        const y = j * ph + R() * ph; g.fillStyle = `rgba(${R() < 0.5 ? '90,45,20' : '230,170,120'},${0.08 + R() * 0.12})`; g.fillRect(i * pw, y, pw, 1 + R() * 2);
      }
    }
    g.fillStyle = 'rgba(30,18,10,0.85)';
    for (let i = 0; i <= 4; i++) g.fillRect(i * pw - 2, 0, 4, h);
    for (let j = 0; j <= 2; j++) g.fillRect(0, j * ph - 2, w, 4);
  });
}

// wood-framed multi-pane window over its opening (UV 0..1): cols x rows lights, a meeting rail at `rail` (fraction from the top)
function winTex_raw(cols = 3, rows = 4, { lit = false, seed = 5, frame = '#3b2a1d', rail = -1, blinds = 0.3 } = {}) {
  return canvasTex(256, 256, (g, w, h) => {
    const R = rng(seed + cols * 13 + rows * 7);
    const grd = g.createLinearGradient(0, 0, 0, h);
    if (lit) { grd.addColorStop(0, '#ffe7b0'); grd.addColorStop(1, '#e0a45a'); }
    else { grd.addColorStop(0, '#6f818b'); grd.addColorStop(0.45, '#2a343b'); grd.addColorStop(1, '#151b20'); }
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    if (!lit) {
      g.fillStyle = 'rgba(200,220,235,0.18)'; g.beginPath(); g.moveTo(0, h * 0.25); g.lineTo(w, 0); g.lineTo(w, h * 0.35); g.lineTo(0, h * 0.6); g.fill();
      if (R() < blinds * 2) { g.fillStyle = `rgba(225,218,200,${0.25 + R() * 0.35})`; g.fillRect(0, 0, w, h * (0.1 + R() * 0.4)); }
    } else {
      g.fillStyle = 'rgba(110,70,30,0.3)'; g.fillRect(0, h * 0.62, w, h * 0.38);
      if (R() < 0.5) { g.fillStyle = 'rgba(255,250,228,0.7)'; g.fillRect(w * 0.12, h * 0.05, w * 0.76, h * 0.05); }
    }
    g.fillStyle = lit ? '#3a2412' : frame;
    const fw = 7, mw = 4;
    g.fillRect(0, 0, w, fw); g.fillRect(0, h - fw, w, fw); g.fillRect(0, 0, fw, h); g.fillRect(w - fw, 0, fw, h);
    for (let i = 1; i < cols; i++) g.fillRect(i * w / cols - mw / 2, 0, mw, h);
    for (let j = 1; j < rows; j++) g.fillRect(0, j * h / rows - mw / 2, w, mw);   // under the 3D muntins (shadow lines)
    if (rail > 0) g.fillRect(0, rail * h - 4, w, 8);
  }, { repeat: false });
}

// aluminium-framed curtain glass, 1.5 m x 1.5 m module (world-scaled UVs), mullions light grey
function curtainTex_raw({ lit = false } = {}) {
  return canvasTex(256, 256, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    if (lit) { grd.addColorStop(0, '#ffeec4'); grd.addColorStop(1, '#e8b56e'); }
    else { grd.addColorStop(0, '#7d929d'); grd.addColorStop(1, '#27323a'); }
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    if (!lit) { g.fillStyle = 'rgba(210,228,240,0.16)'; g.fillRect(0, h * 0.1, w * 0.6, h * 0.25); }
    g.fillStyle = lit ? '#6a5a48' : '#a9adab';
    g.fillRect(0, 0, w, 7); g.fillRect(0, 0, 7, h); g.fillRect(0, h / 2 - 2, w, 4);
  });
}

// normal map for the shingle walls (same 2 m tile, 10 courses): each course is a wedge that thickens downwards to a butt edge
// with a shadow line, plus vertical keyways between shingles. Linear colour space.
function shingleNormal_raw({ seed = 1 } = {}) {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(seed + 99), course = h / 10;
    g.fillStyle = 'rgb(128,128,255)'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 10; r++) {
      const y0 = r * course;
      g.fillStyle = 'rgb(128,108,240)'; g.fillRect(0, y0 + course * 0.12, w, course * 0.78);        // the wedge faces slightly down
      g.fillStyle = 'rgb(128,40,200)'; g.fillRect(0, y0 + course * 0.9, w, course * 0.1);          // butt edge
      g.fillStyle = 'rgb(128,210,215)'; g.fillRect(0, y0, w, course * 0.12);                         // under the butt above: faces up
      let x = -R() * 20;
      while (x < w) { const sw = 14 + R() * 30; g.fillStyle = 'rgb(60,128,225)'; g.fillRect(x + sw - 3, y0, 1.5, course); g.fillStyle = 'rgb(196,128,225)'; g.fillRect(x + sw - 1.5, y0, 1.5, course); x += sw; }
    }
  }, { srgb: false });
}

// courtyard brick paving, running bond 0.2 x 0.1 m units, 2 m tile
function brickPaveTex_raw({ seed = 3 } = {}) {
  return canvasTex(512, 512, (g, w, h) => {
    const R = rng(seed), bw = w / 10, bh = h / 20;
    g.fillStyle = '#6d4a3a'; g.fillRect(0, 0, w, h);
    for (let j = 0; j < 20; j++) for (let i = -1; i < 11; i++) {
      const x = i * bw + (j % 2) * bw / 2, d = (R() - 0.5) * 36;
      g.fillStyle = `rgb(${150 + d},${76 + d * 0.6},${58 + d * 0.4})`; g.fillRect(x + 1.5, j * bh + 1.5, bw - 3, bh - 3);
    }
  });
}

// square concrete pavers 0.6 m, 2.4 m tile
function paverTex_raw({ seed = 6, base = [186, 182, 172] } = {}) {
  return canvasTex(256, 256, (g, w, h) => {
    const R = rng(seed), q = w / 4;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.fillStyle = rgb(base, (R() - 0.5) * 18); g.fillRect(i * q, j * q, q, q); }
    g.fillStyle = 'rgba(70,66,60,0.6)'; for (let k = 0; k <= 4; k++) { g.fillRect(k * q - 1, 0, 2, h); g.fillRect(0, k * q - 1, w, 2); }
  });
}
