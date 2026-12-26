// Shared stage for the map and every lab (look-lock): renderer, grade (tone mapping, exposure, contrast, saturation),
// lens, sun, sky, haze and the baked terrain light texture (cast shadow + sky occlusion). app.js is the only user; labs
// are app.js restricted to a box (?lab=), so lab and map always look the same. A look is a plain JSON object (LOOK);
// ?preset=<name or json> loads one, ?tweak shows sliders and a "copy preset" button.
import * as THREE from 'three';
import { U, SKY_VERT, SKY_FRAG, CUMULUS } from './shaders.js?v=c1227d';
import { cirrusTexture } from './clouds.js?v=c1227d';

const sRGB = (c) => c.map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });

// ---------- looks ----------
const _SQ = new URLSearchParams(location.search);
const LENS_FOV = +_SQ.get('fov') || 0, LENS_LOCK = _SQ.get('lens') === 'lock';
const SYNC_BAKE = _SQ.has('syncbake'), BAKE_ROWS = +(_SQ.get('bakerows') || 160);   // ~0.33 M px of light march per frame
export const LOOK_DEFAULT = {
  name: 'A_clear_noon',   // clear late-morning summer light: raking enough to model the faces
  op: 'neutral', exposure: 1.15, contrast: 0.3, saturation: 1.0, fov: 34,
  hour: 11.6, sunAz: null, sunEl: null, sunI: 1.6, ambI: 0.6,
  zenith: [60, 115, 200], horizon: [165, 195, 230], haze: 1.0, hazeStart: 800,
  grassDensity: 0.75, grassTint: [1, 1, 1], rockTint: [1, 1, 1], snowLine: 3000,   // early-September seasonal snow line (north side ~2850, terrain.js)
};
// three variants for Alain to pick from (sheet_<name>.jpg)
export const LOOKS = {
  A_clear_noon: { ...LOOK_DEFAULT },
  B_warm_afternoon: { ...LOOK_DEFAULT, name: 'B_warm_afternoon', op: 'agx', exposure: 1.3, contrast: 0.3, saturation: 1.35, hour: 16.6,
    sunI: 1.7, zenith: [55, 105, 190], horizon: [175, 195, 220], haze: 1.3, hazeStart: 600, grassTint: [1.04, 1.0, 0.92], rockTint: [1.06, 1.0, 0.94] },
  C_crisp_morning: { ...LOOK_DEFAULT, name: 'C_crisp_morning', op: 'aces', exposure: 1.35, contrast: 0.12, saturation: 1.05, hour: 9.5,
    zenith: [48, 100, 195], horizon: [160, 192, 232], haze: 0.7, hazeStart: 1200, grassTint: [0.92, 1.02, 1.0], rockTint: [0.96, 0.98, 1.04], snowLine: 2850 },
};
export function parseLook(q) {
  if (!q) return { ...LOOK_DEFAULT };
  if (LOOKS[q]) return { ...LOOKS[q] };
  try { return { ...LOOK_DEFAULT, ...JSON.parse(q) }; } catch (e) { console.warn('preset', e); return { ...LOOK_DEFAULT }; }
}

// ---------- sun ----------
const DOY = 253;   // early September
function sunAt(hour) {
  const lat = 46.62 * Math.PI / 180, dec = 23.44 * Math.PI / 180 * Math.sin(2 * Math.PI * (284 + DOY) / 365);
  const H = (hour - 2 + 8.0 / 15 - 12) * 15 * Math.PI / 180;
  const el = Math.asin(Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(lat) - Math.tan(dec) * Math.cos(lat)) + Math.PI;
  return { az, el };
}
export const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerpC = (a, b, t) => new THREE.Color().copy(a).lerp(b, t);

// ---------- baked light texture: shadow (R) + sky occlusion (G), two cascades over the shadow heightmaps ----------
const LIGHT_FRAG = /* glsl */`
uniform sampler2D hC, hF;            // coarse (64 km) and fine (8 km) heightmaps, world y in R
uniform vec4 rC, rF, rOut;           // (centre x, centre z, size, texels)
uniform vec3 uSunDir;
varying vec2 vUv;
vec2 toUV(vec2 xz, vec4 r) { return vec2((xz.x - r.x) / r.z + 0.5, 0.5 - (xz.y - r.y) / r.z); }
float hAt(vec2 xz) {
  vec2 f = toUV(xz, rF);
  // [perf] textureLod (the heightmaps have no mips): with implicit-gradient fetches inside the march loops the D3D compiler
  // fetched both heightmaps at every step (X3595, GPU findings G1)
  if (f.x > 0.002 && f.y > 0.002 && f.x < 0.998 && f.y < 0.998) return textureLod(hF, f, 0.0).r;
  return textureLod(hC, toUV(xz, rC), 0.0).r;
}
void main() {
  vec2 xz = vec2(rOut.x + (vUv.x - 0.5) * rOut.z, rOut.y - (vUv.y - 0.5) * rOut.z);
  float texel = rOut.z / rOut.w;
  float h = hAt(xz);
  if (h < -1000.0) { gl_FragColor = vec4(1.0, 1.0, 0.0, 1.0); return; }
  // local slope from the heightmap: steep cells need slack, the bilinear surface sits off the real one there
  float gx = hAt(xz + vec2(texel, 0.0)) - hAt(xz - vec2(texel, 0.0)), gz = hAt(xz + vec2(0.0, texel)) - hAt(xz - vec2(0.0, texel));
  float grad = length(vec2(gx, gz)) / (2.0 * texel);
  float y0 = h + 1.5 + texel * 0.5 * min(grad, 4.0);
  float sh = 1.0;
  if (uSunDir.y < -0.05) sh = 0.0;
  else {
    vec3 L = normalize(uSunDir);
    float t = texel * 1.5;
    for (int i = 0; i < 56; i++) {
      vec3 q = vec3(xz.x, y0, xz.y) + L * t;
      if (q.y > 4900.0) break;
      float hq = hAt(q.xz);
      // penumbra ~ the sun's 0.5 deg disc plus heightmap slack: k = 7 gave 500 m soft wedges from 4 km ridges (fields200)
      sh = min(sh, 28.0 * (q.y - hq) / (t + 40.0 * texel) + 0.5);
      if (sh < 0.0) break;
      t *= 1.13;
    }
    sh = smoothstep(0.0, 1.0, sh);
  }
  // sky occlusion: horizon elevation in 8 directions at 3 radii
  float occ = 0.0;
  for (int i = 0; i < 24; i++) {
    float ring = floor(float(i) / 8.0), a = mod(float(i), 8.0) * 0.7854 + ring * 0.26, r = 40.0 * pow(3.2, ring);
    float hh = hAt(xz + vec2(cos(a), sin(a)) * r);
    float tn = max(hh - h, 0.0) / r;
    occ += tn / sqrt(1.0 + tn * tn);
  }
  float ao = 1.0 - 0.8 * occ / 24.0;
  // B, A: building shadow and contact darkening, stamped in after the bake (stampBldg), 1 = none
  gl_FragColor = vec4(sh, ao, 1.0, 1.0);
}`;

