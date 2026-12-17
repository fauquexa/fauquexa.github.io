// Switzerland 3D, base-world prototype (Jungfrau region). Streams swisstopo terrain, imagery, vector tiles and buildings.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { lv95ToLocal, localToLV95 } from './geo.js';
import { U } from './shaders.js';
import { Terrain, heightMat, heightMatLow, coverDrop, reflection } from './terrain.js?v=59';
import { Stage, sstep } from './stage.js?v=23';
import { Perf } from './perf.js?v=2';   // perf agent: frame pacing, resolution governor, warm-up, shared scheduler (scheduler.js)

const Q = new URLSearchParams(location.search);
const $ = (id) => document.getElementById(id);

// ---------- lab mode: the real app restricted to a box (?lab=<area>&layers=terrain,meadow,fields,forest,buildings,roads,labels) ----------
// Served by SCRATCH/swiss/ground/labserve.py, swisstopo requests come from the local tile cache (see switzerland.html).
const LABS = {
  preview: { box: [2641000, 1157000, 2650000, 1168000], cams: [
    { name: 'Grindelwald · Eiger, Mönch, Jungfrau', p: [2647850, 1169490, 2430], a: [2643300, 1158700, 1650] },
    { name: 'Eiger north face', p: [2644600, 1162100, 2500], a: [2643300, 1158700, 3150] },
    { name: 'Ischmeer', p: [2649100, 1164200, 2300], a: [2649500, 1159500, 1700] },
    { name: 'Grindelwald village', p: [2646700, 1163200, 150], a: [2646000, 1163900, 0], rel: 1 },
    { name: 'Fields', p: [2647600, 1163300, 200], a: [2647900, 1163900, 0], rel: 1 },
    { name: 'Meadow', p: [2647800, 1164300, 20], a: [2647780, 1164328, 0], rel: 1 },
    { name: 'Valley from above', p: [2648800, 1160800, 2550], a: [2645600, 1164600, 1050] } ] },
  grindelwald: { box: [2644400, 1162600, 2648400, 1165200], cams: [
    { name: 'village150', p: [2646700, 1163200, 150], a: [2646000, 1163900, 0], rel: 1 },
    // regression: house shadows (street level from the shadow side, 80 m top-down, 600 m)
    { name: 'house2m', p: [2645862, 1163690, 2], a: [2645900, 1163650, 5], rel: 1 },
    { name: 'housetop', p: [2645900, 1163652, 90], a: [2645900, 1163650, 0], rel: 1 },
    { name: 'house600', p: [2645350, 1164250, 600], a: [2645900, 1163650, 0], rel: 1 },
    { name: 'big1', p: [2645584, 1163954, 12], a: [2645549, 1163989, 5], rel: 1 },
    { name: 'meadow20', p: [2647800, 1164300, 20], a: [2647780, 1164328, 0], rel: 1 },
    { name: 'meadow60', p: [2647800, 1164300, 60], a: [2647100, 1164500, 35], rel: 1 },
    { name: 'topdown', p: [2645400, 1163760, 1330], a: [2645400, 1163862, 1024] },
    { name: 'valley1500', p: [2648800, 1160800, 2550], a: [2645600, 1164600, 1050] },
    { name: 'fields200', p: [2647600, 1163300, 200], a: [2647900, 1163900, 0], rel: 1 } ] },
  hero: { box: [2641000, 1157000, 2650000, 1168000], cams: [
    { name: 'hero', p: [2647850, 1169490, 2430], a: [2643300, 1158700, 1650] } ] },
  eiger: { box: [2641800, 1157600, 2650000, 1162600], cams: [
    { name: 'eiger', p: [2644600, 1162100, 2500], a: [2643300, 1158700, 3150] },
    { name: 'eigerwall', p: [2643900, 1160700, 2350], a: [2643300, 1159200, 2900] },
    { name: 'ischmeer', p: [2649100, 1164200, 2300], a: [2649500, 1159500, 1700] },
    { name: 'rockclose', p: [2643350, 1159950, 160], a: [2642750, 1159250, 260], rel: 1 } ] },
  forest: { box: [2646600, 1164400, 2649200, 1166600], cams: [
    { name: 'forest300', p: [2647200, 1164700, 300], a: [2648200, 1165600, 0], rel: 1 },
    { name: 'forest40', p: [2648000, 1165400, 40], a: [2648300, 1165700, 0], rel: 1 } ] },
  interlaken: { box: [2630500, 1168500, 2634500, 1171500], cams: [
    { name: 'interlaken400', p: [2631300, 1168300, 400], a: [2632600, 1170300, 0], rel: 1 },
    { name: 'junction60', p: [2632000, 1170000, 60], a: [2632400, 1170400, 0], rel: 1 } ] },
};
const LAB = LABS[Q.get('lab')] || LABS.preview;   // preview snapshot: current-algorithm area only
const LAYERS = new Set((Q.get('layers') || (false ? '' : 'terrain,meadow,fields,forest,buildings,roads,labels')).split(','));
window.LAB = LAB;

