// Canvas-generated textures for the Sather Tower (Campanile) model. No photo textures: everything is drawn here.
import * as THREE from 'three';
import { rng } from '../doe/tex.js?v=2';
import { memoTex } from '../lib/texmemo.js?v=1';
// memoised per distinct argument list; callers get clones that share the drawn canvas (see lib/texmemo.js)
export const ashlarTex = memoTex(ashlarTex_raw);
export const plainStoneTex = memoTex(plainStoneTex_raw);
export const marbleTex = memoTex(marbleTex_raw);
export const herringboneTex = memoTex(herringboneTex_raw);
export const clockTex = memoTex(clockTex_raw);
export const glowTex = memoTex(glowTex_raw);
export const plaqueTex = memoTex(plaqueTex_raw);
export const belfryInteriorTex = memoTex(belfryInteriorTex_raw);

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function toTex(c, { srgb = true, repeat = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8; t.needsUpdate = true;
  return t;
}
// height map (Float32Array, 0..1) -> tangent-space normal map canvas (wraps around the edges)
function heightToNormal(hm, w, h, strength = 2.0) {
  const c = canvas(w, h), g = c.getContext('2d'), img = g.createImageData(w, h), d = img.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const xl = hm[y * w + ((x - 1 + w) % w)], xr = hm[y * w + ((x + 1) % w)];
    const yu = hm[((y - 1 + h) % h) * w + x], yd = hm[((y + 1) % h) * w + x];
    let nx = (xl - xr) * strength, ny = (yd - yu) * strength, nz = 1;           // canvas y runs down, texture v runs up
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * w + x) * 4; d[i] = (nx * 0.5 + 0.5) * 255; d[i + 1] = (ny * 0.5 + 0.5) * 255; d[i + 2] = (nz * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0); return c;
}
// fine granite speckle drawn onto a canvas region
function speckle(g, x0, y0, w, h, R, n, dark = 'rgba(70,66,60,', light = 'rgba(255,255,250,') {
  for (let i = 0; i < n; i++) {
    const x = x0 + R() * w, y = y0 + R() * h, s = 0.6 + R() * 1.6;
    g.fillStyle = (R() < 0.55 ? dark : light) + (0.08 + R() * 0.22).toFixed(2) + ')';
    g.fillRect(x, y, s, s);
  }
}

