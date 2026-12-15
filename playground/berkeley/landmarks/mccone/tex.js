// Canvas textures for McCone Hall (procedural only, no photo textures). All memoised (lib/texmemo.js): drawn once per argument list.
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';

export const stuccoTex = memoTex(stuccoTex_raw);
export const winTex = memoTex(winTex_raw);
export const bandTex = memoTex(bandTex_raw);
export const curtainTex = memoTex(curtainTex_raw);
export const cofferTex = memoTex(cofferTex_raw);
export const roofTex = memoTex(roofTex_raw);
export const railTex = memoTex(railTex_raw);
export const doorTex = memoTex(doorTex_raw);
export const louvreTex = memoTex(louvreTex_raw);
export const signTex = memoTex(signTex_raw);

function canvasTex(w, h, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
const speckle = (g, w, h, R, n, rgb, a) => { for (let i = 0; i < n; i++) { const v = (R() - 0.5) * 2; g.fillStyle = `rgba(${v > 0 ? rgb[0] : 70},${v > 0 ? rgb[1] : 62},${v > 0 ? rgb[2] : 48},${Math.abs(v) * a})`; g.fillRect(R() * w, R() * h, 1 + R() * 2, 1 + R() * 2); } };

// Warm cream stucco. storey = true: one tile = 2 m wide and one storey high (v = 0 on the floor line), with a faint joint on the
// floor line; otherwise one tile = 2 m square, plain.
function stuccoTex_raw(storey = true, seed = 3) {
  return canvasTex(256, storey ? 512 : 256, (g, w, h) => {
    const R = rng(seed);
    g.fillStyle = '#f2ecdd'; g.fillRect(0, 0, w, h);
    speckle(g, w, h, R, 5200, [255, 252, 240], 0.07);
    for (let i = 0; i < 10; i++) {                                               // faint weather streaks and patches
      const x = R() * w, grd = g.createLinearGradient(0, 0, 0, h);
      grd.addColorStop(0, 'rgba(120,104,80,0)'); grd.addColorStop(0.3 + R() * 0.4, 'rgba(120,104,80,0.05)'); grd.addColorStop(1, 'rgba(120,104,80,0)');
      g.fillStyle = grd; g.fillRect(x, 0, 2 + R() * 6, h);
    }
    if (storey) { g.fillStyle = 'rgba(110,96,74,0.16)'; g.fillRect(0, h - 3, w, 2); }
  });
}

// Window atlas: n windows side by side (one tile in u each): two casement lights over a low hopper, dark bronze frames.
// lit = the emissive map (warm rooms, some dark). Some sashes open (a darker wedge).
function winTex_raw({ n = 4, lit = false, seed = 1 } = {}) {
  const tw = 128, th = 192;
  return canvasTex(tw * n, th, (g, w, h) => {
    const R = rng(seed + (lit ? 101 : 0));
    for (let i = 0; i < n; i++) {
      const x0 = i * tw;
      if (!lit) {
        const grd = g.createLinearGradient(x0, 0, x0 + tw * 0.7, h); grd.addColorStop(0, '#71858f'); grd.addColorStop(0.5, '#3d4d56'); grd.addColorStop(1, '#232d33');
        g.fillStyle = grd; g.fillRect(x0, 0, tw, h);
        g.fillStyle = 'rgba(215,228,238,0.13)'; g.beginPath(); g.moveTo(x0, h * 0.7); g.lineTo(x0 + tw, h * 0.1); g.lineTo(x0 + tw, h * 0.32); g.lineTo(x0, h * 0.92); g.fill();
        for (let p = 0; p < 2; p++) if (R() < 0.5) {                            // blinds, pale, part-drawn
          const px = x0 + p * tw / 2; g.fillStyle = `rgba(222,214,196,${0.55 + R() * 0.3})`; g.fillRect(px, 0, tw / 2, h * (0.2 + R() * 0.55));
          g.fillStyle = 'rgba(120,112,96,0.22)'; for (let y = 4; y < h * 0.75; y += 6) g.fillRect(px, y, tw / 2, 1);
        }
        if (R() < 0.3) { const px = x0 + (R() < 0.5 ? 0 : tw / 2); g.fillStyle = 'rgba(10,12,14,0.55)'; g.fillRect(px + 6, 8, tw / 2 - 12, h * 0.68); }   // a sash open
      } else {
        g.fillStyle = '#000'; g.fillRect(x0, 0, tw, h);
        if (R() < 0.68) {
          const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, R() < 0.35 ? '#eef3ff' : '#fff1cf'); grd.addColorStop(1, '#d9a45f');
          g.fillStyle = grd; g.fillRect(x0, 0, tw, h);
          if (R() < 0.4) { g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(x0 + (R() < 0.5 ? 0 : tw / 2), 0, tw / 2, h * (0.2 + R() * 0.5)); }
        }
      }
      g.fillStyle = lit ? '#000' : '#2a2520';
      g.fillRect(x0, 0, tw, 7); g.fillRect(x0, h - 8, tw, 8); g.fillRect(x0, 0, 7, h); g.fillRect(x0 + tw - 7, 0, 7, h);
      g.fillRect(x0 + tw / 2 - 3, 0, 6, h * 0.74); g.fillRect(x0, h * 0.72, tw, 6);
    }
  }, { repeat: false });
}

