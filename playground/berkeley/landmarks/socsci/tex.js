// Canvas textures for the Social Sciences Building (procedural, never photos): the cream infill of the central grid, the taupe
// panels of the 2000s end shear walls, punched windows, the tall ground-floor and wing windows, the lobby glazing in the east
// passage (blue mullions), blue-framed glass doors, the coral loggia wall with its perforated panels, the loggia railing (alpha)
// and the "SOCIAL SCIENCES" letters on the north entrance canopy. All memoised (../lib/texmemo.js): drawn once per argument list.
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';
export const stuccoTex = memoTex(stuccoTex_raw);
export const panelTex = memoTex(panelTex_raw);
export const winTex = memoTex(winTex_raw);
export const tallTex = memoTex(tallTex_raw);
export const lobbyTex = memoTex(lobbyTex_raw);
export const doorTex = memoTex(doorTex_raw);
export const perfTex = memoTex(perfTex_raw);
export const railTex = memoTex(railTex_raw);
export const signTex = memoTex(signTex_raw);
export const brickTex = memoTex(brickTex_raw);

function canvasTex(w, h, draw, { srgb = true, repeat = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; t.needsUpdate = true; return t;
}
const glassGrad = (g, h, lit) => {
  const gr = g.createLinearGradient(0, 0, 0, h);
  if (lit) { gr.addColorStop(0, '#ffefc8'); gr.addColorStop(1, '#e8b468'); }
  else { gr.addColorStop(0, '#71899a'); gr.addColorStop(0.5, '#34444f'); gr.addColorStop(1, '#1b232a'); }
  return gr;
};
function grain(g, w, h, R, n, dark, light) {
  for (let i = 0; i < n; i++) {
    const a = 0.025 + R() * 0.06, v = R() < 0.5 ? dark : light;
    g.fillStyle = `rgba(${v},${a})`; g.fillRect(R() * w, R() * h, 1 + R() * 2, 1 + R() * 2);
  }
}

// smooth painted concrete / stucco, one tile = 4 m x 4 m (UVs are metres): grain and faint streaks only
function stuccoTex_raw({ seed = 3, base = [230, 226, 212] } = {}) {
  return canvasTex(256, 256, (g, w, h) => {
    const R = rng(seed);
    g.fillStyle = `rgb(${base.join(',')})`; g.fillRect(0, 0, w, h);
    grain(g, w, h, R, 2600, '90,86,76', '255,253,246');
    for (let i = 0; i < 6; i++) {
      const x = R() * w, y = R() * h, L = 40 + R() * 120, gr = g.createLinearGradient(0, y, 0, y + L);
      gr.addColorStop(0, 'rgba(90,84,72,0)'); gr.addColorStop(0.5, `rgba(90,84,72,${0.025 + R() * 0.03})`); gr.addColorStop(1, 'rgba(90,84,72,0)');
      g.fillStyle = gr; g.fillRect(x, y, 2 + R() * 3, L);
    }
  });
}

// the taupe sand-finished panels of the end shear walls (2000s seismic work): one tile = colW m wide by one storey; joint at the
// floor line and a vertical joint between window columns (photos sv_W_end_SW, sv_E_face)
function panelTex_raw({ seed = 5, base = [168, 160, 145] } = {}) {
  return canvasTex(256, 280, (g, w, h) => {
    const R = rng(seed);
    g.fillStyle = `rgb(${base.join(',')})`; g.fillRect(0, 0, w, h);
    grain(g, w, h, R, 5000, '70,66,58', '235,230,218');
    g.fillStyle = 'rgba(60,56,48,0.55)'; g.fillRect(0, h - 3, w, 3); g.fillRect(0, 0, 2, h);
    g.fillStyle = 'rgba(235,230,218,0.25)'; g.fillRect(0, h - 5, w, 2); g.fillRect(2, 0, 2, h);
  });
}

// a punched window, UV 0..1 over the glass: dark frame, one mullion, a transom low down (photos sv_S_face_grid, flickr_f18)
function winTex_raw({ lit = false, seed = 5, mull = 1, blinds = false } = {}) {
  return canvasTex(128, 128, (g, w, h) => {
    const R = rng(seed);
    g.fillStyle = glassGrad(g, h, lit); g.fillRect(0, 0, w, h);
    if (!lit) { g.fillStyle = 'rgba(205,222,235,0.15)'; g.beginPath(); g.moveTo(0, h * 0.3); g.lineTo(w, 0); g.lineTo(w, h * 0.3); g.lineTo(0, h * 0.62); g.fill(); }
    else { g.fillStyle = 'rgba(255,252,235,0.6)'; g.fillRect(w * (0.1 + R() * 0.3), h * 0.06, w * 0.4, h * 0.05); g.fillStyle = 'rgba(100,60,20,0.25)'; g.fillRect(0, h * 0.68, w, h * 0.32); }
    if (blinds) { g.fillStyle = lit ? 'rgba(255,240,205,0.55)' : 'rgba(200,205,205,0.55)'; for (let y = 4; y < h * (0.35 + R() * 0.5); y += 4) g.fillRect(4, y, w - 8, 2); }
    g.fillStyle = lit ? '#4a3a22' : '#2c3238';
    g.fillRect(0, 0, w, 6); g.fillRect(0, h - 7, w, 7); g.fillRect(0, 0, 6, h); g.fillRect(w - 6, 0, 6, h);
    for (let i = 1; i <= mull; i++) g.fillRect(i * w / (mull + 1) - 3, 0, 6, h);
    g.fillRect(0, h * 0.7 - 3, w, 5);
  }, { repeat: false });
}

// tall window of the ground floor and the low wings (about 1.6 m x 4 m): dark glass, transom bars, a vent band low down
function tallTex_raw({ lit = false, seed = 7 } = {}) {
  return canvasTex(128, 320, (g, w, h) => {
    const R = rng(seed);
    g.fillStyle = glassGrad(g, h, lit); g.fillRect(0, 0, w, h);
    if (!lit) { g.fillStyle = 'rgba(205,222,235,0.12)'; g.beginPath(); g.moveTo(0, h * 0.15); g.lineTo(w, 0); g.lineTo(w, h * 0.2); g.lineTo(0, h * 0.42); g.fill(); }
    else { g.fillStyle = 'rgba(255,250,230,0.5)'; g.fillRect(w * 0.15, h * 0.05, w * 0.6, h * 0.02); }
    g.fillStyle = lit ? '#4a3a22' : '#2a3036';
    g.fillRect(0, 0, w, 7); g.fillRect(0, h - 8, w, 8); g.fillRect(0, 0, 7, h); g.fillRect(w - 7, 0, 7, h);
    g.fillRect(0, h * 0.62, w, 6);
    g.fillStyle = lit ? 'rgba(80,60,30,0.6)' : 'rgba(60,66,70,0.9)';
    for (let y = h * 0.66; y < h * 0.8; y += 5) g.fillRect(7, y, w - 14, 2.5);   // the louvred vent band (photo sv_S_face_grid)
    void R;
  }, { repeat: false });
}

// lobby glazing along the west side of the east passage: big lights in blue mullions, a sill and a transom (photos sv_tunnel_in_*)
function lobbyTex_raw({ lit = false } = {}) {
  return canvasTex(256, 192, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    if (lit) { gr.addColorStop(0, '#fff0cf'); gr.addColorStop(1, '#e9c487'); } else { gr.addColorStop(0, '#8fa1ac'); gr.addColorStop(0.55, '#53646f'); gr.addColorStop(1, '#2e3a42'); }
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    if (!lit) { g.fillStyle = 'rgba(230,236,240,0.16)'; g.beginPath(); g.moveTo(0, h * 0.2); g.lineTo(w * 0.6, 0); g.lineTo(w, 0); g.lineTo(0, h * 0.7); g.fill(); }
    g.fillStyle = '#2f62a8';
    g.fillRect(0, 0, 8, h); g.fillRect(w / 2 - 4, 0, 8, h); g.fillRect(w - 8, 0, 8, h);
    g.fillRect(0, 0, w, 7); g.fillRect(0, h * 0.5 - 4, w, 8); g.fillRect(0, h - 9, w, 9);
  });
}