// ---------- stage: renderer, grade, lens, sun, sky, baked terrain light (stage.js) ----------
const canvas = $('gl');
const stage = new Stage(canvas, Q); window.stage = stage; stage.heightMatLow = heightMatLow; stage.coverDrop = coverDrop; window.__heightMat = heightMat;
const { renderer, scene, camera } = stage;

const terrain = new Terrain(scene, { maxSSE: +(Q.get('sse') || 4), box: LAB?.box });
window.terrain = terrain;

// optional layers, loaded as modules so the terrain works on its own
let buildings = null, forest = null;
// buildings: v2 generators for every building (class-based roofs, no photo); ?bldg=1 = the old photo-roof v1 for comparison
if (LAYERS.has('buildings')) (Q.get('bldg') !== '1' ? import('./buildings2.js?v=3').then((m) => new m.Buildings2(scene, renderer)) : import('./buildings.js?v=5').then((m) => new m.Buildings(scene, renderer))).then((b) => { buildings = b; window.buildings = b; }).catch((e) => console.warn('buildings', e));
let fields = null;   // ground agent: hay bales + maize rows near the camera
if (LAYERS.has('fields')) import('./fields.js?v=5').then((m) => { fields = new m.Fields(scene, terrain); window.fields = fields; }).catch((e) => console.warn('fields', e));
let meadow = null;   // ground agent: grass tufts, flowers, butterflies, shrubs, stones near the camera
if (LAYERS.has('meadow')) import('./meadowlife.js?v=20').then((m) => { meadow = new m.MeadowLife(scene, terrain, camera); }).catch((e) => console.warn('meadowlife', e));
if (LAYERS.has('forest')) import('./forest.js?v=12').then((m) => { forest = new m.Forest(scene, terrain, renderer); window.forest = forest; }).catch((e) => console.warn('forest', e));
let roads = null;   // roads agent: road surfaces, rails, paths, markings, street furniture (?roads=0 to hide)
if (Q.get('roads') !== '0' && LAYERS.has('roads')) import('./roads.js?v=13').then((m) => { roads = new m.Roads(scene, terrain); window.roads = roads; }).catch((e) => console.warn('roads', e));
let labels = null;   // labels agent: peak/town/lake annotations from swissNAMES3D (key L)
if (LAYERS.has('labels')) import('./labels.js?v=3').then((m) => { labels = new m.Labels(renderer); window.labels = labels; }).catch((e) => console.warn('labels', e));

// ---------- sun (stage.js) ----------
function setSun(hour) {
  stage.setSun(hour);
  const hh = Math.floor(hour), mm = Math.round((hour - hh) * 60);
  $('sunLbl').textContent = `${hh}:${String(mm).padStart(2, '0')}`;
}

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
  const p = PRESETS[k], B = 1.3;   // pulled back for the narrower lens
  camera.position.set(...lv95ToLocal(p.at[0] + (p.pos[0] - p.at[0]) * B, p.at[1] + (p.pos[1] - p.at[1]) * B, p.at[2] + (p.pos[2] - p.at[2]) * B));
  controls.target.set(...lv95ToLocal(p.at[0], p.at[1], p.at[2]));
  camera.lookAt(controls.target); controls.update();
  if (fly.on) syncFlyFromCamera();
  $('locTag').innerHTML = `${p.name}<small>LV95 ${p.pos[0]} / ${p.pos[1]}</small>`; $('locTag').hidden = false;
}
const pres = $('presets');
LAB.cams.forEach((c, i) => { const b = document.createElement('button'); b.textContent = c.name; b.onclick = () => goCam(i); pres.appendChild(b); });

