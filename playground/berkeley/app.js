import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { GLTFLoader } from 'three/addons/GLTFLoader.js';

const ASSET_BASE = './berkeley';
const params = new URLSearchParams(window.location.search);

const canvas = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x6da6de);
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
scene.add(new THREE.Mesh(new THREE.SphereGeometry(4200, 32, 20), skyMat));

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

function updateSun(hourFloat) {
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
  rebuildSkyEnvironment();

  const lampGlow = isNight ? 2.4 : (duskFactor * 1.8);
  lampMaterials.forEach((m) => { m.emissive.setHex(0xffc966); m.emissiveIntensity = 0.25 + lampGlow; });
  const winGlow = isNight ? 0.52 : (duskFactor * 0.24);
  glassMaterials.forEach((m) => { m.emissive.setHex(0xffcf82); m.emissiveIntensity = winGlow; });

  const h = Math.floor(hourFloat);
  const m = Math.round((hourFloat - h) * 60);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = ((h + 11) % 12) + 1;
  document.getElementById('sunLbl').textContent = `${h12}:${String(m).padStart(2, '0')} ${ampm}`;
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
    loadOne(`${ASSET_BASE}/textures/${matName}_albedo.jpg`, true),
    loadOne(`${ASSET_BASE}/textures/${matName}_normal.jpg`, false),
  ]).then(([albedo, normal]) => ({ albedo, normal }));
  pbrCache.set(matName, prom);
  return prom;
}

const NORMAL_SCALE = {
  terracotta_tile: 1.45, terracotta_dark: 1.45, red_brick: 1.25, warm_brick: 1.25,
  beaux_arts_granite: 1.05, campanile_granite: 1.05, brutalist_concrete: 1.05,
  terrain_game_grass: 1.15, grass_glade: 1.10, asphalt: 0.95, plaza_paver: 1.0,
};

async function upgradeMeshPBR(obj, cast, recv) {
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
    if (mname.startsWith('foliage_') && child.geometry) child.geometry.computeVertexNormals();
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

const layers = {
  terrain: new THREE.Group(),
  site: new THREE.Group(),
  props: new THREE.Group(),
  trees: new THREE.Group(),
  zones: {},
};
scene.add(layers.terrain, layers.site, layers.props, layers.trees);

const loader = new GLTFLoader();
let manifest = null;
let isReady = false;

function loadGLB(url, grp, cast, recv) {
  return new Promise((resolve, reject) => {
    loader.load(url, async (gltf) => {
      await upgradeMeshPBR(gltf.scene, cast, recv);
      grp.add(gltf.scene);
      resolve(gltf.scene);
    }, undefined, reject);
  });
}

const PRESETS = [
  { label: 'Campus overview', pos: [-540, 390, 520], target: [40, 48, -20] },
  { label: 'Campanile & glade', pos: [-145, 118, 128], target: [-18, 52, -16] },
  { label: 'Doe Memorial Library', pos: [-168, 52, -112], target: [-156, 51, -50] },
  { label: 'Sproul Plaza', pos: [-115, 48, 338], target: [-118, 46, 175] },
  { label: 'Memorial Stadium', pos: [410, 190, 285], target: [615, 76, 80] },
  { label: 'Hearst Mining', pos: [50, 96, -265], target: [165, 58, -172] },
  { label: 'Golden hour', pos: [-145, 112, 125], target: [-18, 52, -16], sun: 18.1 },
  { label: 'Campus at night', pos: [-112, 68, 92], target: [0, 62, -10], sun: 19.6 },
];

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

let cinemaTimer = null;
function setCinema(on) {
  document.body.classList.toggle('cinema', on);
  cinemaExit.hidden = !on;
  if (on) {
    cinemaExit.classList.add('show');
    clearTimeout(cinemaTimer);
    cinemaTimer = setTimeout(() => cinemaExit.classList.remove('show'), 2200);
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
    flyTo(p.pos, p.target);
    showToast(p.label);
  };
  presetWrap.appendChild(b);
});

document.getElementById('sunSlider').oninput = (e) => updateSun(parseFloat(e.target.value));
document.getElementById('chkSite').onchange = (e) => { layers.site.visible = e.target.checked; };
document.getElementById('chkProps').onchange = (e) => { layers.props.visible = e.target.checked; };
document.getElementById('chkTrees').onchange = (e) => { layers.trees.visible = e.target.checked; };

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
  if (k === 'escape' && document.body.classList.contains('cinema')) { setCinema(false); return; }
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

async function init() {
  const statusEl = document.getElementById('loadStatus');
  const barEl = document.getElementById('bar');
  manifest = await fetch(`${ASSET_BASE}/output/manifest.json`).then((r) => r.json());
  document.getElementById('statsLine').textContent =
    `${manifest.stats.total_buildings} buildings · ${manifest.stats.total_trees.toLocaleString()} botanical trees`;

  // Stage 1: Load terrain, roads/bridges, and all 8 building zones first (fast ~40 MB!)
  const coreTasks = [
    ['terrain', `${ASSET_BASE}/output/terrain_clean.glb`, layers.terrain, false, true],
    ['roads & bridges', `${ASSET_BASE}/output/site_features.glb`, layers.site, false, true],
    ...manifest.zones.map((z) => {
      const grp = new THREE.Group();
      grp.name = z.id;
      scene.add(grp);
      layers.zones[z.id] = grp;
      return [z.name, `${ASSET_BASE}/output/zones/${z.id}.glb`, grp, true, true];
    }),
  ];

  let done = 0;
  for (const [label, url, grp, cast, recv] of coreTasks) {
    statusEl.textContent = `Loading ${done + 1}/${coreTasks.length}: ${label}`;
    await loadGLB(url, grp, cast, recv);
    done += 1;
    barEl.style.width = `${Math.round((done / coreTasks.length) * 100)}%`;
  }

  updateSun(parseFloat(document.getElementById('sunSlider').value));
  document.getElementById('loading').classList.add('done');
  isReady = true;
  renderer.render(scene, camera);
  requestAnimationFrame(animate);

  // Stage 2: Progressively stream street props & 3,414 botanical trees without blocking interaction!
  showToast('Streaming street props & 3,414 botanical trees…');
  await loadGLB(`${ASSET_BASE}/output/props.glb`, layers.props, true, true);
  updateSun(parseFloat(document.getElementById('sunSlider').value));
  await loadGLB(`${ASSET_BASE}/output/trees.glb`, layers.trees, true, true);
  showToast('Full UC Berkeley campus loaded');
}

window.__BERKELEY_READY__ = () => isReady;

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

let lastT = performance.now();
function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastT) / 1000);
  lastT = now;
  skyUniforms.uTime.value = now * 0.001;
  if (waterMaterials.length) {
    const sh = 0.05 + 0.025 * Math.sin(now * 0.0025);
    for (let i = 0; i < waterMaterials.length; i++) waterMaterials[i].roughness = sh;
  }
  if (flyAnim) {
    const u = Math.min(1, (now - flyAnim.start) / flyAnim.duration);
    const ease = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
    camera.position.lerpVectors(flyAnim.p0, flyAnim.p1, ease);
    controls.target.lerpVectors(flyAnim.t0, flyAnim.t1, ease);
    if (u >= 1) flyAnim = null;
  }
  stepKeyboard(dt);
  controls.update();
  renderer.render(scene, camera);
}

init().catch((err) => {
  console.error(err);
  document.getElementById('loadStatus').textContent = `Error: ${err.message}`;
});
