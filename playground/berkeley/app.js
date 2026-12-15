import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { GLTFLoader } from 'three/addons/GLTFLoader.js';
import { computeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';
import { MeshoptDecoder } from './vendor/meshopt_decoder.module.js';
import { unweldMeshes, unweldGeometry } from './unweld.js?v=1';
import { unstretchBaked, unstretchBakedAsync, unstretchManifest, fixModuleBakedCoords } from './bakedscale.js?v=2';
import { chunkTreeMeshes, chunkingOn, stats as chunkStats } from './treechunks.js?v=2';
// bounding-volume hierarchies make every walk/collision raycast take microseconds instead of scanning millions of triangles
THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;
function buildBVH(root) {
  root.traverse((o) => { if (o.isMesh && o.geometry && o.geometry.attributes.position && !o.geometry.boundsTree) o.geometry.computeBoundsTree(); });
}

const ASSET_BASE = './berkeley';
const params = new URLSearchParams(window.location.search);

const canvas = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// The sun's shadow map covers the whole campus and nothing in it moves, so it is drawn only when something changes
// (sun position, a model or layer appearing/disappearing, loads) instead of every frame: that halves the GPU work.
renderer.shadowMap.autoUpdate = false;
let shadowFrames = 2;
const markShadows = () => { shadowFrames = Math.max(shadowFrames, 2); };
THREE.DefaultLoadingManager.onProgress = () => markShadows();
THREE.DefaultLoadingManager.onLoad = () => markShadows();
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x9bc4e8, 0.00014);

const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.5, 6500);
camera.position.set(-145, 118, 128);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.maxPolarAngle = Math.PI * 0.495;
controls.minDistance = 4;
controls.maxDistance = 2400;
controls.target.set(-18, 52, -16);

// Physical California Sky Dome with drifting coastal clouds + Dawn-to-Night cycle
const skyUniforms = {
  uSunDir: { value: new THREE.Vector3(-0.5, 0.5, 0.5).normalize() },
  uZenith: { value: new THREE.Color(0x1852a8) },
  uHorizon: { value: new THREE.Color(0x98c6ee) },
  uGround: { value: new THREE.Color(0x465640) },
  uSunColor: { value: new THREE.Color(0xfff2d2) },
  uCloudTint: { value: new THREE.Color(0xffffff) },
  uTime: { value: 0.0 },
};
const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide,
  depthWrite: false,
  uniforms: skyUniforms,
  vertexShader: `
    varying vec3 vWorldDir;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldDir = normalize(position);
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `,
  fragmentShader: `
    uniform vec3 uSunDir;
    uniform vec3 uZenith;
    uniform vec3 uHorizon;
    uniform vec3 uGround;
    uniform vec3 uSunColor;
    uniform vec3 uCloudTint;
    uniform float uTime;
    varying vec3 vWorldDir;

    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                 mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
    }
    float fbm(vec2 p) {
      float v = 0.0, a = 0.5;
      for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.04; a *= 0.5; }
      return v;
    }

    void main() {
      vec3 d = normalize(vWorldDir);
      float h = d.y;
      vec3 col = h >= 0.0
        ? mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.54))
        : mix(uHorizon, uGround, pow(clamp(-h, 0.0, 1.0), 0.45));
      float sunDot = max(dot(d, normalize(uSunDir)), 0.0);
      col += uSunColor * (pow(sunDot, 10.0) * 0.22 + pow(sunDot, 220.0) * 0.88);
      if (h > 0.04) {
        vec2 cuv = d.xz / (h + 0.22) * 1.45 + vec2(uTime * 0.008, uTime * 0.003);
        float c = fbm(cuv);
        float cloudMask = smoothstep(0.56, 0.80, c) * smoothstep(0.04, 0.28, h);
        vec3 cCol = mix(uCloudTint * 0.86, uSunColor, pow(sunDot, 3.0) * 0.42);
        col = mix(col, cCol, cloudMask * 0.55);
      }
      gl_FragColor = vec4(col, 1.0);
    }
  `,
});
// The sky, and later the horizon (backdrop.js: terrain, city, the Bay, San Francisco and the bridges out to 44 km), are drawn in
// their own pass with their own near/far planes, just before the campus (the hook below), so the campus keeps its 6.5 km depth range.
const bdScene = new THREE.Scene();
const bdCamera = new THREE.PerspectiveCamera(46, 1, 40, 160000);
const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(4200, 32, 20), skyMat);
skyMesh.frustumCulled = false; skyMesh.renderOrder = -10;
bdScene.add(skyMesh);
let backdrop = null, bdInfo = { calls: 0, tris: 0 }, bdFov = 0, bdAsp = 0;
scene.background = null;   // the sky pass is the background
scene.onBeforeRender = (r, sc, cam) => {
  if (r.getScissorTest()) return;   // single-mesh GPU uploads (a 1x1 scissor) do not need a sky
  skyMesh.position.copy(cam.position);
  bdCamera.position.copy(cam.position); bdCamera.quaternion.copy(cam.quaternion);
  if (cam.fov !== bdFov || cam.aspect !== bdAsp) { bdCamera.fov = cam.fov; bdCamera.aspect = cam.aspect; bdCamera.updateProjectionMatrix(); bdFov = cam.fov; bdAsp = cam.aspect; }
  bdCamera.updateMatrixWorld(true);
  if (backdrop) backdrop.update(cam);
  r.autoClear = true;
  r.render(bdScene, bdCamera);      // clears colour and depth, then the sky and the horizon
  bdInfo = { calls: r.info.render.calls, tris: r.info.render.triangles };
  r.clearDepth();
  r.autoClear = false;              // the campus pass draws on top without clearing
};
scene.onAfterRender = (r) => { r.autoClear = true; };

const pmremGen = new THREE.PMREMGenerator(renderer);
pmremGen.compileEquirectangularShader();
const envScene = new THREE.Scene();
envScene.add(new THREE.Mesh(new THREE.SphereGeometry(100, 24, 16), skyMat));
let currentEnvRT = null;
function rebuildSkyEnvironment() {
  if (currentEnvRT) currentEnvRT.dispose();
  currentEnvRT = pmremGen.fromScene(envScene, 0.025);
  scene.environment = currentEnvRT.texture;
}
// The reflection environment is re-rendered from the sky (PMREM) when the time changes. Dragging the time slider fires
// dozens of changes a second, so once the map is running it is redone at most every 150 ms, from the frame loop.
let skyEnvLive = false, skyEnvDirty = false, skyEnvT = 0;
function requestSkyEnvironment() { if (skyEnvLive) skyEnvDirty = true; else rebuildSkyEnvironment(); }

const hemiLight = new THREE.HemisphereLight(0xa4c8f4, 0x464e3a, 0.44);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff4e0, 2.95);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.camera.near = 60;
sunLight.shadow.camera.far = 2600;
const sBound = 950;
sunLight.shadow.camera.left = -sBound;
sunLight.shadow.camera.right = sBound;
sunLight.shadow.camera.top = sBound;
sunLight.shadow.camera.bottom = -sBound;
sunLight.shadow.bias = -0.00035;
sunLight.shadow.normalBias = 0.028;
scene.add(sunLight);

const fillLight = new THREE.DirectionalLight(0x8bb6ea, 0.26);
fillLight.position.set(-400, 300, -500);
scene.add(fillLight);

const lampMaterials = [];
const glassMaterials = [];
const waterMaterials = [];

let sunHourNow = 15.75;
let landmarkTimeHook = () => {};
function updateSun(hourFloat) {
  sunHourNow = hourFloat;
  const isNight = hourFloat >= 18.75 || hourFloat <= 6.25;
  const duskFactor = Math.max(0, Math.min(1, (hourFloat - 16.5) / 2.5));
  const t = Math.max(0.02, Math.min(0.98, (hourFloat - 6.0) / 12.5));
  const elev = isNight ? 0.18 : (Math.sin(t * Math.PI) * 0.88 + 0.18);
  const az = (t - 0.5) * Math.PI * 1.18;
  const dist = 1150;
  const sx = -Math.sin(az) * Math.cos(elev) * dist;
  const sy = Math.sin(elev) * dist;
  const sz = Math.cos(az) * Math.cos(elev) * dist * 0.75;
  sunLight.position.set(sx, sy, sz);
  markShadows();
  skyUniforms.uSunDir.value.set(sx, sy, sz).normalize();

  if (isNight) {
    sunLight.color.setHex(0x6b88b8);
    sunLight.intensity = 0.42;
    hemiLight.color.setHex(0x283e66);
    hemiLight.groundColor.setHex(0x181d26);
    hemiLight.intensity = 0.45;
    skyUniforms.uZenith.value.setHex(0x060e20);
    skyUniforms.uHorizon.value.setHex(0x182a48);
    skyUniforms.uSunColor.value.setHex(0x7aa0d8);
    skyUniforms.uCloudTint.value.setHex(0x2a3d5e);
  } else {
    const warmth = Math.max(0, Math.abs(hourFloat - 12.5) / 5.5);
    sunLight.color.setHSL(0.092 - warmth * 0.042, 0.18 + warmth * 0.58, 0.97 - warmth * 0.14);
    sunLight.intensity = 3.05 - duskFactor * 1.15;
    hemiLight.color.setHSL(0.59 - duskFactor * 0.08, 0.55, 0.72 - duskFactor * 0.30);
    hemiLight.groundColor.setHex(0x464e3a);
    hemiLight.intensity = 0.46 - duskFactor * 0.14;
    skyUniforms.uHorizon.value.setHSL(0.58 - warmth * 0.45, 0.52 + warmth * 0.22, 0.78 - duskFactor * 0.28);
    skyUniforms.uZenith.value.setHSL(0.60, 0.76, 0.34 - duskFactor * 0.20);
    skyUniforms.uSunColor.value.setHSL(0.10 - warmth * 0.05, 0.85, 0.90 - duskFactor * 0.12);
    skyUniforms.uCloudTint.value.setHSL(0.08, warmth * 0.30, 0.98 - duskFactor * 0.25);
  }
  if (scene.fog) scene.fog.color.copy(skyUniforms.uHorizon.value);
  requestSkyEnvironment();

  const lampGlow = isNight ? 2.4 : (duskFactor * 1.8);
  lampMaterials.forEach((m) => { m.emissive.setHex(0xffc966); m.emissiveIntensity = 0.25 + lampGlow; });
  const winGlow = isNight ? 0.52 : (duskFactor * 0.24);
  glassMaterials.forEach((m) => { m.emissive.setHex(0xffcf82); m.emissiveIntensity = winGlow; });

  const h = Math.floor(hourFloat);
  const m = Math.round((hourFloat - h) * 60);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = ((h + 11) % 12) + 1;
  document.getElementById('sunLbl').textContent = `${h12}:${String(m).padStart(2, '0')} ${ampm}`;
  landmarkTimeHook(hourFloat);
}
updateSun(15.75);

const TEXTURED_MATERIALS = new Set([
  'beaux_arts_granite', 'campanile_granite', 'warm_limestone', 'cream_stucco', 'tan_stucco', 'sandstone',
  'berkeley_concrete', 'light_concrete', 'brutalist_concrete', 'dark_concrete', 'precast_warm', 'stadium_seating',
  'red_brick', 'warm_brick', 'brown_brick', 'redwood_shingle', 'wood_cedar', 'wood_dark',
  'terracotta_tile', 'terracotta_dark', 'slate_roof', 'flat_gravel_roof', 'flat_dark_roof', 'copper_patina',
  'glass_dark', 'glass_blue', 'glass_teal', 'glass_warm', 'glass_skylight',
  'plaza_paver', 'path_light', 'asphalt', 'grass_glade', 'stadium_turf', 'terrain_game_grass',
  'tree_trunk', 'bark_pale', 'bark_redwood',
  'foliage_oak', 'foliage_eucalyptus', 'foliage_redwood', 'foliage_london_plane', 'foliage_bright', 'foliage_autumn',
]);

const texLoader = new THREE.TextureLoader();
const pbrCache = new Map();
function loadTexPair(matName) {
  if (pbrCache.has(matName)) return pbrCache.get(matName);
  const loadOne = (url, isColor) => new Promise((resolve) => {
    texLoader.load(
      url,
      (t) => {
        t.wrapS = THREE.RepeatWrapping;
        t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = maxAniso;
        if (isColor) t.colorSpace = THREE.SRGBColorSpace;
        resolve(t);
      },
      undefined,
      () => resolve(null)
    );
  });
  const prom = Promise.all([
    loadOne(`${ASSET_BASE}/textures/${matName}_albedo.jpg?v=pbr2`, true),
    loadOne(`${ASSET_BASE}/textures/${matName}_normal.jpg?v=pbr2`, false),
  ]).then(([albedo, normal]) => ({ albedo, normal }));
  pbrCache.set(matName, prom);
  return prom;
}

const NORMAL_SCALE = {
  terracotta_tile: 1.45, terracotta_dark: 1.45, red_brick: 1.25, warm_brick: 1.25,
  beaux_arts_granite: 1.05, campanile_granite: 1.05, brutalist_concrete: 1.05,
  terrain_game_grass: 1.15, grass_glade: 1.10, asphalt: 0.95, plaza_paver: 1.0,
};

