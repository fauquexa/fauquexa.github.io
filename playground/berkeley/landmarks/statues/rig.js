// Small sculpting kit: tapered limbs between two points, ellipsoids, lathe, text plaques. Local frame: x right, y up, z forward.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const UP = new THREE.Vector3(0, 1, 0);
export function strip(g) {
  const n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k);
  return n;
}
export function merge(list) { return mergeGeometries(list.map(strip), false); }
// tapered round limb from a to b (radius r0 at a, r1 at b), optional elliptical squash (sx across, sz depth in limb frame)
export function seg(a, b, r0, r1, rad = 10, cap = true) {
  const A = V(a), B = V(b), d = B.clone().sub(A), L = d.length();
  const parts = [new THREE.CylinderGeometry(r1, r0, L, rad, 1, true).translate(0, L / 2, 0)];
  if (cap) { parts.push(new THREE.SphereGeometry(r0, rad, 6).translate(0, 0, 0)); parts.push(new THREE.SphereGeometry(r1, rad, 6).translate(0, L, 0)); }
  const g = merge(parts);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
  g.translate(A.x, A.y, A.z); return g;
}
export function ball(c, rx, ry = rx, rz = rx, w = 14, h = 10) {
  return strip(new THREE.SphereGeometry(1, w, h)).scale(rx, ry, rz).translate(c[0], c[1], c[2]);
}
export function box(c, sx, sy, sz, ry = 0) { return strip(new THREE.BoxGeometry(sx, sy, sz)).rotateY(ry).translate(c[0], c[1], c[2]); }
// lathe about the y axis from [r, y] pairs
export function lathe(profile, seg_ = 28) { return strip(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 1e-4), y)), seg_)); }
// chain of segments through points with radii
export function tube(pts, radii, rad = 10) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) out.push(seg(pts[i], pts[i + 1], radii[i], radii[i + 1], rad));
  return out;
}
// generic humanoid from joints; returns list of geometries. j: pelvis, chest, neck, head(centre), sL/sR, eL/eR, hL/hR, hipL/hipR, kL/kR, aL/aR, fL/fR (toe)
export function human(j, { s = 1, fem = false } = {}) {
  const out = [];
  const t = (a, b, r0, r1, rad = 10) => out.push(seg(a, b, r0 * s, r1 * s, rad));
  const mid = (a, b, f = 0.5) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
  // torso: pelvis block, waist, ribcage (ellipsoids), shoulders line, neck, head
  out.push(ball(j.pelvis, (fem ? 0.17 : 0.16) * s, 0.13 * s, 0.12 * s, 14, 10));
  t(j.pelvis, j.chest, 0.14, 0.17, 14);
  out.push(ball(mid(j.chest, j.neck, 0.25), (fem ? 0.17 : 0.2) * s, 0.2 * s, 0.12 * s, 16, 10));
  t(j.sL, j.sR, 0.06, 0.06, 8);
  out.push(ball(j.sL, 0.065 * s), ball(j.sR, 0.065 * s));
  t(j.neck, j.head, 0.06, 0.055, 8);
  out.push(ball(j.head, 0.088 * s, 0.115 * s, 0.1 * s, 14, 10));
  for (const k of ['L', 'R']) {
    t(j['s' + k], j['e' + k], 0.058, 0.046); t(j['e' + k], j['h' + k], 0.045, 0.03);
    out.push(ball(j['e' + k], 0.048 * s), ball(j['h' + k], 0.045 * s, 0.055 * s, 0.03 * s, 8, 6));
    t(j['hip' + k], j['k' + k], 0.1, 0.062, 10); out.push(ball(j['k' + k], 0.064 * s));
    t(j['k' + k], j['a' + k], 0.062, 0.038, 10);
    out.push(ball(mid(j['k' + k], j['a' + k], 0.25), 0.068 * s, 0.1 * s, 0.07 * s, 8, 6));
    const a = j['a' + k], f = j['f' + k];
    if (f) { t(a, f, 0.04, 0.028, 8); out.push(ball(f, 0.04 * s, 0.03 * s, 0.07 * s, 8, 6)); }
  }
  return out;
}
// canvas text texture for inscriptions: lines [{t, size, y}] on a stone-coloured ground
export function inscTex(lines, w = 512, h = 512, { bg = '#bdb5a2', ink = '#6f685b', font = 'serif', weight = '600', alt = null } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 1800; i++) { g.fillStyle = `rgba(${90 + (i * 7) % 60},${85 + (i * 5) % 50},${70 + (i * 3) % 40},0.08)`; g.fillRect((i * 97) % w, (i * 53) % h, 2, 2); }
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = ink;
  for (const l of lines) { g.font = `${weight} ${l.size}px ${font}`; g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillText(l.t, w / 2 + 1, l.y + 1); g.fillStyle = ink; g.fillText(l.t, w / 2, l.y); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; return tex;
}
export function noiseTex(base = [150, 150, 145], amp = 28, w = 256, seed = 3) {
  const c = document.createElement('canvas'); c.width = w; c.height = w; const g = c.getContext('2d'), id = g.createImageData(w, w);
  let s = seed; const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < w * w; i++) { const n = (r() - 0.5) * amp + (r() - 0.5) * amp * 0.6; id.data[i * 4] = base[0] + n; id.data[i * 4 + 1] = base[1] + n; id.data[i * 4 + 2] = base[2] + n * 0.9; id.data[i * 4 + 3] = 255; }
  g.putImageData(id, 0, 0); const tex = new THREE.CanvasTexture(c); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.SRGBColorSpace; return tex;
}
