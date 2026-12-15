// Low-poly trees in the map's own style (faceted trunks and crown blobs, the trees.glb foliage and bark textures), for the
// species of the Strawberry Creek woodland. Every function returns { bark, leaf } BufferGeometries in tree-local metres
// (origin at the trunk base, y up), non-indexed, with position/normal/uv, ready to be transformed and merged.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { rng } from '../doe/tex.js?v=2';

const Y = new THREE.Vector3(0, 1, 0);
const hsh = (x, y, z, s) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + s * 19.3) * 43758.5453; return v - Math.floor(v); };
function flat(g) { const n = g.index ? g.toNonIndexed() : g; n.computeVertexNormals(); return n; }

// a tapered 6-sided limb from a to b, radii r0 -> r1 (uv: u around, v along in metres / 2)
function limb(a, b, r0, r1, sides = 6) {
  const d = b.clone().sub(a), L = d.length(); d.normalize();
  const g = new THREE.CylinderGeometry(r1, r0, L, sides, 1, true);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * L / 2);
  g.translate(0, L / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, d)); g.translate(a.x, a.y, a.z);
  return flat(g);
}
// a lumpy crown blob: an icosahedron (detail 0 = 20 faces, as the map's crowns) scaled to rx, ry, rz and dented by noise;
// uv by planar projection (x, y) so the foliage texture shows leaves of a sensible size
function blob(c, rx, ry, rz, seed, detail = 0, uvs = 0.25) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.82 + 0.36 * hsh(Math.round(x * 50), Math.round(y * 50), Math.round(z * 50), seed);
    p.setXYZ(i, c.x + x * rx * k, c.y + y * ry * k, c.z + z * rz * k);
  }
  const uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + p.getZ(i) * 0.7) * uvs, p.getY(i) * uvs);
  return flat(g);
}
const merge = (a) => (a.length ? mergeGeometries(a.map((g) => { for (const k of Object.keys(g.attributes)) if (!/position|normal|uv/.test(k)) g.deleteAttribute(k); return g; }), false) : null);

// Broadleaf (coast live oak, California bay laurel, California buckeye, bigleaf maple): a short trunk forking into 2-4
// limbs, the crown a cluster of blobs. h = height, r = crown radius. form: 'oak' wide and low-domed, often leaning;
// 'bay' multi-stemmed, dense and rounded-upright; 'buckeye' low, broad, few stems; 'maple' taller, open, upright.
export function broadleaf(seed, h, r, form = 'oak') {
  const R = rng(seed * 977 + 5), bark = [], leaf = [];
  const stems = form === 'bay' ? 2 + (R() < 0.6 ? 1 : 0) : form === 'buckeye' && R() < 0.5 ? 2 : 1;
  const crownBase = h * (form === 'maple' ? 0.38 : form === 'buckeye' ? 0.25 : 0.32), cy = crownBase + (h - crownBase) * 0.5;
  const lean = new THREE.Vector3((R() - 0.5) * (form === 'oak' ? 0.5 : 0.2), 0, (R() - 0.5) * (form === 'oak' ? 0.5 : 0.2));
  const trunkR = Math.min(0.55, 0.12 + h * 0.022) / Math.sqrt(stems);
  for (let s = 0; s < stems; s++) {
    const a = R() * 6.28, off = stems > 1 ? 0.35 : 0, base = new THREE.Vector3(Math.cos(a) * off, -4, Math.sin(a) * off);
    const fork = new THREE.Vector3(base.x + lean.x * crownBase + Math.cos(a) * off * 1.5, crownBase * (0.8 + R() * 0.3), base.z + lean.z * crownBase + Math.sin(a) * off * 1.5);
    bark.push(limb(base, fork, trunkR * 1.15, trunkR * 0.85));
    const nl = 2 + ((R() * 2) | 0);
    for (let k = 0; k < nl; k++) {
      const az = a + (k / nl) * 6.28 + (R() - 0.5) * 0.6, out = r * (0.35 + R() * 0.3);
      const tip = new THREE.Vector3(fork.x + Math.cos(az) * out, cy + (R() - 0.3) * (h - crownBase) * 0.3, fork.z + Math.sin(az) * out);
      bark.push(limb(fork, tip, trunkR * 0.6, trunkR * 0.25, 5));
    }
  }
  // crown: a central mass plus 4-7 lobes around it, flattened for oaks
  const flatY = form === 'oak' ? 0.55 : form === 'buckeye' ? 0.6 : form === 'maple' ? 0.8 : 0.75;
  const cx = lean.x * crownBase, cz = lean.z * crownBase, ch = (h - crownBase) / 2;
  leaf.push(blob(new THREE.Vector3(cx, cy + ch * 0.1, cz), r * 0.75, ch * 0.95, r * 0.75, seed));
  const nb = 4 + ((R() * 4) | 0);
  for (let k = 0; k < nb; k++) {
    const az = R() * 6.28, d = r * (0.4 + R() * 0.3), rr = r * (0.38 + R() * 0.22);
    leaf.push(blob(new THREE.Vector3(cx + Math.cos(az) * d, cy + (R() - 0.45) * ch * 0.9, cz + Math.sin(az) * d), rr, Math.min(rr * flatY * 1.6, ch * 0.9), rr, seed + k + 1));
  }
  return { bark: merge(bark), leaf: merge(leaf) };
}