async function upgradeMeshPBR(obj, cast, recv, skipNormals = false) {
  const jobs = [];
  obj.traverse((child) => {
    if (!child.isMesh) return;
    child.castShadow = cast;
    child.receiveShadow = recv;
    const mat = child.material;
    if (!mat) return;
    mat.side = THREE.FrontSide;
    if (mat.map) mat.map.anisotropy = maxAniso;
    const mname = mat.name || '';
    if (!skipNormals && (mname.startsWith('foliage_') || mname === 'terrain_game_grass') && child.geometry) {
      child.geometry.computeVertexNormals();
    }
    if (mname === 'lamp_glow') {
      mat.emissive = new THREE.Color(0xffc966);
      mat.emissiveIntensity = 0.65;
      lampMaterials.push(mat);
      return;
    }
    if (mname === 'creek_water') {
      mat.color.setHex(0x2a7696);
      mat.roughness = 0.05;
      mat.metalness = 0.42;
      mat.envMapIntensity = 2.0;
      waterMaterials.push(mat);
      return;
    }
    if (TEXTURED_MATERIALS.has(mname) && child.geometry.attributes.uv) {
      jobs.push(loadTexPair(mname).then(({ albedo, normal }) => {
        if (albedo) { mat.map = albedo; mat.color.setHex(0xffffff); }
        if (normal) {
          mat.normalMap = normal;
          const ns = NORMAL_SCALE[mname] || 0.85;
          mat.normalScale = new THREE.Vector2(ns, ns);
        }
        if (mname.startsWith('glass_')) {
          mat.roughness = 0.07; mat.metalness = 0.55; mat.envMapIntensity = 1.75;
          mat.emissive = new THREE.Color(0xffcf82); mat.emissiveIntensity = 0.0;
          glassMaterials.push(mat);
        } else if (mname === 'copper_patina') {
          mat.envMapIntensity = 1.15;
        } else if (mname.startsWith('foliage_')) {
          mat.roughness = 0.82; mat.envMapIntensity = 0.35;
        } else {
          mat.envMapIntensity = 0.55;
        }
        mat.needsUpdate = true;
      }));
    } else if (mname === 'gold_accent' || mname === 'bronze_dark' || mname === 'steel_gray') {
      mat.envMapIntensity = 1.45;
    }
  });
  await Promise.all(jobs);
}

// Static content never moves: once its world matrices are computed, three.js need not recompose them every frame (it did
// so for every object, including the hidden dusk and night variants). Objects that already opted out stay as they are
// (the Campanile's clock hands set their own matrix); a module can opt out with userData.dynamic = true.
function freezeStatic(root) {
  root.updateMatrixWorld(true);
  root.traverse((o) => { if (o.matrixAutoUpdate && !o.userData.dynamic) o.matrixAutoUpdate = false; });
}
const layers = {
  terrain: new THREE.Group(),
  site: new THREE.Group(),
  props: new THREE.Group(),
  trees: new THREE.Group(),
  zones: {},
};
scene.add(layers.terrain, layers.site, layers.props, layers.trees);

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);   // the .mc.glb files are meshopt-compressed (item 12)
try { if (MeshoptDecoder.useWorkers) MeshoptDecoder.useWorkers(2); } catch (e) { /* decodes on the main thread instead */ }   // round 2 (d): the decoding runs off the main thread
const MESHOPT = true;
const mcURL = (u) => (MESHOPT ? u.replace(/\.glb$/, '.mc.glb') : u);
let manifest = null;
let isReady = false;

const ASSET_VER = 'mc5';
// Models are downloaded and parsed in two separate steps, so every file can download at the same time while they are
// still parsed and added in a fixed order.
function fetchGLB(url, priority = 'auto') {
  return fetch(`${url}?v=${ASSET_VER}`, { priority }).then((r) => {
    if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
    return r.arrayBuffer();
  });
}
// Parse downloaded bytes into grp. With waitTextures false the meshes go in at once and `textures` settles when their
// PBR maps are on (fine while the loading screen is up); with true they go in only once textured (no untextured pop-in).
async function addGLB(bufP, url, grp, cast, recv, waitTextures = false, chunk = false) {
  const buf = await bufP, tParse = performance.now();
  const gltf = await loader.parseAsync(buf, url.slice(0, url.lastIndexOf('/') + 1));
  if (waitTextures) { console.log(`[load] ${url.slice(url.lastIndexOf('/') + 1)} parsed in ${Math.round(performance.now() - tParse)} ms (async)`); return addGLBSliced(gltf, grp, cast, recv, chunk); }
  unweldMeshes(gltf.scene);        // meshes stored welded for the download go back to the triangle soup the map has always used
  unstretchBaked(gltf.scene);      // every GLB loaded here is part of the baked campus: one north-south scale for the map (a GLB already baked offline carries a stamp and is skipped inside)
  const textures = upgradeMeshPBR(gltf.scene, cast, recv);
  grp.add(gltf.scene);
  freezeStatic(grp);
  markShadows();
  startWarm(gltf.scene, textures);   // round 2 (c): compile its shaders and send its textures while the rest builds
  return { scene: gltf.scene, textures };
}
// Stage 2 (props, trees; the map is already running): every step one mesh at a time with a yield between, and the model
// stays hidden until each of its meshes is on the GPU (uploaded in a quiet moment), then appears in one go.
// chunk (the trees): the big meshes are first split into ~20 k-triangle spatial chunks (treechunks.js), uploaded nearest
// first, and each chunk appears as soon as it is on the GPU (the others are hidden until then).
async function addGLBSliced(gltf, grp, cast, recv, chunk = false) {
  let meshes = [];
  const worst = {}, t00 = performance.now();
  const lap = (k, t) => { const d = performance.now() - t; if (!(worst[k] > d)) worst[k] = Math.round(d); };
  gltf.scene.traverse((o) => { if (o.isMesh) meshes.push(o); });
  const incremental = chunk && chunkingOn();
  // the PBR maps start loading now (they only change the materials, which the chunks share), while the split runs
  const pbrP = incremental ? upgradeMeshPBR(gltf.scene, cast, recv, true) : null;
  if (incremental) {
    const tc = performance.now();
    await unstretchBakedAsync(gltf.scene, yieldNow);   // on the welded vertices, before the split: the chunks weld on the map's z scale
    gltf.scene.userData.zBaked = 1;
    meshes = await chunkTreeMeshes(gltf.scene, yieldNow);
    for (const m of meshes) { m.castShadow = cast; m.receiveShadow = recv; m.visible = false; }
    console.log(`[load] trees split into ${meshes.length} chunks in ${Math.round(performance.now() - tc)} ms (longest stretch without a yield ${Math.round(chunkStats.worst)} ms)`);
  }
  for (const m of meshes) if (m.geometry && m.geometry.userData && m.geometry.userData.unweld) { const t = performance.now(); unweldGeometry(m.geometry); lap('unweld', t); await yieldNow(); }
  await unstretchBakedAsync(gltf.scene, yieldNow);
  for (const m of meshes) {
    const mn = (m.material && m.material.name) || '';
    if ((mn.startsWith('foliage_') || mn === 'terrain_game_grass') && m.geometry) { const t = performance.now(); m.geometry.computeVertexNormals(); lap('normals', t); await yieldNow(); }
  }
  let t = performance.now();
  const tw = performance.now();
  await (pbrP || upgradeMeshPBR(gltf.scene, cast, recv, true));
  lap('pbr wait', tw);   // waiting for the texture files, not work
  t = performance.now();
  gltf.scene.visible = incremental;   // incremental: the scene is shown, every chunk hidden until uploaded
  grp.add(gltf.scene);
  freezeStatic(grp);
  lap('freeze', t);
  try { renderer.compileAsync(gltf.scene, camera, scene).catch(() => {}); } catch (e) { /* compiled on first draw */ }
  if (incremental) {   // nearest chunks first
    const cp = camera.position, d2 = (m) => { const c = (m.geometry.boundingSphere || (m.geometry.computeBoundingSphere(), m.geometry.boundingSphere)).center; return (c.x - cp.x) ** 2 + (c.z - cp.z) ** 2; };
    meshes.sort((a, b) => d2(a) - d2(b));
  }
  let tSlice = performance.now(), tShow = tSlice;
  for (const m of meshes) {
    if (performance.now() - tSlice > 6) { await yieldNow(); tSlice = performance.now(); }   // each upload is a few ms (a 20 k-triangle chunk about 5): a few per turn, so the model is not held back for long while the visitor moves
    t = performance.now();
    try { uploadToGPU(m); } catch (e) { /* uploaded on first draw instead */ }
    lap('upload', t);
    if (incremental) { m.visible = true; if (t - tShow > 300) { markShadows(); tShow = t; } }
  }
  gltf.scene.visible = true;
  markShadows();
  console.log(`[load] ${meshes.length} meshes in ${Math.round(performance.now() - t00)} ms after the parse; slowest single steps (ms): ${JSON.stringify(worst)}`);
  return { scene: gltf.scene, textures: Promise.resolve() };
}
const yieldNow = () => new Promise((r) => setTimeout(r, 0));
// Round 2 (c): shader compile and texture upload start as each layer or day model lands and run alongside the next
// builds (the GPU process and the shader compilers work meanwhile); init() awaits them all before the first frame.
const warmJobs = [];
function collectTextures(obj, set = new Set()) {
  obj.traverse((o) => {
    const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of mats) for (const k of TEX_SLOTS) if (m[k] && m[k].isTexture && !m[k].isRenderTargetTexture) set.add(m[k]);
  });
  return set;
}
async function sliceInitTextures(obj) {
  const list = [...collectTextures(obj)];
  let i = 0;
  while (i < list.length) {
    const s = performance.now();
    while (i < list.length && performance.now() - s < 6) { try { renderer.initTexture(list[i]); } catch (e) { /* later */ } i++; }
    await yieldNow();
  }
}
function startWarm(obj, after = null) {
  const go = () => {
    warmJobs.push(renderer.compileAsync(obj, camera, scene).catch(() => {}));
    warmJobs.push(sliceInitTextures(obj));
  };
  if (after) warmJobs.push(after.then(go, go)); else go();   // GLB layers: after their PBR maps are set, so the program keys are final
}

