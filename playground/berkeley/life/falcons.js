// The Campanile's two peregrine falcons (the Cal Falcons nested in a box on the WEST side of Sather Tower's top gallery, about 65 m up):
// they perch on the west parapet and the corner pedestals (head turns, preening, wing stretches), take off, climb in wide thermal spirals
// over the Esplanade and Memorial Glade (75-140 m above the terrace), now and then fold into a fast stoop and pull up, and glide back to
// a perch. The two sometimes share a thermal; at night they roost. Self-contained: one script tag in berkeley.html.
//   figure + shader: falcon_meshes.js      debug: window.__FALCONS__ (stats, birds, force, warp)
// Cost: one InstancedMesh pair (body + outline hull, 2 draw calls; the nest box is a third instance of the same mesh); the update is a
// few dozen flops per bird and writes 24 floats; programs are compiled in the load idle (renderer.compileAsync) like squirrels.js.
import * as THREE from 'three';
import { createFalconMeshes } from './falcon_meshes.js?v=8';

// ------------------------------------------------------------------ tower frame (landmarks/campanile/model.js: local u east, v south, h above the terrace)
const C0 = [-1.03, 0.0], TH = 15.2 * Math.PI / 180;
const UX = [Math.cos(TH), -Math.sin(TH)], VZ = [Math.sin(TH), Math.cos(TH)];
const lw = (u, v) => [C0[0] + UX[0] * u + VZ[0] * v, C0[1] + UX[1] * u + VZ[1] * v];     // tower-local -> world x, z
const ld = (u, v) => [UX[0] * u + VZ[0] * v, UX[1] * u + VZ[1] * v];                      // local direction -> world
let PL = 48.7;                                                                             // terrace level (world y), read from the tower at run time

// west parapet cap (66.42) and the NW / SW corner pedestals (66.64); the nest box sits on the roof deck behind the west parapet (65.0)
const SPOTS = [
  { u: -4.82, v: 1.05, h: 66.42 }, { u: -4.82, v: -1.7, h: 66.42 }, { u: -4.82, v: 2.6, h: 66.42 },
  { u: -4.95, v: -4.18, h: 66.64 }, { u: -4.95, v: 4.18, h: 66.64 },
];
const BOX = { u: -3.95, v: 2.05, h: 65.0 };
const VIZ = 1.7;                  // drawn this much larger than life so a 1 m falcon reads from the Esplanade
const NB = 2, MAXN = NB + 1;

let seed = 4471;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const rr = (a, b) => a + (b - a) * rnd();
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const wrapA = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
const ease = (cur, tgt, k) => cur + (tgt - cur) * Math.min(1, k);
const mv = (cur, tgt, step) => (Math.abs(tgt - cur) <= step ? tgt : cur + Math.sign(tgt - cur) * step);

let B = null, scene, camera, group = null, lifeGroup = null, ready = false, M = null, tower = null;
const frustum = new THREE.Frustum(), _pm = new THREE.Matrix4(), _sph = new THREE.Sphere();
function updateFrustum() { camera.updateMatrixWorld(); _pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(_pm); }
const inFrustum = (x, y, z, r) => { _sph.center.set(x, y, z); _sph.radius = r; return frustum.intersectsSphere(_sph); };

function findTower() {                                    // the campanile landmark group; its first child is the tower frame placed at the terrace
  let root = null;
  scene.traverse((o) => { if (!root && o.name === 'campanile_opus') root = o; });
  if (root && root.children.length) {
    const t = root.children.find((c) => c.isGroup) || root.children[0];
    root.updateMatrixWorld(true);
    PL = t.getWorldPosition(new THREE.Vector3()).y; tower = t; return true;
  }
  if (window.__campInfo && window.__campInfo.PL !== undefined) { PL = window.__campInfo.PL; return true; }
  return false;
}

function isNight() {
  if (window.__FALCON_HOUR__ !== undefined) { const h = window.__FALCON_HOUR__; return h >= 18.75 || h <= 6.25; }
  const sl = document.getElementById('sunSlider'), h = sl ? parseFloat(sl.value) : 12;
  return h >= 18.75 || h <= 6.25;
}

