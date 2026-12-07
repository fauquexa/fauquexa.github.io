// Procedural vegetation for the Campanile Esplanade: pollarded London planes (winter, bare), tall conifers, shrub mounds, hedges.
// Every function returns plain BufferGeometries (position/normal/uv, non-indexed) meant to be merged or instanced.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { clean } from '../doe/lib.js';
import { rng } from '../doe/tex.js?v=2';

const Y = new THREE.Vector3(0, 1, 0);
// deterministic noise from a position, so vertices shared by several faces move together (no cracks)
const hsh = (x, y, z, s = 0) => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + s * 19.3) * 43758.5453; return v - Math.floor(v); };

// a tapered limb from a to b (Vector3), radii r0 -> r1, `sides` around, `segs` along, slight sag/bend `bend` (m)
export function limb(a, b, r0, r1, sides = 6, segs = 2, bend = 0, uvLen = 1.2) {
  const dir = b.clone().sub(a), L = dir.length(); dir.normalize();
  const side = Math.abs(dir.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : Y;
  const nx = new THREE.Vector3().crossVectors(dir, side).normalize(), ny = new THREE.Vector3().crossVectors(nx, dir).normalize();
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= segs; j++) {
    const t = j / segs, r = r0 + (r1 - r0) * t, c = a.clone().addScaledVector(dir, L * t).addScaledVector(Y, -bend * Math.sin(Math.PI * t));
    for (let i = 0; i <= sides; i++) {
      const ph = (i / sides) * Math.PI * 2, o = nx.clone().multiplyScalar(Math.cos(ph) * r).addScaledVector(ny, Math.sin(ph) * r);
      pos.push(c.x + o.x, c.y + o.y, c.z + o.z); uv.push(i / sides, (L * t) / uvLen);
    }
  }
  for (let j = 0; j < segs; j++) for (let i = 0; i < sides; i++) { const p = j * (sides + 1) + i, q = p + sides + 1; idx.push(p, p + 1, q, q, p + 1, q + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  g.computeVertexNormals(); return clean(g);
}
// a club-shaped knuckle (pollard head): an ellipsoid swelling at p, stretched along the limb direction d (only ~1.5x the limb)
function knuckle(p, r, R, d = Y) {
  const g = new THREE.SphereGeometry(r, 7, 5), pos = g.attributes.position, sd = R() * 100;
  for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), k = 1 + (hsh(x, y, z, sd) - 0.5) * 0.4; pos.setXYZ(i, x * k, y * 1.6, z * k); }
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, d.clone().normalize()));
  g.computeVertexNormals(); g.translate(p.x, p.y, p.z); return clean(g);
}

// Pollarded London plane (Platanus x acerifolia) as on the esplanade, winter (ref03, Jan): a clean mottled trunk to ~3 m, a
// swollen head, 4-5 scaffold limbs spreading at 20-40 deg, each forking once or twice to knobbly knuckles at 4.5-6 m, so the
// crowns of neighbours (6 m apart) almost knit into a flat table; dense brooms of thin one-year shoots on every knuckle.
// Returns { bark, twig } geometries in tree-local metres (origin at the trunk base).
export function planeTree(seed = 1, { height = 3.0 } = {}) {
  const R = rng(seed * 7919 + 13), bark = [], twig = [];
  const lean = new THREE.Vector3((R() - 0.5) * 0.2, 0, (R() - 0.5) * 0.2);
  const base = new THREE.Vector3(0, -0.15, 0), head = new THREE.Vector3(lean.x, height + (R() - 0.5) * 0.3, lean.z);
  bark.push(limb(base, new THREE.Vector3(lean.x * 0.15, 0.4, lean.z * 0.15), 0.34, 0.24, 9, 1));       // root flare
  bark.push(limb(new THREE.Vector3(lean.x * 0.15, 0.4, lean.z * 0.15), head, 0.24, 0.21, 9, 3, 0, 1.4));
  bark.push(knuckle(head.clone().add(new THREE.Vector3(0, 0.1, 0)), 0.25, R));
  const nP = 4 + (R() < 0.5 ? 1 : 0), a0 = R() * Math.PI * 2, tips = [];
  for (let k = 0; k < nP; k++) {
    const az = a0 + (k / nP) * Math.PI * 2 + (R() - 0.5) * 0.45, el = (22 + R() * 20) * Math.PI / 180, L = 1.5 + R() * 0.7;
    const d = new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
    const p1 = head.clone().addScaledVector(d, L);
    bark.push(limb(head.clone().addScaledVector(d, 0.05), p1, 0.14, 0.1, 6, 3, -0.08));
    bark.push(knuckle(p1, 0.13, R, d));
    const nS = R() < 0.55 ? 2 : 1;
    if (nS === 1 || R() < 0.3) tips.push([p1, 0.7, d]);
    for (let s = 0; s < nS; s++) {
      const az2 = az + (s - (nS - 1) / 2) * (0.6 + R() * 0.4) + (R() - 0.5) * 0.3, el2 = (28 + R() * 30) * Math.PI / 180, L2 = 1.0 + R() * 0.8;
      const d2 = new THREE.Vector3(Math.cos(az2) * Math.cos(el2), Math.sin(el2), Math.sin(az2) * Math.cos(el2));
      const p2 = p1.clone().addScaledVector(d2, L2);
      bark.push(limb(p1, p2, 0.085, 0.065, 5, 2, -0.04));
      bark.push(knuckle(p2, 0.1 + R() * 0.03, R, d2)); tips.push([p2, 1.0, d2]);
    }
  }
  // one-year shoots: a dense broom on every knuckle, fanning upward (the esplanade planes are cut back to the knuckles each winter)
  for (const [p, w, d] of tips) {
    const n = Math.round((11 + R() * 8) * w);
    for (let i = 0; i < n; i++) {
      const az = R() * Math.PI * 2, tilt = (R() * 38) * Math.PI / 180, L = 0.35 + R() * 0.9 * w;
      const dd = new THREE.Vector3(Math.cos(az) * Math.sin(tilt) + d.x * 0.25, Math.cos(tilt), Math.sin(az) * Math.sin(tilt) + d.z * 0.25).normalize();
      const a = p.clone().add(new THREE.Vector3(Math.cos(az) * 0.07, 0.08, Math.sin(az) * 0.07));
      twig.push(limb(a, a.clone().addScaledVector(dd, L), 0.014, 0.004, 3, 1, 0.03 * L));
    }
  }
  return { bark: mergeGeometries(bark, false), twig: mergeGeometries(twig, false) };
}

