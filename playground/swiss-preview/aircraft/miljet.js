// Runtime shared by the twin-jet fighters with afterburner (tiger.js, hornet.js): loading, moving parts, glowing engines, turning nozzle leaves, flame, sound.
// Glow, flame and plume follow miragefx.js / mirage3rs.js (same colours and formulas), one set for each engine. Interface: see index.js.
import * as THREE from 'three';
import { AcMaterials, COMMON, SelfShadow, Lod, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './acmat.js?v=c1225k';
import { JetSound } from './acsound.js?v=c1225k';
export { hinge, clamp, sstep, follow };
export const deg = Math.PI / 180, LR = ['L', 'R'];
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _x = new THREE.Vector3(1, 0, 0);

/** instrument panel: draw(kit) paints the faces of the dials (u, v as in the python file); alpha of the texture = glass over a dial */
export function panelTexture(W, H, base, draw) {
  const c = document.createElement('canvas'), a = document.createElement('canvas'); c.width = a.width = W; c.height = a.height = H; const g = c.getContext('2d', { willReadFrequently: true }), k = a.getContext('2d', { willReadFrequently: true });
  g.fillStyle = base; g.fillRect(0, 0, W, H); k.fillStyle = '#000'; k.fillRect(0, 0, W, H);
  for (let i = 0; i < 2600; i++) { const s = Math.random(); g.fillStyle = `rgba(${s > .5 ? '150,155,160' : '0,0,0'},${.03 + .07 * Math.random()})`; g.fillRect(Math.random() * W, Math.random() * H, 1 + 3 * s, 1 + 2 * Math.random()); }
  const T = (s, x, y, f = 11, col = '#d8d8cc') => { g.fillStyle = col; g.font = `600 ${f}px "Arial Narrow", Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y); };
  const line = (x0, y0, x1, y1, w, col = '#e6e5da') => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  const disc = (x, y, r, col) => { g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  /** round dial: labels spread from angle a0 to a1 (degrees, clockwise from the top), n ticks, needles [[angle, length, width, colour]] */
  const dial = (u, v, r, { labels = [], a0 = -140, a1 = 140, n = 40, title = '', needles = [], body = null }) => {
    const x = u * W, y = v * H, R = r * W; disc(x, y, R, '#0b0c0d'); k.fillStyle = '#fff'; k.beginPath(); k.arc(x, y, R, 0, 7); k.fill(); if (body) { g.save(); g.beginPath(); g.arc(x, y, R * .98, 0, 7); g.clip(); body(x, y, R); g.restore(); }
    const P = (d, q) => [x + Math.sin(d * deg) * R * q, y - Math.cos(d * deg) * R * q]; for (let i = 0; i <= n; i++) { const d = a0 + (a1 - a0) * i / n, big = i % 5 === 0; line(...P(d, .95), ...P(d, big ? .82 : .88), big ? 2.4 : 1.2); }
    labels.forEach((s, i) => { const d = a0 + (a1 - a0) * i / (labels.length - (a1 - a0 >= 360 ? 0 : 1)); T(s, ...P(d, .67), Math.max(R * .20, 9)); }); if (title) T(title, x, y + R * .36, Math.max(R * .14, 8), '#a9a99f');
    for (const [d, l, w, col = '#f2f1e6'] of needles) { const p = P(d, l), q = P(d + 180, .18); g.shadowColor = '#000'; g.shadowBlur = 4; line(...q, ...p, w, col); g.shadowBlur = 0; } if (needles.length) disc(x, y, R * .09, '#1a1b1c');
  };
  /** glass display: body draws in its own rectangle, 0..w, 0..h */
  const display = (u0, v0, u1, v1, body) => { const x = u0 * W, y = v0 * H, w = (u1 - u0) * W, h = (v1 - v0) * H; g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, w, h); g.clip(); g.fillStyle = '#030605'; g.fillRect(0, 0, w, h); body(w, h); g.restore(); k.fillStyle = '#fff'; k.fillRect(x, y, w, h); };
  const label = (s, u, v, f = 11, col = '#c9c9be') => T(s, u * W, v * H, f, col), screw = (u, v) => { disc(u * W, v * H, 5, '#85898b'); line(u * W - 3, v * H - 2, u * W + 3, v * H + 2, 1.5, '#2a2c2e'); };
  const seam = (x0, y0, x1, y1) => line(x0 * W, y0 * H, x1 * W, y1 * H, 2.5, 'rgba(0,0,0,.6)'), box = (u, v, w, h, s, col = '#0a0b0c', tx = '#e8e7da', f = 15) => { g.fillStyle = '#6d7274'; g.fillRect(u * W - w / 2 - 2, v * H - h / 2 - 2, w + 4, h + 4); g.fillStyle = col; g.fillRect(u * W - w / 2, v * H - h / 2, w, h); T(s, u * W, v * H + 1, f, tx); };
  draw({ g, W, H, T, line, disc, dial, display, label, screw, seam, box });
  const d = g.getImageData(0, 0, W, H).data, m = k.getImageData(0, 0, W, H).data, t0 = new Uint8Array(W * H * 4); for (let i = 0; i < t0.length; i += 4) { t0[i] = d[i]; t0[i + 1] = d[i + 1]; t0[i + 2] = d[i + 2]; t0[i + 3] = m[i]; }
  const t = new THREE.DataTexture(t0, W, H); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
const PANEL = /* glsl */`
uniform sampler2D uScr; uniform float uLum;
${COMMON}
void main() {
  vec3 n = normalize(vN), V = -normalize(vR); vec4 t = texture2D(uScr, vUv); float sh = uJetSh * selfSh(n);
  vec3 col = lit(n, V, t.rgb * (1.0 - uLum * t.a), 0.62, 0.0, vC.a, sh) + t.rgb * (0.10 + 0.55 * uLum) * t.a; float F = 0.04 + 0.6 * pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 5.0); col += envRefl(reflect(-V, n), 0.06) * F * t.a * 0.35 * vC.a;
  gl_FragColor = vec4(aerial(col, vW, uCamPos), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const NOISE = /* glsl */`
float h1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + 1.0), f.x), f.y); }
float fbm(vec2 p) { return 0.55 * vn(p) + 0.3 * vn(p * 2.03 + 7.1) + 0.15 * vn(p * 4.1 + 3.3); }`;
// uP = place and scale of the mesh relative to the nozzle lip, z aft; uv.y = share of the heat this part takes
const HOT = /* glsl */`
uniform vec4 uP; uniform float uHeat, uAb, uT, uTF;
${COMMON}
${NOISE}
void main() {
  vec3 n = normalize(vN), V = -normalize(vR); if (dot(n, V) < 0.0) n = -n; vec3 p = vO * uP.w + uP.xyz; float r = length(p.xy), ang = atan(p.x, p.y);
  vec3 alb = vC.rgb * vC.rgb * (0.65 + 0.7 * nse(vec2(ang * 9.0, p.z * 2.5)));
  vec3 col = aerial(lit(n, V, alb, clamp(vUv.x, 0.2, 1.0), 0.75, vC.a, uJetSh * selfSh(n)), vW, uCamPos);
  float spokes = 0.9 + 0.1 * smoothstep(0.3, 0.7, abs(sin(ang * 9.0))), turb = 0.82 + 0.3 * fbm(vec2(ang * 2.2 - p.z * 4.0, r * 9.0 - uT * 10.0));
  float deep = smoothstep(0.0, uTF * 0.75, p.z), h = (1.22 - 0.22 * uAb) * uHeat * clamp(vUv.y, 0.0, 1.0) * turb * spokes * mix(0.45 + 0.6 * deep, 1.0, uAb);      // dry: the glow comes from the turbine end, the duct darkens to the lip
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  vec3 c = mix(gl_FragColor.rgb, vec3(0.32, 0.035, 0.008), smoothstep(0.08, 0.32, h) * 0.9);
  c = mix(c, vec3(1.05, 0.3, 0.05), smoothstep(0.32, 0.66, h)); c = mix(c, vec3(1.45, 0.72, 0.26), smoothstep(0.66, 1.05, h)); gl_FragColor.rgb = c;
}`;
// nozzle leaves: one mesh for each engine; uv.x = number of the leaf, uv.y = 0 outside, .25 edge, .5 seal, 1 inside. Every leaf turns about its hinge in the vertex shader
const LEAF_V = (vert) => vert.replace('void main() {', `uniform vec4 uP, uH; uniform float uOpen; varying float vZ, vLn;
void main() {
  float lf = floor(uv.x * uH.z), a0 = 6.2831853 * lf / uH.z + (uv.y > 0.4 && uv.y < 0.6 ? 3.14159265 / uH.z : 0.0); vec3 k = vec3(cos(a0), sin(a0), 0.0), tg = vec3(-k.y, k.x, 0.0), q = position * uP.w + uP.xyz; float r = dot(q, k), s = dot(q, tg), z = q.z - uH.y, co = cos(uOpen), si = sin(uOpen);
  float r2 = uH.x + (r - uH.x) * co + z * si, z2 = z * co - (r - uH.x) * si; q = k * r2 + tg * s * mix(1.0, clamp(r2 / max(r, 0.01), 0.7, 1.35), 0.9) + vec3(0.0, 0.0, z2 + uH.y); vec3 pos = (q - uP.xyz) / uP.w, nn = normal; { float nr = dot(normal, k), nz = normal.z; nn = tg * dot(normal, tg) + k * (nr * co + nz * si) + vec3(0.0, 0.0, nz * co - nr * si); } vZ = q.z; vLn = lf;`).replace('vec4(position, 1.0)', 'vec4(pos, 1.0)').replace('mat3(modelMatrix) * normal', 'mat3(modelMatrix) * nn');
const LEAF_F = /* glsl */`
uniform float uAb, uHeat; uniform vec4 uH; uniform vec3 uTint; varying float vZ, vLn;
${COMMON}
void main() {
  vec3 n = normalize(vN), V = -normalize(vR); if (dot(n, V) < 0.0) n = -n; float hp = hsh(vec2(vLn, 1.0)), hq = hsh(vec2(vLn, 7.0)), ins = step(0.7, vUv.y), seal = step(0.4, vUv.y) * (1.0 - ins);
  float f = clamp(vZ / uH.y, 0.0, 1.0); vec3 straw = vec3(0.27, 0.215, 0.145), bronze = vec3(0.20, 0.15, 0.12), blue = vec3(0.13, 0.14, 0.19), grey = vec3(0.20, 0.205, 0.215);      // f: 0 at the lip, 1 at the hinge
  vec3 alb = mix(mix(bronze, straw, smoothstep(0.0, 0.4, f)), mix(blue, grey, smoothstep(0.6, 0.95, f)), smoothstep(0.35, 0.65, f)) * uTint; alb *= 0.72 + 0.45 * hp; alb *= mix(vec3(1.0), mix(vec3(0.90, 0.96, 1.12), vec3(1.12, 1.0, 0.86), hq), 0.7);
  float so = smoothstep(0.35, 0.9, nse(vec2(vLn * 7.3 + vO.x * 0.9, vZ * 9.0)) * (0.6 + 0.6 * hq)); alb *= 1.0 - 0.45 * so; alb = mix(alb, vec3(0.045, 0.04, 0.038), max(ins * 0.75, seal * 0.7));
  vec3 col = lit(n, V, alb, 0.40 + 0.2 * hq + 0.2 * so, 0.75, vC.a, uJetSh * selfSh(n)); gl_FragColor = vec4(aerial(col, vW, uCamPos), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb += (vec3(0.95, 0.34, 0.08) * uAb + vec3(0.20, 0.03, 0.006) * uHeat * f) * (ins + 0.35 * seal) * (0.55 + 0.45 * f);
}`;
const FLAME_V = /* glsl */`
#ifdef JETP
uniform mat4 uJetP;
#endif
uniform float uX0, uLen; varying vec3 vR, vN; varying float vS, vA;
void main() { vec4 eye = modelViewMatrix * vec4(position, 1.0); vR = eye.xyz; vN = normalMatrix * normal; vS = clamp((position.z - uX0) / uLen, 0.0, 1.0); vA = atan(position.x, position.y);
#ifdef JETP
  gl_Position = uJetP * eye;
#else
  gl_Position = projectionMatrix * eye;
#endif
}`;
const PLUME_F = /* glsl */`
uniform float uT, uI, uCore;
varying vec3 vR, vN; varying float vS, vA;
${NOISE}
void main() {
  vec3 V = -normalize(vR), n = normalize(vN);
  float face = pow(abs(dot(n, V)), 1.2);                       // thick through the middle, thin at the rim
  float fl = 0.7 + 0.6 * fbm(vec2(vS * 9.0 - uT * 76.0, vA * 2.0 + uT * 10.0));
  vec3 col; float a;
  if (uCore > 0.5) {
    // core: yellow-orange from the lip, shock diamonds (bright yellow bands, pale at the centre) fading down the jet
    float dia = 0.0;
    for (int k = 0; k < 5; k++) { float c = 0.1 + float(k) * 0.17; dia += exp(-pow((vS - c) / (0.03 + 0.008 * float(k)), 2.0)) * (1.0 - float(k) * 0.18); }
    col = mix(vec3(1.0, 0.62, 0.26), vec3(1.0, 0.4, 0.1), smoothstep(0.0, 0.6, vS)) + vec3(0.35, 0.3, 0.14) * dia;
    a = face * (0.42 + 1.15 * dia) * (1.0 - smoothstep(0.45, 1.0, vS)) * fl;
  } else {
    // outer flame: orange to deep red down the jet, ragged and eroding into turbulence toward the tail
    float er = fbm(vec2(vS * 6.0 - uT * 52.0, vA * 2.5 - uT * 6.0));
    col = mix(vec3(1.0, 0.42, 0.12), vec3(0.75, 0.12, 0.03), smoothstep(0.05, 0.75, vS));
    a = face * 0.55 * (1.0 - smoothstep(0.15, 1.0, vS)) * fl * smoothstep(vS * 0.75 - 0.05, vS * 0.75 + 0.3, er + 0.25);
  }
  gl_FragColor = vec4(col * 1.35, clamp(a * uI * 0.6, 0.0, 1.0));
}`;
const FLAME_F = /* glsl */`
uniform float uT, uI;
varying vec3 vR, vN; varying float vS, vA;
${NOISE}
void main() {
  vec3 V = -normalize(vR);
  float face = 0.35 + 0.65 * pow(1.0 - abs(dot(normalize(vN), V)), 1.5);   // brighter where the sheet is seen edge-on
  float f = fbm(vec2(vA * 3.0 + vS * 2.0, vS * 6.0 - uT * 60.0));
  float a = smoothstep(0.0, 0.18, vS) * (1.0 - smoothstep(0.55, 1.0, vS)) * smoothstep(0.25, 0.75, f) * face;
  vec3 col = mix(vec3(1.0, 0.62, 0.22), vec3(1.0, 0.34, 0.07), vS);
  gl_FragColor = vec4(col * 1.3, clamp(a * uI, 0.0, 1.0));
}`;


/** cfg: { id, version, base (import.meta.url), liveries, crew, matte: [names without clear coat], flight, panel (texture), lum, leafTint, glass, radius (self shadow), centre, lights(st, on, input), move(N, st, input, tools), gear(N, t), nozzle: { idle, dry, wet } } */
export async function loadJet(cfg, { renderer, uniforms, variant }) {
  const LIV = cfg.liveries, VAR = Object.keys(LIV), url = (f) => new URL(`./${cfg.id}/${f}?v=${cfg.version}`, cfg.base).href; if (!LIV[variant]) variant = VAR[0];
  const tex = {}, skin = async (v) => (tex[v] ??= await loadTexture(url(`livery_${LIV[v]}.webp`))), [gltf, col, det] = await Promise.all([loadGLBZ(url(cfg.id + '.glbz')), skin(variant), loadTexture(url('detail.webp'), { srgb: false, rg: true })]);
  const F = cfg.flight, M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}, extras = root.userData, dials = cfg.panel(); group.name = cfg.id; group.add(root);
  const mats = { paint: M.paint(col, det), parts: M.parts(), ...M.crew(), glass: M.glass(cfg.glass ?? [.72, .80, .80, .035]), screen: M.make(PANEL, { uScr: { value: dials }, uLum: { value: cfg.lum ?? 0 } }) }, glow = {}, coat = mats.paint.fragmentShader, matte = coat.replace('#define COAT\n', '').replace('mix(0.42, 0.55, black)', 'mix(0.52, 0.60, black)');
  const E = extras.engines.map((e, i) => ({ ...e, cz: new THREE.Vector3(e.c[0], e.c[1], e.lip), uHeat: { value: .2 }, uAb: { value: 0 }, uT: { value: 3.1 * i }, uTF: { value: e.turbine }, uOpen: { value: 0 }, uI: { value: 0 }, u0: { value: 0 }, u1: { value: 0 } }));
  root.traverse((o) => { if (o.name) N[o.name] = o; }); root.updateMatrixWorld(true); const place = (o, e) => { o.getWorldPosition(_v).sub(e.cz); return { value: new THREE.Vector4(_v.x, _v.y, _v.z, o.getWorldScale(new THREE.Vector3()).x) }; };
  root.traverse((o) => {
    if (!o.isMesh) return; const m = o.material.name, k = o.parent.name, e = E[+k.slice(-1)]; o.userData.kind = m;
    if (m === 'glow') { const c = cfg.lamps?.[k] ?? (k === 'navL' ? [0xff2a12, 5] : k === 'navR' ? [0x18ff50, 5] : /beacon|strobe/.test(k) ? [0xff3018, 24] : /form/.test(k) ? [0xc8ff70, 1.1] : [0xfff2dd, k.startsWith('nav') ? 5 : 11]); glow[k] ??= M.glow(...c); o.material = glow[k]; } else o.material = mats[m];
    if (k.startsWith('hot')) o.material = M.make(HOT, { uHeat: e.uHeat, uAb: e.uAb, uT: e.uT, uTF: e.uTF, uP: place(o, e) }, { side: THREE.DoubleSide });
    if (k.startsWith('leaves')) { const q = M.make(LEAF_F, { uAb: e.uAb, uHeat: e.uHeat, uOpen: e.uOpen, uTint: { value: new THREE.Vector3(...(cfg.leafTint ?? [1, 1, 1])) }, uH: { value: new THREE.Vector4(e.hinge[0], e.hinge[1] - e.lip, extras.leaves, 0) }, uP: place(o, e) }, { side: THREE.DoubleSide }); q.vertexShader = LEAF_V(q.vertexShader); o.material = q; }
    if (m === 'glass') o.renderOrder = 4;
  });
  // flame fronts from the flame holders to the lip, then the plume: outer flame and core with shock diamonds, sizes in proportion to the open nozzle
  const smooth = (q, n = 40) => { const c = new THREE.SplineCurve(q.map(([r, z]) => new THREE.Vector2(r, z))); return c.getPoints(n).map((v) => [Math.max(v.x, .002), v.y]); };
  for (const e of E) {
    const fl = new THREE.Group(), R = e.r * (cfg.wide ?? 1.12), k = R / .376, HO = e.holder, L = -.12 * k - HO; fl.position.copy(e.cz); group.add(fl); e.fl = fl;
    const shell = (prof, sc, z0, len, frag, u, order) => { const geo = new THREE.LatheGeometry(prof.map(([r, q]) => new THREE.Vector2(r * sc, q * len)), 40); geo.rotateX(Math.PI / 2); geo.translate(0, 0, z0); const m = new THREE.Mesh(geo, M.make(frag, { ...u, uX0: { value: z0 }, uLen: { value: len } }, { vertexShader: FLAME_V, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); m.frustumCulled = false; m.renderOrder = order; fl.add(m); return m; };
    for (const q of [[[.32, 0], [.35, .5], [.33, 1]], [[.28, 0], [.22, .5], [.2, 1]], [[.19, 0], [.22, .6], [.2, 1]], [[.15, 0], [.08, .5], [.04, 1]]]) shell(q, Math.min(k, e.pipe / .385), HO, L, FLAME_F, { uT: e.uT, uI: e.uI }, 4);
    e.plume = [shell(smooth([[.372, 0], [.43, .1], [.42, .3], [.345, .55], [.20, .8], [.045, 1]]), k, -.02, 8.4 * k, PLUME_F, { uT: e.uT, uI: e.u0, uCore: { value: 0 } }, 5), shell(smooth([[.282, 0], [.291, .12], [.254, .4], [.16, .72], [.028, 1]]), k, -.02, 5.2 * k, PLUME_F, { uT: e.uT, uI: e.u1, uCore: { value: 1 } }, 5)];
  }
  const sph = new THREE.Vector3(...(cfg.centre ?? [0, .3, -.4])), lod = new Lod(root), self = new SelfShadow(S, cfg.radius ?? 8.6); for (const e of E) self.skip?.add(e.fl);
  const dress = (v) => { const f = cfg.matte?.includes(LIV[v]) ? matte : coat; if (mats.paint.fragmentShader !== f) { mats.paint.fragmentShader = f; mats.paint.needsUpdate = true; } cfg.dress?.(N, LIV[v]); };
  async function setVariant(name) { if (!LIV[name]) name = VAR[0]; api.variant = name; const t = await skin(name); if (api.variant !== name) return; mats.paint.uniforms.uMap.value = t; dress(name); }
  const st = { t: 0, p: 0, r: 0, y: 0, f: 0, br: 0, ab: 0, sp: null, pet: 0, gear: -1, wheel: 0, hy: 0, hp: 0, heat: .15 }, look = { a: 0, to: 0, t: 1 };
  const tools = { e: (k, v, tau, dt) => (st[k] = st[k] == null ? v : follow(st[k], v, dt, tau)), go: (k, v, rate, dt) => (st[k] = (st[k] ?? 0) + clamp(v - (st[k] ?? 0), -rate * dt, rate * dt)) };
  const api = {
    group, flight: F, materials: M, nodes: N, extras, variant, lod, eye: cfg.eye, wheels: 0, n1: 0,
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); thr 0..1, reheat above .92 (or ab); gearT 1 = down; flaps, brake 0..1; V m/s; alpha rad; wow = weight on wheels; look, lookPitch: the pilot's head */
    update(o = {}) {
      const { dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, thr = 0, ab = thr > .92, gearT = 0, flaps = 0, V = 0, camPos = null, brake = 0, wow = 0, rpm = null, lights = true, look: lk = null, lookPitch = 0, zoom = 1 } = o;
      st.t += dt; const e = (k, v, tau) => tools.e(k, v, tau, dt); e('p', clamp(pitch, -1, 1), .06); e('r', clamp(roll, -1, 1), .06); e('y', clamp(yaw, -1, 1), .07); e('f', clamp(flaps, 0, 1), .8); e('br', clamp(brake, 0, 1), .3); e('ab', ab ? 1 : 0, ab ? .25 : .12);
      cfg.move(N, st, { ...o, dt, V, gearT, wow, alpha: o.alpha ?? 0 }, tools); hinge(N.stick, st.p * .16); hinge(N.throttle, .28 - .56 * clamp(thr, 0, 1));
      look.t -= dt; if (look.t < 0) { look.t = 2 + 4 * Math.random(); look.to = (Math.random() - .5) * .6; } look.a = follow(look.a, look.to, dt, .4); e('hy', lk != null ? clamp(-lk, -.55, .55) : clamp(look.a - st.r * .15, -.5, .5), .16); e('hp', clamp(lookPitch, -.3, .35), .16); if (N.headF) { hinge(N.headF, st.hy); N.headF.quaternion.multiply(_q.setFromAxisAngle(_x, st.hp)); }
      if (gearT !== st.gear) { cfg.gear(N, gearT); st.gear = gearT; } if (wow > 0 && gearT > .9) { st.wheel = (st.wheel - V * dt) % 1e4; hinge(N.wheelL, st.wheel / cfg.wheelR[1]); hinge(N.wheelR, st.wheel / cfg.wheelR[1]); hinge(N.noseWheel, st.wheel / cfg.wheelR[0]); }
      const a = st.ab, th = clamp(thr / .92, 0, 1), idle = F.sound.idle, want = rpm === 0 ? 0 : idle + (1 - idle) * Math.sqrt(th); st.sp = st.sp == null ? want : follow(st.sp, want, dt, want > st.sp ? 1.1 - .5 * st.sp : 1.0); api.n1 = st.sp; const run = st.sp > .05 ? 1 : 0, dry = clamp((st.sp - idle) / (1 - idle), 0, 1) ** 2, Z = cfg.nozzle; e('heat', run * (.10 + .28 * dry) + .62 * a, .6); e('pet', (1 - a) * (Z.idle + (Z.dry - Z.idle) * Math.min(dry * 1.6, 1)) + a * Z.wet, .35);
      E.forEach((q, i) => { const fk = .9 + .1 * Math.sin(st.t * (106 + 9 * i)); q.uHeat.value = st.heat; q.uAb.value = a; q.uT.value = st.t + 3.1 * i; q.uOpen.value = st.pet; q.uI.value = (a + (1 - a) * .10 * dry) * run * (.85 + .15 * Math.sin(st.t * 82 + i)); q.u0.value = a * fk; q.u1.value = a * fk; q.fl.visible = q.uI.value > .004; q.plume[0].visible = q.plume[1].visible = a > .004; });
      if (camPos) lod.update(camPos.distanceTo(_v.setFromMatrixPosition(group.matrixWorld)) * zoom);
      const L = lights ? 1 : 0, on = { navL: L, navR: L, navT: L, beacon: L * (st.t % 1.2 < .12 ? 1 : 0), strobe: L * (st.t % 1.2 < .08 ? 1 : 0), form: L, landLight: gearT > .98 ? L : 0 }; for (const k in glow) glow[k].uniforms.uOn.value = on[k] ?? L;
    },
    selfShadow(r, camera) { self.render(r, camera, group, sph); }, setVariant, sound: null,
    dispose() { M.dispose(); self.dispose(); for (const t of Object.values(tex)) t.dispose(); det.dispose(); dials.dispose(); group.traverse((o) => o.geometry?.dispose()); api.sound.stop(); },
  };
  { const G = extras.ground, a = G.nose, b = G.main, cg = extras.cg, p = Math.atan2(b[0] - a[0], b[1] - a[1]); api.groundPitch = p; api.wheels = -((b[0] - cg[1]) * Math.cos(p) - (b[1] - cg[2]) * Math.sin(p)); }
  // recorded jet; with reheat the roar grows by the higher speed of the jet
  const js = new JetSound(F.sound), up = js.update.bind(js); js.update = (o = {}) => { up({ n1: st.sp ?? 0, ...o }); const n = js.n; if (n?.ready && st.ab > .01) { const t = n.ctx.currentTime, k = 1 + 1.3 * st.ab; n.roarG.gain.setTargetAtTime(1.9 * k * (o.inside ? .32 : 1) * clamp(1 - .45 * (o.front ?? 0), .5, 1.45), t, .08); n.roar2.playbackRate.setTargetAtTime(.83 - .22 * st.ab, t, .1); } else n?.ready && n.roar2.playbackRate.setTargetAtTime(.83, n.ctx.currentTime, .1); }; api.sound = js;
  cfg.gear(N, 0); st.gear = 0; root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; }); dress(variant); return api;
}
