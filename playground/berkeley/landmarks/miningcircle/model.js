// The fountain in the island of Hearst Mining Circle, UC Berkeley: a round pool, 16 m across, in a low white concrete
// rim nearly flush with the lawn, still dark water (no jets), and a stainless-steel sculpture of intertwined rings
// standing in the middle at water level. Placed from the aerial (centre and radius measured on the ESRI imagery); the
// loop road, kerbs, crosswalks, sidewalks and the island lawn around it are the grounds module's. Not lit at night.
// Geometry is built once and kept for dusk/night (only the materials change). See opus/NOTES.md.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { envGradient, envNight } from '../doe/tex.js?v=2';

export const CENTER = [72.48, -180.1];
const R_OUT = 8.0, R_IN = 7.3, SEG = 96;       // rim outer / inner radius (m), segments round the circle
const RIM_UP = 0.12, WATER_DOWN = 0.1;          // rim top above the highest ground under it; water below the rim top

let CACHE = null;                                // { geos: {rim, water, steel, base}, tris }

function rimGeometry(cx, cz, H, yTop) {
  // top annulus + outer face down into the ground + inner face down to below the water
  const pos = [], idx = [];
  const yIn = yTop - WATER_DOWN - 0.25;
  for (let i = 0; i <= SEG; i++) {
    const a = (i / SEG) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const xo = cx + R_OUT * c, zo = cz + R_OUT * s, xi = cx + R_IN * c, zi = cz + R_IN * s;
    const yFoot = H(xo, zo) - 0.15;
    // 0 outer top, 1 inner top, 2 outer foot, 3 inner foot (separate vertices per face for flat normals across the edge)
    pos.push(xo, yTop, zo, xi, yTop, zi, xo, yTop, zo, xo, yFoot, zo, xi, yTop, zi, xi, yIn, zi);
  }
  for (let i = 0; i < SEG; i++) {
    const a = i * 6, b = (i + 1) * 6;
    idx.push(a, a + 1, b, a + 1, b + 1, b);                       // top (faces up)
    idx.push(a + 2, b + 2, a + 3, b + 2, b + 3, a + 3);           // outer face (faces out)
    idx.push(a + 4, a + 5, b + 4, a + 5, b + 5, b + 4);           // inner face (faces the water)
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  g.computeVertexNormals();
  // world-scaled uv for the concrete texture
  const p = g.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[2 * i] = (p.getX(i) + p.getZ(i)) * 0.5; uv[2 * i + 1] = (p.getY(i) - p.getZ(i)) * 0.5; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

function sculpture(cx, cz, yW) {
  // three stainless rings (R 1.05 m, tube 8 cm) linked through each other, tilted, on a low dark granite drum at water level
  const rings = [], R = 1.05, r = 0.08;
  const yC = yW + 0.25 + R;                                      // ring centres: their lowest point just meets the drum
  const spec = [[0, 0.0, 0.0, 0.35], [2.1, 0.55, 0.2, -0.2], [4.2, -0.5, -0.15, 0.1]];   // yaw, tilt, offset along yaw, lift
  for (const [yaw, tilt, off, lift] of spec) {
    const t = new THREE.TorusGeometry(R, r, 10, 44);
    t.rotateX(tilt); t.rotateY(yaw);
    t.translate(cx + Math.cos(yaw) * off * 0.6, yC + lift * 0.3, cz + Math.sin(yaw) * off * 0.6);
    rings.push(t);
  }
  const steel = mergeGeometries(rings.map((g) => g.toNonIndexed()));
  const base = new THREE.CylinderGeometry(0.55, 0.62, 0.45, 20, 1, false);
  base.translate(cx, yW + 0.25 - 0.225, cz);
  return { steel, base: base.toNonIndexed() };
}

// height of the map's terrain grid (bilinear on its own triangles, as the ground modules read it), around the pool only
function terrainH(root) {
  root.updateMatrixWorld(true);
  const v = new THREE.Vector3(), P = [], [cx, cz] = CENTER;
  root.traverse((m) => {
    if (!m.isMesh) return;
    const pos = m.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld); if (Math.abs(v.x - cx) < 25 && Math.abs(v.z - cz) < 25) P.push(v.x, v.y, v.z); }
  });
  const xs = [...new Set(P.filter((_, i) => i % 3 === 0).map((x) => Math.round(x * 10) / 10))].sort((a, b) => a - b);
  const zs = [...new Set(P.filter((_, i) => i % 3 === 2).map((z) => Math.round(z * 10) / 10))].sort((a, b) => a - b);
  const dx = (xs[xs.length - 1] - xs[0]) / (xs.length - 1), dz = (zs[zs.length - 1] - zs[0]) / (zs.length - 1), x0 = xs[0], z0 = zs[0];
  const nx = xs.length, nz = zs.length, G = new Float32Array(nx * nz);
  for (let i = 0; i < P.length; i += 3) G[Math.round((P[i + 2] - z0) / dz) * nx + Math.round((P[i] - x0) / dx)] = P[i + 1];
  return (x, z) => {
    const fx = (x - x0) / dx, fz = (z - z0) / dz, i = Math.min(nx - 2, Math.max(0, Math.floor(fx))), j = Math.min(nz - 2, Math.max(0, Math.floor(fz)));
    const s = fx - i, t = fz - j, k = j * nx + i, h00 = G[k], h10 = G[k + 1], h01 = G[k + nx], h11 = G[k + nx + 1];
    return s + t <= 1 ? h00 + s * (h10 - h00) + t * (h01 - h00) : h11 + (1 - s) * (h01 - h11) + (1 - t) * (h10 - h11);
  };
}