// Summer canopy for the same pollard (not used by default: the model shows the winter look consistently)
export function planeCanopy(seed = 1) {
  const R = rng(seed * 31 + 5), parts = [];
  for (let i = 0; i < 6; i++) {
    const g = new THREE.IcosahedronGeometry(1, 1), a = R() * Math.PI * 2, r = 1.1 + R() * 0.8;
    g.scale(1.6 + R() * 0.5, 1.1 + R() * 0.4, 1.6 + R() * 0.5).translate(Math.cos(a) * r, 5.6 + R() * 1.0, Math.sin(a) * r);
    parts.push(clean(g));
  }
  return mergeGeometries(parts, false);
}

// Tall dark conifer (coast redwood / cedar silhouette in ref03): straight trunk, crown of jittered tiers.
export function conifer(seed = 1, { H = 26, R0 = 4.2, crownBase = 3.5 } = {}) {
  const R = rng(seed * 104729 + 3), trunk = [], crown = [];
  trunk.push(limb(new THREE.Vector3(0, -0.3, 0), new THREE.Vector3(0, H * 0.92, 0), 0.75, 0.12, 10, 4, 0, 2.5));
  const tiers = 11;
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1), y0 = crownBase + t * (H - crownBase - 2.0), rad = (R0 * (1 - t * 0.85)) * (0.85 + R() * 0.3);
    const g = new THREE.ConeGeometry(rad, (H - crownBase) / tiers * 2.3, 11, 2, true);
    const pos = g.attributes.position;
    const sd = R() * 100;
    for (let k = 0; k < pos.count; k++) {
      const x = pos.getX(k), z = pos.getZ(k), y = pos.getY(k), rr = Math.hypot(x, z), q = hsh(+x.toFixed(3), +y.toFixed(3), +z.toFixed(3), sd), j = rr > 0.01 ? (0.8 + q * 0.45) : 1;
      pos.setXYZ(k, x * j, y + (rr > 0.01 ? (q - 0.5) * 0.8 : 0), z * j);
    }
    g.computeVertexNormals();
    g.rotateY(R() * 6.28).translate((R() - 0.5) * 0.6, y0 + (H - crownBase) / tiers * 1.15, (R() - 0.5) * 0.6);
    crown.push(clean(g));
  }
  return { trunk: mergeGeometries(trunk, false), crown: mergeGeometries(crown, false) };
}

// a shrub mound (juniper / pittosporum), unit size: radius 1, height 1 (scale per instance)
export function shrubMound(seed = 1, detail = 1) {
  const R = rng(seed * 7 + 1), g = new THREE.IcosahedronGeometry(1, detail), pos = g.attributes.position;
  const sd = R() * 100;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const k = 0.85 + hsh(+x.toFixed(3), +y.toFixed(3), +z.toFixed(3), sd) * 0.3; y = y < -0.2 ? -0.2 : y;
    pos.setXYZ(i, x * k, (y + 0.2) / 1.2 * k, z * k);
  }
  g.computeVertexNormals(); return clean(g);
}

