// Switzerland 3D, base-world prototype (Jungfrau region). Streams swisstopo terrain, imagery, vector tiles and buildings.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { lv95ToLocal, localToLV95 } from './geo.js';
import { U, SKY_VERT, SKY_FRAG } from './shaders.js';
import { Terrain, heightMat, reflection } from './terrain.js';

const Q = new URLSearchParams(location.search);
const $ = (id) => document.getElementById(id);

// ---------- renderer / scene ----------
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
const DPR = Math.min(devicePixelRatio, +(Q.get('dpr') || 1.25));
renderer.setPixelRatio(DPR);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
// front-to-back for opaque objects (every tile has its own material, so the default sort would ignore depth)
renderer.setOpaqueSort((a, b) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || a.z - b.z || a.id - b.id);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 5, 400000);

const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({
  uniforms: U, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.DoubleSide, depthWrite: false,
}));
sky.frustumCulled = false; sky.renderOrder = -1; scene.add(sky);

const terrain = new Terrain(scene, { maxSSE: +(Q.get('sse') || 4) });
window.terrain = terrain;

// optional layers, loaded as modules so the terrain works on its own
let buildings = null, forest = null;
import('./buildings.js').then((m) => { buildings = new m.Buildings(scene, renderer); window.buildings = buildings; }).catch((e) => console.warn('buildings', e));
import('./forest.js').then((m) => { forest = new m.Forest(scene, terrain); window.forest = forest; }).catch((e) => console.warn('forest', e));

// ---------- sun ----------
const DOY = 253;  // early September
function sunAt(hour) {
  const lat = 46.62 * Math.PI / 180, dec = 23.44 * Math.PI / 180 * Math.sin(2 * Math.PI * (284 + DOY) / 365);
  const solar = hour - 2 + 8.0 / 15, H = (solar - 12) * 15 * Math.PI / 180;
  const se = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H), el = Math.asin(se);
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(lat) - Math.tan(dec) * Math.cos(lat)) + Math.PI;
  return new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
}
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerpC = (a, b, t) => new THREE.Color().copy(a).lerp(b, t);
function setSun(hour) {
  const d = sunAt(hour); U.uSunDir.value.copy(d);
  const e = d.y, day = sstep(-0.02, 0.3, e), gold = sstep(0.01, 0.55, e);
  const sunC = lerpC(new THREE.Color(1.0, 0.36, 0.10), new THREE.Color(1.0, 0.94, 0.86), gold).multiplyScalar(3.3 * sstep(-0.035, 0.04, e));
  U.uSunCol.value.copy(sunC);
  U.uZenith.value.copy(lerpC(new THREE.Color(0.012, 0.018, 0.04), lerpC(new THREE.Color(0.09, 0.17, 0.38), new THREE.Color(0.08, 0.22, 0.58), gold), day));
  U.uHorizon.value.copy(lerpC(new THREE.Color(0.03, 0.035, 0.06), lerpC(new THREE.Color(0.62, 0.56, 0.58), new THREE.Color(0.60, 0.70, 0.84), gold), day));
  U.uAmbient.value.copy(lerpC(new THREE.Color(0.02, 0.025, 0.04), lerpC(new THREE.Color(0.30, 0.30, 0.40), new THREE.Color(0.40, 0.46, 0.58), gold), day));
  const hh = Math.floor(hour), mm = Math.round((hour - hh) * 60);
  $('sunLbl').textContent = `${hh}:${String(mm).padStart(2, '0')}`;
  hmDirty = true;
}
let hmDirty = true;

