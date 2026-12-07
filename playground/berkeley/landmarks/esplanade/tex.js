// Canvas textures for the esplanade landscape (no photo textures).
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';
// memoised per distinct argument list; callers get clones that share the drawn canvas (see lib/texmemo.js)
export const speckleTex = memoTex(speckleTex_raw);
export const accessTex = memoTex(accessTex_raw);
export const sprayTex = memoTex(sprayTex_raw);
export const inscTex = memoTex(inscTex_raw);
export const signTex = memoTex(signTex_raw);

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function toTex(c, { srgb = true, repeat = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; return t;
}
// speckled ground: decomposed granite (tan) or bark mulch (dark brown); 512 px = 2 m
function speckleTex_raw(kind = 'dg', seed = 3) {
  const c = canvas(512, 512), g = c.getContext('2d'), R = rng(seed);
  const base = kind === 'dg' ? [176, 150, 116] : kind === 'mulch' ? [74, 56, 40] : [70, 66, 60];
  g.fillStyle = `rgb(${base})`; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 26000; i++) {
    const x = R() * 512, y = R() * 512, k = (R() - 0.5) * (kind === 'mulch' ? 70 : 55), s = kind === 'mulch' ? 1 + R() * 4 : 0.8 + R() * 2.2;
    g.fillStyle = `rgb(${base.map((v) => Math.max(0, Math.min(255, v + k)))})`;
    if (kind === 'mulch') { g.save(); g.translate(x, y); g.rotate(R() * 6.28); g.fillRect(-s * 1.8, -s * 0.4, s * 3.6, s * 0.8); g.restore(); } else g.fillRect(x, y, s, s);
  }
  return toTex(c);
}
// blue disabled-parking pavement symbol (wheelchair) on a blue square, 256 px
function accessTex_raw() {
  const c = canvas(256, 256), g = c.getContext('2d');
  g.fillStyle = '#1f5fb0'; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#f4f6fa'; g.fillStyle = '#f4f6fa'; g.lineWidth = 16; g.lineCap = 'round';
  g.beginPath(); g.arc(118, 52, 17, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.moveTo(112, 82); g.lineTo(108, 150); g.lineTo(168, 150); g.lineTo(190, 205); g.stroke();
  g.beginPath(); g.moveTo(110, 112); g.lineTo(160, 112); g.stroke();
  g.lineWidth = 13; g.beginPath(); g.arc(112, 170, 46, Math.PI * 0.55, Math.PI * 1.75); g.stroke();
  g.strokeRect(10, 10, 236, 236);
  return toTex(c, { repeat: false });
}
// foliage spray for crossed cards (alpha-tested): 'needle' (conifer sprays) or 'leaf' (small evergreen leaves); 256 px
function sprayTex_raw(kind = 'needle', seed = 11) {
  const c = canvas(256, 256), g = c.getContext('2d'), R = rng(seed);
  g.lineCap = 'round';
  if (kind === 'needle') {
    for (let i = 0; i < 26; i++) {               // drooping fronds radiating from the centre
      const a = R() * Math.PI * 2, L = 70 + R() * 55; let x = 128, y = 128;
      for (let k = 0; k < 14; k++) {
        const nx = x + Math.cos(a) * L / 14, ny = y + Math.sin(a) * L / 14 + k * 0.5;
        g.strokeStyle = `hsl(${95 + R() * 25},${30 + R() * 20}%,${22 + R() * 16}%)`; g.lineWidth = 7 - k * 0.35;
        g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke();
        for (const s of [-1, 1]) { g.lineWidth = 2.2; g.beginPath(); g.moveTo(nx, ny); g.lineTo(nx + s * Math.sin(a) * 9 + Math.cos(a) * 6, ny - s * Math.cos(a) * 9 + Math.sin(a) * 6 + 3); g.stroke(); }
        x = nx; y = ny;
      }
    }
  } else {
    for (let i = 0; i < 700; i++) {
      const r = Math.sqrt(R()) * 112, a = R() * Math.PI * 2, x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r;
      g.fillStyle = `hsl(${80 + R() * 30},${28 + R() * 22}%,${16 + R() * 20 + (y < 128 ? 6 : 0)}%)`;
      g.beginPath(); g.ellipse(x, y, 4 + R() * 3, 2.5 + R() * 2, R() * 3, 0, 7); g.fill();
    }
  }
  return toTex(c, { repeat: false });
}
// the Mitchell Monument's cut inscription (shadowed letters on transparent), 512 x 232 px for 0.66 x 0.30 m
function inscTex_raw() {
  const c = canvas(512, 232), g = c.getContext('2d');
  g.font = '40px Georgia, serif'; g.textAlign = 'center';
  ['JOHN MITCHELL', 'WAS ARMORER FROM', '1895 TO 1904'].forEach((l, i) => {
    g.fillStyle = 'rgba(70,66,60,0.85)'; g.fillText(l, 256, 62 + i * 66);
    g.fillStyle = 'rgba(255,255,250,0.35)'; g.fillText(l, 257.5, 63.5 + i * 66);
  });
  return toTex(c, { repeat: false });
}
// street sign plate: disabled parking (blue/white) or a campus banner (blue with gold band)
function signTex_raw(kind = 'access') {
  const c = canvas(128, 192), g = c.getContext('2d');
  if (kind === 'access') {
    g.fillStyle = '#f2f2ee'; g.fillRect(0, 0, 128, 192);
    g.fillStyle = '#1f5fb0'; g.fillRect(10, 10, 108, 100);
    g.fillStyle = '#fff'; g.beginPath(); g.arc(60, 30, 8, 0, 7); g.fill();
    g.fillRect(55, 40, 9, 34); g.fillRect(55, 66, 30, 8); g.fillRect(78, 66, 8, 26);
    g.strokeStyle = '#fff'; g.lineWidth = 7; g.beginPath(); g.arc(56, 82, 20, 0.6, 3.8); g.stroke();
    g.fillStyle = '#1a1a1a'; for (let i = 0; i < 5; i++) g.fillRect(16, 122 + i * 13, 96 - (i % 2) * 22, 6);
  } else {
    g.fillStyle = '#163a6e'; g.fillRect(0, 0, 128, 192);
    g.fillStyle = '#f2b72e'; g.fillRect(0, 150, 128, 14);
    g.fillStyle = '#e8eef8'; g.font = 'bold 26px serif'; g.textAlign = 'center'; g.fillText('Berkeley', 64, 70);
    g.font = '15px serif'; g.fillStyle = '#f2b72e'; g.fillText('UNIVERSITY OF', 64, 100); g.fillText('CALIFORNIA', 64, 118);
  }
  return toTex(c, { repeat: false });
}
