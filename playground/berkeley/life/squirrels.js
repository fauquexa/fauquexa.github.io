// Fox squirrels on the lawns: hop-run in short bursts, sit up, look around, nibble, flick the tail; now and then dash to a tree
// and run partway up the trunk. They freeze and flee (zig-zag or up the nearest tree) from the walking player and from crowd
// walkers, and come back down when it is calm. Self-contained: one script tag in berkeley.html. Debug: window.__SQUIRRELS__.
//   figure + shader: squirrel_meshes.js      trees: squirrel_trees.bin (baked from trees.glb by an offline script)
// Cost: two InstancedMeshes (body + outline), all posing in the vertex shader; the update only touches squirrels within
// 150 m and writes 24 floats for each one drawn. Ground: a small lawn patch (height + lawn flag per 2.5 m cell) is probed
// once around each home tree at start-up (time-sliced, no raycast afterwards). People: the player (window.__PLAYER__) and the
// crowd's own position arrays (window.__LIFE__.debug()), through a coarse hash rebuilt every third frame.
import * as THREE from 'three';
import { createSquirrelMeshes } from './squirrel_meshes.js?v=2';

const WANT_SQUIRRELS = 62, WANT_SITES = 26, MAXN = 80;
const PATCH_R = 10, CS = 2.5, NC = 8;                     // 8 x 8 cells of 2.5 m round a tree
const FAR = 150;                                           // m: beyond this squirrels are neither simulated nor drawn
const R_PLAYER = 3.8, R_WALKER = 3.1;

let seed = 77123;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const rr = (a, b) => a + (b - a) * rnd();
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const wrapA = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const turn = (cur, tgt, k) => cur + wrapA(tgt - cur) * clamp(k, 0, 1);
const mv = (cur, tgt, step) => (Math.abs(tgt - cur) <= step ? tgt : cur + Math.sign(tgt - cur) * step);

// ------------------------------------------------------------------ world access (as bernese.js)
let B = null, scene, camera, group = null, lifeGroup = null, ready = false, M = null;
const frustum = new THREE.Frustum(), _pm = new THREE.Matrix4(), _sph = new THREE.Sphere();
function updateFrustum() { camera.updateMatrixWorld(); _pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(_pm); }
const inFrustum = (x, y, z, r) => { _sph.center.set(x, y, z); _sph.radius = r; return frustum.intersectsSphere(_sph); };
const camDist = (x, y, z) => Math.hypot(x - camera.position.x, y - camera.position.y, z - camera.position.z);

const targets = [], rc = new THREE.Raycaster(), DOWN = new THREE.Vector3(0, -1, 0), ORG = new THREE.Vector3(), list = [];
async function collectTargets() {
  targets.length = 0;
  const add = (root) => { if (!root) return; root.updateMatrixWorld(true); targets.push({ root, box: new THREE.Box3().setFromObject(root) }); };
  add(B.layers.terrain); add(B.layers.site);
  for (const L of B.landmarks || []) { try { add(await L.variants.day); } catch (e) { /* skip */ } }
}
const SOFT = /lawn|grass|turf|mulch|bed|soil|planting|shrub|woodland|hedge|leaf|foliage/i;
const probe = { y: 0, lawn: false };
function probeAt(x, z, refY) {            // first walkable surface under (x, z): its height and whether it is soft ground
  list.length = 0;
  for (const t of targets) if (x >= t.box.min.x && x <= t.box.max.x && z >= t.box.min.z && z <= t.box.max.z) list.push(t.root);
  if (!list.length) return false;
  ORG.set(x, refY + 2.2, z); rc.set(ORG, DOWN); rc.far = 5.5;
  const hits = rc.intersectObjects(list, true);
  for (const h of hits) {
    if (h.face && h.face.normal.y < 0.5) continue;
    let terr = false; for (let p = h.object; p; p = p.parent) if (p === B.layers.terrain) { terr = true; break; }
    const nm = (h.object.name || '') + ' ' + ((h.object.material && h.object.material.name) || '');
    probe.y = h.point.y; probe.lawn = terr || SOFT.test(nm);
    return true;
  }
  return false;
}