// ------------------------------------------------------------------ the birds
const ST = { PERCH: 0, TAKEOFF: 1, SOAR: 2, STOOP: 3, PULLUP: 4, RETURN: 5, LAND: 6 };
const NAMES = Object.keys(ST);
const bird = [];
function makeBird(i) {
  const sz = (i === 0 ? 1.12 : 1.0) * VIZ;                // the female (larger) is bird 0
  return { i, size: sz, seed: i === 0 ? 0.35 : 0.7, st: ST.PERCH, t: 0, ev: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, spd: 0, yawRate: 0, ph: rr(0, 6), amp: 0, fold: 1, sweep: 0,
    hy: 0, hp: 0, hyT: 0, hpT: 0, stretch: 0, stretchT: 0, spot: -1, burst: 0, burstT: 0, th: null, goal: 0, drawn: false, faceT: 0, stoopOK: 0, sleep: 0, landT: 0 };
}
const spotOwner = new Array(SPOTS.length).fill(-1);
const spotPos = SPOTS.map((s) => { const [x, z] = lw(s.u, s.v); return { x, z, y: 0 }; });
function placeSpots() { SPOTS.forEach((s, i) => { spotPos[i].y = PL + s.h; const [x, z] = lw(s.u, s.v); spotPos[i].x = x; spotPos[i].z = z; }); }
function takeSpot(b) {
  if (b.spot >= 0) return b.spot;
  const order = b.i === 0 ? [0, 2, 1, 3, 4] : [1, 3, 4, 2, 0];
  for (const k of order) if (spotOwner[k] < 0) { spotOwner[k] = b.i; b.spot = k; return k; }
  b.spot = order[0]; return b.spot;
}
const outYaw = () => { const [dx, dz] = ld(-1, 0); return Math.atan2(dx, dz); };      // world yaw of "facing west" (out from the nest side)

// thermals: { cx, cz, R, s (+1 = turning left), alt (m above terrace) }
let thermalA = null;
function newThermal(b) {
  const o = bird[1 - b.i];
  if (o && (o.st === ST.SOAR || o.st === ST.STOOP || o.st === ST.PULLUP) && o.th && rnd() < 0.7) {       // join the other falcon's thermal
    const t = o.th; return { cx: t.cx, cz: t.cz, R: t.R + rr(-9, 9), s: t.s, alt: t.alt + rr(-12, 12), shared: true };
  }
  const tcx = C0[0], tcz = C0[1], R = rr(38, 85);
  // over the Esplanade and Memorial Glade: west and south-west of the tower, sometimes right over the tower or the north side
  const a = rr(-0.5, 0.9) * Math.PI + Math.PI * 0.5, d = rr(30, 120);
  return { cx: tcx - Math.sin(a) * d * 1.0 - 25, cz: tcz + Math.cos(a) * d * 0.7, R, s: rnd() < 0.5 ? 1 : -1, alt: rr(78, 138) };
}
function toPerch(b) {
  const k = takeSpot(b), p = spotPos[k];
  b.st = ST.PERCH; b.t = 0; b.ev = rr(0.5, 2); b.x = p.x; b.z = p.z; b.y = p.y + 0.2 * b.size; b.fold = 1; b.amp = 0; b.sweep = 0; b.pitch = 0; b.roll = 0; b.spd = 0;
  b.yaw = outYaw() + wrapA(rr(-1.2, 1.2)); b.faceT = b.yaw; b.goal = isNight() ? 1e9 : rr(14, 55); b.th = null; b.hyT = b.hpT = 0; b.sleep = 0;
}
function startSoarAt(b) {                                   // already up and circling (initial state)
  b.th = newThermal(b); const t = b.th, a = rr(0, 6.28);
  b.x = t.cx + Math.sin(a) * t.R; b.z = t.cz + Math.cos(a) * t.R; b.y = PL + t.alt;
  b.yaw = a + t.s * Math.PI / 2; b.st = ST.SOAR; b.t = 0; b.goal = rr(40, 90); b.spd = 11; b.fold = 0; b.amp = 0; b.sweep = 0; b.spot = -1; b.burstT = rr(5, 10);
}
function takeoff(b) {
  b.st = ST.TAKEOFF; b.t = 0; b.fold = Math.min(b.fold, 1); b.th = newThermal(b); b.goal = rr(50, 110);
  b.yaw = b.faceT = outYaw() + rr(-0.4, 0.4); b.spd = 1.2; b.pitch = -0.25;
  if (spotOwner[b.spot] === b.i) spotOwner[b.spot] = -1; b.spot = -1; b.sleep = 0;
  const o = bird[1 - b.i];                                                    // the mate often follows soon after
  if (o.st === ST.PERCH && o.goal > o.t + 7 && rnd() < 0.6 && !isNight()) o.goal = o.t + rr(3, 7);
}
function steerYaw(b, want, dt, rate) { b.yawRate = clamp(wrapA(want - b.yaw) * 2.2, -rate, rate); b.yaw += b.yawRate * dt; }
function orbitWant(b, t) {                                 // heading that holds a circle (centre cx, cz, radius R, direction s)
  const dx = b.x - t.cx, dz = b.z - t.cz, d = Math.hypot(dx, dz), phi = Math.atan2(dx, dz);
  return phi + t.s * (Math.PI / 2 + 1.1 * clamp((d - t.R) / (t.R * 0.5), -1, 1));
}
function fly(b, dt, speed) {
  b.spd = ease(b.spd, speed, dt * 1.2);
  const cp = Math.cos(b.pitch);
  b.x += Math.sin(b.yaw) * cp * b.spd * dt; b.z += Math.cos(b.yaw) * cp * b.spd * dt; b.y += Math.sin(b.pitch) * b.spd * dt;
  b.roll = ease(b.roll, clamp(b.yawRate * 0.9 * Math.min(1, b.spd / 10), -0.75, 0.75), dt * 3);
}
function flap(b, dt, hz) { b.ph += dt * 6.283 * hz * (0.4 + 0.6 * b.amp); }

