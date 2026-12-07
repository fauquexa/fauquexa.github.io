// An old man with a huge Bernese Mountain Dog, strolling a slow loop of central campus (Campanile, Memorial Glade, Doe,
// Sather Gate). Every minute or two the dog plops down, rolls belly-up and enjoys it; passers-by walk over, crouch and rub
// his belly, then walk on. Self-contained: loaded by one script tag in berkeley.html, no other file knows about it.
//   figures + poses: bernese_meshes.js     route: bernese_route.js     debug: window.__BERNESE__
// Cost: three skinned meshes (dog, man, up to two petters) = 4 draw calls, ~3000 triangles, a few bone matrices each;
// the sim advances every frame but poses/leash/matrices are only updated for what is on screen within 250 m.
import * as THREE from 'three';
import ROUTE from './bernese_route.js?v=1';
import { buildDog, applyDog, DOG_POSES, DK, DI, buildHuman, applyHuman, newHumanPose, recolor, OLD_PALETTE, petterPalette } from './bernese_meshes.js?v=2';

// ------------------------------------------------------------------ tunables
const MAN_SPEED = 0.9;            // m/s
const LEAD = 1.8;                 // the dog walks this far ahead of the man (along the path)
const LEASH_LEN = 2.3;
const PLOP_EVERY = [60, 120];     // seconds between plops
const BELLY_TIME = [25, 40];      // seconds belly-up
const PETTER_SPEED = 1.4;
const NEAR = 120;                 // pose / draw only within this distance (m); farther, only the route state advances
// seconds for each posture step: stand->sit, sit->side, side->belly
const STEP_T = [1.0, 1.0, 1.2];

// ------------------------------------------------------------------ small helpers
let seed = 20251206;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const rr = (a, b) => a + (b - a) * rnd();
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const ease = (f) => { f = clamp(f, 0, 1); return f * f * (3 - 2 * f); };
const wrapA = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const turn = (cur, tgt, k) => cur + wrapA(tgt - cur) * clamp(k, 0, 1);

// ------------------------------------------------------------------ the route
const NP = ROUTE.length / 10;
const RY = new Float32Array(NP), RL = new Float32Array(NP), RRt = new Float32Array(NP), RG = new Uint8Array(NP);
const RX = new Float32Array(NP), RZ = new Float32Array(NP), RC = new Uint8Array(NP), RD = new Float32Array(NP), RDR = new Float32Array(NP), RDL = new Float32Array(NP);
for (let i = 0; i < NP; i++) { const o = 10 * i; RX[i] = ROUTE[o]; RZ[i] = ROUTE[o + 1]; RY[i] = ROUTE[o + 2]; RL[i] = ROUTE[o + 3]; RRt[i] = ROUTE[o + 4]; RG[i] = ROUTE[o + 5]; RC[i] = ROUTE[o + 6]; RD[i] = ROUTE[o + 7]; RDR[i] = ROUTE[o + 8]; RDL[i] = ROUTE[o + 9]; }
let LOOP = 0; for (let i = 1; i < NP; i++) LOOP += Math.hypot(RX[i] - RX[i - 1], RZ[i] - RZ[i - 1]);
const DS = LOOP / (NP - 1);
const RYraw = new Float32Array(RY);                // current best height per point (before smoothing)
const out = { x: 0, z: 0, y: 0, l: 0, r: 0, g: 0, tx: 0, tz: 1 };
function samp(s, o) {
  s = ((s % LOOP) + LOOP) % LOOP;
  let i = Math.floor(s / DS); if (i > NP - 2) i = NP - 2;
  const t = s / DS - i, j = i + 1;
  o.x = RX[i] + (RX[j] - RX[i]) * t; o.z = RZ[i] + (RZ[j] - RZ[i]) * t; o.y = RY[i] + (RY[j] - RY[i]) * t;
  o.l = RL[i] + (RL[j] - RL[i]) * t; o.r = RRt[i] + (RRt[j] - RRt[i]) * t; o.g = RG[i];
}
const _a = { x: 0, z: 0, y: 0, l: 0, r: 0, g: 0 }, _b = { x: 0, z: 0, y: 0, l: 0, r: 0, g: 0 }, _c = { x: 0, z: 0, y: 0, l: 0, r: 0, g: 0 };
// smoothed position on the path + tangent (the polyline has corners; averaging three samples rounds them)
function P(s, o) {
  samp(s - 1.4, _a); samp(s, o); samp(s + 1.4, _b);
  const x = (_a.x + 2 * o.x + _b.x) / 4, z = (_a.z + 2 * o.z + _b.z) / 4;
  let tx = _b.x - _a.x, tz = _b.z - _a.z; const l = Math.hypot(tx, tz) || 1;
  o.x = x; o.z = z; o.tx = tx / l; o.tz = tz / l;
}
function nearestS(x, z) {
  let b = 0, bd = 1e18;
  for (let i = 0; i < NP; i++) { const d = (RX[i] - x) ** 2 + (RZ[i] - z) ** 2; if (d < bd) { bd = d; b = i; } }
  return b * DS;
}

// ------------------------------------------------------------------ world access
let B = null, scene, camera, group, lifeGroup = null, ready = false;
const frustum = new THREE.Frustum(), _pm = new THREE.Matrix4(), _sph = new THREE.Sphere(), _v = new THREE.Vector3(), _w = new THREE.Vector3();
function updateFrustum() { _pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(_pm); }
const inFrustum = (x, y, z, r) => { _sph.center.set(x, y, z); _sph.radius = r; return frustum.intersectsSphere(_sph); };
const camDist = (x, y, z) => Math.hypot(x - camera.position.x, y - camera.position.y, z - camera.position.z);

