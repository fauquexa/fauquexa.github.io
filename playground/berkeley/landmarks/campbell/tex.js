// Canvas textures for Campbell Hall (procedural): sand-blasted precast panels, punched windows with an awning sash, their
// precast surrounds (alpha frame), the louver wall fins, the rooftop mechanical screen, glass doors and the incised name over
// the north entrance. All wrapped with memoTex (see ../lib/texmemo.js): drawn once, shared by the day, dusk and night builds.
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';
export const panelTex = memoTex(panelTex_raw);
export const winTex = memoTex(winTex_raw);
export const curtainTex = memoTex(curtainTex_raw);
export const doorTex = memoTex(doorTex_raw);
export const finsTex = memoTex(finsTex_raw);
export const mechTex = memoTex(mechTex_raw);
export const frameTex = memoTex(frameTex_raw);
export const signTex = memoTex(signTex_raw);
export const domeTex = memoTex(domeTex_raw);
export const paverTex = memoTex(paverTex_raw);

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
  if (lit) { gr.addColorStop(0, '#ffeec4'); gr.addColorStop(1, '#e6b266'); }
  else { gr.addColorStop(0, '#6f8794'); gr.addColorStop(0.5, '#33424c'); gr.addColorStop(1, '#1a2229'); }
  return gr;
};

// sand-blasted precast, one tile = one window bay (3.2 m) by one storey (3.85 m): a vertical joint at the bay line and at
// mid-bay, horizontal joints at the floor line and at the window head. base = the darker taupe of the ground-floor band.
function panelTex_raw({ seed = 3, base = false } = {}) {
  return canvasTex(512, 616, (g, w, h) => {
    const R = rng(seed);
    g.fillStyle = base ? 'rgb(178,171,160)' : 'rgb(232,228,219)'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 7000; i++) {                                        // sand-blast grain
      const a = 0.03 + R() * 0.07, v = R() < 0.5 ? '96,90,80' : '255,252,244';
      g.fillStyle = `rgba(${v},${a})`; g.fillRect(R() * w, R() * h, 1 + R() * 2, 1 + R() * 2);
    }
    for (let i = 0; i < 10; i++) {                                          // faint weathering streaks
      const x = R() * w, y = R() * h, L = 60 + R() * 200, gr = g.createLinearGradient(0, y, 0, y + L);
      gr.addColorStop(0, 'rgba(90,84,72,0)'); gr.addColorStop(0.5, `rgba(90,84,72,${0.03 + R() * 0.04})`); gr.addColorStop(1, 'rgba(90,84,72,0)');
      g.fillStyle = gr; g.fillRect(x, y, 2 + R() * 4, L);
    }
    g.fillStyle = 'rgba(80,74,64,0.55)';
    for (const x of [0, w / 2]) g.fillRect(x - 1.5, 0, 3, h);
    for (const y of [0, h * (1 - 2.85 / 3.85)]) g.fillRect(0, y - 1.5, w, 3);
    g.fillStyle = 'rgba(255,253,246,0.3)';
    for (const x of [0, w / 2]) g.fillRect(x + 1.5, 0, 1.5, h);
    for (const y of [0, h * (1 - 2.85 / 3.85)]) g.fillRect(0, y + 1.5, w, 1.5);
  });
}

// punched aluminium window, UV 0..1 over the glass: cols lights wide, a fixed upper light over an awning sash (transomAt from the top)
function winTex_raw(cols = 1, rows = 1, { lit = false, seed = 5, transomAt = 0.38 } = {}) {
  return canvasTex(256, 256, (g, w, h) => {
    const R = rng(seed + cols * 13 + rows * 7);
    g.fillStyle = glassGrad(g, h, lit); g.fillRect(0, 0, w, h);
    if (!lit) { g.fillStyle = 'rgba(205,222,235,0.16)'; g.beginPath(); g.moveTo(0, h * 0.25); g.lineTo(w, 0); g.lineTo(w, h * 0.34); g.lineTo(0, h * 0.6); g.fill(); }
    else { g.fillStyle = 'rgba(255,252,235,0.6)'; g.fillRect(w * (0.1 + R() * 0.3), h * 0.06, w * 0.4, h * 0.05); g.fillStyle = 'rgba(100,60,20,0.25)'; g.fillRect(0, h * 0.65, w, h * 0.35); }
    g.fillStyle = lit ? '#5a4220' : '#5d646a';                              // dark anodised frames (photo)
    g.fillRect(0, 0, w, 10); g.fillRect(0, h - 10, w, 10); g.fillRect(0, 0, 10, h); g.fillRect(w - 10, 0, 10, h);
    for (let i = 1; i < cols; i++) g.fillRect(i * w / cols - 4, 0, 8, h);
    for (let j = 1; j < rows; j++) g.fillRect(0, j * h / rows - 4, w, 8);
    if (transomAt) g.fillRect(0, h * transomAt - 5, w, 10);
  }, { repeat: false });
}