function stepBird(b, dt, now) {
  const night = isNight();
  b.t += dt;
  const alt = b.y - PL;
  switch (b.st) {
    case ST.PERCH: {
      b.fold = ease(b.fold, 1, dt * 5); b.amp = ease(b.amp, 0, dt * 6); b.sweep = ease(b.sweep, 0, dt * 4); b.pitch = b.roll = 0;
      const sleeping = night && b.t > 6;
      b.sleep = ease(b.sleep, sleeping ? 1 : 0, dt * 0.6);
      b.yaw += wrapA(b.faceT - b.yaw) * Math.min(1, dt * 7);
      if (sleeping) { b.hyT = 2.75; b.hpT = 0.28; b.stretchT = 0; }
      else if ((b.ev -= dt) < 0) {                           // idle behaviour: look round, preen, stretch a wing, turn on the perch
        const r = rnd();
        if (r < 0.42) { b.hyT = rr(-1.3, 1.3); b.hpT = rr(-0.05, 0.2); b.ev = rr(1.6, 4.5); }
        else if (r < 0.62) { b.hyT = rr(-2.0, 2.0); b.hpT = 0.85; b.ev = rr(2.5, 5); b.preen = b.ev; }                         // preening: bill into the breast feathers
        else if (r < 0.78) { b.stretchT = 1; b.hyT = rr(-0.5, 0.5); b.hpT = 0; b.ev = 2.6; b.str = 2.0; }                      // wing stretch
        else if (r < 0.9) { b.faceT = outYaw() + rr(-1.4, 1.4) + (rnd() < 0.3 ? Math.PI : 0); b.hyT = 0; b.hpT = 0; b.ev = rr(1.5, 3); }
        else { b.hyT = 0; b.hpT = 0; b.ev = rr(2, 5); }
      }
      if (b.str > 0 && (b.str -= dt) <= 0) b.stretchT = 0;
      if (b.preen > 0) { b.preen -= dt; b.hpT = 0.8 + 0.1 * Math.sin(now * 0.012); } else if (b.preen < 0) b.preen = 0;
      b.hy = ease(b.hy, b.hyT, dt * (sleeping ? 1.5 : 7)); b.hp = ease(b.hp, b.hpT, dt * 6); b.stretch = ease(b.stretch, b.stretchT, dt * 4);
      if (!night && b.t > b.goal) takeoff(b);
      break;
    }
    case ST.TAKEOFF: {
      b.fold = mv(b.fold, 0, dt * 3.5); b.amp = ease(b.amp, 1, dt * 5); b.hy = ease(b.hy, 0, dt * 6); b.hp = ease(b.hp, 0, dt * 6); b.stretch = ease(b.stretch, 0, dt * 6); b.sweep = 0;
      flap(b, dt, 3.6);
      b.pitch = ease(b.pitch, b.t < 0.7 ? -0.3 : 0.3, dt * 2.2);
      steerYaw(b, orbitWant(b, b.th), dt, 0.5);
      fly(b, dt, 9);
      if (b.t > 4) { b.st = ST.SOAR; b.t = 0; b.burstT = rr(5, 9); }
      break;
    }
    case ST.SOAR: {
      const t = b.th;
      b.fold = 0; b.sweep = ease(b.sweep, 0, dt * 3);
      if (b.t < 10) t.alt = Math.max(t.alt, alt * 0.9);
      steerYaw(b, orbitWant(b, t), dt, 0.55);
      const climbing = b.y < PL + t.alt - 3;
      b.pitch = ease(b.pitch, clamp((PL + t.alt - b.y) * 0.03, -0.2, 0.2) + (climbing ? 0.03 : -0.02), dt * 1.5);
      if (b.t < 7 || (b.burst -= dt) > 0) b.amp = ease(b.amp, b.t < 7 ? 0.8 * (1 - b.t / 9) + 0.15 : 0.45, dt * 2); else b.amp = ease(b.amp, 0, dt * 1.5);
      if (b.burst <= 0 && (b.burstT -= dt) < 0) { b.burst = rr(1.6, 2.6); b.burstT = rr(8, 15); }
      if (b.amp > 0.03) flap(b, dt, 3.0);
      fly(b, dt, 11 + 1.5 * Math.sin(now * 0.0004 + b.i * 2));
      b.stoopOK = (b.stoopOK || 0) + dt;
      if (night || b.t > b.goal) { b.st = ST.RETURN; b.t = 0; b.th = { cx: C0[0] - 22, cz: C0[1] + 5, R: 52, s: b.th.s, alt: 82 }; break; }
      if (b.t > 22 && alt > 85 && b.stoopOK > 110 && rnd() < dt * 0.03) { b.st = ST.STOOP; b.t = 0; b.stoopOK = 0; b.stoopYaw = b.yaw + rr(-0.8, 0.8); b.stoopMin = rr(44, 56); }
      break;
    }
    case ST.STOOP: {
      b.sweep = ease(b.sweep, 1, dt * 7); b.amp = ease(b.amp, 0, dt * 8);
      if (b.t < 0.5) { b.pitch = ease(b.pitch, -0.2, dt * 3); }
      else b.pitch = ease(b.pitch, -1.0, dt * 4.5);
      steerYaw(b, b.stoopYaw, dt, 0.4);
      fly(b, dt, b.t < 0.5 ? 14 : 30);
      b.roll = ease(b.roll, 0, dt * 4);
      if (alt < b.stoopMin || b.t > 6) { b.st = ST.PULLUP; b.t = 0; }
      break;
    }
    case ST.PULLUP: {
      b.pitch = ease(b.pitch, b.t < 3.2 ? 0.55 : 0.2, dt * 3.2);
      b.sweep = ease(b.sweep, b.t < 1.4 ? 0.6 : 0, dt * 2.5);
      b.amp = ease(b.amp, b.t > 1.2 && b.t < 3.8 ? 0.5 : 0, dt * 3); if (b.amp > 0.03) flap(b, dt, 3.2);
      steerYaw(b, orbitWant(b, b.th), dt, 0.4);
      fly(b, dt, ease(b.spd, 11, 1));
      b.spd = Math.max(11, b.spd - dt * 4);
      if (b.t > 5) { b.st = ST.SOAR; b.t = 8; b.burst = 0; b.goal = Math.max(b.goal, 32 + b.t); }
      break;
    }
    case ST.RETURN: {                                      // circle down west of the tower, then head for the perch
      const t = b.th, k = takeSpot(b), p = spotPos[k];
      b.fold = 0; b.sweep = ease(b.sweep, 0, dt * 3); b.amp = ease(b.amp, 0, dt * 2);
      const out = ld(-1, 0), tx = p.x + out[0] * 42, tz = p.z + out[1] * 42, ty = p.y + 12;
      const dcen = Math.hypot(b.x - t.cx, b.z - t.cz), ready = alt < 90 && Math.hypot(b.x - tx, b.z - tz) < 38;
      if (!ready) {
        steerYaw(b, orbitWant(b, t), dt, 0.55);
        b.pitch = ease(b.pitch, clamp((PL + t.alt - b.y) * 0.04, -0.3, 0.12), dt * 1.5);
        fly(b, dt, 11.5);
        if (alt > 100 && b.t > 40) t.alt = 80;
      } else {
        const want = Math.atan2(tx - b.x, tz - b.z); steerYaw(b, want, dt, 0.8);
        const d = Math.hypot(tx - b.x, tz - b.z);
        b.pitch = ease(b.pitch, clamp((ty - b.y) / Math.max(8, d) * 0.9, -0.3, 0.1), dt * 2);
        fly(b, dt, 11);
        if (d < 6) { b.st = ST.LAND; b.t = 0; b.landT = 0; }
      }
      void dcen;
      break;
    }
    case ST.LAND: {
      const k = takeSpot(b), p = spotPos[k], tx = p.x, ty = p.y + 0.2 * b.size, tz = p.z;
      const dx = tx - b.x, dy = ty - b.y, dz = tz - b.z, d = Math.hypot(dx, dy, dz), dh = Math.hypot(dx, dz);
      const spd = clamp(0.3 * d + 1.4, 1.4, 10);
      b.spd = ease(b.spd, spd, dt * 4);
      if (dh > 0.4) { const want = Math.atan2(dx, dz); steerYaw(b, want, dt, 1.2); }
      else { steerYaw(b, outYaw() + Math.PI, dt, 3); b.yawRate *= 0.2; }
      const wantP = d > 3 ? Math.atan2(dy, Math.max(dh, 0.1)) : 0.5 * clamp((3 - d) / 3, 0, 1) + Math.atan2(dy, Math.max(dh, 0.1)) * 0.5;
      b.pitch = ease(b.pitch, clamp(wantP, -0.5, 0.6), dt * 3);
      const step = Math.min(d, b.spd * dt);
      b.x += dx / (d || 1) * step; b.y += dy / (d || 1) * step; b.z += dz / (d || 1) * step;
      b.roll = ease(b.roll, 0, dt * 3);
      b.amp = ease(b.amp, d < 4 ? 1 : 0, dt * 5); if (b.amp > 0.03) flap(b, dt, 4.2);
      b.fold = ease(b.fold, d < 1.2 ? 1 : 0, dt * 7);
      b.sweep = 0;
      if (d < 0.08 || b.t > 14) { const y0 = b.yaw; toPerch(b); b.yaw = y0; b.faceT = outYaw() + (rnd() < 0.5 ? 0 : rr(-1, 1)); b.ev = rr(2, 4); }
      break;
    }
  }
}