// =========================================================================
// HAND-MODELLED LANDMARKS: each replaces the generated building inside its footprint
// (module API: footprint, carveLayers, carveAboveY, build(THREE, ctx) with ctx.time = 'day' | 'dusk' | 'night')
// =========================================================================
const LANDMARKS = [
  { id: 'doe', url: './landmarks/doe/model.js?v=5' },
  { id: 'campanile', url: './landmarks/campanile/model.js?v=6' },
  { id: 'physics', url: './landmarks/physics/model.js?v=5' },
  { id: 'esplanade', url: './landmarks/esplanade/model.js?v=4' },
  { id: 'bancroft', url: './landmarks/bancroft/model.js?v=5' },
  { id: 'stacks', url: './landmarks/stacks/model.js?v=3' },
  { id: 'southhall', url: './landmarks/southhall/model.js?v=3' },
  { id: 'wheeler', url: './landmarks/wheeler/model.js?v=3' },
  { id: 'sproul', url: './landmarks/sproul/model.js?v=4' },
  { id: 'mining', url: './landmarks/mining/model.js?v=5' },
  { id: 'etcheverry', url: './landmarks/etcheverry/model.js?v=2' },
  { id: 'vlsb', url: './landmarks/vlsb/model.js?v=5' },
  { id: 'calhall', url: './landmarks/calhall/model.js?v=3' },
  { id: 'durant', url: './landmarks/durant/model.js?v=3' },
  { id: 'stephens', url: './landmarks/stephens/model.js?v=3' },
  { id: 'gilman', url: './landmarks/gilman/model.js?v=2' },
  { id: 'hearstgym', url: './landmarks/hearstgym/model.js?v=5' },
  { id: 'dwinelle', url: './landmarks/dwinelle/model.js?v=4' },
  { id: 'socsci', url: './landmarks/socsci/model.js?v=3' },
  { id: 'evans', url: './landmarks/evans/model.js?v=4' },
  { id: 'cory', url: './landmarks/cory/model.js?v=3' },
  { id: 'grounds', url: './landmarks/grounds/model.js?v=9' },
  { id: 'grounds2', url: './landmarks/grounds2/model.js?v=4' },
  { id: 'groundsw', url: './landmarks/groundsw/model.js?v=3' },
  { id: 'groundsne', url: './landmarks/groundsne/model.js?v=3' },
  { id: 'groundsse', url: './landmarks/groundsse/model.js?v=3' },
  { id: 'roads', url: './landmarks/roads/model.js?v=3' },
  { id: 'streets', url: './landmarks/streets/model.js?v=4' },
  { id: 'statues', url: './landmarks/statues/model.js' },
  { id: 'tidyground', url: './landmarks/tidyground/model.js?v=2' },
  { id: 'trees', url: './landmarks/trees/model.js?v=1' },
  { id: 'miningcircle', url: './landmarks/miningcircle/model.js?v=1' },   // Hearst Mining Circle fountain
  { id: 'treeclear', url: './landmarks/treeclear/model.js?v=1' },   // trees standing on streets, walks, plazas, bridges
  { id: 'campbell', url: './landmarks/campbell/model.js?v=5' },
  { id: 'superstitions', url: './landmarks/superstitions/model.js?v=6' },   // the three Memorial Glade seals (the 4.0 ball is the esplanade's)
  { id: 'stadium', url: './landmarks/stadium/model.js?v=1' },   // California Memorial Stadium (lowers the terrain under its stands)
  { id: 'area_sproulplaza', url: './landmarks/area_sproulplaza/model.js?v=1' },   // Sproul Plaza, Lower Sproul, Dwinelle Plaza, Bancroft edge: trees, furniture
  { id: 'area_glade', url: './landmarks/area_glade/model.js?v=4' },   // Memorial Glade, Moffitt/McCone/Haviland, North Gate path: woods, trees, litter, shrubs
  { id: 'area_creek', url: './landmarks/area_creek/model.js?v=1' },   // Strawberry Creek woodland: litter and ivy floor, oaks/bays/redwoods/blue gums, understorey; Eucalyptus Grove, Faculty Glade woods
  { id: 'area_campanileway', url: './landmarks/area_campanileway/model.js?v=1' },   // Campanile Way: forecourt lawns, brick-grid esplanade, balustrades and steps, juniper island, tree-lined Way between Doe and Wheeler
  { id: 'area_westcampus', url: './landmarks/area_westcampus/model.js?v=1' },   // west campus: Dwinelle/Cal Hall/VLSB lawns, Grinnell woods, West Crescent, Oxford St to the downtown edge: trees from the aerial, shrubs, litter, street lights
  { id: 'davis', url: './landmarks/davis/model.js?v=2' },   // Davis Hall (1968, SOM): fluted concrete end towers, arched lab windows, red tile roof bars
  { id: 'sutardjadai', url: './landmarks/sutardjadai/model.js?v=2' },   // Sutardja Dai Hall (CITRIS, 2009): tan rainscreen lab bar and north wing, monopitch roofs; the level-3 decks to Grimes, Cory and the Hearst bus stop
  { id: 'obrienhesse', url: './landmarks/obrienhesse/model.js?v=2' },   // O'Brien Hall (1959 stucco box, raised south block) and Hesse Hall (1924 concrete lab, yard doors, dentil cornice), the Hesse courtyard with its two stacks and the lab shed
  { id: 'grimes', url: './landmarks/grimes/model.js?v=2' },   // Grimes Engineering Center (SOM 2025 on the 1980 Bechtel base): glass pavilion under a white canopy, raised walkable plaza (y 56.9), stairs
  { id: 'mccone', url: './landmarks/mccone/model.js?v=2' },   // McCone Hall (1961, Warnecke; retrofit 1999): cream stucco slab, deep coffered eave, west balcony/glass bay
  { id: 'northgate', url: './landmarks/northgate/model.js?v=2' },   // North Gate Hall (1906 shingled "Ark", courtyard, studio windows) and Blum Hall (1914 Naval Architecture Building + 2010 cedar wing, podium, bridge)
  { id: 'mclaughlin', url: './landmarks/mclaughlin/model.js?v=2' },   // McLaughlin Hall (1931, Kelham): cream ashlar, fluted pilasters, red-tile hipped roof, the ENGINEERING temple front with its gable and attic; the glazed O'Brien Breezeway
  { id: 'moffitt', url: './landmarks/moffitt/model.js?v=1' },   // Moffitt Library (1970, Warnecke): brutalist concrete, cantilevered balcony bands and rails, deep eave, four board-formed stair towers, the main east entrance, FSM Cafe, west skylight and terrace
  { id: 'haviland', url: './landmarks/haviland/model.js?v=1' },   // Haviland Hall (1924, Howard): cream Beaux-Arts block, grand west stair and portico with balcony, dentil cornice, attic panels, tile hip roof round a glass skylight
  { id: 'creek', url: './landmarks/creek/model.js?v=3' },        // keep LAST: it cuts its channel into the terrain when it builds
];
const LAT0 = 37.87206, LON0 = -122.25782, M_LAT = 110574.0, M_LON = 111320.0 * Math.cos(LAT0 * Math.PI / 180);
const ll2xz = (lat, lon) => [(lon - LON0) * M_LON, -(lat - LAT0) * M_LAT];
const xz2ll = (x, z) => [LAT0 - z / M_LAT, LON0 + x / M_LON];
// One image decode and one GPU texture per file: modules (and each of the day, dusk and night builds) get a clone of the
// cached base texture, since they set repeat / wrap on what they receive. Clones share the base's image source, so the
// renderer keeps one GPU texture for all of them. A clone made before the image arrives has version 0 and is flagged
// for upload when the image is in (it would otherwise warn about missing data every frame).
const texPairCache = new Map();
function texPairSync(name) {
  const mk = (url, color) => {
    const rec = { clones: [], loaded: false };
    rec.base = texLoader.load(url, () => { rec.loaded = true; rec.clones.forEach((c) => { c.needsUpdate = true; }); rec.clones.length = 0; });
    rec.base.wrapS = rec.base.wrapT = THREE.RepeatWrapping; rec.base.anisotropy = maxAniso; if (color) rec.base.colorSpace = THREE.SRGBColorSpace;
    return rec;
  };
  let e = texPairCache.get(name);
  if (!e) texPairCache.set(name, e = { albedo: mk(`${ASSET_BASE}/textures/${name}_albedo.jpg?v=pbr2`, true), normal: mk(`${ASSET_BASE}/textures/${name}_normal.jpg?v=pbr2`, false) });
  const get = (rec) => { const c = rec.base.clone(); if (!rec.loaded) { c.version = 0; rec.clones.push(c); } return c; };
  return { albedo: get(e.albedo), normal: get(e.normal) };
}
function inFootprint(x, z, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}
// A carve: drop every triangle whose centroid lies inside poly and above minY.
function carveOp(poly, minY) {
  let xmin = Infinity, xmax = -Infinity, zmin = Infinity, zmax = -Infinity;
  for (const [x, z] of poly) { xmin = Math.min(xmin, x); xmax = Math.max(xmax, x); zmin = Math.min(zmin, z); zmax = Math.max(zmax, z); }
  return { poly, minY, xmin, xmax, zmin, zmax };
}
// Apply many carves to one layer in a single pass: each mesh is read once and each of its triangles tested against the
// carves that reach it, instead of re-reading the whole layer once per carve (the same result: a triangle goes if any
// carve covers it).
function carveAll(root, ops, yieldFn = null) {   // with yieldFn (round 2 d) it returns a promise and yields after every mesh
  if (!ops.length) return;
  const v = new THREE.Vector3();
  root.updateMatrixWorld(true);
  const slice = !!yieldFn;   // a generator: with yieldFn it pauses inside a big mesh whenever 8 ms have passed
  const run = function* (m) {
    let ts = performance.now();
    if (!m.isMesh || m.isInstancedMesh) return;
    const g = m.geometry, pos = g.attributes.position, mw = m.matrixWorld;
    if (!g.boundingBox) g.computeBoundingBox();
    const bb = g.boundingBox.clone().applyMatrix4(mw);
    const hit = ops.filter((o) => !(bb.max.x < o.xmin || bb.min.x > o.xmax || bb.max.z < o.zmin || bb.min.z > o.zmax || bb.max.y <= o.minY));
    if (!hit.length) return;
    const wp = new Float32Array(pos.count * 3);       // world positions, computed once per vertex
    for (let k = 0; k < pos.count; k++) {
      v.fromBufferAttribute(pos, k).applyMatrix4(mw); wp[3 * k] = v.x; wp[3 * k + 1] = v.y; wp[3 * k + 2] = v.z;
      if (slice && (k & 4095) === 4095 && performance.now() - ts > 8) { yield; ts = performance.now(); }
    }
    const idx = g.index ? g.index.array : null, n = idx ? idx.length / 3 : pos.count / 3, keep = [];
    let cut = 0;
    for (let t = 0; t < n; t++) {
      const a = idx ? idx[3 * t] : 3 * t, b = idx ? idx[3 * t + 1] : 3 * t + 1, c = idx ? idx[3 * t + 2] : 3 * t + 2;
      const cx = (wp[3 * a] + wp[3 * b] + wp[3 * c]) / 3, cy = (wp[3 * a + 1] + wp[3 * b + 1] + wp[3 * c + 1]) / 3, cz = (wp[3 * a + 2] + wp[3 * b + 2] + wp[3 * c + 2]) / 3;
      let gone = false;
      for (const o of hit) {
        if (cy > o.minY && cx >= o.xmin && cx <= o.xmax && cz >= o.zmin && cz <= o.zmax && inFootprint(cx, cz, o.poly)) { gone = true; break; }
      }
      if (gone) { cut++; } else keep.push(a, b, c);
      if (slice && (t & 4095) === 4095 && performance.now() - ts > 8) { yield; ts = performance.now(); }
    }
    if (cut) { g.setIndex(keep); g.computeBoundingSphere(); }
  };
  if (!yieldFn) { root.traverse((m) => { run(m).next(); }); return; }   // no yields inside: one next() runs it to the end
  const list = []; root.traverse((m) => list.push(m));
  return (async () => {
    let worst = 0;
    for (const m of list) {
      const it = run(m);
      for (;;) { const t = performance.now(), r = it.next(); worst = Math.max(worst, performance.now() - t); if (r.done) break; await yieldFn(); }
      await yieldFn();
    }
    console.log(`[load] carve of ${list.length} objects, slowest single step ${Math.round(worst)} ms`);
  })();
}
// Hook (item 9): the zone files hold the same ~40 materials by name; one shared instance per name means fewer state
// changes between draw calls (and fewer programs and uniform uploads). Used only when manifest.zones_merged is set.
function shareZoneMaterials() {
  const byName = new Map();
  Object.values(layers.zones).forEach((g) => g.traverse((o) => {
    if (!o.isMesh || Array.isArray(o.material) || !o.material.name) return;
    const first = byName.get(o.material.name);
    if (!first) byName.set(o.material.name, o.material); else if (first !== o.material) o.material = first;
  }));
}
const landmarks = [];   // { id, mod, variants: { day, dusk, night }, shown }
function landmarkPhase(hour) { return (hour >= 18.75 || hour <= 6.25) ? 'night' : hour >= 17.6 ? 'dusk' : 'day'; }
// Lamp lights: every model adds point and spot lights for its lamps at dusk and night (50+ across campus). Each one costs
// work on every pixel of every lit surface, and any change in how many lights of each kind are on recompiles every
// material in the scene (the freeze when switching to night, the hitches walking past lamps). So the scene holds a fixed
// pool of lights that is always there (dark by day), and the models' own lamp lights are hidden placeholders: the nearest
// ones lend their colour, power, reach and position to the pool. Lamps further away still glow (emissive).
const landmarkObjs = [], POOL_POINT = 8, POOL_SPOT = 4, _lp = new THREE.Vector3(), _lt = new THREE.Vector3();
const pointPool = [], spotPool = [];
for (let i = 0; i < POOL_POINT; i++) { const l = new THREE.PointLight(0xffffff, 0, 1, 2); scene.add(l); pointPool.push(l); }
for (let i = 0; i < POOL_SPOT; i++) { const l = new THREE.SpotLight(0xffffff, 0, 1, 0.8, 1, 1.5); scene.add(l, l.target); spotPool.push(l); }
let lampTick = 0;
function updateLampLights() {
  const pts = [], spots = [];
  for (const obj of landmarkObjs) if (obj.visible) for (const l of obj.userData.lamps) {
    l.getWorldPosition(_lp);
    (l.isSpotLight ? spots : pts).push([_lp.distanceToSquared(camera.position), l]);
  }
  pts.sort((a, b) => a[0] - b[0]);
  spots.sort((a, b) => a[0] - b[0]);
  pointPool.forEach((p, i) => {
    const src = pts[i] && pts[i][1];
    if (!src) { p.intensity = 0; return; }
    p.color.copy(src.color); p.intensity = src.intensity; p.distance = src.distance; p.decay = src.decay;
    src.getWorldPosition(p.position);
  });
  spotPool.forEach((s, i) => {
    const src = spots[i] && spots[i][1];
    if (!src) { s.intensity = 0; return; }
    s.color.copy(src.color); s.intensity = src.intensity; s.distance = src.distance; s.decay = src.decay;
    s.angle = src.angle; s.penumbra = src.penumbra;
    src.getWorldPosition(s.position);
    src.target.getWorldPosition(_lt); s.target.position.copy(_lt); s.target.updateMatrixWorld();
  });
}
// ctx.tick() (round 2 b): a module's build() may `await ctx.tick()` between sections. It resolves at once when under 8 ms
// have passed since the last yield, else it waits for a quiet moment (background dusk/night builds); behind the loading
// screen (day models) and while the visitor is waiting for a phase (demandPhase > 0) it is a plain event-loop turn.
let demandPhase = 0;
function makeTick(coop) {
  let last = performance.now();
  return () => {
    if (performance.now() - last < 8) return Promise.resolve();
    const p = coop && !demandPhase ? quiet() : yieldNow();
    return p.then(() => { last = performance.now(); });
  };
}
async function buildLandmarkVariant(L, phase, coop = false) {
  const ctx = { THREE, ll2xz, xz2ll, sampleGround: (x, z) => sampleTerrainOnlyY(x, z), terrain: layers.terrain, site: layers.site, texPair: texPairSync, textureLoader: texLoader, time: phase, scene, camera, renderer, tick: phase === 'day' ? () => Promise.resolve() : makeTick(coop) };
  const obj = await L.mod.build(THREE, ctx);
  obj.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  obj.userData.lamps = [];
  obj.traverse((o) => { if (o.isPointLight || o.isSpotLight) obj.userData.lamps.push(o); });
  obj.userData.lamps.forEach((l) => { l.visible = false; });   // placeholders only: the pool does the lighting
  landmarkObjs.push(obj);
  obj.visible = false;
  scene.add(obj);
  freezeStatic(obj);
  (L.objs || (L.objs = {}))[phase] = obj;
  if (phase === 'day') startWarm(obj);   // round 2 (c): compile and upload while the next models build
  return obj;
}
async function showLandmarkPhase(phase) {
  if (allLoaded && landmarks.some((L) => !L.variants[phase])) showToast('Lighting the lamps…');   // the prebuild has not got there yet
  for (const L of landmarks) if (!L.variants[phase]) L.variants[phase] = buildLandmarkVariant(L, phase);
  demandPhase++;
  try { for (const L of landmarks) await L.variants[phase]; } finally { demandPhase--; }
  if (landmarkPhase(sunHourNow) !== phase) return;   // the slider moved on while these were building
  // every model changes in one synchronous pass, then one shadow redraw and one lamp update
  for (const L of landmarks) for (const k in L.objs) L.objs[k].visible = k === phase;
  markShadows();
  updateLampLights();
}
// After everything has loaded, the dusk and night models are built in the background, one per idle moment, and their
// shaders compiled, so moving the time slider into the evening swaps models instantly instead of building 28 of them.
// The first time a model is drawn its geometry and textures go to the GPU (over 2 s for all the night models at once).
// Draw it once now, unculled, into a 1-pixel viewport of the real canvas (same shaders as on screen, nothing new to
// compile); the next frame paints over that pixel.
function uploadToGPU(obj) {
  const culled = [];
  obj.traverse((o) => { if ((o.isMesh || o.isPoints || o.isLine) && o.frustumCulled) { o.frustumCulled = false; culled.push(o); } });
  const wasVisible = obj.visible, shadowWas = renderer.shadowMap.needsUpdate;
  const vp = renderer.getViewport(new THREE.Vector4()), sc = renderer.getScissor(new THREE.Vector4()), scOn = renderer.getScissorTest();
  // draw only obj: every other visible top-level object (not the lights, so the shaders stay the same) is hidden, or each
  // call would draw the whole scene (840 calls, 3.5 M triangles) into the 1-pixel viewport
  // (obj may sit deeper in the scene, e.g. one mesh of a hidden model: then the siblings along its chain are hidden and its
  // ancestors shown for the draw)
  const others = [], shown = [];
  for (let c = obj, p = obj.parent; p; c = p, p = p.parent) {
    for (const o of p.children) if (o !== c && o.visible && !o.isLight && !o.isCamera) { o.visible = false; others.push(o); }
    if (p !== scene && !p.visible) { p.visible = true; shown.push(p); }
  }
  obj.visible = true;
  renderer.shadowMap.needsUpdate = false;
  renderer.setViewport(0, 0, 1, 1); renderer.setScissor(0, 0, 1, 1); renderer.setScissorTest(true);
  try { renderer.render(scene, camera); } finally {
    renderer.setViewport(vp); renderer.setScissor(sc); renderer.setScissorTest(scOn);
    renderer.shadowMap.needsUpdate = shadowWas;
    obj.visible = wasVisible;
    others.forEach((o) => { o.visible = true; });
    shown.forEach((o) => { o.visible = false; });
    culled.forEach((o) => { o.frustumCulled = true; });
  }
}
const idle = () => new Promise((r) => (window.requestIdleCallback ? requestIdleCallback(() => r(), { timeout: 400 }) : setTimeout(r, 50)));
// Background work (texture warm-up, dusk/night model builds, tree clearing) runs only while the visitor is not moving:
// input and every frame in which the camera moved push userBusyUntil 1.5 s ahead, and quiet() resolves (in an idle
// moment) only once that time has passed. maxWait lets a job that hides something meanwhile run anyway after that long.
let userBusyUntil = 0;
const touchBusy = (ms = 1500) => { userBusyUntil = Math.max(userBusyUntil, performance.now() + ms); };
for (const ev of ['pointerdown', 'wheel', 'keydown', 'touchstart', 'touchmove']) window.addEventListener(ev, () => touchBusy(), { passive: true, capture: true });
window.addEventListener('pointermove', (e) => { if (e.buttons) touchBusy(); }, { passive: true, capture: true });
const quiet = (maxWait = Infinity) => new Promise((resolve) => {
  const t0 = performance.now(), busy = () => performance.now() < userBusyUntil && performance.now() - t0 < maxWait;
  const check = () => {
    if (busy()) { setTimeout(check, 250); return; }
    if (!window.requestIdleCallback) { setTimeout(resolve, 50); return; }
    requestIdleCallback(() => { if (busy()) setTimeout(check, 250); else resolve(); }, { timeout: 400 });
  };
  check();
});
// Turning smoothly: three.js sends a texture to the GPU the first time something using it is drawn, so the first look
// in a new direction used to stall one frame for up to ~0.7 s (95 textures at once looking north from Sproul; 1,500
// textures in all). Once the map is in, every texture of the scene is sent ahead of time, a few at a time in idle
// moments (about 6 ms of work per slice), so later frames have nothing left to upload. Then each top-level layer is
// drawn once unculled into a 1-pixel viewport, which uploads the vertex buffers of everything not yet seen.
const TEX_SLOTS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'bumpMap', 'lightMap', 'displacementMap', 'specularMap', 'envMap'];
async function warmDayScene() {
  const t0 = performance.now(), texs = new Set();
  scene.traverseVisible((o) => {
    const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of mats) {
      for (const k of TEX_SLOTS) if (m[k] && m[k].isTexture && !m[k].isRenderTargetTexture) texs.add(m[k]);
      if (m.uniforms) for (const u of Object.values(m.uniforms)) if (u && u.value && u.value.isTexture) texs.add(u.value);
    }
  });
  const list = [...texs];
  let i = 0;
  while (i < list.length) {
    await quiet();
    const s = performance.now();
    while (i < list.length && performance.now() - s < 6) {
      try { renderer.initTexture(list[i]); } catch (e) { /* drawn later instead */ }
      i++;
    }
  }
  // one layer at a time, with every other layer hidden (lights stay, so the shaders are the ones already compiled)
  const layersNow = scene.children.filter((o) => o.visible && !o.isLight && !o.isCamera);
  for (const layer of layersNow) {
    await quiet();
    if (!layer.visible) continue;
    uploadToGPU(layer);   // draws only this layer
  }
  console.log(`[load] ${list.length} textures and all layers on the GPU at ${Math.round(performance.now())} ms (${Math.round(performance.now() - t0)} ms, spread over idle moments)`);
}
async function prebuildLandmarkVariants() {
  await warmDayScene();
  for (const phase of ['dusk', 'night']) {
    for (const L of landmarks) {
      if (L.variants[phase]) continue;
      await quiet();
      if (!L.variants[phase]) L.variants[phase] = buildLandmarkVariant(L, phase, true);
      const obj = await L.variants[phase];
      await quiet();
      try { await renderer.compileAsync(obj, camera, scene); } catch (e) { /* compiled on first draw instead */ }
      await quiet();
      uploadToGPU(obj);
    }
  }
  console.log(`[load] dusk and night models ready at ${Math.round(performance.now())} ms (${renderer.info.programs.length} programs)`);
}
// started at the very beginning of init(), so the scripts download alongside the core models
const importLandmarks = () => Promise.all(LANDMARKS.map(({ id, url }) => import(url).then((mod) => { fixModuleBakedCoords(mod); return { id, mod, url }; }, (e) => { console.error('landmark', id, e); return null; })));
// Collision indexes only walking needs (the building zones and the landmarks' day models): built after the map is up.
// Until then walk raycasts still work, just without the speed-up.
const bvhLater = [];
// A mesh over COLLIDER_TRIS triangles (a landmark's per-material batch can have 400 k) is not indexed whole: one BVH over
// it was a 671 ms task. It gets collision proxies instead: BufferGeometries that share its attributes and each own a copy
// of one slice of its index (a BVH build reorders the index it is given, so the render geometry is never touched), each
// indexed on its own (about 10 ms). The mesh's raycast then tests its proxies in turn and reports the hits as its own
// (h.object is the real mesh, so matrixWorld and parent checks in the walk code are unchanged).
const COLLIDER_TRIS = 12000;
const _proxyHits = [];
function proxiesRaycast(raycaster, intersects) {
  const px = this.userData.collProxies;
  for (let i = 0; i < px.length; i++) {
    const p = px[i];
    p.matrixWorld.copy(this.matrixWorld);
    _proxyHits.length = 0;
    acceleratedRaycast.call(p, raycaster, _proxyHits);
    for (let k = 0; k < _proxyHits.length; k++) { _proxyHits[k].object = this; intersects.push(_proxyHits[k]); }
  }
}
// Preferred path for the big meshes: vendored GenerateMeshBVHWorker builds the BVH in a Web Worker (the main thread only
// copies the index, then deserializes), so no slice of main-thread work is left to sit between two frames. The worker
// builds on a copy of the index and positions; the result is attached to a proxy geometry that shares the mesh's own
// position attribute and carries the BVH-ordered copy of the index. Falls back to the sliced proxies below when workers
// are unavailable (?noworker=1 forces that).
async function makeBVHWorker() {
  if (params.get('noworker')) return null;
  try { return await (await import('./vendor/three-mesh-bvh-workers/GenerateMeshBVHWorker.js?v=2')).GenerateMeshBVHWorker.create(); } catch (e) { console.warn('BVH worker unavailable, indexing on the main thread', e); return null; }
}
async function bvhViaWorker(worker, g, meshes) {
  const pos = g.attributes.position;
  if (pos.isInterleavedBufferAttribute || (g.index && g.index.isInterleavedBufferAttribute)) throw new Error('interleaved attributes');
  let idx;
  if (g.index) idx = g.index.array.slice(); else { idx = new Uint32Array(pos.count); for (let i = 0; i < idx.length; i++) idx[i] = i; }
  const tmp = new THREE.BufferGeometry();
  tmp.setAttribute('position', new THREE.BufferAttribute(pos.array.slice(), 3));
  tmp.setIndex(new THREE.BufferAttribute(idx, 1));
  const bvh = await worker.generate(tmp);
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', pos); pg.setIndex(tmp.index);
  bvh.geometry = pg; pg.boundsTree = bvh;
  for (const o of meshes) { o.userData.collProxies = [new THREE.Mesh(pg, o.material)]; o.raycast = proxiesRaycast; }
}
async function buildDeferredBVH() {
  // Units of at most ~10 ms of work, about 6 ms of them per slice, then a yield so a frame can draw.
  let work = 0, slice = performance.now(), slowest = 0;
  const meshes = [];
  for (const root of bvhLater.splice(0)) root.traverse((o) => { if (o.isMesh && o.geometry && o.geometry.attributes.position && !o.geometry.boundsTree) meshes.push(o); });
  const byGeo = new Map();   // big geometry -> its meshes
  const units = [];
  const worker = meshes.some((o) => !o.isInstancedMesh && (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3 > COLLIDER_TRIS) ? await makeBVHWorker() : null;
  for (const o of meshes) {
    const g = o.geometry, tris = (g.index ? g.index.count : g.attributes.position.count) / 3;
    if (o.isInstancedMesh || tris <= COLLIDER_TRIS) { units.push({ g }); continue; }
    if (!byGeo.has(g)) {
      byGeo.set(g, { meshes: [], proxies: [] });
      if (!worker) for (let t0 = 0; t0 < tris; t0 += COLLIDER_TRIS) units.push({ g, t0, t1: Math.min(tris, t0 + COLLIDER_TRIS) });
    }
    byGeo.get(g).meshes.push(o);
  }
  const tW = performance.now();   // the worker runs alongside the main-thread units below
  const workerJob = !worker ? null : (async () => {
    for (const [g, e] of byGeo) { try { await bvhViaWorker(worker, g, e.meshes); } catch (err) { console.warn('BVH worker job failed', err); } }
    worker.dispose();
  })();
  for (const u of units) {
    const t = performance.now();
    if (u.t1 === undefined) { if (!u.g.boundsTree) u.g.computeBoundsTree(); }
    else {
      const g = u.g, e = byGeo.get(g), n = u.t1 - u.t0, idx = new Uint32Array(3 * n);
      if (g.index) idx.set(g.index.array.subarray(3 * u.t0, 3 * u.t1)); else for (let k = 0; k < 3 * n; k++) idx[k] = 3 * u.t0 + k;
      const pg = new THREE.BufferGeometry();
      pg.setAttribute('position', g.attributes.position);
      pg.setIndex(new THREE.BufferAttribute(idx, 1));
      pg.computeBoundsTree();
      e.proxies.push(pg);
      if (e.proxies.length === Math.ceil((g.index ? g.index.count : g.attributes.position.count) / 3 / COLLIDER_TRIS)) {
        for (const o of e.meshes) {
          o.userData.collProxies = e.proxies.map((x) => new THREE.Mesh(x, o.material));
          o.raycast = proxiesRaycast;
        }
      }
    }
    const d = performance.now() - t; work += d; if (d > slowest) slowest = d;
    if (performance.now() - slice > 6) { await new Promise((r) => setTimeout(r, 0)); slice = performance.now(); }
  }
  if (workerJob) { await workerJob; console.log(`[load] collision indexes of ${byGeo.size} big meshes built in a worker, done ${Math.round(performance.now() - tW)} ms after the start`); }
  console.log(`[load] collision proxies: ${byGeo.size} big meshes in ${[...byGeo.values()].reduce((a, e) => a + e.proxies.length, 0)} pieces, slowest unit ${Math.round(slowest)} ms`);
  return Math.round(work);
}
async function loadLandmarks(modsP, addZones, onStep = () => {}) {
  // 1. the scripts (already downloading); 2. carve the terrain-and-roads layer they replace; 3. index the terrain and
  // roads, so the thousands of ground-height lookups the models make while building are fast; 4. build the models one
  // by one, while the building zones are still downloading (the models need only terrain and roads); 5. add the zones
  // and carve the old buildings out of them.
  const mods = await modsP;
  const tCarve = performance.now();
  const list = [], allZoneOps = [];
  let siteOps = [];
  const flushSite = () => { carveAll(layers.site, siteOps); siteOps = []; };
  for (const m of mods) {
    if (!m) continue;
    const { id, mod, url } = m, L = { id, mod, url, variants: {}, propsOps: [] };
    // Carves are collected and applied in one pass per layer (hundreds of them: the grounds modules alone carve the
    // site layer in over 200 regions). Pending site carves are applied before any default carve height is sampled
    // from the site layer, so every module sees the same ground as when the carves ran one by one.
    const zoneOps = [];
    try {
      if (mod.footprint) {
        if (mod.carveAboveY === undefined) flushSite();   // the default height is sampled from the site layer as carved so far
        const minY = mod.carveAboveY ?? sampleTerrainOnlyY(mod.footprint[0][0], mod.footprint[0][1]) + 0.4;
        const lyr = mod.carveLayers || ['zone', 'props'], op = carveOp(mod.footprint, minY);
        if (lyr.includes('zone')) zoneOps.push(op);
        if (lyr.includes('site')) siteOps.push(op);
        if (lyr.includes('props')) L.propsOps.push(op);
      }
      for (const R of mod.carveRegions || []) {      // extra areas, each above its own height
        const lyr = R.layers || ['zone', 'props', 'site'], op = carveOp(R.poly, R.aboveY);
        if (lyr.includes('zone')) zoneOps.push(op);
        if (lyr.includes('site')) siteOps.push(op);
        if (lyr.includes('props')) L.propsOps.push(op);
      }
      allZoneOps.push(...zoneOps);
      list.push(L);
    } catch (e) { console.error('landmark', id, e); }
  }
  flushSite();
  console.log(`[load] scripts in and roads carved at ${Math.round(performance.now())} ms (${Math.round(performance.now() - tCarve)} ms)`);
  onStep('Indexing geometry', 0);
  await new Promise((r) => setTimeout(r, 0));
  // after carving, since a BVH reorders the index; landmark ground sampling uses only terrain and site
  [layers.terrain, layers.site].forEach(buildBVH);
  console.log(`[load] terrain and roads indexed at ${Math.round(performance.now())} ms`);
  for (let i = 0; i < list.length; i++) {
    const L = list[i], t0 = performance.now();
    onStep(`Placing hand-modelled landmarks ${i + 1}/${list.length}`, i / list.length);
    await new Promise((r) => setTimeout(r, 0));
    try {
      // the day model is always there for walking collisions (raycasts ignore visibility)
      L.variants.day = buildLandmarkVariant(L, 'day');
      const day = await L.variants.day;
      day.updateMatrixWorld(true);
      bvhLater.push(day);
      zoneBoxes.push({ group: day, box: new THREE.Box3().setFromObject(day).expandByScalar(2) });
      landmarks.push(L);
      console.log(`[landmark] ${L.id} built in ${Math.round(performance.now() - t0)} ms`);
    } catch (e) { console.error('landmark', L.id, e); }
  }
  console.log(`[load] landmarks built at ${Math.round(performance.now())} ms`);
  await addZones();
  const tz = performance.now();
  if (manifest.zones_merged) shareZoneMaterials();   // hook (item 9): set by the merge script
  Object.values(layers.zones).forEach((g) => carveAll(g, allZoneOps));
  bvhLater.push(...Object.values(layers.zones));
  console.log(`[load] zones in and old buildings carved at ${Math.round(performance.now())} ms (carving ${Math.round(performance.now() - tz)} ms)`);
  landmarkTimeHook = (h) => { showLandmarkPhase(landmarkPhase(h)); };
  landmarkTimeHook(sunHourNow);
}

const PRESETS = [
  { label: 'Walk: Memorial Glade', pos: [-168, 43, -98], target: [-156, 48, -50], walk: true },
  { label: 'Walk: Campanile Way', pos: [-78, 46, 26], target: [-6, 56, -8], walk: true },
  { label: 'Walk: Sproul Plaza', pos: [-114, 38, 305], target: [-116, 40, 200], walk: true },
  { label: 'Campus overview', pos: [-540, 390, 520], target: [40, 48, -20], walk: false },
  { label: 'Campanile & glade', pos: [-145, 118, 128], target: [-18, 52, -16], walk: false },
  { label: 'Memorial Stadium', pos: [410, 190, 285], target: [615, 76, 80], walk: false },
  { label: 'Berkeley Lab', pos: [560, 400, -90], target: [930, 190, -520], walk: false },
  { label: 'Golden hour', pos: [-145, 112, 125], target: [-18, 52, -16], sun: 18.1 },
  { label: 'Campus at night', pos: [-112, 68, 92], target: [0, 62, -10], sun: 19.6 },
];

// =========================================================================
// FIRST-PERSON WALK MODE (Pointer-Lock + Drag-Look + Terrain/Stair Raycast + Jump + Head-Bob!)
// =========================================================================
let walkMode = false;
const EYE_HEIGHT = 1.66;            // eye height of an average adult
const WALK = {
  walk: 1.55, run: 5.0,              // m/s: a stroll, a jog (Shift)
  accel: 6.0, decel: 9.0, airControl: 0.12,
  stepUp: 0.5,                       // highest kerb or step you can walk up
  jumpV: 3.2, g: 9.81,               // a ~0.5 m jump under real gravity
  strideWalk: 0.74, strideRun: 1.2,  // metres per step
  fov: 55, fovRun: 59,
};
const walkState = {
  yaw: 0.0,
  pitch: 0.0,
  velY: 0.0,
  grounded: true,
  bobPhase: 0.0,
  dragging: false,
  lastX: 0,
  lastY: 0,
  groundY: 40.0,
  feetY: 40.0,
  vx: 0, vz: 0,
  jumpHeld: false,
  stepPhase: 0, bobAmp: 0, dip: 0, roll: 0, lastSway: 0,
};

// soft synthesized footsteps (no audio files): a short filtered noise burst per step
let stepAudio = null, stepsMuted = false;
function ensureStepAudio() {
  if (stepAudio || !window.AudioContext) return;
  const ac = new AudioContext(), len = Math.floor(ac.sampleRate * 0.12), buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  stepAudio = { ac, buf };
}
function playStep(running) {
  if (!stepAudio || stepsMuted) return;
  const { ac, buf } = stepAudio, src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  src.buffer = buf; src.playbackRate.value = 0.8 + Math.random() * 0.35;
  f.type = 'bandpass'; f.frequency.value = (running ? 900 : 650) * (0.85 + Math.random() * 0.3); f.Q.value = 0.9;
  g.gain.value = running ? 0.09 : 0.055;
  src.connect(f).connect(g).connect(ac.destination); src.start();
}
const downRay = new THREE.Raycaster();
const wallRay = new THREE.Raycaster();
const downDir = new THREE.Vector3(0, -1, 0);
const rayOrigin = new THREE.Vector3();
const walkEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const zoneBoxes = []; // [{ group, box }] cached once on load for 10x faster Walk Mode raycasts!

const btnOrbit = document.getElementById('btnOrbit');
const btnWalk = document.getElementById('btnWalk');
const crosshairEl = document.getElementById('crosshair');
const walkBadgeEl = document.getElementById('walkBadge');
const locTagEl = document.getElementById('locTag');

function getNearbyZones(x, z, pad = 4.0) {
  const out = [];
  for (let i = 0; i < zoneBoxes.length; i++) {
    const zb = zoneBoxes[i];
    if (x >= zb.box.min.x - pad && x <= zb.box.max.x + pad && z >= zb.box.min.z - pad && z <= zb.box.max.z + pad) {
      out.push(zb.group);
    }
  }
  return out;
}

function sampleTerrainOnlyY(x, z) {
  rayOrigin.set(x, 480, z);   // above the highest terrain (Berkeley Lab tile peaks at y 401)
  downRay.set(rayOrigin, downDir);
  downRay.far = 600;
  const hits = downRay.intersectObjects([layers.terrain, layers.site], true);
  return hits.length > 0 ? hits[0].point.y : walkState.groundY;
}

function sampleGroundY(x, z, refY) {
  // Cast downward from refY + 1.45m (stair-height reach) against terrain, paths/3D stairs, and ONLY the nearby zone!
  const startY = (refY !== undefined ? refY : 160) + 1.45;
  rayOrigin.set(x, startY, z);
  downRay.set(rayOrigin, downDir);
  downRay.far = 60;
  const targets = [layers.terrain, layers.site, ...getNearbyZones(x, z, 3.0)];
  const hits = downRay.intersectObjects(targets, true);
  for (let i = 0; i < hits.length; i++) {
    const h = hits[i];
    // Accept walkable upward-facing surfaces (terrain, paths, stairs, terraces — ignore steep vertical wall grazing!)
    if (!h.face || h.face.normal.y > 0.35 || h.object.parent === layers.terrain) {
      return h.point.y;
    }
  }
  return sampleTerrainOnlyY(x, z);
}

const _wallDir = new THREE.Vector3();
const _wallN = new THREE.Vector3();
const _nMat = new THREE.Matrix3();
function tryHorizontalMove(x0, z0, feetY, dx, dz) {
  // Real 3D horizontal wall-collision with smooth wall-sliding so you NEVER walk inside hollow buildings!
  const dist = Math.hypot(dx, dz);
  if (dist < 1e-5) return [x0, z0];
  const zones = getNearbyZones(x0 + dx, z0 + dz, 3.5);
  if (!zones.length) return [x0 + dx, z0 + dz];

  const RADIUS = 0.58;
  _wallDir.set(dx / dist, 0, dz / dist);
  const checkHeights = [feetY + 0.78, feetY + 1.38];

  let hitWall = null;
  for (let hi = 0; hi < checkHeights.length; hi++) {
    rayOrigin.set(x0, checkHeights[hi], z0);
    wallRay.set(rayOrigin, _wallDir);
    wallRay.far = dist + RADIUS;
    const hits = wallRay.intersectObjects(zones, true);
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      if (!h.face) continue;
      _nMat.getNormalMatrix(h.object.matrixWorld);
      _wallN.copy(h.face.normal).applyMatrix3(_nMat).normalize();
      if (Math.abs(_wallN.y) < 0.52) { // vertical building wall or pier!
        hitWall = { hit: h, normal: _wallN.clone() };
        break;
      }
    }
    if (hitWall) break;
  }

  if (!hitWall) return [x0 + dx, z0 + dz];

  // Slide smoothly along the wall tangent instead of dead-stopping or entering the building!
  const nx = hitWall.normal.x, nz = hitWall.normal.z;
  const nLen = Math.hypot(nx, nz) || 1;
  const unx = nx / nLen, unz = nz / nLen;
  const dot = dx * unx + dz * unz;
  const sx = dx - dot * unx;
  const sz = dz - dot * unz;
  const sDist = Math.hypot(sx, sz);
  if (sDist < 1e-4) return [x0, z0];

  // Verify the slide path doesn't hit an inner corner
  _wallDir.set(sx / sDist, 0, sz / sDist);
  rayOrigin.set(x0, feetY + 1.15, z0);
  wallRay.set(rayOrigin, _wallDir);
  wallRay.far = sDist + RADIUS;
  const sHits = wallRay.intersectObjects(zones, true);
  for (let i = 0; i < sHits.length; i++) {
    if (sHits[i].face && Math.abs(sHits[i].face.normal.y) < 0.52) return [x0, z0];
  }
  return [x0 + sx, z0 + sz];
}