// ---- object shadows: trees and buildings projected along the sun onto the ground, into a 2 km / 1 m texture ----
// R = cast shadow (min-blended), G = contact darkening. Read by terrainLight() (shaders.js) for every ground material.
const OBJ_RECT = 'uniform vec4 uRect; vec4 toClip(vec2 xz) { return vec4((xz.x - uRect.x) / uRect.z * 2.0, -(xz.y - uRect.y) / uRect.z * 2.0, 0.0, 1.0); }';
const TREE_VERT = /* glsl */`
${OBJ_RECT}
uniform vec3 uSunDir;
attribute vec4 iTree;            // x, z, height, crown radius
varying vec2 vQ, vP; varying float vLen, vR, vB;
void main() {
  vec2 s = -uSunDir.xz / max(uSunDir.y, 0.12);          // ground offset per metre of height, away from the sun
  float h = iTree.z, r = max(iTree.w, 0.8);
  vec2 A = iTree.xy + s * h * 0.25, B = iTree.xy + s * h * 0.95;   // crown from ~25 % to the top
  vec2 ax = length(B - A) > 1e-3 ? normalize(B - A) : vec2(1.0, 0.0), ay = vec2(-ax.y, ax.x);
  float L = length(B - A);
  // quad around the base and the capsule: local coords (along, across) in metres from the base
  float a0 = -r * 1.2, a1 = dot(B - iTree.xy, ax) + r * 1.15;
  vQ = vec2(mix(a0, a1, position.x * 0.5 + 0.5), position.y * r * 1.2);
  vLen = L; vR = r; vB = dot(A - iTree.xy, ax);
  vP = mod(iTree.xy, 512.0) + ax * vQ.x + ay * vQ.y;
  gl_Position = toClip(iTree.xy + ax * vQ.x + ay * vQ.y);
}`;
// the shadow of a crown is ragged and lets some light through: noise on its outline and flecks inside (baked, so free per frame)
const TREE_FRAG = /* glsl */`
varying vec2 vQ, vP; varying float vLen, vR, vB;
float th(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float tn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(th(i), th(i + vec2(1, 0)), f.x), mix(th(i + vec2(0, 1)), th(i + vec2(1, 1)), f.x), f.y); }
void main() {
  float t = clamp((vQ.x - vB) / max(vLen, 1e-3), 0.0, 1.0);
  float rr = vR * mix(1.0, 0.45, t);                      // crowns taper toward the top
  float d = length(vec2(vQ.x - (vB + t * vLen), vQ.y));
  float n1 = tn(vP / (0.5 * vR + 0.3)), n2 = tn(vP * 1.15 + 7.0);
  d += (0.62 * n1 + 0.38 * n2 - 0.42) * vR * 0.8;
  float sh = 1.0 - 0.82 * (1.0 - smoothstep(rr * 0.78, rr * 1.0, d)) * (1.0 - 0.5 * smoothstep(0.6, 0.82, n2) * smoothstep(0.35, 0.6, n1));
  float ao = 1.0 - 0.45 * exp(-dot(vQ, vQ) / (vR * vR * 0.6));     // darker ring at the trunk
  gl_FragColor = vec4(sh, ao, 1.0, 1.0);
}`;
const BLDG_VERT = /* glsl */`
${OBJ_RECT}
uniform vec3 uSunDir; uniform sampler2D hF; uniform vec4 rF;
attribute vec4 aB;               // buildings2: x = the building's ground height (exact; the heightmap read is the fallback)
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec2 f = vec2((wp.x - rF.x) / rF.z + 0.5, 0.5 - (wp.z - rF.y) / rF.z);
  float g = abs(aB.x) > 1.0 ? aB.x : texture2D(hF, f).r;
  float hh = g < -1000.0 ? 0.0 : clamp(wp.y - g, 0.0, 70.0);       // heightmap holes / bad samples: no shadow, not a 4 km streak
  vec2 xz = wp.xz - uSunDir.xz / max(uSunDir.y, 0.12) * hh;
  gl_Position = toClip(xz);
}`;
const BLDG_FRAG = 'void main() { gl_FragColor = vec4(0.1, 0.75, 1.0, 1.0); }';
// second pass: each building's own footprint (unprojected) cleared back to lit, max-blended, so roofs do not receive
// the ground shadow of their own building (pixelated roofs in the buildings agent's top-down shot)
// roof vertices are pulled in by the eave overhang (along the roof's downslope), so the ground under the deep chalet
// eaves keeps the overhang's shadow and contact darkening; only the walls' own footprint is cleared
const FOOT_VERT = /* glsl */`
${OBJ_RECT}
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0); vec3 nw = normalize(mat3(modelMatrix) * normal);
  vec2 h = nw.xz; float l = length(h);
  vec2 xz = wp.xz - (nw.y > 0.2 && l > 0.05 ? h / l * 1.3 : vec2(0.0));
  gl_Position = toClip(xz);
}`;
// contact darkening at the wall base: each wall drawn as a skirt lying on the ground, 0 m (dark) at the base to ~2.2 m
// out (none), written into G (sky occlusion) only; the footprint pass then clears the inside
const SKIRT_VERT = /* glsl */`
${OBJ_RECT}
uniform sampler2D hF; uniform vec4 rF; uniform float uSkirtW;
attribute vec4 aB;
varying float vT;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0); vec3 nw = normalize(mat3(modelMatrix) * normal);
  vec2 f = vec2((wp.x - rF.x) / rF.z + 0.5, 0.5 - (wp.z - rF.y) / rF.z);
  float g = abs(aB.x) > 1.0 ? aB.x : texture2D(hF, f).r;
  float t = clamp((wp.y - g) / 3.0, 0.0, 1.0);
  vT = abs(nw.y) > 0.3 ? 1.0 : t;            // roofs: no skirt
  vec2 h = nw.xz; float l = max(length(h), 1e-3);
  gl_Position = toClip(wp.xz + h / l * uSkirtW * vT);
}`;
const SKIRT_FRAG = 'varying float vT; void main() { gl_FragColor = vec4(1.0, mix(0.45, 1.0, smoothstep(0.0, 1.0, vT)), 1.0, 1.0); }';
const FOOT_FRAG = 'void main() { gl_FragColor = vec4(1.0); }';
// the same three passes stamped into the fine light cascade (8 km, 4 m texels) after each bake: B = building shadow,
// A = contact darkening (wider, 6 m skirt: one texel), so villages 1-4 km away stand on their own shadows
const STAMP_BLDG_FRAG = 'void main() { gl_FragColor = vec4(1.0, 1.0, 0.1, 1.0); }';
const STAMP_SKIRT_FRAG = 'varying float vT; void main() { gl_FragColor = vec4(1.0, 1.0, 1.0, mix(0.5, 1.0, smoothstep(0.0, 1.0, vT))); }';
const STAMP_FOOT_FRAG = 'void main() { gl_FragColor = vec4(0.0, 0.0, 1.0, 1.0); }';

