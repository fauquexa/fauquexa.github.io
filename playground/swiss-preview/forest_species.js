// Procedural tree species for the forest layer: per species a few seeded variants, built once at startup as real-size
// meshes (tapered, curved trunks and limbs with bark; alpha-cut leaf-cluster or needle-branch cards), plus an impostor
// atlas baked from exactly those meshes (8 azimuths x 2 elevations + top, albedo and normal), so a tree switches from
// mesh to billboard without changing shape or colour. Textures: data/tex/forest_atlas.webp (tools/forest_tex.py, CC0).
import * as THREE from 'three';

// species: nominal size (m), crown shape, cards, bark, colour (linear albedo mean of the sunlit foliage)
// colours aim at what a summer aerial photo shows: spruce ~ sRGB 52/68/40, broadleaf brighter and yellower
const lin = (r, g, b) => [r, g, b].map((v) => (v / 255) ** 2.2);
export const SPECIES = [
  { name: 'spruce', kind: 'con', H: 27, R: 3.3, cell: 'spruce', bark: 'bark_rough', col: lin(52, 68, 40), spacing: 0.42, per: 7, droop: 0.42, top: 0.85 },
  { name: 'fir', kind: 'con', H: 28, R: 3.7, cell: 'fir', bark: 'bark_smooth', col: lin(46, 62, 43), spacing: 0.4, per: 7, droop: 0.12, top: 0.6 },
  { name: 'larch', kind: 'con', H: 26, R: 3.8, cell: 'larch', bark: 'bark_rough', col: lin(80, 100, 46), spacing: 0.6, per: 6, droop: 0.3, top: 0.9 },
  { name: 'beech', kind: 'brd', H: 25, R: 5.4, cell: 'beech', bark: 'bark_smooth', col: lin(78, 104, 42), cards: 210, card: 3.0, bole: 0.24, limbs: 5, gaps: 0.25 },
  { name: 'maple', kind: 'brd', H: 22, R: 5.6, cell: 'maple', bark: 'bark_smooth', col: lin(72, 100, 40), cards: 170, card: 3.6, bole: 0.22, limbs: 4, gaps: 0.3 },
  { name: 'ash', kind: 'brd', H: 26, R: 5.0, cell: 'ash', bark: 'bark_rough', col: lin(84, 104, 50), cards: 160, card: 3.3, bole: 0.3, limbs: 4, gaps: 0.42 },
  { name: 'shrub', kind: 'brd', H: 6, R: 2.6, cell: 'shrub', bark: 'twig', col: lin(74, 98, 44), cards: 60, card: 2.0, bole: 0.06, limbs: 4, gaps: 0.2 },
];
export const NV = 4;                  // variants per species
export const NVAR = SPECIES.length * NV;

// species by the tile data: type (0 broadleaf, 1 conifer, 2 shrub), ground altitude, stable per-tree random u
export function pickSpecies(type, alt, u) {
  if (type === 2) return 6;
  if (type === 1) {
    const pl = Math.min(0.45, Math.max(0, (alt - 1350) / 700)), pf = alt < 1300 ? 0.3 : 0.1;
    return u < pl ? 2 : u < pl + pf ? 1 : 0;
  }
  const pb = alt < 1100 ? 0.5 : alt < 1400 ? 0.3 : 0.08, pm = alt < 1100 ? 0.25 : 0.45;
  return u < pb ? 3 : u < pb + pm ? 4 : 5;
}

