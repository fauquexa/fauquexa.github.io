// Canvas textures for California Memorial Stadium (all procedural, memoised: one canvas per argument list).
import * as THREE from 'three';
import { memoTex } from '../lib/texmemo.js';

const SCRIPT = "'Brush Script MT', 'Segoe Script', 'Lucida Handwriting', Georgia, serif";
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function tex(c, { repeat = true, srgb = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso; t.needsUpdate = true; return t;
}
function rnd(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// ------------------------------------------------------------------ one row of seating (u: one section between aisles, v: tread then riser)
// v 0..0.72 = the tread (front edge at 0), 0.72..1 = the riser below the next row. The aisle stairs run up the left edge.
// kind: gold (painted aluminium benches), orange (west lower chairbacks), navy (south-end terraces, no seats), bare (concrete)
export const seatTex = memoTex((kind) => {
  const W = 512, H = 64, [c, g] = canvas(W, H), R = rnd(kind.length * 7 + 3);
  const Y = (v) => (1 - v) * H;                       // canvas y of texture v (flipY)
  const conc = kind === 'navy' ? '#646c7c' : '#c4bcab', concDark = kind === 'navy' ? '#4e5566' : '#968a74';
  g.fillStyle = conc; g.fillRect(0, 0, W, H);
  g.fillStyle = concDark; g.fillRect(0, Y(1), W, Y(0.72) - Y(1));                 // riser
  if (kind === 'gold' || kind === 'orange') {
    const top = kind === 'gold' ? '#f0bd1e' : '#f0921e', front = kind === 'gold' ? '#7d6536' : '#b05a14';
    g.fillStyle = top; g.fillRect(34, Y(0.71), W - 34, Y(0.26) - Y(0.71));         // bench / seat tops at the back of the tread
    g.fillStyle = front; g.fillRect(34, Y(0.26), W - 34, Y(0.20) - Y(0.26));       // their front edge
    g.fillStyle = front; g.fillRect(34, Y(0.98), W - 34, Y(0.80) - Y(0.98));       // seat backs / bench fronts seen on the riser
    if (kind === 'orange') { g.fillStyle = 'rgba(80,40,10,0.45)'; for (let x = 40; x < W; x += 13) g.fillRect(x, Y(0.70), 2, Y(0.36) - Y(0.70)); }   // chair gaps
    else { g.fillStyle = 'rgba(70,55,20,0.25)'; for (let x = 34 + 60; x < W; x += 61) g.fillRect(x, Y(0.70), 2, Y(0.30) - Y(0.70)); }
  }
  // aisle stairs (lighter concrete, two steps per row, yellow nosings)
  g.fillStyle = kind === 'navy' ? '#80889a' : '#d9d3c6'; g.fillRect(0, 0, 30, H);
  g.fillStyle = kind === 'navy' ? '#46526a' : '#b3ab9b'; g.fillRect(0, Y(0.38), 30, 3); g.fillRect(0, Y(1), 30, Y(0.72) - Y(1));
  g.fillStyle = '#d8b13a'; g.fillRect(0, Y(0.02) - 2, 30, 2);
  g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(30, 0, 3, H);
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '255,255,255' : '0,0,0'},${0.05 + R() * 0.06})`; g.fillRect(R() * W, R() * H, 2 + R() * 6, 1 + R() * 2); }
  return tex(c);
});

// the big blue-grey "C" in the east stands (alpha). Letter coordinates: x along the field (south = +x), y up the slope (east).
export const letterCTex = memoTex(() => {
  const [c, g] = canvas(256, 256);
  g.clearRect(0, 0, 256, 256);
  g.fillStyle = '#8fa3b6';
  const o = 14, t = 46;                                 // block "C": outer box, stroke t, opening on the right (south)
  g.fillRect(o, o, 256 - 2 * o, t); g.fillRect(o, 256 - o - t, 256 - 2 * o, t); g.fillRect(o, o, t, 256 - 2 * o);
  g.fillRect(256 - o - t, o, t, 70); g.fillRect(256 - o - t, 256 - o - 70, t, 70);
  return tex(c, { repeat: false });
});

// ------------------------------------------------------------------ the field: FieldTurf, 2024 markings
// The canvas is a map of the arena, north (-u) up and east (+v) right: x = (v + 40) * S, y = (u + 72) * S, 20 px/m.
export const FIELD_EXT = [72, 40];
export const fieldTex = memoTex(() => {
  const S = 20, W = 80 * S, H = 144 * S, [c, g] = canvas(W, H);
  const PX = (u, v) => [(v + 40) * S, (u + 72) * S];
  const rect = (u0, v0, u1, v1) => { const [x0, y0] = PX(Math.min(u0, u1), Math.min(v0, v1)); g.fillRect(x0, y0, Math.abs(v1 - v0) * S, Math.abs(u1 - u0) * S); };
  const at = (u, v, rot) => { const [x, y] = PX(u, v); g.save(); g.translate(x, y); g.rotate(rot); };
  const WEST = Math.PI / 2;                              // text upright for a viewer on the west (press box) side
  const YD = 0.9144, HW = 24.384, GOAL = 45.72, END = 54.864;
  const R = rnd(11), turf = '#2b6126', turf2 = '#336c2c';
  g.fillStyle = turf; g.fillRect(0, 0, W, H);
  for (let i = -16; i < 16; i += 2) { g.fillStyle = turf2; rect(i * 5 * YD, -40, (i + 1) * 5 * YD, 40); }
  for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '20,60,20' : '120,170,90'},0.10)`; g.fillRect(R() * W, R() * H, 2, 2); }
  const navy = '#14254a', gold = '#f4b81c', white = '#f4f4ee';
  // navy border round the field and end zones; white coaches' strips and navy team panels between the 25s
  g.fillStyle = navy; rect(-END - 2.2, -HW - 2.2, END + 2.2, HW + 2.2);
  const p25 = 25 * YD;
  for (const sd of [-1, 1]) {
    g.fillStyle = white; rect(-p25, sd * HW, p25, sd * (HW + 2.2));
    g.fillStyle = navy; rect(-p25, sd * (HW + 2.2), p25, sd * (HW + 6.2));
    at(0, sd * (HW + 4.2), WEST);
    g.fillStyle = gold; g.font = `bold ${2.4 * S}px Impact, 'Arial Black', sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const txt = sd < 0 ? 'THIS IS BEAR TERRITORY' : 'THE UNIVERSITY OF CALIFORNIA';
    const sp = 1.0 * S, wd = [...txt].reduce((s, ch) => s + g.measureText(ch).width + sp, 0) - sp; let x = -wd / 2;
    for (const ch of txt) { const cw = g.measureText(ch).width; g.fillText(ch, x + cw / 2, 0); x += cw + sp; }
    g.restore();
  }
  // the playing field and the gold end zones
  g.fillStyle = turf; rect(-GOAL, -HW, GOAL, HW);
  for (let i = -10; i < 10; i += 2) { g.fillStyle = turf2; rect(i * 5 * YD, -HW, (i + 1) * 5 * YD, HW); }
  for (let i = 0; i < 6000; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '20,60,20' : '120,170,90'},0.10)`; const [x, y] = PX(-GOAL + R() * 2 * GOAL, -HW + R() * 2 * HW); g.fillRect(x, y, 2, 2); }
  for (const sd of [-1, 1]) {
    g.fillStyle = gold; rect(sd * GOAL, -HW, sd * END, HW);
    at(sd * (GOAL + 5 * YD), 0, sd < 0 ? 0 : Math.PI);     // tops toward the end line
    g.fillStyle = navy; g.font = `bold italic ${6.6 * S}px ${SCRIPT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('California', 0, 0.3 * S); g.restore();
  }
  // lines: sidelines (bold), end lines, every 5 yards, hash marks 70'9" in from each sideline
  g.fillStyle = white;
  const ln = (u0, v0, u1, v1, w) => { if (u0 === u1) rect(u0 - w / 2, v0, u0 + w / 2, v1); else rect(u0, v0 - w / 2, u1, v0 + w / 2); };
  ln(-END, -HW, END, -HW, 0.25); ln(-END, HW, END, HW, 0.25);
  ln(-END, -HW, -END, HW, 0.2); ln(END, -HW, END, HW, 0.2);
  for (let y = -50; y <= 50; y += 5) ln(y * YD, -HW, y * YD, HW, 0.12);
  const hv = HW - 21.56;
  for (let y = -49; y <= 49; y++) {
    if (y % 5 === 0) continue; const u = y * YD;
    for (const [v0, v1] of [[-HW, -HW + 0.61], [HW - 0.61, HW], [-hv - 0.61, -hv], [hv, hv + 0.61]]) ln(u, v0, u, v1, 0.1);
  }
  // yard numbers, tops toward the nearer sideline
  g.font = `bold ${1.83 * S}px 'Arial Narrow', Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let n = 10; n <= 90; n += 10) {
    const num = String(n <= 50 ? n : 100 - n), u = (n - 50) * YD;
    for (const sd of [-1, 1]) { at(u, sd * (HW - 8.23 - 0.92), sd < 0 ? -Math.PI / 2 : Math.PI / 2); g.fillStyle = white; g.fillText(num.split('').join(' '), 0, 0); g.restore(); }
  }
  // midfield "Cal" (gold with a navy keyline), upright from the press box
  at(0, 0, WEST);
  g.font = `bold italic ${10.5 * S}px ${SCRIPT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 0.5 * S; g.strokeStyle = navy; g.strokeText('Cal', 0, 0); g.fillStyle = gold; g.fillText('Cal', 0, 0);
  g.lineWidth = 0.8 * S; g.strokeStyle = gold; g.beginPath(); g.moveTo(-5.6 * S, 3.8 * S); g.quadraticCurveTo(0, 5.8 * S, 6.0 * S, 2.9 * S); g.stroke();
  g.restore();
  return tex(c, { repeat: false, aniso: 16 });
});

// padded field wall: navy with sponsor boards
export const padTex = memoTex(() => {
  const [c, g] = canvas(512, 64); const R = rnd(5);
  g.fillStyle = '#1a2a50'; g.fillRect(0, 0, 512, 64);
  for (let x = 6; x < 512; x += 128) { g.fillStyle = R() < 0.5 ? '#f2f2ee' : '#f2b818'; g.fillRect(x, 18, 70 + R() * 30, 24); g.fillStyle = '#1a2a50'; g.fillRect(x + 8, 26, 40, 8); }
  g.fillStyle = '#c9c4b8'; g.fillRect(0, 0, 512, 5);
  return tex(c);
});

// ------------------------------------------------------------------ the 1923 coliseum wall, one bay (10.5 m wide) from the parapet down 21 m (v = 0 at the bottom)
export const BAY = [10.5, 21];
export const facadeTex = memoTex((lit) => {
  const S = 40, W = 10.5 * S, H = 21 * S, [c, g] = canvas(512, 1024);
  g.scale(512 / W, 1024 / H);
  const Y = (h) => H - h * S;                            // canvas y of height h (m above the bottom of the design)
  const base = lit ? '#000' : '#ddd6c6', groove = lit ? '#000' : '#bdb5a4', shade = lit ? '#000' : '#cbc3b2';
  g.fillStyle = base; g.fillRect(0, 0, W, H);
  if (!lit) {                                            // rustication: horizontal grooves over the whole wall below the attic
    g.fillStyle = groove; for (let h = 0.55; h < 16.4; h += 0.55) g.fillRect(0, Y(h), W, 2);
    g.fillStyle = shade; g.fillRect(0, Y(16.9), W, 0.5 * S); g.fillStyle = groove; g.fillRect(0, Y(16.45), W, 0.12 * S);   // cornice shadow
    g.fillStyle = '#e8e2d4'; g.fillRect(0, Y(17.3), W, 0.4 * S);                                                         // cornice lip
    g.fillStyle = '#d3cbba'; g.fillRect(0, Y(21), W, 0.35 * S); g.fillStyle = groove; g.fillRect(0, Y(20.6), W, 2);        // parapet cap
    g.fillStyle = groove; g.fillRect(0, Y(5.2), W, 0.18 * S); g.fillStyle = '#e6dfd0'; g.fillRect(0, Y(5.5), W, 0.3 * S);   // string course
  }
  // the arch: opening 5.4 m wide, sill at 6.2 m, spring at 12.6, crown 15.3, voussoir ring 0.9 m
  const cx = W / 2, r = 2.7 * S, spring = Y(12.6);
  if (!lit) {
    g.fillStyle = '#e4ddcf'; g.beginPath(); g.moveTo(cx - r - 0.9 * S, Y(6.2)); g.lineTo(cx - r - 0.9 * S, spring); g.arc(cx, spring, r + 0.9 * S, Math.PI, 0); g.lineTo(cx + r + 0.9 * S, Y(6.2)); g.closePath(); g.fill();
    g.strokeStyle = groove; g.lineWidth = 2;
    for (let a = Math.PI; a <= 2 * Math.PI + 1e-6; a += Math.PI / 13) { g.beginPath(); g.moveTo(cx + Math.cos(a) * r, spring + Math.sin(a) * r); g.lineTo(cx + Math.cos(a) * (r + 0.9 * S), spring + Math.sin(a) * (r + 0.9 * S)); g.stroke(); }
  }
  // opening: dark glass (the 2012 concourse glazing) with a transom and a balcony rail
  g.fillStyle = lit ? '#ffd48e' : '#2d3440'; g.beginPath(); g.moveTo(cx - r, Y(6.2)); g.lineTo(cx - r, spring); g.arc(cx, spring, r, Math.PI, 0); g.lineTo(cx + r, Y(6.2)); g.closePath(); g.fill();
  if (!lit) {
    const gr = g.createLinearGradient(0, Y(15.3), 0, Y(6.2)); gr.addColorStop(0, 'rgba(150,180,215,0.55)'); gr.addColorStop(0.55, 'rgba(90,110,140,0.25)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(cx - r, Y(9.5)); g.lineTo(cx - r, spring); g.arc(cx, spring, r, Math.PI, 0); g.lineTo(cx + r, Y(9.5)); g.closePath(); g.fill();
  }
  g.fillStyle = lit ? '#3a2a10' : '#1c2028'; g.fillRect(cx - r, Y(9.4), 2 * r, 0.35 * S); g.fillRect(cx - 0.05 * S, Y(15.3), 0.1 * S, (15.3 - 9.4) * S);
  g.fillStyle = lit ? '#2a1d0a' : '#151820'; g.fillRect(cx - r, Y(7.3), 2 * r, 0.9 * S);                       // concourse slab edge
  g.strokeStyle = lit ? '#2a1d0a' : '#5c6066'; g.lineWidth = 2; g.strokeRect(cx - r, Y(7.3) - 1.0 * S, 2 * r, 1.0 * S);   // rail
  for (let x = cx - r; x < cx + r; x += 0.25 * S) g.fillRect(x, Y(7.3) - 1.0 * S, 1.5, 1.0 * S);
  // base: a gate door under every bay
  g.fillStyle = lit ? '#e0a860' : '#3c3a36'; g.fillRect(cx - 1.25 * S, Y(3.3), 2.5 * S, 3.3 * S);
  if (!lit) { g.fillStyle = '#e8e1d2'; g.fillRect(cx - 1.55 * S, Y(3.6), 3.1 * S, 0.3 * S); g.fillRect(cx - 1.55 * S, Y(3.3), 0.3 * S, 3.3 * S); g.fillRect(cx + 1.25 * S, Y(3.3), 0.3 * S, 3.3 * S);
    g.fillStyle = '#c9a646'; g.fillRect(cx - 0.9 * S, Y(3.15), 1.8 * S, 0.3 * S); }
  if (!lit) { const R = rnd(3); for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '255,255,255' : '90,80,60'},${0.03 + R() * 0.05})`; g.fillRect(R() * W, R() * H, 3 + R() * 14, 2 + R() * 4); } }
  return tex(c);
});

