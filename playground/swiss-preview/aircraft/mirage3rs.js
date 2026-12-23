// Dassault Mirage IIIRS of the Swiss Air Force, R-2110 (dark) and R-2116 (light). Geometry + liveries: tools/aircraft/mirage3rs.py, mirage3rs_livery.py. Interface: see index.js.
import * as THREE from 'three';
import { AcMaterials, COMMON, SelfShadow, Lod, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './acmat.js?v=c1224t';
import { JetSound } from '../miragefx.js?v=c1224t';
import { MIRAGE3RS_FLIGHT } from './mirage3rs_flight.js?v=c1224t';

const V_ = '1', url = (f) => new URL('./mirage3rs/' + f + '?v=' + V_, import.meta.url).href;
const deg = Math.PI / 180, _v = new THREE.Vector3(), _e = new THREE.Vector3(), _q = new THREE.Quaternion(), LR = ['L', 'R'];
export const LIVERIES = { 'R-2110 dark': 'dark', 'R-2116 light': 'light' };
export const VARIANTS = Object.keys(LIVERIES);

/** faces of the dials, drawn after photographs of the real cockpit; u, v as in mirage3rs.py, alpha = glass over the dial */
function panel() {
  const W = 1280, H = 1040, c = document.createElement('canvas'), a = document.createElement('canvas'); c.width = a.width = W; c.height = a.height = H; const g = c.getContext('2d'), k = a.getContext('2d');
  g.fillStyle = '#25282b'; g.fillRect(0, 0, W, H); k.fillStyle = '#000'; k.fillRect(0, 0, W, H);
  for (let i = 0; i < 2600; i++) { const s = Math.random(); g.fillStyle = `rgba(${s > .5 ? '150,155,160' : '0,0,0'},${.05 + .10 * Math.random()})`; g.fillRect(Math.random() * W, Math.random() * H, 1 + 3 * s, 1 + 2 * Math.random()); }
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
  dial(.325, .245, .094, { labels: ['N', '3', '6', 'E', '12', '15', 'S', '21', '24', 'W', '30', '33'], a0: 0, a1: 360, n: 72, needles: [[38, .74, 5], [38, .5, 9, '#d8a21c'], [205, .7, 3, '#e8e7dc']] });      // radio-magnetic indicator
  dial(.177, .275, .046, { labels: ['0', '5', '10'], a0: -120, a1: 120, n: 20, needles: [[-60, .7, 3]] });
  dial(.163, .408, .068, { labels: ['.6', '.8', '1', '1.4', '1.8', '2.2'], a0: -150, a1: 130, n: 40, title: 'MACH', needles: [[-70, .8, 4]] });
  dial(.112, .625, .102, { labels: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'], a0: 0, a1: 360, n: 50, title: 'ALTITUDE', needles: [[140, .82, 5], [62, .5, 9]], body: (x, y, R) => { g.fillStyle = '#000'; g.fillRect(x - R * .62, y - R * .14, R * .5, R * .28); T('120', x - R * .37, y, R * .24, '#f4f3e8'); } });
  dial(.315, .620, .090, { labels: ['1', '2', '3', '4', '5', '6', '7', '8'], a0: -150, a1: 150, n: 40, title: 'NŒUDS ×100', needles: [[-10, .84, 5]] });
  dial(.118, .835, .100, { labels: ['0', '.5', '1', '2', '4', '2', '1', '.5'], a0: -90, a1: 270, n: 40, title: 'VARIO', needles: [[-90, .8, 5]] });
  dial(.302, .785, .066, { labels: ['-4', '0', '4', '8', '12'], a0: -130, a1: 130, n: 32, title: 'g', needles: [[-32, .78, 4], [10, .6, 2, '#d23a22']] });
  dial(.545, .452, .100, { a0: -60, a1: 60, n: 12, body: (x, y, R) => {                                                  // attitude ball
    g.save(); g.translate(x, y); g.rotate(-.04); g.fillStyle = '#9fb0b8'; g.fillRect(-R, -R, 2 * R, R + 4); g.fillStyle = '#26211d'; g.fillRect(-R, 4, 2 * R, R); g.strokeStyle = '#f2f2ea'; g.lineWidth = 3; g.beginPath(); g.moveTo(-R, 4); g.lineTo(R, 4); g.stroke(); for (let i = -3; i < 4; i++) if (i) { const w = R * (i % 2 ? .16 : .32); g.strokeStyle = i < 0 ? '#20262a' : '#e8e8e0'; g.lineWidth = 2; g.beginPath(); g.moveTo(-w, 4 + i * R * .2); g.lineTo(w, 4 + i * R * .2); g.stroke(); } g.restore();
    line(x - R * .6, y, x - R * .2, y, 5, '#e8a21a'); line(x + R * .2, y, x + R * .6, y, 5, '#e8a21a'); disc(x, y, 4, '#e8a21a'); } });
  dial(.745, .445, .086, { labels: ['N', '3', '6', 'E', '12', '15', 'S', '21', '24', 'W', '30', '33'], a0: 0, a1: 360, n: 72, needles: [[0, .62, 4, '#e8a21a'], [122, .75, 3]], body: (x, y, R) => { disc(x, y, R * .52, '#17191b'); line(x, y - R * .34, x, y + R * .30, 4, '#e6e5da'); line(x - R * .24, y, x + R * .24, y, 4, '#e6e5da'); } });
  dial(.745, .225, .055, { labels: ['0', '2', '4', '6', '8', '10'], n: 30, title: 'T/MN', needles: [[76, .8, 3]] });
  dial(.905, .540, .045, { labels: ['0', '4', '8'], n: 16, title: '°C', needles: [[20, .75, 3]] }); dial(.903, .680, .045, { labels: ['0', '10', '20'], n: 20, title: 'KÉRO', needles: [[60, .75, 3]] }); dial(.745, .690, .046, { labels: ['0', '1', '2', '3'], n: 15, title: 'HYD', needles: [[-30, .75, 3], [20, .6, 3]] }); dial(.745, .788, .040, { labels: ['12', '3', '6', '9'], a0: 0, a1: 360, n: 60, needles: [[305, .5, 4], [48, .78, 2.5]] });
  dial(.880, .780, .048, { labels: ['0', '50', '100'], n: 20, title: 'OXY', needles: [[70, .75, 3]] }); dial(.592, .658, .038, { labels: ['0', '1', '2'], n: 20, needles: [[-40, .75, 3]] }); dial(.325, .895, .040, { labels: ['0', '10', '20'], n: 20, title: 'CAB', needles: [[-70, .75, 3]] });
  // counters, placards, frames, screws
  const box = (u, v, w, h, s, col = '#0a0b0c', tx = '#e8e7da', f = 17) => { g.fillStyle = '#6d7274'; g.fillRect(u * W - w / 2 - 2, v * H - h / 2 - 2, w + 4, h + 4); g.fillStyle = col; g.fillRect(u * W - w / 2, v * H - h / 2, w, h); T(s, u * W, v * H + 1, f, tx); };
  box(.545, .640 - .03, 84, 26, '0 4 2 7'); box(.460, .700, 74, 24, '2 1 5 0'); box(.545, .285, 120, 24, 'S.F.O.M.', '#1a1c1e', '#8d8f88', 12); box(.630, .300, 70, 22, 'ROLEX', '#1a1c1e', '#7d7f78', 10); box(.835, .425, 40, 60, '', '#c99a1e'); box(.835, .425, 28, 48, 'SEC', '#8a1d15', '#f4e6d0', 12);
  g.strokeStyle = '#d0a21c'; g.lineWidth = 5; g.strokeRect(.385 * W - 26, .515 * H - 40, 52, 66);
  for (const [s, u, v] of [['TRAIN', .055, .355], ['PARACH.', .055, .505], ['RADIO', .195, .735], ['PHOTO', .435, .610], ['NAV', .630, .610], ['ÉCLAIRAGE', .885, .365], ['BATT', .660, .385], ['ALT.', .660, .315], ['POMPES', .905, .455], ['PITOT', .10, .710]]) T(s, u * W, v * H, 11, '#bdbdb2');
  g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 3; for (const [x0, y0, x1, y1] of [[.235, .34, .235, .96], [.43, .20, .43, .80], [.655, .20, .655, .78], [.84, .30, .84, .82], [.43, .565, .655, .565]]) { g.beginPath(); g.moveTo(x0 * W, y0 * H); g.lineTo(x1 * W, y1 * H); g.stroke(); }
  for (const [u, v] of [[.03, .37], [.225, .37], [.245, .37], [.42, .22], [.44, .22], [.645, .22], [.665, .22], [.83, .31], [.85, .31], [.97, .40], [.97, .80], [.85, .80], [.03, .95], [.36, .95], [.44, .77], [.645, .77], [.665, .77], [.83, .77], [.245, .94]]) { disc(u * W, v * H, 6, '#85898b'); line(u * W - 4, v * H - 3, u * W + 4, v * H + 3, 1.6, '#2a2c2e'); }
  const d = g.getImageData(0, 0, W, H), m = k.getImageData(0, 0, W, H).data, t0 = new Uint8Array(W * H * 4); for (let i = 0; i < t0.length; i += 4) { t0[i] = d.data[i]; t0[i + 1] = d.data[i + 1]; t0[i + 2] = d.data[i + 2]; t0[i + 3] = m[i]; }
  const t = new THREE.DataTexture(t0, W, H); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
const PANEL = /* glsl */`
uniform sampler2D uScr;
${COMMON}
void main() {
  vec3 n = normalize(vN), V = -normalize(vR); vec4 t = texture2D(uScr, vUv); float sh = uJetSh * selfSh(n);
  vec3 col = lit(n, V, t.rgb, 0.62, 0.0, vC.a, sh) + t.rgb * 0.10 * t.a; float F = 0.04 + 0.6 * pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 5.0); col += envRefl(reflect(-V, n), 0.06) * F * t.a * 0.35 * vC.a;
  gl_FragColor = vec4(aerial(col, vW, uCamPos), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
// ---- engine: glow and flame are those of the first model (miragefx.js HOT_F, FLAME_F, PLUME_F: same colours and formulas), seen from this model's frame.
// The glow goes over real lit metal; uP = place and scale of the mesh, z aft from the nozzle lip
const NOISE = /* glsl */`
float h1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + 1.0), f.x), f.y); }
float fbm(vec2 p) { return 0.55 * vn(p) + 0.3 * vn(p * 2.03 + 7.1) + 0.15 * vn(p * 4.1 + 3.3); }`;
const HOT = /* glsl */`
uniform vec4 uP; uniform float uHeat, uAb, uT, uHk, uTF;
${COMMON}
${NOISE}
void main() {
  vec3 n = normalize(vN), V = -normalize(vR); if (dot(n, V) < 0.0) n = -n; vec3 p = vO * uP.w + uP.xyz; float r = length(p.xy), ang = atan(p.x, p.y);
  vec3 alb = vC.rgb * vC.rgb * (0.65 + 0.7 * nse(vec2(ang * 9.0, p.z * 2.5)));
  vec3 col = aerial(lit(n, V, alb, clamp(vUv.x, 0.2, 1.0), vUv.y * 0.8, vC.a, uJetSh * selfSh(n)), vW, uCamPos);
  float spokes = 0.9 + 0.1 * smoothstep(0.3, 0.7, abs(sin(ang * 9.0))), turb = 0.82 + 0.3 * fbm(vec2(ang * 2.2 - p.z * 4.0, r * 9.0 - uT * 10.0));
  float deep = smoothstep(0.0, uTF * 0.75, p.z), h = (1.22 - 0.22 * uAb) * uHeat * uHk * turb * spokes * mix(0.45 + 0.6 * deep, 1.0, uAb);      // dry: the glow comes from the turbine end, the duct darkens to the lip
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  vec3 c = mix(gl_FragColor.rgb, vec3(0.32, 0.035, 0.008), smoothstep(0.08, 0.32, h) * 0.9);
  c = mix(c, vec3(1.05, 0.3, 0.05), smoothstep(0.32, 0.66, h)); c = mix(c, vec3(1.45, 0.72, 0.26), smoothstep(0.66, 1.05, h)); gl_FragColor.rgb = c;
}`;
// petals: heat tint of the first model (straw and bronze at the lip, a blue-violet band, grey upstream), soot streaks; lit from inside by the afterburner
const PETAL = /* glsl */`
uniform vec4 uP; uniform float uId, uAb;
${COMMON}
void main() {
  vec3 n = normalize(vN), V = -normalize(vR); if (dot(n, V) < 0.0 && !gl_FrontFacing) n = -n; vec3 p = vO * uP.w + uP.xyz; float ang = atan(p.x, p.y), hp = hsh(vec2(uId, 1.0)), hq = hsh(vec2(uId, 7.0));
  float f = 1.0 - smoothstep(-0.245, -0.01, p.z + (hp - 0.5) * 0.09); vec3 straw = vec3(0.27, 0.2, 0.12), bronze = vec3(0.2, 0.135, 0.1), blue = vec3(0.11, 0.12, 0.2), grey = vec3(0.17, 0.18, 0.2);
  vec3 alb = mix(mix(straw, bronze, smoothstep(0.0, 0.35, f)), mix(blue, grey, smoothstep(0.65, 1.0, f)), smoothstep(0.35, 0.65, f)); alb *= mix(vec3(1.0), mix(vec3(0.86, 0.95, 1.18), vec3(1.18, 1.0, 0.80), hq), 0.8) * (0.50 + 0.85 * hp);
  float streak = smoothstep(0.45, 0.85, nse(vec2(ang * 38.0, p.z * 5.0 + uId)) * (0.7 + 0.5 * hq)); alb *= 1.0 - 0.45 * streak * (1.0 - f * 0.6);
  float inner = step(0.0, -dot(vO.xy * uP.w + uP.xy, n.xy)) ; vec3 col = lit(n, V, alb, 0.38 + 0.2 * hq + 0.2 * streak, 0.75, vC.a, uJetSh * selfSh(n));
  gl_FragColor = vec4(aerial(col, vW, uCamPos), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb += vec3(0.95, 0.34, 0.08) * uAb * vC.b * (vC.a < 0.75 ? 0.75 : 0.10) * (1.0 - 0.5 * f);                 // the inner leaves (darker occlusion) glow
}`.replace(/  float inner = [^;]*; vec3 col/, '  vec3 col');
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
  gl_FragColor = vec4(col * 1.35, clamp(a * uI, 0.0, 1.0));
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

export async function load({ renderer, uniforms, variant = VARIANTS[0] }) {
  if (!LIVERIES[variant]) variant = VARIANTS[0]; const tex = {}, skin = async (v) => (tex[v] ??= await loadTexture(url(`livery_${LIVERIES[v]}.webp`)));
  const [gltf, col, det] = await Promise.all([loadGLBZ(url('mirage3rs.glbz')), skin(variant), loadTexture(url('detail.webp'), { srgb: false, rg: true })]);
  const F = MIRAGE3RS_FLIGHT, M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}; group.name = 'mirage3rs'; group.add(root); const extras = root.userData, noz = new THREE.Vector3(...extras.nozzle), dials = panel();
  const mats = { paint: M.paint(col, det), parts: M.parts(), ...M.crew(), glass: M.glass([.70, .80, .78, .035]), screen: M.make(PANEL, { uScr: { value: dials } }) }, glow = {}, hot = { uHeat: { value: .2 }, uAb: { value: 0 }, uT: { value: 0 }, uTF: { value: extras.turbine } }, HK = { pipe: 1, turbine: .55, exitcone: .7, struts: .6, spray: .45, flameholder: .62 }, place = (o) => { o.getWorldPosition(_v).sub(noz); return { value: new THREE.Vector4(_v.x, _v.y, _v.z, o.getWorldScale(new THREE.Vector3()).x) }; }; root.traverse((o) => { if (o.name) N[o.name] = o; }); root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh) return; const m = o.material.name, k = o.parent.name;
    if (m === 'glow') { glow[k] ??= M.glow(k === 'navL' ? 0xff2a12 : k === 'navR' ? 0x18ff50 : k === 'beacon' ? 0xff3018 : 0xfff2dd, k.startsWith('nav') ? 5 : k === 'beacon' ? 24 : 11); o.material = glow[k]; } else o.material = mats[m];
    if (HK[k]) o.material = M.make(HOT, { ...hot, uHk: { value: HK[k] }, uP: place(o) }, { side: THREE.DoubleSide });
    if (/^petal/.test(k)) o.material = M.make(PETAL, { uAb: hot.uAb, uId: { value: +k.slice(5) }, uP: place(o) });
    if (m === 'glass') o.renderOrder = 4;
  });
  // flame fronts spreading from the flame holders to the lip, then the plume: outer flame 8 m and core 4.6 m with shock diamonds, as on the first model (scaled to the measured nozzle, 0.94)
  const fl = new THREE.Group(), flU = { uT: { value: 0 }, uI: { value: 0 } }, plU = [0, 1].map(() => ({ uT: flU.uT, uI: { value: 0 } })); fl.position.copy(noz); fl.name = 'flame'; group.add(fl); const LIP = -.30, HO = extras.holder, Lf = LIP + .22 - HO;
  const shell = (prof, z0, L, frag, u, order, seg) => { const geo = new THREE.LatheGeometry(prof.map(([r, q]) => new THREE.Vector2(r, q * L)), seg); geo.rotateX(Math.PI / 2); geo.translate(0, 0, z0); const m = new THREE.Mesh(geo, M.make(frag, { ...u, uX0: { value: z0 }, uLen: { value: L } }, { vertexShader: FLAME_V, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); m.frustumCulled = false; m.renderOrder = order; fl.add(m); return m; };
  for (const q of [[[.32, 0], [.37, .5], [.395, 1]], [[.28, 0], [.22, .5], [.2, 1]], [[.19, 0], [.22, .6], [.2, 1]], [[.15, 0], [.08, .5], [.04, 1]]]) shell(q, HO, Lf, FLAME_F, flU, 4, 48);
  const smooth = (q, n = 40) => { const c = new THREE.SplineCurve(q.map(([r, z]) => new THREE.Vector2(r, z))); return c.getPoints(n).map((v) => [Math.max(v.x, .002), v.y]); };
  const plume = [shell(smooth([[.376, 0], [.45, .1], [.442, .3], [.357, .55], [.207, .8], [.047, 1]]), LIP, 8.0, PLUME_F, { ...plU[0], uCore: { value: 0 } }, 5, 48), shell(smooth([[.282, 0], [.291, .12], [.254, .4], [.16, .72], [.028, 1]]), LIP, 4.6, PLUME_F, { ...plU[1], uCore: { value: 1 } }, 5, 48)];
  const sph = new THREE.Vector3(0, .35, -.6), lod = new Lod(root), self = new SelfShadow(S, 9.0), petals = Array.from({ length: extras.petals * 2 }, (_, i) => N[(i % 2 ? 'seal' : 'petal') + (i >> 1)]), leg0 = LR.map((s) => N['legDoor' + s].position.clone());
  async function setVariant(name) { if (!LIVERIES[name]) name = VARIANTS[0]; api.variant = name; mats.paint.uniforms.uMap.value = await skin(name); }
  const st = { el: 0, ra: 0, ru: 0, ab: 0, br: 0, gear: -1, wheel: 0, t: 0, heat: .2, pet: 0, p: 0, r: 0, hy: 0, hp: 0 }, look = { a: 0, to: 0, t: 1 };
  /** side strut and retraction jack: turn towards their eye on the leg and slide to its distance */
  function jacks(s, down) {
    const g = N['gear' + s], q = _q.setFromAxisAngle(_v.fromArray(g.userData.axis), g.userData.up * (1 - down));
    for (const j of ['jack0' + s, 'jack1' + s]) { const n = N[j], to = n.userData.to, L = Math.hypot(to[0], to[1]), e = _e.fromArray(to).add(n.position).sub(g.position).applyQuaternion(q).add(g.position).sub(n.position), l = Math.hypot(e.x, e.y); hinge(n, Math.atan2(to[0] * e.y - to[1] * e.x, to[0] * e.x + to[1] * e.y)); N['rod' + j].position.set(to[0] / L * (l - L), to[1] / L * (l - L), 0); }
  }
  /** doors first, then the legs, one a little after the other (3.2 s for the whole cycle) */
  function gearPose(t) {
    const d = sstep(0, .28, t); hinge(N.noseDoorF, N.noseDoorF.userData.open * d); hinge(N.noseDoorS, N.noseDoorS.userData.open * d); for (const s of LR) hinge(N['bayDoor' + s], N['bayDoor' + s].userData.open * d);
    const n = sstep(.16, .84, t), a = [sstep(.20, .94, t), sstep(.26, 1, t)]; hinge(N.noseGear, N.noseGear.userData.up * (1 - n)); N.noseGear.visible = t > .001;
    LR.forEach((s, i) => { hinge(N['gear' + s], N['gear' + s].userData.up * (1 - a[i])); jacks(s, a[i]); const o = N['legDoor' + s].userData.out, q = sstep(.02, .30, a[i]); N['legDoor' + s].position.set(leg0[i].x + o[0] * q, leg0[i].y + o[1] * q, leg0[i].z + o[2] * q); }); st.gear = t;
  }
  const api = {
    group, flight: F, materials: M, nodes: N, extras, variant, lod, eye: extras.eye, wheels: 0,
    /** look: pilot's head, + = right (radians; null = left alone), lookPitch + = up; zoom: tan(half field of view) / 0.52, for the detail level */
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); thr 0..1, ab = afterburner (default: throttle past 95 %), gearT (1 = down), brake = air brakes 0..1; V m/s; wow = weight on wheels 0..1 */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, thr = 0, ab = thr > .95, gearT = 0, V = 0, alpha = 0, camPos = null, brake = 0, wow = 0, lights = true, look: lk = null, lookPitch = 0, zoom = 1 } = {}) {
      st.t += dt; const e = (k, v, tau) => (st[k] = follow(st[k], v, dt, tau)), D = F.deflection, step = D.rate * dt, go = (k, v) => (st[k] += clamp(v - st[k], -step, step)), lim = (v) => clamp(v, -D.elevon, D.elevon) * deg;
      go('el', -clamp(pitch, -1, 1) * D.elevator - clamp(alpha / deg, -5, 15) * .35 * (1 - wow)); go('ra', clamp(roll, -1, 1) * D.aileron); go('ru', clamp(yaw, -1, 1) * D.rudder); e('ab', ab ? 1 : 0, ab ? .25 : .12); e('br', clamp(brake, 0, 1), .3); e('p', clamp(pitch, -1, 1), .06); e('r', clamp(roll, -1, 1), .06);
      hinge(N.elevonIL, lim(st.el + st.ra)); hinge(N.elevonOL, lim(st.el + st.ra * 1.15)); hinge(N.elevonIR, lim(st.el - st.ra)); hinge(N.elevonOR, lim(st.el - st.ra * 1.15)); hinge(N.rudder, st.ru * deg);
      for (const s of LR) { hinge(N['brakeU' + s], st.br * N['brakeU' + s].userData.max); hinge(N['brakeB' + s], st.br * N['brakeB' + s].userData.max); }
      hinge(N.stick, st.p * .16); hinge(N.throttle, .28 - .56 * clamp(thr, 0, 1)); look.t -= dt; if (look.t < 0) { look.t = 2 + 4 * Math.random(); look.to = (Math.random() - .5) * .6; } look.a = follow(look.a, look.to, dt, .4); e('hy', lk != null ? clamp(-lk, -.55, .55) : clamp(look.a - st.r * .15, -.5, .5), .16); e('hp', clamp(lookPitch, -.3, .35), .16); hinge(N.headF, st.hy); N.headF.quaternion.multiply(_q.setFromAxisAngle(_v.set(1, 0, 0), st.hp));
      if (gearT !== st.gear) gearPose(gearT); hinge(N.noseArm, N.noseArm.userData.comp * wow * .3); if (wow > 0 && gearT > .9) { st.wheel = (st.wheel - V * dt) % 1e4; hinge(N.wheelL, st.wheel / .365); hinge(N.wheelR, st.wheel / .365); hinge(N.noseWheel, st.wheel / .200); }
      // engine: temperatures, flicker and petal law of miragefx.js
      const a = st.ab, th = clamp(thr, 0, 1), flick = .9 + .1 * Math.sin(st.t * 106), lit = a + (1 - a) * (.1 + .14 * th); e('heat', .12 + .3 * th + .6 * a, .6); hot.uHeat.value = st.heat; hot.uAb.value = a; hot.uT.value = flU.uT.value = st.t;
      // petals as on the first model: open at idle, closing steadily to full dry thrust, wide open with the afterburner; they are shorter here, so they turn further for the same travel of the lip
      e('pet', (1 - a) * (.11 - .41 * th) + a * .25, .35); for (const p of petals) hinge(p, st.pet); flU.uI.value = lit * (.85 + .15 * Math.sin(st.t * 82)); plU[0].uI.value = a * flick; plU[1].uI.value = lit * flick; plume[0].visible = a > .004;
      if (camPos) lod.update(camPos.distanceTo(_v.setFromMatrixPosition(group.matrixWorld)) * zoom);
      const L = lights ? 1 : 0, on = { navL: L, navR: L, navT: L, beacon: L * (st.t % 1.2 < .12 ? 1 : 0), landLight: gearT > .98 ? L : 0 }; for (const k in glow) glow[k].uniforms.uOn.value = on[k] ?? 0;
    },
    selfShadow(r, camera) { self.render(r, camera, group, sph); }, setVariant, sound: null,
    dispose() { M.dispose(); self.dispose(); for (const t of Object.values(tex)) t.dispose(); det.dispose(); dials.dispose(); group.traverse((o) => o.geometry?.dispose()); api.sound.stop(); },
  };
  { const G = extras.ground, a = G.nose, b = G.main, cg = extras.cg, p = Math.atan2(b[0] - a[0], b[1] - a[1]); api.groundPitch = p; api.wheels = -((b[0] - cg[1]) * Math.cos(p) - (b[1] - cg[2]) * Math.sin(p)); }
  // the synthesized Atar of the game (miragefx.js); from outside it fades with the distance
  const js = new JetSound(), up = js.update.bind(js); js.update = (o = {}) => { const inside = !!(o.inside ?? o.cockpit), t = o.thr ?? 0; up({ dt: o.dt ?? 1 / 60, thr: o.rpm === 0 ? 0 : t, ab: o.ab ?? t > .95, V: o.V ?? 0, cockpit: inside, paused: !!o.paused }); if (js.ctx && js.on && !inside && !js.muted && !o.paused) js.master.gain.setTargetAtTime(.55 / (1 + (o.dist ?? 0) / 45), js.ctx.currentTime, .1); }; api.sound = js;
  gearPose(0); root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; }); return api;
}
