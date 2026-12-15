// Low-poly trees and shrubs in the map's own tree style (faceted, flat-shaded crowns of a few blobs; conifers as stacked
// cones), built once per variant and instanced. Origin = trunk base, y up. Each returns { trunk, crown } geometries.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { rng } from '../doe/tex.js?v=2';

// flat-shaded, with a uv per face projected along the face's dominant axis (so a foliage / bark texture reads on every facet)
const flat = (g) => {
  const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (k !== 'position') n.deleteAttribute(k);
  n.computeVertexNormals();
  const p = n.attributes.position, no = n.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(no.getX(i)), ay = Math.abs(no.getY(i)), az = Math.abs(no.getZ(i)), x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const [s, t] = ay >= ax && ay >= az ? [x, z] : ax >= az ? [z, y] : [x, y];
    uv[2 * i] = s / 2.2; uv[2 * i + 1] = t / 2.2;
  }
  n.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return n;
};
const jitter = (g, R, a) => { const p = g.attributes.position, seen = new Map(); for (let i = 0; i < p.count; i++) { const k = p.getX(i).toFixed(3) + ',' + p.getY(i).toFixed(3) + ',' + p.getZ(i).toFixed(3); let d = seen.get(k); if (!d) seen.set(k, d = [(R() - 0.5) * a, (R() - 0.5) * a, (R() - 0.5) * a]); p.setXYZ(i, p.getX(i) + d[0], p.getY(i) + d[1], p.getZ(i) + d[2]); } return g; };
function limb(a, b, r0, r1, sides = 5) {
  const d = new THREE.Vector3().subVectors(b, a), L = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, L, sides, 1, true); g.translate(0, L / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())); g.translate(a.x, a.y, a.z);
  return g;
}
const merge = (list) => flat(mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)).map((g) => { for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k); return g; }), false));

// broadleaf (oak, plane, elm...): straight trunk, two or three limbs, a crown of `blobs` faceted spheres in an ellipsoid
export function roundTree(seed = 1, { H = 11, R0 = 4.2, trunkH = 3.2, blobs = 7, lean = 0 } = {}) {
  const R = rng(seed * 7919 + 13), trunk = [], crown = [];
  const ry = (H - trunkH) / 2, cy = H - ry, top = new THREE.Vector3(lean, trunkH + ry * 0.35, 0);
  const r0 = 0.16 + H * 0.017;
  trunk.push(limb(new THREE.Vector3(0, -0.4, 0), top, r0, r0 * 0.7, 6));
  for (let k = 0; k < 3; k++) { const az = R() * 6.28 + k * 2.1; trunk.push(limb(new THREE.Vector3(lean * 0.4, trunkH * 0.9, 0), new THREE.Vector3(Math.cos(az) * R0 * 0.45, cy - ry * 0.1, Math.sin(az) * R0 * 0.45), r0 * 0.55, r0 * 0.25, 5)); }
  for (let i = 0; i < blobs; i++) {
    const az = (i / blobs) * 6.28 + R() * 0.8, rr = i === 0 ? 0 : 0.42 + R() * 0.3, el = i === 0 ? 0.25 : (R() - 0.35) * 0.9;
    const s = (i === 0 ? 0.72 : 0.5 + R() * 0.16) * R0;
    const g = new THREE.IcosahedronGeometry(1, 1); g.scale(s, s * (ry / R0) * (0.85 + R() * 0.2), s);
    g.translate(Math.cos(az) * rr * R0 + lean, cy + el * ry * 0.7, Math.sin(az) * rr * R0);
    crown.push(jitter(g, R, s * 0.16));
  }
  return { trunk: merge(trunk), crown: merge(crown) };
}

// conifer (coast redwood, deodar cedar): tall trunk, a narrow spire of stacked cones, slightly irregular
export function conifer(seed = 1, { H = 28, R0 = 3.6, base = 3.0, tiers = 8, droop = 0.55 } = {}) {
  const R = rng(seed * 6007 + 5), trunk = [], crown = [];
  const r0 = 0.25 + H * 0.016;
  trunk.push(limb(new THREE.Vector3(0, -0.4, 0), new THREE.Vector3(0, H * 0.85, 0), r0, r0 * 0.25, 7));
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1), y0 = base + (H - base - 2) * t * 0.92, r = R0 * (1 - t * 0.82) * (0.88 + R() * 0.24), h = (H - base) / tiers * (1.9 - t * 0.5);
    const g = new THREE.ConeGeometry(r, h, 8, 1, false); g.translate((R() - 0.5) * 0.4, y0 + h / 2, (R() - 0.5) * 0.4);
    g.rotateY(R() * 6.28);
    crown.push(jitter(g, R, r * 0.18 * droop));
  }
  return { trunk: merge(trunk), crown: merge(crown) };
}

// pollarded London plane in a street planter: a 3 m trunk, knuckled limbs, a compact rounded crown
export function pollard(seed = 1, { H = 7.5, R0 = 2.6 } = {}) {
  const R = rng(seed * 3301 + 3), trunk = [], crown = [];
  trunk.push(limb(new THREE.Vector3(0, -0.4, 0), new THREE.Vector3(0, 3.1, 0), 0.2, 0.16, 6));
  const ends = [];
  for (let k = 0; k < 4; k++) { const az = k * 1.57 + R() * 0.6, e = new THREE.Vector3(Math.cos(az) * 1.1, 4.6 + R() * 0.6, Math.sin(az) * 1.1); ends.push(e); trunk.push(limb(new THREE.Vector3(0, 3.0, 0), e, 0.12, 0.09, 5)); }
  for (const e of ends) { const g = new THREE.IcosahedronGeometry(0.18, 0); g.translate(e.x, e.y, e.z); trunk.push(g); }
  for (let i = 0; i < 5; i++) {
    const az = i * 1.26 + R() * 0.5, rr = i === 0 ? 0 : 0.55, s = (i === 0 ? 0.8 : 0.58) * R0;
    const g = new THREE.IcosahedronGeometry(1, 1); g.scale(s, s * 0.78, s); g.translate(Math.cos(az) * rr * R0, H - R0 * 0.85 + (i === 0 ? 0.3 : 0), Math.sin(az) * rr * R0);
    crown.push(jitter(g, R, s * 0.15));
  }
  return { trunk: merge(trunk), crown: merge(crown) };
}

// shrub mound (clipped evergreen, juniper, ivy hump): a squashed faceted ball, unit size (scale it)
export function shrub(seed = 1, detail = 1) {
  const R = rng(seed * 911 + 1), g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setY(i, y < -0.2 ? -0.2 : y); }
  g.translate(0, 0.2, 0);
  return flat(jitter(g, R, 0.14));
}
