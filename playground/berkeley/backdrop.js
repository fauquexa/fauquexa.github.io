// The horizon: terrain, city, the Bay, San Francisco and the bridges, out to 44 km. Show only: it has no collision, the
// player and the camera clamps keep everyone inside the campus, and it is drawn in its own pass (before the campus,
// with its own near/far planes) so the 44 km depth range never costs the campus any depth precision.
//
// Data (made by output/gen/backdrop/*.py from USGS 3DEP, NLCD 2021 and OpenStreetMap, see output/backdrop/README.txt):
//   terrain.bin/json   adaptive quadtree mesh of the DEM, 67k triangles, bent onto the existing terrain at its edge
//   far_*.webp near_*.webp   colour and normal+density maps (88 km and the central 10 km)
//   city.bin/json      instanced blocks and towers (San Francisco, Oakland, the East Bay flats)
//   bridges.json       key points of the Golden Gate, Bay Bridge and Richmond-San Rafael bridges
// Everything is shaded in the same linear light as the campus (sun and hemisphere intensities read each frame) and
// hazed toward the sky's own colour for the direction, so the far hills dissolve into the sky exactly.
import * as THREE from 'three';

const R = 44000;            // half extent of the terrain
const SEA = -50;            // sea level in map y (ground y = elevation - 50)

// ---------------------------------------------------------------------------------------------- shared GLSL
const COMMON = /* glsl */`
uniform vec3 uSunDir, uSunLit, uHemiSky, uHemiGnd, uHorizon, uZenith, uGround, uSunColor;
uniform float uNight, uHazeL, uTime;
vec3 skyCol(vec3 d) {
  float h = d.y;
  vec3 col = h >= 0.0 ? mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.54)) : mix(uHorizon, uGround, pow(clamp(-h, 0.0, 1.0), 0.45));
  float sd = max(dot(d, normalize(uSunDir)), 0.0);
  col += uSunColor * (pow(sd, 10.0) * 0.22 + pow(sd, 220.0) * 0.88);
  return col;
}
vec3 shade(vec3 alb, vec3 n) {
  float ndl = max(dot(n, normalize(uSunDir)), 0.0);
  float up = 0.5 * n.y + 0.5;
  vec3 hemi = mix(uHemiGnd, uHemiSky, up) * 0.3183;
  vec3 env = mix(uGround * 0.22, mix(uHorizon, uZenith, 0.45) * 0.55, up);
  return alb * (uSunLit * ndl * 0.3183 + hemi + env);
}
// aerial perspective: toward the sky colour of the same direction
vec3 haze(vec3 col, vec3 wp) {
  vec3 v = wp - cameraPosition;
  float d = length(v);
  vec3 dir = v / max(d, 1.0);
  float f = 1.0 - exp(-pow(d / uHazeL, 1.5));
  float f2 = (1.0 - exp(-pow(d * 0.00014, 2.0))) * (1.0 - smoothstep(1200.0, 3500.0, d));   // the campus's own fog, to meet it at the seam
  f = max(f, f2);
  f *= mix(1.0, 0.8, smoothstep(0.0, 700.0, wp.y + 50.0) * (1.0 - smoothstep(20000.0, 40000.0, d)));
  f = mix(f, 1.0, smoothstep(30000.0, 43000.0, d));
  return mix(col, skyCol(vec3(dir.x, max(dir.y, 0.0), dir.z)), clamp(f, 0.0, 1.0));
}
float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}
`;
const TONE = /* glsl */`
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

// ---------------------------------------------------------------------------------------------- terrain
const TERRAIN_VERT = /* glsl */`
varying vec3 vW;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const TERRAIN_FRAG = /* glsl */`
${COMMON}
varying vec3 vW;
uniform sampler2D tFC, tFN, tNC, tNN;
uniform vec4 uNear;   // centre x, centre z, half size
void main() {
  vec3 wp = vW;
  float dist = length(wp - cameraPosition);
  float px = dist * 0.0010;                       // about metres per pixel
  float wmask = 1.0 - smoothstep(-49.95, -49.55, wp.y);
  vec2 uvF = (wp.xz + 44000.0) / 88000.0;
  vec3 cF = texture2D(tFC, uvF).rgb, nF = texture2D(tFN, uvF).rgb;
  vec2 q = (wp.xz - uNear.xy) / (2.0 * uNear.z) + 0.5;
  float nb = smoothstep(0.0, 0.05, min(min(q.x, q.y), min(1.0 - q.x, 1.0 - q.y)));
  vec3 cN = texture2D(tNC, q).rgb, nN = texture2D(tNN, q).rgb;
  vec3 alb = mix(cF, cN, nb);
  vec3 nm = mix(nF, nN, nb);
  float dens = nm.b;
  vec2 nxz = nm.rg * 2.0 - 1.0;
  float ny = sqrt(max(1.0 - dot(nxz, nxz), 0.0));
  vec3 n = normalize(vec3(nxz.x, ny, nxz.y));
  float urb = smoothstep(0.16, 0.5, dens);
  // ---- fine detail, only where a pixel is small enough to show it
  float aa9 = 1.0 - smoothstep(3.0, 9.0, px);
  float aa90 = 1.0 - smoothstep(30.0, 90.0, px);
  float sp = (vnoise(wp.xz / 7.0) - 0.5) * 0.55 + (vnoise(wp.xz / 29.0 + 7.0) - 0.5) * 0.55;
  alb *= 1.0 + sp * aa9 * 0.9 * (1.0 - urb);
  // the street grid and roofs of the flats (the Berkeley grid runs about 11 degrees west of north)
  vec2 g = mat2(0.9816, -0.1908, 0.1908, 0.9816) * wp.xz;
  vec2 blk = g / vec2(112.0, 88.0);
  vec2 fb = abs(fract(blk) - 0.5);
  float street = smoothstep(0.5 - 0.055, 0.5 - 0.03, max(fb.x, fb.y));
  vec2 roofc = floor(g / 15.0);
  float rr = hash21(roofc);
  float lotv = (rr - 0.5);
  alb = mix(alb, alb * (0.7 + 0.1 * rr), street * urb * aa90 * 0.3);
  alb *= 1.0 + lotv * 0.16 * urb * aa9;
  // hills: crown texture
  alb *= 1.0 + (vnoise(wp.xz / 3.2) - 0.5) * 0.25 * aa9 * (1.0 - urb) * (1.0 - smoothstep(0.3, 0.5, n.y)) ;
  vec3 land = shade(alb, n);
  // ---- city lights
  vec3 emis = vec3(0.0);
  if (uNight > 0.01 && dens > 0.1) {
    float aaL = 1.0 - smoothstep(10.0, 28.0, px);
    float lit = step(1.0 - dens * 0.55, hash21(floor(wp.xz / 17.0) + 3.1));
    float stl = (1.0 - street) * 0.0 + street * step(0.35, hash21(floor(g / 22.0)));
    vec3 warm = vec3(1.0, 0.62, 0.28);
    float avg = pow(dens, 1.3) * 0.24;
    emis = warm * (mix(avg, lit * 0.95 + stl * 0.5, aaL) * (0.4 + 0.6 * urb)) * uNight * dens;
  }
  land += emis;
  // ---- water
  vec3 V = normalize(cameraPosition - wp);
  float rf = 0.05 * exp(-dist / 1500.0) + 0.0015;
  vec2 w1 = wp.xz * 0.043 + vec2(uTime * 0.6, uTime * 0.4);
  vec2 w2 = wp.xz * 0.117 + vec2(-uTime * 0.5, uTime * 0.7);
  vec2 rip = vec2(sin(w1.x + sin(w1.y * 1.3)) + 0.6 * sin(w2.x * 1.7 + w2.y), cos(w1.y + sin(w1.x * 1.1)) + 0.6 * cos(w2.y * 1.5 - w2.x));
  vec3 N = normalize(vec3(rip.x * rf, 1.0, rip.y * rf));
  vec3 wat = shade(alb, N);
  float cosv = max(dot(N, V), 0.0);
  float F = clamp(0.03 + 0.97 * pow(1.0 - cosv, 5.0), 0.0, 1.0);
  vec3 lin = mix(land, wat, wmask);
  gl_FragColor = vec4(lin, 1.0);
  ${TONE}
  vec3 disp = gl_FragColor.rgb;
  vec3 R = reflect(-V, N); R.y = abs(R.y);
  vec3 refl = skyCol(R);
  disp = mix(disp, mix(disp, refl, F), wmask);
  disp = haze(disp, wp);
  gl_FragColor = vec4(disp, 1.0);
}`;