// ------------------------------------------------------------------ drawing
let nDrawn = 0;
const ax = new THREE.Vector3(), ay = new THREE.Vector3(), az = new THREE.Vector3(), UPV = new THREE.Vector3(0, 1, 0);
function writeBird(b, k) {
  const m = M.body.instanceMatrix.array, o = 16 * k, sc = b.size;
  const cp = Math.cos(b.pitch);
  az.set(Math.sin(b.yaw) * cp, Math.sin(b.pitch), Math.cos(b.yaw) * cp);
  ax.crossVectors(UPV, az).normalize(); ay.crossVectors(az, ax);
  const cr = Math.cos(b.roll), sr = Math.sin(b.roll);                               // bank: the left wing (+x) goes down in a left turn
  const x0 = ax.x * cr - ay.x * sr, x1 = ax.y * cr - ay.y * sr, x2 = ax.z * cr - ay.z * sr;
  const y0 = ay.x * cr + ax.x * sr, y1 = ay.y * cr + ax.y * sr, y2 = ay.z * cr + ax.z * sr;
  m[o] = x0 * sc; m[o + 1] = x1 * sc; m[o + 2] = x2 * sc; m[o + 3] = 0;
  m[o + 4] = y0 * sc; m[o + 5] = y1 * sc; m[o + 6] = y2 * sc; m[o + 7] = 0;
  m[o + 8] = az.x * sc; m[o + 9] = az.y * sc; m[o + 10] = az.z * sc; m[o + 11] = 0;
  m[o + 12] = b.x - y0 * 0.2 * sc; m[o + 13] = b.y - y1 * 0.2 * sc; m[o + 14] = b.z - y2 * 0.2 * sc; m[o + 15] = 1;
  const a = M.aA.array, c = M.aB.array, p = 4 * k;
  a[p] = b.ph; a[p + 1] = b.amp; a[p + 2] = b.fold; a[p + 3] = b.sweep;
  c[p] = b.hy; c[p + 1] = b.hp; c[p + 2] = b.stretch; c[p + 3] = b.seed;
}
function writeBox(k) {
  const m = M.body.instanceMatrix.array, o = 16 * k, [bx, bz] = lw(BOX.u, BOX.v), [dx, dz] = ld(-1, 0), yw = Math.atan2(dx, dz), s = Math.sin(yw), c = Math.cos(yw);
  m[o] = c; m[o + 1] = 0; m[o + 2] = -s; m[o + 3] = 0; m[o + 4] = 0; m[o + 5] = 1; m[o + 6] = 0; m[o + 7] = 0; m[o + 8] = s; m[o + 9] = 0; m[o + 10] = c; m[o + 11] = 0;
  m[o + 12] = bx; m[o + 13] = PL + BOX.h; m[o + 14] = bz; m[o + 15] = 1;
  const p = 4 * k; M.aA.array.fill(0, p, p + 4); M.aB.array[p] = 0; M.aB.array[p + 1] = 0; M.aB.array[p + 2] = 0; M.aB.array[p + 3] = 2.5;
}