// ------------------------------------------------------------------ trees and sites
let TREES = [];       // { x, y, z, r, h, w }
async function loadTrees() {
  if (window.__SQUIRREL_TREES__) { TREES = window.__SQUIRREL_TREES__; return; }
  const buf = await fetch(new URL('./squirrel_trees.bin?v=1', import.meta.url)).then((r) => r.arrayBuffer());
  const n = new Uint32Array(buf, 0, 1)[0], a = new Int16Array(buf, 4, n * 10);
  TREES = new Array(n);
  for (let i = 0; i < n; i++) { const o = 10 * i; TREES[i] = { x: a[o] / 100, y: a[o + 1] / 100, z: a[o + 2] / 100, r: a[o + 3] / 100, h: a[o + 4] / 10, w: a[o + 8] / 10, reg: a[o + 9] }; }
}
const sites = [];      // accepted homes: { tx, tz, ty, r, h, cmax, x0, z0, y: Float32Array(NC*NC), ok: Uint8Array, near: [[x, z, r]] }
const cand = { list: [], i: 0, cur: null, step: 0, cells: null, k: 0 };
const ORDER = (() => { const o = []; for (let i = 0; i < NC; i++) for (let j = 0; j < NC; j++) o.push([i, j, Math.hypot(i - 3.5, j - 3.5)]); o.sort((a, b) => a[2] - b[2]); return o.map((q) => q[0] * NC + q[1]); })();
// regions: 1 Memorial Glade, 2/3/4 Strawberry Creek east (Faculty Glade) / middle / west (Grinnell, eucalyptus), 0 other (big oaks)
const PATTERN = [1, 1, 2, 3, 1, 4, 2, 0, 1, 2, 3, 1, 4, 0];
function startCandidates() {
  const g = [[], [], [], [], []];
  for (const t of TREES) if (t.h > 5 && t.r > 0.2) g[t.reg || 0].push({ t, k: t.w * (0.4 + rnd()) });
  for (const l of g) l.sort((a, b) => b.k - a.k);
  const l = []; let more = true;
  for (let round = 0; more && l.length < 260; round++) {
    more = false;
    for (const r of PATTERN) { const c = g[r].shift(); if (c) { l.push(c.t); more = true; } }
  }
  cand.list = l; cand.i = 0; cand.cur = null;
}
const PRE = [[2.4, 0], [-2.4, 0], [0, 2.4], [0, -2.4], [4.5, 4.5], [-4.5, -4.5]];
function siteStep(budget) {
  const t0 = performance.now();
  while (performance.now() - t0 < budget) {
    if (sites.length >= WANT_SITES || (!cand.cur && cand.i >= cand.list.length)) { cand.done = true; return; }
    let c = cand.cur;
    if (!c) {
      const tr = cand.list[cand.i++];
      if (sites.some((s) => Math.hypot(s.tx - tr.x, s.tz - tr.z) < 9)) continue;
      c = cand.cur = { tr, pre: 0, lawnPre: 0, k: -1, y: new Float32Array(NC * NC), ok: new Uint8Array(NC * NC), known: new Uint8Array(NC * NC), n: 0 };
    }
    const tr = c.tr;
    if (c.pre < PRE.length) {                                  // cheap pre-check round the trunk: is this tree on soft ground at all?
      const [dx, dz] = PRE[c.pre++];
      if (probeAt(tr.x + dx, tr.z + dz, tr.y) && probe.lawn) c.lawnPre++;
      if (c.pre === PRE.length && c.lawnPre < 4) cand.cur = null;
      continue;
    }
    c.k++;
    if (c.k >= ORDER.length) {
      let nl = 0; for (let q = 0; q < c.ok.length; q++) nl += c.ok[q];
      cand.cur = null;
      if (nl < 20) continue;
      fillSite(c);
      continue;
    }
    const q = ORDER[c.k], i = (q / NC) | 0, j = q % NC;
    const x = tr.x - PATCH_R + (i + 0.5) * CS, z = tr.z - PATCH_R + (j + 0.5) * CS;
    let sy = 0, sn = 0;
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= NC || jj >= NC) continue; if (c.known[ii * NC + jj]) { sy += c.y[ii * NC + jj]; sn++; } }
    const ok = probeAt(x, z, sn ? sy / sn : tr.y);
    if (ok) { c.y[q] = probe.y; c.known[q] = 1; c.ok[q] = probe.lawn && Math.abs(probe.y - (sn ? sy / sn : tr.y)) < 1.4 ? 1 : 0; }
  }
}
function fillSite(c) {
  const tr = c.tr, y = c.y;
  for (let pass = 0; pass < 4; pass++) for (let i = 0; i < NC; i++) for (let j = 0; j < NC; j++) {
    const q = i * NC + j; if (c.known[q] && (c.ok[q] || pass === 0)) continue;
    let s = 0, n = 0;
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= NC || jj >= NC) continue; const p = ii * NC + jj; if (c.known[p] && c.ok[p]) { s += y[p]; n++; } }
    if (n) { y[q] = s / n; c.known[q] = 1; c.fill = 1; } else if (pass === 3) { y[q] = tr.y; }
  }
  const near = [];
  for (const t of TREES) if (Math.abs(t.x - tr.x) < PATCH_R + 3 && Math.abs(t.z - tr.z) < PATCH_R + 3) near.push([t.x, t.z, t.r]);
  sites.push({ tx: tr.x, tz: tr.z, r: tr.r, h: tr.h, cmax: clamp(tr.h * 0.62, 2.4, 7.5), x0: tr.x - PATCH_R, z0: tr.z - PATCH_R, y, ok: c.ok, near, ty: 0, n: 0 });
  const s = sites[sites.length - 1]; s.ty = groundY(s, s.tx, s.tz);
}
function groundY(s, x, z) {               // bilinear over the cell centres
  let fx = (x - s.x0) / CS - 0.5, fz = (z - s.z0) / CS - 0.5;
  fx = clamp(fx, 0, NC - 1.001); fz = clamp(fz, 0, NC - 1.001);
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, y = s.y;
  return (y[i * NC + j] * (1 - v) + y[i * NC + j + 1] * v) * (1 - u) + (y[(i + 1) * NC + j] * (1 - v) + y[(i + 1) * NC + j + 1] * v) * u;
}
function cellOk(s, x, z) {
  const i = Math.floor((x - s.x0) / CS), j = Math.floor((z - s.z0) / CS);
  if (i < 0 || j < 0 || i >= NC || j >= NC) return false;
  if (!s.ok[i * NC + j]) return false;
  for (let k = 0; k < s.near.length; k++) { const t = s.near[k]; if ((t[0] - x) ** 2 + (t[1] - z) ** 2 < (t[2] + 0.35) ** 2) return false; }
  return true;
}