function syncWalkAnglesFromCamera() {
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);
  walkState.yaw = Math.atan2(-dir.x, -dir.z);
  walkState.pitch = Math.max(-1.35, Math.min(1.35, Math.asin(Math.max(-1, Math.min(1, dir.y)))));
}

function setWalkMode(on, dropPos = null, lookTarget = null) {
  const wasWalk = walkMode;
  walkMode = on;
  flyAnim = null;
  controls.enabled = !on;
  btnWalk.classList.toggle('on', on);
  btnOrbit.classList.toggle('on', !on);
  crosshairEl.hidden = !on;
  walkBadgeEl.hidden = !on;
  locTagEl.hidden = !on;
  // Tighter near-clip plane in Walk Mode so columns, benches & stairs never slice close up! (It stays at 0.16: the wall
  // collision stops you 0.58 m from a wall along your direction of travel, so walking at a slant you can still come
  // within a few cm of one.) In orbit mode updateOrbitNear() moves it with the camera's distance from the scene.
  camera.near = on ? 0.16 : 0.5;
  camera.fov = on ? WALK.fov : 46;
  camera.updateProjectionMatrix();

  if (on && player && isReady) {
    // PLAYER: third person, in front of Doe Library's north entrance unless a position is given
    crosshairEl.hidden = true;
    walkBadgeEl.innerHTML = 'Click to look around · <b>WASD</b> move · <b>Shift</b> run · <b>Space</b> jump · <b>E</b> get in/out · <b>V</b> view · <b>M</b> sound · <b>F</b> orbit';
    player.activate(dropPos, lookTarget);
    setPanelOpen(false);
    showToast('Walk mode — click to look around, WASD to move, E to get into a vehicle');
  } else if (on) {
    if (dropPos) {
      camera.position.set(dropPos[0], dropPos[1], dropPos[2]);
    } else if (camera.position.y > 110) {
      // Drop gracefully onto Campanile Way / Memorial Glade walkway if high in orbit!
      camera.position.set(controls.target.x, controls.target.y + 4, controls.target.z);
    }
    const tY = sampleTerrainOnlyY(camera.position.x, camera.position.z);
    let gy = sampleGroundY(camera.position.x, camera.position.z, tY);
    // If dropped on a tall rooftop (> 3.5m above terrain), place on Campanile Way open walkway!
    if (!dropPos && gy - tY > 3.5) {
      camera.position.set(-72, 40, 12);
      gy = sampleTerrainOnlyY(-72, 12);
    }
    walkState.groundY = gy;
    walkState.feetY = gy;
    camera.position.y = gy + EYE_HEIGHT;
    walkState.velY = 0;
    walkState.vx = walkState.vz = 0;
    walkState.bobAmp = walkState.dip = walkState.roll = walkState.lastSway = 0;
    walkState.grounded = true;
    if (lookTarget) {
      camera.lookAt(lookTarget[0], lookTarget[1], lookTarget[2]);
    }
    syncWalkAnglesFromCamera();
    setPanelOpen(false);
    showToast('Walk mode — click canvas to look around, WASD to walk');
  } else {
    if (player) player.deactivate();
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    const fwd = new THREE.Vector3();
    camera.getWorldDirection(fwd);
    controls.target.copy(camera.position).addScaledVector(fwd, 35);
    controls.update();
    // back from walking: swing round to the 'Campanile & glade' view (0.8 s), then the orbit controls are yours
    // (a preset, search hit or cinema that called us flies on from here: its flyTo replaces this one)
    const home = wasWalk && PRESETS.find((pr) => pr.label === 'Campanile & glade');
    if (home) flyTo(home.pos, home.target, 800);
    showToast('Orbit / fly mode');
  }
}

