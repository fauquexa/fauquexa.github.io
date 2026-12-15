// The three University seals in the paving round Memorial Glade, UC Berkeley: flush bronze discs inlaid in the walk, each
// with the seal's open book, rayed star, "Let there be light" ribbon and the rim legend (no surround: the disc sits in the paving).
// Drawn as a thin decal 1.6 cm over the walk surface (polygonOffset against z-fighting). The 4.0 ball itself is the
// Mitchell Monument's, in the esplanade module; the crowd's rubbing and seal-dodging are in life/life.js.
import * as THREE from 'three';
import { envGradient, envNight } from '../doe/tex.js?v=2';
import { SEALS, SEAL_R, PATH_LIFT, SEAL_HEAD } from './data.js?v=3';

const SURF = new Map();          // seal index -> { y, sx, sz }: walk surface height and slope, cached over the day/dusk/night builds

function surface(ctx, i) {
  if (SURF.has(i)) return SURF.get(i);
  const [cx, cz] = SEALS[i], R = SEAL_R;
  const objs = [ctx.site, ctx.terrain].filter(Boolean);
  const rc = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0), 0, 300);
  const H = (x, z) => {
    if (objs.length) { rc.ray.origin.set(x, 150, z); const h = rc.intersectObjects(objs, true); if (h.length) return h[0].point.y; }
    return ctx.sampleGround ? ctx.sampleGround(x, z) : 0;
  };
  const y0 = H(cx, cz) + PATH_LIFT, sx = (H(cx + R, cz) - H(cx - R, cz)) / (2 * R), sz = (H(cx, cz + R) - H(cx, cz - R)) / (2 * R);
  const s = { y: y0, sx: Math.max(-0.2, Math.min(0.2, sx)), sz: Math.max(-0.2, Math.min(0.2, sz)) };
  SURF.set(i, s); return s;
}

