// Canvas textures for the Campanile Way area (no photo textures). Memoised: one canvas for the day, dusk and night builds.
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';

export const gridPlazaTex = memoTex(gridPlazaTex_raw);
export const brickBandTex = memoTex(brickBandTex_raw);
export const ivyTex = memoTex(ivyTex_raw);
export const bannerTex = memoTex(bannerTex_raw);

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function toTex(c, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}
const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));

// The esplanade west of South Hall Road: pale concrete squares framed by red-brick bands (refs: Commons "UC-Berkeley-032",
// "-033", the aerial). One texture tile = one grid period: PERIOD m, the band (BAND m wide, bricks laid along it) on the
// tile's left and top edges, so repeating tiles give the full grid.
export const PLAZA_PERIOD = 4.0, PLAZA_BAND = 0.32;
function gridPlazaTex_raw(seed = 7) {
  const S = 1024, c = canvas(S, S), g = c.getContext('2d'), R = rng(seed), px = S / PLAZA_PERIOD, bw = PLAZA_BAND * px;
  // concrete: warm pale grey with a broom finish, a few stains, a scored joint across the middle
  g.fillStyle = 'rgb(192,183,168)'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 26; i++) { const x = R() * S, y = R() * S, r = 40 + R() * 160, k = (R() - 0.5) * 16; g.fillStyle = `rgba(${clamp(186 + k)},${clamp(178 + k)},${clamp(163 + k)},0.35)`; g.beginPath(); g.arc(x, y, r, 0, 6.28); g.fill(); }
  for (let i = 0; i < 60000; i++) { const k = (R() - 0.5) * 46, s = 0.8 + R() * 1.6; g.fillStyle = `rgba(${clamp(190 + k)},${clamp(181 + k)},${clamp(166 + k)},0.55)`; g.fillRect(R() * S, R() * S, s, s); }
  g.strokeStyle = 'rgba(120,112,100,0.35)'; g.lineWidth = 2;
  for (const t of [0.5]) { g.beginPath(); g.moveTo(bw, bw + (S - bw) * t); g.lineTo(S, bw + (S - bw) * t); g.stroke(); g.beginPath(); g.moveTo(bw + (S - bw) * t, bw); g.lineTo(bw + (S - bw) * t, S); g.stroke(); }
  // brick bands: bricks 0.2 x 0.1 m laid lengthwise along each band, two courses... four courses across a 0.42 band
  const brick = (x, y, w, h) => { const t = R(), base = t < 0.18 ? [132, 74, 60] : t < 0.4 ? [164, 98, 80] : [150, 88, 72], j = (R() - 0.5) * 22; g.fillStyle = `rgb(${clamp(base[0] + j)},${clamp(base[1] + j * 0.7)},${clamp(base[2] + j * 0.6)})`; g.fillRect(x + 1.5, y + 1.5, w - 3, h - 3); };
  g.fillStyle = '#8c8276'; g.fillRect(0, 0, S, bw); g.fillRect(0, 0, bw, S);
  const L = 0.2 * px, Wd = bw / 3;
  for (let r = 0; r < 3; r++) for (let k = -1; k * L < S; k++) brick(k * L + (r % 2) * L / 2, r * Wd, L, Wd);              // top band, along x
  for (let r = 0; r < 3; r++) for (let k = -1; k * L < S; k++) { const y = k * L + (r % 2) * L / 2; if (y + L > bw) brick(r * Wd, Math.max(y, bw - 1), Wd, L); }   // left band, along y
  for (let i = 0; i < 6000; i++) { const v = (R() - 0.5) * 40; g.fillStyle = `rgba(${v > 0 ? '255,240,220' : '20,10,0'},${Math.abs(v) / 420})`; g.fillRect(R() * S, R() * S, 2, 2); }
  return toTex(c);
}

// brick band / brick steps: stretchers along u (0.2 x 0.1 m); 512 px = 1.6 m
function brickBandTex_raw(seed = 11) {
  const S = 512, c = canvas(S, S), g = c.getContext('2d'), R = rng(seed), px = S / 1.6, bw = 0.2 * px, bh = 0.1 * px;
  g.fillStyle = '#93887c'; g.fillRect(0, 0, S, S);
  for (let r = 0; r * bh < S; r++) for (let k = -1; k * bw < S; k++) {
    const x = k * bw + (r % 2) * bw / 2, y = r * bh, t = R();
    const base = t < 0.15 ? [136, 62, 48] : t < 0.35 ? [178, 88, 66] : [160, 76, 58], j = (R() - 0.5) * 22;
    g.fillStyle = `rgb(${clamp(base[0] + j)},${clamp(base[1] + j * 0.7)},${clamp(base[2] + j * 0.6)})`;
    g.fillRect(x + 1.3, y + 1.3, bw - 2.6, bh - 2.6);
  }
  return toTex(c);
}

// ivy / low ground cover in the planters and building beds; 512 px = 2 m
function ivyTex_raw(seed = 17) {
  const S = 512, c = canvas(S, S), g = c.getContext('2d'), R = rng(seed);
  g.fillStyle = 'rgb(34,50,28)'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 5200; i++) {
    const x = R() * S, y = R() * S, r = 4 + R() * 9, k = (R() - 0.5) * 50, t = R();
    g.fillStyle = t < 0.3 ? `rgb(${clamp(38 + k)},${clamp(60 + k)},${clamp(30 + k * 0.5)})` : t < 0.85 ? `rgb(${clamp(52 + k)},${clamp(80 + k)},${clamp(40 + k * 0.5)})` : `rgb(${clamp(72 + k)},${clamp(100 + k)},${clamp(50 + k * 0.5)})`;
    g.save(); g.translate(x, y); g.rotate(R() * 6.28); g.beginPath(); g.ellipse(0, 0, r, r * 0.7, 0, 0, 6.28); g.fill(); g.restore();
  }
  return toTex(c);
}

// the blue-and-gold Cal banners on the Campanile Way lamp posts
function bannerTex_raw() {
  const c = canvas(128, 320), g = c.getContext('2d');
  g.fillStyle = '#003a70'; g.fillRect(0, 0, 128, 320);
  g.fillStyle = '#fdb515'; g.fillRect(0, 286, 128, 10); g.fillRect(0, 24, 128, 6);
  g.font = 'bold italic 64px Georgia, serif'; g.textAlign = 'center'; g.fillText('Cal', 64, 170);
  return toTex(c);
}