// rusticated stone for tower sides and the tunnel walls (tile 4 x 4 m)
export const rusticTex = memoTex(() => {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#dbd4c4'; g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#bbb3a2'; for (let y = 0; y < 256; y += 32) g.fillRect(0, y, 256, 3);
  const R = rnd(9); for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(${R() < 0.5 ? '255,255,255' : '90,80,60'},0.05)`; g.fillRect(R() * 256, R() * 256, 4 + R() * 10, 2); }
  return tex(c);
});

// gate tower face (15 m wide, 30 m tall from the ground; v = 0 at the bottom): tunnel, arched window, inscription on the attic
export const TOWER = [15, 30];
export const towerTex = memoTex((lit) => {
  const S = 34, W = 15 * S, H = 30 * S, [c, g] = canvas(512, 1024);
  g.scale(512 / W, 1024 / H);
  const Y = (h) => H - h * S;
  g.fillStyle = lit ? '#000' : '#ddd6c6'; g.fillRect(0, 0, W, H);
  if (!lit) {
    g.fillStyle = '#bdb5a4'; for (let h = 0.6; h < 20; h += 0.6) g.fillRect(0, Y(h), W, 2);
    g.fillStyle = '#e9e3d5'; g.fillRect(0, Y(20.6), W, 0.6 * S); g.fillStyle = '#c3bba9'; g.fillRect(0, Y(20.0), W, 0.25 * S);   // cornice
    g.fillStyle = '#d6cfbf'; g.fillRect(0.6 * S, Y(29.4), W - 1.2 * S, 0.5 * S); g.fillStyle = '#c5bdac'; g.fillRect(0, Y(30), W, 0.35 * S);
    g.fillStyle = '#d9d2c2'; g.fillRect(1.2 * S, Y(28.6), W - 2.4 * S, 6.6 * S);
    g.fillStyle = '#6f685c'; g.font = `${1.05 * S}px 'Trajan Pro', 'Times New Roman', serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const sp = (t, y) => { const ch = [...t], w = ch.length * 1.05 * S; ch.forEach((k, i) => g.fillText(k, W / 2 - w / 2 + (i + 0.5) * 1.05 * S, Y(y))); };
    sp('CALIFORNIA', 26.8); sp('MEMORIAL', 25.0); sp('STADIUM', 23.2);
  }
  const cx = W / 2, r = 3.6 * S, spring = Y(13.4);
  if (!lit) {
    g.fillStyle = '#e4ddcf'; g.beginPath(); g.moveTo(cx - r - 1.2 * S, Y(0)); g.lineTo(cx - r - 1.2 * S, spring); g.arc(cx, spring, r + 1.2 * S, Math.PI, 0); g.lineTo(cx + r + 1.2 * S, Y(0)); g.closePath(); g.fill();
    g.strokeStyle = '#bdb5a4'; g.lineWidth = 2;
    for (let a = Math.PI; a <= 2 * Math.PI + 1e-6; a += Math.PI / 15) { g.beginPath(); g.moveTo(cx + Math.cos(a) * r, spring + Math.sin(a) * r); g.lineTo(cx + Math.cos(a) * (r + 1.2 * S), spring + Math.sin(a) * (r + 1.2 * S)); g.stroke(); }
  }
  // arched window over the tunnel
  g.fillStyle = lit ? '#ffd090' : '#38404c'; g.beginPath(); g.moveTo(cx - r, Y(7.4)); g.lineTo(cx - r, spring); g.arc(cx, spring, r, Math.PI, 0); g.lineTo(cx + r, Y(7.4)); g.closePath(); g.fill();
  if (!lit) {
    g.strokeStyle = '#1e232b'; g.lineWidth = 3;
    for (let k = 1; k < 4; k++) { g.beginPath(); g.moveTo(cx - r + k * r / 2, Y(7.4)); g.lineTo(cx - r + k * r / 2, Y(13.4 + Math.sqrt(Math.max(0, 1 - ((k - 2) / 2) ** 2)) * 3.6)); g.stroke(); }
    for (const h of [9.6, 11.8, 13.4]) { g.beginPath(); g.moveTo(cx - r, Y(h)); g.lineTo(cx + r, Y(h)); g.stroke(); }
    g.fillStyle = '#4a4e54'; g.fillRect(cx - r, Y(7.4), 2 * r, 0.35 * S);
  }
  // tunnel opening
  g.fillStyle = lit ? '#c08848' : '#121418'; g.fillRect(cx - 3.0 * S, Y(6.6), 6.0 * S, 6.6 * S);
  if (!lit) { g.fillStyle = '#e8e1d2'; g.fillRect(cx - 3.3 * S, Y(6.9), 6.6 * S, 0.3 * S); }
  return tex(c);
});