// glazed bay of the stair tower and the louver-wall backing (about 3.2 m x 3.6 m): two lights, a transom near the head
function curtainTex_raw({ lit = false, seed = 7, pale = false } = {}) {
  return canvasTex(256, 384, (g, w, h) => {
    const R = rng(seed);
    g.fillStyle = glassGrad(g, h, lit); g.fillRect(0, 0, w, h);
    if (pale && !lit) { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#9fb3c1'); gr.addColorStop(0.55, '#5f7482'); gr.addColorStop(1, '#3a4852'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }
    if (!lit) { g.fillStyle = 'rgba(205,222,235,0.14)'; g.beginPath(); g.moveTo(0, h * 0.1); g.lineTo(w, 0); g.lineTo(w, h * 0.3); g.lineTo(0, h * 0.55); g.fill(); }
    else { g.fillStyle = 'rgba(255,252,235,0.55)'; for (let i = 0; i < 3; i++) g.fillRect(R() * w * 0.6, h * 0.04, w * 0.35, h * 0.03); }
    g.fillStyle = lit ? '#6a4c28' : pale ? '#a7acae' : '#4e5459';
    g.fillRect(0, 0, w, 6); g.fillRect(0, h - 6, w, 6); g.fillRect(0, 0, 6, h); g.fillRect(w - 6, 0, 6, h); g.fillRect(w / 2 - 2.5, 0, 5, h); g.fillRect(0, h * 0.22 - 3, w, 6);
  }, { repeat: false });
}

// glass double doors in a dark frame (north entrance), UV 0..1 over the opening
function doorTex_raw({ lit = false } = {}) {
  return canvasTex(256, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    if (lit) { gr.addColorStop(0, '#ffeab8'); gr.addColorStop(1, '#f0b86a'); } else { gr.addColorStop(0, '#62788a'); gr.addColorStop(1, '#1f282e'); }
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = lit ? '#5a4220' : '#6b4a32';                              // timber-faced doors (DAC photo)
    for (const x of [w * 0.27, w * 0.73]) { g.fillRect(x - w * 0.2, h * 0.2, w * 0.4, h * 0.8); }
    g.fillStyle = gr;
    for (const x of [w * 0.27, w * 0.73]) { g.fillRect(x - w * 0.14, h * 0.27, w * 0.28, h * 0.36); g.fillRect(x - w * 0.14, h * 0.7, w * 0.28, h * 0.24); }
    g.fillStyle = lit ? '#5a4220' : '#7c8084';
    g.fillRect(0, 0, w, 7); g.fillRect(0, 0, 7, h); g.fillRect(w - 7, 0, 7, h); g.fillRect(0, h * 0.2 - 4, w, 8);
  }, { repeat: false });
}

// bronze-taupe horizontal louver fins on a transparent ground (alphaTest): `n` fins per 1.2 m of height
function finsTex_raw({ seed = 2, n = 3 } = {}) {
  return canvasTex(64, 256, (g, w, h) => {
    const R = rng(seed);
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < n; i++) {
      const y = i * h / n, fh = h / n * 0.42, gr = g.createLinearGradient(0, y, 0, y + fh);
      gr.addColorStop(0, '#d3c6b2'); gr.addColorStop(0.45, '#b4a690'); gr.addColorStop(1, '#857a6a');
      g.fillStyle = gr; g.fillRect(0, y + 2, w, fh);
    }
    for (let i = 0; i < 12; i++) { g.fillStyle = `rgba(0,0,0,${0.02 + R() * 0.04})`; g.fillRect(R() * w, R() * h, 6 + R() * 20, 2); }
  }, { repeat: true });
}

