// Switzerland 3D, base-world prototype (Jungfrau region). Streams swisstopo terrain, imagery, vector tiles and buildings.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { holdKeys } from './keyhold.js?v=c1227b';
import { lv95ToLocal, localToLV95 } from './geo.js?v=c1227b';
import { U } from './shaders.js?v=c1227b';
import { Terrain, BC, heightMat, heightMatLow, coverDrop, reflection } from './terrain.js?v=c1227b';
import { Stage, sstep } from './stage.js?v=c1227b';
import { Perf } from './perf.js?v=c1227b';   // perf agent: frame pacing, resolution governor, warm-up, shared scheduler (scheduler.js)

const Q = new URLSearchParams(location.search);
const $ = (id) => document.getElementById(id);

// ---------- lab mode: the real app restricted to a box (?lab=<area>&layers=terrain,meadow,fields,forest,buildings,roads,labels) ----------
// Served by SCRATCH/swiss/ground/labserve.py, swisstopo requests come from the local tile cache (see switzerland.html).
const LABS = {
  preview: { box: [2634000, 1157000, 2650000, 1170000], cams: [
    { name: 'Grindelwald · Eiger, Mönch, Jungfrau', p: [2647850, 1169490, 2430], a: [2643300, 1158700, 1650] },
    { name: 'Eiger north face', p: [2644600, 1162100, 2500], a: [2643300, 1158700, 3150] },
    { name: 'Ischmeer', p: [2649100, 1164200, 2300], a: [2649500, 1159500, 1700] },
    { name: 'Wengen · Lauterbrunnen', p: [2634500, 1163600, 650], a: [2636900, 1161300, 0], rel: 1 },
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
// ---------- [quick] ?micro=<scene>: tiny test scenes for SCRATCH/swiss/tools/quickshot.py (test-tooling agent) ----------
// Full detail only inside a ~1 km box; terrain elsewhere capped at zoom `outz` (12 = the lab's backdrop); only the scene's
// layers (&layers= overrides; never labels); no lake mirror; fixed shader time (&utime=) and the preset's sun (&t=).
// Buildings and roads are pruned to near the box; the backdrop outside follows the normal far path (see the hooks). ?micro=box&box=E0,N0,E1,N1 = any box. window.microReady() resolves
// once everything requested is built and the light / shadow textures are baked for the current camera.
const MICROS = {
  chalet: { box: [2645200, 1163400, 2646200, 1164150], layers: 'terrain,buildings,roads,meadow,forest', cams: [
    { name: 'chalet', p: [2645424, 1163627, 1.7], a: [2645404, 1163632, 4.5], rel: 1 },
    { name: 'street', p: [2645458, 1163752, 4], a: [2645560, 1163830, 9], rel: 1 },
    { name: 'house2m', p: [2645862, 1163690, 2], a: [2645900, 1163650, 5], rel: 1 },
    { name: 'housetop', p: [2645900, 1163652, 90], a: [2645900, 1163650, 0], rel: 1 },
    { name: 'big1', p: [2645584, 1163954, 12], a: [2645549, 1163989, 5], rel: 1 } ] },
  underpass: { box: [2645000, 1163550, 2645900, 1164250], layers: 'terrain,roads,buildings,forest', minagl: -40, cams: [
    { name: 'top', p: [2645404, 1163880, 75], a: [2645404, 1163906, 0], rel: 1 },
    { name: 'oblique', p: [2645372, 1163868, 22], a: [2645404, 1163905, 0], rel: 1 },
    { name: 's20', p: [2645396.5, 1163872, 6], a: [2645404.5, 1163905, 1], rel: 1 },
    { name: 'station', p: [2645400, 1163790, 110], a: [2645400, 1163862, 0], rel: 1 },
    { name: 'busstop', p: [2645339, 1163873, 1.7], a: [2645325.5, 1163889.4, 1.6], rel: 1 },
    { name: 'topdown', p: [2645400, 1163760, 1330], a: [2645400, 1163862, 1024] } ] },
  meadow: { box: [2647350, 1163900, 2648250, 1164700], layers: 'terrain,meadow,forest', cams: [
    { name: 'meadow20', p: [2647800, 1164300, 20], a: [2647780, 1164328, 0], rel: 1 },
    { name: 'meadow5', p: [2647800, 1164300, 5], a: [2647785, 1164322, 0], rel: 1 },
    { name: 'meadow60', p: [2647800, 1164300, 60], a: [2647100, 1164500, 35], rel: 1 } ] },
  rockwall: { box: [2642300, 1158700, 2643800, 1160200], layers: 'terrain', cams: [
    { name: 'eigerclose', p: [2642800, 1160900, 2600], a: [2643300, 1158700, 2900] },
    { name: 'rockclose', p: [2643350, 1159950, 160], a: [2642750, 1159250, 260], rel: 1 },
    { name: 'eigerwall', p: [2643900, 1160700, 2350], a: [2643300, 1159200, 2900] } ] },
  ischmeer: { box: [2648700, 1158800, 2650300, 1160400], layers: 'terrain', cams: [
    { name: 'ischmeer', p: [2649100, 1164200, 2300], a: [2649500, 1159500, 1700] } ] },
  forest: { box: [2647700, 1165050, 2648750, 1166050], layers: 'terrain,forest,meadow', cams: [
    { name: 'forest40', p: [2648000, 1165400, 40], a: [2648300, 1165700, 0], rel: 1 },
    { name: 'forest10', p: [2648150, 1165560, 10], a: [2648300, 1165700, 6], rel: 1 } ] },
  village: { box: [2645400, 1163000, 2646900, 1164300], layers: 'terrain,meadow,fields,forest,buildings,roads', cams: [
    { name: 'village150', p: [2646700, 1163200, 150], a: [2646000, 1163900, 0], rel: 1 } ] },
  fields: { box: [2647300, 1163100, 2648500, 1164200], layers: 'terrain,meadow,fields,forest,buildings,roads', cams: [
    { name: 'fields200', p: [2647600, 1163300, 200], a: [2647900, 1163900, 0], rel: 1 } ] },
  mettenberg: { box: [2646300, 1162200, 2647800, 1163600], layers: 'terrain,meadow,fields,forest,buildings,roads', cams: [
    { name: 'mettenberg', p: [2646650, 1163350, 1260], a: [2647450, 1162550, 1230] } ] },
};
if (Q.get('micro') === 'box' && Q.get('box')) { const B = Q.get('box').split(',').map(Number), cx = (B[0] + B[2]) / 2, cy = (B[1] + B[3]) / 2;
  MICROS.box = { box: B, layers: 'terrain,meadow,fields,forest,buildings,roads', cams: [{ name: 'overview', p: [cx, B[1] - 300, 350], a: [cx, cy, 0], rel: 1 }] }; }
// [insp] ?micro=bldg&bid=E,N[&r=40]: one building (terrain + buildings only, ~80 m box); cams from 4 sides + top. Add &kitdbg=1 for kitDebug()
if (Q.get('micro') === 'bldg') { const [e, n] = (Q.get('bid') || '2647950,1164260').split(',').map(Number), r = +(Q.get('r') || 40);
  MICROS.bldg = { box: [e - r, n - r, e + r, n + r], layers: 'terrain,buildings', outz: 12, cams: [['ne', 1, 1], ['nw', -1, 1], ['sw', -1, -1], ['se', 1, -1]].map(([nm, sx, sy]) => ({ name: nm, p: [e + sx * r * 0.55, n + sy * r * 0.55, r * 0.35], a: [e, n, 3], rel: 1 })).concat([{ name: 'top', p: [e, n - 1, r * 1.5], a: [e, n, 0], rel: 1 }]) }; }
const MICRO = MICROS[Q.get('micro')] || null;
window.MICROS = MICROS; window.MICRO = MICRO;
const MICRO_T = +(Q.get('utime') || 10000);   // shader time (wind, water) at shot time in micro mode; real time while loading (grow-in fades)
const microIn = (E, N, m = 0) => MICRO && E > MICRO.box[0] - m && E < MICRO.box[2] + m && N > MICRO.box[1] - m && N < MICRO.box[3] + m;
const LAB = MICRO || LABS[Q.get('lab')] || LABS.preview;   // preview snapshot: current-algorithm area only
// ?box=E0,N0,E1,N1 (LV95 m): the full-detail terrain area of the preview, for trying a larger region
if (!MICRO && Q.get('box')) { const b = Q.get('box').split(',').map(Number); if (b.length === 4 && b.every(isFinite)) LAB.box = b; }
const LAYERS = new Set((Q.get('layers') || (MICRO ? MICRO.layers : false ? '' : 'terrain,meadow,fields,forest,buildings,roads,labels')).split(','));
window.LAB = LAB;

// ---------- stage: renderer, grade, lens, sun, sky, baked terrain light (stage.js) ----------
const canvas = $('gl');
const stage = new Stage(canvas, Q); window.stage = stage; stage.heightMatLow = heightMatLow; stage.coverDrop = coverDrop; window.__heightMat = heightMat;
const { renderer, scene, camera } = stage;
// sky drawn last (perf agent's finding): set where the sky is made, stage.js (?skyfirst=1 = old order)

BC.init(stage.renderer); const terrain = new Terrain(scene, { maxSSE: +(Q.get('sse') || 4), box: LAB?.box });
window.terrain = terrain;
// full detail wherever the camera goes: the level follows from the error on screen alone (?box= or ?lab= limit it as before)
if (!MICRO && !Q.get('box') && !Q.get('lab')) terrain.maxZ = () => 17;

// ---------- [quick] micro mode hooks (see MICROS above) ----------
if (MICRO) {
  // backdrop: outside the box the normal error rule, capped by the distance from the box (the full map's background at
  // these distances, without its near detail); &outz= caps it lower (e.g. 12 = the lab's coarse outside)
  const b = terrain.labBox, oz = +(Q.get('outz') || MICRO.outz || 15);
  terrain.maxZ = (n) => { const d = Math.hypot(Math.max(b.x0 - n.box.max.x, 0, n.box.min.x - b.x1), Math.max(b.z0 - n.box.max.z, 0, n.box.min.z - b.z1));
    return d === 0 ? 17 : Math.min(oz, d < 1500 ? 15 : d < 3500 ? 14 : d < 7000 ? 13 : 12); };
  terrain.maxInflight = +(Q.get('inflight') || 20);   // local tile cache: more parallel tile loads
  // &rootkm=: only the zoom-9 roots within this distance of the box (default: all, the backdrop of the full map)
  if (Q.get('rootkm')) { const R = +Q.get('rootkm') * 1000, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
    terrain.roots = terrain.roots.filter((n) => Math.hypot(Math.max(n.box.min.x - cx, 0, cx - n.box.max.x), Math.max(n.box.min.z - cz, 0, cz - n.box.max.z)) < R); }
  // each layer's update is held until its index is in and pruned to the box (nothing outside is ever requested)
  const prune = (name, f) => { if (!LAYERS.has(name)) return; const t = setInterval(() => { const o = window[name]; if (!o) return; clearInterval(t); const u = o.update.bind(o); let done = false; o.update = (...a) => { if (!done) done = f(o); if (done) return u(...a); }; }, 10); };
  const km = (k, d) => +(Q.get(k) ?? d) * 1000;
  prune('buildings', (o) => { if (!o.indexed) return false; const m = 500 + km('bldgkm', 1.5); for (const c of o.chunks.values()) if (c.state === 0 && !microIn(c.E, c.N, m)) c.state = 9; return true; });
  if (Q.get('forestkm')) prune('forest', (o) => { if (!o.index || !o.bIndex) return false; const m = 500 + km('forestkm', 0); o.only = (E, N) => microIn(E, N, m); return true; });
  prune('roads', (o) => { if (!o.index) return false; const m = 500 + km('roadkm', 1); o.only = (E, N) => microIn(E, N, m); return true; });
}
window.microView = (E, N, h, E2, N2, h2, rel) => {   // goView that microReady re-applies once the ground under it is loaded
  const go = () => { let a = h, a2 = h2; if (rel) { const [x, , z] = lv95ToLocal(E, N, 0), [x2, , z2] = lv95ToLocal(E2, N2, 0); a += terrain.heightAt(x, z) ?? 1100; a2 += terrain.heightAt(x2, z2) ?? 1100; } window.goView(E, N, a, E2, N2, a2); };
  go(); window.__microRe = go;
};
window.microReady = async (maxMs = 90000) => {
  const t0 = performance.now(), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), raf = () => new Promise((r) => requestAnimationFrame(r));
  const want = { buildings: () => buildings, forest: () => forest, roads: () => roads, meadow: () => meadow, fields: () => fields };
  const layersUp = () => [...LAYERS].every((k) => !want[k] || (Q.get('roads') === '0' && k === 'roads') || want[k]());
  // meadow cells lag the terrain (re-checked every 2 s, empty cells retried after 1.5 s): pending while a cell is missing,
  // empty over loaded ground, or built on a coarser tile than the one now under it; such cells are re-queued at once
  const meadowPending = () => {
    const M = meadow, TS = 8;   // meadowlife.js cell size
    if (!M || !M.active || M.qi >= 2 || !M.desired) return false;
    let p = M.dirty;
    for (const t of M.desired) {
      const r = M.tiles.get(t.key); if (!r) { p = true; continue; }
      const pr = M.probeAt((t.tx + 0.5) * TS, (t.tz + 0.5) * TS);
      if (!r.out) { if (pr && pr.data) { r.t = -1e9; p = true; } continue; }
      if (pr && pr.node.z > r.out.node.z) { r.chk = 0; p = true; }
    }
    return p;
  };
  let ok = 0, re = 0; window.__microT = 0;
  await sleep(250);
  while (performance.now() - t0 < maxMs) {
    await sleep(200);
    ok = terrain.drawn.length && terrain.stats.loaded > 0 && (layersUp() || performance.now() - t0 > 20000) && window.settled() && !stage.job && !meadowPending() ? ok + 1 : 0;
    if (ok >= 3) {   // quiet for 0.6 s: re-apply a ground-relative camera once the real ground is in, then wait again
      if (window.__microRe && re < 3) { const p = camera.position.clone(); window.__microRe(); if (camera.position.distanceTo(p) > 0.3) { re++; ok = 0; continue; } }
      break;
    }
  }
  // final light pass in one go for this camera: heightmaps, both light cascades, building stamp, object shadows
  try {
    const now = performance.now(), g = terrain.heightAt(camera.position.x, camera.position.z), agl = g != null ? camera.position.y - g : 1000;
    stage.hmT = -1e9; stage.turnUntil = 0; for (const c of stage.cas) c.dirty = true; stage.lightDirty = true;
    stage.update(terrain, heightMat, now, agl);
    while (stage.job) stage.bakeSlice(1e9);
    for (const O of [stage.obj, stage.objN]) if (O) O.t = -1e9;
    const d = new THREE.Vector3(); camera.getWorldDirection(d); d.y = 0; d.normalize();
    stage.updateObj(camera, d, now, true);
  } catch (e) { console.warn('[micro] bake', e); }
  // n-th shot of a page at uTime = utime + 1000 (n - 1): the same in every run (A/B), and later than any grow-in started before
  if (MICRO) window.__microT = MICRO_T + 1000 * ((window.__microTn = (window.__microTn || 0) + 1) - 1);
  await raf(); await raf(); await raf();
  return { ms: Math.round(performance.now() - t0), settled: ok >= 3, re, tiles: terrain.drawn.length, loaded: terrain.stats.loaded, bldg: buildings?.count || 0, trees: forest?.total || 0 };
};

// optional layers, loaded as modules so the terrain works on its own
let buildings = null, forest = null;
// buildings: v2 generators for every building (class-based roofs, no photo); ?bldg=1 = the old photo-roof v1 for comparison
if (LAYERS.has('buildings')) (Q.get('bldg') !== '1' ? import('./buildings2.js?v=c1227b').then((m) => new m.Buildings2(scene, renderer)) : import('./buildings.js?v=c1227b').then((m) => new m.Buildings(scene, renderer))).then((b) => { buildings = b; window.buildings = b; }).catch((e) => console.warn('buildings', e));
let marks = null;   // famous single buildings (landmarks/)
if (LAYERS.has('buildings') && !MICRO) import('./landmarks/manager.js?v=c1227b').then((m) => { marks = window.__marks = new m.Landmarks(scene); }).catch((e) => console.warn('landmarks', e));
let catenary = null, traffic = null;   // cars and trains on the roads and railways of swisstopo's 3D model (?traffic=0 to hide)
if (Q.get('traffic') !== '0' && LAYERS.has('roads')) import('./traffic.js?v=c1227b').then((m) => { traffic = new m.Traffic(scene, terrain); window.traffic = traffic; return Q.get('wires') !== '0' && import('./catenary.js?v=c1227b').then((k) => { catenary = new k.Catenary(scene, traffic); window.catenary = catenary; }); }).catch((e) => console.warn('traffic', e));
let people = null;   // people on foot (?people=0 to hide)
if (Q.get('people') !== '0' && LAYERS.has('roads')) import('./people.js?v=c1227b').then((m) => { people = new m.People(scene, () => roads); window.people = people; }).catch((e) => console.warn('people', e));
let life = null;   // everyday scenes around the camera (?life=0 to hide)
if (Q.get('life') !== '0' && LAYERS.has('roads')) import('./life.js?v=c1227b').then((m) => { life = new m.Life(scene, terrain, () => roads); window.life = life; }).catch((e) => console.warn('life', e));
let streets = null;   // smooth streets, railways, bridges (?streets=0 to hide; the ground is then not shaped either)
if (Q.get('streets') !== '0' && LAYERS.has('roads')) import('./streets.js?v=c1227b').then((m) => { streets = new m.Streets(scene, terrain); window.streets = streets; }).catch((e) => console.warn('streets', e));
let farH = null;   // simple bodies of every house beyond (and until) the detailed ones (?farhouses=0 to hide)
if (LAYERS.has('buildings') && Q.get('farhouses') !== '0') import('./farhouses.js?v=c1227b').then((m) => { farH = new m.FarHouses(scene); window.farHouses = farH; }).catch((e) => console.warn('far houses', e));
let fields = null;   // ground agent: hay bales + maize rows near the camera
if (LAYERS.has('fields')) import('./fields.js?v=c1227b').then((m) => { fields = new m.Fields(scene, terrain); window.fields = fields; }).catch((e) => console.warn('fields', e));
window.__housesDue = (r = window.cine?.on ? 750 : 1100) => !!buildings?.camLV && ((r >= 1100 && buildings.near > 0) || [...buildings.chunks.values()].some((c) => c.state < 2 && (c.state === 1 || r < 1100) && Math.hypot(c.E - buildings.camLV.E, c.N - buildings.camLV.N) < r));   // houses round the camera still missing
let meadow = null;   // ground agent: grass tufts, flowers, butterflies, shrubs, stones near the camera
if (LAYERS.has('meadow')) import('./meadowlife.js?v=c1227b').then((m) => { meadow = new m.MeadowLife(scene, terrain, camera); window.__meadow = meadow; }).catch((e) => console.warn('meadowlife', e));
if (LAYERS.has('forest')) import('./forest.js?v=c1227b').then((m) => { forest = new m.Forest(scene, terrain, renderer); window.forest = forest; }).catch((e) => console.warn('forest', e));
let roads = null;   // roads agent: road surfaces, rails, paths, markings, street furniture (?roads=0 to hide)
if (Q.get('roads') !== '0' && LAYERS.has('roads')) import('./roads.js?v=c1227b').then((m) => { roads = new m.Roads(scene, terrain); window.roads = roads; }).catch((e) => console.warn('roads', e));
let labels = null;   // labels agent: peak/town/lake annotations from swissNAMES3D (key L)
if (LAYERS.has('labels')) import('./labels.js?v=c1227b').then((m) => { labels = new m.Labels(renderer); window.labels = labels; }).catch((e) => console.warn('labels', e));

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
if (Q.get('closecam') === '1') { controls.minDistance = 0.3; controls.maxPolarAngle = Math.PI * 0.7; }   // [roads r5] close-up shots (sign plates)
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
  if (mir?.on) { mir.exit(); $('btnMirage').classList.remove('on'); controls.target.copy(mir.pos); camera.up.set(0, 1, 0); }   // [mirage] leaving the jet
  fly.on = on; controls.enabled = !on; $('spdTag').hidden = !on;
  $('btnOrbit').classList.toggle('on', !on); $('btnFly').classList.toggle('on', on);
  if (on) syncFlyFromCamera();
  else { const d = new THREE.Vector3(); camera.getWorldDirection(d); controls.target.copy(camera.position).addScaledVector(d, 3000); controls.update(); }
}
$('btnOrbit').onclick = () => setFly(false); $('btnFly').onclick = () => setFly(true);
// [mirage] third movement mode: fly the Mirage IIIRS R-2110 (mirage.js, loaded on first use). Leaving it (orbit / fly button,
// F, Esc) orbits around where the jet is.
let mir = null, mirP = null, loadDone = false;
let rw = null, rwP = null, planeKey = 'mirage';   // rw: the airfield at Meiringen (runway.js), built when the ground there is loaded
const CTX = () => ({ scene, camera, terrain, canvas, renderer });
async function makePlane(entry, paint) {
  if (!entry || entry.id === 'mirage') { const m = await import('./aircraft/mirage3rs_game.js?v=c1227b'), o = new m.MirageRS(CTX()); await o.load(); if (paint) o.setLivery('light'); return o; }
  const boat = entry.kind === 'boat', road = entry.kind === 'car', m = await import(road ? './car.js?v=c1227b' : boat ? './boat.js?v=c1227b' : entry.helicopter ? './heli.js?v=c1227b' : './plane.js?v=c1227b'), o = new (road ? m.Car : boat ? m.Boat : m.Heli || m.Plane)(CTX(), entry, entry.variants?.[paint || 0]); await o.load(); return o;
}
// the old aircraft stays until the new one is there. want(): false = the player has already chosen another one: its load no longer holds up
// the next one, and what arrives too late is thrown away
const tossPlane = (o) => { if (o.on) o.exit(); if (o.dispose) o.dispose(); else { scene.remove(o.jet); o.hud.root.remove(); o.lt.root.remove(); o.touchEl?.remove(); } };
function getPlane(entry, paint, want = () => true) {
  return (async () => {
    const key = entry?.id || 'mirage'; if (!want()) return null;
    if (mir && planeKey === key) { if (entry) { if (key === 'mirage') mir.setLivery(paint ? 'light' : 'dark'); else await mir.ac.setVariant(mir.variant = entry.variants?.[paint]); } return mir; }
    const o = await makePlane(entry, paint); if (!want()) { tossPlane(o); return null; } if (mir) tossPlane(mir);
    mir = o; planeKey = key; mir.runway = () => (rw && rw.height(mir.pos.x, mir.pos.z) != null ? rw : airfs ?? rw); return mir;
  })();
}
// the start screen: the chosen aircraft stands in the air above Grindelwald, to be looked at from all sides
let showN = 0, showAt = null;
async function showPlane(entry, paint) {
  if (mir?.show && planeKey !== (entry?.id || 'mirage')) { mir.jet.visible = false; if (mir.shP) mir.shP.visible = false; mir.fx2?.setVisible(false); }   // the former aircraft goes at once, showcase() shows the new one
  const n = ++showN, same = !!mir?.show, m = await getPlane(entry, paint, () => n === showN); if (!m || n !== showN) return false;
  const q = entry?.kind === 'boat' ? LAKE : SHOW, moved = showAt !== q; showAt = q; if (moved) { setSun(q.sun); sunSlider.value = q.sun; }
  m.spot = q; m.showcase(same && !moved, 0.16); controls.enabled = false; fly.on = false;
  if (moved) for (let i = 0, ok = 0; i < 120 && ok < 3 && n === showN; i++) { await new Promise((r) => setTimeout(r, 100)); ok = terrain.viewPending === 0 ? ok + 1 : 0; }   // another place: its picture covers the view until the ground there is drawn
  return n === showN;
}
/** entry: from hangar.js (none = the Mirage); paint: number of the variant; place: one of PLACES */
async function setMirage(entry, paint = 0, place = null) {
  showN++; try { await getPlane(entry, paint); } catch (e) { if (entry) throw e; console.warn('aircraft', e); } if (!mir) return;
  if (entry) await Promise.race([window.__prewarm(), new Promise((r) => setTimeout(r, 6000))]);   // every shader compiled before the flight, behind the start screen
  if (place) { setSun(place.sun ?? 18.3); sunSlider.value = place.sun ?? 18.3; if (mir.show && place.id === 'eiger') { mir.spot = place; mir.launch(); } else await goPlace(place); }
  if (mir.show) mir.exit(); if (mir.on) return;
  if (fly.on) setFly(false);
  fly.on = false; controls.enabled = false; $('spdTag').hidden = true; $('locTag').hidden = true;
  $('btnOrbit').classList.remove('on'); $('btnFly').classList.remove('on'); $('btnMirage').classList.add('on');
  $('loading').classList.add('done'); $('panel').classList.add('hidden'); mir.enter();   // H brings the menu back
}
// look at the start place first, wait until the ground there is drawn (at most 12 s), then put the aircraft into it
async function goPlace(q) {
  if (q.any) q = await anyPlace(); let F = null;
  if (q.field) { for (let i = 0; i < 100 && !airfs; i++) await new Promise((r) => setTimeout(r, 100)); await airfs?.ready; F = airfs?.get(q.field); if (!F) return; airfs.hurry = F.id; q = { ...q, E: F.A[0], N: F.A[1], to: F.B, h: F.Y(0) + 60 }; }
  if (mir.show) mir.exit(); mir.spot = q; mir.started = false; const [x, , z] = lv95ToLocal(q.E, q.N, 0), [tx, , tz] = q.to ? lv95ToLocal(q.to[0], q.to[1], 0) : [x + 100, 0, z];
  if (mir.on) setFly(false); const h = q.h ?? (terrain.heightAt(x, z) ?? 600) + (q.runway ? 60 : q.agl ?? 60);
  camera.position.set(x, h, z); controls.target.set(tx, h - (q.runway ? 70 : q.lake ? 1 : 150), tz); camera.lookAt(controls.target); controls.update();
  let ok = 0; for (let i = 0; i < 120 && ok < 4; i++) { await new Promise((r) => setTimeout(r, 100)); ok = terrain.viewPending === 0 && terrain.heightAt(x, z) != null ? ok + 1 : 0; }
  if (F) { const a = F.at(Math.min(60, F.L * 0.08), 0, 14), b = F.at(Math.max(300, F.L * 0.6), 0, 0); camera.position.copy(a); controls.target.copy(b); camera.lookAt(b); controls.update(); for (let i = 0, k = 0; i < 600 && !(F.grp && (!F.job || k > 60)); i++) { if (F.grp) k++; if (i % 4 === 0) airfs.update(camera.position); await new Promise((r) => setTimeout(r, 100)); }   // never onto a field without its runway: over a slow line this takes longer
    const fine = () => F.grass ? terrain.viewPending === 0 : [30, 150, 400].every((s) => { const a = F.at(Math.min(s, F.L), 0, 0), g = terrain.heightAt(a.x, a.z); return g != null && g < a.y + 0.1; }); for (let i = 0; i < 100 && !fine(); i++) await new Promise((r) => setTimeout(r, 100)); }
  else if (q.runway) { for (let i = 0; i < 50 && !rw; i++) { await airfield(); if (!rw) await new Promise((r) => setTimeout(r, 100)); }
    const fine = () => rw && [90, 250, 500].every((s) => { const a = rw.at(s, 0, 0), g = terrain.heightAt(a.x, a.z); return g != null && g < a.y + 0.1; }); if (rw) { const a = rw.at(90, 0, 14), b = rw.at(700, 0, 0); camera.position.copy(a); controls.target.copy(b); camera.lookAt(b); controls.update(); }
    for (let i = 0; i < 250 && !fine(); i++) await new Promise((r) => setTimeout(r, 100));   // coarse ground still covers the strip
  }
  if (q.lake && mir.ac?.surface?.kind === 'float') { mir._wheelH(0); const S = mir.surf; S.kind = 'water'; S.look = 1; const pitch = (mir.ac.surface.trim || 4) * Math.PI / 180; mir.home = { pos: new THREE.Vector3(x, (terrain.heightAt(x, z) ?? q.water) + S.height(pitch, 0), z), yaw: Math.atan2(-(tx - x), -(tz - z)), pitch, v: 0, wheels: 1 }; return; }
  if (F) { setTimeout(() => { if (airfs.hurry === F.id) airfs.hurry = false; }, 4000); const R = F, s0 = Math.min(60, F.L * 0.08), yaw = Math.atan2(-R.dir.x, -R.dir.z), wh = mir._wheelH?.(mir.AC.pitch0 || 0) ?? mir.AC.wheels, cat = mir.F?.catapult, p = R.at(s0, 0, 0); if (F.grass) p.y = terrain.heightAt(p.x, p.z) ?? p.y; p.y += wh; if (cat) mir.thr = 1;
    if (q.fly) mir.home = { pos: R.at(-200, 0, 450), yaw, pitch: 0, v: Math.min(140, mir.AC.vCruise || 140) };   // the strip is too short for this one: it starts above it
    else mir.home = cat ? { pos: R.at(s0, 0, 4), yaw, pitch: cat.angle * Math.PI / 180, v: cat.speed } : mir.winchOn?.(F.id) ? { pos: p, yaw, pitch: mir.AC.pitch0 || 0, v: 0, wheels: 1, winch: F } : mir.soar ? { pos: R.at(-700, 0, 750), yaw, v: 30 } : { pos: p, yaw, pitch: mir.AC.pitch0 || 0, v: 0, wheels: 1 }; return; }
  if (!q.runway && !q.lake && !q.road) { mir.home = null;
    if (q.id === 'any') { let best = 1e9, y0 = terrain.heightAt(x, z) ?? 600; for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; let top = 0; for (let d = 500; d <= 6000; d += 500) top = Math.max(top, (terrain.heightAt(x + Math.sin(a) * d, z - Math.cos(a) * d) ?? y0) + (d < 2500 ? 200 : 0)); if (top < best) { best = top; q.to = [q.E + Math.sin(a) * 4000, q.N + Math.cos(a) * 4000]; } } q.agl = Math.max(500, Math.min(1600, best - y0 + 350)); }   // off towards the lowest ground around
    for (let i = 0; i < 70 && window.__housesDue(); i++) await new Promise((r) => setTimeout(r, 100)); return; }
  const at = q.runway && rw ? rw.at(90, 0, mir._wheelH?.(mir.AC.pitch0 || 0) ?? mir.AC.wheels) : null;
  const cat = at && mir.F?.catapult; if (cat) mir.thr = 1;   // no wheels: thrown into the air over the runway
  mir.home = cat ? { pos: rw.at(90, 0, 4), yaw: Math.atan2(-rw.dir.x, -rw.dir.z), pitch: cat.angle * Math.PI / 180, v: cat.speed } : at && mir.soar ? { pos: rw.at(-900, 0, 750), yaw: Math.atan2(-rw.dir.x, -rw.dir.z), v: 30 } : at ? { pos: at, yaw: Math.atan2(-rw.dir.x, -rw.dir.z), pitch: mir.AC.pitch0 || 0, v: 0, wheels: 1 } : q.lake || q.road ? { pos: new THREE.Vector3(x, terrain.heightAt(x, z) ?? h - 4, z), yaw: Math.atan2(-(tx - x), -(tz - z)), v: 0 } : null;
}
// anywhere in the country where the map has houses all around: high enough for the mountains there
async function anyPlace() {
  const { coverReady, covered, HAS } = await import('./datahost.js?v=c1227b'); await coverReady;
  for (let i = 0; i < 4000; i++) { const e = 2486 + Math.floor(Math.random() * 348), n = 1076 + Math.floor(Math.random() * 220); if (![[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]].every(([a, b]) => covered(e + a, n + b, HAS.roads))) continue; const a = Math.random() * 6.283, E = e * 1000 + 500, N = n * 1000 + 500; return mir.spot = { id: 'any', E, N, agl: 900, to: [E + Math.sin(a) * 4000, N + Math.cos(a) * 4000], kmh: 500, sun: 17 }; }
  return SHOW;
}
async function airfield() {
  if (rw || rwP) return rwP; rwP = import('./runway.js?v=c1227b').then((m) => { const r = m.buildRunway(scene); if (r) { rw = window.__runway = r; } }).catch((e) => console.warn('runway', e)).finally(() => { rwP = null; }); return rwP;
}
setInterval(() => { const [x, , z] = lv95ToLocal(2651223, 1177013, 0), d = Math.hypot(camera.position.x - x, camera.position.z - z); if (!rw && d < 12000 && terrain.viewPending < 40) airfield(); if (rw) { rw.grp.visible = d < 26000; rw.light(); } airfs?.update(camera.position); }, 1000);
let airfs = null;   // the other airfields (airfields.js)
Promise.all([import('./airfields.js?v=c1227b'), import('./runway.js?v=c1227b')]).then(([m, n]) => { airfs = window.__fields = new m.Airfields(scene, terrain); window.__tarmac = (x, z) => n.onTarmac(x, z) || airfs.tarmac(x, z); window.__airDist = (x, z) => airfs.grass.dist(x, z); });
window.__mirage = () => mir; window.__setMirage = setMirage;
// Before the start screen: the ground at both start places is fetched, drawn and its shaders compiled. The first visit takes minutes,
// afterwards nearly everything comes from this browser's store. say(share 0..1, text)
let prepared = null;
async function prepare(say) {
  let first = true; try { first = localStorage.getItem('swiss.first') !== '1'; } catch {}
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const look = (q, back) => { const [x, , z] = lv95ToLocal(q.E, q.N, 0), [tx, , tz] = lv95ToLocal(q.to[0], q.to[1], 0), y = (terrain.heightAt(x, z) ?? (q.runway ? 575 : 1090)) + back; if (fly.on) setFly(false); camera.position.set(x, y, z); controls.target.set(tx, y - 150, tz); camera.lookAt(controls.target); controls.update(); };
  const settle = async (a, b, text, max) => { const t0 = performance.now(), n0 = terrain.stats.loaded; let ok = 0, p = 0; while (performance.now() - t0 < max && ok < 6) { await wait(200); const open = terrain.inflight + (terrain.queue.size ?? 0), done = terrain.stats.loaded - n0; p = Math.max(p, 0.97 * (0.5 * done / (done + open + 8) + 0.5) * (1 - Math.exp(-(performance.now() - t0) / 14000))); say(a + (b - a) * p, text); ok = window.settled() && terrain.viewPending === 0 ? ok + 1 : 0; } say(b, text); };
  setSun(SHOW.sun); sunSlider.value = SHOW.sun; if (!first) look(SHOW, 600);
  if (first) { const q = (await import('./hangar.js?v=c1227b')).PLACES.find((e) => e.runway); look(q, 120); await settle(0, 0.38, 'The airfield at Meiringen', 90000); await airfield(); look(SHOW, 600); }
  await settle(first ? 0.38 : 0, first ? 0.88 : 0.72, 'Mountains, forests and houses around Grindelwald', first ? 150000 : 16000);
  say(first ? 0.88 : 0.72, 'Preparing the graphics'); await Promise.race([window.__prewarm(), wait(30000)]); say(1, 'Ready');
  try { localStorage.setItem('swiss.first', '1'); } catch {}
}
const LAKE = { E: 2643000, N: 1175850, agl: 1, water: 563.7, to: [2641000, 1174650], kmh: 0, sun: 17.2 };   // boats are shown at speed on Lake Brienz
const SHOW = { E: 2646600, N: 1164300, agl: 600, to: [2643300, 1158700], kmh: 600, sun: 18.3 };   // = the start in the air (PLACES[0])
let net = null;   // username, other players, chat
async function hangar() {
  if (mir?.on) setFly(false); $('loading').classList.add('done'); $('panel').classList.add('hidden'); const h = await import('./hangar.js?v=c1227b');
  if (!net) try { const { NetPlay } = await import('./netplay.js?v=c1227b'); net = window.__net = new NetPlay({ scene, camera, renderer, list: h.HANGAR, me: () => (mir?.on && !mir.show && mir.ready !== false ? mir : null) }); } catch (e) { console.warn('netplay', e); }
  let first = false; try { first = localStorage.getItem('swiss.first') !== '1'; } catch {}
  h.openHangar({ go: ({ entry, paint, place }) => setMirage(entry, paint, place), show: showPlane, cinema: () => { showN++; if (mir?.on) setFly(false); film(); }, map: freeCam, first, join: (root) => net?.ask(root), still: async () => { for (let i = 0, ok = 0; i < 60 && ok < 4; i++) { await new Promise((r) => setTimeout(r, 200)); ok = terrain.viewPending === 0 && terrain.inflight === 0 ? ok + 1 : 0; } }, prepare: prepared ? null : (say) => (prepared = prepare(say)) });
}
// [cinema] the camera travels through the country by itself (cinema.js); leaving it leads back to the aircraft
let cine = null;
const freeCam = () => { showN++; setTimeout(() => { window.__freeView = true; }, 0); if (cine?.on) { cine.exit = () => { labels?.setVisible(true); controls.enabled = true; }; cine.stop(); } if (mir?.on) setFly(false); $('panel').classList.remove('hidden'); };
async function film() {
  if (cine?.on) return; const { Cinema } = await import('./cinema.js?v=c1227b'), lab = [labels?.on]; controls.enabled = false; $('panel').classList.add('hidden'); labels?.setVisible(false);
  cine ||= window.cine = new Cinema({ camera, terrain, canvas, setSun: (h) => { setSun(h); sunSlider.value = h; }, sun: () => U.uSunDir.value, life: () => life, traffic: () => traffic, eye: (e) => { if (buildings) buildings.eye = e; }, houses: () => !window.__housesDue(), settled: (bare) => !window.__housesDue() && (bare || !(meadow?.qi < 2) || !meadow.active || meadow.ready(45)) });
  cine.exit = () => { labels?.setVisible(lab[0]); controls.enabled = true; hangar(); }; cine.start();
}
window.__film = film;
// typing "camera" anywhere: the old free view without an aircraft (for work on the map)
// typing "speed" shows what this computer is doing (stays on the page, nothing is sent), typing it again closes it
{ let typed = '', box = null, raf = 0; const L = [];
  const tick = (n) => { if (!box) return; if (tick.l) L.push([n, n - tick.l]); tick.l = n; while (L.length && n - L[0][0] > 10000) L.shift(); raf = requestAnimationFrame(tick);
    if (n - (tick.d || 0) < 500 || L.length < 2) return; tick.d = n; const s = L.map((x) => x[1]).sort((x, y) => x - y), i = renderer.info, m = performance.memory, z = renderer.getDrawingBufferSize(new THREE.Vector2());
    box.textContent = `${box.gpu}\n${(1000 * s.length / s.reduce((x, y) => x + y, 0)).toFixed(0)} fps (last 10 s), slowest 5 %: ${s[Math.floor(s.length * 0.95)].toFixed(0)} ms, longest ${s[s.length - 1].toFixed(0)} ms\npicture ${z.x} x ${z.y}, level ${pf.lite || 0}\n${navigator.hardwareConcurrency} threads, memory class ${navigator.deviceMemory || '?'} GB, page ${m ? (m.usedJSHeapSize / 1e9).toFixed(1) + ' of ' + (m.jsHeapSizeLimit / 1e9).toFixed(1) + ' GB' : '?'}\n${i.memory.textures} textures, ${i.programs.length} programs, open for ${(n / 60000).toFixed(0)} min`; };
  addEventListener('keydown', (e) => { if (/INPUT|TEXTAREA/.test(e.target.tagName) || e.key.length !== 1) return; typed = (typed + e.key.toLowerCase()).slice(-5); if (typed !== 'speed') return; typed = '';
    if (box) { box.remove(); box = null; cancelAnimationFrame(raf); return; }
    box = document.createElement('pre'); box.id = 'speedbox'; box.style.cssText = 'position:fixed;right:12px;top:60px;z-index:99;margin:0;padding:10px 14px;background:rgba(10,14,20,.86);color:#fff;font:13px/1.5 monospace;border-radius:8px;pointer-events:none;white-space:pre-wrap;max-width:min(520px,90vw)';
    const gl = renderer.getContext(), d = gl.getExtension('WEBGL_debug_renderer_info'); box.gpu = d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : 'graphics chip unknown'; box.textContent = 'measuring ...'; document.body.appendChild(box); L.length = 0; tick.l = 0; raf = requestAnimationFrame(tick); }, true); }
{ let typed = ''; addEventListener('keydown', (e) => { if (/INPUT|TEXTAREA/.test(e.target.tagName) || e.key.length !== 1) return; typed = (typed + e.key.toLowerCase()).slice(-6); if (typed === 'camera') { typed = ''; window.__closeHangar?.(); freeCam(); } }, true); }
// Esc in flight: a small menu first (pause.js)
window.__pause = async () => { if (!mir?.on || mir.show || mir.menu) return; const m = mir; (await import('./pause.js?v=c1227b')).openPause(m, hangar); };
window.__hangar = hangar; $('btnMirage').onclick = hangar;
// [cinema] the jet flies itself round the mountains, filmed like a flight-sim replay; any key / click takes over
async function setCinema() { const { HANGAR } = await import('./hangar.js?v=c1227b'); await setMirage(HANGAR[0]); if (mir) mir.setCinema(true); }
$('btnCinema').onclick = () => setCinema();
if (Q.get('mirage') === '1') setTimeout(setMirage, 300);
else if (Q.get('cinema') === '1') setTimeout(setCinema, 300);
else if (Q.get('start') !== '0' && !Q.get('lab') && !MICRO && ![...Q.keys()].some((k) => ['cam', 'preset', 'view', 'shot', 'perf', 'pcam'].includes(k))) hangar();
addEventListener('keydown', (e) => {
  if (/INPUT|TEXTAREA/.test(e.target.tagName)) return;
  const k = e.key.toLowerCase();
  if (mir?.on) { if (k === 'h') $('panel').classList.toggle('hidden'); else if (k === 'escape' && !e.repeat) window.__pause(); return; }   // [mirage] the jet owns the keys
  if (k === 'f') setFly(!fly.on);
  else if (k === 'h') $('panel').classList.toggle('hidden');
  else if (k >= '1' && k <= '5') goPreset(Object.keys(PRESETS)[+k - 1]);
  flyHold(e);
});
const flyHold = holdKeys(fly.keys);
canvas.addEventListener('pointerdown', (e) => { if (fly.on) { fly.drag = true; canvas.setPointerCapture(e.pointerId); } });
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(ev, () => { fly.drag = false; });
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
// [perf] lake visibility by occlusion query: the mirror pass (a second scene render, 0.7-1.2 ms on the Arc) runs only while
// some lake surface is visible. After the main pass a grid over each lake's bounding box, a few metres above the lake level
// and curved like the shaders, is depth-tested against this frame's depth: land around the lake is higher and hides it.
// Results arrive 1-3 frames later; the mirror stays on for 1.5 s after the lake was last seen. ?lakeq=0 = old behaviour.
const LAKE_BOX = [[2611500, 1166500, 2632000, 1181000, 557.8], [2631000, 1169500, 2647000, 1179500, 563.7]];   // Thun, Brienz (LV95)
const lakeQ = { on: Q.get('lakeq') !== '0' && !MICRO, q: [], free: [], seenT: -1e9, n: 0 }; window.__lakeQ = lakeQ;
function initLakeQ(gl) {
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, '#version 300 es\nin vec3 p; uniform mat4 uVP; uniform vec3 uCam; uniform float uNear;\nvoid main() { vec3 q = p; vec2 d = q.xz - uCam.xz; float dd = dot(d, d);\n  q.y += 2.0 + 2.0 * dd / (uNear * 16777216.0) - dd / 12742000.0;   // above the water by ~2 depth steps; Earth curvature as the shaders\n  gl_Position = uVP * vec4(q, 1.0); }'));
  gl.attachShader(p, sh(gl.FRAGMENT_SHADER, '#version 300 es\nprecision mediump float; out vec4 o; void main() { o = vec4(1.0); }'));
  gl.bindAttribLocation(p, 0, 'p'); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { lakeQ.on = false; console.warn('[perf] lake query program', gl.getProgramInfoLog(p)); return; }
  const G = 24, v = [];
  for (const [e0, n0, e1, n1, h] of LAKE_BOX) for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    const P = (a, b) => lv95ToLocal(e0 + (e1 - e0) * a / G, n0 + (n1 - n0) * b / G, h);
    const A = P(i, j), B = P(i + 1, j), C = P(i + 1, j + 1), D = P(i, j + 1);
    v.push(...A, ...B, ...C, ...A, ...C, ...D);
  }
  lakeQ.n = v.length / 3; lakeQ.prog = p; lakeQ.uVP = gl.getUniformLocation(p, 'uVP'); lakeQ.uCam = gl.getUniformLocation(p, 'uCam'); lakeQ.uNear = gl.getUniformLocation(p, 'uNear');
  lakeQ.vao = gl.createVertexArray(); gl.bindVertexArray(lakeQ.vao);
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, null);
}
const _vp = new THREE.Matrix4();
function lakeQuery(issue) {   // after the main pass; issue = this frame's depth is readable (see renderMain's depthResolve)
  if (!lakeQ.on) return;
  const gl = renderer.getContext(), now = performance.now();
  for (let i = 0; i < lakeQ.q.length;) {
    const q = lakeQ.q[i]; if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
    if (gl.getQueryParameter(q, gl.QUERY_RESULT)) lakeQ.seenT = now;
    lakeQ.free.push(q); lakeQ.q.splice(i, 1);
  }
  const lv = localToLV95(camera.position.x, camera.position.z);
  if (!issue || lakeQ.q.length > 3 || !LAKE_BOX.some(([e0, n0, e1, n1]) => Math.hypot(Math.max(e0 - lv.E, 0, lv.E - e1), Math.max(n0 - lv.N, 0, lv.N - n1)) < 30000)) return;
  if (!lakeQ.prog) { initLakeQ(gl); if (!lakeQ.on) return; }
  pf.withSceneDepth(() => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.useProgram(lakeQ.prog); gl.bindVertexArray(lakeQ.vao);
    gl.uniformMatrix4fv(lakeQ.uVP, false, _vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements);
    gl.uniform3f(lakeQ.uCam, camera.position.x, camera.position.y, camera.position.z); gl.uniform1f(lakeQ.uNear, camera.near);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(false); gl.colorMask(false, false, false, false);
    gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.STENCIL_TEST); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    const q = lakeQ.free.pop() || gl.createQuery();
    gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, q); gl.drawArrays(gl.TRIANGLES, 0, lakeQ.n); gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE);
    lakeQ.q.push(q);
    gl.colorMask(true, true, true, true); gl.depthMask(true); gl.bindVertexArray(null);
  });
  renderer.resetState();
}
const _rD = new THREE.Vector3(), _rP = new THREE.Vector3(), REFL_FAR = Q.get('reflfar') === '1';   // [perf] off by default: no measured gain at Interlaken (benchab g2)
const MIRROR = Q.get('mirror') === '1';
function renderReflection() {
  if (MICRO || !MIRROR) { reflection.on.value = 0; return; }   // no lake mirror: the water shows the sky only (the mirror's tile skirts and hard edges looked bad; ?mirror=1 = on, for tests)
  const lv = localToLV95(camera.position.x, camera.position.z);
  let best = null, bd = 1e9;
  for (const L of LAKES) { const d = Math.hypot(L.E - lv.E, L.N - lv.N); if (d < bd) { bd = d; best = L; } }
  // by position, not view: drawn + out-of-view loaded tiles (turning must not switch the mirror pass on and off)
  const wet = terrain.drawn.some((m) => m.userData.node.hasWater && m.userData.node.z >= 11) || terrain.hmCover.some((m) => m.userData.node.hasWater && m.userData.node.z >= 11);
  if ((reflFrame = (reflFrame + 1) % 2) === 1 && reflection.on.value) return;   // mirror every 2nd frame
  // skipped when no lake / river tile is in view (GPU and CPU work only: nothing is uploaded or built for it)
  const inView = wet && terrain.drawn.some((m) => m.userData.node.hasWater && m.userData.node.z >= 11);
  const seen = !lakeQ.on || !lakeQ.prog || performance.now() - lakeQ.seenT < 1500;   // [perf] lake surface visible (lakeQuery)
  if (!best || bd > 30000 || !inView || !seen || $('chkRefl').checked === false) { reflection.on.value = 0; return; }
  const h = best.h;
  mirrorCam.copy(camera);
  mirrorCam.position.y = 2 * h - camera.position.y;
  const d = _rD; camera.getWorldDirection(d); d.y = -d.y;   // [perf] no per-call Vector3s
  mirrorCam.up.set(0, 1, 0); mirrorCam.lookAt(_rP.copy(mirrorCam.position).add(d));
  mirrorCam.updateMatrixWorld(); mirrorCam.projectionMatrix.copy(camera.projectionMatrix);
  reflection.mat.value.multiplyMatrices(mirrorCam.projectionMatrix, mirrorCam.matrixWorldInverse);
  U.uReflPass.value = 1; U.uWaterLevel.value = h;
  const w = Math.round(renderer.domElement.width / 3), hh = Math.round(renderer.domElement.height / 3);   // the water ripples blur it anyway
  if (reflRT.width !== w || reflRT.height !== hh) reflRT.setSize(w, hh);
  const vis = [];
  for (const g of [buildings?.group, meadow?.root, roads?.group, scene.getObjectByName('streetFurniture'), scene.getObjectByName('fields')]) if (g) vis.push(g);   // small near layers: not worth a mirror
  const prev = vis.map((g) => g.visible); vis.forEach((g) => { g.visible = false; });
  // [perf] the mirror (third resolution, under ripples) draws every terrain tile with its FAR_TIER material: the near
  // shader's meadow / parcel / trample detail is sub-pixel there. ?reflfar=1 = on
  const swap = REFL_FAR ? terrain.drawn.filter((m) => m.material !== m.userData.matF) : [];
  const keep = swap.map((m) => m.material); swap.forEach((m) => { m.material = terrain.farMatOf(m); });
  const rt = reflection.tex.value; reflection.tex.value = null;   // the terrain reads this texture: bound while it is the target, every terrain draw is refused (feedback loop) and the mirror has no mountains
  renderer.setRenderTarget(reflRT); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(scene, mirrorCam);
  renderer.setRenderTarget(null);
  reflection.tex.value = rt; swap.forEach((m, i) => { m.material = keep[i]; });
  vis.forEach((g, i) => { g.visible = prev[i]; });
  U.uReflPass.value = 0; reflection.on.value = 1;
}