// ground height by ray (terrain + roads + the landmarks' own paths and lawns), for the profile and for one-off points
const targets = [], rc = new THREE.Raycaster(), DOWN = new THREE.Vector3(0, -1, 0), ORG = new THREE.Vector3(), list = [];
async function collectTargets() {
  targets.length = 0;
  const add = (root) => { if (!root) return; root.updateMatrixWorld(true); targets.push({ root, box: new THREE.Box3().setFromObject(root) }); };
  add(B.layers.terrain); add(B.layers.site);
  for (const L of B.landmarks || []) { try { add(await L.variants.day); } catch (e) { /* skip */ } }
}
function groundAt(x, z, refY, up = 1.0, far = 3.2) {
  list.length = 0;
  for (const t of targets) if (x >= t.box.min.x && x <= t.box.max.x && z >= t.box.min.z && z <= t.box.max.z) list.push(t.root);
  if (!list.length) return null;
  ORG.set(x, refY + up, z); rc.set(ORG, DOWN); rc.far = far;
  const hits = rc.intersectObjects(list, true);
  for (const h of hits) { if (h.face && h.face.normal.y < 0.5) continue; return h.point.y; }
  return null;
}
const prof = { pass: 0, i: 0, wait: 0, tmp: new Float32Array(NP), done: 0, ms: 0 };
function refineStep(dt) {
  if (prof.pass >= 2 || !targets.length) return;
  if (prof.wait > 0) { prof.wait -= dt; return; }
  const t0 = performance.now();
  while (prof.i < NP && performance.now() - t0 < 2.5) {
    const i = prof.i++, g = groundAt(RX[i], RZ[i], RYraw[i]);
    prof.tmp[i] = g !== null && Math.abs(g - RYraw[i]) < 1.2 ? g : RYraw[i];
  }
  prof.ms += performance.now() - t0;
  if (prof.i >= NP) {
    // median of three removes a stray hit on a bench top or a kerb; the result replaces the profile
    for (let i = 0; i < NP; i++) {
      const a = prof.tmp[(i + NP - 2) % (NP - 1)], b = prof.tmp[i], c = prof.tmp[(i + 1) % (NP - 1)];
      RYraw[i] = Math.max(Math.min(a, b), Math.min(Math.max(a, b), c));
    }
    RYraw[NP - 1] = RYraw[0];
    for (let i = 0; i < NP; i++) RY[i] = RYraw[i];
    prof.pass++; prof.i = 0; prof.wait = 5; prof.done = performance.now();
  }
}

// ------------------------------------------------------------------ figures
let dog, man, pets = [], blobs = [], leash, leashPos, dogPose = new Float32Array(DK.length);
function blobTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 31);
  g.addColorStop(0, 'rgba(0,0,0,0.55)'); g.addColorStop(0.6, 'rgba(0,0,0,0.28)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function makeBlob(mat) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mat);
  m.renderOrder = 2; m.frustumCulled = false; m.visible = false; group.add(m); return m;
}
const LEASH_N = 12;
function makeLeash() {
  const pos = new Float32Array(LEASH_N * 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  const m = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xa02418 }));
  m.frustumCulled = false; m.visible = false; group.add(m); leashPos = pos; return m;
}
const hand = new THREE.Vector3(), collar = new THREE.Vector3();
function updateLeash(visible) {
  leash.visible = visible; if (!visible) return;
  const dx = collar.x - hand.x, dy = collar.y - hand.y, dz = collar.z - hand.z, d = Math.hypot(dx, dy, dz) || 1e-3;
  const sag = d < LEASH_LEN ? Math.min(0.9, Math.sqrt((LEASH_LEN - d) * 3 * d / 8)) : 0;
  const px = leashPos;
  for (let i = 0; i < LEASH_N; i++) {
    const t = i / (LEASH_N - 1);
    px[3 * i] = hand.x + dx * t; px[3 * i + 1] = hand.y + dy * t - sag * 4 * t * (1 - t); px[3 * i + 2] = hand.z + dz * t;
  }
  leash.geometry.attributes.position.needsUpdate = true;
}

// ------------------------------------------------------------------ the pair
const S = {
  s: 0, v: 0, mode: 'walk', t: 0, timer: rr(40, 90), post: 0, postTarget: 0, offD: 0, offT: 0, lead: LEAD, lieYaw: 0, bellyFor: 0,
  forced: false, shake: 0, petted: 0, nPlan: 0, spawned: 0, nextAt: 0, waitSpawn: 0,
  mx: 0, my: 0, mz: 0, mYaw: 0, mSp: 0, mPh: 0, dx: 0, dy: 0, dz: 0, dYaw: 0, dSp: 0, dPh: 0, gT: null, t0: 0, init: false, wW: 0,
  spots: [null, null, null, null], pc: 0, tt: 0, pl: 0, pw: 0, pe: 0,
};
const pt = { x: 0, z: 0, y: 0, l: 0, r: 0, g: 0, tx: 0, tz: 1 }, pd = { x: 0, z: 0, y: 0, l: 0, r: 0, g: 0, tx: 0, tz: 1 };
const dogGround = () => { P(S.s + S.lead, pd); return pd.y; };

