// Meiringen airfield (runway 10/28 with taxiway): asphalt strip on the swisstopo ground, markings, grass, lights. Taxiways and aprons: airfields.js.
// Its height is stored (measured on the finest tiles); mirage.js rolls on it (height()).
import * as THREE from 'three';
import { U, CURV_VERT, ATMOS } from './shaders.js?v=c1224m';
import { lv95ToLocal } from './geo.js?v=c1224m';
const V3 = (x, y, z) => new THREE.Vector3(x, y, z), mix = (a, b, k) => a + (b - a) * k, UP = V3(0, 1, 0), _m = new THREE.Matrix4();
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const A = lv95ToLocal(2650227.1, 1177118.7, 0), B = lv95ToLocal(2652218.9, 1176906.8, 0), LEN = Math.hypot(B[0] - A[0], B[2] - A[2]), DX = (B[0] - A[0]) / LEN, DZ = (B[2] - A[2]) / LEN;
// The plain materials of the airfield get what every other surface of the landscape has: the Earth's curvature and the haze of the
// distance. Without them the strip stood out of the mist as a black bar when seen from far away.
// strip = draw step 1..3 (turf, asphalt, paint): these lie on a prepared plane, but coarse ground tiles (far away, or still loading)
// reach up to 2 m above it. They are drawn right after the ground tiles they lie on (Airfields.front) and before everything else,
// compared as if they were up to 60 m nearer, and leave no depth: what stands in front is drawn later and covers them as usual.
const airy = (m, strip) => { m.customProgramCacheKey = () => 'airy' + (strip ? 's' : ''); if (strip) { m.depthWrite = false; m.userData.order = -0.5 + strip * 0.1; if (m.transparent) { m.transparent = false; m.blending = THREE.CustomBlending; } } m.onBeforeCompile = (q) => { for (const k in U) if (!q.uniforms[k]) q.uniforms[k] = U[k];
  q.vertexShader = CURV_VERT + 'varying vec3 vAir;\n' + q.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
    vec4 airP = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      airP = instanceMatrix * airP;
    #endif
    airP = modelMatrix * airP; vAir = airP.xyz; gl_Position = projectionMatrix * eyeOf(curved(airP));${strip ? ' { float d = length(cameraPosition - airP.xyz), k = 1.0 - min(60.0, 0.3 * d) * smoothstep(40.0, 150.0, d) / max(d, 1.0); gl_Position.z += projectionMatrix[3][2] * (1.0 / k - 1.0); }' : ''}`);
  q.fragmentShader = 'uniform vec3 uCamPos; varying vec3 vAir;\n' + ATMOS + '\n' + q.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n  gl_FragColor.rgb = aerial(gl_FragColor.rgb, vAir, uCamPos);'); }; return m; };
/** asphalt, concrete, paint, turf: made once, shared by all airfields */
let KIT = null;
export function tarmacKit() {
  if (KIT) return KIT; const F = {};
  const rnd = (() => { let q = 7; return () => { q = (q * 16807) % 2147483647; return q / 2147483647; }; })(), CW = 2048, tx = (w, h, f, rep) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 16; t.colorSpace = THREE.SRGBColorSpace; return t; };
  const crack = (g, x, y, a, n, st, w) => { g.lineWidth = w; g.beginPath(); g.moveTo(x, y); for (let i = 0; i < n; i++) { a += (rnd() - 0.5) * 0.9; x += Math.cos(a) * st; y += Math.sin(a) * st; g.lineTo(x, y); if (rnd() < 0.07 && w > 1.2) { g.stroke(); crack(g, x, y, a + (rnd() < 0.5 ? 1 : -1), n * 0.4, st, w * 0.6); g.lineWidth = w; g.beginPath(); g.moveTo(x, y); } } g.stroke(); };
  const blot = (g, x, y, r, c) => { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, c); q.addColorStop(1, c.replace(/[\d.]+\)$/, '0)')); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); };
  const wear = (base, joints, rubber) => tx(CW, CW, (g, W) => { g.fillStyle = base; g.fillRect(0, 0, W, W);
    const wrap = (x, y, r, c) => { for (const o of [-W, 0, W]) if (x + o + r > 0 && x + o - r < W) blot(g, x + o, y, r, c); };
    for (let i = 0; i < 70; i++) { const v = rnd() < 0.5 ? 40 : 150; wrap(rnd() * W, rnd() * W, 160 + rnd() * 380, `rgba(${v},${v},${v - 3},${0.03 + rnd() * 0.05})`); }
    for (let i = 0; i < 5; i++) { const y = W * (i + 0.5) / 5; g.fillStyle = `rgba(${i % 2 ? '0,0,0' : '255,255,255'},0.022)`; g.fillRect(0, y - W / 10, W, W / 5); }   // paver lanes
    if (rubber) for (const y of [0.36, 0.40, 0.60, 0.64]) for (let i = 0; i < 26; i++) { const x = rnd() * W, l = W * (0.15 + rnd() * 0.5), q = g.createLinearGradient(x, 0, x + l, 0); q.addColorStop(0, 'rgba(18,18,20,0)'); q.addColorStop(0.3, 'rgba(18,18,20,0.13)'); q.addColorStop(1, 'rgba(18,18,20,0)'); g.fillStyle = q; const yy = W * y + (rnd() + rnd() - 1) * 55, h = 5 + rnd() * 9; g.fillRect(x, yy, l, h); g.save(); g.translate(-W, 0); g.fillRect(x, yy, l, h); g.restore(); }
    g.strokeStyle = 'rgba(30,30,31,0.42)'; g.lineWidth = 1.5; for (let i = 1; i < 5; i++) { g.beginPath(); const y = W * i / 5; for (let x = 0; x <= W; x += 32) g.lineTo(x, y + Math.sin(x / W * 12.566 + i) * 1.2); g.stroke(); }
    for (let k = 0; k < joints; k++) { g.beginPath(); const x = (k + 0.31) * W / joints; for (let y = 0; y <= W; y += 32) g.lineTo(x + (rnd() - 0.5) * 1.5, y); g.stroke(); }
     }, true);
  const grain = tx(512, 512, (g, W) => { const d = g.createImageData(W, W); for (let i = 0; i < W * W; i++) { const v = 128 + (rnd() + rnd() + rnd() - 1.5) * 70 + (rnd() < 0.03 ? 45 : 0) - (rnd() < 0.03 ? 45 : 0); d.data.set([v, v, v, 255], i * 4); } g.putImageData(d, 0, 0); }, true); grain.colorSpace = THREE.NoColorSpace;
  // fine stone grain up close, and a large-scale variation so that the 40 m texture never reads as a repeat
  const rough = (m, sx, sy) => { const b0 = m.onBeforeCompile; const k0 = m.customProgramCacheKey(); m.customProgramCacheKey = () => k0 + 'rough' + sx + '_' + sy; m.onBeforeCompile = (q) => { b0(q); q.uniforms.uGr = { value: grain }; q.fragmentShader = 'uniform sampler2D uGr;\n' + q.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
    float g1 = texture2D(uGr, vMapUv * vec2(${sx}., ${sy}.)).r, g2 = texture2D(uGr, vMapUv * vec2(${sx * 0.29}, ${sy * 0.29})).r, g3 = texture2D(uGr, vMapUv * vec2(0.0071, 0.011) + 0.3).r;
    diffuseColor.rgb *= (0.62 + 0.76 * g1) * (0.82 + 0.36 * g2) * (0.8 + 0.4 * g3);`); }; return m; };
  const worn = tx(1024, 128, (g, W, H) => { g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 5200; i++) { g.fillStyle = `rgba(0,0,0,${0.08 + rnd() * 0.3})`; const r = rnd() ** 3 * 5 + 1; g.fillRect(rnd() * W, rnd() * H, r * 2, r); } }, true);
  const turf = tx(1024, 1024, (g, W) => { g.fillStyle = '#5b6d3a'; g.fillRect(0, 0, W, W); for (let i = 0; i < 70; i++) blot(g, rnd() * W, rnd() * W, 60 + rnd() * 190, rnd() < 0.45 ? 'rgba(150,138,80,0.28)' : 'rgba(58,84,30,0.3)'); for (let i = 0; i < 60000; i++) { const k = rnd(); g.strokeStyle = `rgba(${70 + k * 110 | 0},${95 + k * 75 | 0},${36 + k * 40 | 0},0.5)`; g.beginPath(); const x = rnd() * W, y = rnd() * W; g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 6, y - 4 - rnd() * 9); g.stroke(); } }, true);
  const mats = [], mat = (o, strip) => { const m = airy(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, ...o }), strip); m.userData.c = m.color.clone(); mats.push(m); return m; }, pnt = (c, strip) => mat({ map: worn, color: c, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }, strip);
  F.rwM = rough(mat({ map: wear('#5f6061', 1, true) }, 2), 26, 26); F.rwC = rough(mat({ map: wear('#6b6b69', 2, false), color: 0xdedbd2 }), 26, 10); F.rwW = pnt(0xd9dad6, 3); F.txC = rough(mat({ map: F.rwC.map, color: 0xdedbd2, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -30 }), 26, 10); F.apC = rough(mat({ map: F.rwC.map, color: new THREE.Color(1.75, 1.72, 1.62), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -20 }), 26, 10); F.txY = mat({ map: worn, color: 0xd8b13a, transparent: true, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -60 }); F.rwY = pnt(0xd8b13a); F.rwG = mat({ map: turf }, 1);
  const tint = new THREE.Color(); let last = -9;
  // same light as the ground: sun by its height, sky, and none of it at night
  const light = () => { const s = U.uSunDir.value, c = U.uSunCol.value, k = Math.max(0, s.y); if (Math.abs(k - last) < 0.004) return; last = k; tint.copy(U.uAmbient?.value || c).multiplyScalar(0.95); tint.r += c.r * k * 0.72; tint.g += c.g * k * 0.72; tint.b += c.b * k * 0.72; tint.r = Math.min(1.2, tint.r); tint.g = Math.min(1.2, tint.g); tint.b = Math.min(1.2, tint.b); for (const m of mats) m.color.copy(m.userData.c).multiply(tint); };
  return KIT = { F, rnd, mat, light, lamp: airy(new THREE.MeshBasicMaterial({ color: 0xfff2c8 })) };
}
/** nothing grows on the runway, the taxiway and the connectors */
export const onTarmac = (x, z) => { const s = (x - A[0]) * DX + (z - A[2]) * DZ, w = -(x - A[0]) * DZ + (z - A[2]) * DX; return s > -60 && s < LEN + 60 && w > -23 && w < 23; };
export const RUNWAY_MID = [(A[0] + B[0]) / 2, (A[2] + B[2]) / 2];
export function buildRunway(scene) {
  const [ax, , az] = lv95ToLocal(2650227.1, 1177118.7, 0), [bx, , bz] = lv95ToLocal(2652218.9, 1176906.8, 0), L = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / L, dz = (bz - az) / L, px = -dz, pz = dx;
  // highest ground across the strip every 30 m from -60 m on, read once from the finest swisstopo tiles: the height must not depend on what is loaded
  const ys = [573.4,573.4,573.1,573.1,572.9,573.0,573.0,573.1,573.2,573.4,573.4,573.5,573.5,573.4,573.4,573.3,573.4,573.4,573.5,573.5,573.7,573.9,574.0,574.1,574.3,574.3,574.4,574.4,574.4,574.4,574.3,574.4,574.4,574.4,574.6,574.7,574.8,574.9,575.0,575.0,575.0,575.0,575.0,575.0,575.1,575.1,575.1,575.2,575.3,575.4,575.5,575.5,575.5,575.6,575.7,575.8,575.9,575.9,576.1,576.3,576.4,576.5,576.6,576.7,576.8,576.8,576.9,577.0,577.1,577.2,577.5];
  const m = ys.length, mx = (m - 1) / 2; const my = ys.reduce((a, b) => a + b) / m; let sxy = 0, sxx = 0; ys.forEach((y, i) => { sxy += (i - mx) * (y - my); sxx += (i - mx) ** 2; }); const k = sxy / sxx; const res = Math.max(...ys.map((y, i) => y - (my + k * (i - mx))));
  const Y = (s) => my + k * ((s + 60) / 30 - mx) + Math.min(res, 1.6) + 0.25;
  const at = (s, w, h = 0) => V3(ax + dx * s + px * w, Y(s) + h, az + dz * s + pz * w), grp = new THREE.Group(); scene.add(grp);
  const quad = (s0, s1, w0, w1, h, mat, uv) => { const g = new THREE.BufferGeometry(), n = Math.max(1, Math.round((s1 - s0) / 60)), P = [], U = [], I = []; for (let i = 0; i <= n; i++) { const s = mix(s0, s1, i / n); for (const w of [w0, w1]) { const p = at(s, w, h); P.push(p.x, p.y, p.z); U.push((s - s0) / 40, w === w0 ? 0 : 1); } if (i < n) { const b = i * 2; I.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); } }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); const o = new THREE.Mesh(g, mat); o.frustumCulled = false; o.renderOrder = mat.userData.order ?? 0; grp.add(o); return o; };
  const { F, rnd, mat, lamp } = tarmacKit(), grs = F.rwG;
  const gq = quad(-60, L + 60, -34, 34, -0.05, grs); { const U = gq.geometry.attributes.uv; for (let i = 0; i < U.count; i++) U.setXY(i, U.getX(i) * 5, U.getY(i) * 8); }
  quad(0, L, -20, 20, 0, F.rwM);
  for (let s = 180; s < L - 180; s += 60) quad(s, s + 32, -0.4, 0.4, 0.03, F.rwW); for (const w of [-19, 18.2]) quad(0, L, w, w + 0.8, 0.03, F.rwW);
  for (const e of [12, L - 42]) for (let i = 0; i < 8; i++) for (const sd of [-1, 1]) { const w = sd * (3 + i * 1.9); quad(e, e + 30, Math.min(w, w + sd * 1.1), Math.max(w, w + sd * 1.1), 0.03, F.rwW); }
  // grass: tall tufts beside the tarmac and out of the joints
  { const P = [], K = [], blade = (a, h, b, w) => { const x = Math.cos(a), z = Math.sin(a), ox = (rnd() - 0.5) * 0.16, oz = (rnd() - 0.5) * 0.16; P.push(ox - z * w, 0, oz + x * w, ox + z * w, 0, oz - x * w, ox + x * b, h, oz + z * b); const k = 0.75 + rnd() * 0.4; K.push(0.42 * k, 0.5 * k, 0.3 * k, 0.42 * k, 0.5 * k, 0.3 * k, 1.2 * k, 1.15 * k, 0.8 * k); }; for (let i = 0; i < 16; i++) blade(rnd() * 6.28, 0.16 + rnd() * 0.3, 0.04 + rnd() * 0.16, 0.006 + rnd() * 0.006);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3));
    const spots = [[330, 23, 60], [40, 0, 60], [676, -23, 70], [1265, 0, 80], [250, -23, 90]], N = 26000, im = new THREE.InstancedMesh(g, F.rwT = mat({ vertexColors: true }), N), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), c = new THREE.Color(); let n = 0, tr = 0;
    while (n < N && tr++ < 2e6) { const [s0, w0, r] = spots[n % spots.length], a = rnd() * 6.283, d = r * Math.pow(rnd(), 0.8), s = s0 + Math.cos(a) * d, w = w0 + Math.sin(a) * d; const on = Math.abs(w) < 19.7; if (w < -33 || w > 33) continue;
      if (on) continue; const e = Math.abs(w) - 20, k = 0.26 + 0.22 * ss(0.3, 3, e);
      const p = at(s, w, -0.04); Q.setFromAxisAngle(UP, rnd() * 6.28); const z = k * (0.6 + rnd() * 1.1); M.compose(p, Q, V3(z, z * (0.8 + rnd() * 0.6), z)); im.setMatrixAt(n, M); const h = rnd(); c.setRGB(0.30 + h * 0.26, 0.36 + h * 0.13, 0.16 + h * 0.09); im.setColorAt(n, c); n++; }
    im.count = n; im.frustumCulled = false; grp.add(im); }
  const lg = new THREE.SphereGeometry(0.09, 10, 8), lm = lamp, N = Math.floor(L / 50) * 2, im = new THREE.InstancedMesh(lg, lm, N); for (let i = 0; i < N; i++) { const p = at((i >> 1) * 50, i & 1 ? 20.8 : -20.8, 0.25); im.setMatrixAt(i, _m.makeTranslation(p.x, p.y, p.z)); } im.frustumCulled = false; grp.add(im);
  return { id: 'LSMM', name: 'Meiringen', at, L, grp, Y, dir: V3(dx, 0, dz),
    // height of the tarmac at x, z, or null beside it
    height(x, z) { const s = (x - ax) * dx + (z - az) * dz, w = (x - ax) * px + (z - az) * pz; return s > -60 && s < L + 60 && w > -34 && w < 34 ? Y(s) : null; },
    light: KIT.light };
}