// a pair of glass doors in blue frames, with a transom light over them (photos dac_barrowshfaentrance, sv_N_entrance_steps)
function doorTex_raw({ lit = false } = {}) {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = lit ? '#f1d9a6' : '#2b3741'; g.fillRect(0, 0, w, h);
    if (!lit) { g.fillStyle = 'rgba(200,215,225,0.14)'; g.fillRect(0, h * 0.15, w, h * 0.3); }
    g.fillStyle = '#2459a8';
    g.fillRect(0, 0, 12, h); g.fillRect(w - 12, 0, 12, h); g.fillRect(w / 2 - 7, 0, 14, h); g.fillRect(0, 0, w, 12); g.fillRect(0, h * 0.2, w, 10);
    g.fillRect(0, h - 22, w, 22);
    g.fillStyle = '#c9ced2'; g.fillRect(w * 0.12, h * 0.6, w * 0.3, 6); g.fillRect(w * 0.58, h * 0.6, w * 0.3, 6);   // push bars
  }, { repeat: false });
}

// the coral loggia wall (tile = one 6.94 m bay by the 3.7 m loggia): plain, or the panel with its rows of small square holes
// (photos dac_barrowsbuilding, flickr_f18)
function perfTex_raw({ holes = false, seed = 9 } = {}) {
  return canvasTex(256, 136, (g, w, h) => {
    const R = rng(seed);
    g.fillStyle = 'rgb(214,92,74)'; g.fillRect(0, 0, w, h);
    grain(g, w, h, R, 1400, '120,40,30', '255,190,170');
    if (holes) {
      g.fillStyle = 'rgba(70,24,20,0.9)';
      const cols = 7, x0 = w * 0.33, dx = (w * 0.34) / (cols - 1);
      for (let c = 0; c < cols; c++) for (let r = 0; r < 5; r++) if ((c + r) % 2 === 0 || R() < 0.3) g.fillRect(x0 + c * dx - 3, h * 0.12 + r * h * 0.13 + (c % 2) * 6, 6, 9);
    }
  });
}