// ---------- presets (LV95 E, N, h) ----------
const PRESETS = {
  hero: { name: 'Grindelwald · Eiger, Mönch, Jungfrau', pos: [2646800, 1167000, 2250], at: [2643300, 1158700, 1650] },
  eiger: { name: 'Eiger north face', pos: [2644600, 1162100, 2500], at: [2643300, 1158700, 3150] },
  lauter: { name: 'Lauterbrunnen valley', pos: [2635300, 1164600, 1350], at: [2635900, 1156500, 1250] },
  interlaken: { name: 'Interlaken · lakes', pos: [2633300, 1162200, 3300], at: [2632500, 1171000, 560] },
  overview: { name: 'High overview', pos: [2648500, 1134500, 8200], at: [2640500, 1160500, 2200] },
};
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.08; controls.screenSpacePanning = false;
controls.maxPolarAngle = Math.PI * 0.495; controls.minDistance = 30; controls.maxDistance = 120000;
function goPreset(k) {
  const p = PRESETS[k];
  camera.position.set(...lv95ToLocal(p.pos[0], p.pos[1], p.pos[2]));
  controls.target.set(...lv95ToLocal(p.at[0], p.at[1], p.at[2]));
  camera.lookAt(controls.target); controls.update();
  if (fly.on) syncFlyFromCamera();
  $('locTag').innerHTML = `${p.name}<small>LV95 ${p.pos[0]} / ${p.pos[1]}</small>`; $('locTag').hidden = false;
}
const pres = $('presets');
for (const k in PRESETS) { const b = document.createElement('button'); b.textContent = PRESETS[k].name; b.onclick = () => goPreset(k); pres.appendChild(b); }

// ---------- fly mode ----------
const fly = { on: false, yaw: 0, pitch: 0, speed: 300, keys: new Set(), drag: false };
function syncFlyFromCamera() {
  const d = new THREE.Vector3(); camera.getWorldDirection(d);
  fly.yaw = Math.atan2(-d.x, -d.z); fly.pitch = Math.asin(d.y);
}
function setFly(on) {
  fly.on = on; controls.enabled = !on;
  $('btnOrbit').classList.toggle('on', !on); $('btnFly').classList.toggle('on', on);
  if (on) syncFlyFromCamera();
  else { const d = new THREE.Vector3(); camera.getWorldDirection(d); controls.target.copy(camera.position).addScaledVector(d, 3000); controls.update(); }
}
$('btnOrbit').onclick = () => setFly(false); $('btnFly').onclick = () => setFly(true);
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  const k = e.key.toLowerCase();
  if (k === 'f') setFly(!fly.on);
  else if (k === 'h') $('panel').classList.toggle('hidden');
  else if (k >= '1' && k <= '5') goPreset(Object.keys(PRESETS)[+k - 1]);
  fly.keys.add(k);
});
addEventListener('keyup', (e) => fly.keys.delete(e.key.toLowerCase()));
canvas.addEventListener('pointerdown', (e) => { if (fly.on) { fly.drag = true; canvas.setPointerCapture(e.pointerId); } });
canvas.addEventListener('pointerup', () => { fly.drag = false; });
canvas.addEventListener('pointermove', (e) => {
  if (!fly.on || !fly.drag) return;
  fly.yaw -= e.movementX * 0.0025; fly.pitch = Math.max(-1.5, Math.min(1.5, fly.pitch - e.movementY * 0.0025));
});
canvas.addEventListener('wheel', (e) => { if (fly.on) { fly.speed = Math.max(20, Math.min(20000, fly.speed * (e.deltaY > 0 ? 0.85 : 1.18))); e.preventDefault(); } }, { passive: false });
function stepFly(dt) {
  camera.rotation.set(fly.pitch, fly.yaw, 0, 'YXZ');
  const f = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion), r = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
  const v = new THREE.Vector3(), K = fly.keys, sp = fly.speed * (K.has('shift') ? 4 : 1);
  if (K.has('w')) v.add(f); if (K.has('s')) v.sub(f); if (K.has('d')) v.add(r); if (K.has('a')) v.sub(r);
  if (K.has('e') || K.has(' ')) v.y += 1; if (K.has('q')) v.y -= 1;
  camera.position.addScaledVector(v, sp * dt);
}