// a plop spot must be a walk or lawn: no crosswalk within 8 m along the path, and the dog's final spot at least 4.5 m from any vehicle lane
function spotOk(sd, side, off) {
  const i = Math.round((((sd % LOOP) + LOOP) % LOOP) / DS);
  for (let k = -3; k <= 3; k++) if (RC[(i + k + NP - 1) % (NP - 1)]) return false;
  const j = i % (NP - 1), d = off > 0.5 ? (side > 0 ? RDR[j] : RDL[j]) : RD[j];
  return d >= 4.5 && RD[j] >= 4.5;
}
function beginPlop(forced) {
  P(S.s + S.lead, pd);
  const l = pd.l, r = pd.r, best = Math.max(l, r);
  if (!forced && best < 2.3 && !pd.g) return false;
  const side = r >= l ? 1 : -1, off = best >= 1.8 ? Math.min(best - 0.9, 2.6) : 0;
  if (!spotOk(S.s + S.lead, side, off)) return false;
  S.offT = side * Math.max(0, off);
  S.gT = pd.y;                       // no raycast at run time: the sampled height profile is used for the spot
  S.lieYaw = Math.atan2(pd.tx, pd.tz) + rr(-0.5, 0.5) + (rnd() < 0.5 ? 0 : Math.PI);
  S.mode = 'settle'; S.t = 0; S.postTarget = 0; S.forced = false;
  return true;
}
function endPlop() { S.mode = 'rise'; S.t = 0; S.postTarget = 0; }

