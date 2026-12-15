// Canvas textures for the Grimes Engineering Center (procedural only, no photo textures). All memoised (lib/texmemo.js).
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';

export const concreteTex = memoTex(concreteTex_raw);
export const curtainTex = memoTex(curtainTex_raw);
export const storeTex = memoTex(storeTex_raw);
export const panelTex = memoTex(panelTex_raw);
export const paverTex = memoTex(paverTex_raw);
export const louvreTex = memoTex(louvreTex_raw);
export const railTex = memoTex(railTex_raw);
export const roofTex = memoTex(roofTex_raw);
export const ivyTex = memoTex(ivyTex_raw);
export const letterTex = memoTex(letterTex_raw);

function canvasTex(w, h, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
const speckle = (g, w, h, R, n, rgb, a) => { for (let i = 0; i < n; i++) { const v = (R() - 0.5) * 2; g.fillStyle = `rgba(${v > 0 ? rgb[0] : 40},${v > 0 ? rgb[1] : 38},${v > 0 ? rgb[2] : 34},${Math.abs(v) * a})`; g.fillRect(R() * w, R() * h, 1 + R() * 2.5, 1 + R() * 2.5); } };

// The 1980 Bechtel base: pale board-marked concrete in 1.2 x 2.4 m form panels with tie holes (ref c_overview). One tile = 4.8 x 2.4 m.
function concreteTex_raw(seed = 3) {
  return canvasTex(512, 256, (g, w, h) => {
    const R = rng(seed);
    g.fillStyle = '#c9c7c0'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i++) { g.fillStyle = `rgba(${150 + R() * 40},${148 + R() * 36},${140 + R() * 30},${0.12 + R() * 0.12})`; g.fillRect(i * w / 4, 0, w / 4, h); }   // panel-to-panel shade
    speckle(g, w, h, R, 2600, [235, 232, 224], 0.14);
    for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(90,88,80,${0.03 + R() * 0.05})`; g.fillRect(R() * w, 0, 2 + R() * 5, h); }       // streaks
    g.fillStyle = 'rgba(80,78,72,0.45)';
    for (let i = 0; i <= 4; i++) g.fillRect(Math.min(w - 2, i * w / 4), 0, 2, h);
    g.fillRect(0, 0, w, 2); g.fillRect(0, h / 2, w, 1);
    g.fillStyle = 'rgba(60,58,54,0.55)';
    for (let i = 0; i < 4; i++) for (const fx of [0.25, 0.75]) for (const fy of [0.25, 0.75]) { g.beginPath(); g.arc((i + fx) * w / 4, fy * h, 2.2, 0, 7); g.fill(); }
  });
}

// The pavilion's curtain wall: one tile = one structural bay (5.2 m, four 1.3 m panes) x one storey. White mullions, a white
// slab-edge band at the floor, the interior behind (ceiling light strip, desks, people). lit = the emissive map (night).
function curtainTex_raw({ lit = false, seed = 4, top = false } = {}) {
  return canvasTex(512, 448, (g, w, h) => {
    const R = rng(seed + (top ? 7 : 0));
    if (!lit) {
      const grd = g.createLinearGradient(0, 0, w * 0.2, h); grd.addColorStop(0, '#9fb6c4'); grd.addColorStop(0.55, '#6d8594'); grd.addColorStop(1, '#4b5d68');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(238,236,228,0.55)'; g.fillRect(0, h * 0.05, w, h * 0.05);                  // ceiling, light strip
      g.fillStyle = 'rgba(255,250,235,0.5)'; for (let x = 20; x < w; x += 96) g.fillRect(x, h * 0.07, 50, 5);
      g.fillStyle = 'rgba(190,170,140,0.35)'; g.fillRect(0, h * 0.86, w, h * 0.1);                    // floor
      for (let i = 0; i < 5; i++) { g.fillStyle = `rgba(${200 + R() * 40},${190 + R() * 40},${170 + R() * 40},${0.18 + R() * 0.15})`; g.fillRect(R() * w, h * 0.66, 40 + R() * 70, h * 0.12); }   // desks
      for (let i = 0; i < 3; i++) { const x = R() * w; g.fillStyle = `rgba(${40 + R() * 60},${40 + R() * 50},${50 + R() * 60},0.22)`; g.fillRect(x, h * 0.56, 18, h * 0.29); g.beginPath(); g.arc(x + 9, h * 0.53, 8, 0, 7); g.fill(); }   // people (faint)
      g.fillStyle = 'rgba(235,245,255,0.16)'; g.beginPath(); g.moveTo(0, h * 0.75); g.lineTo(w * 0.6, 0); g.lineTo(w * 0.85, 0); g.lineTo(0, h); g.fill();   // sky reflection
    } else {
      const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, '#fff8e6'); grd.addColorStop(0.5, '#f3dcae'); grd.addColorStop(1, '#d9b47a');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 4; i++) { const x = R() * w; g.fillStyle = 'rgba(60,40,20,0.55)'; g.fillRect(x, h * 0.55, 12, h * 0.3); g.beginPath(); g.arc(x + 6, h * 0.52, 7, 0, 7); g.fill(); }
    }
    g.fillStyle = lit ? '#000' : '#eef0ef';
    for (let i = 0; i <= 4; i++) g.fillRect(Math.min(w - 6, Math.max(0, i * w / 4 - 3)), 0, 6, h);   // mullions
    g.fillRect(0, h - 36, w, 36);                                                                         // slab edge / sill band
    g.fillRect(0, 0, w, 6);
    if (!lit) { g.fillStyle = 'rgba(120,124,124,0.5)'; g.fillRect(0, h - 37, w, 2); }
  }, { repeat: true });
}

// Ground-floor storefront (L2) under the terrace: darker glass, 1.3 m panes, a transom at 2.6 m. One tile = 5.2 m x 3.3 m.
function storeTex_raw({ lit = false, seed = 9 } = {}) {
  return canvasTex(512, 320, (g, w, h) => {
    const R = rng(seed);
    if (!lit) {
      const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, '#3d4a52'); grd.addColorStop(1, '#5d6a70');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 6; i++) { g.fillStyle = `rgba(220,215,200,${0.08 + R() * 0.12})`; g.fillRect(R() * w, h * 0.3, 30 + R() * 80, h * 0.6); }
      g.fillStyle = 'rgba(255,250,230,0.35)'; for (let x = 30; x < w; x += 128) g.fillRect(x, h * 0.04, 60, 4);
    } else {
      const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, '#fff2d4'); grd.addColorStop(1, '#e0b878');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
    }
    g.fillStyle = lit ? '#000' : '#d8dbda';
    for (let i = 0; i <= 4; i++) g.fillRect(Math.min(w - 5, Math.max(0, i * w / 4 - 2)), 0, 5, h);
    g.fillRect(0, h * 0.2, w, 4); g.fillRect(0, h - 6, w, 6);
  }, { repeat: true });
}

// White aluminium panels (the band over the storefront, the pavilion's spandrels): 3 m x 1.2 m panels, fine joints.
function panelTex_raw() {
  return canvasTex(256, 128, (g, w, h) => {
    const R = rng(21);
    g.fillStyle = '#e7e9e8'; g.fillRect(0, 0, w, h);
    speckle(g, w, h, R, 500, [255, 255, 255], 0.06);
    const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, 'rgba(255,255,255,0.10)'); grd.addColorStop(1, 'rgba(120,124,126,0.10)');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(70,74,78,0.55)'; g.fillRect(0, 0, w, 2); g.fillRect(0, 0, 2, h);
  });
}

// Terrace pavers: light grey concrete, 0.6 x 0.6 m, slight tone variation. One tile = 2.4 m.
function paverTex_raw() {
  return canvasTex(256, 256, (g, w, h) => {
    const R = rng(33);
    const n = 4, s = w / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const k = 196 + R() * 22; g.fillStyle = `rgb(${k},${k - 2},${k - 7})`; g.fillRect(i * s, j * s, s, s); }
    speckle(g, w, h, R, 2500, [240, 238, 232], 0.12);
    g.fillStyle = 'rgba(95,92,86,0.6)';
    for (let i = 0; i < n; i++) { g.fillRect(i * s, 0, 2, h); g.fillRect(0, i * s, w, 2); }
  });
}

// Canopy underside: white aluminium louvres (one tile = 1 m), with a recessed downlight per tile; lit = the emissive map.
function louvreTex_raw(lit = false) {
  return canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = lit ? '#000' : '#e3e5e3'; g.fillRect(0, 0, w, h);
    if (!lit) { g.fillStyle = 'rgba(110,116,120,0.35)'; for (let y = 0; y < h; y += 16) g.fillRect(0, y, w, 4); }
    g.fillStyle = lit ? '#ffe7b8' : '#9a9c9a'; g.beginPath(); g.arc(w / 2, h / 2, 6, 0, 7); g.fill();
  });
}

// White picket railing (terrace edges, stairs): one tile = 1.2 m wide x 1.1 m high; transparent between pickets (alphaTest).
function railTex_raw() {
  return canvasTex(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#f1f2f0';
    for (let i = 0; i < 10; i++) g.fillRect(i * w / 10 + 6, 14, 9, h - 30);   // pickets, 12 cm apart
    g.fillRect(0, 0, w, 16); g.fillRect(0, h - 22, w, 14);                   // top and bottom rails
    g.fillStyle = '#c9ccca'; g.fillRect(0, 13, w, 3);
  }, { repeat: true });
}

// The canopy roof from above: white membrane, seams every 5.2 m (the bays) and a little grime. One tile = 5.2 m.
function roofTex_raw() {
  return canvasTex(256, 256, (g, w, h) => {
    const R = rng(12);
    g.fillStyle = '#eceae4'; g.fillRect(0, 0, w, h);
    speckle(g, w, h, R, 2500, [255, 255, 255], 0.10);
    for (let i = 0; i < 5; i++) { g.fillStyle = `rgba(120,112,96,${0.03 + R() * 0.04})`; g.beginPath(); g.ellipse(R() * w, R() * h, 20 + R() * 40, 10 + R() * 30, R() * 3, 0, 7); g.fill(); }
    g.fillStyle = 'rgba(140,138,128,0.35)'; g.fillRect(0, 0, w, 3); g.fillRect(0, 0, 3, h);
  });
}

// Ivy hanging over the base's concrete parapet (ref: the SOM rendering): dark green, ragged lower edge. Alpha-tested.
function ivyTex_raw() {
  return canvasTex(256, 128, (g, w, h) => {
    const R = rng(44);
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      const x = R() * w, y = Math.pow(R(), 1.6) * h * (0.55 + 0.45 * Math.abs(Math.sin(x * 0.05 + R())));
      const k = R(); g.fillStyle = `rgb(${40 + k * 40},${70 + k * 50},${30 + k * 25})`;
      g.beginPath(); g.arc(x, y, 3 + R() * 4, 0, 7); g.fill();
    }
  }, { repeat: true });
}

// "GRIMES ENGINEERING CENTER" in brushed metal letters on the white band (ref open_ribbon). Not repeating.
function letterTex_raw() {
  return canvasTex(1024, 64, (g, w, h) => {
    g.fillStyle = '#e7e9e8'; g.fillRect(0, 0, w, h);
    g.font = '600 40px system-ui, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const s = 'G R I M E S   E N G I N E E R I N G   C E N T E R';
    g.fillStyle = 'rgba(60,62,64,0.35)'; g.fillText(s, w / 2 + 2, h / 2 + 3);
    g.fillStyle = '#8d9193'; g.fillText(s, w / 2, h / 2);
  }, { repeat: false });
}