// ---------------------------------------------------------------------------------------------- buildings
const BOX_VERT = /* glsl */`
attribute vec4 iA;      // x, base y, z, yaw
attribute vec4 iB;      // size x, size y, size z, packed colour
attribute float iG;     // how many windows are lit
varying vec3 vW; varying vec3 vN; varying vec3 vCol; varying float vGlow; varying vec2 vTan;
void main() {
  float c = cos(iA.w), s = sin(iA.w);
  vec3 p = position * vec3(iB.x, iB.y, iB.z);
  vec3 r = vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
  vec3 nn = vec3(c * normal.x + s * normal.z, normal.y, -s * normal.x + c * normal.z);
  vec4 wp = modelMatrix * vec4(iA.xyz + r, 1.0);
  vW = wp.xyz; vN = nn;
  vTan = vec2(-nn.z, nn.x);
  float pk = iB.w;
  vCol = pow(vec3(mod(pk, 256.0), mod(floor(pk / 256.0), 256.0), floor(pk / 65536.0)) / 255.0, vec3(2.2));
  vGlow = iG;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const SOLID_VERT = /* glsl */`
attribute vec3 aCol; attribute vec2 aGW;   // glow, window pattern
varying vec3 vW; varying vec3 vN; varying vec3 vCol; varying float vGlow; varying vec2 vTan;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz; vN = normal; vTan = vec2(-normal.z, normal.x);
  vCol = pow(aCol, vec3(2.2)); vGlow = aGW.x;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const BLDG_FRAG = /* glsl */`
${COMMON}
uniform float uWin;     // 1: windows on the walls
varying vec3 vW; varying vec3 vN; varying vec3 vCol; varying float vGlow; varying vec2 vTan;
void main() {
  vec3 n = normalize(vN);
  float dist = length(vW - cameraPosition);
  float px = dist * 0.0010;
  float wall = 1.0 - smoothstep(0.6, 0.9, abs(n.y));
  vec2 wuv = vec2(dot(vW.xz, normalize(vTan + 1e-5)) / 2.6, vW.y / 3.6);
  float aaW = (1.0 - smoothstep(1.2, 3.4, px)) * wall * uWin;
  vec2 cell = floor(wuv);
  vec2 fr = fract(wuv);
  float glass = step(0.14, fr.x) * step(fr.x, 0.86) * step(0.2, fr.y) * step(fr.y, 0.78);
  float rnd = hash21(cell + floor(vGlow * 91.0));
  vec3 alb = vCol * mix(1.0, 0.72 + 0.28 * (1.0 - glass), aaW);
  if (n.y > 0.8) alb *= vec3(0.78, 0.74, 0.72);
  // a little sky colour on the glass by day
  vec3 lin = shade(alb, n);
  float lit = step(1.0 - vGlow * 0.55, rnd) * glass;
  float avg = vGlow * 0.55 * 0.62;
  vec3 warm = mix(vec3(1.0, 0.72, 0.4), vec3(0.85, 0.9, 1.0), step(0.78, hash21(cell * 1.7)));
  float e = mix(avg, lit, aaW) * wall + (1.0 - wall) * 0.05 * vGlow;
  lin += warm * e * uNight * 0.85;
  gl_FragColor = vec4(lin, 1.0);
  ${TONE}
  gl_FragColor.rgb = haze(gl_FragColor.rgb, vW);
}`;