// The fifth-floor glass band between the pilasters: one tile = one bay (u) x the band height (v); thin dark mullions every
// sixth of the bay, a transom near the top; the rooms behind (pale ceilings, blinds). lit = the emissive map.
function bandTex_raw({ lit = false, seed = 9 } = {}) {
  return canvasTex(512, 160, (g, w, h) => {
    const R = rng(seed + (lit ? 50 : 0));
    if (!lit) {
      const grd = g.createLinearGradient(0, 0, w * 0.4, h); grd.addColorStop(0, '#5e6f78'); grd.addColorStop(1, '#222b30');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(230,214,170,0.35)'; g.fillRect(0, 0, w, h * 0.16);          // the lit ceiling seen through the transom
      for (let i = 0; i < 6; i++) if (R() < 0.45) { g.fillStyle = `rgba(222,214,196,${0.4 + R() * 0.35})`; g.fillRect(i * w / 6, h * 0.18, w / 6, h * (0.15 + R() * 0.5)); }
      g.fillStyle = 'rgba(215,228,238,0.12)'; g.beginPath(); g.moveTo(0, h * 0.8); g.lineTo(w, h * 0.1); g.lineTo(w, h * 0.35); g.lineTo(0, h); g.fill();
    } else {
      g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 6; i++) if (R() < 0.7) { const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, '#fff4d8'); grd.addColorStop(1, '#d9a45f'); g.fillStyle = grd; g.fillRect(i * w / 6, 0, w / 6, h); }
    }
    g.fillStyle = lit ? '#000' : '#1b1917';
    for (let i = 0; i <= 6; i++) g.fillRect(Math.min(w - 6, Math.max(0, i * w / 6 - 3)), 0, 6, h);
    g.fillRect(0, 0, w, 5); g.fillRect(0, h - 6, w, 6); g.fillRect(0, h * 0.18, w, 4);
  }, { repeat: true });
}

// Curtain wall of the west bay's glass boxes (1999): one tile = one storey (v) x 2.4 m (u); a dark spandrel at the foot, tall
// lights, a transom with awning vents. lit = the emissive map.
function curtainTex_raw({ lit = false, seed = 4 } = {}) {
  return canvasTex(192, 344, (g, w, h) => {
    const R = rng(seed + (lit ? 7 : 0));
    if (!lit) {
      const grd = g.createLinearGradient(0, 0, w * 0.5, h); grd.addColorStop(0, '#6c818b'); grd.addColorStop(0.6, '#33434b'); grd.addColorStop(1, '#1e272c');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(220,230,240,0.12)'; g.beginPath(); g.moveTo(0, h * 0.55); g.lineTo(w, 0); g.lineTo(w, h * 0.2); g.lineTo(0, h * 0.8); g.fill();
      g.fillStyle = '#1d2328'; g.fillRect(0, h * 0.76, w, h * 0.24);              // spandrel
    } else {
      g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
      if (R() < 0.8) { const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, '#fff3d8'); grd.addColorStop(1, '#dfae68'); g.fillStyle = grd; g.fillRect(0, h * 0.06, w, h * 0.7); }
    }
    g.fillStyle = lit ? '#000' : '#15171a';
    g.fillRect(0, 0, 7, h); g.fillRect(w - 7, 0, 7, h); g.fillRect(w / 2 - 3, h * 0.25, 6, h * 0.5);
    g.fillRect(0, 0, w, 6); g.fillRect(0, h * 0.25, w, 6); g.fillRect(0, h * 0.75, w, 7); g.fillRect(0, h - 6, w, 6);
  }, { repeat: true });
}

// Coffered eave soffit: one tile = one coffer (u, v), a recessed square with shaded sides. lit: faint warm night glow.
function cofferTex_raw(lit = false) {
  return canvasTex(128, 128, (g, w, h) => {
    if (lit) { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = '#3a2c18'; g.fillRect(20, 20, 88, 88); return; }
    g.fillStyle = '#e7dfcc'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#c9bea6'; g.beginPath(); g.moveTo(10, 10); g.lineTo(118, 10); g.lineTo(100, 28); g.lineTo(28, 28); g.fill();
    g.fillStyle = '#d6ccb6'; g.beginPath(); g.moveTo(10, 10); g.lineTo(28, 28); g.lineTo(28, 100); g.lineTo(10, 118); g.fill();
    g.fillStyle = '#efe8d8'; g.beginPath(); g.moveTo(118, 10); g.lineTo(118, 118); g.lineTo(100, 100); g.lineTo(100, 28); g.fill();
    g.fillStyle = '#f4eee0'; g.beginPath(); g.moveTo(10, 118); g.lineTo(118, 118); g.lineTo(100, 100); g.lineTo(28, 100); g.fill();
    g.fillStyle = '#ece4d2'; g.fillRect(28, 28, 72, 72);
    g.fillStyle = 'rgba(90,80,60,0.18)'; g.fillRect(0, 0, w, 3); g.fillRect(0, 0, 3, h);
  });
}