btnOrbit.onclick = () => setWalkMode(false);
btnWalk.onclick = () => setWalkMode(true);
// Appearance: from orbit mode this first drops you into walk mode, then opens the 'Your look' card with the live preview
document.getElementById('btnLook').onclick = () => {
  if (!player || !isReady) { showToast('Still loading the map'); return; }
  if (!walkMode) setWalkMode(true);
  setPanelOpen(false);
  player.openAppearance();
};

canvas.addEventListener('click', () => {
  if (walkMode) { ensureStepAudio(); if (stepAudio && stepAudio.ac.state === 'suspended') stepAudio.ac.resume(); }
  if (walkMode && document.pointerLockElement !== canvas && !(player && player.previewing)) {
    canvas.requestPointerLock?.();
  }
});
document.addEventListener('pointerlockchange', () => {
  if (!walkMode) return;
  const locked = document.pointerLockElement === canvas;
  if (player && player.active) {
    walkBadgeEl.innerHTML = (locked ? '' : 'Click to look around · ') + '<b>WASD</b> move · <b>Shift</b> run · <b>Space</b> jump · <b>E</b> get in/out · <b>V</b> view · <b>M</b> sound · <b>F</b> orbit';
    return;
  }
  walkBadgeEl.innerHTML = locked
    ? '<b>WASD</b> walk · <b>Shift</b> run · <b>Space</b> jump · <b>M</b> footsteps · <b>Esc</b> unlock cursor · <b>F</b> orbit'
    : 'Click viewport to look around · <b>WASD</b> walk · <b>Shift</b> run · <b>Space</b> jump · <b>M</b> footsteps · <b>F</b> orbit';
});