// ---------- UI ----------
const sunSlider = $('sunSlider');
sunSlider.oninput = () => setSun(+sunSlider.value);
$('snowSlider').oninput = () => { stage.applyLook({ snowLine: +$('snowSlider').value }); $('snowLbl').textContent = `${$('snowSlider').value} m`; };
$('hazeSlider').oninput = () => { stage.applyLook({ haze: +$('hazeSlider').value }); };
$('chkBld').onchange = () => { if (buildings) buildings.group.visible = $('chkBld').checked; if (farH) farH.group.visible = $('chkBld').checked; if (marks) for (const l of marks.list) if (l.o) l.o.group.visible = $('chkBld').checked; };
$('chkTrees').onchange = () => { if (forest) forest.mat.visible = $('chkTrees').checked; };
if ($('chkRoads')) $('chkRoads').onchange = () => { for (const o of [roads, streets, traffic, catenary, people, life]) o?.setVisible($('chkRoads').checked); };   // roads agent
$('closePanel').onclick = () => $('panel').classList.add('hidden');
{ const h0 = +(Q.get('t') || stage.look.hour); setSun(h0); sunSlider.value = h0; }
// preview: start at the first preview camera (goCam below)
if (Q.has('tweak')) stage.tweakPanel((k) => { if (k === 'hour') sunSlider.value = stage.look.hour; if (k === 'grassDensity' && meadow) { clearTimeout(window.__gd); window.__gd = setTimeout(() => meadow.setLevel(meadow.qi), 300); } });
// lab cameras: keys 1..n (instead of the presets), window.goCam(i); heights with rel are above ground
function goCam(i) {
  const c = LAB.cams[i]; let h = c.p[2], h2 = c.a[2];
  if (c.rel) { const [x, , z] = lv95ToLocal(c.p[0], c.p[1], 0), [x2, , z2] = lv95ToLocal(c.a[0], c.a[1], 0); h += terrain.heightAt(x, z) ?? 1100; h2 += terrain.heightAt(x2, z2) ?? 1100; }
  window.goView(c.p[0], c.p[1], h, c.a[0], c.a[1], h2); window.cam = i;
  window.__microRe = c.rel ? () => goCam(i) : null;   // [quick] re-applied once the ground is in (microReady)
}
if (LAB) { window.goCam = goCam; window.CAMS = LAB.cams; addEventListener('keydown', (e) => { if (/INPUT|TEXTAREA/.test(e.target.tagName)) return; if (e.key >= '1' && e.key <= '9' && +e.key <= LAB.cams.length) { e.stopImmediatePropagation(); goCam(+e.key - 1); } }, true); setTimeout(() => goCam(+(Q.get('cam') || 0)), 0); }