// White/pale grey single-ply roof membrane with seams and grime; one tile = 4 m.
function roofTex_raw() {
  return canvasTex(256, 256, (g, w, h) => {
    const R = rng(12);
    g.fillStyle = '#dcdcd6'; g.fillRect(0, 0, w, h);
    speckle(g, w, h, R, 3000, [255, 255, 255], 0.10);
    for (let i = 0; i < 7; i++) { g.fillStyle = `rgba(110,104,92,${0.04 + R() * 0.05})`; g.beginPath(); g.ellipse(R() * w, R() * h, 20 + R() * 40, 10 + R() * 30, R() * 3, 0, 7); g.fill(); }
    g.fillStyle = 'rgba(120,116,104,0.25)'; for (let x = 0; x < w; x += 64) g.fillRect(x, 0, 2, h);
  });
}

// Railings (alpha): bars = true: the 1999 balconies' horizontal bars on posts; else the south balcony's pickets. One tile = 1.5 m x the rail height.
function railTex_raw(bars = true) {
  return canvasTex(192, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#2f3336';
    g.fillRect(0, 0, w, 7);                                                       // top rail
    if (bars) { for (let y = 16; y < h - 4; y += 11) g.fillRect(0, y, w, 4); g.fillRect(0, 0, 7, h); }
    else { for (let x = 4; x < w; x += 14) g.fillRect(x, 0, 4, h); g.fillRect(0, h - 8, w, 8); g.fillRect(0, 0, 8, h); }
  }, { srgb: true });
}

// Glass double door with sidelights and a transom, dark frames (one tile = the whole opening). lit = the emissive map.
function doorTex_raw(lit = false) {
  return canvasTex(192, 192, (g, w, h) => {
    if (lit) { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffe9bf'; g.fillRect(10, 10, w - 20, h - 20); }
    else {
      const grd = g.createLinearGradient(0, 0, w, h); grd.addColorStop(0, '#4f5f66'); grd.addColorStop(1, '#1c2429');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(210,200,180,0.18)'; g.fillRect(30, h * 0.35, w - 60, h * 0.6);
    }
    g.fillStyle = lit ? '#000' : '#1b1612';
    g.fillRect(0, 0, w, 9); g.fillRect(0, h - 8, w, 8); g.fillRect(0, 0, 9, h); g.fillRect(w - 9, 0, 9, h);
    g.fillRect(0, h * 0.22, w, 8); g.fillRect(w / 2 - 4, h * 0.22, 8, h); g.fillRect(w * 0.18, h * 0.22, 7, h); g.fillRect(w * 0.82 - 7, h * 0.22, 7, h);
    if (!lit) { g.fillStyle = '#b8a070'; g.fillRect(w / 2 - 14, h * 0.6, 6, 16); g.fillRect(w / 2 + 8, h * 0.6, 6, 16); }
  }, { repeat: false });
}

// Louvred plant screens on the roof; one tile = 1.2 m.
function louvreTex_raw() {
  return canvasTex(64, 64, (g, w, h) => {
    g.fillStyle = '#5a5c5a'; g.fillRect(0, 0, w, h);
    for (let y = 2; y < h; y += 8) { g.fillStyle = '#c2c3bd'; g.fillRect(0, y, w, 4); g.fillStyle = 'rgba(255,255,255,0.2)'; g.fillRect(0, y, w, 1); }
    g.fillStyle = '#a9aaa4'; g.fillRect(0, 0, 3, h);
  });
}

// The "McCone Henge" notice board under the west bay (a map and photos behind glass, dark frame).
function signTex_raw() {
  return canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = '#26221e'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#f2efe6'; g.fillRect(8, 8, w - 16, h - 16);
    g.fillStyle = '#7fb06e'; g.fillRect(120, 34, 80, 54);
    g.fillStyle = '#3a6fa0'; for (let i = 0; i < 6; i++) g.fillRect(16 + (i % 2) * 48, 20 + Math.floor(i / 2) * 32, 40, 24);
    g.fillStyle = '#555'; for (let y = 24; y < h - 16; y += 8) g.fillRect(210, y, 32, 3);
  }, { repeat: false });
}