// ---- petters
function makePetter(rig, blob) { return { rig, blob, state: 'off', pose: newHumanPose(), x: 0, y: 0, z: 0, yaw: 0, sp: 0, ph: 0, s: 0, sa: 0, dir: 1, lat: 0, t: 0, dur: 0, side: 0, sx: 0, sz: 0, sy: 0, fx: 0, fz: 0, fy: 0, fYaw: 0, travelled: 0, pal: null, rub: 0, rph: 0, rf: 6 }; }
// four places round the dog (dog-local x = his left/right, z = nose): belly right, belly left, head, hindquarters
const SPOTS = [[0.9, 0.1], [-0.9, 0.1], [0.5, 1.15], [-0.55, -0.95]];
const spotXZ = (k, o) => { const c = Math.cos(S.dYaw), s = Math.sin(S.dYaw), lx = SPOTS[k][0], lz = SPOTS[k][1]; o.x = S.dx + c * lx + s * lz; o.z = S.dz - s * lx + c * lz; };
const _sp = { x: 0, z: 0 };
function trySpawn() {
  const slot = pets.find((p) => p.state === 'off');
  if (!slot || S.spots.every((q) => q)) return false;
  const sd = S.s + S.lead, dirs = rnd() < 0.5 ? [1, -1] : [-1, 1];
  // students walk in along the paths from 14-45 m away: first from out of view (or far off), else from at least 20 m in view
  for (let pass = 0; pass < 2; pass++) for (const d of [14, 20, 27, 35, 45]) for (const dir of dirs) {
    P(sd - dir * d, pt);
    const lat = clamp((rnd() - 0.5) * 1.2, -Math.max(0, pt.l - 0.4), Math.max(0, pt.r - 0.4));
    const x = pt.x - pt.tz * lat, z = pt.z + pt.tx * lat, cd = camDist(x, pt.y, z);
    if (pass === 0 ? (!inFrustum(x, pt.y + 0.9, z, 2.2) || cd > 45) : cd > 20) {
      // the free spot nearest to where this student comes from
      let k = -1, bd = 1e18;
      for (let j = 0; j < 4; j++) if (!S.spots[j]) { spotXZ(j, _sp); const e = (_sp.x - x) ** 2 + (_sp.z - z) ** 2; if (e < bd) { bd = e; k = j; } }
      if (k < 0) return false;
      const p = slot;
      S.spots[k] = p; p.side = k;
      p.state = 'approach'; p.dir = dir; p.s = sd - dir * d; p.sa = sd; p.lat = lat; p.t = 0; p.travelled = 0; p.sp = 0; p.rub = rr(6, 14); p.rph = rr(0, 6.28); p.rf = rr(5.4, 7.2);
      p.x = x; p.z = z; p.y = pt.y; p.yaw = Math.atan2(pt.tx * dir, pt.tz * dir);
      p.pal = petterPalette(rnd); recolor(p.rig, p.pal);
      return true;
    }
  }
  return false;
}
function petterGround(p, s) { P(s, pt); return pt.y; }
function updatePetter(p, dt, dogLying) {
  if (p.state === 'off') return;
  p.t += dt;
  let tx, tz, moving = false, ty = p.y;
  switch (p.state) {
    case 'approach': {
      p.s += p.dir * PETTER_SPEED * dt; p.travelled += PETTER_SPEED * dt;
      P(p.s, pt);
      const lat = clamp(p.lat, -Math.max(0, pt.l - 0.4), Math.max(0, pt.r - 0.4));
      tx = pt.x - pt.tz * lat; tz = pt.z + pt.tx * lat; ty = pt.y; moving = true;
      if (p.dir * (p.sa - p.s) < 2.8) {
        p.state = 'cut'; p.t = 0; spotXZ(p.side, _sp); p.fx = _sp.x; p.fz = _sp.z; p.sx = p.x; p.sz = p.z;
        p.fy = S.gT !== null && Math.abs(S.offT) > 0.1 ? S.gT : S.dy; p.sy = p.y;
        p.fYaw = Math.atan2(S.dx - p.fx, S.dz - p.fz);
      }
      break;
    }
    case 'cut': {
      const dx = p.fx - p.x, dz = p.fz - p.z, d = Math.hypot(dx, dz);
      if (d < 0.06) { p.state = 'crouch'; p.t = 0; p.sp = 0; p.x = p.fx; p.z = p.fz; ty = p.fy; break; }
      const st = Math.min(d, PETTER_SPEED * dt);
      tx = p.x + dx / d * st; tz = p.z + dz / d * st; moving = true;
      const f = 1 - d / Math.max(1, Math.hypot(p.fx - p.sx, p.fz - p.sz)); ty = p.sy + (p.fy - p.sy) * ease(f);
      break;
    }
    case 'crouch': case 'rub': case 'rise': {
      tx = p.x; tz = p.z; ty = p.fy;
      p.yaw = turn(p.yaw, p.fYaw, dt * 5);
      if (p.state === 'crouch' && p.t > 0.9) { p.state = 'rub'; p.t = 0; }
      else if (p.state === 'rub' && (p.t > p.rub || !dogLying)) { p.state = 'rise'; p.t = 0; }
      else if (p.state === 'rise' && p.t > 0.9) {
        p.state = 'leaveCut'; p.t = 0; p.s = p.sa + p.dir * 2.5; P(p.s, pt);
        p.lat = clamp(p.lat, -Math.max(0, pt.l - 0.4), Math.max(0, pt.r - 0.4));
        p.fx = pt.x - pt.tz * p.lat; p.fz = pt.z + pt.tx * p.lat; p.fy = pt.y; p.sx = p.x; p.sz = p.z; p.sy = p.y;
        if (S.spots[0] === p) S.spots[0] = null; if (S.spots[1] === p) S.spots[1] = null;
      }
      break;
    }
    case 'leaveCut': {
      const dx = p.fx - p.x, dz = p.fz - p.z, d = Math.hypot(dx, dz);
      if (d < 0.1) { p.state = 'leave'; p.t = 0; tx = p.x; tz = p.z; break; }
      const st = Math.min(d, PETTER_SPEED * dt);
      tx = p.x + dx / d * st; tz = p.z + dz / d * st; moving = true;
      const f = 1 - d / Math.max(1, Math.hypot(p.fx - p.sx, p.fz - p.sz)); ty = p.sy + (p.fy - p.sy) * ease(f);
      break;
    }
    case 'leave': {
      p.s += p.dir * PETTER_SPEED * dt; p.travelled += PETTER_SPEED * dt;
      P(p.s, pt);
      const lat = clamp(p.lat, -Math.max(0, pt.l - 0.4), Math.max(0, pt.r - 0.4));
      tx = pt.x - pt.tz * lat; tz = pt.z + pt.tx * lat; ty = pt.y; moving = true;
      if ((p.travelled > 25 && !inFrustum(p.x, p.y + 0.9, p.z, 2.5)) || p.travelled > 90 || camDist(p.x, p.y, p.z) > 140) { p.state = 'off'; setShown(p.rig.mesh, false); p.blob.visible = false; }
      break;
    }
  }
  if (p.state === 'off') return;
  if (moving) {
    const ddx = tx - p.x, ddz = tz - p.z, d = Math.hypot(ddx, ddz);
    p.sp += (d / Math.max(dt, 1e-3) - p.sp) * Math.min(1, dt * 8);
    if (d > 1e-4) p.yaw = turn(p.yaw, Math.atan2(ddx, ddz), dt * 8);
    p.ph += d * 6.4;
    p.x = tx; p.z = tz;
  } else p.sp *= Math.max(0, 1 - dt * 8);
  p.y += (ty - p.y) * Math.min(1, dt * 10);
}
const PF = ['tp', 'ty', 'hp', 'hy', 'thL', 'thR', 'tzL', 'tzR', 'knL', 'knR', 'shL', 'shR', 'szL', 'szR', 'elL', 'elR', 'bob'];
const PA = newHumanPose(), PB = newHumanPose();
const setP = (o, tp, ty, hp, hy, thL, thR, tzL, tzR, knL, knR, shL, shR, szL, szR, elL, elR, bob) => {
  o.tp = tp; o.ty = ty; o.hp = hp; o.hy = hy; o.thL = thL; o.thR = thR; o.tzL = tzL; o.tzR = tzR; o.knL = knL; o.knR = knR; o.shL = shL; o.shR = shR; o.szL = szL; o.szR = szR; o.elL = elL; o.elR = elR; o.bob = bob;
};
function posePetter(p) {
  const q = p.pose, A = clamp(p.sp / 1.3, 0, 1.2), ph = p.ph, sp = Math.sin(ph), cp = Math.cos(ph);
  setP(q, 0.05, 0.05 * A * sp, 0, 0, 0.5 * A * sp, -0.5 * A * sp, 0.02, -0.02, 0.06 + 0.9 * A * Math.max(0, -cp), 0.06 + 0.9 * A * Math.max(0, cp),
    -0.5 * A * sp, 0.5 * A * sp, 0.06, -0.06, -0.15 - 0.3 * A * Math.max(0, sp), -0.15 - 0.3 * A * Math.max(0, -sp), 0.012 * A * Math.cos(2 * ph));
  let c = 0;                                         // crouch amount 0..1
  if (p.state === 'crouch') c = ease(p.t / 0.9); else if (p.state === 'rub') c = 1; else if (p.state === 'rise') c = 1 - ease(p.t / 0.9);
  if (c > 0) {
    const rg = p.state === 'rub' ? ease(p.t / 0.8) : 0;        // eased in; each student has their own rhythm
    const r = rg * Math.sin(p.t * p.rf + p.rph), r2 = rg * Math.sin(p.t * p.rf + p.rph + 1.2);
    setP(PB, 0.5 + 0.05 * r, 0, 0, 0.15 * Math.sin(p.t * 0.9), -1.38, -1.38, 0.16, -0.16, 2.25, 2.25, -0.5, -1.8 + 0.2 * r, 0.08, -0.15, -0.7, -0.12 + 0.2 * r2, 0);
    for (let i = 0; i < PF.length; i++) { const f = PF[i]; q[f] = q[f] + (PB[f] - q[f]) * c; }
  }
  applyHuman(p.rig, q);
}