// ---------- shadow heightmap (terrain rendered from above) ----------
const HM = 2048, HM_SIZE = 64000;
const hmRT = new THREE.WebGLRenderTarget(HM, HM, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
const hmCam = new THREE.OrthographicCamera(-HM_SIZE / 2, HM_SIZE / 2, HM_SIZE / 2, -HM_SIZE / 2, 1, 20000);
const hmScene = new THREE.Scene(); hmScene.overrideMaterial = heightMat;
U.uHMap.value = hmRT.texture;
let hmVersion = -1, hmT = 0; const hmCenter = new THREE.Vector3(1e9, 0, 0);
function renderHeightmap(now) {
  const c = camera.position;
  const moved = Math.hypot(c.x - hmCenter.x, c.z - hmCenter.z) > 6000;
  if (!moved && (terrain.version === hmVersion || now - hmT < 1500)) return;
  hmT = now; hmVersion = terrain.version;
  const d = new THREE.Vector3(); camera.getWorldDirection(d); d.y = 0; d.normalize();
  hmCenter.set(c.x + d.x * 18000, 0, c.z + d.z * 18000);
  hmCam.position.set(hmCenter.x, 10000, hmCenter.z); hmCam.up.set(0, 0, -1); hmCam.lookAt(hmCenter.x, 0, hmCenter.z); hmCam.updateMatrixWorld();
  U.uHMapMat.value.multiplyMatrices(hmCam.projectionMatrix, hmCam.matrixWorldInverse);
  const meshes = [...terrain.drawn, ...terrain.hmCover];
  const parents = meshes.map((m) => m.parent);
  for (const m of meshes) { hmScene.add(m); m.visible = true; }
  const prevClear = renderer.getClearColor(new THREE.Color()), prevA = renderer.getClearAlpha();
  renderer.setRenderTarget(hmRT); renderer.setClearColor(new THREE.Color(-2000, 0, 0), 1); renderer.clear(); renderer.render(hmScene, hmCam);
  renderer.setRenderTarget(null); renderer.setClearColor(prevClear, prevA);
  meshes.forEach((m, i) => { parents[i].add(m); });
  for (const m of terrain.hmCover) m.visible = false;
  U.uHMapRect.value.w = 1;
}

// ---------- lake reflection ----------
const LAKES = [{ name: 'Thunersee', E: 2621000, N: 1174000, h: 557.8 }, { name: 'Brienzersee', E: 2640000, N: 1174500, h: 563.7 }];
const reflRT = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType });
const mirrorCam = new THREE.PerspectiveCamera();
reflection.tex.value = reflRT.texture;
function renderReflection() {
  const lv = localToLV95(camera.position.x, camera.position.z);
  let best = null, bd = 1e9;
  for (const L of LAKES) { const d = Math.hypot(L.E - lv.E, L.N - lv.N); if (d < bd) { bd = d; best = L; } }
  const wet = terrain.drawn.some((m) => m.userData.node.hasWater && m.userData.node.z >= 11);
  if (!best || bd > 30000 || !wet || $('chkRefl').checked === false) { reflection.on.value = 0; return; }
  const h = best.h;
  mirrorCam.copy(camera);
  mirrorCam.position.y = 2 * h - camera.position.y;
  const d = new THREE.Vector3(); camera.getWorldDirection(d); d.y = -d.y;
  mirrorCam.up.set(0, 1, 0); mirrorCam.lookAt(mirrorCam.position.clone().add(d));
  mirrorCam.updateMatrixWorld(); mirrorCam.projectionMatrix.copy(camera.projectionMatrix);
  reflection.mat.value.multiplyMatrices(mirrorCam.projectionMatrix, mirrorCam.matrixWorldInverse);
  U.uReflPass.value = 1; U.uWaterLevel.value = h;
  const w = Math.round(renderer.domElement.width / 2), hh = Math.round(renderer.domElement.height / 2);
  if (reflRT.width !== w || reflRT.height !== hh) reflRT.setSize(w, hh);
  const vis = [];
  if (buildings) { vis.push(buildings.group); }
  const prev = vis.map((g) => g.visible); vis.forEach((g) => { g.visible = false; });
  renderer.setRenderTarget(reflRT); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, mirrorCam);
  renderer.setRenderTarget(null);
  vis.forEach((g, i) => { g.visible = prev[i]; });
  U.uReflPass.value = 0; reflection.on.value = 1;
}