// rooftop mechanical screen: dark grey-brown horizontal blades, tight pitch, vertical posts every 1.6 m (one tile = 1.6 m x 1.2 m)
function mechTex_raw({ seed = 4, light = false } = {}) {
  return canvasTex(128, 96, (g, w, h) => {
    const R = rng(seed);
    g.fillStyle = light ? '#3c4044' : '#2a2826'; g.fillRect(0, 0, w, h);
    const n = 8;
    for (let i = 0; i < n; i++) {
      const y = i * h / n, gr = g.createLinearGradient(0, y, 0, y + h / n);
      gr.addColorStop(0, light ? '#d4d6d4' : '#8e8a84'); gr.addColorStop(1, light ? '#9a9d9c' : '#5e5a55'); g.fillStyle = gr; g.fillRect(0, y + 1, w, h / n - 3);
    }
    g.fillStyle = light ? '#b8bab8' : '#4a4744'; g.fillRect(0, 0, 4, h);
    for (let i = 0; i < 20; i++) { g.fillStyle = `rgba(0,0,0,${0.03 + R() * 0.05})`; g.fillRect(R() * w, R() * h, 3 + R() * 20, 1.5); }
  });
}

// the precast surround of a punched window: a taupe frame of `b` m round a w x h opening, transparent inside (alphaTest)
function frameTex_raw(wm = 1.3, hm = 2.0, b = 0.13) {
  return canvasTex(128, 192, (g, W, H) => {
    const bx = W * b / (wm + 2 * b), by = H * b / (hm + 2 * b);
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#cdc3b1'; g.fillRect(0, 0, W, H);
    g.clearRect(bx, by, W - 2 * bx, H - 2 * by);
    g.fillStyle = 'rgba(255,250,238,0.35)'; g.fillRect(0, 0, W, 2); g.fillRect(0, 0, 2, H);
    g.fillStyle = 'rgba(70,62,50,0.35)'; g.fillRect(bx - 2, by, 2, H - 2 * by); g.fillRect(bx, by - 2, W - 2 * bx, 2);
  }, { repeat: false });
}

// "CAMPBELL HALL" in dark bronze letters on a transparent ground (the north entrance band, photo willis_105)
function signTex_raw() {
  return canvasTex(1024, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#3b3631'; g.font = '600 84px Georgia, "Times New Roman", serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (g.letterSpacing !== undefined) g.letterSpacing = '6px';
    g.fillText('CAMPBELL HALL', w / 2, h / 2 + 4);
  }, { repeat: false });
}

// aluminium observatory dome: one gore per tile (a seam with a lit edge on one side), repeated round the dome through the UVs
function domeTex_raw() {
  return canvasTex(64, 64, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, 0);
    gr.addColorStop(0, '#d9dcda'); gr.addColorStop(0.5, '#eceeec'); gr.addColorStop(1, '#dfe2e0');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(70,76,78,0.75)'; g.fillRect(0, 0, 3, h);
    g.fillStyle = 'rgba(255,255,255,0.6)'; g.fillRect(3, 0, 2, h);
  });
}

// roof-deck pavers: pale grey concrete squares (photos uas_dome_night, astro_rooftop_dome), one tile = 2 x 2 pavers of 0.6 m
function paverTex_raw({ seed = 9 } = {}) {
  return canvasTex(256, 256, (g, w, h) => {
    const R = rng(seed);
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      const v = 200 + Math.floor(R() * 18); g.fillStyle = `rgb(${v},${v - 1},${v - 5})`; g.fillRect(i * w / 2, j * h / 2, w / 2, h / 2);
    }
    for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '90,88,82' : '255,255,250'},${0.04 + R() * 0.06})`; g.fillRect(R() * w, R() * h, 1 + R() * 2, 1 + R() * 2); }
    g.fillStyle = 'rgba(70,68,64,0.6)';
    for (const x of [0, w / 2]) { g.fillRect(x, 0, 2, h); g.fillRect(0, x, w, 2); }
  });
}