// ------------------------------------------------------------------ the squirrels
const ST = { RUN: 0, SIT: 1, DASH: 2, UP: 3, PERCH: 4, DOWN: 5, FREEZE: 6, FLEE: 7, FLEETREE: 8, HIDE: 9 };
const Q = [];        // squirrels
function makeSquirrel(site) {
  return { st: ST.SIT, t: 0, site, x: 0, z: 0, y: 0, yaw: rr(-3, 3), spd: 0, ph: rr(0, 6), run: 0, sit: 0, nib: 0, nibT: 0, tail: 0, look: 0, lookT: 0, lookTo: 0, climb: 0,
    h: 0, hT: 0, ang: 0, tx: 0, tz: 0, fat: 0, k: 1, seed: rnd(), size: rr(0.92, 1.1), placed: false, alive: false, zig: 0, zigT: 0, dirx: 0, dirz: 1, tree: null, calm: 0, flick: 0, flickT: rr(1, 4), tailBase: -0.05,
    drawn: false, thx: 0, thz: 0, skip: 0, hop: rr(0, 6) };
}
function pickPoint(q, maxD) {
  const s = q.site;
  for (let k = 0; k < 10; k++) {
    const a = rnd() * 6.283, d = rr(1.2, maxD), x = q.x + Math.cos(a) * d, z = q.z + Math.sin(a) * d;
    if (cellOk(s, x, z)) { q.tx = x; q.tz = z; return true; }
  }
  return false;
}
function place(q) {      // put it on the lawn near its tree
  const s = q.site;
  for (let k = 0; k < 30; k++) {
    const a = rnd() * 6.283, d = rr(1.5, 7), x = s.tx + Math.cos(a) * d, z = s.tz + Math.sin(a) * d;
    if (cellOk(s, x, z)) { q.x = x; q.z = z; q.y = groundY(s, x, z); return true; }
  }
  return false;
}
function sitFor(q, t) { q.st = ST.SIT; q.t = t; q.nibT = rnd() < 0.5 ? rr(0.8, t) : 0; q.lookT = 0; }
function toTree(q, s, fast) {
  q.tree = s; q.st = fast ? ST.FLEETREE : ST.DASH;
  q.ang = Math.atan2(q.z - s.tz, q.x - s.tx);               // the side of the trunk it arrives on
}
function nearestSite(q, maxD, exceptThreat) {
  let best = null, bd = maxD * maxD;
  for (const s of sites) {
    const d = (s.tx - q.x) ** 2 + (s.tz - q.z) ** 2; if (d >= bd) continue;
    if (exceptThreat) { const dx = s.tx - q.x, dz = s.tz - q.z, l = Math.sqrt(d) || 1; if ((dx * (q.x - q.thx) + dz * (q.z - q.thz)) / (l * (Math.hypot(q.x - q.thx, q.z - q.thz) || 1)) < -0.45) continue; }
    bd = d; best = s;
  }
  return best;
}

