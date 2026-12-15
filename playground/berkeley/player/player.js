// Walk mode as a third-person game: a character you steer with the camera, who can get into any car, cart or shared
// scooter of the LIFE module (or a car parked in the streets module's lots) and drive it.
//
// app.js calls (all of it):  createPlayer(opts) once; activate(pos?, lookAt?) / deactivate() from setWalkMode;
// update(dt, now) every frame in walk mode (instead of the old first-person stepWalk); lateUpdate() just before
// render (headlight); preload() in idle time after the map has loaded.
//
// Simulation: fixed 60 Hz steps (walking, driving, the enter/exit sequences); rendering interpolates between the last
// two steps, so motion is smooth at any frame rate. No allocations per frame (typed arrays and pre-made objects).
import { createCollider } from './collide.js?v=4';
import { buildBody, BODY } from './body.js?v=av3';
import { loadLook, saveLook, bodyArgs, createAppearanceUI } from './avatar.js?v=av3';
import { createAnimator } from './anim.js?v=4';
import { createVehicleSim, createVehicleVisuals, SPEC, scooterGrip } from './vehicles.js?v=7';
import { createVehicleAudio } from './audio.js?v=2';
import { createHUD } from './hud.js?v=2';
import { createStreetsCars } from './streets.js?v=2';

// In front of Doe Library's north entrance: on the lower plaza at the foot of the curved stairs, facing the doors
// (Doe frame: centre line u = 34.6, v = -25.3; from landmarks/doe/model.js: NW corner (-191.6, -42.3), 16.28 deg).
export const DOE_SPAWN = { x: -165.48, z: -76.29, th: 0.2843 };

const H = 1 / 60;
const WALK = { walk: 1.75, run: 6.1, accel: 6.5, accelRun: 8, decel: 9, ease: 7, turnV: 22, turnVMax: 14, face: 13, faceMax: 10,
  stepUp: 0.55, R: 0.3, jumpV: 3.9, g: 13.2, strideWalk: 0.74, strideRun: 1.38 };
const CAM = { dist: 3.4, minDist: 1.4, maxDist: 9, shoulder: 0.42, head: 1.58, sens: 0.0024, fov: 62, fovRun: 66, fovFP: 70 };
const BBOX = { xmin: -772, xmax: 1600, zmin: -1030, zmax: 412 };   // old campus + the Berkeley Lab tile (output/lbnl)
const NOGO = { xmax: 158, zmin: -494 };                              // the empty corner: no terrain at x < 150, z < -502

const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (u) => u * u * (3 - 2 * u);