// ---------------- geometry builder ----------------
class Builder {
  constructor() { this.p = []; this.n = []; this.uv = []; this.m = []; this.i = []; }
  v(x, y, z, nx, ny, nz, u, w, mat, ao) {
    this.p.push(x, y, z); this.n.push(nx, ny, nz); this.uv.push(u, w); this.m.push(mat, ao); return this.p.length / 3 - 1;
  }
  // tube along points (each {x,y,z,r}), bark uv tiled (u around, v along, metres / 1.2)
  tube(pts, sides, ao0 = 0.6, ao1 = 0.85) {
    const base = this.p.length / 3; let len = 0;
    for (let k = 0; k < pts.length; k++) {
      const a = pts[k], b = pts[Math.min(k + 1, pts.length - 1)], c = pts[Math.max(k - 1, 0)];
      const t = new THREE.Vector3(b.x - c.x, b.y - c.y, b.z - c.z).normalize();
      const ref = Math.abs(t.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
      const s1 = new THREE.Vector3().crossVectors(t, ref).normalize(), s2 = new THREE.Vector3().crossVectors(t, s1).normalize();
      if (k > 0) len += Math.hypot(a.x - c.x, a.y - c.y, a.z - c.z);
      const circ = Math.max(2 * Math.PI * a.r, 0.3);
      for (let s = 0; s <= sides; s++) {
        const ang = s / sides * Math.PI * 2, cx = Math.cos(ang), sx = Math.sin(ang);
        const nx = s1.x * cx + s2.x * sx, ny = s1.y * cx + s2.y * sx, nz = s1.z * cx + s2.z * sx;
        this.v(a.x + nx * a.r, a.y + ny * a.r, a.z + nz * a.r, nx, ny, nz, s / sides * Math.max(1, Math.round(circ / 0.9)), len / 1.2, 0,
          ao0 + (ao1 - ao0) * k / Math.max(pts.length - 1, 1));
      }
    }
    for (let k = 0; k < pts.length - 1; k++) for (let s = 0; s < sides; s++) {
      const a = base + k * (sides + 1) + s, b = a + 1, c = a + sides + 1, d = c + 1;
      this.i.push(a, c, b, b, c, d);
    }
  }
  // quad card: o = anchor, U/V axes (full extents), cell uv rect, uv range inside the cell, normals given per corner
  card(o, U, V, rect, u0, v0, u1, v1, nrm, aos) {
    const P = [[0, 0], [1, 0], [1, 1], [0, 1]], base = this.p.length / 3;
    P.forEach(([a, b], k) => {
      const x = o.x + U.x * a + V.x * b, y = o.y + U.y * a + V.y * b, z = o.z + U.z * a + V.z * b;
      const n = nrm[k];
      // atlas uv (v up = cell top): rows of the atlas run top-down
      const cu = rect[0] + (u0 + (u1 - u0) * a) * rect[2], cv = 1 - (rect[1] + (1 - (v0 + (v1 - v0) * b)) * rect[3]);
      this.v(x, y, z, n.x, n.y, n.z, cu, cv, 1, aos[k]);
    });
    this.i.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aM', new THREE.Float32BufferAttribute(this.m, 2));       // x: 0 bark, 1 foliage card; y: ambient occlusion
    g.setIndex(this.i);
    g.computeBoundingBox();
    return g;
  }
}

function rng(seed) { let s = seed % 2147483647; if (s <= 0) s += 2147483646; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

// curved trunk / limb as a list of rings
function curve(p0, p1, r0, r1, bend, n, rnd) {
  const d = V3(p1.x - p0.x, p1.y - p0.y, p1.z - p0.z), side = V3(-d.z, 0, d.x).normalize();
  if (!isFinite(side.x) || side.lengthSq() < 1e-6) side.set(1, 0, 0);
  const side2 = V3().crossVectors(d.clone().normalize(), side).normalize(), ph = rnd() * 6.28;
  const pts = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n, b = Math.sin(t * Math.PI) * bend, w = Math.sin(t * Math.PI * 2 + ph) * bend * 0.35;
    pts.push({ x: p0.x + d.x * t + side.x * b + side2.x * w, y: p0.y + d.y * t + side.y * b + side2.y * w, z: p0.z + d.z * t + side.z * b + side2.z * w,
      r: r0 + (r1 - r0) * Math.pow(t, 0.8) });
  }
  return pts;
}

function conifer(sp, v, meta) {
  const rnd = rng(1000 + v * 7919 + sp.H * 31), B = new Builder();
  const H = sp.H * (0.9 + 0.2 * rnd()), R = sp.R * (0.85 + 0.3 * rnd());
  const rect = meta.cells[sp.cell].uv, lead = meta.cells.leader.uv;
  // trunk: tapered, slightly curved, to the top
  const lean = V3((rnd() - 0.5) * 0.5, 0, (rnd() - 0.5) * 0.5);
  const trunkPts = curve(V3(0, -0.3, 0), V3(lean.x, H, lean.z), H * 0.012 + 0.08, 0.02, 0.18 + rnd() * 0.2, 9, rnd);
  B.tube(trunkPts, 7, 0.45, 0.8);
  const axis = (y) => { const t = Math.min(Math.max(y / H, 0), 1); const k = Math.min(Math.floor(t * 9), 8), f = t * 9 - k; const a = trunkPts[k], b = trunkPts[k + 1]; return V3(a.x + (b.x - a.x) * f, y, a.z + (b.z - a.z) * f); };
  const base = H * (0.06 + 0.1 * rnd());
  let whorl = 0;
  for (let y = base; y < H * 0.97; y += sp.spacing * (0.8 + 0.4 * rnd()), whorl++) {
    const t = (y - base) / (H - base);
    const prof = Math.pow(1 - t, sp.top) * (0.8 + 0.25 * rnd());              // crown radius profile (cone / rounded top)
    const nb = sp.per - (rnd() < 0.3 ? 1 : 0), rot = rnd() * 6.28;
    for (let b = 0; b < nb; b++) {
      if (rnd() < 0.06 + 0.1 * (1 - t)) continue;                              // missing branches: gaps in the silhouette
      const az = rot + b / nb * Math.PI * 2 + (rnd() - 0.5) * 0.5;
      const L = Math.max(0.35, R * prof * (0.75 + 0.45 * rnd()));
      const droop = (sp.droop * (1 - t) * 0.9 + 0.05 - (t > 0.85 ? 0.35 : 0)) * (0.7 + 0.6 * rnd());   // radians, down
      const dir = V3(Math.cos(az) * Math.cos(droop), -Math.sin(droop), Math.sin(az) * Math.cos(droop));
      const o = axis(y);
      const len = L / 0.82;                                                    // branch spans u 0.015..0.82 of the card
      const U = dir.clone().multiplyScalar(len);
      // card "up" perpendicular to the branch, rolled: most branch fans lie flat, some stand up (volume from every side)
      const flat = rnd() < 0.62, roll = (flat ? 1.25 + rnd() * 0.32 : 0.15 + rnd() * 0.5) * (rnd() < 0.5 ? 1 : -1);
      const up0 = V3(0, 1, 0).sub(dir.clone().multiplyScalar(dir.y)).normalize();
      const side = V3().crossVectors(dir, up0).normalize();
      const up = up0.clone().multiplyScalar(Math.cos(roll)).add(side.multiplyScalar(Math.sin(roll)));
      const hgt = len * 1.25;                                                  // card height (branch at 40 % of it)
      const Vv = up.clone().multiplyScalar(hgt);
      const org = o.clone().sub(up.clone().multiplyScalar(hgt * 0.6));
      const out = V3(dir.x, 0.35, dir.z).normalize();
      const n0 = out.clone().lerp(up, 0.25).normalize(), nT = V3(0, 1, 0).lerp(out, 0.6).normalize();
      const aIn = 0.42 + 0.25 * t, aOut = 0.85 + 0.15 * t;
      B.card(org, U, Vv, rect, 0, 0, 1, 1, [nT, n0, n0, nT], [aIn, aOut, aOut, aIn]);
    }
  }
  // leader: two crossed vertical cards at the top
  const lh = Math.max(1.6, H * 0.1), lw = lh * 0.8, top = axis(H * 0.97);
  for (const a of [0, Math.PI / 2]) {
    const U = V3(Math.cos(a) * lw, 0, Math.sin(a) * lw), Vv = V3(0, lh, 0), o = V3(top.x - U.x / 2, top.y - lh * 0.85, top.z - U.z / 2);
    const n = V3(-Math.sin(a), 0.5, Math.cos(a)).normalize();
    B.card(o, U, Vv, lead, 0, 0, 1, 1, [n, n, n, n], [0.8, 0.8, 1, 1]);
  }
  return { geo: B.geometry(), H, R };
}

function broadleaf(sp, v, meta) {
  const rnd = rng(5000 + v * 104729 + sp.H * 13), B = new Builder();
  const H = sp.H * (0.88 + 0.24 * rnd()), R = sp.R * (0.85 + 0.3 * rnd());
  const rect = meta.cells[sp.cell].uv;
  const bole = H * sp.bole * (0.85 + 0.3 * rnd());
  const cy = bole + (H - bole) * 0.5, ry = (H - bole) * 0.5, rx = R, rz = R * (0.85 + 0.3 * rnd());
  const lean = V3((rnd() - 0.5) * 0.8, 0, (rnd() - 0.5) * 0.8);
  const top = V3(lean.x * 0.5, bole, lean.z * 0.5);
  const r0 = sp.name === 'shrub' ? 0.05 : H * 0.014 + 0.08;
  B.tube(curve(V3(0, -0.3, 0), top, r0, r0 * 0.75, 0.15 + 0.2 * rnd(), 5, rnd), sp.name === 'shrub' ? 4 : 7, 0.45, 0.6);
  // limbs into the crown, each with a few side branches
  const ends = [];
  for (let l = 0; l < sp.limbs; l++) {
    const az = l / sp.limbs * Math.PI * 2 + rnd() * 0.8, f = 0.45 + 0.25 * rnd();
    const e = V3(Math.cos(az) * rx * f, cy + ry * (0.1 + 0.5 * rnd()), Math.sin(az) * rz * f);
    const pts = curve(top, e, r0 * 0.6, r0 * 0.12, 0.6 + rnd() * 0.6, 4, rnd);
    B.tube(pts, sp.name === 'shrub' ? 3 : 5, 0.5, 0.7);
    ends.push(e);
    for (let k = 0; k < 2; k++) {
      const m = pts[2 + k], az2 = az + (rnd() - 0.5) * 1.8;
      const e2 = V3(m.x + Math.cos(az2) * rx * 0.35, m.y + ry * (0.15 + 0.35 * rnd()), m.z + Math.sin(az2) * rz * 0.35);
      B.tube(curve(V3(m.x, m.y, m.z), e2, m.r * 0.6, 0.02, 0.3, 2, rnd), 3, 0.55, 0.75);
      ends.push(e2);
    }
  }
  // foliage clusters: biased to the crown shell, with a few open sectors (sky gaps); cards face outward, twigs inward
  const gapDirs = [0, 1, 2].map(() => V3(rnd() - 0.5, (rnd() - 0.3) * 0.8, rnd() - 0.5).normalize());
  let placed = 0;
  for (let k = 0; k < sp.cards * 3 && placed < sp.cards; k++) {
    const d = V3(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1); if (d.lengthSq() > 1 || d.lengthSq() < 0.01) continue;
    d.normalize();
    if (gapDirs.some((g) => d.dot(g) > 1 - sp.gaps * 0.6) && rnd() < 0.85) continue;
    if (d.y < -0.55 && rnd() < 0.7) continue;                                  // fewer clusters under the crown
    const rf = 0.35 + 0.65 * Math.sqrt(rnd());
    const c = V3(d.x * rx * rf, cy + d.y * ry * rf, d.z * rz * rf);
    const out = V3(d.x / rx, d.y / ry, d.z / rz).normalize();                  // ellipsoid normal
    const nrm = out.clone().multiplyScalar(0.8).add(V3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5)).normalize();
    const size = sp.card * (0.75 + 0.5 * rnd());
    // card plane: normal nrm, "up" (twig base -> leaves) roughly outward-upward
    let up = out.clone().add(V3(0, 0.6, 0)); up.sub(nrm.clone().multiplyScalar(up.dot(nrm))); if (up.lengthSq() < 1e-4) up = V3(0, 1, 0); up.normalize();
    const right = V3().crossVectors(up, nrm).normalize();
    const U = right.clone().multiplyScalar(size), Vv = up.clone().multiplyScalar(size);
    const o = c.clone().sub(U.clone().multiplyScalar(0.5)).sub(Vv.clone().multiplyScalar(0.25));
    const ln = out.clone().lerp(nrm, 0.25).normalize();
    const ao = Math.min(1, 0.4 + 0.6 * rf * (0.85 + 0.15 * (d.y + 1) / 2));
    B.card(o, U, Vv, rect, 0, 0, 1, 1, [ln, ln, ln, ln], [ao * 0.8, ao * 0.8, ao, ao]);
    placed++;
  }
  return { geo: B.geometry(), H, R: Math.max(rx, rz) };
}