// ------------------------------------------------------------------ the old man
const mp = newHumanPose();
function poseMan() {
  const A = clamp(S.mSp / MAN_SPEED, 0, 1.15), ph = S.mPh, t = S.tt, sp = Math.sin(ph), cp = Math.cos(ph);
  setP(PA, 0.24, 0.05 * A * sp, -0.2, 0, 0.03 + 0.34 * A * sp, 0.03 - 0.34 * A * sp, 0.02, -0.02, 0.12 + 0.7 * A * Math.max(0, -cp), 0.12 + 0.7 * A * Math.max(0, cp),
    -0.5 - 0.08 * A * sp, -0.32 + 0.1 * A * sp, 0.1, -0.08, -0.6, -0.3, 0.01 * A * Math.cos(2 * ph));
  const toDog = wrapA(Math.atan2(S.dx - S.mx, S.dz - S.mz) - S.mYaw);
  setP(PB, 0.15 + 0.02 * Math.sin(t * 0.7), 0.0, -0.04 + 0.04 * Math.sin(t * 0.5), clamp(toDog * 0.7 + 0.25 * Math.sin(t * 0.33), -1.0, 1.0),
    0.08, -0.06, 0.06, -0.04, 0.14, 0.1, -0.42 + 0.03 * Math.sin(t * 0.9), -0.62, 0.12, -0.05, -0.5, -0.12, 0);
  const w = S.wW;
  for (let i = 0; i < PF.length; i++) { const f = PF[i]; mp[f] = PA[f] + (PB[f] - PA[f]) * w; }
  applyHuman(man, mp);
}

// ------------------------------------------------------------------ the dog
function poseDog(dt) {
  const post = S.post, i = Math.min(2, Math.floor(post - 1e-6)), f = ease(post - Math.max(0, i)), a = DOG_POSES[Math.max(0, i)], b = DOG_POSES[Math.max(0, i) + 1], v = dogPose;
  for (let k = 0; k < v.length; k++) v[k] = post <= 0 ? DOG_POSES[0][k] : a[k] + (b[k] - a[k]) * f;
  const t = S.tt, ph = S.dPh, A = clamp(S.dSp / 0.9, 0, 1.2) * (1 - clamp(post * 2, 0, 1));
  if (A > 0.01) {
    const s0 = Math.sin(ph), s1 = Math.sin(ph + Math.PI), c0 = Math.cos(ph);
    v[DI.flU] += 0.5 * A * s0; v[DI.hrU] += 0.42 * A * s0; v[DI.frU] += 0.5 * A * s1; v[DI.hlU] += 0.42 * A * s1;
    v[DI.flL] += 0.75 * A * Math.max(0, -c0); v[DI.hrL] += 0.8 * A * Math.max(0, -c0);
    v[DI.frL] += 0.75 * A * Math.max(0, c0); v[DI.hlL] += 0.8 * A * Math.max(0, c0);
    v[DI.rootY] -= 0.014 * A * Math.cos(2 * ph); v[DI.byaw] += 0.05 * A * s0; v[DI.headRx] += 0.05 * A * Math.sin(2 * ph);
    v[DI.tongue] = Math.max(v[DI.tongue], 0.5 * A);
  }
  const wb = clamp(post - 2, 0, 1), pet = S.petted;
  // phases are integrated (never t * rate with a rate that changes: that sweeps the phase and turns into a vibration)
  S.pl += dt * 6.3 * (1 + 0.15 * pet); S.pw += dt * (9.5 + 6 * pet); S.pe += dt * 4.4;     // legs ~1 Hz, tail 1.5 -> 2.5 Hz, ears
  const gate = ease((0.5 + 0.5 * Math.sin(t * 0.55) - 0.3) / 0.4) * pet, la = 0.05 + 0.2 * gate;   // lazy paddles, only now and then, eased in with the rub
  v[DI.t1Ry] += (0.28 + 0.12 * pet) * Math.sin(S.pw) * (1 - wb) * (0.5 + 0.5 * (1 - clamp(post, 0, 1)));
  v[DI.tail2Ry] += 0.3 * Math.sin(S.pw - 0.9) * (1 - wb);
  if (wb > 0) {
    const w1 = S.pl;
    v[DI.flU] += wb * la * Math.sin(w1); v[DI.frU] += wb * la * Math.sin(w1 + 1.9);
    v[DI.flL] += wb * la * 0.9 * Math.sin(w1 + 0.4); v[DI.frL] += wb * la * 0.9 * Math.sin(w1 + 2.4);
    v[DI.hlU] += wb * la * 1.1 * Math.sin(w1 + 0.5); v[DI.hrU] += wb * la * 1.1 * Math.sin(w1 + 2.3);
    v[DI.hlL] += wb * la * Math.sin(w1 + 1.0); v[DI.hrL] += wb * la * Math.sin(w1 + 2.6);
    v[DI.hlZ] += wb * 0.06 * Math.sin(t * 1.1); v[DI.hrZ] -= wb * 0.06 * Math.sin(t * 1.1 + 1);
    v[DI.headRz] += wb * 0.1 * Math.sin(t * 0.8); v[DI.headRx] += wb * 0.06 * Math.sin(t * 1.2);
    v[DI.tongue] = 0.9 + 0.1 * Math.sin(t * 2.5);
    v[DI.t1Rx] += wb * (0.12 + 0.2 * pet) * Math.abs(Math.sin(S.pw * 0.5));
    v[DI.earL] += wb * 0.12 * Math.sin(S.pe); v[DI.earR] += wb * 0.12 * Math.sin(S.pe + 1);
  }
  if (S.mode === 'shake') {
    const u = S.shake, d = Math.max(0, 1 - u / 1.4), w = Math.sin(u * 27);
    v[DI.byaw] += 0.5 * d * w; v[DI.headRy] += 0.55 * d * Math.sin(u * 27 + 1.2); v[DI.roll] += 0.1 * d * Math.sin(u * 27 + 2); v[DI.pitch] += 0.05 * d * Math.sin(u * 54);
    v[DI.earL] += 0.9 * d * Math.sin(u * 40); v[DI.earR] += 0.9 * d * Math.sin(u * 40 + 1); v[DI.t1Ry] += 0.5 * d * w; v[DI.tongue] = 0.8 * d;
  }
  applyDog(dog, v);
  dog.B.chest.scale.y = 1 + 0.015 * Math.sin(t * 1.9) * (0.4 + wb);
}

