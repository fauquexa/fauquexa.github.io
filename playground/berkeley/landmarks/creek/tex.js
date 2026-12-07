// Canvas textures for the Strawberry Creek model (procedural only, no photos).
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';

function canvasTex(w, h, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
const cache = new Map();
const once = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };

// tileable ripple normal map for the water (sum of a few periodic waves, stretched along the flow = v)
export function waterNormalTex() {
  return once('waterN', () => canvasTex(256, 256, (g, w, h) => {
    const img = g.createImageData(w, h), R = rng(21), waves = [];
    for (let k = 0; k < 14; k++) waves.push([1 + (R() * 5 | 0), 1 + (R() * 9 | 0), R() * 6.283, 0.4 + R() * 0.8]);
    const H = (x, y) => { let s = 0; for (const [a, b, p, A] of waves) s += A * Math.sin(6.283 * (a * x / w + b * y / h) + p) / (a + b); return s; };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const dx = H(x + 1, y) - H(x - 1, y), dy = H(x, y + 1) - H(x, y - 1);
      const nx = -dx * 3, ny = -dy * 3, nz = 1, l = Math.hypot(nx, ny, nz), i = 4 * (y * w + x);
      img.data[i] = (nx / l * 0.5 + 0.5) * 255; img.data[i + 1] = (ny / l * 0.5 + 0.5) * 255; img.data[i + 2] = (nz / l * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, { srgb: false }));
}

// white water streaks (alpha) for the falls over check dams
export function foamTex() {
  return once('foam', () => canvasTex(128, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h); const R = rng(5);
    for (let k = 0; k < 260; k++) {
      const x = R() * w, y = R() * h, l = 10 + R() * 50;
      g.strokeStyle = `rgba(255,255,255,${0.25 + R() * 0.5})`; g.lineWidth = 1 + R() * 3;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (R() - 0.5) * 4, y + l); g.stroke();
    }
  }));
}

// random rubble masonry (dark grey-brown Berkeley creek stone with mortar), 1 tile = 2 m
export function rubbleTex() {
  return once('rubble', () => canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#5d5850'; g.fillRect(0, 0, w, h);
    const R = rng(33);
    for (let y = -20; y < h + 20; y += 36 + R() * 18) {
      for (let x = -20; x < w + 20;) {
        const sw = 40 + R() * 70, sh = 28 + R() * 30, l = 26 + R() * 22, hue = 25 + R() * 25;
        g.fillStyle = `hsl(${hue},${8 + R() * 10}%,${l}%)`;
        g.beginPath();
        const pts = 7; for (let k = 0; k < pts; k++) { const a = k / pts * 6.283, rr = 0.82 + R() * 0.18; g.lineTo(x + sw / 2 + Math.cos(a) * sw / 2 * rr, y + sh / 2 + Math.sin(a) * sh / 2 * rr); }
        g.closePath(); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.07)'; g.fillRect(x + sw * 0.2, y + 3, sw * 0.5, 4);
        x += sw + 3 + R() * 4;
      }
    }
    for (let k = 0; k < 2500; k++) { g.fillStyle = `rgba(${R() < 0.5 ? '0,0,0' : '255,255,240'},${R() * 0.08})`; g.fillRect(R() * w, R() * h, 2, 2); }
  }));
}

// mottled creek stone for boulders and cobbles
export function stoneTex() {
  return once('stone', () => canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#77716a'; g.fillRect(0, 0, w, h); const R = rng(8);
    for (let k = 0; k < 900; k++) { const l = 30 + R() * 35; g.fillStyle = `hsla(${20 + R() * 30},${6 + R() * 10}%,${l}%,0.35)`; g.beginPath(); g.arc(R() * w, R() * h, 2 + R() * 9, 0, 7); g.fill(); }
    for (let k = 0; k < 40; k++) { g.strokeStyle = 'rgba(30,28,25,0.35)'; g.lineWidth = 1; g.beginPath(); let x = R() * w, y = R() * h; g.moveTo(x, y); for (let j = 0; j < 5; j++) { x += (R() - 0.5) * 30; y += (R() - 0.5) * 30; g.lineTo(x, y); } g.stroke(); }
  }));
}