export function buildVariants(meta) {
  const out = [];
  for (const sp of SPECIES) for (let v = 0; v < NV; v++) {
    const r = sp.kind === 'con' ? conifer(sp, v, meta) : broadleaf(sp, v, meta);
    const bb = r.geo.boundingBox;
    r.cy = (bb.min.y + bb.max.y) / 2;
    r.rad = Math.max((bb.max.y - bb.min.y) / 2, Math.hypot(Math.max(-bb.min.x, bb.max.x), Math.max(-bb.min.z, bb.max.z))) * 1.04;
    r.bnd = impBounds(r.geo, r.cy, r.rad);
    r.sp = sp; r.bark = meta.cells[sp.bark].uv;
    const m = meta.cells[sp.cell].mean;
    r.tint = sp.col.map((c, k) => c / Math.max(m[k], 1e-3));                  // scan mean -> species colour
    out.push(r);
  }
  return out;
}

// ---------------- shared GLSL ----------------
// atlas sampling for bark (tiled inside its cell, explicit gradients: no seam at the wrap) and foliage cards
export const ATLAS_GLSL = /* glsl */`
uniform sampler2D uAtlas;
uniform vec4 uBark;           // bark cell rect (u0, v0 from the top, w, h)
uniform vec3 uTint;
vec4 treeTex(vec2 uv, float mat) {
  vec4 r0 = vec4(0.0);
  // [perf] derivatives taken before the branch and explicit-gradient fetches in both arms: an implicit-gradient fetch in
  // one arm makes the D3D compiler (ANGLE) flatten the if, so bark and leaf were both fetched on every pixel. Same image.
  vec2 gx = dFdx(uv), gy = dFdy(uv);
  if (mat < 0.5) {
    vec2 r = vec2(uBark.x, 1.0 - uBark.y - uBark.w) + vec2(0.01, 0.01) * uBark.zw;
    vec2 sz = uBark.zw * 0.98;
    vec2 t = r + fract(uv) * sz;
    vec4 c = textureGrad(uAtlas, t, gx * sz, gy * sz);
    r0 = vec4(c.rgb * (uBark.x > 0.2 ? 0.62 : 0.75), 1.0);   // smooth (light) bark darker
    // [qa] the atlas bark is warm brown (linear r:b ~2.4): orange-red trunks in sun, magenta under the blue sky fill.
    // Beech / ash / maple / spruce bark is near-neutral grey(-brown): keep 45 % of the chroma (near meshes and impostors)
    r0.rgb = mix(vec3(dot(r0.rgb, vec3(0.2126, 0.7152, 0.0722))), r0.rgb, 0.45);
  } else {
    vec4 c = textureGrad(uAtlas, uv, gx, gy);
    r0 = vec4(c.rgb * uTint, c.a);
  }
  return r0;
}`;