// figures that are not drawn leave the scene graph, so the renderer does not even update their ~30 bone matrices
function setShown(m, on) { if (on) { if (!m.parent) group.add(m); m.visible = true; } else if (m.parent) group.remove(m); }

// ------------------------------------------------------------------ frame update
let msAcc = 0, msN = 0, msMax = 0, msSlow = 0, nearNow = false;
function update(dt) {
  S.tt += dt; S.t += dt;
  if (window.__BERNESE_FORCE__) { S.mode = 'hold'; S.post = window.__BERNESE_FORCE__.post; S.postTarget = S.post; S.v = 0; S.petted = window.__BERNESE_FORCE__.petted || 0; }
  // -- the pair: state machine
  switch (S.mode) {
    case 'walk':
      S.timer -= dt;
      S.v += clamp(MAN_SPEED - S.v, -1.5 * dt, 0.6 * dt);
      S.lead += (LEAD + 0.3 * Math.sin(S.tt * 0.37) - S.lead) * Math.min(1, dt * 2);
      if (S.timer <= 0 || S.forced) { if (beginPlop(S.forced)) break; S.timer = 3; }
      break;
    case 'settle':
      S.v += clamp(0 - S.v, -1.3 * dt, 1.3 * dt);
      if (S.t > 0.4 && Math.abs(S.offD - S.offT) < 0.06 && S.v < 0.05 && S.dSp < 0.12) { S.mode = 'down'; S.postTarget = 3; S.t = 0; }
      else if (S.t > 14) { S.mode = 'down'; S.postTarget = 3; S.t = 0; }
      break;
    case 'down':
      if (S.post >= 3) { S.mode = 'belly'; S.t = 0; S.bellyFor = rr(BELLY_TIME[0], BELLY_TIME[1]); S.nPlan = Math.floor(rr(4, 6)); S.spawned = 0; S.nextAt = rr(1.5, 3); S.waitSpawn = 0; S.pc = 0; }
      break;
    case 'belly': {
      let busy = false; for (let k = 0; k < pets.length; k++) { const st = pets[k].state; if (st !== 'off' && st !== 'leave' && st !== 'leaveCut') busy = true; }
      // students drop by every 3-6 s while the player is within 90 m (the clock only runs then, so it always happens in view);
      // the dog stays belly-up until the whole visit is done (hard stop 75 s after his time)
      const nearP = camDist(S.dx, S.dy, S.dz) < 90;
      if (nearP) S.pc += dt;
      if (S.spawned < S.nPlan && S.pc >= S.nextAt && S.t < S.bellyFor + 15) {
        if (trySpawn()) { S.spawned++; S.nextAt = S.pc + rr(3, 6); S.waitSpawn = 0; }
        else { S.waitSpawn += dt; S.nextAt = S.pc + 0.5; if (S.waitSpawn > 20) { S.spawned++; S.waitSpawn = 0; S.nextAt = S.pc + 5; } }
      }
      if ((S.t >= S.bellyFor && !busy && (S.spawned >= S.nPlan || !nearP || S.t >= S.bellyFor + 15)) || S.t > S.bellyFor + 60) endPlop();
      break;
    }
    case 'rise':
      if (S.post <= 0.001) { S.mode = 'shake'; S.shake = 0; S.t = 0; }
      break;
    case 'hold': if (!window.__BERNESE_FORCE__) { S.mode = 'walk'; S.timer = 30; } break;
    case 'shake':
      S.shake += dt; S.v += clamp(0 - S.v, -dt, dt);
      if (S.shake > 1.5) { S.mode = 'walk'; S.timer = rr(PLOP_EVERY[0], PLOP_EVERY[1]); S.offT = 0; }
      break;
  }
  // posture
  const dp = S.postTarget - S.post;
  if (dp !== 0) {
    const seg = dp > 0 ? Math.min(2, Math.floor(S.post + 1e-6)) : Math.min(2, Math.max(0, Math.ceil(S.post - 1e-6) - 1));
    const st = dt / STEP_T[seg];
    S.post = Math.abs(dp) <= st ? S.postTarget : S.post + Math.sign(dp) * st;
  }
  const lying = S.post > 1.9;
  let rubbing = 0; for (let k = 0; k < pets.length; k++) if (pets[k].state === 'rub') rubbing += 0.6;
  if (rubbing > 1) rubbing = 1;
  S.petted += (rubbing - S.petted) * Math.min(1, dt * 2.5);
  // the man
  const ox = S.mx, oz = S.mz;
  S.s += S.v * dt;
  P(S.s, pt);
  S.mx = pt.x; S.mz = pt.z;
  S.my += ((S.init ? pt.y : pt.y) - S.my) * (S.init ? Math.min(1, dt * 8) : 1);
  const msp = S.init ? Math.hypot(S.mx - ox, S.mz - oz) / Math.max(dt, 1e-3) : 0;
  S.mSp += (msp - S.mSp) * Math.min(1, dt * 8); if (S.init) S.mPh += Math.hypot(S.mx - ox, S.mz - oz) * 6.2;
  if (S.mode === 'walk' || S.mode === 'shake') S.mYaw = turn(S.mYaw, Math.atan2(pt.tx, pt.tz), dt * 4);
  else { const tgt = Math.atan2(S.dx - S.mx, S.dz - S.mz); S.mYaw = turn(S.mYaw, tgt, dt * 1.6); }
  S.wW += ((S.mode === 'walk' || S.mode === 'shake' ? 0 : 1) - S.wW) * Math.min(1, dt * 2.2);
  // the dog
  const ddx = S.dx, ddz = S.dz;
  const sd = S.s + S.lead;
  P(sd, pd);
  const band = (side) => Math.max(0, (side > 0 ? pd.r : pd.l) - 0.45);
  let want = S.mode === 'walk' || S.mode === 'shake' || S.mode === 'rise' ? 0.45 * Math.sin(S.tt * 0.23) + 0.2 * Math.sin(S.tt * 0.61) : S.offT;
  if (S.mode === 'walk') want = clamp(want, -band(-1), band(1));
  if (S.mode === 'walk' || S.mode === 'settle' || S.mode === 'shake' || S.mode === 'rise') S.offD += clamp(want - S.offD, -0.9 * dt, 0.9 * dt);
  S.dx = pd.x - pd.tz * S.offD; S.dz = pd.z + pd.tx * S.offD;
  let dyT = pd.y;
  if (S.gT !== null && Math.abs(S.offT) > 0.05) dyT = pd.y + (S.gT - pd.y) * clamp(Math.abs(S.offD) / Math.abs(S.offT), 0, 1);
  S.dy = S.init ? S.dy + (dyT - S.dy) * Math.min(1, dt * 8) : dyT;
  const dm = Math.hypot(S.dx - ddx, S.dz - ddz);
  if (!S.init) { S.dYaw = Math.atan2(pd.tx, pd.tz); S.mYaw = S.dYaw; S.my = pt.y; }
  else {
    S.dSp += ((dm / Math.max(dt, 1e-3)) - S.dSp) * Math.min(1, dt * 8);
    if (S.mode === 'walk' || S.mode === 'shake') { if (dm > 1e-4 && S.dSp > 0.2) S.dYaw = turn(S.dYaw, Math.atan2(S.dx - ddx, S.dz - ddz), dt * 5); }
    else if (S.mode === 'settle') { if (S.dSp > 0.2 && dm > 1e-4) S.dYaw = turn(S.dYaw, Math.atan2(S.dx - ddx, S.dz - ddz), dt * 5); else S.dYaw = turn(S.dYaw, Math.atan2(pd.tx, pd.tz), dt * 1.5); }
    else if (S.mode === 'down' || S.mode === 'belly' || S.mode === 'rise') S.dYaw = turn(S.dYaw, S.lieYaw, dt * 1.2);
  }
  if (S.init) S.dPh += dm * 8.0;
  S.init = true;
  // the petters
  for (const p of pets) updatePetter(p, dt, lying);
  // -- drawing: only what is near and in view
  P(sd, pd);
  const cx = (S.mx + S.dx) / 2, cz = (S.mz + S.dz) / 2, cy = (S.my + S.dy) / 2 + 0.8;
  const near = camDist(cx, cy, cz) < NEAR && inFrustum(cx, cy, cz, 3.2 + Math.hypot(S.mx - S.dx, S.mz - S.dz) / 2);
  nearNow = near;
  setShown(dog.mesh, near && visibleNow); setShown(man.mesh, near && visibleNow);
  blobs[0].visible = blobs[1].visible = near && visibleNow;
  if (near && visibleNow) {
    dog.mesh.position.set(S.dx, S.dy, S.dz); dog.mesh.rotation.y = S.dYaw;
    man.mesh.position.set(S.mx, S.my, S.mz); man.mesh.rotation.y = S.mYaw;
    poseDog(dt); poseMan();
    dog.mesh.updateMatrixWorld(true); man.mesh.updateMatrixWorld(true);   // (their matrixWorldAutoUpdate is off: only drawn figures cost anything)
    hand.set(0.0, -0.2, 0.02); man.B.elL.localToWorld(hand);
    collar.set(0, -0.12, 0.14); dog.B.neck.localToWorld(collar);
    updateLeash(true);
    const lyi = clamp((S.post - 1) / 2, 0, 1);
    blobs[0].position.set(S.dx, S.dy + 0.03, S.dz); blobs[0].rotation.y = S.dYaw; blobs[0].scale.set(1.0 + 0.45 * lyi, 1, 1.9 - 0.4 * lyi);
    blobs[1].position.set(S.mx, S.my + 0.03, S.mz); blobs[1].rotation.y = S.mYaw; blobs[1].scale.set(0.9, 1, 0.9);
  } else leash.visible = false;
  for (let k = 0; k < pets.length; k++) {
    const p = pets[k];
    if (p.state === 'off') continue;
    const vis = visibleNow && inFrustum(p.x, p.y + 0.9, p.z, 1.8) && camDist(p.x, p.y, p.z) < NEAR;
    setShown(p.rig.mesh, vis); p.blob.visible = vis;
    if (!vis) continue;
    p.rig.mesh.position.set(p.x, p.y, p.z); p.rig.mesh.rotation.y = p.yaw;
    posePetter(p); p.rig.mesh.updateMatrixWorld(true);
    p.blob.position.set(p.x, p.y + 0.03, p.z); p.blob.scale.set(0.8, 1, 0.8);
  }
}