// Mouse look (both Pointer-Lock AND fallback click-drag!)
window.addEventListener('mousemove', (e) => {
  if (!walkMode) return;
  if (document.pointerLockElement === canvas) {
    walkState.yaw -= e.movementX * 0.0022;
    walkState.pitch = Math.max(-1.42, Math.min(1.42, walkState.pitch - e.movementY * 0.0022));
  } else if (walkState.dragging) {
    const dx = e.clientX - walkState.lastX;
    const dy = e.clientY - walkState.lastY;
    walkState.lastX = e.clientX;
    walkState.lastY = e.clientY;
    walkState.yaw -= dx * 0.004;
    walkState.pitch = Math.max(-1.42, Math.min(1.42, walkState.pitch - dy * 0.004));
  }
});
canvas.addEventListener('mousedown', (e) => {
  if (walkMode && e.button === 0) {
    walkState.dragging = true;
    walkState.lastX = e.clientX;
    walkState.lastY = e.clientY;
  }
});
window.addEventListener('mouseup', () => { walkState.dragging = false; });

let locTimer = 0;
function updateNearestLocation(dt) {
  if (!walkMode || !manifest) return;
  locTimer += dt;
  if (locTimer < 0.35) return;
  locTimer = 0;
  let best = null, bestD2 = 1e18;
  const cx = camera.position.x, cz = camera.position.z;
  for (const b of manifest.buildings) {
    const d2 = (b.x - cx) ** 2 + (b.z - cz) ** 2;
    if (d2 < bestD2) { bestD2 = d2; best = b; }
  }
  if (best) {
    const dist = Math.round(Math.sqrt(bestD2));
    const elev = Math.round(walkState.groundY + manifest.base_elevation_m);
    locTagEl.innerHTML = `${best.name}<small>${dist} m away · elev ${elev} m</small>`;
  }
}

function stepWalk(dt) {
  const ws = walkState;
  const fwd = new THREE.Vector3(-Math.sin(ws.yaw), 0, -Math.cos(ws.yaw));
  const right = new THREE.Vector3(Math.cos(ws.yaw), 0, -Math.sin(ws.yaw));
  const want = new THREE.Vector3();
  if (keys.has('w') || keys.has('arrowup')) want.add(fwd);
  if (keys.has('s') || keys.has('arrowdown')) want.sub(fwd);
  if (keys.has('d') || keys.has('arrowright')) want.add(right);
  if (keys.has('a') || keys.has('arrowleft')) want.sub(right);
  const running = keys.has('shift');
  if (want.lengthSq() > 0) want.normalize().multiplyScalar(running ? WALK.run : WALK.walk);
  // speed up and slow down like a body, not a cursor; almost no steering in the air
  const speeding = want.lengthSq() > ws.vx * ws.vx + ws.vz * ws.vz;
  let k = 1 - Math.exp(-(speeding ? WALK.accel : WALK.decel) * dt);
  if (!ws.grounded) k *= WALK.airControl;
  ws.vx += (want.x - ws.vx) * k;
  ws.vz += (want.z - ws.vz) * k;
  const sp = Math.hypot(ws.vx, ws.vz);

  // undo last frame's sideways sway before moving, so it never accumulates
  camera.position.x -= right.x * ws.lastSway;
  camera.position.z -= right.z * ws.lastSway;

  let moved = 0;
  if (sp > 0.01) {
    const [tx, tz] = tryHorizontalMove(camera.position.x, camera.position.z, ws.feetY, ws.vx * dt, ws.vz * dt);
    const bx = manifest?.bbox_xz || { xmin: -780, xmax: 800, zmin: -490, zmax: 420 };
    let cx = Math.max(bx.xmin + 8, Math.min(bx.xmax - 8, tx));
    let cz = Math.max(bx.zmin + 8, Math.min(bx.zmax - 8, tz));
    if (manifest?.lbnlBounds && cx < manifest.lbnlBounds.xmin + 8 && cz < -494) cz = -494;   // no terrain in the north-west corner
    const nextG = sampleGroundY(cx, cz, Math.max(ws.groundY, ws.feetY));
    if (nextG - ws.feetY <= WALK.stepUp) {
      moved = Math.hypot(cx - camera.position.x, cz - camera.position.z);
      camera.position.x = cx;
      camera.position.z = cz;
      ws.groundY = nextG;
    } else {
      ws.vx *= 0.2; ws.vz *= 0.2;        // a wall or a ledge too high to step onto
    }
  } else if (!ws.grounded) {
    ws.groundY = sampleGroundY(camera.position.x, camera.position.z, ws.feetY);
  }

  // jump (one per press) and real gravity
  if (!keys.has(' ')) ws.jumpHeld = false;
  if (ws.grounded && keys.has(' ') && !ws.jumpHeld) { ws.velY = WALK.jumpV; ws.grounded = false; ws.jumpHeld = true; }
  if (ws.grounded && ws.groundY < ws.feetY - WALK.stepUp) ws.grounded = false;    // walked off a ledge: fall
  if (ws.grounded) {
    ws.feetY += (ws.groundY - ws.feetY) * Math.min(1, dt * 14);                    // follow stairs and slopes smoothly
    ws.velY = 0;
  } else {
    ws.velY -= WALK.g * dt;
    ws.feetY += ws.velY * dt;
    if (ws.feetY <= ws.groundY) {
      if (ws.velY < -2.0) ws.dip = Math.min(0.16, -ws.velY * 0.03);              // knees give a little on landing
      ws.feetY = ws.groundY; ws.velY = 0; ws.grounded = true;
    }
  }

  // head-bob tied to the actual steps: a dip per footfall, a slow side-to-side sway, a hint of roll
  const stride = running ? WALK.strideRun : WALK.strideWalk;
  const prevPhase = ws.stepPhase;
  if (ws.grounded) ws.stepPhase += (moved / stride) * Math.PI;
  if (Math.floor(ws.stepPhase / Math.PI) !== Math.floor(prevPhase / Math.PI)) playStep(running);
  const targetAmp = ws.grounded ? Math.min(1, sp / WALK.walk) * (running ? 1.8 : 1) : 0;
  ws.bobAmp += (targetAmp - ws.bobAmp) * Math.min(1, dt * 6);
  const bobY = (0.5 - Math.abs(Math.sin(ws.stepPhase))) * 0.032 * ws.bobAmp;
  const sway = Math.sin(ws.stepPhase) * 0.018 * ws.bobAmp;
  ws.dip *= Math.exp(-7 * dt);
  ws.roll += (sway * 0.35 - ws.roll) * Math.min(1, dt * 8);

  walkEuler.set(ws.pitch, ws.yaw, ws.roll, 'YXZ');
  camera.quaternion.setFromEuler(walkEuler);
  camera.position.y = ws.feetY + EYE_HEIGHT + bobY - ws.dip;
  camera.position.x += right.x * sway;
  camera.position.z += right.z * sway;
  ws.lastSway = sway;

  // a slightly wider view when running
  const fovT = running && sp > 3 ? WALK.fovRun : WALK.fov;
  if (Math.abs(camera.fov - fovT) > 0.05) { camera.fov += (fovT - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix(); }
  updateNearestLocation(dt);
}

// Depth precision: the 24-bit depth buffer tells apart surfaces about z^2 / (near * 16.7 million) metres apart at
// distance z, so a near plane fixed at 0.5 m made faces a few cm apart flicker a few hundred metres away. In orbit/fly
// mode (and the cinema flight) the near plane is 2 % of the camera's distance from the scene (the smaller of its height
// above the ground and its distance to the orbit target), kept between 0.5 m and 20 m. The ground under the camera is
// sampled again only after it moves 2 m, and the projection is rebuilt only when the near plane changes by over 10 %.
const nearGround = { x: 1e9, z: 1e9, y: 40 };
function updateOrbitNear(useTarget) {
  const p = camera.position;
  if (isReady && Math.abs(p.x - nearGround.x) + Math.abs(p.z - nearGround.z) > 2) {
    nearGround.y = sampleTerrainOnlyY(p.x, p.z); nearGround.x = p.x; nearGround.z = p.z;
  }
  let d = p.y - nearGround.y;
  if (useTarget) d = Math.min(d, p.distanceTo(controls.target));
  const n = Math.min(20, Math.max(0.5, 0.02 * d));
  if (Math.abs(n - camera.near) > 0.1 * camera.near) { camera.near = n; camera.updateProjectionMatrix(); }
}

let flyAnim = null;
function flyTo(pos, target, durationMs = 750) {
  flyAnim = {
    start: performance.now(), duration: durationMs,
    p0: camera.position.clone(), p1: new THREE.Vector3(...pos),
    t0: controls.target.clone(), t1: new THREE.Vector3(...target),
  };
}

function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => { el.hidden = true; }, 2800);
}

// Panel, Cinema & UI bindings matching fauquexa.github.io toy.css conventions
const panel = document.getElementById('panel');
const openBtn = document.getElementById('openPanel');
const closeBtn = document.getElementById('closePanel');
const cinemaExit = document.getElementById('cinemaExit');

function setPanelOpen(open) {
  panel.classList.toggle('hidden', !open);
  openBtn.hidden = open;
}
closeBtn.onclick = () => setPanelOpen(false);
openBtn.onclick = () => setPanelOpen(true);