const triCount = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;

export async function build(THREE_, ctx) {
  const t0 = performance.now();
  const T = ctx.time || 'day', NIGHT = T === 'night', DARK = NIGHT || T === 'dusk';
  // the bare terrain (not the old site layer, which may still hold raised features here in the lab)
  const H = ctx.terrain ? terrainH(ctx.terrain) : (x, z) => (ctx.sampleGround ? ctx.sampleGround(x, z) : 0);
  const [cx, cz] = CENTER;
  if (!CACHE) {
    // the rim stands RIM_UP above the highest ground under it; the water fills the pool to WATER_DOWN below the rim top,
    // and at least 5 cm over the highest ground inside the pool
    let hRim = -1e9, hIn = -1e9;
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      for (const r of [R_IN, (R_IN + R_OUT) / 2, R_OUT]) hRim = Math.max(hRim, H(cx + r * Math.cos(a), cz + r * Math.sin(a)));
      for (const r of [1, 3, 5, 6.8]) hIn = Math.max(hIn, H(cx + r * Math.cos(a), cz + r * Math.sin(a)));
    }
    const yTop = Math.max(hRim + RIM_UP, hIn + 0.05 + WATER_DOWN), yW = yTop - WATER_DOWN;
    const rim = rimGeometry(cx, cz, H, yTop);
    const water = new THREE.CircleGeometry(R_IN + 0.02, SEG); water.rotateX(-Math.PI / 2); water.translate(cx, yW, cz);
    const { steel, base } = sculpture(cx, cz, yW);
    const geos = { rim, water, steel, base };
    for (const g of Object.values(geos)) g.computeBoundingSphere();
    CACHE = { geos, yTop, yW, tris: Object.values(geos).reduce((s, g) => s + triCount(g), 0) };
  }
  const env = NIGHT ? envNight() : envGradient();
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const concTex = (() => {   // light speckled concrete
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    g.fillStyle = '#e9e6df'; g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 900; i++) { const v = 205 + Math.floor(Math.random() * 40); g.fillStyle = `rgb(${v},${v - 2},${v - 6})`; g.fillRect(Math.random() * 128, Math.random() * 128, 1.5, 1.5); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  })();
  const mats = {
    rim: std({ map: concTex, color: 0xffffff, roughness: 0.85, metalness: 0, envMap: env, envMapIntensity: 0.3 }),
    // still, dark, reflective: the pool floor is dark, so the surface reads as a mirror of the sky and the trees
    water: std({ color: DARK ? 0x0c1416 : 0x1b2a2d, roughness: 0.04, metalness: 0.35, envMap: env, envMapIntensity: DARK ? 0.5 : 1.0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    steel: std({ color: 0xd9dde0, roughness: 0.22, metalness: 0.95, envMap: env, envMapIntensity: 1.1 }),
    base: std({ color: 0x3b3c3e, roughness: 0.6, metalness: 0.1, envMap: env, envMapIntensity: 0.4 }),
  };
  const root = new THREE.Group(); root.name = 'miningcircle';
  for (const [k, g] of Object.entries(CACHE.geos)) {
    const m = new THREE.Mesh(g, mats[k]); m.name = 'miningcircle_' + k;
    m.castShadow = k === 'steel' || k === 'base'; m.receiveShadow = true;
    root.add(m);
  }
  const ms = Math.round(performance.now() - t0);
  root.userData.tris = CACHE.tris;
  if (typeof window !== 'undefined') window.__miningcircleInfo = { tris: CACHE.tris, ms, rimTop: +CACHE.yTop.toFixed(2), water: +CACHE.yW.toFixed(2) };
  console.log('[miningcircle] triangles', CACHE.tris, 'build ms', ms);
  return root;
}