// ------------------------------------------------------------------ boot
let visibleNow = true, last = 0, lifeLook = 0;
function tick(now) {
  requestAnimationFrame(tick);
  if (!ready) return;
  const dt = Math.min(0.1, last ? (now - last) / 1000 : 0.016) * (window.__BERNESE_TS__ || 1); last = now;
  if (!lifeGroup && now > lifeLook) { lifeGroup = scene.getObjectByName('life') || null; lifeLook = now + 1000; }
  visibleNow = lifeGroup ? lifeGroup.visible : true;
  group.visible = visibleNow;
  const t0 = performance.now();
  updateFrustum();
  update(dt);
  const ms = performance.now() - t0;
  if (prof.pass >= 2) { msAcc += ms; msN++; if (ms > msMax) msMax = ms; if (ms > 0.5) msSlow++; }
  refineStep(dt);
}

function boot() {
  B = window.__BERKELEY__; scene = B.scene; camera = B.camera;
  group = new THREE.Group(); group.name = 'bernese';
  dog = buildDog(); man = buildHuman(true); recolor(man, OLD_PALETTE);
  pets = [0, 1, 2, 3].map(() => buildHuman(false));
  const bm = new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, fog: false });
  blobs = [makeBlob(bm), makeBlob(bm)];
  pets = pets.map((rig) => { recolor(rig, petterPalette(rnd)); rig.mesh.visible = false; const p = makePetter(rig, makeBlob(bm)); return p; });
  
  leash = makeLeash();
  S.s = nearestS(-66, -30) - 6;                                    // start on Memorial Glade
  scene.add(group);
  const all = [dog.mesh, man.mesh, ...pets.map((p) => p.rig.mesh)];
  // every figure (and every blob) sits in the graph, far below the map, while the shaders compile and for three real frames
  // (geometry, bone textures and blob texture upload), then comes out until drawn: nothing is compiled or uploaded at first use
  const allBlobs = [...blobs, ...pets.map((p) => p.blob)];
  for (const m of all) { m.position.set(0, -5000, 0); m.updateMatrixWorld(true); group.add(m); m.visible = true; }
  for (const b of allBlobs) { b.position.set(0, -5000, 0); b.visible = true; }
  let frames = 0;
  const release = () => { for (const m of all) group.remove(m); for (const b of allBlobs) b.visible = false; ready = true; };
  const warm = () => { if (++frames >= 3) release(); else requestAnimationFrame(warm); };
  try { B.renderer.compileAsync(group, camera, scene).then(() => requestAnimationFrame(warm), release); } catch (e) { release(); }
  const waitLoaded = setInterval(async () => {
    if (window.__ALL_LOADED__ && window.__ALL_LOADED__()) { clearInterval(waitLoaded); await collectTargets(); }
  }, 500);
  console.log('[bernese] ready: route', NP, 'points,', Math.round(LOOP), 'm; triangles', dog.tris + man.tris + 2 * pets[0].rig.tris);
}
const bootWait = setInterval(() => {
  if (window.__BERKELEY__ && window.__BERKELEY_READY__ && window.__BERKELEY_READY__()) { clearInterval(bootWait); try { boot(); } catch (e) { console.error('[bernese]', e); } requestAnimationFrame(tick); }
}, 300);