// ---- people
let LIFE = null, lifeLook = 0, hHead = null, hNext = null, nA = 0, nW = 0, hFrame = 0;
const HS = 4096, HC = 5;
const hkey = (ix, iz) => ((ix * 73856093) ^ (iz * 19349663)) & (HS - 1);
function rebuildHash() {
  if (!LIFE) return;
  hHead.fill(-1);
  const cx = camera.position.x, cz = camera.position.z, lim = (FAR + 20) ** 2, ax = LIFE.aX, az = LIFE.aZ, wx = LIFE.wX, wz = LIFE.wZ;
  for (let i = 0; i < nA; i++) { const x = ax[i], z = az[i]; if ((x - cx) ** 2 + (z - cz) ** 2 > lim) continue; const h = hkey(Math.floor(x / HC), Math.floor(z / HC)); hNext[i] = hHead[h]; hHead[h] = i; }
  for (let w = 0; w < nW; w++) { const x = wx[w], z = wz[w]; if ((x - cx) ** 2 + (z - cz) ** 2 > lim) continue; const h = hkey(Math.floor(x / HC), Math.floor(z / HC)), id = nA + w; hNext[id] = hHead[h]; hHead[h] = id; }
}
const thr = { d: 1e9, x: 0, z: 0, walker: false };
function nearestThreat(x, z, sy) {       // nearest person within reach of (x, z): player first, then walkers on screen
  thr.d = 1e9;
  const P = window.__PLAYER__, ps = P && P.state;
  if (ps && P.active && ps.x !== undefined) { const d = Math.hypot(ps.x - x, ps.z - z); if (d < R_PLAYER + 0.6 * Math.min(ps.sp || 0, 6) * 0.5) { thr.d = d; thr.x = ps.x; thr.z = ps.z; } }
  if (LIFE) {
    const ix = Math.floor(x / HC), iz = Math.floor(z / HC);
    for (let a = ix - 1; a <= ix + 1; a++) for (let b = iz - 1; b <= iz + 1; b++) {
      for (let j = hHead[hkey(a, b)]; j >= 0; j = hNext[j]) {
        const px = j < nA ? LIFE.aX[j] : LIFE.wX[j - nA], pz = j < nA ? LIFE.aZ[j] : LIFE.wZ[j - nA];
        const d = Math.hypot(px - x, pz - z);
        if (d < R_WALKER && d < thr.d && inFrustum(px, sy + 1, pz, 1.0)) { thr.d = d; thr.x = px; thr.z = pz; }
      }
    }
  }
  return thr.d < 1e8;
}