// loggia railing: black steel top rail, bottom rail and close vertical bars (alpha), tile = 2 m
function railTex_raw() {
  return canvasTex(256, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#1b1d1f';
    g.fillRect(0, 0, w, 10); g.fillRect(0, h - 14, w, 8);
    for (let x = 4; x < w; x += 16) g.fillRect(x, 0, 4, h - 6);
  }, { srgb: true });
}

// "SOCIAL SCIENCES" in dark bronze letters on the canopy beam (photo sv_N_entrance_steps); alpha
function signTex_raw({ text = 'SOCIAL SCIENCES' } = {}) {
  return canvasTex(1024, 96, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#3b352d';
    g.font = 'bold 62px Georgia, "Times New Roman", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (g.letterSpacing !== undefined) g.letterSpacing = '10px';
    g.fillText(text, w / 2, h / 2 + 3);
  }, { repeat: false });
}

// red brick edging (passage and walks), tile = 1 m
function brickTex_raw() {
  return canvasTex(128, 128, (g, w, h) => {
    const R = rng(21);
    g.fillStyle = '#8c5a4c'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 8; r++) for (let c = 0; c < 4; c++) {
      const x = c * 32 + (r % 2) * 16, y = r * 16, k = 0.85 + R() * 0.3;
      g.fillStyle = `rgb(${Math.round(160 * k)},${Math.round(84 * k)},${Math.round(66 * k)})`; g.fillRect(x + 1, y + 1, 30, 14); if (x + 32 > w) g.fillRect(x - w + 1, y + 1, 30, 14);
    }
  });
}