function sealTexture() {
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  const C = S / 2, gold = (a, b) => { const gr = g.createLinearGradient(0, 0, S, S); gr.addColorStop(0, a); gr.addColorStop(1, b); return gr; };
  g.fillStyle = gold('#8a6a2b', '#5e4519'); g.beginPath(); g.arc(C, C, C, 0, Math.PI * 2); g.fill();
  for (let i = 0; i < 2500; i++) { const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * C * 0.98; g.fillStyle = `rgba(${Math.random() < 0.5 ? '230,200,120' : '40,28,10'},${0.05 + Math.random() * 0.08})`; g.fillRect(C + Math.cos(a) * r, C + Math.sin(a) * r, 3, 3); }
  const ring = (r0, r1, col) => { g.strokeStyle = col; g.lineWidth = r1 - r0; g.beginPath(); g.arc(C, C, (r0 + r1) / 2, 0, Math.PI * 2); g.stroke(); };
  ring(C * 0.975, C, '#2f220a');                       // dark outer edge: nothing light at the rim, whatever the filtering does
  ring(C * 0.955, C * 0.975, '#c9a24f'); ring(C * 0.69, C * 0.715, '#c9a24f'); ring(C * 0.725, C * 0.735, '#3a2a0e');
  // legend round the rim (raised letters: dark shadow + bright face)
  const arc = (txt, mid, r, fs, dir) => {
    g.font = `bold ${fs}px Georgia, 'Times New Roman', serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const span = txt.length * fs * 0.78 / r;
    for (let k = 0; k < txt.length; k++) {
      const a = mid + dir * (-span / 2 + (k + 0.5) * span / txt.length);
      g.save(); g.translate(C + Math.cos(a) * r, C + Math.sin(a) * r); g.rotate(a + (dir > 0 ? Math.PI / 2 : -Math.PI / 2));
      g.fillStyle = '#2b1d08'; g.fillText(txt[k], 2, 2); g.fillStyle = '#e2c26a'; g.fillText(txt[k], 0, 0); g.restore();
    }
  };
  arc('THE UNIVERSITY OF CALIFORNIA', -Math.PI / 2, C * 0.83, 62, 1);
  arc('ORGANIZED  1868', Math.PI / 2, C * 0.83, 62, -1);
  g.fillStyle = '#e2c26a'; for (const a of [Math.PI, 0]) { g.beginPath(); g.arc(C + Math.cos(a) * C * 0.83, C + Math.sin(a) * C * 0.83, 9, 0, 6.283); g.fill(); }
  g.fillStyle = gold('#6d5120', '#47340f'); g.beginPath(); g.arc(C, C, C * 0.685, 0, Math.PI * 2); g.fill();
  // rayed star above the book
  g.save(); g.translate(C, C - C * 0.34);
  g.strokeStyle = '#e2c26a'; g.lineWidth = 6;
  for (let k = 0; k < 24; k++) { const a = k / 24 * 6.283, r0 = 52, r1 = k % 2 ? 105 : 140; g.beginPath(); g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); g.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); g.stroke(); }
  g.fillStyle = '#f0d98a'; g.beginPath();
  for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, r = k % 2 ? 24 : 62; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill();
  g.restore();
  // open book
  g.save(); g.translate(C, C + C * 0.07);
  const page = (s) => { g.beginPath(); g.moveTo(0, -30); g.quadraticCurveTo(s * 120, -75, s * 250, -48); g.lineTo(s * 250, 120); g.quadraticCurveTo(s * 120, 90, 0, 140); g.closePath(); };
  for (const s of [-1, 1]) { page(s); g.fillStyle = '#d9b862'; g.fill(); g.strokeStyle = '#2b1d08'; g.lineWidth = 7; g.stroke(); }
  g.strokeStyle = 'rgba(43,29,8,0.75)'; g.lineWidth = 4;
  for (const s of [-1, 1]) for (let k = 0; k < 6; k++) { const y = -18 + k * 22; g.beginPath(); g.moveTo(s * 28, y + 6); g.quadraticCurveTo(s * 120, y - 22, s * 222, y + 2); g.stroke(); }
  g.fillStyle = '#2b1d08'; g.font = 'bold 54px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('A', -122, -52);
  g.restore();
  // ribbon with the motto
  g.save(); g.translate(C, C + C * 0.48);
  g.beginPath(); g.moveTo(-250, -34); g.quadraticCurveTo(0, 26, 250, -34); g.lineTo(250, 18); g.quadraticCurveTo(0, 78, -250, 18); g.closePath();
  g.fillStyle = '#c9a24f'; g.fill(); g.strokeStyle = '#2b1d08'; g.lineWidth = 6; g.stroke();
  g.fillStyle = '#2b1d08'; g.font = 'bold 40px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let k = 0, txt = 'LET THERE BE LIGHT'; k < txt.length; k++) { const t = (k + 0.5) / txt.length * 2 - 1; g.fillText(txt[k], t * 205, 9 + 12 * (1 - t * t)); }
  g.restore();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export async function build(THREE_, ctx) {
  const T = ctx.time || 'day', NIGHT = T === 'night';
  const env = NIGHT ? envNight() : envGradient();
  const tex = sealTexture();
  const bronze = new THREE.MeshStandardMaterial({ map: tex, color: NIGHT ? 0x8a8a8a : 0xffffff, roughness: 0.42, metalness: 0.55, envMap: env, envMapIntensity: NIGHT ? 0.3 : 0.7, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const root = new THREE.Group(); root.name = 'superstitions'; root.userData.noCollide = true;
  // a horizontal disc laid onto the walk plane (height + slope fitted at build time), centred on its own origin
  const flat = (geo, s, lift, yaw) => {
    geo.rotateX(-Math.PI / 2); geo.rotateY(yaw);     // texture top (-z) turned to point along the walking direction
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, lift + s.sx * p.getX(i) + s.sz * p.getZ(i));
    p.needsUpdate = true; geo.computeVertexNormals(); return geo;
  };
  for (let i = 0; i < SEALS.length; i++) {
    const [cx, cz] = SEALS[i], s = surface(ctx, i);
    const disc = flat(new THREE.CircleGeometry(SEAL_R, 64), s, 0.016, Math.atan2(-SEAL_HEAD[i][0], -SEAL_HEAD[i][1]));
    for (const [g, mat, nm] of [[disc, bronze, 'seal']]) {
      const m = new THREE.Mesh(g, mat); m.position.set(cx, s.y, cz); m.name = `seal_${i}_${nm}`; m.receiveShadow = true; m.userData.noCollide = true; m.renderOrder = nm === 'seal' ? 2 : 1; root.add(m);   // noCollide: flat decor, the player's collider (player/collide.js) skips it
    }
  }
  root.userData.tris = SEALS.length * 64;
  return root;
}