// ---------- perf agent (perf.js): pacing, governor, pre-warm, one shared per-frame work budget (window.sched) ----------
const pf = new Perf({ renderer, scene, camera, terrain, stage, reflRT: MIRROR ? reflRT : null });   // no mirror: its 65 extra shader programs are not built
window.__prewarm = () => pf.prewarm();
setTimeout(function pw() { if (pf._pw) return; if (performance.now() > 40000 || (window.settled && window.settled())) pf.prewarm(); else setTimeout(pw, 1000); }, 3000);

// ---------- loop ----------
const clock = new THREE.Clock();
const perf = { frames: 0, t0: performance.now(), fps: 0, ms: 0, calls: 0, tris: 0 };
window.perf = perf;
let loadOk = 0;
// optional layers run guarded: an exception disables only that layer's update (logged once), never the whole frame
const guardOff = new Set();
function guard(name, f) { if (guardOff.has(name)) return; try { f(); } catch (e) { guardOff.add(name); console.error(`[${name}] update failed, layer paused:`, e); } }
// hitch log for playtests on real hardware: every frame over 40 ms (rAF interval) with the CPU time of each layer update
// that ran in it and what the stage baked. window.perfLog.worst = top 30; perfLog.dump() prints a table.
const perfLog = window.perfLog = { worst: [], n: 0, last: 0, dump() { console.table(this.worst.map((w) => ({ t: w.t, dt: w.dt, ...w.cpu, stage: w.stage.join(' ') }))); return this.worst; } };
const _lt = {}; const lap = (k, t) => { const n = performance.now(); _lt[k] = +(n - t).toFixed(1); return n; };
function frame() {
  if (pf.skip()) { requestAnimationFrame(loop); return; }   // [perf] 60 fps cap, ~30 fps when still and loaded
  const dt = Math.min(clock.getDelta(), 0.1), now = performance.now();
  if (cine?.on) cine.step(dt); else if (mir?.on) mir.step(dt); else if (fly.on) stepFly(dt); else controls.update();   // [mirage]
  camera.position.y = Math.min(30000, camera.position.y);   // fly anywhere (2026-12-19); only a height cap
  // keep above ground, adapt near plane
  const g = terrain.heightAt(camera.position.x, camera.position.z);
  const minAGL = +(Q.get('minagl') || MICRO?.minagl || (cine?.on ? 0.8 : mir?.on ? 0.5 : LAB ? 1.7 : 15));
  if (g != null && camera.position.y < g + minAGL) camera.position.y = g + minAGL;
  const agl = g != null ? camera.position.y - g : 1000;
  camera.near = cine?.on ? cine.near : mir?.on ? mir.near() : Math.max(LAB ? 0.3 : 1, Math.min(60, agl * 0.04)); camera.updateProjectionMatrix();   // [mirage] close jet
  if (mir?.on) { mir.jetProj(camera); mir.selfShadow(renderer); }   // [mirage] the jet's own projection (cockpit view: near plane 0.1 m for the jet only)
  if (net) guard('net', () => net.tick(dt));   // the other players (netplay.js)
  U.uCamPos.value.copy(camera.position); U.uTime.value = MICRO && window.__microT ? window.__microT : now / 1000;   // [quick] fixed at shot time in micro scenes (microReady)
  U.uPxK.value = 2 * Math.tan(camera.fov * Math.PI / 360) / Math.max(1, renderer.domElement.height * (pf.scale || 1));   // smooth pixel footprint for the terrain's relief fades
  pf.begin(now);   // [perf] turn detection for the scheduler
  let t = performance.now(); stage.tags = [];
  terrain.update(camera, pf.lodHeight()); airfs?.front(terrain.drawn); t = lap('terrain', t);   // [perf] LOD by the nominal height, not the governor's scale
  guard('bldg', () => { buildings?.update(camera, agl); farH?.update(camera, pf.lodHeight(), buildings); }); t = lap('bldg', t);
  guard('marks', () => marks?.update(camera, renderer));
  guard('forest', () => forest?.update(camera)); t = lap('forest', t);
  guard('fields', () => fields?.update(camera)); t = lap('fields', t);
  guard('meadow', () => meadow?.update()); t = lap('meadow', t);
  guard('roads', () => roads?.update(camera, agl)); t = lap('roads', t);
  guard('streets', () => streets?.update(camera)); t = lap('streets', t);
  guard('traffic', () => { traffic?.update(camera); catenary?.update(camera); people?.update(camera); }); t = lap('traffic', t);
  guard('life', () => life?.update(camera)); t = lap('life', t);
  guard('stage', () => stage.update(terrain, heightMat, now, agl)); t = lap('stage', t);
  pf.sched.run(); t = lap('sched', t);   // [perf] queued background jobs, inside the shared budget
  renderReflection(); t = lap('refl', t);
  renderer.info.reset(); renderer.info.autoReset = false;
  // [perf] when scaled, resolving the MSAA depth costs ~1 ms on ANGLE/D3D11 (rs85 vs rs85nd A/B): resolved every 4th frame.
  // The lake query runs on those frames; label queries in between read the last resolved depth (<= 3 frames old; their
  // results arrive frames later anyway, and they pause while turning). No effect at render scale 1 (canvas depth).
  const lakeDue = pf.frame % 4 === 0; pf.depthResolve = lakeDue;
  if (!cine?.covered || pf.frame % 5 === 0) pf.renderMain(scene, camera); t = lap('render', t);   // [perf] = renderer.render, at the governor's render scale + sharpen
  cine?.after();
  lakeQuery(lakeDue);   // [perf] mirror pass gate for the next frames
  if (perfLog.last) {
    const fdt = now - perfLog.last; perfLog.n++;
    if (fdt > 40 && perfLog.n > 120) {
      perfLog.worst.push({ t: +(now / 1000).toFixed(1), dt: +fdt.toFixed(1), cpu: { ..._lt }, stage: [...stage.tags] });
      perfLog.worst.sort((a, b) => b.dt - a.dt); perfLog.worst.length = Math.min(perfLog.worst.length, 30);
    }
  }
  perfLog.last = now;
  guard('labels', () => pf.withSceneDepth(() => labels?.update(camera)));   // after render: occlusion queries read this frame's depth ([perf] in the scaled target when scaled)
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
  // [load] the view is complete once no in-view tile is missing for ~0.5 s; inflight === 0 also waited for the ring of
  // tiles behind the camera, which never empties while loading, so the screen stayed up until the 15 s fallback
  if (!loadDone && terrain.stats.loaded > 20) { loadOk = terrain.viewPending === 0 ? loadOk + 1 : 0; if (loadOk > 30) { loadDone = true; $('loading').classList.add('done'); } }
  requestAnimationFrame(loop);
}
// one bad picture must not stop the game: the error is reported and the next one is drawn
function loop(t) { try { frame(t); } catch (e) { requestAnimationFrame(loop); (loop.n = (loop.n || 0) + 1) < 20 && reportError(e); } }
requestAnimationFrame(loop);
setTimeout(() => $('loading').classList.add('done'), 15000);