let visibleNow = true, last = 0, frameN = 0, msAcc = 0, msN = 0, msMax = 0;
function update(dt, now, draw = true) {
  if (draw) updateFrustum();
  let k = 0;
  for (const b of bird) {
    if (!window.__FALCONS_FREEZE__) stepBird(b, dt, now);
    b.drawn = false;
    if (!draw || !visibleNow) continue;
    if (!inFrustum(b.x, b.y, b.z, 2.2)) continue;
    writeBird(b, k++); b.drawn = true;
  }
  if (draw && visibleNow) { const [bx, bz] = lw(BOX.u, BOX.v); if (inFrustum(bx, PL + BOX.h + 0.2, bz, 1.2)) writeBox(k++); }
  if (!draw) return;
  nDrawn = k;
  M.body.count = M.hull.count = k;
  M.body.instanceMatrix.needsUpdate = true; M.aA.needsUpdate = true; M.aB.needsUpdate = true;
}

// ------------------------------------------------------------------ boot
let bootAt = 0, towerSeen = false, towerTry = 0;
function initBirds() {
  placeSpots();
  bird.length = 0; spotOwner.fill(-1);
  for (let i = 0; i < NB; i++) bird.push(makeBird(i));
  const night = isNight();
  toPerch(bird[0]);
  if (night) toPerch(bird[1]); else startSoarAt(bird[1]);
  bird[0].goal = night ? 1e9 : rr(20, 40);
}
function tick(now) {
  requestAnimationFrame(tick);
  if (!ready) return;
  const dt = Math.min(0.1, last ? (now - last) / 1000 : 0.016); last = now;
  if (!lifeGroup && now > bootAt) { lifeGroup = scene.getObjectByName('life') || null; bootAt = now + 1000; }
  visibleNow = lifeGroup ? lifeGroup.visible : true;
  group.visible = visibleNow;
  if (!towerSeen) {
    if (now < towerTry) return;
    towerTry = now + 1500;
    if (!window.__ALL_LOADED__ || !window.__ALL_LOADED__() || !findTower()) return;
    towerSeen = true; initBirds();
    console.log('[falcons] ready: PL', PL.toFixed(2), 'tris', M.tris, 'birds', bird.length);
  }
  const t0 = performance.now();
  update(dt, now);
  const ms = performance.now() - t0; msAcc += ms; msN++; if (ms > msMax) msMax = ms;
}
function boot() {
  B = window.__BERKELEY__; scene = B.scene; camera = B.camera;
  M = createFalconMeshes(MAXN);
  group = new THREE.Group(); group.name = 'falcons'; group.add(M.body, M.hull); scene.add(group);
  M.body.count = M.hull.count = MAXN; for (let k = 0; k < MAXN; k++) { M.aB.array[4 * k + 3] = k === 0 ? 2.5 : 0.5; M.body.instanceMatrix.array.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], 16 * k); }
  M.body.instanceMatrix.needsUpdate = true; M.aB.needsUpdate = true;
  const pre = () => { M.body.count = M.hull.count = 0; ready = true; };
  try { B.renderer.compileAsync(group, camera, scene).then(pre, pre); } catch (e) { pre(); }
}
const bootWait = setInterval(() => {
  if (window.__BERKELEY__ && window.__BERKELEY_READY__ && window.__BERKELEY_READY__()) { clearInterval(bootWait); try { boot(); } catch (e) { console.error('[falcons]', e); } requestAnimationFrame(tick); }
}, 300);