export function createPlayer(o) {
  const { THREE, scene, camera, renderer, canvas, keys } = o;
  const col = createCollider();
  const hud = createHUD();
  const audio = createVehicleAudio();
  let body = null, anim = null, vsim = null, vis = null, root = null, built = false, preloaded = false, colBuilding = null;
  let life = null;
  // appearance (player/avatar.js): the saved or random look, rebuilt on change; `pv` = the live preview (camera in front, 3/4 view)
  let look = loadLook();
  const pv = { on: false, fov: 34, az: 0.6, azT: 0.75, manualT: -1e9, pickT: 0, fx: 0.7, fy: 0.5, h: 0.64, cfx: 0.7, cfy: 0.5, ch: 0.64, wasFp: false };
  const ui = createAppearanceUI({
    getLook: () => look,
    setLook: (l) => setLook(l),
    onPreview: (on, lay) => setPreview(on, lay),
  });

  // ------------------------------------------------------------------ state
  const P = {
    active: false, mode: 'walk', fp: false,
    x: 0, y: 0, z: 0, th: 0, sp: 0, vx: 0, vz: 0, vy: 0, grounded: true, coyote: 0, jumpBuf: 0, jumpHeld: false,
    px: 0, py: 0, pz: 0, pth: 0, turn: 0, phase: 0, land: 0, air: 0, slopeMul: 1, running: false, moved: 0,
    vdir: 0, runK: 0, airT: 0,             // direction of travel (the body turns towards it); 0 walk .. 1 run, from the speed
    ex: 0, ez: 0,                 // last physics-step displacement (for the first-person sway)
  };
  const cam = { yaw: 0, pitch: 0.18, tyaw: 0, tpitch: 0.18, dist: CAM.dist, eff: CAM.dist, pvx: 0, pvy: 0, pvz: 0, lastMouse: -1e9,
    off: 0, toff: 0, vpitch: 0.2, fov: CAM.fov, bob: 0, bobAmp: 0, roll: 0, shake: 0, svx: 0, svy: 0, svz: 0,
    blendT: 1, blendDur: 1, fromPos: null, fromQuat: null };
  const E = { kind: 0, id: -1, src: '', type: 0, paint: 0, acc: 0, phase: '', t: 0, sx: 0, sy: 0, sz: 0, sth: 0, side: 1, streetsIdx: -1,
    exitPending: false, roll0: 0, name: '' };
  const near = new Float32Array(12 * 48);
  let nNear = 0, nearTick = 0, acc = 0, lastNow = 0, promptTick = 0, radarTick = 0;
  const target = { kind: 0, id: -1, src: '', d: 9, type: 0, x: 0, y: 0, z: 0, th: 0, moving: false, streetsIdx: -1 };
  const inp = { thr: 0, steer: 0, hand: 0, boost: 0 };
  const radarDots = new Float32Array(3 * 160), nearR = new Float32Array(12 * 160);
  const v3 = new THREE.Vector3(), v3b = new THREE.Vector3(), q1 = new THREE.Quaternion(), e1 = new THREE.Euler(0, 0, 0, 'YXZ'), m4 = new THREE.Matrix4();
  const camPos = new THREE.Vector3(), camQuat = new THREE.Quaternion(), seatV = new THREE.Vector3();
  let pendDX = 0, pendDY = 0, dragging = false, lastX = 0, lastY = 0, wheelD = 0;
  let hintShown = { walk: false, drive: false };
  try { hintShown = JSON.parse(localStorage.getItem('berkeley3d.player.hints') || 'null') || hintShown; } catch (e) { /* private mode */ }
  const saveHints = () => { try { localStorage.setItem('berkeley3d.player.hints', JSON.stringify(hintShown)); } catch (e) { /* ignore */ } };

  // ------------------------------------------------------------------ building (meshes, collider) — idle time
  function buildMeshes() {
    if (built) return;
    root = new THREE.Group(); root.name = 'player'; root.visible = false;
    { const a = bodyArgs(look); body = buildBody(THREE, a.look, a.opts); }
    body.mesh.rotation.order = 'YXZ';
    root.add(body.mesh);
    anim = createAnimator(body.bones);
    anim.apply();
    scene.add(root);
    built = true;
  }
  // swap the body for one built from the new look (the pose carries over); the old geometry, materials, texture and skeleton are
  // disposed. The shader programs are cached by key, so nothing recompiles.
  const stats0 = { rebuildMs: 0, rebuilds: 0 };
  function setLook(l) {
    look = l; saveLook(l);
    if (!built) return;
    const t0 = performance.now();
    const a = bodyArgs(l), nb = buildBody(THREE, a.look, a.opts), old = body;
    nb.mesh.rotation.copy(old.mesh.rotation);
    root.add(nb.mesh); root.remove(old.mesh);
    const hull = old.mesh.children.find((c) => c.isSkinnedMesh);
    old.mesh.geometry.dispose(); if (old.material.gradientMap) old.material.gradientMap.dispose(); old.material.dispose();
    if (hull) hull.material.dispose();
    old.mesh.skeleton.dispose();
    const na = createAnimator(nb.bones); Object.assign(na.st, anim.st);
    body = nb; anim = na; anim.apply();
    stats0.rebuildMs = performance.now() - t0; stats0.rebuilds++;
  }
  function setPreview(on, lay) {
    if (on) {
      if (!P.active || P.mode !== 'walk') { ui.close(); return; }
      if (lay) { pv.fx = lay.fx; pv.fy = lay.fy; pv.h = lay.h; }
      if (!pv.on) {
        pv.on = true; pv.az = pv.azT = 0.75; pv.manualT = -1e9; pv.pickT = 0; pv.dEff = 0; pv.wasFp = P.fp; P.fp = false; pv.cfx = pv.fx; pv.cfy = pv.fy; pv.ch = pv.h;
        keys.clear(); dragging = false; pendDX = pendDY = 0;
        if (document.pointerLockElement === canvas) document.exitPointerLock();
        startCamBlend(0.5);
      }
    } else if (pv.on) {
      pv.on = false; P.fp = pv.wasFp; startCamBlend(0.5);
    }
  }
  // the preview camera: in front of the player at az (3/4 view; drag turns it), the character filling pv.h of the screen height
  // and centred at (pv.fx, pv.fy) of the viewport (the camera is moved sideways / up, not turned: no perspective skew)
  const PV_FOV = 34;
  // pedestrians walk everywhere here: keep the camera's line to the player clear of them (5 Hz; the view swings round to the nearest
  // free angle when one is about to step in front, unless the visitor has just turned it by hand)
  const PV_AZ = [0.75, -0.75, 1.45, -1.45, 0.1, -0.1, 1.9, -1.9];
  function pvClear(px, py, pz, a, dist, A) {
    const sx = Math.sin(a) * dist, sz = Math.cos(a) * dist, l2 = sx * sx + sz * sz;
    let m = 9;
    if (col.ready) { const t = col.cast(px, py + 1.3, pz, Math.sin(a), 0, Math.cos(a), dist + 0.5, 0); if (t < dist + 0.3) m = Math.max(0, (t - 0.3) / dist) * 0.94; }   // a wall behind the camera
    if (A) for (let i = 0; i < A.aX.length; i++) {
      if (!A.aOn[i]) continue;
      const dx = A.aX[i] - px, dz = A.aZ[i] - pz;
      if (dx * dx + dz * dz > (dist + 3) * (dist + 3)) continue;
      const t = clamp((dx * sx + dz * sz) / l2, 0, 1), d = Math.hypot(dx - sx * t, dz - sz * t) / (0.55 + 0.9 * t);   // wider the nearer the lens
      if (d < m) m = d;
    }
    return m;
  }
  function pvPick(px, py, pz, yawBody, dist) {
    const A = life && life.ready && life.debug ? life.debug() : null;
    if (performance.now() - pv.manualT < 4000 && pvClear(px, py, pz, yawBody + pv.azT, dist, A) > 0.5) return;
    if (pvClear(px, py, pz, yawBody + pv.azT, dist, A) >= 0.65) return;
    let best = pv.azT, bc = -1;
    for (const c of PV_AZ) { const m = pvClear(px, py, pz, yawBody + c, dist, A); if (m >= 0.95) { best = c; break; } if (m > bc) { bc = m; best = c; } }
    pv.azT = best;
  }
  function previewCam(dt, px, py, pz, yawBody) {
    const k = 1 - Math.exp(-dt * 8);
    pv.cfx += (pv.fx - pv.cfx) * k; pv.cfy += (pv.fy - pv.cfy) * k; pv.ch += (pv.h - pv.ch) * k;
    pv.fov = camera.aspect < 1 ? 52 : PV_FOV;          // portrait (phone): a wider lens, so the camera stays near and out of the tree canopies
    const t2 = Math.tan(pv.fov * Math.PI / 360), dist = (camera.aspect < 1 ? 1.8 : 1.95) / (pv.ch * 2 * t2);
    const nowMs = performance.now();
    if (nowMs - pv.pickT > 200) { pv.pickT = nowMs; pvPick(px, py, pz, yawBody, dist); }
    pv.az += wrap(pv.azT - pv.az) * (1 - Math.exp(-dt * 3));
    const a = yawBody + pv.az, p = camera.aspect < 1 ? 0.24 : 0.1, cp = Math.cos(p);
    let dEff = dist;                                   // closer in when a wall is behind the camera (the character just gets bigger)
    if (col.ready) { const t = col.cast(px, py + 1.3, pz, Math.sin(a), 0, Math.cos(a), dist + 0.5, 0); if (t < dist + 0.3) dEff = Math.max(1.7, t - 0.3); }
    if (!pv.dEff) pv.dEff = dEff; else pv.dEff += (dEff - pv.dEff) * (1 - Math.exp(-dt * (dEff < pv.dEff ? 14 : 3)));
    const halfH = pv.dEff * t2, halfW = halfH * camera.aspect;
    const yaw = a + Math.PI, rx = -Math.cos(yaw), rz = Math.sin(yaw);
    const fxv = Math.sin(yaw) * cp, fyv = -Math.sin(p), fzv = Math.cos(yaw) * cp;
    const ux = -rz * fyv, uy = rz * fxv - rx * fzv, uz = rx * fyv;       // camera up = right x forward
    const dx = (pv.cfx - 0.5) * 2 * halfW, dy = (pv.cfy - 0.5) * 2 * halfH;
    camPos.set(px + Math.sin(a) * cp * pv.dEff - rx * dx + ux * dy, py + 0.95 + Math.sin(p) * pv.dEff + uy * dy, pz + Math.cos(a) * cp * pv.dEff - rz * dx + uz * dy);
    if (col.ready) { const g = col.ground(camPos.x, camPos.y + 1.5, camPos.z, 3); if (g > -1e8 && camPos.y < g + 0.3) camPos.y = g + 0.3; }
    e1.set(-p, yaw + Math.PI, 0, 'YXZ'); camQuat.setFromEuler(e1);
  }
  function ensureVehicles() {
    if (vis || !life || !life.ready || !life.assets) return !!vis;
    vsim = createVehicleSim(col);
    vis = createVehicleVisuals(THREE, life, scene);
    return true;
  }
  function buildCollider() {
    if (!colBuilding) {
      colBuilding = col.build(o.getColliderRoots(), () => new Promise((r) => setTimeout(r, 0))).then((s) => {
        console.log(`[player] collider: ${s.meshes} meshes (${s.big} campus-wide), ${s.ms} ms, ${s.treesBuilt} trees built here (slowest ${s.slowestTreeMs} ms)`);
        return s;
      });
    }
    return colBuilding;
  }
  // everything built and every shader compiled before the first use, a piece per idle moment
  async function preload(idle) {
    if (preloaded) return;
    const t0 = performance.now();
    await idle(); buildMeshes();
    await idle(); await buildCollider();
    // wait for LIFE (it brings the vehicle bodies and material)
    for (let i = 0; i < 40 && !(o.getLife() && o.getLife().ready); i++) await new Promise((r) => setTimeout(r, 250));
    life = o.getLife();
    await idle(); ensureVehicles();
    try { streets = await createStreetsCars(THREE, o.landmarks || [], o.markShadows); } catch (e) { console.warn('[player] streets cars', e); }
    await idle();
    // compile the body's (skinned) shader and upload the new buffers: drawn once into a 1-pixel viewport with
    // everything else hidden, the scene's lights on (the same program variant as on screen)
    const objs = [root]; if (vis) objs.push(vis.group);
    try { await renderer.compileAsync(root, camera, scene); } catch (e) { /* first draw compiles */ }
    await idle();
    drawHidden(objs);
    // the first look at Doe: draw the spawn view once (1-pixel viewport), so the buffers and textures of everything
    // in it are on the GPU before F is pressed (otherwise that first frame took 50-100 ms)
    await idle();
    try { warmSpawnView(); } catch (e) { console.warn('[player] warm view', e); }
    preloaded = true;
    console.log(`[player] preloaded in ${Math.round(performance.now() - t0)} ms (spread over idle time)`);
  }
  function warmSpawnView() {
    const c = new THREE.PerspectiveCamera(CAM.fov, camera.aspect, 0.1, camera.far);
    c.layers.mask = camera.layers.mask;
    const y = groundBelow(DOE_SPAWN.x, 45, DOE_SPAWN.z), yaw = DOE_SPAWN.th, p = -0.1, cp = Math.cos(p);
    const dx = Math.sin(yaw) * cp, dy = -Math.sin(p), dz = Math.cos(yaw) * cp, rx = -Math.cos(yaw), rz = Math.sin(yaw);
    c.position.set(DOE_SPAWN.x + rx * CAM.shoulder - dx * CAM.dist, y + CAM.head - dy * CAM.dist + 0.1, DOE_SPAWN.z + rz * CAM.shoulder - dz * CAM.dist);
    c.quaternion.setFromEuler(e1.set(-p, yaw + Math.PI, 0, 'YXZ'));
    c.updateMatrixWorld(true);
    const vp = renderer.getViewport(new THREE.Vector4()), sc = renderer.getScissor(new THREE.Vector4()), scOn = renderer.getScissorTest(), sh = renderer.shadowMap.needsUpdate;
    renderer.shadowMap.needsUpdate = false;
    renderer.setViewport(0, 0, 1, 1); renderer.setScissor(0, 0, 1, 1); renderer.setScissorTest(true);
    try { renderer.render(scene, c); } finally { renderer.setViewport(vp); renderer.setScissor(sc); renderer.setScissorTest(scOn); renderer.shadowMap.needsUpdate = sh; }
  }
  function drawHidden(objs) {
    const hidden = [];
    for (const c of scene.children) if (c.visible && !c.isLight && !objs.includes(c)) { hidden.push(c); c.visible = false; }
    const was = objs.map((x) => x.visible), culled = [];
    objs.forEach((x) => { x.visible = true; x.traverse((m) => { if (m.isMesh && m.frustumCulled) { m.frustumCulled = false; culled.push(m); } }); });
    // make sure every instanced mesh draws at least one instance
    const counts = [];
    objs.forEach((x) => x.traverse((m) => { if (m.isInstancedMesh) { counts.push([m, m.count]); m.count = Math.max(1, m.count); } }));
    const vp = renderer.getViewport(new THREE.Vector4()), sc = renderer.getScissor(new THREE.Vector4()), scOn = renderer.getScissorTest(), sh = renderer.shadowMap.needsUpdate;
    renderer.shadowMap.needsUpdate = false;
    renderer.setViewport(0, 0, 1, 1); renderer.setScissor(0, 0, 1, 1); renderer.setScissorTest(true);
    try { renderer.render(scene, camera); } finally {
      renderer.setViewport(vp); renderer.setScissor(sc); renderer.setScissorTest(scOn); renderer.shadowMap.needsUpdate = sh;
      hidden.forEach((c) => { c.visible = true; }); objs.forEach((x, i) => { x.visible = was[i]; }); culled.forEach((m) => { m.frustumCulled = true; });
      counts.forEach(([m, c]) => { m.count = c; });
    }
  }

  // ------------------------------------------------------------------ ground and walls
  // Walkable ground under (x, fromY, z), or -Infinity when there is none: then the walk step lets gravity act. Never a
  // height derived from the player's own (the app's terrainY falls back to walkState.groundY = the player's y on a miss,
  // which held a player in the air for good), and never shrubs, foliage, water, instanced props or decor.
  function groundBelow(x, fromY, z) {
    if (col.ready) {
      // a short ray first (it only tests the few meshes near the feet), a long one when falling or teleporting
      let g = col.ground(x, fromY, z, 3);
      if (g > -1e8) return g;
      g = col.ground(x, fromY, z, 160);
      if (g > -1e8) return g;
    }
    // collision index still building (walk mode entered right after the map shows) or missing something: the same
    // rules as collide.js, on a plain raycast (the app's sampleGround took instanced shrubs and canopies as ground)
    return fallbackGround(x, fromY, z);
  }
  const fbRay = new THREE.Raycaster(), fbO = new THREE.Vector3(), fbD = new THREE.Vector3(0, -1, 0), fbN = new THREE.Vector3(), fbHits = [];
  let fbList = null, fbN0 = -1;
  function fbSkip(m) {
    if (!m.isMesh || m.isInstancedMesh || m.isSkinnedMesh || !m.geometry || !m.geometry.attributes.position) return true;
    for (let p = m; p; p = p.parent) if (p.userData && p.userData.noCollide) return true;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    return mats.some((mm) => mm && /foliage|leaf|leaves|canopy|water|shrub|hedge|juniper/i.test(mm.name || ''));
  }
  function fallbackGround(x, fromY, z) {
    const roots = o.getColliderRoots ? o.getColliderRoots().filter(Boolean) : [];
    if (!fbList || roots.length !== fbN0) {
      fbList = []; fbN0 = roots.length;
      for (const r of roots) r.traverse((m) => { if (!fbSkip(m) && !/shrub|hedge|juniper|foliage|canopy|tree/i.test(m.name || '')) fbList.push(m); });
    }
    fbO.set(x, fromY, z); fbRay.set(fbO, fbD); fbRay.far = 200;
    fbHits.length = 0;
    fbRay.intersectObjects(fbList, false, fbHits);
    for (const h of fbHits) {
      if (h.face) { fbN.copy(h.face.normal).transformDirection(h.object.matrixWorld); if (fbN.y < 0.35) continue; }
      return h.point.y;
    }
    return -Infinity;
  }
  // character vs walls: rays at knee and chest along the move, then push out of anything closer than R around the waist
  const MW = { x: 0, z: 0 };
  let mwPar = 0;
  function moveWalls(x0, z0, y, dx, dz) {
    MW.x = x0 + dx; MW.z = z0 + dz;
    if (!col.ready) return MW;
    const R = WALK.R;
    // along the move (knee and chest): take away the part of the move that goes into a wall, keep the slide
    for (let k = 0; k < 2; k++) {
      const d = Math.hypot(dx, dz);
      if (d < 1e-6) break;
      const t = col.cast(x0, y + (k ? 1.35 : 0.6), z0, dx / d, 0, dz / d, d + R, 2);
      if (t < d + R) {
        let nx = col.out.nx, nz = col.out.nz; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
        const along = dx * nx + dz * nz;
        if (along < 0) { dx -= along * nx; dz -= along * nz; }
      }
    }
    let x = x0 + dx, z = z0 + dz;
    // then out of anything closer than R around the waist (corners, turning against a wall): three of six directions
    // per step, alternating, so all six are checked every two steps (1/30 s)
    mwPar ^= 1;
    for (let k = mwPar; k < 6; k += 2) {
      const a = k * Math.PI / 3 + 0.26, ux = Math.sin(a), uz = Math.cos(a);
      const t = col.cast(x, y + 0.95, z, ux, 0, uz, R, 2);
      if (t < R) { const nx = col.out.nx, nz = col.out.nz, l = Math.hypot(nx, nz) || 1; x += nx / l * (R - t); z += nz / l * (R - t); }
    }
    MW.x = x; MW.z = z;
    return MW;
  }
  // character vs vehicles (circle against oriented boxes)
  function pushFromVehicles(x, z) {
    MW.x = x; MW.z = z;
    for (let k = 0; k < nNear; k++) {
      const b = k * 12;
      if (near[b] === 3) continue;
      const dx = x - near[b + 2], dz = z - near[b + 4], fx = Math.sin(near[b + 5]), fz = Math.cos(near[b + 5]);
      const a = dx * fx + dz * fz, l = dx * fz - dz * fx, hl = near[b + 6] + WALK.R, hw = near[b + 7] + WALK.R;
      if (Math.abs(a) >= hl || Math.abs(l) >= hw) continue;
      const pa = hl - Math.abs(a), pl = hw - Math.abs(l);
      if (pa < pl) { const s = a >= 0 ? 1 : -1; x += fx * s * pa; z += fz * s * pa; }
      else { const s = l >= 0 ? 1 : -1; x += fz * s * pl; z -= fx * s * pl; }
    }
    MW.x = x; MW.z = z;
    return MW;
  }

  // ------------------------------------------------------------------ walking (one fixed step)
  function readMove() {
    let f = 0, r = 0;
    if (pv.on) { mv.x = mv.z = 0; mv.on = false; return; }
    if (keys.has('w') || keys.has('arrowup')) f += 1;
    if (keys.has('s') || keys.has('arrowdown')) f -= 1;
    if (keys.has('d') || keys.has('arrowright')) r += 1;
    if (keys.has('a') || keys.has('arrowleft')) r -= 1;
    const fx = Math.sin(cam.tyaw), fz = Math.cos(cam.tyaw), rx = -fz, rz = fx;
    let wx = fx * f + rx * r, wz = fz * f + rz * r;
    const l = Math.hypot(wx, wz);
    if (l > 0) { wx /= l; wz /= l; }
    mv.x = wx; mv.z = wz; mv.on = l > 0;
  }
  const mv = { x: 0, z: 0, on: false };
  const SAFE = { x: DOE_SPAWN.x, y: 40, z: DOE_SPAWN.z };     // the last place the feet were on real ground
  function walkStep(h, auto) {
    P.px = P.x; P.py = P.y; P.pz = P.z; P.pth = P.th;
    if (auto) { mv.x = auto.x; mv.z = auto.z; mv.on = auto.on; } else readMove();
    const running = !auto && keys.has('shift');
    let tsp = mv.on ? (running ? WALK.run : WALK.walk) * (auto ? auto.speed : 1) : 0;
    const th0 = P.th;
    if (P.fp && !auto) {
      // first person: face the camera, move (and strafe) where the keys say
      P.th = cam.tyaw;
      const tvx = mv.x * tsp * P.slopeMul, tvz = mv.z * tsp * P.slopeMul;
      const speeding = tvx * tvx + tvz * tvz > P.vx * P.vx + P.vz * P.vz;
      let k = 1 - Math.exp(-(speeding ? WALK.accel : WALK.decel) * h); if (!P.grounded) k *= 0.12;
      P.vx += (tvx - P.vx) * k; P.vz += (tvz - P.vz) * k;
      P.sp = Math.hypot(P.vx, P.vz); P.vdir = P.th;
    } else {
      // Third person. The direction of travel (vdir) follows the keys in the camera's frame quickly and exactly (it
      // ends on the camera's own heading with W alone: no drift to one side), the body turns towards it a little
      // more slowly (that is the visible turn), and the speed eases in and out. A reversal brakes before it turns.
      if (!mv.on && P.sp < 0.05) P.vdir = P.th;                       // standing: the body stays as it is
      if (mv.on && (P.grounded || P.coyote > 0)) {
        const want = Math.atan2(mv.x, mv.z);
        if (P.sp < 0.2) P.vdir = want;                                  // from a stand: set off the right way at once
        else {
          const d = wrap(want - P.vdir);
          if (Math.abs(d) > 2.3) { tsp = 0; if (P.sp < 0.5) P.vdir = want; }    // about-turn: slow down first
          else P.vdir = wrap(P.vdir + (Math.abs(d) < 0.004 ? d : clamp(d * (1 - Math.exp(-WALK.turnV * h)), -WALK.turnVMax * h, WALK.turnVMax * h)));
        }
      }
      // the body faces the direction of travel; while it is still turning round (turn in place) it holds back
      const fd = wrap(P.vdir - P.th);
      P.th = wrap(P.th + (Math.abs(fd) < 0.004 ? fd : clamp(fd * (1 - Math.exp(-WALK.face * h)), -WALK.faceMax * h, WALK.faceMax * h)));
      const al = Math.cos(wrap(P.vdir - P.th));
      tsp *= (al > 0.7 ? 1 : Math.max(0, (al + 0.1) / 0.8)) * P.slopeMul;
      if (P.grounded) {
        // eased: an exponential approach, capped by the acceleration (no jump to full speed, no hard stop)
        const a = tsp > P.sp ? WALK.accel + (WALK.accelRun - WALK.accel) * (running ? 1 : 0) : WALK.decel;
        P.sp += clamp((tsp - P.sp) * (1 - Math.exp(-WALK.ease * h)), -a * h, a * h);
        if (tsp === 0 && P.sp < 0.02) P.sp = 0;
        P.vx = Math.sin(P.vdir) * P.sp; P.vz = Math.cos(P.vdir) * P.sp;
      }
    }
    // walk .. run blend from the speed itself (stride, arm swing, footsteps, FOV all follow it, no switch on Shift)
    P.runK = clamp((P.sp - WALK.walk) / (WALK.run - WALK.walk), 0, 1);
    P.running = P.runK > 0.5;
    P.turn += (wrap(P.th - th0) / h - P.turn) * Math.min(1, h * 10);
    // move, walls, vehicles, map bounds
    let nx = P.x, nz = P.z;
    if (Math.abs(P.vx) + Math.abs(P.vz) > 1e-4) { moveWalls(P.x, P.z, P.y, P.vx * h, P.vz * h); nx = MW.x; nz = MW.z; }
    pushFromVehicles(nx, nz); nx = MW.x; nz = MW.z;
    nx = clamp(nx, BBOX.xmin, BBOX.xmax); nz = clamp(nz, BBOX.zmin, BBOX.zmax);
    if (nx < NOGO.xmax && nz < NOGO.zmin) { if (P.x >= NOGO.xmax) nx = NOGO.xmax; else nz = NOGO.zmin; }
    const g = groundBelow(nx, P.y + WALK.stepUp + 0.35, nz);
    const dist = Math.hypot(nx - P.x, nz - P.z);
    let gy = g;
    if (g - P.y > WALK.stepUp && P.grounded) {
      P.sp *= 0.3; P.vx *= 0.3; P.vz *= 0.3; P.moved = 0;              // a ledge too high to step onto
      gy = groundBelow(P.x, P.y + WALK.stepUp + 0.35, P.z);
    } else {
      if (dist > 0.01 && P.grounded) {
        const s = (g - P.y) / dist;
        const mul = s > 0 ? 1 - Math.min(0.4, s * 0.9) : 1 - Math.min(0.2, -s * 0.4);
        P.slopeMul += (mul - P.slopeMul) * Math.min(1, h * 6);
      }
      P.moved = dist; P.ex = nx - P.x; P.ez = nz - P.z;
      P.x = nx; P.z = nz;
    }
    // jump (one per press, with a short buffer and coyote time) and gravity
    const space = keys.has(' ') && !pv.on;
    if (space && !P.jumpHeld) P.jumpBuf = 0.12;
    P.jumpHeld = space;
    if (P.jumpBuf > 0) P.jumpBuf -= h;
    if (P.coyote > 0) P.coyote -= h;
    if (!auto && P.jumpBuf > 0 && (P.grounded || P.coyote > 0)) { P.vy = WALK.jumpV; P.grounded = false; P.coyote = 0; P.jumpBuf = 0; }
    if (P.grounded && !(gy >= P.y - 0.3)) { P.grounded = false; P.coyote = 0.12; P.vy = 0; }   // the support is gone (or there is none: gy -Infinity): fall
    if (P.grounded) {
      P.y += (gy - P.y) * Math.min(1, h * 18);
      if (Math.abs(gy - P.y) < 0.004) P.y = gy;
    } else {
      P.vy -= WALK.g * h; P.y += P.vy * h;
      if (P.y <= gy) { if (P.vy < -2.5) P.land = Math.min(1, -P.vy / 7); P.y = gy; P.vy = 0; P.grounded = true; }
      else if ((P.airT += h) > 4 || P.y < -200) {                       // nothing under for 4 s (out of the world): back to the last ground
        P.x = P.px = SAFE.x; P.y = P.py = SAFE.y; P.z = P.pz = SAFE.z; P.vy = 0; P.sp = P.vx = P.vz = 0; P.grounded = true;
      }
    }
    if (P.grounded) { P.airT = 0; if (gy > -1e8 && Math.abs(gy - P.y) < 0.05) { SAFE.x = P.x; SAFE.y = P.y; SAFE.z = P.z; } }
    P.air += ((P.grounded ? 0 : 1) - P.air) * Math.min(1, h * 12);
    P.land = Math.max(0, P.land - h * 3.2);
    // steps: one footfall per half cycle, sound in sync
    const stride = WALK.strideWalk + (WALK.strideRun - WALK.strideWalk) * P.runK;
    const before = Math.floor((P.phase - Math.PI / 2) / Math.PI);
    if (P.grounded) P.phase += (P.moved / stride) * Math.PI;
    if (Math.floor((P.phase - Math.PI / 2) / Math.PI) !== before && P.sp > 0.4) o.playStep(P.running);
  }

  // walk mode entered before the collision index is ready (right after the map shows): stand still on the ground until it is
  let holdToast = false;
  function holdStill() {
    P.px = P.x; P.py = P.y; P.pz = P.z; P.pth = P.th; P.sp = P.vx = P.vz = 0; P.moved = 0; P.vy = 0; P.grounded = true;
    if (!holdToast && o.showToast) { holdToast = true; o.showToast('Getting the ground ready…'); }
  }

  // ------------------------------------------------------------------ interaction: what is near enough to get into
  let streets = null;
  function streetsLookup() { return streets; }
  function scanTarget() {
    target.kind = 0; target.d = 9;
    if (!life || !life.ready || !vis) return;
    nNear = life.vehiclesNear(P.x, P.z, 9, near, true);
    for (let k = 0; k < nNear; k++) {
      const b = k * 12, kind = near[b], v = near[b + 8];
      if (Math.abs(near[b + 3] - P.y) > 1.6) continue;
      if (v > 9) continue;
      const dx = P.x - near[b + 2], dz = P.z - near[b + 4], fx = Math.sin(near[b + 5]), fz = Math.cos(near[b + 5]);
      const a = dx * fx + dz * fz, l = dx * fz - dz * fx;
      const da = Math.max(0, Math.abs(a) - near[b + 6]), dl = Math.max(0, Math.abs(l) - near[b + 7]);
      const d = Math.hypot(da, dl) + (kind === 3 ? 0.15 : 0);
      if (d < (kind === 3 ? 1.1 : 1.4) && d < target.d) {
        target.kind = kind; target.id = near[b + 1]; target.src = 'life'; target.d = d; target.type = near[b + 9];
        target.x = near[b + 2]; target.y = near[b + 3]; target.z = near[b + 4]; target.th = near[b + 5]; target.moving = v > 0.3;
      }
    }
    const st = streetsLookup();
    if (st) {
      const k = st.nearest(P.x, P.z, 1.4);
      if (k >= 0 && st.d < target.d) {
        target.kind = 4; target.id = k; target.src = 'streets'; target.d = st.d; target.type = st.type(k); target.moving = false;
      }
    }
  }
  function promptFor() {
    if (P.mode === 'drive') {
      const s = vsim.speed();
      if (s < 0.5) hud.setPrompt('Get out', SPEC[E.type].name); else hud.setPrompt('', '');
      return;
    }
    if (P.mode !== 'walk' || !target.kind) { hud.setPrompt('', ''); return; }
    const sp = SPEC[target.type];
    hud.setPrompt(sp.cls === 'scooter' ? 'Ride' : 'Get in', sp.name + (target.moving ? ' · it will stop' : ''));
  }

  // ------------------------------------------------------------------ entering
  const SEAT = new Float32Array(3);
  function seatLocal(type) { const s = SPEC[type].seat; SEAT[0] = s[0]; SEAT[1] = s[1]; SEAT[2] = s[2]; return SEAT; }
  function doorLocal(type, side) {      // where you stand to get in (vehicle frame: +x left)
    const sp = SPEC[type];
    if (sp.cls === 'scooter') return [0.42 * side, -0.05];
    const hw = vsim.S.hw;
    return [(hw + 0.5) * side, sp.cls === 'cart' ? 0.12 : type === 4 ? vsim.S.hl - 1.2 : 0.15];
  }
  function startEnter() {
    if (!target.kind || !ensureVehicles()) return;
    E.kind = target.kind; E.id = target.id; E.src = target.src; E.type = target.type; E.t = 0; E.exitPending = false;
    if (E.src === 'life' && target.moving) { life.requestStop(E.kind, E.id, true); E.phase = 'stop'; }
    else E.phase = 'take';
    P.mode = 'enter';
    hud.setPrompt('', '');
  }
  function takeNow() {
    let x, y, z, th, pitch = 0, roll = 0, type, paint, accent;
    if (E.src === 'life') {
      life.requestStop(E.kind, E.id, false);
      const T = life.takeVehicle(E.kind, E.id);
      if (!T) { P.mode = 'walk'; return false; }
      x = T.x; y = T.y; z = T.z; th = T.yaw; pitch = T.pitch; roll = T.roll; type = T.type; paint = T.paint; accent = T.acc;
    } else {
      const st = streetsLookup(); if (!st) { P.mode = 'walk'; return false; }
      const c = st.take(E.id); x = c.x; y = groundBelow(c.x, 200, c.z); if (!(y > -1e8)) y = P.y; z = c.z; th = c.th; type = c.type; paint = c.paint; accent = 4;
    }
    E.type = type; E.paint = paint; E.acc = accent; E.roll0 = roll;
    vsim.setup(type, life, x, y, z, th, pitch, roll, 0);
    vis.show(type, paint, accent);
    // the nearer door (left = driver's side), unless a wall is in the way
    const S = vsim.S, fx = Math.sin(th), fz = Math.cos(th);
    const lside = (P.x - x) * fz - (P.z - z) * fx >= 0 ? 1 : -1;
    E.side = SPEC[type].cls === 'car' ? 1 : lside;
    if (SPEC[type].cls === 'car' && sideBlocked(1)) E.side = -1;
    E.phase = 'walk'; E.t = 0;
    void S;
    return true;
  }
  function sideBlocked(side) {
    const S = vsim.S, fx = Math.sin(S.th), fz = Math.cos(S.th), d = S.hw + 0.7;
    const t = col.cast(S.x, S.y + 0.9, S.z, fz * side, 0, -fx * side, d, 0);
    return t < d;
  }
  function doorWorld(side, out) {
    const S = vsim.S, [lx, lz] = doorLocal(E.type, side), fx = Math.sin(S.th), fz = Math.cos(S.th);
    out[0] = S.x + fz * lx + fx * lz; out[1] = S.z - fx * lx + fz * lz;
    return out;
  }
  const DW = [0, 0];
  const auto = { x: 0, z: 0, on: false, speed: 1 };
  function enterStep(h) {
    E.t += h;
    if (E.phase === 'stop') {
      // the car pulls up; walk towards it meanwhile
      auto.on = false; walkStep(h, auto);
      if (life.speedOf(E.kind, E.id) < 0.3 || E.t > 3) { if (!takeNow()) return; }
      return;
    }
    if (E.phase === 'take') { if (!takeNow()) return; }
    const S = vsim.S;
    if (E.phase === 'walk') {
      vsim.S.px = S.x; vsim.S.py = S.y; vsim.S.pz = S.z;
      doorWorld(E.side, DW);
      const dx = DW[0] - P.x, dz = DW[1] - P.z, d = Math.hypot(dx, dz);
      if (d < 0.22 || E.t > 3.5) {
        E.phase = 'in'; E.t = 0; E.sx = P.x; E.sy = P.y; E.sz = P.z; E.sth = P.th; P.sp = 0;
        startCamBlend(1.1); cam.yaw = S.th; cam.tpitch = cam.vpitch = 0.22; cam.toff = cam.off = 0; cam.eff = 99;
        audio.door(o.getAudio()); return;
      }
      auto.x = dx / d; auto.z = dz / d; auto.on = true; auto.speed = d < 1.2 ? 0.55 + d * 0.4 : 1;
      walkStep(h, auto);
      // knocked-over scooters are stood up while you walk to them
      if (SPEC[E.type].cls === 'scooter') { S.gr *= Math.exp(-h * 5); S.roll = S.gr; S.proll = S.roll; }
      return;
    }
    if (E.phase === 'in') {
      P.px = P.x; P.py = P.y; P.pz = P.z; P.pth = P.th;
      const dur = SPEC[E.type].cls === 'scooter' ? 0.45 : 0.7, u = Math.min(1, E.t / dur), s = smooth(u);
      seatWorld(seatV);
      P.x = E.sx + (seatV.x - E.sx) * s; P.y = E.sy + (seatV.y - E.sy) * s; P.z = E.sz + (seatV.z - E.sz) * s;
      P.th = E.sth + wrap(S.th - E.sth) * s;
      if (SPEC[E.type].cls === 'scooter') { S.gr *= Math.exp(-h * 8); S.roll = S.gr; }
      if (u >= 1) {
        P.mode = 'drive'; E.t = 0;
        if (!hintShown.drive) { hintShown.drive = true; saveHints(); showDriveHint(); }
      }
    }
  }
  function seatWorld(out) {
    const S = vsim.S, s = seatLocal(E.type), fx = Math.sin(S.th), fz = Math.cos(S.th);
    out.set(S.x + fz * s[0] + fx * s[2], S.y + s[1], S.z - fx * s[0] + fz * s[2]);
    return out;
  }

  // ------------------------------------------------------------------ driving
  function driveStep(h) {
    const S = vsim.S;
    inp.thr = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
    inp.steer = (keys.has('a') || keys.has('arrowleft') ? 1 : 0) - (keys.has('d') || keys.has('arrowright') ? 1 : 0);
    inp.hand = keys.has(' ') ? 1 : 0; inp.boost = keys.has('shift') ? 1 : 0;
    if (E.exitPending) { inp.thr = 0; inp.hand = 1; inp.boost = 0; }
    nNear = life && life.ready ? life.vehiclesNear(S.x, S.z, 16, near, false) : 0;
    vsim.step(h, inp, near, nNear);
    if (S.impact > 2) { audio.thump(o.getAudio(), S.impact); cam.shake = Math.min(1, cam.shake + S.impact * 0.08); }
    P.px = P.x; P.py = P.y; P.pz = P.z; P.pth = P.th;
    seatWorld(seatV); P.x = seatV.x; P.y = seatV.y; P.z = seatV.z; P.th = S.th;
    if (E.exitPending && vsim.speed() < 0.6) beginExit();
  }
  function beginExit() {
    const S = vsim.S;
    let side = 1;
    if (sideBlocked(1)) { side = -1; if (sideBlocked(-1)) { o.showToast && o.showToast('No room to get out here'); E.exitPending = false; return; } }
    if (SPEC[E.type].cls !== 'car') side = sideBlocked(1) ? -1 : 1;
    E.side = side; E.phase = 'out'; E.t = 0; E.exitPending = false; E.sx = P.x; E.sy = P.y; E.sz = P.z; E.sth = P.th;
    S.vx = S.vz = 0; S.w = 0;
    P.mode = 'exit';
    startCamBlend(0.9);
    cam.tyaw = cam.yaw = S.th; cam.tpitch = cam.pitch = 0.2;
    audio.door(o.getAudio());
  }
  function exitStep(h) {
    E.t += h;
    const S = vsim.S;
    S.px = S.x; S.py = S.y; S.pz = S.z; S.pth = S.th; S.ppitch = S.pitch; S.proll = S.roll; S.psteer = S.steer; S.pspin = S.spin;
    S.steer *= Math.exp(-h * 6);
    P.px = P.x; P.py = P.y; P.pz = P.z; P.pth = P.th;
    const dur = SPEC[E.type].cls === 'scooter' ? 0.4 : 0.6, u = Math.min(1, E.t / dur), s = smooth(u);
    doorWorld(E.side, DW);
    let gy = groundBelow(DW[0], S.y + 1.2, DW[1]); if (!(gy > -1e8)) gy = S.y;
    P.x = E.sx + (DW[0] - E.sx) * s; P.z = E.sz + (DW[1] - E.sz) * s; P.y = E.sy + (gy - E.sy) * s;
    const faceOut = S.th + (SPEC[E.type].cls === 'scooter' ? 0 : E.side * Math.PI * 0.35);
    P.th = E.sth + wrap(faceOut - E.sth) * s;
    if (u >= 1) finishExit(gy);
  }
  function finishExit(gy) {
    const S = vsim.S;
    // the vehicle stays where it is, parked, and belongs to LIFE again
    if (E.src === 'life') life.parkVehicle(E.kind, E.id, S.x, S.y, S.z, S.th, S.gp, SPEC[E.type].cls === 'scooter' ? 0 : S.gr);
    else { const id = life.addParkedCar(E.type, E.paint, E.acc, S.x, S.y, S.z, S.th, S.gp, S.gr); E.src = 'life'; E.kind = 1; E.id = id; }
    vis.show(-1); S.on = false;
    P.mode = 'walk'; P.y = gy; P.vy = 0; P.grounded = true; P.sp = 0; P.vx = P.vz = 0; P.air = 0;
    P.px = P.x; P.py = P.y; P.pz = P.z; P.pth = P.th;
  }

  // ------------------------------------------------------------------ camera
  function startCamBlend(dur) {
    if (!cam.fromPos) { cam.fromPos = new THREE.Vector3(); cam.fromQuat = new THREE.Quaternion(); }
    cam.fromPos.copy(camera.position); cam.fromQuat.copy(camera.quaternion); cam.blendT = 0; cam.blendDur = dur;
  }
  // critically damped spring towards target (angular frequency w) over dt; returns the position, SPV the velocity
  let SPV = 0;
  function springX(x, v, target, w, dt) {
    const y = x - target, e = Math.exp(-w * dt), t = (v + w * y) * dt;
    SPV = (v - w * t) * e;
    return target + (y + t) * e;
  }
  // third-person follow (walking) or chase (driving): computes camPos/camQuat
  function followCam(dt, px, py, pz, isDrive, S) {
    let yaw, pitch, dist, headY;
    if (isDrive) {
      const sp = SPEC[E.type], v = vsim.speed();
      // the chase camera swings in behind the vehicle with a little lag; mouse looks around, then it comes back
      const back = S.vLong < -2 ? S.th + Math.PI : S.th;
      if (performance.now() - cam.lastMouse > 1300) cam.toff *= Math.exp(-dt * 2.2);
      cam.off += (cam.toff - cam.off) * (1 - Math.exp(-dt * 18));
      cam.yaw += wrap(back - cam.yaw) * (1 - Math.exp(-dt * 3.2));
      yaw = cam.yaw + cam.off;
      cam.vpitch += (cam.tpitch - cam.vpitch) * (1 - Math.exp(-dt * 18));
      pitch = clamp(cam.vpitch, -0.3, 1.1);
      dist = sp.camDist * cam.dist / CAM.dist * (1 + 0.12 * Math.min(1, v / sp.boost));
      headY = sp.camH * 0.62;
    } else {
      cam.yaw += wrap(cam.tyaw - cam.yaw) * (1 - Math.exp(-dt * 28));
      cam.pitch += (cam.tpitch - cam.pitch) * (1 - Math.exp(-dt * 28));
      yaw = cam.yaw; pitch = cam.pitch; dist = cam.dist; headY = CAM.head;
    }
    // pivot: follows the player tightly sideways, more softly up and down (stairs, kerbs)
    if (isDrive) {
      const ky = 1 - Math.exp(-dt * 9), kx = 1 - Math.exp(-dt * 14);
      cam.pvx += (px - cam.pvx) * kx; cam.pvz += (pz - cam.pvz) * kx; cam.pvy += (py + headY - cam.pvy) * ky;
      cam.svx = cam.svy = cam.svz = 0;
    } else {
      // on foot: critically damped springs (no overshoot; exact for any frame time, so 60, 120 or 144 Hz look the same)
      const wx = 18, wy = 11;
      cam.pvx = springX(cam.pvx, cam.svx, px, wx, dt); cam.svx = SPV;
      cam.pvz = springX(cam.pvz, cam.svz, pz, wx, dt); cam.svz = SPV;
      cam.pvy = springX(cam.pvy, cam.svy, py + headY, wy, dt); cam.svy = SPV;
    }
    if (Math.abs(px - cam.pvx) > 6 || Math.abs(pz - cam.pvz) > 6 || Math.abs(py + headY - cam.pvy) > 6) { cam.pvx = px; cam.pvy = py + headY; cam.pvz = pz; cam.svx = cam.svy = cam.svz = 0; }
    const cp = Math.cos(pitch), dx = Math.sin(yaw) * cp, dy = -Math.sin(pitch), dz = Math.cos(yaw) * cp;
    const rx = -Math.cos(yaw), rz = Math.sin(yaw), sh = isDrive ? 0 : CAM.shoulder;
    const hx = cam.pvx, hy = cam.pvy, hz = cam.pvz;
    // wanted position, then pulled in front of anything between the head and the camera
    let wx = hx + rx * sh - dx * dist, wy = hy - dy * dist + (isDrive ? 0.25 : 0.1), wz = hz + rz * sh - dz * dist;
    let lx = wx - hx, ly = wy - hy, lz = wz - hz; const L = Math.hypot(lx, ly, lz) || 1; lx /= L; ly /= L; lz /= L;
    const t = col.ready ? col.cast(hx, hy, hz, lx, ly, lz, L + 0.3, 0) : Infinity;
    const allowed = t < L + 0.3 ? Math.max(0.3, t - 0.3) : L;
    // in front of anything in the way: quickly but not in one frame (a lamp post or railing passing behind used to make
    // the camera pop), back out slowly
    if (allowed < cam.eff) cam.eff += (allowed - cam.eff) * (1 - Math.exp(-dt * (isDrive ? 14 : 22)));
    else cam.eff += (allowed - cam.eff) * (1 - Math.exp(-dt * 3));
    if (cam.eff > L) cam.eff = L;
    wx = hx + lx * cam.eff; wy = hy + ly * cam.eff; wz = hz + lz * cam.eff;
    if (col.ready) { const g = col.ground(wx, Math.min(wy + 1.5, hy + 0.15), wz, 3.5); if (g > -1e8 && wy < g + 0.3) wy = g + 0.3; }
    if (cam.shake > 0.001) { const s = cam.shake * 0.12; wx += (Math.random() - 0.5) * s; wy += (Math.random() - 0.5) * s; wz += (Math.random() - 0.5) * s; cam.shake *= Math.exp(-dt * 7); }
    camPos.set(wx, wy, wz);
    e1.set(-pitch, yaw + Math.PI, 0, 'YXZ'); camQuat.setFromEuler(e1);
  }
  function fpCam(dt, px, py, pz, isDrive, S, bodyM) {
    let yaw, pitch;
    if (isDrive) {
      if (performance.now() - cam.lastMouse > 1300) cam.toff *= Math.exp(-dt * 2.2);
      cam.off += (cam.toff - cam.off) * (1 - Math.exp(-dt * 18));
      yaw = S.th + cam.off; pitch = clamp(cam.tpitch - 0.15, -0.6, 0.8);
      const sp = SPEC[E.type], s = sp.seat;
      v3.set(s[0], sp.cls === 'scooter' ? 1.75 : sp.cls === 'cart' ? 1.45 : E.type === 4 ? 2.4 : E.type === 3 ? 1.55 : 1.18, s[2] + (sp.cls === 'scooter' ? -0.05 : 0.05)).applyMatrix4(bodyM);
      camPos.copy(v3);
      e1.set(-pitch + (sp.cls === 'car' ? 0 : 0), yaw + Math.PI, 0, 'YXZ'); camQuat.setFromEuler(e1);
      q1.setFromRotationMatrix(m4.extractRotation(bodyM));
      // follow the body's pitch and roll a little
      return;
    }
    cam.yaw += wrap(cam.tyaw - cam.yaw) * (1 - Math.exp(-dt * 30));
    cam.pitch += (cam.tpitch - cam.pitch) * (1 - Math.exp(-dt * 30));
    yaw = cam.yaw; pitch = cam.pitch;
    // head-bob and sway only in first person, tied to the steps
    const tAmp = P.grounded ? Math.min(1, P.sp / WALK.walk) * (1 + 0.7 * P.runK) : 0;
    cam.bobAmp += (tAmp - cam.bobAmp) * Math.min(1, dt * 6);
    const bobY = (0.5 - Math.abs(Math.sin(P.phase))) * 0.03 * cam.bobAmp, sway = Math.sin(P.phase) * 0.016 * cam.bobAmp;
    cam.roll += (sway * 0.35 - cam.roll) * Math.min(1, dt * 8);
    const rx = -Math.cos(yaw), rz = Math.sin(yaw);
    camPos.set(px + rx * sway + Math.sin(yaw) * 0.1, py + BODY.eyeY + bobY - P.land * 0.12, pz + rz * sway + Math.cos(yaw) * 0.1);
    e1.set(-pitch, yaw + Math.PI, cam.roll, 'YXZ'); camQuat.setFromEuler(e1);
  }

  // ------------------------------------------------------------------ per-frame
  function update(dt, now) {
    if (!P.active) return;
    const t0 = performance.now();
    if (!built) buildMeshes();
    if (!life) life = o.getLife();
    if (life && life.ready && !vis) ensureVehicles();
    if (!col.ready) buildCollider();
    // mouse
    const sens = CAM.sens;
    if (pendDX || pendDY) {
      if (pv.on) { pv.azT = pv.az = pv.az - pendDX * 0.006; pv.manualT = performance.now(); }
      else if (P.mode === 'drive') { cam.toff = clamp(cam.toff - pendDX * sens, -Math.PI, Math.PI); cam.tpitch = clamp(cam.tpitch + pendDY * sens, -0.3, 1.1); }
      else { cam.tyaw = wrap(cam.tyaw - pendDX * sens); cam.tpitch = clamp(cam.tpitch + pendDY * sens, P.fp ? -1.35 : -0.6, P.fp ? 1.35 : 1.2); }
      if (P.mode !== 'drive' && Math.abs(wrap(cam.tyaw - cam.yaw)) > Math.PI) cam.yaw = cam.tyaw;
      pendDX = pendDY = 0; cam.lastMouse = performance.now();
    }
    if (pv.on) wheelD = 0;
    if (wheelD) { cam.dist = clamp(cam.dist * Math.exp(wheelD * 0.0012), CAM.minDist, CAM.maxDist); wheelD = 0; }
    // fixed steps on our own clock (app's dt is capped at 50 ms)
    const realDt = lastNow ? Math.min(0.1, Math.max(0, (now - lastNow) / 1000)) : dt;
    lastNow = now;
    acc += realDt;
    let n = 0;
    while (acc >= H && n < 6) {
      if (P.mode !== 'walk' && P.mode !== 'drive' && !vsim) P.mode = 'walk';
      if (++nearTick % 6 === 0 && P.mode === 'walk' && life && life.ready) nNear = life.vehiclesNear(P.x, P.z, 8, near, false);
      if (P.mode === 'walk') { if (col.ready) walkStep(H, null); else holdStill(); }   // no walking on guesses while the collision index builds
      else if (P.mode === 'enter') enterStep(H);
      else if (P.mode === 'drive') driveStep(H);
      else if (P.mode === 'exit') exitStep(H);
      acc -= H; n++;
    }
    if (n === 6) acc = 0;
    const al = acc / H;
    const t1 = performance.now();
    // interpolated pose
    const ix = P.px + (P.x - P.px) * al, iy = P.py + (P.y - P.py) * al, iz = P.pz + (P.z - P.pz) * al, ith = P.pth + wrap(P.th - P.pth) * al;
    const driving = P.mode === 'drive' || (P.mode === 'enter' && E.phase === 'in') || P.mode === 'exit';
    let bodyM = null, barSteer = 0;
    const S = vsim ? vsim.S : null;
    if (S && S.on) {
      const vx = S.px + (S.x - S.px) * al, vy = S.py + (S.y - S.py) * al, vz = S.pz + (S.z - S.pz) * al;
      const vth = S.pth + wrap(S.th - S.pth) * al, vp = S.ppitch + (S.pitch - S.ppitch) * al, vr = S.proll + (S.roll - S.proll) * al;
      const night = life ? life.uNight : 0;
      barSteer = S.psteer + (S.steer - S.psteer) * al;
      bodyM = vis.pose(E.type, vx, vy + S.heave, vz, vth, vp, vr, barSteer, S.pspin + (S.spin - S.pspin) * al,
        S.brake || (P.mode === 'drive' && S.vLong < -0.3 && inp.thr < 0) ? 1 : 0, night > 0.5 ? 1 : 0);
    }
    // the character
    if (root) {
      const cls = vsim ? SPEC[E.type].cls : 'car';
      let sitT = 0;
      if (P.mode === 'drive') sitT = 1;
      else if (P.mode === 'enter' && E.phase === 'in') sitT = smooth(Math.min(1, E.t / (cls === 'scooter' ? 0.45 : 0.7)));
      else if (P.mode === 'exit') sitT = 1 - smooth(Math.min(1, E.t / (cls === 'scooter' ? 0.4 : 0.6)));
      const st = anim.st;
      st.t = now * 0.001;
      if (P.mode === 'drive' && bodyM) {
        const se = SPEC[E.type].seat;
        seatV.set(se[0], se[1], se[2]).applyMatrix4(bodyM);
        root.position.copy(seatV);
        q1.setFromRotationMatrix(m4.extractRotation(bodyM));
        root.rotation.set(0, 0, 0);
        body.mesh.rotation.setFromQuaternion(q1, 'YXZ');
      } else {
        root.position.set(ix, iy, iz);
        root.rotation.set(0, 0, 0);
        const lean = clamp(-P.turn * P.sp * 0.025, -0.22, 0.22);
        body.mesh.rotation.set(0, ith, P.mode === 'walk' ? lean : 0, 'YXZ');
        st.lean = lean;
      }
      st.speed = P.sp; st.phase = P.phase;
      st.run = P.mode === 'walk' ? smooth(P.runK) : clamp((P.sp - 2.0) / 2.6, 0, 1); st.move = clamp(P.sp / 1.1, 0, 1) * (1 - sitT);
      st.air = P.air * (1 - sitT); st.vy = P.vy; st.land = P.land; st.turn = P.mode === 'walk' ? P.turn : 0;
      st.sit = cls === 'scooter' ? 0 : sitT; st.ride = cls === 'scooter' ? sitT : 0;
      st.steer = S && S.on ? clamp(S.steer / 0.5, -1, 1) : 0;
      st.bar = cls === 'scooter' && bodyM ? barSteer : 0;
      st.acc += ((S && S.on && P.mode === 'drive' ? clamp(S.aLong, -8, 8) : 0) - st.acc) * Math.min(1, dt * 4);
      st.reach = P.mode === 'enter' && E.phase === 'walk' && vsim ? clamp(1.4 - Math.hypot(DW[0] - P.x, DW[1] - P.z), 0, 1) * 0.6 : 0;
      anim.apply();
      if (cls === 'scooter' && bodyM && st.ride > 0.001) handsOnBar(bodyM, barSteer, smooth(Math.min(1, st.ride)), P.mode === 'drive');
      // inside a closed car the body is hidden (opaque windows); in first person always
      const inCar = cls === 'car' && ((P.mode === 'drive') || (P.mode === 'enter' && E.phase === 'in' && sitT > 0.6) || (P.mode === 'exit' && sitT > 0.75));
      root.visible = (!inCar && !P.fp) || pv.on;
    }
    const t2 = performance.now();
    // camera
    const camDrive = P.mode === 'drive' || (P.mode === 'enter' && E.phase === 'in');
    if (pv.on && P.mode === 'walk') {
      previewCam(dt, ix, iy, iz, ith);
      cam.fov += (pv.fov - cam.fov) * Math.min(1, dt * 4);
    } else if (camDrive && S && S.on) {
      const vx = S.px + (S.x - S.px) * al, vy = S.py + (S.y - S.py) * al, vz = S.pz + (S.z - S.pz) * al;
      if (P.fp && bodyM) fpCam(dt, vx, vy, vz, true, S, bodyM); else followCam(dt, vx, vy, vz, true, S);
      const v = vsim.speed(), sp = SPEC[E.type];
      cam.fov += ((P.fp ? CAM.fovFP : 58) + 14 * Math.min(1, v / sp.boost) - cam.fov) * Math.min(1, dt * 3);
    } else {
      if (P.fp) fpCam(dt, ix, iy, iz, false, S, null); else followCam(dt, ix, iy, iz, false, S);
      cam.fov += ((P.fp ? CAM.fovFP : CAM.fov + (CAM.fovRun - CAM.fov) * P.runK) - cam.fov) * Math.min(1, dt * 3);
    }
    if (cam.blendT < 1) {
      cam.blendT = Math.min(1, cam.blendT + dt / cam.blendDur);
      const s = smooth(cam.blendT);
      camera.position.lerpVectors(cam.fromPos, camPos, s);
      camera.quaternion.slerpQuaternions(cam.fromQuat, camQuat, s);
    } else { camera.position.copy(camPos); camera.quaternion.copy(camQuat); }
    if (Math.abs(camera.fov - cam.fov) > 0.05 || camera.near !== 0.1) { camera.fov = cam.fov; camera.near = 0.1; camera.updateProjectionMatrix(); }
    if (P.mode === 'walk' && mv.on && P.moved > 0.004 && P.grounded) {
      v3.set(0, 0, -1).applyQuaternion(camera.quaternion);
      const a = wrap(Math.atan2(P.ex, P.ez) - Math.atan2(mv.x, mv.z)) * 57.29578;          // path vs the keys' direction
      const c = wrap(Math.atan2(P.ex, P.ez) - Math.atan2(v3.x, v3.z)) * 57.29578;         // path vs the camera's forward
      stats.angKeys = a; stats.angCam = c;
      if (Math.abs(c) > Math.abs(stats.angCamMax)) stats.angCamMax = c;
    }
    const t3 = performance.now();
    // LIFE: where the player is, how big, how fast
    if (life && life.ready) {
      if (P.mode === 'drive' && S) {
        const c = life.setPlayer(2, S.x, S.z, S.th, S.hl, S.hw, S.vx, S.vz);
        if (c) { const k = Math.pow(0.97, c); S.vx *= k; S.vz *= k; }
      } else life.setPlayer(1, P.x, P.z, P.th, WALK.R, WALK.R, P.vx, P.vz);
    }
    if (o.walkState) { o.walkState.groundY = P.y; o.walkState.feetY = P.y; }
    // prompt (10 Hz), HUD, sound
    if (now - promptTick > 100) {
      promptTick = now;
      if (P.mode === 'walk') scanTarget();
      promptFor();
    }
    if (P.mode === 'drive' && S) {
      const v = vsim.speed(), sp = SPEC[E.type];
      const gear = S.vLong < -0.3 ? 'R' : v < 0.3 ? 'N' : 'D';
      hud.setSpeed(true, v * 3.6, gear, Math.min(1, v / sp.boost), sp.name);
    } else hud.setSpeed(false);
    if (now - radarTick > 100) { radarTick = now; drawRadar(); }
    const ac = o.getAudio();
    if (P.mode === 'drive' && S) {
      const sp = SPEC[E.type], v = vsim.speed(), vm = sp.boost, gears = 4;
      const f = Math.min(0.999, v / vm) * gears, rpm = Math.min(1, (f - Math.floor(f)) * 0.75 + 0.2 + Math.floor(f) * 0.04);
      audio.update(ac, { on: true, kind: sp.sound, rpm: v < 0.3 ? 0.08 : rpm, load: Math.abs(inp.thr), speed: v, slip: S.slip }, now);
    } else audio.update(ac, { on: false }, now);
    if (o.updateLocation) o.updateLocation(dt);
    const t4 = performance.now();
    stats.ms += ((t4 - t0) - stats.ms) * 0.05;
    stats.sim += ((t1 - t0) - stats.sim) * 0.05; stats.pose += ((t2 - t1) - stats.pose) * 0.05;
    stats.cam += ((t3 - t2) - stats.cam) * 0.05; stats.rest += ((t4 - t3) - stats.rest) * 0.05;
    stats.casts += (col.casts - stats.lastCasts - stats.casts) * 0.05; stats.lastCasts = col.casts;
    if (performance.now() - t0 > stats.worst) stats.worst = performance.now() - t0;
  }
  const stats = { ms: 0, worst: 0, sim: 0, pose: 0, cam: 0, rest: 0, casts: 0, lastCasts: 0, angKeys: 0, angCam: 0, angCamMax: 0,
    gripL: 0, gripR: 0, gripMaxL: 0, gripMaxR: 0, wristMaxL: 0, wristMaxR: 0 };   // riding: fist / wrist distance from the grip (cm)

  // ------------------------------------------------------------------ e-scooter: both hands on the grips
  // Two-bone IK per arm after the FK pose (anim.js leans the trunk and turns the shoulders with the bar): shoulder >
  // elbow (L1 0.258 m) > centre of the fist (L2 0.215 m: the wrist joint + 1.5 cm). Targets are the grip points of the
  // scooter's handlebar (vehicles.js SCOOT, turned with the bar about the raked stem axis), taken to the world through
  // the scooter's interpolated body matrix, so they follow steering, lean and pitch. The elbow sits in the plane of
  // shoulder, fist and a pole pointing outwards, down and a little back; both bones share the hinge axis, so the elbow
  // only bends. w blends from the FK arm pose while getting on and off.
  const IK = { L1: 0.258, L2: 0.215, FIST: 0.015 };
  const ikS = new THREE.Vector3(), ikG = new THREE.Vector3(), ikU = new THREE.Vector3(), ikP = new THREE.Vector3(), ikE = new THREE.Vector3(),
    ikT = new THREE.Vector3(), ikU1 = new THREE.Vector3(), ikU2 = new THREE.Vector3(), ikN = new THREE.Vector3(), ikY = new THREE.Vector3(),
    ikZ = new THREE.Vector3(), ikM = new THREE.Matrix4(), ikQu = new THREE.Quaternion(), ikQf = new THREE.Quaternion(), ikQc = new THREE.Quaternion(),
    ikQ = new THREE.Quaternion(), ikH = new THREE.Vector3(), ikR = new THREE.Quaternion();
  function basisQ(n, dir, out) {             // bone world rotation: local x -> hinge n, local -y -> dir (towards the child)
    ikY.copy(dir).negate(); ikZ.crossVectors(n, ikY);
    ikM.makeBasis(n, ikY, ikZ); return out.setFromRotationMatrix(ikM);
  }
  function handsOnBar(bodyM, steer, w, riding) {
    const B = body.bones;
    root.updateMatrixWorld(true);
    ikR.setFromRotationMatrix(ikM.extractRotation(bodyM));
    for (const side of [1, -1]) {
      const up = side > 0 ? B.upperArmL : B.upperArmR, fo = side > 0 ? B.foreArmL : B.foreArmR, hd = side > 0 ? B.handL : B.handR;
      scooterGrip(side, steer, ikG).applyMatrix4(bodyM);
      up.getWorldPosition(ikS);
      ikU.subVectors(ikG, ikS); const d0 = ikU.length(); ikU.divideScalar(d0 || 1);
      const d = clamp(d0, Math.abs(IK.L1 - IK.L2) + 0.01, (IK.L1 + IK.L2) * 0.9995);
      const a = (IK.L1 * IK.L1 - IK.L2 * IK.L2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, IK.L1 * IK.L1 - a * a));
      ikP.set(side, -0.6, -0.35).applyQuaternion(ikR); ikP.addScaledVector(ikU, -ikP.dot(ikU)).normalize();
      ikE.copy(ikS).addScaledVector(ikU, a).addScaledVector(ikP, h);
      ikT.copy(ikS).addScaledVector(ikU, d);
      ikU1.subVectors(ikE, ikS).normalize(); ikU2.subVectors(ikT, ikE).normalize();
      ikN.crossVectors(ikU, ikP).normalize();
      basisQ(ikN, ikU1, ikQu); basisQ(ikN, ikU2, ikQf);
      up.parent.getWorldQuaternion(ikQc);
      ikQ.copy(ikQc).invert().multiply(ikQu); up.quaternion.slerp(ikQ, w);
      ikQ.copy(ikQu).invert().multiply(ikQf); fo.quaternion.slerp(ikQ, w);
      hd.quaternion.slerp(ikQ.identity(), w);
      if (riding && w > 0.999) {
        up.updateMatrixWorld(true);
        ikH.set(0, -IK.FIST, 0).applyMatrix4(hd.matrixWorld);
        const g = ikH.distanceTo(ikG) * 100; ikH.setFromMatrixPosition(hd.matrixWorld); const wr = ikH.distanceTo(ikG) * 100;
        if (side > 0) { stats.gripL = g; stats.gripMaxL = Math.max(stats.gripMaxL, g); stats.wristMaxL = Math.max(stats.wristMaxL, wr); }
        else { stats.gripR = g; stats.gripMaxR = Math.max(stats.gripMaxR, g); stats.wristMaxR = Math.max(stats.wristMaxR, wr); }
      }
    }
  }
  function drawRadar() {
    let n = 0;
    const cx = P.mode === 'drive' && vsim ? vsim.S.x : P.x, cz = P.mode === 'drive' && vsim ? vsim.S.z : P.z;
    if (life && life.ready) {
      const m = life.vehiclesNear(cx, cz, 62, nearR, true);
      for (let k = 0; k < m && n < 160; k++) { const b = k * 12; radarDots[3 * n] = nearR[b + 2]; radarDots[3 * n + 1] = nearR[b + 4]; radarDots[3 * n + 2] = nearR[b]; n++; }
    }
    hud.radar(true, cx, cz, P.mode === 'drive' && vsim ? cam.yaw + cam.off : cam.yaw, radarDots, n, 0);
  }

  // headlight: at night, while driving a car, one of the map's lamp-pool spotlights is lent to the headlights (set after
  // the pool's own update, just before rendering; no light is added, so no shader recompiles)
  function lateUpdate() {
    const L = o.headlight;
    if (!L || !P.active || !vsim || !vsim.S.on || P.mode !== 'drive' || !life || life.uNight < 0.5) return;
    const S = vsim.S, fx = Math.sin(S.th), fz = Math.cos(S.th), cls = SPEC[E.type].cls;
    L.color.setHex(0xfff1d6); L.intensity = cls === 'car' ? 60 : 18; L.distance = cls === 'car' ? 45 : 22; L.decay = 1.3;
    L.angle = 0.55; L.penumbra = 0.6;
    L.position.set(S.x + fx * (S.hl + 0.1), S.y + (cls === 'scooter' ? 0.9 : 0.75), S.z + fz * (S.hl + 0.1));
    L.target.position.set(S.x + fx * (S.hl + 14), S.y - 0.6, S.z + fz * (S.hl + 14)); L.target.updateMatrixWorld();
  }

  // ------------------------------------------------------------------ activation
  function activate(dropPos, lookTarget) {
    if (!built) buildMeshes();
    life = o.getLife();
    if (!col.ready) buildCollider();
    let x = DOE_SPAWN.x, z = DOE_SPAWN.z, th = DOE_SPAWN.th, y;
    if (dropPos) {
      x = dropPos[0]; z = dropPos[2];
      th = lookTarget ? Math.atan2(lookTarget[0] - x, lookTarget[2] - z) : 0;
      y = groundBelow(x, (dropPos[1] || 60) + 4, z);
      if (!(y > -1e8)) y = o.terrainY(x, z);
    } else {
      y = groundBelow(x, 45, z);
      if (!(y > -1e8)) y = o.terrainY(x, z);
    }
    Object.assign(P, { active: true, mode: 'walk', x, y, z, th, px: x, py: y, pz: z, pth: th, sp: 0, vx: 0, vz: 0, vy: 0, grounded: true, air: 0, land: 0, turn: 0, slopeMul: 1, vdir: th, runK: 0, airT: 0 });
    SAFE.x = x; SAFE.y = y; SAFE.z = z;
    cam.tyaw = cam.yaw = th; cam.tpitch = cam.pitch = dropPos ? 0.12 : -0.1; cam.eff = cam.dist;
    cam.pvx = x; cam.pvy = y + CAM.head; cam.pvz = z; cam.blendT = 1; cam.off = cam.toff = 0;
    acc = 0; lastNow = 0;
    root.visible = true; ui.setWalking(true);
    camera.near = 0.1; camera.fov = cam.fov = CAM.fov; camera.updateProjectionMatrix();
    followCam(1, x, y, z, false, null); camera.position.copy(camPos); camera.quaternion.copy(camQuat);
    if (!hintShown.walk) { hintShown.walk = true; saveHints(); showWalkHint(); }
  }
  function deactivate() {
    if (!P.active) return;
    // driving when leaving walk mode: the vehicle is parked right there
    if (vsim && vsim.S.on) {
      const S = vsim.S;
      if (E.src === 'life') life.parkVehicle(E.kind, E.id, S.x, S.y, S.z, S.th, S.gp, SPEC[E.type].cls === 'scooter' ? 0 : S.gr);
      else life.addParkedCar(E.type, E.paint, E.acc, S.x, S.y, S.z, S.th, S.gp, S.gr);
      vis.show(-1); S.on = false;
    } else if (P.mode === 'enter' && E.phase === 'stop' && life) life.requestStop(E.kind, E.id, false);
    P.active = false; P.mode = 'walk'; pv.on = false; ui.setWalking(false);
    if (root) root.visible = false;
    hud.hideAll();
    audio.update(o.getAudio(), { on: false }, 1e12);
    if (life && life.ready) life.setPlayer(0, 0, 0, 0, 0, 0, 0, 0);
    if (document.pointerLockElement === canvas) document.exitPointerLock();
  }
  function showWalkHint() {
    hud.showHint('<b>On foot</b><kbd>W A S D</kbd> <span>move</span> · <kbd>Shift</kbd> <span>run</span><br><kbd>Space</kbd> <span>jump</span> · <kbd>Mouse</kbd> <span>look</span> · <kbd>Wheel</kbd> <span>zoom</span><br><kbd>E</kbd> <span>get in a car, cart or scooter</span><br><kbd>V</kbd> <span>first person</span> · <kbd>F</kbd> <span>back to orbit</span>', 9000);
  }
  function showDriveHint() {
    hud.showHint('<b>Driving</b><kbd>W</kbd> <span>throttle</span> · <kbd>S</kbd> <span>brake / reverse</span><br><kbd>A D</kbd> <span>steer</span> · <kbd>Space</kbd> <span>handbrake</span><br><kbd>Shift</kbd> <span>boost</span> · <kbd>V</kbd> <span>driver view</span><br><kbd>E</kbd> <span>get out</span>', 8000);
  }

  // ------------------------------------------------------------------ input
  window.addEventListener('mousemove', (e) => {
    if (!P.active) return;
    if (document.pointerLockElement === canvas) { pendDX += e.movementX; pendDY += e.movementY; }
    else if (dragging) { pendDX += (e.clientX - lastX) * 1.6; pendDY += (e.clientY - lastY) * 1.6; lastX = e.clientX; lastY = e.clientY; }
  });
  canvas.addEventListener('mousedown', (e) => { if (P.active && e.button === 0) { dragging = true; lastX = e.clientX; lastY = e.clientY; } });
  window.addEventListener('mouseup', () => { dragging = false; });
  canvas.addEventListener('wheel', (e) => { if (!P.active) return; e.preventDefault(); wheelD += e.deltaY; }, { passive: false });
  window.addEventListener('keydown', (e) => {
    if (!P.active || e.repeat || pv.on) return;
    if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
    const k = e.key.toLowerCase();
    if (k === 'e') {
      if (P.mode === 'walk') { scanTarget(); if (target.kind) startEnter(); }
      else if (P.mode === 'drive') { if (vsim.speed() < 0.6) beginExit(); else E.exitPending = true; }
    } else if (k === 'v') {
      P.fp = !P.fp;
      if (!P.fp) { cam.tpitch = clamp(cam.tpitch, -0.6, 1.2); }
      startCamBlend(0.35);
    }
  });

  return {
    activate, deactivate, update, lateUpdate, preload,
    openAppearance() {
      if (!P.active) return false;
      if (P.mode !== 'walk') { if (o.showToast) o.showToast('Get out of the vehicle first (E), then change your look'); return false; }
      ui.open(); return true;
    },
    closeAppearance() { ui.close(); },
    get previewing() { return pv.on; },
    appearance: { get look() { return look; }, set: (l) => { setLook(l); ui.refresh(); }, stats: stats0 },
    get active() { return P.active; }, get mode() { return P.mode; }, get state() { return P; }, get vehicle() { return vsim ? vsim.S : null; },
    get stats() { return stats; }, collider: col, cam, E, target,
    // for automated checks: hold keys, look, get in
    debug: {
      scanTarget, startEnter, beginExit, P, cam, pv, headlight: o.headlight, groundBelow,
      // one fixed step, as update() does it (deterministic tests)
      walkStep(h) { walkStep(h || H, null); if (o.walkState) { o.walkState.groundY = P.y; o.walkState.feetY = P.y; } },
      get root() { return root; }, get near() { return nNear; }, get streets() { return streets; },
      teleport(x, z, th) {
        const y = groundBelow(x, 200, z);
        Object.assign(P, { x, y, z, px: x, py: y, pz: z, th, pth: th, sp: 0, vx: 0, vz: 0, vy: 0, grounded: true, vdir: th });
        cam.tyaw = cam.yaw = th; cam.pvx = x; cam.pvy = y + CAM.head; cam.pvz = z;
        return y;
      },
    },
  };
}