// ---------------------------------------------------------------- foliage cards
// a clump of `n` crossed quads of size s at c; normals point away from `centre` (so the crown shades as one volume)
function cardClump(c, s, centre, R, n = 3, up = 0.35) {
  const pos = [], nor = [], uv = [];
  const out = c.clone().sub(centre); out.y = out.y * 0.6 + up * out.length(); out.normalize();
  const a0 = R() * Math.PI;
  for (let k = 0; k < n; k++) {
    const az = a0 + (k / n) * Math.PI, tilt = (R() - 0.5) * 0.9;
    const ax = new THREE.Vector3(Math.cos(az), 0, Math.sin(az)).multiplyScalar(s / 2);
    const ay = new THREE.Vector3(-Math.sin(az) * Math.sin(tilt), Math.cos(tilt), Math.cos(az) * Math.sin(tilt)).multiplyScalar(s / 2);
    const P = [c.clone().sub(ax).sub(ay), c.clone().add(ax).sub(ay), c.clone().add(ax).add(ay), c.clone().sub(ax).add(ay)];
    const U = [[0, 0], [1, 0], [1, 1], [0, 1]], fl = R() < 0.5;
    for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(P[i].x, P[i].y, P[i].z); nor.push(out.x, out.y, out.z); uv.push(fl ? 1 - U[i][0] : U[i][0], U[i][1]); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
// opaque inner core (keeps a card crown from looking see-through), radius profile r(t), t = 0..1 over y0..y1
function core(y0, y1, rFn, sides = 9, rings = 8) {
  const pts = []; for (let i = 0; i <= rings; i++) { const t = i / rings; pts.push(new THREE.Vector2(Math.max(0.01, rFn(t)), y0 + (y1 - y0) * t)); }
  return clean(new THREE.LatheGeometry(pts, sides));
}

// Narrow conifer (incense cedar / young redwood silhouette in ref03): trunk, dark core, needle-spray cards. { trunk, core, cards }
export function conifer2(seed = 1, { H = 15, R0 = 2.5, crownBase = 1.2 } = {}) {
  const R = rng(seed * 7717 + 1), cards = [];
  const prof = (t) => R0 * (t < 0.12 ? 0.7 + 0.3 * t / 0.12 : Math.pow(Math.max(0, (1 - t) / 0.88), 0.8));
  const trunk = limb(new THREE.Vector3(0, -0.3, 0), new THREE.Vector3(0, H * 0.9, 0), 0.42, 0.06, 8, 4, 0, 2.0);
  const n = Math.round(60 + H * 5);
  for (let i = 0; i < n; i++) {
    const t = Math.pow(R(), 0.85), y = crownBase + t * (H - crownBase), r = prof(t) * (0.55 + 0.45 * Math.sqrt(R())), az = R() * Math.PI * 2;
    const c = new THREE.Vector3(Math.cos(az) * r, y, Math.sin(az) * r);
    cards.push(cardClump(c, 1.3 + 1.1 * (1 - t) * R0 / 2.5, new THREE.Vector3(0, y - 0.6, 0), R, 3, 0.4));
  }
  cards.push(cardClump(new THREE.Vector3(0, H - 0.4, 0), 1.4, new THREE.Vector3(0, H - 2, 0), R, 3, 1));
  return { trunk, core: core(crownBase + 0.3, H - 1.2, (t) => prof(t) * 0.62), cards: mergeGeometries(cards, false) };
}

// Round-headed evergreen (coast live oak): short trunk, a few big limbs, ellipsoid crown of leaf cards round a dark core.
export function broadleaf(seed = 1, { H = 10, R0 = 4.5 } = {}) {
  const R = rng(seed * 3301 + 7), bark = [], cards = [];
  const ry = (H - 1.9) / 2, cy = H - ry;               // crown from ~2 m up (magnolia / live oak habit)
  bark.push(limb(new THREE.Vector3(0, -0.3, 0), new THREE.Vector3(0.2, 2.2, 0.1), 0.42, 0.33, 9, 2));
  for (let k = 0; k < 4; k++) { const az = R() * 6.28, e = new THREE.Vector3(Math.cos(az) * R0 * 0.55, cy + (R() - 0.3) * ry * 0.6, Math.sin(az) * R0 * 0.55); bark.push(limb(new THREE.Vector3(0.2, 2.1, 0.1), e, 0.22, 0.06, 6, 3, 0.2)); }
  const n = Math.round(90 + R0 * 18);
  for (let i = 0; i < n; i++) {
    const az = R() * 6.28, el = Math.asin(R() * 1.6 - 0.6), rr = 0.72 + 0.28 * Math.sqrt(R());
    const c = new THREE.Vector3(Math.cos(az) * Math.cos(el) * R0 * rr, cy + Math.sin(el) * ry * rr, Math.sin(az) * Math.cos(el) * R0 * rr);
    cards.push(cardClump(c, 1.6 + R() * 0.8, new THREE.Vector3(0, cy - 1, 0), R, 3, 0.3));
  }
  const coreG = new THREE.SphereGeometry(1, 10, 7); coreG.scale(R0 * 0.78, ry * 0.8, R0 * 0.78).translate(0, cy, 0);
  return { bark: mergeGeometries(bark, false), core: clean(coreG), cards: mergeGeometries(cards, false) };
}

// Bare deciduous tree (winter): recursive limbs from a straight trunk, fine twig brushes at the tips. { bark, twig }
export function bareTree(seed = 1, { H = 12, R0 = 4.5, trunkH = 3.0, depth = 5 } = {}) {
  const R = rng(seed * 4241 + 9), bark = [], twig = [];
  const base = new THREE.Vector3(0, -0.3, 0), top = new THREE.Vector3((R() - 0.5) * 0.4, trunkH, (R() - 0.5) * 0.4);
  const r0 = 0.1 + H * 0.018;
  bark.push(limb(base, top, r0 * 1.25, r0, 9, 2, 0, 1.5));
  const grow = (p, dir, len, r, d) => {
    const end = p.clone().addScaledVector(dir, len);
    if (Math.hypot(end.x, end.z) > R0) { const k = R0 / Math.hypot(end.x, end.z); end.x *= k; end.z *= k; }   // stay in the crown envelope
    if (end.y > H) end.y = H - R() * 0.5;
    (d >= depth ? twig : bark).push(limb(p, end, r, r * 0.68, d >= depth - 1 ? 4 : 6, d >= depth ? 1 : 2, len * 0.04));
    if (d >= depth) return;
    const nb = d === 0 ? 3 + (R() < 0.5 ? 1 : 0) : 2 + (R() < 0.45 ? 1 : 0);
    for (let i = 0; i < nb; i++) {
      const spread = (i === 0 ? 0.12 : d === 0 ? 0.5 : 0.42) + R() * 0.25, az = R() * Math.PI * 2;
      const side = new THREE.Vector3(Math.cos(az), 0, Math.sin(az));
      const nd = dir.clone().multiplyScalar(Math.cos(spread)).addScaledVector(side, Math.sin(spread)); nd.y = Math.max(nd.y, 0.15 + 0.2 * R()); nd.normalize();
      grow(end, nd, len * (i === 0 ? 0.8 : 0.66 + R() * 0.14), r * (i === 0 ? 0.74 : 0.6), d + 1);
    }
    if (d === depth - 1) for (let i = 0; i < 9; i++) {
      const nd = new THREE.Vector3((R() - 0.5) * 1.4, 0.6 + R() * 0.6, (R() - 0.5) * 1.4).normalize();
      twig.push(limb(end, end.clone().addScaledVector(nd, 0.5 + R() * 0.7), 0.012, 0.004, 3, 1));
    }
  };
  grow(top, new THREE.Vector3(0, 1, 0), (H - trunkH) * 0.27, r0 * 0.9, 0);
  return { bark: mergeGeometries(bark, false), twig: mergeGeometries(twig, false) };
}

// a clipped hedge of length L (x), width W (z), height H, with a softly rounded, slightly irregular top. Origin: bottom centre.
export function hedge(L, W, H, seed = 1) {
  const nx = Math.max(1, Math.round(L / 0.8)), g = new THREE.BoxGeometry(L, H, W, nx, 2, 2), sd = seed * 3.7;
  const R = () => 0; void rng;
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const top = y > H / 2 - 0.01, edge = Math.abs(z) > W / 2 - 0.01;
    if (top && edge) { y -= 0.1; z *= 0.9; }
    void R;
    const q1 = hsh(+x.toFixed(3), +y.toFixed(3), +z.toFixed(3), sd), q2 = hsh(+z.toFixed(3), +x.toFixed(3), +y.toFixed(3), sd + 1);
    if (y > -H / 2 + 0.01) { x += (q1 - 0.5) * 0.06; z += Math.sign(z) * (q2 - 0.3) * 0.06; y += top ? (q2 - 0.5) * 0.07 : 0; }
    pos.setXYZ(i, x, y + H / 2, z);
  }
  g.computeVertexNormals(); return clean(g);
}