window.__FALCONS__ = {
  stats() {
    const states = bird.map((b) => NAMES[b.st]);
    return { ready, towerSeen, PL, birds: bird.length, states, drawn: nDrawn, tris: M ? M.tris : 0, alt: bird.map((b) => +(b.y - PL).toFixed(1)), pos: bird.map((b) => [+b.x.toFixed(1), +b.z.toFixed(1)]),
      updateMsAvg: msN ? +(msAcc / msN).toFixed(4) : 0, updateMsMax: +msMax.toFixed(3), frames: msN, night: isNight() };
  },
  resetStats() { msAcc = 0; msN = 0; msMax = 0; },
  force(i, st) {                                           // debug: send bird i into a state
    const b = bird[i];
    if (st === 'PERCH') { if (b.spot < 0) takeSpot(b); toPerch(b); b.goal = 1e9; }
    else if (st === 'TAKEOFF') takeoff(b);
    else if (st === 'SOAR') { startSoarAt(b); }
    else if (st === 'STOOP') { if (b.st !== ST.SOAR) startSoarAt(b); b.st = ST.STOOP; b.t = 0; b.stoopYaw = b.yaw; b.stoopMin = 30; }
    else if (st === 'RETURN') { if (b.st !== ST.SOAR) startSoarAt(b); b.st = ST.RETURN; b.t = 0; b.th = { cx: C0[0] - 22, cz: C0[1] + 5, R: 52, s: b.th.s, alt: 82 }; }
    return b.st;
  },
  warp(sec, dt = 0.05) { let t = performance.now(); for (let s = 0; s < sec; s += dt) { t += dt * 1000; update(dt, t, false); } },
  bench(n = 5000) { updateFrustum(); const t0 = performance.now(); for (let i = 0; i < n; i++) update(0.016, 1000 + i * 16, true); return (performance.now() - t0) / n; },
  place(i, x, y, z, yaw) { const b = bird[i]; b.x = x; b.y = y; b.z = z; if (yaw !== undefined) b.yaw = yaw; },
  birds: bird, spots: spotPos, box: () => lw(BOX.u, BOX.v), SPOTS, BOX, PLget: () => PL,
};