// creek-bank ground: oak/bay leaf litter, bare soil, small stones and some ivy (1 tile = 3.2 m on the ground mesh)
export function litterTex() {
  return once('litter', () => canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#6b5640'; g.fillRect(0, 0, w, h); const R = rng(41);
    for (let k = 0; k < 220; k++) { g.fillStyle = `rgba(${R() < 0.5 ? '40,30,20' : '140,120,95'},${0.08 + R() * 0.1})`; g.beginPath(); g.arc(R() * w, R() * h, 10 + R() * 40, 0, 7); g.fill(); }
    for (let k = 0; k < 2600; k++) {
      const x = R() * w, y = R() * h, l = 4 + R() * 9, a = R() * 6.28, hue = 22 + R() * 22, lt = 22 + R() * 30;
      g.fillStyle = `hsl(${hue},${30 + R() * 30}%,${lt}%)`; g.beginPath(); g.ellipse(x, y, l, l * 0.4, a, 0, 7); g.fill();
    }
    for (let k = 0; k < 160; k++) { g.fillStyle = `hsl(${30 + R() * 20},6%,${45 + R() * 25}%)`; g.beginPath(); g.ellipse(R() * w, R() * h, 3 + R() * 6, 2 + R() * 4, R() * 3, 0, 7); g.fill(); }
    for (let k = 0; k < 600; k++) { g.fillStyle = `hsl(${95 + R() * 30},${35 + R() * 20}%,${18 + R() * 14}%)`; g.beginPath(); g.ellipse(R() * w, R() * h, 4 + R() * 5, 3 + R() * 3, R() * 3, 0, 7); g.fill(); }
  }));
}

// Sather Bridge deck: red brick field with light concrete bands (big rectangles), 1 tile = 8 m
export function satherDeckTex() {
  return once('sather', () => canvasTex(1024, 1024, (g, w, h) => {
    const R = rng(4);
    g.fillStyle = '#a4594a'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 8) for (let x = (y / 8 & 1) * 12; x < w; x += 24) {
      g.fillStyle = `hsl(${6 + R() * 10},${32 + R() * 14}%,${36 + R() * 12}%)`; g.fillRect(x + 1, y + 1, 22, 6);
    }
    g.fillStyle = '#b9b3a8'; g.fillRect(0, 0, w, 26); g.fillRect(0, 0, 26, h); g.fillRect(w / 2, 0, 12, h);
    g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(0, 26, w, 2); g.fillRect(26, 0, 2, h);
  }));
}

// a clump of sword-fern fronds on one card (alpha)
export function fernTex() {
  return once('fern', () => canvasTex(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h); const R = rng(17);
    for (let f = 0; f < 9; f++) {
      const a = -Math.PI / 2 + (f - 4) * 0.2 + (R() - 0.5) * 0.15, L = 150 + R() * 90, bx = w / 2, by = h;
      const col = `hsl(${105 + R() * 25},${40 + R() * 20}%,${20 + R() * 14}%)`;
      g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 3;
      g.beginPath(); g.moveTo(bx, by);
      const ex = bx + Math.cos(a) * L, ey = by + Math.sin(a) * L; g.quadraticCurveTo(bx + Math.cos(a) * L * 0.5, by + Math.sin(a) * L * 0.6 + 20, ex, ey); g.stroke();
      for (let t = 0.12; t < 0.98; t += 0.055) {
        const x = bx + (ex - bx) * t, y = by + (ey - by) * t + 20 * Math.sin(t * Math.PI) * 0.6, pl = 22 * (1 - t * 0.7);
        for (const s of [-1, 1]) { g.beginPath(); g.ellipse(x + s * Math.sin(a) * pl * 0.5, y - s * Math.cos(a) * pl * 0.5, pl * 0.55, 3.5, a + s * 1.2, 0, 7); g.fill(); }
      }
    }
  }));
}

// inscription plaque of the Class of 1923 Bridge (the text is the dedication recorded in OSM)
export function plaque1923Tex() {
  return once('p1923', () => canvasTex(512, 256, (g, w, h) => {
    g.fillStyle = '#6d5a3c'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#b89a63'; g.lineWidth = 8; g.strokeRect(10, 10, w - 20, h - 20);
    g.fillStyle = '#d6bd84'; g.textAlign = 'center'; g.font = 'bold 30px Georgia, serif';
    const lines = ['IN MEMORY OF HAPPY DAYS ON THE CAMPUS', 'AND IN APPRECIATION OF BENEFITS', 'RECEIVED FROM THEIR ALMA MATER', 'THE MEMBERS OF THE CLASS OF 1923', 'GIVE THIS BRIDGE TO THE UNIVERSITY'];
    lines.forEach((l, i) => { g.font = `${i === 3 ? 'bold ' : ''}21px Georgia, serif`; g.fillText(l, w / 2, 62 + i * 38); });
  }, { repeat: false }));
}