// ---------- fly mode ----------
const fly = { on: false, yaw: 0, pitch: 0, speed: 60, keys: new Set(), drag: false };
window.__fly = fly; window.__setFly = (on) => setFly(on);   // scripted fly-throughs (lag tests)
function syncFlyFromCamera() {
  const d = new THREE.Vector3(); camera.getWorldDirection(d);
  fly.yaw = Math.atan2(-d.x, -d.z); fly.pitch = Math.asin(d.y);
}
function setFly(on) {
  fly.on = on; controls.enabled = !on; $('spdTag').hidden = !on;
  $('btnOrbit').classList.toggle('on', !on); $('btnFly').classList.toggle('on', on);
  if (on) syncFlyFromCamera();
  else { const d = new THREE.Vector3(); camera.getWorldDirection(d); controls.target.copy(camera.position).addScaledVector(d, 3000); controls.update(); }
}
$('btnOrbit').onclick = () => setFly(false); $('btnFly').onclick = () => setFly(true);
addEventListener('keydown', (e) => {
  if (/INPUT|TEXTAREA/.test(e.target.tagName)) return;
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
canvas.addEventListener('wheel', (e) => { if (fly.on) { fly.speed = Math.max(3, Math.min(20000, fly.speed * (e.deltaY > 0 ? 0.85 : 1.18))); e.preventDefault(); } }, { passive: false });
function stepFly(dt) {
  camera.rotation.set(fly.pitch, fly.yaw, 0, 'YXZ');
  const f = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion), r = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
  const v = new THREE.Vector3(), K = fly.keys, sp = fly.speed * (K.has('shift') ? 4 : 1);
  if (K.has('w')) v.add(f); if (K.has('s')) v.sub(f); if (K.has('d')) v.add(r); if (K.has('a')) v.sub(r);
  if (K.has('e') || K.has(' ')) v.y += 1; if (K.has('q')) v.y -= 1;
  camera.position.addScaledVector(v, sp * dt);
  const kmh = `${Math.round(sp * 3.6)} km/h`;
  if (spdTag.textContent !== kmh) spdTag.textContent = kmh;
}
const spdTag = $('spdTag');

// ---------- shadow heightmaps + baked terrain light: stage.update() ----------

// ---------- lake reflection ----------
const LAKES = [{ name: 'Thunersee', E: 2621000, N: 1174000, h: 557.8 }, { name: 'Brienzersee', E: 2640000, N: 1174500, h: 563.7 }];
const reflRT = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType });
const mirrorCam = new THREE.PerspectiveCamera();
reflection.tex.value = reflRT.texture;
let reflFrame = 0;
function renderReflection() {
  const lv = localToLV95(camera.position.x, camera.position.z);
  let best = null, bd = 1e9;
  for (const L of LAKES) { const d = Math.hypot(L.E - lv.E, L.N - lv.N); if (d < bd) { bd = d; best = L; } }
  // by position, not view: drawn + out-of-view loaded tiles (turning must not switch the mirror pass on and off)
  const wet = terrain.drawn.some((m) => m.userData.node.hasWater && m.userData.node.z >= 11) || terrain.hmCover.some((m) => m.userData.node.hasWater && m.userData.node.z >= 11);
  if ((reflFrame = (reflFrame + 1) % 2) === 1 && reflection.on.value) return;   // mirror every 2nd frame
  // skipped when no lake / river tile is in view (GPU and CPU work only: nothing is uploaded or built for it)
  const inView = wet && terrain.drawn.some((m) => m.userData.node.hasWater && m.userData.node.z >= 11);
  if (!best || bd > 30000 || !inView || $('chkRefl').checked === false) { reflection.on.value = 0; return; }
  const h = best.h;
  mirrorCam.copy(camera);
  mirrorCam.position.y = 2 * h - camera.position.y;
  const d = new THREE.Vector3(); camera.getWorldDirection(d); d.y = -d.y;
  mirrorCam.up.set(0, 1, 0); mirrorCam.lookAt(mirrorCam.position.clone().add(d));
  mirrorCam.updateMatrixWorld(); mirrorCam.projectionMatrix.copy(camera.projectionMatrix);
  reflection.mat.value.multiplyMatrices(mirrorCam.projectionMatrix, mirrorCam.matrixWorldInverse);
  U.uReflPass.value = 1; U.uWaterLevel.value = h;
  const w = Math.round(renderer.domElement.width / 3), hh = Math.round(renderer.domElement.height / 3);   // the water ripples blur it anyway
  if (reflRT.width !== w || reflRT.height !== hh) reflRT.setSize(w, hh);
  const vis = [];
  for (const g of [buildings?.group, meadow?.root, roads?.group, scene.getObjectByName('streetFurniture'), scene.getObjectByName('fields')]) if (g) vis.push(g);   // small near layers: not worth a mirror
  const prev = vis.map((g) => g.visible); vis.forEach((g) => { g.visible = false; });
  renderer.setRenderTarget(reflRT); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, mirrorCam);
  renderer.setRenderTarget(null);
  vis.forEach((g, i) => { g.visible = prev[i]; });
  U.uReflPass.value = 0; reflection.on.value = 1;
}

