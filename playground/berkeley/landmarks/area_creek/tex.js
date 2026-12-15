// Canvas textures for the Strawberry Creek woodland (procedural only, no photos). 1 tile = 4 m on the ground.
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';

function canvasTex(w, h, draw, { srgb = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
const cache = new Map();
const once = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };
// draw a shape at x, y and at its wrapped copies, so the tile repeats without seams
const wrap = (w, h, x, y, r, f) => { for (const dx of [0, -w, w]) for (const dy of [0, -h, h]) if (x + dx > -r && x + dx < w + r && y + dy > -r && y + dy < h + r) f(x + dx, y + dy); };

// oak and bay leaf litter on dark soil, with twigs (under the broadleaf trees of the creek banks)
export function leafLitterTex() {
  return once('leaf', () => canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#4a3a2a'; g.fillRect(0, 0, w, h); const R = rng(91);
    for (let k = 0; k < 160; k++) { const c = R() < 0.5 ? '30,22,14' : '120,100,72'; wrap(w, h, R() * w, R() * h, 50, (x, y) => { g.fillStyle = `rgba(${c},${0.08 + R() * 0.1})`; g.beginPath(); g.arc(x, y, 12 + R() * 36, 0, 7); g.fill(); }); }
    for (let k = 0; k < 3200; k++) {
      const x = R() * w, y = R() * h, l = 4 + R() * 8, a = R() * 6.28, hue = 20 + R() * 26, lt = 20 + R() * 28, s = 25 + R() * 35;
      wrap(w, h, x, y, 14, (X, Y) => { g.fillStyle = `hsl(${hue},${s}%,${lt}%)`; g.beginPath(); g.ellipse(X, Y, l, l * 0.42, a, 0, 7); g.fill(); });
    }
    g.lineWidth = 1.6;
    for (let k = 0; k < 70; k++) { const x = R() * w, y = R() * h, a = R() * 6.28, L = 14 + R() * 40; wrap(w, h, x, y, 60, (X, Y) => { g.strokeStyle = `hsl(28,25%,${18 + R() * 16}%)`; g.beginPath(); g.moveTo(X, Y); g.lineTo(X + Math.cos(a) * L, Y + Math.sin(a) * L); g.stroke(); }); }
  }));
}
// redwood duff: fine red-brown needles and small cones
export function duffTex() {
  return once('duff', () => canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#5a3424'; g.fillRect(0, 0, w, h); const R = rng(57);
    for (let k = 0; k < 120; k++) { const c = R() < 0.5 ? '40,18,10' : '140,80,50'; wrap(w, h, R() * w, R() * h, 50, (x, y) => { g.fillStyle = `rgba(${c},${0.08 + R() * 0.08})`; g.beginPath(); g.arc(x, y, 14 + R() * 40, 0, 7); g.fill(); }); }
    g.lineWidth = 1.3;
    for (let k = 0; k < 7000; k++) {
      const x = R() * w, y = R() * h, a = R() * 6.28, L = 3 + R() * 7;
      wrap(w, h, x, y, 10, (X, Y) => { g.strokeStyle = `hsl(${12 + R() * 16},${35 + R() * 25}%,${18 + R() * 26}%)`; g.beginPath(); g.moveTo(X, Y); g.lineTo(X + Math.cos(a) * L, Y + Math.sin(a) * L); g.stroke(); });
    }
    for (let k = 0; k < 40; k++) wrap(w, h, R() * w, R() * h, 8, (x, y) => { g.fillStyle = `hsl(20,35%,${16 + R() * 10}%)`; g.beginPath(); g.ellipse(x, y, 4, 3, R() * 3, 0, 7); g.fill(); });
  }));
}
// eucalyptus floor: long curled strips of shed bark (tan, grey, pink-brown) over sickle leaves and dry soil
export function eucLitterTex() {
  return once('euc', () => canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#6b5a46'; g.fillRect(0, 0, w, h); const R = rng(23);
    for (let k = 0; k < 140; k++) { const c = R() < 0.5 ? '50,40,30' : '150,130,105'; wrap(w, h, R() * w, R() * h, 50, (x, y) => { g.fillStyle = `rgba(${c},${0.08 + R() * 0.1})`; g.beginPath(); g.arc(x, y, 14 + R() * 40, 0, 7); g.fill(); }); }
    for (let k = 0; k < 1500; k++) {                       // leaves: long thin crescents, grey-green to brown
      const x = R() * w, y = R() * h, a = R() * 6.28, l = 7 + R() * 9, hue = 30 + R() * 50, lt = 28 + R() * 22;
      wrap(w, h, x, y, 18, (X, Y) => { g.fillStyle = `hsl(${hue},${12 + R() * 18}%,${lt}%)`; g.beginPath(); g.ellipse(X, Y, l, l * 0.18, a, 0, 7); g.fill(); });
    }
    for (let k = 0; k < 420; k++) {                        // bark strips: short curls, muted
      const x = R() * w, y = R() * h, a = R() * 6.28, L = 12 + R() * 40, wd = 2 + R() * 4, lt = 34 + R() * 20;
      wrap(w, h, x, y, 60, (X, Y) => {
        g.save(); g.translate(X, Y); g.rotate(a);
        g.fillStyle = `hsla(${18 + R() * 22},${12 + R() * 16}%,${lt}%,0.85)`; g.fillRect(0, -wd / 2, L, wd);
        g.fillStyle = 'rgba(30,20,10,0.25)'; g.fillRect(0, wd / 2 - 1, L, 1.2); g.restore();
      });
    }
    for (let k = 0; k < 900; k++) {                        // more leaves on top
      const x = R() * w, y = R() * h, a = R() * 6.28, l = 6 + R() * 8;
      wrap(w, h, x, y, 16, (X, Y) => { g.fillStyle = `hsl(${30 + R() * 30},${10 + R() * 15}%,${26 + R() * 18}%)`; g.beginPath(); g.ellipse(X, Y, l, l * 0.2, a, 0, 7); g.fill(); });
    }
  }));
}
// English ivy carpet: overlapping glossy dark leaves (the ground cover of most creek banks, refs StrawberryCreek1/2/5)
export function ivyTex() {
  return once('ivy', () => canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#16260f'; g.fillRect(0, 0, w, h); const R = rng(11);
    for (let k = 0; k < 1700; k++) {
      const x = R() * w, y = R() * h, s = 7 + R() * 9, a = R() * 6.28, lt = 16 + R() * 20, hue = 95 + R() * 25;
      wrap(w, h, x, y, 20, (X, Y) => {
        g.save(); g.translate(X, Y); g.rotate(a);
        g.fillStyle = `hsl(${hue},${30 + R() * 25}%,${lt}%)`;
        g.beginPath(); g.moveTo(0, -s); g.lineTo(s * 0.55, -s * 0.2); g.lineTo(s * 0.9, s * 0.2); g.lineTo(s * 0.35, s * 0.35); g.lineTo(0, s * 0.9); g.lineTo(-s * 0.35, s * 0.35); g.lineTo(-s * 0.9, s * 0.2); g.lineTo(-s * 0.55, -s * 0.2); g.closePath(); g.fill();
        g.strokeStyle = `hsla(80,25%,${lt + 18}%,0.5)`; g.lineWidth = 0.8; g.beginPath(); g.moveTo(0, -s * 0.8); g.lineTo(0, s * 0.7); g.stroke();
        g.restore();
      });
    }
  }));
}