// ---- cinema: a slow, smooth flight on a closed loop over campus
const CINEMA_ROUTE = [      // x, z in local metres (x east, z south)
  [-205, -120], [-120, -122], [-40, -82], [38, 40], [120, 118], [230, 62], [400, 40], [560, -30], [690, 90],
  [600, 232], [440, 205], [300, 152], [150, 172], [20, 152], [-80, 202], [-130, 302], [-260, 302], [-380, 202],
  [-402, 62], [-332, -62],
];
const CINEMA_SPEED = 8.5;     // m/s
let cinema = null;            // { curve, length, s, blend, from: {pos, quat} }
function surfaceTopY(x, z) {
  rayOrigin.set(x, 400, z);
  downRay.set(rayOrigin, downDir);
  downRay.far = 520;
  const hits = downRay.intersectObjects([layers.terrain, ...getNearbyZones(x, z, 6)], true);
  return hits.length ? hits[0].point.y : sampleTerrainOnlyY(x, z);
}
function buildCinemaCurve() {
  const flat = new THREE.CatmullRomCurve3(CINEMA_ROUTE.map(([x, z]) => new THREE.Vector3(x, 0, z)), true, 'centripetal', 0.5);
  const L = flat.getLength(), N = Math.ceil(L / 10), req = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const p = flat.getPointAt(i / N);
    let r = Math.max(sampleTerrainOnlyY(p.x, p.z) + 38, surfaceTopY(p.x, p.z) + 24);   // above trees and roofs
    if (manifest) for (const b of manifest.buildings) {                                  // and every building close by
      const reach = Math.sqrt(b.area_m2) * 0.75 + 30;
      if (Math.abs(b.x - p.x) < reach && Math.abs(b.z - p.z) < reach) r = Math.max(r, b.y + 20);
    }
    req[i] = r;
  }
  // only ever raise the path: cap climbs and descents at 9 %, then max over +-40 m and average over +-30 m.
  // Every step keeps it above every required height, and the result rises and sinks gently
  const wrap = (i) => ((i % N) + N) % N, ds = L / N, G = 0.09 * ds, M = new Float32Array(N), H = new Float32Array(N);
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < 2 * N; i++) req[wrap(i)] = Math.max(req[wrap(i)], req[wrap(i - 1)] - G);
    for (let i = 2 * N; i > 0; i--) req[wrap(i)] = Math.max(req[wrap(i)], req[wrap(i + 1)] - G);
  }
  for (let i = 0; i < N; i++) { let m = -Infinity; for (let j = -4; j <= 4; j++) m = Math.max(m, req[wrap(i + j)]); M[i] = m; }
  for (let i = 0; i < N; i++) { let a = 0; for (let j = -3; j <= 3; j++) a += M[wrap(i + j)]; H[i] = a / 7; }
  const pts = [];
  for (let i = 0; i < N; i += 3) { const p = flat.getPointAt(i / N); pts.push(new THREE.Vector3(p.x, H[i], p.z)); }
  const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal', 0.5);
  return { curve, length: curve.getLength() };
}
const _cq = new THREE.Quaternion(), _cm = new THREE.Matrix4(), _cTarget = new THREE.Vector3();
function cinemaPose(s, outPos, outQuat) {
  const { curve, length } = cinema;
  const u = ((s / length) % 1 + 1) % 1, ua = (((s + 70) / length) % 1 + 1) % 1;
  curve.getPointAt(u, outPos);
  curve.getPointAt(ua, _cTarget);
  _cTarget.y -= 26;                                   // look ahead and a little down, at campus
  _cm.lookAt(outPos, _cTarget, THREE.Object3D.DEFAULT_UP);
  outQuat.setFromRotationMatrix(_cm);
}
function startCinemaFlight() {
  if (!cinema || !cinema.curve) {
    showToast('Plotting a flight over campus…');
    Object.assign(cinema || (cinema = {}), buildCinemaCurve());
  }
  // join the loop at the point nearest to where the camera is now, easing in from the current view
  const { curve, length } = cinema;
  let best = 0, bestD = Infinity;
  for (let i = 0; i < 400; i++) { const d = curve.getPointAt(i / 400).distanceToSquared(camera.position); if (d < bestD) { bestD = d; best = i / 400; } }
  cinema.s = best * length + 40;
  cinema.blend = 0;
  cinema.from = { pos: camera.position.clone(), quat: camera.quaternion.clone() };
  cinema.pos = new THREE.Vector3(); cinema.quat = new THREE.Quaternion(); cinema.smoothQuat = camera.quaternion.clone();
  cinema.active = true;
}
function stepCinema(dt) {
  const c = cinema;
  c.blend = Math.min(1, c.blend + dt / 6);              // six-second ease into the flight
  const e = c.blend * c.blend * (3 - 2 * c.blend);
  c.s += CINEMA_SPEED * dt * (0.25 + 0.75 * e);
  cinemaPose(c.s, c.pos, c.quat);
  c.smoothQuat.slerp(c.quat, Math.min(1, dt * 1.2));   // heading changes softly, never snaps
  camera.position.lerpVectors(c.from.pos, c.pos, e);
  _cq.copy(c.from.quat).slerp(c.smoothQuat, e);
  camera.quaternion.copy(_cq);
}
let cinemaTimer = null;
function setCinema(on) {
  document.body.classList.toggle('cinema', on);
  cinemaExit.hidden = !on;
  if (on) {
    cinemaExit.classList.add('show');
    clearTimeout(cinemaTimer);
    cinemaTimer = setTimeout(() => cinemaExit.classList.remove('show'), 2200);
    if (walkMode) setWalkMode(false);
    flyAnim = null;
    controls.enabled = false;
    if (camera.fov !== 46) { camera.fov = 46; camera.updateProjectionMatrix(); }
    startCinemaFlight();
  } else if (cinema && cinema.active) {
    cinema.active = false;
    controls.enabled = true;
    const fwd = new THREE.Vector3();
    camera.getWorldDirection(fwd);
    controls.target.copy(camera.position).addScaledVector(fwd, 60);
    controls.update();
  }
}
document.getElementById('btnCinema').onclick = () => setCinema(true);
cinemaExit.onclick = () => setCinema(false);
window.addEventListener('mousemove', () => {
  if (!document.body.classList.contains('cinema')) return;
  cinemaExit.classList.add('show');
  clearTimeout(cinemaTimer);
  cinemaTimer = setTimeout(() => cinemaExit.classList.remove('show'), 2000);
});

const presetWrap = document.getElementById('presets');
PRESETS.forEach((p) => {
  const b = document.createElement('button');
  b.textContent = p.label;
  b.onclick = () => {
    if (p.sun !== undefined) {
      document.getElementById('sunSlider').value = String(p.sun);
      updateSun(p.sun);
    }
    if (p.walk) {
      setWalkMode(true, p.pos, p.target);
    } else {
      if (walkMode) setWalkMode(false);
      flyTo(p.pos, p.target);
      showToast(p.label);
    }
  };
  presetWrap.appendChild(b);
});

document.getElementById('sunSlider').oninput = (e) => updateSun(parseFloat(e.target.value));
document.getElementById('chkSite').onchange = (e) => { layers.site.visible = e.target.checked; markShadows(); };
document.getElementById('chkProps').onchange = (e) => { layers.props.visible = e.target.checked; markShadows(); };
document.getElementById('chkTrees').onchange = (e) => { layers.trees.visible = e.target.checked; if (layers.lbnlTrees) layers.lbnlTrees.visible = e.target.checked; markShadows(); };
// LIFE: traffic & people (module in ./life/, started after the map is shown)
let life = null, lifeOn = true;
let lawn = null;
document.getElementById('chkLife').onchange = (e) => { lifeOn = e.target.checked; if (life) life.setEnabled(lifeOn); };
// PLAYER: third-person walking and driving (module in ./player/). Until it is in, walk mode is the first-person stepWalk.
let player = null;
const playerP = import('./player/player.js?v=15').then((m) => {
  player = m.createPlayer({
    THREE, scene, camera, renderer, canvas, keys, walkState, landmarks, markShadows, showToast,
    getColliderRoots: () => [layers.terrain, layers.site, ...zoneBoxes.map((zb) => zb.group)],
    sampleGround: (x, z, refY) => sampleGroundY(x, z, refY), terrainY: sampleTerrainOnlyY,
    getLife: () => life, playStep: (run) => playStep(run), getAudio: () => (stepAudio && !stepsMuted ? stepAudio.ac : null),
    headlight: spotPool[spotPool.length - 1], updateLocation: updateNearestLocation,
  });
  window.__PLAYER__ = player;
  return player;
}, (e) => { console.error('player', e); return null; });

const searchIn = document.getElementById('search');
const searchRes = document.getElementById('searchRes');
searchIn.addEventListener('input', () => {
  const q = searchIn.value.trim().toLowerCase();
  if (!q || !manifest) { searchRes.hidden = true; return; }
  const hits = manifest.buildings.filter((b) => b.name.toLowerCase().includes(q)).slice(0, 10);
  searchRes.innerHTML = '';
  if (!hits.length) { searchRes.hidden = true; return; }
  hits.forEach((b) => {
    const div = document.createElement('div');
    div.className = 'search-item';
    div.innerHTML = `<strong>${b.name}</strong><span>${b.height_m}m</span>`;
    div.onclick = () => {
      if (walkMode) setWalkMode(false);
      const dist = Math.max(52, Math.min(160, Math.sqrt(b.area_m2) * 2.0));
      flyTo([b.x - dist * 0.7, b.y + dist * 0.55, b.z + dist * 0.8], [b.x, (b.ground_y + b.y) * 0.5, b.z]);
      showToast(`${b.name} (${b.height_m} m)`);
      searchRes.hidden = true;
      searchIn.value = b.name;
    };
    searchRes.appendChild(div);
  });
  searchRes.hidden = false;
});

const keys = new Set();
window.addEventListener('keydown', (e) => {
  if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
  const k = e.key.toLowerCase();
  if (k === 'h') { setPanelOpen(panel.classList.contains('hidden')); return; }
  if (cinema && cinema.active && k !== 'escape') return;   // the flight flies itself
  if (k === 'f') { setWalkMode(!walkMode); return; }
  if (k === 'm' && walkMode) { stepsMuted = !stepsMuted; showToast(stepsMuted ? 'Footsteps off' : 'Footsteps on'); return; }
  if (k === 'escape' && document.body.classList.contains('cinema')) { setCinema(false); return; }
  if (walkMode && (k === ' ' || k.startsWith('arrow'))) e.preventDefault();
  keys.add(k);
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));

function stepKeyboard(dt) {
  if (!keys.size) return;
  const speed = (keys.has('shift') ? 240 : 72) * dt;
  const fwd = new THREE.Vector3();
  camera.getWorldDirection(fwd);
  fwd.y = 0;
  if (fwd.lengthSq() > 1e-6) fwd.normalize();
  const right = new THREE.Vector3().crossVectors(fwd, THREE.Object3D.DEFAULT_UP).normalize();
  const move = new THREE.Vector3();
  if (keys.has('w') || keys.has('arrowup')) move.addScaledVector(fwd, speed);
  if (keys.has('s') || keys.has('arrowdown')) move.addScaledVector(fwd, -speed);
  if (keys.has('d') || keys.has('arrowright')) move.addScaledVector(right, speed);
  if (keys.has('a') || keys.has('arrowleft')) move.addScaledVector(right, -speed);
  if (keys.has('e') || keys.has(' ')) move.y += speed * 0.75;
  if (keys.has('q') || keys.has('c')) move.y -= speed * 0.75;
  if (move.lengthSq() > 0) {
    camera.position.add(move);
    controls.target.add(move);
  }
}

async function loadBackdrop() {
  try {
    await quiet(4000);
    const t0 = performance.now();
    const m = await import('./backdrop.js?v=2');
    const bd = await m.initBackdrop({ bdScene, bdCamera, renderer, sky: skyUniforms, sun: sunLight, hemi: hemiLight, getHour: () => sunHourNow, base: `${ASSET_BASE}/output/backdrop/`, ver: '3' });
    await sliceInitTextures(bdScene);
    try { await renderer.compileAsync(bdScene, bdCamera); } catch (e) { /* compiled on first draw */ }
    backdrop = bd;
    console.log(`[load] backdrop in at ${Math.round(performance.now())} ms (${Math.round(performance.now() - t0)} ms of work after ${Math.round(t0)} ms)`);
  } catch (e) { console.error('backdrop', e); }
}