// ---------- UI ----------
const sunSlider = $('sunSlider');
sunSlider.oninput = () => setSun(+sunSlider.value);
$('snowSlider').oninput = () => { stage.applyLook({ snowLine: +$('snowSlider').value }); $('snowLbl').textContent = `${$('snowSlider').value} m`; };
$('hazeSlider').oninput = () => { stage.applyLook({ haze: +$('hazeSlider').value }); };
$('chkBld').onchange = () => { if (buildings) buildings.group.visible = $('chkBld').checked; };
$('chkTrees').onchange = () => { if (forest) forest.mat.visible = $('chkTrees').checked; };
if ($('chkRoads')) $('chkRoads').onchange = () => roads?.setVisible($('chkRoads').checked);   // roads agent
$('closePanel').onclick = () => $('panel').classList.add('hidden');
{ const h0 = +(Q.get('t') || stage.look.hour); setSun(h0); sunSlider.value = h0; }
// preview: start at the first preview camera (goCam below)
if (Q.has('tweak')) stage.tweakPanel((k) => { if (k === 'hour') sunSlider.value = stage.look.hour; if (k === 'grassDensity' && meadow) { clearTimeout(window.__gd); window.__gd = setTimeout(() => meadow.setLevel(meadow.qi), 300); } });
// lab cameras: keys 1..n (instead of the presets), window.goCam(i); heights with rel are above ground
function goCam(i) {
  const c = LAB.cams[i]; let h = c.p[2], h2 = c.a[2];
  if (c.rel) { const [x, , z] = lv95ToLocal(c.p[0], c.p[1], 0), [x2, , z2] = lv95ToLocal(c.a[0], c.a[1], 0); h += terrain.heightAt(x, z) ?? 1100; h2 += terrain.heightAt(x2, z2) ?? 1100; }
  window.goView(c.p[0], c.p[1], h, c.a[0], c.a[1], h2); window.cam = i;
}
if (LAB) { window.goCam = goCam; window.CAMS = LAB.cams; addEventListener('keydown', (e) => { if (/INPUT|TEXTAREA/.test(e.target.tagName)) return; if (e.key >= '1' && e.key <= '9' && +e.key <= LAB.cams.length) { e.stopImmediatePropagation(); goCam(+e.key - 1); } }, true); setTimeout(() => goCam(+(Q.get('cam') || 0)), 0); }

// ---------- perf agent (perf.js): pacing, governor, pre-warm, one shared per-frame work budget (window.sched) ----------
const pf = new Perf({ renderer, scene, camera, terrain, stage, reflRT });
setTimeout(function pw() { if (performance.now() > 40000 || (window.settled && window.settled())) pf.prewarm(); else setTimeout(pw, 1000); }, 3000);