// press box curtain wall: 1.5 m mullions, a spandrel at each floor (tile 6 m x 4.6 m)
export const pressGlassTex = memoTex((lit) => {
  const [c, g] = canvas(256, 256), R = rnd(21);
  g.fillStyle = lit ? '#000' : '#3e4a58'; g.fillRect(0, 0, 256, 256);
  if (lit) { for (let i = 0; i < 4; i++) { const on = R() < 0.8; g.fillStyle = on ? `rgb(${230 + R() * 25},${195 + R() * 30},${140 + R() * 40})` : '#141008'; g.fillRect(i * 64 + 4, 30, 56, 210); } }
  else { const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#7d93ab'); gr.addColorStop(0.6, '#4a5a6c'); gr.addColorStop(1, '#2f3a46'); g.fillStyle = gr; g.fillRect(0, 26, 256, 220); }
  g.fillStyle = lit ? '#000' : '#d8dcdc'; for (let x = 0; x < 256; x += 64) g.fillRect(x, 0, 5, 256);
  g.fillRect(0, 0, 256, 26); g.fillRect(0, 246, 256, 10);
  return tex(c);
});

// video board content (16:9-ish), and the LED ribbon under the press box
export const screenTex = memoTex(() => {
  const [c, g] = canvas(512, 288);
  const gr = g.createLinearGradient(0, 0, 0, 288); gr.addColorStop(0, '#0d2152'); gr.addColorStop(1, '#03091c'); g.fillStyle = gr; g.fillRect(0, 0, 512, 288);
  g.fillStyle = '#f4b81c'; g.font = `bold italic 150px ${SCRIPT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('Cal', 200, 130);
  g.fillStyle = '#ffffff'; g.font = 'bold 34px Arial, sans-serif'; g.fillText('GO BEARS', 200, 240);
  g.fillStyle = '#10182c'; g.fillRect(372, 20, 120, 248);
  g.fillStyle = '#f4b81c'; g.font = 'bold 30px Arial'; g.fillText('CAL', 432, 60); g.fillText('VIS', 432, 160);
  g.fillStyle = '#fff'; g.font = 'bold 44px Arial'; g.fillText('21', 432, 108); g.fillText('14', 432, 208);
  g.fillStyle = '#e33'; g.font = 'bold 24px Arial'; g.fillText('4TH 2:00', 432, 248);
  return tex(c, { repeat: false });
});
export const ribbonTex = memoTex(() => {
  const [c, g] = canvas(1024, 32);
  g.fillStyle = '#071230'; g.fillRect(0, 0, 1024, 32);
  g.font = 'bold 22px Arial'; g.textBaseline = 'middle';
  const items = [['CAL 21', '#f4b81c'], ['VIS 14', '#ffffff'], ['4TH  2:00', '#ff5a3c'], ['GO BEARS', '#f4b81c'], ['1ST & 10', '#ffffff']];
  let x = 10; for (let k = 0; k < 3; k++) for (const [t, col] of items) { g.fillStyle = col; g.fillText(t, x, 17); x += g.measureText(t).width + 40; }
  return tex(c);
});