// Blue gum (Eucalyptus globulus) as in the Eucalyptus Grove and Grinnell: a tall clean straight trunk, a fork or two high
// up, and a ragged, open crown of hanging clumps spread over the top third.
export function eucalyptus(seed, h, r) {
  const R = rng(seed * 613 + 7), bark = [], leaf = [];
  const lean = new THREE.Vector3((R() - 0.5) * 0.06 * h, 0, (R() - 0.5) * 0.06 * h);
  const tr = Math.min(0.75, 0.25 + h * 0.01), forkY = h * (0.42 + R() * 0.12);
  const fork = new THREE.Vector3(lean.x * 0.55, forkY, lean.z * 0.55);
  bark.push(limb(new THREE.Vector3(0, -4, 0), new THREE.Vector3(lean.x * 0.25, forkY * 0.45, lean.z * 0.25), tr * 1.1, tr * 0.85));
  bark.push(limb(new THREE.Vector3(lean.x * 0.25, forkY * 0.45, lean.z * 0.25), fork, tr * 0.85, tr * 0.6));
  const nl = 2 + ((R() * 2) | 0), tips = [];
  for (let k = 0; k < nl; k++) {
    const az = R() * 6.28, out = r * (0.25 + R() * 0.35), up = (h - forkY) * (0.55 + R() * 0.35);
    const tip = new THREE.Vector3(fork.x + lean.x * 0.4 + Math.cos(az) * out, forkY + up, fork.z + lean.z * 0.4 + Math.sin(az) * out);
    bark.push(limb(fork, tip, tr * 0.5, tr * 0.18, 5)); tips.push(tip);
  }
  // crown: hanging clumps from just above the fork to the top, wider near the top, as an open irregular mass
  const nb = 8 + ((R() * 5) | 0);
  for (let k = 0; k < nb; k++) {
    const t = tips[k % tips.length], f = R(), az = R() * 6.28, d = r * (0.2 + 0.6 * R()) * (0.6 + 0.4 * f), rr = r * (0.36 + R() * 0.24);
    const y = forkY + (h - forkY) * (0.15 + 0.8 * f);
    leaf.push(blob(new THREE.Vector3(t.x * 0.5 + Math.cos(az) * d, Math.min(y, h - rr * 0.5), t.z * 0.5 + Math.sin(az) * d), rr, rr * (0.9 + R() * 0.5), rr, seed + k, 0, 0.18));
  }
  // a few low epicormic tufts on the trunk, as on the grove's blue gums
  for (let k = 0; k < 2; k++) if (R() < 0.6) {
    const y = forkY * (0.35 + R() * 0.5), az = R() * 6.28, rr = 0.9 + R() * 1.2;
    leaf.push(blob(new THREE.Vector3(lean.x * y / forkY * 0.4 + Math.cos(az) * (tr + rr * 0.6), y, lean.z * y / forkY * 0.4 + Math.sin(az) * (tr + rr * 0.6)), rr, rr * 0.8, rr, seed + 50 + k, 0, 0.18));
  }
  return { bark: merge(bark), leaf: merge(leaf) };
}

// Coast redwood: a straight tapering trunk and a narrow cone of drooping tiers (as the map's redwoods, a little shaggier)
export function redwood(seed, h, r) {
  const R = rng(seed * 331 + 3), bark = [], leaf = [];
  const tr = Math.min(0.9, 0.3 + h * 0.016);
  bark.push(limb(new THREE.Vector3(0, -4, 0), new THREE.Vector3(0, h * 0.85, 0), tr, tr * 0.25, 7));
  const tiers = 4 + ((R() * 2) | 0), y0 = h * (0.18 + R() * 0.08);
  for (let k = 0; k < tiers; k++) {
    const t = k / tiers, rr = r * (1 - t * 0.78) * (0.9 + R() * 0.2), y = y0 + (h - y0) * t, th = (h - y0) / tiers * 1.7;
    const g = new THREE.ConeGeometry(rr, th, 8, 1, true);
    const p = g.attributes.position; for (let i = 0; i < p.count; i++) { if (p.getY(i) < 0) { const k2 = 0.85 + 0.3 * hsh(i, k, 1, seed); p.setXYZ(i, p.getX(i) * k2, p.getY(i) - 0.25 * hsh(i, k, 2, seed) * th, p.getZ(i) * k2); } }
    g.rotateY(R() * 6.28); g.translate((R() - 0.5) * 0.3, y + th / 2, (R() - 0.5) * 0.3);
    const uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + p.getZ(i)) * 0.25, p.getY(i) * 0.25);
    leaf.push(flat(g));
    const base = new THREE.CircleGeometry(rr * 0.98, 8); base.rotateX(Math.PI / 2); base.translate(0, y + 0.02, 0);   // underside, so it reads from below
    leaf.push(flat(base));
  }
  return { bark: merge(bark), leaf: merge(leaf) };
}

export function makeTree(sp, seed, h, r) {
  if (sp === 'euc') return eucalyptus(seed, h, r);
  if (sp === 'redwood') return redwood(seed, h, r);
  return broadleaf(seed, h, r, sp);
}