// ---- state machine
const OUT = { x: 0, z: 0 };
function moveTo(q, tx, tz, v, dt, k) {      // returns remaining distance
  const dx = tx - q.x, dz = tz - q.z, d = Math.hypot(dx, dz);
  q.spd += (v - q.spd) * Math.min(1, dt * 12);
  if (d > 1e-3) q.yaw = turn(q.yaw, Math.atan2(dx, dz), dt * (k || 14));
  const st = Math.min(d, q.spd * dt);
  if (d > 1e-3) { q.x += dx / d * st; q.z += dz / d * st; }
  q.ph += st * 7.2;
  return d - st;
}
function fleeFrom(q, tx, tz) {
  q.thx = tx; q.thz = tz;
  const s = nearestSite(q, 15, true);
  if (s && rnd() < (q.fat ? 0.2 : 0.55)) { toTree(q, s, true); return; }
  q.st = ST.FLEE; q.t = rr(1.3, 2.3); q.zig = rnd() < 0.5 ? 1 : -1; q.zigT = rr(0.15, 0.3);
  q.dirx = q.x - tx; q.dirz = q.z - tz; const l = Math.hypot(q.dirx, q.dirz) || 1; q.dirx /= l; q.dirz /= l;
}
function stepSquirrel(q, dt, tt) {
  const s = q.site;
  const onTree = q.st === ST.UP || q.st === ST.PERCH || q.st === ST.DOWN || q.st === ST.HIDE;
  // -- people
  let scared = false;
  if (nearestThreat(q.x, q.z, q.y)) {
    scared = true; q.calm = 0;
    if (onTree) {
      if (q.st === ST.DOWN || q.st === ST.PERCH) { q.st = ST.UP; q.hT = Math.min(q.tree.cmax * 1.25, q.tree.h * 0.8) * (q.fat ? 0.5 : 1); q.thx = thr.x; q.thz = thr.z; }
      q.thx = thr.x; q.thz = thr.z;
    } else if (q.st !== ST.FREEZE && q.st !== ST.FLEE && q.st !== ST.FLEETREE) {
      q.st = ST.FREEZE; q.t = rr(0.3, 0.55); q.thx = thr.x; q.thz = thr.z;
    } else if (q.st === ST.FLEE || q.st === ST.FLEETREE) { q.thx = thr.x; q.thz = thr.z; }
  } else q.calm += dt;
  q.t -= dt;
  const grounded = !onTree;
  switch (q.st) {
    case ST.SIT:
      q.spd += (0 - q.spd) * Math.min(1, dt * 10);
      q.lookT -= dt; if (q.lookT <= 0) { q.lookTo = rr(-1.1, 1.1); q.lookT = rr(0.7, 1.9); }
      q.nibT -= dt;
      if (q.t <= 0) {
        const r = rnd();
        const ts = nearestSite(q, 12, false);
        if (r < (q.fat ? 0.04 : 0.14) && ts) toTree(q, ts, false);
        else if (pickPoint(q, rr(2, 5.5))) { q.st = ST.RUN; q.hop = 0; }
        else sitFor(q, rr(1, 2));
      }
      break;
    case ST.RUN: {
      const d = moveTo(q, q.tx, q.tz, 3.3 * q.k, dt);
      if (d < 0.06) { sitFor(q, rr(1.8, 5.5)); q.lookTo = 0; }
      break;
    }
    case ST.DASH: case ST.FLEETREE: {
      const t = q.tree, v = (q.st === ST.DASH ? 5.0 : 6.6) * q.k, rr_ = t.r + 0.06;
      const gx = t.tx + Math.cos(q.ang) * rr_, gz = t.tz + Math.sin(q.ang) * rr_;
      const d = moveTo(q, gx, gz, v, dt, 18);
      if (d < 0.08) {
        const fled = q.st === ST.FLEETREE;
        q.site = t; q.st = ST.UP; q.h = 0; q.spd = 0;
        q.hT = (fled || scared ? Math.min(t.cmax * 1.25, t.h * 0.8) : rr(1.8, t.cmax)) * (q.fat ? 0.45 : 1);
      }
      break;
    }
    case ST.UP: {
      const t = q.tree, v = (scared || q.calm < 2 ? 3.6 : 2.3) * q.k;
      q.h = mv(q.h, q.hT, v * dt); q.ph += v * dt * 5;
      if (scared) q.ang = turn(q.ang, Math.atan2(t.tz - q.thz, t.tx - q.thx), dt * 4);   // round the trunk, away from the person
      if (q.h >= q.hT) { if (q.hT >= Math.min(t.cmax * 1.2, t.h * 0.75) * (q.fat ? 0.45 : 1)) { q.st = ST.HIDE; q.t = 0; } else { q.st = ST.PERCH; q.t = rr(2.5, 7); } }
      break;
    }
    case ST.PERCH:
      q.lookT -= dt; if (q.lookT <= 0) { q.lookTo = rr(-1.2, 1.2); q.lookT = rr(0.6, 1.5); }
      if (q.t <= 0) { if (rnd() < 0.5 && q.h < q.tree.cmax * 0.9) { q.hT = Math.min(q.tree.cmax * (q.fat ? 0.5 : 1), q.h + rr(1.5, 3)); q.st = ST.UP; } else q.st = ST.DOWN; }
      break;
    case ST.HIDE:
      q.lookT -= dt; if (q.lookT <= 0) { q.lookTo = rr(-1.2, 1.2); q.lookT = rr(0.6, 1.5); }
      if (q.calm > 3.5) q.st = ST.DOWN;
      break;
    case ST.DOWN: {
      q.h = mv(q.h, 0, 2.4 * q.k * dt); q.ph += 2.4 * dt * 5;
      if (q.h <= 0) {
        const t = q.tree, a = q.ang;
        q.x = t.tx + Math.cos(a) * (t.r + 0.3); q.z = t.tz + Math.sin(a) * (t.r + 0.3); q.yaw = a + Math.PI * 0.5 * (rnd() < 0.5 ? 1 : -1); q.spd = 0;
        sitFor(q, rr(1, 3));
      }
      break;
    }
    case ST.FREEZE:
      q.spd += (0 - q.spd) * Math.min(1, dt * 14);
      q.yaw = turn(q.yaw, Math.atan2(q.thx - q.x, q.thz - q.z), dt * 6); q.look = 0;
      if (q.t <= 0) { if (scared || thr.d < 1e8) fleeFrom(q, q.thx, q.thz); else sitFor(q, 1.5); }
      break;
    case ST.FLEE: {
      q.zigT -= dt; if (q.zigT <= 0) { q.zig = -q.zig; q.zigT = rr(0.22, 0.42); }
      let dx = q.dirx + q.dirz * 0.9 * q.zig, dz = q.dirz - q.dirx * 0.9 * q.zig; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      if (!cellOk(s, q.x + dx * 0.8, q.z + dz * 0.8)) {                 // keep on the lawn: steer back towards the middle of the patch
        const cx = s.tx - q.x, cz = s.tz - q.z, cl = Math.hypot(cx, cz) || 1; q.dirx = cx / cl; q.dirz = cz / cl; dx = q.dirx; dz = q.dirz;
      }
      moveTo(q, q.x + dx * 2, q.z + dz * 2, 6.2 * q.k, dt, 20);
      if (q.t <= 0) { sitFor(q, rr(2.5, 4)); q.lookTo = 0; }
      break;
    }
  }
  // -- posture / pose parameters
  const sitT = (q.st === ST.SIT || q.st === ST.FREEZE || q.st === ST.PERCH || q.st === ST.HIDE) ? (q.st === ST.SIT || q.st === ST.FREEZE ? 1 : 0.0) : 0;
  q.sit += (sitT - q.sit) * Math.min(1, dt * 9);
  const nibT = q.st === ST.SIT && q.nibT > 0 && q.t > 0.5 ? 1 : 0;
  q.nib += (nibT - q.nib) * Math.min(1, dt * 7);
  q.run += ((q.st === ST.RUN || q.st === ST.DASH || q.st === ST.FLEE || q.st === ST.FLEETREE ? clamp(q.spd / 3.5, 0, 1.3) : 0) - q.run) * Math.min(1, dt * 10);
  const climbT = (q.st === ST.UP || q.st === ST.DOWN || q.st === ST.PERCH || q.st === ST.HIDE) ? 1 : 0;
  q.climb += (climbT - q.climb) * Math.min(1, dt * 8);
  if (q.st === ST.SIT || q.st === ST.PERCH || q.st === ST.HIDE) { q.look += (q.lookTo - q.look) * Math.min(1, dt * 7); if (q.st === ST.SIT && q.nib > 0.5) q.ph += dt * 1.0; }
  else q.look += (0 - q.look) * Math.min(1, dt * 8);
  if (q.st === ST.SIT || q.st === ST.PERCH || q.st === ST.HIDE) { q.ph += dt * 5.5 * q.nib; }
  // tail: curled over the back at rest, flicks now and then, streams out when running
  q.flickT -= dt; if (q.flickT <= 0) { q.flick = 1; q.flickT = q.st === ST.SIT ? rr(0.8, 3.5) : rr(2, 5); }
  q.flick = Math.max(0, q.flick - dt * 1.6);
  q.tail = q.tailBase + 0.5 * q.sit + 0.38 * Math.sin(q.flick * 18) * q.flick + 0.05 * Math.sin(tt * 1.7 + q.seed * 20) + (q.st === ST.FREEZE ? 0.2 : 0);
  if (q.tree && !climbT && q.climb < 0.02 && q.st !== ST.DASH && q.st !== ST.FLEETREE) q.tree = null;
  // -- ground
  if (grounded) { const gy = groundY(s, q.x, q.z); q.y += (gy - q.y) * Math.min(1, dt * 14); }
}