// ---------------------------------------------------------------------------------------------- lines and points
const LINE_VERT = /* glsl */`
attribute vec3 aCol;
varying vec3 vW; varying vec3 vC;
void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; vC = aCol; gl_Position = projectionMatrix * viewMatrix * wp; }`;
const LINE_FRAG = /* glsl */`
${COMMON}
varying vec3 vW; varying vec3 vC;
void main() {
  vec3 c = pow(vC, vec3(2.2));
  vec3 lin = shade(c, vec3(0.0, 1.0, 0.0)) * 1.15 + c * 0.05 * uNight;
  gl_FragColor = vec4(lin, 1.0);
  ${TONE}
  gl_FragColor.rgb = haze(gl_FragColor.rgb, vW);
}`;
const PT_VERT = /* glsl */`
attribute vec3 aCol; attribute float aSize;
varying vec3 vC; varying vec3 vW; varying float vBlink;
uniform float uTime, uPx;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz; vC = aCol;
  vec4 mv = viewMatrix * wp;
  float d = -mv.z;
  vBlink = aSize < 0.0 ? 0.55 + 0.45 * step(0.5, fract(uTime * 0.6 + position.x * 0.01)) : 1.0;
  gl_PointSize = clamp(abs(aSize) * uPx * 900.0 / max(d, 50.0), 1.4, 7.0);
  gl_Position = projectionMatrix * mv;
}`;
const PT_FRAG = /* glsl */`
${COMMON}
varying vec3 vC; varying vec3 vW; varying float vBlink;
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float a = 1.0 - smoothstep(0.15, 0.5, length(q));
  vec3 col = vC * a * vBlink * uNight * 1.6;
  vec3 hz = haze(vec3(0.0), vW);     // how much sky colour the distance adds (the lights fade into the haze)
  float d = length(vW - cameraPosition);
  float vis = exp(-pow(d / (uHazeL * 1.6), 1.5));
  gl_FragColor = vec4(col * vis, 1.0);
}`;

// ---------------------------------------------------------------------------------------------- mesh builder (for towers and bridges)
class MB {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.gw = []; }
  tri(a, b, c, col, glow, outward) {
    let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (outward && nx * outward[0] + ny * outward[1] + nz * outward[2] < 0) { const t = b; b = c; c = t; nx = -nx; ny = -ny; nz = -nz; }
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    for (const p of [a, b, c]) { this.pos.push(p[0], p[1], p[2]); this.nor.push(nx, ny, nz); this.col.push(col[0], col[1], col[2]); this.gw.push(glow, 0); }
  }
  quad(a, b, c, d, col, glow, outward) { this.tri(a, b, c, col, glow, outward); this.tri(a, c, d, col, glow, outward); }
  // box with its base centre at (cx, y0, cz); sx along the yaw direction
  box(cx, y0, cz, sx, sy, sz, yaw, col, glow = 0.3, top = true) { this.taper(cx, y0, cz, sx, sz, sx, sz, sy, yaw, col, glow, top); }
  taper(cx, y0, cz, w0, d0, w1, d1, h, yaw, col, glow = 0.3, top = true) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const P = (lx, ly, lz) => [cx + c * lx + s * lz, y0 + ly, cz - s * lx + c * lz];
    const b = [P(-w0 / 2, 0, -d0 / 2), P(w0 / 2, 0, -d0 / 2), P(w0 / 2, 0, d0 / 2), P(-w0 / 2, 0, d0 / 2)];
    const t = [P(-w1 / 2, h, -d1 / 2), P(w1 / 2, h, -d1 / 2), P(w1 / 2, h, d1 / 2), P(-w1 / 2, h, d1 / 2)];
    const ctr = [cx, y0 + h / 2, cz];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      const mx = (b[i][0] + b[j][0] + t[i][0] + t[j][0]) / 4 - ctr[0], mz = (b[i][2] + b[j][2] + t[i][2] + t[j][2]) / 4 - ctr[2];
      this.quad(b[i], b[j], t[j], t[i], col, glow, [mx, 0, mz]);
    }
    if (top) this.quad(t[0], t[1], t[2], t[3], col, glow, [0, 1, 0]);
  }
  // n-sided frustum (a tower, a spire)
  frustum(cx, y0, cz, r0, r1, h, n, yaw, col, glow = 0.3, top = true) {
    const P = (r, y, i) => { const a = yaw + (i / n) * Math.PI * 2; return [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r]; };
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, am = yaw + ((i + 0.5) / n) * Math.PI * 2;
      this.quad(P(r0, y0, i), P(r0, y0, j), P(r1, y0 + h, j), P(r1, y0 + h, i), col, glow, [Math.cos(am), 0, Math.sin(am)]);
      if (top && r1 > 0.01) this.tri([cx, y0 + h, cz], P(r1, y0 + h, i), P(r1, y0 + h, j), col, glow, [0, 1, 0]);
    }
  }
  // a beam along a 3D polyline: width across (horizontal, perpendicular to the path), depth tall, centred on the points
  ribbon(pts, width, depth, col, glow = 0.3) {
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1];
      let dx = b[0] - a[0], dz = b[2] - a[2]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      const px = -dz * width / 2, pz = dx * width / 2, h = depth / 2;
      const A1 = [a[0] + px, a[1] + h, a[2] + pz], A2 = [a[0] - px, a[1] + h, a[2] - pz], A3 = [a[0] - px, a[1] - h, a[2] - pz], A4 = [a[0] + px, a[1] - h, a[2] + pz];
      const B1 = [b[0] + px, b[1] + h, b[2] + pz], B2 = [b[0] - px, b[1] + h, b[2] - pz], B3 = [b[0] - px, b[1] - h, b[2] - pz], B4 = [b[0] + px, b[1] - h, b[2] + pz];
      this.quad(A1, B1, B2, A2, col, glow, [0, 1, 0]);
      this.quad(A4, A3, B3, B4, col, glow, [0, -1, 0]);
      this.quad(A1, A4, B4, B1, col, glow, [px, 0, pz]);
      this.quad(A2, B2, B3, A3, col, glow, [-px, 0, -pz]);
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('aCol', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aGW', new THREE.Float32BufferAttribute(this.gw, 2));
    return g;
  }
}
const rgb = (r, g, b) => [r / 255, g / 255, b / 255];