// ---------- test hooks ----------
window.goPreset = goPreset;
// test hook: camera at LV95 (E, N, h) looking at (E2, N2, h2)
window.goView = (E, N, h, E2, N2, h2) => {
  camera.position.set(...lv95ToLocal(E, N, h)); controls.target.set(...lv95ToLocal(E2, N2, h2));
  camera.lookAt(controls.target); controls.update(); if (fly.on) syncFlyFromCamera(); $('locTag').hidden = true; window.__microRe = null;
}; window.setSun = (h) => { sunSlider.value = h; setSun(h); };
window.settled = () => {
  const bPending = buildings && (buildings.loading > 0 || buildings.upgrading || !buildings.indexed || buildings.pending !== 0);
  return terrain.inflight === 0 && !terrain.queue.size && !bPending && (!forest || !forest.busy) && (!fields || !fields.busy) && (!roads || !roads.busy) && (!meadow || !meadow.busy);
};
// GPU-synchronised frame time (ms) over n frames, measured without the rAF cap
window.bench = (n = 30) => {
  const gl = renderer.getContext(), px = new Uint8Array(4);
  renderer.render(scene, camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const t0 = performance.now();
  const rm = Q.get('benchrs') === '1' && pf ? () => pf.renderMain(scene, camera) : () => renderer.render(scene, camera);   // [perf] ?benchrs=1: through the scaled main pass (MSAA A/B)
  for (let i = 0; i < n; i++) { terrain.update(camera, renderer.domElement.height); renderReflection(); rm(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
  const ms = (performance.now() - t0) / n;
  renderer.info.reset(); renderer.render(scene, camera);
  return { ms: +ms.toFixed(2), calls: renderer.info.render.calls, tris: renderer.info.render.triangles, tiles: terrain.drawn.length, bldg: buildings?.count || 0, geoms: renderer.info.memory.geometries, textures: renderer.info.memory.textures };
};

// [memory] browsers keep a page one has left alive for the "back" button, here with all its gigabytes; every new start put another one on top.
// A message that reaches the frozen page makes the browser throw it away: it sends itself one while leaving.
if (window.BroadcastChannel) { const out = new BroadcastChannel('swiss-game-left'), into = new BroadcastChannel('swiss-game-left'); into.onmessage = () => {}; addEventListener('pagehide', (e) => { if (!e.persisted) return; try { renderer.forceContextLoss(); } catch { /* gone already */ } out.postMessage(1); }); }
addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });

// ---------- ?bench=1: on-device frame-time test (bench.js): still / two 360-degree turns / 8 headings / fly-through, with
// per-frame counters of what ran, a live graph, PASS/FAIL for turning and a "copy results" button ----------
if (Q.get('bench') === '1') import('./bench.js?v=4').then((m) => m.startBench({ renderer, camera, terrain, stage, fly, setFly, pf, Q, lt: _lt })).catch((e) => console.warn('bench', e));