// ------------------------------------------------------------------ ashlar granite with channelled horizontal joints
// Tile = 8 m wide x 9.2 m high (2048 x 2048 px). Courses alternate 0.50 / 0.42 m (photos: ~0.46 m average, ref01/ref09).
export const ASHLAR_W = 8, ASHLAR_H = 9.2;
function ashlarTex_raw({ tint = [216, 212, 203], seed = 3 } = {}) {
  const W = 2048, Hh = 2048, pxm = W / ASHLAR_W, pym = Hh / ASHLAR_H, R = rng(seed);
  const c = canvas(W, Hh), g = c.getContext('2d');
  const hm = new Float32Array(W * Hh).fill(1);
  g.fillStyle = `rgb(${tint})`; g.fillRect(0, 0, W, Hh);
  let y = 0, k = 0;
  const courses = [];
  while (y < ASHLAR_H - 1e-6) { const ch = k % 2 ? 0.42 : 0.50; courses.push([y, ch]); y += ch; k++; }
  for (const [cy, ch] of courses) {
    const py1 = Hh - cy * pym, py0 = Hh - (cy + ch) * pym;            // canvas rows (top py0, bottom py1)
    let x = -R() * 1.5;
    while (x < ASHLAR_W) {
      const bl = 0.9 + R() * 1.3, x0 = x * pxm, x1 = Math.min(x + bl, ASHLAR_W + 3) * pxm;
      const v = (R() - 0.5) * 16, warm = (R() - 0.5) * 6;
      g.fillStyle = `rgb(${tint[0] + v + warm | 0},${tint[1] + v | 0},${tint[2] + v - warm | 0})`;
      // wrap horizontally so the tile repeats seamlessly
      for (const off of [0, -W, W]) g.fillRect(x0 + off, py0, x1 - x0, py1 - py0);
      // vertical joint (thin)
      for (const off of [0, -W, W]) {
        const jx = Math.round(x0 + off);
        if (jx >= -2 && jx < W + 2) {
          g.fillStyle = 'rgba(120,114,104,0.55)'; g.fillRect(jx - 1, py0, 2.5, py1 - py0);
          for (let yy = Math.max(0, py0 | 0); yy < Math.min(Hh, py1); yy++) for (let dx = -1; dx <= 1; dx++) { const xx = jx + dx; if (xx >= 0 && xx < W) hm[yy * W + xx] = Math.min(hm[yy * W + xx], 0.55 + 0.2 * Math.abs(dx)); }
        }
      }
      x += bl;
    }
    // horizontal channel joint at the top of the course: dark groove + light lower lip (the channel is ~3.5 cm)
    const gy = py0, gh = 0.035 * pym;
    g.fillStyle = 'rgba(105,100,92,0.85)'; g.fillRect(0, gy, W, gh);
    g.fillStyle = 'rgba(255,255,250,0.35)'; g.fillRect(0, gy + gh, W, 2);
    g.fillStyle = 'rgba(70,66,60,0.25)'; g.fillRect(0, gy - 2, W, 2);
    for (let yy = Math.max(0, gy - 2 | 0); yy < Math.min(Hh, gy + gh + 2); yy++) {
      const t = (yy - gy) / gh, hv = t < 0 ? 0.6 : t > 1 ? 0.7 : 0.15 + 0.25 * Math.sin(Math.PI * t) * 0;
      for (let xx = 0; xx < W; xx++) hm[yy * W + xx] = Math.min(hm[yy * W + xx], hv);
    }
  }
  speckle(g, 0, 0, W, Hh, R, 160000);
  // faint weathering: soft vertical streaks under the joints
  for (let i = 0; i < 70; i++) {
    const x = R() * W, y0 = R() * Hh, len = 80 + R() * 500, w = 3 + R() * 14;
    const gr = g.createLinearGradient(0, y0, 0, y0 + len); gr.addColorStop(0, 'rgba(110,104,92,0.10)'); gr.addColorStop(1, 'rgba(110,104,92,0)');
    g.fillStyle = gr; g.fillRect(x, y0, w, len);
  }
  // grain in the height map
  const R2 = rng(seed + 7);
  for (let i = 0; i < hm.length; i += 1) if (hm[i] > 0.9) hm[i] -= R2() * 0.04;
  const map = toTex(c), normalMap = toTex(heightToNormal(hm, W, Hh, 3.0), { srgb: false });
  return { map, normalMap };
}