window.__BERNESE__ = {
  pos() { return { x: S.dx, y: S.dy, z: S.dz, man: { x: S.mx, y: S.my, z: S.mz }, yaw: S.dYaw }; },
  plopNow() { if (S.mode === 'walk') { S.forced = true; } return S.mode; },
  state() {
    return {
      mode: S.mode, post: +S.post.toFixed(2), s: +S.s.toFixed(1), loop: +LOOP.toFixed(0), nextPlopIn: +S.timer.toFixed(1), t: +S.t.toFixed(1), bellyFor: +S.bellyFor.toFixed(1),
      petters: pets.map((p) => ({ state: p.state, x: +p.x.toFixed(1), z: +p.z.toFixed(1), vis: !!p.rig.mesh.parent })),
      near: nearNow, profilePass: prof.pass, profileMs: +prof.ms.toFixed(0), updateMsAvg: msN ? +(msAcc / msN).toFixed(3) : 0, updateMsMax: +msMax.toFixed(2), updateFrames: msN, over05ms: msSlow,
      tris: ready ? dog.tris + man.tris + 2 * pets[0].rig.tris : 0,
    };
  },
  jump(s) { S.s = s; S.init = false; },
  resetStats() { msAcc = 0; msN = 0; msMax = 0; msSlow = 0; },
  poses: DOG_POSES, DI,
  get group() { return group; },
  route: { n: NP, length: LOOP, at: (s) => { P(s, _c); return { x: _c.x, z: _c.z, y: _c.y }; } },
};