// ---------- loop ----------
const clock = new THREE.Clock();
const perf = { frames: 0, t0: performance.now(), fps: 0, ms: 0, calls: 0, tris: 0 };
window.perf = perf;
let loadDone = false;
// optional layers run guarded: an exception disables only that layer's update (logged once), never the whole frame
const guardOff = new Set();
function guard(name, f) { if (guardOff.has(name)) return; try { f(); } catch (e) { guardOff.add(name); console.error(`[${name}] update failed, layer paused:`, e); } }
// hitch log for playtests on real hardware: every frame over 40 ms (rAF interval) with the CPU time of each layer update
// that ran in it and what the stage baked. window.perfLog.worst = top 30; perfLog.dump() prints a table.
const perfLog = window.perfLog = { worst: [], n: 0, last: 0, dump() { console.table(this.worst.map((w) => ({ t: w.t, dt: w.dt, ...w.cpu, stage: w.stage.join(' ') }))); return this.worst; } };
const _lt = {}; const lap = (k, t) => { const n = performance.now(); _lt[k] = +(n - t).toFixed(1); return n; };
function frame() {
  if (pf.skip()) { requestAnimationFrame(frame); return; }   // [perf] 60 fps cap, ~30 fps when still and loaded
  const dt = Math.min(clock.getDelta(), 0.1), now = performance.now();
  if (fly.on) stepFly(dt); else controls.update();
  { const B = LAB.box, C = 2000, p = camera.position, x0 = B[0] - 2645000 - C, x1 = B[2] - 2645000 + C, z0 = -(B[3] - 1160000) - C, z1 = -(B[1] - 1160000) + C;   // stay near the preview area
    p.x = Math.min(x1, Math.max(x0, p.x)); p.z = Math.min(z1, Math.max(z0, p.z)); p.y = Math.min(7000, p.y); }
  // keep above ground, adapt near plane
  const g = terrain.heightAt(camera.position.x, camera.position.z);
  const minAGL = +(Q.get('minagl') || (LAB ? 1.7 : 15));
  if (g != null && camera.position.y < g + minAGL) camera.position.y = g + minAGL;
  const agl = g != null ? camera.position.y - g : 1000;
  camera.near = Math.max(LAB ? 0.3 : 1, Math.min(60, agl * 0.04)); camera.updateProjectionMatrix();
  U.uCamPos.value.copy(camera.position); U.uTime.value = now / 1000;
  pf.begin(now);   // [perf] turn detection for the scheduler
  let t = performance.now(); stage.tags = [];
  terrain.update(camera, pf.lodHeight()); t = lap('terrain', t);   // [perf] LOD by the nominal height, not the governor's scale
  guard('bldg', () => buildings?.update(camera, agl)); t = lap('bldg', t);
  guard('forest', () => forest?.update(camera)); t = lap('forest', t);
  guard('fields', () => fields?.update(camera)); t = lap('fields', t);
  guard('meadow', () => meadow?.update()); t = lap('meadow', t);
  guard('roads', () => roads?.update(camera, agl)); t = lap('roads', t);
  guard('stage', () => stage.update(terrain, heightMat, now, agl)); t = lap('stage', t);
  pf.sched.run(); t = lap('sched', t);   // [perf] queued background jobs, inside the shared budget
  renderReflection(); t = lap('refl', t);
  renderer.info.reset(); renderer.info.autoReset = false;
  renderer.render(scene, camera); t = lap('render', t);
  if (perfLog.last) {
    const fdt = now - perfLog.last; perfLog.n++;
    if (fdt > 40 && perfLog.n > 120) {
      perfLog.worst.push({ t: +(now / 1000).toFixed(1), dt: +fdt.toFixed(1), cpu: { ..._lt }, stage: [...stage.tags] });
      perfLog.worst.sort((a, b) => b.dt - a.dt); perfLog.worst.length = Math.min(perfLog.worst.length, 30);
    }
  }
  perfLog.last = now;
  guard('labels', () => labels?.update(camera));   // after render: occlusion queries read this frame's depth
  pf.end();   // [perf] governor, warm-up scan, after-frame tile builds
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
window.goPreset = goPreset;
// test hook: camera at LV95 (E, N, h) looking at (E2, N2, h2)
window.goView = (E, N, h, E2, N2, h2) => {
  camera.position.set(...lv95ToLocal(E, N, h)); controls.target.set(...lv95ToLocal(E2, N2, h2));
  camera.lookAt(controls.target); controls.update(); if (fly.on) syncFlyFromCamera(); $('locTag').hidden = true;
}; window.setSun = (h) => { sunSlider.value = h; setSun(h); };
window.settled = () => {
  const lv = localToLV95(camera.position.x, camera.position.z);
  const bPending = buildings && (buildings.loading > 0 || buildings.upgrading || !buildings.indexed || [...buildings.chunks.values()].some((c) => c.state === 0 && Math.hypot(c.E - lv.E, c.N - lv.N) < 4500));
  return terrain.inflight === 0 && !terrain.queue.size && !bPending && (!forest || !forest.busy) && (!fields || !fields.busy) && (!roads || !roads.busy) && (!meadow || !meadow.busy);
};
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

// ---------- ?bench=1: on-device frame-time test (bench.js): still / two 360-degree turns / 8 headings / fly-through, with
// per-frame counters of what ran, a live graph, PASS/FAIL for turning and a "copy results" button ----------
if (Q.get('bench') === '1') import('./bench.js?v=2').then((m) => m.startBench({ renderer, camera, terrain, stage, fly, setFly, pf, Q, lt: _lt })).catch((e) => console.warn('bench', e));