// ---------------------------------------------------------------------------------------------- the module
export async function initBackdrop(o) {
  const { bdScene, bdCamera, renderer, sky, sun, hemi, getHour, base, ver = 'a' } = o;
  const t0 = performance.now();
  const q = `?v=${ver}`;
  const J = (f) => fetch(base + f + q).then((r) => r.json());
  const B = (f) => fetch(base + f + q).then((r) => r.arrayBuffer());
  const texLoader = new THREE.TextureLoader();
  const tex = (f, srgb) => new Promise((res) => texLoader.load(base + f + q, (t) => {
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.flipY = false; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; res(t);
  }));
  const [tmeta, tbuf, cityMeta, cityBuf, bridges, tFC, tFN, tNC, tNN] = await Promise.all([
    J('terrain.json'), B('terrain.bin'), J('city.json'), B('city.bin'), J('bridges.json'),
    tex('far_color.webp', true), tex('far_nrm.webp', false), tex('near_color.webp', true), tex('near_nrm.webp', false),
  ]);
  const group = new THREE.Group(); group.name = 'backdrop';
  const shared = {
    uSunDir: sky.uSunDir, uHorizon: sky.uHorizon, uZenith: sky.uZenith, uGround: sky.uGround, uSunColor: sky.uSunColor,
    uSunLit: { value: new THREE.Color() }, uHemiSky: { value: new THREE.Color() }, uHemiGnd: { value: new THREE.Color() },
    uNight: { value: 0 }, uHazeL: { value: 52000 }, uTime: { value: 0 }, uPxV: { value: renderer.getPixelRatio() },
  };
  const mk = (extra, vs, fs, opts = {}) => new THREE.ShaderMaterial({ uniforms: { ...shared, ...extra }, vertexShader: vs, fragmentShader: fs, ...opts });
  const stats = { tris: 0, calls: 0 };
  const add = (m) => { m.frustumCulled = false; m.renderOrder = 0; group.add(m); return m; };

  // ---- terrain
  {
    const nv = tmeta.verts, nt = tmeta.tris;
    const u16 = new Uint16Array(tbuf.slice(0, nv * 6));
    const pos = new Float32Array(nv * 3);
    for (let i = 0; i < nv; i++) {
      pos[3 * i] = tmeta.x0 + u16[3 * i] * tmeta.unit;
      pos[3 * i + 1] = u16[3 * i + 1] * tmeta.yscale + tmeta.yoff;
      pos[3 * i + 2] = tmeta.z0 + u16[3 * i + 2] * tmeta.unit;
    }
    const ib = tbuf.slice(nv * 6);
    const idx = tmeta.idx32 ? new Uint32Array(ib, 0, nt * 3) : new Uint16Array(ib, 0, nt * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    const m = mk({ tFC: { value: tFC }, tFN: { value: tFN }, tNC: { value: tNC }, tNN: { value: tNN }, uNear: { value: new THREE.Vector4(0, -150, 5000, 0) } }, TERRAIN_VERT, TERRAIN_FRAG,
      { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });
    const mesh = add(new THREE.Mesh(g, m)); mesh.name = 'backdrop terrain';
    stats.tris += nt;
  }

  // ---- instanced boxes (San Francisco, the Oakland towers, the East Bay flats)
  {
    const unit = new THREE.BufferGeometry();
    const P = [], N = [];
    const face = (a, b, c, d, n) => { for (const p of [a, c, b, a, d, c]) P.push(...p); for (let i = 0; i < 6; i++) N.push(...n); };
    const x = 0.5, z = 0.5;
    face([x, 0, -z], [x, 0, z], [x, 1, z], [x, 1, -z], [1, 0, 0]);
    face([-x, 0, z], [-x, 0, -z], [-x, 1, -z], [-x, 1, z], [-1, 0, 0]);
    face([x, 0, z], [-x, 0, z], [-x, 1, z], [x, 1, z], [0, 0, 1]);
    face([-x, 0, -z], [x, 0, -z], [x, 1, -z], [-x, 1, -z], [0, 0, -1]);
    face([-x, 1, -z], [x, 1, -z], [x, 1, z], [-x, 1, z], [0, 1, 0]);
    unit.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    unit.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    for (const gr of cityMeta.groups) {
      const n = gr.count; if (!n) continue;
      const A = new Float32Array(cityBuf, gr.off, n * 4), Bq = new Float32Array(cityBuf, gr.off + n * 16, n * 4), G = new Uint8Array(cityBuf, gr.off + n * 32, n);
      const g = new THREE.InstancedBufferGeometry();
      g.index = null; g.setAttribute('position', unit.attributes.position); g.setAttribute('normal', unit.attributes.normal);
      g.setAttribute('iA', new THREE.InstancedBufferAttribute(A.slice(), 4));
      g.setAttribute('iB', new THREE.InstancedBufferAttribute(Bq.slice(), 4));
      g.setAttribute('iG', new THREE.InstancedBufferAttribute(G.slice(), 1, true));
      g.instanceCount = n;
      const m = mk({ uWin: { value: gr.name === 'blk' ? 0.5 : 1 } }, BOX_VERT, BLDG_FRAG);
      const mesh = add(new THREE.Mesh(g, m)); mesh.name = 'backdrop city ' + gr.name;
      stats.tris += n * 10;
    }
  }

  // ---- landmarks and bridges (merged)
  const lineP = [], lineC = [], ptP = [], ptC = [], ptS = [];
  const mb = new MB();
  const POI = bridges.poi;
  {
    const white = rgb(232, 230, 224), glass = rgb(128, 148, 168);
    // Salesforce Tower (326 m, tapered, rounded, crown) and the Transamerica Pyramid (260 m)
    for (const s of cityMeta.special) {
      const gy = s.y - 6;
      if (s.name === 'Salesforce Tower') {
        mb.frustum(s.x, gy, s.z, 27.5, 24.5, 70, 12, s.th, glass, 0.9, false);
        mb.frustum(s.x, gy + 70, s.z, 24.5, 21, 215, 12, s.th, glass, 0.9, false);
        mb.frustum(s.x, gy + 285, s.z, 21, 18, 47, 12, s.th, rgb(150, 164, 178), 1.0, true);
        mb.frustum(s.x, gy + 332, s.z, 14, 13, 6, 12, s.th, rgb(235, 235, 235), 1.0, true);
        ptP.push(s.x, gy + 340, s.z); ptC.push(1, 0.25, 0.2); ptS.push(-2.5);
        // the crown glows white at night
        ptP.push(s.x, gy + 318, s.z); ptC.push(0.95, 0.95, 1); ptS.push(2.2);
      } else if (s.name === 'Transamerica Pyramid') {
        mb.taper(s.x, gy, s.z, 53, 53, 14, 14, 212 + 6, s.th, white, 0.55, true);
        mb.taper(s.x, gy + 218, s.z, 14, 14, 1.5, 1.5, 46, s.th, white, 0.4, true);
        // the two wings (elevator and stair shafts) up the sides
        const c = Math.cos(s.th), sn = Math.sin(s.th);
        for (const sg of [-1, 1]) mb.box(s.x + c * 0 + sn * sg * 20, gy + 40, s.z + c * sg * 20, 12, 150, 8, s.th, white, 0.5, true);
        ptP.push(s.x, gy + 266, s.z); ptC.push(1, 0.25, 0.2); ptS.push(-2.2);
      }
    }
    // Coit Tower, the Ferry Building clock tower
    const cp = POI.coit; mb.frustum(cp.x, cp.y - 1, cp.z, 7.2, 6.4, 64, 10, 0.3, rgb(228, 224, 214), 0.7, true);
    // Sutro Tower: three legs, red and white, 298 m on its 255 m hill
    const st = POI.sutro, sy = st.y - 3;
    const segs = [[0, 60, 30, 20], [60, 120, 20, 12.5], [120, 190, 12.5, 8], [190, 215, 8, 7]];
    for (let k = 0; k < 3; k++) {
      const a = k * 2.0944 + 0.4;
      segs.forEach((sg, i) => {
        const col = (i % 2 === 0) ? rgb(206, 62, 48) : rgb(236, 232, 226);
        const x0 = st.x + Math.cos(a) * sg[2], z0 = st.z + Math.sin(a) * sg[2], x1 = st.x + Math.cos(a) * sg[3], z1 = st.z + Math.sin(a) * sg[3];
        // a leg segment as a thin tapered column leaning in
        const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
        mb.ribbon([[x0, sy + sg[0], z0], [x1, sy + sg[1], z1]], 3.6, 3.6, col, 0.2);
      });
    }
    mb.box(st.x, sy + 215, st.z, 10, 20, 10, 0.4, rgb(236, 232, 226), 0.3, true);
    for (let k = 0; k < 3; k++) { const a = k * 2.0944 + 1.2; mb.box(st.x + Math.cos(a) * 5.5, sy + 232, st.z + Math.sin(a) * 5.5, 2.6, 66, 2.6, 0, k % 2 ? rgb(206, 62, 48) : rgb(236, 232, 226), 0.2, true); }
    ptP.push(st.x, sy + 300, st.z); ptC.push(1, 0.2, 0.15); ptS.push(-2.4);
    ptP.push(st.x + 5, sy + 270, st.z); ptC.push(1, 0.2, 0.15); ptS.push(-2.0);
  }

  // ---- bridges
  const cableLine = (pts, col) => { for (let i = 0; i + 1 < pts.length; i++) { lineP.push(...pts[i], ...pts[i + 1]); lineC.push(...col, ...col); } };
  const hanger = (a, b, col) => { lineP.push(...a, ...b); lineC.push(...col, ...col); };
  const parab = (p0, p1, sag, n) => { const out = []; for (let i = 0; i <= n; i++) { const t = i / n; out.push([p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t - sag * 4 * t * (1 - t), p0[2] + (p1[2] - p0[2]) * t]); } return out; };
  {
    // ---------------- Golden Gate Bridge
    const G = bridges.ggb, orange = rgb(190, 58, 40), T0 = G.towers[0], T1 = G.towers[1];
    const L = Math.hypot(T1[0] - T0[0], T1[1] - T0[1]); const u = [(T1[0] - T0[0]) / L, (T1[1] - T0[1]) / L], pp = [-u[1], u[0]];
    const at = (s, off, y) => [T0[0] + u[0] * s + pp[0] * off, y, T0[1] + u[1] * s + pp[1] * off];
    const deckY = SEA + 67, top = SEA + 227;
    const yaw = Math.atan2(-u[1], u[0]) ;
    // deck: approaches, side spans, main span
    const s0 = -343 - 470, s1 = L + 343 + 330;
    const deckPts = []; for (let s = s0; s <= s1; s += 40) deckPts.push(at(s, 0, deckY));
    mb.ribbon(deckPts, 27, 7.5, rgb(176, 70, 52), 0.25);
    mb.ribbon(deckPts.map((p) => [p[0], p[1] + 2.6, p[2]]), 22, 0.8, rgb(70, 72, 76), 0.1);
    for (const T of [0, L]) {
      for (const sg of [-14, 14]) {
        const c = at(T, sg, SEA - 12);
        mb.taper(c[0], c[1], c[2], 8.4, 11, 4.8, 6.4, 227 + 12, yaw, orange, 0.5, true);
      }
      for (let k = 0; k < 9; k++) {
        const y = SEA + 52 + k * 20, w = 28 - k * 0.9;
        const c = at(T, 0, y);
        mb.box(c[0], y, c[2], 5, k === 0 ? 14 : 7, w, Math.atan2(-u[1], u[0]), orange, 0.5, true);
      }
      const c = at(T, 0, top - 2); ptP.push(c[0], top + 3, c[2]); ptC.push(1, 0.2, 0.15); ptS.push(-2.6);
    }
    // cables and hangers (two per side)
    for (const off of [-13.8, 13.8]) {
      const tp0 = at(0, off, top), tp1 = at(L, off, top);
      const main = parab(tp0, tp1, 144, 64); cableLine(main, orange);
      for (let i = 2; i < main.length - 1; i += 1) { const p = main[i]; const dy = p[1] - (deckY + 3); if (dy > 2) hanger([p[0], p[1], p[2]], [p[0], deckY + 3, p[2]], rgb(160, 60, 48)); }
      for (const sgn of [-1, 1]) {
        const a = sgn < 0 ? tp0 : tp1, b = sgn < 0 ? at(-343, off, deckY + 6) : at(L + 343, off, deckY + 6);
        const side = parab(a, b, 9, 14); cableLine(side, orange);
        for (let i = 1; i < side.length; i++) hanger([side[i][0], side[i][1], side[i][2]], [side[i][0], deckY + 3, side[i][2]], rgb(160, 60, 48));
      }
    }
    // lights: the deck, the cables' tops
    for (let s = s0; s <= s1; s += 30) { const p = at(s, 0, deckY + 8); ptP.push(...p); ptC.push(1, 0.72, 0.36); ptS.push(1.0); }
    for (let s = 0; s <= L; s += 90) { for (const off of [-13.8, 13.8]) { const t = s / L, y = top - 144 * 4 * t * (1 - t); ptP.push(...at(s, off, y)); ptC.push(1, 0.55, 0.3); ptS.push(0.8); } }
    // the towers are floodlit orange at night
    for (const T of [0, L]) for (let k = 0; k < 7; k++) { ptP.push(...at(T, 0, SEA + 40 + k * 26)); ptC.push(1, 0.45, 0.2); ptS.push(1.6); }
  }
  {
    // ---------------- Bay Bridge, west span: two suspension spans meeting at the concrete central anchorage
    const W = bridges.bbw, grey = rgb(178, 182, 186), p0 = W.p0, p3 = W.p3;
    const L = Math.hypot(p3[0] - p0[0], p3[1] - p0[1]); const u = [(p3[0] - p0[0]) / L, (p3[1] - p0[1]) / L], pp = [-u[1], u[0]];
    const yaw = Math.atan2(-u[1], u[0]);
    const at = (s, off, y) => [p0[0] + u[0] * s + pp[0] * off, y, p0[1] + u[1] * s + pp[1] * off];
    const dTop = SEA + 59, dBot = SEA + 41;
    const sW = 354, sC = 354 + 704, sE = sC + 704, sY = sE + 354;
    const pts = []; for (let s = -150; s <= L; s += 40) pts.push(at(s, 0, (dTop + dBot) / 2));
    mb.ribbon(pts, 26, 17, rgb(150, 154, 160), 0.3);
    mb.ribbon(pts.map((p) => [p[0], dTop + 0.5, p[2]]), 24, 0.6, rgb(80, 82, 86), 0.1);
    const topT = SEA + 152;
    for (const s of [sW, sE]) {
      for (const sg of [-13, 13]) { const c = at(s, sg, SEA - 12); mb.taper(c[0], c[1], c[2], 9, 6, 5.2, 3.6, 152 + 12, yaw, grey, 0.4, true); }
      for (let k = 0; k < 6; k++) { const y = SEA + 52 + k * 17, c = at(s, 0, y); mb.box(c[0], y, c[2], 3.6, 5, 26, yaw, grey, 0.4, true); }
      const c = at(s, 0, topT); ptP.push(c[0], topT + 3, c[2]); ptC.push(1, 0.2, 0.15); ptS.push(-2.2);
    }
    { const c = at(sC, 0, SEA - 30); mb.box(c[0], c[1], c[2], 36, 150, 56, yaw, rgb(196, 194, 188), 0.25, true); }   // central anchorage
    for (const off of [-12.5, 12.5]) {
      const aSF = at(0, off, dTop + 4), tW = at(sW, off, topT), cA = at(sC, off, dTop + 8), tE = at(sE, off, topT), aY = at(sY, off, dTop + 4);
      const c1 = parab(aSF, tW, 20, 12), c2 = parab(tW, cA, 62, 30), c3 = parab(cA, tE, 62, 30), c4 = parab(tE, aY, 20, 12);
      for (const c of [c1, c2, c3, c4]) { cableLine(c, rgb(150, 154, 158)); for (const p of c) if (p[1] > dTop + 5) hanger(p, [p[0], dTop, p[2]], rgb(130, 134, 138)); }
    }
    for (let s = 0; s <= L; s += 28) { ptP.push(...at(s, 0, dTop + 7)); ptC.push(1, 0.78, 0.5); ptS.push(0.9); }
    for (const [s, hh] of [[sW, 152], [sE, 152]]) for (let k = 0; k < 5; k++) { ptP.push(...at(s, 0, SEA + 30 + k * 28)); ptC.push(0.9, 0.9, 1); ptS.push(1.4); }
  }
  {
    // ---------------- Bay Bridge, east span: the self-anchored suspension span with its single white tower, and the skyway to Oakland
    const D = bridges.bbe.deck;
    const cum = [0]; for (let i = 1; i < D.length; i++) cum.push(cum[i - 1] + Math.hypot(D[i][0] - D[i - 1][0], D[i][1] - D[i - 1][1]));
    const total = cum[cum.length - 1];
    const ps = (s) => { s = Math.max(0, Math.min(total - 1e-6, s)); let i = 1; while (cum[i] < s) i++; const t = (s - cum[i - 1]) / (cum[i] - cum[i - 1]); return [D[i - 1][0] + (D[i][0] - D[i - 1][0]) * t, D[i - 1][1] + (D[i][1] - D[i - 1][1]) * t]; };
    const dirAt = (s) => { const a = ps(s - 8), b = ps(s + 8); const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
    const sas0 = 330, sasT = sas0 + 180, sas1 = sas0 + 565;
    const deckH = (s) => s < sas0 ? 38 + 17 * Math.max(0, s / sas0) : s < sas1 ? 55 : Math.max(7, 55 - (s - sas1) / (total - sas1) * 48);
    const pts = []; for (let s = 0; s <= total; s += 50) { const p = ps(s); pts.push([p[0], SEA + deckH(s), p[1]]); }
    const white = rgb(232, 234, 236);
    mb.ribbon(pts, 66, 5.5, rgb(204, 204, 200), 0.25);
    // skyway piers
    for (let s = sas1 + 120; s < total - 100; s += 160) { const p = ps(s), d = dirAt(s), y = SEA + deckH(s); for (const sg of [-14, 14]) mb.box(p[0] - d[1] * sg, SEA - 8, p[1] + d[0] * sg, 7, y - SEA + 4, 7, Math.atan2(-d[1], d[0]), rgb(190, 190, 186), 0.2, true); }
    // the tower: four tapering steel legs and their shear links
    const tp = ps(sasT), td = dirAt(sasT), tyaw = Math.atan2(-td[1], td[0]);
    const TH = 160, yy = SEA + TH;
    for (const sg of [-1, 1]) for (const sl of [-1, 1]) mb.taper(tp[0] - td[1] * sg * 18 + td[0] * sl * 3.6, SEA - 10, tp[1] + td[0] * sg * 18 + td[1] * sl * 3.6, 6.2, 6.2, 3.4, 3.4, TH + 10, tyaw, white, 0.6, true);
    for (let k = 0; k < 9; k++) { const y = SEA + 52 + k * 12; mb.box(tp[0], y, tp[1], 3, 3.4, 40 - k * 1.2, tyaw, white, 0.6, true); }
    ptP.push(tp[0], yy + 3, tp[1]); ptC.push(1, 0.2, 0.15); ptS.push(-2.4);
    // the cable: one, from the west end over the tower to the east end
    {
      const a = ps(sas0), b = ps(sas1), th = [tp[0], yy, tp[1]];
      const cA = [a[0], SEA + 56, a[1]], cB = [b[0], SEA + 56, b[1]];
      const c1 = parab(cA, th, 22, 14), c2 = parab(th, cB, 70, 26);
      for (const off of [-9, 9]) {
        const sh = (p) => [p[0] - td[1] * off, p[1], p[2] + td[0] * off];
        for (const c of [c1, c2]) { const cc = c.map(sh); cableLine(cc, white); for (const p of cc) if (p[1] > SEA + 62) hanger(p, [p[0], SEA + 57, p[2]], rgb(214, 216, 218)); }
      }
    }
    for (let s = 0; s <= total; s += 36) { const p = ps(s); ptP.push(p[0], SEA + deckH(s) + 8, p[1]); ptC.push(1, 0.85, 0.6); ptS.push(0.9); }
    for (let k = 0; k < 8; k++) { ptP.push(tp[0], SEA + 30 + k * 16, tp[1]); ptC.push(0.88, 0.92, 1); ptS.push(1.4); }
  }
  {
    // ---------------- Richmond-San Rafael Bridge (a low deck with its high cantilever span)
    const D = bridges.rsr.deck;
    const cum = [0]; for (let i = 1; i < D.length; i++) cum.push(cum[i - 1] + Math.hypot(D[i][0] - D[i - 1][0], D[i][1] - D[i - 1][1]));
    const total = cum[cum.length - 1];
    const pts = [], hi = [];
    for (let i = 0; i < D.length; i++) { const t = cum[i] / total; const bump = Math.exp(-Math.pow((t - 0.32) / 0.11, 2)); const y = SEA + 9 + 46 * bump; pts.push([D[i][0], y, D[i][1]]); if (bump > 0.35) hi.push([D[i][0], y + 22 * bump, D[i][1]]); }
    mb.ribbon(pts, 26, 4, rgb(184, 186, 188), 0.25);
    if (hi.length > 1) mb.ribbon(hi, 2.5, 3, rgb(150, 154, 158), 0.2);
    for (let i = 1; i < D.length - 1; i += 2) { const p = pts[i]; mb.box(p[0], SEA - 6, p[2], 5, p[1] - SEA + 2, 5, 0, rgb(180, 180, 176), 0.2, true); }
    for (let i = 0; i < pts.length; i++) { ptP.push(pts[i][0], pts[i][1] + 7, pts[i][2]); ptC.push(1, 0.78, 0.5); ptS.push(0.9); }
  }
  {
    const g = mb.geometry();
    const m = mk({ uWin: { value: 0 } }, SOLID_VERT, BLDG_FRAG);
    const mesh = add(new THREE.Mesh(g, m)); mesh.name = 'backdrop landmarks and bridges';
    stats.tris += mb.pos.length / 9;
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(lineP, 3)); lg.setAttribute('aCol', new THREE.Float32BufferAttribute(lineC, 3));
    const ls = add(new THREE.LineSegments(lg, mk({}, LINE_VERT, LINE_FRAG))); ls.name = 'backdrop cables';
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.Float32BufferAttribute(ptP, 3)); pg.setAttribute('aCol', new THREE.Float32BufferAttribute(ptC, 3)); pg.setAttribute('aSize', new THREE.Float32BufferAttribute(ptS, 1));
    const pm = mk({ uPx: shared.uPxV }, PT_VERT, PT_FRAG, { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const pts = add(new THREE.Points(pg, pm)); pts.name = 'backdrop lights'; pts.renderOrder = 1; pts.userData.lights = true;
  }
  bdScene.add(group);

  // ---- per frame: the same light the campus gets, the time of day, the camera of this pass
  let lastFov = 0, lastAsp = 0;
  const hr = () => { try { return getHour(); } catch (e) { return 14; } };
  function update(camera) {
    const h = hr();
    shared.uNight.value = h > 12 ? THREE.MathUtils.smoothstep(h, 17.4, 19.3) : 1 - THREE.MathUtils.smoothstep(h, 5.2, 6.8);
    shared.uSunLit.value.copy(sun.color).multiplyScalar(sun.intensity);
    shared.uHemiSky.value.copy(hemi.color).multiplyScalar(hemi.intensity);
    shared.uHemiGnd.value.copy(hemi.groundColor).multiplyScalar(hemi.intensity);
    shared.uTime.value = performance.now() * 0.001;
    bdCamera.position.copy(camera.position); bdCamera.quaternion.copy(camera.quaternion);
    if (camera.fov !== lastFov || camera.aspect !== lastAsp) {
      bdCamera.fov = camera.fov; bdCamera.aspect = camera.aspect; bdCamera.near = 40; bdCamera.far = 160000; bdCamera.updateProjectionMatrix();
      lastFov = camera.fov; lastAsp = camera.aspect;
    }
    bdCamera.updateMatrixWorld(true);
    shared.uPxV.value = renderer.getPixelRatio();
    group.traverse((c) => { if (c.userData.lights) c.visible = shared.uNight.value > 0.02; });
  }
  const t1 = performance.now();
  console.log(`[backdrop] ${stats.tris} triangles in ${group.children.length} draw calls, built in ${Math.round(t1 - t0)} ms`);
  return { group, update, stats, shared, materials: group.children.map((c) => c.material) };
}

// Keep the orbit camera inside the campus: the horizon is for looking at, not for flying to.
export function clampOrbit(camera, controls, box) {
  const t = controls.target;
  const tx = Math.max(box.xmin, Math.min(box.xmax, t.x)), tz = Math.max(box.zmin, Math.min(box.zmax, t.z));
  const dx = tx - t.x, dz = tz - t.z;
  if (dx || dz) { t.x += dx; t.z += dz; camera.position.x += dx; camera.position.z += dz; }
  const m = 1700;
  camera.position.x = Math.max(box.xmin - m, Math.min(box.xmax + m, camera.position.x));
  camera.position.z = Math.max(box.zmin - m, Math.min(box.zmax + m, camera.position.z));
  if (camera.position.y > 2600) camera.position.y = 2600;
}