// ------------------------------------------------------------------ drawing
let nDrawn = 0;
function writeInstance(q, k, tt) {
  const m = M.body.instanceMatrix.array, o = 16 * k;
  let px, py, pz, yaw = q.yaw, pitch = 0;
  if (q.climb > 0.02 && q.tree) {                                    // on the trunk: nose up, belly to the bark
    const t = q.tree, a = q.ang, f = q.climb; pitch = 1.5 * f;
    const R = t.r - 0.01, tx_ = t.tx + Math.cos(a) * R, tz_ = t.tz + Math.sin(a) * R;
    const ty_ = q.y + q.h + 0.07;
    px = q.x + (tx_ - q.x) * f; pz = q.z + (tz_ - q.z) * f; py = q.y + (ty_ - q.y) * f;
    yaw = q.yaw + wrapA(a + Math.PI - q.yaw) * f;
  } else { px = q.x; py = q.y; pz = q.z; }
  const sy = Math.sin(yaw), cy = Math.cos(yaw), c = Math.cos(-pitch), s = Math.sin(-pitch), sc = q.size;
  m[o] = cy * sc; m[o + 1] = 0; m[o + 2] = -sy * sc; m[o + 3] = 0;
  m[o + 4] = sy * s * sc; m[o + 5] = c * sc; m[o + 6] = cy * s * sc; m[o + 7] = 0;
  m[o + 8] = sy * c * sc; m[o + 9] = -s * sc; m[o + 10] = cy * c * sc; m[o + 11] = 0;
  m[o + 12] = px; m[o + 13] = py; m[o + 14] = pz; m[o + 15] = 1;
  const a = M.aA.array, b = M.aB.array, p = 4 * k;
  a[p] = q.ph; a[p + 1] = q.run; a[p + 2] = q.sit; a[p + 3] = q.nib;
  b[p] = q.tail; b[p + 1] = q.look; b[p + 2] = q.climb; b[p + 3] = q.seed + (q.fat ? 2 : 0);
}