// plain fine-grained granite (mouldings, trim, pedestals): 1024 px = 4 m
function plainStoneTex_raw({ tint = [220, 216, 207], seed = 5 } = {}) {
  const W = 1024, R = rng(seed), c = canvas(W, W), g = c.getContext('2d');
  g.fillStyle = `rgb(${tint})`; g.fillRect(0, 0, W, W);
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '120,114,104' : '255,255,250'},${(0.03 + R() * 0.05).toFixed(3)})`; g.beginPath(); g.ellipse(R() * W, R() * W, 30 + R() * 140, 20 + R() * 90, R() * 3, 0, 7); g.fill(); }
  speckle(g, 0, 0, W, W, R, 60000);
  const hm = new Float32Array(W * W); for (let i = 0; i < hm.length; i++) hm[i] = R() * 0.08;
  return { map: toTex(c), normalMap: toTex(heightToNormal(hm, W, W, 2.0), { srgb: false }) };
}

// white marble of the pyramidal spire, with faint grey-green weathering running down the slope: 1024 px = 4 m
function marbleTex_raw({ seed = 9 } = {}) {
  const W = 1024, R = rng(seed), c = canvas(W, W), g = c.getContext('2d');
  g.fillStyle = '#e6ebe6'; g.fillRect(0, 0, W, W);
  for (let i = 0; i < 26; i++) {                     // soft veins
    g.strokeStyle = `rgba(150,160,155,${(0.06 + R() * 0.1).toFixed(2)})`; g.lineWidth = 1 + R() * 3;
    g.beginPath(); let x = R() * W, y = R() * W; g.moveTo(x, y);
    for (let k = 0; k < 12; k++) { x += (R() - 0.4) * 90; y += (R() - 0.5) * 60; g.lineTo(x, y); } g.stroke();
  }
  for (let i = 0; i < 90; i++) {                     // patina streaks (the roof "reads" pale green in overcast photos)
    const x = R() * W, w = 4 + R() * 26, gr = g.createLinearGradient(0, 0, 0, W);
    gr.addColorStop(0, 'rgba(140,175,160,0)'); gr.addColorStop(0.4 + R() * 0.3, `rgba(140,175,160,${(0.05 + R() * 0.12).toFixed(2)})`); gr.addColorStop(1, 'rgba(140,175,160,0)');
    g.fillStyle = gr; g.fillRect(x, 0, w, W);
  }
  // panel joints (slabs ~1.0 x 0.8 m)
  g.strokeStyle = 'rgba(120,130,125,0.35)'; g.lineWidth = 2;
  for (let y = 0; y < W; y += 205) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  speckle(g, 0, 0, W, W, R, 30000, 'rgba(100,110,105,', 'rgba(255,255,255,');
  const hm = new Float32Array(W * W); for (let i = 0; i < hm.length; i++) hm[i] = R() * 0.05 + ((i / W | 0) % 205 < 2 ? -0.4 : 0);
  return { map: toTex(c), normalMap: toTex(heightToNormal(hm, W, W, 2.0), { srgb: false }) };
}

// red brick herringbone paving at 45 degrees (ref10); bricks laid on edge, ~0.20 x 0.05 m (4:1). The 45-degree lattice repeats every 2*sqrt2*S px,
// so S is chosen to make the 1024 px tile seamless: the tile then covers HERRING_TILE metres.
const HB_S = 1024 / (4 * Math.SQRT2 * 11);
export const HERRING_TILE = 1024 * 0.05 / HB_S;
function herringboneTex_raw({ seed = 13 } = {}) {
  const W = 1024, pxm = HB_S / 0.05, R = rng(seed), c = canvas(W, W), g = c.getContext('2d');
  const hm = new Float32Array(W * W).fill(0.3);
  g.fillStyle = '#a9a297'; g.fillRect(0, 0, W, W);
  const L = 0.2 * pxm, S = 0.05 * pxm, gap = 3.2;
  // 45-degree herringbone: draw in a rotated frame, bricks alternate horizontal/vertical in steps of S
  g.save(); g.translate(W / 2, W / 2); g.rotate(Math.PI / 4);
  const N = Math.ceil(W * 0.75 / S) + 6;
  for (let i = -N; i < N; i++) for (let j = -N; j < N; j += 1) {
    // unit cell: an L of one horizontal + one vertical brick; staircase step (S,S), rows offset by (2S,-2S)
    const ox = (j + 4 * i) * S, oy = (j - 4 * i) * S;
    if (Math.abs(ox) > W && Math.abs(oy) > W) continue;
    for (const [x, y, w, h] of [[ox, oy, L, S], [ox, oy + S, S, L]]) {
      const hue = 4 + R() * 10, sat = 38 + R() * 20, lit = 30 + R() * 14;
      g.fillStyle = `hsl(${hue},${sat}%,${lit}%)`; g.fillRect(x + gap / 2, y + gap / 2, w - gap, h - gap);
      g.fillStyle = `rgba(255,220,200,${(R() * 0.08).toFixed(2)})`; g.fillRect(x + gap / 2, y + gap / 2, w - gap, 2);
    }
  }
  g.restore();
  speckle(g, 0, 0, W, W, R, 25000, 'rgba(40,20,15,', 'rgba(230,200,180,');
  // height from colour: mortar (grey) low
  const d = g.getImageData(0, 0, W, W).data;
  for (let i = 0; i < W * W; i++) { const r = d[i * 4], gg = d[i * 4 + 1]; hm[i] = r - gg > 18 ? 0.8 : 0.2; }
  return { map: toTex(c), normalMap: toTex(heightToNormal(hm, W, W, 1.5), { srgb: false }) };
}

// Roman-numeral clock ring (bronze numerals fixed directly to the stone, radially oriented: ref01, ref08). 1024 px = 5.6 m
export const CLOCK_SIZE = 5.6;
function clockTex_raw({ night = false } = {}) {
  const W = 1024, c = canvas(W, W), g = c.getContext('2d'), cx = W / 2, pxm = W / CLOCK_SIZE;
  g.clearRect(0, 0, W, W);
  const nums = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2, r = 2.12 * pxm;
    g.save(); g.translate(cx + Math.sin(a) * r, cx - Math.cos(a) * r); g.rotate(a);
    g.font = `700 ${0.6 * pxm | 0}px "Times New Roman", Georgia, serif`;
    g.scale(0.82, 1);
    g.lineWidth = 7; g.strokeStyle = night ? 'rgba(30,30,28,0.9)' : 'rgba(60,66,60,0.45)'; g.strokeText(nums[i], 2, 2);
    g.fillStyle = night ? '#1d201c' : '#2a302b'; g.fillText(nums[i], 0, 0);
    g.fillStyle = night ? 'rgba(0,0,0,0)' : 'rgba(120,150,130,0.25)'; g.fillText(nums[i], -1.5, -1.5);
    g.restore();
  }
  return toTex(c, { repeat: false });
}
// soft radial glow (night clock face, lamp halos)
function glowTex_raw(inner = 'rgba(255,244,214,1)', outer = 'rgba(255,230,180,0)') {
  const W = 256, c = canvas(W, W), g = c.getContext('2d'), gr = g.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2);
  gr.addColorStop(0, inner); gr.addColorStop(0.55, inner.replace(/[\d.]+\)$/, '0.75)')); gr.addColorStop(1, outer);
  g.fillStyle = gr; g.fillRect(0, 0, W, W); return toTex(c, { repeat: false });
}

// John Galen Howard memorial slab set into the paving north of the tower (ref10; text from OSM way 1562322752 / the slab)
function plaqueTex_raw() {
  const W = 1024, Hh = 512, c = canvas(W, Hh), g = c.getContext('2d'), R = rng(21);
  g.fillStyle = '#bfbdb6'; g.fillRect(0, 0, W, Hh); speckle(g, 0, 0, W, Hh, R, 20000);
  g.fillStyle = '#57534b'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const line = (t, y, s, sp = 1) => { g.font = `600 ${s}px "Times New Roman", Georgia, serif`; g.save(); g.translate(W / 2, y); g.scale(sp, 1); g.fillText(t, 0, 0); g.restore(); };
  line('1864          JOHN  GALEN  HOWARD          1931', 52, 40);
  line('FOUNDER  OF  THE  SCHOOL  OF  ARCHITECTURE', 104, 28); line('AND  TEACHER  THEREIN  FOR  THREE  DECADES', 138, 28);
  // his campus works (a factual list, set in six lines)
  const works = ['ARCHITECT  OF  THE  GREEK  THEATER  ·  CALIFORNIA  HALL', 'HEARST  MEMORIAL  MINING  BUILDING  ·  SATHER  GATE', 'UNIVERSITY  LIBRARY  ·  BOALT  HALL  ·  AGRICULTURE  HALL',
    'SATHER  TOWER  AND  ESPLANADE  ·  HILGARD  HALL  ·  WHEELER  HALL', 'GILMAN  HALL  ·  STEPHENS  HALL  ·  HAVILAND  HALL  ·  LECONTE  HALL', 'HESSE  HALL  ·  CALIFORNIA  MEMORIAL  STADIUM'];
  works.forEach((w, i) => line(w, 196 + i * 37, 25, 0.92));
  g.fillStyle = '#57534b'; line('HIS  GREATEST  MONUMENTS  YOU  SEE  ABOUT  YOU', 440, 36);
  return toTex(c, { repeat: false });
}

// sky/ground gradients reused from the Doe model are imported there; a warm interior gradient for the lit belfry
function belfryInteriorTex_raw() {
  const W = 256, c = canvas(W, W), g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, W);
  gr.addColorStop(0, '#6b5a44'); gr.addColorStop(0.5, '#9a8466'); gr.addColorStop(1, '#5a4a38');
  g.fillStyle = gr; g.fillRect(0, 0, W, W); return toTex(c);
}