async function init() {
  const statusEl = document.getElementById('loadStatus');
  const barEl = document.getElementById('bar');
  const mark = (s) => console.log(`[load] ${s} at ${Math.round(performance.now())} ms`);
  // Everything downloads in parallel: the landmark scripts right away, the core models as soon as the manifest names
  // them, the trees and props (stage 2) at low priority once the core models are down, while the landmarks build.
  const landmarkMods = importLandmarks();
  // Hook (item 7): output/trees_cleared.json = { modules: { <id>: <module url> } } names the modules whose clearTrees is
  // already baked into trees.glb; they are skipped below. Absent file (404) = clear everything at run time, as before.
  const treesCleared = fetch(`${ASSET_BASE}/output/trees_cleared.json?v=${ASSET_VER}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  // Berkeley Lab (LBNL hill campus): terrain tile, roads, generic buildings and trees in output/lbnl/ (gen/build_lbnl.py); ?nolbnl=1 leaves it out
  const lbnlP = params.get('nolbnl') ? Promise.resolve(null) : fetch(`${ASSET_BASE}/output/lbnl/lbnl.json?v=${ASSET_VER}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  manifest = unstretchManifest(await fetch(`${ASSET_BASE}/output/manifest.json?v=${ASSET_VER}`).then((r) => r.json()));
  const lbnl = await lbnlP;
  if (lbnl) {
    manifest.zones = [...manifest.zones, { id: 'zone_lbnl', name: 'Berkeley Lab buildings', bounds_xz: lbnl.bounds_xz }];
    manifest.buildings.push(...lbnl.buildings.filter((b) => b.name));
    manifest.lbnlBounds = lbnl.bounds_xz;
    manifest.bbox_xz = { ...manifest.bbox_xz, xmax: lbnl.bounds_xz.xmax, zmin: lbnl.bounds_xz.zmin };
  }
  document.getElementById('statsLine').textContent =
    `${manifest.stats.total_buildings} buildings · ${manifest.stats.total_trees.toLocaleString()} botanical trees`;

  // Stage 1: Load terrain, roads/bridges, and all 8 building zones first (fast ~40 MB!)
  const coreTasks = [
    ['terrain', mcURL(`${ASSET_BASE}/output/terrain_clean.glb`), layers.terrain, false, true],
    ['roads & bridges', mcURL(`${ASSET_BASE}/output/site_features.glb`), layers.site, false, true],
    ...manifest.zones.map((z) => {
      const grp = new THREE.Group();
      grp.name = z.id;
      scene.add(grp);
      layers.zones[z.id] = grp;
      return [z.name, mcURL(`${ASSET_BASE}/output/zones/${z.id}.glb`), grp, true, true];
    }),
    ...(lbnl ? [   // the 6th entry: index it for walking and collisions once loaded
      ['Berkeley Lab terrain', mcURL(`${ASSET_BASE}/output/lbnl/terrain.glb`), layers.terrain, false, true, true],
      ['Berkeley Lab roads', mcURL(`${ASSET_BASE}/output/lbnl/site.glb`), layers.site, false, true, true],
    ] : []),
  ];

  const coreBufs = coreTasks.map(([, url]) => fetchGLB(url));
  const propsURL = mcURL(`${ASSET_BASE}/output/props.glb`), treesURL = mcURL(`${ASSET_BASE}/output/trees.glb`);
  // the tree materials' maps (18 small jpgs) start downloading with the trees file, not when the trees are parsed (live they used to
  // arrive after it and held the trees back by seconds)
  const TREE_MATS = ['tree_trunk', 'bark_pale', 'bark_redwood', 'foliage_oak', 'foliage_eucalyptus', 'foliage_redwood', 'foliage_london_plane', 'foliage_bright', 'foliage_autumn'];
  const lbnlTreesURL = `${ASSET_BASE}/output/lbnl/trees.glb`;   // not meshopt-packed: the packer check fails on mesh 6 UVs
  const stage2 = Promise.allSettled(coreBufs).then(() => { TREE_MATS.forEach((n) => loadTexPair(n)); return { props: fetchGLB(propsURL, 'low'), trees: fetchGLB(treesURL, 'low'), lbnlTrees: lbnl ? fetchGLB(lbnlTreesURL, 'low') : null }; });

  let done = 0;
  const texJobs = [];
  const addCore = async (i) => {
    const [label, url, grp, cast, recv] = coreTasks[i];
    statusEl.textContent = `Loading ${done + 1}/${coreTasks.length}: ${label}`;
    const added = await addGLB(coreBufs[i], url, grp, cast, recv);
    texJobs.push(added.textures);
    if (coreTasks[i][5]) buildBVH(added.scene);
    if (grp.name && grp.name.startsWith('zone_')) {
      grp.updateMatrixWorld(true);
      zoneBoxes.push({ group: grp, box: new THREE.Box3().setFromObject(grp) });
    }
    done += 1;
    barEl.style.width = `${Math.round((done / coreTasks.length) * 100)}%`;
  };
  await addCore(0);   // terrain
  await addCore(1);   // roads & bridges
  mark('terrain and roads in');
  const addZones = async () => { for (let i = 2; i < coreTasks.length; i++) await addCore(i); };

  statusEl.textContent = 'Placing hand-modelled landmarks';
  await loadLandmarks(landmarkMods, addZones, (text) => { statusEl.textContent = text; });
  await Promise.all(texJobs);
  mark('textures on');
  updateSun(parseFloat(document.getElementById('sunSlider').value));
  // compile every shader before the first frame, in parallel where the browser can (KHR_parallel_shader_compile),
  // instead of one after another inside that frame
  // round 2 (c): most of that already ran while the models were building; wait for those jobs, send any texture whose image
  // arrived late, then compile whatever is still missing (the programs of the whole scene)
  await Promise.all(warmJobs.splice(0));
  mark(`warm-up jobs done (${renderer.info.programs.length} programs so far)`);
  await sliceInitTextures(scene);
  try { await renderer.compileAsync(scene, camera); } catch (e) { /* the first frame compiles them instead */ }
  mark(`shaders compiled (${renderer.info.programs.length} programs)`);
  document.getElementById('loading').classList.add('done');
  isReady = true;
  renderer.shadowMap.needsUpdate = true;    // the shadow pass (and its depth shaders) happen here, behind the loading screen
  renderer.render(scene, camera);
  mark('first frame drawn');
  requestAnimationFrame(animate);
  mark('map shown');
  if (!params.get('nobackdrop')) loadBackdrop();   // the horizon comes in after the first view (backdrop.js)

  // Stage 2: street props & 3,414 botanical trees (already downloading) go in without blocking interaction
  showToast('Streaming street props & 3,414 botanical trees…');
  const bvhP = buildDeferredBVH();
  // LIFE: traffic, people, carts, scooters, the Hell Yeah guy. Started right after the map is shown (not awaited, and not
  // waiting for quiet() or the collision indexes): it reads baked ground heights (heights.bin); only if that file no longer
  // matches the graph does it sample them, and then it waits for whenIndexed first.
  import('./life/life.js?v=16').then((m) => m.startLife({
    THREE, scene, camera, renderer, walkState, enabled: lifeOn, whenIndexed: bvhP,
    isWalk: () => walkMode, getHour: () => sunHourNow,
    groundY: (x, z) => sampleGroundY(x, z, sampleTerrainOnlyY(x, z) - 0.3), terrainY: sampleTerrainOnlyY,
    getAudio: () => (walkMode && stepAudio && !stepsMuted ? stepAudio.ac : null),
  })).then((l) => { life = l; mark('life started'); }, (e) => console.error('life', e));
  bvhP.then((bvhMs) => mark(`collision indexes built (${bvhMs} ms of work)`));   // not awaited: the trees do not wait for the collision indexes
  const { props, trees, lbnlTrees } = await stage2;
  // trees first (chunked: each chunk shows as soon as it is uploaded, nearest first), then the street props
  await addGLB(trees, treesURL, layers.trees, true, true, true, true);
  mark('trees visible');
  if (lbnlTrees) {   // the Berkeley Lab trees: their own group (the tree bake and the tree checkbox know layers.trees only)
    layers.lbnlTrees = new THREE.Group(); layers.lbnlTrees.visible = layers.trees.visible; scene.add(layers.lbnlTrees);
    await addGLB(lbnlTrees, lbnlTreesURL, layers.lbnlTrees, true, true, true, true);
    mark('Berkeley Lab trees visible');
  }
  updateSun(parseFloat(document.getElementById('sunSlider').value));
  await addGLB(props, propsURL, layers.props, true, true, true);
  await carveAll(layers.props, landmarks.flatMap((L) => L.propsOps), yieldNow);
  mark('props in');
  // Each hand-built model removes the old trees that clip it. Most of that is baked into trees.glb; the rest (modules whose
  // url differs from the baked stamp) runs here, one module per quiet moment, with the trees already showing (a clipping
  // tree may be seen for a moment before it goes).
  const bakedClear = ((await treesCleared) || {}).modules;
  let clearWork = 0, slowest = '';
  for (const L of landmarks) {
    if (!L.mod.clearTrees) continue;
    if (bakedClear && bakedClear[L.id] && bakedClear[L.id] === L.url) continue;   // already cleared in the GLB
    await quiet(1500);   // the trees are showing: wait for a still moment, but not for more than 1.5 s each
    const t = performance.now();
    try { L.mod.clearTrees(layers.trees); } catch (e) { console.error('landmark trees', L.id, e); }
    const d = performance.now() - t; clearWork += d; if (!slowest || d > +slowest.split(' ')[1]) slowest = `${L.id} ${Math.round(d)}`;
    console.log(`[load] clearTrees ${L.id} ${Math.round(d)} ms`);
  }
  console.log(`[load] trees cleared (${Math.round(clearWork)} ms of work, slowest ${slowest} ms)`);
  markShadows();
  await bvhP;   // the collision indexes (started right after the map was shown) are part of "everything in"
  allLoaded = true;
  mark('everything in');
  if (!params.get('nograss')) import('./lawnlife/lawnlife.js?v=4').then((m) => { lawn = m.startLawn({ scene, camera, renderer, layers, walkState }); mark('lawn life started'); }, (e) => console.error('lawnlife', e));   // grass tufts, flowers, shrubs, mushrooms near the camera (lawnlife/)
  skyEnvLive = true;
  prebuildLandmarkVariants();
  playerP.then((p) => p && p.preload(idle));       // PLAYER: body, vehicles, collision index and shaders, in idle time
  showToast('Full UC Berkeley campus loaded');
}

let allLoaded = false;
window.__BERKELEY_READY__ = () => isReady;
window.__ALL_LOADED__ = () => allLoaded;
window.__SET_WALK__ = (on, pos, tgt) => setWalkMode(on, pos, tgt);
window.__BERKELEY__ = { get backdrop() { return backdrop; }, bdScene, bdCamera, get bdInfo() { return bdInfo; }, camera, renderer, walkState, scene, landmarks, keys, layers, flyTo, controls, stepWalk, stepCinema, Raycaster: THREE.Raycaster, Vector3: THREE.Vector3, get cinema() { return cinema; }, setCinema };   // for automated checks

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

let lastT = performance.now();
// Adaptive resolution: if the frame rate stays low, render fewer pixels (down to 60 % of the display's), and go back up
// when there is headroom. Keeps slow laptops smooth; fast machines never notice.
const MAX_PR = Math.min(window.devicePixelRatio || 1, 2), MIN_PR = Math.max(0.6, MAX_PR * 0.5);
let curPR = MAX_PR, prFrames = 0, prTime = 0, prHold = 0, prLow = 0, prHigh = 0, prDownT = 0;
function adaptResolution(frameMs) {
  if (document.hidden || frameMs > 250) return;              // tab switches and loading hitches don't count
  prFrames++; prTime += frameMs;
  if (prTime < 1500) return;
  const fps = 1000 * prFrames / prTime; prFrames = 0; prTime = 0;
  if (prHold > 0) { prHold--; return; }
  // Every change reallocates the canvas (a visible hitch of 20-150 ms), and walking/standing swings the frame rate
  // across both limits, so the old rules stepped down and up again every 3-15 s. Now: down after 2 slow windows in a
  // row (or at once under 25 fps), up only after 4 fast windows in a row and 40 s after the last step down.
  const nowMs = performance.now();
  prLow = fps < 40 ? prLow + 1 : 0; prHigh = fps > 57 ? prHigh + 1 : 0;
  let next = curPR;
  if (curPR > MIN_PR && (prLow >= 2 || fps < 25)) next = Math.max(MIN_PR, curPR - (fps < 25 ? 0.3 : 0.15));
  else if (curPR < MAX_PR && prHigh >= 4 && nowMs - prDownT > 40000) next = Math.min(MAX_PR, curPR + 0.1);
  if (next !== curPR) { if (next < curPR) prDownT = nowMs; curPR = next; prLow = prHigh = 0; renderer.setPixelRatio(curPR); renderer.setSize(window.innerWidth, window.innerHeight); prHold = 1; }
}

// The horizon is for looking at: the orbit camera stays over the campus (and the Berkeley Lab tile) and cannot be flown or
// panned out to it. The target is held inside the map's box; the camera may be 1.7 km beyond it (the 2.4 km orbit still fits)
// and no higher than 2.6 km.
function clampOrbitToCampus() {
  if (window.__NOCLAMP__) return;   // debugging: look at the horizon from outside
  const b = manifest?.bbox_xz || { xmin: -806, xmax: 1625, zmin: -1053, zmax: 430 };
  const t = controls.target, p = camera.position;
  const tx = Math.max(b.xmin, Math.min(b.xmax, t.x)), tz = Math.max(b.zmin, Math.min(b.zmax, t.z));
  if (tx !== t.x || tz !== t.z) { p.x += tx - t.x; p.z += tz - t.z; t.x = tx; t.z = tz; }
  const M = 1700;
  p.x = Math.max(b.xmin - M, Math.min(b.xmax + M, p.x)); p.z = Math.max(b.zmin - M, Math.min(b.zmax + M, p.z));
  if (p.y > 2600) p.y = 2600;
}
const _lastCamPos = new THREE.Vector3(), _lastCamQuat = new THREE.Quaternion();
function noteMotion() {   // the visitor is busy while keys are held, a flight runs, or the camera moved since the last frame
  if (keys.size || flyAnim || (cinema && cinema.active) || !_lastCamPos.equals(camera.position) || !_lastCamQuat.equals(camera.quaternion)) touchBusy();
  _lastCamPos.copy(camera.position); _lastCamQuat.copy(camera.quaternion);
}
function animate(now) {
  requestAnimationFrame(animate);
  if (allLoaded) adaptResolution(now - lastT);
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  skyUniforms.uTime.value = now * 0.001;
  if (waterMaterials.length) {
    const sh = 0.05 + 0.025 * Math.sin(now * 0.0025);
    for (let i = 0; i < waterMaterials.length; i++) waterMaterials[i].roughness = sh;
  }
  if (cinema && cinema.active) {
    stepCinema(dt);
    updateOrbitNear(false);
  } else if (walkMode) {
    if (player && player.active) player.update(dt, now); else stepWalk(dt);
  } else {
    if (flyAnim) {
      const u = Math.min(1, (now - flyAnim.start) / flyAnim.duration);
      const ease = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
      camera.position.lerpVectors(flyAnim.p0, flyAnim.p1, ease);
      controls.target.lerpVectors(flyAnim.t0, flyAnim.t1, ease);
      if (u >= 1) flyAnim = null;
    }
    stepKeyboard(dt);
    controls.update();
    clampOrbitToCampus();
    updateOrbitNear(true);
  }
  if (++lampTick % 20 === 0) updateLampLights();
  if (skyEnvDirty && now - skyEnvT > 150) { rebuildSkyEnvironment(); skyEnvDirty = false; skyEnvT = now; }
  if (shadowFrames > 0) { renderer.shadowMap.needsUpdate = true; shadowFrames--; }
  noteMotion();
  if (life) life.update(dt, now);   // LIFE: move traffic & people
  if (lawn) { try { lawn.update(dt, now); } catch (e) { console.error('lawnlife disabled', e); try { lawn.setLevel && lawn.setLevel(2); } catch (_) {} lawn = null; } }   // lawn life: tiles around the camera; an error turns it off instead of stopping the frame loop
  if (player) player.lateUpdate();  // PLAYER: headlight (after the lamp pool's update)
  renderer.render(scene, camera);
}

init().catch((err) => {
  console.error(err);
  document.getElementById('loadStatus').textContent = `Error: ${err.message}`;
});