let visibleNow = true, last = 0, tAcc = 0, frameN = 0;
let msAcc = 0, msN = 0, msMax = 0;
const camV = new THREE.Vector3();
function update(dt, now) {
  const tt = now / 1000;
  updateFrustum();
  if (!LIFE && now > lifeLook) {
    lifeLook = now + 2000;
    const L = window.__LIFE__; if (L && L.ready && L.debug) { const d = L.debug(); LIFE = { aX: d.aX, aZ: d.aZ, wX: d.wX, wZ: d.wZ }; nA = d.aX.length; nW = d.wX.length; hHead = new Int32Array(HS); hNext = new Int32Array(nA + nW); }
  }
  if (frameN++ % 3 === 0) rebuildHash();
  let k = 0;
  const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
  for (let i = 0; i < Q.length; i++) {
    const q = Q[i];
    if (!q.alive) {                                  // appears only where the camera cannot see it
      if (!q.placed) { if (!sites[q.siteIdx]) continue; q.site = sites[q.siteIdx]; if (!place(q)) { q.placed = true; continue; } }
      q.placed = true;
      if (inFrustum(q.x, q.y + 0.2, q.z, 1.5) && camDist(q.x, q.y, q.z) < FAR) continue;
      q.alive = true; sitFor(q, rr(0.5, 4));
    }
    const dx = (q.tree && q.climb > 0.5 ? q.tree.tx : q.x) - cx, dz = (q.tree && q.climb > 0.5 ? q.tree.tz : q.z) - cz;
    if (dx * dx + dz * dz > FAR * FAR) { q.drawn = false; continue; }              // far away: frozen and not drawn
    stepSquirrel(q, dt, tt);
    if (!visibleNow) continue;
    const ey = q.y + (q.tree && q.climb > 0.5 ? q.h : 0) + 0.2;
    const ex = q.tree && q.climb > 0.5 ? q.tree.tx : q.x, ez = q.tree && q.climb > 0.5 ? q.tree.tz : q.z;
    if (!inFrustum(ex, ey, ez, 0.8)) continue;
    writeInstance(q, k++, tt);
  }
  nDrawn = k;
  M.body.count = M.hull.count = k;
  M.body.instanceMatrix.needsUpdate = true; M.aA.needsUpdate = true; M.aB.needsUpdate = true;
}