// ---------- UI ----------
const sunSlider = $('sunSlider');
sunSlider.oninput = () => setSun(+sunSlider.value);
$('snowSlider').oninput = () => { U.uSnowLine.value = +$('snowSlider').value; $('snowLbl').textContent = `${$('snowSlider').value} m`; };
$('hazeSlider').oninput = () => { U.uHaze.value = +$('hazeSlider').value; };
$('chkBld').onchange = () => { if (buildings) buildings.group.visible = $('chkBld').checked; };
$('chkTrees').onchange = () => { if (forest) forest.mat.visible = $('chkTrees').checked; };
$('closePanel').onclick = () => $('panel').classList.add('hidden');
setSun(+(Q.get('t') || sunSlider.value)); sunSlider.value = Q.get('t') || sunSlider.value;
goPreset(Q.get('view') || 'hero');
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

// ---------- loop ----------
const clock = new THREE.Clock();
const perf = { frames: 0, t0: performance.now(), fps: 0, ms: 0, calls: 0, tris: 0 };
window.perf = perf;
let loadDone = false;
function frame() {
  const dt = Math.min(clock.getDelta(), 0.1), now = performance.now();
  if (fly.on) stepFly(dt); else controls.update();
  // keep above ground, adapt near plane
  const g = terrain.heightAt(camera.position.x, camera.position.z);
  if (g != null && camera.position.y < g + 15) camera.position.y = g + 15;
  const agl = g != null ? camera.position.y - g : 1000;
  camera.near = Math.max(1, Math.min(60, agl * 0.04)); camera.updateProjectionMatrix();
  U.uCamPos.value.copy(camera.position); U.uTime.value = now / 1000;
  terrain.update(camera, renderer.domElement.height);
  buildings?.update(camera, agl);
  forest?.update(camera);
  if (U.uHMapRect.value.w === 0 || terrain.version !== hmVersion) renderHeightmap(now);
  renderReflection();
  renderer.info.reset(); renderer.info.autoReset = false;
  renderer.render(scene, camera);
  perf.calls = renderer.info.render.calls; perf.tris = renderer.info.render.triangles;
  perf.frames++;
  if (now - perf.t0 > 1000) {
    perf.fps = perf.frames * 1000 / (now - perf.t0); perf.ms = (now - perf.t0) / perf.frames; perf.frames = 0; perf.t0 = now;
    const s = terrain.stats;
    $('statsLine').textContent = `${perf.fps.toFixed(0)} fps · ${perf.calls} draws · ${(perf.tris / 1e6).toFixed(2)} M tris · ${s.tiles} tiles${buildings ? ` · ${buildings.count} bldg` : ''}${forest ? ` · ${(forest.total / 1000).toFixed(0)}k trees` : ''}`;
    const lv = localToLV95(camera.position.x, camera.position.z);
    $('posLine').textContent = `E ${lv.E.toFixed(0)} · N ${lv.N.toFixed(0)} · ${camera.position.y.toFixed(0)} m`;
  }
  if (!loadDone && terrain.stats.loaded > 20 && terrain.inflight === 0) { loadDone = true; $('loading').classList.add('done'); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
setTimeout(() => $('loading').classList.add('done'), 15000);

// ---------- test hooks ----------
window.goPreset = goPreset; window.setSun = (h) => { sunSlider.value = h; setSun(h); };
window.settled = () => terrain.inflight === 0 && !terrain.queue.size && (!buildings || buildings.loading === 0) && (!forest || !forest.busy);
// GPU-synchronised frame time (ms) over n frames, measured without the rAF cap
window.bench = (n = 30) => {
  const gl = renderer.getContext(), px = new Uint8Array(4);
  renderer.render(scene, camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const t0 = performance.now();
  for (let i = 0; i < n; i++) { terrain.update(camera, renderer.domElement.height); renderReflection(); renderer.render(scene, camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
  const ms = (performance.now() - t0) / n;
  renderer.info.reset(); renderer.render(scene, camera);
  return { ms: +ms.toFixed(2), calls: renderer.info.render.calls, tris: renderer.info.render.triangles, tiles: terrain.drawn.length, bldg: buildings?.count || 0, geoms: renderer.info.memory.geometries, textures: renderer.info.memory.textures };
};