export class Stage {
  constructor(canvas, Q) {
    this.Q = Q;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); if (_SQ.get('shadererr') !== '1') r.debug.checkShaderErrors = false;   // asking for the log makes the browser wait for the compiler
    r.setPixelRatio(Math.min(devicePixelRatio, +(Q.get('dpr') || 1.25)));
    r.setSize(innerWidth, innerHeight);
    r.toneMapping = THREE.CustomToneMapping;
    r.setOpaqueSort((a, b) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || a.z - b.z || a.id - b.id);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, innerWidth / innerHeight, 5, 400000);
    if (!CUMULUS) U.uCirrus.value = cirrusTexture(r);
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({ uniforms: U, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.DoubleSide, depthWrite: false }));
    // sky drawn last among the opaques (perf agent): it sits at the far plane (gl_Position.xyww, depth test LEQUAL), so only
    // the pixels nothing else covers are shaded (drawn first it shaded the whole screen). ?skyfirst=1 = old order
    sky.name = 'sky'; sky.frustumCulled = false; sky.renderOrder = Q.get('skyfirst') === '1' ? -1 : 1e6; this.scene.add(sky);
    addEventListener('resize', () => { this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix(); r.setSize(innerWidth, innerHeight); });
    // heightmaps (coarse 64 km @ 31 m, fine 8 km @ 4 m) and light textures (coarse 1024, fine 2048)
    // [perf-mem] every reader takes .r only (world y): one half-float channel, 8 MB instead of 32 MB per 2048^2 target. ?hmr=0 = RGBA
    const hmOpt = { type: THREE.HalfFloatType, format: _SQ.get('hmr') === '0' ? THREE.RGBAFormat : THREE.RedFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true };
    this.cas = [
      { size: 64000, hm: new THREE.WebGLRenderTarget(2048, 2048, hmOpt), lt: new THREE.WebGLRenderTarget(1024, 1024, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }), ltB: new THREE.WebGLRenderTarget(1024, 1024, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }), lres: 1024, c: new THREE.Vector3(1e9, 0, 0), move: 6000, ahead: 0 },
      { size: 8000, hm: new THREE.WebGLRenderTarget(2048, 2048, hmOpt), lt: new THREE.WebGLRenderTarget(2048, 2048, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }), ltB: new THREE.WebGLRenderTarget(2048, 2048, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }), lres: 2048, c: new THREE.Vector3(1e9, 0, 0), move: 1200, ahead: 0 },
    ];
    this.hmCam = new THREE.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, 1, 20000);
    this.hmScene = new THREE.Scene();
    U.uHMap.value = this.cas[0].hm.texture;               // forest.js treeShadow still reads the coarse heightmap
    U.uLightC.value = this.cas[0].lt.texture; U.uLightF.value = this.cas[1].lt.texture;
    this.lightMat = new THREE.ShaderMaterial({
      uniforms: { hC: { value: this.cas[0].hm.texture }, hF: { value: this.cas[1].hm.texture }, rC: { value: new THREE.Vector4() }, rF: { value: new THREE.Vector4() }, rOut: { value: new THREE.Vector4() }, uSunDir: U.uSunDir },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: LIGHT_FRAG, depthTest: false, depthWrite: false,
    });
    this.lightQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.lightMat); this.lightQuad.frustumCulled = false;
    this.lightScene = new THREE.Scene(); this.lightScene.add(this.lightQuad);
    this.hmVersion = -1; this.hmT = 0; this.sunKey = ''; this.lightDirty = true;
    // object shadow texture: 2 km at ~1 m, centred on the camera (centring ahead re-baked on every turn: playtest lag)
    const objRT = () => new THREE.WebGLRenderTarget(2048, 2048, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    this.obj = { size: 2000, res: 2048, rt: objRT(), c: new THREE.Vector3(1e9, 0, 0), move: 350, ver: '', t: 0, dirty: true, on: _SQ.get('objsh') !== '0', S: U.uObjS, R: U.uObjR, skirt: 2.2, name: 'obj' };
    // near level (ground agent): 640 m at 0.31 m around the camera, so house and tree shadows are crisp at street level
    // (the 1 m level blurred a 10 m house shadow into a blob); re-rendered every 120 m of camera travel
    this.objN = { size: 640, res: 2048, rt: objRT(), c: new THREE.Vector3(1e9, 0, 0), move: 120, ver: '', t: 0, dirty: true, on: this.obj.on && _SQ.get('objn') !== '0', S: U.uObjNS, R: U.uObjNR, skirt: 1.6, name: 'objN' };
    U.uObjS.value = this.obj.rt.texture; U.uObjNS.value = this.objN.rt.texture;
    const rect = { value: new THREE.Vector4() }; this.obj.rect = rect;
    const minBlend = { blending: THREE.CustomBlending, blendEquation: THREE.MinEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false, side: THREE.DoubleSide };
    this.treeMat = new THREE.ShaderMaterial({ uniforms: { uRect: rect, uSunDir: U.uSunDir }, vertexShader: TREE_VERT, fragmentShader: TREE_FRAG, ...minBlend });
    this.footMat = new THREE.ShaderMaterial({ uniforms: { uRect: rect }, vertexShader: FOOT_VERT, fragmentShader: FOOT_FRAG, ...minBlend, blendEquation: THREE.MaxEquation });
    const hfU = () => ({ hF: { value: this.cas[1].hm.texture }, rF: { value: new THREE.Vector4() } });
    this.skirtMat = new THREE.ShaderMaterial({ uniforms: { uRect: rect, uSkirtW: { value: 2.2 }, ...hfU() }, vertexShader: SKIRT_VERT, fragmentShader: SKIRT_FRAG, ...minBlend });
    this.bldgMat = new THREE.ShaderMaterial({ uniforms: { uRect: rect, uSunDir: U.uSunDir, ...hfU() }, vertexShader: BLDG_VERT, fragmentShader: BLDG_FRAG, ...minBlend });
    this.stBldgMat = new THREE.ShaderMaterial({ uniforms: { uRect: rect, uSunDir: U.uSunDir, ...hfU() }, vertexShader: BLDG_VERT, fragmentShader: STAMP_BLDG_FRAG, ...minBlend });
    this.stSkirtMat = new THREE.ShaderMaterial({ uniforms: { uRect: rect, uSkirtW: { value: 6.0 }, ...hfU() }, vertexShader: SKIRT_VERT, fragmentShader: STAMP_SKIRT_FRAG, ...minBlend });
    this.stFootMat = new THREE.ShaderMaterial({ uniforms: { uRect: rect }, vertexShader: FOOT_VERT, fragmentShader: STAMP_FOOT_FRAG, ...minBlend, blendEquation: THREE.MaxEquation });
    this.stampVer = ''; this.stampT = 0;
    this.objScene = new THREE.Scene();
    const quad = new THREE.InstancedBufferGeometry(); quad.index = new THREE.PlaneGeometry(2, 2).index; quad.setAttribute('position', new THREE.PlaneGeometry(2, 2).getAttribute('position'));
    this.treeGeo = quad; this.treeMesh = new THREE.Mesh(quad, this.treeMat); this.treeMesh.frustumCulled = false;
    this.look = parseLook(Q.get('preset'));
    this.applyLook();
  }

  // ---- look ----
  applyLook(patch) {
    if (patch) Object.assign(this.look, patch);
    const L = this.look, r = this.renderer;
    r.toneMappingExposure = L.exposure;
    U.uGrade.value.set(L.contrast, L.saturation - 1, { neutral: 0, agx: 1, aces: 2 }[L.op] ?? 0, 1);
    U.uHaze.value = L.haze; U.uHazeStart.value = L.hazeStart; U.uSnowLine.value = L.snowLine;
    U.uGrassTint.value.set(...L.grassTint); U.uRockTint.value.set(...L.rockTint);
    U.uLookGrass.value = L.grassDensity;
    this.setSun(L.hour);
  }
  setSun(hour) {
    const L = this.look; L.hour = hour;
    let { az, el } = sunAt(hour);
    if (L.sunAz != null) az = L.sunAz * Math.PI / 180;
    if (L.sunEl != null) el = L.sunEl * Math.PI / 180;
    const d = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    U.uSunDir.value.copy(d);
    const e = d.y, day = sstep(-0.02, 0.3, e), gold = sstep(0.01, 0.55, e);
    U.uSunCol.value.copy(lerpC(new THREE.Color(1.0, 0.36, 0.10), new THREE.Color(1.0, 0.94, 0.86), gold).multiplyScalar(L.sunI * sstep(-0.035, 0.04, e)));
    const zen = new THREE.Color(...sRGB(L.zenith)), hor = new THREE.Color(...sRGB(L.horizon));
    U.uZenith.value.copy(lerpC(new THREE.Color(0.012, 0.018, 0.04), lerpC(new THREE.Color(0.09, 0.17, 0.38), zen, gold), day));
    U.uHorizon.value.copy(lerpC(new THREE.Color(0.03, 0.035, 0.06), lerpC(new THREE.Color(0.62, 0.56, 0.58), hor, gold), day));
    U.uAmbient.value.copy(lerpC(new THREE.Color(0.02, 0.025, 0.04), lerpC(new THREE.Color(0.30, 0.30, 0.40), new THREE.Color(0.40, 0.46, 0.58), gold), day).multiplyScalar(L.ambI));
    this.lightDirty = true;
  }

  // ---- per frame: lens, heightmaps, light texture ----
  update(terrain, heightMat, now, agl) {
    const cam = this.camera, L = this.look;
    { // [light] cloud layer: wind drift from the shader time (fixed per shot in micro scenes), sun projection to the base
      const t = U.uTime.value, sd = U.uSunDir.value, sy = Math.max(sd.y, 0.12);
      const o = window.__cloudOff || [0, 0]; U.uCloud.value.set(t * 7.0 + o[0], t * 3.0 + o[1], sd.x / sy, sd.z / sy);
    }
    // ?fov=NN fixes the lens (matched-camera overlays from photo EXIF); ?lens=lock keeps the preset lens near the ground
    if (LENS_FOV) cam.fov = LENS_FOV;
    else cam.fov = LENS_LOCK ? L.fov : L.fov + (50 - L.fov) * (1 - sstep(15, 60, agl));
    let hmDirty = false;
    const dir = new THREE.Vector3(); cam.getWorldDirection(dir); dir.y = 0; if (dir.lengthSq() > 1e-6) dir.normalize();
    for (const c of this.cas) {
      const moved = Math.hypot(cam.position.x + dir.x * c.ahead - c.c.x, cam.position.z + dir.z * c.ahead - c.c.z) > c.move;
      if (moved) { c.want = [cam.position.x + dir.x * c.ahead, cam.position.z + dir.z * c.ahead]; c.dirty = true; }
    }
    // re-bake triggers are position / data based only, never view direction: the near terrain (distance-only LOD within
    // 1.5 km, the same whichever way the camera looks) changed, or anything changed and 15 s passed (far relief arriving)
    let nk = 0;
    for (const arr of [terrain.drawn, terrain.hmCover]) for (const m of arr) { const n = m.userData.node, b = n.box;
      const dx = Math.max(b.min.x - cam.position.x, 0, cam.position.x - b.max.x), dz = Math.max(b.min.z - cam.position.z, 0, cam.position.z - b.max.z);
      if (dx * dx + dz * dz < 2.25e6) nk += n.z * 7919 + n.x * 31 + n.y; }
    const every = window.terrain && terrain.vel && terrain.vel.length() > 60 ? 9000 : 3000;   // fast flight: the shadows of tiles that change level can wait
    if (nk !== this.nearKey && now - this.hmT > every) { this.nearKey = nk; this.hmVersion = terrain.version; for (const c of this.cas) c.dirty = true; }
    else if (terrain.version !== this.hmVersion && now - this.hmT > 15000) { this.hmVersion = terrain.version; for (const c of this.cas) c.dirty = true; }
    // yaw rate: no new bake or object pass starts while the camera turns faster than ~20 deg/s
    const fd = new THREE.Vector3(); cam.getWorldDirection(fd);
    if (this._fd) { const a = Math.acos(Math.min(1, Math.max(-1, fd.dot(this._fd)))) * 57.3, dtt = Math.max(now - (this._ft || now), 1) / 1000; this.turnRate = a / dtt; }
    this._fd = fd; this._ft = now;
    const turning = (this.turnRate || 0) > 20 || !!window.sched?.turning;
    if (turning) this.turnUntil = now + 400; const quiet = !turning && now > (this.turnUntil || 0);   // 0.4 s after a turn
    // Light baking is time-sliced (playtest: hitches while flying): heightmaps are re-rendered only between bakes, then
    // both light textures are rebuilt a strip per frame into back buffers and swapped when complete. The very first
    // bake (and ?syncbake) runs in one go.
    if (!this.job && (this.cas.some((c) => c.dirty) || this.lightDirty) && (quiet || U.uLightRC.value.w < 0.5)) {
      const first = U.uLightRC.value.w < 0.5 || SYNC_BAKE; let left = 0;
      // one heightmap per frame, the bake starts in the frame after the last one (they used to land in one frame: a hitch)
      for (const c of this.cas) if (c.dirty) { if (left && !first) { left++; continue; } left++; if (c.want) c.c.set(c.want[0], 0, c.want[1]); this.renderHM(c, terrain, heightMat); c.dirty = false; hmDirty = true; this.hmT = now; this.tags?.push('hm' + c.size / 1000); }
      if (!left || first) {
      const sync = U.uLightRC.value.w < 0.5 || SYNC_BAKE;
      this.job = { ci: 0, row: 0, sun: this.lightDirty };
      this.lightDirty = false;
      if (sync) while (this.job) this.bakeSlice(1e9);
      }
    }
    if (this.job && quiet) { this.tags?.push(`bake${this.job.ci}:${this.job.row}`); this.bakeSlice(BAKE_ROWS); }   // a running bake pauses while turning
    // objects: never in the frame of a heightmap or bake strip, one of the two maps per frame
    this.objForce ||= hmDirty; if ((quiet && !hmDirty && !this.job) || !this.obj.c || this.obj.c.x > 1e8 || U.uLightRC.value.w < 0.5) { this.updateObj(cam, dir, now, this.objForce); }
    if (this.objMore && !this.obj.dirty && !this.objN.dirty) { this.objMore = false; this.objForce = true; this.stampVer = null; }   // houses left out for the upload limit
    // building chunks arrived since the last stamp: stamp them into the live fine cascade (min blend: additive, no re-bake)
    if (quiet && !this.job && U.uLightRF.value.w > 0.5 && now - this.stampT > 4000 && this.bldgVer() !== this.stampVer) { this.stampBldg(this.cas[1], this.cas[1].lt); this.tags?.push('stamp'); }
  }
  bldgVer() { const b = window.buildings; return b?.group ? `${b.count}/${b.group.children.length}` : ''; }
  // draw the buildings group once per material into the current target (top-down, vertices placed by the materials)
  drawGroup(group, mats) {
    const r = this.renderer, parent = group.parent; this.objScene.add(group);
    const fc = []; let sent = 0; this.up ||= new WeakSet();
    // a mesh drawn here for the first time sends its buffers to the GPU: at most ~1.5 MB per pass, the rest follows in the next ones
    group.traverse((m) => { if (!m.isMesh) return; fc.push([m, m.frustumCulled, m.visible]); m.frustumCulled = false; const g = m.geometry; if (!m.visible || this.up.has(g)) return;
      let n = g.index?.array?.byteLength || 0; for (const k in g.attributes) n += g.attributes[k].array?.byteLength || 0;
      if (sent && sent + n > 1.5e6 && U.uLightRC.value.w >= 0.5) { m.visible = false; this.objMore = true; } else { sent += n; this.up.add(g); } });
    for (const m of mats) { this.objScene.overrideMaterial = m; r.render(this.objScene, this.hmCam); }
    fc.forEach(([m, v, w]) => { m.frustumCulled = v; m.visible = w; });
    this.objScene.remove(group); if (parent) parent.add(group); this.objScene.overrideMaterial = null;
  }
  // buildings -> B (shadow) and A (contact darkening) of a fine light cascade target, min-blended over what is there
  stampBldg(c, rt) {
    const b = window.buildings; this.stampT = performance.now(); this.stampVer = this.bldgVer();
    if (!this.obj.on || !b?.group?.children.length) return;
    const r = this.renderer, R = this.obj.rect.value, keep = R.clone(), F = this.cas[1];
    R.set(c.c.x, c.c.z, c.size, 1);
    for (const m of [this.stBldgMat, this.stSkirtMat]) m.uniforms.rF.value.set(F.c.x, F.c.z, F.size, 1);
    const ac = r.autoClear; r.autoClear = false; r.setRenderTarget(rt);
    this.drawGroup(b.group, [this.stBldgMat, this.stSkirtMat, this.stFootMat]);
    r.setRenderTarget(null); r.autoClear = ac; R.copy(keep);
  }
  // one strip of the current bake; rows are 1024- or 2048-px wide
  bakeSlice(rows) {
    const r = this.renderer, [C, F] = this.cas, u = this.lightMat.uniforms, j = this.job, c = this.cas[j.ci];
    u.rC.value.set(C.c.x, C.c.z, C.size, 2048); u.rF.value.set(F.c.x, F.c.z, F.size, 2048);
    u.rOut.value.set(c.c.x, c.c.z, c.size, c.lres);
    const n = Math.min(rows, c.lres - j.row);
    // scissor on the render target itself: renderer.setViewport/setScissor would also change the canvas viewport
    // (that zoomed the main view into a corner)
    c.ltB.scissor.set(0, j.row, c.lres, n); c.ltB.scissorTest = true;
    r.setRenderTarget(c.ltB); r.render(this.lightScene, this.hmCam);
    c.ltB.scissorTest = false; r.setRenderTarget(null);
    j.row += n;
    if (j.row >= c.lres) {
      if (j.ci === 1) this.stampBldg(c, c.ltB);   // buildings into the fresh fine cascade before it goes live
      [c.lt, c.ltB] = [c.ltB, c.lt];
      if (j.ci === 0) { U.uLightC.value = c.lt.texture; U.uLightRC.value.set(c.c.x, c.c.z, c.size, 1); }
      else { U.uLightF.value = c.lt.texture; U.uLightRF.value.set(c.c.x, c.c.z, _SQ.get('cas') === 'c' ? 1e-3 : c.size, 1); }   // ?cas=c: coarse only (debug)
      j.ci++; j.row = 0;
      if (j.ci >= this.cas.length) this.job = null;
    }
  }
  renderHM(c, terrain, heightMat) {
    const r = this.renderer, cam = this.hmCam, S = c.size;
    cam.left = -S / 2; cam.right = S / 2; cam.top = S / 2; cam.bottom = -S / 2; cam.updateProjectionMatrix();
    cam.position.set(c.c.x, 10000, c.c.z); cam.up.set(0, 0, -1); cam.lookAt(c.c.x, 0, c.c.z); cam.updateMatrixWorld();
    if (c === this.cas[0]) U.uHMapMat.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const meshes = [...terrain.drawn, ...terrain.hmCover], parents = meshes.map((m) => m.parent);
    const pc = r.getClearColor(new THREE.Color()), pa = r.getClearAlpha();
    r.setRenderTarget(c.hm); r.setClearColor(new THREE.Color(-2000, 0, 0), 1); r.clear();
    const ac = r.autoClear; r.autoClear = false;
    // drawn tiles at true height; coarse out-of-frustum cover tiles lowered by their error (terrain.js heightMatLow)
    this.hmScene.overrideMaterial = heightMat;
    for (const m of terrain.drawn) { this.hmScene.add(m); m.visible = true; }
    r.render(this.hmScene, cam);
    for (const m of terrain.drawn) this.hmScene.remove(m);
    const low = this.heightMatLow || heightMat;
    this.hmScene.overrideMaterial = low;
    const byZ = new Map(); for (const m of terrain.hmCover) { const z = m.userData.node?.z ?? 10; byZ.has(z) ? byZ.get(z).push(m) : byZ.set(z, [m]); }   // one pass per level (one per tile before)
    for (const [z, list] of byZ) {
      for (const m of list) { this.hmScene.add(m); m.visible = true; }
      if (low.uniforms.uOff) { low.uniforms.uOff.value = this.coverDrop ? this.coverDrop(z) : 0; low.uniformsNeedUpdate = true; }
      r.render(this.hmScene, cam); for (const m of list) this.hmScene.remove(m);
    }
    r.autoClear = ac;
    r.setRenderTarget(null); r.setClearColor(pc, pa);
    meshes.forEach((m, i) => parents[i].add(m)); for (const m of terrain.hmCover) m.visible = false;
    U.uHMapRect.value.w = 1;
  }
  updateObj(cam, dir, now, force) {
    const f = window.forest, b = window.buildings;
    if (force) { this.obj.dirty = this.objN.dirty = true; this.objForce = false; }
    for (const O of [this.obj, this.objN]) {
      if (!O.on) { O.R.value.w = 0; continue; }
      const fx = cam.position.x, fz = cam.position.z;   // centred on the camera: position only, never view direction
      if (Math.hypot(fx - O.c.x, fz - O.c.z) > O.move) { O.c.set(fx, 0, fz); O.dirty = true; }
      // data arrival near the camera only (forest tiles within reach, building chunks), never view-driven counters
      let ready = 0; if (f?.tiles) for (const t of f.tiles.values()) if (t.state === 3 && Math.abs(t.cx - O.c.x) < O.size / 2 + 800 && Math.abs(t.cz - O.c.z) < O.size / 2 + 800) ready++;
      const ver = `${ready}/${b?.count ?? 0}/${b?.group?.children.length ?? 0}`;
      if (ver !== O.ver && now - O.t > 2000) { O.ver = ver; O.dirty = true; }
      if (!O.dirty) continue;
      O.dirty = false; O.t = now; this.tags?.push(O.name);
      this.renderObj(O, f, b);
      if (U.uLightRC.value.w >= 0.5) return;
    }
  }
  renderObj(O, f, b) {
    const r = this.renderer, S = O.size, x0 = O.c.x - S / 2, x1 = O.c.x + S / 2, z0 = O.c.z - S / 2, z1 = O.c.z + S / 2;
    this.obj.rect.value.set(O.c.x, O.c.z, S, 1);
    // trees from the forest layer's per-tile arrays (read only)
    const pts = [];
    if (f?.tiles) for (const t of f.tiles.values()) {
      if (t.state !== 3 || !t.d?.T || Math.abs(t.cx - O.c.x) > S / 2 + 800 || Math.abs(t.cz - O.c.z) > S / 2 + 800) continue;
      const T = t.d.T, n = t.d.n;
      for (let k = 0; k < n; k++) { const x = T.x[k], z = T.z[k]; if (x < x0 || x > x1 || z < z0 || z > z1 || (t.inB && t.inB[k])) continue; pts.push(x, z, Math.max(T.h[k], 1.5), T.r[k]); }
    }
    const nT = pts.length / 4;
    if (!this.treeAttr || this.treeAttr.count < nT) { this.treeAttr = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(4096, nT * 1.3 | 0) * 4), 4); this.treeGeo.setAttribute('iTree', this.treeAttr); }
    this.treeAttr.array.set(pts); this.treeAttr.needsUpdate = true; this.treeGeo.instanceCount = nT;
    const pc = r.getClearColor(new THREE.Color()), pa = r.getClearAlpha(), ac = r.autoClear;
    r.setRenderTarget(O.rt); r.setClearColor(_SQ.get('objdbg') ? 0x808080 : 0xffffff, 1); r.clear(); r.autoClear = false;
    this.objScene.overrideMaterial = null;
    if (nT) { this.objScene.add(this.treeMesh); r.render(this.objScene, this.hmCam); this.objScene.remove(this.treeMesh); }
    // buildings: their own meshes, vertices slid along the sun onto the ground (own ground height, aB.x)
    if (b?.group && b.group.children.length) {
      const F = this.cas[1]; this.bldgMat.uniforms.rF.value.set(F.c.x, F.c.z, F.size, 1);
      this.skirtMat.uniforms.rF.value.copy(this.bldgMat.uniforms.rF.value); this.skirtMat.uniforms.uSkirtW.value = O.skirt;
      this.drawGroup(b.group, [this.bldgMat, this.skirtMat, this.footMat]);
    }
    r.autoClear = ac; r.setRenderTarget(null); r.setClearColor(pc, pa);
    O.R.value.set(O.c.x, O.c.z, S, 1);
    O.nT = nT;
  }
  renderLight() {
    const r = this.renderer, [C, F] = this.cas, u = this.lightMat.uniforms;
    u.rC.value.set(C.c.x, C.c.z, C.size, 2048); u.rF.value.set(F.c.x, F.c.z, F.size, 2048);
    U.uLightRC.value.set(C.c.x, C.c.z, C.size, 1); U.uLightRF.value.set(F.c.x, F.c.z, _SQ.get('cas') === 'c' ? 1e-3 : F.size, 1);   // ?cas=c: coarse cascade only (debug)
    for (const c of this.cas) {
      u.rOut.value.set(c.c.x, c.c.z, c.size, c.lres);
      r.setRenderTarget(c.lt); r.render(this.lightScene, this.hmCam);
    }
    r.setRenderTarget(null);
  }

  // ---- tweak panel (?tweak) ----
  tweakPanel(onChange) {
    const L = this.look, box = document.createElement('div');
    box.style.cssText = 'position:fixed;top:8px;right:8px;z-index:50;width:290px;max-height:94vh;overflow:auto;background:rgba(20,22,26,.88);color:#eee;font:12px system-ui;padding:10px;border-radius:8px';
    const row = (label, el) => { const d = document.createElement('div'); d.style.cssText = 'display:flex;align-items:center;gap:6px;margin:3px 0'; const s = document.createElement('span'); s.textContent = label; s.style.cssText = 'width:96px;flex:none'; d.append(s, el); box.append(d); return d; };
    const num = (key, min, max, step, idx) => {
      const i = document.createElement('input'); i.type = 'range'; i.min = min; i.max = max; i.step = step; i.style.flex = '1';
      const v = document.createElement('span'); v.style.cssText = 'width:40px;text-align:right;font-family:monospace';
      const get = () => (idx == null ? L[key] : L[key][idx]) ?? (key === 'sunAz' ? 225 : key === 'sunEl' ? 40 : 0);
      i.value = get(); v.textContent = (+i.value).toFixed(2);
      i.oninput = () => { const x = +i.value; if (idx == null) L[key] = x; else L[key][idx] = x; v.textContent = x.toFixed(2); this.applyLook(); onChange?.(key); };
      row(idx == null ? key : `${key}.${'rgb'[idx]}`, i).append(v);
    };
    const sel = document.createElement('select'); for (const o of ['neutral', 'agx', 'aces']) sel.add(new Option(o, o)); sel.value = L.op;
    sel.onchange = () => { L.op = sel.value; this.applyLook(); }; row('tone map', sel);
    const pre = document.createElement('select'); for (const k in LOOKS) pre.add(new Option(k, k)); pre.value = LOOKS[L.name] ? L.name : '';
    pre.onchange = () => { Object.assign(L, JSON.parse(JSON.stringify(LOOKS[pre.value]))); this.applyLook(); box.remove(); this.tweakPanel(onChange); }; row('preset', pre);
    num('exposure', 0.3, 3, 0.01); num('contrast', 0, 0.6, 0.01); num('saturation', 0.5, 1.6, 0.01); num('fov', 20, 60, 1);
    num('hour', 5.5, 20.5, 0.05); num('sunAz', 0, 360, 1); num('sunEl', 2, 70, 0.5); num('sunI', 0.5, 3, 0.01); num('ambI', 0.1, 1.2, 0.01);
    for (let k = 0; k < 3; k++) num('zenith', 0, 255, 1, k); for (let k = 0; k < 3; k++) num('horizon', 0, 255, 1, k);
    num('haze', 0, 4, 0.05); num('hazeStart', 0, 8000, 50);
    num('grassDensity', 0, 2, 0.05); for (let k = 0; k < 3; k++) num('grassTint', 0.5, 1.5, 0.01, k);
    for (let k = 0; k < 3; k++) num('rockTint', 0.5, 1.5, 0.01, k); num('snowLine', 1500, 3800, 25);
    const sunReset = document.createElement('button'); sunReset.textContent = 'sun from hour'; sunReset.onclick = () => { L.sunAz = L.sunEl = null; this.applyLook(); };
    const copy = document.createElement('button'); copy.textContent = 'copy preset';
    const out = document.createElement('textarea'); out.style.cssText = 'width:100%;height:70px;font:10px monospace;margin-top:6px';
    copy.onclick = () => { out.value = JSON.stringify(L); navigator.clipboard?.writeText(out.value).catch(() => {}); out.select(); };
    const bar = document.createElement('div'); bar.style.cssText = 'display:flex;gap:6px;margin-top:6px'; bar.append(sunReset, copy); box.append(bar, out);
    document.body.append(box);
  }
}