// ---------------- impostor atlas: 17 views per variant (8 az x [12 deg, 45 deg] + top), 128 px, albedo + normal --------
export const IMP = { S: 128, VIEWS: 17, COLS: 32, ROWS: 16, EL: [12, 45, 89] };
// [objects] tight impostor quad: the union over the 17 baked views of the variant's projected vertices, in units of the
// bake radius around the crown centre (half width, bottom, top). The runtime billboard frame is the bake camera's frame,
// so every baked pixel lies inside; the top view is rotated in the shader (its extent is used as a radius); mirrored
// trees flip x (symmetric half width). About 2 texels of margin for the bilinear / mip footprint.
function impBounds(geo, cy, rad) {
  const P = geo.attributes.position.array;
  let hx = 0, y0 = 0, y1 = 0, rt = 0;
  for (let k = 0; k < IMP.VIEWS; k++) {
    const d = ImpostorBaker.viewDir(k), up = k === 16 ? V3(0, 0, -1) : V3(0, 1, 0);
    const xc = V3().crossVectors(up, d).normalize(), yc = V3().crossVectors(d, xc);
    for (let i = 0; i < P.length; i += 3) {
      const px = P[i], py = P[i + 1] - cy, pz = P[i + 2];
      const x = (px * xc.x + py * xc.y + pz * xc.z) / rad, y = (px * yc.x + py * yc.y + pz * yc.z) / rad;
      if (k === 16) rt = Math.max(rt, Math.hypot(x, y));
      else { hx = Math.max(hx, Math.abs(x)); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    }
  }
  const m = 0.035;
  hx = Math.max(hx, rt); y0 = Math.min(y0, -rt); y1 = Math.max(y1, rt);
  return [Math.min(1, hx + m), Math.max(-1, y0 - m), Math.min(1, y1 + m)];
}
export class ImpostorBaker {
  constructor(renderer, variants, atlasTex) {
    this.r = renderer; this.vars = variants; this.next = 0; this.done = false;
    const W = IMP.COLS * IMP.S, Hh = IMP.ROWS * IMP.S;
    const opt = { minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true };
    this.alb = new THREE.WebGLRenderTarget(W, Hh, opt); this.nrm = new THREE.WebGLRenderTarget(W, Hh, opt);
    this.alb.texture.colorSpace = THREE.NoColorSpace; this.nrm.texture.colorSpace = THREE.NoColorSpace;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
    this.scene = new THREE.Scene();
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uAtlas: { value: atlasTex }, uBark: { value: new THREE.Vector4() }, uTint: { value: new THREE.Vector3() }, uPass: { value: 0 } },
      vertexShader: /* glsl */`
        attribute vec2 aM; varying vec2 vUv; varying float vMat, vAO; varying vec3 vN;
        void main() { vUv = uv; vMat = aM.x; vAO = aM.y; vN = normalize((viewMatrix * vec4(normal, 0.0)).xyz);
          gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */`
        uniform float uPass; varying vec2 vUv; varying float vMat, vAO; varying vec3 vN;
        ${ATLAS_GLSL}
        void main() {
          vec4 c = treeTex(vUv, vMat);
          if (c.a < 0.35) discard;
          vec3 n = normalize(vN); if (!gl_FrontFacing && vMat < 0.5) n = -n;
          gl_FragColor = uPass < 0.5 ? vec4(sqrt(max(c.rgb * vAO, 0.0)), 1.0) : vec4(n * 0.5 + 0.5, 1.0);
        }`,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.mat); this.mesh.frustumCulled = false; this.scene.add(this.mesh);
  }
  static viewDir(k) {     // k 0..16 -> unit vector from the tree to the bake camera (tree frame)
    const ring = k < 8 ? 0 : k < 16 ? 1 : 2, az = (k % 8) * Math.PI / 4, el = IMP.EL[ring] * Math.PI / 180;
    return V3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
  }
  // bake up to n variants (call once per frame until done)
  step(n = 2) {
    if (this.done) return true;
    const r = this.r, prevT = r.getRenderTarget(), ac = r.autoClear, pc = r.getClearColor(new THREE.Color()), pa = r.getClearAlpha();
    const tm = r.toneMapping; r.toneMapping = THREE.NoToneMapping;
    r.autoClear = false; r.setClearColor(0x000000, 0);
    if (this.next === 0) for (const t of [this.alb, this.nrm]) { r.setRenderTarget(t); r.clear(); }
    for (let c = 0; c < n && this.next < this.vars.length; c++, this.next++) {
      const V = this.vars[this.next];
      this.mesh.geometry = V.geo;
      this.mat.uniforms.uBark.value.set(...V.bark); this.mat.uniforms.uTint.value.set(...V.tint);
      const rad = V.rad;
      this.cam.left = -rad; this.cam.right = rad; this.cam.top = rad; this.cam.bottom = -rad; this.cam.updateProjectionMatrix();
      for (let k = 0; k < IMP.VIEWS; k++) {
        const slot = this.next * IMP.VIEWS + k, sx = (slot % IMP.COLS) * IMP.S, sy = Math.floor(slot / IMP.COLS) * IMP.S;
        const d = ImpostorBaker.viewDir(k);
        this.cam.position.set(d.x * rad * 3, V.cy + d.y * rad * 3, d.z * rad * 3);
        this.cam.up.set(0, 1, 0); if (k === 16) this.cam.up.set(0, 0, -1);
        this.cam.lookAt(0, V.cy, 0); this.cam.updateMatrixWorld();
        for (const [t, pass] of [[this.alb, 0], [this.nrm, 1]]) {
          t.viewport.set(sx, sy, IMP.S, IMP.S); t.scissor.set(sx, sy, IMP.S, IMP.S); t.scissorTest = true;
          this.mat.uniforms.uPass.value = pass;
          r.setRenderTarget(t); r.render(this.scene, this.cam);
        }
      }
    }
    for (const t of [this.alb, this.nrm]) { t.viewport.set(0, 0, t.width, t.height); t.scissorTest = false; }
    r.setRenderTarget(prevT); r.autoClear = ac; r.setClearColor(pc, pa); r.toneMapping = tm;
    if (this.next >= this.vars.length) this.done = true;
    return this.done;
  }
}