// ------------------------------------------------------------------ boot
let slowSites = 0, siteMs = 0, bootAt = 0, nAlive = 0;
function tick(now) {
  requestAnimationFrame(tick);
  if (!ready) return;
  const dt = Math.min(0.1, last ? (now - last) / 1000 : 0.016); last = now;
  if (!lifeGroup && now > bootAt) { lifeGroup = scene.getObjectByName('life') || null; bootAt = now + 1000; }
  visibleNow = lifeGroup ? lifeGroup.visible : true;
  group.visible = visibleNow;
  const t0 = performance.now();
  if (!cand.done && targets.length) { siteStep(2.0); siteMs += performance.now() - t0; if (cand.done) assign(); return; }
  if (!Q.length) return;
  update(dt, now);
  const ms = performance.now() - t0; msAcc += ms; msN++; if (ms > msMax) msMax = ms;
}
function assign() {            // squirrels per site: 2-3, up to WANT_SQUIRRELS
  const per = window.__SQUIRREL_PER__ || (sites.length ? Math.min(4, Math.max(2, Math.ceil(WANT_SQUIRRELS / sites.length))) : 0);
  for (let i = 0; i < sites.length; i++) for (let k = 0; k < per && Q.length < Math.min(MAXN, WANT_SQUIRRELS); k++) { const q = makeSquirrel(sites[i]); q.siteIdx = i; q.placed = false; if (Q.length % 10 === 1 && Q.length < 61) { q.fat = 1; q.k = 0.7; q.size = 1.0; } Q.push(q); }
  console.log('[squirrels] ready:', sites.length, 'homes,', Q.length, 'squirrels, triangles/squirrel', M.tris, ', probe', Math.round(siteMs), 'ms');
}
async function boot() {
  B = window.__BERKELEY__; scene = B.scene; camera = B.camera;
  M = createSquirrelMeshes(MAXN);
  group = new THREE.Group(); group.name = 'squirrels'; group.add(M.body, M.hull); scene.add(group);
  M.body.count = M.hull.count = 1; M.body.instanceMatrix.needsUpdate = true;
  await loadTrees();
  const pre = () => { M.body.count = M.hull.count = 0; ready = true; };
  try { B.renderer.compileAsync(group, camera, scene).then(pre, pre); } catch (e) { pre(); }
  const waitLoaded = setInterval(async () => {
    if (window.__ALL_LOADED__ && window.__ALL_LOADED__()) { clearInterval(waitLoaded); await collectTargets(); startCandidates(); }
  }, 500);
}
const bootWait = setInterval(() => {
  if (window.__BERKELEY__ && window.__BERKELEY_READY__ && window.__BERKELEY_READY__()) { clearInterval(bootWait); boot().catch((e) => console.error('[squirrels]', e)); requestAnimationFrame(tick); }
}, 300);

const NAMES = Object.keys(ST);
window.__SQUIRRELS__ = {
  stats() {
    const states = {}; let alive = 0, treed = 0;
    for (const q of Q) { if (q.alive) alive++; if (q.climb > 0.5) treed++; states[NAMES[q.st]] = (states[NAMES[q.st]] || 0) + 1; }
    return { ready, homes: sites.length, squirrels: Q.length, fat: Q.filter((q) => q.fat).length, alive, drawn: nDrawn, onTrees: treed, states, tris: M ? M.tris : 0, trisDrawn: M ? 2 * M.tris * nDrawn : 0,
      updateMsAvg: msN ? +(msAcc / msN).toFixed(3) : 0, updateMsMax: +msMax.toFixed(2), frames: msN, probeMs: Math.round(siteMs), people: !!LIFE };
  },
  near(x, z) {
    let best = null, bd = 1e18;
    for (const q of Q) { const px = q.tree && q.climb > 0.5 ? q.tree.tx : q.x, pz = q.tree && q.climb > 0.5 ? q.tree.tz : q.z, d = (px - x) ** 2 + (pz - z) ** 2; if (d < bd) { bd = d; best = q; } }
    return best ? { x: best.x, y: best.y, z: best.z, h: best.h, state: NAMES[best.st], dist: Math.sqrt(bd), tree: best.tree ? [best.tree.tx, best.tree.tz] : null } : null;
  },
  resetStats() { msAcc = 0; msN = 0; msMax = 0; },
  sites, squirrels: Q, cand,
  debugProbe(x, z, refY) {
    const ok = probeAt(x, z, refY); let nm = '';
    if (ok) { list.length = 0; for (const t of targets) if (x >= t.box.min.x && x <= t.box.max.x && z >= t.box.min.z && z <= t.box.max.z) list.push(t.root); ORG.set(x, refY + 2.2, z); rc.set(ORG, DOWN); rc.far = 5.5; const h = rc.intersectObjects(list, true).find((q) => !q.face || q.face.normal.y >= 0.5); if (h) nm = (h.object.name || '') + '|' + ((h.object.material && h.object.material.name) || '') + '|' + (h.object.parent ? h.object.parent.name : ''); }
    return { ok, y: probe.y, lawn: probe.lawn, nm, nt: targets.length };
  },
  trees: () => TREES,
};
