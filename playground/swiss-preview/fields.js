// Near-camera field relief: round hay bales on freshly mown meadows and maize rows, placed from the land-cover class
// raster (landcover.js) of each near terrain tile. Positions sit on world-anchored lattices, so the z16 and z17 versions
// of a place hold the same objects and a LOD swap shows no change. Objects grow out of the ground between 600 and 380 m.
import * as THREE from 'three';
import { U, CURV_VERT, ATMOS, SHADOW } from './shaders.js?v=20261219e';
import { C } from './landcover.js?v=7';

const VERT = /* glsl */`
${CURV_VERT}
varying vec3 vW, vN, vC;
varying float vY;
void main() {
  vec4 org = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float grow = smoothstep(600.0, 380.0, length(org.xyz - uCamPos));
  vec3 p = position; p.y *= grow; vY = position.y;
  vec4 wp = modelMatrix * instanceMatrix * vec4(p, 1.0);
  vW = wp.xyz; vN = normalize(mat3(modelMatrix * instanceMatrix) * normal);
  vC = instanceColor;
  gl_Position = projectionMatrix * viewMatrix * curved(wp);
}`;
const FRAG = /* glsl */`
uniform vec3 uCamPos;
uniform float uKind;
varying vec3 vW, vN, vC;
varying float vY;
${ATMOS}
${SHADOW}
void main() {
  vec3 n = normalize(vN);
  float sh = terrainShadow(vW, vec3(0.0, 1.0, 0.0));
  vec3 alb = vC;
  if (uKind > 0.5) alb *= 0.45 + 0.55 * smoothstep(0.0, 2.2, vY) + 0.25 * smoothstep(1.9, 2.3, vY);   // maize: dark base, light tassels
  float ndl = uKind > 0.5 ? max(dot(n, uSunDir) * 0.6 + 0.4, 0.0) : max(dot(n, uSunDir), 0.0);
  vec3 col = alb * (uSunCol * LSUN * ndl * sh + uAmbient * LSKY * (0.6 + 0.4 * n.y));   // [light] LSUN / LSKY palette
  if (uKind < 0.5) { vec3 V = normalize(uCamPos - vW); col += uSunCol * pow(max(dot(reflect(-uSunDir, n), V), 0.0), 30.0) * sh * 0.15 * step(0.5, vC.b * 2.0); }
  col = aerial(col, vW, uCamPos);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const st8 = (seed) => { const v = (seed / 255) * 7.13 + 0.17; return v - Math.floor(v); };   // same as the terrain shader
const h2 = (a, b) => { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// fast height + slope lookup on a tile mesh (bucket grid)
export function heightSampler(n) {
  const pos = n.qm.pos, idx = n.qm.idx;
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (let i = 0; i < n.qm.n; i++) { const x = pos[3 * i], z = pos[3 * i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  const G = 24, gx = G / (x1 - x0 + 1e-3), gz = G / (z1 - z0 + 1e-3), cells = Array.from({ length: G * G }, () => []);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const i0 = Math.max(0, Math.floor((Math.min(pos[a], pos[b], pos[c]) - x0) * gx)), i1 = Math.min(G - 1, Math.floor((Math.max(pos[a], pos[b], pos[c]) - x0) * gx));
    const j0 = Math.max(0, Math.floor((Math.min(pos[a + 2], pos[b + 2], pos[c + 2]) - z0) * gz)), j1 = Math.min(G - 1, Math.floor((Math.max(pos[a + 2], pos[b + 2], pos[c + 2]) - z0) * gz));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) cells[j * G + i].push(t);
  }
  const out = { y: 0, ny: 1 };
  const at = (x, z) => {
    const i = Math.min(G - 1, Math.max(0, Math.floor((x - x0) * gx))), j = Math.min(G - 1, Math.max(0, Math.floor((z - z0) * gz)));
    for (const t of cells[j * G + i]) {
      const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
      const ax = pos[a], az = pos[a + 2], bx = pos[b], bz = pos[b + 2], cx = pos[c], cz = pos[c + 2];
      const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (det === 0) continue;
      const l0 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det, l1 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det, l2 = 1 - l0 - l1;
      if (l0 >= -1e-4 && l1 >= -1e-4 && l2 >= -1e-4) {
        const ux = bx - ax, uy = pos[b + 1] - pos[a + 1], uz = bz - az, vx = cx - ax, vy = pos[c + 1] - pos[a + 1], vz = cz - az;
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        out.y = l0 * pos[a + 1] + l1 * pos[b + 1] + l2 * pos[c + 1]; out.ny = Math.abs(ny) / Math.hypot(nx, ny, nz);
        return out;
      }
    }
    return null;
  };
  return { at, x0, x1, z0, z1 };
}

// Per-tile probe in WORLD coordinates for near-ground placement (meadowlife.js): height/slope, land-cover texel, forest mask.
const probes = new WeakMap();
export function tileProbe(n) {
  let P = probes.get(n); if (P) return P;
  const hs = heightSampler(n), pos = n.qm.pos, uvA = n.mesh.geometry.attributes.uvM.array;
  let iu0 = 0, iu1 = 0, iv0 = 0, iv1 = 0;
  for (let i = 0; i < n.qm.n; i++) { if (uvA[2 * i] < uvA[2 * iu0]) iu0 = i; if (uvA[2 * i] > uvA[2 * iu1]) iu1 = i; if (uvA[2 * i + 1] < uvA[2 * iv0 + 1]) iv0 = i; if (uvA[2 * i + 1] > uvA[2 * iv1 + 1]) iv1 = i; }
  const sx = (pos[3 * iu1] - pos[3 * iu0]) / (uvA[2 * iu1] - uvA[2 * iu0] || 1), ox = pos[3 * iu0] - uvA[2 * iu0] * sx;
  const sz = (pos[3 * iv1 + 2] - pos[3 * iv0 + 2]) / (uvA[2 * iv1 + 1] - uvA[2 * iv0 + 1] || 1), oz = pos[3 * iv0 + 2] - uvA[2 * iv0 + 1] * sz;
  let fm = null, FW = 0, FH = 0;
  if (n.maskCanvas) { FW = n.maskCanvas.width; FH = n.maskCanvas.height; const d = n.maskCanvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, FW, FH).data; fm = new Uint8Array(FW * FH); for (let i = 0; i < fm.length; i++) fm[i] = d[4 * i + 1] > 128 ? 1 : d[4 * i] > 128 ? 2 : 0; }
  let ph = null, PW = 0, PH = 0;
  const lin = new Float32Array(256); for (let i = 0; i < 256; i++) lin[i] = Math.pow(i / 255, 2.2);
  if (n.imgCanvas) { PW = n.imgCanvas.width; PH = n.imgCanvas.height; ph = n.imgCanvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, PW, PH).data; }
  const uv = (x, z, o) => { o.u = (x - n.cx - ox) / sx; o.v = (z - n.cz - oz) / sz; return o.u >= 0 && o.u < 1 && o.v >= 0 && o.v < 1; };
  const t = { u: 0, v: 0 };
  P = {
    node: n,
    at: (x, z) => { const g = hs.at(x - n.cx, z - n.cz); if (g) { g.y += 0; } return g; },   // y is world height (mesh y = 0 origin)
    lc: (x, z) => { if (!n.lc || !uv(x, z, t)) return -1; const L = n.lc; return (Math.floor((1 - t.v) * L.H) * L.W + Math.floor(t.u * L.W)) * 4; },
    data: n.lc ? n.lc.data : null,
    // linear photo colour under (x, z), or null
    photo: (x, z, out) => { if (!ph || !uv(x, z, t)) return null; const i = (Math.min(PH - 1, Math.floor((1 - t.v) * PH)) * PW + Math.min(PW - 1, Math.floor(t.u * PW))) * 4; out[0] = lin[ph[i]]; out[1] = lin[ph[i + 1]]; out[2] = lin[ph[i + 2]]; return out; },
    cover: (x, z) => { if (!fm || !uv(x, z, t)) return 0; return fm[Math.min(FH - 1, Math.floor((1 - t.v) * FH)) * FW + Math.min(FW - 1, Math.floor(t.u * FW))]; },   // 1 forest, 2 water
  };
  probes.set(n, P); return P;
}

export class Fields {
  constructor(scene, terrain) {
    this.terrain = terrain; this.busy = false; this.total = 0; this.enabled = true;
    const bale = new THREE.CylinderGeometry(0.66, 0.66, 1.22, 12); bale.rotateZ(Math.PI / 2); bale.translate(0, 0.6, 0);
    const maize = new THREE.BoxGeometry(1, 2.3, 0.42); maize.translate(0, 1.15, 0);
    this.geo = { bale, maize };
    this.mat = {
      bale: new THREE.ShaderMaterial({ uniforms: { ...U, uKind: { value: 0 } }, vertexShader: VERT, fragmentShader: FRAG }),
      maize: new THREE.ShaderMaterial({ uniforms: { ...U, uKind: { value: 1 } }, vertexShader: VERT, fragmentShader: FRAG }),
    };
  }

  update() {
    if (!this.enabled) return;
    let built = 0; this.busy = false;
    for (const m of this.terrain.drawn) {
      const n = m.userData.node;
      if (n.z < 16 || n.fieldObjs !== undefined || !n.lc) continue;
      if (built >= 2) { this.busy = true; break; }
      this.build(n); built++;
    }
  }

  build(n) {
    const { W, H, data } = n.lc;
    // which classes are here at all?
    let any = false;
    for (let i = 0; i < data.length; i += 4) { const c = data[i]; if (c === C.MAIZE || (c === C.HAY && st8(data[i + 1]) < 0.16 && st8(data[i + 1]) >= 0.08)) { any = true; break; } }
    n.fieldObjs = null;
    if (!any) return;
    const hs = heightSampler(n);
    // local xz -> class-raster pixel via the tile's uvM (affine fit on extreme vertices, as forest.js)
    const pos = n.qm.pos, uvA = n.mesh.geometry.attributes.uvM.array;
    let iu0 = 0, iu1 = 0, iv0 = 0, iv1 = 0;
    for (let i = 0; i < n.qm.n; i++) { if (uvA[2 * i] < uvA[2 * iu0]) iu0 = i; if (uvA[2 * i] > uvA[2 * iu1]) iu1 = i; if (uvA[2 * i + 1] < uvA[2 * iv0 + 1]) iv0 = i; if (uvA[2 * i + 1] > uvA[2 * iv1 + 1]) iv1 = i; }
    const sx = (pos[3 * iu1] - pos[3 * iu0]) / (uvA[2 * iu1] - uvA[2 * iu0] || 1), ox = pos[3 * iu0] - uvA[2 * iu0] * sx;
    const sz = (pos[3 * iv1 + 2] - pos[3 * iv0 + 2]) / (uvA[2 * iv1 + 1] - uvA[2 * iv0 + 1] || 1), oz = pos[3 * iv0 + 2] - uvA[2 * iv0 + 1] * sz;
    const px = (x, z) => {
      const u = (x - ox) / sx, v = (z - oz) / sz;
      if (u < 0 || u >= 1 || v < 0 || v >= 1) return -1;
      return (Math.floor((1 - v) * H) * W + Math.floor(u * W)) * 4;
    };
    const cx = n.cx, cz = n.cz;   // mesh origin: lattices are anchored in world coords (x + cx, z + cz)
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), col = new THREE.Color(), Y = new THREE.Vector3(0, 1, 0);
    const bales = [], baleC = [], rows = [], rowC = [];
    // --- bales: world-anchored jittered 14 m grid, kept on "baled" hay parcels ---
    const B = 14, gx0 = Math.floor((hs.x0 + cx) / B), gx1 = Math.ceil((hs.x1 + cx) / B), gz0 = Math.floor((hs.z0 + cz) / B), gz1 = Math.ceil((hs.z1 + cz) / B);
    for (let gz = gz0; gz <= gz1; gz++) for (let gx = gx0; gx <= gx1; gx++) {
      // [qa] was 55 % of every 14 m cell: an even polka-dot of (black) bales over whole parcels. Swiss bales lie in a few
      // groups per field: bales only in ~1/4 of 70 m patches, 35 % of cells there (about 5x fewer overall)
      if (h2(Math.floor(gx / 5) + 911, Math.floor(gz / 5) - 377) > 0.25 || h2(gx, gz) > 0.35) continue;
      const wx = (gx + h2(gx * 3, gz) ) * B, wz = (gz + h2(gx, gz * 7)) * B, x = wx - cx, z = wz - cz;
      const i = px(x, z); if (i < 0 || data[i] !== C.HAY) continue;
      const k = st8(data[i + 1]); if (k < 0.08 || k >= 0.16) continue;
      const g = hs.at(x, z); if (!g || g.ny < 0.8 || (window.roadHoles?.list?.length && window.roadHoles.test(x + cx, z + cz))) continue;   // not in an underpass cut (roads.holes)
      const ang = data[i + 2] / 255 * Math.PI;
      p.set(x, g.y - 0.08, z); q.setFromAxisAngle(Y, -ang + (h2(gz, gx) - 0.5) * 0.5); s.set(1, 1, 1);
      bales.push(m4.compose(p, q, s).clone());
      const wrap = data[i + 1] & 3;   // per farm: white / pale green / black plastic, or plain hay
      if (wrap === 0) col.setRGB(0.62, 0.63, 0.6); else if (wrap === 1) col.setRGB(0.24, 0.34, 0.2); else if (wrap === 2) col.setRGB(0.035, 0.035, 0.035); else col.setRGB(0.36, 0.3, 0.13);
      baleC.push(col.clone());
    }
    // --- maize: 4 m row segments on a lattice in each parcel's row frame ---
    const seen = new Map();
    for (let i = 0; i < data.length; i += 4) if (data[i] === C.MAIZE) seen.set(data[i + 1] * 256 + data[i + 2], data[i + 2]);
    for (const [key, a8] of seen) {
      const ang = a8 / 255 * Math.PI, dx = Math.cos(ang), dz = Math.sin(ang);   // row direction (x east, z south)
      // tile corners in the rotated frame (world anchored)
      let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
      for (const [x, z] of [[hs.x0, hs.z0], [hs.x1, hs.z0], [hs.x0, hs.z1], [hs.x1, hs.z1]]) {
        const wx = x + cx, wz = z + cz, al = wx * dx + wz * dz, ac = -wx * dz + wz * dx;
        a0 = Math.min(a0, al); a1 = Math.max(a1, al); b0 = Math.min(b0, ac); b1 = Math.max(b1, ac);
      }
      const RS = 0.75, SL = 4;
      for (let rb = Math.floor(b0 / RS); rb <= b1 / RS; rb++) for (let ra = Math.floor(a0 / SL); ra <= a1 / SL; ra++) {
        const al = (ra + 0.5) * SL, ac = rb * RS;
        const x = al * dx - ac * dz - cx, z = al * dz + ac * dx - cz;
        const i = px(x, z); if (i < 0 || data[i] !== C.MAIZE || data[i + 1] * 256 + data[i + 2] !== key) continue;
        const g = hs.at(x, z); if (!g || (window.roadHoles?.list?.length && window.roadHoles.test(x + cx, z + cz))) continue;
        p.set(x, g.y - 0.15, z); q.setFromAxisAngle(Y, -ang); s.set(SL * 1.02, 0.85 + 0.25 * h2(ra, rb), 1);
        rows.push(m4.compose(p, q, s).clone());
        const k = h2(rb, ra * 5);
        rowC.push(col.setRGB(0.07 + 0.02 * k, 0.13 + 0.03 * k, 0.03).clone());
        if (rows.length > 60000) break;
      }
    }
    const objs = [];
    for (const [geo, mat, ms, cs] of [[this.geo.bale, this.mat.bale, bales, baleC], [this.geo.maize, this.mat.maize, rows, rowC]]) {
      if (!ms.length) continue;
      const im = new THREE.InstancedMesh(geo, mat, ms.length);
      ms.forEach((m, i) => { im.setMatrixAt(i, m); im.setColorAt(i, cs[i]); });
      im.frustumCulled = false; n.mesh.add(im); objs.push(im);
      this.total += ms.length;
    }
    const cnt = bales.length + rows.length;
    n.fieldObjs = { dispose: () => { for (const im of objs) { n.mesh?.remove(im); im.dispose(); } this.total -= cnt; } };
  }
}
